// 言葉（日本語・英語）。ゲームの中では、文言も名前も日本語のまま持ち、画面に出す時に say で、選んだ言葉に引く。
// 日本語の文をそのまま鍵にして、src/lib/lang/ の表を引く（日本語の時は、表を引かずにそのまま返す。なので、状態・保存・指紋は言葉で変わらない）。
//   say('設定')・say`${名前}を倒した。`   画面に出す文。差し込む物（文字列）も、表にあれば引く
//   jp`${王}の墓`                         状態に持つ文（年代記・死因など）。日本語のまま返し、後で say に渡せば、その時の言葉に引ける
// 表の書き方（冠詞・複数の印）と、言葉の決まり（用語）は src/lib/lang/en.ts の頭。足りない文は tests/unit/lang.test.mjs と tests/english.mjs が見つける。
// ほかのモジュールを読まない（どの表のモジュールからも読まれるので、輪にならないように）。
// 言葉を足す時は、src/lib/lang/ に表を置き、LANGS に1行足す。
import { EN } from './lang/en.ts';

interface Lang {
  name: string;
  /** 文の表。無ければ日本語のまま */
  table: Readonly<Record<string, string>> | null;
}
/** 選べる言葉（鍵は BCP 47 の言葉の部分） */
export const LANGS: Readonly<Record<string, Lang>> = {
  ja: { name: '日本語', table: null },
  en: { name: 'English', table: EN },
};
/** 今の言葉（cur）と、その文の表（table）、表に無かった文（missing。テストが見る） */
export const lang: { cur: string; table: Lang['table']; missing: Set<string> } = { cur: 'ja', table: null, missing: new Set() };

type Arg = string | number | undefined;
/** 文を、印（先頭の色付きの文字や枠）と本文に分けた物。印は表の鍵に入れない（同じ文を、印の色ごとに訳さずに済む） */
const HEAD = /^(?:\s*<(?:b|span)[^>]*>[^<\u3001-\u30ff\u3400-\u9fff\uff01-\uff60]*<\/(?:b|span)>\s*|\s*\{\d+\}(?=\s)\s*|\s+)*/;
const TAIL = /(?:<\/span>|\s)*$/;
const JA = /[\u3001-\u30ff\u3400-\u9fff\uff01-\uff60]/;
export interface Key {
  /** 印の部分（{0} の形で、差し込む所を持つ） */
  head: string;
  /** 表の鍵。差し込む所は {0} から数え直す */
  key: string;
  tail: string;
  /** 印の部分にある、差し込む所の数 */
  off: number;
}
/** 差し込む所を {0}・{1}… と書いた文を、印と鍵に分ける */
export function splitKey(s: string): Key {
  const head = HEAD.exec(s)?.[0] ?? '',
    rest = s.slice(head.length),
    tail = TAIL.exec(rest)?.[0] ?? '',
    off = (head.match(/\{\d+\}/g) ?? []).length;
  const body = rest.slice(0, rest.length - tail.length);
  return { head, key: off ? body.replace(/\{(\d+)\}/g, (_m, n: string) => `{${Number(n) - off}}`) : body, tail, off };
}
/** テンプレートの文字の部分を、{0}・{1}… でつないだ物 */
export const joinHoles = (q: readonly string[]): string => q.reduce((a, s, i) => a + (i ? `{${i - 1}}` : '') + s, '');

const plain = (q: readonly string[], a: readonly Arg[]): string => q.reduce((s, x, i) => s + (i ? String(a[i - 1]) : '') + x, '');
// テンプレートごとの鍵（同じ所のテンプレートは、いつも同じ配列なので、1回だけ作る）
const keys = new WeakMap<readonly string[], Key>();
// jp で作った文 → 作り方。後で say に渡された時に、差し込んだ物ごと引き直す。増え続けないように、古い物から捨てる
const made = new Map<string, readonly [readonly string[], readonly Arg[]]>();
const MADE_MAX = 600;

/** 頭のタグを飛ばした残り（最初の字を見るため） */
const afterTags = (s: string): string => /^(?:<[^>]*>)*(.*)$/s.exec(s)?.[1] ?? s;
const cap = (s: string): string => s.replace(/^((?:<[^>]*>)*)([a-z])/, (_m, a: string, b: string) => a + b.toUpperCase());
/** 英語の冠詞。大文字で始まる物（固有の名前）と、すでに冠詞の付いた物には付けない */
const article = (kind: string, s: string): string => {
  const w = afterTags(s);
  if (/^[A-Z]/.test(w) || /^(?:the|a|an|some\w*|your|its) /.test(w)) return s;
  return `${kind === 'the' ? 'the' : /^[aeiou]/.test(w) ? 'an' : 'a'} ${s}`;
};
/** 差し込む所の印（{the 0} など）に、値 v を入れる */
function fill(mark: string, v: string): string {
  switch (mark) {
    case '':
      return v;
    case 'the':
    case 'a':
      return article(mark, v);
    case 'The':
    case 'A':
      return cap(article(mark.toLowerCase(), v));
    case 'Cap':
      return cap(v);
    case 's':
      return v === '1' ? '' : 's';
    default:
      throw new Error(`文の表に、知らない印がある：${mark}`);
  }
}
const put = (tpl: string, args: readonly Arg[], off: number): string =>
  tpl.replace(/\{(?:([A-Za-z]+) )?(\d+)\}/g, (_m, mark: string | undefined, n: string) => {
    const v = args[Number(n) + off];
    return fill(mark ?? '', typeof v === 'string' ? word(v) : String(v ?? ''));
  });

// 年代記の名前（src/lib/history.ts の音の表）を、ローマ字にする
const KANA: Readonly<Record<string, string>> = {
  ア: 'a',
  カ: 'ka',
  サ: 'sa',
  タ: 'ta',
  ナ: 'na',
  ハ: 'ha',
  マ: 'ma',
  ラ: 'ra',
  ザ: 'za',
  ル: 'ru',
  ネ: 'ne',
  ケ: 'ke',
  セ: 'se',
  オ: 'o',
  ヴァ: 'va',
  イ: 'i',
  エ: 'e',
  ク: 'ku',
  シ: 'shi',
  ト: 'to',
  ミ: 'mi',
  ヤ: 'ya',
  ゼ: 'ze',
  ド: 'do',
  グ: 'gu',
  ベ: 'be',
  ン: 'n',
  ヌ: 'nu',
  ホ: 'ho',
  ジ: 'ji',
  ス: 's',
};
function roman(s: string): string | null {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const two = KANA[s.slice(i, i + 2)];
    const one = two === undefined ? KANA[s.charAt(i)] : two;
    if (one === undefined) return null;
    if (two !== undefined) i++;
    out += one;
  }
  // 終わりの「ル・ト」は、音を短くする（Sakaru → Sakar）
  if (out.length > 5) out = out.replace(/(r)u$/, '$1').replace(/(t)o$/, '$1');
  return cap(out);
}
// 作り方を覚えていない文（保存から読んだ、前の探索の獣の由来や、墓の死因など）は、表の鍵の形（{0}の{1} など）に当てはめて引く。
// 文字だけでは鍵の形にならない物（王の称号と名前・獣の名前）は、ここに書く
const FIXED: readonly (readonly [RegExp, string])[] = [
  [/^(第.の王)([ァ-ヶー]+)$/, '{0}{1}'],
  [/^(.+)、(.+?[のうきた])(獣|大蛇|蛾|竜|百足)$/, '{0}、{1}{2}'],
];
/** 差し込む所のある鍵と、差し込む所のまわりの文字（文字の多い物から） */
let shapes: { key: string; lit: string[]; at: number[] }[] | null = null;
function shapesOf(T: Readonly<Record<string, string>>): { key: string; lit: string[]; at: number[] }[] {
  shapes ??= Object.keys(T)
    .filter((k) => /\{\d+\}/.test(k) && JA.test(k))
    .map((key) => ({ key, lit: key.split(/\{\d+\}/), at: [...key.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1])) }))
    .sort((x, y) => y.lit.join('').length - x.lit.join('').length);
  return shapes;
}
/** 文字 lit の間に差し込まれた物の分け方を全部（「氷のハウンドの火の息」を「{0}の{1}」に当てはめると、2通り） */
function splits(s: string, lit: readonly string[]): string[][] {
  const [a = '', ...rest] = lit;
  if (!s.startsWith(a)) return [];
  const body = s.slice(a.length),
    next = rest[0];
  if (next === undefined) return body ? [] : [[]];
  if (rest.length === 1) return body.length > next.length && body.endsWith(next) ? [[body.slice(0, body.length - next.length)]] : [];
  const out: string[][] = [];
  for (let i = body.indexOf(next, 1); i > 0 && i < body.length; i = body.indexOf(next, i + 1))
    for (const r of splits(body.slice(i), rest)) out.push([body.slice(0, i), ...r]);
  return out;
}
const guessed = new Map<string, string | null>();
/** 表の鍵の形に当てはめて引く。差し込む物まで全部引けた時だけ返す。分け方がいくつもあれば、どれも表にそのままある物を先にする */
function guess(s: string, T: Readonly<Record<string, string>>): string | null {
  const was = guessed.get(s);
  if (was !== undefined) return was;
  const fit = (key: string, ways: string[][], at: readonly number[]): string | null => {
    const hit = T[key],
      exact = (w: string[]): boolean => w.every((x) => x in T || !JA.test(x));
    if (hit === undefined) return null;
    for (const w of [...ways.filter(exact), ...ways.filter((x) => !exact(x))]) {
      const args: string[] = [];
      for (const [i, x] of w.entries()) {
        const v = find(x, T);
        if (v === null) break;
        args[at[i] ?? i] = v;
      }
      if (args.filter((x) => x !== undefined).length === w.length) return put(hit, args, 0);
    }
    return null;
  };
  let out: string | null = null;
  for (const [re, k] of FIXED) {
    const g = re.exec(s);
    if (g) out ??= fit(k, [g.slice(1)], []);
  }
  if (out === null)
    for (const { key, lit, at } of shapesOf(T)) {
      if (!lit.every((x) => s.includes(x))) continue;
      out = fit(key, splits(s, lit), at);
      if (out !== null) break;
    }
  if (guessed.size > MADE_MAX) guessed.clear();
  guessed.set(s, out);
  return out;
}
/** 日本語の文 s を引く（表・作り方・ローマ字・タグの間ごと・鍵の形、の順に試す）。引けなければ null */
function find(s: string, T: Readonly<Record<string, string>>): string | null {
  if (!JA.test(s)) return s;
  const hit = T[s];
  if (hit !== undefined) return hit;
  const k = splitKey(s),
    h2 = T[k.key];
  if (h2 !== undefined) return word(k.head) + h2 + k.tail;
  const m = made.get(s);
  if (m) return fromTemplate(m[0], m[1]);
  if (k.key !== s) {
    const in2 = find(k.key, T);
    if (in2 !== null) return word(k.head) + in2 + k.tail;
  }
  const r = roman(s);
  if (r !== null) return r;
  if (s.includes('<')) return s.replace(/(^|>)([^<]+)/g, (_m, a: string, b: string) => a + word(b));
  return guess(s, T);
}
/** 差し込む文を、今の言葉に引く（引けなければ、そのまま出して、lang.missing に残す） */
function word(s: string): string {
  const T = lang.table;
  if (!T) return s;
  const r = find(s, T);
  if (r === null) lang.missing.add(s);
  return r ?? s;
}
function fromTemplate(q: readonly string[], a: readonly Arg[]): string {
  const T = lang.table;
  if (!T) return plain(q, a);
  let k = keys.get(q);
  if (!k) keys.set(q, (k = splitKey(joinHoles(q))));
  const hit = T[k.key];
  if (hit === undefined) {
    // 差し込む物だけの文（「{0}{1}」など、文字の部分に日本語が無い物）は、それぞれを引いてつなぐ
    if (q.some((x) => JA.test(x))) lang.missing.add(k.key);
    return plain(
      q,
      a.map((v) => (typeof v === 'string' ? word(v) : v)),
    );
  }
  return put(k.head, a, 0) + put(hit, a, k.off) + k.tail;
}
const isTpl = (s: string | readonly string[]): s is readonly string[] => typeof s !== 'string';
/** 画面に出す文を、今の言葉で返す（say('…') でも say`…${x}…` でも） */
export function say(s: string | readonly string[], ...a: readonly Arg[]): string {
  if (!isTpl(s)) return lang.table ? word(s) : s;
  return lang.table ? fromTemplate(s, a) : plain(s, a);
}
/** 見出しにする名前（英語では、初めの文字を大文字にする） */
export const sayTitle = (s: string | undefined): string => (lang.table ? cap(say(String(s))) : String(s));
/** 状態に持つ文を、日本語のまま作る。画面に出す時に say に渡すと、差し込んだ物ごと今の言葉になる */
export function jp(q: readonly string[], ...a: readonly Arg[]): string {
  const s = plain(q, a);
  made.delete(s);
  made.set(s, [q, a]);
  if (made.size > MADE_MAX)
    for (const k of made.keys()) {
      made.delete(k);
      break;
    }
  return s;
}

/** 言葉を k に変える（知らない言葉なら、変えない）。覚える時は keep */
export function setLang(k: string, keep: boolean): void {
  const l = LANGS[k];
  if (!l) return;
  lang.cur = k;
  lang.table = l.table;
  shapes = null;
  guessed.clear();
  document.documentElement.lang = k;
  // index.html に書いてある文（data-say の付いた部品の、文字と aria-label）。初めの日本語は、部品の data-ja に残す
  for (const el of document.querySelectorAll<HTMLElement>('[data-say]')) {
    const ja = (el.dataset['ja'] ??= el.getAttribute('aria-label') ?? el.textContent);
    if (el.hasAttribute('aria-label')) el.setAttribute('aria-label', say(ja));
    else el.textContent = say(ja);
  }
  if (!keep) return;
  try {
    localStorage.setItem('al_lang', k);
  } catch {
    // 残せない時（プライベートモードなど）は、残さないだけ
  }
}
/** 次（dir が -1 なら前）の言葉に変えて、残す */
export function stepLang(dir: number): void {
  const all = Object.keys(LANGS),
    i = all.indexOf(lang.cur);
  setLang(all[(i + dir + all.length) % all.length] ?? 'ja', true);
}
/** 言葉を決める：前に選んだ言葉、無ければ端末の言葉（日本語なら日本語、ほかは英語） */
export function loadLang(): void {
  let kept: string | null = null;
  try {
    kept = localStorage.getItem('al_lang');
  } catch {
    // 保存が使えない時は、端末の言葉にする
  }
  setLang(kept !== null && LANGS[kept] ? kept : navigator.language.toLowerCase().startsWith('ja') ? 'ja' : 'en', false);
}
