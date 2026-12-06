import { z } from 'zod';
import { SeveritySchema } from '../language/grading.js';
import { ItemIdSchema } from '../language/ids.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';

const Int = z.number().int();
const NonNegInt = Int.nonnegative();
const Uid = z.string().min(1);

/** Result of the language part of an action (minigame or command). */
export const LanguageOutcomeSchema = z.strictObject({
  /** 0..1, from GradeResult.score */
  score: z.number().min(0).max(1),
  severity: SeveritySchema,
});
export type LanguageOutcome = z.infer<typeof LanguageOutcomeSchema>;

export const StructureInstanceSchema = z.strictObject({
  uid: Uid,
  defId: z.string().min(1),
  x: NonNegInt,
  y: NonNegInt,
  /** Quality multiplier: 1 = base, up to 1 + minigame bonus. */
  quality: z.number().positive(),
  /** 0..100, decays daily, restored by staff. */
  condition: z.number().min(0).max(100),
});
export type StructureInstance = z.infer<typeof StructureInstanceSchema>;

/** Agent stats are 0..100: hunger, thirst, happiness, health, stress, energy. */
export const AgentInstanceSchema = z.strictObject({
  uid: Uid,
  defId: z.string().min(1),
  homeUid: Uid.nullable(),
  stats: z.record(z.string(), z.number()),
});
export type AgentInstance = z.infer<typeof AgentInstanceSchema>;

export const ActiveEventSchema = z.strictObject({
  uid: Uid,
  templateId: z.string().min(1),
  bindings: z.record(z.string(), ItemIdSchema),
  raisedTick: NonNegInt,
  expiresTick: NonNegInt,
  status: z.enum(['open', 'resolved', 'expired']),
  reactionId: z.string().optional(),
  appropriate: z.boolean().optional(),
});
export type ActiveEvent = z.infer<typeof ActiveEventSchema>;

export const DayReportSchema = z.strictObject({
  day: NonNegInt,
  visitors: NonNegInt,
  income: z.number(),
  expenses: z.number(),
});
export type DayReport = z.infer<typeof DayReportSchema>;

// Actions are part of the state (delayed commands), so they have a schema too.

export const GameActionSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('build'),
    structure: z.string().min(1),
    x: NonNegInt,
    y: NonNegInt,
    language: LanguageOutcomeSchema.optional(),
  }),
  z.strictObject({ type: z.literal('demolish'), uid: Uid }),
  z.strictObject({
    type: z.literal('addAgent'),
    agent: z.string().min(1),
    homeUid: Uid.optional(),
    language: LanguageOutcomeSchema.optional(),
  }),
  z.strictObject({
    type: z.literal('feed'),
    homeUid: Uid,
    language: LanguageOutcomeSchema.optional(),
  }),
  z.strictObject({ type: z.literal('react'), eventUid: Uid, reactionId: z.string().min(1) }),
  /** Buys a resource with money at `resource.price.<id>`. */
  z.strictObject({ type: z.literal('buy'), resource: z.string().min(1), amount: Int.positive() }),
  z.strictObject({ type: z.literal('advance'), ticks: Int.positive() }),
  z.strictObject({
    type: z.literal('academyReward'),
    accuracy: z.number().min(0).max(1),
    answers: NonNegInt,
  }),
]);
export type GameAction = z.infer<typeof GameActionSchema>;

/** A command given in the target language, executed later because of a minor error. */
export const PendingCommandSchema = z.strictObject({
  dueTick: NonNegInt,
  action: GameActionSchema,
});
export type PendingCommand = z.infer<typeof PendingCommandSchema>;

export const GameStateSchema = z.strictObject({
  version: z.literal(1),
  themeId: z.string().min(1),
  rngState: Int,
  tick: NonNegInt,
  nextUid: NonNegInt,
  resources: z.record(z.string(), z.number()),
  structures: z.array(StructureInstanceSchema),
  agents: z.array(AgentInstanceSchema),
  events: z.array(ActiveEventSchema),
  /** Permanent bonuses, e.g. `appeal` from Academy training. */
  buffs: z.record(z.string(), z.number()),
  unlocked: z.strictObject({ structures: z.array(z.string()), agents: z.array(z.string()) }),
  history: z.array(DayReportSchema),
  pending: z.array(PendingCommandSchema),
});
export type GameState = z.infer<typeof GameStateSchema>;

export function createInitialState(theme: LoadedTheme, seed: number): GameState {
  return {
    version: 1,
    themeId: theme.pack.id,
    rngState: seed | 0,
    tick: 0,
    nextUid: 1,
    resources: Object.fromEntries(theme.pack.resources.map((r) => [r.id, r.initial])),
    structures: [],
    agents: [],
    events: [],
    buffs: {},
    unlocked: { structures: [], agents: [] },
    history: [],
    pending: [],
  };
}

/** States are plain JSON, so a JSON round trip is a complete deep copy. */
export function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}
