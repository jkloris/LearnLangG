import { describe, expect, it } from 'vitest';
import { createRng, type Rng } from '../shared/rng.js';
import { createFsrsScheduler } from '../learner/scheduler.js';
import { toyProfile } from '../testing/toy-language.js';
import {
  avoidRoom,
  buildDeck,
  canAvoid,
  DONSOL_RULES,
  dungeonScore,
  newDungeon,
  playCard,
  variantDeck,
  weaponWorks,
  type DungeonState,
  type PlayingCard,
} from './dungeon.js';
import { parseBase, parseTarget, type CardGrammar, type CustomCard } from './custom.js';
import { applyImport, planImport, readCsv } from './csv.js';
import {
  cardMastery,
  chooseOptions,
  drawCards,
  gradeTyped,
  remember,
  solution,
  studyCard,
} from './study.js';
import { bogeyOutcome, dungeonOutcome, gameReward, streakRuns } from './rewards.js';
import {
  canPlace,
  discardCard,
  endTurn,
  newBogey,
  placeBogey,
  placesFor,
  playFromHand,
  type BogeyState,
} from './bogey.js';
import {
  collectableKey,
  parseSleeveCode,
  rollPack,
  sleeveCode,
  sleeveCount,
  type SleeveParts,
} from './collectables.js';

/** Deals the cards in the given order. */
const inOrder: Rng = { ...createRng(1), shuffle: (items) => [...items] };

const playing = (role: PlayingCard['role'], rank: number, tag = ''): PlayingCard => ({
  id: `${role.charAt(0)}${rank}${tag}`,
  suit: role.charAt(0),
  rank,
  value: rank,
  role,
});
const m = (rank: number, tag = ''): PlayingCard => playing('monster', rank, tag);
const w = (rank: number, tag = ''): PlayingCard => playing('weapon', rank, tag);
const p = (rank: number, tag = ''): PlayingCard => playing('potion', rank, tag);

function play(state: DungeonState, id: string, known = true, useWeapon = false): DungeonState {
  const r = playCard(state, id, { known, useWeapon });
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

describe('dungeon', () => {
  it('builds a deck from suits', () => {
    const deck = buildDeck([
      { id: 'pik', role: 'monster', ranks: [2, 3] },
      { id: 'herz', role: 'potion', ranks: [5] },
    ]);
    expect(deck.map((c) => c.id)).toEqual(['pik-2', 'pik-3', 'herz-5']);
  });

  it('fights with a weapon that wears down', () => {
    let s = newDungeon([w(5), m(8), m(3), m(4), m(2), p(4), m(6), m(7)], inOrder);
    s = play(s, 'w5');
    s = play(s, 'm8', true, true);
    expect(s.health).toBe(17);
    expect(weaponWorks(s, m(4))).toBe(true);
    s = play(s, 'm3', true, true);
    expect(s.stats.perfectKills).toBe(1);
    // Next room: m4 stayed. The weapon last killed a 3, so a 4 is too strong for it.
    expect(s.room.map((c) => c.id)).toEqual(['m4', 'm2', 'p4', 'm6']);
    expect(playCard(s, 'm4', { known: true, useWeapon: true })).toEqual({
      ok: false,
      error: 'weaponBlunt',
    });
  });

  it('turns unknown cards against the player', () => {
    let s = newDungeon([w(9), p(5), m(10), m(2), m(3)], inOrder);
    s = play(s, 'w9', false);
    expect(s.weapon).toBeUndefined();
    s = play(s, 'm10', false, true);
    expect(s.health).toBe(10);
    s = play(s, 'p5', false);
    expect(s.health).toBe(10);
    expect(s.stats.known).toBe(0);
  });

  it('heals with one potion per room', () => {
    let s = newDungeon([m(6), p(4), p(3), m(2), m(5), m(5), m(5), m(5)], inOrder);
    s = play(s, 'm6');
    s = play(s, 'p4');
    s = play(s, 'p3');
    expect(s.health).toBe(18);
  });

  it('avoids a room, but not two in a row', () => {
    const s = newDungeon([m(14), m(13), m(12), m(11), p(2), p(3), p(4), p(5)], inOrder);
    const r = avoidRoom(s, inOrder);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.room.map((c) => c.id)).toEqual(['p2', 'p3', 'p4', 'p5']);
    expect(canAvoid(r.state)).toBe(false);
    expect(r.state.deck.map((c) => c.id)).toEqual(['m14', 'm13', 'm12', 'm11']);
  });

  it('is won when every card is played, and scores the health left', () => {
    let s = newDungeon([p(2), m(2), w(3), m(3)], inOrder);
    for (const id of ['w3', 'm3', 'm2', 'p2']) s = play(s, id, true, id.startsWith('m'));
    expect(s.status).toBe('won');
    expect(s.stats.cleanRooms).toBe(1);
    expect(dungeonScore(s)).toBe(22);
  });

  it('is lost at zero health, minus the monsters left', () => {
    let s = newDungeon([m(14), m(13), m(2), m(3), m(4)], inOrder);
    s = play(s, 'm14');
    s = play(s, 'm13');
    expect(s.status).toBe('lost');
    expect(dungeonScore(s)).toBe(-7 - 9);
  });
});

describe('the bogey', () => {
  const s = (rank: number, suit = 's'): PlayingCard => ({
    id: `${suit}${rank}`,
    suit,
    rank,
    value: rank,
    role: 'monster',
  });

  function ok(r: ReturnType<typeof playFromHand>): BogeyState {
    if (!r.ok) throw new Error(r.error);
    return r.state;
  }

  it('builds columns of one suit downwards, skipping ranks', () => {
    let g = newBogey([s(13), s(9), s(10, 'h'), s(5), s(2), s(3), s(4)], inOrder);
    expect(g.hand.map((c) => c.id)).toEqual(['s13', 's9', 'h10', 's5', 's2']);
    expect(placesFor(g, s(13))).toEqual(['new']);
    g = ok(playFromHand(g, 's13', 'new', true));
    expect(canPlace(g, s(9), 0)).toBe(true);
    expect(canPlace(g, s(10, 'h'), 0)).toBe(false);
    g = ok(playFromHand(g, 's9', 0, true));
    expect(canPlace(g, s(13), 0)).toBe(false);
    expect(playFromHand(g, 'h10', 0, true)).toEqual({ ok: false, error: 'cannotPlace' });
    // An unknown word: the card is discarded.
    g = ok(playFromHand(g, 's5', 0, false));
    expect(g.discard.map((c) => c.id)).toEqual(['s5']);
    expect(g.stats).toMatchObject({ placed: 2, discarded: 1, answers: 3, known: 2 });
    g = ok(discardCard(g, 'h10'));
    expect(g.stats.answers).toBe(3);
  });

  it('lets the Bogey turn up a card for the player to place, then refills the hand', () => {
    let g = newBogey([s(13), s(2), s(3), s(4), s(5), s(12), s(6)], inOrder);
    g = ok(playFromHand(g, 's13', 'new', true));
    g = ok(endTurn(g, inOrder));
    expect(g.bogey?.id).toBe('s12');
    expect(placesFor(g, s(12))).toEqual([0, 'new']);
    expect(playFromHand(g, 's2', 0, true)).toEqual({ ok: false, error: 'bogeyWaiting' });
    g = ok(placeBogey(g, 0, inOrder));
    expect(g.columns[0]?.map((c) => c.id)).toEqual(['s13', 's12']);
    expect(g.hand.map((c) => c.id)).toEqual(['s2', 's3', 's4', 's5', 's6']);
  });

  it('is lost when the Bogey card fits nowhere, won when every card is down', () => {
    const rules = { handSize: 1, maxColumns: 1 };
    let g = newBogey([s(5), s(9)], inOrder, rules);
    g = ok(playFromHand(g, 's5', 'new', true));
    g = ok(endTurn(g, inOrder));
    expect(g.status).toBe('lost');
    let w = newBogey([s(9), s(5)], inOrder, rules);
    w = ok(playFromHand(w, 's9', 'new', true));
    w = ok(endTurn(w, inOrder));
    w = ok(placeBogey(w, 0, inOrder));
    expect(w.status).toBe('won');
  });

  it('shuffles the discards into a new talon', () => {
    let g = newBogey([s(5), s(9)], inOrder, { handSize: 1, maxColumns: 2 });
    g = ok(discardCard(g, 's5'));
    g = ok(endTurn(g, inOrder));
    expect(g.bogey?.id).toBe('s9');
    g = ok(placeBogey(g, 'new', inOrder));
    expect(g.hand.map((c) => c.id)).toEqual(['s5']);
    expect(g.discard).toEqual([]);
  });
});

describe('donsol', () => {
  const donsol = (cards: PlayingCard[]) => newDungeon(cards, inOrder, DONSOL_RULES);

  it('plays a 54-card deck: faces count 11 (red) or 11/13/15/17, jokers 21', () => {
    const suits = [
      { id: 'pik', role: 'monster', ranks: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] },
      { id: 'kreuz', role: 'monster', ranks: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] },
      { id: 'karo', role: 'weapon', ranks: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] },
      { id: 'herz', role: 'potion', ranks: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] },
    ] as const;
    const deck = variantDeck(suits, 'donsol');
    expect(deck).toHaveLength(54);
    const value = (id: string) => deck.find((c) => c.id === id)?.value;
    expect([value('pik-11'), value('pik-12'), value('pik-13'), value('pik-14')]).toEqual([
      11, 13, 15, 17,
    ]);
    expect([value('herz-12'), value('karo-14'), value('joker-2')]).toEqual([11, 11, 21]);
    expect(variantDeck(suits, 'scoundrel')).toHaveLength(44);
  });

  it('plays every card of a room; the shield blocks by itself, then breaks', () => {
    let s = donsol([w(6), m(9), m(4), m(4, 'b'), m(5), m(2), m(2, 'b'), m(2, 'c')]);
    expect(s.health).toBe(21);
    s = play(s, 'w6');
    s = play(s, 'm9');
    expect(s.health).toBe(18);
    s = play(s, 'm4');
    expect(s.stats.perfectKills).toBe(1);
    expect(s.room).toHaveLength(1);
    // A 4 again: not weaker than the last block, so the shield breaks.
    const r = playCard(s, 'm4b', { known: true });
    if (!r.ok) throw new Error(r.error);
    expect(r.effect).toEqual({ kind: 'fight', damage: 4, withWeapon: false, broke: true });
    expect(r.state.weapon).toBeUndefined();
    expect(r.state.health).toBe(14);
    expect(r.state.room.map((c) => c.id)).toEqual(['m5', 'm2', 'm2b', 'm2c']);
  });

  it('heals nothing from a potion right after another', () => {
    let s = donsol([m(10), p(5), p(4), m(2), p(3), m(2, 'b'), m(2, 'c'), m(2, 'd')]);
    s = play(s, 'm10');
    s = play(s, 'p5');
    s = play(s, 'p4');
    expect(s.health).toBe(16);
    s = play(s, 'm2');
    s = play(s, 'p3');
    expect(s.health).toBe(17);
  });

  it('flees a room, not two in a row, unless its monsters are gone', () => {
    const deck = [m(9), p(2), m(8), m(7), m(2), w(3), p(4), p(5), m(3), m(4)];
    const r = avoidRoom(donsol(deck), inOrder);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.room.map((c) => c.id)).toEqual(['m2', 'w3', 'p4', 'p5']);
    expect(canAvoid(r.state)).toBe(false);
    const cleared = play(r.state, 'm2');
    expect(canAvoid(cleared)).toBe(true);
    const again = avoidRoom(cleared, inOrder);
    expect(again.ok && again.state.room.map((c) => c.id)).toEqual(['m3', 'm4', 'm9', 'p2']);
  });
});

/** Toy-language markers (articles ka/ko, plural ki). */
const grammar: CardGrammar = {
  articles: ['ka', 'ko'],
  pluralMarkers: ['Pl.'],
  numberNotes: ['no pl.'],
  reflexive: 'si',
  particles: ['an', 'ub'],
};

const card = (id: string, target: string, base: string, deckId = 'main'): CustomCard => ({
  id,
  deckId,
  target,
  base,
  createdAt: 0,
  updatedAt: 0,
});

describe('custom cards', () => {
  it('reads optional parts and notes of the target side', () => {
    expect(parseTarget('stosa (an)', grammar).answers).toEqual(['stosa an', 'stosa']);
    expect(parseTarget('vor(geha)', grammar).answers).toEqual(['vorgeha', 'vor']);
    expect(parseTarget('hasta (si)', grammar).answers).toEqual(['si hasta', 'hasta']);
    const noted = parseTarget('losa (lis los)', grammar);
    expect(noted.answers).toEqual(['losa']);
    expect(noted.notes).toEqual(['lis los']);
  });

  it('splits the base side into grammar, meaning and example', () => {
    const b = parseBase(
      'ka Spalta (Pl. ki Spalten) — gap/crack — Licht fiel durch.',
      'Spalta',
      grammar,
    );
    expect(b).toMatchObject({
      meaning: 'gap/crack',
      articles: ['ka'],
      plural: 'ki Spalten',
      example: 'Licht fiel durch.',
    });
    expect(parseBase('to disturb — Das störte mich.', 'stora', grammar)).toMatchObject({
      meaning: 'to disturb',
      example: 'Das störte mich.',
      articles: [],
    });
    expect(parseBase('ka/ko Umsta (Pl. ki Umstan) — bystander', 'Umsta', grammar).articles).toEqual(
      ['ka', 'ko'],
    );
  });
});

describe('csv import', () => {
  const csv = [
    'xx;en',
    'begina;to begin',
    'begina;to start',
    'begina;to begin',
    'kleba;to stick (du-form; er-form)',
    'Bedina;to serve ',
    'woha;to live',
    'leba;to live',
    'soba;as soon as (conjunction',
    'leer;',
  ].join('\n');
  const columns = { target: ['xx'], base: ['en'] };

  it('reads rows, joins extra delimiters and flags problems', () => {
    const table = readCsv(`\uFEFF${csv}`, columns);
    expect(table.delimiter).toBe(';');
    expect(table.header).toBe(true);
    expect(table.rows.find((r) => r.target === 'kleba')?.base).toBe('to stick (du-form; er-form)');
    const plan = planImport(table, [], { grammar });
    const warn = (t: string) => plan.rows.find((r) => r.row.target === t)?.warnings ?? [];
    expect(warn('kleba')).toContain('joined');
    expect(warn('Bedina')).toEqual(expect.arrayContaining(['capitalisedVerb', 'trimmed']));
    expect(warn('leba')).toContain('sameMeaning');
    expect(warn('soba')).toContain('unclosedBracket');
    expect(plan.counts).toEqual({ add: 6, merge: 1, skip: 1, error: 1 });
  });

  it('merges new meanings and puts every new card into one deck', () => {
    const existing = [card('c1', 'woha', 'to live', 'other')];
    const plan = planImport(readCsv(csv, columns), existing, { grammar });
    let n = 0;
    const result = applyImport(plan, existing, 'reading', 5, () => `n${++n}`, grammar);
    expect(result.added.every((c) => c.deckId === 'reading')).toBe(true);
    expect(result.added.find((c) => c.target === 'begina')?.base).toBe('to begin/to start');
    expect(result.added.some((c) => c.target === 'woha')).toBe(false);
    expect(result.updated).toEqual([]);
  });

  it('detects commas and quoted fields, and a swapped header', () => {
    const t = readCsv('en,xx\n"to say, to tell",saga\n', columns);
    expect(t.swapped).toBe(true);
    expect(t.rows[0]).toMatchObject({ target: 'saga', base: 'to say, to tell' });
  });
});

describe('asking custom cards', () => {
  const spalta = studyCard(card('s', 'Spalta', 'ka Spalta (Pl. ki Spalten) — gap'), grammar);
  const woha = studyCard(card('w', 'woha', 'to live'), grammar);
  const leba = studyCard(card('l', 'leba', 'to live'), grammar);
  const stosa = studyCard(card('t', 'stosa (an)', 'to bump into'), grammar);

  it('grades typed answers: article, typos, optional parts, synonyms', () => {
    expect(gradeTyped(toyProfile, spalta, 'ka Spalta').kind).toBe('right');
    expect(gradeTyped(toyProfile, spalta, 'Spalta')).toEqual({ kind: 'minor', slip: 'article' });
    expect(gradeTyped(toyProfile, spalta, 'ko Spalta').kind).toBe('wrong');
    expect(gradeTyped(toyProfile, spalta, 'ka Spatla')).toEqual({ kind: 'minor', slip: 'typo' });
    expect(gradeTyped(toyProfile, stosa, 'stosa').kind).toBe('right');
    expect(gradeTyped(toyProfile, stosa, 'stosa an').kind).toBe('right');
    expect(gradeTyped(toyProfile, woha, 'leba', [woha, leba]).kind).toBe('synonym');
    expect(gradeTyped(toyProfile, woha, 'xyz', [woha, leba]).kind).toBe('wrong');
  });

  it('offers one right option and wrong ones of the same word class only', () => {
    const pool = [woha, leba, stosa, spalta];
    for (let seed = 1; seed < 20; seed++) {
      const options = chooseOptions(woha, 'fromTarget', pool, createRng(seed));
      expect(options.filter((o) => o === 'to live')).toHaveLength(1);
      // leba means the same; spalta is a noun: only the verb stosa is left.
      expect(options).toEqual(expect.arrayContaining(['to live', solution(stosa, 'fromTarget')]));
      expect(options).toHaveLength(2);
    }
    // A class with no other card borrows from the rest.
    expect(chooseOptions(spalta, 'fromTarget', pool, createRng(3)).length).toBeGreaterThan(1);
  });

  it('keeps memory per direction; a wrong answer lowers mastery', () => {
    const scheduler = createFsrsScheduler();
    const day = 86_400_000;
    let mem = {};
    for (let i = 0; i < 4; i++)
      mem = remember(mem, scheduler, 'w', 'toTarget', 'good', i * 5 * day);
    const now = 16 * day;
    const known = cardMastery(mem, scheduler, 'w', 'toTarget', now);
    expect(known).toBeGreaterThan(0.5);
    expect(cardMastery(mem, scheduler, 'w', 'fromTarget', now)).toBe(0);
    mem = remember(mem, scheduler, 'w', 'toTarget', 'again', now);
    expect(cardMastery(mem, scheduler, 'w', 'toTarget', now)).toBeLessThan(known);
  });

  it('draws weak cards more often', () => {
    const rng = createRng(7);
    let weak = 0;
    for (let i = 0; i < 400; i++) {
      const [c] = drawCards(['weak', 'strong'], (x) => (x === 'weak' ? 0 : 1), 1, rng);
      if (c === 'weak') weak++;
    }
    expect(weak / 400).toBeGreaterThan(0.8);
    expect(new Set(drawCards([1, 2, 3], () => 0, 3, rng)).size).toBe(3);
  });
});

describe('rewards', () => {
  it('turns points into Jetons by their square root, plus daily and learning Jetons', () => {
    let s = newDungeon([p(2), m(2), w(3), m(3)], inOrder);
    for (const id of ['w3', 'm3', 'm2', 'p2']) s = play(s, id, true, id.startsWith('m'));
    const r = gameReward(dungeonOutcome(s), {
      firstToday: true,
      streaks: 0,
      learntBefore: 4,
      learntAfter: 11,
    });
    expect(Object.fromEntries(r.lines.map((l) => [l.reason, l.points]))).toEqual({
      room: 1,
      cleanRoom: 2,
      perfectKill: 2,
      win: 10,
      health: 20,
    });
    expect(r).toMatchObject({ points: 35, fromPoints: 5, daily: 2, learning: 2, jetons: 9 });
    const lost = gameReward(dungeonOutcome({ ...s, status: 'lost' }), {
      firstToday: false,
      streaks: 1,
      learntBefore: 0,
      learntAfter: 0,
    });
    expect(lost).toMatchObject({ points: 8, fromPoints: 2, daily: 0, jetons: 2 });
  });

  it('pays the Bogey for cards played, a win and columns saved', () => {
    const s = newBogey([], inOrder);
    const won: BogeyState = {
      ...s,
      status: 'won',
      columns: [[], [], [], [], [], [], [], [], [], []],
      stats: { ...s.stats, placed: 30 },
    };
    const r = gameReward(bogeyOutcome(won), {
      firstToday: true,
      streaks: 1,
      learntBefore: 0,
      learntAfter: 0,
    });
    expect(Object.fromEntries(r.lines.map((l) => [l.reason, l.points]))).toEqual({
      placed: 23,
      streak: 3,
      win: 10,
      column: 6,
    });
    expect(r.daily).toBe(2);
  });

  it('counts streak runs', () => {
    expect(streakRuns([true, true, true, false, true, true, true, true, true, true], 3)).toBe(3);
  });
});

describe('collectables', () => {
  const parts: SleeveParts = { palettes: 10, patterns: 8, inks: 3, borders: 5, emblems: 20 };
  const sources = { sleeves: parts, stickers: ['loewe', 'zebra'], rareItems: ['vogel'] };

  it('has hundreds of plain sleeves and round-trips their codes', () => {
    expect(sleeveCount(parts, 'common')).toBe(1200);
    const d = { palette: 3, pattern: 5, ink: 1, border: 2, emblem: 7, finish: 2 } as const;
    expect(parseSleeveCode(sleeveCode(d), parts)).toEqual(d);
    expect(parseSleeveCode('s.10.0.0.0.-1.0', parts)).toBeUndefined();
  });

  it('guarantees a rare item by the pity count', () => {
    const never: Rng = { ...createRng(1), next: () => 0.99 };
    let since = 0;
    const rare: boolean[] = [];
    for (let i = 0; i < 10; i++) {
      const pack = rollPack(never, sources, since);
      since = pack.sinceRare;
      rare.push(since === 0);
    }
    expect(rare).toEqual([false, false, false, false, true, false, false, false, false, true]);
  });

  it('rolls varied packs', () => {
    const rng = createRng(3);
    const keys = new Set<string>();
    for (let i = 0; i < 50; i++)
      for (const c of rollPack(rng, sources, 0).items) keys.add(collectableKey(c));
    expect(keys.size).toBeGreaterThan(80);
  });
});
