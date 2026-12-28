import { createHash } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

// 操作は毎回やり直す。中断までに写した PNG を使えるのは、その歩までの入力と
// 組み立て・写真・到着時の状態がそれぞれ前回と一致した場合だけ。
const hash = (data) => createHash('sha256').update(data).digest('hex');

export function photoRecord(file, settings) {
  const key = hash(JSON.stringify(settings)),
    record = file + '.json';
  let saved;
  try {
    const { state, stamp } = JSON.parse(readFileSync(record, 'utf8'));
    if (stamp === hash(key + state + hash(readFileSync(file)))) saved = state;
  } catch {
    // 書きかけ、または写真と記録のどちらかがないときは撮り直す。
  }
  return {
    reuse: !!saved,
    verify(state) {
      if (saved !== hash(JSON.stringify(state))) throw Error('同じ操作で違う状態になりました。--resume を外して調べてください：' + file);
    },
    save(current, png) {
      const state = hash(JSON.stringify(current));
      const part = record + '.' + process.pid + '.part';
      writeFileSync(part, JSON.stringify({ state, stamp: hash(key + state + hash(png)) }));
      renameSync(part, record);
    },
  };
}
