import { pillarFace } from './occlusion.ts';
import { eelBite, meleeReach, MELEE_TELL, LUNGE_REACH } from './moves.ts';
import { burning, spendLight } from './lanterns.ts';
import { lookup, must, nth } from './array.ts';
import {
  bowShotPoint,
  wandPoint,
  xbowPoint,
  handPoint,
  losClear,
  shotFrame,
  starPoint,
  aimOrigin,
  beamFrame,
  doorBlock,
  groundPoint,
  hittable,
  reflectDir,
  viewDir,
} from './aim.ts';
import { placeAltar } from './altars.ts';
import {
  sChime,
  sDull,
  sFell,
  sHeal,
  sHurt,
  sLevelUp,
  sNoise,
  sOut,
  sTone,
  sWhoosh,
  sWindup,
  sXbow,
  sWindupCut,
  sndReady,
  castSound,
  sBoom,
  sBubble,
  sCrackleBurst,
} from './audio.ts';
import { css } from './color.ts';
import { canIdentify } from './cover.ts';
import { RIPPLE_SPEED, WATER_ZAP_Y, addBolt, addBurst, addRipple, shockRise, sparkCrown } from './fx.ts';
import { parryShots } from './foeshots.ts';
import { type Spec, equippedCharmCount, type Side, atkType, heldWeapon, isTwo, specOf, turnElem } from './gear.ts';
import { glyphIndex } from './glyphs.ts';
import { VOLLEY_GAP, vmLowL } from './hands.ts';
import { chillArea, chillMob, ignite } from './ground.ts';
import { say } from './lang.ts';
import { getLegend, legendOfBranch } from './legend.ts';
import { msg } from './log.ts';
import { foe, blessingLevel, canStep, hostile, seekable, shapeShift, statOf, summon } from './monsters.ts';
import { mCenter, turnDir } from './math.ts';
import { LEGEND_KINDS, monsterName } from './names.ts';
import { charmMult, passAilment, wardTake } from './charms.ts';
import { addDynamicGlyph, spawn } from './particles.ts';
import { feltFrom, impact } from './feel.ts';
import { expNeed, expOf } from './progress.ts';
import { traceAct } from './trace.ts';
import { keyedRand, look, pickVisual, visualRandom, roll } from './random.ts';
import {
  RALLY_FROM,
  REACT,
  RUNE_DEF,
  SPEED_HIT,
  traitLevel,
  TRAIT_VALUES,
  elementColor,
  traitValue,
  ELEMENT_MULTIPLIERS,
  SLEEP_MULT,
} from './runes.ts';
import { sEnv } from './sound.ts';
import {
  currentLevel,
  type Mob,
  soundState,
  adventure,
  clock,
  fight,
  currentLocation,
  hudInfo,
  player,
  beamHold,
  blaze,
  gear,
  saved,
  ui,
  vfx,
  weaponKickTime,
  bowReleaseDraw,
  punchElement,
  swingStartTime,
} from './state.ts';
import { renderStatus, makeNoise, onNoticed } from './status.ts';
import {
  CARDINAL_DIRECTIONS,
  LQ_DEEP,
  LQ_WATER,
  MAP_WIDTH,
  TILE_FLOOR,
  CELL,
  MAP_HEIGHT,
  CELL_COUNT,
  TILE_CHASM,
  TILE_WALL,
  TILE_CRYSTAL,
} from './world.ts';
import { clamp } from './rng.ts';
import { die, openCell } from './levels.ts';
import { crumble, scatter } from './debris.ts';
import { winRun } from './results.ts';
import { saveBook } from './save.ts';

type V3 = readonly [number, number, number];

/** dt 秒後に fn を呼ぶ（ゲームの時刻で数える。fight.laters） */
export function later(dt: number, fn: () => void): void {
  fight.laters.push({ t: clock.gameTimeSeconds + dt, fn });
}
/** 魔法の場を置く（同じ性質の場が近くにあれば、その場の残りの秒を延ばして中身を入れ替える。多くても14。古い物から消す） */
export function addZone(x: number, z: number, r: number, sp: Spec, dur: number, grow: boolean): void {
  const near = fight.zones.find((zn) => zn.el === sp.elem && Math.hypot(zn.x - x, zn.z - z) < Math.max(0.7, zn.r * 0.6));
  if (near) {
    near.t = Math.max(near.t, dur);
    near.sp = sp;
    return;
  }
  fight.zones.push({ x, z, r, r0: r, sp, el: sp.elem, t: dur, tick: 0, grow });
  if (fight.zones.length > 14) fight.zones.shift();
}
/** 性質の雨を降らせる（範囲と長さは特性で変わる。床に目印を出す） */
export function startRain(sp: Spec, x: number, z: number, again?: boolean): void {
  const n = 8 + 3 * (sp.aff.count || 0),
    r = 1.8 * (traitValue(sp, 'area') ?? NaN),
    span = 0.6 * (traitValue(sp, 'span') ?? NaN);
  fight.rains.push({ x, z, r, n, left: n, iv: span / n, tick: again ? 0 : 0.45, sp, follow: false, elemK: 0.25, again: !!again });
  fight.marks.push({ x, z, r, t: (again ? 0 : 0.45) + span, c: must(elementColor(sp.elem)) });
}
/**
 * 連射（VOLLEY_GAP 秒ごとに矢を撃つ。手元の連弩の矢じりから、opt.dir があればその向きへ、ほかは照準へ。少しばらつく）。
 * ばらつきは当たり外れを変えるので、撃った時に、撃った回数の鍵の乱数（keyedRand('rapid'…)）で全部の矢の分を決めておく
 */
export function castRapid(h: Side, sp: Spec, opt: { dir?: V3 | null | undefined; auto?: boolean | undefined }): void {
  const ac = traitLevel(sp, 'accuracy'),
    n = 3 + (sp.aff.count || 0),
    r = keyedRand('rapid', adventure.runSeed, ++adventure.shotSequence),
    jit = Array.from({ length: n }, () => r() - 0.5);
  for (let k = 0; k < n; k++)
    later(k * VOLLEY_GAP, () => {
      if (adventure.dead) return;
      sXbow();
      const held = heldWeapon(h),
        fr = shotFrame(h, false, 'bolt', held, n),
        base = opt.dir || fr.d,
        // 発動で勝手に撃つ時は溜めていないので、上げていない姿（描く姿と同じ）の矢じりから
        HP = xbowPoint(h, held, opt.auto ? 0 : 1, 'shot', n) ?? (opt.dir ? handPoint(h) : fr.o),
        spread = 0.045 * (1 - 0.16 * ac),
        d = turnDir(base, nth(jit, k) * spread * 2);
      fight.projs.push({
        kind: 'bolt',
        auto: !!opt.auto,
        x: HP[0],
        y: HP[1],
        z: HP[2],
        vx: d[0] * 22,
        vy: d[1] * 22,
        vz: d[2] * 22,
        t: 0,
        sp,
        bounce: sp.aff.bounce || 0,
        homing: sp.aff.homing || 0,
        hit: new Set(),
        dmg: lookup(RUNE_DEF, 'rapid').dmg,
        pierce: 0,
        keep: true,
      });
      if (k % 2 === 0) sWhoosh();
    });
}
/** 手元の剣の振りを始める（見た目だけ。両手持ちは右手の絵で描く） */
function markSwing(h: 'L' | 'R'): void {
  swingStartTime[h] = clock.gameTimeSeconds;
  if (isTwo()) swingStartTime.R = clock.gameTimeSeconds;
}
/** 剣の波（武器を振った向きに、飛ぶ刃を撃つ。大剣の払いは広く短い。素手は撃たない。cut はもう当たった生き物） */
export function fireWave(sp: Spec, dir: V3, cut?: Iterable<Mob> | null): void {
  if (sp.atk === 'bare') return;
  player.swingWave = true;
  const wide = sp.atk === 'gsweep',
    W = (wide ? 2.0 : 1.2) + 2 * nth(TRAIT_VALUES.width, traitLevel(sp, 'width')),
    n = 1 + (sp.aff.count || 0),
    HP = handPoint(sp.h || 'R'),
    dm = must(lookup(RUNE_DEF, wide ? 'gsweep' : 'blade').dmg),
    k = wide ? 0.55 : 0.65,
    v = wide ? 14 : 16;
  for (let i = 0; i < n; i++) {
    const d = turnDir(dir, (i - (n - 1) / 2) * 0.13);
    fight.projs.push({
      kind: 'bolt',
      wind: true,
      big: wide,
      wave: true,
      x: HP[0],
      y: HP[1],
      z: HP[2],
      vx: d[0] * v,
      vy: d[1] * v,
      vz: d[2] * v,
      t: 0,
      maxT: (wide ? 0.28 : 0.32) * (traitValue(sp, 'range') ?? NaN),
      sp,
      bounce: sp.aff.bounce || 0,
      homing: sp.aff.homing || 0,
      hit: new Set(cut || []),
      dmg: [Math.max(1, Math.round(nth(dm, 0) * k)), Math.max(1, Math.round(nth(dm, 1) * k))],
      pierce: wide ? 6 : 4,
      keep: true,
      cw: W,
      rad: Math.max(0, W / 2 - 0.56),
    });
  }
}
/** 当たった時の見た目と音（効きが弱い 0.25 以下は灰色の火花と鈍い音、強い 1.5 以上は性質の色の火花と鋭い音、間は叩く音と、性質があれば小さな火花。quiet なら音を出さず火花を減らす） */
export function hitFeedback(m: Mob, mult: number, el: string | null | undefined, quiet?: boolean): void {
  const cy = m.y + 0.6 * m.ty.scale,
    c = elementColor(el);
  if (mult <= 0.25) {
    look(() => {
      for (let q = 0; q < 9; q++) {
        const a = visualRandom() * 6.28;
        spawn(
          m.x,
          cy,
          m.z,
          Math.cos(a) * 2.2,
          0.6 + visualRandom(),
          Math.sin(a) * 2.2,
          0.45,
          glyphIndex(pickVisual(['x', '.', "'"])),
          0.12,
          0.45,
          0.45,
          0.5,
          0,
        );
      }
    });
    if (!quiet) sDull(m.x, m.z);
    return;
  }
  if (mult >= 1.5) {
    look(() => {
      for (let q = 0; q < (quiet ? 6 : 18); q++) {
        const a = visualRandom() * 6.28;
        spawn(
          m.x,
          cy,
          m.z,
          Math.cos(a) * 3,
          0.8 + visualRandom() * 2,
          Math.sin(a) * 3,
          0.6 + visualRandom() * 0.4,
          glyphIndex(pickVisual(['*', '+', '#', '%'])),
          0.2,
          nth(must(c), 0) * 3,
          nth(must(c), 1) * 3,
          nth(must(c), 2) * 3,
          0,
        );
      }
    });
    m.hitT = 0.35;
    if (sndReady() && !quiet) {
      const t = must(soundState.ctx).currentTime;
      sEnv(sNoise(t, 0.25, 'highpass', 2400, 0.8, sOut(m.x, m.z, 0.35)), t, 0.003, 0.22);
    }
  } else if (el) {
    look(() => {
      for (let q = 0; q < 6; q++) {
        const a = visualRandom() * 6.28;
        spawn(
          m.x,
          cy,
          m.z,
          Math.cos(a) * 1.4,
          0.5 + visualRandom(),
          Math.sin(a) * 1.4,
          0.5,
          glyphIndex(pickVisual(['*', '.'])),
          0.14,
          nth(must(c), 0) * 2.2,
          nth(must(c), 1) * 2.2,
          nth(must(c), 2) * 2.2,
          0,
        );
      }
    });
  }
}
/** 溜めを崩すのに要る傷：ふつうは 6 か最大体力の2割の小さい方。大きい技（叩き潰し・突進・炎の息）は最大体力の3割 */
const breakAt = (m: Mob): number => {
  const max = m.maxHp || 99;
  return m.act?.mv.big ? max * 0.3 : Math.min(6, max * 0.2);
};
/** 攻撃の種類ごとの、押し返す強さ（表に無い物は 0.6） */
const PUSH: Partial<Record<string, number>> = {
  blade: 1.0,
  gsweep: 1.5,
  gwave: 1.5,
  bolt: 0.45,
  rapid: 0.35,
  rshot: 0.7,
  bpower: 1.2,
  rain: 0.15,
  orb: 0.75,
  star: 1.0,
  mmoon: 0.9,
  beam: 0.12,
  bare: 0.6,
};
/** 当たった生き物のひるみと吹き飛び（主・住む所のある物・きのこ・深みの主は吹き飛ばない）。溜めを崩す（当たりの間と火花は impact） */
export function hitReact(m: Mob, n: number): void {
  const ty = m.ty,
    boss = ty.boss || m.key === 'lord' || m.key === 'final';
  m.flinchUntil = clock.gameTimeSeconds + Math.min(0.26, 0.08 + n * 0.015);
  if (!boss && !ty.habitat && !['shroom', 'kraken', 'deepkraken'].includes(ty.form)) {
    const heavy = ['O', 'T', 'Y', 'B', 'D', 'X'].includes(m.key) || ty.beast || ty.heavy ? 2.5 : 1,
      w = Math.max(0.3, (ty.scale || 1) * (ty.scale || 1) * heavy),
      v = Math.min(6, (n * 0.9) / w);
    const ak = PUSH[m.lastAtk ?? ''] ?? 0.6,
      vv = v * 0.5 * ak * (m.lastKnock || 1),
      src = m.lastAtk === 'orb' && fight.hitSrcPoint ? fight.hitSrcPoint : [player.x, player.z];
    if (vv > 0.3) {
      const dx = m.x - nth(src, 0),
        dz = m.z - nth(src, 1),
        d = Math.hypot(dx, dz) || 1;
      m.kx = (m.kx || 0) + (dx / d) * vv;
      m.kz = (m.kz || 0) + (dz / d) * vv;
      m.st = m.st || {};
    }
  }
  if (((m.wind ?? NaN) > 0 || (m.charge ?? 0) > 0) && !boss && n >= breakAt(m)) {
    m.wind = 0;
    m.charge = 0;
    m.atkCd = Math.max(m.atkCd || 0, 0.8);
    const cy = m.y + 1.2 * (ty.scale || 1);
    look(() => {
      for (let q = 0; q < 8; q++) {
        const a = visualRandom() * 6.28;
        spawn(
          m.x,
          cy,
          m.z,
          Math.cos(a) * 1.6,
          0.4 + visualRandom(),
          Math.sin(a) * 1.6,
          0.35,
          glyphIndex(pickVisual(['!', "'", '.'])),
          0.14,
          2.4,
          1.4,
          0.6,
          0,
        );
      }
    });
  }
}
/** 生き物が水（浅い・深い）の中にいるか */
export const inWater = (m: Mob): boolean => {
  const l = currentLevel().liquid[m.cz * MAP_WIDTH + m.cx];
  return l === LQ_WATER || l === LQ_DEEP;
};
/** 2つの生き物の体の間に、稲妻の線を引く（style の既定は雷） */
export function zapLine(a: Mob, b: Mob, c: readonly number[], style?: string): void {
  addBolt([a.x, a.y + 0.6 * a.ty.scale, a.z], [b.x, b.y + 0.6 * b.ty.scale, b.z], c, style || 'thunder');
}
/** 一番近い敵（r より近く、skip に無い物。fy を渡せば、その高さから体の真ん中を見通せる物だけ） */
export function nearestFoe(x: number, z: number, r: number, skip: Set<Mob>, fy?: number): Mob | null {
  let b = null,
    bd = r;
  for (const o of currentLocation.monsters) {
    if (!seekable(o) || skip.has(o)) continue;
    const d = Math.hypot(o.x - x, o.z - z);
    if (d < bd && (fy === undefined || losClear(x, fy, z, ...mCenter(o)))) {
      bd = d;
      b = o;
    }
  }
  return b;
}
/** 冷気が弾ける（まわりを冷やし、中の生き物を4秒冷えさせる。輪の形の粒） */
export function coldSnap(x: number, z: number, r: number): void {
  chillArea(x, z, r);
  for (const m of currentLocation.monsters) {
    if (m.dead || m.ty.critter) continue;
    if (Math.hypot(m.x - x, m.z - z) < r + 0.3 * m.ty.scale) {
      chillMob(m.st || (m.st = {}), 4);
    }
  }
  look(() => {
    for (let q = 0; q < 28; q++) {
      const a = (q / 28) * Math.PI * 2;
      spawn(
        x + Math.cos(a) * r * 0.9,
        0.15,
        z + Math.sin(a) * r * 0.9,
        Math.cos(a) * 0.6,
        0.4,
        Math.sin(a) * 0.6,
        0.6,
        glyphIndex(pickVisual(['*', '.', '+'])),
        0.14,
        1.2,
        1.7,
        2.2,
        0,
      );
    }
  });
}
/** 立ち直りで、当てた傷のうち、体力に戻る割合 */
const RALLY = 0.3;
/**
 * 立ち直り：受けた傷の取り戻せる分（player.rally）を、当てた傷の RALLY 倍だけ取り戻す（倒せば多く）。少し前に自分が当てた生き物だけ。
 * 取り戻した分は、生き物の体から手元へ飛ぶ光の粒（fight.rallyMotes）になる
 */
export function rallyOnHit(m: Mob, n: number, how: string): void {
  if (!((player.rally ?? NaN) > 0) || !RALLY_FROM.has(how) || m.ty.critter || !(clock.gameTimeSeconds - (m.playerT || -99) < 1.2)) return;
  const mn = equippedCharmCount('mend');
  let gain = Math.min(must(player.rally), n * RALLY * (1 + 0.5 * mn));
  const kill = (m.hp ?? NaN) <= 0;
  if (kill) gain = Math.min(must(player.rally), gain + 3 + 2 * mn + 3 * blessingLevel('devour'));
  if (gain <= 0.05) return;
  player.rally = must(player.rally) - gain;
  const sc = m.ty.scale || 1,
    k = kill ? Math.min(16, 6 + Math.round(gain * 2)) : Math.min(5, 1 + Math.round(gain)),
    per = gain / k,
    src = kill && m.form ? m.form : null;
  for (let q = 0; q < k; q++) {
    let x = m.x,
      y = m.y + 0.6 * sc,
      z = m.z;
    if (src) {
      const p = nth(src, Math.floor(visualRandom() * src.length)),
        cy = Math.cos(m.yaw),
        sy = Math.sin(m.yaw);
      x = m.x + (p.x * cy + p.z * sy) * sc;
      y = m.y + p.y * sc;
      z = m.z + (-p.x * sy + p.z * cy) * sc;
    }
    fight.rallyMotes.push({
      x0: x,
      y0: y,
      z0: z,
      t: -q * 0.03,
      dur: 0.38 + visualRandom() * 0.12,
      amt: per,
      c: m.ty.col || [1, 0.9, 0.7],
      wob: visualRandom() * 6.28,
    });
  }
}
/**
 * 命の一歩を dt 秒進める：振った線の残りを減らし、立ち直りを進め、体力の表示を描き直し、傷の光りを薄める。
 * 0.5秒ごとに、火の中にいるプレイヤーと生き物（小さな生き物・溶岩に住む物・飛ぶ物は除く）が焼ける
 */
export function updateLife(dt: number): void {
  if (adventure.dead) return;
  player.swing = Math.max(0, (player.swing || 0) - dt);
  updateRally(dt);
  if (Math.round(player.hp) !== adventure.hpShown) {
    adventure.hpShown = Math.round(player.hp);
    renderStatus();
  }
  vfx.hurtFlash = Math.max(0, vfx.hurtFlash - dt * 1.6);
  if (vfx.hurtFlash <= 0) vfx.hurtX = vfx.hurtY = 0;
  // fire hurts whoever stands in it
  const pc = Math.floor(player.z / CELL) * MAP_WIDTH + Math.floor(player.x / CELL);
  // プレイヤーは、火の中に続けて 0.5 秒いるごとに傷を受ける（駆け抜ける間は受けない）
  player.burnT = (blaze.fire[pc] ?? NaN) > 0.1 ? (player.burnT ?? 0) + dt : 0;
  if (player.burnT > 0.5) {
    player.burnT = 0;
    if (burning(currentLevel().lanterns) !== 'ash') hurtPlayer(1, '炎');
  }
  player.fireT = (player.fireT || 0) + dt;
  if (player.fireT > 0.5) {
    player.fireT = 0;
    for (const m of currentLocation.monsters) {
      if (m.dead || m.ty.critter || fireproof(m)) continue;
      const ci = m.cz * MAP_WIDTH + m.cx;
      if ((blaze.fire[ci] ?? NaN) > 0.1 && !m.ty.flier) damageMonster(m, 3, 'fire');
    }
  }
}
/**
 * 立ち直りを dt 秒進める：しばらく傷を受けなければ、取り戻せる分が消えていく。光の粒は手元へ飛び、着いたら体力を戻す（音は間をあけて鳴らす）。
 * 取り戻せる分か光りが変わった時だけ、状態の表示を描き直す
 */
export function updateRally(dt: number): void {
  if (adventure.dead) return;
  if ((player.rally ?? NaN) > 0 && clock.gameTimeSeconds - (player.lastHurt || -99) > 0.6) {
    player.rally = Math.max(0, (player.rally ?? NaN) - dt * (player.rallyRate || 2));
  }
  const tx = player.x,
    ty = player.eye - 0.35,
    tz = player.z;
  for (const p of fight.rallyMotes) {
    p.t += dt;
    if (p.t < 0) continue;
    const f = Math.min(1, p.t / p.dur),
      e = f * f * (3 - 2 * f),
      arc = Math.sin(f * Math.PI) * 0.35;
    const x = p.x0 + (tx - p.x0) * e + Math.cos(p.wob) * arc * 0.4,
      y = p.y0 + (ty - p.y0) * e + arc,
      z = p.z0 + (tz - p.z0) * e + Math.sin(p.wob) * arc * 0.4,
      b = 1.6 + 1.2 * f;
    addDynamicGlyph(
      x,
      y,
      z,
      glyphIndex(f < 0.5 ? '*' : '.'),
      0.12,
      (nth(p.c, 0) * 0.5 + 0.6) * b,
      (nth(p.c, 1) * 0.5 + 0.55) * b,
      (nth(p.c, 2) * 0.5 + 0.4) * b,
      0,
      0,
    );
    if (f >= 1 && !p.done) {
      p.done = true;
      player.hp = Math.min(adventure.maxHp, player.hp + p.amt);
      vfx.hpFlash = 0.35;
      if (sndReady() && clock.gameTimeSeconds - fight.rallyChime > 0.12) {
        fight.rallyChime = clock.gameTimeSeconds;
        sHeal(player.x, player.z, true);
      }
    }
  }
  fight.rallyMotes = fight.rallyMotes.filter((p) => !p.done);
  vfx.hpFlash = Math.max(0, vfx.hpFlash - dt);
  const rs = Math.round((player.rally || 0) * 4) + (vfx.hpFlash > 0 ? 1000 : 0);
  if (rs !== hudInfo.rallyShown) {
    hudInfo.rallyShown = rs;
    renderStatus();
  }
}
/** 主が倒れた所に、主の祭壇を置く（主だけ。王の影・小さな生き物・穏やかな物・的は置かない。近くの空いた床へずらす） */
export function dropRune(m: Mob): void {
  if (m.ty.critter || m.ty.peaceful || m.ty.dummy) return;
  const lord = m.key === 'lord' || m.ty.lord;
  if (m.key === 'final') return;
  if (!lord) return;
  const origin = m.cz * MAP_WIDTH + m.cx;
  let at = origin;
  for (const d of [-1, MAP_WIDTH, -MAP_WIDTH, 1, MAP_WIDTH + 1, -MAP_WIDTH - 1])
    if (
      currentLevel().tile[at + d] === TILE_FLOOR &&
      !currentLevel().liquid[at + d] &&
      !currentLevel().items.some((o) => o.i === at + d && !o.taken)
    ) {
      at += d;
      break;
    }
  const i = openCell(at, origin);
  placeAltar(i, 'lordaltar' + clock.gameTimeSeconds, {
    lord: true,
    born: clock.gameTimeSeconds,
    ...(i === at ? {} : { altarSeedCell: at }),
  });
  look(() => {
    for (let q = 0; q < 14; q++) {
      const a = visualRandom() * 6.28;
      spawn(m.x, 0.6, m.z, Math.cos(a) * 1.2, 0.6 + visualRandom(), Math.sin(a) * 1.2, 0.8, glyphIndex('.'), 0.12, 1.6, 1.4, 2.2, 0);
    }
  });
}
/** 支道の主が倒れた時：主を倒した記録、枠を開ける台、まだ持っていない伝説の物（光の粒と音と伝言） */
export function lordFell(m: Mob): void {
  if (m.key !== 'lord' || !currentLocation.branch) return;
  adventure.runState.lordsDone.add(currentLocation.branch.key);
  {
    const origin = m.cz * MAP_WIDTH + m.cx;
    let si = origin;
    for (const d of [1, -1, MAP_WIDTH, -MAP_WIDTH])
      if (currentLevel().tile[si + d] === TILE_FLOOR && !currentLevel().liquid[si + d]) {
        si += d;
        break;
      }
    const i = openCell(si, origin);
    currentLevel().items.push({ i, kind: 'slot', taken: false, born: clock.gameTimeSeconds, ...(i === si ? {} : { altarSeedCell: si }) });
  }
  const k = legendOfBranch(currentLocation.branch.key),
    L = getLegend();
  if (k && L && !L.have.has(k)) {
    currentLevel().items.push({
      i: openCell(m.cz * MAP_WIDTH + m.cx),
      kind: 'legend',
      legend: k,
      taken: false,
      born: clock.gameTimeSeconds,
    });
    const c = lookup(LEGEND_KINDS, k).col;
    look(() => {
      for (let q = 0; q < 60; q++) {
        const a = visualRandom() * 6.28;
        spawn(
          m.x,
          0.8 + visualRandom() * 1.5,
          m.z,
          Math.cos(a) * 2.2,
          0.5 + visualRandom() * 2.4,
          Math.sin(a) * 2.2,
          1.2 + visualRandom(),
          glyphIndex(pickVisual(['*', '+', '.', "'"])),
          0.2,
          c[0] * 3,
          c[1] * 3,
          c[2] * 3,
          0,
        );
      }
    });
    sChime(m.x, m.z, 0.6);
    setTimeout(() => sChime(m.x, m.z, 0.5), 300);
    msg(
      say`<b style="color:${css(c)}">${lookup(LEGEND_KINDS, k).ch}</b>${monsterName(m)}が崩れ落ちた。その胸の奥から、ひとつの光がこぼれ落ちた。`,
    );
  }
}
/** 経験を得る（溜まればレベルが上がり、上がった数だけ選ぶ機会が増える。上がった時は音と光の輪） */
export function gainExp(e: number): void {
  if (!(e > 0) || adventure.dead) return;
  adventure.progress.exp += e;
  let up = 0;
  while (adventure.progress.exp >= expNeed(adventure.progress.n)) {
    adventure.progress.exp -= expNeed(adventure.progress.n);
    adventure.progress.n++;
    adventure.progress.pending++;
    up++;
  }
  renderStatus();
  if (up) {
    sLevelUp();
    look(() => {
      for (let q = 0; q < 40; q++) {
        const a = visualRandom() * 6.28,
          r = 1.6 + visualRandom();
        spawn(
          player.x + Math.cos(a) * r,
          0.4 + visualRandom() * 1.6,
          player.z + Math.sin(a) * r,
          -Math.cos(a) * r * 2.2,
          0.2,
          -Math.sin(a) * r * 2.2,
          0.45,
          glyphIndex(pickVisual(['*', '+', '.'])),
          0.14,
          2.6,
          2.3,
          1.5,
          0,
        );
      }
    });
  }
}
/** 術を放つ時の指定（溜めた秒 hold・詠唱したか chanted・向き dir（無ければ照準へ）・発動のルーンで勝手に放ったか auto） */
export interface CastOpt {
  hold?: number;
  chanted?: boolean;
  dir?: V3 | null | undefined;
  auto?: boolean;
}
/** 色の3つの数に k を掛けた物（粒子の色に広げて渡す） */
type Col3 = [number, number, number];
/**
 * 手 h の術を放つ（武器の種類ごと：剣・素手・大剣の払いは近くを切る、突進、大剣の波、矢、星屑の矢、月、雨と星、連射、ほかは矢・玉・光線）。
 * 立ち直りの秒を付け、次に放つ性質を回す
 */
export function castNow(h: Side, opt?: CastOpt): void {
  opt = opt || {};
  const sp = specOf(h);
  if (blessingLevel('charge') && (opt.hold || 0) > 0.35) sp.powK = blessingLevel('charge') >= 2 ? 1.5 : 1.3;
  weaponKickTime[h] = clock.gameTimeSeconds;
  // 放った時の掲げた割合（両手の杖を左手で溜めた時は、少しだけ掲げていた：lowL）
  bowReleaseDraw[h] = opt.chanted ? (h === 'L' ? vmLowL(heldWeapon(h)) : 1) : 0.15;
  if (isTwo()) {
    weaponKickTime.R = clock.gameTimeSeconds;
    bowReleaseDraw.R = bowReleaseDraw[h];
  }
  if (sp.atk !== 'beam') turnElem(h);
  // 弓と小杖は、向きを決めて撃つ時も、構えた矢じり・先の玉から放つ
  const held = heldWeapon(h),
    fr = shotFrame(h, !!opt.chanted, specOf(h).atk, held),
    dir = opt.dir || fr.d,
    HP = opt.dir ? (bowShotPoint(held) ?? wandPoint(h, held, opt.chanted ? 1 : 0) ?? handPoint(h)) : fr.o;
  if (!opt.auto) player.recover = Math.max(player.recover || 0, (sp.atk === 'bare' ? 0.5 : lookup(RUNE_DEF, must(sp.atk)).rec) ?? NaN);
  {
    // 最期の跡に残す攻撃の筋（剣は近くまで、ほかは 8 m 先まで）
    const [ax, , az] = opt.dir || viewDir(),
      far = sp.atk === 'blade' || sp.atk === 'bare' || sp.atk === 'gsweep' ? 2.2 : 8;
    traceAct('swing', player.x, player.z, player.x + ax * far, player.z + az * far, elementColor(sp.elem));
  }
  if (sp.atk === 'blade' || sp.atk === 'bare') {
    meleeCast(sp, opt.dir || viewDir());
    return;
  }
  if (sp.atk === 'dash') {
    dashCast(sp, opt.dir || viewDir(), !!opt.auto);
    return;
  }
  if (sp.atk === 'gsweep') {
    meleeCast(sp, opt.dir || viewDir());
    return;
  }
  if (sp.atk === 'gwave') {
    castSound(sp);
    makeNoise(player.x, player.z, 6, 0.4);
    const n = 1 + (sp.aff.count || 0),
      dmg = lookup(RUNE_DEF, 'gwave').dmg;
    for (let k = 0; k < n; k++) {
      const d = turnDir(dir, (k - (n - 1) / 2) * 0.14);
      fight.projs.push({
        kind: 'bolt',
        wind: true,
        big: true,
        wave: true,
        cw: 2.6,
        rad: 0.74,
        x: HP[0],
        y: HP[1],
        z: HP[2],
        vx: d[0] * 10,
        vy: d[1] * 10,
        vz: d[2] * 10,
        accel: 30,
        vmax: 26,
        t: 0,
        maxT: 1.0,
        sp,
        bounce: 0,
        homing: 0,
        hit: new Set(),
        dmg,
        dmgK: 1,
        pierce: 6,
        keep: true,
      });
    }
    sWhoosh();
    return;
  }
  if (sp.atk === 'bpower' || sp.atk === 'rshot') {
    castSound(sp);
    makeNoise(player.x, player.z, 5, 0.3);
    const n = 1 + (sp.aff.count || 0),
      pw = sp.atk === 'bpower',
      v = (pw ? 28 : 24) * (traitValue(sp, 'speed') ?? NaN);
    for (let k = 0; k < n; k++) {
      const d = turnDir(dir, (k - (n - 1) / 2) * 0.1);
      fight.projs.push({
        kind: 'bolt',
        auto: !!opt.auto,
        x: HP[0],
        y: HP[1],
        z: HP[2],
        vx: d[0] * v,
        vy: d[1] * v,
        vz: d[2] * v,
        t: 0,
        sp,
        bounce: sp.aff.bounce || 0,
        homing: sp.aff.homing || 0,
        hit: new Set(),
        dmg: lookup(RUNE_DEF, sp.atk).dmg,
        ...(pw ? { pierce: 2 + nth([0, 1, 1, 2, 3, 3], traitLevel(sp, 'pierce')), keep: true } : {}),
      });
    }
    return;
  }
  if (sp.atk === 'mshot') {
    castSound(sp);
    const n = 1 + (sp.aff.count || 0);
    for (let k = 0; k < n; k++) {
      const d = turnDir(dir, (k - (n - 1) / 2) * 0.1);
      fight.projs.push({
        kind: 'bolt',
        x: HP[0],
        y: HP[1],
        z: HP[2],
        vx: d[0] * 18,
        vy: d[1] * 18,
        vz: d[2] * 18,
        t: 0,
        sp,
        bounce: sp.aff.bounce || 0,
        homing: sp.aff.homing || 0,
        hit: new Set(),
        dmg: lookup(RUNE_DEF, 'mshot').dmg,
        pierce: 0,
      });
    }
    return;
  }
  if (sp.atk === 'mmoon') {
    castSound(sp);
    makeNoise(player.x, player.z, 6, 0.4);
    const k = clamp((opt.hold || 0) / (2 * (traitValue(sp, 'charge') ?? NaN)), 0, 1),
      f = 1 + k * 2 * (traitValue(sp, 'size') ?? NaN),
      n = 1 + (sp.aff.count || 0);
    for (let i = 0; i < n; i++) {
      const d = turnDir(dir, (i - (n - 1) / 2) * 0.2);
      fight.projs.push({
        kind: 'orb',
        noGrav: true,
        moon: f,
        x: HP[0],
        y: HP[1],
        z: HP[2],
        vx: d[0] * 9,
        vy: d[1] * 9,
        vz: d[2] * 9,
        t: 0,
        sp,
        bounce: 0,
        homing: 0,
        hit: new Set(),
        tide: traitLevel(sp, 'pull'),
      });
    }
    return;
  }
  if (sp.atk === 'rain' || sp.atk === 'star') {
    castSound(sp);
    makeNoise(player.x, player.z, 5, 0.3);
    const tp = opt.dir ? groundPoint(handPoint(h), opt.dir, 16) : starPoint();
    if (sp.atk === 'rain') startRain(sp, tp[0], tp[1]);
    else {
      castStar(sp, tp[0], tp[1]);
      // 隕鉄の小杖は、先の欠片から火花が1つ空へ上がる（見た目だけ）。マウスやタッチで離した時は段の外で撃つので、look は今の並びのまま引く
      const p = wandPoint(h, held, opt.chanted ? 1 : 0),
        c = must(elementColor(sp.elem));
      if (p)
        look(() =>
          spawn(
            p[0],
            p[1],
            p[2],
            (visualRandom() - 0.5) * 0.3,
            6 + visualRandom() * 1.5,
            (visualRandom() - 0.5) * 0.3,
            0.5,
            glyphIndex('*'),
            0.08,
            nth(c, 0) * 3,
            nth(c, 1) * 3,
            nth(c, 2) * 3,
            0,
          ),
        );
    }
    return;
  }
  if (sp.atk === 'rapid') {
    castSound(sp);
    makeNoise(player.x, player.z, 5, 0.3);
    castRapid(h, sp, opt);
    return;
  }
  castSound(sp);
  makeNoise(player.x, player.z, 5, 0.3);
  if (sp.atk === 'bolt') {
    const n = 1 + (sp.aff.count || 0);
    for (let k = 0; k < n; k++) {
      const off = (k - (n - 1) / 2) * 0.11,
        d = turnDir(dir, off);
      const v = 20 * (traitValue(sp, 'speed') ?? NaN);
      fight.projs.push({
        kind: 'bolt',
        auto: !!opt.auto,
        x: HP[0],
        y: HP[1],
        z: HP[2],
        vx: d[0] * v,
        vy: d[1] * v,
        vz: d[2] * v,
        t: 0,
        sp,
        bounce: sp.aff.bounce || 0,
        homing: sp.aff.homing || 0,
        hit: new Set(),
      });
    }
  } else if (sp.atk === 'orb') {
    const n = 1 + (sp.aff.count || 0);
    for (let k = 0; k < n; k++) {
      const off = (k - (n - 1) / 2) * 0.16,
        d = turnDir(dir, off);
      const v = 12 * (traitValue(sp, 'speed') ?? NaN);
      fight.projs.push({
        kind: 'orb',
        auto: !!opt.auto,
        x: HP[0],
        y: HP[1],
        z: HP[2],
        vx: d[0] * v,
        vy: d[1] * v + 2.6,
        vz: d[2] * v,
        t: 0,
        sp,
        bounce: sp.aff.bounce || 0,
        homing: sp.aff.homing || 0,
        hit: new Set(),
      });
    }
  } else if (sp.atk === 'beam') {
    // 撃ち続ける記録を先に入れる（籠手は、撃っている姿の手のひらから撃つ：gauntPoint）
    fight.beamRun = { h, at: clock.gameTimeSeconds, t: opt.auto ? 0.5 : 1.5, tick: 0.15, auto: !!opt.auto, dir: opt.dir || null };
    fireBeam(h, opt.dir || null, opt.dir ? HP : null, !!opt.auto);
    if (!opt.auto) player.recover = Math.max(player.recover || 0, 1.6);
  }
}
/** 突進（向き dir に素早く進み、触れた物を切る。止まった所から突きを撃つ。特性で残像が後から切る） */
export function dashCast(sp: Spec, dir: V3, auto: boolean): void {
  const hx = dir[0],
    hz = dir[2],
    l = Math.hypot(hx, hz) || 1,
    dist = 3 + nth(TRAIT_VALUES.stride, traitLevel(sp, 'stride')),
    dur = 0.2,
    x0 = player.x,
    z0 = player.z,
    af = nth(TRAIT_VALUES.after, traitLevel(sp, 'after'));
  player.swing = 0.22;
  player.swingCol = elementColor(sp.elem);
  markSwing(sp.h || 'R');
  sWhoosh();
  player.lunge = { t: 0, dur, dx: hx / l, dz: hz / l, sp: dist / dur, cut: { sp, hit: new Set(), w: 1.0, dK: 1, link: false } };
  if (!auto) player.recover = (lookup(RUNE_DEF, 'dash').rec ?? NaN) * nth(TRAIT_VALUES.link, traitLevel(sp, 'link'));
  later(dur, () => {
    const HP = handPoint(sp.h || 'R'),
      d = viewDir(),
      dm = must(lookup(RUNE_DEF, 'dash').dmg),
      n = 1 + (sp.aff.count || 0);
    for (let i = 0; i < n; i++) {
      const dd = turnDir(d, (i - (n - 1) / 2) * 0.1);
      fight.projs.push({
        kind: 'bolt',
        wind: true,
        x: HP[0],
        y: HP[1],
        z: HP[2],
        vx: dd[0] * 22,
        vy: dd[1] * 22,
        vz: dd[2] * 22,
        t: 0,
        maxT: 0.36 * (traitValue(sp, 'range') ?? NaN),
        sp,
        bounce: 0,
        homing: 0,
        hit: new Set(player.lunge ? player.lunge.cut.hit : []),
        dmg: [Math.max(1, Math.round(nth(dm, 0) * 0.7)), Math.max(1, Math.round(nth(dm, 1) * 0.7))],
        pierce: 2,
        keep: true,
        rad: 0.05,
        thrust: true,
      });
    }
  });
  if (af) {
    later(dur, () => {
      const x1 = player.x,
        z1 = player.z;
      for (let i = 0; i < af; i++) {
        const f = (i + 1) / (af + 1),
          ax = x0 + (x1 - x0) * f,
          az = z0 + (z1 - z0) * f;
        look(() => {
          for (let q = 0; q < 8; q++)
            spawn(
              ax + (visualRandom() - 0.5) * 0.4,
              0.6 + visualRandom() * 1.0,
              az + (visualRandom() - 0.5) * 0.4,
              0,
              0.1,
              0,
              0.5,
              glyphIndex(pickVisual([')', '(', '|'])),
              0.16,
              // oxlint-disable-next-line typescript/consistent-type-assertions -- 性質の色は3つの数（そのまま広げて渡す）
              ...(must(elementColor(sp.elem)).map((v) => v * 1.6) as Col3),
              0,
            );
        });
        later(0.35, () => {
          for (const m of currentLocation.monsters) {
            if (!hittable(m)) continue;
            if (Math.hypot(m.x - ax, m.z - az) < 1.0 + 0.3 * m.ty.scale) {
              m.playerT = clock.gameTimeSeconds;
              applyHit(
                m,
                Math.max(
                  1,
                  Math.round(roll(nth(must(lookup(RUNE_DEF, 'dash').dmg), 0), nth(must(lookup(RUNE_DEF, 'dash').dmg), 1)) * 0.55),
                ),
                sp,
                true,
              );
            }
          }
        });
      }
    });
  }
}
/** 突進の間、触れた生き物を切る（一度ずつ） */
export function dashCuts(): void {
  const L = player.lunge;
  if (!L) return;
  const c = L.cut;
  const dm = must(lookup(RUNE_DEF, 'dash').dmg);
  for (const m of currentLocation.monsters) {
    if (!hittable(m) || c.hit.has(m)) continue;
    if (Math.hypot(m.x - player.x, m.z - player.z) < c.w + 0.35 * m.ty.scale) {
      c.hit.add(m);
      m.playerT = clock.gameTimeSeconds;
      applyHit(m, Math.max(1, Math.round(roll(nth(dm, 0), nth(dm, 1)) * c.dK)), c.sp);
      if (c.link) player.recover = Math.min(player.recover || 0, 0.05);
    }
  }
}
/**
 * 星を落とす（床に目印を出し、少し遅れて落ちて弾ける。数の分だけまわりにも。引き寄せの特性で、落ちる前に生き物を寄せる）。
 * まわりの柱の位置は、撃った回数の鍵の乱数（keyedRand('star'…)）で決める
 */
export function castStar(sp: Spec, x: number, z: number): void {
  const pl = traitLevel(sp, 'pull'),
    sz = traitValue(sp, 'size'),
    delay = 0.6 * (traitValue(sp, 'fall') ?? NaN),
    pts: [number, number][] = [[x, z]],
    r = keyedRand('star', adventure.runSeed, ++adventure.shotSequence);
  const extra = sp.aff.count || 0;
  for (let i = 0; i < extra; i++) {
    const a = r() * 6.28;
    pts.push([x + Math.cos(a) * 1.6, z + Math.sin(a) * 1.6]);
  }
  pts.forEach(([px, pz], i) => {
    const dl = delay + i * 0.18;
    fight.marks.push({ x: px, z: pz, r: must(sz), t: dl, c: must(elementColor(sp.elem)), star: true });
    if (pl && i === 0)
      later(dl * 0.35, () => {
        const R = nth(TRAIT_VALUES.pull, pl);
        for (const m of currentLocation.monsters) {
          if (!hittable(m) || m.ty.boss || m.key === 'lord' || m.key === 'final' || m.ty.habitat) continue;
          const ax = px - m.x,
            az = pz - m.z,
            dd = Math.hypot(ax, az);
          if (dd > R || dd < 0.3) continue;
          const v = (2 + pl * 0.8) / Math.max(0.6, m.ty.scale || 1);
          m.kx = (m.kx || 0) + (ax / dd) * v;
          m.kz = (m.kz || 0) + (az / dd) * v;
          m.st = m.st || {};
        }
      });
    later(dl, () => {
      const c = elementColor(sp.elem);
      look(() => {
        for (let y = 0; y < 7; y += 0.35)
          spawn(
            px + (visualRandom() - 0.5) * 0.2,
            y,
            pz + (visualRandom() - 0.5) * 0.2,
            0,
            -2,
            0,
            0.4,
            glyphIndex(pickVisual(['|', '*', '+'])),
            0.2,
            nth(must(c), 0) * 3,
            nth(must(c), 1) * 3,
            nth(must(c), 2) * 3,
            3,
          );
      });
      addBurst([px, 0.5, pz], sz ?? 1.4, must(c), '*+');
      orbBurst(px, 0.2, pz, sp, { dmg: 1.25 * Math.sqrt(sz ?? NaN), rad: sz });
      vfx.shake = Math.max(vfx.shake, 0.1);
    });
  });
}
/**
 * 近くを切る（剣・素手・大剣の払い）：手の届く所で、照準からの角度の小さい順に、数の分だけ切る。剣の波を撃ち、
 * 性質を足もとに落とす
 */
export function meleeCast(sp: Spec, dir: V3): void {
  // 素手は振った線の弧を描かず、弧の欄（両手で1つ）にも触らない（もう片方の手の剣の弧を消さないため）。
  // 衝撃波の色は次の性質に切り替わる前のものを使う。
  if (sp.atk === 'bare') punchElement[sp.h || 'R'] = sp.elem;
  else {
    player.swingWave = false;
    player.swing = 0.22;
    player.swingCol = elementColor(sp.elem);
  }
  markSwing(sp.h || 'R');
  sWhoosh();
  const MD = lookup(RUNE_DEF, sp.atk === 'bare' ? 'blade' : must(sp.atk)),
    [vx, vy, vz] = dir,
    [ox, oy, oz] = aimOrigin(),
    reach = MD.reach || 2.2,
    maxT = 1 + (sp.aff.count || 0) + (sp.atk === 'gsweep' ? 2 : 0),
    cands: [number, Mob][] = [];
  for (const m of currentLocation.monsters) {
    if (!hittable(m)) continue;
    if (m.ty.habitat === 'deep' && (m.rise || 0) < 0.3) continue;
    if (m.ty.habitat === 'bog' && (m.rise || 0) < 0.3) continue;
    const sc = m.ty.scale,
      cy = m.hidden ? m.y + 1.3 : m.y + (m.ty.flier ? 0 : 0.6 * sc),
      ax = m.x - ox,
      ay = cy - oy,
      az = m.z - oz,
      d = Math.hypot(ax, ay, az);
    if (Math.hypot(m.x - player.x, m.z - player.z) > reach + 0.35 * sc) continue;
    const ang = Math.acos(clamp((ax * vx + ay * vy + az * vz) / Math.max(d, 1e-3), -1, 1)),
      tol = (MD.arc || 0.42) + (maxT > 1 ? 0.25 : 0) + Math.atan2(0.5 * sc, Math.max(d, 0.5));
    if (ang <= tol) cands.push([ang, m]);
  }
  cands.sort((a, b) => a[0] - b[0]);
  const dm = sp.atk === 'bare' ? [1, 2] : MD.dmg;
  for (const [, m] of cands.slice(0, maxT)) applyHit(m, Math.round(roll(nth(must(dm), 0), nth(must(dm), 1))), sp);
  parryShots(sp, dir, reach, MD.arc || 0.42);
  fireWave(sp, dir, new Set(cands.slice(0, maxT).map((c) => c[1])));
  if (sp.elem) {
    const fx = player.x + vx * 1.5,
      fz = player.z + vz * 1.5,
      ci = Math.floor(fz / CELL) * MAP_WIDTH + Math.floor(fx / CELL);
    if (sp.elem !== 'fire' || doorBlock(ci) || (blaze.fuel[ci] ?? NaN) > 0) landElem(sp, fx, 0.3, fz, ci);
  }
}
/**
 * 光線を撃つ（手 h から。数の分だけ少しずつずらす）：当たった生き物を焼く。壁に当たると性質を落とし、
 * 跳ね返りの数だけ跳ね返る。撃ち続けるほど強くなる（集中）
 */
export function fireBeam(h: Side, dirIn: V3 | null, orgIn: readonly number[] | null, auto: boolean): void {
  const sp = specOf(h),
    fr = dirIn ? null : beamFrame(h, heldWeapon(h)),
    base = dirIn || must(fr).d,
    n = 1 + (sp.aff.count || 0),
    [ox, oy, oz] = orgIn || must(fr).o;
  fight.beamSegs = [];
  const fb = beamHold[h] || beamHold.R,
    gap = clock.gameTimeSeconds - fb.last;
  fb.hold = gap > 0.4 ? 0 : fb.hold + gap;
  fb.last = clock.gameTimeSeconds;
  const fL = traitLevel(sp, 'focus'),
    fMax = nth(TRAIT_VALUES.focus, fL),
    fK = 1 + Math.min(fMax, fb.hold * 0.35);
  for (let k = 0; k < n; k++) {
    let d: V3 = turnDir(base, (k - (n - 1) / 2) * 0.12),
      x = must(ox),
      y = must(oy),
      z = must(oz),
      left = 12 * (traitValue(sp, 'length') ?? NaN),
      bounces = sp.aff.bounce || 0;
    const seg: [number, number, number][] = [[x, y, z]],
      hitSet = new Set<Mob>();
    while (left > 0) {
      const nx = x + d[0] * 0.25,
        ny = y + d[1] * 0.25,
        nz = z + d[2] * 0.25;
      left -= 0.25;
      const ci = Math.floor(nz / CELL) * MAP_WIDTH + Math.floor(nx / CELL),
        column = pillarFace(ci, x, y, z, nx, ny, nz);
      let hitM = null;
      if (!column)
        for (const m of currentLocation.monsters) {
          if (!hittable(m) || hitSet.has(m)) continue;
          if (m.ty.habitat === 'deep' && (m.rise || 0) < 0.3) continue;
          const cy = m.y + (m.ty.flier ? 0 : 0.6 * m.ty.scale);
          if (Math.hypot(m.x - nx, cy - ny, m.z - nz) < 0.57 + 0.35 * m.ty.scale) {
            hitM = m;
            break;
          }
        }
      if (hitM) {
        seg.push([nx, ny, nz]);
        hitSet.add(hitM);
        applyHit(
          hitM,
          Math.max(1, Math.round(roll(nth(must(lookup(RUNE_DEF, 'beam').dmg), 0), nth(must(lookup(RUNE_DEF, 'beam').dmg), 1)) * fK)),
          sp,
          true,
        );
        break;
      }
      const wall =
        !!column ||
        nx < 0 ||
        nz < 0 ||
        nx >= MAP_WIDTH * CELL ||
        nz >= MAP_HEIGHT * CELL ||
        currentLevel().tile[ci] === TILE_WALL ||
        currentLevel().tile[ci] === TILE_CRYSTAL ||
        doorBlock(ci) ||
        ny < 0.02 ||
        ny > (currentLevel().ceil[ci] ?? NaN);
      if (wall) {
        seg.push([x, y, z]);
        if (clock.gameTimeSeconds - fight.beamIgT >= 0.5) {
          fight.beamIgT = clock.gameTimeSeconds;
          landElem(sp, x, y, z, doorBlock(ci) ? ci : Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL));
        }
        if (bounces <= 0) break;
        bounces--;
        const r = reflectDir(x, y, z, d, column);
        d = r;
        continue;
      }
      x = nx;
      y = ny;
      z = nz;
    }
    if (seg.length < 2) seg.push([x, y, z]);
    const e = nth(seg, seg.length - 1);
    look(() => {
      for (let q = 0; q < 3; q++) {
        const a = visualRandom() * 6.28;
        spawn(
          nth(e, 0),
          nth(e, 1),
          nth(e, 2),
          Math.cos(a) * 1.2,
          0.4 + visualRandom(),
          Math.sin(a) * 1.2,
          0.3,
          glyphIndex(pickVisual(['*', '+'])),
          0.12,
          nth(must(elementColor(sp.elem)), 0) * 2.8,
          nth(must(elementColor(sp.elem)), 1) * 2.8,
          nth(must(elementColor(sp.elem)), 2) * 2.8,
          0,
        );
      }
    });
    fight.beamSegs.push({
      pts: seg,
      col: auto ? must(elementColor(sp.elem)).map((v) => v * 0.6 + 0.4) : must(elementColor(sp.elem)),
      t: 0.16,
    });
  }
}
/** 玉が弾ける（まわりの見通せる生き物に当て、性質ごとに火・冷気・稲妻・毒の霧を残す） */
export function orbBurst(
  x: number,
  y: number,
  z: number,
  sp: Spec,
  opt?: { dmg?: number | undefined; rad?: number | undefined; cloud?: boolean },
): void {
  opt = opt || {};
  const dK = opt.dmg || 1,
    areaK = 1 + (sp.aff.area || 0) / 100,
    R = 1.7 * areaK * (opt.rad || 1),
    c = elementColor(sp.elem),
    ci = Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL);
  traceAct('blast', x, z, x, z, c);
  look(() => {
    for (let q = 0; q < 28; q++) {
      const a = visualRandom() * 6.28,
        e = visualRandom();
      spawn(
        x,
        y,
        z,
        Math.cos(a) * R * 1.6 * (0.4 + e),
        0.5 + visualRandom() * 1.8,
        Math.sin(a) * R * 1.6 * (0.4 + e),
        0.6 + visualRandom() * 0.4,
        glyphIndex(pickVisual(['*', 'o', '.', '+'])),
        0.18,
        nth(must(c), 0) * 2.6,
        nth(must(c), 1) * 2.6,
        nth(must(c), 2) * 2.6,
        0,
      );
    }
  });
  sCrackleBurst(x, z);
  makeNoise(x, z, 9, 0.6);
  vfx.shake = Math.max(vfx.shake, 0.08);
  for (const m of currentLocation.monsters) {
    if (!hittable(m)) continue;
    if (Math.hypot(m.x - x, m.z - z) < R + 0.3 * m.ty.scale && losClear(x, Math.max(0.4, y), z, ...mCenter(m))) {
      fight.hitSrcPoint = [x, z];
      applyHit(
        m,
        Math.max(1, Math.round(roll(nth(must(lookup(RUNE_DEF, 'orb').dmg), 0), nth(must(lookup(RUNE_DEF, 'orb').dmg), 1)) * dK)),
        sp,
        true,
      );
      fight.hitSrcPoint = null;
    }
  }
  if (sp.elem === 'fire' && ci >= 0 && ci < CELL_COUNT && !currentLevel().liquid[ci]) burstFire(ci, R / CELL + 0.6, 0.9);
  if (sp.elem === 'ice') chillArea(x, z, R);
  if (sp.elem === 'thunder') landElem(sp, x, y, z, ci);
  if (sp.elem === 'poison' && opt.cloud !== false) fight.clouds.push({ x, z, r: R * 1.1, t: 3 * (1 + (sp.aff.dur || 0) / 100), tick: 0 });
}
/**
 * プレイヤーの火が、マス i のまわり（半径 r マス）に火をつける（壁・裂け目・水は除く。燃える物を少し足す。燃えるガスがあれば爆ぜる）。
 * 自分の立つマスとその隣には、クモの巣のほかは付けない（近くで撃った自分の火で、自分が燃えないように。燃え広がった火は来る）
 */
export function burstFire(i: number, r: number, str: number): void {
  const px = Math.floor(player.x / CELL),
    pz = Math.floor(player.z / CELL);
  const cx = i % MAP_WIDTH,
    cz = (i / MAP_WIDTH) | 0,
    rr = Math.ceil(r);
  for (let dz = -rr; dz <= rr; dz++)
    for (let dx = -rr; dx <= rr; dx++) {
      if (Math.hypot(dx, dz) > r) continue;
      const x = cx + dx,
        z = cz + dz;
      if (x < 0 || z < 0 || x >= MAP_WIDTH || z >= MAP_HEIGHT) continue;
      const j = z * MAP_WIDTH + x;
      const web = currentLevel().webAt?.get(j);
      if (Math.max(Math.abs(x - px), Math.abs(z - pz)) <= 1 && !(web && !web.gone)) continue;
      const tt = currentLevel().tile[j];
      if (tt === TILE_WALL || tt === TILE_CHASM || currentLevel().liquid[j] === LQ_WATER || currentLevel().liquid[j] === LQ_DEEP) continue;
      blaze.fuel[j] = Math.max(nth(blaze.fuel, j), 0.5);
      ignite(j, str, false);
      if ((currentLevel().gas[j] ?? NaN) > 0.1) boom(j);
    }
}
/** 床の火とガスの爆発で傷を受けない生き物（溶岩に住む物・炎のハウンド・王の影の二つ目の姿。自分の吐いた火で倒れない） */
const fireproof = (m: Mob): boolean => m.ty.habitat === 'lava' || m.ty.hound === 'fire' || m.ty.sk === 'final2';
/** 続けて起きたガスの爆発を、1つの爆発と数える秒 */
const BOOM_ONE = 1.5;
/** 爆ぜた所のまわり（マス）の沼が、次のガスを出すまで黙る秒。火のそばの沼が、いつまでも爆ぜ続けて通れなくならないように */
const BOG_REST = 40,
  BOG_REST_R = 5;
/** 燃えるガスがマス i で爆ぜる（音と光と揺れ、近くのプレイヤーと生き物に火のダメージ。伝言は3秒あける） */
export function boom(i: number): void {
  const x = ((i % MAP_WIDTH) + 0.5) * CELL,
    z = (((i / MAP_WIDTH) | 0) + 0.5) * CELL,
    dd = Math.hypot(x - player.x, z - player.z);
  for (const b of currentLevel().bogList)
    if (Math.hypot((b % MAP_WIDTH) - (i % MAP_WIDTH), ((b / MAP_WIDTH) | 0) - ((i / MAP_WIDTH) | 0)) <= BOG_REST_R)
      blaze.bogRest[b] = clock.gameTimeSeconds + BOG_REST;
  if (clock.gameTimeSeconds - (boom.last || -9) > 0.35) {
    boom.last = clock.gameTimeSeconds;
    sBoom(clamp(1 - dd / 34, 0.05, 1));
    makeNoise(x, z, 20, 1.3);
  }
  if (dd < 20) traceAct('blast', x, z, x, z, [1, 0.6, 0.2]);
  if (dd < 30) {
    look(() => {
      for (let q = 0; q < 10; q++) {
        const a = visualRandom() * 6.28,
          e2 = visualRandom();
        spawn(
          x,
          0.6 + visualRandom(),
          z,
          Math.cos(a) * 3 * e2,
          0.5 + visualRandom() * 2.5,
          Math.sin(a) * 3 * e2,
          0.6 + visualRandom() * 0.6,
          glyphIndex(pickVisual(['*', '#', '^', '%'])),
          0.3 + visualRandom() * 0.2,
          3.2,
          1.6,
          0.5,
          0,
        );
      }
    });
  }
  vfx.flash = Math.max(vfx.flash, clamp(1 - dd / 26, 0, 1));
  vfx.shake = Math.max(vfx.shake, clamp(1 - dd / 22, 0, 1) * 0.6);
  if (dd < 3.6) {
    // ガスはマスごとに爆ぜるので、続けて起きた爆発は、合わせて一番強い1つぶんの傷にする（いくつ重なっても、満タンから一度に倒れない）
    if (clock.gameTimeSeconds - (boom.hurtAt ?? -9) > BOOM_ONE) {
      boom.hurtAt = clock.gameTimeSeconds;
      boom.took = 0;
    }
    const n = Math.round(12 * (1 - dd / 3.6)) + 2 - (boom.took ?? 0);
    if (n > 0) {
      boom.took = (boom.took ?? 0) + n;
      hurtPlayer(burning(currentLevel().lanterns) === 'ash' ? n * 0.5 : n, '爆発', { x, z });
    }
  }
  for (const m of currentLocation.monsters) {
    if (m.dead || m.ty.critter || fireproof(m)) continue;
    const dm = Math.hypot(m.x - x, m.z - z);
    if (dm < 3.6) damageMonster(m, Math.round(16 * (1 - dm / 3.6)) + 3, 'fire');
  }
  if (clock.gameTimeSeconds - blaze.lastBoom > 3 && dd < 34) {
    blaze.lastBoom = clock.gameTimeSeconds;
    msg(say('<b style="color:#ffb347">*</b>沼のガスに火が回り、轟音とともに爆ぜた！'));
  }
}
// 型だけの declare namespace で、関数の欄の型を付ける（組み立てで消える）
export declare namespace boom {
  /** 爆ぜる音を最後に鳴らしたゲームの時刻（0.35 秒あける） */
  let last: number | undefined;
  /** プレイヤーが受けた、続けて起きた爆発の始まりのゲームの時刻と、合わせた傷 */
  let hurtAt: number | undefined;
  let took: number | undefined;
}
/** 特性「押し返し」の付いた一撃で飛ばされた生き物 m が、速さ v で壁や物に打ちつけられた：傷つき、攻撃の構えが崩れる */
export function wallSlam(m: Mob, v: number): void {
  const k = m.lastKnock ?? 1;
  if (k <= 1 || v < 0.8) return;
  m.wind = 0;
  m.atkCd = Math.max(m.atkCd || 0, 0.8);
  look(() => {
    for (let q = 0; q < 6; q++)
      spawn(
        m.x,
        m.y + 0.6 * m.ty.scale,
        m.z,
        (visualRandom() - 0.5) * 3,
        visualRandom() * 2,
        (visualRandom() - 0.5) * 3,
        0.4,
        glyphIndex('#'),
        0.12,
        1.4,
        1.2,
        1,
        0,
      );
  });
  damageMonster(m, Math.max(2, Math.round(Math.min(v, 4) * k)), 'magic');
}
/**
 * 攻撃が生き物に当たる（性質の効き目・水の中の雷・加護の倍率を掛けて傷を与える。効かない時も気づかせる。効いたら性質を移す）
 */
export function applyHit(m: Mob, dmg: number, sp: Spec, quiet?: boolean): void {
  if (m.dead) return;
  m.playerT = clock.gameTimeSeconds;
  m.lastAtk = sp.atk;
  m.lastKnock = traitValue(sp, 'knock');
  {
    const sg = traitLevel(sp, 'stagger');
    if (sg && ((m.wind ?? NaN) > 0 || (m.charge ?? 0) > 0) && !m.ty.boss && visualRandom() < nth(TRAIT_VALUES.stagger, sg)) {
      m.wind = 0;
      m.charge = 0;
      m.atkCd = Math.max(m.atkCd || 0, 0.8);
    }
  }
  const el = sp.elem;
  let mult = 1;
  if (el) {
    const r = (ELEMENT_MULTIPLIERS[m.key] || {})[el];
    if (r !== undefined) mult = r;
    if (el === 'thunder' && inWater(m)) mult *= 1.5;
  }
  if (guarded(m, sp)) {
    mult *= GUARD_K;
    clang(m);
  }
  hitFeedback(m, mult, el, quiet);
  if (clock.gameTimeSeconds < (player.ctrUntil || 0)) mult *= blessingLevel('counter') >= 2 ? 1.8 : 1.5;
  if (clock.gameTimeSeconds < (player.swapEdgeUntil || 0)) mult *= blessingLevel('swapedge') >= 2 ? 1.9 : 1.6;
  if (blessingLevel('reckless')) mult *= blessingLevel('reckless') >= 2 ? 1.4 : 1.25;
  mult *= charmMult(m);
  // 特性「矢の速さ」「弾の速さ」は、速いほど強く刺さる
  mult *= 1 + ((traitValue(sp, 'speed') ?? 1) - 1) * SPEED_HIT;
  if (sp.powK) mult *= sp.powK;
  if (el && clock.gameTimeSeconds < (player.momUntil || 0)) mult *= blessingLevel('momentum') >= 2 ? 1.4 : 1.25;
  if (m.st && (m.st.burn ?? NaN) > 0) {
    if (blessingLevel('kindle')) mult *= blessingLevel('kindle') >= 2 ? 1.4 : 1.25;
    if (blessingLevel('scorch')) {
      mult *= blessingLevel('scorch') >= 2 ? 1.7 : 1.5;
      m.st.scorched = true;
    }
  }
  const n = Math.round(dmg * mult);
  if (n > 0) {
    damageMonster(m, n, el === 'fire' ? 'fire' : el || 'magic');
    if (mult > 0.25) impact(m, sp.atk, el ? must(elementColor(el)) : [1, 0.68, 0.28]);
  } else if (!m.noticed && hostile(m)) {
    m.sleep = false;
    m.aware = 1.25;
    onNoticed(m);
  }
  // 崩れたばかりの骨の山には、倒した一撃の性質を移さない
  if (el && mult > 0.25 && !m.dead && m.down === undefined) applyElem(m, el, sp, dmg);
  else if (el === 'thunder' && mult > 0.25 && m.dead && clock.gameTimeSeconds - (m.chainT || -9) >= 0.5) {
    // 倒した一撃でも、水には伝わる
    m.chainT = clock.gameTimeSeconds;
    conductWater(m, dmg);
  }
}
/** 正面の守りが残す傷の倍率と、正面とみなす角度の広さ（向いている向きから左右に 60 度） */
export const GUARD_K = 0.3,
  GUARD_COS = 0.5;
/** 上から落ちる攻撃（弧を描く光の弾・矢の雨・光の柱）。正面の守りを越える */
const OVER_GUARD = new Set(['orb', 'rain', 'star']);
/** 生き物 m が、プレイヤーからの攻撃 sp を正面で受けるか（正面の守りを持つ物だけ。攻撃はプレイヤーの方から来るとみなす） */
export function guarded(m: Mob, sp: Spec): boolean {
  if (!m.ty.guard || (sp.atk !== undefined && OVER_GUARD.has(sp.atk))) return false;
  const dx = player.x - m.x,
    dz = player.z - m.z,
    d = Math.hypot(dx, dz) || 1;
  return (Math.sin(m.yaw) * dx + Math.cos(m.yaw) * dz) / d > GUARD_COS;
}
/** 正面の守りで攻撃を弾いた：盾の前に火花と、金物の音。伝言は4秒あける */
function clang(m: Mob): void {
  if (!canIdentify(m)) {
    if (clock.gameTimeSeconds - ui.clangMsgT > 4) {
      ui.clangMsgT = clock.gameTimeSeconds;
      msg(say('攻撃が弾かれた。'));
    }
    return;
  }
  const s = m.ty.scale,
    fx = Math.sin(m.yaw),
    fz = Math.cos(m.yaw);
  look(() => {
    for (let q = 0; q < 8; q++) {
      const a = visualRandom() * 6.28;
      spawn(
        m.x + fx * 0.4 * s,
        m.y + 0.9 * s,
        m.z + fz * 0.4 * s,
        Math.cos(a) * 1.8 + fx,
        0.6 + visualRandom(),
        Math.sin(a) * 1.8 + fz,
        0.3,
        glyphIndex(pickVisual(['+', '*', "'"])),
        0.1,
        2.6,
        2.4,
        1.8,
        0,
      );
    }
  });
  if (sndReady()) {
    const t = must(soundState.ctx).currentTime;
    sEnv(sTone(t, 'square', 1500, 1100, 0.12, sOut(m.x, m.z, 0.22)), t, 0.002, 0.18);
  }
  if (clock.gameTimeSeconds - ui.clangMsgT > 4) {
    ui.clangMsgT = clock.gameTimeSeconds;
    msg(say`<b style="color:${css(m.ty.col)}">${m.ty.ch}</b>${monsterName(m)}の盾に弾かれた。横か背中を狙うか、上から落とすとよい。`);
  }
}
/**
 * 性質を生き物に移す（燃える・冷える・痺れる・毒。前の性質と出会えば反応が起きる。連鎖の効き方で、近くの敵へも移る）
 */
export function applyElem(m: Mob, el: string, sp: Spec, base: number): void {
  const st = m.st || (m.st = {}),
    durK = (1 + (sp.aff.dur || 0) / 100) * sp.pow * (1 + 0.5 * equippedCharmCount('linger')),
    areaK = 1 + (sp.aff.area || 0) / 100;
  if (el === 'fire') {
    if ((st.chill ?? NaN) > 0) react('steam', m, sp, base);
    else if ((st.poison ?? NaN) > 0) react('blast', m, sp, base);
    else if ((st.shock ?? NaN) > 0) react('overload', m, sp, base);
    if (!m.dead) {
      st.burn = Math.max(st.burn || 0, 3 * durK);
      const ci = m.cz * MAP_WIDTH + m.cx;
      if (!currentLevel().liquid[ci] && clock.gameTimeSeconds - (m.fireT2 || -9) >= 0.5) {
        m.fireT2 = clock.gameTimeSeconds;
        burstFire(ci, 0.6 * areaK, 0.7);
      }
    }
  } else if (el === 'ice') {
    if ((st.burn ?? NaN) > 0) react('steam', m, sp, base);
    else if ((st.poison ?? NaN) > 0) react('frostbite', m, sp, base);
    if (!m.dead) chillMob(st, 2.5 * durK);
    if (clock.gameTimeSeconds - (m.iceT || -9) >= 0.5) {
      m.iceT = clock.gameTimeSeconds;
      chillArea(m.x, m.z, 0.9 * areaK);
    }
  } else if (el === 'thunder') {
    if ((st.chill ?? NaN) > 0) react('shatter', m, sp, base);
    else if ((st.poison ?? NaN) > 0) react('contagion', m, sp, base);
    else if ((st.burn ?? NaN) > 0) react('overload', m, sp, base);
    if (!m.dead) {
      st.shock = Math.max(st.shock || 0, 0.4 * sp.pow);
      // 痺れは、ふつうの溜めと小さな技を崩す。大きな技と主は、痺れだけでは崩れない
      if (!m.act || !(m.act.mv.big || m.ty.boss)) m.wind = 0;
    }
    if (clock.gameTimeSeconds - (m.chainT || -9) >= 0.5) {
      m.chainT = clock.gameTimeSeconds;
      chainLightning(m, 1 + (sp.aff.chain || 0), Math.max(1, Math.round(base * 0.5)), areaK);
      conductWater(m, base);
    }
  } else if (el === 'poison') {
    if ((st.burn ?? NaN) > 0) react('blast', m, sp, base);
    else if ((st.chill ?? NaN) > 0) react('frostbite', m, sp, base);
    else if ((st.shock ?? NaN) > 0) react('contagion', m, sp, base);
    if (!m.dead) st.poison = Math.max(st.poison || 0, 5 * durK);
  }
  if (el !== 'thunder' && sp.aff.chain && clock.gameTimeSeconds - (m.chainT2 || -9) >= 0.5) {
    m.chainT2 = clock.gameTimeSeconds;
    let from = m;
    const seen = new Set([m]);
    for (let k = 0; k < sp.aff.chain; k++) {
      const nx = nearestFoe(from.x, from.z, 4 * areaK, seen, from.y + 0.6 * from.ty.scale);
      if (!nx) break;
      seen.add(nx);
      zapLine(from, nx, must(elementColor(el)), el);
      const s2 = nx.st || (nx.st = {});
      if (el === 'fire') s2.burn = Math.max(s2.burn || 0, 2 * durK);
      else if (el === 'ice') chillMob(s2, 1.8 * durK);
      else if (el === 'poison') s2.poison = Math.max(s2.poison || 0, 3.5 * durK);
      from = nx;
    }
  }
}
/**
 * 性質の反応（kind：蒸気・爆炎・過負荷・砕け・凍傷・伝染）。まわりの敵を巻き込む。初めて起きた反応は魔導書に記す
 */
export function react(kind: string, m: Mob, sp: Spec, base: number): void {
  const st = must(m.st),
    areaK = 1 + (sp.aff.area || 0) / 100,
    cx = m.x,
    cz = m.z,
    cy = m.y + 0.6 * m.ty.scale;
  const around = (r: number, f: (o: Mob) => void) => {
    for (const o of currentLocation.monsters) {
      if (!foe(o)) continue;
      if (Math.hypot(o.x - cx, o.z - cz) < r && (o === m || losClear(cx, cy, cz, ...mCenter(o)))) f(o);
    }
  };
  const burst = (chars: string[], col: readonly number[], n: number, sp2: number) => {
    look(() => {
      for (let q = 0; q < n; q++) {
        const a = visualRandom() * 6.28,
          e = visualRandom();
        spawn(
          cx,
          cy,
          cz,
          Math.cos(a) * sp2 * (0.5 + e),
          0.6 + visualRandom() * 2.2,
          Math.sin(a) * sp2 * (0.5 + e),
          0.8 + visualRandom() * 0.7,
          glyphIndex(pickVisual(chars)),
          0.22,
          nth(col, 0),
          nth(col, 1),
          nth(col, 2),
          q % 2 ? 3 : 0, // 半分は、出た瞬間が一番明るい破片。残りは、後から昇る火の粉
        );
      }
    });
  };
  if (kind === 'steam') {
    st.burn = 0;
    st.chill = 0;
    burst(['~', 'o', '.'], [2.4, 2.5, 2.6], 40, 2.6);
    addBurst([cx, cy, cz], 2.4 * areaK, [0.75, 0.9, 1], 'o~');
    around(2.4 * areaK, (o) => damageMonster(o, roll(4, 7), 'magic'));
    if (sndReady()) {
      const t = must(soundState.ctx).currentTime;
      sEnv(sNoise(t, 1.0, 'highpass', 1800, 0.5, sOut(cx, cz, 0.4)), t, 0.02, 0.9);
    }
  } else if (kind === 'blast') {
    st.burn = 0;
    st.poison = 0;
    burst(['*', '#', '%', "'"], [3.4, 1.8, 0.5], 50, 3.4);
    addBurst([cx, cy, cz], 2.6 * areaK, [1, 0.55, 0.12], '*#');
    burstFire(m.cz * MAP_WIDTH + m.cx, 1.3 * areaK, 1.0);
    around(2.6 * areaK, (o) => damageMonster(o, roll(5, 9), 'fire'));
    if (Math.hypot(player.x - cx, player.z - cz) < 2.0 * areaK)
      hurtPlayer(roll(1, 3) * (burning(currentLevel().lanterns) === 'ash' ? 0.5 : 1), '爆炎', { x: cx, z: cz });
    sBoom(0.4);
    vfx.flash = Math.max(vfx.flash, 0.35);
    vfx.shake = Math.max(vfx.shake, 0.25);
  } else if (kind === 'overload') {
    st.burn = 0;
    st.shock = 0;
    burst(['*', '+', '/'], [3.2, 2.4, 1.2], 30, 3.0);
    addBurst([cx, cy, cz], 2.2 * areaK, [1, 0.8, 0.25], '+/');
    around(2.2 * areaK, (o) => {
      damageMonster(o, roll(3, 5), 'thunder');
      const d = Math.hypot(o.x - cx, o.z - cz) || 1;
      o.kx = ((o.x - cx) / d) * 5;
      o.kz = ((o.z - cz) / d) * 5;
    });
    sBoom(0.25);
  } else if (kind === 'shatter') {
    st.chill = 0;
    burst(['*', '/', '\\', '+'], [1.6, 2.4, 3.2], 36, 3.2);
    addBurst([cx, cy, cz], 1.5, [0.45, 0.8, 1], '/\\');
    damageMonster(m, Math.round(base * 2), 'magic');
    if (sndReady()) {
      const t = must(soundState.ctx).currentTime;
      sEnv(sNoise(t, 0.4, 'highpass', 4200, 1.2, sOut(cx, cz, 0.45)), t, 0.002, 0.35);
    }
  } else if (kind === 'frostbite') {
    st.poison = (st.poison || 0) * 2 + 3;
    chillMob(st, 2);
    burst(['*', '.'], [1.2, 2.6, 1.8], 24, 1.6);
    addBurst([cx, cy, cz], 1.4, [0.3, 1, 0.7], '*.', true);
    if (sndReady()) {
      const t = must(soundState.ctx).currentTime,
        o = sOut(cx, cz, 0.35);
      sEnv(sNoise(t, 0.6, 'bandpass', 2400, 3, o), t, 0.12, 0.45);
      sEnv(sTone(t, 'sine', 520, 170, 0.5, o), t, 0.01, 0.5, 0.5);
    }
  } else if (kind === 'contagion') {
    around(4 * areaK, (o) => {
      if (o === m) return;
      const s2 = o.st || (o.st = {});
      s2.poison = Math.max(s2.poison || 0, st.poison || 4);
      zapLine(m, o, must(lookup(RUNE_DEF, 'poison').col), 'poison');
    });
    burst(['%', '.'], [1.2, 3.0, 1.0], 20, 1.8);
    addBurst([cx, cy, cz], 4 * areaK, [0.35, 1, 0.25], '%.');
    if (sndReady()) {
      const t = must(soundState.ctx).currentTime,
        o = sOut(cx, cz, 0.35);
      for (let k = 0; k < 3; k++) sEnv(sTone(t + k * 0.07, 'sine', 190 + k * 60, 420 + k * 90, 0.09, o), t + k * 0.07, 0.004, 0.09, 0.8);
    }
  }
  learnReact(kind);
}
/** 初めて見た反応なら、魔導書に記して、名前と何が起きたかをログに出す */
export function learnReact(kind: string): void {
  if (saved.knownReactions.has(kind)) return;
  saved.knownReactions.add(kind);
  saveBook();
  const r = lookup(REACT, kind);
  if (r) msg(say`<b style="color:#ffe9a8">反応を見つけた：${say(r.name)}</b>（${say(r.pair)}）。${say(r.desc)}`);
  setTimeout(() => sChime(player.x, player.z, 0.35), 120);
}
/** 稲妻が1回跳ぶごとの間（秒）。前の線が暗くなってから次が光り、跳ぶ音が分かれて聞こえる長さ */
const CHAIN_STEP = 0.15;
/** 稲妻の光りの半径：当たった1体と、跳んだ先。跳ぶ距離（4）より小さくして、まだ届いていない敵を先に照らさない */
const CHAIN_FLASH_R = 2.5;
/** 稲妻が近くの敵へ跳ぶ（jumps 回まで。CHAIN_STEP 秒ずつ遅れて（その間に届かない所へ動いた敵へは跳ばない）、雷の効き目と水の中の倍率で傷を与え、痺れさせる） */
export function chainLightning(m: Mob, jumps: number, dmg: number, areaK: number): void {
  let from = m;
  const seen = new Set([m]),
    order: [Mob, Mob][] = [];
  sparkCrown(m, must(lookup(RUNE_DEF, 'thunder').col));
  vfx.zapFlash = { x: m.x, y: m.y + 0.6 * m.ty.scale, z: m.z, col: must(lookup(RUNE_DEF, 'thunder').col), t: 0.16, r: CHAIN_FLASH_R };
  for (let k = 0; k < jumps; k++) {
    const nx = nearestFoe(from.x, from.z, 4 * areaK, seen, from.y + 0.6 * from.ty.scale);
    if (!nx) break;
    seen.add(nx);
    order.push([from, nx]);
    from = nx;
  }
  order.forEach(([a, b], k) =>
    fight.zapQueue.push({
      t: CHAIN_STEP * (k + 1),
      fn: () => {
        if (b.dead) return;
        const ay = a.y + 0.6 * a.ty.scale,
          by = b.y + 0.6 * b.ty.scale;
        // 選んでから跳ぶまでに、跳ぶ先が届かない所（跳ぶ距離の 1.5 倍より遠く、または壁の向こう）へ動いていれば、跳ばない
        if (Math.hypot(b.x - a.x, b.z - a.z) > 6 * areaK || !losClear(a.x, ay, a.z, ...mCenter(b))) return;
        addBolt([a.x, ay, a.z], [b.x, by, b.z], must(lookup(RUNE_DEF, 'thunder').col), 'thunder');
        let mult = (ELEMENT_MULTIPLIERS[b.key] || {})['thunder'];
        if (mult === undefined) mult = 1;
        if (inWater(b)) mult *= 1.5;
        const n = Math.round(dmg * mult);
        if (n > 0) damageMonster(b, n, 'thunder');
        if (!b.dead) {
          const s2 = b.st || (b.st = {});
          s2.shock = Math.max(s2.shock || 0, 0.3);
          b.wind = 0;
        }
        sparkCrown(b, must(lookup(RUNE_DEF, 'thunder').col));
        vfx.zapFlash = { x: b.x, y: by, z: b.z, col: must(lookup(RUNE_DEF, 'thunder').col), t: 0.16, r: CHAIN_FLASH_R };
        if (sndReady()) {
          const t = must(soundState.ctx).currentTime,
            o = sOut(b.x, b.z, 0.3);
          sEnv(sNoise(t, 0.16, 'highpass', 3200, 0.6, o), t, 0.002, 0.14);
          sEnv(sTone(t, 'square', 700 + k * 180, 300, 0.08, o), t, 0.002, 0.07, 0.5);
        }
      },
    }),
  );
  if (sndReady()) {
    const t = must(soundState.ctx).currentTime;
    sEnv(sNoise(t, 0.18, 'highpass', 3200, 0.6, sOut(m.x, m.z, 0.25)), t, 0.002, 0.16);
  }
}
/**
 * 水の中の (x, z) から雷が水を伝わり、同じ水の中の近くの敵（r 以内で、近い順に多くても6体。skip は除く）へ広がる。
 * 足元から水面に輪が広がり、輪が届いた敵へ（距離 / RIPPLE_SPEED 秒後）、水面を這う稲妻が走って、傷 dmgOf(敵) を与え、痺れさせる
 */
function waterShock(x: number, z: number, r: number, skip: Mob | null, dmgOf: (o: Mob) => number): void {
  // 同じ一撃が、当たった生き物から（conductWater）と、落ちた所から（landElem）の2度、水に伝わらないように：このフレームに近くで輪を出していれば、伝えない
  if (fight.boltFx.some((f) => f.style === 'ripple' && f.t === 0 && Math.hypot(f.a[0] - x, f.a[2] - z) < 1.5)) return;
  const col = must(lookup(RUNE_DEF, 'thunder').col);
  const near = currentLocation.monsters
    .filter((o) => o !== skip && foe(o) && inWater(o))
    .map((o) => ({ o, d: Math.hypot(o.x - x, o.z - z) }))
    .filter((e) => e.d <= r)
    .sort((p, q) => p.d - q.d || p.o.seq - q.o.seq)
    .slice(0, 6);
  // 輪と光は、伝わる敵がいる時だけ（水辺で雷の剣を振るたびに光らないように）。直に当たった稲妻の光（このフレームに点けた物）は上書きしない
  if (!near.length) return;
  addRipple(x, z, r, col);
  if (!(vfx.zapFlash && vfx.zapFlash.t >= 0.16)) vfx.zapFlash = { x, y: 0.4, z, col, t: 0.16, r: 6 };
  near.forEach(({ o, d }, k) =>
    fight.zapQueue.push({
      t: Math.max(0.04, d / RIPPLE_SPEED),
      fn: () => {
        if (o.dead || !inWater(o)) return;
        addBolt([x, WATER_ZAP_Y, z], [o.x, WATER_ZAP_Y, o.z], col, 'water');
        const n = dmgOf(o);
        if (n > 0) damageMonster(o, n, 'thunder');
        if (!o.dead) {
          const s2 = o.st || (o.st = {});
          s2.shock = Math.max(s2.shock || 0, 0.3);
          o.wind = 0;
        }
        shockRise(o, col);
        if (sndReady()) {
          const t = must(soundState.ctx).currentTime,
            out = sOut(o.x, o.z, 0.25);
          sEnv(sNoise(t, 0.2, 'bandpass', 2200 + k * 300, 0.5, out), t, 0.003, 0.18);
        }
      },
    }),
  );
}
/** 水の中の生き物 m に雷が当たると（倒れた一撃でも）、同じ水の中の近くの敵（6 以内）へ伝わる（waterShock）。傷は base の半分に雷の効き目を掛け、水の中なので 1.5 倍 */
export function conductWater(m: Mob, base: number): void {
  if (!inWater(m)) return;
  waterShock(m.x, m.z, 6, m, (o) => {
    const r = (ELEMENT_MULTIPLIERS[o.key] || {})['thunder'];
    return Math.round(Math.max(1, base * 0.5) * (r === undefined ? 1 : r) * 1.5);
  });
}
/** 性質を地面のマス ci に落とす（火は燃える所に火を、氷は冷気を、雷は水の中の敵へ） */
export function landElem(sp: Spec, x: number, _y: number, z: number, ci: number): void {
  if (!sp.elem || ci < 0 || ci >= CELL_COUNT) return;
  const areaK = 1 + (sp.aff.area || 0) / 100;
  if (sp.elem === 'fire') {
    if (doorBlock(ci) || (currentLevel().tile[ci] !== TILE_WALL && currentLevel().tile[ci] !== TILE_CRYSTAL && !currentLevel().liquid[ci]))
      burstFire(ci, 0.5 * areaK, 0.9);
  } else if (sp.elem === 'ice') chillArea(x, z, 1.2 * areaK);
  else if (sp.elem === 'thunder') {
    const lq = currentLevel().liquid[ci];
    if (lq === LQ_WATER || lq === LQ_DEEP) waterShock(x, z, 5, null, () => 2);
  }
}
/** 倒した時に放つ発動のルーン：手ごとに、一番近い見通せる敵へ術を放つ（剣は近くだけ） */
export function onKilledBy(m: Mob): void {
  traceAct('kill', m.x, m.z);
  for (const h of ['L', 'R'] as const) {
    if (h === 'R' && isTwo()) continue;
    const H = must(gear.hands)[h];
    if (!(H.trig && H.trig.type === 'kill') || !H.atk || fight.trigCd[h] > 0 || gear.swapSt) continue;
    const [ox, oy, oz] = handPoint(h);
    let t = null,
      bd = 15;
    for (const o of currentLocation.monsters) {
      if (o === m || !seekable(o)) continue;
      const dd = Math.hypot(o.x - player.x, o.z - player.z);
      if (dd >= bd) continue;
      if (!losClear(ox, oy, oz, ...mCenter(o))) continue;
      bd = dd;
      t = o;
    }
    if (!t) continue;
    const cy = t.y + 0.6 * t.ty.scale,
      d = Math.hypot(t.x - ox, cy - oy, t.z - oz) || 1;
    fight.trigCd[h] = 0.5;
    if (
      ((atkType(h) === 'blade' || atkType(h) === 'gsweep') && Math.hypot(t.x - player.x, t.z - player.z) > 2.9) ||
      (atkType(h) === 'dash' && Math.hypot(t.x - player.x, t.z - player.z) > 4.5)
    )
      continue;
    castNow(h, { dir: [(t.x - ox) / d, (cy - oy) / d, (t.z - oz) / d], auto: true });
  }
}
/**
 * 生き物に傷を与える（how：攻撃の種類。'env' は罠や火などまわりの物）。眠っている物は3倍。倒れたら、主・伝説の物・祭壇・発動のルーン・経験・
 * 加護（勢い・砕け）・体の粒・音・伝言
 */
export function damageMonster(m: Mob, n: number, how: string): void {
  if (m.dead || n <= 0) return;
  if (m.key === 'final' && (m.invulnT ?? NaN) > 0) {
    if (how !== 'env') hitFeedback(m, 0, null, false);
    return;
  }
  const surprise = m.sleep && how !== 'env';
  if (surprise) n *= SLEEP_MULT;
  if (surprise && canIdentify(m)) {
    // a hit on a sleeper: a bright gold burst and a deep strike sound instead of words
    look(() => {
      for (let q = 0; q < 22; q++) {
        const a = visualRandom() * 6.28,
          e = visualRandom() * 1.2;
        spawn(
          m.x,
          m.y + 0.6 * m.ty.scale,
          m.z,
          Math.cos(a) * 2.4,
          0.8 + e * 1.6,
          Math.sin(a) * 2.4,
          0.6 + visualRandom() * 0.5,
          glyphIndex(pickVisual(['*', '+', "'"])),
          0.2,
          3.4,
          2.6,
          1.0,
          0,
        );
      }
    });
    vfx.shake = Math.max(vfx.shake, 0.18);
    if (sndReady()) {
      const t = must(soundState.ctx).currentTime;
      sEnv(sTone(t, 'square', 180, 60, 0.18, sOut(m.x, m.z, 0.35)), t, 0.005, 0.25);
    }
  }
  if ((m.dizzyT ?? 0) > 0 && how !== 'env') n *= DIZZY_MULT;
  if (m.ty.dummy) {
    m.dsum = (m.dsum || 0) + n;
    m.dT = 2;
  }
  m.hp = (m.hp ?? NaN) - n;
  m.hitT = 0.22;
  if (m.ty.invisible) m.showT = Math.max(m.showT ?? 0, clock.gameTimeSeconds + 1);
  m.sleep = false;
  if (m.hidden) m.revealNow = true;
  rallyOnHit(m, n, how);
  if (how !== 'env' && clock.gameTimeSeconds - (m.playerT || -99) < 0.05) hitReact(m, n);
  if (!m.noticed && hostile(m)) {
    m.aware = 1.25;
    onNoticed(m);
  }
  look(() => {
    for (let q = 0; q < 10; q++) {
      const a = visualRandom() * 6.28;
      spawn(
        m.x,
        m.y + 0.6 * m.ty.scale + visualRandom() * 0.4,
        m.z,
        Math.cos(a) * 1.4,
        0.6 + visualRandom() * 1.2,
        Math.sin(a) * 1.4,
        0.5 + visualRandom() * 0.3,
        glyphIndex(pickVisual(['*', '+', '.'])),
        0.14,
        2.2,
        1.9,
        1.6,
        0,
      );
    }
  });
  if (m.hp > 0 && m.ty.split && how !== 'fire' && how !== 'env' && !((m.st?.burn ?? 0) > 0)) splitBody(m);
  if (m.hp > 0 && m.ty.shift && m.hp <= (m.maxHp ?? NaN) / 2) shapeShift(m);
  // 燃えている時に倒れたら、火で倒れたのと同じ（骨の山にならない。なれば、すぐ次の燃える傷で倒れてしまう）
  if (m.hp <= 0 && m.ty.rise && !m.risen && m.down === undefined && how !== 'fire' && !((m.st?.burn ?? 0) > 0)) {
    collapse(m);
    return;
  }
  if (m.hp <= 0) {
    // 炎が、まだ見ていない部屋の敵を倒すことがある。自分の攻撃で倒した時だけ、名前なしでも手応えを返す。
    const seen = canIdentify(m),
      recent = clock.gameTimeSeconds - (m.playerT || -99) < 6;
    m.dead = true;
    adventure.runStats.kills++;
    lordFell(m);
    if (how !== 'env') {
      dropRune(m);
      onKilledBy(m);
    }
    if (recent) gainExp(expOf(m));
    if (blessingLevel('momentum') && clock.gameTimeSeconds - (m.playerT || -99) < 1) player.momUntil = clock.gameTimeSeconds + 3;
    passAilment(m);
    if (blessingLevel('shatter') && m.st && (m.st.chill ?? NaN) > 0 && clock.gameTimeSeconds - (m.playerT || -99) < 0.1)
      coldSnap(m.x, m.z, blessingLevel('shatter') >= 2 ? 3.5 : 2.5);
    if (m.pile) {
      // 骨の山を打たれた：塵になって、二度と起き上がらない
      scatter(m.pile);
      m.pile = null;
    } else crumble(m, how);
    sWindupCut(m);
    if (seen) {
      sFell(m.x, m.z);
      msg(
        say`<b style="color:${css(m.ty.col)}">${m.ty.ch}</b>${monsterName(m)}を倒した。${how === 'fire' ? '炎に巻かれて崩れ落ちた。' : ''}`,
      );
    } else if (recent) {
      sFell(player.x, player.z);
      msg(say('敵を倒した。'));
    }
    if (m.key === 'final') winRun(m);
  }
}
/** 目を回している敵が受ける傷の倍率 */
const DIZZY_MULT = 1.4;
/** 分かれる体力の下限（これより少なければ分かれない）と、階にいてよい同じ種類の数 */
const SPLIT_MIN = 8,
  SPLIT_MAX = 6;
/** 打たれた生き物が、残った体力を分け合って2つに分かれる（ピンクゼリー。分かれるほど小さくなる。そばに空いた床が無ければ分かれない） */
function splitBody(m: Mob): void {
  if ((m.hp ?? 0) < SPLIT_MIN || currentLocation.monsters.filter((o) => !o.dead && o.key === m.key).length >= SPLIT_MAX) return;
  const at = [m.cz * MAP_WIDTH + m.cx, ...CARDINAL_DIRECTIONS.map(([dx, dz]) => (m.cz + dz) * MAP_WIDTH + m.cx + dx)].find(
    (i, q) => q > 0 && canStep(m, i) && !currentLocation.monsters.some((o) => !o.dead && o.cz * MAP_WIDTH + o.cx === i),
  );
  if (at === undefined) return;
  const half = (m.hp ?? 0) / 2,
    small = { ...m.ty, scale: Math.max(0.6, m.ty.scale * 0.84) },
    o = summon(m.key, at);
  for (const b of [m, o]) {
    b.ty = small;
    b.hp = half;
    b.maxHp = half;
  }
  o.elite = m.elite ?? false;
  o.sleep = false;
  o.aware = 1.25;
  o.noticed = true;
  o.wait = 0.5;
  o.playerT = m.playerT ?? -99;
  if (!canIdentify(m)) return;
  sBubble(m.x, m.z, 0.4, true);
  if (clock.gameTimeSeconds - (splitBody.mt ?? -99) > 12) {
    splitBody.mt = clock.gameTimeSeconds;
    msg(say`<b style="color:${css(m.ty.col)}">${m.ty.ch}</b>${monsterName(m)}が、ぷつりと2つに分かれた！ 大きな一撃か、火なら分かれない。`);
  }
}
// 型だけの declare namespace で、関数の欄の型を付ける（組み立てで消える）
declare namespace splitBody {
  /** 分かれた伝言を最後に出したゲームの時刻（12秒あける） */
  let mt: number | undefined;
}
/** 骨の山が組み上がるまでの秒と、組み上がるのにかかる秒（骸骨兵） */
export const DOWN_T = 4,
  RISE_T = 0.9;
/** 骨の山から起き上がる生き物が、崩れて骨の山になる（倒れた数・経験・ルーンは、本当に倒れた時に数える） */
function collapse(m: Mob): void {
  const seen = canIdentify(m);
  m.down = DOWN_T + RISE_T;
  m.hp = 0;
  m.wind = 0;
  // 倒した一撃の吹き飛びで、見えない骨の山が骨から離れて滑らないように
  m.kx = 0;
  m.kz = 0;
  m.pile = crumble(m);
  if (m.pile) m.pile.held = true;
  sWindupCut(m);
  if (!seen) return;
  if (sndReady()) {
    const t = must(soundState.ctx).currentTime;
    sEnv(sTone(t, 'square', 520, 140, 0.25, sOut(m.x, m.z, 0.25)), t, 0.004, 0.22);
  }
  msg(say`<b style="color:${css(m.ty.col)}">${m.ty.ch}</b>${monsterName(m)}が崩れ落ちた。骨はまだ、かすかに震えている。`);
}
/**
 * プレイヤーが傷を受ける（from は傷の来た所。あれば、画面のその向きの縁が赤く光る。加護と護符で増減。受けた分の一部は取り戻せる。体が赤く光って揺れ、音と伝言（同じ原因は 0.8 秒あける）。
 * 体力が尽きたら死ぬ）
 */
export function hurtPlayer(n: number, cause: string, from?: { x: number; z: number } | null, message = cause): void {
  if (ui.godMode) return;
  if (blessingLevel('reckless')) n *= blessingLevel('reckless') >= 2 ? 1.35 : 1.25;
  // 王の影を倒した後は、傷を受けない（結果の画面が出るまでの間に、残った火などで倒れないように）
  if (adventure.dead || adventure.won || !ui.started || ui.gallery || n <= 0) return;
  n = Math.round(wardTake(n) * 10) / 10;
  if (n >= 6 && spendLight(currentLocation.level?.lanterns, 'stone')) {
    n -= 4;
    msg(say('<b style="color:#ffd990">ᛞ</b>灯火が砕け、傷を軽くした。'));
  }
  player.hp -= n;
  player.lastHurt = clock.gameTimeSeconds;
  {
    const mn = equippedCharmCount('mend');
    player.rally = Math.min(Math.max(0, adventure.maxHp - player.hp), (player.rally || 0) + n * 0.6);
    player.rallyRate =
      player.rally / Math.max(1, 4 * (1 + 0.5 * mn) - 0.6 + (burning(currentLocation.level?.lanterns) === 'rally' ? 1.6 : 0));
  }
  vfx.hurtX = vfx.hurtY = 0;
  if (from) {
    feltFrom(from.x, from.z, n);
    traceAct('foe', from.x, from.z, player.x, player.z);
  }
  vfx.hurtFlash = Math.min(1.2, vfx.hurtFlash + 0.35 + n * 0.05);
  vfx.shake = Math.max(vfx.shake, Math.min(0.5, 0.12 + n * 0.03));
  sHurt();
  if (clock.gameTimeSeconds - (hurtPlayer.mt || -9) > 0.8 || hurtPlayer.mc !== cause) {
    hurtPlayer.mt = clock.gameTimeSeconds;
    hurtPlayer.mc = cause;
    // 死因と戦闘記録は正確に残し、戦闘中は正体を見分けた相手だけを名指しする。
    msg(say`<b style="color:#ff5a4a">-</b>${message}で ${n} のダメージを受けた。`);
  }
  if (player.hp <= 0) player.hp = 0;
  renderStatus();
  if (player.hp <= 0) die(cause);
}
// 型だけの declare namespace で、関数の欄の型を付ける（組み立てで消える）
export declare namespace hurtPlayer {
  /** 傷の伝言を最後に出したゲームの時刻と、その原因 */
  let mt: number | undefined;
  let mc: string | undefined;
}
/**
 * 転がって攻撃をかわした時：加護の身軽な詠唱（quickdodge）と返しの一撃（counter）の効く間を始め、かわした時に放つ発動のルーンで、手ごとに、
 * かわした相手へ術を放つ（剣は近くだけ）。撃ち手を見失った時は矢の出た所を狙う。粒と音。生き物の攻撃1回ごとに呼ばれる（何体も同時なら、効く間を入れ直すだけ）
 */
export function onDodged(m: Mob, origin?: [number, number, number]): void {
  if (blessingLevel('quickdodge')) player.qcUntil = clock.gameTimeSeconds + (blessingLevel('quickdodge') >= 2 ? 2.5 : 1.5);
  if (blessingLevel('counter')) player.ctrUntil = clock.gameTimeSeconds + 1.5;
  if (!gear.hands) return;
  let any = false;
  for (const h of ['L', 'R'] as const) {
    const H = gear.hands[h];
    if (!(H.trig && H.trig.type === 'dodge' && H.atk) || fight.trigCd[h] > 0 || gear.swapSt) continue;
    const c = origin ?? mCenter(m);
    const distance = Math.hypot(c[0] - player.x, c[2] - player.z);
    if (((atkType(h) === 'blade' || atkType(h) === 'gsweep') && distance > 2.9) || (atkType(h) === 'dash' && distance > 4.5)) continue;
    const [ox, oy, oz] = handPoint(h),
      d = Math.hypot(c[0] - ox, c[1] - oy, c[2] - oz) || 1;
    fight.trigCd[h] = 0.6;
    any = true;
    castNow(h, { dir: [(c[0] - ox) / d, (c[1] - oy) / d, (c[2] - oz) / d], auto: true });
  }
  look(() => {
    for (let q = 0; q < 16; q++) {
      const a = visualRandom() * 6.28;
      spawn(
        player.x + Math.cos(a) * 0.6,
        1.0 + visualRandom(),
        player.z + Math.sin(a) * 0.6,
        Math.cos(a) * 1.5,
        0.3,
        Math.sin(a) * 1.5,
        0.4,
        glyphIndex(pickVisual(['~', "'", '.'])),
        0.12,
        1.6,
        2.2,
        2.6,
        0,
      );
    }
  });
  if (any && sndReady()) {
    const t = must(soundState.ctx).currentTime;
    sEnv(sTone(t, 'sine', 1320, 1980, 0.18, sOut(undefined, undefined, 0.12)), t, 0.003, 0.16);
  }
}
/** 生き物の近接の攻撃：届く所で溜め（0.55 秒）、溜め終わりに届けば当てる（転がっていればかわす） */
export function monsterStrike(m: Mob, dt: number, dp: number): void {
  const eel = m.ty.form === 'eel';
  if (eel) {
    // 水中でも攻撃の間隔は進む。潜る直前には構えず、見失った時も次の浮上へ持ち越さない。
    m.atkCd = Math.max(0, (m.atkCd ?? 0) - dt);
    if (!m.visible || !m.noticed || m.sleep || !eelBite(m.surf, (m.wind ?? 0) > 0 ? 0 : MELEE_TELL + dt)) {
      if ((m.wind ?? 0) > 0) {
        sWindupCut(m);
        m.wind = 0;
      }
      return;
    }
  }
  if (!hostile(m) || !m.noticed || m.sleep || adventure.dead) return;
  if ((m.ty.habitat === 'deep' || m.ty.habitat === 'bog') && (m.rise || 0) < 0.5) return;
  const st = statOf(m),
    reach = meleeReach(m);
  if (!eel) m.atkCd = (m.atkCd ?? NaN) - dt;
  if (!((m.wind ?? 0) > 0)) sWindupCut(m);
  if ((m.wind ?? NaN) > 0) {
    m.wind = (m.wind ?? NaN) - dt;
    if (m.wind <= 0) {
      m.atkCd = nth(st, 3);
      if (dp < reach + LUNGE_REACH) {
        if (player.roll) {
          onDodged(m);
          if (clock.gameTimeSeconds - (monsterStrike.mt || -9) > 2) {
            monsterStrike.mt = clock.gameTimeSeconds;
            msg(
              canIdentify(m)
                ? say`<b style="color:#9fe0ff">~</b>転がって${monsterName(m)}の攻撃をかわした！`
                : say('<b style="color:#9fe0ff">~</b>転がって攻撃をかわした！'),
            );
          }
        } else hurtPlayer(roll(nth(st, 1), nth(st, 2)), m.ty.name, m, canIdentify(m) ? m.ty.name : '不意の一撃');
      }
    }
  } else if (dp < reach && (m.atkCd ?? NaN) <= 0 && nth(st, 2) > 0) {
    m.wind = MELEE_TELL;
    if (m.ty.invisible) m.showT = clock.gameTimeSeconds + 1.6;
    sWindup(m);
  }
}
// 型だけの declare namespace で、関数の欄の型を付ける（組み立てで消える）
export declare namespace monsterStrike {
  /** かわした伝言を最後に出したゲームの時刻（2秒あける） */
  let mt: number | undefined;
}
