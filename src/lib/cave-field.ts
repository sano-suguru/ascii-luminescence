import { must, nth } from './array.ts';
import type { Level, Room } from './generate.ts';
import { clamp } from './rng.ts';
import { CELL, MAP_HEIGHT, MAP_WIDTH, TILE_WALL } from './world.ts';

/** 点 (x, z) のあるマス（迷宮の外なら -1） */
export const cellOf = (x: number, z: number): number => {
  const cx = Math.floor(x / CELL),
    cz = Math.floor(z / CELL);
  return cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT ? -1 : cz * MAP_WIDTH + cx;
};

// 洞窟はマスをさらに4分割した距離場から、なめらかな壁と天井を作る。
// ゲームの描画と、描画なしで目印を探す時とで同じ高さを使う。
const samples = 4;
export const ROCK_STEP = CELL / samples;
const FR = ROCK_STEP;
export function caveField(r: Room) {
  const gx0 = r.x - 2,
    gz0 = r.y - 2,
    ox = gx0 * CELL,
    oz = gz0 * CELL,
    fw = (r.w + 4) * samples,
    fh = (r.h + 4) * samples,
    NF = fw * fh;
  const sdf = (pred: (c: number) => boolean): { sd: Float32Array; mx: number } => {
    const dO = new Float32Array(NF),
      dC = new Float32Array(NF);
    // 一つのマスを4×4に広げる。壁か穴かの判定は1マスにつき一度。
    for (let j = 0; j < fh; j += samples)
      for (let i = 0; i < fw; i += samples) {
        const c = cellOf(ox + i * FR, oz + j * FR);
        const o = c >= 0 && pred(c) ? 1 : 0,
          inside = o ? 1e9 : 0,
          outside = o ? 0 : 1e9;
        for (let row = j; row < j + samples; row++) {
          const k = row * fw + i;
          for (let x = k; x < k + samples; x++) {
            dO[x] = inside;
            dC[x] = outside;
          }
        }
      }
    // 端の外は読まないように分けてあるので、中では nth を使わない（細かい目ごとに何度も読むので、nth だと時間がかかる）
    const a = FR,
      b = FR * 1.4142;
    for (const arr of [dO, dC]) {
      for (let j = 0; j < fh; j++)
        for (let i = 0; i < fw; i++) {
          const k = j * fw + i;
          let v = arr[k] ?? 0;
          if (v === 0) continue;
          if (i > 0) v = Math.min(v, (arr[k - 1] ?? 0) + a);
          if (j > 0) {
            v = Math.min(v, (arr[k - fw] ?? 0) + a);
            if (i > 0) v = Math.min(v, (arr[k - fw - 1] ?? 0) + b);
            if (i < fw - 1) v = Math.min(v, (arr[k - fw + 1] ?? 0) + b);
          }
          arr[k] = v;
        }
      for (let j = fh - 1; j >= 0; j--)
        for (let i = fw - 1; i >= 0; i--) {
          const k = j * fw + i;
          let v = arr[k] ?? 0;
          if (v === 0) continue;
          if (i < fw - 1) v = Math.min(v, (arr[k + 1] ?? 0) + a);
          if (j < fh - 1) {
            v = Math.min(v, (arr[k + fw] ?? 0) + a);
            if (i < fw - 1) v = Math.min(v, (arr[k + fw + 1] ?? 0) + b);
            if (i > 0) v = Math.min(v, (arr[k + fw - 1] ?? 0) + b);
          }
          arr[k] = v;
        }
    }
    // 内側だけ dO が正。平滑化の前に、同じ配列を距離の差で上書きする。
    for (let k = 0; k < NF; k++) {
      const d = (dO[k] ?? 0) - (dC[k] ?? 0);
      dO[k] = d > 0 ? d - FR * 0.5 : d + FR * 0.5;
    }
    const sd = dC;
    let mx = 0;
    for (let j = 0; j < fh; j++)
      for (let i = 0; i < fw; i++) {
        const start = Math.max(0, i - 1),
          end = Math.min(fw - 1, i + 1);
        const top = Math.max(0, j - 1),
          bottom = Math.min(fh - 1, j + 1);
        let acc = 0;
        for (let y = top; y <= bottom; y++) {
          for (let k = y * fw + start; k <= y * fw + end; k++) acc += dO[k] ?? 0;
        }
        const v = acc / ((end - start + 1) * (bottom - top + 1));
        sd[j * fw + i] = v;
        if (v > mx) mx = v;
      }
    return { sd, mx };
  };
  const samp = (sd: Float32Array, x: number, z: number): number => {
    let fx = clamp((x - ox) / FR - 0.5, 0, fw - 1.001),
      fz = clamp((z - oz) / FR - 0.5, 0, fh - 1.001);
    const i = Math.floor(fx),
      j = Math.floor(fz),
      u = fx - i,
      v = fz - j,
      k = j * fw + i;
    // k は、上の clamp で、右と下の隣もある所に収まる
    const s00 = sd[k] ?? 0,
      s10 = sd[k + 1] ?? 0,
      s01 = sd[k + fw] ?? 0,
      s11 = sd[k + fw + 1] ?? 0;
    return (s00 * (1 - u) + s10 * u) * (1 - v) + (s01 * (1 - u) + s11 * u) * v;
  };
  return { ox, oz, fw, fh, NF, sdf, samp };
}

// 絵を組み立てない時も、照準や飛び道具、目印の判定には同じ高さが要る。
export function shapeCeilings(l: Level & { finalVault?: boolean }): void {
  for (const r of l.rooms) if (r.cave && !r.noShell) archCeiling(l, r, caveField(r));
}

const Y0 = 2.2;
export function archCeiling(l: Level & { finalVault?: boolean }, r: Room, field: ReturnType<typeof caveField>) {
  const { tile, ceil } = l,
    th = must(r.theme);
  const { sdf, samp } = field;
  const C = sdf((c) => tile[c] !== TILE_WALL),
    top =
      l.finalVault && (l.rooms[nth(l.roomOf, l.stairs)] === r || r.cells.includes(l.stairs) || (r.cells0 && r.cells0.includes(l.stairs)))
        ? Math.max(th.base ?? NaN, 13)
        : th.base,
    dmx = Math.max(1.5, C.mx);
  const gD = (y: number): number => (y < Y0 ? 0 : dmx * Math.pow((y - Y0) / ((top ?? NaN) - Y0), 1.6));
  for (const i of r.shell ? must(r.cells0).filter((i) => tile[i] !== TILE_WALL) : r.cells.concat(r.chasm)) {
    const sdc = samp(C.sd, ((i % MAP_WIDTH) + 0.5) * CELL, (((i / MAP_WIDTH) | 0) + 0.5) * CELL);
    ceil[i] = Y0 + ((top ?? NaN) - Y0) * Math.pow(clamp(sdc / dmx, 0, 1), 1 / 1.6);
  }
  return { surface: C.sd, top, inward: gD };
}
