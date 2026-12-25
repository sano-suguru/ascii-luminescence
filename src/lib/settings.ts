// 設定の画面の中身：設定の一覧（名前・今の値・変え方）。メニュー（src/lib/menu.ts）と、タイトルの枠（src/lib/intro.ts）の両方が、同じ一覧を出す。
// 設定を足す時は LIST に1行足す。値は、それぞれの持ち主（src/lib/screens.ts・lookset.ts・touchpad.ts・padset.ts・status.ts）が覚えて残す。
// 押すと次の段になる。パッドでは、左右で前後の段に動かせる（src/lib/padnav.ts が data-set を見て stepSetting を呼ぶ）。
import { nth } from './array.ts';
import { LANGS, lang, say, stepLang } from './lang.ts';
import { renderLog } from './log.ts';
import { LOOKSET, MOUSE, stepMouse, toggleFlip } from './lookset.ts';
import { type PadDial, padName, turnDial } from './padset.ts';
import { renderHotbar } from './hotbar.ts';
import { sizeMap } from './minimap.ts';
import { stepMusic, stepSnd } from './screens.ts';
import { SND_NAME } from './sound.ts';
import { MUS, SND, msgs, net, ui } from './state.ts';
import { canOnline, setOnline } from './online.ts';
import { CALM, stepCalm } from './calm.ts';
import { appShell } from './shell.ts';
import { cycleUi, renderStatus } from './status.ts';
import { padTo } from './text.ts';
import { TEXT, stepText } from './textsize.ts';
import { LOOK, lookLevel, stepLook } from './touchpad.ts';

/** 設定の1つ */
interface Setting {
  k: string;
  name: string;
  /** 今の値の名前 */
  now: () => string;
  /** dir（1 か -1）だけ段を動かす */
  step: (dir: number) => void;
  /** 出す時か（無ければ、いつも出す） */
  when?: () => boolean;
}
const pad = (k: PadDial, name: string): Setting => ({
  k: 'pad-' + k,
  name,
  now: () => padName(k),
  step: (dir) => turnDial(k, dir),
  when: () => ui.padOn,
});
const LIST: Setting[] = [
  {
    k: 'lang',
    name: '言葉（Language）',
    now: () => LANGS[lang.cur]?.name ?? '',
    step: (dir) => {
      stepLang(dir);
      // 出ている伝言は、前の言葉のままなので消す
      msgs.length = 0;
      renderLog();
      renderStatus();
      renderHotbar();
    },
  },
  {
    k: 'full',
    name: '窓と全画面',
    now: () => (appShell()?.full() ? say('全画面') : say('窓')),
    step: () => appShell()?.setFull(!appShell()?.full()),
    when: () => appShell()?.deck === false,
  },
  { k: 'snd', name: '音量', now: () => nth(SND_NAME, SND.lv), step: stepSnd },
  { k: 'bgm', name: '音楽', now: () => nth(SND_NAME, MUS.lv), step: stepMusic },
  { k: 'ui', name: '画面の表示', now: () => nth([say('通常'), say('最小'), say('なし')], ui.uiMode), step: (dir) => cycleUi(dir) },
  {
    k: 'text',
    name: '文字の大きさ',
    now: () => nth(TEXT.names, TEXT.lv),
    step: (dir) => {
      stepText(dir);
      sizeMap();
    },
    when: () => !ui.touch,
  },
  { k: 'calm', name: '揺れと光', now: () => say(nth(CALM.names, CALM.lv)), step: stepCalm },
  // 見回す速さは、マウス・指・パッドで別の段を持つ。使っている物だけを出す
  { k: 'mouse', name: 'マウスの見回す速さ', now: () => nth(MOUSE.names, LOOKSET.mouse), step: stepMouse, when: () => !ui.touch },
  { k: 'look', name: '指の見回す速さ', now: () => nth(LOOK.names, lookLevel()), step: stepLook, when: () => ui.touch },
  { k: 'flip', name: '上下の見回し', now: () => (LOOKSET.flip ? say('逆') : say('ふつう')), step: () => toggleFlip() },
  pad('look', 'パッドの見回す速さ'),
  pad('curve', 'スティックの効き方'),
  pad('dead', 'スティックの遊び'),
  pad('assist', '狙いの手助け'),
  pad('rumble', '振動'),
  // つなぐかを初めに選ぶのは、何を送るかを見せる［同じ世界］の画面（src/lib/intro.ts）。選んだ後だけ、ここで変えられる
  {
    k: 'net',
    name: 'オンライン',
    now: () => (net.on ? say('つなぐ') : say('切る')),
    step: () => setOnline(!net.on),
    when: () => canOnline() && net.on !== null,
  },
  {
    k: 'perf',
    name: '速度の表示',
    now: () => (ui.perfOn ? say('オン') : say('オフ')),
    step: () => {
      ui.perfOn = !ui.perfOn;
      renderStatus();
    },
  },
];
/** 名前の欄の幅（字の幅で数える） */
const NAME_W = 20;
/** 設定の行（cls はボタンのクラス、mark は行の頭の印の欄） */
export const settingRows = (cls: string, mark: string): string[] =>
  LIST.filter((s) => !s.when || s.when()).map(
    (s) => `<button class="${cls}" type="button" data-set="${s.k}">${mark}${padTo(say(s.name), NAME_W)}&lt; ${say(s.now())} &gt;</button>`,
  );
/** 設定 k を dir だけ動かす */
export function stepSetting(k: string, dir: number): void {
  LIST.find((s) => s.k === k)?.step(dir);
}
