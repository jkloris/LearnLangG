import { computed, inject, Injectable, signal } from '@angular/core';
import {
  MAIN_DECK,
  appItemId,
  appStudyCard,
  applyImport,
  cardMastery,
  createFsrsScheduler,
  isAppCard,
  itemId,
  planImport,
  readCsv,
  remember,
  studyCard,
  type CardMemory,
  type CardState,
  type CustomCard,
  type Deck,
  type Direction,
  type ImportPlan,
  type ItemRating,
  type StudyCard,
} from '@sprachzoo/core';
import { GERMAN_CARD_GRAMMAR } from '@sprachzoo/lang-de';
import { GameService } from './game.service';
import { sharedDb } from './persistence';

/** The deck of the zoo's own words (not stored: built from what the learner has seen). */
export const APP_DECK = 'app';

const COLUMNS = { target: ['de', 'deutsch', 'german'], base: ['en', 'english', 'englisch'] };

/**
 * The learner's own word cards: decks, cards, memory per direction, and the
 * cards that reached the learning mark. Kept in IndexedDB, apart from the zoo
 * (a new zoo keeps them). Card game rules live in core; this is storage and lookup.
 */
@Injectable({ providedIn: 'root' })
export class CardsService {
  private readonly game = inject(GameService);
  private readonly scheduler = createFsrsScheduler();
  readonly grammar = GERMAN_CARD_GRAMMAR;

  readonly decks = signal<readonly Deck[]>([]);
  readonly cards = signal<readonly CustomCard[]>([]);
  readonly memory = signal<CardMemory>({});
  readonly learnt = signal<ReadonlySet<string>>(new Set());
  readonly loaded = signal(false);

  readonly study = computed(() => this.cards().map((c) => studyCard(c, this.grammar)));

  readonly deckSizes = computed(() => {
    const sizes = new Map<string, number>();
    for (const c of this.cards()) sizes.set(c.deckId, (sizes.get(c.deckId) ?? 0) + 1);
    return sizes;
  });

  async load(): Promise<void> {
    if (this.loaded()) return;
    try {
      const db = sharedDb();
      const [decks, cards, memory, learnt] = await Promise.all([
        db.decks.toArray(),
        db.customCards.toArray(),
        db.cardMemory.toArray(),
        db.learnt.toArray(),
      ]);
      if (!decks.some((d) => d.id === MAIN_DECK)) {
        const main: Deck = { id: MAIN_DECK, name: 'Main', createdAt: Date.now() };
        await db.decks.put(main);
        decks.unshift(main);
      }
      this.decks.set(decks.sort((a, b) => a.createdAt - b.createdAt));
      this.cards.set(cards);
      this.memory.set(Object.fromEntries(memory.map((r) => [r.key, r.card])));
      this.learnt.set(new Set(learnt.map((r) => r.key)));
    } catch (e) {
      this.game.note(`Your word cards could not be loaded (${String(e)})`, 'bad');
      this.decks.set([{ id: MAIN_DECK, name: 'Main', createdAt: 0 }]);
    }
    this.loaded.set(true);
  }

  // ---------------------------------------------------------------- decks

  async addDeck(name: string): Promise<Deck> {
    const deck: Deck = {
      id: `d-${crypto.randomUUID()}`,
      name: name.trim() || 'Deck',
      createdAt: Date.now(),
    };
    await sharedDb().decks.put(deck);
    this.decks.update((d) => [...d, deck]);
    return deck;
  }

  async renameDeck(id: string, name: string): Promise<void> {
    const deck = this.decks().find((d) => d.id === id);
    if (!deck || !name.trim()) return;
    const next = { ...deck, name: name.trim() };
    await sharedDb().decks.put(next);
    this.decks.update((ds) => ds.map((d) => (d.id === id ? next : d)));
  }

  /** Deletes a deck; its cards move to Main (Main itself stays). */
  async deleteDeck(id: string): Promise<void> {
    if (id === MAIN_DECK) return;
    const moved = this.cards()
      .filter((c) => c.deckId === id)
      .map((c) => ({ ...c, deckId: MAIN_DECK, updatedAt: Date.now() }));
    const db = sharedDb();
    await db.transaction('rw', db.decks, db.customCards, async () => {
      await db.customCards.bulkPut(moved);
      await db.decks.delete(id);
    });
    this.decks.update((ds) => ds.filter((d) => d.id !== id));
    this.replaceCards(moved);
  }

  // ---------------------------------------------------------------- cards

  /** A card typed in by hand. Undefined if that German word already has a card. */
  async addCard(target: string, base: string, deckId: string): Promise<CustomCard | undefined> {
    const t = target.trim();
    const b = base.trim();
    if (!t || !b) return undefined;
    if (this.cards().some((c) => c.target.trim().toLowerCase() === t.toLowerCase()))
      return undefined;
    const now = Date.now();
    const card: CustomCard = {
      id: `cw-${crypto.randomUUID()}`,
      deckId,
      target: t,
      base: b,
      createdAt: now,
      updatedAt: now,
    };
    await sharedDb().customCards.put(card);
    this.cards.update((cs) => [...cs, card]);
    return card;
  }

  async updateCard(
    card: CustomCard,
    change: Partial<Pick<CustomCard, 'target' | 'base' | 'deckId'>>,
  ): Promise<void> {
    const next: CustomCard = {
      ...card,
      ...change,
      target: (change.target ?? card.target).trim() || card.target,
      base: (change.base ?? card.base).trim() || card.base,
      updatedAt: Date.now(),
    };
    await sharedDb().customCards.put(next);
    this.replaceCards([next]);
  }

  async deleteCard(id: string): Promise<void> {
    const db = sharedDb();
    const keys = [`${id}|toTarget`, `${id}|fromTarget`];
    await db.transaction('rw', db.customCards, db.cardMemory, async () => {
      await db.customCards.delete(id);
      await db.cardMemory.bulkDelete(keys);
    });
    this.cards.update((cs) => cs.filter((c) => c.id !== id));
    this.memory.update((m) =>
      Object.fromEntries(Object.entries(m).filter(([k]) => !keys.includes(k))),
    );
  }

  private replaceCards(changed: readonly CustomCard[]): void {
    const byId = new Map(changed.map((c) => [c.id, c]));
    this.cards.update((cs) => cs.map((c) => byId.get(c.id) ?? c));
  }

  // ---------------------------------------------------------------- import / export

  planCsv(text: string): ImportPlan {
    return planImport(readCsv(text, COLUMNS), this.cards(), { grammar: this.grammar });
  }

  /** Carries out an import: new cards into one deck, new meanings into existing cards. */
  async applyCsv(plan: ImportPlan, deckId: string): Promise<{ added: number; updated: number }> {
    const result = applyImport(
      plan,
      this.cards(),
      deckId,
      Date.now(),
      () => `cw-${crypto.randomUUID()}`,
      this.grammar,
    );
    await sharedDb().customCards.bulkPut([...result.added, ...result.updated]);
    this.replaceCards(result.updated);
    this.cards.update((cs) => [...cs, ...result.added]);
    return { added: result.added.length, updated: result.updated.length };
  }

  /** A deck (or all cards) as CSV text with a `de;en` header. */
  exportCsv(deckId?: string): string {
    const quote = (s: string) => (/[;"\n]/u.test(s) ? `"${s.replace(/"/gu, '""')}"` : s);
    const rows = this.cards()
      .filter((c) => deckId === undefined || c.deckId === deckId)
      .map((c) => `${quote(c.target)};${quote(c.base)}`);
    return ['de;en', ...rows].join('\n') + '\n';
  }

  // ---------------------------------------------------------------- playing

  /**
   * Cards for a game from the chosen decks. The zoo deck holds the theme's
   * words the learner has met (at least a starter set of the easiest).
   */
  pool(deckIds: readonly string[]): StudyCard[] {
    const custom = this.study().filter((s) => deckIds.includes(s.card.deckId));
    if (!deckIds.includes(APP_DECK)) return custom;
    return [...custom, ...this.appCards()];
  }

  appCards(): StudyCard[] {
    const core = this.game.core;
    const words = core.theme.items
      .words()
      .filter((w) => (w.translations[core.env.baseLang] ?? []).length > 0);
    const seen = words.filter((w) => core.model.isSeen(w.id));
    const starter = words
      .filter((w) => !core.model.isSeen(w.id))
      .sort((a, b) => a.tags.cefr.localeCompare(b.tags.cefr))
      .slice(0, Math.max(0, 40 - seen.length));
    return [...seen, ...starter].map((w) => appStudyCard(w, core.env));
  }

  mastery(card: StudyCard, direction: Direction): number {
    if (isAppCard(card.card.id)) return this.game.core.itemMastery(itemId(appItemId(card.card.id)));
    return cardMastery(this.memory(), this.scheduler, card.card.id, direction, Date.now());
  }

  /** Remembers a custom card's answer (no rating: a synonym, nothing changes). */
  async rememberCustom(
    cardId: string,
    direction: Direction,
    rating: ItemRating | undefined,
  ): Promise<void> {
    const next = remember(this.memory(), this.scheduler, cardId, direction, rating, Date.now());
    if (next === this.memory()) return;
    this.memory.set(next);
    const key = `${cardId}|${direction}`;
    const card: CardState | undefined = next[key];
    if (card) await sharedDb().cardMemory.put({ key, card });
  }

  /** How many cards (per direction) ever reached the learning mark. */
  learntCount(): number {
    return this.learnt().size;
  }

  /**
   * Marks cards played in a game that reached the learning mark for the first
   * time; returns the counts before and after (for the learning Jetons).
   */
  async markLearnt(
    played: readonly { study: StudyCard; direction: Direction }[],
  ): Promise<{ before: number; after: number }> {
    const mark = this.game.core.cardEconomy.milestoneMastery;
    const before = this.learnt().size;
    const fresh: string[] = [];
    for (const { study, direction } of played) {
      const key = isAppCard(study.card.id) ? study.card.id : `${study.card.id}|${direction}`;
      if (this.learnt().has(key) || fresh.includes(key)) continue;
      if (this.mastery(study, direction) >= mark) fresh.push(key);
    }
    if (fresh.length > 0) {
      await sharedDb().learnt.bulkPut(fresh.map((key) => ({ key })));
      this.learnt.update((s) => new Set([...s, ...fresh]));
    }
    return { before, after: before + fresh.length };
  }
}
