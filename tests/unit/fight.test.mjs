import { describe, expect, it } from 'vitest';
import * as AIM from '../../src/lib/aim.ts';
import * as AUDIO from '../../src/lib/audio.ts';
import * as COMBAT from '../../src/lib/combat.ts';
import { DEBRIS_MAX } from '../../src/lib/debris.ts';
import * as GEAR from '../../src/lib/gear.ts';
import * as MON from '../../src/lib/monsters.ts';
import * as PLAYER from '../../src/lib/player.ts';
import * as RESULTS from '../../src/lib/results.ts';
import { NAMES, fakeDom, fightCases, fightText } from './fight-cases.mjs';
import { caseOut } from './case-out.mjs';

const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
};

describe('指紋', () => {
  it('詠唱と当たり・プレイヤーと生き物の動き（16の場合、62の関数）の指紋', { timeout: 120000 }, async () => {
    const all = await fightCases({ ...AIM, ...AUDIO, ...COMBAT, ...GEAR, ...MON, ...PLAYER, ...RESULTS }, 16, fakeDom()),
      body = fightText(all),
      calls = all.flatMap((c) => c.calls);
    caseOut('fight', body);
    expect([fnv(body), body.length]).toEqual(['569f8dfe', 4218458]);
    // 場合が中身を通っているか：62の関数が全部呼ばれ、どれも止まらない。見た目の乱数・音の乱数・伝言・setTimeout を使う呼び出しもある
    expect(new Set(calls.map((c) => c.name))).toEqual(new Set(NAMES));
    expect(calls.filter((c) => c.threw).length).toBe(0);
    expect(all.every((c) => c.timers.threw === 0)).toBe(true);
    // 崩れた体の上限：上限より多く続けて倒すと、どの場合でも古い体に早く消す印が付く
    expect(all.every((c) => c.cap.bodies > DEBRIS_MAX && c.cap.hurried > 0)).toBe(true);
    const by = (name, f) => calls.filter((c) => c.name === name && f(c)).length;
    for (const name of ['castNow', 'damageMonster', 'react', 'updateMonster', 'updatePlayer'])
      expect(by(name, (c) => c.mr > 0)).toBeGreaterThan(0);
    for (const name of ['damageMonster', 'hurtPlayer', 'updateMonster', 'boom']) expect(by(name, (c) => c.msg > 0)).toBeGreaterThan(0);
    for (const name of ['castNow', 'lordFell']) expect(by(name, (c) => c.timers > 0)).toBeGreaterThan(0);
  });
  it('勝った時は、伝承に「王の影に勝った +30」が入る', () => {
    const win = RESULTS.runLore(true),
      lose = RESULTS.runLore(false);
    expect(win.parts.find((p) => p[0] === '王の影に勝った')).toEqual(['王の影に勝った', '', 30]);
    expect(lose.parts.some((p) => p[0] === '王の影に勝った')).toBe(false);
    expect(win.base - lose.base).toBe(30);
  });
});
