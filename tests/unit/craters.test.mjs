import { describe, expect, it } from 'vitest';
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
