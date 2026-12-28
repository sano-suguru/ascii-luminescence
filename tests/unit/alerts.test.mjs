import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sAlarm, sAlert, sHowl, sCrackleBurst } from '../../src/lib/audio.ts';
import { brimFlare } from '../../src/lib/ground.ts';
import { CELL_COUNT, MAP_WIDTH, SF_BRIM, TILE_FLOOR } from '../../src/lib/world.ts';
import { setLang } from '../../src/lib/lang.ts';
import { beastAwake, onNoticed } from '../../src/lib/status.ts';
import { blaze, currentLocation, logMessages, player, ui, vfx } from '../../src/lib/state.ts';

vi.mock('../../src/lib/audio.ts', () => ({ sAlert: vi.fn(), sAlarm: vi.fn(), sHowl: vi.fn(), sRoar: vi.fn(), sCrackleBurst: vi.fn() }));

const old = { monsters: currentLocation.monsters, times: ui.noticeMsgT, shake: vfx.shake };
const foe = (overrides = {}) => ({
  g: 0,
  x: 7,
  z: 5,
  visible: true,
  aware: 0,
  ty: { name: 'ファントム', ch: 'P', col: [1, 0, 0] },
  ...overrides,
});
const lines = () => logMessages.map((m) => m.html).join(' ');

it('別の生き物が踏んだ硫黄でも燃え移るが、足元の伝言は自分で踏むまで取っておく', () => {
  const first = MAP_WIDTH * 3 + 3;
  const surface = new Uint8Array(CELL_COUNT).fill(SF_BRIM);
  const cells = new Uint32Array(CELL_COUNT);
  const restore = { ...currentLocation },
    oldFire = { ...blaze };
  try {
    Object.assign(currentLocation, {
      brimMsg: false,
      level: { surface, tile: new Uint8Array(CELL_COUNT).fill(TILE_FLOOR) },
      fovStamp: 2,
      visibleCellStamps: cells,
    });
    Object.assign(blaze, { burning: [], fire: new Float32Array(CELL_COUNT), fuel: new Float32Array(CELL_COUNT).fill(1) });
    brimFlare(first, false);
    expect(blaze.fire[first + 1]).toBeGreaterThan(0);
    expect(sCrackleBurst).not.toHaveBeenCalled();
    cells[first + 4] = 2;
    brimFlare(first + 4, false);
    expect(sCrackleBurst).toHaveBeenCalledOnce();
    expect(lines()).toBe('');
    brimFlare(first + 8);
    expect(lines()).toContain('足元の硫黄');
  } finally {
    Object.assign(currentLocation, restore);
    Object.assign(blaze, oldFire);
  }
});

beforeEach(() => {
  vi.stubGlobal('document', { getElementById: () => ({}), querySelectorAll: () => [], documentElement: {} });
  currentLocation.monsters = [];
  ui.noticeMsgT = {};
});
afterEach(() => {
  currentLocation.monsters = old.monsters;
  ui.noticeMsgT = old.times;
  vfx.shake = old.shake;
  logMessages.length = 0;
  setLang('ja', false);
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each([{ visible: false }, { hidden: true }, { drawHide: true }, { down: 0 }, { dead: true }])(
  '相手の姿が読めない時には名前・位置・群れを知らせない %o',
  (flags) => {
    const m = foe(flags),
      other = foe({ sleep: true });
    currentLocation.monsters = [m, other];
    onNoticed(m);
    expect(lines()).toContain('何かに気づかれた');
    expect(lines()).not.toMatch(/ファントム|群れ|P/);
    expect(sAlert).toHaveBeenCalledWith(player.x, player.z);
    expect([other.noticed, other.sleep]).toEqual([true, false]);
  },
);
it('見えている仲間がいる時だけ群れと分かる', () => {
  const m = foe(),
    other = foe({ visible: false });
  currentLocation.monsters = [m, other];
  onNoticed(m);
  expect(lines()).toContain('ファントム');
  expect(lines()).not.toContain('群れ');
  expect(sAlert).toHaveBeenCalledWith(7, 5);
  other.visible = true;
  ui.noticeMsgT = {};
  onNoticed(m);
  expect(lines()).toContain('群れ');
});
it('画面の外で鳴った警報や遠吠えに名と位置を付けない', () => {
  setLang('en', false);
  const m = foe({ visible: false });
  Object.assign(m.ty, { watcher: true, snap: true });
  currentLocation.monsters = [m];
  onNoticed(m);
  expect(lines()).toMatch(/alarm/i);
  expect(lines()).toMatch(/howls/i);
  expect(lines()).toContain('Something noticed you!');
  expect(lines()).not.toMatch(/ファントム|Phantom/);
  for (const play of [sAlarm, sHowl, sAlert]) expect(play).toHaveBeenCalledWith(player.x, player.z);
});
it('先に咆哮を聞いた場合は、姿を見た時に名前と伝承が分かる', () => {
  const m = foe({ visible: false, sleep: true });
  Object.assign(m.ty, { beast: true, lore: '山の言い伝え' });
  currentLocation.monsters = [m];
  onNoticed(m);
  expect([m.noticed, m.woke, m.sleep, m.seen]).toEqual([true, true, false, false]);
  expect(lines()).toBe('地を揺らす咆哮が響いた。');
  m.visible = true;
  beastAwake(m, false);
  expect(m.seen).toBe(true);
  expect(lines()).toContain('ファントム');
  expect(lines()).toContain('山の言い伝え');
  expect(lines()).not.toMatch(/眠っている|目を覚まし/);
});
