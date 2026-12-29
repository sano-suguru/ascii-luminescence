import { losClear, tallAt } from './occlusion.ts';
import { clamp } from './rng.ts';
import { currentLevel, currentLocation, graphics, player, type Mob } from './state.ts';
import { CELL, MAP_WIDTH } from './world.ts';

/** 当たった瞬間に体が見えていたか。致命傷を与えた直後の効果にも使う。 */
export function visibleAtHit(m: Mob): boolean {
  return m.visible && !m.hidden && !m.drawHide && m.down === undefined;
}

/** 名前・位置つきの合図を出せる相手。巻物に化けた姿は visible でも正体が分からない。 */
export function canIdentify(m: Mob): boolean {
  return !m.dead && visibleAtHit(m);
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

// 視界の更新と次の更新の間に振り返ることがある。体の中心が
// 画角に収まり、手前の柱や背の高い草に隠れていない時だけ説明を出す。
export function mobInView(m: Mob): boolean {
  if (!canIdentify(m)) return false;
  const { position: eye, fov, aspect } = graphics.camera;
  const dx = m.x - eye.x,
    dz = m.z - eye.z,
    ahead = -dx * Math.sin(player.yaw) - dz * Math.cos(player.yaw),
    right = dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw);
  if (ahead <= 0) return false;
  const s = m.ty.scale,
    y0 = m.y ?? 0,
    y = clamp(eye.y, y0 + (m.ty.flier ? 0 : 0.31 * s), y0 + 1.1 * s);
  const up = y - eye.y,
    cp = Math.cos(player.pitch),
    sp = Math.sin(player.pitch),
    z = ahead * cp + up * sp,
    half = z * Math.tan((fov * Math.PI) / 360);
  if (z <= 0 || Math.abs(right) > half * aspect || Math.abs(up * cp - ahead * sp) > half) return false;
  if (!losClear(eye.x, eye.y, eye.z, m.x, y, m.z)) return false;
  const l = currentLevel();
  const n = Math.ceil(Math.hypot(dx, dz) / 0.5);
  for (let k = 1; k < n; k++) {
    const i = Math.floor((eye.x + (dx * k) / n) / CELL) + MAP_WIDTH * Math.floor((eye.z + (dz * k) / n) / CELL);
    if (l.solid.has(i) || (k > 2 && tallAt(i))) return false;
  }
  return true;
}
