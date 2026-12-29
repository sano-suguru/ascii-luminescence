import { afterEach, it, expect, vi } from 'vitest';
import { buildWorld, rebuildWorld } from '../../src/lib/build.ts';
import { drawWebs } from '../../src/lib/fixtures.ts';
import { tickPhases } from '../../src/lib/loop.ts';
import { keyedRand, withVisualRand, withRandAt } from '../../src/lib/random.ts';
import { blaze, currentLocation, graphics, hudInfo, player, renderCounts, skipPhases } from '../../src/lib/state.ts';
import { THREE } from '../../src/lib/three.ts';
import { cellCenter } from '../../src/lib/world.ts';
import { gen, loadEnv } from './gen-places.ts';

afterEach(() => {
  skipPhases.clear();
  vi.unstubAllGlobals();
});

it('壁を組み立てない時も岩の天井は同じ高さになり、描画を戻すと同じ数の文字を描く', async () => {
  expect(tickPhases().has('static art')).toBe(true);
  const env = await loadEnv();
  graphics.scene = new THREE.Scene();
  graphics.staticMaterial = new THREE.ShaderMaterial();
  graphics.occlusionMaterial = new THREE.ShaderMaterial();
  graphics.chunks = [];
  const enter = () => {
    Object.assign(currentLocation, { depth: 4, branch: null, realm: null, inter: null });
    currentLocation.level = gen(env, 5, { depth: 4 }, 5).level;
    withRandAt(12350, buildWorld);
    return currentLocation.level;
  };
  const before = enter(),
    n = hudInfo.glyphCount;
  expect(n).toBeGreaterThan(0);
  expect(before.rooms.some((r) => r.cave && !r.noShell)).toBe(true);
  skipPhases.add('static art');
  const after = enter();
  expect(after.ceil).toEqual(before.ceil);
  expect(graphics.occlusionMesh).toBeNull();
  expect(graphics.scene.children).toHaveLength(0);
  expect(hudInfo.glyphCount).toBe(0);
  skipPhases.clear();
  rebuildWorld();
  expect(graphics.occlusionMesh).not.toBeNull();
  expect(hudInfo.glyphCount).toBe(n);
});

it('糸の文字を省いても触れた糸は震え、隣の巣は燃え落ちる', () => {
  const log = { innerHTML: '' };
  vi.stubGlobal('document', { getElementById: () => log });
  [player.x, player.z] = cellCenter(212);
  function play(skip) {
    const webs = [
      { i: 212, ax: 0, shake: 1 },
      { i: 213, ax: 1 },
    ];
    Object.assign(currentLocation, { level: { webs }, monsters: [], webBurnMsg: false });
    renderCounts.dynamicGlyphCount = 0;
    blaze.fire[213] = 1;
    withVisualRand(keyedRand('web', 1), () => drawWebs(1, skip));
    blaze.fire[213] = 0;
    return { webs, burned: currentLocation.webBurnMsg, glyphs: renderCounts.dynamicGlyphCount };
  }
  const normal = play(false),
    fast = play(true);
  expect(normal.glyphs).toBeGreaterThan(0);
  expect(fast.glyphs).toBe(0);
  expect(fast.webs).toEqual(normal.webs);
  expect(fast.webs[0].shake).toBeLessThan(1);
  expect(fast.webs[1].gone).toBe(true);
  expect(fast.burned).toBe(true);
});
