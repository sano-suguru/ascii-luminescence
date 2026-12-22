// 見回し方の設定（src/lib/lookset.ts）：速さの段で横も縦も同じだけ速くなり、反転は縦だけを逆にし、選んだ段が残って読める。
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LOOKSET, MOUSE, cycleMouse, loadLookset, mouseK, toggleFlip, turnBy } from '../../src/lib/lookset.ts';
import { player } from '../../src/lib/state.ts';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  Object.assign(LOOKSET, { mouse: 2, flip: false });
  player.yaw = player.pitch = 0;
});
afterEach(() => vi.unstubAllGlobals());

it('ふつうの段では、右へ動かすと右を、下へ動かすと下を向く', () => {
  turnBy(100, 50, mouseK(0.0022));
  expect(player.yaw).toBeCloseTo(-0.22);
  expect(player.pitch).toBeCloseTo(-0.11);
});
it('反転すると、縦だけが逆になる', () => {
  toggleFlip();
  turnBy(100, 50, mouseK(0.0022));
  expect(player.yaw).toBeCloseTo(-0.22);
  expect(player.pitch).toBeCloseTo(0.11);
});
it('段を回すと速くなり、端の次は一番遅い段に戻る', () => {
  const seen = MOUSE.speeds.map(() => {
    cycleMouse();
    return mouseK(1);
  });
  expect(seen).toEqual([1.4, 2, 0.5, 0.75, 1]);
});
it('選んだ段と反転は残り、次に開いた時に読める。壊れた値なら初めのまま', () => {
  cycleMouse();
  toggleFlip();
  Object.assign(LOOKSET, { mouse: 2, flip: false });
  loadLookset();
  expect(LOOKSET).toEqual({ mouse: 3, flip: true });
  Object.assign(LOOKSET, { mouse: 2, flip: false });
  store.set('al_mouse', '9');
  store.set('al_flip', 'x');
  loadLookset();
  expect(LOOKSET).toEqual({ mouse: 2, flip: false });
});
it('見上げる・見下ろす限りを越えない', () => {
  turnBy(0, 1e5, 0.0022);
  expect(player.pitch).toBe(-1.35);
});
