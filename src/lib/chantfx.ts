import { lookup, must, nth } from './array.ts';
import { doorBlock, pillarFace } from './occlusion.ts';
import {
  traceBeam,
  aimable,
  shotHeight,
  aimOrigin,
  aimTarget,
  beamFrame,
  castPoint,
  handUp,
  reflectDir,
  shotFrame,
  starPoint,
} from './aim.ts';
import { flashK } from './calm.ts';
import { cssOf } from './color.ts';
import { canIdentify } from './cover.ts';
import { type Spec, heldWeapon, specOf } from './gear.ts';
import { glyphIndex } from './glyphs.ts';
import { addDynamicGlyph, spawn } from './particles.ts';
import { pickVisual, visualRandom } from './random.ts';
import { RUNE_DEF, elementColor, traitValue, traitLevel } from './runes.ts';
import { currentLevel, type Mob, adventure, clock, gear, graphics, currentLocation, player, ui, vfx, wandPose } from './state.ts';
import { isPaused } from './status.ts';
import { CELL, MAP_WIDTH, CELL_COUNT, TILE_CHASM, TILE_WALL, TILE_CRYSTAL } from './world.ts';

type V3 = [number, number, number];
/** 両手 */
const hands = () => must(gear.hands, '両手 gear.hands');
/** 後処理（画面の明るさなどの uniform） */
const finalPass = () => must(graphics.finalPass, '後処理');

/** 術が飛ぶ道：通る点 pts（玉は弧の3歩ごと、光線は0.25ごと、ほかは0.3ごと）、行き着く所 end、道の先の生き物 hitM、玉か orb */
export interface CastPath {
  pts: V3[];
  end: V3;
  hitM: Mob | null;
  orb?: boolean;
  pierces?: boolean;
}

// where the spell will go: straight (arrows, beams) or an arc (orbs), with bounces; the first creature in the way
/** 術が飛ぶ道を、放つ前に先に辿る（玉は重さのある弧、ほかはまっすぐ。壁・床・天井で跳ね返りの数だけ跳ね返る。見えている敵に当たると止まる） */
export function simPath(sp: Spec): CastPath {
  // 光線は、描いた籠手の手のひらから（溜めが切れて戻る途中に溜め直した時も、描いた姿の溜まり具合 wandPose に合わせる。見え方だけなので、描く処理の状態を読んでよい）
  const ck = gear.castSt && gear.castSt.h === sp.h ? Math.min(1, gear.castSt.t / Math.max(0.01, gear.castSt.need)) : 0,
    fr =
      sp.atk === 'beam'
        ? beamFrame(sp.h, heldWeapon(sp.h), Math.max(ck, sp.h === 'L' ? wandPose.L.k : wandPose.R.k))
        : shotFrame(sp.h, true, sp.atk, heldWeapon(sp.h)),
    [ox, oy, oz] = fr.o,
    d0 = fr.d,
    pts: V3[] = [];
  if (sp.atk === 'beam') return traceBeam(sp, fr.o, fr.d, 'preview');
  let hitM: Mob | null = null;
  if (sp.atk === 'orb') {
    let x = ox,
      y = oy,
      z = oz,
      vx = d0[0] * 12,
      vy = d0[1] * 12 + 2.6,
      vz = d0[2] * 12,
      b = sp.aff.bounce || 0;
    for (let s = 0; s < 160; s++) {
      const dt = 0.025;
      vy -= 9.8 * dt;
      const nx = x + vx * dt,
        ny = y + vy * dt,
        nz = z + vz * dt,
        ci = Math.floor(nz / CELL) * MAP_WIDTH + Math.floor(nx / CELL);
      if (ci < 0 || ci >= CELL_COUNT) break;
      if (s % 3 === 0) pts.push([x, y, z]);
      const column = pillarFace(ci, x, y, z, nx, ny, nz);
      if (!column)
        for (const m of currentLocation.monsters) {
          if (!aimable(m)) continue;
          if (Math.hypot(m.x - nx, shotHeight(m, ny) - ny, m.z - nz) < 0.42 + 0.35 * m.ty.scale) {
            hitM = m;
            break;
          }
        }
      if (hitM) {
        x = nx;
        y = ny;
        z = nz;
        break;
      }
      const wall = !!column || doorBlock(ci) || currentLevel().tile[ci] === TILE_WALL || currentLevel().tile[ci] === TILE_CRYSTAL,
        fl = ny < 0.03 && currentLevel().tile[ci] !== TILE_CHASM,
        ce = ny > (currentLevel().ceil[ci] ?? NaN);
      if (wall || fl || ce) {
        if (b > 0) {
          b--;
          const v = Math.hypot(vx, vy, vz) || 1,
            r = reflectDir(x, y, z, [vx / v, vy / v, vz / v], column);
          vx = r[0] * v;
          vy = r[1] * v * 0.7;
          vz = r[2] * v;
          if (fl) vy = Math.abs(vy) + 1;
          continue;
        }
        break;
      }
      x = nx;
      y = ny;
      z = nz;
    }
    return { pts, end: [x, Math.max(0.05, y), z], hitM, orb: true };
  }
  let x = ox,
    y = oy,
    z = oz,
    d: number[] = d0.slice(),
    b = sp.aff.bounce || 0,
    left = 26;
  while (left > 0) {
    const nx = x + nth(d, 0) * 0.3,
      ny = y + nth(d, 1) * 0.3,
      nz = z + nth(d, 2) * 0.3,
      ci = Math.floor(nz / CELL) * MAP_WIDTH + Math.floor(nx / CELL);
    left -= 0.3;
    if (ci < 0 || ci >= CELL_COUNT) break;
    const column = pillarFace(ci, x, y, z, nx, ny, nz);
    if (!column)
      for (const m of currentLocation.monsters) {
        if (!aimable(m)) continue;
        if (
          Math.hypot(m.x - nx, shotHeight(m, ny) - ny, m.z - nz) <
          0.42 + 0.35 * m.ty.scale + (sp.atk === 'bolt' || sp.atk === 'bpower' ? 0.14 : 0)
        ) {
          hitM = m;
          break;
        }
      }
    if (hitM) {
      x = nx;
      y = ny;
      z = nz;
      break;
    }
    const wall =
      !!column ||
      doorBlock(ci) ||
      currentLevel().tile[ci] === TILE_WALL ||
      currentLevel().tile[ci] === TILE_CRYSTAL ||
      ny < 0.02 ||
      ny > (currentLevel().ceil[ci] ?? NaN);
    if (wall) {
      // 奥の敵は見せず、最初の面に貫通の印を出す。
      if ((sp.atk === 'bolt' || sp.atk === 'bpower') && traitLevel(sp, 'pierce') >= 5 && ny >= 0.03 && ny <= (currentLevel().ceil[ci] ?? 0))
        return { pts, end: [x, y, z], hitM: null, pierces: true };
      if (b > 0) {
        b--;
        d = reflectDir(x, y, z, d, column);
        pts.push([x, y, z]);
        continue;
      }
      break;
    }
    x = nx;
    y = ny;
    z = nz;
    pts.push([x, y, z]);
  }
  return { pts, end: [x, y, z], hitM };
}

/** 詠唱の見た目（毎フレーム）：手の前の円・手へ集まる光と、玉・光線・矢なら、飛ぶ道・落ちる所の輪・行き着く所の印・道の先の生き物を挟む括弧（隕鉄の小杖は、柱が降る所の輪と印だけ） */
export function drawCastFx(t: number): void {
  if (!gear.hands) return;
  if (!gear.castSt) {
    if (ui.crossMon && ui.crossMon.dead) ui.crossMon = null;
    return;
  }
  const sp = specOf(gear.castSt.h),
    c = must(elementColor(sp.elem), '性質の色'),
    k = Math.min(1, gear.castSt.t / Math.max(0.01, gear.castSt.need)),
    full = gear.castSt.full;
  // 杖先の一周を詠唱の長さにする。満ちた瞬間に角度が飛ばず、壁に寄っても輪が視界を覆わない。
  const P = castPoint(gear.castSt.h, k, heldWeapon(gear.castSt.h)),
    [, r, u] = handUp(),
    H = gear.hands[gear.castSt.h],
    rs = [H.elem].filter(Boolean).map((ru) => must(lookup(RUNE_DEF, must(ru, '手の性質のルーン').type).ch, 'ルーンの文字')),
    n = 12,
    [aox, aoy, aoz] = aimOrigin(),
    scale = Math.min(1, Math.hypot(P[0] - aox, P[1] - aoy, P[2] - aoz) / 0.72),
    rr = (0.063 + 0.027 * k) * scale,
    motion = flashK(),
    spin = Math.PI * 0.5 - (1 - k) * motion;
  for (let j = 0; j < n; j++) {
    const a = spin - (j / n) * Math.PI * 2,
      filled = full || j < k * n,
      ch = j % 3 === 0 && filled ? (rs[0] ?? (full ? '+' : 'o')) : '.',
      lit =
        j % 3 === 0 &&
        gear.castSt.sylT !== undefined &&
        clock.gameTimeSeconds - gear.castSt.sylT < 0.16 &&
        ((j / 3) | 0) === (gear.castSt.syl ?? NaN) % 4,
      br = (filled ? (full ? 1.52 : 1.24) : 0.38) * (lit ? 1 + motion * 0.28 : 1);
    addDynamicGlyph(
      P[0] + (r[0] * Math.cos(a) + u[0] * Math.sin(a)) * rr,
      P[1] + u[1] * Math.sin(a) * rr,
      P[2] + (r[2] * Math.cos(a) + u[2] * Math.sin(a)) * rr,
      glyphIndex(ch),
      (ch === '.' ? 0.02 : 0.027 + 0.008 * k) * scale,
      nth(c, 0) * br,
      nth(c, 1) * br,
      nth(c, 2) * br,
    );
  }
  // light gathers toward the hand
  if (visualRandom() < 0.5 + 0.4 * k) {
    const a = visualRandom() * 6.28,
      e = (visualRandom() - 0.3) * 1.2,
      d = 1.4 + visualRandom() * 0.8,
      sx = player.x + Math.cos(a) * d,
      sz = player.z + Math.sin(a) * d,
      sy = P[1] + e;
    spawn(
      sx,
      sy,
      sz,
      (P[0] - sx) / 0.45,
      (P[1] - sy) / 0.45,
      (P[2] - sz) / 0.45,
      0.42,
      glyphIndex(pickVisual(['.', "'", '*'])),
      0.06,
      nth(c, 0) * 2,
      nth(c, 1) * 2,
      nth(c, 2) * 2,
      0,
    );
  }
  // the path, the landing, the target
  if (sp.atk === 'blade' || sp.atk === 'bare') return;
  const dim = 0.35 + 0.65 * k;
  if (sp.atk === 'star') {
    // 隕鉄の小杖は、道を描かず、柱が降る所（照準の線が地面に着く所 starPoint）に、柱の大きさの輪と真ん中の印
    const [gx, gz] = starPoint(),
      R = traitValue(sp, 'size') ?? 1;
    for (let j = 0; j < 18; j++) {
      const a = (j / 18) * Math.PI * 2 - t * 0.6;
      addDynamicGlyph(
        gx + Math.cos(a) * R,
        0.12,
        gz + Math.sin(a) * R,
        glyphIndex(j % 3 ? '.' : '*'),
        0.24,
        nth(c, 0) * 2.6 * dim,
        nth(c, 1) * 2.6 * dim,
        nth(c, 2) * 2.6 * dim,
      );
    }
    addDynamicGlyph(gx, 0.12, gz, glyphIndex('x'), 0.26, nth(c, 0) * 3 * dim, nth(c, 1) * 3 * dim, nth(c, 2) * 3 * dim);
    return;
  }
  const path = simPath(sp);
  path.pts.forEach((p, j) => {
    if (j % 2 || Math.hypot(p[0] - aox, p[1] - aoy, p[2] - aoz) < 1.6) return;
    const fade = dim * (1 - (j / Math.max(1, path.pts.length)) * 0.5) * (j % 6 === 0 ? 0.94 : 0.65);
    addDynamicGlyph(
      p[0],
      p[1],
      p[2],
      glyphIndex(path.orb ? 'o' : '-'),
      path.orb ? 0.11 : 0.12,
      nth(c, 0) * 2.4 * fade,
      nth(c, 1) * 2.4 * fade,
      nth(c, 2) * 2.4 * fade,
    );
  });
  const e = path.end;
  if (path.orb) {
    const R = 1.7 * (1 + (sp.aff.area || 0) / 100);
    for (let j = 0; j < 18; j++) {
      const a = (j / 18) * Math.PI * 2 + t * 0.6;
      addDynamicGlyph(
        e[0] + Math.cos(a) * R,
        0.12,
        e[2] + Math.sin(a) * R,
        glyphIndex(j % 3 ? '.' : '+'),
        0.24,
        nth(c, 0) * 2.6 * dim,
        nth(c, 1) * 2.6 * dim,
        nth(c, 2) * 2.6 * dim,
      );
    }
  }
  const m = path.hitM;
  // 命中する相手の顔に着弾の印を重ねない。相手がいる時は両脇の括弧が着弾を示す。
  if (!m) {
    const size = Math.min(0.26, 0.065 * Math.hypot(e[0] - aox, e[1] - aoy, e[2] - aoz));
    addDynamicGlyph(
      e[0],
      e[1],
      e[2],
      glyphIndex(path.pierces ? '>' : 'x'),
      size,
      nth(c, 0) * 2 * dim,
      nth(c, 1) * 2 * dim,
      nth(c, 2) * 2 * dim,
    );
  }
  if (m) {
    const cy = shotHeight(m, e[1]),
      size = Math.min(0.42 * Math.max(0.8, m.ty.scale), 0.098 * Math.hypot(m.x - aox, m.z - aoz)),
      w = 0.35 * m.ty.scale + 0.25;
    addDynamicGlyph(m.x - r[0] * w, cy, m.z - r[2] * w, glyphIndex('['), size, nth(c, 0) * 1.95, nth(c, 1) * 1.95, nth(c, 2) * 1.95);
    addDynamicGlyph(m.x + r[0] * w, cy, m.z + r[2] * w, glyphIndex(']'), size, nth(c, 0) * 1.95, nth(c, 1) * 1.95, nth(c, 2) * 1.95);
  }
}

/**
 * 照準の文字（#cross。毎フレーム。中身が変わった時だけ書く）：ふだんは小さな点、生き物を捉えると ‹·›、溜めている間は性質のルーンが点を挟み、溜まるほど寄る。
 * 詠唱している間に画面をゆっくりにする見た目 uSlow と、画面の色 uTint（性質の色）も合わせる。dt は実時間の秒
 */
export function updateCross(dt: number): void {
  const el = ui.crossEl;
  if (!el) return;
  vfx.slowFx += ((gear.castSt ? 1 : 0) - vfx.slowFx) * Math.min(1, (dt || 0.016) * 8);
  must(finalPass().uniforms['uSlow']).value = vfx.slowFx;
  if (gear.castSt) {
    const c = must(
      elementColor(hands()[gear.castSt.h].elem ? must(hands()[gear.castSt.h].elem, '手の性質のルーン').type : null),
      '性質の色',
    );
    must(finalPass().uniforms['uTint']).value.set(nth(c, 0), nth(c, 1), nth(c, 2));
  }
  const tg = ui.started && !adventure.dead && !isPaused() ? aimTarget() : null;
  // the sight: a small dot; it is flanked when it holds a creature; while chanting, the runes of that hand close in on it and, when the chant is full, rest beside it and pulse
  let txt = '·',
    col = 'rgba(225,215,255,.55)',
    cls = '';
  if (gear.castSt) {
    const H = hands()[gear.castSt.h],
      k = Math.min(1, gear.castSt.t / Math.max(0.01, gear.castSt.need)),
      c0 = must(elementColor(H.elem ? H.elem.type : null), '性質の色'),
      c = c0.map((v) => v * 0.72 + 0.25),
      gap = gear.castSt.full ? 0 : Math.max(0, 3 - Math.round(k * 3));
    const E = H.elem ? must(lookup(RUNE_DEF, H.elem.type).ch, 'ルーンの文字') : '·';
    txt = `${E}${' '.repeat(gap + 1)}·${' '.repeat(gap + 1)}${E}`;
    col = cssOf(c);
    cls = gear.castSt.full ? 'full' : 'chant';
  } else if (tg && canIdentify(tg)) {
    txt = '‹·›';
    col = 'rgba(255,190,140,.85)';
  }
  const key = txt + col + cls;
  if (key === ui.crossKey) return;
  ui.crossKey = key;
  el.textContent = txt;
  el.style.color = col;
  el.className = cls;
}
