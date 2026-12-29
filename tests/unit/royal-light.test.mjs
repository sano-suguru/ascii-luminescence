import { expect, it } from 'vitest';
import { fineInk, royalLight } from '../../src/lib/bodies/royal-light.ts';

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

it('字を数画素しか取れない時だけ縁を太くし、顔を近づけると元に戻す', () => {
  expect(fineInk(380, 1.9, 8)).toBe(0);
  expect(fineInk(150, 1.9, 8)).toBeGreaterThan(0.9);
  expect(fineInk(150, 1.9, 2)).toBe(0);
  expect(fineInk(150, 1.9, 0)).toBe(0);
  let last = 0;
  for (let i = 0; i < 500; i++) {
    const f = fineInk(206, 1.9, i / 10);
    expect(f).toBeGreaterThanOrEqual(last);
    expect(f).toBeLessThanOrEqual(1);
    last = f;
  }
});
