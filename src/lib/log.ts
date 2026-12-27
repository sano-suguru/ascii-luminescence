import { must, nth } from './array.ts';
import { say } from './lang.ts';
import { clamp } from './rng.ts';
import { logMessages } from './state.ts';

export function msg(html: string): void {
  const text = say(html),
    now = performance.now(),
    last = logMessages[logMessages.length - 1];
  // 群れの一体ずつが同じ文を出す時は、1行にまとめて数を添える
  if (last?.html === text && now - last.t < 6000) {
    last.n = (last.n ?? 1) + 1;
    last.t = now;
    renderLog();
    return;
  }
  logMessages.push({ html: text, t: now });
  if (logMessages.length > 3) logMessages.shift();
  renderLog();
}
export function renderLog(): void {
  const now = performance.now();
  while (logMessages.length && (now - nth(logMessages, 0).t) / 1000 > 13) logMessages.shift();
  must(document.getElementById('log'), '伝言の欄 #log').innerHTML = logMessages
    .map((m, i) => {
      const age = (now - m.t) / 1000,
        rank = logMessages.length - 1 - i;
      const o = (1 - rank * 0.3) * clamp(1 - (age - 7) / 5, 0, 1);
      return `<div class="m" style="opacity:${o.toFixed(2)}">${m.html}${m.n ? ` <span class="lab">x${m.n}</span>` : ''}</div>`;
    })
    .join('');
}
