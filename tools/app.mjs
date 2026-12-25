#!/usr/bin/env node
// アプリ版（Electron。app/）の組み立て。
//   node tools/app.mjs                    Web の部分を組み立てて、そのまま起動する（手元で試す用）
//   node tools/app.mjs --pack linux       .build/release/linux-unpacked/ に、配る形で出す（win なら win-unpacked/。両方は linux,win）
//   node tools/app.mjs --pack linux --keep  Web の部分の組み立てを飛ばす
//   node tools/app.mjs --steam            Steam に上げる時の台本（SteamPipe の .vdf）を .build/steam/ に書く（上げるのは人。docs/STEAM_APP.md）
// 版・Steam の App ID とデポの番号・オンラインの API のある所は、全部 app/store.json に書く（0 と空のままでも組み立てられ、遊べる）。
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(import.meta.dirname, '..'),
  need = createRequire(import.meta.url),
  json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8')),
  PACK = join(root, '.build/pack'),
  RELEASE = join(root, '.build/release');
/** 出したフォルダー */
export const outDir = (os) => join(RELEASE, `${os}-unpacked`);
/** 実行ファイル（ここから動かす時の Electron） */
export const electronBin = () => need('electron');

/** Web の部分を .build/app/ に組み立てる */
export async function buildWeb() {
  const { build } = await import('vite');
  await build({ configFile: join(root, 'vite.config.mjs'), mode: 'app', logLevel: 'warn' });
}
/** 配る形にする。os は 'linux' か 'win' */
export async function pack(os) {
  const store = json('app/store.json'),
    { build, Platform } = need('electron-builder');
  // 入れる物だけを集めた、小さなパッケージを作る（リポジトリの node_modules やソースを入れない）
  rmSync(PACK, { recursive: true, force: true });
  mkdirSync(PACK, { recursive: true });
  for (const f of ['main.mjs', 'savefile.mjs', 'preload.cjs']) cpSync(join(root, 'app', f), join(PACK, f));
  cpSync(join(root, '.build/app'), join(PACK, 'web'), { recursive: true });
  writeFileSync(
    join(PACK, 'package.json'),
    JSON.stringify({
      name: 'ascii-luminescence',
      productName: 'ASCII LUMINESCENCE',
      version: store.version,
      description: 'ASCII LUMINESCENCE',
      author: 'ASCII LUMINESCENCE',
      type: 'module',
      main: 'main.mjs',
    }),
  );
  const icon = join(root, '.build/app/icon-512.png');
  await build({
    targets: (os === 'win' ? Platform.WINDOWS : Platform.LINUX).createTarget('dir'),
    projectDir: root,
    publish: 'never',
    config: {
      appId: 'game.ascii-luminescence',
      productName: 'ASCII LUMINESCENCE',
      electronVersion: json('node_modules/electron/package.json').version,
      directories: { app: PACK, output: RELEASE },
      // electron-builder は、依存が無いと、上のフォルダーの依存まで集めるので外す（要る物は、組み立てた web/ に入っている）
      files: ['**/*', '!**/node_modules/**'],
      asar: true,
      // 更新は Steam がするので、アプリに更新の設定を入れない
      publish: null,
      npmRebuild: false,
      nodeGypRebuild: false,
      buildDependenciesFromSource: false,
      // ゲームの外から中身を差し替えたり、Node として使ったりする口を閉じる
      electronFuses: {
        runAsNode: false,
        enableCookieEncryption: false,
        enableNodeOptionsEnvironmentVariable: false,
        enableNodeCliInspectArguments: false,
        onlyLoadAppFromAsar: true,
      },
      electronLanguages: ['en-US', 'ja'],
      linux: {
        icon,
        executableName: 'ascii-luminescence',
        category: 'Game',
        extraFiles: [{ from: join(root, 'app/launch.sh'), to: 'launch.sh' }],
      },
      win: { icon, executableName: 'ascii-luminescence' },
    },
  });
  return outDir(os);
}
/** SteamPipe の台本を書く */
function steam() {
  const { steamAppId: id, steamDepots: d, version } = json('app/store.json'),
    dir = join(root, '.build/steam');
  if (!id || !d.windows || !d.linux)
    throw new Error('app/store.json に、Steam の App ID（steamAppId）とデポの番号（steamDepots）を書いてください');
  for (const os of ['linux', 'win']) if (!existsSync(outDir(os))) throw new Error(`${outDir(os)} が無い。先に --pack linux,win`);
  mkdirSync(dir, { recursive: true });
  const depot = (n, os) =>
    `    "${n}"\n    {\n      "ContentRoot" "${outDir(os)}"\n      "FileMapping" { "LocalPath" "*" "DepotPath" "." "Recursive" "1" }\n    }\n`;
  writeFileSync(
    join(dir, 'app_build.vdf'),
    `"AppBuild"\n{\n  "AppID" "${id}"\n  "Desc" "${version}"\n  "BuildOutput" "${join(dir, 'log')}"\n  "Depots"\n  {\n${depot(d.windows, 'win')}${depot(d.linux, 'linux')}  }\n}\n`,
  );
  console.log(join(dir, 'app_build.vdf'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2),
    at = argv.indexOf('--pack');
  if (argv.includes('--steam')) steam();
  else {
    const list = at >= 0 ? (argv[at + 1] ?? '').split(',') : [];
    if (at >= 0 && (!list.length || list.some((o) => o !== 'linux' && o !== 'win')))
      throw new Error('--pack の後は linux か win（両方は linux,win）');
    if (!argv.includes('--keep')) await buildWeb();
    for (const os of list) console.log('出した：', await pack(os));
    if (at < 0) spawn(electronBin(), [join(root, 'app/main.mjs')], { stdio: 'inherit' }).on('close', (c) => process.exit(c ?? 0));
  }
}
