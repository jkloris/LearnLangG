import { Component, computed, inject } from '@angular/core';
import {
  analysisOf,
  citiesAt,
  cityGroups,
  siegeOf,
  soldiers,
  tacticsFor,
  towerBonus,
  unitsOf,
  wallState,
  type DefenceTactic,
  type SiegePhase,
} from '@sprachzoo/core';
import { CastleService } from './castle.service';
import { CastleInfoComponent } from './castle-guide.component';
import { amounts, cap, cityName, pct, TACTIC_NAMES, unitName, wallText } from './castle-text';

const PHASES: readonly { id: SiegePhase; label: string }[] = [
  { id: 'approach', label: 'Approach' },
  { id: 'wall', label: 'At the wall' },
  { id: 'breach', label: 'Breach' },
];

/** A siege: what the watch reports (in German), and this turn's one order. */
@Component({
  selector: 'app-castle-siege',
  imports: [CastleInfoComponent],
  template: `
    @if (view(); as v) {
      <div class="overlay castle-overlay">
        <div
          class="dialog castle-dialog"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="v.title"
        >
          <div class="mhead">
            <h2>{{ v.title }} <app-castle-info id="siege" /></h2>
            <button type="button" (click)="castle.siege.set(undefined)">✕ Map</button>
          </div>
          <ol class="phases" aria-label="Phase">
            @for (p of v.phases; track p.id) {
              <li [class.now]="p.now" [class.past]="p.past">{{ p.label }}</li>
            }
          </ol>
          <p class="de">{{ v.report }}</p>
          <details>
            <summary>Translation</summary>
            {{ v.reportEn }}
          </details>
          <div class="army">
            <p><b>Defenders</b>: {{ v.ours }} ({{ v.mix }}){{ v.tower }}</p>
          </div>
          <div class="army">
            <p><b>Raiders</b>: {{ v.foe }} of {{ v.foeStart }} · they run at {{ v.flee }}</p>
            <span class="bar foe"><i [style.width.%]="v.foePct"></i></span>
          </div>
          @if (v.wall) {
            <p class="muted">The wall is {{ v.wall }}.</p>
          }
          @if (v.last) {
            <p class="muted small">{{ v.last }}</p>
          }
          @if (v.ordered) {
            <p class="fb ok">{{ v.ordered }}</p>
            <p class="row">
              <button type="button" class="primary" (click)="castle.siege.set(undefined)">
                Back to the map
              </button>
            </p>
          } @else {
            <p><b>Your order for this turn</b> (one, in German; no action needed):</p>
            <div class="tactics">
              @for (t of v.tactics; track t.id) {
                <button type="button" (click)="castle.tactic(v.enemy, t.id)">
                  <b>{{ t.name }}</b>
                  <small>{{ t.text }}</small>
                </button>
              }
            </div>
            <p class="muted small">
              What fits their plan matters most. Right German adds {{ right }}, a small slip
              {{ slip }}; a wrong sentence or no order: your soldiers hold their position. You can
              still move more soldiers into the city this turn.
            </p>
          }
        </div>
      </div>
    }
  `,
})
export class CastleSiegeComponent {
  readonly castle = inject(CastleService);
  private readonly bal = this.castle.content.pack.balance.siege;
  readonly right = pct(this.bal.right);
  readonly slip = pct(this.bal.slip);
  private readonly stones = amounts(this.castle, this.castle.content.pack.balance.wallRepair);

  private readonly texts: Readonly<Record<DefenceTactic, string>> = {
    shoot: 'Archers hit harder. Best while the raiders cross the open field.',
    push: 'Ladders fall, and the climbers with them. No use against anything else.',
    mend: `Close the holes as they are made (${this.stones}). Not fast enough against a ram.`,
    hold: 'Swordsmen fill the gap. Archers can hardly shoot there.',
    sally:
      'Swordsmen charge out. They burn a ram and scatter a camp, but it costs men, above all below ladders.',
  };

  readonly view = computed(() => {
    const s = this.castle.state();
    const id = this.castle.siege();
    if (!s || id === undefined || s.battle || this.castle.quiz() || this.castle.report())
      return undefined;
    const x = siegeOf(s, id);
    const enemy = s.enemies.find((e) => e.id === id);
    if (!x || !enemy) return undefined;
    const c = this.castle.content;
    const a = analysisOf(c, s);
    const tile = x.into ?? x.at;
    const units = unitsOf(cityGroups(c, s, tile, a));
    const city = citiesAt(c, s, tile, a)[0];
    const step = PHASES.findIndex((p) => p.id === x.phase);
    const text =
      c.pack.texts.siege[x.phase === 'wall' ? x.plan : x.phase][this.castle.core.level()];
    const last = x.log[0];
    const tower = towerBonus(c, s, tile, a);
    return {
      enemy: id,
      title: `Siege: ${cap(cityName(this.castle, s, city?.id))}`,
      phases: PHASES.filter((p) => !(p.id === 'wall' && x.into !== undefined)).map((p) => ({
        ...p,
        now: p.id === x.phase,
        past: PHASES.indexOf(p) < step,
      })),
      report: text[this.castle.theme.targetLang] ?? '',
      reportEn: text[this.castle.theme.baseLang] ?? '',
      ours: soldiers(units),
      mix: Object.entries(units)
        .map(([u, n]) => `${n} ${unitName(this.castle, u)}`)
        .join(', '),
      tower: tower > 0 ? ` · tower: archers +${pct(tower)}` : '',
      foe: enemy.strength,
      foeStart: x.start,
      foePct: (100 * enemy.strength) / x.start,
      flee: Math.floor(x.start * this.bal.flee),
      wall: x.into === undefined ? wallText(wallState(c, s, x.at, a)) : '',
      last: last
        ? `Last turn (${TACTIC_NAMES[last.tactic].toLowerCase()}): you lost ${last.lostOurs}, they lost ${last.lostFoe}.`
        : '',
      ordered: x.order
        ? x.order.tactic === 'stand'
          ? 'They did not understand the order: your soldiers hold their position this turn.'
          : `Ordered: ${TACTIC_NAMES[x.order.tactic]}. It happens at End turn.`
        : '',
      tactics: tacticsFor(c, s, x).map((t) => ({
        id: t,
        name: TACTIC_NAMES[t],
        text: this.texts[t],
      })),
    };
  });
}
