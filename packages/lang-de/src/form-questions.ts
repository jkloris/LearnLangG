import type { FormDistractor, FormQuestion, WordItem } from '@sprachzoo/core';
import { AUXILIARIES, auxOf, conjugateVerb, regularVerbForms } from './conjugation.js';
import {
  declineNoun,
  DEFINITE_ARTICLES,
  NounFeaturesSchema,
  type NounFeatures,
} from './declension.js';
import { GERMAN_CONCEPTS, GERMAN_GRAMMAR } from './concepts.js';
import { normalizeGerman } from './german-profile.js';

/**
 * Questions about the forms of a known word, each a short phrase with a gap:
 * nouns: plural (die [Löwen]), dative (mit [dem Löwen]), accusative of
 * masculine nouns (Ich sehe [den Löwen]), dative plural, genitive;
 * verbs: du / er forms, past participle, haben or sein, and the case the
 * verb takes (ich helfe [ihm]). Wrong choices say what they get wrong.
 */
export function germanFormQuestions(item: WordItem): FormQuestion[] {
  let questions: FormQuestion[] = [];
  if (item.tags.pos === 'noun') {
    const parsed = NounFeaturesSchema.safeParse(item.features);
    if (parsed.success) questions = nounQuestions(item, parsed.data);
  } else if (item.tags.pos === 'verb') {
    questions = verbQuestions(item);
  }
  return questions
    .map((q) => ({ ...q, distractors: distinct(q.answer, q.distractors) }))
    .filter((q) => q.distractors.length > 0);
}

/** Wrong answers that differ from the answer and from each other (ä ≡ ae). */
function distinct(answer: string, distractors: readonly FormDistractor[]): FormDistractor[] {
  const seen = new Set([normalizeGerman(answer).strict]);
  return distractors.filter((d) => {
    const key = normalizeGerman(d.text).strict;
    if (d.text.trim() === '' || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const en = (text: string): { en: string } => ({ en: text });

function wrong(
  text: string,
  code: FormDistractor['code'],
  concept: FormDistractor['concept'],
  why?: string,
): FormDistractor {
  return { text, code, concept, ...(why !== undefined ? { why: en(why) } : {}) };
}

/** The English meaning without "the" (lion), and its plural (lions). */
function meaning(item: WordItem): { sg: string; pl: string } {
  const forms = item.translationForms?.en;
  const first = (item.translations.en?.[0] ?? item.lemma).replace(/^(the|to) /u, '');
  return { sg: forms?.sg ?? first, pl: forms?.pl ?? forms?.sg ?? first };
}

/** The last a/o/u/au of the stem with an umlaut: Apfel → Äpfel, Zaun → Zäun. */
export function umlaut(word: string): string {
  const m = /^(.*)(au|a|o|u|A|O|U)([^aeiouäöü]*(?:e[lnr]?)?)$/u.exec(word);
  if (!m) return word;
  const tail = m[3] ?? '';
  let [, head = '', vowel = ''] = m;
  if (vowel === 'u' && /[aA]$/u.test(head)) {
    vowel = `${head.slice(-1)}u`;
    head = head.slice(0, -1);
  }
  const map: Readonly<Record<string, string>> = {
    a: 'ä',
    o: 'ö',
    u: 'ü',
    au: 'äu',
    A: 'Ä',
    O: 'Ö',
    U: 'Ü',
    Au: 'Äu',
  };
  return `${head}${map[vowel] ?? vowel}${tail}`;
}

/** How the plural is made from the singular, e.g. "umlaut + -er", or undefined. */
export function pluralPattern(lemma: string, plural: string): string | undefined {
  if (plural === lemma) return 'no ending: the plural looks like the singular';
  const changed = umlaut(lemma);
  const base = plural.startsWith(lemma)
    ? lemma
    : changed !== lemma && plural.startsWith(changed)
      ? changed
      : undefined;
  if (base === undefined) return undefined;
  const ending = plural.slice(base.length);
  return [base === lemma ? '' : 'umlaut', ending === '' ? '' : `-${ending}`]
    .filter((s) => s !== '')
    .join(' + ');
}

/** Plurals a learner might guess, most plausible first. */
function pluralGuesses(lemma: string): string[] {
  const u = umlaut(lemma);
  const umlauted = u === lemma ? [] : [u];
  if (lemma.endsWith('e'))
    return [`${lemma}n`, `${lemma}s`, lemma, ...umlauted.map((x) => `${x}n`)];
  if (/(el|er|en)$/u.test(lemma)) {
    const en = lemma.endsWith('en');
    return [en ? lemma.slice(0, -1) : `${lemma}n`, lemma, `${lemma}s`, ...umlauted];
  }
  if (/[aiouyéä]$/u.test(lemma)) return [`${lemma}s`, `${lemma}en`, lemma];
  return [
    `${lemma}e`,
    `${lemma}en`,
    `${lemma}s`,
    ...umlauted.flatMap((x) => [`${x}e`, `${x}er`]),
    `${lemma}er`,
    lemma,
  ];
}

const PLURAL_RULES =
  'Plurals are learned with the noun. Rough guides: most feminine nouns take -(e)n ' +
  '(die Giraffen); many masculine nouns take -e, often with an umlaut; many short ' +
  'neuter nouns take -er with an umlaut (die Nashörner); -s after a vowel and in ' +
  'foreign words (die Zebras).';

function nounQuestions(item: WordItem, features: NounFeatures): FormQuestion[] {
  const { gender, plural } = features;
  const d = declineNoun(item, features);
  const cite = d.cite ?? item.lemma;
  const { sg, pl } = meaning(item);
  const lemma = item.lemma;
  const art = DEFINITE_ARTICLES[gender];
  const weak = gender !== 'f' && d['acc.sg'] !== lemma;
  const caseConcept = weak ? GERMAN_GRAMMAR.nDeclension : GERMAN_GRAMMAR.case;
  const CASE = 'WRONG_CASE_ENDING' as const;
  const weakWhy = `${lemma} is an n-noun: outside the nominative singular it ends in -${
    d['acc.sg']?.endsWith('en') ? 'en' : 'n'
  } (den/dem/des ${d['acc.sg'] ?? ''}).`;
  const out: FormQuestion[] = [];

  if (plural !== null) {
    const pattern = pluralPattern(lemma, plural);
    out.push({
      key: 'plural',
      cue: en(`The plural of ${cite} (${sg} → ${pl})`),
      before: 'die ',
      after: '',
      answer: plural,
      distractors: pluralGuesses(lemma).map((g) =>
        wrong(g, 'WRONG_PLURAL', GERMAN_CONCEPTS.plural),
      ),
      concept: GERMAN_CONCEPTS.plural,
      note: en(`${cite} → die ${plural}${pattern ? ` (${pattern})` : ''}. ${PLURAL_RULES}`),
    });
  }

  const dat = d['dat.sg.def'];
  if (dat !== undefined) {
    const distractors = [
      wrong(
        `${art.nom} ${lemma}`,
        CASE,
        GERMAN_GRAMMAR.case,
        `${art.nom} ${lemma} is the nominative (the subject); mit always takes the dative.`,
      ),
      ...(weak ? [wrong(`dem ${lemma}`, CASE, GERMAN_GRAMMAR.nDeclension, weakWhy)] : []),
      ...(gender === 'f'
        ? [
            wrong(
              `dem ${lemma}`,
              'WRONG_ARTICLE',
              GERMAN_CONCEPTS.gender,
              `${lemma} is feminine: the dative article is der.`,
            ),
          ]
        : gender === 'n'
          ? [
              wrong(
                `der ${lemma}`,
                'WRONG_ARTICLE',
                GERMAN_CONCEPTS.gender,
                `der is the dative of feminine nouns; ${lemma} is neuter: dem.`,
              ),
            ]
          : []),
      ...(d['acc.sg.def'] !== undefined && gender === 'm'
        ? [
            wrong(
              d['acc.sg.def'],
              CASE,
              GERMAN_GRAMMAR.case,
              `${d['acc.sg.def']} is the accusative; mit takes the dative.`,
            ),
          ]
        : []),
      ...(d['dat.pl.def'] !== undefined
        ? [
            wrong(
              d['dat.pl.def'],
              'WRONG_PLURAL',
              GERMAN_CONCEPTS.plural,
              `${d['dat.pl.def']} is the plural.`,
            ),
          ]
        : []),
    ];
    out.push({
      key: 'dat.sg',
      cue: en(`Dative singular of ${cite}: mit … (with the ${sg})`),
      before: 'mit ',
      after: '',
      answer: dat,
      distractors,
      concept: caseConcept,
      note: en(
        `mit always takes the dative: dem (masculine, neuter), der (feminine), den …n (plural).${
          weak ? ` ${weakWhy}` : ''
        }`,
      ),
    });
  }

  const acc = d['acc.sg.def'];
  if (gender === 'm' && acc !== undefined) {
    out.push({
      key: 'acc.sg',
      cue: en(`Accusative of ${cite}: Ich sehe … (I see the ${sg})`),
      before: 'Ich sehe ',
      after: '.',
      answer: acc,
      distractors: [
        wrong(
          `der ${lemma}`,
          CASE,
          GERMAN_GRAMMAR.case,
          `der ${lemma} is the nominative; what you see is the object: accusative den.`,
        ),
        ...(weak ? [wrong(`den ${lemma}`, CASE, GERMAN_GRAMMAR.nDeclension, weakWhy)] : []),
        ...(dat !== undefined
          ? [
              wrong(
                dat,
                CASE,
                GERMAN_GRAMMAR.case,
                `${dat} is the dative; sehen takes the accusative.`,
              ),
            ]
          : []),
        wrong(
          `das ${lemma}`,
          'WRONG_ARTICLE',
          GERMAN_CONCEPTS.gender,
          `${lemma} is masculine (${cite}).`,
        ),
      ],
      concept: caseConcept,
      note: en(
        `Only masculine nouns change their article in the accusative: der → den (ein → einen).${
          weak ? ` ${weakWhy}` : ''
        }`,
      ),
    });
  }

  const datPl = d['dat.pl.def'];
  if (plural !== null && datPl !== undefined) {
    const addsN = d['dat.pl'] !== plural;
    out.push({
      key: 'dat.pl',
      cue: en(`Dative plural of ${cite}: mit … (with the ${pl})`),
      before: 'mit ',
      after: '',
      answer: datPl,
      distractors: [
        ...(addsN
          ? [
              wrong(
                `den ${plural}`,
                CASE,
                GERMAN_GRAMMAR.case,
                `In the dative plural the noun itself takes -n: den ${d['dat.pl'] ?? ''}.`,
              ),
            ]
          : []),
        wrong(
          `die ${plural}`,
          CASE,
          GERMAN_GRAMMAR.case,
          `die ${plural} is the nominative or accusative plural; mit needs the dative: den.`,
        ),
        wrong(
          `dem ${d['dat.pl'] ?? plural}`,
          'WRONG_PLURAL',
          GERMAN_CONCEPTS.plural,
          'dem is singular; the dative plural article is den.',
        ),
        wrong(
          `der ${plural}`,
          CASE,
          GERMAN_GRAMMAR.case,
          'der is the genitive plural; mit needs the dative: den.',
        ),
      ],
      concept: GERMAN_GRAMMAR.case,
      note: en(
        'Dative plural: the article is den and the noun adds -n, unless its plural already ends in -n or -s (den Tigern, den Löwen, den Zebras).',
      ),
    });
  }

  const gen = d['gen.sg.def'];
  if (gen !== undefined && plural !== null) {
    out.push({
      key: 'gen.sg',
      cue: en(`Genitive of ${cite}: wegen … (because of the ${sg})`),
      before: 'wegen ',
      after: '',
      answer: gen,
      distractors: [
        ...(gender !== 'f' && d['gen.sg'] !== lemma
          ? [
              wrong(
                `des ${lemma}`,
                CASE,
                caseConcept,
                weak
                  ? weakWhy
                  : `Masculine and neuter nouns add -s or -es in the genitive: ${gen}.`,
              ),
            ]
          : []),
        ...(dat !== undefined
          ? [
              wrong(
                dat,
                CASE,
                GERMAN_GRAMMAR.case,
                `${dat} is the dative; wegen takes the genitive.`,
              ),
            ]
          : []),
        ...(gender === 'f'
          ? [
              wrong(
                `des ${lemma}`,
                'WRONG_ARTICLE',
                GERMAN_CONCEPTS.gender,
                `${lemma} is feminine: the genitive article is der.`,
              ),
              wrong(
                `die ${lemma}`,
                CASE,
                GERMAN_GRAMMAR.case,
                `die ${lemma} is the nominative or accusative; wegen takes the genitive: der.`,
              ),
            ]
          : [
              wrong(
                `der ${d['gen.sg'] ?? lemma}`,
                'WRONG_ARTICLE',
                GERMAN_CONCEPTS.gender,
                `der is the feminine genitive; ${lemma} takes des.`,
              ),
            ]),
      ],
      concept: caseConcept,
      note: en(
        'wegen takes the genitive: des …(e)s (masculine, neuter), der (feminine, plural). In everyday speech many people use the dative instead.',
      ),
    });
  }
  return out;
}

const PERSON_NAMES = { '1sg': 'ich', '2sg': 'du', '3sg': 'er', '1pl': 'wir' } as const;

function verbQuestions(item: WordItem): FormQuestion[] {
  const forms = conjugateVerb(item);
  const regular = regularVerbForms(item);
  const lemma = item.lemma;
  const prefix = item.features.prefix ?? '';
  const after = prefix === '' ? '' : ` ${prefix}`;
  const { sg: sense } = meaning(item);
  const modal = item.tags.concepts.includes(GERMAN_GRAMMAR.modalVerbs);
  const CONJ = 'WRONG_CONJUGATION' as const;
  const conj = GERMAN_CONCEPTS.conjugation;
  const out: FormQuestion[] = [];
  const f = (k: string): string => forms[k] ?? '';
  const vowelChange = f('pres.3sg') !== regular['pres.3sg'];

  const ENDINGS = 'Present tense endings: ich -e, du -st, er/sie/es -t, wir -en, ihr -t, sie -en.';
  const presNote = modal
    ? `${lemma} is a modal verb: ich and er have the same form with no ending (er ${f('pres.3sg')}).`
    : vowelChange
      ? `${lemma} changes its stem vowel with du and er/sie/es: du ${f('pres.2sg')}, er ${f('pres.3sg')}. ${ENDINGS}`
      : ENDINGS;

  for (const person of ['2sg', '3sg'] as const) {
    const answer = f(`pres.${person}`);
    const pronoun = PERSON_NAMES[person];
    const other = person === '2sg' ? '3sg' : '2sg';
    const reg = regular[`pres.${person}`];
    out.push({
      key: `pres.${person}`,
      cue: en(`Present tense of ${lemma} (to ${sense}): ${pronoun} …${after}`),
      before: `${pronoun} `,
      after,
      answer,
      distractors: [
        ...(reg !== undefined && reg !== answer
          ? [wrong(reg, CONJ, conj, `${lemma} is irregular: ${pronoun} ${answer}.`)]
          : []),
        wrong(f(`pres.${other}`), CONJ, conj, `That is the ${PERSON_NAMES[other]} form.`),
        wrong(f('pres.1sg'), CONJ, conj, 'That is the ich form.'),
        wrong(f('pres.1pl'), CONJ, conj, 'That is the wir / sie / infinitive form.'),
      ],
      concept: conj,
      note: en(presNote),
    });
  }

  if (modal) return out;

  const aux = auxOf(item);
  const helper = AUXILIARIES[aux]['3sg'];
  const part = f('part');
  const base = prefix !== '' && lemma.startsWith(prefix) ? lemma.slice(prefix.length) : lemma;
  const regPart = regular.part ?? part;
  const strong = !part.endsWith('t');
  const noGe = !part.slice(prefix.length).startsWith('ge');
  const partRules =
    'Regular verbs: ge-…-t (gefüttert). Irregular verbs: ge-…-en, often with a vowel change (getrunken). ' +
    'No ge- for verbs on -ieren and with be-, ver-, er-, ent-, zer-, emp-, miss- (repariert, untersucht). ' +
    'Separable verbs put ge- after the prefix (aufgeräumt).';
  out.push({
    key: 'part',
    cue: en(`Perfekt of ${lemma} (to ${sense}): er ${helper} …`),
    before: `er ${helper} `,
    after: '',
    answer: part,
    distractors: [
      ...(regPart !== part
        ? [
            wrong(
              regPart,
              CONJ,
              GERMAN_GRAMMAR.perfect,
              `${lemma} is irregular: its participle is ${part}.`,
            ),
          ]
        : []),
      ...(noGe
        ? []
        : strong
          ? [
              wrong(
                `${prefix}ge${base}`,
                CONJ,
                GERMAN_GRAMMAR.perfect,
                `${lemma} changes its vowel in the participle: ${part}.`,
              ),
            ]
          : [
              wrong(
                `${prefix}ge${base}`,
                CONJ,
                GERMAN_GRAMMAR.perfect,
                `${lemma} is regular: ge-…-t (${part}).`,
              ),
            ]),
      ...(prefix !== ''
        ? [
            wrong(
              `ge${prefix}${part.slice(prefix.length + 2)}`,
              CONJ,
              GERMAN_GRAMMAR.separableVerbs,
              `With separable verbs ge- goes after the prefix: ${part}.`,
            ),
          ]
        : noGe
          ? [
              wrong(
                `ge${part}`,
                CONJ,
                GERMAN_GRAMMAR.perfect,
                `Verbs on -ieren and with be-, ver-, er-, ent-, zer-, emp-, miss- take no ge-: ${part}.`,
              ),
            ]
          : strong
            ? []
            : [
                wrong(
                  part.slice(2),
                  CONJ,
                  GERMAN_GRAMMAR.perfect,
                  `The participle needs ge-: ${part}.`,
                ),
              ]),
      wrong(
        lemma,
        CONJ,
        GERMAN_GRAMMAR.perfect,
        'The Perfekt needs the past participle, not the infinitive.',
      ),
    ],
    concept: GERMAN_GRAMMAR.perfect,
    note: en(partRules),
  });

  const seinWhy = `${lemma} takes sein: it means moving from one place to another (or a change of state).`;
  const habenWhy = `Most verbs, including ${lemma}, take haben in the Perfekt.`;
  out.push({
    key: 'aux',
    cue: en(`Perfekt of ${lemma}: haben or sein? er … ${part}`),
    before: 'er ',
    after: ` ${part}`,
    answer: helper,
    distractors: [
      aux === 'sein'
        ? wrong('hat', CONJ, GERMAN_GRAMMAR.perfect, seinWhy)
        : wrong('ist', CONJ, GERMAN_GRAMMAR.perfect, habenWhy),
      wrong(
        aux === 'sein' ? 'sind' : 'haben',
        CONJ,
        conj,
        'That is the plural form; er needs the 3rd person singular.',
      ),
    ],
    concept: GERMAN_GRAMMAR.perfect,
    note: en(
      'The Perfekt is haben or sein + past participle. sein for moving from one place to another (laufen, schwimmen, klettern) and changes of state; haben for everything else.',
    ),
  });

  const governs = item.features.governs;
  if (governs != null && governs !== 'acc') {
    const ich = f('pres.1sg');
    const [first = '', second] = governs.split('+');
    const prep = first !== 'dat' && first !== 'acc' ? first : undefined;
    const kase = prep !== undefined ? second : 'dat';
    const answer = kase === 'acc' ? 'ihn' : 'ihm';
    const caseName = kase === 'acc' ? 'accusative' : 'dative';
    const rule =
      governs === 'dat+acc'
        ? `${lemma} + dative (the person) + accusative (the thing): ich ${ich} es ihm${after}.`
        : prep !== undefined
          ? `${lemma} ${prep} + ${caseName}: ich ${ich} ${prep} ${answer}${after}.`
          : `${lemma} takes the dative: ich ${ich} ihm${after}.`;
    out.push({
      key: 'governs',
      cue: en(
        `${lemma} (to ${sense}): which form of er? ich ${ich} ${governs === 'dat+acc' ? 'es ' : prep !== undefined ? `${prep} ` : ''}…${after}`,
      ),
      before: `ich ${ich} ${governs === 'dat+acc' ? 'es ' : prep !== undefined ? `${prep} ` : ''}`,
      after,
      answer,
      distractors: [
        wrong(
          answer === 'ihm' ? 'ihn' : 'ihm',
          'WRONG_CASE_ENDING',
          GERMAN_GRAMMAR.verbCases,
          rule,
        ),
        wrong(
          'er',
          'WRONG_CASE_ENDING',
          GERMAN_GRAMMAR.case,
          'er is the nominative: the subject, not the object.',
        ),
        wrong('sein', 'UNKNOWN_WORD', GERMAN_GRAMMAR.case, 'sein means "his" (a possessive).'),
      ],
      concept: GERMAN_GRAMMAR.verbCases,
      note: en(`${rule} er → ihn (accusative), ihm (dative).`),
    });
  }
  return out;
}
