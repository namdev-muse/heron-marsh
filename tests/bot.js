// The Heron Marsh v0.1.0 — bot certification.
// Standard: solver line wins at par rank S; random legal-stepping
// bot wins ≤5% from marsh II on (teaching marsh I may pass
// often); greedy nearest-fish bot fails II onward; no-input
// fails everywhere.
import {
  MARSHES, parseMarsh, createState, step, legalMoves, solve,
} from '../physics.js';

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

for (const def of MARSHES) {
  const g = parseMarsh(def);
  const sol = solve(g);
  check(`marsh ${def.roman} solver exists`, !!sol);
  if (!sol) continue;

  const st = createState(g);
  for (const p of sol.path.slice(1)) step(st, p.x, p.y, sol.par);
  check(`marsh ${def.roman} solver wins at par ${sol.par} rank S`,
    st.status === 'won' && st.spent === sol.par && st.rank === 'S');

  const idle = createState(g);
  check(`marsh ${def.roman} no-input fails`,
    idle.status === 'hunting' && idle.caught === 0);

  let wins = 0;
  const rand = rng(20261230 + def.id);
  for (let i = 0; i < 300; i++) {
    const s = createState(g);
    while (s.status === 'hunting') {
      const moves = legalMoves(s);
      if (!moves.length) break;
      const m = moves[(rand() * moves.length) | 0];
      step(s, m.x, m.y, sol.par);
    }
    if (s.status === 'won') wins++;
  }
  console.log(`  marsh ${def.roman}: random wins ${wins}/300, par ${sol.par}, budget ${g.budget}`);
  if (def.id >= 2) check(`marsh ${def.roman} random ≤5%`, wins <= 15, wins + '/300');

  const greedy = createState(g);
  while (greedy.status === 'hunting') {
    const moves = legalMoves(greedy);
    if (!moves.length) break;
    moves.sort((a, b) =>
      Math.min(...greedy.fish.map((f) => Math.abs(f.x - a.x) + Math.abs(f.y - a.y))) -
      Math.min(...greedy.fish.map((f) => Math.abs(f.x - b.x) + Math.abs(f.y - b.y))));
    step(greedy, moves[0].x, moves[0].y, sol.par);
  }
  console.log(`  marsh ${def.roman}: greedy ${greedy.status} spent ${greedy.spent}/${g.budget}, caught ${greedy.caught}/${g.fish0.length}`);
  if (def.id >= 2) check(`marsh ${def.roman} greedy nearest-fish fails`,
    greedy.status !== 'won', greedy.status);
}

console.log(`bot: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
