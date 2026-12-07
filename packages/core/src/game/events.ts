import type { Rng } from '../shared/rng.js';
import type { ItemId } from '../language/ids.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import type { EventTemplate } from '../theme/theme-pack.js';
import type { Balance } from './balance.js';
import type { ActiveEvent, AgentInstance, GameState } from './state.js';

export type ItemChooser = (candidates: readonly ItemId[], rng: Rng) => ItemId;

/** Agents that live in a structure (animals in the zoo theme). */
export function residents(state: GameState, theme: LoadedTheme): AgentInstance[] {
  return state.agents.filter((a) => (theme.agent(a.defId)?.housedIn.length ?? 0) > 0);
}

export function agentsWithRole(
  state: GameState,
  theme: LoadedTheme,
  role: string,
): AgentInstance[] {
  return state.agents.filter((a) => theme.agent(a.defId)?.role === role);
}

/**
 * Whether the game state gives a trigger something to be about:
 * `agent.hunger`, `agent.*`, `staff.*`, `visitor.*`, `resource.low.<id>`,
 * `structure.condition`, `structure.has.<id>`, `structure.*`.
 * Unknown triggers (weather, suppliers, …) are always eligible.
 */
export function triggerEligible(
  trigger: string,
  state: GameState,
  theme: LoadedTheme,
  balance: Balance,
): boolean {
  const [head, kind, id] = trigger.split('.');
  const hasResidents = residents(state, theme).length > 0;
  switch (head) {
    case 'agent':
      if (kind === 'hunger') {
        return residents(state, theme).some((a) => (a.stats.hunger ?? 0) >= 50);
      }
      return hasResidents;
    case 'staff':
      return agentsWithRole(state, theme, 'staff').length > 0;
    case 'visitor':
      return hasResidents && (state.history.at(-1)?.visitors ?? 0) > 0;
    case 'resource':
      if (kind === 'low' && id !== undefined) {
        return (state.resources[id] ?? 0) < balance.lowThreshold(id);
      }
      return true;
    case 'structure':
      if (kind === 'condition') return state.structures.some((s) => s.condition < 60);
      if (kind === 'has' && id !== undefined) return state.structures.some((s) => s.defId === id);
      return hasResidents;
    default:
      return true;
  }
}

export function matchesDescriptors(
  theme: LoadedTheme,
  item: ItemId,
  agent: AgentInstance,
): boolean {
  return theme.pack.descriptors
    .filter((d) => d.itemId === item)
    .some((d) => {
      const value = agent.stats[d.stat] ?? 0;
      return (d.min === undefined || value >= d.min) && (d.max === undefined || value <= d.max);
    });
}

/**
 * Fills a template's slots from the game state:
 * 1. a slot whose candidates name resident agents is bound to one of them (the
 *    "subject"); without such residents the template can't fire
 * 2. slots with descriptor words (moods) get a word that matches the subject's stats
 * 3. slots overlapping the subject's `consumes` get something it eats
 * 4. anything else is chosen by `choose` (the Game prefers the learner's weak items)
 */
export function bindTemplate(
  template: EventTemplate,
  state: GameState,
  theme: LoadedTheme,
  rng: Rng,
  choose: ItemChooser,
): Record<string, ItemId> | null {
  const bindings: Record<string, ItemId> = {};
  const residentList = residents(state, theme);
  const itemOfAgent = (a: AgentInstance): ItemId | undefined => theme.agent(a.defId)?.itemId;
  let subject: AgentInstance | undefined;

  const slots = Object.keys(template.slots);
  const described = new Set(theme.pack.descriptors.map((d) => d.itemId as string));

  // 1. subject
  for (const slot of slots) {
    const candidates = new Set<string>(theme.slotCandidates(template, slot));
    const living = residentList.filter((a) => {
      const item = itemOfAgent(a);
      return item !== undefined && candidates.has(item);
    });
    const isAgentSlot = theme.pack.agents.some(
      (d) => d.housedIn.length > 0 && candidates.has(d.itemId),
    );
    if (!isAgentSlot) continue;
    if (living.length === 0) return null;
    const species = [...new Set(living.map(itemOfAgent).filter((i) => i !== undefined))];
    const chosenItem = choose(species, rng);
    const instances = living.filter((a) => itemOfAgent(a) === chosenItem);
    subject =
      template.trigger === 'agent.hunger'
        ? instances.reduce((a, b) => ((b.stats.hunger ?? 0) > (a.stats.hunger ?? 0) ? b : a))
        : rng.pick(instances);
    bindings[slot] = chosenItem;
    break;
  }

  for (const slot of slots) {
    if (bindings[slot] !== undefined) continue;
    const candidates = theme.slotCandidates(template, slot);
    // 2. descriptor words must match the subject
    if (candidates.some((c) => described.has(c))) {
      if (!subject) return null;
      const agent = subject;
      const matching = candidates.filter((c) => matchesDescriptors(theme, c, agent));
      if (matching.length === 0) return null;
      bindings[slot] = choose(matching, rng);
      continue;
    }
    // 3. what the subject consumes
    const eats = subject ? new Set<string>(theme.agent(subject.defId)?.consumes ?? []) : undefined;
    const edible = eats ? candidates.filter((c) => eats.has(c)) : [];
    bindings[slot] = choose(edible.length > 0 ? edible : candidates, rng);
  }
  return bindings;
}

/** Picks an eligible template (weighted) and binds it. Null if nothing fits. */
export function raiseEvent(
  state: GameState,
  theme: LoadedTheme,
  balance: Balance,
  rng: Rng,
  choose: ItemChooser,
  uid: string,
  /** Multiplies template weights, e.g. to favour texts at the learner's level. */
  weightOf: (template: EventTemplate) => number = () => 1,
): ActiveEvent | null {
  const open = new Set(state.events.filter((e) => e.status === 'open').map((e) => e.templateId));
  if (open.size >= balance.eventMaxOpen) return null;
  let pool = theme.pack.eventTemplates.filter(
    (t) => !open.has(t.id) && triggerEligible(t.trigger, state, theme, balance),
  );
  // A few attempts: a chosen template may not bind (e.g. no mood word fits).
  for (let attempt = 0; attempt < 4 && pool.length > 0; attempt++) {
    const weight = (t: EventTemplate): number => t.weight * weightOf(t);
    const total = pool.reduce((sum, t) => sum + weight(t), 0);
    let roll = rng.next() * total;
    const template = pool.find((t) => (roll -= weight(t)) < 0) ?? pool[pool.length - 1];
    if (!template) return null;
    const bindings = bindTemplate(template, state, theme, rng, choose);
    if (bindings) {
      return {
        uid,
        templateId: template.id,
        bindings,
        raisedTick: state.tick,
        expiresTick: state.tick + balance.eventLifetimeTicks,
        status: 'open',
      };
    }
    pool = pool.filter((t) => t !== template);
  }
  return null;
}
