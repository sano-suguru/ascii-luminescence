// 元の階の地形や生き物に進路を左右されないよう、区画内だけを作り直す。
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initFire, updateCritter } from '../../src/lib/ground.ts';
import { SHRIEK_LEASH, makeMonster } from '../../src/lib/monsters.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { blaze, clock, fight, graphics, currentLocation, player, stealth } from '../../src/lib/state.ts';
import { CELL, MAP_WIDTH, CELL_COUNT, TILE_FLOOR, TILE_WALL } from '../../src/lib/world.ts';
import { fakeDom } from './fight-cases.mjs';
import { PLACES, gen, loadEnv } from './gen-places.ts';
import { swapGlobals } from './ui-cases.mjs';

/** 区画（壁を含む）：横 X0〜X1、縦 Z0〜Z1 のマス。内側が床 */
const X0 = 6,
  X1 = 30,
  Z0 = 6,
  Z1 = 20;
const at = (x, z) => z * MAP_WIDTH + x;
let restore = null,
  keepRandom = null;

beforeEach(async () => {
  const D = gen(await loadEnv(), 3, PLACES[0]).level;
  Object.assign(currentLocation, {
    level: D,
    fixtures: [],
    events: [],
    monsters: [],
    visibleCellStamps: new Uint32Array(CELL_COUNT),
    fovStamp: 1,
  });
  D.doors = [];
  for (let z = Z0; z <= Z1; z++)
    for (let x = X0; x <= X1; x++) {
      const i = at(x, z);
      D.tile[i] = z === Z0 || z === Z1 || x === X0 || x === X1 ? TILE_WALL : TILE_FLOOR;
      D.liquid[i] = 0;
      D.gas[i] = 0;
      D.solid.delete(i);
      if (D.glyph) D.glyph[i] = 0;
    }
  initFire();
  for (let z = Z0; z <= Z1; z++) for (let x = X0; x <= X1; x++) blaze.fuel[at(x, z)] = 0;
  Object.assign(blaze, { frozen: new Map(), trampled: [] });
  Object.assign(fight, { laters: [], zones: [], rains: [], clouds: [], marks: [] });
  graphics.cellTexture = { needsUpdate: false };
  clock.gameTimeSeconds = 100;
  Object.assign(player, { x: 1, z: 1 });
  keepRandom = Math.random;
  Math.random = mulberry32(1);
  restore = swapGlobals({ document: fakeDom().document, performance: { now: () => clock.gameTimeSeconds * 1000 } });
});
afterEach(() => {
  restore?.();
  Math.random = keepRandom;
});

/** 区画の中のマス (x, z) を壁にする */
const wall = (x, z) => {
  currentLocation.level.tile[at(x, z)] = TILE_WALL;
};
/** 種類 key の小さな生き物を、マス (x, z) の真ん中に置く */
function put(key, x, z) {
  const m = makeMonster({ key, cx: x, cz: z, g: -1 });
  Object.assign(m, { x: (x + 0.5) * CELL, z: (z + 0.5) * CELL, cx: x, cz: z, tx: x, tz: z, wait: 0, st: {} });
  currentLocation.monsters.push(m);
  return m;
}
/** マス (x, z) と、その横 (x+dx, z+dz) の間の、焼け落ちた扉を置く（番号を返す） */
function burntDoor(x, z, dx, dz) {
  const d = {
    i: at(x, z),
    j: at(x + dx, z + dz),
    bx: (x + 0.5 + dx * 0.5) * CELL,
    bz: (z + 0.5 + dz * 0.5) * CELL,
    yaw: Math.atan2(-dx, -dz),
    o: 1,
    gone: true,
  };
  currentLocation.level.doors.push(d);
  return currentLocation.level.doors.length - 1;
}
/** 小さな生き物 m を sec 秒、0.1 秒ずつ動かす（プレイヤーまでの距離は dp）。done が true を返したら止めて、その秒を返す（止まらなければ null） */
function run(m, sec, done, dp = 99) {
  for (let q = 0; q < Math.round(sec * 10); q++) {
    clock.gameTimeSeconds += 0.1;
    updateCritter(m, 0.1, clock.gameTimeSeconds, dp);
    if (done()) return q / 10;
  }
  return null;
}

describe('掃除機', () => {
  it('壁の向こうの近い灰は選ばず、手前の行ける灰を片付ける', () => {
    for (let z = Z0 + 1; z < Z1; z++) wall(18, z); // 区画を左右に分ける壁
    const far = at(19, 13), // 壁の向こう（直線で3マス）
      near = at(9, 13); // 手前（直線で7マス）
    blaze.burnt[far] = 1;
    blaze.burnt[near] = 1;
    const m = put('Rc', 16, 13);
    expect(run(m, 60, () => !blaze.burnt[near])).not.toBeNull();
    expect(blaze.burnt[far]).toBe(1);
  });
  it('U字の壁の奥にいても、回り込んで灰を片付ける', () => {
    // 北を塞いだ U字（口は南）。生き物は中、灰は U字の北の外
    for (let x = 14; x <= 18; x++) wall(x, 11);
    for (let z = 12; z <= 14; z++) {
      wall(14, z);
      wall(18, z);
    }
    const ash = at(16, 9);
    blaze.burnt[ash] = 1;
    const m = put('Rc', 16, 13);
    expect(run(m, 60, () => !blaze.burnt[ash])).not.toBeNull();
  });
  it('壁の無い所の灰は、今までどおり片付ける', () => {
    const a = at(12, 10),
      b = at(20, 16);
    blaze.burnt[a] = 1;
    blaze.burnt[b] = 1;
    const m = put('Rc', 16, 13);
    expect(run(m, 90, () => !blaze.burnt[a] && !blaze.burnt[b])).not.toBeNull();
  });
  it('向かっている途中で道に火が回ると、仕事を手放して探し直し、火が消えればまた向かう', () => {
    // 区画を左右に分ける壁の、1マスだけの通り道。灰は通り道の向こう
    for (let z = Z0 + 1; z < Z1; z++) if (z !== 13) wall(18, z);
    const ash = at(21, 13);
    blaze.burnt[ash] = 1;
    const m = put('Rc', 15, 13);
    expect(run(m, 3, () => m.job === ash)).not.toBeNull();
    blaze.fire[at(18, 13)] = 1; // 通り道が燃える（火は進めないので、燃えたまま）
    expect(run(m, 20, () => m.job === -1)).not.toBeNull();
    expect(blaze.burnt[ash]).toBe(1);
    // 燃えている間は、探し直しても選ばない
    run(m, 6, () => false);
    expect(m.job).toBe(-1);
    blaze.fire[at(18, 13)] = 0;
    expect(run(m, 60, () => !blaze.burnt[ash])).not.toBeNull();
  });
  it('向かっている仕事をほかの物が先に片付けたら、着く前に手放し、仕事をした秒も 0 に戻す', () => {
    const ash = at(24, 13);
    blaze.burnt[ash] = 1;
    const m = put('Rc', 15, 13);
    expect(run(m, 3, () => m.job === ash)).not.toBeNull();
    m.work = 1.5; // 前の仕事の所から吹き飛ばされた時の残り
    blaze.burnt[ash] = 0; // ほかの掃除機が片付けた
    expect(run(m, 5, () => m.job === -1)).not.toBeNull();
    expect(m.work).toBe(0);
    expect(Math.abs(m.cx - 24)).toBeGreaterThan(3);
  });
  it('2台が近くにいても、ほかの掃除機が向かっている灰は選ばず、別の灰を片付ける', () => {
    const a = at(16, 10), // 2台に近い灰
      b = at(16, 18); // 遠い灰
    blaze.burnt[a] = 1;
    blaze.burnt[b] = 1;
    const m1 = put('Rc', 15, 13),
      m2 = put('Rc', 17, 13);
    // 2台を同じ時刻に動かす（同じ 1.5 秒の探しで選ぶ）
    let both = null;
    for (let q = 0; q < 900 && both === null; q++) {
      clock.gameTimeSeconds += 0.1;
      updateCritter(m1, 0.1, clock.gameTimeSeconds, 99);
      updateCritter(m2, 0.1, clock.gameTimeSeconds, 99);
      if (m1.job >= 0 && m2.job >= 0) both = [m1.job, m2.job];
    }
    expect(both).not.toBeNull();
    expect(new Set(both)).toEqual(new Set([a, b]));
    for (let q = 0; q < 600 && (blaze.burnt[a] || blaze.burnt[b]); q++) {
      clock.gameTimeSeconds += 0.1;
      updateCritter(m1, 0.1, clock.gameTimeSeconds, 99);
      updateCritter(m2, 0.1, clock.gameTimeSeconds, 99);
    }
    expect([blaze.burnt[a], blaze.burnt[b]]).toEqual([0, 0]);
  });
});

describe('修復機', () => {
  it('壁の向こうの近い扉は選ばず、手前の行ける扉を作り直す', () => {
    for (let z = Z0 + 1; z < Z1; z++) wall(18, z);
    const far = burntDoor(20, 13, 1, 0), // 壁の向こう（扉まで直線で 9）
      near = burntDoor(9, 13, -1, 0); // 手前（扉まで直線で 15）
    const m = put('Re', 16, 13);
    expect(run(m, 60, () => !currentLocation.level.doors[near].gone)).not.toBeNull();
    expect(currentLocation.level.doors[far].gone).toBe(true);
  });
  it('2台が近くにいても、ほかの修復機が向かっている扉は選ばず、別の扉を作り直す', () => {
    const a = burntDoor(16, 10, 0, -1),
      b = burntDoor(16, 18, 0, 1);
    const m1 = put('Re', 15, 13),
      m2 = put('Re', 17, 13);
    let both = null;
    for (let q = 0; q < 900 && both === null; q++) {
      clock.gameTimeSeconds += 0.1;
      updateCritter(m1, 0.1, clock.gameTimeSeconds, 99);
      updateCritter(m2, 0.1, clock.gameTimeSeconds, 99);
      if (m1.job >= 0 && m2.job >= 0) both = [m1.job, m2.job];
    }
    expect(both).not.toBeNull();
    expect(new Set(both)).toEqual(new Set([a, b]));
    for (let q = 0; q < 600 && (currentLocation.level.doors[a].gone || currentLocation.level.doors[b].gone); q++) {
      clock.gameTimeSeconds += 0.1;
      updateCritter(m1, 0.1, clock.gameTimeSeconds, 99);
      updateCritter(m2, 0.1, clock.gameTimeSeconds, 99);
    }
    expect([currentLocation.level.doors[a].gone, currentLocation.level.doors[b].gone]).toEqual([false, false]);
  });
  it('壁の無い所の扉は、今までどおり作り直す', () => {
    const k = burntDoor(24, 9, 0, -1);
    const m = put('Re', 12, 16);
    expect(run(m, 60, () => !currentLocation.level.doors[k].gone)).not.toBeNull();
  });
});

describe('サケビダケ', () => {
  it('ゆっくり歩いてマスを移り、歩く間は脚を動かす（m.walk が進む）。ときどき立ち止まって休み、生まれたマスから SHRIEK_LEASH マスより遠くへは行かない', () => {
    const m = put('p', 18, 13),
      w0 = m.walk;
    let moved = 0,
      rested = 0,
      far = 0;
    run(m, 600, () => {
      if (m.moving > 0.5) moved++;
      else rested++;
      far = Math.max(far, Math.abs(m.cx - 18), Math.abs(m.cz - 13));
      return false;
    });
    expect(far).toBeGreaterThan(0);
    expect(far).toBeLessThanOrEqual(SHRIEK_LEASH);
    expect(`${m.cx},${m.cz}`).not.toBe('18,13');
    expect(m.walk).toBeGreaterThan(w0);
    expect(moved).toBeGreaterThan(0);
    expect(rested).toBeGreaterThan(100);
  });
  it('生まれたマスから離れた所に置かれても、それより遠くへは行かない（戻ることはある）', () => {
    const m = put('p', 18, 13);
    m.anchor = 13 * MAP_WIDTH + 12; // 6マス西
    let far = 0;
    run(m, 600, () => {
      far = Math.max(far, Math.abs(m.cx - 12), Math.abs(m.cz - 13));
      return false;
    });
    expect(far).toBe(6);
  });
  it('灯りが近いと叫び、叫んでから 2.5 秒は立ち止まって、灯りの方を向く', () => {
    const m = put('p', 18, 13);
    Object.assign(player, { x: m.x + 2, z: m.z });
    stealth.sneak = false;
    m.visible = true;
    run(m, 0.1, () => false, 2);
    expect(m.shriekT).toBe(clock.gameTimeSeconds);
    const x0 = m.x,
      z0 = m.z;
    run(m, 2.4, () => false, 2);
    expect([m.x, m.z]).toEqual([x0, z0]);
    expect(m.dirYaw).toBeCloseTo(Math.PI / 2, 9);
  });
});
