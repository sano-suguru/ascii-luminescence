import { afterEach, expect, it } from 'vitest';
import { drawEruptions, hotFloor, ventHeat, VENT_WARNING } from '../../src/lib/eruptions.ts';
import { firstEruption } from '../../src/lib/craters.ts';
import { keyedRand, randAt, seedRand } from '../../src/lib/random.ts';
import { currentLocation, player, renderCounts } from '../../src/lib/state.ts';
import { glyphPositions, glyphColors } from '../../src/lib/particles.ts';
import { CELL_COUNT, cellCenter, MAP_WIDTH as W, LQ_LAVA } from '../../src/lib/world.ts';
import { approach } from '../../tools/scene-path.mjs';
import { searchJourney } from '../../tools/scene-find.mjs';
import { CALM } from '../../src/lib/calm.ts';

const saved = [{ ...currentLocation }, { ...player }, { ...renderCounts }, { ...CALM }];
afterEach(() => [currentLocation, player, renderCounts, CALM].forEach((v, i) => Object.assign(v, saved[i])));
const src = 7 * W + 14,
  order = [src, src + W, src + 1, src - W];
const event = { type: 'erupt', state: 0, k: 0, order, src, t: 1 };
function cracks(patch) {
  const out = new Map();
  hotFloor({ ...event, ...patch }, (i, v) => out.set(i, v));
  return out;
}
it('初回の噴火時刻と火口をねらう場面指定で、階の乱数の順は変えない', () => {
  for (const seed of [6, 202, 641, 93406]) {
    const [f] = searchJourney(seed)({ realm: 'volcano' }, 'crater:2', 4);
    const { cell, at, flood } = f.hit;
    seedRand(42);
    const old = randAt();
    expect(firstEruption(f.floorSeed, cell)).toBe(8 + keyedRand('first eruption', f.floorSeed, cell)() * 14);
    expect(firstEruption(f.floorSeed, cell)).toBe(at);
    expect(old).toBe(randAt());
    expect(flood).toContain(cell);
  }
});
it('実際に流れてくる順に明るくなり、あふれた床を消し、後回しになった床は残す', () => {
  expect(cracks({ t: VENT_WARNING }).size).toBe(0);
  expect(cracks({ t: 2 }).get(src)).toBeLessThan(cracks({ t: 1 }).get(src));
  expect(cracks({ t: 1 }).get(src)).toBeGreaterThan(cracks({ t: 1 }).get(src - W));
  const retry = [src + W],
    wait = [src];
  const next = cracks({ state: 1, t: 0.1, k: 3, retry, wait });
  expect([...next.keys()]).toEqual([src - W, src + W, src]);
  expect([...cracks({ state: 2, k: 4, retry, wait }).keys()]).toEqual(wait);
  expect(cracks({ state: 3, t: 0, wait }).size).toBe(0);
  expect([
    ventHeat({ ...event, t: 3 }),
    ventHeat({ ...event, state: 1 }),
    ventHeat({ ...event, state: 2, t: 0 }),
    ventHeat({ ...event, state: 3 }),
  ]).toEqual([0, 1, 0, 0]);
});
it.each([0, 2])('見えない割れ目を描かず、火柱は頭より高く天井より下。点滅軽減 %i', (calm) => {
  CALM.lv = calm;
  const l = { erupts: [event], ceil: new Float32Array(CELL_COUNT).fill(6), liquid: new Uint8Array(CELL_COUNT) };
  const stamps = new Int32Array(CELL_COUNT);
  Object.assign(currentLocation, { events: [event], level: l, visibleCellStamps: stamps, fovStamp: 3 });
  [player.x, player.z] = cellCenter(src + 3);
  const show = (t) => {
    renderCounts.dynamicGlyphCount = 0;
    drawEruptions(t);
    return renderCounts.dynamicGlyphCount;
  };
  seedRand(849);
  const at = randAt();
  expect(show(0)).toBe(0);
  stamps[src + W] = 3;
  expect(show(1)).toBe(3);
  l.liquid[src + W] = LQ_LAVA;
  expect(show(1)).toBe(0);
  stamps[src] = 3;
  for (let k = 0; k < 20; k++) {
    const n = show(k / 12);
    expect(n).toBeGreaterThan(30);
    expect(n).toBeLessThanOrEqual(75);
    for (let j = 0; j < n; j++) {
      const y = glyphPositions[3 * j + 1];
      if (y >= 0.3 && (y < 2.4 || y > 5.55)) throw Error('狙う高さに火の粉');
      if (!(glyphColors[3 * j] >= 0 && glyphColors[3 * j] <= 3.5)) throw Error('強すぎる光');
    }
  }
  expect(randAt()).toBe(at);
});
it('撮影中に溶岩の下になるマスを足場に選ばない', () => {
  const frame = { cell: 40, flood: [4, 40, 76, 36, 44] };
  const cell = (i) => ({ x: (i % 9) * 2 + 1, z: Math.floor(i / 9) * 2 + 1, floor: true });
  const [x, z] = approach('crater', frame, 9, 9, cell);
  expect(frame.flood).not.toContain(Math.floor(x / 2) + 9 * Math.floor(z / 2));
});
