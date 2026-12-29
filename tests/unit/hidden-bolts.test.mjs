import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { hurtPlayer } from '../../src/lib/combat.ts';
import { updateFoeShots, parryShots, SHOT_SPEED } from '../../src/lib/foeshots.ts';
import { adventure, currentLocation, ui, graphics, player, blaze, fight, clock, logMessages, vfx } from '../../src/lib/state.ts';
import { expireLook, look } from '../../src/lib/look.ts';
import { generate, levelSeed } from '../../src/lib/levels.ts';
import { CELL_COUNT, cellCenter } from '../../src/lib/world.ts';
import { fakeCamera, fakeDom, fakeUniforms } from './fight-cases.mjs';

beforeEach(() => {
  vi.stubGlobal('document', fakeDom().document);
  Object.assign(graphics, { uniforms: fakeUniforms(), camera: fakeCamera() });
  Object.assign(adventure, { dead: false, won: false, maxHp: 40, runSeed: 202, runState: { taken: new Set(), lordsDone: new Set() } });
  Object.assign(currentLocation, { depth: 1, branch: null, realm: null, inter: null, monsters: [], transition: null });
  const l = generate(levelSeed(), 1);
  currentLocation.level = l;
  const [x, z] = cellCenter(l.start);
  Object.assign(ui, { started: true, gallery: null, godMode: false, shotDodgeMsgT: 0, shotHitMsgT: 0, shotParryMsgT: 0 });
  Object.assign(player, { x, z, eye: 1.62, yaw: 0, pitch: 0, hp: 40, roll: null, rally: 0 });
  blaze.fire = new Float32Array(CELL_COUNT);
  clock.gameTimeSeconds = 20;
  hurtPlayer.mt = 0;
  logMessages.length = 0;
});
afterEach(() => vi.unstubAllGlobals());
const log = () => logMessages.map((m) => m.html).join(' ');
it('見えていた顔を見失うと、照準と読んでいた説明も消える。巻物に化けた姿は巻物とだけ読む', () => {
  Object.assign(graphics.camera.position, { x: player.x, y: player.eye, z: player.z });
  Object.assign(ui, { lookEl: { innerHTML: '' }, lookHTML: '', lookPend: '' });
  const m = { x: player.x, y: 0.72, z: player.z - 0.86, ty: { ch: 'A', name: '天使', col: [1, 0.8, 0.2], scale: 1 }, visible: true };
  currentLocation.monsters = [m];
  const read = () => {
    look();
    clock.gameTimeSeconds += 0.6;
    look();
    return ui.lookEl.innerHTML;
  };
  for (const patch of [{ visible: false }, { drawHide: true }, { down: 0 }, { hidden: true }]) {
    currentLocation.monsters = [m];
    expect(read()).toContain('天使');
    expect(ui.aimMon).toBe(m);
    currentLocation.monsters = [{ ...m, ...patch }];
    look();
    expect(ui.lookEl.innerHTML).not.toContain('天使');
    expect(ui.aimMon).toBeNull();
    if (patch.hidden) expect(read()).toContain('浮遊する巻物');
  }
});

it('敵が気づいた歩で、次の視界の計算を待たずに古い説明を消す。見失った相手の体力や姿は更新しない', () => {
  Object.assign(graphics.camera.position, { x: player.x, y: player.eye, z: player.z });
  const m = {
    x: player.x,
    y: 0.72,
    z: player.z - 0.86,
    ty: { ch: 'A', name: '天使', col: [1, 0.8, 0.2], scale: 1 },
    visible: true,
    hp: 9,
    maxHp: 12,
  };
  for (const patch of [
    { noticed: true },
    { sleep: true },
    { maxHp: 15 },
    { hp: 8 },
    { visible: false },
    { drawHide: true },
    { down: 0 },
    { dead: true },
    { hidden: true },
  ]) {
    Object.assign(ui, { lookEl: { innerHTML: '' }, lookHTML: '', lookPend: '' });
    const mob = { ...m };
    currentLocation.monsters = [mob];
    look();
    clock.gameTimeSeconds += 0.6;
    look();
    expireLook();
    expect(ui.lookEl.innerHTML).toContain('こちらに気づいていない');
    Object.assign(mob, patch);
    expireLook();
    expect([ui.lookEl.innerHTML, ui.lookPend, ui.lookChanged]).toEqual(['', '', null]);
    const stays = mob.visible && !mob.drawHide && mob.down === undefined && !mob.dead && !mob.hidden;
    expect(ui.aimMon).toBe(stays ? mob : null);
    if (stays) {
      mob.dead = true;
      expireLook();
      expect(ui.aimMon).toBeNull();
    }
  }
});

it('警戒と発見を区別する。体力の表示中に変わらない説明や転移の案内は点滅しない', () => {
  Object.assign(graphics.camera.position, { x: player.x, y: player.eye, z: player.z });
  Object.assign(ui, { lookEl: { innerHTML: '' }, lookHTML: '', lookPend: '' });
  const m = {
    x: player.x,
    y: 0.72,
    z: player.z - 0.86,
    ty: { ch: 'A', name: '天使', col: [1, 0.8, 0.2], scale: 1 },
    visible: true,
    hp: 12,
    maxHp: 12,
  };
  currentLocation.monsters = [m];
  const read = () => {
    look();
    clock.gameTimeSeconds += 0.6;
    look();
    return ui.lookEl.innerHTML;
  };
  expect(read()).toContain('こちらに気づいていない');
  m.aware = 0.4;
  expireLook();
  expect(ui.lookEl.innerHTML).toBe('');
  expect(read()).toContain('辺りを警戒');
  m.noticed = true;
  expireLook();
  expect(ui.lookEl.innerHTML).toBe('');
  expect(read()).toContain('こちらに気づいている');
  m.hp = 11.75;
  expireLook();
  expect(ui.lookEl.innerHTML).toBe('');
  const hp = read();
  expect(hp).toContain('12/12');
  Object.assign(m, { hp: 11.05, aware: 0.2, flee: 3 });
  expireLook();
  expect(ui.lookEl.innerHTML).toBe(hp);
  ui.lookHTML = ui.lookEl.innerHTML = '転移中';
  m.hidden = true;
  expireLook();
  expect(ui.aimMon).toBeNull();
  expect(ui.lookEl.innerHTML).toBe('転移中');
  expect(read()).toContain('浮遊する巻物');
  m.hidden = false;
  expireLook();
  expect(ui.lookEl.innerHTML).toBe('');
  expect(ui.aimMon).toBeNull();
});

it('開き始めたり燃え落ちたりした扉を、閉じていると案内し続けない。転移の表示には触れない', () => {
  Object.assign(graphics.camera.position, { x: player.x, y: player.eye, z: player.z });
  for (const patch of [{ o: 0.2 }, { gone: true }]) {
    const door = { bx: player.x, bz: player.z - 1.24, o: 0 };
    currentLocation.level.doors = [door];
    Object.assign(ui, { lookEl: { innerHTML: '' }, lookHTML: '', lookPend: '' });
    look();
    clock.gameTimeSeconds += 0.6;
    look();
    expireLook();
    expect(ui.lookEl.innerHTML).toContain('木の扉');
    Object.assign(door, patch);
    expireLook();
    expect(ui.lookEl.innerHTML).toBe('');
    look();
    clock.gameTimeSeconds += 0.6;
    look();
    expect(ui.lookEl.innerHTML).not.toContain('閉ざされている');
  }
  const door = { bx: player.x, bz: player.z - 1.24, o: 0 };
  currentLocation.level.doors = [door];
  look();
  clock.gameTimeSeconds += 0.6;
  look();
  expect(ui.lookEl.innerHTML).toContain('木の扉');
  ui.lookHTML = ui.lookEl.innerHTML = '転移中';
  door.o = 1;
  expireLook();
  expect(ui.lookEl.innerHTML).toBe('転移中');
});

function shot(patch) {
  // 発射後、撃ち手は右へ移動。矢は正面からまっすぐ飛んでくる。
  const src = { ty: { name: '天使', ch: 'A', col: [1, 0.8, 0.2], scale: 1 }, x: player.x + 6, z: player.z, visible: true, ...patch };
  const s = { x: player.x, y: player.eye - 0.45, z: player.z - 0.1, vx: 0, vy: 0, vz: 10, t: 0.6, dmg: 5, src, dodged: false };
  fight.foeShots = [s];
  return s;
}
it.each([{ visible: false }, { hidden: true }, { drawHide: true }, { dead: true }, { down: 1 }])(
  '撃った相手を見失った時は矢の向きだけを使い、名前と今の方角を出さない %o',
  (patch) => {
    shot(patch);
    updateFoeShots(0.01);
    expect(player.hp).toBe(35);
    expect(log()).toContain('光の矢');
    expect(log()).not.toContain('天使');
    expect(hurtPlayer.mc).toBe('天使の光の矢');
    expect(vfx.hurtY).toBeGreaterThan(0);
    expect(vfx.hurtX).toBeCloseTo(0);
  },
);
it('かわしても、斬り返しても、隠れた相手を追わず、見えている相手には元の返し刃が届く', () => {
  player.roll = {};
  const avoid = shot({ visible: false });
  updateFoeShots(0.01);
  expect(avoid.dodged).toBe(true);
  expect(log()).toContain('かわした');
  player.roll = null;
  for (const visible of [false, true]) {
    const s = shot({ visible });
    s.z -= 0.32;
    clock.gameTimeSeconds += 3;
    expect(parryShots({ tr: { parry: 2 } }, [0, 0, -1], 2, Math.PI)).toBe(1);
    expect(s.back.k).toBe(1.25);
    expect(Math.hypot(s.vx, s.vy, s.vz)).toBeCloseTo(SHOT_SPEED * 1.3);
    expect(log()).toContain('斬り返した');
    expect(log().includes('天使')).toBe(visible);
    if (visible) expect(s.vx).toBeGreaterThan(0);
    else {
      expect(s.vx).toBeCloseTo(0);
      expect(s.vz).toBeLessThan(0);
    }
  }
  expect(player.hp).toBe(40);
});
it('撃ち手を見分けた時は戦闘中にも名前を出す', () => {
  shot({});
  updateFoeShots(0.01);
  expect(log()).toContain('天使');
  expect(player.hp).toBe(35);
});
