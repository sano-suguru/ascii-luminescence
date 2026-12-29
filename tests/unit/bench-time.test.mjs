import { it, expect } from 'vitest';
import { sampleTime, interval } from '../../tools/bench-time.mjs';

it('同一の区間で、主スレッド上の時間と、それ以外の経過を分ける。全スレッドの合計は超えてもよい', async () => {
  const mock = {
    send: async (method) => {
      expect(method).toBe('Performance.getMetrics');
      return {
        metrics: [
          { name: 'Timestamp', value: 10 },
          { name: 'ThreadTime', value: 1 },
          { name: 'ProcessTime', value: 8 },
        ],
      };
    },
  };
  const start = await sampleTime(mock);
  expect(interval(start, { Timestamp: 11, ThreadTime: 1.25, ProcessTime: 10 })).toEqual({
    wall: 1000,
    cpu: 250,
    other: 750,
    process: 2000,
  });
  expect(interval(start, { Timestamp: 11, ThreadTime: 2.00001 })).toMatchObject({ other: 0, process: null });
  expect(interval(start, { Timestamp: 12 })).toBeNull();
  expect(interval(start, { Timestamp: 9, ThreadTime: 2 })).toBeNull();
});
