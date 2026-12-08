import type { ThemePackInput } from '@sprachzoo/core';

/**
 * The morning report, read in German: one line per thing that needs attention.
 * Thresholds roughly match the descriptors, so the report and the orders on
 * offer agree.
 */
export const reports: ThemePackInput['reports'] = [
  {
    id: 'hungry',
    cefr: 'A1',
    when: 'agent',
    stat: 'hunger',
    min: 60,
    max: 84,
    text: { de: '{^animal:nom.pl.def} sind hungrig.', en: 'The {animal:pl} are hungry.' },
  },
  // Worse cases use the past and comparisons (Perfekt, Präteritum, -er als).
  {
    id: 'starving',
    cefr: 'B1',
    when: 'agent',
    stat: 'hunger',
    min: 85,
    text: {
      de: '{^animal:nom.pl.def} haben seit gestern nichts gefressen!',
      en: 'The {animal:pl} have not eaten anything since yesterday!',
    },
  },
  {
    id: 'thirsty',
    cefr: 'A2',
    when: 'agent',
    stat: 'thirst',
    min: 50,
    text: { de: '{^animal:nom.pl.def} haben Durst.', en: 'The {animal:pl} are thirsty.' },
  },
  {
    id: 'sick',
    cefr: 'B1',
    when: 'agent',
    stat: 'health',
    min: 41,
    max: 75,
    text: {
      de: '{^animal:dat.pl.def} geht es nicht gut.',
      en: 'The {animal:pl} are not doing well.',
    },
  },
  {
    id: 'very-sick',
    cefr: 'B1',
    when: 'agent',
    stat: 'health',
    max: 40,
    text: {
      de: 'Gestern ging es {animal:dat.pl.def} schon schlecht, heute geht es ihnen noch schlechter.',
      en: 'Yesterday the {animal:pl} were already unwell; today they are even worse.',
    },
  },
  {
    id: 'bored',
    cefr: 'B1',
    when: 'agent',
    stat: 'happiness',
    max: 45,
    text: { de: '{^animal:nom.pl.def} langweilen sich.', en: 'The {animal:pl} are bored.' },
  },
  {
    id: 'stressed',
    cefr: 'B1',
    when: 'agent',
    stat: 'stress',
    min: 55,
    text: {
      de: '{^animal:nom.pl.def} sind nervös, weil es so laut ist.',
      en: 'The {animal:pl} are nervous because it is so loud.',
    },
  },
  {
    id: 'dirty',
    cefr: 'A2',
    when: 'structure',
    min: 41,
    max: 75,
    text: {
      de: 'Das Gehege {animal:gen.pl.def} ist schmutzig.',
      en: 'The enclosure of the {animal:pl} is dirty.',
    },
  },
  {
    id: 'very-dirty',
    cefr: 'B1',
    when: 'structure',
    max: 40,
    text: {
      de: 'Niemand hat das Gehege {animal:gen.pl.def} geputzt. Es ist schmutziger als gestern.',
      en: 'Nobody has cleaned the enclosure of the {animal:pl}. It is dirtier than yesterday.',
    },
  },
  {
    id: 'feed-low',
    cefr: 'A2',
    when: 'resource',
    resource: 'futter',
    max: 60,
    text: { de: 'Wir haben nur noch wenig Futter.', en: 'We only have a little feed left.' },
  },
  {
    id: 'money-low',
    cefr: 'B1',
    when: 'resource',
    resource: 'geld',
    min: 501,
    max: 1500,
    text: { de: 'Die Kasse ist fast leer.', en: 'The till is almost empty.' },
  },
  {
    id: 'money-empty',
    cefr: 'B1',
    when: 'resource',
    resource: 'geld',
    max: 500,
    text: {
      de: 'Wir hatten mehr Ausgaben als Einnahmen. Die Kasse ist leer.',
      en: 'We had more expenses than income. The till is empty.',
    },
  },
  {
    id: 'calm',
    cefr: 'A1',
    when: 'calm',
    text: {
      de: 'Alles ist ruhig. Die Tiere sind zufrieden.',
      en: 'All is quiet. The animals are content.',
    },
  },
];

/** The director's letter: one request a day, with a reward. */
export const goals: ThemePackInput['goals'] = [
  {
    id: 'build-something',
    kind: 'build',
    reward: { geld: 600, zufriedenheit: 2 },
    cefr: 'B1',
    text: {
      de: 'Ich möchte, dass wir heute {target:acc.sg.indef} bauen.',
      en: 'I would like us to build a {target:sg} today.',
    },
  },
  {
    id: 'new-animal',
    kind: 'addAgent',
    reward: { geld: 800 },
    cefr: 'A2',
    text: {
      de: 'Bitte kaufen Sie heute {target:acc.sg.indef} für unseren Zoo.',
      en: 'Please buy a {target:sg} for our zoo today.',
    },
  },
  {
    id: 'feed-species',
    kind: 'feed',
    reward: { geld: 300 },
    cefr: 'B1',
    text: {
      de: 'Sorgen Sie bitte dafür, dass {target:nom.pl.def} heute genug Futter bekommen.',
      en: 'Please make sure that the {target:pl} get enough food today.',
    },
  },
  {
    id: 'clear-orders',
    kind: 'orders',
    count: 3,
    reward: { geld: 400 },
    cefr: 'A2',
    text: {
      de: 'Geben Sie heute dem Team drei klare Anweisungen.',
      en: 'Give the team three clear instructions today.',
    },
  },
  {
    id: 'help-visitors',
    kind: 'questions',
    count: 2,
    reward: { geld: 200, zufriedenheit: 5 },
    cefr: 'B1',
    text: {
      de: 'Helfen Sie heute zwei Besuchern, wenn sie den Weg nicht finden.',
      en: "Help two visitors today when they can't find their way.",
    },
  },
  {
    id: 'better-home',
    kind: 'habitat',
    reward: { geld: 500, zufriedenheit: 3 },
    cefr: 'B1',
    text: {
      de: '{^target:nom.pl.def} fühlen sich nicht wohl. Bitte machen Sie ihr Gehege schöner, damit sie glücklich sind.',
      en: "The {target:pl} don't feel at home. Please make their enclosure nicer so that they are happy.",
    },
  },
  {
    id: 'furnish-two',
    kind: 'furnish',
    count: 2,
    reward: { geld: 300 },
    cefr: 'A2',
    text: {
      de: 'Die Gehege sind zu leer. Stellen Sie heute zwei neue Dinge hinein.',
      en: 'The enclosures are too empty. Put two new things into them today.',
    },
  },
  {
    id: 'study',
    kind: 'academy',
    reward: { geld: 300, wissen: 3 },
    cefr: 'A2',
    text: {
      de: 'Lernen Sie heute in der Akademie. Wissen macht unseren Zoo besser.',
      en: 'Study in the academy today. Knowledge makes our zoo better.',
    },
  },
  {
    id: 'care-three',
    kind: 'care',
    count: 3,
    reward: { geld: 300, zufriedenheit: 2 },
    cefr: 'A2',
    text: {
      de: 'Kümmern Sie sich heute dreimal um die Tiere: Wasser, Medizin oder Putzen.',
      en: 'Look after the animals three times today: water, medicine or cleaning.',
    },
  },
  {
    id: 'upgrade-one',
    kind: 'upgrade',
    reward: { geld: 500 },
    cefr: 'B1',
    text: {
      de: 'Ein Gebäude sollte größer und schöner werden. Bauen Sie heute etwas aus.',
      en: 'A building should become bigger and nicer. Upgrade something today.',
    },
  },
  {
    id: 'new-ground',
    kind: 'paint',
    count: 2,
    reward: { geld: 250 },
    cefr: 'B1',
    text: {
      de: 'Der Boden in den Gehegen ist alt. Legen Sie heute zweimal neuen Boden.',
      en: 'The ground in the enclosures is old. Lay new ground twice today.',
    },
  },
  // The past, the future and comparisons in the director's requests.
  {
    id: 'new-animal-future',
    kind: 'addAgent',
    reward: { geld: 800 },
    cefr: 'A2',
    text: {
      de: 'Nächste Woche werden viele Familien kommen. Kaufen Sie bitte {target:acc.sg.indef}.',
      en: 'Many families will come next week. Please buy a {target:sg}.',
    },
  },
  {
    id: 'build-compare',
    kind: 'build',
    reward: { geld: 600, zufriedenheit: 2 },
    cefr: 'B1',
    text: {
      de: 'Der Zoo in der Stadt ist größer als unser Zoo. Bauen Sie heute {target:acc.sg.indef}!',
      en: 'The zoo in town is bigger than ours. Build a {target:sg} today!',
    },
  },
  {
    id: 'study-perfect',
    kind: 'academy',
    reward: { geld: 300, wissen: 3 },
    cefr: 'A2',
    text: {
      de: 'Haben Sie heute schon in der Akademie gelernt? Gute Pfleger lernen jeden Tag.',
      en: 'Have you studied at the academy today yet? Good keepers learn every day.',
    },
  },
  {
    id: 'care-past',
    kind: 'care',
    count: 3,
    reward: { geld: 300, zufriedenheit: 2 },
    cefr: 'B1',
    text: {
      de: 'Die Tiere hatten gestern zu wenig Pflege. Kümmern Sie sich heute dreimal um sie.',
      en: 'The animals got too little care yesterday. Look after them three times today.',
    },
  },
];

/** Visitors ask the way; answers use two-way prepositions with the dative. */
export const directions: ThemePackInput['directions'] = {
  askResidents: {
    de: 'Entschuldigung, wo sind {animal:nom.pl.def}?',
    en: 'Excuse me, where are the {animal:pl}?',
  },
  askPlace: {
    de: 'Entschuldigung, wo ist {place:nom.sg.def}?',
    en: 'Excuse me, where is the {place:sg}?',
  },
  answerResidents: {
    de: '{^animal:nom.pl.def} sind {where}.',
    en: 'The {animal:pl} are {where}.',
  },
  answerPlace: { de: '{^place:nom.sg.def} ist {where}.', en: 'The {place:sg} is {where}.' },
  refPlace: { de: '{ref:dat.sg.def}', en: 'the {ref:sg}' },
  refResidents: {
    de: '{ref:dat.sg.def} {refAnimal:gen.pl.def}',
    en: 'the {ref:sg} of the {refAnimal:pl}',
  },
  relations: {
    left: { de: 'links neben', en: 'to the left of' },
    right: { de: 'rechts neben', en: 'to the right of' },
    behind: { de: 'hinter', en: 'behind' },
    front: { de: 'vor', en: 'in front of' },
  },
};
