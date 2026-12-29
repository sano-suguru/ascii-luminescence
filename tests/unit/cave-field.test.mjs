import { expect, it } from 'vitest';
import { caveField, ROCK_STEP } from '../../src/lib/cave-field.ts';
import { MAP_WIDTH } from '../../src/lib/world.ts';

it('地図の角でもマスが反対側に回り込まず、両岸の間で距離が正になる', () => {
  const { sdf, samp } = caveField({ x: 0, y: 0, w: 3, h: 5 });
  const cells = [];
  // 西の外壁に接する幅4mの溝。南と東には余白2マス、北と西は地図外。
  const { sd, mx } = sdf((i) => {
    cells.push(i);
    return i % MAP_WIDTH < 2;
  });
  expect(cells).toEqual(Array.from({ length: 35 }, (_, i) => Math.floor(i / 5) * MAP_WIDTH + (i % 5)));
  expect(samp(sd, 0, 2)).toBe(0);
  expect(samp(sd, 4, 3)).toBe(0);
  expect(samp(sd, 2, 3)).toBeCloseTo(mx, 6);
  expect(mx).toBeCloseTo(1.583333, 6);
  expect(samp(sd, 3.25, 9)).toBe(0.75);
  expect(samp(sd, -0.75, 0)).toBeLessThan(0);
  expect(sd[0]).toBeCloseTo(-5.126474, 5);
  expect(sd.at(-1)).toBe(-5.5);
});

it('崖が折れ曲がる場所でも、隣り合う格子点の距離の差は一歩以内に収まる', () => {
  const { fw, fh, sdf } = caveField({ x: 0, y: 1, w: 14, h: 12 });
  // 一マス幅の裂け目、角で触れる足場、橋を挟んだ二つの岸。
  for (const chasm of [(x, z) => x === z, (x, z) => (x + z) % 2 === 0, (x, z) => (x < 3 || x > 7) && z !== 5]) {
    const { sd } = sdf((i) => chasm(i % MAP_WIDTH, Math.floor(i / MAP_WIDTH)));
    let steepest = 0;
    for (let z = 0; z < fh; z++) {
      for (let x = 0; x < fw; x++) {
        const p = z * fw + x;
        if (x) steepest = Math.max(steepest, Math.abs(sd[p] - sd[p - 1]));
        if (z) steepest = Math.max(steepest, Math.abs(sd[p] - sd[p - fw]));
      }
    }
    expect(steepest).toBeGreaterThan(0);
    expect(steepest).toBeLessThanOrEqual(ROCK_STEP + 1e-5);
    // 地形の凹凸が最も大きい高さでも、交点を求める辺は両端が計算範囲の内側。
    expect(steepest + 0.65).toBeLessThan(1.4);
  }
});
