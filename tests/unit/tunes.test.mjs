// 音楽の曲の表（src/lib/tunes.ts）と、音楽を鳴らす所（src/lib/music.ts）の単体テスト。
// 音楽は Node では鳴らせない（Web Audio が無い）ので、ここでは表の形と、引く乱数の種類だけを確かめる。鳴り方はブラウザで聞いて確かめる。
// .mjs で書くのは、ファイルを読む（node:fs）ため（.ts のテストには Node の型が無い）
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRANCH_STRATA, REALM_STRATA, SPECIALS, STRATA } from '../../src/lib/strata.ts';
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
  it('音楽の乱数 musRand だけを引く（見た目の乱数・効果音の乱数・迷宮の乱数は引かない）', () => {
    for (const f of ['music.ts', 'tunes.ts']) {
      const text = readFileSync(join(SRC, f), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '');
      expect(/\b(mr|mpick|roll|sndRand|rand|R|RI|keyedRand)\(|Math\.random/.test(text), f).toBe(false);
      const imports = [...text.matchAll(/^import .* from '\.\/random\.ts';$/gm)].map((m) => m[0]);
      expect(imports, f).toEqual(f === 'music.ts' ? ["import { musRand } from './random.ts';"] : []);
    }
  });
});
