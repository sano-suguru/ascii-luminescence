import { beforeEach, expect, it } from 'vitest';
import { brimSigns } from '../../src/lib/brim.ts';
import { blaze, currentLocation, player } from '../../src/lib/state.ts';
import {
  cellCenter,
  CELL_COUNT,
  MAP_WIDTH as W,
  SF_BRIM,
  SF_FOLIAGE,
  TILE_FLOOR,
  TILE_PILLAR,
  TILE_WALL,
  LQ_LAVA,
} from '../../src/lib/world.ts';
const p = 22 * W + 30;
beforeEach(() => {
  const l = {
    surface: new Uint8Array(CELL_COUNT),
    tile: new Uint8Array(CELL_COUNT).fill(TILE_FLOOR),
    liquid: new Uint8Array(CELL_COUNT),
    solid: new Map(),
    doorAt: new Int16Array(CELL_COUNT).fill(-1),
    doors: [],
  };
  Object.assign(currentLocation, { level: l, visibleCellStamps: new Uint32Array(CELL_COUNT).fill(7), fovStamp: 7 });
  const [x, z] = cellCenter(p);
  Object.assign(player, { x, z, yaw: 0 });
  Object.assign(blaze, {
    fuel: new Float32Array(CELL_COUNT).fill(1),
    fire: new Float32Array(CELL_COUNT),
    cellFlag: new Uint8Array(CELL_COUNT),
    burnt: new Uint8Array(CELL_COUNT),
  });
});
it('向きと逆向きの両方を踏み出す前に読み、振り向いた直後に方向が変わる', () => {
  const l = currentLocation.level;
  l.surface[p - 3 * W] = l.surface[p + W] = l.surface[p - 1] = SF_BRIM;
  expect(brimSigns()).toBe('←↑↓');
  player.yaw = Math.PI;
  expect(brimSigns()).toBe('↑↓→');
  player.yaw = -Math.PI / 2;
  expect(brimSigns()).toBe('←↓→');
  player.yaw = 0;
  l.surface[p + W] = 0;
  l.surface[p + 4 * W] = SF_BRIM;
  expect(brimSigns()).toBe('←↑');
});
it('燃やし尽くした床は消え、火が残る時と硫黄が戻った後は知らせる', () => {
  const q = p + 2 * W;
  currentLocation.level.surface[q] = SF_BRIM;
  blaze.fuel[q] = 0;
  expect(brimSigns()).toBe('');
  blaze.fire[q] = 0.7;
  expect(brimSigns()).toBe('↓');
  blaze.fire[q] = 0;
  blaze.fuel[q] = 0.8;
  expect(brimSigns()).toBe('↓');
});
it('壁・柱・茂み・溶岩や閉じた扉の奥、見えていない足場は示さない', () => {
  const l = currentLocation.level;
  l.surface[p + 2] = SF_BRIM;
  const i = p + 1;
  for (const t of [TILE_WALL, TILE_PILLAR]) {
    l.tile[i] = t;
    expect(brimSigns()).toBe('');
  }
  l.tile[i] = TILE_FLOOR;
  l.solid.set(i, 0.5);
  expect(brimSigns()).toBe('');
  l.solid.clear();
  l.surface[i] = SF_FOLIAGE;
  expect(brimSigns()).toBe('');
  l.surface[i] = 0;
  l.liquid[i] = LQ_LAVA;
  expect(brimSigns()).toBe('');
  l.liquid[i] = 0;
  l.doorAt[i] = 0;
  l.doors.push({ o: 0.2 });
  expect(brimSigns()).toBe('');
  l.doors[0].o = 0.9;
  expect(brimSigns()).toBe('→');
  currentLocation.visibleCellStamps[p + 2] = 6;
  expect(brimSigns()).toBe('');
});
