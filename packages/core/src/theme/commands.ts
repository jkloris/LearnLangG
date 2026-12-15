import type { ItemId } from '../language/ids.js';
import type { CommandAction, CommandTemplate, ThemePack } from './theme-pack.js';

export const COMMAND_SLOT = 'target';

export interface CommandTarget {
  /** Entity id: agent, structure or resource. */
  readonly id: string;
  readonly itemId: ItemId;
}

/** What `{target}` can name for an action, in pack order. */
export function commandTargets(pack: ThemePack, action: CommandAction): CommandTarget[] {
  switch (action) {
    case 'feed':
    case 'water':
    case 'clean':
    case 'vet':
    case 'enrich':
    case 'calm':
    case 'feedRoutine':
    case 'waterRoutine':
    case 'cleanRoutine':
    case 'addAgent':
    case 'show':
    case 'relocate':
      return pack.agents
        .filter((a) => a.housedIn.length > 0)
        .map((a) => ({ id: a.id, itemId: a.itemId }));
    case 'hire':
      return pack.agents
        .filter((a) => a.role === 'staff')
        .map((a) => ({ id: a.id, itemId: a.itemId }));
    case 'build':
    case 'construct':
    case 'upgrade':
      return pack.structures.map((s) => ({ id: s.id, itemId: s.itemId }));
    case 'buy':
      return pack.resources
        .filter((r) => pack.balancing[`resource.price.${r.id}`] !== undefined)
        .map((r) => ({ id: r.id, itemId: r.itemId }));
  }
}

/** Whether a template may be used for `targetId` (it may be limited to a few). */
export const templateFits = (t: CommandTemplate, targetId: string): boolean =>
  t.targets === undefined || t.targets.includes(targetId);
