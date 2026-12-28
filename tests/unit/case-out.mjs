// AL_CASES_OUT を指定すると比較用に指紋を欄ごとに分ける。その実行では通常の指紋と一致しなくてよい。
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { keyedRand, withLookRand } from '../../src/lib/random.ts';

// 内部の改名で指紋を変えないよう、記録時だけ元のキーと順序を使う。
const statsKeys = { startedAtSeconds: 't0', initialReactionCount: 'book0' };
export const snapshotRunStats = (stats) =>
  stats && Object.fromEntries(Object.entries(stats).map(([key, value]) => [statsKeys[key] ?? key, value]));

const dir = () => process.env.AL_CASES_OUT || '';

/** 指紋の元の文を書き出す（行頭から呼び出し、名前は全テストで重ならない文字列を直接書く） */
export function caseOut(name, text) {
  if (dir()) writeFileSync(join(dir(), `${name}.txt`), text);
}

/**
 * 状態の文（JSON）の指紋。書き出す時は、上の欄ごと（fight などの入れ物は、その中の欄ごと）の指紋にし、
 * 生き物（key と ty を持つ物）は1体ずつ、欄ごとの指紋にする（どの生き物の、どの欄が違うかを見られるように）
 */
export function stateFp(text, hash) {
  if (!dir()) return hash(text);
  const h = (v) => hash(JSON.stringify(v) ?? 'undefined');
  const mob = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, k === 'key' ? v : h(v)]));
  const isMob = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && 'key' in v && 'ty' in v;
  const o = JSON.parse(text),
    out = {};
  for (const [k, v] of Object.entries(o)) {
    if (Array.isArray(v) && v.some(isMob)) out[k] = v.map((m) => (isMob(m) ? mob(m) : h(m)));
    else if (v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 64)
      out[k] = Object.fromEntries(Object.entries(v).map(([q, x]) => [q, h(x)]));
    else out[k] = h(v);
  }
  return out;
}

// 階層を問わず除外するため、ゲーム進行に関わる値に同じ名前を使わない。
export const VISUAL_KEYS = new Set([
  'form',
  'formSleep',
  'drawForm',
  'bodyFor',
  'midFor',
  'debris',
  'rallyMotes',
  'p',
  'pN',
  'bp',
  'dyn',
  'inst',
  'dn',
  'glyphCount',
  'chunksDrawn',
  'mr',
]);

/**
 * 関数を、tick の段の中と同じように呼ぶ（look で包んだ見た目の所は、別の並びから引く）。場合の道具は関数を段の外から直に呼ぶので、
 * 包まないと、look の中で引く回数が変わった時に、続く遊びの乱数がずれる。k は、呼んだ順の番号（見た目用の並びの鍵）
 */
export const asPhase = (k, fn) => withLookRand(() => keyedRand('look case', k), fn);
