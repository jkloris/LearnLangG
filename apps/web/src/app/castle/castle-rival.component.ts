import { Component, computed, inject } from '@angular/core';
import { gateOpen, soldiers } from '@sprachzoo/core';
import { conceptLabel } from '../presentation';
import { CastleService } from './castle.service';
import { pct, turnsText } from './castle-text';

/** The rival's land beside its map: the castle ladder, scouting and sending an army. */
@Component({
  selector: 'app-castle-rival',
  template: `
    @if (castle.state(); as s) {
      <div class="card">
        <h2>{{ rival }}’s land</h2>
        <p class="muted">
          The rival’s own map: you come here only to attack. Your army arrives at its edge and
          marches
          {{ march }} tiles a turn. While it is away, home has fewer defenders.
        </p>
        @if (army(); as a) {
          <p><b>Your army:</b> {{ a }}</p>
        }
      </div>
      @for (c of castles(); track c.id) {
        <div class="card castle-card" [class.taken]="c.taken">
          <h2>{{ c.name }}</h2>
          <p>
            Level {{ c.level }} · grammar: <b>{{ c.concept }}</b> ·
            @if (c.taken) {
              <span class="tag ok">yours</span>
            } @else {
              {{ c.garrison }} defenders, wall +{{ c.wall }} %
            }
          </p>
          @if (!c.taken) {
            @if (c.before) {
              <p class="muted">Take {{ c.before }} first.</p>
            }
            <p>
              The gate opens with {{ c.concept }} at {{ gateSkill }}, shown in the castle:
              {{ c.proven }}
              @if (c.zoo) {
                <span class="tag zoo">{{ c.shared }} from the zoo</span>
              }
              @if (c.open) {
                <span class="tag ok">gate open</span>
              }
            </p>
            @if (!c.open && !c.before) {
              <p class="row">
                @if (c.zoo) {
                  <button
                    type="button"
                    class="small"
                    (click)="castle.concept(c.conceptId, c.concept, true)"
                  >
                    Prove it (3 sentences)
                  </button>
                }
                <button
                  type="button"
                  class="small"
                  (click)="castle.concept(c.conceptId, c.concept, false)"
                >
                  Practise {{ c.concept }}
                </button>
              </p>
            }
            <p class="row">
              @if (c.scouted) {
                <span class="tag ok">Weak point scouted: wall bonus halved</span>
              } @else {
                <button type="button" class="small" (click)="castle.scout(c.id)">
                  Scout (read a report)
                </button>
              }
            </p>
            @if (c.open && !s.rival.expedition) {
              @if (groups().length > 0) {
                <p class="row">
                  @for (g of groups(); track g.id) {
                    <button
                      type="button"
                      class="small dark"
                      (click)="castle.act({ type: 'send', castle: c.id, group: g.id })"
                    >
                      Send {{ g.n }} soldiers
                    </button>
                  }
                </p>
              } @else {
                <p class="muted">No soldiers at home to send.</p>
              }
            }
          }
        </div>
      }
    }
  `,
})
export class CastleRivalComponent {
  readonly castle = inject(CastleService);
  readonly rival = this.castle.content.pack.rival.name;
  readonly march = this.castle.content.pack.balance.march;
  readonly gateSkill = pct(this.castle.content.pack.balance.gateSkill);

  readonly army = computed(() => {
    const s = this.castle.state();
    const ex = s?.rival.expedition;
    if (!ex) return undefined;
    const name = this.castle.content.castle(ex.castle)?.name ?? ex.castle;
    const n = soldiers(ex.units);
    if (ex.back !== undefined) return `${n} soldiers marching home (${turnsText(ex.back)}).`;
    if (ex.atWalls) return `${n} soldiers at the walls of ${name}.`;
    return `${n} soldiers on the way to ${name}.`;
  });

  readonly groups = computed(() =>
    (this.castle.state()?.groups ?? []).map((g) => ({ id: g.id, n: soldiers(g.units) })),
  );

  readonly castles = computed(() => {
    this.castle.learnerVersion();
    const s = this.castle.state();
    if (!s) return [];
    const c = this.castle.content;
    const core = this.castle.core;
    const list = c.pack.rival.castles;
    const bar = c.pack.balance.gateSkill;
    return list.map((x, i) => {
      const st = s.rival.castles[x.id];
      const proven = core.tutor.provenGrammarSkill(x.concept);
      const shared = core.tutor.grammarSkill(x.concept);
      const before = list.slice(0, i).find((y) => !s.rival.castles[y.id]?.taken);
      return {
        id: x.id,
        name: x.name,
        level: x.level,
        conceptId: x.concept,
        concept: conceptLabel(x.concept, this.castle.theme),
        taken: st?.taken ?? false,
        scouted: st?.scouted ?? false,
        garrison: st?.garrison ?? x.garrison,
        wall: Math.round(x.wall * (st?.scouted ? 0.5 : 1) * 100),
        proven: pct(proven),
        shared: pct(shared),
        zoo: proven < bar && shared >= bar,
        open: gateOpen(c, s, core.ctx, x.id),
        before: before?.name,
      };
    });
  });
}
