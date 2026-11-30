// 生き物を作る makeMonster（src/lib/monsters.ts）の単体テスト：形を作る時に見た目の乱数を引く回数が変わっても（形を作り直した時）、
// 遊びに効く初めの値（向き・待つ秒・位相・水面に出る間・攻撃の間・体力など）は変わらないか。
// 形を作る buildForm を、乱数を余分に引く物に差し替えて比べる。差し替えが効いていることは、形が変わることで確かめる。
import { describe, expect, it, vi } from 'vitest';
import { MTYPES } from '../../src/lib/creatures.ts';
import { makeMonster } from '../../src/lib/monsters.ts';
import { mr } from '../../src/lib/random.ts';
import { mulberry32 } from '../../src/lib/rng.ts';

const extra = vi.hoisted(() => ({ n: 0 }));
vi.mock('../../src/lib/bodies/build.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/lib/bodies/build.ts')>();
  return {
    ...real,
    buildForm: (...a: Parameters<typeof real.buildForm>) => {
      for (let i = 0; i < extra.n; i++) mr();
      return real.buildForm(...a);
    },
  };
});

/** 種類 key の生き物を、決まった並びで作る（extraDraws：形を作る前に余分に引く回数） */
function make(key: string, extraDraws: number) {
  extra.n = extraDraws;
  try {
    return makeMonster({ key, cx: 5, cz: 5, g: -1, lead: true }, mulberry32(1234));
  } finally {
    extra.n = 0;
  }
}

// 形と、形が初めの値を作った後の並び（rnd）のほかの、作った時に決まる欄
const play = (m: ReturnType<typeof makeMonster>) => {
  const { form: _f, rnd: _r, ty: _t, ...rest } = m;
  return rest;
};

describe('makeMonster', () => {
  const keys = Object.keys(MTYPES);
  it('形を作る時に乱数を余分に引いても、遊びに効く初めの値は変わらない（全部の種類）', () => {
    expect(keys.length).toBeGreaterThan(30);
    for (const key of keys) expect([key, play(make(key, 7))]).toEqual([key, play(make(key, 0))]);
  });
  it('差し替えは効いている：余分に引くと、形は変わる', () => {
    const changed = keys.filter((key) => JSON.stringify(make(key, 7).form) !== JSON.stringify(make(key, 0).form));
    expect(changed.length).toBeGreaterThan(keys.length / 2);
  });
});
