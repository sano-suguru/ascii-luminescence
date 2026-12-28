#!/usr/bin/env node
// Steam Deck での読みやすさは CSS の指定値だけでは分からない。実際に描かれた英数字の高さで判定する。
import { withBrowser, newPage, openTest, advance, frames, nearAltar } from './lib.mjs';

const errs = [];
const MIN = 9;
/** 出ている文字のうち、英数字の高さが一番小さい物（px）と、その文。高さは「H」を同じフォントと大きさで測る */
const smallest = (pg) =>
  pg.evaluate(() => {
    const cv = document.createElement('canvas').getContext('2d'),
      cap = {};
    let min = { h: 99, t: '' };
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const e = n.parentElement,
        t = n.textContent.trim();
      if (!t || !/[^\s|+\-.]/.test(t) || ['SCRIPT', 'STYLE'].includes(e.tagName) || e.closest('#logo')) continue;
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || !e.getClientRects().length) continue;
      const cs = getComputedStyle(e),
        k = `${cs.fontWeight} 100px ${cs.fontFamily}`;
      if (!cap[k]) {
        cv.font = k;
        cap[k] = cv.measureText('H').actualBoundingBoxAscent / 100;
      }
      // currentCSSZoom は、上の物の zoom も全部掛けた倍率
      const h = parseFloat(cs.fontSize) * e.currentCSSZoom * cap[k];
      if (h < min.h) min = { h, t: t.slice(0, 40) };
    }
    const map = document.getElementById('map');
    if (map.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && document.body.classList.contains('started')) {
      cv.font = '700 100px "JetBrains Mono"';
      const h =
        (cv.measureText('H').actualBoundingBoxAscent / 100) *
        13 *
        (map.getBoundingClientRect().width / (map.width / map.getContext('2d').getTransform().a));
      if (h < min.h) min = { h, t: 'ミニマップ' };
    }
    return min;
  });
await withBrowser(async ({ browser, base }) => {
  const pg = await newPage(browser, errs, { width: 1280, height: 800, still: true });
  await openTest(pg, base, 'save=1&seed=202');
  const check = async (what) => {
    const m = await smallest(pg);
    console.log(`${what.padEnd(8)} ${m.h.toFixed(1)}px 「${m.t}」`);
    if (!(m.h >= MIN)) errs.push(`${what}：一番小さい文字が ${m.h.toFixed(1)}px（${MIN}px 以上のはず）「${m.t}」`);
    return m.h;
  };
  const E = (f, a) => pg.evaluate(f, a);
  await pg.evaluate(() => document.fonts.ready);
  await check('タイトル');
  // 入力欄を離れた後も Tab で歩け、ボタンで Enter を押しても探索が始まらない。
  await pg.fill('#seedIn', '202');
  await pg.keyboard.press('Tab');
  const next = await E(() => Array.from(document.querySelectorAll('#intropanel :is(button,a,input)')).indexOf(document.activeElement));
  await pg.keyboard.press('Tab');
  if (next < 0 || !(await E((n) => document.querySelectorAll('#intropanel :is(button,a,input)')[n + 1] === document.activeElement, next)))
    errs.push('シードの次のボタンで Tab が止まった');
  await pg.focus('#unlockB');
  await pg.keyboard.press('Enter');
  if (!(await E(() => document.getElementById('unlBack') && !__test.state().started))) throw new Error('Enter で解放が開かなかった');
  await pg.keyboard.press('Escape');
  if ((await pg.inputValue('#seedIn')) !== '202') errs.push('解放から戻るとシードが消えた');
  await pg.click('#unlockB');
  await check('解放');
  await pg.click('#unlBack');
  await pg.click('#galB');
  await frames(pg, 1);
  await check('図鑑');
  await pg.keyboard.press('Escape');
  await pg.click('#enter');
  await advance(pg, 2);
  await E(() => (dbg.god(true), __test.clearAll()));
  await frames(pg, 1);
  const play = await check('探索中');
  const boxes = () =>
    E(() =>
      ['status', 'log', 'mapwrap', 'hotbar'].map((id) => {
        const r = document.getElementById(id).getBoundingClientRect();
        return { id, l: r.left, t: r.top, r: r.right, b: r.bottom };
      }),
    );
  const apart = async (what, W, H) => {
    const bs = await boxes();
    for (const [i, a] of bs.entries()) {
      if (a.l < 0 || a.t < 0 || a.r > W || a.b > H) errs.push(`${what}：${a.id} が画面の外に出る（${JSON.stringify(a)}）`);
      for (const b of bs.slice(i + 1))
        if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) errs.push(`${what}：${a.id} と ${b.id} が重なる`);
    }
    return bs;
  };
  await apart('ふつう', 1280, 800);
  await pg.keyboard.press('Tab');
  await check('装備');
  await pg.keyboard.press('Tab');
  await nearAltar(pg);
  await advance(pg, 0.5);
  await check('祭壇');
  await pg.keyboard.press('Escape');
  await E(() => dbg.go(2));
  await advance(pg, 3);
  await E(() => dbg.exp(60));
  await advance(pg, 0.3);
  await check('レベルアップ');
  for (let i = 0; i < 6 && (await E(() => document.getElementById('altarp').classList.contains('open'))); i++) {
    await advance(pg, 0.6);
    await pg.click('#altarp button.row');
    await advance(pg, 0.3);
  }
  // 設定で大きくする
  await pg.keyboard.press('Escape');
  await check('メニュー');
  await pg.click('#menu [data-k="set"]');
  await check('設定');
  await pg.click('#menu [data-set="text"]');
  await pg.click('#menu [data-set="text"]');
  await pg.keyboard.press('Escape');
  await pg.keyboard.press('Escape');
  await frames(pg, 1);
  const big = await check('とても大きい');
  if (!(big > play * 1.12)) errs.push(`設定で大きくしても、一番小さい文字が ${play.toFixed(1)}px から ${big.toFixed(1)}px にしかならない`);
  await apart('とても大きい', 1280, 800);
  if ((await E(() => localStorage.getItem('al_text'))) !== '2') errs.push('文字の大きさが残らない');
  // 結果の画面
  await E(() => (dbg.god(false), dbg.hurt(9999)));
  await advance(pg, 2);
  await check('結果');
  await openTest(pg, base, 'save=1&seed=202');
  if ((await E(() => getComputedStyle(document.documentElement).getPropertyValue('--ts'))) !== '1.500')
    errs.push('文字の大きさが、読み直すと戻る');
  await E(() => localStorage.clear());
  await pg.close();
  // 広い画面
  const wide = await newPage(browser, errs, { width: 2560, height: 1440, still: true });
  await openTest(wide, base, 'seed=202&depth=1&god=1');
  await advance(wide, 2);
  const w = await smallest(wide);
  console.log(`2560×1440 ${w.h.toFixed(1)}px 「${w.t}」`);
  if (!(w.h > MIN * 1.7)) errs.push(`広い画面でも、文字が大きくならない（${w.h.toFixed(1)}px「${w.t}」）`);
});
if (errs.length) {
  console.error('失敗：\n' + errs.join('\n'));
  process.exit(1);
}
console.log('OK');
