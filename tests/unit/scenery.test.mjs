import { expect, it } from 'vitest';
import { frameDoors } from '../../src/lib/architecture.ts';
import { spans, suspensionSpans } from '../../src/lib/bridges.ts';
import { RUNE_CHARS } from '../../src/lib/glyphs.ts';
import { branchScene, firstScene, landmarks, throneCell } from '../../src/lib/landmarks.ts';
import { randAt, withVisualRand } from '../../src/lib/random.ts';
import { buildScenery, overhead } from '../../src/lib/scenery.ts';
import { CELL_COUNT, MAP_WIDTH, TILE_FLOOR, blocksWalk } from '../../src/lib/world.ts';
import { PLACES, gen, isFinal, loadEnv } from './gen-places.ts';

it('広間の前に低い梁がある時だけ、見通せる高さで舟を吊る', () => {
  const start = 6 * MAP_WIDTH + 3,
    target = start + 8;
  const l = {
    start,
    tile: new Uint8Array(CELL_COUNT).fill(TILE_FLOOR),
    ceil: new Float32Array(CELL_COUNT).fill(8),
  };
  expect(overhead(l, target)).toBe(8);
  l.ceil[start + 6] = 3.5;
  const near = overhead(l, target);
  expect(near).toBeGreaterThan(3.5);
  expect(near).toBeLessThan(4.1);
  l.ceil[start + 6] = 8;
  l.ceil[start + 2] = 3.5;
  expect(overhead(l, target)).toBeGreaterThan(near);
  expect(overhead(l, start)).toBe(8);
});

it.each([
  ['maze', 1, 2],
  ['cavern', 3, 3],
  ['ruins', 6, 3],
  ['magma', 9, 3],
])('%s では同じ旅の各階で最初に出会う形が異なり、順序は六通り', (region, first, length) => {
  const orders = new Set();
  const state = randAt();
  for (let run = 0; run < 128; run++) {
    const order = Array.from({ length }, (_, i) => firstScene(region, run, first + i).kind);
    expect(new Set(order).size).toBe(length);
    orders.add(order.join(','));
  }
  expect(orders.size).toBe(6);
  expect(randAt()).toBe(state);
});

it.each(['crypt', 'lair', 'nest', 'snake', 'sunken'])('%s では上の階と下の階で別の目印に出会う。順番は探索ごとに入れ替わる', (region) => {
  const before = randAt(),
    orders = new Set();
  for (let seed = 0; seed < 128; seed++) {
    const order = [1, 2].map((lvl) => branchScene(region, seed, lvl));
    expect(order).not.toContain(undefined);
    expect(new Set(order).size).toBe(2);
    orders.add(order.join('/'));
  }
  expect(orders.size).toBe(2);
  expect(randAt()).toBe(before);
});

it('風景の組み立ては全地域で生成・進行の乱数に触れず、通れる場所の上に広さを測って印を置く', async () => {
  const env = await loadEnv();
  const variants = new Set();
  for (const [i, place] of PLACES.entries()) {
    const seed = 3299 + i * 13,
      l = gen(env, seed, place).level,
      journey = { runSeed: 202, depth: place.depth },
      region = place.branch?.key ?? place.realm?.key ?? place.inter?.key ?? l.stratum.k;
    const before = { tile: l.tile.slice(), liquid: l.liquid.slice(), solid: new Map(l.solid), doors: structuredClone(l.doors) };
    if (isFinal(place)) l.finalVault = true;
    let marks = 0;
    const write = (x, y, z, yaw, size, ch, tint, glow, ref) => {
      if (!(
        size > 0 &&
        glow >= 0 &&
        Number.isInteger(ref) &&
        ref >= 0 &&
        ref < CELL_COUNT &&
        [x, y, z, yaw, size, ...tint, glow].every(Number.isFinite)
      ))
        throw new Error(JSON.stringify({ region, x, y, z, yaw, size, tint, glow, ref }));
      if (!/^[!-~]$/u.test(ch) && !RUNE_CHARS.includes(ch)) throw new Error(region + '：' + ch);
      marks++;
    };
    const at = randAt();
    const { sites, beams } = withVisualRand(
      () => {
        throw new Error('周りの演出の乱数に依存している');
      },
      () => {
        frameDoors(l, write);
        return { sites: landmarks(l, seed, journey), beams: buildScenery(l, region, seed, write, journey) };
      },
    );
    expect(randAt()).toBe(at);
    expect(sites).toEqual(landmarks(l, seed, journey));
    const geometry = ({ cell, yaw, height, span }) => [cell, yaw, height, span];
    // 灯籠などの配置に使う場所は、意匠を変えても同じ。
    expect(sites.map(geometry)).toEqual(landmarks(l, seed).map(geometry));
    expect(sites.map(geometry)).toEqual(landmarks(l, seed, { ...journey, runSeed: 77 }).map(geometry));
    if (place.inter || place.branch || place.realm) expect(sites).toEqual(landmarks(l, seed));
    expect(sites.length, region).toBeGreaterThan(0);
    for (const s of sites) {
      const c = s.cell;
      expect(l.tile[c]).toBe(TILE_FLOOR);
      expect(l.solid.has(c) || blocksWalk(l.liquid[c]) || !!l.bridge[c]).toBe(false);
      expect(s.span).toBeGreaterThanOrEqual(3);
      expect(s.height).toBeGreaterThanOrEqual(3.1);
      variants.add(s.variant);
    }
    for (const b of beams) {
      if (!(
        b.width > 0 &&
        b.height > 0 &&
        [b.x, b.y, b.z, b.width, b.height, b.light, ...b.color, b.leanX, b.leanZ].every(Number.isFinite)
      ))
        throw new Error(region + '：' + JSON.stringify(b));
    }
    expect(marks, region).toBeGreaterThan(0);
    expect(marks, region).toBeLessThan(42000);
    if (place.branch) {
      const walk = { ...journey, branch: place.branch };
      const named = landmarks(l, seed, walk);
      expect(named[0].kind).toBe(branchScene(region, journey.runSeed, place.branch.lvl));
      expect(named.map(geometry)).toEqual(sites.map(geometry));
      const count = marks;
      withVisualRand(
        () => {
          throw new Error('支道の風景が演出の乱数に依存している');
        },
        () => buildScenery(l, region, seed, write, walk),
      );
      expect(marks - count).toBeGreaterThan(0);
      expect(marks - count).toBeLessThan(42000);
      expect(randAt()).toBe(at);
    }

    expect(l.tile).toEqual(before.tile);
    expect(l.liquid).toEqual(before.liquid);
    expect(l.solid).toEqual(before.solid);
    expect(l.doors).toEqual(before.doors);
  }
  expect(variants).toEqual(new Set([0, 1, 2]));
}, 30000);

it('崖を渡る鎖は同じ向きの橋にだけ掛け、分岐・曲がり角で別の橋に分ける', () => {
  const bridge = new Uint8Array(CELL_COUNT),
    bridgeDir = new Uint8Array(CELL_COUNT),
    a = 14 * MAP_WIDTH + 9;
  for (const j of [0, 1, 2, 3, 6, 10, 11, 12]) bridge[a + j] = 1;
  for (const j of [0, 1, 2]) bridge[a + 4 + j * MAP_WIDTH] = bridgeDir[a + 4 + j * MAP_WIDTH] = 1;
  expect(spans({ bridge, bridgeDir })).toEqual([
    { first: a, length: 4, along: 1 },
    { first: a + 4, length: 3, along: MAP_WIDTH },
    { first: a + 10, length: 3, along: 1 },
  ]);
});

it('王の影と冠の中心を選ぶときは高くても柱・水・壁に囲まれた場所を避ける', () => {
  const tile = new Uint8Array(CELL_COUNT),
    ceil = new Float32Array(CELL_COUNT),
    liquid = new Uint8Array(CELL_COUNT);
  const stairs = 431,
    middle = 12 * MAP_WIDTH + 26;
  tile[stairs] = TILE_FLOOR;
  ceil[stairs] = 4;
  for (let x = -3; x <= 3; x++)
    for (let z = -3; z <= 3; z++) {
      const i = middle + z * MAP_WIDTH + x;
      tile[i] = TILE_FLOOR;
      ceil[i] = 12;
    }
  const other = middle + 23;
  tile[other] = TILE_FLOOR;
  ceil[other] = 18;
  const room = { tile, ceil, stairs, liquid, solid: new Set() };
  expect(throneCell(room)).toBe(middle);
  liquid[middle] = 1;
  expect(throneCell(room)).not.toBe(middle);
});
it('入口の正面と遠くの長い橋を残し、並んだ鎖と王座を横切る鎖を避ける', () => {
  const at = (x, z) => x + z * MAP_WIDTH;
  const across = (x, z, length) => ({ first: at(x, z), along: 1, length });
  const l = { start: at(13, 7), startYaw: Math.PI, upstairs: -1 };
  const near = across(13, 13, 6),
    beside = across(13, 16, 7),
    distant = across(28, 28, 14);
  const over = across(32, 6, 20);
  const spans = [beside, over, distant, near];
  const plain = suspensionSpans(l, spans, null);
  expect(plain).toContain(near);
  expect(plain).toContain(over);
  expect(plain).not.toContain(beside);
  const royal = suspensionSpans(l, spans, at(42, 6));
  expect(royal).toContain(distant);
  expect(royal).not.toContain(over);
  expect(royal).toContain(near);
  expect(spans).toEqual([beside, over, distant, near]);
});
