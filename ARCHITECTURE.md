# Architecture

## Layers

| Layer          | Package(s)           | May import       | Contains                                                                 |
| -------------- | -------------------- | ---------------- | ------------------------------------------------------------------------ |
| core           | `@sprachzoo/core`    | zod, ts-fsrs     | Generic simulation + language engine + learner model. No German, no DOM. |
| language packs | `@sprachzoo/lang-*`  | core             | One `LanguageProfile` per target language (grammar/orthography rules).   |
| theme packs    | `@sprachzoo/theme-*` | core, its lang-* | Themed content: vocabulary, entities, events, unlocks, assets.           |
| app            | `apps/web` (M3)      | everything       | Angular UI + Phaser view. Dispatches actions, renders state; no rules.   |

Enforcement: package dependencies, TS project references, and `no-restricted-imports`
rules per layer in `eslint.config.js`. The ESLint rule is the hard guard: npm hoists
workspace packages, so TypeScript alone would let core resolve a language pack.

## Language engine flow

```
LearningItem ──ExerciseType.generate──▶ Exercise ──(player answers)──▶ ExerciseType.grade
                                                                          │
                                         GradeResult {verdict, score, severity, errors[], assessedConcepts}
                                                                          │
                                LanguageEngine.submit ──▶ AnswerRecord ──▶ AnswerLog.append
                                                                          └──▶ LearnerModel.apply
                                                                                 ├─ FSRS card per item
                                                                                 └─ weakness buckets per key
WeaknessService ◀── reads LearnerModel ── getDueItems / getWeakestConcepts / pickItemsForContext
```

## Decision log

### ADR-001 Monorepo: npm workspaces + TS project references

npm workspaces (pnpm not installed, nothing here needs it). `tsc -b` builds packages in
dependency order with `moduleResolution: Bundler`, because every consumer is a bundler
(Vite/Angular). Vitest runs on sources via path aliases, so tests need no build. Strict TS
plus `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.

### ADR-002 Tool versions

TypeScript **6.0**, not 7: typescript-eslint 8 supports `<6.1`. **ts-fsrs 5.4**, not 6:
v6 requires Node 24 and we target Node 22. Revisit both in M3 together with Angular's
TypeScript range. Zod 4, Vitest 5, ESLint 10 (flat config).

### ADR-003 Language profiles are their own layer

German grammar (articles, ä≡ae, ß≡ss, noun capitalisation, plurals) is neither generic
engine code nor zoo content. Core defines `LanguageProfile`; `lang-de` implements it. A
castle theme reuses `lang-de`, and another target language means a new `lang-*` package.
Core tests use an invented toy language (`core/src/testing/toy-language.ts`).

### ADR-004 Grading pipeline and policy

Translate-word grading order (first match wins for the word itself):

1. exact match with the target or a synonym (another item with the same base translation)
2. a known wrong form of the target (plural) → `WRONG_PLURAL`
3. another known word → `UNKNOWN_WORD` + `confusedWith` (checked before typos, so a
   near-identical other word is a confusion, not a typo)
4. near miss on the target: dropped diacritic → `SPELLING_MINOR` (concept
   `orthography.umlaut`); edit distance ≤ 1 (4–6 letters) / ≤ 2 (7+), none under 4 letters,
   → `SPELLING_MINOR` (concept `orthography.spelling`)
5. otherwise `UNKNOWN_WORD`

Then, if the word was recognised: casing (`CAPITALISATION`), article (`MISSING_ARTICLE` /
`WRONG_ARTICLE`). Errors stack; severity = worst; score = 1 − 0.25 per minor error (0 on major).

German equivalences (fully correct): ä/ö/ü ≡ ae/oe/ue, ß ≡ ss, any casing of articles,
NFC/NFD, surrounding whitespace and punctuation. A lowercase noun is a **minor** error.
Severity is a per-exercise-type table: a wrong article is minor in translate-word but major
in article-picker, where gender is the only thing tested.

### ADR-005 Event-sourced learner model

The answer log is the source of truth. `LearnerModel.apply` is deterministic, so
`LearnerModel.replay(log)` rebuilds identical state; snapshots (Zod-validated JSON) are a
cache. Grading/rating changes can be re-applied to history. Records must be applied in
timestamp order. Records for items no longer in the content are skipped.

### ADR-006 FSRS rating from answers

Per item, from the errors attributed to it: major → Again; minor or any hint → Hard;
clean → Good, or Easy if at/under a per-exercise-type time threshold (translate-word:
4 s; article-picker never gives Easy, since a 1-in-3 guess shouldn't earn long intervals).
Fuzz is off by default for reproducibility. ts-fsrs is wrapped behind `Scheduler`; cards are
stored as plain JSON (`CardState`, epoch ms), without the deprecated `elapsed_days`.

### ADR-007 Mastery

`mastery = R(now) × min(1, stability / 21 days)`; unseen = 0; a set's mastery is the mean
over its items. Retrievability alone would call a word seen once an hour ago "mastered".

### ADR-008 Weakness statistics

Per item per answer, observations go into day buckets keyed by `topic:<t>`,
`concept:<c>`, and `concept:<c>|topic:<t>` (e.g. "gender of food nouns"). The
denominator is the exercise's `assessedConcepts`, so a concept only counts as attempted
when the exercise really tested it. Error rate = decay-weighted (14-day half-life),
smoothed with a prior (20 % worth 2 attempts). Trend = last 7 days − days 7–28 (null if
fewer than 3 attempts in either window). `pickItemsForContext` mixes due / weak / new items
by per-context ratios (largest-remainder split, shortfalls filled from other buckets, CEFR
cap for new items derived from difficulty, final order shuffled with the injected RNG).

### ADR-009 Inflection: irregular forms stored, regular forms derived (revised in M2)

Event templates reference named forms: `{animal:dat.pl.def}` → "den Löwen". Core never
inflects; it asks `LanguageProfile.inflect(item)`. `lang-de` derives what is mechanical
(article tables, dat. pl. _-n_, plural = `features.plural`), and packs store only what is
irregular: n-declension singulars (`acc.sg`/`dat.sg`/`gen.sg` = _Löwen_) and masc./neuter
genitives (_des Pinguins_), which have no safe rule. Originally the plan was to store every
form. Deriving the article tables removes ~8 hand-written strings per noun without adding
guesswork, and nothing ambiguous is generated. Safety net: load-time validation renders
every template form for **every** possible slot filler in both languages, and
`npm run content:report -w @sprachzoo/theme-zoo` writes `CONTENT.md` (all forms + sample
events) for native-speaker review.

Base-language (English) forms for translations live in `WordItem.translationForms`
(`{ en: { sg: 'lion', pl: 'lions' } }`).

### ADR-010 `apps/web` is created in M3

M0/M1 have no UI. Generating the Angular app when it's needed avoids carrying an unused
dependency tree and an outdated skeleton.

### ADR-011 Theme pack structure

A pack (`ThemePackSchema`) holds: items, vocab sets, resources, structures, agents
(generic `role`: animal / visitor / staff), event templates, unlock rules, assets
(placeholder shapes or images) and free-form balancing numbers. Every entity is named by a
learning item, so entity names are vocabulary too.

Event templates have slots filled from a vocab set or an explicit item list (e.g. only
mass-noun foods for "mehr {food}"). Reactions carry base-language labels (may use slots)
and an `appropriate` flag that is fixed or depends on a slot's filler (feed when the mood
is _hungrig_, call the vet when _krank_): this is what the reading-comprehension check
(M3) grades. Validation requires every possible filler to leave at least one appropriate
reaction. Effects are `resource:<id>`, `slot:<slot>.<stat>`, `global:<stat>` strings;
only references are validated now, and the simulation gives them meaning in M4.

Unlock rules: all conditions of a rule must hold; an entity is unlocked if any rule
naming it holds; entities named by no rule start unlocked. Conditions: vocab-set mastery,
resource amount, structure count. `ruleStatus` reports progress per condition for the UI.

`loadTheme(input, profile)` validates and returns a `LoadedTheme` (lookups,
`instantiateEvent`, `displayName`, `setMastery`, `unlocked`).

### ADR-012 Theme packs depend on their language pack

`theme-zoo` depends on `lang-de` and exports `loadZooTheme()`. A pack's content only
makes sense for one target language, so the dependency is real. Core still knows neither.

## Known limitations

- Masculine/neuter genitive singular exists only where stored (animals have it). A
  template using `gen.sg` with another slot filler fails validation, so this can't
  break silently.
- Event slot fillers are only constrained by set/list. Which animal gets which food
  ("die Löwen möchten mehr Fleisch") is the simulation's job (M4: bind from `consumes`).
- Reaction labels exist only in the base language.
- Translate-word supports word items only; phrases come with the sentence builder (M6).
- German item validation only knows nouns' features so far; verbs/adjectives get
  feature schemas when exercises need them.
