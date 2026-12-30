// The Heron Marsh v1.0.0 — smoke tests for the pure sim.
import {
  VERSION, MARSHES, SEALED_MARSHES, SYSTEMS, MARSH_SYSTEMS, MARSH_PARS,
  CADENCE, parseMarsh, createState, step, denial, legalMoves, tileAt,
  tileCost, tileName, rankFor, solve, countdowns, key,
  currentDriftTargets, kingfisherTarget, catchQuota,
  mistIsThick, mistHiddenFish,
} from '../physics.js';

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

check('version 1.0.0', VERSION === '1.0.0', VERSION);
check('12 marshes shipped', MARSHES.length === 12);
check('no marshes sealed', SEALED_MARSHES.length === 0);
check('depth systems awake at M4',
  SYSTEMS.current === true && SYSTEMS.kingfisher === true && SYSTEMS.mist === true);
check('systems bind VII current / VIII kingfisher / IX mist / X-XII combined',
  JSON.stringify(MARSH_SYSTEMS) === JSON.stringify({
    7: ['current'], 8: ['kingfisher'], 9: ['mist'],
    10: ['current', 'kingfisher'], 11: ['kingfisher', 'mist'],
    12: ['current', 'kingfisher', 'mist'] }));
check('cadences current 4 / kingfisher 5 / mist 6',
  CADENCE.current === 4 && CADENCE.kingfisher === 5 && CADENCE.mist === 6);
check('marshes I-VI bind no systems (signs only)',
  MARSHES.slice(0, 6).every((m) => parseMarsh(m).systems.length === 0 &&
    createState(parseMarsh(m)).systems.size === 0));
check('marshes VII-XII bind their systems',
  MARSHES.slice(6).every((m) =>
    JSON.stringify(parseMarsh(m).systems) === JSON.stringify(MARSH_SYSTEMS[m.id]) &&
    createState(parseMarsh(m)).systems.size === MARSH_SYSTEMS[m.id].length));
check('marsh IV carries the current sign, inert',
  MARSHES[3].seed.system === 'current' &&
  JSON.stringify(MARSHES[3].seed.rows) === '[1]' &&
  MARSHES[3].seed.dir.dx === 1 && /still water/.test(MARSHES[3].seed.label));
check('marsh V carries the kingfisher sign, inert',
  MARSHES[4].seed.system === 'kingfisher' &&
  MARSHES[4].seed.perch.x === 8 && /only watching/.test(MARSHES[4].seed.label));
check('marsh VI carries the mist sign, inert',
  MARSHES[5].seed.system === 'mist' &&
  JSON.stringify(MARSHES[5].seed.rows) === '[0,1]' &&
  /still thin/.test(MARSHES[5].seed.label));
check('marshes I-III carry no sign', MARSHES.slice(0, 3).every((m) => !m.seed && !m.seeds));
check('marshes IV-XII carry signs on every page',
  MARSHES.slice(3).every((m) => parseMarsh(m).seeds.length >= 1));
check('VII current / VIII kingfisher / IX mist signs surveyed',
  parseMarsh(MARSHES[6]).seeds[0].system === 'current' &&
  JSON.stringify(parseMarsh(MARSHES[6]).seeds[0].rows) === '[2]' &&
  parseMarsh(MARSHES[7]).seeds[0].system === 'kingfisher' &&
  parseMarsh(MARSHES[7]).seeds[0].perch.x === 8 &&
  parseMarsh(MARSHES[8]).seeds[0].system === 'mist');
check('X current+kingfisher / XI kingfisher+mist / XII all three signs',
  parseMarsh(MARSHES[9]).seeds.map((s) => s.system).join('+') === 'current+kingfisher' &&
  parseMarsh(MARSHES[10]).seeds.map((s) => s.system).join('+') === 'kingfisher+mist' &&
  parseMarsh(MARSHES[11]).seeds.map((s) => s.system).join('+') === 'current+kingfisher+mist');
check('sign labels IV-VI state they are inert today',
  MARSHES.slice(3, 6).every((m) => parseMarsh(m).seeds.every((s) =>
    /still|only watching/.test(s.label))));
check('binding labels VII-XII state cadence/quota, never inert',
  MARSHES.slice(6).every((m) => parseMarsh(m).seeds.every((s) =>
    !/still today|only watching/.test(s.label) &&
    /every \d(th|st) step/.test(s.label))));
check('binding pars VII-XII re-certified under awake systems',
  MARSH_PARS[7] === 18 && MARSH_PARS[8] === 19 && MARSH_PARS[9] === 19 &&
  MARSH_PARS[10] === 20 && MARSH_PARS[11] === 17 && MARSH_PARS[12] === 20);
check('sawtooth IV rest / V rise / VI spike pars',
  MARSH_PARS[4] === 12 && MARSH_PARS[5] === 16 && MARSH_PARS[6] === 20);

for (const def of MARSHES) {
  const g = parseMarsh(def);
  check(`marsh ${def.roman} rectangular`, def.map.every((r) => r.length === g.cols));
  check(`marsh ${def.roman} within 8x5`, g.cols <= 8 && g.rows <= 5, g.cols + 'x' + g.rows);
  check(`marsh ${def.roman} one heron start`,
    g.tiles.filter((t) => t.start).length === 1);
  check(`marsh ${def.roman} has fish`, g.fish0.length >= 2);
  const sol = solve(g);
  check(`marsh ${def.roman} solver-certified`, !!sol);
  check(`marsh ${def.roman} recorded par matches solver`,
    sol && sol.par === MARSH_PARS[def.id] && g.par === sol.par,
    sol && (sol.par + ' vs ' + MARSH_PARS[def.id]));
  if (sol) {
    check(`marsh ${def.roman} par inside budget, rank A/B reachable`,
      sol.par + 3 <= g.budget, 'par ' + sol.par + ' budget ' + g.budget);
    const st = createState(g);
    let allOk = true;
    for (const p of sol.path.slice(1)) allOk = step(st, p.x, p.y, sol.par).ok && allOk;
    check(`marsh ${def.roman} solver line wins at par rank S`,
      allOk && st.status === 'won' && st.spent === sol.par && st.rank === 'S',
      st.status + ' spent ' + st.spent + ' par ' + sol.par);
  }
}

// Core verb: flee, reeds, mud, catch, denials.
{
  // Marsh I: step east, fish at (2,0) flees east to (3,0).
  const g = parseMarsh(MARSHES[0]);
  const st = createState(g);
  check('heron starts on H', st.heron.x === g.start.x && st.heron.y === g.start.y);
  check('legal moves lit at start', legalMoves(st).length >= 2);
  const ev = step(st, 1, 0, g.par);
  check('open water ripples, adjacent fish flees directly away',
    ev.ok && ev.ripple && ev.fled.length === 1 &&
    ev.fled[0].from.x === 2 && ev.fled[0].to.x === 3 && ev.fled[0].to.y === 0);
  check('non-adjacent denied by name', /one tile at a time/.test(denial(st, 4, 2) || ''));
  check('off-marsh denied', /Beyond the marsh/.test(denial(st, -1, 0) || ''));
  check('denial is free', st.moves === 1 && st.spent === 1);
  const rock = g.tiles.find((t) => t.rock);
  const st2 = createState(g);
  st2.heron = { x: rock.x - 1, y: rock.y };
  check('rock denied by name', /Rock/.test(denial(st2, rock.x, rock.y) || ''));
}
{
  // Marsh II: reed ambush — stepping into reeds makes no ripple,
  // so the fish beside the reed bed holds still, then is caught.
  const g = parseMarsh(MARSHES[1]);
  const st = createState(g);
  step(st, 0, 1, g.par); step(st, 1, 1, g.par); step(st, 2, 1, g.par);
  const intoReeds = step(st, 3, 1, g.par); // reeds beside fish (3,0)
  check('stepping into reeds makes no ripple',
    intoReeds.ok && intoReeds.reeds && !intoReeds.ripple && intoReeds.fled.length === 0);
  check('fish held still beside the reeds',
    st.fish.some((f) => f.x === 3 && f.y === 0));
  const caught = step(st, 3, 0, g.par);
  check('ambush catch from reed cover', caught.ok && caught.caught && st.caught === 1);
  const log = g.tiles.find((t) => t.log);
  const st2 = createState(g);
  st2.heron = { x: log.x - 1, y: log.y };
  check('log denied by name', /fallen log/.test(denial(st2, log.x, log.y) || ''));
}
{
  // Fish that cannot flee stays: cornered against the marsh edge.
  const g = parseMarsh(MARSHES[0]);
  const st = createState(g);
  st.heron = { x: 3, y: 0 };
  st.fish = [{ x: 4, y: 0 }, { x: 4, y: 2 }];
  const ev = step(st, 3, 1, g.par); // ripple; fish (4,0) not adjacent, (4,2) not adjacent
  check('distant fish do not flee', ev.ok && ev.fled.length === 0);
  const st2 = createState(g);
  st2.heron = { x: 3, y: 0 };
  st2.fish = [{ x: 4, y: 0 }];
  st2.caught = 1;
  const ev2 = step(st2, 4, 0, g.par);
  check('stepping onto a fish catches it and wins',
    ev2.ok && ev2.caught && st2.status === 'won');
}
{
  // Mud costs 2 and ripples; budget denial names the mud.
  const g = parseMarsh(MARSHES[2]);
  const st = createState(g);
  step(st, 1, 0, g.par); step(st, 2, 0, g.par);
  const before = st.spent;
  const ev = step(st, 3, 0, g.par); // mud
  check('mud costs 2 steps and ripples',
    ev.ok && ev.mud && ev.cost === 2 && ev.ripple && st.spent === before + 2);
  const st2 = createState(g);
  st2.heron = { x: 2, y: 0 };
  st2.spent = g.budget - 1;
  check('mud denied by name when dawn runs short',
    /Mud costs two/.test(denial(st2, 3, 0) || ''));
  check('tile costs: mud 2, water/reeds 1, rock/log blocked',
    tileCost({ mud: true }) === 2 && tileCost({}) === 1 &&
    tileCost({ reeds: true }) === 1 && tileCost({ rock: true }) === Infinity &&
    tileCost({ log: true }) === Infinity);
  check('tile names for hover readout',
    /reed cover/.test(tileName({ reeds: true })) &&
    /mud bank/.test(tileName({ mud: true })) &&
    /open water/.test(tileName({})));
}
{
  // Fish never flee onto mud/rock/log or into another fish.
  const g = parseMarsh(MARSHES[2]);
  const st = createState(g);
  st.heron = { x: 5, y: 0 };
  st.fish = [{ x: 6, y: 0 }, { x: 6, y: 2 }, { x: 0, y: 4 }];
  const ev = step(st, 5, 1, g.par); // mud, ripple; no fish adjacent
  check('mud ripple with no adjacent fish flees none', ev.ok && ev.fled.length === 0);
  const st2 = createState(g);
  st2.heron = { x: 6, y: 1 };
  st2.fish = [{ x: 6, y: 0 }, { x: 6, y: 2 }, { x: 0, y: 4 }];
  const ev2 = step(st2, 7, 1, g.par); // ripple; fish (6,0) diagonal, (6,2) diagonal
  check('only orthogonal neighbours flee', ev2.ok && ev2.fled.length === 0);
}
{
  // Dawn spent: budget exhausted with fish remaining fails.
  const g = parseMarsh(MARSHES[0]);
  const st = createState(g, { budget: 2 });
  step(st, 1, 0, g.par);
  const ev = step(st, 0, 0, g.par);
  check('spending the whole dawn unfed fails',
    ev.ok && st.status === 'spent' && ev.failed === 'spent');
  check('settled marsh refuses further steps by name',
    /dawn is settled/.test(denial(st, 1, 0) || ''));
}
check('rank S at par', rankFor(6, 6) === 'S');
check('rank A at par+2', rankFor(8, 6) === 'A');
check('rank B beyond', rankFor(9, 6) === 'B');

// Depth-system helpers, bound in step() since M4.
{
  const g = parseMarsh(MARSHES[1]);
  const fish = [{ x: 3, y: 0 }, { x: 6, y: 2 }];
  const drift = currentDriftTargets(g, fish, { x: 0, y: 2 }, [0], { dx: 1, dy: 0 });
  check('current drifts fish in marked rows downstream',
    drift.length === 1 && drift[0].from.x === 3 && drift[0].to.x === 4);
  check('current helper does not mutate fish', fish[0].x === 3);
  const blocked = currentDriftTargets(g, [{ x: 7, y: 0 }], { x: 0, y: 2 }, [0], { dx: 1, dy: 0 });
  check('current cannot drift a fish out of the marsh', blocked.length === 0);
  check('kingfisher takes fish nearest its perch',
    JSON.stringify(kingfisherTarget(fish, { x: 7, y: 0 })) === JSON.stringify({ x: 6, y: 2 }) ||
    JSON.stringify(kingfisherTarget(fish, { x: 7, y: 0 })) === JSON.stringify({ x: 3, y: 0 }));
  check('kingfisher tie breaks in reading order',
    JSON.stringify(kingfisherTarget([{ x: 2, y: 2 }, { x: 0, y: 0 }], { x: 1, y: 1 })) ===
    JSON.stringify({ x: 0, y: 0 }));
  check('kingfisher with no fish takes nothing', kingfisherTarget([], { x: 0, y: 0 }) === null);
  check('catch quota is half rounded up',
    catchQuota(2) === 1 && catchQuota(3) === 2 && catchQuota(4) === 2);
  check('mist thickens on 6th step for three steps',
    mistIsThick(6) && mistIsThick(7) && mistIsThick(8) && !mistIsThick(9) && !mistIsThick(0));
  const hidden = mistHiddenFish(fish, { x: 0, y: 2 });
  check('mist hides fish beyond 2 tiles', hidden.length === 2);
  check('mist shows fish within 2 tiles',
    mistHiddenFish(fish, { x: 3, y: 1 }).length === 1);
  check('countdowns empty on sign-only marshes',
    Object.keys(countdowns(createState(g))).length === 0);
  check('mist starts thin, first thickening at step 6',
    !mistIsThick(1) && !mistIsThick(2) && !mistIsThick(5) &&
    mistIsThick(12) && mistIsThick(14) && !mistIsThick(15));
  void key; void tileAt;
}

// Binding systems in step(): cadences, resolution order, quota.
{
  // Current: VII, 4th step drifts row-2 fish east.
  const g = parseMarsh(MARSHES[6]);
  const st = createState(g);
  check('VII countdown starts at 4', countdowns(st).current === 4);
  st.moves = 3;
  st.fish = [{ x: 3, y: 2, id: 0 }, { x: 0, y: 4, id: 1 }];
  const ev = step(st, 0, 3, g.par);
  check('current drifts row fish east on 4th step',
    ev.ok && ev.drifted.length === 1 && ev.drifted[0].from.x === 3 &&
    ev.drifted[0].to.x === 4 && st.fish[0].x === 4, JSON.stringify(ev.drifted));
  check('countdown resets after drift', countdowns(st).current === 4);
}
{
  // Kingfisher: VIII, 5th step takes fish nearest perch (8,1).
  const g = parseMarsh(MARSHES[7]);
  const st = createState(g);
  st.moves = 4;
  st.fish = [{ x: 7, y: 1, id: 0 }, { x: 0, y: 0, id: 1 },
    { x: 0, y: 2, id: 2 }, { x: 2, y: 2, id: 3 }, { x: 6, y: 4, id: 4 }];
  st.caught = 2;
  const ev = step(st, 1, 4, g.par); // mud south, ripple, then dive
  check('kingfisher takes fish nearest perch on 5th step',
    ev.ok && ev.kingfisherTook && ev.kingfisherTook.x === 7 &&
    ev.kingfisherTook.y === 1 && st.lost === 1 && ev.lostCount === 1,
    JSON.stringify(ev.kingfisherTook));
  check('quota reported on kingfisher marsh', ev.quota === 4 && st.quota === 4);
}
{
  // Quota unreachable after a take: dawn spent at once, named.
  const g = parseMarsh(MARSHES[7]);
  const st = createState(g);
  st.moves = 4; st.caught = 0;
  st.fish = [{ x: 7, y: 1, id: 0 }, { x: 0, y: 0, id: 1 },
    { x: 0, y: 2, id: 2 }, { x: 2, y: 2, id: 3 }];
  const ev = step(st, 1, 4, g.par);
  check('quota unreachable fails at once, named quota',
    ev.ok && st.status === 'spent' && ev.failed === 'quota', ev.failed);
}
{
  // Kingfisher empties the marsh with quota met: won.
  const g = parseMarsh(MARSHES[7]);
  const st = createState(g);
  st.moves = 4; st.caught = 4; st.lost = 2;
  st.fish = [{ x: 7, y: 1, id: 0 }];
  const ev = step(st, 1, 4, g.par);
  check('kingfisher emptying marsh at quota wins',
    ev.ok && ev.kingfisherTook && st.status === 'won' && ev.won === true);
}
{
  // No system fires on the step that catches the last fish,
  // even on a shared cadence step (move 20 on XII).
  const g = parseMarsh(MARSHES[11]);
  const st = createState(g);
  st.moves = 19; st.caught = 6; st.lost = 3;
  st.heron = { x: 6, y: 2 };
  st.fish = [{ x: 7, y: 2, id: 0 }];
  const ev = step(st, 7, 2, g.par);
  check('last catch fires no system and wins',
    ev.ok && ev.caught && ev.drifted.length === 0 && !ev.kingfisherTook &&
    st.status === 'won');
}
{
  // Resolution order: current drifts before the kingfisher
  // chooses, on the shared move-20 cadence (X).
  const g = parseMarsh(MARSHES[9]);
  const st = createState(g);
  st.moves = 19; st.caught = 5;
  st.fish = [{ x: 5, y: 2, id: 0 }, { x: 7, y: 0, id: 1 },
    { x: 0, y: 4, id: 2 }, { x: 0, y: 2, id: 3 }];
  const ev = step(st, 1, 0, g.par);
  check('current drifts before kingfisher chooses (move 20)',
    ev.ok && ev.drifted.some((d) => d.from.x === 5 && d.to.x === 6) &&
    ev.kingfisherTook && ev.kingfisherTook.x === 6 && ev.kingfisherTook.y === 2,
    JSON.stringify({ drifted: ev.drifted, took: ev.kingfisherTook }));
}
{
  // Mist: IX thickens on 6th step, hides far fish, lifts at 9.
  const g = parseMarsh(MARSHES[8]);
  const st = createState(g);
  check('IX mist countdown starts at 6', countdowns(st).mist === 6);
  st.moves = 5;
  const ev = step(st, 6, 0, g.par);
  check('mist thick on 6th step, far fish hidden',
    ev.ok && ev.mistThick && ev.mistHidden.length >= 3,
    JSON.stringify(ev.mistHidden));
  const st2 = createState(g);
  st2.moves = 8; st2.heron = { x: 6, y: 0 };
  const ev2 = step(st2, 7, 0, g.par);
  check('mist lifts on 9th step', ev2.ok && !ev2.mistThick && ev2.mistHidden.length === 0);
}

console.log(`smoke: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
