import type { ItemId } from '../language/ids.js';
import { translationsIn, type LearningItem } from '../language/items.js';
import type { LanguageProfile } from '../language/profile.js';
import {
  baseFormResolver,
  parseTemplate,
  slotsUsed,
  targetFormResolver,
  templateSyntaxIssues,
  type FormResolver,
} from './template.js';
import { COMMAND_SLOT, commandTargets } from './commands.js';
import {
  ThemePackSchema,
  type CommandTemplate,
  type EventTemplate,
  type Slot,
  type ThemePack,
  type VocabSet,
} from './theme-pack.js';

export type ThemePackValidation =
  | { readonly ok: true; readonly pack: ThemePack }
  | { readonly ok: false; readonly issues: readonly string[] };

/** Items that may fill a slot, in pack order. */
export function slotCandidates(slot: Slot, sets: ReadonlyMap<string, VocabSet>): readonly ItemId[] {
  return 'set' in slot ? (sets.get(slot.set)?.itemIds ?? []) : slot.items;
}

/**
 * Full load-time validation: Zod schema, then cross-references, language
 * profile checks, and template rendering for every possible slot filler.
 */
export function validateThemePack(input: unknown, profile: LanguageProfile): ThemePackValidation {
  const parsed = ThemePackSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    };
  }
  const pack = parsed.data;
  const issues = new PackChecker(pack, profile).run();
  return issues.length > 0 ? { ok: false, issues } : { ok: true, pack };
}

class PackChecker {
  private readonly issues: string[] = [];
  private readonly items = new Map<string, LearningItem>();
  private readonly sets = new Map<string, VocabSet>();
  private readonly resources = new Set<string>();
  private readonly structures = new Set<string>();
  private readonly agents = new Set<string>();

  constructor(
    private readonly pack: ThemePack,
    private readonly profile: LanguageProfile,
  ) {}

  run(): string[] {
    this.checkLanguages();
    this.checkItems();
    this.checkVocabSets();
    this.checkEntities();
    for (const t of this.pack.eventTemplates) this.checkTemplate(t);
    this.unique(
      'command',
      this.pack.commands.map((c) => c.id),
    );
    for (const c of this.pack.commands) this.checkCommand(c);
    this.checkUnlocks();
    return this.issues;
  }

  private issue(message: string): void {
    this.issues.push(message);
  }

  private unique(kind: string, ids: readonly string[]): Set<string> {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) this.issue(`duplicate ${kind} id "${id}"`);
      seen.add(id);
    }
    return seen;
  }

  private checkLanguages(): void {
    const { target, base } = this.pack.languages;
    if (target !== this.profile.code) {
      this.issue(`pack targets "${target}" but the language profile is "${this.profile.code}"`);
    }
    if (target === base) this.issue('target and base language must differ');
  }

  private checkItems(): void {
    const base = this.pack.languages.base;
    for (const item of this.pack.items) {
      if (this.items.has(item.id)) this.issue(`duplicate item id "${item.id}"`);
      this.items.set(item.id, item);
      if (item.kind !== 'grammar' && translationsIn(item, base).length === 0) {
        this.issue(`item "${item.id}" has no "${base}" translation`);
      }
      for (const message of this.profile.validateItem(item)) this.issue(message);
    }
  }

  private checkVocabSets(): void {
    for (const set of this.pack.vocabSets) {
      if (this.sets.has(set.id)) this.issue(`duplicate vocab set id "${set.id}"`);
      this.sets.set(set.id, set);
      for (const id of set.itemIds) {
        if (!this.items.has(id))
          this.issue(`vocab set "${set.id}" references unknown item "${id}"`);
      }
    }
  }

  private checkEntities(): void {
    const { pack } = this;
    for (const id of this.unique(
      'resource',
      pack.resources.map((r) => r.id),
    ))
      this.resources.add(id);
    for (const id of this.unique(
      'structure',
      pack.structures.map((s) => s.id),
    )) {
      this.structures.add(id);
    }
    for (const id of this.unique(
      'agent',
      pack.agents.map((a) => a.id),
    ))
      this.agents.add(id);

    const ref = (where: string, itemId: string): void => {
      if (!this.items.has(itemId)) this.issue(`${where} references unknown item "${itemId}"`);
    };
    const sprite = (where: string, id: string | undefined): void => {
      if (id !== undefined && !(id in pack.assets)) {
        this.issue(`${where} references unknown asset "${id}"`);
      }
    };
    const amounts = (where: string, values: Readonly<Record<string, number>>): void => {
      for (const key of Object.keys(values)) {
        if (!this.resources.has(key)) this.issue(`${where} references unknown resource "${key}"`);
      }
    };

    for (const r of pack.resources) {
      const where = `resource "${r.id}"`;
      ref(where, r.itemId);
      sprite(where, r.sprite);
      if (
        (r.min !== undefined && r.initial < r.min) ||
        (r.max !== undefined && r.initial > r.max)
      ) {
        this.issue(`${where}: initial value outside [min, max]`);
      }
    }
    for (const s of pack.structures) {
      const where = `structure "${s.id}"`;
      ref(where, s.itemId);
      sprite(where, s.sprite);
      amounts(where, s.cost);
      amounts(where, s.upkeep);
    }
    for (const a of pack.agents) {
      const where = `agent "${a.id}"`;
      ref(where, a.itemId);
      sprite(where, a.sprite);
      amounts(where, a.cost);
      amounts(where, a.upkeep);
      for (const s of a.housedIn) {
        if (!this.structures.has(s)) this.issue(`${where} housed in unknown structure "${s}"`);
      }
      for (const i of a.consumes) ref(`${where} consumes`, i);
    }

    const roles = new Set<string>();
    for (const r of pack.resources) {
      if (r.role === undefined) continue;
      if (roles.has(r.role)) this.issue(`more than one resource has role "${r.role}"`);
      roles.add(r.role);
    }
    for (const d of pack.descriptors) {
      ref(`descriptor (${d.stat})`, d.itemId);
      if (d.min === undefined && d.max === undefined) {
        this.issue(`descriptor "${d.itemId}" needs min and/or max`);
      }
      if (d.min !== undefined && d.max !== undefined && d.min > d.max) {
        this.issue(`descriptor "${d.itemId}": min > max`);
      }
    }
  }

  private checkTemplate(t: EventTemplate): void {
    const where = `event "${t.id}"`;
    const { target, base } = this.pack.languages;
    const declared = new Set(Object.keys(t.slots));

    const candidates = new Map<string, LearningItem[]>();
    for (const [name, slot] of Object.entries(t.slots)) {
      if ('set' in slot && !this.sets.has(slot.set)) {
        this.issue(`${where} slot "${name}" uses unknown vocab set "${slot.set}"`);
      }
      const items: LearningItem[] = [];
      for (const id of slotCandidates(slot, this.sets)) {
        const item = this.items.get(id);
        if (item) items.push(item);
        else this.issue(`${where} slot "${name}" references unknown item "${id}"`);
      }
      candidates.set(name, items);
    }

    const resolverFor = (lang: string): FormResolver =>
      lang === target ? targetFormResolver(this.profile) : baseFormResolver(lang);

    const checkText = (label: string, lang: string, source: string): void => {
      for (const s of templateSyntaxIssues(source)) this.issue(`${label}: ${s}`);
      const resolve = resolverFor(lang);
      for (const token of parseTemplate(source)) {
        if (token.kind !== 'slot') continue;
        if (!declared.has(token.slot)) {
          this.issue(`${label} uses undeclared slot "${token.slot}"`);
          continue;
        }
        const missing = (candidates.get(token.slot) ?? [])
          .filter((item) => resolve(item, token.form) === undefined)
          .map((item) => item.id);
        if (missing.length > 0) {
          const form = token.form === undefined ? token.slot : `${token.slot}:${token.form}`;
          this.issue(`${label} {${form}}: no "${lang}" form for ${missing.join(', ')}`);
        }
      }
    };

    for (const lang of [target, base]) {
      const source = t.text[lang];
      if (source === undefined) this.issue(`${where} has no "${lang}" text`);
      else checkText(`${where} (${lang})`, lang, source);
    }
    const targetText = t.text[target];
    if (targetText !== undefined) {
      const used = slotsUsed(targetText);
      for (const name of declared) {
        if (!used.has(name)) this.issue(`${where} declares slot "${name}" but never uses it`);
      }
    }

    this.unique(
      `reaction (in ${where})`,
      t.reactions.map((r) => r.id),
    );
    for (const r of t.reactions) {
      const rWhere = `${where} reaction "${r.id}"`;
      if (r.label[base] === undefined) this.issue(`${rWhere} has no "${base}" label`);
      for (const [lang, label] of Object.entries(r.label)) {
        checkText(`${rWhere} label (${lang})`, lang, label);
      }
      if (typeof r.appropriate !== 'boolean') {
        const { slot, items } = r.appropriate;
        const allowed = new Set((candidates.get(slot) ?? []).map((i) => i.id as string));
        if (!declared.has(slot)) this.issue(`${rWhere} depends on undeclared slot "${slot}"`);
        for (const id of items) {
          if (!allowed.has(id)) this.issue(`${rWhere}: "${id}" cannot fill slot "${slot}"`);
        }
      }
      for (const e of r.effects) {
        const [kind, rest = ''] = e.target.split(':');
        if (kind === 'resource' && !this.resources.has(rest)) {
          this.issue(`${rWhere} affects unknown resource "${rest}"`);
        }
        const slotName = rest.split('.')[0] ?? '';
        if (kind === 'slot' && !declared.has(slotName)) {
          this.issue(`${rWhere} affects undeclared slot "${slotName}"`);
        }
      }
    }
    this.checkReactionCoverage(t, candidates);
  }

  /** Every possible filler of a condition slot must leave at least one appropriate reaction. */
  private checkReactionCoverage(t: EventTemplate, candidates: Map<string, LearningItem[]>): void {
    if (t.reactions.length === 0) return;
    if (t.reactions.some((r) => r.appropriate === true)) return;
    const conditionSlots = new Set(
      t.reactions.flatMap((r) => (typeof r.appropriate === 'boolean' ? [] : [r.appropriate.slot])),
    );
    if (conditionSlots.size === 0) {
      this.issue(`event "${t.id}" has no appropriate reaction`);
      return;
    }
    for (const slot of conditionSlots) {
      for (const item of candidates.get(slot) ?? []) {
        const covered = t.reactions.some(
          (r) =>
            typeof r.appropriate !== 'boolean' &&
            r.appropriate.slot === slot &&
            r.appropriate.items.includes(item.id),
        );
        if (!covered) {
          this.issue(`event "${t.id}": no appropriate reaction when ${slot} = "${item.id}"`);
        }
      }
    }
  }

  /** Command sentences must render for every possible target, in both languages. */
  private checkCommand(c: CommandTemplate): void {
    const where = `command "${c.id}"`;
    const targets = commandTargets(this.pack, c.action).flatMap((t) => {
      const item = this.items.get(t.itemId);
      return item ? [item] : [];
    });
    if (targets.length === 0) this.issue(`${where}: nothing can be the target of "${c.action}"`);
    const { target, base } = this.pack.languages;
    for (const lang of [target, base]) {
      const source = c.text[lang];
      if (source === undefined) {
        this.issue(`${where} has no "${lang}" text`);
        continue;
      }
      for (const s of templateSyntaxIssues(source)) this.issue(`${where} (${lang}): ${s}`);
      const resolve = lang === target ? targetFormResolver(this.profile) : baseFormResolver(lang);
      const slots = parseTemplate(source).filter((t) => t.kind === 'slot');
      if (lang === target && slots.length === 0) {
        this.issue(`${where} (${lang}) never uses {${COMMAND_SLOT}}`);
      }
      for (const token of slots) {
        if (token.slot !== COMMAND_SLOT) {
          this.issue(
            `${where} (${lang}) uses "{${token.slot}}"; commands have only {${COMMAND_SLOT}}`,
          );
          continue;
        }
        const missing = targets
          .filter((i) => resolve(i, token.form) === undefined)
          .map((i) => i.id);
        if (missing.length > 0) {
          this.issue(
            `${where} (${lang}) {${token.slot}:${token.form ?? ''}}: no form for ${missing.join(', ')}`,
          );
        }
      }
    }
  }

  private checkUnlocks(): void {
    this.unique(
      'unlock rule',
      this.pack.unlockRules.map((r) => r.id),
    );
    for (const rule of this.pack.unlockRules) {
      const where = `unlock rule "${rule.id}"`;
      for (const u of rule.unlocks) {
        const known = u.kind === 'structure' ? this.structures : this.agents;
        if (!known.has(u.id)) this.issue(`${where} unlocks unknown ${u.kind} "${u.id}"`);
      }
      for (const c of rule.requires) {
        if (c.kind === 'vocabMastery' && !this.sets.has(c.set)) {
          this.issue(`${where} requires unknown vocab set "${c.set}"`);
        }
        if (c.kind === 'resource' && !this.resources.has(c.resource)) {
          this.issue(`${where} requires unknown resource "${c.resource}"`);
        }
        if (c.kind === 'structureCount' && !this.structures.has(c.structure)) {
          this.issue(`${where} requires unknown structure "${c.structure}"`);
        }
      }
    }
  }
}
