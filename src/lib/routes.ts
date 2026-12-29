import { nth } from './array.ts';
import type { MonsterType } from './creatures.ts';
import type { Level } from './generate.ts';
import { CELL_COUNT, LQ_WATER, LQ_DEEP, LQ_BOG, LQ_LAVA, MAP_WIDTH as W, TILE_FLOOR, blocksWalk } from './world.ts';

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
export interface WalkingFloor {
  tile: Uint8Array;
  liquid: Uint8Array;
  bridge: Uint8Array;
  solid: ReadonlyMap<number, unknown>;
}

/** その種類が住める地面か。生成と移動で使う。火や鉄格子、守りの印は別に調べる。 */
export function habitatFloor(l: WalkingFloor, ty: Pick<MonsterType, 'habitat' | 'aquatic' | 'form'>, i: number): boolean {
  if (l.tile[i] !== TILE_FLOOR) return false;
  const water = nth(l.liquid, i);
  if (ty.habitat === 'bog') return water === LQ_BOG;
  if (ty.habitat === 'deep') return water === LQ_DEEP;
  // 女王だけは岸が沼で分かれた蛇の穴でも、持ち場を離れて見回れる。
  if (ty.habitat === 'amph') return !l.solid.has(i) && water !== LQ_LAVA && (water !== LQ_BOG || ty.form === 'nagaqueen');
  if (ty.habitat === 'lava') return !l.solid.has(i) && water !== LQ_DEEP && water !== LQ_WATER;
  if (ty.aquatic) return water === LQ_WATER || water === LQ_DEEP;
  if (ty.form === 'eel') return water === LQ_DEEP;
  return !blocksWalk(water) && !l.solid.has(i);
}

export function distances(l: WalkingFloor, from: number, blocked: ReadonlySet<number>, stops?: ReadonlySet<number>): Int16Array {
  const dist = new Int16Array(CELL_COUNT).fill(-1),
    q = [from];
  if (from < 0) return dist;
  dist[from] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = nth(q, i);
    if (c !== from && stops?.has(c)) continue;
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

/** 踏んで使う物と罠を重ねない。道を断つ落とし戸は網にする。罠の抽選や品の番号は変えず、すべて置いた後に調べる。 */
export function clearTrapRoutes(l: Level): void {
  if (!l.traps.length) return;
  const exits = new Set([l.stairs, l.upstairs, l.bstairs?.cell ?? -1, l.portal?.cell ?? -1].filter((i) => i >= 0)),
    goals = new Set([...exits, ...l.items.map((it) => it.i)]);
  if (l.gate) goals.add(l.gate.lever);
  l.traps = l.traps.filter((t) => !goals.has(t.i));
  if (!l.traps.some((t) => t.type === 'trapdoor')) return;
  const blocked = unsafeFloor(l);
  if (l.gate) blocked.add(l.gate.cell);
  const before = distances(l, l.start, blocked, exits),
    reachable = [...goals].filter((i) => nth(before, i) >= 0);
  for (const t of l.traps) {
    if (t.type !== 'trapdoor' || nth(before, t.i) < 0) continue;
    // 一つずつなら回り込めても、二つ目が最後の道を塞ぐことがある。
    blocked.add(t.i);
    const after = distances(l, l.start, blocked, exits);
    if (reachable.some((i) => nth(after, i) < 0)) {
      t.type = 'net';
      blocked.delete(t.i);
    }
  }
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

// 封じられた階段のそばに、取り残した支道の口を開く。十字路にも一本道の中心となるものがある。
// 口を踏まずに元の道をたどれる所のうち、4方向の空きを優先し、灯籠・罠・寄り道の床は避ける。
export function lostEntrance(l: Level): number {
  const exclude = unsafeFloor(l);
  if (l.portal) exclude.add(l.portal.cell);
  const from = distances(l, l.start, exclude),
    to = distances(l, l.stairs, exclude),
    cut = criticalFloor(l.start, (i) => nth(from, i) >= 0),
    used = new Set([
      l.start,
      l.stairs,
      ...l.teles.flatMap((t) => [t.a, t.b]),
      ...l.traps.map((t) => t.i),
      ...l.items.map((t) => t.i),
      ...l.doors.flatMap((d) => [d.i, d.j]),
      ...l.spawns.map((s) => s.cz * W + s.cx),
    ]);
  const x = l.stairs % W,
    z = Math.floor(l.stairs / W);
  let best = -1,
    min = Infinity;
  for (let i = 0; i < CELL_COUNT; i++) {
    const d = nth(to, i);
    if (nth(from, i) < 0 || cut[i] || used.has(i) || l.fixCell.has(i) || l.liquid[i] || l.bridge[i] || l.thin[i]) continue;
    const width = steps.filter((o) => nth(from, i + o) >= 0).length;
    const score =
      (d < 0 ? CELL_COUNT : d) +
      (Math.hypot((i % W) - x, Math.floor(i / W) - z) < 2.5 ? 100 : 0) +
      (l.refuge?.cells.includes(i) ? 60 : 0) +
      (nth(from, i) < 6 ? 60 : 0) +
      3 * (4 - width) +
      (l.decoCell.has(i) ? 5 : 0);
    if (score < min) {
      best = i;
      min = score;
    }
  }
  return best;
}
