import { describe, expect, it } from 'vitest';
import { applyImport, gradeTyped, planImport, readCsv, studyCard } from '@sprachzoo/core';
import { GERMAN_CARD_GRAMMAR } from './cards.js';
import { germanProfile } from './german-profile.js';

const csv = `de;en
Spalte;die Spalte (Pl. die Spalten) — gap/crack/column — Licht fiel durch die Spalten.
stoßen (auf);to bump/come across — Wir stießen auf Pilze.
beeilen (sich);to hurry — Sie beeilten sich.
loslassen (ließ los);to let go
Umstehende;der/die Umstehende (Pl. die Umstehenden) — bystander — Die Umstehenden lachten.
übergeben;to hand over (übergab = Präteritum; sich übergeben = to vomit) — Er übergab ihr den Schlüssel.
wohnen;to live
leben;to live
`;

describe('German word lists', () => {
  const plan = planImport(readCsv(csv, { target: ['de'], base: ['en'] }), [], {
    grammar: GERMAN_CARD_GRAMMAR,
  });
  let n = 0;
  const cards = applyImport(plan, [], 'main', 0, () => `c${++n}`, GERMAN_CARD_GRAMMAR).added.map(
    (c) => studyCard(c, GERMAN_CARD_GRAMMAR),
  );
  const find = (target: string) => {
    const c = cards.find((x) => x.card.target === target);
    if (!c) throw new Error(target);
    return c;
  };
  const grade = (target: string, typed: string) =>
    gradeTyped(germanProfile, find(target), typed, cards).kind;

  it('reads articles, plurals, meanings and examples', () => {
    expect(find('Spalte').base).toMatchObject({
      meaning: 'gap/crack/column',
      articles: ['die'],
      plural: 'die Spalten',
      example: 'Licht fiel durch die Spalten.',
    });
    expect(find('übergeben').base.meaning).toBe(
      'to hand over (übergab = Präteritum; sich übergeben = to vomit)',
    );
  });

  it('grades typed German', () => {
    expect(grade('Spalte', 'die Spalte')).toBe('right');
    expect(grade('Spalte', 'Spalte')).toBe('minor');
    expect(grade('Spalte', 'der Spalte')).toBe('wrong');
    expect(grade('stoßen (auf)', 'stossen auf')).toBe('right');
    expect(grade('beeilen (sich)', 'sich beeilen')).toBe('right');
    expect(grade('loslassen (ließ los)', 'loslassen')).toBe('right');
    expect(grade('Umstehende', 'der Umstehende')).toBe('right');
    expect(grade('Umstehende', 'die Umstehende')).toBe('right');
    expect(grade('wohnen', 'leben')).toBe('synonym');
  });
});
