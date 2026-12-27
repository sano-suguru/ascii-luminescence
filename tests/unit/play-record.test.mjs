import { it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { playRecord, playVersion } from '../../tools/play/record.mjs';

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
