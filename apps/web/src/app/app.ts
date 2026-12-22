import { Component, computed, effect, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { workCapacity, zooRating } from '@sprachzoo/core';
import { AcademyComponent } from './academy.component';
import { BriefingComponent } from './briefing.component';
import { CafeComponent } from './cafe.component';
import { CelebrationsComponent } from './celebration.component';
import { CommandsComponent } from './commands.component';
import { BreedingComponent } from './breeding.component';
import { CounterComponent } from './counter.component';
import { EventsPanelComponent } from './events-panel.component';
import { ExerciseComponent } from './exercise.component';
import { Fullscreen } from './fullscreen';
import { GameService } from './game.service';
import { MapUi, type PanelId } from './map-ui.service';
import { clockLabel, languageOutcomeOf, resourceName, stars } from './presentation';
import { ProgressComponent } from './progress.component';
import { ShopComponent } from './shop.component';
import { ZooPanelComponent } from './zoo-panel.component';
import { ZooViewComponent } from './zoo-view.component';

/** Panels that need more room than the narrow side panel. */
const WIDE: ReadonlySet<PanelId> = new Set(['events', 'academy', 'progress']);

@Component({
  selector: 'app-root',
  imports: [
    AcademyComponent,
    BriefingComponent,
    CafeComponent,
    CelebrationsComponent,
    CommandsComponent,
    CounterComponent,
    BreedingComponent,
    EventsPanelComponent,
    ExerciseComponent,
    ProgressComponent,
    ShopComponent,
    ZooPanelComponent,
    ZooViewComponent,
  ],
  template: `
    @if (game.state(); as s) {
      <div class="game">
        <app-zoo-view />

        <header class="topbar">
          <h1>{{ title }}</h1>
          <span class="resources">
            @for (r of resources(); track r.id) {
              <span class="resource" [title]="r.id"
                ><span class="de">{{ r.name }}</span> {{ r.value }}</span
              >
            }
          </span>
          <span class="spacer"></span>
          <span class="stars" [title]="ratingTitle()">{{ starsLabel() }}</span>
          <span class="work" title="Jobs your keepers can still do today"
            ><span class="word">keepers</span> {{ work().used }}/{{ work().capacity }}</span
          >
          <span class="clock">{{ clock() }}</span>
          <button
            type="button"
            class="more-toggle"
            [class.on]="moreOpen()"
            [attr.aria-expanded]="moreOpen()"
            title="Save, backup, new zoo, full screen"
            (click)="moreOpen.set(!moreOpen())"
          >
            ☰
          </button>
          <span class="actions" [class.open]="moreOpen()" (click)="closeMore($event)">
            <button type="button" class="link" (click)="save()" [title]="savedLabel()">save</button>
            <button
              type="button"
              class="link"
              (click)="backup()"
              title="Download your zoo and learning history as a file"
            >
              backup
            </button>
            <button
              type="button"
              class="link"
              (click)="restoreFile.click()"
              title="Load a backup file (replaces the current zoo and history)"
            >
              restore
            </button>
            <input
              #restoreFile
              type="file"
              accept=".json,application/json"
              hidden
              (change)="restore(restoreFile)"
            />
            <button type="button" class="link" (click)="newGame()">new zoo</button>
            @if (fullscreen.touch && !fullscreen.installed) {
              <button
                type="button"
                class="link"
                (click)="toggleFullscreen()"
                [title]="fullscreen.active() ? 'Leave full screen' : 'Hide the browser bars'"
              >
                {{ fullscreen.active() ? 'exit full screen' : 'full screen' }}
              </button>
            }
          </span>
          <span class="speed">
            @for (sp of speeds; track sp) {
              <button type="button" [class.on]="game.speed() === sp" (click)="game.speed.set(sp)">
                {{ sp === 0 ? '❚❚' : sp + '×' }}
              </button>
            }
          </span>
        </header>

        <nav class="menu" aria-label="Menu">
          @for (m of menu; track m.id) {
            <button
              type="button"
              [class.on]="ui.panel() === m.id"
              [attr.aria-expanded]="ui.panel() === m.id"
              (click)="ui.togglePanel(m.id)"
            >
              <span class="icon" aria-hidden="true">{{ m.icon }}</span>
              <span class="label">{{ m.label }}</span>
              @if (m.id === 'events' && openEvents() > 0) {
                <span class="badge">{{ openEvents() }}</span>
              }
            </button>
          }
        </nav>

        @if (ui.panel(); as p) {
          <section
            class="panel"
            [class.wide]="wide.has(p)"
            [class.minimized]="ui.minimized()"
            [attr.aria-label]="panelLabel(p)"
          >
            <button
              type="button"
              class="link close"
              title="Close"
              (click)="ui.panel.set(undefined)"
            >
              ×
            </button>
            @switch (p) {
              @case ('zoo') {
                <app-zoo-panel section="zoo" />
              }
              @case ('build') {
                <app-zoo-panel section="build" />
              }
              @case ('animals') {
                <app-zoo-panel section="animals" />
              }
              @case ('events') {
                <app-events-panel />
              }
              @case ('commands') {
                <app-commands />
              }
              @case ('academy') {
                <app-academy />
              }
              @case ('progress') {
                <app-progress />
              }
            }
          </section>
        }

        <button
          type="button"
          class="news-toggle"
          [class.on]="ui.newsOpen()"
          [attr.aria-expanded]="ui.newsOpen()"
          (click)="ui.toggleNews()"
        >
          📰 News
          @if (!ui.newsOpen() && unread() > 0) {
            <span class="badge">{{ unread() }}</span>
          }
        </button>
        @if (ui.newsOpen()) {
          <aside class="feed" aria-label="News">
            @for (f of game.feed(); track f.id) {
              <p [class]="f.tone">
                <small>Day {{ f.day }}</small> {{ f.text }}
              </p>
            } @empty {
              <p class="muted">Nothing new.</p>
            }
          </aside>
        }
      </div>

      <app-celebrations />

      @if (game.toast(); as t) {
        <div class="toast" role="status">{{ t }}</div>
      }

      @if (game.briefingDue() && !game.minigame()) {
        <div class="overlay">
          <div class="dialog wide">
            <app-briefing />
          </div>
        </div>
      }

      @if (game.interruption() && !game.briefingDue() && !game.minigame()) {
        <div class="overlay">
          <div class="dialog wide">
            <p class="muted small">Time stops while you deal with this.</p>
            <app-events-panel />
            <div class="toolbar">
              <button type="button" class="primary" (click)="game.interruption.set(false)">
                {{ openEvents() > 0 ? 'Later — back to the zoo' : 'Back to the zoo' }}
              </button>
            </div>
          </div>
        </div>
      }

      @if (game.counter() && !game.briefingDue() && !game.minigame()) {
        <div class="overlay">
          <div class="dialog wide">
            <app-counter />
          </div>
        </div>
      }

      @if (game.breeding() && !game.briefingDue() && !game.minigame()) {
        <div class="overlay">
          <div class="dialog wide">
            <app-breeding />
          </div>
        </div>
      }

      @if (game.cafe() && !game.briefingDue() && !game.minigame()) {
        <div class="overlay">
          <div class="dialog wide">
            <app-cafe />
          </div>
        </div>
      }

      @if (game.shop() && !game.briefingDue() && !game.minigame()) {
        <div class="overlay">
          <div class="dialog wide">
            <app-shop />
          </div>
        </div>
      }

      @if (game.minigame(); as m) {
        <div class="overlay">
          <div class="dialog">
            <h2>
              <span class="de">{{ m.purpose }}</span>
            </h2>
            <p class="muted">Answer well for a better result. Time is paused meanwhile.</p>
            <app-exercise [plan]="m.plan" context="minigame" (done)="m.resolve(outcome($event))" />
            <button type="button" class="link" (click)="game.cancelMinigame()">skip</button>
          </div>
        </div>
      }
    } @else {
      <p class="loading">{{ error() ?? 'Loading…' }}</p>
    }
  `,
})
export class App {
  readonly game = inject(GameService);
  readonly ui = inject(MapUi);
  readonly fullscreen = inject(Fullscreen);
  readonly error = signal<string | undefined>(undefined);
  readonly speeds = [0, 1, 2, 4];
  /** The ☰ menu of save, backup and the like, on small screens. */
  readonly moreOpen = signal(false);
  readonly wide = WIDE;
  readonly menu: readonly { id: PanelId; icon: string; label: string }[] = [
    { id: 'zoo', icon: '🏠', label: 'My zoo' },
    { id: 'build', icon: '🔨', label: 'Build' },
    { id: 'animals', icon: '🐾', label: 'Animals' },
    { id: 'events', icon: '📨', label: 'Events' },
    { id: 'commands', icon: '📋', label: 'Orders' },
    { id: 'academy', icon: '🎓', label: 'Academy' },
    { id: 'progress', icon: '📈', label: 'Progress' },
  ];
  readonly title = this.game.theme.pack.name[this.game.theme.baseLang] ?? this.game.theme.pack.id;
  readonly outcome = languageOutcomeOf;

  /** News entries that came in while the log was hidden. */
  private readonly seen = signal(0);
  readonly unread = computed(() => this.game.feed().filter((f) => f.id > this.seen()).length);

  readonly resources = computed(() => {
    const s = this.game.state();
    if (!s) return [];
    return this.game.theme.pack.resources.map((r) => ({
      id: r.id,
      name: resourceName(this.game.theme, r.id),
      value: Math.floor(s.resources[r.id] ?? 0),
    }));
  });

  readonly clock = computed(() => {
    const s = this.game.state();
    return s ? clockLabel(s.tick, this.game.core.balance.dayTicks) : '';
  });

  readonly openEvents = computed(() => {
    const s = this.game.state();
    return (s?.events.filter((e) => e.status === 'open').length ?? 0) + (s?.questions.length ?? 0);
  });

  readonly starsLabel = computed(() => stars(this.game.state()?.stars ?? 1));

  readonly ratingTitle = computed(() => {
    const s = this.game.state();
    if (!s) return '';
    const r = zooRating(s, this.game.theme);
    return `Zoo rating: ${r.points} points${r.next !== undefined ? ` (next star at ${r.next})` : ''}. Rated every evening.`;
  });

  readonly work = computed(() => {
    const s = this.game.state();
    return {
      used: s?.workToday ?? 0,
      capacity: s ? workCapacity(s, this.game.theme) : 0,
    };
  });

  readonly savedLabel = computed(() => {
    const t = this.game.lastSaved();
    return t === undefined ? 'Saves automatically' : `Saved ${new Date(t).toLocaleTimeString()}`;
  });

  /** A choice in the ☰ menu closes it. */
  closeMore(e: Event): void {
    if ((e.target as HTMLElement).closest('button')) this.moreOpen.set(false);
  }

  panelLabel(id: PanelId): string {
    return this.menu.find((m) => m.id === id)?.label ?? id;
  }

  async toggleFullscreen(): Promise<void> {
    if (!this.fullscreen.supported) {
      // iPhone Safari has no full screen for pages; a home-screen app opens without browser bars.
      this.game.note(
        'For full screen, tap Share, then “Add to Home Screen”, and open Sprachzoo from there',
        'info',
      );
      return;
    }
    try {
      await this.fullscreen.toggle();
    } catch {
      this.game.note('This browser did not allow full screen', 'bad');
    }
  }

  async save(): Promise<void> {
    await this.game.save();
    this.game.note('Game saved', 'info');
  }

  async backup(): Promise<void> {
    const data = await this.game.backup();
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sprachzoo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    this.game.note(`Backup downloaded (${data.answers.length} answers)`, 'good');
  }

  async restore(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      this.game.note(`Could not restore: ${file.name} is not a backup file`, 'bad');
      return;
    }
    if (
      !confirm(
        `Restore ${file.name}? Your current zoo and learning history are replaced by the backup's.`,
      )
    )
      return;
    if (await this.game.restore(raw)) {
      this.ui.stopTool();
      this.ui.selected.set(undefined);
      this.ui.panel.set(undefined);
    }
  }

  async newGame(): Promise<void> {
    if (!confirm('Start a new zoo? Your current zoo is lost; your vocabulary progress stays.'))
      return;
    await this.game.newGame();
    this.ui.stopTool();
    this.ui.selected.set(undefined);
    this.ui.panel.set(undefined);
  }

  constructor() {
    this.game.start().catch((e: unknown) => {
      this.error.set(`Could not start the game: ${String(e)}`);
    });
    // The installed app updates in the background; the new version starts on the next launch.
    const updates = inject(SwUpdate);
    if (updates.isEnabled) {
      updates.versionUpdates.subscribe((e) => {
        if (e.type === 'VERSION_READY') {
          this.game.note('A new version is ready: save, then reload or reopen the app', 'info');
        }
      });
    }
    // While the news are open, everything in them counts as read.
    effect(() => {
      const latest = this.game.feed()[0]?.id ?? 0;
      if (this.ui.newsOpen()) this.seen.set(latest);
    });
  }
}
