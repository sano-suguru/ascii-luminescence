// src/lib/save.ts（記録を化かして書く・読む）の単体テスト
import { describe, expect, it } from 'vitest';
import { REC_PRE, decode, encode } from '../../src/lib/save.ts';

describe('encode・decode', () => {
  it('化かして戻すと、元の値になる（日本語・入れ子・数・null も）', () => {
    const v = { lore: 12, unl: ['w_star', 't_dim'], grave: null, name: '燭台の主', deep: { a: [1.5, -2, true] } };
    expect(decode(encode(v))).toEqual(v);
    expect(decode(encode([]))).toEqual([]);
    expect(decode(encode('文字'))).toBe('文字');
  });
  it('化かした文字には、元の JSON の言葉がそのまま出ない', () => {
    const s = encode({ lore: 12, unl: ['w_star'] });
    expect(s.startsWith(REC_PRE)).toBe(true);
    expect(s).not.toContain('lore');
    expect(s).not.toContain('w_star');
  });
  it('無い・印が違う・壊れている時は undefined（前の形の記録は読まない）', () => {
    expect(decode(null)).toBeUndefined();
    expect(decode('')).toBeUndefined();
    expect(decode('{"lore":12}')).toBeUndefined();
    expect(decode(encode({ a: 1 }).replace(REC_PRE, 'AL0.'))).toBeUndefined();
    expect(decode(REC_PRE + '@@@')).toBeUndefined();
    expect(decode(encode({ a: 1 }).slice(0, -6))).toBeUndefined();
  });
});
