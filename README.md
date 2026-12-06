# LearnLangG (working title)

A browser management game (zoo tycoon) in which the player learns German by playing.
Understanding German makes you play better; it never blocks basic play.

> Status: **M0 (scaffold), M1 (language engine + learner model) and M2 (theme packs + zoo
> content) done.** No UI yet.

## Layout

```
packages/
  core/        Pure TypeScript engine: no DOM, no rendering, no German. Fully unit-tested.
               language/   items, exercise contract, grading types, LanguageProfile interface
               exercises/  translate-word, article-picker
               learner/    answer log, FSRS scheduler adapter, learner model, weakness service
               engine/     LanguageEngine facade (create → grade → log → learn)
               theme/      pack schema, validation, templates, unlock rules, LoadedTheme
  lang-de/     German LanguageProfile: articles, umlaut/ß equivalences, noun capitalisation,
               declension tables, case-aware wrong-form detection
  theme-zoo/   Zoo pack: 84 items in 6 vocab sets, 6 animals, 4 structures, 3 resources,
               17 event templates, 5 unlock rules. CONTENT.md = generated review sheet.
apps/
  web/         Angular + Phaser app (created in M3)
```

Dependency direction: `apps → theme-* → lang-* → core`. Core imports nothing from the
workspace. See [ARCHITECTURE.md](ARCHITECTURE.md) for the design and decision log.

## Requirements

Node ≥ 22.12, npm ≥ 10.

## Scripts

| Command              | What it does                                           |
| -------------------- | ------------------------------------------------------ |
| `npm install`        | Install all workspaces                                 |
| `npm run build`      | Type-check and build all packages (`tsc -b`)           |
| `npm test`           | Run all tests once (Vitest, against sources)           |
| `npm run test:watch` | Tests in watch mode                                    |
| `npm run lint`       | ESLint (type-aware, layer boundaries) + Prettier check |
| `npm run format`     | Prettier write                                         |
| `npm run dev`        | `tsc -b --watch` (becomes the app dev server in M3)    |
| `npm run check`      | build + lint + test, for CI                            |

## Using the language engine (sketch)

```ts
import {
  createArticlePicker,
  createFsrsScheduler,
  createRng,
  createTranslateWord,
  ExerciseRegistry,
  InMemoryAnswerLog,
  ItemIndex,
  LanguageEngine,
  LearnerModel,
  sequentialIds,
  systemClock,
  TRANSLATE_WORD,
  WeaknessService,
  itemId,
} from '@sprachzoo/core';
import { germanProfile } from '@sprachzoo/lang-de';

const items = new ItemIndex(pack.items);
const model = new LearnerModel({ items, scheduler: createFsrsScheduler() });
const engine = new LanguageEngine({
  env: { target: germanProfile, baseLang: 'en', items },
  registry: new ExerciseRegistry().register(createTranslateWord()).register(createArticlePicker()),
  log: new InMemoryAnswerLog(),
  model,
  clock: systemClock,
  rng: createRng(seed),
  exerciseIds: sequentialIds('ex'),
  recordIds: sequentialIds('rec'),
});

const ex = engine.createExercise(TRANSLATE_WORD, itemId('loewe'), 0.5); // "the lion"
const { grade } = await engine.submit({
  exercise: ex,
  response: 'die Löwe',
  context: 'minigame',
  responseTimeMs: 4200,
});
// grade.verdict === 'partial', grade.errors[0].code === 'WRONG_ARTICLE', severity 'minor'

const weakness = new WeaknessService({ model, items, clock: systemClock, rng: createRng(seed) });
weakness.pickItemsForContext('academy', 0.3, { limit: 10 });
weakness.getWeakestConcepts(5); // e.g. concept:grammar.gender|topic:food
```
