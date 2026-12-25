// 倒れた後の一言（src/lib/tips.ts）：死因の文から、合う一言を選ぶか
import { expect, it } from 'vitest';
import { MTYPES } from '../../src/lib/creatures.ts';
import { MOVES } from '../../src/lib/moves.ts';
import { tipFor } from '../../src/lib/tips.ts';

const ROLL = tipFor('知らない物');
it('名前だけでも、技の名前が付いていても、名前の長い方を選ぶ', () => {
  expect(ROLL).toContain('転がって');
  expect(tipFor('コボルトの槍')).toBe(tipFor('コボルト'));
  expect(tipFor('コボルトの槍')).toContain('槍');
  expect(tipFor('狼になった人狼')).toContain('狼になる');
  expect(tipFor('第三の王ジタの王の影の羽の雨')).toContain('羽');
  expect(tipFor('不死の王ミグトの霊の弾')).toContain('杖を払った後');
  expect(tipFor('炎')).toContain('駆け抜け');
});
it('技を持つ生き物には、どれも専用の一言がある', () => {
  const bare = Object.keys(MOVES).filter((k) => MTYPES[k] && tipFor(MTYPES[k].name) === ROLL);
  expect(bare).toEqual([]);
});
