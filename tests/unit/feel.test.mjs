import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FEEL, feltFrom, impact, lurchOf, stopMs } from '../../src/lib/feel.ts';
import { RUNE_DEF } from '../../src/lib/runes.ts';
import { renderCounts, clock, fight, player, vfx } from '../../src/lib/state.ts';

const mob = (o = {}) => ({ x: 0, y: 0, z: -2, ty: { scale: 1 }, ...o });
beforeEach(() => {
  Object.assign(player, { x: 0, z: 0, yaw: 0, eye: 1.6 });
  fight.hitStopUntil = 0;
  vfx.shake = 0;
  renderCounts.particleCount = 0;
  clock.gameTimeSeconds = 10;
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
    const n = renderCounts.particleCount;
    impact(heavy, 'bpower', [1, 1, 1]);
    expect(n).toBeGreaterThan(0);
    expect(renderCounts.particleCount - n).toBeGreaterThan(n * 2);
    const [, a] = lurchOf(light),
      [, b] = lurchOf(heavy);
    expect(a).toBeLessThan(0);
    expect(b).toBeLessThan(a * 2);
    clock.gameTimeSeconds += 0.3;
    expect(lurchOf(heavy)).toEqual([0, 0]);
  });
  it('続けて当たっても、止まり続けない', () => {
    // 一振りで何体にも当たる間隔を、ほかのテストにCPUを譲った長さで決めない。
    let now = 1000;
    const timer = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const hit = () => impact(mob(), 'gwave', [1, 1, 1]);
    try {
      hit();
      const duration = stopMs('gwave', false),
        first = fight.hitStopUntil;
      expect(first).toBe(now + duration);
      for (let k = 0; k < 5; k++) {
        now += 2;
        hit();
      }
      const end = fight.hitStopUntil;
      expect(end - first).toBeLessThan(20);
      expect(end).toBe(now + duration);
      // 一度動けるようになったら、次の90ミリ秒は止めない。
      for (const elapsed of [0, 45, 90]) {
        now = end + elapsed;
        hit();
        expect(fight.hitStopUntil).toBe(end);
      }
      now = end + 91;
      hit();
      expect(fight.hitStopUntil).toBe(now + duration);
    } finally {
      timer.mockRestore();
    }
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
