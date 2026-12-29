import { beforeEach, it, expect } from 'vitest';
import { drawDoors, drawFixtures, drawWebs } from '../../src/lib/fixtures.ts';
import { glyphColors, glyphParams, glyphPositions } from '../../src/lib/particles.ts';
import { currentLocation, player, renderCounts } from '../../src/lib/state.ts';
import { CELL_COUNT, MAP_WIDTH as W } from '../../src/lib/world.ts';

const i = 3 * W + 3;
beforeEach(() => {
  currentLocation.level = {
    ceil: new Float32Array(CELL_COUNT).fill(3.2),
    cellLI: new Int16Array(CELL_COUNT * 3).fill(-1),
    lights: [{ f: 1, y: 1.95 }],
    doors: [],
    webs: [],
  };
  currentLocation.monsters = [];
  Object.assign(player, { x: 7, eye: 1.62, z: 7 });
});

function capture(draw) {
  renderCounts.dynamicGlyphCount = 0;
  draw();
  return Array.from({ length: renderCounts.dynamicGlyphCount }, (_, n) => ({
    x: glyphPositions[n * 3],
    y: glyphPositions[n * 3 + 1],
    z: glyphPositions[n * 3 + 2],
    ch: glyphParams[n * 4],
    size: glyphParams[n * 4 + 1],
    light: glyphColors[n * 3],
  }));
}

it('開いた扉の端を通っても、近い字だけが縮む。閉じている間は板に隙間を開けない', () => {
  const d = { bx: 7, bz: 7, i, j: i + W, yaw: 0, o: 1, creaked: true };
  currentLocation.level.doors.push(d);
  const draw = () => capture(() => drawDoors(0, 0));
  player.x = 14;
  const far = draw();
  const nearest = far.find((g) => g.z < 5.4 && Math.abs(g.y - player.eye) < 0.15);
  Object.assign(player, { x: nearest.x, z: nearest.z + 0.11 });
  const close = draw();
  expect(close.length).toBe(far.length);
  expect(close.some((g) => g.size < 0.04)).toBe(true);
  expect(close.some((g) => g.size > 0.33)).toBe(true);
  expect(close.map(({ x, y, z, ch }) => [x, y, z, ch])).toEqual(far.map(({ x, y, z, ch }) => [x, y, z, ch]));
  Object.assign(player, { x: 7, z: 7 });
  for (const open of [0, 0.36, 0.5]) {
    d.o = open;
    expect(draw().map((g) => g.size)).toEqual(far.map((g) => g.size));
    expect(d.o).toBe(open);
  }
});

it('天井の低い所で結晶の一番下の星が目の高さを通る。頭上と遠くの星は残る', () => {
  currentLocation.fixtures = [{ type: 'crystal', li: 0, x: 7, z: 7, col: [1, 1, 1], ph: 0, acc: 0 }];
  const draw = () => capture(() => drawFixtures(0, 0));
  player.x = 7.1;
  const close = draw();
  const low = close.reduce((a, b) => (a.y < b.y ? a : b)),
    high = close.reduce((a, b) => (a.y > b.y ? a : b));
  expect(low.size).toBeLessThan(0.025);
  expect(high.size).toBeGreaterThan(0.1);
  expect(high.light).toBeGreaterThan(low.light);
  player.x = 13;
  const far = draw();
  expect(far).toHaveLength(close.length);
  expect(far.reduce((a, b) => (a.y < b.y ? a : b)).size).toBeCloseTo(0.26);
});

it('絡んだ糸の近くでも足場を隠さない。巣は震え続ける', () => {
  const web = { i, ax: 0, shake: 1 };
  currentLocation.level.webs.push(web);
  const glyphs = capture(() => drawWebs(0));
  expect(glyphs.some((g) => g.size < 0.01)).toBe(true);
  expect(glyphs.some((g) => g.size > 0.18)).toBe(true);
  expect(web.shake).toBeCloseTo(1 - 1 / 60);
  expect(web.gone).toBeUndefined();
});
