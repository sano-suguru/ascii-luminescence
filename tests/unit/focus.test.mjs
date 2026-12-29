import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { changed, selectTests } from '../../tools/focus.mjs';

const files = new Map([
  ['tests/unit/draw.test.ts', "import { frames } from './scene.mjs';type Point=number;export const run=(n:Point)=>frames(n);"],
  ['tests/unit/scene.mjs', "export { frames } from '../../src/lib/draw.ts';import './helpers.mjs'"],
  ['tests/unit/helpers.mjs', "import './scene.mjs'"],
  ['tests/unit/step.test.mjs', "export const step=()=>import('../../src/lib/step.ts')"],
  ['tests/unit/view.test.mjs', "// import './scene.mjs'\nexport const title=\"import('../../src/lib/step.ts')\""],
]);
it('テスト内の循環、再公開、遅れて読む物を含む。コメントや同じ文字列には反応しない', () => {
  expect(selectTests(files, ['src/lib/draw.ts', 'src/lib/step.ts', 'src/lib/other.ts'])).toEqual({
    tests: ['tests/unit/draw.test.ts', 'tests/unit/step.test.mjs'],
    unmatched: ['src/lib/other.ts'],
  });
  expect(selectTests(files, ['tests/unit/helpers.mjs']).tests).toEqual(['tests/unit/draw.test.ts']);
});
it('テスト自身の変更と指定を合わせ、指定を誤った時は止まる', () => {
  expect(selectTests(files, ['tests/unit/view.test.mjs'], ['draw', 'draw']).tests).toEqual([
    'tests/unit/draw.test.ts',
    'tests/unit/view.test.mjs',
  ]);
  expect(() => selectTests(files, [], ['dra'])).toThrow('dra');
  expect(selectTests(files, []).tests).toEqual([]);
});
it('改名前・後、登録の前・後、新しいファイル、空白のある名前を拾い、無視された物は読まない', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'focus-'));
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  const write = (file, content) => writeFileSync(join(cwd, file), content);
  try {
    git('init', '--quiet');
    write('.gitignore', '*.tmp\n');
    write('one two.ts', 'old');
    write('before.ts', 'move');
    git('add', '.');
    const base = git('write-tree').toString().trim();
    git('mv', 'before.ts', 'after.ts');
    write('one two.ts', 'new');
    write('three.ts', 'add');
    write('skip.tmp', 'ignore');
    expect(changed(base, cwd)).toEqual(['after.ts', 'before.ts', 'one two.ts', 'three.ts']);
    expect(() => changed('--list', cwd)).toThrow();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
