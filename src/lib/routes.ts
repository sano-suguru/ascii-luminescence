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
