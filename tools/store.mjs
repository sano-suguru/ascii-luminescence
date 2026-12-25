// ストアに載せる絵を作る：node tools/store.mjs（store/ に置き、git に入れる。何をどこに載せるかは docs/STORE.md）
//   store/screenshots/{ja,en}/ … 遊ぶ画面の写真（1920×1080）
//   store/art/ … 題名の絵一式（題名のほかの文は載せない。Steam の決まり）
// 台本は tools/pv/shots.mjs。--art を付けると、撮り直さずに、前に撮った物（tests/out/pv/stills/ と stills-en/）から store/ の全部を作り直す。
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { advance, newPage, openTest, OUT, ROOT, withBrowser } from '../tests/lib.mjs';
import { ART, SHOTS } from './pv/shots.mjs';

const stills = (lang) => join(OUT, 'pv', lang === 'en' ? 'stills-en' : 'stills'),
  art = join(ROOT, 'store/art');
mkdirSync(art, { recursive: true });

if (!process.argv.includes('--art')) {
  const pv = (...a) => execFileSync(process.execPath, [join(ROOT, 'tools/pv.mjs'), '--stills', ...a], { stdio: 'inherit' });
  pv();
  pv('--lang', 'en', ...SHOTS.map((s) => s.name));
}

const url = (file, type) => `data:image/${type};base64,${readFileSync(file).toString('base64')}`;
// 大きさ・下地の絵と寄せる所（横・縦の %）・題名（幅の割合と、上からの位置の割合）・暗さ
const SET = [
  { file: 'header_capsule.png', w: 920, h: 430, bg: ['art-wide', 50, 34], logo: [0.86, 0.61] },
  { file: 'small_capsule.png', w: 462, h: 174, bg: ['art-wide', 50, 26], logo: [0.96, 0.24], dim: 0.8 },
  { file: 'main_capsule.png', w: 1232, h: 706, bg: ['art-wide', 50, 30], logo: [0.8, 0.68] },
  { file: 'vertical_capsule.png', w: 748, h: 896, bg: ['art-tall', 50, 40], logo: [0.9, 0.73] },
  { file: 'library_capsule.png', w: 600, h: 900, bg: ['art-tall', 50, 50], logo: [0.9, 0.76] },
  { file: 'library_header.png', w: 920, h: 430, bg: ['art-wide', 50, 34], logo: [0.86, 0.61] },
  { file: 'library_hero.png', w: 3840, h: 1240, bg: ['art-hero', 0, 50] },
  { file: 'page_background.jpg', w: 1438, h: 810, bg: ['art-hero', 100, 50], dim: 0.55 },
];

const hidden = 'html,body{margin:0;background:transparent!important}body>:not(#intro){display:none!important}';
await withBrowser(async ({ browser, base }) => {
  const errs = [],
    pg = await newPage(browser, errs, { width: 1280, height: 720, still: true });
  await openTest(pg, base, '');
  await advance(pg, 1);
  // 題名は、タイトルの画面の物をそのまま使う（字の形と色を2か所に書かない）
  const logo = await pg.evaluate(() => document.getElementById('intro').querySelector('h1').outerHTML);
  await pg.evaluate((html) => {
    document.body.innerHTML = `<div id="intro"><div id="art"></div><div id="shade"></div>${html}</div>`;
  }, logo);
  await pg.addStyleTag({
    content:
      `${hidden}#intro{position:fixed!important;inset:0;display:block!important;opacity:1!important;visibility:visible!important;background:none!important;padding:0!important}` +
      '#art{display:block!important;position:absolute;inset:0;background-repeat:no-repeat}' +
      '#shade{display:block!important;position:absolute;inset:0}' +
      '#intro h1{position:absolute!important;transform-origin:0 0;white-space:nowrap;margin:0!important}#logo{font-size:20px!important}#logo .lg-shine{display:none}',
  });
  await pg.evaluate(() => document.fonts.ready);
  /** 下地の絵を敷く（file が無ければ何も敷かない）。読み終わるまで待つ */
  const back = (file, x = 50, y = 50, dim = 1) =>
    pg.evaluate(
      async ([src, px, py, d]) => {
        const a = document.getElementById('art');
        a.replaceChildren();
        if (!src) return;
        const im = new Image();
        im.src = src;
        await im.decode();
        im.style.cssText = `display:block;width:100%;height:100%;object-fit:cover;object-position:${px}% ${py}%;filter:brightness(${d})`;
        a.append(im);
      },
      [file ? url(file, 'png') : '', x, y, dim],
    );
  /** 題名を、幅の割合 lw・上からの位置の割合 y に、左右の真ん中へ置く（lw が 0 なら消す）。題名の高さを返す */
  const title = (w, h, [lw, y] = [0, 0], dark = true) =>
    pg.evaluate(
      ([cw, lw0, top, dark]) => {
        const t = document.querySelector('#intro h1');
        t.style.transform = 'none';
        t.style.left = t.style.top = '0';
        t.style.visibility = lw0 ? 'visible' : 'hidden';
        const r = document.getElementById('logo').getBoundingClientRect(),
          k = (cw * lw0) / r.width;
        t.style.transform = `translate(${(cw - r.width * k) / 2 - r.left * k}px,${top - r.top * k}px) scale(${k})`;
        // 明るい床の上でも題名が読めるように、題名の後ろだけを暗くする
        document.getElementById('shade').style.background =
          lw0 && dark
            ? `radial-gradient(ellipse ${cw * 0.62}px ${r.height * k * 1.05}px at 50% ${top + (r.height * k) / 2}px,rgba(4,2,8,.8),rgba(4,2,8,.62) 45%,transparent)`
            : 'none';
        return r.height * k;
      },
      [w, lw, h * y, dark],
    );
  const size = (width, height) => pg.setViewportSize({ width, height });
  const shot = (path, o = {}) => pg.screenshot({ path, ...(path.endsWith('.jpg') ? { type: 'jpeg', quality: 90 } : {}), ...o });

  for (const S of SET) {
    await size(S.w, S.h);
    await title(S.w, S.h, S.logo);
    await back(join(stills('ja'), `${S.bg[0]}.png`), S.bg[1], S.bg[2], S.dim);
    await shot(join(art, S.file));
  }
  // 題名だけ（背景が透ける PNG）
  await size(1280, 720);
  await back('');
  const lh = await title(1280, 720, [0.96, 0.05], false);
  await shot(join(art, 'library_logo.png'), { omitBackground: true, clip: { x: 0, y: 0, width: 1280, height: Math.ceil(lh + 72) } });
  await title(1280, 720);
  // アイコン（アプリと同じ絵）
  for (const [file, n] of [
    ['shortcut_icon.png', 256],
    ['app_icon.jpg', 184],
  ]) {
    await size(n, n);
    await back(join(ROOT, 'src/icons/icon-512.png'));
    await shot(join(art, file));
  }
  // 遊ぶ画面の写真は、小さくするため JPG にして置く
  await size(1920, 1080);
  for (const lang of ['ja', 'en']) {
    const dir = join(ROOT, 'store/screenshots', lang);
    mkdirSync(dir, { recursive: true });
    for (const s of SHOTS) {
      await back(join(stills(lang), `${s.name}.png`));
      await shot(join(dir, `${s.name}.jpg`));
    }
  }
  if (errs.length) throw new Error(`ページのエラー：${errs.join('、')}`);
});
console.log(
  `store/ に、題名の絵 ${SET.length + 3} 枚と、写真 ${SHOTS.length} 枚（日英それぞれ）を作った（下地 ${ART.length} 枚は tests/out/）`,
);
