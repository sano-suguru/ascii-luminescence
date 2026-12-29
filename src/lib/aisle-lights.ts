import { nth } from './array.ts';
import { clamp } from './rng.ts';
import { CELL, MAP_WIDTH as W } from './world.ts';

/** 入口から冠へ向かう三つの灯の残像。位置を決めるのは床の道筋と時刻だけ。
 * 床の縁を流れ、角では前後の辺の中点を二次曲線でつないで滑らかに曲がる。 */
export function aisleLights(
  path: readonly number[],
  t: number,
  emit: (x: number, y: number, z: number, legend: number, tail: number, strength: number) => void,
): void {
  const end = path.length - 2;
  // 列を繰り返す。一番近くの列が見えるまで長い道を待たなくてよい。
  for (let front = (t * 1.7) % 7; front < end + 2; front += 7) {
    for (let j = 0; j < 3; j++) {
      for (let tail = 0; tail < 4; tail++) {
        const d = front - j * 0.69 - tail * 0.12;
        if (d <= 0.5 || d >= end) continue;
        const k = Math.round(d),
          cell = nth(path, k),
          enter = cell - nth(path, k - 1),
          leave = nth(path, k + 1) - cell,
          u = d - k + 0.5,
          v = 1 - u;
        const ax = enter % W,
          az = Math.trunc(enter / W),
          bx = leave % W,
          bz = Math.trunc(leave / W);
        // 燭台・鐘・鏡は同じ軌跡に重ねず、左右と高さをずらす。
        const side = j === 1 ? -0.54 : 0.54,
          x = ((cell % W) + 0.5 + (bx * u * u - ax * v * v) / 2) * CELL - side * (az * v + bz * u),
          z = (Math.floor(cell / W) + 0.5 + (bz * u * u - az * v * v) / 2) * CELL + side * (ax * v + bx * u),
          y = 0.4 + 0.1 * j + 0.09 * Math.sin(d * 2.1 + j);
        emit(x, y, z, j, tail, clamp(Math.min(d - 0.5, end - d), 0, 1));
      }
    }
  }
}
