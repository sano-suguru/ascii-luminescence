import { afterEach, beforeEach, expect, it } from 'vitest';
import { chooseNext, makeMonster, updateMonster, walkSteps, canStep } from '../../src/lib/monsters.ts';
import { withVisualRand, keyedRand } from '../../src/lib/random.ts';
import { flyOpen } from '../../src/lib/status.ts';
import { blaze, currentLocation, player, ui, adventure, clock } from '../../src/lib/state.ts';
import { cellCenter, CELL_COUNT, MAP_WIDTH as W, TILE_FLOOR, TILE_WALL, TILE_CHASM } from '../../src/lib/world.ts';

const cell = (x, z) => x + W * z;
const stash = [currentLocation, blaze, player, clock, ui, adventure].map((o) => [o, { ...o }]);
let l;
beforeEach(() => {
  l = {
    stairs: cell(9, 6),
    stairGuard: 8,
    solid: new Map(),
    tile: new Uint8Array(CELL_COUNT).fill(TILE_WALL),
    glyph: new Uint8Array(CELL_COUNT),
    surface: new Uint8Array(CELL_COUNT),
    liquid: new Uint8Array(CELL_COUNT),
    ceil: new Float32Array(CELL_COUNT).fill(6),
  };
  // 階段までの直線距離は短くても途中に壁がある。持ち場へは南の角から戻る。
  for (let z = 2; z <= 13; z++) for (let x = 2; x <= 15; x++) if (x !== 8 || z >= 10) l.tile[cell(x, z)] = TILE_FLOOR;
  Object.assign(currentLocation, {
    level: l,
    monsters: [],
    fovStamp: 12,
    visibleCellStamps: new Uint32Array(CELL_COUNT),
    nextMonsterSequence: 0,
  });
  Object.assign(blaze, { fire: new Float32Array(CELL_COUNT), burning: new Set() });
  adventure.runState = { taken: new Set(), lordsDone: new Set() };
  ui.started = false;
  clock.gameTimeSeconds = 100;
  [player.x, player.z] = cellCenter(cell(2, 6));
  player.eye = 1.62;
});
afterEach(() => {
  for (const [o, saved] of stash) Object.assign(o, saved);
});
function scout(key = 'g') {
  const m = makeMonster({ key, cx: 7, cz: 6, g: 8, lead: true }, keyedRand('test', 647, 7));
  Object.assign(m, { wait: 0, sleep: false, aware: 0, noticed: false, dir: [-1, 0] });
  currentLocation.monsters = [m];
  return m;
}
const step = (m) => {
  withVisualRand(
    () => 0.5,
    () => chooseNext(m),
  );
  const at = cell(m.tx, m.tz);
  expect(canStep(m, at)).toBe(true);
  [m.x, m.z] = cellCenter(at);
  m.cx = m.tx;
  m.cz = m.tz;
  return at;
};
it('階段を閉ざす番人は追跡が終わると壁を回り込み、持ち場の近くで見回る', () => {
  const m = scout();
  const d = walkSteps(m, [l.stairs], CELL_COUNT);
  expect(d[cell(m.cx, m.cz)]).toBe(10);
  for (let i = 9; i >= 4; i--) expect(d[step(m)]).toBe(i);
  const visited = new Set();
  for (let i = 0; i < 50; i++) {
    const c = step(m);
    expect(d[c]).toBeLessThanOrEqual(5);
    visited.add(c);
  }
  expect(visited.size).toBeGreaterThan(1);
});
it('追っている最中と、別の群れには戻り道を強制しない', () => {
  const m = scout();
  m.noticed = true;
  expect(step(m)).toBe(cell(6, 6));
  const other = scout();
  other.g++;
  expect(step(other)).toBe(cell(6, 6));
});
it('階段前の草地の外にいる時も、鉄格子と守りの印は抜けない', () => {
  const m = scout();
  l.gate = { cell: cell(7, 7), o: 0 };
  l.glyph[cell(7, 5)] = 1;
  expect(step(m)).toBe(cell(6, 6));
});
it('飛ぶ番人も迷子にならない。裂け目は越えるが壁は通らない', () => {
  for (let z = 2; z <= 13; z++) l.tile[cell(6, z)] = TILE_CHASM;
  const m = scout('v');
  m.x = 9;
  m.cx = 4;
  const [x, z] = cellCenter(l.stairs);
  let best = Infinity,
    far = 0;
  withVisualRand(keyedRand('flight', 647, 23), () => {
    for (let i = 0; i < 1800; i++) {
      clock.gameTimeSeconds += 1 / 30;
      updateMonster(m, 1 / 30, clock.gameTimeSeconds);
      if (!flyOpen(m.x, m.z)) throw Error('壁');
      const d = Math.hypot(x - m.x, z - m.z);
      best = Math.min(d, best);
      if (i > 900) far = Math.max(far, d);
    }
  });
  expect(best).toBeLessThan(6);
  expect(far).toBeLessThan(13);
});
