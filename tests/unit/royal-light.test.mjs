import { expect, it } from 'vitest';
import { royalLight } from '../../src/lib/bodies/royal-light.ts';

it('羽の白い面を抑え、同じ距離の口や剣は目立たせる。陰の線は消さない', () => {
  for (const d of [0, 2, 5, 9, 13, 18]) {
    let last = 0;
    for (const peak of [0, 0.1, 0.4, 0.5, 0.75, 1, 1.8, 2.5, 4, 9, 40]) {
      const body = royalLight(peak, d, false);
      const edge = royalLight(peak, d, true);
      expect(body).toBeGreaterThan(0);
      expect(edge).toBeGreaterThanOrEqual(body);
      expect(edge).toBeLessThanOrEqual(1);
      if (peak <= 0.4) expect(body).toBe(1);
      if (d <= 5) expect(peak * body).toBeLessThan(0.76);
      if (peak > 0) expect(peak * body).toBeGreaterThan(last);
      last = peak * body;
    }
  }
  expect(2 * royalLight(2, 3, true)).toBeGreaterThan(1);
  expect(royalLight(1.6, 8, false)).toBeGreaterThan(royalLight(1.6, 3, false));
});
