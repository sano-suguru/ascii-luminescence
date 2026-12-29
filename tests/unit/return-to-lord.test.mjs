import { afterEach, expect, it, vi } from 'vitest';
import { installBrain } from '../../tools/play/brain.mjs';

afterEach(() => vi.unstubAllGlobals());

// 主が一度範囲を外れると、歩きに戻っても同じ個体を覚えている。
// 目の前に戻った時に一度も手を出さず、再び何十秒も背を向け続けていないか。
function arena() {
  const boss = {
    id: 1,
    boss: true,
    name: '主',
    key: 'lord',
    foe: true,
    hostile: true,
    front: true,
    noticed: true,
    x: 15,
    z: 9,
    y: 1.5,
    vx: 0,
    vz: 0,
    s: 1.9,
    hp: 80,
    zones: [],
  };
  const hand = () => ({ use: 'bolt', atk: { type: 'bolt', lv: 1 }, slots: [] });
  const eyes = {
    mobs: [boss],
    x: 15,
    z: 15,
    yaw: 0,
    pitch: 0,
    eye: 1.6,
    hp: 40,
    maxHp: 40,
    recover: 0,
    place: 'crypt2',
    depth: 3,
    lvl: 4,
    items: [],
    bag: [],
    shots: [],
    arrows: [],
    rec: { kills: 0 },
    hands: { L: hand(), R: hand(), B: [] },
    legends: 1,
  };
  const map = new Uint8Array(15 * 15).fill(1);
  const press = vi.fn(() => true);
  vi.stubGlobal('KeyboardEvent', class {});
  vi.stubGlobal('window', {
    dispatchEvent: () => {},
    __test: {
      eyesGrid: { w: 15, cell: 2 },
      step: 1 / 30,
      eyes: () => eyes,
      eyesMap: () => map,
      turn: (yaw, pitch) => {
        eyes.yaw += yaw;
        eyes.pitch += pitch;
      },
      press,
      advance: () => {},
    },
  });
  installBrain({ seed: 647, skill: 'expert', maxMin: 3 });
  const run = (n) => window.__play.run(n);
  run(5);
  expect(press).toHaveBeenCalled();
  press.mockClear();
  return { boss, eyes, press, run };
}
it('通しプレイで長く離れた同じ主に再会したら、改めて狙う', () => {
  const { boss, eyes, press, run } = arena();
  eyes.mobs = [];
  run(46 * 30);
  expect(press).not.toHaveBeenCalled();
  eyes.mobs = [boss];
  run(18);
  expect(press).toHaveBeenCalled();
});
it('45秒を超えて届かない相手からはいったん離れる。短い見失いではやり直さない', () => {
  const { boss, eyes, press, run } = arena();
  run(44 * 30);
  expect(press).toHaveBeenCalled();
  press.mockClear();
  eyes.mobs = [];
  run(2 * 30);
  eyes.mobs = [boss];
  run(18);
  expect(press).not.toHaveBeenCalled();
  run(21 * 30);
  expect(press).toHaveBeenCalled();
});
