import type { ThemePackInput } from '@sprachzoo/core';

export { adjective, noun, phrase, verb, type ItemInput } from '@sprachzoo/lang-de';

export type EventInput = ThemePackInput['eventTemplates'][number];
export type ReactionInput = EventInput['reactions'][number];
export type EffectInput = ReactionInput['effects'][number];

/**
 * Reaction offered for an event: what the player says (German) and its English
 * translation. `appropriate` may depend on which item fills a slot.
 */
export function reaction(
  id: string,
  de: string,
  en: string,
  appropriate: ReactionInput['appropriate'],
  effects: readonly EffectInput[] = [],
): ReactionInput {
  return { id, label: { de, en }, appropriate, effects: [...effects] };
}

export function when(slot: string, ...items: string[]): { slot: string; items: string[] } {
  return { slot, items };
}

export function effect(target: string, value: number, op: 'add' | 'multiply' = 'add'): EffectInput {
  return { target, op, value };
}

type AgentInput = ThemePackInput['agents'][number];
type Needs = NonNullable<AgentInput['needs']>;

/** An animal that lives in `home`, drawn with the sprite of its own id. */
export const animal = (
  id: string,
  home: string,
  cost: number,
  feedPerDay: number,
  consumes: string[],
  appeal: number,
  life: readonly [adultAge: number, lifespan: number, breedChance: number],
  needs: Needs,
): AgentInput => ({
  id,
  itemId: id,
  role: 'animal',
  cost: { geld: cost },
  upkeep: { futter: feedPerDay },
  housedIn: [home],
  consumes,
  sprite: id,
  stats: { appeal, adultAge: life[0], lifespan: life[1], breedChance: life[2] },
  needs,
});
