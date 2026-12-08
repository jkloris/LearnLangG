import type { ErrorCode, GrammarTopic, LocalText, TopicTable, WordItem } from '@sprachzoo/core';
import { itemId } from '@sprachzoo/core';
import { declineAdjective } from './adjectives.js';
import { AUXILIARIES, conjugateVerb, PERSONS } from './conjugation.js';
import { CASES, DEFINITE_ARTICLES, GENDERS, INDEFINITE_ARTICLES } from './declension.js';
import { GERMAN_CONCEPTS, GERMAN_GRAMMAR } from './concepts.js';

const en = (text: string): LocalText => ({ en: text });

const CASE_LABELS = CASES.map((c) =>
  en({ nom: 'nominative', acc: 'accusative', dat: 'dative', gen: 'genitive' }[c]),
);
const GENDER_COLUMNS = [en('masculine'), en('feminine'), en('neuter'), en('plural')];
const PERSON_LABELS = PERSONS.map((p) =>
  en(
    { '1sg': 'ich', '2sg': 'du', '3sg': 'er/sie/es', '1pl': 'wir', '2pl': 'ihr', '3pl': 'sie/Sie' }[
      p
    ],
  ),
);

function word(
  lemma: string,
  pos: 'verb' | 'adjective',
  forms: Record<string, string> = {},
): WordItem {
  return {
    kind: 'word',
    id: itemId(`table-${lemma}`),
    tags: { topics: [], cefr: 'A1', pos, concepts: [] },
    lemma,
    features: {},
    forms,
    translations: { en: [lemma] },
  };
}

/** Case × gender table from a function giving each cell. */
function caseTable(
  id: string,
  title: string,
  cell: (c: (typeof CASES)[number], g: (typeof GENDERS)[number] | 'pl') => string,
  code: ErrorCode = 'WRONG_CASE_ENDING',
): TopicTable {
  return {
    id,
    title: en(title),
    code,
    columns: GENDER_COLUMNS,
    rows: CASES.map((c, i) => ({
      label: CASE_LABELS[i] ?? en(c),
      cells: [...GENDERS, 'pl' as const].map((g) => cell(c, g)),
    })),
  };
}

const KEIN_PLURAL = { nom: 'keine', acc: 'keine', dat: 'keinen', gen: 'keiner' } as const;

const definiteTable = caseTable(
  'articles-def',
  'The definite article',
  (c, g) => DEFINITE_ARTICLES[g][c],
  'WRONG_ARTICLE',
);
const keinTable = caseTable(
  'articles-kein',
  'kein (ein has the same endings, but no plural)',
  (c, g) => (g === 'pl' ? KEIN_PLURAL[c] : `k${INDEFINITE_ARTICLES[g][c]}`),
  'WRONG_ARTICLE',
);

const gross = declineAdjective(word('groß', 'adjective'));
const adj = (c: string, n: string, det: string, g: string): string =>
  gross[`${c}.${n}.${det}.${g}`] ?? '';
const weakTable = caseTable('adjective-def', 'Adjective endings after der / die / das', (c, g) =>
  g === 'pl'
    ? `${DEFINITE_ARTICLES.pl[c]} ${adj(c, 'pl', 'def', 'm')}`
    : `${DEFINITE_ARTICLES[g][c]} ${adj(c, 'sg', 'def', g)}`,
);
const mixedTable = caseTable(
  'adjective-indef',
  'Adjective endings after ein / kein / mein',
  (c, g) =>
    g === 'pl'
      ? `${KEIN_PLURAL[c]} ${adj(c, 'pl', 'indef', 'm')}`
      : `${INDEFINITE_ARTICLES[g][c]} ${adj(c, 'sg', 'indef', g)}`,
);
const strongTable = caseTable('adjective-none', 'Adjective endings without an article', (c, g) =>
  g === 'pl' ? adj(c, 'pl', 'none', 'm') : adj(c, 'sg', 'none', g),
);

const nDeclensionTable: TopicTable = {
  id: 'n-declension',
  title: en('An n-noun: der Löwe'),
  code: 'WRONG_CASE_ENDING',
  columns: [en('singular'), en('plural')],
  rows: CASES.map((c, i) => ({
    label: CASE_LABELS[i] ?? en(c),
    cells: [
      `${DEFINITE_ARTICLES.m[c]} ${c === 'nom' ? 'Löwe' : 'Löwen'}`,
      `${DEFINITE_ARTICLES.pl[c]} Löwen`,
    ],
  })),
};

const spielen = conjugateVerb(word('spielen', 'verb'));
const warten = conjugateVerb(word('warten', 'verb'));
const fahren = conjugateVerb(word('fahren', 'verb', { 'pres.2sg': 'fährst', 'pres.3sg': 'fährt' }));
const presentTable: TopicTable = {
  id: 'present',
  title: en('Present tense'),
  code: 'WRONG_CONJUGATION',
  columns: [en('spielen'), en('warten (-e- after t/d)'), en('fahren (a → ä)')],
  rows: PERSONS.map((p, i) => ({
    label: PERSON_LABELS[i] ?? en(p),
    cells: [spielen, warten, fahren].map((f) => f[`pres.${p}`] ?? ''),
  })),
};

const auxTable: TopicTable = {
  id: 'perfect-aux',
  title: en('haben and sein'),
  code: 'WRONG_CONJUGATION',
  columns: [en('haben'), en('sein')],
  rows: PERSONS.map((p, i) => ({
    label: PERSON_LABELS[i] ?? en(p),
    cells: [AUXILIARIES.haben[p], AUXILIARIES.sein[p]],
  })),
};

const PRONOUNS: Readonly<Record<'nom' | 'acc' | 'dat', readonly string[]>> = {
  nom: ['ich', 'du', 'er', 'sie', 'es', 'wir', 'ihr', 'sie'],
  acc: ['mich', 'dich', 'ihn', 'sie', 'es', 'uns', 'euch', 'sie'],
  dat: ['mir', 'dir', 'ihm', 'ihr', 'ihm', 'uns', 'euch', 'ihnen'],
};
export const pronounTable: TopicTable = {
  id: 'pronouns',
  title: en('Personal pronouns'),
  code: 'WRONG_CASE_ENDING',
  columns: ['I', 'you', 'he', 'she', 'it', 'we', 'you (pl.)', 'they'].map(en),
  rows: (['nom', 'acc', 'dat'] as const).map((c, i) => ({
    label: CASE_LABELS[i] ?? en(c),
    cells: PRONOUNS[c],
  })),
};

/** A person table from one list of six forms per column. */
function personTable(
  id: string,
  title: string,
  columns: Readonly<Record<string, readonly string[]>>,
  code: ErrorCode = 'WRONG_CONJUGATION',
): TopicTable {
  const cols = Object.entries(columns);
  return {
    id,
    title: en(title),
    code,
    columns: cols.map(([name]) => en(name)),
    rows: PERSONS.map((p, i) => ({
      label: PERSON_LABELS[i] ?? en(p),
      cells: cols.map(([, forms]) => forms[i] ?? ''),
    })),
  };
}

const preteriteTable = personTable('preterite', 'Präteritum of sein, haben and the modals', {
  sein: ['war', 'warst', 'war', 'waren', 'wart', 'waren'],
  haben: ['hatte', 'hattest', 'hatte', 'hatten', 'hattet', 'hatten'],
  können: ['konnte', 'konntest', 'konnte', 'konnten', 'konntet', 'konnten'],
  müssen: ['musste', 'musstest', 'musste', 'mussten', 'musstet', 'mussten'],
});

const futureTable = personTable('future', 'werden', {
  werden: ['werde', 'wirst', 'wird', 'werden', 'werdet', 'werden'],
});

const reflexiveTable = personTable(
  'reflexive',
  'Reflexive pronouns',
  {
    accusative: ['mich', 'dich', 'sich', 'uns', 'euch', 'sich'],
    dative: ['mir', 'dir', 'sich', 'uns', 'euch', 'sich'],
  },
  'WRONG_CASE_ENDING',
);

const possessiveStemTable: TopicTable = {
  id: 'possessive-stems',
  title: en('Whose? The possessive words'),
  code: 'WRONG_ARTICLE',
  columns: [en('possessive')],
  rows: [
    ['ich', 'mein'],
    ['du', 'dein'],
    ['er / es', 'sein'],
    ['sie (she)', 'ihr'],
    ['wir', 'unser'],
    ['ihr', 'euer'],
    ['sie (they)', 'ihr'],
    ['Sie', 'Ihr'],
  ].map(([label = '', cell = '']) => ({ label: en(label), cells: [cell] })),
};
const possessiveTable = caseTable(
  'possessive-mein',
  'mein (same endings as kein)',
  (c, g) => (g === 'pl' ? `m${KEIN_PLURAL[c].slice(1)}` : `m${INDEFINITE_ARTICLES[g][c]}`),
  'WRONG_ARTICLE',
);

const comparisonTable: TopicTable = {
  id: 'comparison',
  title: en('Comparing'),
  code: 'WRONG_FORM',
  columns: [en('comparative'), en('superlative')],
  rows: [
    ['klein', 'kleiner', 'am kleinsten'],
    ['schnell', 'schneller', 'am schnellsten'],
    ['groß', 'größer', 'am größten'],
    ['alt', 'älter', 'am ältesten'],
    ['jung', 'jünger', 'am jüngsten'],
    ['hoch', 'höher', 'am höchsten'],
    ['gut', 'besser', 'am besten'],
    ['viel', 'mehr', 'am meisten'],
    ['gern', 'lieber', 'am liebsten'],
  ].map(([label = '', ...cells]) => ({ label: en(label), cells })),
};

const twoWayTable: TopicTable = {
  id: 'two-way',
  title: en('Where (dative) or where to (accusative)?'),
  code: 'WRONG_CASE_ENDING',
  columns: [en('wo? (dative)'), en('wohin? (accusative)')],
  rows: [
    ['in', 'im Gehege', 'ins Gehege'],
    ['auf', 'auf dem Baum', 'auf den Baum'],
    ['an', 'am Wasser', 'ans Wasser'],
    ['unter', 'unter der Brücke', 'unter die Brücke'],
    ['hinter', 'hinter dem Zaun', 'hinter den Zaun'],
    ['neben', 'neben der Hütte', 'neben die Hütte'],
    ['vor', 'vor dem Tor', 'vor das Tor'],
    ['zwischen', 'zwischen den Felsen', 'zwischen die Felsen'],
  ].map(([label = '', ...cells]) => ({ label: en(label), cells })),
};

const contractionsTable: TopicTable = {
  id: 'contractions',
  title: en('Preposition + article'),
  code: 'WRONG_CASE_ENDING',
  columns: [en('short form')],
  rows: [
    ['in + dem', 'im'],
    ['in + das', 'ins'],
    ['an + dem', 'am'],
    ['an + das', 'ans'],
    ['zu + dem', 'zum'],
    ['zu + der', 'zur'],
    ['von + dem', 'vom'],
    ['bei + dem', 'beim'],
  ].map(([label = '', cell = '']) => ({ label: en(label), cells: [cell] })),
};

const genderTable: TopicTable = {
  id: 'gender-endings',
  title: en('Endings that tell the gender'),
  code: 'WRONG_ARTICLE',
  columns: [en('article')],
  rows: [
    ['-ung, -heit, -keit, -schaft (Forschung)', 'die'],
    ['-ion, -tät, -ie (Station)', 'die'],
    ['-chen, -lein (Häschen)', 'das'],
    ['-ment, -um (Aquarium)', 'das'],
    ['-ling, -ich, -ig (Schmetterling)', 'der'],
    ['-er for people and tools (Besucher)', 'der'],
  ].map(([label = '', cell = '']) => ({ label: en(label), cells: [cell] })),
};

/** German grammar topics: what each concept means, with examples and tables. */
export const GERMAN_TOPICS: readonly GrammarTopic[] = [
  {
    concept: GERMAN_CONCEPTS.gender,
    name: en('Noun gender (der / die / das)'),
    level: 'A1',
    rule: en(
      'Every noun is masculine (der), feminine (die) or neuter (das). Learn each noun with its article. Some endings give it away: -ung, -heit, -keit, -schaft and -ion are feminine; -chen and -lein are neuter; most nouns on -e are feminine. Living beings often follow their sex, but not always (das Pferd).',
    ),
    examples: [
      {
        text: 'der Löwe, die Giraffe, das Zebra',
        meaning: en('the lion, the giraffe, the zebra'),
      },
      { text: 'die Forschung, das Häschen', meaning: en('the research, the little rabbit') },
    ],
    tables: [genderTable],
  },
  {
    concept: GERMAN_CONCEPTS.plural,
    name: en('Plurals'),
    level: 'A1',
    rule: en(
      'German has several plural endings, so learn the plural with the noun. Rough guides: most feminine nouns take -(e)n (die Giraffen); many masculine nouns take -e, often with an umlaut (die Bäume); many short neuter nouns take -er with an umlaut (die Nashörner); words on a vowel and foreign words take -s (die Zebras, die Cafés); masculine and neuter nouns on -er, -el, -en often take no ending (die Tiger). The plural article is always die.',
    ),
    examples: [
      { text: 'der Affe → die Affen', meaning: en('the monkey → the monkeys') },
      { text: 'das Nashorn → die Nashörner', meaning: en('the rhino → the rhinos') },
      { text: 'der Tiger → die Tiger', meaning: en('the tiger → the tigers') },
    ],
  },
  {
    concept: GERMAN_GRAMMAR.articles,
    name: en('Articles (der / ein / kein)'),
    level: 'A1',
    rule: en(
      'der/die/das point at a known thing, ein/eine at any one of them, and kein/keine say "no / not a". ein has no plural; kein does (keine). ein and kein take the same endings.',
    ),
    examples: [
      {
        text: 'Ein Löwe schläft. Der Löwe ist alt.',
        meaning: en('A lion is sleeping. The lion is old.'),
      },
      { text: 'Wir haben keine Pinguine.', meaning: en('We have no penguins.') },
    ],
    tables: [definiteTable, keinTable],
  },
  {
    concept: GERMAN_GRAMMAR.case,
    name: en('Cases (den / dem / des)'),
    level: 'A2',
    rule: en(
      "The case shows a noun's job. Nominative: the subject (wer?). Accusative: the direct object (wen? was?), and after durch, für, gegen, ohne, um. Dative: the one who receives (wem?), and after aus, bei, mit, nach, seit, von, zu. Genitive: whose (wessen?), and after wegen, während. Mostly the article shows the case; in the dative plural the noun adds -n too.",
    ),
    examples: [
      {
        text: 'Der Pfleger füttert den Löwen.',
        meaning: en('The keeper feeds the lion. (accusative)'),
      },
      {
        text: 'Er gibt dem Affen eine Banane.',
        meaning: en('He gives the monkey a banana. (dative)'),
      },
      {
        text: 'Das Gehege des Tigers ist groß.',
        meaning: en("The tiger's enclosure is big. (genitive)"),
      },
    ],
    tables: [definiteTable],
  },
  {
    concept: GERMAN_GRAMMAR.nDeclension,
    name: en('n-nouns (den Löwen)'),
    level: 'A2',
    rule: en(
      'Some masculine nouns, mostly living beings on -e and some foreign words, add -(e)n in every form except the nominative singular: der Löwe, den Löwen, dem Löwen, des Löwen. Others: der Affe, der Bär, der Elefant, der Junge, der Kunde.',
    ),
    examples: [
      { text: 'Ich sehe den Bären.', meaning: en('I see the bear.') },
      { text: 'Wir helfen dem Elefanten.', meaning: en('We help the elephant.') },
    ],
    tables: [nDeclensionTable],
  },
  {
    concept: GERMAN_GRAMMAR.prepositions,
    name: en('Prepositions (im / ins, mit + dative)'),
    level: 'A2',
    rule: en(
      'Each preposition takes a case. Always dative: aus, bei, mit, nach, seit, von, zu. Always accusative: durch, für, gegen, ohne, um. Two-way (an, auf, hinter, in, neben, über, unter, vor, zwischen): dative for where something is (wo?), accusative for where it goes (wohin?). Some combine with the article: im, ins, am, zum, zur, vom, beim.',
    ),
    examples: [
      {
        text: 'Der Affe sitzt auf dem Baum.',
        meaning: en('The monkey is sitting in the tree. (wo? dative)'),
      },
      {
        text: 'Der Affe klettert auf den Baum.',
        meaning: en('The monkey climbs into the tree. (wohin? accusative)'),
      },
      { text: 'Wir gehen ins Gehege.', meaning: en('We go into the enclosure.') },
    ],
    tables: [contractionsTable],
  },
  {
    concept: GERMAN_GRAMMAR.adjectiveEndings,
    name: en('Adjective endings'),
    level: 'B1',
    rule: en(
      "An adjective before a noun takes an ending. After der/die/das it is -e or -en: -e in the nominative singular and with feminine and neuter accusative, -en everywhere else. After ein/kein/mein it shows the gender where the article does not: ein großer Löwe, ein großes Zebra. Without an article the adjective takes the article's ending itself: frisches Obst, mit frischem Fisch.",
    ),
    examples: [
      {
        text: 'der hungrige Löwe, die hungrigen Löwen',
        meaning: en('the hungry lion, the hungry lions'),
      },
      { text: 'ein junger Affe, ein junges Zebra', meaning: en('a young monkey, a young zebra') },
    ],
    tables: [weakTable, mixedTable, strongTable],
  },
  {
    concept: GERMAN_CONCEPTS.conjugation,
    name: en('Verb forms (present tense)'),
    level: 'A1',
    rule: en(
      'Take -en off the infinitive and add the ending: ich -e, du -st, er/sie/es -t, wir -en, ihr -t, sie/Sie -en. Stems on -t or -d add -e- (du wartest). Some irregular verbs change their vowel with du and er: a → ä (schlafen → schläft), e → i/ie (geben → gibt, sehen → sieht).',
    ),
    examples: [
      {
        text: 'Ich füttere, du fütterst, er füttert.',
        meaning: en('I feed, you feed, he feeds.'),
      },
      {
        text: 'Der Löwe schläft. Du gibst ihm Fleisch.',
        meaning: en('The lion sleeps. You give him meat.'),
      },
    ],
    tables: [presentTable],
  },
  {
    concept: GERMAN_GRAMMAR.separableVerbs,
    name: en('Separable verbs (räumt … auf)'),
    level: 'A2',
    rule: en(
      'Verbs like aufräumen, einstellen, auffüllen split in a main clause: the verb goes second, the prefix to the end (Wir räumen das Gehege auf). After a modal verb, and at the end of a subordinate clause, they stay together (Wir müssen aufräumen; …, weil er aufräumt). In the participle ge- goes in the middle: aufgeräumt.',
    ),
    examples: [
      {
        text: 'Die Pflegerin räumt das Gehege auf.',
        meaning: en('The keeper tidies up the enclosure.'),
      },
      { text: 'Wir müssen den Tank auffüllen.', meaning: en('We have to refill the tank.') },
    ],
  },
  {
    concept: GERMAN_GRAMMAR.perfect,
    name: en('Perfekt (hat gefüttert, ist gelaufen)'),
    level: 'A2',
    rule: en(
      'The Perfekt talks about the past: haben or sein (second) + past participle (at the end). Most verbs take haben; verbs of moving from place to place and of change take sein (laufen, schwimmen, klettern). Regular participles: ge-…-t (gefüttert); irregular: ge-…-en, often with a vowel change (getrunken). No ge- for -ieren verbs and be-, ver-, er- … verbs (repariert); separable verbs put ge- after the prefix (aufgeräumt).',
    ),
    examples: [
      {
        text: 'Die Pflegerin hat die Löwen gefüttert.',
        meaning: en('The keeper fed the lions.'),
      },
      {
        text: 'Der Affe ist auf den Baum geklettert.',
        meaning: en('The monkey climbed the tree.'),
      },
    ],
    tables: [auxTable],
  },
  {
    concept: GERMAN_GRAMMAR.verbCases,
    name: en('Which case a verb takes (helfen + dative)'),
    level: 'A2',
    rule: en(
      'Most verbs take an accusative object (Ich füttere den Löwen). Some take the dative: helfen, danken, gefallen, gehören, antworten (Ich helfe dem Affen). Giving verbs take both: the person in the dative, the thing in the accusative (Ich gebe dem Affen die Banane). Some verbs come with a fixed preposition: warten auf + accusative, spielen mit + dative.',
    ),
    examples: [
      { text: 'Ich helfe ihm.', meaning: en('I help him. (dative)') },
      { text: 'Wir warten auf den Tierarzt.', meaning: en('We are waiting for the vet.') },
    ],
    tables: [pronounTable],
  },
  {
    concept: GERMAN_GRAMMAR.pronouns,
    name: en('Pronouns (ihn, ihm, ihnen)'),
    level: 'A2',
    rule: en(
      'Pronouns change with the case just like articles: der Löwe → er (nominative), ihn (accusative), ihm (dative). Look at the article: den → ihn, dem → ihm, die → sie, der (dative) → ihr, den (dative plural) → ihnen. A pronoun stands for a noun of the same gender, so a thing can be er or sie too: Der Zaun ist kaputt. Wir reparieren ihn.',
    ),
    examples: [
      {
        text: 'Der Löwe hat Hunger. Wir füttern ihn.',
        meaning: en('The lion is hungry. We feed it.'),
      },
      {
        text: 'Die Affen spielen. Ich gebe ihnen Bananen.',
        meaning: en('The monkeys are playing. I give them bananas.'),
      },
    ],
    tables: [pronounTable],
  },
  {
    concept: GERMAN_GRAMMAR.possessives,
    name: en('Possessives (mein, sein, ihr)'),
    level: 'A2',
    rule: en(
      'mein, dein, sein, ihr, unser, euer, Ihr say whose something is. The stem follows the owner (sein for er/es, ihr for sie); the ending follows the noun owned and its case, exactly like kein: mein Löwe, meine Giraffe, meinen Löwen, mit meinem Löwen. euer drops its e before an ending: eure Tiere.',
    ),
    examples: [
      {
        text: 'Der Affe spielt mit seinem Ball.',
        meaning: en('The monkey is playing with its ball.'),
      },
      { text: 'Die Pflegerin füttert ihre Tiere.', meaning: en('The keeper feeds her animals.') },
    ],
    tables: [possessiveStemTable, possessiveTable],
  },
  {
    concept: GERMAN_GRAMMAR.twoWayPrepositions,
    name: en('Where or where to? (in dem / in das)'),
    level: 'A2',
    rule: en(
      'an, auf, hinter, in, neben, über, unter, vor, zwischen take two cases. Ask wo? (where is it?) → dative: Der Affe sitzt auf dem Baum. Ask wohin? (where does it go?) → accusative: Der Affe klettert auf den Baum. Verbs of position (sitzen, liegen, stehen, schlafen, sein) take the dative; verbs of moving or putting (gehen, laufen, klettern, legen, stellen, bringen) take the accusative.',
    ),
    examples: [
      { text: 'Das Futter liegt im Stall.', meaning: en('The feed is in the barn. (wo?)') },
      {
        text: 'Wir bringen das Futter in den Stall.',
        meaning: en('We take the feed into the barn. (wohin?)'),
      },
    ],
    tables: [twoWayTable],
  },
  {
    concept: GERMAN_GRAMMAR.preterite,
    name: en('Präteritum (war, hatte, konnte)'),
    level: 'A2',
    rule: en(
      'In speech the past is mostly the Perfekt, but sein, haben and the modal verbs use the Präteritum: war, hatte, konnte, musste, wollte, durfte, sollte. ich and er have the same form without an ending (ich war, er war); the others add -st, -en, -t, -en. Modal verbs lose their umlaut: können → konnte, müssen → musste.',
    ),
    examples: [
      { text: 'Gestern war der Löwe krank.', meaning: en('Yesterday the lion was sick.') },
      { text: 'Wir mussten den Tierarzt rufen.', meaning: en('We had to call the vet.') },
      { text: 'Die Affen hatten Hunger.', meaning: en('The monkeys were hungry.') },
    ],
    tables: [preteriteTable],
  },
  {
    concept: GERMAN_GRAMMAR.future,
    name: en('Future (wird … bauen)'),
    level: 'A2',
    rule: en(
      'werden (second) + infinitive (at the end) talks about the future or a firm plan: Wir werden ein Aquarium bauen. With a time word the present tense is enough and more common: Morgen bauen wir ein Aquarium. werden changes its vowel: du wirst, er wird.',
    ),
    examples: [
      { text: 'Der Zoo wird bald größer werden.', meaning: en('The zoo will soon get bigger.') },
      {
        text: 'Nächste Woche kommt ein neuer Elefant.',
        meaning: en('A new elephant is coming next week.'),
      },
    ],
    tables: [futureTable],
  },
  {
    concept: GERMAN_GRAMMAR.reflexive,
    name: en('Reflexive verbs (sich freuen)'),
    level: 'B1',
    rule: en(
      'Some verbs come with a pronoun that points back to the subject: sich freuen, sich waschen, sich ausruhen, sich interessieren für. Only er/sie/es and sie/Sie use sich; the others use mich, dich, uns, euch. If the verb already has an accusative object, the pronoun goes into the dative: Ich wasche mich, but Ich wasche mir die Hände.',
    ),
    examples: [
      {
        text: 'Die Kinder freuen sich auf die Fütterung.',
        meaning: en('The children are looking forward to feeding time.'),
      },
      { text: 'Ich interessiere mich für Pinguine.', meaning: en('I am interested in penguins.') },
    ],
    tables: [reflexiveTable],
  },
  {
    concept: GERMAN_GRAMMAR.comparison,
    name: en('Comparing (größer als, am größten)'),
    level: 'A2',
    rule: en(
      'Comparative: adjective + -er, with als for the other side: Der Elefant ist größer als das Nashorn. Superlative: am + adjective + -sten: Die Giraffe ist am größten. Short adjectives with a, o, u usually take an umlaut (alt → älter, groß → größer, jung → jünger). Irregular: gut → besser, viel → mehr, gern → lieber. The same: so groß wie.',
    ),
    examples: [
      {
        text: 'Der Gepard ist schneller als der Löwe.',
        meaning: en('The cheetah is faster than the lion.'),
      },
      {
        text: 'Die Giraffe ist fast so hoch wie das Haus.',
        meaning: en('The giraffe is almost as tall as the house.'),
      },
    ],
    tables: [comparisonTable],
  },
  {
    concept: GERMAN_CONCEPTS.wordOrder,
    name: en('Word order'),
    level: 'A1',
    rule: en(
      'In a statement the verb is the second part; the subject is first or comes right after the verb. Other verb parts (participle, infinitive, separable prefix) go to the end. Time before place: Wir füttern heute im Gehege.',
    ),
    examples: [{ text: 'Heute füttern wir die Löwen.', meaning: en('Today we feed the lions.') }],
  },
  {
    concept: GERMAN_GRAMMAR.verbSecond,
    name: en('Verb in second place'),
    level: 'A1',
    rule: en(
      'In a main clause the conjugated verb is always in position two. If something other than the subject comes first (heute, im Zoo, den Löwen), the subject moves behind the verb: Heute füttern wir die Löwen.',
    ),
    examples: [
      {
        text: 'Morgen räumen wir das Gehege auf.',
        meaning: en('Tomorrow we tidy up the enclosure.'),
      },
    ],
  },
  {
    concept: GERMAN_GRAMMAR.subordinateClauses,
    name: en('Verb at the end (weil, dass, wenn)'),
    level: 'B1',
    rule: en(
      'After weil, dass, wenn, ob, damit the conjugated verb goes to the end of its clause. If the sentence starts with such a clause, the main clause starts with its verb: Weil sie hungrig sind, füttern wir sie.',
    ),
    examples: [
      {
        text: 'Der Tierarzt sagt, dass der Affe krank ist.',
        meaning: en('The vet says that the monkey is sick.'),
      },
    ],
  },
  {
    concept: GERMAN_GRAMMAR.modalVerbs,
    name: en('Modal verbs (müssen … füttern)'),
    level: 'A2',
    rule: en(
      'müssen, können, dürfen, wollen, sollen, mögen: the modal verb is second and conjugated; the other verb goes to the end as an infinitive. ich and er have the same form without an ending: ich muss, er muss.',
    ),
    examples: [
      {
        text: 'Wir müssen die Löwen heute füttern.',
        meaning: en('We have to feed the lions today.'),
      },
    ],
  },
  {
    concept: GERMAN_GRAMMAR.questions,
    name: en('Questions'),
    level: 'A1',
    rule: en(
      'Yes/no questions start with the verb: Hast du Hunger? Questions with a question word (wo, wann, was, wer, wie viel) put the verb right after it: Wo ist der Ausgang?',
    ),
    examples: [{ text: 'Wann ist die Fütterung?', meaning: en('When is feeding time?') }],
  },
  {
    concept: GERMAN_GRAMMAR.negation,
    name: en('Negation (nicht / kein)'),
    level: 'A1',
    rule: en(
      'kein negates a noun that would have ein or no article: Ich habe keinen Hunger. nicht negates everything else: verbs, adjectives, nouns with der/die/das, names. nicht usually goes before the part it negates, or at the end: Ich kann die Löwen nicht sehen.',
    ),
    examples: [
      { text: 'Wir haben keine Pinguine.', meaning: en('We have no penguins.') },
      { text: 'Der Löwe schläft nicht.', meaning: en('The lion is not sleeping.') },
    ],
    tables: [keinTable],
  },
  {
    concept: GERMAN_CONCEPTS.casing,
    name: en('Capital letters for nouns'),
    level: 'A1',
    rule: en(
      'Every German noun starts with a capital letter: der Löwe, das Futter, die Forschung.',
    ),
    examples: [
      { text: 'Der Pfleger bringt das Futter.', meaning: en('The keeper brings the feed.') },
    ],
  },
  {
    concept: GERMAN_CONCEPTS.diacritics,
    name: en('Umlauts (ä ö ü)'),
    level: 'A1',
    rule: en(
      'ä, ö, ü are separate sounds and can change the meaning. Without the keys, type ae, oe, ue (and ss for ß).',
    ),
    examples: [
      { text: 'der Bär, die Bären; schön', meaning: en('the bear, the bears; beautiful') },
    ],
  },
];
