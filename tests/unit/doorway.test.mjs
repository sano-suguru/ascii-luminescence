import { afterEach, expect, it } from 'vitest';
import { CALM } from '../../src/lib/calm.ts';
import { drawFixtures } from '../../src/lib/fixtures.ts';
import { glyphIndex } from '../../src/lib/glyphs.ts';
import { glyphColors, glyphParams, glyphPositions } from '../../src/lib/particles.ts';
import { currentLocation, player, renderCounts } from '../../src/lib/state.ts';
import { randAt } from '../../src/lib/random.ts';

const before = {
  x: player.x,
  z: player.z,
  level: currentLocation.level,
  fixtures: currentLocation.fixtures,
  count: renderCounts.dynamicGlyphCount,
  calm: CALM.lv,
};
afterEach(() => {
  player.x = before.x;
  player.z = before.z;
  currentLocation.level = before.level;
  currentLocation.fixtures = before.fixtures;
  renderCounts.dynamicGlyphCount = before.count;
  CALM.lv = before.calm;
});
function sign(type, d, f = 1, calm = 0, t = 0) {
  player.x = d;
  player.z = 0;
  currentLocation.level = { lights: [{ f, y: 1.5 }] };
  currentLocation.fixtures = [{ x: 0, z: 0, type, li: 0, acc: 0, col: [1, 0.7, 0.3] }];
  CALM.lv = calm;
  renderCounts.dynamicGlyphCount = 0;
  drawFixtures(t, 0);
  const n = renderCounts.dynamicGlyphCount;
  const all = Array.from({ length: n }, (_, i) => ({
    ch: glyphParams[4 * i],
    size: glyphParams[4 * i + 1],
    red: glyphColors[3 * i],
    x: glyphPositions[3 * i],
    y: glyphPositions[3 * i + 1],
    z: glyphPositions[3 * i + 2],
  }));
  return { ...all[n - 1], all };
}

it.each([
  ['stairs', '>'],
  ['bstairs', '>'],
  ['upstairs', '<'],
  ['portal', '0'],
])('%s は地図と同じ記号。接近時も足元と視線を覆わず、光の揺れを減らせる', (type, ch) => {
  const start = randAt(),
    close = sign(type, 0.97),
    far = sign(type, 8);
  expect(close.ch).toBe(glyphIndex(ch));
  expect(far.ch).toBe(close.ch);
  expect(far.size).toBeGreaterThan(0.55);
  expect(close.size).toBeLessThan(far.size * 0.45);
  expect(close.red).toBeLessThan(far.red * 0.44);
  if (type !== 'portal') {
    expect(close.y).toBeLessThan(0.8);
    expect(close.all.every((p) => p.ch === close.ch)).toBe(true);
  }
  expect(far.all).toHaveLength(close.all.length);
  const swing = (level) => sign(type, 5, 1.25, level).red - sign(type, 5, 0.75, level).red;
  expect(swing(2)).toBeLessThan(swing(0) * 0.19);
  expect(randAt()).toBe(start);
});

it('脇道は二本に分かれる。片側を初めに通る向きでも、目の前まで来た文字だけが小さくなる', () => {
  const top = sign('bstairs', 6).all.filter((g) => g.y > 2.5);
  expect(top).toHaveLength(2);
  expect(Math.hypot(top[0].x - top[1].x, top[0].z - top[1].z)).toBeGreaterThan(2);
  const near = sign('stairs', 0.96);
  const crossing = near.all.find((g) => g.x > 0.74 && Math.abs(g.z) < 0.01 && g.y > 1);
  expect(crossing.size).toBeLessThan(0.08);
  expect(near.all.some((g) => g.y > 1 && g.x < 0 && g.size >= 0.24)).toBe(true);
});

it('異界の門の内側の渦は、動いても中央の 0 に重ならない', () => {
  for (const t of [0, 0.5, 1, 1.5, 4.3]) {
    const gate = sign('portal', 7, 1, 0, t);
    for (const glyph of gate.all.slice(0, -1)) {
      expect(Math.hypot(glyph.x - gate.x, glyph.y - gate.y, glyph.z - gate.z)).toBeGreaterThan((gate.size + glyph.size) / 2);
    }
  }
});
