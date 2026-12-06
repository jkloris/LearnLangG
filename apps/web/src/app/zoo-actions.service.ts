import { inject, Injectable } from '@angular/core';
import { findFreeSpot, type AgentDef, type ItemId, type StructureDef } from '@sprachzoo/core';
import { GameService } from './game.service';
import { targetName } from './presentation';

/**
 * Player actions on the zoo. Each one that names a thing (building, animal,
 * food) plays a minigame about that word first; the score shapes the result.
 */
@Injectable({ providedIn: 'root' })
export class ZooActions {
  private readonly game = inject(GameService);

  private name(itemId: ItemId): string {
    return targetName(this.game.theme, itemId);
  }

  /** Builds at the first free spot (used without a map). */
  async build(def: StructureDef): Promise<void> {
    const state = this.game.state();
    if (!state) return;
    const spot = findFreeSpot(state, this.game.theme, def.id);
    if (!spot) {
      this.game.note('No free space left on the map', 'bad');
      return;
    }
    await this.buildAt(def, spot.x, spot.y);
  }

  async buildAt(def: StructureDef, x: number, y: number): Promise<void> {
    const language = await this.game.playMinigame(def.itemId, `Build: ${this.name(def.itemId)}`);
    this.game.dispatch({ type: 'build', structure: def.id, x, y, language });
  }

  /** Free home for an agent: suitable, not full, no other species. */
  homeFor(def: AgentDef): string | undefined {
    const state = this.game.state();
    if (!state) return undefined;
    return state.structures.find((s) => {
      const sdef = this.game.theme.structure(s.defId);
      const occupants = state.agents.filter((a) => a.homeUid === s.uid);
      return (
        def.housedIn.includes(s.defId) &&
        occupants.length < (sdef?.capacity ?? 0) &&
        occupants.every((o) => o.defId === def.id)
      );
    })?.uid;
  }

  async addAgent(def: AgentDef, homeUid = this.homeFor(def)): Promise<void> {
    if (def.housedIn.length > 0 && homeUid === undefined) {
      this.game.note(`No free enclosure for ${this.name(def.itemId)} — build one first`, 'bad');
      return;
    }
    const language = await this.game.playMinigame(def.itemId, `New: ${this.name(def.itemId)}`);
    this.game.dispatch({
      type: 'addAgent',
      agent: def.id,
      ...(homeUid !== undefined && def.housedIn.length > 0 ? { homeUid } : {}),
      language,
    });
  }

  /** Feeding quizzes one of the foods the residents eat. */
  async feed(homeUid: string): Promise<void> {
    const state = this.game.state();
    const first = state?.agents.find((a) => a.homeUid === homeUid);
    const foods = first ? (this.game.theme.agent(first.defId)?.consumes ?? []) : [];
    const food = foods[Math.floor(Math.random() * foods.length)];
    const language =
      food === undefined
        ? undefined
        : await this.game.playMinigame(food, `Feed: ${this.name(food)}`);
    this.game.dispatch({ type: 'feed', homeUid, ...(language ? { language } : {}) });
  }

  demolish(uid: string): void {
    this.game.dispatch({ type: 'demolish', uid });
  }

  buyFood(): void {
    const food = this.game.theme.pack.resources.find((r) => r.role === 'food');
    if (food) this.game.dispatch({ type: 'buy', resource: food.id, amount: 100 });
  }
}
