import { it, expect, afterEach } from 'vitest';
import { adventure, saved } from '../../src/lib/state.ts';
import { randAt } from '../../src/lib/random.ts';
import { lanternSites } from '../../src/lib/lanterns.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { starPath, starWell } from '../../src/lib/star-well.ts';
import { getLegend, foretold, oracleRows } from '../../src/lib/legend.ts';
import { LEGEND_KINDS, LEGEND_ORDER } from '../../src/lib/names.ts';
import { cellCenter } from '../../src/lib/world.ts';
import { makeHistory } from '../../src/lib/history.ts';
import { PLACES, gen, loadEnv } from './gen-places.ts';

it('神託所は入口から階段を踏まずに泉の縁へ。旧世代の部屋や住人は動かさない', async () => {
  const env = await loadEnv();
  const oracle = PLACES.find((p) => p.inter?.key === 'oracle');
  for (const seed of [202, 641, 2765980093, 3361, 660, 1446167778]) {
    const before = gen(env, seed, oracle, 660, 9).level;
    const cursor = randAt();
    const l = gen(env, seed, oracle, 660, 10).level;
    const seat = l.rooms.find((r) => r.vault?.k === 'oracle').valtar[0];
    const marks = [],
      shafts = [];
    const add = (...args) => marks.push(args);
    starWell(before, seed, add, shafts);
    expect(marks).toHaveLength(0);
    expect(before.ceil[seat]).toBeLessThan(8);
    starWell(l, seed, add, shafts);
    expect(l.ceil[seat]).toBeGreaterThan(11);
    expect(randAt()).toBe(cursor);
    expect(l.spawns).toEqual(before.spawns);
    expect(l.tile).toEqual(before.tile);
    expect(l.items).toEqual(before.items);
    expect(lanternSites(l, 'oracle', seed, 10)).toEqual(lanternSites(before, 'oracle', seed, 9));
    expect(marks.some(([, y]) => y > 7)).toBe(true);
    expect(shafts).toHaveLength(6);
    const reachable = distances(l, l.start, unsafeFloor(l), new Set([l.stairs, l.upstairs]));
    const path = starPath(l, seat);
    expect(path[0]).toBe(l.start);
    expect(path.map((i) => reachable[i])).toEqual(path.map((_, k) => k));
    expect(path).not.toContain(l.stairs);
    const [x, z] = cellCenter(path.at(-1)),
      [sx, sz] = cellCenter(seat);
    expect(Math.hypot(x - sx, z - sz)).toBeLessThan(3.4);
  }
});

const savedLegend = saved.legend;
const previous = { runState: adventure.runState, runSeed: adventure.runSeed, history: adventure.history };
afterEach(() => {
  saved.legend = savedLegend;
  Object.assign(adventure, previous);
});

it('聞いた探索だけ、未入手の秘宝と支道の対応が残る', () => {
  const light = { region: 'oracle', stands: [{ i: 11, light: 'way' }], spent: false };
  Object.assign(adventure, { runSeed: 660, history: makeHistory(660), runState: { lanterns: { o: light } } });
  saved.legend = null;
  const legend = getLegend(),
    key = legend.items.bell.branch;
  expect(foretold(key)).toBeUndefined();
  expect(oracleRows('|')).toEqual([]);
  light.read = true;
  for (const k of LEGEND_ORDER) expect(foretold(legend.items[k].branch)).toEqual(LEGEND_KINDS[k]);
  expect(oracleRows('|')).toHaveLength(4);
  expect(foretold('none')).toBeUndefined();
  legend.have.add('bell');
  expect(foretold(key)).toBeUndefined();
  expect(oracleRows('|').join('')).toContain('入手済み');
  adventure.runState = {};
  expect(oracleRows('|')).toEqual([]);
});
