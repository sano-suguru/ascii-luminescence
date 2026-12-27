import { expect, it } from 'vitest';
import { carvings, isRubbings, lastMark, matched, reveal, rubbingAt, rubbingRows, sigil } from '../../src/lib/rubbings.ts';
import { plans } from '../../src/lib/refuges.ts';
import { EN } from '../../src/lib/lang/en.ts';
import { say, lang } from '../../src/lib/lang.ts';
import { visW } from '../../src/lib/text.ts';
import { MAP_WIDTH as W } from '../../src/lib/world.ts';
import { adventure } from '../../src/lib/state.ts';
import { runLore } from '../../src/lib/results.ts';

it('一枚目は片方だけ、二枚目はどちらから拾っても両方の文が読める', () => {
  const seen = Object.keys(carvings);
  expect(seen.sort()).toEqual([...Object.keys(plans), 'watch', 'kiln', 'bell', 'loom'].sort());
  expect(isRubbings(seen)).toBe(true);
  expect(matched(seen)).toBe(10);
  const groups = Object.groupBy(seen, (k) => sigil(k));
  for (const group of Object.values(groups)) {
    expect(group).toHaveLength(2);
    for (const k of group) {
      const solo = rubbingRows([k], '|', false).join(' ');
      const other = group.find((t) => t !== k);
      expect(reveal(k, [k])).toBeUndefined();
      expect(solo).toContain(carvings[k].note);
      expect(solo).not.toContain(carvings[other].name);
      const whole = reveal(k, group);
      expect(whole).toBeTruthy();
      expect(reveal(other, [...group].reverse())).toBe(whole);
      for (const text of [carvings[k].name, carvings[k].note, whole]) expect(EN[text]).toBeTruthy();
      expect(lastMark([other, k], '|').join(' ')).toContain(whole);
    }
  }
});

it('英語に切り替えると年代記も訳し直す。印と名前を枠の内側に収める', () => {
  const seen = Object.keys(carvings);
  const old = { cur: lang.cur, table: lang.table };
  try {
    for (const k of ['en', 'ja']) {
      Object.assign(lang, { cur: k, table: k === 'en' ? EN : null });
      const rows = rubbingRows(seen, '|', false);
      expect(rows.every((l) => visW(l) <= 54)).toBe(true);
      expect(rows.join(' ')).toContain(say(carvings.pier.name));
      if (k === 'en') expect(rows.join(' ')).not.toMatch(/[ぁ-龥]/);
      expect(rubbingRows(seen, '|', true).length).toBeLessThan(6);
    }
  } finally {
    Object.assign(lang, old);
  }
});

it('遠くを眺めたり、裏の壁ぎわを歩いたりしても写らない', () => {
  const cells = [4 * W + 4, 4 * W + 5, 4 * W + 6];
  const center = cells[1];
  const l = { roomOf: new Int16Array(8 * W).fill(-1), rooms: [], refuge: { cells, center, kind: 'well' } };
  expect(rubbingAt(l, center - W)).toBeUndefined();
  expect(rubbingAt(l, center + 2)).toBeUndefined();
  for (const i of cells) expect(rubbingAt(l, i)).toBe('well');
  l.refuge = undefined;
  l.rooms.push({ cx: 5, cy: 4, cells, court: { kind: 'bell' } });
  for (const i of cells) l.roomOf[i] = 0;
  expect(rubbingAt(l, center + 1)).toBe('bell');
  expect(rubbingAt(l, center + W)).toBeUndefined();
});

it('出会った場所の数でなく、同じ探索でつながった対ごとに伝承が一つ増える', () => {
  const seen = [];
  adventure.runState.rubbings = seen;
  const before = runLore(false).base;
  seen.push('pier', 'well');
  expect(runLore(false).base).toBe(before);
  seen.push('wreck');
  expect(runLore(false).base).toBe(before + 1);
  seen.push('stars');
  expect(runLore(false).base).toBe(before + 2);
});
