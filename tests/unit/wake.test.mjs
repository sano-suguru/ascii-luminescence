import { expect, it } from 'vitest';
import { wakeOf } from '../../src/lib/fx.ts';
import { currentLocation, fight, player } from '../../src/lib/state.ts';
import { LQ_WATER, MAP_WIDTH } from '../../src/lib/world.ts';

it('水に足を踏み入れたときだけ輪を広げ、停止後の余韻や隠れた姿を水面に出さない', () => {
  const i = 2 * MAP_WIDTH + 3;
  const before = currentLocation.level,
    stamp = currentLocation.visibleCellStamps[i],
    old = fight.boltFx;
  try {
    currentLocation.level = { liquid: { [i]: LQ_WATER } };
    currentLocation.visibleCellStamps[i] = currentLocation.fovStamp;
    const m = { cx: 3, cz: 2, x: player.x, z: player.z, ty: { scale: 1 }, moving: 1, walk: 4.96 };
    fight.boltFx = [];
    // scale 1 の一歩は 4.95。止まった後に滑らかに揺れが収まるときも、この境をまたぐことがある。
    for (const props of [{ moving: 0.015 }, { hidden: true }, { dead: true }, { ty: { scale: 1, habitat: 'deep' }, rise: 0.12 }])
      wakeOf({ ...m, ...props }, 4.94);
    expect(fight.boltFx).toHaveLength(0);
    wakeOf(m, 4.94);
    expect(fight.boltFx.map((f) => f.style)).toEqual(['wake']);
  } finally {
    currentLocation.level = before;
    currentLocation.visibleCellStamps[i] = stamp;
    fight.boltFx = old;
  }
});
