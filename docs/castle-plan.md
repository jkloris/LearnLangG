# Castle theme for Sprachzoo: game design plan

A single-player, turn-based German-learning game. It combines Carcassonne-style tile placement with the castle building, resources and sieges of Stronghold Crusader. It lives next to the zoo in the same app, as a separate game that shares the code and the learner's knowledge.

Playable demo of the rules so far: https://claude.ai/artifact/SKTxfREZyj5c8EgHTGM3q2 (opens in mid-game; the Open decisions tab lists what is still open). The demo is a single HTML page with simplified grading. It is a sketch of the rules, not code to port.

## 0. Instructions for Claude Code

1. Read this plan and ARCHITECTURE.md before writing code.
2. Implemented on branch `castle` (phases A–F, section 10). Design decisions made while building are ADR-043 to ADR-047 in ARCHITECTURE.md.
3. Labels:
   - **[Decided]**: chosen by the user. Don't change without asking.
   - **[Proposed]**: a suggestion from the design discussion. Open to change.
   - **[Open]**: needs a decision; options are listed.
4. All numbers are starting values for tuning. Keep them in config, not in logic.
5. Follow the repo's own conventions (pure core modules, Zod schemas, packs passed in, ESLint layer rules).

## 1. Core idea

**Loop:** tile test → tile → resources → buildings and army → defend or attack → bigger cities.

- **[Decided]** The map is infinite and grows from randomly drawn tiles.
- **[Decided]** Single player, no score. Progress comes from building, learning and fighting.
- **[Decided]** The game is turn-based.
- **[Decided]** You can't lose. Raids cause setbacks only (section 5).
- **[Proposed]** Closing a feature (city, road, monastery) replaces points as the reward for good placement.

## 2. Relationship to the zoo

**[Decided]** The zoo and the castle are two independent games in one app:

- **Separate gameplay.** Each has its own clock: the zoo runs its days in real time, the castle runs turns. Nothing in one game changes the other: no shared resources, no shared day, no raids on the zoo.
- **Switch freely.** The player can switch back and forth at any time. Switching never advances, pauses badly or alters either game. A game that isn't on screen doesn't run.
- **Play one or both.** A player can play only the castle, or only the zoo, and never touch the other. Neither game requires or rewards the other.
- **Shared: code and knowledge only.** The language engine, exercises, grading, the Academy and the learner's knowledge (the answer log and what it implies) are shared. Nothing else is.
- **The zoo save is kept.** Adding the castle must not migrate, rewrite or invalidate the existing zoo save.

### What "shared knowledge" means [Decided]

| Layer                         | Shared?                | Rule                                                       |
| ----------------------------- | ---------------------- | ---------------------------------------------------------- |
| German level (CEFR)           | Yes                    | Computed from the whole answer log, not one game's words   |
| Word memory (FSRS)            | Yes, for the same word | Common words come from a shared German lexicon (section 9) |
| Grammar skill per concept     | Yes                    | Kept even when the item belongs to the other game's pack   |
| Unlocks, gates, rival castles | No                     | Need **proof inside this game**: a short "Prove it" check  |

Knowledge learnt in one game makes the other easier (no relearning, right difficulty from the start). It never grants progress there: nothing unlocks, builds or opens without proof in that game. This applies in both directions; see section 9 for what that means for the zoo.

### Later [Proposed, future]

- **Catching animals:** wild animals found on castle tiles could be caught and sent to the zoo. The user likes this idea, but it is a cross-game link, so it waits until both games stand on their own and the independence rule is revisited.

## 3. Turn structure

**[Decided]** Academy sessions and tests never advance the world. Only "End turn" does. Moving groups and End turn never need an exercise.

| Phase           | What happens                                                                     |
| --------------- | -------------------------------------------------------------------------------- |
| 1. Income       | Producers deliver, processors convert, soldiers eat, storage limits apply        |
| 2. Player phase | Learning, actions and army moves, in any order                                   |
| 3. End turn     | Delayed orders finish, enemies move, battles are fought, new raids are announced |

- **[Decided]** 3 actions per turn (the demo default). The balance bot may still tune it. Placing a tile, building, repairing, recruiting and harvesting by hand each cost one action.
- **[Decided]** A practice session at 70 % or more gives +1 action, up to +3 a turn.
- **[Decided]** Learning always counts towards mastery, even when no actions are left.
- **[Decided]** When no actions are left, trying an action must say so clearly and offer a practice session or End turn. Nothing is paid.
- Target length: 2–5 minutes per turn. Turns never advance in real time.

## 4. Tiles and map

### Getting tiles

- **[Decided]** The standard way to get a tile is a **tile test** built from the player's weak points: weak words first, then the weakest grammar topic. Known words are left out. When there are few weak points, it fills up with due words, then new ones.
- **[Decided]** 8 questions. 85 % passes and draws a tile; 100 % lets the player choose one of three. Below 85 % gives no tile, but the answers still count. Thresholds may change.
- **[Decided]** The kind of mistake changes the score: Umlaut or capital letter −10 %, spelling −15 %, wrong or missing article −25 %, wrong word: no points.
- **[Decided]** The hand holds 1 tile; rewards raise it to 3. A new tile into a full hand: the player chooses what to keep.
- **[Decided]** A drawn tile with no legal place is redrawn for free.

### Placement

- **[Decided]** Each tile has four edges (city, road, field). Edges must match, tiles rotate, and a new tile must touch the map.
- **[Decided]** There must always be a way to close a city. A spot where no tile can ever fit is marked.
- **[Decided]** A stuck city is fixed with a **move token**: lift a placed tile back into the hand. Not allowed for the keep tile, tiles with buildings or soldiers, or tiles in a closed city. There is no wall patch.
- **[Decided]** Move tokens are earned by winning a battle, and one is given free whenever a city gets a gap facing a deadlocked spot (a spot where no tile can ever fit).
- **[Decided]** Wissen buys tokens: reroll 2, choice 3, move 3 (`balance.tokenPrice`). Buying takes no action and no German, since the Wissen was earned with German.

### Closing features

| Feature   | Closed when                    | Effect                                             |
| --------- | ------------------------------ | -------------------------------------------------- |
| City      | No open city edges remain      | Full wall ring; more plots open                    |
| Road      | Both ends terminate            | Gold per turn, scaled by length                    |
| Monastery | All 8 surrounding tiles placed | +1 Wissen per turn                                 |
| Field     | Never                          | Plains next to a closed city give +1 Getreide each |

**[Decided]** Open city edges are gaps in the wall. Raiders walk straight through them.

### Drawing the map

- **[Decided]** Both zoom levels render from the same data: an 8 × 8 cell grid per tile. Buildings stay visible zoomed out.
- **[Decided]** Tiles join seamlessly: no outlines; textures continue across tiles; land types blend at the seams.
- **[Decided]** City shapes meet their tile border only along city edges, never at corners, so walls always close and two cities on one tile never touch. The demo's headless test checks this for every tile type and rotation; keep that test.
- **[Decided]** The view keeps its place after any action: placing a tile or zooming never jumps the map, and building returns the player to the zoomed-in tile.
- **[Decided]** Dialogs keep Close (and their main button) visible without scrolling; Esc closes.

## 5. Cities, buildings and economy

### Plots

- **[Decided]** Buildings stand on **plots** of 2 × 2 cells drawn on the tile, not on single cells. Free plots are shown; locked plots show what closing the city opens.
- **[Decided]** Plots per city tile: 1 while the city is open, 3 once it is closed. A shield adds 1.
- Each tile with open land also has one land plot for a producer.

### Buildings on matching land [Decided]

Production buildings stand on matching land; city buildings on city plots.

| Land     | Producer         | Output                                      |
| -------- | ---------------- | ------------------------------------------- |
| Forest   | Holzfäller       | +2 Holz                                     |
| Hills    | Steinbruch       | +2 Stein                                    |
| Mountain | Eisenmine        | +1 Eisen                                    |
| Plains   | Bauernhof, Mühle | +2 Getreide; Mühle turns Getreide into Mehl |

### Chains [Proposed, from the user's request for Stronghold-style chains]

- Getreide → Mühle → Mehl → Backhaus → Brot. Soldiers eat Brot (then Getreide).
- Eisen + Holz → Waffenschmiede → Schwerter; Holz → Bognerei → Bögen.
- Every recruit needs a weapon. Swordsmen need a Schwert, archers a Bogen.
- Lager (storehouse) raises storage.
- City buildings: Kaserne, Backhaus, Waffenschmiede, Bognerei, Lager, Wachturm (+30 % defence), Marktplatz (+Gold per closed road).

**[Decided]** Delivery and storage:

- A producer delivers to the storage of the **closest connected city** by default. Connected means: the producer stands on a tile with a road (or a crossroads), and that road network leads to a city gate (a road edge meeting a city), or the producer's tile itself is part of that city. Connecting producers properly is up to the player.
- "Closest" is measured along the road; a tie goes to the older city.
- The player can change a producer's route to another connected city. Changing a route is free.
- Each city has its own storage: 30 per good, +30 per Lager built in that city.
- A producer with no connected city delivers nothing.
- Hand harvesting needs no road: it works on any land tile, and the goods go to the closest city.

### Unlocks

- **[Decided]** Buildings and units unlock through Academy progress: their words or grammar topic, counted only when practised or proven in the castle.
- **[Decided]** A producer unlocks when its word reaches 60 % mastery and the player has 3 error-free hand harvests. Producers then ask their word as a refresher every few turns, and pause until it's answered.
- **[Decided]** Plains are not harvested by hand; they feed cities.

### Damage and repair

- **[Decided]** Raids damage buildings and walls; the tile itself never changes.
- **[Decided]** Walls are intact, damaged or broken. Repairs are cheap. After a raid gets in, 4 quiet turns follow.
- **[Decided]** A raid that gets in steals 30 % of the goods and damages one building.

### Several cities [Decided]

Without a reason, one big city is always best. Two reasons were chosen:

1. **Storage per city:** each city keeps its own goods (see Delivery and storage), and a raid loots only the city it enters.
2. **A role per city,** chosen when it closes, each drilling a word field.

Rejected: a delivery radius per city, +1 action per closed city.

**[Decided]** Roles:

- Handelsstadt (trade town): +1 Gold per closed road; trade and market words.
- Festung (fortress): walls count as one state better; army words.
- Klosterstadt (monastery town): +1 Wissen per turn; religion and learning words.

## 6. Army and combat

- **[Decided]** Soldiers are shown as tiny individuals. Control is by group. Groups can be split and joined.
- **[Decided]** Building an army involves German exercises.
- **[Decided]** Groups move once per turn (3 movement points: road ½, land 1, forest 2, wilderness 1½). Moving is free.
- **[Decided]** A group on a tile with any part of a city stands **inside the walls**. It defends that city when raiders break in. Raiders on the tile's field side don't fight it, but the group can sally out against them.
- **[Decided]** Pathfinding on whole tiles plus that rule replaces the original idea of segment-level pathfinding.

### Soldier types [Decided]

| Type      | Strength                                                           | Needs   |
| --------- | ------------------------------------------------------------------ | ------- |
| Swordsmen | ×1.15 everywhere                                                   | Schwert |
| Archers   | ×0.85 attacking, ×1 in the field or a siege, ×1.4 defending a city | Bogen   |

**[Decided]** Two extra rules for now: archers shoot once before round 1, and swordsmen are needed to hold a gap (archers alone can't stop raiders walking through an open edge). Cavalry is parked (section 12). Neither rule is in the demo yet.

### Battles [Decided: a minigame where learning slightly influences the result]

- Every battle is fought in rounds. Round 1 opens with a battle order (sentence building), rounds 2 and 3 with a quick question from the player's weak points. After round 3 the fight resolves to the end.
- Combat is a pure function with seeded randomness; the screen plays back the rounds.
- **[Decided]** Answers count a little: right +15 %, slip +7 %, wrong ±0.

### Raids

- **[Decided]** Raids spawn about 5 turns away, give warning and grow with the player's land.
- **[Decided]** Turns left must be obvious: a countdown in the header, a "Coming up" track of the next 8 turns, and "in N" on the raider flag.
- **[Decided]** A raid targets a whole city, shaded on the map, never a tile or road. A marker shows where it will break in (a gap or the weakest wall), and an arrow shows next turn's move.
- **[Proposed]** Raid announcements and letters from the rival lord are German reading at the player's level.

## 7. Rival map

- **[Decided]** The rival has its own map, reached only when attacking, with several castles. The player's army arrives at its edge.
- **[Decided]** Rival castles stay as the player left them.
- **[Decided]** Castles form a ladder (outpost A2 / accusative → castle B1 / dative → main castle B2 / genitive). The gate opens when that grammar topic is at 60 %, proven in the castle.
- **[Decided]** Scouting by a short reading task halves a castle's wall bonus. The army marches 2 tiles per turn, and home is weaker while it's away.
- Both maps share the castle's turn clock (not the zoo's).

## 8. German in the game

**[Decided]** Actions: choose the action from a short list, then **say it** as a German sentence built for that action and target ("Repariert die Mauer!"). The sentence level follows the shared level, A2–B2 templates. Results:

- Right: done now.
- Small slip: done at the end of the turn.
- Wrong: misunderstood, nothing paid, action not used.

| Activity                             | Exercise                                        |
| ------------------------------------ | ----------------------------------------------- |
| Getting a tile                       | Tile test on weak points                        |
| Extra actions                        | Practice session                                |
| Harvest by hand, refreshers          | One typed word                                  |
| Build, repair, recruit               | Sentence building                               |
| Building a compound (Waffenschmiede) | Name its gender from the parts                  |
| Battles                              | Battle order, then quick questions              |
| Scouting                             | Short reading task                              |
| Unlocks known from elsewhere         | "Prove it": typed words or three grammar drills |

**[Decided]** extras from the brainstorm, all in the demo:

- a chronicle in the Präteritum after each turn;
- enemy move arrows;
- compound nouns;
- letters from the rival lord (Graf Konrad), harder at higher levels;
- eras named by the German level.
- **[Prepared]** Era steps: `pack.eras` lists eras in order, each with a learner level and a treasury cost (Wissen, gold). `advanceEra` pays it once the level is reached, and the Kingdom tab then shows a "Next era" card. The list is empty until the eras are defined, so for now the era is still named by the level and does nothing else.

## 9. Code: what changes

### Keeping the zoo save [Decided]

- Saves live in IndexedDB `sprachzoo`, table `saves`, keyed by slot (ADR-016). The zoo uses slot `autosave`.
- The castle gets its own slot (for example `castle-autosave`) and its own save schema. The zoo slot, its format and `parseSave` stay unchanged.
- "New castle" deletes only the castle slot. The answer log is never deleted.
- Test: an existing zoo save loads unchanged after the castle ships.

### Switching games [Decided]

- The app gets a game switch (zoo / castle). Each game loads its own state from its own slot.
- On launch the app opens the last game played. A first launch, or an old install with only a zoo save, opens the zoo.
- **[Decided]** The switch is a zoo / castle toggle in the header, always visible.
- **Settings [Decided]:** learner settings (level, typing strictness, session length and the like) are shared. Game settings (café games, map panels, castle options) stay per game.
- The zoo clock runs in real time while the zoo is open (`GameService.frame`, every 200 ms). It must be stopped or paused while the castle is on screen, and not carry time over on return. `frame` already updates `lastFrame` before its pause check, so pausing carries nothing over; verify this with a test.
- Both games save on switch, as on page hide.

### Shared knowledge

- **Shared German lexicon [Decided]:** a new package of common German words that both theme packs reference by the same id, so Holz in the castle and in the zoo is one word.
- **Level and concepts:** `learnerLevel` (game.ts:337) uses only the current theme's words, and `LearnerModel.apply` skips items missing from the current pack (learner-model.ts:85). Both must use the whole log, so knowledge carries across.
- **Proof stays per game:** answer records don't say which game they came from today. Add an optional `game` (or `themeId`) field to `AnswerRecord`. Old records have none and count as zoo.
- Unlock conditions in each game count only evidence from that game, or a passed "Prove it". This keeps the rule "no progress in the other game" in both directions.
- **[Decided]** The zoo gets "Prove it" too. Today a zoo `words` unlock reads mastery directly, so castle practice would silently open zoo unlocks; zoo unlocks will count only zoo answers or a passed "Prove it".

### Backup and restore

Mastery is never stored; it is replayed from the answer log (ADR-005). Today a backup is one file with the zoo save and the whole log (`core/game/backup.ts`), and restoring it replaces both. With two games, every answer carries the game it came from, so a restore can replace one game's answers and keep the other's.

**[Decided]** One backup file with everything: both saves and the whole tagged log.

- Restore replaces everything by default.
- A slightly hidden option (for example under "More options" in the restore dialog) restores only the zoo or only the castle. That replaces the chosen game's save and its tagged answers, and keeps the other game's save and answers.
- Mastery is replayed from the resulting log.
- Rolling one game back also rolls back the shared knowledge it contributed (a word's mastery may drop a little in the other game). The other game's progress doesn't change, because its unlocks count only its own answers.

Old backup files (format 1) have no game tags. Their answers count as zoo answers, and restoring one is a zoo-only restore that keeps all castle answers. The backup format moves to version 2 (both saves plus the tagged log), and format 1 stays readable.

### Structure (from the code review)

- **Generic and reusable:** exercises, grading, `lang-de`, the learner model, the weakness service, Academy and grammar sessions, drills, unlock rules (ARCHITECTURE.md:57 already expects "a castle theme reuses `lang-de`").
- **Zoo-only:** `GameState` (state.ts:480) and `rules.ts`.
- **Mixed:** the `Game` facade mixes language orchestration with zoo rules and the café games, so the language half must be split out first.
- **Precedent:** `cards/`, `activity/` and `breeding/` are pure core modules with content passed in as packs. The castle follows that pattern: `core/castle` plus a `theme-castle` pack.

## 10. Implementation plan (done)

**Prerequisite:** commit the current zoo work in progress first; phase A rewrites `game.ts`.

- **A. Split `Game`, no behaviour change.** Move the language half (engine, learner model, weakness service, sessions, drills, command planning) into its own class used by the zoo. All zoo tests stay green, and the zoo save loads unchanged.
- **B. Shared knowledge.**
  - The shared lexicon package.
  - Level and concept evidence from the whole log.
  - The optional game field on answer records.
  - Per-game evidence for unlocks, and "Prove it" in the zoo.
  - Backup format 2 and restore as decided in section 9; format 1 files stay readable.
- **C. `core/castle`, a pure module tested headless.**
  - Tiles, edges, rotation, legality, closing features, cell maps and plots.
  - Turns, actions, income, chains, storage.
  - Groups, movement, the inside-the-walls rule, seeded rounds-based combat, raids.
  - The castle save schema.
  - Port the demo's checks: city shapes, legal mid-game map, no-action path, all order sentences grading right / slip / wrong.
- **D. `theme-castle` content.**
  - About 60–80 words, about 20 tile types.
  - Buildings and chains.
  - Order templates A2–B2.
  - Raid reports, letters, chronicle templates.
- **E. Balance bot** (learn none / steady / fast). Tune the pace before UI work. With no learning, the castle should stall.
- **F. App.**
  - The game switch, with the zoo paused while away.
  - The castle save slot.
  - A Phaser scene for the tile map and the zoomed-in tile. **Built as SVG instead**
    (ADR-047): the castle map is a still board, so it needs no game loop.
  - The Academy panel, raid briefings, battles.

**Scope of the first version [Decided]:** everything above, including the rival map (castle ladder, scouting, sieges). Out: further unit types (cavalry), listening tasks, the cross-game ideas in section 2.

**Mobile [Decided]:** the castle must be fully playable on a phone (touch: drag to pan, pinch or buttons to zoom, tap to select; panels as full-screen sheets).

**Git [Decided]:** work on branch `castle`, one brief commit per phase once build, lint and tests pass.

## 11. Open questions

Answered on 2026-12-30 and written into the sections above: move token only, plots 1 / 3, delivery to the closest connected city with per-city storage, storage per city plus city roles, the two soldier rules, battle answers count a little, 3 actions, launch into the last game, shared learner settings, and every proposed rule from the demo.

Answered on 2026-12-30 (second round): move tokens from victories and deadlocked spots, free route changes, delivery by road to a city gate (hand harvest needs no road), the suggested city roles, the header toggle, the zoo's orders panel stays as it is for now, and the full scope including the rival map.

Nothing is open. Implemented on 2026-12-30.

## 12. Ideas parked for later

- Catching wild animals for the zoo (section 2).
- **From the brainstorm:**
  - a river opening;
  - tile quests;
  - a visible tile bag;
  - fog of war;
  - ruins with scrolls to read;
  - popularity;
  - adjacency bonuses;
  - decrees in modal verbs and the passive;
  - a market;
  - seasons;
  - towers and a moat;
  - veterans;
  - bandit camps;
  - the city gate (papers to read);
  - neutral villages;
  - negotiation in Konjunktiv II;
  - a grammar tree;
  - notable people;
  - wonders.
- Scouting by listening (no audio in the code yet).
- Cavalry (Pferd, faster movement).

## 13. Screen redesign [Done]

Why: almost everything sits in one long side panel. Opening a tile, moving the army and checking goods mean scrolling and hunting, and the map's hint line stays on screen long after it has been read. Mockups: https://claude.ai/artifact/Q3Vcdw2gLwpgv9JDVqp7V6 (phone and desktop; private to the user).

### Principles

- The map gets the screen. What you do every turn is one tap from the map: open a tile, move the army, see your goods.
- One line of facts, buttons first. Explanations sit behind an **i** or a Details row.
- Long texts (German raid reports, chronicle, news) move to a Log tab, where scrolling is fine.
- Phone and desktop use the same parts: top bar, goods bar, map, tile sheet, panel tabs.

### Layout

- **Top bar:** turn, actions left as dots, raid countdown, **?**, End turn, menu. On desktop also the title and the Zoo / Castle toggle.
- **Goods bar** under it: the totals of all cities with their change per turn. A good near its storage limit, or one running out, is highlighted. Tapping the bar opens the Kingdom tab.
- **Panel tabs:** Now, Kingdom, German, Log. On desktop they sit in the side panel, which stays. On a phone they are a tab bar at the bottom, with the map as the first tab.
  - **Now:** Tile test, Practice, words due for refresh, hand, the next few turns, and a one-line raid summary linking to the German report.
  - **Kingdom:** warnings with a fix button (storage almost full → Build Lager; producer cut off → Show), goods per city as bars against storage, and the army.
  - **German:** what the "Your German" card holds today.
  - **Log:** raid reports in German, chronicle, news.
- **Phone bottom strip** (map tab): hand, Tile test, End turn.

### The map

- **Tap a tile** to select it. A sheet slides up (on desktop, a bar floats at the bottom of the map). It shows one line of facts and big buttons for the tile's actions: Open plots, Move army, Harvest, Recruit, Repair. Everything else sits behind Details.
- **Hold a tile for 0.4 s** to open it. The tile grows under the finger and wobbles just before it opens, then the panel opens out of the tile, with a short buzz on phones. Moving the finger before then pans the map instead.
- **The opened tile** combines the old interior with the new sheet:
  - the tile drawn with its plots in place; tap a plot to build there;
  - that city's goods against storage (per-city goods live here and in the Kingdom tab);
  - the build list for the chosen plot, with costs, Build, or Prove it when locked;
  - the tile's actions (move army, harvest, repair) and a Details row.
- **Desktop:** click selects, double-click opens, right-click on the army opens its menu.
- **The army shield** on the map is selected with one tap. Blue squares show where it can go, and red squares marked "attack" are raiders it would fight. Holding the shield opens split, join and attack.

### Hints and help

- Each map hint shows until its action has been done once (or the hint seen 3 times), then it is gone. The permanent hint line goes away.
- **?** brings the hints back and puts an **i** on every number and button, explaining what it means.
- The first time something new happens, one short card explains it once, with Got it and Read more. This covers the first raid, first gap in a wall, first closed city, first battle, first small slip, first full storage and first rival gate.
- **Read more** opens a Handbook that holds every explanation; the menu also opens it. It replaces "How to play".

### End turn

End turn asks to confirm while actions are left: "End turn with 2 actions left?" [End turn] [Keep playing].

### As built

- Hints and their counts are kept in the browser (`localStorage`, key `sprachzoo.castle.hints`), not in the save: they belong to the player on this device, not to the castle.
- Tapping a shield picks its group for a move and shows its tile's sheet; split, join and the strength explanations sit in the sheet's Details. Holding a shield and right-clicking the army are not built: the sheet already holds those actions.
- The phone's bottom strip holds the hand and Tile test; End turn stays in the top bar.
- On the rival map a phone keeps the map above the rival's panel.
