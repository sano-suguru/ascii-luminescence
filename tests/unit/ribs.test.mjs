import { expect, it } from 'vitest';
import { passageRibs, vaultPassages } from '../../src/lib/ribs.ts';
import { randAt } from '../../src/lib/random.ts';
import { CELL, CELL_COUNT, MAP_WIDTH as W, TILE_WALL, TILE_FLOOR, cellCenter } from '../../src/lib/world.ts';

const head = W * 9 + 9;
function passage() {
  const tile = new Uint8Array(CELL_COUNT).fill(TILE_WALL);
  for (let j = 0; j <= 8; j++) tile[head + j] = TILE_FLOOR;
  return {
    tile,
    liquid: new Uint8Array(CELL_COUNT),
    bridge: new Uint8Array(CELL_COUNT),
    vaultCell: new Uint8Array(CELL_COUNT),
    vein: new Uint8Array(CELL_COUNT),
    roomOf: new Int16Array(CELL_COUNT).fill(-1),
    ceil: new Float32Array(CELL_COUNT).fill(3.2),
    solid: new Map(),
    engr: new Map(),
    doors: [],
    start: head,
    stairs: head + 8,
  };
}
it('扉や窓、鉱脈のない石廊だけに間隔を空けて梁を渡し、足元を空ける', () => {
  const l = passage();
  const open = new Map();
  const cells = () => passageRibs(l, open).map((t) => t.cell - head);
  expect(cells()).toEqual([1, 4, 7]);
  l.doors.push({ i: head + 1, j: head + 2 });
  open.set(4 * (head + 3) + 2, {});
  l.vein[head + 4 - W] = 1;
  l.engr.set(4 * (head + 5) + 3, {});
  l.ceil[head + 6] = 2.8;
  expect(cells()).toEqual([7]);
  const faces = new Set();
  const before = randAt();
  for (let depth of [1, 2]) {
    const chars = [];
    vaultPassages(l, { runSeed: 651, depth }, open, (x, y, z, yaw, size, ch, col, power, i) => {
      const [a, b] = cellCenter(i);
      const gap = Math.max(Math.abs(a - x), Math.abs(b - z));
      if (i !== head + 7 || gap >= CELL / 2 || y + size / 2 > l.ceil[i] || y - size / 2 < 0 || (y - size / 2 < 2.07 && gap < 0.8))
        throw Error('柱と通路が重なる');
      chars.push(ch);
    });
    faces.add(chars.join(''));
  }
  expect(faces.size).toBe(2);
  expect(randAt()).toBe(before);
});

it.each([
  [1, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
])('曲がり角の先へ向かって両面の帯が上がる（%s, %s）', (dx, dz) => {
  const l = passage();
  l.tile.fill(TILE_WALL);
  for (const i of [head, head + dx, head + dz * W]) l.tile[i] = TILE_FLOOR;
  const marks = [];
  const [x, z] = cellCenter(head);
  const draw = () =>
    vaultPassages(l, { runSeed: 6, depth: 1 }, new Map(), (a, y, b, _, size, ch) => {
      if (ch === 'ᛜ') marks.push([Math.sign(a - x), Math.sign(b - z)]);
    });
  draw();
  expect(marks).toEqual(
    expect.arrayContaining([
      [dx, -dz],
      [-dx, dz],
    ]),
  );
  marks.length = 0;
  l.tile[head + dx] = TILE_WALL;
  draw();
  expect(marks).toEqual([]);
});
