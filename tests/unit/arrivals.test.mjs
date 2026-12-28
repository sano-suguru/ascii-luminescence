import { expect, it } from 'vitest';
import { adventure, currentLocation, saved } from '../../src/lib/state.ts';
import { generate, levelSeed, openLostBranch } from '../../src/lib/levels.ts';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { lanternSites } from '../../src/lib/lanterns.ts';
import { solidAt } from '../../src/lib/player.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { CELL, MAP_WIDTH as W, PLAYER_RADIUS, LQ_DEEP, cellCenter } from '../../src/lib/world.ts';

function arrive(seed, depth, key, layout = 4, lvl = 2) {
  saved.legend = null;
  adventure.runSeed = seed;
  adventure.runState = { taken: new Set(), lordsDone: new Set(), layout, startChosen: true, altar1: true };
  const branch = key ? { key, lvl, len: 2, ret: depth + 1 } : null;
  Object.assign(currentLocation, { depth, branch, realm: null, inter: null });
  currentLocation.level = generate(levelSeed(), depth);
  openLostBranch();
  placeRunesForLevel();
  return currentLocation.level;
}

function firstSteps(l) {
  const closed = unsafeFloor(l);
  for (const i of [l.stairs, l.upstairs, l.portal?.cell, l.bstairs?.cell, l.gate?.cell]) if (i >= 0) closed.add(i);
  return distances(l, l.start, closed);
}

it.each([
  [24506, 8, 'snake'],
  [24582, 9, 'snake'],
  [24508, 4, 'lair'],
  [24575, 13],
  [24501, 1],
])('入口の向きに、上り階段を踏まず歩ける（%i 深さ%i）', (seed, depth, key) => {
  const l = arrive(seed, depth, key);
  const [x, z] = cellCenter(l.start);
  for (let d = 0.1; d <= 6; d += 0.1) {
    const a = x - d * Math.sin(l.startYaw),
      b = z - d * Math.cos(l.startYaw);
    expect(solidAt(a, b, PLAYER_RADIUS)).toBe(false);
    expect(Math.floor(a / CELL) + Math.floor(b / CELL) * W).not.toBe(l.upstairs);
  }
});

it('巣の入口が突き当たりでも、帰りの階段を踏まずに先へ歩ける', () => {
  const l = arrive(32453, 7, 'nest', 4, 1);
  const d = firstSteps(l);
  expect(d[l.gate.lever]).toBeGreaterThan(0);
  const lamps = lanternSites(l, 'nest', levelSeed());
  expect(lamps.stands.length).toBeGreaterThan(0);
  const [x, z] = cellCenter(l.start);
  for (let t = 0.1; t < 6; t += 0.1) {
    const a = x - t * Math.sin(l.startYaw),
      b = z - t * Math.cos(l.startYaw);
    expect(solidAt(a, b, PLAYER_RADIUS)).toBe(false);
    expect(Math.floor(a / CELL) + Math.floor(b / CELL) * W).not.toBe(l.upstairs);
  }
});

it('溶岩の中の島で下り階段が隣の泉をふさがない', () => {
  const l = arrive(32501, 11);
  const d = firstSteps(l);
  expect(l.items.some((o) => o.kind === 'spring')).toBe(true);
  for (const item of l.items) expect(d[item.i]).toBeGreaterThan(0);
});

it('レバーまでの道が溶岩で切られず、階段を踏まずに灯に届く', () => {
  const l = arrive(24592, 7);
  expect(firstSteps(l)[l.gate.lever]).toBeGreaterThan(0);
  const tomb = arrive(24595, 2, 'crypt'),
    floor = firstSteps(tomb);
  const lamps = lanternSites(tomb, 'crypt', levelSeed());
  expect(lamps.stands.length).toBeGreaterThan(0);
  for (const { i } of lamps.stands) expect(floor[i]).toBeGreaterThan(0);
});

it.each([
  [25459, 6],
  [26750, 8],
])('広場が水没しても深みの主と巨像が重ならない（%i）', (seed, depth) => {
  const l = arrive(seed, depth, 'sunken');
  const m = l.spawns.find((s) => s.key === 'lord'),
    i = m.cz * W + m.cx;
  expect(l.liquid[i]).toBe(LQ_DEEP);
  for (const o of [0, -1, 1, -W, W]) expect(l.solid.has(i + o)).toBe(false);
});

it.each([202, 641, 648, 9408])('取り残した光への入口が、十字路や寄り道の唯一の通路、罠をふさがない（%i）', (seed) => {
  const l = arrive(seed, 12);
  const at = l.bstairs.cell,
    closed = unsafeFloor(l);
  closed.add(at);
  if (l.portal) closed.add(l.portal.cell);
  const d = distances(l, l.start, closed);
  expect(d[l.stairs]).toBeGreaterThan(0);
  expect([1, -1, W, -W].some((o) => d[at + o] >= 0)).toBe(true);
  expect(l.traps.every((t) => t.i !== at)).toBe(true);
  if (l.refuge) expect(d[l.refuge.center]).toBeGreaterThan(0);
});

it('以前に見た寄り道と支道の地図は入口の位置も変えない', () => {
  expect(arrive(9408, 12, null, 3).bstairs.cell).toBe(1917);
});

const spawnAt = ({ cx, cz }) => cz * W + cx;
it.each([
  [24532, 8],
  [24537, 9],
  [24607, 3],
])('番人の一人ひとりに、下り階段を踏まずにたどり着ける（%i）', (seed, depth) => {
  const l = arrive(seed, depth);
  const ground = firstSteps(l);
  const guards = l.spawns.filter((s) => s.g === l.stairGuard);
  expect(l.stairGuard).toBeDefined();
  expect(guards.length).toBeGreaterThanOrEqual(2);
  for (const m of guards) expect(ground[spawnAt(m)]).toBeGreaterThanOrEqual(4);
});
it('階段を隠した狼と同じ所に固まった群れだけを動かす', () => {
  const cave = arrive(202, 5);
  expect(cave.spawns.map(spawnAt)).not.toContain(cave.bstairs.cell);
  const deep = arrive(25093, 12);
  expect(deep.spawns.map(spawnAt)).not.toContain(deep.bstairs.cell);
  const ruins = arrive(24689, 7);
  const pack = ruins.spawns.filter((s) => s.key === 'j').map(spawnAt);
  expect(pack.length).toBeGreaterThanOrEqual(4);
  expect(new Set(pack).size).toBe(pack.length);
});
