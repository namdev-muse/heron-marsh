// The Heron Marsh v0.4.0 — headless render check.
// Captures menu / marsh I / mid-wade / win / fail / marsh III /
// IV / V / VI / VII-XII / portrait / wide and asserts version,
// menu, awake-system chips, countdown chips on binding pages,
// system events firing (drift VII, dive VIII, mist IX), settings,
// solver-line wins (I, VI and XII, hardest marsh), greedy fail,
// no page errors.
import path from 'node:path';
import { launchGame, makeChecker, GAME_DIR } from './browser-harness.js';

const shots = path.join(GAME_DIR, 'docs', 'screenshots');
const { check, summary } = makeChecker('render-check');
const game = await launchGame({ width: 1600, height: 900 });
const { page } = game;
try {
  await game.goto('');
  const version = await page.evaluate(() => window.__heron.version);
  check('hook version 0.4.0', version === '0.4.0', version);
  check('menu mode at boot', await page.evaluate(() => window.__heron.mode()) === 'menu');
  const menuText = await page.evaluate(() => document.getElementById('menu').innerText);
  check('menu title', menuText.includes('Heron'));
  check('menu lists marsh I open', menuText.includes('First Light'));
  check('menu lists marsh III open', menuText.includes('Mud and Measure'));
  check('menu lists marsh VI open', menuText.includes('Where the Heronry Wakes'));
  check('menu lists marsh XII open', menuText.includes('The Whole Marsh'));
  check('menu has 12 open + 0 sealed entries', await page.evaluate(() =>
    document.querySelectorAll('#marsh-list .marsh-entry').length === 12 &&
    document.querySelectorAll('#marsh-list .marsh-entry.sealed').length === 0));
  check('menu awake system chips',
    menuText.includes('Current — awake from marsh VII') &&
    menuText.includes('Kingfisher — awake from marsh VIII') &&
    menuText.includes('Mist — awake from marsh IX'));
  const settings = await page.evaluate(() => window.__heron.settings());
  check('settings present', typeof settings.shake === 'boolean' &&
    typeof settings.flash === 'boolean' && typeof settings.volume === 'number',
    JSON.stringify(settings));
  check('settings controls in DOM', await page.evaluate(() =>
    !!document.getElementById('set-shake') && !!document.getElementById('set-flash') &&
    !!document.getElementById('set-volume')));
  await game.shot(path.join(shots, 'menu.png'));

  // Marsh I: start, step the solver line to a win.
  await page.evaluate(() => window.__heron.startLevel(1));
  await page.waitForTimeout(500);
  let state = await page.evaluate(() => window.__heron.state());
  check('marsh I playing', state.marsh === 1 && state.status === 'hunting');
  check('marsh I par 6', state.par === 6, state.par);
  const legal = await page.evaluate(() => window.__heron.legal());
  check('legal tiles lit', legal.length >= 2, JSON.stringify(legal));
  await game.shot(path.join(shots, 'marsh1.png'));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(350);
  state = await page.evaluate(() => window.__heron.state());
  check('keyboard stepping works', state.moves === 2, state.moves);
  check('fish fled east from the ripple',
    state.fish.some((f) => f.x === 4 && f.y === 0), JSON.stringify(state.fish));
  await game.shot(path.join(shots, 'mid.png'));
  for (const [x, y] of [[3, 0], [4, 0], [4, 1], [4, 2]]) {
    await page.evaluate(([gx, gy]) => window.__heron.stepTo(gx, gy), [x, y]);
    await page.waitForTimeout(220);
  }
  state = await page.evaluate(() => window.__heron.state());
  check('marsh I won at par rank S', state.status === 'won' && state.rank === 'S',
    JSON.stringify(state));
  await page.waitForTimeout(1100);
  check('end card shown', await page.evaluate(() =>
    !document.getElementById('endcard').classList.contains('hidden')));
  await game.shot(path.join(shots, 'win.png'));

  // Denial + fail path on marsh II: greedy chase spends the dawn.
  await page.evaluate(() => window.__heron.startLevel(2));
  await page.waitForTimeout(400);
  const denied = await page.evaluate(() => window.__heron.stepTo(7, 3));
  check('far step denied free', denied.ok === false);
  state = await page.evaluate(() => window.__heron.state());
  check('denial cost nothing', state.moves === 0 && state.spent === 0);
  check('marsh II par 10', state.par === 10, state.par);
  for (let i = 0; i < 16; i++) {
    const done = await page.evaluate(() => {
      const s = window.__heron.state();
      if (s.status !== 'hunting') return true;
      const moves = window.__heron.legal();
      if (!moves.length) return true;
      moves.sort((a, b) =>
        Math.min(...s.fish.map((f) => Math.abs(f.x - a.x) + Math.abs(f.y - a.y))) -
        Math.min(...s.fish.map((f) => Math.abs(f.x - b.x) + Math.abs(f.y - b.y))));
      window.__heron.stepTo(moves[0].x, moves[0].y);
      return false;
    });
    await page.waitForTimeout(160);
    if (done) break;
  }
  state = await page.evaluate(() => window.__heron.state());
  check('greedy marsh II fails live', state.status === 'spent', state.status);
  await page.waitForTimeout(900);
  await game.shot(path.join(shots, 'fail.png'));

  // Deep link + marsh III view, mud step named in readout.
  await game.goto('?level=3');
  state = await page.evaluate(() => window.__heron.state());
  check('deep link level=3', state.marsh === 3 && state.par === 16, JSON.stringify(state));
  await game.shot(path.join(shots, 'marsh3.png'));
  await page.evaluate(() => window.__heron.stepTo(1, 0));
  await page.evaluate(() => window.__heron.stepTo(2, 0));
  await page.evaluate(() => window.__heron.stepTo(3, 0)); // mud
  await page.waitForTimeout(300);
  state = await page.evaluate(() => window.__heron.state());
  check('mud step spent 2 of dawn', state.spent === 4, state.spent);
  check('mud readout named', await page.evaluate(() =>
    document.getElementById('readout').textContent.includes('Mud sucks')));

  // Marshes IV/V seed signs named in the HUD; VI solver line.
  await page.evaluate(() => window.__heron.startLevel(4));
  await page.waitForTimeout(500);
  state = await page.evaluate(() => window.__heron.state());
  check('marsh IV playing, par 12, no systems bound',
    state.marsh === 4 && state.par === 12 && state.systems.length === 0,
    JSON.stringify(state));
  check('marsh IV current sign named inert', await page.evaluate(() =>
    document.getElementById('rule-chips').textContent.includes('Current sign — still water')));
  await game.shot(path.join(shots, 'marsh4.png'));
  await page.evaluate(() => window.__heron.startLevel(5));
  await page.waitForTimeout(500);
  state = await page.evaluate(() => window.__heron.state());
  check('marsh V playing, par 16', state.marsh === 5 && state.par === 16,
    JSON.stringify(state));
  check('marsh V kingfisher sign named inert', await page.evaluate(() =>
    document.getElementById('rule-chips').textContent.includes('Kingfisher sign — only watching')));
  await game.shot(path.join(shots, 'marsh5.png'));
  await game.goto('?level=6');
  await page.waitForTimeout(600);
  state = await page.evaluate(() => window.__heron.state());
  check('deep link level=6, par 20', state.marsh === 6 && state.par === 20,
    JSON.stringify(state));
  check('marsh VI mist sign named inert', await page.evaluate(() =>
    document.getElementById('rule-chips').textContent.includes('Mist sign — banks still thin')));
  await game.shot(path.join(shots, 'marsh6.png'));
  for (const [x, y] of [[0,1],[0,2],[0,3],[0,4],[1,4],[1,3],[2,3],[2,2],[3,2],
      [3,1],[4,1],[5,1],[6,1],[6,0],[7,0],[7,1],[7,2],[7,3],[6,3],[6,4]]) {
    await page.evaluate(([gx, gy]) => window.__heron.stepTo(gx, gy), [x, y]);
    await page.waitForTimeout(90);
  }
  state = await page.evaluate(() => window.__heron.state());
  check('marsh VI solver line wins at par rank S',
    state.status === 'won' && state.rank === 'S' && state.spent === 20,
    JSON.stringify(state));
  await page.waitForTimeout(1000);
  await game.shot(path.join(shots, 'marsh6-win.png'));

  // Marshes VII-XI binding systems + countdown chips; system
  // events fire on the solver lines; XII solver line (hardest).
  const bindingPages = [
    [7, 18, ['current'], 'Current — middle row drifts east · next drift in 4 steps'],
    [8, 19, ['kingfisher'], 'Kingfisher — dives in 5 steps · quota 4 caught, 0 taken'],
    [9, 19, ['mist'], 'Mist thin — thickens in 6 steps'],
    [10, 20, ['current', 'kingfisher'], 'next drift in 4 steps'],
    [11, 17, ['kingfisher', 'mist'], 'quota 4 caught, 0 taken'],
  ];
  for (const [id, par, systems, chip] of bindingPages) {
    await page.evaluate((n) => window.__heron.startLevel(n), id);
    await page.waitForTimeout(450);
    state = await page.evaluate(() => window.__heron.state());
    check('marsh ' + id + ' playing, par ' + par + ', systems bound',
      state.marsh === id && state.par === par &&
      JSON.stringify(state.systems) === JSON.stringify(systems),
      JSON.stringify(state));
    check('marsh ' + id + ' countdown chip owned by its system',
      await page.evaluate((c) =>
        document.getElementById('rule-chips').textContent.includes(c), chip));
    await game.shot(path.join(shots, 'marsh' + id + '.png'));
  }
  check('marsh XI carries two binding chips', await page.evaluate(() =>
    document.querySelectorAll('#rule-chips .seed-chip.binding').length === 2));
  // VII: drift fires on the 4th solver step.
  await page.evaluate(() => window.__heron.startLevel(7));
  await page.waitForTimeout(400);
  let ev = null;
  for (const [x, y] of [[0, 3], [0, 4], [1, 4], [2, 4]]) {
    ev = await page.evaluate(([gx, gy]) => window.__heron.stepTo(gx, gy), [x, y]);
    await page.waitForTimeout(120);
  }
  check('marsh VII current drifted a fish east on step 4',
    ev && ev.drifted.length === 1 && ev.drifted[0].to.x === 4, JSON.stringify(ev));
  check('marsh VII drift named in readout', await page.evaluate(() =>
    document.getElementById('readout').textContent.includes('current drifted')));
  await game.shot(path.join(shots, 'marsh7-drift.png'));
  // VIII: kingfisher dives on the 5th solver step.
  await page.evaluate(() => window.__heron.startLevel(8));
  await page.waitForTimeout(400);
  for (const [x, y] of [[1, 4], [2, 4], [3, 4], [4, 4], [5, 4]]) {
    ev = await page.evaluate(([gx, gy]) => window.__heron.stepTo(gx, gy), [x, y]);
    await page.waitForTimeout(120);
  }
  state = await page.evaluate(() => window.__heron.state());
  check('marsh VIII kingfisher took a fish on step 5',
    ev && !!ev.kingfisherTook && state.lost === 1 && state.quota === 4,
    JSON.stringify({ ev, state }));
  check('marsh VIII dive named in readout', await page.evaluate(() =>
    document.getElementById('readout').textContent.includes('kingfisher dived')));
  await page.waitForTimeout(500);
  await game.shot(path.join(shots, 'marsh8-dive.png'));
  // IX: mist thickens on the 6th solver step, hiding far fish.
  await page.evaluate(() => window.__heron.startLevel(9));
  await page.waitForTimeout(400);
  for (const [x, y] of [[6, 0], [5, 0], [5, 1], [4, 1], [3, 1], [3, 0]]) {
    ev = await page.evaluate(([gx, gy]) => window.__heron.stepTo(gx, gy), [x, y]);
    await page.waitForTimeout(120);
  }
  state = await page.evaluate(() => window.__heron.state());
  check('marsh IX mist thick on step 6, far fish hidden',
    ev && ev.mistThick && state.mistThick && state.hidden.length >= 1,
    JSON.stringify({ ev, state }));
  check('marsh IX mist named in readout + chip', await page.evaluate(() =>
    document.getElementById('readout').textContent.includes('Mist thickens') &&
    document.getElementById('rule-chips').textContent.includes('Mist thick')));
  await page.waitForTimeout(600);
  await game.shot(path.join(shots, 'marsh9-mist.png'));

  await game.goto('?level=12');
  await page.waitForTimeout(600);
  state = await page.evaluate(() => window.__heron.state());
  check('deep link level=12, par 20', state.marsh === 12 && state.par === 20,
    JSON.stringify(state));
  check('marsh XII carries three binding chips with countdowns',
    await page.evaluate(() =>
      document.querySelectorAll('#rule-chips .seed-chip.binding').length === 3 &&
      document.getElementById('rule-chips').textContent.includes('next drift in 4') &&
      document.getElementById('rule-chips').textContent.includes('dives in 5') &&
      document.getElementById('rule-chips').textContent.includes('thickens in 6')));
  await game.shot(path.join(shots, 'marsh12.png'));
  for (const [x, y] of [[1,2],[1,1],[1,0],[2,0],[1,0],[0,0],[0,1],[0,2],[0,3],
      [0,4],[1,4],[2,4],[3,4],[4,4],[5,4],[5,3],[5,2],[6,2],[7,2]]) {
    await page.evaluate(([gx, gy]) => window.__heron.stepTo(gx, gy), [x, y]);
    await page.waitForTimeout(80);
  }
  state = await page.evaluate(() => window.__heron.state());
  check('marsh XII solver line wins at par rank S, quota met',
    state.status === 'won' && state.rank === 'S' && state.spent === 20 &&
    state.caught >= state.quota && state.lost >= 1,
    JSON.stringify(state));
  await page.waitForTimeout(1000);
  await game.shot(path.join(shots, 'marsh12-win.png'));

  // Portrait + wide sweeps.
  await page.setViewportSize({ width: 760, height: 1100 });
  await page.waitForTimeout(600);
  await game.shot(path.join(shots, 'portrait.png'));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.evaluate(() => window.__heron.menu());
  await page.waitForTimeout(700);
  await game.shot(path.join(shots, 'wide.png'));

  check('no page errors', game.errors.length === 0, game.errors.join(' | '));
} finally {
  await game.close();
}
process.exit(summary() ? 1 : 0);
