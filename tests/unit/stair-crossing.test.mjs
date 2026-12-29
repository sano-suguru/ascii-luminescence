import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { checkEvents } from '../../src/lib/levels.ts';
import { currentLocation as here, ui, adventure, hudInfo, player } from '../../src/lib/state.ts';
import * as sound from '../../src/lib/audio.ts';
import * as log from '../../src/lib/log.ts';
import { cellCenter, CELL_COUNT } from '../../src/lib/world.ts';

const stair = 488,
  up = 356,
  branch = 549,
  portal = 565,
  hole = 409;
const at = (cell) => {
  [player.x, player.z] = cellCenter(cell);
};
const saved = [here, ui, adventure, hudInfo, player].map((o) => [o, { ...o }]);
beforeEach(() => {
  for (const name of ['sStairs', 'sPortal', 'sFall']) vi.spyOn(sound, name).mockImplementation(() => {});
  vi.spyOn(log, 'msg').mockImplementation(() => {});
  const level = {
    stairs: stair,
    upstairs: up,
    bstairs: { cell: branch, key: 'crypt' },
    portal: { cell: portal, key: 'lab' },
    pit: { [hole]: 1 },
    tile: new Uint8Array(CELL_COUNT),
    roomOf: new Int16Array(CELL_COUNT).fill(-1),
    rooms: [],
    floorCount: 5,
    engr: new Map(),
  };
  Object.assign(here, { depth: 3, level, transition: null, lockCell: -1, stairsSeen: true });
  Object.assign(adventure, { dead: false, runState: {} });
  Object.assign(ui, { started: true, helpOn: false, gallery: false });
  Object.assign(player, { lunge: { t: 0.13, dur: 0.2 }, fall: false });
});
afterEach(() => {
  for (const [o, initial] of saved) {
    for (const k of Object.keys(o)) if (!(k in initial)) delete o[k];
    Object.assign(o, initial);
  }
  vi.restoreAllMocks();
});
it.each([
  [stair, undefined],
  [up, 'up'],
  [branch, 'branch'],
  [portal, 'realm'],
])('細剣の突進では入口 %i を通り抜ける。止まってから同じ床を踏めば移れる', (i, go) => {
  at(i);
  checkEvents();
  expect(here.transition).toBeNull();
  expect(sound.sStairs).not.toHaveBeenCalled();
  expect(sound.sPortal).not.toHaveBeenCalled();
  player.lunge = null;
  checkEvents();
  expect(here.transition?.phase).toBe('out');
  expect(here.transition.go).toBe(go);
});
it('出たばかりの入口にとどまった場合は、突進を終えても離れるまで戻らない', () => {
  at(up);
  here.lockCell = up;
  checkEvents();
  player.lunge = null;
  checkEvents();
  expect(here.transition).toBeNull();
  at(up + 1);
  checkEvents();
  expect(here.lockCell).toBe(-1);
  at(up);
  checkEvents();
  expect(here.transition?.go).toBe('up');
});
it('崩れた穴は突進中でも落ちる', () => {
  at(hole);
  checkEvents();
  expect(player.fall).toBe(true);
  expect(here.transition?.phase).toBe('out');
  expect(sound.sFall).toHaveBeenCalledOnce();
});
