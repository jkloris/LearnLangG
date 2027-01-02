import type { ItemId } from '../language/ids.js';
import type { Cefr } from '../language/items.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import {
  CastlePackSchema,
  ORDER_KINDS,
  type Building,
  type CastleOrder,
  type CastlePack,
  type CastlePackInput,
  type Good,
  type Land,
  type OrderKind,
  type Role,
  type ScoutReport,
  type TileType,
  type Unit,
} from './schema.js';
import type { TileTypes } from './tiles.js';

const ORDER_LEVELS: readonly Cefr[] = ['A2', 'B1', 'B2'];

/** The castle pack with lookups, checked against the theme's learning items. */
export class CastleContent {
  readonly tileTypes: TileTypes;
  private readonly lands: ReadonlyMap<string, Land>;
  private readonly goodsById: ReadonlyMap<string, Good>;
  private readonly buildingsById: ReadonlyMap<string, Building>;
  private readonly unitsById: ReadonlyMap<string, Unit>;
  private readonly rolesById: ReadonlyMap<string, Role>;
  private readonly reportsById: ReadonlyMap<string, ScoutReport>;

  private constructor(readonly pack: CastlePack) {
    this.tileTypes = new Map(pack.tiles.map((t) => [t.id, t]));
    this.lands = new Map(pack.lands.map((l) => [l.id, l]));
    this.goodsById = new Map(pack.goods.map((g) => [g.id, g]));
    this.buildingsById = new Map(pack.buildings.map((b) => [b.id, b]));
    this.unitsById = new Map(pack.units.map((u) => [u.id, u]));
    this.rolesById = new Map(pack.roles.map((r) => [r.id, r]));
    this.reportsById = new Map(pack.world.reports.map((r) => [r.id, r]));
  }

  /** Parses and checks the pack: every reference resolves and every name is a theme item. */
  static load(
    input: CastlePackInput,
    theme: LoadedTheme,
  ): { ok: true; content: CastleContent } | { ok: false; issues: string[] } {
    const parsed = CastlePackSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      };
    }
    const content = new CastleContent(parsed.data);
    const issues = content.check(theme);
    return issues.length > 0 ? { ok: false, issues } : { ok: true, content };
  }

  private check(theme: LoadedTheme): string[] {
    const p = this.pack;
    const issues: string[] = [];
    const item = (id: ItemId, where: string): void => {
      if (!theme.items.get(id)) issues.push(`${where}: unknown item "${id}"`);
    };
    const good = (id: string, where: string): void => {
      if (!this.goodsById.has(id)) issues.push(`${where}: unknown good "${id}"`);
    };
    const land = (id: string, where: string): void => {
      if (!this.lands.has(id)) issues.push(`${where}: unknown land "${id}"`);
    };
    const tile = (id: string, where: string): void => {
      if (!this.tileTypes.has(id)) issues.push(`${where}: unknown tile type "${id}"`);
    };
    for (const l of p.lands) {
      item(l.itemId, `land ${l.id}`);
      item(l.placeItem, `land ${l.id}`);
      if (l.harvest) {
        good(l.harvest.good, `land ${l.id}`);
        item(l.harvest.itemId, `land ${l.id}`);
      }
      if (l.fields) good(l.fields.good, `land ${l.id} fields`);
    }
    for (const g of p.goods) {
      item(g.itemId, `good ${g.id}`);
      if (!g.treasury && !g.counted) issues.push(`good ${g.id}: says no amounts (counted)`);
    }
    for (const id of Object.keys(p.balance.prices)) good(id, 'prices');
    for (const cost of p.balance.upgradeCost)
      for (const id of Object.keys(cost)) good(id, 'upgradeCost');
    for (const id of Object.keys(p.startGoods)) good(id, 'startGoods');
    for (const id of Object.keys(p.startArmy)) {
      if (!this.unitsById.has(id)) issues.push(`startArmy: unknown unit "${id}"`);
    }
    for (const b of p.buildings) {
      item(b.itemId, `building ${b.id}`);
      if (b.on !== 'city') land(b.on, `building ${b.id}`);
      for (const id of Object.keys(b.cost)) good(id, `building ${b.id} cost`);
      if (b.make) good(b.make.good, `building ${b.id}`);
      for (const id of [
        ...Object.keys(b.process?.input ?? {}),
        ...Object.keys(b.process?.output ?? {}),
      ])
        good(id, `building ${b.id} process`);
      if (b.unlock?.kind === 'words') for (const id of b.unlock.items) item(id, `building ${b.id}`);
      if (b.unlock?.kind === 'harvest') land(b.unlock.land, `building ${b.id}`);
      for (const id of b.parts ?? []) item(id, `building ${b.id} parts`);
    }
    if (p.buildings.filter((b) => b.keep).length !== 1)
      issues.push('exactly one building must be the keep');
    for (const u of p.units) {
      item(u.itemId, `unit ${u.id}`);
      good(u.weapon, `unit ${u.id}`);
    }
    for (const r of p.roles) {
      item(r.itemId, `role ${r.id}`);
      for (const id of r.items) item(id, `role ${r.id}`);
    }
    item(p.raiderItem, 'raiderItem');
    item(p.cityPlace, 'cityPlace');
    for (const s of p.start) {
      tile(s.type, 'start');
      land(s.land, 'start');
    }
    if (p.start[0]?.at.join(',') !== '0,0')
      issues.push('the first start tile must stand at 0,0 (the keep)');
    for (const id of [...p.world.villageTiles, ...p.world.castleTiles]) tile(id, 'world');
    for (const kind of ['castle', 'village', 'camp'])
      if (!p.world.names.some((n) => n.kind === kind)) issues.push(`no names for a ${kind}`);
    for (const r of p.world.reports) {
      for (const id of r.items) item(id, `report ${r.id}`);
      if (r.answer >= r.options.length) issues.push(`report ${r.id}: answer out of range`);
    }
    for (const level of ORDER_LEVELS)
      if (!p.world.reports.some((r) => r.level === level)) issues.push(`no report at ${level}`);
    for (const r of p.world.scrolls) {
      for (const id of r.items) item(id, `scroll ${r.id}`);
      for (const id of Object.keys(r.gives)) good(id, `scroll ${r.id}`);
      if (r.answer >= r.options.length) issues.push(`scroll ${r.id}: answer out of range`);
    }
    for (const t of p.world.talks) for (const id of t.items) item(id, `talk ${t.id}`);
    for (const level of ORDER_LEVELS) {
      if (!p.world.scrolls.some((r) => r.level === level)) issues.push(`no scroll at ${level}`);
      if (!p.world.talks.some((r) => r.level === level)) issues.push(`no talk at ${level}`);
    }
    for (const o of p.world.offers) {
      good(o.wants.good, `offer ${o.id}`);
      good(o.gives.good, `offer ${o.id}`);
      if (this.isTreasury(o.wants.good)) issues.push(`offer ${o.id}: wants a stored good`);
    }
    for (const spoils of [...Object.values(p.world.spoils), p.world.campSpoils])
      for (const id of Object.keys(spoils)) good(id, 'spoils');
    for (const kind of ORDER_KINDS) {
      for (const level of ORDER_LEVELS) {
        if (!p.orders.some((o) => o.kind === kind && o.cefr === level)) {
          issues.push(`no ${kind} order at ${level}`);
        }
      }
    }
    for (const id of p.food) good(id, 'food');
    if (!p.goods.some((g) => g.treasury && g.id === p.knowledge)) {
      issues.push(`the knowledge good "${p.knowledge}" must be a treasury good`);
    }
    for (const e of p.eras) {
      for (const id of Object.keys(e.cost)) {
        good(id, `era ${e.id}`);
        if (!p.goods.some((g) => g.treasury && g.id === id))
          issues.push(`era ${e.id}: "${id}" must be a treasury good`);
      }
    }
    if (!p.goods.some((g) => g.treasury && g.id === 'gold'))
      issues.push('a treasury good "gold" is needed');
    return issues;
  }

  tileType(id: string): TileType | undefined {
    return this.tileTypes.get(id);
  }

  land(id: string): Land | undefined {
    return this.lands.get(id);
  }

  good(id: string): Good | undefined {
    return this.goodsById.get(id);
  }

  building(id: string): Building | undefined {
    return this.buildingsById.get(id);
  }

  unit(id: string): Unit | undefined {
    return this.unitsById.get(id);
  }

  role(id: string): Role | undefined {
    return this.rolesById.get(id);
  }

  report(id: string | undefined): ScoutReport | undefined {
    return id === undefined ? undefined : this.reportsById.get(id);
  }

  get keep(): Building {
    const keep = this.pack.buildings.find((b) => b.keep);
    if (!keep) throw new Error('castle pack has no keep');
    return keep;
  }

  /** Goods kept per city (not in the treasury). */
  get storedGoods(): readonly Good[] {
    return this.pack.goods.filter((g) => !g.treasury);
  }

  isTreasury(goodId: string): boolean {
    return this.goodsById.get(goodId)?.treasury ?? false;
  }

  /** The producer a land's hand harvest unlocks. */
  producerFor(landId: string): Building | undefined {
    return this.pack.buildings.find(
      (b) => b.unlock?.kind === 'harvest' && b.unlock.land === landId,
    );
  }

  ordersFor(kind: OrderKind, level: Cefr): readonly CastleOrder[] {
    const at = this.pack.orders.filter((o) => o.kind === kind && o.cefr === level);
    return at.length > 0 ? at : this.pack.orders.filter((o) => o.kind === kind);
  }
}
