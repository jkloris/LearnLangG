import type { CastlePackInput } from '@sprachzoo/core';
import { CASE, SUBCLAUSE, TWO_WAY } from './drills.js';
import { offers, scrolls, talks } from './peaceful.js';

/**
 * The land around the castle: names of castles, villages and camps, what the
 * scouts report about a castle, and the orders and reports of a siege we lay
 * ourselves. Farther castles speak harder German: cases (A2), two-way
 * prepositions (B1), subordinate clauses (B2).
 */

type World = CastlePackInput['world'];
type OrderInput = CastlePackInput['orders'][number];

const castle = (id: string, name: string, accusative: string): World['names'][number] => ({
  id,
  kind: 'castle',
  name,
  accusative,
});
const burg = (id: string, name: string) => castle(id, `Burg ${name}`, `die Burg ${name}`);
const village = (id: string, name: string): World['names'][number] => ({
  id,
  kind: 'village',
  name,
  accusative: name,
});
const camp = (id: string, where: string): World['names'][number] => ({
  id,
  kind: 'camp',
  name: `Räuberlager ${where}`,
  accusative: `das Räuberlager ${where}`,
});

const opt = (en: string, de: string) => ({ en, de });

export const world: World = {
  names: [
    castle('eichenau', 'Vorposten Eichenau', 'den Vorposten Eichenau'),
    burg('flusstal', 'Flusstal'),
    castle('graufels', 'Hauptburg Graufels', 'die Hauptburg Graufels'),
    burg('rabenstein', 'Rabenstein'),
    burg('falkenau', 'Falkenau'),
    burg('wolfsberg', 'Wolfsberg'),
    burg('adlerstein', 'Adlerstein'),
    burg('schwarzwasser', 'Schwarzwasser'),
    burg('lindenau', 'Lindenau'),
    burg('sturmberg', 'Sturmberg'),
    burg('moorbach', 'Moorbach'),
    burg('silbertal', 'Silbertal'),
    burg('dornstein', 'Dornstein'),
    burg('nebelfels', 'Nebelfels'),
    village('ahornbach', 'Ahornbach'),
    village('birkendorf', 'Birkendorf'),
    village('wiesental', 'Wiesental'),
    village('apfelhain', 'Apfelhain'),
    village('sonnenfeld', 'Sonnenfeld'),
    village('muehlbach', 'Mühlbach'),
    village('steinach', 'Steinach'),
    village('kirschau', 'Kirschau'),
    camp('camp-moor', 'im Moor'),
    camp('camp-fluss', 'am Fluss'),
    camp('camp-tannen', 'im Tannenwald'),
    camp('camp-pass', 'am Pass'),
    camp('camp-schlucht', 'in der Schlucht'),
    camp('camp-heide', 'auf der Heide'),
  ],
  villageTiles: ['road', 'curve', 'road3'],
  castleTiles: ['cap-road', 'cap-curve-a', 'city-adj-road', 'city-opp'],
  chances: { castle: 4, village: 2, ruin: 1.5, camp: 2.5, nothing: 2 },
  topics: { A2: CASE, B1: TWO_WAY, B2: SUBCLAUSE },
  spoils: {
    A2: { gold: 8, eisen: 4, wissen: 2 },
    B1: { gold: 14, eisen: 6, wissen: 4 },
    B2: { gold: 22, eisen: 10, wissen: 6 },
  },
  campSpoils: { gold: 6, holz: 4 },
  talks,
  offers,
  scrolls,
  reports: [
    {
      id: 'a2-gate',
      level: 'A2',
      weak: 'batter',
      text: {
        de: 'Die Burg hat nur eine Mauer aus Holz. Das Tor im Osten ist alt und morsch.',
        en: 'The castle has only a wooden wall. The gate in the east is old and rotten.',
      },
      items: ['mauer', 'holz', 'tor'],
      question: { de: 'Wo ist die Schwachstelle?', en: 'Where is the weak point?' },
      options: [
        opt('The gate in the east', 'Das Tor im Osten'),
        opt('The tower in the west', 'Der Turm im Westen'),
        opt('There is none', 'Es gibt keine'),
      ],
      answer: 0,
    },
    {
      id: 'a2-low',
      level: 'A2',
      weak: 'climb',
      text: {
        de: 'Das Tor ist stark, aber die Mauer ist niedrig. Mit Leitern kommt man leicht in die Burg.',
        en: 'The gate is strong, but the wall is low. With ladders it is easy to get into the castle.',
      },
      items: ['tor', 'mauer', 'burg'],
      question: { de: 'Wie kommt man in die Burg?', en: 'How do you get into the castle?' },
      options: [
        opt('Through the gate', 'Durch das Tor'),
        opt('Over the wall', 'Über die Mauer'),
        opt('Under the wall', 'Unter der Mauer'),
      ],
      answer: 1,
    },
    {
      id: 'a2-bread',
      level: 'A2',
      weak: 'starve',
      text: {
        de: 'In der Burg sind viele Soldaten, aber es gibt dort nur wenig Brot.',
        en: 'There are many soldiers in the castle, but there is only little bread there.',
      },
      items: ['soldat', 'brot', 'burg'],
      question: { de: 'Was fehlt in der Burg?', en: 'What is missing in the castle?' },
      options: [
        opt('Soldiers', 'Soldaten'),
        opt('Weapons', 'Waffen'),
        opt('Something to eat', 'Etwas zu essen'),
      ],
      answer: 2,
    },
    {
      id: 'b1-wall',
      level: 'B1',
      weak: 'ram',
      text: {
        de: 'Die Burg liegt am Fluss. Im Norden schützt sie das Wasser, aber im Süden hat die Mauer seit dem Winter tiefe Risse.',
        en: 'The castle lies on the river. In the north the water protects it, but in the south the wall has had deep cracks since the winter.',
      },
      items: ['burg', 'wasser', 'mauer'],
      question: { de: 'Was hat der Späher gefunden?', en: 'What did the scout find?' },
      options: [
        opt('The south wall is cracked', 'Die Mauer im Süden hat Risse'),
        opt('The river in the north has dried up', 'Der Fluss im Norden ist ausgetrocknet'),
        opt('The gate was rebuilt last winter', 'Das Tor wurde im Winter neu gebaut'),
      ],
      answer: 0,
    },
    {
      id: 'b1-rock',
      level: 'B1',
      weak: 'climb',
      text: {
        de: 'Hinter der Burg steht ein hoher Fels. Von dort kann man mit Leitern auf die Mauer steigen, ohne dass die Wachen es sehen.',
        en: 'Behind the castle stands a high rock. From there you can climb onto the wall with ladders without the guards seeing it.',
      },
      items: ['burg', 'mauer', 'wache'],
      question: { de: 'Warum ist der Fels wichtig?', en: 'Why is the rock important?' },
      options: [
        opt('The guards sleep on it', 'Die Wachen schlafen dort'),
        opt('From it you get onto the wall', 'Von dort kommt man auf die Mauer'),
        opt('It blocks the way to the gate', 'Er versperrt den Weg zum Tor'),
      ],
      answer: 1,
    },
    {
      id: 'b1-harvest',
      level: 'B1',
      weak: 'starve',
      text: {
        de: 'Weil die letzte Ernte schlecht war, sind die Lager in der Burg fast leer. Neue Soldaten sind trotzdem gekommen.',
        en: 'Because the last harvest was bad, the storehouses in the castle are almost empty. New soldiers have come all the same.',
      },
      items: ['lager', 'burg', 'soldat'],
      question: { de: 'Was ist das Problem der Burg?', en: 'What is the castle’s problem?' },
      options: [
        opt('Its soldiers have left', 'Die Soldaten sind weggegangen'),
        opt('Its wall is too low', 'Die Mauer ist zu niedrig'),
        opt('Its stores are nearly used up', 'Die Vorräte sind fast aufgebraucht'),
      ],
      answer: 2,
    },
    {
      id: 'b2-night',
      level: 'B2',
      weak: 'climb',
      text: {
        de: 'Die Burg gilt als uneinnehmbar. Wer sie dennoch angreifen will, sollte nachts über die Mauer steigen, da die Wachen dann zu schlafen pflegen.',
        en: 'The castle is held to be impregnable. Whoever wants to attack it anyway should climb over the wall at night, as the guards tend to sleep then.',
      },
      items: ['burg', 'wache', 'angreifen'],
      question: { de: 'Was rät der Bericht?', en: 'What does the report advise?' },
      options: [
        opt(
          'Climb over the wall when the guards sleep',
          'Über die Mauer steigen, wenn die Wachen schlafen',
        ),
        opt(
          'Attack in winter, when the river freezes',
          'Im Winter angreifen, wenn der Fluss friert',
        ),
        opt('Do not attack: it cannot be taken', 'Nicht angreifen: Sie ist uneinnehmbar'),
      ],
      answer: 0,
    },
    {
      id: 'b2-tower',
      level: 'B2',
      weak: 'ram',
      text: {
        de: 'Das Tor wurde zwar erneuert, doch der Turm daneben hat so tiefe Risse, dass er einem Rammbock kaum standhalten würde.',
        en: 'The gate has been renewed, it is true, but the tower beside it has such deep cracks that it would hardly withstand a ram.',
      },
      items: ['tor', 'turm'],
      question: { de: 'Wo lohnt sich der Rammbock?', en: 'Where is the ram worth using?' },
      options: [
        opt('At the new gate', 'Am neuen Tor'),
        opt('At the tower beside the gate', 'Am Turm neben dem Tor'),
        opt('Nowhere: nothing has cracks', 'Nirgends: Es gibt keine Risse'),
      ],
      answer: 1,
    },
    {
      id: 'b2-well',
      level: 'B2',
      weak: 'starve',
      text: {
        de: 'So hoch die Mauern auch sind: Da der einzige Brunnen seit Wochen trocken ist, könnte die Burg keine lange Belagerung überstehen.',
        en: 'High as the walls are: since the only well has been dry for weeks, the castle could not survive a long siege.',
      },
      items: ['burg', 'mauer', 'wasser'],
      question: { de: 'Worauf sollte man setzen?', en: 'What should one count on?' },
      options: [
        opt('On high ladders', 'Auf hohe Leitern'),
        opt('On a quick attack', 'Auf einen schnellen Angriff'),
        opt('On time: they have no water', 'Auf die Zeit: Ihnen fehlt Wasser'),
      ],
      answer: 2,
    },
  ],
};

const order = (
  kind: OrderInput['kind'],
  cefr: 'A2' | 'B1' | 'B2',
  de: string,
  en: string,
  distractors: string[],
): OrderInput => ({
  id: `${kind.toLowerCase()}-${cefr.toLowerCase()}`,
  kind,
  cefr,
  text: { de, en },
  distractors,
  concepts: [world.topics[cefr]],
});

/** Orders to an army before a castle, at the castle's level, and for its equipment. */
export const assaultOrders: OrderInput[] = [
  order('advance', 'A2', 'Geht langsam zur Burg!', 'Walk slowly to the castle!', ['Gehen', 'zum']),
  order(
    'advance',
    'B1',
    'Hebt die Schilde und geht vor die Mauer!',
    'Raise your shields and go up to the wall!',
    ['Heben', 'der'],
  ),
  order(
    'advance',
    'B2',
    'Haltet die Schilde hoch, während ihr zur Mauer geht!',
    'Hold your shields up while you walk to the wall!',
    ['Halten', 'gehen'],
  ),
  order('cover', 'A2', 'Schießt auf die Männer!', 'Shoot at the men!', ['Schießen', 'den']),
  order(
    'cover',
    'B1',
    'Schießt auf die Männer hinter der Mauer!',
    'Shoot at the men behind the wall!',
    ['Schießen', 'den'],
  ),
  order(
    'cover',
    'B2',
    'Schießt, sobald sich jemand auf der Mauer zeigt!',
    'Shoot as soon as anyone appears on the wall!',
    ['zeigen', 'Schießen'],
  ),
  order(
    'climb',
    'A2',
    'Nehmt die Leitern und klettert auf die Mauer!',
    'Take the ladders and climb onto the wall!',
    ['Nehmen', 'klettern'],
  ),
  order(
    'climb',
    'B1',
    'Stellt die Leitern neben das Tor an die Mauer!',
    'Put the ladders beside the gate against the wall!',
    ['dem', 'der'],
  ),
  order(
    'climb',
    'B2',
    'Klettert über die Mauer, bevor die Wachen aufwachen!',
    'Climb over the wall before the guards wake up!',
    ['aufwacht', 'Klettern'],
  ),
  order('ram', 'A2', 'Bringt den Rammbock zum Tor!', 'Bring the ram to the gate!', [
    'Bringen',
    'der',
  ]),
  order('ram', 'B1', 'Schiebt den Rammbock vor das Tor!', 'Push the ram in front of the gate!', [
    'Schieben',
    'dem',
  ]),
  order('ram', 'B2', 'Hört nicht auf, bis das Tor bricht!', 'Do not stop until the gate breaks!', [
    'Hören',
    'brechen',
  ]),
  order('batter', 'A2', 'Schlagt ein Loch in die Mauer!', 'Hack a hole in the wall!', [
    'Schlagen',
    'einen',
  ]),
  order(
    'batter',
    'B1',
    'Schlagt neben dem Turm ein Loch in die Mauer!',
    'Hack a hole in the wall beside the tower!',
    ['den', 'der'],
  ),
  order(
    'batter',
    'B2',
    'Schlagt so lange auf die Mauer, bis sie fällt!',
    'Keep hacking at the wall until it falls!',
    ['fallen', 'Schlagen'],
  ),
  order('starve', 'A2', 'Niemand verlässt die Burg!', 'Nobody leaves the castle!', [
    'verlassen',
    'den',
  ]),
  order(
    'starve',
    'B1',
    'Wir bauen unser Lager auf der Straße vor der Burg.',
    'We are building our camp on the road in front of the castle.',
    ['baut', 'die'],
  ),
  order(
    'starve',
    'B2',
    'Wir warten, bis sie nichts mehr zu essen haben.',
    'We will wait until they have nothing left to eat.',
    ['hat', 'wartet'],
  ),
  order('storm', 'A2', 'Lauft durch die Lücke!', 'Run through the gap!', ['Laufen', 'der']),
  order(
    'storm',
    'B1',
    'Lauft durch die Lücke und kämpft in der Burg!',
    'Run through the gap and fight in the castle!',
    ['Laufen', 'kämpfen'],
  ),
  order(
    'storm',
    'B2',
    'Stürmt die Burg, solange die Lücke offen ist!',
    'Storm the castle while the gap is open!',
    ['Stürmen', 'sind'],
  ),
  order('makeLadders', 'A2', 'Baut Leitern für die Soldaten!', 'Build ladders for the soldiers!', [
    'Bauen',
    'den',
  ]),
  order(
    'makeLadders',
    'B1',
    'Baut lange Leitern und legt sie auf den Wagen!',
    'Build long ladders and put them on the cart!',
    ['Bauen', 'dem'],
  ),
  order(
    'makeLadders',
    'B2',
    'Wir brauchen Leitern, damit wir über die Mauer kommen.',
    'We need ladders so that we can get over the wall.',
    ['kommt', 'unter'],
  ),
  order('makeRam', 'A2', 'Baut einen Rammbock!', 'Build a ram!', ['Bauen', 'ein']),
  order(
    'makeRam',
    'B1',
    'Baut einen Rammbock und stellt ihn vor das Tor!',
    'Build a ram and put it in front of the gate!',
    ['stellen', 'dem'],
  ),
  order(
    'makeRam',
    'B2',
    'Wir brauchen einen Rammbock, damit wir das Tor brechen können.',
    'We need a ram so that we can break the gate.',
    ['könnt', 'ein'],
  ),
  order('rebuild', 'A2', 'Baut die alte Burg wieder auf!', 'Rebuild the old castle!', [
    'Bauen',
    'der',
  ]),
  order(
    'rebuild',
    'B1',
    'Baut neben dem Turm eine neue Mauer und räumt den Hof auf!',
    'Build a new wall beside the tower and clear up the courtyard!',
    ['den', 'räumen'],
  ),
  order(
    'rebuild',
    'B2',
    'Wir bauen die Burg wieder auf, damit hier bald Menschen leben können.',
    'We are rebuilding the castle so that people can soon live here.',
    ['kann', 'baut'],
  ),
];

/** What the scouts report during our siege. */
export const assaultTexts: CastlePackInput['texts']['assault'] = {
  approach: {
    A2: {
      de: 'Die Burg steht vor uns. Auf der Mauer sind Wachen.',
      en: 'The castle stands before us. There are guards on the wall.',
    },
    B1: {
      de: 'Wir stehen vor der Burg, und die Wachen haben uns schon gesehen.',
      en: 'We are standing before the castle, and the guards have already seen us.',
    },
    B2: {
      de: 'Seit die Wachen uns entdeckt haben, fliegen die ersten Pfeile.',
      en: 'Since the guards discovered us, the first arrows have been flying.',
    },
  },
  arrows: {
    A2: {
      de: 'Auf der Mauer stehen viele Bogenschützen.',
      en: 'There are many archers on the wall.',
    },
    B1: {
      de: 'Die Bogenschützen auf der Mauer schießen auf jeden, der näher kommt.',
      en: 'The archers on the wall shoot at everyone who comes closer.',
    },
    B2: {
      de: 'Kaum nähert sich jemand der Mauer, schon schießen die Bogenschützen.',
      en: 'No sooner does anyone approach the wall than the archers shoot.',
    },
  },
  mending: {
    A2: {
      de: 'Die Männer in der Burg reparieren die Mauer.',
      en: 'The men in the castle are repairing the wall.',
    },
    B1: {
      de: 'Die Verteidiger tragen Steine zur Mauer und schließen die Löcher.',
      en: 'The defenders are carrying stones to the wall and closing the holes.',
    },
    B2: {
      de: 'Jedes Loch, das wir schlagen, wird von den Verteidigern sofort wieder geschlossen.',
      en: 'Every hole we make is closed again at once by the defenders.',
    },
  },
  tired: {
    A2: {
      de: 'Die Wachen sind müde. Viele schlafen.',
      en: 'The guards are tired. Many are asleep.',
    },
    B1: {
      de: 'Die Wachen haben die ganze Nacht nicht geschlafen und passen nicht mehr auf.',
      en: 'The guards have not slept all night and no longer pay attention.',
    },
    B2: {
      de: 'Vor Müdigkeit bemerken die Wachen kaum noch, was vor der Mauer geschieht.',
      en: 'The guards are so tired that they hardly notice what happens outside the wall.',
    },
  },
  hungry: {
    A2: {
      de: 'In der Burg gibt es nur noch wenig Brot.',
      en: 'There is only a little bread left in the castle.',
    },
    B1: {
      de: 'Die Leute in der Burg haben Hunger, weil niemand ihnen Essen bringt.',
      en: 'The people in the castle are hungry because nobody brings them food.',
    },
    B2: {
      de: 'Wie man hört, reichen die Vorräte in der Burg nur noch für wenige Tage.',
      en: 'One hears that the supplies in the castle will last only a few more days.',
    },
  },
  breach: {
    A2: {
      de: 'Die Mauer ist offen. Der Weg in die Burg ist frei!',
      en: 'The wall is open. The way into the castle is clear!',
    },
    B1: {
      de: 'In der Mauer ist eine große Lücke, aber die Soldaten verteidigen sie.',
      en: 'There is a big gap in the wall, but the soldiers are defending it.',
    },
    B2: {
      de: 'Die Mauer ist gefallen, doch dahinter warten die letzten Verteidiger auf uns.',
      en: 'The wall has fallen, but behind it the last defenders are waiting for us.',
    },
  },
};
