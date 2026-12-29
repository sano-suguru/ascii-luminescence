import { expect, it } from 'vitest';
import { quadIndex } from '../../src/lib/build.ts';
import { GLYPHS_PER_SECTION as count, GLYPH_SPARE, cullChunks } from '../../src/lib/render.ts';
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

function scene(n, behind, blocks, check) {
  const { camera, chunks, uniforms } = graphics,
    { chunksDrawn } = hudInfo;
  const index = new THREE.BufferAttribute(quadIndex(n, GLYPH_SPARE), 1);
  const bounds = new Float32Array(Math.ceil(n / count) * 6);
  for (let k = 0; k < bounds.length / 6; k++) {
    const z = behind(k) ? 6 : -6;
    bounds.set([-1, 0, z, 1, 1, z + 1], k * 6);
  }
  const group = Array.from({ length: blocks }, () => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry().setIndex(index));
    return {
      mesh,
      bounds,
      ends: [n, n, n],
      box: new THREE.Box3(new THREE.Vector3(-1, 0, -6), new THREE.Vector3(1, 1, 7)),
      refs: [],
      seen: true,
    };
  });
  try {
    graphics.uniforms = { uFogDen: { value: 0.04 }, uCollT: { value: -100 }, uTime: { value: 0 }, uCut: { value: 1 } };
    graphics.camera = new THREE.PerspectiveCamera(80, 1, 0.05, 90);
    graphics.chunks = group;
    cullChunks();
    check(
      index,
      group.map((c) => c.mesh.geometry),
    );
  } finally {
    Object.assign(graphics, { camera, chunks, uniforms });
    hudInfo.chunksDrawn = chunksDrawn;
    for (const c of group) {
      c.mesh.geometry.dispose();
      c.mesh.material.dispose();
    }
  }
}

it('見える区間を描画順に詰め、複数の区切りで頂点番号の共通の先頭を保つ。落下中は元の範囲を使う', () => {
  const n = count * 8 - 7,
    visible = count * 3 - 7;
  scene(
    n,
    (k) => k !== 0 && k !== 3 && k !== 7,
    2,
    (index, geometries) => {
      const base = quadIndex(n);
      const want = [...base.slice(0, 6 * count), ...base.slice(6 * count * 3, 6 * count * 4), ...base.slice(6 * count * 7)];
      expect(hudInfo.chunksDrawn).toBe(visible * 2);
      for (const [i, geo] of geometries.entries()) {
        const at = 6 * (n + i * visible);
        expect(geo.drawRange).toEqual({ start: at, count: 6 * visible });
        expect(index.array.slice(at, at + 6 * visible)).toEqual(Uint16Array.from(want));
      }
      expect(index.updateRanges).toEqual([{ start: n * 6, count: visible * 12 }]);
      expect(index.array.slice(0, n * 6)).toEqual(base);
      graphics.uniforms.uCollT.value = -2;
      cullChunks();
      for (const geo of geometries) expect(geo.drawRange).toEqual({ start: 0, count: 6 * n });
      graphics.camera.rotation.y = Math.PI;
      graphics.uniforms.uTime.value = 5;
      cullChunks();
      expect(hudInfo.chunksDrawn).toBe(2 * 6 * count);
      expect(index.array.slice(0, n * 6)).toEqual(base);
    },
  );
});

it('末尾に入り切らない時は元の範囲を保ち、32ビットの頂点番号のまま描く', () => {
  const n = 16385;
  scene(
    n,
    (k) => k % 2 === 1,
    1,
    (index, [geo]) => {
      expect(index.array).toBeInstanceOf(Uint32Array);
      expect(geo.drawRange).toEqual({ start: 0, count: 6 * n });
      expect(index.array[n * 6 - 2]).toBe(n * 4 - 1);
      expect(index.version).toBe(0);
    },
  );
});

it('32ビットの番号の下位16ビットが65535でも、最後の四角を含めて省く前と同じ頂点を使う', () => {
  const n = 16385;
  scene(
    n,
    (k) => k !== 0 && k !== Math.ceil(n / count) - 1,
    1,
    (index, [geo]) => {
      const { start, count: size } = geo.drawRange;
      expect(start).toBe(6 * n);
      expect(size).toBe((count + (n % count)) * 6);
      expect(index.array[start + size - 2]).toBe(n * 4 - 1);
      expect(index.array.slice(start, start + size)).toContain(65535);
    },
  );
});
