import { expect, it } from 'vitest';
import { drawWorkshops } from '../../src/lib/workshop-art.ts';
import { glyphParams } from '../../src/lib/particles.ts';
import { glyphIndex, G_DISC } from '../../src/lib/glyphs.ts';
import { drawMap } from '../../src/lib/minimap.ts';
import { adventure, currentLocation, player, renderCounts, ui } from '../../src/lib/state.ts';
import { workshops } from '../../src/lib/workshops.ts';
import { CELL_COUNT, cellCenter } from '../../src/lib/world.ts';
import { PLACES, gen, loadEnv } from './gen-places.ts';
import { fakeCanvas } from './minimap-cases.mjs';

it('地図で製本屋の戸を見つけ直せる。通りだけ見た時や、しおりを受け取ってからは表示しない', async () => {
  const town = PLACES.find((p) => p.inter?.key === 'town');
  const level = gen(await loadEnv(), 202, town, 202).level;
  const before = { ...currentLocation },
    pos = { ...player },
    original = { runState: adventure.runState, runSeed: adventure.runSeed };
  const canvas = { minimapCanvas: ui.minimapCanvas, minimapContext: ui.minimapContext };
  try {
    const { door, street } = workshops(level, 202).find((t) => t.kind === 'book');
    const explored = new Uint8Array(CELL_COUNT);
    Object.assign(currentLocation, {
      level,
      monsters: [],
      explored,
      mem: new Float32Array(CELL_COUNT * 3),
      visibleCellStamps: new Uint32Array(CELL_COUNT).fill(1),
      fovStamp: 2,
    });
    Object.assign(adventure, { runSeed: 202, runState: { trades: [] } });
    [player.x, player.z] = cellCenter(street);
    const book = () => {
      const fake = fakeCanvas();
      Object.assign(ui, { minimapCanvas: fake.canvas, minimapContext: fake.ctx });
      drawMap();
      return fake.log.filter((x) => x.startsWith('fillText(&,'));
    };
    explored[street] = 1;
    expect(book()).toHaveLength(0);
    explored[door] = 1;
    expect(book()).toHaveLength(1);
    adventure.runState.trades.push('book');
    expect(book()).toHaveLength(0);
  } finally {
    Object.assign(adventure, original);
    Object.assign(currentLocation, before);
    Object.assign(player, pos);
    Object.assign(ui, canvas);
  }
});

it('横からも一字を読める看板。裏板も一緒に小さくなり、戸と通りが隠れたら両方とも描かない', async () => {
  const town = PLACES.find((p) => p.inter?.key === 'town');
  const level = gen(await loadEnv(), 202, town, 202).level;
  const before = { ...currentLocation },
    pos = { ...player },
    original = { runState: adventure.runState, runSeed: adventure.runSeed },
    count = renderCounts.dynamicGlyphCount;
  try {
    const { street, cell } = workshops(level, 202).find((t) => t.kind === 'book');
    const stamps = new Uint32Array(CELL_COUNT);
    Object.assign(currentLocation, { level, visibleCellStamps: stamps, fovStamp: 3 });
    Object.assign(adventure, { runSeed: 202, runState: { trades: [] } });
    const [x, z] = cellCenter(cell),
      [sx, sz] = cellCenter(street);
    const read = (d) => {
      player.x = sx + ((sx - x) / 4) * (d + 0.32);
      player.z = sz + ((sz - z) / 4) * (d + 0.32);
      renderCounts.dynamicGlyphCount = 0;
      drawWorkshops(0);
      const sizes = [];
      for (let i = 0; i < renderCounts.dynamicGlyphCount * 4; i += 4) {
        if (glyphParams[i] === G_DISC || glyphParams[i] === glyphIndex('&')) sizes.push(glyphParams[i + 1]);
      }
      return sizes;
    };
    expect(read(5)).toEqual([]);
    stamps[street] = 3;
    const far = read(5),
      near = read(1);
    expect(far).toHaveLength(2);
    expect(far[0]).toBeGreaterThan(far[1]);
    expect(near).toHaveLength(2);
    expect(near[0]).toBeLessThan(far[0] / 2);
    expect(near[1]).toBeLessThan(far[1] / 2);
    expect(read(0.3)).toEqual([]);
  } finally {
    Object.assign(adventure, original);
    Object.assign(currentLocation, before);
    Object.assign(player, pos);
    renderCounts.dynamicGlyphCount = count;
  }
});
