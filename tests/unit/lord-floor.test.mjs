import { expect, it } from 'vitest';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { generate, levelSeed } from '../../src/lib/levels.ts';
import { canStep } from '../../src/lib/monsters.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { randAt } from '../../src/lib/random.ts';
import { distances, steps, unsafeFloor } from '../../src/lib/routes.ts';
import { adventure, currentLocation } from '../../src/lib/state.ts';
import { LQ_DEEP, MAP_WIDTH as W } from '../../src/lib/world.ts';

function visit(seed, depth, key, layout) {
  adventure.runSeed = seed;
  adventure.runState = { layout, taken: new Set(), lordsDone: new Set() };
  Object.assign(currentLocation, { depth, branch: { key, lvl: 2, len: 2, ret: depth + 1 }, inter: null, realm: null });
  const l = generate(levelSeed(), depth);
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
  currentLocation.level = l;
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
  currentLocation.level = l;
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
