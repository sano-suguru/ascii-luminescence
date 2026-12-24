// 言葉（src/lib/lang.ts）と英語の表（src/lib/lang/en.ts）：ゲームの中の日本語の文を全部拾い、表に英語があるかを調べる（無ければ、その文を挙げて落とす）。
// 差し込む所・印・使わなくなった文・英語に残った日本語と、保存から読んだ文の引き直し、名前のローマ字、端末の言葉も確かめる。
// 実際の画面に日本語が残っていないかと、枠からはみ出さないかは tests/english.mjs。
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseAst } from 'vite';
import { EN } from '../../src/lib/lang/en.ts';
import { joinHoles, jp, splitKey, lang, loadLang, say, sayTitle, setLang } from '../../src/lib/lang.ts';
import { ALTAR_W, PACK_SLOT } from '../../src/lib/hud.ts';
import { runeChip } from '../../src/lib/inventory.ts';
import { BLESS } from '../../src/lib/progress.ts';
import { RUNE_DEF, TRAITS, detailLines } from '../../src/lib/runes.ts';
import { visW, wrapPlain } from '../../src/lib/text.ts';

const SRC = join(import.meta.dirname, '../../src'),
  LIB = join(SRC, 'lib'),
  JA = /[\u3001-\u30ff\u3400-\u9fff\uff01-\uff60]/;
/** 遊ぶ人の画面に出ない日本語だけのファイル（開発用・エラーの説明・描く物の部品） */
const DEV = 'debug auto diag testapi array shaders text tunes build lang save light'.split(' ').map((n) => `${n}.ts`);
/** 画面に出ない、文ごとの例外 */
const SKIP = new Set([
  // 文字の画像を先に作るための並び
  '←→！：？［］',
]);
/** ゲームの中の、日本語を含む文の鍵 → 書いてあるファイル */
const found = new Map();
const add = (s, file) => {
  const { key } = splitKey(s);
  if (JA.test(key) && !SKIP.has(key) && !found.has(key)) found.set(key, file);
};
function visit(x, file) {
  if (Array.isArray(x)) {
    for (const y of x) visit(y, file);
    return;
  }
  if (typeof x !== 'object' || x === null) return;
  if (x.type) {
    const callee = x.callee?.name ?? '',
      args = x.arguments ?? [];
    // must・lookup の2つ目からと Error の文は、止まった時の説明（開発用）
    if (x.type === 'CallExpression' && callee === 'must') return visit(args[0], file);
    if (x.type === 'CallExpression' && callee === 'lookup') return visit(args.slice(0, 2), file);
    if (x.type === 'NewExpression' && callee.endsWith('Error')) return;
    if (x.type === 'Literal' && typeof x.value === 'string') add(x.value, file);
    if (x.type === 'TemplateLiteral') add(joinHoles(x.quasis.map((q) => q.value.cooked)), file);
  }
  for (const [k, v] of Object.entries(x)) if (k !== 'type') visit(v, file);
}
for (const f of readdirSync(LIB, { recursive: true }).map(String))
  if (f.endsWith('.ts') && !f.startsWith('lang/') && !DEV.includes(f))
    visit(parseAst(readFileSync(join(LIB, f), 'utf8'), { lang: 'ts', sourceType: 'module' }, f), f);
for (const m of readFileSync(join(SRC, 'index.html'), 'utf8').matchAll(/<\w+[^>]*\sdata-say\b[^>]*>[^<]*/g)) {
  const s = /aria-label="([^"]*)"/.exec(m[0])?.[1] ?? m[0].replace(/^<[^>]*>/, '');
  add(s, 'index.html');
}
// 年代記の名前の音（1〜2文字のカタカナ）は、表でなくローマ字で引く（下の「名前」で確かめる）
const syllable = (k) => /^[ァ-ヶー]{1,2}$/.test(k);

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const store = new Map();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) });
  vi.stubGlobal('document', { documentElement: { lang: '' }, querySelectorAll: () => [] });
});
afterEach(() => {
  setLang('ja', false);
  lang.missing.clear();
  vi.unstubAllGlobals();
});

describe('英語の表', () => {
  it('ゲームの中の日本語の文に、全部英語がある', () => {
    expect(found.size).toBeGreaterThan(1000);
    expect([...found].filter(([k]) => !(k in EN) && !syllable(k)).map(([k, f]) => `${f}：${k}`)).toEqual([]);
  });
  it('使っていない文が残っていない', () => {
    // 差し込む物だけの文は、文字の部分に日本語が無いので、拾えない
    expect(Object.keys(EN).filter((k) => JA.test(k) && !found.has(k))).toEqual([]);
  });
  it('差し込む所の数が同じで、印は決まった物だけ、英語に日本語が残っていない', () => {
    const holes = (s) => [...new Set([...s.matchAll(/\{(?:[A-Za-z]+ )?(\d+)\}/g)].map((m) => m[1]))].toSorted(cmp).join(),
      bad = Object.entries(EN).filter(
        ([k, v]) =>
          holes(k) !== holes(v) ||
          [...v.matchAll(/\{([^}]*)\}/g)].some((m) => !/^(?:(?:the|The|a|A|Cap|s) )?\d+$/.test(m[1] ?? '')) ||
          (JA.test(v) && k !== '言葉（Language）'),
      );
    expect(bad).toEqual([]);
  });
  it('タグの開きと閉じが、日本語と同じ', () => {
    const tags = (s) =>
      [...s.matchAll(/<\/?\w+/g)]
        .map((m) => m[0])
        .toSorted(cmp)
        .join();
    expect(Object.entries(EN).filter(([k, v]) => tags(k) !== tags(v))).toEqual([]);
  });
});

describe('引き方', () => {
  it('日本語の時は、書いたまま返す', () => {
    expect(say`${'大鼠'}を倒した。`).toBe('大鼠を倒した。');
    expect(say('設定')).toBe('設定');
  });
  it('状態に持った文も、後から英語で引ける。作り方を覚えていなくても、形から引く', () => {
    const king = jp`${'第三の王'}${'ジタ'}`,
      text = jp`${king}の治世、民は百日のあいだ灯りの祭りを続けた。`;
    setLang('en', false);
    const want = 'In the reign of Third King Jita, the people kept a festival of lamps for a hundred days.';
    expect(text).toBe('第三の王ジタの治世、民は百日のあいだ灯りの祭りを続けた。');
    expect(say(text)).toBe(want);
    // 覚えておく数（MADE_MAX）より多く作って、作り方を忘れさせる
    expect(Array.from({ length: 700 }, (_, i) => jp`${i}`)).toHaveLength(700);
    expect(say(text)).toBe(want);
    expect([...lang.missing]).toEqual([]);
  });
  it('保存から読んだ文も、名前の中の「の」で分け違えずに引く。冠詞も付く', () => {
    setLang('en', false);
    for (const [ja, en] of [
      ['氷のハウンドの火の息', "frost hound's fire breath"],
      ['第三の王ジタの戴冠を描いた彫刻。', 'A carving of the crowning of Third King Jita.'],
      ['六本脚の獣（見本）', 'six-legged beast (sample)'],
      ['何か', 'something unknown'],
    ])
      expect(say(ja)).toBe(en);
    expect(say`${'年老いた竜'}の目の色が変わった。攻めが激しくなる！`).toBe("The elder dragon's eyes change. Its attacks grow fiercer!");
    expect(say`${'深みの主'}を倒した。${''}`.trim()).toBe('You defeated the Lord of the Deep.');
    expect([...lang.missing]).toEqual([]);
  });
  it('表に無い文は、日本語のまま出して、missing に残す', () => {
    setLang('en', false);
    expect(say('どこにも無い文')).toBe('どこにも無い文');
    expect([...lang.missing]).toEqual(['どこにも無い文']);
  });
  it('見出しは大文字で始める', () => {
    setLang('en', false);
    expect(sayTitle('獣')).toBe('Beast');
  });
});

describe('枠に収まるか', () => {
  // 装備の画面は PACK_W、レベルアップと祭壇の画面は ALTAR_W。はみ出した文は、画面で黙って切られる
  const fit = (W, rows) => rows.filter((r) => visW(r) > W).map((r) => `${visW(r) - W} マス多い：${r.replace(/<[^>]*>/g, '')}`);
  it.each(['ja', 'en'])('%s：ルーンと武器の説明・名前', (k) => {
    setLang(k, false);
    const types = Object.keys(RUNE_DEF).filter((t) => ['atk', 'elem', 'trig', 'mod', 'body'].includes(RUNE_DEF[t].cat)),
      runes = types.map((t) => ({ type: t, uid: 1, traits: [], strong: false }));
    expect(
      fit(
        ALTAR_W - 4,
        runes.flatMap((r) => detailLines(r)),
      ),
    ).toEqual([]);
    // 3行目より後ろの説明は出ない
    expect(types.filter((t) => RUNE_DEF[t].cat !== 'atk' && wrapPlain(say(RUNE_DEF[t].desc), ALTAR_W - 8).length > 2)).toEqual([]);
    const chips = (body) => runes.filter((r) => (RUNE_DEF[r.type].cat === 'body') === body).map((r) => runeChip(r, ''));
    expect(fit(PACK_SLOT, chips(false))).toEqual([]);
    expect(fit(Math.floor(PACK_SLOT * 1.5), chips(true))).toEqual([]);
  });
  it.each(['ja', 'en'])('%s：武器の特性の説明', (k) => {
    setLang(k, false);
    const rows = Object.entries(TRAITS).flatMap(([w, T]) =>
      Object.keys(T).flatMap((t) => [1, 3, 5].map((lv) => detailLines({ type: w, uid: 1, traits: [{ k: t, lv }] })[2])),
    );
    expect(rows.length).toBeGreaterThan(50);
    expect(fit(ALTAR_W - 4, rows)).toEqual([]);
  });
  it.each(['ja', 'en'])('%s：恩恵の説明は4行まで', (k) => {
    setLang(k, false);
    expect(Object.values(BLESS).filter((B) => [1, 2].some((l) => wrapPlain(say(B.d(l)), ALTAR_W - 10).length > 4))).toEqual([]);
  });
});

describe('初めの言葉', () => {
  it.each([
    ['ja', null, 'ja'],
    ['ja-JP', null, 'ja'],
    ['en-US', null, 'en'],
    ['fr-FR', null, 'en'],
    ['ja-JP', 'en', 'en'],
    ['en-US', 'ja', 'ja'],
    ['ja-JP', 'こわれた値', 'ja'],
  ])('端末が %s、残した値が %s なら %s', (device, kept, want) => {
    vi.stubGlobal('navigator', { language: device });
    if (kept) store.set('al_lang', kept);
    loadLang();
    expect(lang.cur).toBe(want);
    expect(document.documentElement.lang).toBe(want);
  });
});

describe('折り返し', () => {
  it('英語は、単語の途中で折らない', () => {
    const L = wrapPlain('A two-handed greatsword. Wide sweeps, and a huge charged slash', 20);
    expect(L.join(' ')).toBe('A two-handed greatsword. Wide sweeps, and a huge charged slash');
    expect(L.every((l) => visW(l) <= 20)).toBe(true);
  });
  it('日本語は、幅のとおりに折る', () => {
    expect(wrapPlain('両手で持つ大剣', 6)).toEqual(['両手で', '持つ大', '剣']);
  });
});
