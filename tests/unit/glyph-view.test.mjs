import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Matrix4, Frustum, Vector3 } from 'three';
import {
  addDynamicGlyph,
  glyphPositions,
  glyphParams,
  packDynamicGlyphs,
  packedGlyphPositions,
  packedGlyphColors,
  packedGlyphParams,
} from '../../src/lib/particles.ts';
import { renderCounts } from '../../src/lib/state.ts';

function view(angle = 0, aspect = 1) {
  const c = new PerspectiveCamera(90, aspect, 0.1, 50);
  c.rotation.y = angle;
  c.updateMatrixWorld();
  const planes = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)).planes;
  return { c, planes };
}

describe('動く文字を、視野にある順に詰める', () => {
  it('途中と末尾にある視野外の文字だけ省く。元の位置と文字を残し、振り返った時にも同じ並びを使う', () => {
    const before = renderCounts.dynamicGlyphCount;
    try {
      renderCounts.dynamicGlyphCount = 0;
      // 正面・背面・中央だけ外れる文字・全体が外れる文字・遠すぎる文字
      addDynamicGlyph(0, 0, -3, 22, 0.8, 1, 2, 3);
      addDynamicGlyph(0, 1, 2, 33, 1, 2, 2, 3);
      addDynamicGlyph(3.25, 0, -3, 44, 1, 4, 5, 6, 2, Math.PI);
      addDynamicGlyph(6, 0, -3, 55, 1, 4, 1, 2, 1);
      addDynamicGlyph(0, 0, -60, 66, 1, 0, 0, 0);
      const pos = glyphPositions.slice(0, 15),
        params = glyphParams.slice(0, 20);
      expect(packDynamicGlyphs(5, view().planes)).toBe(2);
      expect(Array.from(packedGlyphPositions.subarray(0, 6))).toEqual([0, 0, -3, 3.25, 0, -3]);
      expect(Array.from(packedGlyphParams.subarray(0, 4))).toEqual([22, 0, 44 + 511 * 128, 32767]);
      expect(Array.from(packedGlyphColors.subarray(4, 8))).toEqual([16383, 20479, 24575, 8191]);
      expect(packDynamicGlyphs(5, view(Math.PI).planes)).toBe(1);
      expect(packedGlyphParams[0]).toBe(33);
      expect(Array.from(packedGlyphPositions.subarray(0, 3))).toEqual([0, 1, 2]);
      expect(packDynamicGlyphs(5, view(Math.PI / 2).planes)).toBe(0);
      expect(packDynamicGlyphs(0, view().planes)).toBe(0);
      expect(renderCounts.dynamicGlyphCount).toBe(5);
      expect(glyphPositions.slice(0, 15)).toEqual(pos);
      expect(glyphParams.slice(0, 20)).toEqual(params);
    } finally {
      renderCounts.dynamicGlyphCount = before;
    }
  });

  it('横長でも縦長でも、板の角や辺だけ見える文字を落とさない', () => {
    const before = renderCounts.dynamicGlyphCount;
    let total = 0,
      visible = 0;
    try {
      for (const aspect of [0.54, 1, 1.6, 2.4])
        for (const angle of [0, 1.3, 2.5, -0.6]) {
          const { c, planes } = view(angle, aspect);
          for (const d of [0.15, 3.2, 15, 50])
            for (const size of [0.1, 0.6, 2.8])
              for (const sign of [-1, 1]) {
                // 水平方向、垂直方向、斜めの一隅が画面の数画素内側に残る。
                for (const [sx, sy] of [
                  [1, 0],
                  [0, 1],
                  [1, 1],
                ]) {
                  const p = new Vector3(
                    sx * (aspect * d * 0.99 + size * 0.49) * sign,
                    sy * (d * 0.99 + size * 0.49) * sign,
                    -d,
                  ).applyMatrix4(c.matrixWorld);
                  renderCounts.dynamicGlyphCount = 0;
                  addDynamicGlyph(p.x, p.y, p.z, 45, size, 1, 2, 3);
                  visible += packDynamicGlyphs(1, planes);
                  total++;
                }
              }
        }
    } finally {
      renderCounts.dynamicGlyphCount = before;
    }
    expect(visible).toBe(total);
  });
});
