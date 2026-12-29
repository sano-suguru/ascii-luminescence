import { visW, wrapPlain } from './text.ts';

export const chronText = (s: string): string => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// 折る前の本文に装飾を混ぜない。折った各行を文字として書き出し、枠と強調は最後に足す。
export function chronicleLine(border: string, width: number) {
  return (text: string, indent = 1, emphasis?: 'bold' | 'gold', rest = ''): string[] => {
    if (visW(chronText(text + rest)) + 1 + indent > width)
      return wrapPlain(text + rest, width - 3).map((t) => border + '  ' + chronText(t));
    const body = chronText(text);
    const label =
      emphasis === 'bold' ? '<b>' + body + '</b>' : emphasis === 'gold' ? '<span style="color:#ffcf7a">' + body + '</span>' : body;
    return [border + ' '.repeat(indent) + label + chronText(rest)];
  };
}
