import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as combat from '../../src/lib/combat.ts';
import { beginCast, releaseCast } from '../../src/lib/chant.ts';
import { gen, loadEnv } from './gen-places.ts';
import { LESSONS, updateGuide } from '../../src/lib/guide.ts';
import { adventure, clock, gear, guide, graphics, currentLocation, player, saved, ui } from '../../src/lib/state.ts';
import { clearHint, showHint } from '../../src/lib/status.ts';
import { cellCenter } from '../../src/lib/world.ts';

let el, old;
const env = await loadEnv();
beforeEach(() => {
  el = { innerHTML: '' };
  vi.stubGlobal('document', { getElementById: (id) => (id === 'hint' ? el : null) });
  vi.stubGlobal('localStorage', { setItem() {}, getItem: () => null });
  old = {
    hurt: player.lastHurt,
    time: clock.gameTimeSeconds,
    camera: graphics.camera,
    yaw: player.yaw,
    pitch: player.pitch,
    D: currentLocation.level,
    monsters: currentLocation.monsters,
    transition: currentLocation.transition,
    progress: saved.progress,
    hands: gear.hands,
  };
  currentLocation.level = gen(env, 7, { depth: 1 }, 7).level;
  currentLocation.monsters = [];
  currentLocation.explored.fill(0);
  saved.progress = { ...saved.progress, guide: [] };
  Object.assign(guide, { id: '', t: 0, n: 0, gap: 1.2, walked: 0, ran: 0, shot: false });
  Object.assign(ui, { started: true, hintHTML: '', touch: false, pad: false });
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
  Object.assign(currentLocation, { level: old.D, monsters: old.monsters, transition: old.transition });
  saved.progress = old.progress;
  gear.hands = old.hands;
  player.roll = null;
  player.lastHurt = old.hurt;
  clock.gameTimeSeconds = old.time;
  player.yaw = old.yaw;
  player.pitch = old.pitch;
  graphics.camera = old.camera;
  ui.started = false;
  vi.restoreAllMocks();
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
test('攻撃を受けたら階段の説明を退け、戦いが収まってから読み直せる', () => {
  saved.progress.guide.push('move', 'cast');
  const i = currentLocation.level.stairs;
  currentLocation.explored[i] = 1;
  [player.x, player.z] = cellCenter(i);
  run(1.5);
  expect(el.innerHTML).toContain('下り階段');
  clock.gameTimeSeconds = player.lastHurt = 125;
  run(0.1);
  expect(el.innerHTML).toBe('');
  clock.gameTimeSeconds += 1.6;
  run(1);
  expect(el.innerHTML).toBe('');
  expect(saved.progress.guide).not.toContain('stairs');
  clock.gameTimeSeconds += 0.5;
  run(0.1);
  expect(el.innerHTML).toContain('下り階段');
});
test('見えない敵や背後の敵で装備の説明を消さない。目の前の敵の回避は遅らせない', () => {
  saved.progress.guide.push('move', 'cast');
  gear.bag = [{ type: 'bolt' }];
  run(1.5);
  expect(el.innerHTML).toContain('装備');
  currentLocation.monsters = [foe({ visible: false }), foe({ x: player.x - 1.5 })];
  run(0.1);
  expect(el.innerHTML).toContain('装備');
  currentLocation.monsters = [foe({})];
  run(0.1);
  expect(el.innerHTML).toBe('');
  expect(saved.progress.guide).not.toContain('pack');
  currentLocation.monsters = [foe({ wind: 0.4 })];
  run(0.1);
  expect(el.innerHTML).toContain('Space');
});
test('指で遊ぶ時は、指の操作で書く', () => {
  ui.touch = true;
  run(1.5);
  expect(el.innerHTML).toContain('左半分');
});
test('階段を踏んだ瞬間に案内が消え、暗転の後にも前の階の説明が戻らない', () => {
  saved.progress.guide.push('move');
  const i = currentLocation.level.stairs;
  currentLocation.explored[i] = 1;
  [player.x, player.z] = cellCenter(i - 1);
  run(3.5);
  expect(el.innerHTML).toContain('下り階段');
  currentLocation.transition = { phase: 'out', t: 0 };
  run(0.1);
  expect(el.innerHTML).toBe('');
  expect(saved.progress.guide).toContain('stairs');
  currentLocation.transition = null;
  currentLocation.explored.fill(0);
  run(1);
  expect(el.innerHTML).not.toContain('下り階段');
});
test('移動中にほかの伝言を取り消さず、読み始めたばかりの案内は次の機会まで残す', () => {
  run(1.5);
  expect(el.innerHTML).toContain('WASD');
  const message = showHint('音量');
  currentLocation.transition = { phase: 'out', t: 0 };
  run(1);
  expect(el.innerHTML).toBe('音量');
  expect(saved.progress.guide).not.toContain('move');
  clearHint(message);
  currentLocation.transition = null;
  run(1);
  expect(el.innerHTML).toContain('WASD');
});
test('階段を見つけた直後に転移して離れた時は、戻ってから読み直せる', () => {
  saved.progress.guide.push('move');
  const i = currentLocation.level.stairs;
  currentLocation.explored[i] = 1;
  [player.x, player.z] = cellCenter(i - 1);
  run(1.6);
  expect(el.innerHTML).toContain('下り階段');
  [player.x, player.z] = cellCenter(currentLocation.level.start);
  run(0.1);
  expect(el.innerHTML).not.toContain('下り階段');
  expect(saved.progress.guide).not.toContain('stairs');
  [player.x, player.z] = cellCenter(i - 1);
  run(0.8);
  expect(el.innerHTML).toContain('下り階段');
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
test('溜められる手を案内し、詠唱を中断しても放ったことにしない。照準が満ちたら離し方に切り替わる', () => {
  gear.hands = { L: { atk: { type: 'orb' }, slots: [] }, R: { atk: { type: 'blade' }, slots: [] } };
  currentLocation.monsters = [foe({})];
  run(1.5);
  expect(el.innerHTML).toContain('左クリック');
  expect(el.innerHTML).toContain('長押し');
  const seq = ui.hintSeq;
  run(0.3);
  expect(ui.hintSeq).toBe(seq);
  gear.castSt = { h: 'L', t: 0.6, need: 0.8 };
  run(0.1);
  expect(el.innerHTML).toContain('押したまま');
  gear.castSt = null;
  const attack = vi.spyOn(combat, 'castNow').mockImplementation(() => {});
  expect(beginCast('R')).toBe(true);
  expect(attack).toHaveBeenCalledTimes(1);
  run(0.1);
  expect(saved.progress.guide).not.toContain('cast');
  expect(el.innerHTML).toContain('長押し');
  gear.castSt = { h: 'L', t: 0.8, need: 0.8, full: true };
  run(0.1);
  expect(el.innerHTML).toContain('離して');
  gear.castSt = null; // 溜めきってから回避しても、放ったことにはならない
  run(0.1);
  expect(saved.progress.guide).not.toContain('cast');
  gear.castSt = { h: 'L', t: 0.8, need: 0.8, full: true, hold: 0.1 };
  releaseCast('L');
  expect(attack).toHaveBeenLastCalledWith('L', { chanted: true, hold: 0.1 });
  run(0.1);
  expect(saved.progress.guide).toContain('cast');
  expect(el.innerHTML).toBe('');
});

test('実際に押した側を案内し、ほかの一言や敵の予兆を押しのけない', () => {
  gear.hands = { L: { atk: { type: 'bolt' } }, R: { atk: { type: 'orb' } } };
  ui.touch = true;
  currentLocation.monsters = [foe({})];
  run(1.5);
  expect(el.innerHTML).toContain('[右手]');
  gear.castSt = { h: 'L', t: 0.2 };
  run(0.1);
  expect(el.innerHTML).toContain('[左手]');
  const n = showHint('別の表示');
  gear.castSt.full = true;
  run(0.1);
  expect(el.innerHTML).toBe('別の表示');
  clearHint(n);
  run(0.1);
  expect(el.innerHTML).toContain('離して');
  currentLocation.monsters.push(foe({ wind: 0.4 }));
  run(0.1);
  expect(el.innerHTML).toContain('回避');
  ui.touch = false;
});

test('両手剣では詠唱する側、パッドならその手のトリガーを示す', () => {
  gear.hands = { L: { atk: { type: 'gsword' } }, R: { atk: { type: 'gsword' } } };
  currentLocation.monsters = [foe({})];
  ui.pad = true;
  run(1.5);
  expect(el.innerHTML).toContain('長押し');
  expect(el.innerHTML).toContain('RT');
  ui.pad = false;
});

test('溜めのない武器を持っている時は、持っている手で攻撃することだけを教える', () => {
  gear.hands = { L: { atk: { type: 'blade' }, slots: [] }, R: { atk: null, slots: [] } };
  currentLocation.monsters = [foe({})];
  run(1.5);
  expect(el.innerHTML).toContain('左クリック');
  expect(el.innerHTML).toContain('攻撃');
  expect(el.innerHTML).not.toContain('長押し');
  vi.spyOn(combat, 'castNow').mockImplementation(() => {});
  expect(beginCast('L')).toBe(true);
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

test('最深部で三つの光が集まる時と戦っている間は、案内を既読にせず取り下げる', () => {
  const prev = currentLocation.finalEncounter;
  try {
    run(1.5);
    expect(el.innerHTML).toContain('WASD');
    currentLocation.finalEncounter = { bossT: 3, boss: null };
    run(0.2);
    expect(el.innerHTML).toBe('');
    currentLocation.finalEncounter = { bossT: 0, boss: { dead: false } };
    run(6);
    expect(el.innerHTML).toBe('');
    expect(saved.progress.guide).not.toContain('move');
    currentLocation.finalEncounter = null;
    run(2);
    expect(el.innerHTML).toContain('WASD');
  } finally {
    currentLocation.finalEncounter = prev;
  }
});
