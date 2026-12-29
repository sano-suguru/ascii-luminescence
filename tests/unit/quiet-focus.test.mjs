import { afterEach, beforeEach, expect, it } from 'vitest';
import { look } from '../../src/lib/look.ts';
import { currentLocation, graphics, blaze, ui, player, clock } from '../../src/lib/state.ts';
import { CELL_COUNT, MAP_WIDTH as W, TILE_FLOOR, LQ_LAVA, SF_OBSIDIAN, SF_BRIM, cellCenter } from '../../src/lib/world.ts';
const at = 24 * W + 15;
let old, fixture, floor;
beforeEach(() => {
  old = [currentLocation, graphics, blaze, ui, player, clock].map((o) => [o, { ...o }]);
  const a = () => new Uint8Array(CELL_COUNT);
  const [x, z] = cellCenter(at);
  fixture = { type: 'firefly', x, z, li: 0, col: [1, 1, 1] };
  floor = {
    tile: a().fill(TILE_FLOOR),
    liquid: a(),
    surface: a(),
    ceil: a().fill(8),
    vaultCell: a(),
    darkMul: new Float32Array(CELL_COUNT).fill(1),
    gas: a(),
    bridge: a(),
    doorAt: new Int16Array(CELL_COUNT).fill(-1),
    solid: new Map(),
    decoCell: new Map(),
    lights: [],
    doors: [],
  };
  Object.assign(blaze, { cellFlag: a(), fire: a(), burnt: a() });
  Object.assign(currentLocation, {
    monsters: [],
    level: floor,
    fixtures: [fixture],
    transition: null,
    events: [],
    visibleCellStamps: new Uint32Array(CELL_COUNT).fill(3),
    fovStamp: 3,
  });
  Object.assign(ui, { lookEl: { innerHTML: '' }, started: true, lookHTML: '', lookPend: '', lookPendT: 0 });
  Object.assign(player, { x, z: z + 6, vx: 0, vz: 0, yaw: 0, pitch: 0 });
  graphics.camera = { position: { x, y: 1.6, z: z + 6 }, fov: 70, aspect: 1.6 };
});
afterEach(() => {
  for (const [o, v] of old) Object.assign(o, v);
});
const read = () => {
  look();
  clock.gameTimeSeconds += 0.51;
  look();
  return ui.lookEl.innerHTML;
};
it('急いでいる時は景色の長い説明を下げ、立ち止まって見続けると読める', () => {
  expect(read()).toContain('光の粒');
  player.vx = 3;
  expect(read()).toBe('');
  player.vx = 0;
  look();
  expect(ui.lookEl.innerHTML).toBe('');
  expect(read()).toContain('光の粒');
});
it('姿が見えた敵がこちらに気づいた時だけ、照準の近くの景色の説明が退く', () => {
  const m = { x: player.x + 2, z: player.z - 6, y: 0, visible: true, noticed: true, ty: { scale: 1 }, hp: 4 };
  currentLocation.monsters = [m];
  expect(read()).toBe('');
  for (const props of [
    { noticed: false },
    { hidden: true },
    { drawHide: true },
    { visible: false },
    { z: player.z + 4 },
    { ty: { scale: 1, habitat: 'deep' }, rise: 0.15 },
  ]) {
    currentLocation.monsters = [{ ...m, ...props }];
    expect(read()).toContain('光の粒');
  }
});
it('灯を選べる時は途中で名前を読み、立ち止まれば効果と選び方を読める', () => {
  currentLocation.fixtures = [];
  floor.lanterns = { stands: [{ i: at, light: 'stone' }] };
  player.pitch = -0.1;
  player.vz = -3;
  expect(read()).toContain('門番');
  expect(read()).not.toContain('ダメージ');
  player.vz = 0;
  look();
  expect(ui.lookEl.innerHTML).toContain('門番');
  expect(ui.lookEl.innerHTML).not.toContain('ダメージ');
  expect(read()).toContain('ダメージ');
  expect(read()).toContain('触れる');
  player.vz = -3;
  look();
  expect(ui.lookEl.innerHTML).toContain('門番');
  expect(ui.lookEl.innerHTML).not.toContain('ダメージ');
  floor.lanterns.stands[0].light = 'way';
  look();
  expect(ui.lookEl.innerHTML).toBe('');
  expect(read()).toContain('道案内');
});
it('黒曜石の由来より炎と危険な床を優先する。転移中の案内も残す', () => {
  currentLocation.fixtures = [];
  player.pitch = -0.25;
  player.vx = 3;
  floor.surface.fill(SF_OBSIDIAN);
  expect(read()).toBe('');
  floor.surface.fill(SF_BRIM);
  expect(read()).toContain('硫黄');
  floor.liquid.fill(LQ_LAVA);
  expect(read()).toContain('溶岩');
  floor.teles = [{}];
  currentLocation.events = [{ type: 'tele', wait: { t: 0.2 } }];
  expect(read()).toContain('転移中');
});
