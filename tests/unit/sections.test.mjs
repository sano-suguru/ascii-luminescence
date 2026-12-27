import { expect, it } from 'vitest';
import { GLYPHS_PER_SECTION as count, cullChunks } from '../../src/lib/render.ts';
import { graphics, hudInfo } from '../../src/lib/state.ts';
import { THREE } from '../../src/lib/three.ts';

it('表示の両端にある画面外の文字だけを省き、手前の一部・奥行きの違う段・落下中の床を残す', () => {
  const { camera, chunks, uniforms } = graphics,
    { chunksDrawn } = hudInfo;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry());
  const bounds = new Float32Array([
    -30,
    -1,
    -5,
    -25,
    1,
    -4, // 左
    -12,
    -1,
    -5,
    -4,
    1,
    -4, // 左端の一部
    55,
    5,
    3,
    56,
    6,
    4, // 画面外だが途中にあるので残す
    0,
    0,
    -20,
    1,
    1,
    -19, // 奥の段を残す
    -1,
    0,
    -20,
    0,
    1,
    -19, // 同じ遠さの細かい段は既に縮んでいる
    1,
    1,
    2,
    2,
    2,
    3, // 後方、端数
  ]);
  const ends = [3 * count, 4 * count, 5 * count + 1];
  try {
    graphics.uniforms = { uFogDen: { value: 0.04 }, uCollT: { value: -100 }, uTime: { value: 0 }, uCut: { value: 1 } };
    graphics.camera = new THREE.PerspectiveCamera(90, 1, 0.05, 90);
    graphics.chunks = [
      { mesh, bounds, ends, box: new THREE.Box3(new THREE.Vector3(-30, -1, -20), new THREE.Vector3(56, 6, 4)), refs: [], seen: true },
    ];
    const check = (from, n) => {
      cullChunks();
      expect(mesh.visible).toBe(n > 0);
      expect(hudInfo.chunksDrawn).toBe(n);
      expect(mesh.geometry.drawRange).toEqual({ start: from * 6, count: n * 6 });
    };
    check(count, 3 * count);
    graphics.camera.rotation.y = Math.PI;
    check(5 * count, 1);
    graphics.uniforms.uCollT.value = -2;
    check(0, 5 * count + 1);
    graphics.uniforms.uTime.value = 1;
    check(5 * count, 1);
    graphics.camera.position.y = 5.8;
    graphics.camera.lookAt(0, 22, 0);
    cullChunks();
    expect(mesh.visible).toBe(false);
    expect(hudInfo.chunksDrawn).toBe(0);
    expect(mesh.geometry.drawRange.count).toBe(0);
  } finally {
    Object.assign(graphics, { camera, chunks, uniforms });
    hudInfo.chunksDrawn = chunksDrawn;
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});
