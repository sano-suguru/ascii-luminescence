// 伝言。状態の入れ物 msgs（伝言の一覧）に頼り、画面の #log に書く。
// 1秒ごとの描き直し（古い伝言を薄くして消す）は、src/lib/boot.ts の boot の setInterval が呼ぶ。
import { must, nth } from './array.ts';
import { say } from './lang.ts';
import { clamp } from './rng.ts';
import { msgs } from './state.ts';

/** 伝言を出す（html。新しい3つまで残す） */
export function msg(html: string): void {
  const text = say(html),
    now = performance.now(),
    last = msgs[msgs.length - 1];
  // 群れの一体ずつが同じ文を出す時は、1行にまとめて数を添える
  if (last?.html === text && now - last.t < 6000) {
    last.n = (last.n ?? 1) + 1;
    last.t = now;
    renderLog();
    return;
  }
  msgs.push({ html: text, t: now });
  if (msgs.length > 3) msgs.shift();
  renderLog();
}
/** 伝言を描き直す（13秒たった物は消す。古い物ほど薄く、7秒を過ぎると5秒かけて消える） */
export function renderLog(): void {
  const now = performance.now();
  while (msgs.length && (now - nth(msgs, 0).t) / 1000 > 13) msgs.shift();
  must(document.getElementById('log'), '伝言の欄 #log').innerHTML = msgs
    .map((m, i) => {
      const age = (now - m.t) / 1000,
        rank = msgs.length - 1 - i;
      const o = (1 - rank * 0.3) * clamp(1 - (age - 7) / 5, 0, 1);
      return `<div class="m" style="opacity:${o.toFixed(2)}">${m.html}${m.n ? ` <span class="lab">x${m.n}</span>` : ''}</div>`;
    })
    .join('');
}
