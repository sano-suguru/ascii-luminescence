import { must, nth } from './array.ts';
import { currentLevel, blaze } from './state.ts';
import { CELL, MAP_WIDTH, CELL_COUNT, TILE_WALL, TILE_CRYSTAL, SF_FOLIAGE, SF_FUNGFOR } from './world.ts';

/** マスに閉じた扉があるか（燃え尽きた扉と、半分より開いた扉は通す。マップの外のマスは扉が無い） */
export function doorBlock(ci: number): boolean {
  // マップの外のマスも渡される（光線がマップの端で止まった所など）。その時は扉が無い（範囲の外の読みは undefined で、比べると false）
  const di = currentLevel().doorAt[ci],
    d = (di ?? NaN) >= 0 ? nth(currentLevel().doors, must(di)) : null;
  return !!d && !d.gone && d.o < 0.5;
}
/** 2つの点の間を、壁・閉じた扉・天井に遮られずに見通せるか（0.3 ごとに調べる。マップの外に出たら見通せない） */
export function losClear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const d = Math.hypot(bx - ax, by - ay, bz - az),
    n = Math.ceil(d / 0.3);
  for (let k = 1; k < n; k++) {
    const f = k / n,
      x = ax + (bx - ax) * f,
      y = ay + (by - ay) * f,
      z = az + (bz - az) * f,
      ci = Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL);
    if (ci < 0 || ci >= CELL_COUNT) return false;
    const tt = currentLevel().tile[ci];
    if (tt === TILE_WALL || tt === TILE_CRYSTAL || doorBlock(ci) || y > (currentLevel().ceil[ci] ?? NaN)) return false;
  }
  return true;
}
/** マス i が、踏み分けていない背の高い草や茸の茂みか（燃えた所・水の上は違う） */
export const tallAt = (i: number): boolean =>
  i >= 0 &&
  i < CELL_COUNT &&
  (currentLevel().surface[i] === SF_FOLIAGE || currentLevel().surface[i] === SF_FUNGFOR) &&
  blaze.cellFlag[i] !== 20 &&
  !blaze.burnt[i] &&
  !currentLevel().liquid[i];
