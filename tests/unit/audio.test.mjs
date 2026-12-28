import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as A from '../../src/lib/audio.ts';
import { setSoundRand } from '../../src/lib/random.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { soundState, clock, gear, player } from '../../src/lib/state.ts';
import { audioCases } from './audio-cases.mjs';
import { fakeAudio, fakeAudioClass } from './fake-audio.mjs';
import { soundRandomCheck } from './sound-random-check.mjs';
import { caseOut } from './case-out.mjs';

const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
};
const fresh = () => {
  soundState.ctx = soundState.master = soundState.input = soundState.wet = soundState.noise = null;
  soundState.ambientLoops = {};
  soundState.volumeLevel = 1;
  soundState.on = true;
};

describe('音の土台', () => {
  it('鳴らせるのは、音の部品が動いていて、音量がオフでない時だけ', () => {
    fresh();
    expect(A.sndReady()).toBe(null);
    soundState.ctx = fakeAudio([], 'suspended');
    expect(A.sndReady()).toBe(false);
    soundState.ctx = fakeAudio([], 'running');
    soundState.on = false;
    expect(A.sndReady()).toBe(false);
    soundState.on = true;
    expect(A.sndReady()).toBe(true);
  });
  it('はじめて呼ぶと音の部品と鳴り続ける音を作り、2回目は動かすだけ。AudioContext が無ければ作らない', () => {
    const saved = globalThis.window;
    try {
      fresh();
      const log = [];
      globalThis.window = { AudioContext: fakeAudioClass(log) };
      A.sndInit();
      expect(Object.keys(soundState.ambientLoops)).toEqual(['rumble', 'water', 'fire', 'wind', 'drone']);
      expect(log).toContainEqual(['gain0', 'gain', 'setTargetAtTime', 0.5, 12.5, 1.5]); // 音量の段 1 は 0.5
      log.length = 0;
      A.sndInit();
      expect(log).toEqual([['resume']]);
      fresh();
      globalThis.window = {};
      A.sndInit();
      expect(soundState.ctx).toBe(null);
    } finally {
      globalThis.window = saved;
    }
  });
  it('先に作った部品（sndPrep）は、sndInit までは soundState に入れず音量も上げない。sndInit で入れ、音量を上げ始め、止まっていた部品を動かす', () => {
    const saved = globalThis.window;
    try {
      fresh();
      const log = [];
      // 止める関数を持つ部品（偽の Web Audio には無いので足す）。先に作った部品は、押すまで止めておく
      globalThis.window = {
        AudioContext: function SuspendableAudioContext() {
          const c = fakeAudio(log);
          c.suspend = () => {
            log.push(['suspend']);
            c.state = 'suspended';
            return Promise.resolve();
          };
          return c;
        },
      };
      expect(A.sndState()).toBe('');
      A.sndPrep();
      expect(log).toContainEqual(['suspend']);
      expect(A.sndState()).toBe('suspended');
      expect([soundState.ctx, soundState.master, Object.keys(soundState.ambientLoops)]).toEqual([null, null, []]);
      expect(log.filter((l) => l[2] === 'setTargetAtTime' || l[0] === 'resume')).toEqual([]);
      expect(A.sndReady()).toBe(null);
      A.sndPrep(); // 2回目は作らない
      const made = log.length;
      log.length = 0;
      A.sndInit();
      expect(Object.keys(soundState.ambientLoops)).toEqual(['rumble', 'water', 'fire', 'wind', 'drone']);
      expect(log).toEqual([['gain0', 'gain', 'setTargetAtTime', 0.5, 12.5, 1.5], ['resume']]);
      expect(made).toBeGreaterThan(20);
      // 音が鳴り始めた後は、先に作らない
      log.length = 0;
      A.sndPrep();
      expect(log).toEqual([]);
      // 先に作れなかった時は、押した時（sndInit）に作り直す
      fresh();
      globalThis.window = {
        AudioContext: function BrokenAudioContext() {
          throw new Error('作れない');
        },
      };
      A.sndPrep();
      globalThis.window = { AudioContext: fakeAudioClass([]) };
      A.sndInit();
      expect(Object.keys(soundState.ambientLoops)).toEqual(['rumble', 'water', 'fire', 'wind', 'drone']);
    } finally {
      globalThis.window = saved;
    }
  });
  it('作る途中で止まったら、作りかけの音の部品を閉じ、部品を全部空に戻す。次は、はじめから作り直せる', async () => {
    const saved = globalThis.window;
    try {
      // 鳴り続ける音を作った後、低い音の2つ目の波で止まる。閉じるのも失敗する
      fresh();
      const log = [];
      globalThis.window = {
        AudioContext: function LateBrokenAudioContext() {
          const c = fakeAudio(log),
            osc = c.createOscillator;
          let n = 0;
          c.createOscillator = () => {
            if (++n === 2) throw new Error('低い音の波が作れない');
            return osc();
          };
          c.close = () => {
            log.push(['close']);
            return Promise.reject(new Error('閉じられない'));
          };
          return c;
        },
      };
      A.sndInit();
      expect(log.filter((l) => l[1] === 'start').length).toBe(5); // 鳴り続ける雑音4つと、低い音の1つ目の波は鳴り始めていた
      expect([
        soundState.ctx,
        soundState.master,
        soundState.input,
        soundState.wet,
        soundState.noise,
        Object.keys(soundState.ambientLoops),
      ]).toEqual([null, null, null, null, null, []]);
      expect(log).toContainEqual(['close']);
      await Promise.resolve(); // 閉じる失敗の知らせを受けていなければ、ここで、処理されない Promise の失敗（unhandled rejection）になる
      // 閉じる関数が無い古いブラウザでも、止まらずに空に戻す
      globalThis.window = {
        AudioContext: function NoCloseAudioContext() {
          const c = fakeAudio([]);
          c.createConvolver = () => {
            throw new Error('響きの部品が作れない');
          };
          return c;
        },
      };
      expect(() => A.sndInit()).not.toThrow();
      expect([soundState.ctx, soundState.master]).toEqual([null, null]);
      // 次のクリックでは、はじめから作り直せる
      globalThis.window = { AudioContext: fakeAudioClass([]) };
      A.sndInit();
      expect(Object.keys(soundState.ambientLoops)).toEqual(['rumble', 'water', 'fire', 'wind', 'drone']);
    } finally {
      globalThis.window = saved;
    }
  });
  it('2回目に動かせなくても（動かす関数が無い・失敗する）、動いている部品はそのまま使う', async () => {
    fresh();
    const c = fakeAudio([]);
    soundState.ctx = c;
    const master = (soundState.master = c.createGain());
    c.resume = () => {
      throw new TypeError('resume が無い');
    };
    expect(() => A.sndInit()).not.toThrow();
    expect([soundState.ctx, soundState.master]).toEqual([c, master]);
    c.resume = () => Promise.reject(new Error('動かせない'));
    A.sndInit();
    await Promise.resolve();
    expect([soundState.ctx, soundState.master]).toEqual([c, master]);
  });
  it('大きさは 24 離れると 0、左右は向きから見た左右（右が正）', () => {
    Object.assign(player, { x: 10, z: 10, yaw: 0 });
    expect([A.sDist(), A.sDist(10, 10), A.sDist(34, 10), A.sDist(22, 10)]).toEqual([1, 1, 0, Math.pow(0.5, 1.4)]);
    expect([A.sPan(20, 10), A.sPan(0, 10), A.sPan(10, 20)]).toEqual([0.85, -0.85, 0]);
  });
});

describe('指紋', () => {
  it('音の部品・効果音・まわりの音の記録と状態の変わり方（60シード、2640の場合）の指紋', () => {
    const before = JSON.stringify([player, soundState.volumeLevel, soundState.on, soundState.ctx]);
    const all = audioCases(A, 60),
      lines = all.split('\n');
    // 偽の Web Audio が作れずに、どの音も鳴らないまま比べていないか（2640 の場合のうち 2621 で音が鳴る）
    expect([lines.length, lines.filter((l) => l.includes('"start"')).length]).toEqual([2640, 2621]);
    caseOut('audio-1', all);
    expect([fnv(all), all.length]).toEqual(['438985ff', 9227147]);
    expect(all.includes('"Math.random"')).toBe(false); // 音は見た目の乱数を引かない（引くと、音を変えただけで粒子などの並びがずれる）
    expect(JSON.stringify([player, soundState.volumeLevel, soundState.on, soundState.ctx])).toBe(before); // 書き換えた状態は元に戻る
  }, 30000);
});

describe('詠唱の声（chantStart）', () => {
  it('音節ごとの記録と、円の文字を光らせる音節の番号の指紋。見た目の乱数（Math.random）は引かない', async () => {
    const { chantStart } = A;
    const random = Math.random,
      oldSound = setSoundRand(Math.random),
      savedCast = gear.castSt,
      savedTime = clock.gameTimeSeconds;
    let calls = 0;
    const out = [];
    try {
      Math.random = () => {
        calls++;
        return 0.5;
      };
      for (const [n, el] of [null, 'fire', 'ice', 'thunder', 'poison', 'other'].entries()) {
        fresh();
        const log = [];
        soundState.ctx = fakeAudio(log);
        soundState.master = soundState.input = soundState.ctx.createGain();
        soundState.noise = { id: 'noise' };
        setSoundRand(mulberry32(n * 13 + 5));
        gear.castSt = { syl: -1, sylT: -1 };
        const h = chantStart(el);
        // 1.6秒、0.05秒ごとに溜めを進める（途中で溜めきる）。その後、止める（2回止めても1回だけ）
        for (let k = 0; k < 32; k++) {
          soundState.ctx.currentTime = 12.5 + k * 0.05;
          clock.gameTimeSeconds = k * 0.05;
          h.tick(Math.min(1, k / 20), k >= 20);
        }
        h.stop();
        h.stop();
        h.tick(1, true); // 止めた後は鳴らない
        out.push(JSON.stringify([el, gear.castSt, log]));
      }
      fresh();
      expect(chantStart('fire')).toBe(null); // 音が鳴らせない時は作らない
    } finally {
      Math.random = random;
      setSoundRand(oldSound);
      gear.castSt = savedCast;
      clock.gameTimeSeconds = savedTime;
      fresh();
    }
    const all = out.join('\n');
    expect(calls).toBe(0);
    caseOut('audio-2', all);
    expect([fnv(all), all.length]).toEqual(['ba541717', 115649]);
  });
});

describe('音を鳴らす所が、見た目の乱数を引かない（src/ を調べる）', () => {
  const SRC = join(import.meta.dirname, '../../src');
  const audioText = readFileSync(join(SRC, 'lib/audio.ts'), 'utf8');
  const audioNames = [...audioText.matchAll(/^export (?:function|const) (s[A-Z]\w*)/gm)].map((m) => m[1]);
  it('見本：4つの形を見つけ、音のほかのこともする判定は見逃す', () => {
    const files = [
      {
        name: 'lib/a.js',
        text: [
          'function sPing(x){ if(!sndReady())return; sTone(0,"sine",440+visualRandom()*9,0,1,null); }', // 3：音を鳴らす関数の中
          'function f(dt,i){ sDrip(1,2,0.2+visualRandom()*0.1);', // 1：引数
          '  if(visualRandom()<0.3)sBubble(1,2,0.3,true);', // 2：if の条件で、中身は音だけ
          '  if(visualRandom()<dt){ found=true; sChime(1,2,0.2); msg("罠を見つけた"); }', // 音のほかのこともするので、見逃す
          '  if(clock.gameTimeSeconds>t0){ t0=clock.gameTimeSeconds+6+visualRandom()*5; sPing(1); } }', // 4：次に鳴らす時刻
          'const sPop=(x,z)=>{ if(!sndReady())return; sTone(0,"sine",shuffle([1,2],visualRandom)[0],0,1,null); };', // 矢印関数の音の関数。3：visualRandom を値として渡す
          'function g(){ if(roll(1,3)>2)sPop(1,2); sChime(1,2,roll(1,2)*0.1);', // 2：矢印関数の音の関数を呼ぶ。1：roll
          '  if(performance.now()>nextT){ nextT=performance.now()+Math.random()*9; sPop(1,2); } }', // 4：performance.now の時刻
          'function k(){ if(clock.gameTimeSeconds>o.next.t){ o.next={t:clock.gameTimeSeconds+4+visualRandom()*6}; sChime(1,2,0.1); } }', // 4：オブジェクトの欄の中の時刻
          'function n(m){ if(go){ m.nextMove=clock.gameTimeSeconds+2+visualRandom(); sChime(1,2,0.1); } }', // 見逃す：音を鳴らすかを決めない時刻（ゲームの時刻）
          'function u(){ if(visualRandom()<0.3)sBubble(1,2,0.3,true); else spawnBat();', // 見逃す：else でゲームのことをする
          '  if(visualRandom()<0.3)sBubble(1,2,0.3,true); else if(on)sDrip(1,2,0.1);', // 2：else も音だけ
          '  if(visualRandom()<0.3){ if(trySpawn())sDrip(1,2,0.1); } }', // 見逃す：中の if の条件でゲームの処理を呼ぶ
          'function w(o){ if(clock.gameTimeSeconds<o.t)return; o.t=clock.gameTimeSeconds+visualRandom()*3; sDrip(1,2,0.1); }', // 4：if(…)return の後ろ
          'function y(m){ const due=clock.gameTimeSeconds>m.dripT; if(due){ m.dripT=clock.gameTimeSeconds+visualRandom()*3; sDrip(1,2,0.1); } }', // 4：比べた結果を変数に入れてから
          'function z(m){ if(clock.gameTimeSeconds>m.atkT){ m.atkT=clock.gameTimeSeconds+1+visualRandom(); hurtPlayer(3); sDrip(1,2,0.1); } }', // 見逃す：攻撃の待ち時間（ゲームのことも決める）
          'function a1(){ let t=0; if(clock.gameTimeSeconds>t)sDrip(1,2,0.1); }', // 名前 t の比べる所は、この関数の t だけ
          'function b1(){ let t; if(go){ t=clock.gameTimeSeconds+visualRandom()*3; sDrip(1,2,0.1); } use(t); }', // 見逃す：別の関数の、同じ名前の変数
          'function c1(m){ if(clock.gameTimeSeconds>m.hissT&&sndReady()){ m.hissT=clock.gameTimeSeconds+visualRandom(); const t0=now(); sDrip(1,2,t0); } }', // 4：sndReady の条件の中（3 でも出る）
          'function d1(m){ if(clock.gameTimeSeconds<m.t){ } else { m.t=clock.gameTimeSeconds+visualRandom()*3; sDrip(1,2,0.1); } }', // 4：else の中
          'function e1(m){ const due=m.dT; if(clock.gameTimeSeconds>due){ m.dT=clock.gameTimeSeconds+visualRandom()*3; sDrip(1,2,0.1); } }', // 4：入れる先を変数に入れてから比べる
          'function f1(m){ if(clock.gameTimeSeconds>m.dripT)dripNow(m); }', // 4：呼ぶ所で比べる（次の行）
          'function dripNow(m){ m.dripT=clock.gameTimeSeconds+visualRandom()*3; sDrip(1,2,0.1); }',
          'function g1(m){ if(clock.gameTimeSeconds>m.nextMove)moveNow(m); }', // 見逃す：呼ぶ関数がゲームのこともする（次の行）
          'function moveNow(m){ m.nextMove=clock.gameTimeSeconds+visualRandom(); step(m); sDrip(1,2,0.1); }',
          'function h1(m){ if(clock.gameTimeSeconds>m.t){ const d=visualRandom()*3; m.t=clock.gameTimeSeconds+d; sDrip(1,2,0.1); } }', // 4：入れる先への代入にだけ使う変数の宣言
          'function f2(m){ if(clock.gameTimeSeconds>m.hT)hissNow(m); }', // 呼ぶ所（hissNow は lib/c.js）
          'function i1(m){ if(clock.gameTimeSeconds>m.t){ const q=visualRandom(); spawn(q,0,0); m.t=clock.gameTimeSeconds+visualRandom(); sDrip(1,2,0.1); } }', // 見逃す：ゲームに使う変数の宣言がある
          'function j1(m){ if(clock.gameTimeSeconds>m.t){ m.t=clock.gameTimeSeconds+visualRandom()*3; sDrip(1,2,0.1); } else { hide(m); } }', // 見逃す：もう片方でゲームのことをする
          'function k1(o){ if(clock.gameTimeSeconds<o.t){ wander(o); return; } o.t=clock.gameTimeSeconds+visualRandom()*3; sDrip(1,2,0.1); }', // 見逃す：return の前でゲームのことをする
          'function l1(mon){ if(clock.gameTimeSeconds>mon.wT)wailNow(mon); }', // 4：呼ぶ所で、引数の名前が違う（次の行）
          'function wailNow(m){ m.wT=clock.gameTimeSeconds+visualRandom()*3; sDrip(1,2,0.1); }',
        ].join('\n'),
      },
      // 4：呼ぶ所が、ほかのファイルにある（lib/a.js の f2 が、ここの hissNow を比べてから呼ぶ）
      { name: 'lib/c.js', text: 'function hissNow(m){ m.hT=clock.gameTimeSeconds+visualRandom()*2; sDrip(1,2,0.1); }' },
      { name: 'lib/b.ts', text: 'export function g(): void { if (on && sndReady()) { const v = visualRandom(); sDrip(0, 0, v); } }' }, // 3：sndReady の中
      {
        // 自分で roll を宣言しているファイルでは、roll は見た目の乱数として数えない
        name: 'lib/c.ts',
        text: 'export function h(dt: number): void { const roll = (r: number): boolean => soundRandom() < r * dt; if (roll(1)) sDrip(0, 0, 1); }',
      },
    ];
    const r = soundRandomCheck(files, ['sTone', 'sDrip', 'sBubble', 'sChime']);
    expect(r.sound).toEqual(['sBubble', 'sChime', 'sDrip', 'sPing', 'sPop', 'sTone']);
    expect(r.bad).toEqual([
      'lib/a.js:1 音を鳴らす関数の中',
      'lib/a.js:1 sTone の引数',
      'lib/a.js:2 sDrip の引数',
      'lib/a.js:3 if の条件で、音を鳴らすか',
      'lib/a.js:5 次に鳴らす時刻',
      'lib/a.js:6 音を鳴らす関数の中',
      'lib/a.js:6 sTone の引数',
      'lib/a.js:7 if の条件で、音を鳴らすか',
      'lib/a.js:7 sChime の引数',
      'lib/a.js:8 次に鳴らす時刻',
      'lib/a.js:9 次に鳴らす時刻',
      'lib/a.js:12 if の条件で、音を鳴らすか',
      'lib/a.js:14 次に鳴らす時刻',
      'lib/a.js:15 次に鳴らす時刻',
      'lib/a.js:19 sndReady の中',
      'lib/a.js:19 次に鳴らす時刻',
      'lib/a.js:20 次に鳴らす時刻',
      'lib/a.js:21 次に鳴らす時刻',
      'lib/a.js:23 次に鳴らす時刻',
      'lib/a.js:32 次に鳴らす時刻',
      'lib/a.js:26 変数 d を経て 次に鳴らす時刻',
      'lib/c.js:1 次に鳴らす時刻',
      'lib/b.ts:1 sndReady の中',
    ]);
  });
  it('見本：引いた値を変数に入れてから音に使う形を見つけ、音のほかのことにも使う変数は見逃す', () => {
    const files = [
      {
        name: 'lib/a.js',
        text: [
          'function f(dt,i){ const v=visualRandom(); sDrip(1,2,v);', // 捕まえる：変数に入れてから引数に
          '  const a=visualRandom()*0.1; const vol=0.2+a; sChime(1,2,vol);', // 捕まえる：変数から変数へ
          '  const r=visualRandom(); if(r<0.3)sBubble(1,2,0.3,true);', // 捕まえる：if の条件で、中身は音だけ
          '  let w; w=pickVisual([1,2]); setTimeout(()=>sDrip(0,0,w),9);', // 捕まえる：後から入れる・中の関数で使う
          '  const d=Math.random()*5; if(clock.gameTimeSeconds>t1){ t1=clock.gameTimeSeconds+d; sChime(1,2,0.1); }', // 捕まえる：次に鳴らす時刻
          '  const q=visualRandom(); if(q<dt){ found=true; sChime(1,2,q); msg("罠を見つけた"); }', // 見逃す：罠を見つけたかの判定にも使う
          '  const x=visualRandom()*9; spawn(x,0,0); sDrip(x,0,1);', // 見逃す：粒子の位置にも使う
          '  const k=visualRandom(); const y=k*2; spawn(y,0,0); sDrip(0,0,k); }', // 見逃す：移した先の変数を、粒子の位置に使う
          'function g(){ const v=visualRandom(); spawn(v,0,0); { const v=0.5; sDrip(0,0,v); } }', // 見逃す：同じ名前の別の変数
          'function h(){ const from=visualRandom(); if(go){ b.morph={from,t0:clock.gameTimeSeconds}; sChime(1,2,0.1); } }', // 見逃す：オブジェクトの中の値は時刻ではない
          'let lv=visualRandom(); function c(){ sDrip(0,0,lv); }', // 追わない：一番外の変数
          'function play(v){ sDrip(0,0,v); } function e(){ play(visualRandom()); m.t=visualRandom(); sDrip(0,0,m.t); }', // 追わない：引数とオブジェクトの欄
          'function j(big){ const [px,vol]=[visualRandom()*9,0.3]; spawn(px,0,0); sDrip(0,0,vol);', // 見逃す：分割代入で、vol に入るのは 0.3
          '  const {a2,b2}={a2:0.3,b2:visualRandom()}; spawn(a2,0,0); sDrip(0,0,b2);', // 捕まえる：分割代入で、b2 に入るのは引いた値
          '  let pp=400+visualRandom()*50; if(big)pp*=0.5; sDrip(0,0,pp);', // 捕まえる：その場で変えてから使う
          '  const c2=visualRandom(); const gg=()=>{ spawn(c2,0,0); return 1; }; sDrip(0,0,gg());', // 見逃す：中の関数で粒子の位置に使う
          '  const sp=2+visualRandom(); if(go){ m.nextMove=clock.gameTimeSeconds+sp; sChime(1,2,0.1); }', // 見逃す：ゲームの時刻
          '  const r2=visualRandom(); if(r2<0.3)sBubble(1,2,0.3,true); else spawnBat(); }', // 見逃す：else でゲームのことをする
        ].join('\n'),
      },
      {
        // TypeScript の型が付いていても追う
        name: 'lib/b.ts',
        text: 'export function g(n: number): void { const v: number = (visualRandom() as number) * n; const s = v!; sDrip(0, 0, s); }',
      },
    ];
    const r = soundRandomCheck(files, ['sTone', 'sDrip', 'sBubble', 'sChime']);
    expect(r.bad).toEqual([
      'lib/a.js:1 変数 v を経て sDrip の引数',
      'lib/a.js:2 変数 a・vol を経て sChime の引数',
      'lib/a.js:3 変数 r を経て if の条件で、音を鳴らすか',
      'lib/a.js:4 変数 w を経て sDrip の引数',
      'lib/a.js:5 変数 d を経て 次に鳴らす時刻',
      'lib/a.js:14 変数 b2 を経て sDrip の引数',
      'lib/a.js:15 変数 pp を経て sDrip の引数',
      'lib/b.ts:1 変数 v・s を経て sDrip の引数',
    ]);
  });
  it('src/ のどこにも無い（音を鳴らす所は、音の乱数 soundRandom を使う）', () => {
    const files = readdirSync(SRC, { recursive: true })
      .map(String)
      .filter((f) => f.startsWith('lib/') && f.endsWith('.ts'))
      .map((name) => ({ name, text: readFileSync(join(SRC, name), 'utf8') }));
    const r = soundRandomCheck(files, audioNames);
    // 音を鳴らす関数を見つけている（本体が if(!sndReady())return で始まる関数）
    expect(r.sound).toEqual(expect.arrayContaining(['castSound', 'chantStart', 'omenSound', 'sShriek', 'sDrip', 'sChime']));
    expect(r.bad).toEqual([]);
    // 間接呼び出しや詠唱の声も含め、音の処理は見た目の乱数を消費しない。
    expect(/\b(visualRandom|pickVisual)\b|Math\.random/.test(audioText.replace(/^\s*(\/\/|\*).*$/gm, ''))).toBe(false);
    expect([...audioText.matchAll(/^import .* from '\.\/random\.ts';$/gm)].map((m) => m[0])).toEqual([
      "import { soundRandom } from './random.ts';",
    ]);
  }, 30000);
});
