// 体の地（src/lib/bodies/backing.ts）：地を敷く種類の体で、丸が体の外へはみ出さないか、文字の間を埋めるか、乱数を引かないか、手足と同じ部位で動くか。
import { describe, expect, it } from 'vitest';
import { must } from '../../src/lib/array.ts';
import { makeBacking, withBacking } from '../../src/lib/bodies/backing.ts';
import { addLooks, buildForm } from '../../src/lib/bodies/build.ts';
import { MTYPES } from '../../src/lib/creatures.ts';

addLooks();
const solid = Object.entries(MTYPES).filter(([, ty]) => ty.solid);
type P = { x: number; y: number; z: number };
const dist = (a: P, b: P): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('体の地', () => {
  it('地を敷く種類がある', () => expect(solid.length).toBeGreaterThan(0));
  it.each(solid)('%s：丸は、同じ部位の一番近い文字から大きくはみ出さず、文字より少ない', (_k, ty) => {
    const form = buildForm(ty),
      back = makeBacking(form, ty.col);
    expect(back.length).toBeGreaterThan(form.length * 0.3);
    expect(back.length).toBeLessThan(form.length);
    for (const b of back) {
      expect(b.back).toBe(true);
      const same = form.filter((p) => p.part === b.part && p.piv === b.piv),
        near = Math.min(...same.map((p) => dist(p, b)));
      expect(b.s / 2).toBeGreaterThan(0);
      expect(b.s / 2).toBeLessThan(near + 0.05);
      for (const v of [b.x, b.y, b.z, b.s, ...must(b.col)]) expect(Number.isFinite(v)).toBe(true);
    }
  });
  it.each(solid)('%s：同じ形からは、いつも同じ物を1度だけ作り、元の形は変えない', (_k, ty) => {
    const form = buildForm(ty),
      n = form.length,
      mr = Math.random;
    Math.random = () => {
      throw new Error('乱数を引いた');
    };
    try {
      const a = withBacking(form, ty.col);
      expect(withBacking(form, ty.col)).toBe(a);
      expect(a.slice(0, n)).toEqual([...form]);
      expect(makeBacking(form, ty.col)).toEqual(a.slice(n));
      expect(form.length).toBe(n);
    } finally {
      Math.random = mr;
    }
  });
});
