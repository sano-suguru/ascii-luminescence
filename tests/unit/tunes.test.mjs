// 音楽は Node では鳴らせない（Web Audio が無い）ので、ここでは表の形と、引く乱数の種類と、予約の遅れの数え方だけを確かめる。鳴り方はブラウザで聞いて確かめる。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRANCH_STRATA, REALM_STRATA, SPECIALS, STRATA } from '../../src/lib/strata.ts';
import { lateStart, onTime } from '../../src/lib/music.ts';
import { musicState } from '../../src/lib/state.ts';
import { TUNES, TUNE_OF } from '../../src/lib/tunes.ts';

const SRC = join(import.meta.dirname, '../../src/lib');

describe('曲の表', () => {
  it('書いた主題は、どの小節も拍の合計が拍子と同じで、句の小節の数は和音の数と同じ', () => {
    for (const t of TUNES)
      for (const ph of [t.a, t.b]) {
        if (!ph || !ph.notes.length) continue;
        const bars = new Map();
        let b = 0;
        for (const [, len] of ph.notes) {
          const bar = Math.floor(b / t.meter);
          bars.set(bar, (bars.get(bar) ?? 0) + len);
          b += len;
        }
        expect(
          [...bars.values()].every((v) => Math.abs(v - t.meter) < 1e-9),
          t.name,
        ).toBe(true);
        expect(bars.size, t.name).toBe(ph.chords.length);
      }
  });
  it('句の並びの記号は、使える物だけ（b を使う場面には応えの句がある）', () => {
    for (const t of TUNES)
      for (const k of t.plan) {
        expect(['a', 'b', 'a~', 'b~', 'r', 'q'], t.name).toContain(k);
        if (k.startsWith('b')) expect(t.b, t.name).toBeDefined();
      }
  });
  it('全部の場所（本道の層・特別な階・支道・異界）に、鳴らす場面がある', () => {
    const names = [...STRATA, ...Object.values(SPECIALS), ...Object.values(BRANCH_STRATA), ...Object.values(REALM_STRATA)].map(
      (s) => s.name,
    );
    for (const n of names) expect(TUNE_OF[n], n).toBeTypeOf('number');
    for (const v of Object.values(TUNE_OF)) expect(TUNES[v]).toBeDefined();
  });
});

describe('音楽が引く乱数', () => {
  it('音楽の乱数 musicRandom だけを引く（見た目の乱数・効果音の乱数・迷宮の乱数は引かない）', () => {
    for (const f of ['music.ts', 'tunes.ts']) {
      const text = readFileSync(join(SRC, f), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '');
      expect(/\b(visualRandom|pickVisual|roll|soundRandom|rand|randomRange|randomInt|keyedRand)\(|Math\.random/.test(text), f).toBe(false);
      const imports = [...text.matchAll(/^import .* from '\.\/random\.ts';$/gm)].map((m) => m[0]);
      expect(imports, f).toEqual(f === 'music.ts' ? ["import { musicRandom } from './random.ts';"] : []);
    }
  });
});

describe('予約の遅れ（音切れを測る）', () => {
  it('前の一歩の後の予定が、今は過ぎていたら数え、一番の遅れを ms で覚える。一歩に1回まで。止まったせいでない遅れは数えない', () => {
    const saved = { ...musicState.late };
    try {
      musicState.late = { n: 0, max: 0, seen: -Infinity, from: -Infinity, ok: false };
      lateStart(10); // 初めの一歩（前が無い）：数えない
      expect(onTime(9.5, 10)).toBe(10);
      expect(musicState.late.n).toBe(0);
      lateStart(10.5); // 0.5秒 止まった
      expect(onTime(10.9, 10.5)).toBe(10.9); // 間に合っている
      expect(onTime(10.38, 10.5)).toBe(10.5); // 120ms 遅れ
      expect(onTime(10.2, 10.5)).toBe(10.5); // 同じ一歩の2つ目（同じ止まり）：数えない
      expect([musicState.late.n, musicState.late.max]).toEqual([1, 120]);
      lateStart(10.9);
      expect(onTime(10.85, 10.9)).toBe(10.9); // 50ms 遅れ
      expect([musicState.late.n, musicState.late.max]).toEqual([2, 120]);
      lateStart(10.92);
      onTime(9, 10.92); // 前の一歩でもう過ぎていた（曲を止めていた間に古くなった戦いの刻み）：数えない
      lateStart(13); // 2.1秒 止まっていた（タブを隠していた）：数えない
      onTime(11, 13);
      expect([musicState.late.n, musicState.late.max]).toEqual([2, 120]);
    } finally {
      musicState.late = saved;
    }
  });
});
