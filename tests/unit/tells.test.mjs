import { it, expect, beforeEach, afterEach } from 'vitest';
import { currentLocation, player, fight, blaze, graphics, renderCounts } from '../../src/lib/state.ts';
import { CELL, CELL_COUNT, MAP_WIDTH, TILE_FLOOR, TILE_WALL, SF_FOLIAGE, LQ_WATER, cellCenter } from '../../src/lib/world.ts';
import { MOVES } from '../../src/lib/moves.ts';
import { drawActs } from '../../src/lib/acts.ts';
import { glyphParams, glyphPositions } from '../../src/lib/particles.ts';
import { G_DISC, glyphIndex } from '../../src/lib/glyphs.ts';
import { danger, drawTell } from '../../src/lib/tells.ts';
import { screened } from '../../src/lib/cover.ts';
import { computeFOV } from '../../src/lib/levels.ts';

const pc = 10 * MAP_WIDTH + 6;
let previous;
beforeEach(() => {
  previous = [currentLocation, player, fight, blaze, graphics, renderCounts].map((where) => [where, { ...where }]);
  [player.x, player.z] = cellCenter(pc);
  player.eye = 1.6;
  Object.assign(currentLocation, {
    level: {
      tile: new Uint8Array(CELL_COUNT).fill(TILE_FLOOR),
      ceil: new Uint8Array(CELL_COUNT).fill(5),
      doorAt: new Int16Array(CELL_COUNT).fill(-1),
      bridge: new Uint8Array(CELL_COUNT),
      liquid: new Uint8Array(CELL_COUNT),
      surface: new Uint8Array(CELL_COUNT),
    },
    monsters: [],
    visibleCellStamps: new Uint32Array(CELL_COUNT),
    fovStamp: 0,
    explored: new Uint8Array(CELL_COUNT),
  });
  Object.assign(blaze, { burnt: new Uint8Array(CELL_COUNT), cellFlag: new Uint8Array(CELL_COUNT) });
  fight.foeShots = [];
  computeFOV();
});
afterEach(() => {
  for (const [where, old] of previous) Object.assign(where, old);
});
function enemy(i) {
  const [x, z] = cellCenter(i);
  const m = { ty: { scale: 1 }, cx: i % MAP_WIDTH, cz: Math.floor(i / MAP_WIDTH), x, z, wind: 0.67, noticed: true, visible: true };
  currentLocation.monsters.push(m);
  return m;
}
it('発見と区別して、近接の予兆は >!< が閉じ、射撃は (!) に変わる。隠れると印も消える', () => {
  const m = enemy(pc + 2);
  graphics.camera = { position: { x: player.x, y: 1.6, z: player.z } };
  player.pitch = player.yaw = 0;
  function mark() {
    renderCounts.dynamicGlyphCount = 0;
    drawTell(m, 1.7);
    return Array.from({ length: renderCounts.dynamicGlyphCount }, (_, i) => glyphParams[i * 4]);
  }
  expect(mark()).toEqual([glyphIndex('!'), G_DISC, glyphIndex('>'), glyphIndex('<')]);
  const gap = () => Math.abs(glyphPositions[8] - glyphPositions[11]);
  const start = gap();
  m.wind = 0.03;
  mark();
  expect(gap()).toBeLessThan(start);
  m.charge = 0.2;
  expect(mark().slice(2)).toEqual([glyphIndex('('), glyphIndex(')')]);
  m.visible = false;
  expect(mark()).toEqual([]);
  m.wind = m.charge = 0;
  m.visible = true;
  expect(mark()).toEqual([]);
});
it('近接は当たる距離だけ。隠れた相手、化けた敵、倒れた敵と、溜めの止まった敵は含めない', () => {
  const m = enemy(pc + 1);
  expect(danger()).toBe(Infinity);
  m.x -= 0.5;
  expect(danger()).toBe(m.wind);
  for (const field of [
    { visible: false },
    { dead: true },
    { hidden: true },
    { down: 0 },
    { drawHide: true },
    { noticed: false },
    { wind: 0 },
  ]) {
    currentLocation.monsters = [{ ...m, ...field }];
    expect(danger()).toBe(Infinity);
  }
});
it('技の範囲から出た瞬間、または放った直後に消える。まだ範囲の出ていない分は数えない', () => {
  const m = enemy(pc - MAP_WIDTH);
  const zone = { x: m.x, z: m.z, yaw: 0, left: 0.4, delay: 0 };
  m.act = { phase: 'tell', mv: MOVES.k[0], zones: [{ ...zone, delay: 0.1, left: 0.14 }, zone] };
  expect(danger()).toBe(0.4);
  player.x += 0.41;
  expect(danger()).toBe(Infinity);
  player.x = m.x;
  zone.left = 0;
  expect(danger()).toBe(Infinity);
});
it('大波の字は届く水にだけ立つ。岸・橋・範囲外や壁の向こうに漏らさず、敵を隠したら消す', () => {
  const m = enemy(pc + 2),
    l = currentLocation.level;
  graphics.camera = { position: { x: player.x, y: 1.6, z: player.z } };
  m.act = { phase: 'tell', mv: MOVES['lord:K'].find((v) => v.shape?.t === 'wet'), zones: [{ x: m.x, z: m.z, yaw: 0, left: 1, delay: 0 }] };
  const marks = () => {
    renderCounts.dynamicGlyphCount = 0;
    drawActs(0);
    return [
      ...new Set(
        Array.from(
          { length: renderCounts.dynamicGlyphCount },
          (_, i) => Math.floor(glyphPositions[3 * i + 2] / CELL) * MAP_WIDTH + Math.floor(glyphPositions[3 * i] / CELL),
        ),
      ),
    ];
  };
  expect(marks()).toEqual([]);
  for (const i of [pc, pc + 1, pc + 10, pc + 3]) l.liquid[i] = LQ_WATER;
  l.bridge[pc + 1] = 1;
  expect(marks()).toEqual([pc, pc + 3]);
  l.tile[pc + 1] = TILE_WALL;
  expect(marks()).toEqual([pc + 3]);
  m.visible = false;
  expect(marks()).toEqual([]);
});
it('水面を伝う攻撃は、橋の上なら消える。草の裏から届く危険は足元だけで、壁越しには届かない', () => {
  const m = enemy(pc + 3),
    l = currentLocation.level;
  m.visible = false;
  l.surface[pc + 2] = SF_FOLIAGE;
  computeFOV();
  expect(screened(m)).toBe(true);
  m.act = { phase: 'tell', mv: { shape: { t: 'wet', r: 8 } }, zones: [{ x: m.x, z: m.z, yaw: 0, left: 0.4, delay: 0 }] };
  expect(danger()).toBe(Infinity);
  l.liquid[pc] = LQ_WATER;
  expect(danger()).toBe(0.4);
  l.bridge[pc] = 1;
  expect(danger()).toBe(Infinity);
  l.bridge[pc] = 0;
  l.tile[pc + 1] = TILE_WALL;
  expect(danger()).toBe(Infinity);
});
it('画面外からでも当たる弾だけを数え、跳ね返した弾、通り過ぎる弾、壁の裏の弾は除く', () => {
  const s = { x: player.x, z: player.z + 4, y: player.eye - 0.45, vx: 0, vy: 0, vz: -10, t: 0.3 };
  fight.foeShots = [s];
  expect(danger()).toBe(0.4);
  for (const patch of [{ vz: 10 }, { vz: -5 }, { x: s.x + 0.6 }, { back: true }, { dodged: true }, { t: 2.9 }]) {
    fight.foeShots = [{ ...s, ...patch }];
    expect(danger()).toBe(Infinity);
  }
  fight.foeShots = [s];
  currentLocation.level.tile[pc + MAP_WIDTH] = TILE_WALL;
  expect(danger()).toBe(Infinity);
});
it('28 m の境を越えた遠景も、間の草や壁で隠れる。近い亡霊の揺らぎは壁を越えない', () => {
  const ghost = enemy(pc + 3);
  ghost.ty.invisible = true;
  const far = enemy(pc + 19),
    near = enemy(pc + 15);
  for (const m of [far, near, ghost]) {
    m.visible = false;
    expect(screened(m)).toBe(false);
  }
  currentLocation.level.surface[pc + 1] = SF_FOLIAGE;
  computeFOV();
  for (const m of [far, near, ghost]) expect(screened(m)).toBe(true);
  currentLocation.level.surface[pc + 1] = 0;
  currentLocation.level.tile[pc + 1] = TILE_WALL;
  computeFOV();
  for (const m of [far, near, ghost]) expect(screened(m)).toBe(true);
});
