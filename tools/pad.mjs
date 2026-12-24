// ゲームパッドを真似る部品：ページを開く前に padInit を動かすと、navigator.getGamepads が、まねのパッド（標準の並び。window.__pad で押す）を1つ返す。
// 初めはつながっていない。1回押すか倒すと、本物と同じくつながる（gamepadconnected の知らせも出す）。振動は、頼まれた物を window.__pad.rumbles に残す。

/** 標準の並び（W3C の Standard Gamepad）のボタンの番号 */
export const PAD = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  SELECT: 8,
  START: 9,
  L3: 10,
  R3: 11,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
};

/** ページの中で動く（外の名前を使わない） */
export function padInit() {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    axes = [0, 0, 0, 0],
    rumbles = [];
  let on = false;
  const pad = {
    index: 0,
    id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)',
    mapping: 'standard',
    timestamp: 0,
    get connected() {
      return on;
    },
    buttons,
    axes,
    vibrationActuator: {
      playEffect: (type, o) => {
        rumbles.push({ type, ...o });
        return Promise.resolve('complete');
      },
      reset: () => Promise.resolve('complete'),
    },
  };
  const connect = (v) => {
    if (on === v) return;
    on = v;
    const e = new Event(v ? 'gamepadconnected' : 'gamepaddisconnected');
    Object.defineProperty(e, 'gamepad', { value: pad });
    window.dispatchEvent(e);
  };
  Object.defineProperty(navigator, 'getGamepads', {
    configurable: true,
    value: () => (on ? [pad, null, null, null] : [null, null, null, null]),
  });
  window.__pad = {
    rumbles,
    connect,
    set: (i, value) => {
      connect(true);
      buttons[i].value = value;
      buttons[i].pressed = value > 0.1;
      buttons[i].touched = value > 0;
      pad.timestamp++;
    },
    axes: (at, x, y) => {
      connect(true);
      axes[at] = x;
      axes[at + 1] = y;
      pad.timestamp++;
    },
  };
}
