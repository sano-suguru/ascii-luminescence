// 王の影を倒した後の見せ場：影がほどけた所に光の柱が立ち、持ってきた三つの光が集まり、そこから灯りの波が広がって、底の闇に色が戻る。
// その後に、勝った時の画面（src/lib/results.ts の victory）を出す。勝ちの記録（伝承・途中の保存を消す）は、倒した瞬間に winRun が済ませているので、
// ここの途中で閉じても失わない。波の絵は src/lib/shaders.ts の dayOf、霧が晴れるのは src/lib/camera.ts の updateAtmosphere。
// この間は自由に歩けて、傷は受けない（src/lib/combat.ts の hurtPlayer）。残った敵は、波が届くと崩れる。
import { must, nth, lookup } from './array.ts';
import { sChime, sHeal } from './audio.ts';
import { flashK } from './calm.ts';
import { crumble } from './debris.ts';
import { G } from './glyphs.ts';
import { say, sayTitle } from './lang.ts';
import { LEGEND_KINDS, LEGEND_ORDER } from './names.ts';
import { dyn, spawn } from './particles.ts';
import { mr } from './random.ts';
import { victory } from './results.ts';
import { clamp } from './rng.ts';
import { adv, gfx, here, player, ui } from './state.ts';
import { CELL, MW } from './world.ts';

/** 波が広がり始める秒・題を出す秒・結果の画面を出す秒 */
const WAVE = 1.7,
  TITLE = 2.6,
  END = 9;
/** 光の色 */
const GOLD = [1, 0.78, 0.42] as const;
/** 波の広がり（m）：初めはゆっくり、だんだん速く */
const reach = (t: number): number => (t < WAVE ? 0 : 2.4 * (t - WAVE) + 2.1 * (t - WAVE) ** 2);
let owed = 0;

/** dt 秒進める（毎フレーム。勝っていない時は、波を消しておくだけ） */
export function updateEnding(dt: number): void {
  const w = here.finalSt?.won,
    u = must(gfx.U).uDay.value;
  if (!w || !ui.started) {
    u.w = 0;
    document.body.classList.remove('win');
    return;
  }
  const t0 = w.t,
    at = (s: number): boolean => t0 < s && w.t >= s;
  w.t += dt;
  const r = reach(w.t);
  u.x = w.x;
  u.y = w.z;
  u.z = r;
  u.w = w.t < WAVE ? 0 : 1;
  if (at(0.05)) document.body.classList.add('win');
  if (at(WAVE)) sHeal(w.x, w.z);
  for (let k = 0; k < 8; k++) if (at(WAVE + 0.35 + k * 0.5)) sChime(w.x, w.z, 0.5);
  if (at(TITLE)) title();
  for (const m of here.monsters)
    if (!m.dead && !m.ty.critter && Math.hypot(m.x - w.x, m.z - w.z) < r) {
      m.dead = true;
      crumble(m);
    }
  // 波の中では、床から光の文字が立ちのぼる
  owed = w.t < WAVE ? 0 : owed + dt * 70 * clamp(1.6 - w.t / END, 0.3, 1);
  for (; owed >= 1; owed--) {
    const a = mr() * 6.2832,
      d = 1.5 + mr() * 15,
      x = player.x + Math.cos(a) * d,
      z = player.z + Math.sin(a) * d,
      b = 1.4 + mr() * 1.6;
    if (Math.hypot(x - w.x, z - w.z) > r) continue;
    spawn(
      x,
      0.1 + mr() * 1.5,
      z,
      (mr() - 0.5) * 0.3,
      0.5 + mr() * 1.1,
      (mr() - 0.5) * 0.3,
      2 + mr() * 2,
      G(nth(['*', '+', "'", '.', 'o'], Math.floor(mr() * 5))),
      0.08 + mr() * 0.12,
      GOLD[0] * b,
      GOLD[1] * b,
      GOLD[2] * b,
      0,
    );
  }
  if (w.t >= END && !adv.dead) {
    document.body.classList.remove('win');
    victory();
  }
}
/** 光の柱と、集まっていく三つの光を描く（t はゲームの時刻） */
export function drawEnding(t: number): void {
  const w = here.finalSt?.won;
  if (!w || !ui.started) return;
  const cell = Math.floor(w.z / CELL) * MW + Math.floor(w.x / CELL),
    top = here.D?.ceil[cell] ?? 8,
    grow = clamp((w.t - 0.9) / 0.9, 0, 1),
    fade = clamp((END + 1 - w.t) / 3, 0.25, 1);
  if (grow > 0)
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * 6.2832 + t * 0.5,
        rad = k === 0 ? 0 : 0.35 + 0.15 * Math.sin(t * 2 + k),
        b = (k === 0 ? 1.5 : 1.1) * grow * fade * (0.4 + 0.6 * flashK());
      for (let y = 0.2; y < top * grow; y += 0.42)
        dyn(
          w.x + Math.cos(a) * rad,
          y,
          w.z + Math.sin(a) * rad,
          G(k === 0 ? '|' : nth(['*', "'", '+', ':'], (k + Math.floor(y * 2 + t * 6)) % 4)),
          k === 0 ? 0.3 : 0.17,
          GOLD[0] * b,
          GOLD[1] * b,
          GOLD[2] * b,
        );
    }
  // 三つの光：手元から柱へ飛び、まわりながら昇る
  LEGEND_ORDER.forEach((k, j) => {
    const fly = clamp((w.t - 0.3 - j * 0.2) / 1.3, 0, 1),
      e = fly * fly * (3 - 2 * fly),
      up = Math.max(0, w.t - 1.8 - j * 0.2),
      a = (j / 3) * 6.2832 + t * 1.6,
      ring = 1.3 * e,
      tx = w.x + Math.cos(a) * ring,
      tz = w.z + Math.sin(a) * ring,
      kd = lookup(LEGEND_KINDS, k),
      x = player.x + (tx - player.x) * e,
      z = player.z + (tz - player.z) * e,
      y = 1.1 + Math.sin(e * 3.1416) * 1.6 + Math.min(top - 2, up * 0.7);
    for (let q = 0; q < 6; q++) {
      const b = q ? 1.2 - q * 0.17 : 1.25;
      dyn(
        x - q * 0.09 * Math.cos(a + 1.57),
        y - q * 0.12,
        z - q * 0.09 * Math.sin(a + 1.57),
        G(q ? '.' : kd.ch),
        q ? 0.16 : 0.5,
        nth(kd.col, 0) * b,
        nth(kd.col, 1) * b,
        nth(kd.col, 2) * b,
      );
    }
  });
}
/** 真ん中に出す題（層の名前と同じ所） */
function title(): void {
  const el = document.getElementById('stratum');
  if (!el) return;
  const R = must(adv.HIST).rulers,
    last = nth(R, R.length - 1);
  el.innerHTML = `${say`${last.title}${last.name}の影が、ほどけていく`}\n<b>${sayTitle('光は戻った')}</b>`;
  el.classList.remove('show');
  // oxlint-disable-next-line typescript/no-meaningless-void-operator -- 読むと、ブラウザが配置を計算し、動きが初めからになる
  void el.offsetWidth;
  el.classList.add('show');
}
