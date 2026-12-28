import { nth } from './array.ts';
import type { Room } from './generate.ts';
import { keyedRand } from './random.ts';
import { MAP_WIDTH as W } from './world.ts';

// 配置番号6以降、廃墟の見せ場の順は柱の持ち場にも使う。階の乱数と分離し、同じ探索なら帰り道も同じにする。
export function districtVariant(region: string, runSeed: number, depth: number): number {
  const roll = keyedRand('horizon ' + region, runSeed);
  return (Math.floor(roll() * 3) + (roll() < 0.5 ? depth : depth * 2)) % 3;
}

export type Arcade = 'ring' | 'nave' | 'rays';
export const arcadePlan = (runSeed: number, depth: number, fort: boolean, index: number): Arcade =>
  nth(['ring', 'nave', 'rays'] as const, (districtVariant(fort ? 'fortress' : 'ruins', runSeed, depth) + index) % 3);

type Hall = Pick<Room, 'x' | 'y' | 'cx' | 'cy' | 'w' | 'h'>;
type Bay = [number, number];

/** 1組の柱とその間に渡す梁。外壁を伝う道と、四つの門に通じる中央の十字は空ける。
 * 柱はふだんの部屋と同じ到達性検査を通し、実際に建った組だけに梁を渡す。 */
export function arcadeBays(room: Hall, plan: Arcade): Bay[] {
  const { x, y, cx, cy, w, h } = room,
    halfX = Math.min(cx - x, x + w - 1 - cx) - 1,
    halfZ = Math.min(cy - y, y + h - 1 - cy) - 1,
    at = (u: number, v: number) => cx + u + (cy + v) * W;
  const bays: Bay[] = [];
  if (halfX < 3 || halfZ < 3) return bays;
  if (plan === 'nave') {
    // 長辺に沿う身廊。左右の柱を盾に前進するか、外側の側廊へ回る。
    const long = Math.max(halfX, halfZ),
      short = Math.min(halfX, halfZ);
    for (const side of [-1, 1]) {
      for (const edge of short >= 5 ? [2, short] : [2]) {
        const post = (s: number) => (halfX > halfZ ? at(s, side * edge) : at(side * edge, s));
        const row = [-2, 2];
        for (let i = long; i >= 4; i -= 3) row.push(i, -i);
        row.sort((a, b) => a - b);
        for (let j = 1; j < row.length; j++) bays.push([post(nth(row, j - 1)), post(nth(row, j))]);
      }
    }
    return bays;
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const post = (u: number, v: number) => at(sx * u, sz * v);
      if (plan === 'rays') {
        // 日時計の四つの放射線。柱の裏へ回ると斜めに遮蔽が続く。
        const from = post(2, 2),
          to = post(halfX, halfZ);
        if (Math.min(halfX, halfZ) >= 6) {
          const mid = post(Math.round(halfX * 0.64), Math.round(halfZ * 0.64));
          bays.push([from, mid], [mid, to]);
        } else bays.push([from, to]);
      } else {
        // 中心を囲む環廊は、内側と外側を四方向から行き来できる。
        const a = post(halfX, 2),
          b = post(2, halfZ);
        if (Math.min(halfX, halfZ) >= 5) {
          const corner = post(halfX - 1, halfZ - 1);
          bays.push([a, corner], [corner, b]);
        } else bays.push([a, b]);
        if (sx === 1) bays.push([b, post(-2, halfZ)]);
        if (sz === 1) bays.push([a, post(halfX, -2)]);
      }
    }
  // 外周の鎖は既に立てた柱をつなぐ。
  if (plan === 'rays')
    for (const side of [-1, 1]) {
      bays.push([at(halfX, side * halfZ), at(-halfX, side * halfZ)], [at(side * halfX, halfZ), at(side * halfX, -halfZ)]);
    }
  return bays;
}
