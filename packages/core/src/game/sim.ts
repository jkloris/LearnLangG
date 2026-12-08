import { createRng, type Rng } from '../shared/rng.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import type {
  AgentDef,
  EntityKind,
  ResourceDef,
  ResourceRole,
  StructureDef,
} from '../theme/theme-pack.js';
import { isUnlocked, rulesFor, unlockedEntities, type UnlockState } from '../theme/unlocks.js';
import { balanceOf, type Balance } from './balance.js';
import type { DomainEvent, SimContext } from './rules.js';
import type { AgentInstance, GameState, StructureInstance } from './state.js';

/** The working copy one action runs on, shared by the rule modules. */
export const clamp = (v: number, min = 0, max = 100): number => Math.min(max, Math.max(min, v));
export const round2 = (v: number): number => Math.round(v * 100) / 100;

export const INITIAL_AGENT_STATS = {
  hunger: 20,
  thirst: 20,
  happiness: 60,
  health: 100,
  stress: 20,
  energy: 70,
} as const;

/** Mutable working copy for one action; never escapes `applyAction`. */
export class Sim {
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
      wordMastery: (ids) => this.ctx.wordMastery?.(ids) ?? 0,
      grammarSkill: (concept) => this.ctx.grammarSkill?.(concept) ?? 0,
      resource: (id) => this.state.resources[id] ?? 0,
      structureCount: (id) => this.state.structures.filter((s) => s.defId === id).length,
      stars: () => this.state.bestStars,
      researched: (id) => this.state.researched.includes(id),
    };
  }

  /** The state's list of unlocked entities of a kind. */
  unlockedList(kind: EntityKind): string[] {
    const u = this.state.unlocked;
    return kind === 'structure'
      ? u.structures
      : kind === 'agent'
        ? u.agents
        : kind === 'furnishing'
          ? u.furnishings
          : u.skins;
  }

  /** Unlocks are permanent: forgetting words later doesn't take them away. */
  unlocked(kind: EntityKind, id: string): boolean {
    return (
      this.unlockedList(kind).includes(id) ||
      isUnlocked(this.theme.pack, kind, id, this.unlockState())
    );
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
    report('structure', now.structures, this.unlockedList('structure'));
    report('agent', now.agents, this.unlockedList('agent'));
    report('furnishing', now.furnishings, this.unlockedList('furnishing'));
    report('skin', now.skins, this.unlockedList('skin'));
  }

  structureDef(s: StructureInstance): StructureDef | undefined {
    return this.theme.structure(s.defId);
  }

  agentDef(a: AgentInstance): AgentDef | undefined {
    return this.theme.agent(a.defId);
  }

  /** Adds to a running total (achievements, statistics). */
  count(key: string, n = 1): void {
    this.state.counters[key] = round2((this.state.counters[key] ?? 0) + n);
  }

  occupants(homeUid: string): AgentInstance[] {
    return this.state.agents.filter((a) => a.homeUid === homeUid);
  }
}
