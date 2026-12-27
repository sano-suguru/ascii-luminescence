// 飾りの初期値は生き物ごとの乱数で決める。初めて画面に入る順番で姿が変わらないようにするため。
import { must, nth } from '../array.ts';
import type { Color } from '../color.ts';
import { sNoise, sOut, sRumble, sTone, sndReady } from '../audio.ts';
import { MONSTER_TYPES } from '../creatures.ts';
import { glyphIndex } from '../glyphs.ts';
import { say } from '../lang.ts';
import { msg } from '../log.ts';
import { addDynamicGlyph, spawn } from '../particles.ts';
import { clamp } from '../rng.ts';
import { pickVisual, visualRandom, soundRandom, withMobRand } from '../random.ts';
import { sEnv } from '../sound.ts';
import { type Mob, type Monster, soundState, adventure, clock, graphics, currentLocation, player, vfx } from '../state.ts';
import { CEILING_HEIGHT, CELL, MAP_WIDTH } from '../world.ts';
import { buildForm } from './build.ts';
import type { Body } from './kit.ts';
import { salaBody, tailSwish } from './beasts.ts';
import {
  BEAST_MOUTH,
  BIG_ROOT,
  HIDDEN,
  beastShade,
  isBig,
  morphEase,
  morphPairs,
  morphSink,
  shadowBeastScale,
  stained,
  taintOf,
  toward,
} from './lastking.ts';
import { KRAKEN_T } from './lords.ts';

/** まわりの飾りを付ける生き物（足もとの高さ y と向き yaw を持つ） */
type Mon = Monster & { y: number; yaw: number };
/** 音の時刻（sndReady の後なので、音の部品はある） */
const now = (): number => must(soundState.ctx, '音の部品').currentTime;
/** 生き物からプレイヤーまでの床の上の距離 */
const toPlayer = (m: Monster): number => Math.hypot(m.x - player.x, m.z - player.z);

/** 不死の王：まわりに立つ倒れた者の剣、霜の輪、冷たい霧、そばで鳴る低い音 */
export function lichAura(m: Mon, t: number): void {
  const sc = m.ty.scale || 1,
    dp = toPlayer(m);
  if (dp > 30) return;
  if (!m.swords) {
    const swords: NonNullable<Mon['swords']> = (m.swords = []);
    withMobRand(m, () => {
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + visualRandom() * 0.4,
          r = (1.7 + visualRandom() * 0.9) * sc;
        swords.push({
          x: m.x + Math.cos(a) * r,
          z: m.z + Math.sin(a) * r,
          tx: (visualRandom() - 0.5) * 0.5,
          tz: (visualRandom() - 0.5) * 0.5,
          h: 0.8 + visualRandom() * 0.5,
        });
      }
    });
  }
  for (const s of m.swords) {
    for (let y = 0; y < s.h; y += 0.12) addDynamicGlyph(s.x + s.tx * y, y, s.z + s.tz * y, glyphIndex('|'), 0.14, 0.42, 0.42, 0.48);
    addDynamicGlyph(s.x + s.tx * s.h, s.h, s.z + s.tz * s.h, glyphIndex('+'), 0.18, 0.55, 0.48, 0.32);
  }
  const n = 36;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + t * 0.05,
      r = (1.3 + 0.12 * Math.sin(t * 0.7 + k)) * sc;
    addDynamicGlyph(m.x + Math.cos(a) * r, 0.05, m.z + Math.sin(a) * r, glyphIndex(k % 3 ? '.' : '*'), 0.12, 0.45, 0.65, 0.9);
  }
  if (visualRandom() < 0.25) {
    const a = visualRandom() * 6.28,
      r = visualRandom() * 1.2 * sc;
    spawn(
      m.x + Math.cos(a) * r,
      0.15,
      m.z + Math.sin(a) * r,
      Math.cos(a) * 0.25,
      0.08,
      Math.sin(a) * 0.25,
      2.2,
      glyphIndex(pickVisual(['~', '.'])),
      0.22,
      0.3,
      0.4,
      0.55,
      0,
    );
  }
  if (dp < 14 && clock.gameTimeSeconds > (m.droneT || 0) && sndReady()) {
    m.droneT = clock.gameTimeSeconds + 3.2;
    const t0 = now(),
      o = sOut(m.x, m.z, 0.16);
    sEnv(sTone(t0, 'sine', 55, 52, 3, o), t0, 0.6, 2.3);
    sEnv(sTone(t0, 'sine', 82.5, 80, 3, o), t0, 0.8, 2.1, 0.5);
  }
}

/** 蜘蛛の女王：床に放射状の巣と、その上を走る子蜘蛛。口から垂れる糸 */
export function spiderAura(m: Mon, t: number): void {
  const sc = m.ty.scale || 1,
    dp = toPlayer(m);
  if (dp > 30) return;
  if (visualRandom() < 0.12) {
    const cy = Math.cos(m.yaw),
      sy = Math.sin(m.yaw),
      lx = (visualRandom() < 0.5 ? 1 : -1) * 0.03 * sc,
      lz = 0.62 * sc;
    spawn(m.x + lx * cy + lz * sy, m.y + 0.82 * sc, m.z - lx * sy + lz * cy, 0, -0.2, 0, 1.2, glyphIndex('.'), 0.12, 0.5, 1.0, 0.45, 1);
  }
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + 0.2;
    const dark = k % 3 === 0;
    for (let r = 0.5; r < 2.6; r += 0.28)
      addDynamicGlyph(
        m.x + Math.cos(a) * r * sc,
        0.04,
        m.z + Math.sin(a) * r * sc,
        glyphIndex(k % 2 ? '/' : '\\'),
        0.12,
        dark ? 0.14 : 0.38,
        dark ? 0.1 : 0.4,
        dark ? 0.18 : 0.48,
      );
  }
  for (let r = 0.9; r < 2.6; r += 0.55) {
    const n = Math.round(r * 14);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      addDynamicGlyph(m.x + Math.cos(a) * r * sc, 0.04, m.z + Math.sin(a) * r * sc, glyphIndex('.'), 0.1, 0.32, 0.34, 0.42);
    }
  }
  for (let k = 0; k < 5; k++) {
    const a = t * (0.5 + k * 0.13) + k * 1.3,
      r = (1.2 + 0.6 * Math.sin(t * 0.7 + k)) * sc;
    addDynamicGlyph(m.x + Math.cos(a) * r, 0.08, m.z + Math.sin(a) * r, glyphIndex('s'), 0.16, 0.75, 0.65, 0.95);
  }
}

/** ナーガの女王：床の水の輪、小さな蛇、そばで聞こえる息の音 */
export function nagaAura(m: Mon, t: number): void {
  const sc = m.ty.scale || 1,
    dp = toPlayer(m);
  if (dp > 30) return;
  for (let r = 1.1; r < 2.4; r += 0.45) {
    const n = Math.round(r * 16);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + t * 0.1 * (r > 1.6 ? -1 : 1);
      addDynamicGlyph(
        m.x + Math.cos(a) * r * sc,
        0.04 + 0.02 * Math.sin(t * 2 + k),
        m.z + Math.sin(a) * r * sc,
        glyphIndex('~'),
        0.12,
        0.2,
        0.5,
        0.55,
      );
    }
  }
  for (let k = 0; k < 4; k++) {
    const a = t * (0.4 + k * 0.11) + k * 1.6,
      r = (1.3 + 0.5 * Math.sin(t * 0.6 + k)) * sc;
    for (let q = 0; q < 4; q++) {
      const aa = a - q * 0.06;
      addDynamicGlyph(m.x + Math.cos(aa) * r, 0.08, m.z + Math.sin(aa) * r, glyphIndex(q ? '~' : 'n'), 0.15, 0.4, 0.85, 0.45);
    }
  }
  if (dp < 12 && clock.gameTimeSeconds > (m.hissT || 0) && sndReady()) {
    m.hissT = clock.gameTimeSeconds + 4 + soundRandom() * 3;
    const t0 = now();
    sEnv(sNoise(t0, 0.9, 'highpass', 3000, 0.7, sOut(m.x, m.z, 0.18)), t0, 0.15, 0.7);
  }
}

/** 古竜：まわりと下の宝（金貨・杯・箱）と、ときどき鼻から出る煙 */
export function dragonAura(m: Mon, _t: number): void {
  const sc = m.ty.scale || 1,
    dp = toPlayer(m);
  if (dp > 36) return;
  if (!m.hoard) {
    const hoard: NonNullable<Mon['hoard']> = (m.hoard = []);
    withMobRand(m, () => {
      for (let k = 0; k < 70; k++) {
        const a = visualRandom() * 6.28,
          r = (0.4 + visualRandom() * 0.9) * sc;
        hoard.push({
          x: m.x + Math.cos(a) * r,
          z: m.z + Math.sin(a) * r,
          y: 0.05 + visualRandom() * 0.15,
          ch: pickVisual(['$', 'o', '$', 'o', 'U', '#', '*']),
        });
      }
    });
  }
  for (const h of m.hoard)
    addDynamicGlyph(h.x, h.y, h.z, glyphIndex(h.ch), 0.2, h.ch === '*' ? 1.6 : 1.1, h.ch === '*' ? 1.4 : 0.85, h.ch === '*' ? 0.9 : 0.3);
  if (visualRandom() < 0.05) {
    const cy = Math.cos(m.yaw),
      sy = Math.sin(m.yaw),
      lx = 0.36 * sc,
      lz = 2.0 * sc;
    spawn(
      m.x + lx * cy + lz * sy,
      m.y + 0.25 * sc,
      m.z - lx * sy + lz * cy,
      (visualRandom() - 0.5) * 0.2,
      0.5,
      (visualRandom() - 0.5) * 0.2,
      2.4,
      glyphIndex('~'),
      0.3,
      0.35,
      0.32,
      0.3,
      0,
    );
  }
}

/**
 * 王の影：暗い霧と、一つ目の姿は床に落ちる七つ首の影（傷つくほど、体から光のかけらもこぼれる）、
 * 二つ目の姿は、炎の息を吐く時に一番大きな口から前へ流れる火の粒
 */
export function shadowAura(m: Mon & Pick<Mob, 'act'>, t: number): void {
  const sc = m.ty.scale || 1,
    dp = toPlayer(m);
  if (dp > 40) return;
  if (!m.phase2 && m.maxHp && (m.hp ?? NaN) / m.maxHp < 0.95 && visualRandom() < (1 - (m.hp ?? NaN) / m.maxHp) * 0.6) {
    const a = visualRandom() * 6.28,
      y = (0.4 + visualRandom() * 1.4) * sc;
    spawn(
      m.x + Math.cos(a) * 0.55 * sc,
      y,
      m.z + Math.sin(a) * 0.45 * sc,
      Math.cos(a) * 0.4,
      0.3,
      Math.sin(a) * 0.4,
      1.4,
      glyphIndex(pickVisual(['.', '+', '*'])),
      0.14,
      1.4,
      1.5,
      2.2,
      0,
    );
  }
  if (m.phase2 && m.act?.mv.name === '炎の息' && m.act.phase === 'rest' && m.act.mv.rest - m.act.left < 0.7) {
    const cy = Math.cos(m.yaw),
      sy = Math.sin(m.yaw),
      [hx, hy, hz] = BEAST_MOUTH,
      x = m.x + (hx * cy + hz * sy) * sc,
      y = m.y + hy * sc,
      z = m.z + (hz * cy - hx * sy) * sc;
    // 口は体の真ん中から外れているので、帯（体の正面のまっすぐな線）の上の1点へ落ちるように向ける
    for (let q = 0; q < 9; q++) {
      const d = 4 + visualRandom() * 10,
        w = (visualRandom() - 0.5) * 1.8,
        life = 0.3 + d * 0.025;
      spawn(
        x,
        y,
        z,
        (m.x + sy * d + cy * w - x) / life,
        (m.y + 0.2 - y) / life,
        (m.z + cy * d - sy * w - z) / life,
        life,
        glyphIndex(pickVisual(['^', '*', "'", '~'])),
        0.24,
        2.6,
        0.7 + visualRandom() * 0.9,
        0.2,
        0,
      );
    }
  }
  // 一つ目の姿の足元からは、七つ首の獣の形の影が、体の正面へ伸びる（傷つくほど、赤く濃くなる。技の当たる所の印より目立たない明るさにする）
  if (m.ty.form === 'shadowking') {
    const cy = Math.cos(m.yaw),
      sy = Math.sin(m.yaw),
      hurt = taintOf(m),
      grow = Math.min(1, sc / 1.5);
    beastShade(t, hurt, (x, z, yaw, b, eye) =>
      addDynamicGlyph(
        m.x + (x * cy + z * sy) * sc,
        eye ? 0.08 : 0.05,
        m.z + (z * cy - x * sy) * sc,
        glyphIndex(eye ? '*' : '#'),
        (eye ? 0.42 : 0.27) * grow,
        eye ? 1.3 + 0.9 * hurt : (0.2 + 0.2 * hurt) * b,
        eye ? 0.3 : 0.025 * b,
        eye ? 0.14 : (0.07 - 0.02 * hurt) * b,
        1,
        m.yaw + yaw,
      ),
    );
  }
  if (visualRandom() < 0.2) {
    const a = visualRandom() * 6.28,
      r = visualRandom() * 0.9 * sc;
    spawn(
      m.x + Math.cos(a) * r,
      0.2,
      m.z + Math.sin(a) * r,
      Math.cos(a) * 0.2,
      0.25,
      Math.sin(a) * 0.2,
      2.6,
      glyphIndex(pickVisual(['~', '%'])),
      0.26,
      0.16,
      0.1,
      0.26,
      0,
    );
  }
}

/** 王の影の変身にかかる秒 */
export const MORPH_SEC = 3.4;
/**
 * 王の影の変身：MORPH_SEC 秒かけて、六枚の羽が六本の首へ伸び、王は黒い海へ沈んで、一番大きな首になって上がる（MONSTER_TYPES.final2）。
 * その間は攻撃が効かない（技も出さない）。地鳴りと揺れと光、飛び散るかけらと落ちる闇、低い和音。伝言は2つ（2つ目は、一番大きな首が上がる頃）
 */
export function transformShadow(b: Monster & { form: Body }): void {
  const R = must(adventure.history, '年代記').rulers,
    last = nth(R, R.length - 1);
  b.phase2 = true;
  b.invulnT = MORPH_SEC;
  sRumble(1.0, 3.2);
  vfx.shake = Math.max(vfx.shake, 0.8);
  vfx.flash = Math.max(vfx.flash, 0.5);
  const sc = b.ty.scale || 3;
  for (let q = 0; q < 60; q++) {
    const a = visualRandom() * 6.28;
    spawn(
      b.x + Math.cos(a) * 0.3,
      2.8 * sc,
      b.z + Math.sin(a) * 0.3,
      Math.cos(a) * 3,
      2 + visualRandom() * 3,
      Math.sin(a) * 3,
      1.6 + visualRandom(),
      glyphIndex(pickVisual(['/', '\\', '<', '>', '^'])),
      0.28,
      2.8,
      1.3,
      0.5,
      0,
    );
  }
  for (let q = 0; q < 70; q++) {
    const a = visualRandom() * 6.28,
      r = visualRandom() * 0.9 * sc;
    spawn(
      b.x + Math.cos(a) * r,
      0.5 + visualRandom() * 1.8 * sc,
      b.z + Math.sin(a) * r,
      Math.cos(a) * 0.6,
      -0.4 - visualRandom(),
      Math.sin(a) * 0.6,
      2.2,
      glyphIndex(pickVisual(['%', '#', '~'])),
      0.3,
      0.3,
      0.22,
      0.5,
      1,
    );
  }
  if (sndReady()) {
    const t0 = now(),
      o = sOut(b.x, b.z, 0.3);
    for (const f of [55, 82.5, 110, 164.8]) sEnv(sTone(t0, 'sawtooth', f, f * 0.97, 3.5, o), t0, 0.4, 3, 0.25);
  }
  const from = b.form;
  // 二つ目の姿は一つ目の大きさのまま。背が高いので、天井に収まらない所だけ縮める（階が無い時は縮めない）
  const ceilH = currentLocation.level
    ? (currentLocation.level.ceil[Math.floor(b.z / CELL) * MAP_WIDTH + Math.floor(b.x / CELL)] ?? CEILING_HEIGHT)
    : Infinity;
  const col: Color = [1.0, 0.42, 0.3],
    final2 = {
      ...b.ty,
      form: 'shadowbeast',
      sk: 'final2',
      scale: shadowBeastScale(b.ty.scale, ceilH),
      speed: (b.ty.speed || 0.8) * 1.35,
      col,
      verb: '黒い海から上がった、七つの首と十本の角の獣',
    };
  MONSTER_TYPES['final2'] = final2;
  b.ty = final2;
  b.form = withMobRand(b, () => buildForm(b.ty));
  b.morph = { from, t0: clock.gameTimeSeconds, dur: MORPH_SEC, pairs: morphPairs(from, b.form) };
  msg(say`<b style="color:#a98cff">&amp;</b>六枚の羽が裂け、六本の首になって伸びていく。王は、黒い海へ沈んだ。`);
  setTimeout(
    () => msg(say`<b style="color:#a98cff">&amp;</b>${last.title}${last.name}の影が、七本目の首になって、海から上がった。`),
    MORPH_SEC * 600,
  );
}

/** 姿を変える途中を描く：次の姿の文字が、前の姿の文字から飛んでくる（王の影は shadowMorph）。終わったら morph を消して false を返す（描いたら true） */
export function drawMorph(m: Mon & { form: Body }): boolean {
  const M = must(m.morph, '姿を変える途中 morph'),
    f = clamp((clock.gameTimeSeconds - M.t0) / M.dur, 0, 1);
  if (f >= 1) {
    m.morph = null;
    return false;
  }
  if (M.pairs) {
    shadowMorph(m, M.from, M.pairs, f);
    return true;
  }
  const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2,
    sc = m.ty.scale,
    cy = Math.cos(m.yaw),
    sy = Math.sin(m.yaw),
    F = M.from,
    n = F.length;
  for (let i = 0; i < m.form.length; i++) {
    const p = nth(m.form, i),
      q = nth(F, (i * 7) % n),
      lx = (q.x + (p.x - q.x) * e) * sc,
      ly = (q.y + (p.y - q.y) * e) * sc + Math.sin(f * Math.PI) * 0.3 * sc * Math.sin(i),
      lz = (q.z + (p.z - q.z) * e) * sc,
      col = p.col || m.ty.col,
      k = (f < 0.5 ? q.b : p.b) * 0.62 * (0.8 + 0.6 * Math.sin(f * Math.PI));
    addDynamicGlyph(
      m.x + lx * cy + lz * sy,
      m.y + ly,
      m.z - lx * sy + lz * cy,
      f < 0.5 ? q.g : p.g,
      (f < 0.5 ? q.s : p.s) * sc,
      col[0] * k,
      col[1] * k,
      col[2] * k,
      0,
      0,
    );
  }
  return true;
}
/**
 * 王の影の変身の途中（進み f）：羽が1枚ずつ、同じ側の首へ伸びる。王の体は床の下（黒い海）へ沈み、獣の胴と足が海から上がり、最後に一番大きな首が胸から伸びる。
 * 床より下の点と、目の反対を向く面の点は描かない
 */
function shadowMorph(m: Mon & { form: Body }, from: Body, pairs: Int32Array, f: number): void {
  const sc = m.ty.scale,
    cy = Math.cos(m.yaw),
    sy = Math.sin(m.yaw),
    ex = graphics.camera.position.x - m.x,
    ez = graphics.camera.position.z - m.z,
    elx = (ex * cy - ez * sy) / sc,
    ely = (graphics.camera.position.y - m.y) / sc,
    elz = (ex * sy + ez * cy) / sc;
  const put = (x: number, y: number, z: number, g: number, s: number, col: Color, k: number): void =>
    addDynamicGlyph(
      m.x + (x * cy + z * sy) * sc,
      m.y + y * sc,
      m.z + (z * cy - x * sy) * sc,
      g,
      s * sc,
      col[0] * k,
      col[1] * k,
      col[2] * k,
      0,
      0,
    );
  // 沈む王
  const down = morphSink(f);
  if (down < 1)
    for (const q of from) {
      if (q.part !== 'king' && q.part !== 'skirt') continue;
      const y = q.y - down * 4.6;
      if (y < 0 || (q.n && toward(q.n, elx - q.x, ely - y, elz - q.z) < HIDDEN)) continue;
      put(q.x, y, q.z, q.g, q.s, q.col ?? m.ty.col, q.b * 0.62 * (1 - 0.4 * down));
    }
  for (let i = 0; i < m.form.length; i++) {
    const p = nth(m.form, i),
      pi = nth(pairs, i),
      e = morphEase(p, f),
      col = p.col ?? m.ty.col;
    let [x, y, z] = [p.x, p.y, p.z];
    if (pi !== -1) {
      if (pi < -1 && e < 0.04) continue;
      const q = nth(from, pi < 0 ? -2 - pi : pi),
        // 伸びる途中は、外と上へふくらむ弧を通る
        arc = Math.sin(e * Math.PI) * 0.35;
      x = q.x + (p.x - q.x) * e + Math.sign(q.x) * arc;
      y = q.y + (p.y - q.y) * e + arc;
      z = q.z + (p.z - q.z) * e + arc;
      if (p.n && e > 0.3 && toward(p.n, elx - x, ely - y, elz - z) < HIDDEN) continue;
      if (e < 0.5) {
        const c = q.part === 'feather' ? stained(q, q.col ?? m.ty.col, 1) : (q.col ?? m.ty.col);
        put(x, y, z, q.g, q.s, c, q.b * 0.62 * (1 + 2 * e));
      } else put(x, y, z, p.g, p.s, col, p.b * 0.62 * (2 - e * 1.0));
      continue;
    }
    if (e <= 0) continue;
    if (isBig(p)) {
      x = BIG_ROOT[0] + (x - BIG_ROOT[0]) * e;
      y = BIG_ROOT[1] + (y - BIG_ROOT[1]) * e;
      z = BIG_ROOT[2] + (z - BIG_ROOT[2]) * e;
    } else if (p.part === 'sea') {
      x *= e;
      z *= e;
    } else y -= (1 - e) * 2.6;
    if (y < 0 || (p.n && toward(p.n, elx - x, ely - y, elz - z) < HIDDEN)) continue;
    put(x, y, z, p.g, p.s, col, p.b * 0.62);
  }
}

/** 深みの主の水：頭のまわりと、触手が水面を破る所の泡、波の輪、沈んだ神殿の灯り */
export function krakenAura(m: Mon, t: number): void {
  const sc = m.ty.scale || 1,
    dp = toPlayer(m);
  if (dp > 36) return;
  const cy = Math.cos(m.yaw),
    sy = Math.sin(m.yaw);
  const at = (lx: number, lz: number): [number, number] => [m.x + (lx * cy + lz * sy) * sc, m.z + (-lx * sy + lz * cy) * sc];
  for (let q = 0; q < 26; q++) {
    const a = (q / 26) * Math.PI * 2 + t * 0.2,
      r = 0.62 + 0.06 * Math.sin(t * 3 + q),
      p = at(Math.cos(a) * r, Math.sin(a) * r);
    addDynamicGlyph(p[0], 0.08 + 0.05 * Math.abs(Math.sin(t * 2.4 + q)), p[1], glyphIndex(q % 3 ? '~' : '^'), 0.15, 0.75, 0.85, 0.95);
  }
  KRAKEN_T.forEach((c, k) => {
    const b = nth(c, 0),
      rr = 0.18 + 0.06 * Math.sin(t * 1.5 + k);
    for (let q = 0; q < 9; q++) {
      const a = (q / 9) * Math.PI * 2,
        p = at(b[0] + Math.cos(a) * rr, b[2] + Math.sin(a) * rr);
      addDynamicGlyph(p[0], 0.07, p[1], glyphIndex(q % 2 ? '~' : '^'), 0.13, 0.6, 0.75, 0.85);
    }
  });
  for (let k = 0; k < 3; k++) {
    const rr = (1.0 + k * 0.45 + 0.1 * Math.sin(t + k)) * sc,
      n = Math.round(rr * 10);
    for (let q = 0; q < n; q++) {
      const b = (q / n) * Math.PI * 2 + t * 0.05 * (k % 2 ? 1 : -1);
      addDynamicGlyph(m.x + Math.cos(b) * rr, 0.05, m.z + Math.sin(b) * rr, glyphIndex('~'), 0.13, 0.18, 0.38, 0.5);
    }
  }
  if (!m.lamps) {
    const lamps: NonNullable<Mon['lamps']> = (m.lamps = []);
    withMobRand(m, () => {
      for (let k = 0; k < 6; k++) {
        const a = visualRandom() * 6.28,
          r = (2.4 + visualRandom() * 1.2) * sc;
        lamps.push([m.x + Math.cos(a) * r, m.z + Math.sin(a) * r, visualRandom() * 6]);
      }
    });
  }
  for (const L of m.lamps) {
    const b = 0.6 + 0.4 * Math.sin(t * 0.9 + L[2]);
    addDynamicGlyph(L[0], 0.12 + 0.04 * Math.sin(t + L[2]), L[1], glyphIndex('*'), 0.2, 1.2 * b, 0.95 * b, 0.5 * b);
  }
  if (visualRandom() < 0.12) {
    const c = nth(nth(KRAKEN_T, Math.floor(visualRandom() * KRAKEN_T.length)), 0),
      p = at(c[0], c[2]);
    for (let q = 0; q < 6; q++)
      spawn(
        p[0],
        0.1,
        p[1],
        (visualRandom() - 0.5) * 1.2,
        1 + visualRandom() * 1.5,
        (visualRandom() - 0.5) * 1.2,
        0.8,
        glyphIndex(pickVisual(["'", '.', ','])),
        0.14,
        0.7,
        0.85,
        0.95,
        1,
      );
  }
}

/** 猟犬の跡：火の猟犬の後ろの火花、氷の猟犬の凍った息、光の猟犬の残像 */
export function houndAura(m: Mon & { form: Body }, _t: number): void {
  const sc = m.ty.scale || 1,
    mv = m.moving || 0,
    h = m.ty.hound,
    cy = Math.cos(m.yaw),
    sy = Math.sin(m.yaw);
  if (toPlayer(m) > 26) return;
  if (h === 'fire' && mv > 0.3 && visualRandom() < 0.12) {
    const lz = -0.35 * sc;
    spawn(
      m.x + lz * sy + (visualRandom() - 0.5) * 0.2,
      0.06,
      m.z + lz * cy + (visualRandom() - 0.5) * 0.2,
      (visualRandom() - 0.5) * 0.2,
      0.4 + visualRandom() * 0.5,
      (visualRandom() - 0.5) * 0.2,
      0.4,
      glyphIndex(pickVisual(["'", '.'])),
      0.09,
      2.6,
      1.2,
      0.35,
      0,
    );
  }
  if (h === 'ice' && visualRandom() < 0.12) {
    // 鼻先（形の中の奥行き 0.98・高さ 0.99）から吐く
    const lz = 0.98 * sc;
    const ice = visualRandom() < 0.15;
    spawn(
      m.x + lz * sy + (visualRandom() - 0.5) * 0.1,
      m.y + 0.99 * sc,
      m.z + lz * cy + (visualRandom() - 0.5) * 0.1,
      sy * 0.18,
      -0.12,
      cy * 0.18,
      1.6,
      glyphIndex(ice ? '*' : pickVisual(['~', '.'])),
      ice ? 0.08 : 0.18,
      ice ? 1.5 : 0.62,
      ice ? 1.8 : 0.86,
      ice ? 2.1 : 1.2,
      0,
    );
  }
  if (h === 'light') {
    m.ghosts = m.ghosts || [];
    if (mv > 0.3 && clock.gameTimeSeconds - (m.ghostT || 0) > 0.12) {
      m.ghostT = clock.gameTimeSeconds;
      m.ghosts.push({ x: m.x, y: m.y, z: m.z, yaw: m.yaw, t: clock.gameTimeSeconds });
      if (m.ghosts.length > 3) m.ghosts.shift();
    }
    for (const gh of m.ghosts) {
      const age = clock.gameTimeSeconds - gh.t;
      if (age > 0.5) continue;
      const k = (1 - age / 0.5) * 0.5,
        c2 = Math.cos(gh.yaw),
        s2 = Math.sin(gh.yaw);
      // 4つに1つの点だけ（体の点は300ほどあり、残像3つで描く文字が増えすぎる。まばらな方が残像らしい）
      for (let i = 0; i < m.form.length; i += 4) {
        const p = nth(m.form, i);
        if (p.part === 'orbit') continue;
        const lx = p.x * sc,
          ly = p.y * sc,
          lz = p.z * sc;
        addDynamicGlyph(gh.x + lx * c2 + lz * s2, gh.y + ly, gh.z - lx * s2 + lz * c2, p.g, p.s * sc, 1.0 * k, 0.95 * k, 0.75 * k, 0, 0);
      }
    }
  }
}

/** サラマンダー：尾の先の炎から、ときどき火の粉（尾と一緒に振れる） */
export function salamanderAura(m: Mon, t: number): void {
  if (toPlayer(m) > 24 || visualRandom() > 0.08) return;
  const sc = m.ty.scale || 1,
    cy = Math.cos(m.yaw),
    sy = Math.sin(m.yaw),
    lz = salaBody.z0 * sc,
    lx = tailSwish(m, t, salaBody.tailZ - salaBody.z0) * sc;
  spawn(
    m.x + lx * cy + lz * sy,
    // 歩く時は、炎と一緒に上下する（drawMonster0 の bob と同じ）
    0.12 + Math.abs(Math.sin(m.walk ?? 0)) * 0.04 * (m.moving || 0) * sc,
    m.z - lx * sy + lz * cy,
    (visualRandom() - 0.5) * 0.2,
    -0.1,
    (visualRandom() - 0.5) * 0.2,
    0.5,
    glyphIndex(pickVisual(["'", '.'])),
    0.09,
    2.6,
    1.2,
    0.35,
    1,
  );
}

/** 沼の生き物：足もとの泥の輪、浮かぶ泡、体から垂れる滴 */
export function bogAura(m: Mon, t: number): void {
  const sc = m.ty.scale || 1;
  if (toPlayer(m) > 26) return;
  for (let r = 0.95; r < 1.6; r += 0.3) {
    const n = Math.round(r * 16);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + t * 0.08 * (r > 1.2 ? -1 : 1);
      addDynamicGlyph(m.x + Math.cos(a) * r * sc, 0.04, m.z + Math.sin(a) * r * sc, glyphIndex('~'), 0.13, 0.28, 0.24, 0.16);
    }
  }
  if (visualRandom() < 0.06) {
    const a = visualRandom() * 6.28,
      r = visualRandom() * 0.7 * sc;
    spawn(
      m.x + Math.cos(a) * r,
      0.15,
      m.z + Math.sin(a) * r,
      0,
      0.25,
      0,
      1.6,
      glyphIndex(pickVisual(['o', '.'])),
      0.14,
      0.7,
      0.95,
      0.45,
      0,
    );
  }
  if (visualRandom() < 0.1) {
    const a = visualRandom() * 6.28,
      r = 0.5 * sc;
    spawn(
      m.x + Math.cos(a) * r,
      0.9 * sc,
      m.z + Math.sin(a) * r,
      0,
      -0.2,
      0,
      1.2,
      glyphIndex(pickVisual([',', '.'])),
      0.12,
      0.5,
      0.38,
      0.24,
      1,
    );
  }
}
