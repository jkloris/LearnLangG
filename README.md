# LearnLangG (working title)

A browser game in which the player learns German by playing. It holds two games that
share your German and nothing else: **Sprachzoo**, a zoo tycoon, and **Sprachburg**, a
turn-based castle game. Understanding German makes you play better; it never blocks
basic play.

> Status: **M0–M7 done; the castle is playable** (branch `castle`). Zoo: build a zoo on a Phaser map. Each day starts with a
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
> words you know are not quizzed again. Once you know what a word means, the Academy also
> asks its **forms**: the plural, the dative or accusative ("mit [dem Löwen]"), du/er
> forms, the Perfekt participle, haben or sein, and which case a verb takes ("ich helfe
> [ihm]"). A wrong form gets a "Why not?" line naming the mistake,
> and after any grammar answer "📖 The rule" opens a card with the rule, examples and
> tables. The Academy's **grammar handbook** keeps every topic you have met.
> Grammar sessions also bring **tables to fill in** (articles, kein, adjective endings,
> pronouns, present tense, haben/sein, im/zum …): more blanks the better you know the
> topic, each cell checked on its own. Any table can be practised from the handbook. The Academy has vocabulary and **grammar** sessions
> (cases, articles, prepositions, wo/wohin, adjective endings, verb forms, separable
> verbs, Perfekt, Präteritum of sein/haben/modals, future, pronouns, possessives,
> reflexive verbs, comparison, kein/nicht, word order), weighted towards your weak spots.
> The Academy names your **weak spot** ("Pronouns, 40 % wrong") with a short session on it,
> and each new area also needs a grammar topic (the aquarium needs the Perfekt). Progress shows mastery, weak spots and
> unlocks, and exports weak words as CSV. Content starts at A2/B1. Everything is saved in
> the browser.
>
> The day is slow (2.5 min at 1×) and only one event or question interrupts at a time,
> with time stopped. After three error-free orders of a kind you can make it a **daily
> routine**. The **map fills the window**: drag (or right-drag, arrow keys) to pan, mouse
> wheel or +/− to zoom. The menu on the left opens panels (My zoo, Build, Animals, Events,
> Orders, Academy, Progress); the news log can be hidden. The zoo starts on a few parcels
> at the entrance; more land is **bought** parcel by parcel (click one marked "Zu
> verkaufen"), and a better best rating allows more purchases. Enclosures are **drawn as a
> fence**: click the corners (any angle), then the first post again to close it; an
> unfinished fence can be saved and continued later, and animals move in only once it is
> closed. Paint the ground (grass, sand, water, …) and furnish enclosures (each placement
> can be a preposition quiz); ground and natural things (trees, bushes, rocks, ponds) also
> go **anywhere** on your land, and a new enclosure takes in what stands where it is
> drawn. Drag paths of three kinds from the entrance, and add shops, attractions and
> amenities. Each animal says in German what it **needs**; the habitat score drives
> happiness and appeal. Every evening the zoo gets a **1–5 star rating**. **Progress comes
> from German**: each animal, building and research project opens once its own words are
> learned (bigger ones also need stars). A locked card shows which words and how far along
> you are, and "Practise these words" opens the Academy on them. Visitors come for
> variety, so new species pay more than more of the same. Buildings start as **construction
> sites**: the workers finish them when you order it in German (bigger ones take several
> orders, spread over days). Later the zoo grows into **new areas**: a farm (2★), a polar
> world (3★), a tropical house (4★) and an aquarium (5★). Each area is opened by research
> (Wissen, money and its own words) and brings 4–5 animals that share one home. New kinds
> of **orders** come with a better zoo: upgrades ("Baut das Café aus!", from 2★),
> feeding shows for the visitors (from 3★), and moving animals into a bigger new home. A
> vet (der Tierarzt) can be hired once the words for illness are known.
>
> A wrong answer means nothing is bought. Known words are typed, not picked; gaps are
> typed first, with choices on request. Structures can be moved and resized, and things in
> an enclosure rearranged. Dragging back over a path takes the tiles away again; Esc or a
> right click cancels a drag. Visitor questions come with a small map: the place, the
> landmark and the way from the entrance. Exercises work from the keyboard: number keys pick
> options and word tiles, Backspace takes a tile back, Enter checks and continues. Orders
> have icons.
>
> Animals grow up, have young when they are happy and healthy, grow old, and die of hunger,
> illness or old age; they can be sold (young and healthy fetch more). Money is tight at
> the start. Besides tickets there are shops (with low/normal/high prices), donation boxes
> (happy visitors give more), and sponsors for species kept really well. Buildings can be
> upgraded (a quiz on the word first). The Academy earns **Wissen**, which buys research:
> new animals (parrot, crocodile, tiger, bear, rhino), pond and cave, the donation box, and
> looks for fences and roofs. There are 21 achievements and more kinds of daily goals. Big
> moments get a celebration card. Progress shows zoo statistics and income by source. In the
> Academy a word you already know can be **marked as mastered** (button, M, or Alt+M while typing): it stops
> coming up for a while, and a wrong answer later brings it back.
>
> **backup** in the top bar downloads both games and the whole answer history as one JSON
> file; **restore** loads such a file (checked first, then it replaces everything). Under
> **More options** it can restore only the zoo or only the castle, keeping the other
> game as it is. On smaller screens these sit in the **☰** menu.

**On a phone or tablet** the menu becomes a tab bar at the bottom (an icon column
when the phone is held sideways), panels open as full-width sheets, and the map pans
and zooms with two fingers. **full screen** in the ☰ menu hides the browser bars; on
an iPhone, which can't do that for web pages, add the game to the home screen
instead (Share → Add to Home Screen): it then opens without browser bars, as it does
when installed from Chrome on Android.

### Sprachburg (the castle)

The 🦁 Zoo / 🏰 Castle toggle in the header switches games at any time. The zoo's clock
stops while you are away.

- **Turns:** the castle is turn-based, with three actions a turn.
- **Tiles:** pass a short **tile test** on your weak words to draw a land tile. Place it
  so its edges match: gold squares fit as the tile is turned now, and tapping a faint one
  turns the tile there. Cities, roads and fields join across tiles, and a closed city
  wall protects what is inside.
- **Building:** open a tile to build on its plots. Producers go on matching land (forest
  → woodcutter) and deliver along roads to a city gate. You order each building with a
  German sentence.
- **Raids:** raiders set out from the castles and camps around you. At first you hear only
  rough directions; close by, you see their number, target and countdown. Defend a city over
  several turns, with one German order each.
- **The world:** castles, villages, ruins and bandit camps lie in the fog around your land.
  Move your soldiers there by hand, scout a castle by reading a German report, and besiege
  it with one German order per turn. Farther castles speak harder German. A taken castle is a
  ruin: hold it, send food, wood and stone by cart, and rebuild it as a city of yours. Ruins
  also hold old texts to read.
- **Villages and eras:** lead a road to a village and talk to its people in German to open
  its trade. Better German, higher building levels, gold and Wissen open the next era, with
  stone walls; the castles around you follow.
- **Shared German:** words you know from the zoo count, but castle unlocks need answers
  given in the castle or a passed **Prove it**.
- **On a phone** the map takes the top half of the screen (drag to pan, pinch or +/− to
  zoom, tap to select), and the panel scrolls below it.

## Play

```
npm install
npm start          # builds the packages, then serves the app on http://localhost:4200
```

To play on another device in the same network, serve on all interfaces and open
`http://<this computer's IP>:4200` there (Windows Firewall may need to allow Node.js
for private networks):

```
npx tsc -b && npm start -w apps/web -- --host 0.0.0.0
```

### Install on a phone (offline)

`.github/workflows/pages.yml` builds the game and publishes it on GitHub Pages at
`https://<owner>.github.io/<repo>/` on every push to master. The production build
has a service worker that keeps the whole game on the device. Open the site once,
then install it: Chrome on Android ⋮ → _Install app_, Safari on iPhone Share → _Add
to Home Screen_. After that it starts from its icon, full screen and without
internet. A new version downloads in the background when online, and runs from the
next launch. Saves stay on each device (☰ → backup / restore moves them).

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
                           questions, routines), layout (sizes, land, paths), habitat
                           (needs score, zoo rating), commands, sentences, daily
                           (briefing, directions), saves, backup, Tutor (the language half
                           both games share), Game facade
               castle/     castle rules: tiles and joined features, cities and plots,
                           economy, army, raids and sieges, the world, save, CastleGame facade
  lang-de/     German LanguageProfile: articles, umlaut/ß equivalences, noun capitalisation,
               declension, adjective endings, verb conjugation (separable prefixes), form-aware
               error classification; lexicon/ holds words both packs share
  theme-castle/ Castle pack: words, tile types, buildings and chains, soldiers, rival
               castles, German order templates and raid texts, balance numbers, and a
               balance bot test.
  theme-zoo/   Zoo pack: 138 items in 9 vocab sets, 6 animals with German needs,
               16 structures (enclosure, 3 path types, shops, attractions, amenities),
               6 ground types, 8 furnishings, 18 events with German replies, 34 orders,
               34 grammar drills, 10 placement quizzes, 9 report lines, 7 director's goals,
               directions, 9 unlock rules (incl. star ratings).
               CONTENT.md = generated review sheet.
apps/
  web/         Angular 21 app + Phaser 4 zoo map: renders state, dispatches actions, hosts
               minigames; app/castle/ is the castle screen (SVG map, panels, dialogs)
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

After `npm run build`, `npm run sentences -w @sprachzoo/theme-zoo` writes
`packages/theme-zoo/SENTENCES.md`: every German sentence the zoo can produce (each template
with every allowed filler, about 6000), with translations and a rule check at the top. The
check covers leftover placeholders, spacing, doubled words, missing contractions (in dem →
im), sentence starts and ends, and the case after prepositions. It exits with 1 if anything
is found. `--review <file>` also writes one sentence per template and gender pattern, for
reading through by hand.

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
