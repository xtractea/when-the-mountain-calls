// When the Mountain Calls — hand-in program (Node 22+, standard library only).
// The roguelike is the static site under game/ (open game/index.html in a
// desktop browser; no network, no build step). The grader runs this file: it
// mirrors game/ and screenshots/ into the output directory and writes the
// entry summary, dossier.json, with the vendored make.fun library.
//
// Local trial run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Preflight so a broken entry fails here, not in the grader: the game files
// must exist and screenshots/ must hold the 3–4 renders the rules require.
for (const rel of ['game/index.html', 'game/src/game.js', 'game/src/world.js']) {
  const path = join(here, rel);
  if (!existsSync(path) || statSync(path).size < 500) {
    console.error(`missing or truncated ${rel} — the entry is incomplete`);
    process.exit(1);
  }
}
const shots = existsSync(join(here, 'screenshots'))
  ? readdirSync(join(here, 'screenshots')).filter((n) => /\.(png|jpe?g)$/i.test(n)).sort()
  : [];
if (shots.length < 3 || shots.length > 4) {
  console.error(`screenshots/ holds ${shots.length} images; the rules want 3 or 4`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`dossier.json written (${shots.length} screenshots, cover ${shots[0]})`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`dossier refused: ${err.message}`);
  process.exitCode = 1;
}
