import type { ThemePackInput } from '@sprachzoo/core';

/**
 * Soft gating by vocabulary mastery. Unlocked from the start: Löwe, Affe,
 * Gehege, Weg, Futterstand, visitors and keepers.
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
];
