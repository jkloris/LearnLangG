import { Component, computed, input } from '@angular/core';
import type { Build, LoadedActivity } from '@sprachzoo/core';

const SPRINKLES = ['#e0457b', '#4fb58e', '#4a7bd9', '#ffd34d', '#a35ce0'];
const INK = '#3f2631';

/**
 * Draws a build of the ice cream counter: a cup or cone (a part with prop
 * `cone`), stacked scoops in their colours, and toppings on top: cream,
 * sprinkles and nuts by id, anything else as a sauce in its colour.
 */
@Component({
  selector: 'app-ice-cream',
  template: `
    @let d = drawing();
    <svg
      viewBox="0 0 120 170"
      [attr.width]="size()"
      [attr.height]="size() * 1.42"
      aria-hidden="true"
    >
      @if (d.container; as c) {
        @if (c.cone) {
          <polygon
            points="34,96 86,96 60,164"
            [attr.fill]="c.color"
            [attr.stroke]="ink"
            stroke-width="3"
            stroke-linejoin="round"
          />
          @for (k of [0, 1, 2, 3]; track k) {
            <line
              [attr.x1]="40 + k * 12"
              y1="98"
              [attr.x2]="54 + k * 6"
              [attr.y2]="128 + k * 6"
              stroke="#0004"
              stroke-width="2"
            />
            <line
              [attr.x1]="80 - k * 12"
              y1="98"
              [attr.x2]="66 - k * 6"
              [attr.y2]="128 + k * 6"
              stroke="#0004"
              stroke-width="2"
            />
          }
        } @else {
          <path
            d="M28 100 H92 L84 150 H36 Z"
            [attr.fill]="c.color"
            [attr.stroke]="ink"
            stroke-width="3"
            stroke-linejoin="round"
          />
          <path d="M31 118 H89 L87 130 H33 Z" fill="#f29ab0" />
        }
      }
      @for (s of d.scoops; track $index) {
        <circle
          [attr.cx]="s.x"
          [attr.cy]="s.y"
          r="23"
          [attr.fill]="s.color"
          [attr.stroke]="ink"
          stroke-width="3"
        />
        <ellipse [attr.cx]="s.x - 8" [attr.cy]="s.y - 8" rx="6" ry="4" fill="#fff" opacity=".45" />
      }
      @if (d.scoops.length > 0) {
        @for (sauce of d.sauces; track $index) {
          <path
            [attr.d]="sauce.path"
            [attr.fill]="sauce.color"
            [attr.stroke]="ink"
            stroke-width="2"
          />
        }
        @if (d.cream) {
          <ellipse
            cx="60"
            [attr.cy]="d.top - 20"
            rx="18"
            ry="9"
            fill="#fffdf6"
            [attr.stroke]="ink"
            stroke-width="2.5"
          />
          <ellipse
            cx="60"
            [attr.cy]="d.top - 29"
            rx="11"
            ry="7"
            fill="#fffdf6"
            [attr.stroke]="ink"
            stroke-width="2.5"
          />
        }
        @for (r of d.sprinkles; track $index) {
          <rect
            [attr.x]="r.x"
            [attr.y]="r.y"
            width="5"
            height="2.4"
            rx="1"
            [attr.fill]="r.color"
            [attr.transform]="r.rotate"
          />
        }
        @for (n of d.nuts; track $index) {
          <ellipse
            [attr.cx]="n.x"
            [attr.cy]="n.y"
            rx="3"
            ry="2.2"
            fill="#b07a45"
            [attr.stroke]="ink"
            stroke-width="1"
          />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-block;
      line-height: 0;
    }
  `,
})
export class IceCreamComponent {
  readonly activity = input.required<LoadedActivity>();
  readonly build = input.required<Build>();
  readonly size = input(120);
  readonly ink = INK;

  readonly drawing = computed(() => {
    const activity = this.activity();
    const build = this.build();
    const parts = (kind: 'one' | 'many' | 'set') =>
      activity.pack.slots
        .filter((s) => s.kind === kind)
        .flatMap((s) => build[s.id] ?? [])
        .map((id) => activity.part(id))
        .filter((p) => p !== undefined);
    const c = parts('one')[0];
    const container = c ? { cone: c.props.cone === true, color: c.color } : undefined;
    const base = container && !container.cone ? 96 : 92;
    const scoops = parts('many').map((p, k) => ({
      x: 60 + (k % 2 ? 3 : -2),
      y: base - k * 24,
      color: p.color,
    }));
    const top = scoops.at(-1)?.y ?? base + 6;
    const toppings = parts('set');
    const has = (id: string): boolean => toppings.some((p) => p.id === id);
    const cream = has('sahne');
    const lift = cream ? 12 : 0;
    const sauces = toppings
      .filter((p) => !['sahne', 'streusel', 'nuesse'].includes(p.id))
      .map((p, k) => {
        const t = top - k * 4;
        return {
          color: p.color,
          path: `M38 ${t - 6} Q60 ${t - 26} 82 ${t - 6} L82 ${t + 4} Q78 ${t + 14} 74 ${t + 4} Q66 ${t + 18} 60 ${t + 2} Q52 ${t + 14} 46 ${t + 3} Q42 ${t + 10} 38 ${t + 2} Z`,
        };
      });
    const sprinkles = has('streusel')
      ? Array.from({ length: 11 }, (_, k) => {
          const a = k * 0.57;
          const x = (60 + Math.cos(a * 2.1) * 15).toFixed(1);
          const y = (top - 12 + Math.sin(a * 3.3) * 7 - lift).toFixed(1);
          return { x, y, color: SPRINKLES[k % 5], rotate: `rotate(${(k * 37) % 180} ${x} ${y})` };
        })
      : [];
    const nuts = has('nuesse')
      ? Array.from({ length: 7 }, (_, k) => ({ x: 46 + k * 4.5, y: top - 14 - lift + (k % 2) * 5 }))
      : [];
    return { container, scoops, top, sauces, cream, sprinkles, nuts };
  });
}
