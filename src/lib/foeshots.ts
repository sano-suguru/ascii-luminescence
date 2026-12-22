// 敵が撃つ飛び道具（天使の光の矢）：溜め始める・溜めて放つ（shooterStep）、飛ばす・当てる（updateFoeShots）、描く（drawFoeShots）。
// 溜めている間は、手元に光が集まり、頭の上に ! が出る（src/lib/bodies/draw.ts の drawMonster）。放った矢は、その時のプレイヤーの胸へまっすぐ飛ぶ（先を読まない）。
// 壁と閉じた扉に当たると消え、プレイヤーに当たると傷を与える。転がっている間はすり抜ける（かわした扱い。発動のルーンと加護も効く）。
// 小剣の特性「返し刃」があると、振った刃に重なった矢を、撃った者の胸へ斬り返す（parryShots）。返した矢は水色で、プレイヤーには当たらず、敵に当たる（こちらの攻撃の扱い）。
// 状態の入れ物 fight（飛んでいる矢 foeShots）・player・here・clock・adv に頼る。プレイヤーの飛ぶ物は src/lib/projs.ts（別の仕組み）。
// 乱数：溜め・放つ・当たるは tick の段 'mob'（生き物ごと）と 'foeshots' の中で、見た目の乱数 mr() だけを引く。描く段 'foeshots draw' は乱数を引かない。
import { must, nth } from './array.ts';
import { aimOrigin, doorBlock, hittable, losClear } from './aim.ts';
import { rockAt } from './camera.ts';
import { sOut, sTone, sndReady } from './audio.ts';
import { css } from './color.ts';
import { applyHit, hurtPlayer, onDodged } from './combat.ts';
import type { Spec } from './gear.ts';
import { G } from './glyphs.ts';
import { msg } from './log.ts';
import { hostile, statOf } from './monsters.ts';
import { mname } from './names.ts';
import { dyn, spawn } from './particles.ts';
import { look, mr, mpick, roll } from './random.ts';
import { clamp } from './rng.ts';
import { TL, tv } from './runes.ts';
import { CELL, MW } from './world.ts';
import { sEnv } from './sound.ts';
import { type Mob, SND, adv, clock, fight, here, player, ui } from './state.ts';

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
  /** 技が放った物（src/lib/acts.ts）：傷の原因に出す名前・色・文字。天使の光の矢は持たない */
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
  if (!hostile(m) || !m.noticed || m.sleep || adv.dead) {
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
    if (mr() < dt * 30) {
      const a = mr() * 6.28,
        r = 0.5 + mr() * 0.3;
      spawn(
        h[0] + Math.cos(a) * r,
        h[1] + (mr() - 0.5) * 0.4,
        h[2] + Math.sin(a) * r,
        -Math.cos(a) * r * 2.5,
        0,
        -Math.sin(a) * r * 2.5,
        0.3,
        G(mpick(['.', "'", '*'])),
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
      const t = must(SND.ctx).currentTime;
      sEnv(sTone(t, 'sine', 900, 1800, 0.25, sOut(m.x, m.z, 0.2)), t, 0.005, 0.3);
    }
    return;
  }
  if ((m.atkCd ?? 0) <= 0 && dp > SHOT_NEAR && dp < SHOT_FAR && see()) {
    m.charge = SHOT_CHARGE;
    if (sndReady()) {
      const t = must(SND.ctx).currentTime;
      sEnv(sTone(t, 'triangle', 440, 880, SHOT_CHARGE, sOut(m.x, m.z, 0.15)), t, SHOT_CHARGE * 0.8, 0.1);
    }
  }
}

/** 矢のあった所に散る光の粒（色 col。見た目だけなので、tick の段の見た目用の並びから引く） */
function shotSparks(s: FoeShot, col: readonly [number, number, number], n: number): void {
  look(() => {
    for (let q = 0; q < n; q++) {
      const a = mr() * 6.28;
      spawn(
        s.x,
        s.y,
        s.z,
        Math.cos(a) * 1.6,
        0.4 + mr(),
        Math.sin(a) * 1.6,
        0.3,
        G(mpick(['*', "'", '+'])),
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
 * 返し刃（小剣の特性 parry）：振った刃（目から向き dir、届く距離 reach、照準からの角度 arc の中）に重なった敵の矢を、撃った者の胸へ斬り返す。
 * 小剣で振った時に meleeCast（src/lib/combat.ts）が呼ぶ。特性が無ければ何もしない。斬り返した数を返す
 */
export function parryShots(sp: Spec, dir: readonly [number, number, number], reach: number, arc: number): number {
  if (!TL(sp, 'parry') || !fight.foeShots.length) return 0;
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
    const m = s.src,
      tx = m.x - s.x,
      ty = (m.y ?? 0) + 0.9 * m.ty.scale - s.y,
      tz = m.z - s.z,
      td = Math.hypot(tx, ty, tz) || 1,
      v = SHOT_SPEED * BACK_SPEED;
    s.vx = (tx / td) * v;
    s.vy = (ty / td) * v;
    s.vz = (tz / td) * v;
    s.t = 0;
    s.back = { k: tv(sp, 'parry') ?? 1, sp: { ...sp, elem: null } };
    shotSparks(s, BACK_COL, 10);
    first ??= s;
    n++;
  }
  if (!first) return 0;
  if (sndReady()) {
    const t = must(SND.ctx).currentTime;
    sEnv(sTone(t, 'square', 1900, 2600, 0.1, sOut(first.x, first.z, 0.25)), t, 0.002, 0.16);
  }
  if (clock.time - ui.shotParryMsgT > 2) {
    ui.shotParryMsgT = clock.time;
    msg(`<b style="color:#9fe0ff">/</b>刃で${mname(first.src)}の${first.name ?? '光の矢'}を斬り返した！`);
  }
  return n;
}
/** 斬り返した矢 s が当たる敵（体の真ん中の近く。いなければ null） */
function backHit(s: FoeShot): Mob | null {
  for (const m of here.monsters) {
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
    s.t += dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    if (s.t > SHOT_LIFE || rockAt(s.x, s.y, s.z) || doorBlock(Math.floor(s.z / CELL) * MW + Math.floor(s.x / CELL))) {
      for (let q = 0; q < 6; q++) {
        const a = mr() * 6.28;
        spawn(
          s.x - s.vx * 0.02,
          s.y,
          s.z - s.vz * 0.02,
          Math.cos(a) * 1.2,
          0.5 + mr(),
          Math.sin(a) * 1.2,
          0.3,
          G(mpick(['*', "'", '.'])),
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
      if (player.roll) {
        // 転がっている間は、すり抜ける（かわした）
        s.dodged = true;
        onDodged(s.src);
        if (clock.time - ui.shotDodgeMsgT > 2) {
          ui.shotDodgeMsgT = clock.time;
          msg(`<b style="color:#9fe0ff">~</b>転がって${mname(s.src)}の${s.name ?? '光の矢'}をかわした！`);
        }
      } else {
<<<<<<< HEAD
        hurtPlayer(s.dmg, `${s.src.ty.name}の${s.name ?? '光の矢'}`, s.src);
        if (!s.name && clock.time - ui.shotHitMsgT > 4) {
=======
        hurtPlayer(s.dmg, `${s.src.ty.name}の光の矢`, s.src);
        if (clock.time - ui.shotHitMsgT > 4) {
>>>>>>> origin/main
          ui.shotHitMsgT = clock.time;
          msg(
            `<b style="color:${css(s.src.ty.col)}">${s.src.ty.ch}</b>${mname(s.src)}の光の矢が刺さった。撃つ前の光を見て、転がってかわせる。`,
          );
        }
        continue;
      }
    }
    keep.push(s);
  }
  fight.foeShots = keep;
}

/** 敵の矢を描く（tick の段 'foeshots draw'。乱数は引かない）：明るい矢じりと、後ろへ細くなる光の尾 */
export function drawFoeShots(): void {
  for (const s of fight.foeShots) {
    const v = Math.hypot(s.vx, s.vy, s.vz) || 1,
      col = s.back ? BACK_COL : (s.col ?? SHOT_COL);
    dyn(s.x, s.y, s.z, G(s.ch ?? '*'), 0.32, col[0], col[1], col[2], 0, 0);
    for (let k = 1; k <= 4; k++) {
      const b = 0.09 * k,
        f = 1 - k / 5;
      dyn(
        s.x - (s.vx / v) * b * 1.6,
        s.y - (s.vy / v) * b * 1.6,
        s.z - (s.vz / v) * b * 1.6,
        G('-'),
        0.24 * f + 0.06,
        col[0] * f,
        col[1] * f,
        col[2] * f,
        0,
        0,
      );
    }
  }
}
