import { expect, it } from 'vitest';
import { nearInk } from '../../src/lib/bodies/near-ink.ts';

it('遠い所の字は保ち、近い所の字を滑らかに小さくする。目と刃は太く残す', () => {
  for (const size of [0.04, 0.1, 0.3, 0.8]) {
    expect(nearInk(size, 400, false)).toBe(1);
    let last = 0;
    for (const d of [40, 20, 10, 8, 6, 4, 3, 2.5, 2, 1, 0.5, 0.25, 0.01]) {
      const body = nearInk(size, d * d, false);
      const accent = nearInk(size, d * d, true);
      expect(body).toBeGreaterThan(0);
      expect(body).toBeLessThanOrEqual(accent);
      expect(accent).toBeLessThanOrEqual(1);
      // 近づいて見かけの大きさが逆転しない
      const width = (size * body) / d;
      expect(width).toBeGreaterThan(last);
      expect(width).toBeLessThan(0.174);
      last = width;
    }
    expect(nearInk(size, 0, false)).toBe(0);
    expect(nearInk(size, 1, true)).toBeCloseTo(nearInk(size * 2, 4, true), 12);
  }
  expect(nearInk(0.2, 1, true)).toBeGreaterThan(nearInk(0.2, 1, false));
  expect(nearInk(0, 0, false)).toBe(1);
});
