# The Heron Marsh

A 3D dawn-marsh puzzle, entered page by page in the warden's
logbook. Step the heron through mist and reed beds before the
dawn runs out — and from marsh VII, mind the current, the
kingfisher and the mist itself.

**Play:** https://namdev-muse.github.io/heron-marsh/
*(v1.0.0 — the full dawn: twelve solver-certified marshes, current,
kingfisher and mist awake, authored heron and fish, willow banks,
textured marsh ground and a showpiece logbook menu. Run locally with
`npm run serve` and open http://localhost:8998/.)*

![The warden's logbook menu](docs/screenshots/menu.png)

## How to play

- Click a lit tile beside the heron — or step with the
  **arrow keys / WASD** — to wade one tile. Step onto a fish to
  catch it.
- **Open water ripples:** after a step onto water or mud, every
  fish beside you flees one tile directly away, unless its
  escape is blocked by mud, rock, a log, another fish or the
  marsh edge.
- **Reed cover is silent:** stepping into reeds makes no ripple,
  so the fish hold still. Ambush from the reed beds instead of
  chasing across open water.
- **Mud banks cost two steps** of dawn and still ripple. Rock
  and fallen logs give no footing. Refusals are named and free.
- Catch every fish inside the dawn budget (kingfisher marshes:
  meet the quota below). Rank **S** at par, **A** within two,
  **B** inside the dawn. Par is solver-certified optimal.
- **Shift+R** wades anew, **P** pauses, **M** mutes,
  **Esc** returns to the logbook.

Only legal tiles are lit, with their cost in pips — the marsh
never suggests a route.

From marsh IV the pages carry **signs** of what wakes later —
pale **current streaks**, a watching **kingfisher**, thin
**mist banks** — inert on IV–VI. Then the systems wake, one at
first contact, combined on X–XII; the chips under the hint
count each one down:

- **The current (VII):** every fourth step, each fish standing
  in the streaked middle row drifts one tile east.
- **The kingfisher (VIII):** every fifth step it dives from its
  east perch and takes the fish nearest it. A taken fish is
  lost; the marsh is won when no fish remain and you have
  caught at least half (rounded up). If it empties the marsh
  below your quota, the dawn is spent.
- **The mist (IX):** it thickens every sixth step and stays
  thick for three — fish farther than two tiles vanish to a
  ripple until you wade close.

![Wading marsh I](docs/screenshots/mid.png)

## Marshes

| Page | Marsh | Entry |
|---|---|---|
| I | First Light | Learn to step and catch |
| II | The Reed Ambush | Ripples give you away; reeds keep your secret |
| III | Mud and Measure | Mud costs two — plan the whole wade |
| IV | The Lily Causeway | A quiet reed causeway; the current's sign, still water |
| V | The Long Shallows | Four fish, watched by the kingfisher |
| VI | Where the Heronry Wakes | Five fish under thin mist banks |
| VII | The Slow Current | The current wakes: the middle row drifts east |
| VIII | The Kingfisher | Seven fish, quota four; it dives every fifth step |
| IX | Mist Over Water | Mist that hides far fish, three steps in six |
| X | Current and Wing | Drift and dive together; nine fish, quota five |
| XI | The Veiled Reach | Eight fish, quota four, under wing and mist |
| XII | The Whole Marsh | Every system awake; ten fish, quota five |

## Tech

Vanilla Three.js (0.160.0 via unpkg import map), no build step,
static files. The sim (`physics.js`) is pure and deterministic —
no DOM, no randomness — so every marsh is certified by an exact
Dijkstra solver over (heron position, fish positions, step
cadence, fish lost), and bot-tested: random stepping wins ≤5%
from marsh II on, greedy nearest-fish chasing fails II onward,
the solver line wins at par, and each depth system is
load-bearing by ablation (rule-off solves differ; mist is
information-only and hides fish on the solver line).

```sh
npm test          # smoke + bot certification + tail check
npm run render-check
npm run serve     # http://localhost:8998/
```

## License

MIT
