// 生き物の影（src/lib/shades.ts）：体を楕円体に分ける bodyBlobs が、体の広がりを覆い、分け過ぎないか。
// 影を落としてはいけない物（隠れている・見えない・潜っている）の濃さ shadeOf が 0 か。絵としての見え方は、画面写真（tests/visual.mjs）で見る。
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bodyBlobs, shadeOf } from '../../src/lib/shades.ts';
import { here, player } from '../../src/lib/state.ts';
import { NCELL } from '../../src/lib/world.ts';

/** 箱（半分の幅 a・b・c、真ん中 at）の面に散らした点 */
const box = (a, b, c, at = [0, 0, 0], part = 'body') => {
  const out = [];
  for (let i = -4; i <= 4; i++)
    for (let j = -4; j <= 4; j++)
      for (const s of [-1, 1])
        out.push(
          { part, x: at[0] + (i / 4) * a, y: at[1] + (j / 4) * b, z: at[2] + s * c },
          { part, x: at[0] + s * a, y: at[1] + (j / 4) * b, z: at[2] + (i / 4) * c },
        );
  return out;
};

describe('体を楕円体に分ける', () => {
  it('丸い体は1つ、長い体は長い向きに分ける', () => {
    expect(bodyBlobs(box(0.5, 0.5, 0.5))).toHaveLength(1);
    const long = bodyBlobs(box(0.3, 0.3, 3));
    expect(long.length).toBeGreaterThan(1);
    expect(long.length).toBeLessThanOrEqual(4);
    expect(Math.min(...long.map((b) => b.z - b.rz))).toBeLessThan(-2.4);
    expect(Math.max(...long.map((b) => b.z + b.rz))).toBeGreaterThan(2.4);
    for (const b of long) expect(Math.abs(b.x) + Math.abs(b.y)).toBeLessThan(0.01);
  });
  it('炎とまわりを回る光は数えない。点が無ければ空', () => {
    const body = box(0.5, 0.5, 0.5);
    expect(bodyBlobs([...body, ...box(3, 3, 3, [0, 5, 0], 'flame'), ...box(2, 2, 2, [0, 0, 0], 'orbit')])).toEqual(bodyBlobs(body));
    expect(bodyBlobs(box(1, 1, 1, [0, 0, 0], 'flame'))).toEqual([]);
  });
});

describe('影の濃さ', () => {
  const keep = here.D;
  afterEach(() => {
    here.D = keep;
  });
  beforeEach(() => {
    // 茂みも水も無い階
    here.D = { surface: new Uint8Array(NCELL), liquid: new Uint8Array(NCELL) };
    player.x = 21;
    player.z = 21;
  });
  const mob = (o = {}, ty = {}) => ({ x: 24, z: 21, y: 0, cx: 12, cz: 10, visible: true, ty: { form: 'troll', scale: 1, ...ty }, ...o });
  it('ふつうの敵は濃く、遠いと消える', () => {
    expect(shadeOf(mob())).toBe(1);
    expect(shadeOf(mob({ x: 21 + 17 }))).toBeGreaterThan(0);
    expect(shadeOf(mob({ x: 21 + 17 }))).toBeLessThan(1);
    expect(shadeOf(mob({ x: 21 + 21 }))).toBe(0);
  });
  it('居場所の分からない物・体の無い物は、影を落とさない', () => {
    expect(shadeOf(mob({ hidden: true }))).toBe(0);
    expect(shadeOf(mob({ visible: false }, { invisible: true }))).toBe(0);
    expect(shadeOf(mob({ down: 1 }))).toBe(0);
    expect(shadeOf(mob({ drawHide: true }))).toBe(0);
    expect(shadeOf(mob({ surf: 0 }, { form: 'eel' }))).toBe(0);
    expect(shadeOf(mob({ rise: 0 }, { form: 'kraken', habitat: 'deep' }))).toBe(0);
  });
});
