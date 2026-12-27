import { expect, it } from 'vitest';
import { VM_MODELS, VM_ARM } from '../../src/lib/hands.ts';
import { drawSpellTrails } from '../../src/lib/fixtures.ts';
import { glyphParams, glyphColors } from '../../src/lib/particles.ts';
import { fight, graphics, renderCounts } from '../../src/lib/state.ts';
import { keyedRand, withVisualRand } from '../../src/lib/random.ts';
import { CALM } from '../../src/lib/calm.ts';

it('握りの節と、腕に沿って伸びる袖口の輪は別の文字で描く', () => {
  for (const w of ['blade', 'dash', 'gsword', 'rapid', 'orb', 'star', 'bare']) {
    const m = VM_MODELS[w].pts;
    const wrap = m.filter((p) => p[4] === 'wrap');
    const ring = wrap.filter((p) => p[3] === '(' || p[3] === ')');
    expect(ring.map((p) => p[3])).toEqual(['(', ')']);
    expect(ring[0][0]).toBeLessThan(ring[1][0]);
    expect(m.filter((p) => p[4] === 'knuckle').length).toBeGreaterThanOrEqual(3);
    expect(VM_ARM.has('wrap')).toBe(true);
    expect(VM_ARM.has('knuckle')).toBe(false);
  }
});

function trails(calm) {
  const prev = CALM.lv;
  CALM.lv = calm;
  renderCounts.dynamicGlyphCount = 0;
  graphics.camera = { position: { x: 1, y: 1, z: 2 } };
  const spell = { kind: 'orb', sp: { elem: 'fire' }, x: 1, y: 1 };
  fight.beamSegs = [];
  fight.projs = [
    { ...spell, z: 1.5 },
    { ...spell, z: -4 },
    { ...spell, moon: 3, z: 1 },
    { ...spell, z: 1, auto: true },
  ];
  try {
    withVisualRand(keyedRand('orb', 777), drawSpellTrails);
    const first = renderCounts.dynamicGlyphCount;
    fight.projs = [];
    fight.beamSegs = [
      {
        pts: [
          [1, 1, 1.7],
          [1, 1, -2],
          [1, 1, 1.4],
        ],
        col: [1, 1, 1],
        t: 0.1,
      },
    ];
    withVisualRand(keyedRand('beam', 778), drawSpellTrails);
    const size = Array.from({ length: renderCounts.dynamicGlyphCount }, (_, i) => glyphParams[4 * i + 1]);
    const red = size.map((_, i) => glyphColors[i * 3]);
    return { size, red, first };
  } finally {
    CALM.lv = prev;
  }
}
it('自分の光弾と跳ね返った光線が手前で視野を覆わず、遠くでは読める大きさを保つ', () => {
  const { size, red, first } = trails(0);
  expect(first).toBe(6);
  expect(size[0]).toBeLessThan(0.05);
  expect(size[1]).toBeCloseTo(0.32);
  expect(red[0]).toBeLessThan(red[1]);
  expect(Math.max(...size.slice(2, 6))).toBeLessThan(0.15);
  expect(size[first]).toBeLessThan(0.04);
  expect(Math.max(...size.slice(first))).toBeGreaterThanOrEqual(0.1);
  expect(size.at(-1)).toBeLessThan(0.06);
});
it('点滅軽減では光線の明滅と着弾の輝きを抑え、軌跡を同じ大きさに保つ', () => {
  const normal = trails(0),
    calm = trails(2);
  expect(calm.size).toEqual(normal.size);
  expect(calm.red.at(-1)).toBeLessThan(normal.red.at(-1));
  const spread = ({ red, first }) => {
    const a = red.slice(first, first + 5);
    return Math.max(...a) - Math.min(...a);
  };
  expect(spread(calm)).toBeLessThan(spread(normal));
});
