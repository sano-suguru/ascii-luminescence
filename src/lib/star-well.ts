import { must, nth } from './array.ts';
import type { Level } from './generate.ts';
import type { Inscribe } from './architecture.ts';
import type { Shaft } from './shafts.ts';
import { amber, bone, ice, stone, violet, landscapeFrame } from './landscape.ts';
import { distances, steps, unsafeFloor } from './routes.ts';
import { cellCenter, MAP_WIDTH as W } from './world.ts';

const { cos, sin, PI } = Math;

// 巻物の真下は祭壇で立てない。階段を踏まず、泉の縁で声が届くところまで星を結ぶ。
export function starPath(l: Level, seat: number): number[] {
  const d = distances(l, l.start, unsafeFloor(l), new Set([l.stairs, l.upstairs]));
  let i = -1;
  for (const step of [...steps, W + 1, W - 1, -W + 1, -W - 1]) {
    const next = seat + step;
    if (nth(d, next) >= 0 && (i < 0 || nth(d, next) < nth(d, i))) i = next;
  }
  const path: number[] = [];
  while (i >= 0) {
    path.push(i);
    if (i === l.start) return path.reverse();
    i += must(steps.find((s) => nth(d, i + s) === nth(d, i) - 1));
  }
  return [];
}

function starThread(l: Level, seat: number, put: Inscribe): void {
  const path = starPath(l, seat);
  for (let k = 1; k < path.length; k++) {
    const i = nth(path, k);
    if (l.rooms[nth(l.roomOf, i)]?.vault?.k === 'oracle') continue;
    const [x, z] = cellCenter(i);
    const prev = nth(path, k - 1);
    const [ax, az] = cellCenter(prev);
    const yaw = Math.atan2(x - ax, z - az);
    const bend = path[k + 1] !== i + (i - prev);
    const joint = bend || k % 4 === 0;
    for (let j = 0; j < 3; j++) {
      const t = j / 3,
        h = 2.72 + 0.14 * sin(((k - t) * PI) / 2);
      put(
        x + t * (ax - x),
        h,
        z + t * (az - z),
        yaw,
        j ? 0.19 : joint ? 0.36 : 0.22,
        j ? '.' : joint ? '*' : '+',
        j ? ice : bone,
        j ? 1.04 : joint ? 1.8 : 1.25,
        i,
      );
    }
    if (joint) {
      put(x, 2.66, z, yaw + PI / 2, 0.34, '*', bone, 1.67, i);
      for (const side of [-1, 1]) put(x + side * 0.34 * cos(yaw), 2.88, z - side * 0.34 * sin(yaw), yaw, 0.22, 'o', ice, 1.31, i);
    }
  }
}

// 四隅の泉から吊り上げた星の文字盤。低い入口では縁が瞼に、下に入ると方位の輪に見える。
export function starWell(l: Level, seed: number, put: Inscribe, shafts: Shaft[]): void {
  const cell = l.rooms.find((r) => r.vault?.k === 'oracle')?.valtar?.[0];
  if (cell === undefined || nth(l.ceil, cell) < 8) return;
  starThread(l, cell, put);
  const { mark, haze, rng } = landscapeFrame(l, { cell, span: 6, height: nth(l.ceil, cell), yaw: 0, variant: 0 }, seed, put, shafts);
  const face = (u: number, v: number) => Math.atan2(u, v);
  // 八本の肋が中央の文字盤を支える。下端は像や井戸の上。通り道には足を置かない。
  for (const p of [-1, 1])
    for (const q of [-1, 1]) {
      const start = face(p * 14, q * 8);
      for (const edge of [-1, 1])
        for (let k = 0; k <= 36; k++) {
          const t = k / 36,
            a = start + 0.24 * edge * t;
          const r = 16.12 - 11.42 * t;
          const y = 2.62 + 4.18 * (1 - (1 - t) ** 3);
          const rune = k % 6 === 0;
          mark(
            sin(a) * r,
            y,
            cos(a) * r,
            rune ? 'o' : k % 2 ? '=' : '-',
            rune ? 0.39 : 0.33,
            rune ? bone : ice,
            rune ? 1.45 : 0.79,
            a + PI / 2,
          );
          if (rune && k > 0 && k < 36) {
            mark(sin(a) * r, y - 0.34, cos(a) * r, '|', 0.32, stone, 1, a);
            mark(sin(a) * r, y - 0.68, cos(a) * r, '*', 0.24, violet, 1.52, a + PI / 2);
          }
        }
      for (let k = 0; k < 10; k++) {
        for (let j = 0; j < 6; j++) {
          const a = (PI * j) / 3 + 0.19 * k;
          mark(
            p * 14 + sin(a) * 0.56,
            0.2 + 0.25 * k,
            q * 8 + cos(a) * 0.56,
            k % 3 ? ':' : '~',
            0.29,
            k % 3 ? ice : bone,
            k % 3 ? 0.75 : 1.3,
            a,
          );
        }
      }
      haze(p * 14, 1.5, q * 8, 3, 4, ice, 0.11);
    }
  // 鏡面の上に細い金の瞳と、その影を大きくずらした星座。
  const turn = rng() * PI;
  for (let j = 0; j < 96; j++) {
    const a = (2 * PI * j) / 96,
      s = sin(a),
      c = cos(a);
    for (const k of [-1, 1]) {
      const h = 6.8 + k * 0.98 * sin(a * 2 + turn);
      mark(
        4.65 * s,
        h,
        4.65 * c,
        j % 8 === 0 ? 'ᛜ' : '=',
        j % 8 === 0 ? 0.51 : 0.37,
        k === -1 ? ice : violet,
        j % 8 === 0 ? 1.57 : 0.85,
        a,
      );
    }
    if (j % 8 === 0) {
      for (let k = 0; k < 5; k++) {
        const r = 4.63 - k * 0.32;
        mark(r * s, 6.8, r * c, k === 4 ? '*' : '.', 0.3, bone, k === 4 ? 1.81 : 0.94, a);
      }
    }
    if (j % 2 === 0) mark(2.19 * s, 5.43 + 0.87 * sin(a + turn), 2.19 * c, j % 6 ? 'o' : '*', 0.27, amber, 1.35, a);
  }
  for (let k = 0; k < 27; k++) {
    const a = k * 0.27 + turn;
    for (const side of [-1, 1]) {
      const r = side * (0.31 + 0.54 * sin((PI * k) / 26));
      mark(r * sin(a), 3.39 + 0.19 * k, r * cos(a), k % 5 ? '|' : 'O', k % 5 ? 0.23 : 0.35, k % 5 ? amber : bone, k % 5 ? 1.24 : 1.8, a);
    }
  }
  for (let k = 0; k < 96; k++) {
    const a = rng() * 2 * PI,
      r = 2 + 9 * rng(),
      h = 7.7 + 2.8 * rng();
    mark(r * sin(a), h, r * cos(a), k % 8 ? '.' : '*', 0.17 + rng() * 0.16, ice, 0.83 + 0.54 * rng(), a);
  }
  haze(0, 5.5, 0, 4.3, 10, ice, 0.14);
  haze(0, 6.8, 0, 11, 3.6, violet, 0.09);
}
