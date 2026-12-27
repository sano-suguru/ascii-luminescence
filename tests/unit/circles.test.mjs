import { it, expect } from 'vitest';
import { circleSign, stepCircle } from '../../src/lib/circles.ts';
it('同じ転移先が読め、歩いて横切る間は転送せず、溜めの途中で動くとやり直せる', () => {
  const pairs = [
    { a: 5, b: 7 },
    { a: 6, b: 9 },
    { a: 8, b: 10 },
  ];
  expect(new Set(pairs.map((p) => circleSign(pairs, p.a))).size).toBe(3);
  for (const p of pairs) expect(circleSign(pairs, p.a)).toBe(circleSign(pairs, p.b));
  const ev = { type: 'tele', ...pairs[0], lock: -1 };
  for (let j = 0; j < 60; j++) expect(stepCircle(ev, 0.3, 16, false, 1 / 60)).toBe(-1);
  expect(stepCircle(ev, 0.3, 16, true, 0.45)).toBe(-1);
  expect(stepCircle(ev, 0.3, 16, false, 0.01)).toBe(-1);
  expect(stepCircle(ev, 0.2, 16, true, 0.23)).toBe(-1);
  expect(stepCircle(ev, 0.2, 16, true, 0.33)).toBe(5);
  expect(ev.lock).toBe(7);
  expect(stepCircle(ev, 16, 0.1, true, 1)).toBe(-1);
  expect(stepCircle(ev, 16, 1.2, false, 1)).toBe(-1);
  expect(stepCircle(ev, 16, 0.2, true, 1)).toBe(-1);
  expect(stepCircle(ev, 16, 1.5, false, 0.2)).toBe(-1);
  expect(stepCircle(ev, 16, 0.2, true, 0.6)).toBe(7);
  expect(ev.lock).toBe(5);
});
