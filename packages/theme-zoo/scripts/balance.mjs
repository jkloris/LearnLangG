// Plays the zoo headless with a simple bot and reports how fast money, stars and
// unlocks come, to compare balance changes. Run after `npm run build`:
//   npm run balance -w @sprachzoo/theme-zoo -- [--days 60] [--learn none|steady|fast] [--seed 7]
// --learn none: never learns (mastery 0, no academy); steady/fast: mastery grows
// each day and the academy is visited daily.
import {
  applyAction,
  areaOf,
  balanceOf,
  capacityOf,
  createInitialState,
  createRng,
  fits,
  initializeUnlocks,
  parcelStatus,
  upgradeCost,
  workCapacity,
} from '@sprachzoo/core';
import { loadZooTheme } from '../dist/index.js';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .flatMap((a, i, all) => (a.startsWith('--') ? [[a.slice(2), all[i + 1]]] : [])),
);
const DAYS = Number(args.days ?? 60);
const LEARN = args.learn ?? 'steady';
const SEED = Number(args.seed ?? 7);
const PER_DAY = { none: 0, steady: 0.015, fast: 0.04 }[LEARN] ?? 0.015;

const theme = loadZooTheme();
const bal = balanceOf(theme.pack);
const rng = createRng(SEED);
const GOOD = { score: 1, severity: 'none' };
let mastery = 0;
const ctx = {
  theme,
  vocabMastery: () => mastery,
  wordMastery: () => mastery,
  chooseItem: (candidates, r) => r.pick([...candidates].sort()),
};

let s = initializeUnlocks(createInitialState(theme, SEED), ctx);
const tried = { ok: 0, failed: 0, why: {} };
function act(action) {
  const r = applyAction(s, action, ctx);
  if (r.ok) {
    s = r.state;
    tried.ok++;
  } else {
    tried.failed++;
    const k = `${action.type}${action.structure ? ' ' + action.structure : ''}: ${r.error}`;
    tried.why[k] = (tried.why[k] ?? 0) + 1;
  }
  return r.ok;
}

// Layout: one path column up from the entrance, buildings left and right of it.
const PATH_X = Math.floor(bal.mapWidth / 2);
const money = () => s.resources.geld ?? 0;
const def = (id) => theme.structure(id);
const homes = () => s.structures.filter((x) => capacityOf(theme, x) > 0);
const occupants = (uid) => s.agents.filter((a) => a.homeUid === uid);
let pathTop = bal.mapHeight;

function extendPath() {
  for (let y = pathTop - 1; y >= 0; y--) {
    if (!fits(s, theme, def('weg'), PATH_X, y)) break;
    if (!act({ type: 'build', structure: 'weg', x: PATH_X, y })) break;
    pathTop = y;
  }
}

/** A free spot touching the path, left or right of it. */
function spotFor(id, size = def(id).size) {
  for (let y = bal.mapHeight - size.h; y >= pathTop; y--) {
    for (const x of [PATH_X - size.w, PATH_X + 1]) {
      if (fits(s, theme, def(id), x, y, size)) return { x, y, w: size.w, h: size.h };
    }
  }
  return null;
}

function build(id, size) {
  const spot = spotFor(id, size);
  if (!spot) return false;
  const sized = size ? spot : { x: spot.x, y: spot.y };
  return act({ type: 'build', structure: id, ...sized, language: GOOD });
}

function buyLand() {
  const px = Math.floor(PATH_X / bal.landParcel);
  for (let py = Math.floor(pathTop / bal.landParcel) - 1; py >= 0; py--) {
    for (const x of [px, px - 1]) {
      if (parcelStatus(s, theme, x, py) === 'forSale') return act({ type: 'buyLand', x, y: py });
    }
  }
  return false;
}

/** Ground and furnishings the species asks for, in its new home. */
function dress(home, species) {
  const needs = theme.agent(species)?.needs;
  if (!needs) return;
  const { w, h } = { w: home.w ?? 4, h: home.h ?? 4 };
  const cells = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) cells.push({ x: home.x + x, y: home.y + y });
  let i = 0;
  for (const [terrain, share] of Object.entries(needs.ground)) {
    const n = Math.ceil(share * cells.length) + 1;
    const part = cells.slice(i, i + n);
    i += n;
    if (part.length) act({ type: 'paint', uid: home.uid, terrain, cells: part, language: GOOD });
  }
  let j = cells.length - 1;
  for (const [item, count] of Object.entries(needs.furnishings)) {
    for (let k = 0; k < count; k++, j--) {
      const c = cells[j];
      if (c) act({ type: 'furnish', uid: home.uid, item, x: c.x, y: c.y, language: GOOD });
    }
  }
}

function addAnimals() {
  // Fill homes while there is room and space per animal.
  for (const home of homes()) {
    const occ = occupants(home.uid);
    const species = occ[0]?.defId;
    if (!species) continue;
    const space = theme.agent(species)?.needs?.space ?? 1;
    if (occ.length < capacityOf(theme, home) && areaOf(theme, home) / (occ.length + 1) >= space) {
      if (money() > (theme.agent(species)?.cost.geld ?? 0) + 1500) {
        act({ type: 'addAgent', agent: species, homeUid: home.uid, language: GOOD });
      }
    }
  }
  // A new species in an empty home, or a new home for it.
  const have = new Set(s.agents.map((a) => a.defId));
  const next = s.unlocked.agents
    .map((id) => theme.agent(id))
    .filter((d) => d && d.housedIn.length > 0 && !have.has(d.id))
    .sort((a, b) => (a.cost.geld ?? 0) - (b.cost.geld ?? 0))[0];
  if (!next) return;
  let home = homes().find((x) => occupants(x.uid).length === 0);
  // A 5×5 home when there is money for it, else the smallest sensible 4×4.
  const animals = (next.cost.geld ?? 0) * 2;
  const big = money() > (def('gehege').cost.geld * 25) / 16 + animals + 1000;
  const side = big ? 5 : 4;
  if (!home && money() > (def('gehege').cost.geld * side * side) / 16 + animals) {
    if (!build('gehege', { w: side, h: side })) {
      if (buyLand()) extendPath();
      return;
    }
    home = s.structures.at(-1);
  }
  if (home && money() > (next.cost.geld ?? 0) * 2) {
    if (act({ type: 'addAgent', agent: next.id, homeUid: home.uid, language: GOOD })) {
      act({ type: 'addAgent', agent: next.id, homeUid: home.uid, language: GOOD });
      dress(home, next.id);
    }
  }
}

const VISITOR = ['shop', 'attraction', 'amenity'];
function buildForVisitors() {
  if (homes().length < 2) return;
  const built = new Set(s.structures.map((x) => x.defId));
  const next = s.unlocked.structures
    .map(def)
    .filter((d) => d && VISITOR.includes(d.category) && !built.has(d.id))
    .sort((a, b) => (a.cost.geld ?? 0) - (b.cost.geld ?? 0))[0];
  if (next && money() > (next.cost.geld ?? 0) + 3000) {
    if (!build(next.id) && buyLand()) extendPath();
  }
}

function upgradeSomething() {
  const options = s.structures
    .map((x) => ({ x, cost: upgradeCost(theme, x)?.geld }))
    .filter((o) => o.cost !== undefined)
    .sort((a, b) => a.cost - b.cost);
  const o = options[0];
  if (o && money() > o.cost + 8000) act({ type: 'upgrade', uid: o.x.uid, language: GOOD });
}

function care() {
  // Construction sites first: the workers build on while there is time.
  for (const site of s.structures.filter((x) => x.site !== undefined)) {
    while (s.structures.find((x) => x.uid === site.uid)?.site !== undefined) {
      if (!act({ type: 'construct', uid: site.uid, language: GOOD })) break;
    }
  }
  for (const home of homes()) {
    if (occupants(home.uid).length === 0) continue;
    for (const kind of ['feed', 'water', 'clean']) {
      if (s.routines.some((r) => r.homeUid === home.uid && r.kind === kind)) continue;
      if ((s.practice[kind] ?? 0) >= bal.routineAfter) {
        act({ type: 'setRoutine', homeUid: home.uid, kind, language: GOOD });
        continue;
      }
      if (kind === 'feed') act({ type: 'feed', homeUid: home.uid, language: GOOD });
      else act({ type: 'care', homeUid: home.uid, kind, language: GOOD });
    }
    const sick = occupants(home.uid).some((a) => (a.stats.health ?? 100) < 70);
    if (sick) act({ type: 'care', homeUid: home.uid, kind: 'vet', language: GOOD });
  }
  const demand = homes().length * 3;
  if (demand > workCapacity(s, theme) + 2 && money() > 3000)
    act({ type: 'addAgent', agent: 'tierpfleger' });
  if ((s.resources.futter ?? 0) < 80 && money() > 500)
    act({ type: 'buy', resource: 'futter', amount: 100 });
}

// ------------------------------------------------------------------ play
extendPath();
const firstSeen = new Map();
const seen = () => [
  ...s.unlocked.agents.map((x) => `animal ${x}`),
  ...s.unlocked.structures.map((x) => `building ${x}`),
  ...s.researched.map((x) => `research ${x}`),
];
for (const k of seen()) firstSeen.set(k, 0);
const rows = [];
for (let day = 1; day <= DAYS; day++) {
  mastery = Math.min(0.9, mastery + PER_DAY);
  if (LEARN !== 'none') {
    act({ type: 'academyReward', accuracy: 0.85, answers: 10 });
    for (const r of theme.pack.research) act({ type: 'research', id: r.id });
  }
  care();
  addAnimals();
  buildForVisitors();
  upgradeSomething();
  act({ type: 'startDay' });
  for (let hour = 0; hour < bal.dayTicks; hour++) {
    for (const q of s.questions) act({ type: 'answerQuestion', uid: q.uid, language: GOOD });
    const r = applyAction(s, { type: 'advance', ticks: 1 }, ctx);
    if (r.ok) s = r.state;
    for (const e of s.events.filter((x) => x.status === 'open')) {
      const inst = theme.instantiateEvent(e.templateId, e.bindings);
      const fit = inst.reactions.find((x) => x.appropriate) ?? inst.reactions[0];
      if (fit && rng.next() < 0.9) act({ type: 'react', eventUid: e.uid, reactionId: fit.id });
    }
  }
  for (const k of seen()) if (!firstSeen.has(k)) firstSeen.set(k, day);
  const last = s.history.at(-1);
  rows.push({
    day,
    money: Math.round(money()),
    income: Math.round(last?.income ?? 0),
    expenses: Math.round(last?.expenses ?? 0),
    visitors: last?.visitors ?? 0,
    stars: s.stars,
    species: new Set(s.agents.filter((a) => a.homeUid).map((a) => a.defId)).size,
    animals: s.agents.filter((a) => a.homeUid).length,
    buildings: s.structures.filter((x) => def(x.defId)?.category !== 'path').length,
    land: s.land?.length ?? 0,
    wissen: s.resources.wissen ?? 0,
    mastery: Math.round(mastery * 100) / 100,
  });
}

console.log(`# Balance run: ${DAYS} days, learning "${LEARN}", seed ${SEED}\n`);
const cols = Object.keys(rows[0]);
console.log(`| ${cols.join(' | ')} |\n| ${cols.map(() => '---').join(' | ')} |`);
for (const r of rows) {
  if (r.day <= 10 || r.day % 5 === 0) console.log(`| ${cols.map((c) => r[c]).join(' | ')} |`);
}
const all = [
  ...theme.pack.agents.filter((a) => a.housedIn.length > 0).map((a) => `animal ${a.id}`),
  ...theme.pack.structures.map((x) => `building ${x.id}`),
  ...theme.pack.research.map((x) => `research ${x.id}`),
];
const opened = all
  .filter((k) => firstSeen.has(k))
  .sort((a, b) => firstSeen.get(a) - firstSeen.get(b));
console.log(
  `\nOpen by day (0 = from the start): ${opened.map((k) => `${k} ${firstSeen.get(k)}`).join(', ')}`,
);
console.log(`Never opened: ${all.filter((k) => !firstSeen.has(k)).join(', ') || 'none'}`);
const builtIds = new Set(s.structures.map((x) => x.defId));
console.log(`Built kinds: ${[...builtIds].join(', ')}`);
console.log(`Actions: ${tried.ok} done, ${tried.failed} refused`);
if (args.debug) console.log(tried.why);
