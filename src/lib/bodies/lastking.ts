// 変身前から羽の先に口を見せる。六枚の羽が六本の首に、王自身が中央の首になると分かるようにするため。
// 構えに乱数を使うと、同じ溜めでも予兆を読めなくなる。
import { nth } from '../array.ts';
import type { Color } from '../color.ts';
import { glyphIndex } from '../glyphs.ts';
import { pickVisual, visualRandom } from '../random.ts';
import { clamp } from '../rng.ts';
import type { Mob } from '../state.ts';
import type { Body, Glyph, Vec3 } from './kit.ts';

/** 首になる羽（左右 sd と、上から何枚目か ti）。首 NECKS の番号の順。最後の一番大きい首は、王の体 */
const WING_OF: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [-1, 1],
  [1, 1],
  [-1, 2],
  [1, 2],
];

// ---- 大きさ ----
/** 王の影の大きさ：プレイヤーの目の高さの約4倍。天井が低い所だけ縮める（SHADOW_MIN_SC より小さくはしない。最深部は高い天井の所なので、そこまで低い天井は無い） */
export const SHADOW_KING_SC = 1.9,
  SHADOW_MIN_SC = 1.2;
/** 二つの姿の高さ（足元から一番上の点まで。大きさ scale を掛ける前） */
export const SHADOW_KING_H = 4.33,
  SHADOW_BEAST_H = 4.45;
const fit = (max: number, h: number, ceilH: number): number => Math.max(SHADOW_MIN_SC, Math.min(max, (ceilH - 0.3) / h));
/** 天井の高さ ceilH の所に出る、王の影の一つ目の姿の大きさ */
export const shadowKingScale = (ceilH: number): number => fit(SHADOW_KING_SC, SHADOW_KING_H, ceilH);
/** 二つ目の姿の大きさ：一つ目の大きさ kingScale のまま。背が高いので、天井に収まらない時だけ縮める */
export const shadowBeastScale = (kingScale: number, ceilH: number): number => fit(kingScale, SHADOW_BEAST_H, ceilH);

// ---- 計算 ----
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k],
  len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]),
  unit = (a: Vec3): Vec3 => mul(a, 1 / (len(a) || 1)),
  cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  mix = (a: Vec3, b: Vec3, f: number): [number, number, number] => [
    a[0] + (b[0] - a[0]) * f,
    a[1] + (b[1] - a[1]) * f,
    a[2] + (b[2] - a[2]) * f,
  ],
  smooth = (x: number): number => {
    const f = clamp(x, 0, 1);
    return f * f * (3 - 2 * f);
  };
/** 点の並び P をなめらかに通る線の、割合 f の所 */
function path(P: readonly Vec3[], f: number): Vec3 {
  const n = P.length - 1,
    t = clamp(f * n, 0, n - 1e-6),
    i = Math.floor(t),
    u = t - i,
    p0 = nth(P, Math.max(0, i - 1)),
    p1 = nth(P, i),
    p2 = nth(P, i + 1),
    p3 = nth(P, Math.min(n, i + 2)),
    at = (a: number, b: number, c: number, d: number): number =>
      0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  return [at(p0[0], p1[0], p2[0], p3[0]), at(p0[1], p1[1], p2[1], p3[1]), at(p0[2], p1[2], p2[2], p3[2])];
}
/** 線 P の、割合 f の所での向き */
const heading = (P: readonly Vec3[], f: number): Vec3 => unit(sub(path(P, Math.min(1, f + 0.02)), path(P, Math.max(0, f - 0.02))));
const pathLen = (P: readonly Vec3[]): number => P.reduce((L, p, i) => (i ? L + len(sub(p, nth(P, i - 1))) : 0), 0);
/** 太さの並び R（付け根から先へ、同じ間）の、割合 f の所の太さ */
const thick =
  (...R: number[]) =>
  (f: number): number => {
    const t = f * (R.length - 1),
      i = Math.min(R.length - 2, Math.floor(t));
    return nth(R, i) + (nth(R, i + 1) - nth(R, i)) * smooth(t - i);
  };
/** 向き (dx, dy) の線に使う文字 */
const slant = (dx: number, dy: number): string =>
  Math.abs(dy) > Math.abs(dx) * 2 ? '|' : Math.abs(dx) > Math.abs(dy) * 2 ? '-' : dx * dy > 0 ? '/' : '\\';
/** 光の当たり方（左上の前から。後ろの面も、前と同じだけ明るくする） */
const LIGHT = unit([-0.45, 0.75, 0.5]),
  shade = (n: Vec3): number => Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + Math.abs(n[2]) * LIGHT[2]),
  RAMP = [':', '=', '+', '%', '#'];

// ---- 筆 ----
/** 文字の大きさと、明るさの倍率 */
const S = 0.062,
  GAIN = 1.45;
/** 面の塗り方：面の色・縁の色・縁の明るさ・面の明るさの倍率 */
interface Skin {
  col: Color;
  edge: Color;
  eb: number;
  k: number;
}
type Motion = Pick<Glyph, 'sd' | 'ti' | 'fh' | 'cx' | 'cy' | 'cz' | 'hx' | 'hy' | 'hz' | 'gl'>;
type Surface = Pick<Glyph, 'n' | 'eg' | 'ec' | 'eb' | 'fh'>;
/** 形を描く筆。on で部位（と動きの値）を、facing で面の向き（その向きの側からだけ見える）を決めてから、点・線・管・玉を置く */
function brush() {
  const pts: Body = [];
  let part = 'body',
    tag: Motion = {},
    front: Vec3 | null = null;
  const on = (name: string, extra: Motion, f: () => void): void => {
    const [p0, t0] = [part, tag];
    part = name;
    tag = { ...tag, ...extra };
    f();
    part = p0;
    tag = t0;
  };
  const facing = (n: Vec3, f: () => void): void => {
    const f0 = front;
    front = unit(n);
    f();
    front = f0;
  };
  const pt = (p: Vec3, ch: string, col: Color, b: number, s = S, surface?: Surface): void => {
    // 1万点以上ある。使わない欄も同じ順で持たせると、毎フレームの poseAt と drawMonster0 が速い。
    pts.push({
      x: p[0],
      y: p[1],
      z: p[2],
      g: glyphIndex(ch),
      s,
      b: b * GAIN,
      part,
      ph: visualRandom() * 6.28,
      piv: 0,
      pz: 0,
      col,
      n: surface?.n ?? front ?? undefined,
      eg: surface?.eg,
      ec: surface?.ec,
      eb: surface?.eb,
      sd: tag.sd,
      ti: tag.ti,
      fh: surface?.fh ?? tag.fh,
      cx: tag.cx,
      cy: tag.cy,
      cz: tag.cz,
      hx: tag.hx,
      hy: tag.hy,
      hz: tag.hz,
      gl: tag.gl,
    });
  };
  /** 面の点（向き n。縁に見える時は、向き (dx, dy) の線の文字） */
  const face = (p: Vec3, n: Vec3, k: Skin, dx: number, dy: number, fh?: number): void => {
    if (visualRandom() < 0.12) return;
    const l = shade(n);
    pt(p, nth(RAMP, Math.min(4, Math.floor(l * 5))), k.col, (0.22 + 1.05 * l * l) * k.k, S * 0.95, {
      n,
      eg: glyphIndex(slant(dx, dy)),
      ec: k.edge,
      eb: k.eb * GAIN,
      fh,
    });
  };
  const line = (a: Vec3, b: Vec3, col: Color, br: number, step = 0.045, s = S, ch?: string): void => {
    const d = sub(b, a),
      n = Math.max(1, Math.round(len(d) / step)),
      c = ch ?? slant(Math.abs(d[0]) > Math.abs(d[2]) ? d[0] : d[2], d[1]);
    for (let i = 0; i <= n; i++) pt(mix(a, b, i / n), c, col, br, s);
  };
  const curve = (P: readonly Vec3[], col: Color, br: number, step = 0.045, s = S): void => {
    const n = Math.max(1, Math.round(pathLen(P) / step));
    for (let i = 0; i <= n; i++) {
      const d = heading(P, i / n);
      pt(path(P, i / n), slant(d[0], d[1]), col, br, s);
    }
  };
  /** 曲がった管。along は、付け根から先への割合を fh に入れる範囲 */
  const tube = (P: readonly Vec3[], r: (f: number) => number, k: Skin, step = 0.055, along?: readonly [number, number]): void => {
    const n = Math.max(2, Math.round(pathLen(P) / step));
    for (let i = 0; i <= n; i++) {
      const f = i / n,
        c = path(P, f),
        d = heading(P, f),
        p = unit(cross(d, Math.abs(d[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1])),
        q = cross(p, d),
        rr = r(f),
        m = Math.max(5, Math.round((2 * Math.PI * rr) / 0.06)),
        fh = along ? along[0] + (along[1] - along[0]) * f : undefined;
      for (let j = 0; j < m; j++) {
        const a = ((j + (i % 2) / 2) / m) * Math.PI * 2,
          nn = add(mul(p, Math.cos(a)), mul(q, Math.sin(a)));
        face(add(c, mul(nn, rr)), nn, k, Math.abs(d[0]) > Math.abs(d[2]) ? d[0] : d[2], d[1], fh);
      }
    }
  };
  /** 玉（半径 r。y0 は、下をどこまで作るか。-1 で全部） */
  const ball = (c: Vec3, r: Vec3, k: Skin, y0 = -1): void => {
    const st = 0.058;
    for (let y = y0 * r[1]; y <= r[1]; y += st) {
      const w = Math.sqrt(Math.max(0, 1 - (y / r[1]) ** 2)),
        m = Math.max(3, Math.round((Math.PI * w * (r[0] + r[2])) / st));
      for (let j = 0; j < m; j++) {
        const a = (j / m) * Math.PI * 2 + y * 7,
          x = Math.cos(a) * w * r[0],
          z = Math.sin(a) * w * r[2],
          steep = Math.abs(y) > r[1] * 0.75;
        face(
          add(c, [x, y, z]),
          unit([x / r[0] ** 2, y / r[1] ** 2, z / r[2] ** 2]),
          k,
          steep ? 1 : -x * y,
          steep ? 0 : Math.abs(x * y) || 1,
        );
      }
    }
  };
  /** 高さごとの幅 wf で決まる胴（zf は前後の厚みの割合） */
  const trunk = (c: Vec3, y0: number, y1: number, wf: (y: number) => number, zf: number, k: Skin): void => {
    for (let y = y0; y <= y1; y += 0.052) {
      const w = wf(y),
        sl = (wf(Math.min(y1, y + 0.03)) - wf(Math.max(y0, y - 0.03))) / 0.06,
        m = Math.max(6, Math.round((2 * Math.PI * w) / 0.065));
      for (let j = 0; j < m; j++) {
        const a = (j / m) * Math.PI * 2 + y * 9,
          x = Math.cos(a);
        face([c[0] + x * w, y, c[2] + Math.sin(a) * w * zf], unit([x, -sl * 0.5, Math.sin(a)]), k, sl * Math.sign(x), 1);
      }
    }
  };
  /** 根元の幅が w のとげ */
  const spike = (a: Vec3, b: Vec3, w: number, col: Color, br: number): void => {
    const n = unit(cross(unit(sub(b, a)), [0, 0, 1]));
    line(add(a, mul(n, w)), b, col, br, 0.04);
    line(add(a, mul(n, -w)), b, col, br * 0.75, 0.04);
  };
  return { pts, on, facing, pt, line, curve, tube, ball, trunk, spike };
}
type Brush = ReturnType<typeof brush>;

// ---- 一つ目の姿：六枚羽の王 ----
const GOLD: Color = [1.0, 0.72, 0.28],
  ICE: Color = [0.55, 0.85, 1.0],
  STEEL: Color = [0.5, 0.48, 0.66],
  SHINE: Color = [0.85, 0.88, 1.0],
  PLUME: Color = [0.24, 0.2, 0.62],
  TIP: Color = [0.6, 0.82, 1.0];
// 二つ目の姿の色（一つ目の姿の、赤く染まる羽にも使う）
const HIDE: Color = [0.3, 0.12, 0.13],
  HIDE_EDGE: Color = [0.72, 0.38, 0.3],
  FLESH: Color = [0.75, 0.07, 0.05],
  BONE: Color = [0.66, 0.58, 0.45],
  EMBER: Color = [1.0, 0.42, 0.12],
  SCAR: Color = [1.0, 0.25, 0.2];
/** 剣を握る手の所（剣はここを軸に回る）と、宙に浮く高さ */
const FLOAT = 0.42,
  GRIP: Vec3 = [0, 1.62 + 0.06, 0.44];

/** 羽を1枚描く：骨の道 P に沿って、羽根を扇に並べる（右側の形。左は x を逆にして呼ぶ） */
function plume(B: Brush, P: readonly Vec3[], sd: number, a0: number, a1: number, l0: number, l1: number, n: number, br: number): void {
  const flip = (p: Vec3): Vec3 => [p[0] * sd, p[1], p[2]];
  B.tube(P.map(flip), (f) => 0.07 - 0.04 * f, { col: [0.48, 0.66, 0.8], edge: TIP, eb: 1.4 * br, k: 1 });
  // 後ろの長い羽根と、手前の短い羽根
  for (const [row, k, dz] of [
    [0, 1, -0.05],
    [1, 0.52, 0.03],
  ] as const)
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n,
        b = path(P, 0.12 + 0.88 * f),
        a = a0 + (a1 - a0) * Math.pow(f, 1.2),
        [dx, dy] = [Math.cos(a), Math.sin(a)],
        L = (l0 + (l1 - l0) * Math.sin(f * 1.75)) * k,
        e = add(b, [dx * L, dy * L, dz - 0.1]),
        m = add(mix(b, e, 0.55), [dy * 0.05, dx * 0.05, 0]),
        q = [add(b, [0, 0, dz]), m, e],
        N = Math.round(L / 0.05);
      for (let j = 1; j <= N; j++) {
        const t = j / N,
          w = 0.045 * Math.sin(Math.min(1, t * 1.15) * 2.7) + 0.012,
          p = path(q, t),
          c = mix(PLUME, TIP, row ? 0.3 + t * 0.5 : t * t),
          ch = slant(dx * sd, dy);
        B.pt(flip(add(p, [-dy * w, dx * w, 0])), ch, c, (0.45 + 0.85 * t * t) * br);
        if (visualRandom() < 0.75) B.pt(flip(add(p, [dy * w, -dx * w, 0])), ch, c, (0.25 + 0.3 * t) * br);
      }
      B.pt(flip(e), pickVisual(['*', '^', '+']), TIP, 1.5 * br, S * 0.9);
    }
}
/** 羽の先の口が向く方（右側の形） */
const MAW_DIR: readonly Vec3[] = [
  [0.62, 0.7, 0.35],
  [0.9, -0.05, 0.42],
  [0.6, -0.68, 0.42],
];
/** 羽の先に隠れている口：付け根 o0 から向き d0 へ、上下のあご・牙・目。下のあごは、開く時に動く向き（hx・hy）を持つ */
function maw(B: Brush, o0: Vec3, d0: Vec3, sd: number): void {
  const o: Vec3 = [o0[0] * sd, o0[1], o0[2] + 0.1],
    d = unit([d0[0] * sd, d0[1], d0[2]]),
    // 口の上の側（上向き。まっすぐ上へ伸びる羽では、外の側）
    u0 = cross(cross(d, [0, 1, 0]), d),
    u = unit(u0),
    L = 0.62,
    P = (x: number, y: number): Vec3 => add(o, add(mul(d, x * L), mul(u, y * L)));
  for (const s of [1, -1]) {
    const open = (x: number): Motion => ({ hx: u[0] * s * x * L * 0.42, hy: u[1] * s * x * L * 0.42, hz: u[2] * s * x * L * 0.42 });
    for (let i = 0; i <= 12; i++) {
      const x = i / 12,
        p = P(x, s * (0.2 - 0.16 * x));
      B.on('maw', open(x), () => {
        B.pt(p, slant(d[0], d[1]), HIDE_EDGE, 1.5, S * 1.1);
        B.pt(P(x * 0.96, s * (0.15 - 0.13 * x)), slant(d[0], d[1]), FLESH, 1.5);
        if (i > 3 && i % 2 === 0) for (const q of [0.03, 0.09, 0.15]) B.pt(P(x, s * (0.03 - q)), '|', BONE, 1.3, S * 0.8);
      });
    }
  }
  for (let i = 0; i < 14; i++)
    B.on('maw', { gl: 1 }, () =>
      B.pt(P(0.1 + visualRandom() * 0.55, (visualRandom() - 0.5) * 0.16), pickVisual(['*', "'", '^']), EMBER, 1.6),
    );
  for (const x of [0.12, 0.17, 0.22]) B.on('maw', {}, () => B.pt(P(x, 0.27), '=', [1, 0.22, 0.1], 3));
}
/** 羽の付け根と形：上・中・下（骨の道、羽根の向きの範囲、長さの範囲、数、明るさ） */
const PLUMES: readonly {
  P: readonly Vec3[];
  a: readonly [number, number];
  l: readonly [number, number];
  n: number;
  b: number;
}[] = [
  {
    P: [
      [0.14, 1.85, -0.3],
      [0.42, 2.25, -0.4],
      [0.72, 2.75, -0.45],
      [0.98, 2.95, -0.45],
    ],
    a: [-0.25, 1.3],
    l: [0.7, 1.0],
    n: 20,
    b: 1.0,
  },
  {
    P: [
      [0.14, 1.65, -0.26],
      [0.6, 1.85, -0.34],
      [1.05, 1.95, -0.38],
      [1.3, 1.88, -0.38],
    ],
    a: [-1.25, 0.12],
    l: [0.45, 0.95],
    n: 18,
    b: 0.8,
  },
  {
    P: [
      [0.1, 1.4, -0.22],
      [0.36, 1.2, -0.28],
      [0.6, 0.98, -0.3],
    ],
    a: [-1.62, -0.6],
    l: [0.6, 0.95],
    n: 13,
    b: 0.62,
  },
];

/** 闇から立ち上がる前の輪郭。燭台、鐘、鏡の順に下から左右一対ずつ伸ばす。
 * 羽の芯・向き・長さは出現後と同じ。実体のない間は、先端と羽軸の線だけにしておく。 */
export const UNFURL = 1.62;
export function lightWings(
  left: number,
  put: (x: number, y: number, z: number, ch: string, pair: number, b: number, size: number) => void,
): void {
  const t = UNFURL - left;
  if (t <= 0) return;
  const body = smooth(t / 1.24),
    dy = FLOAT - (1 - body) * 1.22;
  for (let j = 0; j < 3; j++) {
    const w = nth(PLUMES, 2 - j),
      phase = (t - 0.24 * j) / 1.05;
    if (phase <= 0) continue;
    const b = smooth(phase * 3) * w.b,
      spread = smooth(phase);
    for (const sd of [-1, 1]) {
      for (let i = 0; i <= 18; i++) {
        const f = i / 18,
          v = smooth(phase * 1.65 - f * 0.65);
        if (v <= 0) break;
        const p = path(w.P, f * spread);
        put(sd * p[0], p[1] + dy, p[2], i % 3 === 0 ? '+' : '.', j, b * v, 0.085);
      }
      for (let i = 0; i < w.n; i++) {
        const f = (i + 0.5) / w.n,
          v = smooth((phase - 0.09 - 0.34 * f) * 1.85);
        if (v <= 0) break;
        const a = w.a[0] + (w.a[1] - w.a[0]) * Math.pow(f, 1.2),
          p = path(w.P, (0.12 + 0.88 * f) * spread),
          dx = Math.cos(a),
          dy1 = Math.sin(a),
          length = (w.l[0] + (w.l[1] - w.l[0]) * Math.sin(f * 1.75)) * v;
        for (let q = 1; q <= 6; q++) {
          const r = q / 6,
            tip = q === 6;
          put(
            sd * (p[0] + dx * length * r),
            p[1] + dy + dy1 * length * r,
            p[2] - 0.15 * r,
            tip ? '*' : slant(dx * sd, dy1),
            j,
            b * v * (tip ? 1.8 : 0.26 + r * 0.48),
            tip ? 0.093 : 0.074,
          );
        }
      }
    }
  }
  // 暗い空白を顔に残し、そこへ冠の輪が閉じる。
  const halo = smooth((t - 0.59) / 0.9);
  for (let i = 0; i < 48 * halo; i++) {
    const a = (i * Math.PI) / 24;
    put(0.36 * Math.sin(a), 2.42 + dy + 0.36 * Math.cos(a), -0.14, i % 3 ? '.' : '+', 0, halo * 1.7, 0.09);
    if (i % 3 === 0) put(0.54 * Math.sin(a), 2.42 + dy + 0.54 * Math.cos(a), -0.14, '*', 0, halo * 1.35, 0.081);
  }
  const blade = smooth((t - 0.43) / 0.94);
  for (let i = 0; i < 24 * blade; i++) {
    const f = i / 24;
    put(0, GRIP[1] + dy - 1.8 * f, GRIP[2], i % 4 ? '|' : '+', 2, 1.55 * blade, 0.11);
    if (i < 8) for (const sd of [-1, 1]) put(sd * (0.34 - 0.02 * i), 2.01 + dy - 0.069 * i, 0.16, slant(sd, -1), 1, 0.89 * blade, 0.09);
  }
}

/** 王の影の一つ目の姿：六枚の羽を広げて宙に浮き、長い剣を下へ向けて両手で持つ、冠と光の輪の王 */
export function shadowKingForm(): Body {
  const B = brush(),
    k = 0.92,
    y = FLOAT,
    armor: Skin = { col: STEEL, edge: SHINE, eb: 1.2, k: 1 },
    gilt: Skin = { col: STEEL, edge: GOLD, eb: 1.25, k: 1 };
  for (const sd of [-1, 1])
    PLUMES.forEach((w, ti) => {
      const P = w.P.map((p) => add(p, [0, y, 0])),
        r = nth(P, 0);
      B.on('feather', { ti, sd, cx: r[0] * sd, cy: r[1], cz: r[2] }, () => {
        plume(B, P, sd, w.a[0], w.a[1], w.l[0], w.l[1], w.n, w.b);
        maw(B, nth(P, P.length - 1), nth(MAW_DIR, ti), sd);
      });
    });
  B.on('king', {}, () => {
    // 頭の後ろの光の輪
    const hc: Vec3 = [0, 2.42 + y, -0.14],
      at = (r: number, a: number): Vec3 => add(hc, [Math.cos(a) * r, Math.sin(a) * r, 0]);
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      B.pt(at(0.36, a), slant(-Math.sin(a), Math.cos(a)), GOLD, 1.7);
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.PI / 2,
        r = i % 2 ? 0.5 : 0.66;
      for (const w of [-0.045, 0.045]) B.line(at(0.4, a + w), at(r, a), GOLD, 1.3);
    }
    // 鎧の胴（腰から肩まで）
    const y0 = 1.1 + y,
      H = 0.9,
      half = (h: number): number => {
        const v = (h - y0) / H;
        return k * (v < 0.3 ? 0.2 + 0.05 * (1 - v / 0.3) : 0.2 + 0.17 * Math.sin(((v - 0.3) / 0.7) * 1.9));
      },
      fz = (v: number): number => half(y0 + H * v) * 0.63;
    B.trunk([0, 0, 0], y0, y0 + H, half, 0.62, armor);
    for (const side of [1, -1])
      B.facing([0, 0, side], () => {
        const p = (x: number, v: number, dz = 0): Vec3 => [x, y0 + H * v, side * (fz(v) + dz)];
        for (let q = 0; q < 4; q++)
          for (const s of [-1, 1]) {
            const v = 0.12 + q * 0.11,
              w = half(y0 + H * v) * 0.75;
            B.line(p(0, v - 0.03), p(s * w, v + 0.03, -w * 0.25), SHINE, 0.85);
          }
        for (const s of [-1, 1])
          B.curve([p(0, 0.56, 0.01), p(s * 0.17 * k, 0.55), p(s * 0.3 * k, 0.72, -0.08), p(s * 0.2 * k, 0.95, -0.04)], SHINE, 1.1);
        if (side < 0) return;
        for (const s of [-1, 1]) B.line(p(0, 0.56), p(s * 0.1 * k, 0.97), GOLD, 1.1);
        for (const [x, dy, c, b] of [
          [0, 0, '*', 2.4],
          [0, 0.06, '+', 1.4],
          [0, -0.06, '+', 1.4],
          [0.06, 0, '+', 1.4],
          [-0.06, 0, '+', 1.4],
        ] as const)
          B.pt(add(p(x * k, 0.68, 0.03), [0, dy * k, 0]), c, GOLD, b, S * 1.2);
      });
    for (const s of [-1, 1]) {
      // 腕と肩当て
      const a: Vec3 = [s * 0.36, 1.94 + y, 0],
        e: Vec3 = [s * 0.5, 1.5 + y, 0.12],
        h: Vec3 = [s * 0.05, 1.36 + y + s * 0.045, 0.4];
      B.tube([a, e], (f) => (0.105 - 0.025 * f) * k, armor);
      B.ball(e, [0.1 * k, 0.1 * k, 0.1 * k], armor);
      B.tube([e, h], (f) => (0.1 - 0.035 * f) * k, armor);
      B.ball(h, [0.075 * k, 0.085 * k, 0.07 * k], armor);
      const sh: Vec3 = [s * 0.38, 1.98 + y, 0.03],
        j = 0.95;
      for (let q = 0; q < 3; q++)
        B.ball(add(sh, [s * q * 0.07 * j, -q * 0.09 * j, 0.02 * q]), [0.2 * j * (1 - q * 0.08), 0.15 * j, 0.17 * j], gilt, -0.15);
      for (let i = 0; i < 2; i++) {
        const b = add(sh, [s * (0.02 + i * 0.09) * j, (0.14 - i * 0.05) * j, 0]);
        B.spike(b, add(b, [s * (0.1 + i * 0.1) * j, (0.3 - i * 0.08) * j, -0.02]), 0.035, GOLD, 1.25);
      }
    }
    // 首・かぶと・冷たい目・冠
    B.tube(
      [
        [0, 2.0 + y, 0],
        [0, 2.24 + y, 0],
      ],
      () => 0.08,
      armor,
    );
    const c: Vec3 = [0, 2.38 + y, 0.03],
      u = 1.05;
    B.trunk(
      c,
      c[1] - 0.2 * u,
      c[1] + 0.16 * u,
      (h) => {
        const v = (h - c[1]) / u;
        return u * (v < -0.02 ? 0.06 + 0.075 * ((v + 0.2) / 0.18) : 0.135 - 0.05 * (v / 0.16) ** 2);
      },
      1.05,
      { ...armor, k: 0.55 },
    );
    B.facing([0, 0, 1], () => {
      const p = (x: number, dy: number, z: number): Vec3 => add(c, [x * u, dy * u, z * u]);
      for (const s of [-1, 1]) {
        B.line(p(s * 0.03, 0, 0.16), p(s * 0.1, 0.045, 0.12), ICE, 3, 0.03, S * 0.9);
        B.line(p(s * 0.035, -0.03, 0.165), p(s * 0.02, -0.2, 0.14), SHINE, 0.9, 0.04);
      }
      B.line(p(0, 0.16, 0.12), p(0, 0.02, 0.17), SHINE, 1.3, 0.035);
    });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + Math.PI / 2,
        [ax, az] = [Math.cos(a), Math.sin(a)],
        r = 0.13,
        tall = 0.2 + 0.1 * Math.max(0, az);
      B.spike([ax * r, 2.52 + y, c[2] + az * r], [ax * r * 1.35, 2.52 + y + tall, c[2] + az * r * 1.3], 0.025, GOLD, 1.4);
    }
  });
  // 裾：前と後ろの布（下ほど広がり、端は切れている）。その上に、前後の草摺
  for (const side of [1, -1]) {
    const cols = 5;
    for (let i = 0; i <= 20; i++) {
      const v = i / 20,
        w = 0.2 + 0.22 * v,
        m = Math.round((w * 2) / 0.062);
      for (let j = 0; j <= m; j++) {
        const q = -1 + (2 * j) / m,
          hem = 0.86 + 0.14 * Math.sin(q * 17 + 1) * Math.sin(q * 41);
        if (v > hem) continue;
        const fold = Math.cos(q * cols * 1.57 + v * 1.2),
          p: Vec3 = [q * w, 1.15 + y - (1.13 + y) * v, side * (0.12 * Math.sqrt(1 - q * q * 0.9) + 0.06 * v + fold * 0.03)],
          low = v > hem - 0.05;
        B.on('skirt', { fh: v }, () => {
          if (j === 0 || j === m || low) B.pt(p, low ? pickVisual(["'", '|', '!']) : slant(q, -1), TIP, 0.95);
          else if (visualRandom() < 0.8)
            B.pt(p, fold > 0.6 ? '|' : pickVisual([':', '%', '=']), [0.6, 0.62, 0.95], 0.22 + 0.95 * Math.max(0, fold) ** 2, S, {
              n: [0, 0, side],
            });
        });
      }
    }
    B.on('king', {}, () =>
      B.facing([0, 0, side], () => {
        for (let i = 0; i < 5; i++) {
          const q = -1 + i / 2,
            x = q * 0.26 * k,
            z = 0.18 * k * Math.sqrt(1 - q * q * 0.8),
            top = 1.18 + y,
            P: Vec3[] = [
              [x - 0.07 * k, top, side * z],
              [x + 0.07 * k, top, side * z],
              [x + q * 0.14 * k + 0.075 * k, top - 0.3, side * (z + 0.03)],
              [x + q * 0.16 * k, top - 0.4, side * (z + 0.03)],
              [x + q * 0.14 * k - 0.075 * k, top - 0.3, side * (z + 0.03)],
            ];
          P.forEach((p, n) => B.line(p, nth(P, (n + 1) % 5), GOLD, 1.0));
          for (let f = 0.15; f < 0.95; f += 0.16)
            for (const o of [-0.03, 0.03])
              B.pt([x + q * 0.14 * k * f + o, top - 0.33 * f, side * (z + 0.03 * f)], pickVisual(['#', '%', '=']), STEEL, 0.55);
        }
      }),
    );
  }
  // 長い剣：手の所から下へ
  B.on('sword', {}, () => {
    const a: Vec3 = [0, GRIP[1] - 0.04, GRIP[2]],
      b: Vec3 = [0, 0.12, GRIP[2] + 0.04],
      L = a[1] - b[1],
      w = 0.07,
      blade: Color = [0.85, 0.94, 1.0];
    for (const s of [-1, 1]) {
      const e: Vec3 = [s * w * 0.75, a[1] - L * 0.88, a[2] + 0.035];
      B.line(add(a, [s * w, 0, 0]), e, blade, 1.5);
      B.line(e, b, blade, 1.7);
    }
    B.line(a, [0, a[1] - L * 0.9, a[2] + 0.036], ICE, 1.7, 0.05);
    B.line([-0.25, GRIP[1], GRIP[2]], [0.25, GRIP[1], GRIP[2]], GOLD, 1.6);
    B.line([0, GRIP[1] + 0.02, GRIP[2]], [0, GRIP[1] + 0.26, GRIP[2]], GOLD, 1.2);
    B.pt([0, GRIP[1] + 0.3, GRIP[2]], '@', ICE, 1.8, S * 1.3);
  });
  return B.pts;
}

// ---- 二つ目の姿：七つ首の獣 ----
const hide = (eb: number, k: number): Skin => ({ col: HIDE, edge: HIDE_EDGE, eb, k });

/** 七つの首：通り道 P（付け根から頭の付け根まで）、頭の向き f、頭の大きさ k、口の開き j、角の数 h（全部で10本）。1本ずつ、高さ・曲がり・向きを変える。最後の1本が一番大きい */
const NECKS: readonly { P: readonly Vec3[]; f: Vec3; k: number; j: number; h: 1 | 2; scar?: true }[] = [
  {
    P: [
      [0.1, 1.95, -0.25],
      [-0.25, 2.6, -0.4],
      [0.3, 3.2, -0.35],
      [0.3, 3.85, -0.2],
      [-0.1, 4.0, -0.05],
    ],
    f: [-0.8, -0.12, 0.3],
    k: 0.95,
    j: 0.35,
    h: 1,
  },
  {
    P: [
      [0.45, 1.95, -0.2],
      [1.05, 2.25, -0.4],
      [0.95, 2.85, -0.35],
      [1.3, 3.3, -0.2],
      [1.55, 3.45, -0.05],
    ],
    f: [0.75, 0.5, 0.35],
    k: 1.0,
    j: 0.75,
    h: 1,
  },
  {
    P: [
      [-0.3, 1.95, -0.15],
      [-0.85, 2.15, -0.35],
      [-1.0, 2.75, -0.35],
      [-1.45, 2.95, -0.2],
      [-1.75, 2.7, 0.0],
    ],
    f: [-0.6, -0.55, 0.5],
    k: 0.95,
    j: 0.3,
    h: 1,
  },
  {
    P: [
      [0.5, 1.8, 0.0],
      [1.1, 1.7, -0.05],
      [1.45, 2.15, 0.05],
      [1.9, 2.3, 0.2],
      [2.1, 2.05, 0.4],
    ],
    f: [0.45, -0.45, 0.75],
    k: 1.05,
    j: 0.45,
    h: 2,
  },
  {
    P: [
      [-0.4, 1.75, 0.1],
      [-0.95, 1.6, 0.05],
      [-1.4, 1.85, 0.15],
      [-1.75, 1.6, 0.3],
      [-1.75, 1.2, 0.45],
    ],
    f: [-0.35, -0.75, 0.45],
    k: 0.98,
    j: 0.12,
    h: 2,
    scar: true,
  },
  {
    P: [
      [0.45, 1.6, 0.2],
      [1.0, 1.2, 0.25],
      [1.5, 1.0, 0.3],
      [2.0, 1.05, 0.4],
      [2.2, 1.4, 0.5],
    ],
    f: [0.7, 0.3, 0.5],
    k: 1.0,
    j: 0.55,
    h: 1,
  },
  {
    P: [
      [0.05, 1.8, 0.2],
      [0.48, 2.1, 0.25],
      [0.55, 2.55, 0.4],
      [0.2, 2.66, 0.65],
      [-0.05, 2.38, 0.85],
    ],
    f: [-0.42, -0.4, 0.8],
    k: 1.5,
    j: 0.4,
    h: 2,
  },
];
/** 向き d の所の、首の背の側（上。立っている所では、頭の向き f と反対の側） */
function dorsal(d: Vec3, f: Vec3): Vec3 {
  const w = unit(cross(d, [0, 0, 1]));
  return w[1] < 0 || (Math.abs(w[1]) < 0.3 && w[0] * f[0] > 0) ? mul(w, -1) : w;
}
/** 一番大きい首の番号 */
const BIG = NECKS.length - 1;
/** 一番大きい頭の口の所（大きさ scale を掛ける前。炎の粒を出す所） */
export const BEAST_MOUTH: Vec3 = (() => {
  const n = nth(NECKS, BIG);
  return add(nth(n.P, 4), mul(unit(n.f), 0.5 * n.k));
})();

/** 竜の頭：o に付け根、向き f0、大きさ k、口の開き jaw。下あごの点は、口を開ける時に動く向き（hx・hy・hz）を持ち、口の中の点は光る（gl） */
function wyrm(B: Brush, o: Vec3, f0: Vec3, k: number, jaw: number, horns: 1 | 2, scar: boolean): void {
  const f = unit(f0),
    r = unit(cross(f, [0, 1, 0])),
    u = cross(r, f),
    P = (x: number, y: number, z = 0): Vec3 => add(o, add(mul(f, x * k), add(mul(u, y * k), mul(r, z * k)))),
    J = (x: number, y: number, z = 0): Vec3 => P(x * Math.cos(jaw) + y * Math.sin(jaw), -0.05 - x * Math.sin(jaw) + y * Math.cos(jaw), z);
  // 下あごの、付け根から x の所を、口の開き 1 で動かす向き
  const drop = (x: number): Motion => {
    const d = mul(add(mul(u, -Math.cos(jaw)), mul(f, -Math.sin(jaw))), Math.max(0, x) * k * 0.55);
    return { hx: d[0], hy: d[1], hz: d[2] };
  };
  B.tube(
    [P(-0.14, -0.01), P(0.02, 0.04), P(0.16, 0.035), P(0.32, 0), P(0.5, -0.015), P(0.58, -0.03)],
    thick(0.1 * k, 0.15 * k, 0.12 * k, 0.082 * k, 0.078 * k, 0.045 * k),
    hide(1.0, 1.35),
    0.042,
  );
  const chin = [J(-0.04, -0.03), J(0.14, -0.045), J(0.36, -0.03), J(0.5, -0.015)],
    chinR = thick(0.075 * k, 0.065 * k, 0.045 * k, 0.03 * k);
  for (let q = 0; q < 6; q++) {
    const [a, b] = [q / 6, (q + 1) / 6];
    B.on('hydra', drop(-0.04 + 0.54 * (a + 0.08)), () =>
      B.tube([path(chin, a), path(chin, (a + b) / 2), path(chin, b)], (t) => chinR(a + (b - a) * t), hide(0.9, 1.2), 0.045),
    );
  }
  for (const z of [-1, 1]) {
    // まゆ・目・鼻・口の縁・牙
    B.line(P(0.02, 0.15, z * 0.1), P(0.22, 0.085, z * 0.085), HIDE_EDGE, 1.35, 0.028);
    const blind = scar && z > 0;
    B.line(P(0.1, 0.075, z * 0.125), P(0.19, 0.055, z * 0.105), blind ? FLESH : [1, 0.22, 0.1], blind ? 0.8 : 2.4, 0.024, S * 0.95);
    B.pt(P(0.55, 0.02, z * 0.05), 'o', FLESH, 1.2, S * 0.7);
    B.curve([P(0.18, -0.03, z * 0.12), P(0.36, -0.07, z * 0.085), P(0.52, -0.075, z * 0.065)], FLESH, 1.1, 0.03);
    for (const [x, L] of [
      [0.5, 0.13],
      [0.42, 0.06],
      [0.35, 0.075],
      [0.28, 0.05],
      [0.22, 0.045],
    ] as const)
      B.spike(P(x, -0.065, z * 0.066), P(x - 0.015, -0.065 - L, z * 0.062), 0.012, BONE, 0.95);
    for (const [x, L] of [
      [0.44, 0.1],
      [0.34, 0.045],
      [0.26, 0.045],
    ] as const)
      B.on('hydra', drop(x), () => B.spike(J(x, 0.01, z * 0.045), J(x + 0.005, 0.01 + L, z * 0.045), 0.011, BONE, 1.0));
    for (let i = 0; i < 6; i++) B.line(P(0.02 + i * 0.03, -0.05, z * 0.08), J(0.02 + i * 0.03, 0, z * 0.08), FLESH, 0.9, 0.035);
  }
  for (let i = 0; i < 34; i++) {
    const t = visualRandom(),
      v = visualRandom();
    B.on('hydra', { gl: 1 }, () =>
      B.pt(
        mix(J(0.08 + t * 0.34, 0.02), P(0.08 + t * 0.34, -0.07), v),
        pickVisual(['*', "'", '~', '^']),
        mix(FLESH, EMBER, visualRandom()),
        1 + visualRandom() * 0.6,
        S * 0.8,
      ),
    );
  }
  // 首の後ろの毛
  for (let i = 0; i < 26; i++) {
    const z = (visualRandom() - 0.5) * 0.2,
      y = 0.1 - visualRandom() * 0.22,
      L = 0.12 + visualRandom() * 0.16;
    B.line(
      P(-0.06, y, z),
      P(-0.1 - L, y + 0.03 - visualRandom() * 0.1, z * 1.6),
      mix(HIDE, HIDE_EDGE, visualRandom() * 0.7),
      0.6 + visualRandom() * 0.5,
      0.045,
    );
  }
  // 後ろへ反る角（傷のある頭は、片方が途中で折れている）と、角の根元の冠
  for (const q of horns === 2 ? [-1, 1] : [o[0] > 0 ? 1 : -1]) {
    const z = horns === 2 ? q : 0.2,
      cut = scar && q > 0,
      H = [
        P(-0.02, 0.12, z * 0.08),
        P(-0.18, 0.25, z * 0.17),
        P(-0.4, 0.33, z * 0.24),
        P(-0.62, 0.3, z * 0.22),
        P(-0.76, scar ? 0.08 : 0.3, z * 0.16),
      ].slice(0, cut ? 3 : 5);
    B.tube(H, (t) => (0.048 * (1 - t) + 0.008) * k * (cut ? 1.1 : 1), { col: [0.42, 0.39, 0.35], edge: BONE, eb: 1.1, k: 1 }, 0.04);
    const side = (t: number): readonly [Vec3, Vec3, Vec3] => {
      const d = heading(H, t);
      return [path(H, t), d, unit(cross(d, [0, 0, 1]))];
    };
    for (let i = 1; i < 9; i++) {
      const [c, , w] = side(i / 10),
        rr = 0.045 * k * (1 - i / 12);
      for (const zz of [-0.03, 0.03]) B.line(add(c, add(mul(w, -rr), [0, 0, zz])), add(c, add(mul(w, rr), [0, 0, zz])), BONE, 0.45, 0.04);
    }
    const [c, d, w] = side(0.3);
    for (const zz of [-0.05, 0.05])
      for (let i = 0; i <= 4; i++) {
        const b = add(add(c, mul(w, (-1 + i / 2) * 0.075 * k)), [0, 0, zz]);
        B.pt(b, '=', GOLD, 0.9);
        B.line(b, add(b, mul(d, 0.085 * k)), GOLD, 0.7, 0.045);
      }
  }
  if (scar)
    for (const z of [-0.12, 0.12]) {
      const a = P(-0.1, 0.17, z),
        b = P(0.36, -0.05, z);
      B.line(a, b, SCAR, 1.7, 0.028);
      for (const t of [0.2, 0.4, 0.6, 0.8]) B.line(add(mix(a, b, t), mul(u, -0.05)), add(mix(a, b, t), mul(u, 0.05)), BONE, 0.9, 0.03);
    }
}

/** 一番大きい頭に残る王の物：冠と、割れて傾いた光の輪（o・f0・k は wyrm と同じ） */
function regalia(B: Brush, o: Vec3, f0: Vec3, k: number): void {
  const f = unit(f0),
    r = unit(cross(f, [0, 1, 0])),
    u = cross(r, f),
    P = (x: number, y: number, z: number): Vec3 => add(o, add(mul(f, x * k), add(mul(u, y * k), mul(r, z * k))));
  // 冠：額の上。片側の2本は折れて短い
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2,
      [x, z] = [Math.cos(a) * 0.1 + 0.03, Math.sin(a) * 0.11],
      tall = i === 3 || i === 4 ? 0.06 : 0.15 + 0.04 * Math.cos(a);
    B.spike(P(x, 0.15, z), P(x * 1.25, 0.15 + tall, z * 1.35), 0.026, GOLD, 0.85);
  }
  // 光の輪：頭の後ろ。右上の3分の1が割れ、1かけらだけ離れて浮いている
  const at = (R: number, a: number, dx = 0): Vec3 => P(-0.2 + dx, 0.12 + Math.sin(a) * R, Math.cos(a) * R);
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    if (a > 0.35 && a < 2.1 && !(a > 0.95 && a < 1.45)) continue;
    const off = a > 0.35 && a < 2.1 ? 0.07 : 0;
    for (const w of [0, 0.018]) B.pt(at(0.42 + off + w, a), slant(-Math.sin(a), Math.cos(a)), GOLD, 1.25);
    if (i % 5 === 0) B.line(at(0.46 + off, a), at(0.46 + off + (i % 10 ? 0.09 : 0.19), a), GOLD, 1.4);
  }
}
/** 首 P に残る、王の焼け残りの羽（背の側 w0 へ寝る）。先は焦げて赤い */
function charred(B: Brush, P: readonly Vec3[], back: (f: number, d: Vec3) => Vec3): void {
  for (let i = 0; i < 13; i++) {
    const f = 0.1 + (i / 13) * 0.82,
      p = path(P, f),
      d = heading(P, f),
      w = back(f, d);
    for (const z of [-1, 1]) {
      const a = add(p, add(mul(w, 0.13), [0, 0, z * 0.09])),
        L = 0.3 + visualRandom() * 0.16,
        e = add(a, add(mul(w, L * 0.62), add(mul(d, -L * 0.75), [0, 0, z * 0.1]))),
        burnt = visualRandom() < 0.35;
      for (let q = 0; q <= 7; q++) {
        const t = q / 7;
        if (burnt && t > 0.6) break;
        B.on('hydra', { fh: f }, () =>
          B.pt(
            mix(a, e, t),
            slant(e[0] - a[0], e[1] - a[1]),
            t > 0.8 || (burnt && t > 0.45) ? EMBER : mix(PLUME, TIP, 0.25 + 0.7 * t),
            0.75 + 0.7 * t,
          ),
        );
      }
    }
  }
}
/** 振り上げた前足が回る軸（肩） */
const SHOULDER: Vec3 = [0.45, 1.5, 0.3];

/** 王の影の二つ目の姿：海から上がる、七つの長い首と十本の角の獣（頭ごとに冠、1つには治りかけの傷）。胴は斜め奥へ伸び、片方の前足を振り上げている */
export function shadowBeastForm(): Body {
  const B = brush();
  /** 足先：甲と4本の指と爪 */
  const claws = (c: Vec3, k: number, dir: Vec3, eb: number): void => {
    B.ball(c, [0.17 * k, 0.1 * k, 0.17 * k], hide(1.0, 1.2));
    for (let i = 0; i < 4; i++) {
      const q = i - 1.5,
        b = add(c, [q * 0.1 * k + dir[0] * 0.1, -0.01, 0.13 * k]),
        m = add(b, add(mul(dir, 0.13 * k), [q * 0.02, 0.03, 0])),
        t = add(m, add(mul(dir, 0.16 * k), [q * 0.015, -0.13 * k, 0]));
      B.tube([b, m], (f) => (0.05 - 0.012 * f) * k, hide(0.9, 1));
      B.spike(m, [t[0], Math.max(0.01, t[1]), t[2]], 0.026 * k, BONE, eb);
    }
  };
  // 尾：後ろから左へ回る。背にとげ
  B.on('lash', {}, () => {
    const T: Vec3[] = [
      [1.1, 1.35, -1.3],
      [0.2, 0.75, -1.5],
      [-1.0, 0.5, -1.2],
      [-1.75, 0.35, -0.8],
      [-2.25, 0.7, -0.6],
      [-2.1, 1.1, -0.6],
    ];
    B.tube(T, thick(0.24, 0.18, 0.12, 0.085, 0.055, 0.02), hide(0.8, 1.1), 0.046, [0, 1]);
    for (let i = 3; i < 24; i++) {
      const f = i / 25,
        p = path(T, f);
      B.on('lash', { fh: f }, () => B.spike(add(p, [0, 0.16 * (1 - f), 0]), add(p, [0.09, 0.32 - 0.16 * f, 0]), 0.025, BONE, 0.6));
    }
  });
  B.on('torso', {}, () => {
    // 胴：胸から斜め奥の腰へ。あばら・赤い腹・背の毛・まだら
    B.tube(
      [
        [-0.05, 1.6, 0.2],
        [0.35, 1.5, -0.3],
        [0.8, 1.38, -0.8],
        [1.15, 1.4, -1.2],
      ],
      thick(0.52, 0.47, 0.31, 0.37),
      hide(0.9, 1.25),
      0.05,
    );
    B.ball([-0.02, 1.58, 0.2], [0.5, 0.56, 0.46], hide(0.9, 1.3));
    B.ball([1.15, 1.38, -1.2], [0.34, 0.36, 0.3], hide(0.8, 1.1));
    B.facing([0.8, 0, 0.6], () => {
      for (let q = 0; q < 6; q++) {
        const [x, y, z] = [0.34 + q * 0.085, 1.5 - q * 0.02, 0.3 - q * 0.15];
        B.curve(
          [
            [x, y + 0.36, z - 0.12],
            [x + 0.13, y + 0.05, z + 0.12],
            [x + 0.03, y - 0.34, z + 0.06],
          ],
          HIDE_EDGE,
          0.75,
        );
      }
    });
    B.facing([0, 0, 1], () => {
      for (let q = 0; q < 8; q++) {
        const y = 1.1 + q * 0.1,
          w = 0.1 + 0.02 * q,
          z = 0.2 + 0.47 * Math.sqrt(Math.max(0, 1 - ((y - 1.58) / 0.6) ** 2));
        B.curve(
          [
            [-0.04 - w, y + 0.03, z - 0.05],
            [-0.04, y - 0.025, z + 0.02],
            [-0.04 + w, y + 0.03, z - 0.05],
          ],
          FLESH,
          1.2,
          0.04,
        );
      }
      for (const [x, y, z] of [
        [0.52, 1.45, 0.45],
        [0.65, 1.62, 0.28],
        [-0.5, 1.7, 0.55],
        [-0.4, 1.35, 0.6],
      ] as const)
        for (const [i, j, c] of [
          [-0.05, 0, '('],
          [0.05, 0, ')'],
          [0, 0.05, '-'],
          [0, -0.05, '-'],
        ] as const)
          B.pt([x + i, y + j, z + 0.04], c, FLESH, 1.0, S * 0.85);
    });
    const back: Vec3[] = [
      [-0.3, 2.0, 0.1],
      [0.3, 1.95, -0.3],
      [0.9, 1.7, -0.9],
    ];
    for (let i = 0; i < 130; i++) {
      const f = visualRandom(),
        a = add(path(back, f), [(visualRandom() - 0.5) * 0.4, 0.06 * (0.6 + visualRandom() * 0.4), (visualRandom() - 0.3) * 0.4]),
        L = 0.3 * (0.5 + visualRandom() * 0.7);
      B.line(
        a,
        add(add(a, mul(heading(back, f), -L)), [0, 0.06 - visualRandom() * 0.12, 0]),
        mix(HIDE, HIDE_EDGE, visualRandom() * 0.6),
        0.45 + visualRandom() * 0.55,
      );
    }
    B.ball([-0.46, 1.6, 0.25], [0.26, 0.38, 0.3], hide(1.1, 1.35));
    B.ball([0.42, 1.6, 0.25], [0.25, 0.36, 0.3], hide(1.1, 1.35));
    B.ball([1.25, 1.2, -1.05], [0.32, 0.45, 0.4], hide(0.9, 1.15));
  });
  // 踏ん張る足：左の前足と、後ろの2本
  const foot = (ti: number, P: Vec3[], R: (f: number) => number, k: Skin, c: Vec3, size: number, dir: Vec3, eb: number): void =>
    B.on('stand', { ti }, () => {
      B.tube(P, R, k, 0.046, [0, 1]);
      B.on('stand', { fh: 1 }, () => claws(c, size, dir, eb));
    });
  foot(
    0,
    [
      [-0.5, 1.55, 0.25],
      [-0.76, 1.15, 0.15],
      [-0.82, 0.88, 0.1],
      [-0.66, 0.5, 0.35],
      [-0.72, 0.17, 0.5],
    ],
    thick(0.25, 0.19, 0.12, 0.11, 0.09),
    hide(1.1, 1.35),
    [-0.73, 0.13, 0.6],
    1.25,
    [-0.12, 0, 1],
    0.85,
  );
  B.on('stand', { ti: 0, fh: 0.5 }, () => B.spike([-0.88, 0.95, 0.05], [-1.12, 1.08, -0.1], 0.05, BONE, 0.9));
  foot(
    1,
    [
      [1.3, 1.1, -1.0],
      [1.55, 0.72, -0.8],
      [1.42, 0.4, -1.15],
      [1.5, 0.12, -0.95],
    ],
    thick(0.27, 0.14, 0.085, 0.1),
    hide(0.95, 1.15),
    [1.52, 0.1, -0.85],
    1.0,
    [0.2, 0, 0.9],
    0.8,
  );
  foot(
    2,
    [
      [0.75, 1.1, -1.2],
      [0.6, 0.65, -1.0],
      [0.72, 0.35, -1.3],
      [0.62, 0.1, -1.1],
    ],
    thick(0.22, 0.12, 0.08, 0.09),
    hide(0.6, 0.8),
    [0.6, 0.1, -1.0],
    0.9,
    [-0.1, 0, 1],
    0.6,
  );
  // 振り上げた右の前足
  B.on('paw', {}, () => {
    B.tube(
      [
        [0.45, 1.5, 0.3],
        [0.62, 1.1, 0.42],
        [0.55, 0.86, 0.5],
        [0.3, 0.72, 0.8],
        [0.18, 0.76, 0.98],
      ],
      thick(0.24, 0.17, 0.12, 0.1, 0.08),
      hide(1.15, 1.35),
      0.046,
      [0, 1],
    );
    B.on('paw', { fh: 1 }, () => claws([0.14, 0.74, 1.05], 1.25, [-0.18, -0.25, 0.8], 0.95));
    B.on('paw', { fh: 0.5 }, () => B.spike([0.62, 0.86, 0.42], [0.86, 0.78, 0.3], 0.045, BONE, 0.9));
  });
  // 七つの首と頭
  NECKS.forEach((N, ti) =>
    B.on('hydra', { ti }, () => {
      const g = ti === BIG ? 1.35 : 1,
        n = 26;
      B.tube(N.P, thick(0.24 * g, 0.17 * g, 0.14 * g, 0.125 * g, 0.11 * g), hide(1.0, 1.3), 0.046, [0, 1]);
      for (let i = 2; i < n; i++) {
        const f = i / n,
          p = path(N.P, f),
          d = heading(N.P, f);
        const w = dorsal(d, N.f);
        const rr = (0.21 - 0.1 * f) * g;
        B.on('hydra', { fh: f }, () => {
          if (i % 2) B.spike(add(p, mul(w, rr * 0.9)), add(add(p, mul(w, rr + 0.1 * g)), mul(d, -0.09)), 0.024, BONE, 0.75);
          for (const z of [1, -1])
            B.facing([-w[0], -w[1], z], () =>
              B.curve(
                [
                  add(p, add(mul(w, -rr * 0.85), [0, 0, z * rr * 0.45])),
                  add(p, add(mul(w, -rr * 0.5), [0, 0, z * rr * 0.85])),
                  add(p, add(mul(w, -rr * 0.05), [0, 0, z * rr * 1.02])),
                ],
                FLESH,
                0.95,
              ),
            );
        });
      }
      B.on('hydra', { fh: 1 }, () => {
        wyrm(B, nth(N.P, 4), N.f, N.k * 1.12, N.j, N.h, !!N.scar);
        if (ti === BIG) regalia(B, nth(N.P, 4), N.f, N.k * 1.12);
      });
      if (ti !== BIG) charred(B, N.P, (_f, d) => dorsal(d, N.f));
    }),
  );
  // 王の剣：胸に斜めに刺さったまま光る（刃の半分が外に出ている）
  B.on('blade', {}, () => {
    const a: Vec3 = [-0.1, 1.42, 0.62],
      d = unit([-0.5, 0.42, 0.75]),
      n = unit(cross(d, [0.4, 0, 1])),
      at = (x: number, y = 0): Vec3 => add(a, add(mul(d, x), mul(n, y))),
      blade: Color = [0.85, 0.94, 1.0];
    for (const w of [-0.07, 0.07]) B.line(at(-0.05, w), at(0.62, w), blade, 1.2);
    B.line(at(-0.05), at(0.62), ICE, 1.6, 0.05);
    B.line(at(0.64, -0.25), at(0.64, 0.25), GOLD, 1.3);
    B.line(at(0.66), at(0.9), GOLD, 1.3);
    B.pt(at(0.95), '@', ICE, 2, S * 1.3);
    // 傷口
    for (let i = 0; i < 12; i++) B.pt(add(at(0), [Math.cos(i * 0.52) * 0.13, Math.sin(i * 0.52) * 0.1, 0.02]), '*', SCAR, 1.3, S * 0.9);
  });
  // 足元の波
  B.on('sea', {}, () => {
    for (let i = 0; i < 260; i++) {
      const a = visualRandom() * Math.PI * 2,
        r = 0.9 + visualRandom() * 1.1;
      B.pt(
        [Math.cos(a) * r * 1.2, 0.06, Math.sin(a) * r * 0.75],
        '~',
        mix([0.2, 0.28, 0.5], [0.6, 0.7, 0.85], visualRandom()),
        0.3 + visualRandom() * 0.45,
        S * 1.1,
      );
    }
  });
  return B.pts;
}

// ---- 構え ----
/** 技のどこにいるか */
interface Beat {
  /** 技の名前（していない時は空） */
  name: string;
  /** 溜めの度合い：0 から 1 へ上がり、放った後は 0 へ戻る */
  wind: number;
  /** 放ってからの秒（溜めている間は -1） */
  since: number;
  /** 突進・飛びかかりの途中 */
  go: boolean;
  /** 当たる所ごとの、引く度合い pull と、打つ度合い hit（続けて打つ技） */
  each: { pull: number; hit: number }[];
}
/** 構えを決めるのに使う、生き物の値 */
export type Posed = Pick<Mob, 'ty' | 'act' | 'ph' | 'moving' | 'walk' | 'dizzyT' | 'hp' | 'maxHp'>;
function beatOf(m: Posed): Beat {
  const a = m.act;
  if (!a) return { name: '', wind: 0, since: -1, go: false, each: [] };
  const mv = a.mv,
    all = mv.tell + ((mv.n ?? 1) - 1) * (mv.gap ?? 0),
    tell = a.phase === 'tell',
    since = a.phase === 'rest' ? Math.max(0, mv.rest - a.left) : tell ? -1 : 0;
  return {
    name: mv.name,
    wind: tell ? smooth((all - a.left) / (mv.tell || 1)) : 1 - smooth((since - 0.25) / 0.55),
    since,
    go: a.phase === 'go',
    each: a.zones.map((z) => ({
      pull: z.delay <= 0 && z.left > 0 ? smooth(1 - z.left / (mv.tell || 1)) : 0,
      hit: z.left <= 0 ? clamp(z.fade / 0.22, 0, 1) : 0,
    })),
  };
}
/** 首1本の構え：頭を動かす向き d、口をさらに開く度合い open、口の中の光 glow */
interface NeckPose {
  d: Vec3;
  open: number;
  glow: number;
}
/** その時の構え。spin は体ごと回る角度、ほかは部位ごとの値 */
export interface Pose {
  form: 'king' | 'beast';
  t: number;
  ph: number;
  moving: number;
  walk: number;
  spin: number;
  /** 王：浮く高さ・前のめり・羽を畳む・上へ広げる（左右）・前へ向ける・剣を前へ起こす角度と、横へ振る角度 */
  rise: number;
  lean: number;
  fold: number;
  lift: readonly [number, number];
  aim: number;
  pitch: number;
  sweep: number;
  /** 王：羽が赤く染まった度合いと、羽の先の口の開き（WING_OF の順） */
  taint: number;
  gape: number[];
  /** 獣：沈む・前足を上げる・下ろす・後ろ足でかく・尾を上げる・首ごと */
  crouch: number;
  paw: number;
  slam: number;
  scrape: number;
  tail: number;
  necks: NeckPose[];
  /** 上の値から決まる、どの点にも同じ計算（点は数千あるので、体ごとに1回だけ数える） */
  same: Same;
}
/** 角度のコサインとサイン */
type Turn = readonly [cos: number, sin: number];
const turn = (a: number): Turn => [Math.cos(a), Math.sin(a)];
/** 王：前のめり・剣の2つの角度。獣：歩く時の上下 bob・右の前足の角度 */
interface Same {
  lean: Turn;
  pitch: Turn;
  sweep: Turn;
  bob: number;
  paw: Turn;
}
const sameOf = (p: Omit<Pose, 'same'>): Same => ({
  lean: turn(p.lean),
  pitch: turn(p.pitch),
  sweep: turn(p.sweep),
  bob: 0.04 * Math.abs(Math.sin(p.walk)) * p.moving,
  paw: turn(1.0 * p.paw - 0.3 * p.slam + 0.06 * Math.sin(p.t * 1.1 + p.ph)),
});
/** 続けて噛みつく首（1回目・2回目・3回目） */
const BITERS = [3, 4, BIG];

/** 王の羽が赤く染まった度合い：体力が満ちている時は 0、半分（変身する所）で 1 */
export const taintOf = (m: Pick<Mob, 'hp' | 'maxHp'>): number =>
  m.maxHp && m.hp !== undefined ? clamp((1 - m.hp / m.maxHp) * 2, 0, 1) : 0;
/** 羽 k（WING_OF の順）の先の口の開き。染まるほど、1枚ずつ時々開く */
export const gapeOf = (k: number, t: number, taint: number): number =>
  smooth((Math.sin(t * 1.15 + k * 2.4) - 0.35) / 0.4) * smooth((taint - 0.2) / 0.35);
/** 染まった羽の色：付け根から、染まった所まで、黒ずんだ赤にする（境目は燃える色） */
export function stained(p: Glyph, col: Color, taint: number): Color {
  const dx = p.x - (p.cx ?? 0),
    dy = p.y - (p.cy ?? 0),
    r = Math.sqrt(dx * dx + dy * dy) / 1.75,
    d = taint * 1.15 - r;
  if (d <= 0) return col;
  return d < 0.09 ? EMBER : mix(col, r > 0.6 ? FLESH : [0.62, 0.12, 0.1], Math.min(0.88, d * 5));
}
/** 生き物 m の、時刻 t の構え（王の影の二つの姿だけ。ほかは null） */
export function lastPose(m: Posed, t: number): Pose | null {
  const king = m.ty.form === 'shadowking';
  if (!king && m.ty.form !== 'shadowbeast') return null;
  const b = beatOf(m),
    ph = m.ph ?? 0,
    w = b.wind,
    is = (name: string): number => (b.name === name ? w : 0),
    dizzy = clamp((m.dizzyT ?? 0) / 0.4, 0, 1),
    run = b.go ? 1 : (m.moving ?? 0);
  const pose: Omit<Pose, 'same'> = {
    form: king ? 'king' : 'beast',
    t,
    ph,
    moving: run,
    walk: b.go ? t * 22 : (m.walk ?? 0),
    spin: 0,
    rise: 0.05 * Math.sin(t * 1.2 + ph),
    lean: 0,
    fold: 0,
    lift: [0, 0],
    aim: 0,
    pitch: 0,
    sweep: 0,
    taint: 0,
    gape: [],
    crouch: 0,
    paw: 0,
    slam: 0,
    scrape: 0,
    tail: 0,
    necks: [],
  };
  if (king) {
    const dive = is('急降下の突き'),
      cut = is('剣の薙ぎ'),
      rain = is('羽の雨'),
      dart = is('羽の矢'),
      flick = Math.max(0, ...b.each.map((e) => e.hit));
    pose.taint = taintOf(m);
    pose.gape = WING_OF.map((_, k) => gapeOf(k, t, pose.taint));
    pose.rise += 0.22 * dive * (b.go ? 0 : 1) + 0.12 * rain - 0.3 * dizzy;
    pose.lean = b.go ? 0.55 : 0.12 * dive + 0.35 * dizzy;
    pose.fold = Math.max(dive, 0.6 * dizzy);
    pose.lift = [0.75 * rain - 0.35 * rain * flick + 0.1 * cut, 0.75 * rain - 0.35 * rain * flick + 0.65 * cut];
    // 羽の矢：溜めの間に前へ寄せ、放つと一気に開く
    pose.aim = b.since < 0 ? dart : -0.35 * dart;
    pose.pitch = 1.5 * dive + 1.35 * cut;
    // 剣は右へ引き、放つと 0.2 秒で左へ振り抜く
    pose.sweep = cut * (b.since < 0 ? 1.6 : 1.6 - 3.2 * smooth(b.since / 0.2));
    return { ...pose, same: sameOf(pose) };
  }
  const smash = is('爪の叩きつけ'),
    breath = is('炎の息'),
    fires = is('七つの火'),
    lash = is('尾の一払い'),
    stomp = is('踏みつけ'),
    rush = is('突進'),
    bite = b.name === '続けて噛みつき';
  const down = b.since >= 0;
  pose.paw = down ? 0 : smash;
  pose.slam = down ? smash : 0;
  pose.crouch = Math.max(stomp, 0.35 * lash, 0.5 * rush, 0.6 * dizzy);
  pose.scrape = b.go || down ? 0 : rush;
  pose.tail = down ? 0.25 * lash : lash;
  // 尾の一払い：放つと、体ごと一回りする
  pose.spin = b.name === '尾の一払い' && down ? Math.PI * 2 * smooth(b.since / 0.5) : 0;
  pose.necks = NECKS.map((N, k) => {
    const h = nth(N.P, 4);
    let d: Vec3 = [0.1 * Math.sin(t * 0.7 + k * 1.9 + ph), 0.06 * Math.sin(t * 0.9 + k * 2.3), 0.08 * Math.cos(t * 0.6 + k * 1.3)],
      open = 0.35 * Math.max(0, Math.sin(t * 0.5 + k * 2)),
      glow = 0;
    const push = (x: number, y: number, z: number, f: number): void => {
      d = add(d, [x * f, y * f, z * f]);
    };
    // 踏みつけは内へすくめ、突進は低く前へ、目を回すと垂れて大きく揺れる
    push(-h[0] * 0.35, -0.25, -0.1, stomp);
    push(-h[0] * 0.3, (1.35 - h[1]) * 0.6, 0.55, rush);
    push(0.25 * Math.sin(t * 3 + k), -0.55 + 0.1 * Math.sin(t * 4 + k), 0.1, dizzy);
    if (fires) {
      push(0, 0.1, down ? 0.3 : -0.2, fires);
      open = Math.max(open, fires);
      glow = Math.max(glow, fires);
    }
    if (breath && k === BIG) {
      push(0, down ? -0.1 : 0.3, down ? 0.45 : -0.35, breath);
      open = Math.max(open, breath);
      glow = Math.max(glow, breath);
    }
    const q = bite ? BITERS.indexOf(k) : -1,
      e = q < 0 ? undefined : b.each[q];
    if (e) {
      push(h[0] * 0.05, 0.3, -0.5, e.pull);
      push(-h[0] * 0.45, (0.9 - h[1]) * 0.7, 1.4, e.hit);
      open = Math.max(open * (1 - e.hit), e.pull);
    }
    return { d, open, glow };
  });
  return { ...pose, same: sameOf(pose) };
}

/** 羽の先の口の点 p の、口の開き（0 の時は描かない） */
export const gapeAt = (p: Glyph, pose: Pose): number => pose.gape[(p.ti ?? 0) * 2 + ((p.sd ?? 1) > 0 ? 1 : 0)] ?? 0;
/** 形の点 p を、構え pose の位置（大きさ scale を掛ける前）へ動かして out に入れる */
export function poseAt(p: Glyph, pose: Pose, out: { [i: number]: number }): void {
  const { t, ph } = pose,
    f = p.fh ?? 0;
  let x = p.x,
    y = p.y,
    z = p.z;
  if (pose.form === 'king') {
    if (p.part === 'feather' || p.part === 'maw') {
      if (p.part === 'maw') {
        const g = gapeAt(p, pose);
        x += (p.hx ?? 0) * g;
        y += (p.hy ?? 0) * g;
        z += (p.hz ?? 0) * g;
      }
      // 羽：付け根を軸に、羽ばたき・上げ・畳み・前へ向ける
      const sd = p.sd ?? 1,
        k = p.ti ?? 0,
        dx = (x - (p.cx ?? 0)) * sd,
        dy = y - (p.cy ?? 0),
        dz = z - (p.cz ?? 0),
        r = Math.sqrt(dx * dx + dy * dy),
        a =
          0.07 * Math.sin(t * 1.3 + ph - k * 0.7 - r * 0.9) +
          (sd < 0 ? pose.lift[0] : pose.lift[1]) * (k ? 1 : 0.35) -
          pose.fold * (k === 0 ? 1.5 : k === 1 ? 0.8 : 0.2),
        c = Math.cos(a),
        s = Math.sin(a),
        rx = (dx * c - dy * s) * (1 - 0.6 * pose.fold) * (1 - 0.35 * Math.max(0, pose.aim));
      x = (p.cx ?? 0) + sd * rx;
      y = (p.cy ?? 0) + dx * s + dy * c;
      z = (p.cz ?? 0) + dz - 0.45 * pose.fold * r + 0.85 * pose.aim * Math.max(0, rx);
    } else if (p.part === 'sword') {
      // 剣：手の所を軸に、前へ起こしてから、横へ振る
      const dy = y - GRIP[1],
        dz = z - GRIP[2],
        [c, s] = pose.same.pitch,
        [c2, s2] = pose.same.sweep,
        fz = dz * c - dy * s;
      y = GRIP[1] + dy * c + dz * s;
      z = GRIP[2] + fz * c2 - x * s2;
      x = x * c2 + fz * s2;
    } else if (p.part === 'skirt') {
      x += Math.sin(t * 1.7 + p.y * 3 + ph) * 0.05 * f;
      z += (Math.cos(t * 1.3 + p.y * 2.5) * 0.04 - 0.25 * pose.moving) * f;
    }
    if (pose.lean) {
      const dy = y - 1.5,
        [c, s] = pose.same.lean;
      y = 1.5 + dy * c - z * s;
      z = z * c + dy * s;
    }
    y += pose.rise;
  } else if (p.part === 'sea') y += 0.05 * Math.sin(t * 2 + Math.hypot(x, z) * 7);
  else {
    const bob = pose.same.bob;
    if (p.part === 'hydra') {
      const n = nth(pose.necks, p.ti ?? 0),
        q = f * Math.sqrt(f);
      x += n.d[0] * q + (p.hx ?? 0) * n.open;
      y += n.d[1] * q + (p.hy ?? 0) * n.open + bob;
      z += n.d[2] * q + (p.hz ?? 0) * n.open;
    } else if (p.part === 'paw') {
      const dy = y - SHOULDER[1],
        dz = z - SHOULDER[2],
        [c, s] = pose.same.paw;
      y = SHOULDER[1] + dy * c + dz * s - 0.42 * pose.slam * f + bob;
      z = SHOULDER[2] + dz * c - dy * s;
    } else if (p.part === 'stand') {
      const k = p.ti ?? 0,
        a = pose.walk + k * 2.1;
      z += Math.sin(a) * 0.28 * f * pose.moving;
      y += Math.max(0, Math.cos(a)) * 0.18 * f * pose.moving + bob * (1 - f);
      // 突進の前：右の後ろ足で床をかく
      if (k === 1) {
        z -= Math.max(0, Math.sin(t * 9)) * 0.32 * f * pose.scrape;
        y += Math.max(0, Math.cos(t * 9)) * 0.14 * f * pose.scrape;
      }
    } else if (p.part === 'lash') {
      x += 0.12 * Math.sin(t * 1.4 - f * 3 + ph) * f;
      y += (0.05 * Math.sin(t * 1.1 - f * 2) + 1.5 * pose.tail * f) * f;
      z -= 0.3 * pose.tail * f;
    } else y += bob + 0.012 * Math.sin(t * 1.6 + ph) * Math.max(0, y - 1);
    y *= 1 - 0.17 * pose.crouch;
  }
  out[0] = x;
  out[1] = y;
  out[2] = z;
}
/** 口の中の点の明るさに掛ける倍率（炎を溜めている時に光る） */
export const mawGlow = (p: Glyph, pose: Pose): number => (p.gl && pose.form === 'beast' ? 1 + 1.6 * nth(pose.necks, p.ti ?? 0).glow : 1);
/** 向き n を持つ点の、目への向き加減（1 で真正面、0 で縁、負で裏）。(ex, ey, ez) は点から目への向き */
export const toward = (n: Vec3, ex: number, ey: number, ez: number): number =>
  (n[0] * ex + n[1] * ey + n[2] * ez) / (Math.sqrt(ex * ex + ey * ey + ez * ez) || 1);
/** これより裏を向いた点は置かない・これより縁に近い点は縁の文字で描く */
export const HIDDEN = 0.02,
  RIM = 0.17;

// ---- 変身 ----
/**
 * 獣の点ごとの、変身の時に飛んでくる元の点（王の形の番号）。六本の首は対応する羽から（付け根どうし・先どうしが組になる）、胸の剣は王の剣から。
 * ほかは -1（海から上がる）。1つの元の点から何本も出る時、2つ目からは -2 - 番号（動き出すまで描かない）
 */
export function morphPairs(king: Body, beast: Body): Int32Array {
  // 変身が始まる一歩で両方の姿を扱う。各点は一度だけ見て、対応する部位の中で付け根から順に並べる。
  type Point = [distance: number, index: number];
  const out = new Int32Array(beast.length).fill(-1);
  const wings = WING_OF.map((): Point[] => []),
    necks = WING_OF.map((): Point[] => []),
    sword: Point[] = [],
    blade: Point[] = [];
  king.forEach((p, i) => {
    if (p.part === 'sword') sword.push([p.y, i]);
    if (p.part !== 'feather') return;
    const k = WING_OF.findIndex(([sd, ti]) => p.sd === sd && p.ti === ti);
    wings[k]?.push([Math.hypot(p.x - (p.cx ?? 0), p.y - (p.cy ?? 0)), i]);
  });
  beast.forEach((p, i) => {
    if (p.part === 'blade') blade.push([p.z, i]);
    if (p.part !== 'hydra' || p.ti === undefined) return;
    const neck = necks[p.ti];
    if (!neck) return; // 中央の首は海から出る
    const o = nth(nth(NECKS, p.ti).P, 4);
    neck.push([p.fh === 1 ? 1 + Math.hypot(p.x - o[0], p.y - o[1], p.z - o[2]) : (p.fh ?? 0), i]);
  });
  const order = (a: Point, b: Point): number => a[0] - b[0] || a[1] - b[1];
  const pair = (from: Point[], to: Point[]): void => {
    if (!from.length) return;
    from.sort(order);
    let last = -1;
    to.sort(order).forEach(([, i], n) => {
      const [, j] = nth(from, Math.floor((n / to.length) * from.length));
      out[i] = j === last ? -2 - j : j;
      last = j;
    });
  };
  wings.forEach((wing, k) => pair(wing, nth(necks, k)));
  pair(sword, blade);

  return out;
}
/** 変身の間の、点の動き方の決まり（f は変身の進み 0 から 1）：動き終わった度合いを返す */
export const morphEase = (p: Glyph, f: number): number =>
  p.part === 'hydra'
    ? p.ti === BIG
      ? smooth((f - 0.56) / 0.38)
      : smooth((f - 0.03 - 0.075 * (p.ti ?? 0) - 0.06 * (p.fh ?? 0)) / 0.36)
    : p.part === 'blade'
      ? smooth((f - 0.3) / 0.35)
      : smooth((f - 0.12) / 0.5);
/** 変身の間に、王の体が海へ沈んだ度合い */
export const morphSink = (f: number): number => smooth((f - 0.08) / 0.5);
/** 一番大きい首が、胸から伸び出す所 */
export const BIG_ROOT: Vec3 = nth(nth(NECKS, BIG).P, 0);
export const isBig = (p: Glyph): boolean => p.part === 'hydra' && p.ti === BIG;

// ---- 床に落ちる影 ----
/** 影の1点：王の向きに合わせた床の上の位置（大きさを掛ける前）・文字の向き・明るさ・目かどうか */
export type ShadePoint = [x: number, z: number, yaw: number, b: number, eye: boolean];
/**
 * 一つ目の姿の影：光の輪に照らされて前へ落ちる、七つ首の獣の形。胴から7本の首が扇に伸び、ゆっくりうねる。
 * 六本は羽の口が開くと同じ首が口を開け、真ん中の1本は王の頭の影。床は浅い角度で見るので、頭は奥行きの向きに長くする。put に点を1つずつ渡す
 */
export function beastShade(t: number, taint: number, put: (...p: ShadePoint) => void): void {
  // 胴
  for (let r = 0; r <= 4; r++)
    for (let i = 0; i < 3 + r * 5; i++) {
      const a = (i / (3 + r * 5)) * Math.PI * 2;
      put(Math.sin(a) * r * 0.16, 0.25 + Math.cos(a) * r * 0.12, a, 0.7, false);
    }
  for (let k = 0; k < 7; k++) {
    const mid = k === BIG,
      [sd, ti] = mid ? [0, 0] : nth(WING_OF, k),
      a0 = mid ? 0 : sd * (0.44 + ti * 0.44),
      L = mid ? 1.35 : 1.3 - ti * 0.05,
      gape = mid ? 0.45 : 0.25 + 0.75 * gapeOf(k, t, taint),
      g = mid ? 1.3 : 1,
      at = (f: number): readonly [number, number, number] => {
        const a = a0 + 0.2 * Math.sin(f * 4.6 - t * 0.8 + k * 1.7) * f;
        return [Math.sin(a) * (0.4 + L * f) * 1.3, Math.cos(a) * (0.4 + L * f), a];
      },
      n = Math.round(L / 0.1);
    for (let i = 0; i <= n; i++) {
      const f = i / n,
        [x, z, a] = at(f),
        w = 0.1 * g * (1.5 - 0.7 * f);
      for (const q of [-1, 0, 1]) put(x + Math.cos(a) * w * q, z - Math.sin(a) * w * q, a, 0.75, false);
    }
    // 頭：塗りつぶした上下のあご・後ろへ反る角・目
    const [hx, hz, a] = at(1),
      P = (x: number, y: number): readonly [number, number] => [
        hx + (Math.sin(a) * y + Math.cos(a) * x) * g,
        hz + (Math.cos(a) * y - Math.sin(a) * x) * g,
      ];
    for (const s of [-1, 1]) {
      for (let i = 0; i <= 8; i++) {
        const f = i / 8,
          c = 0.05 + 0.36 * gape * f,
          w = 0.17 * (1 - 0.75 * f);
        for (const q of [0, 0.5, 1]) put(...P(s * (c + w * q), 0.05 + f * 0.8), a, 1.25, false);
        if (i < 7) put(...P(s * (0.18 + 0.24 * f), -0.05 - 0.45 * f), a + s * 0.5, 1.1, false);
      }
      put(...P(s * 0.13, 0.17), a, 1, true);
    }
  }
}
