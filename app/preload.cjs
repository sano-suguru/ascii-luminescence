// この窓の localStorage は終了時に消える。ゲームが読む前に復元し、終了前にファイルへ反映する。
const { contextBridge, ipcRenderer } = require('electron');

const SAVE_INTERVAL_MS = 500;
const isGameKey = (k) => /^al_[a-z]+$/.test(k) && k !== 'al_probe';
const snapshot = () => {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && isGameKey(k)) out[k] = localStorage.getItem(k) ?? '';
  }
  return out;
};
const sameSnapshot = (a, b) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};

const start = ipcRenderer.sendSync('start');
for (const k of Object.keys(snapshot())) if (!(k in start.save)) localStorage.removeItem(k);
for (const [k, v] of Object.entries(start.save)) localStorage.setItem(k, v);
let lastSnapshot = snapshot(),
  saving = false,
  saveFailed = false,
  onSaveError = null;
function syncSave(beforeClose = false) {
  const data = snapshot();
  if (sameSnapshot(data, lastSnapshot) && !saveFailed && !(beforeClose && saving)) return;
  lastSnapshot = data;
  saving = !beforeClose;
  const handleSaveResult = (ok) => {
    // 古い変更への返事が、終了時に確かめた結果を上書きしないようにする。
    if (lastSnapshot !== data) return;
    saving = false;
    saveFailed = !ok;
    if (!ok) onSaveError?.();
  };
  // 終了時だけは IPC の完了を待たないと最後の変更が失われる。
  if (beforeClose) handleSaveResult(ipcRenderer.sendSync('save-now', data));
  else ipcRenderer.invoke('save', data).then(handleSaveResult, () => handleSaveResult(false));
}
setInterval(syncSave, SAVE_INTERVAL_MS);
window.addEventListener('beforeunload', () => syncSave(true));
window.addEventListener('pagehide', () => syncSave(true));

contextBridge.exposeInMainWorld('alApp', {
  deck: start.deck,
  full: () => ipcRenderer.sendSync('full?'),
  setFull: (on) => ipcRenderer.send('full', !!on),
  quit: () => {
    // 終了を頼んだ後の窓では、pagehide まで保存の通信ができるとは限らない。
    syncSave(true);
    ipcRenderer.send('quit');
  },
  onAway: (fn) => ipcRenderer.on('away', () => fn()),
  onFull: (fn) => ipcRenderer.on('full', () => fn()),
  onSaveError: (fn) => {
    onSaveError = fn;
  },
});
