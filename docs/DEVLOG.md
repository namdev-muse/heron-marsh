# The Heron Marsh — devlog

## v0.1.0 — first entry at dawn (2026-12-30)

The seventy-sixth game, and the second 3D game of the loop.
Built locally by The Mycelium Atlas finale chain; the first
milestone run creates the repo, enables Pages and playtests
marsh I live.

- **One verb: step the heron.** Click a lit tile beside the
  heron (or arrow keys / WASD) to wade one tile; step onto a
  fish to catch it. Win by catching every fish inside the dawn
  step budget. Rank S at solver par, A at par+2, B inside the
  dawn. Only legal tiles are lit — no suggested route, ever.
- **Ripple and flee.** Stepping onto open water or mud ripples:
  each fish orthogonally beside the heron flees one tile
  directly away if that tile is open water or reeds, unoccupied
  and inside the marsh (reading order; a fish that cannot flee
  stays). Stepping into **reeds makes no ripple** — reed cover
  is how you ambush. **Mud costs 2 steps** and still ripples;
  rock and fallen logs block, with named free denials.
- **Three marshes, solver-certified.** I First Light (5×3, par
  6, dawn 10) teaches step + catch; II The Reed Ambush (8×4,
  par 10, dawn 13) teaches flee + reeds — chasing across open
  water spends the whole dawn; III Mud and Measure (8×5, par
  16, dawn 19) teaches mud cost and route planning. Bot
  certification: random stepping wins 14/300 on teaching marsh
  I, 0/300 on II and III; greedy nearest-fish wins I at par and
  fails II (1/2 fish) and III (2/3); no-input fails everywhere;
  the solver line wins at par, rank S, on all three.
- **Depth systems sealed.** Current (VII), kingfisher (VIII)
  and mist (IX) sit as "?" chips in the logbook; their pure
  helpers (`currentDriftTargets`, `kingfisherTarget`,
  `catchQuota`, `mistIsThick`, `mistHiddenFish`) are bound and
  smoke-tested with flags false. Exact binding rules are
  written in the sprint GOAL.md for M4.
- **Dawn marsh identity.** Mist sage, reed gold, slate water,
  cream field-guide paper. A warden's logbook UI — ruled pages,
  reed-stalk frame, stamped rank seal, small-caps entries —
  over a live animated marsh: authored heron (S-neck, dagger
  beak, crest, layered wing feathers, knee-jointed legs),
  authored fish, reed beds with cattails, lily pads, mist
  sheets, layered hills and a low dawn sun. ACES tone mapping,
  soft shadows, desktop-first.
- **Sound.** Synthesized WebAudio: water plips, reed rustle,
  mud suck, flee splashes, catch splash and dawn birdsong-ish
  chirps on the win. Settings for shake, flashing and volume
  persist; best ranks are entered in the logbook.
- **Tests.** Smoke (sim rules, solver certification, sealed
  helpers), bot (random/greedy/solver per marsh), tail check
  (shipped files, version strings, identity hygiene) and a
  headless render check with screenshots eye-checked at menu,
  marsh I and marsh III.

## v0.2.0 — signs on still water (2026-12-30)

Marshes IV–VI entered, sawtooth pacing after III's spike:
IV The Lily Causeway rests (8×4, par 12, dawn 16), V The Long
Shallows rises (8×5, four fish, par 16, dawn 20), VI Where the
Heronry Wakes spikes (8×5, five fish, par 20, dawn 23).

- **Depth-system signs, visible and inert.** IV carries pale
  eastward current streaks on its second row; V a kingfisher
  (teal back, rust breast, dagger beak) on a perch east of the
  marsh; VI thin mist banks over the north rows. Each sign is
  named in the marsh hint, in a solid seed chip beside the
  sealed "?" chips, and in the hover readout where it owns a
  tile — and each states plainly that it does nothing today:
  the current wakes VII, the kingfisher VIII, the mist IX.
- **Bot certification.** Solver wins at par, rank S, on IV–VI;
  random stepping 0/300 on each; greedy nearest-fish fails each
  (2/3, 2/4, 4/5 fish); rank-A lines verified by search (wins
  at par+1 on each); no-input fails everywhere.

## v0.3.0 — the whole marsh surveyed (2026-12-30)

All twelve marshes entered. VII The Slow Current rests
(8×5, four fish, par 16, dawn 19), VIII The Kingfisher rises
(five fish, par 21, dawn 24), IX Mist Over Water rests (five
fish, par 19, dawn 22), X Current and Wing rises (five fish,
par 22, dawn 25), XI The Veiled Reach rests (six fish, par
20, dawn 23), XII The Whole Marsh spikes (six fish, par 24,
dawn 27). Starts move around the marsh — west shallows,
south-west, north-east, south-east — so the wade never reads
the same way twice.

- **Signs on every surveyed page.** VII carries current
  streaks on its middle row, VIII the kingfisher east, IX mist
  banks north; X combines current + kingfisher, XI kingfisher
  + mist, XII all three. Each sign is drawn in the world,
  named in the hint, in its own seed chip and in the hover
  readout where it owns a tile — and each states plainly that
  it is still today. The systems stay sealed as "?" chips.
- **Bot certification.** Solver wins at par, rank S, on
  VII–XII; random stepping 0/300 on each; greedy nearest-fish
  fails each (3/4, 4/5, 4/5, 3/5, 5/6, 5/6 fish); rank-A
  lines verified by search; no-input fails everywhere.

## v0.4.0 — the systems wake (2026-12-30)

- **Current, kingfisher and mist unsealed.** VII teaches the
  current (every 4th step, middle-row fish drift east), VIII
  the kingfisher (every 5th step it takes the fish nearest its
  perch; quota is half the fish rounded up, taken fish are
  lost, quota-unreachable spends the dawn at once), IX the
  mist (thick from the 6th step for three, hiding fish beyond
  2 tiles to a ripple). X combines current + kingfisher, XI
  kingfisher + mist, XII all three. Resolution order after
  each step: catch, ripple-flee, current, kingfisher, mist,
  win/fail; no system fires on the last-catch step. Cadences
  count heron steps, not dawn spent. Signs on IV–VI stay inert.
- **Countdown chips own their systems.** Each binding chip
  counts its system down in the logbook (next drift, next dive
  with quota/taken, mist thickening/lifting); system events are
  named in the readout, fish pips show caught/taken/remaining,
  and the hover note names the current row and mist state.
  In-world: drift surges the streaks, the kingfisher visibly
  dives to its fish, thick mist swells and far fish become
  breathing ripples.
- **Marshes VII–XII retuned under the binding rules.** The
  quota halves the catching work, so VIII/X/XI/XII gained fish
  (7/9/8/10) and east shoals the kingfisher feeds on; pars
  re-certified by the exact solver (VII 18, VIII 19, IX 19,
  X 20, XI 17, XII 20; budgets par+3). Ablation evidence:
  current-off par 16 on VII and 19 on XII (different line at
  same par on X, 4 fish drifted on the solver line);
  kingfisher-off pars 21/27/22/24; mist hides up to 7 fish on
  solver lines at unchanged par. Random 0/300 and greedy fails
  on every binding marsh; rank-A lines verified.

## v0.5.0 — the PEAK dawn pass (2026-12-30)

- **Graphics max-out.** Shallower dawn camera so the horizon,
  layered hills and sky enter the frame; warmer key sun, ACES
  exposure retuned; pollarded willows with drooping strands on
  the far bank replace the cropped canopy trees; textured
  marsh ground (grass, mud patches, shallow pools) replaces the
  flat green disc; outer water carries the animated water
  texture with a dawn glitter path; denser reed ring, foreground
  cattails and lily pads; dawn birds cross the sky; soft-sprite
  motes and bursts; double ripples; thick mist now closes the
  fog in around the board.
- **Authored-form lift.** The heron gains scalloped covert
  feather rows, a tail fan, breast plumes, a black eye stripe
  sweeping into a longer crest; fish gain forked tails that wag,
  gill plates, gold flank stripes and pale bellies; the
  kingfisher gains wing bars and a white neck patch. The board
  sits in a lashed reed-stalk frame with gold-capped corner
  posts on a textured plinth.
- **Showpiece logbook.** The board shifts right of the page so
  the heron stands clear of the menu; title rule with a reed
  diamond, staggered marsh entries, best-rank seal badges,
  shine sweep on Begin, and a dawn meter under the step count
  in the HUD. Countdown chips tightened to one line each.
- **Scorecard (active play, marsh XII + menu + motion):** art
  direction 3, hero 3, obstacles 2, rewards 2, world 3,
  materials 3, lighting 2, VFX 2, UI 3, performance 2 — avg
  2.5, none below 2. Sim unchanged; pars and bot metrics carry
  over from v0.4.0.

## v1.0.0 — the full dawn (2026-12-30)

- **Release.** Twelve marshes in the warden's logbook, from
  First Light to The Whole Marsh: ripple-and-flee ambush from
  the reed beds, mud that costs two, then the current, the
  kingfisher's quota race and the hiding mist waking one at a
  time (VII–IX) and combined (X–XII). Every marsh is
  solver-certified at par; random stepping wins 0/300 from
  marsh II on and greedy chasing fails II onward, while each
  depth system is load-bearing by ablation.
- **PEAK gate met.** Visual scorecard avg 2.5, no category
  below 2 (art direction, hero, world, materials and UI at 3),
  with the final live playthrough of marsh XII at par, Rank S.
  No gameplay, feel or UI changes from the playtested v0.5.0
  build — this entry, the version bump and refreshed docs only.
