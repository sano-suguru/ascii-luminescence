import { it, expect, vi } from 'vitest';
import { installTrace, shotFrames } from '../../tools/play/trace.mjs';

it('指定した歩を重複なく早い順に返し、進まない範囲や無効な歩を拒否する', () => {
  expect(shotFrames('')).toEqual([]);
  expect(shotFrames('8,3,7,3-9:2,1-2')).toEqual([1, 2, 3, 5, 7, 8, 9]);
  for (const v of ['0', '8-5', '3-5:0', 'abc', '1.5', '1-9007199254740993', '1-1001', undefined]) expect(() => shotFrames(v)).toThrow();
});

it('写真を撮る歩は一度だけ進め、入力と最長の区間を同じ歩番号で記録する', async () => {
  const e = { place: '1:m:1', x: 1, z: 2, yaw: 0, pitch: 0, hp: 40, rec: { kills: 1 }, rooms: 1, items: [], mobs: [] };
  const draw = [],
    skips = [];
  let frame = 0;
  const game = {
    skipPhase: (s) => skips.push(s),
    frames: async (n) => {
      frame += n;
      draw.push(frame);
    },
  };
  const play = {
    run(n, observe) {
      for (let i = 0; i < n; i++) {
        if (frame === 80) return { result: '終わり' };
        if (observe(e, frame / 30, (frame < 8 ? frame : frame - 8) / 30, { why: '泉', i: 27 }, null, ['KeyW'])) break;
        frame++;
      }
      return null;
    },
  };
  vi.stubGlobal('window', { __test: game, __play: play });
  try {
    installTrace({ shots: [3, 4, 39], skip: ['map'] });
    const taken = [];
    for (let k = 0; k < 10; k++) {
      const next = await play.record(16);
      if (next.frame) taken.push(next.frame);
      if (next.result) break;
    }
    expect(frame).toBe(80);
    expect(taken).toEqual([3, 4, 39]);
    expect(draw).toEqual(taken);
    expect(play.trace.photos).toEqual(taken);
    expect(play.trace.steps).toBe(80);
    expect(play.trace.longest).toEqual({ place: e.place, first: 9, last: 80, seconds: 2.37 });
    expect(play.trace.samples.find((s) => s.frame === 39)).toMatchObject({ keys: ['KeyW'], goal: '泉', cell: 27 });
    expect(skips).toEqual([[], ['map'], [], ['map']]);
  } finally {
    vi.unstubAllGlobals();
  }
});
