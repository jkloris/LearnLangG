import { Component, computed, inject } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import {
  candidates,
  isLegal,
  analysisOf,
  citiesByAge,
  etaOf,
  raidPlan,
  storageOf,
  featuresAt,
  type HandTile,
} from '@sprachzoo/core';
import { conceptLabel } from '../presentation';
import { CastleService } from './castle.service';
import { handTileSvg } from './castle-svg';
import {
  cityName,
  flowText,
  goodName,
  landName,
  pct,
  turnsText,
  wallText,
  word,
} from './castle-text';
import { CastleTileComponent } from './castle-tile.component';
import { CastleUi } from './castle-ui';

interface Coming {
  readonly at: number;
  readonly kind: 'raid' | 'raid2' | 'army' | 'build' | 'learn';
  readonly text: string;
}

/** The home side panel: the turn, the hand, the tile picked, raids, goods, German, chronicle. */
@Component({
  selector: 'app-castle-home',
  imports: [CastleTileComponent],
  template: `
    @if (castle.state(); as s) {
      <div class="card">
        <h2>Turn {{ s.turn }} · your move</h2>
        <p>
          Actions: <b>{{ castle.actionsLeft() }} of {{ castle.actionsMax() }}</b> left{{
            s.extra ? ' (+' + s.extra + ' earned)' : ''
          }}. Tests, practice and moving groups are free.
        </p>
        @if (castle.actionsLeft() <= 0) {
          <div class="fb major">
            <b>No actions left.</b> Placing, building, harvesting, repairing and recruiting wait for
            the next turn.
            @if (moreActions()) {
              A practice session at {{ pctOf(bal.practicePass) }} gives one more.
            }
          </div>
        }
        <p class="row">
          <button
            type="button"
            [class.primary]="castle.actionsLeft() > 0"
            (click)="castle.tileTest()"
          >
            Tile test: weak points
          </button>
          <button
            type="button"
            [class.primary]="castle.actionsLeft() <= 0 && moreActions()"
            (click)="castle.practice()"
          >
            Practice{{ moreActions() ? ' (+1 action)' : '' }}
          </button>
          <button
            type="button"
            [class.primary]="castle.actionsLeft() <= 0 && !moreActions()"
            [disabled]="!!s.battle"
            (click)="endTurn()"
          >
            End turn {{ s.turn }}
          </button>
        </p>
        @for (r of refreshDue(); track r) {
          <p class="row">
            <button type="button" class="small primary" (click)="castle.refreshWord(r)">
              Keep the {{ landOf(r) }} producers working (one word)
            </button>
          </p>
        }
        @if (s.rewards > 0) {
          <p class="tag ok">Victory! Choose your reward.</p>
        }
        @if (s.delayed.length > 0) {
          <p class="muted">At the end of the turn: {{ delayedText() }}.</p>
        }
        <p class="muted small">
          Tokens: {{ s.tokens.move }} move · {{ s.tokens.reroll }} reroll ·
          {{ s.tokens.choose }} choice
        </p>
        <details>
          <summary>How to play</summary>
          <p class="muted">
            Pass a tile test ({{ pctOf(bal.testPass) }}) to draw a tile. Pick it in your hand, turn
            it, and tap a gold square. Close cities before raids arrive: red dashes are gaps in the
            wall that let raiders straight in. Tap a tile, then “Open the tile” to build on its
            plots: producers go on matching land, deliver by road to a city gate and need their word
            refreshed now and then. A closed city can take a role: a trade town earns gold from its
            roads, a fortress has stronger walls, a monastery town brings Wissen. Orders are given
            in German: right, it happens now; a small slip, at the end of the turn; wrong, nothing
            happens and the action is kept. End turn lets the raiders move and brings in the goods.
          </p>
        </details>
      </div>

      <div class="card">
        <h2>
          Hand <span class="muted">({{ s.hand.length }} of {{ s.handMax }})</span>
        </h2>
        <div class="hand">
          @for (slot of slots(); track $index) {
            @if (slot; as t) {
              <button
                type="button"
                class="slot full"
                [class.sel]="ui.selHand() === $index"
                [attr.aria-label]="tileName(t)"
                [attr.aria-pressed]="ui.selHand() === $index"
                (click)="pick($index, t)"
                [innerHTML]="tileHtml(t, ui.selHand() === $index ? ui.rot() : t.rot)"
              ></button>
            } @else {
              <span class="slot" aria-label="Empty slot"></span>
            }
          }
        </div>
        @if (selected(); as t) {
          <p>{{ tileName(t) }}. Gold squares fit as turned; faint ones once turned.</p>
        } @else {
          <p class="muted">
            {{
              s.hand.length > 0
                ? 'Pick a tile to place it. Placing uses an action.'
                : 'Pass a tile test to draw a tile.'
            }}
          </p>
        }
        <p class="row">
          <button
            type="button"
            class="small"
            [disabled]="ui.selHand() === undefined"
            (click)="ui.rotate()"
          >
            Rotate (R)
          </button>
          <button
            type="button"
            class="small"
            [disabled]="ui.selHand() === undefined || s.tokens.reroll <= 0"
            (click)="reroll()"
          >
            Reroll ({{ s.tokens.reroll }})
          </button>
        </p>
      </div>

      @if (ui.selTile()) {
        <app-castle-tile />
      } @else {
        <div class="card"><p class="muted">Tap a tile on the map to see it and act on it.</p></div>
      }

      <div class="card">
        <h2>Coming up</h2>
        <div class="track" aria-hidden="true">
          @for (d of track(); track d.turn) {
            <div [class.now]="d.turn === s.turn">
              <b>{{ d.turn === s.turn ? 'Now' : 'T' + d.turn }}</b>
              @for (e of d.events; track $index) {
                <span class="dot" [class]="'dot k-' + e.kind" [title]="e.text"></span>
              }
            </div>
          }
        </div>
        <ul class="evs">
          @for (e of coming(); track $index) {
            <li>
              <span class="dot" [class]="'dot k-' + e.kind"></span>
              <span
                ><b>{{ whenText(e.at) }}</b
                >: {{ e.text }}</span
              >
            </li>
          } @empty {
            <li class="muted">Nothing on the horizon.</li>
          }
        </ul>
      </div>

      <div class="card">
        <h2>Raids</h2>
        @for (r of raids(); track r.id) {
          <p class="de">{{ r.text }}</p>
          <details>
            <summary>Translation</summary>
            {{ r.textEn }}
          </details>
          @if (r.letter) {
            <p class="de letter">{{ r.letter }}</p>
            <details>
              <summary>Translation</summary>
              {{ r.letterEn }}
            </details>
          }
          <p class="muted">{{ r.info }}</p>
        } @empty {
          <p class="muted">
            No raid right now{{
              s.turn < s.quietUntil ? ' (quiet until turn ' + s.quietUntil + ')' : ''
            }}.
          </p>
        }
      </div>

      <div class="card">
        <h2>Stockpile</h2>
        @for (c of cities(); track c.id) {
          <h3>{{ c.name }}{{ c.role ? ' · ' + c.role : '' }}</h3>
          <p class="goods">
            @for (g of c.goods; track g.id) {
              <span class="chip-light" [class.full]="g.value >= c.cap"
                >{{ g.name }} <b>{{ g.value }}</b><span class="muted">/{{ c.cap }}</span></span
              >
            } @empty {
              <span class="muted">Nothing stored yet.</span>
            }
          </p>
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
        <h2>Your German</h2>
        <p class="muted">
          Shared with the zoo; what counts here is what you have shown in the castle. Weakest words:
        </p>
        @for (w of weakWords(); track w.id) {
          <div class="row bar-row">
            <span class="w">{{ w.name }}</span><span class="bar"
              ><i [style.width.%]="w.m * 100"></i></span
            ><span class="muted">{{ pctOf(w.m) }}</span>
          </div>
        }
        @if (fromZoo().length > 0) {
          <p class="muted">Known from the zoo, not yet shown here:</p>
          <p>
            @for (w of fromZoo(); track w.id) {
              <span class="tag zoo">{{ w.name }}</span>
            }
          </p>
          <p class="row">
            <button type="button" class="small" (click)="proveZoo()">
              Prove it ({{ fromZoo().length }} words)
            </button>
          </p>
        }
        <p class="muted">Grammar (castle / shared):</p>
        @for (g of grammar(); track g.concept) {
          <div class="row bar-row">
            <span class="w">{{ g.label }}</span>
            <span class="bar"><i [style.width.%]="g.proven * 100"></i></span>
            <span class="muted">{{ pctOf(g.proven) }} / {{ pctOf(g.shared) }}</span>
          </div>
        }
      </div>

      <div class="card">
        <h2>Chronik</h2>
        @for (c of s.chronicle.slice(0, 6); track $index) {
          <p class="de">{{ c[castle.theme.targetLang] }}</p>
        } @empty {
          <p class="muted">Written after each turn.</p>
        }
        @if (s.chronicle.length > 0) {
          <details>
            <summary>Translation</summary>
            @for (c of s.chronicle.slice(0, 6); track $index) {
              <p class="muted">{{ c[castle.theme.baseLang] }}</p>
            }
          </details>
        }
      </div>

      <div class="card">
        <h2>News</h2>
        <ul class="log">
          @for (f of castle.feed(); track f.id) {
            <li [class]="f.tone">
              <small>T{{ f.turn }}</small> {{ f.text }}
            </li>
          } @empty {
            <li class="muted">Nothing yet.</li>
          }
        </ul>
      </div>
    }
  `,
})
export class CastleHomeComponent {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  private readonly sanitizer = inject(DomSanitizer);
  readonly bal = this.castle.content.pack.balance;
  readonly pctOf = pct;
  private readonly tileCache = new Map<string, SafeHtml>();

  readonly moreActions = computed(() => (this.castle.state()?.extra ?? 0) < this.bal.extraActions);

  readonly slots = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    const n = Math.max(s.handMax, s.hand.length);
    return Array.from({ length: n }, (_, i) => s.hand[i]);
  });

  readonly selected = computed(() => {
    const i = this.ui.selHand();
    return i === undefined ? undefined : this.castle.state()?.hand[i];
  });

  readonly refreshDue = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    return Object.entries(s.harvest)
      .filter(([, h]) => h.open && h.refresh <= s.turn)
      .map(([land]) => land);
  });

  readonly delayedText = computed(() => {
    const s = this.castle.state();
    if (!s) return '';
    return s.delayed
      .map((o) => {
        switch (o.kind) {
          case 'build':
            return `${word(this.castle.theme, this.castle.content.building(o.building)?.itemId ?? o.building)} is finished`;
          case 'repair':
            return 'a repair';
          case 'wall':
            return 'a wall is repaired';
          case 'recruit':
            return 'recruits join';
          case 'role':
            return 'a city takes its role';
        }
      })
      .join(', ');
  });

  readonly coming = computed<Coming[]>(() => {
    const s = this.castle.state();
    if (!s) return [];
    const c = this.castle.content;
    const out: Coming[] = [];
    for (const e of s.enemies) {
      const eta = etaOf(c, s, e);
      if (eta !== undefined) {
        out.push({
          at: s.turn + eta - 1,
          kind: 'raid',
          text: `${e.strength} raiders reach their target`,
        });
      }
    }
    if (s.enemies.length === 0) {
      out.push({
        at: Math.max(s.nextRaid, s.quietUntil, s.turn),
        kind: 'raid2',
        text: 'a new raid may set out',
      });
    }
    if (s.delayed.length > 0) {
      out.push({ at: s.turn, kind: 'build', text: `orders done: ${this.delayedText()}` });
    }
    for (const [land, h] of Object.entries(s.harvest)) {
      if (h.open && h.refresh > s.turn) {
        out.push({
          at: h.refresh,
          kind: 'learn',
          text: `the ${landName(this.castle, land)} producers need their word again`,
        });
      }
    }
    const ex = s.rival.expedition;
    if (ex) {
      const castle = c.castle(ex.castle);
      if (ex.back !== undefined)
        out.push({ at: s.turn + ex.back - 1, kind: 'army', text: 'your army is home' });
      else if (castle && !ex.atWalls) {
        const left = Math.ceil((castle.path.length - ex.step) / this.bal.march);
        out.push({ at: s.turn + left - 1, kind: 'army', text: `your army reaches ${castle.name}` });
      }
    }
    return out.filter((e) => e.at < s.turn + 8).sort((a, b) => a.at - b.at);
  });

  readonly track = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    const ev = this.coming();
    return Array.from({ length: 8 }, (_, i) => ({
      turn: s.turn + i,
      events: ev.filter((e) => e.at === s.turn + i),
    }));
  });

  readonly raids = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    const c = this.castle.content;
    const t = this.castle.theme.targetLang;
    const b = this.castle.theme.baseLang;
    const a = analysisOf(c, s);
    return s.enemies.map((e) => {
      const eta = etaOf(c, s, e);
      const plan = raidPlan(c, s, e.at, e.target);
      const f = featuresAt(c.tileTypes, s.tiles, e.target, 'C', a)[0];
      const size = f === undefined ? 0 : (a.features[f]?.size ?? 0);
      const isKeep = f !== undefined && (a.features[f]?.tiles.has('0,0') ?? false);
      const how = !plan
        ? 'They have no way in.'
        : plan.type === 'gap'
          ? 'They will walk in through an open gap (the yellow star): close it, or keep swordsmen in the city.'
          : `They will batter the ${wallText(s.tiles[plan.at]?.wall ?? 0)} wall at the yellow star.`;
      return {
        id: e.id,
        text: e.text[t] ?? '',
        textEn: e.text[b] ?? '',
        letter: e.letter[t],
        letterEn: e.letter[b] ?? '',
        info: `${e.strength} raiders, ${eta !== undefined ? `${turnsText(eta)} away` : 'no way to reach you'}. Target: the ${isKeep ? 'keep city' : 'city'} shaded red (${size} tile${size === 1 ? '' : 's'}). ${how} The arrow shows their next move.`,
      };
    });
  });

  readonly cities = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    const c = this.castle.content;
    const a = analysisOf(c, s);
    return citiesByAge(s).map((city) => ({
      id: city.id,
      name: capital(cityName(this.castle, s, city.id)),
      role: city.role === undefined ? undefined : c.role(city.role)?.name.en,
      cap: storageOf(c, s, city.id, a),
      goods: c.storedGoods
        .map((g) => ({ id: g.id, name: goodName(this.castle, g.id), value: city.goods[g.id] ?? 0 }))
        .filter((g) => g.value > 0),
    }));
  });

  readonly flows = computed(() => {
    const s = this.castle.state();
    return s ? s.flows.map((f) => flowText(f, this.castle, s)) : [];
  });

  private readonly words = computed(() => {
    this.castle.learnerVersion();
    if (!this.castle.state()) return [];
    const core = this.castle.core;
    return this.castle.theme.items
      .words()
      .map((w) => ({ id: w.id, name: w.lemma, ...core.wordStatus(w.id) }));
  });

  readonly weakWords = computed(() =>
    this.words()
      .filter((w) => w.proven > 0)
      .sort((a, b) => a.proven - b.proven)
      .slice(0, 5)
      .map((w) => ({ id: w.id, name: w.name, m: w.proven })),
  );

  readonly fromZoo = computed(() => {
    this.castle.learnerVersion();
    if (!this.castle.state()) return [];
    const unproven = new Set(this.castle.core.unproven(this.words().map((w) => w.id)));
    return this.words()
      .filter((w) => unproven.has(w.id))
      .slice(0, 12);
  });

  readonly grammar = computed(() => {
    this.castle.learnerVersion();
    if (!this.castle.state()) return [];
    const tutor = this.castle.core.tutor;
    const concepts = [...new Set(this.castle.theme.pack.drills.map((d) => d.concept))];
    return concepts.map((concept) => ({
      concept,
      label: conceptLabel(concept, this.castle.theme),
      proven: tutor.provenGrammarSkill(concept),
      shared: tutor.grammarSkill(concept),
    }));
  });

  landOf(id: string): string {
    return landName(this.castle, id);
  }

  tileName(t: HandTile): string {
    const ty = this.castle.content.tileType(t.type);
    const land = this.castle.content.land(t.land);
    return `${ty?.name.en ?? t.type}${land ? `, ${land.name.en}` : ''}`;
  }

  /** Picks a hand tile, turned the first way that fits somewhere. */
  pick(i: number, t: HandTile): void {
    const s = this.castle.state();
    const types = this.castle.content.tileTypes;
    const spots = s ? candidates(s.tiles) : [];
    const rot =
      [0, 1, 2, 3]
        .map((r) => (t.rot + r) % 4)
        .find((r) => spots.some((k) => s && isLegal(types, s.tiles, { ...t, rot: r }, k))) ?? t.rot;
    this.ui.pickHand(i, rot);
  }

  tileHtml(t: HandTile, rot: number): SafeHtml {
    const k = `${t.type}|${rot}|${t.land}`;
    let html = this.tileCache.get(k);
    if (!html) {
      // Our own markup, drawn from the game's content.
      html = this.sanitizer.bypassSecurityTrustHtml(
        handTileSvg(this.castle.content, { ...t, rot }, 64),
      );
      this.tileCache.set(k, html);
    }
    return html;
  }

  whenText(at: number): string {
    const turn = this.castle.state()?.turn ?? at;
    const d = at - turn;
    return d <= 0 ? 'This End turn' : d === 1 ? 'Next End turn' : `End of turn ${at}`;
  }

  reroll(): void {
    const i = this.ui.selHand();
    if (i === undefined) return;
    const r = this.castle.act({ type: 'reroll', index: i });
    if (r.ok) this.ui.rot.set(r.state.hand[i]?.rot ?? 0);
  }

  endTurn(): void {
    this.ui.cancel();
    this.castle.endTurn();
  }

  proveZoo(): void {
    void this.castle.prove(
      this.fromZoo().map((w) => w.id),
      'words from the zoo',
    );
  }
}

function capital(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}
