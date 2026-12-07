# LearnLangG (working title)

A browser management game (zoo tycoon) in which the player learns German by playing.
Understanding German makes you play better; it never blocks basic play.

> Status: **M0–M7 done.** Playable: build a zoo on a Phaser map. Each day starts with a
> **morning briefing**: the keepers report in German what needs doing, the director writes
> a German letter with the day's goal (and reward), and you give the day's orders. Nothing
> happens by itself: feeding, water, cleaning, the vet, toys and quiet are **orders**,
> German sentences built from word tiles (right = now, small slip = later, wrong word =
> misunderstood), limited by your keepers' working time. Orders rise from A1 to B1 with
> your level (dative and genitive, adjective endings, separable verbs, modal verbs,
> weil/dass/damit). Events offer German replies: pick the fitting one, then **say it**;
> how well you say it decides how well it works. Visitors **ask the way**, and you answer
> with a preposition phrase that matches the map ("links neben dem Gehege der Löwen").
> New words get a short quiz (rotating types: word choice, gap fill, article, translation);
> words you know are not quizzed again. The Academy has vocabulary and **grammar** sessions
> (cases, articles, prepositions, adjective endings, verb forms, separable verbs, word
> order), weighted towards your weak spots. Progress shows mastery, weak spots and
> unlocks, and exports weak words as CSV. Content starts at A2/B1. Everything is saved in
> the browser.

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
               exercises/  translate-word, article-picker, word-choice, gap-fill, reading-comprehension,
                           sentence-builder
               learner/    answer log, FSRS scheduler adapter, learner model, weakness service
               engine/     LanguageEngine facade (create → grade → log → learn)
               theme/      pack schema, validation, templates, unlock rules, LoadedTheme
               game/       state, rules reducer (actions, ticks, economy, events, care, goals,
                           questions), commands, sentences, daily (briefing, directions),
                           saves, Game facade
  lang-de/     German LanguageProfile: articles, umlaut/ß equivalences, noun capitalisation,
               declension, adjective endings, verb conjugation (separable prefixes), form-aware
               error classification
  theme-zoo/   Zoo pack: 121 items in 8 vocab sets (incl. 21 verbs, 14 adjectives), 6 animals,
               4 structures, 18 events with German replies, 29 orders, 34 grammar drills,
               9 report lines, 5 director's goals, directions, 5 unlock rules.
               CONTENT.md = generated review sheet.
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
