import { afterEach, expect, it, vi } from 'vitest';
import { chronicleLine } from '../../src/lib/chronicle.ts';
import { makeHistory } from '../../src/lib/history.ts';
import { lang, setLang, say } from '../../src/lib/lang.ts';
import { oracleRows, oracleLegendHints } from '../../src/lib/legend.ts';
import { chooseReading, verses, nextVerse } from '../../src/lib/oracle.ts';
import { randAt, withVisualRand } from '../../src/lib/random.ts';
import { adventure, saved } from '../../src/lib/state.ts';
import { chronRows } from '../../src/lib/status.ts';
import { boxText, visW } from '../../src/lib/text.ts';
import { PROPHECIES } from '../../src/lib/world.ts';

afterEach(() => {
  if (lang.cur !== 'ja') setLang('ja', false);
  lang.missing.clear();
  vi.unstubAllGlobals();
});

it('神託は同じ三回の演出乱数で選び、表示を英語に変えた後も同じ王と予言を読み返せる', () => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, querySelectorAll: () => [] });
  const h = makeHistory(644);
  const draws = [0.25, 0, 0.49];
  const before = randAt();
  const reading = withVisualRand(
    () => draws.shift(),
    () => chooseReading(h),
  );
  expect(draws).toEqual([]);
  expect(randAt()).toBe(before);
  expect(verses(h, reading)[0]).toContain(h.rulers[1].name);
  expect(verses(h, reading)[1]).toBe(PROPHECIES[3]);
  adventure.history = h;
  adventure.runSeed = 644;
  const heard = { region: 'oracle', read: true, reading };
  adventure.runState = { lanterns: { o: heard } };
  saved.legend = null;
  const words = oracleRows('|');
  expect(words).toHaveLength(6);
  expect(words[1]).toContain(h.rulers[1].name);
  expect(words[2]).toContain(PROPHECIES[3]);
  const hints = oracleLegendHints();
  expect(hints).toHaveLength(3);
  setLang('en', false);
  const translated = oracleRows('|');
  expect(translated[1]).toContain('No one is left');
  expect(translated[2]).toContain(say(PROPHECIES[3]));
  for (const past of [0, 1, 2])
    for (const line of verses(h, { ...reading, past }))
      expect(say(line)).not.toMatch(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u);
  expect([...translated, ...hints.map((s) => say(s))].join('')).not.toMatch(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u);
  for (const width of [320, 390, 568, 800]) {
    const lines = boxText(chronRows(false, width)).split('\n');
    expect(Math.max(...lines.map(visW)) * 6.4 + 46).toBeLessThanOrEqual(width);
    const frame = '<span class="f">|</span>';
    const flat = lines
      .slice(1, -1)
      .map((line) => {
        expect(line.startsWith(frame) && line.endsWith(frame)).toBe(true);
        return line.slice(frame.length, -frame.length);
      })
      .join('')
      .replace(/\s/g, '');
    for (const line of verses(h, reading)) expect(flat).toContain(say(line).replace(/\s/g, ''));
  }
  expect([...lang.missing]).toEqual([]);
  expect(heard.reading).toEqual(reading);
});

it('年代記では本文の記号を枠や強調と混ぜず、折った後も元の字を保つ', () => {
  const row = chronicleLine('|', 32);
  expect(row('<刻印> & 灯', 1, 'bold')).toEqual(['| <b>&lt;刻印&gt; &amp; 灯</b>']);
  const text = 'この町の話をする人はもういない。<遠い灯> & 裏道';
  const wrapped = row(text);
  expect(wrapped.length).toBeGreaterThan(1);
  expect(wrapped.every((line) => visW(line) <= 32)).toBe(true);
  expect(wrapped.map((line) => line.slice(3)).join('')).toBe('この町の話をする人はもういない。&lt;遠い灯&gt; &amp; 裏道');
});

it('伝言が新しい間や時を止めた時は、巻物を先へ送らない。再開しても一度に一行ずつ', () => {
  const s = { lines: ['巻物', '予言', '鐘'], wait: 2.4 };
  expect(nextVerse(s, 0, false)).toBeUndefined();
  expect(nextVerse(s, 2.45, true)).toBeUndefined();
  expect(s.lines).toHaveLength(3);
  expect(nextVerse(s, 0, false)).toBeUndefined();
  expect(nextVerse(s, 0.01, false)).toBe('巻物');
  expect(nextVerse(s, 3.3, false)).toBeUndefined();
  expect(nextVerse(s, 6, false)).toBe('予言');
  expect(nextVerse(s, 0.1, false)).toBeUndefined();
  expect(nextVerse(s, 3.4, false)).toBe('鐘');
  expect(s.lines).toHaveLength(0);
});
