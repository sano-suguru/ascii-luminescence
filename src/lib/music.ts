import { lookup, must, nth } from './array.ts';
import { canIdentify } from './cover.ts';
import { musicRandom } from './random.ts';
import { clamp } from './rng.ts';
import { SND_LV } from './sound.ts';
import {
  currentLevel,
  musicState,
  type MusicInstrument,
  type MusicNote,
  type MusicPhrase,
  type MusicVoice,
  soundState,
  adventure,
  currentLocation,
  player,
  stealth,
  ui,
} from './state.ts';
import { took } from './took.ts';
import { type Tune, TUNES, TUNE_OF } from './tunes.ts';

/** 音楽の大きさ（音量の段 SND_LV に掛ける。曲は途切れず音が詰まっていて、同じ値でも効果音より大きく聞こえるので、低めに置く） */
const MUSIC_GAIN = 0.55;
/** 先読みする秒 */
const LOOK = 0.3;

const rnd = (a: number, b: number): number => a + musicRandom() * (b - a);
const pick = <T>(a: readonly T[]): T => nth(a, Math.floor(musicRandom() * a.length));
const mod = (a: number, n: number): number => ((a % n) + n) % n;
const mtof = (m: number): number => 440 * 2 ** ((m - 69) / 12);
const tune = (): Tune => nth(TUNES, musicState.scene);
/** 度数 d の音の高さ（MIDI の音番号） */
function deg2m(d: number, t: Tune = tune()): number {
  const n = t.scale.length;
  return t.root + 12 * Math.floor(d / n) + nth(t.scale, mod(d, n));
}
/** 和音 cd の根音から、k 度上の音までの半音 */
const iv = (cd: number, k: number): number => deg2m(cd + k) - deg2m(cd);
/** m を lo 以上 lo+12 未満へオクターブで移す */
const lowIn = (m: number, lo: number): number => {
  while (m < lo) m += 12;
  while (m >= lo + 12) m -= 12;
  return m;
};
const ctxOf = (): AudioContext => must(soundState.ctx, '音の部品');
const partsOf = () => must(musicState.parts, '音楽の部品');
/** 左右に振る部品（左右に振れない古いブラウザでは、そのまま通す） */
function panner(ctx: BaseAudioContext, v: number): AudioNode {
  if (!ctx.createStereoPanner) return ctx.createGain();
  const p = ctx.createStereoPanner();
  p.pan.value = v;
  return p;
}

// ---------------------------------------------------------------- 楽器（FM 音源風：変調の波で、もとの波の高さを揺らして倍音を作る）
/** もとの波 c を、変調の波 m（高さは f×ratio）で揺らす。揺れの深さ（指数）は idx0 から idx1 へ、時定数 idxT で移る */
function fmVoice(
  oc: OfflineAudioContext,
  out: AudioNode,
  f: number,
  ratio: number,
  idx0: number,
  idx1: number,
  idxT: number,
  amp: number,
  detune = 0,
): OscillatorNode {
  const c = oc.createOscillator(),
    m = oc.createOscillator(),
    mg = oc.createGain(),
    g = oc.createGain();
  c.frequency.value = f;
  c.detune.value = detune;
  m.frequency.value = f * ratio;
  mg.gain.setValueAtTime(idx0 * f * ratio, 0);
  mg.gain.setTargetAtTime(idx1 * f * ratio, 0.003, idxT);
  m.connect(mg);
  mg.connect(c.frequency);
  c.connect(g);
  g.gain.value = amp;
  g.connect(out);
  c.start(0);
  m.start(0);
  return c;
}
/** 立ち上がり att 秒で上げ、hold なら 0.8 に保ち、そうでなければ時定数 tau で消す出口（cut より高い音は濾す） */
function fmOut(oc: OfflineAudioContext, cut: number, att: number, tau: number, hold = false): GainNode {
  const out = oc.createGain(),
    lp = oc.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(cut, 12000);
  lp.Q.value = 0.4;
  out.gain.setValueAtTime(0, 0);
  out.gain.linearRampToValueAtTime(1, att);
  out.gain.setTargetAtTime(hold ? 0.8 : 0, att, tau);
  out.connect(lp);
  lp.connect(oc.destination);
  return out;
}
/** 遅れて深くなる揺れ（ビブラート） */
function fmVibrato(oc: OfflineAudioContext, cs: OscillatorNode[], rate: number, cents: number): void {
  const lfo = oc.createOscillator(),
    lg = oc.createGain();
  lfo.frequency.value = rate;
  lg.gain.setValueAtTime(0, 0);
  lg.gain.setValueAtTime(0, 0.4);
  lg.gain.linearRampToValueAtTime(cents, 1.3);
  lfo.connect(lg);
  for (const c of cs) lg.connect(c.detune);
  lfo.start(0);
}
/** 楽器（作る音の高さの範囲・大きさ・長く伸ばす音か・作る長さ・作り方） */
interface InstDef {
  range: [number, number];
  gain: number;
  sustain: boolean;
  len: (f: number) => number;
  render: (oc: OfflineAudioContext, f: number) => void;
}
const epT = (f: number): number => clamp(3 * (220 / f) ** 0.4, 1, 5),
  bellT = (f: number): number => clamp(3 * (440 / f) ** 0.3, 1.5, 5),
  pluckT = (f: number): number => clamp(1.8 * (220 / f) ** 0.3, 0.6, 3);
const INST: Record<string, InstDef> = {
  // エレピ（分散和音と深淵の旋律）
  fmEP: {
    range: [45, 96],
    gain: 0.65,
    sustain: false,
    len: (f) => epT(f) * 1.2 + 0.3,
    render(oc, f) {
      const out = fmOut(oc, f * 10, 0.003, epT(f) / 4);
      fmVoice(oc, out, f, 1, 1.6, 0.25, 0.6, 1);
      if (f * 14 < 18000) fmVoice(oc, out, f, 14, 1.2, 0, 0.03, 0.18);
    },
  },
  // 鐘（地下の町の旋律）
  fmBell: {
    range: [57, 96],
    gain: 0.6,
    sustain: false,
    len: (f) => bellT(f) * 1.2 + 0.3,
    render(oc, f) {
      const out = fmOut(oc, 9000, 0.002, bellT(f) / 4);
      fmVoice(oc, out, f, 3.5, 3.5, 0.4, 0.8, 1);
      fmVoice(oc, out, f, 1, 0.8, 0.2, 0.5, 0.4);
    },
  },
  // 主旋律
  fmLead: {
    range: [50, 91],
    gain: 0.5,
    sustain: true,
    len: () => 6,
    render(oc, f) {
      const out = fmOut(oc, f * 8, 0.03, 0.4, true);
      fmVibrato(oc, [fmVoice(oc, out, f, 1, 2.4, 1.3, 0.25, 0.7), fmVoice(oc, out, f, 1, 2.4, 1.3, 0.25, 0.5, 6)], 5.5, 8);
    },
  },
  // 柔らかい主旋律（大洞窟・神託所）
  fmSoft: {
    range: [50, 91],
    gain: 0.39,
    sustain: true,
    len: () => 6,
    render(oc, f) {
      const out = fmOut(oc, f * 5, 0.15, 0.4, true);
      fmVibrato(oc, [fmVoice(oc, out, f, 1, 1.1, 0.6, 0.4, 0.7), fmVoice(oc, out, f, 2, 0.3, 0.15, 0.5, 0.3, -5)], 4.8, 7);
    },
  },
  // 金管風（溶岩の海）
  fmBrass: {
    range: [45, 86],
    gain: 0.45,
    sustain: true,
    len: () => 6,
    render(oc, f) {
      const out = fmOut(oc, f * 9, 0.05, 0.4, true);
      fmVibrato(oc, [fmVoice(oc, out, f, 1, 1.2, 3.4, 0.06, 0.7), fmVoice(oc, out, f, 1, 1.2, 3, 0.08, 0.5, 7)], 5.2, 6);
    },
  },
  // はじく音（古代の廃墟の旋律、伴奏）
  fmPluck: {
    range: [33, 88],
    gain: 0.9,
    sustain: false,
    len: (f) => pluckT(f) * 1.2 + 0.2,
    render(oc, f) {
      const out = fmOut(oc, f * 12, 0.002, pluckT(f) / 4);
      fmVoice(oc, out, f, 2, 3.2, 0.15, 0.12, 1);
      fmVoice(oc, out, f, 1, 1, 0, 0.2, 0.5);
    },
  },
  // 低音
  fmBass: {
    range: [24, 60],
    gain: 0.5,
    sustain: false,
    len: () => 1.6,
    render(oc, f) {
      const out = fmOut(oc, 1800, 0.004, 0.35);
      fmVoice(oc, out, f, 1, 3.5, 0.6, 0.08, 1);
      fmVoice(oc, out, f, 0.5, 0, 0, 1, 0.5);
    },
  },
};
async function makeInst(ctx: AudioContext, name: string): Promise<MusicInstrument> {
  const I = lookup(INST, name),
    sr = ctx.sampleRate,
    keys: number[] = [];
  for (let m = I.range[0]; m <= I.range[1]; m += 3) keys.push(m);
  const bufs = await Promise.all(
    keys.map((m) => {
      const f = mtof(m),
        oc = new OfflineAudioContext(1, Math.ceil(sr * I.len(f)), sr);
      I.render(oc, f);
      return oc.startRendering();
    }),
  );
  const buf: Record<number, AudioBuffer> = {};
  bufs.forEach((b, i) => {
    const d = b.getChannelData(0),
      key = nth(keys, i);
    let pk = 0;
    for (const v of d) pk = Math.max(pk, Math.abs(v));
    // どの高さも同じ大きさにそろえ、高い音ほど少し小さくする
    const k = pk > 0 ? (0.8 / pk) * (mtof(key) / 440) ** -0.18 : 1;
    d.set(d.map((v) => v * k));
    buf[key] = b;
  });
  return { buf, keys, sustain: I.sustain, gain: I.gain };
}
/** 楽器を作り始める（作り始めた物は、また作らない） */
function need(name: string): Promise<MusicInstrument> {
  const has = musicState.pendingInstruments[name];
  if (has) return has;
  const p = makeInst(ctxOf(), name).then((v) => (musicState.ready[name] = v));
  musicState.pendingInstruments[name] = p;
  return p;
}
/** 予約した音 src（大きさは g）を覚えておく。鳴り終われば忘れて、done を呼ぶ */
function track(src: AudioScheduledSourceNode, g: GainNode, done: () => void): void {
  const e = { src, g };
  musicState.live.add(e);
  src.onended = () => {
    musicState.live.delete(e);
    done();
  };
}
/** 予約した音を、だんだん小さくして止める（場面が変わった時・やめる時。前の場面の音が、新しい場面の中で鳴らないように） */
function hushLive(t: number): void {
  for (const { src, g } of musicState.live) {
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t, 0.08);
    try {
      src.stop(t + 0.6);
    } catch {
      // stop を2度呼べない古いブラウザでは、予約どおりに鳴り終わるのを待つ（大きさはもう下げてある）
    }
  }
}
const nearKey = (I: MusicInstrument, m: number): number => I.keys.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));

/** 楽器 name の高さ m の音を、時刻 t に鳴らす（長く伸ばす楽器は dur 秒で放す） */
function playNote(name: string, bus: AudioNode, m: number, t: number, dur: number, vel: number, pan: number): void {
  const I = musicState.ready[name];
  if (!I) return;
  const ctx = ctxOf(),
    k = nearKey(I, m),
    src = ctx.createBufferSource(),
    g = ctx.createGain(),
    p = panner(ctx, pan);
  src.buffer = lookup(I.buf, k);
  src.playbackRate.value = 2 ** ((m - k) / 12);
  g.gain.value = 0;
  g.gain.setValueAtTime(vel * I.gain, t);
  src.connect(g);
  g.connect(p);
  p.connect(bus);
  src.start(t);
  if (I.sustain) {
    const e = t + Math.min(dur, 5.5);
    g.gain.setTargetAtTime(0, e, 0.16);
    src.stop(e + 1);
  }
  track(src, g, () => {
    g.disconnect();
    p.disconnect();
  });
}
/** 逆回しの音（終わりが時刻 t に来るように、音が吸い込まれていく。深淵） */
function playReverse(m: number, t: number, len: number, vel: number): void {
  const I = musicState.ready['fmEP'];
  if (!I) return;
  const ctx = ctxOf();
  if (!I.rev) {
    const rev: Record<number, AudioBuffer> = {};
    for (const k of I.keys) {
      const b = lookup(I.buf, k),
        r = ctx.createBuffer(1, b.length, b.sampleRate);
      r.getChannelData(0).set(b.getChannelData(0).slice().reverse());
      rev[k] = r;
    }
    I.rev = rev;
  }
  const k = nearKey(I, m),
    rate = 2 ** ((m - k) / 12),
    b = lookup(I.rev, k),
    take = Math.min(b.duration - 0.01, len * rate),
    start = t - take / rate;
  if (start < ctx.currentTime) return;
  const src = ctx.createBufferSource(),
    g = ctx.createGain(),
    p = panner(ctx, rnd(-0.6, 0.6));
  src.buffer = b;
  src.playbackRate.value = rate;
  g.gain.value = vel * I.gain;
  src.connect(g);
  g.connect(p);
  p.connect(partsOf().bus.sig);
  src.start(start, b.duration - take);
  src.onended = () => {
    g.disconnect();
    p.disconnect();
  };
}

// ---------------------------------------------------------------- 響きと和音の波
/** 場面の響き（低い音ほど長く残る雑音を、帯ごとに作る） */
async function makeIR(ctx: AudioContext, t: Tune): Promise<AudioBuffer> {
  const sr = ctx.sampleRate,
    [lo, hi] = t.ir,
    L = Math.ceil(sr * (lo * 1.05 + 0.1)),
    oc = new OfflineAudioContext(2, L, sr),
    mg = oc.createChannelMerger(2),
    pre = 0.025,
    bands = [125, 250, 500, 1000, 2000, 4000, 8000];
  mg.connect(oc.destination);
  for (let c = 0; c < 2; c++) {
    const nb = oc.createBuffer(1, L, sr),
      d = nb.getChannelData(0);
    for (let i = 0; i < L; i++) d[i] = musicRandom() * 2 - 1;
    bands.forEach((f, i) => {
      const T = lo * (hi / lo) ** (i / (bands.length - 1)),
        src = oc.createBufferSource(),
        bp = oc.createBiquadFilter(),
        g = oc.createGain(),
        edge = i === 0 || i === bands.length - 1;
      src.buffer = nb;
      bp.type = i === 0 ? 'lowpass' : i === bands.length - 1 ? 'highpass' : 'bandpass';
      bp.frequency.value = i === 0 ? 177 : i === bands.length - 1 ? 5600 : f;
      bp.Q.value = edge ? 0.7 : 1.2;
      g.gain.setValueAtTime(0, 0);
      g.gain.setValueAtTime(0, pre);
      g.gain.linearRampToValueAtTime(i > 4 ? 0.55 : 1, pre + 0.012);
      g.gain.setTargetAtTime(0, pre + 0.012, T / 6.9);
      src.connect(bp);
      bp.connect(g);
      g.connect(mg, 0, c);
      src.start(0);
    });
  }
  return oc.startRendering();
}
/** 和音の持続音の波（もとの波を、同じ高さと2倍の高さの波で浅く揺らした形を1周期計算し、倍音の強さに分ける） */
function makeFMWave(ctx: AudioContext, hollow: number): PeriodicWave {
  const N = 512,
    n = 24,
    x = new Float32Array(N),
    re = new Float32Array(n + 1),
    im = new Float32Array(n + 1),
    i2 = 0.35 * (1 - hollow * 0.5);
  for (let k = 0; k < N; k++) {
    const ph = (2 * Math.PI * k) / N;
    x[k] = Math.sin(ph + 1.1 * Math.sin(ph) + i2 * Math.sin(2 * ph));
  }
  for (let h = 1; h <= n; h++) {
    let a = 0,
      b = 0;
    for (let k = 0; k < N; k++) {
      const ph = (2 * Math.PI * h * k) / N;
      a += nth(x, k) * Math.cos(ph);
      b += nth(x, k) * Math.sin(ph);
    }
    re[h] = a / N;
    im[h] = b / N;
  }
  return ctx.createPeriodicWave(re, im);
}

// ---------------------------------------------------------------- 部品と場面
/** 音楽の部品を作る（音の部品 soundState.ctx ができてから1回）。旋律・伴奏・和音・目印の音・戦いの5つの通り道を、響きとこだまへ送る */
function musicInit(): void {
  const ctx = ctxOf(),
    out = ctx.createGain(),
    lim = ctx.createDynamicsCompressor(),
    mix = ctx.createGain(),
    send = ctx.createGain();
  out.gain.value = 0;
  lim.threshold.value = -6;
  lim.knee.value = 4;
  lim.ratio.value = 12;
  lim.attack.value = 0.003;
  lim.release.value = 0.25;
  mix.connect(lim);
  lim.connect(out);
  out.connect(ctx.destination);
  const road = (base: number, dry: number, wet: number): GainNode => {
    const g = ctx.createGain(),
      d = ctx.createGain(),
      s = ctx.createGain();
    g.gain.value = base;
    d.gain.value = dry;
    s.gain.value = wet;
    g.connect(d);
    d.connect(mix);
    g.connect(s);
    s.connect(send);
    return g;
  };
  const bus = {
    mel: road(0.8, 0.6, 0.9),
    acc: road(0.4, 0.7, 0.7),
    pad: road(0.24, 0.65, 0.7),
    sig: road(0.3, 0.45, 1.1),
    cmb: road(0.14, 1, 0.3),
  };
  // 旋律のこだま（場面ごとに送る量を変える）
  const echoIn = ctx.createGain(),
    delay = ctx.createDelay(2),
    fb = ctx.createGain(),
    ef = ctx.createBiquadFilter(),
    echoOut = ctx.createGain();
  echoIn.gain.value = 0;
  delay.delayTime.value = 0.8;
  fb.gain.value = 0.45;
  ef.type = 'lowpass';
  ef.frequency.value = 2200;
  echoOut.gain.value = 0.8;
  bus.mel.connect(echoIn);
  echoIn.connect(delay);
  delay.connect(ef);
  ef.connect(fb);
  fb.connect(delay);
  ef.connect(echoOut);
  echoOut.connect(mix);
  echoOut.connect(send);
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate),
    nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = musicRandom() * 2 - 1;
  musicState.combatInput = ctx.createGain();
  musicState.combatInput.gain.value = 0;
  musicState.combatInput.connect(bus.cmb);
  musicState.parts = { out, mix, send, bus, echoIn, delay, noise };
}
/** 鳴らしている声を放し、句を初めからにする */
function resetPlay(t: number, rel: number): void {
  hushLive(t);
  for (const v of musicState.voices) v.release(t, rel);
  musicState.voices = [];
  musicState.chordDegree = null;
  musicState.prev = [];
  musicState.cycle = 0;
  musicState.bar = 0;
  musicState.phrase = null;
  musicState.nextBar = Infinity;
}
/** 場面 i に入る：響きと楽器を作り、作り終わったら、伴奏だけの2小節から始める */
function enterScene(i: number): void {
  const t0 = performance.now(),
    ctx = ctxOf(),
    P = partsOf(),
    t = ctx.currentTime,
    first = musicState.scene < 0;
  musicState.scene = i;
  const s = tune();
  musicState.root = s.root;
  musicState.wave = makeFMWave(ctx, s.hollow);
  P.echoIn.gain.setTargetAtTime(s.echo, t, 0.5);
  P.delay.delayTime.setTargetAtTime(Math.min(1.2, (60 / s.bpm) * 0.75), t, 0.3);
  resetPlay(t, 3);
  if (first) P.out.gain.setTargetAtTime(nth(SND_LV, musicState.volumeLevel) * MUSIC_GAIN, t, 1.5);
  const names = [
    s.lead,
    'fmBass',
    ...(s.acc === 'flow' || s.acc === 'ripple' || s.sig === 'reverse' ? ['fmEP'] : []),
    ...(s.acc === 'pedal' || s.acc === 'waltz' || s.acc === 'creep' ? ['fmPluck'] : []),
  ];
  void Promise.all([makeIR(ctx, s), ...names.map(need)])
    .then(([ir]) => {
      if (musicState.scene !== i || !musicState.parts) return;
      const conv = ctx.createConvolver(),
        wet = ctx.createGain(),
        now = ctx.currentTime;
      conv.buffer = ir;
      wet.gain.value = 0;
      P.send.connect(conv);
      conv.connect(wet);
      wet.connect(P.mix);
      wet.gain.setTargetAtTime(s.wet, now, 1.2);
      const ow = musicState.wet,
        oconv = musicState.convolver;
      if (ow && oconv) {
        ow.gain.setTargetAtTime(0, now, 1.2);
        setTimeout(() => {
          P.send.disconnect(oconv);
          oconv.disconnect();
          ow.disconnect();
        }, 8000);
      }
      musicState.wet = wet;
      musicState.convolver = conv;
      musicState.nextBar = now + 0.4;
      musicState.nextSignalSeconds = now + rnd(3, 6);
      // 場面に入ってから鳴り出すまで（その間は曲が鳴らない。診断の記録 に残す）
      took('music', t0, { scene: s.name });
    })
    .catch(() => {
      // 楽器か響きを作れなかった時（OfflineAudioContext が描き出せない端末など）は、この場面を鳴らさない
    });
}
/** 音楽をやめる（だんだん小さくして、声を放す） */
function stopMusic(fade: number): void {
  const t = ctxOf().currentTime;
  partsOf().out.gain.setTargetAtTime(0, t, fade);
  resetPlay(t, fade * 2);
  musicState.scene = -1;
  musicState.root = null;
}

// ---------------------------------------------------------------- 和音の持続音
function voice(m: number, t: number, att: number, lvl: number, pan: number): MusicVoice {
  const ctx = ctxOf(),
    g = ctx.createGain(),
    f = ctx.createBiquadFilter(),
    p = panner(ctx, pan),
    b = tune().bright,
    wave = must(musicState.wave, '和音の波');
  // 既定の大きさ 1 のままだと、始まる前に放した時（cancelAndHoldAtTime が t の予約を消す）に、1 から下げていく大きな音になる
  g.gain.value = 0;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(lvl, t + att);
  f.type = 'lowpass';
  f.Q.value = 0.6;
  f.frequency.setValueAtTime(b * rnd(0.5, 0.8), t);
  f.frequency.linearRampToValueAtTime(b * rnd(0.9, 1.2), t + att * 2);
  const os = [-1, 0, 1].map((k) => {
    const o = ctx.createOscillator();
    o.setPeriodicWave(wave);
    o.frequency.value = mtof(m);
    o.detune.setValueAtTime(k * rnd(4, 7), t);
    o.connect(g);
    o.start(t);
    return o;
  });
  g.connect(f);
  f.connect(p);
  p.connect(partsOf().bus.pad);
  return {
    release(t2, rel) {
      // cancelAndHoldAtTime が無いブラウザ（Firefox）では、今の大きさから下げる
      const hold: { cancelAndHoldAtTime?: unknown } = g.gain;
      if (hold.cancelAndHoldAtTime) g.gain.cancelAndHoldAtTime(t2);
      else {
        g.gain.cancelScheduledValues(t2);
        g.gain.setValueAtTime(g.gain.value, t2);
      }
      g.gain.setTargetAtTime(0, t2, rel / 4);
      for (const o of os) o.stop(t2 + rel * 1.6);
      nth(os, 0).onended = () => {
        g.disconnect();
        f.disconnect();
        p.disconnect();
      };
    },
  };
}
/** 和音を cd に変える（声ごとに、前の高さに近い音へ移る） */
function padChange(cd: number, t: number): void {
  const s = tune(),
    P = s.pad;
  if (P.type === 'fifth' && musicState.voices.length) return;
  for (const v of musicState.voices) v.release(t, P.att + 1);
  musicState.voices = [];
  const L = 0.075 * P.lvl * 0.65;
  if (P.type === 'fifth') {
    [s.root + 12, s.root + 19, s.root + 24].forEach((m, i) =>
      musicState.voices.push(voice(m, t, P.att, L * nth([1, 0.8, 0.5], i), nth([-0.3, 0.3, 0], i))),
    );
    return;
  }
  if (P.type === 'thin') {
    const r = lowIn(deg2m(cd), s.root + 12);
    musicState.voices.push(voice(r, t, P.att, L, -0.4), voice(r + 7, t, P.att, L * 0.7, 0.4));
    return;
  }
  const offs = P.add9 ? [0, 2, 4, 8] : [0, 2, 4],
    lo = s.root + 10,
    hi = s.root + 31,
    ladder = [s.root + 14, s.root + 19, s.root + 24, s.root + 28];
  const notes = offs
    .map((o, i) => {
      const tgt = musicState.prev[i] ?? nth(ladder, i);
      let m = deg2m(cd + o);
      while (m < tgt - 6) m += 12;
      while (m > tgt + 6) m -= 12;
      while (m < lo) m += 12;
      while (m > hi) m -= 12;
      return m;
    })
    .filter((m, i, a) => a.indexOf(m) === i)
    .sort((a, b) => a - b);
  musicState.prev = notes;
  const lvl = L / Math.sqrt(notes.length / 3);
  notes.forEach((m, i) => musicState.voices.push(voice(m, t + i * 0.12, P.att, lvl * rnd(0.8, 1), rnd(-0.5, 0.5))));
  const bm = lowIn(deg2m(cd), s.root);
  musicState.voices.push(voice(bm, t, P.att, lvl * 1.1, 0));
  if (P.deep) musicState.voices.push(voice(bm - 12, t, P.att * 1.5, lvl * 0.9, 0));
}

// ---------------------------------------------------------------- 打つ音
/** 低く打つ音（高さ f0 から f1 へ下がる） */
function thump(t: number, f0: number, f1: number, dec: number, lvl: number, out: AudioNode): void {
  const ctx = ctxOf(),
    o = ctx.createOscillator(),
    g = ctx.createGain();
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dec * 0.4);
  g.gain.value = 0;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(lvl, t + 0.008);
  g.gain.setTargetAtTime(0, t + 0.01, dec / 4);
  o.connect(g);
  g.connect(out);
  o.start(t);
  o.stop(t + dec * 1.5);
  track(o, g, () => g.disconnect());
}
/** 皮を打つ手触り（濾した雑音） */
function skin(t: number, cut: number, dec: number, lvl: number, out: AudioNode): void {
  const ctx = ctxOf(),
    s = ctx.createBufferSource(),
    f = ctx.createBiquadFilter(),
    g = ctx.createGain();
  s.buffer = partsOf().noise;
  f.type = 'lowpass';
  f.frequency.value = cut;
  g.gain.value = 0;
  g.gain.setValueAtTime(lvl, t);
  g.gain.setTargetAtTime(0, t + 0.005, dec / 4);
  s.connect(f);
  f.connect(g);
  g.connect(out);
  s.start(t, rnd(0, 0.5), dec * 1.5);
  track(s, g, () => {
    f.disconnect();
    g.disconnect();
  });
}
/** 細かい刻み（FM の金属的な音） */
function hat(t: number, vel: number): void {
  const ctx = ctxOf(),
    c = ctx.createOscillator(),
    m = ctx.createOscillator(),
    mg = ctx.createGain(),
    f = ctx.createBiquadFilter(),
    g = ctx.createGain();
  c.type = 'square';
  c.frequency.value = 5200;
  m.frequency.value = 5200 * 1.4142;
  mg.gain.value = 5200 * 2.6;
  f.type = 'highpass';
  f.frequency.value = 6500;
  g.gain.value = 0;
  g.gain.setValueAtTime(vel * 0.7, t);
  g.gain.setTargetAtTime(0, t + 0.002, 0.014);
  m.connect(mg);
  mg.connect(c.frequency);
  c.connect(f);
  f.connect(g);
  g.connect(partsOf().bus.acc);
  c.start(t);
  m.start(t);
  c.stop(t + 0.12);
  m.stop(t + 0.12);
  track(c, g, () => {
    mg.disconnect();
    f.disconnect();
    g.disconnect();
  });
}
/** 縁を打つ音 */
function rim(t: number, vel: number): void {
  const ctx = ctxOf(),
    o = ctx.createOscillator(),
    g = ctx.createGain(),
    acc = partsOf().bus.acc;
  o.frequency.value = 1750;
  g.gain.value = 0;
  g.gain.setValueAtTime(vel, t);
  g.gain.setTargetAtTime(0, t + 0.001, 0.012);
  o.connect(g);
  g.connect(acc);
  o.start(t);
  o.stop(t + 0.1);
  track(o, g, () => g.disconnect());
  skin(t, 3000, 0.03, vel * 0.5, acc);
}
/** 金属を打つ音（倍音の比 ratios・強さ amps・残る長さ decay・立ち上がり strike） */
function bell(
  t: number,
  m: number,
  lvl: number,
  pan: number,
  out: AudioNode,
  ratios: number[],
  amps: number[],
  decay: number,
  strike: number,
): void {
  const ctx = ctxOf(),
    f0 = mtof(m),
    p = panner(ctx, pan);
  p.connect(out);
  let left = 0;
  ratios.forEach((r, i) => {
    const f = f0 * r * (1 + rnd(-0.003, 0.003));
    if (f > 15000) return;
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      dec = (decay / (1 + i * 0.9)) * rnd(0.85, 1.15);
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(nth(amps, i) * lvl, t + strike);
    g.gain.setTargetAtTime(0, t + strike, dec / 5);
    o.connect(g);
    g.connect(p);
    o.start(t);
    o.stop(t + strike + dec * 1.1);
    left++;
    o.onended = () => {
      g.disconnect();
      if (--left === 0) p.disconnect();
    };
  });
}

// ---------------------------------------------------------------- 伴奏の型・低音と刻みの型・目印の音（場面ごと。名前は acc・groove・sig）
type BarFn = (t: number, cd: number, bar: number, beat: number) => void;
const ACC: Record<string, BarFn> = {
  // 8分の分散和音（石の迷宮）
  flow(t, cd, _bar, beat) {
    const r = lowIn(deg2m(cd), tune().root + 12),
      th = iv(cd, 2),
      fi = iv(cd, 4),
      acc = partsOf().bus.acc,
      vel = [0.55, 0.3, 0.36, 0.34, 0.42, 0.3, 0.34, 0.28];
    [0, fi, 12, 12 + th, 12 + fi, 12 + th, 12, fi].forEach((x, i) => {
      if (i && musicRandom() < 0.08) return;
      playNote('fmEP', acc, r + x, t + (i * beat) / 2 + rnd(-0.008, 0.008), beat, nth(vel, i) * rnd(0.85, 1.05), i % 2 ? 0.3 : -0.3);
    });
  },
  // 低い主音と5度を、1拍目と3拍目に打つ（古代の廃墟）
  pedal(t, _cd, bar, beat) {
    const r = tune().root,
      acc = partsOf().bus.acc;
    playNote('fmPluck', acc, r, t, 3 * beat, 0.6, -0.2);
    playNote('fmPluck', acc, r + 7, t + 2 * beat, beat, 0.32, 0.25);
    if (bar % 2) playNote('fmPluck', acc, r + 12, t + beat, beat, 0.26, 0.4);
  },
  // 低音の8分の刻みと太鼓（溶岩の海）
  riff(t, cd, _bar, beat) {
    const r = lowIn(deg2m(cd), tune().root),
      e = beat / 2,
      acc = partsOf().bus.acc,
      accent = [1, 0.55, 0.75, 0.5, 0.9, 0.55, 0.7, 0.6];
    for (let i = 0; i < 8; i++) playNote('fmBass', acc, r, t + i * e, e, 0.55 * nth(accent, i), 0);
    for (const i of [0, 3, 4]) {
      thump(t + i * e, 105, 40, 0.55, 0.32, acc);
      skin(t + i * e, 380, 0.08, 0.085, acc);
    }
    for (const i of [2, 6]) {
      thump(t + i * e, 180, 100, 0.25, 0.14, acc);
      skin(t + i * e, 1400, 0.07, 0.08, acc);
    }
  },
  // ウン・チャッ・チャッ（地下の町）
  waltz(t, cd, _bar, beat) {
    const r = lowIn(deg2m(cd), tune().root),
      th = iv(cd, 2),
      fi = iv(cd, 4),
      acc = partsOf().bus.acc;
    playNote('fmBass', acc, r, t, beat, 0.6, -0.15);
    for (const b of [1, 2]) {
      playNote('fmPluck', acc, r + 12 + th, t + b * beat, beat, 0.26, 0.25);
      playNote('fmPluck', acc, r + 12 + fi, t + b * beat + 0.006, beat, 0.24, 0.3);
    }
  },
  // 3・3・2 に区切った、低い8分の忍び足（巣）
  creep(t, cd, bar, beat) {
    const r = lowIn(deg2m(cd), tune().root),
      acc = partsOf().bus.acc;
    for (const [i, v] of [
      [0, 0.55],
      [3, 0.42],
      [6, 0.36],
    ] as const)
      playNote('fmPluck', acc, r, t + (i * beat) / 2, beat, v, i === 3 ? 0.3 : -0.2);
    if (bar % 2) playNote('fmPluck', acc, r + 13, t + 3.5 * beat, beat / 2, 0.22, 0.45);
  },
  // 水面のように揺らぐ高い分散和音（神託所・墓所）
  ripple(t, cd, _bar, beat) {
    if (musicRandom() < 0.3) return;
    const base = tune().root + 36,
      tones = [0, 2, 4, 8].map((k) => lowIn(deg2m(cd + k), base)).sort((a, b) => a - b),
      seq = tones.concat(tones.map((m) => m + 12)).slice(0, 6),
      acc = partsOf().bus.acc;
    if (musicRandom() < 0.4) seq.reverse();
    let tt = t + rnd(0, 2 * beat);
    seq.forEach((m, i) => {
      playNote('fmEP', acc, m, tt, beat, (0.3 - i * 0.025) * rnd(0.85, 1.1), rnd(-0.5, 0.5));
      tt += (beat / 4) * rnd(0.85, 1.3);
    });
  },
};
const GROOVE: Record<string, BarFn> = {
  maze(t, cd, bar, beat) {
    const r = lowIn(deg2m(cd), tune().root - 4),
      fi = iv(cd, 4),
      acc = partsOf().bus.acc;
    playNote('fmBass', acc, r, t, 2 * beat, 0.7, 0);
    playNote('fmBass', acc, r + fi - (fi > 5 ? 12 : 0) + 12, t + 2 * beat, 1.5 * beat, 0.5, 0);
    if (bar % 2) playNote('fmBass', acc, r + 12, t + 3.5 * beat, 0.5 * beat, 0.4, 0);
    thump(t, 90, 45, 0.4, 0.35, acc);
    for (let i = 0; i < 8; i++) hat(t + (i * beat) / 2 + rnd(-0.004, 0.004), (i % 2 ? 0.05 : 0.09) * rnd(0.8, 1.1));
    rim(t + 2 * beat, 0.06);
  },
  ruins(t, _cd, bar, beat) {
    const acc = partsOf().bus.acc;
    thump(t, 150, 85, 0.35, 0.35, acc);
    skin(t, 700, 0.08, 0.12, acc);
    rim(t + 2 * beat, 0.07);
    if (bar % 4 === 3) {
      thump(t + 1.5 * beat, 150, 85, 0.3, 0.22, acc);
      thump(t + 2.5 * beat, 120, 70, 0.3, 0.2, acc);
    }
  },
  magma(t, _cd, _bar, beat) {
    for (let i = 0; i < 8; i++) hat(t + (i * beat) / 2, i % 2 ? 0.05 : 0.08);
  },
  // 節の多い足音：かすかな刻みと、遠い鼓動（巣）
  nest(t, _cd, bar, beat) {
    const acc = partsOf().bus.acc;
    thump(t, 70, 38, 0.5, 0.4, acc);
    thump(t + 0.75 * beat, 62, 36, 0.4, 0.22, acc);
    for (const i of bar % 2 ? [3, 4, 5, 11, 12] : [6, 7, 8]) hat(t + (i * beat) / 4 + rnd(-0.006, 0.006), 0.045 * rnd(0.6, 1.2));
    if (bar % 4 === 2) rim(t + 2.5 * beat, 0.05);
  },
  // 遠い行進の太鼓（大広間・砦）
  march(t, _cd, bar, beat) {
    const acc = partsOf().bus.acc;
    thump(t, 82, 42, 0.6, 0.5, acc);
    thump(t + 2 * beat, 82, 42, 0.5, 0.32, acc);
    skin(t + 2 * beat, 520, 0.1, 0.07, acc);
    for (const i of bar % 4 === 3 ? [6, 6.5, 7, 7.5] : [3, 7]) skin(t + (i * beat) / 2, 900, 0.06, 0.05, acc);
  },
  town(t, _cd, _bar, beat) {
    hat(t + beat, 0.05);
    hat(t + 2 * beat, 0.04);
  },
};
const SIG: Record<string, (t: number) => void> = {
  // 遠い滴り
  drip(t) {
    const ctx = ctxOf(),
      o = ctx.createOscillator(),
      g = ctx.createGain(),
      p = panner(ctx, rnd(-0.8, 0.8)),
      f = rnd(900, 2200) * (musicState.scene === 1 ? 0.6 : 1);
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 1.7, t + 0.06);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.35, t + 0.003);
    g.gain.setTargetAtTime(0, t + 0.005, 0.03);
    o.connect(g);
    g.connect(p);
    p.connect(partsOf().bus.sig);
    o.start(t);
    o.stop(t + 0.3);
    o.onended = () => {
      g.disconnect();
      p.disconnect();
    };
  },
  // 小さな鈴（1回から3回）
  chime(t) {
    const m = lowIn(deg2m(pick([0, 2, 4, 7])), tune().root + 48),
      k = 1 + Math.floor(rnd(0, 3)),
      pan = rnd(-0.7, 0.7);
    for (let i = 0; i < k; i++)
      bell(t + i * 0.17, m + (i % 2 ? 12 : 0), 0.7 - i * 0.15, pan, partsOf().bus.sig, [1, 2.76, 5.4], [1, 0.35, 0.15], 1.6, 0.002);
  },
  // 地鳴り
  rumble(t) {
    const sig = partsOf().bus.sig;
    thump(t, 62, 30, 1.8, 0.9, sig);
    skin(t, 160, 1.4, 0.6, sig);
  },
  // 吸い込まれる音
  reverse(t) {
    playReverse(deg2m(pick([0, 2, 4])) + 24 + (musicRandom() < 0.5 ? 12 : 0), t + 2.6, 2.6, 0.5);
  },
  // 水の輪（わずかに高さの違う2つの音のうなり）
  ring(t) {
    const ctx = ctxOf(),
      f = mtof(lowIn(deg2m(pick([0, 2, 4, 6])), tune().root + 36)),
      p = panner(ctx, rnd(-0.7, 0.7));
    p.connect(partsOf().bus.sig);
    let left = 3;
    for (const [fr, a] of [
      [f, 0.5],
      [f + rnd(0.8, 1.6), 0.5],
      [f * 2.001, 0.12],
    ] as const) {
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.frequency.value = fr;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(a * 0.5, t + 0.25);
      g.gain.setTargetAtTime(0, t + 0.25, 1.6);
      o.connect(g);
      g.connect(p);
      o.start(t);
      o.stop(t + 9);
      o.onended = () => {
        g.disconnect();
        if (--left === 0) p.disconnect();
      };
    }
  },
};

// ---------------------------------------------------------------- 旋律の句
/** 変奏（長い音を2つに割って隣の音を挟む、1拍の音を2つの8分にする） */
function vary(notes: [number | null, number][]): [number | null, number][] {
  const out: [number | null, number][] = [];
  notes.forEach(([d, b], i) => {
    const next = notes[i + 1];
    if (d !== null && next && next[0] !== null && b >= 2 && musicRandom() < 0.4) {
      out.push([d, b / 2], [d + (next[0] < d ? -1 : 1), b / 2]);
    } else if (d !== null && b === 1 && next && musicRandom() < 0.15) {
      out.push([d, 0.5], [d + (musicRandom() < 0.5 ? 1 : -1), 0.5]);
    } else out.push([d, b]);
  });
  return out;
}
/** 句をつくる（kind は plan の記号と、初めの2小節の I） */
function buildPhrase(kind: string): MusicPhrase {
  const s = tune();
  if (kind === 'I') return { kind, chords: [nth(s.a.chords, 0), nth(s.a.chords, 0)], notes: [], bars: 2 };
  if (kind === 'r') return { kind, chords: s.a.chords.slice(0, 4), notes: [], bars: 4 };
  let src: [number | null, number][];
  const useB = kind.startsWith('b') && s.b,
    chords = useB && s.b ? s.b.chords : s.a.chords;
  if (kind === 'q') {
    // ほかの場面の主題の頭の4小節
    const o = pick(TUNES.filter((x) => x !== s && x.b)),
      ph = musicRandom() < 0.5 || !o.b ? o.a : o.b,
      lim = o.meter * 4;
    src = [];
    let b = 0;
    for (const n of ph.notes) {
      if (b >= lim) break;
      src.push(n);
      b += n[1];
    }
  } else {
    src = useB && s.b ? s.b.notes : s.a.notes;
    if (kind.endsWith('~')) src = vary(src);
  }
  const ms = src.flatMap(([d]) => (d === null ? [] : [deg2m(d) + s.melBase])),
    top = Math.max(...ms),
    notes: MusicNote[] = [];
  let b = 0;
  src.forEach(([d, len], i) => {
    if (d !== null) {
      const m = deg2m(d) + s.melBase,
        last = src.slice(i + 1).every((x) => x[0] === null);
      notes.push({ m, d, b, len, vel: (m === top ? 0.95 : 0.8) * (last ? 0.85 : 1) * rnd(0.9, 1.05) });
    }
    b += len;
  });
  const first = notes[0];
  if (kind === 'q' && first) first.rev = true;
  return { kind, chords, notes, bars: Math.max(chords.length, Math.ceil(b / s.meter)) };
}
/** 1小節ぶんを時刻 t から予約する（和音・伴奏・刻み・旋律） */
function barStep(t: number): void {
  const s = tune(),
    beat = 60 / s.bpm,
    P = partsOf();
  if (musicState.bar === 0)
    musicState.phrase = buildPhrase(musicState.cycle === 0 ? 'I' : nth(s.plan, (musicState.cycle - 1) % s.plan.length));
  const ph = must(musicState.phrase, '句'),
    cd = nth(ph.chords, musicState.bar % ph.chords.length);
  if (cd !== musicState.chordDegree) {
    padChange(cd, t);
    musicState.chordDegree = cd;
  }
  if (s.acc) lookup(ACC, s.acc)(t, cd, musicState.bar, beat);
  if (s.groove) lookup(GROOVE, s.groove)(t, cd, musicState.bar, beat);
  const b0 = musicState.bar * s.meter,
    harmony = ph.kind.endsWith('~');
  for (const n of ph.notes) {
    if (n.b < b0 || n.b >= b0 + s.meter) continue;
    const tt = t + (n.b - b0) * beat + rnd(-s.rub, s.rub);
    if (n.rev) playReverse(n.m, tt, 2.4, 0.45);
    playNote(s.lead, P.bus.mel, n.m, tt, n.len * beat, n.vel, rnd(-0.12, 0.12));
    // 変奏の時は、3度下の和声を薄く重ねる
    if (harmony && n.len >= 1) playNote(s.lead, P.bus.mel, deg2m(n.d - 2) + s.melBase, tt + 0.008, n.len * beat, n.vel * 0.32, 0.35);
  }
  musicState.bar++;
  if (musicState.bar >= ph.bars) {
    musicState.bar = 0;
    musicState.cycle++;
  }
  musicState.nextBar = t + s.meter * beat;
}

// ---------------------------------------------------------------- 戦い
const KICK = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
  BASSQ = [0, null, 0, 1, 0, null, 0, -1, 0, null, 0, 1, 0, null, 2, 1];
/** 戦いの刻みを1つ予約する（気づかれた：鼓動、主との戦い：太鼓と低音の繰り返し） */
function combatStep(t: number): void {
  const out = must(musicState.combatInput, '戦いの音の入口');
  if (musicState.activeCombatLevel === 1) {
    thump(t, 95, 48, 0.35, 0.9, out);
    skin(t, 260, 0.08, 0.22, out);
    thump(t + 0.27, 85, 45, 0.3, 0.6, out);
    musicState.nextCombatStepSeconds = t + 60 / 56;
    return;
  }
  const e = 60 / 82 / 2,
    i = musicState.step % 32,
    j = i % 16;
  if (nth(KICK, j)) {
    thump(t, 110, 38, 0.7, 1, out);
    skin(t, 400, 0.1, 0.3, out);
  }
  if (j === 4 || j === 12) {
    thump(t, 170, 95, 0.3, 0.45, out);
    skin(t, 900, 0.06, 0.25, out);
  }
  if (i % 2 === 0) {
    const d = nth(BASSQ, i / 2);
    if (d !== null) playNote('fmBass', out, deg2m(d) + 12, t, e * 1.6, 1, 0);
  }
  if (i === 0) bell(t, tune().root + 24, 0.7, 0, out, [1, 2.76, 5.4], [1, 0.4, 0.2], 5, 0.012);
  musicState.step++;
  musicState.nextCombatStepSeconds = t + e;
}
/** 今の戦いの段（見分けた主か王の影が気づいて近い時は2、見つかっている時は1）。 */
export function combatLevel(t: number): number {
  // 王の影を倒したら、戦いの曲をすぐに止める（光が戻る場面の静けさと鐘の音を聞かせる）
  if (adventure.won) return 0;
  const boss = currentLocation.monsters.some(
      (m) =>
        m.noticed &&
        (m.ty.boss || m.key === 'lord' || m.key === 'final') &&
        canIdentify(m) &&
        Math.hypot(m.x - player.x, m.z - player.z) < 26,
    ),
    want = boss ? 2 : stealth.seen ? 1 : 0;
  // 柱を横切るたびに刻みが切り替わらないよう、最後に見た段を5秒保つ。
  if (want < musicState.combat && t < musicState.combatUntilSeconds) return musicState.combat;
  if (want) musicState.combatUntilSeconds = t + 5;
  return want;
}

// ---------------------------------------------------------------- 予約の遅れ（音切れを測る）
/**
 * 一歩ごとに、予約する前に呼ぶ（t は音の時計）。前の一歩から音の時計が1秒より進んでいたら、この一歩の遅れは数えない
 * （タブを隠していた間は、ゲームも曲も止まっているため。画面の処理が1秒より止まった時も数えないが、それは診断の記録の遅いフレームに残る）
 */
export function lateStart(t: number): void {
  musicState.late.from = musicState.late.seen;
  musicState.late.ok = t - musicState.late.seen <= 1;
  musicState.late.seen = t;
}
/**
 * 予定の時刻 at の予約を、今 t にする時に呼び、鳴らす時刻を返す。at が前の一歩より後で、今は過ぎていたら、遅れとして数える
 * （先読み LOOK より長く画面の処理が止まると起きる。遅れた小節は、頭が欠けるか後ろへずれる）。
 * 前の一歩でもう過ぎていた予定は、止まったせいではない（戦いの刻みの時刻が、曲を止めていた間や楽器を作っていた間に古くなった、など）ので数えない。
 * 1つの止まりで、小節・目印の音・戦いの刻みが一緒に遅れるので、数えるのは一歩に1回まで（一番の遅れは、初めに数えた物）
 */
export function onTime(at: number, t: number): number {
  if (musicState.late.ok && at < t && at >= musicState.late.from) {
    musicState.late.n++;
    musicState.late.max = Math.max(musicState.late.max, Math.round((t - at) * 1000));
    musicState.late.ok = false;
  }
  return Math.max(t, at);
}

// ---------------------------------------------------------------- 外から呼ぶ物
/** ゲームの一歩ごとに呼ぶ：場面を選び、次の小節・目印の音・戦いの刻みを先読みして予約する。迷宮の外・倒れた後・音楽がオフの時は、だんだん止める */
export function musicUpdate(): void {
  const ctx = soundState.ctx;
  if (!ctx || ctx.state !== 'running') return;
  if (!musicState.parts) {
    if (typeof OfflineAudioContext === 'undefined') return;
    musicInit();
  }
  const playing = ui.started && !ui.gallery && !adventure.dead && !!currentLocation.level && nth(SND_LV, musicState.volumeLevel) > 0;
  if (!playing) {
    if (musicState.scene >= 0) stopMusic(adventure.dead ? 2 : 0.6);
    return;
  }
  const want = TUNE_OF[currentLevel().stratum.name] ?? 0,
    t = ctx.currentTime;
  if (want !== musicState.scene) enterScene(want);
  lateStart(t);
  if (musicState.nextBar < t + LOOK) barStep(onTime(musicState.nextBar, t));
  const s = tune();
  if (s.sig && musicState.nextSignalSeconds < t + LOOK && musicState.nextBar < Infinity) {
    const at = onTime(musicState.nextSignalSeconds, t);
    lookup(SIG, s.sig)(at);
    musicState.nextSignalSeconds = at + rnd(s.sigEvery[0], s.sigEvery[1]);
  }
  musicState.combat = combatLevel(t);
  const cin = must(musicState.combatInput, '戦いの音の入口');
  if (musicState.combat && musicState.nextBar < Infinity) {
    if (musicState.activeCombatLevel !== musicState.combat) {
      if (!musicState.activeCombatLevel) cin.gain.setTargetAtTime(1, t, 0.5);
      musicState.activeCombatLevel = musicState.combat;
      musicState.nextCombatStepSeconds = t + 0.1;
      musicState.step = 0;
    }
    while (musicState.nextCombatStepSeconds < t + LOOK) combatStep(onTime(musicState.nextCombatStepSeconds, t));
  } else if (musicState.activeCombatLevel) {
    musicState.activeCombatLevel = 0;
    cin.gain.setTargetAtTime(0, t, 1.3);
  }
}
/** 音楽の音量の段が変わった時に呼ぶ（鳴らしている間だけ、0.25秒かけて変える） */
export function musicLevel(): void {
  const P = musicState.parts,
    ctx = soundState.ctx;
  if (P && ctx && musicState.scene >= 0)
    P.out.gain.setTargetAtTime(nth(SND_LV, musicState.volumeLevel) * MUSIC_GAIN, ctx.currentTime, 0.25);
}
