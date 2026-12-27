import { screened } from './cover.ts';
import { must, nth } from './array.ts';
import { flashK } from './calm.ts';
import { equippedCharmCount } from './gear.ts';
import type { LevelLight } from './generate.ts';
import { LANTERN } from './light.ts';
import { visualRandom } from './random.ts';
import { elementColor } from './runes.ts';
import {
  currentLevel,
  dynamicLightColors,
  dynamicLightPositions,
  type Monster,
  staticLightColors,
  blaze,
  clock,
  gear,
  graphics,
  currentLocation,
  lantern,
  player,
  vfx,
} from './state.ts';
import { CEILING_HEIGHT, CELL, MAP_HEIGHT, MAP_WIDTH, MAX_DYNAMIC_LIGHTS } from './world.ts';

/** cellLight が返す色（毎回同じ配列を書き直して返す。持っておく時は写すこと） */
const out: [number, number, number] = [0, 0, 0];
/** x・z のマスの明るさ（RGB）：そのマスに届く灯り（3つまで）と、燃えている火の明かり。マップの外は 0 */
export function cellLight(x: number, z: number): [number, number, number] {
  out[0] = out[1] = out[2] = 0;
  const cx = Math.floor(x / CELL),
    cz = Math.floor(z / CELL);
  if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT) return out;
  const level = currentLevel(),
    o = (cz * MAP_WIDTH + cx) * 3;
  for (let k = 0; k < 3; k++) {
    const id = level.cellLI[o + k] ?? NaN;
    if (id < 0) break;
    const L = nth(level.lights, id),
      w = (level.cellLW[o + k] ?? NaN) * L.int * L.f;
    out[0] += L.col[0] * w;
    out[1] += L.col[1] * w;
    out[2] += L.col[2] * w;
  }
  const fl = blaze.fireLight[cz * MAP_WIDTH + cx] ?? NaN;
  if (fl > 0) {
    out[0] += fl * 2.2;
    out[1] += fl * 0.99;
    out[2] += fl * 0.26;
  }
  return out;
}

/**
 * 生き物の体・倒れて崩れた文字・扉の文字に足すまわりの明かり（cellLight）の頭打ち。一番強い色が LIT_MAX を越えたら、色の比を保って LIT_MAX まで縮める。
 * 燃えているマスが固まった所では火の明かりが 10 を越え、光のにじみで白く飛ぶため（ふだんの灯りは床のマスの 96% ほどが 2 以下で、変わらない）
 */
export const LIT_MAX = 2;
/** cellLight の明かり l に掛ける倍率（一番強い色が LIT_MAX 以下なら 1） */
export const litScale = (l: readonly [number, number, number]): number => LIT_MAX / Math.max(l[0], l[1], l[2], LIT_MAX);

/** x・z のマスの天井の高さ。マップの外は CEILING_HEIGHT。座標が NaN の時は、範囲の確かめをすり抜けて undefined（呼ぶ側の計算で NaN になる） */
export const ceilAt = (x: number, z: number): number | undefined => {
  const cx = Math.floor(x / CELL),
    cz = Math.floor(z / CELL);
  if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT) return CEILING_HEIGHT;
  return currentLevel().ceil[cz * MAP_WIDTH + cx];
};

// ---------------------------------------------------------------- lights
/** 灯りの揺らぎ：灯りの種類ごとの、時刻 t の明るさの倍率。ランプはときどき暗くなる（見た目の乱数を引く） */
export function flicker(L: LevelLight, t: number): number {
  const p = L.ph;
  switch (L.type) {
    case 'brazier':
      return 0.8 + 0.09 * Math.sin(t * 8.3 + p) + 0.07 * Math.sin(t * 19.7 + p * 1.7) + 0.05 * Math.sin(t * 41.3 + p * 3.1);
    case 'crystal':
      return 0.8 + 0.2 * Math.sin(t * 0.8 + p);
    case 'rune':
      return 0.75 + 0.25 * Math.pow(0.5 + 0.5 * Math.sin(t * 1.6 + p), 2);
    case 'fungus':
      return 0.8 + 0.2 * Math.sin(t * 0.5 + p);
    case 'abyss':
      return 0.78 + 0.14 * Math.sin(t * 0.6 + p) + 0.08 * Math.sin(t * 2.7 + p * 2);
    case 'lamp': {
      let f = 0.9 + 0.08 * Math.sin(t * 3.1 + p);
      if (Math.sin(t * 0.37 + p * 5) * Math.sin(t * 1.9 + p) > 0.9) f *= 0.3 + 0.5 * visualRandom();
      return f;
    }
    case 'upstairs':
      return 0.9 + 0.1 * Math.sin(t * 1.3 + p);
    case 'tele':
      return 0.75 + 0.25 * Math.sin(t * 2.2 + p);
    case 'portal':
      return 0.85 + 0.15 * Math.sin(t * 2.3 + p);
    case 'bstairs':
    case 'stairs':
      return 0.88 + 0.12 * Math.sin(t * 1.4 + p);
    case 'fall':
      return 0.9 + 0.1 * Math.sin(t * 2.1 + p);
    case 'veinlight':
      return 0.8 + 0.2 * Math.sin(t * 1.7 + p);
    case 'crater':
      return L.active ? 0.9 + 0.1 * Math.sin(t * 3 + p) : 0.25 + 0.08 * Math.sin(t * 2 + p);
    case 'spring':
      return L.active ? 0.9 : 0.3;
    case 'firefly':
      return 0.8 + 0.2 * Math.sin(t * 1.1 + p);
    case 'marsh':
      return 0.75 + 0.25 * Math.sin(t * 1.7 + p);
    case 'sun':
    case 'well':
      return 0.95 + 0.05 * Math.sin(t * 0.3 + p);
    case 'orb':
      return 0.9 + 0.1 * Math.sin(t * 0.7 + p);
    case 'bloodwort':
      return (L.fade === undefined ? 1 : L.fade) * (0.85 + 0.15 * Math.sin(t * 2.2 + p));
    case 'vent':
      return 0.04 + (L.boost || 0);
    case 'pitglow':
      return currentLevel().collapsed ? 0.85 + 0.15 * Math.sin(t * 1.3 + p) : 0;
    case 'xlight':
      return 0.85 + 0.15 * Math.sin(t * 0.6 + p);
    case 'torch':
      return 0.8 + 0.08 * Math.sin(t * 9.1 + p) + 0.07 * Math.sin(t * 21.3 + p * 1.7) + 0.05 * Math.sin(t * 37.9 + p * 2.9);
    case 'lava':
      return 0.85 + 0.1 * Math.sin(t * 0.7 + p) + 0.05 * Math.sin(t * 2.3 + p);
    case 'embers':
      return 0.7 + 0.15 * Math.sin(t * 7.3 + p) + 0.1 * Math.sin(t * 17.1 + p * 2);
    case 'relic':
      return 0.85 + 0.15 * Math.sin(t * 1.1 + p);
    case 'pages':
      return 0.8 + 0.2 * Math.sin(t * 0.7 + p);
    case 'mist':
      return 0.75 + 0.25 * Math.sin(t * 0.4 + p);
  }
  return 1;
}
/**
 * 灯りを描画に渡す配列（staticLightColors・dynamicLightPositions・dynamicLightColors）を書き直す：階の灯りの明るさ（揺らぎ・影の獣・眠る竜・不死の王の冷たい光）、
 * 手元の灯り（詠唱の間は性質の色に寄る）、稲妻の光り、灯りを持つ生き物（近い順）
 */
export function updateLights(t: number): void {
  staticLightColors.fill(0);
  let shadowK = 1;
  for (const m of currentLocation.monsters)
    if (m.ty.beast && must(m.ty.spec, '獣の体の作り spec').shadow && !m.sleep) {
      const d = Math.hypot(m.x - player.x, m.z - player.z);
      if (d < 16) shadowK = Math.min(shadowK, 0.45 + (0.55 * d) / 16);
    }
  const drag = currentLocation.monsters.filter((m) => m.ty.dragon && m.sleep),
    lich = currentLocation.monsters.filter((m) => m.ty.lich);
  currentLevel().lights.forEach((L, i) => {
    let f = flicker(L, t) * shadowK;
    let c0 = nth(L.col, 0),
      c1 = nth(L.col, 1),
      c2 = nth(L.col, 2);
    for (const m of drag) {
      const d = Math.hypot(L.x - m.x, L.z - m.z);
      if (d < 11) f *= 1 - 0.35 * (1 - d / 11) * (0.5 + 0.5 * Math.sin(t * 0.8 + (m.ph ?? NaN)));
    }
    for (const m of lich) {
      const d = Math.hypot(L.x - m.x, L.z - m.z);
      if (d < 12) {
        const k2 = (1 - d / 12) * 0.8;
        c0 = c0 * (1 - k2) + 0.55 * k2;
        c1 = c1 * (1 - k2) + 0.8 * k2;
        c2 = c2 * (1 - k2) + 1.0 * k2;
      }
    }
    L.f = f;
    const k = L.int * f;
    staticLightColors[i * 3] = c0 * k;
    staticLightColors[i * 3 + 1] = c1 * k;
    staticLightColors[i * 3 + 2] = c2 * k;
  });
  dynamicLightPositions.fill(0);
  dynamicLightColors.fill(0);
  const lf = 0.96 + 0.03 * Math.sin(t * 7.1) + 0.02 * Math.sin(t * 13.3);
  dynamicLightPositions[0] = graphics.camera.position.x - Math.sin(player.yaw) * 0.25;
  dynamicLightPositions[1] = graphics.camera.position.y - 0.2;
  dynamicLightPositions[2] = graphics.camera.position.z - Math.cos(player.yaw) * 0.25;
  dynamicLightPositions[3] = lantern.r * (1 + 0.35 * equippedCharmCount('lamp'));
  dynamicLightColors[0] = nth(LANTERN, 0) * lf * lantern.k;
  dynamicLightColors[1] = nth(LANTERN, 1) * lf * lantern.k;
  dynamicLightColors[2] = nth(LANTERN, 2) * lf * lantern.k;
  if (gear.castSt && gear.hands) {
    const kk =
        Math.min(1, gear.castSt.t / Math.max(0.01, gear.castSt.need)) *
        (gear.castSt.full ? 1 + 0.15 * Math.sin(clock.gameTimeSeconds * 14) : 1),
      cc = elementColor(gear.hands[gear.castSt.h].elem ? must(gear.hands[gear.castSt.h].elem, '性質のルーン').type : null);
    for (let q = 0; q < 3; q++)
      dynamicLightColors[q] = nth(dynamicLightColors, q) * (1 - 0.55 * kk) + nth(must(cc, '性質の色'), q) * 2.6 * kk;
  }
  const list = currentLocation.monsters
    // 骨の山（骸骨兵が崩れている間）は、体を描かないので光らない
    .filter(
      (m) =>
        m.ty.light > 0 &&
        !m.ty.invisible &&
        !m.hidden &&
        !screened(m) &&
        m.down === undefined &&
        (m.ty.form !== 'eel' || (m.surf ?? NaN) > 0),
    )
    .map((m): [number, Monster] => [(m.x - player.x) ** 2 + (m.z - player.z) ** 2, m])
    .sort((a, b) => a[0] - b[0]);
  const flOn = vfx.zapFlash && vfx.zapFlash.t > 0;
  if (flOn) {
    const s5 = MAX_DYNAMIC_LIGHTS - 1,
      k5 = must(vfx.zapFlash, '稲妻の光り').t > 900 ? 1 : Math.min(1, must(vfx.zapFlash, '稲妻の光り').t / 0.16) * flashK();
    dynamicLightPositions[s5 * 4] = must(vfx.zapFlash, '稲妻の光り').x;
    dynamicLightPositions[s5 * 4 + 1] = must(vfx.zapFlash, '稲妻の光り').y;
    dynamicLightPositions[s5 * 4 + 2] = must(vfx.zapFlash, '稲妻の光り').z;
    dynamicLightPositions[s5 * 4 + 3] = must(vfx.zapFlash, '稲妻の光り').r || 6;
    dynamicLightColors[s5 * 3] = nth(must(vfx.zapFlash, '稲妻の光り').col, 0) * 3 * k5;
    dynamicLightColors[s5 * 3 + 1] = nth(must(vfx.zapFlash, '稲妻の光り').col, 1) * 3 * k5;
    dynamicLightColors[s5 * 3 + 2] = nth(must(vfx.zapFlash, '稲妻の光り').col, 2) * 3 * k5;
  }
  for (let k = 0; k < MAX_DYNAMIC_LIGHTS - (flOn ? 2 : 1) && k < list.length; k++) {
    const m = nth(list, k)[1],
      s = k + 1,
      ty = m.ty;
    dynamicLightPositions[s * 4] = m.x;
    dynamicLightPositions[s * 4 + 1] = must(m.y, '足もとの高さ y') + (ty.fl ? 0 : 0.9);
    dynamicLightPositions[s * 4 + 2] = m.z;
    dynamicLightPositions[s * 4 + 3] = ty.light * (1 + (m.alert ?? NaN) * 0.3);
    const pulse = (0.85 + 0.15 * Math.sin(t * 2.3 + (m.ph ?? NaN))) * 0.8 * (m.glow ?? NaN);
    const lc = ty.lcol || ty.col;
    dynamicLightColors[s * 3] = lc[0] * pulse;
    dynamicLightColors[s * 3 + 1] = lc[1] * pulse;
    dynamicLightColors[s * 3 + 2] = lc[2] * pulse;
  }
}
