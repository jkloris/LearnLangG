import { anyAnimal } from './areas.js';
import { drill, type DrillInput } from './drills.js';

const CASE = 'grammar.case';
const PREP = 'grammar.prepositions';
const CONJ = 'grammar.conjugation';

const animals = anyAnimal();
/** Things that are planted, built, or just put somewhere. */
const planted = { items: ['baum', 'busch'] };
const built = { items: ['teich', 'hoehle', 'klettergeruest', 'unterstand'] };
const put = { items: ['felsen', 'spielzeug'] };
const standing = { items: ['baum', 'klettergeruest', 'unterstand'] };
const all = {
  items: [
    'baum',
    'busch',
    'felsen',
    'teich',
    'hoehle',
    'klettergeruest',
    'unterstand',
    'spielzeug',
  ],
};

const INTO = 'Where to? (direction) → accusative: in + das = ins.';
const IN = 'Where? (location) → dative: in + dem = im.';

/**
 * The quiz when a furnishing goes into an enclosure: two-way prepositions
 * (ins = direction, im = location), stehen vs. stellen, and the accusative
 * article. Sentences with `animal` are for enclosures with residents, the
 * others for empty ones.
 */
export const placements: DrillInput[] = [
  drill(
    'place-plant',
    'A2',
    PREP,
    'Pflanz {thing:acc.sg.indef} [ins|im|in dem] Gehege {animal:gen.pl.def}!',
    'Plant a {thing:sg} in the enclosure of the {animal:pl}!',
    { slots: { thing: planted, animal: animals }, code: 'WRONG_CASE_ENDING', note: INTO },
  ),
  drill(
    'place-build',
    'A2',
    PREP,
    'Bau {thing:acc.sg.indef} [ins|im|in dem] Gehege {animal:gen.pl.def}!',
    'Build a {thing:sg} in the enclosure of the {animal:pl}!',
    { slots: { thing: built, animal: animals }, code: 'WRONG_CASE_ENDING', note: INTO },
  ),
  drill(
    'place-put',
    'A2',
    PREP,
    'Leg {thing:acc.sg.def} [ins|im|in dem] Gehege {animal:gen.pl.def}!',
    'Put the {thing:sg} in the enclosure of the {animal:pl}!',
    { slots: { thing: put, animal: animals }, code: 'WRONG_CASE_ENDING', note: INTO },
  ),
  drill(
    'place-is-in',
    'A2',
    PREP,
    '{^thing:nom.sg.def} ist jetzt [im|ins|in das] Gehege {animal:gen.pl.def}.',
    'The {thing:sg} is now in the enclosure of the {animal:pl}.',
    { slots: { thing: all, animal: animals }, code: 'WRONG_CASE_ENDING', note: IN },
  ),
  drill(
    'place-stands',
    'B1',
    CONJ,
    '{^thing:nom.sg.indef} [steht|stellt|stehen] jetzt im Gehege {animal:gen.pl.def}.',
    'A {thing:sg} now stands in the enclosure of the {animal:pl}.',
    {
      slots: { thing: standing, animal: animals },
      code: 'WRONG_CONJUGATION',
      note: 'stehen = to stand (where?, no object); stellen = to put something somewhere. One thing → steht.',
    },
  ),
  drill(
    'place-article',
    'A2',
    CASE,
    'Die Tierpfleger bringen [{thing:acc.sg.def}] ins Gehege {animal:gen.pl.def}.',
    'The keepers bring the {thing:sg} into the enclosure of the {animal:pl}.',
    {
      slots: { thing: all, animal: animals },
      note: 'bringen + accusative object (den, die, das).',
    },
  ),
  // Empty enclosures: no residents to name.
  drill(
    'place-plant-new',
    'A2',
    PREP,
    'Pflanz {thing:acc.sg.indef} [ins|im|in dem] neue Gehege!',
    'Plant a {thing:sg} in the new enclosure!',
    { slots: { thing: planted }, code: 'WRONG_CASE_ENDING', note: INTO },
  ),
  drill(
    'place-build-new',
    'A2',
    PREP,
    'Bau {thing:acc.sg.indef} [ins|im|in dem] neue Gehege!',
    'Build a {thing:sg} in the new enclosure!',
    { slots: { thing: built }, code: 'WRONG_CASE_ENDING', note: INTO },
  ),
  drill(
    'place-put-new',
    'A2',
    PREP,
    'Leg {thing:acc.sg.def} [ins|im|in dem] neue Gehege!',
    'Put the {thing:sg} in the new enclosure!',
    { slots: { thing: put }, code: 'WRONG_CASE_ENDING', note: INTO },
  ),
  drill(
    'place-is-in-new',
    'B1',
    PREP,
    '{^thing:nom.sg.def} ist jetzt [im|ins|in das] neuen Gehege.',
    'The {thing:sg} is now in the new enclosure.',
    { slots: { thing: all }, code: 'WRONG_CASE_ENDING', note: IN },
  ),
];
