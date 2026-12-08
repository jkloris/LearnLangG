import type { ThemePackInput } from '@sprachzoo/core';
import { adjective, noun, phrase, verb, type ItemInput } from './helpers.js';

// Concept ids used for tags (defined by @sprachzoo/lang-de).
const QUESTIONS = 'syntax.questions';
const NEGATION = 'syntax.negation';
const VERB_SECOND = 'syntax.verb-second';

export const animals: ItemInput[] = [
  noun('loewe', 'Löwe', 'm', 'Löwen', { sg: 'lion', pl: 'lions' }, 'animals', { weak: true }),
  noun('elefant', 'Elefant', 'm', 'Elefanten', { sg: 'elephant', pl: 'elephants' }, 'animals', {
    weak: true,
  }),
  noun('pinguin', 'Pinguin', 'm', 'Pinguine', { sg: 'penguin', pl: 'penguins' }, 'animals', {
    cefr: 'A2',
    genSg: 'Pinguins',
  }),
  noun('affe', 'Affe', 'm', 'Affen', { sg: 'monkey', pl: 'monkeys' }, 'animals', {
    weak: true,
    also: ['the ape'],
  }),
  noun('giraffe', 'Giraffe', 'f', 'Giraffen', { sg: 'giraffe', pl: 'giraffes' }, 'animals'),
  noun('zebra', 'Zebra', 'n', 'Zebras', { sg: 'zebra', pl: 'zebras' }, 'animals', {
    genSg: 'Zebras',
  }),
  noun('tiger', 'Tiger', 'm', 'Tiger', { sg: 'tiger', pl: 'tigers' }, 'animals', {
    genSg: 'Tigers',
  }),
  noun('baer', 'Bär', 'm', 'Bären', { sg: 'bear', pl: 'bears' }, 'animals', { weak: true }),
  noun('krokodil', 'Krokodil', 'n', 'Krokodile', { sg: 'crocodile', pl: 'crocodiles' }, 'animals', {
    cefr: 'A2',
    genSg: 'Krokodils',
  }),
  noun('papagei', 'Papagei', 'm', 'Papageien', { sg: 'parrot', pl: 'parrots' }, 'animals', {
    cefr: 'A2',
    genSg: 'Papageis',
  }),
  noun('nashorn', 'Nashorn', 'n', 'Nashörner', { sg: 'rhino', pl: 'rhinos' }, 'animals', {
    cefr: 'A2',
    genSg: 'Nashorns',
    also: ['the rhinoceros'],
  }),
];

export const food: ItemInput[] = [
  noun('fleisch', 'Fleisch', 'n', null, { sg: 'meat' }, 'food'),
  noun('fisch', 'Fisch', 'm', 'Fische', { sg: 'fish', pl: 'fish' }, 'food'),
  noun('obst', 'Obst', 'n', null, { sg: 'fruit' }, 'food'),
  noun('gemuese', 'Gemüse', 'n', null, { sg: 'vegetables' }, 'food', {
    also: ['the vegetable'],
  }),
  noun('banane', 'Banane', 'f', 'Bananen', { sg: 'banana', pl: 'bananas' }, 'food'),
  noun('apfel', 'Apfel', 'm', 'Äpfel', { sg: 'apple', pl: 'apples' }, 'food'),
  noun('heu', 'Heu', 'n', null, { sg: 'hay' }, 'food', { cefr: 'A2' }),
  noun('gras', 'Gras', 'n', 'Gräser', { sg: 'grass', pl: 'grasses' }, 'food', {
    cefr: 'A2',
    mass: true,
  }),
  noun('wasser', 'Wasser', 'n', null, { sg: 'water' }, 'food'),
  noun('brot', 'Brot', 'n', 'Brote', { sg: 'bread', pl: 'loaves' }, 'food', { mass: true }),
  noun('karotte', 'Karotte', 'f', 'Karotten', { sg: 'carrot', pl: 'carrots' }, 'food', {
    cefr: 'A2',
  }),
  noun('blatt', 'Blatt', 'n', 'Blätter', { sg: 'leaf', pl: 'leaves' }, 'food', { cefr: 'A2' }),
  noun('weizen', 'Weizen', 'm', null, { sg: 'wheat' }, 'food', { cefr: 'B1' }),
  noun('futter', 'Futter', 'n', null, { sg: 'feed' }, 'food', {
    cefr: 'A2',
    also: ['the animal feed', 'the animal food'],
  }),
];

export const weather: ItemInput[] = [
  noun('sonne', 'Sonne', 'f', 'Sonnen', { sg: 'sun', pl: 'suns' }, 'weather'),
  noun('regen', 'Regen', 'm', null, { sg: 'rain' }, 'weather'),
  noun('schnee', 'Schnee', 'm', null, { sg: 'snow' }, 'weather'),
  noun('eis', 'Eis', 'n', null, { sg: 'ice' }, 'weather'),
  noun('wetter', 'Wetter', 'n', null, { sg: 'weather' }, 'weather'),
  noun('hitze', 'Hitze', 'f', null, { sg: 'heat' }, 'weather', { cefr: 'A2' }),
  noun('kaelte', 'Kälte', 'f', null, { sg: 'cold' }, 'weather', { cefr: 'A2' }),
  noun('wolke', 'Wolke', 'f', 'Wolken', { sg: 'cloud', pl: 'clouds' }, 'weather'),
  noun('baum', 'Baum', 'm', 'Bäume', { sg: 'tree', pl: 'trees' }, 'weather'),
  noun('teich', 'Teich', 'm', 'Teiche', { sg: 'pond', pl: 'ponds' }, 'weather', { cefr: 'A2' }),
  noun('sand', 'Sand', 'm', null, { sg: 'sand' }, 'weather', { cefr: 'A2' }),
  noun('felsen', 'Felsen', 'm', 'Felsen', { sg: 'rock', pl: 'rocks' }, 'weather', { cefr: 'B1' }),
  // Habitat: ground and furnishings.
  noun('erde', 'Erde', 'f', null, { sg: 'soil' }, 'weather', {
    cefr: 'A2',
    also: ['the earth', 'the dirt'],
  }),
  noun('busch', 'Busch', 'm', 'Büsche', { sg: 'bush', pl: 'bushes' }, 'weather', {
    cefr: 'A2',
    also: ['the shrub'],
  }),
  noun('hoehle', 'Höhle', 'f', 'Höhlen', { sg: 'cave', pl: 'caves' }, 'weather', { cefr: 'A2' }),
  noun(
    'klettergeruest',
    'Klettergerüst',
    'n',
    'Klettergerüste',
    { sg: 'climbing frame', pl: 'climbing frames' },
    'weather',
    { cefr: 'B1', genSg: 'Klettergerüsts', also: ['the jungle gym'] },
  ),
  noun(
    'unterstand',
    'Unterstand',
    'm',
    'Unterstände',
    { sg: 'shelter', pl: 'shelters' },
    'weather',
    { cefr: 'B1' },
  ),
  adjective('kalt', 'kalt', 'cold', 'weather'),
  adjective('warm', 'warm', 'warm', 'weather'),
  adjective('sonnig', 'sonnig', 'sunny', 'weather'),
];

export const emotions: ItemInput[] = [
  adjective('hungrig', 'hungrig', 'hungry', 'emotions', { cefr: 'A2' }),
  adjective('durstig', 'durstig', 'thirsty', 'emotions', { cefr: 'A2' }),
  adjective('muede', 'müde', 'tired', 'emotions'),
  adjective('gluecklich', 'glücklich', 'happy', 'emotions', { also: ['glad'] }),
  adjective('traurig', 'traurig', 'sad', 'emotions'),
  adjective('wuetend', 'wütend', 'angry', 'emotions', { cefr: 'A2', also: ['furious'] }),
  adjective('gelangweilt', 'gelangweilt', 'bored', 'emotions', { cefr: 'A2' }),
  adjective('krank', 'krank', 'sick', 'emotions', { also: ['ill'] }),
  adjective('zufrieden', 'zufrieden', 'content', 'emotions', {
    cefr: 'A2',
    also: ['satisfied'],
  }),
  adjective('nervoes', 'nervös', 'nervous', 'emotions', { cefr: 'A2' }),
  adjective('aengstlich', 'ängstlich', 'scared', 'emotions', {
    cefr: 'B1',
    also: ['afraid', 'anxious', 'fearful'],
  }),
  adjective('froehlich', 'fröhlich', 'cheerful', 'emotions', { cefr: 'A2', also: ['merry'] }),
  adjective('gesund', 'gesund', 'healthy', 'emotions'),
  adjective('aufgeregt', 'aufgeregt', 'excited', 'emotions', { cefr: 'A2' }),
];

export const building: ItemInput[] = [
  noun('gehege', 'Gehege', 'n', 'Gehege', { sg: 'enclosure', pl: 'enclosures' }, 'building', {
    cefr: 'B1',
  }),
  noun(
    'futterstand',
    'Futterstand',
    'm',
    'Futterstände',
    { sg: 'feeding station', pl: 'feeding stations' },
    'building',
    { cefr: 'B1' },
  ),
  noun('kiosk', 'Kiosk', 'm', 'Kioske', { sg: 'kiosk', pl: 'kiosks' }, 'building', {
    cefr: 'A2',
  }),
  noun('weg', 'Weg', 'm', 'Wege', { sg: 'path', pl: 'paths' }, 'building', { also: ['the way'] }),
  noun('zaun', 'Zaun', 'm', 'Zäune', { sg: 'fence', pl: 'fences' }, 'building', { cefr: 'A2' }),
  noun('holz', 'Holz', 'n', null, { sg: 'wood' }, 'building'),
  noun('stein', 'Stein', 'm', 'Steine', { sg: 'stone', pl: 'stones' }, 'building'),
  noun('glas', 'Glas', 'n', null, { sg: 'glass' }, 'building'),
  noun('metall', 'Metall', 'n', 'Metalle', { sg: 'metal', pl: 'metals' }, 'building', {
    cefr: 'A2',
  }),
  noun('mauer', 'Mauer', 'f', 'Mauern', { sg: 'wall', pl: 'walls' }, 'building', { cefr: 'A2' }),
  noun('tor', 'Tor', 'n', 'Tore', { sg: 'gate', pl: 'gates' }, 'building'),
  noun('dach', 'Dach', 'n', 'Dächer', { sg: 'roof', pl: 'roofs' }, 'building'),
  noun('geld', 'Geld', 'n', null, { sg: 'money' }, 'building'),
  noun('zufriedenheit', 'Zufriedenheit', 'f', null, { sg: 'satisfaction' }, 'building', {
    cefr: 'B1',
  }),
  noun(
    'tierpfleger',
    'Tierpfleger',
    'm',
    'Tierpfleger',
    { sg: 'zookeeper', pl: 'zookeepers' },
    'building',
    { cefr: 'A2', also: ['the keeper', 'the animal keeper'] },
  ),
];

building.push(
  noun('eingang', 'Eingang', 'm', 'Eingänge', { sg: 'entrance', pl: 'entrances' }, 'building', {
    cefr: 'A2',
  }),
  noun('tierarzt', 'Tierarzt', 'm', 'Tierärzte', { sg: 'vet', pl: 'vets' }, 'building', {
    cefr: 'A2',
    also: ['the veterinarian'],
  }),
  noun('spielzeug', 'Spielzeug', 'n', null, { sg: 'toy' }, 'building', {
    cefr: 'A2',
    also: ['the toys'],
  }),
);

/** Paths, shops, attractions and amenities for visitors. */
export const facilities: ItemInput[] = [
  noun(
    'pflasterweg',
    'Pflasterweg',
    'm',
    'Pflasterwege',
    { sg: 'paved path', pl: 'paved paths' },
    'building',
    { cefr: 'B1', also: ['the cobbled path'] },
  ),
  noun(
    'holzsteg',
    'Holzsteg',
    'm',
    'Holzstege',
    { sg: 'boardwalk', pl: 'boardwalks' },
    'building',
    {
      cefr: 'B1',
      also: ['the wooden walkway'],
    },
  ),
  noun('cafe', 'Café', 'n', 'Cafés', { sg: 'café', pl: 'cafés' }, 'building', {
    genSg: 'Cafés',
    also: ['the cafe', 'the coffee shop'],
  }),
  noun(
    'eisstand',
    'Eisstand',
    'm',
    'Eisstände',
    { sg: 'ice-cream stand', pl: 'ice-cream stands' },
    'building',
    { cefr: 'A2', also: ['the ice cream stand'] },
  ),
  noun(
    'souvenirladen',
    'Souvenirladen',
    'm',
    'Souvenirläden',
    { sg: 'souvenir shop', pl: 'souvenir shops' },
    'building',
    { cefr: 'A2', genSg: 'Souvenirladens', also: ['the gift shop'] },
  ),
  noun(
    'spielplatz',
    'Spielplatz',
    'm',
    'Spielplätze',
    { sg: 'playground', pl: 'playgrounds' },
    'building',
    { cefr: 'A2' },
  ),
  noun(
    'streichelzoo',
    'Streichelzoo',
    'm',
    'Streichelzoos',
    { sg: 'petting zoo', pl: 'petting zoos' },
    'building',
    { cefr: 'B1', genSg: 'Streichelzoos' },
  ),
  noun('buehne', 'Bühne', 'f', 'Bühnen', { sg: 'stage', pl: 'stages' }, 'building', {
    cefr: 'A2',
  }),
  noun('zoobahn', 'Zoobahn', 'f', 'Zoobahnen', { sg: 'zoo train', pl: 'zoo trains' }, 'building', {
    cefr: 'B1',
  }),
  noun('bank', 'Bank', 'f', 'Bänke', { sg: 'bench', pl: 'benches' }, 'building'),
  noun('toilette', 'Toilette', 'f', 'Toiletten', { sg: 'toilet', pl: 'toilets' }, 'building', {
    also: ['the restroom', 'the bathroom'],
  }),
  noun(
    'wegweiser',
    'Wegweiser',
    'm',
    'Wegweiser',
    { sg: 'signpost', pl: 'signposts' },
    'building',
    { cefr: 'B1', genSg: 'Wegweisers', also: ['the sign'] },
  ),
];

/** Verbs for giving orders and talking about the animals. */
export const care: ItemInput[] = [
  verb('fuettern', 'füttern', { inf: 'feed', s: 'feeds', past: 'fed' }, 'care'),
  verb('geben', 'geben', { inf: 'give', s: 'gives', past: 'given' }, 'care', {
    forms: { 'pres.2sg': 'gibst', 'pres.3sg': 'gibt', 'imp.sg': 'gib', part: 'gegeben' },
    governs: 'dat+acc',
  }),
  verb('bringen', 'bringen', { inf: 'bring', s: 'brings', past: 'brought' }, 'care', {
    forms: { part: 'gebracht' },
    governs: 'dat+acc',
  }),
  verb('bauen', 'bauen', { inf: 'build', s: 'builds', past: 'built' }, 'care'),
  verb('kaufen', 'kaufen', { inf: 'buy', s: 'buys', past: 'bought' }, 'care'),
  verb('bestellen', 'bestellen', { inf: 'order', s: 'orders', past: 'ordered' }, 'care', {
    cefr: 'A2',
  }),
  verb('putzen', 'putzen', { inf: 'clean', s: 'cleans', past: 'cleaned' }, 'care', {
    cefr: 'A2',
  }),
  verb('aufraeumen', 'aufräumen', { inf: 'tidy up', s: 'tidies up', past: 'tidied up' }, 'care', {
    cefr: 'A2',
    prefix: 'auf',
    also: ['to clean up'],
  }),
  verb('reparieren', 'reparieren', { inf: 'repair', s: 'repairs', past: 'repaired' }, 'care', {
    cefr: 'A2',
    also: ['to fix'],
  }),
  verb('oeffnen', 'öffnen', { inf: 'open', s: 'opens', past: 'opened' }, 'care', { cefr: 'A2' }),
  verb('schliessen', 'schließen', { inf: 'close', s: 'closes', past: 'closed' }, 'care', {
    cefr: 'A2',
    forms: { 'pres.2sg': 'schließt', part: 'geschlossen' },
    also: ['to shut'],
  }),
  verb('fressen', 'fressen', { inf: 'eat', s: 'eats', past: 'eaten' }, 'care', {
    cefr: 'A2',
    forms: { 'pres.2sg': 'frisst', 'pres.3sg': 'frisst', 'imp.sg': 'friss', part: 'gefressen' },
    also: ['to eat (of animals)'],
  }),
  verb('trinken', 'trinken', { inf: 'drink', s: 'drinks', past: 'drunk' }, 'care', {
    forms: { part: 'getrunken' },
  }),
  verb('schlafen', 'schlafen', { inf: 'sleep', s: 'sleeps', past: 'slept' }, 'care', {
    forms: { 'pres.2sg': 'schläfst', 'pres.3sg': 'schläft', part: 'geschlafen' },
  }),
  verb('spielen', 'spielen', { inf: 'play', s: 'plays', past: 'played' }, 'care', {
    governs: 'mit+dat',
  }),
  verb('untersuchen', 'untersuchen', { inf: 'examine', s: 'examines', past: 'examined' }, 'care', {
    cefr: 'B1',
    forms: { part: 'untersucht' },
    also: ['to check'],
  }),
  verb('auffuellen', 'auffüllen', { inf: 'refill', s: 'refills', past: 'refilled' }, 'care', {
    cefr: 'B1',
    prefix: 'auf',
    also: ['to top up', 'to fill up'],
  }),
  verb('einstellen', 'einstellen', { inf: 'hire', s: 'hires', past: 'hired' }, 'care', {
    cefr: 'B1',
    prefix: 'ein',
    also: ['to employ'],
  }),
  verb('helfen', 'helfen', { inf: 'help', s: 'helps', past: 'helped' }, 'care', {
    forms: { 'pres.2sg': 'hilfst', 'pres.3sg': 'hilft', 'imp.sg': 'hilf', part: 'geholfen' },
    governs: 'dat',
  }),
  verb('warten', 'warten', { inf: 'wait', s: 'waits', past: 'waited' }, 'care', {
    governs: 'auf+acc',
    also: ['to wait for'],
  }),
  verb('laufen', 'laufen', { inf: 'run', s: 'runs', past: 'run' }, 'care', {
    forms: { 'pres.2sg': 'läufst', 'pres.3sg': 'läuft', part: 'gelaufen' },
    sein: true,
    also: ['to walk'],
  }),
  verb('klettern', 'klettern', { inf: 'climb', s: 'climbs', past: 'climbed' }, 'care', {
    cefr: 'A2',
    sein: true,
  }),
  verb('muessen', 'müssen', { inf: 'have to', s: 'has to', past: 'had to' }, 'care', {
    cefr: 'A2',
    concepts: ['syntax.modal-verbs'],
    forms: {
      'pres.1sg': 'muss',
      'pres.2sg': 'musst',
      'pres.3sg': 'muss',
      'pres.1pl': 'müssen',
      'pres.2pl': 'müsst',
      'pres.3pl': 'müssen',
      part: 'gemusst',
    },
    also: ['must'],
  }),
  verb('koennen', 'können', { inf: 'be able to', s: 'can', past: 'been able to' }, 'care', {
    cefr: 'A2',
    concepts: ['syntax.modal-verbs'],
    forms: {
      'pres.1sg': 'kann',
      'pres.2sg': 'kannst',
      'pres.3sg': 'kann',
      'pres.1pl': 'können',
      'pres.2pl': 'könnt',
      'pres.3pl': 'können',
      part: 'gekonnt',
    },
    also: ['can'],
  }),
];

/** Adjectives for describing animals, food and buildings (with endings in drills). */
export const traits: ItemInput[] = [
  adjective('neu', 'neu', 'new', 'traits'),
  adjective('alt', 'alt', 'old', 'traits'),
  adjective('jung', 'jung', 'young', 'traits'),
  adjective('gross', 'groß', 'big', 'traits', { also: ['large', 'tall'] }),
  adjective('klein', 'klein', 'small', 'traits', { also: ['little'] }),
  adjective('frisch', 'frisch', 'fresh', 'traits'),
  adjective('lecker', 'lecker', 'tasty', 'traits', { cefr: 'A2', also: ['delicious'] }),
  adjective('sauber', 'sauber', 'clean', 'traits', { cefr: 'A2' }),
  adjective('schmutzig', 'schmutzig', 'dirty', 'traits', { cefr: 'A2' }),
  adjective('laut', 'laut', 'loud', 'traits', { also: ['noisy'] }),
  adjective('ruhig', 'ruhig', 'calm', 'traits', { cefr: 'A2', also: ['quiet'] }),
  adjective('gefaehrlich', 'gefährlich', 'dangerous', 'traits', { cefr: 'A2' }),
  adjective('teuer', 'teuer', 'expensive', 'traits', { cefr: 'A2' }),
  adjective('schoen', 'schön', 'beautiful', 'traits', { also: ['nice', 'pretty'] }),
];

export const visitors: ItemInput[] = [
  noun('besucher', 'Besucher', 'm', 'Besucher', { sg: 'visitor', pl: 'visitors' }, 'visitors'),
  phrase('p-ausgang', 'Wo ist der Ausgang?', 'Where is the exit?', 'visitors', {
    concepts: [QUESTIONS],
  }),
  phrase('p-preis', 'Wie viel kostet das?', 'How much does that cost?', 'visitors', {
    concepts: [QUESTIONS],
    also: ['How much is that?'],
  }),
  phrase('p-toll', 'Das ist toll!', "That's great!", 'visitors', { also: ['That is great!'] }),
  phrase('p-hunger', 'Ich habe Hunger.', "I'm hungry.", 'visitors', { also: ['I am hungry.'] }),
  phrase('p-durst', 'Ich habe Durst.', "I'm thirsty.", 'visitors', { also: ['I am thirsty.'] }),
  phrase('p-toiletten', 'Wo sind die Toiletten?', 'Where are the toilets?', 'visitors', {
    concepts: [QUESTIONS],
    also: ['Where are the restrooms?'],
  }),
  phrase('p-suess', 'Die Tiere sind süß.', 'The animals are cute.', 'visitors'),
  phrase('p-teuer', 'Das ist zu teuer!', "That's too expensive!", 'visitors', {
    also: ['That is too expensive!'],
  }),
  phrase('p-schmutzig', 'Hier ist es schmutzig.', "It's dirty here.", 'visitors', {
    cefr: 'A2',
    concepts: [VERB_SECOND],
    also: ['It is dirty here.'],
  }),
  phrase('p-fuetterung', 'Wann ist die Fütterung?', 'When is feeding time?', 'visitors', {
    cefr: 'A2',
    concepts: [QUESTIONS],
  }),
  phrase('p-loewen', 'Ich kann die Löwen nicht sehen.', "I can't see the lions.", 'visitors', {
    cefr: 'A2',
    concepts: [NEGATION],
    also: ['I cannot see the lions.'],
  }),
  phrase('p-langweilig', 'Mir ist langweilig.', "I'm bored.", 'visitors', {
    cefr: 'A2',
    also: ['I am bored.'],
  }),
  phrase('p-wiederkommen', 'Wir kommen wieder!', "We'll come back!", 'visitors', {
    also: ['We will come back!'],
  }),
];

/** Running the zoo: research, looks (skins), money matters and new life. */
export const zooLife: ItemInput[] = [
  noun('wissen', 'Wissen', 'n', null, { sg: 'knowledge' }, 'building', {
    cefr: 'A2',
    genSg: 'Wissens',
  }),
  noun(
    'forschung',
    'Forschung',
    'f',
    'Forschungen',
    { sg: 'research', pl: 'research' },
    'building',
    {
      cefr: 'B1',
    },
  ),
  noun(
    'spendenbox',
    'Spendenbox',
    'f',
    'Spendenboxen',
    { sg: 'donation box', pl: 'donation boxes' },
    'building',
    { cefr: 'B1' },
  ),
  noun('hecke', 'Hecke', 'f', 'Hecken', { sg: 'hedge', pl: 'hedges' }, 'building', { cefr: 'A2' }),
  noun(
    'steinmauer',
    'Steinmauer',
    'f',
    'Steinmauern',
    { sg: 'stone wall', pl: 'stone walls' },
    'building',
    { cefr: 'A2' },
  ),
  noun(
    'bambuszaun',
    'Bambuszaun',
    'm',
    'Bambuszäune',
    { sg: 'bamboo fence', pl: 'bamboo fences' },
    'building',
    { cefr: 'B1' },
  ),
  noun(
    'strohdach',
    'Strohdach',
    'n',
    'Strohdächer',
    { sg: 'thatched roof', pl: 'thatched roofs' },
    'building',
    { cefr: 'B1', genSg: 'Strohdachs', also: ['the straw roof'] },
  ),
  noun(
    'ziegeldach',
    'Ziegeldach',
    'n',
    'Ziegeldächer',
    { sg: 'tiled roof', pl: 'tiled roofs' },
    'building',
    { cefr: 'B1', genSg: 'Ziegeldachs', also: ['the tile roof'] },
  ),
  noun('nachwuchs', 'Nachwuchs', 'm', null, { sg: 'offspring' }, 'building', {
    cefr: 'B1',
    genSg: 'Nachwuchses',
    also: ['the young', 'the babies'],
  }),
  noun(
    'patenschaft',
    'Patenschaft',
    'f',
    'Patenschaften',
    { sg: 'sponsorship', pl: 'sponsorships' },
    'building',
    { cefr: 'B1' },
  ),
  noun('preis', 'Preis', 'm', 'Preise', { sg: 'price', pl: 'prices' }, 'building', {
    genSg: 'Preises',
  }),
  noun('erfolg', 'Erfolg', 'm', 'Erfolge', { sg: 'success', pl: 'successes' }, 'building', {
    cefr: 'A2',
    genSg: 'Erfolgs',
  }),
];

const ids = (items: readonly ItemInput[]): string[] => items.map((i) => i.id);

export const items: ItemInput[] = [
  ...animals,
  ...food,
  ...weather,
  ...emotions,
  ...building,
  ...facilities,
  ...care,
  ...traits,
  ...visitors,
  ...zooLife,
];

export const vocabSets: ThemePackInput['vocabSets'] = [
  { id: 'animals', name: { de: 'Tiere', en: 'Animals' }, itemIds: ids(animals) },
  { id: 'food', name: { de: 'Futter und Essen', en: 'Food' }, itemIds: ids(food) },
  {
    id: 'weather',
    name: { de: 'Wetter und Lebensraum', en: 'Weather and habitat' },
    itemIds: ids(weather),
  },
  { id: 'emotions', name: { de: 'Gefühle', en: 'Feelings' }, itemIds: ids(emotions) },
  {
    id: 'building',
    name: { de: 'Bauen und Material', en: 'Building and materials' },
    itemIds: ids(building),
  },
  {
    id: 'facilities',
    name: { de: 'Für Besucher', en: 'For visitors (paths, shops, attractions)' },
    itemIds: ids(facilities),
  },
  {
    id: 'care',
    name: { de: 'Arbeit und Pflege', en: 'Work and care (verbs)' },
    itemIds: ids(care),
  },
  {
    id: 'traits',
    name: { de: 'Eigenschaften', en: 'Describing things (adjectives)' },
    itemIds: ids(traits),
  },
  { id: 'visitors', name: { de: 'Besucher', en: 'Visitors' }, itemIds: ids(visitors) },
  {
    id: 'zoo-life',
    name: { de: 'Zooleben', en: 'Running the zoo (research, looks, money)' },
    itemIds: ids(zooLife),
  },
];
