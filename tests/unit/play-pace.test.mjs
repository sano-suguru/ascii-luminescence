import { expect, it } from 'vitest';
import { installPace, playScreen } from '../../tools/play/pace.mjs';

it('数えるのは足を運んだ時間、同じマスに戻った回数と、すぐ引き返した回数。立ち止まりと別の階は混ぜない', () => {
  const a = {},
    b = {},
    port = {};
  installPace(port);
  const visit = (i, x, q = 5, place = a) => port.countStep(place, i, x, 1, 1 / 30, q, 2);
  visit(1, 1, 0);
  visit(2, 2.1);
  visit(2, 2.1);
  visit(3, 3.3);
  visit(2, 2.2);
  visit(1, 1.7);
  expect(a.pace).toEqual({ cells: 3, repeat: 2, back: 1, walk: 0.1, quietWalk: 0.1, pack: 0 });
  visit(1, 1.1, 0);
  visit(1, 1.5);
  expect(a.pace).toMatchObject({ walk: 0.2, quietWalk: 0.1 });
  visit(3, 7.2);
  visit(1, 1.5);
  expect(a.pace).toMatchObject({ repeat: 2, back: 1, walk: 0.2 });
  visit(1, 1, 10, b);
  expect(b.pace).toEqual({ cells: 1, repeat: 0, back: 0, walk: 0, quietWalk: 0, pack: 0 });
});
it('画面の大きさを固定すれば調査と撮影の縦横比を揃えられる', () => {
  expect(playScreen('', false)).toEqual({ width: 480, height: 270 });
  expect(playScreen('', true)).toEqual({ width: 960, height: 540 });
  for (const photo of [true, false]) {
    expect(playScreen('1280x800', photo)).toEqual({ width: 1280, height: 800 });
    expect(playScreen('560×315', photo)).toEqual({ width: 560, height: 315 });
    for (const s of ['0x10', '4097x1', '1.1x2', '540', 'x', '480x270a']) expect(() => playScreen(s, photo)).toThrow();
  }
});
