import { type Frame, landscapeFrame, bone, amber, dark, ember, ice, stone, violet, leaf } from './landscape.ts';
import { sigil } from './rubbings.ts';
import type { Inscribe } from './architecture.ts';
import type { Shaft } from './shafts.ts';
import type { Level, Room } from './generate.ts';
import { MAP_WIDTH as W, TILE_PILLAR } from './world.ts';

const { sin, cos, PI } = Math;
const tau = 2 * PI;
// 正面から見た時だけ繋がる線にしない。大鐘は縦の刻み・胴の帯・鐘の内側の別々の面に刻む。
function hangingBell({ mark, haze, top }: Frame) {
  const base = 3.8;
  for (let j = 0; j < 18; j++) {
    const f = j / 17,
      band = j <= 1 || j === 5 || j === 14 || j === 17;
    const r = 1.82 + 1.06 * Math.exp(-f * 9) - 0.19 * f - 1.04 * f ** 10;
    const n = band ? 54 : 27;
    for (let k = 0; k < n; k++) {
      if (!band && (k + 7 * j) % 9 === 0) continue;
      const a = (k * tau) / n,
        flank = cos(a);
      const ch = j === 1 ? (k % 3 ? '=' : 'ᛞ') : band ? (k % 2 ? '#' : 'H') : j === 9 ? (k % 2 ? 'ᛜ' : 'ᚺ') : k % 3 ? ':' : 'I';
      const s = band ? (k % 3 ? 0.69 : 1.2) : j === 9 ? 1.26 : k % 3 === 0 ? 0.67 : 0.42;
      mark(sin(a) * r, base + f * 4.95, cos(a) * r, ch, band ? 0.45 : 0.39, band || j === 9 ? bone : amber, s * (0.81 + 0.19 * flank), -a);
      if (j < 2) mark(sin(a) * (r - 0.19), base + f * 4.95 + 0.05, cos(a) * (r - 0.19), '#', 0.45, dark, 0.72, -a);
    }
  }
  for (let y = 3.15; y < top; y += 0.24) {
    for (const s of [-1, 1]) {
      const off = y > 8.7 ? Math.min(4, (y - 8.7) * 1.24) : 0;
      mark(
        (0.14 + off) * s,
        y,
        0,
        off ? (s > 0 ? '/' : '\\') : y > 4 ? '|' : '@',
        y > 4 ? 0.34 : 0.43,
        y < 4 ? amber : stone,
        y < 4 ? 1.42 : 0.84,
      );
      if (off) mark(0, y, off * s, 'O', 0.34, stone, 0.8, PI / 2);
    }
  }
  for (const s of [-1, 1]) haze(1.91 * s, 4.1, 1.28, 2.36, 10.4, amber, 0.098, -s * 0.48);
  haze(0, 3, 0, 1.24, 7.6, bone, 0.11);
}
// 織りかけの星図。手前と奥で糸を交差させ、欠けた端は水まで垂らす。
function starLoom({ mark, haze, rng }: Frame, r: Room) {
  const wide = Math.min(8, (Math.floor((r.w - 1) / 2) - 1) * 2);
  // 四方から織機の両端が分かるように、糸巻きを渡る梁は奥行きの方向へ張る。
  const rest = Math.min(4, (Math.floor((r.h - 1) / 2) - 1) * 2);
  for (const side of [-1, 1]) {
    const edge = side * wide;
    for (let k = -15; k <= 15; k++) {
      const q = k / 15,
        v = q * rest,
        y = 7.3 - 0.84 * q + 0.94 * q * q;
      for (const offset of [0, 0.43])
        mark(
          edge,
          y + offset,
          v,
          k % 5 === 0 ? 'O' : offset ? '=' : '-',
          0.37,
          k % 5 === 0 ? bone : ice,
          k % 5 === 0 ? 1.27 : 0.69,
          PI / 2,
        );
      if (k % 3 !== 0) continue;
      for (let j = 1; j <= 8; j++) {
        const end = j === 8;
        mark(
          edge + side * sin(j * 0.64) * 0.14,
          y - 0.27 * j,
          v + 0.08 * sin(j * 0.56 + k),
          end ? 'ᛜ' : j === 4 ? 'o' : '|',
          end ? 0.42 : 0.29,
          end ? amber : violet,
          end ? 1.62 : 0.64,
          PI / 2,
        );
      }
    }
    for (let i = 0; i < 18; i++) {
      const a = i / 17,
        delta = wide * 0.54 * a;
      for (const s of [-1, 1])
        mark(
          side * (wide - delta),
          4.42 - 0.92 * sin(PI * a),
          s * (rest - 0.87 * a),
          i % 6 === 0 ? '*' : '~',
          0.35,
          i % 6 === 0 ? bone : leaf,
          i % 6 === 0 ? 1.5 : 0.68,
          s * 0.77,
        );
    }
  }
  for (let j = 0; j < 3; j++) {
    const v = (j - 1) * rest;
    const width = wide;
    for (let k = -18; k <= 18; k++) {
      const u = k / 18,
        x = u * width,
        t = Math.abs(u),
        y = 7.46 + 1.35 * t * t - j * 0.81;
      const near = k % 6 === 0;
      mark(x, y, v, near ? 'O' : '=', 0.54, near ? amber : stone, near ? 1.48 : 0.56, k % 3 === 0 ? 0.66 : -0.29);
      if (k % 2 === 1 || k % 2 === -1) continue;
      const n = Math.abs(k) === 18 ? Math.floor(y / 0.31) : Math.floor((y - 3.03 - 1.52 * Math.abs(Math.sin(u * tau))) / 0.31);
      for (let i = 1; i < n; i++) {
        if (rng() < 0.16 && i !== n - 1) continue;
        const end = i === n - 1,
          bright = (Math.abs(k) + 2 * i + j * 2) % 12 === 0,
          dx = Math.sin(i * 0.28 + j) * 0.22;
        mark(
          x + dx,
          y - i * 0.31,
          v + 0.27 * cos(i * 0.53 + k),
          end ? '*' : bright ? 'ᛜ' : near ? '|' : ':',
          end ? 0.43 : 0.35,
          bright ? bone : near ? ice : j === 1 ? leaf : violet,
          end ? 1.91 : bright ? 1.32 : near ? 0.71 : 0.43,
          (j % 2 ? -1 : 1) * (k % 6 === 0 ? 0.91 : 0.42),
        );
      }
    }
    haze(width * (j - 1) * 0.45, 4.6, v, 2.1, 8.5, j % 2 ? leaf : ice, 0.08, 1.29);
  }
}

function watch({ mark, haze }: Frame, l: Level, r: Room) {
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) {
      if (l.tile[y * W + x] !== TILE_PILLAR) continue;
      const u = (x - r.cx) * 2,
        v = (r.cy - y) * 2;
      // 柱の当たり判定からはみ出す胸壁と狭間は、人の頭より上。
      for (let j = 0; j < 4; j++) {
        const a = (j * PI) / 2;
        for (let i = -3; i <= 3; i++) {
          const t = 0.36 * i;
          for (let k = 0; k < 7; k++) {
            if (k === 6 && i % 2 === 0) continue;
            const w = 0.86 + Math.min(0.42, k * 0.105),
              opening = (k === 3 || k === 4) && Math.abs(i) % 2 === 1;
            mark(
              u + cos(a) * t - sin(a) * w,
              3.45 + 0.34 * k,
              v + sin(a) * t + cos(a) * w,
              opening ? 'I' : k === 5 || k === 0 ? '=' : k % 2 ? '#' : 'H',
              0.42,
              opening ? ember : stone,
              opening ? 1.48 : 0.48,
              -a,
            );
          }
        }
      }
      const s = u < 0 ? -1 : 1;
      for (let j = 0; j < 10; j++) {
        mark(u, 5.15 + j * 0.27, v, '|', 0.38, bone, 0.7);
        if (j >= 5)
          for (let i = 1; i <= (j === 5 ? 3 : 5); i++)
            mark(
              u + s * i * 0.27,
              5.15 + j * 0.27 + 0.14 * sin(i * 1.2),
              v + i * 0.08,
              j === 7 ? 'ᛏ' : j === 9 ? '=' : '#',
              0.32,
              j === 7 ? bone : ember,
              0.92,
            );
      }
      haze(u, 4, v, 3.8, 4.1, ember, 0.078);
    }
}

function kiln({ mark, haze, top }: Frame, r: Room) {
  const d = Math.min(3.85, r.w * 0.4);
  for (const s of [-1, 1]) {
    const z = 1.73 * s;
    for (let j = 0; j < 9; j++) {
      const a = j / 8,
        y = 3.7 + 1.65 * a,
        radius = 0.88 + 0.61 * a;
      for (let i = 0; i < 24; i++) {
        const turn = (i * tau) / 24;
        mark(
          d * s + sin(turn) * radius,
          y,
          z + cos(turn) * radius,
          j === 7 ? 'ᛜ' : j % 4 === 0 ? '=' : '#',
          0.42,
          j === 7 ? bone : j % 4 ? stone : amber,
          j === 7 ? 1.5 : j % 4 ? 0.53 : 0.81,
          -turn,
        );
      }
    }
    for (let h = 5.4; h < top; h += 0.26) for (const edge of [-1, 1]) mark(d * s + edge, h, z, 'O', 0.32, stone, 0.91, s * 0.57);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 16; j++) {
        const u = (d + 0.16 * (i - 1) + 0.09 * sin(j * 0.6 + i)) * s;
        const v = z + 0.031 * j * s;
        mark(u, 3.61 - j * 0.22, v, j % 4 === 0 ? '~' : '|', 0.35, i === 1 ? bone : ember, i === 1 ? 1.35 : 0.76, s * 0.78);
      }
    haze(d * s, 2.87, z, 2.6, 5.2, ember, 0.14);
  }
}

export function courtArt(l: Level, seed: number, put: Inscribe, shafts: Shaft[]): void {
  for (const r of l.rooms) {
    if (!r.court) continue;
    const site = { cell: r.cy * W + r.cx, yaw: 0, height: r.court.height, span: r.w, variant: 0 };
    const f = landscapeFrame(l, site, seed, put, shafts);
    // どの橋から来ても中央の刻印が読めるよう、手が届く一歩手前で頭上に囲む。
    for (const s of [-1, 1]) {
      f.mark(1.48 * s, 2.92, 0, sigil(r.court.kind), 0.51, bone, 1.38);
      f.mark(0, 2.92, 1.48 * s, sigil(r.court.kind), 0.51, bone, 1.38);
    }
    switch (r.court.kind) {
      case 'bell':
        hangingBell(f);
        break;
      case 'loom':
        starLoom(f, r);
        break;
      case 'watch':
        watch(f, l, r);
        break;
      case 'kiln':
        kiln(f, r);
        break;
    }
  }
}
