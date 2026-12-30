// The Heron Marsh v0.5.0 — pure deterministic sim.
// No DOM, no randomness: the marsh, the heron's steps, the
// ripple-flee rule, mud costs, denials and ranks are all decided
// here so tests can certify every marsh with an exact solver.
//
// One verb: step the heron. Click a tile beside the heron (or use
// the arrow keys) to step one tile; catch a fish by stepping onto
// its tile. Win: catch every fish inside the dawn step budget.
// Stepping onto open water or mud sends a ripple out: each fish
// orthogonally beside the heron's new tile flees one tile
// directly away, if that tile is open water or reeds, unoccupied
// and inside the marsh. Stepping into REEDS makes no ripple —
// reed cover is how you ambush. Mud costs 2 steps of budget and
// still ripples. Rock and fallen logs block stepping. Par is the
// solver-optimal budget spent; rank S at par, A at par+2, B
// inside the budget. Only legal adjacent tiles are ever lit —
// the marsh never suggests a route.

export const VERSION = '0.5.0';

// Depth systems, unsealed at M4 (v0.5.0): the current wakes
// VII, the kingfisher VIII, the mist IX, combined X–XII.
// I–VI keep the signs inert so each system is taught at first
// contact before the combinations (X current+kingfisher, XI
// kingfisher+mist, XII all three).
export const SYSTEMS = Object.freeze({
  current: true, kingfisher: true, mist: true,
});
export const MARSH_SYSTEMS = Object.freeze({
  7: ['current'], 8: ['kingfisher'], 9: ['mist'],
  10: ['current', 'kingfisher'], 11: ['kingfisher', 'mist'],
  12: ['current', 'kingfisher', 'mist'],
});
// System cadences, in heron steps (moves, not budget spent).
export const CADENCE = Object.freeze({ current: 4, kingfisher: 5, mist: 6 });
// Solver-certified pars, recorded so the browser never has to
// solve at load; tests re-certify every entry.
export const MARSH_PARS = Object.freeze({
  1: 6, 2: 10, 3: 16, 4: 12, 5: 16, 6: 20,
  7: 18, 8: 19, 9: 19, 10: 20, 11: 17, 12: 20,
});

export const DIRS = Object.freeze([
  { dx: 0, dy: -1, name: 'north' },
  { dx: 1, dy: 0, name: 'east' },
  { dx: 0, dy: 1, name: 'south' },
  { dx: -1, dy: 0, name: 'west' },
]);

// Marsh maps: H heron start (shallows), F fish on open water,
// . open water, r reed cover (no ripple), m mud bank (cost 2,
// ripples), # rock, L fallen log (both block stepping).
export const MARSHES = [
  {
    id: 1, roman: 'I', name: 'First Light', sub: 'Mist on still water',
    budget: 10,
    hint: 'Click a lit tile beside the heron — or use the arrow keys — to step. Step onto a fish to catch it; mind how they slip away.',
    map: [
      'H.F..',
      '.#...',
      '....F',
    ],
  },
  {
    id: 2, roman: 'II', name: 'The Reed Ambush', sub: 'Ripples give you away',
    budget: 13,
    hint: 'Open water ripples: fish beside you flee straight away. Step through the reeds instead — reed cover makes no ripple, so the fish hold still.',
    map: [
      '...F....',
      '.rrr.rr.',
      'H.....F.',
      '.r...r#L',
    ],
  },
  {
    id: 3, roman: 'III', name: 'Mud and Measure', sub: 'Three fish, one dawn',
    budget: 19,
    hint: 'Mud banks cost two steps and still ripple. Plan the whole wade before you spend the dawn: order, reeds and mud all pull on the same budget.',
    map: [
      'H..mm.F.',
      '.##.mm..',
      '..r..#F.',
      '.r.##...',
      'F...mm..',
    ],
  },
  {
    // Sawtooth rest after III, and the current's first sign:
    // pale streaks mark the row the current will take in VII.
    // Inert here — the water is still and moves nothing.
    id: 4, roman: 'IV', name: 'The Lily Causeway', sub: 'Pale streaks on still water',
    budget: 16,
    hint: 'A reed causeway winds through the lilies — wade it quietly. The pale streaks on the second row are the current\'s sign: still water today, they move nothing until marsh VII.',
    seed: { system: 'current', rows: [1], dir: { dx: 1, dy: 0 },
      label: 'Current sign — still water, wakes VII' },
    map: [
      'H..rL.F.',
      '.r.r.r..',
      '..rF.r#.',
      'F...r.m.',
    ],
  },
  {
    // Sawtooth rise, and the kingfisher's first sign: it keeps
    // its perch east of the marsh and only watches — it takes
    // nothing until marsh VIII.
    id: 5, roman: 'V', name: 'The Long Shallows', sub: 'Watched from the east perch',
    budget: 20,
    hint: 'Four fish in the long shallows, and a kingfisher on its perch to the east. It only watches today — it takes nothing until marsh VIII. Mind the mud between the reed beds.',
    seed: { system: 'kingfisher', perch: { x: 8, y: 0 },
      label: 'Kingfisher sign — only watching, wakes VIII' },
    map: [
      'H.r...F.',
      '.r.m#r..',
      '..r.F...',
      '.r.#.rF.',
      'F...m...',
    ],
  },
  {
    // Sawtooth spike, and the mist's first sign: banks hang
    // over the north rows but stay thin — every fish is plain
    // to see until the mist wakes in marsh IX.
    id: 6, roman: 'VI', name: 'Where the Heronry Wakes', sub: 'Mist banks, still thin',
    budget: 23,
    hint: 'Five fish, and the whole marsh stirring. Mist banks hang over the north rows, but thin — every fish is plain to see today. The mist itself wakes in marsh IX.',
    seed: { system: 'mist', rows: [0, 1],
      label: 'Mist sign — banks still thin, wakes IX' },
    map: [
      'H.r.m.F.',
      '.r#..rF.',
      '..rF.m#.',
      '.r..r...',
      'F.m.r.F.',
    ],
  },
  {
    // The current wakes here (M4): every 4th step, fish in the
    // streaked middle row (row 2) drift one tile east.
    id: 7, roman: 'VII', name: 'The Slow Current', sub: 'The current wakes',
    budget: 21,
    hint: 'The current is awake: every fourth step, fish standing in the streaked middle row drift one tile east. The chip counts it down — time your ambush around the drift, and mind the mud.',
    seeds: [{ system: 'current', rows: [2], dir: { dx: 1, dy: 0 },
      label: 'Current — middle row drifts east every 4th step' }],
    map: [
      '..r.F...',
      '.r.m#rF.',
      'H.rF....',
      '.r.#.r..',
      'F...m.r.',
    ],
  },
  {
    // The kingfisher wakes here (M4): every 5th step it dives
    // from its east perch (x=8) and takes the fish nearest it.
    // Seven fish, quota four — the east shoal is its larder.
    id: 8, roman: 'VIII', name: 'The Kingfisher', sub: 'The kingfisher wakes',
    budget: 22,
    hint: 'The kingfisher is awake: every fifth step it dives and takes the fish nearest its east perch — taken fish are lost. Catch at least four of the seven yourself; the marsh settles when no fish remain.',
    seeds: [{ system: 'kingfisher', perch: { x: 8, y: 1 },
      label: 'Kingfisher — dives every 5th step, quota four' }],
    map: [
      'F.r...FF',
      '.r#..r.F',
      '..rF.m#F',
      '.r..r...',
      'H.m.r.F.',
    ],
  },
  {
    // The mist wakes here (M4): thick every 6th step for three
    // steps, hiding fish farther than 2 tiles (ripples only).
    id: 9, roman: 'IX', name: 'Mist Over Water', sub: 'Mist that hides',
    budget: 22,
    hint: 'The mist is awake: it thickens every sixth step and stays thick for three — fish farther than two tiles vanish to a ripple. Note where they were before it closes, or wade close to see them again.',
    seeds: [{ system: 'mist', rows: [0, 1],
      label: 'Mist — thickens every 6th step, hides far fish' }],
    map: [
      'F.r.m.FH',
      '.m#F.r..',
      '..r..m#.',
      '.rF.r..F',
      '..m..r..',
    ],
  },
  {
    // Combined systems (M4): current row 2 + kingfisher east.
    // Nine fish, quota five; the drift feeds the east shoal.
    id: 10, roman: 'X', name: 'Current and Wing', sub: 'Current and wing, awake',
    budget: 23,
    hint: 'Current and kingfisher together: the middle row drifts east every fourth step, and every fifth the kingfisher takes the fish nearest its perch. Catch at least five of the nine — do not let the drift feed it your quota.',
    seeds: [
      { system: 'current', rows: [2], dir: { dx: 1, dy: 0 },
        label: 'Current — middle row drifts east every 4th step' },
      { system: 'kingfisher', perch: { x: 8, y: 3 },
        label: 'Kingfisher — dives every 5th step, quota five' },
    ],
    map: [
      'H.Fr.#FF',
      '#r#m.#F.',
      'F.rF.F..',
      '.r.m.#..',
      'F..r.F#.',
    ],
  },
  {
    // Combined systems (M4): kingfisher east + mist north.
    // Eight fish, quota four, from the south-east shallows.
    id: 11, roman: 'XI', name: 'The Veiled Reach', sub: 'Wing and mist, awake',
    budget: 20,
    hint: 'Kingfisher and mist together: it dives every fifth step for the fish nearest its perch, and the mist thickens every sixth, hiding far fish. Catch at least four of the eight — remember the north fish before the mist closes.',
    seeds: [
      { system: 'kingfisher', perch: { x: 8, y: 2 },
        label: 'Kingfisher — dives every 5th step, quota four' },
      { system: 'mist', rows: [0, 1],
        label: 'Mist — thickens every 6th step, hides far fish' },
    ],
    map: [
      'F.r.m.F.',
      '.r#F.rF.',
      '..r#.m#F',
      '.rF.r...',
      '.Fm.r.FH',
    ],
  },
  {
    // Every system awake together (M4): current row 2,
    // kingfisher east, mist north. Ten fish, quota five.
    id: 12, roman: 'XII', name: 'The Whole Marsh', sub: 'Every system awake',
    budget: 23,
    hint: 'The whole marsh awake: current drifting the middle row east, the kingfisher diving every fifth step, mist hiding far fish every sixth. Catch at least five of the ten, and let none of the three set your route for you.',
    seeds: [
      { system: 'current', rows: [2], dir: { dx: 1, dy: 0 },
        label: 'Current — middle row drifts east every 4th step' },
      { system: 'kingfisher', perch: { x: 8, y: 0 },
        label: 'Kingfisher — dives every 5th step, quota five' },
      { system: 'mist', rows: [0, 1],
        label: 'Mist — thickens every 6th step, hides far fish' },
    ],
    map: [
      'F.Fm.#FF',
      '.r#m.#F.',
      'H.rF.F..',
      '.Fr.mrL.',
      'F.mr.F#.',
    ],
  },
];

// All twelve marshes are entered in the logbook; no pages
// remain sealed. The depth systems woke at M4 (VII–XII).
export const SEALED_MARSHES = Object.freeze([]);

export function parseMarsh(marsh) {
  const rows = marsh.map.length;
  const cols = marsh.map[0].length;
  const tiles = [];
  let start = null;
  const fish = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const ch = marsh.map[y][x];
      const tile = {
        x, y, ch,
        rock: ch === '#',
        log: ch === 'L',
        mud: ch === 'm',
        reeds: ch === 'r',
        start: ch === 'H',
        fishStart: ch === 'F',
      };
      tiles.push(tile);
      if (tile.start) start = { x, y };
      if (tile.fishStart) fish.push({ x, y });
    }
  }
  return {
    ...marsh, cols, rows, tiles, start, fish0: fish,
    seeds: marsh.seeds ?? (marsh.seed ? [marsh.seed] : []),
    systems: [...(MARSH_SYSTEMS[marsh.id] ?? [])],
    par: MARSH_PARS[marsh.id] ?? null,
  };
}

export const key = (x, y) => x + ',' + y;
export const tileAt = (g, x, y) =>
  (x < 0 || y < 0 || x >= g.cols || y >= g.rows) ? null : g.tiles[y * g.cols + x];

// Budget cost of stepping onto a tile: mud sucks at the legs.
export function tileCost(tile) {
  if (!tile || tile.rock || tile.log) return Infinity;
  return tile.mud ? 2 : 1;
}

// Player-facing tile name for the hover readout and denials.
export function tileName(tile, hasFish = false) {
  if (!tile) return 'beyond the marsh';
  if (tile.rock) return 'rock — no footing';
  if (tile.log) return 'fallen log — no footing';
  if (hasFish) return tile.reeds ? 'a fish in the reeds' : 'a fish, rippling';
  if (tile.reeds) return 'reed cover · no ripple';
  if (tile.mud) return 'mud bank · 2 steps, ripples';
  if (tile.start) return 'the shallows where you began';
  return 'open water · ripples';
}

// opts.budget overrides the dawn budget (ablation evidence at M4).
export function createState(marsh, opts = {}) {
  const g = marsh.tiles ? marsh : parseMarsh(marsh);
  return {
    marsh: g,
    systems: new Set(opts.systems ?? g.systems),
    heron: { ...g.start },
    fish: g.fish0.map((f, i) => ({ ...f, id: i })), // stable id per fish
    caught: 0,
    lost: 0, // taken by the kingfisher; never counts as caught
    totalFish: g.fish0.length,
    quota: catchQuota(g.fish0.length), // kingfisher marshes only
    spent: 0,
    budget: opts.budget ?? g.budget,
    moves: 0,
    status: 'hunting', // hunting | won | spent
    rank: null,
  };
}

export function cloneState(state) {
  return {
    ...state,
    heron: { ...state.heron },
    fish: state.fish.map((f) => ({ ...f })),
  };
}

// Steps until each binding system next fires (for the chips, M4).
export function countdowns(state) {
  const out = {};
  for (const name of state.systems)
    out[name] = CADENCE[name] - (state.moves % CADENCE[name]);
  return out;
}

// Why a step would be refused, named for the player — or null if
// the step is legal. Denials are always free.
export function denial(state, x, y) {
  const g = state.marsh;
  if (state.status !== 'hunting')
    return 'The dawn is settled — wade the marsh anew.';
  const tile = tileAt(g, x, y);
  if (!tile) return 'Beyond the marsh edge — the heron stays in the shallows.';
  if (Math.abs(x - state.heron.x) + Math.abs(y - state.heron.y) !== 1)
    return 'The heron steps one tile at a time, to the tile beside it.';
  if (tile.rock) return 'Rock. No footing for a heron there.';
  if (tile.log) return 'A fallen log, slick and rotten — no footing there.';
  const cost = tileCost(tile);
  const left = state.budget - state.spent;
  if (cost > left)
    return tile.mud
      ? 'Mud costs two steps of dawn — only ' + left + ' left.'
      : 'No dawn left to step with.';
  return null;
}

export function legalMoves(state) {
  const moves = [];
  for (const d of DIRS) {
    const x = state.heron.x + d.dx, y = state.heron.y + d.dy;
    if (!denial(state, x, y)) {
      const tile = tileAt(state.marsh, x, y);
      moves.push({ x, y, dir: d.name, cost: tileCost(tile), tile });
    }
  }
  return moves;
}

export function rankFor(spent, par) {
  if (spent <= par) return 'S';
  if (spent <= par + 2) return 'A';
  return 'B';
}

// Step the heron to (x, y). Returns an event describing what
// happened; on denial the state is untouched and the event names
// the refusal. Mutates state on success. Resolution order after
// each step: catch -> ripple-flee -> current -> kingfisher ->
// mist state -> win/fail check. No system fires on the step that
// catches the last fish. Cadences count heron steps (moves), not
// budget spent: current every 4th step, kingfisher every 5th,
// mist thick while moves % 6 in {0,1,2}. A catch resolves first,
// then — unless the heron stepped into reeds — the ripple sends
// each orthogonally adjacent fish fleeing one tile directly
// away, processed in reading order (north row first, west to
// east); a fish whose escape tile is mud, rock, log, occupied,
// the heron's tile or outside the marsh stays put.
export function seedFor(g, system) {
  return (g.seeds ?? []).find((seed) => seed.system === system) ?? null;
}

export function step(state, x, y, par = Infinity) {
  const why = denial(state, x, y);
  if (why) return { ok: false, denial: why };
  const g = state.marsh;
  const tile = tileAt(g, x, y);
  const cost = tileCost(tile);
  state.spent += cost;
  state.moves += 1;
  state.heron = { x, y };
  const event = {
    ok: true, x, y, cost,
    mud: tile.mud, reeds: tile.reeds, ripple: !tile.reeds,
    caught: false, fled: [], drifted: [],
    kingfisherTook: null, mistThick: false, mistHidden: [],
  };
  const fi = state.fish.findIndex((f) => f.x === x && f.y === y);
  if (fi >= 0) {
    event.caughtId = state.fish[fi].id ?? null;
    state.fish.splice(fi, 1);
    state.caught += 1;
    event.caught = true;
  }
  const lastFishCaught = event.caught && state.fish.length === 0;
  if (!lastFishCaught) {
    if (event.ripple) {
      const order = [...state.fish].sort((a, b) => a.y - b.y || a.x - b.x);
      for (const f of order) {
        if (Math.abs(f.x - x) + Math.abs(f.y - y) !== 1) continue;
        const dx = f.x + (f.x - x), dy = f.y + (f.y - y);
        const dest = tileAt(g, dx, dy);
        if (!dest || dest.rock || dest.log || dest.mud) continue;
        if (dx === x && dy === y) continue;
        if (state.fish.some((o) => o !== f && o.x === dx && o.y === dy)) continue;
        event.fled.push({ from: { x: f.x, y: f.y }, to: { x: dx, y: dy } });
        f.x = dx; f.y = dy;
      }
    }
    // Current: every 4th step, fish in a marked row drift east.
    if (state.systems.has('current') && state.moves % CADENCE.current === 0) {
      const seed = seedFor(g, 'current');
      if (seed) {
        event.drifted = currentDriftTargets(g, state.fish, state.heron, seed.rows, seed.dir);
        for (const d of event.drifted) {
          const f = state.fish.find((o) => o.x === d.from.x && o.y === d.from.y);
          if (f) { f.x = d.to.x; f.y = d.to.y; }
        }
      }
    }
    // Kingfisher: every 5th step it takes the fish nearest its
    // perch. A taken fish is lost, never caught.
    if (state.systems.has('kingfisher') && state.moves % CADENCE.kingfisher === 0
        && state.fish.length > 0) {
      const seed = seedFor(g, 'kingfisher');
      const target = seed ? kingfisherTarget(state.fish, seed.perch) : null;
      if (target) {
        const ti = state.fish.findIndex((f) => f.x === target.x && f.y === target.y);
        if (ti >= 0) {
          event.kingfisherTook = { ...target, id: state.fish[ti].id ?? null };
          state.fish.splice(ti, 1);
          state.lost += 1;
        }
      }
    }
    // Mist state: information only, the sim is unchanged.
    if (state.systems.has('mist')) {
      event.mistThick = mistIsThick(state.moves);
      if (event.mistThick) event.mistHidden = mistHiddenFish(state.fish, state.heron);
    }
  }
  // Win/fail: no fish remain and (on kingfisher marshes) the
  // quota is met. If the kingfisher makes the quota unreachable
  // the dawn is spent at once, named — no wading a lost marsh.
  const quotaApplies = state.systems.has('kingfisher');
  if (state.fish.length === 0 && (!quotaApplies || state.caught >= state.quota)) {
    state.status = 'won';
    state.rank = rankFor(state.spent, par);
    event.won = true;
  } else if (quotaApplies && state.caught + state.fish.length < state.quota) {
    state.status = 'spent';
    event.failed = 'quota';
  } else if (state.spent >= state.budget || legalMoves(state).length === 0) {
    state.status = 'spent';
    event.failed = 'spent';
  }
  event.spent = state.spent;
  event.moves = state.moves;
  event.caughtCount = state.caught;
  event.lostCount = state.lost;
  event.quota = quotaApplies ? state.quota : null;
  event.fishLeft = state.fish.length;
  return event;
}

// ---- Exact solver -------------------------------------------------
// Dijkstra over (heron position, sorted fish positions) simulated
// through step() itself so solver and game can never drift,
// minimising budget spent (mud costs 2), ties toward fewer moves.
// The state key adds moves modulo the binding sim cadences
// (current 4, kingfisher 5; mist is information-only) and the
// lost count. opts.budget / opts.systems give ablation solves.
export function solve(marsh, opts = {}) {
  const g = marsh.tiles ? marsh : parseMarsh(marsh);
  const start = createState(g, opts);
  const cadenceMod = [4, 5].filter((c) =>
    (c === 4 && start.systems.has('current')) ||
    (c === 5 && start.systems.has('kingfisher')));
  const lcm = cadenceMod.length === 2 ? 20 : (cadenceMod[0] ?? 1);
  const stateKey = (s) => [
    s.heron.x + ',' + s.heron.y,
    'm' + (s.moves % lcm),
    'lost' + s.lost,
    ...s.fish.map((f) => f.x + ',' + f.y).sort(),
  ].join('|');
  const best = new Map([[stateKey(start), 0]]);
  const heap = [{ state: start, parent: null, move: null }];
  const less = (a, b) => a.state.spent < b.state.spent ||
    (a.state.spent === b.state.spent && a.state.moves < b.state.moves);
  const heapPush = (node) => {
    heap.push(node);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!less(heap[i], heap[p])) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const heapPop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  let expansions = 0;
  while (heap.length) {
    const node = heapPop();
    const state = node.state;
    expansions++;
    if (state.status === 'won') {
      const moves = [];
      for (let n = node; n && n.move; n = n.parent) moves.push(n.move);
      moves.reverse();
      return {
        par: state.spent,
        moves: state.moves,
        path: [{ ...g.start }, ...moves],
        expansions,
      };
    }
    if (state.status !== 'hunting') continue;
    for (const move of legalMoves(state)) {
      const next = cloneState(state);
      step(next, move.x, move.y);
      if (next.status !== 'hunting' && next.status !== 'won') continue;
      const k = stateKey(next);
      if (best.has(k) && best.get(k) <= next.spent) continue;
      best.set(k, next.spent);
      heapPush({ state: next, parent: node, move: { x: move.x, y: move.y } });
    }
  }
  return null;
}

// ---- Depth-system helpers (pure; bound in step() since M4) ---

// Current (VII): every 4th step, each fish standing in a marked
// current row drifts one tile downstream (direction per marsh)
// if that tile is open water or reeds, unoccupied and not the
// heron's tile. Fish processed in reading order; a fish that
// cannot drift stays. Returns [{from, to}] without mutating.
export function currentDriftTargets(g, fish, heron, currentRows, dir) {
  const rows = new Set(currentRows);
  const occupied = new Set(fish.map((f) => key(f.x, f.y)));
  const out = [];
  const order = [...fish].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const f of order) {
    if (!rows.has(f.y)) continue;
    const dx = f.x + dir.dx, dy = f.y + dir.dy;
    const dest = tileAt(g, dx, dy);
    if (!dest || dest.rock || dest.log || dest.mud) continue;
    if (dx === heron.x && dy === heron.y) continue;
    if (occupied.has(key(dx, dy))) continue;
    occupied.delete(key(f.x, f.y));
    occupied.add(key(dx, dy));
    out.push({ from: { x: f.x, y: f.y }, to: { x: dx, y: dy } });
  }
  return out;
}

// Kingfisher (VIII): every 5th step it dives from its perch and
// takes the fish nearest the perch (Manhattan, ties in reading
// order). A taken fish is lost — it never counts as caught. The
// marsh is won when no fish remain AND the heron has caught at
// least the quota (half the fish, rounded up); if the fish run
// out below quota the dawn is spent. Par and budget at M4 are
// solver-certified under exactly this rule.
export function kingfisherTarget(fish, perch) {
  let bestFish = null;
  for (const f of fish) {
    const d = Math.abs(f.x - perch.x) + Math.abs(f.y - perch.y);
    if (!bestFish || d < bestFish.d ||
        (d === bestFish.d && (f.y < bestFish.f.y ||
          (f.y === bestFish.f.y && f.x < bestFish.f.x))))
      bestFish = { f, d };
  }
  return bestFish ? { x: bestFish.f.x, y: bestFish.f.y } : null;
}

export const catchQuota = (totalFish) => Math.ceil(totalFish / 2);

// Mist (IX): mist thickens on every 6th step and stays thick
// for three steps (moves >= 6 and moves % 6 in {0, 1, 2}; the
// marsh starts thin so the first thickening is taught). While it
// is thick, fish farther than 2 tiles (Manhattan) from the heron
// are hidden — drawn as a ripple only. Information only: the
// sim is unchanged and the solver needs no mist state.
export function mistIsThick(moves) {
  return moves >= CADENCE.mist && moves % CADENCE.mist <= 2;
}

export function mistHiddenFish(fish, heron, radius = 2) {
  return fish
    .filter((f) => Math.abs(f.x - heron.x) + Math.abs(f.y - heron.y) > radius)
    .map((f) => ({ x: f.x, y: f.y }));
}
