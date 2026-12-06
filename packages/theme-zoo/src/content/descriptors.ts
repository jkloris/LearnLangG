import type { ThemePackInput } from '@sprachzoo/core';

/**
 * When a mood word truthfully describes an animal (stats are 0..100).
 * Events only say "the lions look hungry" if a lion actually is.
 */
export const descriptors: ThemePackInput['descriptors'] = [
  { itemId: 'hungrig', stat: 'hunger', min: 60 },
  { itemId: 'durstig', stat: 'thirst', min: 60 },
  { itemId: 'muede', stat: 'energy', max: 45 },
  { itemId: 'gluecklich', stat: 'happiness', min: 75 },
  { itemId: 'froehlich', stat: 'happiness', min: 70 },
  { itemId: 'zufrieden', stat: 'happiness', min: 55, max: 80 },
  { itemId: 'gelangweilt', stat: 'happiness', min: 30, max: 55 },
  { itemId: 'traurig', stat: 'happiness', max: 35 },
  { itemId: 'krank', stat: 'health', max: 50 },
  { itemId: 'gesund', stat: 'health', min: 90 },
  { itemId: 'nervoes', stat: 'stress', min: 40, max: 70 },
  { itemId: 'aengstlich', stat: 'stress', min: 55 },
  { itemId: 'wuetend', stat: 'stress', min: 70 },
];
