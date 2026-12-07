import {
  Component,
  computed,
  ElementRef,
  HostListener,
  inject,
  signal,
  type OnDestroy,
} from '@angular/core';
import type {
  ActionResult,
  GradeResult,
  OpenEvent,
  QuestionView,
  SentenceBuilderExercise,
} from '@sprachzoo/core';
import { GameService } from './game.service';
import { digitIndex, digitLabel, enterOnButton, shortcutKey } from './keys';
import { MiniMapComponent } from './mini-map.component';
import { SayComponent, type SaidSentence } from './say.component';

interface Resolved {
  readonly uid: string;
  readonly text: string;
  readonly translation: string;
  readonly chosen: string;
  readonly appropriate: boolean;
  readonly better: readonly string[];
}

/** The reply (or directions) the player is saying right now. */
interface Speaking {
  readonly kind: 'reply' | 'directions';
  readonly key: string;
  readonly exercise: SentenceBuilderExercise;
  readonly instruction: string;
  readonly lead: string;
  readonly finish: (said: SaidSentence) => Promise<{ grade: GradeResult; action: ActionResult }>;
  readonly grade?: GradeResult;
  readonly message?: string;
  readonly tone?: 'good' | 'bad' | 'info';
  /** The visitor's question (directions only), for the map. */
  readonly question?: QuestionView;
}

/**
 * Events are short German texts with German reply options: picking one is a
 * reading-comprehension answer, and a fitting reply must then be said (word
 * tiles) — how well it is said decides how well it works. Visitors also ask
 * the way; the answer is a preposition phrase that must match the map.
 */
@Component({
  selector: 'app-events-panel',
  imports: [MiniMapComponent, SayComponent],
  template: `
    @if (speaking(); as sp) {
      <section class="speaking">
        <h2>{{ sp.kind === 'reply' ? 'Your reply' : 'Show the way' }}</h2>
        <app-say
          [exercise]="sp.exercise"
          [instruction]="sp.instruction"
          [lead]="sp.lead"
          [grade]="sp.grade"
          [message]="sp.message ?? ''"
          [tone]="sp.tone ?? 'info'"
          (said)="say(sp, $event)"
          (closed)="stopSpeaking()"
        />
        @if (sp.question; as q) {
          <app-mini-map [question]="q" />
        }
        @if (sp.kind === 'directions') {
          <p class="muted hint-line">
            Map: <em>vor</em> = closer to the entrance (bottom of the map), <em>hinter</em> =
            further away; <em>links / rechts neben</em> = beside it.
          </p>
        }
      </section>
    } @else {
      @if (open().length > 0 || questions().length === 0) {
        <section>
          <h2>Events</h2>
          @if (open().length === 0) {
            <p class="muted">All quiet. New events appear as the days go by.</p>
          }
          @for (o of open(); track o.event.uid) {
            <div class="event">
              <p class="de event-text">{{ o.instance.text }}</p>
              <small class="muted">expires in {{ hoursLeft(o.event.expiresTick) }} h</small>
              <p class="muted small">What do you tell your team?</p>
              <div class="choices column">
                @for (r of o.instance.reactions; track r.id; let i = $index) {
                  <button type="button" class="de" [title]="r.label" (click)="choose(o, r.id)">
                    @if (o === open()[0]) {
                      <kbd>{{ digit(i) }}</kbd>
                    }
                    {{ r.targetLabel ?? r.label }}
                  </button>
                }
              </div>
            </div>
          }
        </section>
      }

      @if (questions().length > 0 || open().length === 0) {
        <section>
          <h2>Visitors asking the way</h2>
          @if (questions().length === 0) {
            <p class="muted">Nobody is lost right now.</p>
          }
          @for (q of questions(); track q.uid) {
            <div class="event">
              <p class="de event-text">„{{ q.ask.text }}“</p>
              <small class="muted">leaves in {{ hoursLeft(q.expiresTick) }} h</small>
              <app-mini-map [question]="q" />
              <div class="toolbar">
                <button type="button" (click)="answer(q)">
                  @if (open().length === 0 && q === questions()[0]) {
                    <kbd>Enter</kbd>
                  }
                  Answer
                </button>
                <button type="button" class="link" (click)="showOnMap(q)">
                  {{ hinted() === q.uid ? 'hide the hint' : 'hint: what to say' }}
                </button>
              </div>
              @if (hinted() === q.uid) {
                <p class="muted small">{{ q.answerTranslation }}</p>
              }
            </div>
          }
        </section>
      }
    }

    @if (resolved().length > 0) {
      <section>
        <h3>Recent</h3>
        @for (r of resolved(); track r.uid) {
          <div class="event done" [class.good]="r.appropriate" [class.bad]="!r.appropriate">
            <p class="de">{{ r.text }}</p>
            <p>
              <em>{{ r.translation }}</em>
            </p>
            <p>
              You chose: <span class="de">{{ r.chosen }}</span> —
              {{ r.appropriate ? 'fits.' : 'didn’t fit.' }}
              @if (!r.appropriate && r.better.length > 0) {
                Better: <span class="de">{{ r.better.join(' / ') }}</span>
              }
            </p>
          </div>
        }
      </section>
    }
  `,
})
export class EventsPanelComponent implements OnDestroy {
  private readonly game = inject(GameService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly digit = digitLabel;
  readonly resolved = signal<readonly Resolved[]>([]);
  readonly speaking = signal<Speaking | undefined>(undefined);
  readonly hinted = signal<string | undefined>(undefined);
  private readonly shownAt = new Map<string, number>();
  private busy = false;

  readonly open = computed((): OpenEvent[] => {
    this.game.state();
    const events = this.game.core.openEvents();
    for (const o of events) {
      if (!this.shownAt.has(o.event.uid)) this.shownAt.set(o.event.uid, performance.now());
    }
    return events;
  });

  readonly questions = computed((): QuestionView[] => {
    this.game.state();
    return this.game.core.questions();
  });

  ngOnDestroy(): void {
    this.game.holdTime.set(false);
  }

  /** 1–9 pick a reply to the first event; Enter answers the first visitor. */
  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.speaking()) return;
    const key = shortcutKey(this.host.nativeElement, e);
    if (key === undefined || enterOnButton(e)) return;
    const first = this.open()[0];
    const i = digitIndex(key);
    const reaction = i === undefined ? undefined : first?.instance.reactions[i];
    const question = this.questions()[0];
    if (first && reaction) void this.choose(first, reaction.id);
    else if (!first && key === 'Enter' && question) this.answer(question);
    else return;
    e.preventDefault();
  }

  hoursLeft(expiresTick: number): number {
    return Math.max(0, expiresTick - (this.game.state()?.tick ?? 0));
  }

  async choose(o: OpenEvent, reactionId: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const since = this.shownAt.get(o.event.uid) ?? performance.now();
      const uid = o.event.uid;
      const result = await this.game.core.chooseReaction(
        uid,
        reactionId,
        performance.now() - since,
      );
      this.game.answered();
      const chosen = result.instance.reactions.find((r) => r.id === reactionId);
      const say = (r: (typeof result.instance.reactions)[number]): string =>
        r.targetLabel ?? r.label;
      this.resolved.update((list) =>
        [
          {
            uid,
            text: result.instance.text,
            translation: result.instance.translation,
            chosen: chosen ? say(chosen) : reactionId,
            appropriate: chosen?.appropriate ?? false,
            better: result.instance.reactions.filter((r) => r.appropriate).map(say),
          },
          ...list,
        ].slice(0, 5),
      );
      const reply = result.reply;
      if (reply && chosen) {
        this.game.holdTime.set(true);
        this.speaking.set({
          kind: 'reply',
          key: uid,
          exercise: reply,
          instruction: chosen.label,
          lead: 'Now say it in German:',
          finish: (s) =>
            this.game.core
              .completeReaction(uid, reactionId, reply, s.tiles, s.ms)
              .then((r) => ({ grade: r.submission.grade, action: r.action })),
        });
      }
    } finally {
      this.busy = false;
    }
  }

  answer(q: QuestionView): void {
    this.hinted.set(undefined);
    const exercise = this.game.core.questionExercise(q);
    this.game.holdTime.set(true);
    this.speaking.set({
      kind: 'directions',
      key: q.uid,
      exercise,
      instruction: `„${q.ask.text}“`,
      lead: 'A visitor asks:',
      question: q,
      finish: (s) =>
        this.game.core
          .answerQuestion(q, exercise, s.tiles, s.ms)
          .then((r) => ({ grade: r.submission.grade, action: r.action })),
    });
  }

  showOnMap(q: QuestionView): void {
    this.hinted.set(this.hinted() === q.uid ? undefined : q.uid);
  }

  async say(sp: Speaking, said: SaidSentence): Promise<void> {
    if (sp.grade || this.busy) return;
    this.busy = true;
    try {
      const { grade, action } = await sp.finish(said);
      this.game.answered();
      const { message, tone } = describe(sp.kind, grade, action);
      this.speaking.set({ ...sp, grade, message, tone });
    } finally {
      this.busy = false;
    }
  }

  stopSpeaking(): void {
    this.speaking.set(undefined);
    this.game.holdTime.set(false);
  }
}

function describe(
  kind: Speaking['kind'],
  grade: GradeResult,
  action: ActionResult,
): { message: string; tone: 'good' | 'bad' | 'info' } {
  if (!action.ok) return { message: `That didn’t work (${action.error}).`, tone: 'bad' };
  if (kind === 'directions') {
    if (grade.severity === 'none') return { message: 'The visitor thanks you!', tone: 'good' };
    if (grade.severity === 'minor')
      return { message: 'The visitor finds the way, despite small slips.', tone: 'info' };
    return { message: 'The visitor walks off the wrong way…', tone: 'bad' };
  }
  if (grade.severity === 'none') return { message: 'Understood! Done.', tone: 'good' };
  if (grade.severity === 'minor')
    return { message: 'Understood, more or less — it only half works.', tone: 'info' };
  return { message: 'Nobody understood you — nothing happens.', tone: 'bad' };
}
