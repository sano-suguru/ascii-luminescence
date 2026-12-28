// 粒子や関数が覚えた状態が別のテストから混じるため、Vitest のファイルごとの分離が必要。
import { describe, expect, it } from 'vitest';
import * as LO from '../../src/lib/loop.ts';
import * as RE from '../../src/lib/render.ts';
import { caseOut } from './case-out.mjs';
import { fakeDom, fnv } from './fight-cases.mjs';
import { NAMES, loopCases } from './loop-cases.mjs';

describe('指紋', () => {
  it('大きさ・メインループ・画質・描画の土台（12の場合、10の関数）の指紋', async () => {
    const all = await loopCases({ ...LO, ...RE }, 12, fakeDom()),
      lines = all.split('\n'),
      calls = lines.flatMap((l) => JSON.parse(l).calls),
      st = calls.filter((c) => c.name === 'tick').map((c) => JSON.parse(c.state));
    // 場合が中身を通っているか：全部の関数を呼び、階を移り、明るくなり、置いたカメラで描き、画質を下げて戻し、例外を出さない
    expect([lines.length, new Set(calls.map((c) => c.name))]).toEqual([12, new Set(NAMES)]);
    expect(calls.filter((c) => c.threw).length).toBe(0);
    expect(st.filter((s) => s.here[1]).length).toBeGreaterThan(100);
    expect(st.filter((s) => s.here[0] < 1 && !s.here[1]).length).toBeGreaterThan(100);
    expect(st.filter((s) => s.gfx[4]).length).toBeGreaterThan(1000);
    expect(st.filter((s) => s.gfx[2].prev).length).toBeGreaterThan(500);
    expect(st.filter((s) => s.gfx[2].done).length).toBeGreaterThan(500);
    expect(new Set(st.map((s) => s.gfx[0])).size).toBeGreaterThan(3);
    expect(calls.filter((c) => c.log.includes('"render"')).length).toBeGreaterThan(100);
    caseOut('loop', all);
    expect([fnv(all), all.length]).toEqual(['449b8ae9', 25977507]);
  }, 180000);
});
