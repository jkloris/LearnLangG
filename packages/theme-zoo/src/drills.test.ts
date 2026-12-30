import {
  bindSlots,
  createGapFill,
  createRng,
  createSentenceBuilder,
  GAP_FILL,
  Game,
  gapFillExercise,
  InMemoryAnswerLog,
  ManualClock,
  sequentialIds,
  splitGap,
  tileExercise,
  WORD_CHOICE,
  WORD_FORM,
  TABLE_FILL,
  createTableFill,
  tableFillExercise,
  type ConceptId,
  type TableFillExercise,
  type GapFillExercise,
  type WordFormExercise,
  type ItemId,
  type SentenceBuilderExercise,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadZooTheme } from './index.js';

const theme = loadZooTheme();
const env = { target: theme.profile, baseLang: theme.baseLang, items: theme.items };
const gapFill = createGapFill();
const builder = createSentenceBuilder();

function drillExercise(id: string, seed: number, fixed: Record<string, string> = {}) {
  const drill = theme.pack.drills.find((d) => d.id === id);
  if (!drill) throw new Error(`no drill ${id}`);
  const rng = createRng(seed);
  const bindings = bindSlots(
    drill.slots,
    theme,
    rng,
    (c, r) => r.pick(c),
    fixed as Record<string, ItemId>,
  );
  const target = drill.text.de ?? '';
  if (splitGap(target).gap === undefined) {
    return tileExercise(
      theme,
      { target, instruction: drill.text.en ?? '', concepts: [drill.concept] },
      bindings,
      rng,
      sequentialIds('t'),
      0.7,
    );
  }
  return gapFillExercise(
    theme,
    {
      target,
      base: drill.text.en,
      concept: drill.concept,
      ...(drill.code ? { code: drill.code } : {}),
    },
    bindings,
    rng,
    sequentialIds('g'),
    0.7,
  );
}

const isGap = (e: { typeId: string }): e is GapFillExercise => e.typeId === GAP_FILL;

describe('grammar drills', () => {
  it('build sound exercises for many bindings', () => {
    for (const drill of theme.pack.drills) {
      for (let seed = 1; seed <= 12; seed++) {
        const ex = drillExercise(drill.id, seed);
        if (isGap(ex)) {
          const { options } = ex.prompt;
          expect(options, drill.id).toContain(ex.solution.answer);
          expect(new Set(options).size, drill.id).toBe(options.length);
          expect(options.length, drill.id).toBeGreaterThanOrEqual(3);
          expect(gapFill.grade(ex, ex.solution.answer, env).verdict).toBe('correct');
          for (const wrong of ex.solution.distractors) {
            const g = gapFill.grade(ex, wrong.text, env);
            expect(g.verdict, `${drill.id}: ${wrong.text}`).toBe('incorrect');
          }
          expect(ex.prompt.translation, drill.id).not.toMatch(/[{}[\]]/u);
        } else {
          const tiles = ex.solution.tokens.map((t) => t.text);
          expect(builder.grade(ex, tiles, env).verdict).toBe('correct');
        }
      }
    }
  });

  it('asks for the right case form, with other cases as wrong choices', () => {
    const ex = drillExercise('acc-feed', 1, { animal: 'loewe' });
    if (!isGap(ex)) throw new Error('expected a gap');
    expect(ex.solution.answer).toBe('den Löwen');
    expect(ex.prompt.before).toBe('Der Tierpfleger füttert ');
    expect(ex.prompt.translation).toBe('The keeper feeds the lion.');
    const wrong = ex.solution.distractors.find((d) => d.text === 'der Löwe');
    expect(wrong?.code).toBe('WRONG_CASE_ENDING');
    const g = gapFill.grade(ex, 'der Löwe', env);
    expect(g.errors[0]?.concepts).toEqual(['grammar.case']);
    expect(g.errors[0]?.itemIds).toEqual(['loewe']);
  });

  it('drills adjective endings that agree with the noun', () => {
    const ex = drillExercise('adj-indef-nom', 1, { animal: 'giraffe', age: 'jung' });
    if (!isGap(ex)) throw new Error('expected a gap');
    expect(ex.prompt.before).toBe('Eine ');
    expect(ex.solution.answer).toBe('junge');
    expect(ex.solution.sentence).toBe('Eine junge Giraffe schläft im Schatten.');
    for (const d of ex.solution.distractors) expect(d.concept).toBe('grammar.adjective-endings');
    const lion = drillExercise('adj-indef-nom', 1, { animal: 'loewe', age: 'jung' });
    if (!isGap(lion)) throw new Error('expected a gap');
    expect(lion.solution.answer).toBe('junger');
  });

  it('drills conjugation with irregular verbs', () => {
    const ex = drillExercise('conj-3sg', 1, { verb: 'fressen' });
    if (!isGap(ex)) throw new Error('expected a gap');
    expect(ex.solution.answer).toBe('frisst');
    expect(gapFill.grade(ex, 'fressen', env).errors[0]?.code).toBe('WRONG_CONJUGATION');
  });

  it('offers fixed choices for prepositions', () => {
    const ex = drillExercise('prep-ins', 1);
    if (!isGap(ex)) throw new Error('expected a gap');
    expect(ex.solution.answer).toBe('ins');
    expect(ex.prompt.options).toEqual(expect.arrayContaining(['ins', 'im', 'in die']));
    expect(gapFill.grade(ex, 'im', env).errors[0]?.code).toBe('WRONG_CASE_ENDING');
  });

  it('grades typed gaps: a missing umlaut is a slip, a wrong ending is not', () => {
    const ex = drillExercise('acc-feed', 1, { animal: 'loewe' });
    if (!isGap(ex)) throw new Error('expected a gap');
    expect(gapFill.grade(ex, 'den loewen', env).verdict).toBe('correct');
    const slip = gapFill.grade(ex, 'den Lowen', env);
    expect(slip.severity).toBe('minor');
    expect(gapFill.grade(ex, 'den Löwe', env).severity).toBe('major');
    const adj = drillExercise('adj-indef-nom', 1, { animal: 'loewe', age: 'jung' });
    if (!isGap(adj)) throw new Error('expected a gap');
    expect(gapFill.grade(adj, 'junges', env).severity).toBe('major');
  });

  it('counts word-order slips in tile drills against the drill concept', () => {
    const ex = drillExercise('sub-weil', 1, { animal: 'affe' });
    if (isGap(ex)) throw new Error('expected tiles');
    expect(ex.solution.sentence).toBe('Weil die Affen hungrig sind, füttern wir sie sofort.');
    const swapped = ['Weil', 'die', 'Affen', 'sind', 'hungrig', 'füttern', 'wir', 'sie', 'sofort'];
    const g = builder.grade(ex, swapped, env);
    expect(g.errors[0]?.code).toBe('WORD_ORDER');
    expect(g.errors[0]?.concepts).toContain('syntax.subordinate-clauses');
  });
});

describe('Game: quizzes and grammar sessions', () => {
  const create = () =>
    Game.create({
      theme,
      clock: new ManualClock(Date.UTC(2026, 0, 1)),
      log: new InMemoryAnswerLog(),
    });

  it('never repeats the same kind of quiz twice in a row for a word', async () => {
    const game = await create();
    let last: string | undefined;
    for (let i = 0; i < 20; i++) {
      const plan = game.planMinigame('gehege' as ItemId);
      if (!plan) throw new Error('no plan');
      expect(plan.exercise.typeId).not.toBe(last);
      last = plan.exercise.typeId;
    }
  });

  it('mixes quiz kinds, including recognition and grammar sentences', async () => {
    const game = await create();
    const kinds = new Set<string>();
    for (let i = 0; i < 40; i++)
      kinds.add(game.planMinigame('loewe' as ItemId)?.exercise.typeId ?? '');
    expect(kinds).toContain(WORD_CHOICE);
    expect(kinds).toContain(GAP_FILL);
    expect(kinds.size).toBeGreaterThanOrEqual(3);
  });

  it('asks word forms only once the meaning is known, mostly for well-known words', async () => {
    const game = await create();
    const kinds = (mastery: number): string[] => {
      const spy = Object.create(game.tutor) as Game['tutor'];
      Object.defineProperty(spy, 'itemMastery', { value: () => mastery });
      return Array.from(
        { length: 40 },
        () => spy.planMinigame('loewe' as ItemId)?.exercise.typeId ?? '',
      );
    };
    expect(kinds(0)).not.toContain(WORD_FORM);
    const known = kinds(0.8).filter((k) => k === WORD_FORM).length;
    expect(known).toBeGreaterThan(10);
  });

  it('grades a word form and says why a wrong form is wrong', async () => {
    const game = await create();
    const ex = game.registry.require(WORD_FORM).generate(theme.items.require('loewe' as ItemId), {
      env,
      rng: createRng(3),
      difficulty: 1,
      newId: sequentialIds('t'),
    }) as WordFormExercise;
    expect(ex.prompt.cue.length).toBeGreaterThan(0);
    const right = await game.answer(ex, ex.solution.answer, 'academy', 3000);
    expect(right.grade.verdict).toBe('correct');
    const d = ex.solution.distractors[0];
    if (!d) throw new Error('no distractor');
    const wrong = await game.answer(ex, d.text, 'academy', 3000);
    expect(wrong.grade.verdict).toBe('incorrect');
    expect(d.why?.length ?? 0).toBeGreaterThan(0);
  });

  it('explains every wrong choice in grammar gaps', () => {
    for (const drill of theme.pack.drills) {
      const { gap } = splitGap(drill.text.de ?? '');
      if (gap === undefined) continue;
      if (!gap.includes('{')) {
        const wrong = gap.split('|').slice(1);
        expect(Object.keys(drill.why ?? {}).sort(), drill.id).toEqual(wrong.sort());
        continue;
      }
      const ex = drillExercise(drill.id, 5);
      if (!isGap(ex)) throw new Error('expected a gap');
      for (const d of ex.solution.distractors)
        expect(d.why, `${drill.id}: ${d.text}`).toBeDefined();
    }
  });

  it('opens a grammar topic once an exercise assessed it', async () => {
    const game = await create();
    const before = game.grammarTopics().find((t) => t.topic.concept === 'grammar.case');
    expect(before?.met).toBe(false);
    const ex = drillExercise('acc-feed', 1, { animal: 'loewe' });
    if (!isGap(ex)) throw new Error('expected a gap');
    await game.answer(ex, 'dem Löwen', 'academy', 3000);
    const after = game.grammarTopics().find((t) => t.topic.concept === 'grammar.case');
    expect(after?.met).toBe(true);
    expect(after?.attempts).toBe(1);
  });

  it('finds the weak spot, practises it, and measures grammar skill', async () => {
    const game = await create();
    expect(game.weakSpot()).toBeUndefined();
    expect(game.grammarSkill('grammar.pronouns')).toBe(0);
    for (const [drillId, wrong] of [
      ['pron-acc', 'ihm'],
      ['pron-dat', 'sie'],
      ['pron-thing', 'es'],
      ['pron-dat-pl', 'sie'],
    ] as const) {
      const ex = drillExercise(drillId, 1);
      if (!isGap(ex)) throw new Error('expected a gap');
      await game.answer(ex, wrong, 'academy', 3000);
    }
    expect(game.weakSpot()?.topic.concept).toBe('grammar.pronouns');

    const plans = game.focusSession('grammar.pronouns');
    expect(plans).toHaveLength(5); // four drills and the pronoun table
    expect(plans.filter((p) => p.exercise.typeId === TABLE_FILL)).toHaveLength(1);
    for (const p of plans) {
      const concept =
        p.exercise.typeId === TABLE_FILL
          ? (p.exercise as TableFillExercise).solution.concept
          : (p.exercise as GapFillExercise).solution.concept;
      expect(concept).toBe('grammar.pronouns');
    }
    expect(game.canPractise('grammar.pronouns')).toBe(true);

    // Right answers raise the skill, but few answers count for less.
    const skillAfterWrong = game.grammarSkill('grammar.pronouns');
    for (const p of plans.filter((x) => isGap(x.exercise))) {
      const ex = p.exercise as GapFillExercise;
      await game.answer(ex, ex.solution.answer, 'academy', 3000);
    }
    expect(game.grammarSkill('grammar.pronouns')).toBeGreaterThan(skillAfterWrong);
  });

  it('gates areas on a grammar topic (the grammar map)', () => {
    const aquarium = theme.pack.research.find((r) => r.id === 'aquarium');
    expect(aquarium?.requires).toContainEqual({
      kind: 'grammar',
      concept: 'grammar.perfect',
      min: 0.6,
    });
  });

  it('mixes two tables into a grammar session, logged without items', async () => {
    const game = await create();
    const plans = game.grammarSession(8);
    expect(plans).toHaveLength(8);
    const tables = plans.filter((p) => p.exercise.typeId === TABLE_FILL);
    expect(tables).toHaveLength(2);
    const ex = tables[0]?.exercise as TableFillExercise;
    const { grade, record } = await game.answer(ex, ex.solution.answers, 'academy', 20000);
    expect(grade.verdict).toBe('correct');
    expect(record.itemIds).toEqual([]);
    expect(record.assessedConcepts).toEqual([ex.solution.concept]);
  });

  it('blanks more of a table at higher difficulty and gives partial credit', () => {
    const table = theme.profile.topics
      ?.flatMap((t) => t.tables ?? [])
      .find((t) => t.id === 'articles-def');
    if (!table) throw new Error('no table');
    const blanks = (d: number): number =>
      Object.keys(
        tableFillExercise(
          table,
          'grammar.case' as ConceptId,
          'en',
          createRng(1),
          sequentialIds('t'),
          d,
        ).solution.answers,
      ).length;
    expect(blanks(0)).toBe(3);
    expect(blanks(1)).toBe(13);
    const hard = tableFillExercise(
      table,
      'grammar.case' as ConceptId,
      'en',
      createRng(2),
      sequentialIds('t'),
      0.9,
    );
    const fullRow = hard.prompt.rows.some((r) => r.cells.every((c) => c === null));
    expect(fullRow).toBe(true);
    const keys = Object.keys(hard.solution.answers);
    const response = Object.fromEntries(
      keys.map((k, i) => [k, i === 0 ? 'xyz' : (hard.solution.answers[k] ?? '')]),
    );
    const g = createTableFill().grade(hard, response, env);
    expect(g.verdict).toBe('partial');
    expect(g.score).toBeCloseTo((keys.length - 1) / keys.length);
    expect(g.errors).toHaveLength(1);
    expect(g.errors[0]?.code).toBe('WRONG_ARTICLE');
  });

  it('skips quizzes for well-known words', async () => {
    const game = await create();
    expect(game.quizNeeded('loewe' as ItemId)).toBe(true);
    const spy = Object.create(game.tutor) as Game['tutor'];
    Object.defineProperty(spy, 'itemMastery', { value: () => 0.8 });
    expect(spy.quizNeeded('loewe' as ItemId)).toBe(false);
  });

  it('builds grammar sessions without repeats, logged like other answers', async () => {
    const game = await create();
    const plans = game.grammarSession(8);
    expect(plans).toHaveLength(8);
    expect(new Set(plans.map((p) => p.exercise.id)).size).toBe(8);
    const first = plans[0];
    if (!first) throw new Error('no plan');
    const response = isGap(first.exercise)
      ? first.exercise.solution.answer
      : (first.exercise as SentenceBuilderExercise).solution.tokens.map((t) => t.text);
    const { grade } = await game.answer(first.exercise, response, 'academy', 4000);
    expect(grade.verdict).toBe('correct');
  });
});
