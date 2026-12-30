# The Heron Marsh

A 3D dawn-marsh puzzle, entered page by page in the warden's
logbook. Step the heron through mist and reed beds and catch
every fish before the dawn runs out.

**Play:** https://namdev-muse.github.io/heron-marsh/
*(v0.3.0 — all twelve marshes entered, signs surveyed, systems asleep. Run locally with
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
- Catch every fish inside the dawn budget. Rank **S** at par,
  **A** within two, **B** inside the dawn. Par is
  solver-certified optimal.
- **Shift+R** wades anew, **P** pauses, **M** mutes,
  **Esc** returns to the logbook.

Only legal tiles are lit, with their cost in pips — the marsh
never suggests a route.

From marsh IV on, the pages carry **signs** of what wakes
later — pale **current streaks** on still water, a
**kingfisher** watching from its east perch, thin **mist
banks** over the north rows — one sign each on IV–IX, combined
on X–XII. The signs are surveyed but inert: they move nothing,
take nothing and hide nothing. The **current**, **kingfisher**
and **mist** systems themselves still sleep.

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
| VII | The Slow Current | Current streaks surveyed on the middle row |
| VIII | The Kingfisher | Five fish, watched from the east perch |
| IX | Mist Over Water | North-east start under thin mist banks |
| X | Current and Wing | Streaks and a watching wing, both still |
| XI | The Veiled Reach | Six fish; thin mist, a watching wing |
| XII | The Whole Marsh | Every sign on one page; six fish, one dawn |

## Tech

Vanilla Three.js (0.160.0 via unpkg import map), no build step,
static files. The sim (`physics.js`) is pure and deterministic —
no DOM, no randomness — so every marsh is certified by an exact
Dijkstra solver over (heron position, fish positions), and
bot-tested: random stepping wins ≤5% from marsh II on, greedy
nearest-fish chasing fails II onward, the solver line wins at
par. The current, kingfisher and mist systems sit sealed as
pure, smoke-tested helpers until they wake at marsh VII.

```sh
npm test          # smoke + bot certification + tail check
npm run render-check
npm run serve     # http://localhost:8998/
```

## License

MIT
