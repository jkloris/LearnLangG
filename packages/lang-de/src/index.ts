export {
  CASES,
  dativePlural,
  declineNoun,
  DEFINITE_ARTICLES,
  GENDERS,
  INDEFINITE_ARTICLES,
  nounForms,
  NounFeaturesSchema,
  STORABLE_NOUN_FORMS,
  type Case,
  type Gender,
  type GrammaticalNumber,
  type NounFeatures,
} from './declension.js';
export {
  adjectiveStem,
  declineAdjective,
  DETERMINERS,
  STORABLE_ADJECTIVE_FORMS,
  type Determiner,
} from './adjectives.js';
export { conjugateVerb, PERSONS, STORABLE_VERB_FORMS, type Person } from './conjugation.js';
export {
  GERMAN_ARTICLES,
  GERMAN_CONCEPTS,
  GERMAN_GRAMMAR,
  germanFormError,
  germanProfile,
  normalizeGerman,
} from './german-profile.js';
