import type { ItemId, LangCode } from '../language/ids.js';
import { ItemIndex } from '../language/item-index.js';
import type { LearningItem } from '../language/items.js';
import type { LanguageProfile } from '../language/profile.js';
import { baseFormResolver, renderTemplate, targetFormResolver } from './template.js';
import type {
  AgentDef,
  Effect,
  EventTemplate,
  FurnishingDef,
  ResourceDef,
  StructureDef,
  TerrainDef,
  ThemePack,
  VocabSet,
} from './theme-pack.js';
import { unlockedEntities, type UnlockedEntities, type UnlockState } from './unlocks.js';
import { slotCandidates, validateThemePack } from './validate.js';

export interface ReactionInstance {
  readonly id: string;
  /** In the base language. */
  readonly label: string;
  /** In the target language, if the pack has it: what the player says. */
  readonly targetLabel?: string;
  /** The unrendered target-language label (a template over the event's slots). */
  readonly targetSource?: string;
  readonly appropriate: boolean;
  readonly effects: readonly Effect[];
}

export interface EventInstance {
  readonly templateId: string;
  readonly trigger: string;
  /** Target-language text, e.g. "Die Löwen sehen hungrig aus!" */
  readonly text: string;
  /** Base-language translation. */
  readonly translation: string;
  readonly bindings: Readonly<Record<string, ItemId>>;
  /** Items featured in the text (for the answer log when the player reacts). */
  readonly itemIds: readonly ItemId[];
  readonly reactions: readonly ReactionInstance[];
}

/** Anything that can report mastery of items (the LearnerModel does). */
export interface MasterySource {
  masteryOf(ids: readonly ItemId[], now: number): number;
}

export type LoadThemeResult =
  | { readonly ok: true; readonly theme: LoadedTheme }
  | { readonly ok: false; readonly issues: readonly string[] };

export function loadTheme(input: unknown, profile: LanguageProfile): LoadThemeResult {
  const result = validateThemePack(input, profile);
  return result.ok ? { ok: true, theme: new LoadedTheme(result.pack, profile) } : result;
}

/** A validated theme pack with lookups and rendering. Construct via `loadTheme`. */
export class LoadedTheme {
  readonly items: ItemIndex;
  private readonly sets: ReadonlyMap<string, VocabSet>;
  private readonly resourceMap: ReadonlyMap<string, ResourceDef>;
  private readonly structureMap: ReadonlyMap<string, StructureDef>;
  private readonly agentMap: ReadonlyMap<string, AgentDef>;
  private readonly terrainMap: ReadonlyMap<string, TerrainDef>;
  private readonly furnishingMap: ReadonlyMap<string, FurnishingDef>;
  private readonly eventMap: ReadonlyMap<string, EventTemplate>;

  constructor(
    readonly pack: ThemePack,
    readonly profile: LanguageProfile,
  ) {
    this.items = new ItemIndex(pack.items);
    this.sets = byId(pack.vocabSets);
    this.resourceMap = byId(pack.resources);
    this.structureMap = byId(pack.structures);
    this.agentMap = byId(pack.agents);
    this.terrainMap = byId(pack.terrains);
    this.furnishingMap = byId(pack.furnishings);
    this.eventMap = byId(pack.eventTemplates);
  }

  get targetLang(): LangCode {
    return this.pack.languages.target;
  }

  get baseLang(): LangCode {
    return this.pack.languages.base;
  }

  vocabSet(id: string): VocabSet | undefined {
    return this.sets.get(id);
  }

  resource(id: string): ResourceDef | undefined {
    return this.resourceMap.get(id);
  }

  structure(id: string): StructureDef | undefined {
    return this.structureMap.get(id);
  }

  agent(id: string): AgentDef | undefined {
    return this.agentMap.get(id);
  }

  terrain(id: string): TerrainDef | undefined {
    return this.terrainMap.get(id);
  }

  furnishing(id: string): FurnishingDef | undefined {
    return this.furnishingMap.get(id);
  }

  eventTemplate(id: string): EventTemplate | undefined {
    return this.eventMap.get(id);
  }

  eventsFor(trigger: string): readonly EventTemplate[] {
    return this.pack.eventTemplates.filter((t) => t.trigger === trigger);
  }

  /** Display name of an entity: target-language citation form, or base-language translation. */
  displayName(entity: { readonly itemId: ItemId }, lang: LangCode = this.targetLang): string {
    const item = this.items.require(entity.itemId);
    if (item.kind === 'grammar') return item.ruleId;
    if (lang === this.targetLang) {
      return item.kind === 'word' ? this.profile.citationForm(item) : item.text;
    }
    return item.translations[lang]?.[0] ?? item.id;
  }

  setMastery(learner: MasterySource, setId: string, now: number): number {
    const set = this.sets.get(setId);
    return set ? learner.masteryOf(set.itemIds, now) : 0;
  }

  unlocked(state: UnlockState): UnlockedEntities {
    return unlockedEntities(this.pack, state);
  }

  slotCandidates(template: EventTemplate, slot: string): readonly ItemId[] {
    const spec = template.slots[slot];
    return spec ? slotCandidates(spec, this.sets) : [];
  }

  /** Fills an event template. Throws if a binding is missing or not allowed for its slot. */
  instantiateEvent(templateId: string, bindings: Readonly<Record<string, ItemId>>): EventInstance {
    const template = this.eventMap.get(templateId);
    if (!template) throw new Error(`unknown event template "${templateId}"`);

    const items: Record<string, LearningItem> = {};
    for (const slot of Object.keys(template.slots)) {
      const id = bindings[slot];
      if (id === undefined) throw new Error(`event "${templateId}": slot "${slot}" is not bound`);
      if (!this.slotCandidates(template, slot).includes(id)) {
        throw new Error(`event "${templateId}": "${id}" cannot fill slot "${slot}"`);
      }
      items[slot] = this.items.require(id);
    }

    const target = targetFormResolver(this.profile);
    const base = baseFormResolver(this.baseLang);
    const render = (source: string | undefined, lang: LangCode): string => {
      if (source === undefined) throw new Error(`event "${templateId}" has no "${lang}" text`);
      const result = renderTemplate(source, items, lang === this.targetLang ? target : base, lang);
      if (!result.ok) throw new Error(`event "${templateId}": ${result.error}`);
      return result.text;
    };

    return {
      templateId,
      trigger: template.trigger,
      text: render(template.text[this.targetLang], this.targetLang),
      translation: render(template.text[this.baseLang], this.baseLang),
      bindings: { ...bindings },
      itemIds: Object.values(items).map((i) => i.id),
      reactions: template.reactions.map((r) => {
        const rule = r.appropriate;
        const bound = typeof rule === 'boolean' ? undefined : bindings[rule.slot];
        const targetSource = r.label[this.targetLang];
        return {
          id: r.id,
          label: render(r.label[this.baseLang], this.baseLang),
          ...(targetSource !== undefined
            ? { targetLabel: render(targetSource, this.targetLang), targetSource }
            : {}),
          appropriate:
            typeof rule === 'boolean' ? rule : bound !== undefined && rule.items.includes(bound),
          effects: r.effects,
        };
      }),
    };
  }
}

function byId<T extends { readonly id: string }>(list: readonly T[]): ReadonlyMap<string, T> {
  return new Map(list.map((x) => [x.id, x]));
}
