import type { EntityKind, ThemePack, UnlockCondition, UnlockRule } from './theme-pack.js';

/** The game state unlock rules look at. */
export interface UnlockState {
  /** 0..1 mean mastery of a vocabulary set. */
  vocabMastery(setId: string): number;
  resource(id: string): number;
  structureCount(id: string): number;
  /** Best zoo rating reached (1–5 stars); 1 if not given. */
  stars?(): number;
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
  const current =
    condition.kind === 'vocabMastery'
      ? state.vocabMastery(condition.set)
      : condition.kind === 'resource'
        ? state.resource(condition.resource)
        : condition.kind === 'structureCount'
          ? state.structureCount(condition.structure)
          : (state.stars?.() ?? 1);
  return { condition, current, required: condition.min, met: current >= condition.min };
}

export function ruleStatus(rule: UnlockRule, state: UnlockState): RuleStatus {
  const conditions = rule.requires.map((c) => conditionStatus(c, state));
  return { rule, met: conditions.every((c) => c.met), conditions };
}

/** Rules that can unlock an entity (empty = unlocked from the start). */
export function rulesFor(pack: ThemePack, kind: EntityKind, id: string): UnlockRule[] {
  return pack.unlockRules.filter((r) => r.unlocks.some((u) => u.kind === kind && u.id === id));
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
}

export function unlockedEntities(pack: ThemePack, state: UnlockState): UnlockedEntities {
  return {
    structures: pack.structures
      .filter((s) => isUnlocked(pack, 'structure', s.id, state))
      .map((s) => s.id),
    agents: pack.agents.filter((a) => isUnlocked(pack, 'agent', a.id, state)).map((a) => a.id),
  };
}
