import { nth } from './array.ts';
import { keyedRand } from './random.ts';
import {
  MAP_WIDTH as W,
  TILE_FLOOR,
  TILE_CHASM,
  TILE_WALL,
  TILE_PILLAR,
  LQ_WATER,
  LQ_LAVA,
  LQ_DEEP,
  SF_LUMEN,
  SF_OBSIDIAN,
  SF_RUBBLE,
  SF_ICE,
} from './world.ts';

// 手前の両端から入れる。# 壁、I 柱、- 吹き抜け、= 橋、~ 浅瀬、^ 溶岩、@ 灯の座。
export const plans = {
  press: ['..#.#..', '.I...I.', '...@...', '.#...#.'],
  well: ['.-----.', '..I.I..', '..-@-..', 'I.....I'],
  pier: ['.~~~...', '...===.', '~~.@~~~', '~~....~'],
  grove: ['..~~~~.', '~.I.I..', '~..@..~', '~~...~~'],
  foundry: ['.^^^^^.', '.^^.^^.', '...@...', '^I...I^'],
  bellows: ['..^I^..', 'I..^..I', '^..@..^', '^.^.^.^'],
  shuttle: ['=-----=', '...=...', '--.@.--', '-==.==-'],
  stars: ['..---..', '-.I-I.-', '-..@..-', '--...--'],
  tombs: ['..#.#..', '.II.II.', '...@...', 'I.I.I.I'],
  fangs: ['..###..', 'I..#..I', '...@...', '..I.I..'],
  wreck: ['.~~~~~.', '...I...', '~=~@~=~', '~.....~'],
  web: ['.-----.', '==...==', '--=@=--', '-=...=-'],
  coil: ['.I.....', '..~~~I.', 'I..@...', '...II..'],
  lens: ['..~~~..', '.I.~.I.', '...@...', '~I...I~'],
  prism: ['.I...I.', '...I...', '.I.@.I.', 'I.....I'],
  plume: ['.^^^^^.', '...^...', '^I.@.I^', '^^...^^'],
} as const;
export type RefugeKind = keyof typeof plans;
export const smallPlans: Readonly<Record<RefugeKind, readonly string[]>> = {
  press: ['..#..', '.I@I.', '.....'],
  well: ['.---.', '..@..', 'I.-.I'],
  pier: ['.~~..', '..@=.', '~~...'],
  grove: ['..I..', '~.@.~', '...~~'],
  foundry: ['.^^^.', '..@..', '^I.I^'],
  bellows: ['..^..', 'I.@.I', '^...^'],
  shuttle: ['=---=', '..@..', '--=--'],
  stars: ['..-..', '-.@.-', '--.--'],
  tombs: ['.I.I.', '..@..', 'I...I'],
  fangs: ['..#..', 'I.@.I', '..I..'],
  wreck: ['.~~~.', '..@..', '~.I.~'],
  web: ['.--..', '==@=-', '-...-'],
  coil: ['.I...', '..@I.', '~~...'],
  lens: ['.~~~.', '.I@I.', '.....'],
  prism: ['..I..', '.I@I.', '.....'],
  plume: ['.^^^.', '..@..', 'I.^.I'],
};
const tables: Readonly<Record<string, readonly RefugeKind[]>> = {
  maze: ['press', 'well'],
  cavern: ['pier', 'grove'],
  magma: ['foundry', 'bellows'],
  abyss: ['shuttle', 'stars'],
  crypt: ['tombs'],
  lair: ['fangs'],
  sunken: ['wreck'],
  nest: ['web'],
  snake: ['coil'],
  ice: ['lens'],
  lab: ['prism'],
  volcano: ['plume'],
};

export interface Refuge {
  kind: RefugeKind;
  a: number;
  b: number;
  across: number;
  inward: number;
  center: number;
  cells: number[];
  small: boolean;
}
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
  flow: Float32Array;
};

// 同じ探索で同じ入り江に続けて出会わないよう、長い層では二つの形を別の階に割り振る。
export function refugeKind(region: string, runSeed: number, depth: number, branchFloor?: number): RefugeKind | undefined {
  const deck = tables[region];
  if (!deck) return;
  const pick = keyedRand('refuge-' + region, runSeed);
  if (branchFloor && branchFloor !== 1 + Math.floor(pick() * 2)) return;
  const from = region === 'cavern' ? 3 : region === 'magma' ? 9 : 0;
  const offset = from ? depth - from : region === 'maze' ? depth - 1 : 0;
  const skip = from ? Math.floor(pick() * 3) : -1;
  if (offset === skip) return;
  const choose = offset - (skip >= 0 && offset > skip ? 1 : 0);
  return nth(deck, (choose + Math.floor(pick() * deck.length)) % deck.length);
}

/** 道から一段奥に小さな入り江を掘る。すでに歩ける床は一マスも埋めない。 */
export function carveRefuge(
  g: Ground,
  width: number,
  height: number,
  seed: number,
  kind: RefugeKind,
  from: Int32Array,
  to: Int32Array,
  journey: number,
): Refuge | undefined {
  const rand = keyedRand('refuge', seed);
  const { tile, liquid, bridge, vaultCell } = g;
  const dry = (i: number) => tile[i] === TILE_FLOOR && !bridge[i] && !liquid[i] && !vaultCell[i];
  const gap = (i: number) =>
    !vaultCell[i] &&
    !bridge[i] &&
    (tile[i] === TILE_WALL || tile[i] === TILE_CHASM || (tile[i] === TILE_FLOOR && (liquid[i] === LQ_LAVA || liquid[i] === LQ_DEEP)));
  let best: Refuge | undefined,
    high = -Infinity;
  const extra = (i: number) => nth(from, i) + nth(to, i) - journey;
  for (let z = 1; z < height - 1; z++)
    for (let x = 1; x < width - 1; x++) {
      const a = z * W + x;
      if (!dry(a) || nth(from, a) < 5 || nth(to, a) < 4) continue;
      for (const inward of [1, -1, W, -W]) {
        if (!gap(a + inward)) continue;
        const horizontal = Math.abs(inward) === 1,
          across = horizontal ? W : 1;
        for (const small of [false, true]) {
          const h = small ? 3 : 4,
            span = small ? 4 : 6,
            b = a + span * across;
          const end = b + h * inward;
          if (
            horizontal
              ? x + h * inward < 1 || x + h * inward >= width - 1 || z + span >= height - 1
              : x + span >= width - 1 || end < W || end >= W * (height - 1)
          )
            continue;
          if (!dry(b) || nth(from, b) < 5 || nth(to, b) < 4) continue;
          const detour = Math.min(extra(a), extra(b));
          if (detour > 26) continue;
          let score = small ? 0 : 11,
            fits = true;
          for (let y = 1; y <= h && fits; y++)
            for (let j = 0; j <= span; j++) {
              const i = a + inward * y + across * j;
              if (!gap(i)) {
                fits = false;
                break;
              }
              if (tile[i] !== TILE_WALL) score += 0.32;
            }
          if (!fits) continue;
          for (let j = 0; j <= span; j++) if (dry(a + j * across)) score++;
          score += rand() * 8 - detour * 1.2;
          if (score > high) {
            best = { a, b, small, inward, across, kind, cells: [], center: a + (h - 1) * inward + (span / 2) * across };
            high = score;
          }
        }
      }
    }
  if (!best) return;
  const { a, inward, across, cells } = best;
  const map = best.small ? smallPlans[kind] : plans[kind];
  const rock = map.some((row) => row.includes('^'))
    ? SF_OBSIDIAN
    : kind === 'lens'
      ? SF_ICE
      : kind === 'grove' || kind === 'pier'
        ? SF_LUMEN
        : SF_RUBBLE;
  const roof = kind === 'press' || kind === 'well' || kind === 'tombs' ? 5.6 : kind === 'shuttle' || kind === 'stars' ? 14 : 9.2;
  for (const [y, row] of map.entries())
    for (let j = 0; j < row.length; j++) {
      const i = a + (y + 1) * inward + j * across,
        c = row[j];
      g.roomOf[i] = -1;
      g.dfield[i] = 1 + Math.min(y, j, row.length - 1 - j, map.length - 1 - y);
      g.ceil[i] = Math.max(roof, nth(g.ceil, i));
      g.flow[i] = 0;
      tile[i] = c === '#' ? TILE_WALL : c === 'I' ? TILE_PILLAR : c === '-' ? TILE_CHASM : TILE_FLOOR;
      liquid[i] = c === '~' ? LQ_WATER : c === '^' ? LQ_LAVA : 0;
      g.surface[i] = tile[i] === TILE_FLOOR && !liquid[i] ? rock : 0;
      if (c === '=') {
        bridge[i] = kind === 'pier' || kind === 'wreck' ? 2 : 1;
        const axis = row[j - 1] === '=' || row[j + 1] === '=' ? across : inward;
        g.bridgeDir[i] = Math.abs(axis) === W ? 1 : 0;
      }
      if (tile[i] === TILE_FLOOR && c !== '^') cells.push(i);
    }
  return best;
}
