import { afterEach, beforeEach, expect, it } from 'vitest';
import { chooseNext, canStep, walkSteps } from '../../src/lib/monsters.ts';
import { MAP_WIDTH as W, CELL_COUNT, TILE_FLOOR, TILE_WALL, cellCenter } from '../../src/lib/world.ts';
import { currentLocation, player, blaze, clock } from '../../src/lib/state.ts';

const cell = (x, z) => x + z * W;
const throne = cell(12, 7),
  start = cell(5, 7);
const saved = [{ ...currentLocation }, { ...blaze }, { ...player }, { ...clock }];
let l;
function arrive(m, c) {
  m.cx = m.tx = c % W;
  m.cz = m.tz = Math.floor(c / W);
  [m.x, m.z] = cellCenter(c);
  m.wait = 0;
  return m;
}
function boss(form) {
  const m = arrive({ ty: { form, boss: true }, dir: [-1, 0], noticed: false, key: 'final' }, start);
  currentLocation.finalEncounter = { boss: m, c0: throne };
  return m;
}
beforeEach(() => {
  l = {
    tile: new Uint8Array(CELL_COUNT).fill(TILE_WALL),
    liquid: new Uint8Array(CELL_COUNT),
    solid: new Map(),
    glyph: new Uint8Array(CELL_COUNT),
  };
  currentLocation.level = l;
  Object.assign(blaze, { fire: new Float32Array(CELL_COUNT), burning: new Set() });
  for (let x = 2; x < 16; x++) for (let z = 3; z < 13; z++) if (x !== 7 || z === 4 || z === 11) l.tile[cell(x, z)] = TILE_FLOOR;
  clock.gameTimeSeconds = 30;
  [player.x, player.z] = cellCenter(cell(2, 7));
});
afterEach(() => [currentLocation, blaze, player, clock].forEach((v, i) => Object.assign(v, saved[i])));
it.each(['shadowking', 'shadowbeast'])('見失った王は柱を回って王座へ歩いて戻る（%s）', (form) => {
  const m = boss(form);
  const steps = walkSteps(m, [throne], CELL_COUNT);
  let c = start;
  expect(steps[c]).toBeGreaterThan(7);
  while (steps[c] > 1) {
    chooseNext(m);
    const next = cell(m.tx, m.tz);
    expect(canStep(m, next)).toBe(true);
    expect(Math.abs(m.cx - m.tx) + Math.abs(m.cz - m.tz)).toBe(1);
    expect(steps[next]).toBe(steps[c] - 1);
    c = next;
    arrive(m, c);
  }
  chooseNext(m);
  expect(cell(m.tx, m.tz)).toBe(c);
  expect(m.wait).toBeGreaterThan(0);
});
it('守りの印や閉じた門があるときは通れる道を使う', () => {
  const m = boss('shadowking');
  for (const obstacle of ['glyph', 'gate']) {
    if (obstacle === 'glyph') l.glyph[cell(7, 4)] = 1;
    else {
      l.glyph.fill(0);
      l.gate = { cell: cell(7, 4), o: 0 };
    }
    const steps = walkSteps(m, [throne], CELL_COUNT);
    const path = [];
    let c = start;
    arrive(m, c);
    for (let k = 0; k < steps[start] - 1; k++) {
      chooseNext(m);
      c = cell(m.tx, m.tz);
      path.push(c);
      arrive(m, c);
    }
    expect(path).toContain(cell(7, 11));
    expect(path).not.toContain(cell(7, 4));
  }
});
it('こちらに気づいた時と呼ばれた時の追跡、火からの退避を優先する', () => {
  const m = boss('shadowbeast');
  m.noticed = true;
  chooseNext(m);
  expect(m.tx).toBe(4);
  m.noticed = false;
  m.goal = [player.x, player.z];
  m.goalT = 40;
  chooseNext(m);
  expect(m.tx).toBe(4);
  delete m.goal;
  blaze.burning.add(cell(5, 6));
  blaze.fire[cell(5, 6)] = 1;
  chooseNext(m);
  expect(m.tz).toBe(8);
  expect(m.flee).toBeGreaterThan(0);
});
function guard() {
  l.start = cell(2, 4);
  l.stairs = cell(4, 10);
  return arrive({ ty: { boss: true, form: 'spiderqueen' }, key: 'lord', camp: throne, noticed: false, dir: [1, 0] }, throne);
}

function walk(m, headTo, stop) {
  const distance = walkSteps(m, [headTo], CELL_COUNT);
  let c = m.cx + W * m.cz;
  let count = 0;
  while (distance[c] > stop && count++ < 32) {
    chooseNext(m);
    const next = m.tx + W * m.tz;
    expect(canStep(m, next)).toBe(true);
    expect(distance[next]).toBe(distance[c] - 1);
    arrive(m, next);
    c = next;
    clock.gameTimeSeconds += 1;
  }
  expect(distance[c]).toBe(stop);
  chooseNext(m);
  return c;
}

it('支道の主は入口側の道と降り口を見回り、壁の向こうの持ち場へ戻る', () => {
  const m = guard();
  chooseNext(m);
  expect(m.watch.leave - clock.gameTimeSeconds).toBeGreaterThanOrEqual(120);
  clock.gameTimeSeconds = m.watch.leave;
  arrive(m, throne);
  const d = walkSteps(m, [l.start], CELL_COUNT);
  const mid = walk(m, l.start, Math.max(6, Math.ceil(d[throne] / 2)));
  expect(m.wait).toBeGreaterThan(0);
  arrive(m, mid);
  const back = walk(m, throne, 1);
  expect(m.watch.gate).toBe(true);
  expect(m.watch.leave).toBeGreaterThan(clock.gameTimeSeconds);
  clock.gameTimeSeconds = m.watch.leave;
  arrive(m, back);
  expect(walk(m, l.stairs, 2)).not.toBe(l.stairs);
});

it('こちらを知らない間の見回りは、隠れた場所を変えても同じ。気づくと追跡を優先する', () => {
  const m = guard();
  chooseNext(m);
  clock.gameTimeSeconds = m.watch.leave;
  function head(x, z) {
    [player.x, player.z] = cellCenter(cell(x, z));
    arrive(m, throne);
    chooseNext(m);
    return [m.tx, m.tz];
  }
  expect(head(15, 7)).toEqual(head(2, 10));
  m.noticed = true;
  expect(head(15, 7)).toEqual([13, 7]);
});

it('道を失うとその場で見回りを引き返す。護衛や池の主には見回りを足さない', () => {
  const m = guard();
  chooseNext(m);
  clock.gameTimeSeconds = m.watch.leave;
  arrive(m, throne);
  for (const z of [4, 11]) l.glyph[cell(7, z)] = 1;
  chooseNext(m);
  expect(m.watch.out).toBe(false);
  expect([m.tx, m.tz]).toEqual([m.cx, m.cz]);
  const ordinary = guard();
  ordinary.key = 's';
  chooseNext(ordinary);
  expect(ordinary.watch).toBeUndefined();
  const water = guard();
  delete water.camp;
  chooseNext(water);
  expect(water.watch).toBeUndefined();
});
