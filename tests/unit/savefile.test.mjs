import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { isSaveData, readSave, writeSave } from '../../app/savefile.mjs';

let dir, file;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'al-save-'));
  file = join(dir, 'save/save.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const A = { al_run: 'あ'.repeat(5000), al_meta: '1' },
  B = { al_run: 'い', al_meta: '2' };

it('書いて読める。無い時は空', () => {
  expect(readSave(file)).toEqual({});
  writeSave(file, A);
  expect(readSave(file)).toEqual(A);
  writeSave(file, B);
  expect(readSave(file)).toEqual(B);
  expect(readdirSync(join(dir, 'save')).sort()).toEqual(['save.json', 'save.json.bak']);
});
it('今の物が途中で切れていたら、控えを使い、良い控えを壊れた物でつぶさない', () => {
  writeSave(file, A);
  writeSave(file, B);
  writeFileSync(file, readFileSync(file, 'utf8').slice(0, 40));
  expect(readSave(file)).toEqual(A);
  writeSave(file, B);
  expect(readSave(file)).toEqual(B);
  writeFileSync(file, 'x');
  expect(readSave(file)).toEqual(A);
});
it('保存の返事が届く前にもう一度同じデータが来ても、変更前の控えから戻せる', () => {
  writeSave(file, A);
  writeSave(file, B);
  writeSave(file, { al_meta: B.al_meta, al_run: B.al_run });
  expect(readSave(file)).toEqual(B);
  writeFileSync(file, 'x');
  expect(readSave(file)).toEqual(A);
});
it('名前を替える直前に落ちたら、書き終えていた .new を使う', () => {
  writeSave(file, A);
  renameSync(file, `${file}.new`);
  expect(readSave(file)).toEqual(A);
});
it('書いている途中に落ちたら、前の保存を使う', () => {
  writeSave(file, A);
  writeFileSync(`${file}.new`, '{"v":1,"sum":"');
  expect(readSave(file)).toEqual(A);
});
it('中身を書きかえると印が合わない。どれも読めない時は、消さずに名前を替えて残し、空から始める', () => {
  writeSave(file, B);
  writeFileSync(file, readFileSync(file, 'utf8').replace('い', 'う'));
  writeFileSync(`${file}.bak`, 'x');
  expect(readSave(file, 7)).toEqual({});
  expect(readdirSync(join(dir, 'save')).sort()).toEqual(['save.json.bak.broken-7', 'save.json.broken-7']);
});
it('開けない時と、後の版が書いた物の時は、控えに戻さずに例外を出す（どのファイルも変えない）', () => {
  writeSave(file, A);
  writeSave(file, B);
  const good = readFileSync(file, 'utf8');
  writeFileSync(file, good.replace('"v":1', '"v":2'));
  expect(() => readSave(file)).toThrow();
  rmSync(file);
  mkdirSync(file);
  expect(() => readSave(file)).toThrow();
  expect(readdirSync(join(dir, 'save')).sort()).toEqual(['save.json', 'save.json.bak']);
});
it('書けない時は例外を出し、前の保存は残る', () => {
  writeSave(file, A);
  mkdirSync(`${file}.new`);
  expect(() => writeSave(file, B)).toThrow();
  rmSync(`${file}.new`, { recursive: true });
  expect(readSave(file)).toEqual(A);
});
it('ゲームの物でない名前や、文字でない値は書かない', () => {
  expect([isSaveData(A), isSaveData({ x: '1' }), isSaveData({ al_a: 1 }), isSaveData([]), isSaveData(null)]).toEqual([
    true,
    false,
    false,
    false,
    false,
  ]);
  expect(() => writeSave(file, { x: '1' })).toThrow();
});
