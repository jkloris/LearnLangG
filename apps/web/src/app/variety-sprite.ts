import { phenotype, type AgentInstance, type BreedingPack } from '@sprachzoo/core';

/** Colours an animal of a bred species is drawn in. */
export interface VarietyColors {
  readonly body: string;
  readonly head: string;
  readonly pied: boolean;
}

export function varietyColors(pack: BreedingPack, a: AgentInstance): VarietyColors | undefined {
  if (!a.genes) return undefined;
  const look = phenotype(pack, a.genes);
  return {
    body: look.body?.color ?? pack.regions.body ?? '#3fa34d',
    head: look.head?.color ?? pack.regions.head ?? '#d8342c',
    pied: look.pattern !== undefined,
  };
}

/** Texture key of a variety of a sprite. */
export function varietyKey(sprite: string, c: VarietyColors): string {
  return `${sprite}~${c.body}~${c.head}${c.pied ? '~p' : ''}`;
}

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Lightness of the sprite's base red, which shading is measured against. */
const BASE_LIGHT = 0.36;
const PIED = rgb('#f3efe2');

/**
 * Repaints the sprite's red plumage: the top rows (the head) in the head
 * colour, the rest in the body colour, keeping the shading; pied birds get
 * pale patches on the body. Outline, beak and eyes stay.
 */
export function recolor(img: ImageData, c: VarietyColors): void {
  const { data, width, height } = img;
  const body = rgb(c.body);
  const head = rgb(c.head);
  const headRows = Math.round((height * 6) / 16);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      if ((data[i + 3] ?? 0) < 128) continue;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const light = (max + min) / 510;
      const sat = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
      // Strong reds only (not the dark outline, the yellow beak or the eye).
      if (!(sat > 0.5 && light >= 0.25 && r === max && g < r * 0.45 && b < r * 0.45)) continue;
      const isHead = y < headRows;
      const pale = !isHead && c.pied && (x * 3 + y * 5) % 7 < 2;
      const base = pale ? PIED : isHead ? head : body;
      const k = pale ? 1 : light / BASE_LIGHT;
      data[i] = Math.min(255, Math.round(base[0] * k));
      data[i + 1] = Math.min(255, Math.round(base[1] * k));
      data[i + 2] = Math.min(255, Math.round(base[2] * k));
    }
  }
}

/** A recoloured copy of an image, as a canvas. */
export function varietyCanvas(src: CanvasImageSource, w: number, h: number, c: VarietyColors) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.drawImage(src, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  recolor(img, c);
  ctx.putImageData(img, 0, 0);
  return canvas;
}
