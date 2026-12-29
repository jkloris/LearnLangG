import {
  applyAction,
  commandExercise,
  commandOption,
  commandOptions,
  createInitialState,
  createRng,
  createSentenceBuilder,
  Game,
  InMemoryAnswerLog,
  initializeUnlocks,
  itemReport,
  ManualClock,
  sequentialIds,
  toCsv,
  type CommandOption,
  type GameState,
  type ItemId,
  type SimContext,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadSmallZooTheme } from './test-theme.js';

const theme = loadSmallZooTheme();
const ctx: SimContext = {
  theme,
  vocabMastery: () => 0,
  chooseItem: (c: readonly ItemId[], rng) => rng.pick([...c].sort()),
};
const env = { target: theme.profile, baseLang: theme.baseLang, items: theme.items };
const builder = createSentenceBuilder();

function zooWithLion(): GameState {
  let s = initializeUnlocks(createInitialState(theme, 3), ctx);
  s = { ...s, resources: { ...s.resources, geld: 30000 } };
  for (const action of [
    { type: 'build', structure: 'gehege', x: 0, y: 0 },
    { type: 'addAgent', agent: 'loewe', homeUid: 's1' },
  ] as const) {
    const r = applyAction(s, action, ctx);
    if (!r.ok) throw new Error(r.error);
    s = r.state;
  }
  return s;
}

function option(templateId: string, target: string, state = zooWithLion()): CommandOption {
  const o = commandOption(state, theme, templateId, target);
  if (!o) throw new Error(`no option ${templateId}:${target}`);
  return o;
}

function hungry(state: GameState): GameState {
  return {
    ...state,
    agents: state.agents.map((a) => ({ ...a, stats: { ...a.stats, hunger: 80 } })),
  };
}

const exerciseFor = (o: CommandOption, difficulty = 0.5) =>
  commandExercise(o, theme, createRng(1), sequentialIds('c'), difficulty);

describe('zoo commands', () => {
  it('offers a work plan once an order is practised, and not for homes that have one', () => {
    const plans = (s: GameState): string[] =>
      commandOptions(s, theme)
        .filter((o) => o.action.type === 'setRoutine')
        .map((o) => o.templateId);
    const s = zooWithLion();
    expect(plans(s)).toEqual([]);
    const practised = { ...s, practice: { feed: 3, clean: 3 } };
    const offered = plans(practised);
    expect(offered.some((id) => id.startsWith('routine-feed'))).toBe(true);
    expect(offered.some((id) => id.startsWith('routine-clean'))).toBe(true);
    expect(offered.some((id) => id.startsWith('routine-water'))).toBe(false);
    const fed = { ...practised, routines: [{ homeUid: 's1', kind: 'feed' as const }] };
    expect(plans(fed).some((id) => id.startsWith('routine-feed'))).toBe(false);
    // the sentence builds
    const o = option('routine-water', 'loewe', { ...s, practice: { water: 3 } });
    expect(exerciseFor(o).solution.sentence).toBe(
      'Jeden Morgen bringen die Tierpfleger den Löwen frisches Wasser.',
    );
  });

  it('lists only orders that are possible now', () => {
    const empty = initializeUnlocks(createInitialState(theme, 1), ctx);
    const what = (s: GameState): string[] =>
      commandOptions(s, theme).map((o) => `${o.action.type}:${o.id.split(':')[1] ?? ''}`);
    const ids = what(empty);
    expect(ids).toContain('build:gehege');
    expect(ids).toContain('buy:futter');
    expect(ids.some((id) => id.startsWith('feed'))).toBe(false); // no animals yet
    expect(ids).not.toContain('build:kiosk'); // locked
    expect(ids).not.toContain('addAgent:loewe'); // no enclosure yet

    const withLion = what(zooWithLion());
    expect(withLion).toContain('feed:loewe');
    expect(withLion).toContain('addAgent:loewe');
    expect(withLion).not.toContain('addAgent:affe'); // enclosure is the lions'
  });

  it('offers an order for each place it is about, the most pressing first', () => {
    const act = (state: GameState, action: Parameters<typeof applyAction>[1]): GameState => {
      const r = applyAction(state, action, ctx);
      if (!r.ok) throw new Error(r.error);
      return r.state;
    };
    let s = act(zooWithLion(), { type: 'build', structure: 'gehege', x: 8, y: 0 });
    const second = s.structures.at(-1)?.uid ?? '';
    s = act(s, { type: 'addAgent', agent: 'loewe', homeUid: second });
    s = {
      ...s,
      agents: s.agents.map((a) =>
        a.homeUid === second ? { ...a, stats: { ...a.stats, hunger: 90 } } : a,
      ),
    };
    const feeds = commandOptions(s, theme).filter((o) => o.kind === 'feed');
    expect(feeds.map((o) => o.action)).toEqual([
      { type: 'feed', homeUid: second },
      { type: 'feed', homeUid: 's1' },
    ]);
    expect(new Set(feeds.map((o) => o.id)).size).toBe(2);
    // A single order by kind is about the hungriest home.
    expect(option('feed-now', 'loewe', s).action).toEqual({ type: 'feed', homeUid: second });
  });

  it('offers one sentence per order, stable within a day, mostly at A2/B1', () => {
    const s = zooWithLion();
    const first = commandOptions(s, theme, 'B1');
    expect(commandOptions(s, theme, 'B1')).toEqual(first);
    const keys = first.map((o) => `${o.action.type}:${o.id.split(':')[1] ?? ''}`);
    expect(new Set(keys).size).toBe(keys.length);
    let a1 = 0;
    let total = 0;
    for (let day = 0; day < 40; day++) {
      for (const o of commandOptions({ ...s, tick: day * 24 }, theme, 'B1')) {
        total++;
        if (o.cefr === 'A1') a1++;
      }
    }
    expect(a1 / total).toBeLessThan(0.25);
  });

  it('uses mood words only when they are true', () => {
    expect(commandOption(zooWithLion(), theme, 'feed-hungry', 'loewe')).toBeUndefined();
    const o = option('feed-hungry', 'loewe', hungry(zooWithLion()));
    expect(o.bindings.food).toBe('fleisch'); // what lions eat
    expect(exerciseFor(o).solution.sentence).toBe('Gib den hungrigen Löwen Fleisch!');
    expect(o.instruction).toBe('Give the hungry lions some meat!');
    expect(
      exerciseFor(option('feed-because', 'loewe', hungry(zooWithLion()))).solution.sentence,
    ).toBe('Weil die Löwen hungrig sind, füttern wir sie jetzt.');
  });

  it('declines adjectives against the target', () => {
    const young = exerciseFor(option('buy-young', 'loewe'));
    expect(young.solution.sentence).toBe('Kauf bitte einen jungen Löwen!');
    const built = exerciseFor(option('build-new', 'gehege'));
    expect(['Bau bitte ein neues Gehege!', 'Bau bitte ein großes Gehege!']).toContain(
      built.solution.sentence,
    );
  });

  it('renders German sentences with English instructions', () => {
    const buy = exerciseFor(option('buy-animal', 'loewe'));
    expect(buy.solution.sentence).toBe('Kaufe einen Löwen!');
    expect(buy.prompt.instruction).toBe('Buy one more lion!');
    expect(buy.solution.tokens.map((t) => t.text)).toEqual(['Kaufe', 'einen', 'Löwen']);
    expect(exerciseFor(option('feed-now', 'loewe')).solution.sentence).toBe(
      'Jetzt füttern wir die Löwen.',
    );
    expect(exerciseFor(option('build', 'gehege')).solution.sentence).toBe('Baue ein Gehege!');
  });

  it('offers the right tiles plus distractors that are never correct words', () => {
    const ex = exerciseFor(option('buy-animal', 'loewe'), 0.9);
    const solution = ex.solution.tokens.map((t) => t.text);
    for (const w of solution) expect(ex.prompt.tiles).toContain(w);
    expect(ex.prompt.tiles.length).toBeGreaterThan(solution.length + 2);
    const kinds = new Set(ex.solution.distractors.map((d) => d.kind));
    expect(kinds).toEqual(new Set(['form', 'conjugation', 'other']));
    for (const d of ex.solution.distractors) expect(solution).not.toContain(d.text);
  });

  it('grades word order and endings as minor, wrong words as major', () => {
    const ex = exerciseFor(option('feed-now', 'loewe'));
    const grade = (tiles: string[]) => builder.grade(ex, tiles, env);
    expect(grade(['Jetzt', 'füttern', 'wir', 'die', 'Löwen']).verdict).toBe('correct');
    // ae for ä is fine
    expect(grade(['Jetzt', 'fuettern', 'wir', 'die', 'Loewen']).verdict).toBe('correct');

    const order = grade(['Jetzt', 'wir', 'füttern', 'die', 'Löwen']);
    expect(order.severity).toBe('minor');
    expect(order.errors.map((e) => e.code)).toEqual(['WORD_ORDER']);

    const form = ex.solution.distractors.find((d) => d.kind === 'form');
    if (form) {
      const tiles = ex.solution.tokens.map((t) => t.text);
      const pos = form.text === form.text.toLowerCase() && tiles.includes('die') ? 3 : 4;
      tiles[pos] = form.text;
      const g = grade(tiles);
      expect(g.severity).toBe('minor');
    }

    const conj = grade(['Jetzt', 'füttert', 'wir', 'die', 'Löwen']);
    expect(conj.errors.map((e) => e.code)).toEqual(['WRONG_CONJUGATION']);

    const other = ex.solution.distractors.find((d) => d.kind === 'other');
    expect(other).toBeDefined();
    const wrong = grade(['Jetzt', 'füttern', 'wir', 'die', other?.text ?? '']);
    expect(wrong.severity).toBe('major');
    expect(wrong.errors[0]?.confusedWith).toBe(other?.itemId);

    expect(grade(['Jetzt', 'füttern']).severity).toBe('major');
  });

  it('runs a command through the Game: logged as "command", executed by severity', async () => {
    const log = new InMemoryAnswerLog();
    const game = await Game.create({
      theme,
      clock: new ManualClock(Date.UTC(2026, 0, 1)),
      log,
      state: zooWithLion(),
    });
    const o = commandOption(game.state, theme, 'buy-animal', 'loewe');
    if (!o) throw new Error('no option');
    const plan = game.planCommand(o);
    const right = plan.exercise.solution.tokens.map((t) => t.text);
    const { submission, action } = await game.giveCommand(o, plan.exercise, right, 5000);
    expect(submission.grade.verdict).toBe('correct');
    expect(action?.ok).toBe(true);
    expect(game.state.agents.filter((a) => a.defId === 'loewe')).toHaveLength(2);
    expect((await log.query())[0]?.context).toBe('command');

    const o2 = commandOption(game.state, theme, 'feed-now', 'loewe');
    if (!o2) throw new Error('no option');
    const plan2 = game.planCommand(o2);
    const swapped = ['Jetzt', 'wir', 'füttern', 'die', 'Löwen'];
    const r2 = await game.giveCommand(o2, plan2.exercise, swapped, 5000);
    expect(r2.submission.grade.severity).toBe('minor');
    expect(game.state.pending).toHaveLength(1);
  });
});

describe('adaptive events', () => {
  it('a beginner rarely sees texts above their level', async () => {
    const game = await Game.create({
      theme,
      clock: new ManualClock(Date.UTC(2026, 0, 1)),
      log: new InMemoryAnswerLog(),
      minLevel: 'A1',
    });
    expect(game.learnerLevel()).toBe('A1');
    const weight = game.simContext().templateWeight;
    const b1 = theme.pack.eventTemplates.find((t) => t.cefr === 'B1');
    const a1 = theme.pack.eventTemplates.find((t) => t.cefr === 'A1');
    if (!weight || !b1 || !a1) throw new Error('missing');
    expect(weight(a1)).toBe(1);
    expect(weight(b1)).toBe(0.1);
  });

  it('starts at A2/B1 by default: A1 texts become rare', async () => {
    const game = await Game.create({
      theme,
      clock: new ManualClock(Date.UTC(2026, 0, 1)),
      log: new InMemoryAnswerLog(),
    });
    expect(game.learnerLevel()).toBe('B1');
    const weight = game.simContext().templateWeight;
    const a1 = theme.pack.eventTemplates.find((t) => t.cefr === 'A1');
    const a2 = theme.pack.eventTemplates.find((t) => t.cefr === 'A2');
    const b1 = theme.pack.eventTemplates.find((t) => t.cefr === 'B1');
    if (!weight || !a1 || !a2 || !b1) throw new Error('missing');
    expect(weight(a2)).toBe(1);
    expect(weight(b1)).toBe(1);
    expect(weight(a1)).toBeLessThan(0.5);
  });
});

describe('weak items export', () => {
  it('reports article, plural and translation per item as CSV', async () => {
    const game = await Game.create({
      theme,
      clock: new ManualClock(Date.UTC(2026, 0, 1)),
      log: new InMemoryAnswerLog(),
    });
    const plan = game.planMinigame('loewe' as ItemId);
    if (!plan) throw new Error('no plan');
    await game.answer(plan.exercise, 'die Katze', 'minigame', 3000);
    const rows = itemReport(['loewe' as ItemId], {
      items: theme.items,
      profile: theme.profile,
      baseLang: 'en',
      model: game.model,
      now: Date.UTC(2026, 0, 1),
    });
    expect(rows).toEqual([
      {
        word: 'Löwe',
        article: 'der',
        plural: 'Löwen',
        translation: 'the lion',
        topic: 'animals',
        mastery: expect.any(Number) as number,
        errorCount: 1,
      },
    ]);
    expect(rows[0]?.mastery).toBeLessThan(0.1);
    const csv = toCsv(
      ['german', 'english'],
      [
        ['Löwe', 'lion, big cat'],
        ['x"y', 1],
      ],
    );
    expect(csv).toBe('german,english\r\nLöwe,"lion, big cat"\r\n"x""y",1\r\n');
  });
});
