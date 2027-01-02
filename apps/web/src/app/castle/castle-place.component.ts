import { Component, computed, inject } from '@angular/core';
import {
  assaultOn,
  cartTurns,
  groupsAt,
  isStanding,
  offerOf,
  placeAt,
  rebuildLacks,
  soldiers,
  squares,
  villageCity,
  type CartGoal,
  type CastleState,
  type Place,
  type PlaceKind,
} from '@sprachzoo/core';
import { conceptLabel } from '../presentation';
import { CastleInfoComponent } from './castle-guide.component';
import { defendersText, placesNear } from './castle-svg';
import {
  amounts,
  castleName,
  cityName,
  goodName,
  KIT_NAMES,
  PLACE_TEXT,
  TACTIC_NAMES,
  turnsText,
  unitName,
} from './castle-text';
import { CastleService } from './castle.service';
import { CastleUi } from './castle-ui';

const ABOUT: Readonly<Record<PlaceKind, string>> = {
  castle: '',
  camp: 'Bandits live here and raid your land until you drive them out. It has no wall: your army can storm it at once.',
  village:
    'A neutral village. Its roads can join yours if the edges match; then you can talk to its people and trade.',
  ruin: 'What is left of a castle. Left empty, it may be taken by bandits or a new lord. Soldiers who hold it can rebuild it as a city of yours.',
};

/** The sheet for a square without a tile: a castle, village, ruin or camp, and our groups out there. */
@Component({
  selector: 'app-castle-place',
  imports: [CastleInfoComponent],
  template: `
    @if (view(); as v) {
      <div class="tilesheet">
        <div class="sheet-head">
          <h2>{{ v.title }}</h2>
          <button type="button" class="x" aria-label="Close" (click)="ui.selTile.set(undefined)">
            ✕
          </button>
        </div>
        @if (v.place; as p) {
          <p class="facts">{{ p.facts }} <app-castle-info id="world" /></p>
          @if (p.about) {
            <p class="muted">{{ p.about }}</p>
          }
          @if (p.weak) {
            <p>
              <b>Weak spot:</b> {{ p.weak }} works much better here.
              <span class="muted">“{{ p.report }}”</span>
            </p>
          }
          @if (p.standing) {
            <p class="row acts">
              @if (p.siege) {
                <button type="button" class="primary" (click)="castle.assault.set(p.id)">
                  Open the siege
                </button>
              } @else {
                @for (g of p.besiegers; track g.id) {
                  <button type="button" class="primary" (click)="castle.besiege(g.id, p.id)">
                    Besiege with {{ g.n }} soldiers
                  </button>
                }
              }
              @if (p.scout) {
                <button type="button" (click)="castle.scout(p.id)">Scout (read the report)</button>
                <app-castle-info id="scouting" />
              }
            </p>
            @if (p.hint) {
              <p class="muted small">{{ p.hint }} <app-castle-info id="assault" /></p>
            }
          }
        }
        @if (v.village; as x) {
          <p>{{ x.text }} <app-castle-info id="villages" /></p>
          @if (x.button) {
            <p class="row acts">
              <button
                type="button"
                class="primary"
                [disabled]="x.off"
                (click)="x.swap ? castle.act({ type: 'barter', place: x.id }) : castle.talk(x.id)"
              >
                {{ x.button }}
              </button>
            </p>
          }
        }
        @if (v.ruin; as r) {
          @if (r.text2) {
            <p class="row acts">
              <button
                type="button"
                class="primary"
                [disabled]="r.misread"
                (click)="castle.search(r.id)"
              >
                {{ r.text2 }}
              </button>
            </p>
          }
          <p><b>Rebuild it:</b> {{ r.text }} <app-castle-info id="ruins" /></p>
          <p class="row acts">
            @if (r.ready) {
              <button
                type="button"
                class="primary"
                [class.noact]="castle.actionsLeft() <= 0"
                (click)="castle.rebuild(r.id)"
              >
                Rebuild · 1 action
              </button>
            }
            @for (x of r.carts; track x.good) {
              <button
                type="button"
                [class.noact]="castle.actionsLeft() <= 0"
                (click)="castle.cart(x.from, x.good, x.amount, { place: r.id })"
              >
                Send {{ x.text }} · 1 action
              </button>
            }
          </p>
        }
        @for (g of v.groups; track g.id) {
          <p>
            <b>Group of {{ g.n }}</b> · {{ g.mix }} ·
            <span [class.bad]="g.short">{{ g.food }}</span> <app-castle-info id="supplies" />
          </p>
          <p class="row acts">
            <button
              type="button"
              [class.dark]="ui.selGroup() === g.id"
              [disabled]="g.moved"
              (click)="move(g.id)"
            >
              {{ g.moved ? 'Moved' : ui.selGroup() === g.id ? 'Cancel move' : 'Move' }}
            </button>
            <button
              type="button"
              class="small"
              [disabled]="g.n < 2"
              (click)="ui.splitting.set(g.id)"
            >
              Split
            </button>
            @if (g.cart; as x) {
              <button
                type="button"
                class="small"
                [class.noact]="castle.actionsLeft() <= 0"
                (click)="castle.cart(x.from, x.good, x.amount, { group: g.id })"
              >
                Send {{ x.text }} · 1 action
              </button>
            }
            @for (p of g.near; track p.id) {
              @if (p.siege) {
                <button type="button" class="primary" (click)="castle.assault.set(p.id)">
                  Siege of {{ p.name }}
                </button>
              } @else if (p.beside) {
                <button type="button" class="primary" (click)="castle.besiege(g.id, p.id)">
                  Besiege {{ p.name }}
                </button>
              }
              @if (p.scout) {
                <button type="button" (click)="castle.scout(p.id)">Scout {{ p.name }}</button>
              }
            }
          </p>
        }
        @if (v.groups.length > 1) {
          <p class="row">
            <button type="button" class="small" (click)="merge()">
              Join the {{ v.groups.length }} groups
            </button>
          </p>
        }
      </div>
    }
  `,
})
export class CastlePlaceComponent {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  private readonly bal = this.castle.content.pack.balance;

  readonly view = computed(() => {
    const s = this.castle.state();
    const k = this.ui.selTile();
    if (!s || k === undefined || s.tiles[k]) return undefined;
    const p = placeAt(s, k);
    const groups = groupsAt(s, k).map((g) => ({
      id: g.id,
      n: soldiers(g.units),
      moved: g.moved,
      mix:
        Object.entries(g.units)
          .map(([u, n]) => `${n} ${unitName(this.castle, u)}`)
          .join(', ') + (g.kit ?? []).map((kit) => `, with ${KIT_NAMES[kit]}`).join(''),
      food:
        g.hungry !== undefined
          ? 'hungry: it fights worse'
          : `food for ${turnsText(g.food ?? this.bal.armyFood)}`,
      short: g.hungry !== undefined || (g.food ?? this.bal.armyFood) <= 1,
      cart:
        g.food === undefined && g.hungry === undefined
          ? undefined
          : this.load(
              s,
              this.castle.content.pack.food,
              Math.ceil(soldiers(g.units) / this.bal.soldiersPerFood) * this.bal.armyFood,
              { group: g.id },
            ),
      near: placesNear(s, k, 2)
        .filter((x) => isStanding(x))
        .map((x) => ({
          id: x.id,
          name: castleName(this.castle, x.name),
          beside: squares(x.at, k) === 1,
          siege: assaultOn(s, x.id) !== undefined,
          scout: this.canScout(s, x),
        })),
    }));
    if (!p?.known && groups.length === 0) return undefined;
    return {
      title: p?.known ? castleName(this.castle, p.name) : 'Wilderness',
      place: p?.known ? this.placeInfo(s, p) : undefined,
      village: p?.kind === 'village' && p.known ? this.villageInfo(s, p) : undefined,
      ruin: p?.kind === 'ruin' && groups.length > 0 ? this.ruinInfo(s, p) : undefined,
      groups,
    };
  });

  /** What the quickest city could send of the first of these goods it has. */
  private load(s: CastleState, goods: readonly string[], want: number, goal: CartGoal) {
    const c = this.castle.content;
    for (const good of goods) {
      const best = Object.values(s.cities)
        .filter((x) => (x.goods[good] ?? 0) >= 2)
        .map((x) => ({
          from: x.id,
          amount: Math.max(2, Math.min(20, want, x.goods[good] ?? 0)),
          turns: cartTurns(c, s, x.id, goal) ?? Infinity,
        }))
        .filter((x) => x.turns < Infinity)
        .sort((x, y) => y.amount - x.amount || x.turns - y.turns)[0];
      if (!best) continue;
      return {
        ...best,
        good,
        text: `${best.amount} ${goodName(this.castle, good)} from ${cityName(this.castle, s, best.from)} (${turnsText(best.turns)})`,
      };
    }
    return undefined;
  }

  /** A village: how to start its trade, or what it swaps. */
  private villageInfo(s: CastleState, p: Place) {
    const c = this.castle.content;
    const city = villageCity(c, s, p);
    const offer = offerOf(c, p);
    const say = (x: { good: string; amount: number }): string =>
      `${x.amount} ${goodName(this.castle, x.good)}`;
    if (city === undefined)
      return {
        id: p.id,
        text: offer
          ? 'The road to it is broken: no trade until one of your roads reaches it again.'
          : 'Lead a road from one of your cities to one of its roads. Then you can talk to its people.',
        button: '',
        off: true,
        swap: false,
      };
    if (!offer) {
      const later = p.misread === s.turn;
      return {
        id: p.id,
        text: 'Your road reaches the village. A short conversation in German opens its trade.',
        button: later ? 'Talk again next turn' : 'Talk to the people',
        off: later,
        swap: false,
      };
    }
    const done = p.traded === s.turn;
    const have = s.cities[city]?.goods[offer.wants.good] ?? 0;
    return {
      id: p.id,
      text: `Once a turn it gives ${say(offer.gives)} for ${say(offer.wants)} from ${cityName(this.castle, s, city)} (${have} there).`,
      button: done ? 'Swapped this turn' : `Give ${say(offer.wants)}, get ${say(offer.gives)}`,
      off: done || have < offer.wants.amount,
      swap: true,
    };
  }

  private ruinInfo(s: CastleState, p: Place) {
    const lacks = rebuildLacks(this.castle.content, p);
    const ready = Object.keys(lacks).length === 0;
    const store = amounts(this.castle, p.store ?? {});
    const coming = s.carts.filter((x) => x.to === p.at && x.group === undefined);
    for (const x of coming) lacks[x.good] = (lacks[x.good] ?? 0) - x.amount;
    return {
      id: p.id,
      ready: ready && p.work === undefined,
      misread: p.misread === s.turn,
      text2: p.searched
        ? ''
        : p.misread === s.turn
          ? 'Read the old text again next turn'
          : 'Read the old text you found',
      text:
        p.work !== undefined
          ? `work goes on, ready in ${turnsText(p.work)}. Your soldiers must stay.`
          : ready
            ? `everything is here. It takes ${turnsText(this.bal.rebuildTurns)}, and your soldiers must stay.`
            : `it needs ${amounts(this.castle, this.bal.rebuildCost)}, brought by cart. Here: ${store}${coming.length > 0 ? `; on the way: ${coming.map((x) => `${x.amount} ${goodName(this.castle, x.good)}`).join(', ')}` : ''}.`,
      carts:
        p.work !== undefined
          ? []
          : Object.entries(lacks)
              .filter(([, n]) => n > 0)
              .map(([good, n]) => this.load(s, [good], n, { place: p.id }))
              .filter((x) => x !== undefined),
    };
  }

  private canScout(s: CastleState, p: Place): boolean {
    return (
      p.kind === 'castle' &&
      !p.scouted &&
      p.misread !== s.turn &&
      s.groups.some((g) => squares(g.at, p.at) <= 2)
    );
  }

  private placeInfo(s: CastleState, p: Place) {
    const known = p.known;
    const c = this.castle.content;
    const kind = known?.kind ?? p.kind;
    const standing = isStanding({ kind });
    const now = known?.turn === s.turn;
    const report = p.scouted ? c.report(p.report) : undefined;
    const besiegers = isStanding(p)
      ? s.groups
          .filter((g) => squares(g.at, p.at) === 1)
          .map((g) => ({ id: g.id, n: soldiers(g.units) }))
      : [];
    return {
      id: p.id,
      facts: [
        PLACE_TEXT[kind],
        standing ? defendersText(p) : '',
        standing
          ? `German ${p.level}: ${conceptLabel(c.pack.world.topics[p.level], this.castle.theme)}`
          : '',
        now ? 'in sight' : `last seen in turn ${known?.turn ?? 0}`,
      ]
        .filter((x) => x)
        .join(' · '),
      about: ABOUT[kind],
      standing,
      weak: report ? TACTIC_NAMES[report.weak] : '',
      report: report?.text[this.castle.theme.targetLang] ?? '',
      siege: assaultOn(s, p.id) !== undefined,
      besiegers,
      scout: this.canScout(s, p),
      hint:
        besiegers.length > 0
          ? ''
          : 'Move soldiers within 2 squares to scout it, and right beside it to besiege it. Ladders or a ram are built in a city before they leave.',
    };
  }

  move(id: number): void {
    this.ui.selHand.set(undefined);
    this.ui.selGroup.set(this.ui.selGroup() === id ? undefined : id);
  }

  merge(): void {
    const at = this.ui.selTile();
    if (at !== undefined) this.castle.act({ type: 'merge', at });
  }
}
