import { expect, it } from 'vitest';
import { ATLAS_RUNES, RUNE_CHARS, glyphIndex, G_DISC } from '../../src/lib/glyphs.ts';
import { RUNE_DEF } from '../../src/lib/runes.ts';

it('全ての強化が絵の表の別々の枡にあり、石碑と丸の番号を動かさない', () => {
  const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(i + 32));
  const ids = [...ascii, ...Array.from(ATLAS_RUNES)].map(glyphIndex);
  expect([...ids, G_DISC]).toEqual(Array.from({ length: 16 * 7 }, (_, i) => i));
  expect(Array.from(RUNE_CHARS).map(glyphIndex)).toEqual([96, 97, 98, 99, 100, 101, 102, 103, 104, 105]);
  const mods = Object.values(RUNE_DEF)
    .filter((r) => r.cat === 'mod')
    .map((r) => glyphIndex(r.ch));
  expect(mods).toEqual([95, 106, 107, 108, 109, 110]);
  expect(glyphIndex('？')).toBe(glyphIndex('?'));
});
