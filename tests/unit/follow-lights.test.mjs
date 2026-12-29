import { afterEach, expect, it, vi } from 'vitest';
import { installBrain } from '../../tools/play/brain.mjs';
afterEach(() => vi.unstubAllGlobals());
const here = 112;
function road(arrows, crown = -1, blocked = [], items = [], market, late) {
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
    market,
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
  installBrain({ seed: 647, skill: 'expert', maxMin: 8 });
  if (late) {
    // 探索の目安は330秒。そこまで操作だけを止め、同じ階で経過させる。
    Object.assign(e, { moving: true, legendAll: true, aisle: undefined, place: 'lab', realm: 'lab', depth: 9, ...late });
    map[here - 45] = 0;
    window.__play.run(331 * 30);
    e.moving = false;
  }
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
it('町では方位に出た次の印を一歩ずつたどり、案内が終わると見ていた仕事台へ向かう', () => {
  const market = { shops: [110, 99], step: 97, gifts: 0, guide: 'book', read: false };
  const next = road([], -1, [], [], market);
  expect(next()).toMatchObject({ i: 97, why: '工房の印' });
  market.step = 113;
  expect(next()).toMatchObject({ i: 113, why: '工房の印' });
  market.step = -1;
  delete market.guide;
  market.gifts++;
  expect(next()).toMatchObject({ i: 110, why: '仕事台' });
  market.shops.shift();
  expect(next()).toMatchObject({ i: 99, why: '仕事台' });
});
it('印や仕事台が塞がれている時は別の通れる仕事台を選ぶ', () => {
  expect(road([], -1, [97, 110], [], { shops: [110, 99], step: 97 })()).toMatchObject({ i: 99, why: '仕事台' });
});

it('伝説の物が揃っていても、出口が見つからないうちは未探索の境を探す', () => {
  expect(road([], -1, [], [], null, { stairsSeen: false })()).toMatchObject({ why: '見て回る', i: here - 30 });
});
it('出口まで行ける時は未探索の境よりも階段を優先する', () => {
  expect(road([], -1, [], [], null, { stairsSeen: true, stairs: here + 4 })()).toMatchObject({ why: '下り階段', i: here + 4 });
});
