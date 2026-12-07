import type { ThemePack } from '../theme/theme-pack.js';

/** Tuning numbers read from `pack.balancing`, with defaults. */
export interface Balance {
  /** Ticks (hours) per in-game day. */
  readonly dayTicks: number;
  readonly mapWidth: number;
  readonly mapHeight: number;
  /** Max extra quality from a perfect minigame (0.2 = up to ×1.2). */
  readonly qualityBonus: number;
  readonly eventChancePerDay: number;
  readonly eventMaxOpen: number;
  readonly eventLifetimeTicks: number;
  /** Satisfaction lost for an inappropriate reaction / an ignored event. */
  readonly wrongReactionPenalty: number;
  readonly ignoredPenalty: number;
  readonly hungerPerDay: number;
  readonly thirstPerDay: number;
  readonly decayPerDay: number;
  readonly sicknessChancePerDay: number;
  readonly ticketPrice: number;
  readonly visitorsBasePerDay: number;
  readonly academyBuff: number;
  readonly academyBuffCap: number;
  /** Delay for commands with a minor language error. */
  readonly commandDelayTicks: number;
  /** Money lost when a command is misunderstood. */
  readonly misunderstoodCost: number;
  /** Care orders the zoo manages per day without any hired keepers. */
  readonly baseWorkPerDay: number;
  readonly vetCost: number;
  readonly enrichCost: number;
  /** Hunger growth multiplier while a feeding-assist structure exists. */
  readonly feedAssistFactor: number;
  readonly questionChancePerDay: number;
  readonly questionLifetimeTicks: number;
  /** Error-free orders of a kind needed before keepers take it on as a routine. */
  readonly routineAfter: number;
  /** Columns of land open at one star, and more per further star (best reached). */
  readonly landBase: number;
  readonly landPerStar: number;
  /** How much a structure no path connects to the entrance still works for visitors. */
  readonly unconnectedFactor: number;
  /** Moving a structure costs this share of its building cost. */
  readonly moveShare: number;
  lowThreshold(resourceId: string): number;
  /** Money per unit, or undefined if the resource can't be bought. */
  price(resourceId: string): number | undefined;
}

export function balanceOf(pack: ThemePack): Balance {
  const b = pack.balancing;
  const n = (key: string, fallback: number): number => b[key] ?? fallback;
  const mapWidth = n('map.width', 30);
  return {
    landBase: n('land.baseWidth', mapWidth),
    landPerStar: n('land.perStar', 0),
    unconnectedFactor: n('path.unconnectedFactor', 0.5),
    moveShare: n('move.costShare', 0.1),
    dayTicks: n('day.ticks', 24),
    mapWidth,
    mapHeight: n('map.height', 20),
    qualityBonus: n('minigame.qualityBonus', 0.2),
    eventChancePerDay: n('event.chancePerDay', 1.5),
    eventMaxOpen: n('event.maxOpen', 3),
    eventLifetimeTicks: n('event.lifetimeTicks', 36),
    wrongReactionPenalty: n('event.wrongReactionPenalty', 2),
    ignoredPenalty: n('event.ignoredPenalty', 3),
    hungerPerDay: n('agent.hungerPerDay', 30),
    thirstPerDay: n('agent.thirstPerDay', 25),
    decayPerDay: n('structure.decayPerDay', 6),
    sicknessChancePerDay: n('agent.sicknessChancePerDay', 0.02),
    ticketPrice: n('ticket.price', 15),
    visitorsBasePerDay: n('visitors.basePerDay', 40),
    academyBuff: n('academy.buffPerSession', 0.01),
    academyBuffCap: n('academy.buffCap', 0.15),
    commandDelayTicks: n('command.delayTicks', 3),
    misunderstoodCost: n('command.misunderstoodCost', 50),
    baseWorkPerDay: n('staff.baseWorkPerDay', 3),
    vetCost: n('care.vetCost', 300),
    enrichCost: n('care.enrichCost', 150),
    feedAssistFactor: n('care.feedAssistFactor', 0.7),
    questionChancePerDay: n('question.chancePerDay', 2),
    questionLifetimeTicks: n('question.lifetimeTicks', 12),
    routineAfter: n('routine.after', 3),
    lowThreshold: (id) => n(`resource.lowThreshold.${id}`, 0),
    price: (id) => b[`resource.price.${id}`],
  };
}
