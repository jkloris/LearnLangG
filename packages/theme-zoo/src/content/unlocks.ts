import type { ThemePackInput } from '@sprachzoo/core';

/**
 * Animals: soft gating by vocabulary mastery. Buildings for visitors: by the
 * zoo rating (stars). Unlocked from the start: Löwe, Affe, Gehege, Weg,
 * Futterstand, Bank, Toilette, Wegweiser, visitors and keepers.
 */
export const unlockRules: ThemePackInput['unlockRules'] = [
  {
    id: 'zebra',
    unlocks: [{ kind: 'agent', id: 'zebra' }],
    requires: [{ kind: 'vocabMastery', set: 'animals', min: 0.15 }],
  },
  {
    id: 'giraffe',
    unlocks: [{ kind: 'agent', id: 'giraffe' }],
    requires: [{ kind: 'vocabMastery', set: 'animals', min: 0.3 }],
  },
  {
    id: 'pinguin',
    unlocks: [{ kind: 'agent', id: 'pinguin' }],
    requires: [{ kind: 'vocabMastery', set: 'weather', min: 0.6 }],
  },
  {
    id: 'elefant',
    unlocks: [{ kind: 'agent', id: 'elefant' }],
    requires: [
      { kind: 'vocabMastery', set: 'food', min: 0.5 },
      { kind: 'structureCount', structure: 'gehege', min: 2 },
    ],
  },
  {
    id: 'kiosk',
    unlocks: [{ kind: 'structure', id: 'kiosk' }],
    requires: [{ kind: 'vocabMastery', set: 'visitors', min: 0.3 }],
  },
  {
    id: 'two-stars',
    unlocks: [
      { kind: 'structure', id: 'kiosk' },
      { kind: 'structure', id: 'cafe' },
      { kind: 'structure', id: 'eisstand' },
      { kind: 'structure', id: 'spielplatz' },
      { kind: 'structure', id: 'pflasterweg' },
    ],
    requires: [{ kind: 'rating', min: 2 }],
  },
  {
    id: 'three-stars',
    unlocks: [
      { kind: 'structure', id: 'souvenirladen' },
      { kind: 'structure', id: 'buehne' },
      { kind: 'structure', id: 'holzsteg' },
    ],
    requires: [{ kind: 'rating', min: 3 }],
  },
  {
    id: 'four-stars',
    unlocks: [{ kind: 'structure', id: 'streichelzoo' }],
    requires: [{ kind: 'rating', min: 4 }],
  },
  {
    id: 'five-stars',
    unlocks: [{ kind: 'structure', id: 'zoobahn' }],
    requires: [{ kind: 'rating', min: 5 }],
  },
];
