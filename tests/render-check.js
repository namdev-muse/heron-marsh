// The Heron Marsh v0.1.0 — headless render check.
// Captures menu / marsh I / mid-wade / win / fail / marsh III /
// portrait / wide and asserts version, menu, sealed chips,
// settings, solver-line win, greedy fail, no page errors.
import path from 'node:path';
import { launchGame, makeChecker, GAME_DIR } from './browser-harness.js';

const shots = path.join(GAME_DIR, 'docs', 'screenshots');
const { check, summary } = makeChecker('render-check');
const game = await launchGame({ width: 1600, height: 900 });
const { page } = game;
try {
  await game.goto('');
  const version = await page.evaluate(() => window.__heron.version);
  check('hook version 0.1.0', version === '0.1.0', version);
  check('menu mode at boot', await page.evaluate(() => window.__heron.mode()) === 'menu');
  const menuText = await page.evaluate(() => document.getElementById('menu').innerText);
  check('menu title', menuText.includes('Heron'));
  check('menu lists marsh I open', menuText.includes('First Light'));
  check('menu lists marsh III open', menuText.includes('Mud and Measure'));
  check('menu lists marsh XII sealed', menuText.includes('The Whole Marsh'));
  check('menu has 3 open + 9 sealed entries', await page.evaluate(() =>
    document.querySelectorAll('#marsh-list .marsh-entry').length === 12 &&
    document.querySelectorAll('#marsh-list .marsh-entry.sealed').length === 9));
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
