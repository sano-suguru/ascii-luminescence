import { expect, it, vi } from 'vitest';
import { plainText } from '../../tools/case-diff.mjs';
import { folioText, pages, sheetCount } from '../../src/lib/folio.ts';
import { carvings, reveal } from '../../src/lib/rubbings.ts';
import { keepRubbings, decode } from '../../src/lib/save.ts';
import { lang, say } from '../../src/lib/lang.ts';
import { EN } from '../../src/lib/lang/en.ts';
import { saved, adventure } from '../../src/lib/state.ts';
import { runLore } from '../../src/lib/results.ts';
import { visW } from '../../src/lib/text.ts';

it('拓本帳は発見したページだけが新しい順に並び、対を写すまで片割れの版画や名前を見せない', () => {
  const all = Object.keys(carvings);
  expect(sheetCount).toBe(20);
  expect(pages(['well', 'grove', 'stars']).map((p) => p.mark)).toEqual(['O', 'Y']);
  const old = { cur: lang.cur, table: lang.table };
  try {
    for (const locale of ['ja', 'en']) {
      Object.assign(lang, { cur: locale, table: locale === 'en' ? EN : null });
      const art = new Set();
      for (const [index, pair] of pages(all).entries()) {
        const complete = folioText(all, index);
        const text = plainText(complete).replace(/\s/g, '');
        expect(text).toContain(reveal(pair.left, all).replace(/\s/g, ''));
        expect(complete).not.toContain('.?.');
        for (const key of [pair.left, pair.right]) {
          const other = key === pair.left ? pair.right : pair.left;
          const single = folioText([key], 0);
          expect(single).toContain('.?.');
          expect(single).toContain(say(carvings[key].name));
          expect(single).not.toContain(say(carvings[other].name));
          art.add(single.split('\n').slice(2, 8).join(''));
          for (const page of [single, complete]) {
            expect(page.split('\n').every((row) => visW(row) === 54)).toBe(true);
            if (locale === 'en') expect(page).not.toMatch(/[ぁ-龥]/);
          }
        }
      }
      expect(art.size).toBe(sheetCount);
    }
  } finally {
    Object.assign(lang, old);
  }
});

it('中断や別の探索で見つけた分を重ねても、同じ探索で対をそろえる伝承は増えない', () => {
  const before = saved.progress,
    run = adventure.runState.rubbings;
  const written = [];
  try {
    saved.progress = { ...before, folio: ['well'] };
    vi.stubGlobal('localStorage', { setItem: (name, s) => written.push([name, decode(s)]) });
    adventure.runState.rubbings = ['stars'];
    const lore = runLore(false).base;
    keepRubbings(['well']);
    keepRubbings(['stars', 'well']);
    keepRubbings(['stars']);
    expect(written).toEqual([['al_meta', { ...before, folio: ['well', 'stars'] }]]);
    expect(runLore(false).base).toBe(lore);
    expect(adventure.runState.rubbings).toEqual(['stars']);
  } finally {
    saved.progress = before;
    adventure.runState.rubbings = run;
    vi.unstubAllGlobals();
  }
});
