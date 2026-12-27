#!/usr/bin/env node
// タイトルの画面のテスト（どれもテスト用モードでない時のページ）：タイトルの画面が出るか（遊ぶ人には開発用の物を出さない）、開発用モードのまま読み直した時・保存が使えない時（持ち主として開く）のタイトル、
// 自動再生を許さないブラウザで、音の部品がタイトルでは動かず、迷宮に入ると動き出すか（診断の記録で見る）。
// テスト用モードではないので、ゲームを止めて進められない。ロゴの変化と、動きを減らす設定に応じて元に戻ることも確かめる。背景を含む絵の比較は tests/visual.mjs が受け持つ。
//   node tests/title.mjs          テスト版（.build/test/。既定）
//   node tests/title.mjs --prod   公開用の版（dist/）。JetBrains Mono を指定した所の日本語は、システムのフォントで描く。背景を含む画面写真を tests/out/title.png に保存
import { TITLE_LINES } from '../src/lib/title.ts';
import { join } from 'node:path';
import { withBrowser, newPage, OUT } from './lib.mjs';
import { fakeClaude, readDiag, strictAudio } from './page-fakes.mjs';

const prod = process.argv.includes('--prod');
const errs = [];

// このテストで見るのは DOM と音。CPU で背景の迷宮を描くと、ロゴを更新する次のフレームまで何秒もかかる。
// ゲームの時計とメインループはそのまま動かし、このページだけ WebGL の描画命令を省く。
async function titlePage(browser, capture = false) {
  const page = await newPage(browser, errs);
  if (!capture)
    await page.addInitScript(() => {
      for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'])
        WebGL2RenderingContext.prototype[name] = () => {};
    });
  return page;
}

// 診断は 250ms ごとに音の状態の変化を記録する。目的の状態を記録したらすぐに先へ進む。
async function waitAudio(page, state) {
  for (let i = 0; i < 24; i++) {
    const rec = await readDiag(page);
    if (rec?.events.some((e) => e.k === 'audio' && e.v === state)) return rec;
    await page.waitForTimeout(250);
  }
  return readDiag(page);
}

await withBrowser(
  async ({ browser, base }) => {
    const pg = await titlePage(browser, prod);
    await pg.emulateMedia({ reducedMotion: 'no-preference' });
    // 1. テスト用モードでない時：タイトルの画面が出るまで
    await pg.goto(base, { waitUntil: 'commit', timeout: 120000 });
    await pg.waitForSelector('#enter', { timeout: 90000 });
    if ((await pg.title()) !== 'RUNE & WICK' || (await pg.getAttribute('#title', 'aria-label')) !== 'RUNE & WICK')
      errs.push('ページと読み上げ用の題名が RUNE & WICK になっていない');
    // 4組がそろった時の絵。太い線だけが変わり、横切る光の形も追いつく。
    const original = TITLE_LINES.join('\n');
    await pg.waitForFunction(() => document.querySelectorAll('#logo .lg-pulse').length === 4);
    const [face, shine] = await pg.evaluate(() => ['.lg-face', '.lg-shine'].map((s) => document.querySelector(s).textContent));
    const changed = original.split('').filter((c, i) => face[i] !== c);
    const ratio = changed.length / original.replace(/\s/g, '').length;
    if (face !== shine || face.length !== original.length || changed.some((c) => !'#@%'.includes(c)) || ratio < 0.05 || ratio > 0.1)
      errs.push('タイトルの記号の位置か、変化する割合がおかしい');
    await pg.waitForFunction((prev) => document.querySelector('.lg-face').textContent !== prev, face);
    await pg.emulateMedia({ reducedMotion: 'reduce' });
    await pg.waitForFunction(
      (art) => !document.querySelector('.lg-pulse') && document.querySelector('.lg-face').textContent === art,
      original,
    );
    if (prod) {
      await pg.evaluate(() => document.fonts.ready);
      await pg.screenshot({ path: join(OUT, 'title.png'), timeout: 90000 });
    }
    // 遊ぶ人（開発用モードがオフで、Artifact の持ち主でない）には、開発用の物を出さない
    const devShown = await pg.evaluate(() => ['galDev', 'autoB'].filter((id) => document.getElementById(id)));
    if (devShown.length) errs.push(`遊ぶ人のタイトルに、開発用の物が出た（${devShown.join('・')}）`);
    await pg.close(); // テスト用モードでないので、開いたままだと、メインループが描き続けて重い

    // 2. 開発用モードをオンにしたまま（localStorage の al_dev が '1'）、?dev=1 も ?test=1 も付けずにページを読み直しても、
    //    タイトルは開発用モードの形で出る（試練の行がある。ボタンは「オン」）。テスト用モードではないので、タイトルが出るまでだけ待つ
    const dev = await titlePage(browser);
    await dev.addInitScript(() => {
      try {
        localStorage.setItem('al_dev', '1');
      } catch {}
    });
    await dev.goto(base, { waitUntil: 'commit', timeout: 120000 });
    await dev.waitForSelector('#enter', { timeout: 90000 });
    const title = await dev.evaluate(() => document.getElementById('intropanel').innerText);
    if (!title.includes('開発用モード：オン')) errs.push('開発用モードのまま読み直したのに、タイトルのボタンが「オン」でない');
    if (!title.includes('試練'))
      errs.push('開発用モードのまま読み直したのに、タイトルに試練の行が出ない（開発用モードではすべて解放済みのはず）');
    await dev.close();
    // 3. localStorage が使えない時（保存を止めたブラウザ）も、開発用モードのボタンを押すと、表示が「オン」に変わる。
    //    ボタンは Artifact の持ち主にだけ出る（偽の window.claude の持ち主。持ち主と分かった後にタイトルを描き直して出す）。押してオフに戻しても、ボタンは残る
    const blocked = await titlePage(browser);
    await blocked.addInitScript(fakeClaude, true);
    await blocked.addInitScript(() => {
      const no = () => {
        throw new Error('storage blocked');
      };
      Storage.prototype.getItem = no;
      Storage.prototype.setItem = no;
    });
    await blocked.goto(base, { waitUntil: 'commit', timeout: 120000 });
    await blocked.waitForSelector('#galDev', { timeout: 90000 });
    await blocked.evaluate(() => document.getElementById('galDev').click());
    const label = await blocked.evaluate(() => document.getElementById('galDev').innerText);
    if (!label.includes('オン')) errs.push(`保存が使えない時、開発用モードを押しても表示が「オン」にならない：${label}`);
    await blocked.evaluate(() => document.getElementById('galDev').click());
    const off = await blocked.evaluate(() => document.getElementById('galDev')?.innerText ?? '');
    if (!off.includes('オフ')) errs.push(`開発用モードをオフに戻すと、ボタンが消えるか「オフ」にならない：${off}`);
    await blocked.close();
    // 4. 自動再生を許さないブラウザ（iPhone の Safari など。tests/page-fakes.mjs の strictAudio で真似る）：音の部品はタイトルを出した時に先に作るが（src/lib/audio.ts の sndPrep）、
    //    動かない。［迷宮に入る］を押すと、押した中で動かし始める（sndInit）。本物の時計なので、診断の記録（偽の window.claude の持ち主）の
    //    音の部品の状態 audio と、かかった時間 took（迷宮に入った時・音を鳴らし始めた時）で見る。テスト用モードでは音の部品が偽物で、いつも動いているので、ここで見る
    const snd = await titlePage(browser);
    await snd.addInitScript(strictAudio);
    await snd.addInitScript(fakeClaude, true);
    await snd.goto(base, { waitUntil: 'commit', timeout: 120000 });
    await snd.waitForSelector('#enter', { timeout: 90000 });
    const before = await waitAudio(snd, 'suspended');
    if (!before) errs.push('音の部品：診断の記録が書かれない（テストの前提が崩れた）');
    else if (
      !before.events.some((e) => e.k === 'audio' && e.v === 'suspended') ||
      before.events.some((e) => e.k === 'audio' && e.v === 'running')
    )
      errs.push(`音の部品：押す前に、先に作った部品が止まっていない（${JSON.stringify(before.events)}）`);
    await snd.click('#enter');
    const after = await waitAudio(snd, 'running');
    if (!after?.events.some((e) => e.k === 'audio' && e.v === 'running'))
      errs.push(`音の部品：［迷宮に入る］を押しても動き出さない（${JSON.stringify(after?.events ?? null).slice(0, 300)}）`);
    const tk = (k) => after?.took.find((r) => r.k === k);
    if (!tk('start') || tk('sndInit')?.early !== true)
      errs.push(`音の部品：かかった時間の記録が無い（${JSON.stringify(after?.took ?? null).slice(0, 300)}）`);
    else console.log(`迷宮に入る：${tk('start').ms}ms（音を鳴らし始める ${tk('sndInit').ms}ms）`);
    if (await snd.evaluate(() => document.getElementById('logo').getAnimations({ subtree: true }).length))
      errs.push('迷宮に入った後もロゴの光が動いている');
    await snd.close();
  },
  { prod },
);
console.log('page errors:', errs.length ? errs : 'none');
process.exit(errs.length ? 1 : 0);
