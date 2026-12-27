import { expect, it } from 'vitest';
import { backWall, carving, panelAt, striae } from '../../src/lib/relief.ts';
import { CELL, CELL_COUNT, MAP_WIDTH as W, TILE_FLOOR, TILE_WALL, CARDINAL_DIRECTIONS } from '../../src/lib/world.ts';

it('通れる開口部は隠さず、壁の裏の面は角の内側だけ交差させる', () => {
  for (const [dx, dz] of CARDINAL_DIRECTIONS) {
    const tile = new Uint8Array(CELL_COUNT).fill(TILE_FLOOR),
      i = 10 * W + 10;
    const along = dx + dz * W,
      across = dx * W - dz;
    const shape = () => {
      const p = [];
      backWall(p, tile, 10, 10, dx, dz, -2, 5);
      return Array.from({ length: p.length / 3 }, (_, k) => {
        const x = p[3 * k] - 10.5 * CELL,
          z = p[3 * k + 2] - 10.5 * CELL;
        return [x * dx + z * dz, z * dx - x * dz, p[3 * k + 1]];
      });
    };
    expect(shape()).toEqual([]);
    tile[i + along] = TILE_WALL;
    const flat = shape();
    expect(flat.length).toBe(6);
    const depth = flat[0][0];
    expect(depth).toBeGreaterThan(CELL / 2);
    expect(depth).toBeLessThan(CELL);
    for (const [d, s, y] of flat) {
      expect(d).toBe(depth);
      expect(Math.abs(s)).toBe(CELL / 2);
      expect([-2, 5]).toContain(y);
    }
    tile[i + along - across] = TILE_WALL;
    tile[i + across] = TILE_WALL;
    expect(shape()).toEqual(flat);
    tile[i - across] = TILE_WALL;
    const side = shape().map((v) => v[1]);
    expect(Math.min(...side)).toBe(-depth);
    expect(Math.max(...side)).toBe(CELL / 2);
  }
});

it('石板は場所ごとに輪郭が違い、光を持つ画と石の窪みを混ぜない', () => {
  const motifs = new Set();
  for (const region of ['maze', 'ruins', 'crypt', 'lab', 'town', 'bigroom', 'oracle', 'fortress', 'abyss', 'sunken', 'magma']) {
    const series = Array.from({ length: 12 }, (_, i) => panelAt(region, i));
    expect(series).toContain(undefined);
    const panel = series.find(Boolean);
    expect(panel).toHaveLength(8);
    motifs.add(panel.join(''));
    for (let y = 0; y < 8; y++) {
      expect(panel[y]).toHaveLength(5);
      for (let x = 0; x < 5; x++) {
        const s = carving(panel, y, x);
        expect(s.light).toBe(panel[7 - y][x] === 'o');
        expect(s.relief).toBeGreaterThanOrEqual(0);
        if (s.light) expect(s.relief).toBeGreaterThan(0);
      }
    }
  }
  expect(motifs.size).toBe(11);
});

it('岩の一番奥の層は静かに、手前には氷の割れ目、牙、蛇のとぐろ、柱状の岩を刻む', () => {
  const marks = (region) => {
    const chars = new Set();
    for (let i = 0; i < 50; i++) {
      const x = i / 4,
        y = i / 17,
        b = i / 50;
      chars.add(striae(region, x, y, 4, b, 0).ch);
      expect(striae(region, x, y, 4, b, 2).shade).toBeLessThan(0.22);
    }
    return chars;
  };
  for (const [region, c] of [
    ['ice', '/'],
    ['lair', 'V'],
    ['snake', 'S'],
    ['magma', 'I'],
  ])
    expect(marks(region).has(c)).toBe(true);
});
