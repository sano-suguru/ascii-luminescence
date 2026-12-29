import { must, nth } from './array.ts';
import type { Court } from './courts.ts';
import { canIdentify } from './cover.ts';
import { soundRandom } from './random.ts';
import { clamp } from './rng.ts';
import { CHANT_STEPS, SND_LV, VOWELS, sEnv } from './sound.ts';
import {
  currentLevel,
  type ChantVoice,
  type DroneLoop,
  type SoundLoop,
  type SoundLoops,
  musicState,
  soundState,
  blaze,
  clock,
  gear,
  currentLocation,
  player,
} from './state.ts';
import { took } from './took.ts';
import { CELL, FIRE_TYPES, LQ_BOG, LQ_DEEP, LQ_LAVA, LQ_WATER, MAP_HEIGHT, MAP_WIDTH, TILE_CHASM, TILE_CRYSTAL } from './world.ts';

/** 音を鳴らせるか（音の部品があって動いていて、音量がオフでない） */
export const sndReady = (): boolean | null => soundState.ctx && soundState.ctx.state === 'running' && soundState.on;
/** 音の部品 */
const actx = (): AudioContext => must(soundState.ctx, '音の部品');

/** 作った音の部品（sndInit が soundState に入れる） */
interface SoundParts {
  ctx: AudioContext;
  master: GainNode;
  input: GainNode;
  wet: GainNode;
  noise: AudioBuffer;
  ambientLoops: SoundLoops;
}
/**
 * 音の部品を作る。音量 master は 0 のまま（鳴らし始めるのは sndInit）。作れなければ null（作りかけの部品は閉じる）。
 * 響き（3.4秒の雑音）を作って響きの部品に渡すのが重い（Chromium で 40ms ほど、CPU の遅い端末ではその数倍）
 */
function makeSound(): SoundParts | null {
  let made: AudioContext | null = null;
  try {
    const w: { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext } = window;
    const AC = w.AudioContext || w.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    made = ctx;
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor();
    comp.connect(master);
    const dry = ctx.createGain();
    dry.connect(comp);
    // 響き（3.4秒の、だんだん消える雑音）
    const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 3.4), ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (soundRandom() * 2 - 1) * Math.pow(1 - i / d.length, 2.4);
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    conv.connect(wet);
    wet.connect(comp);
    const input = ctx.createGain();
    input.connect(dry);
    input.connect(conv);
    // 雑音（2秒）
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate),
      nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = soundRandom() * 2 - 1;
    const loop = (type: BiquadFilterType, freq: number, q: number, local = false): SoundLoop => {
      const s0 = ctx.createBufferSource();
      s0.buffer = nb;
      s0.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      s0.connect(f);
      f.connect(g);
      if (local && ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        // モノラルをそのまま左右へ流していた時と、正面の大きさを合わせる。
        pan.channelCountMode = 'explicit';
        g.connect(pan);
        pan.connect(input);
        s0.start();
        return { g, f, pan };
      }
      g.connect(input);
      s0.start();
      return { g, f };
    };
    const rumble = loop('lowpass', 90, 0.7);
    const water = loop('bandpass', 700, 0.6, true);
    const fire = loop('bandpass', 1100, 0.5, true);
    const wind = loop('bandpass', 320, 0.4, true);
    const drone = ctx.createGain();
    drone.gain.value = 0;
    drone.connect(input);
    const os = (
      [
        [55, 'sine', 1],
        [82.6, 'sine', 0.7],
        [110.3, 'triangle', 0.2],
      ] as const
    ).map(([f, ty, v]) => {
      const o = ctx.createOscillator();
      o.type = ty;
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = v;
      o.connect(g);
      g.connect(drone);
      o.start();
      return o;
    });
    return { ctx, master, input, wet, noise: nb, ambientLoops: { rumble, water, fire, wind, drone: { g: drone, o: os } } };
  } catch {
    if (made)
      try {
        made.close().catch(() => {});
      } catch {
        // 閉じる関数が無い古いブラウザでは、閉じずに手放す
      }
    return null;
  }
}
/** 先に作っておいた音の部品（sndPrep。まだ soundState に入れていないので、鳴らない） */
let prepared: SoundParts | null = null;
/**
 * 音の部品を先に作っておく（タイトルを出した時に1回）。迷宮に入る時（sndInit）に重い処理をしないため。
 * soundState には入れないので、sndInit までは音を鳴らさない。作った部品は止めておき（操作の前に作った部品は、ふつうブラウザの決まりでも止まっている）、
 * sndInit が、押した時に動かす
 */
export function sndPrep(): void {
  if (soundState.ctx || prepared) return;
  const t0 = performance.now();
  prepared = makeSound();
  // 自動再生を許すブラウザでは、作った部品がすぐ動く。音量は 0 だが、タイトルの間も鳴り続ける音を作る処理が動くので、押すまで止めておく
  if (prepared)
    try {
      prepared.ctx.suspend().catch(() => {});
    } catch {
      // 止める関数が無い古いブラウザでは、動いたままにする（音量は 0）
    }
  took('sndPrep', t0);
}
/** 音の部品の状態（鳴らし始めた部品か、先に作った部品の state。どちらも無ければ ''。診断の記録 が見る） */
export const sndState = (): string => soundState.ctx?.state ?? prepared?.ctx.state ?? '';
/**
 * 音を鳴らし始める（はじめてのクリックで呼ぶ）。先に作った部品があればそれを使って動かし、無ければここで作る。作れなければ音は鳴らない
 * （次のクリックで、はじめから作り直す）。2回目からは、止まっていたのを動かすだけ（動かせなくても、部品はそのまま使う）
 */
export function sndInit(): void {
  const resume = (ctx: AudioContext): void => {
    try {
      ctx.resume().catch(() => {});
    } catch {
      // 動かす関数が無い古いブラウザでは、そのまま使う
    }
  };
  if (soundState.ctx) {
    resume(soundState.ctx);
    return;
  }
  const t0 = performance.now(),
    early = prepared;
  prepared = null;
  const p = early ?? makeSound();
  if (!p) return;
  soundState.ctx = p.ctx;
  soundState.master = p.master;
  soundState.input = p.input;
  soundState.wet = p.wet;
  soundState.noise = p.noise;
  soundState.ambientLoops = p.ambientLoops;
  p.master.gain.setTargetAtTime(nth(SND_LV, soundState.volumeLevel), p.ctx.currentTime, 1.5);
  if (early) resume(p.ctx);
  took('sndInit', t0, { early: !!early });
}
/** 音の大きさ（聞く位置から 24 離れると 0。位置が無い音は 1） */
export const sDist = (x?: number, z?: number): number =>
  x === undefined ? 1 : Math.pow(clamp(1 - Math.hypot(x - player.x, (z ?? NaN) - player.z) / 24, 0, 1), 1.4);
/** 音の左右（向きから見た左右。位置が無い音は、でたらめに少し左右へ） */
export const sPan = (x?: number, z?: number): number => {
  if (x === undefined) return (soundRandom() - 0.5) * 1.2;
  const dx = x - player.x,
    dz = (z ?? NaN) - player.z,
    l = Math.hypot(dx, dz) || 1;
  return clamp((dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw)) / l, -1, 1) * 0.85;
};
/** 位置 x・z の音の出口（大きさと左右を付けて、響きへつなぐ）。floor があれば、遠くても大きさをその割合より下げない（遠くの仕掛けが動いた音など） */
export function sOut(x: number | undefined, z: number | undefined, vol: number, floor = 0): GainNode {
  const ctx = actx(),
    g = ctx.createGain();
  g.gain.value = vol * Math.max(floor, sDist(x, z));
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = sPan(x, z);
    g.connect(p);
    p.connect(must(soundState.input, '音の入口'));
  } else g.connect(must(soundState.input, '音の入口'));
  return g;
}
/** 雑音を濾した音（時刻 t から dur 秒。f2 があれば、高さを f2 へ動かす）。大きさを付ける部品を返す */
export function sNoise(t: number, dur: number, type: BiquadFilterType, freq: number, q: number, out: AudioNode, f2?: number): GainNode {
  const ctx = actx(),
    s0 = ctx.createBufferSource();
  s0.buffer = soundState.noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
  f.Q.value = q;
  const e = ctx.createGain();
  s0.connect(f);
  f.connect(e);
  e.connect(out);
  s0.start(t, soundRandom() * 1.5);
  s0.stop(t + dur + 0.05);
  return e;
}
/** 音の波（時刻 t から dur 秒。f2 があれば、高さを f1 から f2 へ動かす）。大きさを付ける部品を返す */
export function sTone(t: number, type: OscillatorType, f1: number, f2: number, dur: number, out: AudioNode): GainNode {
  const ctx = actx(),
    o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f1, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const e = ctx.createGain();
  o.connect(e);
  e.connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
  return e;
}

// ---------------------------------------------------------------- 効果音（x・z が無い音は、聞く位置で鳴る）
/** しずく */
export function sDrip(x: number | undefined, z: number | undefined, vol: number): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    f = 900 + soundRandom() * 1500;
  sEnv(sTone(t, 'sine', f, f * 0.55, 0.12, sOut(x, z, vol)), t, 0.004, 0.2);
}
/** 火のはぜる音 */
export function sCrackle(x: number | undefined, z: number | undefined, vol: number): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    d = 0.004 + soundRandom() * 0.014;
  sEnv(sNoise(t, d, 'highpass', 1800 + soundRandom() * 2500, 0.8, sOut(x, z, vol)), t, 0.001, d);
}
/** 続けてはぜる音（35ミリ秒ごとに8回） */
export function sCrackleBurst(x: number | undefined, z: number | undefined): void {
  for (let k = 0; k < 8; k++) setTimeout(() => sCrackle(x, z, 0.5), k * 35);
}
/** 泡（low は溶岩の低い泡） */
export function sBubble(x: number | undefined, z: number | undefined, vol: number, low?: boolean): void {
  if (!sndReady()) return;
  const t = actx().currentTime;
  sEnv(sTone(t, 'sine', low ? 70 : 220, low ? 190 : 650, 0.11, sOut(x, z, vol)), t, 0.01, 0.12);
}
/** 澄んだ鈴の音（水晶など） */
export function sChime(x: number | undefined, z: number | undefined, vol: number): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    f = nth([1046.5, 1174.7, 1318.5, 1568, 1760, 2093], Math.floor(soundRandom() * 6)),
    o = sOut(x, z, vol);
  sEnv(sTone(t, 'sine', f, 0, 2.2, o), t, 0.005, 2.0, 0.6);
  sEnv(sTone(t, 'sine', f * 2.76, 0, 1.2, o), t, 0.003, 1.0, 0.15);
}
/** 初めて中庭に足を踏み入れた時、部屋の中央から返る音。 */
export function sCourt(kind: Court['kind'], x: number, z: number): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(x, z, 0.19, 0.28);
  if (kind === 'bell') {
    for (const [hz, vol, d] of [
      [176, 0.45, 2.6],
      [438, 0.55, 2.15],
      [451, 0.14, 1.76],
      [802, 0.22, 0.86],
      [1490, 0.07, 0.33],
    ] as const)
      sEnv(sTone(t, 'sine', hz, 0, d, o), t, 0.006, d, vol);
  } else if (kind === 'loom') {
    sEnv(sNoise(t, 0.62, 'bandpass', 4800, 3, o, 970), t, 0.04, 0.57, 0.59);
    for (const hz of [713, 719, 2401]) sEnv(sTone(t, 'sine', hz, hz * 1.05, 0.84, o), t, 0.06, 0.78, 0.19);
  } else if (kind === 'kiln') {
    sEnv(sNoise(t, 1.21, 'bandpass', 230, 1.2, o, 2830), t, 0.093, 1.1, 0.82);
    sEnv(sTone(t, 'triangle', 761, 490, 0.46, o), t, 0.017, 0.41, 0.28);
  } else {
    for (const u of [t, t + 0.16]) {
      sEnv(sNoise(u, 0.23, 'bandpass', 3200, 1.5, o, 810), u, 0.002, 0.21, 0.81);
      sEnv(sTone(u, 'triangle', 619, 540, 0.2, o), u, 0.001, 0.17, 0.42);
    }
  }
}
/** 紙をこする二度の音。対がそろった時は、同じ印を打ち返す澄んだ余韻。 */
export function sRubbing(x: number, z: number, paired: boolean): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(x, z, 0.21);
  for (const u of [t, t + 0.18]) sEnv(sNoise(u, 0.18, 'bandpass', 2800, 2.1, o, 920), u, 0.025, 0.15, 0.57);
  if (paired) {
    for (const hz of [934, 940, 2273]) sEnv(sTone(t + 0.29, 'sine', hz, 0, 1.53, o), t + 0.29, 0.005, 1.48, hz > 2000 ? 0.09 : 0.39);
  }
}
/** 爆発 */
export function sBoom(vol: number): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(undefined, undefined, vol);
  sEnv(sNoise(t, 1.3, 'lowpass', 900, 0.7, o, 70), t, 0.01, 1.2);
  sEnv(sTone(t, 'sine', 62, 32, 0.9, o), t, 0.01, 0.85, 0.9);
}
/** 風を切る音 */
export function sWhoosh(): void {
  if (!sndReady()) return;
  const t = actx().currentTime;
  sEnv(sNoise(t, 0.35, 'bandpass', 400, 1.2, sOut(undefined, undefined, 0.55), 2600), t, 0.05, 0.3);
}
/** 地鳴り（dur 秒）。140Hz より下の芯に、小さなスピーカーでも聞こえる 400Hz あたりのざらつきを重ねる */
export function sRumble(vol: number, dur: number): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(undefined, undefined, vol);
  sEnv(sNoise(t, dur, 'lowpass', 140, 0.8, o), t, 0.3, dur);
  sEnv(sNoise(t, dur, 'bandpass', 420, 1.1, o, 300), t, 0.3, dur, 0.5);
}
/** きしむ音（扉など。vol は大きさ） */
export function sCreak(x: number | undefined, z: number | undefined, vol = 0.25): void {
  if (!sndReady()) return;
  const ctx = actx(),
    t = ctx.currentTime,
    o = sOut(x, z, vol),
    f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 700;
  f.Q.value = 5;
  f.connect(o);
  sEnv(sTone(t, 'sawtooth', 150, 92, 0.45, f), t, 0.04, 0.4);
}
/** 水しぶき */
export function sSplash(vol: number): void {
  if (!sndReady()) return;
  const t = actx().currentTime;
  sEnv(sNoise(t, 0.22, 'bandpass', 1300, 0.9, sOut(undefined, undefined, vol), 600), t, 0.005, 0.2);
}
/** しゅうっという音（dur 秒） */
export function sHiss(x: number | undefined, z: number | undefined, dur: number): void {
  if (!sndReady()) return;
  const t = actx().currentTime;
  sEnv(sNoise(t, dur, 'highpass', 3200, 0.5, sOut(x, z, 0.22)), t, 0.15, dur);
}
/** 気づいた時の音（2つの上がる音） */
export function sAlert(x: number | undefined, z: number | undefined): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(x, z, 0.22);
  sEnv(sTone(t, 'triangle', 520, 780, 0.12, o), t, 0.01, 0.14);
  sEnv(sTone(t + 0.13, 'triangle', 780, 1040, 0.12, o), t + 0.13, 0.01, 0.18);
}
/** うなり声（大きな生き物） */
export function sRoar(): void {
  if (!sndReady()) return;
  const ctx = actx(),
    t = ctx.currentTime,
    o = sOut(undefined, undefined, 0.5),
    f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 420;
  f.connect(o);
  sEnv(sTone(t, 'sawtooth', 70, 42, 2.2, f), t, 0.15, 2.0);
  sEnv(sTone(t, 'sawtooth', 104, 61, 2.0, f), t, 0.2, 1.8, 0.6);
  sEnv(sNoise(t, 2.2, 'lowpass', 260, 0.7, o, 90), t, 0.2, 2.0, 0.5);
}
/** 小さな鳴き声（飛ぶ生き物） */
export function sSqueak(x: number | undefined, z: number | undefined): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(x, z, 0.07);
  sEnv(sTone(t, 'sine', 5200, 3600, 0.06, o), t, 0.003, 0.06);
  sEnv(sTone(t + 0.09, 'sine', 5000, 3500, 0.05, o), t + 0.09, 0.003, 0.05);
}

// ---------------------------------------------------------------- 手応えの音（当たる・傷を受ける・倒す・歩く・仕掛け・画面）
// 小さなスピーカー（スマホ・ノートPC）は 200Hz から 400Hz より下をほとんど鳴らさないので、どの音も芯を 400Hz より上に置き、低い音は重ねるだけにする。
/**
 * 武器が当たった音（当たり方と重さ 0 から 1）：切る（高い擦れ）・刺さる（短い打ち込み）・弾ける（鈍い胴鳴り）・焼く（小さなはぜ）・殴る（肉を打つ音）。
 * 重いほど低く長く、重い物には 400Hz あたりの胴鳴りを重ねる。続けて当たっても、30ミリ秒より詰めて鳴らさない
 */
export function sImpact(bite: string, heft: number, x: number | undefined, z: number | undefined): void {
  if (!sndReady()) return;
  const t = actx().currentTime;
  if (t - soundState.lastHitSeconds < 0.03) return;
  soundState.lastHitSeconds = t;
  const o = sOut(x, z, 0.34 + 0.3 * heft),
    k = (0.92 + soundRandom() * 0.16) * (1.25 - 0.45 * heft),
    len = 0.06 + 0.12 * heft;
  if (bite === 'cut') {
    sEnv(sNoise(t, len + 0.04, 'bandpass', 3600 * k, 1.4, o, 1500 * k), t, 0.002, len);
    sEnv(sTone(t, 'triangle', 420 * k, 170 * k, len, o), t, 0.003, len, 0.6);
  } else if (bite === 'stab') {
    sEnv(sNoise(t, 0.05, 'bandpass', 2300 * k, 1.8, o), t, 0.001, 0.04, 1.2);
    sEnv(sTone(t, 'triangle', 620 * k, 240 * k, len, o), t, 0.002, len, 0.8);
  } else if (bite === 'burn') {
    sEnv(sNoise(t, 0.04, 'highpass', 3000 * k, 0.8, o), t, 0.001, 0.03, 0.5);
  } else if (bite === 'punch') {
    sEnv(sNoise(t, 0.07, 'bandpass', 900 * k, 1, o), t, 0.002, 0.06);
    sEnv(sTone(t, 'triangle', 360 * k, 150 * k, 0.09, o), t, 0.002, 0.08);
  } else {
    sEnv(sNoise(t, len + 0.05, 'bandpass', 1300 * k, 0.9, o, 500 * k), t, 0.002, len + 0.03);
    sEnv(sTone(t, 'triangle', 380 * k, 120 * k, len + 0.06, o), t, 0.003, len + 0.05, 0.9);
  }
  if (heft >= 0.8) {
    sEnv(sTone(t, 'sine', 150, 52, 0.26, o), t, 0.004, 0.24, 1);
    sEnv(sTone(t, 'square', 430, 210, 0.1, o), t, 0.003, 0.09, 0.22);
  }
}
/** 連弩が矢を1本撃つ音（弦が鳴る短い音。続けて撃つと、1本ずつ聞き分けられるように） */
export function sXbow(): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(undefined, undefined, 0.3);
  sEnv(sNoise(t, 0.05, 'highpass', 2400, 0.8, o), t, 0.001, 0.04);
  sEnv(sTone(t, 'triangle', 520, 300, 0.07, o), t, 0.002, 0.06, 0.7);
}
/** 効かなかった当たりの鈍い音（こつん） */
export function sDull(x: number | undefined, z: number | undefined): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(x, z, 0.35);
  sEnv(sTone(t, 'triangle', 420, 260, 0.08, o), t, 0.003, 0.08);
  sEnv(sNoise(t, 0.06, 'bandpass', 650, 2, o), t, 0.002, 0.05, 0.6);
}
/** プレイヤーが傷を受けた音：低い衝撃に、鈍い打撃（中ほどの雑音と、倍音の多い短い音）を重ねる */
export function sHurt(): void {
  if (!sndReady()) return;
  const ctx = actx(),
    t = ctx.currentTime,
    o = sOut(undefined, undefined, 0.4),
    f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 1400;
  f.connect(o);
  sEnv(sTone(t, 'sine', 140, 60, 0.25, o), t, 0.01, 0.22);
  sEnv(sTone(t, 'square', 260, 110, 0.14, f), t, 0.003, 0.13, 0.5);
  sEnv(sNoise(t, 0.12, 'bandpass', 800, 0.9, o), t, 0.002, 0.11, 0.8);
}
/** 生き物が倒れた音：沈む音に、崩れる雑音を重ねる */
export function sFell(x: number | undefined, z: number | undefined): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(x, z, 0.35);
  sEnv(sTone(t, 'triangle', 300, 90, 0.4, o), t, 0.01, 0.35);
  sEnv(sNoise(t, 0.35, 'bandpass', 1100, 0.8, o, 400), t, 0.005, 0.32, 0.7);
}
/**
 * 生き物 m が攻撃を溜める音（溜めの 0.55 秒で、こすれる音が上がっていく）。向きが分かるので、見えない所からの攻撃にも備えられる。
 * 溜めが途切れた時に止められるよう、音の出口を soundState.winds に覚える（sWindupCut）
 */
export function sWindup(m: { x: number; z: number }): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(m.x, m.z, 0.32);
  soundState.winds.set(m, o);
  sEnv(sNoise(t, 0.5, 'bandpass', 500, 2.5, o, 1800), t, 0.38, 0.12);
  sEnv(sTone(t, 'triangle', 220, 340, 0.5, o), t, 0.35, 0.12, 0.35);
}
/** 生き物 m の溜めの音を、すぐに消す（溜めが途切れた・倒れた時。鳴っていなければ何もしない） */
export function sWindupCut(m: object): void {
  const o = soundState.winds.get(m);
  if (!o) return;
  soundState.winds.delete(m);
  if (soundState.ctx) o.gain.setTargetAtTime(0, soundState.ctx.currentTime, 0.02);
}
/** 時刻 t の足音1つ（kind は足元：stone・plank・ice・grass・mud。k は高さの倍率、vol は大きさ） */
function stepAt(t: number, kind: string, k: number, vol: number): void {
  const o = sOut(player.x, player.z, vol);
  if (kind === 'plank') {
    sEnv(sNoise(t, 0.043, 'bandpass', 740 * k, 1.3, o), t, 0.002, 0.041, 1.25);
    sEnv(sTone(t, 'sine', 196 * k, 136 * k, 0.1, o), t, 0.002, 0.095, 0.67);
    sEnv(sTone(t + 0.025, 'sine', 384 * k, 334 * k, 0.13, o), t + 0.025, 0.006, 0.12, 0.16);
  } else if (kind === 'ice') {
    sEnv(sNoise(t, 0.03, 'highpass', 3200 * k, 0.8, o), t, 0.001, 0.03);
    sEnv(sTone(t, 'sine', 2300 * k, 2100 * k, 0.05, o), t, 0.002, 0.05, 0.25);
  } else if (kind === 'grass') {
    sEnv(sNoise(t, 0.09, 'highpass', 2500 * k, 0.6, o), t, 0.01, 0.08, 0.8);
  } else if (kind === 'mud') {
    sEnv(sNoise(t, 0.09, 'bandpass', 520 * k, 1.2, o), t, 0.01, 0.08);
    sEnv(sTone(t, 'sine', 160 * k, 90 * k, 0.07, o), t, 0.004, 0.06, 0.6);
  } else {
    sEnv(sNoise(t, 0.06, 'bandpass', 1000 * k, 0.9, o), t, 0.002, 0.055, 1.6);
    sEnv(sTone(t, 'sine', 150 * k, 90 * k, 0.05, o), t, 0.003, 0.05, 0.6);
  }
}
/** 足音（right は右足か。左右で高さを少し変える。vol は大きさ） */
export function sStep(kind: string, right: boolean, vol: number): void {
  if (!sndReady()) return;
  stepAt(actx().currentTime, kind, (right ? 1.06 : 0.94) * (0.97 + soundRandom() * 0.06), vol);
}
/** 階段を上り下りする音（3歩と、吹き抜ける風。下りは歩くたびに低く、上りは高くなる） */
export function sStairs(up: boolean): void {
  if (!sndReady()) return;
  const t = actx().currentTime;
  for (let i = 0; i < 3; i++) stepAt(t + i * 0.2, 'stone', up ? 0.9 + i * 0.08 : 1.1 - i * 0.1, 0.22);
  sEnv(sNoise(t, 1.0, 'bandpass', up ? 500 : 1400, 0.8, sOut(undefined, undefined, 0.22), up ? 1400 : 450), t, 0.3, 0.7);
}
/** 門をくぐる音（上がっていく澄んだ音と、ふくらむ高い雑音） */
export function sPortal(): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(undefined, undefined, 0.3);
  for (let i = 0; i < 5; i++)
    sEnv(sTone(t + i * 0.09, 'sine', 600 * (1 + i * 0.25), 1800 * (1 + i * 0.25), 0.8, o), t + i * 0.09, 0.05, 0.75, 0.4);
  sEnv(sNoise(t, 1.0, 'highpass', 4000, 0.6, o), t, 0.5, 0.5, 0.4);
}
/** 落ちていく音（風を切る音が、高い所から低い所へ） */
export function sFall(): void {
  if (!sndReady()) return;
  const t = actx().currentTime;
  sEnv(sNoise(t, 1.0, 'bandpass', 1800, 1.0, sOut(undefined, undefined, 0.4), 300), t, 0.1, 0.9);
}
/** 守りの護符の光の輪が、傷を受け止めて広がる音 */
export function sWardRing(): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(undefined, undefined, 0.3);
  sEnv(sNoise(t, 0.3, 'bandpass', 700, 1.2, o, 2600), t, 0.004, 0.28);
  sEnv(sTone(t, 'triangle', 330, 660, 0.25, o), t, 0.004, 0.25, 0.7);
}
/** 通れない・まだ早い時の音（低くうなる2つの音） */
export function sDenied(): void {
  if (!sndReady()) return;
  const ctx = actx(),
    t = ctx.currentTime,
    o = sOut(undefined, undefined, 0.22),
    f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 1200;
  f.connect(o);
  sEnv(sTone(t, 'square', 165, 160, 0.12, f), t, 0.005, 0.12);
  sEnv(sTone(t + 0.15, 'square', 123, 120, 0.2, f), t + 0.15, 0.005, 0.2);
}
/** レバーを引く音（金具が外れる音と、重い手応え） */
export function sLever(x: number | undefined, z: number | undefined): void {
  if (!sndReady()) return;
  const ctx = actx(),
    t = ctx.currentTime,
    o = sOut(x, z, 0.5),
    f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 900;
  f.Q.value = 1.5;
  f.connect(o);
  sEnv(sNoise(t, 0.05, 'bandpass', 2200, 3, o), t, 0.001, 0.05);
  sEnv(sTone(t + 0.04, 'square', 190, 95, 0.16, f), t + 0.04, 0.003, 0.16);
}
/** 鉄格子が上がる音（delay 秒後から、鎖が鳴り、こすれながら上がり、上がりきって止まる）。遠くても半分より小さくしない */
export function sGate(x: number | undefined, z: number | undefined, delay: number): void {
  if (!sndReady()) return;
  const ctx = actx(),
    t = ctx.currentTime + delay,
    o = sOut(x, z, 0.4, 0.5),
    f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 900;
  f.connect(o);
  for (let i = 0; i < 18; i++) {
    const ti = t + i * 0.09 + soundRandom() * 0.03;
    sEnv(sNoise(ti, 0.04, 'bandpass', 2600 + soundRandom() * 1200, 4, o), ti, 0.001, 0.04, 0.9 - i * 0.03);
  }
  sEnv(sNoise(t, 1.8, 'bandpass', 520, 1.5, o, 380), t, 0.2, 1.6, 0.8);
  sEnv(sTone(t + 1.7, 'square', 150, 70, 0.2, f), t + 1.7, 0.004, 0.2);
}
/** ルーンや物を拾った音（短い2つの音が上がる） */
export function sPickup(x: number | undefined, z: number | undefined): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(x, z, 0.4),
    f = nth([880, 988, 1047], Math.floor(soundRandom() * 3));
  sEnv(sTone(t, 'triangle', f, f, 0.3, o), t, 0.003, 0.25);
  sEnv(sTone(t + 0.07, 'sine', f * 1.5, f * 1.5, 0.45, o), t + 0.07, 0.003, 0.4);
}
/** 傷が癒える音（ゆっくり上がる4つの音と、ふくらむ高い雑音。small なら小さく短く） */
export function sHeal(x: number | undefined, z: number | undefined, small?: boolean): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(x, z, small ? 0.12 : 0.35),
    notes = small ? [784, 1047] : [523, 659, 784, 1047];
  notes.forEach((f, i) => sEnv(sTone(t + i * 0.12, 'sine', f, f, 0.7, o), t + i * 0.12, 0.02, 0.65, 0.6));
  if (!small) sEnv(sNoise(t, 0.8, 'highpass', 5000, 0.6, o), t, 0.4, 0.4, 0.25);
}
/** レベルが上がった音（速く上がる4つの音。最後を長く） */
export function sLevelUp(): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(undefined, undefined, 0.45);
  [523, 659, 784, 1047].forEach((f, i) => {
    const d = i === 3 ? 0.9 : 0.15;
    sEnv(sTone(t + i * 0.08, 'triangle', f, f, d, o), t + i * 0.08, 0.003, d);
    sEnv(sTone(t + i * 0.08, 'sine', f * 2, f * 2, d, o), t + i * 0.08, 0.003, d, 0.3);
  });
}
/** 持ち替えが済んだ音（金具がはまる、かちっという2つの音） */
export function sSwap(): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(undefined, undefined, 0.35);
  for (const dt of [0, 0.06]) {
    sEnv(sNoise(t + dt, 0.02, 'bandpass', 3200, 2, o), t + dt, 0.001, 0.02);
    sEnv(sTone(t + dt, 'sine', 1600, 1500, 0.05, o), t + dt, 0.002, 0.05, 0.4);
  }
}
/** 選んで決めた音（2つの音が上がる） */
export function sChoose(): void {
  if (!sndReady()) return;
  const t = actx().currentTime,
    o = sOut(undefined, undefined, 0.35);
  sEnv(sTone(t, 'triangle', 660, 660, 0.15, o), t, 0.003, 0.15);
  sEnv(sTone(t + 0.07, 'triangle', 990, 990, 0.25, o), t + 0.07, 0.003, 0.25);
}
/** 画面を開く・閉じる・切り替える時の、小さな音（1つの操作で画面が続けて変わっても、同じ時刻には1回だけ鳴らす） */
export function sTick(): void {
  if (!sndReady()) return;
  const t = actx().currentTime;
  if (t === soundState.lastUiTickSeconds) return;
  soundState.lastUiTickSeconds = t;
  const o = sOut(undefined, undefined, 0.15);
  sEnv(sTone(t, 'sine', 1800, 1700, 0.03, o), t, 0.001, 0.03);
  sEnv(sNoise(t, 0.015, 'bandpass', 3000, 2, o), t, 0.001, 0.015, 0.5);
}

function cellInSight(x: number, z: number): boolean {
  return (
    !!currentLocation.fovStamp &&
    currentLocation.visibleCellStamps[Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL)] === currentLocation.fovStamp
  );
}
// すべての水音を「いちばん近いマス」に寄せると、川の中央で毎歩左右が入れ替わる。
// 見通せる面の向きを平均し、両側を囲まれるほど正面へ戻す。方向のない残響はそのまま。
function ear() {
  let x = 0,
    z = 0,
    w = 0;
  return {
    at(dx: number, dz: number, amount: number) {
      const d = Math.max(1, Math.hypot(dx, dz));
      x += (amount * dx) / d;
      z += (amount * dz) / d;
      w += amount;
    },
    total: () => w,
    bearing: () => (Math.hypot(x, z) > 0.38 * Math.max(2, w) ? Math.atan2(z, x) : undefined),
    steer(loop: SoundLoop | undefined, now: number) {
      const sideways = x * Math.cos(player.yaw) - z * Math.sin(player.yaw);
      loop?.pan?.pan.setTargetAtTime((0.62 * sideways) / Math.max(2, w), now, 0.13);
    },
  };
}

/**
 * まわりの音（毎フレーム）。0.25秒ごとに、まわり13×13マスの水・溶岩・崖・沼・水晶・燃えている所と、近くの火と滝を数え直し、
 * 鳴り続ける音の大きさを変える。しずく・はぜる音・泡・鈴・飛ぶ生き物の声を、ときどき鳴らす
 */
export function sndUpdate(dt: number): void {
  if (!soundState.ctx || !soundState.on) return;
  const E = soundState.env;
  soundState.secondsUntilAmbientUpdate -= dt;
  if (soundState.secondsUntilAmbientUpdate <= 0) {
    soundState.secondsUntilAmbientUpdate = 0.25;
    const level = currentLevel();
    const bank = ear(),
      coals = ear(),
      air = ear();
    const pcx = Math.floor(player.x / CELL),
      pcz = Math.floor(player.z / CELL);
    let water = 0,
      lava = 0,
      chasm = 0,
      bog = 0,
      xtal = 0,
      burn = 0,
      n = 0;
    for (let dz = -6; dz <= 6; dz++)
      for (let dx = -6; dx <= 6; dx++) {
        const x = pcx + dx,
          z = pcz + dz;
        if (x < 0 || z < 0 || x >= MAP_WIDTH || z >= MAP_HEIGHT) continue;
        const i = z * MAP_WIDTH + x,
          w = Math.max(0, 1 - Math.hypot(dx, dz) / 7);
        n += w;
        const lq = level.liquid[i],
          tt = level.tile[i],
          fi = blaze.fire[i] ?? 0;
        if (lq === LQ_WATER || lq === LQ_DEEP) water += w;
        else if (lq === LQ_LAVA) lava += w;
        else if (lq === LQ_BOG) bog += w;
        if (tt === TILE_CHASM) chasm += w;
        if (tt === TILE_CRYSTAL) xtal += w;
        if (fi > 0) burn += w * fi;
        if (!currentLocation.fovStamp || currentLocation.visibleCellStamps[i] !== currentLocation.fovStamp) continue;
        const sx = (x + 0.5) * CELL - player.x,
          sz = (z + 0.5) * CELL - player.z;
        if (lq === LQ_WATER || lq === LQ_DEEP) bank.at(sx, sz, w);
        if (lq === LQ_LAVA || fi > 0) coals.at(sx, sz, w * Math.max(fi, 0.5));
        if (tt === TILE_CHASM) air.at(sx, sz, w);
      }
    let fb = 0,
      fx = 0,
      fz = 0;
    for (const f of currentLocation.fixtures) {
      if (!FIRE_TYPES.has(f.type) || f.type === 'lava' || f.type === 'abyss') continue;
      const d = Math.hypot(f.x - player.x, f.z - player.z),
        v = Math.max(0, 1 - d / 7);
      if (v > 0 && cellInSight(f.x, f.z)) coals.at(f.x - player.x, f.z - player.z, v * 4);
      if (v > fb) {
        fb = v;
        fx = f.x;
        fz = f.z;
      }
    }
    const ri = level.roomOf[pcz * MAP_WIDTH + pcx] ?? NaN;
    let fallN = 0;
    for (const f of currentLocation.fixtures) {
      if (f.type !== 'fall') continue;
      const v = 1 - Math.hypot(f.x - player.x, f.z - player.z) / 16;
      fallN = Math.max(fallN, v);
      if (v > 0 && cellInSight(f.x, f.z)) bank.at(f.x - player.x, f.z - player.z, 12 * v);
    }
    Object.assign(E, {
      bank: bank.bearing(),
      fall: fallN,
      water: Math.min(1, water / 12),
      lava: Math.min(1, lava / 8),
      chasm: Math.min(1, chasm / 10),
      bog: Math.min(1, bog / 10),
      xtal: Math.min(1, xtal / 8),
      burn: Math.min(1, burn / 6),
      fire: fb,
      fx,
      fz,
      cave: ri >= 0 && nth(level.rooms, ri).cave,
    });
    const now = soundState.ctx.currentTime,
      set = (lp: SoundLoop | DroneLoop | undefined, v: number): void => {
        must(lp, '鳴り続ける音').g.gain.setTargetAtTime(v, now, 0.6);
      },
      drone = must(soundState.ambientLoops.drone, '低い音'),
      // 曲が鳴っている間は、どこでも鳴る地鳴りと風を半分にする（曲の下で雑音がずっと鳴って聞こえないように）。崖・溶岩・水・火の音はそのまま。
      // 場面に入っても、楽器を作り終えて小節を予約し始める（musicState.nextBar が決まる）までは鳴っていないので、下げない
      bed = musicState.root !== null && musicState.nextBar < Infinity ? 0.5 : 1;
    set(soundState.ambientLoops.rumble, (0.05 + (E.cave ? 0.04 : 0)) * bed + E.chasm * 0.45 + E.lava * 0.3);
    set(soundState.ambientLoops.water, E.water * 0.05 + (E.fall ?? 0) * 0.22);
    set(soundState.ambientLoops.fire, Math.min(0.3, E.burn * 0.25 + E.fire * 0.03));
    set(soundState.ambientLoops.wind, (E.cave ? 0.01 : 0.004) * bed + Math.min(1, air.total() / 8) * 0.023);
    bank.steer(soundState.ambientLoops.water, now);
    coals.steer(soundState.ambientLoops.fire, now);
    air.steer(soundState.ambientLoops.wind, now);
    set(drone, 0.03);
    const [d0, d1] = droneHz();
    must(drone.o[0], '低い音の波').frequency.setTargetAtTime(d0, now, 2);
    must(drone.o[1], '低い音の波').frequency.setTargetAtTime(d1, now, 2);
    must(soundState.wet, '響き').gain.setTargetAtTime(E.cave ? 0.6 : 0.32, now, 1);
  }
  const roll = (r: number): boolean => soundRandom() < r * dt;
  if (roll(0.25 + E.water * 2.4 + (E.cave ? 0.4 : 0))) {
    const a = E.bank === undefined ? soundRandom() * 6.28 : E.bank + (soundRandom() - 0.5) * 1.4,
      r = 2 + soundRandom() * 9;
    sDrip(player.x + Math.cos(a) * r, player.z + Math.sin(a) * r, 0.2 + soundRandom() * 0.15);
  }
  if (roll(E.fire * 14 + E.burn * 30))
    sCrackle(E.burn > E.fire ? undefined : E.fx, E.burn > E.fire ? undefined : E.fz, 0.25 + soundRandom() * 0.25);
  if (roll(E.bog * 2.5)) sBubble(undefined, undefined, 0.2, false);
  if (roll(E.lava * 2)) sBubble(undefined, undefined, 0.3, true);
  if (roll(E.xtal * 0.8)) sChime(undefined, undefined, 0.12);
  for (const m of currentLocation.monsters) {
    if (m.ty.flier && !m.sleep && canIdentify(m) && Math.hypot(m.x - player.x, m.z - player.z) < 10 && roll(0.35)) sSqueak(m.x, m.z);
  }
}
/**
 * 低い持続音の高さ。音楽を鳴らしている間は、曲の主音（40Hz から 80Hz の間のオクターブ）に合わせる（ずれると、曲とぶつかる）。
 * 鳴らしていない時は、深いほど少し下げる。返すのは、主音と5度上の2つ
 */
function droneHz(): [number, number] {
  if (musicState.root === null) return [55 * Math.pow(0.97, currentLocation.depth - 1), 82.6 * Math.pow(0.97, currentLocation.depth - 1)];
  let f = 440 * 2 ** ((musicState.root - 69) / 12);
  while (f >= 80) f /= 2;
  while (f < 40) f *= 2;
  return [f, f * 1.5];
}
/** 物 o の欄 k が数ならその値、そうでなければ null */
function numIn(o: unknown, k: string): number | null {
  if (typeof o !== 'object' || o === null) return null;
  const v: unknown = Reflect.get(o, k);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
/** 秒を ms にする（null はそのまま） */
const msOf = (s: number | null): number | null => (s === null ? null : Math.round(s * 1000));
/**
 * 音切れを測る数。診断の記録と速度の表示が読む。音の部品が無ければ null。
 * under・underMs：音の出力が途切れた回数と長さ（AudioContext.playbackStats。新しい Chrome だけで、取れなければ null。音の処理が重すぎると増える）。
 * late・lateMax：BGMの予約が遅れた回数（一歩に1回まで）と、一番の遅れ（ms。画面の処理が止まると増える）。
 * base・out：音の遅れ（ms。取れなければ null）
 */
export function soundStats(): {
  under: number | null;
  underMs: number | null;
  late: number;
  lateMax: number;
  base: number | null;
  out: number | null;
} | null {
  const ctx = soundState.ctx;
  if (!ctx) return null;
  const ps: unknown = Reflect.get(ctx, 'playbackStats');
  return {
    under: numIn(ps, 'underrunEvents'),
    underMs: msOf(numIn(ps, 'underrunDuration')),
    late: musicState.late.n,
    lateMax: musicState.late.max,
    base: msOf(numIn(ctx, 'baseLatency')),
    out: msOf(numIn(ctx, 'outputLatency')),
  };
}
/** 遠吠え（野営の群れ・猟犬が気づいた時） */
export function sHowl(x: number | undefined, z: number | undefined): void {
  if (!sndReady()) return;
  const ctx = actx(),
    t = ctx.currentTime,
    o = sOut(x, z, 0.45),
    os = ctx.createOscillator(),
    g = ctx.createGain(),
    lfo = ctx.createOscillator(),
    lg = ctx.createGain();
  os.type = 'sawtooth';
  os.frequency.setValueAtTime(320, t);
  os.frequency.linearRampToValueAtTime(720, t + 0.5);
  os.frequency.linearRampToValueAtTime(380, t + 1.6);
  lfo.frequency.value = 6;
  lg.gain.value = 18;
  lfo.connect(lg);
  lg.connect(os.frequency);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 1400;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.09, t + 0.2);
  g.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
  os.connect(f);
  f.connect(g);
  g.connect(o);
  os.start(t);
  lfo.start(t);
  os.stop(t + 1.85);
  lfo.stop(t + 1.85);
}
/** 叫び声（叫ぶ生き物が灯りに気づいた時。高い矩形波を2つ重ね、上げてから下げる） */
export function sShriek(x: number | undefined, z: number | undefined): void {
  if (!sndReady()) return;
  const ctx = actx(),
    t = ctx.currentTime,
    o = sOut(x, z, 0.5);
  for (let k = 0; k < 2; k++) {
    const os = ctx.createOscillator(),
      g = ctx.createGain();
    os.type = 'square';
    os.frequency.setValueAtTime(1300 + k * 230, t);
    os.frequency.linearRampToValueAtTime(2100 + k * 300, t + 0.25);
    os.frequency.linearRampToValueAtTime(1000, t + 0.9);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.1, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
    os.connect(g);
    g.connect(o);
    os.start(t);
    os.stop(t + 1.05);
  }
}
/** 警報（監視の機械が気づいた時。高い音と低い音を3回ずつ交互に） */
export function sAlarm(x: number | undefined, z: number | undefined): void {
  if (!sndReady()) return;
  const ctx = actx(),
    t = ctx.currentTime,
    o = sOut(x, z, 0.4);
  for (let k = 0; k < 6; k++) {
    const os = ctx.createOscillator(),
      g = ctx.createGain();
    os.type = 'square';
    os.frequency.value = k % 2 ? 660 : 880;
    g.gain.setValueAtTime(0, t + k * 0.22);
    g.gain.linearRampToValueAtTime(0.06, t + k * 0.22 + 0.02);
    g.gain.linearRampToValueAtTime(0, t + k * 0.22 + 0.2);
    os.connect(g);
    g.connect(o);
    os.start(t + k * 0.22);
    os.stop(t + k * 0.22 + 0.21);
  }
}
/** 術を放つ音（性質ごと：火はこもった音とぱちぱち、氷は高い澄んだ音、雷は鋭い音と低いうなり、毒は泡、ほかは風切り） */
export function castSound(sp: { elem: string | null }, x?: number, z?: number): void {
  if (!sndReady()) return;
  const t = must(soundState.ctx).currentTime,
    o = sOut(x, z, 0.32),
    el = sp.elem;
  if (el === 'fire') {
    sEnv(sNoise(t, 0.5, 'lowpass', 1400, 0.7, o, 300), t, 0.01, 0.45);
    sCrackleBurst(player.x, player.z);
  } else if (el === 'ice') {
    sEnv(sTone(t, 'sine', 1760, 2640, 0.35, o), t, 0.005, 0.3);
    sEnv(sTone(t, 'sine', 2349, 3520, 0.25, o), t, 0.01, 0.25, 0.5);
  } else if (el === 'thunder') {
    sEnv(sNoise(t, 0.3, 'highpass', 3000, 0.7, o), t, 0.002, 0.28);
    sEnv(sTone(t, 'square', 90, 40, 0.25, o), t, 0.003, 0.22, 0.4);
  } else if (el === 'poison') {
    for (let k = 0; k < 4; k++) setTimeout(() => sBubble(player.x, player.z, 0.4, k % 2 === 0), k * 60);
  } else sWhoosh();
}
/** 性質ごとの詠唱の声の高さ（ヘルツ。性質が無い時と表に無い性質は 165） */
const ELEM_ROOT: Partial<Record<string, number>> = { fire: 110, ice: 294, thunder: 196, poison: 98 };
/**
 * 詠唱の声を鳴らし始める（ささやく音節が、溜まるほど合唱になる。音節ごとに詠唱の円の文字が1つ光る。性質ごとの色の音を重ねる）。
 * 音を鳴らせない時は null。tick で溜まった割合を伝え、stop で止める
 */
export function chantStart(el: string | null): ChantVoice | null {
  if (!sndReady()) return null;
  const ctx = must(soundState.ctx),
    out = ctx.createGain();
  out.gain.value = 1;
  out.connect(sOut(undefined, undefined, 0.85));
  // oxlint-disable-next-line typescript/consistent-type-assertions -- 性質が無い時（null）も、表を引いて 165 にする（表を文字の鍵で引くための型だけ）
  const root = ELEM_ROOT[el as string] || 165;
  let next = ctx.currentTime + 0.03,
    syl = 0,
    k = 0,
    full = false,
    pad: { o: OscillatorNode; lfo: OscillatorNode; g: GainNode }[] = [],
    stopped = false;
  const syllable = (t: number, f: number, vow: readonly number[], dur: number) => {
    const amp = 0.035 * (0.25 + 0.75 * k),
      breath = 0.05 * (1 - k) + 0.004;
    const f1 = ctx.createBiquadFilter(),
      f2 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f2.type = 'bandpass';
    f1.frequency.value = nth(vow, 0);
    f2.frequency.value = nth(vow, 1);
    f1.Q.value = 7;
    f2.Q.value = 9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + 0.04);
    g.gain.setValueAtTime(amp, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f1.connect(g);
    f2.connect(g);
    g.connect(out);
    const n = 1 + Math.floor(k * 3);
    for (let j = 0; j < n; j++) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f * nth([1, 2, 1.5, 0.5], j) * Math.pow(2, (soundRandom() - 0.5) * 0.014);
      o.connect(f1);
      o.connect(f2);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    // the whisper: breath through a vowel-shaped band
    const s0 = ctx.createBufferSource();
    s0.buffer = soundState.noise;
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.value = nth(vow, 1);
    wf.Q.value = 2.5;
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.0001, t);
    wg.gain.exponentialRampToValueAtTime(breath, t + 0.03);
    wg.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.9);
    s0.connect(wf);
    wf.connect(wg);
    wg.connect(out);
    s0.start(t, soundRandom() * 1.5);
    s0.stop(t + dur + 0.05);
    // a consonant at the front of the syllable
    sEnv(sNoise(t, 0.04, 'highpass', 3500 + soundRandom() * 2500, 0.8, out), t, 0.003, 0.035, 0.02 * (0.5 + 0.5 * (1 - k)));
    // the element's own colour
    if (el === 'ice') sEnv(sTone(t, 'sine', f * 4, f * 4, 0.5, out), t, 0.004, 0.45, 0.012);
    else if (el === 'thunder' && soundRandom() < 0.6) {
      const tc = t + dur * (0.2 + 0.6 * soundRandom());
      sEnv(sNoise(tc, 0.04, 'highpass', 4500, 1, out), tc, 0.004, 0.03, 0.018);
    } else if (el === 'fire') sEnv(sTone(t, 'sawtooth', f * 0.5, f * 0.5, dur, out), t, 0.03, dur * 0.9, 0.01);
    else if (el === 'poison') {
      const o = sTone(t, 'sine', root * 0.5, root * 0.48, dur, out);
      sEnv(o, t, 0.05, dur * 0.9, 0.02);
    }
  };
  const startPad = () => {
    const t = ctx.currentTime;
    for (const [mul, vow] of [
      [2, nth(VOWELS, 0)],
      [3, nth(VOWELS, 1)],
      [4, nth(VOWELS, 0)],
    ] as const) {
      const o = ctx.createOscillator(),
        f1 = ctx.createBiquadFilter(),
        g = ctx.createGain(),
        lfo = ctx.createOscillator(),
        lg = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.value = root * mul;
      lfo.frequency.value = 5 + soundRandom();
      lg.gain.value = root * mul * 0.006;
      lfo.connect(lg);
      lg.connect(o.frequency);
      f1.type = 'bandpass';
      f1.frequency.value = nth(vow, 0);
      f1.Q.value = 6;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.03, t + 0.12);
      o.connect(f1);
      f1.connect(g);
      g.connect(out);
      o.start(t);
      lfo.start(t);
      pad.push({ o, lfo, g });
    }
    sEnv(sTone(t, 'sine', root * 8, root * 8, 1.4, out), t, 0.003, 1.3, 0.05);
    sEnv(sTone(t + 0.02, 'sine', root * 12, root * 12, 1.0, out), t + 0.02, 0.003, 0.9, 0.025);
  };
  return {
    tick(kk, isFull) {
      if (stopped) return;
      k = kk;
      if (isFull && !full) {
        full = true;
        startPad();
      }
      while (next < ctx.currentTime + 0.06) {
        const step = nth(CHANT_STEPS, Math.min(CHANT_STEPS.length - 1, (syl % 4) + Math.floor(k * 3) + (syl % 3 === 2 ? 1 : 0))),
          f = root * Math.pow(2, step / 12);
        const dur = full ? 0.3 : 0.2;
        syllable(next, f, nth(VOWELS, (syl * 3) % 5), dur);
        if (gear.castSt) {
          gear.castSt.syl = syl;
          gear.castSt.sylT = clock.gameTimeSeconds;
        }
        syl++;
        next += full ? 0.3 : 0.21;
      }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      try {
        out.gain.cancelScheduledValues(t);
        out.gain.setValueAtTime(out.gain.value, t);
        out.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        for (const p of pad) {
          p.o.stop(t + 0.25);
          p.lfo.stop(t + 0.25);
        }
      } catch {
        // 止め終えた部品をまた止めても、そのまま続ける
      }
    },
  };
}
