import type { Exercise, ExerciseType } from '../language/exercise.js';
import { finalizeGrade, type ErrorClassification } from '../language/grading.js';
import { conceptId, exerciseTypeId, itemId } from '../language/ids.js';
import { plainText, type Order } from './order.js';

export const SERVICE_ORDER = exerciseTypeId('service-order');

export interface ServiceOrderPrompt {
  readonly activityId: string;
  readonly templateId: string;
  readonly text: string;
}

export interface ServiceOrderSolution {
  readonly concepts: readonly string[];
}

/** How serving went: wrong hand-overs (and wrong questions), and whether help was asked for. */
export interface ServiceOutcome {
  readonly mistakes: number;
  readonly help: boolean;
}

export type ServiceOrderExercise = Exercise<ServiceOrderPrompt, ServiceOrderSolution>;

/** The order as an exercise: its featured words and grammar concepts get the result. */
export function orderExercise(order: Order, id: string): ServiceOrderExercise {
  return {
    id,
    typeId: SERVICE_ORDER,
    itemIds: order.itemIds.map(itemId),
    prompt: {
      activityId: order.activityId,
      templateId: order.templateId,
      text: plainText(order.text),
    },
    solution: { concepts: order.concepts },
    hints: [],
    difficulty: { A1: 0.2, A2: 0.4, B1: 0.65, B2: 0.85 }[order.level],
  };
}

/**
 * One wrong hand-over is a minor misunderstanding, more are a major one, in
 * the order's concepts. Built from orders, so `generate` is not supported.
 */
export function createServiceOrder(): ExerciseType<
  ServiceOrderPrompt,
  ServiceOrderSolution,
  ServiceOutcome
> {
  return {
    id: SERVICE_ORDER,
    supports: () => false,
    generate: () => {
      throw new Error('service-order exercises are built with orderExercise()');
    },
    grade(exercise, response) {
      const concepts = exercise.solution.concepts.map(conceptId);
      const errors: ErrorClassification[] =
        response.mistakes > 0
          ? [
              {
                code: 'COMPREHENSION',
                severity: response.mistakes === 1 ? 'minor' : 'major',
                itemIds: [...exercise.itemIds],
                concepts,
              },
            ]
          : [];
      return finalizeGrade({
        errors,
        expected: exercise.prompt.text,
        normalizedResponse: `${response.mistakes} mistakes${response.help ? ', help' : ''}`,
        assessedConcepts: concepts,
      });
    },
  };
}

/** Reputation for a served order: 3 first time without help, 2 with one slip or help, else 1. */
export function servicePoints(outcome: ServiceOutcome): number {
  if (outcome.mistakes === 0 && !outcome.help) return 3;
  return outcome.mistakes <= 1 ? 2 : 1;
}
