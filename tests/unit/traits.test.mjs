// 表に無い特性を参照しても例外にならず、効果が常に 0 になってしまう。
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseAst } from 'vite';
import { describe, expect, it } from 'vitest';
import { TRAITS } from '../../src/lib/runes.ts';

const ROOT = join(import.meta.dirname, '../..');
const READERS = new Set(['traitLevel', 'traitValue', 'weaponTraitLevel']);

/**
 * TypeScript の文 text の中の、特性を名前で読む所 [名前か null（名前が文字列でない）, 行]。
 * traitLevel・traitValue・weaponTraitLevel の定義の中（traitValue が traitLevel を呼ぶ所）は数えない
 */
export function traitReads(text) {
  const ast = parseAst(text, { lang: 'ts' }),
    out = [];
  const line = (pos) => text.slice(0, pos).split('\n').length;
  const walk = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if ((node.type === 'VariableDeclarator' || node.type === 'FunctionDeclaration') && READERS.has(node.id?.name)) return;
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && READERS.has(node.callee.name)) {
      const a = node.arguments[1];
      out.push([a && a.type === 'Literal' && typeof a.value === 'string' ? a.value : null, line(node.start)]);
    }
    for (const v of Object.values(node))
      if (Array.isArray(v)) for (const c of v) walk(c);
      else if (v && typeof v === 'object') walk(v);
  };
  walk(ast);
  return out;
}

describe('特性の名前', () => {
  it('src/ の中で特性を名前で読む所は、全部 TRAITS にある（名前は文字列で書く）', () => {
    const known = new Set(Object.values(TRAITS).flatMap((t) => Object.keys(t))),
      files = readdirSync(join(ROOT, 'src/lib'), { recursive: true })
        .map(String)
        .filter((f) => f.endsWith('.ts'))
        .map((f) => `src/lib/${f}`),
      reads = files.flatMap((f) => traitReads(readFileSync(join(ROOT, f), 'utf8')).map(([k, ln]) => [k, `${f}:${ln}`])),
      bad = reads.filter(([k]) => k === null || !known.has(k)).map(([k, at]) => `${k ?? '（文字列でない）'} ${at}`);
    expect(bad).toEqual([]);
    // 調べ方が中身を通っているか：読む所と名前の種類が十分ある（数・ホーミング・跳ね返りは sp.aff で読むので、traitLevel では読まない）
    expect([reads.length > 20, new Set(reads.map(([k]) => k)).size > 12]).toEqual([true, true]);
  });
  it('調べ方：表に無い名前・文字列でない名前を見つける', () => {
    expect(traitReads("const a = traitLevel(sp, 'echo'),\n  b = traitValue(sp, 'speed');\nweaponTraitLevel(h, k);")).toEqual([
      ['echo', 1],
      ['speed', 2],
      [null, 3],
    ]);
    expect(traitReads("function f(){\n  return traitLevel(p.sp, 'pin') + other(sp, 'x');\n}")).toEqual([['pin', 2]]);
    expect(
      traitReads(
        'export const traitValue = (sp, k) => TRAIT_VALUES[k][traitLevel(sp, k)];\nfunction weaponTraitLevel(h, k) { return traitLevel(h, k); }',
      ),
    ).toEqual([]);
  });
});
