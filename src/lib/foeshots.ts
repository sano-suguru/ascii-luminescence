import { must, nth } from './array.ts';
import { aimOrigin, doorBlock, hittable, losClear } from './aim.ts';
import { shotPillar } from './occlusion.ts';
import { rockAt } from './camera.ts';
import { sOut, sTone, sndReady } from './audio.ts';
import { canIdentify } from './cover.ts';
import { css } from './color.ts';
import { applyHit, hurtPlayer, onDodged } from './combat.ts';
import type { Spec } from './gear.ts';
import { G_DISC, glyphIndex } from './glyphs.ts';
import { jp, say } from './lang.ts';
import { spendLight } from './lanterns.ts';
import { renderStatus } from './status.ts';
import { msg } from './log.ts';
import { hostile, statOf } from './monsters.ts';
import { monsterName } from './names.ts';
import { addDynamicGlyph, spawn } from './particles.ts';
import { look, visualRandom, pickVisual, roll } from './random.ts';
import { clamp } from './rng.ts';
import { traitLevel, traitValue } from './runes.ts';
import { CELL, MAP_WIDTH } from './world.ts';
import { sEnv } from './sound.ts';
import { type Mob, soundState, adventure, clock, fight, currentLocation, player, ui } from './state.ts';

/** 溜める秒・矢の速さ・矢が消えるまでの秒・プレイヤーに当たる近さ・撃つ距離の範囲 */
export const SHOT_CHARGE = 0.8,
  SHOT_SPEED = 12,
  SHOT_LIFE = 3,
  SHOT_HIT = 0.55,
  SHOT_NEAR = 2.5,
  SHOT_FAR = 14;
/** 矢の色（金色の光）と、斬り返した矢の色（水色） */
const SHOT_COL = [2.4, 2.0, 1.0] as const,
  BACK_COL = [1.0, 2.0, 2.6] as const;
/** 斬り返した矢の速さの倍率 */
const BACK_SPEED = 1.3;

/** 飛んでいる敵の矢（位置・速さ・経った秒・傷・撃った生き物・かわされたか。斬り返した矢は back に、傷の倍率と、当てる時の術（性質を外した物）を持つ） */
export interface FoeShot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  t: number;
  dmg: number;
  src: Mob;
  dodged: boolean;
  /** 技が放った物：傷の原因に出す名前・色・文字。天使の光の矢は持たない */
  name?: string;
  col?: readonly [number, number, number];
  ch?: string;
  back?: { k: number; sp: Spec };
}

/** 手元（溜めた光が集まる所。撃つ時に矢が出る所） */
export const handOf = (m: Mob): [number, number, number] => {
  const s = m.ty.scale;
  return [m.x + Math.sin(m.yaw) * 0.42 * s, (m.y ?? 0) + 1.2 * s, m.z + Math.cos(m.yaw) * 0.42 * s];
};
/** 矢が狙う所（プレイヤーの胸） */
const chest = (): [number, number, number] => [player.x, player.eye - 0.45, player.z];

/** 撃つ生き物の攻撃（近接の攻撃 monsterStrike の代わり。毎フレーム、生き物の段で）：届く距離で見通せれば溜め始め、溜め終えたら放つ */
export function shooterStep(m: Mob, dt: number, dp: number): void {
  if (!hostile(m) || !m.noticed || m.sleep || adventure.dead) {
    m.charge = 0;
    return;
  }
  m.atkCd = (m.atkCd ?? 0) - dt;
  const h = handOf(m),
    c = chest(),
    see = (): boolean => losClear(h[0], h[1], h[2], c[0], c[1], c[2]);
  if ((m.charge ?? 0) > 0) {
    m.charge = (m.charge ?? 0) - dt;
    // 手元へ集まる光の粒
    if (visualRandom() < dt * 30) {
      const a = visualRandom() * 6.28,
        r = 0.5 + visualRandom() * 0.3;
      spawn(
        h[0] + Math.cos(a) * r,
        h[1] + (visualRandom() - 0.5) * 0.4,
        h[2] + Math.sin(a) * r,
        -Math.cos(a) * r * 2.5,
        0,
        -Math.sin(a) * r * 2.5,
        0.3,
        glyphIndex(pickVisual(['.', "'", '*'])),
        0.08,
        2.2,
        1.9,
        1.0,
        0,
      );
    }
    if (m.charge > 0) return;
    m.charge = 0;
    m.atkCd = nth(statOf(m), 3);
    if (!see()) return;
    const dx = c[0] - h[0],
      dy = c[1] - h[1],
      dz = c[2] - h[2],
      d = Math.hypot(dx, dy, dz) || 1,
      st = statOf(m);
    fight.foeShots.push({
      x: h[0],
      y: h[1],
      z: h[2],
      vx: (dx / d) * SHOT_SPEED,
      vy: (dy / d) * SHOT_SPEED,
      vz: (dz / d) * SHOT_SPEED,
      t: 0,
      dmg: roll(nth(st, 1), nth(st, 2)),
      src: m,
      dodged: false,
    });
    if (sndReady()) {
      const t = must(soundState.ctx).currentTime;
      sEnv(sTone(t, 'sine', 900, 1800, 0.25, sOut(m.x, m.z, 0.2)), t, 0.005, 0.3);
    }
    return;
  }
  if ((m.atkCd ?? 0) <= 0 && dp > SHOT_NEAR && dp < SHOT_FAR && see()) {
    m.charge = SHOT_CHARGE;
    if (sndReady()) {
      const t = must(soundState.ctx).currentTime;
      sEnv(sTone(t, 'triangle', 440, 880, SHOT_CHARGE, sOut(m.x, m.z, 0.15)), t, SHOT_CHARGE * 0.8, 0.1);
    }
  }
}

/** 矢のあった所に散る光の粒（色 col。見た目だけなので、tick の段の見た目用の並びから引く） */
function shotSparks(s: FoeShot, col: readonly [number, number, number], n: number): void {
  look(() => {
    for (let q = 0; q < n; q++) {
      const a = visualRandom() * 6.28;
      spawn(
        s.x,
        s.y,
        s.z,
        Math.cos(a) * 1.6,
        0.4 + visualRandom(),
        Math.sin(a) * 1.6,
        0.3,
        glyphIndex(pickVisual(['*', "'", '+'])),
        0.09,
        col[0],
        col[1],
        col[2],
        0,
      );
    }
  });
}
/**
 * 返し刃（小剣の特性 parry）：振った刃（目から向き dir、届く距離 reach、照準からの角度 arc の中）に重なった矢を斬り返す。撃ち手の姿を見分けられる時は胸を狙い、見失った時は軌道を逆にたどる。
 * 小剣で振った時に meleeCastが呼ぶ。特性が無ければ何もしない。斬り返した数を返す
 */
export function parryShots(sp: Spec, dir: readonly [number, number, number], reach: number, arc: number): number {
  if (!traitLevel(sp, 'parry') || !fight.foeShots.length) return 0;
  const [ox, oy, oz] = aimOrigin(),
    [vx, vy, vz] = dir;
  let first: FoeShot | null = null,
    n = 0;
  for (const s of fight.foeShots) {
    if (s.back || s.dodged || Math.hypot(s.x - player.x, s.z - player.z) > reach + 0.3) continue;
    const ax = s.x - ox,
      ay = s.y - oy,
      az = s.z - oz,
      d = Math.hypot(ax, ay, az),
      ang = Math.acos(clamp((ax * vx + ay * vy + az * vz) / Math.max(d, 1e-3), -1, 1));
    if (ang > arc + Math.atan2(0.4, Math.max(d, 0.5))) continue;
    // 矢の飛行中に撃ち手を見失ったら、移動先を追わず、来た軌道をたどる。
    const m = s.src,
      seen = canIdentify(m),
      tx = seen ? m.x - s.x : -s.vx,
      ty = seen ? (m.y ?? 0) + 0.9 * m.ty.scale - s.y : -s.vy,
      tz = seen ? m.z - s.z : -s.vz,
      td = Math.hypot(tx, ty, tz) || 1,
      v = SHOT_SPEED * BACK_SPEED;
    s.vx = (tx / td) * v;
    s.vy = (ty / td) * v;
    s.vz = (tz / td) * v;
    s.t = 0;
    s.back = { k: traitValue(sp, 'parry') ?? 1, sp: { ...sp, elem: null } };
    shotSparks(s, BACK_COL, 10);
    first ??= s;
    n++;
  }
  if (!first) return 0;
  if (sndReady()) {
    const t = must(soundState.ctx).currentTime;
    sEnv(sTone(t, 'square', 1900, 2600, 0.1, sOut(first.x, first.z, 0.25)), t, 0.002, 0.16);
  }
  if (clock.gameTimeSeconds - ui.shotParryMsgT > 2) {
    ui.shotParryMsgT = clock.gameTimeSeconds;
    msg(
      canIdentify(first.src)
        ? say`<b style="color:#9fe0ff">/</b>刃で${monsterName(first.src)}の${first.name ?? '光の矢'}を斬り返した！`
        : say('<b style="color:#9fe0ff">/</b>飛んできた矢を斬り返した！'),
    );
  }
  return n;
}
/** 斬り返した矢 s が当たる敵（体の真ん中の近く。いなければ null） */
function backHit(s: FoeShot): Mob | null {
  for (const m of currentLocation.monsters) {
    if (!hittable(m)) continue;
    const sc = m.ty.scale,
      cy = (m.y ?? 0) + (m.ty.flier ? 0 : 0.6 * sc);
    if (Math.hypot(m.x - s.x, cy - s.y, m.z - s.z) < 0.45 + 0.35 * sc) return m;
  }
  return null;
}

/** 敵の矢を飛ばして当てる（tick の段 'foeshots'） */
export function updateFoeShots(dt: number): void {
  if (!fight.foeShots.length) return;
  const keep: FoeShot[] = [];
  for (const s of fight.foeShots) {
    const x0 = s.x,
      y0 = s.y,
      z0 = s.z;
    s.t += dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    if (
      s.t > SHOT_LIFE ||
      rockAt(s.x, s.y, s.z) ||
      shotPillar(x0, y0, z0, s.x, s.y, s.z) ||
      doorBlock(Math.floor(s.z / CELL) * MAP_WIDTH + Math.floor(s.x / CELL))
    ) {
      for (let q = 0; q < 6; q++) {
        const a = visualRandom() * 6.28;
        spawn(
          s.x - s.vx * 0.02,
          s.y,
          s.z - s.vz * 0.02,
          Math.cos(a) * 1.2,
          0.5 + visualRandom(),
          Math.sin(a) * 1.2,
          0.3,
          glyphIndex(pickVisual(['*', "'", '.'])),
          0.08,
          2.0,
          1.7,
          0.9,
          0,
        );
      }
      continue;
    }
    if (s.back) {
      // 斬り返した矢は、プレイヤーには当たらず、敵に当たる（こちらの攻撃の扱い。性質は乗らない）
      const m = backHit(s);
      if (m) {
        applyHit(m, Math.max(1, Math.round(s.dmg * s.back.k)), s.back.sp);
        shotSparks(s, BACK_COL, 8);
        continue;
      }
      keep.push(s);
      continue;
    }
    const c = chest();
    if (!s.dodged && Math.hypot(s.x - c[0], s.y - c[1], s.z - c[2]) < SHOT_HIT) {
      const seen = canIdentify(s.src);
      // 返しの術と傷の向きにも、矢が飛び立った位置を使える。今いる場所を教えない。
      const x = s.x - s.vx * s.t,
        z = s.z - s.vz * s.t;
      if (player.roll) {
        s.dodged = true;
        onDodged(s.src, seen ? undefined : [x, s.y - s.vy * s.t, z]);
        if (clock.gameTimeSeconds - ui.shotDodgeMsgT > 2) {
          ui.shotDodgeMsgT = clock.gameTimeSeconds;
          msg(
            seen
              ? say`<b style="color:#9fe0ff">~</b>転がって${monsterName(s.src)}の${s.name ?? '光の矢'}をかわした！`
              : say('<b style="color:#9fe0ff">~</b>転がって飛び道具をかわした！'),
          );
        }
      } else {
        if (!ui.godMode && !adventure.dead && !adventure.won && spendLight(currentLocation.level?.lanterns, 'mirror')) {
          shotSparks(s, BACK_COL, 8);
          msg(say('<b style="color:#ad93ff">ᛜ</b>灯火が消え、矢を打ち消した。'));
          renderStatus();
          continue;
        }
        hurtPlayer(
          s.dmg,
          jp`${s.src.ty.name}の${s.name ?? '光の矢'}`,
          seen ? s.src : { x, z },
          seen ? undefined : s.name ? '飛び道具' : '光の矢',
        );
        if (seen && !s.name && clock.gameTimeSeconds - ui.shotHitMsgT > 4) {
          ui.shotHitMsgT = clock.gameTimeSeconds;
          msg(
            say`<b style="color:${css(s.src.ty.col)}">${s.src.ty.ch}</b>${monsterName(s.src)}の光の矢が刺さった。撃つ前の光を見て、転がってかわせる。`,
          );
        }
        continue;
      }
    }
    keep.push(s);
  }
  fight.foeShots = keep;
}

/** 今の向きに進むと胸に届く、見通せる矢までの秒。斬り返した矢と転がって抜けた矢は除く。 */
export function shotDue(s: FoeShot): number {
  if (s.back || s.dodged) return Infinity;
  const [px, py, pz] = chest(),
    dx = px - s.x,
    dy = py - s.y,
    dz = pz - s.z,
    speed2 = s.vx * s.vx + s.vy * s.vy + s.vz * s.vz,
    t = (dx * s.vx + dy * s.vy + dz * s.vz) / speed2;
  if (!(t > 0 && t <= 0.52 && t + s.t <= SHOT_LIFE) || Math.hypot(dx - s.vx * t, dy - s.vy * t, dz - s.vz * t) >= SHOT_HIT) return Infinity;
  return losClear(s.x, s.y, s.z, px, py, pz) ? t : Infinity;
}

/** 敵の矢を描く（tick の段 'foeshots draw'。乱数は引かない）：明るい矢じりと、後ろへ細くなる光の尾 */
export function drawFoeShots(): void {
  for (const s of fight.foeShots) {
    const v = Math.hypot(s.vx, s.vy, s.vz) || 1,
      col = s.back ? BACK_COL : (s.col ?? SHOT_COL);
    const dx = s.x - player.x,
      dz = s.z - player.z,
      d = Math.max(Math.hypot(dx, dz), 0.1);
    const size = clamp(0.125 * d, 0.14, 0.36),
      b0 = s.back ? 1 : 0.79;
    addDynamicGlyph(s.x, s.y, s.z, glyphIndex(s.ch ?? '*'), size, col[0] * b0, col[1] * b0, col[2] * b0, 0, 0);
    if (!s.back && !s.dodged) {
      // 横からは尾が、正面からは背景と分かれた字と赤い二枚羽が見える。
      const offset = (size * 0.06) / d;
      addDynamicGlyph(s.x + dx * offset, s.y + (s.y - player.eye) * offset, s.z + dz * offset, G_DISC, size * 1.18, 0.03, 0.006, 0.015);
      for (const side of [-1, 1]) {
        const off = (side * size * 0.7) / d;
        addDynamicGlyph(s.x - dz * off, s.y, s.z + dx * off, glyphIndex(side < 0 ? '[' : ']'), size * 0.83, 1.45, 0.24, 0.17);
      }
    }
    for (let k = 1; k <= 5; k++) {
      const b = Math.min(0.14, (s.t * v) / 8) * k,
        f = 1 - k / 6;
      addDynamicGlyph(
        s.x - (s.vx / v) * b * 1.6,
        s.y - (s.vy / v) * b * 1.6,
        s.z - (s.vz / v) * b * 1.6,
        glyphIndex('-'),
        size * (0.62 * f + 0.21),
        col[0] * f,
        col[1] * f,
        col[2] * f,
        0,
        0,
      );
    }
  }
}
