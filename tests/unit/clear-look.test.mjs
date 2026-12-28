import { afterEach, expect, it } from 'vitest';
import { CROSSING_SECONDS } from '../../src/lib/circles.ts';
import { updateEvents } from '../../src/lib/events.ts';
import { look } from '../../src/lib/look.ts';
import { currentLocation, player, ui } from '../../src/lib/state.ts';
import { cellCenter } from '../../src/lib/world.ts';
const before = { ui: { ...ui }, location: { ...currentLocation }, player: { ...player } };
afterEach(() => {
  Object.assign(currentLocation, before.location);
  Object.assign(ui, before.ui);
  Object.assign(player, before.player);
});
function setOld() {
  Object.assign(ui, {
    aimMon: {},
    started: true,
    lookHTML: 'Teleporting',
    lookPend: 'circle',
    lookPendT: 4,
    lookEl: { innerHTML: 'Teleporting' },
  });
}
function empty() {
  expect(ui.lookEl.innerHTML).toBe('');
  expect(ui.lookHTML).toBe('');
  expect(ui.lookPend).toBe('');
  expect(ui.aimMon).toBe(null);
}
it('陣を離れる歩で転移の表示と前の照準を消す。次の視界更新を待たない', () => {
  const ev = { type: 'tele', a: 600, b: 988, lock: -1 };
  const [x, z] = cellCenter(ev.a);
  Object.assign(currentLocation, { events: [ev], level: { teleMsg: true }, transition: null });
  Object.assign(player, { x, z, vx: 0, vz: 0, lunge: 0, roll: 0, netT: 0 });
  setOld();
  updateEvents(CROSSING_SECONDS - 0.02, 0);
  expect(ui.lookEl.innerHTML).toEqual('Teleporting');
  updateEvents(0.03, 0);
  expect([player.x, player.z]).toEqual(cellCenter(ev.b));
  empty();
});
it('移る先でも同じものを見た時に、前の階から見続けていた扱いにしない', () => {
  setOld();
  currentLocation.transition = { phase: 'out', t: 0, regen: false };
  look();
  empty();
});
