import { landmarks } from '../../src/lib/landmarks.ts';
import { clearAhead, firstBearing, returnPoint } from '../../src/lib/arrival.ts';
import { getLegend } from '../../src/lib/legend.ts';
import { randAt } from '../../src/lib/random.ts';
import { expect, it } from 'vitest';
import { adventure, currentLocation, saved } from '../../src/lib/state.ts';
import { generate, levelSeed, openLostBranch, returnDoor } from '../../src/lib/levels.ts';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { lanternSites } from '../../src/lib/lanterns.ts';
import { solidAt } from '../../src/lib/player.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { CELL, MAP_WIDTH as W, PLAYER_RADIUS, LQ_BOG, LQ_DEEP, cellCenter } from '../../src/lib/world.ts';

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

it('支道と異界をどちらも踏まずに泉へ渡れる。以前の中断は同じ門と支道を復元する', () => {
  const old = arrive(90586, 9, null, 10);
  const spring = old.items.find((t) => t.kind === 'spring').i;
  expect(old.bstairs.cell).toBe(1213);
  expect(old.portal.cell).toBe(1143);
  expect(firstSteps(old)[spring]).toBe(-1);

  const l = arrive(90586, 9, null, 11);
  expect(l.bstairs).toEqual(old.bstairs);
  expect(l.portal.key).toBe(old.portal.key);
  const d = firstSteps(l);
  expect(l.items.find((t) => t.kind === 'spring').i).toBe(spring);
  expect(d[spring]).toBeGreaterThan(0);
  for (const exit of [l.bstairs.cell, l.portal.cell, l.stairs]) {
    expect([-1, 1, -W, W].some((step) => d[exit + step] >= 0)).toBe(true);
  }
});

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

it.each([
  [28506, 3, 'bstairs'],
  [28502, 12, 'portal'],
  [48719, 11, 'portal'],
  [202, 8, 'portal'],
  [641, 6, 'bstairs'],
  [6, 8, 'stairs', 'sunken'],
  [202, 4, 'stairs', 'lair'],
  [28550, 6, 'stairs', 'nest'],
])('戻る側にも、別の階段・敵・罠を踏まずに立てる（%i）', (seed, depth, key, branch) => {
  const l = arrive(seed, depth, branch, 4, 1);
  const target = key === 'stairs' ? l.stairs : l[key].cell;
  const { cell, yaw } = returnPoint(l, target, l.spawns);
  expect(firstSteps(l)[cell]).toBeGreaterThanOrEqual(0);
  expect([l.stairs, l.upstairs, l.bstairs?.cell, l.portal?.cell]).not.toContain(cell);
  expect(l.spawns.map(spawnAt)).not.toContain(cell);
  expect(l.traps.map((t) => t.i)).not.toContain(cell);
  expect(l.liquid[cell]).not.toBe(LQ_BOG);
  expect(l.teles.flatMap((t) => [t.a, t.b])).not.toContain(cell);
  expect(l.items.map((t) => t.i)).not.toContain(cell);
  expect(Math.abs((cell % W) - (target % W)) + Math.abs(Math.floor(cell / W) - Math.floor(target / W))).toBeLessThanOrEqual(3);
  expect(clearAhead(l, cell, yaw, 4, new Set([target]))).toBeGreaterThanOrEqual(2);
  if (seed === 28506) expect(l.portal.cell).toBe(target + 1);
});
it('帰ってくる時点で空いたマスを使い、選んだ場所や向きで地形と乱数の状態を変えない', () => {
  const l = arrive(641, 6),
    c = l.bstairs.cell;
  const state = randAt(),
    map = l.tile.slice();
  const alive = returnPoint(l, c, l.spawns);
  const free = returnPoint(l, c, []);
  expect(returnPoint(l, c, l.spawns)).toEqual(alive);
  expect(l.tile).toEqual(map);
  expect(randAt()).toBe(state);
  expect(l.spawns.map(spawnAt)).not.toContain(alive.cell);
  expect(l.spawns.map(spawnAt)).toContain(free.cell);
});

it('群れの奥に立つと次の階に押し出される袋小路では、戻った門の上から通路を向く', () => {
  const deep = arrive(650, 12);
  const from = deep.bstairs.cell;
  const gap = returnPoint(deep, from, deep.spawns);
  expect(gap.cell).toBe(from);
  expect(clearAhead(deep, gap.cell, gap.yaw, 4, new Set([deep.stairs, deep.portal.cell]))).toBe(4);
  const lair = arrive(28530, 4, 'lair', 4, 1);
  const back = returnPoint(lair, lair.stairs, lair.spawns);
  expect(back.cell).toBe(lair.stairs);
  expect(clearAhead(lair, back.cell, back.yaw, 8)).toBe(8);
  expect(lair.spawns.map(spawnAt)).not.toContain(back.cell);
});

it.each([0, 1, 2, 3, 4, 5])('最後の一つを持って上りから引き返すと、閉じた支道のそばから再開する（版%i）', (layout) => {
  const l = arrive(9408, 12, null, layout);
  const at = l.bstairs.cell;
  const legend = getLegend();
  for (const key of Object.keys(legend.items)) legend.have.add(key);
  currentLocation.arrive = 'bstairs';
  try {
    currentLocation.level = generate(levelSeed(), 12);
    openLostBranch();
    expect(currentLocation.level.bstairs).toBeFalsy();
    expect(returnDoor()).toBe(at);
    const { cell } = returnPoint(currentLocation.level, at, currentLocation.level.spawns);
    expect(Math.abs((cell % W) - (at % W)) + Math.abs(Math.floor(cell / W) - Math.floor(at / W))).toBeLessThanOrEqual(3);
  } finally {
    currentLocation.arrive = null;
    saved.legend = null;
  }
});

it('上り階段の脇を抜ける時に、手前の壁を向かない。保存した地形と元の灯籠の抽選を保つ', () => {
  const l = arrive(40407, 9, 'snake', 5, 1),
    start = l.startYaw,
    before = randAt(),
    lamps = lanternSites(l, 'snake', levelSeed()),
    yaw = firstBearing(l),
    [x, z] = cellCenter(l.start),
    [u, v] = cellCenter(l.upstairs);
  expect(clearAhead(l, l.start, start, 6)).toBeLessThan(4);
  expect(clearAhead(l, l.start, yaw, 6)).toBe(6);
  for (let t = 0; t <= 6; t += 0.05) {
    const a = x - t * Math.sin(yaw),
      b = z - t * Math.cos(yaw);
    expect(solidAt(a, b, PLAYER_RADIUS)).toBe(false);
    expect(Math.hypot(a - u, b - v)).toBeGreaterThan(0.95 + PLAYER_RADIUS);
  }
  expect(l.startYaw).toBe(start);
  expect(lanternSites(l, 'snake', levelSeed())).toEqual(lamps);
  expect(randAt()).toBe(before);
});

it('上り階段をよけた向きに天井の印も合わせ、灯籠の位置と以前の探索の向きを保つ', () => {
  const runSeed = 52711,
    depth = 7;
  const old = arrive(runSeed, depth, 'sunken', 4),
    seed = levelSeed();
  const lamps = lanternSites(old, 'sunken', seed);
  const l = arrive(runSeed, depth, 'sunken', 5);
  expect(old.entryYaw).toBeUndefined();
  expect(l.startYaw).toBe(old.startYaw);
  expect(l.entryYaw).toBe(firstBearing(l));
  expect(landmarks(l, seed, { runSeed, depth, branch: currentLocation.branch })[0].yaw).toBe(l.entryYaw);
  expect(landmarks(l, seed)).toEqual(landmarks(old, seed));
  expect(lanternSites(l, 'sunken', seed)).toEqual(lamps);
});
