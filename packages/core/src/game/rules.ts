import { clamp, INITIAL_AGENT_STATS, round2, Sim } from './sim.js';
import { lifeCycle, lifeStage, sell } from './lifecycle.js';
import {
  levelFactor,
  PRICE_EFFECT,
  setPrice,
  sponsorIncome,
  upgrade,
  upgradeCost,
} from './economy.js';
import { checkAchievements, research, setSkin } from './progress.js';
import type { ItemId } from '../language/ids.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import type {
  AgentDef,
  Effect,
  EntityKind,
  EventTemplate,
  StructureDef,
} from '../theme/theme-pack.js';
import { unlockedEntities } from '../theme/unlocks.js';
import type { BreedingPack } from '../breeding/schema.js';
import type { Collectable } from '../cards/collectables.js';
import { runCardAction, type CardGameContext } from '../cards/zoo-rules.js';
import {
  ensureGenomes,
  luckyEgg,
  moveAnimal,
  noteHusbandry,
  pair,
  record,
  sendAway,
  unpair,
} from '../breeding/rules.js';
import { balanceOf, type Balance } from './balance.js';
import { appealOfScore, habitatScore, zooRating, type HabitatScore } from './habitat.js';
import { selfIntersects } from './geometry.js';
import { landPrice, ownsCell, parcelGrid, parcelKey, parcelStatus } from './land.js';
import {
  areaOf,
  capacityOf,
  cellsOf,
  contains,
  costAt,
  costForCells,
  covers,
  decorAt,
  findFreeSpot,
  fits,
  groundOf,
  houseProblem,
  needsPath,
  outlineProblem,
  placeOutline,
  reachable,
  sizeAllowed,
  sizeOf,
  structureAt,
} from './layout.js';
import { agentsWithRole, raiseEvent, residents, type ItemChooser } from './events.js';
import {
  cloneState,
  ROUTINE_KINDS,
  type ActiveEvent,
  type AgentInstance,
  type CareKind,
  type GameAction,
  type GameState,
  type GoalState,
  type LanguageOutcome,
  type RoutineKind,
  type StructureInstance,
} from './state.js';

/** What the rules need from outside the game state. */
export interface SimContext {
  readonly theme: LoadedTheme;
  /** Mean mastery (0..1) of a vocabulary set, from the learner model. */
  vocabMastery(setId: string): number;
  /** Mean mastery (0..1) of particular words; unlocks needing words stay shut without it. */
  wordMastery?(ids: readonly ItemId[]): number;
  /** Grammar skill (0..1) in a concept; unlocks needing grammar stay shut without it. */
  grammarSkill?(concept: string): number;
  /** Chooses an item for an event slot; the Game prefers the learner's weak items. */
  readonly chooseItem: ItemChooser;
  /** Optional weight multiplier for event templates (adaptive difficulty). */
  readonly templateWeight?: (template: EventTemplate) => number;
  /** Species bred for colour varieties (breeding cages, genes, stud book). */
  readonly breeding?: readonly BreedingPack[];
  /** The card game (Jetons, prizes, packs), if the theme has one. */
  readonly cards?: CardGameContext;
}

export type DomainEvent =
  | {
      readonly type: 'built';
      readonly uid: string;
      readonly defId: string;
      readonly quality: number;
    }
  | { readonly type: 'demolished'; readonly uid: string; readonly defId: string }
  /** A construction site was set up: `work` orders until it is ready. */
  | {
      readonly type: 'siteStarted';
      readonly uid: string;
      readonly defId: string;
      readonly work: number;
    }
  | {
      readonly type: 'siteProgress';
      readonly uid: string;
      readonly defId: string;
      readonly left: number;
    }
  | { readonly type: 'constructed'; readonly uid: string; readonly defId: string }
  | { readonly type: 'showHeld'; readonly homeUid: string; readonly visitors: number }
  | {
      readonly type: 'relocated';
      readonly agent: string;
      readonly from: string;
      readonly to: string;
      readonly count: number;
    }
  | {
      readonly type: 'painted';
      /** Null: ground on the open land (or in several places at once). */
      readonly uid: string | null;
      readonly terrain: string;
      readonly cells: number;
    }
  /** `uid` null: a natural thing put on the open land. */
  | { readonly type: 'furnished'; readonly uid: string | null; readonly item: string }
  | {
      readonly type: 'landBought';
      readonly x: number;
      readonly y: number;
      readonly price: Readonly<Record<string, number>>;
    }
  | { readonly type: 'drafted'; readonly uid: string; readonly defId: string }
  | {
      readonly type: 'upgraded';
      readonly uid: string;
      readonly defId: string;
      readonly level: number;
    }
  | {
      readonly type: 'achieved';
      readonly id: string;
      readonly reward: Readonly<Record<string, number>>;
    }
  | { readonly type: 'researched'; readonly id: string }
  /** An Academy session ended: knowledge earned; `good` if it also counts as well done. */
  | { readonly type: 'academyDone'; readonly knowledge: number; readonly good: boolean }
  /** An order served at an activity; `reputation` is its new total. */
  | {
      readonly type: 'served';
      readonly activity: string;
      readonly points: number;
      readonly reputation: number;
    }
  | { readonly type: 'sponsorGained'; readonly defId: string }
  | { readonly type: 'sponsorLost'; readonly defId: string }
  | { readonly type: 'moved'; readonly uid: string; readonly resized: boolean }
  | { readonly type: 'agentAdded'; readonly uid: string; readonly defId: string }
  | {
      readonly type: 'agentBorn';
      readonly uid: string;
      readonly defId: string;
      readonly homeUid: string;
      /** Bred species: its name, and whether nobody here looked like it before. */
      readonly name?: string;
      readonly newLook?: boolean;
    }
  | { readonly type: 'paired'; readonly a: string; readonly b: string; readonly homeUid: string }
  | { readonly type: 'unpaired'; readonly uid: string }
  | {
      readonly type: 'animalMoved';
      readonly uid: string;
      readonly from: string | null;
      readonly to: string;
    }
  | { readonly type: 'recorded'; readonly uid: string }
  | {
      readonly type: 'sentAway';
      readonly uid: string;
      readonly defId: string;
      readonly name: string;
      readonly reward: number;
      /** The zoo of the offer it went for (index into the breeding pack's zoos). */
      readonly zoo: number | undefined;
    }
  | { readonly type: 'luckyEgg'; readonly uid: string }
  | { readonly type: 'cardsStarted'; readonly fee: number }
  | {
      readonly type: 'cardsEnded';
      readonly jetons: number;
      readonly won: boolean;
      /** Money back for a won game. */
      readonly refund: number;
    }
  | { readonly type: 'prizeBought'; readonly prize: string }
  | {
      readonly type: 'packOpened';
      readonly items: readonly { readonly item: Collectable; readonly duplicate: boolean }[];
      /** Jetons back for duplicates. */
      readonly refund: number;
    }
  | { readonly type: 'boostUsed'; readonly prize: string }
  | { readonly type: 'offerReceived'; readonly uid: string }
  | { readonly type: 'offerExpired'; readonly uid: string }
  | {
      readonly type: 'agentDied';
      readonly uid: string;
      readonly defId: string;
      readonly cause: 'hunger' | 'illness' | 'age';
      readonly homeUid: string | null;
    }
  | {
      readonly type: 'agentSold';
      readonly uid: string;
      readonly defId: string;
      readonly price: Readonly<Record<string, number>>;
      readonly homeUid: string | null;
    }
  | { readonly type: 'bought'; readonly resource: string; readonly amount: number }
  | { readonly type: 'fed'; readonly homeUid: string; readonly agents: number }
  | {
      readonly type: 'cared';
      readonly homeUid: string;
      readonly kind: CareKind;
      readonly agents: number;
    }
  | { readonly type: 'eventRaised'; readonly uid: string; readonly templateId: string }
  | {
      readonly type: 'eventResolved';
      readonly uid: string;
      readonly reactionId: string;
      readonly appropriate: boolean;
      /** False if the spoken reply was misunderstood (no effect). */
      readonly understood: boolean;
    }
  | { readonly type: 'orderUnderstood' }
  | { readonly type: 'routineSet'; readonly homeUid: string; readonly kind: RoutineKind }
  | { readonly type: 'routineDropped'; readonly homeUid: string; readonly kind: RoutineKind }
  | {
      readonly type: 'routinesDone';
      readonly done: number;
      /** Routines the keepers could not do this morning, and why. */
      readonly skipped: readonly {
        readonly homeUid: string;
        readonly kind: RoutineKind;
        readonly error: ActionError;
      }[];
    }
  | { readonly type: 'goalSet'; readonly templateId: string }
  | {
      readonly type: 'goalCompleted';
      readonly templateId: string;
      readonly reward: Readonly<Record<string, number>>;
    }
  | { readonly type: 'goalMissed'; readonly templateId: string }
  | { readonly type: 'questionRaised'; readonly uid: string }
  | { readonly type: 'questionAnswered'; readonly uid: string; readonly correct: boolean }
  | { readonly type: 'questionExpired'; readonly uid: string }
  | { readonly type: 'eventExpired'; readonly uid: string; readonly templateId: string }
  | {
      readonly type: 'dayEnded';
      readonly day: number;
      readonly visitors: number;
      readonly income: number;
      readonly expenses: number;
      readonly breakdown?: Readonly<Record<string, number>>;
    }
  | { readonly type: 'unlocked'; readonly kind: EntityKind; readonly id: string }
  /** The evening rating changed; `best`: never this good before (opens land). */
  | { readonly type: 'rated'; readonly stars: number; readonly best: boolean }
  | { readonly type: 'buff'; readonly key: string; readonly value: number }
  | { readonly type: 'commandDelayed'; readonly dueTick: number; readonly action: GameAction }
  | { readonly type: 'commandMisunderstood'; readonly action: GameAction }
  | { readonly type: 'commandFailed'; readonly action: GameAction; readonly error: ActionError };

export type ActionError =
  | 'unknown'
  | 'locked'
  | 'blocked'
  | 'cannotAfford'
  | 'noHome'
  | 'wrongHome'
  | 'homeFull'
  | 'homeOccupied'
  | 'occupied'
  | 'nobodyHome'
  | 'notOpen'
  /** The keepers have no time left today: hire more. */
  | 'noStaff'
  /** A routine needs more practice: give the order a few more times without mistakes. */
  | 'notReady'
  /** That size isn't possible for this structure. */
  | 'badSize'
  /** The word was not understood (a wrong answer): nothing is built or bought. */
  | 'misunderstood'
  /** Already at the highest level. */
  | 'maxLevel'
  /** Still a construction site: the workers must finish it first. */
  | 'underConstruction'
  /** Not a construction site (nothing left to build). */
  | 'notSite'
  /** That home already had its show today. */
  | 'alreadyToday'
  // Breeding
  /** No free breeding cage in that home. */
  | 'noCage'
  | 'sameSex'
  | 'tooYoung'
  | 'alreadyPaired'
  | 'notPaired'
  | 'alreadyRecorded'
  /** Young must be in the stud book before they leave. */
  | 'notRecorded'
  /** The animal doesn't look like the letter asks. */
  | 'noMatch'
  // Card game
  /** No card game is running (the entry fee wasn't paid). */
  | 'notStarted'
  | 'noJetons'
  /** That prize or collectable isn't owned. */
  | 'noItem';

export type ActionResult =
  | { readonly ok: true; readonly state: GameState; readonly events: readonly DomainEvent[] }
  | { readonly ok: false; readonly error: ActionError };

// ------------------------------------------------------------------ actions

function run(sim: Sim, action: GameAction): ActionError | null {
  switch (action.type) {
    case 'build':
      return build(sim, action);
    case 'buyLand':
      return buyLand(sim, action.x, action.y);
    case 'draft':
      return draft(sim, action.structure, action.points, action.uid);
    case 'dropDraft': {
      const before = sim.state.drafts.length;
      sim.state.drafts = sim.state.drafts.filter((d) => d.uid !== action.uid);
      return sim.state.drafts.length === before ? 'unknown' : null;
    }
    case 'paint':
      if (action.language?.severity === 'major') return 'misunderstood';
      return action.uid === undefined
        ? paintAnywhere(sim, action.terrain, action.cells)
        : paint(sim, action.uid, action.terrain, action.cells);
    case 'furnish': {
      const uid = action.uid ?? habitatAt(sim, action);
      if (uid === undefined) return decorate(sim, action.item, action.x, action.y, action.language);
      return furnish(sim, uid, action.item, action.x, action.y, action.language);
    }
    case 'move':
      return move(sim, action);
    case 'reshape':
      return reshape(sim, action.uid, action.outline);
    case 'moveItem':
      return moveItem(sim, action.uid, action.from, action.to);
    case 'unfurnish': {
      const uid = action.uid ?? habitatAt(sim, action);
      if (uid === undefined) {
        const before = sim.state.decor.length;
        sim.state.decor = sim.state.decor.filter((d) => d.x !== action.x || d.y !== action.y);
        return sim.state.decor.length === before ? 'unknown' : null;
      }
      const s = sim.state.structures.find((x) => x.uid === uid);
      const at = s?.items?.findIndex((i) => s.x + i.x === action.x && s.y + i.y === action.y);
      if (!s?.items || at === undefined || at < 0) return 'unknown';
      s.items.splice(at, 1);
      return null;
    }
    case 'demolish':
      return demolish(sim, action.uid);
    case 'sell':
      return sell(sim, action.uid);
    case 'upgrade':
      if (sim.state.structures.find((s) => s.uid === action.uid)?.site !== undefined) {
        return 'underConstruction';
      }
      return upgrade(sim, action.uid, action.language);
    case 'construct':
      return construct(sim, action.uid, action.language);
    case 'show':
      return show(sim, action.homeUid, action.language);
    case 'relocate':
      return relocate(sim, action.agent, action.from, action.to, action.language);
    case 'setPrice':
      return setPrice(sim, action.uid, action.price);
    case 'setSkin':
      return setSkin(sim, action.uid, action.skin);
    case 'research':
      return research(sim, action.id);
    case 'addAgent':
      return addAgent(sim, action.agent, action.homeUid, action.language);
    case 'feed':
      return feed(sim, action.homeUid, action.language);
    case 'care':
      return care(sim, action.homeUid, action.kind, action.language);
    case 'react':
      return react(sim, action.eventUid, action.reactionId, action.language);
    case 'setRoutine':
      return setRoutine(sim, action.homeUid, action.kind);
    case 'dropRoutine': {
      const before = sim.state.routines.length;
      sim.state.routines = sim.state.routines.filter(
        (r) => r.homeUid !== action.homeUid || r.kind !== action.kind,
      );
      if (sim.state.routines.length === before) return 'unknown';
      sim.events.push({ type: 'routineDropped', homeUid: action.homeUid, kind: action.kind });
      return null;
    }
    case 'planDay':
      planDay(sim);
      return null;
    case 'startDay':
      planDay(sim);
      sim.state.briefedDay = Math.max(
        sim.state.briefedDay,
        Math.floor(sim.state.tick / sim.bal.dayTicks),
      );
      return null;
    case 'answerQuestion':
      return answerQuestion(sim, action.uid, action.language);
    case 'buy':
      return buy(sim, action.resource, action.amount);
    case 'advance':
      for (let i = 0; i < Math.min(action.ticks, sim.bal.dayTicks * 7); i++) tick(sim);
      return null;
    case 'academyReward':
      academyReward(sim, action.accuracy, action.answers);
      return null;
    case 'serve':
      serve(sim, action.activity, action.points);
      return null;
    case 'pair':
      return pair(sim, action.a, action.b, action.language);
    case 'unpair':
      return unpair(sim, action.uid, action.language);
    case 'moveAnimal':
      return moveAnimal(sim, action.uid, action.to, action.language);
    case 'record':
      return record(sim, action.uid, action.language);
    case 'sendAway':
      return sendAway(sim, action.uid, action.offer, action.language);
    case 'luckyEgg':
      return luckyEgg(sim, action.uid, action.language);
    case 'cardsStart':
    case 'cardsEnd':
    case 'buyPrize':
    case 'buyPack':
    case 'useHelper':
    case 'useBoost':
    case 'equipSleeve':
      return runCardAction(sim, action);
  }
}

/** An order served at an activity: reputation and counts grow (the activity decides the points). */
function serve(sim: Sim, activity: string, points: number): void {
  const before = sim.state.activities[activity] ?? { reputation: 0, served: 0, perfect: 0 };
  const after = {
    reputation: before.reputation + points,
    served: before.served + 1,
    perfect: before.perfect + (points >= 3 ? 1 : 0),
  };
  sim.state.activities[activity] = after;
  sim.count('served');
  sim.events.push({ type: 'served', activity, points, reputation: after.reputation });
}

function build(sim: Sim, action: Extract<GameAction, { type: 'build' }>): ActionError | null {
  const { structure: defId, x, y, language } = action;
  const def = sim.theme.structure(defId);
  if (!def) return 'unknown';
  if (!sim.unlocked('structure', def.id)) return 'locked';
  const outline = action.outline;
  let placed: Pick<StructureInstance, 'x' | 'y' | 'w' | 'h' | 'outline'>;
  let cost: Record<string, number>;
  if (outline) {
    const problem = outlineProblem(sim.theme, def, outline);
    if (problem) return problem;
    if (!fits(sim.state, sim.theme, def, 0, 0, def.size, undefined, outline)) return 'blocked';
    placed = placeOutline(outline);
    cost = costForCells(
      def,
      areaOf(sim.theme, { uid: '', defId, quality: 1, condition: 100, ...placed }),
    );
  } else {
    const size = { w: action.w ?? def.size.w, h: action.h ?? def.size.h };
    if (!sizeAllowed(def, size)) return 'badSize';
    if (!fits(sim.state, sim.theme, def, x, y, size)) return 'blocked';
    placed = { x, y, ...(def.resizable ? { w: size.w, h: size.h } : {}) };
    cost = costAt(def, size);
  }
  if (language?.severity === 'major') return 'misunderstood';
  if (!sim.canAfford(cost)) return 'cannotAfford';
  sim.pay(cost);
  const quality = round2(1 + sim.bal.qualityBonus * (language?.score ?? 0));
  const uid = sim.uid('s');
  const s: StructureInstance = { uid, defId, quality, condition: 100, ...placed };
  const work = siteWork(sim, def, cost);
  if (work > 0) s.site = work;
  if (def.ground !== undefined) takeInLand(sim, s);
  sim.state.structures.push(s);
  if (action.draft !== undefined) {
    sim.state.drafts = sim.state.drafts.filter((d) => d.uid !== action.draft);
  }
  sim.events.push({ type: 'built', uid, defId, quality });
  if (work > 0) sim.events.push({ type: 'siteStarted', uid, defId, work });
  return null;
}

/**
 * Orders the workers must give to finish a new structure: one per
 * `build.workPer` of its price (paths are laid at once). 0: ready at once.
 */
function siteWork(sim: Sim, def: StructureDef, cost: Readonly<Record<string, number>>): number {
  if (sim.bal.buildWorkPer <= 0 || def.category === 'path') return 0;
  const money = sim.resourceByRole('money');
  const price = money ? (cost[money.id] ?? 0) : 0;
  return Math.floor(price / sim.bal.buildWorkPer);
}

/** The workers build on at a construction site: one order, one step, from the day's work time. */
function construct(
  sim: Sim,
  uid: string,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const s = sim.state.structures.find((x) => x.uid === uid);
  if (!s) return 'unknown';
  if (s.site === undefined) return 'notSite';
  if (language?.severity === 'major') return 'misunderstood';
  const noTime = useWork(sim);
  if (noTime) return noTime;
  const left = s.site - 1;
  if (left > 0) {
    s.site = left;
    sim.events.push({ type: 'siteProgress', uid, defId: s.defId, left });
  } else {
    delete s.site;
    sim.count('constructed');
    sim.events.push({ type: 'constructed', uid, defId: s.defId });
  }
  return null;
}

/**
 * A feeding show: the keepers feed a home's animals in front of the visitors.
 * More visitors today (up to a cap for all shows) and a little satisfaction;
 * one show per home and day, from the day's work time.
 */
function show(
  sim: Sim,
  homeUid: string,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const home = sim.state.structures.find((x) => x.uid === homeUid);
  if (!home) return 'unknown';
  if (sim.occupants(homeUid).length === 0) return 'nobodyHome';
  const today = sim.state.today.shows ?? [];
  if (today.includes(homeUid)) return 'alreadyToday';
  if (language?.severity === 'major') return 'misunderstood';
  const noTime = useWork(sim);
  if (noTime) return noTime;
  sim.state.today = { ...sim.state.today, shows: [...today, homeUid] };
  const value = round2(
    Math.min(sim.bal.showCap, (sim.state.buffs.show ?? 0) + sim.bal.showVisitors),
  );
  sim.state.buffs.show = value;
  const satisfaction = sim.resourceByRole('satisfaction');
  if (satisfaction) sim.add(satisfaction.id, sim.bal.showSatisfaction);
  sim.count('shows');
  sim.events.push({ type: 'showHeld', homeUid, visitors: value });
  return null;
}

/** Every animal of a species moves to another home that can take them all. */
function relocate(
  sim: Sim,
  agent: string,
  from: string,
  to: string,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const target = sim.state.structures.find((x) => x.uid === to);
  const moving = sim.state.agents.filter((a) => a.homeUid === from && a.defId === agent);
  if (!target || from === to || moving.length === 0) return 'unknown';
  const problem = houseProblem(sim.state, sim.theme, agent, target);
  if (problem) return problem;
  const room = capacityOf(sim.theme, target) - sim.occupants(to).length;
  if (room < moving.length) return 'homeFull';
  if (language?.severity === 'major') return 'misunderstood';
  const noTime = useWork(sim);
  if (noTime) return noTime;
  for (const a of moving) a.homeUid = to;
  // Routines belong to the home: they go with the last residents.
  if (sim.occupants(from).length === 0) {
    sim.state.routines = sim.state.routines.map((r) =>
      r.homeUid === from ? { ...r, homeUid: to } : r,
    );
  }
  sim.events.push({ type: 'relocated', agent, from, to, count: moving.length });
  return null;
}

/** A new habitat takes in the ground laid and the natural things standing where it is built. */
function takeInLand(sim: Sim, s: StructureInstance): void {
  const { w } = sizeOf(sim.theme, s);
  const ground = groundOf(sim.theme, s);
  let changed = false;
  const items: NonNullable<StructureInstance['items']> = [];
  for (const c of cellsOf(sim.theme, s)) {
    const k = `${c.x},${c.y}`;
    const t = sim.state.groundAt[k];
    if (t !== undefined) {
      ground[(c.y - s.y) * w + (c.x - s.x)] = t;
      changed = true;
    }
    const d = decorAt(sim.state, c);
    if (d) items.push({ defId: d.defId, x: c.x - s.x, y: c.y - s.y });
  }
  if (changed) s.ground = ground;
  if (items.length > 0) s.items = items;
  // Whatever stands on the fence line (not inside) is cleared away.
  sim.state.decor = sim.state.decor.filter((d) => !covers(sim.theme, s, d));
}

/** Buys a parcel of land next to the zoo's land. */
function buyLand(sim: Sim, x: number, y: number): ActionError | null {
  const grid = parcelGrid(sim.theme);
  if (!grid || x >= grid.cols || y >= grid.rows) return 'unknown';
  const status = parcelStatus(sim.state, sim.theme, x, y);
  if (status === 'owned') return 'unknown';
  if (status === 'far') return 'blocked';
  if (status === 'needStars') return 'locked';
  const money = sim.resourceByRole('money');
  const price = money ? { [money.id]: landPrice(sim.state, sim.theme) } : {};
  if (!sim.canAfford(price)) return 'cannotAfford';
  sim.pay(price);
  sim.state.land = [...(sim.state.land ?? []), parcelKey(x, y)];
  sim.count('land');
  sim.events.push({ type: 'landBought', x, y, price });
  return null;
}

/** Saves the posts of a fence still being drawn (free; nothing is built until it is closed). */
function draft(
  sim: Sim,
  defId: string,
  points: readonly { x: number; y: number }[],
  uid: string | undefined,
): ActionError | null {
  const def = sim.theme.structure(defId);
  if (!def?.outline) return 'unknown';
  if (!sim.unlocked('structure', def.id)) return 'locked';
  if (points.length > 1 && selfIntersects(points, false)) return 'blocked';
  const bal = sim.bal;
  if (points.some((p) => p.x > bal.mapWidth || p.y > bal.mapHeight)) return 'blocked';
  const existing = uid === undefined ? undefined : sim.state.drafts.find((d) => d.uid === uid);
  if (uid !== undefined && !existing) return 'unknown';
  if (existing) {
    existing.points = points.map((p) => ({ x: p.x, y: p.y }));
    sim.events.push({ type: 'drafted', uid: existing.uid, defId });
    return null;
  }
  const id = sim.uid('d');
  sim.state.drafts.push({ uid: id, defId, points: points.map((p) => ({ x: p.x, y: p.y })) });
  sim.events.push({ type: 'drafted', uid: id, defId });
  return null;
}

/** The habitat whose own cell this is, if any. */
function habitatAt(sim: Sim, c: { x: number; y: number }): string | undefined {
  const s = sim.state.structures.find((v) => contains(sim.theme, v, c));
  return s && capacityOf(sim.theme, s) > 0 ? s.uid : undefined;
}

/**
 * Ground anywhere on the zoo's land: habitat cells get it as their ground,
 * open cells as the land's ground; cells under other structures are skipped.
 */
function paintAnywhere(
  sim: Sim,
  terrainId: string,
  cells: readonly { x: number; y: number }[],
): ActionError | null {
  const terrain = sim.theme.terrain(terrainId);
  if (!terrain) return 'unknown';
  const byHome = new Map<string, { x: number; y: number }[]>();
  const open: string[] = [];
  for (const c of cells) {
    if (!ownsCell(sim.state, sim.theme, c)) continue;
    const s = structureAt(sim.state, sim.theme, c);
    if (!s) {
      const k = `${c.x},${c.y}`;
      if (sim.state.groundAt[k] !== terrainId && !open.includes(k)) open.push(k);
    } else if (sim.structureDef(s)?.ground !== undefined && contains(sim.theme, s, c)) {
      byHome.set(s.uid, [...(byHome.get(s.uid) ?? []), c]);
    }
  }
  const changedIn = [...byHome].map(([uid, list]) => {
    const s = sim.state.structures.find((v) => v.uid === uid);
    if (!s) return { uid, idx: [] as number[] };
    const ground = groundOf(sim.theme, s);
    const { w } = sizeOf(sim.theme, s);
    const idx = [...new Set(list.map((c) => (c.y - s.y) * w + (c.x - s.x)))].filter(
      (i) => ground[i] !== terrainId,
    );
    return { uid, idx };
  });
  const total = open.length + changedIn.reduce((n, h) => n + h.idx.length, 0);
  if (total === 0) return cells.some((c) => ownsCell(sim.state, sim.theme, c)) ? null : 'blocked';
  const cost = Object.fromEntries(Object.entries(terrain.cost).map(([id, n]) => [id, n * total]));
  if (!sim.canAfford(cost)) return 'cannotAfford';
  sim.pay(cost);
  for (const k of open) sim.state.groundAt[k] = terrainId;
  for (const { uid, idx } of changedIn) {
    const s = sim.state.structures.find((v) => v.uid === uid);
    if (!s || idx.length === 0) continue;
    const ground = groundOf(sim.theme, s);
    for (const i of idx) ground[i] = terrainId;
    s.ground = ground;
  }
  const only = changedIn.filter((h) => h.idx.length > 0);
  const uid = open.length === 0 && only.length === 1 ? (only[0]?.uid ?? null) : null;
  sim.events.push({ type: 'painted', uid, terrain: terrainId, cells: total });
  return null;
}

/** A natural thing on a free cell of the zoo's open land. */
function decorate(
  sim: Sim,
  itemId: string,
  x: number,
  y: number,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const def = sim.theme.furnishing(itemId);
  if (!def) return 'unknown';
  if (!sim.unlocked('furnishing', def.id)) return 'locked';
  if (!def.natural) return 'blocked';
  if (!ownsCell(sim.state, sim.theme, { x, y })) return 'blocked';
  if (structureAt(sim.state, sim.theme, { x, y }) || decorAt(sim.state, { x, y })) return 'blocked';
  if (language?.severity === 'major') return 'misunderstood';
  if (!sim.canAfford(def.cost)) return 'cannotAfford';
  sim.pay(def.cost);
  sim.state.decor.push({ defId: def.id, x, y });
  sim.events.push({ type: 'furnished', uid: null, item: def.id });
  return null;
}

/** New ground for some cells of a structure; only changed cells are paid for. */
function paint(
  sim: Sim,
  uid: string,
  terrainId: string,
  cells: readonly { x: number; y: number }[],
): ActionError | null {
  const s = sim.state.structures.find((x) => x.uid === uid);
  const terrain = sim.theme.terrain(terrainId);
  if (!s || !terrain || !sim.structureDef(s)?.ground) return 'unknown';
  if (!cells.every((c) => contains(sim.theme, s, c))) return 'blocked';
  const ground = groundOf(sim.theme, s);
  const { w } = sizeOf(sim.theme, s);
  const changed = [...new Set(cells.map((c) => (c.y - s.y) * w + (c.x - s.x)))].filter(
    (i) => ground[i] !== terrainId,
  );
  if (changed.length === 0) return null;
  const cost = Object.fromEntries(
    Object.entries(terrain.cost).map(([id, n]) => [id, n * changed.length]),
  );
  if (!sim.canAfford(cost)) return 'cannotAfford';
  sim.pay(cost);
  for (const i of changed) ground[i] = terrainId;
  s.ground = ground;
  sim.events.push({ type: 'painted', uid, terrain: terrainId, cells: changed.length });
  return null;
}

/** A furnishing in one free cell of a habitat; residents like a well-said placement. */
function furnish(
  sim: Sim,
  uid: string,
  itemId: string,
  x: number,
  y: number,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const s = sim.state.structures.find((v) => v.uid === uid);
  const def = sim.theme.furnishing(itemId);
  if (!s || !def || capacityOf(sim.theme, s) === 0) return 'unknown';
  if (!sim.unlocked('furnishing', def.id)) return 'locked';
  if (!contains(sim.theme, s, { x, y })) return 'blocked';
  const items = s.items ?? [];
  if (items.some((i) => s.x + i.x === x && s.y + i.y === y)) return 'blocked';
  if (language?.severity === 'major') return 'misunderstood';
  if (!sim.canAfford(def.cost)) return 'cannotAfford';
  sim.pay(def.cost);
  s.items = [...items, { defId: def.id, x: x - s.x, y: y - s.y }];
  for (const a of sim.occupants(uid)) {
    a.stats.happiness = clamp((a.stats.happiness ?? 0) + 5 * (language?.score ?? 0));
  }
  sim.events.push({ type: 'furnished', uid, item: def.id });
  return null;
}

/**
 * Moves (and for resizable structures resizes) a structure. Moving costs a
 * share of the building cost; growing costs the extra area, shrinking gives
 * nothing back. A home can't shrink below its residents.
 */
function move(sim: Sim, action: Extract<GameAction, { type: 'move' }>): ActionError | null {
  const s = sim.state.structures.find((v) => v.uid === action.uid);
  const def = s ? sim.structureDef(s) : undefined;
  if (!s || !def) return 'unknown';
  const old = sizeOf(sim.theme, s);
  const size = { w: action.w ?? old.w, h: action.h ?? old.h };
  const resized = size.w !== old.w || size.h !== old.h;
  const moved = action.x !== s.x || action.y !== s.y;
  if (!resized && !moved) return null;
  if (s.outline) {
    // Drawn structures move as they are; a new shape means drawing a new fence.
    if (resized) return 'badSize';
    const posts = s.outline.map((p) => ({ x: action.x + p.x, y: action.y + p.y }));
    if (!fits(sim.state, sim.theme, def, 0, 0, def.size, s.uid, posts)) return 'blocked';
  } else {
    if (!sizeAllowed(def, size)) return 'badSize';
    if (!fits(sim.state, sim.theme, def, action.x, action.y, size, s.uid)) return 'blocked';
  }
  if (resized) {
    const capacity = capacityOf(sim.theme, { ...s, w: size.w, h: size.h });
    if (sim.occupants(s.uid).length > capacity) return 'homeFull';
  }
  const before = costForCells(def, areaOf(sim.theme, s));
  const after = resized ? costAt(def, size) : before;
  const cost = Object.fromEntries(
    Object.keys({ ...before, ...after }).map((id) => {
      const grow = Math.max(0, (after[id] ?? 0) - (before[id] ?? 0));
      const fee = moved && !resized ? Math.round((before[id] ?? 0) * sim.bal.moveShare) : 0;
      return [id, grow + fee];
    }),
  );
  if (!sim.canAfford(cost)) return 'cannotAfford';
  sim.pay(cost);
  if (resized) {
    // Ground and furnishings stay where they are on the map; what falls outside is dropped.
    const dx = s.x - action.x;
    const dy = s.y - action.y;
    const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < size.w && y < size.h;
    if (def.ground !== undefined) {
      const ground = groundOf(sim.theme, s);
      s.ground = Array.from({ length: size.w * size.h }, (_, i) => {
        const ox = (i % size.w) - dx;
        const oy = Math.floor(i / size.w) - dy;
        return ox >= 0 && oy >= 0 && ox < old.w && oy < old.h
          ? (ground[oy * old.w + ox] ?? def.ground ?? '')
          : (def.ground ?? '');
      });
    }
    if (s.items) {
      s.items = s.items
        .map((i) => ({ ...i, x: i.x + dx, y: i.y + dy }))
        .filter((i) => inside(i.x, i.y));
    }
    s.w = size.w;
    s.h = size.h;
  }
  s.x = action.x;
  s.y = action.y;
  sim.events.push({ type: 'moved', uid: s.uid, resized });
  return null;
}

/**
 * A new fence for a drawn structure. Growing costs the extra area, shrinking
 * gives nothing back, and a home can't get too small for its residents.
 * Ground and furnishings keep their place on the map; what falls outside goes.
 */
function reshape(
  sim: Sim,
  uid: string,
  outline: readonly { x: number; y: number }[],
): ActionError | null {
  const s = sim.state.structures.find((v) => v.uid === uid);
  const def = s ? sim.structureDef(s) : undefined;
  if (!s || !def?.outline || !s.outline) return 'unknown';
  const problem = outlineProblem(sim.theme, def, outline);
  if (problem) return problem;
  if (!fits(sim.state, sim.theme, def, 0, 0, def.size, s.uid, outline)) return 'blocked';
  const placed = placeOutline(outline);
  const next: StructureInstance = { ...s, ...placed };
  if (sim.occupants(s.uid).length > capacityOf(sim.theme, next)) return 'homeFull';
  const before = costForCells(def, areaOf(sim.theme, s));
  const after = costForCells(def, areaOf(sim.theme, next));
  const cost = Object.fromEntries(
    Object.keys(after).map((id) => [id, Math.max(0, (after[id] ?? 0) - (before[id] ?? 0))]),
  );
  if (!sim.canAfford(cost)) return 'cannotAfford';
  sim.pay(cost);
  const inside = new Set(cellsOf(sim.theme, next).map((c) => `${c.x},${c.y}`));
  if (def.ground !== undefined) {
    const old = groundOf(sim.theme, s);
    const oldW = s.w ?? def.size.w;
    const oldH = s.h ?? def.size.h;
    next.ground = Array.from({ length: placed.w * placed.h }, (_, i) => {
      const x = placed.x + (i % placed.w) - s.x;
      const y = placed.y + Math.floor(i / placed.w) - s.y;
      return x >= 0 && y >= 0 && x < oldW && y < oldH
        ? (old[y * oldW + x] ?? def.ground ?? '')
        : (def.ground ?? '');
    });
  }
  if (s.items) {
    next.items = s.items
      .map((i) => ({ ...i, x: i.x + s.x - placed.x, y: i.y + s.y - placed.y }))
      .filter((i) => inside.has(`${i.x + placed.x},${i.y + placed.y}`));
  }
  Object.assign(s, next);
  sim.events.push({ type: 'moved', uid: s.uid, resized: true });
  return null;
}

/** Moves a furnishing within its habitat (free). */
function moveItem(
  sim: Sim,
  uid: string,
  from: { x: number; y: number },
  to: { x: number; y: number },
): ActionError | null {
  const s = sim.state.structures.find((v) => v.uid === uid);
  const item = s?.items?.find((i) => s.x + i.x === from.x && s.y + i.y === from.y);
  if (!s?.items || !item) return 'unknown';
  if (!contains(sim.theme, s, to)) return 'blocked';
  if (s.items.some((i) => i !== item && s.x + i.x === to.x && s.y + i.y === to.y)) {
    return 'blocked';
  }
  s.items = s.items.map((i) => (i === item ? { ...i, x: to.x - s.x, y: to.y - s.y } : i));
  return null;
}

function demolish(sim: Sim, uid: string): ActionError | null {
  const structure = sim.state.structures.find((s) => s.uid === uid);
  if (!structure) return 'unknown';
  if (sim.occupants(uid).length > 0) return 'occupied';
  sim.state.structures = sim.state.structures.filter((s) => s.uid !== uid);
  sim.events.push({ type: 'demolished', uid, defId: structure.defId });
  return null;
}

function addAgent(
  sim: Sim,
  defId: string,
  homeUid: string | undefined,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const def = sim.theme.agent(defId);
  if (!def) return 'unknown';
  if (!sim.unlocked('agent', def.id)) return 'locked';
  let home: string | null = null;
  if (def.housedIn.length > 0) {
    if (homeUid === undefined) return 'noHome';
    const structure = sim.state.structures.find((s) => s.uid === homeUid);
    if (!structure) return 'wrongHome';
    const problem = houseProblem(sim.state, sim.theme, defId, structure);
    if (problem) return problem;
    home = homeUid;
  }
  if (language?.severity === 'major') return 'misunderstood';
  if (!sim.canAfford(def.cost)) return 'cannotAfford';
  sim.pay(def.cost);
  const uid = sim.uid('a');
  const happiness = clamp(INITIAL_AGENT_STATS.happiness + 20 * (language?.score ?? 0));
  sim.state.agents.push({
    uid,
    defId,
    homeUid: home,
    stats: { ...INITIAL_AGENT_STATS, happiness },
    ...(def.housedIn.length > 0 ? { age: def.stats.adultAge ?? 0 } : {}),
  });
  sim.events.push({ type: 'agentAdded', uid, defId });
  return null;
}

/** Care orders keepers can carry out per day: a base amount plus each keeper's share. */
export function workCapacity(state: GameState, theme: LoadedTheme): number {
  const bal = balanceOf(theme.pack);
  return (
    bal.baseWorkPerDay +
    agentsWithRole(state, theme, 'staff').reduce(
      (sum, a) => sum + (theme.agent(a.defId)?.stats.carePerDay ?? 0),
      0,
    )
  );
}

function useWork(sim: Sim): ActionError | null {
  if (sim.state.workToday >= workCapacity(sim.state, sim.theme)) return 'noStaff';
  sim.state.workToday++;
  return null;
}

/** Keepers do `kind` for a home every morning from now on. */
function setRoutine(sim: Sim, homeUid: string, kind: RoutineKind): ActionError | null {
  if (!sim.state.structures.some((s) => s.uid === homeUid)) return 'unknown';
  if (sim.occupants(homeUid).length === 0) return 'nobodyHome';
  if ((sim.state.practice[kind] ?? 0) < sim.bal.routineAfter) return 'notReady';
  if (!sim.state.routines.some((r) => r.homeUid === homeUid && r.kind === kind)) {
    sim.state.routines.push({ homeUid, kind });
  }
  sim.events.push({ type: 'routineSet', homeUid, kind });
  return null;
}

/** Morning: keepers do their routines first, as far as their time and the stores allow. */
function runRoutines(sim: Sim): void {
  const { state } = sim;
  state.routines = state.routines.filter((r) => state.structures.some((s) => s.uid === r.homeUid));
  if (state.routines.length === 0) return;
  let done = 0;
  const skipped: { homeUid: string; kind: RoutineKind; error: ActionError }[] = [];
  for (const r of state.routines) {
    const error =
      r.kind === 'feed'
        ? feed(sim, r.homeUid, undefined, true)
        : care(sim, r.homeUid, r.kind, undefined, true);
    if (error === 'nobodyHome') continue;
    if (error) skipped.push({ ...r, error });
    else done++;
  }
  sim.events.push({ type: 'routinesDone', done, skipped });
}

function feed(
  sim: Sim,
  homeUid: string,
  language: LanguageOutcome | undefined,
  quiet = false,
): ActionError | null {
  if (!sim.state.structures.some((s) => s.uid === homeUid)) return 'unknown';
  const occupants = sim.occupants(homeUid);
  if (occupants.length === 0) return 'nobodyHome';
  const cost: Record<string, number> = {};
  for (const a of occupants) {
    for (const [id, n] of Object.entries(sim.agentDef(a)?.upkeep ?? {})) {
      cost[id] = (cost[id] ?? 0) + n;
    }
  }
  if (!sim.canAfford(cost)) return 'cannotAfford';
  const busy = useWork(sim);
  if (busy) return busy;
  sim.pay(cost);
  const boost = 5 + 10 * (language?.score ?? 0);
  for (const a of occupants) {
    a.stats.hunger = 0;
    a.stats.happiness = clamp((a.stats.happiness ?? 0) + boost);
  }
  if (!quiet) sim.events.push({ type: 'fed', homeUid, agents: occupants.length });
  return null;
}

/** Keepers look after one home: water, cleaning, the vet, toys or quiet. */
function care(
  sim: Sim,
  homeUid: string,
  kind: CareKind,
  language: LanguageOutcome | undefined,
  quiet = false,
): ActionError | null {
  const home = sim.state.structures.find((s) => s.uid === homeUid);
  if (!home) return 'unknown';
  const occupants = sim.occupants(homeUid);
  if (occupants.length === 0) return 'nobodyHome';
  const money = sim.resourceByRole('money');
  const price = kind === 'vet' ? sim.bal.vetCost : kind === 'enrich' ? sim.bal.enrichCost : 0;
  const cost = money && price > 0 ? { [money.id]: price } : {};
  if (!sim.canAfford(cost)) return 'cannotAfford';
  const busy = useWork(sim);
  if (busy) return busy;
  sim.pay(cost);
  const bonus = 5 * (language?.score ?? 0);
  for (const a of occupants) {
    const s = a.stats;
    if (kind === 'water') s.thirst = 0;
    if (kind === 'vet') s.health = clamp((s.health ?? 0) + 50);
    if (kind === 'enrich') s.happiness = clamp((s.happiness ?? 0) + 20);
    if (kind === 'calm') {
      s.stress = clamp((s.stress ?? 0) - 30);
      s.energy = clamp((s.energy ?? 0) + 10);
    }
    s.happiness = clamp((s.happiness ?? 0) + bonus);
  }
  if (kind === 'clean') home.condition = 100;
  if (!quiet) sim.events.push({ type: 'cared', homeUid, kind, agents: occupants.length });
  return null;
}

function buy(sim: Sim, resourceId: string, amount: number): ActionError | null {
  const price = sim.bal.price(resourceId);
  const money = sim.resourceByRole('money');
  if (price === undefined || !money || !sim.theme.resource(resourceId)) return 'unknown';
  const cost = { [money.id]: price * amount };
  if (!sim.canAfford(cost)) return 'cannotAfford';
  sim.pay(cost);
  sim.add(resourceId, amount);
  sim.events.push({ type: 'bought', resource: resourceId, amount });
  return null;
}

/** Whether a reaction suits an event, given what fills its slots. */
export function reactionAppropriate(
  theme: LoadedTheme,
  event: Pick<ActiveEvent, 'templateId' | 'bindings'>,
  reactionId: string,
): boolean | undefined {
  const reaction = theme
    .eventTemplate(event.templateId)
    ?.reactions.find((r) => r.id === reactionId);
  if (!reaction) return undefined;
  const rule = reaction.appropriate;
  if (typeof rule === 'boolean') return rule;
  const bound = event.bindings[rule.slot];
  return bound !== undefined && rule.items.includes(bound);
}

/** How much of a reply's effect happens: in full, weakened by a slip, or not at all. */
function effectFactor(language: LanguageOutcome | undefined): number {
  if (!language || language.severity === 'none') return 1;
  return language.severity === 'minor' ? 0.6 : 0;
}

function react(
  sim: Sim,
  eventUid: string,
  reactionId: string,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const event = sim.state.events.find((e) => e.uid === eventUid);
  if (event?.status !== 'open') return 'notOpen';
  const reaction = sim.theme
    .eventTemplate(event.templateId)
    ?.reactions.find((r) => r.id === reactionId);
  const appropriate = reactionAppropriate(sim.theme, event, reactionId);
  if (!reaction || appropriate === undefined) return 'unknown';
  const factor = effectFactor(language);
  if (factor > 0) {
    for (const effect of reaction.effects) applyEffect(sim, effect, event.bindings, factor);
  }
  if (!appropriate) sim.addRole('satisfaction', -sim.bal.wrongReactionPenalty);
  event.status = 'resolved';
  event.reactionId = reactionId;
  event.appropriate = appropriate;
  sim.events.push({
    type: 'eventResolved',
    uid: eventUid,
    reactionId,
    appropriate,
    understood: factor > 0,
  });
  return null;
}

function applyEffect(
  sim: Sim,
  effect: Effect,
  bindings: Readonly<Record<string, ItemId>>,
  factor = 1,
): void {
  const op = (current: number): number =>
    effect.op === 'add'
      ? current + effect.value * factor
      : current * (1 + (effect.value - 1) * factor);
  const [kind, rest = ''] = effect.target.split(':');
  if (kind === 'resource') {
    sim.add(rest, op(sim.state.resources[rest] ?? 0) - (sim.state.resources[rest] ?? 0));
  } else if (kind === 'slot') {
    const [slot = '', stat = ''] = rest.split('.');
    const item = bindings[slot];
    for (const a of sim.state.agents) {
      if (item !== undefined && sim.agentDef(a)?.itemId === item) {
        a.stats[stat] = clamp(op(a.stats[stat] ?? 0));
      }
    }
  } else if (kind === 'global') {
    sim.state.buffs[rest] = round2(op(sim.state.buffs[rest] ?? 0));
  }
}

// ------------------------------------------------------------------ the day

/**
 * Structures a visitor can name unambiguously: not paths, and the only one
 * called that way (by its residents' species, else by its own kind), so
 * "wo ist das Gehege?" is never asked while there are three enclosures.
 */
export function landmarks(state: GameState, theme: LoadedTheme): StructureInstance[] {
  const nameOf = (s: StructureInstance): string => {
    const resident = state.agents.find((a) => a.homeUid === s.uid);
    return resident ? `agent:${resident.defId}` : `structure:${s.defId}`;
  };
  const places = state.structures.filter(
    (s) => theme.structure(s.defId)?.category !== 'path' && s.site === undefined,
  );
  const count = new Map<string, number>();
  for (const s of places) count.set(nameOf(s), (count.get(nameOf(s)) ?? 0) + 1);
  return places.filter((s) => count.get(nameOf(s)) === 1);
}

function freeHomeFor(sim: Sim, def: AgentDef): boolean {
  return sim.state.structures.some((s) => {
    const occ = sim.occupants(s.uid);
    return (
      def.housedIn.includes(s.defId) &&
      s.site === undefined &&
      occ.length < capacityOf(sim.theme, s) &&
      occ.every((o) => o.defId === def.id)
    );
  });
}

/** A goal the zoo can reach today, or null. */
function pickGoal(sim: Sim, day: number): GoalState | null {
  const { state, theme } = sim;
  const options: GoalState[] = [];
  const item = (kind: EntityKind, id: string): ItemId | undefined =>
    (kind === 'structure' ? theme.structure(id) : theme.agent(id))?.itemId;
  for (const t of theme.pack.goals) {
    const base = { templateId: t.id, day, progress: 0, required: t.count, done: false };
    const withSubject = (kind: EntityKind, ids: readonly string[]): void => {
      if (ids.length === 0) return;
      const id = sim.rng.pick([...ids]);
      const itemId = item(kind, id);
      if (itemId) options.push({ ...base, subject: id, bindings: { target: itemId } });
    };
    switch (t.kind) {
      case 'build':
        withSubject(
          'structure',
          (t.target ? [t.target] : theme.pack.structures.map((s) => s.id)).filter((id) => {
            const def = theme.structure(id);
            return (
              def !== undefined &&
              def.category !== 'path' &&
              sim.unlocked('structure', id) &&
              sim.canAfford(def.cost) &&
              findFreeSpot(state, theme, id) !== null
            );
          }),
        );
        break;
      case 'addAgent':
        withSubject(
          'agent',
          (t.target ? [t.target] : theme.pack.agents.map((a) => a.id)).filter((id) => {
            const def = theme.agent(id);
            return (
              def !== undefined &&
              def.housedIn.length > 0 &&
              sim.unlocked('agent', id) &&
              sim.canAfford(def.cost) &&
              freeHomeFor(sim, def)
            );
          }),
        );
        break;
      case 'feed':
        withSubject('agent', [...new Set(residents(state, theme).map((a) => a.defId))].sort());
        break;
      case 'orders':
        options.push({ ...base, bindings: {} });
        break;
      case 'questions':
        if (theme.pack.directions && landmarks(state, theme).length >= 2) {
          options.push({ ...base, bindings: {} });
        }
        break;
      case 'habitat':
        // A species whose home could be better.
        withSubject(
          'agent',
          [
            ...new Set(
              state.structures.flatMap((s) => {
                const score = habitatScore(state, theme, s)?.score;
                const species = sim.occupants(s.uid)[0]?.defId;
                return score !== undefined && score < 0.8 && species ? [species] : [];
              }),
            ),
          ].sort(),
        );
        break;
      case 'furnish':
        if (
          theme.pack.furnishings.length > 0 &&
          state.structures.some((s) => capacityOf(theme, s) > 0)
        ) {
          options.push({ ...base, bindings: {} });
        }
        break;
      case 'academy':
        options.push({ ...base, bindings: {} });
        break;
      case 'care':
        if (residents(state, theme).length > 0) options.push({ ...base, bindings: {} });
        break;
      case 'upgrade':
        if (
          state.structures.some((s) => {
            const cost = upgradeCost(theme, s);
            return cost !== undefined && sim.canAfford(cost);
          })
        ) {
          options.push({ ...base, bindings: {} });
        }
        break;
      case 'paint':
        if (state.structures.some((s) => theme.structure(s.defId)?.ground !== undefined)) {
          options.push({ ...base, bindings: {} });
        }
        break;
    }
  }
  return options.length > 0 ? sim.rng.pick(options) : null;
}

/** Sets today's goal unless there is one already. */
function planDay(sim: Sim): void {
  const day = Math.floor(sim.state.tick / sim.bal.dayTicks);
  if (sim.state.goal?.day === day) return;
  sim.state.goal = pickGoal(sim, day);
  if (sim.state.goal) sim.events.push({ type: 'goalSet', templateId: sim.state.goal.templateId });
}

/** Counts what happened in this action towards today's goal; pays the reward once reached. */
function updateGoal(sim: Sim): void {
  const goal = sim.state.goal;
  if (!goal || goal.done) return;
  const template = sim.theme.pack.goals.find((g) => g.id === goal.templateId);
  if (!template) return;
  const speciesOf = (homeUid: string): string | undefined => sim.occupants(homeUid)[0]?.defId;
  for (const e of sim.events) {
    const counts =
      (template.kind === 'build' && e.type === 'built' && e.defId === goal.subject) ||
      (template.kind === 'addAgent' && e.type === 'agentAdded' && e.defId === goal.subject) ||
      (template.kind === 'feed' && e.type === 'fed' && speciesOf(e.homeUid) === goal.subject) ||
      (template.kind === 'orders' && e.type === 'orderUnderstood') ||
      (template.kind === 'questions' && e.type === 'questionAnswered' && e.correct) ||
      (template.kind === 'furnish' && e.type === 'furnished') ||
      (template.kind === 'academy' && e.type === 'academyDone' && e.good) ||
      (template.kind === 'care' && e.type === 'cared') ||
      (template.kind === 'upgrade' && e.type === 'upgraded') ||
      (template.kind === 'paint' && e.type === 'painted');
    if (counts) goal.progress++;
  }
  if (template.kind === 'habitat') {
    const good = sim.state.structures.some(
      (s) =>
        speciesOf(s.uid) === goal.subject &&
        (habitatScore(sim.state, sim.theme, s)?.score ?? 0) >= 0.8,
    );
    if (good) goal.progress = goal.required;
  }
  if (goal.progress >= goal.required) {
    goal.done = true;
    sim.count('goals');
    for (const [id, n] of Object.entries(template.reward)) sim.add(id, n);
    sim.events.push({
      type: 'goalCompleted',
      templateId: goal.templateId,
      reward: template.reward,
    });
  }
}

/** An event or a visitor question waits for the player: nothing new comes meanwhile. */
export function interruptionOpen(state: GameState): boolean {
  return state.questions.length > 0 || state.events.some((e) => e.status === 'open');
}

function maybeAskQuestion(sim: Sim): void {
  const { state, theme, bal } = sim;
  if (!theme.pack.directions || interruptionOpen(state)) return;
  if (residents(state, theme).length === 0) return;
  const asked = new Set(state.questions.map((q) => q.structureUid));
  const places = landmarks(state, theme);
  const open = places.filter((s) => !asked.has(s.uid));
  if (places.length < 2 || open.length === 0) return;
  if (sim.rng.next() >= bal.questionChancePerDay / bal.dayTicks) return;
  const subject = sim.rng.pick(open);
  const uid = sim.uid('q');
  state.questions.push({
    uid,
    structureUid: subject.uid,
    askedTick: state.tick,
    expiresTick: state.tick + bal.questionLifetimeTicks,
  });
  sim.events.push({ type: 'questionRaised', uid });
}

function answerQuestion(sim: Sim, uid: string, language: LanguageOutcome): ActionError | null {
  const question = sim.state.questions.find((q) => q.uid === uid);
  if (!question) return 'notOpen';
  sim.state.questions = sim.state.questions.filter((q) => q.uid !== uid);
  const correct = language.severity !== 'major';
  const delta = language.severity === 'none' ? 3 : language.severity === 'minor' ? 1 : -2;
  sim.addRole('satisfaction', delta);
  if (correct) {
    sim.state.today.questions++;
    sim.count('questions');
  }
  sim.events.push({ type: 'questionAnswered', uid, correct });
  return null;
}

/**
 * After an Academy session: every right answer earns knowledge (spent on
 * research); a good session (enough answers, mostly right) also makes the
 * zoo a little more attractive.
 */
function academyReward(sim: Sim, accuracy: number, answers: number): void {
  const knowledge = Math.round(answers * accuracy * sim.bal.knowledgePerAnswer);
  if (knowledge > 0) sim.addRole('knowledge', knowledge);
  const good = answers >= 5 && accuracy >= 0.7;
  sim.count('academy');
  sim.events.push({ type: 'academyDone', knowledge, good });
  if (!good) return;
  const value = round2(
    Math.min(sim.bal.academyBuffCap, (sim.state.buffs.appeal ?? 0) + sim.bal.academyBuff),
  );
  sim.state.buffs.appeal = value;
  sim.events.push({ type: 'buff', key: 'appeal', value });
}

// ------------------------------------------------------------------ time

function homeOf(sim: Sim, agent: AgentInstance): StructureInstance | undefined {
  return agent.homeUid === null
    ? undefined
    : sim.state.structures.find((s) => s.uid === agent.homeUid);
}

function tick(sim: Sim): void {
  const { state, bal } = sim;
  state.tick++;
  const perTick = 1 / bal.dayTicks;
  // A feeding station keeps everyone a little less hungry.
  const assist = state.structures.some((s) => (sim.structureDef(s)?.stats.feedAssist ?? 0) > 0)
    ? bal.feedAssistFactor
    : 1;

  const habitats = new Map<string, HabitatScore>();
  for (const h of state.structures) {
    const score = habitatScore(state, sim.theme, h);
    if (score) habitats.set(h.uid, score);
  }
  for (const a of residents(state, sim.theme)) {
    const s = a.stats;
    const home = homeOf(sim, a);
    const quality = home?.quality ?? 1;
    const condition = home?.condition ?? 100;
    const hunger = clamp((s.hunger ?? 0) + bal.hungerPerDay * perTick * assist);
    const thirst = clamp((s.thirst ?? 0) + bal.thirstPerDay * perTick);
    // Stress and energy wander around a resting value; crowded homes are stressful.
    // Crowded homes are stressful: too little space for the species (or, without needs, more than two).
    const fit = home ? habitats.get(home.uid) : undefined;
    const crowd = fit
      ? (1 - fit.space) * 40
      : home
        ? Math.max(0, sim.occupants(home.uid).length - 2) * 10
        : 0;
    const prevStress = s.stress ?? 0;
    const stress = clamp(
      prevStress + (20 + crowd - prevStress) * 0.03 + (sim.rng.next() - 0.5) * 8,
    );
    const prevEnergy = s.energy ?? 0;
    const energy = clamp(prevEnergy + (70 - prevEnergy) * 0.04 + (sim.rng.next() - 0.5) * 10);
    const health = clamp((s.health ?? 0) + (hunger > 80 ? -0.5 : 0.1));
    const target =
      60 +
      100 * (quality - 1) +
      // A habitat that suits the species: up to +15, a poor one down to −15.
      (fit ? 30 * (fit.score - 0.5) : 0) -
      Math.max(0, hunger - 50) * 0.6 -
      Math.max(0, thirst - 50) * 0.4 -
      (100 - health) * 0.3 -
      Math.max(0, stress - 50) * 0.3 -
      Math.max(0, 50 - condition) * 0.4;
    const happiness = s.happiness ?? 0;
    Object.assign(s, {
      hunger,
      thirst,
      stress,
      energy,
      health,
      happiness: clamp(happiness + (target - happiness) * 0.05),
    });
  }
  for (const s of state.structures) {
    if ((sim.structureDef(s)?.capacity ?? 0) > 0) {
      s.condition = clamp(s.condition - bal.decayPerDay * perTick);
    }
  }

  // Delayed commands (minor language errors) come due.
  const due = state.pending.filter((p) => p.dueTick <= state.tick);
  state.pending = state.pending.filter((p) => p.dueTick > state.tick);
  for (const p of due) {
    const error = run(sim, p.action);
    if (error) sim.events.push({ type: 'commandFailed', action: p.action, error });
  }

  for (const e of state.events) {
    if (e.status === 'open' && e.expiresTick <= state.tick) {
      e.status = 'expired';
      const template = sim.theme.eventTemplate(e.templateId);
      // Ignoring is only bad when the fitting reaction would have done something.
      const needed = (template?.reactions ?? []).some(
        (r) => reactionAppropriate(sim.theme, e, r.id) === true && r.effects.length > 0,
      );
      if (needed) sim.addRole('satisfaction', -bal.ignoredPenalty);
      sim.events.push({ type: 'eventExpired', uid: e.uid, templateId: e.templateId });
    }
  }
  // Keep the log short: drop finished events older than three days.
  state.events = state.events.filter(
    (e) => e.status === 'open' || state.tick - e.raisedTick < bal.dayTicks * 3,
  );

  // Visitors who asked the way and got no answer leave unhappy.
  for (const q of state.questions.filter((x) => x.expiresTick <= state.tick)) {
    sim.addRole('satisfaction', -1);
    sim.events.push({ type: 'questionExpired', uid: q.uid });
  }
  state.questions = state.questions.filter((q) => q.expiresTick > state.tick);
  maybeAskQuestion(sim);

  // One thing at a time: a new event only when nothing else is waiting.
  if (!interruptionOpen(state) && sim.rng.next() < bal.eventChancePerDay * perTick) {
    const event = raiseEvent(
      state,
      sim.theme,
      bal,
      sim.rng,
      sim.ctx.chooseItem,
      `e${state.nextUid}`,
      sim.ctx.templateWeight,
    );
    if (event) {
      state.nextUid++;
      state.events.push(event);
      sim.events.push({ type: 'eventRaised', uid: event.uid, templateId: event.templateId });
    }
  }

  if (state.tick % bal.dayTicks === 0) endOfDay(sim);
}

/**
 * How fully a structure works for visitors: 1 if a path connects it to the
 * entrance (or it needs none), else `bal.unconnectedFactor`. Packs without
 * paths have everything connected.
 */
export function reachFactor(
  state: GameState,
  theme: LoadedTheme,
  bal: Balance = balanceOf(theme.pack),
): (s: StructureInstance) => number {
  if (!theme.pack.structures.some((d) => d.category === 'path')) return () => 1;
  const reached = reachable(state, theme);
  return (s) => (!needsPath(theme, s) || reached.has(s.uid) ? 1 : bal.unconnectedFactor);
}

function endOfDay(sim: Sim): void {
  const { state, bal, theme } = sim;
  const day = state.tick / bal.dayTicks;
  let expenses = 0;

  // Keepers only do what they are told: orders, and the routines given to them.
  // A new day: fresh working time, and yesterday's goal is over.
  if (state.goal && !state.goal.done && state.goal.day < day) {
    sim.events.push({ type: 'goalMissed', templateId: state.goal.templateId });
  }
  state.workToday = 0;
  state.today = { orders: 0, questions: 0 };
  planDay(sim);
  runRoutines(sim);

  // Upkeep: structures and non-resident agents pay daily (residents pay when fed).
  for (const s of state.structures) expenses += sim.pay(sim.structureDef(s)?.upkeep ?? {});
  for (const a of state.agents) {
    const def = sim.agentDef(a);
    if (def?.housedIn.length === 0) expenses += sim.pay(def.upkeep);
  }

  // Visitors and income. What no path connects to the entrance works only half.
  const residentList = residents(state, theme);
  const satisfactionDef = sim.resourceByRole('satisfaction');
  const satisfaction = satisfactionDef ? (state.resources[satisfactionDef.id] ?? 50) : 50;
  const reach = reachFactor(state, theme, bal);
  const appealOf = (a: AgentInstance): number => {
    const home = homeOf(sim, a);
    const condition = (home?.condition ?? 100) / 100;
    return (
      (sim.agentDef(a)?.stats.appeal ?? 0) *
      (lifeStage(theme, a) === 'young' ? bal.youngAppeal : 1) *
      ((a.stats.happiness ?? 0) / 100) *
      (home?.quality ?? 1) *
      (0.5 + 0.5 * condition) *
      (home ? habitatAppeal(state, theme, home) * reach(home) * levelFactor(home, bal) : 1)
    );
  };
  // Visitors come for variety: within a species each further animal counts a
  // little less (the most appealing ones first).
  const bySpecies = new Map<string, number[]>();
  for (const a of residentList) {
    bySpecies.set(a.defId, [...(bySpecies.get(a.defId) ?? []), appealOf(a)]);
  }
  const animalAppeal = [...bySpecies.values()].reduce(
    (sum, list) =>
      sum +
      list.sort((x, y) => y - x).reduce((s, value, i) => s + value * bal.sameSpeciesFactor ** i, 0),
    0,
  );
  // Construction sites don't work yet.
  const built = state.structures.flatMap((s) => {
    const def = sim.structureDef(s);
    return def && s.site === undefined ? [{ s, def, reach: reach(s) }] : [];
  });
  const attractionAppeal = built.reduce(
    (sum, b) => sum + (b.def.stats.appeal ?? 0) * b.s.quality * b.reach * levelFactor(b.s, bal),
    0,
  );
  // Trees, ponds and rocks along the way make the zoo nicer to walk through.
  const decorAppeal = Math.min(
    bal.decorAppealCap,
    state.decor.reduce((sum, d) => sum + (theme.furnishing(d.defId)?.appeal ?? 0), 0),
  );
  const appeal = animalAppeal + attractionAppeal + decorAppeal;
  const visitors =
    residentList.length === 0
      ? 0
      : Math.round(
          bal.visitorsBasePerDay *
            Math.min(bal.visitorCap, appeal / 10) *
            (0.5 + satisfaction / 100) *
            (1 + (state.buffs.appeal ?? 0) + (state.buffs.show ?? 0)),
        );
  const shopIncome = built.reduce(
    (sum, b) =>
      sum +
      visitors *
        0.5 *
        (b.def.stats.incomePerVisitor ?? 0) *
        b.reach *
        levelFactor(b.s, bal) *
        PRICE_EFFECT[b.s.price ?? 'normal'].income,
    0,
  );
  // Donations: happy visitors give more.
  const donations = built.reduce(
    (sum, b) =>
      sum +
      visitors *
        (b.def.stats.donation ?? 0) *
        (satisfaction / 100) ** 2 *
        b.reach *
        levelFactor(b.s, bal),
    0,
  );
  const breakdown = {
    tickets: Math.round(visitors * bal.ticketPrice),
    shops: Math.round(shopIncome),
    donations: Math.round(donations),
    sponsors: Math.round(sponsorIncome(sim)),
  };
  const income = Object.values(breakdown).reduce((a, b) => a + b, 0);
  sim.addRole('money', income);
  // Shows were for today's visitors.
  delete state.buffs.show;

  // Satisfaction drifts toward what the zoo offers.
  if (satisfactionDef) {
    const happiness =
      residentList.length === 0
        ? 50
        : residentList.reduce((sum, a) => sum + (a.stats.happiness ?? 0), 0) / residentList.length;
    const amenities = Math.min(
      20,
      built.reduce(
        (sum, b) =>
          sum +
          ((b.def.stats.satisfaction ?? 0) * levelFactor(b.s, bal) +
            (b.s.price ? PRICE_EFFECT[b.s.price].satisfaction : 0)) *
            5 *
            b.reach,
        0,
      ),
    );
    // Nice paths (paved, boardwalks) make the visit more pleasant.
    const paths = built.filter((b) => b.def.category === 'path' && b.reach === 1);
    const comfort =
      paths.length === 0
        ? 0
        : (5 * paths.reduce((sum, b) => sum + (b.def.stats.comfort ?? 0), 0)) / paths.length;
    const target = 25 + happiness * 0.5 + amenities + comfort;
    sim.add(satisfactionDef.id, (target - satisfaction) * 0.2);
  }

  // Vets on the staff look after everyone a little each day.
  const heal = agentsWithRole(state, theme, 'staff').reduce(
    (sum, a) => sum + (theme.agent(a.defId)?.stats.healPerDay ?? 0),
    0,
  );
  if (heal > 0) {
    for (const a of residentList) a.stats.health = clamp((a.stats.health ?? 0) + heal);
  }
  // Occasional illness; then the life cycle (age, deaths, young).
  for (const a of residentList) {
    if (sim.rng.next() < bal.sicknessChancePerDay)
      a.stats.health = clamp((a.stats.health ?? 0) - 45);
  }
  lifeCycle(sim);
  sim.count('visitors', visitors);
  sim.count('earned', income);

  const report = { day, visitors, income, expenses: round2(expenses), breakdown };
  state.history.push(report);
  if (state.history.length > 30) state.history.shift();
  sim.events.push({ type: 'dayEnded', ...report });
  updateRating(sim);
}

/** Evening: the zoo is rated; a new best opens land and unlocks. */
function updateRating(sim: Sim): void {
  const { state } = sim;
  const { stars } = zooRating(state, sim.theme);
  if (stars === state.stars) return;
  const best = stars > state.bestStars;
  state.stars = stars;
  if (best) state.bestStars = stars;
  sim.events.push({ type: 'rated', stars, best });
}

function habitatAppeal(state: GameState, theme: LoadedTheme, home: StructureInstance): number {
  const score = habitatScore(state, theme, home);
  return score ? appealOfScore(score.score) : 1;
}

// ------------------------------------------------------------------ entry points

/**
 * The only way to change game state. Pure: returns a new state (the input is
 * not modified) plus the domain events that happened, or an error.
 */
export function applyAction(state: GameState, action: GameAction, ctx: SimContext): ActionResult {
  const sim = new Sim(cloneState(state), ctx);
  const error = run(sim, action);
  if (error) return { ok: false, error };
  ensureGenomes(sim);
  sim.checkUnlocks();
  updateGoal(sim);
  checkAchievements(sim);
  // Achievements may pay knowledge or money: that can unlock more.
  sim.checkUnlocks();
  return { ok: true, state: sim.finish(), events: sim.events };
}

/**
 * Executes an action given as a target-language command, by its grade:
 * none → now; minor → after `command.delayTicks`; major → misunderstood (costs money).
 * Understood orders count towards today's goal.
 */
export function applyCommand(
  state: GameState,
  action: GameAction,
  language: LanguageOutcome,
  ctx: SimContext,
): ActionResult {
  const sim = new Sim(cloneState(state), ctx);
  if (language.severity === 'none') {
    const error = run(sim, action);
    if (error) return { ok: false, error };
    // Orders given right teach the keepers the job: after a few, it can become a routine.
    const kind = action.type === 'feed' ? 'feed' : action.type === 'care' ? action.kind : undefined;
    if (kind !== undefined && (ROUTINE_KINDS as readonly string[]).includes(kind)) {
      sim.state.practice[kind] = (sim.state.practice[kind] ?? 0) + 1;
    }
    ensureGenomes(sim);
  } else if (language.severity === 'minor') {
    const dueTick = sim.state.tick + sim.bal.commandDelayTicks;
    sim.state.pending.push({ dueTick, action });
    sim.events.push({ type: 'commandDelayed', dueTick, action });
  } else {
    sim.addRole('money', -sim.bal.misunderstoodCost);
    sim.events.push({ type: 'commandMisunderstood', action });
  }
  noteHusbandry(sim, action, language);
  if (language.severity !== 'major') {
    sim.state.today.orders++;
    sim.count('orders');
    sim.events.push({ type: 'orderUnderstood' });
  }
  sim.checkUnlocks();
  updateGoal(sim);
  checkAchievements(sim);
  return { ok: true, state: sim.finish(), events: sim.events };
}

/** Marks start-of-game unlocks without reporting them. */
export function initializeUnlocks(state: GameState, ctx: SimContext): GameState {
  const sim = new Sim(cloneState(state), ctx);
  const now = unlockedEntities(ctx.theme.pack, sim.unlockState());
  sim.state.unlocked = {
    structures: [...now.structures],
    agents: [...now.agents],
    furnishings: [...now.furnishings],
    skins: [...now.skins],
  };
  return sim.finish();
}

export { INITIAL_AGENT_STATS };
