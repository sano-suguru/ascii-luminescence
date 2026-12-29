import { lookup, must, nth } from './array.ts';
import { aimOrigin, castPoint, handPoint, viewDir } from './aim.ts';
import { chantStart, sSwap, sWhoosh } from './audio.ts';
import { type CastOpt, castNow, fireBeam } from './combat.ts';
import { type Side, atkType, chantHand, equippedCharmCount, heldWeapon, restoreHands, turnElem, weaponTraitLevel } from './gear.ts';
import { glyphIndex } from './glyphs.ts';
import { renderHotbar } from './hotbar.ts';
import { blessingLevel } from './monsters.ts';
import { spawn } from './particles.ts';
import { keyedRand, pickVisual, visualRandom, withLookRand, withVisualRand } from './random.ts';
import { RUNE_DEF, TRAIT_VALUES, elementColor } from './runes.ts';
import { adventure, clock, fight, gear, guide, currentLocation, player, ui } from './state.ts';
import { burning } from './lanterns.ts';
import { isPaused } from './status.ts';
import { steer } from './steer.ts';

/** ゲームの時間の速さ（ヒットストップ中は 1/20、溜めている間は半分） */
export const timeScale = (): number => (performance.now() < fight.hitStopUntil ? 0.05 : gear.castSt ? 0.5 : 1);

// ボタンの操作はフレームの更新外からも届く。手を放つまでの描画や、放った時の火花の数で傷を変えない。
function castFromHand(h: Side, opt?: CastOpt): void {
  const seed = adventure.runSeed,
    tick = clock.tickCount;
  withVisualRand(keyedRand('hand ' + h, seed, tick), () =>
    withLookRand(
      () => keyedRand('hand look ' + h, seed, tick),
      () => castNow(h, opt),
    ),
  );
  // 詠唱の時間だけでは、途中で回避して散らした術と区別できない。
  if (!guide.shot && (opt?.chanted || !chantHand())) guide.shot = true;
}

/** 手 h で溜め始める（溜めの要らない武器と素手は、すぐ放つ）。詠唱の声を鳴らし始める。始められない時（立ち直り・転がり・反対の手の詠唱の間など）は false */
export function beginCast(h: Side): boolean {
  if (
    adventure.dead ||
    currentLocation.transition ||
    !ui.started ||
    isPaused() ||
    gear.swapSt ||
    gear.castSt ||
    (fight.beamRun && !fight.beamRun.auto) ||
    (player.netT ?? NaN) > 0 ||
    player.roll
  )
    return false;
  if ((player.recover || 0) > 0) return false;
  const H = must(gear.hands)[h];
  if (!H.atk) {
    castFromHand(h);
    return true;
  }
  const at = atkType(h),
    def = lookup(RUNE_DEF, must(at));
  if ((def.chant ?? NaN) <= 0) {
    castFromHand(h);
    return true;
  }
  let needK = 1;
  if (clock.gameTimeSeconds < (player.qcUntil || 0)) {
    needK *= 0.5;
    player.qcUntil = 0;
  }
  if (blessingLevel('desperate') && player.hp < adventure.maxHp * 0.5) needK *= blessingLevel('desperate') >= 2 ? 0.55 : 0.7;
  gear.castSt = {
    h,
    t: 0,
    need:
      (def.chant ?? NaN) *
      Math.max(0.4, 1 - 0.3 * equippedCharmCount('quick')) *
      nth(TRAIT_VALUES.charge, weaponTraitLevel(h, 'charge')) *
      needK,
    full: false,
    hold: 0,
    beam: at === 'beam',
    firing: false,
    tick: 0,
    beamT: 0,
  };
  if (gear.humNode) gear.humNode.stop();
  gear.humNode = chantStart(H.elem ? H.elem.type : null);
  return true;
}
/**
 * 手 h のボタンを押した（マウス・指・パッド）：溜め始める。まだ始められない時は、押したままなら、始められるようになった時に溜め始める（gear.want。updateCast）。
 * 放った直後の立ち直りの間や、反対の手を放つ前に押した分が無駄にならず、左右を休みなく続けられる
 */
export function pressCast(h: Side): void {
  gear.want = gear.want.filter((k) => k !== h);
  if (!beginCast(h) && !isPaused()) gear.want.push(h);
}
/** 溜めている術と、押したままの手を、放たずに散らす（離した時のように放つと、狙っていない向きへ撃つ時に） */
export function dropCast(): void {
  gear.want = [];
  if (!gear.castSt) return;
  gear.castSt = null;
  fizzle();
}
/** 溜めが散る（手の前に灰色の粒） */
export function fizzle(): void {
  const [ox, oy, oz] = aimOrigin(),
    [dx, dy, dz] = viewDir();
  for (let q = 0; q < 8; q++) {
    const a = visualRandom() * 6.28;
    spawn(
      ox + dx * 0.7,
      oy - 0.3 + dy * 0.7,
      oz + dz * 0.7,
      Math.cos(a) * 0.6,
      0.2 + visualRandom() * 0.4,
      Math.sin(a) * 0.6,
      0.5,
      glyphIndex(pickVisual(['.', "'"])),
      0.1,
      0.6,
      0.55,
      0.75,
      0,
    );
  }
}
/** 手 h のボタンを離した（溜めきっていれば放つ。足りないか、止まっている間なら散る） */
export function releaseCast(h: Side): void {
  gear.want = gear.want.filter((k) => k !== h);
  if (!gear.castSt || gear.castSt.h !== h) return;
  const c = gear.castSt;
  gear.castSt = null;
  if (c.full && !isPaused()) castFromHand(h, { chanted: true, hold: c.hold });
  else fizzle();
}
/**
 * 溜めと、撃ち続ける光線・発動の待ち・立ち直り・持ち替えを進める（溜めきると光の粒。溜めきって2秒たつと放つ。詠唱の声に溜まった割合を伝える。
 * 0.1 秒ごとに下の HUD を描き直す）
 */
export function updateCast(dt: number): void {
  if (!gear.castSt && gear.humNode) {
    gear.humNode.stop();
    gear.humNode = null;
  }
  if (fight.beamRun) {
    fight.beamRun.t -= dt;
    fight.beamRun.tick -= dt;
    if (fight.beamRun.tick <= 0) {
      fight.beamRun.tick = 0.15;
      fireBeam(fight.beamRun.h, fight.beamRun.dir, fight.beamRun.dir ? handPoint(fight.beamRun.h) : null, fight.beamRun.auto);
    }
    if (fight.beamRun.t <= 0) {
      turnElem(fight.beamRun.h);
      fight.beamRun = null;
      fight.beamSegs = [];
    }
  }
  fight.trigCd.L = Math.max(0, fight.trigCd.L - dt);
  fight.trigCd.R = Math.max(0, fight.trigCd.R - dt);
  player.recover = Math.max(0, (player.recover || 0) - dt);
  if (gear.swapSt) {
    gear.swapSt.t += dt;
    if (gear.swapSt.t >= gear.swapSt.dur) {
      gear.swapSt = null;
      if (blessingLevel('swapedge')) player.swapEdgeUntil = clock.gameTimeSeconds + 3;
      sSwap();
      renderHotbar();
    } else if (((gear.swapSt.t * 10) | 0) !== gear.swapSt.last) {
      gear.swapSt.last = (gear.swapSt.t * 10) | 0;
      renderHotbar();
    }
  }
  if (!ui.started || adventure.dead) gear.want = [];
  const next = gear.want[0];
  if (next && beginCast(next)) gear.want.shift();
  if (!gear.castSt) return;
  if (!ui.started || adventure.dead || currentLocation.transition) {
    // 階を移る間は溜めを解き、押したままなら、着いた後に溜め直す
    if (currentLocation.transition) gear.want.push(gear.castSt.h);
    gear.castSt = null;
    fight.beamSegs = [];
    return;
  }
  gear.castSt.t += dt;
  if (!gear.castSt.full && gear.castSt.t >= gear.castSt.need) {
    gear.castSt.full = true;
    const P = castPoint(gear.castSt.h, 1, heldWeapon(gear.castSt.h)),
      c = elementColor(must(gear.hands)[gear.castSt.h].elem ? must(must(gear.hands)[gear.castSt.h].elem).type : null);
    for (let q = 0; q < 14; q++) {
      const a = visualRandom() * 6.28;
      spawn(
        P[0],
        P[1],
        P[2],
        Math.cos(a) * 1.2,
        (visualRandom() - 0.4) * 1.2,
        Math.sin(a) * 1.2,
        0.35,
        glyphIndex('*'),
        0.05,
        nth(must(c), 0) * 3,
        nth(must(c), 1) * 3,
        nth(must(c), 2) * 3,
        0,
      );
    }
  }
  if (gear.humNode && gear.humNode.tick) gear.humNode.tick(Math.min(1, gear.castSt.t / Math.max(0.01, gear.castSt.need)), gear.castSt.full);
  if (gear.castSt.full) {
    gear.castSt.hold += dt;
    if (gear.castSt.hold > 2) {
      const hh = gear.castSt.h;
      gear.castSt = null;
      castFromHand(hh, { chanted: true, hold: 2 });
    }
  }
  if (((clock.gameTimeSeconds * 10) | 0) !== updateCast.last) {
    updateCast.last = (clock.gameTimeSeconds * 10) | 0;
    renderHotbar();
  }
}
/**
 * 下の HUD を最後に描き直した時の、ゲームの時刻の 0.1 秒の番号（関数の欄。updateCast が読み書きする）。
 * 型だけの declare namespace で欄の型を付ける（組み立てで消える）
 */
export declare namespace updateCast {
  let last: number | undefined;
}
/** かわす転がり：動いている向き（止まっていれば前）へ素早く転がる。持ち替え・溜め・撃ち続ける光線は止める */
export function startRoll(): void {
  if (adventure.dead || currentLocation.transition || (player.rollCd || 0) > 0 || (player.netT ?? NaN) > 0 || player.roll) return;
  const [st, fw] = steer(),
    sy = Math.sin(player.yaw),
    cy = Math.cos(player.yaw);
  let ix = -sy * fw + cy * st,
    iz = -cy * fw - sy * st;
  const l = Math.hypot(ix, iz);
  if (l < 0.01) {
    ix = sy;
    iz = cy;
  } else {
    ix /= l;
    iz /= l;
  }
  player.roll = { t: 0, dx: ix, dz: iz };
  player.rollCd = burning(currentLocation.level?.lanterns) === 'step' ? 0.8 : 1.0;
  sWhoosh();
  if (gear.swapSt) {
    restoreHands(gear.swapSt.snap);
    gear.swapSt = null;
    renderHotbar();
  }
  if (gear.castSt) {
    gear.castSt = null;
    fight.beamSegs = [];
    fizzle();
    renderHotbar();
  }
  if (fight.beamRun) {
    fight.beamRun = null;
    fight.beamSegs = [];
  }
  for (let q = 0; q < 10; q++) {
    const a = visualRandom() * 6.28;
    spawn(
      player.x,
      0.1,
      player.z,
      Math.cos(a) * 0.8,
      0.2 + visualRandom() * 0.4,
      Math.sin(a) * 0.8,
      0.6,
      glyphIndex(pickVisual(['.', ',', "'"])),
      0.14,
      0.5,
      0.48,
      0.55,
      1,
    );
  }
}
