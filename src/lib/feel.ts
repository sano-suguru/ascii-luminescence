// 当たりの手応え：攻撃の種類ごとの重さと当たり方の表 FEEL と、当たった時の間（ヒットストップ）・火花・のけぞり・揺れ・音（impact）。
// 軽い攻撃ほど間が短く、火花が小さく、音が高い。重い攻撃ほど、長く止まり、体が大きくのけぞり、低い音が重なる。光の帯のように続けて当たる物は止めない。
// 傷を受けた向き（feltFrom）もここで決める（赤い縁と、頭の傾き。src/lib/render.ts の uHurtDir と src/lib/player.ts の updatePlayer が読む）。
// 状態の入れ物 fight（ヒットストップの終わり）・vfx・player・clock に頼る。呼ぶのは src/lib/combat.ts の applyHit と hurtPlayer。
// 乱数：粒は look の中で mr() だけを引く。
import { nth } from './array.ts';
import { sImpact } from './audio.ts';
import { G } from './glyphs.ts';
import { mCenter } from './math.ts';
import { spawn } from './particles.ts';
import { look, mr } from './random.ts';
import { type Mob, clock, fight, player, vfx } from './state.ts';

/** 当たり方：切る・刺さる・弾ける（鈍い）・焼く（続く）・殴る */
export type Bite = 'cut' | 'stab' | 'blunt' | 'burn' | 'punch';
/** 攻撃の種類（術の atk）ごとの、重さ（0 から 1）と当たり方 */
export const FEEL: Record<string, { heft: number; bite: Bite }> = {
  bare: { heft: 0.35, bite: 'punch' },
  blade: { heft: 0.45, bite: 'cut' },
  dash: { heft: 0.55, bite: 'cut' },
  gsweep: { heft: 0.9, bite: 'cut' },
  gwave: { heft: 1, bite: 'cut' },
  bolt: { heft: 0.3, bite: 'stab' },
  rapid: { heft: 0.22, bite: 'stab' },
  rshot: { heft: 0.55, bite: 'stab' },
  rain: { heft: 0.15, bite: 'stab' },
  bpower: { heft: 0.85, bite: 'stab' },
  mshot: { heft: 0.35, bite: 'blunt' },
  orb: { heft: 0.6, bite: 'blunt' },
  star: { heft: 0.95, bite: 'blunt' },
  mmoon: { heft: 0.9, bite: 'blunt' },
  beam: { heft: 0.08, bite: 'burn' },
};
/** この重さより軽い攻撃は、止めない */
const STOP_MIN = 0.3;
/** 攻撃の種類 atk で当たった時の、止まるミリ秒（倒した時は長い。軽い攻撃は、倒した時だけ短く止まる） */
export function stopMs(atk: string | undefined, kill: boolean): number {
  const h = FEEL[atk ?? '']?.heft ?? STOP_MIN;
  return Math.round((h < STOP_MIN ? 0 : 18 + 62 * h) + (kill ? 25 : 0));
}
/** 生き物 m に、攻撃の種類 atk が当たった手応え（倒したかは m.dead で見る。色 c は性質の色） */
export function impact(m: Mob, atk: string | undefined, c: readonly number[]): void {
  const f = FEEL[atk ?? ''];
  if (!f) return;
  const now = performance.now(),
    ms = stopMs(atk, m.dead);
  // 続けて当たる時は、前の間が終わって少したってから止める（止まり続けない）
  if (ms > 0 && now > fight.hitStopUntil + 90) fight.hitStopUntil = now + ms;
  else if (ms > 0 && fight.hitStopUntil > now) fight.hitStopUntil = Math.max(fight.hitStopUntil, now + ms);
  const [x, y0, z] = mCenter(m),
    // 高さは、体の真ん中より目の高さに寄せる（近い大物の足元で光ると、照準の先に見えない）
    y = y0 + (player.eye - 0.25 - y0) * 0.6,
    dx = x - player.x,
    dz = z - player.z,
    d = Math.hypot(dx, dz) || 1,
    ux = dx / d,
    uz = dz / d,
    r = 0.35 * m.ty.scale,
    // 当たった所：体の、こちらを向いた面
    px = x - ux * r,
    pz = z - uz * r;
  m.lurch = { x: ux, z: uz, k: f.heft * (m.ty.boss || m.ty.heavy ? 0.5 : 1), t: clock.time };
  if (f.heft >= 0.5) vfx.shake = Math.max(vfx.shake, 0.24 * f.heft);
  sImpact(f.bite, f.heft, x, z);
  // 止まっている間の絵がそのまま手応えになるように、粒は初めから広がった形（斬った線・抜けた矢・輪）に置き、間が明けると飛び散る
  look(() => {
    const put = (a: number, up: number, back: number, vk: number, g: string, sz: number, k: number, life: number): void => {
      // a は横（右）、up は上、back は体の裏へのずれ。vk は、その向きへ飛ぶ速さの倍率
      const ox = -uz * a + ux * back,
        oz = ux * a + uz * back;
      spawn(px + ox, y + up, pz + oz, ox * vk, up * vk, oz * vk, life, G(g), sz, nth(c, 0) * k, nth(c, 1) * k, nth(c, 2) * k, 3);
    };
    const h = f.heft,
      life = 0.16 + 0.16 * h;
    if (f.bite === 'cut') {
      // 斬った線（右上から左下。重いほど長く太く、水平に近い）
      const n = Math.round(7 + 11 * h),
        len = 0.55 + 0.9 * h,
        lean = h > 0.8 ? 0.22 : 0.8;
      for (let q = 0; q < n; q++) {
        const s2 = (q / (n - 1)) * 2 - 1;
        put(s2 * len, s2 * len * lean, -0.1, 3.2, h > 0.8 ? '=' : '/', (0.12 + 0.2 * h) * (1.15 - Math.abs(s2) * 0.6), 1.5, life);
      }
    } else if (f.bite === 'stab') {
      // 刺さった所から四方へ走る短い線（重いほど長く、八方へ）と、体の裏へ抜ける欠片
      const arms = h > 0.5 ? 8 : 4,
        step = Math.round(2 + 4 * h),
        off = arms === 4 ? Math.PI / 4 : 0;
      for (let q = 0; q < arms; q++) {
        const a = (q / arms) * Math.PI * 2 + off,
          g = nth(['-', '/', '|', '\\'], Math.round(a / (Math.PI / 4)) % 4);
        for (let w = 1; w <= step; w++) {
          const rr = (w / step) * (0.3 + 1.1 * h);
          put(Math.cos(a) * rr, Math.sin(a) * rr, -0.15, 2.5, g, (0.12 + 0.14 * h) * (1.2 - (w / step) * 0.6), 1.5, life);
        }
      }
      for (let q = 0; q < 2 + 5 * h; q++)
        put((mr() - 0.5) * 0.25, (mr() - 0.4) * 0.25, 0.3 + mr() * 0.6, 3.5, '*', 0.08 + 0.1 * h, 1.4, life + 0.06);
    } else if (f.bite === 'burn') {
      for (let q = 0; q < 2; q++) put((mr() - 0.5) * 0.5, (mr() - 0.5) * 0.5, 0, 1.5, '.', 0.1, 2, 0.3);
    } else {
      // 当たった面に広がる輪（殴る：小さく1重。弾ける：重いほど大きく、2重）
      for (const [rr, m2] of f.bite === 'punch' || h < 0.5 ? [[1, 1] as const] : [[1, 1] as const, [0.55, 0.8] as const]) {
        const n = Math.round((8 + 10 * h) * m2),
          rad = (0.25 + 0.55 * h) * rr;
        for (let q = 0; q < n; q++) {
          const a = (q / n) * Math.PI * 2;
          put(
            Math.cos(a) * rad,
            Math.sin(a) * rad,
            -0.1,
            4,
            f.bite === 'punch' ? nth(['|', '\\', '-', '/'], Math.round(a / (Math.PI / 4)) % 4) : 'o',
            0.1 + 0.12 * h,
            1.4,
            life,
          );
        }
      }
    }
  });
}
/** のけぞりが戻るまでの秒 */
const LURCH_T = 0.22;
/** 当たってのけぞった体のずれ（当たってすぐが一番大きく、すぐ戻る。無ければ [0, 0]）。体の大きさに合わせる */
export function lurchOf(m: { lurch?: { x: number; z: number; k: number; t: number }; ty: { scale: number } }): [number, number] {
  const l = m.lurch;
  if (!l) return [0, 0];
  const f = (clock.time - l.t) / LURCH_T;
  if (f >= 1 || f < 0) return [0, 0];
  const k = 0.34 * l.k * Math.min(1.4, m.ty.scale) * (1 - f) * (1 - f);
  return [l.x * k, l.z * k];
}
/** 傷を受けた向き：(x, z) から来た傷を、画面の向き（右が +x、前が +y）で vfx.hurtX・hurtY に入れる。大きさは傷 n で決める */
export function feltFrom(x: number, z: number, n: number): void {
  const dx = x - player.x,
    dz = z - player.z,
    d = Math.hypot(dx, dz);
  if (d < 1e-3) return;
  const sy = Math.sin(player.yaw),
    cy = Math.cos(player.yaw),
    k = Math.min(1, 0.55 + n * 0.03);
  vfx.hurtX = ((dx * cy - dz * sy) / d) * k;
  vfx.hurtY = ((-dx * sy - dz * cy) / d) * k;
}
