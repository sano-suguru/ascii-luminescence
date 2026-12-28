import { describe, expect, it } from 'vitest';
import { reserveCrater } from '../../src/lib/craters.ts';
import { criticalFloor } from '../../src/lib/routes.ts';
import { MAP_WIDTH as W } from '../../src/lib/world.ts';

function reach(floor, start, skip = -1) {
  const list = [start],
    seen = new Set(list);
  for (const i of list) {
    for (const c of [i + 1, i - 1, i + W, i - W]) {
      if (c === skip || !floor.has(c) || seen.has(c)) continue;
      list.push(c);
      seen.add(c);
    }
  }
  return list;
}

describe('噴火の前の陸続きの確認', () => {
  it('3×3の床の全形状で、1マスずつふさいで回る方法と一致する', () => {
    const cells = Array.from({ length: 9 }, (_, n) => W * (1 + Math.floor(n / 3)) + (n % 3) + 1);
    let count = 0;
    const wrong = [];
    for (let mask = 1; mask < 512; mask++) {
      const floor = new Set(cells.filter((_, i) => mask & (1 << i)));
      for (const start of floor) {
        if (reach(floor, start).length !== floor.size) continue;
        const cut = criticalFloor(start, (i) => floor.has(i));
        for (const c of floor) {
          if (c === start) continue;
          count++;
          if (Boolean(cut[c]) !== (reach(floor, start, c).length !== floor.size - 1)) wrong.push([mask, start, c]);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(count).toBe(4928);
  });
});
describe('火口を同じ階に置くときの道', () => {
  it('同時に噴くと道が切れる組合せを外し、却下した候補の跡は残さない', () => {
    const from = W * 3 + 2,
      exit = from + 12;
    const floor = new Set();
    for (let x = 0; x <= 12; x++) {
      floor.add(from + x);
      floor.add(from + W + x);
    }
    const commit = reserveCrater(from, exit, (i) => floor.has(i));
    expect(commit([from + 4, from + 5])).toBe(true);
    expect(commit([from + 4 + W])).toBe(false);
    expect(commit([from + 7 + W, from + 6 + W])).toBe(false);
    expect(commit([from + 8 + W, from + 7 + W])).toBe(true);
    expect(commit([from + 4])).toBe(false);
    expect(commit([])).toBe(false);
  });
  it('全ての床がつながっていても極端な迂回だけが残る場所は外す', () => {
    const from = W * 3 + 2,
      exit = from + 5;
    const floor = new Set();
    for (let x = 0; x <= 5; x++) {
      floor.add(from + x);
      floor.add(from + x + W * 12);
    }
    for (let y = 1; y < 12; y++) {
      floor.add(from + W * y);
      floor.add(exit + W * y);
    }
    const commit = reserveCrater(from, exit, (i) => floor.has(i));
    expect(commit([from + 2])).toBe(false);
    expect(commit([from + 2 + W * 12])).toBe(true);
  });
});
