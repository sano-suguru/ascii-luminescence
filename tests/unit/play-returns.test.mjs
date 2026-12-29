import { afterEach, expect, it, vi } from 'vitest';
import { installBrain } from '../../tools/play/brain.mjs';

afterEach(() => vi.unstubAllGlobals());

// 出口まで見通せる一本道。上った時は一つ前の階の記憶を引き継いで、次に向かう先を見る。
function hall(backtrack) {
  const map = new Uint8Array(15 * 15).fill(1);
  const hand = () => ({ use: 'bolt', atk: { type: 'bolt', lv: 1 }, slots: [] });
  const first = { key: 'crypt', lvl: 1, len: 2, ret: 4 };
  const eyes = {
    x: 15,
    z: 15,
    yaw: 0,
    pitch: 0,
    eye: 1.6,
    hp: 40,
    max: 40,
    recover: 0,
    depth: 3,
    lvl: 7,
    items: [],
    bag: [],
    shots: [],
    arrows: [],
    mobs: [],
    rec: { kills: 34, lordGone: true },
    hands: { L: hand(), R: hand(), B: [] },
    legends: 3,
    legendAll: true,
    stairs: 115,
    stairsSeen: true,
    up: 109,
    place: 'crypt2',
    branch: { ...first, lvl: 2 },
  };
  map[eyes.up] = map[eyes.stairs] = 6;
  vi.stubGlobal('KeyboardEvent', class {});
  vi.stubGlobal('window', {
    dispatchEvent: () => {},
    __test: {
      eyesGrid: { w: 15, cell: 2 },
      step: 1 / 30,
      eyes: () => eyes,
      eyesMap: () => map,
      turn: () => {},
      press: () => true,
      advance: () => {},
    },
  });
  installBrain({ seed: 647, skill: 'expert', maxMin: 8, backtrack });
  const decide = () => {
    window.__play.run(3);
    return window.__play.peek().goal;
  };
  return { eyes, map, decide, first };
}

it('普段は下りる。引き返す周は倒した主の部屋から二階続けて上る', () => {
  expect(hall(false).decide()).toMatchObject({ i: 115 });
  const { eyes, first, decide } = hall(true);
  expect(decide()).toMatchObject({ i: 109 });
  Object.assign(eyes, { place: 'crypt1', branch: first });
  expect(decide()).toMatchObject({ i: 109 });
  Object.assign(eyes, { place: 'd3', branch: null, branchDoor: { i: 109, key: 'crypt' }, up: -1 });
  expect(decide()).toMatchObject({ i: 115 });
});
it('帰り道で下へ落ちても同じ二階を往復しない', () => {
  const { eyes, first, decide } = hall(true);
  const second = eyes.branch;
  expect(decide()?.i).toBe(109);
  Object.assign(eyes, { place: 'crypt1', branch: first });
  expect(decide()?.i).toBe(109);
  Object.assign(eyes, { place: 'crypt2', branch: second });
  expect(decide()?.i).toBe(115);
});
it('行きの一階からは引き返さない。主が残る場合も上りを選ばない', () => {
  const { eyes, first, decide } = hall(true);
  eyes.branch = first;
  expect(decide()).toMatchObject({ i: 115 });
  Object.assign(eyes, { place: 'crypt2-lord', branch: { ...first, lvl: 2 } });
  eyes.rec.lordGone = false;
  expect(decide()?.i).not.toBe(109);
});
it('異界の下りを見つけ、上りまで歩ける時だけ戻る。深度12の封は元の進め方', () => {
  const test = (patch = {}, block = false) => {
    const { eyes, map, decide } = hall(true);
    Object.assign(eyes, { branch: null, realm: 'lab', ...patch });
    if (block) for (let i = 0; i < 15; i++) map[(110 % 15) + i * 15] = 2;
    return decide()?.i;
  };
  expect(test()).toBe(109);
  expect(test({ depth: 12 })).toBe(115);
  expect(test({ up: -1 })).toBe(115);
  expect(test({ stairsSeen: false })).not.toBe(109);
  expect(test({}, true)).toBe(115);
});
