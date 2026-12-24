#!/usr/bin/env node
// 描く画面が落ちた時（webglcontextlost）の立て直し（src/lib/lost.ts）と、マウスの見回し方の設定が本物のページで効くか。
// 1. 探索中に落とすと、メニューが開いて止まり、一言が出る。戻すと一言が消え、止まったままでも描き直され、同じ画面が写る（落ちる前の画面写真と比べる。2枚は tests/out/lost/）。
// 2. 戻らないまま LOST_WAIT 秒たつと、[読み直す] が出る。
// 3. 設定の［マウスの見回す速さ］と［上下の見回し］を押すと、ドラッグで回る量が、段のとおりに変わる。
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { OUT, withBrowser, newPage, openTest, advance, frames } from './lib.mjs';

const errs = [];
const view = (pg) =>
  pg.evaluate(() => ({
    menu: document.getElementById('menu').classList.contains('show'),
    lost: document.getElementById('lost').textContent,
    shown: getComputedStyle(document.getElementById('lost')).display !== 'none',
  }));
// ゲームの側の受け手の後に受けるので、ok の時には、ゲームの処理も済んでいる
const ext = (pg, f) =>
  pg.evaluate((f) => {
    const gl = document.getElementById('gl');
    window.__lose ??= gl.getContext('webgl2').getExtension('WEBGL_lose_context');
    return new Promise((ok) => {
      gl.addEventListener(f === 'loseContext' ? 'webglcontextlost' : 'webglcontextrestored', () => ok(), { once: true });
      window.__lose[f]();
    });
  }, f);
const shot = async (pg) => PNG.sync.read(await pg.locator('#gl').screenshot());
const menu = (pg, k) => pg.evaluate((k) => document.querySelector(`#menu button[data-k="${k}"]`).click(), k);

await withBrowser(async ({ browser, base }) => {
  const pg = await newPage(browser, errs, { still: true, hud: false });
  await openTest(pg, base, 'seed=202&depth=1&god=1');
  await advance(pg, 4);
  // 止まっている間の画面どうしを比べる
  await pg.keyboard.press('Escape');
  await frames(pg, 2);
  const a = await shot(pg);
  await pg.keyboard.press('Escape');
  if ((await view(pg)).menu) errs.push('1：Esc でメニューが閉じない（テストの前提が崩れた）');
  await ext(pg, 'loseContext');
  const v = await view(pg);
  if (!v.menu) errs.push('1：落ちた時に、メニューが開かない');
  if (!v.shown || !v.lost.includes('作り直しています')) errs.push(`1：落ちた時の一言が出ない（${v.lost}）`);
  await ext(pg, 'restoreContext');
  if ((await view(pg)).shown) errs.push('1：戻っても、一言が消えない');
  await frames(pg, 2);
  const b = await shot(pg),
    n = pixelmatch(a.data, b.data, null, a.width, a.height, { threshold: 0.1 }) / (a.width * a.height);
  mkdirSync(join(OUT, 'lost'), { recursive: true });
  writeFileSync(join(OUT, 'lost/before.png'), PNG.sync.write(a));
  writeFileSync(join(OUT, 'lost/after.png'), PNG.sync.write(b));
  console.log(`落ちる前と、戻した後の画面の違い ${(n * 100).toFixed(2)}%`);
  if (n > 0.01) errs.push(`1：戻した後の画面が、落ちる前と違う（${(n * 100).toFixed(2)}%）`);
  // 2. 戻らない時
  await ext(pg, 'loseContext');
  await advance(pg, 4.2);
  const w = await view(pg);
  if (!w.lost.includes('[読み直す]')) errs.push(`2：戻らないのに、[読み直す] が出ない（${w.lost}）`);
  await pg.close();

  // 3. 見回し方
  const p2 = await newPage(browser, errs);
  await openTest(p2, base, 'seed=202&depth=1&god=1');
  await advance(p2, 1);
  const look = async () => {
    const at = async () => {
        await advance(p2, 1 / 30);
        return p2.evaluate(() => {
          const c = __test.cam();
          return [c.yaw, c.pitch];
        });
      },
      s = await at();
    await p2.mouse.move(400, 260);
    await p2.mouse.down();
    await p2.mouse.move(420, 270);
    await p2.mouse.up();
    const t = await at();
    await advance(p2, 1.5);
    return [t[0] - s[0], t[1] - s[1]];
  };
  const [y0, d0] = await look();
  await p2.keyboard.press('Escape');
  await menu(p2, 'set');
  for (const k of ['mouse', 'flip']) await p2.click(`#menu button[data-set="${k}"]`);
  await p2.keyboard.press('Escape');
  const [y1, d1] = await look();
  if (Math.abs(y1 / y0 - 1.4) > 0.02) errs.push(`3：見回す速さを1段上げても、回る量が 1.4 倍にならない（${y0} → ${y1}）`);
  if (Math.abs(d1 / d0 + 1.4) > 0.02) errs.push(`3：上下を逆にしても、縦の向きが逆にならない（${d0} → ${d1}）`);
});
if (errs.length) {
  console.error(errs.join('\n'));
  process.exit(1);
}
console.log('OK');
