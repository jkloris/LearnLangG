import {
  citiesByAge,
  type AttackTactic,
  type CastleStance,
  keepCityId,
  type CastleContent,
  type CastleError,
  type CastleEvent,
  type DefenceTactic,
  type SiegePhase,
  type CastleState,
  type Flow,
  type ItemId,
  type LoadedTheme,
} from '@sprachzoo/core';

/** The castle's words and names for the English UI around the German. */
export interface CastleNames {
  readonly theme: LoadedTheme;
  readonly content: CastleContent;
}

export type Tone = 'good' | 'bad' | 'info';

export interface Line {
  readonly text: string;
  readonly tone: Tone;
}

/** With its article, e.g. "die Mühle". */
export function word(theme: LoadedTheme, raw: string): string {
  const id = raw as ItemId;
  return theme.items.get(id) ? theme.displayName({ itemId: id }) : raw;
}

/** Without the article, e.g. "Mühle" (for labels and counts). */
export function bare(theme: LoadedTheme, raw: string): string {
  const item = theme.items.get(raw as ItemId);
  return item?.kind === 'word' ? item.lemma : word(theme, raw);
}

/** The English, e.g. "the mill". */
export function english(theme: LoadedTheme, raw: string): string {
  const id = raw as ItemId;
  return theme.items.get(id) ? theme.displayName({ itemId: id }, theme.baseLang) : raw;
}

export function buildingName(n: CastleNames, id: string): string {
  const b = n.content.building(id);
  return b ? word(n.theme, b.itemId) : id;
}

export function goodName(n: CastleNames, id: string): string {
  const g = n.content.good(id);
  return g ? bare(n.theme, g.itemId) : id;
}

export function unitName(n: CastleNames, id: string): string {
  const u = n.content.unit(id);
  return u ? bare(n.theme, u.itemId) : id;
}

export function unitEnglish(n: CastleNames, id: string): string {
  const u = n.content.unit(id);
  return u ? english(n.theme, u.itemId).replace(/^the /u, '') : id;
}

export function landName(n: CastleNames, id: string): string {
  return n.content.land(id)?.name.en ?? id;
}

export function roleName(n: CastleNames, id: string): string {
  return n.content.role(id)?.name.en ?? id;
}

/** What a city role does, in a few words (the rules: economy.ts, map.ts isFortress). */
export function roleHint(n: CastleNames, id: string): string {
  const role = n.content.role(id);
  const effect =
    role?.effect === 'trade'
      ? 'trades without a market, at prices 30 % better'
      : role?.effect === 'fortress'
        ? 'its walls count one state better (damaged holds like intact, broken like damaged)'
        : role?.effect === 'monastery'
          ? '+1 Wissen every turn'
          : '';
  return `${effect}; its words come first in tile tests`;
}

/** The name of a place, by its name's id. */
export function castleName(n: CastleNames, id: string): string {
  return n.content.pack.world.names.find((x) => x.id === id)?.name ?? id;
}

/** The name of a place on the map, by its own id. */
export function placeText(n: CastleNames, s: CastleState, id: string): string {
  const p = s.world.places.find((x) => x.id === id);
  return p ? castleName(n, p.name) : 'the camp';
}

/** "the keep city", else "city 2" (by founding order). */
export function cityName(n: CastleNames, s: CastleState, id: string | undefined): string {
  if (id === undefined) return 'no city';
  if (id === keepCityId(n.content, s)) return 'the keep city';
  const i = citiesByAge(s).findIndex((c) => c.id === id);
  return i < 0 ? 'a city' : `city ${i + 1}`;
}

export function amounts(n: CastleNames, list: Readonly<Record<string, number>>): string {
  const parts = Object.entries(list)
    .filter(([, v]) => v > 0)
    .map(([g, v]) => `${v} ${goodName(n, g)}`);
  return parts.length > 0 ? parts.join(', ') : 'nothing';
}

export const pct = (x: number): string => `${Math.round(x * 100)} %`;

export const turnsText = (n: number): string => (n === 1 ? '1 turn' : `${n} turns`);

const WALL = ['intact', 'damaged', 'broken', 'broken'] as const;
export const wallText = (state: number): string => WALL[state] ?? 'broken';

export const TACTIC_NAMES: Readonly<Record<DefenceTactic | AttackTactic | 'stand', string>> = {
  shoot: 'Shoot',
  push: 'Push the ladders',
  mend: 'Mend the wall',
  hold: 'Hold the gap',
  sally: 'Sally out',
  advance: 'Advance behind shields',
  cover: 'Shoot at the wall',
  climb: 'Climb with ladders',
  ram: 'Ram the gate',
  batter: 'Hack at the wall',
  starve: 'Camp and starve them',
  storm: 'Storm the breach',
  stand: 'Hold position',
};

export const SIDE_TEXT = ['north', 'east', 'south', 'west'] as const;

/** "north or east" */
export const sidesText = (sides: readonly number[]): string =>
  sides.map((i) => SIDE_TEXT[i] ?? '').join(' or ');

export const PLACE_TEXT = {
  castle: 'castle',
  village: 'village',
  ruin: 'ruin',
  camp: 'bandit camp',
} as const;

export const KIT_NAMES = { ladders: 'ladders', ram: 'a ram' } as const;

export const STANCE_TEXT: Readonly<Record<CastleStance, string>> = {
  arrows: 'archers on the wall',
  mending: 'mending the wall',
  tired: 'tired guards',
  hungry: 'short of food',
};

const PHASE_TEXT: Readonly<Record<SiegePhase, string>> = {
  approach: 'The raiders approach the wall',
  wall: 'The raiders are at the wall',
  breach: 'The wall is open: hold the gap',
};

const ERRORS: Readonly<Record<CastleError, string>> = {
  noActions: 'no actions left this turn (a practice session earns one more, or end the turn)',
  cannotAfford: 'not enough goods in that city',
  locked: 'not unlocked yet',
  fewUpgrades: 'too few building levels yet',
  illegal: 'that isn’t possible there',
  noTile: 'there is no such tile',
  noToken: 'you have no token for that',
  noCity: 'that needs a closed city, connected by road',
  notFree: 'that plot is taken or still locked',
  wrongLand: 'that building doesn’t stand on this land',
  notDamaged: 'there is nothing to repair',
  noBarracks: 'that needs working barracks on this tile',
  noSuchGroup: 'that group is gone',
  moved: 'that group already moved this turn',
  unreachable: 'too far for one turn',
  battle: 'finish the battle first',
  busy: 'already ordered: it is done at the end of the turn',
  notScoutable: 'your soldiers must be within 2 squares to scout it',
  notHarvestable: 'there is nothing to harvest by hand on this tile',
  notDue: 'not due yet',
  noRole: 'unknown role',
  cannotLift: 'this tile can’t be lifted',
  noReward: 'no reward to claim',
  topLevel: 'it is at its highest level',
  notEmpty: 'there is still something to dig here',
  noMarket: 'that needs a working market in this city',
  noRoad: 'no road leads there',
  noWay: 'no cart can get there',
  notHeld: 'your soldiers must stand in the ruin',
  notEnough: 'not enough of it there',
  besieged: 'raiders besiege this place: give the siege’s order instead',
  unknown: 'something went wrong',
};

export function castleErrorText(e: CastleError): string {
  return ERRORS[e];
}

/** An era's name in the target language. */
export function eraName(n: CastleNames, id: string): string {
  const era = n.content.pack.eras.find((x) => x.id === id);
  return era?.name[n.theme.targetLang] ?? id;
}

const TOKENS: Readonly<Record<string, string>> = {
  move: 'a move token (lift a tile back into your hand)',
  reroll: 'a reroll token (swap a tile in your hand)',
  choose: 'a choice token (your next passed test offers three tiles)',
  store: 'one more hand slot',
};

const ORDERS: Readonly<Record<string, string>> = {
  build: 'The building',
  repair: 'The repair',
  wall: 'The wall repair',
  recruit: 'The recruits',
  role: 'The city’s new role',
  upgrade: 'The next level',
  send: 'The cart',
  goods: 'The cart with goods',
  makeLadders: 'The ladders',
  makeRam: 'The ram',
  rebuild: 'The rebuilding',
};

/** A line for the news, or nothing for events not worth one. */
export function describeCastleEvent(
  e: CastleEvent,
  n: CastleNames,
  s: CastleState,
): Line | undefined {
  switch (e.type) {
    case 'cityClosed':
      return {
        text: `A city of ${e.size} tile${e.size === 1 ? '' : 's'} is closed: its wall ring is complete and more plots open`,
        tone: 'good',
      };
    case 'roadClosed':
      return { text: `Road finished (${e.size} tiles): +${e.gold} gold every turn`, tone: 'good' };
    case 'monastery':
      return { text: 'A monastery is surrounded: knowledge every turn', tone: 'good' };
    case 'tokenGained':
      return {
        text:
          e.reason === 'deadlock'
            ? 'No tile can ever fill the spot next to a city gap: you got a move token to lift a tile'
            : e.reason === 'bought'
              ? `You bought ${TOKENS[e.token] ?? e.token}`
              : `You got ${TOKENS[e.token] ?? e.token}`,
        tone: 'good',
      };
    case 'tileDrawn':
      return e.redrawn > 0
        ? { text: 'A tile that fit nowhere was drawn again', tone: 'info' }
        : undefined;
    case 'lifted':
      return { text: 'The tile is back in your hand', tone: 'info' };
    case 'built':
      return { text: `${cap(buildingName(n, e.building))} built`, tone: 'good' };
    case 'delayed':
      return {
        text: `A small slip: ${(ORDERS[e.order] ?? 'the order').toLowerCase()} follows at the end of the turn`,
        tone: 'info',
      };
    case 'delayedDone':
      return {
        text:
          e.building !== undefined
            ? `${cap(buildingName(n, e.building))}: done`
            : `${ORDERS[e.order] ?? 'The order'}: done`,
        tone: 'good',
      };
    case 'misunderstood':
      if (e.order in TACTIC_NAMES)
        return {
          text: 'The order was misunderstood: your soldiers hold their position',
          tone: 'bad',
        };
      return {
        text: 'The order was misunderstood: nothing happened, and the action wasn’t used',
        tone: 'bad',
      };
    case 'repaired':
      return {
        text:
          e.building !== undefined
            ? `${cap(buildingName(n, e.building))} repaired`
            : 'Wall repaired',
        tone: 'good',
      };
    case 'upgraded':
      return { text: `${cap(buildingName(n, e.building))} is now level ${e.level}`, tone: 'good' };
    case 'ploughed':
      return { text: 'The field is ploughed: it gives grain again', tone: 'good' };
    case 'paused':
      return {
        text: `${cap(buildingName(n, e.building))} ${e.off ? 'paused' : 'works again'}`,
        tone: 'info',
      };
    case 'cleared':
      return {
        text: `${cap(buildingName(n, e.building))} taken down: a workshop can stand there now`,
        tone: 'info',
      };
    case 'traded':
      return {
        text: `${e.sold ? 'Sold' : 'Bought'} ${e.amount} ${goodName(n, e.good)} for ${e.gold} ${goodName(n, 'gold')}`,
        tone: 'good',
      };
    case 'goodsSent':
      return {
        text: `${cap(cityName(n, s, e.from))} sent ${e.amount} ${goodName(n, e.good)} to ${cityName(n, s, e.to)}`,
        tone: 'good',
      };
    case 'recruited':
      return { text: `${e.count} ${unitName(n, e.unit)} recruited`, tone: 'good' };
    case 'harvested':
      return {
        text: `Harvested ${e.amount} ${goodName(n, e.good)} for ${cityName(n, s, e.city)}`,
        tone: 'good',
      };
    case 'unlocked':
      return { text: `${cap(buildingName(n, e.building))} unlocked`, tone: 'good' };
    case 'refreshed':
      return { text: `The ${landName(n, e.land)} producers work again`, tone: 'good' };
    case 'roleChosen':
      return {
        text: `${cap(cityName(n, s, e.city))} becomes a ${roleName(n, e.role)}`,
        tone: 'good',
      };
    case 'routed':
      return { text: `Deliveries now go to ${cityName(n, s, e.city)}`, tone: 'info' };
    case 'extraAction':
      return { text: 'Practice passed: one more action this turn', tone: 'good' };
    case 'groupsSplit':
      return { text: `${e.soldiers} soldiers form a new group`, tone: 'info' };
    case 'groupsJoined':
      return { text: `Groups joined: ${e.soldiers} soldiers`, tone: 'info' };
    case 'raidSpawned':
      return { text: 'Raiders are on their way, still far off (report in the Log)', tone: 'bad' };
    case 'raidSighted':
      return {
        text: `${e.strength} raiders in sight${e.eta !== undefined ? `: about ${turnsText(e.eta)} away` : ''}`,
        tone: 'bad',
      };
    case 'raidSplit':
      return { text: `The raiders split: ${e.strength} of them go for another city`, tone: 'bad' };
    case 'raidTurned':
      return { text: 'The raiders change direction: look at the map', tone: 'bad' };
    case 'plundered':
      return {
        text: `Raiders wreck ${buildingName(n, e.building)} outside the walls${e.good !== undefined ? ` and take ${e.amount ?? 0} ${goodName(n, e.good)}` : ''}`,
        tone: 'bad',
      };
    case 'cartSent':
      return { text: `A cart with ${e.amount} ${goodName(n, e.good)} sets out`, tone: 'info' };
    case 'cartArrived':
      return { text: `The cart with ${e.amount} ${goodName(n, e.good)} has arrived`, tone: 'good' };
    case 'cartBack':
      return { text: `The cart with ${e.amount} ${goodName(n, e.good)} is back`, tone: 'info' };
    case 'cartRobbed':
      return { text: `A cart with ${e.amount} ${goodName(n, e.good)} was robbed`, tone: 'bad' };
    case 'rebuildStarted':
      return {
        text: `Work begins at ${placeText(n, s, e.place)}: ${turnsText(e.turns)}, if your soldiers stay`,
        tone: 'good',
      };
    case 'rebuildLost':
      return {
        text: `Nobody guards ${placeText(n, s, e.place)}: the work there is lost`,
        tone: 'bad',
      };
    case 'rebuilt':
      return { text: `${castleName(n, e.name)} is rebuilt: a city of yours`, tone: 'good' };
    case 'placeChanged': {
      const now = s.world.places.find((x) => x.id === e.place);
      return {
        text: `${placeText(n, s, e.place)} has changed: now a ${now ? PLACE_TEXT[now.kind] : 'ruin'}`,
        tone: 'bad',
      };
    }
    case 'wallBattered':
      return { text: `Raiders batter a wall: now ${wallText(e.state)}`, tone: 'bad' };
    case 'raidTurnedBack':
      return { text: 'The raiders turned back', tone: 'good' };
    case 'raidBrokeIn':
      return {
        text: `Raiders broke in ${e.viaGap ? 'through a gap in the wall' : 'over the wall'}${e.defended ? ': the defenders fight' : ''}`,
        tone: 'bad',
      };
    case 'looted':
      return {
        text: `Raiders looted ${cityName(n, s, e.city)}: ${amounts(n, e.stolen)} stolen${e.damaged !== undefined ? `, ${buildingName(n, e.damaged)} damaged` : ''}`,
        tone: 'bad',
      };
    case 'siegeStarted':
      return {
        text: `Raiders stand before ${cityName(n, s, e.city)}: a siege begins`,
        tone: 'bad',
      };
    case 'tacticOrdered':
      return { text: `Siege: ${TACTIC_NAMES[e.tactic].toLowerCase()} at End turn`, tone: 'info' };
    case 'siegeTurn':
      return {
        text: `Siege (${TACTIC_NAMES[e.tactic].toLowerCase()}): you lost ${e.lostOurs}, they lost ${e.lostFoe}`,
        tone: e.lostFoe >= e.lostOurs ? 'info' : 'bad',
      };
    case 'siegePhase':
      return { text: PHASE_TEXT[e.phase], tone: e.phase === 'breach' ? 'bad' : 'info' };
    case 'battleOver':
      if (e.kind === 'city')
        return e.won
          ? { text: 'The siege is over: the raiders run', tone: 'good' }
          : { text: 'The city has fallen to the raiders', tone: 'bad' };
      return { text: e.won ? 'Battle won' : 'Battle lost', tone: e.won ? 'good' : 'bad' };
    case 'scouted':
      return e.ok
        ? {
            text: `Your scout found the weak spot of ${placeText(n, s, e.place)}`,
            tone: 'good',
          }
        : { text: 'The report was misread: the scout goes again next turn', tone: 'bad' };
    case 'placeSeen':
      return { text: `Seen for the first time: ${placeText(n, s, e.place)}`, tone: 'info' };
    case 'equipped':
      return { text: `The group takes ${KIT_NAMES[e.kit]} along`, tone: 'good' };
    case 'assaultStarted':
      return { text: `Your army settles down before ${placeText(n, s, e.place)}`, tone: 'info' };
    case 'assaultTurn':
      return {
        text: `${placeText(n, s, e.place)} (${TACTIC_NAMES[e.tactic].toLowerCase()}): you lost ${e.lostOurs}, they lost ${e.lostFoe}`,
        tone: e.lostFoe >= e.lostOurs ? 'info' : 'bad',
      };
    case 'assaultLost':
      return { text: `Your army before ${placeText(n, s, e.place)} is beaten`, tone: 'bad' };
    case 'retreated':
      return { text: `Your army breaks off at ${placeText(n, s, e.place)}`, tone: 'info' };
    case 'shotAt':
      return {
        text: `Archers of ${placeText(n, s, e.place)} shoot at your group: ${e.lost} lost. Besiege it or keep 2 squares away`,
        tone: 'bad',
      };
    case 'placeTaken':
      return {
        text: `${castleName(n, e.name)} has fallen: ${amounts(n, e.spoils)}`,
        tone: 'good',
      };
    case 'foesFollow':
      return {
        text: `The castles around you have reached your era (${eraName(n, e.era)}): bigger garrisons and raids`,
        tone: 'bad',
      };
    case 'talked':
      return e.ok
        ? {
            text: `${placeText(n, s, e.place)} trades with you now: one swap each turn`,
            tone: 'good',
          }
        : {
            text: `The people of ${placeText(n, s, e.place)} didn’t understand you. Try again next turn.`,
            tone: 'bad',
          };
    case 'bartered':
      return {
        text: `${placeText(n, s, e.place)}: ${e.gave.amount} ${goodName(n, e.gave.good)} for ${e.got.amount} ${goodName(n, e.got.good)}`,
        tone: 'good',
      };
    case 'searched': {
      if (!e.ok) return { text: 'The old text made no sense. Try again next turn.', tone: 'bad' };
      const clue =
        e.clue === undefined
          ? ''
          : `The text leads to ${placeText(n, s, e.clue)}: it is on your map now`;
      const found = Object.keys(e.gives).length > 0 ? `You found ${amounts(n, e.gives)}` : '';
      return { text: [found, clue].filter((x) => x).join('. '), tone: 'good' };
    }
    case 'eraReached':
      return { text: `A new era begins: ${eraName(n, e.era)}`, tone: 'good' };
    case 'placed':
    case 'battleQueued':
    case 'groupMoved':
    case 'rewardClaimed':
    case 'turnEnded':
      return undefined;
  }
}

/** One line of the production report. */
export function flowText(f: Flow, n: CastleNames, s: CastleState): Line {
  const b = f.building === undefined ? '' : buildingName(n, f.building);
  const g = f.good === undefined ? '' : goodName(n, f.good);
  const city = f.city === undefined ? '' : ` (${cityName(n, s, f.city)})`;
  const amount = f.amount ?? 0;
  const count = f.count ?? 0;
  switch (f.kind) {
    case 'made':
      return {
        text: `${cap(b)}${count > 1 ? ` ×${count}` : ''}: +${amount} ${g}${city}`,
        tone: 'good',
      };
    case 'paused':
      return { text: `${cap(b)} stands still: refresh its word`, tone: 'bad' };
    case 'cut':
      return {
        text: `${count} producer${count === 1 ? ' is' : 's are'} not connected to a city by road: nothing delivered`,
        tone: 'bad',
      };
    case 'fields':
      return { text: `Fields: +${amount} ${g}${city}`, tone: 'good' };
    case 'roads':
      return { text: `Finished roads (${count}): +${amount} ${g}`, tone: 'good' };
    case 'market':
      return { text: `Markets: +${amount} ${g}`, tone: 'good' };
    case 'monastery':
      return { text: `Monasteries: +${amount} ${g}`, tone: 'good' };
    case 'trade':
      return { text: `Trade town: +${amount} ${g}${city}`, tone: 'good' };
    case 'cloister':
      return { text: `Monastery town: +${amount} ${g}${city}`, tone: 'good' };
    case 'processed':
      return { text: `${cap(b)}${count > 1 ? ` ×${count}` : ''} worked${city}`, tone: 'good' };
    case 'idle':
      return { text: `${cap(b)} idle${city}: inputs missing`, tone: 'bad' };
    case 'fed':
      return { text: `Buildings ate ${amount} ${g}${city}`, tone: 'info' };
    case 'starved':
      return {
        text: `No food${city}: ${count} building${count === 1 ? '' : 's'} stood still`,
        tone: 'bad',
      };
    case 'empty-plough':
      return { text: 'A field needs ploughing: its farm waits', tone: 'bad' };
    case 'empty-regrow':
      return { text: 'A forest is cut down: the woodcutter waits until it is back', tone: 'bad' };
    case 'empty-finite':
      return { text: `${cap(b)}: nothing left to dig there`, tone: 'bad' };
    case 'eaten':
      return { text: `Soldiers ate ${amount} ${g}${city}`, tone: 'info' };
    case 'hungry':
      return { text: `Not enough food: ${amount} of ${count} missing`, tone: 'bad' };
    case 'deserted':
      return { text: `${amount} hungry soldiers left the army`, tone: 'bad' };
    case 'lost':
      return { text: `Storage full${city}: ${amount} ${g} lost`, tone: 'bad' };
    default:
      return { text: f.kind, tone: 'info' };
  }
}

export const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
