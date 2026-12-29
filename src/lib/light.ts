import { nth } from './array.ts';
import { CELL, MAP_HEIGHT, MAP_WIDTH, CELL_COUNT, TILE_PILLAR, TILE_WALL } from './world.ts';

/** 灯り（位置と届く半径。vis はその灯りから見えるマス） */
export interface Light {
  x: number;
  y: number;
  z: number;
  rad: number;
  vis: ArrayLike<number>;
}
/** topLights が読む灯り。迷宮の生成の灯りは、作ったばかりだと vis がまだ null（ref を使って選ぶ時は、入っていること） */
export type LitLight = Omit<Light, 'vis'> & { vis: ArrayLike<number> | null };

// マスの中心に置いた灯りは、同じ方向へ同じ刻みで進む。通過するマスと、
// その中で柱の芯から 0.5 未満まで寄るかだけを覚える。壁や柱の有無は毎回調べる。
interface Pass {
  offset: number;
  pillar: boolean;
}
interface Ray {
  dx: number;
  dz: number;
  dist: number;
  path: Pass[];
}
const RADIUS = 9;
const samples = (dist: number): number => Math.max(1, Math.ceil(dist / 0.3));
const hitsPillar = (x: number, z: number, a: number, b: number): boolean => Math.hypot(x - (a + 0.5) * CELL, z - (b + 0.5) * CELL) < 0.5;
let rays: Ray[] | undefined;

function centered(): Ray[] {
  const out: Ray[] = [];
  for (let dz = -RADIUS; dz <= RADIUS; dz++)
    for (let dx = -RADIUS; dx <= RADIUS; dx++) {
      const dist = Math.hypot(dx * CELL, dz * CELL);
      if (dist > RADIUS * CELL) continue;
      const path: Pass[] = [];
      const steps = samples(dist);
      // 通常の灯りと同じ間隔で進み、同じマスへの連続した歩みをまとめる。
      for (let s = 1; s < steps; s++) {
        const t = s / steps,
          x = CELL / 2 + dx * CELL * t,
          z = CELL / 2 + dz * CELL * t,
          a = Math.floor(x / CELL),
          b = Math.floor(z / CELL);
        if (a === dx && b === dz) break;
        const offset = b * MAP_WIDTH + a,
          pillar = hitsPillar(x, z, a, b),
          last = path.at(-1);
        if (last?.offset === offset) last.pillar ||= pillar;
        else path.push({ offset, pillar });
      }
      out.push({ dx, dz, dist, path });
    }
  return out;
}

/** 灯りから見えるマス（壁と柱で遮る）。tile はマスごとのタイルの種類 */
export function computeVis(L: Pick<Light, 'x' | 'z' | 'rad'>, tile: ArrayLike<number>, visible?: (cell: number) => void): Uint8Array {
  const vis = new Uint8Array(CELL_COUNT);
  const lcx = Math.floor(L.x / CELL),
    lcz = Math.floor(L.z / CELL),
    reach = L.rad + CELL;
  if (reach <= RADIUS * CELL && L.x === (lcx + 0.5) * CELL && L.z === (lcz + 0.5) * CELL) {
    const origin = lcz * MAP_WIDTH + lcx;
    rays ??= centered();
    direction: for (const { dx, dz, dist, path } of rays) {
      if (dist > reach) continue;
      const cx = lcx + dx,
        cz = lcz + dz;
      if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT) continue;
      for (const step of path) {
        const t = tile[origin + step.offset];
        if (t === TILE_WALL || (t === TILE_PILLAR && step.pillar)) continue direction;
      }
      const i = cz * MAP_WIDTH + cx;
      vis[i] = 1;
      visible?.(i);
    }
    return vis;
  }
  // 壁付きの松明など中心からずれた灯りや、広い範囲を照らす灯りは位置からたどる。
  const r = Math.ceil(L.rad / CELL) + 1;
  for (let dz = -r; dz <= r; dz++)
    for (let dx = -r; dx <= r; dx++) {
      const cx = lcx + dx,
        cz = lcz + dz;
      if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT) continue;
      const tx = (cx + 0.5) * CELL,
        tz = (cz + 0.5) * CELL,
        ddx = tx - L.x,
        ddz = tz - L.z,
        dist = Math.hypot(ddx, ddz);
      if (dist > L.rad + CELL) continue;
      const steps = samples(dist);
      let ok = true,
        px = -1,
        pz = -1;
      for (let s = 1; s < steps; s++) {
        const f = s / steps,
          sx = L.x + ddx * f,
          sz = L.z + ddz * f,
          ccx = Math.floor(sx / CELL),
          ccz = Math.floor(sz / CELL);
        // 前の一歩と同じ、何も無いマスなら、もう調べない
        if (ccx === px && ccz === pz) continue;
        if (ccx === cx && ccz === cz) break;
        const tt = tile[ccz * MAP_WIDTH + ccx];
        if (tt !== TILE_PILLAR) {
          px = ccx;
          pz = ccz;
        }
        if (tt === TILE_WALL) {
          ok = false;
          break;
        }
        if (tt === TILE_PILLAR && hitsPillar(sx, sz, ccx, ccz)) {
          ok = false;
          break;
        }
      }
      if (ok) {
        const i = cz * MAP_WIDTH + cx;
        vis[i] = 1;
        visible?.(i);
      }
    }
  return vis;
}

/** マス ref が見える灯りの番号（小さい順）。ref が負なら全部 */
export function litAt(lights: readonly LitLight[], ref: number): number[] {
  const out: number[] = [];
  let li = -1;
  for (const L of lights) {
    li++;
    if (ref >= 0) {
      if (L.vis === null) throw new TypeError('灯りの見えるマス vis が、まだ無い');
      if (!L.vis[ref]) continue;
    }
    out.push(li);
  }
  return out;
}

/**
 * 点 (x, y, z) を照らす強い灯りを3つまで選び、番号を outI に、重みを outW に、o 番目から書く。
 * nx が null でなければ、面の向き (nx, ny, nz) で重みを変える。ref が 0 以上なら、そのマスが見える灯りだけ。
 * 同じマスの点を続けて調べる時は、そのマスの litAt を1回だけ作って渡す。open を渡すと、灯りの番号と重みを受け取って、その灯りの届く割合を返す（影）
 */
export function topLights(
  lights: readonly LitLight[],
  x: number,
  y: number,
  z: number,
  nx: number | null,
  ny: number,
  nz: number,
  ref: number,
  outI: { [i: number]: number },
  outW: { [i: number]: number },
  o: number,
  lit: readonly number[] = litAt(lights, ref),
  open?: (li: number, w: number) => number,
): void {
  let i0 = -1,
    i1 = -1,
    i2 = -1,
    w0 = 0,
    w1 = 0,
    w2 = 0;
  for (const li of lit) {
    const L = nth(lights, li),
      dx = L.x - x,
      dy = L.y - y,
      dz = L.z - z,
      d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= L.rad * L.rad) continue;
    const d = Math.sqrt(d2),
      f = 1 - d / L.rad;
    let w = f * f * (1 + 0.5 * f * f);
    if (nx !== null) {
      const nd = (nx * dx + ny * dy + nz * dz) / Math.max(d, 1e-3);
      w *= Math.max(0, nd * 0.62 + 0.38);
    }
    if (w <= 0.002) continue;
    if (open) {
      w *= open(li, w);
      if (w <= 0.002) continue;
    }
    if (w > w0) {
      i2 = i1;
      w2 = w1;
      i1 = i0;
      w1 = w0;
      i0 = li;
      w0 = w;
    } else if (w > w1) {
      i2 = i1;
      w2 = w1;
      i1 = li;
      w1 = w;
    } else if (w > w2) {
      i2 = li;
      w2 = w;
    }
  }
  outI[o] = i0;
  outI[o + 1] = i1;
  outI[o + 2] = i2;
  outW[o] = w0;
  outW[o + 1] = w1;
  outW[o + 2] = w2;
}

/** 手元の灯り（ランタン）の色 */
export const LANTERN = [0.6, 0.58, 0.86];
