import { Component, computed, inject } from '@angular/core';
import { CastleService } from './castle.service';
import { castleName, pct } from './castle-text';

/** A battle, round by round: the first rounds open with German, the rest is fought out. */
@Component({
  selector: 'app-castle-battle',
  template: `
    @if (view(); as b) {
      <div class="overlay castle-overlay">
        <div
          class="dialog castle-dialog"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="b.title"
        >
          <h2>{{ b.title }}</h2>
          <p class="muted">{{ b.note }}</p>
          <div class="army">
            <p>
              <b>Your soldiers</b>: {{ b.ours }} of {{ b.oursStart }} · strength ×{{ b.ourPower }}
            </p>
            <span class="bar ours"><i [style.width.%]="b.oursPct"></i></span>
          </div>
          <div class="army">
            <p>
              <b>{{ b.foeName }}</b>: {{ b.foe }} of {{ b.foeStart }} · strength ×{{ b.foePower }}
            </p>
            <span class="bar foe"><i [style.width.%]="b.foePct"></i></span>
          </div>
          @if (b.rounds.length > 0) {
            <ol class="rounds">
              @for (r of b.rounds; track $index) {
                <li>{{ r }}</li>
              }
            </ol>
          }
          @if (b.result) {
            <p [class]="b.result === 'won' ? 'fb ok' : 'fb major'">{{ b.resultText }}</p>
            <p class="row">
              <button
                type="button"
                class="primary"
                (click)="castle.act({ type: 'battleClose' })"
                autofocus
              >
                Continue
              </button>
            </p>
          } @else {
            <p class="row">
              @if (b.german) {
                <button type="button" class="primary" (click)="castle.battleRound()" autofocus>
                  {{ b.german }}
                </button>
                <button type="button" (click)="castle.act({ type: 'battleRound', said: 'skip' })">
                  Fight this round without
                </button>
              }
              <button
                type="button"
                [class.primary]="!b.german"
                (click)="castle.act({ type: 'battleFinish' })"
              >
                Fight it out
              </button>
            </p>
            <p class="muted small">
              A right answer: your side hits {{ right }} harder this round; a small slip,
              {{ slip }}.
            </p>
          }
        </div>
      </div>
    }
  `,
})
export class CastleBattleComponent {
  readonly castle = inject(CastleService);
  private readonly bal = this.castle.content.pack.balance;
  readonly right = pct(this.bal.battleRight);
  readonly slip = pct(this.bal.battleSlip);

  readonly view = computed(() => {
    const s = this.castle.state();
    const b = s?.battle;
    if (!s || !b || this.castle.quiz() || this.castle.report()) return undefined;
    const castle = b.castle === undefined ? '' : castleName(this.castle, b.castle);
    const titles: Readonly<Record<string, string>> = {
      field: 'Raiders on the march meet your soldiers',
      city: b.viaGap ? 'Raiders walk in through a gap' : 'Raiders broke into the city',
      attack: 'You attack the raiders',
      siege: `Siege of ${castle}`,
    };
    const notes: Readonly<Record<string, string>> = {
      field: 'Out in the open: nobody has walls to hide behind.',
      city: 'Your soldiers defend the city from inside its walls.',
      attack: 'Your group leaves its walls and charges: archers are weaker in an attack.',
      siege: 'Your army storms the rival’s walls.',
    };
    let answered = 0;
    const rounds = b.rounds.map((r) => {
      if (r.volley) return `Your archers shoot first: ${r.lostFoe} fall.`;
      if (r.rest) return `The rest of the fight: you lose ${r.lostOurs}, they lose ${r.lostFoe}.`;
      answered++;
      const bonus = Math.round((r.multiplier - 1) * 100);
      return `Round ${answered}${bonus > 0 ? ` (+${bonus} %)` : ''}: you lose ${r.lostOurs}, they lose ${r.lostFoe}.`;
    });
    const won = b.result === 'won';
    const resultText = won
      ? b.kind === 'siege'
        ? `${castle} is yours!`
        : 'Victory! The raiders are beaten. Choose a reward after the battle.'
      : b.gapLost
        ? 'Only archers held the gap: the raiders walked past them into the city. Keep swordsmen in a city with gaps.'
        : b.kind === 'siege'
          ? 'The siege failed.'
          : b.kind === 'city'
            ? 'The raiders win: they loot the city.'
            : 'Your soldiers are beaten.';
    const german =
      b.round === 0
        ? 'Give the battle order (German)'
        : b.round < 3
          ? `Round ${b.round + 1}: answer to hit harder`
          : undefined;
    return {
      title: titles[b.kind] ?? 'Battle',
      note:
        (notes[b.kind] ?? '') +
        (b.bonus > 0 ? ` Defence bonus: +${Math.round(b.bonus * 100)} %.` : '') +
        (b.bonus < 0
          ? b.kind === 'siege'
            ? ` Their walls: +${Math.round(-b.bonus * 100)} % for them.`
            : ` The raiders stand in cover: +${Math.round(-b.bonus * 100)} % for them.`
          : ''),
      foeName: b.kind === 'siege' ? 'Defenders' : 'Raiders',
      ours: b.ours,
      oursStart: b.oursStart,
      foe: b.foe,
      foeStart: b.foeStart,
      ourPower: b.ourPower.toFixed(2),
      foePower: b.foePower.toFixed(2),
      oursPct: b.oursStart > 0 ? (100 * b.ours) / b.oursStart : 0,
      foePct: b.foeStart > 0 ? (100 * b.foe) / b.foeStart : 0,
      rounds,
      result: b.result,
      resultText,
      german,
    };
  });
}
