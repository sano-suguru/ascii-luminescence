import { nth } from './array.ts';
import type { Inscribe } from './architecture.ts';
import type { Level } from './generate.ts';
import { landscapeFrame, type Frame, bone, stone, ice, amber, ember, violet } from './landscape.ts';
import { keyedRand } from './random.ts';
import type { Shaft } from './shafts.ts';
import { CELL_COUNT, MAP_WIDTH as W, TILE_FLOOR, TILE_WALL } from './world.ts';

const { sin, cos, PI } = Math;
const tau = 2 * PI;

// 本棚は石壁に沿って並べる。刻まれた絵や鉱脈、扉がある場所は空けておく。
export function stacks(l: Level, seed: number, put: Inscribe, shafts: Shaft[]): void {
  for (let i = 0; i < CELL_COUNT; i++) {
    if (l.tile[i] !== TILE_FLOOR || nth(l.roomOf, i) < 0 || l.solid.has(i) || l.vaultCell[i]) continue;
    const rng = keyedRand('folios', seed, i);
    if (rng() < 0.34) continue;
    for (let d = 0; d < 4; d++) {
      const a = (PI / 2) * d,
        step = -Math.round(sin(a)) - W * Math.round(cos(a)),
        side = Math.abs(step) === 1 ? W : 1;
      if (
        l.tile[i + step] !== TILE_WALL ||
        l.vein[i + step] ||
        l.tile[i + step + side] !== TILE_WALL ||
        l.tile[i + step - side] !== TILE_WALL
      )
        continue;
      if (l.engr.has(i * 4) || l.engr.has(i * 4 + 1) || l.engr.has(i * 4 + 2) || l.engr.has(i * 4 + 3)) continue;
      const { mark, haze } = landscapeFrame(l, { cell: i, yaw: a, span: 1, height: nth(l.ceil, i), variant: 0 }, seed, put, shafts);
      for (let shelf = 0; shelf <= 4; shelf++) {
        const y = 0.18 + shelf * 0.63;
        for (let k = -4; k <= 4; k++) mark(0.218 * k, y, 0.78, shelf === 4 ? '=' : '-', 0.27, shelf === 4 ? bone : stone, 0.73);
        if (shelf === 4) break;
        for (const s of [-1, 1]) {
          for (let k = 0; k < 2; k++) mark(s * 0.92, y + 0.18 + k * 0.28, 0.75, 'I', 0.3, stone, 0.96);
        }
        for (let k = -3; k <= 3; k++) {
          if (rng() < 0.26) continue;
          const h = 0.24 + 0.18 * rng(),
            x = k * 0.218,
            col = rng() < 0.58 ? violet : ice;
          const lit = rng() < 0.099;
          mark(x, h * 0.57 + y, 0.79, lit ? 'ᛁ' : 'I', h, lit ? bone : col, lit ? 1.25 : 0.33 + rng() * 0.31);
          mark(x, h * 1.06 + y, 0.79, lit ? 'ᚱ' : '-', 0.17, lit ? amber : col, lit ? 1.55 : 0.59);
        }
      }
      if (rng() < 0.34) haze(0, 1.6, 0.79, 1.8, 3.3, violet, 0.081);
      break;
    }
  }
}

// 火山の硫黄の煙の中に吊るされた火籠。近づくと、溶けた跡がひとつずつ文字になる。
export function crucible(f: Frame): void {
  const { mark, haze, radius: r, top, variant, rng } = f;
  const bottom = 2.9 + (top - 3) * 0.16,
    w = Math.min(r * 0.65, 1.8),
    height = Math.min(top - bottom - 0.3, w * 1.17);
  if (height < 0.75) return;
  for (let j = 0; j < 11; j++) {
    const t = j / 10,
      y = bottom + height * t;
    const rad = w * (0.28 + 0.72 * Math.sqrt(t)),
      n = Math.ceil((tau * rad) / 0.21);
    const band = j === 0 || j === 8 || j === 10;
    for (let k = 0; k < n; k++) {
      const a = (k * tau) / n;
      if (!band && k % 3 === 0) continue;
      const hot = sin(a * 9 + t * 3) > 0.7;
      mark(
        rad * cos(a),
        y,
        rad * sin(a),
        band ? '=' : hot ? '|' : '#',
        0.33,
        band ? amber : hot ? ember : stone,
        band ? 0.96 : hot ? 1.05 : 0.41,
        PI * 0.5 - a,
      );
    }
  }
  for (let j = 0; j < 4; j++) {
    const a = (j + 0.5) * PI * 0.5 + variant * 0.21;
    for (let y = bottom + height; y < top; y += 0.22) {
      const rad = w + Math.min(1.4, (y - bottom - height) * 0.44);
      mark(rad * cos(a), y, rad * sin(a), 'O', 0.29, stone, 0.85, PI * 0.5 - a);
    }
    const x = w * cos(a),
      z = w * sin(a);
    const max = 0.15 + rng() * 0.62;
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      mark(x * (1 + 0.19 * t), bottom + height - t * max, z * (1 + 0.19 * t), k === 7 ? '*' : ':', 0.24, amber, 1.26 - t * 0.62, a);
    }
  }
  for (let j = 0; j < 42; j++) {
    const a = rng() * tau,
      t = rng(),
      d = w * rng();
    mark(
      d * cos(a),
      bottom + height + t * t * 2.8,
      d * sin(a),
      t < 0.3 ? '^' : "'",
      0.19 + rng() * 0.18,
      t > 0.6 ? bone : amber,
      1.92 - t,
      a,
    );
  }
  haze(0, bottom + height, 0, 4 * w, 4 * w, ember, 0.18);
  haze(0, bottom + height + 0.7, 0, w * 2.8, 4.1, amber, 0.12, 0.17);
}

// 三つの光が飛ぶ前から、同じ三色の火が曲がり角を案内する。王が動き出した後も道の方を指す。
function aisle(l: Level, seed: number, put: Inscribe, shafts: Shaft[]) {
  if (!l.dais) return;
  const { path, form } = l.dais;
  const tip = form === 'cross' ? '+' : form === 'wheel' ? 'o' : '*';
  for (let k = 1; k < path.length - 2; k++) {
    const cell = nth(path, k),
      next = nth(path, k + 1),
      turn = next - cell !== cell - nth(path, k - 1);
    if (!turn && k % 2 === 0) continue;
    const yaw = Math.atan2((cell % W) - (next % W), Math.floor(cell / W) - Math.floor(next / W));
    const { mark } = landscapeFrame(l, { cell, yaw, span: 1, height: 1, variant: 0 }, seed, put, shafts);
    for (const side of [-1, 1]) {
      const x = side * 0.67;
      mark(x, 0.14, 0, '.', 0.27, violet, 0.98);
      mark(x, 0.19, 0.22, ':', 0.23, ice, 1.55);
      mark(x, 0.24, 0.45, tip, turn ? 0.38 : 0.27, bone, 1.83);
      if (!turn) continue;
      // 曲がる所では両脇の短い柱から、次の足場に向かって明るい縁が伸びる。
      mark(x, 0.44, 0.12, '|', 0.42, violet, 1.1);
      mark(x, 0.73, 0.12, tip, 0.32, amber, 1.9);
      const came = cell - nth(path, k - 1),
        out = next - cell;
      const outer = Math.trunc(came / W) * (out % W) - (came % W) * Math.trunc(out / W);
      if (side === outer) {
        // 角の外側では、来た方を向く文字の手すりを高くし、行き先に向けて下げる。
        // 曲がった先を向く字は、正面から近づくと薄い線しか見えない。
        const face = (-outer * Math.PI) / 2;
        mark(x, 0.69, -0.3, '|', 0.58, amber, 1.21, face);
        mark(x, 1.13, -0.3, tip, 0.35, bone, 1.48, face);
        for (let j = 0; j < 5; j++) {
          const u = j / 4;
          mark(x, 1.02 - u * u * 0.48, 0.02 + u * 1.25, j % 2 === 0 ? ':' : '.', 0.24, amber, 1.6 - u * 0.34, face);
        }
      }
      for (let j = 0; j < 3; j++) mark(x, 0.16, 0.64 + j * 0.23, '.', 0.19, amber, 1.6 - j * 0.28);
    }
  }
}

// 冠を描く位置は王の影が立ち上がる位置と揃え、戦いの高さは空けておく。
export function crown(l: Level, seat: number, seed: number, put: Inscribe, shafts: Shaft[]): void {
  const top = l.dais ? Math.min(14.8, nth(l.ceil, seat)) : nth(l.ceil, seat),
    base = Math.max(2.87, top * 0.68),
    h = top - base - 0.12;
  if (h < 0.63) return;
  const r = Math.min(4.1, 1.1 + 0.6 * h);
  const { mark, haze } = landscapeFrame(l, { cell: seat, yaw: 0, span: r, height: top, variant: 0 }, seed, put, shafts);
  if (l.dais) {
    aisle(l, seed, put, shafts);
    // 王冠の周りに、足場と同じ輪・十字・星の輪郭を掛ける。羽根の広がる高さは空けておく。
    const sides = l.dais.form === 'cross' ? 4 : l.dais.form === 'star' ? 8 : 12;
    for (let j = 0; j < sides; j++) {
      const a = (tau * j) / sides;
      for (let k = -7; k <= 7; k++) {
        const t = k / 7,
          bend = a + (t * PI * 0.86) / sides;
        const reach = r + (sides === 12 ? 1.2 : sides === 4 ? 0.85 + 1.8 * (1 - Math.abs(t)) : 1.32 + 0.84 * (1 - Math.abs(t)));
        const rise = base + 0.14 + (sides === 12 ? 0.29 * sin(2 * bend) : 0.94 * (1 - Math.abs(t)));
        mark(
          cos(bend) * reach,
          rise,
          sin(bend) * reach,
          k === 0 ? 'ᛜ' : sides === 12 ? '-' : k < 0 ? '/' : '\\',
          k === 0 ? 0.43 : 0.29,
          k === 0 ? bone : ice,
          k === 0 ? 1.72 : 0.84,
          PI * 0.5 - bend,
        );
      }
    }
  }
  for (let i = 0; i < 168; i++) {
    const a = (i * tau) / 168,
      p = 1 - Math.abs((i % 24) - 12) / 12,
      x = cos(a),
      z = sin(a);
    for (let j = 0; j < 3; j++) {
      const reach = r + j * 0.11;
      mark(reach * x, base + j * 0.17, reach * z, j === 1 ? '#' : '=', 0.33, j === 1 ? stone : bone, j === 1 ? 0.64 : 1.06, PI * 0.5 - a);
    }
    const reach = r + 0.32 * p;
    const rise = base + 0.38 + p * (h - 0.52);
    mark(
      reach * x,
      rise,
      reach * z,
      p === 1 ? 'ᛜ' : i % 24 < 12 ? '/' : '\\',
      p === 1 ? 0.59 : 0.28,
      p === 1 ? ice : amber,
      p === 1 ? 2.3 : 1.26,
      PI * 0.5 - a,
    );
    if (i % 3 === 0) for (let y = base + 0.48; y < rise; y += 0.28) mark(r * x, y, r * z, 'I', 0.32, stone, 0.57, PI * 0.5 - a);
    if (p === 1) haze(reach * x, rise, reach * z, 3.5, 4.8, violet, 0.067);
  }
}
