import { Component, computed, inject } from '@angular/core';
import {
  assaultOn,
  attacksFor,
  groupsAt,
  placeById,
  soldiers,
  toughness,
  unitsOf,
  type AttackTactic,
  type SiegePhase,
} from '@sprachzoo/core';
import { CastleInfoComponent } from './castle-guide.component';
import { castleName, pct, STANCE_TEXT, TACTIC_NAMES, unitName } from './castle-text';
import { CastleService } from './castle.service';

const PHASES: readonly { id: SiegePhase; label: string }[] = [
  { id: 'approach', label: 'Approach' },
  { id: 'wall', label: 'At the wall' },
  { id: 'breach', label: 'Breach' },
];

const TEXTS: Readonly<Record<AttackTactic, string>> = {
  advance: 'Walk up to the wall behind your shields: fewer are hit by arrows.',
  cover: 'Your archers shoot. Best while theirs stand on the wall.',
  climb: 'Over the wall with ladders. Best while they are mending or tired; costly otherwise.',
  ram: 'Breaks the gate fast. Wasted in part while they are mending.',
  batter: 'Swordsmen hack at the wall. Slow, and no use while they are mending.',
  starve: 'Stay back and wait. Few losses, but it takes long; best when their food is short.',
  storm: 'Everyone through the breach.',
};

/** Our siege of a castle or camp: the report (in German), and this turn's one order. */
@Component({
  selector: 'app-castle-assault',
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
            <h2>{{ v.title }} <app-castle-info id="assault" /></h2>
            <button type="button" (click)="castle.assault.set(undefined)">✕ Map</button>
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
            <p><b>Your army</b>: {{ v.ours }} ({{ v.mix }})</p>
          </div>
          <div class="army">
            <p>
              <b>Defenders</b>: {{ v.foe }} of {{ v.foeStart }} · they give up at {{ v.giveUp }}
            </p>
            <span class="bar foe"><i [style.width.%]="v.foePct"></i></span>
          </div>
          @if (v.wall) {
            <p class="muted">{{ v.wall }}</p>
          }
          @if (v.weak) {
            <p class="muted">Weak spot found by your scout: {{ v.weak }}.</p>
          }
          @if (v.last) {
            <p class="muted small">{{ v.last }}</p>
          }
          @if (v.ordered) {
            <p class="fb ok">{{ v.ordered }}</p>
            <p class="row">
              <button type="button" class="primary" (click)="castle.assault.set(undefined)">
                Back to the map
              </button>
            </p>
          } @else {
            <p><b>Your order for this turn</b> (one, in German {{ v.level }}; no action needed):</p>
            <div class="tactics">
              @for (t of v.tactics; track t.id) {
                <button type="button" (click)="castle.attack(v.place, t.id)">
                  <b>{{ t.name }}</b>
                  <small>{{ t.text }}</small>
                </button>
              }
            </div>
            <p class="muted small">
              What fits the report matters most. Right German adds {{ right }}, a small slip
              {{ slip }}; a wrong sentence or no order: your army only holds its position.
            </p>
            <p class="row">
              <button type="button" class="link" (click)="retreat(v.place)">Break off</button>
            </p>
          }
        </div>
      </div>
    }
  `,
})
export class CastleAssaultComponent {
  readonly castle = inject(CastleService);
  private readonly bal = this.castle.content.pack.balance.siege;
  readonly right = pct(this.bal.right);
  readonly slip = pct(this.bal.slip);

  readonly view = computed(() => {
    const s = this.castle.state();
    const id = this.castle.assault();
    if (!s || id === undefined || s.battle || this.castle.siege() !== undefined) return undefined;
    if (this.castle.quiz() || this.castle.report()) return undefined;
    const x = assaultOn(s, id);
    const p = placeById(s, id);
    if (!x || !p) return undefined;
    const c = this.castle.content;
    const units = unitsOf(groupsAt(s, x.from));
    const text = c.pack.texts.assault[x.phase === 'wall' ? x.stance : x.phase][p.level];
    const step = PHASES.findIndex((q) => q.id === x.phase);
    const last = x.log[0];
    const wall = toughness(p);
    const weak = p.scouted ? c.report(p.report)?.weak : undefined;
    return {
      place: id,
      level: p.level,
      title: `Siege of ${castleName(this.castle, p.name)}`,
      phases: PHASES.filter((q) => q.id !== 'wall' || wall > 0).map((q) => ({
        ...q,
        now: q.id === x.phase,
        past: PHASES.indexOf(q) < step,
      })),
      report: text[this.castle.theme.targetLang] ?? '',
      reportEn: text[this.castle.theme.baseLang] ?? '',
      ours: soldiers(units),
      mix: Object.entries(units)
        .map(([u, n]) => `${n} ${unitName(this.castle, u)}`)
        .join(', '),
      foe: p.garrison,
      foeStart: x.start,
      foePct: (100 * p.garrison) / x.start,
      giveUp: Math.floor(x.start * this.bal.surrender),
      wall: wall > 0 && x.phase !== 'breach' ? `The wall: ${p.wall} of ${wall} steps broken.` : '',
      weak: weak ? TACTIC_NAMES[weak] : '',
      last: last
        ? `Last turn (${TACTIC_NAMES[last.tactic].toLowerCase()}${last.phase === 'wall' ? `; defenders: ${STANCE_TEXT[last.stance]}` : ''}): you lost ${last.lostOurs}, they lost ${last.lostFoe}.`
        : '',
      ordered: x.order
        ? x.order.tactic === 'stand'
          ? 'They did not understand the order: your army holds its position this turn.'
          : `Ordered: ${TACTIC_NAMES[x.order.tactic]}. It happens at End turn.`
        : '',
      tactics: attacksFor(c, s, x).map((t) => ({
        id: t,
        name: TACTIC_NAMES[t],
        text: TEXTS[t],
      })),
    };
  });

  retreat(place: string): void {
    this.castle.act({ type: 'retreat', place });
    this.castle.assault.set(undefined);
  }
}
