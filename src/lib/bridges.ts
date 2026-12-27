import { nth } from './array.ts';
import type { Level } from './generate.ts';
import { landscapeFrame, dark, stone, ice, violet, bone, amber, type Frame } from './landscape.ts';
import type { Inscribe } from './architecture.ts';
import type { Shaft } from './shafts.ts';
import { CELL, CELL_COUNT, MAP_WIDTH as W, TILE_CHASM, TILE_FLOOR, blocksWalk } from './world.ts';
import { keyedRand } from './random.ts';
import { entryYaw } from './landmarks.ts';

interface Span {
  first: number;
  length: number;
  along: number;
}

// 一本の橋としてたわませる。曲がり角や分岐は橋脚にして、横へ歩ける所に鎖を下ろさない。
export function spans(l: Level): Span[] {
  const out: Span[] = [];
  for (let c = 0; c < CELL_COUNT; c++) {
    if (l.bridge[c] !== 1) continue;
    const along = l.bridgeDir[c] === 0 ? 1 : W;
    const same = (i: number) => l.bridge[i] === 1 && l.bridgeDir[i] === l.bridgeDir[c];
    if (same(c - along)) continue;
    let length = 1;
    while (same(c + length * along)) length++;
    if (length >= 2) out.push({ first: c, length, along });
  }
  return out;
}

const spanDistance = (a: number, b: number) => Math.hypot((a % W) - (b % W), Math.floor(a / W) - Math.floor(b / W));
const piers = ({ first, along, length }: Span) => [first, first + (length - 1) * along];

/** 並んだ橋の全部にアーチを立てると、谷の反対側も飛んでくる矢も見えない。入口の正面と、離れた長い橋を目印にする。 */
export function suspensionSpans(l: Level, bridges: readonly Span[], seat: number | null): Span[] {
  if (bridges.length <= 1 && seat === null) return [...bridges];
  const yaw = entryYaw(l),
    sx = l.start % W,
    sz = Math.floor(l.start / W);
  const score = (b: Span) => {
    let n = Math.min(b.length, 14);
    for (const c of piers(b)) {
      const x = (c % W) - sx,
        z = Math.floor(c / W) - sz,
        d = spanDistance(c, l.start);
      if (d < 13 && d > 0 && -x * Math.sin(yaw) - z * Math.cos(yaw) > d * 0.9) n += 14 - d * 0.55;
    }
    return n;
  };
  const anchors: number[] = [],
    keep: Span[] = [];
  for (const b of [...bridges].sort((a, b) => score(b) - score(a))) {
    if (b.length < 4 || piers(b).some((i) => anchors.some((j) => spanDistance(i, j) < 7))) continue;
    if (seat !== null && Array.from({ length: b.length }, (_, k) => b.first + k * b.along).some((i) => spanDistance(i, seat) < 9)) continue;
    keep.push(b);
    anchors.push(...piers(b));
    if (keep.length === (seat === null ? 5 : 3)) break;
  }
  return keep;
}

function suspension(l: Level, bridge: Span, f: Frame): void {
  const { first, length, along } = bridge,
    { mark, haze } = f;
  const cross = along === 1 ? W : 1;
  // 直線の両端の岩に、同じ高さの支柱を打つ。
  const run = length * CELL,
    low = 1.15 + Math.min(0.4, run / 40);
  let high = Math.min(7, 2.4 + run * 0.27);
  for (let k = 0; k < length; k++) high = Math.min(high, nth(l.ceil, first + along * k) - 0.26);
  if (high < 2.35) return;
  const open = (i: number) => l.tile[i] === TILE_FLOOR && !blocksWalk(nth(l.liquid, i));
  const wire = (t: number) => low + (high - low) * (2 * t - 1) ** 2;
  for (const sign of [-1, 1]) {
    for (let k = 0; k < length; k++) {
      const c = first + along * k;
      const fork = open(c + sign * cross);
      if (l.bridge[c + sign * cross] === 1 && l.bridgeDir[c + sign * cross] === l.bridgeDir[c]) continue;
      for (let j = 0; j < 8; j++) {
        const t = (k + j / 8) / length,
          v = t * run - 1;
        const y = wire(t);
        if (fork && y < 2.45) continue;
        const ch = j === 0 ? 'O' : y - low > 0.48 ? (t < 0.5 ? '\\' : '/') : '=';
        mark(sign * 0.94, y, v, ch, j === 0 ? 0.39 : 0.32, j === 0 ? bone : ice, j === 0 ? 1.13 : 0.6, Math.PI * 0.36 * sign);
        if (j % 2 === 0) mark(sign * 0.98, y - 0.21, v, '#', 0.29, stone, 0.42, Math.PI * 0.5);
      }
      if (!fork) {
        const floor = 0.7,
          y = wire((k + 0.5) / length) - 0.15;
        for (let h = floor; h < y; h += 0.24) mark(sign * 0.93, h, k * CELL, '|', 0.26, stone, 0.67, 0.9 * sign);
      }
    }
    for (const end of [0, 1]) {
      const v = end * (run - 0.35) - 0.83,
        c = first + (length - 1) * end * along;
      const fork = open(c + sign * cross);
      if (l.bridge[c + sign * cross] === 1 && l.bridgeDir[c + sign * cross] === l.bridgeDir[c]) continue;
      for (let j = 0; j <= Math.ceil(high / 0.26); j++) {
        const y = high - j * 0.26;
        if (fork && y < 2.58) break;
        mark(sign * 0.95, y, v, j % 3 === 0 ? 'H' : 'I', 0.39, stone, 0.86);
        mark(sign * 0.81, y, v + 0.15, j % 3 === 0 ? '+' : '|', 0.26, j % 3 === 0 ? bone : ice, 0.87, sign * 0.66);
        mark(sign * 1.08, y, v - 0.08, '#', 0.45, dark, 0.65, 1.2);
      }
      mark(sign * 0.95, high + 0.1, v, 'ᛜ', 0.6, bone, 2.6);
      haze(sign * 0.95, high, v, 2.9, 3.6, amber, 0.106);
      if (high > 3.8)
        for (let j = 0; j < 7; j++) {
          mark(sign * (0.93 - j * 0.14), high - 0.47 - j * 0.12, v, sign === 1 ? '/' : '\\', 0.32, ice, 0.63);
          mark(sign * (0.95 - j * 0.14), high - 0.28, v, '=', 0.25, stone, 0.75);
        }
    }
  }
  haze(0, -0.6, run * 0.53 - 1, Math.min(run * 1.1, 18), 5, violet, 0.056);
  haze(0, 0.3, run - 1, 8, 6, ice, 0.038);
}

// 谷底の街。足場を紛らわせないよう、切り立った島から離れた所だけに窓を重ねる。
function belfry(f: Frame): void {
  const { mark, haze, rng, variant, top } = f;
  const eaves = Math.min(top - 2, 2.5 + 6.4 * rng()),
    r = 1.04 + 0.64 * rng();
  const faces = variant === 1 ? 4 : 6;
  const tint = variant === 0 ? ice : variant === 1 ? amber : violet;
  for (let k = 0; k < faces; k++) {
    const a = (2 * Math.PI * k) / faces,
      x = Math.sin(a),
      z = Math.cos(a),
      w = r * Math.tan(Math.PI / faces);
    for (let j = 0; j < 18; j++) {
      const y = eaves - j * 0.76;
      if (y < -8) break;
      mark(r * x + w * z, y, r * z - w * x, 'I', 0.78, stone, 0.36, -a);
      if (j % 4 === 0) {
        for (let b = -2; b <= 2; b++) {
          mark(r * x + (w * z * b) / 2, y, r * z - (w * x * b) / 2, '=', 0.5, stone, 0.47, -a);
        }
      } else if (rng() < 0.62) {
        for (const side of [-1, 1]) {
          const u = w * side * 0.46;
          const gleam = 0.28 + 0.99 * rng();
          mark(r * x + u * z, y, r * z - u * x, j % 2 === 1 ? 'H' : 'I', 0.45, j % 4 === 1 ? bone : tint, gleam, -a);
        }
      }
    }
    for (let j = 0; j < 9; j++) {
      const t = 1 - j / 9;
      mark((r * x + w * z) * t, eaves + j * 0.27, (r * z - w * x) * t, '#', 0.45, stone, 0.56, -a);
    }
  }
  mark(0, eaves + 2.5, 0, 'ᛏ', 0.72, tint, 2.0);
  haze(0, eaves - 0.6, 0, r * 5.2, 11, tint, 0.062);
}

export function chasms(l: Level, seed: number, put: Inscribe, shafts: Shaft[], seat: number | null): void {
  const bridges = spans(l);
  for (const b of suspensionSpans(l, bridges, seat)) {
    const f = landscapeFrame(
      l,
      { cell: b.first, span: CELL, height: nth(l.ceil, b.first), variant: 0, yaw: b.along === 1 ? -Math.PI / 2 : Math.PI },
      seed,
      put,
      shafts,
    );
    suspension(l, b, f);
  }
  if (l.stratum.k !== 'abyss') return;
  const rng = keyedRand('chapel', seed),
    spots: number[] = [];
  // 最寄りの島が、塔の左右の輪郭を横切らないだけの間を測る。
  const ends = bridges.flatMap(piers);
  const candidates = [];
  for (let c = 0; c < CELL_COUNT; c++) {
    if (l.tile[c] !== TILE_CHASM || nth(l.ceil, c) < 5) continue;
    if (seat !== null && spanDistance(c, seat) < 10) continue;
    let ok = true;
    for (let i = -2; i <= 2 && ok; i++)
      for (let j = -2; j <= 2; j++) {
        if (i * i + j * j <= 5 && l.tile[c + i * W + j] !== TILE_CHASM) ok = false;
      }
    if (!ok) continue;
    const d = Math.min(20, ...ends.map((a) => spanDistance(a, c)));
    candidates.push({ c, score: Math.abs(d - 6.9) + rng() * 2.8 });
  }
  candidates.sort((a, b) => a.score - b.score);
  for (const { c } of candidates) {
    if (spots.some((p) => spanDistance(p, c) < 6.4)) continue;
    spots.push(c);
    belfry(landscapeFrame(l, { cell: c, yaw: 0, span: 4, height: nth(l.ceil, c), variant: Math.floor(rng() * 3) }, seed, put, shafts));
    if (spots.length >= (seat === null ? 8 : 5)) break;
  }
}
