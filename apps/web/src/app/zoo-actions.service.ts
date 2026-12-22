import { inject, Injectable } from '@angular/core';
import {
  capacityOf,
  contains,
  findFreeSpot,
  houseProblem,
  languageOutcome,
  type AgentDef,
  type Cell,
  type ItemId,
  type PriceLevel,
  type StructureDef,
} from '@sprachzoo/core';
import { GameService } from './game.service';
import { targetName } from './presentation';

/**
 * Player actions on the zoo. Each one that names a thing (building, animal,
 * ground, furnishing) plays a minigame about that word first (skipped for
 * words the player knows well); the score shapes the result.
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
      this.game.note('No free space left on your land', 'bad');
      return;
    }
    await this.buildAt(def, spot.x, spot.y);
  }

  async buildAt(def: StructureDef, x: number, y: number, w?: number, h?: number): Promise<void> {
    const action = {
      type: 'build',
      structure: def.id,
      x,
      y,
      ...(w !== undefined && h !== undefined ? { w, h } : {}),
    } as const;
    if (!this.game.possible(action)) return;
    const language = await this.game.playMinigame(def.itemId, `Build: ${this.name(def.itemId)}`);
    this.game.dispatch({ ...action, language });
  }

  /** Lays a path over the dragged cells (one quiz for the whole stretch); occupied cells are skipped. */
  async buildPath(def: StructureDef, cells: readonly Cell[]): Promise<void> {
    const open = cells.filter(
      (c) => this.game.core.check({ type: 'build', structure: def.id, ...c }) === null,
    );
    if (open.length === 0) {
      const first = cells[0];
      if (first) this.game.possible({ type: 'build', structure: def.id, ...first });
      return;
    }
    cells = open;
    const language = await this.game.playMinigame(def.itemId, `Build: ${this.name(def.itemId)}`);
    let built = 0;
    for (const c of cells) {
      const r = this.game.core.dispatch({ type: 'build', structure: def.id, ...c, language });
      if (r.ok) built++;
      else if (r.error === 'misunderstood') {
        this.game.note('The word wasn’t right, so no path was laid. Try again.', 'bad');
        return;
      } else if (r.error === 'cannotAfford') {
        this.game.note('Not enough money for the rest of the path', 'bad');
        break;
      }
    }
    if (built === 0) this.game.note('No room for a path there', 'bad');
    else this.game.note(`Built ${built} × ${this.name(def.itemId)}`, 'good');
  }

  /**
   * A drawn enclosure from its closed fence (a quiz on the word first, as for
   * any building). Returns the new structure's uid, or undefined if nothing was built.
   */
  async buildOutline(
    def: StructureDef,
    points: readonly Cell[],
    draft?: string,
  ): Promise<string | undefined> {
    const action = {
      type: 'build',
      structure: def.id,
      x: 0,
      y: 0,
      outline: points.map((p) => ({ x: p.x, y: p.y })),
      ...(draft !== undefined ? { draft } : {}),
    } as const;
    if (!this.game.possible(action)) return undefined;
    const language = await this.game.playMinigame(def.itemId, `Build: ${this.name(def.itemId)}`);
    const r = this.game.dispatch({ ...action, language });
    return r.ok ? r.state.structures.at(-1)?.uid : undefined;
  }

  /** A new fence for a drawn enclosure. No quiz: it is already built. */
  reshape(uid: string, points: readonly Cell[]): boolean {
    return this.game.dispatch({
      type: 'reshape',
      uid,
      outline: points.map((p) => ({ x: p.x, y: p.y })),
    }).ok;
  }

  /** Keeps an unfinished fence to go on with later. */
  saveDraft(def: StructureDef, points: readonly Cell[], uid?: string): boolean {
    if (points.length === 0) return false;
    const r = this.game.dispatch({
      type: 'draft',
      structure: def.id,
      points: points.map((p) => ({ x: p.x, y: p.y })),
      ...(uid !== undefined ? { uid } : {}),
    });
    if (r.ok) this.game.note('Fence saved: click it on the map to go on.', 'info');
    return r.ok;
  }

  /**
   * New ground (a quiz on the ground word first): for cells of one enclosure,
   * or without `uid` anywhere on the zoo's land.
   */
  async paint(uid: string | undefined, terrainId: string, cells: readonly Cell[]): Promise<void> {
    const terrain = this.game.theme.terrain(terrainId);
    if (!terrain) return;
    const action = {
      type: 'paint',
      terrain: terrainId,
      cells: cells.map((c) => ({ x: c.x, y: c.y })),
      ...(uid !== undefined ? { uid } : {}),
    } as const;
    if (!this.game.possible(action)) return;
    const language = await this.game.playMinigame(
      terrain.itemId,
      `Ground: ${this.name(terrain.itemId)}`,
    );
    this.game.dispatch({ ...action, language });
  }

  /** Moves a structure (and resizes it, for resizable ones). No quiz: the word is already known. */
  move(uid: string, x: number, y: number, w?: number, h?: number): void {
    this.game.dispatch({
      type: 'move',
      uid,
      x,
      y,
      ...(w !== undefined && h !== undefined ? { w, h } : {}),
    });
  }

  moveItem(uid: string, from: Cell, to: Cell): void {
    this.game.dispatch({ type: 'moveItem', uid, from, to });
  }

  /**
   * A furnishing into a cell: in an enclosure sometimes a preposition quiz
   * ("Pflanz einen Baum ins Gehege …"); on the open land a quiz on the word.
   * Without `uid` the cell decides: an enclosure's cell, or free land.
   */
  async furnish(
    uid: string | undefined,
    furnishingId: string,
    x: number,
    y: number,
  ): Promise<void> {
    const def = this.game.theme.furnishing(furnishingId);
    const state = this.game.state();
    if (!def || !state) return;
    const home =
      uid ??
      state.structures.find(
        (s) => capacityOf(this.game.theme, s) > 0 && contains(this.game.theme, s, { x, y }),
      )?.uid;
    const action = {
      type: 'furnish',
      item: furnishingId,
      x,
      y,
      ...(home !== undefined ? { uid: home } : {}),
    } as const;
    if (!this.game.possible(action)) return;
    const plan = home !== undefined ? this.game.core.planPlacement(furnishingId, home) : undefined;
    const language = plan
      ? await this.game.playPlan(plan, `Put in: ${this.name(def.itemId)}`)
      : home !== undefined
        ? languageOutcome({ score: this.game.core.itemMastery(def.itemId), severity: 'none' })
        : await this.game.playMinigame(def.itemId, `Plant: ${this.name(def.itemId)}`);
    this.game.dispatch({ ...action, language });
  }

  unfurnish(uid: string | undefined, x: number, y: number): void {
    this.game.dispatch({ type: 'unfurnish', x, y, ...(uid !== undefined ? { uid } : {}) });
  }

  /** Free home for an agent: suitable, built, not full, no other species unless shared. */
  homeFor(def: AgentDef): string | undefined {
    const state = this.game.state();
    if (!state) return undefined;
    return state.structures.find((s) => houseProblem(state, this.game.theme, def.id, s) === null)
      ?.uid;
  }

  async addAgent(def: AgentDef, homeUid = this.homeFor(def)): Promise<void> {
    if (def.housedIn.length > 0 && homeUid === undefined) {
      this.game.note(`No free enclosure for ${this.name(def.itemId)} — build one first`, 'bad');
      return;
    }
    const add = {
      type: 'addAgent',
      agent: def.id,
      ...(homeUid !== undefined && def.housedIn.length > 0 ? { homeUid } : {}),
    } as const;
    if (!this.game.possible(add)) return;
    const language = await this.game.playMinigame(def.itemId, `New: ${this.name(def.itemId)}`);
    this.game.dispatch({
      type: 'addAgent',
      agent: def.id,
      ...(homeUid !== undefined && def.housedIn.length > 0 ? { homeUid } : {}),
      language,
    });
  }

  /** A bigger, better building: a quiz on its word first, as for building it. */
  async upgrade(uid: string): Promise<void> {
    const s = this.game.state()?.structures.find((x) => x.uid === uid);
    const def = s ? this.game.theme.structure(s.defId) : undefined;
    if (!def || !this.game.possible({ type: 'upgrade', uid })) return;
    const language = await this.game.playMinigame(def.itemId, `Upgrade: ${this.name(def.itemId)}`);
    this.game.dispatch({ type: 'upgrade', uid, language });
  }

  sell(uid: string): void {
    this.game.dispatch({ type: 'sell', uid });
  }

  setPrice(uid: string, price: PriceLevel): void {
    this.game.dispatch({ type: 'setPrice', uid, price });
  }

  setSkin(uid: string, skin: string | null): void {
    this.game.dispatch({ type: 'setSkin', uid, skin });
  }

  research(id: string): void {
    this.game.dispatch({ type: 'research', id });
  }

  demolish(uid: string): void {
    this.game.dispatch({ type: 'demolish', uid });
  }

  buyFood(): void {
    const food = this.game.theme.pack.resources.find((r) => r.role === 'food');
    if (food) this.game.dispatch({ type: 'buy', resource: food.id, amount: 100 });
  }
}
