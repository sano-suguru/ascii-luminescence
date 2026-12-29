import { afterEach, expect, it, vi } from 'vitest';
import { installBrain } from '../../tools/play/brain.mjs';
afterEach(() => vi.unstubAllGlobals());
const here = 112;
function road(arrows, crown = -1, blocked = [], items = []) {
  const aisle = { arrows, crown };
  const map = new Uint8Array(15 * 15).fill(1);
  for (const i of blocked) map[i] = 2;
  const hand = () => ({ use: 'bolt', atk: { type: 'bolt', lv: 1 }, slots: [] });
  const e = {
    x: 15,
    z: 15,
    yaw: 0,
    pitch: 0,
    eye: 1.6,
    hp: 40,
    max: 40,
    recover: 0,
    place: '13',
    depth: 13,
    lvl: 4,
    items,
    bag: [],
    shots: [],
    arrows: [],
    mobs: [],
    rec: { kills: 0 },
    hands: { L: hand(), R: hand(), B: [] },
    legends: 3,
    aisle,
  };
  vi.stubGlobal('KeyboardEvent', class {});
  vi.stubGlobal('window', {
    dispatchEvent: () => {},
    __test: {
      eyesGrid: { w: 15, cell: 2 },
      step: 1 / 30,
      eyes: () => e,
      eyesMap: () => map,
      turn: () => {},
      press: () => true,
      advance: () => {},
    },
  });
  installBrain({ seed: 647, skill: 'expert', maxMin: 3 });
  return () => {
    window.__play.run(3);
    return window.__play.peek().goal;
  };
}
it('冠が見えたら点々と残る矢印よりも優先する', () => {
  expect(
    road(
      [
        [111, 110],
        [110, 109],
      ],
      56,
    )(),
  ).toMatchObject({ i: 56, why: '王座' });
});
it('見えている端を選び、次の曲がり角が見えたら立ち止まらずに進む', () => {
  const a = [
    [here, 113],
    [113, 114],
    [115, 116],
  ];
  const peek = road(a);
  expect(peek()).toMatchObject({ i: 114, why: '光の跡' });
  a.push([114, 115]);
  expect(peek()).toMatchObject({ i: 116, why: '光の跡' });
});
it('今いる所や入れない所で足踏みしない', () => {
  expect(
    road(
      [
        [111, here],
        [113, 114],
        [97, 82],
      ],
      110,
      [110, 114],
    )(),
  ).toMatchObject({ i: 82 });
  expect(road([], here)()).toMatchObject({ why: 'ぶらつく' });
});
it('拾える物を先に取り、まだ見えない冠は探さない', () => {
  expect(road([[here, 113]], 115, [], [{ kind: 'coin', i: 96 }])()).toMatchObject({ i: 96, why: '拾う' });
  expect(road([])()).toMatchObject({ why: 'ぶらつく' });
});
