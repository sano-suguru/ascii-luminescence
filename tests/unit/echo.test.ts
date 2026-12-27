import { afterEach, expect, it } from 'vitest';
import { lookup } from '../../src/lib/array.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { killerOf } from '../../src/lib/echo.ts';
import { adventure, clock, player } from '../../src/lib/state.ts';
import { traceAct, tracePack, traceReset, traceStep } from '../../src/lib/trace.ts';
import { ACT, STEP_SEC, TRACE_SEC, okKiller, readTrace } from '../../src/lib/wire.ts';

afterEach(() => {
  adventure.week = undefined;
  traceReset();
});

it('死因の文から、倒した生き物の種類が分かる（全部の生き物。技の名前が付いても）', () => {
  // 名前の同じ種類（姿だけが違う物）は、どちらでもよい
  const wrong = Object.entries(MONSTER_TYPES).flatMap(([, ty]) =>
    [ty.name, `${ty.name}の体当たり`]
      .filter((cause) => MONSTER_TYPES[killerOf(cause)]?.name !== ty.name)
      .map((cause) => [cause, killerOf(cause)]),
  );
  expect(wrong).toEqual([]);
  expect(Object.keys(MONSTER_TYPES).filter((k) => !okKiller(k))).toEqual([]);
});
it('サーバーの表に無い、その場で作る物：王の影は送れて、図鑑の写しは選ばない', () => {
  MONSTER_TYPES['final'] = { ...lookup(MONSTER_TYPES, 'L'), name: 'テスト王の影' };
  MONSTER_TYPES['__gal'] = { ...lookup(MONSTER_TYPES, 'L'), name: 'テスト王の影の写し' };
  const got = killerOf('テスト王の影の写し');
  delete MONSTER_TYPES['final'];
  delete MONSTER_TYPES['__gal'];
  expect([got, okKiller(got)]).toEqual(['final', true]);
});
it('生き物でない死因と、知らない死因', () => {
  expect(['炎', '爆炎', '爆発', '落下の衝撃', '落石', 'debug', 'constructor'].map(killerOf)).toEqual([
    '@fire',
    '@fire',
    '@blast',
    '@fall',
    '@rock',
    '@?',
    '@?',
  ]);
});
it('最期の跡は、直前の数秒だけを持ち、戦いが激しくても、読む側の決まりを通る', () => {
  adventure.week = 1;
  for (let n = 0; n < 3000; n++) {
    clock.gameTimeSeconds = 100 + n / 30;
    player.x = n / 100;
    player.z = 9;
    traceStep();
    // 迷宮の外へ向かう筋と、明るすぎる色も、範囲に収める
    traceAct('swing', player.x, 9, -50, 9999, [3, -1, 0.5]);
  }
  const t = tracePack();
  expect(readTrace(t)).toEqual(t);
  expect(t.p.length / 2).toBeLessThanOrEqual(TRACE_SEC / STEP_SEC);
  expect(t.a[1]).toBe(ACT.swing);
});
it('ふだんの探索では、攻撃を覚えない', () => {
  traceAct('blast', 1, 1);
  expect(tracePack().a).toEqual([]);
});
