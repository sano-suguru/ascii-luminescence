import { beforeAll, describe, expect, it } from 'vitest';
import type { GenEnv } from '../../src/lib/generate.ts';
import { reachProblems } from '../reach.mjs';
import { PLACES, gen, isFinal, loadEnv } from './gen-places.ts';

let env: GenEnv;
beforeAll(async () => {
  env = await loadEnv();
});

describe('歩いて行けるか', () => {
  it('歩いて行けるかの調べ方：壁や深い水の向こうの物を見つける（作った小さな階で）', () => {
    // 70 マス×3 行。1 行目だけが床で、x=5 が壁、x=8 が深い水
    const tile = new Uint8Array(210),
      liquid = new Uint8Array(210);
    for (let x = 0; x < 70; x++) tile[70 + x] = 1;
    tile[75] = 0;
    liquid[78] = 2;
    const L = { tile, liquid, start: 71, stairs: 74, bstairs: null, portal: null, upstairs: -1, items: [{ kind: 'rune', i: 77 }] };
    expect(reachProblems(L, false)).toEqual(['物（rune） @7,1']);
    expect(reachProblems({ ...L, stairs: 80, items: [] }, false)).toEqual(['階段 @10,1']);
    expect(reachProblems({ ...L, portal: { cell: 75 }, items: [] }, false)).toEqual(['異界の門 @5,1']);
    expect(reachProblems({ ...L, stairs: -1, items: [] }, false)).toEqual(['階段が無い']);
    expect(reachProblems({ ...L, stairs: -1, items: [] }, true)).toEqual([]);
  });
  // 編集ごとに試せるよう、ブラウザと同じ条件でシードを絞る。
  it('始まりの場所から、階段・入口・門・置かれた物まで歩いて行ける（5 シード）', () => {
    const fails: string[] = [];
    for (const seed of [3, 58, 777, 4096, 31337])
      for (const pl of PLACES) {
        const missing = reachProblems(gen(env, seed, pl, seed).level, isFinal(pl));
        if (missing.length) fails.push(`シード ${seed} ${JSON.stringify(pl)}：${missing.join('、')}`);
      }
    expect(fails).toEqual([]);
  }, 30000);
  // 同じ 40 シードの階を2つの決まりで調べるので、作るのは1回だけ（階は写しを変えて調べ、元は変えない）
  describe('40 シードの全部の場所', () => {
    const exitFails: string[] = [],
      lavaFails: string[] = [];
    let exitSeen = 0,
      lavaSeen = 0;
    beforeAll(() => {
      for (let seed = 1; seed <= 40; seed++)
        for (const pl of PLACES) {
          const L = gen(env, seed, pl, seed).level,
            say = (missing: string[], to: string[]): void => {
              if (missing.length) to.push(`シード ${seed} ${JSON.stringify(pl)}：${missing.join('、')}`);
            };
          const exits = pl.branch || pl.realm ? [] : [L.portal?.cell, L.bstairs?.cell].filter((c) => c !== undefined);
          if (exits.length) {
            exitSeen++;
            say(reachProblems(L, isFinal(pl), new Set(exits)), exitFails);
          }
          const flows = [
            ...L.rooms.flatMap((r) => (r.mdata?.type === 'lavaflow' ? (r.mdata.order ?? []) : [])),
            ...L.erupts.flatMap((e) => e.order),
          ];
          if (flows.length) {
            lavaSeen++;
            const liquid = Uint8Array.from(L.liquid);
            for (const c of [...flows, ...L.solid.keys()]) liquid[c] = 3;
            say(reachProblems({ ...L, liquid }, isFinal(pl)), lavaFails);
          }
        }
    }, 90000);
    it('異界の門と脇道の入口は、道をふさがない（踏まなくても、下り階段と置かれた物まで行ける）', () => {
      expect(exitSeen).toBeGreaterThan(50);
      expect(exitFails).toEqual([]);
    });
    it('溶岩があふれ切った後も、柱や置物をよけて、下り階段と置かれた物まで行ける', () => {
      expect(lavaSeen).toBeGreaterThan(40);
      expect(lavaFails).toEqual([]);
    });
  });
  it.each([
    [36, 2563095421, 'bstairs', 469],
    [54, 4173008079, 'portal', 373],
  ] as const)('探索シード %i の廃墟で、溶岩が広がっても入口に踏み込める', (run, seed, kind, cell) => {
    const { level } = gen(env, seed, { depth: 7 }, run);
    expect(level[kind]?.cell).toBe(cell);
    const flow = level.rooms.flatMap((r) => (r.mdata?.type === 'lavaflow' ? (r.mdata.order ?? []) : []));
    expect(flow.length).toBeGreaterThan(0);
    const liquid = Uint8Array.from(level.liquid);
    for (const i of flow) liquid[i] = 3;
    expect(reachProblems({ ...level, liquid }, false)).toEqual([]);
  });
  it('転移の陣は、道をふさがない（踏まなくても、下り階段と置かれた物まで行ける。80 シード）', () => {
    const lab = PLACES.find((p) => p.realm?.key === 'lab');
    if (!lab) throw new Error('陣のある異界（realm の lab）が場所の一覧 PLACES に無い');
    const fails: string[] = [];
    let seen = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const L = gen(env, seed, lab, seed).level,
        tile = Uint8Array.from(L.tile);
      seen += L.teles.length;
      for (const t of L.teles) tile[t.a] = tile[t.b] = 0;
      const missing = reachProblems({ ...L, tile }, false);
      if (missing.length) fails.push(`シード ${seed}：${missing.join('、')}`);
    }
    expect(seen).toBeGreaterThan(80);
    expect(fails).toEqual([]);
  }, 60000);
});
