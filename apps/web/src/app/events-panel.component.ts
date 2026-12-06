import { Component, computed, inject, signal } from '@angular/core';
import type { OpenEvent } from '@sprachzoo/core';
import { GameService } from './game.service';

interface Resolved {
  readonly uid: string;
  readonly text: string;
  readonly translation: string;
  readonly chosen: string;
  readonly appropriate: boolean;
  readonly better: readonly string[];
}

/**
 * Events are short target-language texts. Reacting is a reading-comprehension
 * answer: the reaction only fits if the text was understood.
 */
@Component({
  selector: 'app-events-panel',
  template: `
    <section>
      <h2>Events</h2>
      @if (open().length === 0) {
        <p class="muted">All quiet. New events appear as the days go by.</p>
      }
      @for (o of open(); track o.event.uid) {
        <div class="event">
          <p class="de event-text">{{ o.instance.text }}</p>
          <small class="muted">expires in {{ hoursLeft(o) }} h</small>
          <div class="choices column">
            @for (r of o.instance.reactions; track r.id) {
              <button type="button" (click)="react(o, r.id)">{{ r.label }}</button>
            }
          </div>
        </div>
      }
    </section>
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
              You chose: {{ r.chosen }} — {{ r.appropriate ? 'fits.' : 'didn’t fit.' }}
              @if (!r.appropriate && r.better.length > 0) {
                Better: {{ r.better.join(' / ') }}
              }
            </p>
          </div>
        }
      </section>
    }
  `,
})
export class EventsPanelComponent {
  private readonly game = inject(GameService);
  readonly resolved = signal<readonly Resolved[]>([]);
  private readonly shownAt = new Map<string, number>();

  readonly open = computed((): OpenEvent[] => {
    this.game.state();
    const events = this.game.core.openEvents();
    for (const o of events) {
      if (!this.shownAt.has(o.event.uid)) this.shownAt.set(o.event.uid, performance.now());
    }
    return events;
  });

  hoursLeft(o: OpenEvent): number {
    return Math.max(0, o.event.expiresTick - (this.game.state()?.tick ?? 0));
  }

  async react(o: OpenEvent, reactionId: string): Promise<void> {
    const since = this.shownAt.get(o.event.uid) ?? performance.now();
    const result = await this.game.core.react(o.event.uid, reactionId, performance.now() - since);
    this.game.answered();
    const chosen = result.instance.reactions.find((r) => r.id === reactionId);
    this.resolved.update((list) =>
      [
        {
          uid: o.event.uid,
          text: result.instance.text,
          translation: result.instance.translation,
          chosen: chosen?.label ?? reactionId,
          appropriate: chosen?.appropriate ?? false,
          better: result.instance.reactions.filter((r) => r.appropriate).map((r) => r.label),
        },
        ...list,
      ].slice(0, 5),
    );
  }
}
