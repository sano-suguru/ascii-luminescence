import { expect, it } from 'vitest';
import { installSoundExpiry } from '../../tools/play/sound-expiry.mjs';

function clock() {
  class AudioContext {
    currentTime = 0;
  }
  class AudioScheduledSourceNode {
    stops = [];
    constructor(context) {
      this.context = context;
    }
    stop(t) {
      if (t < 0) throw new RangeError('negative');
      this.stops.push(t);
    }
  }
  class AudioBufferSourceNode extends AudioScheduledSourceNode {
    buffer = { duration: 6 };
    playbackRate = { value: 2 };
    start(...args) {
      this.args = args;
    }
  }
  const c = new AudioContext();
  let fn;
  installSoundExpiry({ AudioContext, AudioScheduledSourceNode, AudioBufferSourceNode, setInterval: (k) => (fn = k) });
  return {
    step: (t) => {
      c.currentTime = t;
      fn();
    },
    oscillator: (ctx = c) => new AudioScheduledSourceNode(ctx),
    buffer: (ctx = c) => new AudioBufferSourceNode(ctx),
  };
}

it('未来にある音はそのまま。最後に決めた時刻に達したら一度だけ止め直す', () => {
  const { step, oscillator } = clock(),
    a = oscillator(),
    b = oscillator(),
    done = oscillator();
  a.stop(10);
  a.stop(14);
  b.stop(11);
  expect(() => b.stop(-1)).toThrow(RangeError);
  done.stop(3);
  done.stop(0);
  step(11);
  expect(a.stops).toEqual([10, 14]);
  expect(b.stops).toEqual([11, 0]);
  step(20);
  step(21);
  expect(a.stops).toEqual([10, 14, 0]);
  expect(b.stops).toEqual([11, 0]);
  expect(done.stops).toEqual([3, 0]);
});

it('音を切り出す位置と速度、自然な終わりと予約の早い方を使う。繰り返す音や楽器の下ごしらえは残す', () => {
  const { step, buffer } = clock(),
    loop = buffer(),
    offline = buffer({ currentTime: 999 }),
    a = buffer(),
    b = buffer(),
    c = buffer(),
    d = buffer();
  loop.loop = true;
  loop.start(0);
  offline.start(0);
  offline.stop(2);
  step(10);
  a.start(12, 2);
  a.stop(15);
  b.start(0, 0, 3);
  c.start();
  d.start(12);
  d.stop(13);
  expect(a.args).toEqual([12, 2]);
  step(11);
  expect(b.stops).toEqual([]);
  step(11.5);
  expect(b.stops).toEqual([0]);
  step(13);
  expect(c.stops).toEqual([0]);
  expect(d.stops).toEqual([13, 0]);
  expect(a.stops).toEqual([15]);
  step(14);
  expect(a.stops).toEqual([15, 0]);
  step(90);
  expect(loop.stops).toEqual([]);
  expect(offline.stops).toEqual([2]);
  loop.stop(110);
  step(111);
  expect(loop.stops).toEqual([110, 0]);
});
