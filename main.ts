// TRIPLE PEAKS 三峰紙牌 — the hand-in program (Node 22+, standard
// library only). It copies this repository's game/ and screenshots/
// into the output directory and writes dossier.json with the kit's
// vendored make.fun library, exactly as the grader rebuilds it.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for
// /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The game itself is plain static files under game/ (index.html plus
// two classic scripts, no library, no network request): a TriPeaks
// solitaire where every deal is proven winnable by the DFS solver in
// game/src/logic.js before it is dealt. Screenshots are real browser
// renders of that code (first by name is the cover).

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Fail loudly and early if the entry is incomplete, instead of
// handing the grader a dossier with nothing playable in it.
for (const required of ['game/index.html', 'game/src/logic.js', 'game/src/main.js']) {
  if (!existsSync(join(here, required))) {
    console.error(`main.ts: missing ${required} — entry is incomplete, nothing written`);
    process.exit(1);
  }
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps: only text_max_bytes shapes the bytes; the
// rest refuse an entry the scorer would refuse (more than 4
// screenshots or one over 256 KiB; game/ over 993 entries or 48 MiB,
// or a path over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const shots = readdirSync(join(out, 'screenshots'))
    .filter((name) => !name.startsWith('.'))
    .sort()
    .map((name) => `${name} (${statSync(join(out, 'screenshots', name)).size}B)`);
  console.log(
    `TRIPLE PEAKS: dossier.json ${Buffer.byteLength(dossier)} bytes; ` +
    `screenshots: ${shots.join(', ') || 'none'}`,
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
