import { Component, computed, inject, signal } from '@angular/core';
import {
  ageOf,
  capacityOf,
  costAt,
  levelFactor,
  lifeStage,
  PRICE_LEVELS,
  saleValue,
  upgradeCost,
  groundShares,
  habitatScore,
  needsPath,
  reachable,
  ROUTINE_KINDS,
  sizeOf,
  type Cell,
  type ItemId,
  type LifeStage,
  type PriceLevel,
  type RoutineKind,
  type StructureDef,
} from '@sprachzoo/core';
import { CommandsComponent } from './commands.component';
import { GameService } from './game.service';
import { baseName, formatCost, ROUTINE_DONE, targetName } from './presentation';
import type { Tool } from './world/world-scene';
import { WorldComponent } from './world/world.component';
import { ZooActions } from './zoo-actions.service';
import { ZooPanelComponent } from './zoo-panel.component';

const STATS = ['hunger', 'thirst', 'happiness', 'health', 'stress', 'energy'] as const;

/** How a building is placed on the map. */
export function toolFor(def: StructureDef): Tool {
  if (def.category === 'path') return { kind: 'line', def };
  return def.resizable ? { kind: 'area', def } : { kind: 'place', def };
}

/** The Zoo tab: Phaser map with an inspector overlay, and the build/animal panel. */
@Component({
  selector: 'app-zoo-view',
  imports: [CommandsComponent, WorldComponent, ZooPanelComponent],
  template: `
    <div class="map-wrap">
      @defer {
        <app-world
          [tool]="tool()"
          [selected]="selected()"
          (select)="onSelect($event)"
          (place)="onPlace($event.x, $event.y, $event.w, $event.h)"
          (cells)="onCells($event)"
          (cell)="onCell($event)"
          (moveItem)="onMoveItem($event.from, $event.to)"
          (cancel)="stopTool()"
        />
      } @placeholder {
        <p class="muted">Loading map…</p>
      }
      @if (inspected(); as i) {
        <div class="inspector">
          <button type="button" class="link close" (click)="close()">×</button>
          <h3>
            <span class="de">{{ i.name }}</span> <small class="muted">{{ i.en }}</small>
          </h3>
          <p class="muted">
            {{ i.size.w }}×{{ i.size.h }} · level {{ i.level }} · quality ×{{ i.s.quality }} ·
            condition {{ round(i.s.condition) }}%
            @if (i.capacity > 0) {
              · {{ i.occupants.length }}/{{ i.capacity }} animals
            }
          </p>
          @if (i.cut) {
            <p class="bad small">
              No path connects this to the entrance (bottom middle): visitors barely use it. Lay a
              path from the entrance to it.
            </p>
          }
          @if (i.ground.length > 0) {
            <p class="small">
              Ground:
              @for (g of i.ground; track g.name) {
                <span class="chip"
                  ><span class="swatch" [style.background]="g.color"></span>
                  <span class="de">{{ g.name }}</span> {{ g.pct }}%</span
                >
              }
            </p>
          }
          @if (i.needs; as n) {
            <div class="needs">
              <h4>What they need</h4>
              <p class="de">{{ n.text }}</p>
              @if (showEn()) {
                <p class="muted small">{{ n.en }}</p>
              }
              <button type="button" class="link small" (click)="showEn.set(!showEn())">
                {{ showEn() ? 'hide' : 'show' }} translation
              </button>
              <div class="stat-row">
                <span>habitat</span>
                <meter min="0" max="100" low="50" high="79" optimum="100" [value]="n.score"></meter>
                <strong>{{ n.score }}%</strong>
              </div>
              <p class="small muted">
                space {{ n.space }}% · ground {{ n.ground }}% · things {{ n.items }}%
              </p>
              @if (n.missing.length > 0) {
                <p class="small">
                  Still missing:
                  @for (m of n.missing; track m.label) {
                    <span class="chip"
                      ><span class="de">{{ m.label }}</span> {{ m.detail }}</span
                    >
                  }
                </p>
              }
            </div>
          }
          @for (a of i.occupants; track a.uid) {
            <div class="occupant">
              <div class="occupant-head">
                <span class="de">{{ a.name }}</span>
                <small class="muted" [title]="a.age + ' days old'"
                  >{{ stageLabel[a.stage] }} · {{ a.age }} d</small
                >
                <span class="spacer"></span>
                <button
                  type="button"
                  class="link small"
                  [title]="
                    'Another zoo pays ' + a.price + '. Young and healthy animals fetch more.'
                  "
                  (click)="sell(a.uid, a.name, a.price)"
                >
                  sell ({{ a.price }})
                </button>
              </div>
              @for (stat of stats; track stat) {
                <div class="stat-row">
                  <span>{{ stat }}</span>
                  <meter min="0" max="100" [value]="a.stats[stat] ?? 0"></meter>
                </div>
              }
            </div>
          }
          @if (i.capacity > 0) {
            <details class="editor" [open]="editing()" (toggle)="onToggleEditor($event)">
              <summary>Design the enclosure</summary>
              <p class="muted small">
                Pick ground and drag over the enclosure, or pick a thing and click a cell.
              </p>
              <div class="palette">
                @for (t of terrains; track t.id) {
                  <button
                    type="button"
                    [class.on]="isTool('paint', t.id)"
                    [title]="t.en + ' · ' + t.cost + ' per cell'"
                    (click)="usePaint(i.s.uid, t.id, t.color)"
                  >
                    <span class="swatch" [style.background]="t.color"></span>
                    <span class="de">{{ t.name }}</span>
                  </button>
                }
              </div>
              <div class="palette">
                @for (f of furnishings; track f.id) {
                  @let open = game.state()?.unlocked?.furnishings?.includes(f.id) ?? true;
                  <button
                    type="button"
                    [class.on]="isTool('furnish', f.id)"
                    [disabled]="!open"
                    [title]="open ? f.en + ' · ' + f.cost : f.en + ' · research it in the Academy'"
                    (click)="useFurnish(i.s.uid, f.id)"
                  >
                    <span class="de">{{ f.name }}</span>
                    @if (!open) {
                      🔒
                    }
                  </button>
                }
                <button
                  type="button"
                  [class.on]="tool()?.kind === 'arrange'"
                  title="Drag a thing to another cell (free)"
                  (click)="useArrange(i.s.uid)"
                >
                  ↔ rearrange
                </button>
                <button
                  type="button"
                  [class.on]="tool()?.kind === 'remove'"
                  (click)="useRemove(i.s.uid)"
                >
                  take out
                </button>
              </div>
              @if (editTool()) {
                <button type="button" class="link" (click)="stopTool()">done</button>
              }
            </details>
          }
          @if (i.occupants.length > 0) {
            <h4>Orders</h4>
            <app-commands [homeUid]="i.s.uid" [compact]="true" />
            <h4>Daily routines</h4>
            <ul class="routines small">
              @for (r of i.routines; track r.kind) {
                <li>
                  {{ r.label }}:
                  @if (r.on) {
                    <strong class="good">every morning ✓</strong>
                    <button type="button" class="link" (click)="dropRoutine(i.s.uid, r.kind)">
                      stop
                    </button>
                  } @else if (r.practice >= routineAfter) {
                    <span>ready — give the work plan above</span>
                  } @else {
                    <span class="muted"
                      >practice {{ r.practice }}/{{ routineAfter }} error-free orders</span
                    >
                  }
                </li>
              }
            </ul>
          }
          @if (i.shop) {
            <div class="price-row small">
              <span>Prices:</span>
              @for (p of priceLevels; track p) {
                <button
                  type="button"
                  [class.on]="i.price === p"
                  [title]="priceHelp[p]"
                  (click)="actions.setPrice(i.s.uid, p)"
                >
                  {{ priceLabel[p] }}
                </button>
              }
            </div>
          }
          @if (i.skins.length > 0) {
            <div class="palette small">
              <span>Look:</span>
              <button type="button" [class.on]="!i.s.skin" (click)="actions.setSkin(i.s.uid, null)">
                standard
              </button>
              @for (k of i.skins; track k.id) {
                <button
                  type="button"
                  [class.on]="i.s.skin === k.id"
                  [disabled]="!k.unlocked"
                  [title]="k.unlocked ? k.en + ' · ' + k.cost : 'Research it in the Academy'"
                  (click)="actions.setSkin(i.s.uid, k.id)"
                >
                  <span class="swatch" [style.background]="k.color"></span>
                  <span class="de">{{ k.name }}</span>
                  @if (!k.unlocked) {
                    🔒
                  }
                </button>
              }
            </div>
          }
          <div class="toolbar">
            @if (i.upgrade; as up) {
              <button
                type="button"
                [title]="'Level ' + (i.level + 1) + ': ' + up.effect + ' · ' + up.cost"
                (click)="actions.upgrade(i.s.uid)"
              >
                ⬆ upgrade ({{ up.cost }})
              </button>
            }
            <button
              type="button"
              [class.on]="tool()?.kind === 'move'"
              [title]="
                'Pick a new place: click where the top-left corner goes (' + i.moveCost + ')'
              "
              (click)="useMove(i.s.uid, i.size.w, i.size.h)"
            >
              ✥ move
            </button>
            @if (i.resizable; as def) {
              <button
                type="button"
                [class.on]="tool()?.kind === 'resize'"
                title="Drag out the new size. Growing costs the extra area; animals' things stay where they are."
                (click)="useResize(i.s.uid, def)"
              >
                ⤢ resize
              </button>
            }
            @if (i.occupants.length === 0) {
              @for (a of i.canHouse; track a.id) {
                <button type="button" (click)="actions.addAgent(a, i.s.uid)">
                  + <span class="de">{{ a.name }}</span>
                </button>
              }
              <button type="button" class="link" (click)="demolish(i.s.uid)">demolish</button>
            }
            @if (i.occupants.length > 0 && i.occupants.length < i.capacity && i.more; as more) {
              <button type="button" (click)="actions.addAgent(more, i.s.uid)">
                + <span class="de">{{ more.name }}</span>
              </button>
            }
          </div>
          @if (moveHint(); as h) {
            <p class="small note">
              {{ h }} <button type="button" class="link" (click)="stopTool()">cancel</button>
            </p>
          }
        </div>
      }
    </div>
    <app-zoo-panel
      [mapPlacement]="true"
      [tool]="tool()"
      [selected]="selected()"
      (placeRequest)="startBuilding($event)"
      (cancelPlacing)="tool.set(undefined)"
      (selectHome)="selected.set($event)"
    />
  `,
})
export class ZooViewComponent {
  readonly game = inject(GameService);
  readonly actions = inject(ZooActions);
  readonly tool = signal<Tool | undefined>(undefined);
  readonly selected = signal<string | undefined>(undefined);
  readonly editing = signal(false);
  readonly showEn = signal(false);
  readonly stats = STATS;
  /** Which ground / furnishing the edit tool uses. */
  private readonly toolItem = signal<string | undefined>(undefined);

  readonly terrains = this.game.theme.pack.terrains.map((t) => ({
    id: t.id,
    color: t.color,
    name: this.name(t.itemId),
    en: baseName(this.game.theme, t.itemId),
    cost: formatCost(this.game.theme, t.cost),
  }));

  readonly furnishings = this.game.theme.pack.furnishings.map((f) => ({
    id: f.id,
    name: this.name(f.itemId),
    en: baseName(this.game.theme, f.itemId),
    cost: formatCost(this.game.theme, f.cost),
  }));

  readonly editTool = computed(() => {
    const k = this.tool()?.kind;
    return k === 'paint' || k === 'furnish' || k === 'remove' || k === 'arrange';
  });

  readonly inspected = computed(() => {
    const state = this.game.state();
    const uid = this.selected();
    const s = state?.structures.find((x) => x.uid === uid);
    const def = s ? this.game.theme.structure(s.defId) : undefined;
    if (!state || !s || !def) return undefined;
    const theme = this.game.theme;
    const occupants = state.agents
      .filter((a) => a.homeUid === s.uid)
      .map((a) => {
        const adef = theme.agent(a.defId);
        return {
          uid: a.uid,
          stats: a.stats,
          name: adef ? this.name(adef.itemId) : a.defId,
          age: ageOf(theme, a),
          stage: lifeStage(theme, a),
          price: formatCost(theme, saleValue(state, theme, a)),
        };
      });
    const canHouse = theme.pack.agents
      .filter((a) => a.housedIn.includes(def.id) && state.unlocked.agents.includes(a.id))
      .map((a) => ({ ...a, name: this.name(a.itemId) }));
    const resident = state.agents.find((a) => a.homeUid === s.uid);
    const routines = ROUTINE_KINDS.map((kind) => ({
      kind,
      label: ROUTINE_DONE[kind],
      on: state.routines.some((r) => r.homeUid === s.uid && r.kind === kind),
      practice: state.practice[kind] ?? 0,
    }));
    const ground = Object.entries(groundShares(theme, s))
      .sort((a, b) => b[1] - a[1])
      .map(([id, share]) => {
        const t = theme.terrain(id);
        return {
          name: t ? this.name(t.itemId) : id,
          color: t?.color ?? '#999999',
          pct: Math.round(share * 100),
        };
      });
    const hasPaths = theme.pack.structures.some((d) => d.category === 'path');
    const needs = resident ? theme.agent(resident.defId)?.needs : undefined;
    const fit = habitatScore(state, theme, s);
    const pct = (x: number): number => Math.round(x * 100);
    const terrainName = (id: string): string => {
      const def = theme.terrain(id);
      return def ? this.name(def.itemId) : id;
    };
    const itemName = (id: string): string => {
      const def = theme.furnishing(id);
      return def ? this.name(def.itemId) : id;
    };
    return {
      needs:
        needs && fit
          ? {
              text: needs.text[theme.targetLang] ?? '',
              en: needs.text[theme.baseLang] ?? '',
              score: pct(fit.score),
              space: pct(fit.space),
              ground: pct(fit.ground),
              items: pct(fit.furnishings),
              missing: [
                ...(fit.space < 1
                  ? [
                      {
                        label: 'Platz',
                        detail: `${fit.spacePerAnimal.have.toFixed(1)} of ${fit.spacePerAnimal.want} cells per animal`,
                      },
                    ]
                  : []),
                ...fit.missingGround.map((g) => ({
                  label: terrainName(g.id),
                  detail: `${pct(g.have)}% of ${pct(g.want)}%`,
                })),
                ...fit.missingItems.map((m) => ({
                  label: itemName(m.id),
                  detail: `${m.have}/${m.want}`,
                })),
              ],
            }
          : undefined,
      s,
      level: s.level ?? 1,
      upgrade: this.upgradeInfo(s, def),
      shop: (def.stats.incomePerVisitor ?? 0) > 0,
      price: s.price ?? 'normal',
      skins: theme.pack.skins
        .filter((k) => k.appliesTo.includes(def.id))
        .map((k) => ({
          id: k.id,
          color: k.color,
          name: this.name(k.itemId),
          en: baseName(theme, k.itemId),
          cost: formatCost(theme, k.cost),
          unlocked: state.unlocked.skins.includes(k.id),
        })),
      size: sizeOf(theme, s),
      resizable: def.resizable ? def : undefined,
      moveCost: formatCost(
        theme,
        Object.fromEntries(
          Object.entries(costAt(def, sizeOf(theme, s))).map(([id, n]) => [
            id,
            Math.round(n * this.game.core.balance.moveShare),
          ]),
        ),
      ),
      routines,
      ground,
      cut: hasPaths && needsPath(theme, s) && !reachable(state, theme).has(s.uid),
      name: this.name(def.itemId),
      en: baseName(theme, def.itemId),
      capacity: capacityOf(theme, s),
      occupants,
      canHouse,
      more: canHouse.find((a) => a.id === resident?.defId),
    };
  });

  name(itemId: ItemId): string {
    return targetName(this.game.theme, itemId);
  }

  readonly priceLevels = PRICE_LEVELS;
  readonly priceLabel: Readonly<Record<PriceLevel, string>> = {
    low: 'low',
    normal: 'normal',
    high: 'high',
  };
  readonly priceHelp: Readonly<Record<PriceLevel, string>> = {
    low: 'Less income, happier visitors',
    normal: 'The usual prices',
    high: 'More income, visitors grumble',
  };
  readonly stageLabel: Readonly<Record<LifeStage, string>> = {
    young: '🍼 young',
    adult: 'adult',
    old: 'old',
  };

  private upgradeInfo(
    s: NonNullable<ReturnType<typeof this.game.state>>['structures'][number],
    def: StructureDef,
  ): { cost: string; effect: string } | undefined {
    const cost = upgradeCost(this.game.theme, s);
    if (!cost) return undefined;
    const bal = this.game.core.balance;
    const next = Math.round((levelFactor({ ...s, level: (s.level ?? 1) + 1 }, bal) - 1) * 100);
    const what =
      def.category === 'habitat'
        ? 'animals draw more visitors'
        : (def.stats.incomePerVisitor ?? 0) > 0
          ? 'more income'
          : (def.stats.appeal ?? 0) > 0
            ? 'more appeal'
            : 'works better';
    return { cost: formatCost(this.game.theme, cost), effect: `${what} (+${next}%)` };
  }

  sell(uid: string, name: string, price: string): void {
    if (!confirm(`Sell ${name} to another zoo for ${price}?`)) return;
    this.actions.sell(uid);
  }

  round(n: number): number {
    return Math.round(n);
  }

  get routineAfter(): number {
    return this.game.core.balance.routineAfter;
  }

  isTool(kind: 'paint' | 'furnish', id: string): boolean {
    return this.tool()?.kind === kind && this.toolItem() === id;
  }

  onSelect(uid: string | null): void {
    this.selected.set(uid ?? undefined);
  }

  close(): void {
    this.selected.set(undefined);
    if (this.editTool()) this.stopTool();
  }

  onToggleEditor(e: Event): void {
    const open = (e.target as HTMLDetailsElement).open;
    this.editing.set(open);
    if (!open && this.editTool()) this.stopTool();
  }

  startBuilding(def: StructureDef): void {
    this.toolItem.set(undefined);
    this.tool.set(toolFor(def));
  }

  usePaint(uid: string, terrain: string, color: string): void {
    this.toolItem.set(terrain);
    this.tool.set({ kind: 'paint', uid, color });
  }

  useFurnish(uid: string, furnishing: string): void {
    this.toolItem.set(furnishing);
    this.tool.set({ kind: 'furnish', uid });
  }

  useArrange(uid: string): void {
    this.toolItem.set(undefined);
    this.tool.set({ kind: 'arrange', uid });
  }

  useMove(uid: string, w: number, h: number): void {
    this.toolItem.set(undefined);
    this.tool.set({ kind: 'move', uid, w, h });
  }

  useResize(uid: string, def: StructureDef): void {
    this.toolItem.set(undefined);
    this.tool.set({ kind: 'resize', uid, def });
  }

  readonly moveHint = computed(() => {
    const k = this.tool()?.kind;
    if (k === 'move')
      return 'Click where the top-left corner should go. Esc or right-click cancels.';
    if (k === 'resize') return 'Drag out the new size on the map. Esc or right-click cancels.';
    if (k === 'arrange') return 'Drag a thing to a free cell of the enclosure.';
    return undefined;
  });

  useRemove(uid: string): void {
    this.toolItem.set(undefined);
    this.tool.set({ kind: 'remove', uid });
  }

  stopTool(): void {
    this.tool.set(undefined);
    this.toolItem.set(undefined);
  }

  async onPlace(x: number, y: number, w?: number, h?: number): Promise<void> {
    const tool = this.tool();
    if (tool?.kind === 'move' || tool?.kind === 'resize') {
      this.tool.set(undefined);
      if (tool.kind === 'move') this.actions.move(tool.uid, x, y);
      else this.actions.move(tool.uid, x, y, w, h);
      return;
    }
    if (tool?.kind !== 'place' && tool?.kind !== 'area') return;
    this.tool.set(undefined);
    await this.actions.buildAt(tool.def, x, y, w, h);
  }

  async onCells(cells: readonly Cell[]): Promise<void> {
    const tool = this.tool();
    const item = this.toolItem();
    // Paths and ground stay selected, so the player can keep drawing.
    if (tool?.kind === 'line') await this.actions.buildPath(tool.def, cells);
    if (tool?.kind === 'paint' && item !== undefined)
      await this.actions.paint(tool.uid, item, cells);
  }

  async onCell(c: Cell): Promise<void> {
    const tool = this.tool();
    const item = this.toolItem();
    if (tool?.kind === 'furnish' && item !== undefined) {
      await this.actions.furnish(tool.uid, item, c.x, c.y);
    }
    if (tool?.kind === 'remove') this.actions.unfurnish(tool.uid, c.x, c.y);
  }

  onMoveItem(from: Cell, to: Cell): void {
    const tool = this.tool();
    if (tool?.kind === 'arrange') this.actions.moveItem(tool.uid, from, to);
  }

  dropRoutine(homeUid: string, kind: RoutineKind): void {
    this.game.dispatch({ type: 'dropRoutine', homeUid, kind });
  }

  demolish(uid: string): void {
    this.actions.demolish(uid);
    this.selected.set(undefined);
  }
}
