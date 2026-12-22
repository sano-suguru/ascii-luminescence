// 当たりの手応えの表（src/lib/feel.ts）の単体テスト：全部の武器の攻撃が表にあるか、軽い攻撃と重い攻撃の間（ヒットストップ）の差、当たった時に起きる事、傷を受けた向き。
import { beforeEach, describe, expect, it } from 'vitest';
import { FEEL, feltFrom, impact, lurchOf, stopMs } from '../../src/lib/feel.ts';
import { RUNE_DEF } from '../../src/lib/runes.ts';
import { buf, clock, fight, player, vfx } from '../../src/lib/state.ts';

const mob = (o = {}) => ({ x: 0, y: 0, z: -2, ty: { scale: 1 }, ...o });
beforeEach(() => {
  Object.assign(player, { x: 0, z: 0, yaw: 0, eye: 1.6 });
  fight.hitStopUntil = 0;
  vfx.shake = 0;
  buf.pN = 0;
  clock.time = 10;
});
describe('当たりの手応え', () => {
  it('全部の武器の、全部の撃ち方と素手が表にある', () => {
    // 両手の武器は、左右の撃ち方（L・R）で見る
    const used = Object.entries(RUNE_DEF)
      .filter(([, d]) => d.cat === 'atk')
      .flatMap(([k, d]) => (d.two ? [d.L, d.R] : [k]));
    expect(used.length).toBe(14);
    for (const k of [...used, 'bare']) expect(FEEL[k], k).toBeTruthy();
  });
  it('両手の武器の重い方と、溜める一撃は、軽い攻撃の倍より長く止まる。光の帯・矢の雨・連弩は止めない', () => {
    for (const k of ['gsweep', 'gwave', 'bpower', 'star', 'mmoon']) expect(stopMs(k, false), k).toBeGreaterThan(65);
    for (const k of ['bolt', 'mshot', 'bare']) expect(stopMs(k, false), k).toBeLessThan(42);
    for (const k of ['beam', 'rain', 'rapid']) expect(stopMs(k, false), k).toBe(0);
    for (const k in FEEL) expect(stopMs(k, true), k).toBeGreaterThan(stopMs(k, false));
  });
  it('当たると、火花が出て、体は叩いた向きへのけぞり、すぐ戻る。重い攻撃ほど大きい', () => {
    const light = mob(),
      heavy = mob();
    impact(light, 'bolt', [1, 1, 1]);
    const n = buf.pN;
    impact(heavy, 'bpower', [1, 1, 1]);
    expect(n).toBeGreaterThan(0);
    expect(buf.pN - n).toBeGreaterThan(n * 2);
    const [, a] = lurchOf(light),
      [, b] = lurchOf(heavy);
    expect(a).toBeLessThan(0);
    expect(b).toBeLessThan(a * 2);
    clock.time += 0.3;
    expect(lurchOf(heavy)).toEqual([0, 0]);
  });
  it('続けて当たっても、止まり続けない', () => {
    impact(mob(), 'gwave', [1, 1, 1]);
    const u = fight.hitStopUntil;
    expect(u).toBeGreaterThan(0);
    for (let k = 0; k < 5; k++) impact(mob(), 'gwave', [1, 1, 1]);
    expect(fight.hitStopUntil - u).toBeLessThan(20);
  });
  it.each([
    ['前', 0, 0, -3, 0, 1],
    ['右', 0, 3, 0, 1, 0],
    ['後ろ', 0, 0, 3, 0, -1],
    ['左を向いて、左から', Math.PI / 2, -3, 0, 0, 1],
    ['左を向いて、奥から', Math.PI / 2, 0, -3, 1, 0],
  ])('傷の向き：%s', (_, yaw, x, z, hx, hy) => {
    player.yaw = yaw;
    feltFrom(x, z, 3);
    const k = Math.hypot(vfx.hurtX, vfx.hurtY);
    expect(k).toBeGreaterThan(0.5);
    expect(vfx.hurtX / k).toBeCloseTo(hx);
    expect(vfx.hurtY / k).toBeCloseTo(hy);
  });
});
