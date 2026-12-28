import { afterEach, beforeEach, expect, it } from 'vitest';
import { combatLevel } from '../../src/lib/music.ts';
import { adventure, currentLocation, musicState, player, stealth } from '../../src/lib/state.ts';

let old;
beforeEach(() => {
  old = {
    monsters: currentLocation.monsters,
    won: adventure.won,
    seen: stealth.seen,
    combat: musicState.combat,
    until: musicState.combatUntilSeconds,
  };
  adventure.won = false;
  stealth.seen = true;
  musicState.combat = 0;
  musicState.combatUntilSeconds = 0;
});
afterEach(() => {
  currentLocation.monsters = old.monsters;
  adventure.won = old.won;
  stealth.seen = old.seen;
  musicState.combat = old.combat;
  musicState.combatUntilSeconds = old.until;
});

const foe = (flags) => ({ key: 'lord', ty: {}, visible: true, noticed: true, x: player.x + 5, z: player.z, ...flags });
it.each([{ visible: false }, { hidden: true }, { drawHide: true }, { down: 0 }, { dead: true }])(
  '気づかれても、姿が読めない主を戦いの音で予告しない %o',
  (flags) => {
    currentLocation.monsters = [foe(flags)];
    expect(combatLevel(1)).toBe(1);
    currentLocation.monsters = [foe({ ...flags, key: 'final' })];
    expect(combatLevel(2)).toBe(1);
    currentLocation.monsters = [foe({ ...flags, key: 'B', ty: { boss: true } })];
    expect(combatLevel(3)).toBe(1);
  },
);
it('柱の横切りで切り替えず、見失って5秒で普段の戦いに戻る。勝利時は直ちに止める', () => {
  const m = foe({ noticed: false });
  currentLocation.monsters = [m];
  expect(combatLevel(1)).toBe(1);
  m.noticed = true;
  musicState.combat = combatLevel(2);
  expect(musicState.combat).toBe(2);
  m.visible = false;
  expect(combatLevel(2.3)).toBe(2);
  expect(combatLevel(6.99)).toBe(2);
  musicState.combat = combatLevel(7);
  expect(musicState.combat).toBe(1);
  m.visible = true;
  musicState.combat = combatLevel(8);
  expect(musicState.combat).toBe(2);
  adventure.won = true;
  expect(combatLevel(8.05)).toBe(0);
});
