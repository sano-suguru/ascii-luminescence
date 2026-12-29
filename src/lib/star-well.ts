import { must, nth } from './array.ts';
import { clearAhead } from './arrival.ts';
import type { Level } from './generate.ts';
import type { Inscribe } from './architecture.ts';
import type { Shaft } from './shafts.ts';
import { amber, bone, ice, stone, violet, landscapeFrame } from './landscape.ts';
import { distances, steps, unsafeFloor } from './routes.ts';
import { cellCenter, TILE_WALL, MAP_WIDTH as W } from './world.ts';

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

// 泉に向かう星を先までたどれる方角。すぐ壁や階段に当たる場合は元の通りを向く。
export function starBearing(l: Level): number {
  const fallback = l.startYaw;
  const cell = l.rooms.find((r) => r.vault?.k === 'oracle')?.valtar?.[0];
  if (cell === undefined) return fallback;
  const path = starPath(l, cell);
  const avoid = unsafeFloor(l);
  avoid.add(l.stairs);
  for (const trap of l.traps) avoid.add(trap.i);
  const [x, z] = cellCenter(l.start);
  for (let k = Math.min(10, path.length - 1); k > 0; k--) {
    const [u, v] = cellCenter(nth(path, k));
    const d = Math.hypot(u - x, v - z);
    if (d < 4 || d > 16) continue;
    const yaw = Math.atan2(x - u, z - v);
    const length = Math.max(6, d);
    if (clearAhead(l, l.start, yaw, length, avoid, l.gate?.cell) >= length) return yaw;
  }
  return fallback;
}

// 星の道で最初にくぐる門。木の扉を開ける前から、左右の壁に下がる飾りが見える。
// 一枚の面にせず、奥の翼と手前の尾羽が歩くと離れるようにする。
function starGate(l: Level, path: readonly number[], seed: number, put: Inscribe, shafts: Shaft[]): void {
  const room = nth(l.roomOf, l.start);
  const turn = path.findIndex((i) => nth(l.roomOf, i) !== room);
  if (turn < 1) return;
  const cell = nth(path, turn - 1),
    next = nth(path, turn),
    step = next - cell;
  const across = Math.abs(step) === 1 ? step * W : -step / W;
  const [x, z] = cellCenter(cell),
    [u, v] = cellCenter(next);
  const yaw = Math.atan2(x - u, z - v),
    height = nth(l.ceil, cell);
  const { mark, rng } = landscapeFrame(l, { cell, span: 3, height, yaw, variant: 0 }, seed, put, shafts);
  const wings = rng() < 0.5;
  const peak = height - 0.18;
  const rise = peak - 2.16;
  if (rise <= 0) return;
  // 頭の上の金の星と、扉に向かって絞られる二重の弓。
  for (const side of [-1, 1]) {
    for (let j = 0; j <= 19; j++) {
      const t = j / 19,
        angle = (t * PI) / 2;
      const dx = side * (0.16 + 1.52 * sin(angle));
      const h = 2.16 + rise * cos(angle);
      mark(dx, h, 0.57 - 0.9 * t * t, j % 4 ? '=' : 'ᛜ', j % 4 ? 0.21 : 0.31, j % 4 ? ice : bone, j % 4 ? 1 : 1.53);
      mark(dx, h - 0.12, 0.2 - 1.48 * t * t, j % 4 ? '.' : '-', 0.2, violet, 1.2);
    }
    // 先の低い羽、根元で星の環を吊るす。星を追う方向から見ると、環が外へ離れていく。
    for (let wing = 1; wing <= 3; wing++) {
      const pos = cell + side * across * wing;
      if (nth(l.roomOf, pos) !== room) break;
      const wall = nth(l.tile, pos + step) === TILE_WALL;
      for (let j = 0; j < 12; j++) {
        const t = j / 12,
          dx = wing * 2 - 0.9 + t * 1.86;
        const y = peak - 0.12 - rise * (0.13 + 0.7 * (1 - t) ** 2);
        const knot = j % 4 === 0;
        mark(dx * side, y, 0.68 - 0.76 * t, knot ? '*' : '~', knot ? 0.31 : 0.22, knot ? bone : ice, knot ? 1.32 : 0.94);
        if (!knot || !wall) continue;
        // 文字の帳は壁の手前だけ。横に通路があれば、頭より下には垂らさない。
        const bottom = wing === 1 ? 0.25 + 1.1 * t : 0.6 + 0.45 * (wing - 2) + 0.85 * t;
        const count = Math.ceil((y - bottom) / 0.22);
        for (let k = 1; k <= count; k++) {
          const f = k / count;
          const end = k === count;
          mark(
            (dx + 0.45 * f * t) * side,
            y - (y - bottom) * f,
            0.74 - 0.72 * t * (1 - f),
            end ? 'ᛜ' : k % 2 ? '|' : ':',
            end ? 0.34 : 0.24,
            end ? bone : k % 2 ? stone : ice,
            end ? 1.47 : 0.81,
          );
        }
      }
    }
    // 星図の双翼、または軸を違えて交わる二つの環。斜めからも形が分かるよう奥行きを付ける。
    if (wings) {
      for (let j = 0; j <= 26; j++) {
        const t = j / 26,
          x = side * (1.14 + 2.47 * t),
          z = -0.12 - 2.43 * t;
        const y = 2.22 + 0.59 * rise * sin(PI * t) + 0.18 * t;
        mark(x, y, z, j % 5 ? '=' : 'ᛜ', j % 5 ? 0.21 : 0.35, j % 5 ? ice : bone, j % 5 ? 0.96 : 1.47);
        mark(
          x,
          2.15 + 0.39 * rise * t,
          z + 0.62 * sin(PI * t),
          j % 5 ? '.' : '*',
          j % 5 ? 0.18 : 0.29,
          j % 5 ? violet : ice,
          j % 5 ? 1.02 : 1.37,
        );
        if (j % 5 === 0 && j > 0 && j < 20) mark(x, y - 0.31, z + 0.32, '|', 0.33, amber, 1.12);
      }
    } else {
      const h = 2.13 + rise * 0.46;
      for (let j = 0; j < 32; j++) {
        const a = (j * PI) / 16;
        const x = side * (2.1 + 0.82 * cos(a));
        mark(
          x,
          h + 0.36 * sin(a) + 0.12 * cos(a),
          -0.98 - 0.66 * sin(a),
          j % 8 ? 'o' : '*',
          j % 8 ? 0.17 : 0.32,
          j % 8 ? amber : bone,
          j % 8 ? 0.86 : 1.44,
        );
        mark(x, h + 0.22 * cos(a) - 0.17 * sin(a), -0.98 + 0.85 * sin(a), j % 8 ? '.' : 'ᛜ', 0.22, ice, 1.05);
      }
      mark(side * 2.1, h, -0.98, '*', 0.46, bone, 1.5);
    }
  }
  mark(0, peak - 0.36, 0.57, 'ᛜ', 0.56, bone, 1.64);
}

function starThread(l: Level, seat: number, seed: number, put: Inscribe, shafts: Shaft[]): void {
  const path = starPath(l, seat);
  starGate(l, path, seed, put, shafts);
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
  starThread(l, cell, seed, put, shafts);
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
