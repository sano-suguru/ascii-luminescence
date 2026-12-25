// パッドで画面（タイトル・メニュー・装備・祭壇・レベルアップ・結果・図鑑）の中を選ぶ：出ている画面の押せる物の中から1つに印（.padsel）を付け、
// 十字キーと左スティックで上下左右の隣へ移し、決定で click、戻るで閉じる。
// 画面の側は、パッドのことを知らなくてよい：どの画面も、マウスと同じ click と mouseover（説明を出す）を受けるだけ。
// 画面を足す時は screenNow に1つ足す（押せる物は button・a・input から拾う）。
import { nth } from './array.ts';
import { sTick } from './audio.ts';
import { showBeast } from './gallery.ts';
import { renderHotbar } from './hotbar.ts';
import { buildIntroPanel } from './intro.ts';
import { autoEquip, renderInv, setInv, updatePackSel } from './inventory.ts';
import { licenceBack, licenceOpen } from './licence.ts';
import { menuGo, menuSet, returnToTitle, setMenu } from './menu.ts';
import { closeAltar } from './panels.ts';
import { stepSetting } from './settings.ts';
import { adv, gear, ui } from './state.ts';

/** 出ている画面 */
interface Screen {
  /** 画面の名前（変わったら、選ぶ所を選び直す） */
  id: string;
  el: HTMLElement;
  /** 初めに選ぶ物（前から順に、ある物） */
  first: string[];
  /** 戻る（無ければ、戻るボタンでは何も起きない） */
  back?: () => void;
  /** 開いてからこの間（ミリ秒）は、決定を受けない（戦いの途中に押したボタンで、選んでしまわないように） */
  wait: number;
}
const shown = (id: string, cls: string): HTMLElement | null => {
  const el = document.getElementById(id);
  return el?.classList.contains(cls) ? el : null;
};
/** 今出ている画面（上に重なっている物が先。無ければ null で、ゲームを動かす） */
export function screenNow(): Screen | null {
  const lost = shown('lost', 'show');
  if (lost) return { id: 'lost', el: lost, first: ['button'], wait: 0 };
  if (ui.gallery?.mode === 'beast') {
    const el = shown('gal', 'show');
    return el && { id: 'gal', el, first: ['[data-g="next"]'], back: returnToTitle, wait: 0 };
  }
  if (!ui.started) {
    const el = document.getElementById('intropanel');
    return (
      el && {
        // ライセンスの本文は、一覧とは別の画面として扱う（開いた時は［次へ］、戻った時は開いた物を選ぶ）
        id: 'intro-' + ui.introMode + (ui.introMode === 'lic' && licenceOpen() ? '-text' : ''),
        el,
        first: ui.introMode === 'main' ? ['#cont', '#enter'] : ['button'],
        ...(ui.introMode === 'main'
          ? {}
          : {
              back: () => {
                if (ui.introMode !== 'lic' || !licenceBack()) ui.introMode = 'main';
                buildIntroPanel();
              },
            }),
        wait: 0,
      }
    );
  }
  if (adv.dead) {
    const el = shown('death', 'show');
    return el && { id: 'death', el, first: ['#newRunB'], wait: 900 };
  }
  const menu = shown('menu', 'show');
  if (menu)
    return {
      id: 'menu-' + ui.menuPage,
      el: menu,
      first: ['button'],
      back: () => (ui.menuPage ? menuGo('') : setMenu(false)),
      wait: 0,
    };
  const pack = shown('pack', 'show');
  if (pack) return { id: 'pack', el: pack, first: ['[data-b]', 'button'], back: packBack, wait: 0 };
  const alt = shown('altarp', 'open');
  if (alt && ui.lvlOpen) return { id: 'level' + ui.lvlOpenT, el: alt, first: ['button'], wait: 500 };
  if (alt) return { id: 'altar' + ui.altarOpenT, el: alt, first: ['button'], back: () => closeAltar(true), wait: 350 };
  return null;
}
/** 装備の画面の戻る：選んでいる物があれば取り消し、無ければ閉じる */
function packBack(): void {
  if (ui.packSel) {
    ui.packSel = null;
    updatePackSel();
  } else setInv(false);
}

/** 今選んでいる物（el が作り直されたら、同じ物か、一番近い物を選び直す）と、その画面・開いた時刻・画面ごとの前に選んだ物 */
const spot: { screen: string; since: number; el: HTMLElement | null; key: string; x: number; y: number; memory: Map<string, string> } = {
  screen: '',
  since: 0,
  el: null,
  key: '',
  x: 0,
  y: 0,
  memory: new Map(),
};
/** 押せる物を見分ける名前（id か、data- の欄。画面が作り直されても同じ） */
const keyOf = (el: HTMLElement): string => (el.id ? '#' + el.id : JSON.stringify(el.dataset));
/** 真ん中の位置 */
function mid(el: HTMLElement): [number, number] {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}
/** 画面の中の押せる物（別のタブを開くリンクは、パッドでは戻れないので除く。装備の画面でルーンを選んでいる間は、はめられる枠と、選んだ枠だけ） */
function choices(s: Screen): HTMLElement[] {
  const all = [...s.el.querySelectorAll<HTMLElement>('button,a:not([target]),input')].filter(
    (b) => b.offsetParent !== null && !b.classList.contains('off'),
  );
  if (s.id !== 'pack' || !ui.packSel) return all;
  const can = all.filter((b) => b.classList.contains('can') || (b.classList.contains('sel') && b.dataset['s'] !== undefined));
  return can.length ? can : all;
}
/** el を選ぶ（印を付け、説明を出すためにマウスを乗せた知らせを送り、送らないと見えない所なら送る） */
function pick(el: HTMLElement | null, tell = true): void {
  if (spot.el !== el) spot.el?.classList.remove('padsel');
  spot.el = el;
  if (!el) return;
  el.classList.add('padsel');
  spot.key = keyOf(el);
  spot.memory.set(spot.screen, spot.key);
  [spot.x, spot.y] = mid(el);
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (tell) el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
}
/** 印を消す（パッドで遊ぶのをやめた時・画面が閉じた時） */
export function clearPick(): void {
  pick(null);
  spot.screen = '';
}
/**
 * 毎フレーム：出ている画面 s の中で、選んでいる物を決め直す（画面が変わった・作り直された・選べる物が変わった時だけ）。
 * 作り直された時は、同じ物を、無ければ前の場所に一番近い物を選ぶ
 */
export function syncPick(s: Screen): void {
  if (spot.screen !== s.id) {
    // 閉じて開き直した画面は初めの物から。中に開いた物（設定・解放など）から戻った時は、前に選んでいた物から
    const inner = spot.screen.split('-')[0] === s.id.split('-')[0];
    if (!inner) spot.memory.clear();
    spot.screen = s.id;
    spot.since = performance.now();
    seed = null;
    home = null;
    const list = choices(s),
      kept = spot.memory.get(s.id);
    pick(
      list.find((b) => keyOf(b) === kept) ??
        s.first.map((sel) => list.find((b) => b.matches(sel))).find((b) => b !== undefined) ??
        list[0] ??
        null,
    );
    return;
  }
  // 装備の画面で、選んだルーンをはめた・取り消した後は、選ぶ前にいた所へ戻る（続けて次のルーンを選べるように）
  if (s.id === 'pack' && !!ui.packSel !== !!home) {
    if (home) {
      [spot.x, spot.y] = home;
      home = null;
      pick(nearest(choices(s)));
      return;
    }
    home = [spot.x, spot.y];
  }
  const list = spot.el?.isConnected && !ui.packSel ? null : choices(s);
  if (!list || (spot.el?.isConnected && list.includes(spot.el))) {
    // 描き直しでクラスが書き直されても、印は残す
    if (spot.el && !spot.el.classList.contains('padsel')) spot.el.classList.add('padsel');
    return;
  }
  pick(list.find((b) => keyOf(b) === spot.key) ?? nearest(list));
}
/** 装備の画面でルーンを選ぶ前にいた所（選んでいなければ null） */
let home: [number, number] | null = null;
/** 前に選んでいた所 (spot.x, spot.y) に一番近い物。行が違う物より、同じ行の物を選ぶ */
function nearest(list: HTMLElement[]): HTMLElement | null {
  let best: HTMLElement | null = null,
    bd = Infinity;
  for (const b of list) {
    const [x, y] = mid(b),
      d = Math.abs(x - spot.x) + Math.abs(y - spot.y) * 4;
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
}
/** 同じ行とみなす、縦のずれ（px） */
const ROW = 7;
/** 選ぶ所を隣へ移す（dx・dy のどちらかが 1 か -1）。横は同じ行の中、縦は一番近い行の、横に一番近い物。端では反対の端へ回る */
export function movePick(s: Screen, dx: number, dy: number): void {
  const cur = spot.el;
  if (!cur) return;
  if (seed) {
    typeSeed(dx, dy);
    return;
  }
  // 図鑑の左右は、生き物の切り替え
  if (s.id === 'gal' && dx) {
    showBeast((ui.gallery?.idx ?? 0) + dx);
    return;
  }
  // 設定の行の左右は、段の切り替え
  const set = cur.dataset['set'];
  if (dx && set !== undefined) {
    if (ui.menuOpen) menuSet(set, dx);
    else {
      stepSetting(set, dx);
      sTick();
      buildIntroPanel();
    }
    return;
  }
  const [x, y] = mid(cur),
    list = choices(s)
      .filter((b) => b !== cur)
      .map((b) => ({ b, x: mid(b)[0], y: mid(b)[1] }));
  let to: HTMLElement | undefined;
  if (dx) {
    const row = list.filter((o) => Math.abs(o.y - y) < ROW),
      ahead = row.filter((o) => (o.x - x) * dx > 0);
    to = (ahead.length ? ahead : row).sort((a, b) => (a.x - b.x) * dx)[0]?.b;
  } else {
    const ahead = list.filter((o) => (o.y - y) * dy >= ROW),
      pool = ahead.length ? ahead : list.filter((o) => Math.abs(o.y - y) >= ROW),
      rowY = pool.reduce((m, o) => (o.y * dy < m * dy ? o.y : m), dy * Infinity);
    to = pool.filter((o) => Math.abs(o.y - rowY) < ROW).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0]?.b;
  }
  if (!to) return;
  pick(to);
  sTick();
}
/** 決定：選んでいる物を押す（開いたばかりの間は受けない） */
export function pressPick(s: Screen): void {
  const el = spot.el;
  if (!el || performance.now() - spot.since < s.wait) return;
  if (el instanceof HTMLInputElement) {
    if (seed) endSeed();
    else {
      seed = { digits: /^\d+$/.test(el.value) ? el.value : '0' };
      showSeed(el);
    }
    return;
  }
  el.click();
}
/** 戻る */
export function backPick(s: Screen): void {
  if (seed) endSeed();
  else s.back?.();
}
/** 装備の画面で、選んでいる袋のルーンを、はめられる所へ自動ではめる（マウスの2回押しと同じ） */
export function quickEquip(s: Screen): void {
  const uid = Number(spot.el?.dataset['b']),
    ru = gear.bag.find((r) => r.uid === uid);
  if (s.id !== 'pack' || !ru) return;
  if (autoEquip(ru)) sTick();
  renderInv();
  renderHotbar();
}
/** 画面の中を縦に送る（右スティック。px） */
export function scrollPick(s: Screen, px: number): void {
  s.el.scrollTop += px;
  const intro = document.getElementById('intro');
  if (!ui.started && intro) intro.scrollTop += px;
}

// ---- シードの欄：キーボードが無くても打てるように、決定で打ち始め、上下で一番下の桁を変え、右で桁を足し、左で消す。決定か戻るで終わる
let seed: { digits: string } | null = null;
const SEED_MAX = 10;
function showSeed(el: HTMLInputElement): void {
  if (seed) el.value = seed.digits;
  el.classList.toggle('typing', !!seed);
}
function endSeed(): void {
  seed = null;
  if (spot.el instanceof HTMLInputElement) showSeed(spot.el);
}
function typeSeed(dx: number, dy: number): void {
  const el = spot.el;
  if (!seed || !(el instanceof HTMLInputElement)) return;
  const d = seed.digits;
  if (dy) seed.digits = d.slice(0, -1) + String((Number(nth(d, d.length - 1)) - dy + 10) % 10);
  else if (dx > 0 && d.length < SEED_MAX) seed.digits = d + '0';
  else if (dx < 0) {
    // 1桁で左を押したら、空（毎回違う迷宮）に戻して終わる
    if (d.length === 1) {
      seed.digits = '';
      showSeed(el);
      endSeed();
      return;
    }
    seed.digits = d.slice(0, -1);
  }
  showSeed(el);
  sTick();
}
