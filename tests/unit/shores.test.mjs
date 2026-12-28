import { afterEach, expect, it, vi } from 'vitest';
import { sndInit, sndUpdate, sWindup } from '../../src/lib/audio.ts';
import { setSoundRand } from '../../src/lib/random.ts';
import { soundState, player, currentLocation, blaze } from '../../src/lib/state.ts';
import { MAP_WIDTH as W, CELL_COUNT, TILE_CHASM, LQ_WATER } from '../../src/lib/world.ts';
import { fakeAudioClass } from './fake-audio.mjs';

let old;
afterEach(() => {
  if (old) setSoundRand(old);
  vi.unstubAllGlobals();
});

function start(stereo = true) {
  const log = [];
  old = setSoundRand(() => 0.99);
  vi.stubGlobal('window', { AudioContext: fakeAudioClass(log, 'running', stereo) });
  Object.assign(soundState, { ctx: null, on: true, volumeLevel: 1 });
  sndInit();
  Object.assign(player, { x: 41, z: 41, yaw: 0 });
  const floor = { tile: new Uint8Array(CELL_COUNT), liquid: new Uint8Array(CELL_COUNT), roomOf: new Int16Array(CELL_COUNT).fill(-1) };
  Object.assign(currentLocation, {
    level: floor,
    depth: 3,
    visibleCellStamps: new Uint32Array(CELL_COUNT).fill(5),
    fovStamp: 5,
    monsters: [],
    fixtures: [],
  });
  blaze.fire = new Float32Array(CELL_COUNT);
  log.length = 0;
  const listen = () => {
    log.length = 0;
    soundState.secondsUntilAmbientUpdate = 0;
    sndUpdate(0.1);
    return log.filter((r) => r[1] === 'pan' && r[2] === 'setTargetAtTime').map((r) => r[3]);
  };
  return { log, floor, listen };
}
const center = W * 20 + 20;
it('片岸と崖の向きが振り返ると入れ替わり、両岸や見えない流れは片方に寄せない', () => {
  const { floor, listen } = start();
  for (let dx = 1; dx <= 4; dx++) {
    floor.liquid[center + dx] = LQ_WATER;
    floor.tile[center - dx] = TILE_CHASM;
  }
  const [bank, , wind] = listen();
  expect(bank).toBeGreaterThan(0.35);
  expect(wind).toBeLessThan(-0.35);
  expect(soundState.env.bank).toBeCloseTo(0);
  player.yaw = Math.PI;
  const [back, , windBack] = listen();
  expect(back).toBeCloseTo(-bank);
  expect(windBack).toBeCloseTo(-wind);
  for (let dx = 1; dx <= 4; dx++) {
    floor.tile[center - dx] = 0;
    floor.liquid[center - dx] = LQ_WATER;
  }
  expect(listen()[0]).toBeCloseTo(0);
  expect(soundState.env.bank).toBeUndefined();
  floor.liquid.fill(0);
  for (let dx = 1; dx <= 4; dx++) floor.liquid[center + dx] = LQ_WATER;
  currentLocation.fovStamp++;
  expect(Math.abs(listen()[0])).toBe(0);
  expect(soundState.env.water).toBeGreaterThan(0);
  expect(soundState.env.bank).toBeUndefined();
});
it('滝と灯を左右で聴き分けられる。左右のない端末でも音は出る', () => {
  const set = () => {
    currentLocation.fixtures = [
      { type: 'fall', x: 46, z: 41 },
      { type: 'torch', x: 39, z: 41 },
    ];
  };
  const { listen } = start();
  set();
  const [bank, fire] = listen();
  expect(bank).toBeGreaterThan(0);
  expect(fire).toBeLessThan(0);
  const previous = old;
  const mono = start(false);
  old = previous;
  set();
  expect(mono.listen()).toEqual([]);
  expect(mono.log.some((r) => r[2] === 'setTargetAtTime' && r[3] > 0.15)).toBe(true);
});
it('壁の裏・死亡・睡眠中のコウモリは鳴かない。実際の攻撃の溜めは画面外でも聞こえる', () => {
  const { listen, log } = start();
  setSoundRand(() => 0);
  const bat = { x: 44, z: 41, ty: { flier: true }, visible: true };
  for (const [flags, sounding] of [
    [{}, true],
    [{ visible: false }, false],
    [{ hidden: true }, false],
    [{ drawHide: true }, false],
    [{ down: 1 }, false],
    [{ sleep: true }, false],
    [{ dead: true }, false],
  ]) {
    currentLocation.monsters = [{ ...bat, ...flags }];
    listen();
    expect(log.some((row) => row.includes(5200))).toBe(sounding);
  }
  sWindup({ x: 41, z: 44 });
  expect(log.some((row) => row.includes(1800))).toBe(true);
});
