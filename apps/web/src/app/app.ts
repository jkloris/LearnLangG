import { Component, computed, inject, signal } from '@angular/core';
import { workCapacity, zooRating } from '@sprachzoo/core';
import { AcademyComponent } from './academy.component';
import { BriefingComponent } from './briefing.component';
import { CelebrationsComponent } from './celebration.component';
import { CommandsComponent } from './commands.component';
import { EventsPanelComponent } from './events-panel.component';
import { ExerciseComponent } from './exercise.component';
import { GameService } from './game.service';
import { clockLabel, languageOutcomeOf, resourceName, stars } from './presentation';
import { ProgressComponent } from './progress.component';
import { ZooViewComponent } from './zoo-view.component';

type Tab = 'zoo' | 'events' | 'commands' | 'academy' | 'progress';

@Component({
  selector: 'app-root',
  imports: [
    AcademyComponent,
    BriefingComponent,
    CelebrationsComponent,
    CommandsComponent,
    EventsPanelComponent,
    ExerciseComponent,
    ProgressComponent,
    ZooViewComponent,
  ],
  template: `
    @if (game.state(); as s) {
      <header>
        <h1>{{ title }}</h1>
        @for (r of resources(); track r.id) {
          <span class="resource" [title]="r.id"
            ><span class="de">{{ r.name }}</span> {{ r.value }}</span
          >
        }
        <span class="spacer"></span>
        <span class="stars" [title]="ratingTitle()">{{ starsLabel() }}</span>
        <span class="work" title="Jobs your keepers can still do today"
          >keepers {{ work().used }}/{{ work().capacity }}</span
        >
        <span class="clock">{{ clock() }}</span>
        <button type="button" class="link" (click)="save()" [title]="savedLabel()">save</button>
        <button type="button" class="link" (click)="newGame()">new zoo</button>
        <span class="speed">
          @for (sp of speeds; track sp) {
            <button type="button" [class.on]="game.speed() === sp" (click)="game.speed.set(sp)">
              {{ sp === 0 ? '❚❚' : sp + '×' }}
            </button>
          }
        </span>
      </header>

      <nav>
        @for (t of tabs; track t.id) {
          <button type="button" [class.on]="tab() === t.id" (click)="tab.set(t.id)">
            {{ t.label }}
            @if (t.id === 'events' && openEvents() > 0) {
              <span class="badge">{{ openEvents() }}</span>
            }
          </button>
        }
      </nav>

      <main>
        <div class="content">
          @switch (tab()) {
            @case ('zoo') {
              <app-zoo-view />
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
        </div>
        <aside class="feed">
          <h2>News</h2>
          @for (f of game.feed(); track f.id) {
            <p [class]="f.tone">
              <small>Day {{ f.day }}</small> {{ f.text }}
            </p>
          }
        </aside>
      </main>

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
  readonly tab = signal<Tab>('zoo');
  readonly error = signal<string | undefined>(undefined);
  readonly speeds = [0, 1, 2, 4];
  readonly tabs: readonly { id: Tab; label: string }[] = [
    { id: 'zoo', label: 'Zoo' },
    { id: 'events', label: 'Events' },
    { id: 'commands', label: 'Commands' },
    { id: 'academy', label: 'Academy' },
    { id: 'progress', label: 'Progress' },
  ];
  readonly title = this.game.theme.pack.name[this.game.theme.baseLang] ?? this.game.theme.pack.id;
  readonly outcome = languageOutcomeOf;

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

  async save(): Promise<void> {
    await this.game.save();
    this.game.note('Game saved', 'info');
  }

  async newGame(): Promise<void> {
    if (!confirm('Start a new zoo? Your current zoo is lost; your vocabulary progress stays.'))
      return;
    await this.game.newGame();
    this.tab.set('zoo');
  }

  constructor() {
    this.game.start().catch((e: unknown) => {
      this.error.set(`Could not start the game: ${String(e)}`);
    });
  }
}
