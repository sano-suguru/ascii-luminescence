// ライセンスの画面（タイトルの［ライセンス］）：組み立てが出す licenses.txt（tools/vite-plugins.mjs の licenses）を読み、名前の一覧と、1画面ずつめくる本文を出す。
// 別のタブを開かないので、パッドだけでも、アプリ版でも読める。
import { nth } from './array.ts';
import { say } from './lang.ts';
import { appShell } from './shell.ts';
import { boxText, wrapPlain } from './text.ts';

/** 1画面の行の数 */
const ROWS = 22;
interface Doc {
  title: string;
  body: string;
}
/** 読んだ文（null は読んでいる途中、読めなければ空の並び）、読み始めたか（asked）と、開いている物・画面の番号 */
const book: { docs: Doc[] | null; asked: boolean; at: number; page: number } = { docs: null, asked: false, at: -1, page: 0 };

/** licenses.txt を、見出し（= の線で挟んだ行）ごとに分ける */
export function splitDocs(text: string): Doc[] {
  const part = text.split(/^={20,}$/m).map((s) => s.trim()),
    out: Doc[] = [];
  for (let i = 1; i + 1 < part.length; i += 2) out.push({ title: nth(part, i), body: nth(part, i + 1) });
  return out;
}
const plain = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 本文を開いているか */
export const licenceOpen = (): boolean => book.at >= 0;
/** 本文から一覧に戻る（一覧を出している時は、何もせず false） */
export function licenceBack(): boolean {
  if (book.at < 0) return false;
  book.at = -1;
  return true;
}
/** el に描く。redraw は描き直し、back はタイトルに戻る */
export function buildLicencePanel(el: HTMLElement, redraw: () => void, back: () => void): void {
  if (!book.asked) {
    book.asked = true;
    void fetch('./licenses.txt')
      .then((r) => (r.ok ? r.text() : ''))
      .catch(() => '')
      .then((t) => {
        book.docs = splitDocs(t);
        redraw();
      });
  }
  const f = (t: string) => `<span class="f">${t}</span>`,
    row = (t: string) => `${f('|')} ${t}`,
    btn = (id: string, label: string) => `<button class="sl" id="${id}" type="button">[ ${label} ]</button>`,
    on = (id: string, fn: () => void) =>
      document.getElementById(id)?.addEventListener('click', () => {
        fn();
        redraw();
      });
  const docs = book.docs ?? [],
    doc = docs[book.at];
  if (!doc) {
    el.innerHTML = boxText([
      f(say('+-- ライセンス ---')),
      row(say('<span class="lab">このゲームに入っている、ほかの人が作った物のライセンス。</span>')),
      f('|'),
      ...(docs.length
        ? docs.map((d, i) => row(btn('lic' + i, plain(d.title))))
        : [row(book.docs ? say('読めなかった。少し待って、もう一度開いてください。') : say('読んでいる…'))]),
      ...(appShell()
        ? [f('|'), row(say('<span class="lab">Electron と Chromium の分は、ゲームのフォルダーの</span>')), row('LICENSES.chromium.html')]
        : []),
      f('|'),
      row(btn('licBack', say('もどる'))),
      f('+---'),
    ]);
    docs.forEach((_, i) =>
      on('lic' + i, () => {
        book.at = i;
        book.page = 0;
      }),
    );
    document.getElementById('licBack')?.addEventListener('click', () => {
      // 読めなかった時は、次に開いた時にもう一度読む
      if (book.docs && !book.docs.length) {
        book.docs = null;
        book.asked = false;
      }
      back();
    });
    return;
  }
  // 狭い画面（スマホの縦向き）では、短く折る
  const w = window.innerWidth < 600 ? 40 : 76,
    lines = doc.body.split('\n').flatMap((l) => (l.trim() ? wrapPlain(l.trimEnd(), w) : [''])),
    pages = Math.max(1, Math.ceil(lines.length / ROWS));
  book.page = Math.max(0, Math.min(pages - 1, book.page));
  const now = lines.slice(book.page * ROWS, (book.page + 1) * ROWS);
  while (now.length < ROWS) now.push('');
  el.innerHTML = boxText(
    [
      f(`+-- ${plain(doc.title)} ---`),
      ...now.map((l) => row(plain(l))),
      f('|'),
      row(
        (pages > 1 ? `${btn('licNext', say('次へ'))}  ${btn('licPrev', say('前へ'))}  ` : '') +
          btn('licBack', say('もどる')) +
          (pages > 1 ? `  <span class="lab">${book.page + 1} / ${pages}</span>` : ''),
      ),
      f('+---'),
    ],
    w + 2,
  );
  on('licNext', () => (book.page = (book.page + 1) % pages));
  on('licPrev', () => (book.page = (book.page + pages - 1) % pages));
  on('licBack', () => licenceBack());
}
