import { districtVariant } from './arcades.ts';
import { nth } from './array.ts';
import type { BranchPlace, Level } from './generate.ts';
import { keyedRand } from './random.ts';
import {
  CELL,
  CELL_COUNT,
  MAP_WIDTH as W,
  MAP_HEIGHT,
  TILE_FLOOR,
  TILE_WALL,
  TILE_PILLAR,
  TILE_CRYSTAL,
  blocksWalk,
  cellCenter,
} from './world.ts';

export type Journey = { runSeed: number; depth: number; branch?: Pick<BranchPlace, 'key' | 'lvl'> | null };

export interface Landmark {
  cell: number;
  yaw: number;
  height: number;
  span: number;
  variant: number;
  kind?: string;
}

const scenes = {
  maze: ['brazier', 'keel', 'lamps'],
  cavern: ['canopy', 'vines', 'lotus'],
  ruins: ['wheel', 'orbit', 'sundial'],
  magma: ['anchor', 'flume', 'bell'],
} as const;

// 上の階で見た形は次の階では使わない。倒した主や生き物の状態は手掛かりにしない。
const thresholds: Readonly<Record<string, readonly [string, string]>> = {
  crypt: ['pipes', 'scales-of-ash'],
  lair: ['ribs', 'antlers'],
  nest: ['spokes', 'cocoons'],
  snake: ['coils', 'fangs'],
  sunken: ['chimes', 'manta'],
};
export function branchScene(region: string, runSeed: number, floor: number) {
  const choices = thresholds[region];
  if (!choices) return;
  const flip = keyedRand('threshold ' + region, runSeed)() < 0.5;
  return nth(choices, (floor + Number(flip)) % 2);
}

// 同じ地域の三階で、最初に出会う大きな輪郭が重ならないようにする。順序は探索ごとに六通り。
export function firstScene(region: string, runSeed: number, depth: number) {
  if (region !== 'maze' && region !== 'cavern' && region !== 'ruins' && region !== 'magma') return;
  const variant = districtVariant(region, runSeed, depth);
  return { kind: nth(scenes[region], variant), variant };
}

function clear(l: Level, from: number, to: number, doors?: ReadonlySet<number>): boolean {
  const [ax, az] = cellCenter(from),
    [bx, bz] = cellCenter(to);
  const steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(bz - az)));
  let prev = from;
  for (let k = 1; k <= steps; k++) {
    const i = Math.floor((ax + ((bx - ax) * k) / steps) / CELL) + W * Math.floor((az + ((bz - az) * k) / steps) / CELL);
    if (doors?.has(prev * CELL_COUNT + i)) return false;
    prev = i;
    const t = l.tile[i];
    if (t === TILE_WALL || t === TILE_PILLAR || t === TILE_CRYSTAL) return false;
  }
  return true;
}

const distance = (i: number, j: number) => Math.hypot((i % W) - (j % W), Math.floor(i / W) - Math.floor(j / W));

// 飾りを置く前に、左右にどれだけ抜けているかを実際の壁と天井から測る。
function space(l: Level, i: number, step: number): number {
  let n = 0;
  for (const side of [-1, 1]) {
    let d = 0;
    for (let k = 1; k <= 5; k++) {
      const t = i + k * side * step;
      if (!l.tile[t] || l.tile[t] === TILE_PILLAR || l.tile[t] === TILE_CRYSTAL || nth(l.ceil, t) < 3.1) break;
      d++;
    }
    n = side === -1 ? d : Math.min(n, d);
  }
  return (n + 0.5) * CELL;
}

/**
 * 入ってすぐに見える空間、離れた大きな部屋、階段への道。実際に歩ける床を中心に選び、
 * 高い・広い・前の場所から離れた所を優先する。照明と生き物を手掛かりにしない。
 */
export function landmarks(l: Level, seed: number, journey?: Journey): Landmark[] {
  const { k, special, branch, realm } = l.stratum;
  const signature = branch && journey?.branch ? branchScene(journey.branch.key, journey.runSeed, journey.branch.lvl) : undefined;
  const scene = journey && !branch && !realm && !special ? firstScene(k, journey.runSeed, journey.depth) : undefined;
  const rnd = keyedRand('landmark', seed),
    variant = Math.floor(rnd() * 3),
    [sx, sz] = cellCenter(l.start),
    view = journey ? (l.entryYaw ?? l.startYaw) : l.startYaw,
    fx = -Math.sin(view),
    fz = -Math.cos(view),
    sites: Landmark[] = [];
  const height = (i: number) => l.rooms[nth(l.roomOf, i)]?.flatCeiling ?? nth(l.ceil, i);
  const wideX = new Uint8Array(CELL_COUNT),
    wideZ = new Uint8Array(CELL_COUNT);
  const candidates: number[] = [];
  for (let c = 0; c < CELL_COUNT; c++) {
    if (
      (l.formation && distance(l.formation.center, c) < 6) ||
      l.tile[c] !== TILE_FLOOR ||
      blocksWalk(nth(l.liquid, c)) ||
      l.solid.has(c) ||
      l.bridge[c] ||
      nth(l.roomOf, c) < 0 ||
      l.rooms[nth(l.roomOf, c)]?.court ||
      nth(l.ceil, c) < 3.1
    )
      continue;
    wideX[c] = space(l, c, 1);
    wideZ[c] = space(l, c, W);
    if (Math.max(nth(wideX, c), nth(wideZ, c)) >= 3) candidates.push(c);
  }
  const closed = new Set(l.doors.flatMap(({ i, j }) => [i * CELL_COUNT + j, j * CELL_COUNT + i]));
  const bright = l.fixtures.filter((f) => f.type === 'crystal' || f.type === 'fall');
  const choose = (score: (cell: number) => number, front = false) => {
    let top = 0,
      at = -1;
    for (const c of candidates) {
      const g = score(c);
      if (g <= 0) continue;
      const v = g + rnd() * 0.65;
      if (v > top) {
        top = v;
        at = c;
      }
    }
    if (at < 0) return;
    const yaw = front ? view : nth(wideX, at) > nth(wideZ, at) ? 0 : Math.PI / 2;
    sites.push({
      cell: at,
      yaw,
      height: nth(l.ceil, at),
      span: nth(Math.abs(Math.cos(yaw)) > 0.7 ? wideX : wideZ, at),
      // 場所の抽選は意匠の決定と分ける。灯籠はこの座標を手がかりにする。
      variant: ((scene?.variant ?? variant) + sites.length) % 3,
      ...(sites.length === 0 && scene),
      ...(sites.length === 0 && signature ? { kind: signature } : {}),
    });
  };
  choose((c) => {
    const [x, z] = cellCenter(c),
      dx = x - sx,
      dz = z - sz,
      ahead = dx * fx + dz * fz,
      across = Math.abs(dx * fz - dz * fx);
    if (ahead < 2.6 || ahead > 24 || across > ahead * 0.7 || !clear(l, l.start, c, closed)) return 0;
    const radius = nth(Math.abs(fz) > 0.7 ? wideX : wideZ, c);
    if (radius < 2.5) return 0;
    // 手前の水晶や滝の延長は、門や天蓋の輪郭を隠す。視線の角度が少し離れる場所を選ぶ。
    let penalty = 0;
    for (const f of bright) {
      const a = f.x - sx,
        b = f.z - sz;
      if (a * dx + b * dz <= 0 || Math.hypot(a, b) > ahead + 2) continue;
      const angle = Math.abs(dx * b - dz * a) / (ahead * Math.max(1, Math.hypot(a, b)));
      penalty = Math.max(penalty, Math.max(0, 0.35 - angle) * 12);
    }
    return 13 - Math.abs(ahead - 14) * 0.65 - across * 0.46 + Math.min(9, height(c)) * 0.75 + Math.min(6, radius) * 0.55 - penalty;
  }, true);
  const scale = (c: number) =>
    Math.min(10, height(c)) + Math.max(nth(wideX, c), nth(wideZ, c)) * 0.8 + Math.min(nth(wideX, c), nth(wideZ, c)) * 0.35;
  for (const anchor of [l.stairs, -1, -1]) {
    choose((c) => {
      const near = sites.reduce((d, s) => Math.min(d, distance(s.cell, c)), 45);
      if (near < 10 || distance(c, l.start) < 3) return 0;
      if (anchor >= 0) {
        const d = distance(c, anchor);
        if (d > 6 || !clear(l, c, anchor)) return 0;
        return scale(c) + 7 - d;
      }
      return scale(c) + Math.min(22, near) * 0.5;
    });
  }
  return sites;
}

/** 王の影の周囲に空きのある最も高い天井。王冠と召喚の両方で使う。 */
export function throneCell(l: Level): number {
  if (l.dais) return l.dais.center;
  let c0 = l.stairs,
    bc = l.ceil[c0] || 0;
  const open = (i: number): boolean => i >= 0 && i < CELL_COUNT && l.tile[i] === TILE_FLOOR && !l.liquid[i] && !l.solid.has(i);
  for (const rad of [3, 2, 1]) {
    for (let i = 0; i < CELL_COUNT; i++) {
      if (!open(i) || nth(l.ceil, i) <= bc) continue;
      const x = i % W,
        z = (i / W) | 0;
      let ok = x > rad && z > rad && x < W - rad - 1 && z < MAP_HEIGHT - rad - 1;
      for (let dz = -rad; dz <= rad && ok; dz++)
        for (let dx = -rad; dx <= rad; dx++)
          if (!open(i + dz * W + dx)) {
            ok = false;
            break;
          }
      if (ok) {
        bc = nth(l.ceil, i);
        c0 = i;
      }
    }
    if (bc >= 10) break;
  }
  return c0;
}
