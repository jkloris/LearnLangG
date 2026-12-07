import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import type { GradeResult, ItemId, MinigamePlan } from '@sprachzoo/core';
import { ExerciseComponent } from './exercise.component';
import { GameService } from './game.service';
import { conditionText } from './conditions';
import { MapUi } from './map-ui.service';
import {
  baseName,
  entityName,
  formatCost,
  knowledgeId,
  percent,
  resourceName,
} from './presentation';
import { ZooActions } from './zoo-actions.service';

/**
 * Untimed drills on due, weak and new words. Every session earns knowledge
 * (more for more right answers), spent on research: new animals, things for
 * enclosures and looks. A good session (≥ 70 %) also raises visitor appeal.
 */
@Component({
  selector: 'app-academy',
  imports: [ExerciseComponent],
  template: `
    <section>
      <h2>Academy</h2>
      @if (current(); as plan) {
        <p class="muted">
          Question {{ index() + 1 }} of {{ plans().length }}
          @if (practisingFor(); as f) {
            · words for <span class="de">{{ f }}</span>
          }
        </p>
        <app-exercise
          [plan]="plan"
          context="academy"
          [timed]="false"
          [canMarkMastered]="true"
          (done)="next($event)"
          (mastered)="markedKnown($event)"
        />
      } @else if (summary(); as s) {
        <p>
          Session done: {{ s.correct }} / {{ s.total }} correct ({{ percent(s.accuracy) }}).
          @if (s.known > 0) {
            {{ s.known }} word(s) marked as mastered.
          }
          @if (s.knowledge > 0) {
            <strong class="good">+{{ s.knowledge }} {{ knowledgeName }}</strong> for research.
          }
          @if (s.accuracy >= 0.7) {
            Your keepers learned something — visitors like that.
          } @else {
            Keep practising: 70 % earns an appeal bonus.
          }
        </p>
        <div class="choices">
          <button type="button" (click)="start('words')">Vocabulary session</button>
          <button type="button" (click)="start('grammar')">Grammar session</button>
        </div>
      } @else {
        <p>
          <strong>Vocabulary:</strong> ten quick questions on words you are about to forget, words
          you often get wrong, and some new ones.
        </p>
        <p>
          <strong>Grammar:</strong> eight sentences about your zoo — cases, prepositions, adjective
          endings, verb forms and word order — chosen from what you get wrong most.
        </p>
        <div class="choices">
          <button type="button" (click)="start('words')">Vocabulary session</button>
          <button type="button" (click)="start('grammar')">Grammar session</button>
        </div>
      }
    </section>

    @if (!current()) {
      <section>
        <h2>
          Research
          <small class="muted">{{ knowledgeName }}: {{ knowledge() }}</small>
        </h2>
        <p class="muted small">
          Each session earns {{ knowledgeName }} (knowledge) — the more right answers, the more.
          Spend it here on new animals, things for the enclosures, new looks and whole new areas
          (those cost money too).
        </p>
        <div class="research-list">
          @for (r of research(); track r.id) {
            <div class="research" [class.done]="r.done" [class.closed]="!r.open && !r.done">
              <div>
                <span class="de">{{ r.name }}</span>
                <small class="muted"> {{ r.en }} · {{ r.kinds }}</small>
              </div>
              @if (r.done) {
                <span class="good">✓ done</span>
              } @else if (!r.open) {
                <small class="muted">needs: {{ r.needs }}</small>
                @if (r.words.length > 0) {
                  <button type="button" class="small" (click)="ui.practise(r.words, r.name)">
                    🎓 Practise
                  </button>
                }
              } @else {
                <button
                  type="button"
                  [disabled]="!r.affordable"
                  [title]="
                    r.affordable ? 'Start the research' : 'Study in the academy to earn more'
                  "
                  (click)="actions.research(r.id)"
                >
                  🔬 {{ r.cost }}
                </button>
              }
            </div>
          }
        </div>
      </section>
    }
  `,
})
export class AcademyComponent {
  private readonly game = inject(GameService);
  readonly ui = inject(MapUi);
  readonly actions = inject(ZooActions);
  readonly knowledgeName = resourceName(this.game.theme, knowledgeId(this.game.theme) ?? '');
  readonly plans = signal<readonly MinigamePlan[]>([]);
  readonly index = signal(0);
  readonly results = signal<readonly GradeResult[]>([]);
  readonly summary = signal<
    | { correct: number; total: number; accuracy: number; knowledge: number; known: number }
    | undefined
  >(undefined);

  readonly knowledge = computed(() => {
    const id = knowledgeId(this.game.theme);
    return Math.floor(id === undefined ? 0 : (this.game.state()?.resources[id] ?? 0));
  });

  readonly research = computed(() => {
    this.game.state();
    this.game.learnerVersion();
    const theme = this.game.theme;
    const KIND: Readonly<Record<string, string>> = {
      agent: 'animal',
      structure: 'building',
      furnishing: 'for enclosures',
      skin: 'look',
    };
    return this.game.core
      .researchStatus()
      .map((x) => {
        const first = x.research.unlocks[0];
        const item =
          first?.kind === 'agent'
            ? theme.agent(first.id)?.itemId
            : first?.kind === 'structure'
              ? theme.structure(first.id)?.itemId
              : first?.kind === 'furnishing'
                ? theme.furnishing(first.id)?.itemId
                : theme.pack.skins.find((k) => k.id === first?.id)?.itemId;
        return {
          id: x.research.id,
          name: x.research.unlocks.map((u) => entityName(theme, u.kind, u.id)).join(', '),
          en: item ? baseName(theme, item) : '',
          kinds: [
            ...new Set(
              x.research.unlocks.map((u) =>
                u.kind === 'structure' && theme.structure(u.id)?.category === 'habitat'
                  ? 'new area'
                  : (KIND[u.kind] ?? u.kind),
              ),
            ),
          ].join(', '),
          cost: formatCost(theme, x.research.cost),
          done: x.done,
          open: x.open,
          affordable: x.affordable,
          // The words still to learn, for the practise button.
          words: x.status.conditions.flatMap((c) =>
            c.condition.kind === 'words' && !c.met ? c.condition.items : [],
          ),
          needs: x.status.conditions
            .filter((c) => !c.met)
            .map((c) => conditionText(theme, c.condition))
            .join('; '),
          order: x.done ? 2 : x.open ? 0 : 1,
        };
      })
      .sort((a, b) => a.order - b.order);
  });
  readonly current = computed(() => this.plans()[this.index()]);
  readonly percent = percent;

  /** What the focused session's words are for (a locked animal or building). */
  readonly practisingFor = signal<string | undefined>(undefined);

  constructor() {
    // "Practise these words" on a locked thing opens the Academy on its words.
    effect(() => {
      const request = this.ui.practice();
      if (!request) return;
      untracked(() => {
        this.ui.practice.set(undefined);
        this.start('words', request.words);
        this.practisingFor.set(request.for);
      });
    });
  }

  start(kind: 'words' | 'grammar', focus: readonly ItemId[] = []): void {
    this.known = 0;
    this.practisingFor.set(undefined);
    this.summary.set(undefined);
    this.results.set([]);
    this.index.set(0);
    this.plans.set(
      kind === 'words'
        ? this.game.core.academySession(10, focus)
        : this.game.core.grammarSession(8),
    );
  }

  /** Words marked as mastered this session (they earn no knowledge unless answered). */
  private known = 0;

  /** "I know this word": counts the answer if there was one, then moves on. */
  markedKnown(grade: GradeResult | undefined): void {
    this.known++;
    this.advance(grade);
  }

  next(grade: GradeResult): void {
    this.advance(grade);
  }

  private advance(grade: GradeResult | undefined): void {
    if (grade) this.results.update((r) => [...r, grade]);
    if (this.index() + 1 < this.plans().length) {
      this.index.update((i) => i + 1);
      return;
    }
    const results = this.results();
    const correct = results.filter((r) => r.verdict === 'correct').length;
    const accuracy =
      results.length === 0 ? 0 : results.reduce((s, r) => s + r.score, 0) / results.length;
    this.plans.set([]);
    const r = this.game.dispatch({ type: 'academyReward', accuracy, answers: results.length });
    const done = r.ok ? r.events.find((e) => e.type === 'academyDone') : undefined;
    const knowledge = done?.type === 'academyDone' ? done.knowledge : 0;
    this.summary.set({ correct, total: results.length, accuracy, knowledge, known: this.known });
    this.known = 0;
  }
}
