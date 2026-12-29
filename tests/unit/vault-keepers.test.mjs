import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { generate, levelSeed, openLostBranch } from '../../src/lib/levels.ts';
import { canStep, makeMonster, walkSteps } from '../../src/lib/monsters.ts';
import { tallAt } from '../../src/lib/occlusion.ts';
import { vaultSprung } from '../../src/lib/pickup.ts';
import { adventure, currentLocation, player } from '../../src/lib/state.ts';
import { cellCenter, CURRENT_LAYOUT, MAP_WIDTH as W } from '../../src/lib/world.ts';
import { fakeDom } from './fight-cases.mjs';

beforeEach(() => vi.stubGlobal('document', fakeDom().document));
afterEach(() => vi.unstubAllGlobals());

function treasure(seed, depth = 5, branch = null) {
  adventure.runSeed = seed;
  adventure.runState = { taken: new Set(), lordsDone: new Set(), layout: CURRENT_LAYOUT, startChosen: true, altar1: true };
  Object.assign(currentLocation, { depth, branch, inter: null, realm: null, monsters: [], nextMonsterSequence: 0 });
  const l = generate(levelSeed(), depth);
  currentLocation.level = l;
  openLostBranch();
  placeRunesForLevel();
  const item = l.items.find((it) => it.vault);
  expect(item).toBeDefined();
  if (l.gate) l.gate.o = 1;
  [player.x, player.z] = cellCenter(item.i);
  currentLocation.monsters = l.spawns.map((s) => makeMonster(s));
  return { l, item: { ...item, ev: 'guard' } };
}

const cell = (m) => m.cx + m.cz * W;
function awaken(item) {
  const n = currentLocation.monsters.length;
  vaultSprung(item);
  return currentLocation.monsters.slice(n);
}

function checkPosts({ l, item }, n = 2) {
  const occupied = new Set([l.stairs, l.upstairs, l.bstairs?.cell, l.portal?.cell, l.gate?.cell, ...currentLocation.monsters.map(cell)]);
  const guards = awaken(item);
  expect(guards).toHaveLength(n);
  for (const m of guards) {
    const i = cell(m);
    expect(occupied.has(i)).toBe(false);
    expect(tallAt(i)).toBe(false);
    expect(canStep(m, i)).toBe(true);
    expect(walkSteps(m, [item.i], 10)[i]).toBeGreaterThan(0);
    occupied.add(i);
  }
  return guards;
}

it('沼の怪物のほうが強くても、宝物庫から歩ける地上の番人を選ぶ。茸の中や入口には立たない', () => {
  const t = treasure(644);
  expect(t.item.i).toBe(186);
  for (const m of currentLocation.monsters) if (m.key !== 'B' && m.key !== 'Zi') m.dead = true;
  const swamp = currentLocation.monsters.find((m) => m.key === 'B');
  swamp.maxHp = 100;
  const [first, second] = checkPosts(t);
  expect(first.maxHp).toBeLessThan(swamp.maxHp);
  expect(first.key).toBe('Zi');
  expect(second.key).toBe(first.key);
});

it('空いた場所が一つなら一体だけが起きる。ほかの生き物の上に重ねない', () => {
  const t = treasure(644);
  const empty = cell(checkPosts(t)[0]);
  currentLocation.monsters = [];
  for (const [i, steps] of walkSteps({ ty: {} }, [t.item.i], 10).entries())
    if (steps > 0 && i !== empty)
      currentLocation.monsters.push(makeMonster({ key: 'O', g: -1, lead: true, cx: i % W, cz: Math.floor(i / W) }));
  expect(cell(checkPosts(t, 1)[0])).toBe(empty);
});

it.each([641, 384139])('獣の巣の宝物庫が草や水に囲まれる周でも、出られる所から起きる（%i）', (seed) => {
  const t = treasure(seed, 4, { key: 'lair', lvl: 2, len: 2, ret: 5 });
  checkPosts(t);
});

it('陸の敵が残っていなければオーガを呼ぶ。前方が塞がっていれば壁の向こうから呼ばない', () => {
  const t = treasure(202, 3);
  currentLocation.monsters = [];
  for (const h of [0, 0.5]) {
    t.l.gate.o = h;
    checkPosts(t, 0);
  }
  t.l.gate.o = 1;
  expect(checkPosts(t).map((m) => m.key)).toEqual(['O', 'O']);
});
