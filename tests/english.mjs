#!/usr/bin/env node
// 英語で開いて、画面を回る：
//   1. 端末の言葉が英語なら、初めから英語で出る。タイトル・解放・設定・図鑑の全部の生き物・探索中・装備と全部の説明・祭壇・レベルアップ・メニューの中の画面・結果（倒れた時と、王の影に勝った時）に、
//      日本語が残っていない（表に無かった文 __test.missing() が空で、出ている文字にも日本語が無い）。枠の右の縦線が揃っている（文がはみ出すと、ずれる）
//   2. いろいろな階（層・支道・特別な階・異界）で、照準の先の説明と伝言に日本語が残っていない
//   3. 設定で言葉を変えると、その場で変わり、読み直しても残る。英語で始めた探索を、日本語で続けられる（逆も）
// 表に英語があるか・枠の幅に収まるかは、全部の文を tests/unit/lang.test.mjs が確かめる。ここでは、つないだ文と、画面に出る所を確かめる。
import { advance, frames, nearAltar, newPage, openTest, rightEdges, withBrowser } from './lib.mjs';

const errs = [];
/** 出ている文字のうち、日本語を含む物（言葉の設定の行は、どちらの言葉でも読めるように両方を書く） */
const leftovers = (pg) =>
  pg.evaluate(() => {
    const out = [],
      walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const e = n.parentElement;
      if (['SCRIPT', 'STYLE'].includes(e.tagName) || !/[\u3001-\u30ff\u3400-\u9fff\uff01-\uff60]/.test(n.data)) continue;
      if (/Language/.test(n.data) || !e.checkVisibility()) continue;
      out.push(`${e.closest('[id]')?.id}：${n.data.trim().slice(0, 60)}`);
    }
    for (const e of document.querySelectorAll('[aria-label]'))
      if (/[\u3040-\u30ff\u3400-\u9fff]/.test(e.getAttribute('aria-label'))) out.push(`#${e.id} の aria-label`);
    return out;
  });
/** 画面 what に日本語が残っていないか。box があれば、枠の右の縦線も見る */
const told = new Set();
async function check(pg, what, box = '') {
  const n0 = errs.length;
  for (const t of await leftovers(pg)) errs.push(`${what}：日本語が残っている（${t}）`);
  for (const t of await pg.evaluate(() => __test.missing()))
    if (!told.has(t) && told.add(t)) errs.push(`${what}：英語の表に無い（${t.slice(0, 80)}）`);
  if (box) {
    const ls = await rightEdges(pg, box),
      ref = ls.at(-1)?.end ?? 0;
    if (ls.length < 3) errs.push(`${what}：枠が見つからない（${box}）`);
    for (const l of ls) if (Math.abs(l.end - ref) > 1) errs.push(`${what}：枠からはみ出した（${l.text.slice(0, 90)}）`);
  }
  console.log(`${errs.length > n0 ? '✗' : '✓'} ${what}`);
}
try {
  await withBrowser(async ({ browser, base }) => {
    const open = async (query, locale = 'en-US') => {
      const pg = await newPage(browser, errs, { width: 1280, height: 800, still: true, locale });
      await openTest(pg, base, query);
      return pg;
    };
    // 1. タイトルから
    let pg = await open('save=1&seed=202');
    await check(pg, 'タイトル', 'intropanel');
    await pg.click('#unlockB');
    await check(pg, '解放', 'intropanel');
    await pg.click('#unlBack');
    await pg.click('#setB');
    await check(pg, '設定', 'intropanel');
    await pg.click('#setBack');
    await pg.click('#galB');
    const beasts = await pg.evaluate(() => __test.gallery().length);
    for (let i = 0; i < beasts; i++) {
      await pg.evaluate((n) => __test.galleryShow(n), i + 1);
      const bad = await leftovers(pg);
      if (bad.length) errs.push(`図鑑の ${i + 1} 番：日本語が残っている（${bad.join('、')}）`);
    }
    await check(pg, `図鑑（${beasts} 体）`, 'gal');
    await pg.keyboard.press('Escape');
    await pg.click('#enter');
    await advance(pg, 2);
    await frames(pg, 1);
    await check(pg, '探索中');

    // 長い伝言が、下の武器の表示に触れない
    const gap = await pg.evaluate(() => {
      const r = (id) => document.getElementById(id).getBoundingClientRect(),
        [a, b] = [r('log'), r('hotbar')];
      return a.right < b.left ? 1 : b.top - a.bottom;
    });
    if (!(gap > 0)) errs.push(`伝言が、下の武器の表示に重なる（${gap}px）`);

    // 装備の画面：全部の武器・ルーン・護符を持ち、1つずつ説明を出す
    await pg.evaluate(() => {
      dbg.god(true);
      dbg.give('runes');
      dbg.give('slot');
      dbg.give('body');
    });
    await advance(pg, 0.5);
    await pg.keyboard.press('Tab');
    await advance(pg, 0.1);
    await check(pg, '装備', 'pack');
    const ids = await pg.evaluate(() => [...document.querySelectorAll('#pack button.rs[data-u]')].map((b) => b.dataset.u));
    for (const u of ids) {
      await pg.evaluate(
        (u) => document.querySelector(`#pack button.rs[data-u="${u}"]`)?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })),
        u,
      );
      const bad = await leftovers(pg);
      if (bad.length) errs.push(`装備の説明：日本語が残っている（${bad.join('、')}）`);
    }
    await check(pg, `装備の説明（${ids.length} 個）`, 'pack');
    await pg.keyboard.press('Tab');
    await advance(pg, 0.1);
    await pg.keyboard.press('Escape');
    await advance(pg, 0.1);
    await check(pg, 'メニュー', 'menu');
    for (const [k, name] of [
      ['help', '操作の案内'],
      ['chron', '年代記'],
      ['book', '魔導書'],
      ['set', '設定（メニュー）'],
    ]) {
      await pg.click(`#menu [data-k=${k}]`);
      await check(pg, name, 'menu');
      await pg.click('#menu [data-k=back]');
    }

    // 3. 設定で日本語に変えて、読み直す。英語で始めた探索を、日本語で続ける
    await pg.click('#menu [data-k=set]');
    await pg.click('#menu [data-set=lang]');
    const now = () => pg.evaluate(() => [document.documentElement.lang, document.getElementById('menu').textContent.includes('設定')]);
    if (String(await now()) !== 'ja,true') errs.push(`設定で言葉を変えても、日本語にならない（${String(await now())}）`);
    await pg.click('#menu [data-k=back]');
    await pg.click('#menu [data-k=title]');
    await pg.waitForFunction(() => window.__test?.ready(), null, { polling: 200 });
    const title = () => pg.evaluate(() => [document.documentElement.lang, document.getElementById('intropanel').textContent]);
    let [l, t] = await title();
    if (l !== 'ja' || !t.includes('続き')) errs.push(`読み直すと、日本語が残っていないか、続きが無い（${l}：${t.slice(0, 200)}）`);
    await pg.click('#setB');
    await pg.click('#intropanel [data-set=lang]');
    await pg.click('#setBack');
    [l, t] = await title();
    if (l !== 'en') errs.push(`タイトルの設定で、英語にならない（${l}）`);
    await check(pg, '続きのあるタイトル', 'intropanel');
    await pg.click('#cont');
    await advance(pg, 1);
    await frames(pg, 1);
    await check(pg, '続きから');
    await pg.close();

    // 祭壇・レベルアップ・倒れた時
    pg = await open('seed=202&depth=3&god=1');
    await advance(pg, 1);
    await nearAltar(pg);
    await advance(pg, 0.5);
    await check(pg, '祭壇', 'altarp');
    await pg.close();
    pg = await open('seed=202&depth=2');
    await advance(pg, 1);
    await pg.evaluate(() => {
      __test.bless(1);
      dbg.exp(60);
    });
    await advance(pg, 0.3);
    for (const b of [0, 1, 2]) {
      await pg.evaluate(
        (b) => document.querySelectorAll('#altarp button.ao')[b]?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })),
        b,
      );
      await check(pg, `レベルアップの ${b + 1} つ目`, 'altarp');
    }
    await pg.evaluate(() => document.querySelector('#altarp button.ao').click());
    await advance(pg, 0.5);
    await pg.evaluate(() => {
      dbg.god(false);
      dbg.hurt(999);
    });
    await advance(pg, 3);
    await check(pg, '結果（倒れた時）', 'death');
    await pg.close();

    // 王の影に勝った時
    pg = await open('seed=202&depth=13&god=1');
    await advance(pg, 1);
    await pg.evaluate(() => dbg.give('legends'));
    await advance(pg, 4);
    await check(pg, '王の影');
    await pg.evaluate(() =>
      __test.hurt(
        __test.state().monsters.findIndex((m) => m[0] === 'final'),
        1e6,
      ),
    );
    await advance(pg, 4);
    await check(pg, '光が戻る場面');
    await advance(pg, 8);
    await check(pg, '結果（勝った時）', 'death');
    await pg.close();

    // 2. いろいろな階：見える物を1つずつ向いて、説明を出す
    for (const q of [
      'seed=5&depth=5',
      'seed=31&depth=9',
      'seed=8&depth=12',
      'seed=3&branch=crypt',
      'seed=4&branch=lair',
      'seed=5&branch=sunken',
      'seed=6&branch=nest',
      'seed=7&branch=snake',
      'seed=7&realm=volcano',
      'seed=8&realm=ice',
    ]) {
      pg = await open(`${q}&god=1`);
      await advance(pg, 1);
      await pg.evaluate(() => dbg.give('legends'));
      for (const to of ['hub', 'spring', 'altar', 'elite', 'vault', 'stairs', 'branch', 'portal', 'lord']) {
        await pg.evaluate((to) => dbg.to(to), to);
        await advance(pg, 0.6);
        for (let k = 0; k < 6; k++) {
          await pg.evaluate((k) => {
            const [x, z] = __test.state().pos;
            dbg.look(x + Math.sin(k * 1.05), 0.8, z + Math.cos(k * 1.05));
          }, k);
          await advance(pg, 0.2);
        }
        const bad = await leftovers(pg);
        if (bad.length) errs.push(`${q} の ${to}：日本語が残っている（${bad.join('、')}）`);
      }
      await check(pg, q);
      await pg.close();
    }
  });
} catch (e) {
  errs.push(`途中で止まった：${String(e.stack)}`);
}
if (errs.length) console.log(errs.join('\n'));
process.exit(errs.length ? 1 : 0);
