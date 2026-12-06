import { itemId, type LearningItem, type WordItem } from '@sprachzoo/core';

type Gender = 'm' | 'f' | 'n';

export function deNoun(
  id: string,
  lemma: string,
  gender: Gender,
  plural: string | null,
  en: readonly string[],
  topics: readonly string[] = ['animals'],
): WordItem {
  return {
    kind: 'word',
    id: itemId(id),
    tags: { topics: [...topics], cefr: 'A1', pos: 'noun', concepts: [] },
    lemma,
    features: { gender, plural },
    translations: { en: [...en] },
  };
}

export function deAdjective(id: string, lemma: string, en: string): WordItem {
  return {
    kind: 'word',
    id: itemId(id),
    tags: { topics: ['emotions'], cefr: 'A1', pos: 'adjective', concepts: [] },
    lemma,
    features: {},
    translations: { en: [en] },
  };
}

/** Test vocabulary chosen for edge cases: umlauts, ß, identical plurals, near-identical words. */
export const DE_ITEMS: readonly LearningItem[] = [
  deNoun('loewe', 'Löwe', 'm', 'Löwen', ['the lion']),
  deNoun('loewin', 'Löwin', 'f', 'Löwinnen', ['the lioness']),
  deNoun('affe', 'Affe', 'm', 'Affen', ['the monkey', 'the ape']),
  deNoun('baer', 'Bär', 'm', 'Bären', ['the bear']),
  deNoun('strauss', 'Strauß', 'm', 'Strauße', ['the ostrich']),
  deNoun('maus', 'Maus', 'f', 'Mäuse', ['the mouse']),
  deNoun('elefant', 'Elefant', 'm', 'Elefanten', ['the elephant']),
  deNoun('tiger', 'Tiger', 'm', 'Tiger', ['the tiger']),
  deNoun('gehege', 'Gehege', 'n', 'Gehege', ['the enclosure'], ['building']),
  deNoun('kaefig', 'Käfig', 'm', 'Käfige', ['the cage'], ['building']),
  deNoun('strasse', 'Straße', 'f', 'Straßen', ['the street'], ['building']),
  deNoun('futter', 'Futter', 'n', null, ['the feed', 'the animal food'], ['food']),
  deAdjective('hungrig', 'hungrig', 'hungry'),
  deAdjective('muede', 'müde', 'tired'),
];
