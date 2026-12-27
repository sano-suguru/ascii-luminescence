import { afterEach, it, expect, vi } from 'vitest';
import { drawFixtures } from '../../src/lib/fixtures.ts';
import { currentLocation, player, renderCounts, logMessages } from '../../src/lib/state.ts';
import { keyedRand, withVisualRand } from '../../src/lib/random.ts';
import { tickPhases } from '../../src/lib/loop.ts';

afterEach(() => vi.unstubAllGlobals());

function play(skip, vent) {
  const log = { innerHTML: '' };
  vi.stubGlobal('document', { getElementById: () => log });
  logMessages.length = 0;
  const make = (type, li, x) => ({ type, li, x, z: 2, col: [1, 0.6, 0.4], ph: 0.4, acc: 0 });
  const flower = make('bloodwort', 1, 3);
  const fixtures = [make('brazier', 0, 6), flower];
  if (vent) fixtures.push(make('vent', 2, 7));
  const lights = fixtures.map(() => ({ f: 1, y: 1.7 }));
  currentLocation.level = { lights };
  currentLocation.fixtures = fixtures;
  Object.assign(player, { x: 1, z: 2 });
  renderCounts.particleCount = 0;
  const steps = [],
    r = keyedRand('light', 42);
  let glyphs = 0;
  for (let j = 0; j < 300; j++) {
    renderCounts.dynamicGlyphCount = 0;
    withVisualRand(r, () => drawFixtures(j / 30, 1 / 30, skip));
    glyphs += renderCounts.dynamicGlyphCount;
    steps.push([flower.burst, lights[1].fade, lights[2]?.boost, fixtures[2]?.next]);
  }
  return { steps, glyphs, msg: logMessages.map((m) => m.html) };
}

it('通しプレイで備品の文字を省いても、実が弾けて明るくなり発見される条件は同じ', () => {
  expect(tickPhases().has('fixture art')).toBe(true);
  const a = play(false, false),
    b = play(true, false);
  expect(a.steps[0][0]).toBe(true);
  expect(a.steps[0][1]).toBe(1);
  expect(a.steps.at(-1)[1]).toBeLessThan(0.3);
  expect(a.msg).toHaveLength(1);
  expect(b.msg).toEqual(a.msg);
  expect(b.steps).toEqual(a.steps);
  expect(b.glyphs).toBeLessThan(a.glyphs);
});
it('噴気孔のある階では、手前の炎を含め、噴出の時刻と明るさが一致する', () => {
  const a = play(false, true),
    b = play(true, true);
  expect(a.steps.some((s) => s[2] > 1)).toBe(true);
  expect(b).toEqual(a);
});
