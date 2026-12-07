import { Component, computed, inject, input, output } from '@angular/core';
import {
  type AgentDef,
  type AgentInstance,
  type ItemId,
  type StructureDef,
  type StructureInstance,
} from '@sprachzoo/core';
import { GameService } from './game.service';
import { baseName, formatCost, targetName } from './presentation';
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
      <section>
        <h2>Build</h2>
        <div class="cards">
          @for (def of game.theme.pack.structures; track def.id) {
            @let unlocked = s.unlocked.structures.includes(def.id);
            <button
              type="button"
              class="card"
              [disabled]="!unlocked"
              [title]="baseName(def.itemId)"
              (click)="build(def)"
            >
              <span class="de">{{ name(def.itemId) }}</span>
              <small>{{ unlocked ? cost(def.cost) : 'locked' }}</small>
            </button>
          }
        </div>
        @if (placing(); as p) {
          <p class="hint-line">
            Click a free tile on the map to place <span class="de">{{ name(p.itemId) }}</span>
            <button type="button" class="link" (click)="cancelPlacing.emit()">cancel</button>
          </p>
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
  /** Structure being placed on the map (M5); null when placing is not available. */
  readonly placing = input<StructureDef | undefined>(undefined);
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
      if (!def) return [];
      return [
        {
          s: inst,
          def,
          occupants: s.agents.filter((a) => a.homeUid === inst.uid),
          capacity: def.capacity ?? 0,
        },
      ];
    });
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
