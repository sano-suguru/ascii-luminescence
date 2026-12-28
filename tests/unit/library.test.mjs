import { expect, it } from 'vitest';
import { libraryIndex, leaves } from '../../src/lib/library.ts';
import { randAt } from '../../src/lib/random.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { CELL, MAP_WIDTH, TILE_FLOOR } from '../../src/lib/world.ts';
import { gen, loadEnv } from './gen-places.ts';

it.each([
  [672, 2356972631, 12, 2, 3],
  [659, 2980387676, 4, 1, 3],
  [202, 783113301, 4, 2, 1],
])('研究所の紙片は階段へ続き、本の印は最後の扉と十分短い近道だけに付く（%i）', async (run, seed, depth, doorCount, shortcuts) => {
  const l = gen(await loadEnv(), seed, { depth, realm: { key: 'lab', ret: depth + 1 } }, run, 6).level;
  const before = randAt(),
    initial = l.tile.slice(),
    blocked = unsafeFloor(l);
  if (l.upstairs >= 0) blocked.add(l.upstairs);
  if (l.gate) blocked.add(l.gate.cell);
  const d = distances(l, l.stairs, blocked);
  const index = libraryIndex(l);
  expect(index.pages.map((c) => d[c])).toEqual([24, 21, 18, 15, 12, 9, 6, 3]);
  expect(index.doors.size).toBe(doorCount);
  for (const door of index.doors) {
    expect(l.doors).toContain(door);
    expect(Math.max(d[door.i], d[door.j])).toBeLessThanOrEqual(24);
    expect(Math.abs(d[door.i] - d[door.j])).toBe(1);
  }
  expect(index.shortcut.size).toBe(shortcuts);
  for (const { a, b } of l.teles) {
    expect(index.shortcut.has(a)).toBe(d[b] >= 0 && d[a] - d[b] >= 10);
    expect(index.shortcut.has(b)).toBe(d[a] >= 0 && d[b] - d[a] >= 10);
  }
  const signs = new Set();
  leaves(l, (x, y, z, _yaw, _size, _ch, _color, _glow, ref) => {
    expect(Math.floor(x / CELL) + Math.floor(z / CELL) * MAP_WIDTH).toBe(ref);
    expect(l.tile[ref]).toBe(TILE_FLOOR);
    expect(y > 0 && y < l.ceil[ref]).toBe(true);
    signs.add(ref);
  });
  expect(signs).toEqual(new Set([...index.pages, ...index.shortcut, ...[...index.doors].flatMap((t) => [t.i, t.j])]));
  expect(libraryIndex(l)).toBe(index);
  expect(randAt()).toEqual(before);
  expect(l.tile).toEqual(initial);
});
it('石の迷宮や氷の洞窟には本の印を置かない', async () => {
  const env = await loadEnv();
  for (const place of [{ depth: 1 }, { depth: 4, realm: { key: 'ice', ret: 5 } }]) {
    const l = gen(env, 123, place, 202, 6).level;
    expect(libraryIndex(l)).toEqual({ pages: [], doors: new Set(), shortcut: new Set() });
  }
});
