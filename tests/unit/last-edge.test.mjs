import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { adventure, blaze, currentLocation as here, edge, graphics, keys, player, thumb, ui } from '../../src/lib/state.ts';
import { generate, levelSeed, setupFinal } from '../../src/lib/levels.ts';
import { solidAt, updatePlayer } from '../../src/lib/player.ts';
import { cellCenter, CELL_COUNT, PLAYER_RADIUS, TILE_FLOOR, TILE_CHASM } from '../../src/lib/world.ts';
import { fakeCamera, fakeDom, fakeUniforms } from './fight-cases.mjs';
import * as sound from '../../src/lib/audio.ts';
import * as log from '../../src/lib/log.ts';

const saved = [adventure, blaze, here, edge, graphics, keys, player, thumb, ui].map((o) => [o, { ...o }]);
beforeEach(() => {
  vi.stubGlobal('document', fakeDom().document);
  for (const k of ['sFall', 'sRumble']) vi.spyOn(sound, k).mockImplementation(() => {});
  vi.spyOn(log, 'msg').mockImplementation(() => {});
  Object.assign(graphics, { uniforms: fakeUniforms(), camera: fakeCamera() });
  Object.assign(adventure, { runSeed: 644, won: false, runState: { taken: new Set(), lordsDone: new Set() } });
  Object.assign(ui, { started: true, gallery: null, godMode: false });
  blaze.fire = new Float32Array(CELL_COUNT);
  blaze.scent = new Float32Array(CELL_COUNT);
  keys.KeyW = true;
  keys.ShiftLeft = false;
  thumb.stick = null;
});
afterEach(() => {
  for (const [o, p] of saved) Object.assign(o, p);
  delete keys.KeyW;
  delete keys.ShiftLeft;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function walkToEdge(depth) {
  Object.assign(here, { depth, monsters: [], transition: null, finalEncounter: null });
  const l = (here.level = generate(levelSeed(), depth));
  if (depth === 13) setupFinal();
  const i = l.tile.findIndex(
    (v, c) => v === TILE_FLOOR && !l.solid.has(c) && l.tile[c - 1] === TILE_CHASM && l.tile[c + 1] === TILE_FLOOR && !l.liquid[c],
  );
  expect(i).toBeGreaterThan(0);
  const [x, z] = cellCenter(i);
  Object.assign(player, {
    x,
    z,
    yaw: Math.PI / 2,
    hp: 40,
    eye: 1.62,
    vx: 0,
    vz: 0,
    roll: null,
    lunge: null,
    bob: 0,
    lastCell: i,
    fall: false,
  });
  for (let k = 0; k < 30 && !edge.t && !ui.hintHTML; k++) updatePlayer(1 / 30);
  expect(player.x).toBeLessThan(x);
  expect(solidAt(player.x, player.z, PLAYER_RADIUS)).toBe(false);
}

it.each([30, 60, 120])('王座の裂け目では進み続けても王も階も作り直さない（毎秒%i歩）', (fps) => {
  walkToEdge(13);
  for (let k = 0; k < 3 * fps; k++) updatePlayer(1 / fps);
  expect(here.transition).toBeFalsy();
  expect(player.fall).toBe(false);
  expect(ui.hintHTML).toContain('闇の底');
  expect(ui.hintHTML).not.toContain('飛び降りる');
  expect(sound.sFall).not.toHaveBeenCalled();
});

it('一つ手前は飛び降りられる。隣の鉄格子を押していた時間は除く', () => {
  walkToEdge(12);
  Object.assign(edge, { k: 'gate', t: 5 });
  for (let k = 0; k < 30; k++) updatePlayer(1 / 30);
  expect(ui.hintHTML).toContain('飛び降りる');
  expect(here.transition).toBeFalsy();
  for (let k = 0; k < 10 && !here.transition; k++) updatePlayer(1 / 30);
  expect(here.transition?.phase).toBe('out');
  expect(player.fall).toBe(true);
  expect(sound.sFall).toHaveBeenCalledTimes(1);
});
