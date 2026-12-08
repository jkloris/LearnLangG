import type { ItemId } from '../language/ids.js';
import type { EntityKind, ThemePack, UnlockCondition, UnlockRule } from './theme-pack.js';

/** The game state unlock rules look at. */
export interface UnlockState {
  /** 0..1 mean mastery of a vocabulary set. */
  vocabMastery(setId: string): number;
  /** 0..1 mean mastery of these words; 0 if not given. */
  wordMastery?(ids: readonly ItemId[]): number;
  /** 0..1 grammar skill in a concept (share right, scaled down until enough answers); 0 if not given. */
  grammarSkill?(concept: string): number;
  resource(id: string): number;
  structureCount(id: string): number;
  /** Best zoo rating reached (1–5 stars); 1 if not given. */
  stars?(): number;
  /** Whether a research project is done; false if not given. */
  researched?(id: string): boolean;
}

export interface ConditionStatus {
  readonly condition: UnlockCondition;
  readonly current: number;
  readonly required: number;
  readonly met: boolean;
}

export interface RuleStatus {
  readonly rule: UnlockRule;
  readonly met: boolean;
  readonly conditions: readonly ConditionStatus[];
}

export function conditionStatus(condition: UnlockCondition, state: UnlockState): ConditionStatus {
  switch (condition.kind) {
    case 'research': {
      const done = state.researched?.(condition.id) ? 1 : 0;
      return { condition, current: done, required: 1, met: done === 1 };
    }
    case 'vocabMastery':
      return status(condition, state.vocabMastery(condition.set), condition.min);
    case 'words':
      return status(condition, state.wordMastery?.(condition.items) ?? 0, condition.min);
    case 'grammar':
      return status(condition, state.grammarSkill?.(condition.concept) ?? 0, condition.min);
    case 'resource':
      return status(condition, state.resource(condition.resource), condition.min);
    case 'structureCount':
      return status(condition, state.structureCount(condition.structure), condition.min);
    case 'rating':
      return status(condition, state.stars?.() ?? 1, condition.min);
  }
}

function status(condition: UnlockCondition, current: number, required: number): ConditionStatus {
  return { condition, current, required, met: current >= required };
}

export function ruleStatus(rule: UnlockRule, state: UnlockState): RuleStatus {
  const conditions = rule.requires.map((c) => conditionStatus(c, state));
  return { rule, met: conditions.every((c) => c.met), conditions };
}

/** Unlock rules plus one per research project ("unlocked once researched"). */
export function allRules(pack: ThemePack): UnlockRule[] {
  return [
    ...pack.unlockRules,
    ...pack.research.map((r) => ({
      id: `research-${r.id}`,
      unlocks: r.unlocks,
      requires: [{ kind: 'research' as const, id: r.id }],
    })),
  ];
}

/** Rules that can unlock an entity (empty = unlocked from the start). */
export function rulesFor(pack: ThemePack, kind: EntityKind, id: string): UnlockRule[] {
  return allRules(pack).filter((r) => r.unlocks.some((u) => u.kind === kind && u.id === id));
}

export function isUnlocked(
  pack: ThemePack,
  kind: EntityKind,
  id: string,
  state: UnlockState,
): boolean {
  const rules = rulesFor(pack, kind, id);
  return rules.length === 0 || rules.some((r) => ruleStatus(r, state).met);
}

export interface UnlockedEntities {
  readonly structures: readonly string[];
  readonly agents: readonly string[];
  readonly furnishings: readonly string[];
  readonly skins: readonly string[];
}

/** Ids of every entity of a kind in the pack. */
export function entityIds(pack: ThemePack, kind: EntityKind): string[] {
  const list =
    kind === 'structure'
      ? pack.structures
      : kind === 'agent'
        ? pack.agents
        : kind === 'furnishing'
          ? pack.furnishings
          : pack.skins;
  return list.map((e) => e.id);
}

export function unlockedEntities(pack: ThemePack, state: UnlockState): UnlockedEntities {
  const open = (kind: EntityKind): string[] =>
    entityIds(pack, kind).filter((id) => isUnlocked(pack, kind, id, state));
  return {
    structures: open('structure'),
    agents: open('agent'),
    furnishings: open('furnishing'),
    skins: open('skin'),
  };
}
