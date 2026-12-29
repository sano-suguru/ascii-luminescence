import { describe, expect, it } from 'vitest';
import * as AUDIO from '../../src/lib/audio.ts';
import * as CHANT from '../../src/lib/chant.ts';
import * as EVENTS from '../../src/lib/events.ts';
import * as FX from '../../src/lib/fx.ts';
import * as GROUND from '../../src/lib/ground.ts';
import * as LEGEND from '../../src/lib/legend.ts';
import * as PROJS from '../../src/lib/projs.ts';
import { fakeDom, fnv } from './fight-cases.mjs';
import { NAMES, stepCases, stepText } from './step-cases.mjs';
import { caseOut } from './case-out.mjs';

describe('指紋', () => {
  it('詠唱と転がり・飛ぶ物と戦いの跡・火とガス・部屋の出来事と罠（8の場合、23の関数）の指紋', { timeout: 120000 }, async () => {
    const F = { ...AUDIO, ...CHANT, ...EVENTS, ...FX, ...GROUND, ...LEGEND, ...PROJS },
      all = await stepCases(F, 8, fakeDom()),
      body = stepText(all),
      calls = all.flatMap((c) => c.calls);
    caseOut('step', body);
    expect([fnv(body), body.length]).toEqual(['fb4cddae', 2406664]);
    // 場合が中身を通っているか：23の関数が全部呼ばれ、どれも止まらない。見た目の乱数・音の乱数・伝言・setTimeout・音の部品を使う呼び出しもある
    expect(new Set(calls.map((c) => c.name))).toEqual(new Set(NAMES));
    for (const row of all) expect(row.calls.filter((c) => c.name === 'moonBurst')).toHaveLength(4);
    expect(calls.filter((c) => c.threw).length).toBe(0);
    // 火口の噴き上がりは、流れ出す 1 → 待つ 2 → 引く 3 → 次まで待つ 0 と、最後まで進む
    expect(all.filter((c) => c.eruptSeen).flatMap((c) => c.eruptSeen)).toEqual(expect.arrayContaining(['0123']));
    expect(all.filter((c) => c.eruptSeen).every((c) => c.eruptSeen.every((x) => x === '0123'))).toBe(true);
    // 溶岩は、体の大きな生き物の体がかかるマスに流れない（場合の中で、トロルを道の隣に止めておいた）
    expect(all.filter((c) => c.big !== null).map((c) => c.big)).toEqual(expect.arrayContaining([false]));
    expect(all.some((c) => c.big === true)).toBe(false);
    // 部屋の出来事の溶岩の流れは、生き物に塞がれたマスがあっても流し終える（状態 2）。溶岩でないまま残るのは、今も塞がれているマスだけ
    const flows = all.map((c) => c.lavaflow).filter((f) => f && f[0] !== 0);
    expect(flows.length).toBeGreaterThan(0);
    expect(flows.every(([st, left]) => st === 2 && left === 0)).toBe(true);
    // 噴き上がりは、流れる順を並べ替えない（塞がれたマスは別の列で試し直す）。引くと、流す前の中身に戻る（水のマスは、溶岩になってから水に戻る）
    const ran = all.filter((c) => c.orderKept !== null);
    expect(ran.length).toBeGreaterThan(0);
    expect(ran.every((c) => c.orderKept)).toBe(true);
    expect(ran.every((c) => c.water[0] && c.water[1])).toBe(true);
    // 凍らせた水のマスは、引いた後に水へ戻り、氷の一覧から外れる。踏み分けた草は、引いた後も生え戻りの一覧にある
    expect(ran.every((c) => c.thawed.every(Boolean))).toBe(true);
    // 2つの火口の流れる道が重なっていても、全部の火口が引き終えたら、初めは溶岩でなかったマスに溶岩は残らない
    const done = ran.filter((c) => c.lavaLeft !== null);
    expect(done.length).toBeGreaterThan(0);
    expect(done.every((c) => c.lavaLeft === 0)).toBe(true);
    expect(all.every((c) => c.timers.threw === 0)).toBe(true);
    const by = (name, f) => calls.filter((c) => c.name === name && f(c)).length;
    for (const name of ['updateProjs', 'updateStatuses', 'stepFire', 'updateEvents', 'startRoll'])
      expect(by(name, (c) => c.mr > 0)).toBeGreaterThan(0);
    for (const name of ['updateEvents', 'triggerTrap', 'updateTraps']) expect(by(name, (c) => c.msg > 0)).toBeGreaterThan(0);
    expect(by('updateEvents', (c) => c.timers > 0)).toBeGreaterThan(0);
    // 手掛かりはその場の出来事が一行ずつ読む。独立したタイマーは次の階に持ち越される。
    const readings = calls.filter((c) => c.name === 'oracleLegendHints');
    expect(readings.map((c) => JSON.parse(c.ret).length)).toEqual(Array.from({ length: 7 }, () => [3, 0]).flat());
    for (const c of readings) {
      expect(c.timers).toBe(0);
      expect(c.msg).toBe(0);
    }
    for (const name of ['chantStart', 'updateEvents', 'stepFire'])
      expect(by(name, (c) => c.snd > 0 || c.audio !== fnv('[]'))).toBeGreaterThan(0);
  });
});
