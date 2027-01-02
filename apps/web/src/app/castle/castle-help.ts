import { Injectable, signal } from '@angular/core';

/** One explanation of the Handbook. */
export interface HelpEntry {
  readonly id: string;
  readonly title: string;
  readonly text: string;
}

/** Every explanation, in reading order. Hints, first-time cards and (i) buttons link here. */
export const HANDBOOK: readonly HelpEntry[] = [
  {
    id: 'turn',
    title: 'A turn',
    text: 'Each turn has a few actions. Placing a tile, building, extending, harvesting, repairing, recruiting, sending goods and choosing a city role use one. Tile tests, practice and moving soldiers are free. Practice can earn extra actions. End turn brings in the goods and lets raiders move.',
  },
  {
    id: 'tiles',
    title: 'Tiles',
    text: 'Pass a tile test on your weak words to draw a land tile. Pick it in your hand and tap a gold square on the map: there its edges match its neighbours. A faint square fits once the tile is turned; tapping it turns the tile there. ✕ marks a spot no tile can ever fill.',
  },
  {
    id: 'open',
    title: 'Opening a tile',
    text: 'Tap a tile to see what it is and what you can do there. Hold it (or double-click it) to open it: you see its plots where they really are, the goods of its city, and what you can build on each plot.',
  },
  {
    id: 'cities',
    title: 'Cities and walls',
    text: 'City parts on neighbouring tiles join into one city. Its wall is closed when no edge is left open; red dashes are gaps. A closed city opens its last plots and can take a role. Raiders walk straight in through a gap, or batter a closed wall until it breaks.',
  },
  {
    id: 'roles',
    title: 'City roles',
    text: 'A closed city can take one role, said in German. A trade town trades without a market square, at better prices. A fortress’s walls count one state better. A monastery town brings Wissen every turn. A city’s role words come first in tile tests.',
  },
  {
    id: 'producers',
    title: 'Producers and roads',
    text: 'Producers stand on matching land (forest → woodcutter). Every End turn they deliver along their road to the closest city gate; a gate is any road tile that also holds part of the city, and crossroads pass goods on. A producer with no road to a city delivers nothing. Hand harvests need no road.',
  },
  {
    id: 'storage',
    title: 'Storage',
    text: 'Each city stores a limited amount of every good; what comes in above the limit is lost. A storehouse (Lager) in the city raises the limit. The top bar shows the totals of all cities; the Kingdom tab and an opened tile show each city.',
  },
  {
    id: 'food',
    title: 'Food',
    text: 'A city’s first three buildings eat nothing. Every two more eat one food (bread first, then grain) each turn. Without enough food all but one stop; the star marks the one that works on, usually a farm. You can pause buildings: a paused one neither works nor eats. Storehouses and the keep never eat, and building and harvesting by hand never need food.',
  },
  {
    id: 'wear',
    title: 'Land gets used up',
    text: 'The picture of a tile shows how much is left. A field needs ploughing now and then, with a short German order. A forest shrinks while a woodcutter works and grows back while nobody cuts it. Stone and iron end for good: then take the building down, and a workshop can stand there. Harvesting by hand does not use up the land.',
  },
  {
    id: 'levels',
    title: 'Building levels',
    text: 'Every building has three levels, paid in goods. A higher level makes, stores or protects more and eats no more than before. The order to extend it is given in German and uses an action.',
  },
  {
    id: 'market',
    title: 'The market',
    text: 'A market square sells and buys goods in lots of five. Each lot sold lowers that good’s price, and the price recovers over some turns: so sell a little of many things. A trade town gets better prices and needs no market square.',
  },
  {
    id: 'sending',
    title: 'Goods between cities',
    text: 'A city can ask another one for goods (Kingdom tab). Along a road they arrive at once; without one a cart crosses the land, slowly, and raiders can rob it. You say both sentences: the request, and the answer with what it sends. It uses one action.',
  },
  {
    id: 'refresh',
    title: 'Words come back',
    text: 'Now and then a producer’s word is due again. Until you answer it, producers on that land stand still. The Now tab shows a button for each word that is due.',
  },
  {
    id: 'orders',
    title: 'Orders in German',
    text: 'Building, repairing, recruiting and roles are ordered with a German sentence. Right: it happens now. A small slip: it happens at the end of the turn. Wrong: nothing happens and you keep the action.',
  },
  {
    id: 'raids',
    title: 'Raids',
    text: 'Raiders set out from castles and bandit camps, later in up to three groups. They grow with the turns and with your land. At first you only hear of two possible directions; a few squares away from your land or soldiers they are seen: how many they are, their countdown, their target (shaded red), where they will get in (the star) and their next move (the arrow). On the way they may split or turn towards another city, and they wreck producers they pass outside the walls. Close gaps, repair walls and keep soldiers in the city before they arrive. A raid steals and damages, but never takes a city.',
  },
  {
    id: 'siege',
    title: 'Sieges',
    text: 'When raiders reach a city with soldiers in it, a siege begins and lasts several turns. Each turn you give one order in German, and it needs no action. On the approach, archers shoot best. At the wall, read the report: mend the wall against axes, push ladders over, and sally out against a ram or a camp. Once the wall is open, swordsmen must hold the gap; archers alone can’t. Raiders run when about a third of them is left. Without an order, or after a wrong sentence, your soldiers hold their position. A city without soldiers is looted as soon as raiders get in.',
  },
  {
    id: 'army',
    title: 'Soldiers and battles',
    text: 'Swordsmen fight the same everywhere and can hold a gap in the wall. Archers shoot from the wall and are strongest defending a city, but weak in an attack. Soldiers inside a city defend it in a siege. In the open, a battle is fought at once in rounds: archers shoot first, raiders on forest or hills have cover (+25 %), and answers in German make your side hit harder.',
  },
  {
    id: 'tokens',
    title: 'Tokens',
    text: 'Victories give a reward: a move token (lift a tile back into your hand), a reroll token (swap a tile in your hand), a choice token (your next passed tile test offers three tiles), or one more hand slot. You can also buy tokens with Wissen in the Now tab.',
  },
  {
    id: 'wissen',
    title: 'Wissen (knowledge)',
    text: 'Wissen comes from monasteries with all 8 tiles around them, from monastery towns (+1 each turn), old texts in ruins and castles you take. It is kept in the treasury. Spend it on tokens in the Now tab, which takes no action, or save it for the next era.',
  },
  {
    id: 'world',
    title: 'The land around you',
    text: 'Your land lies in one endless world. Dark squares are fog: nobody has been there. Your tiles see 2 squares far, soldiers 3. Castles, villages, ruins and bandit camps lie in the fog; the farther away, the stronger they are and the harder their German. What is out of sight is shown darker, as you last saw it, with the turn. Villages and ruins fit into your land if the edges match; no tile can be laid right beside a castle or camp that still stands.',
  },
  {
    id: 'scouting',
    title: 'Scouting',
    text: 'Soldiers within 2 squares of a castle can scout it, free of charge: you read a German report and answer a question. Right: you know the exact number of defenders and the weak spot, and the tactic that uses it works much better. Wrong: the scout goes again next turn. Right beside a castle its archers shoot at your soldiers, unless they besiege it.',
  },
  {
    id: 'assault',
    title: 'Besieging a castle',
    text: 'Move a group beside a castle or camp and besiege it. Each turn you give one order in the German of that castle; it needs no action. First advance to the wall. There, read what the defenders are doing: shoot while their archers stand on the wall, climb while they are mending or tired, starve them when food is short. A ram or axes open the wall, unless it is being mended. Then storm the breach. Ladders and a ram are built in your cities before you leave; a ram makes the group slower. You can withdraw at any time. A taken castle brings goods and a reward and becomes a ruin.',
  },
  {
    id: 'ruins',
    title: 'Ruins',
    text: 'A taken castle is a ruin. Left empty, and with none of your land within 2 squares, it may be taken by bandits or a new lord; you learn of it only when you see it again. Soldiers in a ruin hold it: raiders may attack them there, and the old walls give cover. They also find an old German text: understand it, and it leads you to goods, to Wissen or to another castle. To make it a city of yours, send wood and stone by cart, then give the order in German. The work takes some turns and is lost if your soldiers leave. After that it is a city like any other, and your land can grow from there.',
  },
  {
    id: 'supplies',
    title: 'Food for the army',
    text: 'On your land soldiers eat from the closest city. Away from it they carry food for 5 turns; in a ruin they also eat what carts brought there. Without food they fight worse, and from the second turn on some leave. Coming home fills them up. A cart brings food to them: it is fast on roads and slow in the wild, and it is robbed if it passes right beside raiders, a castle or a camp with none of your soldiers near.',
  },
  {
    id: 'villages',
    title: 'Villages',
    text: 'Villages are neutral: nobody attacks them, and you can’t take them. Lead a road from one of your cities to one of the village’s roads. Then talk to its people: for each thing they say, choose the German reply that fits. Two good replies out of three open the trade. From then on you can swap goods there once a turn, without an action.',
  },
  {
    id: 'camps',
    title: 'Bandit camps',
    text: 'Bandits in a camp raid your land like the lords of castles, but in smaller groups, until you drive them out. A camp has no wall, so your soldiers can storm it at once. It can’t be scouted. It leaves some goods, and its place is free again.',
  },
  {
    id: 'eras',
    title: 'Eras',
    text: 'A new castle stands in the age of palisades. The next era needs your German at its level, enough building levels, and gold and Wissen (Kingdom tab). It brings new tiles with stone walls: they stand one blow longer and have one more plot, and the bigger your land, the more often you draw them. Every city also stores more. Eight turns later the castles around you have caught up: their garrisons and raids grow. An era is never lost, even if your measured level drops.',
  },
  {
    id: 'german',
    title: 'Your German',
    text: 'Your German is shared with the zoo: a word you learnt there is known here too. But castle unlocks count only what you have shown in the castle. Prove it is a short test that does that for words you already know. A building once unlocked stays unlocked.',
  },
  {
    id: 'mastery',
    title: 'When words grow',
    text: 'A word’s mastery really grows once a day: the first right answer of the day counts most, later ones add a little. That is how memory works: words stick when you meet them again on another day. Locked buildings say whether practice helps now, when it helps again, and about how many days are left. A wrong answer takes 15 points at most, once a day.',
  },
  {
    id: 'training',
    title: 'Free training',
    text: 'In the German tab you can pick words or a grammar topic and train them as often as you like. Mistakes cost nothing. Nothing is counted either: no mastery, no extra action, no tile.',
  },
];

const KEY = 'sprachzoo.castle.hints';

interface HintStore {
  /** Times each map hint was shown. */
  seen: Record<string, number>;
  /** Hints dismissed or done. */
  done: Record<string, boolean>;
  /** First-time cards already shown. */
  firsts: Record<string, boolean>;
}

/** Map hints shown until done (or seen three times), and first-time cards shown once. */
@Injectable({ providedIn: 'root' })
export class CastleHints {
  private store: HintStore = load();
  /** First-time cards waiting to be shown, oldest first. */
  readonly queue = signal<readonly string[]>([]);
  /** Bumped when the store changes, so views recompute. */
  readonly version = signal(0);

  /** Whether a map hint should show (help mode shows every hint). */
  shows(id: string, help: boolean): boolean {
    this.version();
    return help || (!this.store.done[id] && (this.store.seen[id] ?? 0) < 3);
  }

  /** The hint was put on screen (counted once per showing). */
  seen(id: string): void {
    this.store.seen[id] = (this.store.seen[id] ?? 0) + 1;
    this.save();
  }

  /** The player did what the hint says, or dismissed it. */
  done(id: string): void {
    if (this.store.done[id]) return;
    this.store.done[id] = true;
    this.save();
  }

  /** Queues a first-time card, unless it was shown before. */
  first(id: string): void {
    if (this.store.firsts[id] || this.queue().includes(id)) return;
    if (!HANDBOOK.some((e) => e.id === id)) return;
    this.queue.update((q) => [...q, id]);
  }

  /** The card at the front was read. */
  dismissFirst(): void {
    const id = this.queue()[0];
    if (id === undefined) return;
    this.store.firsts[id] = true;
    this.save();
    this.queue.update((q) => q.slice(1));
  }

  private save(): void {
    this.version.update((v) => v + 1);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.store));
    } catch {
      // Private mode or full storage: hints just show again next time.
    }
  }
}

function load(): HintStore {
  const empty: HintStore = { seen: {}, done: {}, firsts: {} };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty;
    const v = JSON.parse(raw) as Partial<HintStore> | null;
    return {
      seen: { ...(v?.seen ?? {}) },
      done: { ...(v?.done ?? {}) },
      firsts: { ...(v?.firsts ?? {}) },
    };
  } catch {
    return empty;
  }
}

export function helpEntry(id: string): HelpEntry | undefined {
  return HANDBOOK.find((e) => e.id === id);
}
