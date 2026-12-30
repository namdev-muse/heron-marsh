// The Heron Marsh v0.5.0 — tail check: shipped files,
// version strings, identity hygiene.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

for (const f of ['index.html', 'style.css', 'game.js', 'physics.js', 'README.md',
  'docs/DEVLOG.md', 'favicon.svg', 'LICENSE', 'package.json']) {
  check(`ships ${f}`, fs.existsSync(path.join(ROOT, f)));
}
const pkg = JSON.parse(read('package.json'));
check('package version 0.5.0', pkg.version === '0.5.0', pkg.version);
check('package name heron-marsh', pkg.name === 'heron-marsh');
const index = read('index.html');
check('style cache-bust 0.5.0', index.includes('style.css?v=0.5.0'));
check('game cache-bust 0.5.0', index.includes('game.js?v=0.5.0'));
check('title present', index.includes('The Heron Marsh'));
check('unpkg three 0.160.0 import map',
  index.includes('https://unpkg.com/three@0.160.0/build/three.module.js'));
check('settings wired in markup',
  index.includes('set-shake') && index.includes('set-flash') &&
  index.includes('set-volume'));
check('logbook HUD shipped', index.includes('id="logbook"') && index.includes('id="marsh-list"'));
const game = read('game.js');
check('game.js header version 0.5.0', game.includes('Heron Marsh v0.5.0'));
check('physics import cache-bust 0.5.0', game.includes('physics.js?v=0.5.0'));
check('test hook window.__heron', game.includes('window.__heron'));
check('DPR capped at 1.75', game.includes('Math.min(window.devicePixelRatio || 1, 1.75)'));
check('deep links supported', game.includes("params.get('level')") &&
  game.includes("params.get('unlock')"));
check('ACES tone mapping', game.includes('ACESFilmicToneMapping'));
check('no neon identity', !/neon/i.test(game) && !/neon/i.test(index));
check('authored heron + fish shipped',
  game.includes('makeHeron') && game.includes('makeFish') && game.includes('reedCluster'));
const physics = read('physics.js');
check('physics header version 0.5.0', physics.includes('Heron Marsh v0.5.0'));
check('physics VERSION 0.5.0', physics.includes("VERSION = '0.5.0'"));
check('sim has no DOM', !physics.includes('document.') && !physics.includes('window.'));
check('sim has no Math.random', !physics.includes('Math.random'));
check('depth systems seeded in sim',
  physics.includes('currentDriftTargets') && physics.includes('kingfisherTarget') &&
  physics.includes('mistHiddenFish') && physics.includes('catchQuota'));
check('systems awake at M4',
  physics.includes('current: true, kingfisher: true, mist: true'));
check('binding systems wired in game.js',
  game.includes('countdowns') && game.includes('mistHiddenFish') &&
  game.includes('kingfisherTook') && game.includes('drifted'));
const readme = read('README.md');
check('README play link', readme.includes('https://namdev-muse.github.io/heron-marsh/'));
check('README lists marshes',
  /First Light/.test(readme) && /The Reed Ambush/.test(readme) &&
  /Mud and Measure/.test(readme) && /The Lily Causeway/.test(readme) &&
  /The Long Shallows/.test(readme) && /Where the Heronry Wakes/.test(readme) &&
  /The Slow Current/.test(readme) && /The Kingfisher/.test(readme) &&
  /Mist Over Water/.test(readme) && /Current and Wing/.test(readme) &&
  /The Veiled Reach/.test(readme) && /The Whole Marsh/.test(readme));
check('depth-system signs shipped in game.js',
  game.includes('makeKingfisher') && game.includes('buildSeedSign') &&
  game.includes('seed-chip'));
check('README controls', /Shift\+R/.test(readme) && /arrow keys/.test(readme));

console.log(`tail-check: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
