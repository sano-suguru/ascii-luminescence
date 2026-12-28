import { expect, it } from 'vitest';
import { searchJourney } from '../../tools/scene-find.mjs';
import { currentLocation } from '../../src/lib/state.ts';
import { randAt } from '../../src/lib/random.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { lanternSites } from '../../src/lib/lanterns.ts';
import { trades, workshops, bearing } from '../../src/lib/workshops.ts';
import { TILE_WALL, TILE_FLOOR, cellCenter, CELL_COUNT, MAP_WIDTH as W } from '../../src/lib/world.ts';
import { EN } from '../../src/lib/lang/en.ts';
import { PLACES, gen, loadEnv } from './gen-places.ts';

it('店の正面と住人を動かさず、横丁は両端の乾いた通りをつなぐ。昔の町には開けない', async () => {
  const env = await loadEnv(),
    town = PLACES.find((p) => p.inter?.key === 'town');
  const turn = new Set();
  for (const found of [6, 202, 672, 95466]) {
    const old = [...searchJourney(found)({ inter: 'town' }, 'shop:bridge')][0];
    expect(old.hit.kind).toBe('bridge');
    const l = currentLocation.level;
    const entrances = l.porticos.flatMap(({ a, b }) => [a, b]);
    expect(entrances).not.toContain(l.lanterns.sign);
    expect(entrances).not.toContain(l.lanterns.stands[0].i);
  }
  for (const seed of [6, 202, 641, 672, 284943603, 4096282229]) {
    const old = gen(env, seed, town, 672, 8).level;
    const after = randAt();
    const l = gen(env, seed, town, 672).level;
    expect(randAt()).toEqual(after);
    expect(old.porticos).toBeUndefined();
    expect(l.spawns).toEqual(old.spawns);
    expect(lanternSites(l, 'town', seed, 9)).toEqual(lanternSites(old, 'town', seed, 8));
    expect(workshops(l, 672)).toEqual(workshops(old, 672));
    expect(l.porticos.length).toBeGreaterThan(1);
    expect(l.floorCount).toBe(old.floorCount + l.porticos.length * 2);
    const blocked = new Set([l.stairs, ...unsafeFloor(l)]);
    const from = distances(l, l.start, blocked);
    expect(distances(l, l.start, new Set())[l.stairs]).toBeGreaterThan(0);
    for (const { a, b, step } of l.porticos) {
      turn.add(step);
      expect([old.tile[a], old.tile[b]]).toEqual([TILE_WALL, TILE_WALL]);
      for (let i = a - step; i <= b + step; i += step) {
        expect(from[i]).toBeGreaterThan(0);
        expect(l.tile[i]).toBe(TILE_FLOOR);
        expect(l.liquid[i]).toBe(0);
        expect(l.solid.has(i)).toBe(false);
        expect(l.traps.some((t) => t.i === i)).toBe(false);
      }
      const across = (town) => distances(town, a - step, blocked)[b + step];
      expect(across(l)).toBe((b - a) / step + 2);
      expect(across(old)).toBeGreaterThan(across(l));
    }
  }
  expect(turn).toEqual(new Set([1, W]));
});

const empty = () => new Uint8Array(CELL_COUNT);

it('三軒の看板から仕事台に踏み込める。地図・進行の乱数は使わない', async () => {
  const env = await loadEnv();
  const floor = PLACES.find((p) => p.inter?.key === 'town');
  const patterns = new Set();
  for (const n of [6, 202, 641, 646, 672, 71011, 71101]) {
    const l = gen(env, n, floor).level,
      at = randAt();
    const walk = distances(l, l.start, new Set([l.stairs, ...unsafeFloor(l)]));
    const stalls = workshops(l, n);
    expect(stalls.map((s) => s.kind).sort()).toEqual(['book', 'bridge', 'wick']);
    expect(workshops(l, n)).toBe(stalls);
    expect(workshops(structuredClone(l), n)).toEqual(stalls);
    for (const { kind, door, cell, street } of stalls) {
      expect(cell + street).toBe(door * 2);
      expect([1, W]).toContain(Math.abs(door - cell));
      expect([door, cell, street].every((i) => walk[i] > 0)).toBe(true);
      const [x, z] = cellCenter(street);
      expect(bearing(l, n, [], [], empty(), x, z)).toEqual({ cell: door, kind });
      expect(bearing(l, n, ['book', 'bridge', 'wick'], [], empty(), x, z)).toBeUndefined();
      expect(EN[trades[kind].hint]).toBeTruthy();
      expect(EN[trades[kind].name]).toBeTruthy();
    }
    patterns.add(stalls.map((s) => s.kind).join());
    expect(randAt()).toBe(at);
  }
  expect(patterns.size).toBeGreaterThan(1);
});

it('古い階で品物や罠の表がなくても調べられる。復元前に配置を確定しない', async () => {
  const env = await loadEnv();
  const l = gen(
    env,
    672,
    PLACES.find((p) => p.inter?.key === 'town'),
  ).level;
  const { items, traps } = l;
  l.items = l.traps = undefined;
  expect(workshops(l, 672)).toEqual([]);
  Object.assign(l, { items, traps });
  expect(workshops(l, 672)).toHaveLength(3);
});

it('工房への道と仕事台に看板や灯籠が重ならない。検索結果から各店に入れる', () => {
  for (const seed of [71021, 71035, 71070, 71684, 72112, 72288, 72357]) {
    const hits = Object.keys(trades).map((kind) => [...searchJourney(seed)({ inter: 'town' }, 'shop:' + kind)][0].hit);
    const l = currentLocation.level;
    expect(hits).toEqual(expect.arrayContaining(workshops(l, seed)));
    const taken = new Set([l.lanterns.sign, ...l.lanterns.stands.map((s) => s.i)]);
    for (const { cell, door, street } of hits) expect([cell, door, street].some((i) => taken.has(i) || l.fixCell.has(i))).toBe(false);
  }
});

it('近道・灯籠・拓本のうち、道具を受け取ったものを近い順に一つだけ教える', () => {
  const i = 4 * W + 8,
    l = {
      stratum: { k: 'maze' },
      rooms: [],
      refuge: { center: i + 6, kind: 'well' },
      byways: [{ a: i + 1, b: i + 11 }],
      lanterns: { stands: [{ i: i + 3 }] },
    };
  const position = cellCenter(i),
    seen = empty(),
    items = Object.keys(trades);
  const find = (known, rubbings = []) => bearing(l, 47, known, rubbings, seen, ...position);
  expect(find([])).toBeUndefined();
  expect(find(['book'])).toEqual({ kind: 'book', cell: i + 6 });
  expect(find(items)).toEqual({ kind: 'bridge', cell: i + 1 });
  seen[i + 11] = 1;
  expect(find(items)).toEqual({ kind: 'wick', cell: i + 3 });
  l.lanterns.chosen = 'stone';
  expect(find(items)).toEqual({ kind: 'book', cell: i + 6 });
  expect(find(items, ['well'])).toBeUndefined();
  l.rooms = [{ cy: 4, cx: 16, court: { kind: 'watch' } }];
  expect(find(items, ['well'])).toEqual({ kind: 'book', cell: i + 8 });
  expect(bearing(l, 47, items, [], seen, 92, 89)).toBeUndefined();
});
