// 装備の画面。状態の入れ物 gear（両手・袋・ビルド）・ui（選んでいるルーンなど）・adv（体の枠）に頼り、画面の #pack に書く。
// 大きさの決まった画面を、中身が変わるたびに作り直す。マウスを乗せる・選ぶ時は、下の説明の5行と枠の印だけを変える。
// 画面を開け閉めする setInv と、閉じた時に両手が変わっていればする付け替えの詠唱 startSwap も、ここにある。
import { lookup, must, nth } from './array.ts';
import { nearStele } from './altars.ts';
import { sChime, sSwap, sTick } from './audio.ts';
import { cssOf } from './color.ts';
import {
  type HandsSnap,
  type Side,
  allRunes,
  canPutAt,
  effHand,
  equipWeapon,
  freeSlotFor,
  handsKey,
  isTwo,
  slotSet,
  snapHands,
  syncHands,
} from './gear.ts';
import { G } from './glyphs.ts';
import { renderHotbar } from './hotbar.ts';
import { BAG_LINES, PACK_SLOT, PACK_W } from './hud.ts';
import { say } from './lang.ts';
import {
  CAT_BR,
  CAT_NAME,
  ELEM_POW,
  RUNE_DEF,
  type Rune,
  TIER_COL,
  TWO_SLOTS,
  detailLines,
  elemCount,
  emptyChip,
  handName,
  handRunes,
  modWorks,
  runeCol,
  runeName,
  runeShort,
  syncHand,
  weaponCol,
  type Hand,
} from './runes.ts';
import { padKey } from './padset.ts';
import { spawn } from './particles.ts';
import { mr } from './random.ts';
import { tryLock, updateResume } from './screens.ts';
import { type Build, type Hands, adv, fight, gear, player, ui } from './state.ts';
import { isPaused } from './status.ts';
import { boxText, clipHtml, padTo, visW } from './text.ts';
import { byInput } from './touch.ts';
import { unlocked } from './unlocks.ts';

/** 手（左右と、体の枠 B） */
export type HandKey = Side | 'B';
/** 両手（探索が始まってから使うので、無ければその場で止まる） */
const hands = (): Hands => must(gear.hands, '両手 gear.hands');
/** 体の枠 b0・b1 のルーン（ほかの名前は無い） */
const bodyOf = (B: Hands['B'], s: string): Rune | null | undefined => (s === 'b0' ? B.b0 : s === 'b1' ? B.b1 : undefined);
/** 画面のボタンに書いた手の名前（L・R・B のほかは、その場で止まる） */
const handOf = (h: string | undefined): HandKey => {
  if (h === 'L' || h === 'R' || h === 'B') return h;
  throw new Error(`装備の画面：手の名前が違う（${String(h)}）`);
};
/** 左右の手（体の枠 B は武器を持たないので、その場で止まる） */
const sideOf = (h: HandKey): Side => {
  if (h === 'B') throw new Error('装備の画面：体の枠に武器は持てない');
  return h;
};

/** ルーン ru のボタン（attrs は data-h・data-s などの欄。左に選んだ印の欄 .mk） */
export function runeChip(ru: Rune, attrs: string): string {
  const d = lookup(RUNE_DEF, ru.type),
    br = CAT_BR[d.cat] || ['', ''];
  if (d.cat === 'atk')
    return `<button class="row rs" data-u="${ru.uid}" ${attrs}><span class="mk"> </span><span${weaponCol(ru) ? ` style="color:${weaponCol(ru)}"` : ''}>${say(d.name)}</span></button>`;
  return `<button class="row rs" data-u="${ru.uid}" ${attrs}><span class="mk"> </span>${br[0]}<b class="rn" style="color:${cssOf(runeCol(ru))}">${String(d.ch)}</b> <span${ru.strong ? ` style="color:${cssOf(TIER_COL[3])}"` : ''}>${runeShort(ru)}</span>${br[1]}</button>`;
}
/** 手 h が何をするか（性質と重ねた強さ・発動・その武器に効かない効き方のルーン） */
export function handSummary(h: Side): string {
  const H = effHand(h);
  syncHand(H);
  const rs = handRunes(H),
    els = [...new Set(rs.filter((r) => lookup(RUNE_DEF, r.type).cat === 'elem').map((r) => r.type))],
    parts: string[] = [];
  const w = H.atk ? say(lookup(RUNE_DEF, H.atk.type).name) : say('素手');
  const pow = (n: number): number => Math.round(nth(ELEM_POW, Math.min(4, n)) * 100);
  const nm = (t: string): string => {
    const n = elemCount(H, t);
    return say(lookup(RUNE_DEF, t).name) + (n > 1 ? say`×${n}（${pow(n)}%）` : '');
  };
  const e0 = els[0];
  if (els.length === 2) parts.push(say`${nm(nth(els, 0))}と${nm(nth(els, 1))}を、交互に撃つ${w}`);
  else if (els.length === 1 && e0 !== undefined) {
    const n = elemCount(H, e0);
    parts.push(say`${String(lookup(RUNE_DEF, e0).pre)}${w}` + (n > 1 ? say`（${lookup(RUNE_DEF, e0).name} ×${n}：${pow(n)}%）` : ''));
  } else parts.push(w);
  if (H.trig) parts.push(say`${lookup(RUNE_DEF, H.trig.type).name}、ひとりでに撃つ`);
  const no = rs
    .filter((r) => lookup(RUNE_DEF, r.type).cat === 'mod' && !modWorks(lookup(RUNE_DEF, r.type).mk ?? '', H))
    .map((r) => runeName(r));
  if (no.length) parts.push(say`<span class="dim">${no.join(say('・'))}はこの手には効かない</span>`);
  return parts.join(say('　'));
}
/** 名前を付ける手（武器と、syncHand が決める性質・発動） */
type Named = Hand & { atk: Rune | null; elem?: Rune | null | undefined; trig?: Rune | null | undefined };
/** 手 H の名前（発動があれば、その名前を前に） */
const handResult = (H: Named): string => (H.trig ? say`${lookup(RUNE_DEF, H.trig.type).name}：` : '') + handName(H);
/** ビルド b の名前（両手の名前。番号 uid から今あるルーンを引く。文にして覚えると、言葉を変えた後も前の言葉のまま残るため） */
function buildLabel(b: Build): string {
  const pool = allRunes(),
    byU = (u: number): Rune | null => (u ? (pool.find((r) => r.uid === u) ?? null) : null);
  return [b.L, b.R]
    .map((h) => {
      const H: Named = { atk: byU(h.atk), slots: h.slots.map(byU), slotN: h.slots.length };
      syncHand(H);
      return handResult(H);
    })
    .join(' / ');
}
/** 下の説明の5行に、ルーン ru の説明を書く */
export function setPackDetail(ru: Rune | null | undefined): void {
  const el = document.getElementById('pack');
  if (!el) return;
  const none = byInput(say('武器・ルーン・護符にマウスを乗せると'), say('武器・ルーン・護符を押すと'), say('武器・ルーン・護符を選ぶと')),
    L = ru ? detailLines(ru) : [say`<span class="lab">${none}、ここに説明が出る</span>`, '', '', '', ''];
  el.querySelectorAll('.pdet').forEach((sp, i) => {
    sp.innerHTML = padTo(clipHtml(L[i] || '', PACK_W - 3), PACK_W - 2);
  });
}
/** 選んだ印と、はめられる枠の光りだけを変える（画面は作り直さない） */
export function updatePackSel(): void {
  const el = document.getElementById('pack');
  if (!el) return;
  el.querySelectorAll<HTMLElement>('button.rs').forEach((b) => {
    const sel = ui.packSel,
      u = Number(b.dataset['u']) || 0,
      mk = b.querySelector('.mk');
    if (mk) mk.innerHTML = sel && u && sel.ru.uid === u ? '&gt;' : ' ';
    b.classList.toggle('sel', !!(sel && u && sel.ru.uid === u));
    const s = b.dataset['s'];
    if (s) {
      const ok = !!sel && slotAccepts(handOf(b.dataset['h']), s, sel.ru);
      b.classList.toggle('can', ok);
      b.classList.toggle('dimmed', !!sel && !ok);
    }
  });
  setPackDetail(ui.packHover || (ui.packSel && ui.packSel.ru));
}
/** 装備の画面を作り直す（両手の武器とルーンの枠・体の枠・袋（種類ごとにページを分ける）・説明の5行・ビルド） */
export function renderInv(): void {
  const el = document.getElementById('pack');
  if (!el || !gear.hands) return;
  const hs = gear.hands,
    f = (t: string): string => `<span class="f">${t}</span>`,
    W = PACK_SLOT,
    bodyW = Math.floor(W * 1.5);
  const slot = (h: Side, s: string): string => {
    const ru = slotGet(h, s);
    if (s !== 'atk' && +s.slice(1) >= (hs[h].slotN || 2)) return padTo(say` <span class="dim">· 閉じ</span>`, W);
    return padTo(
      ru ? runeChip(ru, `data-h="${h}" data-s="${s}"`) : emptyChip(s === 'atk' ? 'atk' : 'rune', `data-h="${h}" data-s="${s}"`),
      W,
    );
  };
  const B = hs.B,
    bodyOpen = adv.runState.bodyOpen || 0;
  const bslot = (i: number): string => {
    const s = 'b' + i,
      ru = bodyOf(B, s);
    if (i >= bodyOpen) return padTo(say` <span class="dim">" 閉じ</span>`, bodyW);
    return padTo(ru ? runeChip(ru, `data-h="B" data-s="${s}"`) : emptyChip('body', `data-h="B" data-s="${s}"`), bodyW);
  };
  const bodyFx = [0, 1]
    .slice(0, bodyOpen)
    .map((i) => bodyOf(B, 'b' + i))
    .filter((r): r is Rune => Boolean(r))
    .map((r) => say(lookup(RUNE_DEF, r.type).name))
    .join(say('・'));
  // 行の見出し（左手・右手・身）の幅は、今の言葉で一番長い物に合わせる
  const headW = Math.max(...[say('左手'), say('右手'), say('両手'), say('身')].map(visW)),
    gap = ' '.repeat(headW + 3);
  const rows = [
    f(say('+-- 装備 ---')),
    say`${f('|')} ${gap}${padTo(say(' <span class="lab">武器</span>'), W)}<span class="lab"> ルーン（性質は2つまで、発動は1つまで、同じ変化は2つまで）</span>`,
  ];
  const two = isTwo();
  for (const h of ['L', 'R'] as const) {
    const wcell = two && h === 'R' ? padTo(say(' <span class="dim">（両手）</span>'), W) : slot(h, 'atk');
    rows.push(
      `${f('|')} ${padTo(two ? (h === 'L' ? say('両手') : '') : h === 'L' ? say('左手') : say('右手'), headW)}   ${wcell}${slot(h, 's0')}${slot(h, 's1')}${slot(h, 's2')}${slot(h, 's3')}`,
    );
    if (!two || h === 'R') rows.push(`${f('|')} ${gap}` + clipHtml(`<span class="lab">→ ${handSummary(h)}</span>`, PACK_W - headW - 7));
  }
  if (two) rows.push(say`${f('|')}        <span class="dim">両手で持つ間、両手のルーンの枠は合わせて${TWO_SLOTS}つまで使える</span>`);
  rows.push(
    say`${f('|')} ${padTo(say('身'), headW)}   ${bslot(0)}${bslot(1)} <span class="lab">→</span> ${bodyFx || '<span class="dim">護符なし</span>'}`,
  );
  rows.push(f('|'), say`${f('|')} 袋`);
  const cats = ['atk', 'elem', 'trig', 'mod', 'body'],
    catW = Math.max(...cats.map((c) => visW(say(String(CAT_NAME[c])))));
  for (const cat of cats) {
    const list = gear.bag.filter((r) => lookup(RUNE_DEF, r.type).cat === cat).sort((a, b) => a.type.localeCompare(b.type));
    // ページは BAG_LINES 行ずつ。最後の行には、ページ送りのボタンの場所を空けておく
    const head = `${f('|')}   <span class="lab">${padTo(say(String(CAT_NAME[cat])), catW)}</span>  `,
      cont = `${f('|')}   ${' '.repeat(catW)}  `,
      lim = PACK_W - 2,
      pagerW = 16;
    const pages: { c: string; li: number }[][] = [];
    let cur: { c: string; li: number }[] = [],
      li = 0,
      lw = visW(head);
    for (const r of list) {
      const c = runeChip(r, `data-b="${r.uid}"`),
        cw = visW(c) + 1,
        cap = lim - (li === BAG_LINES - 1 ? pagerW : 0);
      if (lw + cw > cap) {
        li++;
        lw = visW(cont);
        if (li >= BAG_LINES) {
          pages.push(cur);
          cur = [];
          li = 0;
          lw = visW(head);
        }
      }
      cur.push({ c, li });
      lw += cw;
    }
    if (cur.length || !pages.length) pages.push(cur);
    const n = pages.length,
      p = Math.min(ui.bagPage[cat] || 0, n - 1);
    ui.bagPage[cat] = p;
    ui.bagPageN[cat] = n;
    const page = nth(pages, p),
      lines = Array.from({ length: BAG_LINES }, (_, k) => (k === 0 ? head : cont));
    for (const it of page) lines[it.li] = nth(lines, it.li) + it.c + ' ';
    if (!list.length) lines[0] = nth(lines, 0) + '<span class="dim">-</span>';
    if (n === 1) {
      const usedL = Math.max(1, ...page.map((it) => it.li + 1));
      lines.length = usedL;
    }
    if (n > 1)
      lines[BAG_LINES - 1] =
        padTo(nth(lines, BAG_LINES - 1), lim - pagerW + 3) +
        `<button class="row" data-pg="${cat}:-1">[&lt;]</button> ${p + 1}/${n} <button class="row" data-pg="${cat}:1">[&gt;]</button>`;
    rows.push(...lines);
  }
  rows.push(f('|'));
  for (let i = 0; i < 5; i++) rows.push(`${f('|')} <span class="pdet">${padTo('', PACK_W - 2)}</span>`);
  rows.push(f('|'));
  for (const k of unlocked('build3') ? [0, 1, 2] : [0, 1]) {
    const b = gear.builds[k];
    rows.push(
      say`${f('|')} ビルド${k + 1} <button class="row" data-save="${k}">[保存]</button> <button class="row${b ? '' : ' off'}" data-load="${k}">[呼び出す]</button>  <span class="lab">${b ? buildLabel(b) : '-'}</span>`,
    );
  }
  rows.push(
    f('|'),
    `${f('|')} <span class="lab">${byInput(say('選んで、光る枠をクリック　ダブルクリックで自動ではめる　右クリックで取り消し'), say('選んで、光る枠を押す　続けて2回押すと自動ではめる　空いた所を押すと取り消し'), say`${padKey('A')} で選んで、光る枠へ　${padKey('X')} で自動ではめる　${padKey('B')} で取り消し・閉じる`)}</span>`,
    say`${f('|')} <span class="lab">閉じると付け替えの詠唱（約1.5秒）。石碑のそばなら一瞬</span>`,
    f('+---'),
  );
  // 説明の5行は1つの塊に包む（指の時は、送っても画面の下に見えたままにする。src/index.html の .pdetbox）。
  // 塊の後ろの改行は塊の中に入れる（塊の外に置くと、塊の後に空の行ができる）
  const lines = boxText(rows, PACK_W).split('\n'),
    d0 = lines.findIndex((l) => l.includes('class="pdet"')),
    // findLastIndex は iOS 15.4 より前の Safari に無いので使わない（説明の5行は続いて並ぶ）
    d1 = d0 + lines.slice(d0).filter((l) => l.includes('class="pdet"')).length - 1;
  el.innerHTML =
    d0 < 0
      ? lines.join('\n')
      : [
          ...lines.slice(0, d0),
          `<span class="pdetbox">${lines.slice(d0, d1 + 1).join('\n')}\n</span>${lines.slice(d1 + 1).join('\n')}`,
        ].join('\n');
  updatePackSel();
  if (!el.dataset['bound']) {
    el.dataset['bound'] = '1';
    el.addEventListener('click', onPackClick);
    el.addEventListener('mouseover', (e) => {
      const t = e.target,
        b = t instanceof Element ? t.closest<HTMLElement>('button[data-u]') : null,
        ru = b ? allRunes().find((r) => r.uid === Number(b.dataset['u'])) || null : null;
      if (ru !== ui.packHover) {
        ui.packHover = ru;
        setPackDetail(ui.packHover || (ui.packSel && ui.packSel.ru));
      }
    });
    el.addEventListener('mouseleave', () => {
      if (ui.packHover) {
        ui.packHover = null;
        setPackDetail(ui.packSel && ui.packSel.ru);
      }
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (ui.packSel) {
        ui.packSel = null;
        updatePackSel();
      }
    });
  }
}
/**
 * 指で遊ぶ時、袋のルーン ru を選んだら、はめられる枠（光る枠）が見えるまで、装備の画面の中を送る（狭い画面では、袋と手の枠が一度に入らない。src/lib/layout.ts）。
 * 続けて2回押す（自動ではめる）間は待つ（すぐ送ると、2回目が別の物に当たる）
 */
function revealSlots(ru: Rune): void {
  setTimeout(() => {
    const el = document.getElementById('pack'),
      b = el?.querySelector('button.rs.can');
    if (!el || !b || !ui.invOpen || ui.packSel?.ru !== ru || !gear.bag.includes(ru)) return;
    const r = b.getBoundingClientRect(),
      p = el.getBoundingClientRect(),
      z = Number(el.style.zoom) || 1,
      // 下に見えたままの説明の塊が覆う所は、見えていないものとして数える
      foot = el.querySelector('.pdetbox')?.getBoundingClientRect(),
      bottom = foot && foot.top > p.top ? Math.min(p.bottom, foot.top) : p.bottom;
    // 枠の行が、画面の中の装備の画面の上下に入っていなければ、その行が上から2行目あたりに来るまで送る（scrollTop は縮める前の大きさ）
    if (r.top < p.top || r.bottom > bottom) el.scrollTop += (r.top - p.top) / z - (2 * r.height) / z;
  }, 650);
}
/** 装備の画面のクリック（ボタンの無い所：選んだ物を取り消す。ページ送り・枠・袋のルーン（続けて押すと自動ではめる）・ビルドの保存と呼び出し） */
function onPackClick(e: MouseEvent): void {
  const t = e.target,
    b = t instanceof Element ? t.closest('button') : null;
  if (!b) {
    if (ui.packSel) {
      ui.packSel = null;
      updatePackSel();
    }
    return;
  }
  e.stopPropagation();
  const hs = hands(),
    d = b.dataset;
  if (d['pg']) {
    const [cat = '', dir] = d['pg'].split(':'),
      n = ui.bagPageN[cat] || 1;
    ui.bagPage[cat] = ((ui.bagPage[cat] || 0) + Number(dir) + n) % n;
    renderInv();
    return;
  }
  if (d['h']) {
    packSlot(handOf(d['h']), String(d['s']));
    return;
  }
  if (d['b']) {
    const u = Number(d['b']),
      ru = gear.bag.find((r) => r.uid === u);
    if (!ru) return;
    if (ui.packClick.u === u && performance.now() - ui.packClick.t < 600) {
      ui.packClick = { u: 0, t: 0 };
      autoEquip(ru);
      renderInv();
      renderHotbar();
      return;
    }
    ui.packClick = { u, t: performance.now() };
    ui.packSel = { ru, from: 'bag' };
    updatePackSel();
    if (ui.touch) revealSlots(ru);
    return;
  }
  if (d['save'] !== undefined) {
    const k = Number(d['save']),
      uid = (r: Rune | null): number => (r ? r.uid : 0);
    gear.builds[k] = {
      L: { atk: uid(hs.L.atk), slots: hs.L.slots.map(uid) },
      R: { atk: uid(hs.R.atk), slots: hs.R.slots.map(uid) },
    };
    gear.buildIdx = k;
    sSwap();
    renderInv();
    return;
  }
  if (d['load'] !== undefined) {
    const k = Number(d['load']);
    if (gear.builds[k]) {
      applyBuild(k);
      ui.packSel = null;
      renderInv();
      renderHotbar();
    }
  }
}
/** 手 h の枠 s のルーン（'atk' は武器、's0' から 's3' はルーンの枠、手 'B' の 'b0'・'b1' は体の枠） */
export function slotGet(h: HandKey, s: string): Rune | null | undefined {
  const hs = hands();
  if (h === 'B') return bodyOf(hs.B, s);
  if (s === 'atk') return hs[h].atk;
  return hs[h].slots[+s.slice(1)] || null;
}
/** 手 h の枠 s に、ルーン ru をはめられるか（体の枠は開いている枠だけ） */
export function slotAccepts(h: HandKey, s: string, ru: Rune): boolean {
  const c = lookup(RUNE_DEF, ru.type).cat;
  if (h === 'B') return c === 'body' && +s.slice(1) < (adv.runState.bodyOpen || 0);
  if (s === 'atk') return c === 'atk';
  return canPutAt(h, +s.slice(1), ru);
}
/** 袋のルーン ru を、はめられる所に自動ではめる（空いた枠が無ければ、同じ種類のルーンと入れ替える）。はめたら true */
export function autoEquip(ru: Rune): boolean {
  const cat = lookup(RUNE_DEF, ru.type).cat,
    hs = hands();
  let pick: [HandKey, string] | null = null;
  if (cat === 'body') {
    const n = adv.runState.bodyOpen || 0;
    if (!n) return false;
    let i = [0, 1].slice(0, n).find((x) => !bodyOf(hs.B, 'b' + x));
    if (i === undefined) i = 0;
    pick = ['B', 'b' + i];
  } else if (cat === 'atk') {
    const j = gear.bag.indexOf(ru);
    if (j >= 0) gear.bag.splice(j, 1);
    const out = equipWeapon(isTwo() ? 'R' : (['R', 'L'] as const).find((h) => !hs[h].atk) || 'R', ru);
    gear.bag.push(...out);
    ui.packSel = null;
    return true;
  } else {
    pick = freeSlotFor(ru);
    if (!pick) {
      for (const h of ['R', 'L'] as const) {
        const H = hs[h];
        for (let i = 0; i < (H.slotN || 2) && !pick; i++) {
          const o = H.slots[i];
          if (o && lookup(RUNE_DEF, o.type).cat === cat && canPutAt(h, i, ru)) pick = [h, 's' + i];
        }
      }
    }
  }
  if (!pick) return false;
  const old = slotGet(pick[0], pick[1]),
    j = gear.bag.indexOf(ru);
  if (j >= 0) gear.bag.splice(j, 1);
  if (old) gear.bag.push(old);
  slotSet(pick[0], pick[1], ru);
  ui.packSel = null;
  syncHands();
  return true;
}
/**
 * 装備の画面で、手 h の枠 s を押した。袋から選んでいれば、そこにはめる（前の物は袋へ）。枠から選んでいれば、同じ枠なら外して袋へ、
 * 別の枠なら入れ替える（はめられない組み合わせと、武器と枠の入れ替えはしない）。何も選んでいなければ、その枠のルーンを選ぶ
 */
export function packSlot(h: HandKey, s: string): void {
  const hs = hands(),
    cur = slotGet(h, s),
    sel = ui.packSel;
  if (sel && sel.from === 'bag') {
    const ru = sel.ru;
    if (slotAccepts(h, s, ru)) {
      const i = gear.bag.indexOf(ru);
      if (i >= 0) gear.bag.splice(i, 1);
      if (s === 'atk') gear.bag.push(...equipWeapon(sideOf(h), ru));
      else {
        if (cur) gear.bag.push(cur);
        slotSet(h, s, ru);
      }
      ui.packSel = null;
    }
  } else if (sel && sel.from === 'slot') {
    if (sel.h === h && sel.s === s) {
      if (cur) {
        gear.bag.push(cur);
        if (s === 'atk') {
          if (isTwo()) {
            hs.L.atk = null;
            hs.R.atk = null;
          } else hs[sideOf(h)].atk = null;
        } else slotSet(h, s, null);
      }
    } else if ((sel.s === 'atk' || s === 'atk') && (isTwo() || sel.s !== s)) {
      // 武器とルーンの枠は入れ替えない。両手持ちの間は、武器どうしも入れ替えない
    } else {
      const ru = sel.ru;
      slotSet(sel.h, sel.s, null);
      const okA = slotAccepts(h, s, ru),
        okB = !cur || slotAccepts(sel.h, sel.s, cur);
      slotSet(sel.h, sel.s, ru);
      if (okA && okB) {
        slotSet(sel.h, sel.s, cur ?? null);
        slotSet(h, s, ru);
      }
    }
    ui.packSel = null;
  } else if (cur) ui.packSel = { ru: cur, from: 'slot', h, s };
  syncHands();
  renderInv();
  renderHotbar();
}
/** ビルド k を呼び出す（持っているルーンから、保存した番号の物を、保存した枠に戻す。ほかは袋へ）。手が変わったら true */
export function applyBuild(k: number): boolean {
  const b = gear.builds[k];
  if (!b) return false;
  const hs = hands(),
    pool = allRunes(),
    byU = (u: number | undefined): Rune | null => (u ? pool.find((r) => r.uid === u) || null : null),
    before = handsKey(),
    used = new Set<Rune>([hs.B.b0, hs.B.b1].filter((r): r is Rune => Boolean(r)));
  const take = (u: number | undefined): Rune | null => {
    const r = byU(u);
    if (!r || used.has(r)) return null;
    used.add(r);
    return r;
  };
  const twoB = b.L.atk && b.L.atk === b.R.atk,
    w2 = twoB ? take(b.L.atk) : null;
  for (const h of ['L', 'R'] as const) {
    const H = hs[h],
      Bh = b[h];
    H.atk = twoB ? w2 : take(Bh.atk);
    const sl = Bh.slots || [];
    H.slots = Array.from({ length: Math.max(H.slotN || 2, H.slots.length) }, (_, i) => (i < (H.slotN || 2) ? take(sl[i]) : null));
  }
  gear.bag = pool.filter((r) => !used.has(r));
  gear.buildIdx = k;
  syncHands();
  return handsKey() !== before;
}

/**
 * 付け替えの詠唱を始める（1.5秒。その間は詠唱できない。prev は付け替える前の両手で、詠唱が途切れたら戻す）。溜めている術と光線は止める。
 * 石碑か祭壇の真ん中の台のそば、試しの間では、詠唱せずにすぐ替わる（鈴の音と、まわりに16の光の粒）
 */
export function startSwap(prev: HandsSnap): void {
  if (nearStele()) {
    sChime(player.x, player.z, 0.3);
    for (let q = 0; q < 16; q++) {
      const a = mr() * 6.28;
      spawn(player.x + Math.cos(a) * 0.7, 0.4 + mr() * 1.2, player.z + Math.sin(a) * 0.7, 0, 0.6, 0, 0.7, G('.'), 0.1, 0.8, 1.1, 1.6, 0);
    }
    return;
  }
  gear.swapSt = { t: 0, dur: 1.5, snap: prev, last: -1 };
  gear.castSt = null;
  fight.beamSegs = [];
}

/**
 * 装備の画面（#pack）を開ける・閉じる。開けている間はゲームを止める（body の paused）。
 * 開ける時：両手を写し、選んでいるルーンを消し、溜めている術を止めて、画面を作る。マウスを放す。
 * 閉じる時：両手が開けた時と変わっていれば、付け替えの詠唱をする。探索の途中なら、マウスを捕まえ直す
 */
export function setInv(on: boolean): void {
  if (on === ui.invOpen) return;
  sTick();
  ui.invOpen = on;
  document.body.classList.toggle('paused', isPaused());
  // 開いている間の印（指の時は、まわりの表示を隠す。src/index.html）
  document.body.classList.toggle('inv', on);
  const el = document.getElementById('pack');
  if (!el) return;
  el.classList.toggle('show', on);
  if (on) {
    ui.packSnap = { key: handsKey(), snap: snapHands() };
    ui.packSel = null;
    ui.packHover = null;
    if (gear.castSt) {
      gear.castSt = null;
      fight.beamSegs = [];
    }
    renderInv();
    // 古いブラウザには exitPointerLock が無い（型には必ずある）
    // oxlint-disable-next-line typescript/no-unnecessary-condition
    if (ui.locked && document.exitPointerLock) document.exitPointerLock();
  } else {
    if (ui.packSnap && ui.packSnap.key !== handsKey()) startSwap(ui.packSnap.snap);
    ui.packSnap = null;
    if (!ui.plFailed && ui.started && !adv.dead) tryLock();
  }
  updateResume();
  renderHotbar();
}
