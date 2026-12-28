import { nth } from './array.ts';
import { keyedRand } from './random.ts';
import {
  MAP_WIDTH as W,
  MAP_HEIGHT as H,
  TILE_FLOOR,
  TILE_PILLAR,
  TILE_CHASM,
  TILE_CRYSTAL,
  LQ_WATER,
  SF_RUBBLE,
  SF_ICE,
} from './world.ts';

// 上下どちらからでも手前の縁から奥の縁へ抜けられる。外周一マスも必ず歩けるまま残す。
// I 柱、x 氷柱、- 裂け目、= 橋、~ 浅瀬。行は進行方向。
export const formations = {
  ribs: [
    ['I...I', '.....', '.I.I.', '.....', 'I...I'],
    ['.I.I.', '.....', 'I...I', '.....', '.I.I.'],
  ],
  spindle: [
    ['I...I', '--=--', '.-=-.', '--=--', 'I...I'],
    ['I...I', '-=I=-', '-=.=-', '-=I=-', 'I...I'],
  ],
  meander: [
    ['.I~~~', '..~I~', '.I~..', '~I~..', '~~~I.'],
    ['~I~..', '..~I~', '..~..', '~I~..', '..~I~'],
  ],
  rift: [
    ['.x.x.', '.....', '--=--', 'x...x', '.....'],
    ['x...x', '.-=-.', '--=--', '.-=-.', 'x...x'],
  ],
} as const;

export type CaveKind = keyof typeof formations;
export interface CaveFormation {
  kind: CaveKind;
  center: number;
  along: number;
  shape: number;
}

type Ground = {
  tile: Uint8Array;
  liquid: Uint8Array;
  bridge: Uint8Array;
  bridgeDir: Uint8Array;
  vaultCell: Uint8Array;
  surface: Uint8Array;
  ceil: Float32Array;
  flow: Float32Array;
  xtalCol: Map<number, readonly number[]>;
};

function caveKind(region: string): CaveKind | undefined {
  if (region === 'lair') return 'ribs';
  if (region === 'nest') return 'spindle';
  if (region === 'snake') return 'meander';
  if (region === 'ice') return 'rift';
  return;
}

export function inFormation(f: CaveFormation | undefined, i: number): f is CaveFormation {
  return !!f && Math.abs((f.center % W) - (i % W)) <= 2 && Math.abs(Math.floor(f.center / W) - Math.floor(i / W)) <= 2;
}

export function footprint(form: CaveFormation, visit: (i: number, ch: string, x: number, z: number) => void): void {
  const { kind, shape, center, along } = form;
  const across = along === W ? -1 : W;
  const plan = nth<readonly string[]>(formations[kind], shape);
  for (const [r, row] of plan.entries())
    for (let j = 0; j < row.length; j++) {
      const x = j - 2,
        z = r - 2;
      visit(center + x * across + z * along, row.charAt(j), x, z);
    }
}

// 大きな空洞だけを使う。支道では同じ探索の一層目と二層目で通り方を変える。
export function shapeCave(
  g: Ground,
  start: number,
  crossings: Set<number>,
  region: string,
  seed: number,
  runSeed: number,
  floor: number,
): CaveFormation | undefined {
  const kind = caveKind(region);
  if (!kind) return;
  const { tile, liquid, bridge, vaultCell } = g;
  const rand = keyedRand('cave form', seed);
  const shape = (Math.floor(keyedRand('cave pair ' + region, runSeed)() * 2) + floor - 1) % 2;
  const pass = new Uint8Array(W * H);
  for (let i = 0; i < pass.length; i++)
    if (tile[i] === TILE_FLOOR && (!liquid[i] || liquid[i] === LQ_WATER) && !bridge[i] && !vaultCell[i] && !crossings.has(i)) pass[i] = 1;
  let best = -Infinity;
  let form: CaveFormation | undefined;
  for (let z = 4; z < H - 4; z++)
    candidate: for (let x = 4; x < W - 4; x++) {
      const center = x + z * W;
      if (!pass[center]) continue;
      const dx = x - (start % W),
        dz = z - Math.floor(start / W);
      const distance = Math.abs(dx) + Math.abs(dz);
      if (distance < 10) continue;
      let water = 0;
      for (let v = -3; v <= 3; v++)
        for (let u = -3; u <= 3; u++) {
          const i = center + u + v * W;
          if (!pass[i]) continue candidate;
          if (liquid[i]) water++;
        }
      const along = Math.abs(dx) > Math.abs(dz) ? 1 : W;
      // 目の前に置かず、最初の曲がり角を抜けた先の、見上げられる高さの空洞を好む。
      const score =
        Math.min(10, nth(g.ceil, center)) + rand() * 6 - Math.abs(distance - 20) * 0.25 - water * (kind === 'meander' ? 0.04 : 0.31);
      if (score <= best) continue;
      best = score;
      form = { kind, center, along, shape };
    }
  if (!form) return;
  const along = form.along;
  footprint(form, (i, ch) => {
    const pillar = ch === 'I',
      prism = ch === 'x';
    tile[i] = pillar ? TILE_PILLAR : prism ? TILE_CRYSTAL : ch === '-' ? TILE_CHASM : TILE_FLOOR;
    liquid[i] = ch === '~' ? LQ_WATER : 0;
    g.flow[i] = 0;
    g.surface[i] = tile[i] === TILE_FLOOR && !liquid[i] ? (kind === 'rift' ? SF_ICE : SF_RUBBLE) : 0;
    g.ceil[i] = Math.max(nth(g.ceil, i), kind === 'ribs' ? 9 : 7);
    if (prism) g.xtalCol.set(i, [0.43, 0.8, 1]);
    if (ch === '=') {
      bridge[i] = 1;
      g.bridgeDir[i] = along === W ? 1 : 0;
    }
    crossings.add(i);
  });
  return form;
}
