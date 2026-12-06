import { effect, reaction, when, type EventInput, type ReactionInput } from './helpers.js';

/** Food words that work as mass nouns: "mehr Fleisch", "das Heu". */
const BULK_FOOD = [
  'fleisch',
  'fisch',
  'obst',
  'gemuese',
  'heu',
  'gras',
  'weizen',
  'brot',
  'futter',
];
/** Animals that would actually freeze in snow. */
const WARMTH_LOVING = [
  'loewe',
  'elefant',
  'affe',
  'giraffe',
  'zebra',
  'tiger',
  'krokodil',
  'papagei',
  'schlange',
  'nashorn',
];

const animalSlot = { set: 'animals' };
const bulkFoodSlot = { items: BULK_FOOD };

/** Reactions to an animal's mood; which one fits depends on the mood word. */
function moodReactions(number: 'sg' | 'pl'): ReactionInput[] {
  const them = `the {animal:${number}}`;
  return [
    reaction('feed', `Give ${them} extra food`, when('mood', 'hungrig'), [
      effect('resource:futter', -10),
      effect('slot:animal.hunger', -40),
    ]),
    reaction('water', 'Check the water supply', when('mood', 'durstig'), [
      effect('slot:animal.thirst', -40),
    ]),
    reaction('vet', 'Call the vet', when('mood', 'krank'), [
      effect('resource:geld', -300),
      effect('slot:animal.health', 30),
    ]),
    reaction('enrich', 'Add toys and things to climb on', when('mood', 'gelangweilt', 'traurig'), [
      effect('resource:geld', -150),
      effect('slot:animal.happiness', 20),
    ]),
    reaction(
      'calm',
      'Keep visitors away from the enclosure for a while',
      when('mood', 'wuetend', 'nervoes', 'aengstlich', 'aufgeregt'),
      [effect('slot:animal.stress', -30)],
    ),
    reaction('rest', `Let ${them} rest`, when('mood', 'muede'), [effect('slot:animal.energy', 30)]),
    reaction(
      'nothing',
      'Nothing to do, all is well',
      when('mood', 'gluecklich', 'zufrieden', 'froehlich', 'gesund'),
    ),
  ];
}

export const eventTemplates: EventInput[] = [
  {
    id: 'animals-look',
    trigger: 'agent.mood',
    weight: 3,
    cefr: 'A1',
    text: {
      de: '{^animal:nom.pl.def} sehen {mood} aus!',
      en: 'The {animal:pl} look {mood}!',
    },
    slots: { animal: animalSlot, mood: { set: 'emotions' } },
    reactions: moodReactions('pl'),
  },
  {
    id: 'animal-is',
    trigger: 'agent.mood',
    weight: 2,
    cefr: 'A1',
    text: {
      de: '{^animal:nom.sg.def} ist heute sehr {mood}.',
      en: 'The {animal:sg} is very {mood} today.',
    },
    slots: { animal: animalSlot, mood: { set: 'emotions' } },
    reactions: moodReactions('sg'),
  },
  {
    id: 'supplier-offer',
    trigger: 'supplier.offer',
    weight: 1,
    cefr: 'A2',
    text: {
      de: 'Ein Lieferant bietet heute {food:acc.sg.def} besonders günstig an.',
      en: 'A supplier is offering {food:sg} at a special price today.',
    },
    slots: { food: bulkFoodSlot },
    reactions: [
      reaction('buy', 'Buy a large amount', true, [
        effect('resource:geld', -300),
        effect('resource:futter', 120),
      ]),
      reaction('close', 'Close the zoo for the day', false),
    ],
  },
  {
    id: 'feed-low',
    trigger: 'resource.low.futter',
    weight: 1,
    cefr: 'A2',
    text: { de: 'Das Futter wird knapp!', en: 'Animal feed is running low!' },
    slots: {},
    reactions: [
      reaction('order', 'Order more feed', true, [
        effect('resource:geld', -200),
        effect('resource:futter', 100),
      ]),
      reaction('kiosk', 'Build a kiosk', false),
    ],
  },
  {
    id: 'animals-want-food',
    trigger: 'agent.hunger',
    weight: 2,
    cefr: 'A1',
    text: {
      de: '{^animal:nom.pl.def} möchten mehr {food}.',
      en: 'The {animal:pl} want more {food:sg}.',
    },
    slots: { animal: animalSlot, food: bulkFoodSlot },
    reactions: [
      reaction('give', 'Give the {animal:pl} more {food:sg}', true, [
        effect('resource:futter', -10),
        effect('slot:animal.hunger', -40),
      ]),
      reaction('sell', 'Sell the {animal:pl}', false),
    ],
  },
  {
    id: 'weather-today',
    trigger: 'weather.today',
    weight: 1,
    cefr: 'A1',
    text: { de: 'Heute ist es sehr {weather}.', en: 'It is very {weather} today.' },
    slots: { weather: { items: ['kalt', 'warm', 'sonnig'] } },
    reactions: [
      reaction('heat', 'Turn on the heating in the enclosures', when('weather', 'kalt'), [
        effect('resource:geld', -100),
      ]),
      reaction(
        'shade',
        'Give the animals shade and extra water',
        when('weather', 'warm', 'sonnig'),
      ),
    ],
  },
  {
    id: 'snowing',
    trigger: 'weather.snow',
    weight: 1,
    cefr: 'A2',
    text: {
      de: 'Es schneit! {^animal:nom.pl.def} frieren.',
      en: "It's snowing! The {animal:pl} are freezing.",
    },
    slots: { animal: { items: WARMTH_LOVING } },
    reactions: [
      reaction('heat', 'Heat the enclosure of the {animal:pl}', true, [
        effect('resource:geld', -150),
        effect('slot:animal.happiness', 15),
      ]),
      reaction('ice', 'Give the {animal:pl} ice cream', false),
    ],
  },
  {
    id: 'visitor-praise',
    trigger: 'visitor.review',
    weight: 2,
    cefr: 'A1',
    text: {
      de: 'Ein Besucher sagt: „{^animal:nom.pl.def} sind wunderschön!“',
      en: 'A visitor says: "The {animal:pl} are beautiful!"',
    },
    slots: { animal: animalSlot },
    reactions: [
      reaction('photo', 'Set up a photo spot by the enclosure', true, [
        effect('resource:zufriedenheit', 3),
      ]),
      reaction('close', 'Close the enclosure', false),
    ],
  },
  {
    id: 'kiosk-too-expensive',
    trigger: 'structure.has.kiosk',
    weight: 1,
    cefr: 'A2',
    text: {
      de: 'Eine Besucherin beschwert sich: Das Essen am Kiosk ist zu teuer.',
      en: 'A visitor complains: The food at the kiosk is too expensive.',
    },
    slots: {},
    reactions: [
      reaction('lower', 'Lower the prices at the kiosk', true, [
        effect('resource:zufriedenheit', 5),
      ]),
      reaction('raise', 'Raise the prices', false),
    ],
  },
  {
    id: 'cannot-see-animals',
    trigger: 'visitor.review',
    weight: 1,
    cefr: 'A1',
    text: {
      de: 'Die Besucher können {animal:acc.pl.def} nicht sehen.',
      en: "The visitors can't see the {animal:pl}.",
    },
    slots: { animal: animalSlot },
    reactions: [
      reaction('path', 'Build a path closer to the enclosure', true, [
        effect('resource:geld', -100),
      ]),
      reaction('food', 'Buy more feed', false),
    ],
  },
  {
    id: 'animal-escaped',
    trigger: 'structure.breach',
    weight: 0.3,
    cefr: 'A2',
    text: {
      de: 'Achtung! {^animal:nom.sg.indef} ist aus dem Gehege ausgebrochen!',
      en: 'Watch out! One of the {animal:pl} has escaped from the enclosure!',
    },
    slots: { animal: animalSlot },
    reactions: [
      reaction('keeper', 'Send the keeper and repair the fence', true, [
        effect('resource:geld', -200),
      ]),
      reaction('kiosk', 'Open another kiosk', false),
    ],
  },
  {
    id: 'keeper-feeds',
    trigger: 'staff.report',
    weight: 2,
    cefr: 'A2',
    text: {
      de: 'Der Tierpfleger gibt {animal:dat.pl.def} {food:acc.sg.def}.',
      en: 'The keeper gives the {food:sg} to the {animal:pl}.',
    },
    slots: { animal: animalSlot, food: bulkFoodSlot },
    reactions: [
      reaction('fine', 'Everything is fine, carry on', true),
      reaction('fire', 'Fire the keeper', false),
    ],
  },
  {
    id: 'enclosure-dirty',
    trigger: 'structure.condition',
    weight: 1,
    cefr: 'B1',
    text: {
      de: 'Das Gehege {animal:gen.pl.def} ist schmutzig.',
      en: 'The enclosure of the {animal:pl} is dirty.',
    },
    slots: { animal: animalSlot },
    reactions: [
      reaction('clean', 'Send a keeper to clean it', true, [effect('slot:animal.happiness', 10)]),
      reaction('buy', 'Buy another animal', false),
    ],
  },
  {
    id: 'children-love',
    trigger: 'visitor.review',
    weight: 1,
    cefr: 'A2',
    text: {
      de: 'Die Kinder lieben {animal:acc.sg.def}.',
      en: 'The children love the {animal:sg}.',
    },
    slots: { animal: animalSlot },
    reactions: [
      reaction('sign', 'Put up an information sign about the {animal:pl}', true, [
        effect('resource:zufriedenheit', 2),
      ]),
      reaction('sell', 'Sell the {animal:sg}', false),
    ],
  },
  {
    id: 'weather-forecast',
    trigger: 'weather.forecast',
    weight: 1,
    cefr: 'A2',
    text: { de: 'Morgen kommt {weather:nom.sg.def}.', en: 'Tomorrow brings {weather:sg}.' },
    slots: { weather: { items: ['regen', 'schnee', 'hitze', 'kaelte'] } },
    reactions: [
      reaction('shelter', 'Prepare shelters in the enclosures', when('weather', 'regen')),
      reaction('heating', 'Prepare the heating', when('weather', 'schnee', 'kaelte')),
      reaction('shade', 'Prepare shade and extra water', when('weather', 'hitze')),
    ],
  },
  {
    id: 'money-low',
    trigger: 'resource.low.geld',
    weight: 1,
    cefr: 'A2',
    text: {
      de: 'Wir haben nicht genug Geld für neue Gebäude.',
      en: "We don't have enough money for new buildings.",
    },
    slots: {},
    reactions: [
      reaction('save', 'Wait and save money', true),
      reaction('buy', 'Buy an elephant', false),
    ],
  },
  {
    id: 'child-feeds-animal',
    trigger: 'visitor.behaviour',
    weight: 1,
    cefr: 'A2',
    text: {
      de: 'Ein Kind gibt {animal:dat.sg.def} eine Banane. Füttern ist verboten!',
      en: 'A child is giving the {animal:sg} a banana. Feeding is forbidden!',
    },
    slots: { animal: animalSlot },
    reactions: [
      reaction('signs', 'Put up more "No feeding" signs', true, [effect('resource:geld', -50)]),
      reaction('bananas', 'Sell bananas at the kiosk', false),
    ],
  },
];
