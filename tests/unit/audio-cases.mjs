// 効果音を増やした時も見た目の乱数が進んでいないかを区別するため、音の乱数を別に固定する。
import { nth } from '../../src/lib/array.ts';
import { setSoundRand } from '../../src/lib/random.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { musicState, soundState, blaze, currentLocation, player } from '../../src/lib/state.ts';
import {
  CELL,
  LQ_BOG,
  LQ_DEEP,
  LQ_LAVA,
  LQ_WATER,
  MAP_HEIGHT,
  MAP_WIDTH,
  CELL_COUNT,
  TILE_CHASM,
  TILE_CRYSTAL,
} from '../../src/lib/world.ts';
import { fakeAudio, fakeAudioClass, logText } from './fake-audio.mjs';

const FIX = ['torch', 'brazier', 'lava', 'abyss', 'fall', 'embers', 'crystal'];
const LIQ = [LQ_WATER, LQ_DEEP, LQ_LAVA, LQ_BOG];

/** 小さな地図：液体・崖・水晶の塊と、部屋（半分くらいが洞窟）。マスの欄は、まわりの音が読む物だけ */
function makeMap(r) {
  const tile = new Uint8Array(CELL_COUNT),
    liquid = new Uint8Array(CELL_COUNT),
    roomOf = new Int16Array(CELL_COUNT).fill(-1),
    rooms = [];
  const blob = (big, put) => {
    const cx = Math.floor(r() * MAP_WIDTH),
      cz = Math.floor(r() * MAP_HEIGHT),
      rad = 1 + r() * big;
    for (let z = Math.max(0, Math.floor(cz - rad)); z <= Math.min(MAP_HEIGHT - 1, cz + rad); z++)
      for (let x = Math.max(0, Math.floor(cx - rad)); x <= Math.min(MAP_WIDTH - 1, cx + rad); x++)
        if (Math.hypot(x - cx, z - cz) <= rad) put(z * MAP_WIDTH + x);
  };
  for (let k = 0; k < 24; k++) {
    const ri = rooms.length;
    rooms.push({ cave: r() < 0.5 });
    blob(12, (i) => (roomOf[i] = ri));
  }
  for (let k = 0; k < 20; k++) {
    const lq = LIQ[Math.floor(r() * LIQ.length)];
    blob(5, (i) => (liquid[i] = lq));
  }
  for (let k = 0; k < 10; k++) {
    const t = r() < 0.5 ? TILE_CHASM : TILE_CRYSTAL;
    blob(5, (i) => (tile[i] = t));
  }
  return { tile, liquid, roomOf, rooms };
}

/** seeds：場合のシードの数（1つのシードで、43の場合） */
export function audioCases(F, seeds) {
  const out = [];
  let log = [];
  const hadWindow = 'window' in globalThis,
    saved = {
      setTimeout: globalThis.setTimeout,
      random: Math.random,
      sound: setSoundRand(Math.random),
      window: globalThis.window,
      soundState: { ...soundState },
      player: { ...player },
      currentLocation: {
        level: currentLocation.level,
        depth: currentLocation.depth,
        fixtures: currentLocation.fixtures,
        monsters: currentLocation.monsters,
      },
      fire: blaze.fire,
      root: musicState.root,
      nextBar: musicState.nextBar,
    };
  globalThis.setTimeout = (fn, ms) => {
    log.push(['setTimeout', ms]);
    fn();
    return 0;
  };
  Math.random = () => {
    log.push(['Math.random']);
    return 0.5;
  };
  const sum = (b) => (b ? b.data.reduce((s, d) => s + d.reduce((a, x) => a + x, 0), 0) : null);
  // 1つの場合：状態を作り（setup）、呼ぶ（call）。状態を作る間と呼ぶ間の乱数は、それぞれシードで決める
  const run = (seed, setup, call) => {
    const r = mulberry32(seed);
    log = [];
    setSoundRand(mulberry32(seed * 3 + 2));
    setup(r);
    setSoundRand(mulberry32(seed * 7 + 1));
    let ret,
      err = null;
    try {
      ret = call();
    } catch (e) {
      err = String(e.message).slice(0, 40);
    }
    out.push(
      logText({
        ret: typeof ret === 'object' && ret ? ret.id : ret,
        err,
        log,
        env: soundState.env,
        envT: soundState.secondsUntilAmbientUpdate,
        noise: sum(soundState.noise),
        L: Object.keys(soundState.ambientLoops),
        ctx: !!soundState.ctx,
      }),
    );
  };
  // 音の部品を作る偽の window（鳴らせるのは約85%。左右の部品が無いのは約15%）
  const audioWindow = (r) => ({ AudioContext: fakeAudioClass(log, r() < 0.85 ? 'running' : 'suspended', r() >= 0.15) });
  const base = (r, withCtx = true) => {
    player.x = 4 + r() * (MAP_WIDTH * CELL - 8);
    player.z = 4 + r() * (MAP_HEIGHT * CELL - 8);
    player.yaw = (r() - 0.5) * 7;
    soundState.volumeLevel = Math.floor(r() * 4);
    soundState.on = r() < 0.85;
    soundState.secondsUntilAmbientUpdate = r() * 0.5 - 0.2;
    soundState.env = { water: 0, lava: 0, chasm: 0, bog: 0, xtal: 0, burn: 0, fire: 0, fx: 0, fz: 0, cave: false };
    soundState.ctx = soundState.master = soundState.input = soundState.wet = soundState.noise = null;
    soundState.ambientLoops = {};
    // 偽の Web Audio の時計は止まっているので、続けて鳴らさない音（当たり・画面の音）の時刻を、場合ごとに戻す
    soundState.lastHitSeconds = soundState.lastUiTickSeconds = -1;
    if (withCtx) {
      globalThis.window = audioWindow(r);
      F.sndInit();
    }
  };
  const xz = (r) => (r() < 0.25 ? [undefined, undefined] : [player.x + (r() - 0.5) * 50, player.z + (r() - 0.5) * 50]);
  const one = [
    ['sndReady', () => []],
    ['sDist', xz],
    ['sPan', xz],
    ['sOut', (r) => [...xz(r), r(), r() < 0.5 ? undefined : r()]],
    ['sNoise', (r) => [r() * 9, r() * 2, 'lowpass', 100 + r() * 3000, r() * 2, { id: 'out' }, r() < 0.5 ? 50 + r() * 900 : undefined]],
    ['sTone', (r) => [r() * 9, 'sine', 100 + r() * 900, r() < 0.5 ? 0 : 50 + r() * 900, r() * 2, { id: 'out' }]],
    ['sDrip', (r) => [...xz(r), r()]],
    ['sCrackle', (r) => [...xz(r), r()]],
    ['sCrackleBurst', xz],
    ['sBubble', (r) => [...xz(r), r(), r() < 0.5]],
    ['sChime', (r) => [...xz(r), r()]],
    ['sBoom', (r) => [r()]],
    ['sWhoosh', () => []],
    ['sRumble', (r) => [r(), r() * 3]],
    ['sCreak', (r) => [...xz(r), r() < 0.5 ? undefined : r()]],
    ['sSplash', (r) => [r()]],
    ['sHiss', (r) => [...xz(r), r() * 2]],
    ['sAlert', xz],
    ['sRoar', () => []],
    ['sSqueak', xz],
    ['sHowl', xz],
    ['sAlarm', xz],
    ['sImpact', (r) => [nth(['cut', 'stab', 'blunt', 'burn', 'punch'], Math.floor(r() * 5)), r(), ...xz(r)]],
    ['sDull', xz],
    ['sXbow', () => []],
    ['sHurt', () => []],
    ['sFell', xz],
    ['sWindup', (r) => [{ x: xz(r)[0] ?? player.x, z: player.z + (r() - 0.5) * 50 }]],
    [
      'sWindupCut',
      (r) => {
        // 7割は溜めの音が鳴っている生き物、残りは鳴っていない生き物
        const m = { x: player.x + (r() - 0.5) * 50, z: player.z + (r() - 0.5) * 50 };
        if (r() < 0.7) F.sWindup(m);
        return [m];
      },
    ],
    ['sStep', (r) => [['stone', 'ice', 'grass', 'mud'][Math.floor(r() * 4)], r() < 0.5, r() * 0.2]],
    ['sStairs', (r) => [r() < 0.5]],
    ['sPortal', () => []],
    ['sFall', () => []],
    ['sDenied', () => []],
    ['sLever', xz],
    ['sGate', (r) => [...xz(r), r()]],
    ['sPickup', xz],
    ['sHeal', (r) => [...xz(r), r() < 0.5]],
    ['sLevelUp', () => []],
    ['sSwap', () => []],
    ['sChoose', () => []],
    ['sTick', () => []],
  ];
  try {
    for (let s = 1; s <= seeds; s++) {
      // 音の部品を作る（はじめて・止まっていたのを動かす・AudioContext が無い・webkitAudioContext だけ）
      run(
        s,
        (r) => {
          base(r, false);
          const k = r();
          globalThis.window = k < 0.1 ? {} : k < 0.2 ? { webkitAudioContext: fakeAudioClass(log) } : { AudioContext: fakeAudioClass(log) };
          if (r() < 0.2) soundState.ctx = fakeAudio(log, 'suspended');
        },
        () => F.sndInit(),
      );
      for (const [nm, args] of one) {
        let a = [];
        run(
          s * 31 + nm.length,
          (r) => {
            base(r);
            a = args(r);
          },
          () => F[nm](...a),
        );
      }
      // まわりの音（液体・崖・水晶の近くに立つことが多い。火・備品・飛ぶ生き物はでたらめに置く）
      run(
        s * 977,
        (r) => {
          base(r);
          if (r() < 0.05) soundState.ctx = null;
          const D = makeMap(r);
          currentLocation.level = D;
          currentLocation.depth = 1 + Math.floor(r() * 13);
          const cells = [];
          for (let i = 0; i < CELL_COUNT; i++) if (D.liquid[i] || D.tile[i] === TILE_CHASM || D.tile[i] === TILE_CRYSTAL) cells.push(i);
          if (cells.length && r() < 0.8) {
            const c = cells[Math.floor(r() * cells.length)];
            player.x = ((c % MAP_WIDTH) + 0.5) * CELL + (r() - 0.5) * 8;
            player.z = (Math.floor(c / MAP_WIDTH) + 0.5) * CELL + (r() - 0.5) * 8;
          }
          blaze.fire = new Float32Array(CELL_COUNT);
          for (let k = 0; k < 40; k++) blaze.fire[Math.floor(r() * CELL_COUNT)] = r() < 0.5 ? r() * 2 : 0;
          currentLocation.fixtures = Array.from({ length: Math.floor(r() * 12) }, () => ({
            type: FIX[Math.floor(r() * FIX.length)],
            x: player.x + (r() - 0.5) * 30,
            z: player.z + (r() - 0.5) * 30,
          }));
          currentLocation.monsters = Array.from({ length: Math.floor(r() * 6) }, () => ({
            x: player.x + (r() - 0.5) * 24,
            z: player.z + (r() - 0.5) * 24,
            ty: { flier: r() < 0.5 },
            visible: true,
          }));
          // 半分は音楽の場面に入っている時（低い持続音が曲の主音に合う）。そのうち3/4は曲が鳴っていて（地鳴りと風が下がる）、残りは楽器を作っている途中
          musicState.root = r() < 0.5 ? 40 + Math.floor(r() * 40) : null;
          musicState.nextBar = musicState.root !== null && r() < 0.75 ? r() * 9 : Infinity;
        },
        () => {
          for (let k = 0; k < 6; k++) F.sndUpdate(0.02 + ((k * 0.11) % 0.4));
        },
      );
    }
  } finally {
    globalThis.setTimeout = saved.setTimeout;
    Math.random = saved.random;
    setSoundRand(saved.sound);
    if (hadWindow) globalThis.window = saved.window;
    else delete globalThis.window;
    Object.assign(soundState, saved.soundState);
    Object.assign(player, saved.player);
    Object.assign(currentLocation, saved.currentLocation);
    blaze.fire = saved.fire;
    musicState.root = saved.root;
    musicState.nextBar = saved.nextBar;
  }
  return out.join('\n');
}
