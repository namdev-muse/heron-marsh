// The Heron Marsh v0.3.0 — headless render check.
// Captures menu / marsh I / mid-wade / win / fail / marsh III /
// IV / V / VI / VII-XII / portrait / wide and asserts version,
// menu, sealed system chips, seed signs on every surveyed page,
// settings, solver-line wins (I, VI and XII, hardest marsh),
// greedy fail, no page errors.
import path from 'node:path';
import { launchGame, makeChecker, GAME_DIR } from './browser-harness.js';

const shots = path.join(GAME_DIR, 'docs', 'screenshots');
const { check, summary } = makeChecker('render-check');
const game = await launchGame({ width: 1600, height: 900 });
const { page } = game;
try {
  await game.goto('');
  const version = await page.evaluate(() => window.__heron.version);
  check('hook version 0.3.0', version === '0.3.0', version);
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
  check('menu sealed system chips', menuText.includes('Current wakes VII') &&
    menuText.includes('Kingfisher wakes VIII') && menuText.includes('Mist wakes IX'));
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

  // Marshes VII-XI seed signs named; XII solver line (hardest).
  const signPages = [
    [7, 16, 'Current sign — middle row surveyed'],
    [8, 21, 'Kingfisher sign — on its perch'],
    [9, 19, 'Mist sign — north banks surveyed'],
    [10, 22, 'Current sign — middle row surveyed'],
    [11, 20, 'Kingfisher sign — on its perch'],
  ];
  for (const [id, par, chip] of signPages) {
    await page.evaluate((n) => window.__heron.startLevel(n), id);
    await page.waitForTimeout(450);
    state = await page.evaluate(() => window.__heron.state());
    check('marsh ' + id + ' playing, par ' + par + ', no systems bound',
      state.marsh === id && state.par === par && state.systems.length === 0,
      JSON.stringify(state));
    check('marsh ' + id + ' sign named inert', await page.evaluate((c) =>
      document.getElementById('rule-chips').textContent.includes(c), chip));
    await game.shot(path.join(shots, 'marsh' + id + '.png'));
  }
  check('marsh XI carries two seed chips', await page.evaluate(() =>
    document.querySelectorAll('#rule-chips .seed-chip').length === 2));
  await game.goto('?level=12');
  await page.waitForTimeout(600);
  state = await page.evaluate(() => window.__heron.state());
  check('deep link level=12, par 24', state.marsh === 12 && state.par === 24,
    JSON.stringify(state));
  check('marsh XII carries three seed chips, all inert', await page.evaluate(() =>
    document.querySelectorAll('#rule-chips .seed-chip').length === 3 &&
    document.getElementById('rule-chips').textContent.includes('still today')));
  await game.shot(path.join(shots, 'marsh12.png'));
  for (const [x, y] of [[0,1],[0,0],[0,1],[0,2],[0,3],[0,4],[0,3],[1,3],[2,3],
      [2,2],[3,2],[3,3],[3,4],[4,4],[5,4],[6,4],[7,4],[7,3],[7,2],[6,2],
      [6,1],[6,0],[5,0],[4,0]]) {
    await page.evaluate(([gx, gy]) => window.__heron.stepTo(gx, gy), [x, y]);
    await page.waitForTimeout(80);
  }
  state = await page.evaluate(() => window.__heron.state());
  check('marsh XII solver line wins at par rank S',
    state.status === 'won' && state.rank === 'S' && state.spent === 24,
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
