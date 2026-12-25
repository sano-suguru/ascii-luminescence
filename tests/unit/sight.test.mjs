// カメラから見通せるマス（src/lib/sight.ts の castSight）：床の上の点どうしを結ぶ線が壁に当たらないなら、その先のマスは必ず印される
// （印されないと、見えるはずの壁や敵が描かれない）。壁の向こうの、線の届かない遠くのマスが省かれる事も、数で確かめる。
import { describe, expect, it } from 'vitest';
import { must } from '../../src/lib/array.ts';
import { castSight } from '../../src/lib/sight.ts';
import { CELL, MW, NCELL, TW } from '../../src/lib/world.ts';
import { gen, loadEnv, PLACES } from './gen-places.ts';

describe('見通せるマス', () => {
  it('まっすぐ見える床のマスを、1つも漏らさない', async () => {
    const env = await loadEnv(),
      out = new Uint8Array(NCELL);
    let pairs = 0,
      hidden = 0;
    for (const depth of [1, 4, 6, 9, 13]) {
      const place = must(
          PLACES.find((p) => p.depth === depth && !p.branch && !p.realm && !p.inter),
          `深さ ${depth} の場所`,
        ),
        D = gen(env, 5, place, 5).level,
        wall = Uint8Array.from(D.tile, (t) => (t === TW ? 1 : 0)),
        open = [...wall.keys()].filter((i) => !wall[i]);
      // 線の上を 0.05 おきに見て、壁のマスに入らないか
      const clear = (x0, z0, x1, z1) => {
        const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.05);
        for (let k = 1; k < n; k++)
          if (wall[Math.floor((z0 + ((z1 - z0) * k) / n) / CELL) * MW + Math.floor((x0 + ((x1 - x0) * k) / n) / CELL)]) return false;
        return true;
      };
      for (let a = 0; a < 12; a++) {
        const from = open[Math.floor(((a + 0.5) / 12) * open.length)],
          x0 = ((from % MW) + 0.2 + 0.05 * a) * CELL,
          z0 = (Math.floor(from / MW) + 0.8 - 0.05 * a) * CELL;
        expect(castSight(x0, z0, wall, out)).toBe(true);
        for (const i of open) {
          const x1 = ((i % MW) + 0.5) * CELL,
            z1 = (Math.floor(i / MW) + 0.5) * CELL;
          if (!out[i]) hidden++;
          const d = Math.hypot(x1 - x0, z1 - z0),
            // 線の右と左に 3cm ずらしても通る時だけ数える（斜めに接した二つの壁の角の、幅の無いすき間を通る線は、見通しではない）
            sx = ((z1 - z0) / d) * 0.03,
            sz = ((x0 - x1) / d) * 0.03;
          if (d > 50 || !clear(x0 + sx, z0 + sz, x1 + sx, z1 + sz) || !clear(x0 - sx, z0 - sz, x1 - sx, z1 - sz)) continue;
          pairs++;
          if (!out[i]) expect.fail(`深さ ${depth}：(${x0}, ${z0}) から見えるマス ${i} が印されていない`);
        }
      }
    }
    expect(pairs).toBeGreaterThan(2000);
    expect(hidden).toBeGreaterThan(pairs);
  });
  it('壁の中と迷宮の外では、数えない', () => {
    const wall = new Uint8Array(NCELL).fill(1),
      out = new Uint8Array(NCELL);
    expect(castSight(5, 5, wall, out)).toBe(false);
    expect(castSight(-1, 5, wall, out)).toBe(false);
  });
});
