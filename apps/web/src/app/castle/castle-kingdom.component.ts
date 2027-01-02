import { Component, computed, inject } from '@angular/core';
import {
  analysisOf,
  citiesAt,
  citiesByAge,
  featureOfCity,
  nextEra,
  upgradesOf,
  isWalled,
  soldiers,
  storageOf,
  wearStep,
  isStanding,
  KEEP_KEY,
} from '@sprachzoo/core';
import { CastleService } from './castle.service';
import { CastleCityComponent } from './castle-city.component';
import { CastleInfoComponent } from './castle-guide.component';
import { isCut } from './castle-svg';
import { defendersText, placesNear } from './castle-svg';
import {
  buildingName,
  cap,
  cityName,
  flowText,
  goodName,
  landName,
  unitName,
  castleName,
  PLACE_TEXT,
} from './castle-text';
import { CastleUi } from './castle-ui';

/** A good this full of its city's storage is "almost full". */
const NEAR_FULL = 0.85;

interface Warning {
  readonly text: string;
  readonly fix?: string;
  readonly act?: () => void;
}

/** The Kingdom tab: what needs fixing, goods per city, the army. */
@Component({
  selector: 'app-castle-kingdom',
  imports: [CastleCityComponent, CastleInfoComponent],
  template: `
    @if (castle.state(); as s) {
      @if (warnings().length > 0) {
        <div class="card warn-card">
          <h2>Needs you</h2>
          @for (w of warnings(); track $index) {
            <p class="warn">
              <span>{{ w.text }}</span>
              @if (w.act; as act) {
                <button type="button" class="small" (click)="act()">{{ w.fix }}</button>
              }
            </p>
          }
        </div>
      }

      <div class="card">
        <h2>Goods per city <app-castle-info id="storage" /></h2>
        @for (c of cities(); track c.id) {
          <h3 class="row spread">
            <span>{{ c.name }}{{ c.role ? ' · ' + c.role : '' }}</span>
            <button type="button" class="link small" (click)="showCity(c.id)">Show</button>
          </h3>
          @for (g of c.goods; track g.id) {
            <div class="row bar-row" [class.full]="g.full">
              <span class="w">{{ g.name }}</span>
              <span class="bar"><i [style.width.%]="g.share * 100"></i></span>
              <span class="num"
                >{{ g.value }}<span class="muted">/{{ c.cap }}</span>
                @if (g.delta) {
                  <span [class]="g.delta > 0 ? 'good' : 'bad'">{{ signed(g.delta) }}</span>
                }
              </span>
            </div>
          } @empty {
            <p class="muted">Nothing stored yet (storage {{ c.cap }} of each good).</p>
          }
          <app-castle-city [id]="c.id" />
        } @empty {
          <p class="muted">No city yet.</p>
        }
        @if (flows().length > 0) {
          <details>
            <summary>Last turn’s goods</summary>
            @for (f of flows(); track $index) {
              <p [class]="'small ' + f.tone">{{ f.text }}</p>
            }
          </details>
        }
      </div>

      <div class="card">
        <h2>Army <app-castle-info id="army" /></h2>
        @for (g of army(); track g.id) {
          <p class="row spread">
            <span
              ><b>{{ g.n }}</b> · {{ g.mix }} <span class="muted">· {{ g.where }}</span></span
            >
            <button type="button" class="link small" (click)="ui.showTile(g.at)">Show</button>
          </p>
        } @empty {
          <p class="muted">No soldiers at home. A barracks in a city recruits them.</p>
        }
      </div>

      <div class="card">
        <h2>Around your land <app-castle-info id="world" /></h2>
        @for (p of places(); track p.at) {
          <p class="row spread">
            <span
              ><b>{{ p.name }}</b> <span class="muted">· {{ p.text }}</span></span
            >
            <button type="button" class="link small" (click)="ui.showTile(p.at)">Show</button>
          </p>
        } @empty {
          <p class="muted">Only fog so far. Send soldiers out to look around.</p>
        }
      </div>

      @if (nextEra(); as e) {
        <div class="card">
          <h2>Next: {{ e.name }} <app-castle-info id="eras" /></h2>
          @for (x of e.needs; track x.text) {
            <p [class.muted]="!x.done">{{ x.done ? '✓' : '·' }} {{ x.text }}</p>
          }
          <p class="muted">It brings {{ e.brings }}. The castles around follow some turns later.</p>
          <p class="row">
            <button type="button" class="small" [disabled]="!e.ready" (click)="advanceEra()">
              Begin the new era
            </button>
          </p>
        </div>
      }
    }
  `,
})
export class CastleKingdomComponent {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  private readonly storehouse = this.castle.content.pack.buildings.find((b) => b.storage > 0);

  readonly cities = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    const c = this.castle.content;
    const a = analysisOf(c, s);
    const change = this.castle.turnChange();
    return citiesByAge(s).map((city) => {
      const room = storageOf(c, s, city.id, a);
      const delta = change?.cities[city.id] ?? {};
      return {
        id: city.id,
        name: cap(cityName(this.castle, s, city.id)),
        role: city.role === undefined ? undefined : c.role(city.role)?.name.en,
        cap: room,
        goods: c.storedGoods
          .map((g) => {
            const value = city.goods[g.id] ?? 0;
            return {
              id: g.id,
              name: goodName(this.castle, g.id),
              value,
              share: room > 0 ? Math.min(1, value / room) : 0,
              full: room > 0 && value >= room * NEAR_FULL,
              delta: delta[g.id] ?? 0,
            };
          })
          .filter((g) => g.value > 0 || g.delta !== 0),
      };
    });
  });

  readonly warnings = computed<Warning[]>(() => {
    const s = this.castle.state();
    if (!s) return [];
    const c = this.castle.content;
    const a = analysisOf(c, s);
    const out: Warning[] = [];
    const lager = this.storehouse ? buildingName(this.castle, this.storehouse.id) : 'storehouse';
    for (const city of this.cities()) {
      const full = city.goods.filter((g) => g.full);
      if (full.length === 0) continue;
      out.push({
        text: `${city.name}: ${full.map((g) => g.name).join(', ')} almost full (${city.cap}). More is lost; ${lager} in the city stores more.`,
        fix: 'Show city',
        act: () => {
          this.showCity(city.id);
        },
      });
    }
    for (const w of this.castle.foodWarnings())
      out.push({ text: `${w} Pause some below, or bring food.` });
    for (const [k, t] of Object.entries(s.tiles)) {
      const wear = c.land(t.land)?.wear?.kind;
      if (wearStep(c, t) !== 3 || Object.keys(t.buildings).length === 0) continue;
      const maker = Object.values(t.buildings).find((b) => c.building(b.id)?.make);
      if (!maker) continue;
      out.push({
        text:
          wear === 'plough'
            ? 'A field needs ploughing: its farm waits.'
            : wear === 'regrow'
              ? 'A forest is cut down. Its woodcutter starts again when half of it is back.'
              : `${cap(buildingName(this.castle, maker.id))}: nothing left to dig. Take it down, and a workshop can stand there.`,
        fix: wear === 'plough' ? 'Plough' : 'Show tile',
        act: () => {
          if (wear === 'plough') void this.castle.plough(k);
          else this.ui.showTile(k);
        },
      });
    }
    for (const k of Object.keys(s.tiles)) {
      if (!isCut(c, s, k, a)) continue;
      const land = landName(this.castle, s.tiles[k]?.land ?? '');
      out.push({
        text: `A producer on ${land} has no road to a city: it delivers nothing.`,
        fix: 'Show tile',
        act: () => {
          this.ui.showTile(k);
        },
      });
    }
    for (const [land, h] of Object.entries(s.harvest)) {
      if (!h.open || h.refresh > s.turn) continue;
      out.push({
        text: `The ${landName(this.castle, land)} producers stand still until their word is refreshed.`,
        fix: 'Refresh',
        act: () => {
          void this.castle.refreshWord(land);
        },
      });
    }
    return out;
  });

  readonly flows = computed(() => {
    const s = this.castle.state();
    return s ? s.flows.map((f) => flowText(f, this.castle, s)) : [];
  });

  readonly army = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    const c = this.castle.content;
    const a = analysisOf(c, s);
    return s.groups.map((g) => {
      const t = s.tiles[g.at];
      const city = citiesAt(c, s, g.at, a)[0];
      return {
        id: g.id,
        at: g.at,
        n: soldiers(g.units),
        mix: Object.entries(g.units)
          .map(([u, n]) => `${n} ${unitName(this.castle, u)}`)
          .join(', '),
        where:
          t && city && isWalled(c, t)
            ? `in ${cityName(this.castle, s, city.id)}`
            : `in the open${g.moved ? ', moved' : ''}`,
      };
    });
  });

  /** The next era: what it needs, and what is there already. */
  readonly nextEra = computed(() => {
    this.castle.learnerVersion();
    const s = this.castle.state();
    const c = this.castle.content;
    const e = s && nextEra(c, s);
    if (!e) return undefined;
    const level = this.castle.core.level();
    const ups = upgradesOf(s);
    return {
      name: e.name[this.castle.theme.targetLang] ?? e.id,
      needs: [
        { text: `Your German at ${e.level} (now ${level})`, done: level >= e.level },
        {
          text: `${e.upgrades} building levels above the first (now ${ups})`,
          done: ups >= e.upgrades,
        },
        ...Object.entries(e.cost).map(([g, n]) => ({
          text: `${n} ${goodName(this.castle, g)} (now ${s.treasury[g] ?? 0})`,
          done: (s.treasury[g] ?? 0) >= n,
        })),
      ],
      brings: `new tiles with stone walls and one more plot, and room for ${e.storage} more of every good in each city`,
      ready: this.castle.errorOf({ type: 'advanceEra' }) === undefined,
    };
  });

  advanceEra(): void {
    this.castle.act({ type: 'advanceEra' });
  }

  /** Places the player has seen, nearest first. */
  readonly places = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    return placesNear(s, KEEP_KEY, Infinity).map((p) => ({
      at: p.at,
      name: castleName(this.castle, p.name),
      text: [
        p.known && PLACE_TEXT[p.known.kind],
        p.known && isStanding(p.known) ? defendersText(p) : '',
        p.known && p.known.turn < s.turn ? `seen turn ${p.known.turn}` : '',
      ]
        .filter((x) => x)
        .join(', '),
    }));
  });

  showCity(id: string): void {
    const s = this.castle.state();
    if (!s) return;
    const a = analysisOf(this.castle.content, s);
    const f = featureOfCity(s, a, id);
    const k = f === undefined ? undefined : [...(a.features[f]?.tiles ?? [])][0];
    if (k !== undefined) this.ui.showTile(k);
  }

  signed(n: number): string {
    return n > 0 ? `+${n}` : `${n}`;
  }
}
