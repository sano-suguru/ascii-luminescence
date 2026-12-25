// ストアの絵（store/。tools/store.mjs が作る）の大きさが、docs/STORE.md の表と、Steam の決まりに合っているか
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../..'),
  doc = readFileSync(join(root, 'docs/STORE.md'), 'utf8');

/** PNG か JPEG の [幅, 高さ] */
function sizeOf(file) {
  const b = readFileSync(file);
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  for (let i = 2; i < b.length;) {
    const mark = b.readUInt16BE(i);
    if (mark >= 0xffc0 && mark <= 0xffc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error(`大きさが読めない：${file}`);
}

describe('ストアの絵', () => {
  it('題名の絵は、表の大きさで、表に無い物も足りない物も無い', () => {
    const rows = [...doc.matchAll(/^\| `([\w.]+)` \|[^|]*\| (?:幅 (\d+)|(\d+)×(\d+)) \|/gm)];
    expect(rows.map((r) => r[1]).toSorted()).toEqual(readdirSync(join(root, 'store/art')).toSorted());
    for (const [, file, only, w, h] of rows) {
      const [gw, gh] = sizeOf(join(root, 'store/art', file));
      expect([file, gw, only ? 0 : gh]).toEqual([file, Number(only ?? w), only ? 0 : Number(h)]);
    }
  });
  it('写真は日英とも同じ8枚以上で、1920×1080', () => {
    const [ja, en] = ['ja', 'en'].map((l) => readdirSync(join(root, 'store/screenshots', l)).toSorted());
    expect(en).toEqual(ja);
    expect(ja.length).toBeGreaterThanOrEqual(8);
    for (const l of ['ja', 'en']) for (const f of ja) expect(sizeOf(join(root, 'store/screenshots', l, f))).toEqual([1920, 1080]);
  });
  it('短い説明は、日英とも 300 文字まで', () => {
    const part = doc.slice(doc.indexOf('## 短い説明'), doc.indexOf('## 長い説明'));
    const texts = [...part.matchAll(/^> (.+)$/gm)].map((m) => m[1].length);
    expect(texts).toHaveLength(2);
    expect(Math.max(...texts)).toBeLessThanOrEqual(300);
  });
});
