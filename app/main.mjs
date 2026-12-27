// 保存先は Steam Cloud の設定と一致させる。窓の大きさや全画面の設定は端末ごとに残す。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BrowserWindow, Menu, app, dialog, ipcMain, net, protocol, screen, session } from 'electron';
import { isSaveData, readSave, writeSave } from './savefile.mjs';

const NAME = 'RUNE & WICK',
  /** この窓だけの置き場（persist: が付かないので、ディスクには残らない。残る保存はファイルだけ） */
  PART = 'game',
  WEB = join(import.meta.dirname, app.isPackaged ? 'web' : '../.build/app'),
  DECK = process.env['SteamDeck'] === '1';

app.setName(NAME);
// 改題前のセーブと Steam Cloud の同期先を引き続き使う。
app.setPath('userData', process.env['AL_DATA'] || join(app.getPath('appData'), 'ASCII LUMINESCENCE'));
const DATA_DIR = app.getPath('userData'),
  SAVE_FILE = join(DATA_DIR, 'save', 'save.json'),
  WINDOW_SETTINGS_FILE = join(DATA_DIR, 'window.json');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
// 音を、クリックを待たずに鳴らせるようにする（パッドだけで始めると、ブラウザは「操作した」と数えないため）
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

/** 窓の前の大きさ・全画面（無い・壊れている時は、全画面で始める） */
function readWindowSettings() {
  try {
    const o = JSON.parse(readFileSync(WINDOW_SETTINGS_FILE, 'utf8'));
    const n = (v, d) => (Number.isFinite(v) ? Math.round(v) : d);
    return { full: o.full !== false, w: Math.max(960, n(o.w, 1280)), h: Math.max(600, n(o.h, 800)) };
  } catch {
    return { full: true, w: 1280, h: 800 };
  }
}
function writeWindowSettings(o) {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(WINDOW_SETTINGS_FILE, JSON.stringify(o));
  } catch {
    // 窓の大きさは、覚えられなくても遊べる
  }
}

/** app://game/ のファイルを返す（組み立てた物の外は読ませない） */
function serve(req) {
  const u = new URL(req.url),
    path = normalize(join(WEB, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname)));
  if (u.host !== 'game' || !path.startsWith(WEB + sep)) return new Response('', { status: 404 });
  return net.fetch(pathToFileURL(path).href).catch(() => new Response('', { status: 404 }));
}

/** 保存を書く。書けたか */
function save(data) {
  try {
    writeSave(SAVE_FILE, data);
    return true;
  } catch (e) {
    console.error('保存を書けない：', e);
    return false;
  }
}

/** 保存を読む。壊れた保存を残しておけない時は、空の保存で上書きしないように、知らせて終わる */
function load() {
  try {
    return readSave(SAVE_FILE);
  } catch (e) {
    const ja = app.getLocale().startsWith('ja');
    dialog.showErrorBox(
      NAME,
      `${ja ? '保存のファイルを扱えないため、終わります。' : 'The save file could not be handled, so the game will close.'}\n${SAVE_FILE}\n${String(e)}`,
    );
    app.exit(1);
    return {};
  }
}

function createWindow() {
  const ses = session.fromPartition(PART),
    w = readWindowSettings(),
    area = screen.getPrimaryDisplay().workAreaSize;
  // つづりを調べる辞書を、外から取りに行かせない（使わない既定の置き場も、起動の時に取りに行く）
  for (const x of [ses, session.defaultSession]) {
    x.setSpellCheckerEnabled(false);
    x.setSpellCheckerLanguages([]);
  }
  ses.protocol.handle('app', serve);
  ses.setPermissionRequestHandler((_c, what, ok) => ok(what === 'pointerLock' || what === 'fullscreen'));
  ses.setPermissionCheckHandler((_c, what) => what === 'pointerLock' || what === 'fullscreen');
  const win = new BrowserWindow({
    title: NAME,
    width: Math.min(w.w, area.width),
    height: Math.min(w.h, area.height),
    minWidth: 960,
    minHeight: 600,
    fullscreen: w.full || DECK,
    backgroundColor: '#04030a',
    show: false,
    autoHideMenuBar: true,
    icon: join(WEB, 'icon-512.png'),
    webPreferences: {
      session: ses,
      preload: join(import.meta.dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      spellcheck: false,
    },
  });
  const wc = win.webContents,
    setFull = (on) => {
      win.setFullScreen(on);
    },
    keep = () => {
      const b = win.getNormalBounds();
      writeWindowSettings({ full: win.isFullScreen(), w: b.width, h: b.height });
    };
  win.once('ready-to-show', () => win.show());
  // 閉じる途中にも届くので、ページがもう無い時は送らない
  const tell = (what) => wc.isDestroyed() || wc.send(what);
  win.on('blur', () => tell('away'));
  for (const e of ['enter-full-screen', 'leave-full-screen']) win.on(e, () => win.isDestroyed() || (keep(), tell('full')));
  win.on('close', keep);
  // 描画を復旧するための再読み込みは許可する。
  wc.on('will-navigate', (e) => e.url === wc.getURL() || e.preventDefault());
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  // F11 と Alt+Enter で、全画面と窓を切り替える
  wc.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown' || k.isAutoRepeat || !(k.key === 'F11' || (k.key === 'Enter' && k.alt))) return;
    e.preventDefault();
    setFull(!win.isFullScreen());
  });
  // 描く所が落ちたら、読み直して、保存した所から続けられるようにする（続けて落ちる時は、閉じる）
  let fell = 0;
  wc.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit') return;
    if (Date.now() - fell < 30000) {
      app.quit();
      return;
    }
    fell = Date.now();
    setImmediate(() => wc.reload());
  });
  // 読み直した時（描く所が落ちた後など）も、ファイルから読む
  ipcMain.on('start', (e) => (e.returnValue = { save: load(), deck: DECK }));
  ipcMain.handle('save', (_e, data) => isSaveData(data) && save(data));
  ipcMain.on('save-now', (e, data) => (e.returnValue = isSaveData(data) && save(data)));
  ipcMain.on('full?', (e) => (e.returnValue = win.isFullScreen()));
  ipcMain.on('full', (_e, on) => setFull(on === true));
  ipcMain.on('quit', () => win.close());
  void win.loadURL('app://game/index.html');
  return win;
}

// 2つ目を立ち上げたら、開いている方を前に出す（同じ保存を、2つの窓が書き合わないように）
if (!app.requestSingleInstanceLock()) app.quit();
else {
  Menu.setApplicationMenu(null);
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    const win = createWindow();
    app.on('second-instance', () => {
      if (win.isMinimized()) win.restore();
      win.focus();
    });
  });
}
