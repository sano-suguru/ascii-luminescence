import { must, nth } from './array.ts';
import type { Chunk } from './state.ts';
import { ATLAS_RUNES, G_DISC, glyphIndex, RAMP_CH } from './glyphs.ts';
import { say } from './lang.ts';
import {
  glyphPositions,
  packDynamicGlyphs,
  packedGlyphColors,
  packedGlyphParams,
  packedPointColors,
  packedPointGlyphs,
  packedPointPositions,
} from './particles.ts';
import { sight, updateSight } from './sight.ts';
import { RUNE_FONT } from './runes.ts';
import { FADE_BACK, FADE_FINE, WATER_FS, WATER_VS } from './shaders.ts';
import {
  renderCounts,
  cellData,
  dynamicLightColors,
  dynamicLightPositions,
  footShadowData,
  graphics,
  hudInfo,
  bodyShadowData,
  shadowCounts,
  staticLightColors,
  staticLightPositions,
  ui,
} from './state.ts';
import { fogCol, THREE } from './three.ts';
import type { Box3, BufferGeometry, Camera, ShaderMaterial, Vector3, WebGLRenderTarget, WebGLRenderer } from 'three';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CELL, CELL_ROWS, MAP_HEIGHT, MAP_WIDTH, CELL_COUNT } from './world.ts';

// ---------------------------------------------------------------- glyph atlas
/** 文字の絵の表（16×7 の枡。ASCII 95 字、ルーン 16 字、塗りつぶした丸） */
export function buildAtlas(): InstanceType<typeof THREE.CanvasTexture> {
  const AC = 128,
    c = document.createElement('canvas');
  c.width = 16 * AC;
  c.height = 7 * AC;
  const x = must(c.getContext('2d'), '文字の絵の表の描き手');
  x.fillStyle = '#fff';
  x.strokeStyle = '#fff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = `800 ${Math.round(AC * 0.74)}px "JetBrains Mono","DejaVu Sans Mono",Menlo,Consolas,monospace`;
  x.lineWidth = AC * 0.03;
  x.lineJoin = 'round';
  for (let i = 1; i < 95; i++) {
    const ch = String.fromCharCode(32 + i),
      cx = ((i % 16) + 0.5) * AC,
      cy = (Math.floor(i / 16) + 0.5) * AC + AC * 0.03;
    x.fillText(ch, cx, cy);
    x.strokeText(ch, cx, cy);
  }
  x.font = `500 ${Math.round(AC * 0.8)}px ${RUNE_FONT}`;
  x.lineWidth = AC * 0.035;
  for (const ch of ATLAS_RUNES) {
    const i = glyphIndex(ch),
      cx = ((i % 16) + 0.5) * AC,
      cy = (Math.floor(i / 16) + 0.52) * AC;
    x.fillText(ch, cx, cy);
    x.strokeText(ch, cx, cy);
  }
  x.beginPath();
  x.arc(((G_DISC % 16) + 0.5) * AC, (Math.floor(G_DISC / 16) + 0.5) * AC, AC * 0.47, 0, Math.PI * 2);
  x.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, must(graphics.renderer, '描画する部品').capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

/**
 * 形 geo を囲む球を、原点の点にしておく。three.js は、描く順番を決めるために球の中心を使い、無ければ全部の頂点から計算する。
 * 描く順番は renderOrder で決めていて（同じ番号の中は、場面に足した順）、見えるかどうかも自分で調べる（cullChunks）ので、計算は要らない
 */
export function noBounds(geo: BufferGeometry): void {
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0);
}

// ---------------------------------------------------------------- dynamic glyph billboards
/** 置いた文字の数（renderCounts.dynamicGlyphCount）と、縮めた値を、描く形と属性に渡す */
export function flushDyn(): void {
  packDynamicGlyphs(renderCounts.dynamicGlyphCount);
  must(graphics.dynamicGlyphGeometry, '置いた文字の形').instanceCount = renderCounts.dynamicGlyphCount;
  for (const [a, s] of [
    [must(graphics.glyphPositionAttribute, '置いた文字の位置'), 3],
    [must(graphics.glyphColorAttribute, '置いた文字の色と大きさ'), 4],
    [must(graphics.glyphParamsAttribute, '置いた文字の文字と向き'), 2],
  ] as const) {
    a.clearUpdateRanges();
    a.addUpdateRange(0, Math.max(1, renderCounts.dynamicGlyphCount * s)); // 0 を渡すと、配列の全部を送ってしまう
    a.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- water
export function makeWater(): void {
  graphics.waterTexture = new THREE.DataTexture(new Float32Array(CELL_COUNT * 4), MAP_WIDTH, MAP_HEIGHT, THREE.RGBAFormat, THREE.FloatType);
  graphics.waterTexture.magFilter = graphics.waterTexture.minFilter = THREE.NearestFilter;
  graphics.waterLightTexture = new THREE.DataTexture(
    new Float32Array(CELL_COUNT * 4),
    MAP_WIDTH,
    MAP_HEIGHT,
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  graphics.waterLightTexture.magFilter = graphics.waterLightTexture.minFilter = THREE.NearestFilter;
  const uniforms = must(graphics.uniforms, '分け合う値');
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: uniforms.uAtlas,
      uTime: uniforms.uTime,
      uSL: uniforms.uSL,
      uDLP: uniforms.uDLP,
      uDLC: uniforms.uDLC,
      uFogDen: uniforms.uFogDen,
      uFogColor: uniforms.uFogColor,
      uPick: uniforms.uPick,
      uPickMask: uniforms.uPickMask,
      uDawn: uniforms.uDawn,
      uSLP: { value: staticLightPositions },
      uWater: { value: graphics.waterTexture },
      uWaterL: { value: graphics.waterLightTexture },
    },
    vertexShader: WATER_VS,
    fragmentShader: WATER_FS,
    side: THREE.DoubleSide,
    // 文字の間を半透明に塗るので、混ぜて描く（ほかの文字より後に描く）。水面と同じ高さの物（床の目印など）に負けるように、奥行きをわずかに奥へずらす
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const geo = new THREE.PlaneGeometry(MAP_WIDTH * CELL, MAP_HEIGHT * CELL);
  geo.rotateX(-Math.PI / 2);
  noBounds(geo);
  graphics.waterMesh = new THREE.Mesh(geo, mat);
  graphics.waterMesh.position.set((MAP_WIDTH * CELL) / 2, 0.06, (MAP_HEIGHT * CELL) / 2);
  graphics.waterMesh.frustumCulled = false;
  must(graphics.scene, '場面').add(graphics.waterMesh);
}

// ---------------------------------------------------------------- culling
// 視野の錐体と、それを作る行列（作る時に乱数を引かない物なので、ここで作る）
const _frus = new THREE.Frustum(),
  _pm = new THREE.Matrix4(),
  section = new THREE.Box3();
export const GLYPHS_PER_SECTION = 24;

// 描画順を崩さず、1 回で送る範囲の両端から、画面外か既に縮んで消えた文字をまとめて除く。
function outside(c: Chunk, part: number, eye: Vector3): boolean {
  const i = part * 6;
  section.min.fromArray(c.bounds, i);
  section.max.fromArray(c.bounds, i + 3);
  if (!_frus.intersectsBox(section)) return true;
  const first = part * GLYPHS_PER_SECTION;
  if (first < c.ends[0]) return false;
  return section.distanceToPoint(eye) >= (first >= c.ends[1] ? FADE_FINE : FADE_BACK);
}
// 共通の頂点番号の後ろに、今回の視野に残った四角の番号を詰める領域。16ビットなら48 KiB。
// 入りきらない時と、省ける数が少ない時は、元の連続した範囲をそのまま使う。
export const GLYPH_SPARE = 4096;
const visibleRanges: number[] = [];

/** 両端は視野に入っている。中にある、画面の外のまとまりを飛ばしても、描画順は保つ。 */
function interior(c: Chunk, start: number, end: number, eye: Vector3): number {
  visibleRanges.length = 0;
  let from = start,
    count = 0;
  for (let i = start + GLYPHS_PER_SECTION; i + GLYPHS_PER_SECTION < end; i += GLYPHS_PER_SECTION) {
    if (!outside(c, i / GLYPHS_PER_SECTION, eye)) continue;
    if (from < i) {
      visibleRanges.push(from, i);
      count += i - from;
    }
    from = i + GLYPHS_PER_SECTION;
  }
  visibleRanges.push(from, end);
  return count + end - from;
}

/** 点 p から箱 b の一番近い所までの距離 */
const toBox = (b: Box3, p: Vector3): number => b.distanceToPoint(p);
/**
 * 区切りごとの文字を、霧で見えなくなる距離より近く、視野の中にあり、壁の向こうでない物だけ描く。遠い区切りでは、奥の層と細かい文字を省く
 * （描いた文字の数を hudInfo.chunksDrawn に数える）
 */
export function cullChunks(): void {
  graphics.camera.updateMatrixWorld();
  _pm.multiplyMatrices(graphics.camera.projectionMatrix, graphics.camera.matrixWorldInverse);
  _frus.setFromProjectionMatrix(_pm);
  const uniforms = must(graphics.uniforms, '分け合う値'),
    maxD = 2.4 / uniforms.uFogDen.value,
    falling = uniforms.uTime.value - uniforms.uCollT.value <= 2.5,
    n0 = sight.n;
  updateSight();
  if (sight.n !== n0) for (const c of graphics.chunks) c.seen = sight.all || c.refs.some((r) => sight.cells[r]);
  hudInfo.chunksDrawn = 0;
  const indices = graphics.chunks[0]?.mesh.geometry.index;
  const tail = indices ? indices.count - 6 * GLYPH_SPARE : 0;
  let cursor = tail;
  for (const c of graphics.chunks) {
    const d = c.seen ? toBox(c.box, graphics.camera.position) : Infinity;
    c.mesh.visible = d < maxD && _frus.intersectsBox(c.box);
    if (!c.mesh.visible) continue;
    let end = c.ends[d < FADE_FINE ? 2 : d < FADE_BACK ? 1 : 0],
      start = 0;
    // 落ちる床は組み立てた時の箱の外へ動く。
    if (!falling && end > GLYPHS_PER_SECTION) {
      let first = 0,
        last = Math.ceil(end / GLYPHS_PER_SECTION) - 1;
      while (first <= last && outside(c, first, graphics.camera.position)) first++;
      while (last >= first && outside(c, last, graphics.camera.position)) last--;
      start = Math.min(end, first * GLYPHS_PER_SECTION);
      end = Math.min(end, (last + 1) * GLYPHS_PER_SECTION);
      if (indices && cursor < indices.count && end - start >= 6 * GLYPHS_PER_SECTION) {
        const count = interior(c, start, end, graphics.camera.position);
        // 部分転送の手間に見合うように、4組以上、かつ全体の2割以上が消える時に限る。
        if (end - start - count >= 4 * GLYPHS_PER_SECTION && count <= (end - start) * 0.8 && cursor + 6 * count <= indices.count) {
          start = cursor / 6;
          for (let i = 0; i < visibleRanges.length; i += 2) {
            const a = nth(visibleRanges, i) * 6,
              b = nth(visibleRanges, i + 1) * 6;
            indices.array.copyWithin(cursor, a, b);
            cursor += b - a;
          }
          end = cursor / 6;
        }
      }
    }
    c.mesh.geometry.setDrawRange(start * 6, (end - start) * 6);
    c.mesh.visible = end > start;
    hudInfo.chunksDrawn += end - start;
  }
  if (indices && cursor > tail) {
    indices.clearUpdateRanges();
    indices.addUpdateRange(tail, cursor - tail);
    indices.needsUpdate = true;
  }
}

/**
 * 光のにじみ（UnrealBloomPass）の描き方：明るい所を抜き出し、ぼかして重ねた絵（renderTargetsHorizontal の1枚目）を作る所まで。元の画面には足さない
 * （元の画面は1画素に4つの点を持つので、画面の全体に足すと、塗る手間と縮める手間がもう一度かかる。最後の後処理が tGlow で読んで足す）
 */
function glowPass(b: UnrealBloomPass): UnrealBloomPass['render'] {
  // 画面いっぱいの板は、部品が持っている物を使う（three.js の物を新しく作ると乱数を引き、テスト用モードの後の並びがずれる）
  const quad: unknown = Reflect.get(b, '_fsQuad'),
    first = must(b.renderTargetsHorizontal[0], 'にじみの絵'),
    across = new THREE.Vector2(1, 0),
    down = new THREE.Vector2(0, 1);
  if (!(quad instanceof THREE.FullScreenQuad)) throw new TypeError('UnrealBloomPass の _fsQuad が無い（three.js の版が変わった？）');
  const draw = (r: WebGLRenderer, m: ShaderMaterial, to: WebGLRenderTarget): void => {
    quad.material = m;
    r.setRenderTarget(to);
    quad.render(r);
  };
  const set = (m: ShaderMaterial, k: string, v: unknown): void => {
    must(m.uniforms[k], k).value = v;
  };
  return (r, _to, from) => {
    const auto = r.autoClear;
    r.autoClear = false; // どの絵も全部の画素を塗るので、消さない
    set(b.materialHighPassFilter, 'tDiffuse', from.texture);
    set(b.materialHighPassFilter, 'luminosityThreshold', b.threshold);
    draw(r, b.materialHighPassFilter, b.renderTargetBright);
    let src = b.renderTargetBright;
    b.separableBlurMaterials.forEach((m, i) => {
      const h = nth(b.renderTargetsHorizontal, i),
        v = nth(b.renderTargetsVertical, i);
      set(m, 'colorTexture', src.texture);
      set(m, 'direction', across);
      draw(r, m, h);
      set(m, 'colorTexture', h.texture);
      set(m, 'direction', down);
      draw(r, m, v);
      src = v;
    });
    set(b.compositeMaterial, 'bloomStrength', b.strength);
    set(b.compositeMaterial, 'bloomRadius', b.radius);
    draw(r, b.compositeMaterial, first);
    r.autoClear = auto;
  };
}
/**
 * 描画の部品を作る（描く画面・描画する部品・場面・カメラ・後処理と光のにじみ・マスの絵・分け合う値・置いた文字と粒子の形）。どれも作る時に乱数を引くので、
 * テスト用モードの入れ替えの後に呼ぶ。WebGL を作れなかった時は、わけを出して false を返す（呼ぶ所が、ゲームの用意をそこでやめる）
 */
export function initRenderer(): boolean {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- 描く画面 #gl は index.html の canvas
  graphics.canvas = document.getElementById('gl') as HTMLCanvasElement | null;
  try {
    graphics.renderer = new THREE.WebGLRenderer({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- 上で入れた #gl
      canvas: graphics.canvas as HTMLCanvasElement,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
  } catch (e) {
    must(ui.errEl, 'エラーを出す所 #err').textContent = say(
      'WebG Lを初期化できませんでした。ハードウェアアクセラレーションを有効にしてください。',
    ).replace('WebG L', 'WebGL');
    return false;
  }
  graphics.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
  // 色は自分のシェーダーで仕上げる（最後の後処理が、明るさの曲線まで掛ける）ので、three.js には変換させない
  graphics.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  graphics.renderer.setPixelRatio(graphics.pixelRatio);
  graphics.renderer.setSize(window.innerWidth, window.innerHeight, false);
  graphics.scene = new THREE.Scene();
  graphics.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 110);
  graphics.camera.rotation.order = 'YXZ';
  graphics.renderer.setClearColor(new THREE.Color(fogCol.x, fogCol.y, fogCol.z), 1);

  const rt = new THREE.WebGLRenderTarget(window.innerWidth * graphics.pixelRatio, window.innerHeight * graphics.pixelRatio, {
    type: THREE.HalfFloatType,
    samples: 4,
  });
  graphics.composer = new THREE.EffectComposer(graphics.renderer, rt);
  graphics.composer.setPixelRatio(graphics.pixelRatio);
  graphics.composer.setSize(window.innerWidth, window.innerHeight);
  // oxlint-disable-next-line typescript/consistent-type-assertions -- graphics.camera の TS の側の型は、TS が使う欄だけ（上で three.js のカメラを入れた）
  graphics.composer.addPass(new THREE.RenderPass(graphics.scene, graphics.camera as unknown as Camera));
  graphics.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.8, 0.55, 0.76);
  [graphics.bloom.renderTargetBright, ...graphics.bloom.renderTargetsHorizontal, ...graphics.bloom.renderTargetsVertical].forEach((t) => {
    if (t) t.texture.type = THREE.HalfFloatType;
  });
  // 重なって強くなったにじみを、色を保ったまま縮める（弱いにじみはそのまま）。縮めないと、近くで火花や術が重なった時に、画面の全体が灰色に浮き、
  // まわりの生き物と合図が読めなくなる
  graphics.bloom.compositeMaterial.fragmentShader = graphics.bloom.compositeMaterial.fragmentShader.replace(
    /}\s*$/,
    'vec3 b=gl_FragColor.rgb; float m=max(b.r,max(b.g,b.b)),o=max(0.0,m-0.1); gl_FragColor.rgb=b*((m-o+o/(1.0+4.0*o))/max(m,1e-4)); }',
  );
  graphics.bloom.render = glowPass(graphics.bloom);
  graphics.composer.addPass(graphics.bloom);
  const FinalShader = {
    uniforms: {
      tDiffuse: { value: null },
      tGlow: { value: null },
      uGlow: { value: 1 },
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uExposure: { value: 1.1 },
      uFade: { value: 1 },
      uHeat: { value: 0 },
      uSwim: { value: 0 },
      uHurt: { value: 0 },
      uHurtDir: { value: new THREE.Vector2(0, 0) },
      uSlow: { value: 0 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
    uniform sampler2D tDiffuse; uniform sampler2D tGlow; uniform float uGlow; uniform float uTime; uniform vec2 uRes; uniform float uExposure; uniform float uFade; uniform float uHeat; uniform float uSwim; uniform float uHurt; uniform vec2 uHurtDir; uniform float uSlow; uniform vec3 uTint;
    varying vec2 vUv;
    float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
    void main(){
      vec2 uv0=vUv+vec2((sin(vUv.y*90.0+uTime*5.0)+sin(vUv.y*53.0-uTime*3.7))*0.0011*uHeat*(1.0-vUv.y),0.0);
      uv0.x+=sin(vUv.y*38.0+uTime*2.2)*0.0016*uSwim;
      vec2 c=uv0-0.5; float r2=dot(c,c);
      vec2 off=c*(0.0008+r2*0.0045);
      vec3 col=vec3(texture2D(tDiffuse,uv0+off).r,texture2D(tDiffuse,uv0).g,texture2D(tDiffuse,uv0-off).b)+texture2D(tGlow,uv0).rgb*uGlow;
      col*=uExposure;
      float mx=max(col.r,max(col.g,col.b)); col*=mix(1.0,1.6/max(mx,1.6),0.75); // keep the hue of the brightest glyphs
      col=aces(col);
      col=mix(col,col*vec3(0.5,0.75,1.0)+vec3(0.0,0.015,0.04),uSwim*(0.25+0.6*smoothstep(0.6,0.3,vUv.y)));
      col=pow(col,vec3(0.4545));
      col+=vec3(0.010,0.005,0.026)*(1.0-col);
      float lum=dot(col,vec3(0.299,0.587,0.114)); col=mix(col,vec3(lum)*vec3(0.9,0.94,1.06),0.32*uSlow);
      col+=uTint*0.09*uSlow*smoothstep(0.08,0.5,r2);
      float vig=1.0-smoothstep(0.16,0.75,r2*1.3);
      col*=mix(0.32-0.12*uSlow,1.0,vig);
      col+=(hash(vUv*uRes+fract(uTime*7.31)*91.7)-0.5)*0.022;
      float hd=length(uHurtDir),side=dot(normalize(c+vec2(1e-5)),uHurtDir/max(hd,1e-3));
      float edge=smoothstep(0.03,0.3,max(abs(c.x),abs(c.y))*max(abs(c.x),abs(c.y)));
      float hurt=mix(0.25+0.75*smoothstep(0.05,0.45,r2),0.12+1.9*edge*smoothstep(0.25,0.95,side),hd);
      col=mix(col,col*vec3(1.0,0.35,0.3)+vec3(0.18+0.55*hd*edge,0.0,0.0),clamp(clamp(uHurt,0.0,1.0)*hurt,0.0,1.0));
      gl_FragColor=vec4(col*uFade,1.0);
    }`,
  };
  graphics.finalPass = new THREE.ShaderPass(FinalShader);
  // ShaderPass は値を写し取る時に、描いた絵（RenderTarget の texture）を空にするので、作った後に渡す
  must(graphics.finalPass.uniforms['tGlow']).value = must(graphics.bloom.renderTargetsHorizontal[0], 'にじみの絵').texture;
  graphics.composer.addPass(graphics.finalPass);

  // ---------------------------------------------------------------- shared uniforms
  graphics.cellTexture = new THREE.DataTexture(cellData, MAP_WIDTH, CELL_ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
  // oxlint-disable-next-line typescript/consistent-type-assertions -- graphics.cellTexture の TS の側の型は、TS が使う欄だけ（上で three.js の絵を入れた）
  (graphics.cellTexture as InstanceType<typeof THREE.DataTexture>).magFilter = THREE.LinearFilter;
  // oxlint-disable-next-line typescript/consistent-type-assertions -- graphics.cellTexture の TS の側の型は、TS が使う欄だけ（上で three.js の絵を入れた）
  (graphics.cellTexture as InstanceType<typeof THREE.DataTexture>).minFilter = THREE.LinearFilter;
  graphics.cellTexture.needsUpdate = true;
  graphics.uniforms = {
    uCell: { value: graphics.cellTexture },
    uCollT: { value: -100 },
    uDawn: { value: new THREE.Vector2(-1, 1) },
    uDay: { value: new THREE.Vector4(0, 0, 0, 0) },
    uAtlas: { value: null },
    uTime: { value: 0 },
    uSL: { value: staticLightColors },
    uDLP: { value: dynamicLightPositions },
    uDLC: { value: dynamicLightColors },
    uSh: { value: bodyShadowData },
    uShN: shadowCounts.sh,
    uFoot: { value: footShadowData },
    uFootN: shadowCounts.foot,
    uCamP: { value: new THREE.Vector3() },
    uCutP: { value: new THREE.Vector3() },
    uCut: { value: 0 },
    uFogDen: { value: 0.05 },
    uFogColor: { value: fogCol },
    uScale: { value: 600 },
    // oxlint-disable-next-line typescript/no-misused-spread -- 明るさの文字は ASCII
    uRamp: { value: new Float32Array([...RAMP_CH].map((c) => c.charCodeAt(0) - 32)) },
    uAmb: { value: 1 },
    uPick: { value: 0 },
    uPickMask: { value: null },
  };

  // ---------------------------------------------------------------- dynamic glyph billboards
  graphics.dynamicGlyphGeometry = new THREE.InstancedBufferGeometry();
  {
    const pg = new THREE.PlaneGeometry(1, 1);
    graphics.dynamicGlyphGeometry.index = pg.index;
    graphics.dynamicGlyphGeometry.setAttribute('position', must(pg.attributes['position'], '板の形'));
    graphics.dynamicGlyphGeometry.setAttribute('uv', must(pg.attributes['uv'], '板の形'));
  }
  graphics.glyphPositionAttribute = new THREE.InstancedBufferAttribute(glyphPositions, 3).setUsage(THREE.DynamicDrawUsage);
  graphics.glyphColorAttribute = new THREE.InstancedBufferAttribute(packedGlyphColors, 4, true).setUsage(THREE.DynamicDrawUsage);
  graphics.glyphParamsAttribute = new THREE.InstancedBufferAttribute(packedGlyphParams, 2).setUsage(THREE.DynamicDrawUsage);
  graphics.dynamicGlyphGeometry.setAttribute('iPos', graphics.glyphPositionAttribute);
  graphics.dynamicGlyphGeometry.setAttribute('iCol', graphics.glyphColorAttribute);
  graphics.dynamicGlyphGeometry.setAttribute('iPar', graphics.glyphParamsAttribute);
  graphics.dynamicGlyphGeometry.instanceCount = 0;
  noBounds(graphics.dynamicGlyphGeometry);

  // ---------------------------------------------------------------- particles
  graphics.pointGeometry = new THREE.BufferGeometry();
  graphics.pointPositionAttribute = new THREE.BufferAttribute(packedPointPositions, 3).setUsage(THREE.DynamicDrawUsage);
  graphics.pointColorAttribute = new THREE.BufferAttribute(packedPointColors, 4, true).setUsage(THREE.DynamicDrawUsage);
  graphics.pointGlyphAttribute = new THREE.BufferAttribute(packedPointGlyphs, 1).setUsage(THREE.DynamicDrawUsage);
  graphics.pointGeometry.setAttribute('position', graphics.pointPositionAttribute);
  graphics.pointGeometry.setAttribute('aCol', graphics.pointColorAttribute);
  graphics.pointGeometry.setAttribute('aGlyph', graphics.pointGlyphAttribute);
  noBounds(graphics.pointGeometry);

  return true;
}
