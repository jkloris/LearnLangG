import type { ThemePackInput } from '@sprachzoo/core';
import { adjective, noun, phrase, type ItemInput } from './helpers.js';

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
  noun('schlange', 'Schlange', 'f', 'Schlangen', { sg: 'snake', pl: 'snakes' }, 'animals'),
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
  noun('gras', 'Gras', 'n', 'Gräser', { sg: 'grass', pl: 'grasses' }, 'food', { cefr: 'A2' }),
  noun('wasser', 'Wasser', 'n', null, { sg: 'water' }, 'food'),
  noun('brot', 'Brot', 'n', 'Brote', { sg: 'bread', pl: 'loaves' }, 'food'),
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

const ids = (items: readonly ItemInput[]): string[] => items.map((i) => i.id);

export const items: ItemInput[] = [
  ...animals,
  ...food,
  ...weather,
  ...emotions,
  ...building,
  ...visitors,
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
  { id: 'visitors', name: { de: 'Besucher', en: 'Visitors' }, itemIds: ids(visitors) },
];
