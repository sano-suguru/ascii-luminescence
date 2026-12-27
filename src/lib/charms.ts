import { nth } from './array.ts';
import { sWardRing } from './audio.ts';
import { damageMonster } from './combat.ts';
import { equippedCharmCount } from './gear.ts';
import { glyphIndex } from './glyphs.ts';
import { hostile } from './monsters.ts';
import { addDynamicGlyph, spawn } from './particles.ts';
import { look, visualRandom } from './random.ts';
import { type Mob, clock, currentLocation, lantern, player } from './state.ts';

/** 護符の数字（1つ着けた時と、2つ着けた時） */
export const CHARM = {
  /** 疾風：この秒だけ走り続けると勢いが乗り、次の一撃の傷がこの倍率になる */
  swift: { run: 1.5, mult: [1, 1.7, 2.1] },
  /** 身軽：転がって敵にぶつかった時の傷 */
  roll: { dmg: [0, 6, 10] },
  /** 灯火：手元の灯りの中（この割合の内側）の敵の、動きの速さ */
  lamp: { part: 0.62, slow: [1, 0.78, 0.65] },
  /** 余韻：状態異常が移る広さ */
  linger: { reach: [0, 5, 7] },
  /** 忍び足：まだ気づいていない敵への一撃の倍率 */
  hush: { mult: [1, 2.2, 2.8] },
  /** 守り：光の輪が戻るまでの秒・受ける傷の倍率・押し返す広さ */
  ward: { back: [0, 9, 6], take: 0.5, reach: 3.2 },
};
const nOf = (k: string): number => Math.min(2, equippedCharmCount(k));

/** 走る勢いを貯める（走っている間だけ増え、止まると 0.6 秒で消える）。updatePlayer が呼ぶ */
export function chargeRun(dt: number, running: boolean): void {
  if (!nOf('swift')) {
    player.runT = 0;
    return;
  }
  const was = player.runT ?? 0;
  if (running) {
    player.runT = Math.min(CHARM.swift.run, was + dt);
    player.runEnd = clock.gameTimeSeconds + 0.6;
  } else if (clock.gameTimeSeconds > (player.runEnd ?? 0)) player.runT = 0;
}
/** 生き物 m への一撃の傷の倍率（疾風の勢いは、ここで使い切る。同じ一振りが何体かに当たる間は続く） */
export function charmMult(m: Mob): number {
  let k = 1;
  const sw = nOf('swift');
  if (sw && (player.runT ?? 0) >= CHARM.swift.run) {
    player.runT = 0;
    player.runHit = clock.gameTimeSeconds + 0.25;
  }
  if (sw && clock.gameTimeSeconds < (player.runHit ?? 0)) k *= nth(CHARM.swift.mult, sw);
  const hu = nOf('hush');
  if (hu && !m.noticed && hostile(m)) {
    k *= nth(CHARM.hush.mult, hu);
    burst(m.x, m.y + 0.8 * m.ty.scale, m.z, '!', [2.2, 1.8, 1.1], 10, 3);
  }
  return k;
}
/** 転がっている間、触れた敵に一度ずつ体当たりする（updatePlayer が呼ぶ） */
export function rollBump(): void {
  const n = nOf('roll'),
    r = player.roll;
  if (!n || !r) return;
  const hit = (r.hit ??= new Set<Mob>());
  for (const m of currentLocation.monsters) {
    if (m.dead || hit.has(m) || !hostile(m) || m.ty.flier) continue;
    if (Math.hypot(m.x - player.x, m.z - player.z) > 0.75 + 0.4 * m.ty.scale) continue;
    hit.add(m);
    m.playerT = clock.gameTimeSeconds;
    m.lastAtk = 'gsweep';
    m.lastKnock = 1.6;
    damageMonster(m, nth(CHARM.roll.dmg, n), 'body');
    burst(m.x, m.y + 0.5 * m.ty.scale, m.z, '*', [2, 1.7, 1.2], 9, 3);
  }
}
/** 灯火の護符：手元の灯りの中にいる敵の、動きの速さの倍率（主は少しだけ） */
export function lampSlow(m: Mob): number {
  const n = nOf('lamp');
  if (!n || !hostile(m)) return 1;
  if (Math.hypot(m.x - player.x, m.z - player.z) > lantern.r * (1 + 0.35 * n) * CHARM.lamp.part) return 1;
  const k = nth(CHARM.lamp.slow, n);
  return m.ty.boss ? (1 + k) / 2 : k;
}
/** 余韻の護符：倒れた敵 m にかかっていた燃焼・凍え・毒を、一番近い敵へ移す */
export function passAilment(m: Mob): void {
  const n = nOf('linger'),
    st = m.st;
  if (!n || !st) return;
  const kinds = (['burn', 'chill', 'poison'] as const).filter((k) => (st[k] ?? 0) > 0);
  if (!kinds.length) return;
  let to: Mob | null = null,
    bd = nth(CHARM.linger.reach, n);
  for (const o of currentLocation.monsters) {
    const d = Math.hypot(o.x - m.x, o.z - m.z);
    if (o === m || o.dead || o.down !== undefined || !hostile(o) || d > bd) continue;
    bd = d;
    to = o;
  }
  if (!to) return;
  const ts = (to.st ??= {}),
    t = to;
  // 移った物は、少なくとも3秒は続く（移るたびに短くなって消えないように）
  for (const k of kinds) ts[k] = Math.max(ts[k] ?? 0, st[k] ?? 0, 3);
  t.playerT = clock.gameTimeSeconds;
  look(() => {
    for (let q = 0; q < 14; q++) {
      const f = q / 13;
      spawn(
        m.x + (t.x - m.x) * f,
        0.7 + Math.sin(f * Math.PI) * 0.8,
        m.z + (t.z - m.z) * f,
        0,
        0.2 + visualRandom() * 0.3,
        0,
        0.5,
        glyphIndex('o'),
        0.14,
        1.8,
        1.4,
        0.7,
        3,
      );
    }
  });
}
/** 守りの護符：光の輪が戻っていれば、傷 n を半分受け止め、まわりの敵を押し返す。受けた後の傷を返す */
export function wardTake(n: number): number {
  const w = nOf('ward');
  if (!w || clock.gameTimeSeconds < (player.wardAt ?? 0)) return n;
  player.wardAt = clock.gameTimeSeconds + nth(CHARM.ward.back, w);
  sWardRing();
  for (const m of currentLocation.monsters) {
    const dx = m.x - player.x,
      dz = m.z - player.z,
      d = Math.hypot(dx, dz) || 1;
    if (m.dead || d > CHARM.ward.reach || !hostile(m) || m.ty.boss || m.ty.habitat) continue;
    const v = 7 / Math.max(1, m.ty.scale * m.ty.scale);
    m.kx = (m.kx || 0) + (dx / d) * v;
    m.kz = (m.kz || 0) + (dz / d) * v;
    m.st ??= {};
    if (!m.act?.mv.big) m.wind = 0;
    m.atkCd = Math.max(m.atkCd || 0, 0.9);
  }
  look(() => {
    for (let q = 0; q < 40; q++) {
      const a = (q / 40) * Math.PI * 2;
      spawn(
        player.x + Math.cos(a) * 0.7,
        0.9,
        player.z + Math.sin(a) * 0.7,
        Math.cos(a) * 6,
        0,
        Math.sin(a) * 6,
        0.42,
        glyphIndex('('),
        0.2,
        1.8,
        1.6,
        1.1,
        3,
      );
    }
  });
  return n * CHARM.ward.take;
}
const burst = (x: number, y: number, z: number, g: string, c: readonly number[], n: number, v: number): void =>
  look(() => {
    for (let q = 0; q < n; q++) {
      const a = visualRandom() * 6.28;
      spawn(
        x,
        y,
        z,
        Math.cos(a) * v,
        visualRandom() * v * 0.5,
        Math.sin(a) * v,
        0.3,
        glyphIndex(g),
        0.18,
        nth(c, 0),
        nth(c, 1),
        nth(c, 2),
        3,
      );
    }
  });
/** 守りの輪が戻っている間、足元を回る光（描く段の中で呼ぶ。乱数は引かない） */
export function drawCharms(t: number): void {
  if (nOf('ward') && clock.gameTimeSeconds >= (player.wardAt ?? 0))
    for (let q = 0; q < 6; q++) {
      const a = t * 1.1 + (q / 6) * Math.PI * 2;
      addDynamicGlyph(player.x + Math.cos(a) * 1.15, 0.12, player.z + Math.sin(a) * 1.15, glyphIndex('('), 0.16, 0.8, 0.7, 0.45);
    }
  if (nOf('swift') && (player.runT ?? 0) >= CHARM.swift.run)
    for (let q = 0; q < 6; q++) {
      const a = -t * 5 + (q / 6) * Math.PI * 2;
      addDynamicGlyph(
        player.x + Math.cos(a) * 0.9,
        0.2 + 0.1 * (q % 3),
        player.z + Math.sin(a) * 0.9,
        glyphIndex('-'),
        0.16,
        1.1,
        0.95,
        0.6,
      );
    }
}
