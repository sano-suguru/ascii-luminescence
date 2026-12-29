import { expect, it } from 'vitest';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { generate, levelSeed, openLostBranch } from '../../src/lib/levels.ts';
import { canStep } from '../../src/lib/monsters.ts';
import { adventure, currentLocation } from '../../src/lib/state.ts';
import { BRANCHES, MAP_WIDTH as W } from '../../src/lib/world.ts';

const cell = (m) => m.cx + m.cz * W;
const places = [
  [2450963363, 1, null, 0, 231, 'k'],
  [2487871455, 4, 'lair', 1, 563, 'S'],
  [6, 5, null, 0, 2576, 'e'],
  [202, 4, null, 0, 1175, 'e'],
  [6, 9, 'snake', 2, 565, 'N'],
  [641, 9, 'snake', 1, 1558, 'Ne'],
  [644, 6, 'nest', 1, 1421, 'ee'],
  [202, 4, 'lab', 0, 306, 'g'],
  [641, 3, 'crypt', 2, 296, 'S'],
];

it.each(places)(
  'シード %i、深さ %i、%s %i。以前の配置を再現し、新しい探索では敵全員が自分の足場に立つ',
  (seed, depth, key, lvl, at, keys) => {
    function build(layout) {
      adventure.runSeed = seed;
      adventure.runState = { taken: new Set(), lordsDone: new Set(), layout, startChosen: true, altar1: true };
      const branch = lvl ? { key, lvl, len: BRANCHES[key].len, ret: depth + 1 } : null;
      const realm = key && !lvl ? { key, ret: depth + 1 } : null;
      Object.assign(currentLocation, { depth, branch, inter: null, realm, monsters: [], nextMonsterSequence: 0 });
      const l = generate(levelSeed(), depth);
      currentLocation.level = l;
      openLostBranch();
      placeRunesForLevel();
      return l;
    }
    const prior = build(11);
    expect(
      prior.spawns
        .filter((m) => cell(m) === at)
        .map((m) => m.key)
        .join(''),
    ).toBe(keys);
    if (keys.length === 1) expect(canStep({ ty: MONSTER_TYPES[keys] }, at)).toBe(false);
    const now = build(12);
    expect(now.spawns.map((m) => m.key)).toEqual(prior.spawns.map((m) => m.key));
    const used = new Set([now.start, now.stairs, now.upstairs, now.gate?.cell, now.bstairs?.cell, now.portal?.cell]);
    for (const m of now.spawns) {
      const ty = MONSTER_TYPES[m.key];
      if (!ty || ty.peaceful || ty.critter || ty.watcher || ty.form === 'bloat' || ty.flier || m.key === 'lord') continue;
      const i = cell(m);
      expect(canStep({ ty, home: m.home }, i)).toBe(true);
      expect(used.has(i)).toBe(false);
      used.add(i);
    }
    expect(build(12).spawns).toEqual(now.spawns);
    expect(build(11).spawns).toEqual(prior.spawns);
  },
);
