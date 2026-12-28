// 更新中のクラッシュに備え、書き終えるまで元の保存を残す。
// 同期中のロックや未対応の新版を破損扱いすると、古い控えで別の端末の進行まで上書きしてしまう。
import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const SAVE_VERSION = 1;
const checksum = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16);
export const isSaveData = (data) =>
  !!data &&
  typeof data === 'object' &&
  !Array.isArray(data) &&
  Object.entries(data).every(([key, value]) => /^al_[a-z]+$/.test(key) && typeof value === 'string');

function readWithRetry(file) {
  for (let n = 1; ; n++) {
    try {
      return readFileSync(file, 'utf8');
    } catch (e) {
      if (n >= 10) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}
// null は未作成、undefined は破損。ロックと新しい形式は例外で呼び出し側に伝える。
function readCandidate(file) {
  if (!existsSync(file)) return null;
  const text = readWithRetry(file);
  let record;
  try {
    record = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof record?.v === 'number' && record.v > SAVE_VERSION) throw new Error(`新しい版のゲームの保存です（${record.v}）`);
  return record?.v === SAVE_VERSION && isSaveData(record.data) && record.sum === checksum(record.data) ? record.data : undefined;
}
export function readSave(file, now = Date.now()) {
  const broken = [];
  for (const candidate of [file, `${file}.new`, `${file}.bak`]) {
    const data = readCandidate(candidate);
    if (data) return data;
    if (data === undefined) broken.push(candidate);
  }
  // 原本を退避できなければ、空のデータで上書きせずに止める。
  for (const path of broken) renameSync(path, `${path}.broken-${now}`);
  return {};
}
export function writeSave(file, data) {
  if (!isSaveData(data)) throw new Error('保存の中身の形が違う');
  mkdirSync(dirname(file), { recursive: true });
  const fd = openSync(`${file}.new`, 'w');
  try {
    writeFileSync(fd, JSON.stringify({ v: SAVE_VERSION, sum: checksum(data), data }));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  // 控えは、今の物が読める時だけ作り直す（壊れた物で、良い控えをつぶさない）
  const previous = readCandidate(file);
  // 終了時に周期保存と同じ変更をもう一度受け取っても、一つ前の状態に戻せるようにする。
  if (previous && !isDeepStrictEqual(previous, data)) copyFileSync(file, `${file}.bak`);
  renameSync(`${file}.new`, file);
}
