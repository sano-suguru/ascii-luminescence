import { nth } from './array.ts';
import type { Inscribe } from './architecture.ts';
import type { Byway } from './byways.ts';
import type { Level } from './generate.ts';
import { amber, bone, dark, ember, ice, landscapeFrame, stone, type Frame } from './landscape.ts';
import { firstScene, type Journey } from './landmarks.ts';
import { LQ_LAVA, MAP_WIDTH as W, TILE_FLOOR } from './world.ts';

const { PI, sin, cos } = Math;
interface Span {
  cell: number;
  top: number;
  yaw: number;
}

// どちらの岸からでも道の向きを読める。中程を空けて、両端から最初に見つかった高い天井を使う。
// 玄武岩の道の両脇に乾いた足場が広がる所や、溶岩を渡る別の道には橋脚を置かない。
export function foundrySpans(l: Level, way: Byway): Span[] {
  if (way.kind !== 'basalt') return [];
  const { a, b, cells } = way,
    step = b - a > W ? 1 : W,
    yaw = step === 1 ? PI : -PI / 2;
  const over = (c: number) => l.tile[c] === TILE_FLOOR && l.liquid[c] === LQ_LAVA && !l.bridge[c];
  const candidates: Span[] = [];
  for (const cell of cells) {
    if (!over(cell - step) || !over(cell + step)) continue;
    const top = Math.min(5.1, nth(l.ceil, cell) - 0.3, nth(l.ceil, cell - step) - 0.3, nth(l.ceil, cell + step) - 0.3);
    if (top > 3.45) candidates.push({ cell, top, yaw });
  }
  const head = candidates.at(0),
    last = candidates.at(-1);
  if (!head || !last) return [];
  return Math.abs(head.cell - last.cell) >= 3 * (step === 1 ? W : 1) ? [head, last] : [head];
}
// 灼けた基部と冷えた鉄の縁。足場の青い文様は全ての渡しに共通。
function foundryPiers({ mark, top }: Frame, height: number): void {
  for (const s of [-1, 1]) {
    const steps = Math.ceil(height / 0.22);
    for (let k = 0; k <= steps; k++) {
      const y = 0.18 + ((height - 0.18) * k) / steps,
        w = y < 0.62 || k === steps ? 0.26 : 0.16;
      for (const j of [-1, 0, 1]) {
        const crest = k === steps || k === steps - 1;
        mark(
          s * (1.61 + j * w),
          y,
          0,
          crest ? '=' : j ? (k % 5 ? 'I' : '#') : '|',
          0.27,
          crest ? bone : y < 0.62 ? ember : j === -1 ? ice : j === 0 ? dark : stone,
          crest ? 0.83 : y < 0.62 ? 0.97 : j === -1 ? 0.66 : 0.37,
        );
      }
      mark(s * 1.62, y, s * 0.15, k % 4 ? 'I' : '+', 0.28, stone, 0.54, PI / 2);
    }
    if (height + 0.44 <= top) mark(s * 1.61, height + 0.25, 0, '^', 0.37, ice, 0.87);
  }
}

// 錨を巻き上げる左右の鎖。片方は遠い岸へ、片方は手前へたるむ。
function mooring(f: Frame) {
  const { top, mark } = f,
    h = top - 0.2;
  foundryPiers(f, h);
  for (const s of [-1, 1])
    for (let k = 0; k <= 20; k++) {
      const t = k / 10 - 1,
        slack = 1 - t * t,
        y = h - (h - 2.84) * slack;
      mark(t * 1.63, y - 0.12 + s * 0.13, slack * s * 0.44, k % 2 ? '=' : 'o', 0.22, k % 2 ? stone : bone, k % 2 ? 0.78 : 0.98);
    }
  // 張り出した腕に小さな錨を下げる。行きと帰りで左右が逆になる。
  const x = 2.38;
  for (let k = 0; k <= 5; k++) {
    mark(1.61 + k * 0.155, h - 0.14, 0, '=', 0.27, bone, 0.92);
    mark(1.61 + k * 0.155, h - 0.79 + k * 0.12, 0, '#', 0.24, stone, 0.69);
  }
  const links = Math.ceil((h - 2.12) / 0.18);
  for (let k = 0; k <= links; k++) mark(x, h - 0.26 - ((h - 2.12) * k) / links, 0, k % 2 ? '=' : 'o', 0.22, k % 2 ? stone : bone, 0.83);
  mark(x, 1.73, 0, 'O', 0.38, ice, 0.98);
  for (let k = 0; k <= 5; k++) {
    const t = k / 5;
    mark(x, 1.53 - t * 0.91, 0, 'I', 0.25, ice, 0.88);
    for (const s of [-1, 1]) mark(x + s * t * 0.46, 0.6 + t * t * 0.38, 0, k === 5 ? '^' : '#', 0.23, k === 5 ? ice : amber, 0.94);
    mark(x + (t - 0.5) * 0.64, 1.42, 0, '=', 0.23, bone, 0.99);
  }
}

// 越流する樋を両側へ向け、流れを実際の溶岩の真上だけに置く。
function sluice(f: Frame) {
  const { top, mark } = f;
  foundryPiers(f, top - 0.78);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 11; k++) {
      const t = k / 10,
        x = s * (0.48 + 1.7 * t),
        y = top - 0.17 - 0.58 * t;
      mark(x, y, 0, '~', 0.27, amber, 1.08);
      mark(x, y - 0.22, 0, '=', 0.25, stone, 0.68);
      if (k % 3 === 0) mark(x, y - 0.39, 0, 'I', 0.2, ice, 0.9);
    }
    const h = top - 0.87;
    for (let k = 0; k <= 20; k++) {
      const t = k / 20,
        x = 2.18 + 0.54 * t,
        y = h - (h - 0.21) * t * t;
      for (const side of [-1, 1])
        mark(
          s * x,
          y,
          0.12 * side,
          k < 4 || k === 20 ? '~' : k % 5 ? '|' : ':',
          0.23 + t * 0.12,
          side === 1 ? ember : amber,
          0.86 + t * 0.34,
          0.27 * side,
        );
    }
  }
}

// 鋳型の口をなぞる大きな歯車。下には文字のない空間を切り残す。
function casting(f: Frame) {
  const { top, mark } = f;
  const base = 2.45;
  foundryPiers(f, base);
  for (let k = 0; k <= 32; k++) {
    const a = (k * PI) / 32,
      x = 1.61 * cos(a),
      y = base + (top - base - 0.39) * sin(a);
    mark(x, y, 0, '=', 0.24, bone, 0.97);
    mark(x * 1.14, y + 0.21, 0, k % 2 ? '#' : 'I', 0.28, stone, 0.65);
    if (k % 3 === 1) mark(x * 1.29, y + 0.39, 0, '#', 0.36, ice, 0.81);
  }
}

export function foundryGates(l: Level, seed: number, put: Inscribe, journey: Journey): void {
  const kind = firstScene('magma', journey.runSeed, journey.depth)?.kind;
  for (const path of l.byways ?? [])
    for (const { cell, top, yaw } of foundrySpans(l, path)) {
      const f = landscapeFrame(l, { cell, yaw, height: top, span: 3, variant: 0 }, seed, put, []);
      if (kind === 'anchor') mooring(f);
      else if (kind === 'flume') sluice(f);
      else casting(f);
    }
}
