import { expect, it } from 'vitest';
import { townSigns } from '../../src/lib/eyes.ts';
import { adventure, currentLocation, player } from '../../src/lib/state.ts';
import { PLACES, gen, loadEnv } from './gen-places.ts';
import { lanternSites } from '../../src/lib/lanterns.ts';
import { workshops } from '../../src/lib/workshops.ts';
import { offerGuide, shopTrail } from '../../src/lib/street-guide.ts';
import { cellCenter } from '../../src/lib/world.ts';

it('知らない工房を目標にせず、工房の印を聞いた後も見た一歩目だけを伝える', async () => {
  const seed = 202;
  const { level: l } = gen(
    await loadEnv(),
    seed,
    PLACES.find((p) => p.inter?.key === 'town'),
    seed,
  );
  const old = {
      level: currentLocation.level,
      explored: currentLocation.explored,
      visibleCellStamps: currentLocation.visibleCellStamps,
      fovStamp: currentLocation.fovStamp,
    },
    rs = { runState: adventure.runState, runSeed: adventure.runSeed };
  const { x, z } = player;
  const seen = new Uint8Array(l.tile.length);
  try {
    Object.assign(adventure, { runSeed: seed, runState: { trades: [] } });
    l.lanterns = lanternSites(l, 'town', seed);
    Object.assign(currentLocation, { level: l, explored: seen, visibleCellStamps: new Uint32Array(l.tile.length), fovStamp: 3 });
    [player.x, player.z] = cellCenter(l.start);
    const a = workshops(l, seed)[0];
    expect(townSigns()).toMatchObject({ shops: [], step: -1, gifts: 0, read: false });
    seen[a.door] = 1;
    expect(townSigns().shops).toEqual([]);
    seen[a.cell] = 1;
    expect(townSigns().shops).toEqual([a.cell]);
    adventure.runState.trades.push(a.kind);
    expect(townSigns()).toMatchObject({ shops: [], gifts: 1 });
    const offered = offerGuide(l, seed, l.start, adventure.runState.trades);
    const path = shopTrail(l, seed, l.start).path;
    seen[path[1]] = 0;
    expect(townSigns()).toMatchObject({ guide: offered, step: -1 });
    seen[path[1]] = seen[path[2]] = 1;
    expect(townSigns().step).toBe(-1);
    currentLocation.visibleCellStamps[path[1]] = currentLocation.fovStamp;
    expect(townSigns().step).toEqual(path[1]);
    expect(townSigns().shops).toEqual([]);
    l.lanterns.read = true;
    expect(townSigns().read).toBe(true);
  } finally {
    Object.assign(adventure, rs);
    Object.assign(currentLocation, old);
    Object.assign(player, { x, z });
  }
});
