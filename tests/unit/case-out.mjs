// 指紋を取る単体テストの、場合の書き出し（tools/case-diff.mjs が使う）。
// 環境変数 AL_CASES_OUT が無い時は、何もしない（caseOut）・今までどおりの指紋を返す（stateFp）。
// ある時は、指紋の元の文を <AL_CASES_OUT>/<名前>.txt に書き、状態は指紋の代わりに欄ごとの指紋にする
// （なので、その時は指紋のテストが落ちる。tools/case-diff.mjs は、テストの成否を見ずに書き出しだけを比べる）。
// 見た目だけの欄の一覧（VISUAL_KEYS）と、関数を tick の段と同じように呼ぶ asPhase も置く。
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { keyedRand, withLookRand } from '../../src/lib/random.ts';

const dir = () => process.env.AL_CASES_OUT || '';

/** 指紋の元の文を書き出す（名前は、テストのファイルの中で重ならない物にする） */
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

/**
 * 遊びの指紋の元の文に入れない、見た目だけの欄（各 *-cases.mjs の text が、この名前の欄を書き出さない）。
 * 見た目を作り直すたびに遊びの指紋が落ちないように。見た目の良し悪しは、図鑑と画面写真と目視で見る（docs/TESTING.md）。
 * 生き物の形（form・formSleep・drawForm）・図鑑で写す形（bodyFor・midFor）・崩れた体の文字（debris）・立ち直りの粒（rallyMotes）・
 * 粒子の配列（p・pN）と、書き直した粒子の配列の長さ（bp）・描く文字の配列と数（dyn・inst・dn）・描いた文字と区切りの数（glyphCount・chunksDrawn）・見た目の乱数を引いた数（mr）。
 * 名前だけで、どの深さの欄でも外すので、遊びの欄に同じ名前を付けない
 */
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
