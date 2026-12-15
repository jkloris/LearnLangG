// Writes SENTENCES.md: every German sentence the zoo pack can produce, one line per
// combination of slot fillers (deduplicated), with its English translation. Then runs
// rule checks over them and lists what looks wrong. Exits with 1 if a check fails.
// Run after `npm run build` (or `npx tsc -b`):
//   npm run sentences -w @sprachzoo/theme-zoo
import { writeFileSync } from 'node:fs';
import {
  commandTargets,
  templateFits,
  renderBase,
  renderTarget,
  slotCandidates,
} from '@sprachzoo/core';
import { loadZooTheme } from '../dist/index.js';

const theme = loadZooTheme();
const pack = theme.pack;
const sets = new Map(pack.vocabSets.map((s) => [s.id, s]));
const LIMIT = 20000;

/** Every combination of slot fillers (cartesian product), capped at LIMIT. */
function combos(candidates) {
  let out = [{}];
  for (const [slot, ids] of Object.entries(candidates)) {
    const next = [];
    for (const b of out) for (const id of ids) next.push({ ...b, [slot]: id });
    out = next;
    if (out.length > LIMIT) {
      warnings.push(`capped at ${LIMIT} combinations`);
      return out.slice(0, LIMIT);
    }
  }
  return out;
}

const warnings = [];
const sections = []; // { title, rows: [{ source, de, en }] }
let current;
const section = (title) => {
  current = { title, rows: [] };
  sections.push(current);
};
const seen = new Set();
/** Gender of each bound noun, e.g. "animal=m,food=n": sentences alike in it test the same grammar. */
const signature = (bindings = {}) =>
  Object.entries(bindings)
    .map(([slot, id]) => {
      const item = id === undefined ? undefined : theme.items.get(id);
      if (item?.kind !== 'word') return `${slot}=?`;
      const f = item.features ?? {};
      const pl =
        f.plural === null || f.plural === undefined
          ? ''
          : f.plural.endsWith('s')
            ? '-s'
            : f.plural === item.lemma
              ? '=sg'
              : '';
      return `${slot}=${f.gender ?? item.tags.pos}${pl}${f.weak ? '-weak' : ''}${f.plural === null ? '-mass' : ''}`;
    })
    .sort()
    .join(',');
const add = (source, de, en, bindings) => {
  const key = `${current.title}|${de}`;
  if (seen.has(key)) return;
  seen.add(key);
  current.rows.push({ source, de, en, sig: `${source}|${signature(bindings)}` });
};
const render = (source, text, bindings) => {
  try {
    add(
      source,
      renderTarget(theme, text.de ?? '', bindings),
      renderBase(theme, text.en, bindings),
      bindings,
    );
  } catch (e) {
    add(source, `RENDER ERROR: ${e.message}`, text.de ?? '');
  }
};
const candidatesOf = (slots) =>
  Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, slotCandidates(v, sets)]));

const housed = pack.agents.filter((a) => a.housedIn.length > 0).map((a) => a.itemId);
const structureItems = pack.structures.map((s) => s.itemId);

// ---------------------------------------------------------------- events
section('Events and replies');
for (const t of pack.eventTemplates) {
  const cands = Object.fromEntries(
    Object.keys(t.slots).map((s) => [s, theme.slotCandidates(t, s)]),
  );
  for (const b of combos(cands)) {
    try {
      const e = theme.instantiateEvent(t.id, b);
      add(`event ${t.id}`, e.text, e.translation, b);
      for (const r of e.reactions) {
        if (r.targetLabel) add(`event ${t.id} / reply ${r.id}`, r.targetLabel, r.label, b);
      }
    } catch (err) {
      add(`event ${t.id}`, `RENDER ERROR: ${err.message}`, '');
    }
  }
}

// ---------------------------------------------------------------- orders
section('Orders (commands)');
for (const t of pack.commands) {
  const cands = { ...candidatesOf(t.slots) };
  cands.target = commandTargets(pack, t.action)
    .filter((x) => templateFits(t, x.id))
    .map((x) => x.itemId);
  for (const b of combos(cands)) render(`command ${t.id}`, t.text, b);
}

// ---------------------------------------------------------------- drills, placements
section('Grammar drills');
for (const d of pack.drills) {
  for (const b of combos(candidatesOf(d.slots))) render(`drill ${d.id}`, d.text, b);
}
section('Placement quizzes');
for (const d of pack.placements) {
  for (const b of combos(candidatesOf(d.slots))) render(`placement ${d.id}`, d.text, b);
}

// ---------------------------------------------------------------- daily texts
section('Morning report');
for (const r of pack.reports) {
  const needsAnimal = /\{\^?animal/u.test(r.text.de ?? '');
  for (const b of needsAnimal ? housed.map((animal) => ({ animal })) : [{}]) {
    render(`report ${r.id}`, r.text, b);
  }
}

section('Director’s goals');
for (const g of pack.goals) {
  const hasTarget = /\{\^?target/u.test(g.text.de ?? '');
  const targets = !hasTarget ? [undefined] : g.kind === 'build' ? structureItems : housed;
  for (const target of targets) {
    render(`goal ${g.id}`, g.text, target === undefined ? {} : { target });
  }
}

section('News lines (announcements)');
for (const [key, text] of Object.entries(pack.announcements)) {
  for (const animal of housed) render(`announcement ${key}`, text, { animal });
}

// ---------------------------------------------------------------- directions
const d = pack.directions;
if (d) {
  section('Directions (visitor questions and answers)');
  for (const animal of housed) render('directions askResidents', d.askResidents, { animal });
  for (const place of structureItems) render('directions askPlace', d.askPlace, { place });
  const refs = [
    ...structureItems.map((ref) => ({ phrase: d.refPlace, b: { ref } })),
    ...housed.map((refAnimal) => ({
      phrase: d.refResidents,
      b: { ref: pack.structures.find((s) => s.category === 'habitat')?.itemId, refAnimal },
    })),
  ];
  for (const [rel, relText] of Object.entries(d.relations)) {
    for (const ref of refs) {
      const where = (lang) => `${relText[lang] ?? ''} ${ref.phrase[lang] ?? ''}`;
      for (const animal of housed) {
        render(
          `directions answerResidents ${rel}`,
          {
            de: d.answerResidents.de.replace('{where}', where('de')),
            en: d.answerResidents.en.replace('{where}', where('en')),
          },
          { ...ref.b, animal },
        );
      }
      for (const place of structureItems) {
        render(
          `directions answerPlace ${rel}`,
          {
            de: d.answerPlace.de.replace('{where}', where('de')),
            en: d.answerPlace.en.replace('{where}', where('en')),
          },
          { ...ref.b, place },
        );
      }
    }
  }
}

// ---------------------------------------------------------------- fixed texts
section('Animal needs');
for (const a of pack.agents) if (a.needs) add(`needs ${a.id}`, a.needs.text.de, a.needs.text.en);
section('Achievements');
for (const a of pack.achievements) add(`achievement ${a.id}`, a.text.de, a.text.en);

// ---------------------------------------------------------------- checks
/**
 * Rule checks. Each returns a message or undefined. They catch the mistakes
 * templates make when filled with other words: leftovers, doubled words, missing
 * contractions, pronouns that don't agree, wrong case after prepositions.
 */
const nounGender = new Map();
for (const w of theme.items.words()) {
  if (w.tags.pos !== 'noun') continue;
  const f = theme.profile.inflect(w);
  for (const v of Object.values(f))
    if (typeof v === 'string') nounGender.set(v.split(' ').at(-1), w.features.gender);
}
const fullSentence = new Set([
  'Events and replies',
  'Orders (commands)',
  'Grammar drills',
  'Placement quizzes',
  'Morning report',
  'Director’s goals',
  'News lines (announcements)',
  'Animal needs',
]);
const checks = [
  [
    'leftover placeholder',
    (s) =>
      /[{}[\]@]|undefined|RENDER ERROR/u.test(s) ? 'placeholder or error left in text' : undefined,
  ],
  ['spacing', (s) => (/ {2}| [,.!?:;]|^\s|\s$/u.test(s) ? 'extra space' : undefined)],
  [
    'doubled word',
    (s) => {
      const m = /\b(\p{L}+) \1\b/iu.exec(s);
      return m && !/^(die|das)$/iu.test(m[1]) ? `"${m[0]}"` : undefined;
    },
  ],
  [
    'contraction',
    (s) => {
      const m = /\b(in|an|zu|von|bei) dem\b|\b(in|an) das\b|\bzu der\b/u.exec(s);
      return m
        ? `"${m[0]}" should usually be contracted (im, am, zum, vom, beim, ins, ans, zur)`
        : undefined;
    },
  ],
  [
    'capital start',
    (s, sec) => (fullSentence.has(sec) && /^\p{Ll}/u.test(s) ? 'starts lower case' : undefined),
  ],
  [
    'end punctuation',
    (s, sec, source) =>
      fullSentence.has(sec) && !source.includes('/ reply') && !/[.!?…"“”]$/u.test(s)
        ? 'no final punctuation'
        : undefined,
  ],
  [
    'preposition + case',
    (s) => {
      // dative-only prepositions followed by an accusative/nominative article
      const m =
        /\b(mit|von|bei|nach|aus|seit|zu|gegenüber) (den|der|die|das|einen|eine)\s+(\p{Lu}\p{L}*)/u.exec(
          s,
        );
      if (!m) return undefined;
      const [, prep, art, noun] = m;
      const g = nounGender.get(noun);
      const ok =
        (art === 'der' && g === 'f') || // dat. sg. fem.
        (art === 'den' && /[ns]$/u.test(noun)) || // dat. pl. (-n, or an -s plural)
        false;
      return ok ? undefined : `"${prep} ${art} ${noun}": ${prep} takes the dative`;
    },
  ],
  [
    'für/durch/ohne/gegen + case',
    (s) => {
      const m = /\b(für|durch|ohne|gegen|um) (dem|der|des|einem|einer)\s+(\p{Lu}\p{L}*)/u.exec(s);
      return m ? `"${m[0]}": ${m[1]} takes the accusative` : undefined;
    },
  ],
];

const issues = [];
for (const sec of sections) {
  for (const row of sec.rows) {
    for (const [name, check] of checks) {
      const msg = check(row.de, sec.title, row.source);
      if (msg) issues.push({ sec: sec.title, source: row.source, de: row.de, check: name, msg });
    }
  }
}

// ---------------------------------------------------------------- output
const total = sections.reduce((n, s) => n + s.rows.length, 0);
const lines = [
  '# Every German sentence in the zoo pack (generated)',
  '',
  'Generated by `npm run sentences -w @sprachzoo/theme-zoo`. Do not edit by hand.',
  `${total} distinct sentences. Each template with every allowed filler per slot.`,
  '',
  `## Rule check: ${issues.length} finding(s)`,
  '',
  ...issues.map((i) => `- **${i.check}** (${i.source}): ${i.de} — ${i.msg}`),
  '',
];
for (const sec of sections) {
  lines.push(`## ${sec.title} (${sec.rows.length})`, '');
  let last;
  for (const row of sec.rows) {
    if (row.source !== last) lines.push('', `### ${row.source}`, '');
    last = row.source;
    lines.push(`- ${row.de}  _(${row.en})_`);
  }
  lines.push('');
}
// With --review <file>: one sentence per template and gender pattern, for reading through.
const at = process.argv.indexOf('--review');
if (at > 0 && process.argv[at + 1]) {
  const firsts = new Map();
  for (const sec of sections)
    for (const row of sec.rows) if (!firsts.has(row.sig)) firsts.set(row.sig, row);
  writeFileSync(
    process.argv[at + 1],
    [...firsts.values()].map((r) => `${r.source} | ${r.de}`).join('\n'),
    'utf8',
  );
  console.log(`review sample: ${firsts.size} sentences`);
}
const out = new URL('../SENTENCES.md', import.meta.url);
writeFileSync(out, `${lines.join('\n')}\n`, 'utf8');
console.log(
  `wrote ${decodeURIComponent(out.pathname)}: ${total} sentences, ${issues.length} finding(s)`,
);
for (const w of new Set(warnings)) console.log(`warning: ${w}`);
const byCheck = Object.groupBy(issues, (i) => i.check);
for (const [k, v] of Object.entries(byCheck)) console.log(`  ${k}: ${v.length}`);
process.exitCode = issues.length > 0 ? 1 : 0;
