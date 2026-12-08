import { localText, topicOf, type LoadedTheme, type UnlockCondition } from '@sprachzoo/core';
import { entityName, researchName, targetName } from './presentation';

/** An unlock or research condition in words (base language, target-language names). */
export function conditionText(theme: LoadedTheme, c: UnlockCondition): string {
  switch (c.kind) {
    case 'vocabMastery':
      return `Master the “${theme.vocabSet(c.set)?.name[theme.baseLang] ?? c.set}” words`;
    case 'words':
      return `Learn ${c.items.map((id) => targetName(theme, id)).join(', ')}`;
    case 'resource': {
      const def = theme.resource(c.resource);
      return `Have ${def ? targetName(theme, def.itemId) : c.resource}`;
    }
    case 'structureCount':
      return `Build ${entityName(theme, 'structure', c.structure)}`;
    case 'grammar': {
      const topic = topicOf(theme.profile, c.concept);
      const name = topic ? (localText(topic.name, theme.baseLang) ?? c.concept) : c.concept;
      return `Get ${Math.round(c.min * 100)} % right in “${name}”`;
    }
    case 'rating':
      return `Reach a ${c.min}-star zoo rating`;
    case 'research':
      return `Research ${researchName(theme, c.id)}`;
  }
}
