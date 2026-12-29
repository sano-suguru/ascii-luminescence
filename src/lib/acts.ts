// 溜めの合図を見て避けられるように、予告した範囲を敵の向きに追わせない。被弾時も中断しうる。
import { must, nth } from './array.ts';
import { aimOrigin, losClear } from './aim.ts';
import { sBoom, sNoise, sOut, sRoar, sRumble, sSqueak, sTone, sWhoosh, sWindup, sWindupCut, sndReady } from './audio.ts';
import { css } from './color.ts';
import { canIdentify } from './cover.ts';
import { hurtPlayer, monsterStrike, onDodged } from './combat.ts';
import { handOf } from './foeshots.ts';
import { glyphIndex } from './glyphs.ts';
import { chillArea, ignite } from './ground.ts';
import { jp, say } from './lang.ts';
import { msg } from './log.ts';
import { canStep, hostile, summon } from './monsters.ts';
import { MOVES, type Move, inShape, outline } from './moves.ts';
import { monsterName } from './names.ts';
import { addDynamicGlyph, spawn } from './particles.ts';
import { look, pickVisual, visualRandom, roll } from './random.ts';
import { clamp } from './rng.ts';
import { sEnv } from './sound.ts';
import { currentLevel, type Mob, soundState, adventure, blaze, clock, fight, currentLocation, player, vfx } from './state.ts';
import { CELL, LQ_DEEP, LQ_WATER, MAP_WIDTH, MAP_HEIGHT, CELL_COUNT, TILE_FLOOR, cellCenter } from './world.ts';

/** 当たる所1つ（元の点と向き、放つまでの残りの秒 left。負の delay は、まだ出ていない） */
export interface Zone {
  x: number;
  z: number;
  yaw: number;
  left: number;
  delay: number;
  /** 放った後の、光が残る秒（0 になるまで描く） */
  fade: number;
}
/** 今している技（溜め tell → 動く go（飛びかかり・突進だけ）→ 隙 rest） */
export interface Act {
  mv: Move;
  phase: 'tell' | 'go' | 'rest';
  /** 今の段の残りの秒 */
  left: number;
  yaw: number;
  zones: Zone[];
  /** 飛びかかり・突進：出た所・着く所・かかる秒・もう当てたか・壁に当たって止まるか */
  go?: { x0: number; z0: number; x1: number; z1: number; dur: number; hit: boolean; wall: boolean };
}
/** 突進と飛びかかりの速さ */
const RUSH_SPEED = 15;
/** 技の傷の後、同じ生き物が次の技を始めるまでの短い間 */
const BREATH = 0.25;

/** 自動操作では攻撃範囲の外側にも 0.3 の余裕を取る。 */
export function zoneNear(mv: Move, zn: Zone, x: number, z: number): boolean {
  const sh = mv.shape,
    wet = playerWet();
  if (!sh) return false;
  for (const [ox, oz] of [
    [0, 0],
    [0.3, 0],
    [-0.3, 0],
    [0, 0.3],
    [0, -0.3],
  ] as const)
    if (inShape(sh, zn.yaw, x + ox - zn.x, z + oz - zn.z, wet)) return true;
  return false;
}
/** 生き物 m が使う技の並び（無ければ null） */
export const movesOf = (m: { key?: string; ty: { boss?: boolean; sk?: string } }): readonly Move[] | null =>
  MOVES[m.ty.boss && m.ty.sk ? (m.ty.sk.startsWith('final') ? m.ty.sk : `lord:${m.ty.sk}`) : (m.key ?? '')] ?? null;
/** ふつうの近接の攻撃をせず、技だけで戦うか（主と、間を置かずに使える技を持つ物） */
const onlyMoves = (m: Mob, mvs: readonly Move[]): boolean => !!m.ty.boss || nth(mvs, 0).cd < 1;

/** レイスが現れる所：プレイヤーの背中側の、歩けて見通せる所（無ければ null） */
function behind(m: Mob): [number, number] | null {
  for (const [a, r] of [
    [0, 2.4],
    [0.7, 2.4],
    [-0.7, 2.4],
    [0, 1.8],
  ] as const) {
    const x = player.x + Math.sin(player.yaw + a) * r,
      z = player.z + Math.cos(player.yaw + a) * r,
      i = Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL);
    if (i >= 0 && i < CELL_COUNT && canStep(m, i) && losClear(x, 1, z, player.x, 1, player.z)) return [x, z];
  }
  return null;
}
const wetAt = (i: number): boolean => {
  const lq = currentLevel().liquid[i];
  return !currentLevel().bridge[i] && (lq === LQ_WATER || lq === LQ_DEEP);
};
const playerWet = (): boolean => wetAt(Math.floor(player.z / CELL) * MAP_WIDTH + Math.floor(player.x / CELL));
/** 照準の両脇の合図にも、技そのものと同じ境界・水深・遮蔽の判定を使う。 */
export const insideZone = (mv: Move, zn: Zone): boolean =>
  !!mv.shape &&
  inShape(mv.shape, zn.yaw, player.x - zn.x, player.z - zn.z, playerWet()) &&
  (mv.at === 'you' || losClear(zn.x, 1, zn.z, player.x, 1, player.z));
/** 技 mv を今使えるか */
function usable(m: Mob, mv: Move, k: number, dp: number): boolean {
  if (dp < mv.near || dp > mv.far || clock.gameTimeSeconds < (m.mvAt?.[k] ?? 0)) return false;
  if (mv.half && !m.enraged) return false;
  if (mv.call && currentLocation.monsters.filter((o) => !o.dead && o.key === mv.call?.key).length >= mv.call.max) return false;
  if (mv.shape?.t === 'wet' && !playerWet()) return false;
  if (mv.blink && !behind(m)) return false;
  return losClear(m.x, 1, m.z, player.x, 1, player.z);
}
/** 当たる所を今の位置から決める（q は何番目か） */
function place(m: Mob, mv: Move, zn: Zone, q: number): void {
  const n = mv.n ?? 1,
    sp = mv.spread ?? 0;
  zn.yaw = Math.atan2(player.x - m.x, player.z - m.z);
  zn.x = m.x;
  zn.z = m.z;
  if (mv.at === 'you') {
    zn.x = player.x;
    zn.z = player.z;
    if (sp && q > 0) {
      const a = visualRandom() * 6.28;
      zn.x += Math.cos(a) * sp * (0.5 + visualRandom() * 0.5);
      zn.z += Math.sin(a) * sp * (0.5 + visualRandom() * 0.5);
    }
  } else zn.yaw += sp * (q - (n - 1) / 2);
}
/** 技 mv（並びの k 番目）を溜め始める */
export function startMove(m: Mob, mv: Move, k: number): void {
  if (mv.blink) {
    const at = behind(m);
    if (!at) return;
    puff(m, mv);
    m.x = at[0];
    m.z = at[1];
    m.cx = m.tx = Math.floor(m.x / CELL);
    m.cz = m.tz = Math.floor(m.z / CELL);
    puff(m, mv);
    if (sndReady()) {
      const t = must(soundState.ctx).currentTime;
      sEnv(sTone(t, 'sine', 700, 180, 0.4, sOut(m.x, m.z, 0.35)), t, 0.02, 0.4);
    }
  }
  const zones: Zone[] = [];
  if (mv.shape)
    for (let q = 0; q < (mv.n ?? 1); q++) {
      const zn = { x: 0, z: 0, yaw: 0, left: mv.tell, delay: q * (mv.gap ?? 0), fade: 0.22 };
      place(m, mv, zn, q);
      zones.push(zn);
    }
  const yaw = Math.atan2(player.x - m.x, player.z - m.z);
  m.act = { mv, phase: 'tell', left: mv.tell + ((mv.n ?? 1) - 1) * (mv.gap ?? 0), yaw, zones };
  m.wind = m.act.left;
  (m.mvAt ??= [])[k] = clock.gameTimeSeconds + m.act.left + mv.rest + mv.cd * (m.enraged ? 0.6 : 1);
  sWindup(m);
  if (mv.big) sRumble(0.2, mv.tell);
}
/** 技を選んで溜め始める（使える物が無ければ false） */
function chooseMove(m: Mob, mvs: readonly Move[], dp: number): boolean {
  if (clock.gameTimeSeconds < (m.actAt ?? 0)) return false;
  const can = mvs.map((mv, k) => ({ mv, k })).filter((o) => usable(m, o.mv, o.k, dp));
  if (!can.length) return false;
  // 前と同じ技は、ほかに使える物があれば選ばない
  const fresh = can.length > 1 ? can.filter((o) => o.k !== m.lastMv) : can,
    c = nth(fresh, Math.floor(visualRandom() * fresh.length));
  m.lastMv = c.k;
  startMove(m, c.mv, c.k);
  return true;
}
/** 消える時・現れる時の、影のちぎれ */
function puff(m: Mob, mv: Move): void {
  look(() => {
    for (let q = 0; q < 20; q++) {
      const a = visualRandom() * 6.28;
      spawn(
        m.x,
        m.y + visualRandom() * 1.6,
        m.z,
        Math.cos(a) * 1.4,
        0.2 + visualRandom() * 0.6,
        Math.sin(a) * 1.4,
        0.6,
        glyphIndex(pickVisual([mv.ch, '.', "'"])),
        0.16,
        nth(mv.col, 0) * 1.4,
        nth(mv.col, 1) * 1.4,
        nth(mv.col, 2) * 1.4,
        0,
      );
    }
  });
}
/** 生き物 m の技がプレイヤーに届いた：転がっていればかわした扱い、そうでなければ傷を受ける。当たったか */
function strike(m: Mob, mv: Move): boolean {
  if (player.roll) {
    onDodged(m);
    if (clock.gameTimeSeconds - (monsterStrike.mt || -9) > 2) {
      monsterStrike.mt = clock.gameTimeSeconds;
      msg(
        canIdentify(m)
          ? say`<b style="color:#9fe0ff">~</b>転がって${monsterName(m)}の${mv.name}をかわした！`
          : say('<b style="color:#9fe0ff">~</b>転がって攻撃をかわした！'),
      );
    }
    return false;
  }
  hurtPlayer(roll(mv.dmg[0], mv.dmg[1]), jp`${m.ty.name}の${mv.name}`, m, canIdentify(m) ? undefined : '不意の一撃');
  if (mv.leave === 'ice') player.numbT = 2.2;
  return true;
}
/** マス i にクモの巣を張る（床で、液体が無く、まだ巣の無い所だけ） */
export function layWeb(i: number): void {
  const level = currentLevel();
  if (level.tile[i] !== TILE_FLOOR || level.liquid[i] || level.solid.has(i)) return;
  const old = level.webAt?.get(i);
  if (old && !old.gone) return;
  const w = { i, ax: visualRandom() < 0.5 ? 0 : 1, gone: false };
  level.webs.push(w);
  (level.webAt ??= new Map()).set(i, w);
  blaze.fuel[i] = Math.max(nth(blaze.fuel, i), 0.9);
}
/** 当たる所 zn を放つ：中のプレイヤーに当て、残す物を残し、粒を散らす */
function strikeZone(m: Mob, mv: Move, zn: Zone): void {
  const s = must(mv.shape);
  if (!mv.rush) {
    if (insideZone(mv, zn)) strike(m, mv);
    if (mv.big) {
      const near = Math.max(0, 1 - Math.hypot(player.x - zn.x, player.z - zn.z) / 18);
      vfx.shake = Math.max(vfx.shake, 0.35 * near);
      sBoom(0.5 * near);
    } else if (sndReady()) {
      const t = must(soundState.ctx).currentTime;
      sEnv(sNoise(t, 0.3, 'bandpass', 900, 1.2, sOut(zn.x, zn.z, 0.4), 300), t, 0.01, 0.28);
    }
    // 残す物と粒は、形の中のマスごと
    const R = s.t === 'line' ? s.l : s.t === 'ring' ? s.r1 : s.r,
      c0 = Math.floor(zn.x / CELL),
      c1 = Math.floor(zn.z / CELL),
      k = Math.ceil(R / CELL);
    let fires = 0;
    for (let dz = -k; dz <= k; dz++)
      for (let dx = -k; dx <= k; dx++) {
        const i = (c1 + dz) * MAP_WIDTH + c0 + dx;
        if (i < 0 || i >= CELL_COUNT || currentLevel().tile[i] !== TILE_FLOOR) continue;
        const [x, z] = cellCenter(i);
        if (!inShape(s, zn.yaw, x - zn.x, z - zn.z, true) && !(s.t === 'disc' && dx === 0 && dz === 0)) continue;
        if (mv.leave === 'fire' && fires < 12 && !currentLevel().liquid[i] && (fires === 0 || visualRandom() < 0.6)) {
          fires++;
          blaze.fuel[i] = Math.max(nth(blaze.fuel, i), 0.25);
          ignite(i, 0.5, false);
        }
        if (mv.leave === 'web') layWeb(i);
        look(() => {
          for (let q = 0; q < 5; q++) {
            const a = visualRandom() * 6.28;
            spawn(
              x + (visualRandom() - 0.5) * CELL,
              0.1 + visualRandom() * 0.3,
              z + (visualRandom() - 0.5) * CELL,
              Math.cos(a) * 0.8,
              1 + visualRandom() * 2,
              Math.sin(a) * 0.8,
              0.5 + visualRandom() * 0.3,
              glyphIndex(pickVisual([mv.ch, '*', '.'])),
              0.2,
              nth(mv.col, 0) * 2.2,
              nth(mv.col, 1) * 2.2,
              nth(mv.col, 2) * 2.2,
              0,
            );
          }
        });
      }
    if (mv.leave === 'ice') chillArea(zn.x + Math.sin(zn.yaw) * 2, zn.z + Math.cos(zn.yaw) * 2, 2);
  }
}
/** 飛びかかり・突進の道：向き yaw へ、長さ l まで歩けるマスが続く所（途切れた所の手前で止まる） */
function lane(m: Mob, yaw: number, l: number): { x: number; z: number; d: number; wall: boolean } {
  const sx = Math.sin(yaw),
    sz = Math.cos(yaw);
  let d = 0;
  for (let q = 0.25; q <= l; q += 0.25) {
    const i = Math.floor((m.z + sz * (q + 0.5)) / CELL) * MAP_WIDTH + Math.floor((m.x + sx * (q + 0.5)) / CELL);
    if (i < 0 || i >= CELL_COUNT || !canStep(m, i)) return { x: m.x + sx * d, z: m.z + sz * d, d, wall: true };
    d = q;
  }
  return { x: m.x + sx * d, z: m.z + sz * d, d, wall: false };
}
/** 溜め終わり：飛びかかり・飛び道具・呼び出しを始める */
function letFly(m: Mob, a: Act): void {
  const mv = a.mv;
  if (mv.shots) {
    const h = handOf(m),
      [px, py, pz] = [player.x, player.eye - 0.45, player.z],
      flat = Math.hypot(px - h[0], pz - h[2]) || 1,
      base = Math.atan2(px - h[0], pz - h[2]),
      vy = ((py - h[1]) / flat) * mv.shots.sp;
    for (let q = 0; q < mv.shots.n; q++) {
      const full = mv.shots.fan >= 6.28,
        an = base + (mv.shots.n > 1 ? mv.shots.fan * (q / (mv.shots.n - (full ? 0 : 1)) - (full ? 0 : 0.5)) : 0);
      fight.foeShots.push({
        x: h[0],
        y: h[1],
        z: h[2],
        vx: Math.sin(an) * mv.shots.sp,
        vy: vy,
        vz: Math.cos(an) * mv.shots.sp,
        t: 0,
        dmg: roll(mv.dmg[0], mv.dmg[1]),
        src: m,
        dodged: false,
        name: mv.name,
        col: [nth(mv.col, 0) * 1.6, nth(mv.col, 1) * 1.6, nth(mv.col, 2) * 1.6],
        ch: mv.ch,
      });
    }
    sWhoosh();
  }
  if (mv.call) {
    const { key, n, max } = mv.call;
    let left = Math.min(n, max - currentLocation.monsters.filter((o) => !o.dead && o.key === key).length);
    for (let q = 0; q < 12 && left > 0; q++) {
      const an = visualRandom() * 6.28,
        r = 2.5 + visualRandom() * 2,
        i = Math.floor((m.z + Math.sin(an) * r) / CELL) * MAP_WIDTH + Math.floor((m.x + Math.cos(an) * r) / CELL);
      if (i < 0 || i >= CELL_COUNT || currentLevel().tile[i] !== TILE_FLOOR || currentLevel().liquid[i] || currentLevel().solid.has(i))
        continue;
      const s = summon(key, i);
      s.sleep = false;
      s.aware = 1.25;
      s.noticed = true;
      puff(s, mv);
      left--;
    }
  }
  if (mv.rush && mv.shape?.t === 'line') {
    const p = lane(m, a.yaw, mv.shape.l);
    a.phase = 'go';
    a.left = Math.max(0.12, p.d / RUSH_SPEED);
    a.go = { x0: m.x, z0: m.z, x1: p.x, z1: p.z, dur: a.left, hit: false, wall: p.wall };
    sWhoosh();
    return;
  }
  a.phase = 'rest';
  a.left = mv.rest;
}
/** 主が、体力が半分を切って攻めを激しくする（half の技を使い始め、技の間が短くなる）。王の影は、代わりに姿を変える */
function rage(m: Mob): void {
  m.enraged = true;
  m.lastMv = -1;
  dropAct(m);
  m.actAt = clock.gameTimeSeconds + 1.4;
  vfx.shake = Math.max(vfx.shake, 0.5);
  sRoar();
  look(() => {
    for (let q = 0; q < 50; q++) {
      const a = visualRandom() * 6.28;
      spawn(
        m.x,
        m.y + 0.8 * m.ty.scale,
        m.z,
        Math.cos(a) * 4,
        0.5 + visualRandom() * 2.5,
        Math.sin(a) * 4,
        0.9,
        glyphIndex(pickVisual(['!', '*', m.ty.ch])),
        0.22,
        nth(m.ty.col, 0) * 2.4,
        nth(m.ty.col, 1) * 2.4,
        nth(m.ty.col, 2) * 2.4,
        0,
      );
    }
  });
  if (canIdentify(m)) msg(say`<b style="color:${css(m.ty.col)}">${m.ty.ch}</b>${monsterName(m)}の目の色が変わった。攻めが激しくなる！`);
}
/** 生き物 m が sec 秒、技をやめて動かない（目を回している間と、王の影の変身の間） */
export function standStill(m: Mob, sec: number): void {
  if (m.act) dropAct(m);
  m.dizzyT = 0;
  m.act = {
    mv: { name: '', near: 0, far: 0, tell: 0, rest: sec, cd: 0, dmg: [0, 0], ch: '*', col: m.ty.col },
    phase: 'rest',
    left: sec,
    yaw: m.yaw,
    zones: [],
  };
}
/** 生き物 m が sec 秒、目を回す（技をやめて動かない。その間は、受ける傷が増える） */
export function dizzy(m: Mob, sec: number, why: string): void {
  standStill(m, sec);
  m.dizzyT = sec;
  if (!canIdentify(m)) return;
  sSqueak(m.x, m.z);
  msg(`<b style="color:${css(m.ty.col)}">${m.ty.ch}</b>${why}`);
}
/** クモの巣が (x, z) で燃え落ちた：近くの蜘蛛の女王は、糸を伝う火で目を回す（一度回すと、9秒は効かない） */
export function webFell(x: number, z: number): void {
  for (const m of currentLocation.monsters) {
    if (
      m.dead ||
      !m.noticed ||
      !m.ty.boss ||
      m.ty.sk !== 'S' ||
      Math.hypot(m.x - x, m.z - z) > 9 ||
      clock.gameTimeSeconds < (m.burnAt ?? 0)
    )
      continue;
    m.burnAt = clock.gameTimeSeconds + 9;
    dizzy(m, 3, say`糸を伝った火に巻かれて、${monsterName(m)}がもがいている！`);
  }
}
/** 技をやめる（崩された・相手がいなくなった） */
export function dropAct(m: Mob): void {
  m.act = undefined;
  m.wind = 0;
  sWindupCut(m);
}
/**
 * 技を dt 秒進める。技をしている間（溜め・動き・隙）は true を返し、呼ぶ側はふつうの近接の攻撃をしない。
 * 技が無い時は、使える技を選んで始める
 */
export function actStep(m: Mob, dt: number, dp: number): boolean {
  const mvs = movesOf(m);
  if (!mvs) return false;
  if (m.ty.boss && !m.enraged && m.noticed && !adventure.dead && (m.hp ?? 0) < (m.maxHp ?? 0) / 2 && !m.ty.sk?.startsWith('final')) {
    rage(m);
    return true;
  }
  if (!m.act) {
    if (!hostile(m) || !m.noticed || m.sleep || adventure.dead || m.down !== undefined) return false;
    if ((m.ty.habitat === 'deep' || m.ty.habitat === 'bog') && (m.rise || 0) < 0.5) return true;
    if ((m.wind ?? 0) > 0) return false; // ふつうの攻撃を溜めている
    if ((m.atkCd ?? 0) > 0) m.atkCd = (m.atkCd ?? 0) - dt;
    if ((m.atkCd ?? 0) <= 0 && chooseMove(m, mvs, dp)) return true;
    if ((m.atkCd ?? 0) > 0) m.atkCd = (m.atkCd ?? 0) + dt; // 減らすのは、この後の monsterStrike
    return onlyMoves(m, mvs) ? ((m.atkCd = Math.max(0, (m.atkCd ?? 0) - dt)), true) : false;
  }
  const a = m.act;
  if (a.phase === 'tell') {
    // 強い一撃で崩された（hitReact が wind を 0 にする）
    if (!((m.wind ?? 0) > 0)) {
      dropAct(m);
      m.actAt = clock.gameTimeSeconds + 1;
      return true;
    }
    a.left -= dt;
    m.wind = Math.max(0.001, a.left);
  }
  a.zones.forEach((zn, q) => {
    if (zn.delay > 0) {
      zn.delay -= dt;
      if (zn.delay <= 0) place(m, a.mv, zn, q);
      return;
    }
    if (zn.left > 0) {
      zn.left -= dt;
      if (zn.left <= 0) strikeZone(m, a.mv, zn);
    } else if (zn.fade > 0) zn.fade -= dt;
  });
  if (adventure.dead) return true;
  if (a.phase === 'tell') {
    if (a.left <= 0) {
      m.wind = 0;
      sWindupCut(m);
      letFly(m, a);
    }
    return true;
  }
  if (a.phase === 'go') {
    const g = must(a.go);
    a.left -= dt;
    const f = Math.min(1, 1 - a.left / g.dur),
      ox = m.x,
      oz = m.z;
    m.x = g.x0 + (g.x1 - g.x0) * f;
    m.z = g.z0 + (g.z1 - g.z0) * f;
    m.cx = m.tx = Math.floor(m.x / CELL);
    m.cz = m.tz = Math.floor(m.z / CELL);
    const w = a.mv.shape?.t === 'line' ? a.mv.shape.w : 0.5;
    if (!g.hit && nearLeg(player.x, player.z, ox, oz, m.x, m.z) < w) {
      g.hit = true;
      strike(m, a.mv);
    }
    if (a.left <= 0) {
      a.phase = 'rest';
      a.left = a.mv.rest;
      if (g.wall && a.mv.crash && !g.hit) {
        a.left = a.mv.crash;
        m.dizzyT = a.mv.crash;
        vfx.shake = Math.max(vfx.shake, 0.3);
        sBoom(0.4);
        if (canIdentify(m)) msg(say`<b style="color:${css(m.ty.col)}">${m.ty.ch}</b>${monsterName(m)}は壁にぶつかり、目を回している！`);
      }
    }
    return true;
  }
  a.left -= dt;
  if ((m.dizzyT ?? 0) > 0) m.dizzyT = (m.dizzyT ?? 0) - dt;
  if (a.left <= 0) {
    m.act = undefined;
    m.actAt = clock.gameTimeSeconds + BREATH;
  }
  return true;
}
/** 点 (px, pz) から、線分 (ax, az)–(bx, bz) までの距離 */
export function nearLeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax,
    dz = bz - az,
    l2 = dx * dx + dz * dz,
    f = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - ax - dx * f, pz - az - dz * f);
}
/** 技の当たる所を描く：縁に文字を並べ、放つ時が近いほど明るく。中を外へ広がる線が、縁に届いた時に放つ。目を回している敵の頭の上には、星が回る */
export function drawActs(t: number): void {
  const [ex, , ez] = aimOrigin();
  for (const m of currentLocation.monsters) {
    const a = m.act;
    if (!a || m.dead || m.down !== undefined || m.drawHide) continue;
    const seen = canIdentify(m);
    if (seen && (m.dizzyT ?? 0) > 0)
      for (let q = 0; q < 4; q++) {
        const an = t * 5 + (q / 4) * Math.PI * 2;
        addDynamicGlyph(m.x + Math.cos(an) * 0.5, m.y + 1.9 * m.ty.scale, m.z + Math.sin(an) * 0.5, glyphIndex('*'), 0.22, 2.6, 2.3, 0.8);
      }
    const s = a.mv.shape;
    if (!s) continue;
    for (const zn of a.zones) {
      // 姿のない相手の位置から伸びる合図で、その居場所を教えない。足元を直接襲う技は足元だけを示す。
      if (!seen && a.mv.at !== 'you') continue;
      if (zn.delay > 0 || (zn.left <= 0 && (zn.fade <= 0 || a.mv.rush))) continue;
      if (Math.hypot(zn.x - ex, zn.z - ez) > 26) continue;
      // 細い字（~・-・.）は床で見えにくいので、大きく明るくする
      const thin = '~-.'.includes(a.mv.ch),
        f = zn.left > 0 ? 1 - zn.left / a.mv.tell : 1,
        hot = zn.left <= 0,
        b = (hot ? 1.48 : 0.56 + 0.62 * f + 0.36 * clamp(1 - zn.left / 0.34, 0, 1)) * (thin ? 1.32 : 1),
        put = (dx: number, dz: number, k: number, g: string, sz: number, y = 0.12): void => {
          const x = zn.x + dx,
            z = zn.z + dz,
            i = Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL);
          if (i < 0 || i >= CELL_COUNT || currentLevel().tile[i] !== TILE_FLOOR) return;
          // 足元の字は大きく写って光がにじむので、近いほど抑える（白く飛ぶと、色で技を見分けられず、周りも見えない）
          const c = k * clamp((Math.hypot(x - ex, z - ez) + 0.5) / 3, 0.3, 1);
          addDynamicGlyph(x, y, z, glyphIndex(g), sz, nth(a.mv.col, 0) * c, nth(a.mv.col, 1) * c, nth(a.mv.col, 2) * c);
        };
      if (s.t === 'wet') {
        // 大きな円を描くと岸まで危険に見え、内側にいると画面外になる。
        // 波の届く水面だけに字を残し、放つ時に外縁に着くように波頭を送る。
        const x0 = Math.max(0, Math.floor((zn.x - s.r) / CELL)),
          x1 = Math.min(MAP_WIDTH - 1, Math.floor((zn.x + s.r) / CELL)),
          z0 = Math.max(0, Math.floor((zn.z - s.r) / CELL)),
          z1 = Math.min(MAP_HEIGHT - 1, Math.floor((zn.z + s.r) / CELL));
        for (let z = z0; z <= z1; z++) {
          for (let x = x0; x <= x1; x++) {
            const i = z * MAP_WIDTH + x;
            if (!wetAt(i) || currentLevel().tile[i] !== TILE_FLOOR) continue;
            const [cx, cz] = cellCenter(i),
              dx = cx - zn.x,
              dz = cz - zn.z,
              d = Math.hypot(dx, dz);
            if (d >= s.r || !losClear(zn.x, 1, zn.z, cx, 1, cz)) continue;
            const crest = Math.max(0, 1 - Math.abs(d - s.r * f) / CELL);
            put(dx, dz, b * (0.72 + 0.42 * crest), hot ? '*' : a.mv.ch, 0.55, 0.18 + 0.44 * crest);
            put(dx, dz, b * 0.7, a.mv.ch, 0.39, 0.04 + 0.24 * crest);
          }
        }
        continue;
      }
      for (const [dx, dz] of outline(s, zn.yaw, 0.42)) put(dx, dz, b, a.mv.ch, thin ? 0.44 : 0.3);
      // 足元の小さい円は、敵を見上げていると画面の外になるので、中にいる間は、縁の字を目の高さの近くにも立てる
      if (s.t === 'disc' && s.r < 2.6 && !hot && Math.hypot(zn.x - player.x, zn.z - player.z) < s.r)
        for (const [dx, dz] of outline(s, zn.yaw, 0.55)) put(dx, dz, b * 1.3, a.mv.ch, 0.3, 0.55 + 0.6 * f);
      // 中で育つ線（輪は外へ、ほかは元から先へ）
      const g = hot ? 1 : f,
        inner =
          s.t === 'disc'
            ? outline({ t: 'disc', r: s.r * g }, zn.yaw, 0.5)
            : s.t === 'ring'
              ? outline({ t: 'disc', r: s.r0 + (s.r1 - s.r0) * g }, zn.yaw, 0.6)
              : s.t === 'cone'
                ? outline({ t: 'cone', r: s.r * g, a: s.a }, zn.yaw, 0.5)
                : outline({ t: 'line', l: s.l * g, w: s.w * 0.45 }, zn.yaw, 0.6);
      for (const [dx, dz] of inner) put(dx, dz, b * 0.6, hot ? '*' : a.mv.ch, thin ? 0.28 : 0.18);
    }
  }
}
