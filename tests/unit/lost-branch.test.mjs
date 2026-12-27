import { afterEach, describe, expect, it } from 'vitest';
import { must } from '../../src/lib/array.ts';
import { descentSealed, getLegend } from '../../src/lib/legend.ts';
import { advance, generate, levelSeed, openLostBranch } from '../../src/lib/levels.ts';
import { adventure, currentLocation, explorationByPlace, saved } from '../../src/lib/state.ts';
import { FINAL_DEPTH, MAP_WIDTH, TILE_FLOOR, blocksWalk } from '../../src/lib/world.ts';

const at = (depth, seed) => {
  adventure.runSeed = seed;
  saved.legend = null;
  Object.assign(currentLocation, { depth, branch: null, realm: null, inter: null, arrive: null, explored: null });
};
const enter = () => {
  currentLocation.level = generate(adventure.runSeed + currentLocation.depth * 7919, currentLocation.depth);
  openLostBranch();
  return must(currentLocation.level);
};
/** 歩ける床を伝って、マス a から b へ行けるか */
const reach = (D, a, b) => {
  const seen = new Set([a]),
    q = [a];
  for (let i = q.pop(); i !== undefined; i = q.pop()) {
    if (i === b) return true;
    for (const o of [1, -1, MAP_WIDTH, -MAP_WIDTH]) {
      const j = i + o;
      if (seen.has(j) || D.tile[j] !== TILE_FLOOR || D.solid.has(j)) continue;
      seen.add(j);
      q.push(j);
    }
  }
  return false;
};
/** 人が歩いて行けるか：深い水と溶岩は通らず、柱や置物は斜めにすり抜けられる（置物どうしの間・壁の角との間） */
const squeeze = (D, a, b) => {
  const ok = (j) => D.tile[j] === TILE_FLOOR && !D.solid.has(j) && (!blocksWalk(D.liquid[j]) || !!D.bridge[j]),
    seen = new Set([a]);
  for (const i of seen)
    for (const [x, z] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      const j = i + x + z * MAP_WIDTH;
      // 斜めは、間の2マスのどちらかが床（柱が立っていてもよい）の時だけ
      if (ok(j) && (!x || !z || D.tile[i + x] === TILE_FLOOR || D.tile[i + z * MAP_WIDTH] === TILE_FLOOR)) seen.add(j);
    }
  return seen.has(b);
};
afterEach(() => {
  currentLocation.level = null;
  Object.assign(currentLocation, { depth: 1, branch: null, realm: null, inter: null, arrive: null });
  saved.legend = null;
  explorationByPlace.clear();
});

describe('最深部の手前で取り残した支道へ行ける', () => {
  it.each([1, 2, 3, 5, 8, 13, 14, 21, 34, 202])('シード %i', { timeout: 60000 }, (seed) => {
    at(FINAL_DEPTH - 1, seed);
    let D = enter();
    const L = must(getLegend());
    for (const k of ['candle', 'bell', 'mirror']) {
      expect(descentSealed()).toBe(true);
      // 口は、階段から歩いて行ける床にある
      expect(D.bstairs?.key).toBe(L.items[k].branch);
      expect(reach(D, D.stairs, D.bstairs.cell)).toBe(true);
      expect(D.lights.every((o) => o.vis)).toBe(true);
      advance('branch');
      expect(currentLocation.branch?.key).toBe(L.items[k].branch);
      while (currentLocation.branch.lvl < currentLocation.branch.len) advance();
      // 取らずに下りても、最深部へは抜けられない
      advance();
      expect([currentLocation.depth, currentLocation.branch, currentLocation.arrive]).toEqual([FINAL_DEPTH - 1, null, 'bstairs']);
      L.have.add(k);
      D = enter();
    }
    expect(D.bstairs).toBe(null);
    advance();
    expect(currentLocation.depth).toBe(FINAL_DEPTH);
  });
  it('3つそろえた支道からは、そのまま最深部へ抜ける。ほかの深さでは口を開かない', { timeout: 60000 }, () => {
    at(FINAL_DEPTH - 1, 7);
    enter();
    advance('branch');
    for (const k of ['candle', 'bell', 'mirror']) must(getLegend()).have.add(k);
    while (currentLocation.branch.lvl < currentLocation.branch.len) advance();
    advance();
    expect([currentLocation.depth, currentLocation.branch]).toEqual([FINAL_DEPTH, null]);
    at(FINAL_DEPTH - 2, 7);
    expect(enter().bstairs).toBe(null);
  });
  it('どのシードでも口が開き、始まりから歩いて行ける（柱の並びで部屋の出口が狭い階も。150 シード）', { timeout: 120000 }, () => {
    const none = [],
      far = [];
    for (let seed = 1; seed <= 150; seed++) {
      at(FINAL_DEPTH - 1, seed);
      currentLocation.level = generate(levelSeed(), currentLocation.depth);
      openLostBranch();
      const D = must(currentLocation.level);
      if (!D.bstairs) none.push(seed);
      else if (!squeeze(D, D.start, D.bstairs.cell)) far.push(seed);
    }
    expect(none).toEqual([]);
    expect(far).toEqual([]);
  });
});
