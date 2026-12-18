// Headless validator: drives the shipped logic.js exactly as the
// browser does and proves the claims the README makes.
//   node tools/validate.mjs [deals]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const L = require('../game/src/logic.js');

const N = parseInt(process.argv[2] || '1000', 10);
let failures = 0;
const check = (name, ok) => {
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name);
  if (!ok) failures++;
};

// Layout sanity
check('28 tableau positions', L.POS.length === 28);
check('every upper card covered by exactly 2, base uncovered',
  L.COVERED_BY.every((c, i) => c.length === (L.POS[i].row === 3 ? 0 : 2)));
check('10 base cards exposed at deal time',
  L.exposedList(0).length === 10 &&
  L.exposedList(0).every((i) => L.POS[i].row === 3));

// Rank adjacency incl. K-A wrap (card id: rank = id % 13, 0=A, 12=K)
check('adjacent: A-2, Q-K, K-A wrap; not A-3, not 7-7',
  L.adjacent(0, 1) && L.adjacent(11, 12) && L.adjacent(12, 0) &&
  !L.adjacent(0, 2) && !L.adjacent(6, 6));

// Replay a solver solution through the rules and confirm it clears.
function replay(deal) {
  let mask = 0, si = 1, waste = deal.stock[0];
  for (const mv of deal.solution) {
    if (mv === -1) {
      if (si >= deal.stock.length) return false;
      waste = deal.stock[si++];
    } else {
      if (mask & (1 << mv)) return false;
      if (!L.exposedList(mask).includes(mv)) return false;
      if (!L.adjacent(deal.tableau[mv], waste)) return false;
      mask |= (1 << mv);
      waste = deal.tableau[mv];
    }
  }
  return mask === (1 << 28) - 1;
}

const t0 = Date.now();
let attempts = 0, maxAttempts = 0, draws = 0, maxNodes = 0, bad = 0;
for (let s = 0; s < N; s++) {
  const seed = 100000 + s * 104729;
  const deal = L.deal(seed);
  if (!deal) { bad++; continue; }
  const all = [...deal.tableau, ...deal.stock];
  if (deal.tableau.length !== 28 || deal.stock.length !== 24 ||
      new Set(all).size !== 52 || !replay(deal)) bad++;
  attempts += deal.attempts;
  maxAttempts = Math.max(maxAttempts, deal.attempts);
  draws += deal.solution.filter((m) => m === -1).length;
  maxNodes = Math.max(maxNodes, deal.solverNodes);
}
const ms = Date.now() - t0;
check(`${N} seeded deals: full 52-card deck, solver solution replays to a clear`,
  bad === 0);
console.log(`  avg shuffles/deal ${(attempts / N).toFixed(2)} (max ${maxAttempts}), ` +
  `avg stock draws in solution ${(draws / N).toFixed(1)}/23, ` +
  `max solver nodes ${maxNodes}, ${(ms / N).toFixed(1)} ms/deal`);

// Same seed, same deal (shareable challenge links).
const a = L.deal(424242), b = L.deal(424242);
check('deterministic: same seed deals identical cards',
  JSON.stringify(a.tableau) === JSON.stringify(b.tableau) &&
  JSON.stringify(a.stock) === JSON.stringify(b.stock));

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
