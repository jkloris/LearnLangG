import { Component, computed, input, output } from '@angular/core';
import { localText, type GrammarTopic, type LocalText } from '@sprachzoo/core';

/** A grammar rule card: the rule in plain words, examples and its tables. */
@Component({
  selector: 'app-topic-card',
  template: `
    @let t = topic();
    <div class="topic-card">
      <h3>
        {{ text(t.name) }} <span class="level">{{ t.level }}</span>
      </h3>
      <p>{{ text(t.rule) }}</p>
      @if (t.examples.length > 0) {
        <ul class="examples">
          @for (e of t.examples; track e.text) {
            <li>
              <span class="de">{{ e.text }}</span>
              <small class="muted">{{ text(e.meaning) }}</small>
            </li>
          }
        </ul>
      }
      @for (table of tables(); track table.id) {
        @if (practisable()) {
          <button type="button" class="small" (click)="practise.emit(table.id)">
            ✏️ Fill in: {{ text(table.title) }}
          </button>
        }
        <table class="forms">
          <caption>
            {{
              text(table.title)
            }}
          </caption>
          <thead>
            <tr>
              <th></th>
              @for (c of table.columns; track $index) {
                <th>{{ text(c) }}</th>
              }
            </tr>
          </thead>
          <tbody>
            @for (row of table.rows; track $index) {
              <tr>
                <th>{{ text(row.label) }}</th>
                @for (cell of row.cells; track $index) {
                  <td class="de">{{ cell }}</td>
                }
              </tr>
            }
          </tbody>
        </table>
      }
    </div>
  `,
})
export class TopicCardComponent {
  readonly topic = input.required<GrammarTopic>();
  /** Show the tables (off where space is short). */
  readonly withTables = input(true);
  /** Offer "Fill in" for each table (the Academy handbook). */
  readonly practisable = input(false);
  /** A table to practise was chosen (its id). */
  readonly practise = output<string>();
  readonly tables = computed(() => (this.withTables() ? (this.topic().tables ?? []) : []));

  text(t: LocalText): string {
    return localText(t, 'en') ?? '';
  }
}
