import { expect, it } from 'vitest';
import { fakeCanvas, readBars } from './minimap-cases.mjs';
import { fakeAudio } from './fake-audio.mjs';
import { sStep } from '../../src/lib/audio.ts';
import { drawBridgeSteps } from '../../src/lib/fixtures.ts';
import { BARS, drawMap } from '../../src/lib/minimap.ts';
import { glyphColors, glyphPositions } from '../../src/lib/particles.ts';
import { currentLocation, player, renderCounts, soundState, ui } from '../../src/lib/state.ts';
import { CELL_COUNT, MAP_WIDTH as W, cellCenter } from '../../src/lib/world.ts';
import { loadEnv, gen, PLACES } from './gen-places.ts';

it.each([0, 1])('渡った吊り橋だけ、両足の外側に跡を残す（向き %i）', (dir) => {
  const old = { ...currentLocation },
    pos = { ...player },
    count = renderCounts.dynamicGlyphCount;
  try {
    const bridge = new Uint8Array(CELL_COUNT),
      bridgeDir = new Uint8Array(CELL_COUNT);
    const i = W * 15 + 15;
    bridge[i] = bridge[i + 1] = bridge[i + 14] = 1;
    bridge[i - 1] = 2;
    bridgeDir[i] = dir;
    const [x, z] = cellCenter(i);
    Object.assign(currentLocation, {
      level: { bridge, bridgeDir },
      bridgeSteps: new Map([
        [i, 1],
        [i - 1, 1],
        [i + 14, 1],
      ]),
    });
    Object.assign(player, { x, z });
    const light = (t) => {
      renderCounts.dynamicGlyphCount = 0;
      drawBridgeSteps(t);
      expect(renderCounts.dynamicGlyphCount).toBe(6);
      for (let n = 0; n < 6; n++) {
        expect(Math.abs(glyphPositions[3 * n + (dir === 0 ? 2 : 0)] - (dir === 0 ? z : x))).toBeCloseTo(0.65);
        expect(glyphPositions[3 * n + 1]).toBeLessThan(0.1);
      }
      return glyphColors[2];
    };
    expect(light(1.1)).toBeLessThan(light(1.4));
    expect(light(1.4)).toBeCloseTo(light(70));
  } finally {
    Object.assign(currentLocation, old);
    Object.assign(player, pos);
    renderCounts.dynamicGlyphCount = count;
  }
});

it('地図は渡った板だけ三本線にする。未踏の板と未探索のマスはそのまま', async () => {
  const old = { ...currentLocation },
    pos = { ...player },
    canvas = { minimapCanvas: ui.minimapCanvas, minimapContext: ui.minimapContext };
  try {
    const level = gen(await loadEnv(), 1234, PLACES[11]).level;
    const i = level.bridge.findIndex((v, n) => v === 1 && !level.fixCell.has(n) && !level.decoCell.has(n) && !level.vein[n]);
    expect(i).toBeGreaterThan(0);
    const [x, z] = cellCenter(i);
    Object.assign(player, { x, z, yaw: 0 });
    const explored = new Uint8Array(CELL_COUNT);
    Object.assign(currentLocation, {
      level,
      monsters: [],
      explored,
      mem: new Float32Array(CELL_COUNT * 3),
      visibleCellStamps: new Uint32Array(CELL_COUNT),
      fovStamp: 1,
      bridgeSteps: new Map(),
    });
    const symbols = () => {
      const fake = fakeCanvas();
      Object.assign(ui, { minimapCanvas: fake.canvas, minimapContext: fake.ctx });
      drawMap();
      return readBars(fake.log, BARS)
        .filter((l) => /^fillText\([=三0],/.test(l))
        .map((l) => l[9]);
    };
    explored[i] = 1;
    expect(symbols()).toEqual(['=']);
    currentLocation.bridgeSteps.set(i, 7);
    expect(symbols()).toEqual(['三']);
    level.fixCell.set(i, { ch: '0', col: [1, 0.25, 0.8] });
    expect(symbols()).toEqual(['0']);
    explored[i] = 0;
    expect(symbols()).toEqual([]);
  } finally {
    Object.assign(currentLocation, old);
    Object.assign(player, pos);
    Object.assign(ui, canvas);
  }
});

it('板に足を下ろした後だけ、木が少し遅れて鳴る', () => {
  const old = { ...soundState };
  try {
    const log = [],
      ctx = fakeAudio(log),
      input = ctx.createGain();
    Object.assign(soundState, { ctx, input, master: input, on: true, volumeLevel: 1, noise: { id: 'noise' } });
    const beats = (kind) => {
      log.length = 0;
      sStep(kind, true, 0.12);
      return log.filter(([name, op]) => name.startsWith('osc') && op === 'start').map((a) => a[2]);
    };
    expect(beats('stone')).toEqual([ctx.currentTime]);
    expect(beats('plank')).toEqual([ctx.currentTime, ctx.currentTime + 0.025]);
    soundState.on = false;
    expect(beats('plank')).toEqual([]);
  } finally {
    Object.assign(soundState, old);
  }
});
