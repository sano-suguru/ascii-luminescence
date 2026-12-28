import { it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { playRecord, playVersion, testVersion } from '../../tools/play/record.mjs';
import { photoRecord } from '../../tools/scene-record.mjs';

let dir;
const run = {
  version: 'a',
  opt: { seed: 1, skill: 'expert', weapon: null, maxMin: 100 },
  draw: false,
  locale: 'ja-JP',
  trace: false,
  shots: [],
};
const result = { seed: 1, result: '勝ち', errors: 0 };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'rw-record-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('条件まで一致して勝敗のついた周だけ引き継ぐ', () => {
  const f = playRecord(dir, run);
  expect(f.load()).toBeNull();
  for (const outcome of [{ result: 'エラー' }, { ...result, errors: 1 }, { result: 'まだ' }]) {
    f.save(outcome);
    expect(f.load()).toBeNull();
  }
  f.save(result);
  expect(playRecord(dir, run).load()).toEqual(result);
  for (const change of [
    { version: 'b' },
    { locale: 'en-US' },
    { draw: true },
    { trace: true },
    { opt: { ...run.opt, seed: 2 } },
    { opt: { ...run.opt, maxMin: 120 } },
    { opt: { ...run.opt, weapon: 'bolt' } },
  ])
    expect(playRecord(dir, { ...run, ...change }).load()).toBeNull();
  f.save({ ...result, result: '倒れた' });
  expect(f.load()).toMatchObject({ result: '倒れた' });
  f.start();
  expect(f.load()).toBeNull();
  f.save({ ...result, errors: 1 });
  expect(f.load()).toBeNull();
  f.save({ ...result, seed: 2 });
  expect(f.load()).toBeNull();
  f.save(result);
  writeFileSync(join(dir, 'result.json'), '{');
  expect(f.load()).toBeNull();
});

it('経路や撮影済みの画像が欠けたり変わった時は撮り直す。勝敗が決まった後の写真は無くてよい', () => {
  const opt = { ...run, trace: true, shots: [1, 10] },
    f = playRecord(dir, opt);
  const photo = join(dir, '0000001.png'),
    trace = join(dir, 'trace.json');
  const log = JSON.stringify({ steps: 9, photos: [1] });
  writeFileSync(trace, log);
  writeFileSync(photo, 'a');
  f.save(result);
  expect(f.load()).toEqual(result);
  writeFileSync(trace, log + ' ');
  expect(f.load()).toBeNull();
  writeFileSync(trace, log);
  writeFileSync(photo, 'b');
  expect(f.load()).toBeNull();
  rmSync(photo);
  expect(f.load()).toBeNull();
});

it('未コミットの組み立てや操作の違いも区別する', () => {
  const version = () => playVersion(dir, '123');
  for (const path of ['tools/play', 'tests', '.build/test/assets']) mkdirSync(join(dir, path), { recursive: true });
  for (const path of [
    'tools/play.mjs',
    'tools/play/brain.mjs',
    'tests/lib.mjs',
    'tests/fonts.conf',
    'pnpm-lock.yaml',
    '.build/test/assets/game.js',
  ])
    writeFileSync(join(dir, path), 'a');
  const first = version();
  expect(first).toBe(version());
  expect(first).not.toBe(playVersion(dir, '124'));
  for (const path of ['tools/play/brain.mjs', 'tests/fonts.conf', 'pnpm-lock.yaml', '.build/test/assets/game.js']) {
    writeFileSync(join(dir, path), 'b');
    expect(version()).not.toBe(first);
    writeFileSync(join(dir, path), 'a');
  }
});

it('前の版の連写は、今の版の操作と前の版のゲームの両方を照合する', () => {
  const old = join(dir, 'old');
  for (const path of ['tools', 'tests', '.build/test', 'old/.build/test']) mkdirSync(join(dir, path), { recursive: true });
  for (const path of [
    'tools/scene.mjs',
    'tests/lib.mjs',
    'tests/fonts.conf',
    'pnpm-lock.yaml',
    '.build/test/app.js',
    'old/.build/test/app.js',
  ])
    writeFileSync(join(dir, path), 'a');
  const version = () => testVersion(dir, '123', ['tools/scene.mjs'], old);
  const first = version();
  writeFileSync(join(dir, '.build/test/app.js'), 'b');
  expect(version()).toBe(first);
  writeFileSync(join(old, '.build/test/app.js'), 'b');
  const rebuilt = version();
  expect(rebuilt).not.toBe(first);
  writeFileSync(join(dir, 'tools/scene.mjs'), 'b');
  expect(version()).not.toBe(rebuilt);
});

it('組み立て、入力、PNG、敵を照合する。書きかけは再利用しない', () => {
  const file = join(dir, 'ice.png');
  const png = Buffer.from([1, 2, 3]);
  const open = (steps = ['KeyW'], version = 'v1') => photoRecord(file, { steps, version });
  const first = { state: { hp: 40 }, monsters: [['O', 2, 2]] };
  expect(open().reuse).toBe(false);
  writeFileSync(file, png);
  open().save(first, png);
  const old = open();
  expect(old.reuse).toBe(true);
  old.verify(first);
  expect(() => old.verify({ ...first, monsters: [] })).toThrow('違う状態');
  expect(open(['KeyA']).reuse).toBe(false);
  expect(open(undefined, 'v2').reuse).toBe(false);
  writeFileSync(file, Buffer.from([1]));
  expect(open().reuse).toBe(false);
  writeFileSync(file, png);
  writeFileSync(file + '.json', '{');
  expect(open().reuse).toBe(false);
});
