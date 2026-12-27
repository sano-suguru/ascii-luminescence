// 隠れた敵の位置を影で知らせない。影の計算は見た目に限り、敵が気づく明るさには反映しない。
import { screened } from './cover.ts';
import { must, nth } from './array.ts';
import type { Body, Glyph } from './bodies/kit.ts';
import { lastPose } from './bodies/lastking.ts';
import { bodyUnseen } from './monsters.ts';
import { clamp } from './rng.ts';
import { castWalls } from './shadecast.ts';
import {
  currentLevel,
  cellData,
  clock,
  dynamicLightColors,
  dynamicLightPositions,
  footShadowData,
  graphics,
  currentLocation,
  type Mob,
  player,
  bodyShadowData,
  staticLightColors,
  shadowCounts,
} from './state.ts';
import { CELL, MAP_HEIGHT, MAP_WIDTH, MAX_DYNAMIC_LIGHTS, MAX_FOOT_SHADOWS, MAX_BODY_SHADOWS, MAX_STATIC_LIGHTS } from './world.ts';

/** 体を見立てた楕円体（体の座標。大きさ scale を掛ける前）：真ん中と、3つの向きの半径 */
export interface Blob {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}
/** 1つの体を分ける数の上限 */
const PARTS = 4;
/** 影を落とさない部位（炎・まわりを回る光・舌） */
const LIGHT_PARTS = new Set(['flame', 'orbit', 'tongue', 'ap']);
const AXES = ['x', 'y', 'z'] as const;
type P3 = Record<(typeof AXES)[number], number>;

/** 点の集まりを、真ん中と広がり（標準偏差の2倍。面に散った点では、ほぼ端まで）で楕円体にする */
function blobOf(pts: readonly P3[]): Blob {
  const m = { x: 0, y: 0, z: 0 },
    v = { x: 0, y: 0, z: 0 };
  for (const a of AXES) {
    for (const p of pts) m[a] += p[a] / pts.length;
    for (const p of pts) v[a] += (p[a] - m[a]) ** 2 / pts.length;
  }
  const r = (q: number): number => Math.max(0.05, Math.sqrt(q) * 1.9);
  return { ...m, rx: r(v.x), ry: r(v.y), rz: r(v.z) };
}
/** 楕円体を決めるのに見る点の数の上限（多い体は、間を空けて拾う） */
const SAMPLES = 240;
/** 体の点を、一番細長い集まりから順に、長い向きの真ん中で二つに割り、楕円体にする */
export function bodyBlobs(form: readonly Glyph[]): Blob[] {
  const pts: P3[] = [];
  const solid = form.filter((p) => !LIGHT_PARTS.has(p.part)),
    step = Math.max(1, Math.floor(solid.length / SAMPLES));
  for (let i = 0; i < solid.length; i += step) {
    const p = nth(solid, i);
    // 羽の点などは、軸の位置に置き直す
    const q = { x: p.cx ?? p.x, y: p.cy ?? p.y, z: p.cz ?? p.z };
    if (Number.isFinite(q.x + q.y + q.z)) pts.push(q);
  }
  if (!pts.length) return [];
  const parts = [{ pts, b: blobOf(pts) }];
  while (parts.length < PARTS) {
    let at = -1,
      most = 1.7;
    parts.forEach(({ pts: q, b }, i) => {
      if (q.length < 12) return;
      const [lo, , hi] = [b.rx, b.ry, b.rz].sort((a, c) => a - c),
        long = (hi ?? 0) / Math.max(lo ?? 1, 0.12) + (hi ?? 0) * 0.4;
      if (long > most) {
        most = long;
        at = i;
      }
    });
    if (at < 0) break;
    const { pts: q, b } = nth(parts, at),
      a = b.rx >= b.ry && b.rx >= b.rz ? 'x' : b.ry >= b.rz ? 'y' : 'z',
      lo = q.filter((p) => p[a] < b[a]),
      hi = q.filter((p) => p[a] >= b[a]);
    if (!lo.length || !hi.length) break;
    parts.splice(at, 1, { pts: lo, b: blobOf(lo) }, { pts: hi, b: blobOf(hi) });
  }
  return parts.map((p) => p.b);
}
const blobsOf = new WeakMap<object, Blob[]>();
const formOf = (m: Mob): Body => m.drawForm || must(m.form, '形 form');
const blobs = (m: Mob): Blob[] => blobsOf.get(formOf(m)) ?? [];

/** 影を落とす距離（プレイヤーから、m）。FAR で消えきるように、NEAR から薄くする */
const NEAR = 15,
  FAR = 20;
/** 生き物1体が、影を落とす灯りの数の上限 */
const LIGHTS = 3;
/** 灯りの強さの目安（色の3つの値の大きい方）がこれより弱い所では、その灯りの影を作らない */
const FAINT = 0.03;

/** 影の濃さ（0 なら影を落とさない） */
export function shadeOf(m: Mob): number {
  if (m.drawHide || m.hidden || m.dead || m.down !== undefined || (m.ty.invisible && !m.visible)) return 0;
  const d = Math.hypot(m.x - player.x, m.z - player.z);
  if (d > FAR || bodyUnseen(m, d) || screened(m)) return 0;
  let k = 1 - clamp((d - NEAR) / (FAR - NEAR), 0, 1);
  if (m.ty.form === 'eel') k *= clamp(m.surf ?? 0, 0, 1);
  if (m.ty.habitat === 'deep') k *= clamp(m.rise ?? 0, 0, 1);
  // 向こうの透ける体は、影も薄い
  if (m.ty.form === 'wraith') k *= 0.6;
  return k;
}

/** さえぎられる灯り：シェーダーでの番号（階の灯りは 1 から、動く灯りは MAX_STATIC_LIGHTS+1 から）・位置・そこでの強さ */
interface Cast {
  id: number;
  x: number;
  y: number;
  z: number;
  w: number;
}
function lightsAt(m: Mob): Cast[] {
  const level = currentLevel(),
    y = (m.y ?? 0) + 0.6,
    cell = Math.floor(m.z / CELL) * MAP_WIDTH + Math.floor(m.x / CELL),
    out: Cast[] = [];
  const add = (id: number, x: number, ly: number, z: number, rad: number, col: Float32Array, o: number): void => {
    const f = 1 - Math.hypot(x - m.x, ly - y, z - m.z) / rad;
    if (!(f > 0)) return;
    const w = f * f * Math.max(col[o] ?? 0, col[o + 1] ?? 0, col[o + 2] ?? 0);
    if (w > FAINT) out.push({ id, x, y: ly, z, w });
  };
  level.lights.forEach((L, i) => {
    if (i < MAX_STATIC_LIGHTS && L.vis?.[cell]) add(i + 1, L.x, L.y, L.z, L.rad, staticLightColors, i * 3);
  });
  // 動く灯り：0 番（手元の灯り）の影は、目のすぐ後ろから見るので、ほとんど見えない。自分の体の光は、自分ではさえぎらない
  for (let i = 1; i < MAX_DYNAMIC_LIGHTS; i++) {
    const x = nth(dynamicLightPositions, i * 4),
      z = nth(dynamicLightPositions, i * 4 + 2),
      rad = nth(dynamicLightPositions, i * 4 + 3);
    if (rad > 0 && Math.hypot(x - m.x, z - m.z) > 0.05)
      add(MAX_STATIC_LIGHTS + 1 + i, x, nth(dynamicLightPositions, i * 4 + 1), z, rad, dynamicLightColors, i * 3);
  }
  return out.sort((a, b) => b.w - a.w).slice(0, LIGHTS);
}

const rowOf = new Float32Array(MAP_WIDTH);
/** 動く灯り（光る敵・稲妻）が壁を抜けないように、向きごとの壁までの距離を、マスの絵の下の行に書く */
function castMoving(): void {
  const { tile } = currentLevel();
  let any = false;
  for (let i = 1; i < MAX_DYNAMIC_LIGHTS; i++) {
    const rad = nth(dynamicLightPositions, i * 4 + 3);
    if (!(rad > 0)) continue;
    any = true;
    castWalls(nth(dynamicLightPositions, i * 4), nth(dynamicLightPositions, i * 4 + 2), rad, tile, MAP_WIDTH, rowOf, 0);
    const o = (MAP_HEIGHT + 1 + i) * MAP_WIDTH * 4;
    for (let k = 0; k < MAP_WIDTH; k++) cellData[o + k * 4] = (nth(rowOf, k) / rad) * 255;
  }
  if (any) graphics.cellTexture.needsUpdate = true;
}

/** 体を照らす一番強い灯り：向き（生き物から灯りへ。長さ 1）と、明暗の強さ k（ほかの灯りより強いほど大きい。0 から 1） */
export interface Key {
  x: number;
  y: number;
  z: number;
  k: number;
}
const keys = new Map<Mob, Key>();
/** 今のフレームに、生き物 m の体を照らす一番強い灯り（無ければ undefined。体の、灯りの反対側を暗く描く） */
export const keyLight = (m: Mob): Key | undefined => keys.get(m);

/** 今のフレームの影の組を、描画に渡す配列（bodyShadowData・footShadowData・shadowCounts）に書き直す */
export function updateShades(): void {
  let n = 0,
    feet = 0;
  const near = currentLocation.monsters
    .map((m) => ({ m, k: shadeOf(m), d: Math.hypot(m.x - player.x, m.z - player.z) }))
    .filter((q) => q.k > 0)
    .sort((a, b) => a.d - b.d);
  // 初めて影を落とす体の楕円体を作る。1フレームに1体だけ（まとめて作ると、群れに近づいた時に時間のかかるフレームができる。影は遠くでは薄いので、遅れは見えない）
  const fresh = near.find(({ m }) => !blobsOf.has(formOf(m)));
  if (fresh) blobsOf.set(formOf(fresh.m), bodyBlobs(formOf(fresh.m)));
  // 足もと：低い所にある楕円体の真下。高い所を飛ぶ体ほど、薄く広い
  for (const { m, k } of near) {
    // 水から腕だけを出している体（クラーケン）には、床に付いた足もとが無い
    if (m.ty.form === 'kraken' || m.ty.form === 'deepkraken') continue;
    const sc = m.ty.scale,
      cy = Math.cos(m.yaw ?? 0),
      sy = Math.sin(m.yaw ?? 0),
      list = blobs(m),
      low = Math.min(...list.map((b) => b.y - b.ry));
    for (const b of list) {
      if (feet >= MAX_FOOT_SHADOWS || b.y - b.ry > low + 0.25) continue;
      const h = Math.max(0, (m.y ?? 0) + (b.y - b.ry) * sc),
        r = Math.sqrt(b.rx * b.rz) * sc * 0.9 + 0.12 + h * 0.25;
      footShadowData.set(
        [m.x + (b.x * cy + b.z * sy) * sc, m.z + (-b.x * sy + b.z * cy) * sc, r, k * clamp(1 - h / 1.6, 0, 1)],
        feet++ * 4,
      );
    }
  }
  keys.clear();
  // 灯りをさえぎる組：近い生き物の強い灯りから、入るだけ
  const lit = near.map((q) => ({ ...q, lights: lightsAt(q.m) }));
  for (const { m, lights } of lit) {
    const L = lights[0];
    if (!L) continue;
    const dx = L.x - m.x,
      dy = L.y - (m.y ?? 0) - 0.5 * m.ty.scale,
      dz = L.z - m.z,
      l = Math.max(0.1, Math.hypot(dx, dy, dz)),
      all = lights.reduce((q, o) => q + o.w, 0);
    keys.set(m, { x: dx / l, y: dy / l, z: dz / l, k: Math.sqrt(L.w / all) * clamp(L.w / 0.2, 0, 1) });
  }
  for (let j = 0; j < LIGHTS; j++)
    for (const { m, k, lights } of lit) {
      const L = lights[j];
      if (!L) continue;
      const list = blobs(m);
      if (n + list.length > MAX_BODY_SHADOWS) continue;
      const sc = m.ty.scale,
        yaw = (m.yaw ?? 0) + (m.key === 'final' ? (lastPose(m, clock.gameTimeSeconds)?.spin ?? 0) : 0),
        cy = Math.cos(yaw),
        sy = Math.sin(yaw);
      for (const b of list) {
        const x = m.x + (b.x * cy + b.z * sy) * sc,
          y = (m.y ?? 0) + b.y * sc,
          z = m.z + (-b.x * sy + b.z * cy) * sc,
          ix = 1 / (b.rx * sc),
          iy = 1 / (b.ry * sc),
          iz = 1 / (b.rz * sc),
          dx = L.x - x,
          dz = L.z - z,
          lx = (dx * cy - dz * sy) * ix,
          ly = (L.y - y) * iy,
          lz = (dx * sy + dz * cy) * iz,
          // 灯りが体の中かすぐそばにある時は、まわりがまるごと影になってしまうので薄くする
          far = clamp((Math.hypot(lx, ly, lz) - 1.05) / 0.7, 0, 1);
        bodyShadowData.set([x, y, z, L.id, cy * ix, sy * ix, iy, k * far, lx, ly, lz, iz], n++ * 12);
      }
    }
  castMoving();
  shadowCounts.sh.value = n;
  shadowCounts.foot.value = feet;
}
