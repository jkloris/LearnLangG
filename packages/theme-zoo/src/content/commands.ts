import type { ThemePackInput } from '@sprachzoo/core';

// Concept ids (defined by @sprachzoo/lang-de).
const CASE = 'grammar.case';
const ADJ = 'grammar.adjective-endings';
const V2 = 'syntax.verb-second';
const SUBCLAUSE = 'syntax.subordinate-clauses';
const MODAL = 'syntax.modal-verbs';
const PREP = 'grammar.prepositions';
const SEP = 'grammar.separable-verbs';
const TWO_WAY = 'grammar.two-way-prepositions';
const PERFECT = 'grammar.perfect';

type Command = NonNullable<ThemePackInput['commands']>[number];

/** A construction order for one site; `w`, `x` are its words (in that order). */
const site = (
  target: string,
  id: string,
  cefr: Command['cefr'],
  de: string,
  en: string,
  [w, x]: string[],
  concepts: string[],
  distractors: string[],
): Command => ({
  id,
  action: 'construct',
  cefr,
  targets: [target],
  text: { de, en },
  slots: { ...(w ? { w: { items: [w] } } : {}), ...(x ? { x: { items: [x] } } : {}) },
  concepts,
  distractors,
});

/**
 * Orders given as German sentences built from word tiles, mostly A2–B1. For
 * each order the game picks one sentence per day, weighted by the learner's
 * level. `{target}` is what the order is about; `mood` slots only apply when
 * the animals really are in that state, `food` slots get something they eat.
 * Distractors are wrong verb forms. Small slips (order, endings) delay the
 * order, wrong words make staff misunderstand it.
 */
export const commands: ThemePackInput['commands'] = [
  // ------------------------------------------------------------ feed
  {
    id: 'feed-imperative',
    action: 'feed',
    cefr: 'A1',
    text: { de: 'Füttere {target:acc.pl.def}!', en: 'Feed the {target:pl}!' },
    distractors: ['Füttern', 'Füttert'],
  },
  {
    // Verb-second: the adverb comes first, so the verb must come before "wir".
    id: 'feed-now',
    action: 'feed',
    cefr: 'A2',
    text: { de: 'Jetzt füttern wir {target:acc.pl.def}.', en: 'Now we feed the {target:pl}.' },
    concepts: [V2],
    distractors: ['füttere', 'füttert'],
  },
  {
    // Dative receiver + accusative thing: "Gib den Affen Bananen!"
    id: 'feed-give',
    action: 'feed',
    cefr: 'A2',
    text: {
      de: 'Gib {target:dat.pl.def} {food:some}!',
      en: 'Give the {target:pl} some {food:some}!',
    },
    slots: { food: { set: 'food' } },
    concepts: [CASE],
    distractors: ['Gibt', 'Geben'],
  },
  {
    id: 'feed-hungry',
    action: 'feed',
    cefr: 'B1',
    text: {
      de: 'Gib den {mood:dat.pl.def@target} {target:dat.pl} {food:some}!',
      en: 'Give the {mood} {target:pl} some {food:some}!',
    },
    slots: { mood: { items: ['hungrig'] }, food: { set: 'food' } },
    concepts: [CASE, ADJ],
    distractors: ['Gibt', 'Geben'],
  },
  {
    id: 'feed-because',
    action: 'feed',
    cefr: 'B1',
    text: {
      de: 'Weil {target:nom.pl.def} {mood} sind, füttern wir sie jetzt.',
      en: 'Because the {target:pl} are {mood}, we are feeding them now.',
    },
    slots: { mood: { items: ['hungrig'] } },
    concepts: [SUBCLAUSE],
    distractors: ['füttert', 'sein'],
  },
  {
    id: 'feed-must',
    action: 'feed',
    cefr: 'B1',
    text: {
      de: 'Wir müssen {target:acc.pl.def} jetzt füttern.',
      en: 'We have to feed the {target:pl} now.',
    },
    concepts: [MODAL],
    distractors: ['muss', 'gefüttert'],
  },

  // ------------------------------------------------------------ build
  {
    id: 'build',
    action: 'build',
    cefr: 'A1',
    text: { de: 'Baue {target:acc.sg.indef}!', en: 'Build one more {target:sg}!' },
    distractors: ['Bauen', 'Baut'],
  },
  {
    id: 'build-new',
    action: 'build',
    cefr: 'A2',
    text: {
      de: 'Bau bitte {target:art.acc.sg.indef} {adj:acc.sg.indef@target} {target:acc.sg}!',
      en: 'Please build a {adj} {target:sg}!',
    },
    slots: { adj: { items: ['neu', 'gross'] } },
    concepts: [ADJ],
    distractors: ['Baut', 'Bauen'],
  },
  {
    id: 'build-so-that',
    action: 'build',
    cefr: 'B1',
    text: {
      de: 'Bau {target:acc.sg.indef}, damit mehr Besucher kommen!',
      en: 'Build a {target:sg} so that more visitors come!',
    },
    concepts: [SUBCLAUSE],
    distractors: ['Baut', 'kommt'],
  },

  // ------------------------------------------------------------ construction sites
  // The workers ("ihr") build on at a site: one order per step.
  {
    id: 'construct',
    action: 'construct',
    cefr: 'A1',
    text: { de: 'Baut {target:acc.sg.def}!', en: 'Build the {target:sg}!' },
    distractors: ['Baue', 'Bauen'],
  },
  {
    id: 'construct-today',
    action: 'construct',
    cefr: 'A2',
    text: {
      de: 'Heute bauen wir {target:acc.sg.def} weiter.',
      en: 'Today we carry on building the {target:sg}.',
    },
    concepts: [V2],
    distractors: ['baut', 'baue'],
  },
  {
    id: 'construct-finish',
    action: 'construct',
    cefr: 'A2',
    text: {
      de: 'Macht {target:acc.sg.def} bald fertig!',
      en: 'Finish the {target:sg} soon!',
    },
    distractors: ['Mache', 'Machen'],
  },
  {
    id: 'construct-must',
    action: 'construct',
    cefr: 'B1',
    text: {
      de: 'Wir müssen {target:acc.sg.def} bis morgen fertig bauen.',
      en: 'We have to finish building the {target:sg} by tomorrow.',
    },
    concepts: [MODAL],
    distractors: ['muss', 'gebaut'],
  },
  {
    id: 'construct-because',
    action: 'construct',
    cefr: 'B1',
    text: {
      de: 'Weil die Besucher warten, bauen wir {target:acc.sg.def} schnell fertig.',
      en: 'Because the visitors are waiting, we finish building the {target:sg} quickly.',
    },
    concepts: [SUBCLAUSE],
    distractors: ['baut', 'wartet'],
  },
  // Long sites also get sentences of their own, with the words that opened them.
  site(
    'polarwelt',
    'polar-floes',
    'A2',
    'Bringt {w:acc.pl} in {target:acc.sg.def}!',
    'Bring ice floes into the {target:sg}!',
    ['eisscholle'],
    [TWO_WAY],
    ['Bring', 'der'],
  ),
  site(
    'polarwelt',
    'polar-snow',
    'A2',
    'In {target:dat.sg.def} liegt viel {w}.',
    'There is a lot of snow in the {target:sg}.',
    ['schnee'],
    [CASE],
    ['liegen', 'den'],
  ),
  site(
    'polarwelt',
    'polar-cold',
    'B1',
    'In {target:dat.sg.def} {w:pres.3pl} die Tiere nicht, denn sie lieben {x:acc.sg.def}.',
    'In the {target:sg} the animals do not freeze, because they love the cold.',
    ['frieren', 'kaelte'],
    [V2],
    ['friert', 'liebt'],
  ),
  site(
    'tropenhaus',
    'tropen-vines',
    'A2',
    'Hängt im {target:dat.sg} {w:acc.pl} an die Decke!',
    'Hang vines from the ceiling in the {target:sg}!',
    ['liane'],
    [TWO_WAY],
    ['Häng', 'der'],
  ),
  site(
    'tropenhaus',
    'tropen-humid',
    'A2',
    'Im {target:dat.sg} muss es {w} und {x} sein.',
    'In the {target:sg} it has to be humid and hot.',
    ['feucht', 'heiss'],
    [MODAL],
    ['müssen', 'ist'],
  ),
  site(
    'tropenhaus',
    'tropen-rain',
    'B1',
    'Im {target:dat.sg} ist es {w}, und es gibt oft {x:acc.sg}.',
    'In the {target:sg} it is warm, and there is often rain.',
    ['warm', 'regen'],
    [V2],
    ['gebt', 'sind'],
  ),
  site(
    'aquarium',
    'aquarium-glass',
    'A2',
    'Für {target:acc.sg.def} brauchen wir viel {w:acc.sg}.',
    'For the {target:sg} we need a lot of glass.',
    ['glas'],
    [PREP],
    ['braucht', 'brauche'],
  ),
  site(
    'aquarium',
    'aquarium-water',
    'A2',
    'Füllt {target:acc.sg.def} mit frischem {w:dat.sg}!',
    'Fill the {target:sg} with fresh water!',
    ['wasser'],
    [CASE],
    ['Fülle', 'Füllen'],
  ),
  site(
    'aquarium',
    'aquarium-corals',
    'B1',
    'Wir haben schon {w:acc.pl} ins {target:acc.sg} gesetzt.',
    'We have already put corals into the {target:sg}.',
    ['koralle'],
    [PERFECT],
    ['hat', 'setzen'],
  ),
  site(
    'aquarium',
    'aquarium-dive',
    'B1',
    'Im {target:dat.sg} können die Fische wie im {w:dat.sg} {x:inf}.',
    'In the {target:sg} the fish can dive like in the sea.',
    ['meer', 'tauchen'],
    [MODAL],
    ['kann', 'taucht'],
  ),
  site(
    'zoobahn',
    'bahn-metal',
    'A2',
    'Die Schienen {target:gen.sg.def} sind aus {w}.',
    'The rails of the {target:sg} are made of metal.',
    ['metall'],
    [CASE],
    ['ist', 'der'],
  ),
  site(
    'zoobahn',
    'bahn-entrance',
    'A2',
    '{^target:nom.sg.def} fährt vom {w:dat.sg} bis zu den Löwen.',
    'The {target:sg} runs from the entrance to the lions.',
    ['eingang'],
    [PREP],
    ['fahren', 'fahrt'],
  ),
  site(
    'zoobahn',
    'bahn-open',
    'B1',
    'Wir müssen {w:acc.sg.def} für {target:acc.sg.def} {x:inf}.',
    'We have to open the gate for the {target:sg}.',
    ['tor', 'oeffnen'],
    [MODAL],
    ['muss', 'geöffnet'],
  ),
  site(
    'zoobahn',
    'bahn-close',
    'B1',
    'Wenn {target:nom.sg.def} vorbei ist, {x:pres.1pl} wir {w:acc.sg.def}.',
    'When the {target:sg} has passed, we close the gate.',
    ['tor', 'schliessen'],
    [SUBCLAUSE],
    ['schließt', 'sind'],
  ),

  // ------------------------------------------------------------ animals
  {
    // n-declension shows here: "einen Löwen".
    id: 'buy-animal',
    action: 'addAgent',
    cefr: 'A2',
    text: { de: 'Kaufe {target:acc.sg.indef}!', en: 'Buy one more {target:sg}!' },
    distractors: ['Kaufen', 'Kauft'],
  },
  {
    id: 'buy-young',
    action: 'addAgent',
    cefr: 'B1',
    text: {
      de: 'Kauf bitte {target:art.acc.sg.indef} {age:acc.sg.indef@target} {target:acc.sg}!',
      en: 'Please buy a {age} {target:sg}!',
    },
    slots: { age: { items: ['jung'] } },
    concepts: [ADJ],
    distractors: ['Kauft', 'Kaufen'],
  },
  {
    id: 'buy-would-like',
    action: 'addAgent',
    cefr: 'B1',
    text: {
      de: 'Wir möchten {target:acc.sg.indef} für das Gehege kaufen.',
      en: 'We would like to buy a {target:sg} for the enclosure.',
    },
    concepts: [MODAL],
    distractors: ['möchte', 'kauft'],
  },

  // ------------------------------------------------------------ supplies
  {
    id: 'order-supplies',
    action: 'buy',
    cefr: 'A2',
    text: { de: 'Bestelle mehr {target}!', en: 'Order more {target:sg}!' },
    distractors: ['Bestellen', 'Bestellt'],
  },
  {
    id: 'order-supplier',
    action: 'buy',
    cefr: 'B1',
    text: {
      de: 'Bestell bitte beim Lieferanten hundert Kilo {target}!',
      en: 'Please order a hundred kilos of {target:sg} from the supplier!',
    },
    concepts: [PREP],
    distractors: ['Bestellt', 'Bestellen'],
  },

  // ------------------------------------------------------------ water
  {
    id: 'water-bring',
    action: 'water',
    cefr: 'A2',
    text: {
      de: 'Bring {target:dat.pl.def} frisches Wasser!',
      en: 'Bring the {target:pl} fresh water!',
    },
    concepts: [CASE],
    distractors: ['Bringt', 'Bringen'],
  },
  {
    id: 'water-refill',
    action: 'water',
    cefr: 'B1',
    text: {
      de: 'Füll bitte den Wassertrog {target:gen.pl.def} auf!',
      en: 'Please refill the water trough of the {target:pl}!',
    },
    concepts: [SEP, CASE],
    distractors: ['Füllt', 'auffüllen'],
  },
  {
    id: 'water-thirsty',
    action: 'water',
    cefr: 'B1',
    text: {
      de: 'Die {mood:nom.pl.def@target} {target:nom.pl} brauchen sofort Wasser.',
      en: 'The {mood} {target:pl} need water right away.',
    },
    slots: { mood: { items: ['durstig'] } },
    concepts: [ADJ],
    distractors: ['braucht', 'brauchst'],
  },

  // ------------------------------------------------------------ clean
  {
    id: 'clean-tidy',
    action: 'clean',
    cefr: 'A2',
    text: {
      de: 'Räum das Gehege {target:gen.pl.def} auf!',
      en: 'Tidy up the enclosure of the {target:pl}!',
    },
    concepts: [SEP, CASE],
    distractors: ['Räumt', 'aufräumen'],
  },
  {
    id: 'clean-must',
    action: 'clean',
    cefr: 'B1',
    text: {
      de: 'Wir müssen das Gehege {target:gen.pl.def} heute putzen.',
      en: 'We have to clean the enclosure of the {target:pl} today.',
    },
    concepts: [MODAL],
    distractors: ['muss', 'geputzt'],
  },
  {
    id: 'clean-before',
    action: 'clean',
    cefr: 'B1',
    text: {
      de: 'Putz das Gehege {target:gen.pl.def}, bevor die Besucher kommen!',
      en: 'Clean the enclosure of the {target:pl} before the visitors come!',
    },
    concepts: [SUBCLAUSE],
    distractors: ['Putzt', 'kommt'],
  },

  // ------------------------------------------------------------ vet
  {
    id: 'vet-call',
    action: 'vet',
    cefr: 'A2',
    text: {
      de: 'Ruf bitte den Tierarzt für {target:acc.pl.def}!',
      en: 'Please call the vet for the {target:pl}!',
    },
    concepts: [PREP],
    distractors: ['Ruft', 'Rufen'],
  },
  {
    id: 'vet-examine',
    action: 'vet',
    cefr: 'B1',
    text: {
      de: 'Der Tierarzt soll {target:acc.pl.def} heute untersuchen.',
      en: 'The vet should examine the {target:pl} today.',
    },
    concepts: [MODAL],
    distractors: ['sollen', 'untersucht'],
  },

  // ------------------------------------------------------------ enrich
  {
    id: 'enrich-toys',
    action: 'enrich',
    cefr: 'A2',
    text: {
      de: 'Gib {target:dat.pl.def} neues Spielzeug!',
      en: 'Give the {target:pl} new toys!',
    },
    concepts: [CASE],
    distractors: ['Gibt', 'Geben'],
  },
  {
    id: 'enrich-bored',
    action: 'enrich',
    cefr: 'B1',
    text: {
      de: 'Die {mood:nom.pl.def@target} {target:nom.pl} brauchen neues Spielzeug.',
      en: 'The {mood} {target:pl} need new toys.',
    },
    slots: { mood: { items: ['gelangweilt', 'traurig'] } },
    concepts: [ADJ],
    distractors: ['braucht', 'brauchst'],
  },

  // ------------------------------------------------------------ calm
  {
    id: 'calm-rest',
    action: 'calm',
    cefr: 'A2',
    text: {
      de: 'Lass {target:acc.pl.def} heute in Ruhe!',
      en: 'Leave the {target:pl} in peace today!',
    },
    distractors: ['Lasst', 'Lassen'],
  },
  {
    id: 'calm-close',
    action: 'calm',
    cefr: 'B1',
    text: {
      de: 'Schließ das Gehege, damit sich {target:nom.pl.def} beruhigen!',
      en: 'Close the enclosure so that the {target:pl} calm down!',
    },
    concepts: [SUBCLAUSE],
    distractors: ['Schließt', 'beruhigt'],
  },

  // ------------------------------------------------------------ routines (work plans)
  // Offered after a few error-free orders of the same kind: from then on the
  // keepers do the job every morning.
  {
    id: 'routine-feed',
    action: 'feedRoutine',
    cefr: 'B1',
    text: {
      de: 'Ab jetzt füttern die Tierpfleger {target:acc.pl.def} jeden Morgen.',
      en: 'From now on the keepers feed the {target:pl} every morning.',
    },
    concepts: [V2],
    distractors: ['füttert', 'jede'],
  },
  {
    id: 'routine-feed-should',
    action: 'feedRoutine',
    cefr: 'B1',
    text: {
      de: 'Die Tierpfleger sollen {target:acc.pl.def} jeden Tag füttern.',
      en: 'The keepers should feed the {target:pl} every day.',
    },
    concepts: [MODAL],
    distractors: ['soll', 'gefüttert'],
  },
  {
    id: 'routine-water',
    action: 'waterRoutine',
    cefr: 'B1',
    text: {
      de: 'Jeden Morgen bringen die Tierpfleger {target:dat.pl.def} frisches Wasser.',
      en: 'Every morning the keepers bring the {target:pl} fresh water.',
    },
    concepts: [V2, CASE],
    distractors: ['bringt', 'frische'],
  },
  {
    id: 'routine-clean',
    action: 'cleanRoutine',
    cefr: 'B1',
    text: {
      de: 'Ab jetzt räumen die Tierpfleger das Gehege {target:gen.pl.def} jeden Tag auf.',
      en: 'From now on the keepers tidy up the enclosure of the {target:pl} every day.',
    },
    concepts: [SEP, V2],
    distractors: ['räumt', 'aufräumen'],
  },
  {
    id: 'routine-clean-must',
    action: 'cleanRoutine',
    cefr: 'B1',
    text: {
      de: 'Das Gehege {target:gen.pl.def} muss jeden Morgen geputzt werden.',
      en: 'The enclosure of the {target:pl} must be cleaned every morning.',
    },
    concepts: [MODAL],
    distractors: ['müssen', 'putzen'],
  },

  // ------------------------------------------------------------ staff
  {
    id: 'hire-need',
    action: 'hire',
    cefr: 'A2',
    text: { de: 'Wir brauchen {target:acc.sg.indef}.', en: 'We need a {target:sg}.' },
    distractors: ['braucht', 'brauche'],
  },
  {
    id: 'hire-keeper',
    action: 'hire',
    cefr: 'B1',
    text: { de: 'Stell bitte {target:acc.sg.indef} ein!', en: 'Please hire a {target:sg}!' },
    concepts: [SEP],
    distractors: ['Stellt', 'einstellen'],
  },
  {
    id: 'hire-because',
    action: 'hire',
    cefr: 'B1',
    text: {
      de: 'Wir stellen {target:acc.sg.indef} ein, weil wir zu viel Arbeit haben.',
      en: 'We are hiring a {target:sg} because we have too much work.',
    },
    concepts: [SEP, SUBCLAUSE],
    distractors: ['stellt', 'hat'],
  },

  // ------------------------------------------------------------ upgrades (from 2 stars)
  {
    id: 'upgrade',
    action: 'upgrade',
    cefr: 'A2',
    minStars: 2,
    text: { de: 'Baut {target:acc.sg.def} aus!', en: 'Expand the {target:sg}!' },
    concepts: [SEP],
    distractors: ['Baue', 'ausbaut'],
  },
  {
    id: 'upgrade-bigger',
    action: 'upgrade',
    cefr: 'A2',
    minStars: 2,
    text: {
      de: 'Macht {target:acc.sg.def} größer und schöner!',
      en: 'Make the {target:sg} bigger and nicer!',
    },
    distractors: ['Mach', 'großer'],
  },
  {
    id: 'upgrade-because',
    action: 'upgrade',
    cefr: 'B1',
    minStars: 2,
    text: {
      de: 'Wir bauen {target:acc.sg.def} aus, weil so viele Besucher kommen.',
      en: 'We are expanding the {target:sg} because so many visitors are coming.',
    },
    concepts: [SEP, SUBCLAUSE],
    distractors: ['baut', 'kommt'],
  },
  {
    id: 'upgrade-should',
    action: 'upgrade',
    cefr: 'B1',
    minStars: 2,
    text: {
      de: '{^target:nom.sg.def} soll nächste Woche größer werden.',
      en: 'The {target:sg} is to get bigger next week.',
    },
    concepts: [MODAL],
    distractors: ['sollen', 'wird'],
  },

  // ------------------------------------------------------------ feeding shows (from 3 stars)
  // The keepers feed animals in front of the visitors: more visitors today.
  {
    id: 'show',
    action: 'show',
    cefr: 'A2',
    minStars: 3,
    text: {
      de: 'Zeigt den Besuchern die Fütterung {target:gen.pl.def}!',
      en: 'Show the visitors how the {target:pl} are fed!',
    },
    concepts: [CASE],
    distractors: ['Zeig', 'Besucher'],
  },
  {
    id: 'show-three',
    action: 'show',
    cefr: 'A2',
    minStars: 3,
    text: {
      de: 'Um drei Uhr füttern wir {target:acc.pl.def} vor den Besuchern.',
      en: 'At three o’clock we feed the {target:pl} in front of the visitors.',
    },
    concepts: [V2, PREP],
    distractors: ['füttert', 'dem'],
  },
  {
    id: 'show-explain',
    action: 'show',
    cefr: 'B1',
    minStars: 3,
    text: {
      de: 'Die Tierpfleger erklären den Besuchern, was {target:nom.pl.def} gern fressen.',
      en: 'The keepers explain to the visitors what the {target:pl} like to eat.',
    },
    concepts: [SUBCLAUSE],
    distractors: ['erklärt', 'frisst'],
  },
  {
    id: 'show-afternoon',
    action: 'show',
    cefr: 'B1',
    minStars: 3,
    text: {
      de: 'Heute Nachmittag soll es eine Show bei {target:dat.pl.def} geben.',
      en: 'This afternoon there is to be a show at the {target:pl}.',
    },
    concepts: [MODAL, PREP],
    distractors: ['gibt', 'sollen'],
  },

  // ------------------------------------------------------------ moving animals
  // Offered when a bigger empty home of the right kind is ready.
  {
    id: 'relocate',
    action: 'relocate',
    cefr: 'A2',
    text: {
      de: 'Bringt {target:acc.pl.def} ins neue Gehege!',
      en: 'Take the {target:pl} to the new enclosure!',
    },
    concepts: [PREP],
    distractors: ['Bring', 'im'],
  },
  {
    id: 'relocate-space',
    action: 'relocate',
    cefr: 'B1',
    text: {
      de: '{^target:nom.pl.def} brauchen mehr Platz, deshalb ziehen sie heute um.',
      en: 'The {target:pl} need more space, so they are moving today.',
    },
    concepts: [SEP, V2],
    distractors: ['braucht', 'umziehen'],
  },
  {
    id: 'relocate-because',
    action: 'relocate',
    cefr: 'B1',
    text: {
      de: 'Weil das alte Gehege zu klein ist, bringen wir {target:acc.pl.def} ins größere.',
      en: 'Because the old enclosure is too small, we take the {target:pl} to the bigger one.',
    },
    concepts: [SUBCLAUSE],
    distractors: ['sind', 'bringt'],
  },
];
