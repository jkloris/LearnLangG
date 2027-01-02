import { Component, computed, inject } from '@angular/core';
import {
  assaultOn,
  groupsAt,
  isStanding,
  placeAt,
  soldiers,
  squares,
  type CastleState,
  type Place,
  type PlaceKind,
} from '@sprachzoo/core';
import { conceptLabel } from '../presentation';
import { CastleInfoComponent } from './castle-guide.component';
import { defendersText, placesNear } from './castle-svg';
import { castleName, KIT_NAMES, PLACE_TEXT, TACTIC_NAMES, unitName } from './castle-text';
import { CastleService } from './castle.service';
import { CastleUi } from './castle-ui';

const ABOUT: Readonly<Record<PlaceKind, string>> = {
  castle: '',
  camp: 'Bandits live here. It has no wall: your army can storm it at once.',
  village: 'A neutral village. Its roads can join yours if the edges match.',
  ruin: 'What is left of a castle. Your land can grow up to it if the edges match.',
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
        @for (g of v.groups; track g.id) {
          <p>
            <b>Group of {{ g.n }}</b> · {{ g.mix }}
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
      groups,
    };
  });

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
