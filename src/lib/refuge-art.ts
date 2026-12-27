import { nth } from './array.ts';
import type { Inscribe } from './architecture.ts';
import type { Color } from './color.ts';
import type { Level } from './generate.ts';
import { type Frame, landscapeFrame, amber, bone, stone, dark, ice, violet, ember, silk, leaf } from './landscape.ts';
import { sigil } from './rubbings.ts';
import type { RefugeKind } from './refuges.ts';
import type { Shaft } from './shafts.ts';
import { MAP_WIDTH as W } from './world.ts';
const { cos, sin, PI, abs } = Math,
  tau = 2 * PI;
const sides = [-1, 1];

// 凹みの入口と奥で違う形が見えるように、紙や帆にも重なりと反りを持たせる。
// 持ち上げた構造物の下端は目線より上、見通しを切る物は地形にも柱や壁がある場所だけに置く。
function chain(f: Frame, u: number, v: number, low: number, high: number, col: Color) {
  for (let i = 0; i < (high - low) / 0.24; i++)
    f.mark(u, low + i * 0.24, v, i % 2 ? '|' : 'o', 0.28, col, i % 2 ? 0.56 : 0.79, i % 2 ? PI / 2 : 0);
}
function stonePress(f: Frame) {
  const { mark, haze } = f;
  for (const side of sides) {
    for (let j = -6; j <= 6; j++)
      for (let i = 0; i <= 16; i++) {
        const t = i / 16,
          edge = i === 16 || abs(j) === 6;
        const y = 2.89 + 0.4 * t + 0.29 * sin(PI * t);
        const u = side * (0.09 + t * 3.26),
          v = j * 0.24;
        mark(u, y, v, edge ? '=' : j % 3 ? 'ᛞ' : '-', 0.27, edge ? amber : bone, edge ? 1.24 : j % 3 ? 0.74 : 0.4);
        if (!edge && j % 2 === 0) mark(u, y - 0.29 * t, v, '#', 0.34, stone, 0.74, PI / 2);
        if (j === -6) mark(u, y - 0.4, v, 'H', 0.35, stone, 0.92);
      }
    for (const v of [-1.4, 1.4]) chain(f, 3.24 * side, v, 3.24, f.top, amber);
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 6; j++)
        mark(
          side * (0.4 + 0.27 * i),
          3.29 + 0.22 * j + 0.25 * sin(0.31 * i),
          0.3 * cos(0.45 * j),
          i % 3 === 1 ? 'ᚱ' : 'ᛏ',
          0.24,
          bone,
          j === 0 ? 1.66 : 0.9,
        );
  }
  haze(0, 3, 0, 2.7, 4.5, bone, 0.11);
}
function well(f: Frame) {
  const { mark, haze } = f;
  for (let i = 0; i < 32; i++) {
    const a = (tau * i) / 32;
    for (let j = 0; j <= 6; j++) {
      const r = 0.94 + j * 0.035;
      mark(
        r * cos(a),
        2.65 + j * 0.24,
        r * sin(a),
        j % 3 === 0 ? '=' : i % 2 ? 'I' : '#',
        0.31,
        j === 0 ? ice : j % 3 ? stone : bone,
        j % 3 ? 0.56 : 0.87,
        a - PI / 2,
      );
    }
    if (i % 4 === 0) for (let j = 0; j <= 6; j++) mark(cos(a) * 0.8, 2.57 - j * 0.16, sin(a) * 0.8, "'", 0.12, ice, 1.18);
  }
  for (const s of sides) chain(f, 1.07 * s, 0, 4.05, f.top, bone);
  for (let i = -20; i <= 20; i++)
    for (const j of [0, 1]) mark(0.21 * i, 4.76 + j * 0.24, 0, i % 4 ? '#' : 'ᛜ', 0.36, amber, j ? 0.41 : 0.89);
  haze(0, 2.5, 0, 2.08, 5, ice, 0.087);
}
function boat(f: Frame, broken: boolean) {
  const { mark, haze } = f;
  for (let i = -18; i <= 18; i++) {
    if (broken && i >= 7 && i <= 9) continue;
    const t = i / 18,
      u = t * 4.35,
      g = 2.95 + 0.84 * t ** 4 + (broken ? u * 0.09 : 0);
    for (const side of sides) {
      for (let j = 0; j < 5; j++) {
        const v = side * (1.07 - 0.124 * j) * (1 - t * t);
        mark(
          u,
          g - 0.17 * j,
          v,
          j === 0 ? '=' : j === 3 ? 'H' : '#',
          0.32,
          j === 0 ? bone : j === 3 ? amber : stone,
          j === 0 ? 0.91 : j === 3 ? 0.74 : 0.48,
        );
      }
    }
    if (abs(i) === 15) {
      chain(f, u, 0, g, f.top, stone);
      if (!broken || i < 0) {
        for (let j = 0; j < 10; j++) {
          const k = j / 9;
          mark(u + 0.21 * sin(k * PI), g + 0.21 * j, -0.24, j === 9 ? '*' : '|', 0.27, j === 9 ? amber : stone, j === 9 ? 1.82 : 0.65);
        }
        haze(u, g + 1.91, -0.24, 1.1, 2.25, amber, 0.156);
      }
    }
    if (i % 6 === 0) for (let j = -5; j <= 5; j++) mark(u, g + 0.05, j * 0.16 * (1 - t * t), '=', 0.23, dark, 0.8, PI / 2);
  }
  for (let j = 0; j < 23; j++) {
    const y = 3.1 + 0.22 * j;
    mark(broken ? -0.62 - 0.134 * j : -0.74, y, 0, 'I', 0.35, bone, 0.89);
    if (!broken && j >= 4 && j <= 18) {
      const h = (j - 4) / 14;
      for (let i = 1; i <= 10 * (1 - h); i++)
        mark(
          -0.74 - 0.22 * i,
          y - 0.22,
          0.26 * sin(h * PI),
          i === 1 || i + 1 > 10 * (1 - h) || j === 4 ? '=' : i % 3 ? '|' : '.',
          0.24,
          silk,
          i % 3 ? 0.72 : 0.44,
        );
    }
    if (j < 3 || j > 20) continue;
    const h = (j - 3) / 17;
    for (let i = 0; i < 17 * (1 - h) + 1; i++) {
      if (broken && (i + j) % 6 === 2) continue;
      const edge = i === 0 || i + 1 > 17 * (1 - h) || j === 3;
      mark(
        (broken ? -0.62 - 0.134 * j : -0.74) + 0.21 * (i + 1),
        y,
        0.73 * sin(h * PI) + 0.25 * sin(0.22 * i),
        edge ? 'H' : i % 4 === 0 ? 'ᛊ' : ':',
        0.29,
        broken ? silk : ice,
        edge ? 1.12 : i % 4 ? 0.52 : 0.92,
      );
    }
  }
  haze(-0.69, 3.41, 0.5, 2.81, 8, broken ? silk : ice, 0.083);
}
// 樹冠と、獣のねぐらへ続く肋骨。奥ほど狭く、一本ずつ左右に振る。
function shelterRibs(f: Frame, green: boolean) {
  const { mark, haze, rng } = f;
  for (let j = 0; j < 7; j++)
    for (const s of sides) {
      const z = -2.4 + 0.72 * j;
      const tip = 4 + j * 0.39 + (green ? 0.22 * j : 0),
        spread = green ? 3.4 : 3.8 - 0.14 * j;
      for (let k = 0; k <= 19; k++) {
        const t = k / 19,
          a = t * PI * 0.5,
          u = s * (0.16 + spread * cos(a)),
          y = 2.31 + (tip - 2.31) * sin(a);
        const v = z + s * 0.29 * t * t;
        mark(u, y, v, k < 3 ? 'I' : k > 16 ? '=' : s < 0 ? '/' : '\\', 0.38, green ? leaf : bone, k % 4 === 0 ? 1.2 : 0.75);
        mark(u * 1.02, y + 0.24, v, '#', 0.39, green ? leaf : dark, 0.59, PI * 0.5);
        if (green && k % 3 === 2) {
          for (let i = 0; i < 5; i++)
            mark(
              u + rng() * 0.42 - 0.21,
              y + 0.1 + rng() * 0.43,
              v + rng() * 0.48,
              i % 2 ? '*' : 'ᛏ',
              0.27,
              i === 0 ? bone : leaf,
              0.67 + rng() * 0.77,
            );
        }
      }
      if (j % 2 === 0)
        for (let i = 0; i <= 5; i++)
          mark(s * (2.33 - 0.11 * i), tip - 0.2 * i - 0.48, z, i === 5 ? 'V' : '|', 0.32, green ? leaf : bone, 1.04);
    }
  haze(0, 4, -0.63, 3.1, 8.1, green ? leaf : amber, 0.1);
}
// 一方に鋭い角のある槌。傾いた柄と釣り合う重りが反対側に残る。
function hammer(f: Frame, bellows: boolean) {
  const { mark, haze } = f;
  const pitch = bellows ? 0 : 0.21;
  function point(u: number, h: number): [number, number] {
    return [cos(pitch) * u - sin(pitch) * h, 4.16 + sin(pitch) * u + cos(pitch) * h];
  }
  for (const s of sides) {
    const [ax, ay] = point(2.26 * s, bellows ? 1.26 : 0.81);
    chain(f, ax, 0, ay, f.top, stone);
    for (let i = 0; i <= 15; i++) {
      const t = i / 15,
        u = (0.1 + 3.58 * t) * s;
      const flare = bellows ? 1.11 * t : 0;
      const hh = bellows ? 0.62 + 0.32 * t : s === 1 && i >= 8 ? 0.95 * (1 - (i - 8) / 8) : i >= 11 ? 0.95 : i >= 8 ? 0.62 : 0.84;
      for (let j = -4; j <= 4; j++) {
        if (hh < 0.62 && abs(j) % 2) continue;
        const [x, y] = point(u, j * 0.25 * hh + flare);
        const width = bellows ? (j % 2 ? 0.83 : 0.48) : s > 0 ? Math.min(0.84, hh) : 0.88;
        const edge = abs(j) === 4 || i === 15,
          band = i === 0 || i === 7 || i === 11;
        for (const d of sides)
          mark(
            x,
            y,
            d * width,
            edge ? '=' : band ? 'I' : !i ? 'ᛊ' : bellows ? '~' : i % 2 === 1 ? 'H' : ':',
            0.31,
            band ? bone : edge ? amber : j % 2 ? dark : stone,
            band ? 1.05 : edge ? 0.92 : 0.53,
          );
        if (j === -4 || i === 15)
          for (let k = -3; k <= 3; k++) mark(x, y, (k * width) / 3, i === 15 ? 'I' : '#', 0.32, edge ? ember : stone, 0.77, PI / 2);
      }
    }
    if (!bellows)
      for (let j = 0; j <= 18; j++) {
        for (let i = 0; i < 2; i++) {
          const [x, y] = point(s * (0.12 + i * 0.26), 0.77 + 0.26 * j);
          mark(x, y, 0, j % 5 ? 'I' : '=', 0.32, j % 5 ? stone : amber, j % 5 ? 0.92 : 1.22);
        }
      }
    if (bellows)
      for (let j = 0; j <= 13; j++)
        mark(s * (1.6 - 0.13 * j), 6.17 + 0.14 * j, 0.12 * j, j === 13 ? 'ᚲ' : s > 0 ? '/' : '\\', 0.4, amber, 0.96);
    haze(1.38 * s, 2.27, 0.22, 1.43, 4.16, ember, 0.097, 0.32 * s);
  }
  for (let i = -6; i <= 6; i++) {
    const [x, y] = point(i * 0.24, -0.86);
    const n = i % 4 === 0 ? 8 : i % 2 ? 2 : 4;
    for (let j = 1; j < n; j++)
      mark(x + 0.07 * sin(j + i), y - 0.12 * j, -0.23, j === n - 1 ? '*' : "'", 0.17, amber, j === n - 1 ? 1.52 : 0.97);
  }
}
function sky(f: Frame, web: boolean) {
  const { mark, haze } = f;
  const span = web ? 3.95 : 4.21,
    cy = web ? 5.34 : 6.13;
  for (let j = 0; j < (web ? 12 : 8); j++) {
    const a = (tau * j) / (web ? 12 : 8),
      u = span * cos(a),
      v = span * 0.36 * sin(a);
    const y = cy + (web ? 2.73 : 3.31) * sin(a);
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const c = web ? silk : j % 2 ? violet : ice;
      mark(t * u, cy + (y - cy) * t, t * v, web ? ':' : i % 3 ? '#' : 'ᛏ', 0.28, c, web ? 0.83 : 1.01, a * 0.29);
      if (!web && i > 8 && i < 18) mark(t * u + 0.13 * sin(a), cy + (y - cy) * t - 0.15 * cos(a), t * v + 0.23, '#', 0.27, stone, 0.97);
      if (!web || i % 4 !== 0 || !i) continue;
      const end = a + tau / 12;
      for (let h = 1; h < 7; h++) {
        const q = h / 7;
        mark(
          t * (u * (1 - q) + span * cos(end) * q),
          cy + t * ((y - cy) * (1 - q) + 2.73 * sin(end) * q) - 0.19 * sin(PI * q),
          t * v + 0.11 * sin(PI * q),
          h === 4 ? 'o' : '.',
          0.24,
          silk,
          h === 4 ? 1.36 : 0.74,
        );
      }
    }
    if (web || j % 2) continue;
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      mark(u * t - 1.24 * (1 - t), y * t + (1 - t) * 3.1, v * t + (1 - t) * 1.43, '.', 0.2, violet, 0.66, PI * 0.25);
    }
  }
  for (let i = 0; i < 21; i++) {
    const a = (i * tau) / 21;
    mark(cos(a) * 0.86, cy + 0.58 * sin(a), 0.1, 'O', 0.29, web ? amber : bone, 1.27, a * 0.19);
  }
  haze(0, cy, 0, 2.63, 9.7, web ? silk : violet, 0.125);
}
function stars(f: Frame) {
  const { mark, haze, rng } = f;
  // 星の欠けた部分で月を描く。手前と奥の星の移動量が違う。
  for (let i = 0; i < 780; i++) {
    const u = (rng() - 0.5) * 8.8,
      v = (rng() - 0.5) * 4.24,
      y = 2.58 + rng() * 6.26;
    const r = Math.hypot(u, y - 5.66);
    if (r < 2.23) continue;
    mark(u, y, v, i % 7 ? '.' : i % 3 ? '+' : '*', 0.13 + rng() * 0.18, i % 9 ? violet : bone, 0.58 + rng() * 0.92, v * 0.55);
  }
  for (let j = 0; j < 84; j++) {
    const t = (j * tau) / 84;
    if (cos(t) > 0.41 && sin(t) > 0.24) continue;
    for (const s of sides)
      mark(2.28 * cos(t), 5.66 + 2.28 * sin(t), s * 0.62, j % 7 ? '.' : 'ᛊ', 0.33, j % 7 ? ice : bone, s === 1 ? 0.7 : 1.4, t * 0.18);
  }
  haze(-1.8, 4.72, 0.1, 1.56, 9.18, violet, 0.129);
}
function tombs(f: Frame) {
  const { mark, haze } = f;
  for (let i = -4; i <= 4; i++) {
    const u = i * 0.95;
    const h = 4.27 - abs(i) * 0.34;
    for (let j = 0; j < 12; j++) {
      const z = 2.7 - 0.056 * j;
      for (const s of sides) mark(u + s * 0.34, h - j * 0.26, z, j % 4 ? 'I' : 'H', 0.31, stone, 0.92);
      mark(
        u,
        h - 0.26 * j,
        z,
        j === 3 ? 'O' : j === 4 ? '+' : j === 0 ? '=' : j % 3 ? 'ᛁ' : 'ᚾ',
        j === 3 ? 0.41 : 0.27,
        j < 5 ? bone : silk,
        j === 3 ? 1.41 : 0.74,
      );
    }
    if (!(i % 2)) chain(f, u, 2.65, h + 0.2, f.top, stone);
  }
  haze(0, 2.8, 2, 2.8, 6.1, bone, 0.073);
}
function spiral(f: Frame, coil: boolean) {
  const { mark, haze } = f;
  for (let j = 0; j < 127; j++) {
    const a = (j * tau) / 63,
      t = j / 126;
    const r = 2.45 + 0.88 * sin(1.5 * a),
      v = 1.48 * sin(a);
    for (let i = 0; i < (coil ? 6 : 3); i++) {
      const s = i * 0.2 - (coil ? 0.5 : 0.2);
      const u = (r + s * cos(a)) * cos(a);
      const y = coil ? 2.95 + 4.55 * t + s + 0.43 * sin(a * 2.5) : 5 + 2.09 * sin(1.5 * a) + s;
      const ch = coil ? (i === 2 ? 'ᛊ' : j % 2 ? 'v' : 'V') : i === 1 ? '=' : j % 4 ? '#' : 'ᛜ';
      mark(u, y, v + s * sin(a), ch, 0.31, coil ? (i === 2 ? bone : leaf) : i === 1 ? amber : violet, i === 2 ? 1.23 : 0.73, -a);
    }
  }
  haze(0, 3.2, 0, 2.04, 7.4, coil ? leaf : violet, 0.1);
}
function icefall(f: Frame) {
  const { mark, haze, rng } = f;
  for (let j = 0; j < 21; j++) {
    const u = (j - 10) * 0.41,
      z = sin(j * 0.84) * 1.51;
    const base = 3.8 + 1.18 * cos(0.82 * j) + 0.68 * rng();
    for (let i = 0; i < 23; i++) {
      const t = i / 23,
        y = base + (f.top - base) * t;
      mark(u, y, z, i === 0 ? 'V' : i % 7 ? 'I' : 'ᛁ', 0.26, i % 7 ? ice : silk, i < 3 ? 1.31 : 0.78);
      for (const s of sides) if (i > 6) mark(u + 0.22 * t * s, y, z + 0.18 * t * s, '#', 0.27, ice, 0.41, PI / 2);
    }
  }
  for (const s of sides) haze(2.5 * s, 5, -0.1, 1.91, 8.34, ice, 0.12);
}
function ashPlume(f: Frame) {
  const { mark, haze } = f;
  for (const s of sides) {
    for (let j = 0; j < 10; j++)
      for (let i = 0; i < 24; i++) {
        const t = i / 23,
          u = 0.12 + t * (4.46 - 0.21 * j),
          y = 3.9 + 1.35 * t + (2.26 - j * 0.39) * t * t;
        const v = sin(t * 4) + 0.17 * j - 1.14;
        mark(u * s, y, v, i === 23 ? 'ᚲ' : s === 1 ? '/' : '\\', 0.26, i > 20 ? bone : j % 3 ? amber : ember, i > 20 ? 1.4 : 0.91);
        if (i > 9) mark(u * s, y + 0.14, v + 0.17, '*', 0.16, ember, 0.58, PI / 2);
      }
    for (let i = 0; i < 23; i++) {
      const t = i / 22;
      mark(s * 0.34 * cos(t * PI * 2), 2.7 + t * 3.9, 0.47 * sin(t * 5), i % 3 ? 'I' : 'O', 0.35, bone, 1.13);
    }
    haze(1.39 * s, 3, 0.22, 1.73, 6.24, amber, 0.104, 0.54 * s);
  }
}
const forms: Record<RefugeKind, (f: Frame) => void> = {
  press: stonePress,
  well,
  pier: (f) => boat(f, false),
  grove: (f) => shelterRibs(f, true),
  foundry: (f) => hammer(f, false),
  bellows: (f) => hammer(f, true),
  shuttle: (f) => sky(f, false),
  stars,
  tombs,
  fangs: (f) => shelterRibs(f, false),
  wreck: (f) => boat(f, true),
  web: (f) => sky(f, true),
  coil: (f) => spiral(f, true),
  prism: (f) => spiral(f, false),
  lens: icefall,
  plume: ashPlume,
};
export function refugeArt(l: Level, seed: number, put: Inscribe, shafts: Shaft[]) {
  const r = l.refuge;
  if (!r) return;
  const { inward, center: cell, small } = r;
  const yaw = inward === W ? PI : inward === -W ? 0 : inward === 1 ? -PI / 2 : PI / 2;
  const f = landscapeFrame(l, { cell, span: small ? 5 : 7, height: Math.min(nth(l.ceil, cell), 9.2), yaw, variant: 0 }, seed, put, shafts);
  forms[r.kind](f);
  // 岸の両側を短い碑銘で結ぶ。足を踏み入れた後も帰りの口がわかる。
  for (const s of sides) {
    const at = (small ? 4 : 6) * s;
    for (let i = -4; i <= 4; i++) {
      const v = small ? -2.65 : -4.65;
      f.mark(
        at + 0.22 * i,
        2.48 + 0.3 * cos(i * 0.36),
        v,
        i === 0 ? sigil(r.kind) : abs(i) === 4 ? 'o' : '=',
        i === 0 ? 0.43 : 0.24,
        i === 0 ? bone : amber,
        i === 0 ? 1.52 : 0.73,
      );
    }
  }
}
