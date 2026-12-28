import { must, nth } from './array.ts';
import { currentLevel, blaze } from './state.ts';
import {
  CELL,
  MAP_WIDTH,
  CELL_COUNT,
  TILE_WALL,
  TILE_CRYSTAL,
  TILE_PILLAR,
  pillarHeight,
  PILLAR_RADIUS,
  SF_FOLIAGE,
  SF_FUNGFOR,
} from './world.ts';

/** マスに閉じた扉があるか（燃え尽きた扉と、半分より開いた扉は通す。マップの外のマスは扉が無い） */
export function doorBlock(ci: number): boolean {
  // マップの外のマスも渡される（光線がマップの端で止まった所など）。その時は扉が無い（範囲の外の読みは undefined で、比べると false）
  const di = currentLevel().doorAt[ci],
    d = (di ?? NaN) >= 0 ? nth(currentLevel().doors, must(di)) : null;
  return !!d && !d.gone && d.o < 0.5;
}
/** 柱の丸い側面か、天井まで届かない柱の上端に線分が当たるとき、その面の法線を返す。 */
export function pillarFace(
  i: number,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
): [number, number, number] | null {
  const level = currentLevel();
  if (level.tile[i] !== TILE_PILLAR) return null;
  const top = pillarHeight(nth(level.ceil, i), !!level.vaultCell[i]);
  if (y > top && ny > top) return null;
  const dx = nx - x,
    dz = nz - z,
    a = dx * dx + dz * dz,
    px = x - ((i % MAP_WIDTH) + 0.5) * CELL,
    pz = z - (Math.floor(i / MAP_WIDTH) + 0.5) * CELL,
    b = px * dx + pz * dz,
    c = px * px + pz * pz - PILLAR_RADIUS * PILLAR_RADIUS;
  const det = b * b - a * c;
  if (det < 0 || (c > 0 && (!a || b >= 0))) return null;
  const t = c <= 0 ? 0 : (-b - Math.sqrt(det)) / a;
  if (t > 1) return null;
  if (y + (ny - y) * t > top) {
    if (ny >= y) return null;
    const u = (top - y) / (ny - y);
    return u <= 1 && (px + dx * u) ** 2 + (pz + dz * u) ** 2 <= PILLAR_RADIUS ** 2 ? [0, 1, 0] : null;
  }
  const rx = px + dx * t,
    rz = pz + dz * t,
    r = Math.hypot(rx, rz);
  return r ? [rx / r, 0, rz / r] : [0, 1, 0];
}

/** 速い矢は1フレームで柱の反対側へ出る。マスの縁から柱までの余白を使って、通った候補を拾う。 */
export function shotPillar(x: number, y: number, z: number, nx: number, ny: number, nz: number): [number, number, number] | null {
  const dx = nx - x,
    dz = nz - z,
    steps = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dz * dz) / (CELL - 2 * PILLAR_RADIUS)));
  let prev = -1;
  for (let j = 0; j <= steps; j++) {
    const t = j / steps,
      i = Math.floor((z + t * dz) / CELL) * MAP_WIDTH + Math.floor((x + t * dx) / CELL);
    if (i === prev) continue;
    const face = pillarFace(i, x, y, z, nx, ny, nz);
    if (face) return face;
    prev = i;
  }
  return null;
}

/** 2つの点の間を、壁・柱・閉じた扉・天井に遮られずに見通せるか（0.3 ごとに調べる。マップの外に出たら見通せない） */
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
    if (tt === TILE_PILLAR && pillarFace(ci, ax, ay, az, bx, by, bz)) return false;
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
