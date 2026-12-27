import { nth } from './array.ts';
import type { Level } from './generate.ts';
import type { Inscribe } from './architecture.ts';
import { amber, bone, dark, ember, landscapeFrame, ice, stone, violet, type Frame } from './landscape.ts';
import { keyedRand } from './random.ts';
import type { Shaft } from './shafts.ts';
import { VAULTS } from './vaults.ts';
import { CELL, CELL_COUNT, MAP_WIDTH as W, VAULT_WALL_H, cellCenter } from './world.ts';

const { sin, cos, PI } = Math;

// 入口と出口の小部屋。二人幅の通路に沿って、町の吊り灯か大広間の垂れ幕を並べる。
function gallery(f: Frame, town: boolean): void {
  const { mark, haze } = f;
  for (const side of [-1, 1]) {
    const u = side * 2.19;
    for (let j = 0; j < 12; j++) {
      const y = 0.14 + 0.28 * j;
      mark(u, y, 0, j % 4 === 0 ? 'H' : 'I', 0.36, stone, 0.67);
      mark(u + 0.18 * side, y, 0, j % 4 === 0 ? '+' : '|', 0.3, town ? amber : ice, 0.7, side * 0.66);
    }
    if (town) {
      for (let j = 0; j < 8; j++) {
        const t = j / 7;
        mark(u * 1.27, 2.95 - t * 1.2, 0, t > 0.4 ? '#' : ':', 0.31, t > 0.4 ? amber : bone, 0.58 + t);
        if (t > 0.35 && t < 1) for (const s of [-1, 1]) mark(u * 1.27 + s * 0.18, 2.95 - t * 1.2, 0, '[', 0.25, bone, 0.95);
      }
      haze(u * 1.27, 2.04, 0, 2.6, 3.1, amber, 0.12);
    } else {
      hanging(f, u * 1.41, 3.47, 0, 2.77, side);
    }
    for (let k = 0; k < 13; k++) {
      const t = k / 12;
      mark(u * t, town ? 2.65 + 0.63 * t * t : 3.43 - 0.8 * t, 0, town ? 'o' : '=', 0.26, town ? bone : ice, 0.6);
      if (town && k % 4 === 0) mark(u * t, 2.47 + 0.63 * t * t, 0, '*', 0.26, amber, 1.67);
    }
  }
}

// 裏返しても読める紋章。下の端の長さを違えて、遠くでは燕尾の形になる。
function hanging(f: Frame, x: number, y: number, z: number, len: number, flip: number): void {
  const { mark } = f;
  const n = Math.ceil(len / 0.23);
  const col = flip > 0 ? ember : violet;
  for (let j = 0; j < n; j++)
    for (let i = -3; i <= 3; i++) {
      const t = j / n,
        w = Math.abs(i);
      if (t > 0.75 + w * 0.078) continue;
      const hem = w === 3 || j === 0;
      const signet = (w === Math.abs(j - 4) && w < 3) || (j > 4 && j < 9 && !w);
      mark(
        x + 0.19 * i,
        y - j * 0.23,
        z + 0.15 * sin(i + flip * t * 3),
        hem ? (j === 0 ? '=' : '|') : signet ? '*' : '#',
        0.27,
        hem ? bone : signet ? ice : col,
        hem ? 0.71 : signet ? 1.38 : 0.43 + 0.17 * cos(i * 2.4),
      );
    }
}

export function pavilion(f: Frame): void {
  const { mark, haze, top, radius: r, variant } = f;
  if (top < 5) return;
  for (let k = 0; k < 6; k++) {
    const a = (k * PI) / 3;
    for (let j = 0; j < 22; j++) {
      const t = j / 21,
        y = top - 0.16 - 1.47 * sin(t * PI * 0.8);
      mark(cos(a) * r * t, y, sin(a) * r * t, '=', 0.32, j % 3 === 0 ? bone : stone, j % 3 === 0 ? 0.82 : 0.65, a);
      if (j % 4 === 0) mark(cos(a) * r * t, y - 0.24, sin(a) * r * t, 'ᛜ', 0.29, amber, 1.8, -a);
    }
    if (k !== 0 && k !== 3) hanging(f, cos(a) * r, top - 1.16, sin(a) * r, 3.5 + variant * 0.7, k % 2 ? -1 : 1);
  }
  haze(0, top - 2, r * 0.46, r * 2.6, 11, bone, 0.085, 0.75);
}

export function astrolabe(f: Frame): void {
  const { mark, haze, radius, top, variant } = f;
  const y = top - 0.35,
    r = Math.min(radius, 3.9);
  for (let k = 0; k < 6; k++) {
    const a = (k * PI) / 3 + variant * 0.32;
    for (let j = 0; j < 17; j++) {
      const t = j / 16,
        u = r * (cos(a) * (1 - t) + cos(a + (PI * 2) / 3) * t),
        v = r * (sin(a) * (1 - t) + sin(a + (PI * 2) / 3) * t);
      mark(u, y, v, j % 3 === 0 ? 'ᛜ' : '-', 0.3, ice, j % 3 === 0 ? 1.35 : 0.82, a * 1.4);
    }
    mark(r * cos(a), y - 0.22, r * sin(a), '*', 0.41, bone, 1.31);
  }
  for (let j = 0; j < 45; j++) {
    const t = j / 44,
      b = t * 8.5;
    mark(0.42 * cos(b), y - t * Math.max(0, top - 2.75), 0.42 * sin(b), 'ᚲ', 0.23, violet, 0.86, -b);
  }
  // 入口からは一対の瞼、下を歩けば二つの三角形と螺旋に分かれる。
  for (const side of [-1, 1]) {
    for (let j = 0; j <= 36; j++) {
      const a = (j / 36) * PI;
      const u = r * cos(a),
        rise = (y - 2.18) * (0.45 + side * 0.4 * sin(a));
      mark(u, 2.18 + rise, -0.28 - 0.31 * sin(a), j % 6 === 0 ? '*' : '~', 0.25, j % 6 === 0 ? bone : ice, j % 6 === 0 ? 1.16 : 0.74);
    }
  }
  mark(0, 2.18 + 0.45 * (y - 2.18), -0.66, 'ᛜ', 0.59, amber, 1.7);
  haze(0, top - 1, 0, 4, 7, violet, 0.12, 0.13);
}

export function forge(f: Frame): void {
  const { mark, haze, radius, top, variant } = f;
  const y = Math.min(3.18, top - 0.38),
    r = Math.min(radius, 4.8);
  for (let i = -17; i <= 17; i++) {
    const u = (i * r) / 17;
    for (const v of [-0.2, 0.2]) {
      mark(u, y, v, '=', 0.36, amber, 0.72);
      mark(u, y + 0.22, v, 'H', 0.38, stone, 0.57);
    }
    if (i % 3 !== 0 || y < 2.8) continue;
    mark(u, y - 0.18, 0, '#', 0.4, stone, 0.56);
    mark(u, y - 0.38, 0, 'V', 0.37, ember, 0.82);
  }
  for (const x of [-r * 0.64, r * 0.64]) {
    for (let j = 0; y + j * 0.18 < top; j++) mark(x, y + j * 0.18, 0, j % 2 ? 'O' : '|', 0.29, stone, 0.92);
    for (const side of [-1, 1]) {
      for (let j = 0; j < 10; j++) {
        const t = j / 10;
        mark(x + side * t * 0.87, y + t * 0.9, 0.12, t > 0.95 ? '=' : side === 1 ? '/' : '\\', 0.32, bone, 0.7);
      }
    }
    if (top > 4.36) hanging(f, x * 1.26, top - 0.13, -0.34, top - 2.52, x > 0 ? 1 : -1);
    haze(x, y - 0.25, 0, 3.8, top * 1.55, variant === 1 ? amber : ember, 0.068);
  }
}

// 屋根のある区画ごとに上階を増築する。壁の位置は変えず、階高と窓の間隔を棟ごとに保つ。
function streets(l: Level, seed: number, put: Inscribe, shafts: Shaft[]): void {
  const seen = new Uint8Array(CELL_COUNT);
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    const n = nth(l.vaultCell, cell);
    if (!n || seen[cell]) continue;
    const vault = nth(VAULTS, n - 1);
    if (!vault.roof) continue;
    const cells = new Set([cell]);
    let left = W,
      right = 0,
      front = CELL_COUNT,
      back = 0;
    for (const i of cells) {
      seen[i] = 1;
      left = Math.min(left, i % W);
      right = Math.max(right, i % W);
      front = Math.min(front, Math.floor(i / W));
      back = Math.max(back, Math.floor(i / W));
      for (const j of [i - 1, i + 1, i - W, i + W]) if (l.vaultCell[j] === n) cells.add(j);
    }
    const rng = keyedRand('city', seed, cell),
      temple = vault.k === 'townTemple',
      col = temple ? ice : vault.k === 'shop' ? bone : amber;
    const floors = temple ? 3 : 1 + Math.floor(rng() * 2.45);
    const center = Math.floor((front + back) / 2) * W + Math.floor((left + right) / 2);
    const [x, z] = cellCenter(center);
    const dx = ((right - left) * CELL) / 2 - 0.25,
      dz = ((back - front) * CELL) / 2 - 0.25;
    if (dx <= 0 || dz <= 0) continue;
    const y0 = VAULT_WALL_H + 0.12;
    for (let k = 0; k < 4; k++) {
      const a = (k * PI) / 2,
        s = sin(a),
        c = cos(a);
      for (let j = 0; j < floors; j++) {
        const y = y0 + j * 1.13,
          w = (k % 2 ? dz : dx) - j * 0.64,
          d = (k % 2 ? dx : dz) - j * 0.64,
          count = Math.max(2, Math.round(w * 1.53));
        const draw = (u: number, h: number, ch: string, p: number, lit = false) => {
          put(x + u * c + s * d, y + h, z - u * s + c * d, a, lit ? 0.31 : 0.42, ch, lit ? col : stone, p, center);
        };
        for (let t = 0; t <= count; t++) {
          const u = ((t * 2) / count - 1) * w;
          for (let v = 0; v < 3; v++) draw(u, v * 0.36, 'I', 0.38);
          if (t === count) break;
          const half = w / count;
          draw(u + half * 0.64, 0, '=', 0.46);
          draw(u + half * 1.36, 0, '=', 0.46);
          if (rng() < (temple ? 0.14 : 0.38)) continue;
          const p = 0.59 + 1.01 * rng();
          for (const b of [-1, 1]) for (let h = 0; h < 2; h++) draw(u + half + b * 0.15, 0.36 + h * 0.23, b > 0 ? ']' : '[', p, true);
          draw(u + half, 0.85, '-', p * 0.63, true);
        }
        if (j === floors - 1) {
          for (let t = 0; t < count * 2; t++) draw((t / count - 1) * w, 1.0, t % 2 ? '#' : '=', 0.6);
          for (let h = 1; h <= 6; h++) {
            const t = 1 - h / 6;
            put(x + (w * c + s * d) * t, y + 1 + h * 0.28, z + (-w * s + c * d) * t, a, 0.55, '#', dark, 0.78, center);
          }
        }
      }
    }
    const h = y0 + floors * 1.13;
    put(x, h + 1.62, z, 0, 0.54, temple ? 'ᛜ' : 'ᛏ', col, 1.42, center);
    shafts.push({ x, y: h - 0.8, z, width: dx * 4, height: 8, color: col, light: temple ? 0.13 : 0.069, leanX: 0, leanZ: 0 });
  }
}

export function hall(l: Level, town: boolean, seed: number, put: Inscribe, shafts: Shaft[]): void {
  if (town) streets(l, seed, put, shafts);
  else {
    // 中央を横切る背の高い梁。柱の下に入るたびに、その次の旗が見えてくる。
    const r = nth(l.rooms, 1);
    for (let x = r.x + 5; x < r.x + r.w - 2; x += 6) {
      const cell = r.cy * W + x;
      const f = landscapeFrame(l, { cell, span: 8, height: nth(l.ceil, cell), yaw: -PI / 2, variant: 0 }, seed, put, shafts);
      const { mark, haze, top } = f;
      for (const s of [-1, 1]) {
        for (let j = 0; j < 33; j++) {
          const t = j / 32,
            a = (t * PI) / 2;
          const u = s * 7.25 * sin(a),
            y = 3.15 + (top - 3.6) * cos(a);
          mark(u, y, 0, j % 4 === 0 ? '+' : '=', 0.46, j % 4 === 0 ? amber : stone, 0.86);
          mark(u, y - 0.22, -0.15, j % 4 === 0 ? 'ᛜ' : ':', 0.32, j % 4 === 0 ? bone : ice, 0.68);
          mark(u, y + 0.18, 0.26, '#', 0.51, stone, 0.41);
        }
        hanging(f, 5.6 * s, top - 0.25, 0, top - 3.2, s);
        haze(s * 5.6, 5.5, 0, 5, 11, s === 1 ? amber : violet, 0.087, 0.35);
      }
    }
  }
  // 小部屋と通路が接する2列の境から見る。反対側からでも入口を見つけられるよう両端に置く。
  for (const ri of [0, 2]) {
    const r = nth(l.rooms, ri),
      cell = (r.y + Math.floor(r.h / 2)) * W + (ri === 0 ? r.x + r.w - 1 : r.x);
    const f = landscapeFrame(l, { cell, span: 5, height: nth(l.ceil, cell), yaw: -PI / 2, variant: 0 }, seed, put, shafts);
    // 通路は部屋の中心から右に1マス広い。
    const shift = CELL / 2;
    gallery({ ...f, mark: (u, ...p) => f.mark(u + shift, ...p), haze: (u, ...p) => f.haze(u + shift, ...p) }, town);
  }
}
