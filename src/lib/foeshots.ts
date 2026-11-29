// 敵が撃つ飛び道具（天使の光の矢）：溜め始める・溜めて放つ（shooterStep）、飛ばす・当てる（updateFoeShots）、描く（drawFoeShots）。
// 溜めている間は、手元に光が集まり、頭の上に ! が出る（src/lib/bodies/draw.ts の drawMonster）。放った矢は、その時のプレイヤーの胸へまっすぐ飛ぶ（先を読まない）。
// 壁に当たると消え、プレイヤーに当たると傷を与える。転がっている間はすり抜ける（かわした扱い。発動のルーンと加護も効く）。
// 状態の入れ物 fight（飛んでいる矢 foeShots）・player・here・clock・adv に頼る。プレイヤーの飛ぶ物は src/lib/projs.ts（別の仕組み）。
// 乱数：溜め・放つ・当たるは tick の段 'mob'（生き物ごと）と 'foeshots' の中で、見た目の乱数 mr() だけを引く。描く段 'foeshots draw' は乱数を引かない。
import { must, nth } from './array.ts';
import { losClear } from './aim.ts';
import { rockAt } from './camera.ts';
import { sOut, sTone, sndReady } from './audio.ts';
import { css } from './color.ts';
import { hurtPlayer, onDodged } from './combat.ts';
import { G } from './glyphs.ts';
import { msg } from './log.ts';
import { hostile, statOf } from './monsters.ts';
import { mname } from './names.ts';
import { dyn, spawn } from './particles.ts';
import { mr, mpick, roll } from './random.ts';
import { sEnv } from './sound.ts';
import { type Mob, SND, adv, clock, fight, player } from './state.ts';

/** 溜める秒・矢の速さ・矢が消えるまでの秒・プレイヤーに当たる近さ・撃つ距離の範囲 */
export const SHOT_CHARGE = 0.8,
  SHOT_SPEED = 12,
  SHOT_LIFE = 3,
  SHOT_HIT = 0.55,
  SHOT_NEAR = 2.5,
  SHOT_FAR = 14;
/** 矢の色（金色の光） */
const SHOT_COL = [2.4, 2.0, 1.0] as const;

/** 飛んでいる敵の矢（位置・速さ・経った秒・傷・撃った生き物・かわされたか） */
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

/** 敵の矢を飛ばして当てる（tick の段 'foeshots'） */
export function updateFoeShots(dt: number): void {
  if (!fight.foeShots.length) return;
  const keep: FoeShot[] = [];
  for (const s of fight.foeShots) {
    s.t += dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    if (s.t > SHOT_LIFE || rockAt(s.x, s.y, s.z)) {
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
    const c = chest();
    if (!s.dodged && Math.hypot(s.x - c[0], s.y - c[1], s.z - c[2]) < SHOT_HIT) {
      if (player.roll) {
        // 転がっている間は、すり抜ける（かわした）
        s.dodged = true;
        onDodged(s.src);
        if (clock.time - (updateFoeShots.mt ?? -9) > 2) {
          updateFoeShots.mt = clock.time;
          msg(`<b style="color:#9fe0ff">~</b>転がって${mname(s.src)}の光の矢をかわした！`);
        }
      } else {
        hurtPlayer(s.dmg, `${s.src.ty.name}の光の矢`);
        if (clock.time - (updateFoeShots.ht ?? -9) > 4) {
          updateFoeShots.ht = clock.time;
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
// 型だけの declare namespace で、関数の欄の型を付ける（組み立てで消える）
export declare namespace updateFoeShots {
  /** かわした伝言・刺さった伝言を最後に出したゲームの時刻 */
  let mt: number | undefined;
  let ht: number | undefined;
}

/** 敵の矢を描く（tick の段 'foeshots draw'。乱数は引かない）：明るい矢じりと、後ろへ細くなる光の尾 */
export function drawFoeShots(): void {
  for (const s of fight.foeShots) {
    const v = Math.hypot(s.vx, s.vy, s.vz) || 1;
    dyn(s.x, s.y, s.z, G('*'), 0.32, SHOT_COL[0], SHOT_COL[1], SHOT_COL[2], 0, 0);
    for (let k = 1; k <= 4; k++) {
      const b = 0.09 * k,
        f = 1 - k / 5;
      dyn(
        s.x - (s.vx / v) * b * 1.6,
        s.y - (s.vy / v) * b * 1.6,
        s.z - (s.vz / v) * b * 1.6,
        G('-'),
        0.24 * f + 0.06,
        SHOT_COL[0] * f,
        SHOT_COL[1] * f,
        SHOT_COL[2] * f,
        0,
        0,
      );
    }
  }
}
