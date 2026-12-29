import { eelLift } from '../moves.ts';
import { screened } from '../cover.ts';
import { lurchOf } from '../feel.ts';
import { lookup, must, nth } from '../array.ts';
import { glyphIndex, SWAPSET } from '../glyphs.ts';
import { MARK_HEIGHTS, markHeight } from '../hud.ts';
import { cellLight, litScale } from '../lightmap.ts';
import { addDynamicGlyph, spawn } from '../particles.ts';
import { clamp } from '../rng.ts';
import { wave } from '../math.ts';
import { visualRandom, withMobRand } from '../random.ts';
import { keyLight } from '../shades.ts';
import { inSight } from '../sight.ts';
import { type Mob, clock, graphics, player, ui } from '../state.ts';
import { bodyUnseen } from '../monsters.ts';
import { drawTell } from '../tells.ts';
import { flashK } from '../calm.ts';
import { SHOT_CHARGE, handOf } from '../foeshots.ts';
import { drawMark } from '../status.ts';
import {
  bogAura,
  dragonAura,
  drawMorph,
  houndAura,
  krakenAura,
  lichAura,
  nagaAura,
  salamanderAura,
  shadowAura,
  spiderAura,
} from './auras.ts';
import { KRAKEN, KRAKEN_SINK, KRAKEN_WATER, dragonSleepForm, krakenHead, tailSwish } from './beasts.ts';
import { withBacking } from './backing.ts';
import type { Body, Glyph } from './kit.ts';
import { fineInk, royalLight } from './royal-light.ts';
import { nearInk } from './near-ink.ts';
import { HIDDEN, RIM, gapeAt, lastPose, mawGlow, poseAt, stained, toward } from './lastking.ts';
import { beastSleep } from './lords.ts';

/** 体の明暗：灯りの側を明るくする割合と、反対側を暗くする割合（敵の読みやすさのため、暗い側も形が読める明るさを残す） */
const LIT_SIDE = 0.2,
  DARK_SIDE = 0.62;
/** 明暗を付けない部位（自分で光る物） */
const GLOWING = new Set(['core', 'shead', 'eye', 'flame', 'pulse', 'maw', 'orbit', 'wisp']);

/**
 * 体の地の明るさ（色に掛ける割合）・まわりの明かりを受ける割合・目から遠ざける長さ（丸の直径の倍）と、
 * 目に近い丸を縮める距離（m。近い方で消える。体に入り込まれた時に、画面をふさがないように）
 */
const BACK_K = 0.022,
  BACK_LIT = 0.04,
  BACK_AWAY = 0.4,
  BACK_GONE = [0.8, 1] as const;

const evenOf = new WeakMap<Body, Glyph[]>();
/**
 * 形の点を、どれも同じ欄を同じ順に持つ物へ写した物。形を作る所では点ごとに持つ欄が違い、そのまま描くと、JS のエンジンが点ごとに欄を探すので遅い
 * （王の影で1フレームに約1ミリ秒）。形は作った後に変わらないので、形ごとに1回だけ写す
 */
function even(form: Body): Glyph[] {
  let a = evenOf.get(form);
  if (!a) {
    a = form.map((p) => ({
      x: p.x,
      y: p.y,
      z: p.z,
      g: p.g,
      s: p.s,
      b: p.b,
      part: p.part,
      ph: p.ph,
      piv: p.piv,
      pz: p.pz,
      col: p.col,
      n: p.n,
      eg: p.eg,
      ec: p.ec,
      eb: p.eb,
      cx: p.cx,
      cy: p.cy,
      cz: p.cz,
      sd: p.sd,
      ti: p.ti,
      fh: p.fh,
      hx: p.hx,
      hy: p.hy,
      hz: p.hz,
      gl: p.gl,
      // 無い時に欄ごと無い物（exactOptionalPropertyTypes）は、読む側が NaN として扱うので NaN を入れる
      r: p.r ?? NaN,
      th: p.th ?? NaN,
      sp: p.sp ?? NaN,
      da: p.da ?? NaN,
      back: p.back,
    }));
    evenOf.set(form, a);
  }
  return a;
}
const facingOf = new WeakMap<Body, Float32Array>();
/** 形の点ごとの、外を向く向き（面の向きの分かる点はその向き、ほかは体の芯からの向き。自分で光る点は 0）。構えで動いた後も、動く前の向きで足りる */
function facing(form: Body): Float32Array {
  let a = facingOf.get(form);
  if (!a) {
    a = new Float32Array(form.length * 3);
    form.forEach((p, i) => {
      if (GLOWING.has(p.part)) return;
      const y = p.y - 0.55,
        l = Math.hypot(p.x, y, p.z) + 0.1;
      must(a).set(p.n ?? [p.x / l, y / l, p.z / l], i * 3);
    });
    facingOf.set(form, a);
  }
  return a;
}

/** 描く生き物（makeMonster が、足もとの高さ・向き・揺れと歩きの位相・歩いている度合い・明るさ・形を必ず入れる） */
type Mon = Mob & { y: number; yaw: number; ph: number; walk: number; moving: number; glow: number; form: Body };

// the deep lord's tentacles: columns of glyphs rising out of the water around the body, swaying
/** 深みの主の触手：体のまわりの水から立ち上がり、揺れる文字の柱（水から出ている度合い rise が小さい時は描かない） */
export function drawTentacles(m: Mon, t: number): void {
  const ty = m.ty,
    sc = ty.scale,
    c = ty.col,
    rise = m.rise || 0;
  if (rise < 0.05) return;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + m.ph,
      r0 = 1.2 * sc * 0.55,
      bx = m.x + Math.cos(a) * r0,
      bz = m.z + Math.sin(a) * r0,
      h = (1.4 + 0.8 * Math.sin(k * 1.7)) * sc * 0.5 * rise;
    for (let j = 0; j * 0.22 < h; j++) {
      const q = j * 0.22,
        sw = (Math.sin(t * 1.6 + k + q * 1.8) * 0.35 * q) / Math.max(h, 0.1);
      addDynamicGlyph(
        bx + Math.cos(a) * sw,
        0.05 + q,
        bz + Math.sin(a) * sw,
        glyphIndex(j % 2 ? 'S' : 's'),
        0.26 * (1 - (q / h) * 0.5),
        c[0] * 1.4,
        c[1] * 1.4,
        c[2] * 1.4,
      );
    }
  }
}

/**
 * クラーケンの立ち上がる腕：頭の横と後ろの水から4本。水から出ている度合い rise で伸び、先は外へ鉤のように巻いて揺れる。
 * 背は藍から青緑へ、巻く内側に薄紅の吸盤（rise が小さい時は描かない）
 */
export function krakenArms(m: Mon, t: number): void {
  const rise = m.rise || 0;
  if (rise < 0.05) return;
  const sc = m.ty.scale,
    W = KRAKEN_WATER,
    K = KRAKEN,
    cy = Math.cos(m.yaw),
    sy = Math.sin(m.yaw),
    at = (lx: number, ly: number, lz: number, g: string, s: number, col: readonly [number, number, number], b: number): void =>
      addDynamicGlyph(
        m.x + (lx * cy + lz * sy) * sc,
        m.y + ly * sc,
        m.z + (-lx * sy + lz * cy) * sc,
        glyphIndex(g),
        s * sc,
        col[0] * b,
        col[1] * b,
        col[2] * b,
      );
  [1.6, -1.6, 2.5, -2.5].forEach((a0, k) => {
    const h = (0.62 + 0.18 * Math.sin(k * 1.7 + 0.6)) * rise,
      ds = 0.055,
      N = Math.max(2, Math.round(h / ds)),
      ox = Math.sin(a0),
      oz = Math.cos(a0),
      r0 = krakenHead.r(W) + 0.18;
    let r = r0,
      y = W;
    for (let i = 0; i <= N; i++) {
      const f = i / N,
        // 縦からの傾き：根もとはまっすぐ、先の4割で外へ巻き下がる。揺れは先ほど大きい
        al = 0.15 + 2.5 * Math.max(0, (f - 0.6) / 0.4) ** 1.5 + Math.sin(t * 1.4 + k * 1.9 + f * 2.2) * 0.3 * f,
        w = 0.085 * (1 - 0.75 * f),
        px = ox * r,
        pz = oz * r,
        // 巻く内側（腕の進む向きを、外の側から見て内へ90度）
        ix = -Math.cos(al),
        iy = Math.sin(al),
        tcol = f > 0.55 ? K.skin : K.top;
      // 明るさは体と同じく m.glow を掛ける（当たって光る・照準の先で明るくなる）
      at(px, y, pz, i % 2 ? '%' : '#', 0.09, tcol, 0.95 * m.glow);
      at(px + oz * w, y, pz - ox * w, ':', 0.07, tcol, 0.7 * m.glow);
      at(px - oz * w, y, pz + ox * w, ':', 0.07, tcol, 0.7 * m.glow);
      if (i % 2 === 0) at(px + ox * ix * w, y + iy * w, pz + oz * ix * w, 'o', 0.06 + 0.03 * (1 - f), K.sucker, 0.95 * m.glow);
      r += Math.sin(al) * ds;
      y += Math.cos(al) * ds;
    }
  });
}

/** 生き物を描く：攻撃を溜めている間は頭の上に !、当たって光っている間は明るく描く（hitGlow。__test.hideMonster で隠した物は描かない） */
export function drawMonster(m: Mon, t: number): void {
  if (m.drawHide || screened(m)) return; // __test.hideMonster: not drawn for a moment (its light stays)
  if (m.down !== undefined) return; // 骨の山（崩れた体は src/lib/debris.ts が描く）
  if ((m.wind ?? 0) > 0 || (m.charge ?? 0) > 0) drawTell(m, markY(m));
  if (m.visible && !m.dead && !m.hidden && (m.charge ?? 0) > 0) {
    const f = 1 - (m.charge ?? 0) / SHOT_CHARGE,
      h = handOf(m);
    addDynamicGlyph(h[0], h[1], h[2], glyphIndex('*'), 0.15 + 0.25 * f, 1.85, 1.4, 0.48);
  }
  drawMonster1(m, t, hitGlow(m));
}
/** 当たって光っている間の明るさの倍率の山 */
const HIT_GLOW = 2.4;
/** 当たって光る残りの秒がこれより短くなると、倍率を 1 へ下げていく（当たって光るのは 0.22 から 0.35 秒なので、初めの 0.12 から 0.25 秒は山のまま） */
const HIT_FADE = 0.1;
/** 照準の先の明るさの倍率 */
const AIM_GLOW = 1.9;
/** 当たって光っている間の明るさの倍率（光っていなければ 1） */
function hitGlow(m: Mon): number {
  const ht = m.hitT ?? 0;
  return ht > 0 ? 1 + (HIT_GLOW - 1) * clamp(ht / HIT_FADE, 0, 1) : 1;
}
/**
 * 明るくする倍率 k を、画面での見かけの大きさ（体の大きさ ÷ カメラからの床の上の距離）で弱めた物。見かけが BIG[0] までは k のまま、BIG[1] で増やす分を BIG[2] 倍にする
 * （大きな体が近くで画面を覆うと、同じ倍率でも、たくさんの文字の光が重なって、光のにじみで体が白く飛ぶため。トロルが 4.5 の所で見かけ 0.36、1.8 の所で 0.89）
 */
const BIG = [0.2, 0.6, 0.25] as const;
function glowBoost(m: Mon, k: number): number {
  const cam = graphics.camera.position,
    size = m.ty.scale / Math.max(0.5, Math.hypot(m.x - cam.x, m.z - cam.z)),
    f = clamp((size - BIG[0]) / (BIG[1] - BIG[0]), 0, 1);
  return 1 + (k - 1) * (1 - (1 - BIG[2]) * f);
}
/** 状態異常 */
export type Ailment = 'burn' | 'poison' | 'chill';
/**
 * 状態異常の体の色：寄せる色 col（3つの平均の明るさにそろえてから混ぜるので、明るさは変えない）と、寄せる強さの山 k。
 * 燃える体は、下から上へ昇る波で強さを揺らし、少し暗くし（AIL_BURN_DIM。床の火の明かりと光のにじみで、金色に飛ばないように）、毒の体は、点ごとにずれてゆっくり脈打つように強さを揺らし、暗くする（AIL_POISON_DIM。まだらに見える）
 */
export const AIL_TINT = {
  burn: { col: [1.9, 0.38, 0.08], k: 0.8 },
  poison: { col: [0.55, 1.5, 0.2], k: 0.75 },
  chill: { col: [0.45, 0.82, 1.45], k: 0.85 },
} as const;
/** 燃える体を暗くする割合の山 */
export const AIL_BURN_DIM = 0.25;
/** 毒の体が脈打つ時に暗くする割合の山 */
export const AIL_POISON_DIM = 0.45;
/** 残りの秒がこれより短くなると、体の色を元の色へ戻していく */
export const AIL_FADE = 1;
/** 体の色をその状態の色に寄せる強さの山（その状態でなければ 0。残りが AIL_FADE 秒を切ると 0 へ下がる） */
export function ailK(m: Mob, kind: Ailment): number {
  const v = m.st?.[kind] ?? 0;
  return v > 0 && !m.dead ? AIL_TINT[kind].k * clamp(v / AIL_FADE, 0, 1) : 0;
}
/** 色 c を、強さ k で色 col に寄せる（col は、c の3つの平均の明るさにそろえてから混ぜる） */
export function tintCol(c: readonly number[], col: readonly number[], k: number): [number, number, number] {
  const lum = (nth(c, 0) + nth(c, 1) + nth(c, 2)) / 3,
    fl = (nth(col, 0) + nth(col, 1) + nth(col, 2)) / 3,
    f = (j: 0 | 1 | 2) => nth(c, j) * (1 - k) + (nth(col, j) * lum * k) / fl;
  return [f(0), f(1), f(2)];
}
/** 頭の上の状態異常の印：状態、文字、色、大きさの倍率（燃える・毒・凍えるの順に、左から並べる。^ は細く小さく見えるので大きめ） */
export const AIL_MARK = [
  ['burn', '^', [2.6, 0.75, 0.15], 1.45],
  ['poison', 'o', [1.1, 2.1, 0.35], 1],
  ['chill', '*', [0.7, 1.25, 2.2], 1],
] as const;
/** 印の大きさと、並べる間 */
export const AIL_MARK_SIZE = 0.42,
  AIL_MARK_GAP = 0.42;
/** 残りの秒がこれより短くなると、印が瞬く */
export const AIL_BLINK = 0.6;
/**
 * 頭の上の状態異常の印：今かかっている状態ごとに1つ、カメラに向けて立てた文字を、ほかの頭の上の印（z・!・?）より上に、横に並べる。
 * 残りが AIL_BLINK 秒を切ると瞬く。近いほど暗め（眩しくしない）。置いた印の数を返す（何もかかっていなければ 0）。
 * 倒れた・化けている物と、体が描かれない所（プレイヤーから 44 より遠い・水に潜った・沼に沈んだ・3 より遠い茂みの中。bodyUnseen）には置かない（印で居場所が分からないように）
 */
export function drawAilMarks(m: Mob, t: number): number {
  const st = m.st;
  if (!st || m.dead || m.hidden) return 0;
  const on = AIL_MARK.filter(([k]) => (st[k] ?? 0) > 0);
  if (!on.length) return 0;
  const dp = Math.hypot(m.x - player.x, m.z - player.z);
  if (dp > 44 || bodyUnseen(m, dp)) return 0;
  const cam = graphics.camera.position,
    vx = m.x - cam.x,
    vz = m.z - cam.z,
    len = Math.hypot(vx, vz),
    // カメラから見て右の向き
    rx = len > 1e-6 ? -vz / len : 1,
    rz = len > 1e-6 ? vx / len : 0,
    y = (m.y ?? 0) + markY(m) + 0.4,
    near = clamp(dp / 4, 0.5, 1);
  on.forEach(([k, g, col, sz], n) => {
    const off = (n - (on.length - 1) / 2) * AIL_MARK_GAP,
      b = (st[k] ?? 0) < AIL_BLINK ? 1 - (0.5 - 0.5 * Math.sin(t * 18)) * flashK() : 1;
    addDynamicGlyph(
      m.x + rx * off,
      y,
      m.z + rz * off,
      glyphIndex(g),
      AIL_MARK_SIZE * sz,
      col[0] * near * b,
      col[1] * near * b,
      col[2] * near * b,
    );
  });
  return on.length;
}
/** 頭の上の印の、足もとからの高さ（クラーケンは外套の上・深みの主は 2.2・王の影は MARK_HEIGHTS・主と忘れられた獣は 1.9 に体の大きさを掛けた物・ほかは markHeight） */
function markY(m: Mob): number {
  if (m.ty.form === 'eel') return 0.88;
  const sc = m.ty.scale;
  return m.ty.habitat === 'deep'
    ? m.ty.form === 'kraken'
      ? (krakenHead.top + 0.12) * sc
      : 2.2
    : m.key === 'final'
      ? lookup(MARK_HEIGHTS, m.ty.form) * sc
      : m.ty.boss || m.ty.beast
        ? 1.9 * sc
        : markHeight(m.ty);
}
/**
 * 生き物を描く（続き）：深みの主の触手とクラーケンの立ち上がる腕、遠い小さな生き物は描かない、照準の先の生き物と当たって光っている生き物は明るく描き、照準の先なら足もとに輪を足す。
 * 明るくする倍率は、当たって光る倍率 hitK と照準の先の倍率 AIM_GLOW の大きい方で（掛け合わせない）、見かけが大きいほど弱め、気づいている度合いの明るさ m.glow に掛けずに足す
 * （掛けると、気づいた敵に照準を合わせたり当てたりした時に、光のにじみで体が白く飛ぶ。pnpm glare で数える）
 */
export function drawMonster1(m: Mon, t: number, hitK = 1): void {
  const aimed = m === ui.aimMon && !m.hidden && m.visible,
    add = glowBoost(m, Math.max(hitK, aimed ? AIM_GLOW : 1)) - 1,
    g0 = m.glow;
  m.glow += add;
  // 触手とクラーケンの立ち上がる腕も、体と同じく明るく（m.glow を読む）
  if (m.ty.habitat === 'deep' && Math.hypot(m.x - player.x, m.z - player.z) < 44)
    (m.ty.form === 'kraken' ? krakenArms : drawTentacles)(m, t);
  const far = m.ty.critter && Math.hypot(m.x - player.x, m.z - player.z) > 30;
  if (!far) drawMonster0(m, t);
  m.glow = g0;
  if (far) return;
  if (!graphics.drawBodyOnly) drawAilMarks(m, t);
  if (aimed) {
    const sc = m.ty.scale,
      c = m.ty.col;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + t * 0.8;
      addDynamicGlyph(
        m.x + Math.cos(a) * 0.75 * sc,
        m.y + 0.5 * sc,
        m.z + Math.sin(a) * 0.75 * sc,
        glyphIndex('.'),
        0.12,
        c[0] * 2.4,
        c[1] * 2.4,
        c[2] * 2.4,
      );
    }
  }
}
/** 形ごとの、足もとから一番遠い点までの長さ（大きさ scale を掛ける前） */
const reachOf = new WeakMap<Body, number>();
/** 構えで動かす前の、面の点の目への向き加減がこれより小さければ、動かした後も裏を向いているとみなす */
const AWAY = -0.45;
/**
 * 体が丸ごと目の後ろか、壁の向こうにあるか（置いても写らない）。構えや羽ばたきで動く分として、体の大きさの半分と 1 を余分に見る。
 * 体だけを写し取る時（崩れる体など）と、カメラを別の所に置いた時は、いつも偽
 */
function unseen(m: Mon, form: Body): boolean {
  if (graphics.drawBodyOnly || graphics.testCamera) return false;
  let r = reachOf.get(form);
  if (r === undefined) {
    r = 0;
    // 回る点・羽の点は、軸の位置と、軸からの長さで
    for (const p of form) r = Math.max(r, Math.hypot(p.x, p.y, p.z), Math.hypot(p.cx ?? 0, p.cy ?? 0, p.cz ?? 0) + (p.r ?? 0));
    reachOf.set(form, r);
  }
  const { position: c, rotation: o } = graphics.camera,
    k = Math.cos(o.x),
    ahead = -(m.x - c.x) * Math.sin(o.y) * k + (m.y - c.y) * Math.sin(o.x) - (m.z - c.z) * Math.cos(o.y) * k;
  return ahead < -(r * 1.5 * m.ty.scale + 1) || !inSight(m.x, m.z, r * m.ty.scale + 0.5);
}
/**
 * 生き物の体を描く：眠っている姿と目覚める変身（竜と忘れられた獣）、まわりの飾りと強い個体の輪（体だけを描く時は描かない）、化けた巻物、
 * 形の点ごとの部位の動き（クラーケンは水から出ている度合いで沈む）、見えない生き物の揺らぎ、ひるんだ時の震え、頭の上の印、剣を操る者の剣（44 より遠い物は体を描かない）
 */
export function drawMonster0(m: Mon, t: number): void {
  const [lurchX, lurchZ] = lurchOf(m);
  const fj = (m.flinchUntil || 0) > clock.gameTimeSeconds ? ((m.flinchUntil ?? NaN) - clock.gameTimeSeconds) * 0.9 * (m.ty.scale || 1) : 0;
  if ((m.ty.form === 'dragon' && !m.ty.boss) || m.ty.beast) {
    if (!m.formSleep) m.formSleep = withMobRand(m, () => (m.ty.beast ? beastSleep(m.form, m.ty) : dragonSleepForm(m.ty)));
    if (m.wasSleep && !m.sleep && !m.morph) m.morph = { from: m.formSleep, t0: clock.gameTimeSeconds, dur: 1.0 };
    m.wasSleep = !!m.sleep;
    m.drawForm = m.sleep && !m.morph ? m.formSleep : null;
  }
  if (!graphics.drawBodyOnly) {
    if (m.ty.form === 'lichking' && !m.dead) lichAura(m, t);
    if (m.ty.form === 'spiderqueen' && !m.dead) spiderAura(m, t);
    if (m.ty.form === 'nagaqueen' && !m.dead) nagaAura(m, t);
    if (m.ty.form === 'olddragon' && !m.dead) dragonAura(m, t);
    if ((m.ty.form === 'shadowking' || m.ty.form === 'shadowbeast') && !m.dead) shadowAura(m, t);
    if (m.ty.form === 'deepkraken' && !m.dead) krakenAura(m, t);
    if (m.ty.hound && !m.dead) houndAura(m, t);
    if (m.elite && !m.dead && Math.hypot(m.x - player.x, m.z - player.z) < 26) {
      const r = 0.75 * (m.ty.scale || 1);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2 + t * 0.6;
        addDynamicGlyph(m.x + Math.cos(a) * r, m.y + 0.04, m.z + Math.sin(a) * r, glyphIndex('.'), 0.15, 1.4, 0.45, 0.25, 0, 0);
      }
    }
    if (m.ty.look === 'salamander' && !m.dead) salamanderAura(m, t);
    if (m.ty.form === 'bog' && !m.ty.boss && !m.dead) bogAura(m, t);
  }
  // 次の姿の体の地は、姿を変える間に少しずつ作っておく
  if (m.morph && m.ty.solid) withBacking(m.form, m.ty.col, clock.gameTimeSeconds);
  if (m.morph && drawMorph(m)) return;
  const dx = m.x - player.x,
    dz = m.z - player.z,
    d2 = dx * dx + dz * dz;
  if (d2 > 44 * 44) return;
  if (m.hidden) {
    const y = 1.3 + Math.sin(t * 1.1 + m.ph) * 0.06,
      sh = Math.sin(t * 23 + m.ph) * 0.012;
    addDynamicGlyph(m.x + sh, y, m.z, glyphIndex('?'), 0.5, 2.2, 1.75, 0.85);
    for (let k = 0; k < 6; k++) {
      const a = t * 0.7 + (k / 6) * Math.PI * 2;
      addDynamicGlyph(m.x + Math.cos(a) * 0.35, y - 0.25, m.z + Math.sin(a) * 0.35, glyphIndex('.'), 0.12, 1.4, 1.1, 0.5);
    }
    return;
  }
  const ty = m.ty,
    c = ty.col,
    sc = ty.scale,
    // 王の影の二つの姿は、技ごとに構える（尾の一払いでは、体ごと回る）
    pose = lastPose(m, t),
    yaw = m.yaw + (pose?.spin ?? 0),
    cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    dp = Math.sqrt(d2),
    inkBoost = pose && graphics.bloom?.enabled === false ? fineInk(graphics.uniforms?.uScale.value ?? 600, sc, dp) : 0;
  const near = clamp(dp / 3.5, 0.45, 1);
  // 照準と体が重なる近さでは、発光が白い面になる前に陰を戻す。目と刃の縁は残す。
  const close = m.galShow || graphics.drawBodyOnly ? 0 : clamp((sc / Math.max(dp, 0.2) - 0.12) * 3.6, 0, 1),
    shade = 1 - close * 0.32;
  const swing = Math.sin(m.walk) * 0.55 * m.moving,
    bob = Math.abs(Math.sin(m.walk)) * 0.04 * m.moving;
  const lit = cellLight(m.x, m.z),
    // 体に足すまわりの明かりは、強い所で頭打ちにする
    litK = (pose ? 0.066 : 0.12) * litScale(lit) * shade;
  // 水面に達するまでの分。そこから先は当たり判定と一緒に m.y が上がる。
  const eelArc = ty.form === 'eel' ? Math.min(0.54, eelLift(m.surf)) : 0;
  // 状態異常の体の色の強さ（燃える・毒は、点ごとに揺らす）
  const tChill = ailK(m, 'chill'),
    tPoison = ailK(m, 'poison'),
    tBurn = ailK(m, 'burn');
  // クラーケンは、水から出ている度合い rise に合わせて沈み、水面より下になる点は描かない（沈んでいる間は外套の上だけ）
  const sink = ty.form === 'kraken' ? KRAKEN_SINK * (1 - clamp(m.rise || 0, 0, 1)) : 0;
  // 目の位置を、体の向きに合わせた座標で（面の点の、裏と縁を見分ける）
  const ex = pose ? graphics.camera.position.x - m.x : 0,
    ey = pose ? graphics.camera.position.y - m.y : 0,
    ez = pose ? graphics.camera.position.z - m.z : 0,
    elx = ex * cy - ez * sy,
    elz = ex * sy + ez * cy,
    at = new Float64Array(3),
    shimCore = 0.85 + 0.15 * Math.sin(t * 2.3 + m.ph), // 芯の揺らぎ（どの点も同じ）
    shape = m.drawForm || m.form,
    // 体の地は、体の文字だけを写し取る時（崩れる体など）には入れない
    form = ty.solid && !graphics.drawBodyOnly ? withBacking(shape, c, clock.gameTimeSeconds) : shape,
    // 体を照らす一番強い灯りの向き（体の向きに合わせた座標で）
    key = graphics.drawBodyOnly ? undefined : keyLight(m),
    kx = key ? key.x * cy - key.z * sy : 0,
    kz = key ? key.x * sy + key.z * cy : 0;
  // 点ごとに見た目の乱数を引く時（ひるみ・見えない敵）は、乱数の並びを変えないように省かない
  const dirs = key && facing(form);
  const pts = !fj && !m.ty.invisible && unseen(m, form) ? [] : pose ? even(form) : form;
  // 番号で回す（for...of は、点ごとに小さな物を作っては捨てる。1フレームに何千点も描くので、捨てた物の片付けで時間のかかるフレームができる）
  for (let pi = 0; pi < pts.length; pi++) {
    // 点ごとの読み出しは nth を通さない（nth は、いろいろな型の配列に使われていて遅い）
    const p = pts[pi],
      o3 = pi * 3;
    if (!p) continue;
    if (p.part === 'tongue' && Math.sin(t * 2.3 + m.ph) < 0.6) continue;
    if (p.part === 'maw' && pose && gapeAt(p, pose) < 0.02) continue;
    if (sink > 0 && p.y - sink < KRAKEN_WATER) continue;
    let lx = p.x,
      ly = p.y - sink,
      lz = p.z;
    if (pose) {
      // 構えで動いても目の側へは回って来ないほど、裏を向いた面の点（動かす前に省く）
      if (p.n && toward(p.n, elx - lx * sc, ey - ly * sc, elz - lz * sc) < AWAY) continue;
      poseAt(p, pose, at);
      lx = at[0] ?? 0;
      ly = at[1] ?? 0;
      lz = at[2] ?? 0;
    }
    switch (p.part) {
      case 'tent': {
        const q = p.piv || 0;
        lx += Math.sin(t * 0.8 + q * 0.45 + (p.ti || 0) * 1.7) * 0.012 * q;
        // クラーケンの水の上の腕は、上下には少しだけ（水面より下に沈まないように）
        ly += Math.cos(t * 0.7 + q * 0.5 + (p.ti || 0)) * 0.008 * q * (ty.form === 'kraken' ? 0.2 : 1);
        break;
      }
      case 'ap': {
        const k = 1 + 0.18 * Math.sin(t * 0.9 + m.ph);
        lx = (p.cx ?? NaN) + (p.x - (p.cx ?? NaN)) * k;
        ly = (p.cy ?? NaN) + (p.y - (p.cy ?? NaN)) * k;
        break;
      }
      case 'flame': {
        const f = p.fh || 0;
        // 尾の先の炎（サラマンダー）は、尾と一緒に振れ、歩く時は体と一緒に上下する（piv は尾の付け根からの距離。ほかの炎は 0）
        if (p.piv) {
          lx += tailSwish(m, t, p.piv);
          ly += bob;
        }
        ly += (Math.sin(t * 9 + p.ph) * 0.03 + 0.02) * f;
        lz -= (m.moving || 0) * 0.1 * f;
        lx += Math.sin(t * 6 + p.ph * 2) * 0.015 * f;
        break;
      }
      case 'jel': {
        const k = 1 + 0.07 * Math.sin(t * 3.2 + p.y * 5 + m.ph);
        lx *= k;
        lz *= k;
        ly *= 1 - 0.05 * Math.sin(t * 3.2 + m.ph);
        break;
      }
      // ブロート：全体がゆっくり膨らみ縮み、下に垂れた触手（fh が先ほど 1）は揺れる。1本の点は同じ位相（触手の番号 ti）で揺れる（点ごとにずらすと、糸がちぎれて見える）
      case 'bloat': {
        const k = 1 + 0.06 * Math.sin(t * 1.6 + m.ph),
          f = p.fh || 0,
          q = (p.ti || 0) * 1.7 + m.ph;
        lx = lx * k + Math.sin(t * 2.3 + q) * 0.05 * f;
        ly *= k;
        lz = lz * k + Math.cos(t * 1.9 + q) * 0.05 * f;
        break;
      }
      // 鬼火の炎：下は動かず、先（fh が 1）ほど大きく揺れて上へ伸び縮みし、進む時は後ろへなびく
      case 'wisp': {
        const f = p.fh || 0;
        lx += Math.sin(t * 5 + p.ph) * 0.02 * f;
        ly += (Math.sin(t * 7.3 + p.ph * 1.3) * 0.025 + 0.01) * f;
        lz += Math.cos(t * 4.4 + p.y * 6 + m.ph) * 0.02 * f - (m.moving || 0) * 0.1 * f;
        break;
      }
      case 'eelw':
        lx += Math.sin(t * 4 - p.z * 3.5 + m.ph) * 0.09 * (0.4 + Math.max(0, 0.8 - p.z));
        break;
      // 尾（サラマンダー・ネズミ・ジャッカル）：付け根では動かず、先ほど大きく左右に振れる（piv は付け根からの距離）。歩く時は体と一緒に上下する
      case 'tailw':
        lx += tailSwish(m, t, p.piv);
        ly += bob;
        break;
      case 'slither':
        lx += Math.sin(t * 5 - p.z * 5 + m.ph) * 0.05 * (0.3 + Math.max(0, 0.6 - p.z));
        break;
      case 'tongue':
        lx += Math.sin(t * 5 - p.z * 5 + m.ph) * 0.02;
        break;
      // 茸の笠：歩く時は胴と一緒に上下し（離れないように）、叫んでから 2.5 秒は震える
      case 'cap':
        ly += bob;
        if (clock.gameTimeSeconds - (m.shriekT ?? -99) < 2.5) {
          lx += Math.sin(t * 40 + p.ph) * 0.012;
          lz += Math.cos(t * 37 + p.ph) * 0.012;
        }
        break;
      // 鼻先とひげ（ネズミ）：止まっている間はくんくん前後に動き、歩く時は体と一緒に上下する
      case 'snout':
        if (!(m.moving > 0.3)) {
          lz += Math.sin(t * 14 + m.ph) * 0.012;
        }
        ly += bob;
        break;
      case 'graze': {
        const g2 = Math.max(0, Math.sin(t * 0.9 + m.ph));
        ly -= g2 * 0.08;
        lz += g2 * 0.03;
        break;
      }
      case 'sway':
        lx += Math.sin(t * 2.2 + p.ph) * 0.015;
        break;
      case 'bog': {
        const k = 1 + 0.05 * Math.sin(t * 1.4 + m.ph + p.y * 2);
        lx *= k;
        lz *= k;
        break;
      }
      case 'bogarm': {
        const k = 1 + 0.05 * Math.sin(t * 1.4 + m.ph + p.y * 2);
        lx *= k;
        lz *= k;
        lz += Math.sin(t * 0.9 + m.ph) * 0.05 * Math.max(0, p.z);
        ly += Math.cos(t * 0.8 + m.ph) * 0.03 * Math.max(0, p.z);
        break;
      }
      case 'breathe': {
        const k = 1 + 0.025 * Math.sin(t * 1.1 + m.ph);
        lx *= k;
        ly *= k;
        lz *= k;
        break;
      }
      case 'tendril': {
        const q = p.piv || 0;
        lx += Math.sin(t * 1.6 + q * 0.8 + p.ph * 0.1) * 0.012 * q;
        ly += Math.cos(t * 1.3 + q * 0.7) * 0.01 * q;
        break;
      }
      case 'armL':
      case 'legR':
      case 'armR':
      case 'legL': {
        const ang = p.part === 'armL' || p.part === 'legR' ? swing : -swing,
          dy = ly - p.piv,
          dz2 = lz - p.pz;
        ly = p.piv + dy * Math.cos(ang) - dz2 * Math.sin(ang);
        lz = p.pz + dy * Math.sin(ang) + dz2 * Math.cos(ang);
        ly += bob;
        break;
      }
      case 'head':
      case 'core':
      case 'body':
        // クラーケンは揺らさない（水際の輪が水に沈まないように）。茸も揺らさない（胴だけが揺れて、腕と脚から離れるので）
        ly +=
          bob +
          (ty.form === 'humanoid' || ty.form === 'quad' || ty.form === 'kraken' || ty.form === 'shroom'
            ? 0
            : Math.sin(t * 1.6 + m.ph) * 0.03);
        break;
      case 'shell': {
        const a = t * 0.9 + m.ph,
          ca = Math.cos(a),
          sa = Math.sin(a);
        const nx = lx * ca - lz * sa,
          nz = lx * sa + lz * ca;
        const b = 0.35 * Math.sin(t * 0.6 + m.ph);
        lx = nx;
        lz = nz * Math.cos(b) - ly * Math.sin(b);
        ly = nz * Math.sin(b) + ly * Math.cos(b);
        break;
      }
      case 'puff': {
        const k = 1 + 0.07 * Math.sin(t * 2.2 + m.ph),
          a = t * 0.25,
          ca = Math.cos(a),
          sa = Math.sin(a);
        const nx = lx * ca - lz * sa,
          nz = lx * sa + lz * ca;
        lx = nx * k;
        ly *= k;
        lz = nz * k;
        break;
      }
      case 'wing': {
        const dr = ty.form === 'dragon' || (ty.beast && ty.spec && ty.spec.plan !== 'moth'),
          mo = ty.beast && ty.spec && ty.spec.plan === 'moth',
          fa = dr
            ? 0.8 + Math.sin(t * 1.3 + m.ph) * (m.sleep ? 0.06 : 0.3)
            : ty.look === 'angel'
              ? 0.45 + Math.sin(t * 1.8 + m.ph) * 0.35
              : mo
                ? Math.sin(t * 4 + m.ph) * 0.55
                : Math.sin(t * 16 + m.ph) * 0.9;
        lx = (p.sd ?? NaN) * (p.r ?? NaN) * Math.cos(fa);
        ly = p.y + (p.r ?? NaN) * Math.sin(fa) * 0.9;
        break;
      }
      case 'tail':
        lx += Math.sin(t * 7 + m.ph) * 0.05 * (p.piv + 1);
        break;
      case 'spin': {
        const a = t * (p.sp || 1) + p.ph;
        lx = (p.cx ?? NaN) + Math.cos(a) * (p.r ?? NaN);
        lz = (p.cz ?? NaN) + Math.sin(a) * (p.r ?? NaN);
        ly = p.y;
        break;
      }
      case 'orbit': {
        const a = t * (p.sp || 0.8) + p.ph + (p.da || 0);
        lx = Math.cos(a) * (p.r ?? NaN);
        lz = Math.sin(a) * (p.r ?? NaN);
        ly = p.y + Math.sin(t * 2 + p.ph) * 0.06;
        break;
      }
      case 'robe': {
        const k = 1.95 - p.y;
        lx += Math.sin(t * 2.2 + p.y * 3 + p.ph) * 0.05 * k;
        lz += Math.cos(t * 1.7 + p.y * 2.5 + p.ph) * 0.05 * k;
        break;
      }
      case 'seg': {
        lx += Math.sin(t * 2.6 * Math.max(0.4, m.moving) + m.walk * 0.5 - p.piv * 0.65) * 0.26 * (0.35 + p.piv / 11);
        ly += Math.sin(t * 3 + p.piv) * 0.01;
        break;
      }
      case 'shead': {
        lx += Math.sin(t * 2.6 * Math.max(0.4, m.moving) + m.walk * 0.5) * 0.26 * 0.35;
        ly += Math.sin(t * 1.7 + m.ph) * 0.05;
        break;
      }
      case 'jelly': {
        const k = Math.sin(t * 3 + m.ph);
        ly *= 1 + 0.12 * k;
        lx *= 1 - 0.06 * k;
        lz *= 1 - 0.06 * k;
        break;
      }
    }
    if (ty.form === 'eel') ly += eelArc;
    lx *= sc;
    ly *= sc;
    lz *= sc;
    let rim = false;
    if (p.n) {
      const f = toward(p.n, elx - lx, ey - ly, elz - lz);
      if (f < HIDDEN) continue;
      rim = f < RIM && p.eg !== undefined;
    }
    const wx = m.x + lx * cy + lz * sy,
      wz = m.z - lx * sy + lz * cy,
      wy = m.y + ly;
    // のけぞり：足元は残り、上ほど大きく押される
    const lk = lurchX || lurchZ ? clamp((wy - m.y) / Math.max(0.5, sc), 0.15, 1.6) : 0;
    // 体の明暗：灯りの側と反対側
    const cos = key && dirs ? (dirs[o3] ?? 0) * kx + (dirs[o3 + 1] ?? 0) * key.y + (dirs[o3 + 2] ?? 0) * kz : 0,
      side = key ? 1 + (cos > 0 ? LIT_SIDE : DARK_SIDE) * cos * key.k : 1;
    if (p.back) {
      // 水の中のウナギには敷かない（下で文字を暗くして遠くでは隠すのに、地だけが影になって居場所が分かってしまう）
      if (ty.form === 'eel' && wy < 0) continue;
      // 体の地：揺らぎも震えも付けず、隣の丸とそろった色で塗る（乱数は引かない）。手前の文字を隠さないように、目から少し遠ざける
      let bc: readonly [number, number, number] = p.col || c;
      if (tChill > 0) bc = tintCol(bc, AIL_TINT.chill.col, tChill);
      if (tPoison > 0) bc = tintCol(bc, AIL_TINT.poison.col, tPoison / 2);
      if (tBurn > 0) bc = tintCol(bc, AIL_TINT.burn.col, tBurn * 0.7);
      const { x: cx, y: ceye, z: cz } = graphics.camera.position,
        away = Math.hypot(wx - cx, wy - ceye, wz - cz) || 1,
        size = clamp((away - BACK_GONE[0]) / (BACK_GONE[1] - BACK_GONE[0]), 0, 1),
        q = 1 + (BACK_AWAY * p.s * sc) / away,
        k = BACK_K * m.glow * side * shade,
        a = litK * BACK_LIT;
      addDynamicGlyph(
        cx + (wx - cx) * q + lurchX * lk,
        ceye + (wy - ceye) * q,
        cz + (wz - cz) * q + lurchZ * lk,
        p.g,
        p.s * sc * size,
        bc[0] * k + lit[0] * a,
        bc[1] * k + lit[1] * a,
        bc[2] * k + lit[2] * a,
        0,
        0,
      );
      continue;
    }
    if (ty.invisible) {
      // phantoms are only a shimmer: brief, faint glyphs scattered over the silhouette; now and then the whole shape shows for a moment
      const rv = Math.max(0, (Math.sin(t * 1.1 + m.ph) - 0.88) / 0.12);
      if (rv > 0) {
        const kk = p.b * 0.55 * rv;
        addDynamicGlyph(wx, wy, wz, p.g, p.s * sc, 0.6 * kk, 0.72 * kk, 1.0 * kk, 0, 0);
      }
      if (dp < 16 && visualRandom() < 0.5) {
        const fk = dp < 4 ? 0.22 : 0.07;
        spawn(
          wx + (visualRandom() - 0.5) * 0.08,
          wy,
          wz + (visualRandom() - 0.5) * 0.08,
          0,
          0,
          0,
          0.08,
          glyphIndex(nth(SWAPSET, Math.floor(visualRandom() * SWAPSET.length))),
          p.s * sc * 1.2,
          0.6 * fk,
          0.7 * fk,
          1.0 * fk,
          1,
        );
      }
      continue;
    }
    const isCore = p.part === 'core' || p.part === 'shead';
    const shim = isCore ? shimCore : 0.62 + 0.38 * wave(t * 3.1 + p.ph * 7);
    let g = rim ? (p.eg ?? p.g) : p.g;
    if (!isCore && wave(t * 0.8 + p.ph * 11.3) > 0.986) g = glyphIndex(nth(SWAPSET, Math.floor(t * 3 + p.ph * 7) % SWAPSET.length));
    let k = (rim ? (p.eb ?? p.b) : p.b) * shim * m.glow * 0.62 * (isCore ? near : 1) * (sc < 0.9 ? 1.4 : 1);
    if (pose) k *= p.part === 'maw' ? Math.min(1, gapeAt(p, pose) * 2.5) : mawGlow(p, pose);
    k *= side * (1 + inkBoost * 0.65);
    if (!rim && p.part !== 'eye') k *= shade;
    if (p.part === 'pulse') k *= 0.5 + 0.9 * Math.max(0, Math.sin(t * 2.5 + p.ph * 0.3));
    if (p.part === 'eye')
      k *= (1 + (2 * Math.max(0, Math.sin(t * 0.7 + m.ph) - 0.85)) / 0.15) * (ty.form === 'watcher' && m.noticed ? 1.8 : 1);
    const sb = sc < 0.9 ? 1 + clamp((dp - 4) / 10, 0, 0.6) : 1;
    if (ty.form === 'eel' && wy < 0) {
      if (dp > 14) continue;
      k *= 0.12;
    }
    let cc: readonly [number, number, number] = (rim ? p.ec : p.col) || c;
    if (pose?.taint && p.part === 'feather') cc = stained(p, cc, pose.taint);
    if (tChill > 0) cc = tintCol(cc, AIL_TINT.chill.col, tChill);
    if (tPoison > 0) {
      // 点ごとにずれて脈打つ（まだら）
      const pk = tPoison * (0.5 + 0.5 * Math.sin(t * 3.2 + m.ph + p.ph * 9));
      cc = tintCol(cc, AIL_TINT.poison.col, pk);
      k *= 1 - (AIL_POISON_DIM * pk) / AIL_TINT.poison.k;
    }
    // 燃える体は、下から上へ昇る波で揺らす
    if (tBurn > 0) {
      cc = tintCol(cc, AIL_TINT.burn.col, tBurn * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 11 - p.y * 7 + p.ph * 5))));
      k *= 1 - (AIL_BURN_DIM * tBurn) / AIL_TINT.burn.k;
    }
    if (p.part === 'flame') g = glyphIndex(nth(['^', "'", '^', '*'], ((t * 12 + p.ph * 3) | 0) % 4));
    const jx = fj ? (visualRandom() - 0.5) * fj : 0,
      jy = fj ? (visualRandom() - 0.5) * fj : 0,
      jz = fj ? (visualRandom() - 0.5) * fj : 0;
    let red = cc[0] * k + lit[0] * litK,
      green = cc[1] * k + lit[1] * litK,
      blue = cc[2] * k + lit[2] * litK;
    if (pose) {
      // 六枚羽の冷たい縁と、変身後の首に残る火。変身前から染まる羽の赤は残す。
      if (pose.form === 'king' && p.part === 'feather') {
        const ice = clamp((blue - red) * 3 + 0.38, 0, 1);
        red *= 1 - 0.42 * ice;
        green *= 1 - 0.09 * ice;
      } else if (pose.form === 'beast' && p.part === 'hydra') {
        const fire = clamp((red - green) * 3 + 0.29, 0, 1);
        green *= 1 - 0.16 * fire;
        blue *= 1 - 0.44 * fire;
      }
    }
    const accent = !!p.gl || p.part === 'sword' || p.part === 'maw' || p.part === 'blade';
    if (pose || m.key === 'lord' || ty.form === 'wraith') {
      const power = royalLight(Math.max(red, green, blue), dp, accent);
      red *= power;
      green *= power;
      blue *= power;
    }
    let size = p.s * sc * sb * (1 + inkBoost * 0.32);
    if (close) {
      const { x, y, z } = graphics.camera.position;
      const ink = nearInk(size, (wx - x) ** 2 + (wy - y) ** 2 + (wz - z) ** 2, accent || p.part === 'eye');
      size *= 1 - close * (1 - ink);
    }
    addDynamicGlyph(wx + jx + lurchX * lk, wy + jy, wz + jz + lurchZ * lk, g, size, red, green, blue, 0, 0);
  }
  if (!graphics.drawBodyOnly) drawMark(m, t, dp);
  // 霊剣：切っ先を上にした小さな剣（刃・鍔・柄・柄頭）。鍔は、剣が回る向きに張る
  if (ty.conj)
    for (const b of must(m.blades, '剣を操る者の剣 blades')) {
      const bn = clamp(
          Math.hypot(b.x - graphics.camera.position.x, b.y - graphics.camera.position.y, b.z - graphics.camera.position.z) / 3,
          0.25,
          1,
        ),
        tx = -Math.sin(b.a),
        tz = Math.cos(b.a);
      addDynamicGlyph(b.x, b.y + 0.26, b.z, glyphIndex('^'), 0.14, 0.7 * bn, 0.8 * bn, 1.0 * bn, 0, 0);
      for (let k = 0; k < 4; k++)
        addDynamicGlyph(b.x, b.y + 0.18 - k * 0.07, b.z, glyphIndex('|'), 0.15, 0.6 * bn, 0.7 * bn, 0.95 * bn, 0, 0);
      for (const q of [-1, 0, 1])
        addDynamicGlyph(
          b.x + tx * q * 0.07,
          b.y - 0.1,
          b.z + tz * q * 0.07,
          glyphIndex(q ? '-' : '+'),
          0.14,
          0.75 * bn,
          0.55 * bn,
          0.95 * bn,
          0,
          0,
        );
      addDynamicGlyph(b.x, b.y - 0.17, b.z, glyphIndex('|'), 0.12, 0.6 * bn, 0.45 * bn, 0.8 * bn, 0, 0);
      addDynamicGlyph(b.x, b.y - 0.23, b.z, glyphIndex('o'), 0.1, 0.75 * bn, 0.55 * bn, 0.95 * bn, 0, 0);
    }
}
