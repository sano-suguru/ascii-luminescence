import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { compareRow, visualCases } from '../../tools/visual-cases.mjs';

const scenes = ['maze', 'cavern', 'title', 'gal-beast'].map((name) => ({ name }));
describe('比較する場面', () => {
  it('指定しなければ全件。絞っても並びと回数は同じ', () => {
    expect(visualCases(scenes, []).scenes).toEqual(scenes);
    expect(visualCases(scenes, ['--only', 'gal-beast,maze,maze', '--sheet'])).toEqual({
      scenes: [scenes[0], scenes[3]],
      sheet: true,
      update: false,
      soft: false,
    });
    expect(visualCases(scenes, ['--update', '--only', 'title']).scenes).toEqual([scenes[2]]);
    expect(visualCases(scenes, ['--only', 'maze', '--only', 'title']).scenes).toEqual([scenes[0], scenes[2]]);
  });

  for (const args of [
    ['--only'],
    ['--only', ''],
    ['--only', 'maze,'],
    ['--only', 'title,not-here'],
    ['--only', '--soft'],
    ['--onyl', 'title'],
    ['--sheet'],
  ]) {
    it('指定が誤っていたら一枚も更新しない ' + args.join(' '), () => {
      expect(() => visualCases(scenes, ['--update', ...args])).toThrow();
    });
  }
});

it('原寸のまま左から基準・今回・差分。暗い文字の色も補間しない', () => {
  const images = [5, 22, 240].map((value) => {
    const image = new PNG({ width: 3, height: 2 });
    for (let j = 0; j < image.data.length; j++) image.data[j] = value + j;
    return image;
  });
  const combined = compareRow(...images);
  expect([combined.width, combined.height]).toEqual([9, 2]);
  for (let y = 0; y < 2; y++) {
    expect(combined.data.subarray(y * 36, y * 36 + 36)).toEqual(Buffer.concat(images.map((i) => i.data.subarray(y * 12, y * 12 + 12))));
  }
});
