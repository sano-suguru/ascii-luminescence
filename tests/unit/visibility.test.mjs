import { it, expect } from 'vitest';
import { computeFOV } from '../../src/lib/levels.ts';
import { currentLocation, player, blaze } from '../../src/lib/state.ts';
import { CELL, CELL_COUNT, MAP_WIDTH, TILE_WALL, TILE_FLOOR, TILE_PILLAR, SF_FOLIAGE, cellCenter } from '../../src/lib/world.ts';

it('同じ線上でも、扉の開閉と茂みの踏み分けを毎回調べ直す。通った柱の横の線で柱の芯を透かさない', () => {
  const here = { ...currentLocation },
    pos = { ...player },
    fire = { ...blaze };
  const level = {
    tile: new Uint8Array(CELL_COUNT).fill(TILE_WALL),
    doorAt: new Int16Array(CELL_COUNT).fill(-1),
    doors: [{ o: 0, gone: false }],
    surface: new Uint8Array(CELL_COUNT),
    liquid: new Uint8Array(CELL_COUNT),
  };
  try {
    const pc = 5 * MAP_WIDTH + 5,
      gate = pc + 3,
      far = pc + 8;
    level.tile.fill(TILE_FLOOR, pc, far + 1);
    Object.assign(currentLocation, {
      level,
      visibleCellStamps: new Uint32Array(CELL_COUNT),
      fovStamp: 0,
      explored: new Uint8Array(CELL_COUNT),
    });
    Object.assign(blaze, { burnt: new Uint8Array(CELL_COUNT), cellFlag: new Uint8Array(CELL_COUNT) });
    [player.x, player.z] = cellCenter(pc);
    const see = (i) => currentLocation.visibleCellStamps[i] === currentLocation.fovStamp;
    level.doorAt[gate] = 0;
    computeFOV();
    expect(see(gate)).toBe(true);
    expect(see(far)).toBe(false);
    expect(currentLocation.explored[far]).toBe(0);
    level.doors[0].o = 0.35;
    computeFOV();
    expect(see(far)).toBe(true);
    level.surface[gate] = SF_FOLIAGE;
    computeFOV();
    expect(see(far)).toBe(false);
    expect(currentLocation.explored[far]).toBe(1);
    blaze.cellFlag[gate] = 20;
    computeFOV();
    expect(see(far)).toBe(true);
    level.tile[gate] = TILE_PILLAR;
    computeFOV();
    expect(see(far)).toBe(false);
    player.z += CELL * 0.38;
    computeFOV();
    expect(see(far)).toBe(true);
    [player.x, player.z] = cellCenter(gate);
    level.tile[gate] = TILE_FLOOR;
    level.doors[0].o = 0;
    blaze.cellFlag[gate] = 0;
    computeFOV();
    expect(see(far)).toBe(true);
  } finally {
    Object.assign(currentLocation, here);
    Object.assign(player, pos);
    Object.assign(blaze, fire);
  }
});
