import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lookup, must } from '../../src/lib/array.ts';
import { makeBacking, withBacking } from '../../src/lib/bodies/backing.ts';
import { beastSamples } from '../../src/lib/bodies/lords.ts';
import { addLooks, buildForm } from '../../src/lib/bodies/build.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { mulberry32 } from '../../src/lib/rng.ts';

addLooks();
const solid = Object.entries(MONSTER_TYPES).filter(([, ty]) => ty.solid);
// 表の外で作られる大きな体（src/lib/levels.ts・generate.ts・gallery.ts）
const boss = ['olddragon', 'deepkraken', 'lichking', 'spiderqueen', 'nagaqueen', 'shadowking', 'shadowbeast'].map(
  (form) => [form, { ...lookup(MONSTER_TYPES, 'T'), look: null, form, scale: 2, boss: true }] as const,
);
const beasts = beastSamples().map(
  (b) => [b.name, { ...lookup(MONSTER_TYPES, 'T'), ...b, look: null, form: 'beast', beast: true }] as const,
);
type P = { x: number; y: number; z: number };
const dist = (a: P, b: P): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** 時計を進めながら、出来上がるまで描いた時の形と、かかったフレーム数 */
function grown(form: ReturnType<typeof buildForm>, col: (typeof MONSTER_TYPES)[string]['col']) {
  for (let t = 1; t < 100; t++) {
    const b = withBacking(form, col, t);
    if (b !== form) return { body: b, frames: t };
  }
  throw new Error('出来上がらない');
}

describe('体の地', () => {
  // 形は見た目の乱数で毎回少し変わるので、決まった種で作る
  const real = Math.random;
  beforeEach(() => {
    Math.random = mulberry32(7);
  });
  afterEach(() => {
    Math.random = real;
  });
  it('敷かないのは、透けるのが持ち味の物（幽霊・リッチ・鬼火・ゼリー・ブロート・光のハウンド）だけ', () =>
    expect(
      Object.keys(MONSTER_TYPES)
        .filter((k) => !lookup(MONSTER_TYPES, k).solid)
        .sort(),
    ).toEqual(['J', 'L', 'P', 'W', 'Zl', 'b', 'w']));
  it.each([...solid, ...boss])('%s：丸は、同じ部位の一番近い文字から、文字1つ分より外へ出ず、文字より少ない', (_k, ty) => {
    const form = buildForm(ty),
      back = makeBacking(form, ty.col);
    expect(back.length).toBeGreaterThan(0);
    expect(back.length).toBeLessThan(form.length * 0.6);
    // 近くの文字だけを比べる（二つ目の姿は、全部の組だと多すぎるので、間引く）
    for (const b of back.filter((_, i) => i % Math.ceil(back.length / 400) === 0)) {
      expect(b.back).toBe(true);
      if (b.part !== 'wing') {
        const same = form.filter((p) => p.part === b.part),
          near = Math.min(...same.map((p) => dist(p, b))),
          size = must(same.map((p) => p.s).sort((x, y) => x - y)[same.length >> 1]);
        expect(b.s / 2).toBeGreaterThan(0);
        expect(b.s / 2).toBeLessThan(near + size);
      }
      for (const v of [b.x, b.y, b.z, b.s, ...must(b.col)]) expect(Number.isFinite(v)).toBe(true);
    }
  });
  it.each(beasts)('忘れられた獣 %s：胴の節々まで地がある', (_k, ty) => {
    const form = buildForm(ty),
      trunk = form.some((p) => p.part === 'seg') ? 'seg' : 'body';
    expect(makeBacking(form, ty.col).filter((b) => b.part === trunk).length).toBeGreaterThan(
      form.filter((p) => p.part === trunk).length * 0.1,
    );
  });
  it('薄い部位の折れ目も、遠くに孤立した文字が加わる前と同じ色と奥行きで埋める', () => {
    const body = Array.from({ length: 25 }, (_, i) => ({
      x: ((i % 5) - 2) * 0.07,
      y: 1 + Math.floor(i / 5) * 0.07,
      z: i % 5 === 2 ? -0.025 : 0.025,
      part: 'body',
      g: 1,
      b: 1,
      s: 0.1,
      ph: 0,
      piv: 0,
      pz: 0,
      col: [0.4 + i * 0.01, 1 - i * 0.01, 0.7] as const,
    }));
    const col = lookup(MONSTER_TYPES, 'T').col;
    const near = makeBacking(body, col);
    expect(near.length).toBeGreaterThan(1);
    expect(near.some((q) => q.x < 0)).toBe(true);
    // これだけ離すと、3軸の範囲を掛けた升目の数は配列の上限を超える。
    const lone = { ...must(body[0]), x: 12, y: 13, z: -12 };
    expect(makeBacking([...body, lone], col)).toEqual(near);
    expect(makeBacking([lone, ...body], col)).toEqual(near);
  });
  it('翼には敷かない（薄い面なので、地が手前の文字を隠して裂けて見える）', () => {
    for (const ty of [lookup(MONSTER_TYPES, 'D'), lookup(MONSTER_TYPES, 'v'), lookup(MONSTER_TYPES, 'A')])
      expect(makeBacking(buildForm(ty), ty.col).some((b) => b.part === 'wing')).toBe(false);
  });
  it.each(['T', 'O', 'Y', 'Uw'])('%s：太い体では、文字の3つに1つほどまで丸がある（部位ごと抜けていない）', (k) => {
    const ty = lookup(MONSTER_TYPES, k),
      form = buildForm(ty),
      back = makeBacking(form, ty.col);
    expect(back.length).toBeGreaterThan(form.length * 0.2);
    for (const part of ['body', 'legL', 'legR'])
      expect(back.filter((b) => b.part === part).length, part).toBeGreaterThan(form.filter((p) => p.part === part).length * 0.1);
  });
  it.each([...solid, ...boss])('%s：同じ形からは、いつも同じ物を1度だけ作り、元の形は変えない。乱数も引かない', (_k, ty) => {
    const form = buildForm(ty),
      n = form.length,
      mr = Math.random;
    Math.random = () => {
      throw new Error('乱数を引いた');
    };
    try {
      const { body } = grown(form, ty.col);
      expect(withBacking(form, ty.col, 100)).toBe(body);
      expect(body.slice(0, n)).toEqual([...form]);
      expect(makeBacking(form, ty.col)).toEqual(body.slice(n));
      expect(form.length).toBe(n);
    } finally {
      Math.random = mr;
    }
  });
  it('ふつうの大きさの体は、初めて描くフレームで出来上がる。王の影の二つ目の姿は、変身の間（1秒ほど）に出来上がる', () => {
    const of = (ty: (typeof MONSTER_TYPES)[string], t: number) => withBacking(buildForm(ty), ty.col, t).some((p) => p.back);
    expect(of(lookup(MONSTER_TYPES, 'T'), -1)).toBe(true);
    expect(of(lookup(MONSTER_TYPES, 'g'), -2)).toBe(true);
    const [, beast] = must(boss.at(-1));
    const { frames } = grown(buildForm(beast), beast.col);
    expect(frames).toBeGreaterThan(3);
    expect(frames).toBeLessThan(40);
  });
});
