#!/usr/bin/env node
// アプリ版（Electron。app/）のテスト。画面の無い所では xvfb-run を付けて走らせる。遅いので pnpm test には入れず、CI では別のジョブで走らせる。
//   xvfb-run -a node tests/app.mjs                 app/main.mjs を、そのまま起動して確かめる（Web の部分は組み立て直す。--keep で飛ばす）
//   xvfb-run -a node tests/app.mjs --packed        tools/app.mjs --pack linux（Windows では win）で出した物を起動して確かめる（中の main には触れないので、1・2・4・ライセンスだけ）
// 1. 起動すると、タイトルが出る。迷宮に入ると、保存のファイルができる。
// 2. 力ずくで落としても、もう一度起動すると［続きから］が出て、同じ探索が続く。
// 3. 保存のファイルが途中で切れていても、控えから続けられる。両方壊れていたら、消さずに名前を替えて残し、空から始まる。
// 4. タイトルの［終了］で閉じる。閉じる直前に変えた設定も残る。
// 5. 前面から外れると、メニューが開いて止まる。窓と全画面を設定で切り替えられ、次に起動した時も同じ。
// 6. 外のページへは移れず、新しい窓も開かない。ライセンスは、ゲームの中で読める。オンラインの場所（app/store.json の api）のほかへは、一度もつながない。
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, chromium } from 'playwright';
import { decode } from '../src/lib/save.ts';
import { buildWeb, electronBin, outDir } from '../tools/app.mjs';
import { ROOT } from './lib.mjs';

const WIN = process.platform === 'win32',
  PACKED = process.argv.includes('--packed'),
  errs = [],
  dir = mkdtempSync(join(tmpdir(), 'al-app-')),
  SAVE = join(dir, 'save/save.json');
const ok = (v, text) => v || errs.push(text);
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
/** 本物の時計で、fn が真になるまで待つ */
async function until(what, fn, ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end; await nap(200)) if (await fn()) return;
  throw new Error(`${what}：待っても、そうならない`);
}
/** 保存のファイルの中身（無ければ null） */
const saved = () => (existsSync(SAVE) ? JSON.parse(readFileSync(SAVE, 'utf8')).data : null);
const runSeed = () => {
  const r = saved()?.al_run,
    v = r ? decode(r) : null;
  return v && typeof v === 'object' ? v.runSeed : null;
};
const ARGS = ['--no-sandbox', '--lang=ja', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  env = { ...process.env, AL_DATA: dir };
let runs = 0,
  live = null;
/** 起動ごとの、通信の記録（Chromium が書く） */
const netLog = (n) => join(dir, `net-${n}.json`);

/** 力ずくで止める（もう終わっていれば、何もしない） */
const stop = (pid) => {
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // もう終わっている
  }
};
/** 起動して、タイトルが出るまで待つ。kill は力ずく、gone は終わるのを待つ */
async function start() {
  let page, proc, app;
  const args = [...ARGS, `--log-net-log=${netLog(++runs)}`];
  if (PACKED) {
    const port = 9300 + Math.floor(Math.random() * 500);
    proc = spawn(
      join(outDir(WIN ? 'win' : 'linux'), `ascii-luminescence${WIN ? '.exe' : ''}`),
      [...args, `--remote-debugging-port=${port}`],
      { env, stdio: 'inherit' },
    );
    let br;
    await until('アプリにつながる', async () => {
      br = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null);
      return !!br?.contexts()[0]?.pages().length;
    });
    page = br.contexts()[0].pages()[0];
  } else {
    app = await _electron.launch({ executablePath: electronBin(), args: [join(ROOT, 'app/main.mjs'), ...args], env });
    proc = app.process();
    page = await app.firstWindow();
  }
  // Windows の Playwright は、シェル越しに起動する。proc を止めてもシェルだけが止まり、アプリが残るので、本体の番号で止める
  const pid = app ? await app.evaluate(() => process.pid) : proc.pid;
  live = pid;
  page.on('pageerror', (e) => errs.push(String(e.stack ?? e).slice(0, 400)));
  const gone = new Promise((r) => proc.once('exit', (code) => r(code)));
  await page.waitForSelector('#enter', { timeout: 60000 });
  await until('準備が済む', () => page.evaluate(() => typeof window.dbg === 'function' || !!document.querySelector('#enter')));
  return {
    page,
    app,
    gone,
    kill: async () => {
      stop(pid);
      await gone;
    },
  };
}
const click = (page, sel) => page.evaluate((s) => document.querySelector(s)?.click(), sel);
const text = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel);
const shot = (page, name) => page.screenshot({ path: join(ROOT, `tests/out/app-${name}.png`) });

try {
  mkdirSync(join(ROOT, 'tests/out'), { recursive: true });
  if (!PACKED && !process.argv.includes('--keep')) await buildWeb();
  // CPU で描くので、小さい窓で始める（はじめは全画面。5 で確かめる）
  writeFileSync(join(dir, 'window.json'), JSON.stringify({ full: false, w: 960, h: 600 }));

  // 1. 起動して、迷宮に入る
  const a = await start();
  await shot(a.page, 'title');
  ok((await text(a.page, '#intropanel')).includes('終了'), '1：タイトルに［終了］が無い');
  await click(a.page, '#enter');
  await until('1：迷宮に入ると、保存のファイルができる', () => runSeed() !== null);
  const seed = runSeed();
  await a.kill();

  // 2. 力ずくで落とした後
  const b = await start();
  ok(await b.page.evaluate(() => !!document.getElementById('cont')), '2：落とした後に［続きから］が出ない');
  await click(b.page, '#cont');
  await until('2：続きが始まる', () => b.page.evaluate(() => document.body.classList.contains('started')));
  await nap(1500);
  ok(runSeed() === seed, `2：続きの探索が違う（${seed} → ${runSeed()}）`);
  await shot(b.page, 'play');

  if (b.app) {
    // 5. 前面から外れる・窓と全画面
    ok(!(await text(b.page, '#menu.show')), '5：メニューが、初めから開いている（テストの前提が崩れた）');
    await b.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].emit('blur'));
    await until('5：前面から外れると、メニューが開く', async () => (await text(b.page, '#menu.show')).includes('ゲームを終える'));
    await shot(b.page, 'away');
    await click(b.page, '#menu button[data-k="set"]');
    ok(/窓と全画面 *< 窓 >/.test(await text(b.page, '#menu')), `5：設定に、窓と全画面が無い（${await text(b.page, '#menu')}）`);
    await click(b.page, '#menu button[data-set="full"]');
    const full = () => b.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
    await until('5：全画面になる', full);
    await until('5：設定の表示が変わる', async () => /< 全画面 >/.test(await text(b.page, '#menu')));
    // Playwright のキーは、本体の側（before-input-event）を通らないので、本体から送る
    await b.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F11' }),
    );
    await until('5：F11 で窓に戻る', async () => !(await full()));
    ok(JSON.parse(readFileSync(join(dir, 'window.json'), 'utf8')).full === false, '5：窓か全画面かを覚えない');

    // 6. 外へは出られない
    await b.page.evaluate(() => {
      window.open('https://example.com/');
      location.href = 'https://example.com/';
    });
    await nap(1000);
    ok(b.page.url().startsWith('app://game/') && b.app.windows().length === 1, `6：外のページへ移れた（${b.page.url()}）`);
    const out = await b.page.evaluate(() =>
      Promise.all(
        ['../main.mjs', '%2e%2e/%2e%2e/package.json', '/..%2f..%2fpackage.json'].map((p) =>
          fetch(p).then(
            (r) => r.status,
            () => 0,
          ),
        ),
      ),
    );
    ok(
      out.every((s) => s !== 200),
      `6：組み立てた物の外のファイルが読めた（${out.join(' ')}）`,
    );

    // 7. 読み直し（画面を作り直せなかった時の［読み直す］）と、描く所が落ちた後。中身は本体から見る（落ちると、Playwright のページは使えない）
    const inPage = (js) =>
        b.app.evaluate(({ BrowserWindow }, s) => {
          const wc = BrowserWindow.getAllWindows()[0].webContents;
          return wc.isCrashed() || wc.isLoading() ? null : wc.executeJavaScript(s).catch(() => null);
        }, js),
      again = () => inPage('!window.before && !!document.getElementById("cont")');
    await inPage('window.before = 1; setTimeout(() => location.reload(), 50); 1');
    await until('7：読み直して、［続きから］が出る', again);
    await inPage('window.before = 1');
    await b.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer());
    await until('7：描く所が落ちた後、［続きから］が出る', again);
  }
  await b.kill();

  // 3. 途中で切れた保存
  if (!PACKED) {
    writeFileSync(SAVE, readFileSync(SAVE, 'utf8').slice(0, 200));
    const c = await start();
    ok(await c.page.evaluate(() => !!document.getElementById('cont')), '3：保存が切れている時に、控えから続けられない');
    await c.kill();
    for (const f of readdirSync(join(dir, 'save'))) writeFileSync(join(dir, 'save', f), 'x');
    const d = await start();
    ok(!(await d.page.evaluate(() => !!document.getElementById('cont'))), '3：両方壊れている時に、空から始まらない');
    ok(
      readdirSync(join(dir, 'save')).some((f) => f.includes('.broken-')),
      '3：壊れた保存を、残さずに捨てた',
    );
    await d.kill();
  }

  // 4・6. ライセンスを読み、設定を変えて、すぐ終了
  const e = await start();
  await click(e.page, '#licB');
  await until('6：ライセンスの一覧が出る', async () => (await text(e.page, '#intropanel')).includes('three.js'));
  await click(e.page, '#lic0');
  ok((await text(e.page, '#intropanel')).includes('1 / '), '6：ライセンスの本文が出ない');
  await shot(e.page, 'licence');
  await click(e.page, '#licBack');
  await click(e.page, '#licBack');
  const snd = saved()?.al_snd;
  await click(e.page, '#setB');
  await e.page.evaluate(() => {
    document.querySelector('#intropanel button[data-set="snd"]')?.click();
    document.getElementById('setBack')?.click();
    document.getElementById('quitB')?.click();
  });
  const code = await Promise.race([e.gone, nap(20000).then(() => '終わらない')]);
  const { api } = JSON.parse(readFileSync(join(ROOT, 'app/store.json'), 'utf8')),
    urls = Array.from({ length: runs }, (_, i) => readFileSync(netLog(i + 1), 'utf8').match(/"url":"(?:https?|wss?):[^"]*"/g) ?? []).flat(),
    away = urls.filter((u) => !/^"url":"\w+:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u) && !(api && u.startsWith(`"url":"${api}`)));
  ok(!away.length, `6：外へつなごうとした（${[...new Set(away)].slice(0, 5).join(' ')}）`);
  ok(code === 0, `4：［終了］で、きれいに終わらない（${code}）`);
  ok(saved()?.al_snd !== undefined && saved().al_snd !== snd, `4：閉じる直前に変えた設定が残らない（${snd} → ${saved()?.al_snd}）`);
} catch (e) {
  errs.push(String(e.stack ?? e));
}
if (errs.length) console.error('失敗：\n' + errs.join('\n'));
// 途中で止まった時は、アプリがまだ動いている。止めてから片付ける（Windows は、使っているファイルを消せないので、少し待ってやり直す）
if (live) stop(live);
rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
if (errs.length) process.exit(1);
console.log(`アプリ版（${PACKED ? '配る形' : 'そのまま'}）：起動・保存・落ちた後・壊れた保存・一時停止・全画面・終了：OK`);
process.exit(0);
