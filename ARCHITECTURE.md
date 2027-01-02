# Architecture

## Layers

| Layer          | Package(s)           | May import       | Contains                                                                 |
| -------------- | -------------------- | ---------------- | ------------------------------------------------------------------------ |
| core           | `@sprachzoo/core`    | zod, ts-fsrs     | Generic simulation + language engine + learner model. No German, no DOM. |
| language packs | `@sprachzoo/lang-*`  | core             | One `LanguageProfile` per target language (grammar/orthography rules).   |
| theme packs    | `@sprachzoo/theme-*` | core, its lang-* | Themed content: vocabulary, entities, events, unlocks, assets.           |
| app            | `apps/web`           | everything       | Angular UI + Phaser view. Dispatches actions, renders state; no rules.   |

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

_Revised in M3._ The binding constraint is Node **22.21** on the dev machine:

- Angular **21 LTS**, not 22: Angular 22's CLI requires Node ≥ 22.22.3.
- TypeScript **5.9**: `@angular/build` 21 requires `<6.0` (M0–M2 used 6.0; nothing needed it).
- Vitest **4** (Angular 21's peer range) and a root `vite@7.3.8` pin so Vitest and
  `@angular/build` share one Vite.
- **ts-fsrs 5.4**, not 6: v6 requires Node 24.
- `.npmrc` sets `legacy-peer-deps=true`: npm 10 crashes (`edgesOut` of null) resolving
  Angular's optional peer set. Every peer we use is an explicit dependency; `npm ls` is clean.

Moving to Node ≥ 22.22.3 allows Angular 22 + TypeScript 6. Zod 4, ESLint 10 (flat config).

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

FSRS doesn't raise stability for answers on the same day, so practice in one sitting
(or over several game turns) would not move mastery. Each item therefore also holds a
short-term credit, added on top: +0.08 per right answer (half for "hard"), capped at
0.3, halving every 24 h; a wrong answer clears it. It only changes the mastery shown and
used for unlocks, never the schedule.

A lapse resets FSRS stability, so one mistake used to take a word from 98 % to 9 %. Now a
wrong answer takes at most 0.15 off the shown mastery, once per UTC day: what stood after
the drop is kept as a floor, which halves every 7 days and is held up by right answers.
The card itself lapses as before, so the word still comes back soon.

`LearnerModel.outlook` says whether practice helps now (stability grows once per UTC day),
and `daysToReach` replays daily right answers on a copy of the cards to estimate the days
to an unlock. Free training grades through `LanguageEngine.grade`: no record, no model
change.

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
dependency tree and an outdated skeleton. The app consumes the packages' built `dist`
(`npm start` runs `tsc -b` first), so it sees exactly the public API.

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
only references are validated by the pack; `game/rules.ts` gives them meaning.

Unlock rules: all conditions of a rule must hold; an entity is unlocked if any rule
naming it holds; entities named by no rule start unlocked. Conditions: vocab-set mastery,
resource amount, structure count. `ruleStatus` reports progress per condition for the UI.

`loadTheme(input, profile)` validates and returns a `LoadedTheme` (lookups,
`instantiateEvent`, `displayName`, `setMastery`, `unlocked`).

### ADR-012 Theme packs depend on their language pack

`theme-zoo` depends on `lang-de` and exports `loadZooTheme()`. A pack's content only
makes sense for one target language, so the dependency is real. Core still knows neither.

### ADR-013 Simulation is a pure reducer over JSON state

`applyAction(state, action, ctx) → { ok, state, events } | { ok: false, error }` is the
only way to change `GameState`. State is plain JSON (Zod schema, `version: 1`), including
the RNG state, so a save is the state itself and the same state + actions always give the
same result. Time is an action too (`advance`, one tick = one game hour). `ctx` supplies
what the rules may know from outside: the theme, vocab mastery (for unlocks) and an
item chooser (for event slots). Domain events (`built`, `dayEnded`, `unlocked`, …) are
returned for the UI's feed; they are not stored.

Hourly: residents get hungrier/thirstier, stress and energy random-walk around a resting
value (crowding raises stress), happiness drifts toward a target set by needs, health,
home quality and condition; homes decay; delayed commands come due; events expire or are
raised, visitors may ask the way. Daily (since M7 nothing is fed or cleaned automatically,
see ADR-021): unmet goals are recorded, working time resets, the next goal is set, upkeep is paid (residents' upkeep is paid when fed), visitors = base × appeal ×
satisfaction × buffs, income = tickets + shops, satisfaction drifts toward what the zoo
offers, rare sickness. Unlocks are permanent once reached and are only announced for
entities gated by a rule.

Generic semantics come from pack data, not ids: resources have a `role`
(money/food/satisfaction), agent roles (animal/staff/visitor), structure stats
(`feedAssist`, `incomePerVisitor`, `satisfaction`), agent stats (`appeal`, `carePerDay`), and
balancing keys with defaults (`game/balance.ts`).

### ADR-014 Events are bound to the game state

Triggers gate templates by state (`agent.hunger`, `resource.low.<id>`,
`structure.has.<id>`, `staff.*`, `visitor.*`; unknown triggers such as weather always
qualify). Slot binding: a slot naming resident species binds to an actual resident (the
"subject"); descriptor words (moods) must be true of the subject's stats, via the pack's
`descriptors` (_hungrig_ ⇔ hunger ≥ 60); food slots prefer what the subject `consumes`;
remaining choices go through the chooser, which the `Game` biases toward the learner's
due/weak items. So "Die Löwen sehen hungrig aus!" only appears when a lion is hungry, and
reading it correctly is what makes the right reaction obvious. Reactions are logged as
`reading-comprehension` answers (context `event`); a wrong pick is a major
`COMPREHENSION` error for every item in the text.

### ADR-015 `Game` facade and adaptive minigames

`Game` (core) wires theme, language engine, learner model (replayed from the log on
start) and weakness service, and exposes `dispatch`, `answer`, `planMinigame`,
`academySession`, `openEvents`, `react`. Every action naming a thing (build, add an animal,
feed) starts a minigame about that word: difficulty = 0.45 + 0.5 × mastery (since M7; hints fade,
time limit 45 s → 20 s), article-picker for ~35 % of gendered nouns, else translate-word.
The score feeds the action: building quality ×(1 + 0.2 × score), happier new animals,
more effective feeding. Failing never blocks play, it just gives the base result. A good
Academy session (≥ 5 answers, ≥ 70 %) adds +1 % visitor appeal, capped at 15 %.

### ADR-016 Persistence: answer log + save slots in IndexedDB

The app stores two things in IndexedDB (Dexie, database `sprachzoo`): the answer log
(`answers`, indexed by `timestamp`) and save slots (`saves`). A save is
`{ format, themeId, themeVersion, savedAt, state }` (`SaveGameSchema` in core); the
learner model is never saved, it is replayed from the log on start (ADR-005). `parseSave`
validates untrusted data with Zod and rejects saves that name content the theme no longer
has, instead of loading half a zoo. Core defines `SaveRepository` and `AnswerLog`; the
Dexie implementations live in the app (`persistence.ts`) and reuse core's
`applyAnswerQuery`, so query semantics match the in-memory log. Autosave runs 3 s after a
change and when the page is hidden. "New zoo" deletes the save but keeps the answer log:
vocabulary progress belongs to the player, not to one zoo. Without IndexedDB the game
runs in memory and says so.

### ADR-017 Phaser draws, Angular decides

The world view (`apps/web/src/app/world/`) is a Phaser 4 scene fed by `GameState`: tiles,
structures (asset shapes/images from the pack), residents wandering inside their home,
staff walking the zoo, and visitor dots scaled to yesterday's visitors. Movement is
decoration; the simulation knows nothing about pixels. The scene reports only two things
back, a clicked structure and a chosen tile when placing, and Angular turns those into
the inspector overlay or a build action (with its minigame). Placement previews use
core's `fits`, so the ghost turns red exactly when the reducer would answer `blocked`.
The Phaser loop runs outside Angular change detection, and the map is loaded with
`@defer`, so Phaser (~1.4 MB) is a lazy chunk and the first screen stays light.

### ADR-018 Commands are sentences built from word tiles

The spec's "severity → instant / delayed / misunderstood" lives here. Packs define command
templates (`commands`: action, CEFR, target-language sentence + base-language instruction
with one `{target}` slot, extra wrong verb forms). Core lists the orders possible in the
current state (`commandOptions`: feed the hungriest home of a species, add an animal where
there is room, build at a free spot, buy supplies) and turns one into a
`sentence-builder` exercise: the sentence's words plus distractors chosen by difficulty:
other forms of the target (_ein/einem_ for _einen_, _Löwe_ for _Löwen_), wrong verb forms
from the pack, and the same form of another target.

Grading compares tiles after the profile's normalisation (so _fuettern_ = _füttern_): a
permutation is `WORD_ORDER`; a form/verb distractor is `WRONG_CASE_ENDING` /
`WRONG_CONJUGATION` (all minor, attributed to the item whose tile was wrong); another
word or missing words is `UNKNOWN_WORD` (major). `applyCommand` then runs the action now,
queues it for `command.delayTicks`, or charges `command.misunderstoodCost`. `LanguageProfile`
gained three concept slots for this (`wordOrder`, `inflection`, `conjugation`).

### ADR-019 Adaptive difficulty

Three dials, all driven by the learner model. Per item: minigame and command difficulty =
0.45 + 0.5 × mastery (since M7; fewer hints, less time, more distractors). Per text: event templates
above the learner's rough CEFR level (from mean word mastery) get weight ×0.35 (one level
up) or ×0.1, so most events stay readable while harder ones still appear. Per content:
event slots and Academy sessions prefer due and weak items (ADR-008).

The Progress tab exports weak words as CSV (`german, article, plural, english, topic,
mastery, error_count`; RFC 4180, UTF-8 with BOM for spreadsheet apps). Rows come from
core's `itemReport`, which reads article and plural through the `LanguageProfile`
(gender system, `WRONG_PLURAL` alternate form), so it is not German-specific.

### ADR-020 Grammar-aware templates and exercises (M7)

Sentence templates now carry the grammar. `{slot:form}` picks an inflected form, and
`{adj:form@noun}` makes an adjective agree with a noun slot (the profile's `agreement`
gives the gender). `[gap]` marks the part a gap-fill exercise asks for, with either the
slot's other forms or fixed choices `[im|ins|in den]` as distractors. lang-de derives
regular verb forms (separable prefixes, linking e, -ieren) and adjective endings
(weak/mixed/strong); only irregular forms are stored. `LanguageProfile.formError`
classifies a wrong form (case, number, determiner, verb person) into an error code and
concept, so the weakness statistics see _which_ grammar went wrong. Packs add `drills`
(one concept each) for the Academy's grammar sessions, weighted by level × (1 + 3 × error
rate). Placement quizzes rotate between exercise types (never the same twice in a row) and
are skipped for words above a mastery threshold.

### ADR-021 Nothing happens by itself: orders and keepers' time (M7)

Feeding, water, cleaning, the vet, toys and calm (`care` with a kind) and hiring are
orders. Each costs one job of the day's working time (`balance.baseWorkPerDay` + every
staff member's `carePerDay`); with none left the action fails with `noStaff`. Feeding
structures only slow hunger (`feedAssist`). Care orders are offered only for homes that
need them (thresholds in `game/commands.ts`), so the list stays short. Each order action
has several templates from A1 to B1; one is picked per order and day (stable hash),
weighted by `levelWeight`. Slots that describe a mood bind only if the residents really are
in that state, and food slots bind to something they eat.

### ADR-022 The day: briefing, goal, questions (M7)

A day starts with a briefing that the app shows before time runs (`briefingDue`,
`startDay`; the app also never advances past dawn). Packs define `reports` (German lines
by agent stat, home condition or resource level), `goals` (build / addAgent / feed /
orders / questions, with a reward) and `directions`. Goals are picked at dawn and progress
from domain events (understood orders, answered questions, …). Visitors ask where a home
is; the answer is the pack's answer template with `{where}` = relation + the nearest
landmark, computed from the map (the entrance is at the bottom: _vor_ is closer to it).
Words from the other relations are the distractor tiles, so a wrong direction is a major
error.

### ADR-023 Event replies are said, not clicked (M7)

Reaction labels have a target-language text. Choosing one is still the comprehension
answer. If it fits and has at least three words, the player then builds it from tiles
(`chooseReaction` → `completeReaction`). The grade scales the effects (none → full,
minor → 60 %, major → nothing, `understood: false`). Unfitting choices resolve at once.

### ADR-024 Rhythm: one interruption at a time, routines

A day lasts 150 s at 1×. `interruptionOpen(state)` blocks new events and questions while
one is open (`event.maxOpen` = 1), and the app pauses time while it shows it. Each
error-free feed/care order of a kind counts as practice. After `routine.after` (3) the
player may `setRoutine` for a home; routines run at dawn after the day plan, use keepers'
time like orders, and report `routinesDone` with any skipped homes. The language work
moves from repeating chores to new sentences.

### ADR-025 Building: sizes, ground, furnishings, paths, land (`game/layout.ts`)

Structures may be `resizable` (min/max). The instance stores `w`/`h`; cost and capacity
scale with area. Habitats keep a ground terrain per cell (`paint`, paying only for changed
cells) and furnishings at relative positions (`furnish`/`unfurnish`). Placing a furnishing
may start a placement drill, a gap-fill about the thing and the enclosure (prepositions,
accusative vs. dative). New words always get one; known words get one 35 % of the time.
Paths are 1×1 structures with a `comfort` stat. `reachable` runs a BFS from the entrance
cells over path tiles. Unconnected structures work at `path.unconnectedFactor`. Buildable
land is `land.baseWidth + land.perStar × (bestStars − 1)` columns wide.

### ADR-026 Needs, habitat score and zoo rating (`game/habitat.ts`)

Agent defs may carry `needs`: space per animal, ground shares and furnishing counts, plus
a German text shown in the inspector. `habitatScore` is the mean of the space, ground and
furnishing parts. It moves the happiness target (±15), adds crowd stress and scales
appeal (0.6–1.4). `zooRating` sums points for species, habitats, satisfaction and
facility kinds into 1–5 stars. It is rated at the end of each day (`rated`), and the
best rating so far (`bestStars`) drives unlocks (`{kind: 'rating'}`) and land. Goals can
also ask for a better habitat or for furnishing.

### ADR-027 Earn it: wrong answers cancel, produce known words, rebuild freely

A purchase (`build`, `addAgent`, `paint`, `furnish`) with a major language error fails
with `misunderstood`, and nothing is paid. A skipped or timed-out quiz counts as major.
Small slips still buy, at lower quality. Multiple choice is for new words only
(`recognitionBelow`). Known words are typed (translate-word) or come as a gap. A gap is
typed first, and showing the choices counts as a hint. The typed answer forgives
diacritics only, since endings are the point of the drill. `move` relocates a
structure for `move.costShare` of its cost. With a new size it pays for the extra area,
keeps ground and furnishings where they are on the map, and refuses to shrink below the
residents. `moveItem` is free. `routeTo` gives the walk from the entrance for the
directions map.

### ADR-028 Life cycle (`game/lifecycle.ts`)

Residents have an `age` in days. Three optional agent stats drive the life cycle:
`adultAge`, `lifespan` and `breedChance`. Bought animals arrive grown up. Each
evening everyone ages by a day. An animal with no health left dies, of hunger if it was
starving, else of illness. Past its lifespan it may die each day (`age.deathChance`).
Every death costs satisfaction. A home with two grown-ups whose mean happiness and health
are above the `breed.*` thresholds, and with room left, may get one young a day. Young
animals draw more visitors (`youngAppeal`). `sell` pays a share of the price by life stage
(young > adult > old), times health. Nothing in core names a species: the theme sets the
numbers.

### ADR-029 Economy beyond tickets (`game/economy.ts`)

Start money is low (zoo: 8000), so early choices matter. Income has four sources, kept per
day in `DayReport.breakdown`:

- tickets;
- shops (`incomePerVisitor` × `levelFactor` × price level);
- donations: a structure stat `donation`, times visitors, times (satisfaction/100)², so
  happy visitors pay more;
- sponsors: a species whose home scores at least `sponsor.minHabitat` and whose animals
  are happy at least `sponsor.minHappiness` pays `sponsorPerAppeal` × appeal every
  evening, until standards drop.

`upgrade` raises a structure's level (at most `maxLevel`). It costs a growing share of the
build price and, like building, needs the word: a major error cancels it. Each level adds
`levelBonus` to appeal, income and amenity effects. Shops have a price level: low means
less money and happier visitors, high means the opposite.

### ADR-030 Knowledge, research, skins, achievements (`game/progress.ts`)

The Academy pays a resource with role `knowledge` (zoo: Wissen): answers × accuracy, so
studying always counts, and studying well counts more. `research` projects (theme data)
spend it to unlock any entity kind. Entity kinds are structure, agent, furnishing and
`skin`, a named look for some structures (fence, roof). A project can require other
projects or stars. Unlock conditions gain `{kind: 'research'}`, so research and the old
rules share one mechanism (`allRules`).

`achievements` are milestones: a metric name (`metricValue`: species, stars, `habitat`,
`counter.births` …) and a target. Each pays a reward once and has a target-language
title. `GameState.counters` keeps the running totals they read.

The UI celebrates big moments (goal met, achievement, research, unlock, new best star,
birth, sponsor) with a confetti card: the German line large, the translation small.
Several unlocks from one action share a card. Plain tasks and events only go to the news.

### ADR-031 Marking a word as mastered

The learner model is still built only from the answer log. "I know this word" is an answer
record with `declared: true`. Applying it gives the item a consolidated memory card
(stability twice the mastery target, so mastery is about 1 and fades slowly). It also
resets the item's error count, so it leaves the weak-word list; the per-code error
history stays. Later answers rate the card as usual, so a wrong answer brings the word
back. The Academy offers it only for single-word exercises. Before an answer, the button
doesn't name the word, so it can't give the answer away.

### ADR-032 Land parcels, drawn outlines, things anywhere

- **Land.** With `land.parcel` set, the map is cut into square parcels. `state.land` lists
  the ones the zoo owns. A new zoo gets a block at the entrance; `buyLand` buys a parcel
  next to owned land, at a price that grows with each purchase. The best rating caps how
  many can be bought (`land.perStar`). This replaces the old "columns open with stars".
- **Old saves.** `state.map` records the map size. `parseSave` moves an older save's
  coordinates with the entrance (bottom middle) when the map grew, and gives it every
  parcel its old map covered.
- **Drawn outlines.** A structure definition with `outline` is drawn as a closed polygon:
  fence posts at grid corners, any angle. The instance keeps the posts relative to its
  corner, with (w, h) as the bounding box.
  - A cell belongs to the structure when at least half of it is inside (clipping each
    cell against the polygon). Capacity, cost and space scale with those cells.
  - Collisions use every cell the polygon touches, so fences never cross other
    structures.
  - An unfinished fence is a `draft` in the state. It is not a structure, so nothing can
    live in it; building with `draft` removes it.
  - Rectangles from older saves stay rectangles and can still be resized.
- **Ground and natural things anywhere.** `paint` and `furnish` without a structure uid
  work on any owned cell. In a habitat they change the habitat; on open land they write
  `groundAt` and `decor`. Only furnishings marked `natural` may stand on open land. They
  block buildings, except a new habitat, which takes them in (and the ground under it).
  Their `appeal` (capped) adds to visitor appeal.
- **UI.** The map fills the window: Phaser RESIZE mode, camera pan/zoom inside the map
  bounds. Panels open from a side menu. The map's tool, selection and open panel live in
  a small `MapUi` service shared by the map and the panels.

### ADR-033 Progress comes from words

A headless bot (`npm run balance -w @sprachzoo/theme-zoo -- --learn none|steady|fast`)
showed that a player who learned nothing reached 4 stars and could build every visitor
building by day 19, with 178,000 money by day 60. Buildings opened by stars alone, and
income dwarfed costs.

- **`words` unlock condition** (core, generic): the mean mastery of a list of words must
  reach `min`. Every animal, building and research project in the zoo pack names its
  own words, in four tiers (0.15 / 0.25 / 0.35 / 0.45: practised once … well known).
  Bigger things also need stars. Only words (not phrases) may be listed, because only
  words can be practised in the Academy. Validation checks this.
- **Locked cards explain themselves.** `Game.locksOf(kind, id)` gives each rule's
  conditions with their progress. The Build and Animals panels show them, and
  "Practise these words" opens the Academy on exactly those words
  (`academySession(count, focus)`).
- **Stars and economy**, now balancing keys:
  - `rating.star2..5` (55/85/115/145): two stars need about three species;
  - each further animal of a species draws 70 % of the one before
    (`appeal.sameSpecies`);
  - `visitors.cap` 12, `visitors.basePerDay` 20, tickets 10, food price 6, about 4×
    upkeep, start money 7000.
- **Result** (bot, 60 days):
  - Without learning, the zoo stalls at 2 stars and 2 species, and nothing new opens.
  - Learning steadily, money stays tight to about day 30. Something new opens every
    few days, and 5 stars arrive around day 30.
  - After about day 40 the content runs out and money piles up again. New areas
    (planned next) are the answer to that.
- Unlocks stay permanent, so old saves keep what they had.

### ADR-034 Construction sites: buildings are finished by orders

Building had become a click, and the German orders were only for care. Now a building
that costs money starts as a **site** (`StructureInstance.site` = orders still needed):

- `build.workPer` (zoo: 1500) sets the work: price ÷ workPer orders, rounded down. Paths
  and cheap things (under one unit) are ready at once; `0` turns sites off (older tests,
  other themes).
- The new command action `construct` (templates A1–B1, "Baut das Gehege!", "Weil die
  Besucher warten, bauen wir … fertig.") does one unit and uses the keepers' work time
  for the day like other orders, so a big building takes several days.
- A site holds no animals (`underConstruction`), can't be upgraded, isn't a facility or
  landmark, and doesn't count for the rating until finished.
- Events `siteStarted`, `siteProgress` and `constructed`. The map draws tape over the
  site; the inspector has a "Give the order" button.
- Old saves have no `site` field, so everything in them stands finished.

### ADR-035 New areas and shared homes

After 5 stars the zoo had nothing left to open. Four areas now carry the later game
(`theme-zoo/src/content/areas.ts`):

| Area       | Opens with            | Home        | Animals                                   |
| ---------- | --------------------- | ----------- | ----------------------------------------- |
| Bauernhof  | 2★, 20 Wissen + 4000  | drawn fence | Kuh, Schwein, Schaf, Ziege, Huhn          |
| Polarwelt  | 3★, 40 Wissen + 10000 | drawn fence | Eisbär, Robbe, Walross, Schneeeule        |
| Tropenhaus | 4★, 60 Wissen + 15000 | 6×5 house   | Schlange, Frosch, Faultier, Schmetterling |
| Aquarium   | 5★, 80 Wissen + 25000 | 6×5 house   | Hai, Qualle, Schildkröte, Krake           |

- **Content, not a new core concept.** An area is a research project: its words, stars,
  knowledge and money open a home (a habitat structure) and a furnishing (Stall,
  Eisscholle, Liane, Koralle). Each animal then needs the research and its own words.
  Every area has its own vocabulary set of ten words or more.
- **Shared homes.** `StructureDef.mixed` lets several species live in one home. Its
  habitat score counts all of them: the space they need together, and of each ground
  and furnishing the most any species asks for (ground shares adding up to more than
  the whole are scaled down to fit). `houseProblem()` is the one check for moving in,
  used by the rules, the orders and the web.
- The two houses cost 15000 and 20000, so they are construction sites of 10 and 13
  orders (ADR-034): several days of work.
- Events and placement quizzes name any animal, old or new (`anyAnimal()`); the animals
  set for drills keeps the first eleven.
- `land.perStar` went from 2 to 3, so the areas find room.
- **Result** (bot, 90 days, steady learning): the areas open around days 18, 28, 43
  and 53. Money is spent until the end (10–30k instead of 180k at day 90), and the
  zoo still gains species after day 60.

### ADR-036 New kinds of orders as the zoo grows

Orders were feeding, care, building and buying from day one, so the later game had
nothing new to say. Three command actions were added, plus one staff member:

- **`upgrade`** ("Baut den Kiosk aus!"): the next level of a finished building the zoo
  can afford. It uses the existing upgrade action.
- **`show`** ("Zeigt den Besuchern die Fütterung der Pinguine!"): a feeding show at a
  home. It uses the day's work time, once per home and day
  (`state.today.shows`). Each show adds `show.visitors` (+10 %) to today's
  visitors, up to `show.cap` (30 %), as `buffs.show`, which is cleared after the day's
  count. It also adds `show.satisfaction`.
- **`relocate`** ("Bringt die Zebras ins neue Gehege!"): all animals of a species move
  into an empty home of the right kind that is bigger than theirs and has room for all
  of them. It is offered only then. Routines move along when the old home empties.
- **`minStars`** on a command template: the order is offered only from that best rating
  on. Upgrades open at 2★ and shows at 3★, so new kinds of orders arrive as the zoo
  grows.
- **Der Tierarzt**: staff with `healPerDay` (every resident +10 health each morning),
  unlocked by the illness words and 3★. Hiring uses the existing hire orders.
- Feed and care orders now reach shared houses: `homesOf` takes homes where the species
  lives, not only homes where it lives alone, and mood and food words bind to that
  species.

### ADR-037 Word forms for known words

Word quizzes asked what a word means and its article, never its plural, cases or verb
forms. A new exercise type asks them once the meaning is known:

- **`LanguageProfile.formQuestions(item)`** returns questions, each a short phrase with a
  gap (`before` [answer] `after`), a cue in the learner's language (`LocalText`, e.g.
  `{ en: '…' }`), likely wrong answers and the rule as a note. Each wrong answer can say
  why it is wrong (`FormDistractor.why`). Core knows nothing German.
- **`word-form`** (core) picks one question, keeps the most instructive wrong answer and
  a few more, and grades like a gap fill (typed first, choices on request).
- German questions: nouns: plural, dative singular (mit …), accusative of masculine
  nouns, dative plural, genitive (wegen …); verbs: du and er forms, past participle,
  haben or sein, and the case the verb takes, asked with er → ihn/ihm.
- Verbs gained two features: `aux: 'sein'` (Perfekt with sein; haben otherwise) and
  `governs` (`acc`, `dat`, `dat+acc` or `<preposition>+acc|dat`). Four verbs were added
  for this: helfen (dative), warten (auf + accusative), laufen and klettern (sein).
- **When:** below `recognitionBelow` mastery a word gets no form questions (the meaning
  comes first); from `skipMastery` on they are three times as likely, so practice moves
  from meaning to forms.
- `GapDistractor.why` carries the explanation into gap fills too; the web shows it as
  "Why not?" when the given answer was that distractor.
- Two conjugation fixes came out of it: simple verbs on -ieren (frieren) take ge-, and
  ge- at the start (geben) is not treated as an inseparable prefix.

### ADR-038 Explanations: why not, the rule, the handbook

A one-line note per drill was all the learner got. Now there are three levels:

- **Why not?** A wrong answer that was one of the offered choices says why it is
  wrong. Slot gaps get it generated: `LanguageProfile.explainForm(item, expected,
actual)` compares the two form keys ("dem Löwen is the dative; here the accusative is
  needed: den Löwen."; persons for verbs; the ending rule for adjectives). Fixed-choice
  gaps (`[im|ins|in den]`) carry it in the drill: `Drill.why`, per wrong choice. A test
  makes sure every wrong choice in the zoo's drills has one.
- **The rule.** `LanguageProfile.topics` lists one `GrammarTopic` per concept: name,
  level, the rule in plain words, examples and tables (`TopicTable`: rows × columns of
  forms). After answering, the exercise offers the rule card of the mistake's concept
  (or what it practises). German tables are generated from the declension and
  conjugation code (articles, kein, the three adjective tables, n-nouns, present tense,
  haben/sein, personal pronouns), so they cannot drift from what the game grades.
- **Grammar handbook** in the Academy: the topics by level. A topic opens once an
  exercise has assessed it (`Game.grammarTopics()`, from the weakness statistics), and
  shows how many answers and how many right.
- German concept ids moved to `lang-de/src/concepts.ts`, so the topic tables can be
  built at load time without an import cycle. Concept names in Progress come from the
  topics.

### ADR-039 Table exercises

Endings are learned as tables (der/den/dem/des), but the game only ever asked one
form at a time. **`table-fill`** (core) is a topic table with blanks:

- Built from any `TopicTable` (ADR-038); `TopicTable.code` says what a wrong cell is
  (wrong article, case ending, verb form). The language package supplies the tables;
  core only blanks and grades them.
- Blanks grow with skill in the topic (1 − its error rate): a fifth of the cells for a
  new topic, four fifths at the top; from difficulty 0.7 whole rows go (a row is
  only taken whole while it fits the count).
- Grading is per cell: right, a missing umlaut (minor, ¾ point) or wrong (major).
  The score is the share of right cells; all right = correct, half or more = partial.
  Wrong cells show the answer and what was typed.
- Tables are about grammar, not words, so their answer records have no item ids:
  `AnswerRecord.itemIds` may now be empty (it counts only for concepts).
- Each grammar session has two tables among its sentences, from topics at or below
  the learner's level, weak topics more likely (`Game.grammarSession(count, tables)`).
  The handbook offers "Fill in" for every table of an open topic (`Game.tablePlan`).
- German tables to fill: the definite article, kein, the three adjective tables,
  an n-noun, present tense, haben/sein, personal pronouns, preposition + article
  (im, zum …) and endings that tell the gender.

### ADR-040 More grammar topics

The Academy covered cases and the present tense; A2–B1 needs more. New German
concepts, each with a handbook topic (rule, examples, a table) and fixed-choice zoo
drills whose every wrong choice says why:

- Perfekt (participles: regular, irregular, -ieren, separable; haben or sein),
  Präteritum of sein, haben and the modals, the future with werden.
- Personal pronouns (ihn/ihm/ihnen), possessives (sein/ihr + kein endings),
  two-way prepositions (wo? dative / wohin? accusative), reflexive verbs,
  comparison (größer als, am größten), kein/nicht.
- A generic error code `WRONG_FORM` (core) for a wrong form that is neither a case
  nor a person: comparatives, kein vs nicht.
- Präteritum, werden and the reflexive pronouns are table data in the topics, not
  verb inflections: adding them to `inflect` would make them wrong choices in every
  verb gap.

### ADR-041 Weak spots, the grammar map, grammar in the news

- **Weak spot:** `Game.weakSpot()` is the topic with the highest error rate (at least
  4 answers and 25 % wrong) that has drills or tables. The Academy shows it first
  with "Practise it"; `Game.focusSession(concept)` gives that concept's drills plus
  one of its tables. Every open handbook topic can be practised this way too.
- **Grammar-only answers count:** answers without items (tables, fixed-choice drills)
  used to update no statistics, because concept stats were kept per item. The
  learner model now records their concepts directly (`observeConcepts`).
- A table can belong to several topics (pronouns), so `tablePlan(id, concept)` says
  which topic it is practised for.
- **Grammar map:** a new unlock condition `{kind: 'grammar', concept, min}` holds
  `Game.grammarSkill(concept)`: the share right, scaled down until 6 answers.
  The validator requires a topic for the concept. Areas need a topic at 60 %:
  farm → articles, polar world → cases, tropical house → wo/wohin, aquarium →
  Perfekt. Research held back by grammar offers "Practise the grammar". The
  balance bot models grammar skill as 0.4 + word mastery; with it the areas open
  on the same days as before.
- **News in the new grammar:** worse cases in the morning report use the Perfekt,
  Präteritum and comparisons (seit gestern nichts gefressen, schmutziger als
  gestern); report ranges no longer overlap. Four director's requests use the
  future, the Perfekt, the Präteritum and comparisons.

### ADR-042 Orders: choose the verb and the place, then say it

The Orders panel was one long list of English instructions, one per action and kind,
and the game decided which home or site was meant (the hungriest, the oldest site).

- **Every place gets its own order.** `commandOptions` now gives one order per action
  and concrete target: each home with those animals, each site, each building the zoo
  can afford to upgrade, each home with room for a new animal. Kinds stay where there
  is no place (hiring, supplies, a new building at a free spot). The most pressing
  place still comes first, so `commandOption(template, kind)` (event replies, tests)
  keeps its old choice. An order's `id` includes the place, and its `kind` is the
  template's action.
- **The sentence is for exactly that order.** The template is picked by level as before
  (ADR-021: A1–B1, `levelWeight`, stable until the next order). The seed includes the
  place, so two lion homes may get different sentences.
- **A short, fixed list of verbs** (web: `ORDER_VERBS`, `VERB_OF` in `presentation.ts`):
  Füttern, Pflegen, Arbeitsplan, Bauen, Ausbauen, Vorführen, Umziehen, Tiere kaufen,
  Einstellen, Bestellen. The panel always shows all ten and greys out those with
  nothing to do. Choosing one lists its places (map things first), then the player
  builds the sentence.
- **Clicking a thing on the map** shows only that thing's verbs, near the top of the
  inspector, for every structure (sites and buildings too, not only homes). A verb
  with one order there starts the sentence at once.

### ADR-043 Two games, one learner: `Tutor` and tagged answers

The castle (`docs/castle-plan.md`) is a second game next to the zoo. The two games share
code and the learner's German, and nothing else.

- **`Tutor` (`core/game/tutor.ts`) is the language half of a game.** It holds exercises,
  grading, the learner model replayed from the whole answer log, the weakness service and
  Academy sessions. `Game` (the zoo) and `CastleGame` each own one, over the same log.
- **Every answer says which game it came from.** `AnswerRecord.game` is `'zoo'` or
  `'castle'`. Old records have no tag and count as zoo answers.
- **Knowledge is shared, proof is not.** Mastery, level and weak spots use the whole log,
  so a word learnt in the zoo is known in the castle. Unlocks count only
  `provenWordMastery` / `provenGrammarSkill` (`learner/evidence.ts`): answers given in
  this game, or a passed **Prove it** (a short test whose answers are tagged with this
  game). So playing one game never opens anything in the other.
- **Shared lexicon** (`lang-de/src/lexicon`): common words (Holz, Stein, Wasser …) have
  one id that both packs reference, so they are one word for the learner model.

### ADR-044 Backup format 2: both games, restore one

A backup is still one JSON file (`core/game/backup.ts`). Format 2 holds both saves
(`{ zoo, castle }`) and the whole tagged answer log.

- **Restore everything** replaces both saves and the log.
- **More options** in the restore dialog restores only the zoo or only the castle. That
  replaces that game's save and its tagged answers, and keeps the other game's save and
  answers (`restoredAnswers`).
- Mastery is then replayed from the merged log. Rolling one game back can lower a shared
  word's mastery a little, but the other game's unlocks don't change (ADR-043).
- Format 1 files (zoo only, untagged) stay readable. Restoring one is always a zoo-only
  restore (`effectiveScope`).

The app side is `SaveFiles` (`save-files.service.ts`) and `RestoreDialogComponent`.

### ADR-045 The game switch

`GameSwitch` keeps the shown game in localStorage (`sprachzoo.game`). The first launch,
or an old install with only a zoo save, opens the zoo. The root component shows either
`<app-zoo>` (the former root, now `ZooShellComponent`) or `<app-castle>`, and a 🦁 / 🏰
toggle sits in both headers.

Switching destroys the shown game's shell, and its `leave()` saves. For the zoo,
`leave()` also sets `away`, which is part of `paused`. `frame` moves `lastFrame` before
its pause check, so no zoo time passes while the castle is on screen.

Each game keeps its own slot. The zoo uses `autosave`, with its format and `parseSave`
unchanged. The castle uses `castle-autosave` (`parseCastleSave`). "New castle" deletes
only its slot, never the answer log.

### ADR-046 `core/castle`: a pure reducer over a tile map

The castle follows ADR-013. `applyCastleAction(content, state, action, ctx)` returns a
new state and events, or a typed error. `castleActionError` answers "could I?" before any
German is asked. `CastleGame` wraps both with its `Tutor`. Modules:

- `tiles.ts`: tile types with four edges, rotation, `isLegal`, dead spots, and `analyze`,
  which joins cities, roads and fields across tiles.
- `map.ts`: cities and plots on the joined map, delivery routes along roads to a city
  gate, storage, walls and gaps.
- `economy.ts`: producers, chains, income and storage overflow.
- `army.ts`: groups, movement and seeded rounds-based battles (archers shoot first).
  `raids.ts`, `siege.ts`, `world.ts` and `assault.ts`: see ADR-048. `etaOf` walks the raiders' way turn by turn, so the countdown shown
  is the turn they arrive.
- `rules.ts`: the actions, the turn and the hand. `draft.ts`: the context from the
  learner and the working copy an action changes.
- `texts.ts`: German raid reports and chronicle lines.
- `schema.ts` / `save.ts`: Zod schemas for the pack and the save.

All numbers live in the pack's `balance` (`theme-castle`).
`theme-castle/src/balance.test.ts` plays whole games with three simulated learners
(none, steady, fast); with no learning, the castle stalls.

The app always asks the German _before_ it sends an action. The result (a score or
pass/fail) goes in as part of the action, so the reducer never grades.

### ADR-047 The castle map is SVG, not Phaser

The zoo map needs animation, so it uses Phaser (ADR-017). The castle map is a still board
redrawn after each action, so it is an SVG string (`castle/castle-svg.ts`) bound with
`[innerHTML]`. The markup is the game's own, and every text in it goes through `esc`.
There is no scene to keep in step with the state, and the castle screen loads no Phaser
chunk.

- **Mobile:**
  - The map pans by native scrolling (`touch-action: pan-x pan-y`).
  - It zooms by pinch, Ctrl+wheel or the +/− buttons.
  - A tap is turned from screen coordinates into a tile (`data-x0` / `data-y0`), so no
    cell needs its own hit target.
  - Under 860 px the map takes the top half of the screen, and the side panel scrolls
    below it.
  - Dialogs become full-screen sheets.
- **Placing:**
  - Gold squares fit the tile as it is turned now. Faint squares fit once turned, and a
    tap on one turns the tile there.
  - A picked tile starts at the first rotation that fits somewhere.
  - ✕ marks spots no tile can ever fill.

### ADR-048 The castle's second version

Built in steps (docs/castle-plan.md, section 14). Each step loads the saves of the version
before: new state fields have defaults in the schema, and `old-saves.test.ts` plays two
saves written by the first version.

- **Unlocks are permanent.** The state keeps `unlocked` (buildings opened by words). The
  reducer adds to it after every action, and the app sends `learned` after every answer
  and when a castle loads. A building that already stands counts as unlocked.
- **Food is a forecast and a rule in one.** `cityFood` says what each city needs and has;
  End turn and every warning use it, so the screen can't promise something else. Short of
  food, all buildings of a city stop but one (`vital`, a farm unless the player chose).
- **Wear is stored only where land was used.** `tile.wear` is missing on fresh land, so old
  saves start unworn. The pack says how a land wears (`plough`, `regrow`, `finite`).
- **Prices are remembered trades.** `state.market` counts lots sold and bought lately;
  `lotPrice` turns that into a price, and End turn lets it recover.
- **A raid on a defended city is a siege** (`siege.ts`), not a battle: `state.sieges` holds
  its phase, the raiders' plan and this turn's order, and End turn fights one turn of it.
  The soldiers are not copied into it: whoever stands in the city defends it. The plan is
  told only in German, and each plan has one tactic that fits. `siege.test.ts` checks that
  the right tactic said badly beats the wrong one said perfectly. Battles in the open and
  raids on empty cities work as before (`army.ts`, `raids.ts`).
- **One grid, and places on it** (`world.ts`). Wilderness is the absence of a tile.
  `state.world.places` holds castles, villages, ruins and camps; each also keeps `known`,
  what the player last saw, and the app draws only that. Places are rolled once per region
  of 6 x 6 squares, when own land or soldiers come near, and only on squares nobody has
  seen, so the map never changes before the player's eyes. Villages and ruins pass their
  edges to `isLegal` as `fixed` tiles; `tileFits` adds the rule about standing castles.
- **Attacking mirrors defending** (`assault.ts`). `state.assaults` holds the phase and what
  the garrison is doing; the army is whoever stands on the besieging square. The castle's
  level picks the German of its orders and reports, and nothing is locked by grammar.
- **Raids set out from places** (`raids.ts`). `enemy.vague` marks raiders nobody has seen
  yet: the app gets them only through `sighted` and shows two directions, never a position.
  `raidSize` reads the turn and the land, never the army, so training soldiers is no
  mistake.
- **Supplies** (`economy.ts`, `carts.ts`). An army eats from a city only on own land;
  elsewhere `group.food` counts down. A cart is a unit of its own on the grid, used
  wherever no road joins two points, and `cartTurns` is the same walk the cart makes.
- **Ruins change hands unseen** (`ruins.ts`). `livePlaces` changes the place but not its
  `known`, so the player finds out by looking. A rebuilt ruin becomes an ordinary tile and
  leaves `places`; from then on no rule treats it specially.
- **Eras** (`eras.ts`). `state.era` only grows, so a sinking level takes nothing back.
  Later-era tiles reuse old edge patterns and differ in `stone` and `shield`, so no spot
  becomes fillable or dead when an era begins. `eraTurns` says when each began, and
  `foeEra` is the same count some turns later: enemies need no era state of their own.
- **Texts and talks come from the pack** (`ruins.ts`, `villages.ts`). A ruin's scroll and a
  village's conversation follow from the place's id and level, so old saves have them too.
  The app runs the reading exercise and sends only how it went.
- **The old save is kept.** `parseCastleSave` moves a save with the separate rival map onto
  the grid (`openWorld`) and says so; the app first stores the original in the slot
  `castle-before-world`.

## Known limitations

- Masculine/neuter genitive singular exists only where stored (animals have it). A
  template using `gen.sg` with another slot filler fails validation, so this can't
  break silently.
- Weather and supplier events have no simulated weather or market behind them; they
  are flavour plus comprehension practice.
- Translate-word supports word items only. Orders, replies and directions are built from
  word tiles; there is no free typing of whole sentences.
- Verb conjugation covers the present, imperative and participle; the Präteritum is
  taught only for sein, haben and the modals (as tables and drills), and there is no
  subjunctive yet.
- Directions know four relations (left/right/behind/front of the nearest landmark).
