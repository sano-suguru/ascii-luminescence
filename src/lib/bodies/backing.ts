// 文字を増やすと白く潰れるので、透ける部分を内側から暗い地で埋める。点がまばらな体では地の丸が露出する。
// ブロートは袋に穴が開いて見え、リッチは衣の裂け目に丸が残り、光のハウンドは発光がくすむので対象から外す。
import type { Color } from '../color.ts';
import { G_DISC } from '../glyphs.ts';
import type { Body, Glyph } from './kit.ts';

/**
 * 地を敷かない部位：光・細い物・ひとりでに回る物・光の線の羽（王の影の一つ目の姿）と、翼。
 * 翼は内側の無い薄い面なので、浅い角度から見ると地が手前の文字を隠して裂けて見え、文字のまばらな翼（天使）では丸だけが見える
 */
const BARE = new Set(['flame', 'orbit', 'spin', 'tongue', 'ap', 'eye', 'pulse', 'wisp', 'maw', 'feather', 'wing', 'sword', 'blade', 'sea']);
/** これより明るい文字（目・光の輪・冠など）は、光る物と見て、体の面に数えない */
const LIGHT = 1.7;
// 長さはどれも、その部位の文字の大きさ（真ん中の値）の倍で決める（文字の大きさと間は、生き物ごとに違うため）
/** 体の内側の向きと色を決める時に見る、まわりの広さ */
const NEAR = 2.4;
/** 3番目に近い文字がこれより近ければ、文字どうしが重なって、もう透けないので敷かない */
const TIGHT = 0.35;
/** 3番目に近い文字がこれより遠ければ、文字のまばらな所と見て敷かない。文字の間の広い部位では、その部位のふだんの間（真ん中の値。GAP_MAX まで）の SPARSE 倍まで敷く */
const FULL = 1.1,
  SPARSE = 1.2,
  GAP_MAX = 2;
/** まわりの点のちらばりのうち、1つの向きがこの割合を超えれば、線と見て敷かない */
const LINE = 0.78;
/** 床からこれより低い文字は、床に着く足先（爪など）と見て敷かない */
const FLOOR = 0.28;
/** 丸を内側へ寄せる深さの上限（文字の間の広い部位では、その間の倍）。丸の半径の上限も、これで決まる */
const INSET = 0.8;
/** 丸の縁を、一番近い文字の真ん中からこれだけ内側に収める（外へ出ると、輪郭がもこもこして見える） */
const EDGE = 0.05;
/** 地の色の、3つの平均の明るさの上限（白い体の地が、粘土のように明るく見えないように） */
const DARK = 0.3;
/** 文字が、もうある丸の真ん中からこれ（丸の半径の倍）より近ければ、その丸で足りると見る */
const THIN = 1.5;

type P3 = { x: number; y: number; z: number };
const dist = (a: P3, b: P3): number => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);
const middle = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1] ?? 0;

/** 重み w を掛けて足した色をならし、3つの平均の明るさを DARK までに抑える */
const shade = (r: number, g: number, b: number, w: number): Color => {
  const k = Math.min(1 / w, (3 * DARK) / (r + g + b || 1));
  return [r * k, g * k, b * k];
};

/** 点 qs が、1本の線に並んでいるか（杖・ひげ・あばら骨など。ちらばりの一番大きい向きが、全体のほとんどを占める） */
function inLine(qs: readonly P3[]): boolean {
  let mx = 0,
    my = 0,
    mz = 0,
    xx = 0,
    yy = 0,
    zz = 0,
    xy = 0,
    yz = 0,
    zx = 0;
  for (const q of qs) {
    mx += q.x / qs.length;
    my += q.y / qs.length;
    mz += q.z / qs.length;
  }
  for (const q of qs) {
    const x = q.x - mx,
      y = q.y - my,
      z = q.z - mz;
    xx += x * x;
    yy += y * y;
    zz += z * z;
    xy += x * y;
    yz += y * z;
    zx += z * x;
  }
  // 一番大きい向きのちらばりを、掛けては長さをそろえて求める
  let vx = 0.6,
    vy = 0.5,
    vz = 0.62,
    top = 0;
  for (let i = 0; i < 6; i++) {
    const x = xx * vx + xy * vy + zx * vz,
      y = xy * vx + yy * vy + yz * vz,
      z = zx * vx + yz * vy + zz * vz;
    top = Math.sqrt(x * x + y * y + z * z);
    if (!top) return true;
    vx = x / top;
    vy = y / top;
    vz = z / top;
  }
  return top > (xx + yy + zz) * LINE;
}

/** 点を幅 w の升目に分けて持つ物。near は、点 o から長さ r 以内の物を返す（文字の多い体で、全部の組を比べないため） */
function buckets<T extends P3>(w: number, pts: readonly T[] = []): { add: (p: T) => void; near: (o: P3, r: number) => T[] } {
  const at = (v: number): number => Math.floor(v / w);
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (const p of pts) {
    const x = at(p.x),
      y = at(p.y),
      z = at(p.z);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  // 最初から点が決まる部位は、空の外周を除いて升目を一列に置く。
  // 後から増える丸と、空きが多く大きな領域を要する部位は、点のある升目だけ持つ。
  const nz = z1 - z0 + 1,
    ny = y1 - y0 + 1,
    size = (x1 - x0 + 1) * ny * nz,
    grid: (T[] | undefined)[] | null = size > 0 && size <= 32_768 ? [] : null,
    sparse = new Map<number, T[]>(),
    key = (x: number, y: number, z: number): number =>
      grid ? ((x - x0) * ny + y - y0) * nz + z - z0 : ((x + 512) * 1024 + y + 512) * 1024 + z + 512,
    add = (p: T): void => {
      const k = key(at(p.x), at(p.y), at(p.z)),
        a = grid ? grid[k] : sparse.get(k);
      if (a) a.push(p);
      else if (grid) grid[k] = [p];
      else sparse.set(k, [p]);
    };
  if (grid) grid.length = size;
  for (const p of pts) add(p);
  if (!grid) {
    x0 = y0 = z0 = -Infinity;
    x1 = y1 = z1 = Infinity;
  }
  return {
    add,
    near: (o, r) => {
      const left = Math.max(x0, at(o.x - r)),
        right = Math.min(x1, at(o.x + r)),
        bottom = Math.max(y0, at(o.y - r)),
        top = Math.min(y1, at(o.y + r)),
        back = Math.max(z0, at(o.z - r)),
        front = Math.min(z1, at(o.z + r)),
        out: T[] = [];
      for (let i = left; i <= right; i++)
        for (let j = bottom; j <= top; j++) {
          let k = key(i, j, back);
          for (let t = back; t <= front; t++, k++) {
            const a = grid ? grid[k] : sparse.get(k);
            if (!a) continue;
            for (const q of a) if ((q.x - o.x) ** 2 + (q.y - o.y) ** 2 + (q.z - o.z) ** 2 <= r * r) out.push(q);
          }
        }
      return out;
    },
  };
}

/** 点 p から、重なっていない点のうち3番目に近い点までの距離（NEAR の中に無ければ Infinity） */
function third(p: P3, u: number, near: (o: P3, r: number) => readonly P3[]): number {
  // 狭い所から探し、足りなければ広げる
  for (const f of [0.5, 1, NEAR]) {
    let d1 = Infinity,
      d2 = Infinity,
      d3 = Infinity;
    const qs = near(p, u * f);
    if (qs.length < 4) continue; // 自分を除くと3点に届かない
    for (const q of qs) {
      const d = dist(p, q);
      if (d <= u * 0.08 || d >= d3) continue;
      if (d < d1) [d1, d2, d3] = [d, d1, d2];
      else if (d < d2) [d2, d3] = [d, d2];
      else d3 = d;
    }
    if (d3 < Infinity) return d3;
  }
  return Infinity;
}

/** 何点ごとに区切って、続きを次のフレームへ送れるようにするか */
const STEP = 250;
/** 形の点 form から、地の丸を作る。base は、色の無い点の色（生き物の色）。STEP 点ごとに、進めた点の数を返して止まる */
function* grow(form: readonly Glyph[], base: Color): Generator<number, Glyph[]> {
  const parts = new Map<string, Glyph[]>();
  for (const p of form) {
    if (BARE.has(p.part) || p.b >= LIGHT) continue;
    // 触手は1本ずつ（番号 ti ごと）に分ける（まとめると、触手の間の何も無い所へ丸が寄るため）
    const key = `${p.part} ${p.ti ?? ''}`,
      same = parts.get(key);
    if (same) same.push(p);
    else parts.set(key, [p]);
  }
  const out: Glyph[] = [];
  for (const pts of parts.values()) {
    const u = middle(pts.map((p) => p.s)),
      all = buckets(u, pts),
      d3: number[] = [];
    for (const p of pts) if (d3.push(third(p, u, all.near)) % STEP === 0) yield STEP;
    const gap = Math.min(middle(d3.filter((d) => d < Infinity)), u * GAP_MAX),
      full = Math.max(u * FULL, gap * SPARSE),
      depth = Math.max(u, gap) * INSET;
    // 丸を敷く文字。ほかの文字は、丸を寄せる向きと深さを決める時も数えない（爪とすねの間のような、何も無い所へ丸が寄るため）
    const face = pts.filter((p, i) => {
      const d = d3[i] ?? Infinity;
      return !(p.y >= 0 && p.y < u * FLOOR) && d > u * TIGHT && d < full * Math.min(1, p.s / u) && !inLine(all.near(p, d * 1.1));
    });
    const kept = buckets(u * NEAR, face),
      reach = depth * THIN,
      mine = buckets<Glyph>(reach);
    let n = 0;
    for (const p of face) {
      if (++n % STEP === 0) yield STEP;
      // もうある丸の縁のすぐそばの文字には、次の丸を作らない
      if (mine.near(p, reach).some((q) => dist(p, q) < (q.s / 2 + u * EDGE) * THIN)) continue;
      let x = 0,
        y = 0,
        z = 0,
        w = 0,
        red = 0,
        green = 0,
        blue = 0;
      const close: Glyph[] = [];
      for (const q of kept.near(p, u * NEAR)) {
        x += q.x - p.x;
        y += q.y - p.y;
        z += q.z - p.z;
        const d = dist(p, q),
          k = 1.001 - d / (u * NEAR),
          c = q.col ?? base;
        if (d < depth * 2) close.push(q);
        w += k;
        red += c[0] * k;
        green += c[1] * k;
        blue += c[2] * k;
      }
      // 内側の向き：面の向きの分かる点はその裏、ほかはまわりの点の真ん中
      if (p.n) [x, y, z] = [-p.n[0], -p.n[1], -p.n[2]];
      const l = Math.hypot(x, y, z) || 1;
      // 寄せる深さ：まわりの文字から一番離れる所（大きな体では上限まで、細い手足では芯まで）。edge はそこから一番近い文字まで
      let to: P3 = p,
        edge = 0;
      for (const f of [1, 0.75, 0.5, 0.25]) {
        const k = (depth * f) / l,
          c = { x: p.x + x * k, y: p.y + y * k, z: p.z + z * k };
        let e = Infinity;
        for (const q of close) e = Math.min(e, dist(q, c));
        if (e > edge) [to, edge] = [c, e];
      }
      const r = edge - u * EDGE;
      if (r <= 0) continue;
      const disc: Glyph = { ...p, x: to.x, y: to.y, z: to.z, g: G_DISC, s: r * 2, b: 1, col: shade(red, green, blue, w), back: true };
      mine.add(disc);
      out.push(disc);
    }
  }
  return out;
}

/** 形の点 form から、地の丸を1度に全部作る */
export function makeBacking(form: readonly Glyph[], base: Color): Glyph[] {
  const steps = grow(form, base);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** 1フレームに進める点の数（全部の生き物を合わせて）。大きな体や群れを初めて描くフレームで、引っかからないように */
const PER_FRAME = 1500;
const made = new WeakMap<Body, { body: Body | null; steps: Generator<number, Glyph[]> }>(),
  frame = { at: NaN, left: 0 };
/**
 * 形の点の後ろに、地の丸を続けた物。形ごとに1度だけ作る。now（ゲームの時計）が同じ間は合わせて PER_FRAME 点まで進め、
 * 出来上がるまでは元の形を返す（竜で2から3フレーム、王の影の二つ目の姿では変身の間に進める）
 */
export function withBacking(form: Body, base: Color, now: number): Body {
  let m = made.get(form);
  if (!m) made.set(form, (m = { body: null, steps: grow(form, base) }));
  if (m.body) return m.body;
  if (now !== frame.at) Object.assign(frame, { at: now, left: PER_FRAME });
  while (frame.left > 0) {
    const s = m.steps.next();
    if (s.done) {
      frame.left -= STEP;
      return (m.body = [...form, ...s.value]);
    }
    frame.left -= s.value;
  }
  return form;
}
