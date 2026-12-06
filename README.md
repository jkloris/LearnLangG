# LearnLangG (working title)

A browser management game (zoo tycoon) in which the player learns German by playing.
Understanding German makes you play better; it never blocks basic play.

> Status: **M0–M6 done.** Playable: build a zoo on a Phaser map; every building, animal and
> feeding starts a short German minigame whose score sets quality; German events need the
> right reaction (reading comprehension); orders are German sentences built from word
> tiles (right = now, small slip = later, wrong word = misunderstood); the Academy drills
> due and weak words; Progress shows mastery, weak spots, unlocks and exports weak words
> as CSV. Everything adapts to what you know and is saved in the browser.

## Play

```
npm install
npm start          # builds the packages, then serves the app on http://localhost:4200
```

## Layout

```
packages/
  core/        Pure TypeScript engine: no DOM, no rendering, no German. Fully unit-tested.
               language/   items, exercise contract, grading types, LanguageProfile interface
               exercises/  translate-word, article-picker, reading-comprehension, sentence-builder
               learner/    answer log, FSRS scheduler adapter, learner model, weakness service
               engine/     LanguageEngine facade (create → grade → log → learn)
               theme/      pack schema, validation, templates, unlock rules, LoadedTheme
               game/       state, rules reducer (actions, ticks, economy, events), commands,
                           saves, Game facade
  lang-de/     German LanguageProfile: articles, umlaut/ß equivalences, noun capitalisation,
               declension tables, case-aware wrong-form detection
  theme-zoo/   Zoo pack: 84 items in 6 vocab sets, 6 animals, 4 structures, 3 resources,
               17 event templates, 5 commands, 5 unlock rules. CONTENT.md = generated review sheet.
apps/
  web/         Angular 21 app + Phaser 4 map: renders state, dispatches actions, hosts minigames
```

Dependency direction: `apps → theme-* → lang-* → core`. Core imports nothing from the
workspace. See [ARCHITECTURE.md](ARCHITECTURE.md) for the design and decision log.

## Requirements

Node ≥ 22.12, npm ≥ 10. (Angular 22 would need Node ≥ 22.22.3; see ADR-002.)

## Scripts

| Command              | What it does                                           |
| -------------------- | ------------------------------------------------------ |
| `npm install`        | Install all workspaces                                 |
| `npm start`          | Build packages and serve the app (Angular dev server)  |
| `npm run build`      | Build all packages (`tsc -b`) and the app              |
| `npm test`           | Run all tests once (Vitest, against sources)           |
| `npm run test:watch` | Tests in watch mode                                    |
| `npm run lint`       | ESLint (type-aware, layer boundaries) + Prettier check |
| `npm run format`     | Prettier write                                         |
| `npm run dev`        | `tsc -b --watch` (rebuild packages while serving)      |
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
