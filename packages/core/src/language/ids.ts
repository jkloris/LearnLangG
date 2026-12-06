import { z } from 'zod';

export const ItemIdSchema = z.string().min(1).brand<'ItemId'>();
export type ItemId = z.infer<typeof ItemIdSchema>;

/** A grammar/orthography/vocabulary concept, e.g. `grammar.gender` or `case.dative`. */
export const ConceptIdSchema = z.string().min(1).brand<'ConceptId'>();
export type ConceptId = z.infer<typeof ConceptIdSchema>;

export const ExerciseTypeIdSchema = z.string().min(1).brand<'ExerciseTypeId'>();
export type ExerciseTypeId = z.infer<typeof ExerciseTypeIdSchema>;

/** BCP-47-ish language code: `de`, `en`, `pt-BR`. */
export const LangCodeSchema = z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]+)*$/u);
export type LangCode = z.infer<typeof LangCodeSchema>;

export const itemId = (id: string): ItemId => ItemIdSchema.parse(id);
export const conceptId = (id: string): ConceptId => ConceptIdSchema.parse(id);
export const exerciseTypeId = (id: string): ExerciseTypeId => ExerciseTypeIdSchema.parse(id);
