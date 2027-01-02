import { Component, computed, inject, input } from '@angular/core';
import {
  analysisOf,
  cityIdOf,
  connections,
  coverOf,
  featuresAt,
  groupsAt,
  hasOpenLand,
  isWalled,
  KITS,
  liftBlock,
  neighbour,
  plotsAt,
  powerOf,
  sighted,
  soldiers,
  towerBonus,
  wearStep,
  working,
  type Analysis,
  type CastleState,
  type Enemy,
  type Group,
  type LiftBlock,
} from '@sprachzoo/core';
import { CastleService } from './castle.service';
import {
  amounts,
  buildingName,
  cityName,
  goodName,
  KIT_NAMES,
  roleHint,
  roleName,
  unitEnglish,
  unitName,
  wallText,
  word,
} from './castle-text';
import { CastleInfoComponent } from './castle-guide.component';
import { CastleUi } from './castle-ui';

const LIFT: Readonly<Record<LiftBlock, string>> = {
  keep: 'the keep stays where it is',
  buildings: 'something is built on it',
  soldiers: 'soldiers stand on it',
  closedCity: 'it is part of a closed city',
  split: 'the map would fall apart',
  missing: 'there is no tile',
};

const WEAR: Readonly<Record<string, readonly [string, string, string, string]>> = {
  plough: ['freshly ploughed', 'ploughed a while ago', 'needs ploughing soon', 'needs ploughing'],
  regrow: ['full of trees', 'partly cut', 'almost cut down', 'cut down'],
  finite: ['untouched', 'partly dug', 'almost empty', 'empty'],
};
const wearText = (kind: string | undefined, step: number): string =>
  kind === undefined ? '' : (WEAR[kind]?.[step] ?? '');

/**
 * A tile's sheet: one line of facts, its main actions as buttons, the rest
 * behind Details. Under the map for the tile picked, and inside an opened tile.
 */
@Component({
  selector: 'app-castle-tile',
  imports: [CastleInfoComponent],
  template: `
    @if (info(); as t) {
      <div class="tilesheet" [class.inside]="inside()">
        @if (!inside()) {
          <div class="sheet-head">
            <h2>{{ t.name }}</h2>
            <button type="button" class="x" aria-label="Close" (click)="ui.selTile.set(undefined)">
              ✕
            </button>
          </div>
        }
        <p class="facts">
          {{ t.facts }}
          @if (t.cut) {
            <span class="tag open">no road to a city: nothing delivered</span>
            <app-castle-info id="producers" />
          }
        </p>
        <p class="row acts">
          @if (!inside()) {
            <button type="button" class="primary" (click)="open($event)">Open plots</button>
          }
          @for (g of t.groups; track g.id) {
            <button
              type="button"
              [class.dark]="ui.selGroup() === g.id"
              [disabled]="g.moved"
              (click)="move(g.id)"
            >
              {{
                g.moved
                  ? 'Group of ' + g.n + ' moved'
                  : ui.selGroup() === g.id
                    ? 'Cancel move'
                    : 'Move ' + g.n + ' soldiers'
              }}
            </button>
            @if (!g.moved) {
              @for (e of g.attacks; track e.id) {
                <button type="button" class="dark" (click)="sally(g.id, e.id)">
                  Attack {{ e.strength }} raiders · ×{{ e.ours }} vs ×{{ e.theirs }}
                </button>
              }
            }
          }
          @if (t.harvest) {
            <button type="button" [class.noact]="noActions()" (click)="castle.harvest(k())">
              Harvest {{ t.harvest }} · 1 action
            </button>
          }
          @if (t.plough) {
            <button type="button" class="primary" (click)="castle.plough(k())">
              Plough the field
            </button>
          }
          @if (t.walled && t.wallState > 0) {
            <button type="button" [class.noact]="noActions()" (click)="wall()">
              Repair wall · 1 action
            </button>
          }
          @if (t.barracks) {
            @for (u of units; track u.id) {
              <button type="button" [class.noact]="noActions()" (click)="recruit(u.id)">
                Recruit {{ u.count }} {{ u.name }} · 1 action
              </button>
            }
          }
        </p>
        @for (g of t.groups; track g.id) {
          @if (!g.moved && g.attackNote) {
            <p class="muted small">{{ g.attackNote }}</p>
          }
        }
        @for (c of t.cities; track c.f) {
          @if (c.closed && c.id && !c.role) {
            <p class="muted">
              {{ c.name }} is closed: give it a role (once, said in German).
              <app-castle-info id="roles" />
            </p>
            <ul class="role-options">
              @for (r of roles; track r.id) {
                <li>
                  <button
                    type="button"
                    class="small"
                    [class.noact]="noActions()"
                    (click)="role(c.id, r.id)"
                  >
                    {{ r.name }} · 1 action
                  </button>
                  <span class="muted">{{ r.hint }}</span>
                </li>
              }
            </ul>
          }
        }
        <details class="tile-details" [open]="ui.help()">
          <summary>Details</summary>
          @for (c of t.cities; track c.f) {
            <p>
              <b>{{ c.name }}</b> of {{ c.size }} tile{{ c.size === 1 ? '' : 's' }}:
              @if (c.closed) {
                <span class="tag ok">closed, full wall ring</span>
              } @else {
                <span class="tag open"
                  >open, {{ c.gaps }} gap{{ c.gaps === 1 ? '' : 's' }} in the wall</span
                >
              }
              Plots: {{ c.used }} built, {{ c.free }} free{{
                c.locked ? ', ' + c.locked + ' open once it is closed' : ''
              }}.
              <app-castle-info id="cities" />
            </p>
            @if (c.role; as r) {
              <p class="muted">{{ r.name }}: {{ r.hint }}.</p>
            } @else if (!c.closed) {
              <details class="role-later">
                <summary>Close its wall to give it a role: {{ roleNames }}</summary>
                <ul>
                  @for (r of roles; track r.id) {
                    <li>
                      <b>{{ r.name }}:</b> {{ r.hint }}.
                    </li>
                  }
                </ul>
              </details>
            }
          }
          @for (r of t.roads; track $index) {
            <p>
              <b>Road</b> of {{ r.size }} tile{{ r.size === 1 ? '' : 's' }}:
              {{
                r.closed
                  ? 'finished, +' + r.gold + ' gold every turn'
                  : r.open + ' open end' + (r.open === 1 ? '' : 's')
              }}.
            </p>
          }
          @if (t.monastery !== undefined) {
            <p>
              <b>Monastery</b>: {{ t.monastery }} of 8 neighbours{{
                t.monastery === 8 ? ', knowledge every turn' : ''
              }}.
            </p>
          }
          @if (t.land) {
            <p>
              <b>Land</b>: {{ t.land }}{{ t.wear ? ', ' + t.wear : '' }}. {{ t.producer }}
              <app-castle-info id="producers" />
            </p>
          }
          @if (t.walled) {
            <p>
              <b>Wall</b>: {{ t.wall }}.
              @if (t.wallState > 0) {
                Repair: {{ wallCost }}.
              }
            </p>
          }
          @if (t.barracks) {
            @for (u of units; track u.id) {
              <p class="muted">Recruit {{ u.count }} {{ u.name }}: {{ u.cost }}.</p>
            }
          }
          @for (g of t.groups; track g.id) {
            <div class="grp">
              <p>
                <b>Group of {{ g.n }}</b> · {{ g.mix }}{{ g.moved ? ' · moved' : '' }}
                <app-castle-info id="army" />
              </p>
              <p class="muted">{{ g.where }}</p>
              <p class="row">
                <button
                  type="button"
                  class="small"
                  [disabled]="g.n < 2"
                  (click)="ui.splitting.set(g.id)"
                >
                  Split
                </button>
                @for (e of g.kits; track e.kit) {
                  <button
                    type="button"
                    class="small"
                    [class.noact]="noActions()"
                    (click)="castle.equip(g.id, e.kit)"
                  >
                    {{ e.label }} · 1 action
                  </button>
                }
                @if (g.kits.length > 0) {
                  <app-castle-info id="assault" />
                }
              </p>
            </div>
          }
          @if (t.groups.length > 0) {
            <p class="muted small">{{ unitHelp }}</p>
          }
          @if (t.groups.length > 1) {
            <p class="row">
              <button type="button" class="small" (click)="merge()">
                Join the {{ t.groups.length }} groups
              </button>
            </p>
          }
          @for (e of t.here; track e.id) {
            <p class="tag open">{{ e.strength }} raiders stand here.</p>
          }
          @if (tokens() > 0) {
            <p class="row">
              <button
                type="button"
                class="small"
                [disabled]="t.lift !== undefined"
                (click)="lift()"
                [title]="t.lift ?? ''"
              >
                Lift this tile (move token)
              </button>
              @if (t.lift) {
                <span class="muted">Can’t lift it: {{ t.lift }}.</span>
              }
            </p>
          }
        </details>
      </div>
    }
  `,
})
export class CastleTileComponent {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  /** The tile shown: the one picked on the map unless given. */
  readonly at = input<string | undefined>(undefined);
  /** Inside an opened tile: no header, no Open button. */
  readonly inside = input(false);
  readonly k = computed(() => this.at() ?? this.ui.selTile() ?? '');
  readonly tokens = computed(() => this.castle.state()?.tokens.move ?? 0);
  readonly noActions = computed(() => this.castle.actionsLeft() <= 0);
  private readonly bal = this.castle.content.pack.balance;
  readonly wallCost = amounts(this.castle, this.bal.wallRepair);
  readonly unitHelp = this.castle.content.pack.units
    .map((u) => {
      const p = u.power;
      return `${unitName(this.castle, u.id)} (${unitEnglish(this.castle, u.id)}): attack ×${p.attack}, field ×${p.field}, defending a city ×${p.city}${u.volley ? ', shoot first' : ''}${u.holdsGaps ? ', hold a gap in the wall' : ''}; each needs ${word(this.castle.theme, this.castle.content.good(u.weapon)?.itemId ?? u.weapon)}.`;
    })
    .join(' ');
  readonly roles = this.castle.content.pack.roles.map((r) => ({
    id: r.id,
    name: roleName(this.castle, r.id),
    hint: roleHint(this.castle, r.id),
  }));
  readonly roleNames = this.roles.map((r) => r.name).join(', ');
  readonly units = this.castle.content.pack.units.map((u) => ({
    id: u.id,
    name: unitName(this.castle, u.id),
    count: u.count,
    cost: `${u.gold} ${goodName(this.castle, 'gold')}, ${u.count} ${goodName(this.castle, u.weapon)}`,
  }));

  readonly info = computed(() => {
    const s = this.castle.state();
    const k = this.k();
    const t = s?.tiles[k];
    if (!s || !t) return undefined;
    const c = this.castle.content;
    const a = analysisOf(c, s);
    const ty = c.tileType(t.type);
    const land = c.land(t.land);
    const plots = plotsAt(c, s, k, a);
    const cities = featuresAt(c.tileTypes, s.tiles, k, 'C', a).map((f) => {
      const feat = a.features[f];
      const id = cityIdOf(s, a, f);
      let used = 0;
      let free = 0;
      let locked = 0;
      for (const tk of feat?.tiles ?? []) {
        const tt = s.tiles[tk];
        for (const p of plotsAt(c, s, tk, a)) {
          if (p.kind !== 'city' || p.feature !== f) continue;
          if (tt?.buildings[p.id]) used++;
          else if (p.active) free++;
          else locked++;
        }
      }
      const city = id === undefined ? undefined : s.cities[id];
      return {
        f,
        id,
        name: cityName(this.castle, s, id).replace(/^./u, (ch) => ch.toUpperCase()),
        size: feat?.size ?? 1,
        closed: feat?.closed ?? false,
        gaps: feat?.gaps.length ?? 0,
        used,
        free,
        locked,
        role:
          city?.role === undefined
            ? undefined
            : { name: roleName(this.castle, city.role), hint: roleHint(this.castle, city.role) },
      };
    });
    const roads = featuresAt(c.tileTypes, s.tiles, k, 'R', a).map((f) => {
      const feat = a.features[f];
      return {
        size: feat?.size ?? 1,
        closed: feat?.closed ?? false,
        open: feat?.open ?? 0,
        gold: Math.ceil((feat?.size ?? 1) / 2),
      };
    });
    const landPlot = plots.find((p) => p.kind === 'land');
    const placed = landPlot ? t.buildings[landPlot.id] : undefined;
    const open = hasOpenLand(c.tileTypes, t);
    let producer = '';
    if (landPlot && placed) {
      const routes = connections(c, s, k, a);
      const goes = routes.find((r) => r.city === placed.route) ?? routes[0];
      producer = `${buildingName(this.castle, placed.id)} stands here${placed.site ? ' (being built)' : ''}${placed.damaged ? ' (damaged)' : ''}${goes ? `, delivering to ${cityName(this.castle, s, goes.city)}` : ''}.`;
    } else if (landPlot) producer = 'One free plot for a producer.';
    const barracks = Object.values(t.buildings).some(
      (b) => working(b) && c.building(b.id)?.barracks,
    );
    const adjacent = new Set([k, ...[0, 1, 2, 3].map((d) => neighbour(k, d))]);
    const foes = sighted(s).filter((e) => adjacent.has(e.at));
    const walled = isWalled(c, t);
    const groups = groupsAt(s, k).map((g) => this.groupInfo(s, a, k, g, walled, foes));
    const here = s.enemies.filter((e) => e.at === k);
    const wear = land?.wear?.kind;
    const step = wearStep(c, t);
    const facts = [
      ...cities.map(
        (x) =>
          `${x.name}${x.role ? ` (${x.role.name})` : ''}: ${x.size} tile${x.size === 1 ? '' : 's'}, ${x.closed ? 'closed' : `${x.gaps} gap${x.gaps === 1 ? '' : 's'}`}, ${x.free} free plot${x.free === 1 ? '' : 's'}`,
      ),
      ...roads.map((r) => (r.closed ? `road finished (+${r.gold} gold)` : 'road')),
      placed ? buildingName(this.castle, placed.id) : landPlot ? 'free field plot' : '',
      open && step > 0 ? wearText(wear, step) : '',
      walled && t.wall > 0 ? `wall ${wallText(t.wall)}` : '',
      groups.length > 0 ? `${groups.reduce((n, g) => n + g.n, 0)} soldiers` : '',
      ...here.map((e) => `${e.strength} raiders here`),
    ].filter((x) => x);
    return {
      facts: facts.join(' · '),
      name: `${ty?.name.en ?? t.type}${open && land ? `, ${land.name.en}` : ''}`,
      cities,
      roads,
      monastery: ty?.monastery ? (a.monasteries.get(k) ?? 0) : undefined,
      land: open ? land?.name.en : undefined,
      producer,
      wear: open ? wearText(wear, step) : '',
      plough: open && wear === 'plough' && step >= 2 && !!placed,
      cut: !!placed && connections(c, s, k, a).length === 0,
      walled,
      wall: wallText(t.wall),
      wallState: t.wall,
      harvest: open && land?.harvest ? goodName(this.castle, land.harvest.good) : undefined,
      barracks,
      lift: (() => {
        const why = liftBlock(c, s, k);
        return why === undefined ? undefined : LIFT[why];
      })(),
      groups,
      here,
    };
  });

  /**
   * A group with its strength where it stands, and what attacking would mean.
   * Uses the same helpers as the battle rules (army.ts), so the numbers match.
   */
  private groupInfo(
    s: CastleState,
    a: Analysis,
    k: string,
    g: Group,
    walled: boolean,
    foes: readonly Enemy[],
  ) {
    const c = this.castle.content;
    const x = (n: number): string => n.toFixed(2);
    const mix = Object.entries(g.units)
      .map(([u, n]) => `${n} ${unitName(this.castle, u)}`)
      .join(', ');
    const city = powerOf(c, g.units, 'city');
    const field = powerOf(c, g.units, 'field');
    const attack = powerOf(c, g.units, 'attack');
    const tower = towerBonus(c, s, k, a);
    const cover = coverOf(c, s, k);
    const here = walled ? city : field * (1 + cover);
    const where = walled
      ? `Inside the walls: it defends this city in a siege. Archers shoot from the wall${tower > 0 ? ` (+${Math.round(tower * 100)} % from the tower)` : ''}, swordsmen hold a breach.`
      : `In the open: raiders who walk onto this tile fight it, at ×${x(field * (1 + cover))}${cover > 0 ? ' (this land gives cover)' : ''}.`;
    const inCover = foes.some((e) => coverOf(c, s, e.at) > 0);
    const attackNote =
      foes.length === 0
        ? ''
        : (walled
            ? `Attacking leaves the walls: your group fights at ×${x(attack)} without the wall. Waiting inside is usually stronger.`
            : `In an attack your group fights at ×${x(attack)}.`) +
          (inCover ? ' Raiders on forest or hills have cover (+25 %).' : '');
    return {
      id: g.id,
      n: soldiers(g.units),
      moved: g.moved,
      mix: `${mix} · strength ×${x(here)}${(g.kit ?? []).map((kit) => ` · with ${KIT_NAMES[kit]}`).join('')}`,
      kits: walled
        ? KITS.filter((kit) => !g.kit?.includes(kit)).map((kit) => ({
            kit,
            label: `Build ${KIT_NAMES[kit]} (${amounts(this.castle, kit === 'ram' ? this.bal.ramCost : this.bal.ladderCost)})`,
          }))
        : [],
      where,
      attacks: foes.map((e) => ({
        id: e.id,
        strength: e.strength,
        ours: x(attack),
        theirs: x(1 + coverOf(c, s, e.at)),
      })),
      attackNote,
    };
  }

  move(id: number): void {
    // From an opened tile: back to the map, where the blue squares are.
    this.ui.interior.set(undefined);
    this.ui.selTile.set(this.k());
    this.ui.selHand.set(undefined);
    this.ui.selGroup.set(this.ui.selGroup() === id ? undefined : id);
  }

  open(e: MouseEvent): void {
    this.ui.openTile(this.k(), { x: e.clientX, y: e.clientY });
  }

  sally(group: number, enemy: number): void {
    this.castle.act({ type: 'sally', group, enemy });
  }

  merge(): void {
    this.castle.act({ type: 'merge', at: this.k() });
  }

  lift(): void {
    const r = this.castle.act({ type: 'lift', at: this.k() });
    if (r.ok) this.ui.selTile.set(undefined);
  }

  wall(): void {
    const at = this.k();
    void this.castle.order('wall', {}, 'Repair the wall', (said) => ({ type: 'wall', at, said }));
  }

  recruit(unit: string): void {
    const at = this.k();
    void this.castle.order(
      'recruit',
      { unit },
      `Recruit: ${unitName(this.castle, unit)}`,
      (said) => ({
        type: 'recruit',
        at,
        unit,
        said,
      }),
    );
  }

  role(city: string, role: string): void {
    void this.castle.order(
      'role',
      { role },
      `A role for the city: ${roleName(this.castle, role)}`,
      (said) => ({
        type: 'role',
        city,
        role,
        said,
      }),
    );
  }
}
