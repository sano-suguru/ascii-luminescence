// 歩く向きの入力：キー（WASD と矢印の上下）か、指・パッドのスティック（thumb.stick）を、右 st・前 fw にして返す。歩く・転がる・網から抜ける処理が読む。
import { keys, thumb } from './state.ts';

/** 歩こうとしている向き [右, 前]。キーなら -1・0・1、スティックなら倒し具合（どちらも -1 から 1） */
export function steer(): [st: number, fw: number] {
  const s = thumb.stick,
    k = keys;
  if (s) return [s[0], -s[1]];
  return [(k['KeyD'] ? 1 : 0) - (k['KeyA'] ? 1 : 0), (k['KeyW'] || k['ArrowUp'] ? 1 : 0) - (k['KeyS'] || k['ArrowDown'] ? 1 : 0)];
}
