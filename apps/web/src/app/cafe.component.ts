import { Component, computed, inject, signal, type OnInit } from '@angular/core';
import {
  avoidRoom,
  canAvoid,
  cardsLeft,
  chooseOptions,
  createRng,
  DUNGEON_RULES,
  drawCards,
  gradeTyped,
  isAppCard,
  appItemId,
  itemId,
  JOKER_SUIT,
  newDungeon,
  playCard,
  prompt,
  ratingOf,
  solution,
  streakRuns,
  variantDeck,
  weaponIsChosen,
  weaponWorks,
  type AnswerMode,
  type CardGamePack,
  type Direction,
  type DungeonState,
  type DungeonVariant,
  type Exercise,
  type GameReward,
  type PlayEffect,
  type PlayingCard,
  type PointReason,
  type StudyCard,
} from '@sprachzoo/core';
import { CardArtService } from './card-art';
import { CardsManagerComponent } from './cards-manager.component';
import { APP_DECK, CardsService } from './cards.service';
import { FocusDirective } from './focus.directive';
import { GameService } from './game.service';

type DirectionChoice = Direction | 'random';

/** A property of a value of unknown shape (exercise prompts and solutions vary by type). */
function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

/** A word put on a playing card for this game. */
interface Assigned {
  readonly study: StudyCard;
  readonly direction: Direction;
}

interface Option {
  readonly text: string;
  /** What is sent for an app word (its item id); custom cards compare texts. */
  readonly value: string;
  readonly right: boolean;
}

/** The question open for a card of the room. */
interface Question {
  readonly card: PlayingCard;
  readonly word: Assigned;
  readonly options: readonly Option[];
  /** The theme word's exercise (graded by the zoo, so it counts there). */
  readonly exercise?: Exercise;
  readonly started: number;
}

/** The answer given, before the card is played. */
interface Answered {
  readonly known: boolean;
  readonly text: string;
  readonly solution: string;
  /** Zweite Chance can still undo it. */
  readonly retry: boolean;
}

const POINT_NAMES: Readonly<Record<PointReason, string>> = {
  room: 'Rooms passed',
  cleanRoom: 'Rooms without a scratch',
  perfectKill: 'Clean weapon kills',
  streak: 'Streaks of right answers',
  win: 'Dungeon cleared',
  health: 'Health left',
};

const VARIANT_NAMES: Readonly<Record<DungeonVariant, string>> = {
  scoundrel: 'Scoundrel',
  donsol: 'Donsol',
};

const MODE_NAMES: Readonly<Record<AnswerMode, string>> = {
  choose: 'Choose',
  type: 'Type',
  self: 'Check yourself',
};

/**
 * The café's card game: a dungeon of playing cards (monsters, weapons,
 * potions) where each card only works if its word is known. The decks of
 * words are the player's own (and the zoo's); the rules stay the classic ones.
 */
@Component({
  selector: 'app-cafe',
  imports: [CardsManagerComponent, FocusDirective],
  template: `
    @if (pack(); as p) {
      <div class="head">
        <h2>
          <span class="de">{{ p.name.target }}</span>
          <small class="muted">{{ p.name.base }}</small>
        </h2>
        <span class="jetons" title="Jetons: prizes and packs in the Souvenirladen">
          ◉ {{ jetons() }} Jetons
        </span>
        @if (phase() === 'setup') {
          <span class="tabs" role="tablist">
            <button type="button" [class.on]="tab() === 'play'" (click)="tab.set('play')">
              Play
            </button>
            <button type="button" [class.on]="tab() === 'words'" (click)="tab.set('words')">
              My words
            </button>
          </span>
        }
        <button type="button" class="link close" title="Back to the zoo" (click)="close()">
          ×
        </button>
      </div>

      @switch (phase()) {
        @case ('setup') {
          @if (tab() === 'words') {
            <app-cards-manager />
          } @else {
            <div class="setup">
              <fieldset>
                <legend>Game</legend>
                @for (v of variants; track v) {
                  <label>
                    <input
                      type="radio"
                      name="variant"
                      [checked]="variant() === v"
                      (change)="variant.set(v)"
                    />
                    {{ variantNames[v] }}
                  </label>
                }
              </fieldset>
              <fieldset>
                <legend>Decks</legend>
                <label>
                  <input
                    type="checkbox"
                    [checked]="chosen().includes(appDeck)"
                    (change)="toggleDeck(appDeck)"
                  />
                  Zoo-Wörter <span class="muted">({{ appCount() }})</span>
                </label>
                @for (d of cards.decks(); track d.id) {
                  <label>
                    <input
                      type="checkbox"
                      [checked]="chosen().includes(d.id)"
                      (change)="toggleDeck(d.id)"
                    />
                    {{ d.name }} <span class="muted">({{ cards.deckSizes().get(d.id) ?? 0 }})</span>
                  </label>
                }
              </fieldset>
              <fieldset>
                <legend>Answer by</legend>
                @for (m of modes; track m) {
                  <label>
                    <input
                      type="radio"
                      name="mode"
                      [checked]="mode() === m"
                      (change)="mode.set(m)"
                    />
                    {{ modeNames[m] }}
                  </label>
                }
              </fieldset>
              <fieldset [disabled]="mode() === 'type'">
                <legend>Direction</legend>
                <label>
                  <input
                    type="radio"
                    name="dir"
                    [checked]="direction() === 'toTarget'"
                    (change)="direction.set('toTarget')"
                  />
                  English → Deutsch
                </label>
                <label>
                  <input
                    type="radio"
                    name="dir"
                    [checked]="mode() !== 'type' && direction() === 'fromTarget'"
                    (change)="direction.set('fromTarget')"
                  />
                  Deutsch → English
                </label>
                <label>
                  <input
                    type="radio"
                    name="dir"
                    [checked]="mode() !== 'type' && direction() === 'random'"
                    (change)="direction.set('random')"
                  />
                  Random
                </label>
                @if (mode() === 'type') {
                  <small class="muted">Typing is always into German.</small>
                }
              </fieldset>
            </div>
            <details class="rules">
              <summary>How to play {{ variantNames[variant()] }}</summary>
              @if (variant() === 'donsol') {
                <p>
                  Each room deals four cards; play all of them to move on. Every card carries a
                  word: answer it to use the card.
                </p>
                <ul>
                  <li>
                    <b>♠ ♣ monsters</b> hit you for their value (Bube 11, Dame 13, König 15, Ass
                    17); <b>★ jokers</b> hit for 21.
                  </li>
                  <li>
                    <b>♦ shields</b> replace your old one and block by themselves, softening blows
                    by their value (faces 11). A used shield only holds against monsters
                    <i>weaker</i> than its last block: one as strong or stronger breaks it and hits
                    in full.
                  </li>
                  <li>
                    <b>♥ potions</b> heal their value (faces 11), up to 21. A potion right after
                    another makes you sick and heals nothing.
                  </li>
                  <li>A wrong answer loses a shield or potion; a monster then hits in full.</li>
                  <li>
                    You may run from a room (its cards are shuffled back into the deck), but not
                    twice in a row, unless its monsters are already beaten.
                  </li>
                </ul>
              } @else {
                <p>
                  Each room deals four cards; play three of them, the fourth stays for the next
                  room. Every card carries a word: answer it to use the card.
                </p>
                <ul>
                  <li>
                    <b>♠ ♣ monsters</b> hit you for their value (Bube 11, Dame 12, König 13, Ass
                    14).
                  </li>
                  <li>
                    <b>♦ weapons</b> take the place of your old one and soften blows by their value.
                    A used weapon only kills monsters <i>weaker</i> than its last kill.
                  </li>
                  <li><b>♥ potions</b> heal, one per room (a second is wasted).</li>
                  <li>
                    A wrong answer loses a weapon or potion; a monster is then fought barehanded.
                  </li>
                  <li>
                    You may run from a room (its cards go under the deck), but not twice in a row.
                  </li>
                </ul>
              }
              <p>
                Clear the deck to win. Jetons come from rooms, clean fights, streaks and learning.
              </p>
            </details>
            <div class="toolbar">
              <span class="muted">
                {{ pool().length }} words · entry {{ fee() }} {{ money() }}
              </span>
              <button
                type="button"
                class="primary"
                [disabled]="!canStart()"
                [title]="startHint()"
                (click)="start()"
              >
                Start ({{ fee() }} {{ money() }})
              </button>
            </div>
            @if (startHint(); as h) {
              <p class="muted">{{ h }}</p>
            }
          }
        }

        @case ('play') {
          @if (dungeon(); as d) {
            <div class="table">
              <div class="status">
                <span class="health" [class.low]="d.health <= 6"
                  >♥ {{ d.health }}/{{ d.rules.health }}</span
                >
                <span>Deck {{ d.deck.length }}</span>
                <span>Room {{ d.stats.rooms + 1 }}</span>
                <span>Streak {{ d.stats.streak }}</span>
                <span class="helpers">
                  @for (h of helpers(); track h.id) {
                    <button
                      type="button"
                      [disabled]="!helperUsable(h.id)"
                      [title]="h.info"
                      (click)="useHelper(h.id)"
                    >
                      {{ h.name.target }} ×{{ h.count }}
                    </button>
                  }
                </span>
              </div>

              <div class="board">
                <div class="pile">
                  <div class="back" [innerHTML]="sleeve() ?? ''">
                    @if (!sleeve()) {
                      <span class="plain">?</span>
                    }
                  </div>
                  <small>{{ d.deck.length }} left</small>
                  @if (peek(); as pk) {
                    <div class="card mini" [style.color]="suitColor(pk)">
                      {{ rankName(pk) }} {{ suitSymbol(pk) }}
                      <small>next</small>
                    </div>
                  }
                </div>

                <div class="room">
                  @for (c of d.room; track c.id) {
                    <button
                      type="button"
                      class="card"
                      [class.open]="question()?.card?.id === c.id"
                      [disabled]="!!answered() && question()?.card?.id !== c.id"
                      [style.color]="suitColor(c)"
                      (click)="ask(c)"
                    >
                      <span class="corner">{{ rankName(c) }}<br />{{ suitSymbol(c) }}</span>
                      <span class="big">{{ suitSymbol(c) }}</span>
                      <span class="role">{{ roleName(c) }} {{ c.value }}</span>
                      <span class="word de">{{ wordPrompt(c) }}</span>
                    </button>
                  }
                </div>

                <div class="weapon">
                  @if (d.weapon; as w) {
                    <div class="card mini" [style.color]="suitColor(w.card)">
                      {{ rankName(w.card) }} {{ suitSymbol(w.card) }}
                      <small>{{ weaponWord() }} {{ w.card.value }}</small>
                    </div>
                    <div class="slain">
                      @for (m of w.slain; track m.id) {
                        <span [style.color]="suitColor(m)"
                          >{{ rankName(m) }}{{ suitSymbol(m) }}</span
                        >
                      }
                    </div>
                    @if (w.slain.length > 0) {
                      <small class="muted"
                        >{{ weaponChosen() ? 'kills' : 'blocks' }} below
                        {{ w.slain[w.slain.length - 1]?.value }}</small
                      >
                    }
                  } @else {
                    <small class="muted">no {{ weaponWord() }}</small>
                  }
                </div>
              </div>

              @if (question(); as q) {
                <div class="question">
                  <p class="prompt">
                    {{ q.word.direction === 'toTarget' ? 'In German:' : 'In English:' }}
                    <strong [class.de]="q.word.direction === 'fromTarget'">
                      {{ promptText(q.word) }}
                    </strong>
                    @if (q.word.study.target.notes.length > 0 && q.word.direction === 'toTarget') {
                      <small class="muted">({{ q.word.study.target.notes.join(', ') }})</small>
                    }
                  </p>

                  @if (answered(); as a) {
                    <div class="feedback" [class.good]="a.known" [class.bad]="!a.known">
                      <strong>{{ a.known ? 'Right!' : 'Not this time.' }}</strong>
                      @if (a.text) {
                        <span>{{ a.text }}</span>
                      }
                      <span
                        >Solution: <span class="de">{{ a.solution }}</span></span
                      >
                    </div>
                    <div class="toolbar">
                      @if (a.retry && owned('zweite-chance') > 0) {
                        <button type="button" (click)="secondChance()">
                          Zweite Chance (×{{ owned('zweite-chance') }})
                        </button>
                      }
                      @if (a.known && q.card.role === 'monster' && d.weapon && weaponChosen()) {
                        @if (weaponOk(q.card)) {
                          <button type="button" class="primary" appFocus (click)="play(true)">
                            Fight with the weapon
                          </button>
                        }
                        <button type="button" (click)="play(false)">Fight barehanded</button>
                      } @else {
                        <button type="button" class="primary" appFocus (click)="play(false)">
                          {{ playLabel(q.card, a.known) }}
                        </button>
                      }
                    </div>
                  } @else {
                    @switch (mode()) {
                      @case ('choose') {
                        <div class="options">
                          @for (o of q.options; track o.value; let i = $index) {
                            <button
                              type="button"
                              [class.de]="q.word.direction === 'toTarget'"
                              [disabled]="hidden().includes(o.value)"
                              (click)="choose(o)"
                            >
                              {{ i + 1 }}. {{ o.text }}
                            </button>
                          }
                        </div>
                      }
                      @case ('type') {
                        <form class="typed" (submit)="$event.preventDefault(); type()">
                          <input
                            appFocus
                            class="de"
                            autocomplete="off"
                            spellcheck="false"
                            [value]="typed()"
                            (input)="typed.set($any($event.target).value)"
                            [placeholder]="hint() ? hint() + '…' : 'auf Deutsch'"
                          />
                          <button type="submit" [disabled]="typed().trim().length === 0">
                            Check
                          </button>
                        </form>
                        @if (synonym(); as s) {
                          <p class="muted">
                            “{{ s }}” is another card's word for this — which word is meant here?
                          </p>
                        }
                      }
                      @case ('self') {
                        @if (revealed()) {
                          <p class="reveal">
                            <span class="de">{{ solutionText(q.word) }}</span>
                          </p>
                          <div class="toolbar">
                            <button type="button" class="primary" (click)="judge(true)">
                              I knew it
                            </button>
                            <button type="button" (click)="judge(false)">I didn’t</button>
                          </div>
                        } @else {
                          <div class="toolbar">
                            <button
                              type="button"
                              class="primary"
                              appFocus
                              (click)="revealed.set(true)"
                            >
                              Turn the card
                            </button>
                          </div>
                        }
                      }
                    }
                    <button type="button" class="link" (click)="cancelQuestion()">
                      another card
                    </button>
                  }
                </div>
              } @else {
                <div class="toolbar">
                  <span class="muted">
                    @if (d.played === 0) {
                      Pick a card, or run from the room.
                    } @else if (d.rules.variant === 'scoundrel') {
                      {{ d.rules.playsPerRoom - d.played }} more to play in this room.
                    } @else {
                      {{ d.room.length }} more to play in this room.
                    }
                  </span>
                  <button type="button" [disabled]="!avoidable()" (click)="avoid()">
                    Run from the room
                  </button>
                  <button type="button" class="link" (click)="giveUp()">give up</button>
                </div>
              }
              @if (message(); as m) {
                <p class="msg">{{ m }}</p>
              }
            </div>
          }
        }

        @case ('end') {
          @if (dungeon(); as d) {
            <div class="end">
              <h3>{{ d.status === 'won' ? 'Dungeon cleared!' : 'The dungeon won this time.' }}</h3>
              <p class="muted">
                {{ d.stats.known }} of {{ d.stats.answers }} words right · best streak
                {{ d.stats.bestStreak }} · {{ cardsLeft(d) }} cards left
              </p>
              @if (reward(); as r) {
                <table>
                  @for (l of r.lines; track l.reason) {
                    <tr>
                      <td>{{ pointName(l.reason) }}</td>
                      <td>×{{ l.count }}</td>
                      <td>{{ l.points }} pts</td>
                    </tr>
                  }
                  <tr class="sum">
                    <td>Points {{ r.points }} → √</td>
                    <td></td>
                    <td>{{ r.fromPoints }} ◉</td>
                  </tr>
                  @if (r.daily > 0) {
                    <tr>
                      <td>First game today</td>
                      <td></td>
                      <td>{{ r.daily }} ◉</td>
                    </tr>
                  }
                  @if (r.learning > 0) {
                    <tr>
                      <td>Words learnt</td>
                      <td></td>
                      <td>{{ r.learning }} ◉</td>
                    </tr>
                  }
                  <tr class="sum">
                    <td>Jetons</td>
                    <td></td>
                    <td>{{ r.jetons }} ◉</td>
                  </tr>
                </table>
                @if (refund() > 0) {
                  <p>Half the entry back for a win: {{ refund() }} {{ money() }}.</p>
                }
              }
              <div class="toolbar">
                <button type="button" class="primary" appFocus (click)="again()">
                  Another game
                </button>
                <button type="button" (click)="close()">Back to the zoo</button>
              </div>
            </div>
          }
        }
      }
    } @else {
      <p>No card game here.</p>
      <button type="button" (click)="game.closeCafe()">Back</button>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    .head h2 {
      margin: 0;
      display: flex;
      gap: 0.5rem;
      align-items: baseline;
    }
    .head .close {
      margin-left: auto;
      font-size: 1.4rem;
    }
    .jetons {
      font-weight: 700;
      color: #8a5a00;
    }
    .tabs button.on {
      outline: 3px solid var(--accent);
    }
    .setup {
      display: flex;
      gap: 1rem;
      flex-wrap: wrap;
      margin-top: 0.75rem;
    }
    fieldset {
      border: 1px solid #ccc;
      border-radius: 8px;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      min-width: 11rem;
    }
    fieldset label {
      display: flex;
      gap: 0.4rem;
      align-items: center;
    }
    .rules {
      margin-top: 0.75rem;
    }
    .rules ul {
      margin: 0.25rem 0;
      padding-left: 1.2rem;
    }
    .toolbar {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      flex-wrap: wrap;
      margin-top: 0.75rem;
    }
    .table {
      margin-top: 0.5rem;
      background: #1f5d3a;
      background-image: radial-gradient(circle at 50% 40%, #2b7a4c, #174a2e);
      border-radius: 12px;
      padding: 0.75rem;
      color: #f4f1e8;
    }
    .table .muted {
      color: #cfe3d4;
    }
    .status {
      display: flex;
      gap: 1rem;
      align-items: center;
      flex-wrap: wrap;
      font-weight: 600;
    }
    .health.low {
      color: #ffb3b3;
    }
    .helpers {
      margin-left: auto;
      display: flex;
      gap: 0.35rem;
    }
    .board {
      display: grid;
      grid-template-columns: 6rem 1fr 7rem;
      gap: 0.75rem;
      margin-top: 0.75rem;
      align-items: start;
    }
    .pile,
    .weapon {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.3rem;
    }
    .back {
      width: 72px;
      height: 101px;
      border-radius: 8px;
      overflow: hidden;
      background: #8b1e2d;
      display: grid;
      place-items: center;
      box-shadow: 0 2px 6px #0006;
    }
    .back ::ng-deep svg {
      width: 72px;
      height: 101px;
      display: block;
    }
    .plain {
      font-size: 2rem;
      color: #fff8;
    }
    .room {
      display: flex;
      gap: 0.6rem;
      justify-content: center;
      flex-wrap: wrap;
    }
    .card {
      position: relative;
      width: 7.5rem;
      height: 10.5rem;
      border-radius: 10px;
      background: #fffdf7;
      border: 1px solid #0003;
      box-shadow: 0 3px 8px #0005;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.2rem;
      padding: 0.4rem;
      cursor: pointer;
      font: inherit;
      transition: transform 0.12s;
    }
    .card:hover:not(:disabled),
    .card.open {
      transform: translateY(-6px);
    }
    .card.open {
      outline: 3px solid #ffd54a;
    }
    .card:disabled {
      opacity: 0.55;
      cursor: default;
    }
    .card .corner {
      position: absolute;
      top: 0.3rem;
      left: 0.4rem;
      font-weight: 700;
      font-size: 0.8rem;
      line-height: 1;
      text-align: center;
    }
    .card .big {
      font-size: 2.2rem;
      line-height: 1;
    }
    .card .role {
      font-size: 0.75rem;
      color: #555;
    }
    .card .word {
      font-size: 0.85rem;
      color: #222;
      text-align: center;
      overflow-wrap: anywhere;
      max-height: 3.6rem;
      overflow: hidden;
    }
    .card.mini {
      width: 4.5rem;
      height: 6.3rem;
      cursor: default;
      font-weight: 700;
    }
    .card.mini small {
      color: #555;
      font-weight: 400;
    }
    .slain {
      display: flex;
      flex-wrap: wrap;
      gap: 0.2rem;
      justify-content: center;
      background: #fffdf7;
      border-radius: 6px;
      padding: 0 0.3rem;
      font-weight: 700;
    }
    .question {
      margin-top: 0.75rem;
      background: #fffdf7;
      color: #222;
      border-radius: 10px;
      padding: 0.75rem;
    }
    .question .prompt {
      margin: 0 0 0.5rem;
      font-size: 1.05rem;
    }
    .options {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr));
      gap: 0.4rem;
    }
    .options button {
      text-align: left;
      min-width: 0;
      white-space: normal;
      overflow-wrap: anywhere;
      hyphens: auto;
      line-height: 1.25;
    }
    .question .prompt strong {
      overflow-wrap: anywhere;
    }
    .typed {
      display: flex;
      gap: 0.5rem;
    }
    .typed input {
      flex: 1;
      min-width: 0;
      font-size: 1.05rem;
    }
    .reveal {
      font-size: 1.2rem;
      margin: 0.25rem 0;
    }
    .feedback {
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
    }
    .feedback.good strong {
      color: #1d7a3a;
    }
    .feedback.bad strong {
      color: #b0302a;
    }
    .msg {
      margin: 0.5rem 0 0;
      font-weight: 600;
    }
    .end table {
      border-collapse: collapse;
      min-width: 20rem;
    }
    .end td {
      padding: 0.15rem 0.6rem;
    }
    .end tr.sum td {
      border-top: 1px solid #ccc;
      font-weight: 700;
    }
    @media (max-width: 640px) {
      .board {
        grid-template-columns: 1fr;
      }
      .card {
        width: 6.2rem;
        height: 9rem;
      }
      .options {
        grid-template-columns: 1fr;
      }
      .table {
        padding: 0.5rem;
      }
      .question {
        padding: 0.5rem;
      }
    }
  `,
})
export class CafeComponent implements OnInit {
  readonly game = inject(GameService);
  readonly cards = inject(CardsService);
  private readonly art = inject(CardArtService);
  private readonly rng = createRng(Date.now() >>> 0);

  readonly appDeck = APP_DECK;
  readonly modes: readonly AnswerMode[] = ['choose', 'type', 'self'];
  readonly modeNames = MODE_NAMES;
  readonly variants: readonly DungeonVariant[] = ['scoundrel', 'donsol'];
  readonly variantNames = VARIANT_NAMES;
  pointName(reason: PointReason): string {
    if (reason === 'perfectKill' && !this.weaponChosen()) return 'Clean shield blocks';
    return POINT_NAMES[reason];
  }
  readonly cardsLeft = cardsLeft;

  readonly tab = signal<'play' | 'words'>('play');
  readonly phase = signal<'setup' | 'play' | 'end'>('setup');
  readonly variant = signal<DungeonVariant>('scoundrel');
  readonly chosen = signal<readonly string[]>([APP_DECK]);
  readonly mode = signal<AnswerMode>('choose');
  readonly direction = signal<DirectionChoice>('toTarget');

  readonly dungeon = signal<DungeonState | undefined>(undefined);
  private readonly words = signal<ReadonlyMap<string, Assigned>>(new Map());
  private queue: StudyCard[] = [];
  private gamePool: readonly StudyCard[] = [];
  private answers: boolean[] = [];
  private played: Assigned[] = [];

  readonly question = signal<Question | undefined>(undefined);
  readonly answered = signal<Answered | undefined>(undefined);
  readonly typed = signal('');
  readonly revealed = signal(false);
  readonly hidden = signal<readonly string[]>([]);
  readonly hint = signal('');
  readonly synonym = signal('');
  readonly peek = signal<PlayingCard | undefined>(undefined);
  readonly message = signal('');
  readonly reward = signal<GameReward | undefined>(undefined);
  readonly refund = signal(0);

  readonly pack = computed<CardGamePack | undefined>(() => {
    this.game.state();
    return this.game.core.cardGame();
  });

  readonly jetons = computed(() => this.game.state()?.cards.jetons ?? 0);
  readonly sleeve = computed(() => this.art.sleeve(this.game.state()?.cards.sleeve));

  readonly money = computed(() => {
    const id = this.game.theme.pack.resources.find((r) => r.role === 'money')?.id;
    return id ?? '';
  });

  readonly fee = computed(() => {
    this.game.state();
    return this.game.core.cardFee();
  });

  readonly appCount = computed(() => {
    this.game.learnerVersion();
    return this.cards.appCards().length;
  });

  readonly pool = computed(() => {
    this.game.learnerVersion();
    return this.cards.pool(this.chosen());
  });

  readonly startHint = computed(() => {
    if (this.chosen().length === 0) return 'Pick at least one deck.';
    if (this.pool().length < 6) return 'The chosen decks need at least 6 words.';
    if (this.mode() === 'choose' && this.pool().length < 4)
      return 'Choosing needs at least 4 words.';
    const money = this.game.state()?.resources[this.money()] ?? 0;
    if (money < this.fee()) return 'Not enough money for the entry.';
    return '';
  });

  readonly canStart = computed(() => this.startHint() === '');

  readonly helpers = computed(() => {
    const items = this.game.state()?.cards.items ?? {};
    return (this.pack()?.prizes ?? [])
      .filter(
        (p) =>
          p.effect.kind === 'hint' || p.effect.kind === 'peek' || p.effect.kind === 'secondChance',
      )
      .map((p) => ({ ...p, count: items[p.id] ?? 0 }))
      .filter((p) => p.count > 0);
  });

  /** Scoundrel's weapon is used by choice; Donsol's shield blocks by itself. */
  readonly weaponChosen = computed(() => weaponIsChosen(DUNGEON_RULES[this.variant()]));
  readonly weaponWord = computed(() => (this.weaponChosen() ? 'weapon' : 'shield'));

  readonly avoidable = computed(() => {
    const d = this.dungeon();
    return !!d && !this.question() && canAvoid(d);
  });

  ngOnInit(): void {
    void this.cards.load();
    if (this.game.state()?.cards.playing) {
      // A game left open (reload): its fee is spent; close it unpaid.
      this.game.dispatch({ type: 'cardsEnd', jetons: 0, won: false });
    }
  }

  toggleDeck(id: string): void {
    this.chosen.update((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  }

  // ------------------------------------------------------------ the game

  start(): void {
    const pack = this.pack();
    if (!pack || !this.canStart()) return;
    if (!this.game.dispatch({ type: 'cardsStart' }).ok) return;
    this.gamePool = this.pool();
    this.queue = [];
    this.answers = [];
    this.played = [];
    this.words.set(new Map());
    this.reward.set(undefined);
    this.refund.set(0);
    this.peek.set(undefined);
    this.message.set('');
    this.closeQuestion();
    const variant = this.variant();
    this.setDungeon(newDungeon(variantDeck(pack.suits, variant), this.rng, DUNGEON_RULES[variant]));
    this.phase.set('play');
  }

  again(): void {
    this.phase.set('setup');
    this.dungeon.set(undefined);
  }

  close(): void {
    if (this.phase() === 'play' && !this.confirmEnd()) return;
    this.finish();
    this.game.closeCafe();
  }

  giveUp(): void {
    if (this.confirmEnd()) this.finish();
  }

  /** Leaving a game ends it (the fee is spent; what was earned is paid). */
  private confirmEnd(): boolean {
    return confirm('End this game? The entry fee is spent; Jetons earned so far are paid out.');
  }

  avoid(): void {
    const d = this.dungeon();
    if (!d) return;
    const result = avoidRoom(d, this.rng);
    if (!result.ok) return;
    this.message.set(
      d.rules.variant === 'donsol'
        ? 'You slip out; the room is shuffled back into the deck.'
        : 'You slip out; the room goes under the deck.',
    );
    this.peek.set(undefined);
    this.setDungeon(result.state);
  }

  /** Opens the question of a room card. */
  /** Opens a card's question; another unanswered one is put back first. */
  ask(card: PlayingCard): void {
    const word = this.words().get(card.id);
    if (!word || this.answered() || this.question()?.card.id === card.id) return;
    this.closeQuestion();
    this.message.set('');
    this.question.set(this.makeQuestion(card, word));
  }

  cancelQuestion(): void {
    this.closeQuestion();
  }

  choose(option: Option): void {
    const q = this.question();
    if (!q || this.answered()) return;
    if (q.exercise) {
      void this.gradeApp(q, option.value, option.text);
      return;
    }
    const right = option.right;
    void this.cards.rememberCustom(
      q.word.study.card.id,
      q.word.direction,
      right ? 'good' : 'again',
    );
    this.setAnswer(q, right, right ? '' : `You chose: ${option.text}`);
  }

  type(): void {
    const q = this.question();
    const text = this.typed().trim();
    if (!q || !text || this.answered()) return;
    if (q.exercise) {
      void this.gradeApp(q, text, '');
      return;
    }
    const others = this.cards.study();
    const verdict = gradeTyped(this.game.core.env.target, q.word.study, text, others);
    if (verdict.kind === 'synonym') {
      this.synonym.set(text);
      this.typed.set('');
      return;
    }
    void this.cards.rememberCustom(q.word.study.card.id, q.word.direction, ratingOf(verdict));
    const note =
      verdict.kind === 'minor'
        ? verdict.slip === 'article'
          ? 'Counts — but say the article too.'
          : 'Counts — small spelling slip.'
        : verdict.kind === 'wrong'
          ? `You typed: ${text}`
          : '';
    this.setAnswer(q, verdict.kind !== 'wrong', note);
  }

  judge(knew: boolean): void {
    const q = this.question();
    if (!q || this.answered()) return;
    if (q.exercise) {
      const sol = field(q.exercise.solution, 'answer');
      void this.gradeApp(q, knew && typeof sol === 'string' ? sol : '', '');
      return;
    }
    void this.cards.rememberCustom(q.word.study.card.id, q.word.direction, knew ? 'good' : 'again');
    this.setAnswer(q, knew, '');
  }

  /** Plays the open card with its answer. */
  play(useWeapon: boolean, note = ''): void {
    const q = this.question();
    const a = this.answered();
    const d = this.dungeon();
    if (!q || !a || !d) return;
    const result = playCard(d, q.card.id, { known: a.known, useWeapon });
    if (!result.ok) {
      this.message.set(
        result.error === 'weaponBlunt' ? 'The weapon is too blunt for that one.' : '',
      );
      return;
    }
    this.answers.push(a.known);
    this.played.push(q.word);
    this.message.set([note, this.effectText(q.card, result.effect)].filter(Boolean).join(' '));
    const roomBefore = d.stats.rooms;
    this.closeQuestion();
    this.setDungeon(result.state);
    if (result.state.stats.rooms !== roomBefore) this.peek.set(undefined);
    if (result.state.status !== 'playing') this.finish();
  }

  secondChance(): void {
    const q = this.question();
    if (!q || !this.answered()?.retry) return;
    if (!this.game.dispatch({ type: 'useHelper', prize: 'zweite-chance' }).ok) return;
    this.answered.set(undefined);
    this.typed.set('');
    this.revealed.set(false);
    this.question.set(this.makeQuestion(q.card, q.word, false));
  }

  useHelper(id: string): void {
    const prize = this.pack()?.prizes.find((p) => p.id === id);
    if (!prize || !this.helperUsable(id)) return;
    if (!this.game.dispatch({ type: 'useHelper', prize: id }).ok) return;
    const q = this.question();
    switch (prize.effect.kind) {
      case 'peek':
        this.peek.set(this.dungeon()?.deck[0]);
        break;
      case 'hint':
        if (!q) break;
        if (this.mode() === 'choose') {
          const wrong = this.rng.shuffle(q.options.filter((o) => !o.right)).slice(0, 2);
          this.hidden.set(wrong.map((o) => o.value));
        } else {
          const sol = this.solutionText(q.word);
          this.hint.set(sol.slice(0, Math.max(1, Math.ceil(sol.length / 4))));
        }
        break;
      default:
        break;
    }
  }

  helperUsable(id: string): boolean {
    const kind = this.pack()?.prizes.find((p) => p.id === id)?.effect.kind;
    const q = this.question();
    if (kind === 'peek') return !this.peek() && (this.dungeon()?.deck.length ?? 0) > 0;
    if (kind === 'hint') {
      return (
        !!q &&
        !this.answered() &&
        this.mode() !== 'self' &&
        this.hidden().length === 0 &&
        !this.hint()
      );
    }
    return false;
  }

  owned(id: string): number {
    return this.game.state()?.cards.items[id] ?? 0;
  }

  weaponOk(card: PlayingCard): boolean {
    const d = this.dungeon();
    return !!d && weaponWorks(d, card);
  }

  // ------------------------------------------------------------ display

  suitOf(c: PlayingCard): { readonly symbol: string; readonly color: string } | undefined {
    const pack = this.pack();
    if (c.suit === JOKER_SUIT) return pack?.joker;
    return pack?.suits.find((s) => s.id === c.suit);
  }

  suitSymbol(c: PlayingCard): string {
    return this.suitOf(c)?.symbol ?? '?';
  }

  suitColor(c: PlayingCard): string {
    return this.suitOf(c)?.color ?? '#222';
  }

  rankName(c: PlayingCard): string {
    const pack = this.pack();
    const name = c.suit === JOKER_SUIT ? pack?.joker.name : pack?.rankNames[String(c.rank)];
    return name ? name.charAt(0) : String(c.rank);
  }

  roleName(c: PlayingCard): string {
    if (c.role === 'weapon') return this.weaponChosen() ? 'Waffe' : 'Schild';
    return c.role === 'monster' ? 'Monster' : 'Trank';
  }

  wordPrompt(c: PlayingCard): string {
    const w = this.words().get(c.id);
    return w ? this.promptText(w) : '';
  }

  promptText(w: Assigned): string {
    return prompt(w.study, w.direction);
  }

  solutionText(w: Assigned): string {
    return solution(w.study, w.direction);
  }

  playLabel(card: PlayingCard, known: boolean): string {
    if (card.role === 'monster') return known ? 'Fight' : 'Take the blow';
    if (!known)
      return card.role === 'weapon' ? `The ${this.weaponWord()} is lost` : 'The potion spills';
    return card.role === 'weapon' ? `Take the ${this.weaponWord()}` : 'Drink';
  }

  // ------------------------------------------------------------ internals

  private setDungeon(d: DungeonState): void {
    this.dungeon.set(d);
    const words = new Map(this.words());
    for (const c of d.room) {
      if (!words.has(c.id)) words.set(c.id, this.nextWord());
    }
    for (const id of [...words.keys()]) {
      if (!d.room.some((c) => c.id === id)) words.delete(id);
    }
    this.words.set(words);
  }

  private nextWord(): Assigned {
    if (this.queue.length === 0) {
      this.queue = drawCards(
        this.gamePool,
        (s) => this.cards.mastery(s, 'toTarget'),
        this.gamePool.length,
        this.rng,
      );
    }
    const study = this.queue.shift() ?? this.gamePool[0];
    if (!study) throw new Error('card game started without words');
    const choice = this.mode() === 'type' ? 'toTarget' : this.direction();
    const direction: Direction =
      choice === 'random' ? (this.rng.next() < 0.5 ? 'toTarget' : 'fromTarget') : choice;
    return { study, direction };
  }

  private makeQuestion(card: PlayingCard, word: Assigned, fresh = true): Question {
    this.hidden.set([]);
    this.synonym.set('');
    this.typed.set('');
    // Checking yourself shows the solution at once: the player says whether they knew it.
    this.revealed.set(this.mode() === 'self');
    if (fresh) this.hint.set('');
    const started = performance.now();
    if (isAppCard(word.study.card.id)) {
      const id = itemId(appItemId(word.study.card.id));
      const exercise = this.game.core.cardWordExercise(id, this.mode(), word.direction);
      const listed = field(exercise?.prompt, 'options');
      const options: Option[] = (Array.isArray(listed) ? listed : []).flatMap((o: unknown) => {
        const value = field(o, 'itemId');
        const text = field(o, 'text');
        return typeof value === 'string' && typeof text === 'string'
          ? [{ text, value, right: value === id }]
          : [];
      });
      return { card, word, options, started, ...(exercise ? { exercise } : {}) };
    }
    const right = solution(word.study, word.direction);
    const options =
      this.mode() === 'choose'
        ? chooseOptions(word.study, word.direction, this.cards.study(), this.rng).map(
            (text, i) => ({
              text,
              value: `${i}:${text}`,
              right: text === right,
            }),
          )
        : [];
    return { card, word, options, started };
  }

  private async gradeApp(q: Question, response: string, chosenText: string): Promise<void> {
    if (!q.exercise) return;
    const result = await this.game.core.answerCardWord(
      q.exercise,
      response,
      performance.now() - q.started,
    );
    this.game.answered();
    const known = result.grade.severity !== 'major';
    const note =
      result.grade.severity === 'minor'
        ? 'Counts — small slip.'
        : known
          ? ''
          : chosenText
            ? `You chose: ${chosenText}`
            : response
              ? `You typed: ${response}`
              : '';
    this.setAnswer(q, known, note);
  }

  /**
   * Shows the answer. A right one with nothing to decide (no usable weapon
   * against a monster) plays the card at once.
   */
  private setAnswer(q: Question, known: boolean, text: string): void {
    if (this.question() !== q) return;
    const solution = this.solutionText(q.word);
    this.answered.set({ known, text, solution, retry: !known });
    const choice =
      this.weaponChosen() &&
      q.card.role === 'monster' &&
      !!this.dungeon()?.weapon &&
      this.weaponOk(q.card);
    if (known && !choice) this.play(false, `Right: ${solution}${text ? ` (${text})` : ''}.`);
  }

  private closeQuestion(): void {
    this.question.set(undefined);
    this.answered.set(undefined);
    this.typed.set('');
    this.revealed.set(false);
    this.hidden.set([]);
    this.hint.set('');
    this.synonym.set('');
  }

  private effectText(card: PlayingCard, effect: PlayEffect | undefined): string {
    if (!effect) return '';
    switch (effect.kind) {
      case 'fight':
        if (effect.broke) return `The shield breaks: −${effect.damage} ♥`;
        return effect.damage === 0
          ? `The ${this.rankName(card)}${this.suitSymbol(card)} falls without a scratch.`
          : `${effect.withWeapon ? `With the ${this.weaponWord()}` : 'Barehanded'}: −${effect.damage} ♥`;
      case 'equip':
        return `New ${this.weaponWord()}: ${card.value}.`;
      case 'heal':
        return `+${effect.amount} ♥`;
      case 'wasted':
        return this.weaponChosen()
          ? 'Only one potion works per room — this one did nothing.'
          : 'Two potions in a row make you sick — this one did nothing.';
      case 'lost':
        return card.role === 'monster'
          ? 'Unknown word: you fight it barehanded.'
          : card.role === 'weapon'
            ? `Unknown word: the ${this.weaponWord()} is lost.`
            : 'Unknown word: the potion is lost.';
      default: {
        const exhaustive: never = effect;
        return exhaustive;
      }
    }
  }

  private finish(): void {
    const d = this.dungeon();
    if (!d || this.phase() !== 'play') return;
    this.closeQuestion();
    this.phase.set('end');
    const played = this.played;
    const streaks = streakRuns(this.answers, this.game.core.cardEconomy.streakLength);
    void this.cards.markLearnt(played).then(({ before, after }) => {
      const money = this.game.state()?.resources[this.money()] ?? 0;
      const { reward, action } = this.game.core.finishCards(d, {
        streaks,
        learntBefore: before,
        learntAfter: after,
      });
      this.reward.set(reward);
      if (action.ok)
        this.refund.set(Math.max(0, (action.state.resources[this.money()] ?? 0) - money));
    });
  }
}
