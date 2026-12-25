// 体の地：文字と文字の間から、後ろの壁や、体の反対側の文字が透けて見えないように、体の内側に敷く暗い面。
// 文字の点（Glyph）から、内側へ少し寄せた丸を作り、近くの点の色をならした暗い色で塗る（隣どうしの色がほぼ同じなので、丸の重なりは見えない）。
// 丸も形の点と同じ部位（part）と軸を持つので、手足と一緒に動く。描くのは src/lib/bodies/draw.ts の drawMonster0。
// 地を敷くのは、生き物の表で solid の印がある種類だけ（幽霊や鬼火など、透けて見えるべき物には付けない）。
// 乱数は引かない。倒れて崩れる文字（src/lib/debris.ts）には入れない。
import type { Color } from '../color.ts';
import { G, G_DISC } from '../glyphs.ts';
import { clamp } from '../rng.ts';
import type { Body, Glyph } from './kit.ts';

/** 地を敷かない部位：光・細い物・ひとりでに回る物 */
const BARE = new Set(['flame', 'orbit', 'spin', 'tongue', 'ap', 'wing', 'eye']);
/** 体の内側の向きと色を決める時に見る、まわりの広さ（体の座標） */
const NEAR = 0.4,
  NEAR_COL = 0.2;
/** これ（文字の大きさの倍）より近くに、ほかの文字が3つ無ければ、文字のまばらな所と見る */
const FULL = 1.1;
/** 丸を内側へ寄せる深さの上限と、丸の半径の下限・上限（体の座標） */
const INSET = 0.075,
  R_MIN = 0.045,
  R_MAX = 0.09;
/** 丸の半径は、2番目に近い点までの距離のこの倍（文字の細かい所ほど小さい） */
const COVER = 1.1;
/** 丸の縁が、一番近い文字の真ん中から外へ出てよい長さ（文字の大きさの倍） */
const EDGE = 0.1;
/** 丸の真ん中どうしがこれ（半径の倍）より近ければ、片方を省く */
const THIN = 0.55;

const dist = (a: Glyph, b: Glyph): number => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);

/** 形の点 form から、地の丸を作る。base は、色の無い点の色（生き物の色） */
export function makeBacking(form: readonly Glyph[], base: Color): Glyph[] {
  const parts = new Map<string, Glyph[]>();
  for (const p of form) {
    if (BARE.has(p.part)) continue;
    const same = parts.get(p.part);
    if (same) same.push(p);
    else parts.set(p.part, [p]);
  }
  const out: Glyph[] = [];
  for (const pts of parts.values()) {
    const mine: Glyph[] = [];
    for (const p of pts) {
      // 枡の下の端だけに線のある文字（足先など）の裏では、丸だけが見えてしまう
      if (p.g === G('_')) continue;
      // d1・d2 は、重なっていない点のうち、一番近い点と2番目に近い点までの距離
      let n = 0,
        others = 0,
        d1 = Infinity,
        d2 = Infinity,
        x = 0,
        y = 0,
        z = 0,
        w = 0,
        red = 0,
        green = 0,
        blue = 0;
      for (const q of pts) {
        const d = dist(p, q);
        if (d > NEAR) continue;
        n++;
        x += q.x;
        y += q.y;
        z += q.z;
        if (d > 0.01 && d < p.s * FULL) {
          others++;
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) d2 = d;
        }
        if (d >= NEAR_COL) continue;
        const k = 1 - d / NEAR_COL,
          qc = q.col ?? base;
        w += k;
        red += qc[0] * k;
        green += qc[1] * k;
        blue += qc[2] * k;
      }
      // 文字のまばらな所（足先や、離れた飾り）には敷かない（丸だけが見えてしまう）
      if (others < 3) continue;
      const vx = x / n - p.x,
        vy = y / n - p.y,
        vz = z / n - p.z,
        l = Math.hypot(vx, vy, vz) || 1,
        k = Math.min(INSET, l) / l,
        disc: Glyph = {
          ...p,
          x: p.x + vx * k,
          y: p.y + vy * k,
          z: p.z + vz * k,
          g: G_DISC,
          b: 1,
          col: [red / w, green / w, blue / w],
          back: true,
        };
      // 丸の縁が、体の外側の文字より外へはみ出さない大きさまで（はみ出すと、輪郭がもこもこして見える）
      let edge = Infinity;
      for (const q of pts) edge = Math.min(edge, dist(q, disc));
      const r = Math.min(clamp(d2 * COVER, R_MIN, R_MAX), edge + p.s * EDGE);
      disc.s = r * 2;
      if (!mine.some((q) => dist(q, disc) < THIN * r)) mine.push(disc);
    }
    out.push(...mine);
  }
  return out;
}

const made = new WeakMap<Body, Body>();
/** 形の点の後ろに、地の丸を続けた物（形ごとに1度だけ作る） */
export function withBacking(form: Body, base: Color): Body {
  let r = made.get(form);
  if (!r) made.set(form, (r = [...form, ...makeBacking(form, base)]));
  return r;
}
