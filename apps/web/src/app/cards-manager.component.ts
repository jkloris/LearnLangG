import { Component, computed, inject, signal } from '@angular/core';
import {
  MAIN_DECK,
  type CustomCard,
  type Direction,
  type ImportPlan,
  type ImportRow,
  type ImportWarning,
} from '@sprachzoo/core';
import { CardsService } from './cards.service';

const WARNING_TEXT: Readonly<Record<ImportWarning, string>> = {
  unclosedBracket: 'a bracket is not closed',
  capitalisedVerb: 'a verb written with a capital letter',
  joined: 'extra columns were joined into the meaning',
  trimmed: 'spaces trimmed',
  swapped: 'columns looked swapped and were turned round',
  sameMeaning: 'another card means the same',
  long: 'a long German side',
};

type Level = 'any' | 'new' | 'weak' | 'learning' | 'strong';

const LEVELS: readonly { id: Level; name: string; test: (m: number) => boolean }[] = [
  { id: 'any', name: 'any mastery', test: () => true },
  { id: 'new', name: 'not answered yet', test: () => false },
  { id: 'weak', name: 'weak (under 50%)', test: (m) => m < 0.5 },
  { id: 'learning', name: 'learning (50–80%)', test: (m) => m >= 0.5 && m < 0.8 },
  { id: 'strong', name: 'strong (80% and more)', test: (m) => m >= 0.8 },
];

/** Lower case without accents, ß as ss: "Größe" and "grosse" find each other. */
function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/ß/gu, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .trim();
}

/** The player's own word cards: decks, adding, editing, CSV import and export. */
@Component({
  selector: 'app-cards-manager',
  template: `
    <div class="decks">
      @for (d of cards.decks(); track d.id) {
        <button type="button" [class.on]="deck() === d.id" (click)="deck.set(d.id)">
          {{ d.name }} <span class="muted">{{ cards.deckSizes().get(d.id) ?? 0 }}</span>
        </button>
      }
      <form (submit)="$event.preventDefault(); addDeck()">
        <input
          placeholder="new deck"
          [value]="newDeck()"
          (input)="newDeck.set($any($event.target).value)"
        />
        <button type="submit" [disabled]="!newDeck().trim()">+</button>
      </form>
    </div>
    @if (deck() !== main) {
      <div class="deckbar">
        <button type="button" class="link" (click)="renameDeck()">rename</button>
        <button type="button" class="link" (click)="deleteDeck()">
          delete deck (its cards move to Main)
        </button>
      </div>
    }

    <form class="add" (submit)="$event.preventDefault(); add()">
      <input
        class="de"
        placeholder="Deutsch, e.g. der Hund (Pl. Hunde)"
        [value]="target()"
        (input)="target.set($any($event.target).value)"
      />
      <input
        placeholder="English, e.g. dog — Der Hund bellt."
        [value]="base()"
        (input)="base.set($any($event.target).value)"
      />
      <button type="submit" [disabled]="!target().trim() || !base().trim()">Add</button>
    </form>
    @if (note(); as n) {
      <p class="muted">{{ n }}</p>
    }

    <div class="tools">
      <input
        type="search"
        placeholder="search German or English"
        [value]="search()"
        (input)="search.set($any($event.target).value)"
      />
      <label class="scope">
        <input
          type="checkbox"
          [checked]="allDecks()"
          (change)="allDecks.set($any($event.target).checked)"
        />
        all decks
      </label>
      <select
        aria-label="Filter by mastery"
        [value]="level()"
        (change)="level.set($any($event.target).value)"
      >
        @for (l of levels; track l.id) {
          <option [value]="l.id">{{ l.name }}</option>
        }
      </select>
      @if (level() !== 'any') {
        <select
          aria-label="Mastery of which direction"
          [value]="side()"
          (change)="side.set($any($event.target).value)"
        >
          <option value="either">weaker direction</option>
          <option value="toTarget">into German</option>
          <option value="fromTarget">into English</option>
        </select>
      }
      <label class="file">
        Import CSV…
        <input type="file" accept=".csv,.txt,text/csv" (change)="pickFile($event)" />
      </label>
      <button type="button" (click)="exportDeck()">Export deck</button>
    </div>

    @if (plan(); as p) {
      <div class="import">
        <h3>Import {{ fileName() }}</h3>
        <p>
          {{ p.counts.add }} new · {{ p.counts.merge }} add a meaning · {{ p.counts.skip }} already
          there · {{ p.counts.error }} unusable
        </p>
        <label>
          Into deck
          <select [value]="importDeck()" (change)="importDeck.set($any($event.target).value)">
            @for (d of cards.decks(); track d.id) {
              <option [value]="d.id">{{ d.name }}</option>
            }
          </select>
        </label>
        <div class="rows">
          @for (r of shownRows(); track r.row.line) {
            <div class="row" [class]="r.action.kind">
              <span class="line">{{ r.row.line }}</span>
              <span class="de">{{ r.row.target }}</span>
              <span>{{ r.row.base }}</span>
              <span class="what">{{ rowText(r) }}</span>
            </div>
          }
          @if (hiddenRows() > 0) {
            <p class="muted">… {{ hiddenRows() }} more rows without remarks</p>
          }
        </div>
        <div class="toolbar">
          <button
            type="button"
            class="primary"
            [disabled]="p.counts.add + p.counts.merge === 0"
            (click)="applyImport()"
          >
            Import {{ p.counts.add + p.counts.merge }} rows
          </button>
          <button type="button" (click)="plan.set(undefined)">Cancel</button>
        </div>
      </div>
    }

    <p class="count muted">
      {{ matching().length }} {{ matching().length === 1 ? 'card' : 'cards' }}
      {{ allDecks() ? 'in all decks' : 'in this deck' }}
    </p>
    <div class="list">
      @for (c of shown(); track c.id) {
        @if (editing() === c.id) {
          <form class="edit" (submit)="$event.preventDefault(); saveEdit(c)">
            <input
              class="de"
              aria-label="Deutsch"
              [value]="editTarget()"
              (input)="editTarget.set($any($event.target).value)"
            />
            <input
              aria-label="English"
              [value]="editBase()"
              (input)="editBase.set($any($event.target).value)"
            />
            <div class="edit-bar">
              <select
                aria-label="Deck"
                [value]="editDeck()"
                (change)="editDeck.set($any($event.target).value)"
              >
                @for (d of cards.decks(); track d.id) {
                  <option [value]="d.id">{{ d.name }}</option>
                }
              </select>
              <button type="submit" class="primary">Save</button>
              <button type="button" (click)="editing.set(undefined)">Cancel</button>
              <button type="button" class="danger" (click)="remove(c)">Delete</button>
            </div>
          </form>
        } @else {
          <button type="button" class="card" (click)="edit(c)">
            <span class="de">{{ c.target }}</span>
            <span class="muted">{{ c.base }}</span>
            <span class="m" title="Mastery: into German / into English">
              {{ pct(c.id, 'toTarget') }} · {{ pct(c.id, 'fromTarget') }}
            </span>
          </button>
        }
      } @empty {
        @if (search() || level() !== 'any') {
          <p class="muted">No cards match.</p>
        } @else {
          <p class="muted">No cards here yet. Add some above or import a CSV (columns de;en).</p>
        }
      }
      @if (more() > 0) {
        <p class="muted">… and {{ more() }} more (search to narrow down)</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      margin-top: 0.75rem;
    }
    .decks,
    .tools,
    .add,
    .toolbar {
      display: flex;
      gap: 0.4rem;
      flex-wrap: wrap;
      align-items: center;
    }
    .decks button.on {
      outline: 3px solid var(--accent);
    }
    .decks form {
      display: flex;
      gap: 0.25rem;
    }
    .deckbar {
      margin-top: 0.25rem;
      display: flex;
      gap: 1rem;
    }
    .add {
      margin-top: 0.75rem;
    }
    .add input {
      flex: 1;
      min-width: min(12rem, 100%);
    }
    .tools {
      margin-top: 0.5rem;
    }
    .tools input[type='search'] {
      flex: 1;
      min-width: 10rem;
    }
    .scope {
      display: inline-flex;
      flex: none;
      gap: 0.3rem;
      align-items: center;
      white-space: nowrap;
    }
    .scope input {
      min-width: 0;
      margin: 0;
    }
    .count {
      margin: 0.5rem 0 0;
      font-size: 0.85rem;
    }
    .file {
      cursor: pointer;
      border: 1px solid #aaa;
      border-radius: 6px;
      padding: 0.2rem 0.5rem;
    }
    .file input {
      display: none;
    }
    .import {
      margin-top: 0.75rem;
      border: 1px solid #ccc;
      border-radius: 8px;
      padding: 0.5rem 0.75rem;
    }
    .import h3 {
      margin: 0;
    }
    .rows {
      max-height: 16rem;
      overflow: auto;
      margin-top: 0.5rem;
    }
    .row {
      display: grid;
      grid-template-columns: 2.5rem 1fr 1.4fr 1fr;
      gap: 0.5rem;
      font-size: 0.85rem;
      padding: 0.1rem 0;
      border-bottom: 1px solid #eee;
    }
    .row.error {
      color: #b0302a;
    }
    .row.skip {
      color: #888;
    }
    .row.merge .what {
      color: #1d5fa8;
    }
    .line {
      color: #999;
    }
    .list {
      margin-top: 0.25rem;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      max-height: 22rem;
      overflow: auto;
    }
    .card {
      display: grid;
      grid-template-columns: 1fr 1.5fr auto;
      gap: 0.5rem;
      text-align: left;
      align-items: baseline;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .edit {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      padding: 0.5rem;
      border: 2px solid var(--accent);
      border-radius: 8px;
    }
    .edit input {
      width: 100%;
      box-sizing: border-box;
    }
    .edit-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
      align-items: center;
    }
    .edit-bar select {
      flex: 1;
      min-width: 7rem;
    }
    @media (max-width: 640px) {
      .card {
        grid-template-columns: 1fr auto;
      }
      .card .muted {
        grid-column: 1 / -1;
        grid-row: 2;
      }
      .row {
        grid-template-columns: 2rem 1fr 1fr;
      }
      .row .what {
        grid-column: 2 / -1;
      }
    }
    .m {
      font-size: 0.8rem;
      color: #555;
    }
    .danger {
      color: #b0302a;
    }
  `,
})
export class CardsManagerComponent {
  readonly cards = inject(CardsService);
  readonly main = MAIN_DECK;
  private readonly limit = 200;

  readonly deck = signal(MAIN_DECK);
  readonly newDeck = signal('');
  readonly target = signal('');
  readonly base = signal('');
  readonly note = signal('');
  readonly search = signal('');
  readonly allDecks = signal(false);
  readonly level = signal<Level>('any');
  readonly side = signal<'either' | Direction>('either');
  readonly levels = LEVELS;

  readonly plan = signal<ImportPlan | undefined>(undefined);
  readonly fileName = signal('');
  readonly importDeck = signal(MAIN_DECK);

  readonly editing = signal<string | undefined>(undefined);
  readonly editTarget = signal('');
  readonly editBase = signal('');
  readonly editDeck = signal(MAIN_DECK);

  /** Mastery of every card, per direction (null: never answered). */
  private readonly masteries = computed(() => {
    const memory = this.cards.memory();
    const out = new Map<string, Record<Direction, number | null>>();
    for (const s of this.cards.study()) {
      const of = (d: Direction) =>
        memory[`${s.card.id}|${d}`] === undefined ? null : this.cards.mastery(s, d);
      out.set(s.card.id, { toTarget: of('toTarget'), fromTarget: of('fromTarget') });
    }
    return out;
  });

  readonly matching = computed(() => {
    const words = fold(this.search()).split(/\s+/u).filter(Boolean);
    const level = LEVELS.find((l) => l.id === this.level());
    const side = this.side();
    const masteries = this.masteries();
    return this.cards
      .cards()
      .filter((c) => this.allDecks() || c.deckId === this.deck())
      .filter((c) => {
        if (words.length === 0) return true;
        const text = fold(`${c.target} ${c.base}`);
        return words.every((w) => text.includes(w));
      })
      .filter((c) => {
        if (!level || level.id === 'any') return true;
        const m = masteries.get(c.id);
        if (!m) return false;
        const values = side === 'either' ? [m.toTarget, m.fromTarget] : [m[side]];
        if (level.id === 'new') return values.some((v) => v === null);
        const known = values.map((v) => v ?? 0);
        return level.test(Math.min(...known));
      })
      .sort((a, b) => a.target.localeCompare(b.target, 'de'));
  });

  readonly shown = computed(() => this.matching().slice(0, this.limit));
  readonly more = computed(() => Math.max(0, this.matching().length - this.limit));

  /** Import rows worth a look first (not plain additions), then the rest up to a limit. */
  private readonly rowsByInterest = computed(() => {
    const rows = this.plan()?.rows ?? [];
    const remark = (r: ImportRow) => r.action.kind !== 'add' || r.warnings.length > 0;
    return [...rows.filter(remark), ...rows.filter((r) => !remark(r))];
  });

  readonly shownRows = computed(() => this.rowsByInterest().slice(0, 150));
  readonly hiddenRows = computed(() => Math.max(0, this.rowsByInterest().length - 150));

  async addDeck(): Promise<void> {
    const deck = await this.cards.addDeck(this.newDeck());
    this.newDeck.set('');
    this.deck.set(deck.id);
  }

  async renameDeck(): Promise<void> {
    const deck = this.cards.decks().find((d) => d.id === this.deck());
    const name = deck ? prompt('New name for the deck', deck.name) : null;
    if (deck && name) await this.cards.renameDeck(deck.id, name);
  }

  async deleteDeck(): Promise<void> {
    const deck = this.cards.decks().find((d) => d.id === this.deck());
    if (!deck || !confirm(`Delete the deck “${deck.name}”? Its cards move to Main.`)) return;
    await this.cards.deleteDeck(deck.id);
    this.deck.set(MAIN_DECK);
  }

  async add(): Promise<void> {
    const card = await this.cards.addCard(this.target(), this.base(), this.deck());
    if (!card) {
      this.note.set('That German word already has a card (search for it to add a meaning).');
      return;
    }
    this.note.set(`Added “${card.target}”.`);
    this.target.set('');
    this.base.set('');
  }

  edit(c: CustomCard): void {
    this.editing.set(c.id);
    this.editTarget.set(c.target);
    this.editBase.set(c.base);
    this.editDeck.set(c.deckId);
  }

  async saveEdit(c: CustomCard): Promise<void> {
    await this.cards.updateCard(c, {
      target: this.editTarget(),
      base: this.editBase(),
      deckId: this.editDeck(),
    });
    this.editing.set(undefined);
  }

  async remove(c: CustomCard): Promise<void> {
    if (!confirm(`Delete “${c.target}”?`)) return;
    await this.cards.deleteCard(c.id);
    this.editing.set(undefined);
  }

  pct(id: string, direction: Direction): string {
    const m = this.masteries().get(id)?.[direction];
    return m === undefined || m === null ? 'new' : `${Math.round(m * 100)}%`;
  }

  async pickFile(event: Event): Promise<void> {
    const input = event.target instanceof HTMLInputElement ? event.target : undefined;
    const file = input?.files?.[0];
    if (!input || !file) return;
    const text = await file.text();
    input.value = '';
    this.fileName.set(file.name);
    this.importDeck.set(this.deck());
    this.plan.set(this.cards.planCsv(text));
  }

  async applyImport(): Promise<void> {
    const plan = this.plan();
    if (!plan) return;
    const { added, updated } = await this.cards.applyCsv(plan, this.importDeck());
    this.plan.set(undefined);
    this.deck.set(this.importDeck());
    this.note.set(`Imported: ${added} new cards, ${updated} with a new meaning.`);
  }

  exportDeck(): void {
    const deck = this.cards.decks().find((d) => d.id === this.deck());
    const blob = new Blob([this.cards.exportCsv(this.deck())], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${deck?.name ?? 'deck'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  rowText(r: ImportRow): string {
    const what =
      r.action.kind === 'add'
        ? ''
        : r.action.kind === 'merge'
          ? 'adds a meaning'
          : r.action.kind === 'skip'
            ? 'already there'
            : 'empty side';
    return [what, ...r.warnings.map((w) => WARNING_TEXT[w])].filter(Boolean).join('; ');
  }
}
