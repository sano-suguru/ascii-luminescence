import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { adventure, blaze, currentLocation, graphics, keys, player, thumb, ui } from '../../src/lib/state.ts';
import { generate, levelSeed } from '../../src/lib/levels.ts';
import { solidAt, updatePlayer } from '../../src/lib/player.ts';
import { CELL_COUNT, LQ_LAVA, MAP_WIDTH as W, PLAYER_RADIUS, TILE_CHASM, TILE_FLOOR, TILE_PILLAR, TILE_WALL } from '../../src/lib/world.ts';
import { fakeCamera, fakeDom, fakeUniforms } from './fight-cases.mjs';

// 探索647。廃墟の柱の南東に斜めに当たり、前を押したまま両軸で止まっていた所。
const cell = 35 * W + 29;
const entry = { x: 59.7485, z: 71.4044, yaw: -6.0139 };
beforeEach(() => {
  vi.stubGlobal('document', fakeDom().document);
  Object.assign(graphics, { uniforms: fakeUniforms(), camera: fakeCamera() });
  Object.assign(adventure, { runSeed: 647, runState: { taken: new Set(), lordsDone: new Set() } });
  Object.assign(currentLocation, { depth: 6, monsters: [] });
  currentLocation.level = generate(levelSeed(), 6);
  expect(currentLocation.level.tile[cell]).toBe(TILE_PILLAR);
  Object.assign(ui, { started: true, gallery: null, godMode: false });
  blaze.fire = new Float32Array(CELL_COUNT);
  blaze.scent = new Float32Array(CELL_COUNT);
  Object.assign(player, { ...entry, hp: 40, eye: 1.62, vx: 0, vz: 0, roll: null, lunge: null, bob: 0, lastCell: cell });
  keys.KeyW = true;
  keys.ShiftLeft = false;
  thumb.stick = null;
});
afterEach(() => vi.unstubAllGlobals());

function step(dt) {
  updatePlayer(dt);
  expect(solidAt(player.x, player.z, PLAYER_RADIUS)).toBe(false);
}

it.each([30, 60, 120])('前を押したまま柱の脇を通れる（毎秒%i歩）', (fps) => {
  for (let k = 0; k < 1.5 * fps; k++) step(1 / fps);
  expect(player.z).toBeLessThan(69.6);
  expect(player.x).toBeGreaterThan(59);
});

it.each([-1, 1])('半分倒したスティックでも手前から左右を回れる（%i）', (sign) => {
  const l = currentLocation.level;
  for (const i of [cell - 1, cell + 1]) {
    l.tile[i] = TILE_FLOOR;
    l.liquid[i] = 0;
    l.solid.delete(i);
  }
  thumb.stick = [0, -0.5];
  player.x = 59 + sign * (entry.x - 59);
  player.yaw *= sign;
  let widest = 0;
  for (let k = 0; k < 18; k++) {
    step(1 / 30);
    widest = Math.max(widest, (player.x - 59) * sign);
  }
  expect(widest).toBeGreaterThanOrEqual(0.85);
  expect(player.z).toBeLessThan(71);
  expect(player.z).toBeGreaterThan(70.25);
});

it('真っすぐぶつかっても勝手に片側へ寄らない', () => {
  Object.assign(player, { x: 59, z: 71.86, yaw: 0 });
  for (let k = 0; k < 30; k++) step(1 / 30);
  expect(player.x).toBe(59);
  expect(player.z).toBeGreaterThanOrEqual(71.85);
});

it.each(['roll', 'lunge', 'coast'])('回避・突進の最後の一歩と入力なしでは横へ曲げない（%s）', (kind) => {
  const dir = { dx: -0.6, dz: -0.8, t: 0.315 };
  if (kind === 'roll') player.roll = dir;
  if (kind === 'lunge') player.lunge = { ...dir, sp: 6, dur: 0.32, cut: { hit: new Set() } };
  if (kind === 'coast') {
    keys.KeyW = false;
    Object.assign(player, { vx: -1, vz: -2 });
  }
  step(1 / 30);
  expect(player.roll).toBeNull();
  expect(player.lunge).toBeNull();
  expect([player.x, player.z]).toEqual([entry.x, entry.z]);
});

it.each(['wall', 'chasm', 'lava'])('回り込む先の隣のマスが通れない時は止まる（%s）', (kind) => {
  const i = cell + W,
    l = currentLocation.level;
  l.tile[i] = kind === 'wall' ? TILE_WALL : kind === 'chasm' ? TILE_CHASM : TILE_FLOOR;
  if (l.pit) l.pit[i] = 0;
  l.liquid[i] = kind === 'lava' ? LQ_LAVA : 0;
  Object.assign(player, { x: 59.5, z: 71.69, yaw: 1.45, vx: -3, vz: -1 });
  step(1 / 30);
  expect(player.z).toBeLessThanOrEqual(71.7);
  expect(player.x).toBe(59.5);
});

it.each([30, 60, 120])('石の迷宮117926、祭壇の脇で走り続けても引っかからない（毎秒%i歩）', (fps) => {
  adventure.runSeed = 117926;
  currentLocation.depth = 1;
  const level = generate(levelSeed(), 1);
  currentLocation.level = level;
  const altar = 24 * W + 37;
  expect(level.solid.get(altar)).toBe(0.75);
  Object.assign(player, { x: 74.077649, z: 49.518545, lastCell: altar, yaw: -0.351054 });
  keys.ShiftLeft = true;
  for (let k = 0; k < fps / 2; k++) step(1 / fps);
  expect(player.z).toBeLessThan(48);
});

it('隣のマスにまたがる祭壇にも横のマスから沿って走る', () => {
  const l = currentLocation.level;
  l.tile[cell] = TILE_FLOOR;
  l.solid.set(cell, 0.75);
  l.tile[cell + 1] = TILE_FLOOR;
  l.liquid[cell + 1] = 0;
  l.solid.delete(cell + 1);
  Object.assign(player, { x: 60.02, z: 71.25, yaw: 0.38 });
  for (let k = 0; k < 5; k++) step(1 / 30);
  expect(player.x).toBeGreaterThan(60.02);
  expect(player.z).toBeLessThan(71.08);
});
