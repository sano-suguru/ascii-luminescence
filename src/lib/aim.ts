import type { Spec } from './gear.ts';
import { traitValue } from './runes.ts';
import { canIdentify } from './cover.ts';
import { doorBlock, losClear, pillarFace, shotPillar } from './occlusion.ts';
export { doorBlock, losClear } from './occlusion.ts';
import { nth } from './array.ts';
import { flashK } from './calm.ts';
import { glyphIndex } from './glyphs.ts';
import { addDynamicGlyph } from './particles.ts';
import { clamp } from './rng.ts';
import { VM_MODELS, vmGauntPose, vmLowL, vmWandAt, vmWandPose, vmXbowPose } from './hands.ts';
import { seekable } from './monsters.ts';
import { padVal } from './padset.ts';
import {
  currentLevel,
  type Mob,
  type Monster,
  clock,
  fight,
  graphics,
  currentLocation,
  player,
  ui,
  weaponKickTime,
  bowReleaseDraw,
  wandPose,
} from './state.ts';
import { CELL, MAP_HEIGHT, MAP_WIDTH, CELL_COUNT, TILE_WALL, TILE_CRYSTAL } from './world.ts';

type V3 = [number, number, number];

export function aimOrigin(): V3 {
  return [graphics.camera.position.x, graphics.camera.position.y, graphics.camera.position.z];
}
/** 見ている向き（長さ1） */
export function viewDir(): V3 {
  const cp = Math.cos(player.pitch);
  return [-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp];
}
export const hittable = (m: Monster): boolean => !m.dead && !m.ty.peaceful;
/** 普通のクラーケンは頭も沈む。深みの主は触手を引っ込めても頭は水面に出ている。 */
export function surfaced(m: Mob): boolean {
  return m.ty.habitat !== 'deep' || m.ty.form === 'deepkraken' || (m.rise ?? 0) >= 0.3;
}

/** 直接撃った物は見えなくても当たる。照準補助・着弾の予告・自動追尾は姿が分かる間だけ。 */
export function aimable(m: Mob): boolean {
  return canIdentify(m) && seekable(m) && surfaced(m);
}

/** 深みの主は水際から額の目まで一続き。弾の高さにいちばん近い軸上の点を当たり判定に使う。
 *  水面に並ぶ飾りの触手や、頭より高い所は的に含めない。 */
export function shotHeight(m: Mob, y: number): number {
  const center = m.y + (m.ty.flier ? 0 : 0.6 * m.ty.scale);
  return m.ty.form === 'deepkraken' ? clamp(y, center, m.y + 1.62 * m.ty.scale) : center;
}

/** 顔を狙っているのに水際へ向けない。照準の広さは頭の上まで広げすぎない。 */
function sightHeight(m: Mob, eye: V3, dir: V3): number {
  if (m.ty.form !== 'deepkraken') return shotHeight(m, eye[1]);
  const d = Math.hypot(m.x - eye[0], m.z - eye[2]),
    y = eye[1] + (dir[1] * d) / Math.max(0.001, Math.hypot(dir[0], dir[2]));
  return Math.min(m.y + 1.34 * m.ty.scale, shotHeight(m, y));
}

/** 見ている向きの、前・右・上（どれも長さ1。上は、向きと右に直交して上を向く物） */
export function handUp(): [V3, V3, V3] {
  const [fx, fy, fz] = viewDir(),
    rx = Math.cos(player.yaw),
    rz = -Math.sin(player.yaw);
  let ux = -rz * fy,
    uy = rz * fx - rx * fz,
    uz = rx * fy;
  if (uy < 0) {
    ux = -ux;
    uy = -uy;
    uz = -uz;
  }
  const l = Math.hypot(ux, uy, uz) || 1;
  return [
    [fx, fy, fz],
    [rx, 0, rz],
    [ux / l, uy / l, uz / l],
  ];
}
// 柱に密着していると手先が柱の奥に出ることがある。照準と同じ側から放つ。
function clearOrigin(o: V3): V3 {
  const eye = aimOrigin();
  return shotPillar(...eye, ...o) ? eye : o;
}
/** 照準の先の点：見ている向きに進んで、最初に当たる壁・床・天井・生き物（40 まで。何にも当たらなければ、その先の点） */
export function aimPoint(): V3 {
  const [ox, oy, oz] = aimOrigin(),
    [dx, dy, dz] = viewDir();
  let x = ox,
    y = oy,
    z = oz;
  const near = currentLocation.monsters.filter((m) => aimable(m) && Math.hypot(m.x - ox, m.z - oz) < 42);
  for (let s = 0; s < 160; s++) {
    x += dx * 0.25;
    y += dy * 0.25;
    z += dz * 0.25;
    const ci = Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL);
    if (ci < 0 || ci >= CELL_COUNT) break;
    if (
      currentLevel().tile[ci] === TILE_WALL ||
      currentLevel().tile[ci] === TILE_CRYSTAL ||
      doorBlock(ci) ||
      pillarFace(ci, x - dx * 0.25, y - dy * 0.25, z - dz * 0.25, x, y, z) ||
      y < 0.02 ||
      y > (currentLevel().ceil[ci] ?? NaN)
    )
      return [x, y, z];
    for (const m of near) {
      const cy = shotHeight(m, y);
      if (Math.hypot(m.x - x, cy - y, m.z - z) < 0.42 + 0.35 * m.ty.scale) return [x, y, z];
    }
  }
  return [x, y, z];
}
export function centerPoint(): V3 {
  const [o0, o1, o2] = aimOrigin(),
    [f] = handUp();
  return [o0 + nth(f, 0) * 0.95, o1 + nth(f, 1) * 0.95, o2 + nth(f, 2) * 0.95];
}
/** 詠唱の円の位置：手の前で生まれ、溜まる（k が 0 から 1）につれて照準の前へ寄る。
 *  小杖（手 h の武器 weapon）は先の玉、籠手は甲の水晶、連弩は箱の上のまわり（wandPoint・gauntPoint・xbowPoint。溜めが切れて戻る途中に溜め直した時も、描いた姿の溜まり具合 wandPose に合わせる） */
export function castPoint(h: string, k: number, weapon?: string): V3 {
  // 両手持ちの杖は、右手の側に描いた溜まり具合を読む（左手で溜めた時は、wandPoint が lowL を掛けるので、その分を割っておく）
  const M = weapon ? VM_MODELS[weapon] : undefined,
    drawn = h === 'L' && !M?.two ? wandPose.L.k : wandPose.R.k,
    kk = Math.max(k, Math.min(1, drawn / (h === 'L' ? vmLowL(weapon) : 1))),
    w = wandPoint(h, weapon, kk) ?? gauntPoint(h, weapon, kk, 'gem') ?? xbowPoint(h, weapon, kk, 'box');
  if (w) return w;
  const a = handPoint(h),
    b = centerPoint(),
    e = 1 - Math.pow(1 - clamp(k, 0, 1), 2.2);
  return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e];
}
export function handPoint(h: string): V3 {
  const [o0, o1, o2] = aimOrigin(),
    [f, r, u] = handUp(),
    s = h === 'L' ? -1 : 1;
  return [
    o0 + nth(f, 0) * 0.95 + nth(r, 0) * s * 0.38 - nth(u, 0) * 0.27,
    o1 + nth(f, 1) * 0.95 - nth(u, 1) * 0.27,
    o2 + nth(f, 2) * 0.95 + nth(r, 2) * s * 0.38 - nth(u, 2) * 0.27,
  ];
}
export function drawSwing(): void {
  if (!((player.swing ?? NaN) > 0) || player.swingWave) return;
  const k = 1 - (player.swing ?? NaN) / 0.22,
    [fx, fy, fz] = viewDir(),
    rx = Math.cos(player.yaw),
    rz = -Math.sin(player.yaw);
  // up vector of the view = right x forward (flipped to point upward)
  let ux = -rz * fy,
    uy = rz * fx - rx * fz,
    uz = rx * fy;
  if (uy < 0) {
    ux = -ux;
    uy = -uy;
    uz = -uz;
  }
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul;
  uy /= ul;
  uz /= ul;
  // 斬撃は同じ軌道を通る。狙いのすぐ上を細くし、両端まで白い帯が残らないようにする。
  const [cx0, cy0, cz0] = aimOrigin(),
    tint = player.swingCol ?? [0.8, 0.75, 0.65],
    shine = (0.78 + 0.39 * flashK()) * (1 - k * 0.6);
  for (let q = 0; q < 7; q++) {
    const a = (q / 6 - 0.5) * 1.6 + (k - 0.5) * 1.2,
      u = Math.sin(a) * 0.75,
      v = Math.cos(a) * 0.35 - 0.2;
    addDynamicGlyph(
      cx0 + fx * 0.9 + rx * u + ux * v,
      cy0 + fy * 0.9 + uy * v,
      cz0 + fz * 0.9 + rz * u + uz * v,
      glyphIndex(q % 2 ? '/' : '-'),
      q % 2 ? 0.112 : 0.094,
      nth(tint, 0) * shine,
      nth(tint, 1) * shine,
      nth(tint, 2) * shine,
    );
  }
}
/**
 * 地面に落とす術の落ちる所：o から向き d に 0.3 ずつ進み（maxD まで。既定 22）、敵の体に当たればその足もと、壁・閉じた扉に当たればその手前、床に着けばそこ
 */
export function groundPoint(o: readonly number[], d: readonly number[], maxD?: number): [number, number] {
  let x = nth(o, 0),
    y = nth(o, 1),
    z = nth(o, 2),
    px = x,
    pz = z;
  for (let s2 = 0; s2 < (maxD || 22); s2 += 0.3) {
    x += nth(d, 0) * 0.3;
    y += nth(d, 1) * 0.3;
    z += nth(d, 2) * 0.3;
    const ci = Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL);
    if (pillarFace(ci, px, y - nth(d, 1) * 0.3, pz, x, y, z)) return [px, pz];
    for (const m of currentLocation.monsters) {
      if (!aimable(m)) continue;
      const cy = shotHeight(m, y);
      if (Math.hypot(m.x - x, cy - y, m.z - z) < 0.6 + 0.35 * m.ty.scale) return [m.x, m.z];
    }
    if (ci < 0 || ci >= CELL_COUNT || currentLevel().tile[ci] === TILE_WALL || currentLevel().tile[ci] === TILE_CRYSTAL || doorBlock(ci))
      return [px, pz];
    if (y <= 0.05) return [x, z];
    px = x;
    pz = z;
  }
  return [x, z];
}
/** 照準の線が地面に着く所（隕鉄の小杖の光の柱が降る所。castNow と、詠唱の道の見え方 drawCastFx が使う） */
export const starPoint = (): [number, number] => groundPoint(aimOrigin(), viewDir(), 22);
/** 跳ね返る向き：少し先が床か天井なら上下を、壁なら当たった向きを反す（角なら両方） */
export function reflectDir(x: number, y: number, z: number, d: readonly number[], face: V3 | null = null): V3 {
  if (face) {
    const twice = 2 * (face[0] * nth(d, 0) + face[1] * nth(d, 1) + face[2] * nth(d, 2));
    return [nth(d, 0) - twice * face[0], nth(d, 1) - twice * face[1], nth(d, 2) - twice * face[2]];
  }
  const s = 0.25,
    cx = Math.floor((x + nth(d, 0) * s) / CELL),
    cz = Math.floor((z + nth(d, 2) * s) / CELL),
    ox = Math.floor(x / CELL),
    oz = Math.floor(z / CELL);
  const solidAt = (a: number, b: number): boolean =>
    a < 0 ||
    b < 0 ||
    a >= MAP_WIDTH ||
    b >= MAP_HEIGHT ||
    currentLevel().tile[b * MAP_WIDTH + a] === TILE_WALL ||
    currentLevel().tile[b * MAP_WIDTH + a] === TILE_CRYSTAL;
  let r: V3 = [nth(d, 0), nth(d, 1), nth(d, 2)];
  const ci = Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL);
  if (y + nth(d, 1) * s < 0.02 || y + nth(d, 1) * s > (currentLevel().ceil[ci] ?? NaN)) {
    r[1] = -nth(r, 1);
    return r;
  }
  const bx = solidAt(cx, oz),
    bz = solidAt(ox, cz);
  if (bx) r[0] = -nth(r, 0);
  if (bz) r[2] = -nth(r, 2);
  if (!bx && !bz) {
    r[0] = -nth(r, 0);
    r[2] = -nth(r, 2);
  }
  return r;
}
/**
 * 照準の先の生き物：見えている敵のうち、目から 28 以内で、照準からの角度が体の大きさの分の内にあり、見通せる物（角度と距離で一番近い物）。
 * 0.1 秒ごとに探し直し、間は前の答えを返す（ui.targetCheckedAtSeconds・ui.crossMon）
 */
export function aimTarget(): Mob | null {
  if (clock.gameTimeSeconds - ui.targetCheckedAtSeconds < 0.1) {
    const m = ui.crossMon;
    if (!m) return null;
    const eye = aimOrigin();
    if (aimable(m) && losClear(...eye, m.x, sightHeight(m, eye, viewDir()), m.z)) return m;
    ui.crossMon = null;
    return null;
  }
  ui.targetCheckedAtSeconds = clock.gameTimeSeconds;
  ui.crossMon = null;
  const eye = aimOrigin(),
    dir = viewDir(),
    [ox, oy, oz] = eye,
    [vx, vy, vz] = dir;
  let ba = 1e9;
  for (const m of currentLocation.monsters) {
    if (!aimable(m)) continue;
    const cy = sightHeight(m, eye, dir),
      ax = m.x - ox,
      ay = cy - oy,
      az = m.z - oz,
      d = Math.hypot(ax, ay, az);
    if (d > 28) continue;
    const ang = Math.acos(clamp((ax * vx + ay * vy + az * vz) / Math.max(d, 1e-3), -1, 1)),
      // パッドは細かく合わせにくいので、狙いの手助けがあれば、少し広く取る
      tol = (ui.pad && padVal('assist') ? 0.13 : 0.08) + Math.atan2(0.6 * m.ty.scale, Math.max(d, 0.5));
    if (ang > tol) continue;
    const score = ang / tol + d * 0.01;
    if (score < ba && losClear(ox, oy, oz, m.x, cy, m.z)) {
      ba = score;
      ui.crossMon = m;
    }
  }
  return ui.crossMon;
}
/** 狙いを助ける点：撃つ物が bolt か beam で、照準の先に生き物がいれば、その体（bolt は、動いている向きに飛ぶ時間の分だけ先）。ほかは null */
export function assistPoint(o: readonly number[], kind: string | undefined): V3 | null {
  if (kind !== 'bolt' && kind !== 'beam') return null;
  const m = aimTarget();
  if (!m || m.dead) return null;
  const c: V3 = [m.x, sightHeight(m, aimOrigin(), viewDir()), m.z];
  if (kind === 'beam') return c;
  const t = Math.hypot(c[0] - nth(o, 0), c[1] - nth(o, 1), c[2] - nth(o, 2)) / 20;
  return [c[0] + (m.vlx || 0) * t, c[1], c[2] + (m.vlz || 0) * t];
}
/**
 * 手元の武器を目に向かって縮める倍率（0.3 から 1）。目の前 0.62 までに壁・閉じた扉があれば、その手前に収まるように縮める
 * （手元の武器を描く drawViewWeapons と、手元の武器の中の点 heldPoint が使う）
 */
export function vmScale(): number {
  const level = currentLocation.level;
  if (!level) return 1;
  const [f, r] = handUp(),
    [ex, ey, ez] = aimOrigin();
  let dw = 0.62;
  for (const side of [-0.3, 0, 0.3])
    for (let st = 0.05; st <= 0.62; st += 0.04) {
      const x = ex + nth(f, 0) * st + nth(r, 0) * side,
        z = ez + nth(f, 2) * st + nth(r, 2) * side,
        ci = Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL);
      if (
        ci < 0 ||
        ci >= CELL_COUNT ||
        level.tile[ci] === TILE_WALL ||
        level.tile[ci] === TILE_CRYSTAL ||
        pillarFace(ci, x, ey, z, x, ey, z) ||
        doorBlock(ci)
      ) {
        dw = Math.min(dw, st - 0.07);
        break;
      }
    }
  return clamp(dw / 0.62, 0.3, 1);
}
/** 手元の武器の形の中の点 p（目から見た 右・上・前）の、世界の中の点（描いた武器と同じく、壁が近いと目に向かって縮み、mirror なら左右を入れ替える）。
 *  歩く時の揺れ（bob・sway。0.01 より小さい）は足さないので、歩いている間は、描いた武器と少しずれる */
function heldPoint(p: readonly number[], mirror: boolean): V3 {
  const [ex, ey, ez] = aimOrigin(),
    [f, r, u] = handUp(),
    q = vmScale(),
    // 手元の武器と同じく、横に狭い画面では横を縮める
    x = nth(p, 0) * Math.min(1, (graphics.camera.aspect || 1.78) / (16 / 9)) * (mirror ? -1 : 1),
    y = nth(p, 1),
    z = nth(p, 2);
  return [
    ex + (nth(f, 0) * z + nth(r, 0) * x + nth(u, 0) * y) * q,
    ey + (nth(f, 1) * z + nth(u, 1) * y) * q,
    ez + (nth(f, 2) * z + nth(r, 2) * x + nth(u, 2) * y) * q,
  ];
}
/** 弓を引ききった時の矢じりのワールド座標。 */
export function bowShotPoint(weapon: string | undefined): V3 | null {
  const M = weapon ? VM_MODELS[weapon] : undefined;
  return M && M.kind === 'bow' ? heldPoint(M.shot, false) : null;
}
/** 小杖（手 h の、手元の形が wand の武器 weapon）を溜まり具合 k まで掲げた時の、先の玉の世界の中の点（玉はここから飛ぶ）。小杖でなければ null。
 *  描く姿と同じく、放った後（castNow が入れる weaponKickTime から、振り下ろして戻るまで）は、振っている姿の玉
 *  （放ったその時は、溜めて放ったなら掲げた所、溜めずに撃ったなら少しだけ上げた所） */
export function wandPoint(h: string, weapon: string | undefined, k: number): V3 | null {
  const M = weapon ? VM_MODELS[weapon] : undefined;
  if (!M || M.kind !== 'wand') return null;
  // 両手の杖（満ち月の長杖）は、右手の側に1本だけ描くので、左手で撃つ時も右手の姿の月から。左手で溜める間は少しだけ掲げる（M.lowL）
  const s: 'L' | 'R' = h === 'L' && !M.two ? 'L' : 'R',
    kk = M.lowL && h === 'L' ? k * M.lowL : k;
  return heldPoint(vmWandAt(M, vmWandPose(M, kk, clock.gameTimeSeconds - (weaponKickTime[s] || -9), bowReleaseDraw[s]), M.orb), s === 'L');
}
/** 連弩（手 h の、手元の形が xbow の武器 weapon）を溜まり具合 k まで向けた時の、台座に乗せた矢じり（at が 'shot'。矢はここから飛ぶ）か
 *  箱の上（'box'。詠唱の円はここのまわり）の、世界の中の点。連弩でなければ null。
 *  描く姿と同じく、続けて n 本撃つ間（castNow が入れる weaponKickTime から）は、跳ねる弩の点 */
export function xbowPoint(h: string, weapon: string | undefined, k: number, at: 'shot' | 'box', n = 3): V3 | null {
  const M = weapon ? VM_MODELS[weapon] : undefined;
  if (!M || M.kind !== 'xbow') return null;
  const s: 'L' | 'R' = h === 'L' ? 'L' : 'R';
  return heldPoint(
    vmWandAt(M, vmXbowPose(M, k, clock.gameTimeSeconds - (weaponKickTime[s] || -9), bowReleaseDraw[s], n), M[at]),
    s === 'L',
  );
}
/** 籠手（手 h の、手元の形が gaunt の武器 weapon）を溜まり具合 k まで上げた時の、手のひら（光線が出る所）か甲の水晶 at の、世界の中の点。籠手でなければ null。
 *  手 h が光線を撃っている間（fight.beamRun。発動で撃つ物は除く）は、撃っている姿（開いた手。撃ち始めの押し返しと震えも、描く姿と同じ）。
 *  小杖・弓と同じく、描いた武器に合わせる点なので、壁の近さ（vmScale）と画面の横の比で動く（光線の出る所と向きも、それにつれて少し変わる） */
export function gauntPoint(h: string, weapon: string | undefined, k: number, at: 'palm' | 'gem' = 'palm'): V3 | null {
  const M = weapon ? VM_MODELS[weapon] : undefined;
  if (!M || M.kind !== 'gaunt') return null;
  const br = fight.beamRun,
    firing = !!br && !br.auto && br.h === h;
  return heldPoint(vmWandAt(M, vmGauntPose(M, firing ? 1 : k, firing && br ? clock.gameTimeSeconds - br.at : -1), M[at]), h === 'L');
}
/**
 * 撃つ所 o と向き d（長さ1）：弓（weapon）は構えた矢じりから、小杖は先の玉（wandPoint。詠唱した時は掲げた所）から、連弩は溜めきった姿の台座の矢じり（xbowPoint。続けて撃つ本数 n）から、
 * ほかは、詠唱した時は詠唱の円の少し下から、詠唱しない時は手の前から。
 * 狙いを助ける点か照準の先の点へ向ける（近すぎる時は見ている向き）
 */
export function shotFrame(h: string, chanted: boolean, kind: string | undefined, weapon?: string, n?: number): { o: V3; d: V3 } {
  const start: V3 =
      bowShotPoint(weapon) ??
      wandPoint(h, weapon, chanted ? 1 : 0) ??
      xbowPoint(h, weapon, 1, 'shot', n) ??
      (chanted
        ? (() => {
            const c = castPoint(h, 1),
              u = handUp()[2];
            return [c[0] - u[0] * 0.14, c[1] - u[1] * 0.14, c[2] - u[2] * 0.14];
          })()
        : handPoint(h)),
    o = clearOrigin(start),
    a = assistPoint(o, kind) || aimPoint(),
    dx = a[0] - o[0],
    dy = a[1] - o[1],
    dz = a[2] - o[2],
    l = Math.hypot(dx, dy, dz);
  return { o, d: l > 1 ? [dx / l, dy / l, dz / l] : viewDir() };
}
/** 光線を撃つ所 o と向き d（狙いを助ける点か照準の先の点へ）。籠手（手 h の武器 weapon）は、手 h が撃ち続けている間と、溜まり具合 k（詠唱の道の見え方が渡す。
 *  描いた姿に合わせる）まで上げた間は手のひらから、発動で撃つ時（手は握ったまま）は甲の水晶から。ほかは手の前から */
export function beamFrame(h: string, weapon?: string, k = 0): { o: V3; d: V3 } {
  const br = fight.beamRun,
    own = !!br && !br.auto && br.h === h,
    o = clearOrigin(gauntPoint(h, weapon, k, own || k > 0 ? 'palm' : 'gem') ?? handPoint(h)),
    a = assistPoint(o, 'beam') || aimPoint(),
    dx = a[0] - o[0],
    dy = a[1] - o[1],
    dz = a[2] - o[2],
    l = Math.hypot(dx, dy, dz);
  return { o, d: l > 1 ? [dx / l, dy / l, dz / l] : viewDir() };
}

/** 詠唱の道と発射後の光線を同じ刻みでたどる。予告の点線は見分けられる相手まで。
 * 発射後は折れ目だけを残し、本当に壁を打った時だけ、反射の前にそのマスへ属性を置く。 */
export function traceBeam(
  sp: Spec,
  origin: V3,
  dir: V3,
  wall: 'preview' | ((x: number, y: number, z: number, cell: number) => void),
): { pts: V3[]; end: V3; hitM: Mob | null } {
  const preview = wall === 'preview',
    pts: V3[] = preview ? [] : [origin];
  let [x, y, z] = origin,
    d = dir,
    bounces = sp.aff.bounce || 0;
  for (let left = 12 * (traitValue(sp, 'length') ?? 1); left > 0; left -= 0.25) {
    const nx = x + d[0] * 0.25,
      ny = y + d[1] * 0.25,
      nz = z + d[2] * 0.25,
      ci = Math.floor(nz / CELL) * MAP_WIDTH + Math.floor(nx / CELL),
      column = pillarFace(ci, x, y, z, nx, ny, nz);
    if (!column) {
      for (const m of currentLocation.monsters) {
        if (preview ? !aimable(m) : !hittable(m) || !surfaced(m)) continue;
        if (Math.hypot(m.x - nx, shotHeight(m, ny) - ny, m.z - nz) < 0.57 + 0.35 * m.ty.scale) {
          const end: V3 = [nx, ny, nz];
          if (!preview) pts.push(end);
          return { pts, end, hitM: m };
        }
      }
    }
    if (
      column ||
      nx < 0 ||
      nz < 0 ||
      nx >= MAP_WIDTH * CELL ||
      nz >= MAP_HEIGHT * CELL ||
      currentLevel().tile[ci] === TILE_WALL ||
      currentLevel().tile[ci] === TILE_CRYSTAL ||
      doorBlock(ci) ||
      ny < 0.02 ||
      ny > (currentLevel().ceil[ci] ?? NaN)
    ) {
      if (!preview) wall(x, y, z, doorBlock(ci) ? ci : Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL));
      if (bounces <= 0) break;
      bounces--;
      pts.push([x, y, z]);
      d = reflectDir(x, y, z, d, column);
      continue;
    }
    x = nx;
    y = ny;
    z = nz;
    if (preview) pts.push([x, y, z]);
  }
  const end: V3 = [x, y, z];
  if (!preview) pts.push(end);
  return { pts, end, hitM: null };
}
