import type { Level } from './generate.ts';
import type { LevelExtra } from './state.ts';
import type { Rubbing } from './rubbings.ts';
import { amber, ice, violet } from './landscape.ts';
import { keyedRand } from './random.ts';
import { nth } from './array.ts';
import { distances, steps, unsafeFloor } from './routes.ts';
import { VAULTS } from './vaults.ts';
import { CELL_COUNT, MAP_WIDTH as W, TILE_FLOOR, TILE_WALL, cellCenter } from './world.ts';

export const trades = {
  book: { rune: '&', color: violet, name: '製本屋のしおり', hint: 'まだ採っていない拓本の方角を示す。' },
  bridge: { rune: '=', color: ice, name: '橋大工の定規', hint: '隠れた近道の入口の方角を示す。' },
  wick: { rune: '*', color: amber, name: '灯籠屋の火打ち石', hint: 'まだ借りていない灯籠の方角を示す。' },
};
export type Trade = keyof typeof trades;
export function isTrades(x: unknown): x is Trade[] {
  return (
    Array.isArray(x) && x.length <= 3 && new Set(x).size === x.length && x.every((k) => typeof k === 'string' && Object.hasOwn(trades, k))
  );
}
export interface Workshop {
  kind: Trade;
  cell: number;
  door: number;
  street: number;
}
const plans = new WeakMap<Level, { seed: number; list: Workshop[] }>();
const shop = VAULTS.findIndex((v) => v.k === 'shop') + 1;
const house = VAULTS.findIndex((v) => v.k === 'house') + 1;

export interface Portico {
  a: number;
  b: number;
  step: number;
}

// 店先に平行な横丁を作る。屋内の仕事台の前を通り、次の通りに抜けられる。
// 戸口は一つのままの家も残す。店が少ない町では空き家の軒下を借りる。
export function openShops(tile: Uint8Array, vault: Uint8Array, occupied: ReadonlySet<number>, seed: number): Portico[] {
  const roll = keyedRand('market arcade', seed);
  const options: { p: Portico; rank: number }[] = [];
  for (let door = 0; door < CELL_COUNT; door++) {
    const v = vault[door];
    if ((v !== shop && v !== house) || tile[door] !== TILE_FLOOR) continue;
    for (const outward of steps) {
      if (vault[door + outward] || tile[door + outward] !== TILE_FLOOR) continue;
      const step = Math.abs(outward) === 1 ? W : 1,
        mid = door - outward;
      if (tile[door - step] !== TILE_WALL || tile[door + step] !== TILE_WALL || tile[mid] !== TILE_FLOOR || vault[mid] !== v) continue;
      const side = (d: number) => {
        let i = mid;
        while (tile[i] === TILE_FLOOR && vault[i] === v) {
          if (occupied.has(i)) return -1;
          i += d;
        }
        if (tile[i] !== TILE_WALL || vault[i] !== v || tile[i + d] !== TILE_FLOOR || vault[i + d] || occupied.has(i + d) || occupied.has(i))
          return -1;
        return i;
      };
      const a = side(-step),
        b = side(step);
      if (a >= 0 && b >= 0) options.push({ p: { a, b, step }, rank: (v === shop ? 1 : 0) + roll() });
    }
  }
  options.sort((x, y) => y.rank - x.rank);
  const picked = options.slice(0, Math.min(6, Math.max(3, options.filter(({ rank }) => rank >= 1).length))).map(({ p }) => p);
  for (const { a, b } of picked) tile[a] = tile[b] = TILE_FLOOR;
  return picked;
}

// 工房と道しるべの位置は、以前と同じ表通りだけで決める。新しい敷居を店の正面と取り違えない。
export function beforePorticos(l: Level): Set<number> {
  const blocked = unsafeFloor(l);
  for (const { a, b } of l.porticos ?? []) {
    blocked.add(a);
    blocked.add(b);
  }
  return blocked;
}

// 店を優先し、三軒に足りない時には民家も工房にする。手前側の一軒から、別々の街路に散らす。
// 店の向きは町ごとに違うので、両脇に壁がある敷居から判定する。
export function workshops(l: Level & LevelExtra, seed: number): Workshop[] {
  if (l.stratum.k !== 'town') return [];
  const plan = plans.get(l);
  if (plan?.seed === seed) return plan.list;
  // 品物や罠の表がない旧形式の階では、置き場所を決めず、空の結果も記憶しない。
  if (!l.items || !l.traps) return [];
  const blocked = beforePorticos(l);
  blocked.add(l.stairs);
  const path = distances(l, l.start, blocked);
  const rng = keyedRand('town trades', seed);
  const occupied = new Set([
    l.start,
    l.stairs,
    l.lanterns?.sign,
    ...(l.lanterns?.stands ?? []).map((s) => s.i),
    ...(l.steles ?? []).map((s) => s.i),
    ...l.items.map((o) => o.i),
    ...l.traps.map((t) => t.i),
    ...l.teles.flatMap((t) => [t.a, t.b]),
  ]);
  const pick: { cell: number; door: number; street: number; cost: number; rank: number }[] = [];
  for (let door = 0; door < CELL_COUNT; door++) {
    const v = l.vaultCell[door];
    if ((v !== shop && v !== house) || l.tile[door] !== TILE_FLOOR || nth(path, door) < 0) continue;
    for (const step of steps) {
      const street = door + step,
        cell = door - step,
        side = Math.abs(step) === 1 ? W : 1;
      if (
        l.vaultCell[street] ||
        l.vaultCell[cell] !== v ||
        l.tile[door - side] !== TILE_WALL ||
        l.tile[door + side] !== TILE_WALL ||
        l.tile[street] !== TILE_FLOOR ||
        l.tile[cell] !== TILE_FLOOR ||
        nth(path, street) < 0 ||
        nth(path, cell) < 0 ||
        l.liquid[cell] ||
        [cell, door, street].some((i) => occupied.has(i) || l.fixCell.has(i))
      )
        continue;
      pick.push({ door, cell, street, cost: nth(path, door), rank: (v === shop ? 8 : 0) + rng() * 6 });
    }
  }
  const list: Workshop[] = [];
  const order: Trade[] = ['book', 'bridge', 'wick'];
  while (pick.length && order.length) {
    const n = Math.floor(rng() * order.length);
    const kind = nth(order, n);
    order.splice(n, 1);
    const score = (p: (typeof pick)[number]) => {
      if (!list.length) return p.rank - p.cost;
      const nearest = Math.min(
        ...list.map(({ door }) => Math.hypot((door % W) - (p.door % W), Math.floor(door / W) - Math.floor(p.door / W))),
      );
      return p.rank + Math.min(nearest, 24) - 0.18 * p.cost;
    };
    pick.sort((a, b) => score(b) - score(a));
    const { cell, door, street } = nth(pick, 0);
    list.push({ kind, cell, door, street });
    pick.shift();
  }
  plans.set(l, { seed, list });
  return list;
}

// 標識を増やし過ぎないよう、近くでまだ見ていないものを一つだけ。生き物・罠・戦利品は参照しない。
export function bearing(
  l: Level & LevelExtra,
  seed: number,
  known: readonly Trade[],
  rubbings: readonly Rubbing[],
  explored: ArrayLike<number>,
  x: number,
  z: number,
) {
  let nearest: { kind: Trade; cell: number } | undefined;
  let d = 26;
  const test = (kind: Trade, cell: number) => {
    const [a, b] = cellCenter(cell),
      dist = Math.hypot(a - x, b - z);
    if (dist >= d) return;
    d = dist;
    nearest = { kind, cell };
  };
  if (l.stratum.k === 'town') {
    // 方位は教わった工房の戸口を指し続ける。角を曲がる場所は路地の印から読む。
    for (const s of workshops(l, seed)) {
      if (known.includes(s.kind)) continue;
      if (l.lanterns?.guide === s.kind) return { kind: s.kind, cell: s.door };
      test(s.kind, s.door);
    }
    return nearest;
  }
  for (const kind of known) {
    if (kind === 'wick') {
      if (!l.lanterns?.chosen) for (const light of l.lanterns?.stands ?? []) if (!explored[light.i]) test(kind, light.i);
    } else if (kind === 'bridge') {
      for (const p of l.byways ?? [])
        if (!explored[p.a] && !explored[p.b]) {
          test(kind, p.a);
          test(kind, p.b);
        }
    } else {
      if (l.refuge && !rubbings.includes(l.refuge.kind)) test(kind, l.refuge.center);
      for (const r of l.rooms) if (r.court && !rubbings.includes(r.court.kind)) test(kind, r.cy * W + r.cx);
    }
  }
  return nearest;
}
