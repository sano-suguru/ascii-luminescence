import { expect, it } from 'vitest';
import { aqueducts, drawAqueduct } from '../../src/lib/aqueduct.ts';
import { hall } from '../../src/lib/halls.ts';
import { randAt, withVisualRand } from '../../src/lib/random.ts';
import { CELL, MAP_WIDTH as W, cellCenter } from '../../src/lib/world.ts';
import { PLACES, gen, loadEnv } from './gen-places.ts';

it('水時計をまたがず、間に別の塔が立つ時は一度に越えない。一つの屋根には一本だけ', () => {
  const roofs = [13, 31, 51].map((z) => ({ x: 25, z, height: 5 }));
  expect(aqueducts(roofs.slice(1), 25, 41)).toEqual([]);
  expect(aqueducts([roofs[0], roofs[2]], 48, 41)).toHaveLength(1);
  const links = aqueducts(roofs, 48, 41);
  expect(links).toHaveLength(1);
  expect(links[0]).toMatchObject({ a: roofs[1], b: roofs[2] });
  expect(aqueducts([roofs[0], { x: 49, z: 37, height: 4 }], 12, 41)).toEqual([]);
});

it('水路の高さ、文字を結ぶマス、上限を保つ。低い天井の時は架けない', async () => {
  const env = await loadEnv(),
    town = PLACES.find((p) => p.inter?.key === 'town');
  const layouts = new Set();
  for (const seed of [6, 202, 644, 659, 675, 117926, 117927]) {
    const l = gen(env, seed, town, seed).level;
    const before = randAt(),
      r = l.rooms[1],
      [x, z] = cellCenter(r.cy * W + r.cx);
    const roofs = [],
      pendants = [];
    const draw = () =>
      hall(
        l,
        true,
        seed,
        (px, y, pz, _a, size, ch) => {
          if (size === 0.54 && (ch === 'ᛏ' || ch === 'ᛜ')) roofs.push({ x: px, z: pz, height: y - 1.62 });
          if (ch === 'ᛜ' && size > 0.8) pendants.push([px, pz]);
        },
        [],
      );
    draw();
    const links = aqueducts(roofs, x, z);
    expect(links.length).toBeGreaterThan(0);
    expect(links.length).toBeLessThanOrEqual(3);
    expect(pendants).toEqual(links.map(({ a, b }) => [(a.x + b.x) / 2, (a.z + b.z) / 2]));
    layouts.add(JSON.stringify(pendants));
    const seen = new Set();
    withVisualRand(
      () => {
        throw Error('乱数を使わない');
      },
      () => {
        for (const link of links)
          drawAqueduct(link, (px, y, pz, yaw, size, ch, _c, _glow, i) => {
            const key = [px, y, pz, yaw].map((k) => k.toFixed(4)).join(',');
            if (
              seen.has(key) ||
              Math.floor(px / CELL) + W * Math.floor(pz / CELL) !== i ||
              Math.hypot(px - x, pz - z) < 8 ||
              y - size / 2 < 3.5 ||
              y + size / 2 > l.ceil[i]
            )
              throw Error([seed, ch, i, key].join(' '));
            seen.add(key);
          });
      },
    );
    expect(seen.size).toBeLessThan(2600);
    expect(randAt()).toBe(before);
    l.ceil.fill(8);
    pendants.length = 0;
    draw();
    expect(pendants).toEqual([]);
  }
  expect(layouts.size).toBeGreaterThan(1);
});
