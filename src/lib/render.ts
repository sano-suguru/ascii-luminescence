// 描画の土台の処理。
// 文字の絵の表を作る buildAtlas、置いた文字の数を描画に渡す flushDyn、水面を作る makeWater、見える区切りだけを描く cullChunks。
// 描画の部品そのもの（描く画面・描画する部品・場面・カメラ・後処理・置いた文字と粒子の形と属性）を作って gfx に入れる initRenderer。
import { must, nth } from './array.ts';
import { G_DISC, RAMP_CH, RUNE_CHARS } from './glyphs.ts';
import { say } from './lang.ts';
import { dPos, packDyn, sCol, sPar, sPtCol, sPtGly, sPtPos } from './particles.ts';
import { sight, updateSight } from './sight.ts';
import { RUNE_FONT } from './runes.ts';
import { FADE_BACK, FADE_FINE, WATER_FS, WATER_VS } from './shaders.ts';
import { buf, cellData, DLC, DLP, FOOT, gfx, hudInfo, SHA, shadeN, SL, SLP, ui } from './state.ts';
import { fogCol, T } from './three.ts';
import type { Box3, BufferGeometry, Camera, ShaderMaterial, Vector3, WebGLRenderTarget, WebGLRenderer } from 'three';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CELL, CELL_ROWS, MH, MW, NCELL } from './world.ts';

// ---------------------------------------------------------------- glyph atlas
/** 文字の絵の表（16×7 の枡。1 から 6 段目は ASCII、7 段目はルーンの文字と、終わりの枡に塗りつぶした丸） */
export function buildAtlas(): InstanceType<typeof T.CanvasTexture> {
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
  for (let k = 0; k < RUNE_CHARS.length; k++) {
    const cx = (k + 0.5) * AC,
      cy = 6.5 * AC + AC * 0.02;
    x.fillText(nth(RUNE_CHARS, k), cx, cy);
    x.strokeText(nth(RUNE_CHARS, k), cx, cy);
  }
  x.beginPath();
  x.arc(((G_DISC % 16) + 0.5) * AC, (Math.floor(G_DISC / 16) + 0.5) * AC, AC * 0.47, 0, Math.PI * 2);
  x.fill();
  const tex = new T.CanvasTexture(c);
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.anisotropy = Math.min(8, must(gfx.renderer, '描画する部品').capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

/**
 * 形 geo を囲む球を、原点の点にしておく。three.js は、描く順番を決めるために球の中心を使い、無ければ全部の頂点から計算する。
 * 描く順番は renderOrder で決めていて（同じ番号の中は、場面に足した順）、見えるかどうかも自分で調べる（cullChunks）ので、計算は要らない
 */
export function noBounds(geo: BufferGeometry): void {
  geo.boundingSphere = new T.Sphere(new T.Vector3(), 0);
}

// ---------------------------------------------------------------- dynamic glyph billboards
/** 置いた文字の数（buf.dn）と、縮めた値を、描く形と属性に渡す */
export function flushDyn(): void {
  packDyn(buf.dn);
  must(gfx.dynGeo, '置いた文字の形').instanceCount = buf.dn;
  for (const [a, s] of [
    [must(gfx.aPos, '置いた文字の位置'), 3],
    [must(gfx.aCol, '置いた文字の色と大きさ'), 4],
    [must(gfx.aPar, '置いた文字の文字と向き'), 2],
  ] as const) {
    a.clearUpdateRanges();
    a.addUpdateRange(0, Math.max(1, buf.dn * s)); // 0 を渡すと、配列の全部を送ってしまう
    a.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- water
/** 水面を作って場面に足す（水面の絵 gfx.waterTex・gfx.waterLTex も作る） */
export function makeWater(): void {
  gfx.waterTex = new T.DataTexture(new Float32Array(NCELL * 4), MW, MH, T.RGBAFormat, T.FloatType);
  gfx.waterTex.magFilter = gfx.waterTex.minFilter = T.NearestFilter;
  gfx.waterLTex = new T.DataTexture(new Float32Array(NCELL * 4), MW, MH, T.RGBAFormat, T.FloatType);
  gfx.waterLTex.magFilter = gfx.waterLTex.minFilter = T.NearestFilter;
  const mat = new T.ShaderMaterial({
    uniforms: {
      uAtlas: must(gfx.U, '分け合う値').uAtlas,
      uTime: must(gfx.U, '分け合う値').uTime,
      uSL: must(gfx.U, '分け合う値').uSL,
      uDLP: must(gfx.U, '分け合う値').uDLP,
      uDLC: must(gfx.U, '分け合う値').uDLC,
      uFogDen: must(gfx.U, '分け合う値').uFogDen,
      uFogColor: must(gfx.U, '分け合う値').uFogColor,
      uPick: must(gfx.U, '分け合う値').uPick,
      uPickMask: must(gfx.U, '分け合う値').uPickMask,
      uDawn: must(gfx.U, '分け合う値').uDawn,
      uSLP: { value: SLP },
      uWater: { value: gfx.waterTex },
      uWaterL: { value: gfx.waterLTex },
    },
    vertexShader: WATER_VS,
    fragmentShader: WATER_FS,
    side: T.DoubleSide,
    // 文字の間を半透明に塗るので、混ぜて描く（ほかの文字より後に描く）。水面と同じ高さの物（床の目印など）に負けるように、奥行きをわずかに奥へずらす
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const geo = new T.PlaneGeometry(MW * CELL, MH * CELL);
  geo.rotateX(-Math.PI / 2);
  noBounds(geo);
  gfx.waterMesh = new T.Mesh(geo, mat);
  gfx.waterMesh.position.set((MW * CELL) / 2, 0.06, (MH * CELL) / 2);
  gfx.waterMesh.frustumCulled = false;
  must(gfx.scene, '場面').add(gfx.waterMesh);
}

// ---------------------------------------------------------------- culling
// 視野の錐体と、それを作る行列（作る時に乱数を引かない物なので、ここで作る）
const _frus = new T.Frustum(),
  _pm = new T.Matrix4();
/** 点 p から箱 b の一番近い所までの距離 */
const toBox = (b: Box3, p: Vector3): number => b.distanceToPoint(p);
/**
 * 区切りごとの文字を、霧で見えなくなる距離より近く、視野の中にあり、壁の向こうでない（src/lib/sight.ts）物だけ描く。遠い区切りでは、奥の層と細かい文字を省く
 * （描いた文字の数を hudInfo.chunksDrawn に数える）
 */
export function cullChunks(): void {
  gfx.camera.updateMatrixWorld();
  _pm.multiplyMatrices(gfx.camera.projectionMatrix, gfx.camera.matrixWorldInverse);
  _frus.setFromProjectionMatrix(_pm);
  const maxD = 2.4 / must(gfx.U, '分け合う値').uFogDen.value,
    n0 = sight.n;
  updateSight();
  if (sight.n !== n0) for (const c of gfx.chunks) c.seen = sight.all || c.refs.some((r) => sight.cells[r]);
  hudInfo.chunksDrawn = 0;
  for (const c of gfx.chunks) {
    const d = c.seen ? toBox(c.box, gfx.camera.position) : Infinity;
    c.mesh.visible = d < maxD && _frus.intersectsBox(c.box);
    if (!c.mesh.visible) continue;
    const cnt = c.ends[d < FADE_FINE ? 2 : d < FADE_BACK ? 1 : 0];
    c.mesh.geometry.setDrawRange(0, cnt * 6);
    c.mesh.visible = cnt > 0;
    hudInfo.chunksDrawn += cnt;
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
    across = new T.Vector2(1, 0),
    down = new T.Vector2(0, 1);
  if (!(quad instanceof T.FullScreenQuad)) throw new TypeError('UnrealBloomPass の _fsQuad が無い（three.js の版が変わった？）');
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
  gfx.canvas = document.getElementById('gl') as HTMLCanvasElement | null;
  try {
    gfx.renderer = new T.WebGLRenderer({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- 上で入れた #gl
      canvas: gfx.canvas as HTMLCanvasElement,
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
  gfx.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
  // 色は自分のシェーダーで仕上げる（最後の後処理が、明るさの曲線まで掛ける）ので、three.js には変換させない
  gfx.renderer.outputColorSpace = T.LinearSRGBColorSpace;
  gfx.renderer.setPixelRatio(gfx.pixelRatio);
  gfx.renderer.setSize(window.innerWidth, window.innerHeight, false);
  gfx.scene = new T.Scene();
  gfx.camera = new T.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 110);
  gfx.camera.rotation.order = 'YXZ';
  gfx.renderer.setClearColor(new T.Color(fogCol.x, fogCol.y, fogCol.z), 1);

  const rt = new T.WebGLRenderTarget(window.innerWidth * gfx.pixelRatio, window.innerHeight * gfx.pixelRatio, {
    type: T.HalfFloatType,
    samples: 4,
  });
  gfx.composer = new T.EffectComposer(gfx.renderer, rt);
  gfx.composer.setPixelRatio(gfx.pixelRatio);
  gfx.composer.setSize(window.innerWidth, window.innerHeight);
  // oxlint-disable-next-line typescript/consistent-type-assertions -- gfx.camera の TS の側の型は、TS が使う欄だけ（上で three.js のカメラを入れた）
  gfx.composer.addPass(new T.RenderPass(gfx.scene, gfx.camera as unknown as Camera));
  gfx.bloom = new T.UnrealBloomPass(new T.Vector2(window.innerWidth, window.innerHeight), 0.8, 0.55, 0.76);
  [gfx.bloom.renderTargetBright, ...gfx.bloom.renderTargetsHorizontal, ...gfx.bloom.renderTargetsVertical].forEach((t) => {
    if (t) t.texture.type = T.HalfFloatType;
  });
  // 重なって強くなったにじみを、色を保ったまま縮める（弱いにじみはそのまま）。縮めないと、近くで火花や術が重なった時に、画面の全体が灰色に浮き、
  // まわりの生き物と合図が読めなくなる
  gfx.bloom.compositeMaterial.fragmentShader = gfx.bloom.compositeMaterial.fragmentShader.replace(
    /}\s*$/,
    'vec3 b=gl_FragColor.rgb; float m=max(b.r,max(b.g,b.b)),o=max(0.0,m-0.1); gl_FragColor.rgb=b*((m-o+o/(1.0+4.0*o))/max(m,1e-4)); }',
  );
  gfx.bloom.render = glowPass(gfx.bloom);
  gfx.composer.addPass(gfx.bloom);
  const FinalShader = {
    uniforms: {
      tDiffuse: { value: null },
      tGlow: { value: null },
      uGlow: { value: 1 },
      uTime: { value: 0 },
      uRes: { value: new T.Vector2(1, 1) },
      uExposure: { value: 1.1 },
      uFade: { value: 1 },
      uHeat: { value: 0 },
      uSwim: { value: 0 },
      uHurt: { value: 0 },
      uHurtDir: { value: new T.Vector2(0, 0) },
      uSlow: { value: 0 },
      uTint: { value: new T.Vector3(1, 1, 1) },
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
  gfx.finalPass = new T.ShaderPass(FinalShader);
  // ShaderPass は値を写し取る時に、描いた絵（RenderTarget の texture）を空にするので、作った後に渡す
  must(gfx.finalPass.uniforms['tGlow']).value = must(gfx.bloom.renderTargetsHorizontal[0], 'にじみの絵').texture;
  gfx.composer.addPass(gfx.finalPass);

  // ---------------------------------------------------------------- shared uniforms
  gfx.cellTex = new T.DataTexture(cellData, MW, CELL_ROWS, T.RGBAFormat, T.UnsignedByteType);
  // oxlint-disable-next-line typescript/consistent-type-assertions -- gfx.cellTex の TS の側の型は、TS が使う欄だけ（上で three.js の絵を入れた）
  (gfx.cellTex as InstanceType<typeof T.DataTexture>).magFilter = T.LinearFilter;
  // oxlint-disable-next-line typescript/consistent-type-assertions -- gfx.cellTex の TS の側の型は、TS が使う欄だけ（上で three.js の絵を入れた）
  (gfx.cellTex as InstanceType<typeof T.DataTexture>).minFilter = T.LinearFilter;
  gfx.cellTex.needsUpdate = true;
  gfx.U = {
    uCell: { value: gfx.cellTex },
    uCollT: { value: -100 },
    uDawn: { value: new T.Vector2(-1, 1) },
    uDay: { value: new T.Vector4(0, 0, 0, 0) },
    uAtlas: { value: null },
    uTime: { value: 0 },
    uSL: { value: SL },
    uDLP: { value: DLP },
    uDLC: { value: DLC },
    uSh: { value: SHA },
    uShN: shadeN.sh,
    uFoot: { value: FOOT },
    uFootN: shadeN.foot,
    uCamP: { value: new T.Vector3() },
    uCutP: { value: new T.Vector3() },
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
  gfx.dynGeo = new T.InstancedBufferGeometry();
  {
    const pg = new T.PlaneGeometry(1, 1);
    gfx.dynGeo.index = pg.index;
    gfx.dynGeo.setAttribute('position', must(pg.attributes['position'], '板の形'));
    gfx.dynGeo.setAttribute('uv', must(pg.attributes['uv'], '板の形'));
  }
  gfx.aPos = new T.InstancedBufferAttribute(dPos, 3).setUsage(T.DynamicDrawUsage);
  gfx.aCol = new T.InstancedBufferAttribute(sCol, 4, true).setUsage(T.DynamicDrawUsage);
  gfx.aPar = new T.InstancedBufferAttribute(sPar, 2).setUsage(T.DynamicDrawUsage);
  gfx.dynGeo.setAttribute('iPos', gfx.aPos);
  gfx.dynGeo.setAttribute('iCol', gfx.aCol);
  gfx.dynGeo.setAttribute('iPar', gfx.aPar);
  gfx.dynGeo.instanceCount = 0;
  noBounds(gfx.dynGeo);

  // ---------------------------------------------------------------- particles
  gfx.ptGeo = new T.BufferGeometry();
  gfx.bpPos = new T.BufferAttribute(sPtPos, 3).setUsage(T.DynamicDrawUsage);
  gfx.bpCol = new T.BufferAttribute(sPtCol, 4, true).setUsage(T.DynamicDrawUsage);
  gfx.bpGly = new T.BufferAttribute(sPtGly, 1).setUsage(T.DynamicDrawUsage);
  gfx.ptGeo.setAttribute('position', gfx.bpPos);
  gfx.ptGeo.setAttribute('aCol', gfx.bpCol);
  gfx.ptGeo.setAttribute('aGlyph', gfx.bpGly);
  noBounds(gfx.ptGeo);

  return true;
}
