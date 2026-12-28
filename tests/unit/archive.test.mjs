import { expect, it } from 'vitest';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { archiveShelf } from '../../src/lib/library.ts';
import { generate, levelSeed } from '../../src/lib/levels.ts';
import { randAt, seedRand } from '../../src/lib/random.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { adventure, currentLocation, gear } from '../../src/lib/state.ts';
import { MAP_WIDTH as W, TILE_WALL, TILE_FLOOR } from '../../src/lib/world.ts';

function lab(seed, depth, layout) {
  adventure.runSeed = seed;
  adventure.runState = { layout, taken: new Set(), lordsDone: new Set() };
  Object.assign(currentLocation, { depth, branch: null, inter: null, realm: { key: 'lab', ret: depth + 1 } });
  seedRand(seed);
  gear.runeUid = 17;
  const l = generate(levelSeed(), depth);
  currentLocation.level = l;
  placeRunesForLevel();
  return l;
}

it.each([
  [649, 11],
  [672, 12],
  [659, 4],
  [202, 4],
  [83781, 4],
])('書庫に道を足しても元の道・遺構・降り口と寄り道が残る（%i、深度%i）', (seed, depth) => {
  const before = lab(seed, depth, 6),
    at = randAt(),
    now = lab(seed, depth, 7),
    next = randAt(),
    repeat = lab(seed, depth, 7);
  expect(before.byways?.some((p) => p.kind === 'archive')).not.toBe(true);
  expect(now.byways).toEqual(repeat.byways);
  expect(now.start).toBe(before.start);
  expect(now.stairs).toBe(before.stairs);
  expect(now.refuge).toEqual(before.refuge);
  expect(at).not.toBeNull();
  expect(next).toBe(at);
  for (const k of ['spawns', 'teles', 'traps', 'doors', 'items', 'steles']) expect(now[k]).toEqual(before[k]);
  const p = now.byways.find((p) => p.kind === 'archive');
  const walk = distances(now, now.start, unsafeFloor(now)),
    away = distances(before, before.stairs, unsafeFloor(before));
  const old = distances(now, now.start, new Set([...unsafeFloor(now), ...p.cells]));
  expect(old[now.stairs]).toBeGreaterThan(0);
  expect(old[now.stairs]).toBeGreaterThanOrEqual(walk[now.stairs]);
  expect(walk[now.stairs]).toBeGreaterThanOrEqual(Math.max(32, away[before.start] * 0.6));
  const path = [p.a, ...p.cells, p.b],
    step = path[1] - p.a,
    side = step === 1 ? W : 1;
  expect([1, W]).toContain(step);
  expect(Math.abs(away[p.a] - away[p.b]) - path.length + 1).toBeGreaterThanOrEqual(12);
  for (const [k, i] of path.entries()) {
    expect(i).toBe(p.a + k * step);
    if (step === 1) expect(Math.floor(i / W)).toBe(Math.floor(p.a / W));
    expect(walk[i]).toBeGreaterThan(0);
    expect(now.vaultCell[i] || now.liquid[i] || now.bridge[i]).toBe(0);
    expect(now.tile[i]).toBe(TILE_FLOOR);
    if (i === p.a || i === p.b) continue;
    expect(before.tile[i]).toBe(TILE_WALL);
    expect(now.tile[i + side]).toBe(TILE_WALL);
    expect(now.tile[i - side]).toBe(TILE_WALL);
    expect(now.roomOf[i]).toBe(-1);
  }
});
it('両側から見上げる頁を頭の上に、背表紙を壁際だけに収める', () => {
  const at = randAt();
  for (const count of [1, 2, 3, 14]) {
    const ends = new Set();
    for (let i = 0; i < count; i++) {
      archiveShelf(
        {
          mark: (x, y, z, c, size) => {
            if (
              Math.abs(x) > 0.95 ||
              Math.abs(z) > 0.95 ||
              y - size / 2 < 0 ||
              y + size / 2 > 4.2 ||
              (Math.abs(x) < 0.79 && y - size / 2 < 2.28)
            )
              throw Error('通路・頭上の余白がない');
            if (x === 0 && c === 'I' && z) ends.add(Math.sign(z));
          },
        },
        i,
        count,
      );
    }
    expect(ends).toEqual(new Set([-1, 1]));
  }
  expect(randAt()).toBe(at);
});
