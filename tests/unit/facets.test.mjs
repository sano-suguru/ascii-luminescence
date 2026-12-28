import { expect, it } from 'vitest';
import { crystalEdges } from '../../src/lib/facets.ts';
import { CELL, CELL_COUNT, MAP_WIDTH as W, TILE_CRYSTAL, TILE_FLOOR, TILE_WALL } from '../../src/lib/world.ts';

it('隣り合う結晶は外側の通路だけを縁取り、根元と壁の境に余分な線を引かない', () => {
  const tile = new Uint8Array(CELL_COUNT).fill(TILE_FLOOR),
    c = 12 * W + 7,
    right = c + 1;
  tile[c] = tile[right] = TILE_CRYSTAL;
  tile[c - W] = TILE_WALL;
  const xtalCol = new Map([c, right, right + 1].map((i) => [i, [0.9, 0.8, 1]]));
  const edges = new Set();
  let anchors = 0;
  crystalEdges({ tile, xtalCol }, (x, y, z, yaw, size, ch, tint, glow, i) => {
    const dx = Math.round(Math.sin(yaw)),
      dz = Math.round(Math.cos(yaw));
    if (
      Math.floor(x / CELL) + W * Math.floor(z / CELL) !== i ||
      tile[i] !== TILE_CRYSTAL ||
      y + 0.5 * size > 1.01 ||
      tile[i + dx + dz * W] !== TILE_FLOOR
    )
      throw Error('結晶の外に線がはみ出している');
    const to = i + dx + dz * W;
    edges.add(to);
    if (ch === '#') anchors++;
  });
  expect(edges).toEqual(new Set([c - 1, c + W, right + W, right - W, right + 1]));
  expect(anchors).toBe(edges.size);
});
