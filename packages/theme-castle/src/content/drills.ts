import type { ThemePackInput } from '@sprachzoo/core';

export type DrillInput = ThemePackInput['drills'] extends (infer D)[] | undefined ? D : never;

// Concept ids (defined by @sprachzoo/lang-de).
export const CASE = 'grammar.case';
export const N_DECL = 'grammar.n-declension';
export const TWO_WAY = 'grammar.two-way-prepositions';
export const PERFECT = 'grammar.perfect';
export const PRETERITE = 'grammar.preterite';
export const CONJ = 'grammar.conjugation';
export const SUBCLAUSE = 'syntax.subordinate-clauses';

const drill = (
  id: string,
  cefr: DrillInput['cefr'],
  concept: string,
  de: string,
  en: string,
  extra: Partial<Pick<DrillInput, 'slots' | 'code'>> & {
    note?: string;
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
    ? { why: Object.fromEntries(Object.entries(extra.why).map(([k, v]) => [k, { en: v }])) }
    : {}),
});

const buildings = {
  items: ['turm', 'mauer', 'tor', 'muehle', 'lager', 'kaserne', 'wachturm', 'marktplatz'],
};
const places = { items: ['stadt', 'burg', 'markt', 'tor', 'turm', 'kloster'] };
const weapons = { items: ['schwert', 'bogen', 'schild', 'waffe'] };
const people = { items: ['soldat', 'ritter', 'wache', 'moench', 'haendler', 'bauer'] };
const strongholds = { items: ['burg', 'stadt', 'festung', 'kloster', 'turm'] };
const shelters = { items: ['kaserne', 'burg', 'turm', 'lager', 'stadt'] };
const weakNouns = { items: ['soldat', 'bauer', 'bogenschuetze'] };

/**
 * Grammar in castle sentences, A2–B2: cases (the rival's outpost), two-way
 * prepositions (Burg Flusstal), subordinate clauses (Graufels), the Perfekt,
 * the Präteritum of the chronicle and Konjunktiv II of the rival's letters.
 */
export const drills: DrillInput[] = [
  // ------------------------------------------------------------ cases
  drill('c-acc-build', 'A2', CASE, 'Wir bauen [{b:acc.sg.def}].', 'We build the {b:sg}.', {
    slots: { b: buildings },
    note: 'bauen takes a direct object: accusative (den/die/das).',
  }),
  drill(
    'c-acc-defend',
    'A2',
    CASE,
    'Die Soldaten verteidigen [{p:acc.sg.def}].',
    'The soldiers defend the {p:sg}.',
    { slots: { p: places }, note: 'verteidigen takes the accusative: den (m), die (f), das (n).' },
  ),
  drill(
    'c-acc-enemy',
    'A2',
    CASE,
    'Ich sehe [einen|einem|ein] Feind am Tor.',
    'I see an enemy at the gate.',
    {
      code: 'WRONG_CASE_ENDING',
      why: {
        einem: 'einem is dative. sehen takes the accusative: einen Feind.',
        ein: 'Masculine nouns change in the accusative: ein → einen.',
      },
    },
  ),
  drill('c-dat-help', 'A2', CASE, 'Wir helfen [dem|den|der] Bauern.', 'We help the farmer.', {
    code: 'WRONG_CASE_ENDING',
    why: {
      den: 'helfen takes the dative: dem Bauern.',
      der: 'Bauer is masculine; the dative article is dem.',
    },
  }),
  drill(
    'c-dat-mit',
    'A2',
    CASE,
    'Der Ritter kämpft mit [{w:dat.sg.def}].',
    'The knight fights with the {w:sg}.',
    {
      slots: { w: weapons },
      note: 'mit always takes the dative: dem (m/n), der (f).',
    },
  ),
  drill(
    'c-dat-give',
    'A2',
    CASE,
    'Der Graf gibt [{p:dat.sg.def}] das Gold.',
    'The count gives the {p:sg} the gold.',
    { slots: { p: people }, note: 'geben: the one who receives is in the dative.' },
  ),
  drill(
    'c-gen-gate',
    'B1',
    CASE,
    'Das Tor [{c:gen.sg.def}] ist alt.',
    'The gate of the {c:sg} is old.',
    {
      slots: { c: strongholds },
      note: 'Whose gate? Genitive: des …s (m/n), der (f).',
    },
  ),
  drill(
    'c-gen-wall',
    'B1',
    CASE,
    'Die Mauer [der|die|den] Stadt ist hoch.',
    "The town's wall is high.",
    {
      code: 'WRONG_CASE_ENDING',
      why: {
        die: 'Whose wall? Genitive, feminine: der Stadt.',
        den: 'den is accusative or dative plural; here genitive feminine: der.',
      },
    },
  ),
  drill(
    'c-gen-wegen',
    'B2',
    CASE,
    'Wegen [des|dem|den] Angriffs bleiben wir in der Burg.',
    'Because of the attack we stay in the castle.',
    {
      code: 'WRONG_CASE_ENDING',
      why: {
        dem: 'wegen takes the genitive in written German: wegen des Angriffs.',
        den: 'den is accusative; wegen needs the genitive: des.',
      },
    },
  ),
  drill(
    'c-n-decl',
    'B1',
    N_DECL,
    'Der Graf lobt [{s:acc.sg.def}].',
    'The count praises the {s:sg}.',
    {
      slots: { s: weakNouns },
      note: 'Weak nouns (der Soldat, der Bauer) add -(e)n outside the nominative.',
    },
  ),

  // ------------------------------------------------------------ two-way prepositions
  drill(
    'c-tw-stand',
    'A2',
    TWO_WAY,
    'Die Wache steht vor [dem|das|den] Tor.',
    'The guard stands in front of the gate.',
    {
      code: 'WRONG_CASE_ENDING',
      why: {
        das: 'stehen answers wo? → dative: vor dem Tor.',
        den: 'Tor is neuter, and wo? needs the dative: dem.',
      },
    },
  ),
  drill(
    'c-tw-run',
    'A2',
    TWO_WAY,
    'Die Feinde laufen in [den|dem|der] Wald.',
    'The enemies run into the forest.',
    {
      code: 'WRONG_CASE_ENDING',
      why: {
        dem: 'laufen in answers wohin? → accusative: in den Wald.',
        der: 'Wald is masculine; wohin? needs the accusative: den.',
      },
    },
  ),
  drill(
    'c-tw-put',
    'B1',
    TWO_WAY,
    'Wir stellen den Turm auf [den|dem|der] Hügel.',
    'We put the tower on the hill.',
    {
      code: 'WRONG_CASE_ENDING',
      why: {
        dem: 'stellen is a movement (wohin?) → accusative: auf den Hügel.',
        der: 'Hügel is masculine; wohin? → den.',
      },
    },
  ),
  drill(
    'c-tw-sleep',
    'B1',
    TWO_WAY,
    'Die Soldaten schlafen in [{b:dat.sg.def}].',
    'The soldiers sleep in the {b:sg}.',
    { slots: { b: shelters }, note: 'Where? (wo?) → dative: in dem (im), in der.' },
  ),
  drill(
    'c-tw-go',
    'B1',
    TWO_WAY,
    'Die Soldaten gehen in [{b:acc.sg.def}].',
    'The soldiers go into the {b:sg}.',
    { slots: { b: shelters }, note: 'Where to? (wohin?) → accusative: in den, in die, in das.' },
  ),

  // ------------------------------------------------------------ Perfekt
  drill(
    'c-perf-haben',
    'A2',
    PERFECT,
    'Die Feinde [haben|sind|hatten] die Mauer angegriffen.',
    'The enemies have attacked the wall.',
    {
      code: 'WRONG_FORM',
      why: {
        sind: 'angreifen has an object; it forms the Perfekt with haben.',
        hatten: 'hatten would be the Plusquamperfekt. The Perfekt uses the present: haben.',
      },
    },
  ),
  drill(
    'c-perf-ieren',
    'A2',
    PERFECT,
    'Wir haben das Tor [repariert|gerepariert|reparieren].',
    'We have repaired the gate.',
    {
      code: 'WRONG_FORM',
      why: {
        gerepariert: 'Verbs on -ieren take no ge-: repariert.',
        reparieren: 'The Perfekt needs the participle: repariert.',
      },
    },
  ),
  drill(
    'c-perf-ritten',
    'B1',
    PERFECT,
    'Die Ritter sind in die Stadt [geritten|geritet|reiten].',
    'The knights have ridden into the town.',
    {
      code: 'WRONG_FORM',
      why: {
        geritet: 'reiten is irregular: geritten.',
        reiten: 'After sind the Perfekt needs the participle: geritten.',
      },
    },
  ),
  drill(
    'c-perf-tiles',
    'A2',
    PERFECT,
    'Die Arbeiter haben einen Turm gebaut.',
    'The workers have built a tower.',
  ),

  // ------------------------------------------------------------ Präteritum (the chronicle)
  drill(
    'c-pret-legten',
    'A2',
    PRETERITE,
    'Am dritten Tag [legten|legen|gelegt] wir eine neue Kachel.',
    'On the third day we laid a new tile.',
    {
      code: 'WRONG_FORM',
      why: {
        legen: 'legen is the present. The chronicle tells the past: legten.',
        gelegt: 'gelegt is the participle; without haben it needs the Präteritum: legten.',
      },
    },
  ),
  drill(
    'c-pret-bauten',
    'A2',
    PRETERITE,
    'Die Arbeiter [bauten|bauen|baute] einen Turm.',
    'The workers built a tower.',
    {
      code: 'WRONG_FORM',
      why: {
        bauen: 'bauen is the present; the past is bauten.',
        baute: 'baute is singular; die Arbeiter is plural: bauten.',
      },
    },
  ),
  drill(
    'c-pret-kamen',
    'B1',
    PRETERITE,
    'Im Winter [kamen|kommen|kam] die Räuber.',
    'In winter the robbers came.',
    {
      code: 'WRONG_FORM',
      why: {
        kommen: 'kommen is the present; the past of kommen is kamen.',
        kam: 'kam is singular; die Räuber is plural: kamen.',
      },
    },
  ),

  // ------------------------------------------------------------ subordinate clauses
  drill(
    'c-sub-weil',
    'B1',
    SUBCLAUSE,
    'Wir bauen eine Mauer, weil die Räuber kommen.',
    'We build a wall because the robbers are coming.',
  ),
  drill(
    'c-sub-dass',
    'B1',
    SUBCLAUSE,
    'Der Späher sagt, dass das Tor alt ist.',
    'The scout says that the gate is old.',
  ),
  drill(
    'c-sub-wenn',
    'B1',
    SUBCLAUSE,
    'Wenn die Stadt geschlossen ist, kommen mehr Händler.',
    'When the town is closed, more traders come.',
  ),
  drill(
    'c-sub-obwohl',
    'B2',
    SUBCLAUSE,
    'Die Burg hält, obwohl die Mauer beschädigt ist.',
    'The castle holds although the wall is damaged.',
  ),

  // ------------------------------------------------------------ Konjunktiv II (the rival's letters)
  drill(
    'c-konj-haetten',
    'B2',
    CONJ,
    'Wenn wir mehr Holz [hätten|haben|hatten], würden wir einen Turm bauen.',
    'If we had more wood, we would build a tower.',
    {
      code: 'WRONG_FORM',
      why: {
        haben: 'An unreal condition needs Konjunktiv II: hätten.',
        hatten: 'hatten is Präteritum; the condition is unreal: hätten.',
      },
    },
  ),
  drill(
    'c-konj-koenntet',
    'B2',
    CONJ,
    '[Könntet|Könnt|Konntet] Ihr uns helfen, edler Herr?',
    'Could you help us, noble lord?',
    {
      code: 'WRONG_FORM',
      why: {
        Könnt: 'A polite request uses Konjunktiv II: Könntet Ihr …?',
        Konntet: 'Konntet is Präteritum (could, in the past). Polite: Könntet.',
      },
    },
  ),
  drill(
    'c-konj-wuerde',
    'B2',
    CONJ,
    'Ich [würde|werde|wurde] jetzt gern angreifen.',
    'I would like to attack now.',
    {
      code: 'WRONG_FORM',
      why: {
        werde: 'werde is future. A wish needs würde.',
        wurde: 'wurde is Präteritum. A wish needs würde.',
      },
    },
  ),
];
