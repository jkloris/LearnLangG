import { Component, computed, inject, type OnDestroy } from '@angular/core';
import {
  analysisOf,
  citiesByAge,
  currentEra,
  etaOf,
  siegeOf,
  storageOf,
  wearStep,
} from '@sprachzoo/core';
import { Fullscreen } from '../fullscreen';
import { GameToggleComponent } from '../game-toggle.component';
import { SaveFiles } from '../save-files.service';
import { CastleBattleComponent } from './castle-battle.component';
import { CastleDialogsComponent } from './castle-dialogs.component';
import { CastleGermanComponent } from './castle-german.component';
import { CastleGuideComponent } from './castle-guide.component';
import { CastleHandComponent } from './castle-hand.component';
import { CastleInteriorComponent } from './castle-interior.component';
import { CastleKingdomComponent } from './castle-kingdom.component';
import { CastleLogComponent } from './castle-log.component';
import { CastleMapComponent } from './castle-map.component';
import { CastleNowComponent } from './castle-now.component';
import { CASTLE_LEARNER, CastleQuizComponent } from './castle-quiz.component';
import { CastleRivalComponent } from './castle-rival.component';
import { CastleService } from './castle.service';
import { CastleHints } from './castle-help';
import { isCut } from './castle-svg';
import { goodName, turnsText } from './castle-text';
import { CastleSiegeComponent } from './castle-siege.component';
import { CastleTileComponent } from './castle-tile.component';
import { CastleUi, type CastlePanel, type CastleTab } from './castle-ui';

/** A city this full of a good warns (the same as in the Kingdom tab). */
const NEAR_FULL = 0.85;

/** The castle: top bar, goods bar, the map with its sheet, the panel tabs, and the dialogs. */
@Component({
  selector: 'app-castle',
  imports: [
    CastleBattleComponent,
    CastleDialogsComponent,
    CastleGermanComponent,
    CastleGuideComponent,
    CastleHandComponent,
    CastleInteriorComponent,
    CastleKingdomComponent,
    CastleLogComponent,
    CastleMapComponent,
    CastleNowComponent,
    CastleQuizComponent,
    CastleRivalComponent,
    CastleSiegeComponent,
    CastleTileComponent,
    GameToggleComponent,
  ],
  providers: [CASTLE_LEARNER],
  host: { '(document:keydown)': 'key($event)' },
  template: `
    <div class="castle-app" [class.helping]="ui.help()">
      @if (castle.state(); as s) {
        <header class="castle-top">
          <h1>{{ title }}</h1>
          <app-game-toggle class="wide-only" />
          <span class="turn" [title]="actionsTitle()">
            T{{ s.turn }}
            <span class="dots" aria-hidden="true">
              @for (d of dots(); track $index) {
                <i [class.on]="d"></i>
              }
            </span>
            <span class="sr">{{ actionsTitle() }}</span>
          </span>
          <button
            type="button"
            class="chip"
            [class.raid]="raidEta() !== undefined || s.sieges.length > 0"
            [class.calm]="raidEta() === undefined && s.sieges.length === 0"
            [title]="raidLabel()"
            (click)="s.sieges[0] ? castle.siege.set(s.sieges[0].enemy) : ui.show('log')"
          >
            {{ raidLabel() }}
          </button>
          <span class="sp"></span>
          <span class="chip lvl" [title]="'Your level: ' + level()">{{ era() }}</span>
          <button
            type="button"
            class="help-toggle"
            [class.on]="ui.help()"
            [attr.aria-pressed]="ui.help()"
            title="Help: show hints again and explain things"
            (click)="ui.help.set(!ui.help())"
          >
            ?
          </button>
          <button
            type="button"
            class="primary end"
            [disabled]="!!s.battle"
            (click)="castle.requestEndTurn()"
          >
            End turn
          </button>
          <button
            type="button"
            class="more-toggle"
            [class.on]="ui.moreOpen()"
            [attr.aria-expanded]="ui.moreOpen()"
            title="Handbook, save, backup, new castle, full screen"
            (click)="ui.moreOpen.set(!ui.moreOpen())"
          >
            ☰
          </button>
          <span class="actions" [class.open]="ui.moreOpen()" (click)="closeMore($event)">
            <app-game-toggle class="phone-only" />
            <button type="button" class="link" (click)="ui.handbook.set('')">handbook</button>
            <button type="button" class="link" (click)="save()">save</button>
            <button
              type="button"
              class="link"
              (click)="files.download()"
              title="Download your zoo, your castle and your learning history as a file"
            >
              backup
            </button>
            <button
              type="button"
              class="link"
              (click)="restoreFile.click()"
              title="Load a backup file"
            >
              restore
            </button>
            <input
              #restoreFile
              type="file"
              accept=".json,application/json"
              hidden
              (change)="files.pick(restoreFile)"
            />
            <button type="button" class="link" (click)="newCastle()">new castle</button>
            @if (fullscreen.touch && !fullscreen.installed && fullscreen.supported) {
              <button type="button" class="link" (click)="fullscreen.toggle()">
                {{ fullscreen.active() ? 'exit full screen' : 'full screen' }}
              </button>
            }
          </span>
        </header>
        <button
          type="button"
          class="goods-bar"
          title="Goods of all cities: open Kingdom for each city"
          (click)="ui.show('kingdom')"
        >
          @for (g of goods(); track g.id) {
            <span class="gd" [class.warn]="g.warn" [title]="g.title">
              {{ g.name }} <b>{{ g.value }}</b>
              @if (g.delta) {
                <small [class]="g.delta > 0 ? 'up' : 'down'">{{ signed(g.delta) }}</small>
              }
            </span>
          }
        </button>
        @if (ui.phoneMap() || ui.tab() === 'rival') {
          <nav class="castle-tabs" role="tablist">
            @for (t of tabs; track t.id) {
              <button
                type="button"
                role="tab"
                [attr.aria-selected]="ui.tab() === t.id"
                (click)="tab(t.id)"
              >
                {{ t.label }}
              </button>
            }
          </nav>
        }
        <main
          class="castle-main"
          [class.panel-up]="!ui.phoneMap() && ui.tab() === 'home'"
          [class.rival]="ui.tab() === 'rival'"
        >
          <section class="mapbox">
            <app-castle-map />
            @if (ui.tab() === 'home') {
              <div class="map-bottom">
                @if (ui.selTile()) {
                  <app-castle-tile class="sheet" />
                }
                <div class="phone-strip">
                  <app-castle-hand [compact]="true" />
                  <button
                    type="button"
                    class="small"
                    [class.primary]="castle.actionsLeft() > 0"
                    (click)="castle.tileTest()"
                  >
                    Tile test
                  </button>
                </div>
              </div>
            }
          </section>
          <aside class="side">
            @if (ui.tab() === 'home') {
              <nav class="panel-tabs" role="tablist">
                @for (p of panels; track p.id) {
                  <button
                    type="button"
                    role="tab"
                    [attr.aria-selected]="ui.panel() === p.id"
                    (click)="ui.panel.set(p.id)"
                  >
                    {{ p.label }}
                    @if (p.id === 'kingdom' && warn()) {
                      <i class="badge" aria-label="needs you"></i>
                    }
                  </button>
                }
              </nav>
              @switch (ui.panel()) {
                @case ('now') {
                  <app-castle-now />
                }
                @case ('kingdom') {
                  <app-castle-kingdom />
                }
                @case ('german') {
                  <app-castle-german />
                }
                @case ('log') {
                  <app-castle-log />
                }
              }
            } @else {
              <app-castle-rival />
            }
          </aside>
        </main>
        <nav class="phone-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="ui.phoneMap() || ui.tab() === 'rival'"
            (click)="ui.phoneMap.set(true)"
          >
            Map
          </button>
          @for (p of panels; track p.id) {
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="!ui.phoneMap() && ui.tab() === 'home' && ui.panel() === p.id"
              (click)="ui.show(p.id)"
            >
              {{ p.label }}
              @if (p.id === 'kingdom' && warn()) {
                <i class="badge" aria-label="needs you"></i>
              }
            </button>
          }
        </nav>
        <app-castle-interior />
        <app-castle-dialogs />
        <app-castle-battle />
        <app-castle-siege />
        <app-castle-quiz />
        <app-castle-guide />
        @if (castle.toast(); as t) {
          <div class="toast" role="status">{{ t }}</div>
        }
      } @else {
        <p class="loading">{{ castle.error() ?? 'Loading…' }}</p>
      }
    </div>
  `,
})
export class CastleComponent implements OnDestroy {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  readonly files = inject(SaveFiles);
  readonly fullscreen = inject(Fullscreen);
  private readonly hints = inject(CastleHints);
  readonly title = this.castle.theme.pack.name[this.castle.theme.targetLang] ?? 'Burg';
  readonly tabs: readonly { id: CastleTab; label: string }[] = [
    { id: 'home', label: 'Home map' },
    { id: 'rival', label: 'Rival map' },
  ];
  readonly panels: readonly { id: CastlePanel; label: string }[] = [
    { id: 'now', label: 'Now' },
    { id: 'kingdom', label: 'Kingdom' },
    { id: 'german', label: 'German' },
    { id: 'log', label: 'Log' },
  ];

  /** One dot per action this turn, filled while it is left. */
  readonly dots = computed(() => {
    const left = this.castle.actionsLeft();
    return Array.from({ length: this.castle.actionsMax() }, (_, i) => i < left);
  });

  readonly actionsTitle = computed(
    () =>
      `${this.castle.actionsLeft()} of ${this.castle.actionsMax()} actions left (placing, building, harvesting, repairing, recruiting)`,
  );

  /**
   * The goods bar: the treasury, then each stored good summed over all
   * cities, with its change in the last End turn. A good almost full in a
   * city, or that would run out at last turn's pace, is highlighted.
   */
  readonly goods = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    const c = this.castle.content;
    const a = analysisOf(c, s);
    const change = this.castle.turnChange();
    const cities = citiesByAge(s);
    const room = new Map(cities.map((city) => [city.id, storageOf(c, s, city.id, a)]));
    const treasury = c.pack.goods
      .filter((g) => g.treasury)
      .map((g) => {
        const value = s.treasury[g.id] ?? 0;
        const delta = change?.treasury[g.id] ?? 0;
        return {
          id: g.id,
          name: goodName(this.castle, g.id),
          value,
          delta,
          warn: delta < 0 && value + delta < 0,
          title:
            g.id === 'gold'
              ? 'Gold, from finished roads and the market'
              : 'Knowledge, from monasteries; buys tokens (Now tab)',
        };
      });
    const stored = c.storedGoods.map((g) => {
      const value = cities.reduce((n, city) => n + (city.goods[g.id] ?? 0), 0);
      const delta = cities.reduce((n, city) => n + (change?.cities[city.id]?.[g.id] ?? 0), 0);
      const full = cities.some((city) => {
        const r = room.get(city.id) ?? 0;
        return r > 0 && (city.goods[g.id] ?? 0) >= r * NEAR_FULL;
      });
      return {
        id: g.id,
        name: goodName(this.castle, g.id),
        value,
        delta,
        warn: full || (delta < 0 && value + delta < 0),
        title: full ? 'Almost full in a city: more is lost' : 'All cities together',
      };
    });
    return [...treasury, ...stored.filter((g) => g.value > 0 || g.delta !== 0)];
  });

  /** Something in the Kingdom tab needs the player. */
  readonly warn = computed(() => {
    const s = this.castle.state();
    if (!s) return false;
    const c = this.castle.content;
    const a = analysisOf(c, s);
    return (
      this.goods().some((g) => g.warn) ||
      this.castle.foodWarnings().length > 0 ||
      Object.values(s.tiles).some(
        (t) =>
          wearStep(c, t) === 3 && Object.values(t.buildings).some((b) => c.building(b.id)?.make),
      ) ||
      Object.values(s.harvest).some((h) => h.open && h.refresh <= s.turn) ||
      Object.keys(s.tiles).some((k) => isCut(c, s, k, a))
    );
  });

  readonly level = computed(() => {
    this.castle.learnerVersion();
    return this.castle.state() ? this.castle.core.level() : 'A2';
  });

  /** The era reached, or until eras are defined, the one named by the level. */
  readonly era = computed(() => {
    const s = this.castle.state();
    const reached = s && currentEra(this.castle.content, s);
    const e = reached?.name ?? this.castle.content.pack.texts.era[this.level()];
    return e[this.castle.theme.targetLang] ?? '';
  });

  readonly raidEta = computed(() => {
    const s = this.castle.state();
    if (!s) return undefined;
    const etas = s.enemies
      .filter((e) => !siegeOf(s, e.id))
      .map((e) => etaOf(this.castle.content, s, e))
      .filter((x) => x !== undefined);
    return etas.length > 0 ? Math.min(...etas) : undefined;
  });

  readonly raidLabel = computed(() => {
    const eta = this.raidEta();
    const s = this.castle.state();
    if (s && s.sieges.length > 0) return 'Under siege';
    if (eta !== undefined) return eta === 1 ? 'Raid at End turn' : `Raid in ${turnsText(eta)}`;
    return s && s.enemies.length > 0 ? 'Raiders can’t reach you' : 'No raid';
  });

  constructor() {
    this.castle.enter().catch((e: unknown) => {
      this.castle.error.set(`Could not start the castle: ${String(e)}`);
    });
  }

  ngOnDestroy(): void {
    this.castle.leave();
    this.ui.cancel();
  }

  tab(t: CastleTab): void {
    this.ui.cancel();
    this.ui.tab.set(t);
    if (t === 'rival') this.hints.first('rival');
  }

  signed(n: number): string {
    return n > 0 ? `+${n}` : `${n}`;
  }

  closeMore(e: Event): void {
    if ((e.target as HTMLElement).closest('button')) this.ui.moreOpen.set(false);
  }

  async save(): Promise<void> {
    await this.castle.save();
    this.castle.note('Castle saved', 'info');
  }

  async newCastle(): Promise<void> {
    if (!confirm('Start a new castle? Your current castle is lost; your German stays.')) return;
    this.ui.reset();
    await this.castle.newCastle();
    this.ui.centre.update((n) => n + 1);
  }

  key(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    if (e.key === 'Escape' && this.ui.handbook() !== undefined) {
      this.ui.handbook.set(undefined);
      return;
    }
    if (e.key === 'Escape' && this.castle.siege() !== undefined && !this.castle.quiz()) {
      this.castle.siege.set(undefined);
      return;
    }
    if (e.key === 'Escape' && this.castle.confirmEnd()) {
      this.castle.confirmEnd.set(false);
      return;
    }
    if (target?.closest('input, textarea, select, .overlay')) return;
    if (this.castle.quiz() || this.castle.report() || this.castle.state()?.battle) return;
    if (this.ui.interior() !== undefined) {
      if (e.key === 'Escape') this.ui.interior.set(undefined);
      return;
    }
    if (e.key === 'r' || e.key === 'R') this.ui.rotate();
    else if (e.key === 'Escape') this.ui.cancel();
  }
}
