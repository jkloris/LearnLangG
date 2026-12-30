import type { ConceptId, ItemId } from '../language/ids.js';
import type { AnswerRecord } from './answer-record.js';
import type { MasterySource } from '../theme/loaded-theme.js';

/** Answers from before games were tagged belong to the zoo, the only game then. */
export const UNTAGGED_GAME = 'zoo';

/** The game an answer was given in. */
export function gameOf(record: AnswerRecord): string {
  return record.game ?? UNTAGGED_GAME;
}

/**
 * Answers in a concept this game needs before knowledge from elsewhere counts
 * for its unlocks ("Prove it": three grammar sentences).
 */
export const CONCEPT_PROOF_ANSWERS = 3;

/**
 * What one game has seen the learner do. Knowledge is shared (one learner
 * model over the whole log), but unlocks in a game count only what was shown
 * in that game: a word counts once it was answered here at least once, a
 * concept once it was answered here a few times. A learner who only ever
 * played this game is unaffected: everything they know was shown here.
 */
export class GameEvidence {
  private readonly items = new Set<ItemId>();
  private readonly here = new Map<ConceptId, number>();
  private readonly total = new Map<ConceptId, number>();

  constructor(readonly game: string) {}

  static replay(game: string, records: Iterable<AnswerRecord>): GameEvidence {
    const evidence = new GameEvidence(game);
    for (const r of records) evidence.apply(r);
    return evidence;
  }

  apply(record: AnswerRecord): void {
    const inThisGame = gameOf(record) === this.game;
    if (inThisGame) for (const id of record.itemIds) this.items.add(id);
    const concepts = new Set<ConceptId>([
      ...record.assessedConcepts,
      ...record.errors.flatMap((e) => e.concepts),
    ]);
    for (const c of concepts) {
      this.total.set(c, (this.total.get(c) ?? 0) + 1);
      if (inThisGame) this.here.set(c, (this.here.get(c) ?? 0) + 1);
    }
  }

  /** Whether the item was answered (or declared known) in this game. */
  shownItem(id: ItemId): boolean {
    return this.items.has(id);
  }

  /** Whether the concept was answered here often enough (or never anywhere else). */
  shownConcept(concept: ConceptId): boolean {
    const total = this.total.get(concept) ?? 0;
    if (total === 0) return false;
    return (this.here.get(concept) ?? 0) >= Math.min(CONCEPT_PROOF_ANSWERS, total);
  }

  /** Items known from elsewhere but not shown here yet: these need "Prove it". */
  unshown(ids: readonly ItemId[]): ItemId[] {
    return ids.filter((id) => !this.items.has(id));
  }

  /** Answers in the concept given in this game. */
  answersHere(concept: ConceptId): number {
    return this.here.get(concept) ?? 0;
  }

  /** Mastery that counts here: shared mastery for shown items, 0 for the rest. */
  masterySource(
    knowledge: MasterySource & { mastery(id: ItemId, now: number): number },
  ): MasterySource {
    return {
      masteryOf: (ids, now) =>
        ids.length === 0
          ? 0
          : ids.reduce((s, id) => s + (this.items.has(id) ? knowledge.mastery(id, now) : 0), 0) /
            ids.length,
    };
  }
}
