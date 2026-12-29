import { expect, it } from 'vitest';
import { clockStreets, shopCords } from '../../src/lib/clock-streets.ts';
import { randAt, withVisualRand } from '../../src/lib/random.ts';
import { workshops, trades } from '../../src/lib/workshops.ts';
import { CELL, MAP_WIDTH as W, TILE_FLOOR } from '../../src/lib/world.ts';
import { PLACES, gen, loadEnv } from './gen-places.ts';

it('水時計から工房の表通りまで、家を通り抜けず、階段も踏まない。道と同じマスに店の印を吊るす', async () => {
  const env = await loadEnv(),
    town = PLACES.find((p) => p.inter?.key === 'town');
  for (const seed of [6, 202, 641, 664, 117921, 384139, 2910579922]) {
    const l = gen(env, seed, town, seed).level;
    const before = randAt();
    const paths = clockStreets(l, seed);
    const clock = l.rooms[1].cy * W + l.rooms[1].cx;
    const shops = workshops(l, seed);
    expect(paths.map((x) => x.kind)).toEqual(shops.map((x) => x.kind));
    expect(paths.length).toBeGreaterThan(0);
    for (const { kind, path } of paths) {
      expect(path[0]).toBe(clock);
      expect(path.at(-1)).toBe(shops.find((s) => s.kind === kind).street);
      for (const [k, i] of path.entries()) {
        if (k) expect([1, W]).toContain(Math.abs(i - path[k - 1]));
        expect(l.tile[i]).toBe(TILE_FLOOR);
        expect(l.vaultCell[i] || l.vaultCell[clock]).toBe(l.vaultCell[clock]);
        expect(i).not.toBe(l.stairs);
        expect(l.solid.has(i)).toBe(false);
      }
    }
    const seen = new Set();
    let count = 0;
    withVisualRand(
      () => {
        throw Error('演出の乱数で紐がずれる');
      },
      () =>
        shopCords(l, seed, (x, y, z, yaw, size, ch, color, glow, i) => {
          if (i !== Math.floor(z / CELL) * W + Math.floor(x / CELL) || l.tile[i] !== TILE_FLOOR || y < 2.8 || y >= l.ceil[i])
            throw Error([i, x, y, z].join(','));
          seen.add(ch);
          count++;
        }),
    );
    expect(count).toBeLessThan(1500);
    for (const { kind } of shops) expect(seen.has(trades[kind].rune)).toBe(true);
    expect(randAt()).toBe(before);
  }
  expect(clockStreets(gen(env, 6, PLACES[0]).level, 6)).toEqual([]);
});
