import { nth } from '../array.ts';
import type { Color } from '../color.ts';
import { pickVisual, visualRandom } from '../random.ts';
import { clamp } from '../rng.ts';
import {
  type Body,
  type BodyType,
  type Extra,
  type Ramp,
  type Vec3,
  SCALE,
  BRASS,
  GOLD,
  SKINR,
  adder,
  addColoredGlyph,
  createBodyBuilder,
  createSolidBodyBuilder,
} from './kit.ts';

// ピンクゼリー：裾の広がった、しずく形のぶよぶよした体。表面は暗めにして、中に飲み込んだ物（骨・泡・核）が透けて見えるようにする。
// 輪の高さは、行の数 ROWS を決めて等しく割る（てっぺんまで届くように）。
export function jellyForm(ty: BodyType): Body {
  const { S, pts, put, lit } = createBodyBuilder(ty),
    C = ty.col,
    DEEP: Color = [C[0] * 0.75, C[1] * 0.45, C[2] * 0.7],
    GEL: Ramp = ['.', '.', ':', 'o', 'o'],
    H = 0.78,
    // 大きさ（1.35 倍）と揺れ（1.07 倍）を掛けても、一番外が 0.8 ほどに収まる大きさ（1マスは 2 で、真ん中から壁まで 1。越えると壁に沈む）
    R = 0.48,
    ROWS = 8,
    // 高さ y の輪の半径（下ほど裾が広がり、上はすぼまって先が少し後ろへ垂れる）
    rad = (y: number): number => {
      const t = y / H;
      return R * Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.4))) * (1 + 0.1 * Math.pow(1 - t, 5));
    },
    lean = (y: number): number => -0.07 * Math.pow(y / H, 3),
    // 角度 a・高さ y の表面の位置（横 x と奥行き z）。輪をゆるく波打たせて、こぶのある柔らかい輪郭にする。表面に置く飾りも、この式から出す
    surf = (a: number, y: number, out = 1): [number, number] => {
      const r = rad(y) * (1 + 0.07 * Math.sin(a * 3 + y * 5)) * out;
      return [Math.cos(a) * r, Math.sin(a) * r + lean(y)];
    };
  // 表面の色は少し暗くする（明るいと中の物が透けない）
  const SKIN: Color = [C[0] * 0.9, C[1] * 0.9, C[2] * 0.9];
  for (let i = 0; i < ROWS; i++) {
    const y = 0.03 + ((H - 0.06) * i) / (ROWS - 1),
      r = rad(y),
      dr = (rad(y + 0.01) - rad(y - 0.01)) / 0.02,
      n = Math.max(3, Math.round((2 * Math.PI * r) / (S * 1.25)));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + i * 2.4,
        [x, z] = surf(a, y);
      put(x, y, z, Math.cos(a), -dr, Math.sin(a), GEL, y < 0.2 ? DEEP : SKIN, 'jel');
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
  const RB = rad(0.01) * 1.04,
    nb = Math.round((2 * Math.PI * RB) / (S * 1.25));
  for (let k = 0; k < nb; k++) {
    const a = (k / nb) * Math.PI * 2;
    lit(Math.cos(a) * RB, 0.01, Math.sin(a) * RB, pickVisual(['~', '-', '~', '.']), 0.85, 0.75, DEEP, 'jel');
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
    const y = 0.12 + visualRandom() * 0.45,
      rr = rad(y) * (0.25 + visualRandom() * 0.45),
      a = visualRandom() * Math.PI * 2;
    lit(Math.cos(a) * rr, y, Math.sin(a) * rr, pickVisual(['o', '.', 'o']), 0.6, 1.3, [1, 0.8, 0.9], 'jel');
  }
  return pts;
}

// ブロート：腐ったガスで膨らんだ袋。上は丸く張り、下はすぼまって、しわの寄ったガスの出口と、垂れ下がる短い触手になる。
// 前のふくらみに、橙の2つの目と、両の端の垂れた口がある（顔の所は皮の点を抜いて、暗い穴に見せる。明るい皮の上に暗い文字を置いても見えないため）。
// 色は、張った上の明るい黄緑から、腹の濁った黄土色へ移し、縦の6つのふくらみを1つおきに暗くする（一色だと、丸みも向きも読めないため）。
// 皮の明るさは put より柔らかく当てる（put のままだと、下半分が細かい点ばかりになり、袋に見えない）。
// 体の点・目・口・粒の位置は、どれも同じ式 surf から出す（表面からの距離を合わせるため）。
// 動き（'bloat'）は、全体がゆっくり膨らみ縮み、触手は fh（先ほど 1）に合わせて、1本ずつ（ti が触手の番号）揃って揺れる。
export function bloatForm(ty: BodyType): Body {
  const { S, pts, lit } = createBodyBuilder(ty),
    C = ty.col,
    TOP: Color = [Math.min(1, C[0] * 1.3), C[1], Math.min(1, C[2] * 1.5)],
    MID: Color = [C[0] * 0.9, C[1] * 0.9, C[2] * 0.7],
    BELLY: Color = [C[0] * 0.95, C[1] * 0.55, C[2] * 0.5],
    SEAM: Color = [C[0] * 0.35, C[1] * 0.45, C[2] * 0.3],
    MOUTH: Color = [0.62, 0.3, 0.25],
    PUS: Color = [1.0, 0.92, 0.35],
    TEND: Color = [0.62, 0.42, 0.5],
    SKIN: Ramp = ['.', 'o', 'o', 'O', '@'],
    mix = (a: Color, b: Color, f: number): Color => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f],
    // 袋の大きさ（大きさの揺れ 1.06 倍を掛けても、一番外が 0.55 ほどに収まる）
    R = 0.52,
    Y0 = -0.4,
    H = 0.86,
    LOBES = 6,
    // 輪の数（下から上までの皮の長さ 1.35 を、文字の大きさから決めた間隔で等しく割る）
    ROWS = Math.max(6, Math.round(1.35 / (S * 0.85))) + 1,
    // t（下の口 0 から てっぺん 1）・角度 a の表面の位置。下ほど細くすぼまり、横は継ぎ目の間がふくらむ
    surf = (a: number, t: number): Vec3 => {
      const s = Math.sin(Math.PI * t),
        r = (R * s * (0.55 + 0.45 * Math.sqrt(t)) + 0.07 * Math.pow(1 - t, 3)) * (1 + 0.1 * Math.cos(LOBES * (a - Math.PI / 2)) * s);
      return [Math.cos(a) * r, Y0 + (H * (1 - Math.cos(Math.PI * t))) / 2, Math.sin(a) * r];
    },
    // 表面の外向きの向き（surf を少しずらした差から出す）
    norm = (a: number, t: number): Vec3 => {
      const p = surf(a, t),
        pa = surf(a + 0.01, t),
        pt = surf(a, Math.min(0.999, t + 0.01)),
        ua = [pa[0] - p[0], pa[1] - p[1], pa[2] - p[2]],
        ut = [pt[0] - p[0], pt[1] - p[1], pt[2] - p[2]],
        n: Vec3 = [
          nth(ut, 1) * nth(ua, 2) - nth(ut, 2) * nth(ua, 1),
          nth(ut, 2) * nth(ua, 0) - nth(ut, 0) * nth(ua, 2),
          nth(ut, 0) * nth(ua, 1) - nth(ut, 1) * nth(ua, 0),
        ],
        l = Math.hypot(...n) || 1,
        sg = n[0] * p[0] + n[1] * (p[1] - Y0 - H / 2) + n[2] * p[2] < 0 ? -1 : 1;
      return [(n[0] / l) * sg, (n[1] / l) * sg, (n[2] / l) * sg];
    },
    // 表面から外へ d 離れた位置
    at = (a: number, t: number, d: number): Vec3 => {
      const p = surf(a, t),
        n = norm(a, t);
      return [p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d];
    },
    colAt = (t: number): Color => (t > 0.6 ? mix(MID, TOP, (t - 0.6) / 0.4) : mix(BELLY, MID, Math.max(0, (t - 0.2) / 0.4))),
    // 継ぎ目の角度との近さ（0 で継ぎ目の上）。前（a が 90 度）は、ふくらみの真ん中にする（顔を置くため）
    seamOff = (a: number): number => {
      const w = (Math.PI * 2) / LOBES,
        q = (((a - Math.PI / 2 - w / 2) % w) + w) % w;
      return Math.min(q, w - q);
    },
    // 顔の目と口の所（皮の点を抜いて、暗い穴に見せる）。目の高さ EYE_T・離れ EYE_A、口の高さ MOUTH_T・幅 MOUTH_A
    EYE_T = 0.68,
    EYE_A = 0.27,
    MOUTH_T = 0.5,
    MOUTH_A = 0.42,
    mouthT = (f: number): number => MOUTH_T - 0.08 * f * f,
    onFace = (a: number, t: number): boolean => {
      const da = a - Math.PI / 2 - Math.round((a - Math.PI / 2) / (Math.PI * 2)) * Math.PI * 2;
      if (Math.abs(t - EYE_T) < 0.07 && Math.abs(Math.abs(da) - EYE_A) < 0.13) return true;
      return Math.abs(da) < MOUTH_A + 0.06 && Math.abs(t - mouthT(da / MOUTH_A)) < 0.05;
    },
    // ふくらみの番号が奇数か（前のふくらみは偶数）。奇数のふくらみは暗い色にして、1つおきの縞にする（丸みと向きが読めるように）
    oddLobe = (a: number): boolean => {
      const w = (Math.PI * 2) / LOBES;
      return Math.floor(((((a - Math.PI / 2 + w / 2) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / w) % 2 === 1;
    };
  // 袋の皮。継ぎ目のすぐそばは点を置かず（溝のすき間）、ふくらみの真ん中ほど明るい色、継ぎ目に寄るほど暗い色にする
  for (let i = 0; i < ROWS; i++) {
    const t = 0.06 + (0.94 * i) / (ROWS - 1),
      p0 = surf(Math.PI / 2, t),
      n = Math.max(1, Math.round((2 * Math.PI * Math.hypot(p0[0], p0[2])) / (S * 1.05)));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + i * 0.55,
        so = seamOff(a) / (Math.PI / LOBES);
      if (i > 0 && i < ROWS - 1 && so < 0.2) continue;
      if (onFace(a, t)) continue;
      const p = surf(a, t),
        nn = norm(a, t),
        // 光は前・上・右から。張った膜で光が回り込むように、裏や下も暗くしすぎない（put より柔らかい当て方）
        d = 0.5 + 0.5 * (nn[0] * 0.42 + nn[1] * 0.72 + nn[2] * 0.55),
        li = 0.1 + 0.9 * d * d;
      lit(
        p[0],
        p[1],
        p[2],
        nth(SKIN, Math.min(SKIN.length - 1, Math.floor(li * SKIN.length))),
        1.3,
        0.35 + 0.85 * li,
        mix(SEAM, colAt(t), (oddLobe(a) ? 0.15 : 0.55) + (oddLobe(a) ? 0.4 : 0.45) * Math.min(1, so * 1.3)),
        'bloat',
      );
    }
  }
  // ガスの出口：下のすぼまった所の、しわの寄った輪
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2,
      p = at(a, 0.02, 0.01);
    lit(p[0], p[1], p[2], k % 2 ? '(' : ')', 0.9, 1.0, MOUTH, 'bloat');
  }
  // 顔：前のふくらみに、2つの目と、両の端の垂れた、歯のまばらな口
  for (const sd of [-1, 1]) {
    const e = at(Math.PI / 2 + sd * EYE_A, EYE_T, 0.01);
    lit(e[0], e[1], e[2], '@', 0.75, 1.3, [1, 0.6, 0.3], 'bloat');
  }
  for (let k = -3; k <= 3; k++) {
    const f = k / 3,
      p = at(Math.PI / 2 + f * MOUTH_A, mouthT(f), 0);
    lit(p[0], p[1], p[2], k === -3 ? '/' : k === 3 ? '\\' : '-', 0.9, 0.8, MOUTH, 'bloat');
    if (Math.abs(k) === 1) {
      const q = at(Math.PI / 2 + f * MOUTH_A, mouthT(f) + 0.03, 0.01);
      lit(q[0], q[1], q[2], 'v', 0.5, 1.1, [0.95, 0.9, 0.7], 'bloat');
    }
  }
  // 光る膿の粒：まわりに散らす（背中の粒も見えるように、明るさを決めて置く）
  for (const [a, t, sz] of [
    [0.4, 0.45, 0.7],
    [2.6, 0.5, 0.75],
    [3.6, 0.35, 0.6],
    [4.4, 0.62, 0.7],
    [5.4, 0.4, 0.65],
    [1.2, 0.3, 0.55],
    [3.1, 0.75, 0.6],
  ] as const) {
    const p = at(a, t, 0.025);
    lit(p[0], p[1], p[2], 'o', sz, 1.15, PUS, 'bloat');
  }
  // つや：上の前の右（光の来る向き）に、明るい点を小さく固める
  for (const [a, t, ch, b, sz] of [
    [0.9, 0.82, '*', 1.1, 0.7],
    [1.15, 0.86, '.', 1.0, 0.6],
    [0.7, 0.76, '.', 0.95, 0.55],
  ] as const) {
    const p = at(a, t, 0.02);
    lit(p[0], p[1], p[2], ch, sz, b, [1, 1, 0.85], 'bloat');
  }
  // 触手：腹の下から垂れる、短く細い糸。外へ開いて先が垂れる（真下へまとめると、木の幹に見える）。先ほど暗く、揺れが大きい
  for (let j = 0; j < 6; j++) {
    const a = (j / 6) * Math.PI * 2 + 0.25,
      base = at(a, 0.14, 0),
      L = 0.2 + 0.06 * (j % 3),
      NT = 4;
    for (let k = 1; k <= NT; k++) {
      const f = k / NT,
        x = base[0] * (1 + f * 0.6),
        z = base[2] * (1 + f * 0.6),
        y = base[1] - L * f;
      lit(x, y, z, k === NT ? ',' : ';', 0.75, 0.95 - 0.35 * f, TEND, 'bloat', { fh: f, ti: j });
    }
  }
  return pts;
}

// ウィル・オ・ウィスプ：宙に浮く人魂。丸く光る頭と、その後ろから上へなびいて細くなる炎の尾。
// 正面からは、玉の上に炎が立つしずく形に、横からは、尾を引く玉に見える。
// 色は、頭の水色、中の白い芯、尾の青から先の紫へ移す（一色だと形が読めないため）。点の間を空ける（詰めると、粒の山に見える）。
// 動き（'wisp'）は、点ごとの fh（尾の先ほど 1）に合わせて揺れ、進む時は後ろへなびく。
export function wispForm(ty: BodyType): Body {
  const { S, pts, lit } = createBodyBuilder({ scale: ty.scale * 1.5 }),
    C = ty.col,
    BLUE: Color = [C[0] * 0.45, C[1] * 0.5, C[2]],
    HEAD: Color = [C[0] * 0.55, C[1] * 0.95, C[2]],
    HOT: Color = [0.8, 1.0, 1.0],
    CORE: Color = [0.62, 1.0, 1.0],
    TAIL: Color = [0.6, 0.4, 1.0],
    mix = (a: Color, b: Color, f: number): Color => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f],
    HR = 0.25,
    HZ = 0.06,
    // 尾の芯の線（f が 0 で頭の後ろの表面のそば、1 で先）と、その太さ（付け根の輪を頭の中に入れると、芯の前で文字が重なる）
    spine = (f: number): Vec3 => [Math.sin(f * Math.PI * 1.4) * 0.05, 0.75 * f ** 1.3, HZ - 0.22 - 0.42 * f + 0.17 * f ** 3],
    width = (f: number): number => 0.21 * (1 - f) ** 0.9,
    wisp = (fh: number): Extra => ({ fh });
  // 頭：丸い玉の殻（水色）。上と前ほど明るく。芯と同じ fh にして、進む時に一緒に動かす。
  // 気づくと明るさが 1.7 倍まで上がるので、赤みを抜き、明るさを抑える（水色が飽和して白く見えないように）
  const HN = Math.round((4 * Math.PI * HR * HR) / (S * 1.15) ** 2);
  for (let i = 0; i < HN; i++) {
    const ny = 1 - (2 * (i + 0.5)) / HN,
      rr = Math.sqrt(1 - ny * ny),
      a = i * 2.39996,
      nx = Math.cos(a) * rr,
      nz = Math.sin(a) * rr;
    lit(nx * HR, ny * HR, HZ + nz * HR, '*', 1, 0.85 + 0.2 * ny + 0.1 * nz, mix(HEAD, HOT, 0.15 * Math.max(0, ny)), 'wisp', wisp(0.15));
  }
  // 芯：白く光る小さな玉と、そのまわり。集めて、光のにじみで玉のまわりがぼうっと光るようにする。
  // まわりの点は、間を文字の幅の3分の2ほど空け、明るさを 1.4 までにする（詰めて明るくすると、気づかれて照準を合わせた時に、白い塊になる）
  // （部位を core にすると、近づいた時に暗くなり、灰色の塊に見える。点ごとにまたたくので、集めて明るさをならす）
  lit(0, 0, HZ, '*', 1.15, 1.8, CORE, 'wisp', wisp(0.15));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.4;
    lit(Math.cos(a) * S * 0.68, Math.sin(a) * S * 0.68, HZ + 0.04 * (k % 2 ? 1 : -1), '*', 0.85, 1.4, CORE, 'wisp', wisp(0.15));
  }
  // 尾：頭の後ろから上へなびく炎。輪の数を決めて等しく割り（先まで届くように）、青から紫へ、細く暗くなる
  const defineTrait = 10;
  for (let i = 0; i <= defineTrait; i++) {
    const f = i / defineTrait,
      [cx, cy, cz] = spine(f),
      w = width(f),
      n = Math.max(1, Math.round((2 * Math.PI * w) / (S * 1.2))),
      col = mix(BLUE, TAIL, f);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + i * 0.9;
      lit(
        cx + Math.cos(a) * w,
        cy + Math.sin(a) * w * 0.6,
        cz + Math.sin(a) * w * 0.8,
        f > 0.8 ? '^' : f > 0.25 ? '~' : '*',
        1 - 0.3 * f,
        1.35 - 0.45 * f,
        col,
        'wisp',
        wisp(0.3 + 0.7 * f),
      );
    }
  }
  return pts;
}

export function eelForm(ty: BodyType): Body {
  const { S, pts, put, lit, ell } = createSolidBodyBuilder({ scale: 1.5 }),
    C = ty.col,
    DARK: Color = [C[0] * 0.8, C[1] * 0.8, C[2] * 0.9],
    BELLY: Color = [0.45, 1.0, 0.85],
    Y = 0.06,
    // 太さ：頭の後ろが一番太く、尾へ細くなる
    r = (z: number): number => 0.085 * Math.min(1, 0.35 + (z + 0.85) * 0.75);
  for (let z = -0.82; z <= 0.68; z += S * 0.62) {
    const n = Math.max(4, Math.round((2 * Math.PI * r(z)) / (S * 0.62)));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + z * 9,
        nx = Math.cos(a),
        ny = Math.sin(a);
      put(nx * r(z), Y + ny * r(z), z, nx, ny, 0.1, ['=', '=', '%', '#'], ny < -0.4 ? BELLY : Math.sin(z * 22) > 0.5 ? DARK : C, 'eelw');
    }
  }
  // 背びれと尾びれ
  for (let z = -0.86; z < 0.45; z += S * 0.6) lit(0, Y + r(z) + 0.035, z, z < -0.7 ? '<' : '^', 0.75, 1.2, C, 'eelw');
  // 頭：平たく、前へとがる
  ell([0, Y, 0.76], 0.085, 0.07, 0.14, SCALE, (_x, ny) => (ny < -0.4 ? BELLY : C), 'eelw', S * 0.6);
  for (const sd of [-1, 1]) lit(sd * 0.065, Y + 0.05, 0.82, '.', 1.2, 2.6, [0.9, 1.0, 0.8], 'eelw');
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
    addColoredGlyph(
      pts,
      x,
      y,
      z,
      nth(ramp, Math.min(ramp.length - 1, Math.floor(i * ramp.length))),
      S,
      (0.35 + 0.7 * i) * bk,
      col,
      'slither',
    );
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
      if (fromHead < 0.1) addColoredGlyph(pts, x, y, z, k % 2 ? '#' : '%', S, 0.75, COLLAR, 'slither');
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
    addColoredGlyph(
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
    addColoredGlyph(pts, 0, SNAKE.cy(1) - 0.012, SNAKE.z(1) + z, ch, S * 0.8, 1.6, [0.95, 0.3, 0.3], 'tongue');
  return pts;
}
/** ノーム：小柄で丸い町の人。先の折れた赤い三角帽、胸までの白いひげと丸い鼻、青い上着に革帯、茶の長靴、右手に角灯 */
export function gnomeForm(): Body {
  const { S, pts, lit, stroke, ell, tube } = createSolidBodyBuilder({ scale: 1.4 }),
    SKIN: Color = [0.85, 0.65, 0.48],
    COAT: Color = [0.26, 0.36, 0.66],
    HAT: Color = [0.8, 0.24, 0.22],
    BEARD: Color = [0.72, 0.72, 0.7],
    BOOT: Color = [0.42, 0.29, 0.19],
    CLOTHR: Ramp = ['.', ':', '|', '/', '#'];
  // 長靴の脚
  for (const sd of [-1, 1]) {
    const part = sd < 0 ? 'legL' : 'legR',
      ex = { piv: 0.46, pz: 0 };
    tube([sd * 0.12, 0.46, 0], [sd * 0.13, 0.1, 0], 0.085, 0.085, CLOTHR, BOOT, part, ex);
    tube([sd * 0.13, 0.07, -0.04], [sd * 0.14, 0.07, 0.16], 0.08, 0.06, CLOTHR, BOOT, part, ex);
  }
  // 丸い胴の上着と、革帯
  ell([0, 0.72, 0], 0.27, 0.34, 0.22, CLOTHR, () => COAT);
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    lit(Math.cos(a) * 0.28, 0.62, Math.sin(a) * 0.23, '=', 0.9, 1.1, k === 3 || k === 4 ? GOLD : BOOT);
  }
  // 腕と手
  for (const sd of [-1, 1]) {
    const part = sd < 0 ? 'armL' : 'armR',
      ex = { piv: 0.98, pz: 0 };
    tube([sd * 0.24, 0.96, 0], [sd * 0.34, 0.62, 0.12], 0.075, 0.06, CLOTHR, COAT, part, ex);
    lit(sd * 0.35, 0.56, 0.15, 'o', 1.2, 1.1, SKIN, part, ex);
  }
  // 頭：丸い鼻と目、頬から胸へ広がるひげ
  ell([0, 1.2, 0.02], 0.18, 0.18, 0.17, SKINR, () => SKIN, 'head');
  for (const sd of [-1, 1]) lit(sd * 0.07, 1.27, 0.2, '.', 1.1, 1.9, [0.6, 0.8, 1], 'head');
  lit(0, 1.2, 0.23, 'o', 1.1, 1.3, SKIN, 'head');
  for (let r = 0; r < 5; r++) {
    const w = [0.15, 0.17, 0.14, 0.09, 0.03][r] ?? 0,
      n = Math.max(1, Math.round((w * 2) / (S * 0.6)));
    for (let k = 0; k <= n; k++) {
      const x = (k / n - 0.5) * 2 * w;
      lit(x, 1.13 - r * 0.075, 0.23 - x * x * 1.6, r > 2 ? 'v' : '|', 0.9, 1.1, BEARD, 'head');
    }
  }
  // 三角帽：つばから上へすぼみ、先が後ろへ折れる
  tube([0, 1.32, 0.01], [0, 1.68, -0.03], 0.22, 0.09, CLOTHR, HAT, 'head');
  tube([0, 1.68, -0.03], [0.04, 1.86, -0.17], 0.085, 0.02, CLOTHR, HAT, 'head');
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    lit(Math.cos(a) * 0.235, 1.33, 0.01 + Math.sin(a) * 0.235, '=', 0.9, 1.1, HAT, 'head');
  }
  // 角灯
  const arm = { piv: 0.98, pz: 0 };
  stroke([0.35, 0.52, 0.17], [0.35, 0.44, 0.18], BRASS, 1.1, 0.7, 'armR', arm);
  for (const sd of [-1, 1]) lit(0.35 + sd * 0.07, 0.36, 0.18, sd < 0 ? '[' : ']', 1, 1.2, BRASS, 'armR', arm);
  lit(0.35, 0.36, 0.18, '*', 1.1, 2.6, [1, 0.85, 0.5], 'armR', arm);
  return pts;
}

export function fishForm(ty: BodyType): Body {
  const { S, pts, lit, ell } = createSolidBodyBuilder({ scale: 1.5 }),
    C = ty.col,
    DEEP: Color = [C[0] * 0.55, C[1] * 0.6, C[2] * 0.75],
    GLOW: Color = [1.0, 0.95, 0.6];
  // 胴：横から見て厚く、上から見て細い
  ell([0, 0, 0.06], 0.12, 0.16, 0.3, SCALE, (_x, ny) => (ny > 0.35 ? DEEP : C), 'body', S * 0.68);
  // 横腹の光の帯
  for (const sd of [-1, 1])
    for (let k = 0; k < 5; k++) {
      const z = 0.2 - k * 0.075;
      lit(sd * 0.125 * Math.sqrt(Math.max(0, 1 - ((z - 0.06) / 0.31) ** 2)), 0.02, z, '*', 0.9 - k * 0.06, 2.6, GLOW);
    }
  // 背びれと胸びれ
  for (let k = 0; k < 4; k++) lit(0, 0.18 - k * 0.012, 0.14 - k * 0.07, '^', 0.9, 1.2, C);
  for (const sd of [-1, 1])
    for (let k = 0; k < 2; k++) lit(sd * (0.15 + k * 0.05), -0.03, 0.1 - k * 0.05, sd < 0 ? '/' : '\\', 0.8, 1.2, C);
  // 尾びれ：付け根から上下へ開く
  for (let k = 0; k < 4; k++)
    for (const f of [-1, -0.4, 0.4, 1])
      lit(0, f * (0.03 + k * 0.04), -0.27 - k * 0.05, f > 0 ? '\\' : '/', 0.85, 1.2, C, 'tail', { piv: k * 0.7 });
  // 目
  for (const sd of [-1, 1]) lit(sd * 0.09, 0.04, 0.27, '.', 1.2, 2.2, [1, 1, 1], 'head');
  return pts;
}

// サケビダケ：歩く茸の小人。大きな丸い笠（白い斑点と、縁の下に垂れるひだ）、ずんぐりした柄の胴（真ん中がふくらむ）の前に、目と叫ぶ口。
// 短い腕と、太く短い脚で、よちよち歩く。脚は腰（SHROOM_HIP）を、腕は肩（SHROOM_SHOULDER）を軸に回る。
// 胴と笠の点と、顔・斑点の位置は、同じ式（shroomStem・shroomCap）から出す。笠の行は、行の数を決めて縁からてっぺんまで等しく割る
export const SHROOM_HIP = { piv: 0.36, pz: 0 },
  SHROOM_SHOULDER = { piv: 0.68, pz: 0.02 };
/** 柄の胴：下の端 y0 から上の端 y1（笠の裏）まで。高さ y の横の半径 rx・奥行きの半径 rz と、角度 a（Math.PI / 2 が前）の表面の所 */
export const shroomStem = {
  y0: 0.32,
  y1: 0.84,
  rx(y: number): number {
    const f = (y - shroomStem.y0) / (shroomStem.y1 - shroomStem.y0);
    return 0.13 + 0.11 * Math.sin(Math.PI * (f * 0.9 + 0.08));
  },
  surf(a: number, y: number, out = 1): Vec3 {
    const r = shroomStem.rx(y) * out;
    return [Math.cos(a) * r, y, Math.sin(a) * r * 0.9];
  },
};
/** 笠：縁の高さ Y0、横の半径 R、縁からてっぺんまでの高さ H の、丸い屋根。角度 a・縁からの角 phi（0 が縁、Math.PI / 2 がてっぺん）の表面の所 */
export const shroomCap = {
  Y0: 0.84,
  R: 0.5,
  H: 0.26,
  surf(a: number, phi: number, out = 1): Vec3 {
    const { Y0, R, H } = shroomCap;
    return [Math.cos(a) * Math.cos(phi) * R * out, Y0 + Math.sin(phi) * H * out, Math.sin(a) * Math.cos(phi) * R * out];
  },
};
export function shroomForm(ty: BodyType): Body {
  const { S, pts, put, lit, ell, tube } = createSolidBodyBuilder({ scale: ty.scale * 1.4 }),
    C = ty.col,
    CAP: Color = [C[0] * 0.85, C[1] * 0.75, C[2] * 0.9],
    GILL: Color = [C[0] * 0.55, C[1] * 0.4, C[2] * 0.6],
    SPOT: Color = [0.96, 0.92, 0.86],
    STEM: Color = [0.78, 0.73, 0.66],
    EYE: Color = [1.0, 0.92, 0.55],
    MOUTH: Color = [0.55, 0.22, 0.4],
    st = S * 0.85,
    CAPR: Ramp = ['.', ':', '%', '#', '#'],
    STEMR: Ramp = [':', '%', '%', '#', '#'];
  // 楕円の点に回す軸を入れる（ell は軸を受け取らないので、作った点に入れる）
  const ellAt = (ex: Extra, ...a: Parameters<typeof ell>): void => {
    const n0 = pts.length;
    ell(...a);
    for (let i = n0; i < pts.length; i++) Object.assign(nth(pts, i), ex);
  };
  // 脚：太く短い。足先は前へ少し出た丸い足
  for (const sd of [-1, 1]) {
    const part = sd < 0 ? 'legL' : 'legR';
    tube([sd * 0.11, 0.36, 0], [sd * 0.16, 0.08, 0.01], 0.075, 0.075, STEMR, STEM, part, SHROOM_HIP);
    ellAt(SHROOM_HIP, [sd * 0.16, 0.05, 0.06], 0.085, 0.05, 0.11, STEMR, () => STEM, part);
  }
  // 顔：目は胴の表面のすぐ外、口は大きく開いた O（叫ぶ口）。顔の所の胴の点は置かない（重なると読めない）
  const EYES: Vec3[] = [-1, 1].map((sd) => shroomStem.surf(Math.PI / 2 + sd * 0.45, 0.63, 1.08)),
    MOUTH_AT = shroomStem.surf(Math.PI / 2, 0.48, 1.06),
    face = [...EYES, MOUTH_AT];
  // 胴：行の数を決めて、下の端から上の端まで等しく割る
  const { y0, y1 } = shroomStem,
    nr = Math.max(3, Math.round((y1 - y0) / st));
  for (let j = 0; j <= nr; j++) {
    const y = y0 + ((y1 - y0) * j) / nr,
      r = shroomStem.rx(y),
      dr = (shroomStem.rx(y + 0.01) - shroomStem.rx(y - 0.01)) / 0.02,
      n = Math.max(6, Math.round((2 * Math.PI * r) / st));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + j * 0.4,
        p = shroomStem.surf(a, y);
      if (face.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < st * 0.75)) continue;
      put(p[0], p[1], p[2], Math.cos(a), -dr, Math.sin(a), STEMR, STEM);
    }
  }
  for (const e of EYES) lit(e[0], e[1], e[2], 'o', 1.3, 0.9, EYE, 'head');
  lit(MOUTH_AT[0], MOUTH_AT[1], MOUTH_AT[2], 'O', 1.5, 1.1, MOUTH, 'head');
  // 腕：肩から下へ、少し外と前へ。先に丸い手
  for (const sd of [-1, 1]) {
    const part = sd < 0 ? 'armL' : 'armR',
      sh = shroomStem.surf(sd < 0 ? Math.PI : 0, 0.68, 0.9),
      hand: Vec3 = [sd * 0.4, 0.46, 0.12];
    tube(sh, hand, 0.05, 0.045, STEMR, STEM, part, SHROOM_SHOULDER);
    lit(hand[0], hand[1] - 0.04, hand[2] + 0.02, '%', 1, 0.7, STEM, part, SHROOM_SHOULDER);
  }
  // 笠の斑点：笠の表面のすぐ外に、明るさを決めて置く（背中からも見えるように）。斑点の所の笠の点は置かない
  const SPOTS: Vec3[] = [];
  for (let k = 0; k < 11; k++) SPOTS.push(shroomCap.surf(k * 2.4 + 0.3, 0.2 + (1.15 * k) / 11, 1.04));
  // 笠：行の数を決め、縁（phi = 0）からてっぺん（phi = Math.PI / 2）まで等しく割る。最後の行はてっぺんの1点
  const { R, H, Y0 } = shroomCap,
    nc = Math.max(4, Math.round(((R + H) * Math.PI * 0.5) / st));
  for (let j = 0; j <= nc; j++) {
    const phi = (Math.PI / 2) * (j / nc),
      n = Math.max(1, Math.round((2 * Math.PI * R * Math.cos(phi)) / st));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + j * 0.7,
        p = shroomCap.surf(a, phi);
      if (SPOTS.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < st * 0.6)) continue;
      put(p[0], p[1], p[2], (p[0] / R) * 1.2, (p[1] - Y0) / H, (p[2] / R) * 1.2, CAPR, CAP, 'cap');
    }
  }
  for (const q of SPOTS) lit(q[0], q[1], q[2], '@', 1, 0.85, SPOT, 'cap');
  // 縁：少し内へ巻いて垂れる、暗いふち（笠の輪郭が、胴から分かれて見えるように）
  const nl = Math.max(8, Math.round((2 * Math.PI * R * 0.97) / st));
  for (let k = 0; k < nl; k++) {
    const a = (k / nl) * Math.PI * 2;
    lit(Math.cos(a) * R * 0.97, Y0 - 0.05, Math.sin(a) * R * 0.97, '=', 1, 0.8, GILL, 'cap');
  }
  // 白っぽい柄の肌は、光の当たる面でも明るさを抑える（上を向いた腕や足の点が重なって、にじんで白い塊になるので）
  for (const p of pts) if (p.col === STEM) p.b = Math.min(p.b, 1.1);
  return pts;
}

// ギタイムシ：巻物に化ける虫。背中に、開いた巻物（両側に巻いた軸・字の並ぶ紙）を背負う。頭は前に低く、長い触角が前へ伸びる
export function crabForm(ty: BodyType): Body {
  const { S, pts, put, lit, stroke, ell } = createSolidBodyBuilder({ scale: ty.scale * 1.5 }),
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
      add(Math.cos(a) * rr * 0.2, 0.28 + y * 0.1, Math.sin(a) * rr * 0.2, pickVisual(['&', '%', 'o']), 0.14, 1.1, 'body');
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
    add(Math.cos(a) * rr * 0.22, 0.42 + y * 0.16, -0.18 + Math.sin(a) * rr * 0.26, pickVisual(['%', '&', 'o']), 0.15, 1.0, 'body');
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
    add(Math.cos(a) * rr, y * 0.75, Math.sin(a) * rr, pickVisual(['%', '&', '#', '~', 'o']), 0.2, 0.9, 'body');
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
    add(Math.cos(a) * rr * 0.6, y * 0.35, Math.sin(a) * rr * 0.6, pickVisual(['%', '&', 'o', '8']), 0.24, 0.7, 'body');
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
    add(Math.cos(a) * rr * 0.15, 1.26 + y * 0.14, 0.24 + Math.sin(a) * rr * 0.15, pickVisual([L, '%', '*']), 0.15, 1.5, 'head');
  }
  for (let k = 0; k < 5; k++) {
    const yy = 0.88 + k * 0.1,
      lean = k * 0.045;
    for (let j = 0; j < 8; j++) {
      const a = (j / 8) * Math.PI * 2;
      add(Math.cos(a) * 0.26, yy, Math.sin(a) * 0.17 + lean, pickVisual(['%', '&', '#', L]), 0.16, 1.0, 'body');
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
        pickVisual([L, '|', '%', sd < 0 ? '/' : '\\\\']),
        0.15,
        1.0,
        sd < 0 ? 'armL' : 'armR',
        1.3,
      );
    }
    for (let k = 0; k < 3; k++) add(sd * (0.36 + k * 0.05), 0.22 - k * 0.03, 0.2, 'v', 0.12, 1.0, sd < 0 ? 'armL' : 'armR', 1.3);
    for (let k = 0; k < 5; k++) {
      const f = k / 4;
      add(sd * 0.14, 0.82 - f * 0.74, 0, pickVisual(['|', '!', '#']), 0.17, 0.95, sd < 0 ? 'legL' : 'legR', 0.82);
    }
    for (let k = 0; k < 4; k++) add(sd * (0.2 + k * 0.04), 1.25 - k * 0.12, -0.05, pickVisual(['"', ',', ';']), 0.12, 0.9, 'body');
  }
  add(0, 1.3, 0.33, L, 0.4, 3.0, 'core');
  return pts;
}
