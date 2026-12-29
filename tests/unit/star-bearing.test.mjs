import { it, expect } from 'vitest';
import { clearAhead } from '../../src/lib/arrival.ts';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { generate, levelSeed, openLostBranch } from '../../src/lib/levels.ts';
import { randAt } from '../../src/lib/random.ts';
import { unsafeFloor } from '../../src/lib/routes.ts';
import { starBearing, starPath, starWell } from '../../src/lib/star-well.ts';
import { adventure, currentLocation } from '../../src/lib/state.ts';
import { cellCenter, MAP_WIDTH as W } from '../../src/lib/world.ts';

function shrine(seed, layout) {
  adventure.runSeed = seed;
  adventure.runState = { taken: new Set(), lordsDone: new Set(), layout, startChosen: true, altar1: true };
  Object.assign(currentLocation, { depth: 5, inter: { key: 'oracle', after: 5 }, branch: null, realm: null });
  const l = generate(levelSeed(), 5);
  currentLocation.level = l;
  openLostBranch();
  placeRunesForLevel();
  return l;
}

it('泉へ続く星を正面に入れ、6m以上進める。前の探索での視線や部屋の抽選はそのまま', () => {
  let turned = 0;
  for (const seed of [6, 202, 641, 644, 384139, 117921, 679, 524619899]) {
    const old = shrine(seed, 12);
    const before = randAt();
    const l = shrine(seed, 13);
    expect(old.entryYaw).toBeUndefined();
    expect(l.startYaw).toBe(old.startYaw);
    expect(l.tile).toEqual(old.tile);
    expect(l.spawns).toEqual(old.spawns);
    expect(l.items).toEqual(old.items);
    const [x, z] = cellCenter(l.start),
      yaw = l.entryYaw ?? l.startYaw;
    if (Math.cos(yaw - l.startYaw) < 0.95) turned++;
    const avoid = unsafeFloor(l);
    avoid.add(l.stairs);
    for (const trap of l.traps) avoid.add(trap.i);
    expect(clearAhead(l, l.start, yaw, 6, avoid, l.gate?.cell)).toBe(6);
    const room = l.rooms.find((r) => r.vault?.k === 'oracle');
    const path = starPath(l, room.valtar[0]);
    const forward = path.slice(1, 9).some((i) => {
      const [u, v] = cellCenter(i);
      return (x - u) * Math.sin(yaw) + (z - v) * Math.cos(yaw) > 0.95 * Math.hypot(u - x, v - z);
    });
    expect(forward).toBe(true);
    const turn = path.findIndex((i) => l.roomOf[i] !== l.roomOf[l.start]);
    const frames = [];
    starWell(l, levelSeed(), (...args) => frames.push(args), []);
    expect(frames.some(([, , , , size, ch, , , i]) => i === path[turn - 1] && ch === 'ᛜ' && size >= 0.5)).toBe(true);
    expect(randAt()).toBe(before);
  }
  expect(turned).toBeGreaterThan(0);
});

it('星の道をたどれない入口では、元からある通りを向く', () => {
  const l = shrine(644, 13);
  const i = l.start;
  l.solid = new Map([i - 1, i + 1, i - W, i + W].map((j) => [j, 1]));
  expect(starBearing(l)).toBe(l.startYaw);
});
