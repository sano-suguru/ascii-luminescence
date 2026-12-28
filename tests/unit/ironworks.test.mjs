import { expect, it } from 'vitest';
import { foundryGates, foundrySpans } from '../../src/lib/ironworks.ts';
import { randAt } from '../../src/lib/random.ts';
import { CELL, CELL_COUNT, LQ_LAVA, MAP_WIDTH as W, TILE_FLOOR, TILE_PILLAR } from '../../src/lib/world.ts';

function crossing(step, height = 7) {
  const a = W * 9 + 9,
    cells = Array.from({ length: 6 }, (_, i) => a + (i + 1) * step);
  const way = { a, b: a + 7 * step, cells, kind: 'basalt' };
  const liquid = new Uint8Array(CELL_COUNT).fill(LQ_LAVA);
  for (const i of [a, ...cells, way.b]) liquid[i] = 0;
  return {
    byways: [way],
    tile: new Uint8Array(CELL_COUNT).fill(TILE_FLOOR),
    liquid,
    bridge: new Uint8Array(CELL_COUNT),
    ceil: new Float32Array(CELL_COUNT).fill(height),
  };
}

it('玄武岩の両岸で、隣の道・低い天井・島・岩を避け、近すぎる二つの門は一つにする', () => {
  const l = crossing(1),
    [way] = l.byways;
  const at = () => foundrySpans(l, way).map((s) => s.cell);
  const [a, b, c, d, e, f] = way.cells;
  expect(at()).toEqual([a, f]);
  l.bridge[a + W] = 1;
  l.ceil[f - W] = 3;
  expect(at()).toEqual([b, e]);
  l.liquid[b - W] = 0;
  expect(at()).toEqual([c]);
  l.tile[c + W] = TILE_PILLAR;
  expect(at()).toEqual([d]);
  l.ceil[d] = 2.9;
  l.ceil[e + W] = 3.1;
  expect(at()).toEqual([]);
  expect(foundrySpans(crossing(1), { ...way, kind: 'ford' })).toEqual([]);
});

it.each([1, W])('向きが違っても道には降ろさず、三階を見分けられる（マスの差 %s）', (step) => {
  for (const height of [3.8, 7]) {
    const l = crossing(step, height);
    const render = (depth) => {
      const out = [];
      foundryGates(
        l,
        87,
        (x, y, z, yaw, size, ch, tint, power, i) => {
          const ref = Math.floor(x / CELL) + W * Math.floor(z / CELL);
          if (i !== ref || !Number.isFinite(x + y + z + yaw + size + power) || y - size / 2 < 0 || y + size / 2 > height)
            throw Error('文字が床か天井を突き抜けている');
          if (y - size / 2 < 2.25 && (l.liquid[i] !== LQ_LAVA || l.bridge[i])) throw Error('歩ける所に障害物が浮かんでいる');
          out.push([x, y, z, yaw, size, ch, tint, power, i]);
        },
        { runSeed: 641, depth },
      );
      return out;
    };
    const start = randAt();
    const gates = [9, 10, 11].map(render);
    expect([9, 10, 11].map(render)).toEqual(gates);
    expect(randAt()).toBe(start);
    expect(new Set(gates.map((m) => m.map((v) => v[5]).join(''))).size).toBe(3);
    for (const glyphs of gates) {
      expect(glyphs.length).toBeGreaterThan(80);
      expect(glyphs.length).toBeLessThan(640);
    }
    expect(l.byways[0].cells.every((c) => !l.liquid[c])).toBe(true);
  }
});
