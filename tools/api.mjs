#!/usr/bin/env node
// オンラインの API を、手元の本物の実行環境（workerd）と仮のデータベース（D1）で動かす。外にはつながらず、本番には触らない。
//   node tools/api.mjs [--port 8787] [--dir .build/api]   公開用の版（dist/）と API を、同じ所で配る。Ctrl+C で終わる
//   node tools/api.mjs --off                              公開用の設定（wrangler.jsonc）のまま。データベースを書くまでは、API は「切れている」と答える
// データは --dir に残る（消せば空から始まる）。テスト（tests/online.mjs）は startApi を使い、毎回空から始める。
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(import.meta.dirname, '..'),
  LOCAL = join(ROOT, 'worker/local.jsonc'),
  PUBLIC = join(ROOT, 'wrangler.jsonc'),
  CLI = join(ROOT, 'node_modules/wrangler/bin/wrangler.js');

const freePort = () =>
  new Promise((ok) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
const wrangler = (conf, args) =>
  spawn(process.execPath, [CLI, ...args, '--config', conf], {
    cwd: ROOT,
    // 使った記録を送らない・新しい版を調べに行かない・聞き返さない
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
    // wrangler は workerd などを子に持つ。まとめて止められるように、組にする
    detached: true,
  });

/** 表を作ってから、API を立ち上げる。{ url, close } を返す（dir を渡さなければ、終わる時にデータも消す。off は、公開用の設定のまま。page が false なら、dist/ の代わりに空のフォルダーを配る：dist/ が無くても、途中で組み立て直しても動く） */
export async function startApi({ port, dir, off = false, page = true } = {}) {
  const data = dir ? resolve(dir) : mkdtempSync(join(tmpdir(), 'al-api-')),
    at = port ?? (await freePort());
  const wait = (p, until) =>
    new Promise((ok, ng) => {
      let out = '';
      const see = (d) => {
        out += d;
        if (until && out.includes(until)) ok(out);
      };
      p.stdout.on('data', see);
      p.stderr.on('data', see);
      p.on('error', ng);
      p.on('exit', (code) => (code === 0 && !until ? ok(out) : ng(new Error(`wrangler が終わった（${code}）\n${out}`))));
    });
  if (!off) await wait(wrangler(LOCAL, ['d1', 'migrations', 'apply', 'local', '--local', '--persist-to', data]));
  const none = join(data, 'none');
  if (!page) mkdirSync(none, { recursive: true });
  const p = wrangler(off ? PUBLIC : LOCAL, [
    'dev',
    '--local',
    '--ip',
    '127.0.0.1',
    '--port',
    String(at),
    '--persist-to',
    data,
    ...(page ? [] : ['--assets', none]),
  ]);
  await wait(p, 'Ready on');
  return {
    url: `http://127.0.0.1:${at}`,
    close: async () => {
      const gone = new Promise((ok) => p.once('close', ok)),
        stop = (sig) => {
          if (p.pid === undefined) return;
          try {
            process.kill(-p.pid, sig);
          } catch {
            // もう終わっている
          }
        };
      stop('SIGTERM');
      // 固まっていて終わらない時（動いている間に dist/ を組み立て直した時など）は、力ずくで止める
      const late = setTimeout(stop, 5000, 'SIGKILL');
      await gone;
      clearTimeout(late);
      if (!dir) rmSync(data, { recursive: true, force: true });
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => {
    const i = process.argv.indexOf(k);
    return i > 0 ? process.argv[i + 1] : d;
  };
  const api = await startApi({
    port: Number(arg('--port', 8787)),
    dir: arg('--dir', join(ROOT, '.build/api')),
    off: process.argv.includes('--off'),
  });
  console.log(`API とゲーム：${api.url}/（Ctrl+C で終わる）`);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => void api.close().then(() => process.exit(0)));
}
