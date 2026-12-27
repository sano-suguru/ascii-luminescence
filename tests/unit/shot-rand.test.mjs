import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { castRapid, castStar } from '../../src/lib/combat.ts';
import { withVisualRand } from '../../src/lib/random.ts';
import { adventure, fight, gear, currentLocation, player } from '../../src/lib/state.ts';
import { CELL_COUNT, TILE_FLOOR } from '../../src/lib/world.ts';

const spec = (atk, count) => ({ h: 'R', atk, elem: null, aff: { count }, tr: {}, pow: 1 });
const keep = {};
beforeEach(() => {
  Object.assign(keep, {
    D: currentLocation.level,
    mons: currentLocation.monsters,
    hands: gear.hands,
    player: { ...player },
    seed: adventure.runSeed,
    shotN: adventure.shotSequence,
    dead: adventure.dead,
    marks: fight.marks.slice(),
    projs: fight.projs.slice(),
    laters: fight.laters.slice(),
  });
  currentLocation.level = {
    tile: new Uint8Array(CELL_COUNT).fill(TILE_FLOOR),
    ceil: new Float32Array(CELL_COUNT).fill(9),
    doorAt: new Int16Array(CELL_COUNT).fill(-1),
    doors: [],
  };
  currentLocation.monsters = [];
  const hand = (w) => ({ atk: w, slots: [null, null], slotN: 2, turn: 0, elem: null, trig: null });
  gear.hands = { L: hand(null), R: hand({ uid: 1, type: 'rapid' }), B: { b0: null, b1: null } };
  Object.assign(player, { x: 50, z: 50, yaw: 0.4, pitch: 0, eye: 1.6 });
  adventure.runSeed = 12345;
  adventure.dead = false;
});
afterEach(() => {
  currentLocation.level = keep.D;
  currentLocation.monsters = keep.mons;
  gear.hands = keep.hands;
  Object.assign(player, keep.player);
  adventure.runSeed = keep.seed;
  adventure.shotSequence = keep.shotN;
  adventure.dead = keep.dead;
  for (const k of ['marks', 'projs', 'laters']) {
    fight[k].length = 0;
    fight[k].push(...keep[k]);
  }
});

/** shotN から連射し、遅れて撃つ矢を見た目の乱数 vis で全部撃って、矢の向きを返す */
const rapidDirs = (shotN, vis) => {
  adventure.shotSequence = shotN;
  fight.projs.length = 0;
  fight.laters.length = 0;
  withVisualRand(vis, () => {
    castRapid('R', spec('rapid', 2), { dir: [0, 0, 1] });
    for (const l of fight.laters.splice(0)) l.fn();
  });
  return fight.projs.map((p) => [p.vx, p.vy, p.vz].map((v) => v.toFixed(6)).join(','));
};
/** shotN から星を落とし、柱の位置を返す */
const starPts = (shotN, vis) => {
  adventure.shotSequence = shotN;
  fight.marks.length = 0;
  fight.laters.length = 0;
  withVisualRand(vis, () => castStar(spec('star', 3), 50, 50));
  return fight.marks.map((m) => `${m.x.toFixed(6)},${m.z.toFixed(6)}`);
};

describe.each([
  ['連弩のばらつき', rapidDirs, 5],
  ['星のまわりの柱', starPts, 4],
])('%s', (_, run, n) => {
  it('同じ鍵なら、見た目の乱数によらず同じ。続けて撃つと違う', () => {
    const a = run(7, () => 0.1),
      b = run(7, () => 0.9);
    expect(a).toHaveLength(n);
    expect(new Set(a.slice(1)).size).toBe(n - 1); // ばらつきが付いている（全部同じではない）
    expect(b).toEqual(a);
    expect(adventure.shotSequence).toBe(8);
    expect(run(8, () => 0.1)).not.toEqual(a);
  });
});
