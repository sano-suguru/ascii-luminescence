import { describe, expect, it } from 'vitest';
import * as AL from '../../src/lib/altars.ts';
import { lookup } from '../../src/lib/array.ts';
import { MSTAT, MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { graveRune } from '../../src/lib/gear.ts';
import { levelSeed } from '../../src/lib/levels.ts';
import { statOf } from '../../src/lib/monsters.ts';
import { adventure, currentLocation, gear } from '../../src/lib/state.ts';
import { trialOn } from '../../src/lib/unlocks.ts';
import { placeCases, smallCases } from './place-cases.ts';
import { gen, loadEnv } from './gen-places.ts';
import { caseOut } from './case-out.mjs';

const fnv = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
};
const F = { ...AL, levelSeed, statOf, graveRune, trialOn };

describe('階のシード・生き物の強さ・墓のルーン', () => {
  it('階のシードは 0 にならない（計算が 0 になる時は 1）', () => {
    const keep = [adventure.runSeed, currentLocation.depth, currentLocation.branch, currentLocation.realm, currentLocation.inter] as const;
    try {
      Object.assign(currentLocation, { depth: 0, branch: null, realm: null, inter: null });
      adventure.runSeed = 0;
      expect(levelSeed()).toBe(1);
    } finally {
      [adventure.runSeed, currentLocation.depth, currentLocation.branch, currentLocation.realm, currentLocation.inter] = keep;
    }
  });
  it('強さの表には、王の影の2つの姿と、試しの間の的もある。表に無い種類は並の強さ', () => {
    expect([MSTAT['final'], MSTAT['final2'], MSTAT['dummyT']]).toEqual([
      [320, 6, 11, 1.7],
      [320, 8, 14, 1.25],
      [60, 0, 0, 99],
    ]);
    expect(statOf({ ty: lookup(MONSTER_TYPES, 'r'), key: 'nope' })).toEqual([12, 2, 5, 1.2]);
  });
  it('墓のルーンは強い版でなくなり、特性はそれぞれ1段下がる（0段の特性は消える）', () => {
    const ru = graveRune({
      type: 'blade',
      strong: true,
      traits: [
        { k: 'a', lv: 3 },
        { k: 'b', lv: 1 },
      ],
    });
    expect([ru.strong, ru.traits]).toEqual([false, [{ k: 'a', lv: 2 }]]);
  });
});

describe('危ない床に重なった祭壇', () => {
  it.each([
    [36, 7, 469, 0],
    [9, 5, 2060, 0],
    [10, 2, 1376, 1],
    [49, 6, 539, 1],
  ] as const)('探索シード %i で入口から祭壇を移し、組・選択肢の乱数・取得済みの記録を保つ', async (run, depth, from, layout) => {
    const env = await loadEnv(),
      keep = { depth: currentLocation.depth, level: currentLocation.level },
      { runSeed, runState } = adventure,
      uid = gear.runeUid;
    try {
      currentLocation.depth = depth;
      adventure.runSeed = run;
      adventure.runState = { ...runState, taken: new Set() };
      const seed = levelSeed();
      const enter = () => {
        const level = gen(env, seed, { depth }, run, layout).level;
        currentLocation.level = level;
        AL.placeRunesForLevel();
        return level;
      };
      const first = enter(),
        group = first.items.filter((it) => it.altarSeedCell === from);
      expect([first.bstairs?.cell, first.portal?.cell]).toContain(from);
      expect(group.map((it) => it.slot)).toEqual([0, 1, 2]);
      const destination = group[0]?.i;
      expect(destination).not.toBe(from);
      expect(group.every((it) => it.i === destination && !it.taken)).toBe(true);
      for (const it of group) adventure.runState.taken.add(seed + ':' + first.items.indexOf(it) + ':' + it.kind);
      const again = enter();
      expect(again.items.filter((it) => it.taken).map((it) => it.i)).toEqual([destination, destination, destination]);
    } finally {
      Object.assign(currentLocation, keep);
      Object.assign(adventure, { runSeed, runState });
      gear.runeUid = uid;
    }
  });
});

describe('指紋', () => {
  it('階のシード・試練・墓のルーン（400の場合）と、生き物の強さ（全部の種類、試練のあり・なし）の指紋', () => {
    const all = smallCases(F, 400);
    caseOut('place-1', all);
    expect([fnv(all), all.length]).toEqual(['78dad0f0', 80908]);
  });
  it('階ごとに祭壇とルーンを置く（10シード×全部の場所、300の場合）の指紋', async () => {
    const all = await placeCases(F, 10),
      lines = all.split('\n'),
      count = (re: RegExp): number => lines.filter((l) => re.test(l)).length;
    // 場合が中身を通っているか：本道と脇道の祭壇・鍛えの祭壇・泉・墓・強敵の褒美・深さ1の台・最初の祭壇・十字路・階段の前の群れ・取った物が、それぞれ出てくる
    // 件数が変わった場合にも、比較に使う全行を下で書き出す。
    const counts = [
      lines.length,
      count(/altar\d+m/),
      count(/altar\d+s/),
      count(/"forge":true/),
      count(/"kind":"spring"/),
      count(/"kind":"grave"/),
      count(/"elitePrize":true/),
      count(/"pedestal":true/),
      count(/"altar1"/),
      count(/"hub":\{/),
      count(/"stairGuard":\d/),
      count(/"taken":true/),
    ];
    expect.soft(counts).toEqual([300, 232, 21, 27, 159, 46, 53, 6, 4, 139, 32, 60]);
    caseOut('place-2', all);
    expect([fnv(all), all.length]).toEqual(['eab9b5ed', 771091]);
  }, 60000);
});
