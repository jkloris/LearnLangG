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
export {
  AUXILIARIES,
  auxOf,
  conjugateVerb,
  GOVERNS,
  PERSONS,
  regularVerbForms,
  STORABLE_VERB_FORMS,
  type Person,
} from './conjugation.js';
export { germanFormQuestions, pluralPattern, umlaut } from './form-questions.js';
export { explainGermanForm } from './explain.js';
export { GERMAN_TOPICS, pronounTable } from './topics.js';
export {
  GERMAN_ARTICLES,
  GERMAN_CONCEPTS,
  GERMAN_GRAMMAR,
  germanFormError,
  germanProfile,
  normalizeGerman,
} from './german-profile.js';
export { GERMAN_CARD_GRAMMAR } from './cards.js';
export { adjective, noun, phrase, verb, type ItemInput } from './lexicon/words.js';
export { lexicon } from './lexicon/shared.js';
