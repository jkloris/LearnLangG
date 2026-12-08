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
const NEGATION = 'syntax.negation';
const PERFECT = 'grammar.perfect';
const PRETERITE = 'grammar.preterite';
const FUTURE = 'grammar.future';
const PRONOUNS = 'grammar.pronouns';
const POSSESSIVES = 'grammar.possessives';
const REFLEXIVE = 'grammar.reflexive-verbs';
const COMPARISON = 'grammar.comparison';
const TWO_WAY = 'grammar.two-way-prepositions';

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
    PERFECT,
    'Die Pflegerin hat {animal:acc.pl.def} schon gefüttert.',
    'The keeper has already fed the {animal:pl}.',
    { slots: { animal: animals } },
  ),
  drill(
    'future-bracket',
    'B1',
    FUTURE,
    'Morgen werden wir das neue Gehege eröffnen.',
    'Tomorrow we will open the new enclosure.',
  ),

  // ------------------------------------------------------------ Perfekt
  drill(
    'perfect-part',
    'A2',
    PERFECT,
    'Heute hat der Tierpfleger das Gehege schon [geputzt|geputzen|putzt].',
    'Today the keeper has already cleaned the enclosure.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'Perfekt: hat … + participle at the end. Regular verbs: ge-…-t.',
      why: {
        geputzen: 'putzen is regular: ge-…-t (geputzt).',
        putzt: 'putzt is the present; after hat comes the participle: geputzt.',
      },
    },
  ),
  drill(
    'perfect-part-strong',
    'B1',
    PERFECT,
    'Der Löwe hat das ganze Fleisch [gefressen|gefresst|frisst].',
    'The lion has eaten all the meat.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'Irregular verbs: ge-…-en (gefressen, getrunken, geschlafen).',
      why: {
        gefresst: 'fressen is irregular: its participle ends in -en (gefressen).',
        frisst: 'frisst is the present; after hat comes the participle: gefressen.',
      },
    },
  ),
  drill(
    'perfect-part-ieren',
    'B1',
    PERFECT,
    'Der Pfleger hat den Zaun schon [repariert|gerepariert|reparierte].',
    'The keeper has already repaired the fence.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'Verbs on -ieren take no ge-: repariert.',
      why: {
        gerepariert: 'Verbs on -ieren take no ge- in the participle: repariert.',
        reparierte: 'reparierte is the Präteritum; the Perfekt needs the participle: repariert.',
      },
    },
  ),
  drill(
    'perfect-part-separable',
    'B1',
    PERFECT,
    'Wir haben das Gehege schon [aufgeräumt|geaufräumt|aufräumt].',
    'We have already tidied up the enclosure.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'Separable verbs put ge- after the prefix: aufgeräumt.',
      why: {
        geaufräumt: 'With a separable verb ge- goes after the prefix: auf-ge-räumt.',
        aufräumt: 'aufräumt is a present form; the Perfekt needs the participle: aufgeräumt.',
      },
    },
  ),
  drill(
    'perfect-sein',
    'A2',
    PERFECT,
    'Der Affe [ist|hat|sind] auf den Baum geklettert.',
    'The monkey climbed the tree.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'Moving from place to place takes sein: ist geklettert.',
      why: {
        hat: 'klettern is moving from place to place, so the Perfekt takes sein: ist geklettert.',
        sind: 'sind is the wir/sie form; der Affe is er: ist.',
      },
    },
  ),
  drill(
    'perfect-haben',
    'A2',
    PERFECT,
    'Die Kinder [haben|sind|hat] die Pinguine gefüttert.',
    'The children fed the penguins.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'Verbs with an accusative object take haben: haben gefüttert.',
      why: {
        sind: 'füttern has an accusative object and is not moving somewhere: haben.',
        hat: 'hat is the er/sie/es form; die Kinder is plural: haben.',
      },
    },
  ),

  // ------------------------------------------------------------ Präteritum
  drill(
    'pret-war',
    'A2',
    PRETERITE,
    'Gestern [war|ist|waren] der Löwe krank.',
    'Yesterday the lion was sick.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'sein in the past: ich/er war.',
      why: {
        ist: 'ist is the present; gestern is the past: war.',
        waren: 'waren is the wir/sie form; der Löwe is er: war.',
      },
    },
  ),
  drill(
    'pret-hatten',
    'A2',
    PRETERITE,
    'Die Affen [hatten|hatte|haben] gestern großen Hunger.',
    'Yesterday the monkeys were very hungry.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'haben in the past: er hatte, sie hatten.',
      why: {
        hatte: 'hatte is the ich/er form; die Affen are plural: hatten.',
        haben: 'haben is the present; gestern is the past: hatten.',
      },
    },
  ),
  drill(
    'pret-mussten',
    'B1',
    PRETERITE,
    'Am Abend [mussten|müssten|müssen] wir den Tierarzt rufen.',
    'In the evening we had to call the vet.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'Modal verbs lose the umlaut in the Präteritum: müssen → mussten.',
      why: {
        müssten:
          'müssten (with umlaut) means "would have to"; the Präteritum loses the umlaut: mussten.',
        müssen: 'müssen is the present; this happened in the evening: mussten.',
      },
    },
  ),
  drill(
    'pret-konnte',
    'B1',
    PRETERITE,
    'Der kleine Pinguin [konnte|kann|konntet] noch nicht schwimmen.',
    'The little penguin could not swim yet.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'können in the past: ich/er konnte (no ending).',
      why: {
        kann: 'kann is the present; "could not yet" is the past: konnte.',
        konntet: 'konntet is the ihr form; er takes no ending: konnte.',
      },
    },
  ),

  // ------------------------------------------------------------ future
  drill(
    'future-wird',
    'A2',
    FUTURE,
    'Nächstes Jahr [wird|werdet|wirst] der Zoo ein Aquarium bauen.',
    'Next year the zoo will build an aquarium.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'Future: werden + infinitive at the end. er wird.',
      why: {
        werdet: 'werdet is the ihr form; der Zoo is er: wird.',
        wirst: 'wirst is the du form; der Zoo is er: wird.',
      },
    },
  ),
  drill(
    'future-werden',
    'A2',
    FUTURE,
    'Wir [werden|wird|würden] bald neue Tiere bekommen.',
    'We will get new animals soon.',
    {
      code: 'WRONG_CONJUGATION',
      note: 'wir werden + infinitive.',
      why: {
        wird: 'wird goes with er/sie/es; wir werden.',
        würden: 'würden means "would"; the future is werden.',
      },
    },
  ),

  // ------------------------------------------------------------ pronouns
  drill(
    'pron-acc',
    'A2',
    PRONOUNS,
    'Der Löwe hat Hunger. Wir füttern [ihn|ihm|er] sofort.',
    'The lion is hungry. We feed him right away.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'füttern takes the accusative: den Löwen → ihn.',
      why: {
        ihm: 'ihm is the dative; füttern takes the accusative: ihn.',
        er: 'er is the subject form (nominative); the lion is the object here: ihn.',
      },
    },
  ),
  drill(
    'pron-dat',
    'A2',
    PRONOUNS,
    'Die Giraffe ist krank. Der Tierarzt hilft [ihr|sie|ihm].',
    'The giraffe is sick. The vet helps her.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'helfen takes the dative: der Giraffe → ihr.',
      why: {
        sie: 'sie is the accusative; helfen takes the dative: ihr.',
        ihm: 'ihm is masculine or neuter; die Giraffe is feminine: ihr.',
      },
    },
  ),
  drill(
    'pron-dat-pl',
    'B1',
    PRONOUNS,
    'Die Affen spielen. Ich gebe [ihnen|sie|ihn] Bananen.',
    'The monkeys are playing. I give them bananas.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'The one who receives is dative: den Affen → ihnen.',
      why: {
        sie: 'sie is the accusative; the ones who receive are dative: ihnen.',
        ihn: 'ihn is masculine singular; die Affen are plural: ihnen.',
      },
    },
  ),
  drill(
    'pron-thing',
    'A2',
    PRONOUNS,
    'Der Zaun ist kaputt. Wir reparieren [ihn|es|sie].',
    'The fence is broken. We repair it.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'A thing keeps its gender: der Zaun → ihn.',
      why: {
        es: 'es is for neuter nouns; der Zaun is masculine, even though it is a thing: ihn.',
        sie: 'sie is feminine or plural; der Zaun is masculine: ihn.',
      },
    },
  ),

  // ------------------------------------------------------------ possessives
  drill(
    'poss-sein',
    'A2',
    POSSESSIVES,
    'Der Affe spielt mit [seinem|ihrem|seinen] Ball.',
    'The monkey is playing with its ball.',
    {
      code: 'WRONG_ARTICLE',
      note: 'Owner der Affe → sein; mit + dative, der Ball → seinem.',
      why: {
        ihrem: 'ihr is for a female owner or several owners; der Affe: sein.',
        seinen: 'seinen is the masculine accusative; mit takes the dative: seinem.',
      },
    },
  ),
  drill(
    'poss-ihre',
    'A2',
    POSSESSIVES,
    'Die Pflegerin füttert [ihre|seine|ihren] Tiere.',
    'The keeper feeds her animals.',
    {
      code: 'WRONG_ARTICLE',
      note: 'Owner die Pflegerin → ihr; plural accusative → ihre.',
      why: {
        seine: 'sein is for a male or neuter owner; die Pflegerin: ihre.',
        ihren:
          'ihren is the masculine accusative or dative plural; die Tiere in the accusative: ihre.',
      },
    },
  ),
  drill(
    'poss-unser',
    'B1',
    POSSESSIVES,
    'Das ist [unser|unsere|unseren] neuer Elefant.',
    'This is our new elephant.',
    {
      code: 'WRONG_ARTICLE',
      note: 'After "Das ist" the nominative: der Elefant → unser.',
      why: {
        unsere: 'unsere is feminine or plural; der Elefant: unser.',
        unseren: 'unseren is the accusative; after "Das ist" comes the nominative: unser.',
      },
    },
  ),

  // ------------------------------------------------------------ two-way prepositions
  drill(
    'twoway-in-acc',
    'A2',
    TWO_WAY,
    'Wir bringen das Heu [in den|im|in die] Stall.',
    'We take the hay into the barn.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'bringen moves it somewhere (wohin?): in + accusative.',
      why: {
        im: 'im (in dem) says where something is; bringen moves it there (wohin?): in den.',
        'in die': 'die is feminine or plural; der Stall is masculine: in den.',
      },
    },
  ),
  drill(
    'twoway-in-dat',
    'A2',
    TWO_WAY,
    'Das Heu liegt schon [im|in den|ins] Stall.',
    'The hay is already in the barn.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'liegen says where (wo?): in + dative = im.',
      why: {
        'in den': 'in den is a direction (wohin?); liegen says where: im.',
        ins: 'ins (in das) is a direction, and neuter; der Stall, wo?: im.',
      },
    },
  ),
  drill(
    'twoway-neben',
    'B1',
    TWO_WAY,
    'Der Pinguin steht [neben dem|neben den|neben das] Wasser.',
    'The penguin is standing next to the water.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'stehen says where (wo?): neben + dative.',
      why: {
        'neben den': 'den is the masculine accusative or dative plural; das Wasser is neuter: dem.',
        'neben das': 'neben das is a direction (wohin?); stehen says where: dative.',
      },
    },
  ),
  drill(
    'twoway-legen',
    'B1',
    TWO_WAY,
    'Die Pflegerin legt den Fisch [auf den|auf dem|auf die] Tisch.',
    'The keeper puts the fish on the table.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'legen puts something somewhere (wohin?): auf + accusative.',
      why: {
        'auf dem': 'auf dem says where something is; legen puts it somewhere (wohin?): auf den.',
        'auf die': 'die is feminine or plural; der Tisch is masculine: auf den.',
      },
    },
  ),

  // ------------------------------------------------------------ reflexive verbs
  drill(
    'refl-sich',
    'B1',
    REFLEXIVE,
    'Die Kinder freuen [sich|sie|ihnen] auf die Fütterung.',
    'The children are looking forward to feeding time.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'sich freuen: for sie (plural) the pronoun is sich.',
      why: {
        sie: 'sie would mean other people; the pronoun points back to the children: sich.',
        ihnen: 'ihnen would mean other people; the pronoun points back to the children: sich.',
      },
    },
  ),
  drill(
    'refl-mich',
    'B1',
    REFLEXIVE,
    'Ich interessiere [mich|sich|mir] für Pinguine.',
    'I am interested in penguins.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'sich interessieren für: ich → mich.',
      why: {
        sich: 'sich is only for er/sie/es and sie/Sie; ich: mich.',
        mir: 'mir is the dative; with no other object the pronoun is accusative: mich.',
      },
    },
  ),
  drill(
    'refl-uns',
    'B1',
    REFLEXIVE,
    'Nach der Arbeit ruhen wir [uns|sich|unsere] aus.',
    'After work we take a rest.',
    {
      code: 'WRONG_CASE_ENDING',
      note: 'sich ausruhen: wir → uns.',
      why: {
        sich: 'sich is only for er/sie/es and sie/Sie; wir: uns.',
        unsere: 'unsere means "our" (a possessive); the reflexive pronoun for wir is uns.',
      },
    },
  ),

  // ------------------------------------------------------------ comparison
  drill(
    'comp-groesser',
    'A2',
    COMPARISON,
    'Der Elefant ist [größer|großer|größte] als das Nashorn.',
    'The elephant is bigger than the rhino.',
    {
      code: 'WRONG_FORM',
      note: 'Comparative: -er + als; groß takes an umlaut: größer.',
      why: {
        großer:
          'großer is an adjective ending (ein großer Löwe); the comparative has an umlaut: größer.',
        größte: 'größte is the superlative (der größte); comparing two with als: größer.',
      },
    },
  ),
  drill(
    'comp-am',
    'A2',
    COMPARISON,
    'Von allen Tieren ist die Giraffe [am größten|größer|am großten].',
    'Of all the animals the giraffe is the tallest.',
    {
      code: 'WRONG_FORM',
      note: 'Superlative: am …-sten (am größten).',
      why: {
        größer: 'größer compares two; "of all" needs the superlative: am größten.',
        'am großten': 'groß takes an umlaut here too: am größten.',
      },
    },
  ),
  drill(
    'comp-besser',
    'A2',
    COMPARISON,
    'Der Affe klettert [besser|güter|guter] als der Bär.',
    'The monkey climbs better than the bear.',
    {
      code: 'WRONG_FORM',
      note: 'gut is irregular: gut, besser, am besten.',
      why: {
        güter: 'gut is irregular: gut, besser, am besten.',
        guter:
          'guter is an adjective ending (ein guter Pfleger); the comparative of gut is besser.',
      },
    },
  ),
  drill(
    'comp-als',
    'A2',
    COMPARISON,
    'Der Gepard ist schneller [als|wie|dann] der Löwe.',
    'The cheetah is faster than the lion.',
    {
      code: 'WRONG_FORM',
      note: 'After a comparative: als. For the same: so … wie.',
      why: {
        wie: 'wie is for being the same (so schnell wie); after a comparative: als.',
        dann: 'dann means "then"; after a comparative: als.',
      },
    },
  ),

  // ------------------------------------------------------------ negation
  drill(
    'neg-keinen',
    'A2',
    NEGATION,
    'Heute haben die Löwen [keinen|nicht|keine] Hunger.',
    'Today the lions are not hungry.',
    {
      code: 'WRONG_FORM',
      note: 'A noun without an article is negated with kein: keinen Hunger.',
      why: {
        nicht: 'Hunger has no article here (Hunger haben), so it is negated with kein.',
        keine: 'der Hunger is masculine, in the accusative: keinen.',
      },
    },
  ),
  drill(
    'neg-nicht',
    'A2',
    NEGATION,
    'Wir füttern die Pinguine heute [nicht|keine|kein].',
    'We are not feeding the penguins today.',
    {
      code: 'WRONG_FORM',
      note: 'kein replaces ein or no article; with die … it is nicht.',
      why: {
        keine: 'die Pinguine already has an article; kein only replaces ein or no article: nicht.',
        kein: 'kein negates a noun; here the whole action is negated: nicht.',
      },
    },
  ),
  drill(
    'neg-keine',
    'A2',
    NEGATION,
    'Im Zoo gibt es noch [keine|nicht|keinen] Pinguine.',
    'There are no penguins in the zoo yet.',
    {
      code: 'WRONG_FORM',
      note: 'Pinguine without an article → keine Pinguine.',
      why: {
        nicht: 'Pinguine has no article here, so it is negated with kein: keine.',
        keinen: 'keinen is the masculine accusative singular; the plural is keine.',
      },
    },
  ),
];
