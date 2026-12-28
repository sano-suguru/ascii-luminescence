import { afterEach, expect, it } from 'vitest';
import { drawSwing } from '../../src/lib/aim.ts';
import { CALM } from '../../src/lib/calm.ts';
import { addBurst, drawBoltFx } from '../../src/lib/fx.ts';
import { glyphColors, glyphParams, glyphPositions } from '../../src/lib/particles.ts';
import { fight, graphics, player, renderCounts } from '../../src/lib/state.ts';

const before = {
  player: { ...player },
  camera: graphics.camera,
  bolts: fight.boltFx,
  count: renderCounts.dynamicGlyphCount,
  level: CALM.lv,
};
afterEach(() => {
  Object.assign(player, before.player);
  graphics.camera = before.camera;
  fight.boltFx = before.bolts;
  renderCounts.dynamicGlyphCount = before.count;
  CALM.lv = before.level;
});
function capture(draw, calm) {
  CALM.lv = calm;
  renderCounts.dynamicGlyphCount = 0;
  draw();
  const n = renderCounts.dynamicGlyphCount;
  expect(n).toBeGreaterThan(0);
  return {
    shape: [...glyphPositions.subarray(0, n * 3), ...glyphParams.subarray(0, n * 4)],
    peak: Math.max(...glyphColors.subarray(0, n * 3)),
  };
}
it('蒸気の内側では眩しさを抑え、点滅軽減で輪の形と広がる時間は変えない', () => {
  const steam = () => {
    fight.boltFx = [];
    addBurst([3, 1.4, 5], 2.4, [0.75, 0.9, 1], 'o~');
    drawBoltFx(0, 1 / 30);
    expect(fight.boltFx[0].t).toBe(1 / 30);
  };
  player.x = 3;
  player.z = 16;
  const far = capture(steam, 0),
    dim = capture(steam, 2);
  player.z = 5.1;
  const near = capture(steam, 0);
  expect(far.shape).toEqual(dim.shape);
  expect(dim.peak).toBeLessThan(far.peak);
  expect(near.peak).toBeLessThan(0.8);
  expect(near.peak).toBeGreaterThan(0.3);
});
it('剣の軌道は同じ。手前をよぎる切っ先は点滅軽減に応じる', () => {
  Object.assign(player, { swing: 0.22, swingWave: false, swingCol: [0.55, 0.86, 1], yaw: 0, pitch: 0 });
  graphics.camera = { position: { x: 0, y: 1.5, z: 0 } };
  const flash = capture(drawSwing, 0),
    soft = capture(drawSwing, 2);
  expect(soft.shape).toEqual(flash.shape);
  expect(soft.peak).toBeLessThan(flash.peak);
  expect(soft.peak).toBeGreaterThan(0.5);
});
