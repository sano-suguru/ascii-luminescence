import { losClear, tallAt } from './occlusion.ts';
import { currentLocation, player, type Mob } from './state.ts';
import { CELL, MAP_WIDTH } from './world.ts';

/** 名前・位置つきの合図を出せる相手。巻物に化けた姿は visible でも正体が分からない。 */
export function canIdentify(m: Mob): boolean {
  return m.visible && !m.hidden && !m.dead && !m.drawHide && m.down === undefined;
}

// 視界は茂みで止まるが、草の文字の隙間は大きい。向こうの体や影が透けるのを防ぐ。
// 遠くの敵は距離だけで visible が消えるので、見通せる遠景の輪郭は残す。
export function screened(m: Mob): boolean {
  if (m.visible !== false || m.galShow || m.ty.dummy || !currentLocation.level || !currentLocation.fovStamp) return false;
  const i = m.cz * MAP_WIDTH + m.cx,
    dx = m.x - player.x,
    dz = m.z - player.z,
    d2 = dx * dx + dz * dz;
  if (d2 > 44 * 44 || (d2 > 9 && tallAt(i))) return true;
  if (currentLocation.visibleCellStamps[i] === currentLocation.fovStamp) return !!m.ty.invisible && d2 > 36;
  if (d2 < 34 * 34 || m.ty.invisible || !losClear(player.x, 1, player.z, m.x, 1, m.z)) return true;
  // 視界の探索範囲の先は、途中の草を過ぎる時だけ消す。
  const n = Math.ceil(Math.sqrt(d2) / (CELL * 0.5));
  for (let j = 2; j < n; j++) {
    const cell = Math.floor((player.z + (dz * j) / n) / CELL) * MAP_WIDTH + Math.floor((player.x + (dx * j) / n) / CELL);
    if (tallAt(cell)) return true;
  }
  return false;
}
