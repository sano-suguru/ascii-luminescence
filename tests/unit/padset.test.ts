// パッドの計算（src/lib/padset.ts）：引き金をいつ押した・離したとみなすか、スティックの倒しの直し方、機器ごとのボタンの呼び名、残した設定。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PADSET, type Trig, loadPadset, padKey, padKind, padVal, shapeStick, trigStep, turnDial } from '../../src/lib/padset.ts';
import { ui } from '../../src/lib/state.ts';

/** 引き金の深さの並びを送り、押した・離した所の番号を返す */
const pulls = (vs: number[]): [number, number][] => {
  const t: Trig = { down: false, ref: 0 };
  return vs.flatMap((v, i): [number, number][] => {
    const e = trigStep(t, v);
    return e ? [[i, e]] : [];
  });
};

describe('引き金', () => {
  it('引き始めで押し、いちばん深い所から戻し始めた所で離す（0 まで戻るのを待たない）', () => {
    expect(pulls([0, 0.15, 0.5, 0.9, 1, 1, 0.9, 0.6, 0.3, 0])).toEqual([
      [2, 1],
      [7, -1],
    ]);
  });
  it('溜めている間に指が少し緩んでも、離したことにしない', () => {
    expect(pulls([0, 1, 0.95, 0.8, 0.75, 0.85, 0.72, 1])).toEqual([[1, 1]]);
  });
  it('離し切る前に引き直しても、また押せる', () => {
    expect(pulls([0, 1, 0.6, 0.45, 0.7, 1, 0.5])).toEqual([
      [1, 1],
      [2, -1],
      [4, 1],
      [6, -1],
    ]);
  });
  it('浅く引いただけでも押し、戻せば離す。軽く触れただけでは押さない', () => {
    expect(pulls([0, 0.3, 0.32, 0.2, 0.08])).toEqual([
      [1, 1],
      [4, -1],
    ]);
    expect(pulls([0, 0.2, 0.25, 0.1, 0])).toEqual([]);
  });
  it('0 か 1 しか出ないボタン式の引き金でも、押した・離したが1回ずつになる', () => {
    expect(pulls([0, 1, 1, 0, 1, 0])).toEqual([
      [1, 1],
      [3, -1],
      [4, 1],
      [5, -1],
    ]);
  });
});

describe('スティック', () => {
  it('遊びの中は 0、端の手前で 1 になり、向きは変わらない', () => {
    expect(shapeStick(0.08, 0.05, 0.12, 1)).toEqual([0, 0]);
    const [x, y] = shapeStick(0.6, 0.8, 0.12, 1.7);
    expect(Math.hypot(x, y)).toBeCloseTo(1);
    expect(y / x).toBeCloseTo(0.8 / 0.6);
  });
  it('曲線が大きいほど、少し倒した時にゆっくりになり、端では同じ', () => {
    const half = (c: number): number => shapeStick(0.5, 0, 0.12, c)[0];
    expect(half(1)).toBeGreaterThan(half(1.7));
    expect(half(1.7)).toBeGreaterThan(half(2.4));
    expect(shapeStick(1, 0, 0.12, 2.4)[0]).toBe(1);
  });
});

describe('ボタンの呼び名', () => {
  it('つないだ機器に合わせる。分からなければ Xbox の呼び名', () => {
    expect(padKind('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox');
    expect(padKind('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('ps');
    expect(padKind('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('nin');
    expect(padKind('知らない物')).toBe('xbox');
    ui.padKind = 'ps';
    expect([padKey('A'), padKey('LT'), padKey('START')]).toEqual(['×', 'L2', 'OPTIONS']);
    ui.padKind = 'xbox';
    expect(padKey('A')).toBe('A');
  });
});

describe('設定', () => {
  const store = new Map<string, string>();
  const first = Object.fromEntries(Object.entries(PADSET).map(([k, d]) => [k, d.at]));
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const [k, d] of Object.entries(PADSET)) d.at = first[k] ?? 0;
  });
  it('段は端を越えると反対の端へ回り、残って読める。壊れた値なら初めのまま', () => {
    turnDial('rumble', 1);
    expect(padVal('rumble')).toBe(0);
    turnDial('rumble', -1);
    expect(padVal('rumble')).toBe(1);
    turnDial('look', 1);
    PADSET.look.at = 0;
    loadPadset();
    expect(PADSET.look.at).toBe(3);
    store.set('al_padlook', '9');
    loadPadset();
    expect(PADSET.look.at).toBe(3);
  });
});
