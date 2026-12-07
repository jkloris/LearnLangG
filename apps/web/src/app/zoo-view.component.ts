import { Component, computed, inject, signal } from '@angular/core';
import { ROUTINE_KINDS, type ItemId, type RoutineKind, type StructureDef } from '@sprachzoo/core';
import { CommandsComponent } from './commands.component';
import { GameService } from './game.service';
import { baseName, ROUTINE_DONE, targetName } from './presentation';
import { WorldComponent } from './world/world.component';
import { ZooActions } from './zoo-actions.service';
import { ZooPanelComponent } from './zoo-panel.component';

const STATS = ['hunger', 'thirst', 'happiness', 'health', 'stress', 'energy'] as const;

/** The Zoo tab: Phaser map with an inspector overlay, and the build/animal panel. */
@Component({
  selector: 'app-zoo-view',
  imports: [CommandsComponent, WorldComponent, ZooPanelComponent],
  template: `
    <div class="map-wrap">
      @defer {
        <app-world
          [placing]="placing()"
          [selected]="selected()"
          (select)="onSelect($event)"
          (place)="onPlace($event.x, $event.y)"
        />
      } @placeholder {
        <p class="muted">Loading map…</p>
      }
      @if (inspected(); as i) {
        <div class="inspector">
          <button type="button" class="link close" (click)="selected.set(undefined)">×</button>
          <h3>
            <span class="de">{{ i.name }}</span> <small class="muted">{{ i.en }}</small>
          </h3>
          <p class="muted">
            quality ×{{ i.s.quality }} · condition {{ round(i.s.condition) }}%
            @if (i.capacity > 0) {
              · {{ i.occupants.length }}/{{ i.capacity }}
            }
          </p>
          @for (a of i.occupants; track a.uid) {
            <div class="occupant">
              <span class="de">{{ a.name }}</span>
              @for (stat of stats; track stat) {
                <div class="stat-row">
                  <span>{{ stat }}</span>
                  <meter min="0" max="100" [value]="a.stats[stat] ?? 0"></meter>
                </div>
              }
            </div>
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
          <div class="toolbar">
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
        </div>
      }
    </div>
    <app-zoo-panel
      [mapPlacement]="true"
      [placing]="placing()"
      [selected]="selected()"
      (placeRequest)="placing.set($event)"
      (cancelPlacing)="placing.set(undefined)"
      (selectHome)="selected.set($event)"
    />
  `,
})
export class ZooViewComponent {
  readonly game = inject(GameService);
  readonly actions = inject(ZooActions);
  readonly placing = signal<StructureDef | undefined>(undefined);
  readonly selected = signal<string | undefined>(undefined);
  readonly stats = STATS;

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
        return { uid: a.uid, stats: a.stats, name: adef ? this.name(adef.itemId) : a.defId };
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
    return {
      routines,
      s,
      name: this.name(def.itemId),
      en: baseName(theme, def.itemId),
      capacity: def.capacity ?? 0,
      occupants,
      canHouse,
      more: canHouse.find((a) => a.id === resident?.defId),
    };
  });

  name(itemId: ItemId): string {
    return targetName(this.game.theme, itemId);
  }

  round(n: number): number {
    return Math.round(n);
  }

  onSelect(uid: string | null): void {
    this.selected.set(uid ?? undefined);
  }

  async onPlace(x: number, y: number): Promise<void> {
    const def = this.placing();
    if (!def) return;
    this.placing.set(undefined);
    await this.actions.buildAt(def, x, y);
  }

  get routineAfter(): number {
    return this.game.core.balance.routineAfter;
  }

  dropRoutine(homeUid: string, kind: RoutineKind): void {
    this.game.dispatch({ type: 'dropRoutine', homeUid, kind });
  }

  demolish(uid: string): void {
    this.actions.demolish(uid);
    this.selected.set(undefined);
  }
}
