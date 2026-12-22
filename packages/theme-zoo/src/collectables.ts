import { sleeveRarity, type SleeveCatalog, type SleeveDesign } from '@sprachzoo/core';

/**
 * How the zoo's collectables look and are called: card sleeves drawn as SVG
 * from their parts, stickers of the animals, and German names for both (the
 * names practise adjective endings: "eine schimmernde dunkelblaue Kartenhülle
 * mit goldenen Punkten").
 */

/** German name of a sleeve, e.g. "eine dunkelblaue Kartenhülle mit goldenen Punkten und einem Kordelrand". */
export function sleeveName(catalog: SleeveCatalog, d: SleeveDesign): string {
  const palette = catalog.palettes[d.palette];
  const ink = palette?.inks[d.ink];
  const pattern = catalog.patterns[d.pattern];
  const border = catalog.borders[d.border];
  if (!palette || !ink || !pattern || !border) return 'eine Kartenhülle';
  const finish = d.finish > 0 ? `${catalog.finishes[d.finish]}e ` : '';
  return `eine ${finish}${palette.name}e Kartenhülle mit ${ink.name}en ${pattern.name} und ${border.name}`;
}

const RARITY_DE = { common: 'gewöhnlich', uncommon: 'besonders', rare: 'selten', epic: 'episch' };

export function sleeveRarityName(d: SleeveDesign): string {
  return RARITY_DE[sleeveRarity(d)];
}

export interface DrawOptions {
  /** Image URL of a creature's sprite (for emblems and stickers). */
  readonly sprite: (agentId: string) => string;
  /** Unique per drawing on a page (SVG ids). */
  readonly key: string;
}

const W = 120;
const H = 168;

/** A sleeve as an SVG document (120 × 168 units). */
export function sleeveSvg(catalog: SleeveCatalog, d: SleeveDesign, o: DrawOptions): string {
  const palette = catalog.palettes[d.palette] ?? catalog.palettes[0];
  if (!palette) return '';
  const ink = (palette.inks[d.ink] ?? palette.inks[0])?.color ?? '#fff';
  const [c1, c2] = palette.colors;
  const id = (s: string) => `${o.key}-${s}`;
  const defs: string[] = [];
  let fill = c1;
  if (d.finish === 1) {
    defs.push(
      `<linearGradient id="${id('bg')}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="0.55" stop-color="${c2}"/><stop offset="1" stop-color="${ink}" stop-opacity="0.9"/></linearGradient>`,
    );
    fill = `url(#${id('bg')})`;
  } else if (d.finish === 2) {
    defs.push(
      `<linearGradient id="${id('bg')}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="0.35" stop-color="${c2}"/><stop offset="0.48" stop-color="#ffffff" stop-opacity="0.85"/><stop offset="0.6" stop-color="${c2}"/><stop offset="1" stop-color="${c1}"/></linearGradient>`,
    );
    fill = `url(#${id('bg')})`;
  } else if (d.finish === 3) {
    defs.push(
      `<linearGradient id="${id('bg')}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>`,
      `<linearGradient id="${id('sh')}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff6ec7" stop-opacity="0"/><stop offset="0.3" stop-color="#ff6ec7" stop-opacity="0.35"/><stop offset="0.45" stop-color="#7afcff" stop-opacity="0.45"/><stop offset="0.6" stop-color="#fff57a" stop-opacity="0.35"/><stop offset="0.8" stop-color="#fff57a" stop-opacity="0"/><animateTransform attributeName="gradientTransform" type="translate" values="-1 -1;1 1;-1 -1" dur="4s" repeatCount="indefinite"/></linearGradient>`,
    );
    fill = `url(#${id('bg')})`;
  }
  defs.push(patternDef(catalog.patterns[d.pattern]?.id ?? 'punkte', id('pt'), ink));
  defs.push(
    `<clipPath id="${id('clip')}"><rect x="0" y="0" width="${W}" height="${H}" rx="9"/></clipPath>`,
  );

  const layers: string[] = [
    `<rect x="0" y="0" width="${W}" height="${H}" rx="9" fill="${fill}"/>`,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="url(#${id('pt')})" opacity="0.8"/>`,
  ];
  if (d.emblem >= 0) {
    const agent = catalog.emblems[d.emblem];
    layers.push(
      `<circle cx="60" cy="84" r="31" fill="${c1}" stroke="${ink}" stroke-width="3"/>`,
      `<circle cx="60" cy="84" r="25" fill="${c2}"/>`,
    );
    if (agent) {
      layers.push(
        `<image href="${o.sprite(agent)}" x="38" y="62" width="44" height="44" style="image-rendering:pixelated" preserveAspectRatio="xMidYMid meet"/>`,
      );
    }
  }
  if (d.finish === 3)
    layers.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="url(#${id('sh')})"/>`);
  layers.push(borderSvg(catalog.borders[d.border]?.id ?? 'schmal', ink));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs>${defs.join('')}</defs><g clip-path="url(#${id('clip')})">${layers.join('')}</g></svg>`;
}

function patternDef(kind: string, id: string, ink: string): string {
  const p = (size: number, body: string, extra = '') =>
    `<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse"${extra}>${body}</pattern>`;
  switch (kind) {
    case 'streifen':
      return p(
        12,
        `<rect x="0" y="0" width="5" height="12" fill="${ink}"/>`,
        ' patternTransform="rotate(35)"',
      );
    case 'sterne':
      return p(
        20,
        `<polygon points="10,3 12,8 17,8 13,11 15,16 10,13 5,16 7,11 3,8 8,8" fill="${ink}"/>`,
      );
    case 'wellen':
      return p(
        20,
        `<path d="M0 10 Q5 4 10 10 T20 10" fill="none" stroke="${ink}" stroke-width="2.5"/>`,
      );
    case 'rauten':
      return p(
        16,
        `<polygon points="8,1 15,8 8,15 1,8" fill="none" stroke="${ink}" stroke-width="2"/>`,
      );
    case 'karos':
      return p(
        16,
        `<rect x="0" y="0" width="8" height="8" fill="${ink}" opacity="0.7"/><rect x="8" y="8" width="8" height="8" fill="${ink}" opacity="0.7"/>`,
      );
    case 'pfoten':
      return p(
        24,
        `<g fill="${ink}"><ellipse cx="12" cy="15" rx="5" ry="4"/><circle cx="6.5" cy="9" r="2"/><circle cx="10.5" cy="6.5" r="2"/><circle cx="14.5" cy="6.5" r="2"/><circle cx="18" cy="9.5" r="2"/></g>`,
        ' patternTransform="rotate(-15)"',
      );
    case 'blaetter':
      return p(
        22,
        `<g fill="${ink}"><ellipse cx="7" cy="7" rx="5" ry="2.5" transform="rotate(40 7 7)"/><ellipse cx="17" cy="17" rx="5" ry="2.5" transform="rotate(-40 17 17)"/></g>`,
      );
    default:
      return p(14, `<circle cx="7" cy="7" r="2.6" fill="${ink}"/>`);
  }
}

function borderSvg(kind: string, ink: string): string {
  const frame = (inset: number, width: number, extra = '') =>
    `<rect x="${inset}" y="${inset}" width="${W - 2 * inset}" height="${H - 2 * inset}" rx="${Math.max(3, 9 - inset / 2)}" fill="none" stroke="${ink}" stroke-width="${width}"${extra}/>`;
  switch (kind) {
    case 'doppelt':
      return frame(5, 2) + frame(10, 1.2);
    case 'kordel':
      return frame(6, 4, ' stroke-dasharray="5 3"') + frame(6, 1.5, ' stroke="#00000055"');
    case 'gestrichelt':
      return frame(6, 2, ' stroke-dasharray="8 5"');
    case 'ecken': {
      const c = (x: number, y: number, sx: number, sy: number) =>
        `<path d="M${x} ${y + 18 * sy} L${x} ${y} L${x + 18 * sx} ${y}" fill="none" stroke="${ink}" stroke-width="3"/><circle cx="${x + 6 * sx}" cy="${y + 6 * sy}" r="2.5" fill="${ink}"/>`;
      return (
        frame(5, 1) +
        c(8, 8, 1, 1) +
        c(W - 8, 8, -1, 1) +
        c(8, H - 8, 1, -1) +
        c(W - 8, H - 8, -1, -1)
      );
    }
    default:
      return frame(5, 2.5);
  }
}

/** A sticker of an animal (96 × 112 units), with its German name; gold ones shine. */
export function stickerSvg(agentId: string, name: string, gold: boolean, o: DrawOptions): string {
  const id = (s: string) => `${o.key}-${s}`;
  const edge = gold ? `url(#${id('gold')})` : '#ffffff';
  const defs = gold
    ? `<linearGradient id="${id('gold')}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b8860b"/><stop offset="0.45" stop-color="#ffe08a"/><stop offset="0.55" stop-color="#fff6d0"/><stop offset="1" stop-color="#c9971c"/></linearGradient>`
    : '';
  const sparkle = gold
    ? `<g fill="#fff8d6"><path d="M78 14 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2z"/><path d="M16 66 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5z"/></g>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 112" width="96" height="112"><defs>${defs}</defs><rect x="2" y="2" width="92" height="108" rx="16" fill="${edge}" stroke="#00000022" stroke-width="1"/><rect x="8" y="8" width="80" height="74" rx="11" fill="${gold ? '#fff3c4' : '#eaf4ea'}"/><image href="${o.sprite(agentId)}" x="16" y="12" width="64" height="64" style="image-rendering:pixelated" preserveAspectRatio="xMidYMid meet"/>${sparkle}<text x="48" y="100" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" font-weight="600" fill="${gold ? '#5a3d00' : '#2b3a2b'}">${escapeXml(name)}</text></svg>`;
}

function escapeXml(s: string): string {
  return s.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
}
