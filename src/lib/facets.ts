import type { Inscribe } from './architecture.ts';
import { nth } from './array.ts';
import type { Color } from './color.ts';
import type { Level } from './generate.ts';
import { CELL, MAP_WIDTH as W, TILE_FLOOR, TILE_CRYSTAL, cellCenter } from './world.ts';

const sides = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

// 高さの違う結晶の隙間から奥は見えるが、根元の氷は一マスをふさぐ。
// 歩ける床に向いた断面だけをつなぐ。
export function crystalEdges(l: Pick<Level, 'tile' | 'xtalCol'>, put: Inscribe): void {
  for (const [i, c] of l.xtalCol) {
    if (l.tile[i] !== TILE_CRYSTAL) continue;
    const [x, z] = cellCenter(i),
      facet: Color = [nth(c, 0), nth(c, 1), nth(c, 2)];
    for (const [nx, nz] of sides) {
      if (l.tile[i + nx + nz * W] !== TILE_FLOOR) continue;
      const yaw = Math.atan2(nx, nz),
        high = ((i + nx + 2 * nz) % 3) - 1;
      for (let k = -2; k <= 2; k++) {
        const s = k * (CELL / 5),
          a = CELL * 0.47;
        const xx = x + nx * a + nz * s,
          zz = z + nz * a - nx * s;
        const fall = Math.abs(k - high);
        put(xx, 0.19 + 0.04 * (3 - fall), zz, yaw, 0.4, k === high ? '#' : '=', facet, k === high ? 0.26 : 0.39, i);
        const rise = 0.73 - 0.105 * fall;
        const ch = k === high ? '^' : k < high ? '/' : '\\';
        put(xx - 0.1 * nx, rise, zz - 0.1 * nz, yaw, 0.4, ch, facet, k === high ? 0.53 : 0.3, i);
      }
    }
  }
}
