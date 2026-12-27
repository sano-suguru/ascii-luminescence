#!/usr/bin/env node
// 組み立てた公開用の版（dist/）を、遊ぶ人と同じ入力（キー・マウス・指・ゲームパッド）で動かし、写真と画面の文字を残す道具。
// 「実際に動かして確かめる」手順（.claude/skills/verify/SKILL.md）が使う。合否は決めない（写真と文字を見て、人か Claude が決める）。
//   node tools/drive.mjs --query 'seed=202&depth=1&god=1' --do 'wait:2; hold:KeyW 1; shot:walk'
//   --do 手順     手順を ; で区切って書く（下の表）。--file ファイル なら、1行に1つ書いたファイルを読む（# で始まる行は飛ばす）
//   --query 指定  URL の指定（src/lib/debug.ts の dbgUrl）。テスト用モード（?test=1。仮想の時計）で開く
//   --real        本物の時計で開く（テスト用モードにしない。CPU で描くので遅い。タイトルから遊ぶ人と同じに始める時・保存を確かめる時）
//   --size 幅x高さ 画面の大きさ（既定 1280x800）  --device 名前  指で遊ぶ端末（Playwright の端末の名前）
//   --lang 言語   ブラウザの言語（既定 ja-JP）     --out フォルダ 写真の置き場（既定 tests/out/drive）
//   --url URL     組み立てずに、動いている版を開く（手元の API を付けた wrangler dev など）
//   --time        手順ごとにかかった時間を出す
//   --keep        組み立て直さずに、前の dist/ を使う   --init JS  ページを開く前に動かす JS（保存を入れておく時など）
// 手順：
//   click:セレクタ  key:鍵（KeyboardEvent.code）  hold:鍵[+鍵…] 秒  type:文字
//   mouse:dx,dy（見回す。マウスを捕まえた時の動き）  down:left|right  up:left|right  tap:セレクタ
//   pad:ボタン[+ボタン…] [秒]（押して離す。名前は下の PAD。LT・RT は 0.4 のように =値 を付けられる）  paddown:ボタン  padup:ボタン
//   stick:L|R x,y 秒（倒して、秒のあと戻す）  padoff / padon（外す・つなぐ）
//   wait:秒（描かずに進め、終わりに1回描く。--real の時は本物の秒を待つ）
//   shot:名前  seq:名前 枚数 間の秒（連続写真）  text:セレクタ（見えている文字を出す）  eval:JS（値を出す）  reload（開き直す。保存は残る）
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, devices } from 'playwright';
import { build } from 'vite';
import { annotate, arg, GL_ARGS, ROOT } from '../tests/lib.mjs';
import { PAD, padInit } from './pad.mjs';
import { serve } from './serve.mjs';

const has = (k) => process.argv.includes(k);
const real = has('--real'),
  out = resolve(ROOT, arg('--out', 'tests/out/drive')),
  file = arg('--file', ''),
  steps = (file ? readFileSync(file, 'utf8').split('\n') : arg('--do', '').split(';'))
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('#')),
  [width, height] = arg('--size', '1280x800').split('x').map(Number),
  query = [real ? '' : 'test=1', arg('--query', '')].filter(Boolean).join('&');
if (!steps.length) {
  console.error('--do か --file で手順を書く（使い方は tools/drive.mjs の頭）');
  process.exit(2);
}
mkdirSync(out, { recursive: true });
let srv = null,
  url = arg('--url', '');
if (!url) {
  if (!has('--keep')) await build({ configFile: join(ROOT, 'vite.config.mjs'), mode: 'production', logLevel: 'warn' });
  srv = await serve(join(ROOT, 'dist'));
  url = `http://127.0.0.1:${srv.port}/index.html`;
}
const browser = await chromium.launch({ args: GL_ARGS }),
  errs = [];
const dev = arg('--device', '');
if (dev && !devices[dev]) throw new Error(`端末 ${dev} は Playwright の一覧に無い`);
const ctx = await browser.newContext({ locale: arg('--lang', 'ja-JP'), ...(dev ? devices[dev] : { viewport: { width, height } }) });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => errs.push(annotate(String(e.stack || e)).slice(0, 600)));
pg.on('console', (m) => {
  if (m.type() === 'error') errs.push(`console: ${m.text().slice(0, 300)}`);
});
await pg.addInitScript(padInit);
// マウスを捕まえる所は、まねで動かす（ヘッドレスの Chromium の本物は、動きの量に真ん中へ戻す分が混ざり、放した後に描画が止まることがある）。
// 知らせの順と pointerLockElement は本物と同じ。捕まえている間は、手順の mouse が出す動きだけを渡す
await pg.addInitScript(() => {
  let held = null;
  const later = queueMicrotask.bind(window);
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => held });
  HTMLElement.prototype.requestPointerLock = function () {
    held = this;
    later(() => document.dispatchEvent(new Event('pointerlockchange')));
    return Promise.resolve();
  };
  document.exitPointerLock = () => {
    if (!held) return;
    held = null;
    later(() => document.dispatchEvent(new Event('pointerlockchange')));
  };
  addEventListener(
    'mousemove',
    (e) => {
      if (e.isTrusted && held) e.stopImmediatePropagation();
    },
    true,
  );
});
if (arg('--init', '')) await pg.addInitScript(arg('--init', ''));
const ready = async () => {
  if (real) await pg.waitForSelector('#enter', { timeout: 90000 });
  else
    await pg.waitForFunction(() => window.__test && (window.__test.ready() || window.__test.error()), null, {
      timeout: 90000,
      polling: 200,
    });
};
await pg.goto(query ? `${url}?${query}` : url, { waitUntil: 'commit', timeout: 120000 });
await ready();
// 進める：テスト用モードでは描かずに進めて、終わりに1回描く。本物の時計では待つ
const go = (sec) =>
  real
    ? pg.waitForTimeout(sec * 1000)
    : pg.evaluate((s) => {
        if (s > 0.05) __test.advance(s - 1 / 30);
        return __test.frames(1);
      }, sec);
const shot = async (name) => {
  const path = join(out, `${name}.png`);
  await pg.screenshot({ path, timeout: 90000 });
  console.log(`写真：${path}`);
};
const pads = (s) =>
  s.split('+').map((b) => {
    const [k, v] = b.split('=');
    if (!(k in PAD)) throw new Error(`パッドのボタン ${k} は無い（${Object.keys(PAD).join('・')}）`);
    return [PAD[k], v === undefined ? 1 : Number(v)];
  });
const setPad = (list, on) => pg.evaluate(([l, on]) => l.forEach(([i, v]) => window.__pad.set(i, on ? v : 0)), [list, on]);
let mx = width / 2,
  my = height / 2;
const RUN = {
  // 押す所（部品の真ん中）を求めて、マウスそのものを動かして押す（pg.click は、部品が動かなくなるのを描画のフレームで待つので、CPU で描く時に止まることがある）
  click: async (a) => {
    const at = await pg.evaluate((q) => {
      const el = document.querySelector(q);
      el?.scrollIntoView({ block: 'nearest' });
      const r = el?.getBoundingClientRect();
      return r ? [r.x + r.width / 2, r.y + r.height / 2] : null;
    }, a);
    if (!at) throw new Error(`${a} が無い`);
    [mx = 0, my = 0] = at;
    await pg.mouse.click(mx, my);
    await go(0.04);
  },
  tap: (a) => pg.tap(a, { timeout: 30000 }),
  key: async (a) => {
    // 捕まえている間の Esc は、本物のブラウザではページに届かず、マウスを放すだけなので、代わりに放す
    if (a === 'Escape' && (await pg.evaluate(() => !!document.pointerLockElement))) await pg.evaluate(() => document.exitPointerLock());
    else await pg.keyboard.press(a);
    await go(0.04);
  },
  type: (a) => pg.keyboard.type(a),
  hold: async (a) => {
    const [k = '', s = '0.5'] = a.split(/\s+/);
    for (const c of k.split('+')) await pg.keyboard.down(c);
    await go(Number(s));
    for (const c of k.split('+')) await pg.keyboard.up(c);
  },
  mouse: async (a) => {
    const [dx = 0, dy = 0] = a.split(',').map(Number);
    if (await pg.evaluate(() => !!document.pointerLockElement))
      await pg.evaluate(
        ([movementX, movementY]) =>
          document.pointerLockElement?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, movementX, movementY })),
        [dx, dy],
      );
    else await pg.mouse.move((mx += dx), (my += dy), { steps: 4 });
    await go(0.04);
  },
  down: (a) => pg.mouse.down({ button: a === 'right' ? 'right' : 'left' }),
  up: (a) => pg.mouse.up({ button: a === 'right' ? 'right' : 'left' }),
  pad: async (a) => {
    const [k = '', s = '0.08'] = a.split(/\s+/),
      l = pads(k);
    await setPad(l, true);
    await go(Number(s));
    await setPad(l, false);
    await go(0.08);
  },
  paddown: async (a) => {
    await setPad(pads(a), true);
    await go(0.04);
  },
  padup: async (a) => {
    await setPad(pads(a), false);
    await go(0.04);
  },
  stick: async (a) => {
    const [side, xy = '0,0', s = '0.3'] = a.split(/\s+/),
      [x = 0, y = 0] = xy.split(',').map(Number),
      at = side === 'R' ? 2 : 0;
    await pg.evaluate(([at, x, y]) => window.__pad.axes(at, x, y), [at, x, y]);
    await go(Number(s));
    await pg.evaluate((at) => window.__pad.axes(at, 0, 0), at);
    await go(0.04);
  },
  padoff: () => pg.evaluate(() => window.__pad.connect(false)),
  padon: () => pg.evaluate(() => window.__pad.connect(true)),
  wait: (a) => go(Number(a)),
  shot,
  seq: async (a) => {
    const [name, n = '6', dt = '0.1'] = a.split(/\s+/);
    for (let i = 0; i < Number(n); i++) {
      if (i) await go(Number(dt));
      await shot(`${name}-${String(i).padStart(2, '0')}`);
    }
  },
  text: async (a) => console.log(await pg.locator(a).first().innerText({ timeout: 30000 })),
  eval: async (a) => console.log(JSON.stringify(await pg.evaluate(a))),
  reload: async () => {
    await pg.reload({ waitUntil: 'commit' });
    await ready();
  },
};
let failed = false;
for (const s of steps) {
  const at = s.indexOf(':'),
    name = at < 0 ? s : s.slice(0, at),
    a = at < 0 ? '' : s.slice(at + 1).trim();
  if (!(name in RUN)) throw new Error(`知らない手順：${s}`);
  const t0 = performance.now();
  try {
    await RUN[name](a);
    if (has('--time')) console.log(`${s}：${Math.round(performance.now() - t0)}ミリ秒`);
  } catch (e) {
    console.log(`手順「${s}」で止まった：${String(e).slice(0, 400)}`);
    await shot('stopped');
    failed = true;
    break;
  }
}
console.log('page errors:', errs.length ? errs : 'none');
await browser.close();
srv?.close();
process.exit(errs.length || failed ? 1 : 0);
