import { nth } from './array.ts';
import type { Color } from './color.ts';
import type { Level } from './generate.ts';
import { keyedRand } from './random.ts';
import type { Landmark } from './landmarks.ts';
import type { Inscribe } from './architecture.ts';
import type { Shaft } from './shafts.ts';
import { CELL, CELL_COUNT, MAP_WIDTH as W, TILE_WALL, cellCenter } from './world.ts';

export const ice: Color = [0.38, 0.83, 1],
  bone: Color = [0.99, 0.81, 0.56],
  violet: Color = [0.64, 0.44, 1],
  stone: Color = [0.36, 0.38, 0.56],
  dark: Color = [0.13, 0.16, 0.27],
  amber: Color = [1, 0.54, 0.18],
  leaf: Color = [0.15, 1, 0.66],
  ember: Color = [1, 0.22, 0.038],
  silk: Color = [0.88, 0.75, 1];
const { sin, cos } = Math;

// u は左右、v は奥行き。文字は固定した向きで置き、立ち位置が変わると隣の面が見えてくる。
type Stroke = (u: number, y: number, v: number, ch: string, size: number, tint: Color, power: number, turn?: number) => void;
type Haze = (u: number, y: number, v: number, width: number, height: number, color: Color, light: number, lean?: number) => void;
export interface Frame {
  radius: number;
  top: number;
  variant: number;
  mark: Stroke;
  haze: Haze;
  rng: () => number;
}

export function landscapeFrame(l: Level, site: Landmark, seed: number, put: Inscribe, shafts: Shaft[]): Frame {
  const { cell, span, height, yaw, variant } = site,
    [x, z] = cellCenter(cell),
    c = cos(yaw),
    s = sin(yaw);
  return {
    top: height,
    radius: Math.min(span - 0.35, 5.8),
    variant,
    rng: keyedRand('vault', seed, cell),
    mark: (u, y, v, ch, size, tint, glow, turn = 0) => {
      const px = x + c * u - s * v,
        pz = z - s * u - c * v;
      const i = Math.floor(px / CELL) + Math.floor(pz / CELL) * W;
      if (i < 0 || i >= CELL_COUNT || l.tile[i] === TILE_WALL || y > nth(l.ceil, i) + 0.38) return;
      put(px, y, pz, yaw + turn, size, ch, tint, glow, i);
    },
    haze: (u, y, v, width, height, color, light, lean = 0) =>
      shafts.push({ x: x + c * u - s * v, y, z: z - s * u - c * v, width, height, color, light, leanX: c * lean, leanZ: -s * lean }),
  };
}
