import type { Shaft } from './shafts.ts';
import { nth } from './array.ts';
import type { Inscribe } from './architecture.ts';
import type { Color } from './color.ts';
import { panorama } from './window-art.ts';
import { amber, stone } from './landscape.ts';
import type { Level } from './generate.ts';
import { keyedRand } from './random.ts';
import { CELL, CELL_COUNT, MAP_HEIGHT as H, MAP_WIDTH as W, TILE_FLOOR, TILE_WALL } from './world.ts';

// 壁は残す。使われていない岩盤の中でだけ、回廊の手すりから遠くまで見下ろせるようにする。
export const WALL_FACES: [number, number, number][] = [
  [1, 0, -Math.PI / 2],
  [-1, 0, Math.PI / 2],
  [0, 1, Math.PI],
  [0, -1, 0],
];
interface View {
  face: number;
  first: number;
  count: number;
  depth: number;
  score: number;
}
export interface Bay extends View {
  index: number;
}
const indexAt = (x: number, z: number) => (x < 0 || x >= W || z < 0 || z >= H ? -1 : z * W + x);
const districts = new Set(['maze', 'ruins', 'town', 'bigroom', 'oracle', 'fortress', 'crypt', 'lab', 'sunken']);
export function galleries(l: Level, seed: number, region: string) {
  if (!districts.has(region)) return new Map<number, Bay>();
  const rng = keyedRand('gallery', seed);
  const choices: View[] = [];
  for (const [face, [dx, dz]] of WALL_FACES.entries()) {
    const depth = new Uint8Array(CELL_COUNT);
    for (let i = 0; i < CELL_COUNT; i++) {
      if (l.tile[i] !== TILE_FLOOR || l.vaultCell[i] || l.engr.has(4 * i + face) || nth(l.ceil, i) < 3.12) continue;
      const x = i % W,
        z = Math.floor(i / W),
        front = indexAt(x + dx, z + dz);
      if (front < 0 || l.tile[front] !== TILE_WALL || l.vein[front] || l.vaultCell[front]) continue;
      const ri = nth(l.roomOf, i);
      if (ri >= 0 && (l.rooms[ri]?.cave || l.rooms[ri]?.court)) continue;
      // いちばん奥と左右に壁一枚を挟む。横の部屋も反対側の通路も透けない。
      let free = 0;
      outer: for (let d = 1; d <= 7; d++) {
        for (let j = -1; j <= 1; j++) {
          const b = indexAt(x + dx * d - dz * j, z + dz * d + dx * j);
          if (b >= 0 && (l.tile[b] !== TILE_WALL || l.vaultCell[b])) break outer;
        }
        free = d;
      }
      if (free >= 3) depth[i] = free - 1;
    }
    const step = dx * W - dz;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (!depth[i] || depth[i - step]) continue;
      let end = i,
        n = 0;
      while (depth[end]) {
        n++;
        end += step;
      }
      if (n < 4) continue;
      for (let j = 0; j + 4 <= n; j += 4) {
        const count = Math.min(12, n - j);
        const first = i + j * step;
        let back = 7,
          corridor = 0;
        for (let h = 0; h < count; h++) {
          const c = first + h * step;
          back = Math.min(back, nth(depth, c));
          if (nth(l.roomOf, c) < 0) corridor++;
        }
        choices.push({ face, first, count, depth: back * CELL, score: back + count + 0.8 * corridor + rng() * 5 });
      }
    }
  }
  const result = new Map<number, Bay>(),
    reserved = new Set<number>(),
    sides = new Set<number>();
  let taken = 0;
  next: for (const view of choices.sort((a, b) => b.score - a.score)) {
    const { face, first, count, depth } = view;
    if (sides.has(face)) continue;
    const [dx, dz] = nth(WALL_FACES, face);
    const footprint: number[] = [];
    for (let j = -1; j <= count; j++) {
      const x = (first % W) - dz * j,
        z = Math.floor(first / W) + dx * j;
      for (let d = 0; d <= depth / CELL; d++) {
        const c = indexAt(x + dx * d, z + dz * d);
        if (c < 0) continue;
        if (reserved.has(c)) continue next;
        footprint.push(c);
      }
    }
    for (const c of footprint) reserved.add(c);
    sides.add(face);
    for (let index = 0; index < count; index++) {
      const c = first + index * (dx * W - dz);
      result.set(4 * c + face, { ...view, index });
    }
    if (++taken === (region === 'town' ? 3 : 2)) break;
  }
  return result;
}

// 手すりと柱を残し、外へは出られないと伝える。窓の縁は天井から弧を描いて降りる。
function lintel(t: number, width: number, top: number) {
  const side = Math.min(t, width - t);
  const rib = Math.abs(t - 6 * Math.round(t / 6));
  const inset = Math.max(0, Math.min(side, rib) / 3);
  return top - 0.25 - 1.14 * (1 - Math.sqrt(1 - (1 - inset) ** 2));
}

export function aperture(bay: Bay, u: number, y: number, top: number) {
  const t = bay.index * CELL + u + CELL / 2;
  const width = bay.count * CELL;
  const rib = Math.abs(t - 6 * Math.round(t / 6));
  if (t < 0.35 || t > width - 0.35 || rib < 0.27 || y < 1.22) return false;
  return y < lintel(t, width, top);
}

// 隣の立坑や生き物が透けないよう、窓を囲む五面とも同じ辺で閉じる。
export function buildGallery(occ: number[], l: Level, v: Bay, region: string, seed: number, put: Inscribe, shafts: Shaft[]) {
  const { first, face, depth, count } = v;
  const [dx, dz, yaw] = nth(WALL_FACES, face),
    step = dx * W - dz;
  const width = count * CELL,
    x = ((first % W) + 0.5 + dx / 2 + dz / 2) * CELL,
    z = (Math.floor(first / W) + 0.5 + dz / 2 - dx / 2) * CELL;
  const at = (t: number, h: number, d: number): [number, number, number] => [x + t * -dz + dx * d, h, z + t * dx + dz * d];
  const side = (a: number[], b: number[], c: number[], d: number[]) => occ.push(...a, ...b, ...c, ...a, ...c, ...d);
  let high = 8;
  for (let j = 0; j < count; j++) high = Math.max(high, nth(l.ceil, first + j * step) + 0.5);
  const low = -4;
  for (const t of [0, width]) side(at(t, low, 0), at(t, high, 0), at(t, high, depth), at(t, low, depth));
  for (const h of [low, high]) side(at(0, h, 0), at(width, h, 0), at(width, h, depth), at(0, h, depth));
  side(at(0, low, depth), at(width, low, depth), at(width, high, depth), at(0, high, depth));
  // 手すりより下の光が床に重なるのを防ぐ。石の文字に隠れる位置で閉じる。
  side(at(0, low, 0.18), at(width, low, 0.18), at(width, 1.08, 0.18), at(0, 1.08, 0.18));
  // 開口部に合わせて柱とアーチの影を切る。手前の文字の隙間を霧で塗り潰さない。
  const screen = (a: number, b: number, y1: number, y2: number) =>
    side(at(a, y1, 0.12), at(b, y2, 0.12), at(b, high, 0.12), at(a, high, 0.12));
  for (let t = 0; t < width; t += 6) screen(Math.max(0, t - 0.22), t + 0.22, 1.08, 1.08);
  screen(width - 0.27, width, 1.08, 1.08);
  for (let i = 0; i < count; i++) {
    const top = nth(l.ceil, first + i * step);
    for (let j = 0; j < 3; j++) {
      const a = (i + j / 3) * CELL,
        b = (i + (j + 1) / 3) * CELL;
      screen(a, b, lintel(a, width, top) + 0.08, lintel(b, width, top) + 0.08);
    }
  }
  const rng = keyedRand('balcony', seed, first * 4 + face);
  const mark = (u: number, h: number, d: number, ch: string, c: Color, size: number, glow: number, turn = 0) => {
    if (u < 0.06 || u > width - 0.06 || d > depth - 0.1 || h < low || h > high) return;
    const [px, py, pz] = at(u, h, d);
    put(px, py, pz, yaw + turn, size, ch, c, glow, first + Math.floor(u / CELL) * step);
  };
  const haze = (u: number, h: number, d: number, size: number, height: number, color: Color, light: number) => {
    // 霞は見る向きに合わせて回る。壁と天井を抜けない半径だけにする。
    const radius = Math.min(u, width - u, d, depth - d);
    const span = Math.min(h - low, high - h);
    if (radius < 0.16 || span < 0.1) return;
    const [px, py, pz] = at(u, h, d);
    shafts.push({
      x: px,
      y: py,
      z: pz,
      width: Math.min(size, radius * 1.96),
      height: Math.min(height, span * 1.98),
      color,
      light,
      leanX: 0,
      leanZ: 0,
    });
  };
  panorama({ width, depth, rng, mark, haze }, region);
  for (let u = 0.2; u < width; u += 0.4) mark(u, 1.12, 0, '=', stone, 0.46, 0.69);
  for (let u = 0.14; u < width; u += 6) {
    mark(u, 1.12, -0.04, 'ᛜ', amber, 0.34, 1.28);
    for (let h = 1.37; h < 4.25; h += 0.43) mark(u, h, 0.08, 'H', stone, 0.49, 0.62);
  }
}
