import type { ItemId } from '../language/ids.js';
import type { Rng } from '../shared/rng.js';
import type { CastleContent } from './content.js';
import type {
  AttackTactic,
  BattleMode,
  DefenceTactic,
  Kit,
  OrderKind,
  PlaceKind,
  SiegePhase,
  SiegePlan,
} from './schema.js';
import type { CastleState, DelayedOrder } from './state.js';

/** Learner levels the castle's texts are written for. */
export type CastleLevel = 'A2' | 'B1' | 'B2';

/** What the castle's rules may know from outside: the learner, as shown in the castle. */
export interface CastleContext {
  /** Mean mastery of these words, counting only words shown in the castle. */
  wordMastery(ids: readonly ItemId[]): number;
  /** Grammar skill, counting only once shown in the castle. */
  grammarSkill(concept: string): number;
  /** The level texts are written at. */
  readonly level: CastleLevel;
  /** Renders a target-language template with item slots ({b:acc.sg.def}). */
  render(template: string, bindings: Readonly<Record<string, ItemId>>): string;
}

/** How well an order was said: done now, done at the end of the turn, misunderstood. */
export type SaidAs = 'ok' | 'minor' | 'major';

interface Load {
  readonly good: string;
  readonly amount: number;
}

/** Things that happened, for the app's news and reports. Not stored. */
export type CastleEvent =
  | { type: 'placed'; at: string }
  | { type: 'cityClosed'; city: string; size: number }
  | { type: 'roadClosed'; size: number; gold: number }
  | { type: 'monastery'; at: string }
  | { type: 'tokenGained'; token: 'move' | 'reroll' | 'choose' | 'store'; reason: string }
  | { type: 'tileDrawn'; redrawn: number }
  | { type: 'lifted'; at: string }
  | { type: 'built'; at: string; building: string }
  | { type: 'delayed'; order: OrderKind }
  | { type: 'delayedDone'; order: DelayedOrder['kind']; building?: string }
  | { type: 'misunderstood'; order: OrderKind | 'harvest' | 'refresh' }
  | { type: 'upgraded'; at: string; building: string; level: number }
  | { type: 'ploughed'; at: string }
  | { type: 'paused'; building: string; off: boolean }
  | { type: 'cleared'; building: string }
  | { type: 'traded'; good: string; amount: number; gold: number; sold: boolean }
  | { type: 'goodsSent'; from: string; to: string; good: string; amount: number }
  | { type: 'repaired'; at: string; building?: string }
  | { type: 'recruited'; at: string; unit: string; count: number }
  | { type: 'harvested'; at: string; good: string; amount: number; city?: string }
  | { type: 'unlocked'; building: string }
  | { type: 'refreshed'; land: string }
  | { type: 'roleChosen'; city: string; role: string }
  | { type: 'routed'; at: string; city: string }
  | { type: 'extraAction'; extra: number }
  | { type: 'groupMoved'; group: number; to: string }
  | { type: 'groupsSplit'; group: number; soldiers: number }
  | { type: 'groupsJoined'; soldiers: number }
  | { type: 'raidSpawned'; enemy: number }
  | { type: 'raidSighted'; enemy: number; strength: number; eta: number | undefined }
  | { type: 'raidSplit'; enemy: number; strength: number }
  | { type: 'raidTurned'; enemy: number }
  | { type: 'plundered'; at: string; building: string; good?: string; amount?: number }
  | { type: 'cartSent'; good: string; amount: number }
  | { type: 'cartArrived'; good: string; amount: number }
  | { type: 'cartBack'; good: string; amount: number }
  | { type: 'cartRobbed'; good: string; amount: number }
  | { type: 'rebuildStarted'; place: string; turns: number }
  | { type: 'rebuildLost'; place: string }
  | { type: 'rebuilt'; name: string; at: string }
  | { type: 'wallBattered'; at: string; state: number }
  | { type: 'raidTurnedBack'; enemy: number }
  | { type: 'raidBrokeIn'; enemy: number; at: string; viaGap: boolean; defended: boolean }
  | { type: 'looted'; city: string; stolen: Readonly<Record<string, number>>; damaged?: string }
  | { type: 'siegeStarted'; enemy: number; city: string }
  | { type: 'tacticOrdered'; tactic: DefenceTactic | AttackTactic }
  | {
      type: 'siegeTurn';
      enemy: number;
      phase: SiegePhase;
      plan: SiegePlan;
      tactic: DefenceTactic | 'stand';
      lostOurs: number;
      lostFoe: number;
    }
  | { type: 'siegePhase'; enemy: number; phase: SiegePhase }
  | { type: 'battleQueued'; kind: BattleMode }
  | { type: 'battleOver'; kind: string; won: boolean }
  | { type: 'scouted'; place: string; ok: boolean }
  | { type: 'placeSeen'; place: string }
  | { type: 'placeChanged'; place: string; was: PlaceKind }
  | { type: 'equipped'; group: number; kit: Kit }
  | { type: 'assaultStarted'; place: string }
  | {
      type: 'assaultTurn';
      place: string;
      tactic: AttackTactic | 'stand';
      lostOurs: number;
      lostFoe: number;
    }
  | { type: 'assaultLost'; place: string }
  | { type: 'retreated'; place: string }
  | { type: 'shotAt'; place: string; lost: number }
  | {
      type: 'placeTaken';
      place: string;
      name: string;
      kind: PlaceKind;
      spoils: Readonly<Record<string, number>>;
    }
  | { type: 'rewardClaimed'; reward: string }
  | { type: 'eraReached'; era: string }
  /** The castles around have caught up with our era. */
  | { type: 'foesFollow'; era: string }
  | { type: 'talked'; place: string; ok: boolean }
  | { type: 'bartered'; place: string; gave: Load; got: Load }
  | {
      type: 'searched';
      place: string;
      ok: boolean;
      gives: Readonly<Record<string, number>>;
      /** The place the text tells of. */
      clue?: string;
    }
  | { type: 'turnEnded'; turn: number };

/** Why an action can't be done. */
export type CastleError =
  | 'noActions'
  | 'cannotAfford'
  | 'locked'
  | 'illegal'
  | 'noTile'
  | 'noToken'
  | 'noCity'
  | 'notFree'
  | 'wrongLand'
  | 'notDamaged'
  | 'noBarracks'
  | 'noSuchGroup'
  | 'moved'
  | 'unreachable'
  | 'battle'
  | 'busy'
  | 'notScoutable'
  | 'notHarvestable'
  | 'notDue'
  | 'noRole'
  | 'cannotLift'
  | 'noReward'
  | 'topLevel'
  | 'fewUpgrades'
  | 'notEmpty'
  | 'noMarket'
  | 'noRoad'
  | 'noWay'
  | 'notHeld'
  | 'notEnough'
  | 'besieged'
  | 'unknown';

/** The working copy an action changes, with what it needs. */
export interface CastleDraft {
  readonly s: CastleState;
  readonly c: CastleContent;
  readonly ctx: CastleContext;
  readonly rng: Rng;
  readonly events: CastleEvent[];
}

export class CastleRuleError extends Error {
  constructor(readonly code: CastleError) {
    super(code);
  }
}

/** Stops the action with an error (the draft is thrown away). */
export function fail(code: CastleError): never {
  throw new CastleRuleError(code);
}

/** Removes a key from a JSON record in place. */
export function dropKey(record: object, k: string): void {
  Reflect.deleteProperty(record, k);
}
