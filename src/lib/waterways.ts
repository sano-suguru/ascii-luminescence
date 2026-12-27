import { nth } from './array.ts';
import type { Level } from './generate.ts';
import type { Inscribe } from './architecture.ts';
import type { Shaft } from './shafts.ts';
import { keyedRand } from './random.ts';
import { landscapeFrame, dark, stone, ice, amber, bone, ember, leaf, violet, type Frame } from './landscape.ts';
import { CELL_COUNT, MAP_WIDTH as W, TILE_FLOOR, LQ_DEEP, LQ_LAVA, LQ_WATER, CELL } from './world.ts';

const { sin, cos, PI } = Math;

function fronds(f: Frame, side: number): void {
  const { mark, haze, rng, variant: k } = f;
  const tint = k === 0 ? leaf : k === 1 ? ice : violet;
  const s = 0.54 + 0.46 * rng(),
    blades = 5 + Math.floor(4 * rng());
  for (let j = 0; j < blades; j++) {
    const a = (j / blades) * 2 * PI,
      x0 = (rng() - 0.5) * 1.25,
      z0 = side * (0.67 + rng() * 0.3),
      h = s * (0.45 + 0.48 * rng()),
      w = 0.3 + 0.38 * rng();
    for (let i = 1; i < 6; i++) {
      const t = i / 5,
        y = h * t * (1.6 - 0.75 * t);
      mark(
        x0 + cos(a) * w * t * t,
        y,
        z0 + sin(a) * w * t * t,
        i === 5 ? 'v' : i < 3 ? 'Y' : cos(a) < 0 ? '\\' : '/',
        i === 5 ? 0.14 : 0.2,
        i < 3 ? leaf : tint,
        0.19 + t * t * 0.72,
        -a,
      );
    }
    if (j % 4 === 0) {
      const x = x0 + w * cos(a),
        z = z0 + w * sin(a);
      mark(x, h * 0.86 + 0.09, z, '*', 0.24, bone, 1.4);
      mark(x, h * 0.86 + 0.09, z, '*', 0.21, tint, 1.7, PI * 0.5);
    }
  }
  haze(0, 0.23, side * 0.8, 2.8, 1.8, tint, 0.051);
}

function cascade(f: Frame): void {
  const { mark, haze, top, rng } = f;
  // 動く水は中心にある。上で割れて下で細くなった流れを添え、落ちた先の岸は静かに保つ。
  for (let k = 0; k < 9; k++) {
    const a = (PI * 2 * k) / 9,
      r = 0.5 + rng() * 0.94,
      lo = 0.3 + rng() * (top - 0.9);
    for (let y = top - 0.18; y > lo; y -= 0.22) {
      const reach = r * (0.35 + 0.65 * (y / top) ** 4),
        b = rng();
      mark(reach * cos(a), y, reach * sin(a), b < 0.33 ? '|' : b < 0.72 ? ':' : "'", 0.25, b < 0.5 ? ice : leaf, 0.25 + 0.68 * b, a * 1.86);
    }
  }
  haze(0, top * 0.53, 0, 2.7, top * 1.6, ice, 0.08, -0.18);
  haze(-0.84, top * 0.58, 0, 1.05, top * 1.58, ice, 0.11, -0.52);
  haze(0, 0.4, 0, 6.9, 2.8, ice, 0.093);
}

function pipe(f: Frame): void {
  const { top, mark, haze, variant, rng } = f;
  // 既に溶岩の所からだけ黒い柱を立てる。手前の輪郭は稜線、奥は赤い照り返し。
  const h = Math.min(top - 0.28, 3.8 + rng() * 6.4);
  for (let k = 0; k < 5; k++) {
    const a = k * 1.257,
      r = k === 0 ? 0 : 0.68,
      x = cos(a) * r,
      z = sin(a) * r,
      th = k === 0 ? h : h * (0.32 + 0.55 * rng());
    for (let j = 0; j < 6; j++) {
      const b = (j * PI) / 3,
        px = x + 0.39 * cos(b),
        pz = z + 0.39 * sin(b);
      for (let y = th; y > 0; y -= 0.36) {
        const hot = j % 3 === 0 && (variant === 2 || k === 0);
        mark(
          px,
          y,
          pz,
          y === th ? '=' : hot ? '|' : j % 2 ? 'I' : '#',
          0.44,
          y === th ? amber : hot ? ember : stone,
          y === th ? 0.92 : hot ? 0.82 : 0.18 + 0.14 * (1 - y / th),
          -b + 0.42,
        );
      }
    }
  }
  if (variant === 2) {
    for (let j = 0; j < 32; j++) {
      const t = rng(),
        a = rng() * PI * 2;
      mark(cos(a) * 1.5 * t, h + t * 3, sin(a) * 1.5 * t, rng() < 0.5 ? "'" : '*', 0.23, amber, 0.82 + t, 2 * a);
    }
  }
  haze(0, 0.5, 0, 8, 5.4, ember, 0.16);
  haze(0, h * 0.54, 1, 4, h * 1.9, ember, 0.08, 0.48);
}

function spill(f: Frame): void {
  const { top, mark, haze, rng } = f;
  const tilt = 0.3 + rng() * 0.48;
  for (let j = 0; j < 13; j++) {
    const a = j * ((PI * 2) / 13),
      str = 0.25 + rng() * 0.85;
    for (let y = 0.16; y < top; y += 0.26) {
      const width = 0.41 + 0.69 * Math.pow(y / top, 5) + 0.24 * Math.exp(-y);
      const x = cos(a) * width + (tilt * y) / top,
        z = sin(a) * width;
      const hot = j % 5 !== 0;
      if (!hot && rng() < 0.36) continue;
      mark(
        x,
        y,
        z,
        hot ? (rng() < 0.68 ? '|' : ':') : '#',
        0.32,
        !hot ? dark : str > 0.82 ? amber : ember,
        hot ? str * (0.86 + rng()) : 0.48,
        a + 0.06 * y,
      );
    }
  }
  haze(0, top * 0.45, 0, 3.6, top * 1.7, ember, 0.17, tilt * 0.5);
  haze(0, 0.3, 0, 6, 3, amber, 0.13);
}

type Site = { cell: number; variant: number };
const distance = (a: number, b: number) => Math.hypot((a % W) - (b % W), Math.floor(a / W) - Math.floor(b / W));

export function waterways(l: Level, region: string, seed: number, put: Inscribe, shafts: Shaft[]): void {
  const rng = keyedRand('shore', seed);
  const at = (cell: number, variant: number) =>
    landscapeFrame(l, { cell, yaw: 0, span: 2, height: nth(l.ceil, cell), variant }, seed, put, shafts);
  for (const fix of l.fixtures)
    if (fix.type === 'fall') {
      const cell = Math.floor(fix.x / CELL) + W * Math.floor(fix.z / CELL);
      cascade(at(cell, 0));
    }
  if (region === 'cavern') {
    const side = rng() < 0.5 ? -1 : 1;
    // 川は西から東へ蛇行する。水辺の片岸だけを選んで群落を作り、対岸の輪郭を空ける。
    for (let i = W; i < CELL_COUNT - W; i++) {
      if (!l.flow[i] || l.bridge[i] || l.tile[i] !== TILE_FLOOR) continue;
      if (l.liquid[i] !== LQ_WATER && l.liquid[i] !== LQ_DEEP) continue;
      const bank = i - side * W;
      if (l.tile[bank] !== TILE_FLOOR || l.liquid[bank] || l.bridge[bank]) continue;
      const n = i % W;
      if (sin(n * 0.55 + (seed % 15)) + 0.51 < rng() * 0.8) continue;
      fronds(at(i, Math.floor(n / 16) % 3), side);
    }
  }
  if (region !== 'magma' && region !== 'volcano') return;
  const pools: Site[] = [];
  const vol = region === 'volcano';
  for (let i = W; i < CELL_COUNT - W; i++) {
    if (l.liquid[i] !== LQ_LAVA || l.bridge[i] || nth(l.ceil, i) < 4.9) continue;
    // 足場側へ張り出さない幅のある所を選ぶ。
    if ([1, -1, W, -W].some((d) => l.liquid[i + d] !== LQ_LAVA || l.bridge[i + d])) continue;
    pools.push({ cell: i, variant: rng() });
  }
  const sites: number[] = [];
  for (const { cell } of pools.sort((a, b) => a.variant - b.variant)) {
    if (sites.some((c) => distance(c, cell) < 5.1)) continue;
    const n = sites.length;
    sites.push(cell);
    const f = at(cell, vol ? 2 : n % 3);
    if (n % (vol ? 2 : 4) === 0) spill(f);
    else pipe(f);
    if (sites.length >= (vol ? 17 : 12)) break;
  }
}
