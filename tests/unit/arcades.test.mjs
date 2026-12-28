import { expect, it } from 'vitest';
import { arcadeArt } from '../../src/lib/arcade-art.ts';
import { arcadeBays, arcadePlan } from '../../src/lib/arcades.ts';
import { generate, levelSeed } from '../../src/lib/levels.ts';
import { randAt } from '../../src/lib/random.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { adventure, currentLocation } from '../../src/lib/state.ts';
import { MAP_WIDTH as W, TILE_PILLAR } from '../../src/lib/world.ts';

function hall(seed, depth, layout) {
  adventure.runSeed = seed;
  adventure.runState = { layout, taken: new Set(), lordsDone: new Set() };
  Object.assign(currentLocation, { depth, branch: null, inter: null, realm: null });
  const l = generate(levelSeed(), depth);
  const room = l.rooms[l.roomOf[l.start]];
  return { l, room };
}

it('同じ探索の廃墟は中央を通っても、外を回っても三階で違う形の柱に出会う', () => {
  const seen = new Set();
  for (let seed = 0; seed < 80; seed++) {
    const plans = [6, 7, 8].map((depth) => arcadePlan(seed, depth, false, 0));
    seen.add(plans.join());
    expect(new Set(plans).size).toBe(3);
  }
  expect(seen.size).toBe(6);
  for (const w of [9, 13, 18])
    for (const h of [9, 15, 18]) {
      const room = { x: 4, y: 4, cx: 4 + (w >> 1), cy: 4 + (h >> 1), w, h };
      for (const plan of ['nave', 'rays', 'ring']) {
        const bays = arcadeBays(room, plan);
        if (w === 9 && h === 9 && plan === 'nave') expect(bays).toHaveLength(2);
        else expect(bays.length).toBeGreaterThanOrEqual(4);
        for (const [a, b] of bays) {
          expect(a).not.toBe(b);
          for (const i of [a, b]) {
            const x = i % W,
              z = Math.floor(i / W);
            if (
              x <= room.x ||
              x >= room.x + w - 1 ||
              z <= room.y ||
              z >= room.y + h - 1 ||
              Math.abs(x - room.cx) < 2 ||
              Math.abs(z - room.cy) < 2
            )
              throw Error('柱が外周か中央の通り道に重なった');
          }
        }
      }
    }
});

it.each([
  [6, 'rays', 25],
  [7, 'ring', 25],
  [8, 'nave', 15],
])('深度%iで古い探索は残し、新しい探索には%sを建てる', (depth, plan, count) => {
  const old = hall(641, depth, 5);
  expect(old.room.arcade).toBeUndefined();
  let posts = 0;
  for (let i = 0; i < old.l.tile.length; i++) if (old.l.roomOf[i] === old.l.roomOf[old.l.start] && old.l.tile[i] === TILE_PILLAR) posts++;
  expect(posts).toBe(count);
  const { l, room } = hall(641, depth, 6);
  expect(room.arcade).toBe(plan);
  expect(distances(l, l.start, unsafeFloor(l))[l.stairs]).toBeGreaterThan(0);
  for (const i of new Set(arcadeBays(room, plan).flat())) expect(l.tile[i]).toBe(TILE_PILLAR);
  const before = randAt();
  let marks = 0;
  arcadeArt(l, (_x, y, _z, _yaw, size, _ch, _color, _e, i) => {
    if (!(y - size * 0.5 > 2.4 && y + 0.5 * size < l.ceil[i])) throw Error('梁が天井か目線に重なった');
    marks++;
  });
  expect(marks).toBeGreaterThan(0);
  expect(randAt()).toBe(before);
});

it('柱を一本しか残せなかった場合は梁を宙に浮かせない', () => {
  const { l, room } = hall(641, 6, 6);
  const tile = new Uint8Array(l.tile.length);
  tile[arcadeBays(room, room.arcade)[0][0]] = TILE_PILLAR;
  let count = 0;
  arcadeArt({ ...l, tile }, () => count++);
  expect(count).toBe(0);
});
