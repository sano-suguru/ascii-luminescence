// 長い比較を途中からやり直せるよう、勝敗が確定した周だけを残す。
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

function digest(...parts) {
  const h = createHash('sha256');
  for (const group of parts) for (const part of group) h.update(String(part.length) + ':').update(part);
  return h.digest('hex');
}

function filesIn(root, dir) {
  return readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((item) => item.isFile())
    .map((item) => relative(root, join(item.parentPath, item.name)));
}

// --rev の写真では、操作は今の作業場所、ゲーム本体は前の版で組み立てた物を使う。
export function testVersion(root, browserVersion, tools, buildRoot = root) {
  const files = ['tests/lib.mjs', 'tests/fonts.conf', 'pnpm-lock.yaml', ...tools];
  const byPath = (a, b) => (a === b ? 0 : a < b ? -1 : 1);
  return digest(
    [browserVersion, process.version, process.platform, process.arch],
    contents(root, files.sort(byPath)),
    contents(buildRoot, filesIn(buildRoot, '.build/test').sort(byPath)),
  );
}

export function playVersion(root, browserVersion) {
  return testVersion(root, browserVersion, ['tools/play.mjs', ...filesIn(root, 'tools/play')]);
}

function* contents(dir, files) {
  for (const file of files) {
    yield file;
    yield readFileSync(join(dir, file));
  }
}

// 最大1000枚。照合のために一度に全画像を読み込まない。
function* evidence(dir, trace, shots) {
  if (!trace) return;
  const log = readFileSync(join(dir, 'trace.json'));
  const { photos, steps } = JSON.parse(log);
  const wanted = shots.filter((n) => n <= steps);
  if (JSON.stringify(photos) !== JSON.stringify(wanted)) throw new Error('歩の記録と写真が一致しない');
  yield log;
  yield* contents(
    dir,
    wanted.map((n) => String(n).padStart(7, '0') + '.png'),
  );
}

export function playRecord(dir, settings) {
  const file = join(dir, 'result.json');
  const clean = (r) => r && r.seed === settings.opt.seed && r.errors === 0 && (r.result === '勝ち' || r.result === '倒れた');
  const stamp = (r) => digest([JSON.stringify(settings), JSON.stringify(r)], evidence(dir, settings.trace, settings.shots));
  function write(data) {
    mkdirSync(dir, { recursive: true });
    const writing = file + '.' + process.pid + '.part';
    writeFileSync(writing, JSON.stringify(data));
    renameSync(writing, file);
  }
  return {
    // やり直した周が失敗・中断した場合に、その前の勝敗が復活しないようにする。
    start() {
      write({ pending: true });
    },
    save(result) {
      if (!clean(result)) return;
      write({ result, stamp: stamp(result) });
    },
    load() {
      try {
        const { result, stamp: previous } = JSON.parse(readFileSync(file, 'utf8'));
        return clean(result) && previous === stamp(result) ? result : null;
      } catch {
        // 書きかけの記録や、写真を捨てた周は、最初から走らせる。
        return null;
      }
    },
  };
}
