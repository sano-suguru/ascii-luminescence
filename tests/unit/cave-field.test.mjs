import { expect, it } from 'vitest';
import { caveField } from '../../src/lib/cave-field.ts';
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
