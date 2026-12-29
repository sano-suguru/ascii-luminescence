// 演出中に閉じても報酬を失わないように、勝利の確定と演出の終了を分ける。
import { aisleLights } from './aisle-lights.ts';
import { must, nth, lookup } from './array.ts';
import { sChime, sHeal } from './audio.ts';
import { lightWings, UNFURL, shadowKingScale } from './bodies/lastking.ts';
import { fineInk } from './bodies/royal-light.ts';
import { losClear } from './occlusion.ts';
import { banner } from './banner.ts';
import { showReturn } from './skyline.ts';
import { flashK } from './calm.ts';
import { crumble } from './debris.ts';
import { glyphIndex } from './glyphs.ts';
import { say, sayTitle } from './lang.ts';
import { LIGHTS_GO } from './levels.ts';
import { LEGEND_KINDS, LEGEND_ORDER } from './names.ts';
import { addDynamicGlyph, spawn } from './particles.ts';
import { visualRandom } from './random.ts';
import { victory } from './results.ts';
import { clamp } from './rng.ts';
import { currentLevel, adventure, graphics, currentLocation, player, ui } from './state.ts';
import { CELL, MAP_WIDTH, cellCenter } from './world.ts';

/** 波が広がり始める秒・題を出す秒・結果の画面を出す秒 */
const WAVE = 1.7,
  TITLE = 2.6,
  END = 9;
/** 光の色 */
const GOLD = [1, 0.78, 0.42] as const;
/** 波の広がり（m）：初めはゆっくり、だんだん速く */
const reach = (t: number): number => (t < WAVE ? 0 : 2.4 * (t - WAVE) + 2.1 * (t - WAVE) ** 2);
let owed = 0,
  /** 見せ場の間か（ほかの表示を消す印 body.win を付けたか） */
  on = false;

/** dt 秒進める（毎フレーム。勝っていない時は、波を消しておくだけ） */
export function updateEnding(dt: number): void {
  const w = currentLocation.finalEncounter?.won,
    u = must(graphics.uniforms).uDay.value;
  if (!w || !ui.started) {
    if (on) document.body.classList.remove('win');
    on = false;
    showReturn(0);
    u.w = 0;
    return;
  }
  const t0 = w.t,
    at = (s: number): boolean => t0 < s && w.t >= s;
  w.t += dt;
  const r = reach(w.t);
  u.x = w.x;
  u.y = w.z;
  u.z = r;
  u.w = w.t < WAVE ? 0 : flashK();
  if (!on && w.t < END) document.body.classList.add('win');
  on = true;
  if (at(WAVE)) sHeal(w.x, w.z);
  for (let k = 0; k < 8; k++) if (at(WAVE + 0.35 + k * 0.5)) sChime(w.x, w.z, 0.5);
  if (at(TITLE)) title();
  // 足場から地上へ灯りが広がるのを見届けてから、出発の町へ。
  const rise = clamp((w.t - 5.5) / 2.4, 0, 1);
  showReturn(rise * rise * (3 - 2 * rise));
  for (const m of currentLocation.monsters)
    if (!m.dead && !m.ty.critter && Math.hypot(m.x - w.x, m.z - w.z) < r) {
      m.dead = true;
      crumble(m);
    }
  // 波の中では、床から光の文字が立ちのぼる
  owed = w.t < WAVE ? 0 : owed + dt * 70 * clamp(1.6 - w.t / END, 0.3, 1);
  for (; owed >= 1; owed--) {
    const a = visualRandom() * 6.2832,
      d = 1.5 + visualRandom() * 15,
      x = player.x + Math.cos(a) * d,
      z = player.z + Math.sin(a) * d,
      b = 1.4 + visualRandom() * 1.6;
    if (Math.hypot(x - w.x, z - w.z) > r) continue;
    spawn(
      x,
      0.1 + visualRandom() * 1.5,
      z,
      (visualRandom() - 0.5) * 0.3,
      0.5 + visualRandom() * 1.1,
      (visualRandom() - 0.5) * 0.3,
      2 + visualRandom() * 2,
      glyphIndex(nth(['*', '+', "'", '.', 'o'], Math.floor(visualRandom() * 5))),
      0.08 + visualRandom() * 0.12,
      GOLD[0] * b,
      GOLD[1] * b,
      GOLD[2] * b,
      0,
    );
  }
  if (w.t >= END && !adventure.dead) {
    document.body.classList.remove('win');
    victory();
  }
}
/** 光の柱と、集まっていく三つの光を描く（t はゲームの時刻） */
export function drawEnding(t: number): void {
  const w = currentLocation.finalEncounter?.won;
  if (!w || !ui.started) return;
  const cell = Math.floor(w.z / CELL) * MAP_WIDTH + Math.floor(w.x / CELL),
    top = currentLocation.level?.ceil[cell] ?? 8,
    grow = clamp((w.t - 0.9) / 0.9, 0, 1),
    fade = clamp((END + 1 - w.t) / 3, 0.25, 1);
  if (grow > 0)
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * 6.2832 + t * 0.5,
        rad = k === 0 ? 0 : 0.35 + 0.15 * Math.sin(t * 2 + k),
        b = (k === 0 ? 1.5 : 1.1) * grow * fade * (0.4 + 0.6 * flashK());
      for (let y = 0.2; y < top * grow; y += 0.42)
        addDynamicGlyph(
          w.x + Math.cos(a) * rad,
          y,
          w.z + Math.sin(a) * rad,
          glyphIndex(k === 0 ? '|' : nth(['*', "'", '+', ':'], (k + Math.floor(y * 2 + t * 6)) % 4)),
          k === 0 ? 0.3 : 0.17,
          GOLD[0] * b,
          GOLD[1] * b,
          GOLD[2] * b,
        );
    }
  // 三つの光：手元から柱へ飛び、まわりながら昇る
  LEGEND_ORDER.forEach((k, j) => {
    const up = Math.max(0, w.t - 1.8 - j * 0.2);
    light(k, j, clamp((w.t - 0.3 - j * 0.2) / 1.3, 0, 1), w.x, w.z, 1.3, Math.min(top - 2, up * 0.7), t, 1);
  });
}
// 三つの光が飛び去った後も、橋の低い位置を同じ文字が伝う。角の先の王や敵は探さない。
function drawAisle(t: number, seat: number, power: number): void {
  const road = currentLevel().dais;
  if (!road || !(power > 0)) return;
  const [sx, sz] = cellCenter(seat);
  power *= clamp((Math.hypot(sx - player.x, sz - player.z) - 6) / 5, 0, 1);
  if (!power) return;
  aisleLights(road.path, t, (x, y, z, j, tail, fade) => {
    const cell = Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL);
    if (currentLocation.visibleCellStamps[cell] !== currentLocation.fovStamp) return;
    const d = Math.hypot(x - player.x, z - player.z);
    if (d < 1.75 || d > 26) return;
    const light = lookup(LEGEND_KINDS, nth(LEGEND_ORDER, j)),
      a = fade * power * clamp(Math.min((d - 1.75) / 3.2, (26 - d) / 6), 0, 1) * (tail ? 1.26 - tail * 0.31 : 1.69),
      size = (tail ? 0.18 : 0.45) * clamp(d / 9, 0.59, 1.8);
    addDynamicGlyph(x, y, z, glyphIndex(tail ? '.' : light.ch), size, a * nth(light.col, 0), a * nth(light.col, 1), a * nth(light.col, 2));
  });
}

/** 王の影が立ち上がる前：三つの光が手を離れて影の立つ所へ飛び、輪を縮めながら闇に飲まれていく（目を、立ち上がる所へ導く） */
export function drawRise(t: number): void {
  const st = currentLocation.finalEncounter;
  if (!st || !ui.started || adventure.won || st.boss?.dead) return;
  if (st.boss) {
    drawAisle(t, st.c0, 1);
    return;
  }
  if (!(st.bossT > 0) || st.bossT > LIGHTS_GO) return;
  drawAisle(t, st.c0, clamp((LIGHTS_GO - st.bossT - 0.7) / 1.3, 0, 1));
  const [x, z] = cellCenter(st.c0),
    u = LIGHTS_GO - st.bossT,
    gone = clamp((u - 2.7) / 1, 0, 1);
  // 光が集まった所に立つ、細い光の筋（上から闇に飲まれる）
  if (u > 1.9)
    for (let y = 0.2; y < 9 * clamp((u - 1.9) / 0.6, 0, 1) * (1 - gone); y += 0.6)
      addDynamicGlyph(x, y, z, glyphIndex('|'), 0.4, GOLD[0] * 1.4, GOLD[1] * 1.4, GOLD[2] * 1.4);
  const left = st.bossT,
    sc = shadowKingScale(currentLevel().ceil[st.c0] || 6),
    lift = (sc * 2.05 - 1.1) * gone;
  LEGEND_ORDER.forEach((k, j) =>
    light(k, j, clamp((u - j * 0.25) / 1.9, 0, 1), x, z, 1.6 * (1 - gone), 1.4 * (1 - gone) + lift, t, 1 - gone * 0.8),
  );
  if (left >= UNFURL) return;
  const dx = player.x - x,
    dz = player.z - z,
    d = Math.hypot(dx, dz);
  if (d < 1.1 || !losClear(player.x, player.eye, player.z, x, 1.6, z)) return;
  const cy = dz / d,
    sy = dx / d,
    near = clamp((d - 1.1) / 3, 0, 1),
    inkBoost = graphics.bloom?.enabled === false ? fineInk(graphics.uniforms?.uScale.value ?? 600, sc, d) : 0,
    colors = LEGEND_ORDER.map((key) => lookup(LEGEND_KINDS, key).col);
  lightWings(left, (px, py, pz, ch, j, b, s) => {
    const [r, g, blue] = nth(colors, j),
      wx = x + sc * (px * cy + pz * sy),
      wz = z + sc * (pz * cy - px * sy),
      wy = sc * py;
    if (wy <= 0.05) return;
    const a = near * b * (1 + 0.4 * inkBoost);
    addDynamicGlyph(wx, wy, wz, glyphIndex(ch), s * sc * clamp(d / 12, 1, 1.65) * (1 + inkBoost * 0.24), a * r, a * g, a * blue);
  });
}
/** 飛んでいく光を1つ描く：伝説の物 k（並びの番号 j）が、手元から（x・z）のまわりの輪（半径 ring）へ、割合 fly だけ飛んだ所。up は輪の高さ、b は明るさ */
function light(k: string, j: number, fly: number, x: number, z: number, ring: number, up: number, t: number, b: number): void {
  const kd = lookup(LEGEND_KINDS, k),
    e = fly * fly * (3 - 2 * fly),
    a = (j / 3) * 6.2832 + t * 1.6,
    // 尾：少し前にいた所へ、点を並べる
    at = (q: number): [number, number, number] => {
      const f = Math.max(0, e - q * 0.012),
        aq = a - q * 0.09;
      return [
        player.x + (x + Math.cos(aq) * ring - player.x) * f,
        1.1 + Math.sin(f * 3.1416) * 1.6 + up * f,
        player.z + (z + Math.sin(aq) * ring - player.z) * f,
      ];
    };
  for (let q = 0; q < 9; q++) {
    const [px, py, pz] = at(q),
      c = (q ? 1.3 - q * 0.13 : 1.25) * b,
      d = Math.hypot(px - player.x, pz - player.z),
      // 遠くへ飛んでも、何の光か見えるように、離れるほど大きく描く。目の前では、画面をふさがないように小さくする
      big = d < 2.4 ? 0.12 + 0.88 * (d / 2.4) ** 2 : Math.max(1, d / 9);
    addDynamicGlyph(
      px,
      py,
      pz,
      glyphIndex(q ? '.' : kd.ch),
      (q ? 0.17 : 0.5) * big,
      nth(kd.col, 0) * c,
      nth(kd.col, 1) * c,
      nth(kd.col, 2) * c,
    );
  }
}
/** 真ん中に出す題（層の名前と同じ所） */
function title(): void {
  const R = must(adventure.history).rulers,
    last = nth(R, R.length - 1);
  banner(say`${last.title}${last.name}の影が、ほどけていく`, sayTitle('光は戻った'));
}
