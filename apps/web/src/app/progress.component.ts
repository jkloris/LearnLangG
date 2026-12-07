import { Component, computed, inject } from '@angular/core';
import { itemReport, toCsv, type UnlockCondition } from '@sprachzoo/core';
import { GameService } from './game.service';
import { baseName, conceptLabel, entityName, percent, targetName } from './presentation';

/** What the learner model knows: mastery per word set, weak spots, unlock progress. */
@Component({
  selector: 'app-progress',
  template: `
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
      label: conceptLabel(c.concept ?? c.key),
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
        text: this.conditionText(c.condition),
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

  private conditionText(c: UnlockCondition): string {
    const theme = this.game.theme;
    switch (c.kind) {
      case 'vocabMastery':
        return `Master the “${theme.vocabSet(c.set)?.name[theme.baseLang] ?? c.set}” words`;
      case 'resource': {
        const def = theme.resource(c.resource);
        return `Have ${def ? targetName(theme, def.itemId) : c.resource}`;
      }
      case 'structureCount':
        return `Build ${entityName(theme, 'structure', c.structure)}`;
      case 'rating':
        return `Reach a ${c.min}-star zoo rating`;
    }
  }
}
