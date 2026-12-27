import { nth } from './array.ts';
import type { Color } from './color.ts';
import type { Level } from './generate.ts';
import { MAP_WIDTH } from './world.ts';

export type Inscribe = (
  x: number,
  y: number,
  z: number,
  yaw: number,
  size: number,
  ch: string,
  color: Color,
  glow: number,
  ref: number,
) => void;

// 元の石のむらは残し、同じ石の中では明暗を揃える。奥の文字の層に目地を通さない。
export function dressStone(ruin: boolean, fort: boolean, cell: number, row: number, col: number, layer: number, high: boolean, ch: string) {
  if (layer) return { ch: row % 2 === 0 ? ':' : ch, shade: 0.18 };
  const x = cell % MAP_WIDTH,
    z = Math.floor(cell / MAP_WIDTH);
  const slab = Math.floor((col + (row % 2) * 2) / 4);
  const tone = 0.24 + (0.25 * ((x * 31 + z * 7 + row * 53 + slab * 17) % 13)) / 12;
  if (high) {
    if (row === 0) return { ch: '=', shade: 0.76 };
    if (ruin && (x + z) % 3 === 0) return { ch: col === 1 ? 'I' : '|', shade: 0.82 };
    return { ch: row % 3 === 1 ? ':' : ch, shade: tone * 0.74 };
  }
  if (fort && (col === 0 || col === 4)) return { ch: row % 3 === 0 ? 'H' : '|', shade: 0.74 };
  if (ruin && (x + z) % 3 === 0) return { ch: row === 1 || row === 7 ? '=' : col === 2 ? 'I' : '|', shade: 0.82 };
  if (row === 7 || row === 0) return { ch: col % 2 ? '=' : '+', shade: 0.77 };
  if (row === 6) return { ch: '-', shade: 0.25 };
  if ((col + row * 2) % 5 === 0) return { ch: ':', shade: 0.2 };
  return { ch: (col + row * 2) % 5 === 1 ? '[' : (col + row * 2) % 5 === 4 ? ']' : ch, shade: tone };
}
const copper: Color = [0.89, 0.48, 0.22],
  wick: Color = [1, 0.73, 0.36],
  stone: Color = [0.44, 0.42, 0.6];
export function frameDoors(l: Level, put: Inscribe) {
  for (const d of l.doors) {
    const { bx, bz, yaw, i, j } = d,
      cs = Math.cos(yaw),
      sn = Math.sin(yaw);
    const write = (u: number, y: number, depth: number, size: number, ch: string, c: Color, glow: number) => {
      put(bx + u * cs + sn * depth, y, bz - u * sn + cs * depth, yaw, size, ch, c, glow, depth > 0 ? i : j);
    };
    for (const s of [-1, 1]) {
      for (let k = 0; k < 9; k++) {
        const cap = k === 0 || k === 7 || k === 8;
        write(s * 1.1, 0.14 + 0.24 * k, -0.12, 0.31, cap ? '=' : 'I', stone, 0.18);
        write(s * 0.96, 0.14 + 0.24 * k, -0.18, 0.27, cap ? '+' : '|', copper, 0.55);
      }
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 0.5,
          r = 1.06;
        write(s * Math.cos(a) * r, 2.14 + Math.sin(a) * 0.85, -0.18, 0.27, k < 2 ? '|' : k > 6 ? '=' : s > 0 ? '\\' : '/', wick, 0.8);
      }
      for (let k = 0; k <= 7; k++) write(s * 0.94, 0.18 + k * 0.32, 0.12, 0.32, k === 7 ? '=' : '|', copper, 0.42);
      for (let k = 0; k < 4; k++) write(s * (0.13 + 0.24 * k), 2.98, 0.1, 0.29, '=', wick, 0.48);
    }
    write(0, 2.96, -0.19, 0.43, 'ᛜ', wick, 1.6);
    const h = nth(l.ceil, j);
    if (h > 4.5) for (let k = 0; k < 7; k++) write(0, 3.25 + k * 0.18, -0.12, 0.23, k % 3 === 0 ? '+' : ':', copper, 0.65);
  }
}
