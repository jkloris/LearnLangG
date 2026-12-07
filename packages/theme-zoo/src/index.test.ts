import {
  createArticlePicker,
  createRng,
  createTranslateWord,
  itemId,
  sequentialIds,
  type EventTemplate,
  type ItemId,
  type LanguageEnv,
  type UnlockState,
} from '@sprachzoo/core';
import { germanProfile } from '@sprachzoo/lang-de';
import { describe, expect, it } from 'vitest';
import { loadZooTheme } from './index.js';

const theme = loadZooTheme();
const ids = (...xs: string[]): ItemId[] => xs.map(itemId);

/** Every combination of slot fillers for a template. */
function allBindings(template: EventTemplate): Record<string, ItemId>[] {
  let combos: Record<string, ItemId>[] = [{}];
  for (const slot of Object.keys(template.slots)) {
    const candidates = theme.slotCandidates(template, slot);
    combos = combos.flatMap((c) => candidates.map((id) => ({ ...c, [slot]: id })));
  }
  return combos;
}

const render = (templateId: string, bindings: Record<string, string>) =>
  theme.instantiateEvent(
    templateId,
    Object.fromEntries(Object.entries(bindings).map(([k, v]) => [k, itemId(v)])),
  );

describe('zoo theme pack', () => {
  it('loads and validates', () => {
    expect(theme.pack.id).toBe('zoo');
  });

  it('has the MVP content', () => {
    expect(theme.pack.agents.filter((a) => a.role === 'animal').map((a) => a.id)).toEqual([
      'loewe',
      'elefant',
      'pinguin',
      'affe',
      'giraffe',
      'zebra',
      'papagei',
      'krokodil',
      'tiger',
      'baer',
      'nashorn',
      // the new areas: farm, polar world, tropical house, aquarium
      'kuh',
      'schwein',
      'schaf',
      'ziege',
      'huhn',
      'eisbaer',
      'robbe',
      'walross',
      'schneeeule',
      'schlange',
      'frosch',
      'faultier',
      'schmetterling',
      'hai',
      'qualle',
      'schildkroete',
      'krake',
    ]);
    expect(theme.pack.structures.map((s) => s.id)).toEqual([
      'gehege',
      'futterstand',
      'kiosk',
      'cafe',
      'eisstand',
      'souvenirladen',
      'spielplatz',
      'buehne',
      'streichelzoo',
      'zoobahn',
      'bank',
      'toilette',
      'wegweiser',
      'spendenbox',
      'weg',
      'pflasterweg',
      'holzsteg',
      'bauernhof',
      'polarwelt',
      'tropenhaus',
      'aquarium',
    ]);
    expect(theme.pack.terrains.length).toBe(6);
    expect(theme.pack.furnishings.length).toBe(12);
    expect(theme.pack.resources.map((r) => r.id)).toEqual([
      'geld',
      'wissen',
      'futter',
      'zufriedenheit',
    ]);
    expect(theme.pack.research.length).toBeGreaterThanOrEqual(10);
    expect(theme.pack.skins.length).toBe(5);
    expect(theme.pack.achievements.length).toBeGreaterThanOrEqual(15);
    expect(theme.pack.eventTemplates.length).toBeGreaterThanOrEqual(15);
    for (const set of theme.pack.vocabSets) {
      expect(set.itemIds.length, set.id).toBeGreaterThanOrEqual(10);
      expect(set.itemIds.length, set.id).toBeLessThanOrEqual(25);
    }
  });

  it('names entities in both languages', () => {
    const name = (id: string, lang?: string) => {
      const agent = theme.agent(id);
      if (!agent) throw new Error(id);
      return theme.displayName(agent, lang);
    };
    expect(name('loewe')).toBe('der Löwe');
    expect(name('giraffe')).toBe('die Giraffe');
    expect(name('zebra')).toBe('das Zebra');
    expect(name('tierpfleger', 'en')).toBe('the zookeeper');
  });

  it('renders every event for every possible slot filler, in both languages', () => {
    let rendered = 0;
    for (const template of theme.pack.eventTemplates) {
      for (const bindings of allBindings(template)) {
        const event = theme.instantiateEvent(template.id, bindings);
        expect(event.text).not.toMatch(/[{}]/u);
        expect(event.translation).not.toMatch(/[{}]/u);
        expect(event.text.charAt(0)).toBe(event.text.charAt(0).toLocaleUpperCase('de'));
        expect(
          event.reactions.some((r) => r.appropriate),
          `${template.id} ${JSON.stringify(bindings)}`,
        ).toBe(true);
        rendered++;
      }
    }
    expect(rendered).toBeGreaterThan(500);
  });

  describe('German sentences come out grammatical', () => {
    it.each([
      [
        'animals-look',
        { animal: 'loewe', mood: 'hungrig' },
        'Die Löwen sehen hungrig aus!',
        'The lions look hungry!',
      ],
      [
        'animal-is',
        { animal: 'zebra', mood: 'muede' },
        'Das Zebra ist heute sehr müde.',
        'The zebra is very tired today.',
      ],
      [
        'supplier-offer',
        { food: 'weizen' },
        'Ein Lieferant bietet heute den Weizen besonders günstig an.',
        'A supplier is offering wheat at a special price today.',
      ],
      [
        'animals-want-food',
        { animal: 'affe', food: 'obst' },
        'Die Affen möchten mehr Obst.',
        'The monkeys want more fruit.',
      ],
      [
        'snowing',
        { animal: 'giraffe' },
        'Es schneit! Die Giraffen frieren.',
        "It's snowing! The giraffes are freezing.",
      ],
      [
        'cannot-see-animals',
        { animal: 'zebra' },
        'Die Besucher können die Zebras nicht sehen.',
        "The visitors can't see the zebras.",
      ],
      [
        'animal-escaped',
        { animal: 'affe' },
        'Achtung! Ein Affe ist aus dem Gehege ausgebrochen!',
        'Watch out! One of the monkeys has escaped from the enclosure!',
      ],
      [
        'animal-escaped',
        { animal: 'giraffe' },
        'Achtung! Eine Giraffe ist aus dem Gehege ausgebrochen!',
        'Watch out! One of the giraffes has escaped from the enclosure!',
      ],
      [
        'keeper-feeds',
        { animal: 'loewe', food: 'fleisch' },
        'Der Tierpfleger gibt den Löwen das Fleisch.',
        'The keeper gives the meat to the lions.',
      ],
      [
        'keeper-feeds',
        { animal: 'pinguin', food: 'fisch' },
        'Der Tierpfleger gibt den Pinguinen den Fisch.',
        'The keeper gives the fish to the penguins.',
      ],
      [
        'enclosure-dirty',
        { animal: 'giraffe' },
        'Das Gehege der Giraffen ist schmutzig.',
        'The enclosure of the giraffes is dirty.',
      ],
      [
        'children-love',
        { animal: 'loewe' },
        'Die Kinder lieben den Löwen.',
        'The children love the lion.',
      ],
      [
        'children-love',
        { animal: 'pinguin' },
        'Die Kinder lieben den Pinguin.',
        'The children love the penguin.',
      ],
      [
        'children-love',
        { animal: 'nashorn' },
        'Die Kinder lieben das Nashorn.',
        'The children love the rhino.',
      ],
      [
        'weather-forecast',
        { weather: 'kaelte' },
        'Morgen kommt die Kälte.',
        'Tomorrow brings cold.',
      ],
      [
        'child-feeds-animal',
        { animal: 'elefant' },
        'Ein Kind gibt dem Elefanten eine Banane, obwohl Füttern verboten ist!',
        'A child is giving the elephant a banana, although feeding is forbidden!',
      ],
      [
        'child-feeds-animal',
        { animal: 'giraffe' },
        'Ein Kind gibt der Giraffe eine Banane, obwohl Füttern verboten ist!',
        'A child is giving the giraffe a banana, although feeding is forbidden!',
      ],
    ])('%s %j', (templateId, bindings, de, en) => {
      const event = render(templateId, bindings);
      expect(event.text).toBe(de);
      expect(event.translation).toBe(en);
    });
  });

  it('picks the reaction that fits the mood', () => {
    const appropriate = (mood: string) =>
      render('animals-look', { animal: 'loewe', mood })
        .reactions.filter((r) => r.appropriate)
        .map((r) => r.id);
    expect(appropriate('hungrig')).toEqual(['feed']);
    expect(appropriate('krank')).toEqual(['vet']);
    expect(appropriate('gluecklich')).toEqual(['nothing']);
    expect(render('animals-look', { animal: 'loewe', mood: 'hungrig' }).reactions[0]?.label).toBe(
      'Give the lions extra food',
    );
  });

  it('gates animals and buildings behind their words, bigger ones also behind stars', () => {
    const state = (known: number, stars = 1): UnlockState => ({
      vocabMastery: () => 0,
      wordMastery: (ids) => (ids.includes(itemId('pinguin')) || known > 0 ? known : 0),
      resource: () => 0,
      structureCount: () => 0,
      stars: () => stars,
    });
    // Little is open without learning.
    expect(theme.unlocked(state(0)).agents).toEqual(['loewe', 'affe', 'besucher', 'tierpfleger']);
    expect(theme.unlocked(state(0)).structures).toEqual(['gehege', 'bank', 'weg']);
    // The penguin needs its words and two stars.
    expect(theme.unlocked(state(0.3)).agents).not.toContain('pinguin');
    expect(theme.unlocked(state(0.2, 2)).agents).not.toContain('pinguin');
    expect(theme.unlocked(state(0.3, 2)).agents).toContain('pinguin');
    // First buildings need only words; the stage needs better-known words and three stars.
    expect(theme.unlocked(state(0.15)).structures).toContain('futterstand');
    expect(theme.unlocked(state(0.15, 3)).structures).not.toContain('buehne');
    expect(theme.unlocked(state(0.35, 3)).structures).toContain('buehne');
    expect(theme.unlocked(state(1, 3)).structures).not.toContain('streichelzoo');
  });

  it('every word works in the exercises', () => {
    const env: LanguageEnv = { target: germanProfile, baseLang: 'en', items: theme.items };
    const ctx = { env, rng: createRng(1), difficulty: 0.5, newId: sequentialIds('ex') };
    const tw = createTranslateWord();
    const picker = createArticlePicker();
    for (const item of theme.items.words()) {
      const ex = tw.generate(item, ctx);
      expect(tw.grade(ex, ex.solution.answer, env).verdict, item.id).toBe('correct');
      if (picker.supports(item, env)) {
        const pick = picker.generate(item, ctx);
        expect(picker.grade(pick, pick.solution.article, env).verdict).toBe('correct');
      }
    }
  });

  it('grades the n-declension trap on real content', () => {
    const env: LanguageEnv = { target: germanProfile, baseLang: 'en', items: theme.items };
    const tw = createTranslateWord();
    const ex = tw.generate(theme.items.require(itemId('loewe')), {
      env,
      rng: createRng(1),
      difficulty: 0.5,
      newId: sequentialIds('ex'),
    });
    expect(tw.grade(ex, 'den Löwen', env).errors[0]?.code).toBe('WRONG_CASE_ENDING');
    expect(tw.grade(ex, 'die Löwen', env).errors[0]?.code).toBe('WRONG_PLURAL');
  });

  it('weak nouns are tagged with their concept', () => {
    const tagged = theme.items
      .words()
      .filter((w) => w.tags.concepts.includes('grammar.n-declension' as never))
      .map((w) => w.id);
    expect(tagged).toEqual(ids('loewe', 'elefant', 'affe', 'baer', 'eisbaer', 'krake'));
  });
});
