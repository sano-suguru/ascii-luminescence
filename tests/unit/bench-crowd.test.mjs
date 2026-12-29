import { expect, it } from 'vitest';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { benchCrowd, bossInView, sameScene } from '../../tools/bench-scene.mjs';

function cave() {
  const monsters = [];
  const w = 16;
  const game = {
    size: () => ({ w, h: 8 }),
    cell: (i) => ({
      x: 1 + 2 * (i % w),
      z: 1 + 2 * Math.floor(i / w),
      floor: true,
      seen: i % 5 !== 1,
      water: i % 11 === 0,
      tall: i % 13 === 0,
      bog: i % 17 === 0,
      fire: i % 7 === 0 ? 1 : 0,
    }),
    state: () => ({ pos: [7, 5], monsters }),
    clearAll: () => {
      monsters.length = 0;
    },
    fov: () => {},
    summon: (key, i) => {
      if (!Object.hasOwn(MONSTER_TYPES, key)) return '不明';
      const { x, z } = game.cell(i);
      return monsters.push([key, x, z]);
    },
  };
  return game;
}
it('12体全員が陸の種類で、見えている別々の足場から始まる', () => {
  const game = cave();
  const { lineup } = benchCrowd(game);
  expect(lineup).toHaveLength(12);
  expect(new Set(lineup.map(([, c]) => c)).size).toBe(12);
  for (const [k, i] of lineup) {
    const ty = MONSTER_TYPES[k];
    expect(ty.habitat || ty.critter || ty.peaceful).toBeFalsy();
    expect(game.cell(i)).toMatchObject({ floor: true, seen: true, tall: false, water: false, bog: false, fire: 0 });
  }
  expect(benchCrowd(game).lineup).toEqual(lineup);
});
it('呼べない種類、数の不足、種類と座標の食い違い、床不足は計測しない', () => {
  const game = cave();
  expect(benchCrowd({ ...game, summon: () => '不明' }).error).toContain('置けない');
  expect(benchCrowd({ ...game, summon: () => 1 }).error).toContain('0 体');
  expect(benchCrowd({ ...game, summon: (key, i) => game.summon(key, i + 1) }).error).toContain('配置');
  expect(benchCrowd({ ...game, summon: (_, i) => game.summon('k', i) }).error).toContain('種類');
  expect(benchCrowd({ ...game, cell: () => ({}) }).error).toContain('床');
});
it('12体の記録を、旧版の9体や、別の位置・画質・枚数・長さと並べない', () => {
  const one = { low: false, frameCount: 4, sec: 6 };
  const full = { ...one, ...benchCrowd(cave()) };
  expect(sameScene({}, one)).toBe(true);
  expect(sameScene(full, structuredClone(full))).toBe(true);
  for (const before of [
    one,
    { ...full, query: 'seed=1' },
    { ...full, form: 'nagaqueen' },
    { ...full, low: true },
    { ...full, portrait: true },
    { ...full, frameCount: 1 },
    { ...full, sec: 1 },
    { ...full, lineup: full.lineup.slice().reverse() },
  ])
    expect(sameScene(before, full)).toBe(false);
});

it('主を見失ったときや、まだ変身していないときは別の姿の値を残さない', () => {
  const run = { target: 'final', form: 'shadowbeast' };
  const foe = { key: 'final', front: true, x: 6, z: 8 };
  const view = { glyphs: 235, form: run.form, cut: 0.42 };
  const game = { eyes: () => ({ mobs: [foe] }), monsterView: () => view, state: () => ({ pos: [3, 4] }) };
  expect(bossInView(run, game)).toEqual({ distance: 5, pos: [3, 4], foe: [6, 8], cut: 0.42 });
  for (const mobs of [[], [{ ...foe, key: 'lord' }], [{ ...foe, front: false }]]) {
    expect(bossInView(run, { ...game, eyes: () => ({ mobs }) }).error).toContain('見えない');
  }
  for (const change of [{ glyphs: 0 }, { cut: 0.5 }, { cut: 1 }, { form: 'shadowking' }]) {
    expect(bossInView(run, { ...game, monsterView: () => ({ ...view, ...change }) }).error).toContain('姿');
  }
});
