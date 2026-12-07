import { Component, computed, inject, input, output } from '@angular/core';
import {
  capacityOf,
  zooRating,
  type AgentDef,
  type AgentInstance,
  type ItemId,
  type StructureDef,
  type StructureInstance,
} from '@sprachzoo/core';
import { GameService } from './game.service';
import { baseName, formatCost, stars, targetName } from './presentation';
import type { Tool } from './world/world-scene';
import { ZooActions } from './zoo-actions.service';

interface HomeView {
  readonly s: StructureInstance;
  readonly def: StructureDef;
  readonly occupants: readonly AgentInstance[];
  readonly capacity: number;
}

const STAT_ORDER = ['hunger', 'thirst', 'happiness', 'health', 'stress', 'energy'] as const;

/**
 * Build menu, animal shop and a list of everything in the zoo. Every action
 * that names a thing in the zoo starts a minigame about that word first.
 */
@Component({
  selector: 'app-zoo-panel',
  template: `
    @let s = game.state();
    @if (s) {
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
            {{ r.parts.satisfaction }} · places for visitors {{ r.parts.facilities }}. Rated every
            evening; each new best star opens more land (right of the white line) and new buildings.
          </p>
        </section>
      }
      <section>
        <h2>Build</h2>
        @if (hint(); as h) {
          <p class="hint-line">
            {{ h.before }} <span class="de">{{ h.name }}</span> {{ h.after }}
            <button type="button" class="link" (click)="cancelPlacing.emit()">
              {{ h.sticky ? 'done' : 'cancel' }}
            </button>
          </p>
        }
        @for (group of groups; track group.label) {
          <h3 class="group">{{ group.label }}</h3>
          <div class="cards">
            @for (def of group.defs; track def.id) {
              @let unlocked = s.unlocked.structures.includes(def.id);
              <button
                type="button"
                class="card"
                [class.on]="activeDef() === def.id"
                [disabled]="!unlocked"
                [title]="baseName(def.itemId) + (def.resizable ? ' · drag to size' : '')"
                (click)="build(def)"
              >
                <span class="de">{{ name(def.itemId) }}</span>
                <small>{{
                  unlocked ? cost(def.cost) + (def.category === 'path' ? ' / tile' : '') : 'locked'
                }}</small>
              </button>
            }
          </div>
        }
      </section>

      <section>
        <h2>Animals &amp; staff</h2>
        <div class="cards">
          @for (def of game.theme.pack.agents; track def.id) {
            @if (def.role !== 'visitor') {
              @let unlocked = s.unlocked.agents.includes(def.id);
              <button
                type="button"
                class="card"
                [disabled]="!unlocked"
                [title]="baseName(def.itemId)"
                (click)="addAgent(def)"
              >
                <span class="de">{{ name(def.itemId) }}</span>
                <small>{{ unlocked ? cost(def.cost) : 'locked' }}</small>
              </button>
            }
          }
        </div>
        <p>
          <button type="button" (click)="buyFood()">Buy {{ foodName() }} (×100)</button>
        </p>
      </section>

      <section>
        <h2>Your zoo</h2>
        @if (homes().length === 0) {
          <p class="muted">Nothing built yet. Start with an enclosure.</p>
        }
        @for (h of homes(); track h.s.uid) {
          <div
            class="home"
            [class.selected]="h.s.uid === selected()"
            (click)="selectHome.emit(h.s.uid)"
          >
            <div class="home-head">
              <span class="de">{{ name(h.def.itemId) }}</span>
              <small>
                quality ×{{ h.s.quality }} · condition {{ round(h.s.condition) }}%
                @if (h.capacity > 0) {
                  · {{ h.occupants.length }}/{{ h.capacity }}
                }
              </small>
              <span class="spacer"></span>
              @if (h.occupants.length > 0) {
                @if (h.s.uid !== selected()) {
                  <button type="button" (click)="selectHome.emit(h.s.uid)">Orders…</button>
                }
              } @else {
                <button type="button" class="link" (click)="demolish(h)">demolish</button>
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
        @let staff = staffCount();
        @if (staff > 0) {
          <p class="muted">Staff: {{ staff }}</p>
        }
      </section>
    }
  `,
})
export class ZooPanelComponent {
  readonly game = inject(GameService);
  private readonly actions = inject(ZooActions);
  /** The map tool in use (building placement or enclosure design). */
  readonly tool = input<Tool | undefined>(undefined);
  readonly selected = input<string | undefined>(undefined);
  readonly selectHome = output<string>();
  /** With a map, building asks the map for a position instead of picking the first free spot. */
  readonly mapPlacement = input(false);
  readonly placeRequest = output<StructureDef>();
  readonly cancelPlacing = output();

  readonly stats = STAT_ORDER;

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

  readonly rating = computed(() => {
    const s = this.game.state();
    if (!s) return undefined;
    const r = zooRating(s, this.game.theme);
    return { ...r, label: stars(s.stars) };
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
    const t = this.tool();
    return t && 'def' in t ? t.def.id : undefined;
  });

  /** What to do on the map with the current tool. */
  readonly hint = computed(() => {
    const t = this.tool();
    if (!t || !('def' in t)) return undefined;
    const name = this.name(t.def.itemId);
    if (t.kind === 'line')
      return { before: 'Drag across the map to lay', name, after: 'tiles.', sticky: true };
    if (t.kind === 'area') {
      const r = t.def.resizable;
      const range = r
        ? `(${r.min.w}×${r.min.h} to ${r.max.w}×${r.max.h}; cost grows with size)`
        : '';
      return { before: 'Drag a rectangle on the map for', name, after: range, sticky: false };
    }
    return { before: 'Click a free spot on the map for', name, after: '', sticky: false };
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

  round(n: number): number {
    return Math.round(n);
  }

  build(def: StructureDef): void {
    if (this.mapPlacement()) this.placeRequest.emit(def);
    else void this.actions.build(def);
  }

  addAgent(def: AgentDef): void {
    void this.actions.addAgent(def);
  }

  demolish(h: HomeView): void {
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
