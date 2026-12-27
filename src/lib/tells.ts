import { insideZone } from './acts.ts';
import { SHOT_CHARGE, shotDue } from './foeshots.ts';
import { LUNGE_REACH, MELEE_TELL, meleeReach } from './moves.ts';
import { G_DISC, glyphIndex } from './glyphs.ts';
import { addDynamicGlyph } from './particles.ts';
import { clamp } from './rng.ts';
import { currentLocation, fight, player, graphics, type Mob } from './state.ts';

/** 敵 m の次の一撃までの秒（溜めていなければ 0）：技の続けて当たる分は、まだ当てていない一番早い物。技・ふつうの攻撃・撃つ前の溜めのどれも */
export function nextHit(m: Mob): number {
  if ((m.charge ?? 0) > 0) return m.charge ?? 0;
  if (!((m.wind ?? 0) > 0)) return 0;
  if (!m.act) return m.noticed ? (m.wind ?? 0) : 0; // 見失った敵は、溜めの途中で止まっている
  const left = m.act.zones.filter((zn) => zn.left > 0).map((zn) => Math.max(0, zn.delay) + zn.left);
  return left.length ? Math.min(...left) : (m.wind ?? 0);
}

/** 足元が予告済みの範囲内にあるとき、次の一撃までの秒。目の前の大きい敵は頭の印が画面の外に出る。 */
export function danger(): number {
  let first = Infinity;
  for (const m of currentLocation.monsters) {
    if (!(m.wind && m.wind > 0) || m.dead || m.hidden || m.down !== undefined || m.drawHide) continue;
    if (m.act) {
      // 向こう側の敵も、足元に届いた範囲攻撃だけは、場所や種類を一切示さずに伝える。
      if (m.act.phase !== 'tell' || (!m.visible && m.ty.invisible)) continue;
      for (const zone of m.act.zones) {
        if (zone.left > 0 && zone.delay <= 0 && zone.left < first && insideZone(m.act.mv, zone)) first = zone.left;
      }
    } else if (m.visible && m.noticed && Math.hypot(m.x - player.x, m.z - player.z) < meleeReach(m) + LUNGE_REACH)
      first = Math.min(first, m.wind);
  }
  for (const s of fight.foeShots) first = Math.min(first, shotDue(s));
  return first;
}

/** 放つ直前に両側の字が閉じる。狙っている敵の顔と足元の印は空けておく。 */
export function drawTell(m: Mob, height: number): void {
  if (!m.visible || m.down !== undefined || m.dead || m.hidden || m.drawHide) return;
  const left = nextHit(m);
  if (!(left > 0)) return;
  const { position: eye } = graphics.camera,
    dx = m.x - eye.x,
    dz = m.z - eye.z,
    d = Math.max(0.05, Math.hypot(dx, dz));
  const shot = (m.charge ?? 0) > 0 || !!m.act?.mv.shots;
  const closing = clamp(1 - left / Math.max(m.act?.mv.tell ?? (shot ? SHOT_CHARGE : MELEE_TELL), 0.05), 0, 1),
    size = clamp(d * 0.064 + 0.03, 0.12, 0.93),
    gap = size * (1.1 - closing * 0.72),
    // 頭や手前へ突き出した武器の中に沈めない。目の側に少しだけ引き、同じ角度に保つ。
    pull = Math.min(0.29, (0.42 * m.ty.scale) / d),
    x = m.x - dx * pull,
    z = m.z - dz * pull,
    base = (m.y ?? 0) + height + size * 0.45,
    // 小柄な相手の印も、狙うときは十字を隠さないように上へ寄せる。
    cross = eye.y + d * Math.tan(clamp(player.pitch, -1.3, 1.3)),
    offset = clamp(1 - Math.abs(dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw)) / (d * 0.22), 0, 1),
    rise = offset * clamp(cross + d * 0.12 - base, 0, d * 0.22),
    y = eye.y + (base + rise - eye.y) * (1 - pull),
    r = 1.35 + closing * 0.48,
    g = shot ? 1.06 : 0.22 + 0.15 * closing,
    b = shot ? 0.29 : 0.09;
  addDynamicGlyph(x, y, z, glyphIndex('!'), size, r, g, b);
  const away = 0.018 / d;
  addDynamicGlyph(x + dx * away, y + (y - eye.y) * away, z + dz * away, G_DISC, size * 1.05, 0.018, 0.004, 0.009);
  // 照準を挟む印と重なりそうな時だけ、頭上は一文字にする。
  if (!shot && offset > 0.25 && Math.abs(base + rise - cross) < d * 0.17) return;
  for (const sign of [-1, 1]) {
    const ch = shot ? (sign < 0 ? '(' : ')') : sign < 0 ? '>' : '<';
    const delta = (gap * sign) / d;
    addDynamicGlyph(x - dz * delta, y, z + dx * delta, glyphIndex(ch), size * 0.68, r * 0.86, g * 0.89, b);
  }
}
