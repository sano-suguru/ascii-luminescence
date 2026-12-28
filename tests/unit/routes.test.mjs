import { marketSigns } from '../../src/lib/lanterns.ts';
import { bypassedStop } from '../../src/lib/omens.ts';
import { adventure, currentLocation } from '../../src/lib/state.ts';
import { describe, expect, it } from 'vitest';
import { branchAtDepth } from '../../src/lib/strata.ts';
import { BRANCHES, FINAL_DEPTH } from '../../src/lib/world.ts';

const branches = Object.keys(BRANCHES);
function route(seed, legacy = false) {
  const at = Array.from({ length: FINAL_DEPTH }, (_, d) => branchAtDepth(d + 1, seed, legacy ? 3 : undefined));
  return branches.map((k) => at.indexOf(k) + 1);
}

describe('支道への五つの入口', () => {
  it('戻る時も同じ順序になり、旧版の探索では元の階から入れる', () => {
    expect(route(0, true)).toEqual([2, 4, 7, 5, 8]);
    expect(route(1, true)).toEqual([3, 5, 7, 6, 9]);
    expect(route(6, true)).toEqual([2, 4, 6, 5, 9]);
    expect(route(641, true)).toEqual([3, 5, 6, 7, 9]);
    for (const seed of [0, 1, 202, 641, 0xffffffff]) {
      const path = route(seed);
      for (let d = FINAL_DEPTH; d >= 1; d--) expect(branchAtDepth(d, seed)).toBe(branches[path.indexOf(d)] ?? null);
    }
  });

  it('全入口が深さの範囲に収まり、墓所と獣の巣の位置が偶奇で連動しない', () => {
    const pairs = new Set();
    const routes = new Set();
    let invalid = 0;
    for (let seed = 0; seed < 4096; seed++) {
      const path = route(seed);
      if (new Set(path).size !== branches.length) invalid++;
      for (const [i, depth] of path.entries()) {
        const [from, to] = BRANCHES[branches[i]].at;
        if (depth < from || depth > to) invalid++;
      }
      pairs.add(path[0] + ',' + path[1]);
      routes.add(path.join(','));
    }
    expect(invalid).toBe(0);
    expect(pairs).toEqual(new Set(['2,4', '2,5', '3,4', '3,5']));
    expect(routes.size).toBe(42);
  });
});

it('町の道標が、保存した版の入口を近い順に二つだけ指す', () => {
  for (const layout of [0, 1, 2, 3, 4, undefined]) {
    for (const seed of [0, 6, 83, 202, 641, 12345]) {
      const path = route(seed, layout < 4);
      const expected = branches
        .map((k, i) => [path[i], BRANCHES[k].name])
        .filter(([d]) => d >= 3)
        .sort(([a], [b]) => a - b)
        .slice(0, 2);
      const signs = marketSigns(seed, layout);
      expect(signs).toHaveLength(2);
      for (const [i, [d, name]] of expected.entries()) {
        expect(signs[i]).toContain(String(d));
        expect(signs[i]).toContain(name);
      }
    }
  }
});

it('寄れなくなる特別階を、引き返せる最後の下りでだけ告げる', () => {
  const { level, realm, branch, inter } = currentLocation;
  const original = adventure.runSeed;
  try {
    adventure.runSeed = 6;
    Object.assign(currentLocation, { level: { upstairs: 30 }, branch: null, realm: null, inter: null });
    expect(bypassedStop()).toBeNull();
    currentLocation.branch = { key: 'crypt', lvl: 1, len: 2, ret: 3 };
    expect(bypassedStop()).toBeNull();
    currentLocation.branch.lvl = 2;
    expect(bypassedStop()).toBe('地下の町');
    currentLocation.branch = null;
    currentLocation.realm = { key: 'ice', ret: 6 };
    expect(bypassedStop()).toBe('神託所');
    currentLocation.level.upstairs = -1;
    expect(bypassedStop()).toBeNull();
    currentLocation.level.upstairs = 36;
    currentLocation.realm.ret = 9;
    expect(bypassedStop()).toBeNull();
  } finally {
    adventure.runSeed = original;
    Object.assign(currentLocation, { level, realm, branch, inter });
  }
});
