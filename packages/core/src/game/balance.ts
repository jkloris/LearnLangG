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
  /**
   * Land comes in square parcels of this many cells a side (0: the whole map
   * is the zoo's from the start). The zoo starts with `landStartCols` ×
   * `landStartRows` parcels at the entrance and buys more next to them.
   */
  readonly landParcel: number;
  readonly landStartCols: number;
  readonly landStartRows: number;
  /** Price of the first parcel bought; each further one costs `landPriceGrowth` × that more. */
  readonly landPrice: number;
  readonly landPriceGrowth: number;
  /** Parcels that may be bought per star of the best rating reached. */
  readonly landPerStar: number;
  /** Most appeal natural things outside habitats add together. */
  readonly decorAppealCap: number;
  /** How much a structure no path connects to the entrance still works for visitors. */
  readonly unconnectedFactor: number;
  /** Moving a structure costs this share of its building cost. */
  readonly moveShare: number;
  /** Parents' mean happiness and health needed for young. */
  readonly breedMinHappiness: number;
  readonly breedMinHealth: number;
  /** Daily chance of dying once older than the species' lifespan. */
  readonly oldAgeDeathChance: number;
  /** Satisfaction lost when a resident dies. */
  readonly deathPenalty: number;
  /** Young residents draw this much more interest from visitors. */
  readonly youngAppeal: number;
  /** Share of the purchase price paid for a resident: young, grown up, old. */
  readonly saleYoung: number;
  readonly saleAdult: number;
  readonly saleOld: number;
  /** Upgrades: cost = building cost × upgradeCost × current level; each level adds levelBonus to what it does. */
  readonly upgradeCost: number;
  readonly levelBonus: number;
  readonly maxLevel: number;
  /** Sponsors: a species whose home scores and who are happy enough brings money per appeal point daily. */
  readonly sponsorHabitat: number;
  readonly sponsorHappiness: number;
  readonly sponsorPerAppeal: number;
  /** Knowledge per right Academy answer. */
  readonly knowledgePerAnswer: number;
  /** Rating points needed for 1…5 stars (the first is 0). */
  readonly starPoints: readonly number[];
  /** Visitors grow with appeal up to this many times the base number. */
  readonly visitorCap: number;
  /** Each further animal of a species draws this share of the one before (1: all alike). */
  readonly sameSpeciesFactor: number;
  /** Price per construction order: a building costing n× this needs n orders (0: instant). */
  readonly buildWorkPer: number;
  /** A feeding show draws this many more visitors today (0.1 = +10 %), up to showCap in all. */
  readonly showVisitors: number;
  readonly showCap: number;
  /** Satisfaction a show adds. */
  readonly showSatisfaction: number;
  lowThreshold(resourceId: string): number;
  /** Money per unit, or undefined if the resource can't be bought. */
  price(resourceId: string): number | undefined;
}

export function balanceOf(pack: ThemePack): Balance {
  const b = pack.balancing;
  const n = (key: string, fallback: number): number => b[key] ?? fallback;
  const mapWidth = n('map.width', 30);
  return {
    landParcel: n('land.parcel', 0),
    landStartCols: n('land.startCols', 2),
    landStartRows: n('land.startRows', 2),
    landPrice: n('land.price', 2500),
    landPriceGrowth: n('land.priceGrowth', 0.3),
    landPerStar: n('land.perStar', 2),
    decorAppealCap: n('decor.appealCap', 10),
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
    breedMinHappiness: n('breed.minHappiness', 55),
    breedMinHealth: n('breed.minHealth', 60),
    oldAgeDeathChance: n('age.deathChance', 0.25),
    deathPenalty: n('death.satisfactionPenalty', 5),
    youngAppeal: n('young.appeal', 1.5),
    saleYoung: n('sale.young', 0.8),
    saleAdult: n('sale.adult', 0.5),
    saleOld: n('sale.old', 0.15),
    upgradeCost: n('upgrade.costFactor', 0.6),
    levelBonus: n('upgrade.levelBonus', 0.25),
    maxLevel: n('upgrade.maxLevel', 3),
    sponsorHabitat: n('sponsor.minHabitat', 0.8),
    sponsorHappiness: n('sponsor.minHappiness', 65),
    sponsorPerAppeal: n('sponsor.perAppeal', 8),
    knowledgePerAnswer: n('academy.knowledgePerAnswer', 1),
    starPoints: [
      0,
      n('rating.star2', 25),
      n('rating.star3', 50),
      n('rating.star4', 80),
      n('rating.star5', 115),
    ],
    visitorCap: n('visitors.cap', 4),
    sameSpeciesFactor: n('appeal.sameSpecies', 1),
    buildWorkPer: n('build.workPer', 0),
    showVisitors: n('show.visitors', 0.1),
    showCap: n('show.cap', 0.3),
    showSatisfaction: n('show.satisfaction', 2),
    lowThreshold: (id) => n(`resource.lowThreshold.${id}`, 0),
    price: (id) => b[`resource.price.${id}`],
  };
}
