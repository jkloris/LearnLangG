import { Component, computed, inject, signal, type OnInit } from '@angular/core';
import {
  judgeOrder,
  missingSlot,
  servicePoints,
  type ActivitySlot,
  type Build,
  type Cefr,
  type LoadedActivity,
  type Order,
  type Part,
} from '@sprachzoo/core';
import { GameService } from './game.service';
import { IceCreamComponent } from './ice-cream.component';

interface Reaction {
  readonly role: string;
  readonly say: string;
  readonly good: boolean;
}

type Level = 'auto' | Cefr;
const LEVELS: readonly Level[] = ['auto', 'A2', 'B1', 'B2'];
/** Templates served lately are avoided for this many orders. */
const RECENT = 4;

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** `*…*` marks the words that matter: shown as marks only after "Wie bitte?". */
const segments = (text: string): { text: string; em: boolean }[] =>
  text.split('*').map((t, i) => ({ text: t, em: i % 2 === 1 }));

/**
 * A build-to-order counter for any activity pack: visitors order in German,
 * the player takes parts from the shelves (one per `one` slot, several of a
 * `many` slot, a choice of a `set` slot) and hands each build to the right
 * person. The menu board and notebook carry what the words leave out.
 * Packs with `look: 'ice-cream'` are drawn as ice creams; others as chips.
 */
@Component({
  selector: 'app-counter',
  imports: [IceCreamComponent],
  template: `
    @if (activity(); as act) {
      <div class="head">
        <h2>
          <span class="de">{{ act.pack.name.target }}</span>
          <small class="muted">{{ act.pack.name.base }}</small>
        </h2>
        <span
          class="rep"
          title="Reputation: perfect orders give 3, one slip or help 2, more slips 1"
          >♥ {{ progress().reputation }}</span
        >
        <span class="levels" role="group" aria-label="Order level">
          @for (l of levels; track l) {
            <button type="button" [class.on]="level() === l" (click)="setLevel(l)">
              {{ l === 'auto' ? 'auto (' + autoLevel() + ')' : l }}
            </button>
          }
        </span>
        <button
          type="button"
          class="link close"
          title="Back to the zoo"
          (click)="game.closeCounter()"
        >
          ×
        </button>
      </div>

      @if (order(); as o) {
        <div class="scene">
          <div
            class="bubble"
            [class.happy]="reaction()?.good"
            [class.cross]="reaction() && !reaction()?.good"
          >
            @if (reaction(); as r) {
              <span class="who">{{ personName(o, r.role) }}</span>
              <span class="de">{{ r.say }}</span>
            } @else {
              <span class="who">{{ personName(o, o.speaker) }}</span>
              <span class="de">
                @for (s of segments(o.text); track $index) {
                  @if (s.em && help()) {
                    <mark>{{ s.text }}</mark>
                  } @else {
                    <span>{{ s.text }}</span>
                  }
                }
              </span>
              @for (a of asked(); track $index) {
                <span class="you de">Du: {{ a.q }}</span>
                <span class="de">
                  @for (s of segments(a.a); track $index) {
                    @if (s.em && help()) {
                      <mark>{{ s.text }}</mark>
                    } @else {
                      <span>{{ s.text }}</span>
                    }
                  }
                </span>
              }
            }
          </div>
          <div class="people">
            @for (r of o.roles; track r.role) {
              @let p = act.person(r.person);
              <button
                type="button"
                class="person"
                [class.small]="p?.small"
                [class.speak]="r.role === o.speaker"
                [attr.aria-label]="'Give to ' + personName(o, r.role)"
                [disabled]="done()"
                (click)="give(r.role)"
              >
                <span class="fig">
                  @if (sprite(p?.sprite); as src) {
                    <img
                      [src]="src"
                      alt=""
                      [style.filter]="'hue-rotate(' + (p?.hue ?? 0) + 'deg)'"
                    />
                  }
                  @if (held()[r.role]; as b) {
                    <span class="held">
                      @if (iceCream()) {
                        <app-ice-cream [activity]="act" [build]="b" [size]="30" />
                      } @else {
                        <span class="chip">✓</span>
                      }
                    </span>
                  }
                </span>
                <span class="tag de">{{ personName(o, r.role) }}</span>
              </button>
            }
          </div>
        </div>

        @if (asking(); as q) {
          <div class="ask">
            <p class="small">You ask:</p>
            @for (opt of q; track opt.i) {
              <button type="button" class="de" (click)="ask(opt.i)">{{ opt.text }}</button>
            }
          </div>
        }

        <div class="counter">
          <div class="work">
            @for (slot of act.pack.slots; track slot.id) {
              <div class="shelf" [class.tubs]="slot.kind === 'many'">
                <span class="label de">{{ slot.label }}</span>
                @for (part of partsOf(act, slot); track part.id) {
                  @let out = o.soldOut.includes(part.id);
                  @let locked = !available().has(part.id);
                  <button
                    type="button"
                    [class.tub]="slot.kind === 'many'"
                    [class.on]="slot.kind !== 'many' && (hand()[slot.id] ?? []).includes(part.id)"
                    [class.out]="out"
                    [disabled]="out || locked || done()"
                    [title]="
                      locked ? 'Locked: ' + (part.source ?? 'not yet') : (part.info ?? part.name)
                    "
                    (click)="take(slot, part.id)"
                  >
                    @if (slot.kind === 'many') {
                      <span
                        class="ice"
                        [style.background]="locked || out ? null : part.color"
                      ></span>
                    }
                    <b class="de">{{ part.name }}</b>
                    @if (out) {
                      <small class="de">ausverkauft</small>
                    } @else if (locked) {
                      <small>🔒</small>
                    }
                  </button>
                }
              </div>
            }
            <div class="hand">
              @if (iceCream()) {
                <app-ice-cream [activity]="act" [build]="hand()" [size]="90" />
              }
              <div>
                <p class="small">
                  <b>In your hand:</b> <span class="de">{{ handText() || '–' }}</span>
                </p>
                <div class="toolbar">
                  <button type="button" [disabled]="done()" (click)="undo()">↶ undo</button>
                  <button type="button" [disabled]="done()" (click)="clear()">clear</button>
                  <button
                    type="button"
                    [disabled]="done() || help()"
                    title="The visitor repeats and stresses the important words (fewer points)"
                    (click)="help.set(true)"
                  >
                    <span class="de">Wie bitte?</span>
                  </button>
                </div>
                <p class="status" role="status">{{ status() }}</p>
              </div>
            </div>
          </div>

          <aside class="side">
            @if (act.pack.board; as board) {
              <div class="board">
                <span class="h de">{{ board.title }}</span>
                @for (part of boardParts(act, board.slot); track part.id) {
                  <div class="row" [class.out]="o.soldOut.includes(part.id)">
                    <b class="de">{{ part.name }}</b>
                    <span class="de">{{ part.info }}</span>
                    @for (c of board.columns; track c.prop) {
                      <span
                        class="dots"
                        [title]="c.label + ' ' + dots(part, c.prop, c.max).n + '/' + c.max"
                        >{{ dots(part, c.prop, c.max).text }}</span
                      >
                    }
                  </div>
                }
                <p class="key">
                  @for (c of board.columns; track c.prop; let i = $index) {
                    <span class="de">{{ i + 1 }}. ● = {{ c.label }}</span>
                  }
                </p>
              </div>
            }
            @if (o.note; as note) {
              <div class="paper de">{{ note }}</div>
            }
          </aside>
        </div>

        @if (done()) {
          <div class="result">
            <p>
              <b>+{{ points() }} ♥</b>
              @for (u of unlocked(); track u.id) {
                <span class="chip good"
                  >New: <span class="de">{{ u.name }}</span></span
                >
              }
            </p>
            @if (o.trap) {
              <p class="small"><b>The trap in this order:</b> {{ o.trap }}</p>
            }
            <button type="button" class="primary" (click)="next()">Next visitor</button>
          </div>
        }
      } @else {
        <p class="muted">
          No visitor right now: there are too few things on the shelves for an order at this level.
        </p>
      }

      @if (coming().length > 0) {
        <p class="small muted coming">
          Coming:
          @for (c of coming(); track c.id) {
            <span
              ><span class="de">{{ c.name }}</span> ({{ c.source }})</span
            >
          }
        </p>
      }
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
    .rep {
      font-weight: 700;
      color: #b23b5e;
    }
    .levels button.on,
    .shelf button.on {
      outline: 3px solid var(--accent);
    }
    .scene {
      margin-top: 0.5rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding: 0.75rem;
      border-radius: 8px;
      background: linear-gradient(
        #a9dcf7,
        #d9f1ff calc(100% - 70px),
        #7ab85c calc(100% - 70px),
        #69a64e
      );
    }
    .bubble {
      background: #fff;
      border: 3px solid #3f2631;
      border-radius: 14px;
      padding: 0.5rem 0.8rem;
      font-weight: 600;
      font-size: 1.05rem;
      line-height: 1.4;
    }
    .bubble.happy {
      background: #e9fbe9;
    }
    .bubble.cross {
      background: #fff1e6;
    }
    .bubble .who {
      display: block;
      font-size: 0.8rem;
      color: #8a6b75;
    }
    .bubble .you {
      display: block;
      font-weight: 400;
      font-style: italic;
      color: #6e5f66;
      margin-top: 0.3rem;
    }
    mark {
      background: #ffe066;
      border-radius: 3px;
      padding: 0 2px;
    }
    .people {
      display: flex;
      gap: 0.75rem;
      justify-content: flex-end;
      align-items: flex-end;
      flex-wrap: wrap;
    }
    .person {
      background: none;
      border: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      cursor: pointer;
    }
    .person .fig {
      position: relative;
      display: block;
    }
    .person img {
      width: 64px;
      image-rendering: pixelated;
      display: block;
    }
    .person.small img {
      width: 46px;
    }
    .person .held {
      position: absolute;
      right: -14px;
      bottom: 6px;
    }
    .person .tag {
      font-size: 0.8rem;
      font-weight: 700;
      background: #fff;
      border: 2px solid #3f2631;
      border-radius: 8px;
      padding: 0 6px;
      white-space: nowrap;
    }
    .person.speak .tag {
      background: #ffd34d;
    }
    .person:not(:disabled):hover img {
      transform: translateY(-3px);
    }
    .ask {
      margin-top: 0.5rem;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.3rem;
    }
    .ask p {
      margin: 0;
    }
    .counter {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 19rem;
      gap: 0.75rem;
      margin-top: 0.5rem;
    }
    @media (max-width: 760px) {
      .counter {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .shelf {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      align-items: center;
      margin-bottom: 0.5rem;
    }
    .shelf .label {
      width: 100%;
      font-size: 0.8rem;
      font-weight: 700;
      color: var(--muted);
    }
    .tubs button.tub {
      width: 5.2rem;
      padding: 0 0 4px;
      border: 3px solid #3f2631;
      border-radius: 8px;
      background: #e9eef2;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .tub .ice {
      height: 2rem;
      border-bottom: 3px solid #3f2631;
      background: repeating-linear-gradient(45deg, #b7bcc4 0 6px, #c6cbd2 6px 12px);
    }
    .tub b {
      font-size: 0.8rem;
      margin-top: 2px;
    }
    .tub small {
      font-size: 0.7rem;
      color: #8f2340;
      font-weight: 700;
    }
    .hand {
      display: flex;
      gap: 0.75rem;
      align-items: flex-end;
      border-top: 1px dashed var(--line);
      padding-top: 0.5rem;
    }
    .hand p {
      margin: 0;
    }
    .status {
      min-height: 1.2rem;
      color: var(--bad);
      font-weight: 600;
    }
    .board {
      background: #2f3b33;
      border: 6px solid #8a5a35;
      border-radius: 8px;
      color: #f5f1e6;
      padding: 0.5rem 0.6rem;
      font-size: 0.8rem;
    }
    .board .de {
      color: inherit;
    }
    .board .h {
      display: block;
      font-weight: 700;
      color: #d7e9d9;
      margin-bottom: 0.2rem;
    }
    .board .row {
      display: grid;
      grid-template-columns: 5.2em minmax(0, 1fr) auto auto;
      gap: 0.35rem;
      padding: 2px 0;
      border-bottom: 1px dashed #ffffff26;
    }
    .board .row.out {
      opacity: 0.55;
      text-decoration: line-through;
    }
    .board .dots {
      color: #ffd34d;
      letter-spacing: 1px;
      white-space: nowrap;
    }
    .board .key {
      margin: 0.3rem 0 0;
      color: #d7e9d9;
      display: flex;
      gap: 0.6rem;
    }
    .paper {
      margin-top: 0.6rem;
      background: #fffbe8;
      border: 2px solid #d9c27a;
      border-radius: 6px;
      padding: 0.4rem 0.6rem;
      font-size: 0.85rem;
      transform: rotate(-1deg);
    }
    .result {
      margin-top: 0.6rem;
      border-left: 4px solid var(--accent);
      padding: 0.3rem 0.75rem;
      background: var(--bg);
      border-radius: 6px;
    }
    .coming span + span::before {
      content: ' · ';
    }
  `,
})
export class CounterComponent implements OnInit {
  readonly game = inject(GameService);
  readonly levels = LEVELS;
  readonly segments = segments;

  readonly activity = computed(() => {
    const id = this.game.counter();
    return id === undefined ? undefined : this.game.core.activity(id);
  });
  readonly iceCream = computed(() => this.activity()?.pack.look === 'ice-cream');
  readonly progress = computed(() => {
    this.game.state();
    const act = this.activity();
    return act
      ? this.game.core.activityProgress(act.pack.id)
      : { reputation: 0, served: 0, perfect: 0 };
  });
  readonly available = computed(() => {
    this.game.state();
    const act = this.activity();
    return act ? this.game.core.availableParts(act.pack.id) : new Set<string>();
  });
  readonly coming = computed(() => {
    const act = this.activity();
    const open = this.available();
    return act ? act.pack.parts.filter((p) => !open.has(p.id) && p.source !== undefined) : [];
  });
  readonly autoLevel = computed(() => {
    this.game.learnerVersion();
    return this.game.core.activityLevel();
  });

  readonly level = signal<Level>('auto');
  readonly order = signal<Order | undefined>(undefined);
  readonly hand = signal<Build>({});
  readonly held = signal<Readonly<Record<string, Build>>>({});
  readonly askStep = signal(0);
  readonly asked = signal<readonly { q: string; a: string }[]>([]);
  readonly mistakes = signal(0);
  readonly help = signal(false);
  readonly done = signal(false);
  readonly reaction = signal<Reaction | undefined>(undefined);
  readonly status = signal('');
  readonly points = signal(0);
  readonly unlocked = signal<readonly Part[]>([]);
  private recent: string[] = [];
  private started = 0;

  /** The current question's options, in a shuffled order (`i` = index in the pack). */
  readonly asking = computed(() => {
    const o = this.order();
    const step = o?.ask?.[this.askStep()];
    if (!step || this.done()) return undefined;
    const opts = step.options.map((text, i) => ({ text, i }));
    const r = (this.askStep() + 1) % opts.length;
    return [...opts.slice(r), ...opts.slice(0, r)];
  });

  readonly handText = computed(() => {
    const act = this.activity();
    if (!act) return '';
    const hand = this.hand();
    return act.pack.slots
      .map((s) => (hand[s.id] ?? []).map((id) => act.part(id)?.name ?? id).join(', '))
      .filter((t) => t !== '')
      .join(' · ');
  });

  ngOnInit(): void {
    this.next();
  }

  setLevel(level: Level): void {
    this.level.set(level);
    this.next();
  }

  next(): void {
    const act = this.activity();
    if (!act) return;
    const l = this.level();
    const order = this.game.core.newOrder(act.pack.id, l === 'auto' ? undefined : l, this.recent);
    if (order) this.recent = [order.templateId, ...this.recent].slice(0, RECENT);
    this.order.set(order);
    this.hand.set({});
    this.held.set({});
    this.askStep.set(0);
    this.asked.set([]);
    this.mistakes.set(0);
    this.help.set(false);
    this.done.set(false);
    this.reaction.set(undefined);
    this.status.set('');
    this.points.set(0);
    this.unlocked.set([]);
    this.started = Date.now();
  }

  partsOf(act: LoadedActivity, slot: ActivitySlot): readonly Part[] {
    return act.pack.parts.filter((p) => p.slot === slot.id);
  }

  boardParts(act: LoadedActivity, slot: string): readonly Part[] {
    const open = this.available();
    return act.pack.parts.filter((p) => p.slot === slot && open.has(p.id));
  }

  dots(part: Part, prop: string, max: number): { n: number; text: string } {
    const v = part.props[prop];
    const n = typeof v === 'number' ? Math.max(0, Math.min(max, v)) : 0;
    return { n, text: '●'.repeat(n) + '○'.repeat(max - n) };
  }

  personName(order: Order, role: string): string {
    const id = order.roles.find((r) => r.role === role)?.person;
    const p = id === undefined ? undefined : this.activity()?.person(id);
    return cap(p?.name.nom ?? role);
  }

  sprite(id: string | undefined): string | undefined {
    const asset = id === undefined ? undefined : this.game.theme.pack.assets[id];
    return asset?.kind === 'image' ? asset.src : undefined;
  }

  private edit(change: (hand: Build) => Build): void {
    if (this.done()) return;
    this.hand.set(change(this.hand()));
    this.status.set('');
    if (this.reaction() && !this.reaction()?.good) this.reaction.set(undefined);
  }

  take(slot: ActivitySlot, id: string): void {
    this.edit((hand) => {
      const now = hand[slot.id] ?? [];
      switch (slot.kind) {
        case 'one':
          return { ...hand, [slot.id]: now[0] === id ? [] : [id] };
        case 'many':
          return now.length < slot.max ? { ...hand, [slot.id]: [...now, id] } : hand;
        case 'set':
          return {
            ...hand,
            [slot.id]: now.includes(id) ? now.filter((x) => x !== id) : [...now, id],
          };
        default: {
          const _exhaustive: never = slot;
          return _exhaustive;
        }
      }
    });
  }

  /** Takes back the last part of the first `many` slot that has one. */
  undo(): void {
    const act = this.activity();
    if (!act) return;
    this.edit((hand) => {
      const slot = [...act.pack.slots].reverse().find((s) => (hand[s.id]?.length ?? 0) > 0);
      return slot ? { ...hand, [slot.id]: (hand[slot.id] ?? []).slice(0, -1) } : hand;
    });
  }

  clear(): void {
    this.edit(() => ({}));
  }

  ask(index: number): void {
    const o = this.order();
    const act = this.activity();
    const step = o?.ask?.[this.askStep()];
    if (!o || !act || !step) return;
    if (index === 0) {
      this.asked.update((a) => [...a, { q: step.options[0] ?? '', a: step.answer }]);
      this.askStep.update((s) => s + 1);
      this.reaction.set(undefined);
    } else {
      this.mistakes.update((m) => m + 1);
      this.reaction.set({ role: o.speaker, say: act.pack.lines.confused, good: false });
    }
  }

  give(role: string): void {
    const o = this.order();
    const act = this.activity();
    if (!o || !act || this.done()) return;
    if (this.asking()) {
      this.status.set('Ask first what they would like.');
      return;
    }
    const missing = missingSlot(act, this.hand());
    if (missing !== null) {
      this.status.set(`Missing: ${act.slot(missing)?.label ?? missing}`);
      return;
    }
    this.held.update((h) => ({ ...h, [role]: this.hand() }));
    this.hand.set({});
    this.status.set('');
    this.reaction.set(undefined);
    if (o.roles.every((r) => this.held()[r.role] !== undefined)) void this.judge(o, act);
  }

  private async judge(o: Order, act: LoadedActivity): Promise<void> {
    const verdict = judgeOrder(act, o, this.held());
    if (!verdict.ok) {
      this.mistakes.update((m) => m + 1);
      this.reaction.set({ role: verdict.role, say: verdict.mismatch.say, good: false });
      return;
    }
    this.done.set(true);
    const outcome = { mistakes: this.mistakes(), help: this.help() };
    this.points.set(servicePoints(outcome));
    const thanks = act.pack.lines.thanks;
    this.reaction.set({
      role: o.speaker,
      say: thanks[Math.floor(Math.random() * thanks.length)] ?? '',
      good: true,
    });
    const result = await this.game.serveOrder(o, outcome, Date.now() - this.started);
    this.unlocked.set(result.unlocked);
    for (const u of result.unlocked)
      this.game.showToast(`New at the ${act.pack.name.base}: ${u.name}!`);
  }
}
