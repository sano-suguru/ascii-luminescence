// 描画速度に左右されず同じ場面を比較するため、ゲームの時計と音の時計を同期させる。
import { setMusicRand, setSoundRand } from './random.ts';
import { mulberry32 } from './rng.ts';
import type { TestClock } from './state.ts';

/** 待たせた物（setTimeout・setInterval） */
interface Timer {
  at: number;
  fn: unknown;
  args: unknown[];
  every?: number;
}
/** 時計と乱数を入れ替え、時計を進める道具を返す */
export function installTestMode(): TestClock {
  const q = new URLSearchParams(location.search),
    seed = Number(q.get('seed')) >>> 0 || 1;
  Math.random = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  let nowMs = 0,
    nextId = 1;
  const timers = new Map<number, Timer>();
  const realTimeout = window.setTimeout.bind(window);
  performance.now = () => nowMs;
  window.setTimeout = (fn, ms, ...args) => {
    const id = nextId++;
    timers.set(id, { at: nowMs + Math.max(0, +(ms ?? NaN) || 0), fn, args });
    return id;
  };
  window.setInterval = (fn, ms, ...args) => {
    const id = nextId++;
    const every = Math.max(1, +(ms ?? NaN) || 0);
    timers.set(id, { at: nowMs + every, fn, args, every });
    return id;
  };
  window.clearTimeout = window.clearInterval = (id) => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- 止める番号は、上で出した物（無ければ何も消さない）
    timers.delete(id as number);
  };
  // 詠唱の光は音節の時刻に依存する。サンプルレートでも初期化時の乱数消費が変わる。
  setSoundRand(mulberry32((seed ^ 0x5bd1e995) >>> 0));
  setMusicRand(mulberry32((seed ^ 0x2545f491) >>> 0));
  if (window.BaseAudioContext) {
    const P = BaseAudioContext.prototype;
    Object.defineProperty(P, 'currentTime', {
      configurable: true,
      get() {
        return nowMs / 1000;
      },
    });
    Object.defineProperty(P, 'state', {
      configurable: true,
      get() {
        return 'running';
      },
    });
    Object.defineProperty(P, 'sampleRate', {
      configurable: true,
      get() {
        return 44100;
      },
    });
  }
  return {
    advance(ms) {
      const end = nowMs + ms;
      for (;;) {
        let id = -1,
          timer: Timer | null = null;
        for (const [k, v] of timers)
          if (v.at <= end && (!timer || v.at < timer.at || (v.at === timer.at && k < id))) {
            id = k;
            timer = v;
          }
        if (!timer) break;
        nowMs = Math.max(nowMs, timer.at);
        if (timer.every) timer.at += timer.every;
        else timers.delete(id);
        // 実際のブラウザと同様、例外が出ても残りのタイマーは止めない。
        if (typeof timer.fn === 'function')
          try {
            timer.fn(...timer.args);
          } catch (err) {
            queueMicrotask(() => {
              throw err;
            });
          }
      }
      nowMs = end;
    },
    realTimeout,
  };
}
