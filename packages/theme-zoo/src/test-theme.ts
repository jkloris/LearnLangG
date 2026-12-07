import { loadTheme, type LoadedTheme } from '@sprachzoo/core';
import { germanProfile } from '@sprachzoo/lang-de';
import { zooPack } from './index.js';

/**
 * For tests that place things by coordinates: the zoo on a small 30×20 map
 * that is all the zoo's land from the start (no parcels to buy). Buildings are
 * ready at once unless `sites` asks for construction sites.
 */
export function loadSmallZooTheme(options: { sites?: boolean } = {}): LoadedTheme {
  const result = loadTheme(
    {
      ...zooPack,
      balancing: {
        ...zooPack.balancing,
        'map.width': 30,
        'map.height': 20,
        'land.parcel': 0,
        ...(options.sites ? {} : { 'build.workPer': 0 }),
      },
    },
    germanProfile,
  );
  if (!result.ok) throw new Error(result.issues.join('\n'));
  return result.theme;
}
