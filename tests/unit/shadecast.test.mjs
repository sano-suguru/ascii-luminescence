import { describe, expect, it } from 'vitest';
import { Props, castMap, castWalls, openTo } from '../../src/lib/shadecast.ts';
import { CELL, MAP_WIDTH, CELL_COUNT, TILE_FLOOR, TILE_PILLAR, TILE_WALL } from '../../src/lib/world.ts';

/** 縦横 3 から 20 のマスが床の、広い部屋。put で、マスの種類を置き換える */
const room = (put = {}) => {
  const t = new Uint8Array(CELL_COUNT).fill(TILE_WALL);
  for (let z = 3; z <= 20; z++) for (let x = 3; x <= 20; x++) t[z * MAP_WIDTH + x] = TILE_FLOOR;
  for (const [k, v] of Object.entries(put)) {
    const [x, z] = k.split(',').map(Number);
    t[z * MAP_WIDTH + x] = v;
  }
  return t;
};
const L = { x: 10.5 * CELL, y: 1.4, z: 10.5 * CELL, rad: 12 };
const at = (m, cx, cz, y = 0, own = 0.25) => openTo(m, L, (cx + 0.5) * CELL, y, (cz + 0.5) * CELL, own);

describe('壁と柱', () => {
  it('壁までの距離は、部屋の端まで（届く距離で頭打ち）', () => {
    const out = new Float32Array(4);
    castWalls(L.x, L.z, 100, room(), 4, out, 0);
    // 斜め 45 度の4つの向き。部屋の端はマス 3 と 21 の線
    expect(out[0]).toBeCloseTo(10.5 * CELL * Math.SQRT2, 3);
    expect(out[2]).toBeCloseTo(7.5 * CELL * Math.SQRT2, 3);
    castWalls(L.x, L.z, 5, room(), 4, out, 0);
    expect([...out]).toEqual([5, 5, 5, 5]);
  });
  it('壁と柱の向こうには届かず、手前と横には届く', () => {
    for (const kind of [TILE_WALL, TILE_PILLAR]) {
      const m = castMap(L, room({ '13,10': kind }), new Props());
      expect(at(m, 12, 10)).toBe(1);
      expect(at(m, 15, 10)).toBe(0);
      expect(at(m, 10, 15)).toBe(1);
    }
  });
});

describe('備品', () => {
  it('低い備品の影は近くだけ、灯りより高い備品の影は先まで届く', () => {
    const stand = (h) => {
      const p = new Props();
      for (let y = 0.1; y <= h; y += 0.1) for (let k = -3; k <= 3; k++) p.add(12.5 * CELL, y, 10.5 * CELL + k * 0.15);
      return castMap(L, room(), p);
    };
    const low = stand(0.7),
      tall = stand(2);
    expect(at(low, 13, 10)).toBeLessThan(0.5);
    expect(at(low, 16, 10)).toBe(1);
    expect(at(tall, 16, 10)).toBeLessThan(0.5);
    // 影の上は明るいまま。自分の備品の文字は、隠されたとみなさない
    expect(at(low, 13, 10, 1.4)).toBe(1);
    expect(openTo(tall, L, 12.6 * CELL, 1, 10.5 * CELL, 1.1)).toBe(1);
  });
  it('天井から下がる物・床の低い物は、さえぎらない', () => {
    const p = new Props();
    p.add(12.5 * CELL, 2, 10.5 * CELL);
    p.add(12.5 * CELL, 0.1, 12.5 * CELL);
    expect(p.height(12.5 * CELL, 10.5 * CELL)).toBe(0);
    expect(p.height(12.5 * CELL, 12.5 * CELL)).toBe(0);
  });
});
