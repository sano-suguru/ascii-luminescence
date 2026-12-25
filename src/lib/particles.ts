// 粒子と、世界の中に置く文字。どちらも、決まった大きさの配列に値を書いて、数を増やすだけ。
// 配列を GPU に渡す部品（three.js の属性）と、置いた文字の数の受け渡し（flushDyn）は src/lib/render.ts。粒子を動かして GPU に渡す数を書く処理は src/lib/motes.ts。
// 数は状態の入れ物 buf（dn・pN）。漂う塵の粒を置く処理（initDust・respawnDust）もここ（塵の配列 dust は src/lib/state.ts）。
import { must, nth } from './array.ts';
import { G } from './glyphs.ts';
import { lookMr, mpick, mr } from './random.ts';
import { DUST_N, DYN_MAX, P0, P_MAX, PACK, PT_TOTAL } from './shaders.ts';
import { buf, dust, here, player } from './state.ts';
import { CELL, CH_D, MH, MW, TC, TF } from './world.ts';

/** 今の階 */
const level = () => must(here.D, '今の階 here.D');

/** 世界の中に置く文字（毎フレーム置き直す）：位置 dPos・色 dCol・文字と大きさと描き方と向き dPar */
export const dPos = new Float32Array(DYN_MAX * 3),
  dCol = new Float32Array(DYN_MAX * 3),
  dPar = new Float32Array(DYN_MAX * 4);

/** GPU に送る形に縮めた、置いた文字の色と大きさ sCol（1つに4つ）・文字と描き方と向き sPar（1つに2つ）。位置は dPos をそのまま送る（手元の武器は目のすぐ前なので、縮めると震える） */
export const sCol = new Uint16Array(DYN_MAX * 4),
  sPar = new Uint16Array(DYN_MAX * 2);
const GLOW = 65535 / PACK.glow,
  SPAN = 65535 / PACK.span,
  TURN = 1 / PACK.turn;
/** 0 から 65535 に収める（NaN は 0） */
const u16 = (v: number): number => (v > 0 ? (v < 65535 ? v : 65535) : 0);
/** 置いた文字の初めの n 個を、送る形に縮める（文字 128 通りの上に、描き方と傾きを重ねる。戻すのは src/lib/shaders.ts の DYN_VS） */
export function packDyn(n: number): void {
  // 毎フレーム何千回も通るので、中では nth を使わない（範囲は n で決まる）
  for (let i = 0, i2 = 0, i3 = 0, i4 = 0; i < n; i++, i2 += 2, i3 += 3, i4 += 4) {
    sCol[i4] = u16((dCol[i3] ?? 0) * GLOW);
    sCol[i4 + 1] = u16((dCol[i3 + 1] ?? 0) * GLOW);
    sCol[i4 + 2] = u16((dCol[i3 + 2] ?? 0) * GLOW);
    sCol[i4 + 3] = u16((dPar[i4 + 1] ?? 0) * SPAN);
    const mode = dPar[i4 + 2] ?? 0,
      g = dPar[i4] ?? 0;
    if (mode === 0) {
      sPar[i2] = g;
      sPar[i2 + 1] = 0;
      continue;
    }
    const yaw = (dPar[i4 + 3] ?? 0) * TURN;
    sPar[i2] = g + 128 * (mode < 0.5 ? 0 : mode < 1.5 ? 1 + Math.round((mode - 1) * 256) : 511);
    sPar[i2 + 1] = (yaw - Math.floor(yaw)) * 65535;
  }
}

/**
 * 文字を1つ置く（g は文字の絵の表の番号、yaw は向き。数が DYN_MAX に達していれば置かない）。
 * mode は描き方：0 はこちらを向く、1 から 1.5 未満は床に寝かせる（1 を越えた分は、文字の上を起こす角度のラジアン）、それより上は立てる
 */
export function dyn(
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
  if (buf.dn >= DYN_MAX) return;
  const i3 = buf.dn * 3,
    i4 = buf.dn * 4;
  dPos[i3] = x;
  dPos[i3 + 1] = y;
  dPos[i3 + 2] = z;
  dCol[i3] = r;
  dCol[i3 + 1] = gg;
  dCol[i3 + 2] = b;
  dPar[i4] = g;
  dPar[i4 + 1] = size;
  dPar[i4 + 2] = mode || 0;
  dPar[i4 + 3] = yaw || 0;
  buf.dn++;
}

/** 描く粒子（塵・ガス・そのほかの粒子を、この順に並べる。src/lib/motes.ts の updateParticles が毎フレーム書き、src/lib/render.ts の initRenderer が作る gfx.ptGeo が描画に渡す）：
 * 位置 ptPos・色 ptCol（1つに3つ）、大きさ ptSize・文字 ptGly（1つに1つ） */
export const ptPos = new Float32Array(PT_TOTAL * 3),
  ptCol = new Float32Array(PT_TOTAL * 3),
  ptSize = new Float32Array(PT_TOTAL),
  ptGly = new Float32Array(PT_TOTAL);

/** GPU に送る形に詰めて縮めた粒子：位置 sPtPos・色と大きさ sPtCol（1つに4つ）・文字 sPtGly */
export const sPtPos = new Float32Array(PT_TOTAL * 3),
  sPtCol = new Uint16Array(PT_TOTAL * 4),
  sPtGly = new Uint8Array(PT_TOTAL);
/** 塵とガスの粒 gas 個と、そのほかの粒子 n 個を、間を空けずに詰めて縮め、詰めた数を返す（使っていないガスの粒は送らない） */
export function packPoints(gas: number, n: number): number {
  let o = 0;
  const put = (from: number, to: number): void => {
    for (let i = from; i < to; i++, o++) {
      const i3 = i * 3,
        o3 = o * 3,
        o4 = o * 4;
      sPtPos[o3] = ptPos[i3] ?? 0;
      sPtPos[o3 + 1] = ptPos[i3 + 1] ?? 0;
      sPtPos[o3 + 2] = ptPos[i3 + 2] ?? 0;
      sPtCol[o4] = u16((ptCol[i3] ?? 0) * GLOW);
      sPtCol[o4 + 1] = u16((ptCol[i3 + 1] ?? 0) * GLOW);
      sPtCol[o4 + 2] = u16((ptCol[i3 + 2] ?? 0) * GLOW);
      sPtCol[o4 + 3] = u16((ptSize[i] ?? 0) * SPAN);
      sPtGly[o] = ptGly[i] ?? 0;
    }
  };
  put(0, DUST_N + gas);
  put(P0, P0 + n);
  return o;
}

/** 粒子（位置・速さ・経った秒 age・続く秒 life・色・文字 gl・大きさ sz・動き方 ty・揺れの位相 ph）。番号 0 から buf.pN 未満が生きている */
export const P = {
  x: new Float32Array(P_MAX),
  y: new Float32Array(P_MAX),
  z: new Float32Array(P_MAX),
  vx: new Float32Array(P_MAX),
  vy: new Float32Array(P_MAX),
  vz: new Float32Array(P_MAX),
  age: new Float32Array(P_MAX),
  life: new Float32Array(P_MAX),
  r: new Float32Array(P_MAX),
  g: new Float32Array(P_MAX),
  b: new Float32Array(P_MAX),
  gl: new Float32Array(P_MAX),
  sz: new Float32Array(P_MAX),
  ty: new Uint8Array(P_MAX),
  ph: new Float32Array(P_MAX),
};
/** 粒子の全部の配列（消す時に、最後の粒子を詰めるため） */
export const PF: (Float32Array | Uint8Array)[] = Object.values(P);

/** 粒子を1つ出す（数が P_MAX に達していれば出さない）。揺れの位相は見た目の乱数 */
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
): void {
  // 揺れの位相は、tick の段の見た目用の並びから引く（粒子を1つ足すだけで、段の遊びの乱数が進まないように）。
  // 数がいっぱいで出さない時も引く（粒の数で、後の並びが変わらないように。tools/play.mjs は粒の段を飛ばす）
  const ph = lookMr() * 100;
  if (buf.pN >= P_MAX) return;
  const i = buf.pN++;
  P.x[i] = x;
  P.y[i] = y;
  P.z[i] = z;
  P.vx[i] = vx;
  P.vy[i] = vy;
  P.vz[i] = vz;
  P.age[i] = 0;
  P.life[i] = life;
  P.gl[i] = gl;
  P.sz[i] = sz;
  P.r[i] = r;
  P.g[i] = g;
  P.b[i] = b;
  P.ty[i] = ty;
  P.ph[i] = ph;
}

/** i 番目の粒子を消す（最後の粒子をそこに詰める） */
export function killP(i: number): void {
  const j = --buf.pN;
  if (i !== j) for (const a of PF) a[i] = a[j] ?? NaN;
}
/** 塵の粒 i を、プレイヤーのまわりの床の上（near なら近く、ほかは 10 から 15 先）に置き直す。置ける所が無ければ見えない所へ */
export function respawnDust(i: number, near: boolean): void {
  for (let tries = 0; tries < 8; tries++) {
    const a = mr() * Math.PI * 2,
      r = near ? Math.sqrt(mr()) * 15 : 10 + mr() * 5;
    const x = player.x + Math.cos(a) * r,
      z = player.z + Math.sin(a) * r,
      cx = Math.floor(x / CELL),
      cz = Math.floor(z / CELL);
    if (cx < 0 || cz < 0 || cx >= MW || cz >= MH) continue;
    const ci = cz * MW + cx,
      tt = level().tile[ci];
    if (tt !== TF && tt !== TC) continue;
    const lo = tt === TC ? -CH_D + 1 : 0.15,
      hi = Math.min(nth(level().ceil, ci) - 0.2, 8);
    dust.x[i] = x;
    dust.z[i] = z;
    dust.y[i] = lo + mr() * (hi - lo);
    return;
  }
  dust.x[i] = player.x;
  dust.z[i] = player.z;
  dust.y[i] = -50;
}
/** 塵の粒を全部置き直す（層の降る物で文字を変える：雪・灰・ふつうの塵） */
export function initDust(): void {
  const fl = level().stratum.fall;
  for (let i = 0; i < DUST_N; i++) {
    dust.ph[i] = mr() * 100;
    dust.g[i] = G(
      mpick(fl === 'snow' ? ['*', '.', '+', '*'] : fl === 'ash' ? [',', '.', '`', "'"] : ['.', '.', '.', '+', '*', "'", ':', '`']),
    );
    dust.s[i] = 0.1 + mr() * 0.11;
    respawnDust(i, true);
  }
}
