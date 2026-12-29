import { PerspectiveCamera } from 'three';
import { expect, it } from 'vitest';
import { drawArrows } from '../../src/lib/arrows.ts';
import { adventure, currentLocation, graphics, player, ui } from '../../src/lib/state.ts';
import { MAP_WIDTH } from '../../src/lib/world.ts';
import { fakeArrowCanvas } from './hints-cases.mjs';
import { swapGlobals } from './ui-cases.mjs';

it('方位の輪は階段を上・右・下に示し、同じ方角の門の印は離し、メニューを開いたら消す', () => {
  const restore = swapGlobals({ devicePixelRatio: 1, innerWidth: 960, innerHeight: 540 });
  const pairs = [adventure, currentLocation, graphics, player, ui].map((o) => [o, { ...o }]);
  try {
    const { cv, ctx } = fakeArrowCanvas();
    const labels = [];
    ctx.fillText = (ch, x, y) => {
      if (x || y) labels.push({ ch, x, y });
    };
    const north = 5 * MAP_WIDTH + 25;
    const explored = new Uint8Array(50 * MAP_WIDTH);
    explored[north - MAP_WIDTH] = 1;
    Object.assign(graphics, { camera: new PerspectiveCamera(70, 16 / 9, 0.05, 80), sizedAs: '960x540' });
    Object.assign(currentLocation, { monsters: [], explored, level: { stairs: north, portal: { cell: north - MAP_WIDTH } } });
    Object.assign(player, { x: 51, z: 51 });
    Object.assign(ui, { arrowCanvas: cv, arrowCtx: ctx, started: true });
    adventure.dead = false;
    for (const [yaw, direction] of [
      [0, 'front'],
      [Math.PI / 2, 'right'],
      [Math.PI, 'back'],
    ]) {
      player.yaw = yaw;
      labels.length = 0;
      drawArrows();
      expect(labels.map(({ ch }) => ch)).toEqual(['^', '>', '0']);
      const [self, stairs, gate] = labels;
      expect(stairs.y).toBeLessThan(0.16 * cv.height);
      expect(Math.hypot(gate.x - stairs.x, gate.y - stairs.y)).toBeGreaterThan(19);
      if (direction === 'right') expect(stairs.x).toBeGreaterThan(self.x);
      else {
        expect(stairs.x).toBeCloseTo(self.x);
        if (direction === 'front') expect(stairs.y).toBeLessThan(self.y);
        else expect(stairs.y).toBeGreaterThan(self.y);
      }
    }
    expect(ui.arrowsDrawn).toBe(true);
    expect(cv.style.visibility).toBe('');
    currentLocation.level = { stairs: north, finalVault: true };
    labels.length = 0;
    drawArrows();
    expect(labels).toEqual([]);
    expect(cv.style.visibility).toBe('hidden');
    drawArrows();
    expect(cv.style.visibility).toBe('hidden');
    currentLocation.level = { stairs: north };
    drawArrows();
    expect(labels.map(({ ch }) => ch)).toEqual(['^', '>']);
    expect(cv.style.visibility).toBe('');
    ui.menuOpen = true;
    drawArrows();
    expect(ui.arrowsDrawn).toBe(false);
    expect(cv.style.visibility).toBe('hidden');
  } finally {
    for (const [o, old] of pairs) Object.assign(o, old);
    restore();
  }
});
