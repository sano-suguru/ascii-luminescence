import type { RoomEvent } from './state.ts';

export type Circle = Extract<RoomEvent, { type: 'tele' }>;
export const CROSSING_SECONDS = 0.55;
const signs = ['ᛞ', 'ᚱ', 'ᚺ'];

// 床の色が同じ組もある。離れた二つの陣に、同じ文字を残す。
export function circleSign(pairs: readonly { a: number; b: number }[], cell: number): string {
  return signs[pairs.findIndex(({ a, b }) => a === cell || b === cell)] ?? '*';
}

/** 陣を横切る間は元の場所に留まる。立ち止まると転移し、着いた陣から一度出るまで再発動しない。 */
export function stepCircle(ev: Circle, da: number, db: number, still: boolean, dt: number): number {
  if ((ev.lock === ev.a && da > 1.3) || (ev.lock === ev.b && db > 1.3)) ev.lock = -1;
  const from = da < 0.77 ? ev.a : db < 0.77 ? ev.b : -1;
  if (from < 0 || from === ev.lock || !still) {
    if (ev.wait) delete ev.wait;
    return -1;
  }
  if (!ev.wait || ev.wait.from !== from) ev.wait = { from, t: 0 };
  ev.wait.t += dt;
  if (ev.wait.t < CROSSING_SECONDS) return -1;
  delete ev.wait;
  ev.lock = from === ev.a ? ev.b : ev.a;
  return from;
}
