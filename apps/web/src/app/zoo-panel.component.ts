import { Component, computed, inject, input, signal } from '@angular/core';
import {
  capacityOf,
  cellsOf,
  landAllowance,
  landPrice,
  parcelGrid,
  zooRating,
  type AgentDef,
  type AgentInstance,
  type EntityKind,
  type ItemId,
  type StructureDef,
  type StructureInstance,
} from '@sprachzoo/core';
import { GameService } from './game.service';
import { LockInfoComponent } from './lock-info.component';
import { MapUi } from './map-ui.service';
import { baseName, formatCost, stars, targetName } from './presentation';
import { ZooActions } from './zoo-actions.service';
import { toolFor } from './zoo-view.component';

interface HomeView {
  readonly s: StructureInstance;
  readonly def: StructureDef;
  readonly occupants: readonly AgentInstance[];
  readonly capacity: number;
}

const STAT_ORDER = ['hunger', 'thirst', 'happiness', 'health', 'stress', 'energy'] as const;

export type ZooSection = 'build' | 'animals' | 'zoo';

/**
 * The menu panels about the zoo itself: Build (buildings, ground and natural
 * things for anywhere), Animals (animals, staff, food) and My zoo (rating,
 * land, everything built). Every action that names a thing in the zoo starts
 * a minigame about that word first.
 */
@Component({
  selector: 'app-zoo-panel',
  imports: [LockInfoComponent],
  template: `
    @let s = game.state();
    @if (s) {
      @switch (section()) {
        @case ('build') {
          <section>
            <h2>Build</h2>
            <p class="small muted">
              Pick something, then place it on the map. Enclosures are drawn as a fence: click the
              corners, then the first post again to close it.
            </p>
            @for (group of groups; track group.label) {
              <h3 class="group">{{ group.label }}</h3>
              <div class="cards">
                @for (def of group.defs; track def.id) {
                  @let unlocked = s.unlocked.structures.includes(def.id);
                  <button
                    type="button"
                    class="card"
                    [class.on]="activeDef() === def.id || isLockOpen('structure', def.id)"
                    [class.locked]="!unlocked"
                    [title]="
                      baseName(def.itemId) +
                      (unlocked ? (def.outline ? ' · draw the fence' : '') : ' · what it needs')
                    "
                    (click)="unlocked ? build(def) : toggleLock('structure', def.id)"
                  >
                    <span class="de">{{ name(def.itemId) }}</span>
                    <small>{{ unlocked ? costLabel(def) : lockHint('structure', def.id) }}</small>
                  </button>
                }
              </div>
              @if (lockIn(group.defs); as l) {
                <app-lock-info [kind]="l.kind" [id]="l.id" />
              }
            }
          </section>
          <section>
            <h2>Nature</h2>
            <p class="small muted">Ground and natural things go anywhere on your land.</p>
            <h3 class="group">Ground</h3>
            <div class="palette">
              @for (t of terrains; track t.id) {
                <button
                  type="button"
                  [class.on]="isTool('paint', t.id)"
                  [title]="t.en + ' · ' + t.cost + ' per cell'"
                  (click)="paint(t.id, t.color)"
                >
                  <span class="swatch" [style.background]="t.color"></span>
                  <span class="de">{{ t.name }}</span>
                </button>
              }
            </div>
            <h3 class="group">Trees, rocks, water</h3>
            <div class="palette">
              @for (f of natural; track f.id) {
                @let open = s.unlocked.furnishings.includes(f.id);
                <button
                  type="button"
                  [class.on]="isTool('furnish', f.id)"
                  [disabled]="!open"
                  [title]="open ? f.en + ' · ' + f.cost : f.en + ' · research it in the Academy'"
                  (click)="plant(f.id)"
                >
                  <span class="de">{{ f.name }}</span>
                  @if (!open) {
                    🔒
                  }
                </button>
              }
              <button
                type="button"
                [class.on]="ui.tool()?.kind === 'remove' && !ui.toolItem()"
                (click)="takeAway()"
              >
                take away
              </button>
            </div>
          </section>
        }
        @case ('animals') {
          <section>
            <h2>Animals &amp; staff</h2>
            <p class="small muted">
              Animals move into a closed enclosure with room. Click an enclosure on the map to see
              what its animals need.
            </p>
            <div class="cards">
              @for (def of game.theme.pack.agents; track def.id) {
                @if (def.role !== 'visitor') {
                  @let unlocked = s.unlocked.agents.includes(def.id);
                  <button
                    type="button"
                    class="card"
                    [class.on]="isLockOpen('agent', def.id)"
                    [class.locked]="!unlocked"
                    [title]="baseName(def.itemId) + (unlocked ? '' : ' · what it needs')"
                    (click)="unlocked ? addAgent(def) : toggleLock('agent', def.id)"
                  >
                    <span class="de">{{ name(def.itemId) }}</span>
                    <small>{{ unlocked ? cost(def.cost) : lockHint('agent', def.id) }}</small>
                  </button>
                }
              }
            </div>
            @if (lock(); as l) {
              @if (l.kind === 'agent') {
                <app-lock-info [kind]="l.kind" [id]="l.id" />
              }
            }
            @if (s.drafts.length > 0 && homes().length === 0) {
              <p class="small note">
                Your enclosure isn’t finished: close its fence before animals can move in.
              </p>
            }
            <p>
              <button type="button" (click)="buyFood()">Buy {{ foodName() }} (×100)</button>
            </p>
          </section>
        }
        @case ('zoo') {
          @if (rating(); as r) {
            <section class="rating">
              <h2>
                Zoo rating <span class="stars">{{ r.label }}</span>
                <small class="muted"
                  >{{ r.points }} points{{
                    r.next !== undefined ? ' · next star at ' + r.next : ''
                  }}</small
                >
              </h2>
              <p class="small muted">
                species {{ r.parts.species }} · habitats {{ r.parts.habitats }} · satisfaction
                {{ r.parts.satisfaction }} · places for visitors {{ r.parts.facilities }}. Rated
                every evening; a better best rating opens new buildings and lets you buy more land.
              </p>
            </section>
          }
          @if (land(); as l) {
            <section>
              <h2>Land</h2>
              <p class="small">
                {{ l.owned }} parcels. Next parcel: {{ l.price }}; your rating allows
                {{ l.left }} more. Click a parcel marked <span class="de">Zu verkaufen</span> on the
                map to buy it.
              </p>
            </section>
          }
          <section>
            <h2>Your zoo</h2>
            @if (homes().length === 0 && s.drafts.length === 0) {
              <p class="muted">Nothing built yet. Start with an enclosure (Build).</p>
            }
            @for (d of drafts(); track d.uid) {
              <div class="home" (click)="showDraft(d.uid, d.at)">
                <div class="home-head">
                  <span class="de">{{ d.name }}</span>
                  <small class="muted">unfinished fence · {{ d.posts }} posts</small>
                </div>
              </div>
            }
            @for (h of homes(); track h.s.uid) {
              <div class="home" [class.selected]="h.s.uid === ui.selectedUid()" (click)="show(h.s)">
                <div class="home-head">
                  <span class="de">{{ name(h.def.itemId) }}</span>
                  <small>
                    quality ×{{ h.s.quality }} · condition {{ round(h.s.condition) }}%
                    @if (h.capacity > 0) {
                      · {{ h.occupants.length }}/{{ h.capacity }}
                    }
                  </small>
                  <span class="spacer"></span>
                  @if (h.occupants.length === 0) {
                    <button type="button" class="link" (click)="demolish(h, $event)">
                      demolish
                    </button>
                  }
                </div>
                @for (a of h.occupants; track a.uid) {
                  <div class="agent">
                    <span class="de">{{ agentName(a) }}</span>
                    @for (stat of stats; track stat) {
                      <span class="stat" [title]="stat">
                        {{ stat.slice(0, 3) }}
                        <meter min="0" max="100" [value]="a.stats[stat] ?? 0"></meter>
                      </span>
                    }
                  </div>
                }
              </div>
            }
            @if (pathCount() > 0) {
              <p class="muted">Paths: {{ pathCount() }} tiles</p>
            }
            @if (s.decor.length > 0) {
              <p class="muted">Trees, rocks and ponds on the land: {{ s.decor.length }}</p>
            }
            @let staff = staffCount();
            @if (staff > 0) {
              <p class="muted">Staff: {{ staff }}</p>
            }
          </section>
        }
      }
    }
  `,
})
export class ZooPanelComponent {
  readonly game = inject(GameService);
  readonly ui = inject(MapUi);
  private readonly actions = inject(ZooActions);
  readonly section = input.required<ZooSection>();

  readonly stats = STAT_ORDER;

  readonly terrains = this.game.theme.pack.terrains.map((t) => ({
    id: t.id,
    color: t.color,
    name: this.name(t.itemId),
    en: baseName(this.game.theme, t.itemId),
    cost: formatCost(this.game.theme, t.cost),
  }));

  readonly natural = this.game.theme.pack.furnishings
    .filter((f) => f.natural)
    .map((f) => ({
      id: f.id,
      name: this.name(f.itemId),
      en: baseName(this.game.theme, f.itemId),
      cost: formatCost(this.game.theme, f.cost),
    }));

  readonly homes = computed((): HomeView[] => {
    const s = this.game.state();
    if (!s) return [];
    return s.structures.flatMap((inst) => {
      const def = this.game.theme.structure(inst.defId);
      if (!def || def.category === 'path') return [];
      return [
        {
          s: inst,
          def,
          occupants: s.agents.filter((a) => a.homeUid === inst.uid),
          capacity: capacityOf(this.game.theme, inst),
        },
      ];
    });
  });

  readonly drafts = computed(() =>
    (this.game.state()?.drafts ?? []).map((d) => {
      const def = this.game.theme.structure(d.defId);
      return {
        uid: d.uid,
        name: def ? this.name(def.itemId) : d.defId,
        posts: d.points.length,
        at: d.points[0] ?? { x: 0, y: 0 },
      };
    }),
  );

  readonly rating = computed(() => {
    const s = this.game.state();
    if (!s) return undefined;
    const r = zooRating(s, this.game.theme);
    return { ...r, label: stars(s.stars) };
  });

  readonly land = computed(() => {
    const s = this.game.state();
    if (!s || !parcelGrid(this.game.theme)) return undefined;
    const money = this.game.theme.pack.resources.find((r) => r.role === 'money')?.id ?? '';
    return {
      owned: s.land?.length ?? 0,
      price: formatCost(this.game.theme, { [money]: landPrice(s, this.game.theme) }),
      left: landAllowance(s, this.game.theme),
    };
  });

  readonly groups = groupStructures(this.game.theme.pack.structures);

  readonly pathCount = computed(
    () =>
      this.game
        .state()
        ?.structures.filter((x) => this.game.theme.structure(x.defId)?.category === 'path')
        .length ?? 0,
  );

  readonly activeDef = computed(() => {
    const t = this.ui.tool();
    return t && 'def' in t ? t.def.id : undefined;
  });

  readonly staffCount = computed(
    () =>
      this.game.state()?.agents.filter((a) => this.game.theme.agent(a.defId)?.role === 'staff')
        .length ?? 0,
  );

  readonly foodName = computed(() => {
    const food = this.game.theme.pack.resources.find((r) => r.role === 'food');
    return food ? this.name(food.itemId) : 'food';
  });

  /** The locked card whose needs are shown. */
  readonly lock = signal<{ kind: EntityKind; id: string } | undefined>(undefined);

  toggleLock(kind: EntityKind, id: string): void {
    this.lock.set(this.isLockOpen(kind, id) ? undefined : { kind, id });
  }

  isLockOpen(kind: EntityKind, id: string): boolean {
    const l = this.lock();
    return l?.kind === kind && l.id === id;
  }

  /** The open lock if it belongs to this group of structures. */
  lockIn(defs: readonly StructureDef[]): { kind: EntityKind; id: string } | undefined {
    const l = this.lock();
    return l?.kind === 'structure' && defs.some((d) => d.id === l.id) ? l : undefined;
  }

  /** Short note on a locked card: stars and/or words still missing. */
  lockHint(kind: EntityKind, id: string): string {
    this.game.learnerVersion();
    const rule = this.game.core.locksOf(kind, id)[0];
    if (!rule) return 'locked';
    const open = rule.conditions.filter((c) => !c.met).map((c) => c.condition);
    const parts = open.map((c) =>
      c.kind === 'rating'
        ? `${c.min}★`
        : c.kind === 'words'
          ? 'words'
          : c.kind === 'research'
            ? 'research'
            : c.kind === 'grammar'
              ? 'grammar'
              : 'more',
    );
    return `🔒 ${[...new Set(parts)].join(' + ') || 'soon'}`;
  }

  name(itemId: ItemId): string {
    return targetName(this.game.theme, itemId);
  }

  baseName(itemId: ItemId): string {
    return baseName(this.game.theme, itemId);
  }

  agentName(a: AgentInstance): string {
    const def = this.game.theme.agent(a.defId);
    return def ? this.name(def.itemId) : a.defId;
  }

  cost(c: Readonly<Record<string, number>>): string {
    return formatCost(this.game.theme, c);
  }

  costLabel(def: StructureDef): string {
    const c = this.cost(def.cost);
    if (def.category === 'path') return `${c} / tile`;
    if (def.outline) return `${c} / ${def.size.w * def.size.h} cells`;
    return c;
  }

  round(n: number): number {
    return Math.round(n);
  }

  isTool(kind: 'paint' | 'furnish', id: string): boolean {
    const t = this.ui.tool();
    return t?.kind === kind && t.uid === undefined && this.ui.toolItem() === id;
  }

  /** Picking a tool puts the panel away, so the map is free to work on. */
  private use(...args: Parameters<MapUi['setTool']>): void {
    this.ui.setTool(...args);
    this.ui.panel.set(undefined);
  }

  build(def: StructureDef): void {
    this.use(toolFor(def));
  }

  paint(terrain: string, color: string): void {
    this.use({ kind: 'paint', color }, terrain);
  }

  plant(furnishing: string): void {
    this.use({ kind: 'furnish', natural: true }, furnishing);
  }

  takeAway(): void {
    this.use({ kind: 'remove' });
  }

  addAgent(def: AgentDef): void {
    void this.actions.addAgent(def);
  }

  show(s: StructureInstance): void {
    this.ui.selectStructure(s.uid);
    const c = cellsOf(this.game.theme, s);
    const mid = c[Math.floor(c.length / 2)];
    if (mid) this.ui.showOnMap(mid);
  }

  showDraft(uid: string, at: { x: number; y: number }): void {
    this.ui.selected.set({ kind: 'draft', uid });
    this.ui.showOnMap(at);
  }

  demolish(h: HomeView, e: Event): void {
    e.stopPropagation();
    this.actions.demolish(h.s.uid);
  }

  buyFood(): void {
    this.actions.buyFood();
  }
}

const GROUPS: readonly { label: string; categories: readonly string[] }[] = [
  { label: 'Enclosures', categories: ['habitat'] },
  { label: 'Paths', categories: ['path'] },
  { label: 'Food and shops', categories: ['feeding', 'shop'] },
  { label: 'Attractions', categories: ['attraction'] },
  { label: 'For visitors', categories: ['amenity'] },
];

/** The build menu by kind of building; categories not listed go last. */
function groupStructures(defs: readonly StructureDef[]): { label: string; defs: StructureDef[] }[] {
  const known = new Set(GROUPS.flatMap((g) => g.categories));
  const groups = GROUPS.map((g) => ({
    label: g.label,
    defs: defs.filter((d) => g.categories.includes(d.category)),
  }));
  groups.push({ label: 'Other', defs: defs.filter((d) => !known.has(d.category)) });
  return groups.filter((g) => g.defs.length > 0);
}
