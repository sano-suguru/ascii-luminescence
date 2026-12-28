import { expect, it } from 'vitest';
import { adventure, currentLocation } from '../../src/lib/state.ts';
import { generate, levelSeed, setupFinal } from '../../src/lib/levels.ts';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { lanternSites } from '../../src/lib/lanterns.ts';
import { throneCell } from '../../src/lib/landmarks.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { MAP_WIDTH as W, TILE_FLOOR, FINAL_DEPTH } from '../../src/lib/world.ts';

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
