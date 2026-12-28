import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { gen, loadEnv } from './gen-places.ts';
import { LESSONS, updateGuide } from '../../src/lib/guide.ts';
import { adventure, gear, guide, graphics, currentLocation, player, saved, ui } from '../../src/lib/state.ts';
import { clearHint, showHint } from '../../src/lib/status.ts';
import { cellCenter } from '../../src/lib/world.ts';

let el, old;
const env = await loadEnv();
beforeEach(() => {
  el = { innerHTML: '' };
  vi.stubGlobal('document', { getElementById: (id) => (id === 'hint' ? el : null) });
  vi.stubGlobal('localStorage', { setItem() {}, getItem: () => null });
  old = {
    camera: graphics.camera,
    yaw: player.yaw,
    pitch: player.pitch,
    D: currentLocation.level,
    monsters: currentLocation.monsters,
    progress: saved.progress,
    hands: gear.hands,
  };
  currentLocation.level = gen(env, 7, { depth: 1 }, 7).level;
  currentLocation.monsters = [];
  currentLocation.explored.fill(0);
  saved.progress = { ...saved.progress, guide: [] };
  Object.assign(guide, { id: '', t: 0, n: 0, gap: 1.2, walked: 0, ran: 0, cast: 0, shot: false });
  Object.assign(ui, { started: true, hintHTML: '', touch: false });
  adventure.dead = null;
  gear.bag = [];
  gear.castSt = null;
  [player.x, player.z] = cellCenter(currentLocation.level.start);
  graphics.camera = { position: { x: player.x, y: 1.48, z: player.z }, fov: 70, aspect: 1.6 };
  player.yaw = -Math.PI / 2;
  player.pitch = 0;
  guide.x = player.x;
  guide.z = player.z;
});
afterEach(() => {
  Object.assign(currentLocation, { level: old.D, monsters: old.monsters });
  saved.progress = old.progress;
  gear.hands = old.hands;
  player.roll = null;
  player.yaw = old.yaw;
  player.pitch = old.pitch;
  graphics.camera = old.camera;
  ui.started = false;
  vi.unstubAllGlobals();
});
const run = (sec) => {
  for (let t = 0; t < sec; t += 0.1) updateGuide(0.1);
};
const foe = (o) => ({ ty: { scale: 1.2 }, x: player.x + 1.5, z: player.z, visible: true, aware: 1, noticed: true, wind: 0, ...o });

test('始めに歩き方が出て、歩くと消え、二度と出ない', () => {
  run(1);
  expect(el.innerHTML).toBe('');
  run(0.5);
  expect(el.innerHTML).toContain('WASD');
  const x = player.x;
  for (let i = 0; i < 60; i++) {
    player.x = x + (i % 2) * 0.1;
    updateGuide(0.1);
  }
  expect(saved.progress.guide).toContain('move');
  expect(el.innerHTML).toBe('');
});
test('指で遊ぶ時は、指の操作で書く', () => {
  ui.touch = true;
  run(1.5);
  expect(el.innerHTML).toContain('左半分');
});
test('敵が構えたら、出ている一言を押しのけて、かわし方が出る。転がると済む', () => {
  run(1.5);
  currentLocation.monsters = [foe({ wind: 0.5 })];
  run(0.2);
  expect(el.innerHTML).toContain('Space');
  player.roll = { t: 0, dx: 1, dz: 0 };
  run(0.1);
  expect(saved.progress.guide).toEqual(['roll']);
});
test('背を向けた相手や物に化けている敵を手がかりに、忍び足や戦闘を勧めない', () => {
  guide.walked = 4;
  const m = foe({ aware: 0, noticed: false });
  currentLocation.monsters = [m, foe({ drawHide: true, wind: 0.4 }), foe({ hidden: true })];
  player.yaw = Math.PI / 2;
  run(1.6);
  expect(el.innerHTML).not.toMatch(/気づかれて|Space|クリック/);
  player.yaw = -Math.PI / 2;
  run(1.8);
  expect(el.innerHTML).toContain('気づかれて');
  player.yaw = Math.PI / 2;
  run(0.1);
  expect(el.innerHTML).not.toContain('気づかれて');
  expect(saved.progress.guide).not.toContain('hide');
});
test('見ている敵が眠っていても、ほかの敵が気づいたら説明を切り替える', () => {
  guide.walked = 4;
  currentLocation.monsters = [foe({ aware: 0, noticed: false })];
  run(4);
  expect(el.innerHTML).toContain('気づかれて');
  currentLocation.monsters.push(foe({ wind: 0.4 }));
  run(0.1);
  expect(el.innerHTML).toContain('Space');
  expect(saved.progress.guide).toContain('hide');
});
test('気づいた敵には放ち方が出て、溜めて放つと済む。持っている手の操作を言う', () => {
  gear.hands = { L: { atk: { t: 'blade' }, slots: [] }, R: { atk: null, slots: [] } };
  currentLocation.monsters = [foe({})];
  run(1.5);
  expect(el.innerHTML).toContain('左クリック');
  gear.castSt = { h: 'L', t: 0.6 };
  run(0.1);
  gear.castSt = null;
  run(0.1);
  expect(saved.progress.guide).toContain('cast');
});
test('しばらく出し続けたら、できなくても済む', () => {
  run(40);
  expect(saved.progress.guide).toContain('move');
});
test('ほかの一言が出ている間は待ち、消えたら出し直す', () => {
  run(1.5);
  const n = showHint('鉄格子が行く手を塞いでいる');
  run(1);
  expect(el.innerHTML).toContain('鉄格子');
  clearHint(n);
  run(0.1);
  expect(el.innerHTML).toContain('WASD');
});
test('全部済むと、もう何もしない', () => {
  saved.progress.guide = LESSONS.map((l) => l.id);
  currentLocation.monsters = [foe({ wind: 0.5 })];
  run(5);
  expect(el.innerHTML).toBe('');
});
