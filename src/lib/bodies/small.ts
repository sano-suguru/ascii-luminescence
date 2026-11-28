// 小さな生き物の形と、古い形（古いトロルも）。
import { nth } from '../array.ts';
import type { Color } from '../color.ts';
import { mpick, mr } from '../random.ts';
import { clamp } from '../rng.ts';
import { type Body, type BodyType, type Ramp, type Vec3, adder, cpt, q2, q3 } from './kit.ts';

// ピンクゼリー：裾の広がった、しずく形のぶよぶよした体。表面は暗めにして、中に飲み込んだ物（骨・泡・核）が透けて見えるようにする。
// 輪の高さは、行の数 ROWS を決めて等しく割る（てっぺんまで届くように）。
export function jellyForm(ty: BodyType): Body {
  const { S, pts, lit } = q2(ty),
    C = ty.col,
    DEEP: Color = [C[0] * 0.75, C[1] * 0.45, C[2] * 0.7],
    GEL: Ramp = ['.', '.', ':', 'o', 'o'],
    H = 0.78,
    R = 0.52,
    ROWS = 8,
    // 高さ y の輪の半径（下ほど裾が広がり、上はすぼまって先が少し後ろへ垂れる）
    rad = (y: number): number => {
      const t = y / H;
      return R * Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.4))) * (1 + 0.22 * Math.pow(1 - t, 5));
    },
    lean = (y: number): number => -0.07 * Math.pow(y / H, 3),
    // 角度 a・高さ y の表面の位置（横 x と奥行き z）。輪をゆるく波打たせて、こぶのある柔らかい輪郭にする。表面に置く飾りも、この式から出す
    surf = (a: number, y: number, out = 1): [number, number] => {
      const r = rad(y) * (1 + 0.07 * Math.sin(a * 3 + y * 5)) * out;
      return [Math.cos(a) * r, Math.sin(a) * r * 1.08 + lean(y)];
    };
  // 表面の点：面の向きで文字と明るさを決めるが、明るさは控えめにする（明るいと中の物が透けない）
  const LD = [0.42, 0.72, 0.55] as const,
    skin = (x: number, y: number, z: number, nx: number, ny: number, nz: number, col: Color): void => {
      const l = Math.hypot(nx, ny, nz) || 1,
        i = clamp(0.2 + 0.8 * Math.max(0, (nx * LD[0] + ny * LD[1] + nz * LD[2]) / l), 0, 1);
      lit(x, y, z, nth(GEL, Math.min(GEL.length - 1, Math.floor(i * GEL.length))), 1, 0.45 + 0.8 * i, col, 'jel');
    };
  for (let i = 0; i < ROWS; i++) {
    const y = 0.03 + ((H - 0.06) * i) / (ROWS - 1),
      r = rad(y),
      dr = (rad(y + 0.01) - rad(y - 0.01)) / 0.02,
      n = Math.max(3, Math.round((2 * Math.PI * r) / (S * 1.25)));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + i * 2.4,
        [x, z] = surf(a, y);
      skin(x, y, z, Math.cos(a), -dr, Math.sin(a) / 1.08, y < 0.2 ? DEEP : C);
    }
  }
  // てっぺん
  lit(0, H, lean(H), 'o', 1, 1.0, C, 'jel');
  // つや：上の前の右（光の来る向き）の表面に、明るい点を小さく固める
  for (const [a, v, ch, b, sz] of [
    [0.85, 0.6, '*', 1.25, 0.8],
    [0.62, 0.7, '*', 1.1, 0.55],
    [1.05, 0.5, 'o', 1.05, 0.5],
  ] as const) {
    const y = H * v,
      [x, z] = surf(a, y, 1.03);
    lit(x, y, z, ch, sz, b, [1, 0.88, 0.94], 'jel');
  }
  // 裾：床ににじむ薄い輪（体の一番下の輪のすぐ外。広げすぎると、壁ぎわで壁に沈む）
  const RB = rad(0.01) * 1.08,
    nb = Math.round((2 * Math.PI * RB) / (S * 1.25));
  for (let k = 0; k < nb; k++) {
    const a = (k / nb) * Math.PI * 2;
    lit(Math.cos(a) * RB, 0.01, Math.sin(a) * RB * 1.08, mpick(['~', '-', '~', '.']), 0.85, 0.75, DEEP, 'jel');
  }
  // 中の物（体の内側。表面の暗い文字の間から透ける）
  // 核：濃い色の塊
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    lit(Math.cos(a) * 0.07, 0.3 + Math.sin(a) * 0.06, Math.sin(a) * 0.05 - 0.02, k % 2 ? '@' : '%', 1, 1.25, [1, 0.3, 0.55], 'jel');
  }
  // 飲み込んだ骨（斜めの棒と、丸い骨の塊）
  const BONE_C: Color = [0.9, 0.86, 0.74];
  for (let k = 0; k < 4; k++) lit(-0.2 + k * 0.07, 0.14 + k * 0.05, 0.12, '/', 1, 1.15, BONE_C, 'jel');
  lit(0.16, 0.2, -0.12, '@', 1.1, 1.1, BONE_C, 'jel');
  // 泡：明るい小さな粒
  for (let k = 0; k < 7; k++) {
    const y = 0.12 + mr() * 0.45,
      rr = rad(y) * (0.25 + mr() * 0.45),
      a = mr() * Math.PI * 2;
    lit(Math.cos(a) * rr, y, Math.sin(a) * rr, mpick(['o', '.', 'o']), 0.6, 1.3, [1, 0.8, 0.9], 'jel');
  }
  return pts;
}

export function bloatForm(ty: BodyType): Body {
  const pts: Body = [],
    S = 0.22,
    C = ty.col;
  for (let i = 0; i < 38; i++) {
    const y = 1 - (2 * (i + 0.5)) / 38,
      rr = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    cpt(
      pts,
      Math.cos(a) * rr * 0.42,
      y * 0.4,
      Math.sin(a) * rr * 0.42,
      y > 0.3 ? 'o' : mpick(['O', '%', 'o']),
      S,
      0.9 + 0.5 * Math.max(0, y),
      C,
      'bloat',
    );
  }
  for (let m2 = 0; m2 < 4; m2++) {
    const a = (m2 / 4) * Math.PI * 2;
    for (let k = 0; k < 6; k++) {
      const v = -0.7 + k * 0.28;
      cpt(
        pts,
        Math.cos(a) * Math.cos(v) * 0.43,
        Math.sin(v) * 0.41,
        Math.sin(a) * Math.cos(v) * 0.43,
        '|',
        S * 0.8,
        1.5,
        [0.75, 0.72, 0.5],
        'bloat',
      );
    }
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    cpt(pts, Math.cos(a) * 0.09, -0.4, Math.sin(a) * 0.09, k % 2 ? '(' : ')', S * 0.8, 1.2, [0.55, 0.4, 0.3], 'bloat');
  }
  return pts;
}

export function wispForm(ty: BodyType): Body {
  const pts: Body = [],
    S = 0.22,
    C = ty.col;
  cpt(pts, 0, 0, 0, '*', S * 1.5, 4.0, [1.0, 1.0, 0.9], 'wisp');
  for (let k = 0; k < 5; k++)
    cpt(pts, (mr() - 0.5) * 0.06, 0.04 + k * 0.05, (mr() - 0.5) * 0.06, '^', S * (1 - k * 0.12), 3.2 - k * 0.3, C, 'wisp');
  for (let i = 0; i < 22; i++) {
    const y = 1 - (2 * (i + 0.5)) / 22,
      rr = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    cpt(pts, Math.cos(a) * rr * 0.32, y * 0.34, Math.sin(a) * rr * 0.32, mpick(['.', "'", ',']), S * 0.85, 0.9, C, 'wisp');
  }
  return pts;
}

export function eelForm(ty: BodyType): Body {
  const pts: Body = [],
    S = 0.2,
    C = ty.col;
  for (let k = 0; k <= 16; k++) {
    const z = 0.8 - k * 0.1,
      w = 0.07 * (1 - k / 20);
    for (const sd of [-1, 1]) cpt(pts, sd * w, 0.04, z, sd < 0 ? '(' : ')', S, 1.1, C, 'eelw');
    if (k % 2 === 0 && k > 2) cpt(pts, 0, 0.12, z, '^', S * 0.85, 1.3, C, 'eelw');
  }
  cpt(pts, 0.05, 0.08, 0.82, '.', S * 0.9, 3.0, [0.9, 1.0, 0.8], 'eelw');
  cpt(pts, -0.05, 0.08, 0.82, '.', S * 0.9, 3.0, [0.9, 1.0, 0.8], 'eelw');
  cpt(pts, 0, 0.04, 0.9, '>', S, 1.3, C, 'eelw');
  return pts;
}

const smooth = (a: number, b: number, t: number): number => {
  const u = clamp((t - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const SNAKE_EYE: Color = [1, 0.82, 0.25];
/**
 * ヘビの体の式（形を作る snakeForm と、目の位置を確かめるテストが使う）。
 * 胴：背骨 spine（t は尾の先 0 から首の付け根 1）と太さ rad。胴は地面に寝て S の字にうねり、首の前の方だけ持ち上がる。
 * 頭：首の付け根から前へ長さ len。h（後ろ 0 から鼻先 1）ごとの断面は、横の半径 w・縦の半径 hh・真ん中の高さ cy の楕円。
 * 後ろ（顎の付け根）で一番広く、鼻先へ細くなる三角
 */
export const SNAKE = {
  rad: (t: number): number => 0.014 + 0.084 * Math.pow(Math.min(1, t / 0.5), 0.8) - 0.045 * smooth(0.6, 1, t),
  spine: (t: number): Vec3 => [
    0.32 * Math.sin(Math.PI * 2.2 * t + 0.4) * (1 - smooth(0.6, 1, t)),
    SNAKE.rad(t) + 0.42 * smooth(0.66, 1, t),
    -1.0 + 1.36 * t,
  ],
  len: 0.3,
  w: (h: number): number => (h < 0.3 ? 0.065 + 0.05 * Math.sin((h / 0.3) * Math.PI * 0.5) : 0.115 - 0.075 * Math.pow((h - 0.3) / 0.7, 1.1)),
  hh: (h: number): number => Math.max(0.035, SNAKE.w(h) * 0.7),
  cy: (h: number): number => SNAKE.spine(1)[1] + 0.005 - 0.03 * h,
  z: (h: number): number => SNAKE.spine(1)[2] + h * SNAKE.len,
  eye: SNAKE_EYE,
};
// ヘビ：地面に S の字にうねる胴と、持ち上げた首の先の、首より幅の広い三角の頭。首には黄色い輪、背中には濃い菱の模様、腹は淡い。
// 胴の表面・模様・頭・目は、同じ式（SNAKE）から出す。点はどれも part が slither（描画が奥行きで左右にうねらせる。脚が無いので回す軸は要らない）。
export function snakeForm(ty: BodyType): Body {
  const pts: Body = [],
    S = 0.13,
    ST = S * 0.55,
    LD = [0.42, 0.72, 0.55] as const,
    C: Color = [ty.col[0] * 0.8, ty.col[1] * 0.85, ty.col[2] * 0.7],
    DARK: Color = [0.16, 0.28, 0.08],
    BELLY: Color = [0.85, 0.8, 0.52],
    COLLAR: Color = [1, 0.76, 0.22],
    BACK_R: Ramp = ['.', ':', '=', '%', '#'],
    BELLY_R: Ramp = ['.', '-', '=', '=', '='],
    { rad, spine } = SNAKE;
  // 面の向きで明るさと文字を決める点（bk 倍の明るさ）
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, ramp: Ramp, col: Color, bk = 1): void => {
    const l = Math.hypot(nx, ny, nz) || 1,
      d = (nx * LD[0] + ny * LD[1] + nz * LD[2]) / l,
      i = clamp(0.2 + 0.8 * Math.max(0, d), 0, 1);
    cpt(pts, x, y, z, nth(ramp, Math.min(ramp.length - 1, Math.floor(i * ramp.length))), S, (0.35 + 0.7 * i) * bk, col, 'slither');
  };
  // 背骨を長さで等しく割る（細かい表から、長さ ST ごとの t を拾う）
  const FINE = 400,
    len: number[] = [0];
  for (let i = 1; i <= FINE; i++) {
    const p0 = spine((i - 1) / FINE),
      p1 = spine(i / FINE);
    len.push(nth(len, i - 1) + Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]));
  }
  const total = nth(len, FINE),
    rings = Math.round(total / ST);
  for (let r = 0; r <= rings; r++) {
    const want = (r / rings) * total;
    let i = 1;
    while (i < FINE && nth(len, i) < want) i++;
    const t = (i - 1 + (want - nth(len, i - 1)) / (nth(len, i) - nth(len, i - 1) || 1)) / FINE,
      P = spine(t),
      Q = spine(Math.min(1, t + 0.002)),
      O = spine(Math.max(0, t - 0.002));
    // 進む向き T、横 X（水平）、上 U（T と X の外積）
    let tx = Q[0] - O[0],
      ty2 = Q[1] - O[1],
      tz = Q[2] - O[2];
    const tl = Math.hypot(tx, ty2, tz) || 1;
    tx /= tl;
    ty2 /= tl;
    tz /= tl;
    const xl = Math.hypot(tz, tx) || 1,
      Xx = tz / xl,
      Xz = -tx / xl,
      ux = ty2 * Xz,
      uy = tz * Xx - tx * Xz,
      uz = -ty2 * Xx;
    const rr = rad(t),
      fromHead = total - want,
      n = Math.max(4, Math.round((2 * Math.PI * rr) / ST)),
      onGround = t < 0.62;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r * 0.5,
        ca = Math.cos(a),
        sa = Math.sin(a);
      // 地面に着いている腹は描かない
      if (onGround && sa < -0.35) continue;
      const ox = ca * Xx + sa * ux,
        oy = sa * uy,
        oz = ca * Xz + sa * uz,
        x = P[0] + ox * rr,
        y = P[1] + oy * rr * 0.85,
        z = P[2] + oz * rr;
      // 背中の菱：頭からの長さで繰り返す三角の幅（真上からの角度 q）の中なら濃く
      const d = (fromHead / 0.17) % 1,
        tri = 1 - Math.abs(2 * d - 1),
        q = Math.abs(Math.atan2(ca, sa));
      // 首の黄色い輪（頭と胴の境）。どの向きからも見えるように明るさを決めて置く
      if (fromHead < 0.1) cpt(pts, x, y, z, k % 2 ? '#' : '%', S, 0.75, COLLAR, 'slither');
      else if (sa < -0.35) put(x, y, z, ox, oy, oz, BELLY_R, BELLY);
      else if (rr > 0.03 && q < 1.3 * tri) put(x, y, z, ox, oy, oz, BACK_R, DARK, 0.85);
      else put(x, y, z, ox, oy, oz, BACK_R, C);
    }
  }
  // 頭：断面の楕円を後ろから鼻先へ並べる。上は濃く、顎は淡い
  const hSteps = Math.round(SNAKE.len / ST);
  for (let j = 1; j <= hSteps; j++) {
    const h = j / hSteps,
      w = SNAKE.w(h),
      hh = SNAKE.hh(h),
      // 細くなる向きの分、面は前を向く
      dw = (SNAKE.w(Math.min(1, h + 0.01)) - SNAKE.w(Math.max(0, h - 0.01))) / (0.02 * SNAKE.len),
      n = Math.max(5, Math.round((2 * Math.PI * w) / ST));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + j * 0.4,
        ca = Math.cos(a),
        sa = Math.sin(a);
      put(
        ca * w,
        SNAKE.cy(h) + sa * hh,
        SNAKE.z(h),
        ca / w,
        sa / hh,
        -dw / w,
        sa < -0.4 ? BELLY_R : BACK_R,
        sa < -0.4 ? BELLY : sa > 0.3 && h < 0.92 ? DARK : C,
      );
    }
  }
  // 鼻先のふた
  put(0, SNAKE.cy(1), SNAKE.z(1) + 0.01, 0, 0.3, 1, BACK_R, C);
  // 目：頭の横の上寄り（断面の楕円の角度 (0.8, 0.6) のところ）の表面から、面の向きに 0.012 外
  for (const sd of [-1, 1]) {
    const h = 0.5,
      w = SNAKE.w(h),
      hh = SNAKE.hh(h),
      ca = 0.8,
      sa = 0.6,
      nl = Math.hypot(ca / w, sa / hh),
      out = 0.012;
    cpt(
      pts,
      sd * (ca * w + (out * ca) / w / nl),
      SNAKE.cy(h) + sa * hh + (out * sa) / hh / nl,
      SNAKE.z(h),
      'o',
      S * 0.85,
      1.2,
      SNAKE.eye,
      'slither',
    );
  }
  // 舌（二股。描画が、ちらちら出し入れする）
  for (const [z, ch] of [
    [0.03, '-'],
    [0.07, '-'],
    [0.11, '<'],
  ] as const)
    cpt(pts, 0, SNAKE.cy(1) - 0.012, SNAKE.z(1) + z, ch, S * 0.8, 1.6, [0.95, 0.3, 0.3], 'tongue');
  return pts;
}

export function fishForm(ty: BodyType): Body {
  const pts: Body = [],
    S = 0.22 / ty.scale,
    C = ty.col;
  for (let k = 0; k <= 6; k++) {
    const z = 0.3 - k * 0.09,
      w = 0.13 * Math.sin((Math.PI * (k + 0.5)) / 7.5);
    for (const sd of [-1, 1]) cpt(pts, sd * w, 0, z, sd < 0 ? '(' : ')', S, 1.1, C, 'body');
  }
  cpt(pts, 0, 0, 0.38, '>', S, 1.3, C, 'head');
  cpt(pts, 0.05, 0.03, 0.3, '.', S * 0.8, 2.4, [1, 1, 1], 'head');
  for (let k = 0; k < 3; k++)
    cpt(pts, (mr() - 0.5) * 0.06, (mr() - 0.5) * 0.05, 0.12 - k * 0.04, '*', S * (1.1 - k * 0.2), 3.6, [1.0, 0.95, 0.6], 'body');
  for (const sd of [-1, 1]) cpt(pts, sd * 0.08, 0, -0.4, sd < 0 ? '/' : '\\', S, 1.3, C, 'tail', { piv: 2 });
  cpt(pts, 0, 0, -0.36, '<', S, 1.2, C, 'tail', { piv: 1 });
  return pts;
}

export function shroomForm(ty: BodyType): Body {
  const pts: Body = [],
    S = 0.22 / ty.scale,
    C = ty.col;
  for (let k = 0; k < 4; k++) cpt(pts, 0, 0.06 + k * 0.13, 0, '|', S * 1.1, 0.95, [0.85, 0.82, 0.75], 'body');
  for (const [y, r] of [
    [0.55, 0.46],
    [0.64, 0.4],
    [0.72, 0.28],
    [0.78, 0.12],
  ] as const) {
    const n = Math.max(5, Math.round((2 * Math.PI * r) / 0.16));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      cpt(pts, Math.cos(a) * r, y, Math.sin(a) * r, y < 0.6 ? '=' : '^', S, 1.1, C, 'cap');
    }
  }
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    cpt(pts, Math.cos(a) * 0.28, 0.5, Math.sin(a) * 0.28, '|', S * 0.85, 0.8, [0.8, 0.7, 0.65], 'cap');
  }
  for (let k = 0; k < 6; k++) {
    const a = mr() * 6.28,
      r = mr() * 0.3;
    cpt(pts, Math.cos(a) * r, 0.76, Math.sin(a) * r, '.', S, 2.8, [1.0, 0.95, 0.85], 'cap');
  }
  return pts;
}

// ギタイムシ：巻物に化ける虫。背中に、開いた巻物（両側に巻いた軸・字の並ぶ紙）を背負う。頭は前に低く、長い触角が前へ伸びる
export function crabForm(ty: BodyType): Body {
  const { S, pts, put, lit, stroke, ell } = q3({ scale: ty.scale * 1.5 }),
    SHELL: Color = [0.42, 0.28, 0.17],
    LEG: Color = [0.5, 0.33, 0.2],
    PAPER: Color = [0.9, 0.82, 0.6],
    INK: Color = [0.55, 0.24, 0.16],
    EYE: Color = [1.0, 0.45, 0.3];
  // 腹：前後に長い丸い胴の、横と下の殻（上は巻物の紙が覆う）。行の数を決め、後ろの端 Z0 から前の端 Z1 まで等しい間隔で置く
  const Z0 = -0.62,
    Z1 = 0.1,
    YC = 0.32,
    st = S * 0.85,
    nr = Math.max(2, Math.round((Z1 - Z0) / st));
  for (let j = 0; j <= nr; j++) {
    const f = j / nr,
      z = Z0 + (Z1 - Z0) * f,
      w = Math.sqrt(Math.max(0, 1 - Math.pow(2 * f - 1, 2) * 0.82)),
      rx = 0.3 * w,
      ry = 0.17 * w,
      n = Math.max(6, Math.round((2 * Math.PI * Math.max(rx, ry)) / st));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2,
        c = Math.cos(a),
        sn = Math.sin(a);
      if (sn <= 0.25) put(c * rx, YC + sn * ry, z, c, sn, (2 * f - 1) * 0.6, ['.', ':', '%', '#', '#'], SHELL);
    }
  }
  // 巻物の紙：両側の軸の間に張った四角い紙。真ん中ほど少し高い（平らだと、目の高さから見た時に点が1本の線に重なり、明るい縞になる）。
  // 明るさは決めて置く（面の向きで決めると、上を向いた紙がどれも明るくなり、にじんで白い塊になる）。紙の行と、字の行（~）を交互に並べる
  const PW = 0.24,
    paperY = (x: number): number => YC + 0.1 + 0.05 * (1 - (x / PW) * (x / PW)),
    nrow = Math.max(3, Math.round((Z1 - Z0 - 0.08) / (st * 0.6))),
    ncol = Math.max(3, Math.round((2 * PW) / (st * 0.7)));
  for (let j = 0; j <= nrow; j++) {
    const z = Z0 + 0.04 + ((Z1 - Z0 - 0.08) * j) / nrow,
      ink = j % 2 === 1 && j < nrow;
    for (let i = 0; i <= ncol; i++) {
      const x = -PW + (2 * PW * i) / ncol;
      if (ink && Math.abs(x) < PW * 0.8) lit(x, paperY(x) + 0.01, z, '~', 1, 1.0, INK);
      else lit(x, paperY(x), z, '=', 1, 0.75 + 0.15 * (x / PW), PAPER);
    }
  }
  // 巻物の両側の巻いた軸と、その端の渦（@）
  // （軸も明るさを決めて置く。上の点ほど少し明るく、下は暗い）
  const RX = 0.29,
    RY = YC + 0.08,
    RR = 0.07,
    nz = Math.max(2, Math.round((Z1 - Z0 - 0.1) / (st * 0.5)));
  for (const sd of [-1, 1]) {
    for (let j = 0; j <= nz; j++) {
      const z = Z0 + 0.05 + ((Z1 - Z0 - 0.1) * j) / nz;
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + j * 1.1,
          sn = Math.sin(a);
        lit(sd * RX + Math.cos(a) * RR, RY + sn * RR, z, '=', 1, 0.7 + 0.2 * sn, PAPER);
      }
    }
    for (const z of [Z0 + 0.01, Z1 - 0.01]) lit(sd * RX, RY, z, '@', 1, 1.0, PAPER);
  }
  // 胸：背中の前の小さな殻
  ell([0, 0.3, 0.24], 0.15, 0.11, 0.12, ['.', ':', '%', '#', '#'], () => SHELL);
  // 頭：前に低く。赤い小さな目と、前へ伸びる大あご
  ell([0, 0.27, 0.44], 0.13, 0.1, 0.1, ['.', ':', '%', '#', '#'], () => SHELL, 'head');
  for (const sd of [-1, 1]) {
    lit(sd * 0.09, 0.31, 0.51, 'o', 0.8, 1.4, EYE, 'head');
    lit(sd * 0.05, 0.2, 0.56, sd < 0 ? '(' : ')', 0.8, 1.1, LEG, 'head');
    // 触角：上へ立ち上がってから前へ長く伸びる（遠くから見ても、前がどちらか分かり、虫に見えるように）
    stroke([sd * 0.05, 0.35, 0.5], [sd * 0.16, 0.6, 0.7], LEG, 1.3, 0.9, 'head', undefined, S * 0.45);
    stroke([sd * 0.16, 0.6, 0.7], [sd * 0.32, 0.66, 1.0], LEG, 1.3, 0.9, 'head', undefined, S * 0.45);
  }
  // 脚：胸の横から3対。短く、ひざは胴の高さまで（ひざを高く上げて外へ広く開くと、蜘蛛に見える）。すねは外へ傾ける（真下へ下ろすと、箱を柱で支えた台に見える）。前の脚は前へ、真ん中は横へ、後ろの脚は後ろへ。
  // 歩く時は、それぞれの付け根（高さ HIP_Y・奥行き hz）を軸に回る。左右で互い違い（3本ずつ）に動く
  // 脚ごとに、付け根の奥行き hz・ひざの横 kx と奥行き kz・足先の横 fx と奥行き fz
  const HIP_Y = 0.28,
    LEGS: readonly (readonly [number, number, number, number, number])[] = [
      [0.3, 0.28, 0.48, 0.46, 0.74],
      [0.24, 0.34, 0.2, 0.58, 0.14],
      [0.18, 0.3, -0.16, 0.5, -0.5],
    ];
  for (const sd of [-1, 1])
    LEGS.forEach(([hz, kx, kz, fx, fz], l) => {
      const part = (l % 2 === 0) === sd > 0 ? 'legL' : 'legR',
        ex = { piv: HIP_Y, pz: hz },
        hip: Vec3 = [sd * 0.13, HIP_Y, hz],
        knee: Vec3 = [sd * kx, 0.36, kz],
        foot: Vec3 = [sd * fx, 0.02, fz];
      stroke(hip, knee, LEG, 1.2, 0.85, part, ex, S * 0.6);
      stroke(knee, foot, LEG, 1.2, 0.85, part, ex, S * 0.6);
    });
  return pts;
}

// ---- 古い形（色を持たない点）

/** 小さな生き物（魚・茸・虫）。form で形が変わる */
export function critterForm(ty: { form?: string }): Body {
  const pts: Body = [],
    add = adder(pts);
  if (ty.form === 'fish') {
    add(0, 0, 0.32, '>', 0.22, 2.0, 'head');
    for (let k = 0; k < 4; k++) add(0, 0, 0.18 - k * 0.12, k % 2 ? '=' : '-', 0.2, 1.5, 'body');
    add(0, 0, -0.36, '<', 0.24, 1.4, 'tail', 1);
    add(0.09, 0.02, 0.05, '.', 0.1, 1.6, 'body');
    add(-0.09, 0.02, 0.05, '.', 0.1, 1.6, 'body');
  } else if (ty.form === 'shroom') {
    for (let k = 0; k < 3; k++) add(0, 0.1 + k * 0.16, 0, '|', 0.18, 0.8, 'body');
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      add(Math.cos(a) * 0.22, 0.58, Math.sin(a) * 0.22, k % 2 ? '^' : 'n', 0.17, 1.5, 'head');
    }
    add(0, 0.66, 0, '*', 0.2, 2.4, 'core');
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      add(Math.cos(a) * 0.12, 0.5, Math.sin(a) * 0.12, '.', 0.1, 2.2, 'head');
    }
  } else {
    for (let i = 0; i < 10; i++) {
      const y = 1 - (2 * (i + 0.5)) / 10,
        rr = Math.sqrt(1 - y * y),
        a = i * 2.39996;
      add(Math.cos(a) * rr * 0.2, 0.28 + y * 0.1, Math.sin(a) * rr * 0.2, mpick(['&', '%', 'o']), 0.14, 1.1, 'body');
    }
    add(0.07, 0.38, 0.18, 'o', 0.1, 2.4, 'head');
    add(-0.07, 0.38, 0.18, 'o', 0.1, 2.4, 'head');
    for (const sx of [1, -1])
      for (const z of [0.15, 0, -0.15]) {
        const part = z > 0 === sx > 0 ? 'legL' : 'legR';
        add(sx * 0.28, 0.12, z, sx > 0 ? '\\' : '/', 0.14, 0.9, part, 0.25, z);
      }
  }
  return pts;
}

export function spiderForm(): Body {
  const pts: Body = [],
    add = adder(pts);
  for (let i = 0; i < 10; i++) {
    const y = 1 - (2 * (i + 0.5)) / 10,
      rr = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    add(Math.cos(a) * rr * 0.22, 0.42 + y * 0.16, -0.18 + Math.sin(a) * rr * 0.26, mpick(['%', '&', 'o']), 0.15, 1.0, 'body');
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(Math.cos(a) * 0.12, 0.42, 0.16 + Math.sin(a) * 0.08, 'o', 0.12, 1.1, 'head');
  }
  add(0.05, 0.48, 0.26, '*', 0.08, 2.6, 'head');
  add(-0.05, 0.48, 0.26, '*', 0.08, 2.6, 'head');
  add(0.02, 0.52, 0.24, '.', 0.06, 2.4, 'head');
  add(-0.02, 0.52, 0.24, '.', 0.06, 2.4, 'head');
  for (const sx of [1, -1])
    for (let k = 0; k < 4; k++) {
      const z = 0.2 - k * 0.13,
        part = (k % 2 === 0) === sx > 0 ? 'legL' : 'legR';
      add(sx * 0.24, 0.5, z, sx > 0 ? '/' : '\\', 0.14, 0.8, part, 0.42, z);
      add(sx * 0.4, 0.34, z + 0.02, sx > 0 ? '\\' : '/', 0.14, 0.8, part, 0.42, z);
      add(sx * 0.5, 0.12, z + 0.04, '|', 0.12, 0.7, part, 0.42, z);
    }
  return pts;
}

export function robotForm(): Body {
  const pts: Body = [],
    add = adder(pts);
  for (let a = 0; a < 3; a++)
    for (let b = 0; b < 2; b++)
      for (let c = 0; c < 3; c++) {
        if (a === 1 && c === 1 && b === 0) continue;
        add((a - 1) * 0.16, 0.42 + b * 0.18, (c - 1) * 0.16, (a + b + c) % 2 ? '#' : '=', 0.17, 0.85, 'body');
      }
  add(0, 0.56, 0.26, 'o', 0.2, 3.0, 'core');
  add(0, 0.82, 0, '|', 0.14, 0.8, 'head');
  add(0, 0.96, 0, '*', 0.12, 2.4, 'head');
  for (const sx of [1, -1]) for (let k = 0; k < 3; k++) add(sx * 0.27, 0.14, (k - 1) * 0.16, '=', 0.15, 0.7, 'body');
  return pts;
}

export function bogForm(): Body {
  const pts: Body = [],
    add = adder(pts);
  for (let i = 0; i < 22; i++) {
    const y = (i + 0.5) / 22,
      rr = Math.sqrt(1 - y * y) * 0.55,
      a = i * 2.39996;
    add(Math.cos(a) * rr, y * 0.75, Math.sin(a) * rr, mpick(['%', '&', '#', '~', 'o']), 0.2, 0.9, 'body');
  }
  add(0.14, 0.62, 0.4, 'o', 0.14, 3.0, 'head');
  add(-0.14, 0.62, 0.4, 'o', 0.14, 3.0, 'head');
  for (let k = 0; k < 5; k++) add((k - 2) * 0.12, 0.18, 0.5, '|', 0.14, 0.8, 'body');
  return pts;
}

export function krakenForm(): Body {
  const pts: Body = [],
    add = adder(pts);
  for (let i = 0; i < 16; i++) {
    const y = 1 - (2 * (i + 0.5)) / 16,
      rr = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    add(Math.cos(a) * rr * 0.6, y * 0.35, Math.sin(a) * rr * 0.6, mpick(['%', '&', 'o', '8']), 0.24, 0.7, 'body');
  }
  add(0.2, 0.15, 0.45, 'O', 0.22, 3.0, 'head');
  add(-0.2, 0.15, 0.45, 'O', 0.22, 3.0, 'head');
  return pts;
}

// troll: hunched, with arms that nearly reach the ground and moss hanging from the shoulders
export function trollForm(): Body {
  const L = 'T',
    pts: Body = [],
    add = adder(pts);
  for (let i = 0; i < 9; i++) {
    const y = 1 - (2 * (i + 0.5)) / 9,
      rr = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    add(Math.cos(a) * rr * 0.15, 1.26 + y * 0.14, 0.24 + Math.sin(a) * rr * 0.15, mpick([L, '%', '*']), 0.15, 1.5, 'head');
  }
  for (let k = 0; k < 5; k++) {
    const yy = 0.88 + k * 0.1,
      lean = k * 0.045;
    for (let j = 0; j < 8; j++) {
      const a = (j / 8) * Math.PI * 2;
      add(Math.cos(a) * 0.26, yy, Math.sin(a) * 0.17 + lean, mpick(['%', '&', '#', L]), 0.16, 1.0, 'body');
    }
  }
  for (const sd of [-1, 1]) {
    for (let k = 0; k < 8; k++) {
      const f = k / 7;
      // 右腕の '\\\\' は、もとから2文字（文字の絵の表の番号は1文字目の \\ で決まる）
      add(
        sd * (0.34 + f * 0.05),
        1.3 - f * 1.05,
        0.12 + f * 0.06,
        mpick([L, '|', '%', sd < 0 ? '/' : '\\\\']),
        0.15,
        1.0,
        sd < 0 ? 'armL' : 'armR',
        1.3,
      );
    }
    for (let k = 0; k < 3; k++) add(sd * (0.36 + k * 0.05), 0.22 - k * 0.03, 0.2, 'v', 0.12, 1.0, sd < 0 ? 'armL' : 'armR', 1.3);
    for (let k = 0; k < 5; k++) {
      const f = k / 4;
      add(sd * 0.14, 0.82 - f * 0.74, 0, mpick(['|', '!', '#']), 0.17, 0.95, sd < 0 ? 'legL' : 'legR', 0.82);
    }
    for (let k = 0; k < 4; k++) add(sd * (0.2 + k * 0.04), 1.25 - k * 0.12, -0.05, mpick(['"', ',', ';']), 0.12, 0.9, 'body');
  }
  add(0, 1.3, 0.33, L, 0.4, 3.0, 'core');
  return pts;
}
