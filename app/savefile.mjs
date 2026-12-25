// アプリの保存のファイル（1つの JSON）。書き込みの途中で落ちても、前の保存が残るようにする。
// - 書く時：別の名前（.new）に書き、ディスクに届くのを待ってから、今の物を控え（.bak）に回し、名前を替える。
// - 読む時：今の物・書き終えていた .new・控えの順に、壊れていない物を使う。どれも読めない時は、消さずに broken-… の名前で残し、空から始める。
// 中身は、ページの localStorage のうち、ゲームの物（al_ で始まる名前）だけ。壊れたかは、中身から計算した印（sum）で見分ける。
import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** 保存の形の版 */
const V = 1;
/** 中身の印 */
const sumOf = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16);
/** 保存してよい中身か（al_ で始まる名前と、文字の値だけ） */
export const okData = (x) =>
  !!x && typeof x === 'object' && !Array.isArray(x) && Object.entries(x).every(([k, v]) => /^al_[a-z]+$/.test(k) && typeof v === 'string');

/** 1つのファイルを読む。無ければ null、壊れていれば undefined */
function readOne(file) {
  if (!existsSync(file)) return null;
  try {
    const o = JSON.parse(readFileSync(file, 'utf8'));
    return o?.v === V && okData(o.data) && o.sum === sumOf(o.data) ? o.data : undefined;
  } catch {
    return undefined;
  }
}
/** 保存を読む（無い時も、どれも壊れている時も、空の中身。壊れた物を残せない時は例外：上書きで失わないように、呼ぶ側が止める） */
export function readSave(file, now = Date.now()) {
  const all = [file, `${file}.new`, `${file}.bak`],
    got = all.map(readOne);
  const at = got.findIndex((d) => d);
  if (at >= 0) return got[at];
  // 読めない物は、後から人が調べられるように残す（次に書く時に、上書きしないように名前を替える）
  for (const [i, d] of got.entries()) if (d === undefined) renameSync(all[i], `${all[i]}.broken-${now}`);
  return {};
}
/** 保存を書く（書けなければ例外。その時も、前の保存は残っている） */
export function writeSave(file, data) {
  if (!okData(data)) throw new Error('保存の中身の形が違う');
  mkdirSync(dirname(file), { recursive: true });
  const fd = openSync(`${file}.new`, 'w');
  try {
    writeFileSync(fd, JSON.stringify({ v: V, sum: sumOf(data), data }));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  // 控えは、今の物が読める時だけ作り直す（壊れた物で、良い控えをつぶさない）
  if (readOne(file)) copyFileSync(file, `${file}.bak`);
  renameSync(`${file}.new`, file);
}
