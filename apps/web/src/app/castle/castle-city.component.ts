import { Component, computed, inject, input, signal } from '@angular/core';
import {
  analysisOf,
  citiesByAge,
  cartTurns,
  cityFood,
  cityOfPlot,
  deliveryCity,
  eats,
  joined,
  lotPrice,
  marketLevel,
  plotsAt,
  spotOf,
} from '@sprachzoo/core';
import { CastleService } from './castle.service';
import { CastleInfoComponent } from './castle-guide.component';
import { buildingName, cap, cityName, goodName } from './castle-text';
import { CastleUi } from './castle-ui';

/** Amounts a city can ask another one for. */
const ASKS = [5, 10, 15, 20] as const;

/** One city's housekeeping: its food, its buildings, the market, and goods from other cities. */
@Component({
  selector: 'app-castle-city',
  imports: [CastleInfoComponent],
  template: `
    @if (food(); as f) {
      <p [class]="f.short ? 'bad' : 'muted'">
        {{ f.text }}
        <app-castle-info id="food" />
      </p>
    }
    @if (buildings().length > 0) {
      <details>
        <summary>Buildings ({{ buildings().length }})</summary>
        @for (b of buildings(); track b.spot) {
          <div class="row spread house" [class.idle]="b.off || b.stops">
            <span>
              {{ b.name }}
              @if (b.level > 1) {
                <span class="muted">level {{ b.level }}</span>
              }
              @if (b.vital) {
                <span class="tag ok" title="Works on even without food">★ always works</span>
              }
              @if (b.stops) {
                <span class="tag open">stops: no food</span>
              }
            </span>
            <span class="row">
              <button type="button" class="small" (click)="pause(b.at, b.plot, !b.off)">
                {{ b.off ? 'Start' : 'Pause' }}
              </button>
              @if (!b.vital && !b.off) {
                <button
                  type="button"
                  class="small"
                  title="Keep this one working when the city has no food"
                  (click)="vital(b.at, b.plot)"
                >
                  ★
                </button>
              }
              <button type="button" class="link small" (click)="ui.showTile(b.at)">Show</button>
            </span>
          </div>
        }
      </details>
    }
    @if (market(); as m) {
      <details>
        <summary>Market</summary>
        <p class="muted small">
          In lots of {{ lot }}. Every lot sold lowers the price for a while; every lot bought raises
          it. Trading needs no action.
          <app-castle-info id="market" />
        </p>
        @for (g of m; track g.id) {
          <div class="row spread house">
            <span
              >{{ g.name }} <span class="muted">{{ g.have }}</span></span
            >
            <span class="row">
              <button
                type="button"
                class="small"
                [disabled]="g.have < lot || g.sell === 0"
                (click)="trade(g.id, true)"
              >
                Sell · +{{ g.sell }}
              </button>
              <button
                type="button"
                class="small"
                [disabled]="gold() < g.buy"
                (click)="trade(g.id, false)"
              >
                Buy · −{{ g.buy }}
              </button>
            </span>
          </div>
        }
      </details>
    }
    @if (givers().length > 0) {
      <details>
        <summary>Ask another city for goods</summary>
        <p class="row">
          <label>
            From
            <select (change)="from.set($any($event.target).value)">
              @for (g of givers(); track g.id) {
                <option [value]="g.id" [selected]="g.id === giver()?.id">{{ g.name }}</option>
              }
            </select>
          </label>
          <label>
            Good
            <select (change)="good.set($any($event.target).value)">
              @for (g of giver()?.goods ?? []; track g.id) {
                <option [value]="g.id" [selected]="g.id === chosen()?.id">
                  {{ g.name }} ({{ g.have }})
                </option>
              }
            </select>
          </label>
          <label>
            Amount
            <select (change)="amount.set(+$any($event.target).value)">
              @for (n of asks; track n) {
                <option [value]="n" [selected]="n === amount()">{{ n }}</option>
              }
            </select>
          </label>
          <button
            type="button"
            class="small primary"
            [disabled]="!chosen()"
            [class.noact]="castle.actionsLeft() <= 0"
            (click)="ask()"
          >
            Ask · 1 action
          </button>
        </p>
        <p class="muted small">
          Two sentences: you ask, and the other city answers with what it can send.
          @if (giver()?.cart; as turns) {
            No road joins them: a cart needs {{ turns }} turns and can be robbed.
          }
          <app-castle-info id="sending" />
        </p>
      </details>
    }
  `,
})
export class CastleCityComponent {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  readonly id = input.required<string>();
  readonly asks = ASKS;
  readonly lot = this.castle.content.pack.balance.marketLot;
  readonly from = signal<string | undefined>(undefined);
  readonly good = signal<string | undefined>(undefined);
  readonly amount = signal<number>(10);
  readonly gold = computed(() => this.castle.state()?.treasury.gold ?? 0);

  private readonly needs = computed(() => {
    const s = this.castle.state();
    return s && cityFood(this.castle.content, s).find((f) => f.city === this.id());
  });

  readonly food = computed(() => {
    const f = this.needs();
    const free = this.castle.content.pack.balance.freeBuildings;
    if (!f || f.eaters.length === 0) return undefined;
    const n = f.eaters.length;
    if (f.need === 0)
      return { short: false, text: `Food: not needed (the first ${free} buildings eat nothing).` };
    const short = f.have < f.need;
    return {
      short,
      text: short
        ? `Food: ${n} buildings eat ${f.need}, only ${f.have} in store. At End turn all but one stop. Pause some, or bring food.`
        : `Food: ${n} buildings eat ${f.need} a turn, ${f.have} in store.`,
    };
  });

  readonly buildings = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    const c = this.castle.content;
    const a = analysisOf(c, s);
    const f = this.needs();
    const short = !!f && f.have < f.need;
    const out = [];
    for (const [at, t] of Object.entries(s.tiles)) {
      for (const plot of plotsAt(c, s, at, a)) {
        const placed = t.buildings[plot.id];
        const b = placed && c.building(placed.id);
        if (!b || !eats(b)) continue;
        const city =
          plot.kind === 'city' ? cityOfPlot(s, a, plot) : deliveryCity(c, s, at, placed, a);
        if (city !== this.id()) continue;
        const spot = spotOf(at, plot.id);
        out.push({
          spot,
          at,
          plot: plot.id,
          name: cap(buildingName(this.castle, b.id)),
          level: placed.level ?? 1,
          off: placed.off ?? false,
          vital: f?.vital === spot,
          stops: short && f.vital !== spot && f.eaters.some((x) => x.spot === spot),
        });
      }
    }
    return out;
  });

  readonly market = computed(() => {
    const s = this.castle.state();
    const city = s?.cities[this.id()];
    if (!s || !city) return undefined;
    const c = this.castle.content;
    const a = analysisOf(c, s);
    if (marketLevel(c, s, city.id, a) === 0) return undefined;
    return c.storedGoods.map((g) => ({
      id: g.id,
      name: goodName(this.castle, g.id),
      have: city.goods[g.id] ?? 0,
      sell: lotPrice(c, s, city.id, g.id, true, a) ?? 0,
      buy: lotPrice(c, s, city.id, g.id, false, a) ?? 0,
    }));
  });

  /** The other cities with what they could send; `cart`: turns it takes where no road leads. */
  readonly givers = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    const c = this.castle.content;
    const a = analysisOf(c, s);
    return citiesByAge(s)
      .filter((x) => x.id !== this.id())
      .map((x) => ({
        id: x.id,
        cart: joined(c, s, x.id, this.id(), a)
          ? undefined
          : (cartTurns(c, s, x.id, { city: this.id() }) ?? 0),
        name: cityName(this.castle, s, x.id),
        goods: c.storedGoods
          .map((g) => ({
            id: g.id,
            name: goodName(this.castle, g.id),
            have: x.goods[g.id] ?? 0,
          }))
          .filter((g) => g.have >= 2),
      }))
      .filter((x) => x.goods.length > 0 && x.cart !== 0);
  });
  readonly giver = computed(
    () => this.givers().find((g) => g.id === this.from()) ?? this.givers()[0],
  );
  readonly chosen = computed(() => {
    const goods = this.giver()?.goods ?? [];
    return goods.find((g) => g.id === this.good()) ?? goods[0];
  });

  pause(at: string, plot: string, off: boolean): void {
    this.castle.act({ type: 'pause', at, plot, off });
  }

  vital(at: string, plot: string): void {
    this.castle.act({ type: 'vital', at, plot });
  }

  trade(good: string, sell: boolean): void {
    this.castle.act({ type: 'trade', city: this.id(), good, sell });
  }

  ask(): void {
    const giver = this.giver();
    const good = this.chosen();
    if (giver && good) void this.castle.askGoods(giver.id, this.id(), good.id, this.amount());
  }
}
