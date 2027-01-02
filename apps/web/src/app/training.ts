import { Component, computed, input, output, signal } from '@angular/core';
import {
  localText,
  type ItemId,
  type MinigamePlan,
  type Tutor,
  type WordGrowth,
} from '@sprachzoo/core';
import { targetName } from './presentation';

/** What the player picked to train: words, or one grammar topic. */
export type TrainingChoice =
  | { readonly label: string; readonly words: readonly ItemId[] }
  | { readonly label: string; readonly concept: string };

export const TRAINING_NOTE =
  'Mistakes cost nothing here, and nothing is counted: no mastery and no rewards.';

export function trainingPlans(tutor: Tutor, choice: TrainingChoice): MinigamePlan[] {
  return 'words' in choice ? tutor.wordTraining(choice.words) : tutor.focusSession(choice.concept);
}

/** "3 of 5 words grow now …": whether practice helps now, and about how long is left. */
export function growthText(g: WordGrowth): string {
  const total = g.grows + g.little + g.later;
  const at = new Date(g.growsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (total === 0) return '';
  const now =
    g.grows === total
      ? total === 1
        ? 'It grows now.'
        : 'All of them grow now.'
      : g.grows > 0
        ? `${g.grows} of ${total} words ${g.grows === 1 ? 'grows' : 'grow'} now, the rest again at ${at}.`
        : g.little > 0
          ? `Only a little more today; real growth again at ${at}.`
          : `Nothing more to gain today; grows again at ${at}.`;
  if (g.days === undefined) return `${now} Still a long way: more than two months of practice.`;
  if (g.days === 0) return now;
  return `${now} About ${g.days} ${g.days === 1 ? 'day' : 'days'} of daily practice left.`;
}

/** Picks what to train freely: a word group (any of its words), or a grammar topic. */
@Component({
  selector: 'app-training',
  template: `
    <p class="row">
      <label>
        Train
        <select (change)="pick($any($event.target).value)">
          <optgroup label="Words">
            @for (s of sets(); track s.id) {
              <option [value]="'w:' + s.id" [selected]="picked() === 'w:' + s.id">
                {{ s.name }}
              </option>
            }
          </optgroup>
          <optgroup label="Grammar">
            @for (t of topics(); track t.concept) {
              <option [value]="'g:' + t.concept" [selected]="picked() === 'g:' + t.concept">
                {{ t.name }} ({{ t.level }})
              </option>
            }
          </optgroup>
        </select>
      </label>
      <button type="button" class="primary" [disabled]="!choice()" (click)="start()">Train</button>
    </p>
    @if (words(); as list) {
      <p class="training-words">
        @for (w of list; track w.id) {
          <button
            type="button"
            class="small de"
            [class.on]="chosen().has(w.id)"
            [attr.aria-pressed]="chosen().has(w.id)"
            (click)="toggle(w.id)"
          >
            {{ w.name }}
          </button>
        }
      </p>
      <p class="muted small">
        {{
          chosen().size === 0
            ? 'All of these words. Tap some to train only those.'
            : chosen().size + ' picked.'
        }}
      </p>
    }
  `,
})
export class TrainingComponent {
  readonly tutor = input.required<Tutor>();
  readonly train = output<TrainingChoice>();

  /** `w:<vocabulary set>` or `g:<concept>`; the first set until something is picked. */
  private readonly pick$ = signal<string | undefined>(undefined);
  readonly chosen = signal<ReadonlySet<ItemId>>(new Set());

  readonly sets = computed(() =>
    this.tutor().theme.pack.vocabSets.map((s) => ({
      id: s.id,
      name: localText(s.name, 'en') ?? s.id,
      words: s.itemIds,
    })),
  );
  readonly topics = computed(() => {
    const tutor = this.tutor();
    return (tutor.theme.profile.topics ?? [])
      .filter((t) => tutor.canPractise(t.concept))
      .map((t) => ({
        concept: t.concept,
        level: t.level,
        name: localText(t.name, 'en') ?? t.concept,
      }));
  });
  readonly picked = computed(() => this.pick$() ?? `w:${this.sets()[0]?.id ?? ''}`);

  private readonly set = computed(() => this.sets().find((s) => `w:${s.id}` === this.picked()));
  readonly words = computed(() =>
    this.set()?.words.map((id) => ({ id, name: targetName(this.tutor().theme, id) })),
  );

  readonly choice = computed<TrainingChoice | undefined>(() => {
    const set = this.set();
    if (set) {
      const chosen = set.words.filter((id) => this.chosen().has(id));
      return { label: set.name, words: chosen.length > 0 ? chosen : set.words };
    }
    const topic = this.topics().find((t) => `g:${t.concept}` === this.picked());
    return topic ? { label: topic.name, concept: topic.concept } : undefined;
  });

  pick(value: string): void {
    this.pick$.set(value);
    this.chosen.set(new Set());
  }

  toggle(id: ItemId): void {
    this.chosen.update((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  start(): void {
    const c = this.choice();
    if (c) this.train.emit(c);
  }
}
