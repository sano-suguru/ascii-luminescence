import type { Plane } from 'three';
import { nth } from './array.ts';
import { glyphIndex } from './glyphs.ts';
import { lookRandom, pickVisual, visualRandom } from './random.ts';
import { DUST_COUNT, MAX_DYNAMIC_GLYPHS, PARTICLE_OFFSET, MAX_PARTICLES, PACK, MAX_POINTS } from './shaders.ts';
import { currentLevel, renderCounts, dust, player } from './state.ts';
import { CELL, CHASM_DEPTH, MAP_HEIGHT, MAP_WIDTH, TILE_CHASM, TILE_FLOOR } from './world.ts';

// glyphParams は文字・大きさ・描き方・向きをこの順に格納する。
export const glyphPositions = new Float32Array(MAX_DYNAMIC_GLYPHS * 3),
  glyphColors = new Float32Array(MAX_DYNAMIC_GLYPHS * 3),
  glyphParams = new Float32Array(MAX_DYNAMIC_GLYPHS * 4);

// 色と大きさ、文字と向きは圧縮する。手元の武器が震えないよう位置は元の精度を保つ。
export const packedGlyphPositions = new Float32Array(MAX_DYNAMIC_GLYPHS * 3),
  packedGlyphColors = new Uint16Array(MAX_DYNAMIC_GLYPHS * 4),
  packedGlyphParams = new Uint16Array(MAX_DYNAMIC_GLYPHS * 2);
const GLOW = 65535 / PACK.glow,
  SPAN = 65535 / PACK.span,
  TURN = 1 / PACK.turn;
/** 0 から 65535 に収める（NaN は 0） */
const u16 = (v: number): number => (v > 0 ? (v < 65535 ? v : 65535) : 0);
// 板は一辺 size の正方形で、寝かせても四隅は中心から size / Math.SQRT2 以内。境界には丸め誤差の分も残す。
function inView(planes: readonly Plane[], x: number, y: number, z: number, size: number): boolean {
  const limit = -0.71 * size - 0.002;
  for (const p of planes) {
    const n = p.normal;
    if (n.x * x + n.y * y + n.z * z + p.constant < limit) return false;
  }
  return true;
}

/** 見えうる文字だけを描く順に詰める。別の視点で同じフレームを測れるよう、元の文字は動かさない。 */
export function packDynamicGlyphs(n: number, planes: readonly Plane[]): number {
  let count = 0;
  // 毎フレーム何千回も通るので、中では nth を使わない（範囲は n で決まる）
  for (let i = 0, i3 = 0, i4 = 0; i < n; i++, i3 += 3, i4 += 4) {
    const x = glyphPositions[i3] ?? 0,
      y = glyphPositions[i3 + 1] ?? 0,
      z = glyphPositions[i3 + 2] ?? 0,
      size = glyphParams[i4 + 1] ?? 0;
    if (!inView(planes, x, y, z, size)) continue;
    const pos = count * 3,
      col = count * 4,
      par = count * 2;
    count++;
    packedGlyphPositions[pos] = x;
    packedGlyphPositions[pos + 1] = y;
    packedGlyphPositions[pos + 2] = z;
    packedGlyphColors[col] = u16((glyphColors[i3] ?? 0) * GLOW);
    packedGlyphColors[col + 1] = u16((glyphColors[i3 + 1] ?? 0) * GLOW);
    packedGlyphColors[col + 2] = u16((glyphColors[i3 + 2] ?? 0) * GLOW);
    packedGlyphColors[col + 3] = u16(size * SPAN);
    const mode = glyphParams[i4 + 2] ?? 0,
      g = glyphParams[i4] ?? 0;
    if (mode === 0) {
      packedGlyphParams[par] = g;
      packedGlyphParams[par + 1] = 0;
      continue;
    }
    const yaw = (glyphParams[i4 + 3] ?? 0) * TURN;
    // 文字の上に、描き方と傾きを重ねる（戻すのは DYN_VS）。
    packedGlyphParams[par] = g + 128 * (mode < 0.5 ? 0 : mode < 1.5 ? 1 + Math.round((mode - 1) * 256) : 511);
    packedGlyphParams[par + 1] = (yaw - Math.floor(yaw)) * 65535;
  }
  return count;
}

/**
 * 文字を1つ置く（g は文字の絵の表の番号、yaw は向き。数が MAX_DYNAMIC_GLYPHS に達していれば置かない）。
 * mode は描き方：0 はこちらを向く、1 から 1.5 未満は床に寝かせる（1 を越えた分は、文字の上を起こす角度のラジアン）、それより上は立てる
 */
export function addDynamicGlyph(
  x: number,
  y: number,
  z: number,
  g: number,
  size: number,
  r: number,
  gg: number,
  b: number,
  mode?: number,
  yaw?: number,
): void {
  if (renderCounts.dynamicGlyphCount >= MAX_DYNAMIC_GLYPHS) return;
  const i3 = renderCounts.dynamicGlyphCount * 3,
    i4 = renderCounts.dynamicGlyphCount * 4;
  glyphPositions[i3] = x;
  glyphPositions[i3 + 1] = y;
  glyphPositions[i3 + 2] = z;
  glyphColors[i3] = r;
  glyphColors[i3 + 1] = gg;
  glyphColors[i3 + 2] = b;
  glyphParams[i4] = g;
  glyphParams[i4 + 1] = size;
  glyphParams[i4 + 2] = mode || 0;
  glyphParams[i4 + 3] = yaw || 0;
  renderCounts.dynamicGlyphCount++;
}

// 塵、ガス、その他の粒子の順で描く。
export const pointPositions = new Float32Array(MAX_POINTS * 3),
  pointColors = new Float32Array(MAX_POINTS * 3),
  pointSizes = new Float32Array(MAX_POINTS),
  pointGlyphs = new Float32Array(MAX_POINTS);

// 色と大きさをまとめて1点につき4成分で送る。
export const packedPointPositions = new Float32Array(MAX_POINTS * 3),
  packedPointColors = new Uint16Array(MAX_POINTS * 4),
  packedPointGlyphs = new Uint8Array(MAX_POINTS);
/** 塵とガスの粒 gas 個と、そのほかの粒子 n 個を、間を空けずに詰めて縮め、詰めた数を返す（使っていないガスの粒は送らない） */
export function packPoints(gas: number, n: number): number {
  let o = 0;
  const put = (from: number, to: number): void => {
    for (let i = from; i < to; i++, o++) {
      const i3 = i * 3,
        o3 = o * 3,
        o4 = o * 4;
      packedPointPositions[o3] = pointPositions[i3] ?? 0;
      packedPointPositions[o3 + 1] = pointPositions[i3 + 1] ?? 0;
      packedPointPositions[o3 + 2] = pointPositions[i3 + 2] ?? 0;
      packedPointColors[o4] = u16((pointColors[i3] ?? 0) * GLOW);
      packedPointColors[o4 + 1] = u16((pointColors[i3 + 1] ?? 0) * GLOW);
      packedPointColors[o4 + 2] = u16((pointColors[i3 + 2] ?? 0) * GLOW);
      packedPointColors[o4 + 3] = u16((pointSizes[i] ?? 0) * SPAN);
      packedPointGlyphs[o] = pointGlyphs[i] ?? 0;
    }
  };
  put(0, DUST_COUNT + gas);
  put(PARTICLE_OFFSET, PARTICLE_OFFSET + n);
  return o;
}

/** 粒子（位置・速さ・経った秒 age・続く秒 life・色・文字 gl・大きさ sz・動き方 ty・揺れの位相 ph）。番号 0 から renderCounts.particleCount 未満が生きている */
export const particles = {
  x: new Float32Array(MAX_PARTICLES),
  y: new Float32Array(MAX_PARTICLES),
  z: new Float32Array(MAX_PARTICLES),
  vx: new Float32Array(MAX_PARTICLES),
  vy: new Float32Array(MAX_PARTICLES),
  vz: new Float32Array(MAX_PARTICLES),
  age: new Float32Array(MAX_PARTICLES),
  life: new Float32Array(MAX_PARTICLES),
  r: new Float32Array(MAX_PARTICLES),
  g: new Float32Array(MAX_PARTICLES),
  b: new Float32Array(MAX_PARTICLES),
  gl: new Float32Array(MAX_PARTICLES),
  sz: new Float32Array(MAX_PARTICLES),
  ty: new Uint8Array(MAX_PARTICLES),
  ph: new Float32Array(MAX_PARTICLES),
};
/** 粒子の全部の配列（消す時に、最後の粒子を詰めるため） */
export const particleArrays: (Float32Array | Uint8Array)[] = Object.values(particles);

/** 粒子を1つ出す（数が MAX_PARTICLES に達していれば出さない）。揺れの位相は見た目の乱数 */
export function spawn(
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  life: number,
  gl: number,
  sz: number,
  r: number,
  g: number,
  b: number,
  ty: number,
  visible = true,
): void {
  // 揺れの位相は、tick の段の見た目用の並びから引く（粒子を1つ足すだけで、段の遊びの乱数が進まないように）。
  // 姿が見えない時や粒子の上限に達した時も、後の乱数列をずらさない。
  const ph = lookRandom() * 100;
  if (!visible || renderCounts.particleCount >= MAX_PARTICLES) return;
  const i = renderCounts.particleCount++;
  particles.x[i] = x;
  particles.y[i] = y;
  particles.z[i] = z;
  particles.vx[i] = vx;
  particles.vy[i] = vy;
  particles.vz[i] = vz;
  particles.age[i] = 0;
  particles.life[i] = life;
  particles.gl[i] = gl;
  particles.sz[i] = sz;
  particles.r[i] = r;
  particles.g[i] = g;
  particles.b[i] = b;
  particles.ty[i] = ty;
  particles.ph[i] = ph;
}

/** i 番目の粒子を消す（最後の粒子をそこに詰める） */
export function removeParticle(i: number): void {
  const j = --renderCounts.particleCount;
  if (i !== j) for (const a of particleArrays) a[i] = a[j] ?? NaN;
}
/** 塵の粒 i を、プレイヤーのまわりの床の上（near なら近く、ほかは 10 から 15 先）に置き直す。置ける所が無ければ見えない所へ */
export function respawnDust(i: number, near: boolean): void {
  for (let tries = 0; tries < 8; tries++) {
    const a = visualRandom() * Math.PI * 2,
      r = near ? Math.sqrt(visualRandom()) * 15 : 10 + visualRandom() * 5;
    const x = player.x + Math.cos(a) * r,
      z = player.z + Math.sin(a) * r,
      cx = Math.floor(x / CELL),
      cz = Math.floor(z / CELL);
    if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT) continue;
    const ci = cz * MAP_WIDTH + cx,
      tt = currentLevel().tile[ci];
    if (tt !== TILE_FLOOR && tt !== TILE_CHASM) continue;
    const lo = tt === TILE_CHASM ? -CHASM_DEPTH + 1 : 0.15,
      hi = Math.min(nth(currentLevel().ceil, ci) - 0.2, 8);
    dust.x[i] = x;
    dust.z[i] = z;
    dust.y[i] = lo + visualRandom() * (hi - lo);
    return;
  }
  dust.x[i] = player.x;
  dust.z[i] = player.z;
  dust.y[i] = -50;
}
/** 塵の粒を全部置き直す（層の降る物で文字を変える：雪・灰・ふつうの塵） */
export function initDust(): void {
  const fl = currentLevel().stratum.fall;
  for (let i = 0; i < DUST_COUNT; i++) {
    dust.ph[i] = visualRandom() * 100;
    dust.g[i] = glyphIndex(
      pickVisual(fl === 'snow' ? ['*', '.', '+', '*'] : fl === 'ash' ? [',', '.', '`', "'"] : ['.', '.', '.', '+', '*', "'", ':', '`']),
    );
    dust.s[i] = 0.1 + visualRandom() * 0.11;
    respawnDust(i, true);
  }
}
