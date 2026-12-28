import { doorBlock, tallAt } from './occlusion.ts';
import { blaze, currentLocation, player } from './state.ts';
import { CELL, LQ_LAVA, MAP_HEIGHT, MAP_WIDTH, SF_BRIM, TILE_FLOOR } from './world.ts';

// 視界は全周。前後左右に踏み出したとき、転がりとその後の滑りで届く床だけを示す。
// 角の向こうや茂みの奥の変化（敵が踏んで燃えた時など）は伝えない。
export function brimSigns(): string {
  const { level: l, visibleCellStamps: seen, fovStamp } = currentLocation;
  if (!l || !fovStamp) return '';
  const { x, z, yaw } = player;
  const cell = Math.floor(x / CELL) + Math.floor(z / CELL) * MAP_WIDTH;
  function near(dx: number, dz: number): boolean {
    if (!l) return false;
    let last = cell;
    for (let k = 1; k <= 22; k++) {
      const cx = Math.floor((x + dx * k * 0.3) / CELL),
        cz = Math.floor((z + dz * k * 0.3) / CELL);
      if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT) return false;
      const i = cx + cz * MAP_WIDTH;
      if (last === i) continue;
      last = i;
      if (seen[i] !== fovStamp || l.tile[i] !== TILE_FLOOR || l.liquid[i] === LQ_LAVA || l.solid.has(i) || doorBlock(i) || tallAt(i))
        return false;
      if (l.surface[i] === SF_BRIM && ((blaze.fuel[i] ?? 0) > 0 || (blaze.fire[i] ?? 0) > 0.1)) return true;
    }
    return false;
  }
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  return (near(-c, s) ? '←' : '') + (near(-s, -c) ? '↑' : '') + (near(s, c) ? '↓' : '') + (near(c, -s) ? '→' : '');
}
