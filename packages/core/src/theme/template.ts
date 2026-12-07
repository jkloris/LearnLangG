import type { LangCode } from '../language/ids.js';
import type { LearningItem } from '../language/items.js';
import type { LanguageProfile } from '../language/profile.js';

/**
 * Template syntax: literal text with placeholders
 *   {slot}         default form (target: lemma / phrase text; base: first translation)
 *   {slot:form}    a named form, e.g. {animal:nom.pl.def} → "die Löwen"
 *   {^slot:form}   same, first letter capitalised (sentence start)
 *   {adj:form@noun} a modifier agreeing with another slot, e.g.
 *                  {mood:acc.pl.def@animal} → "hungrigen" (target language only;
 *                  the base language ignores the agreement)
 * Inflection is never computed here: forms come from the item / language profile.
 */
export type TemplateToken =
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'slot';
      readonly slot: string;
      readonly form?: string;
      readonly capitalize: boolean;
      /** Slot this one agrees with. */
      readonly agree?: string;
    };

const PLACEHOLDER = /\{(\^?)([A-Za-z][\w-]*)(?::([A-Za-z0-9.]+))?(?:@([A-Za-z][\w-]*))?\}/gu;

export function parseTemplate(source: string): TemplateToken[] {
  const tokens: TemplateToken[] = [];
  let last = 0;
  for (const match of source.matchAll(PLACEHOLDER)) {
    const [whole, caret, slot, form, agree] = match;
    if (match.index > last) tokens.push({ kind: 'text', text: source.slice(last, match.index) });
    tokens.push({
      kind: 'slot',
      slot: slot ?? '',
      capitalize: caret === '^',
      ...(form !== undefined ? { form } : {}),
      ...(agree !== undefined ? { agree } : {}),
    });
    last = match.index + whole.length;
  }
  if (last < source.length) tokens.push({ kind: 'text', text: source.slice(last) });
  return tokens;
}

/** Braces left in literal text mean a malformed placeholder. */
export function templateSyntaxIssues(source: string): string[] {
  return parseTemplate(source)
    .filter((t) => t.kind === 'text' && /[{}]/u.test(t.text))
    .map((t) => `malformed placeholder near "${t.kind === 'text' ? t.text.trim() : ''}"`);
}

export function slotsUsed(source: string): Set<string> {
  const slots = new Set<string>();
  for (const t of parseTemplate(source)) {
    if (t.kind !== 'slot') continue;
    slots.add(t.slot);
    if (t.agree !== undefined) slots.add(t.agree);
  }
  return slots;
}

/**
 * Returns the text for an item in a form, or undefined if the item lacks it.
 * `agreeWith` is the item bound to the slot named after `@`, if any.
 */
export type FormResolver = (
  item: LearningItem,
  form: string | undefined,
  agreeWith?: LearningItem,
) => string | undefined;

/** The full form key, with the agreement suffix for `{adj:form@noun}`. */
export function agreedFormKey(
  profile: LanguageProfile,
  form: string | undefined,
  agreeWith: LearningItem | undefined,
): string | undefined {
  if (form === undefined || agreeWith?.kind !== 'word' || !profile.agreement) return form;
  const suffix = profile.agreement(agreeWith);
  return suffix === undefined ? form : `${form}.${suffix}`;
}

/** All forms of a word by key (inflected by the profile, else stored), plus the lemma. */
export function formsOf(profile: LanguageProfile, item: LearningItem): Record<string, string> {
  if (item.kind !== 'word') return {};
  const forms = profile.inflect ? profile.inflect(item) : (item.forms ?? {});
  return { lemma: item.lemma, ...forms };
}

export function targetFormResolver(profile: LanguageProfile): FormResolver {
  return (item, form, agreeWith) => {
    if (item.kind === 'grammar') return undefined;
    if (item.kind === 'phrase') return form === undefined ? item.text : undefined;
    if (form === undefined) return item.lemma;
    return formsOf(profile, item)[agreedFormKey(profile, form, agreeWith) ?? form];
  };
}

export function baseFormResolver(lang: LangCode): FormResolver {
  return (item, form) => {
    if (item.kind === 'grammar') return undefined;
    if (form === undefined) return item.translations[lang]?.[0];
    return item.kind === 'word' ? item.translationForms?.[lang]?.[form] : undefined;
  };
}

export type RenderResult =
  { readonly ok: true; readonly text: string } | { readonly ok: false; readonly error: string };

export function capitalizeFirst(text: string, locale: string): string {
  const [first, ...rest] = Array.from(text);
  return first === undefined ? text : first.toLocaleUpperCase(locale) + rest.join('');
}

export function renderTemplate(
  source: string,
  bindings: Readonly<Record<string, LearningItem>>,
  resolve: FormResolver,
  locale: string,
): RenderResult {
  let out = '';
  for (const token of parseTemplate(source)) {
    if (token.kind === 'text') {
      out += token.text;
      continue;
    }
    const item = bindings[token.slot];
    if (!item) return { ok: false, error: `no item bound to slot "${token.slot}"` };
    const value = resolve(
      item,
      token.form,
      token.agree === undefined ? undefined : bindings[token.agree],
    );
    if (value === undefined) {
      return {
        ok: false,
        error: `item "${item.id}" has no form "${token.form ?? '(default)'}" for slot "${token.slot}"`,
      };
    }
    out += token.capitalize ? capitalizeFirst(value, locale) : value;
  }
  // English "a" before a vowel-initial filler: "a {x}" → "an enclosure".
  if (locale === 'en') out = out.replace(/\b([Aa]) (?=[aeiou])/g, '$1n ');
  return { ok: true, text: out };
}
