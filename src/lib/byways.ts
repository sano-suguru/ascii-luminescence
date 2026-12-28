import { nth } from './array.ts';
import { keyedRand, shuffle } from './random.ts';
import {
  CELL_COUNT,
  MAP_WIDTH as W,
  MAP_HEIGHT as H,
  TILE_WALL,
  TILE_FLOOR,
  TILE_CHASM,
  TILE_PILLAR,
  LQ_DEEP,
  LQ_LAVA,
  SF_OBSIDIAN,
  SF_LUMEN,
  SF_RUBBLE,
  blocksWalk,
} from './world.ts';

type Ground = {
  tile: Uint8Array;
  liquid: Uint8Array;
  bridge: Uint8Array;
  bridgeDir: Uint8Array;
  vaultCell: Uint8Array;
  surface: Uint8Array;
  roomOf: Int16Array;
  ceil: Float32Array;
  dfield: Int16Array;
};

export interface Byway {
  /** 両端のマスは、もとからある乾いた床。間に架けた道だけが cells。 */
  a: number;
  b: number;
  cells: number[];
  kind: 'tunnel' | 'arcade' | 'chain' | 'ford' | 'basalt' | 'archive';
}

// 書庫の奥が一つの長い行き止まりになる時、別の部屋から終盤へ本棚の間を抜けられるようにする。
// 入口と階段の間を極端に縮めない。旧道、遺構、寄り道、両脇の壁はすべて残す。
export function openArchive(
  g: Ground & { vein: Uint8Array },
  width: number,
  height: number,
  crossed: ReadonlySet<number>,
  from: Int16Array,
  away: Int16Array,
  stairs: number,
): Byway | undefined {
  const { tile, bridge, liquid, vaultCell, roomOf } = g;
  const shortest = Math.max(32, Math.ceil(nth(from, stairs) * 0.6));
  const end = (i: number) =>
    tile[i] === TILE_FLOOR && !bridge[i] && !liquid[i] && !vaultCell[i] && !crossed.has(i) && nth(from, i) >= 12 && nth(away, i) >= 2;
  const wall = (i: number) => tile[i] === TILE_WALL && !vaultCell[i];
  let result: Byway | undefined;
  let best = -Infinity;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const a = y * W + x;
      if (!end(a)) continue;
      for (const step of [1, W]) {
        const side = step === 1 ? W : 1;
        const max = Math.min(15, step === 1 ? width - 2 - x : height - 2 - y);
        let n = 1;
        for (; n < max; n++) {
          const i = a + n * step;
          if (!wall(i) || !wall(i - side) || !wall(i + side)) break;
        }
        const b = a + n * step;
        if (n < 2 || !end(b)) continue;
        const first = nth(away, a) > nth(away, b) ? a : b,
          last = first === a ? b : a;
        const left = nth(away, last),
          gain = nth(away, first) - n - left;
        if (gain < 12 || left > 18 || nth(from, first) + n + left < shortest) continue;
        // 道中で見つけやすい、部屋から部屋へ抜ける短い回廊を優先する。
        const score = Math.min(32, gain) - n * 0.8 - left * 0.9 + (nth(roomOf, first) >= 0 ? 6 : 0) + (nth(roomOf, last) >= 0 ? 3 : 0);
        if (score <= best) continue;
        best = score;
        result = { a, b, cells: Array.from({ length: n - 1 }, (_, k) => a + step * (k + 1)), kind: 'archive' };
      }
    }
  }
  if (result)
    for (const i of result.cells) {
      tile[i] = TILE_FLOOR;
      liquid[i] = 0;
      g.surface[i] = SF_RUBBLE;
      g.roomOf[i] = -1;
      g.dfield[i] = 1;
      g.ceil[i] = 4.2;
      g.vein[i] = 0;
    }
  return result;
}

const offsets = [1, -1, W, -W];
const apart = (a: number, b: number) => Math.abs((a % W) - (b % W)) + Math.abs(Math.floor(a / W) - Math.floor(b / W));

// 大広間の旗の下に、飛び道具を切れる柱の列を作る。両側の回廊と中央の通りは開けておく。
export function colonnade(tile: Uint8Array, hall: { x: number; w: number; cy: number }, seed: number): void {
  const rng = keyedRand('colonnade', seed);
  const pattern = Math.floor(rng() * 3);
  for (let x = hall.x + 5, k = 0; x < hall.x + hall.w - 2; x += 6, k++) {
    for (const s of [-1, 1]) {
      const d = pattern === 0 ? 4 : pattern === 1 ? (k % 2 ? 6 : 3) : Math.min(7, 3 + Math.abs(k - 3));
      const i = (hall.cy + s * d) * W + x;
      if (tile[i] === TILE_FLOOR && offsets.every((j) => tile[i + j] === TILE_FLOOR)) tile[i] = TILE_PILLAR;
    }
  }
}

/**
 * 地図上で向かい合うのに歩くと遠い岸と岸を探す。すでに一本ある経路は保ち、行きと帰りで別の道を選べるようにする。
 * 敵や褒美の置き場所、明かりの届く範囲を決める前に掘る。
 */
export function cutByways(g: Ground, start: number, stratum: string, seed: number, limit: number): Byway[] {
  const { tile, liquid, bridge, vaultCell } = g;
  const rand = keyedRand('crossing', seed);
  const dry = (c: number) => tile[c] === TILE_FLOOR && !bridge[c] && !liquid[c] && !vaultCell[c];
  const pierce = (c: number): Byway['kind'] | null => {
    if (bridge[c] || vaultCell[c]) return null;
    if (tile[c] === TILE_CHASM) return 'chain';
    if (tile[c] === TILE_FLOOR) return liquid[c] === LQ_DEEP ? 'ford' : liquid[c] === LQ_LAVA ? 'basalt' : null;
    if (tile[c] !== TILE_WALL || stratum === 'abyss') return null;
    return stratum === 'ruins' || stratum === 'fortress' ? 'arcade' : 'tunnel';
  };
  const candidates: Byway[] = [];
  for (let a = W * 2; a < (H - 2) * W; a++) {
    if (!dry(a) || a % W < 2 || a % W > W - 3 || apart(start, a) < 6) continue;
    for (const step of [1, W]) {
      const kind = pierce(a + step);
      if (!kind) continue;
      const wall = kind === 'arcade' || kind === 'tunnel';
      const max = wall ? 4 : 7;
      const across = step === 1 ? W : 1;
      const cells: number[] = [];
      let b = a + step;
      while (cells.length < max && pierce(b) === kind) {
        if (b % W < 2 || b % W > W - 3 || b >= (H - 2) * W || vaultCell[b + across] || vaultCell[b - across]) break;
        // 通路の途中で別の部屋の壁を破らない。並んだ橋を二重に架けない。
        if (wall ? tile[b + across] !== TILE_WALL || tile[b - across] !== TILE_WALL : bridge[b + across] || bridge[b - across]) break;
        cells.push(b);
        b += step;
      }
      if (cells.length && dry(b) && apart(start, b) >= 6 && (kind !== 'chain' || cells.length >= 2)) candidates.push({ a, b, cells, kind });
    }
  }
  const queue = new Int16Array(CELL_COUNT),
    dist = new Int16Array(CELL_COUNT);
  const distance = (a: number, b: number): number => {
    dist.fill(-1);
    queue[0] = a;
    dist[a] = 0;
    for (let i = 0, n = 1; i < n; i++) {
      const c = nth(queue, i),
        d = nth(dist, c) + 1;
      for (const step of offsets) {
        const j = c + step;
        if (j === b) return d;
        if (tile[j] !== TILE_FLOOR || blocksWalk(nth(liquid, j)) || dist[j] !== -1) continue;
        dist[j] = d;
        queue[n++] = j;
      }
    }
    return -1;
  };
  const paths: Byway[] = [];
  const deck = shuffle(candidates, rand);
  // 壁の候補が多くても本物の谷・水路・溶岩があれば優先して調べる。
  deck.sort((a, b) => Number(a.kind === 'tunnel' || a.kind === 'arcade') - Number(b.kind === 'tunnel' || b.kind === 'arcade'));
  const sample = deck.slice(0, 40);
  const n = limit === 1 ? 1 : rand() < 0.32 ? 1 : 2;
  for (let k = 0; k < n; k++) {
    let best: Byway | null = null,
      high = -Infinity;
    for (const p of sample) {
      if (paths.some((q) => [q.a, q.b].some((c) => apart(p.a, c) < 9 || apart(p.b, c) < 9))) continue;
      const gain = distance(p.a, p.b) - p.cells.length - 1;
      if (gain < 6) continue;
      const natural = p.kind === 'chain' || p.kind === 'ford' || p.kind === 'basalt';
      const score = Math.min(gain, 26) + rand() * 6 + (natural ? 12 : 0) + Math.min(p.cells.length, 4);
      if (score > high) {
        high = score;
        best = p;
      }
    }
    if (!best) break;
    const { a, b, kind, cells } = best;
    for (const i of cells) {
      const span = kind === 'chain' || kind === 'ford';
      tile[i] = TILE_FLOOR;
      liquid[i] = 0;
      g.surface[i] = kind === 'basalt' ? SF_OBSIDIAN : kind === 'tunnel' ? (stratum === 'cavern' ? SF_LUMEN : SF_RUBBLE) : 0;
      if (span) {
        bridge[i] = kind === 'chain' ? 1 : 2;
        g.bridgeDir[i] = b - a > W ? 1 : 0;
      }
      if (kind === 'arcade' || kind === 'tunnel') {
        g.roomOf[i] = -1;
        g.dfield[i] = 1;
        g.ceil[i] = kind === 'arcade' ? 5.4 : 3.4;
      }
    }
    paths.push(best);
  }
  return paths;
}

/** 溶岩沿いの長い直線で、黒い岩の裏に回って射線を切れる脇道を作る。対岸とつなげない。 */
export function bankCover(
  g: Ground,
  dist: Int32Array,
  stairs: number,
  crossings: ReadonlySet<number>,
  seed: number,
  reserveAt: ReadonlySet<number>,
): number[] {
  const { tile, liquid, vaultCell, bridge, surface, roomOf } = g;
  const bank = (i: number) => tile[i] === TILE_FLOOR && !liquid[i] && !bridge[i] && !vaultCell[i] && !crossings.has(i);
  const hot = (i: number) => tile[i] === TILE_FLOOR && liquid[i] === LQ_LAVA && !bridge[i] && !vaultCell[i];
  const route = new Set<number>();
  for (let c = stairs; nth(dist, c) > 0;) {
    route.add(c);
    const next = offsets.find((v) => dist[c + v] === nth(dist, c) - 1);
    if (next === undefined) break;
    c += next;
  }
  const pick = keyedRand('breakwater', seed);
  let center = -1,
    step = 0,
    side = 0,
    best = -1;
  for (let i = W * 4; i < W * (H - 4); i++) {
    if (i % W < 4 || i % W >= W - 4 || !bank(i) || nth(dist, i) < 9 || apart(i, stairs) < 7) continue;
    for (const along of offsets) {
      if (!hot(i + along)) continue;
      const dir = Math.abs(along) === 1 ? W : 1;
      let score = 0,
        valid = true;
      for (let j = -3; j <= 3; j++) {
        const at = i + j * dir;
        if (Math.abs(j) <= 2 && (reserveAt.has(at + along) || reserveAt.has(at + 2 * along))) {
          valid = false;
          break;
        }
        if (!bank(at) || !hot(at + along) || !hot(at + 2 * along) || !hot(at + 3 * along)) {
          valid = false;
          break;
        }
        if (route.has(at)) score += 2;
        if (!bank(at - along)) score++;
      }
      if (!valid) continue;
      score += pick();
      if (score <= best) continue;
      center = i;
      step = dir;
      side = along;
      best = score;
    }
  }
  if (center < 0) return [];
  const reserve: number[] = [];
  for (let j = -2; j <= 2; j++) {
    const from = center + j * step;
    reserve.push(from);
    for (const i of [from + side, from + 2 * side]) {
      const wall = i === from + side && Math.abs(j) < 2;
      liquid[i] = 0;
      tile[i] = wall ? TILE_WALL : TILE_FLOOR;
      surface[i] = wall ? 0 : SF_OBSIDIAN;
      roomOf[i] = -1;
      g.dfield[i] = wall ? 0 : 1;
      reserve.push(i);
    }
  }
  return reserve;
}
