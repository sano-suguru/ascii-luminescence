// URL の指定 hands・bag を読み解く parseLoadout（src/lib/debug.ts）の単体テスト。Artifact のプレビューで、手と袋をこの指定で用意する（docs/OPERATIONS.md）。
import { describe, expect, it } from 'vitest';
import { parseLoadout } from '../../src/lib/debug.ts';

describe('parseLoadout', () => {
  it('手を書けばその手に、書かなければ右手に持つ。- は素手', () => {
    expect(parseLoadout('L:dash,R:orb', '').hands).toEqual([
      ['L', 'dash'],
      ['R', 'orb'],
    ]);
    expect(parseLoadout('gsword', '').hands).toEqual([['R', 'gsword']]);
    expect(parseLoadout('L:-', '').hands).toEqual([['L', null]]);
  });
  it('袋にはルーンの鍵を、書いた順に入れる（空白と空の項目は飛ばす）', () => {
    expect(parseLoadout('', ' blade, ,fire ').bag).toEqual(['blade', 'fire']);
  });
  it('表に無い鍵・武器でない物を手に、は飛ばして、わけを残す', () => {
    const lo = parseLoadout('L:fire,R:nope,orb', 'nope2,ice');
    expect(lo.hands).toEqual([['R', 'orb']]);
    expect(lo.bag).toEqual(['ice']);
    expect(lo.errs).toHaveLength(3);
  });
  it('指定が無ければ、何もしない', () => {
    expect(parseLoadout('', '')).toEqual({ hands: [], bag: [], errs: [] });
  });
});
