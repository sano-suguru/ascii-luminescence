import { expect, it } from 'vitest';
import { adventure, currentLocation } from '../../src/lib/state.ts';
import { generate, levelSeed, setupFinal } from '../../src/lib/levels.ts';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { lanternSites } from '../../src/lib/lanterns.ts';
import { throneCell } from '../../src/lib/landmarks.ts';
import { aisleLights } from '../../src/lib/aisle-lights.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { MAP_WIDTH as W, TILE_FLOOR, FINAL_DEPTH, CURRENT_LAYOUT } from '../../src/lib/world.ts';

function arrive(seed, layout, depth = FINAL_DEPTH) {
  adventure.runSeed = seed;
  adventure.runState = { taken: new Set(), lordsDone: new Set(), layout };
  Object.assign(currentLocation, { depth, inter: null, branch: null, realm: null, monsters: [] });
  const l = generate(levelSeed(), depth);
  currentLocation.level = l;
  return l;
}

it.each([
  [6, 'star'],
  [202, 'wheel'],
  [12087, 'cross'],
  [12227, 'wheel'],
  [12316, 'cross'],
  [12485, 'cross'],
  [12849, 'cross'],
  [12909, 'cross'],
])('王座 %i・%s の上で横に転がれ、最初の橋から追っても冠の下に着く', (seed, form) => {
  const l = arrive(seed, 4);
  const { center, path, built } = l.dais;
  expect(l.dais.form).toBe(form);
  placeRunesForLevel();
  setupFinal();
  expect(currentLocation.finalEncounter.c0).toBe(center);
  const d = distances(l, l.start, unsafeFloor(l));
  expect(d[center]).toBeGreaterThanOrEqual(8);
  expect(l.ceil[center]).toBeGreaterThanOrEqual(13);
  expect(path[0]).toBe(l.start);
  expect(path.at(-1)).toBe(center);
  expect(built.every((i) => d[i] >= 0 && !l.rooms.some((r) => r.chasm.includes(i)))).toBe(true);
  const lamps = lanternSites(l, 'throne', levelSeed()).stands;
  expect(lamps.length).toBeGreaterThan(0);
  expect(lamps.every((s) => s.i !== center && d[s.i] > 0)).toBe(true);
  const threatened = new Set(l.traps.flatMap((t) => [t.i, ...(t.order ?? [])]));
  expect(path.every((i) => !threatened.has(i))).toBe(true);
  let line = 0;
  for (const [j, i] of path.entries()) {
    expect(d[i]).toBeGreaterThanOrEqual(0);
    if (j) expect([1, W]).toContain(Math.abs(path[j - 1] - i));
    line = l.bridge[i] ? line + 1 : 0;
    expect(line).toBeLessThan(5);
  }
  for (let x = -2; x <= 2; x++)
    for (let z = -2; z <= 2; z++) {
      const i = center + x + z * W;
      expect(l.tile[i]).toBe(TILE_FLOOR);
      expect(threatened.has(i)).toBe(false);
      expect(l.bridge[i] || l.liquid[i] || l.solid.has(i)).toBe(false);
    }
});

it.each([14191, 14196])('王の立つマスに祭壇や石碑が重ならない　%i', (seed) => {
  const l = arrive(seed, 4);
  placeRunesForLevel();
  const c = l.dais.center;
  expect(l.items.some((it) => it.i === c)).toBe(false);
  expect(l.steles.some((s) => s.i === c)).toBe(false);
});

it('古い旅の王座は元の場所に保つ。深淵の手前には現れない', () => {
  for (const layout of [0, 1, 2, 3]) {
    const old = arrive(12227, layout);
    expect(old.dais).toBeUndefined();
    expect(throneCell(old)).toBe(old.start);
  }
  expect(arrive(12227, 4, FINAL_DEPTH - 1).dais).toBeUndefined();
});

// 三つの灯は戦闘中も足元を通り、見通せない王自身を指すことはない。
it.each([6, 202, 1426384483, 3374441622])('曲がり角で光が足場を外れず、途切れずに流れる　%i', (seed) => {
  const l = arrive(seed, CURRENT_LAYOUT);
  const { path } = l.dais;
  const tiles = new Set(path);
  const found = [new Set(), new Set(), new Set()];
  let last = new Map(),
    peak = 0,
    high = 0,
    off = 0,
    jumps = 0;
  for (let f = 0; f <= 135; f++) {
    const now = new Map();
    let count = 0;
    aisleLights(path, f / 30, (x, y, z, j, tail, fade) => {
      const i = Math.floor(x / 2) + W * Math.floor(z / 2);
      if (!tiles.has(i) || l.tile[i] !== TILE_FLOOR || !(fade >= 0 && fade <= 1)) off++;
      high = Math.max(high, y);
      if (!tail) {
        found[j].add(i);
        const key = j + ':' + Math.round((path.indexOf(i) - (f / 30) * 1.7 + j * 0.69) / 7);
        const prior = last.get(key);
        if (prior && Math.hypot(x - prior.x, z - prior.z) > 0.25) jumps++;
        now.set(key, { x, z });
      }
      count++;
    });
    last = now;
    peak = Math.max(peak, count);
  }
  expect(off).toBe(0);
  expect(jumps).toBe(0);
  expect(high).toBeLessThan(0.7);
  expect(peak).toBeLessThanOrEqual(72);
  for (const seen of found) expect(path.slice(1, -2).every((i) => seen.has(i))).toBe(true);
});
