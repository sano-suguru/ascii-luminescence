import { must } from './array.ts';
import { sndPrep } from './audio.ts';
import { autoGuard, initAuto } from './auto.ts';
import { addLooks } from './bodies/build.ts';
import { dbg, dbgUrl, initDbg } from './debug.ts';
import { addDummyKinds } from './gallery.ts';
import { initInput, initPointer } from './input.ts';
import { initIntro, redrawIntroLater } from './intro.ts';
import { newLevel } from './levels.ts';
import { renderLog } from './log.ts';
import { loadLookset } from './lookset.ts';
import { settleEchoes } from './echo.ts';
import { initOnline, loadWorld } from './online.ts';
import { weekOf } from './wire.ts';
import { loadPadset } from './padset.ts';
import { applySize, frame } from './loop.ts';
import { initLost } from './lost.ts';
import { sizeMap } from './minimap.ts';
import { loadLang } from './lang.ts';
import { applyText, loadText } from './textsize.ts';
import { summon } from './monsters.ts';
import { buildAtlas, initRenderer, makeWater } from './render.ts';
import { loadSet } from './save.ts';
import { loadSndLevel } from './screens.ts';
import { loadCalm } from './calm.ts';
import { SHAFT_FS, SHAFT_VS } from './shafts.ts';
import { DYN_VS, GLYPH_FS, PT_FS, PT_VS, STATIC_VS } from './shaders.ts';
import { adventure, clock, graphics, onlineState, saved, TEST, ui } from './state.ts';
import { initTestApi } from './testapi.ts';
import { installTestMode } from './testmode.ts';
import { buildLogo } from './title.ts';
import { THREE } from './three.ts';

async function init(): Promise<void> {
  try {
    if (document.fonts && document.fonts.load)
      await Promise.race([
        Promise.all([
          document.fonts.load('800 96px "JetBrains Mono"'),
          document.fonts.load('500 96px "Noto Sans Runic"', 'ᚦᛏᛜᛞᚲᛁᛊᚾᚱᚺ'),
          document.fonts.load('400 14px "BIZ UDGothic"', '←→！：？［］'),
        ]),
        new Promise<void>((r) => (TEST ? must(clock.testClock, 'テスト用モードの時計').realTimeout : setTimeout)(r, 2500)),
      ]);
  } catch (e) {}
  const uniforms = must(graphics.uniforms, '分け合う値');
  uniforms.uAtlas.value = buildAtlas();
  graphics.staticMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: uniforms.uAtlas,
      uTime: uniforms.uTime,
      uSL: uniforms.uSL,
      uDLP: uniforms.uDLP,
      uDLC: uniforms.uDLC,
      uSh: uniforms.uSh,
      uShN: uniforms.uShN,
      uFoot: uniforms.uFoot,
      uFootN: uniforms.uFootN,
      uFogDen: uniforms.uFogDen,
      uFogColor: uniforms.uFogColor,
      uRamp: uniforms.uRamp,
      uAmb: uniforms.uAmb,
      uCell: uniforms.uCell,
      uCollT: uniforms.uCollT,
      uDawn: uniforms.uDawn,
      uDay: uniforms.uDay,
      uCamP: uniforms.uCamP,
      uCutP: uniforms.uCutP,
      uCut: uniforms.uCut,
      uPick: uniforms.uPick,
      uPickMask: uniforms.uPickMask,
    },
    vertexShader: STATIC_VS,
    fragmentShader: GLYPH_FS,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
  });
  graphics.dynamicGlyphMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: uniforms.uAtlas,
      uDawn: uniforms.uDawn,
      uFogDen: uniforms.uFogDen,
      uFogColor: uniforms.uFogColor,
      uPick: uniforms.uPick,
      uPickMask: uniforms.uPickMask,
    },
    vertexShader: DYN_VS,
    fragmentShader: GLYPH_FS,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
  });
  graphics.pointMaterial = new THREE.ShaderMaterial({
    uniforms: { uAtlas: uniforms.uAtlas, uScale: uniforms.uScale, uFogDen: uniforms.uFogDen },
    vertexShader: PT_VS,
    fragmentShader: PT_FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shaftMaterial = new THREE.ShaderMaterial({
    uniforms: { uFogDen: uniforms.uFogDen, uDawn: uniforms.uDawn, uPick: uniforms.uPick },
    vertexShader: SHAFT_VS,
    fragmentShader: SHAFT_FS,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    forceSinglePass: true,
  });
  // three.js は識別子を作る時に乱数を引く。階のたびには作らず、板の中身だけを取り替える。
  const shafts = new THREE.Mesh(new THREE.BufferGeometry(), shaftMaterial);
  shafts.frustumCulled = false;
  shafts.renderOrder = 4;
  shafts.visible = false;
  graphics.shafts = shafts;
  must(graphics.scene).add(shafts);
  graphics.occlusionMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uCamP: uniforms.uCamP,
      uCutP: uniforms.uCutP,
      uCut: uniforms.uCut,
      uFogColor: uniforms.uFogColor,
      uFogDen: uniforms.uFogDen,
      uPick: uniforms.uPick,
    },
    side: THREE.DoubleSide,
    vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uCamP; uniform vec3 uCutP; uniform float uCut; varying vec3 vW;
      uniform vec3 uFogColor; uniform float uFogDen; uniform float uPick;
      void main(){
        if(uCut>0.5){ vec3 seg=uCutP-uCamP; float L2=max(dot(seg,seg),1e-4); float tc=clamp(dot(vW-uCamP,seg)/L2,0.0,1.0); if(tc<0.97&&length(vW-(uCamP+seg*tc))<mix(2.6,0.9,tc)+0.15) discard; }
        float d=distance(cameraPosition,vW)*uFogDen;
        float haze=smoothstep(0.05,1.1,d)*(0.7+1.2/(1.0+0.3*abs(vW.y-1.0)));
        gl_FragColor=vec4(uPick>0.5?vec3(0.0):uFogColor*(0.09+haze),1.0);
      }`,
  });
  makeWater();
  const dynMesh = new THREE.Mesh(must(graphics.dynamicGlyphGeometry, '置いた文字の形'), graphics.dynamicGlyphMaterial);
  dynMesh.frustumCulled = false;
  dynMesh.renderOrder = 1;
  must(graphics.scene, '場面').add(dynMesh);
  const pts = new THREE.Points(must(graphics.pointGeometry, '粒子の形'), graphics.pointMaterial);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  must(graphics.scene, '場面').add(pts);
  applySize('init');
  newLevel();
  // 音の部品を先に作っておく（迷宮に入る時に止まらないように。鳴らし始めるのは、押した時の sndInit）
  sndPrep();
  requestAnimationFrame(frame);
}
function start(): void {
  if (TEST)
    init()
      .then(() => {
        dbgUrl();
        clock.testBootStatus = true;
      })
      .catch((e) => {
        console.error(e);
        clock.testBootStatus = 'error: ' + e;
      });
  else {
    init()
      .then(() =>
        initAuto({
          toStairs: () => dbg.to('stairs'),
          clear: () => {
            dbg.clear();
          },
          hurt: (n) => {
            dbg.hurt(n);
          },
          summon: (k, i) => {
            summon(k, i);
          },
          title: () => redrawIntroLater(),
        }),
      )
      .catch((e) => console.error(e));
    setTimeout(() => {
      try {
        dbgUrl();
      } catch (e) {
        console.error(e);
      }
    }, 400);
  }
}

function canStore(): boolean {
  try {
    localStorage.setItem('al_probe', '1');
    const ok = localStorage.getItem('al_probe') === '1';
    localStorage.removeItem('al_probe');
    return ok;
  } catch {
    return false;
  }
}
function canvasById(id: string): HTMLCanvasElement | null {
  const el = document.getElementById(id);
  if (el && !(el instanceof HTMLCanvasElement)) throw new Error(`#${id} が canvas でない`);
  return el;
}

// モジュールの読み込みは時計と乱数の差し替えより先。DOM に触れる処理や乱数を使う初期化はここから呼ぶ。
// graphics や ui は用意する前でも仮の値を読めるので、順番を間違えても例外にならないことがある。
export function boot(): void {
  clock.testClock = TEST ? installTestMode() : null;
  ui.errEl = document.getElementById('err');
  autoGuard();
  // 保存できない環境では、中断時に記録が残るような案内を出さない。
  saved.runSavingEnabled = (!TEST || new URLSearchParams(location.search).get('save') === '1') && canStore();
  loadLang();
  buildLogo();
  if (!initRenderer()) return;
  addLooks();
  ui.minimapCanvas = canvasById('map');
  ui.minimapContext = must(ui.minimapCanvas, 'ミニマップの #map').getContext('2d');
  loadText();
  applyText();
  sizeMap();
  setInterval(renderLog, 1000);
  ui.introEl = document.getElementById('intro');
  // 指に続くマウス入力を先に見分けられるよう、initInput より前に登録する。
  initPointer();
  initIntro();
  initInput();
  adventure.runSeed = (Math.random() * 1e9) >>> 0;
  saved.knownReactions = loadSet('al_book');
  ui.arrowCanvas = canvasById('arrows');
  ui.arrowCtx = ui.arrowCanvas ? ui.arrowCanvas.getContext('2d') : null;
  ui.hotbarEl = document.getElementById('hotbar');
  // 伝言を更新するたびに HUD の位置を読むと、ブラウザがその都度レイアウトを計算し直す。
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- ResizeObserver の無いブラウザもある
  ui.hotbarWatch = !!(ui.hotbarEl && window.ResizeObserver);
  if (ui.hotbarWatch) {
    new ResizeObserver(() => {
      ui.hotbarTop = null;
    }).observe(must(ui.hotbarEl, '下の HUD の #hotbar'));
    addEventListener('resize', () => {
      ui.hotbarTop = null;
    });
  }
  ui.crossEl = document.getElementById('cross');
  initDbg();
  saved.seenCreatures = loadSet('al_seen');
  saved.seenRunes = loadSet('al_runes');
  addDummyKinds();
  initLost();
  loadSndLevel();
  loadLookset();
  loadCalm();
  loadPadset();
  let got = 0;
  initOnline(() => {
    settleEchoes();
    // タイトルに出るのは受け取った数だけなので、増えた時だけ描き直す（シードを打っている最中に描き直さないように）
    const now = onlineState.thanks + onlineState.avenged;
    if (!ui.started && (ui.introMode === 'world' || (ui.introMode === 'main' && now !== got))) redrawIntroLater();
    got = now;
  });
  if (onlineState.consent) void loadWorld(weekOf(Date.now()));
  ui.lookEl = document.getElementById('look');
  window.addEventListener('resize', () => {
    applySize('resize');
    applyText();
    sizeMap();
  });
  initTestApi();
  start();
}
