import { expect, it } from 'vitest';
import { replayPage } from '../../tools/scene-replay.mjs';
import { approach, poseOf, stepsOf, walkFrame } from '../../tools/scene-path.mjs';
import { testPlaces } from '../../src/lib/test-places.ts';
import { PLACES } from './gen-places.ts';

it('入口の一覧が生成の検査と一致する', () => {
  expect(testPlaces()).toEqual(
    PLACES.map(({ depth, branch, inter, realm }) => {
      if (inter) return { inter: inter.key };
      if (realm) return { realm: realm.key, depth };
      if (branch) return { branch: branch.key, lvl: branch.lvl };
      return { depth };
    }),
  );
});
it('区間ごとの入力を読み、歩数や知らない鍵、重複、座標の誤りを撮影前に断る', () => {
  expect(stepsOf('W+Shift:10,Left:12,-:3')).toEqual([
    { input: ['KeyW', 'ShiftLeft'], frames: 10 },
    { input: ['ArrowLeft'], frames: 12 },
    { input: [], frames: 3 },
  ]);
  for (const s of ['W:0', 'Space:1.2', 'S:1801', 'w:3', 'A+A:5', 'W', 'D:3,', 'constructor:3']) expect(() => stepsOf(s)).toThrow();
  expect(poseOf('35,41,35,.9,37')).toEqual([35, 41, 35, 0.9, 37]);
  for (const s of ['35,41,35,,37', '35,41,35,0,37,9', 'x,1,2,3,4', '1,2,NaN,3,4']) expect(() => poseOf(s)).toThrow();
});

it('撮影の間隔で入力を分け、端数とキーを離す時点は元のままにする', () => {
  expect(stepsOf('W+L:5,L:3,-:2', '3')).toEqual(stepsOf('W+L:3,W+L:2,L:3,-:2'));
  expect(stepsOf('W:120', '1')).toHaveLength(120);
  expect(() => stepsOf('W:120,D:1', '1')).toThrow();
  expect(() => stepsOf(null, '2')).toThrow();
  for (const s of ['0', '1.5', 'foo', '1801', '-4', 'Infinity']) expect(() => stepsOf('W:31', s)).toThrow();
});
it('連写を相対パスだけで再生する。比較元と視点のずれも残す', () => {
  const shot = { file: '/private/test/a.png', place: 'depth=2', pos: [1, 4], hp: 31, sameView: false };
  const old = { ...shot, file: '/private/test/a-old.png', pos: [2, 8] };
  const html = replayPage([{ place: '</script>', shot, 'shot-old': old, path: [shot], 'path-old': [old] }], stepsOf('W:13'), 6);
  expect(html).not.toContain('/private/test');
  expect(html).not.toContain('"</script>"');
  const data = JSON.parse(html.match(/\)\((\{[^<]+\})\)<\/script>/)[1]);
  expect(data.frames).toEqual([0, 13]);
  expect(data.clips[0].images[1].before.src).toBe('a-old.png');
  expect(data.clips[0].images[1].after.same).toBe(false);
  expect(data.clips[0].images[1].after.input).toBe('KeyW');
  for (const file of ['scheme:abc.png', 'x.png#link', 'x%2Fy.png', 'page.html']) {
    expect(() => replayPage([{ shot: { ...shot, file }, path: [] }], [], 6)).toThrow('連写のファイル名');
  }
});

it('続けるキーを押し直さず、撮影する1歩も区間に含める', async () => {
  const calls = [],
    before = globalThis.__test;
  globalThis.__test = { step: 1 / 30, frames: (n) => calls.push(['draw', n]), advance: (t) => calls.push(['tick', Math.round(30 * t)]) };
  const pg = {
    mouse: { down: ({ button }) => calls.push(['down', button]), up: ({ button }) => calls.push(['up', button]) },
    keyboard: { down: (k) => calls.push(['down', k]), up: (k) => calls.push(['up', k]) },
    evaluate: (fn, arg) => fn(arg),
  };
  try {
    let held = [];
    for (const step of stepsOf('W+L:5,W+R:1,R:12,-:3')) {
      await walkFrame(pg, held, step);
      held = step.input;
    }
    expect(calls).toEqual([
      ['down', 'KeyW'],
      ['down', 'left'],
      ['tick', 4],
      ['draw', 1],
      ['up', 'left'],
      ['down', 'right'],
      ['draw', 1],
      ['up', 'KeyW'],
      ['tick', 11],
      ['draw', 1],
      ['up', 'right'],
      ['tick', 2],
      ['draw', 1],
    ]);
    calls.length = 0;
    const [walk, stop] = stepsOf('W:5,-:1');
    await walkFrame(pg, [], walk, false);
    await walkFrame(pg, walk.input, stop);
    expect(calls).toEqual([
      ['down', 'KeyW'],
      ['tick', 5],
      ['up', 'KeyW'],
      ['draw', 1],
    ]);
  } finally {
    if (before === undefined) Reflect.deleteProperty(globalThis, '__test');
    else globalThis.__test = before;
  }
});

it('灯籠から見て、障害物の奥と崩れる床を避ける。通り道は両端の座標を使う', () => {
  const cells = Array.from({ length: 25 }, (_, i) => ({
    x: (i % 5) * 2 + 1,
    z: Math.floor(i / 5) * 2 + 1,
    floor: [2, 10, 11, 12, 22].includes(i),
    thin: i === 22,
  }));
  const cell = (i) => cells[i];
  expect(approach('lamp', { cell: 12 }, 5, 5, cell)).toEqual([1, 5, 5, 0.95, 5]);
  expect(approach('path', { cell: 10, end: 12 }, 5, 5, cell)).toEqual([1, 5, 5, 1.3, 5]);
  const avoid = new Set([10]);
  expect(approach('refuge', { cell: 12, height: 10 }, 5, 5, cell, avoid)).toEqual([3, 5, 5, 3.5, 5]);
  expect(approach('path', { cell: 10, end: 12 }, 5, 5, cell, avoid)).toEqual([5, 5, 1, 1.3, 5]);
  avoid.add(12);
  expect(approach('path', { cell: 10, end: 12 }, 5, 5, cell, avoid)).toBeUndefined();
  cells[11].tall = true;
  expect(approach('lamp', { cell: 12 }, 5, 5, cell)).toBeUndefined();
});
it('回廊は窓越しに奥を見る。背面に回らず、狭ければ窓際から見る', () => {
  const cell = (i) => ({ x: 2 * i + 1, z: 1, floor: i !== 4 });
  const at = () => approach('gallery', { cell: 3, nx: 1, nz: 0 }, 6, 1, cell);
  expect(at()).toEqual([3, 1, 10, 2.06, 1]);
  const view = approach('gallery', { cell: 3, nx: 1, nz: 0 }, 6, 1, cell, new Set([0, 1, 2]));
  expect(view).toEqual([7, 1, 10, 2.06, 1]);
  const narrow = (i) => ({ x: i * 2 + 1, z: 1, floor: true, tall: i > 1 });
  expect(approach('gallery', { cell: 2, nx: 0, nz: -1, count: 4 }, 4, 1, narrow)).toEqual([1, 1, 3, 2.06, -2]);
});
it('天蓋は足元に茂みがあっても水越しに見つける。手前の草、閉じた扉は越えない', () => {
  const cells = Array.from({ length: 6 }, (_, i) => ({
    x: 2 * i + 1,
    z: 1,
    floor: i === 0 || i === 5,
    tall: i === 5,
    water: i >= 1 && i < 5,
    door: false,
  }));
  const find = () => approach('landmark', { cell: 5, yaw: Math.PI / 2, height: 11 }, 6, 1, (i) => cells[i]);
  expect(find()).toEqual([1, 1, 11, 3.5, 1]);
  cells[1].tall = true;
  expect(find()).toBeUndefined();
  cells[1].tall = false;
  cells[1].door = true;
  expect(find()).toBeUndefined();
});

it('通りの外にもう一歩下がれない店は敷居の前から。地図の端や一つ前の行へは出ない', () => {
  const cell = (i) => {
    if (i < 0 || i >= 25) throw Error('外');
    return { x: (i % 5) * 2 + 1, z: Math.floor(i / 5) * 2 + 1, floor: true };
  };
  const shop = (street, door, cell) => ({ street, door, cell });
  expect(approach('shop', shop(11, 12, 13), 5, 5, cell)).toEqual([1, 5, 7, 1.45, 5]);
  expect(approach('shop', shop(11, 12, 13), 5, 5, cell, new Set([10]))).toEqual([3, 5, 7, 1.45, 5]);
  expect(approach('shop', shop(10, 11, 12), 5, 5, cell)).toEqual([1, 5, 5, 1.45, 5]);
  expect(approach('shop', shop(2, 7, 12), 5, 5, cell)).toEqual([5, 1, 5, 1.45, 5]);
});
