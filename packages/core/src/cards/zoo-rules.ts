import type { ActionError } from '../game/rules.js';
import { clamp, INITIAL_AGENT_STATS, round2, type Sim } from '../game/sim.js';
import { houseProblem } from '../game/layout.js';
import { luckyEgg } from '../breeding/rules.js';
import type { GameAction, LanguageOutcome } from '../game/state.js';
import { collectableKey, rollPack, type Collectable } from './collectables.js';
import { entryFee, packPrice, type CardEconomy } from './rewards.js';
import { sleeveParts, type CardGamePack, type Prize } from './schema.js';

/**
 * The card game's side of the world's rules: paying to play, Jetons in,
 * prizes and packs bought, helpers used up, boosts applied to the zoo.
 */

export interface CardGameContext {
  readonly pack: CardGamePack;
  readonly economy: CardEconomy;
}

type CardAction = Extract<
  GameAction,
  {
    type:
      'cardsStart' | 'cardsEnd' | 'buyPrize' | 'buyPack' | 'useHelper' | 'useBoost' | 'equipSleeve';
  }
>;

export function runCardAction(sim: Sim, action: CardAction): ActionError | null {
  const ctx = sim.ctx.cards;
  if (!ctx) return 'unknown';
  const cards = sim.state.cards;
  switch (action.type) {
    case 'cardsStart': {
      const fee = entryFee(sim.state.land?.length ?? 0, ctx.economy);
      const money = sim.resourceByRole('money');
      const cost = money ? { [money.id]: fee } : {};
      if (!sim.canAfford(cost)) return 'cannotAfford';
      sim.pay(cost);
      sim.state.cards = { ...cards, playing: true, fee };
      sim.events.push({ type: 'cardsStarted', fee });
      return null;
    }
    case 'cardsEnd': {
      if (!cards.playing) return 'notStarted';
      const refund = action.won ? Math.round(cards.fee * ctx.economy.winRefund) : 0;
      if (refund > 0) sim.addRole('money', refund);
      sim.state.cards = {
        ...cards,
        playing: false,
        fee: 0,
        jetons: cards.jetons + action.jetons,
        games: cards.games + 1,
        wins: cards.wins + (action.won ? 1 : 0),
        lastDay: Math.floor(sim.state.tick / sim.bal.dayTicks),
      };
      sim.count('cardGames');
      sim.events.push({ type: 'cardsEnded', jetons: action.jetons, won: action.won, refund });
      return null;
    }
    case 'buyPrize': {
      const prize = ctx.pack.prizes.find((p) => p.id === action.prize);
      if (prize?.price === undefined) return 'unknown';
      if (cards.jetons < prize.price) return 'noJetons';
      sim.state.cards = {
        ...cards,
        jetons: cards.jetons - prize.price,
        items: { ...cards.items, [prize.id]: (cards.items[prize.id] ?? 0) + 1 },
      };
      sim.events.push({ type: 'prizeBought', prize: prize.id });
      return null;
    }
    case 'buyPack':
      return buyPack(sim, ctx);
    case 'useHelper': {
      const prize = ctx.pack.prizes.find((p) => p.id === action.prize);
      if (!prize || !isHelper(prize)) return 'unknown';
      if (!cards.playing) return 'notStarted';
      if ((cards.items[prize.id] ?? 0) <= 0) return 'noItem';
      sim.state.cards = {
        ...cards,
        items: { ...cards.items, [prize.id]: (cards.items[prize.id] ?? 0) - 1 },
      };
      return null;
    }
    case 'useBoost':
      return useBoost(sim, ctx, action.prize, action.target, action.language);
    case 'equipSleeve':
      if (action.code !== null && !cards.owned.includes(action.code)) return 'noItem';
      if (action.code === null) {
        const plain = { ...cards };
        delete plain.sleeve;
        sim.state.cards = plain;
      } else {
        sim.state.cards = { ...cards, sleeve: action.code };
      }
      return null;
  }
}

export function isHelper(prize: Prize): boolean {
  const k = prize.effect.kind;
  return k === 'hint' || k === 'secondChance' || k === 'peek';
}

function buyPack(sim: Sim, ctx: CardGameContext): ActionError | null {
  const cards = sim.state.cards;
  const price = packPrice(cards.packs, ctx.economy);
  if (cards.jetons < price) return 'noJetons';
  const pack = rollPack(
    sim.rng,
    {
      sleeves: sleeveParts(ctx.pack.sleeves),
      stickers: ctx.pack.stickers,
      rareItems: ctx.pack.rareItems,
    },
    cards.sinceRare,
  );
  const owned = new Set(cards.owned);
  const items: Record<string, number> = { ...cards.items };
  let refund = 0;
  const got: { item: Collectable; duplicate: boolean }[] = [];
  for (const item of pack.items) {
    if (item.kind === 'item') {
      items[item.id] = (items[item.id] ?? 0) + 1;
      got.push({ item, duplicate: false });
      continue;
    }
    const key = collectableKey(item);
    const duplicate = owned.has(key);
    if (duplicate) refund += ctx.economy.duplicateRefund;
    owned.add(key);
    got.push({ item, duplicate });
  }
  sim.state.cards = {
    ...cards,
    jetons: cards.jetons - price + refund,
    packs: cards.packs + 1,
    sinceRare: pack.sinceRare,
    items,
    owned: [...owned],
  };
  sim.events.push({ type: 'packOpened', items: got, refund });
  return null;
}

function useBoost(
  sim: Sim,
  ctx: CardGameContext,
  prizeId: string,
  target: string | undefined,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const prize = ctx.pack.prizes.find((p) => p.id === prizeId);
  if (!prize || isHelper(prize)) return 'unknown';
  if ((sim.state.cards.items[prize.id] ?? 0) <= 0) return 'noItem';
  if (language?.severity === 'major') return 'misunderstood';
  const effect = prize.effect;
  switch (effect.kind) {
    case 'resource':
      sim.add(effect.resource, effect.amount);
      break;
    case 'visitors':
      sim.state.buffs.show = round2(
        Math.min(sim.bal.showCap, (sim.state.buffs.show ?? 0) + effect.share),
      );
      break;
    case 'healAll':
      for (const a of sim.state.agents) {
        if (a.homeUid !== null) a.stats.health = clamp((a.stats.health ?? 0) + 60);
      }
      break;
    case 'work':
      sim.state.workToday = Math.max(0, sim.state.workToday - effect.amount);
      break;
    case 'luckyEgg': {
      if (target === undefined) return 'notPaired';
      const error = luckyEgg(sim, target, language);
      if (error) return error;
      break;
    }
    case 'creature': {
      const def = sim.theme.agent(effect.agent);
      const home = sim.state.structures.find((s) => s.uid === target);
      if (!def) return 'unknown';
      if (!home) return 'noHome';
      const problem = houseProblem(sim.state, sim.theme, def.id, home);
      if (problem) return problem;
      const uid = sim.uid('a');
      sim.state.agents.push({
        uid,
        defId: def.id,
        homeUid: home.uid,
        stats: { ...INITIAL_AGENT_STATS },
        age: def.stats.adultAge ?? 0,
      });
      sim.events.push({ type: 'agentAdded', uid, defId: def.id });
      break;
    }
    default:
      return 'unknown';
  }
  const cards = sim.state.cards;
  sim.state.cards = {
    ...cards,
    items: { ...cards.items, [prize.id]: (cards.items[prize.id] ?? 0) - 1 },
  };
  sim.events.push({ type: 'boostUsed', prize: prize.id });
  return null;
}
