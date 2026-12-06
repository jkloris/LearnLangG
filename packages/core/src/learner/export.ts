import type { LangCode, ItemId } from '../language/ids.js';
import type { ItemIndex } from '../language/item-index.js';
import { translationsIn } from '../language/items.js';
import { articleFor, type LanguageProfile } from '../language/profile.js';
import type { LearnerModel } from './learner-model.js';

/** One row of the weak-items export. */
export interface ItemReportRow {
  /** Target-language word without article, e.g. "Löwe". */
  readonly word: string;
  readonly article: string;
  readonly plural: string;
  /** Base-language translation(s), "; "-separated. */
  readonly translation: string;
  readonly topic: string;
  /** 0..1, rounded to 2 decimals. */
  readonly mastery: number;
  /** Answers with at least one error on this item. */
  readonly errorCount: number;
}

export interface ItemReportDeps {
  readonly items: ItemIndex;
  readonly profile: LanguageProfile;
  readonly baseLang: LangCode;
  readonly model: LearnerModel;
  readonly now: number;
}

export function itemReport(ids: readonly ItemId[], deps: ItemReportDeps): ItemReportRow[] {
  const { items, profile, baseLang, model, now } = deps;
  return ids.flatMap((id) => {
    const item = items.get(id);
    if (!item || item.kind === 'grammar') return [];
    const isWord = item.kind === 'word';
    const plural = isWord
      ? (profile.alternateForms(item).find((f) => f.code === 'WRONG_PLURAL')?.text ?? '')
      : '';
    return [
      {
        word: isWord ? item.lemma : item.text,
        article: isWord ? (articleFor(item, profile) ?? '') : '',
        plural,
        translation: translationsIn(item, baseLang).join('; '),
        topic: item.tags.topics.join('; '),
        mastery: Math.round(model.mastery(id, now) * 100) / 100,
        errorCount: model.progress(id)?.errorCount ?? 0,
      },
    ];
  });
}

/** RFC 4180 CSV: fields with comma, quote or line break are quoted; quotes doubled. */
export function toCsv(
  header: readonly string[],
  rows: readonly (readonly (string | number)[])[],
): string {
  const field = (v: string | number): string => {
    const s = String(v);
    return /[",\r\n]/u.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(field).join(',')).join('\r\n') + '\r\n';
}
