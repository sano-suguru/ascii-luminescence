import type { History } from './history.ts';
import { jp } from './lang.ts';
import { nth } from './array.ts';
import { visualRandom } from './random.ts';
import { PROPHECIES } from './world.ts';

// 読み返す時の言葉で組み立て直す。保存するのは、年代記と予言のどの行を読んだかだけ。
export interface Reading {
  ruler: number;
  past: number;
  future: number;
}

export function isReading(x: unknown): x is Reading {
  const index = (i: unknown, n: number) => typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < n;
  return (
    !!x &&
    typeof x === 'object' &&
    'ruler' in x &&
    index(x.ruler, 7) &&
    'past' in x &&
    index(x.past, 3) &&
    'future' in x &&
    index(x.future, PROPHECIES.length)
  );
}

export function chooseReading(h: History): Reading {
  return {
    ruler: Math.floor(visualRandom() * h.rulers.length),
    past: Math.floor(visualRandom() * 3),
    future: Math.floor(visualRandom() * PROPHECIES.length),
  };
}

export function verses(h: History, r: Reading): string[] {
  const ruler = h.rulers[r.ruler];
  if (r.past === 0 && !ruler) return [nth(PROPHECIES, r.future)];
  const past =
    r.past === 0 && ruler
      ? jp`${ruler.title}${ruler.name}の名を口にする者は、もういない。`
      : r.past === 1
        ? jp`${h.civ.name}の民が最後に見たものを、お前もやがて見るだろう。`
        : jp`${h.beast}は、まだどこかで眠っている。`;
  return [past, nth(PROPHECIES, r.future)];
}

export interface Recital {
  lines: string[];
  wait: number;
}

// 小画面は最新の伝言しか見えない。時を止めている間は進まず、戦闘中の新しい伝言を押し流さない。
export function nextVerse(s: Recital, dt: number, recent: boolean): string | undefined {
  if (dt <= 0) return;
  s.wait -= dt;
  if (s.wait > 0 || recent) return;
  s.wait = 3.4;
  return s.lines.shift();
}
