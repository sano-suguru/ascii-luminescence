import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { it, expect, vi } from 'vitest';

// 配布版でも使う preload をそのまま実行し、終了時に窓から何が送られるかを確かめる。
const source = readFileSync(new URL('../../app/preload.cjs', import.meta.url), 'utf8');
function launch() {
  const events = {},
    values = new Map(),
    sent = [];
  let app, tick, finish;
  const ipcRenderer = {
    sendSync(name, data) {
      if (name === 'start') return { save: { al_snd: '1' } };
      sent.push([name, data]);
      return true;
    },
    invoke(name, data) {
      sent.push([name, data]);
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
    send(name) {
      sent.push([name]);
    },
  };
  runInNewContext(source, {
    require: () => ({
      ipcRenderer,
      contextBridge: {
        exposeInMainWorld: (_, api) => {
          app = api;
        },
      },
    }),
    window: {
      addEventListener: (event, fn) => {
        events[event] = fn;
      },
    },
    localStorage: {
      get length() {
        return values.size;
      },
      key: (i) => Array.from(values.keys())[i],
      getItem: (key) => values.get(key),
      setItem: (key, v) => values.set(key, v),
      removeItem: (key) => values.delete(key),
    },
    setInterval: (fn) => {
      tick = fn;
    },
  });
  return { app, tick, values, sent, events, complete: (ok) => finish(ok) };
}

it('設定直後に終了しても、pagehide より前に変更を同期で渡す。直後の pagehide で二重に保存しない', () => {
  const { app, values, sent, events } = launch();
  values.set('al_snd', '2');
  values.set('al_probe', '1');
  values.set('other', '0');
  app.quit();
  expect(sent).toEqual([['save-now', { al_snd: '2' }], ['quit']]);
  events.beforeunload();
  events.pagehide();
  expect(sent).toHaveLength(2);
});

it('周期保存の返事待ちで終了しても、窓を閉じる前に保存を確かめる', () => {
  const { app, tick, values, sent, events } = launch();
  values.set('al_snd', '3');
  tick();
  app.quit();
  events.pagehide();
  expect(sent).toEqual([['save', { al_snd: '3' }], ['save-now', { al_snd: '3' }], ['quit']]);
});

it('周期保存に失敗した時は同じ値でも終了時に再試行する', async () => {
  const { app, tick, values, sent, complete } = launch();
  values.set('al_snd', '2');
  tick();
  const onError = vi.fn();
  app.onSaveError(onError);
  complete(false);
  await Promise.resolve();
  expect(onError).toHaveBeenCalledTimes(1);
  expect(sent).toEqual([['save', { al_snd: '2' }]]);
  app.quit();
  expect(sent.at(-2)).toEqual(['save-now', { al_snd: '2' }]);
  expect(sent.at(-1)).toEqual(['quit']);
});

it('終了の同期保存を済ませたら、前の送信に遅れて届いた失敗では控えを作り直さない', async () => {
  const { app, tick, values, sent, events, complete } = launch();
  const onError = vi.fn();
  app.onSaveError(onError);
  values.set('al_snd', '2');
  tick();
  values.set('al_snd', '3');
  events.beforeunload();
  complete(false);
  await Promise.resolve();
  events.pagehide();
  expect(onError).not.toHaveBeenCalled();
  expect(sent).toEqual([
    ['save', { al_snd: '2' }],
    ['save-now', { al_snd: '3' }],
  ]);
});

it('変更のない窓では終了のたびに控えを作り直さない。窓を直接閉じたり読み直したりする時も最後の変更を渡す', () => {
  const first = launch();
  first.tick();
  first.app.quit();
  expect(first.sent).toEqual([['quit']]);
  const second = launch();
  second.values.delete('al_snd');
  second.events.pagehide();
  expect(second.sent).toEqual([['save-now', {}]]);
});
