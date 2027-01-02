import { Component, computed, inject } from '@angular/core';
import { achievementLine, itemReport, metricValue, toCsv, zooMetrics } from '@sprachzoo/core';
import { conditionText } from './conditions';
import { GameService } from './game.service';
import {
  baseName,
  conceptLabel,
  entityName,
  formatCost,
  INCOME_LABELS,
  percent,
  targetName,
} from './presentation';

const SOURCES = ['tickets', 'shops', 'donations', 'sponsors'] as const;
/** Categorical slots 1–4 (validated reference palette), fixed per income source. */
const SOURCE_COLORS: Readonly<Record<(typeof SOURCES)[number], string>> = {
  tickets: '#257de0',
  shops: '#f47230',
  donations: '#00b894',
  sponsors: '#f2a600',
};
const CHART_H = 120;

/**
 * The zoo in numbers (welfare, money by source, achievements) and what the
 * learner model knows: mastery per word set, weak spots, unlock progress.
 */
@Component({
  selector: 'app-progress',
  template: `
    @if (zoo(); as z) {
      <section>
        <h2>Your zoo</h2>
        <div class="stat-tiles">
          @for (tile of z.tiles; track tile.label) {
            <div class="tile-stat" [title]="tile.help">
              <small class="muted">{{ tile.label }}</small>
              <strong>{{ tile.value }}</strong>
            </div>
          }
        </div>
        <p class="small muted">
          {{ z.totals }}
        </p>
      </section>
    }

    @if (income(); as inc) {
      <section>
        <h2>
          Income by source <small class="muted">last {{ inc.days.length }} days</small>
        </h2>
        <div class="legend small">
          @for (s of sources; track s) {
            <span><i class="key" [style.background]="colors[s]"></i>{{ incomeLabel[s] }}</span>
          }
        </div>
        <svg
          class="income-chart"
          [attr.viewBox]="'0 0 ' + inc.width + ' ' + (chartH + 18)"
          role="img"
          aria-label="Income per day, stacked by source"
        >
          <line
            x1="0"
            [attr.x2]="inc.width"
            [attr.y1]="chartH"
            [attr.y2]="chartH"
            class="axis"
          ></line>
          @for (d of inc.days; track d.day) {
            <g>
              <title>{{ d.tip }}</title>
              <rect
                [attr.x]="d.x - 2"
                y="0"
                [attr.width]="inc.bar + 4"
                [attr.height]="chartH"
                fill="transparent"
              ></rect>
              @for (seg of d.segs; track seg.source) {
                <rect
                  [attr.x]="d.x"
                  [attr.y]="seg.y"
                  [attr.width]="inc.bar"
                  [attr.height]="seg.h"
                  [attr.fill]="colors[seg.source]"
                  rx="2"
                ></rect>
              }
              @if (d.label) {
                <text [attr.x]="d.x + inc.bar / 2" [attr.y]="chartH + 13" class="tick">
                  {{ d.day }}
                </text>
              }
            </g>
          }
          <text x="2" y="10" class="tick" text-anchor="start">{{ inc.max }}</text>
        </svg>
        <details class="small">
          <summary>as a table</summary>
          <table>
            <tr>
              <th>Day</th>
              @for (s of sources; track s) {
                <th>{{ incomeLabel[s] }}</th>
              }
              <th>upkeep</th>
            </tr>
            @for (d of inc.days; track d.day) {
              <tr>
                <td>{{ d.day }}</td>
                @for (s of sources; track s) {
                  <td>{{ d.values[s] }}</td>
                }
                <td>{{ d.expenses }}</td>
              </tr>
            }
          </table>
        </details>
      </section>
    }

    <section>
      <h2>
        Achievements
        <small class="muted">{{ achievedCount() }} / {{ achievements().length }}</small>
      </h2>
      <div class="achievements">
        @for (a of achievements(); track a.id) {
          <div class="achievement" [class.done]="a.done" [title]="a.en">
            <span class="medal">{{ a.done ? '🏆' : '🔒' }}</span>
            <div>
              <span class="de">{{ a.de }}</span>
              <small class="muted"> {{ a.en }}</small>
              @if (!a.done) {
                <meter min="0" max="1" [value]="a.share"></meter>
                <small class="muted">{{ a.progress }}</small>
              }
              <small class="reward">{{ a.reward }}</small>
            </div>
          </div>
        }
      </div>
    </section>

    <section>
      <h2>Vocabulary</h2>
      <table>
        @for (set of sets(); track set.id) {
          <tr>
            <td>{{ set.name }}</td>
            <td><meter min="0" max="1" [value]="set.mastery"></meter></td>
            <td>{{ percent(set.mastery) }}</td>
          </tr>
        }
      </table>
    </section>

    <section>
      <h2>Weak spots</h2>
      @if (concepts().length === 0 && weakItems().length === 0) {
        <p class="muted">Not enough answers yet. Play a bit and come back.</p>
      }
      @if (concepts().length > 0) {
        <h3>Grammar &amp; spelling</h3>
        <table>
          @for (c of concepts(); track c.key) {
            <tr>
              <td>{{ c.label }}</td>
              <td>{{ percent(c.errorRate) }} errors</td>
              <td class="muted">{{ c.trend }}</td>
            </tr>
          }
        </table>
      }
      @if (weakItems().length > 0) {
        <h3>Words</h3>
        <table>
          @for (w of weakItems(); track w.id) {
            <tr>
              <td class="de">{{ w.de }}</td>
              <td>{{ w.en }}</td>
              <td>{{ percent(w.mastery) }} mastery</td>
            </tr>
          }
        </table>
      }
      <p>
        <button type="button" (click)="exportCsv()">Export weak words (CSV)</button>
        <small class="muted"> for flashcards or a spreadsheet</small>
      </p>
    </section>

    <section>
      <h2>Unlocks</h2>
      @for (u of unlocks(); track u.id) {
        <div class="unlock" [class.done]="u.met">
          <strong>{{ u.names }}</strong> {{ u.met ? '✓' : '' }}
          <ul>
            @for (c of u.conditions; track $index) {
              <li [class.done]="c.met">{{ c.text }}: {{ c.progress }}</li>
            }
          </ul>
        </div>
      }
    </section>
  `,
})
export class ProgressComponent {
  private readonly game = inject(GameService);
  readonly percent = percent;
  readonly sources = SOURCES;
  readonly colors = SOURCE_COLORS;
  readonly incomeLabel = INCOME_LABELS;
  readonly chartH = CHART_H;

  readonly zoo = computed(() => {
    const s = this.game.state();
    if (!s) return undefined;
    const m = zooMetrics(s, this.game.theme);
    const t = m.totals;
    const n = (k: string): number => Math.round(t[k] ?? 0);
    return {
      tiles: [
        { label: 'Animals', value: `${m.residents}`, help: `${m.species} species` },
        { label: 'Species', value: `${m.species}`, help: 'Different kinds of animals' },
        { label: 'Babies', value: `${m.young}`, help: 'Young animals draw extra visitors' },
        { label: 'Welfare', value: `${m.welfare}%`, help: 'Mean happiness of the animals' },
        { label: 'Health', value: `${m.health}%`, help: 'Mean health of the animals' },
        { label: 'Clean', value: `${m.cleanliness}%`, help: 'Mean condition of the enclosures' },
        { label: 'Habitats', value: `${m.habitats}%`, help: 'How well homes fit their animals' },
        { label: 'Sponsors', value: `${m.sponsored}`, help: 'Species with a sponsor' },
      ],
      totals: `So far: ${n('visitors')} visitors · ${n('earned')} earned · ${n('births')} born · ${n('deaths')} died · ${n('sold')} sold · ${n('goals')} goals · ${n('research')} research · ${n('academy')} academy sessions`,
    };
  });

  readonly income = computed(() => {
    const history = this.game.state()?.history ?? [];
    if (history.length === 0) return undefined;
    const bar = 14;
    const gap = 6;
    const totals = history.map((h) => SOURCES.reduce((sum, k) => sum + (h.breakdown?.[k] ?? 0), 0));
    const max = Math.max(1, ...totals);
    const days = history.map((h, i) => {
      const values = Object.fromEntries(
        SOURCES.map((k) => [k, Math.round(h.breakdown?.[k] ?? (k === 'tickets' ? h.income : 0))]),
      ) as Record<(typeof SOURCES)[number], number>;
      let y = CHART_H;
      const segs = SOURCES.filter((k) => values[k] > 0).map((k) => {
        const hgt = Math.max(1, (values[k] / max) * (CHART_H - 14));
        y -= hgt;
        const seg = { source: k, y: y + 1, h: Math.max(0.5, hgt - 2) };
        return seg;
      });
      const day = h.day;
      return {
        day,
        x: i * (bar + gap),
        segs,
        values,
        expenses: Math.round(h.expenses),
        label: i === 0 || i === history.length - 1 || day % 5 === 0,
        tip: `Day ${day}: ${SOURCES.map((k) => `${INCOME_LABELS[k]} ${values[k]}`).join(', ')} · upkeep ${Math.round(h.expenses)}`,
      };
    });
    // A month wide at most: bars keep their size while the history fills up.
    return { days, bar, width: 30 * (bar + gap), max: Math.round(max) };
  });

  readonly achievements = computed(() => {
    const s = this.game.state();
    const theme = this.game.theme;
    if (!s) return [];
    return theme.pack.achievements
      .map((a) => {
        const line = achievementLine(theme, a.id);
        const value = metricValue(s, theme, a.metric);
        const done = s.achievements.includes(a.id);
        return {
          id: a.id,
          de: line?.text ?? a.id,
          en: line?.translation ?? '',
          done,
          share: Math.min(1, value / a.min),
          progress: `${Math.floor(Math.min(value, a.min))} / ${a.min}`,
          reward: formatCost(theme, a.reward),
        };
      })
      .sort((x, y) => Number(y.done) - Number(x.done) || y.share - x.share);
  });

  readonly achievedCount = computed(() => this.achievements().filter((a) => a.done).length);

  readonly sets = computed(() => {
    this.game.learnerVersion();
    const theme = this.game.theme;
    return theme.pack.vocabSets.map((s) => ({
      id: s.id,
      name: s.name[theme.baseLang] ?? s.id,
      mastery: this.game.core.vocabMastery(s.id),
    }));
  });

  readonly concepts = computed(() => {
    this.game.learnerVersion();
    return this.game.core.weakness.getWeakestConcepts(6, { kinds: ['concept'] }).map((c) => ({
      key: c.key,
      label: conceptLabel(c.concept ?? c.key, this.game.theme),
      errorRate: c.errorRate,
      trend:
        c.trend === null
          ? ''
          : c.trend < -0.05
            ? 'improving'
            : c.trend > 0.05
              ? 'worse lately'
              : 'steady',
    }));
  });

  readonly weakItems = computed(() => {
    this.game.learnerVersion();
    const theme = this.game.theme;
    return this.game.core.weakness.getWeakItems(10).map((id) => ({
      id,
      de: targetName(theme, id),
      en: baseName(theme, id),
      mastery: this.game.core.itemMastery(id),
    }));
  });

  readonly unlocks = computed(() => {
    this.game.learnerVersion();
    this.game.state();
    const theme = this.game.theme;
    return this.game.core.unlockProgress().map((status) => ({
      id: status.rule.id,
      met: status.met,
      names: status.rule.unlocks.map((u) => entityName(theme, u.kind, u.id)).join(', '),
      conditions: status.conditions.map((c) => ({
        met: c.met,
        text: conditionText(theme, c.condition),
        progress:
          c.condition.kind === 'vocabMastery'
            ? `${percent(c.current)} / ${percent(c.required)}`
            : `${Math.floor(c.current)} / ${c.required}`,
      })),
    }));
  });

  /**
   * Weak words first (most errors); if there are none yet, every word seen so far,
   * least mastered first.
   */
  exportCsv(): void {
    const core = this.game.core;
    let ids = core.weakness.getWeakItems(Infinity);
    if (ids.length === 0) {
      ids = core.model.seenItemIds().sort((a, b) => core.itemMastery(a) - core.itemMastery(b));
    }
    if (ids.length === 0) {
      this.game.note('Nothing to export yet: answer some questions first', 'info');
      return;
    }
    const rows = itemReport(ids, {
      items: this.game.theme.items,
      profile: this.game.theme.profile,
      baseLang: this.game.theme.baseLang,
      model: core.model,
      now: Date.now(),
    });
    const csv = toCsv(
      ['german', 'article', 'plural', 'english', 'topic', 'mastery', 'error_count'],
      rows.map((r) => [
        r.word,
        r.article,
        r.plural,
        r.translation,
        r.topic,
        r.mastery,
        r.errorCount,
      ]),
    );
    const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `weak-words-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
    this.game.note(`Exported ${rows.length} words`, 'good');
  }
}
