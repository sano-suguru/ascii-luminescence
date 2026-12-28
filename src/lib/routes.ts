import { nth } from './array.ts';
import type { Level } from './generate.ts';
import { CELL_COUNT, MAP_WIDTH as W, TILE_FLOOR, blocksWalk } from './world.ts';

/** 今は通れても、噴火や崩落で足場を失う場所。 */
export function unsafeFloor(l: Level): Set<number> {
  const unsafe = new Set<number>();
  for (const e of l.erupts) for (const c of e.order) unsafe.add(c);
  for (const { mdata: m } of l.rooms) {
    if (m?.type === 'lavaflow') for (const c of m.order ?? []) unsafe.add(c);
    if (m?.type === 'collapse') for (const c of m.pit ?? []) unsafe.add(c);
  }
  return unsafe;
}
export const steps = [-1, 1, -W, W];
export function distances(l: Level, from: number, blocked: Set<number>): Int16Array {
  const dist = new Int16Array(CELL_COUNT).fill(-1),
    q = [from];
  if (from < 0) return dist;
  dist[from] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = nth(q, i);
    for (const step of steps) {
      const n = c + step;
      if (dist[n] !== -1 || l.tile[n] !== TILE_FLOOR || l.solid.has(n) || blocked.has(n) || (!l.bridge[n] && blocksWalk(nth(l.liquid, n))))
        continue;
      dist[n] = nth(dist, c) + 1;
      q.push(n);
    }
  }
  return dist;
}

/** 火口や支道の候補では、同じ地形から1マスだけ除いた時にどこが分かれるかを見る。深さ優先探索で関節点を一度だけ列挙する。
 * 一筆書きに近い迷宮でも呼び出しの深さに依存しないよう、親をたどって戻る。出発点は候補に含めない。 */
export function criticalFloor(start: number, walk: (i: number) => boolean): Uint8Array {
  const parent = new Int16Array(CELL_COUNT).fill(-1);
  const first = new Int16Array(CELL_COUNT);
  const low = new Int16Array(CELL_COUNT);
  const direction = new Uint8Array(CELL_COUNT);
  const cut = new Uint8Array(CELL_COUNT);
  let i = start,
    time = 1;
  first[start] = low[start] = time;
  cut[start] = 1;
  while (i !== -1) {
    const p = nth(parent, i);
    const n = nth(direction, i);
    if (n === steps.length) {
      if (p !== -1) {
        if (nth(low, i) >= nth(first, p)) cut[p] = 1;
        low[p] = Math.min(nth(low, p), nth(low, i));
      }
      i = p;
      continue;
    }
    direction[i] = n + 1;
    const j = i + nth(steps, n);
    if (j === p || j < 0 || j >= CELL_COUNT || !walk(j)) continue;
    if (first[j]) {
      low[i] = Math.min(nth(low, i), nth(first, j));
      continue;
    }
    parent[j] = i;
    first[j] = low[j] = ++time;
    i = j;
  }
  return cut;
}
