import type { ThemePackInput } from '@sprachzoo/core';

type Asset = ThemePackInput['assets'][string];

/**
 * A 16 px pixel-art sprite from apps/web/public/assets/zoo (CC0, see CREDITS.md there),
 * drawn at 2× on the 32 px map; `color` is for the mini-map.
 */
const image = (file: string, color: string): Asset => ({
  kind: 'image',
  src: `assets/zoo/${file}.png`,
  color,
});

/** Art: pixel sprites where the packs have one, coloured shapes elsewhere. */
export const assets: ThemePackInput['assets'] = {
  loewe: image('loewe', '#d9a441'),
  elefant: image('elefant', '#8c8c8c'),
  pinguin: { kind: 'shape', shape: 'circle', color: '#2b2b40', label: 'Pi' },
  affe: image('affe', '#8b5a2b'),
  giraffe: image('giraffe', '#e8c35a'),
  zebra: image('zebra', '#f2f2f2'),
  papagei: image('papagei', '#2fbf4a'),
  krokodil: image('krokodil', '#4f6b2f'),
  tiger: image('tiger', '#e8772e'),
  baer: image('baer', '#6b4226'),
  nashorn: image('nashorn', '#9aa0a6'),
  besucher: image('besucher', '#4a90d9'),
  tierpfleger: image('tierpfleger', '#3c8d40'),
  tierarzt: { kind: 'shape', shape: 'circle', color: '#e8f0f8', label: 'TA' },
  gehege: { kind: 'shape', shape: 'square', color: '#d8c38a' },
  futterstand: image('futterstand', '#c0703a'),
  kiosk: image('kiosk', '#d94a6a'),
  'kiosk-strohdach': image('kiosk-strohdach', '#d94a6a'),
  'kiosk-ziegeldach': image('kiosk-ziegeldach', '#d94a6a'),
  weg: { kind: 'shape', shape: 'square', color: '#c9b79c' },
  pflasterweg: { kind: 'shape', shape: 'square', color: '#a9a39a' },
  holzsteg: image('holzsteg', '#a0703c'),
  cafe: image('cafe', '#7b4f2c'),
  'cafe-strohdach': image('cafe-strohdach', '#7b4f2c'),
  'cafe-ziegeldach': image('cafe-ziegeldach', '#7b4f2c'),
  eisstand: image('eisstand', '#f2a7c3'),
  'eisstand-strohdach': image('eisstand-strohdach', '#f2a7c3'),
  'eisstand-ziegeldach': image('eisstand-ziegeldach', '#f2a7c3'),
  souvenirladen: image('souvenirladen', '#7a5bc4'),
  'souvenirladen-strohdach': image('souvenirladen-strohdach', '#7a5bc4'),
  'souvenirladen-ziegeldach': image('souvenirladen-ziegeldach', '#7a5bc4'),
  spielplatz: { kind: 'shape', shape: 'square', color: '#f0c419', label: 'Sp' },
  buehne: { kind: 'shape', shape: 'square', color: '#b22a4a', label: 'Bü' },
  streichelzoo: image('streichelzoo', '#c9a36b'),
  zoobahn: image('zoobahn', '#2a6fb2'),
  bank: { kind: 'shape', shape: 'square', color: '#8b5a2b', label: 'B' },
  toilette: image('toilette', '#5fa8b8'),
  wegweiser: image('wegweiser', '#d9b25a'),
  spendenbox: image('spendenbox', '#e0b000'),
  'f-baum': image('f-baum', '#2f7d32'),
  'f-busch': image('f-busch', '#5aa84a'),
  'f-felsen': image('f-felsen', '#7d7d7d'),
  'f-teich': { kind: 'shape', shape: 'circle', color: '#2f7fc9' },
  'f-hoehle': { kind: 'shape', shape: 'triangle', color: '#5b4a3a' },
  'f-kletter': { kind: 'shape', shape: 'hexagon', color: '#b5651d' },
  'f-unterstand': { kind: 'shape', shape: 'triangle', color: '#a0522d' },
  'f-spielzeug': { kind: 'shape', shape: 'star', color: '#e94e77' },
  'ground-gras': image('ground-gras', '#8fc36a'),
  'ground-erde': image('ground-erde', '#9a7650'),
  'ground-sand': image('ground-sand', '#e8d394'),
  'ground-schnee': image('ground-schnee', '#f1f6fa'),
  'res-geld': image('res-geld', '#e0b000'),
  'res-futter': { kind: 'shape', shape: 'diamond', color: '#9b7b3a', label: 'F' },
  'res-zufriedenheit': { kind: 'shape', shape: 'star', color: '#f06aa0' },
  'res-wissen': { kind: 'shape', shape: 'diamond', color: '#5b6ee1', label: 'W' },
};

/** Tile per ground type (terrain id → asset); water and stone keep their drawn look. */
export const groundSprites: Readonly<Record<string, string>> = {
  gras: 'ground-gras',
  erde: 'ground-erde',
  sand: 'ground-sand',
  schnee: 'ground-schnee',
};

/** Roof skins: the shop drawn with that roof (skin id → structure id → asset). */
export const skinSprites: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  strohdach: {
    kiosk: 'kiosk-strohdach',
    cafe: 'cafe-strohdach',
    eisstand: 'eisstand-strohdach',
    souvenirladen: 'souvenirladen-strohdach',
  },
  ziegeldach: {
    kiosk: 'kiosk-ziegeldach',
    cafe: 'cafe-ziegeldach',
    eisstand: 'eisstand-ziegeldach',
    souvenirladen: 'souvenirladen-ziegeldach',
  },
};
