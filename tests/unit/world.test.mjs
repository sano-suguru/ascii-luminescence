// 階を文字の世界に組み立てる処理（src/lib/build.ts の buildWorld と、灯りを選ぶ src/lib/light.ts）の指紋。
// 層ごとに1つの階を組み立て、区切りごとの頂点の値（置き方・文字・色・灯りの番号と重みなど）を、値の種類ごとに指紋にする
// （書き出しの行が値の種類ごとなので、node tools/case-diff.mjs で、どの値が変わったかが分かる）。
import { describe, expect, it } from 'vitest';
import { must } from '../../src/lib/array.ts';
import { buildWorld } from '../../src/lib/build.ts';
import { withRandAt } from '../../src/lib/random.ts';
import { gfx, here } from '../../src/lib/state.ts';
import { T } from '../../src/lib/three.ts';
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
    gfx.scene = new T.Scene();
    gfx.staticMat = new T.ShaderMaterial();
    gfx.occMat = new T.ShaderMaterial();
    gfx.chunks = [];
    for (const depth of DEPTHS) {
      const place = must(
        PLACES.find((p) => p.depth === depth && !p.branch && !p.realm && !p.inter),
        `深さ ${depth} の場所`,
      );
      here.D = gen(env, 5, place, 5).level;
      Object.assign(here, { depth, branch: null, realm: null, inter: null });
      withRandAt(12350, buildWorld);
      const of = {};
      let glyphs = 0;
      for (const c of gfx.chunks) {
        glyphs += c.count;
        for (const [k, a] of Object.entries(c.mesh.geometry.attributes)) of[k] = hash(of[k] ?? 0x811c9dc5, a.array);
      }
      of.occ = hash(0x811c9dc5, must(gfx.occMesh, '奥を隠す形').geometry.attributes.position.array);
      lines.push(`深さ${depth} 文字の数 ${glyphs}`);
      for (const k of Object.keys(of).sort()) lines.push(`深さ${depth} ${k} ${of[k].toString(16)}`);
    }
    const all = lines.join('\n');
    caseOut('world', all);
    expect([fnv(all), all.length]).toEqual(['3f75f7a3', 1161]);
  }, 60000);
});
