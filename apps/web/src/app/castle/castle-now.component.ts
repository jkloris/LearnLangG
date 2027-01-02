import { Component, computed, inject } from '@angular/core';
import { etaOf, sighted, siegeOf, type Token } from '@sprachzoo/core';
import { CastleService } from './castle.service';
import { CastleHandComponent } from './castle-hand.component';
import { CastleInfoComponent } from './castle-guide.component';
import { goodName, landName, pct, placeText, sidesText, turnsText, word } from './castle-text';
import { CastleUi } from './castle-ui';

interface Coming {
  readonly at: number;
  readonly kind: 'raid' | 'raid2' | 'build' | 'learn';
  readonly text: string;
}

/** The Now tab: what to do this turn, the hand, and the next few turns. */
@Component({
  selector: 'app-castle-now',
  imports: [CastleHandComponent, CastleInfoComponent],
  template: `
    @if (castle.state(); as s) {
      <div class="card">
        <h2>
          Turn {{ s.turn }} · {{ castle.actionsLeft() }} of {{ castle.actionsMax() }} actions left
          <app-castle-info id="turn" />
        </h2>
        @if (castle.actionsLeft() <= 0) {
          <p class="fb major">
            <b>No actions left.</b>
            @if (moreActions()) {
              A practice session at {{ pctOf(bal.practicePass) }} gives one more.
            } @else {
              Tests and moving soldiers are still free.
            }
          </p>
        }
        <p class="row">
          <button
            type="button"
            [class.primary]="castle.actionsLeft() > 0"
            (click)="castle.tileTest()"
          >
            Tile test
          </button>
          <button
            type="button"
            [class.primary]="castle.actionsLeft() <= 0 && moreActions()"
            (click)="castle.practice()"
          >
            Practice{{ moreActions() ? ' (+1 action)' : '' }}
          </button>
        </p>
        @for (r of refreshDue(); track r) {
          <p class="row">
            <button type="button" class="small primary" (click)="castle.refreshWord(r)">
              Keep the {{ landOf(r) }} producers working (one word)
            </button>
            <app-castle-info id="refresh" />
          </p>
        }
        @for (x of s.sieges; track x.enemy) {
          <p class="fb major">
            A city is under siege.
            <button
              type="button"
              class="small"
              [class.primary]="!x.order"
              (click)="castle.siege.set(x.enemy)"
            >
              {{ x.order ? 'Show the siege' : 'Give this turn’s order' }}
            </button>
          </p>
        }
        @for (x of s.assaults; track x.place) {
          <p class="fb">
            Your siege: {{ placeOf(x.place) }}.
            <button
              type="button"
              class="small"
              [class.primary]="!x.order"
              (click)="castle.assault.set(x.place)"
            >
              {{ x.order ? 'Show the siege' : 'Give this turn’s order' }}
            </button>
          </p>
        }
        @if (s.rewards > 0) {
          <p class="tag ok">Victory! Choose your reward.</p>
        }
        @if (s.delayed.length > 0) {
          <p class="muted">
            At the end of the turn: {{ delayedText() }}. <app-castle-info id="orders" />
          </p>
        }
        @if (tokens(); as t) {
          <p class="muted small">Tokens: {{ t }} <app-castle-info id="tokens" /></p>
        }
      </div>

      <div class="card">
        <h2>
          Hand <span class="muted">({{ s.hand.length }} of {{ s.handMax }})</span>
          <app-castle-info id="tiles" />
        </h2>
        <app-castle-hand />
      </div>

      <div class="card">
        <h2>
          {{ wissenName }} <span class="muted">{{ wissen() }}</span>
          <app-castle-info id="wissen" />
        </h2>
        <p class="row">
          @for (b of shop; track b.token) {
            <button
              type="button"
              class="small"
              [disabled]="wissen() < b.price"
              [title]="b.hint"
              (click)="buy(b.token)"
            >
              {{ b.label }} · {{ b.price }}
            </button>
          }
        </p>
      </div>

      <div class="card">
        <h2>Coming up <app-castle-info id="raids" /></h2>
        @if (raidLine(); as r) {
          <p class="raidline">
            {{ r }}
            <button type="button" class="link" (click)="ui.show('log')">Report</button>
          </p>
        }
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
                ><b>{{ whenText(e.at) }}:</b> {{ e.text }}</span
              >
            </li>
          } @empty {
            <li class="muted">Nothing on the horizon.</li>
          }
        </ul>
      </div>
      <p class="row">
        <button type="button" class="link" (click)="ui.handbook.set('')">Handbook</button>
      </p>
    }
  `,
})
export class CastleNowComponent {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  readonly bal = this.castle.content.pack.balance;
  readonly pctOf = pct;

  readonly wissenName = goodName(this.castle, this.castle.content.pack.knowledge);
  readonly wissen = computed(
    () => this.castle.state()?.treasury[this.castle.content.pack.knowledge] ?? 0,
  );
  readonly shop: readonly { token: Token; label: string; price: number; hint: string }[] = [
    {
      token: 'reroll',
      label: 'Reroll token',
      price: this.bal.tokenPrice.reroll,
      hint: 'Swap a tile in your hand',
    },
    {
      token: 'choose',
      label: 'Choice token',
      price: this.bal.tokenPrice.choose,
      hint: 'Your next passed tile test offers three tiles',
    },
    {
      token: 'move',
      label: 'Move token',
      price: this.bal.tokenPrice.move,
      hint: 'Lift a placed tile back into your hand',
    },
  ];

  buy(token: Token): void {
    this.castle.act({ type: 'buyToken', token });
  }

  readonly moreActions = computed(() => (this.castle.state()?.extra ?? 0) < this.bal.extraActions);

  readonly tokens = computed(() => {
    const t = this.castle.state()?.tokens;
    if (!t) return '';
    return [
      t.move ? `${t.move} move` : '',
      t.reroll ? `${t.reroll} reroll` : '',
      t.choose ? `${t.choose} choice` : '',
    ]
      .filter((x) => x)
      .join(' · ');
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
          case 'upgrade':
            return 'a building reaches its next level';
          case 'goods':
            return `${o.amount} ${goodName(this.castle, o.good)} arrive`;
        }
      })
      .join(', ');
  });

  /** The nearest raid in one line; the German report is in the Log. */
  readonly raidLine = computed(() => {
    const s = this.castle.state();
    if (!s) return undefined;
    const c = this.castle.content;
    const coming = sighted(s).filter((e) => !siegeOf(s, e.id));
    const far = s.enemies.find((e) => e.vague)?.vague;
    const near = coming
      .map((e) => ({ e, eta: etaOf(c, s, e) }))
      .sort((a, b) => (a.eta ?? 99) - (b.eta ?? 99))[0];
    if (!near)
      return far
        ? `Raiders are coming from the ${sidesText(far)}. Nobody knows yet how many.`
        : undefined;
    const more = coming.length > 1 ? ` (${coming.length} raids)` : '';
    return near.eta === undefined
      ? `${near.e.strength} raiders, no way to reach you${more}.`
      : `${near.e.strength} raiders strike in ${turnsText(near.eta)}${more}. Red shading: their target; star: where they get in.`;
  });

  readonly coming = computed<Coming[]>(() => {
    const s = this.castle.state();
    if (!s) return [];
    const c = this.castle.content;
    const out: Coming[] = [];
    for (const e of sighted(s)) {
      if (siegeOf(s, e.id)) continue;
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
    for (const p of s.world.places) {
      if (p.work !== undefined)
        out.push({
          at: s.turn + p.work - 1,
          kind: 'build',
          text: `${placeText(this.castle, s, p.id)} is rebuilt, if your soldiers stay`,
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

  placeOf(id: string): string {
    const s = this.castle.state();
    return s ? placeText(this.castle, s, id) : '';
  }

  landOf(id: string): string {
    return landName(this.castle, id);
  }

  whenText(at: number): string {
    const turn = this.castle.state()?.turn ?? at;
    const d = at - turn;
    return d <= 0 ? 'This End turn' : d === 1 ? 'Next End turn' : `End of turn ${at}`;
  }
}
