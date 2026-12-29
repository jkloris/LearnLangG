import {
  CardGamePackSchema,
  Game,
  InMemoryAnswerLog,
  ManualClock,
  appItemId,
  appStudyCard,
  buildDeck,
  cloneState,
  createRng,
  dungeonOutcome,
  newDungeon,
  playCard,
  sentenceWords,
  sleeveParts,
  sleeveCount,
  variantDeck,
  type GameState,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { sleeveName, sleeveSvg, stickerSvg } from './collectables.js';
import { kartenspiel } from './content/kartenspiel.js';
import { zooBreeding, zooCardGame } from './index.js';
import { loadSmallZooTheme } from './test-theme.js';

const pack = CardGamePackSchema.parse(kartenspiel);
const theme = loadSmallZooTheme();

async function newGame(state?: GameState): Promise<Game> {
  return Game.create({
    theme,
    clock: new ManualClock(Date.UTC(2026, 0, 1)),
    log: new InMemoryAnswerLog(),
    seed: 5,
    breeding: zooBreeding,
    cardGame: zooCardGame,
    ...(state ? { state } : {}),
  });
}

async function richGame(jetons: number): Promise<Game> {
  const s = cloneState((await newGame()).state);
  s.resources.geld = 100_000;
  s.cards = { ...s.cards, jetons };
  return newGame(s);
}

describe('card game content', () => {
  it('is a valid pack: 44 cards for Scoundrel, 54 for Donsol; the prizes have sentences', () => {
    expect(variantDeck(pack.suits, 'scoundrel')).toHaveLength(44);
    expect(variantDeck(pack.suits, 'donsol')).toHaveLength(54);
    for (const p of pack.prizes) {
      const boost = !['hint', 'peek', 'secondChance'].includes(p.effect.kind);
      expect(p.phrasings.length > 0, p.id).toBe(boost);
    }
    expect(pack.rareItems.every((id) => pack.prizes.some((p) => p.id === id))).toBe(true);
    expect(sleeveCount(sleeveParts(pack.sleeves), 'common')).toBeGreaterThan(300);
  });

  it('names and draws sleeves and stickers', () => {
    const d = { palette: 0, pattern: 0, ink: 0, border: 2, emblem: 3, finish: 3 } as const;
    expect(sleeveName(pack.sleeves, d)).toBe(
      'eine schimmernde dunkelblaue Kartenhülle mit goldenen Punkten und einem Kordelrand',
    );
    const svg = sleeveSvg(pack.sleeves, d, { sprite: (id) => `${id}.png`, key: 'x' });
    expect(svg).toContain('elefant.png');
    expect(stickerSvg('loewe', 'Löwe', true, { sprite: (id) => `${id}.png`, key: 'y' })).toContain(
      'Löwe',
    );
  });
});

describe('card game in the zoo', () => {
  it('charges a fee by land, pays Jetons and refunds part of a won fee', async () => {
    const game = await richGame(0);
    const fee = game.cardFee();
    expect(fee).toBe(10 * (game.state.land?.length ?? 0));
    const money = game.state.resources.geld ?? 0;
    expect(game.dispatch({ type: 'cardsEnd', jetons: 3, won: false })).toEqual({
      ok: false,
      error: 'notStarted',
    });
    expect(game.dispatch({ type: 'cardsStart' }).ok).toBe(true);
    expect(game.state.resources.geld).toBe(money - fee);
    expect(game.cardFirstToday()).toBe(true);
    // A tiny won dungeon.
    const cards = buildDeck([{ id: 'h', role: 'potion', ranks: [2] }]);
    let d = newDungeon(cards, createRng(1));
    const r = playCard(d, 'h-2', { known: true });
    if (!r.ok) throw new Error(r.error);
    d = r.state;
    const { reward, action } = game.finishCards(dungeonOutcome(d), {
      streaks: 0,
      learntBefore: 0,
      learntAfter: 5,
    });
    expect(action.ok).toBe(true);
    expect(reward.daily).toBe(2);
    expect(game.state.cards.jetons).toBe(reward.jetons);
    expect(game.state.resources.geld).toBe(money - fee + Math.round(fee / 2));
    expect(game.cardFirstToday()).toBe(false);
  });

  it('sells prizes and packs for Jetons; duplicates pay back', async () => {
    const game = await richGame(200);
    expect(game.dispatch({ type: 'buyPrize', prize: 'tipp' }).ok).toBe(true);
    expect(game.state.cards.items.tipp).toBe(1);
    expect(game.dispatch({ type: 'buyPrize', prize: 'partnervogel' })).toEqual({
      ok: false,
      error: 'unknown',
    });
    let opened = 0;
    for (let i = 0; i < 6; i++) {
      const r = game.dispatch({ type: 'buyPack' });
      if (!r.ok) throw new Error(r.error);
      const e = r.events.find((x) => x.type === 'packOpened');
      if (e?.type === 'packOpened') opened += e.items.length;
    }
    expect(opened).toBe(24);
    expect(game.state.cards.packs).toBe(6);
    expect(game.state.cards.owned.length).toBeGreaterThan(10);
    const code = game.state.cards.owned.find((c) => c.startsWith('s.'));
    if (!code) throw new Error('no sleeve');
    expect(game.dispatch({ type: 'equipSleeve', code }).ok).toBe(true);
    expect(game.state.cards.sleeve).toBe(code);
    expect(game.dispatch({ type: 'equipSleeve', code: 's.0.0.0.0.-1.9' }).ok).toBe(false);
  });

  it('gives the first pack free, then charges for packs', async () => {
    const game = await richGame(0);
    expect(game.dispatch({ type: 'buyPack' }).ok).toBe(true);
    expect(game.state.cards.packs).toBe(1);
    const refund = game.state.cards.jetons;
    expect(game.dispatch({ type: 'buyPack' })).toEqual(
      refund >= 25 ? expect.objectContaining({ ok: true }) : { ok: false, error: 'noJetons' },
    );
  });

  it('uses helpers only during a game', async () => {
    const game = await richGame(50);
    game.dispatch({ type: 'buyPrize', prize: 'blick' });
    expect(game.dispatch({ type: 'useHelper', prize: 'blick' })).toEqual({
      ok: false,
      error: 'notStarted',
    });
    game.dispatch({ type: 'cardsStart' });
    expect(game.dispatch({ type: 'useHelper', prize: 'blick' }).ok).toBe(true);
    expect(game.dispatch({ type: 'useHelper', prize: 'blick' })).toEqual({
      ok: false,
      error: 'noItem',
    });
  });

  it('activates a boost with a German sentence', async () => {
    const game = await richGame(50);
    game.dispatch({ type: 'buyPrize', prize: 'futterlieferung' });
    const food = game.state.resources.futter ?? 0;
    const order = game.boostOrder('futterlieferung');
    if (!order) throw new Error('no order');
    const { exercise } = game.planBoost(order);
    const tiles = exercise.solution.tokens.map((t) => t.text);
    expect(tiles.join(' ')).toBe(sentenceWords(order.phrasing.text).join(' '));
    const { action } = await game.giveBoost(order, exercise, tiles, 4000);
    expect(action.ok).toBe(true);
    expect(game.state.resources.futter).toBe(food + 200);
    expect(game.state.cards.items.futterlieferung).toBe(0);
  });

  it('asks theme words as cards; answers count for the zoo', async () => {
    const game = await newGame();
    const word = theme.items.words().find((w) => w.tags.pos === 'noun');
    if (!word) throw new Error('no noun');
    const card = appStudyCard(word, game.env);
    expect(card.base.articles.length).toBe(1);
    const choose = game.cardWordExercise(word.id, 'choose', 'fromTarget');
    if (!choose) throw new Error('no exercise');
    const sol = choose.solution as { itemId: string };
    const result = await game.answerCardWord(choose, sol.itemId, 2000);
    expect(result.grade.severity).toBe('none');
    expect(game.model.isSeen(word.id)).toBe(true);
    expect(appItemId(card.card.id)).toBe(word.id);
  });
});
