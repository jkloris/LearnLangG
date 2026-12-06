import { createRng, type Rng } from '../shared/rng.js';
import type { ItemId } from '../language/ids.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import type {
  AgentDef,
  Effect,
  EntityKind,
  EventTemplate,
  ResourceDef,
  ResourceRole,
  StructureDef,
} from '../theme/theme-pack.js';
import { isUnlocked, rulesFor, unlockedEntities, type UnlockState } from '../theme/unlocks.js';
import { balanceOf, type Balance } from './balance.js';
import { agentsWithRole, raiseEvent, residents, type ItemChooser } from './events.js';
import {
  cloneState,
  type ActiveEvent,
  type AgentInstance,
  type GameAction,
  type GameState,
  type LanguageOutcome,
  type StructureInstance,
} from './state.js';

/** What the rules need from outside the game state. */
export interface SimContext {
  readonly theme: LoadedTheme;
  /** Mean mastery (0..1) of a vocabulary set, from the learner model. */
  vocabMastery(setId: string): number;
  /** Chooses an item for an event slot; the Game prefers the learner's weak items. */
  readonly chooseItem: ItemChooser;
  /** Optional weight multiplier for event templates (adaptive difficulty). */
  readonly templateWeight?: (template: EventTemplate) => number;
}

export type DomainEvent =
  | {
      readonly type: 'built';
      readonly uid: string;
      readonly defId: string;
      readonly quality: number;
    }
  | { readonly type: 'demolished'; readonly uid: string; readonly defId: string }
  | { readonly type: 'agentAdded'; readonly uid: string; readonly defId: string }
  | { readonly type: 'bought'; readonly resource: string; readonly amount: number }
  | {
      readonly type: 'fed';
      readonly homeUid: string;
      readonly agents: number;
      readonly automatic: boolean;
    }
  | { readonly type: 'eventRaised'; readonly uid: string; readonly templateId: string }
  | {
      readonly type: 'eventResolved';
      readonly uid: string;
      readonly reactionId: string;
      readonly appropriate: boolean;
    }
  | { readonly type: 'eventExpired'; readonly uid: string; readonly templateId: string }
  | {
      readonly type: 'dayEnded';
      readonly day: number;
      readonly visitors: number;
      readonly income: number;
      readonly expenses: number;
    }
  | { readonly type: 'unlocked'; readonly kind: EntityKind; readonly id: string }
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
  | 'notOpen';

export type ActionResult =
  | { readonly ok: true; readonly state: GameState; readonly events: readonly DomainEvent[] }
  | { readonly ok: false; readonly error: ActionError };

const clamp = (v: number, min = 0, max = 100): number => Math.min(max, Math.max(min, v));
const round2 = (v: number): number => Math.round(v * 100) / 100;

export const INITIAL_AGENT_STATS = {
  hunger: 20,
  thirst: 20,
  happiness: 60,
  health: 100,
  stress: 20,
  energy: 70,
} as const;

/** Mutable working copy for one action; never escapes `applyAction`. */
class Sim {
  readonly events: DomainEvent[] = [];
  readonly rng: Rng;
  readonly bal: Balance;
  readonly theme: LoadedTheme;

  constructor(
    readonly state: GameState,
    readonly ctx: SimContext,
  ) {
    this.rng = createRng(state.rngState);
    this.theme = ctx.theme;
    this.bal = balanceOf(ctx.theme.pack);
  }

  finish(): GameState {
    this.state.rngState = this.rng.state();
    return this.state;
  }

  uid(prefix: string): string {
    return `${prefix}${this.state.nextUid++}`;
  }

  resourceByRole(role: ResourceRole): ResourceDef | undefined {
    return this.theme.pack.resources.find((r) => r.role === role);
  }

  add(resourceId: string, delta: number): void {
    const def = this.theme.resource(resourceId);
    const next = (this.state.resources[resourceId] ?? 0) + delta;
    this.state.resources[resourceId] = round2(
      Math.min(def?.max ?? Infinity, Math.max(def?.min ?? -Infinity, next)),
    );
  }

  addRole(role: ResourceRole, delta: number): void {
    const def = this.resourceByRole(role);
    if (def) this.add(def.id, delta);
  }

  canAfford(amounts: Readonly<Record<string, number>>): boolean {
    return Object.entries(amounts).every(([id, n]) => (this.state.resources[id] ?? 0) >= n);
  }

  pay(amounts: Readonly<Record<string, number>>): number {
    const money = this.resourceByRole('money')?.id;
    let spent = 0;
    for (const [id, n] of Object.entries(amounts)) {
      this.add(id, -n);
      if (id === money) spent += n;
    }
    return spent;
  }

  unlockState(): UnlockState {
    return {
      vocabMastery: (set) => this.ctx.vocabMastery(set),
      resource: (id) => this.state.resources[id] ?? 0,
      structureCount: (id) => this.state.structures.filter((s) => s.defId === id).length,
    };
  }

  /** Unlocks are permanent: forgetting words later doesn't take them away. */
  unlocked(kind: EntityKind, id: string): boolean {
    const known =
      kind === 'structure' ? this.state.unlocked.structures : this.state.unlocked.agents;
    return known.includes(id) || isUnlocked(this.theme.pack, kind, id, this.unlockState());
  }

  /** Records newly unlocked gated entities (those named by an unlock rule). */
  checkUnlocks(): void {
    const now = unlockedEntities(this.theme.pack, this.unlockState());
    const report = (kind: EntityKind, ids: readonly string[], before: string[]): void => {
      for (const id of ids) {
        if (before.includes(id)) continue;
        before.push(id);
        if (rulesFor(this.theme.pack, kind, id).length > 0) {
          this.events.push({ type: 'unlocked', kind, id });
        }
      }
    };
    report('structure', now.structures, this.state.unlocked.structures);
    report('agent', now.agents, this.state.unlocked.agents);
  }

  structureDef(s: StructureInstance): StructureDef | undefined {
    return this.theme.structure(s.defId);
  }

  agentDef(a: AgentInstance): AgentDef | undefined {
    return this.theme.agent(a.defId);
  }

  occupants(homeUid: string): AgentInstance[] {
    return this.state.agents.filter((a) => a.homeUid === homeUid);
  }
}

// ------------------------------------------------------------------ geometry

export function fits(
  state: GameState,
  theme: LoadedTheme,
  def: StructureDef,
  x: number,
  y: number,
): boolean {
  const bal = balanceOf(theme.pack);
  if (x + def.size.w > bal.mapWidth || y + def.size.h > bal.mapHeight) return false;
  return state.structures.every((s) => {
    const other = theme.structure(s.defId);
    if (!other) return true;
    return (
      x + def.size.w <= s.x ||
      s.x + other.size.w <= x ||
      y + def.size.h <= s.y ||
      s.y + other.size.h <= y
    );
  });
}

/** First free position scanning row by row, or null if the map is full. */
export function findFreeSpot(
  state: GameState,
  theme: LoadedTheme,
  defId: string,
): { x: number; y: number } | null {
  const def = theme.structure(defId);
  if (!def) return null;
  const bal = balanceOf(theme.pack);
  for (let y = 0; y + def.size.h <= bal.mapHeight; y++) {
    for (let x = 0; x + def.size.w <= bal.mapWidth; x++) {
      if (fits(state, theme, def, x, y)) return { x, y };
    }
  }
  return null;
}

// ------------------------------------------------------------------ actions

function run(sim: Sim, action: GameAction): ActionError | null {
  switch (action.type) {
    case 'build':
      return build(sim, action.structure, action.x, action.y, action.language);
    case 'demolish':
      return demolish(sim, action.uid);
    case 'addAgent':
      return addAgent(sim, action.agent, action.homeUid, action.language);
    case 'feed':
      return feed(sim, action.homeUid, action.language, false);
    case 'react':
      return react(sim, action.eventUid, action.reactionId);
    case 'buy':
      return buy(sim, action.resource, action.amount);
    case 'advance':
      for (let i = 0; i < Math.min(action.ticks, sim.bal.dayTicks * 7); i++) tick(sim);
      return null;
    case 'academyReward':
      academyReward(sim, action.accuracy, action.answers);
      return null;
  }
}

function build(
  sim: Sim,
  defId: string,
  x: number,
  y: number,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const def = sim.theme.structure(defId);
  if (!def) return 'unknown';
  if (!sim.unlocked('structure', def.id)) return 'locked';
  if (!fits(sim.state, sim.theme, def, x, y)) return 'blocked';
  if (!sim.canAfford(def.cost)) return 'cannotAfford';
  sim.pay(def.cost);
  const quality = round2(1 + sim.bal.qualityBonus * (language?.score ?? 0));
  const uid = sim.uid('s');
  sim.state.structures.push({ uid, defId, x, y, quality, condition: 100 });
  sim.events.push({ type: 'built', uid, defId, quality });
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
    if (!structure || !def.housedIn.includes(structure.defId)) return 'wrongHome';
    const occupants = sim.occupants(homeUid);
    if (occupants.length >= (sim.structureDef(structure)?.capacity ?? 0)) return 'homeFull';
    if (occupants.some((o) => o.defId !== defId)) return 'homeOccupied';
    home = homeUid;
  }
  if (!sim.canAfford(def.cost)) return 'cannotAfford';
  sim.pay(def.cost);
  const uid = sim.uid('a');
  const happiness = clamp(INITIAL_AGENT_STATS.happiness + 20 * (language?.score ?? 0));
  sim.state.agents.push({
    uid,
    defId,
    homeUid: home,
    stats: { ...INITIAL_AGENT_STATS, happiness },
  });
  sim.events.push({ type: 'agentAdded', uid, defId });
  return null;
}

function feed(
  sim: Sim,
  homeUid: string,
  language: LanguageOutcome | undefined,
  automatic: boolean,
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
  sim.pay(cost);
  const boost = 5 + 10 * (language?.score ?? 0);
  for (const a of occupants) {
    a.stats.hunger = 0;
    a.stats.thirst = 0;
    a.stats.happiness = clamp((a.stats.happiness ?? 0) + boost);
  }
  sim.events.push({ type: 'fed', homeUid, agents: occupants.length, automatic });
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

function react(sim: Sim, eventUid: string, reactionId: string): ActionError | null {
  const event = sim.state.events.find((e) => e.uid === eventUid);
  if (event?.status !== 'open') return 'notOpen';
  const reaction = sim.theme
    .eventTemplate(event.templateId)
    ?.reactions.find((r) => r.id === reactionId);
  const appropriate = reactionAppropriate(sim.theme, event, reactionId);
  if (!reaction || appropriate === undefined) return 'unknown';
  for (const effect of reaction.effects) applyEffect(sim, effect, event.bindings);
  if (!appropriate) sim.addRole('satisfaction', -sim.bal.wrongReactionPenalty);
  event.status = 'resolved';
  event.reactionId = reactionId;
  event.appropriate = appropriate;
  sim.events.push({ type: 'eventResolved', uid: eventUid, reactionId, appropriate });
  return null;
}

function applyEffect(sim: Sim, effect: Effect, bindings: Readonly<Record<string, ItemId>>): void {
  const op = (current: number): number =>
    effect.op === 'add' ? current + effect.value : current * effect.value;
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

function academyReward(sim: Sim, accuracy: number, answers: number): void {
  if (answers < 5 || accuracy < 0.7) return;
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

  for (const a of residents(state, sim.theme)) {
    const s = a.stats;
    const home = homeOf(sim, a);
    const quality = home?.quality ?? 1;
    const condition = home?.condition ?? 100;
    const hunger = clamp((s.hunger ?? 0) + bal.hungerPerDay * perTick);
    const thirst = clamp((s.thirst ?? 0) + bal.thirstPerDay * perTick);
    // Stress and energy wander around a resting value; crowded homes are stressful.
    const crowd = home ? Math.max(0, sim.occupants(home.uid).length - 2) * 10 : 0;
    const prevStress = s.stress ?? 0;
    const stress = clamp(
      prevStress + (20 + crowd - prevStress) * 0.03 + (sim.rng.next() - 0.5) * 8,
    );
    const prevEnergy = s.energy ?? 0;
    const energy = clamp(prevEnergy + (70 - prevEnergy) * 0.04 + (sim.rng.next() - 0.5) * 10);
    const health = clamp((s.health ?? 0) + (hunger > 80 ? -0.5 : 0.1));
    const target =
      60 +
      100 * (quality - 1) -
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

  if (sim.rng.next() < bal.eventChancePerDay * perTick) {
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

function endOfDay(sim: Sim): void {
  const { state, bal, theme } = sim;
  const day = state.tick / bal.dayTicks;
  let expenses = 0;

  // Staff service homes: feed (if a structure allows it) and clean, neediest first.
  const care = agentsWithRole(state, theme, 'staff').reduce(
    (sum, a) => sum + (sim.agentDef(a)?.stats.carePerDay ?? 0),
    0,
  );
  const autoFeed = state.structures.some((s) => (sim.structureDef(s)?.stats.autoFeed ?? 0) > 0);
  const homes = state.structures
    .filter((s) => sim.occupants(s.uid).length > 0)
    .map((s) => {
      const occ = sim.occupants(s.uid);
      return { s, hunger: occ.reduce((sum, a) => sum + (a.stats.hunger ?? 0), 0) / occ.length };
    })
    .sort((a, b) => b.hunger - a.hunger || a.s.uid.localeCompare(b.s.uid));
  for (const { s, hunger } of homes.slice(0, care)) {
    if (autoFeed && hunger >= 30) feed(sim, s.uid, undefined, true);
    s.condition = clamp(s.condition + 25);
  }

  // Upkeep: structures and non-resident agents pay daily (residents pay when fed).
  for (const s of state.structures) expenses += sim.pay(sim.structureDef(s)?.upkeep ?? {});
  for (const a of state.agents) {
    const def = sim.agentDef(a);
    if (def?.housedIn.length === 0) expenses += sim.pay(def.upkeep);
  }

  // Visitors and income.
  const residentList = residents(state, theme);
  const satisfactionDef = sim.resourceByRole('satisfaction');
  const satisfaction = satisfactionDef ? (state.resources[satisfactionDef.id] ?? 50) : 50;
  const appeal = residentList.reduce((sum, a) => {
    const home = homeOf(sim, a);
    const condition = (home?.condition ?? 100) / 100;
    return (
      sum +
      (sim.agentDef(a)?.stats.appeal ?? 0) *
        ((a.stats.happiness ?? 0) / 100) *
        (home?.quality ?? 1) *
        (0.5 + 0.5 * condition)
    );
  }, 0);
  const visitors =
    residentList.length === 0
      ? 0
      : Math.round(
          bal.visitorsBasePerDay *
            Math.min(3, appeal / 10) *
            (0.5 + satisfaction / 100) *
            (1 + (state.buffs.appeal ?? 0)),
        );
  const shops = state.structures
    .map((s) => sim.structureDef(s))
    .filter((d): d is StructureDef => (d?.stats.incomePerVisitor ?? 0) > 0);
  const shopIncome = shops.reduce(
    (sum, d) => sum + visitors * 0.5 * (d.stats.incomePerVisitor ?? 0),
    0,
  );
  const income = Math.round(visitors * bal.ticketPrice + shopIncome);
  sim.addRole('money', income);

  // Satisfaction drifts toward what the zoo offers.
  if (satisfactionDef) {
    const happiness =
      residentList.length === 0
        ? 50
        : residentList.reduce((sum, a) => sum + (a.stats.happiness ?? 0), 0) / residentList.length;
    const shopBonus = Math.min(
      20,
      shops.reduce((sum, d) => sum + (d.stats.satisfaction ?? 0) * 5, 0),
    );
    const target = 25 + happiness * 0.5 + shopBonus;
    sim.add(satisfactionDef.id, (target - satisfaction) * 0.2);
  }

  // Occasional illness.
  for (const a of residentList) {
    if (sim.rng.next() < bal.sicknessChancePerDay)
      a.stats.health = clamp((a.stats.health ?? 0) - 45);
  }

  const report = { day, visitors, income, expenses: round2(expenses) };
  state.history.push(report);
  if (state.history.length > 30) state.history.shift();
  sim.events.push({ type: 'dayEnded', ...report });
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
  sim.checkUnlocks();
  return { ok: true, state: sim.finish(), events: sim.events };
}

/**
 * Executes an action given as a target-language command, by its grade:
 * none → now; minor → after `command.delayTicks`; major → misunderstood (costs money).
 */
export function applyCommand(
  state: GameState,
  action: GameAction,
  language: LanguageOutcome,
  ctx: SimContext,
): ActionResult {
  if (language.severity === 'none') return applyAction(state, action, ctx);
  const sim = new Sim(cloneState(state), ctx);
  if (language.severity === 'minor') {
    const dueTick = sim.state.tick + sim.bal.commandDelayTicks;
    sim.state.pending.push({ dueTick, action });
    sim.events.push({ type: 'commandDelayed', dueTick, action });
  } else {
    sim.addRole('money', -sim.bal.misunderstoodCost);
    sim.events.push({ type: 'commandMisunderstood', action });
  }
  return { ok: true, state: sim.finish(), events: sim.events };
}

/** Marks start-of-game unlocks without reporting them. */
export function initializeUnlocks(state: GameState, ctx: SimContext): GameState {
  const sim = new Sim(cloneState(state), ctx);
  const now = unlockedEntities(ctx.theme.pack, sim.unlockState());
  sim.state.unlocked = { structures: [...now.structures], agents: [...now.agents] };
  return sim.finish();
}
