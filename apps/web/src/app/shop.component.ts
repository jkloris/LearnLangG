import { Component, computed, inject, signal, type OnDestroy } from '@angular/core';
import {
  isHelper,
  isRare,
  packPrice,
  type BoostOrder,
  type CardGamePack,
  type Collectable,
  type GradeResult,
  type Prize,
  type SentenceBuilderExercise,
} from '@sprachzoo/core';
import { CardArtService } from './card-art';
import { FocusDirective } from './focus.directive';
import { GameService } from './game.service';
import { ERROR_LABELS, homeName } from './presentation';
import { TileBuilderComponent } from './tile-builder.component';

interface Opened {
  readonly items: readonly { readonly item: Collectable; readonly duplicate: boolean }[];
  readonly refund: number;
}

interface Boosting {
  readonly order: BoostOrder;
  readonly exercise: SentenceBuilderExercise;
  readonly timeLimitMs: number;
  readonly target?: string;
}

interface BoostOutcome {
  readonly grade: GradeResult;
  readonly message: string;
  readonly good: boolean;
}

/**
 * The Souvenirladen: Jetons buy helpers for the card game, boosts for the
 * zoo (each started by saying it in German) and mystery packs of sleeves,
 * stickers and, rarely, a bird from a partner zoo.
 */
@Component({
  selector: 'app-shop',
  imports: [FocusDirective, TileBuilderComponent],
  template: `
    @if (pack(); as p) {
      <div class="head">
        <h2>
          <span class="de">Souvenirladen</span>
          <small class="muted">souvenir shop</small>
        </h2>
        <span class="jetons">◉ {{ jetons() }} Jetons</span>
        <span class="tabs" role="tablist">
          @for (t of tabs; track t.id) {
            <button type="button" [class.on]="tab() === t.id" (click)="tab.set(t.id)">
              {{ t.name }}
            </button>
          }
        </span>
        <button type="button" class="link close" title="Back to the zoo" (click)="game.closeShop()">
          ×
        </button>
      </div>

      @if (boosting(); as b) {
        <div class="task">
          <p class="prompt">
            Say in German: <strong>{{ b.order.phrasing.en }}</strong>
          </p>
          @if (!boostOutcome()) {
            <div class="timer"><div [style.width.%]="timeLeftPct()"></div></div>
          }
          <app-tile-builder
            [tiles]="b.exercise.prompt.tiles"
            [disabled]="!!boostOutcome()"
            (changed)="placed.set($event)"
            (submit)="submitBoost()"
          />
          @if (boostOutcome(); as o) {
            <div class="feedback">
              <strong [class.good]="o.good" [class.bad]="!o.good">{{ o.message }}</strong>
              @if (o.grade.verdict !== 'correct') {
                <span
                  >Correct: <span class="de">{{ o.grade.expected }}</span></span
                >
              }
              <ul>
                @for (e of o.grade.errors; track $index) {
                  <li>{{ errorLabel(e.code) }}</li>
                }
              </ul>
              <button type="button" appFocus (click)="endBoost()">Continue</button>
            </div>
          } @else {
            <div class="toolbar">
              <button
                type="button"
                class="primary"
                [disabled]="placed().length === 0"
                (click)="submitBoost()"
              >
                Say it
              </button>
              <button type="button" class="link" (click)="endBoost()">not now</button>
            </div>
          }
        </div>
      } @else {
        @switch (tab()) {
          @case ('packs') {
            <div class="packs">
              <div class="pack-box">
                <div class="wrapper">?</div>
                <div>
                  <h3>Mystery pack</h3>
                  <p class="muted">
                    {{ packSize }} surprises: card sleeves (over {{ sleeveTotal() }} designs),
                    animal stickers — and now and then a bird from a partner zoo. Doubles give
                    {{ economy().duplicateRefund }} Jetons back.
                  </p>
                  <button
                    type="button"
                    class="primary"
                    [disabled]="jetons() < price()"
                    (click)="buyPack()"
                  >
                    @if (price() === 0) {
                      Open your free starter pack
                    } @else {
                      Open one · {{ price() }} ◉
                    }
                  </button>
                </div>
              </div>
              @if (opened(); as o) {
                <div class="reveal">
                  @for (x of o.items; track $index) {
                    <div
                      class="got"
                      [class.rare]="rare(x.item)"
                      [style.animation-delay.ms]="$index * 250"
                    >
                      @switch (x.item.kind) {
                        @case ('sleeve') {
                          <div class="sleeve" [innerHTML]="sleeveArt(x.item)"></div>
                        }
                        @case ('sticker') {
                          <div class="sticker" [innerHTML]="stickerArt(x.item)"></div>
                        }
                        @case ('item') {
                          <div class="item">🦜</div>
                        }
                      }
                      <span class="de">{{ art.describe(x.item) }}</span>
                      @if (x.duplicate) {
                        <small class="muted">double (+{{ economy().duplicateRefund }} ◉)</small>
                      } @else if (rare(x.item)) {
                        <small class="rare-tag">rare!</small>
                      }
                    </div>
                  }
                </div>
              }
            </div>
          }

          @case ('prizes') {
            <div class="prizes">
              @for (z of forSale(); track z.id) {
                <div class="prize">
                  <div>
                    <strong class="de">{{ z.name.target }}</strong>
                    <small class="muted">{{ z.name.base }}</small>
                    <p class="muted">{{ z.info }}</p>
                  </div>
                  <span class="own">owned {{ owned(z.id) }}</span>
                  <button type="button" [disabled]="jetons() < (z.price ?? 0)" (click)="buy(z)">
                    {{ z.price }} ◉
                  </button>
                </div>
              }
            </div>
          }

          @case ('bag') {
            <div class="prizes">
              @for (z of inBag(); track z.id) {
                <div class="prize">
                  <div>
                    <strong class="de">{{ z.name.target }}</strong> ×{{ owned(z.id) }}
                    <p class="muted">{{ z.info }}</p>
                  </div>
                  @if (helper(z)) {
                    <small class="muted">used at the card table</small>
                  } @else {
                    @let targets = targetsFor(z);
                    @if (targets !== null) {
                      <select [value]="target()" (change)="target.set($any($event.target).value)">
                        <option value="">— choose —</option>
                        @for (t of targets; track t.uid) {
                          <option [value]="t.uid">{{ t.name }}</option>
                        }
                      </select>
                    }
                    <button
                      type="button"
                      class="primary"
                      [disabled]="targets !== null && (targets.length === 0 || !targetOk(targets))"
                      [title]="targets !== null && targets.length === 0 ? noTargetText(z) : ''"
                      (click)="startBoost(z)"
                    >
                      Use
                    </button>
                    @if (targets !== null && targets.length === 0) {
                      <small class="muted">{{ noTargetText(z) }}</small>
                    }
                  }
                </div>
              } @empty {
                <p class="muted">Nothing here yet — prizes bought with Jetons wait here.</p>
              }
            </div>
          }

          @case ('album') {
            <h3>
              Card sleeves <small class="muted">{{ sleevesOwned().length }}</small>
            </h3>
            <div class="sleeves">
              <button
                type="button"
                class="sleeve-pick"
                [class.on]="!equipped()"
                (click)="equip(null)"
              >
                <div class="plainback"></div>
                <small>plain</small>
              </button>
              @for (code of sleevesOwned(); track code) {
                <button
                  type="button"
                  class="sleeve-pick"
                  [class.on]="equipped() === code"
                  [title]="art.sleeveText(code).name + ' (' + art.sleeveText(code).rarity + ')'"
                  (click)="equip(code)"
                >
                  <div class="sleeve small" [innerHTML]="art.sleeve(code)"></div>
                  <small>{{ art.sleeveText(code).rarity }}</small>
                </button>
              }
            </div>
            <h3>
              Sticker album
              <small class="muted">{{ stickersOwned() }}/{{ p.stickers.length }}</small>
            </h3>
            <div class="album">
              @for (s of p.stickers; track s) {
                <div class="slot" [class.missing]="!hasSticker(s)">
                  <div class="sticker" [innerHTML]="art.sticker(s, hasGold(s))"></div>
                </div>
              }
            </div>
          }
        }
      }
      @if (message(); as m) {
        <p class="msg">{{ m }}</p>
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
    .jetons {
      font-weight: 700;
      color: #8a5a00;
    }
    .tabs button.on,
    .sleeve-pick.on {
      outline: 3px solid var(--accent);
    }
    .toolbar {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      margin-top: 0.5rem;
    }
    .pack-box {
      display: flex;
      gap: 1rem;
      align-items: center;
      margin-top: 0.75rem;
    }
    .pack-box h3 {
      margin: 0;
    }
    .wrapper {
      width: 84px;
      height: 118px;
      border-radius: 10px;
      background: linear-gradient(135deg, #6a3df0, #e0457b 60%, #ffb347);
      color: #fff;
      font-size: 3rem;
      font-weight: 800;
      display: grid;
      place-items: center;
      box-shadow: 0 4px 10px #0004;
    }
    .reveal {
      display: flex;
      gap: 0.75rem;
      flex-wrap: wrap;
      margin-top: 1rem;
    }
    .got {
      width: 9.5rem;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.25rem;
      text-align: center;
      font-size: 0.85rem;
      animation: flip 0.45s ease-out both;
    }
    .got.rare .sleeve,
    .got.rare .item {
      box-shadow: 0 0 14px 4px #ffd54a;
    }
    .rare-tag {
      color: #b7791f;
      font-weight: 700;
    }
    @keyframes flip {
      from {
        transform: rotateY(90deg) scale(0.8);
        opacity: 0;
      }
      to {
        transform: none;
        opacity: 1;
      }
    }
    .sleeve ::ng-deep svg {
      width: 90px;
      height: 126px;
      display: block;
    }
    .sleeve {
      border-radius: 8px;
      overflow: hidden;
    }
    .sleeve.small ::ng-deep svg {
      width: 60px;
      height: 84px;
    }
    .sticker ::ng-deep svg {
      width: 90px;
      height: 90px;
      display: block;
    }
    .item {
      width: 90px;
      height: 126px;
      display: grid;
      place-items: center;
      font-size: 3rem;
      border-radius: 8px;
      background: #fff6d6;
    }
    .prizes {
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      margin-top: 0.75rem;
    }
    .prize {
      display: flex;
      gap: 0.75rem;
      align-items: center;
      border-bottom: 1px solid #eee;
      padding-bottom: 0.4rem;
    }
    .prize > div {
      flex: 1;
    }
    .prize p {
      margin: 0.1rem 0 0;
      font-size: 0.85rem;
    }
    .own {
      font-size: 0.8rem;
      color: #555;
    }
    .sleeves {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .sleeve-pick {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.15rem;
      padding: 0.25rem;
    }
    .plainback {
      width: 60px;
      height: 84px;
      border-radius: 6px;
      background: #8b1e2d;
    }
    .album {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
      gap: 0.4rem;
    }
    .slot.missing {
      filter: grayscale(1) brightness(1.6);
      opacity: 0.35;
    }
    .task .prompt {
      font-size: 1.05rem;
    }
    .timer {
      height: 6px;
      background: #eee;
      border-radius: 3px;
      overflow: hidden;
      margin-bottom: 0.5rem;
    }
    .timer div {
      height: 100%;
      background: var(--accent);
    }
    .good {
      color: #1d7a3a;
    }
    .bad {
      color: #b0302a;
    }
    .msg {
      font-weight: 600;
    }
  `,
})
export class ShopComponent implements OnDestroy {
  readonly game = inject(GameService);
  readonly art = inject(CardArtService);

  readonly tabs = [
    { id: 'packs', name: 'Packs' },
    { id: 'prizes', name: 'Prizes' },
    { id: 'bag', name: 'My prizes' },
    { id: 'album', name: 'Collection' },
  ] as const;
  readonly tab = signal<(typeof this.tabs)[number]['id']>('packs');
  readonly opened = signal<Opened | undefined>(undefined);
  readonly message = signal('');
  readonly target = signal('');

  readonly boosting = signal<Boosting | undefined>(undefined);
  readonly boostOutcome = signal<BoostOutcome | undefined>(undefined);
  readonly placed = signal<readonly string[]>([]);
  readonly timeLeftPct = signal(100);
  private timer: ReturnType<typeof setInterval> | undefined;
  private started = 0;
  private submitting = false;
  readonly packSize = 4;

  readonly pack = computed<CardGamePack | undefined>(() => {
    this.game.state();
    return this.game.core.cardGame();
  });
  readonly economy = computed(() => this.game.core.cardEconomy);
  private readonly cardState = computed(() => this.game.state()?.cards);
  readonly jetons = computed(() => this.cardState()?.jetons ?? 0);
  readonly equipped = computed(() => this.cardState()?.sleeve);
  readonly price = computed(() => packPrice(this.cardState()?.packs ?? 0, this.economy()));

  readonly forSale = computed(() =>
    (this.pack()?.prizes ?? []).filter((p) => p.price !== undefined),
  );
  readonly inBag = computed(() => (this.pack()?.prizes ?? []).filter((p) => this.owned(p.id) > 0));

  readonly sleeveTotal = computed(() => {
    const s = this.pack()?.sleeves;
    if (!s) return 0;
    const inks = Math.min(...s.palettes.map((p) => p.inks.length));
    const total =
      s.palettes.length *
      s.patterns.length *
      inks *
      s.borders.length *
      (s.emblems.length + 1) *
      s.finishes.length;
    return Math.floor(total / 100) * 100;
  });

  readonly sleevesOwned = computed(() =>
    (this.cardState()?.owned ?? []).filter(
      (k) => !k.startsWith('t.') && !k.startsWith('g.') && !k.startsWith('i.'),
    ),
  );
  readonly stickersOwned = computed(
    () => (this.pack()?.stickers ?? []).filter((s) => this.hasSticker(s)).length,
  );

  ngOnDestroy(): void {
    this.stop();
  }

  owned(id: string): number {
    return this.cardState()?.items[id] ?? 0;
  }

  hasSticker(id: string): boolean {
    const owned = this.cardState()?.owned ?? [];
    return owned.includes(`t.${id}`) || owned.includes(`g.${id}`);
  }

  hasGold(id: string): boolean {
    return (this.cardState()?.owned ?? []).includes(`g.${id}`);
  }

  rare(item: Collectable): boolean {
    return isRare(item);
  }

  helper(z: Prize): boolean {
    return isHelper(z);
  }

  sleeveArt(item: Collectable) {
    return item.kind === 'sleeve' ? this.art.sleeve(item.code) : '';
  }

  stickerArt(item: Collectable) {
    return item.kind === 'sticker' ? this.art.sticker(item.id, item.gold) : '';
  }

  buyPack(): void {
    this.message.set('');
    const result = this.game.dispatch({ type: 'buyPack' });
    if (!result.ok) return;
    const event = result.events.find((e) => e.type === 'packOpened');
    if (event?.type === 'packOpened') {
      this.opened.set({ items: event.items, refund: event.refund });
      if (event.items.some((x) => x.item.kind === 'item')) {
        this.message.set('A partner zoo sends you a bird! Find it under “My prizes”.');
      }
    }
  }

  buy(z: Prize): void {
    this.message.set('');
    if (this.game.dispatch({ type: 'buyPrize', prize: z.id }).ok) {
      this.message.set(`Bought: ${z.name.target}.`);
    }
  }

  equip(code: string | null): void {
    this.game.dispatch({ type: 'equipSleeve', code });
  }

  /**
   * Where a boost can go: null if it needs no target; else the animals or
   * homes the zoo's rules accept now (checked, so nobody answers for nothing).
   */
  targetsFor(z: Prize): { uid: string; name: string }[] | null {
    const state = this.game.state();
    if (!state) return null;
    const ok = (uid: string) =>
      this.game.core.check({ type: 'useBoost', prize: z.id, target: uid }) === null;
    switch (z.effect.kind) {
      case 'luckyEgg':
        return state.agents
          .filter((a) => a.cage !== undefined && ok(a.uid))
          .map((a) => ({
            uid: a.uid,
            name: `${a.name ?? 'Vogel'} (${homeName(this.game.theme, a.homeUid ?? '', state)})`,
          }));
      case 'creature':
        return state.structures
          .filter((s) => ok(s.uid))
          .map((s) => ({ uid: s.uid, name: homeName(this.game.theme, s.uid, state) }));
      default:
        return null;
    }
  }

  targetOk(targets: readonly { uid: string }[]): boolean {
    return targets.some((t) => t.uid === this.target());
  }

  noTargetText(z: Prize): string {
    return z.effect.kind === 'luckyEgg'
      ? 'Needs a breeding pair in a cage.'
      : 'Needs a home with room for it.';
  }

  startBoost(z: Prize): void {
    this.message.set('');
    const order = this.game.core.boostOrder(z.id);
    if (!order) return;
    const targets = this.targetsFor(z);
    const target = targets === null ? undefined : this.target();
    if (targets !== null && !targets.some((t) => t.uid === target)) return;
    if (!this.game.possible({ type: 'useBoost', prize: z.id, ...(target ? { target } : {}) }))
      return;
    const plan = this.game.core.planBoost(order);
    this.boosting.set({
      order,
      exercise: plan.exercise,
      timeLimitMs: plan.timeLimitMs,
      ...(target ? { target } : {}),
    });
    this.boostOutcome.set(undefined);
    this.placed.set([]);
    this.started = performance.now();
    this.submitting = false;
    this.timeLeftPct.set(100);
    this.stop();
    this.timer = setInterval(() => {
      const left = 1 - (performance.now() - this.started) / plan.timeLimitMs;
      this.timeLeftPct.set(Math.max(0, left * 100));
      if (left <= 0) void this.submitBoost();
    }, 100);
  }

  async submitBoost(): Promise<void> {
    const b = this.boosting();
    if (!b || this.submitting || this.boostOutcome()) return;
    this.submitting = true;
    this.stop();
    const { submission, action } = await this.game.core.giveBoost(
      b.order,
      b.exercise,
      this.placed(),
      performance.now() - this.started,
      b.target,
    );
    this.game.answered();
    const grade = submission.grade;
    const good = action.ok;
    const message = !action.ok
      ? grade.severity === 'major'
        ? 'Not understood — the prize stays in your bag. Try again!'
        : `Understood, but it can’t be done (${this.game.errorText(action.error)}).`
      : grade.severity === 'none'
        ? `Understood! ${b.order.prize.name.target} is on its way.`
        : `Understood, despite small slips. ${b.order.prize.name.target} is on its way.`;
    this.boostOutcome.set({ grade, message, good });
  }

  endBoost(): void {
    this.stop();
    this.boosting.set(undefined);
    this.boostOutcome.set(undefined);
    this.target.set('');
  }

  errorLabel(code: GradeResult['errors'][number]['code']): string {
    return ERROR_LABELS[code];
  }

  private stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }
}
