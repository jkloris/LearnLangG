import { Component, computed, inject, signal } from '@angular/core';
import {
  ageOf,
  areaOf,
  capacityOf,
  costForCells,
  groundShares,
  habitatScore,
  landAllowance,
  landPrice,
  levelFactor,
  lifeStage,
  needsPath,
  outlineCells,
  parcelStatus,
  PRICE_LEVELS,
  reachable,
  ROUTINE_KINDS,
  saleValue,
  sizeOf,
  upgradeCost,
  type Cell,
  type ItemId,
  type LifeStage,
  type PriceLevel,
  type RoutineKind,
  type StructureDef,
  type StructureInstance,
} from '@sprachzoo/core';
import { CommandsComponent } from './commands.component';
import { GameService } from './game.service';
import { MapUi, type Selection } from './map-ui.service';
import { baseName, formatCost, ROUTINE_DONE, targetName } from './presentation';
import type { Tool } from './world/world-scene';
import { WorldComponent } from './world/world.component';
import { ZooActions } from './zoo-actions.service';

const STATS = ['hunger', 'thirst', 'happiness', 'health', 'stress', 'energy'] as const;

/** How a building is placed on the map. */
export function toolFor(def: StructureDef): Tool {
  if (def.category === 'path') return { kind: 'line', def };
  if (def.outline) return { kind: 'outline', def };
  return def.resizable ? { kind: 'area', def } : { kind: 'place', def };
}

/**
 * The map filling the window, with an inspector for what is selected (a
 * structure, an unfinished fence or a parcel of land) and a hint bar for the
 * tool in use.
 */
@Component({
  selector: 'app-zoo-view',
  imports: [CommandsComponent, WorldComponent],
  template: `
    @defer {
      <app-world
        [tool]="ui.tool()"
        [selected]="ui.selected()"
        [focus]="ui.focus()"
        (select)="onSelect($event)"
        (place)="onPlace($event.x, $event.y, $event.w, $event.h)"
        (cells)="onCells($event)"
        (cell)="onCell($event)"
        (moveItem)="onMoveItem($event.from, $event.to)"
        (cancel)="stopTool()"
        (posts)="ui.posts.set($event)"
        (closeOutline)="closeOutline($event)"
      />
    } @placeholder {
      <p class="muted loading">Loading map…</p>
    }

    @if (hint(); as h) {
      <div class="tool-hint" role="status">
        <span>
          {{ h.before }}
          @if (h.name) {
            <span class="de">{{ h.name }}</span>
          }
          {{ h.after }}
        </span>
        @if (h.stats) {
          <small class="muted">{{ h.stats }}</small>
        }
        @if (h.undo) {
          <button type="button" (click)="undoPost()">↶ last post</button>
        }
        @if (h.save) {
          <button type="button" (click)="saveDraft()" title="Keep the fence posts and finish later">
            save unfinished
          </button>
        }
        <button type="button" class="link" (click)="stopTool()">
          {{ h.sticky ? 'done' : 'cancel' }}
        </button>
      </div>
    }

    @if (parcel(); as p) {
      <div class="inspector" [class.minimized]="ui.minimized()">
        <button type="button" class="link close" (click)="close()">×</button>
        <h3>
          Land <small class="muted">parcel {{ p.x + 1 }}–{{ p.y + 1 }}</small>
        </h3>
        @switch (p.status) {
          @case ('forSale') {
            <p><span class="de">Zu verkaufen</span> — for sale for {{ p.price }}.</p>
            <p class="small muted">
              Your rating allows {{ p.left }} more {{ p.left === 1 ? 'parcel' : 'parcels' }}.
            </p>
            <button type="button" class="primary" (click)="buyLand(p.x, p.y)">
              Buy for {{ p.price }}
            </button>
          }
          @case ('needStars') {
            <p>Next to your zoo, but your rating allows no more land yet.</p>
            <p class="small muted">Each star of your best rating lets you buy more parcels.</p>
          }
          @case ('far') {
            <p>Too far away: buy the land in between first.</p>
          }
        }
      </div>
    }

    @if (draft(); as d) {
      <div class="inspector" [class.minimized]="ui.minimized()">
        <button type="button" class="link close" (click)="close()">×</button>
        <h3>
          <span class="de">{{ d.name }}</span> <small class="muted">unfinished fence</small>
        </h3>
        <p class="small">
          {{ d.posts }} posts. Close the fence (click the first post again) to build it — only a
          closed enclosure can take animals.
        </p>
        <div class="toolbar">
          <button type="button" class="primary" (click)="continueDraft(d.uid)">
            ✎ continue the fence
          </button>
          <button type="button" class="link" (click)="dropDraft(d.uid)">remove</button>
        </div>
      </div>
    }

    @if (inspected(); as i) {
      <div class="inspector" [class.minimized]="ui.minimized()">
        <button type="button" class="link close" (click)="close()">×</button>
        <h3>
          <span class="de">{{ i.name }}</span> <small class="muted">{{ i.en }}</small>
        </h3>
        <p class="muted">
          {{ i.cells }} cells · level {{ i.level }} · quality ×{{ i.s.quality }} · condition
          {{ round(i.s.condition) }}%
          @if (i.capacity > 0) {
            · {{ i.occupants.length }}/{{ i.capacity }} animals
          }
        </p>
        @if (i.s.site; as left) {
          <div class="site">
            <p>
              🚧 <strong>Construction site.</strong> The workers need {{ left }} more
              {{ left === 1 ? 'order' : 'orders' }} in German before it works{{
                i.capacity > 0 ? ' and animals can move in' : ''
              }}. Each order takes some of your keepers' time for the day.
            </p>
            <button type="button" class="primary" (click)="ui.panel.set('commands')">
              📋 Give the order
            </button>
          </div>
        }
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
                [title]="'Another zoo pays ' + a.price + '. Young and healthy animals fetch more.'"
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
                [class.on]="ui.tool()?.kind === 'arrange'"
                title="Drag a thing to another cell (free)"
                (click)="useArrange(i.s.uid)"
              >
                ↔ rearrange
              </button>
              <button
                type="button"
                [class.on]="ui.tool()?.kind === 'remove'"
                (click)="useRemove(i.s.uid)"
              >
                take out
              </button>
            </div>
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
          @if (i.activity; as act) {
            <button
              type="button"
              class="primary"
              [title]="'Serve visitors: ' + act.pack.name.base"
              (click)="game.openCounter(act.pack.id)"
            >
              <span class="de">{{ act.pack.name.target }}</span>
            </button>
          }
          @if (i.breeding) {
            <button
              type="button"
              class="primary"
              title="Breeding: pair birds, keep the stud book, answer letters"
              (click)="game.openBreeding(i.s.uid)"
            >
              <span class="de">Zucht</span>
            </button>
          }
          @if (i.cardTable) {
            <button
              type="button"
              class="primary"
              title="Card game: play your words for Jetons"
              (click)="game.openCafe()"
            >
              <span class="de">Kartenspiel</span>
            </button>
          }
          @if (i.souvenirs) {
            <button
              type="button"
              class="primary"
              title="Spend Jetons: packs, helpers, boosts"
              (click)="game.openShop()"
            >
              <span class="de">Souvenirs</span>
            </button>
          }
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
            [class.on]="ui.tool()?.kind === 'move'"
            [title]="'Pick a new place: click where the top-left corner goes (' + i.moveCost + ')'"
            (click)="useMove(i.s)"
          >
            ✥ move
          </button>
          @if (i.reshapable; as def) {
            <button
              type="button"
              [class.on]="ui.tool()?.kind === 'outline'"
              title="Draw a new fence. Growing costs the extra cells; ground and furnishings stay where they are."
              (click)="useReshape(i.s, def)"
            >
              ✎ reshape
            </button>
          }
          @if (i.resizable; as def) {
            <button
              type="button"
              [class.on]="ui.tool()?.kind === 'resize'"
              title="Drag out the new size. Growing costs the extra area; animals' things stay where they are."
              (click)="useResize(i.s.uid, def)"
            >
              ⤢ resize
            </button>
          }
          @if (i.occupants.length === 0 || (i.mixed && i.occupants.length < i.capacity)) {
            @for (a of i.canHouse; track a.id) {
              <button type="button" (click)="actions.addAgent(a, i.s.uid)">
                + <span class="de">{{ a.name }}</span>
              </button>
            }
          }
          @if (i.occupants.length === 0) {
            <button type="button" class="link" (click)="demolish(i.s.uid)">demolish</button>
          }
          @if (
            !i.mixed && i.occupants.length > 0 && i.occupants.length < i.capacity && i.more;
            as more
          ) {
            <button type="button" (click)="actions.addAgent(more, i.s.uid)">
              + <span class="de">{{ more.name }}</span>
            </button>
          }
        </div>
      </div>
    }
  `,
})
export class ZooViewComponent {
  readonly game = inject(GameService);
  readonly actions = inject(ZooActions);
  readonly ui = inject(MapUi);
  readonly editing = signal(false);
  readonly showEn = signal(false);
  readonly stats = STATS;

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
    const t = this.ui.tool();
    const k = t?.kind;
    return (
      (k === 'paint' || k === 'furnish' || k === 'remove' || k === 'arrange') &&
      t !== undefined &&
      'uid' in t &&
      t.uid !== undefined
    );
  });

  /** The parcel of land selected, with what can be done about it. */
  readonly parcel = computed(() => {
    const sel = this.ui.selected();
    const state = this.game.state();
    if (sel?.kind !== 'parcel' || !state) return undefined;
    return {
      x: sel.x,
      y: sel.y,
      status: parcelStatus(state, this.game.theme, sel.x, sel.y),
      price: formatCost(this.game.theme, this.money(landPrice(state, this.game.theme))),
      left: landAllowance(state, this.game.theme),
    };
  });

  readonly draft = computed(() => {
    const sel = this.ui.selected();
    const d =
      sel?.kind === 'draft' ? this.game.state()?.drafts.find((x) => x.uid === sel.uid) : undefined;
    const def = d ? this.game.theme.structure(d.defId) : undefined;
    if (!d || !def) return undefined;
    return { uid: d.uid, name: this.name(def.itemId), posts: d.points.length };
  });

  readonly inspected = computed(() => {
    const state = this.game.state();
    const uid = this.ui.selectedUid();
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
    // Every species living here (a shared house has several).
    const speciesNeeds = [
      ...new Set(state.agents.filter((a) => a.homeUid === s.uid).map((a) => a.defId)),
    ].flatMap((id) => theme.agent(id)?.needs ?? []);
    const needs = speciesNeeds[0];
    const fit = habitatScore(state, theme, s);
    const pct = (x: number): number => Math.round(x * 100);
    const round1 = (x: number): number => Math.round(x * 10) / 10;
    const terrainName = (id: string): string => {
      const t = theme.terrain(id);
      return t ? this.name(t.itemId) : id;
    };
    const itemName = (id: string): string => {
      const f = theme.furnishing(id);
      return f ? this.name(f.itemId) : id;
    };
    const cells = areaOf(theme, s);
    return {
      needs:
        needs && fit
          ? {
              text: speciesNeeds.map((n) => n.text[theme.targetLang] ?? '').join(' '),
              en: speciesNeeds.map((n) => n.text[theme.baseLang] ?? '').join(' '),
              score: pct(fit.score),
              space: pct(fit.space),
              ground: pct(fit.ground),
              items: pct(fit.furnishings),
              missing: [
                ...(fit.space < 1
                  ? [
                      {
                        label: 'Platz',
                        detail: `${fit.spacePerAnimal.have.toFixed(1)} of ${round1(fit.spacePerAnimal.want)} cells per animal`,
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
      cells,
      // A finished host structure opens its counter activity.
      activity: s.site === undefined ? this.game.core.activityFor(s.defId) : undefined,
      // A home of a species bred for colours opens its breeding page.
      breeding: state.agents.some(
        (a) => a.homeUid === s.uid && this.game.core.breeding(a.defId) !== undefined,
      ),
      // The card game's café and the shop that sells its prizes.
      cardTable:
        s.site === undefined && (this.game.core.cardGame()?.hosts.includes(s.defId) ?? false),
      souvenirs:
        s.site === undefined && (this.game.core.cardGame()?.shops.includes(s.defId) ?? false),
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
      resizable: def.resizable && !s.outline ? def : undefined,
      reshapable: def.outline && s.outline ? def : undefined,
      moveCost: formatCost(
        theme,
        Object.fromEntries(
          Object.entries(costForCells(def, cells)).map(([id, n]) => [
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
      // A shared house takes any of its species; an enclosure more of the same.
      mixed: def.mixed === true,
      more: canHouse.find((a) => a.id === resident?.defId),
    };
  });

  /** On a touch screen the hints say "tap", and there is no right click. */
  private readonly touch = matchMedia('(pointer: coarse)').matches;

  /** What the tool in use does, worded for mouse or touch. */
  readonly hint = computed(() => {
    const h = this.mouseHint();
    if (!h || !this.touch) return h;
    const tap = (s: string): string => s.replace(/\bClick\b/u, 'Tap').replace(/\bclick/u, 'tap');
    return {
      ...h,
      before: tap(h.before),
      after: h.after.includes('right click') ? '' : h.after,
    };
  });

  /** What the tool in use does, for the bar at the bottom of the map. */
  private readonly mouseHint = computed(() => {
    const t = this.ui.tool();
    if (!t) return undefined;
    const theme = this.game.theme;
    const item = this.ui.toolItem();
    const base = { name: '', after: '', sticky: false, undo: false, save: false, stats: '' };
    switch (t.kind) {
      case 'place':
        return {
          ...base,
          before: 'Click a free spot on the map for',
          name: this.name(t.def.itemId),
        };
      case 'area': {
        const r = t.def.resizable;
        return {
          ...base,
          before: 'Drag a rectangle on the map for',
          name: this.name(t.def.itemId),
          after: r ? `(${r.min.w}×${r.min.h} to ${r.max.w}×${r.max.h}; cost grows with size)` : '',
        };
      }
      case 'line':
        return {
          ...base,
          before: 'Drag across the map to lay',
          name: this.name(t.def.itemId),
          after: 'tiles.',
          sticky: true,
        };
      case 'outline': {
        const posts = this.ui.posts();
        const limits = t.def.outline;
        const cells = posts.length >= 3 ? outlineCells(posts).inside.length : 0;
        const price = (n: number): string => {
          if (!t.reshape) return formatCost(theme, costForCells(t.def, n));
          const now = costForCells(t.def, t.reshape.cells);
          const extra = Object.fromEntries(
            Object.entries(costForCells(t.def, n)).map(([id, v]) => [
              id,
              Math.max(0, v - (now[id] ?? 0)),
            ]),
          );
          return n <= t.reshape.cells ? 'free' : `+${formatCost(theme, extra)}`;
        };
        const stats =
          posts.length === 0
            ? t.reshape
              ? `now ${t.reshape.cells} cells`
              : ''
            : `${posts.length} posts` +
              (cells > 0 ? ` · ${cells} cells · ${price(cells)}` : '') +
              (limits && cells > 0 && (cells < limits.minCells || cells > limits.maxCells)
                ? ` (needs ${limits.minCells}–${limits.maxCells} cells)`
                : '');
        return {
          ...base,
          before:
            posts.length === 0
              ? t.reshape
                ? 'Click the corners of the new fence for'
                : 'Click the corners of the fence for'
              : posts.length < 3
                ? 'Keep clicking corners for'
                : 'Click the first post (gold ring) to close the fence of',
          name: this.name(t.def.itemId),
          after:
            posts.length < 3
              ? '— right click takes a post back.'
              : t.reshape
                ? '(things outside the new fence are removed)'
                : '',
          undo: posts.length > 0,
          save: posts.length >= 2 && !t.reshape,
          stats,
        };
      }
      case 'paint': {
        const terrain = item ? theme.terrain(item) : undefined;
        return {
          ...base,
          before: t.uid ? 'Drag over the enclosure to lay' : 'Drag over your land to lay',
          name: terrain ? this.name(terrain.itemId) : '',
          after: terrain ? `(${formatCost(theme, terrain.cost)} per cell)` : '',
          sticky: true,
        };
      }
      case 'furnish': {
        const f = item ? theme.furnishing(item) : undefined;
        return {
          ...base,
          before: t.uid ? 'Click a free cell of the enclosure for' : 'Click a free cell for',
          name: f ? this.name(f.itemId) : '',
          after: f ? `(${formatCost(theme, f.cost)})` : '',
          sticky: true,
        };
      }
      case 'remove':
        return { ...base, before: 'Click a thing to take it away.', sticky: true };
      case 'arrange':
        return {
          ...base,
          before: 'Drag a thing to a free cell of the enclosure.',
          sticky: true,
        };
      case 'move':
        return { ...base, before: 'Click where the top-left corner should go.' };
      case 'resize':
        return { ...base, before: 'Drag out the new size on the map.' };
    }
  });

  name(itemId: ItemId): string {
    return targetName(this.game.theme, itemId);
  }

  private money(n: number): Record<string, number> {
    const id = this.game.theme.pack.resources.find((r) => r.role === 'money')?.id;
    return id ? { [id]: n } : {};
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
    s: StructureInstance,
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
    const t = this.ui.tool();
    return t?.kind === kind && t.uid !== undefined && this.ui.toolItem() === id;
  }

  onSelect(sel: Selection | null): void {
    this.ui.selected.set(sel ?? undefined);
  }

  close(): void {
    this.ui.selected.set(undefined);
    if (this.editTool()) this.stopTool();
  }

  onToggleEditor(e: Event): void {
    const open = (e.target as HTMLDetailsElement).open;
    this.editing.set(open);
    if (!open && this.editTool()) this.stopTool();
  }

  usePaint(uid: string, terrain: string, color: string): void {
    this.ui.setTool({ kind: 'paint', uid, color }, terrain);
  }

  useFurnish(uid: string, furnishing: string): void {
    this.ui.setTool({ kind: 'furnish', uid }, furnishing);
  }

  useArrange(uid: string): void {
    this.ui.setTool({ kind: 'arrange', uid });
  }

  useMove(s: StructureInstance): void {
    const { w, h } = sizeOf(this.game.theme, s);
    this.ui.setTool({
      kind: 'move',
      uid: s.uid,
      w,
      h,
      ...(s.outline ? { outline: s.outline } : {}),
    });
  }

  /** Draw a new fence for a drawn enclosure (it stays as it is until the new one is closed). */
  useReshape(s: StructureInstance, def: StructureDef): void {
    this.ui.setTool({
      kind: 'outline',
      def,
      reshape: { uid: s.uid, cells: areaOf(this.game.theme, s) },
      points: [],
    });
  }

  useResize(uid: string, def: StructureDef): void {
    this.ui.setTool({ kind: 'resize', uid, def });
  }

  useRemove(uid: string): void {
    this.ui.setTool({ kind: 'remove', uid });
  }

  stopTool(): void {
    this.ui.stopTool();
  }

  undoPost(): void {
    const t = this.ui.tool();
    if (t?.kind !== 'outline') return;
    // A fresh tool object with one post fewer: the map takes its posts from the tool.
    this.ui.setTool({ ...t, points: this.ui.posts().slice(0, -1) });
  }

  saveDraft(): void {
    const t = this.ui.tool();
    if (t?.kind !== 'outline') return;
    if (this.actions.saveDraft(t.def, this.ui.posts(), t.draftUid)) this.stopTool();
  }

  continueDraft(uid: string): void {
    const d = this.game.state()?.drafts.find((x) => x.uid === uid);
    const def = d ? this.game.theme.structure(d.defId) : undefined;
    if (!d || !def) return;
    this.ui.selected.set(undefined);
    this.ui.setTool({ kind: 'outline', def, draftUid: d.uid, points: d.points });
  }

  dropDraft(uid: string): void {
    this.game.dispatch({ type: 'dropDraft', uid });
    this.ui.selected.set(undefined);
  }

  buyLand(x: number, y: number): void {
    if (this.game.dispatch({ type: 'buyLand', x, y }).ok) this.ui.selected.set(undefined);
  }

  async closeOutline(points: readonly Cell[]): Promise<void> {
    const t = this.ui.tool();
    if (t?.kind !== 'outline') return;
    if (t.reshape) {
      const uid = t.reshape.uid;
      if (this.actions.reshape(uid, points)) {
        this.ui.stopTool();
        this.ui.selectStructure(uid);
      }
      return;
    }
    const uid = await this.actions.buildOutline(t.def, points, t.draftUid);
    if (uid !== undefined) {
      this.ui.stopTool();
      this.ui.selectStructure(uid);
    }
  }

  async onPlace(x: number, y: number, w?: number, h?: number): Promise<void> {
    const tool = this.ui.tool();
    if (tool?.kind === 'move' || tool?.kind === 'resize') {
      this.ui.stopTool();
      if (tool.kind === 'move') this.actions.move(tool.uid, x, y);
      else this.actions.move(tool.uid, x, y, w, h);
      return;
    }
    if (tool?.kind !== 'place' && tool?.kind !== 'area') return;
    this.ui.stopTool();
    await this.actions.buildAt(tool.def, x, y, w, h);
  }

  async onCells(cells: readonly Cell[]): Promise<void> {
    const tool = this.ui.tool();
    const item = this.ui.toolItem();
    // Paths and ground stay selected, so the player can keep drawing.
    if (tool?.kind === 'line') await this.actions.buildPath(tool.def, cells);
    if (tool?.kind === 'paint' && item !== undefined)
      await this.actions.paint(tool.uid, item, cells);
  }

  async onCell(c: Cell): Promise<void> {
    const tool = this.ui.tool();
    const item = this.ui.toolItem();
    if (tool?.kind === 'furnish' && item !== undefined) {
      await this.actions.furnish(tool.uid, item, c.x, c.y);
    }
    if (tool?.kind === 'remove') this.actions.unfurnish(tool.uid, c.x, c.y);
  }

  onMoveItem(from: Cell, to: Cell): void {
    const tool = this.ui.tool();
    if (tool?.kind === 'arrange') this.actions.moveItem(tool.uid, from, to);
  }

  dropRoutine(homeUid: string, kind: RoutineKind): void {
    this.game.dispatch({ type: 'dropRoutine', homeUid, kind });
  }

  demolish(uid: string): void {
    this.actions.demolish(uid);
    this.ui.selected.set(undefined);
  }
}
