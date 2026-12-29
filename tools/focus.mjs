// 変更の途中で使う。変更したソースをテストが直接読んでいる所だけ拾う（ゲーム内の循環はたどらない）。
import { execFileSync, spawn } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parseAst } from 'vite';
import { localTool, vitestCmd } from './case-diff.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const byPath = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const unit = /^tests\/unit\/(.+)\.test\.(?:mjs|ts)$/;
export function changed(base = 'HEAD', cwd = ROOT) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe', maxBuffer: 16 * 1024 * 1024 });
  const tree = git('rev-parse', '--verify', '--end-of-options', base + '^{tree}').trim();
  // 改名では元の名前を読んでいるテストも確かめる。空白や改行のある名前を保つ。
  const names = git('diff', '--name-only', '-z', '--no-renames', tree, '--') + git('ls-files', '--others', '--exclude-standard', '-z');
  return [...new Set(names.split('\0').filter(Boolean))].sort(byPath);
}

function imports(file, source) {
  const found = new Set();
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    const name = node.source?.value;
    if (typeof name === 'string' && name.startsWith('.')) found.add(posix.join(posix.dirname(file), name));
    for (const child of Object.values(node)) visit(child);
  };
  visit(parseAst(source, { lang: file.endsWith('.ts') ? 'ts' : 'js', sourceType: 'module' }, file));
  return found;
}

export function selectTests(sources, files, extra = []) {
  const tests = [...sources.keys()].filter((file) => unit.test(file)).sort(byPath);
  const selected = new Set(),
    hits = new Set(),
    changes = new Set(files),
    graph = new Map();
  for (const name of extra) {
    const test = tests.find((file) => unit.exec(file)[1] === name);
    if (!test) throw Error('単体テストの名前を確かめてください（.test より前の名前） ' + name);
    selected.add(test);
  }
  for (const test of tests) {
    const seen = new Set();
    const visit = (file) => {
      if (seen.has(file)) return;
      seen.add(file);
      if (changes.has(file)) {
        selected.add(test);
        hits.add(file);
      }
      // テスト用の道具や、指紋に使う入力の読み込みも含める。
      if (!sources.has(file)) return;
      if (!graph.has(file)) graph.set(file, imports(file, sources.get(file)));
      for (const dep of graph.get(file)) visit(dep);
    };
    visit(test);
  }
  return { tests: [...selected].sort(byPath), unmatched: files.filter((f) => !hits.has(f)) };
}

const seconds = (t) => ((performance.now() - t) / 1000).toFixed(1);
async function check(steps) {
  const results = await Promise.all(
    steps.map(
      ([label, cmd, args]) =>
        new Promise((ok, fail) => {
          const t = performance.now(),
            p = spawn(cmd, args, { cwd: ROOT, stdio: 'inherit' });
          p.on('error', fail);
          p.on('close', (code) => {
            console.log(code === 0 ? '✓' : '✗', label, '（' + seconds(t) + '秒）');
            ok(code === 0);
          });
        }),
    ),
  );
  if (!results.every(Boolean)) throw Error('上の失敗を直してからもう一度試してください');
}

async function main() {
  const t = performance.now();
  const { values, positionals } = parseArgs({
    options: { base: { type: 'string' }, list: { type: 'boolean' }, help: { type: 'boolean' } },
    allowPositionals: true,
  });
  if (values.help) {
    console.log(
      'pnpm focus [--base origin/main] [--list] [テスト名 ...]\n既定は HEAD からの変更。テスト名は選んだものに追加。コミット前は pnpm check。',
    );
    return;
  }
  const files = changed(values.base),
    sources = new Map();
  for (const f of readdirSync(resolve(ROOT, 'tests/unit'), { recursive: true })) {
    if (!/\.(?:mjs|ts)$/.test(f)) continue;
    const file = 'tests/unit/' + f.replaceAll('\\', '/');
    sources.set(file, readFileSync(resolve(ROOT, file), 'utf8'));
  }
  const { tests, unmatched } = selectTests(sources, files, positionals);
  console.log('変更', files.length, '／ 直接読む単体テストと追加指定', tests.length, '\n' + tests.join(' '));
  if (unmatched.length) console.log('直接読むテストが見つからない変更', unmatched.join(' '));
  if (values.list) return;
  if (!tests.length) throw Error('対象がありません。例：pnpm focus draw view');
  // 削除・移動前のファイルは読まない。先頭が - や @ の名前もパスとして渡す。
  const present = files.filter((f) => lstatSync(resolve(ROOT, f), { throwIfNoEntry: false })?.isFile()).map((f) => './' + f);
  const fmt = present.filter((f) => /\.(?:[mc]?[jt]sx?|jsonc?|css|ya?ml)$/.test(f));
  const lint = present.filter((f) => /\.[mc]?[jt]sx?$/.test(f));
  const first = [['使う文字', process.execPath, ['tests/glyphs.mjs']]];
  if (fmt.length) first.push(['整形', ...localTool('oxfmt', ['--check', ...fmt])]);
  await check(first);
  const next = [
    ['単体テスト', ...vitestCmd(tests)],
    ['型', ...localTool('tsc', ['-p', '.'])],
  ];
  if (lint.length) next.push(['lint', ...localTool('oxlint', ['--type-aware', '-c', '.oxlintrc.json', ...lint])]);
  await check(next);
  console.log('focus（' + seconds(t) + '秒）。コミット前は pnpm check、動作や見た目を変えた時は pnpm verify と操作の確認も行う。');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
