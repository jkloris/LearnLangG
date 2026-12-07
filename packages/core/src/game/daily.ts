import type { ItemId } from '../language/ids.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import type { Directions, ReportTemplate } from '../theme/theme-pack.js';
import { sentenceWords } from '../theme/sentence.js';
import { sizeOf } from './layout.js';
import { landmarks } from './rules.js';
import { renderBase, renderTarget, type Bindings } from './sentences.js';
import type { AgentInstance, GameState, StructureInstance, VisitorQuestion } from './state.js';

/** A target-language sentence with its translation. */
export interface Line {
  readonly text: string;
  readonly translation: string;
  readonly itemIds: readonly ItemId[];
  /** The home the line is about, if any. */
  readonly homeUid?: string;
}

function render(theme: LoadedTheme, text: Readonly<Record<string, string>>, b: Bindings): Line {
  return {
    text: renderTarget(theme, text[theme.targetLang] ?? '', b),
    translation: renderBase(theme, text[theme.baseLang], b),
    itemIds: [...new Set(Object.values(b))],
  };
}

const inRange = (t: ReportTemplate, v: number): boolean =>
  (t.min === undefined || v >= t.min) && (t.max === undefined || v <= t.max);

function occupants(state: GameState, uid: string): AgentInstance[] {
  return state.agents.filter((a) => a.homeUid === uid);
}

/**
 * The morning report: one line per thing that needs attention (hungry,
 * thirsty, sick … residents, dirty homes, low stock), or a calm line.
 */
export function briefingLines(state: GameState, theme: LoadedTheme, limit = 6): Line[] {
  const lines: Line[] = [];
  const homes = state.structures
    .map((s) => ({ s, occ: occupants(state, s.uid) }))
    .filter(({ occ }) => occ.length > 0);
  for (const t of theme.pack.reports) {
    if (t.when === 'agent' || t.when === 'structure') {
      for (const { s, occ } of homes) {
        const value =
          t.when === 'structure'
            ? s.condition
            : occ.reduce((sum, a) => sum + (a.stats[t.stat ?? ''] ?? 0), 0) / occ.length;
        const species = theme.agent(occ[0]?.defId ?? '')?.itemId;
        if (!species || !inRange(t, value)) continue;
        lines.push({ ...render(theme, t.text, { animal: species }), homeUid: s.uid });
      }
    } else if (t.when === 'resource' && t.resource !== undefined) {
      if (inRange(t, state.resources[t.resource] ?? 0)) lines.push(render(theme, t.text, {}));
    }
  }
  if (lines.length === 0) {
    const calm = theme.pack.reports.find((t) => t.when === 'calm');
    if (calm) lines.push(render(theme, calm.text, {}));
  }
  return lines.slice(0, limit);
}

export interface GoalView extends Line {
  readonly progress: number;
  readonly required: number;
  readonly done: boolean;
  readonly reward: Readonly<Record<string, number>>;
}

/** Today's goal as a sentence (the director's request). */
export function goalView(state: GameState, theme: LoadedTheme): GoalView | undefined {
  const goal = state.goal;
  const template = goal ? theme.pack.goals.find((g) => g.id === goal.templateId) : undefined;
  if (!goal || !template) return undefined;
  return {
    ...render(theme, template.text, goal.bindings),
    progress: goal.progress,
    required: goal.required,
    done: goal.done,
    reward: template.reward,
  };
}

/**
 * A short target-language news line from the pack's `announcements` (e.g.
 * `born`: "Bei den Löwen gibt es Nachwuchs!"), about a species if given.
 */
export function announcement(
  theme: LoadedTheme,
  key: string,
  agentDefId?: string,
): Line | undefined {
  const text = theme.pack.announcements[key];
  if (!text) return undefined;
  const animal = agentDefId === undefined ? undefined : theme.agent(agentDefId)?.itemId;
  return render(theme, text, animal ? { animal } : {});
}

/** An achievement's title as a line (target language with translation). */
export function achievementLine(theme: LoadedTheme, id: string): Line | undefined {
  const a = theme.pack.achievements.find((x) => x.id === id);
  return a ? render(theme, a.text, {}) : undefined;
}

// ------------------------------------------------------------------ directions

export type Relation = 'left' | 'right' | 'behind' | 'front';

const center = (theme: LoadedTheme, s: StructureInstance): { x: number; y: number } => {
  const size = sizeOf(theme, s);
  return { x: s.x + size.w / 2, y: s.y + size.h / 2 };
};

/**
 * Where `subject` is, seen from `ref`, on the map (the entrance is at the
 * bottom edge): mostly sideways → left/right of it, else behind it (further
 * from the entrance) or in front of it.
 */
export function relationOf(
  theme: LoadedTheme,
  subject: StructureInstance,
  ref: StructureInstance,
): Relation {
  const a = center(theme, subject);
  const b = center(theme, ref);
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'behind' : 'front';
}

/** The landmark closest to `subject` (by centre distance). */
export function nearestLandmark(
  state: GameState,
  theme: LoadedTheme,
  subject: StructureInstance,
): StructureInstance | undefined {
  const c = center(theme, subject);
  return landmarks(state, theme)
    .filter((s) => s.uid !== subject.uid)
    .map((s) => {
      const d = center(theme, s);
      return { s, dist: Math.hypot(d.x - c.x, d.y - c.y) };
    })
    .sort((p, q) => p.dist - q.dist || p.s.uid.localeCompare(q.s.uid))[0]?.s;
}

export interface QuestionView {
  readonly uid: string;
  readonly structureUid: string;
  readonly refUid: string;
  readonly relation: Relation;
  readonly expiresTick: number;
  /** The visitor's question. */
  readonly ask: Line;
  /** Target-language answer template (no gap) and its slot bindings. */
  readonly answerTemplate: string;
  readonly answerTranslation: string;
  readonly bindings: Bindings;
  /** Words of the other directions: picking one sends the visitor the wrong way. */
  readonly wrongWords: readonly string[];
}

/** A visitor question with everything needed to answer it from the current map. */
export function questionView(
  state: GameState,
  theme: LoadedTheme,
  q: VisitorQuestion,
): QuestionView | undefined {
  const directions: Directions | undefined = theme.pack.directions;
  const subject = state.structures.find((s) => s.uid === q.structureUid);
  if (!directions || !subject) return undefined;
  const ref = nearestLandmark(state, theme, subject);
  if (!ref) return undefined;
  const t = theme.targetLang;
  const b = theme.baseLang;
  const residentOf = (s: StructureInstance): ItemId | undefined =>
    theme.agent(occupants(state, s.uid)[0]?.defId ?? '')?.itemId;
  const itemOf = (s: StructureInstance): ItemId | undefined => theme.structure(s.defId)?.itemId;

  const animal = residentOf(subject);
  const refAnimal = residentOf(ref);
  const place = itemOf(subject);
  const refItem = itemOf(ref);
  if (!place || !refItem) return undefined;
  const bindings: Record<string, ItemId> = { place, ref: refItem };
  if (animal) bindings.animal = animal;
  if (refAnimal) bindings.refAnimal = refAnimal;

  const relation = relationOf(theme, subject, ref);
  const refPhrase = refAnimal ? directions.refResidents : directions.refPlace;
  const where = (lang: string): string =>
    `${directions.relations[relation][lang] ?? ''} ${refPhrase[lang] ?? ''}`;
  const answer = animal ? directions.answerResidents : directions.answerPlace;
  const ask = animal ? directions.askResidents : directions.askPlace;

  const right = new Set(sentenceWords(directions.relations[relation][t] ?? ''));
  const wrongWords = [
    ...new Set(
      (Object.keys(directions.relations) as Relation[])
        .filter((r) => r !== relation)
        .flatMap((r) => sentenceWords(directions.relations[r][t] ?? '')),
    ),
  ].filter((w) => !right.has(w));

  return {
    uid: q.uid,
    structureUid: subject.uid,
    refUid: ref.uid,
    relation,
    expiresTick: q.expiresTick,
    ask: render(theme, ask, bindings),
    answerTemplate: (answer[t] ?? '').replace('{where}', where(t)),
    answerTranslation: renderBase(theme, (answer[b] ?? '').replace('{where}', where(b)), bindings),
    bindings,
    wrongWords,
  };
}
