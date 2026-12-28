import { expect, it } from 'vitest';
import { testPlaces } from '../../src/lib/test-places.ts';
import { branchAtDepth } from '../../src/lib/strata.ts';
import { searchJourney } from '../../tools/scene-find.mjs';
import { siteOf } from '../../tools/scene-path.mjs';

const findScene = (seed, p, site, depth) => Array.from(searchJourney(seed)(p, site, depth)).find((row) => row.hit);
it('同じ被写体を名前と順番で選ぶ。存在しない種類を隣の物で補わない', () => {
  const sites = { foe: [{ key: 'g' }, { key: 'lord' }], court: [{ kind: 'bell' }], lamp: [{ light: 'ash' }] };
  expect(siteOf(sites, 'foe:2')).toBe(siteOf(sites, 'foe:lord'));
  expect(siteOf(sites, 'court:bell')).toBe(sites.court[0]);
  expect(siteOf(sites, 'lamp:ash')).toBe(sites.lamp[0]);
  for (const name of ['lamp:0', 'foe:3', 'court:loom', 'path', 'toString']) expect(siteOf(sites, name)).toBeUndefined();
});

it('吊り下げる目印の高さは、仮の平天井ではなく丸天井を組み立てた時と一致する', () => {
  const search = searchJourney(47081);
  const top = [...search({ depth: 11 }, 'landmark')][0].hit;
  expect(top.cell).toBe(880);
  expect(top.height).toBeCloseTo(7.9241, 4);
  expect([...search({ depth: 11 }, 'landmark:1')][0].hit).toEqual(top);
});

it('支道はその探索の入口の深さを使い、入り直しても同じ場所を返す', () => {
  const p = testPlaces().find((p) => p.branch === 'sunken' && p.lvl === 2);
  const hits = new Set();
  for (let seed = 641; seed < 653; seed++) {
    const site = findScene(seed, p, 'court') ?? findScene(seed, p, 'refuge');
    if (!site) continue;
    const kind = site.hit.kind;
    hits.add(site.depth);
    expect(branchAtDepth(site.depth, seed)).toBe('sunken');
    const name = ['bell', 'loom'].includes(kind) ? 'court' : 'refuge';
    expect(findScene(seed, p, name + ':' + kind, site.depth)).toEqual(site);
  }
  expect(hits.size).toBeGreaterThan(1);
});

it('天井の目印を形で探せる。支道や異界の地形の元になった層とは区別する', () => {
  const search = searchJourney(202);
  const kinds = new Set();
  for (const depth of [3, 4, 5]) {
    const site = [...search({ depth }, 'landmark:1')][0];
    kinds.add(site.hit.kind);
    expect([...search({ depth }, 'landmark:' + site.hit.kind)][0]).toEqual(site);
  }
  expect(kinds).toEqual(new Set(['lotus', 'canopy', 'vines']));
  expect(findScene(202, { realm: 'ice' }, 'landmark:lotus', 3)).toBeUndefined();
});

it('墓所の葬列の笛と天秤は入口の階ごとに分けて探せる', () => {
  const upper = { branch: 'crypt', lvl: 1 },
    deep = { branch: 'crypt', lvl: 2 };
  expect(findScene(202, upper, 'landmark:pipes')).toBeDefined();
  expect(findScene(202, deep, 'landmark:pipes')).toBeUndefined();
  expect(findScene(202, deep, 'landmark:scales-of-ash')).toBeDefined();
});

it('洞窟の片岸の森と船着き場を区別する', () => {
  const p = { depth: 3 };
  const spec = findScene(6, p, 'refuge');
  expect(spec.hit.kind).toBe('grove');
  expect(findScene(6, p, 'refuge:pier')).toBeUndefined();
  expect(findScene(6, p, 'refuge:grove')).toEqual(spec);
});

it('回廊の窓を探す。地域は特別階を優先し、見える向きも返す', () => {
  expect(findScene(202, { inter: 'town' }, 'gallery').hit).toEqual({ cell: 2982, nx: 0, nz: 1, count: 12 });
  expect(findScene(646, { depth: 6 }, 'gallery').hit).toEqual({ cell: 129, nx: 0, nz: -1, count: 12 });
  expect(findScene(202, { realm: 'ice' }, 'gallery', 6)).toBeUndefined();
});
it('列柱を追加する前に始めた探索では、同じ廃墟の窓を元の位置に置く', async () => {
  const { adventure } = await import('../../src/lib/state.ts');
  const previous = adventure.runState;
  try {
    adventure.runState = { ...previous, layout: 5 };
    expect(findScene(646, { depth: 6 }, 'gallery').hit).toEqual({ cell: 133, nx: 0, nz: -1, count: 12 });
  } finally {
    adventure.runState = previous;
  }
});
it('同じ探索の異界の門だけを列挙する。入り口がない場合も、再現用の深さは指定できる', async () => {
  const { generate, levelSeed } = await import('../../src/lib/levels.ts');
  const { adventure, currentLocation } = await import('../../src/lib/state.ts');
  const { FINAL_DEPTH } = await import('../../src/lib/world.ts');
  const seed = 6,
    scan = searchJourney(seed);
  const expected = [];
  adventure.runSeed = seed;
  for (let depth = 2; depth < FINAL_DEPTH; depth++) {
    Object.assign(currentLocation, { depth, branch: null, inter: null, realm: null });
    const p = generate(levelSeed(), depth).portal;
    if (p) expected.push([depth, p.key]);
  }
  expect(expected.length).toBeGreaterThan(0);
  const listed = [];
  for (const realm of ['ice', 'lab', 'volcano']) {
    for (const row of scan({ realm }, 'refuge')) {
      listed.push([row.depth, realm]);
      expect(Array.from(scan({ realm }, 'refuge', row.depth))).toEqual([row]);
    }
    expect(Array.from(scan({ realm }, 'refuge', 6))).toHaveLength(1);
  }
  expect(listed.sort((a, b) => a[0] - b[0])).toEqual(expected);
});
