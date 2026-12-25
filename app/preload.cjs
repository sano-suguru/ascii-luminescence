// アプリの窓の中で、ページより先に走る所（ページとは分けた世界で動く）。
// - 保存：ファイルの中身を、ページが読む前に localStorage に入れ、変わったら、ファイルに書くように main.mjs に渡す。
//   この窓の localStorage は、窓を閉じると消える（main.mjs の PART）。残る保存は、ファイルだけ。
// - ページに渡す窓口 window.alApp：終了・全画面・前面から外れた知らせ（使うのは src/lib/shell.ts）。
const { contextBridge, ipcRenderer } = require('electron');

/** 変わったかを見る間（ミリ秒）。落ちた時に失うのは、最大でこの分 */
const EVERY = 500;
const isOurs = (k) => /^al_[a-z]+$/.test(k) && k !== 'al_probe';
const snap = () => {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && isOurs(k)) out[k] = localStorage.getItem(k) ?? '';
  }
  return out;
};
const same = (a, b) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};

const start = ipcRenderer.sendSync('start');
for (const k of Object.keys(snap())) if (!(k in start.save)) localStorage.removeItem(k);
for (const [k, v] of Object.entries(start.save)) localStorage.setItem(k, v);
let last = snap(),
  bad = false,
  onBad = null;
const wrote = (ok) => {
  // 書けない間は、書くたびに知らせる（いつ画面に出すかは、src/lib/shell.ts が決める）
  if (!ok) onBad?.();
  bad = !ok;
};
setInterval(() => {
  const now = snap();
  if (same(now, last) && !bad) return;
  last = now;
  ipcRenderer.invoke('save', now).then(wrote, () => wrote(false));
}, EVERY);
// 閉じる・読み直す時は、書き終わるまで待つ
window.addEventListener('pagehide', () => {
  const now = snap();
  if (!same(now, last) || bad) wrote(ipcRenderer.sendSync('save-now', now));
  last = now;
});

contextBridge.exposeInMainWorld('alApp', {
  deck: start.deck,
  full: () => ipcRenderer.sendSync('full?'),
  setFull: (on) => ipcRenderer.send('full', !!on),
  quit: () => ipcRenderer.send('quit'),
  onAway: (fn) => ipcRenderer.on('away', () => fn()),
  onFull: (fn) => ipcRenderer.on('full', () => fn()),
  onSaveError: (fn) => {
    onBad = fn;
  },
});
