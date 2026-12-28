import { describe, expect, it } from 'vitest';
import { must } from '../../src/lib/array.ts';
import { buildWorld } from '../../src/lib/build.ts';
import { withRandAt } from '../../src/lib/random.ts';
import { graphics, currentLocation } from '../../src/lib/state.ts';
import { THREE } from '../../src/lib/three.ts';
import { caseOut } from './case-out.mjs';
import { gen, loadEnv, PLACES } from './gen-places.ts';

const DEPTHS = [1, 4, 6, 9, 13];
const hash = (h, arr) => {
  for (const b of new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h;
};
const fnv = (s) => hash(0x811c9dc5, new TextEncoder().encode(s)).toString(16);

describe('階の組み立て', () => {
  it('層ごとの階（5つ）の、置いた文字の値の指紋', async () => {
    const env = await loadEnv(),
      lines = [];
    graphics.scene = new THREE.Scene();
    graphics.staticMaterial = new THREE.ShaderMaterial();
    graphics.occlusionMaterial = new THREE.ShaderMaterial();
    graphics.chunks = [];
    for (const depth of DEPTHS) {
      const place = must(
        PLACES.find((p) => p.depth === depth && !p.branch && !p.realm && !p.inter),
        `深さ ${depth} の場所`,
      );
      currentLocation.level = gen(env, 5, place, 5).level;
      Object.assign(currentLocation, { depth, branch: null, realm: null, inter: null });
      withRandAt(12350, buildWorld);
      const of = {};
      let glyphs = 0;
      for (const c of graphics.chunks) {
        const count = c.mesh.geometry.attributes.position.count / 4;
        expect(count).toBe(c.ends[2]);
        glyphs += count;
        for (const [k, a] of Object.entries(c.mesh.geometry.attributes)) of[k] = hash(of[k] ?? 0x811c9dc5, a.array);
      }
      of.occ = hash(0x811c9dc5, must(graphics.occlusionMesh, '奥を隠す形').geometry.attributes.position.array);
      expect(glyphs).toBeGreaterThan(0);
      lines.push(`深さ${depth} 文字の数 ${glyphs}`);
      for (const k of Object.keys(of).sort()) lines.push(`深さ${depth} ${k} ${of[k].toString(16)}`);
    }
    const all = lines.join('\n');
    caseOut('world', all);
    expect([fnv(all), all.length]).toEqual(['871f52e3', 833]);
  }, 60000);
});
