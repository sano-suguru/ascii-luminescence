import { expect, it } from 'vitest';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { generate, levelSeed } from '../../src/lib/levels.ts';
import { canStep, walkSteps } from '../../src/lib/monsters.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { randAt } from '../../src/lib/random.ts';
import { distances, steps, unsafeFloor } from '../../src/lib/routes.ts';
import { adventure, currentLocation } from '../../src/lib/state.ts';
import { LQ_BOG, LQ_LAVA, SF_FOLIAGE, SF_FUNGFOR, LQ_DEEP, MAP_WIDTH as W } from '../../src/lib/world.ts';

function visit(seed, depth, key, layout) {
  adventure.runSeed = seed;
  adventure.runState = { layout, taken: new Set(), lordsDone: new Set() };
  Object.assign(currentLocation, { depth, branch: { key, lvl: 2, len: 2, ret: depth + 1 }, inter: null, realm: null });
  const l = generate(levelSeed(), depth);
  currentLocation.level = l;
  const lord = l.spawns.find((m) => m.key === 'lord');
  const seat = lord.cx + lord.cz * W;
  if (layout < 5) expect(lord.camp).toBeUndefined();
  return { l, seat, after: randAt() };
}

it.each([
  [651, 2, 'crypt', 1055],
  [54108, 4, 'lair', 1022],
  [54104, 5, 'nest', 1054],
  [54107, 9, 'snake', 222],
])('シード%i、深度%i %s の旧探索は同じ位置、新規なら主の横に回り込める', (seed, depth, key, home) => {
  const old = visit(seed, depth, key, 4);
  expect(old.seat).toBe(home);
  const { l, seat, after } = visit(seed, depth, key, 5);
  expect(seat).not.toBe(home);
  expect(l.spawns.find((s) => s.key === 'lord').camp).toBe(seat);
  expect(after).toBe(old.after);
  expect(l.spawns.filter((m) => m.key !== 'lord')).toEqual(old.l.spawns.filter((m) => m.key !== 'lord'));
  const blocked = unsafeFloor(l);
  for (const i of [l.stairs, l.upstairs, l.gate?.cell, l.portal?.cell]) if (i >= 0) blocked.add(i);
  const reach = distances(l, l.start, blocked);
  for (const d of [0, ...steps]) expect(reach[seat + d]).toBeGreaterThan(0);
  expect(l.items.some((o) => o.i === seat) || l.traps.some((t) => t.i === seat)).toBe(false);
  expect(l.liquid[seat]).toBe(0);
  expect(l.spawns.filter((m) => m.cx + m.cz * W === seat)).toHaveLength(1);
  expect(visit(seed, depth, key, 5).seat).toBe(seat);
});

it.each([
  [54124, 6],
  [669, 6],
  [54308, 7],
])('%i の深みの主は自分の池に残り、溶岩でも池が消えない', (seed, depth) => {
  const old = visit(seed, depth, 'sunken', 4);
  expect(unsafeFloor(old.l).has(old.seat)).toBe(true);
  const { l, seat, after } = visit(seed, depth, 'sunken', 5);
  expect(after).toBe(old.after);
  expect(seat).toBe(old.seat);
  expect(l.liquid[seat]).toBe(LQ_DEEP);
  expect(unsafeFloor(l).has(seat)).toBe(false);
});

it.each([
  [648, 9, 'snake', 'S'],
  [68213, 2, 'crypt', 'S'],
  [68146, 4, 'lair', 'r'],
  [68135, 7, 'sunken', 'e'],
  [68780, 7, 'sunken', 'f'],
  [69041, 7, 'nest', 'S'],
  [69096, 8, 'snake', 'n'],
])('祭壇の番人・移動した群れ・水中の生き物と主を重ねない %i 深度%i %s', (seed, depth, key, guest) => {
  const { l, seat } = visit(seed, depth, key, 5);
  const before = l.spawns.length;
  const here = (m) => m.cx + m.cz * W;
  placeRunesForLevel();
  expect(l.spawns.length).toBeGreaterThanOrEqual(before);
  expect(l.spawns.filter((m) => here(m) === seat).map((m) => m.key)).toEqual(['lord']);
  const actors = l.spawns.filter((m) => m.key === guest);
  expect(actors.length).toBeGreaterThan(0);
  if (guest === 'e') for (const m of actors) expect(l.liquid[here(m)]).toBe(LQ_DEEP);
  for (const m of actors) if (m.home !== undefined) expect(l.roomOf[here(m)]).toBe(m.home);
});

it('別の部屋に移された番人が元の部屋に縛られない', () => {
  const { l } = visit(68215, 6, 'sunken', 5);
  placeRunesForLevel();
  const guard = l.items.find((i) => i.i === 1829).guardG;
  expect(guard).toBeDefined();
  const group = l.spawns.filter((m) => m.g === guard);
  expect(group).toHaveLength(3);
  for (const m of group) {
    const at = m.cx + m.cz * W;
    expect(steps.some((step) => canStep({ ty: MONSTER_TYPES[m.key], home: m.home }, at + step))).toBe(true);
  }
});

it.each([12, 13])('手順 %i。沼に囲まれても蛇の女王は出られる。従うナーガは深い泥に入らない', (layout) => {
  const { l, seat } = visit(1067645596, 9, 'snake', layout);
  expect(seat).toBe(707);
  const queen = { ty: MONSTER_TYPES.lord };
  expect(queen.ty.form).toBe('nagaqueen');
  const bog = steps.map((d) => seat + d).filter((c) => l.liquid[c] === LQ_BOG);
  expect(bog).toHaveLength(4);
  expect(steps.some((d) => canStep({ ty: MONSTER_TYPES.N }, seat + d))).toBe(false);
  const c = bog.find((q) => canStep(queen, q));
  expect(c).toBeDefined();
  expect(walkSteps(queen, [seat], l.tile.length)[l.start]).toBeGreaterThan(0);
  l.liquid[c] = LQ_LAVA;
  expect(canStep(queen, c)).toBe(false);
});

it.each([
  [2231114310, 854],
  [2074946629, 1301],
])('印の上から一歩も動けなかった不死の王を印の外へ置く %i', (seed, oldSeat) => {
  const old = visit(seed, 3, 'crypt', 12);
  expect(old.seat).toBe(oldSeat);
  expect(old.l.glyph[oldSeat]).toBeTruthy();
  const { l, seat, after } = visit(seed, 3, 'crypt', 13);
  expect(seat).not.toBe(oldSeat);
  expect(l.glyph[seat]).toBeFalsy();
  expect(l.glyph[oldSeat]).toBe(old.l.glyph[oldSeat]);
  expect(after).toBe(old.after);
  expect(walkSteps({ ty: MONSTER_TYPES.lord }, [seat], l.tile.length)[l.start]).toBeGreaterThan(0);
  placeRunesForLevel();
  expect(l.items.some((o) => o.i === seat)).toBe(false);
});

it.each([
  [202, 9, 'snake'],
  [641, 4, 'lair'],
  [6, 4, 'lair'],
])('主の姿と初めの一歩が草に隠れない %i %i %s', (seed, depth, key) => {
  const old = visit(seed, depth, key, 12);
  const tall = (l, i) => [SF_FOLIAGE, SF_FUNGFOR].includes(l.surface[i]) && !l.liquid[i];
  expect(tall(old.l, old.seat)).toBe(true);
  const { l, seat, after } = visit(seed, depth, key, 13);
  expect(old.seat).toBe(seat);
  expect(after).toBe(old.after);
  expect(l.spawns).toEqual(old.l.spawns);
  expect(tall(l, seat)).toBe(false);
  for (const d of steps) if (canStep({ ty: MONSTER_TYPES.lord }, seat + d)) expect(tall(l, seat + d)).toBe(false);
  let cover = 0;
  for (let i = 0; i < l.tile.length; i++) {
    if (!tall(old.l, i)) continue;
    const x = (i % W) - (seat % W),
      z = Math.floor(i / W) - Math.floor(seat / W);
    if (x * x + z * z <= 5) continue;
    expect(l.surface[i]).toBe(old.l.surface[i]);
    cover++;
  }
  expect(cover).toBeGreaterThan(0);
});
