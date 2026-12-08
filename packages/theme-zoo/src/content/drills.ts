import type { ThemePackInput } from '@sprachzoo/core';

export type DrillInput = ThemePackInput['drills'] extends (infer D)[] | undefined ? D : never;

// Concept ids (defined by @sprachzoo/lang-de).
const CASE = 'grammar.case';
const N_DECL = 'grammar.n-declension';
const ARTICLES = 'grammar.articles';
const PREP = 'grammar.prepositions';
const ADJ = 'grammar.adjective-endings';
const CONJ = 'grammar.conjugation';
const SEPARABLE = 'grammar.separable-verbs';
const V2 = 'syntax.verb-second';
const SUBCLAUSE = 'syntax.subordinate-clauses';
const MODAL = 'syntax.modal-verbs';

const animals = { set: 'animals' };
const weakNouns = { items: ['loewe', 'elefant', 'affe', 'baer'] };
const moods = { items: ['hungrig', 'muede', 'krank', 'gluecklich', 'traurig', 'nervoes'] };
const ages = { items: ['jung', 'alt', 'gross', 'klein'] };
const massFood = { items: ['fleisch', 'obst', 'gemuese', 'heu', 'futter', 'gras'] };
const foodAdjectives = { items: ['frisch', 'lecker'] };

export const drill = (
  id: string,
  cefr: DrillInput['cefr'],
  concept: string,
  de: string,
  en: string,
  extra: Partial<Pick<DrillInput, 'slots' | 'code'>> & {
    note?: string;
    /** Why each wrong fixed choice is wrong (English), by choice. */
    why?: Readonly<Record<string, string>>;
  } = {},
): DrillInput => ({
  id,
  cefr,
  concept,
  text: { de, en },
  ...(extra.slots ? { slots: extra.slots } : {}),
  ...(extra.code ? { code: extra.code } : {}),
  ...(extra.note !== undefined ? { note: { en: extra.note } } : {}),
  ...(extra.why
    ? {
        why: Object.fromEntries(Object.entries(extra.why).map(([k, v]) => [k, { en: v }])),
      }
    : {}),
});

/**
 * Grammar exercises in zoo sentences, A2–B1. A [gap] makes a gap-fill (wrong
 * choices are other forms of the word, or the listed alternatives); without a
 * gap the player builds the sentence from word tiles (word order).
 */
export const drills: DrillInput[] = [
  // ------------------------------------------------------------ cases
  drill(
    'acc-feed',
    'A2',
    CASE,
    'Der Tierpfleger füttert [{animal:acc.sg.def}].',
    'The keeper feeds the {animal:sg}.',
    {
      slots: { animal: animals },
      note: 'füttern takes a direct object: accusative (den/die/das).',
    },
  ),
  drill(
    'acc-see-indef',
    'A2',
    CASE,
    'Im Gehege sehe ich [{animal:acc.sg.indef}].',
    'In the enclosure I see a {animal:sg}.',
    { slots: { animal: animals }, note: 'Accusative after sehen: einen (m), eine (f), ein (n).' },
  ),
  drill(
    'dat-give',
    'A2',
    CASE,
    'Die Pflegerin gibt [{animal:dat.pl.def}] {food:some}.',
    'The keeper gives the {animal:pl} {food:some}.',
    {
      slots: { animal: animals, food: { set: 'food' } },
      note: 'geben: the one who receives is in the dative — plural den …n.',
    },
  ),
  drill(
    'dat-bring',
    'A2',
    CASE,
    'Wir bringen [{animal:dat.sg.def}] frisches Wasser.',
    'We bring the {animal:sg} fresh water.',
    { slots: { animal: animals }, note: 'bringen + dative person: dem (m/n), der (f).' },
  ),
  drill(
    'gen-enclosure',
    'B1',
    CASE,
    'Das Gehege [{animal:gen.pl.def}] ist sehr groß.',
    'The enclosure of the {animal:pl} is very big.',
    { slots: { animal: animals }, note: 'Genitive plural: der … (whose enclosure?).' },
  ),
  drill(
    'n-declension',
    'B1',
    N_DECL,
    'Hast du heute schon [{animal:acc.sg.def}] gesehen?',
    'Have you seen the {animal:sg} today?',
    {
      slots: { animal: weakNouns },
      note: 'Weak nouns (der Löwe, der Affe, der Bär …) add -(e)n outside the nominative.',
    },
  ),
  drill(
    'article-nom-indef',
    'A2',
    ARTICLES,
    '[{^animal:art.nom.sg.indef}] {animal:nom.sg} schläft im Schatten.',
    'A {animal:sg} is sleeping in the shade.',
    { slots: { animal: animals }, note: 'ein (m/n), eine (f) in the nominative.' },
  ),

  // ------------------------------------------------------------ prepositions
  drill(
    'prep-auf-acc',
    'B1',
    PREP,
    'Der Affe klettert [auf den|auf dem|auf das] Baum.',
    'The monkey climbs onto the tree.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'Movement to a place (wohin?): auf + accusative.',
      why: {
        'auf dem':
          'auf dem (dative) says where something is; klettern is movement to a place (wohin?): accusative.',
        'auf das': 'Baum is masculine: der Baum, so the accusative is den.',
      },
    },
  ),
  drill(
    'prep-auf-dat',
    'B1',
    PREP,
    'Der Affe sitzt [auf dem|auf den|auf der] Baum.',
    'The monkey is sitting in the tree.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'Location (wo?): auf + dative.',
      why: {
        'auf den': 'auf den (accusative) is for movement to a place; sitzen says where: dative.',
        'auf der': 'der is the feminine dative; Baum is masculine: dem.',
      },
    },
  ),
  drill(
    'prep-ins',
    'A2',
    PREP,
    'Der Tierpfleger geht [ins|im|in die] Gehege.',
    'The keeper goes into the enclosure.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'in + das (accusative, direction) = ins.',
      why: {
        im: 'im (in dem) says where someone is; gehen into it is a direction: ins.',
        'in die': 'die is feminine or plural; Gehege is neuter: in das = ins.',
      },
    },
  ),
  drill(
    'prep-im',
    'A2',
    PREP,
    '{^animal:nom.pl.def} schlafen [im|ins|in den] Gehege.',
    'The {animal:pl} sleep in the enclosure.',
    {
      slots: { animal: animals },
      code: 'WRONG_CASE_ENDING',
      note: 'in + dem (dative, location) = im.',
      why: {
        ins: 'ins (in das) is a direction; schlafen says where: in dem = im.',
        'in den': 'den is masculine accusative or dative plural; Gehege is neuter singular: im.',
      },
    },
  ),
  drill(
    'prep-vor',
    'A2',
    PREP,
    'Die Besucher warten [vor dem|vor den|vor das] Tor.',
    'The visitors are waiting in front of the gate.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'Location (wo?): vor + dative.',
      why: {
        'vor den': 'den is accusative masculine or dative plural; das Tor is neuter singular: dem.',
        'vor das': 'vor das (accusative) is for moving somewhere; warten says where: dative.',
      },
    },
  ),
  drill(
    'prep-mit',
    'A2',
    PREP,
    'Die Pflegerin spricht [mit dem|mit den|mit der] Tierarzt.',
    'The keeper is talking to the vet.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'mit always takes the dative.',
      why: {
        'mit den': 'den is the accusative; mit always takes the dative: dem.',
        'mit der': 'der is the feminine dative; der Tierarzt is masculine: dem.',
      },
    },
  ),
  drill(
    'prep-um',
    'B1',
    PREP,
    'Wir bauen einen Zaun [um das|um dem|um des] Gehege.',
    'We are building a fence around the enclosure.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'um always takes the accusative.',
      why: {
        'um dem': 'dem is the dative; um always takes the accusative: das.',
        'um des': 'des is the genitive; um always takes the accusative: das.',
      },
    },
  ),
  drill(
    'prep-zum',
    'A2',
    PREP,
    'Die Kinder laufen [zum|zur|zu den] Kiosk.',
    'The children run to the kiosk.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'zu + dem (masculine, dative) = zum; zu + der = zur.',
      why: {
        zur: 'zur is zu + der (feminine); der Kiosk is masculine: zu dem = zum.',
        'zu den': 'zu den is the dative plural; one kiosk: zum.',
      },
    },
  ),

  // ------------------------------------------------------------ adjective endings
  drill(
    'adj-def-acc-pl',
    'B1',
    ADJ,
    'Wir füttern zuerst die [{mood:acc.pl.def@animal}] {animal:acc.pl}.',
    'First we feed the {mood} {animal:pl}.',
    {
      slots: { animal: animals, mood: moods },
      note: 'After die (plural) adjectives end in -en.',
    },
  ),
  drill(
    'adj-indef-nom',
    'B1',
    ADJ,
    '{^animal:art.nom.sg.indef} [{age:nom.sg.indef@animal}] {animal:nom.sg} schläft im Schatten.',
    'A {age} {animal:sg} is sleeping in the shade.',
    {
      slots: { animal: animals, age: ages },
      note: 'After ein the adjective shows the gender: -er (m), -e (f), -es (n).',
    },
  ),
  drill(
    'adj-indef-acc',
    'B1',
    ADJ,
    'Wir kaufen {animal:art.acc.sg.indef} [{age:acc.sg.indef@animal}] {animal:acc.sg}.',
    'We are buying a {age} {animal:sg}.',
    {
      slots: { animal: animals, age: ages },
      note: 'Accusative after einen/eine/ein: -en (m), -e (f), -es (n).',
    },
  ),
  drill(
    'adj-strong',
    'B1',
    ADJ,
    'Heute gibt es [{adj:acc.sg.none@food}] {food:acc.sg}.',
    'Today there is {adj} {food:sg}.',
    {
      slots: { food: massFood, adj: foodAdjectives },
      note: 'Without an article the adjective takes the article’s ending: frisches Obst, frischen Fisch.',
    },
  ),
  drill(
    'adj-def-dat',
    'B1',
    ADJ,
    'Der Tierarzt hilft dem [{mood:dat.sg.def@animal}] Löwen.',
    'The vet helps the {mood} lion.',
    { slots: { animal: { items: ['loewe'] }, mood: moods }, note: 'After dem: always -en.' },
  ),

  // ------------------------------------------------------------ conjugation
  drill(
    'conj-3sg',
    'A2',
    CONJ,
    'Der Elefant [{verb:pres.3sg}] sehr viel.',
    'The elephant {verb:pres.3sg} a lot.',
    {
      slots: { verb: { items: ['fressen', 'trinken', 'schlafen', 'spielen'] } },
      note: 'Some verbs change their vowel with du/er: fressen → frisst, schlafen → schläft.',
    },
  ),
  drill(
    'conj-2sg',
    'A2',
    CONJ,
    'Du [{verb:pres.2sg}] den Tieren heute das Futter.',
    'Today you {verb:pres.2sg} the animals their food.',
    {
      slots: { verb: { items: ['geben', 'bringen'] } },
      note: 'geben → du gibst (e → i).',
    },
  ),
  drill(
    'conj-1pl',
    'A2',
    CONJ,
    'Morgen [{verb:pres.1pl}] wir das Gehege.',
    'Tomorrow we {verb:pres.1pl} the enclosure.',
    { slots: { verb: { items: ['putzen', 'reparieren', 'oeffnen', 'schliessen'] } } },
  ),
  drill(
    'conj-3sg-care',
    'A2',
    CONJ,
    'Der Tierpfleger [{verb:pres.3sg}] den Zaun.',
    'The keeper {verb:pres.3sg} the fence.',
    {
      slots: { verb: { items: ['putzen', 'reparieren', 'oeffnen', 'schliessen'] } },
      note: 'Stems ending in -n after a consonant add -e-: er öffnet.',
    },
  ),
  drill(
    'modal-forms',
    'A2',
    MODAL,
    'Der Löwe [muss|müsst|musst] heute zum Tierarzt.',
    'The lion has to go to the vet today.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'Modal verbs: ich/er muss — no -t for er.',
      why: {
        müsst: 'müsst is the ihr form; er muss.',
        musst: 'musst is the du form; modal verbs take no ending with er: er muss.',
      },
    },
  ),

  // ------------------------------------------------------------ separable verbs
  drill(
    'separable-main',
    'A2',
    SEPARABLE,
    'Die Pflegerin [räumt|aufräumt|räumen] das Gehege auf.',
    'The keeper tidies up the enclosure.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'In a main clause the prefix goes to the end: räumt … auf.',
      why: {
        aufräumt:
          'The prefix stays on only at the end of a subordinate clause; here it is already at the end: räumt … auf.',
        räumen: 'räumen is the wir/sie form; die Pflegerin is er/sie: räumt.',
      },
    },
  ),
  drill(
    'separable-modal',
    'B1',
    SEPARABLE,
    'Wir müssen den Wassertank heute [auffüllen|füllen auf|auffüllt].',
    'We have to refill the water tank today.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'With a modal verb the infinitive stays together at the end.',
      why: {
        'füllen auf': 'After a modal verb the infinitive stays in one piece: auffüllen.',
        auffüllt:
          'müssen is already the conjugated verb; the other verb is an infinitive: auffüllen.',
      },
    },
  ),

  // ------------------------------------------------------------ word order (tiles)
  drill('v2-time', 'A2', V2, 'Heute füttern wir die Löwen.', 'Today we feed the lions.'),
  drill(
    'v2-object',
    'B1',
    V2,
    'Morgen räumen wir das Gehege {animal:gen.pl.def} auf.',
    'Tomorrow we will tidy up the enclosure of the {animal:pl}.',
    { slots: { animal: animals } },
  ),
  drill(
    'sub-weil',
    'B1',
    SUBCLAUSE,
    'Weil {animal:nom.pl.def} hungrig sind, füttern wir sie sofort.',
    'Because the {animal:pl} are hungry, we feed them right away.',
    { slots: { animal: animals } },
  ),
  drill(
    'sub-dass',
    'B1',
    SUBCLAUSE,
    'Der Tierarzt sagt, dass {animal:nom.sg.def} krank ist.',
    'The vet says that the {animal:sg} is sick.',
    { slots: { animal: animals } },
  ),
  drill(
    'sub-wenn',
    'B1',
    SUBCLAUSE,
    'Wenn es regnet, bleiben die Tiere im Stall.',
    'When it rains, the animals stay in the barn.',
  ),
  drill(
    'modal-bracket',
    'B1',
    MODAL,
    'Wir müssen {animal:acc.pl.def} heute noch füttern.',
    'We still have to feed the {animal:pl} today.',
    { slots: { animal: animals } },
  ),
  drill(
    'perfect',
    'B1',
    V2,
    'Die Pflegerin hat {animal:acc.pl.def} schon gefüttert.',
    'The keeper has already fed the {animal:pl}.',
    { slots: { animal: animals } },
  ),
];
