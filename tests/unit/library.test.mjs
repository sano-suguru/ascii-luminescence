import { expect, it } from 'vitest';
import { libraryIndex, leaves, openBook } from '../../src/lib/library.ts';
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
  expect(index.pages.map(({ cell }) => d[cell]).filter((n) => n % 3 === 0)).toEqual([24, 21, 18, 15, 12, 9, 6, 3]);
  for (const { cell, toward, turn } of index.pages) {
    expect(Math.abs(cell - toward) === 1 || Math.abs(cell - toward) === MAP_WIDTH).toBe(true);
    expect(d[toward]).toBe(d[cell] - 1);
    if (d[cell] % 3) expect(turn).toBe(true);
  }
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
  expect(signs).toEqual(new Set([...index.pages.map((p) => p.cell), ...index.shortcut, ...[...index.doors].flatMap((t) => [t.i, t.j])]));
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

it('罠か陣のない旧データでは案内を控え、情報が戻れば正しく読める', async () => {
  const l = gen(await loadEnv(), 783113301, { depth: 4, realm: { key: 'lab', ret: 5 } }, 202, 6).level;
  for (const key of ['traps', 'teles']) {
    const copy = { ...l };
    delete copy[key];
    expect(libraryIndex(copy)).toEqual({ pages: [], doors: new Set(), shortcut: new Set() });
    copy[key] = l[key];
    expect(libraryIndex(copy).doors.size).toBe(2);
  }
});

it('罠を踏む向きと陣の真上には紙片を置かない。罠を見つけても紙片は動かない', async () => {
  const l = gen(await loadEnv(), 783113301, { depth: 4, realm: { key: 'lab', ret: 5 } }, 202, 6).level;
  const [a, b, c] = libraryIndex(l).pages.filter((p) => !p.turn);
  const traps = [
    { i: a.cell, hidden: true, used: false },
    { i: b.toward, hidden: true, used: false },
  ];
  const t = { ...l, traps: [...l.traps, ...traps], teles: [...l.teles, { a: c.cell, b: a.cell }] };
  const index = libraryIndex(t);
  for (const p of [a, b, c]) expect(index.pages).not.toContainEqual(p);
  for (const trap of traps) {
    trap.used = true;
    trap.hidden = false;
  }
  expect(libraryIndex({ ...t }).pages).toEqual(index.pages);
});
it('開いた本は正面に通り道を残し、低い天井を越えず、近い部屋では幅を抑える', () => {
  const check = (top, distance) => {
    const letters = [];
    const before = randAt();
    openBook({ mark: (...a) => letters.push(a), haze: () => {}, radius: 5.8, top, variant: 1 }, distance);
    expect(randAt()).toEqual(before);
    expect(letters.some((r) => r[3] === 'ᚺ')).toBe(true);
    expect(letters.every(([x, y, z, , size]) => Number.isFinite(x + y + z + size) && y > 2.3 && y <= top && size > 0)).toBe(true);
    expect(letters.length).toBeLessThan(480);
    return Math.max(...letters.map((r) => Math.abs(r[0])));
  };
  expect(check(3.1, 3)).toBeLessThan(check(4.4, 12));
  expect(check(8, 17)).toBeLessThan(5);
});
