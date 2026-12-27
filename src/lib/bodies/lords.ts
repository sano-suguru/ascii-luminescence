import { must, nth } from '../array.ts';
import { type Color, hsl2rgb } from '../color.ts';
import { glyphIndex } from '../glyphs.ts';
import type { History } from '../history.ts';
import { mulberry32 } from '../rng.ts';
import { pickVisual, visualRandom } from '../random.ts';
import {
  type Body,
  type BodyType,
  type Glyph,
  type SolidBodyBuilder,
  type Vec3,
  BRASS,
  BRASS_R,
  FUR,
  STONE,
  createSolidBodyBuilder,
  adder,
} from './kit.ts';
import { dragonForm } from './beasts.ts';

/** 忘れられた獣の作り（年代記の獣から決まる） */
export interface BeastSpec {
  /** 体の形：四つ足・大蛇・百足・蛾 など */
  plan: string;
  kind: string;
  glyphs: readonly string[];
  legs?: number;
  wings?: boolean;
  eyes?: number;
  core?: string;
}

/** 忘れられた獣の体の作り（年代記の獣から決まる。図鑑の見本も同じ形） */
export interface BeastBody extends BeastSpec {
  legs: number;
  wings: boolean;
  eyes: number;
  /** 燃える鱗の・影を喰らう・歌う */
  fire: boolean;
  shadow: boolean;
  sing: boolean;
}

/** 忘れられた獣（古い形） */
export function beastForm(spec: BeastSpec): Body {
  const pts: Body = [],
    add = adder(pts);
  const B = spec.glyphs,
    fib = (n: number, r: number, cx: number, cy: number, cz: number, set: readonly string[], s: number, b: number, part: string) => {
      for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n,
          rr = Math.sqrt(1 - y * y),
          a = i * 2.39996;
        add(cx + Math.cos(a) * rr * r, cy + y * r, cz + Math.sin(a) * rr * r, pickVisual(set), s, b, part);
      }
    };
  let head: Vec3 = [0, 0.8, 0.7];
  if (spec.plan === 'quad') {
    for (let k = 0; k < 8; k++) {
      const z = -0.45 + k * 0.13;
      for (let j = 0; j < 7; j++) {
        const a = (j / 7) * Math.PI * 2;
        add(Math.cos(a) * 0.2, 0.55 + Math.sin(a) * 0.15, z, pickVisual(B), 0.14, 1.0, 'body');
      }
    }
    if (spec.kind === '竜') {
      for (let k = 0; k < 4; k++) add(0, 0.68 + k * 0.1, 0.5 + k * 0.07, pickVisual(B), 0.13, 1.0, 'head');
      head = [0, 1.08, 0.8];
    }
    fib(8, 0.15, head[0], head[1], head[2], B, 0.13, 1.3, 'head');
    const lz = spec.legs === 6 ? [0.38, 0, -0.38] : [0.36, -0.36];
    lz.forEach((z, k) => {
      for (const sx of [1, -1]) {
        const part = (k % 2 === 0) === sx > 0 ? 'legL' : 'legR';
        for (let q = 0; q < 4; q++) add(sx * 0.17, 0.42 - q * 0.13, z, pickVisual(['|', '!', '/']), 0.12, 0.9, part, 0.45, z);
      }
    });
    for (let k = 0; k < 6; k++) add(0, 0.6 - k * 0.03, -0.55 - k * 0.12, pickVisual(['~', '-', nth(B, 0)]), 0.12, 0.9, 'tail', k);
    if (spec.wings)
      for (const sd of [-1, 1])
        for (let k = 0; k < 7; k++)
          pts.push({
            x: 0,
            y: 0.85,
            z: 0.1,
            g: glyphIndex(pickVisual(['^', 'v', '/', '\\', '~'])),
            s: 0.15,
            b: 1.1,
            part: 'wing',
            ph: visualRandom() * 6.28,
            piv: 0,
            pz: 0,
            sd,
            r: 0.18 + k * 0.12,
          });
  } else if (spec.plan === 'serpent' || spec.plan === 'centipede') {
    const n = spec.plan === 'serpent' ? 18 : 14;
    for (let i = 0; i < n; i++) {
      const zc = 0.9 - i * 0.2,
        yc = 0.22 + (i < 2 ? 0.35 - i * 0.15 : 0),
        rr = 0.16 * (1 - i / (n * 1.4));
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + i * 0.4;
        add(Math.cos(a) * rr, yc + Math.sin(a) * rr, zc, pickVisual(B), 0.15, 1.0, 'seg', i);
      }
      if (spec.plan === 'centipede') for (const sd of [-1, 1]) add(sd * 0.3, 0.08, zc, sd < 0 ? '/' : '\\', 0.13, 0.9, 'seg', i);
    }
    head = [0, 0.62, 1.0];
  } else {
    for (let k = 0; k < 6; k++) add(0, -0.1 + k * 0.1, 0, pickVisual(B), 0.13, 1.1, 'body');
    head = [0, 0.55, 0.05];
    if (spec.wings)
      for (const sd of [-1, 1])
        for (const [yo, n] of [
          [0.18, 8],
          [-0.08, 6],
        ] as const)
          for (let k = 0; k < n; k++)
            pts.push({
              x: 0,
              y: yo,
              z: 0,
              g: glyphIndex(pickVisual(['^', 'v', '~', '*', 'o'])),
              s: 0.16,
              b: 1.2,
              part: 'wing',
              ph: visualRandom() * 6.28,
              piv: 0,
              pz: 0,
              sd,
              r: 0.14 + k * 0.11,
            });
  }
  add(head[0], head[1], head[2] + 0.05, spec.core || 'X', 0.42, 3.2, spec.plan === 'quad' || spec.plan === 'moth' ? 'core' : 'shead', 0);
  const eyes = spec.eyes || 2;
  for (let k = 0; k < eyes; k++) {
    // 目：2つまでは頭に、それより多ければ体のどこかの点の上に
    const onHead = k < 2 || !spec.eyes;
    const p = onHead
      ? { x: head[0] + (k % 2 ? 0.07 : -0.07), y: head[1] + 0.05, z: head[2] + 0.13 }
      : nth(pts, Math.floor(visualRandom() * pts.length));
    add(p.x, p.y + 0.05, p.z, 'o', 0.11, 3.0, onHead ? 'head' : 'body');
  }
  return pts;
}

export function golemForm(): Body {
  const L = 'Y',
    pts: Body = [],
    add = adder(pts);
  for (let a = 0; a < 3; a++)
    for (let b = 0; b < 4; b++)
      for (let c = 0; c < 2; c++) {
        if (a === 1 && b === 2 && c === 1) continue;
        add((a - 1) * 0.17, 0.92 + b * 0.15, (c - 0.5) * 0.17, (a + b + c) % 2 ? '#' : '=', 0.19, 0.85, 'body');
      }
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) add((a - 0.5) * 0.15, 1.58 + b * 0.13, 0, b ? '[' : ']', 0.17, 0.9, 'head');
  add(0.07, 1.64, 0.1, '*', 0.1, 3.0, 'head');
  add(-0.07, 1.64, 0.1, '*', 0.1, 3.0, 'head');
  for (const sd of [-1, 1]) {
    for (let k = 0; k < 4; k++) add(sd * 0.38, 1.32 - k * 0.17, 0, k === 3 ? '#' : '[', 0.2, 0.85, sd < 0 ? 'armL' : 'armR', 1.32);
    for (let k = 0; k < 4; k++) add(sd * 0.14, 0.8 - k * 0.2, 0, '#', 0.2, 0.85, sd < 0 ? 'legL' : 'legR', 0.8);
  }
  add(0, 1.24, 0.12, L, 0.36, 3.4, 'core');
  return pts;
}

/** 人型の体の割合（腰・肩・頭の高さ、頭の大きさ、前のめり、脚の太さ） */
export interface HumProp {
  hip: number;
  sh: number;
  hc: number;
  hk: number;
  lean?: number;
  legW?: number;
}
export const HUM_PROP: Record<'base' | 'small' | 'monkey' | 'snapjaw' | 'ogre', HumProp> = {
  base: { hip: 0.75, sh: 1.3, hc: 1.47, hk: 1.0 },
  small: { hip: 0.6, sh: 1.12, hc: 1.36, hk: 1.25 },
  monkey: { hip: 0.52, sh: 1.1, hc: 1.28, hk: 1.1 },
  snapjaw: { hip: 0.68, sh: 1.24, hc: 1.43, hk: 1.05, lean: 0.12 },
  ogre: { hip: 0.6, sh: 1.26, hc: 1.4, hk: 0.9, legW: 1.3 },
};
/** 見た目の名前 → HUM_PROP のどれか */
export const LOOK_PROP: Record<string, keyof typeof HUM_PROP> = {
  kobold: 'small',
  goblin: 'small',
  gnome: 'small',
  conjurer: 'small',
  monkey: 'monkey',
  snapjaw: 'snapjaw',
  ogre: 'ogre',
};

/** 深みの主の触手の通り道（制御点）と太さ。初めの4本は体のそばの触手、残りの10本は水面から出る触手 */
const krakenT: Vec3[][] = [
    [
      [-0.45, 0, 0.1],
      [-0.9, 1.2, 0.0],
      [-0.85, 2.4, -0.1],
      [-0.25, 2.95, 0.1],
      [0.12, 2.65, 0.32],
      [0.02, 2.35, 0.36],
    ],
    [
      [0.5, 0, 0.05],
      [1.0, 1.05, -0.1],
      [1.1, 2.05, -0.2],
      [0.8, 2.65, 0.0],
      [0.45, 2.55, 0.22],
      [0.55, 2.28, 0.32],
    ],
    [
      [-0.42, 0, 0.62],
      [-0.75, 0.42, 1.3],
      [-0.62, 0.95, 1.8],
      [-0.3, 1.12, 1.92],
      [-0.18, 0.88, 1.78],
    ],
    [
      [0.38, 0, 0.66],
      [0.82, 0.32, 1.22],
      [0.96, 0.78, 1.62],
      [0.7, 1.02, 1.76],
      [0.6, 0.82, 1.66],
    ],
  ],
  krakenW: number[] = [0.22, 0.22, 0.2, 0.2];
// tentacles breaking the water at different distances: some arch high, some curl in or out, a few show only their tips
for (let k = 0; k < 10; k++) {
  const a = (k / 10) * Math.PI * 2 + 0.3 * (k % 3) + 0.15,
    r = 1.35 + 0.95 * ((k * 0.618) % 1),
    tipOnly = k % 4 === 3,
    h = tipOnly ? 0.35 + 0.15 * ((k * 0.41) % 1) : 0.6 + 1.5 * ((k * 0.37 + 0.2) % 1),
    sd = k % 2 ? 1 : -1;
  const bx = Math.cos(a) * r,
    bz = Math.sin(a) * r,
    tx = -Math.sin(a) * sd,
    tz = Math.cos(a) * sd,
    ox = Math.cos(a) * (k % 3 ? 1 : -1),
    oz = Math.sin(a) * (k % 3 ? 1 : -1),
    L = tipOnly ? 0.4 : 1;
  krakenT.push([
    [bx, 0, bz],
    [bx + tx * 0.15 * L, h * 0.45, bz + tz * 0.15 * L],
    [bx + tx * 0.3 * L + ox * 0.1 * L, h * 0.9, bz + tz * 0.3 * L + oz * 0.1 * L],
    [bx + tx * 0.15 * L + ox * 0.35 * L, h, bz + tz * 0.15 * L + oz * 0.35 * L],
    [bx + ox * 0.4 * L, h * 0.78, bz + oz * 0.4 * L],
  ]);
  krakenW.push(tipOnly ? 0.09 : 0.13 + 0.04 * ((k * 0.29) % 1));
}
export const KRAKEN_T: readonly (readonly Vec3[])[] = krakenT,
  KRAKEN_W: readonly number[] = krakenW;

// 機械：小さな体でも文字の裏が抜けないように、面をひと続きの細かい文字で埋める（大きさは MACHINE_S の scale で決まる）。
// 面は暗めの真鍮にし、縁・継ぎ目・灯りだけを明るくする（小さな生き物は、描く時に明るくなるため）
const MACHINE_S = { scale: 1.4 },
  PLATE: Color = [0.62, 0.5, 0.3],
  STEEL: Color = [0.55, 0.57, 0.6];
/** 鎖のように並ぶ、水平の輪（明るい縁や継ぎ目） */
const hoop = (
  lit: SolidBodyBuilder['lit'],
  [cx, y, cz]: Vec3,
  r: number,
  n: number,
  ch: string,
  b: number,
  col: Color,
  skip?: (a: number) => boolean,
): void => {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    if (!skip?.(a)) lit(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r, ch, 0.9, b, col);
  }
};
/** 三本脚の向きと部位 */
const TRIPOD = [
  [Math.PI / 2, 'legL'],
  [(Math.PI * 7) / 6, 'legR'],
  [-Math.PI / 6, 'legL'],
] as const;

/** 清掃機：裾の広がった低い円盤に丸い屋根。継ぎ目に緑の灯り、前に吸い口と回るブラシ、後ろにごみ箱と細い旗竿 */
export function cleanerForm(ty: BodyType): Body {
  const { S, pts, lit, stroke, ell, tube, box } = createSolidBodyBuilder(MACHINE_S),
    C = ty.col;
  // 裾と屋根
  tube([0, 0.07, 0], [0, 0.22, 0], 0.54, 0.5, BRASS_R, PLATE);
  ell(
    [0, 0.24, 0],
    0.49,
    0.25,
    0.49,
    BRASS_R,
    () => PLATE,
    'body',
    null,
    (_x, ny) => ny < 0.12,
  );
  hoop(lit, [0, 0.06, 0], 0.55, 24, '=', 1.1, BRASS);
  hoop(lit, [0, 0.25, 0], 0.53, 20, '-', 1.7, C);
  // 屋根の上の小さな台と、前を向いた目
  tube([0, 0.46, 0.05], [0, 0.56, 0.05], 0.12, 0.1, BRASS_R, BRASS);
  lit(0, 0.53, 0.18, 'o', 1.2, 2.8, C, 'eye');
  // 吸い口：前の裾に、暗い横長の口と明るい縁
  for (let k = -3; k <= 3; k++) {
    lit(k * 0.075, 0.2, 0.55, '=', 0.9, 1.3, BRASS);
    lit(k * 0.075, 0.1, 0.57, '|', 0.8, 1.1, C);
  }
  // 前の左右で回るブラシ
  for (const sd of [1, -1])
    for (let k = 0; k < 9; k++)
      lit(0, 0.04, 0, k % 3 ? 'x' : '*', 0.9, 1.2, [0.9, 0.9, 0.85], 'spin', {
        cx: sd * 0.36,
        cz: 0.42,
        r: 0.06 + Math.floor(k / 3) * 0.06,
        sp: 7 * sd,
        ph: k * 2.1,
      });
  // 後ろのごみ箱と旗竿
  box([0, 0.36, -0.42], 0.2, 0.14, 0.12, STONE, STEEL);
  stroke([0.17, 0.5, -0.46], [0.17, 0.78, -0.46], BRASS, 1, 0.8, 'body', {}, S * 0.6);
  lit(0.17, 0.82, -0.46, '*', 0.9, 2, C);
  return pts;
}
/** 修復機：丸い胴に横長ののぞき窓、太い三本脚、道具を持つ4本の腕、背中に道具箱 */
export function repairerForm(ty: BodyType): Body {
  const { pts, lit, ell, tube, box } = createSolidBodyBuilder(MACHINE_S),
    C = ty.col,
    TOOL: Color = [0.6, 0.62, 0.62];
  ell([0, 0.78, 0], 0.36, 0.33, 0.34, BRASS_R, () => PLATE);
  hoop(lit, [0, 0.66, 0], 0.36, 18, '-', 1.3, C, (a) => Math.sin(a) < -0.8);
  // のぞき窓：上下の縁と、中で光る目
  for (let k = -3; k <= 3; k++) {
    const z = 0.36 - k * k * 0.012;
    lit(k * 0.075, 0.95, z - 0.03, '=', 0.9, 1.3, BRASS);
    if (Math.abs(k) < 3) lit(k * 0.075, 0.86, z + 0.01, '=', 1, 1.9, C, 'eye');
    lit(k * 0.075, 0.77, z, '=', 0.9, 1.3, BRASS);
  }
  // 頭の上の回転灯
  tube([0, 1.08, 0], [0, 1.16, 0], 0.07, 0.05, BRASS_R, BRASS);
  lit(0, 1.2, 0, 'o', 1, 1.9, C);
  // 脚：腰から外へ張り、ひざで折れて、丸い足先
  for (const [a, part] of TRIPOD) {
    const cx = Math.cos(a),
      cz = Math.sin(a),
      ex = { piv: 0.55, pz: cz * 0.18 };
    tube([cx * 0.18, 0.55, cz * 0.18], [cx * 0.36, 0.33, cz * 0.36], 0.065, 0.055, BRASS_R, PLATE, part, ex);
    tube([cx * 0.36, 0.33, cz * 0.36], [cx * 0.4, 0.06, cz * 0.4], 0.05, 0.075, BRASS_R, BRASS, part, ex);
  }
  // 腕：肩から外へ、ひじで前へ。先に、かなづち・レンチ・ドリル・やすり
  const arms = [
    [1, 0.9, 'armR'],
    [1, 0.64, 'armR'],
    [-1, 0.9, 'armL'],
    [-1, 0.64, 'armL'],
  ] as const;
  arms.forEach(([sd, y, part], j) => {
    const ex = { piv: y },
      el: Vec3 = [sd * 0.56, y + 0.03, 0.14],
      tp: Vec3 = [sd * 0.46, y - 0.08, 0.44];
    tube([sd * 0.32, y, 0.04], el, 0.05, 0.04, BRASS_R, PLATE, part, ex);
    tube(el, tp, 0.045, 0.035, BRASS_R, BRASS, part, ex);
    const z = tp[2] + 0.07;
    if (j === 0)
      for (let k = -1; k <= 1; k++) for (const dy of [0.05, -0.02]) lit(tp[0], tp[1] + dy, z + k * 0.05, '#', 1, 1.3, TOOL, part, ex);
    if (j === 1)
      for (const [dy, g] of [
        [0.06, '/'],
        [0, 'o'],
        [-0.06, '\\'],
      ] as const)
        lit(tp[0], tp[1] + dy, z + 0.03, g, 1, 1.4, TOOL, part, ex);
    if (j === 2) for (let k = 0; k < 4; k++) lit(tp[0], tp[1], z + k * 0.05, k === 3 ? '>' : '%', 1.1 - k * 0.15, 1.3, TOOL, part, ex);
    if (j === 3) for (let k = 0; k < 4; k++) lit(tp[0], tp[1], z + k * 0.05, '=', 1, 1.3, TOOL, part, ex);
  });
  // 背中の道具箱と、ふたの留め金
  box([0, 0.86, -0.42], 0.24, 0.2, 0.1, STONE, STEEL);
  for (const sd of [-1, 1]) lit(sd * 0.12, 0.92, -0.54, '=', 1, 1.5, BRASS);
  return pts;
}
/** 監視機：長い三脚の上の、横長のカメラ。前に絞りの羽根と赤い単眼、上に庇、後ろに放熱板と耳のような受信機 */
export function watcherForm(ty: BodyType): Body {
  const { S, pts, lit, ell, tube } = createSolidBodyBuilder(MACHINE_S),
    C = ty.col,
    Y = 1.62;
  for (const [a, part] of TRIPOD) {
    const cx = Math.cos(a),
      cz = Math.sin(a),
      ex = { piv: 1.3, pz: 0 };
    tube([cx * 0.08, 1.28, cz * 0.08], [cx * 0.32, 0.75, cz * 0.32], 0.055, 0.045, BRASS_R, PLATE, part, ex);
    ell([cx * 0.32, 0.75, cz * 0.32], 0.07, 0.07, 0.07, BRASS_R, () => BRASS, part, S * 0.7);
    tube([cx * 0.32, 0.75, cz * 0.32], [cx * 0.55, 0.05, cz * 0.55], 0.045, 0.03, BRASS_R, PLATE, part, ex);
  }
  for (const p of pts) if (p.part !== 'body') p.piv = 1.3;
  // 首と、首の輪
  tube([0, 1.24, 0], [0, 1.4, 0], 0.13, 0.1, BRASS_R, PLATE);
  hoop(lit, [0, 1.3, 0], 0.17, 10, '=', 1.2, BRASS);
  // 胴：前後に長い筒。後ろは丸くふさぐ
  tube([0, Y, -0.24], [0, Y, 0.24], 0.23, 0.26, BRASS_R, PLATE);
  ell(
    [0, Y, -0.24],
    0.23,
    0.23,
    0.12,
    BRASS_R,
    () => PLATE,
    'body',
    null,
    (_x, _y, nz) => nz > -0.2,
  );
  // 筒の口：明るい縁と庇
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    lit(Math.cos(a) * 0.27, Y + Math.sin(a) * 0.27, 0.27, Math.abs(Math.cos(a)) > 0.7 ? '|' : '=', 0.9, 1.3, BRASS);
    if (Math.sin(a) > 0.3) lit(Math.cos(a) * 0.28, Y + Math.sin(a) * 0.28, 0.36, '=', 0.9, 1.1, BRASS);
  }
  // 口の奥の面（目の後ろが抜けないように）と、絞りの羽根
  for (const [r, n] of [
    [0.21, 14],
    [0.12, 8],
  ] as const)
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      lit(Math.cos(a) * r, Y + Math.sin(a) * r, 0.2, a < Math.PI ? '<' : '>', 0.9, 0.9, [0.6, 0.3, 0.26]);
    }
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    lit(Math.cos(a) * 0.15, Y + Math.sin(a) * 0.15, 0.28, a < Math.PI ? '<' : '>', 0.9, 1.4, [0.8, 0.55, 0.45], 'ap', { cx: 0, cy: Y });
  }
  lit(0, Y, 0.31, '@', 1.7, 3.4, C, 'eye');
  // 左右の受信機
  for (const sd of [-1, 1]) {
    ell([sd * 0.27, Y + 0.04, -0.08], 0.05, 0.11, 0.11, STONE, () => STEEL, 'body', S * 0.7);
    lit(sd * 0.34, Y + 0.04, -0.08, 'o', 0.8, 1.5, C);
  }
  return pts;
}

// ---- 忘れられた獣
/** 獣の大きさ（獣の大きさで、文字が約 0.3 m になる） */
export const BEAST_S = { scale: 2.35 };
/** 獣の体の色から、飾りの色（補色寄り）を作る */
export function beastAcc(col: Color): Color {
  return [Math.min(1, col[2] * 0.9 + 0.25), Math.min(1, col[0] * 0.9 + 0.15), Math.min(1, col[1] * 0.9 + 0.2)];
}
/** 眠っている獣の形（体を低く、脚を畳み、翼を閉じる） */
export function beastSleep(form: readonly Glyph[], ty: { spec?: { plan: string } | undefined }): Glyph[] {
  const out: Glyph[] = [];
  for (const p of form) {
    const q = { ...p };
    if (must(ty.spec, '獣の体の作り spec').plan === 'moth') {
      if (p.part === 'wing') q.r = (p.r || 0) * 0.35;
    } else if (must(ty.spec, '獣の体の作り spec').plan !== 'serpent') {
      if (p.part === 'legL' || p.part === 'legR') {
        q.y = p.y * 0.35;
        q.piv = (p.piv || 0) * 0.35;
        q.part = 'body';
      } else if (p.part === 'head') {
        q.y = Math.max(0.08, p.y * 0.38);
        q.z = p.z * 0.95;
      } else if (p.part === 'wing') {
        q.r = (p.r || 0) * 0.4;
        q.y = (p.y || 0) * 0.6;
      } else q.y = p.y * 0.6;
    }
    out.push(q);
  }
  return out;
}

/**
 * 忘れられた獣の形：年代記から決まる体の作り spec（獣・竜・大蛇・蛾・百足）の上に、特徴
 * （六本脚の・翼なき・千の眼を持つ・燃える鱗の・影を喰らう・歌う）を重ねる。体の色と、飾りの色（beastAcc）
 */
export function beastForm2(ty: { col: Color; spec?: BeastBody | undefined }): Body {
  const spec = must(ty.spec, '忘れられた獣の体の作り spec'),
    C = ty.col,
    A = beastAcc(C),
    H = createSolidBodyBuilder(BEAST_S),
    { S, pts, lit, stroke, ell, tube } = H;
  const R = ['.', ':', ...spec.glyphs.slice(0, 2), '#'],
    BONE: Color = [0.9, 0.86, 0.76],
    EYE: Color = [1, 0.85, 0.35];
  const belly = (_ox: number, oy: number): Color => (oy < -0.5 ? A : C),
    belly4 = (_ox: number, oy: number): Color => (oy < -0.4 ? A : C);
  if (spec.kind === '竜') {
    const d = dragonForm({ ...ty, scale: 2.35 });
    for (const p of d) {
      if (!p.col || p.col === ty.col) p.col = C;
    }
    pts.push(...d);
  } else if (spec.plan === 'quad') {
    tube([0, 0.5, -0.5], [0, 0.7, 0.35], 0.24, 0.3, R, belly, 'body', undefined, 0.2);
    ell([0, 0.95, 0.22], 0.24, 0.18, 0.24, R, () => C, 'body');
    for (let z = -0.45; z <= 0.42; z += 0.13)
      for (const x of [-0.14, 0, 0.14]) {
        const top = 0.5 + (0.2 * (z + 0.5)) / 0.85 + (Math.abs(z - 0.22) < 0.2 ? 0.38 : 0.28);
        lit(x, top, z, '#', 1.05, 1.4, A, 'body');
        lit(x, top + 0.07, z - 0.02, '^', 1, 1.6, A, 'body');
      }
    const legs: readonly (readonly [number, number])[] =
      spec.legs === 6
        ? [
            [0.34, 0.62],
            [-0.05, 0.58],
            [-0.45, 0.55],
          ]
        : [
            [0.34, 0.62],
            [-0.45, 0.55],
          ];
    legs.forEach(([z, top], k) => {
      for (const sd of [-1, 1]) {
        const part = (k % 2 === 0) === sd > 0 ? 'legL' : 'legR',
          ex = { piv: top, pz: z };
        tube([sd * 0.24, top, z], [sd * 0.3, 0.22, z + 0.06], 0.11, 0.08, R, C, part, ex, 0.2);
        tube([sd * 0.3, 0.22, z + 0.06], [sd * 0.3, 0.03, z + 0.1], 0.08, 0.07, R, C, part, ex);
        for (let c = 0; c < 3; c++) lit(sd * 0.3 + (c - 1) * 0.05, 0.01, z + 0.18, 'v', 0.9, 1.5, BONE, part, ex);
      }
    });
    ell([0, 0.56, 0.78], 0.18, 0.15, 0.2, R, (_nx, ny) => (ny < -0.4 ? A : C), 'head');
    for (const sd of [-1, 1]) {
      lit(sd * 0.08, 0.6, 0.95, '*', 1, 3.4, EYE, 'head');
      stroke([sd * 0.12, 0.66, 0.8], [sd * 0.3, 0.84, 0.62], BONE, 1.6, 1, 'head');
      stroke([sd * 0.3, 0.84, 0.62], [sd * 0.36, 0.8, 0.42], BONE, 1.6, 1, 'head');
      lit(sd * 0.07, 0.42, 0.95, '^', 1, 2.2, BONE, 'head');
    }
    tube([0, 0.5, -0.55], [0, 0.28, -1.0], 0.14, 0.05, R, C, 'tail', { piv: 1 });
  } else if (spec.plan === 'serpent') {
    const coil: Vec3[] = [];
    for (let t = 0; t <= 1; t += 0.04) {
      const a = t * Math.PI * 2 * 2.2,
        r = 0.85 - 0.45 * t;
      coil.push([Math.cos(a) * r, 0.18 + 0.3 * t, Math.sin(a) * r]);
    }
    for (let i = 0; i < coil.length - 1; i++) tube(nth(coil, i), nth(coil, i + 1), 0.22, 0.22, R, belly4, 'body');
    const e = nth(coil, coil.length - 1),
      neck: Vec3[] = [e, [e[0] * 0.5, 0.8, e[2] * 0.5 + 0.15], [0, 1.15, 0.45], [0, 1.2, 0.75]];
    for (let i = 0; i < neck.length - 1; i++) tube(nth(neck, i), nth(neck, i + 1), 0.2 - i * 0.03, 0.18 - i * 0.03, R, belly4, 'head');
    ell([0, 1.2, 0.88], 0.14, 0.11, 0.2, R, () => C, 'head');
    for (const sd of [-1, 1]) lit(sd * 0.07, 1.25, 1.02, '*', 1, 3.4, EYE, 'head');
    for (let k = 0; k < 6; k++) stroke([0, 1.3 - k * 0.03, 0.85 - k * 0.1], [0, 1.5 - k * 0.05, 0.75 - k * 0.12], A, 1.8, 1, 'head');
    for (let i = 2; i < coil.length; i += 2) {
      const p = nth(coil, i);
      stroke([p[0], p[1] + 0.2, p[2]], [p[0], p[1] + 0.34, p[2]], A, 1.4, 0.9, 'body');
    }
  } else if (spec.plan === 'moth') {
    ell([0, 0, 0.1], 0.18, 0.17, 0.2, FUR, () => C, 'body');
    ell([0, -0.04, -0.4], 0.15, 0.14, 0.36, FUR, (_nx, _ny, nz) => (Math.sin(nz * 12) > 0.3 ? A : C), 'body');
    ell([0, 0.02, 0.36], 0.12, 0.11, 0.11, FUR, () => C, 'head');
    for (const sd of [-1, 1]) {
      lit(sd * 0.07, 0.05, 0.44, '@', 1.3, 3.6, EYE, 'head');
      let pv: Vec3 = [sd * 0.05, 0.12, 0.42];
      for (let k = 1; k <= 6; k++) {
        const nx: Vec3 = [sd * (0.05 + k * 0.06), 0.12 + k * 0.07, 0.42 + k * 0.04];
        stroke(pv, nx, A, 1.4, 0.85, 'head');
        lit(nx[0] + sd * 0.04, nx[1] - 0.02, nx[2], '-', 0.7, 1.2, A, 'head');
        pv = nx;
      }
    }
    for (const sd of [-1, 1])
      for (let l = 0; l < 3; l++) stroke([sd * 0.1, -0.12, 0.15 - l * 0.1], [sd * 0.2, -0.4, 0.2 - l * 0.12], C, 1.0, 0.85, 'body');
    for (const sd of [-1, 1])
      for (const [z0, rmax] of [
        [0.08, 1.35],
        [-0.22, 0.95],
      ] as const)
        for (let r = 0.2; r <= rmax; r += S * 1.0)
          for (let dz = -0.32; dz <= 0.32; dz += S * 1.0) {
            const f = r / rmax,
              edge = Math.abs(dz) > 0.3 * (1 - f * 0.35);
            if (Math.abs(dz) > 0.34 * (1 - f * 0.35)) continue;
            const spot = Math.hypot(r - rmax * 0.6, dz) < 0.12,
              ch = spot ? (Math.hypot(r - rmax * 0.6, dz) < 0.05 ? '@' : 'O') : edge ? '~' : pickVisual(['%', ':', '.']);
            lit(0, 0.04 + dz * 0.2, z0 + dz, ch, 1, spot ? 2.6 : edge ? 1.4 : 0.95, spot ? A : edge ? A : C, 'wing', { sd, r });
          }
  } else if (spec.plan === 'centipede') {
    const segs = 14;
    for (let i = 0; i < segs; i++) {
      const f = i / (segs - 1),
        z = 0.9 - f * 2.4,
        y = f < 0.25 ? 0.9 - f * 2.6 : 0.26,
        c = [0, y, z] as const;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI,
          x = Math.cos(a) * 0.22,
          yy = Math.sin(a) * 0.16;
        lit(
          c[0] + x,
          c[1] + yy,
          c[2],
          k === 0 || k === 11 ? '=' : pickVisual(['#', '%', '=']),
          1,
          1.0 + 0.4 * Math.sin(a),
          k === 0 || k === 11 ? A : C,
          'seg',
          { piv: i },
        );
      }
      // 節と節の間の、少し低い継ぎ目（節だけだと間が空いて、体の地を敷けない。頭へ上る急な所は、間が広いので3本）
      const n = i === segs - 1 ? 0 : f < 0.25 ? 3 : 1;
      for (let q = 1; q <= n; q++) {
        const f2 = (i + q / (n + 1)) / (segs - 1),
          y2 = f2 < 0.25 ? 0.9 - f2 * 2.6 : 0.26;
        for (let k = 0; k < 9; k++) {
          const a = ((k + 0.5) / 9) * Math.PI;
          lit(Math.cos(a) * 0.2, y2 + Math.sin(a) * 0.14, 0.9 - f2 * 2.4, k % 2 ? ':' : '=', 1, 0.75, C, 'seg', { piv: i + q / (n + 1) });
        }
      }
      for (const sd of [-1, 1]) {
        const part = (i % 2 === 0) === sd > 0 ? 'legL' : 'legR',
          top = c[1];
        stroke([sd * 0.22, top, z], [sd * 0.42, top + 0.1, z + 0.04], C, 1.1, 0.9, part, { piv: top, pz: z });
        stroke([sd * 0.42, top + 0.1, z + 0.04], [sd * 0.5, 0.02, z + 0.08], C, 1.1, 0.9, part, { piv: top, pz: z });
      }
    }
    const hd: Vec3 = [0, 0.98, 1.0];
    ell(hd, 0.15, 0.12, 0.14, R, () => C, 'head');
    for (const sd of [-1, 1]) {
      lit(sd * 0.07, 1.02, 1.12, '*', 1, 3.2, EYE, 'head');
      stroke([sd * 0.08, 0.92, 1.12], [sd * 0.16, 0.86, 1.3], A, 1.8, 1, 'head');
      stroke([sd * 0.16, 0.86, 1.3], [sd * 0.06, 0.84, 1.4], A, 1.8, 1, 'head');
      let pv: Vec3 = [sd * 0.06, 1.08, 1.1];
      for (let k = 1; k <= 6; k++) {
        const nx: Vec3 = [sd * (0.06 + k * 0.05), 1.08 + k * 0.08, 1.1 + k * 0.07];
        stroke(pv, nx, A, 1.3, 0.85, 'head');
        pv = nx;
      }
    }
  }
  // 体の上の特徴
  if (!spec.wings) for (let i = pts.length - 1; i >= 0; i--) if (pts[i]?.part === 'wing' && spec.plan !== 'moth') pts.splice(i, 1);
  const bodyPts = pts.filter((p) => p.part !== 'wing');
  if (spec.eyes > 0)
    for (let k = 0; k < 32; k++) {
      const p = nth(bodyPts, Math.floor(visualRandom() * bodyPts.length));
      lit(p.x * 1.02, p.y + 0.01, p.z * 1.02, visualRandom() < 0.5 ? 'o' : '*', 0.9, 3.2, [1, 0.9, 0.4], p.part, {
        piv: p.piv,
        pz: p.pz,
        ti: p.ti,
      });
    }
  if (spec.fire) {
    for (let k = 0; k < 50; k++) {
      const p = nth(bodyPts, Math.floor(visualRandom() * bodyPts.length));
      p.col = [1, 0.4, 0.12];
      p.g = glyphIndex(pickVisual(['/', '\\']));
      p.b = 2.4;
    }
    const tops = bodyPts
      .slice()
      .sort((a, b) => b.y - a.y)
      .slice(0, 14);
    for (const p of tops)
      for (let q = 0; q < 3; q++) {
        const f = q / 2;
        lit(p.x, p.y + 0.06 + f * 0.14, p.z, '^', 1 - f * 0.3, 2.2 + 1.2 * f, [1, 0.3 + 0.55 * f, 0.08 + 0.4 * f], 'flame', { fh: f });
      }
  }
  if (spec.shadow) {
    for (const p of pts) {
      if (p.col === EYE) continue;
      if (visualRandom() < 0.22) {
        p.col = [0.88, 0.84, 1.0];
        p.b = 2.2;
      } else {
        p.col = [0.24, 0.17, 0.38];
        p.b *= 0.6;
      }
    }
  }
  if (spec.sing) {
    const tops = bodyPts
      .slice()
      .sort((a, b) => b.y - a.y)
      .slice(0, 7);
    for (const p of tops) {
      for (let q = 0; q < 3; q++) {
        const dx = (q - 1) * 0.06;
        for (let j = 1; j <= 3; j++) lit(p.x + (dx * j) / 3, p.y + j * 0.07, p.z, j === 3 ? '*' : '|', 1, 2.4, [0.6, 0.95, 1.0], 'pulse');
      }
    }
  }
  pts.noExtra = true;
  return pts;
}

/** 図鑑の見本の忘れられた獣（開発用。5つの体の作りと特徴を1つずつ） */
export function beastSamples(): {
  seed: number;
  name: string;
  col: Color;
  spec: BeastBody;
  lore: string;
  scale: number;
  fl: number;
  flier: boolean;
}[] {
  const K = [
    ['獣', '六本脚の', 'quad'],
    ['竜', '燃える鱗の', 'quad'],
    ['大蛇', '千の眼を持つ', 'serpent'],
    ['蛾', '歌う', 'moth'],
    ['百足', '影を喰らう', 'centipede'],
  ] as const;
  const GLYPHS = [
    ['#', '%', '&'],
    ['=', '~', 'x'],
    ['%', '*', '#'],
    ['&', '8', '%'],
    ['#', '=', '%'],
  ] as const;
  return K.map(([kind, feat, plan], i) => ({
    seed: -1 - i,
    name: `${feat}${kind}（見本）`,
    col: feat === '燃える鱗の' ? [1.0, 0.42, 0.14] : feat === '影を喰らう' ? [0.5, 0.32, 0.8] : hsl2rgb(i * 0.21 + 0.05, 0.75, 0.6),
    spec: {
      plan,
      kind,
      legs: feat === '六本脚の' ? 6 : 4,
      wings: kind === '竜' || kind === '蛾',
      eyes: feat === '千の眼を持つ' ? 26 : 0,
      fire: feat === '燃える鱗の',
      shadow: feat === '影を喰らう',
      sing: feat === '歌う',
      glyphs: [...nth(GLYPHS, i)],
    },
    lore: '開発用の見本。探索で出会った獣は、名前と年代記の一節とともにここへ記される。',
    scale: plan === 'moth' ? 3.0 : 3.6,
    fl: plan === 'moth' ? 2.4 : 0,
    flier: plan === 'moth',
  }));
}

/**
 * 忘れられた獣の種類（生き物の表の X）。年代記の獣（H.beastSpec）から、体の形・色・言い伝えを決める。
 * 色の乱数は探索のシード runSeed で決まる（迷宮の乱数は使わない）
 */
export function makeBeastType(H: History, runSeed: number) {
  const sp = H.beastSpec,
    rnd = mulberry32((runSeed ^ 0x1234567) >>> 0);
  const PLANS: Record<string, string> = { 獣: 'quad', 竜: 'quad', 大蛇: 'serpent', 蛾: 'moth', 百足: 'centipede' };
  const plan = PLANS[sp.kind] || 'quad';
  const spec = {
    plan,
    kind: sp.kind,
    legs: sp.feat === '六本脚の' ? 6 : 4,
    wings: (sp.kind === '竜' || sp.kind === '蛾') && sp.feat !== '翼なき',
    eyes: sp.feat === '千の眼を持つ' ? 26 : 0,
    fire: sp.feat === '燃える鱗の',
    shadow: sp.feat === '影を喰らう',
    sing: sp.feat === '歌う',
    glyphs: nth(
      [
        ['#', '%', '&'],
        ['=', '~', 'x'],
        ['%', '*', '#'],
        ['&', '8', '%'],
      ],
      Math.floor(rnd() * 4),
    ),
  };
  const col: Color = spec.fire ? [1.0, 0.42, 0.14] : spec.shadow ? [0.5, 0.32, 0.8] : hsl2rgb(rnd(), 0.75, 0.6);
  const lore = (H.events.find((e) => e.art === 'serpent') || { text: undefined }).text || `その名は、年代記の隅にだけ記されている。`;
  return {
    ch: 'X',
    name: H.beast,
    col,
    form: 'beast',
    spec,
    lore,
    scale: plan === 'moth' ? 3.0 : 3.6,
    speed: plan === 'moth' ? 1.0 : 0.55,
    fl: plan === 'moth' ? 2.4 : 0,
    light: 9,
    trail: spec.fire ? 8 : 3,
    flier: plan === 'moth',
    beast: true,
    solid: true,
    verb: '洞窟の奥で、身じろぎもせずに眠っている',
  };
}
