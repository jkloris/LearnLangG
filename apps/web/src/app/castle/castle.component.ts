import { Component, computed, inject, type OnDestroy } from '@angular/core';
import { etaOf } from '@sprachzoo/core';
import { Fullscreen } from '../fullscreen';
import { GameToggleComponent } from '../game-toggle.component';
import { SaveFiles } from '../save-files.service';
import { CastleBattleComponent } from './castle-battle.component';
import { CastleDialogsComponent } from './castle-dialogs.component';
import { CastleHomeComponent } from './castle-home.component';
import { CastleInteriorComponent } from './castle-interior.component';
import { CastleMapComponent } from './castle-map.component';
import { CASTLE_LEARNER, CastleQuizComponent } from './castle-quiz.component';
import { CastleRivalComponent } from './castle-rival.component';
import { CastleService } from './castle.service';
import { goodName, turnsText } from './castle-text';
import { CastleUi, type CastleTab } from './castle-ui';

/** The castle: header, the map with its side panel, and the dialogs. */
@Component({
  selector: 'app-castle',
  imports: [
    CastleBattleComponent,
    CastleDialogsComponent,
    CastleHomeComponent,
    CastleInteriorComponent,
    CastleMapComponent,
    CastleQuizComponent,
    CastleRivalComponent,
    GameToggleComponent,
  ],
  providers: [CASTLE_LEARNER],
  host: { '(document:keydown)': 'key($event)' },
  template: `
    <div class="castle-app">
      @if (castle.state(); as s) {
        <header class="castle-top">
          <h1>{{ title }}</h1>
          <app-game-toggle />
          <span class="turn">Turn {{ s.turn }}</span>
          <span
            class="chip"
            [class.raid]="raidEta() !== undefined"
            [class.calm]="raidEta() === undefined"
          >
            {{ raidLabel() }}
          </span>
          <span class="res">
            @for (r of treasury(); track r.id) {
              <span class="chip" [title]="r.title"
                >{{ r.name }} <b>{{ r.value }}</b></span
              >
            }
            <span
              class="chip"
              [class.zero]="castle.actionsLeft() <= 0"
              title="Placing, building, harvesting, repairing and recruiting use an action"
            >
              Actions <b>{{ castle.actionsLeft() }}/{{ castle.actionsMax() }}</b>
            </span>
          </span>
          <span class="sp"></span>
          <span class="chip lvl" [title]="'Your level: ' + level()">{{ era() }}</span>
          <button
            type="button"
            class="more-toggle"
            [class.on]="ui.moreOpen()"
            [attr.aria-expanded]="ui.moreOpen()"
            title="Save, backup, new castle, full screen"
            (click)="ui.moreOpen.set(!ui.moreOpen())"
          >
            ☰
          </button>
          <span class="actions" [class.open]="ui.moreOpen()" (click)="closeMore($event)">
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
          <button type="button" class="primary end" [disabled]="!!s.battle" (click)="endTurn()">
            End turn {{ s.turn }}
          </button>
        </header>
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
        <main class="castle-main">
          <section class="mapbox"><app-castle-map /></section>
          <aside class="side">
            @if (ui.tab() === 'home') {
              <app-castle-home />
            } @else {
              <app-castle-rival />
            }
          </aside>
        </main>
        <app-castle-interior />
        <app-castle-dialogs />
        <app-castle-battle />
        <app-castle-quiz />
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
  readonly title = this.castle.theme.pack.name[this.castle.theme.targetLang] ?? 'Burg';
  readonly tabs: readonly { id: CastleTab; label: string }[] = [
    { id: 'home', label: 'Home map' },
    { id: 'rival', label: 'Rival map' },
  ];

  readonly treasury = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    return this.castle.content.pack.goods
      .filter((g) => g.treasury)
      .map((g) => ({
        id: g.id,
        name: goodName(this.castle, g.id),
        value: s.treasury[g.id] ?? 0,
        title:
          g.id === 'gold' ? 'Gold, from roads, markets and trade' : 'Knowledge, from monasteries',
      }));
  });

  readonly level = computed(() => {
    this.castle.learnerVersion();
    return this.castle.state() ? this.castle.core.level() : 'A2';
  });

  readonly era = computed(() => {
    const e = this.castle.content.pack.texts.era[this.level()];
    return e[this.castle.theme.targetLang] ?? '';
  });

  readonly raidEta = computed(() => {
    const s = this.castle.state();
    if (!s) return undefined;
    const etas = s.enemies
      .map((e) => etaOf(this.castle.content, s, e))
      .filter((x) => x !== undefined);
    return etas.length > 0 ? Math.min(...etas) : undefined;
  });

  readonly raidLabel = computed(() => {
    const eta = this.raidEta();
    const s = this.castle.state();
    if (eta !== undefined)
      return eta === 1 ? 'Raid strikes this End turn' : `Raid in ${turnsText(eta)}`;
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

  endTurn(): void {
    this.ui.cancel();
    this.castle.endTurn();
  }

  key(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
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
