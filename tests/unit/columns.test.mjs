import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { traceBeam, assistPoint, aimTarget, aimPoint, groundPoint, reflectDir, shotFrame } from '../../src/lib/aim.ts';
import { simPath } from '../../src/lib/chantfx.ts';
import { fireBeam } from '../../src/lib/combat.ts';
import { shooterStep, shotDue, updateFoeShots } from '../../src/lib/foeshots.ts';
import { makeRune, specOf } from '../../src/lib/gear.ts';
import { losClear, pillarFace, shotPillar } from '../../src/lib/occlusion.ts';
import { updateProjs } from '../../src/lib/projs.ts';
import { adventure, currentLocation, ui, graphics, player, fight, clock, gear } from '../../src/lib/state.ts';
import { CELL_COUNT, MAP_WIDTH, TILE_FLOOR, TILE_PILLAR } from '../../src/lib/world.ts';
import { fakeCamera, fakeDom, fakeUniforms } from './fight-cases.mjs';

// 大広間 202。x=31 の視点から、(35, 27) の柱を挟んで x=39 へ。
const i = 13 * MAP_WIDTH + 17;
beforeEach(() => {
  vi.stubGlobal('document', fakeDom().document);
  Object.assign(graphics, { uniforms: fakeUniforms(), camera: fakeCamera() });
  Object.assign(adventure, { dead: false, won: false, maxHp: 40, runSeed: 202, runState: { taken: new Set(), lordsDone: new Set() } });
  Object.assign(currentLocation, {
    monsters: [],
    level: {
      tile: new Uint8Array(CELL_COUNT).fill(TILE_FLOOR),
      ceil: new Float32Array(CELL_COUNT).fill(8),
      doorAt: new Int16Array(CELL_COUNT).fill(-1),
      vaultCell: new Uint8Array(CELL_COUNT),
      solid: new Map(),
    },
  });
  currentLocation.level.tile[i] = TILE_PILLAR;
  Object.assign(ui, { started: true, gallery: null, godMode: false });
  Object.assign(player, { x: 31, z: 27, eye: 1.62, yaw: -Math.PI / 2, pitch: 0, hp: 40, roll: null });
  Object.assign(graphics.camera.position, { x: 31, y: 1.62, z: 27 });
  Object.assign(fight, { projs: [], foeShots: [], beamSegs: [], beamRun: null });
  const hand = (type) => ({ atk: makeRune(type), slots: [], turn: 0, slotN: 0, elem: null, trig: null });
  gear.hands = { L: hand('blade'), R: hand('beam') };
  clock.gameTimeSeconds = 20;
});
afterEach(() => vi.unstubAllGlobals());

it('柱の縁と上端。マスの角と短い柱の上は抜けられる', () => {
  for (const [z, clear] of [
    [27, false],
    [27.479, false],
    [27.481, true],
    [26.5, true],
  ]) {
    expect(losClear(31, 1, z, 39, 1, z)).toBe(clear);
    expect(losClear(39, 1, z, 31, 1, z)).toBe(clear);
    expect(!shotPillar(34.2, 1, z, 35.8, 1, z)).toBe(clear);
  }
  currentLocation.level.vaultCell[i] = 1;
  expect(losClear(31, 4.5, 27, 39, 4.5, 27)).toBe(true);
  expect(pillarFace(i, 35, 5, 27, 35, 3, 27)).toEqual([0, 1, 0]);
  expect(pillarFace(i, 34, 5, 27, 36, 4.3, 27)).toBeNull();
});

it('照準・落下点・詠唱中の予測・実際の光線が柱で止まる。密着しても手先から抜けない', () => {
  const x = aimPoint()[0];
  expect(x).toBeGreaterThan(34);
  expect(x).toBeLessThan(35);
  const floor = groundPoint([31, 1, 27], [1, 0, 0])[0];
  expect(floor).toBeGreaterThan(34);
  expect(floor).toBeLessThan(34.52);
  const path = simPath(specOf('R'));
  fireBeam('R', [1, 0, 0], [31, 1, 27], false);
  for (const end of [path.end, fight.beamSegs[0].pts.at(-1)]) {
    expect(end[0]).toBeGreaterThan(34);
    expect(end[0]).toBeLessThan(35);
  }
  graphics.camera.position.x = 34.14;
  player.x = 34.14;
  expect(shotFrame('R', true, 'bolt').o[0]).toBeLessThan(34.52);
});

it('撃とうとする敵は柱を避ける。飛んできた矢、斬り返した矢も柱で止まる', () => {
  const m = { ty: { scale: 1 }, noticed: true, x: 39, y: 0, z: 27, yaw: -Math.PI / 2 };
  shooterStep(m, 1 / 30, 8);
  expect(m.charge || 0).toBe(0);
  m.z = 29;
  shooterStep(m, 1 / 30, 8);
  expect(m.charge).toBeGreaterThan(0);
  const s = { x: 35.6, y: 1.17, z: 27, vx: -24, vy: 0, vz: 0, t: 0.14, src: m };
  expect(shotDue(s)).toBe(Infinity);
  fight.foeShots = [s, { ...s, back: { k: 1 } }, { ...s, z: 27.55 }];
  updateFoeShots(0.05);
  expect(fight.foeShots.map((o) => o.z)).toEqual([27.55]);
  expect(player.hp).toBe(40);
});

it('貫きの印は最初の柱まで。奥にいる敵の有無で道や括弧は変わらない', () => {
  const atk = makeRune('bolt');
  atk.traits = [{ k: 'pierce', lv: 5 }];
  gear.hands.L.atk = gear.hands.R.atk = atk;
  const sp = specOf('L');
  const path = simPath(sp);
  expect(path.pierces).toBe(true);
  expect(path.end[0]).toBeLessThan(35);
  expect(path.hitM).toBeNull();
  const m = { ty: { scale: 1 }, visible: true, x: 39, y: 1, z: 27 };
  currentLocation.monsters = [m];
  ui.crossMon = m;
  ui.targetCheckedAtSeconds = clock.gameTimeSeconds;
  expect(aimTarget()).toBeNull();
  expect(simPath(sp)).toEqual(path);
  m.visible = false;
  expect(simPath(sp)).toEqual(path);
});
it('柱の脇の見えている敵は選べる。見失ったフレームで候補から外れる', () => {
  const m = { ty: { scale: 1 }, visible: true, x: 39, y: 1, z: 27 };
  currentLocation.monsters = [m];
  currentLocation.level.tile[i] = TILE_FLOOR;
  ui.targetCheckedAtSeconds = -1;
  ui.crossMon = null;
  expect(aimTarget()).toBe(m);
  m.visible = false;
  expect(aimTarget()).toBeNull();
});

function arrow(z, bounce = 0, pierce = 0) {
  return {
    kind: 'bolt',
    x: 34.2,
    y: 1.2,
    z,
    vx: 32,
    vy: 0,
    vz: 0,
    bounce,
    t: 0,
    hit: new Set(),
    sp: { atk: 'bolt', aff: {}, tr: { pierce } },
  };
}
it('速い矢はすり抜けず、反射は円柱の法線に従う。貫通は一度分だけ使う', () => {
  const straight = arrow(27),
    side = arrow(27.5),
    hit = arrow(27.24, 1),
    through = arrow(27, 0, 5);
  fight.projs = [straight, side, hit, through];
  updateProjs(0.05);
  expect(straight.dead).toBe(true);
  expect(side.x).toBeCloseTo(35.8);
  expect(hit.vx).toBeCloseTo(-16);
  expect(hit.vz).toBeCloseTo(16 * Math.sqrt(3));
  expect(hit.bounce).toBe(0);
  expect(through.x).toBeCloseTo(35.8);
  expect(through.wallPass).toBe(0);
  currentLocation.level.tile[i + 2] = TILE_PILLAR;
  for (let n = 0; n < 3; n++) updateProjs(0.05);
  expect(through.dead).toBe(true);
  expect(reflectDir(34, 1, 27, [1, 0, 0], [-1, 0, 0])).toEqual([-1, 0, 0]);
});

it('顔の上を狙った時、主の額まで照準と飛ぶ道が続く。頭上や横に広がった腕だけには当てない', () => {
  currentLocation.level.tile[i] = TILE_FLOOR;
  currentLocation.level.ceil.fill(14);
  const m = { ty: { scale: 3.6, form: 'deepkraken', habitat: 'deep' }, visible: true, x: 39, y: 0, z: 27, rise: 1 };
  currentLocation.monsters = [m];
  const sp = specOf('R');
  for (const y of [1.5, 3.7, 6.2]) {
    if (y > 6) m.rise = 0; // 主の頭は常に水面の上にある
    ui.targetCheckedAtSeconds = -1;
    player.pitch = Math.atan2(y - player.eye, 8);
    expect(aimTarget()).toBe(m);
    expect(aimPoint()[0]).toBeLessThan(39);
    expect(simPath(sp).hitM).toBe(m);
    const aim = assistPoint([31, 1.2, 27], 'beam');
    if (y >= 3.7) expect(aim[1]).toBeGreaterThan(3);
  }
  for (const [height, z] of [
    [11, 27],
    [2, 33],
  ]) {
    ui.targetCheckedAtSeconds = -1;
    player.pitch = Math.atan2(height - player.eye, 8);
    m.z = z;
    expect(aimTarget()).toBeNull();
    expect(simPath(sp).hitM).toBeNull();
  }
});

it('姿が消えた瞬間から、杖・隕鉄・矢・光線が示す場所はそこに何もいない時と同じ', () => {
  currentLocation.level.tile[i] = TILE_FLOOR;
  const summary = () => [aimPoint(), groundPoint([31, 1.6, 27], [1, 0, 0]), assistPoint([31, 1.2, 27], 'bolt'), simPath(specOf('R'))];
  const empty = summary();
  for (const state of [{ visible: false }, { hidden: true }, { drawHide: true }, { down: 0 }, { rise: 0.15 }]) {
    const m = { ty: { scale: 1, habitat: 'deep' }, visible: true, x: 39, y: 1, z: 27, rise: 1 };
    currentLocation.monsters = [m];
    ui.targetCheckedAtSeconds = -1;
    expect(aimTarget()).toBe(m);
    Object.assign(m, state);
    expect(summary()).toEqual(empty);
    expect(aimTarget()).toBeNull();
  }
});

it('長さを伸ばした光線は同じ刻みで進み、反射後に壁がなくても残りの長さを描く', () => {
  gear.hands.R.atk.traits = [{ k: 'length', lv: 5 }];
  currentLocation.level.tile[i] = TILE_FLOOR;
  const sp = specOf('R');
  const preview = simPath(sp);
  expect(preview.end[0]).toBeGreaterThan(51);
  const start = [31, 1.6, 27],
    dir = [1, 0, 0];
  currentLocation.level.tile[i] = TILE_PILLAR;
  sp.aff.bounce = 1;
  const next = traceBeam(sp, start, dir, 'preview');
  const wall = vi.fn();
  const hit = traceBeam(sp, start, dir, wall);
  expect(wall).toHaveBeenCalledTimes(1);
  expect(hit.end).toEqual(next.end);
  expect(hit.pts).toHaveLength(3);
  expect(hit.pts[1][0]).toBeGreaterThan(34);
  expect(hit.pts.at(-1)[0]).toBeLessThan(18);
});

it('コウモリは体の真ん中を狙う。見えなくなれば直撃はしても予告に出さない', () => {
  const sp = specOf('R'),
    at = [31, 1.62, 27],
    dir = [1, 0, 0];
  currentLocation.level.tile[i] = TILE_FLOOR;
  const m = { ty: { scale: 1, flier: true }, visible: true, x: 39, y: 1.62, z: 27 };
  currentLocation.monsters = [m];
  ui.targetCheckedAtSeconds = -1;
  expect(assistPoint(at, 'beam')).toEqual([39, 1.62, 27]);
  expect(traceBeam(sp, at, dir, 'preview').hitM).toBe(m);
  m.visible = false;
  const shown = traceBeam(sp, at, dir, 'preview');
  expect(shown.hitM).toBeNull();
  expect(shown.end[0]).toBe(43);
  expect(traceBeam(sp, at, dir, vi.fn()).hitM).toBe(m);
});

it('扉を閉めた時、向こう側の体をまだ覚えていても手元と着弾の予告は手前で止まる', () => {
  currentLocation.level.tile[i] = TILE_FLOOR;
  currentLocation.level.doors = [{ o: 0, gone: false }];
  currentLocation.level.doorAt[i] = 0;
  currentLocation.monsters = [{ ty: { scale: 1 }, visible: true, x: 39, y: 1, z: 27 }];
  ui.targetCheckedAtSeconds = -1;
  expect(aimTarget()).toBeNull();
  expect(aimPoint()[0]).toBeLessThan(34.5);
  expect(simPath(specOf('R')).hitM).toBeNull();
});
