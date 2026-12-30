import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { soldiers, type HandTile, type Reward } from '@sprachzoo/core';
import { CastleService } from './castle.service';
import { handTileSvg } from './castle-svg';
import { amounts, castleErrorText, unitName } from './castle-text';
import { CastleUi } from './castle-ui';

type Which = 'report' | 'overflow' | 'offer' | 'rewards' | 'split' | undefined;

/** The small dialogs: the turn report, tile choices, rewards, splitting a group, no actions left. */
@Component({
  selector: 'app-castle-dialogs',
  template: `
    @switch (which()) {
      @case ('report') {
        @if (castle.report(); as r) {
          <div class="overlay castle-overlay">
            <div
              class="dialog castle-dialog"
              role="dialog"
              aria-modal="true"
              aria-label="Turn report"
            >
              <h2>Turn {{ r.turn }} is over</h2>
              @if (r.chronicle; as ch) {
                <p class="de">{{ ch[castle.theme.targetLang] }}</p>
                <details>
                  <summary>Translation</summary>
                  {{ ch[castle.theme.baseLang] }}
                </details>
              }
              @for (l of r.lines; track $index) {
                <p [class]="l.tone">{{ l.text }}</p>
              }
              @if (r.flows.length > 0) {
                <h3>Goods this turn</h3>
                @for (l of r.flows; track $index) {
                  <p [class]="'small ' + l.tone">{{ l.text }}</p>
                }
              }
              @if (battleNext()) {
                <p class="fb major">A battle follows.</p>
              }
              <p class="row">
                <button
                  type="button"
                  class="primary"
                  (click)="castle.report.set(undefined)"
                  autofocus
                >
                  {{ battleNext() ? 'To the battle' : 'Turn ' + (r.turn + 1) }}
                </button>
              </p>
            </div>
          </div>
        }
      }
      @case ('overflow') {
        <div class="overlay castle-overlay">
          <div class="dialog castle-dialog" role="dialog" aria-modal="true" aria-label="Hand full">
            <h2>Your hand is full</h2>
            <p>Let one tile go: the new one or one from your hand.</p>
            <div class="hand">
              @for (t of state()?.overflow ?? []; track $index) {
                <button
                  type="button"
                  class="slot full"
                  (click)="castle.act({ type: 'dropTile', index: $index })"
                  [innerHTML]="tile(t)"
                  [attr.aria-label]="'Let go of tile ' + ($index + 1)"
                ></button>
              }
            </div>
            <p class="muted small">Tap the tile to let go.</p>
          </div>
        </div>
      }
      @case ('offer') {
        <div class="overlay castle-overlay">
          <div
            class="dialog castle-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Choose a tile"
          >
            <h2>Choose a tile</h2>
            <div class="hand">
              @for (t of state()?.offer ?? []; track $index) {
                <button
                  type="button"
                  class="slot full big"
                  (click)="castle.act({ type: 'pickOffer', index: $index })"
                  [innerHTML]="tile(t)"
                  [attr.aria-label]="'Tile ' + ($index + 1)"
                ></button>
              }
            </div>
          </div>
        </div>
      }
      @case ('rewards') {
        <div class="overlay castle-overlay">
          <div
            class="dialog castle-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Victory reward"
          >
            <h2>Victory reward</h2>
            <p>
              Every reward also brings {{ spoils }} to the keep. Choose one{{
                (state()?.rewards ?? 0) > 1 ? ' (' + state()?.rewards + ' to choose)' : ''
              }}:
            </p>
            <div class="choices column">
              @for (r of rewards(); track r.id) {
                <button type="button" [disabled]="r.disabled" (click)="claim(r.id)">
                  <b>{{ r.label }}</b> · <span class="muted">{{ r.text }}</span>
                </button>
              }
            </div>
          </div>
        </div>
      }
      @case ('split') {
        @if (splitGroup(); as g) {
          <div class="overlay castle-overlay">
            <div
              class="dialog castle-dialog"
              role="dialog"
              aria-modal="true"
              aria-label="Split the group"
            >
              <h2>Split the group</h2>
              <p>{{ g.total }} soldiers. Who forms the new group?</p>
              @for (u of g.units; track u.id) {
                <p>
                  <label>
                    {{ u.name }} (of {{ u.n }})
                    <input
                      type="number"
                      min="0"
                      [max]="u.n"
                      [value]="take()[u.id] ?? 0"
                      (input)="setTake(u.id, $any($event.target).value)"
                    />
                  </label>
                </p>
              }
              <p class="muted">Both groups need at least one soldier.</p>
              @if (splitError(); as e) {
                <p class="bad" role="alert">{{ e }}</p>
              }
              <p class="row">
                <button type="button" class="primary" (click)="split(g.id)">Split</button>
                <button type="button" (click)="ui.splitting.set(undefined)">Cancel</button>
              </p>
            </div>
          </div>
        }
      }
    }
    @if (castle.noActionsToast() && which() === undefined && !castle.quiz()) {
      <div class="toast warn" role="alert">
        <b>No actions left this turn.</b>
        @if (moreActions()) {
          A practice session gives one more.
        }
        <p class="row">
          @if (moreActions()) {
            <button type="button" class="small primary" (click)="practice()">
              Practice (+1 action)
            </button>
          }
          <button type="button" class="small" [class.primary]="!moreActions()" (click)="endTurn()">
            End turn
          </button>
          <button type="button" class="small" (click)="castle.noActionsToast.set(false)">
            Later
          </button>
        </p>
      </div>
    }
  `,
})
export class CastleDialogsComponent {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  private readonly sanitizer = inject(DomSanitizer);
  readonly state = this.castle.state;
  readonly take = signal<Record<string, number>>({});
  readonly splitError = signal<string | undefined>(undefined);
  readonly spoils = amounts(this.castle, this.castle.content.pack.balance.victoryReward);

  readonly which = computed<Which>(() => {
    const s = this.castle.state();
    if (!s || this.castle.quiz()) return undefined;
    if (this.castle.report()) return 'report';
    if (s.battle) return undefined;
    if (s.overflow.length > 0) return 'overflow';
    if (s.offer.length > 0) return 'offer';
    if (s.rewards > 0) return 'rewards';
    if (this.ui.splitting() !== undefined) return 'split';
    return undefined;
  });

  readonly battleNext = computed(() => !!this.castle.state()?.battle);

  readonly moreActions = computed(
    () => (this.castle.state()?.extra ?? 0) < this.castle.content.pack.balance.extraActions,
  );

  readonly rewards = computed(
    (): { id: Reward; label: string; text: string; disabled: boolean }[] => {
      const s = this.castle.state();
      const max = this.castle.content.pack.balance.handMax;
      return [
        {
          id: 'move',
          label: 'Move token',
          text: 'lift a tile back into your hand',
          disabled: false,
        },
        {
          id: 'reroll',
          label: 'Reroll token',
          text: 'swap a tile in your hand for a new one',
          disabled: false,
        },
        {
          id: 'choose',
          label: 'Choice token',
          text: 'your next passed tile test offers three tiles',
          disabled: false,
        },
        {
          id: 'store',
          label: 'One more hand slot',
          text: `keep up to ${(s?.handMax ?? 1) + 1} tiles`,
          disabled: (s?.handMax ?? max) >= max,
        },
      ];
    },
  );

  constructor() {
    // A new split starts with half of each kind of soldier.
    effect(() => {
      const id = this.ui.splitting();
      const g = untracked(() => this.castle.state()?.groups.find((x) => x.id === id));
      this.splitError.set(undefined);
      this.take.set(
        g
          ? Object.fromEntries(Object.entries(g.units).map(([u, n]) => [u, Math.floor(n / 2)]))
          : {},
      );
    });
  }

  readonly splitGroup = computed(() => {
    const id = this.ui.splitting();
    const g = this.castle.state()?.groups.find((x) => x.id === id);
    if (!g) return undefined;
    return {
      id: g.id,
      total: soldiers(g.units),
      units: Object.entries(g.units).map(([u, n]) => ({
        id: u,
        n,
        name: unitName(this.castle, u),
      })),
    };
  });

  tile(t: HandTile): SafeHtml {
    // Our own markup, drawn from the game's content.
    return this.sanitizer.bypassSecurityTrustHtml(handTileSvg(this.castle.content, t, 72));
  }

  claim(reward: Reward): void {
    this.castle.act({ type: 'claimReward', reward });
  }

  setTake(unit: string, value: string): void {
    const n = Math.max(0, Math.floor(Number(value) || 0));
    this.take.update((t) => ({ ...t, [unit]: n }));
  }

  split(group: number): void {
    const r = this.castle.act({ type: 'split', group, units: { ...this.take() } });
    if (r.ok) this.ui.splitting.set(undefined);
    else this.splitError.set(castleErrorText(r.error));
  }

  practice(): void {
    this.castle.noActionsToast.set(false);
    void this.castle.practice();
  }

  endTurn(): void {
    this.castle.noActionsToast.set(false);
    this.ui.cancel();
    this.castle.endTurn();
  }
}
