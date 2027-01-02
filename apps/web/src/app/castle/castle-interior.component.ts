import { Component, computed, inject } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import {
  analysisOf,
  buildingUnlocked,
  canAfford,
  citiesAt,
  connections,
  homeCity,
  eats,
  exhausted,
  levelCost,
  levelOf,
  standsOn,
  storageOf,
  type Building,
  type ItemId,
} from '@sprachzoo/core';
import { growthText } from '../training';
import { CastleService } from './castle.service';
import { interiorSvg, plotDraws, type PlotDraw } from './castle-svg';
import {
  amounts,
  bare,
  buildingName,
  cap,
  cityName,
  english,
  goodName,
  landName,
  pct,
} from './castle-text';
import { CastleInfoComponent } from './castle-guide.component';
import { CastleTileComponent } from './castle-tile.component';
import { CastleUi } from './castle-ui';

interface LockInfo {
  readonly text: string;
  /** Whether practice helps now, and how long is left. */
  readonly growth: string;
  readonly practise: readonly ItemId[];
  readonly prove: readonly ItemId[];
}

/** Inside a tile: its plots to build on, repair, or route a producer's goods. */
@Component({
  selector: 'app-castle-interior',
  imports: [CastleInfoComponent, CastleTileComponent],
  template: `
    @if (view(); as v) {
      <div class="overlay castle-overlay tile-open" [style.--ox]="from().x" [style.--oy]="from().y">
        <div
          class="dialog castle-dialog wide"
          role="dialog"
          aria-modal="true"
          aria-label="Inside the tile"
        >
          <div class="mhead">
            <h2>Inside: {{ v.name }}</h2>
            <button type="button" (click)="close()" aria-label="Close (Esc)">✕ Close</button>
          </div>
          <p class="muted">
            Tap a plot: dashed ones are free, dotted ones open once the city is closed. Actions
            left: {{ castle.actionsLeft() }}.
          </p>
          @if (castle.actionsLeft() <= 0) {
            <div class="fb major">
              <b>No actions left this turn.</b> Building and repairing wait; you can still look and
              practise.
            </div>
          }
          <div class="interior">
            <div class="interior-map" (click)="pick($event)" [innerHTML]="v.svg"></div>
            <div class="interior-panel">
              @if (plot(); as p) {
                @if (p.building; as b) {
                  <h3>
                    {{ cap(buildingName(b.id)) }} <span class="muted">({{ englishOf(b.id) }})</span>
                  </h3>
                  <p>{{ effect(b.id) }}</p>
                  @if (b.site) {
                    <p class="tag">Being built: finished at the end of the turn.</p>
                  }
                  @if (b.damaged) {
                    <p class="tag open">Damaged in a raid: it doesn’t work until repaired.</p>
                    <p class="row">
                      <button type="button" class="primary" (click)="repair(p.plot.id, b.id)">
                        Repair ({{ repairCost }}) · 1 action
                      </button>
                    </p>
                  }
                  @if (p.idle === 'hungry') {
                    <p class="tag open">Stands still: its city has no food.</p>
                  } @else if (p.idle === 'resting') {
                    <p class="tag open">Waits until half of the forest is back.</p>
                  }
                  @if (house(); as h) {
                    <p class="muted">Level {{ h.level }} of {{ h.top }}.</p>
                    <p class="row">
                      @if (h.cost !== undefined && !b.site && !b.damaged) {
                        <button
                          type="button"
                          [class.primary]="h.afford"
                          [disabled]="!h.afford"
                          (click)="upgrade(p.plot.id, b.id)"
                        >
                          To level {{ h.level + 1 }} ({{ h.cost }}) · 1 action
                        </button>
                      }
                      @if (h.eats) {
                        <button type="button" (click)="pause(p.plot.id, !b.off)">
                          {{ b.off ? 'Start work' : 'Pause' }}
                        </button>
                      }
                      @if (h.empty) {
                        <button type="button" class="primary" (click)="clear(p.plot.id)">
                          Take it down: nothing left here
                        </button>
                      }
                      <app-castle-info id="levels" />
                    </p>
                  }
                  @if (routes().length > 1) {
                    <p>
                      <label>
                        Deliver to
                        <select (change)="route(p.plot.id, $any($event.target).value)">
                          @for (r of routes(); track r.city) {
                            <option [value]="r.city" [selected]="r.city === v.routeOf(p)">
                              {{ r.name }} ({{ r.distance }} tile{{ r.distance === 1 ? '' : 's' }}
                              away)
                            </option>
                          }
                        </select>
                      </label>
                    </p>
                  } @else if (p.plot.kind === 'land' && routes().length === 0) {
                    <p class="tag open">
                      Not connected to a city: nothing delivered. A road from here to a city gate
                      fixes that.
                    </p>
                  }
                } @else if (!p.plot.active) {
                  <h3>A plot for later</h3>
                  <p>
                    It opens once the city is closed: fill every gap in its wall (the red dashes).
                  </p>
                } @else {
                  <h3>Build on this {{ p.plot.kind === 'city' ? 'city' : v.land }} plot</h3>
                  <p class="muted">
                    {{
                      p.plot.kind === 'city'
                        ? 'City buildings.'
                        : v.empty
                          ? 'Nothing left to dig: workshops can stand here now.'
                          : 'Only ' + v.land + ' producers stand here.'
                    }}
                    Building uses an action; the order is given in German.
                  </p>
                  @for (o of options(); track o.b.id) {
                    <div class="build-option">
                      <div class="row spread">
                        <span
                          ><b>{{ cap(buildingName(o.b.id)) }}</b>
                          <span class="muted">{{ englishOf(o.b.id) }} · {{ o.cost }}</span></span
                        >
                        <button
                          type="button"
                          class="small"
                          [class.primary]="o.open && o.afford"
                          [disabled]="!o.open || !o.afford"
                          (click)="build(p.plot.id, o.b.id)"
                        >
                          {{ !o.open ? 'Locked' : !o.afford ? 'Too costly' : 'Build' }}
                        </button>
                      </div>
                      <p class="muted">{{ effect(o.b.id) }}</p>
                      @if (o.lock; as l) {
                        <p class="muted">{{ l.text }}</p>
                        @if (l.growth) {
                          <p class="muted">🌱 {{ l.growth }}</p>
                        }
                        <p class="row">
                          @if (l.practise.length > 0) {
                            <button type="button" class="small" (click)="practise(o.b, l.practise)">
                              Practise
                            </button>
                          }
                          @if (l.prove.length > 0) {
                            <button type="button" class="small" (click)="prove(o.b, l.prove)">
                              Prove it ({{ l.prove.length }} word{{
                                l.prove.length === 1 ? '' : 's'
                              }})
                            </button>
                          }
                        </p>
                      }
                    </div>
                  }
                }
              } @else {
                <p class="muted">{{ v.summary }} Tap a plot to build there.</p>
                @for (c of cityGoods(); track c.id) {
                  <h3>
                    {{ c.name }} <span class="muted">· stores {{ c.cap }} of each good</span>
                    <app-castle-info id="storage" />
                  </h3>
                  @for (g of c.goods; track g.id) {
                    <div class="row bar-row" [class.full]="g.full">
                      <span class="w">{{ g.name }}</span>
                      <span class="bar"><i [style.width.%]="g.share * 100"></i></span>
                      <span class="num"
                        >{{ g.value }}
                        @if (g.delta) {
                          <span [class]="g.delta > 0 ? 'good' : 'bad'">{{
                            g.delta > 0 ? '+' + g.delta : g.delta
                          }}</span>
                        }
                      </span>
                    </div>
                  } @empty {
                    <p class="muted">Nothing stored yet.</p>
                  }
                }
                <app-castle-tile [at]="v.k" [inside]="true" />
              }
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class CastleInteriorComponent {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  private readonly sanitizer = inject(DomSanitizer);
  readonly cap = cap;
  readonly repairCost = amounts(this.castle, this.castle.content.pack.balance.buildingRepair);

  private readonly plots = computed<PlotDraw[]>(() => {
    const s = this.castle.state();
    const k = this.ui.interior();
    const t = k === undefined ? undefined : s?.tiles[k];
    if (!s || !t || k === undefined) return [];
    const a = analysisOf(this.castle.content, s);
    return plotDraws(this.castle.content, s, k, a);
  });

  readonly plot = computed(() => this.plots().find((p) => p.plot.id === this.ui.plot()));

  /** The picked building's level, next step and switches. */
  readonly house = computed(() => {
    const s = this.castle.state();
    const k = this.ui.interior();
    const p = this.plot();
    const t = k === undefined ? undefined : s?.tiles[k];
    const placed = p?.building;
    const c = this.castle.content;
    const b = placed && c.building(placed.id);
    if (!s || !t || !b || k === undefined || b.keep) return undefined;
    const cost = levelCost(c, placed);
    const city = homeCity(c, s, k, p.plot, analysisOf(c, s));
    return {
      level: levelOf(placed),
      top: c.pack.balance.upgradeCost.length + 1,
      cost: cost && amounts(this.castle, cost),
      afford: !!cost && canAfford(c, s, city, cost),
      eats: eats(b),
      empty: !!b.make && exhausted(c, t),
    };
  });

  /** Where the tile opened from on screen: the panel opens out of it. */
  readonly from = computed(() => {
    const p = this.ui.openFrom();
    return p ? { x: `${p.x}px`, y: `${p.y}px` } : { x: '50%', y: '50%' };
  });

  /** The goods of the cities on this tile, against their storage. */
  readonly cityGoods = computed(() => {
    const s = this.castle.state();
    const k = this.ui.interior();
    if (!s || k === undefined) return [];
    const c = this.castle.content;
    const a = analysisOf(c, s);
    const change = this.castle.turnChange();
    return citiesAt(c, s, k, a).map((city) => {
      const room = storageOf(c, s, city.id, a);
      return {
        id: city.id,
        name: cap(cityName(this.castle, s, city.id)),
        cap: room,
        goods: c.storedGoods
          .map((g) => {
            const value = city.goods[g.id] ?? 0;
            return {
              id: g.id,
              name: goodName(this.castle, g.id),
              value,
              share: room > 0 ? Math.min(1, value / room) : 0,
              full: room > 0 && value >= room * 0.85,
              delta: change?.cities[city.id]?.[g.id] ?? 0,
            };
          })
          .filter((g) => g.value > 0 || g.delta !== 0),
      };
    });
  });

  readonly view = computed(() => {
    const s = this.castle.state();
    const k = this.ui.interior();
    const t = k === undefined ? undefined : s?.tiles[k];
    if (!s || !t || k === undefined || s.battle || this.castle.quiz()) return undefined;
    const c = this.castle.content;
    const label = (p: PlotDraw): string =>
      p.building
        ? `${bare(this.castle.theme, c.building(p.building.id)?.itemId ?? p.building.id)}${p.building.site ? ' (site)' : ''}`
        : p.plot.active
          ? p.plot.kind === 'land'
            ? 'free field'
            : 'free'
          : 'later';
    const svg = interiorSvg(c, s, k, label, this.ui.plot());
    const city = this.plots().filter((p) => p.plot.kind === 'city');
    const fields = this.plots().filter((p) => p.plot.kind === 'land');
    const a = analysisOf(c, s);
    const routes = connections(c, s, k, a);
    return {
      k,
      name: c.tileType(t.type)?.name.en ?? t.type,
      empty: exhausted(c, t),
      land: landName(this.castle, t.land),
      // Our own markup, drawn from the game's content.
      svg: this.sanitizer.bypassSecurityTrustHtml(svg),
      summary: [
        city.length > 0
          ? `City plots: ${city.filter((p) => p.building).length} built, ${city.filter((p) => !p.building && p.plot.active).length} free, ${city.filter((p) => !p.plot.active).length} for later.`
          : 'No city plots on this tile.',
        fields.length > 0
          ? `Field plots: ${fields.filter((p) => p.building).length} built, ${fields.filter((p) => !p.building).length} free.`
          : '',
      ].join(' '),
      routeOf: (p: PlotDraw): string | undefined => {
        const r = p.building?.route;
        return routes.some((x) => x.city === r) ? r : routes[0]?.city;
      },
    };
  });

  readonly routes = computed(() => {
    const s = this.castle.state();
    const k = this.ui.interior();
    const p = this.plot();
    if (!s || k === undefined || p?.plot.kind !== 'land') return [];
    return connections(this.castle.content, s, k, analysisOf(this.castle.content, s)).map((r) => ({
      ...r,
      name: cityName(this.castle, s, r.city),
    }));
  });

  readonly options = computed(() => {
    this.castle.learnerVersion();
    const s = this.castle.state();
    const k = this.ui.interior();
    const p = this.plot();
    const t = k === undefined ? undefined : s?.tiles[k];
    if (!s || !t || !p || k === undefined) return [];
    const c = this.castle.content;
    const ctx = this.castle.core.ctx;
    const city = homeCity(c, s, k, p.plot, analysisOf(c, s));
    return c.pack.buildings
      .filter((b) => !b.keep && standsOn(c, b, t, p.plot.kind))
      .map((b) => {
        const open = buildingUnlocked(c, s, ctx, b);
        return {
          b,
          open,
          afford: canAfford(c, s, city, b.cost),
          cost: Object.keys(b.cost).length > 0 ? amounts(this.castle, b.cost) : 'free',
          lock: open ? undefined : this.lockInfo(b),
        };
      });
  });

  private lockInfo(b: Building): LockInfo {
    const c = this.castle.content;
    const core = this.castle.core;
    const s = this.castle.state();
    const u = b.unlock;
    if (!u) return { text: '', growth: '', practise: [], prove: [] };
    if (u.kind === 'words') {
      const now = core.ctx.wordMastery(u.items);
      const list = u.items
        .map((id) => {
          const st = core.wordStatus(id);
          return `${bare(this.castle.theme, id)} ${pct(st.proven)}${st.proven === 0 && st.shared > 0 ? ' (known from the zoo)' : ''}`;
        })
        .join(', ');
      return {
        text: `Unlocks when these words average ${pct(u.min)}, as shown in the castle (now ${pct(now)}): ${list}.`,
        growth: growthText(core.tutor.growth(u.items, u.min)),
        practise: u.items,
        prove: core.unproven(u.items),
      };
    }
    const land = c.land(u.land);
    const item = land?.harvest?.itemId;
    const h = s?.harvest[u.land];
    const bal = c.pack.balance;
    const m = item === undefined ? 0 : core.ctx.wordMastery([item]);
    return {
      text: `Unlocks after ${bal.producerHarvests} error-free hand harvests on ${land?.name.en ?? u.land} (${Math.min(h?.clean ?? 0, bal.producerHarvests)} so far) with “${item === undefined ? '' : bare(this.castle.theme, item)}” at ${pct(bal.producerWord)} (now ${pct(m)}).`,
      growth:
        item === undefined || m >= bal.producerWord
          ? ''
          : growthText(core.tutor.growth([item], bal.producerWord)),
      practise: item === undefined ? [] : [item],
      prove: item === undefined ? [] : core.unproven([item]),
    };
  }

  buildingName(id: string): string {
    return buildingName(this.castle, id);
  }

  englishOf(id: string): string {
    const b = this.castle.content.building(id);
    return b ? english(this.castle.theme, b.itemId) : id;
  }

  effect(id: string): string {
    const b = this.castle.content.building(id);
    if (!b) return '';
    const parts: string[] = [];
    if (b.keep) parts.push('Your keep: the heart of your land.');
    if (b.make) {
      parts.push(
        `Makes ${b.make.amount} ${goodName(this.castle, b.make.good)} every turn, delivered by road to a city.`,
      );
    }
    if (b.process) {
      parts.push(
        `Turns ${amounts(this.castle, b.process.input)} into ${amounts(this.castle, b.process.output)} every turn.`,
      );
    }
    if (b.storage > 0) parts.push(`Its city stores ${b.storage} more of every good.`);
    if (b.defence > 0)
      parts.push(`Defenders of its city fight ${Math.round(b.defence * 100)} % better.`);
    if (b.market) parts.push('Goods are sold and bought here (Kingdom tab).');
    if (b.barracks) parts.push('Soldiers are recruited here (from the tile card).');
    return parts.join(' ');
  }

  pick(e: MouseEvent): void {
    const el = (e.target as Element).closest('[data-plot]');
    const id = el?.getAttribute('data-plot');
    if (id) this.ui.plot.set(id);
  }

  close(): void {
    this.ui.interior.set(undefined);
  }

  build(plot: string, building: string): void {
    const at = this.ui.interior();
    if (at === undefined) return;
    const s = this.castle.state();
    const land = s?.tiles[at]?.land;
    const b = this.castle.content.building(building);
    void this.castle.order(
      'build',
      { building, ...(b?.on !== 'city' && land !== undefined ? { land } : {}) },
      `Build: ${buildingName(this.castle, building)}`,
      (said) => ({ type: 'build', at, plot, building, said }),
    );
  }

  repair(plot: string, building: string): void {
    const at = this.ui.interior();
    if (at === undefined) return;
    const s = this.castle.state();
    const b = this.castle.content.building(building);
    const land = s?.tiles[at]?.land;
    void this.castle.order(
      'repair',
      { building, ...(b?.on !== 'city' && land !== undefined ? { land } : {}) },
      `Repair: ${buildingName(this.castle, building)}`,
      (said) => ({ type: 'repair', at, plot, said }),
    );
  }

  upgrade(plot: string, building: string): void {
    const at = this.ui.interior();
    if (at === undefined) return;
    void this.castle.order(
      'upgrade',
      { building },
      `Extend: ${buildingName(this.castle, building)}`,
      (said) => ({ type: 'upgrade', at, plot, said }),
    );
  }

  pause(plot: string, off: boolean): void {
    const at = this.ui.interior();
    if (at !== undefined) this.castle.act({ type: 'pause', at, plot, off });
  }

  clear(plot: string): void {
    const at = this.ui.interior();
    if (at !== undefined) this.castle.act({ type: 'clear', at, plot });
  }

  route(plot: string, city: string): void {
    const at = this.ui.interior();
    if (at !== undefined) this.castle.act({ type: 'route', at, plot, city });
  }

  practise(b: Building, words: readonly ItemId[]): void {
    void this.castle.practice(words, `Practise: ${buildingName(this.castle, b.id)}`);
  }

  prove(b: Building, words: readonly ItemId[]): void {
    void this.castle.prove(words, buildingName(this.castle, b.id));
  }
}
