import { Component, computed, inject } from '@angular/core';
import { analysisOf, etaOf, featuresAt, raidPlan, siegeOf } from '@sprachzoo/core';
import { CastleService } from './castle.service';
import { CastleInfoComponent } from './castle-guide.component';
import { turnsText, wallText } from './castle-text';

/** The Log tab: raid reports in German, the chronicle, the news. */
@Component({
  selector: 'app-castle-log',
  imports: [CastleInfoComponent],
  template: `
    @if (castle.state(); as s) {
      <div class="card">
        <h2>Raids <app-castle-info id="raids" /></h2>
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
        <h2>Chronik</h2>
        @for (c of s.chronicle.slice(0, 10); track $index) {
          <p class="de">{{ c[castle.theme.targetLang] }}</p>
        } @empty {
          <p class="muted">Written after each turn.</p>
        }
        @if (s.chronicle.length > 0) {
          <details>
            <summary>Translation</summary>
            @for (c of s.chronicle.slice(0, 10); track $index) {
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
export class CastleLogComponent {
  readonly castle = inject(CastleService);

  readonly raids = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    const c = this.castle.content;
    const t = this.castle.theme.targetLang;
    const b = this.castle.theme.baseLang;
    const a = analysisOf(c, s);
    return s.enemies.map((e) => {
      const letters = { letter: e.letter[t], letterEn: e.letter[b] ?? '' };
      if (e.vague)
        return {
          id: e.id,
          text: e.text[t] ?? '',
          textEn: e.text[b] ?? '',
          ...letters,
          info: 'They are still far off: nobody knows yet how many they are or where they are going. They will be seen a few squares away from your land or soldiers.',
        };
      const eta = etaOf(c, s, e);
      const plan = raidPlan(c, s, e.at, e.target);
      const f = featuresAt(c.tileTypes, s.tiles, e.target, 'C', a)[0];
      const size = f === undefined ? 0 : (a.features[f]?.size ?? 0);
      const isKeep = f !== undefined && (a.features[f]?.tiles.has('0,0') ?? false);
      const ruin = plan?.type === 'field';
      const how = !plan
        ? 'They have no way in.'
        : plan.type === 'gap'
          ? 'They will walk in through an open gap (the yellow star): close it, or keep swordsmen in the city.'
          : `They will batter the ${wallText(s.tiles[plan.at]?.wall ?? 0)} wall at the yellow star.`;
      return {
        id: e.id,
        text: e.text[t] ?? '',
        textEn: e.text[b] ?? '',
        ...letters,
        info: siegeOf(s, e.id)
          ? `${e.strength} raiders besiege the ${isKeep ? 'keep city' : 'city'}.`
          : ruin
            ? `${e.strength} raiders, ${eta !== undefined ? turnsText(eta) : 'some turns'} away. They are after your soldiers in the ruin.`
            : `${e.strength} raiders, ${eta !== undefined ? `${turnsText(eta)} away` : 'no way to reach you'}. Target: the ${isKeep ? 'keep city' : 'city'} shaded red (${size} tile${size === 1 ? '' : 's'}). ${how} The arrow shows their next move.`,
      };
    });
  });
}
