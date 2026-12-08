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
import { gapIssues, sentenceWords, splitGap, withoutGap } from './sentence.js';
import {
  ThemePackSchema,
  type EntityKind,
  type CommandTemplate,
  type Directions,
  type Drill,
  type GoalTemplate,
  type ReportTemplate,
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
    this.unique(
      'drill',
      this.pack.drills.map((d) => d.id),
    );
    for (const d of this.pack.drills) this.checkDrill(d);
    this.unique(
      'placement',
      this.pack.placements.map((d) => d.id),
    );
    for (const d of this.pack.placements) {
      this.checkDrill(d, 'placement');
      if (d.slots.thing === undefined) this.issue(`placement "${d.id}" needs a slot "thing"`);
      if (splitGap(d.text[this.pack.languages.target] ?? '').gap === undefined) {
        this.issue(`placement "${d.id}" needs a [gap]`);
      }
    }
    this.unique(
      'report',
      this.pack.reports.map((r) => r.id),
    );
    for (const r of this.pack.reports) this.checkReport(r);
    this.unique(
      'goal',
      this.pack.goals.map((g) => g.id),
    );
    for (const g of this.pack.goals) this.checkGoal(g);
    if (this.pack.directions) this.checkDirections(this.pack.directions);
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
    const terrains = this.unique(
      'terrain',
      pack.terrains.map((t) => t.id),
    );
    const furnishings = this.unique(
      'furnishing',
      pack.furnishings.map((f) => f.id),
    );
    for (const t of pack.terrains) {
      ref(`terrain "${t.id}"`, t.itemId);
      sprite(`terrain "${t.id}"`, t.sprite);
      amounts(`terrain "${t.id}"`, t.cost);
    }
    for (const f of pack.furnishings) {
      ref(`furnishing "${f.id}"`, f.itemId);
      sprite(`furnishing "${f.id}"`, f.sprite);
      amounts(`furnishing "${f.id}"`, f.cost);
    }
    for (const s of pack.structures) {
      const where = `structure "${s.id}"`;
      ref(where, s.itemId);
      sprite(where, s.sprite);
      amounts(where, s.cost);
      amounts(where, s.upkeep);
      if (s.ground !== undefined && !terrains.has(s.ground)) {
        this.issue(`${where} has unknown ground "${s.ground}"`);
      }
      const r = s.resizable;
      if (
        r &&
        !(r.min.w <= s.size.w && s.size.w <= r.max.w && r.min.h <= s.size.h && s.size.h <= r.max.h)
      ) {
        this.issue(`${where}: size must lie between resizable.min and resizable.max`);
      }
    }
    for (const a of pack.agents) {
      if (!a.needs) continue;
      const where = `agent "${a.id}" needs`;
      for (const t of Object.keys(a.needs.ground)) {
        if (!terrains.has(t)) this.issue(`${where} unknown ground "${t}"`);
      }
      for (const f of Object.keys(a.needs.furnishings)) {
        if (!furnishings.has(f)) this.issue(`${where} unknown furnishing "${f}"`);
      }
      if (a.needs.text[pack.languages.target] === undefined) {
        this.issue(`${where}: text in "${pack.languages.target}" missing`);
      }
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
        const partners =
          token.agree === undefined ? [undefined] : (candidates.get(token.agree) ?? []);
        const missing = (candidates.get(token.slot) ?? [])
          .filter((item) => partners.some((p) => resolve(item, token.form, p) === undefined))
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

  private slotItems(
    where: string,
    slots: Readonly<Record<string, Slot>>,
  ): Map<string, LearningItem[]> {
    const candidates = new Map<string, LearningItem[]>();
    for (const [name, slot] of Object.entries(slots)) {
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
    return candidates;
  }

  /**
   * A sentence template must render for every possible slot filler, in both
   * languages (modifiers against every filler of the slot they agree with).
   * A [gap] is allowed in the target text only.
   */
  private checkSentence(
    where: string,
    text: Readonly<Record<string, string>>,
    candidates: ReadonlyMap<string, readonly LearningItem[]>,
  ): void {
    const { target, base } = this.pack.languages;
    for (const lang of [target, base]) {
      const source = text[lang];
      if (source === undefined) {
        this.issue(`${where} has no "${lang}" text`);
        continue;
      }
      const label = `${where} (${lang})`;
      for (const s of templateSyntaxIssues(source)) this.issue(`${label}: ${s}`);
      if (lang === target) for (const s of gapIssues(source)) this.issue(`${label}: ${s}`);
      else if (/[[\]]/u.test(source)) this.issue(`${label}: only the target text has a [gap]`);
      const resolve = lang === target ? targetFormResolver(this.profile) : baseFormResolver(lang);
      for (const token of parseTemplate(withoutGap(source))) {
        if (token.kind !== 'slot') continue;
        const fillers = candidates.get(token.slot);
        if (!fillers) {
          this.issue(`${label} uses undeclared slot "${token.slot}"`);
          continue;
        }
        const partners = token.agree === undefined ? [undefined] : candidates.get(token.agree);
        if (!partners) {
          this.issue(`${label} agrees with undeclared slot "${token.agree ?? ''}"`);
          continue;
        }
        const missing = new Set<string>();
        for (const item of fillers) {
          for (const partner of partners) {
            if (resolve(item, token.form, partner) === undefined) missing.add(item.id);
          }
        }
        if (missing.size > 0) {
          const form = token.form === undefined ? token.slot : `${token.slot}:${token.form}`;
          this.issue(`${label} {${form}}: no "${lang}" form for ${[...missing].join(', ')}`);
        }
      }
    }
    const targetText = text[target];
    if (targetText !== undefined) {
      const used = slotsUsed(withoutGap(targetText));
      for (const name of candidates.keys()) {
        if (!used.has(name)) this.issue(`${where} declares slot "${name}" but never uses it`);
      }
    }
  }

  /** Command sentences must render for every possible target and slot filler. */
  private checkCommand(c: CommandTemplate): void {
    const where = `command "${c.id}"`;
    const targets = commandTargets(this.pack, c.action).flatMap((t) => {
      const item = this.items.get(t.itemId);
      return item ? [item] : [];
    });
    if (targets.length === 0) this.issue(`${where}: nothing can be the target of "${c.action}"`);
    if (COMMAND_SLOT in c.slots) this.issue(`${where}: "${COMMAND_SLOT}" is filled by the action`);
    const candidates = this.slotItems(where, c.slots);
    candidates.set(COMMAND_SLOT, targets);
    this.checkSentence(where, c.text, candidates);
    if (/[[\]]/u.test(Object.values(c.text).join('')))
      this.issue(`${where}: commands have no [gap]`);
  }

  private checkDrill(d: Drill, kind = 'drill'): void {
    const where = `${kind} "${d.id}"`;
    this.checkSentence(where, d.text, this.slotItems(where, d.slots));
    const source = d.text[this.pack.languages.target] ?? '';
    const { gap } = splitGap(source);
    if (
      gap === undefined &&
      Object.keys(d.slots).length === 0 &&
      sentenceWords(source).length < 3
    ) {
      this.issue(`${where}: a word-order drill needs at least three words`);
    }
  }

  private itemsOf(ids: readonly string[]): LearningItem[] {
    return ids.flatMap((id) => {
      const item = this.items.get(id);
      return item ? [item] : [];
    });
  }

  /** Items naming residents (animals) and landmark structures (not paths). */
  private residentItems(): LearningItem[] {
    return this.itemsOf(this.pack.agents.filter((a) => a.housedIn.length > 0).map((a) => a.itemId));
  }

  private landmarkItems(): LearningItem[] {
    return this.itemsOf(
      this.pack.structures.filter((s) => s.category !== 'path').map((s) => s.itemId),
    );
  }

  private checkReport(r: ReportTemplate): void {
    const where = `report "${r.id}"`;
    if (r.when === 'agent' && r.stat === undefined) this.issue(`${where} needs a stat`);
    if (r.when === 'resource' && !this.resources.has(r.resource ?? '')) {
      this.issue(`${where} needs a known resource`);
    }
    const slots = new Map<string, LearningItem[]>();
    if (r.when === 'agent' || r.when === 'structure') slots.set('animal', this.residentItems());
    this.checkSentence(where, r.text, slots);
  }

  private checkGoal(g: GoalTemplate): void {
    const where = `goal "${g.id}"`;
    const slots = new Map<string, LearningItem[]>();
    if (g.kind === 'build') {
      if (g.target !== undefined && !this.structures.has(g.target)) {
        this.issue(`${where} targets unknown structure "${g.target}"`);
      }
      const def = this.pack.structures.find((s) => s.id === g.target);
      slots.set('target', def ? this.itemsOf([def.itemId]) : this.landmarkItems());
    } else if (g.kind === 'addAgent' || g.kind === 'feed' || g.kind === 'habitat') {
      if (g.target !== undefined && !this.agents.has(g.target)) {
        this.issue(`${where} targets unknown agent "${g.target}"`);
      }
      const def = this.pack.agents.find((a) => a.id === g.target);
      slots.set('target', def ? this.itemsOf([def.itemId]) : this.residentItems());
    } else if (g.target !== undefined) {
      this.issue(`${where}: "${g.kind}" goals have no target`);
    }
    for (const id of Object.keys(g.reward)) {
      if (!this.resources.has(id)) this.issue(`${where} rewards unknown resource "${id}"`);
    }
    this.checkSentence(where, g.text, slots);
  }

  private checkDirections(d: Directions): void {
    const residents = this.residentItems();
    const places = this.landmarkItems();
    const slots = (names: readonly string[]): Map<string, LearningItem[]> => {
      const all: Record<string, LearningItem[]> = {
        animal: residents,
        place: places,
        ref: places,
        refAnimal: residents,
      };
      return new Map(names.map((n) => [n, all[n] ?? []]));
    };
    this.checkSentence('directions.askResidents', d.askResidents, slots(['animal']));
    this.checkSentence('directions.askPlace', d.askPlace, slots(['place']));
    const answers = [
      ['answerResidents', d.answerResidents, 'animal'],
      ['answerPlace', d.answerPlace, 'place'],
    ] as const;
    const refs = [
      ['refPlace', d.refPlace, ['ref']],
      ['refResidents', d.refResidents, ['ref', 'refAnimal']],
    ] as const;
    for (const [name, answer, subject] of answers) {
      if (!Object.values(answer).every((t) => t.includes('{where}'))) {
        this.issue(`directions.${name} must contain {where} in every language`);
        continue;
      }
      for (const [refName, ref, refSlots] of refs) {
        for (const [rel, relation] of Object.entries(d.relations)) {
          const text = Object.fromEntries(
            Object.entries(answer).map(([lang, t]) => [
              lang,
              t.replace('{where}', `${relation[lang] ?? ''} ${ref[lang] ?? ''}`),
            ]),
          );
          this.checkSentence(
            `directions.${name} (${rel}, ${refName})`,
            text,
            slots([subject, ...refSlots]),
          );
        }
      }
    }
  }

  private checkUnlocks(): void {
    const pack = this.pack;
    this.unique(
      'unlock rule',
      pack.unlockRules.map((r) => r.id),
    );
    const research = this.unique(
      'research',
      pack.research.map((r) => r.id),
    );
    const skins = this.unique(
      'skin',
      pack.skins.map((s) => s.id),
    );
    const known: Record<EntityKind, ReadonlySet<string>> = {
      structure: this.structures,
      agent: this.agents,
      furnishing: new Set(pack.furnishings.map((f) => f.id)),
      skin: skins,
    };
    const amounts = (where: string, values: Readonly<Record<string, number>>): void => {
      for (const key of Object.keys(values)) {
        if (!this.resources.has(key)) this.issue(`${where} references unknown resource "${key}"`);
      }
    };
    for (const s of pack.skins) {
      const where = `skin "${s.id}"`;
      if (!this.items.has(s.itemId)) this.issue(`${where} references unknown item "${s.itemId}"`);
      for (const id of s.appliesTo) {
        if (!this.structures.has(id)) this.issue(`${where} applies to unknown structure "${id}"`);
      }
      for (const [id, asset] of Object.entries(s.sprites ?? {})) {
        if (!s.appliesTo.includes(id))
          this.issue(`${where} has a sprite for "${id}" it does not apply to`);
        if (!(asset in pack.assets)) this.issue(`${where} references unknown asset "${asset}"`);
      }
      amounts(where, s.cost);
    }
    for (const a of pack.achievements) amounts(`achievement "${a.id}"`, a.reward);
    this.unique(
      'achievement',
      pack.achievements.map((a) => a.id),
    );
    const rules = [
      ...pack.unlockRules.map((r) => ({ where: `unlock rule "${r.id}"`, ...r })),
      ...pack.research.map((r) => ({ where: `research "${r.id}"`, ...r })),
    ];
    for (const r of pack.research) amounts(`research "${r.id}"`, r.cost);
    for (const rule of rules) {
      const where = rule.where;
      for (const u of rule.unlocks) {
        if (!known[u.kind].has(u.id)) this.issue(`${where} unlocks unknown ${u.kind} "${u.id}"`);
      }
      for (const c of rule.requires) {
        if (c.kind === 'research' && !research.has(c.id)) {
          this.issue(`${where} requires unknown research "${c.id}"`);
        }
        // A grammar condition must name a topic, so the player can read and practise it.
        if (c.kind === 'grammar' && !this.profile.topics?.some((t) => t.concept === c.concept)) {
          this.issue(`${where} requires grammar "${c.concept}", which has no topic`);
        }
        if (c.kind === 'vocabMastery' && !this.sets.has(c.set)) {
          this.issue(`${where} requires unknown vocab set "${c.set}"`);
        }
        if (c.kind === 'words') {
          for (const id of c.items) {
            const item = this.items.get(id);
            if (!item) this.issue(`${where} requires unknown word "${id}"`);
            // Only words can be practised in the academy, so only words can be required.
            else if (item.kind !== 'word') this.issue(`${where} requires "${id}", not a word`);
          }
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
