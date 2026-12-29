import { lookup, must, nth } from './array.ts';
import { cssOf } from './color.ts';
import { glyphIndex } from './glyphs.ts';
import { jp, say } from './lang.ts';
import { chronicleLine } from './chronicle.ts';
import { verses } from './oracle.ts';
import { BRANCH_HINT, LEGEND_KINDS, LEGEND_ORDER } from './names.ts';
import { addDynamicGlyph } from './particles.ts';
import { mulberry32 } from './rng.ts';
import { type Legend, adventure, currentLocation, player, saved } from './state.ts';
import { BRANCHES, FINAL_DEPTH, cellCenter } from './world.ts';

/**
 * 今の探索の伝説の物（燭台・鐘・鏡。名前と言い伝えは年代記から、ある支道は探索のシードで決める）。はじめて読んだ時に作って saved.legend に入れる。
 * まだ年代記が無ければ null
 */
export function getLegend(): Legend | null {
  if (saved.legend && saved.legend.seed === adventure.runSeed) return saved.legend;
  const H = adventure.history;
  if (!H) return null;
  const r = mulberry32((adventure.runSeed ^ 0x1e9e3) >>> 0),
    pk = (a: string[]): string | undefined => a[Math.floor(r() * a.length)],
    R = H.rulers,
    last = nth(R, R.length - 1),
    civ = H.civ;
  const pool = Object.keys(BRANCHES),
    take = (k: string | undefined): string | undefined => {
      const i = k === undefined ? -1 : pool.indexOf(k);
      if (i >= 0) pool.splice(i, 1);
      return k;
    };
  const candle = r() < 0.75 && pool.includes('crypt') ? take('crypt') : take(pk(pool));
  const bell = r() < 0.75 && pool.includes('sunken') ? take('sunken') : take(pk(pool));
  const mirror = take(pk(pool));
  const r2 = nth(R, Math.floor(r() * Math.max(1, R.length - 1))),
    r3 = nth(R, Math.floor(r() * R.length));
  const items: Legend['items'] = {
    candle: {
      name: jp`${last.name}王の燭台`,
      lore: jp`${last.title}${last.name}が最後の夜にともした燭台。王国が闇に呑まれた時も、火だけは消えなかった。`,
      branch: candle,
      kind: 'candle',
    },
    bell: {
      name: bell === 'sunken' ? jp`${civ.name}の都の鐘` : jp`${r2.name}王の鐘`,
      lore:
        bell === 'sunken'
          ? jp`この鐘が鳴ったのは一度きり。${civ.name}の都が水に沈んだ日のことだ。`
          : jp`${r2.title}${r2.name}の時代に鋳られた鐘。その音は、闇をひととき退けたという。`,
      branch: bell,
      kind: 'bell',
    },
    mirror: {
      name: jp`${r3.name}王の鏡`,
      lore: jp`${civ.ep}が、最後の光を映して封じた鏡。覗くと、今はない空が見える。`,
      branch: mirror,
      kind: 'mirror',
    },
  };
  saved.legend = { seed: adventure.runSeed, items, have: new Set() };
  return saved.legend;
}
/** 状態の表示の1行：伝説の物の印（手にした物は光る）と名前 */
export function legendLine(): string {
  const L = getLegend();
  if (!L) return '';
  return (
    LEGEND_ORDER.map((k) => {
      const kd = lookup(LEGEND_KINDS, k),
        has = L.have.has(k);
      return has ? `<span class="glow" style="color:${cssOf(kd.col)}">${kd.ch}</span>` : `<span class="dim">${kd.ch}</span>`;
    }).join(' ') + `  <span class="lab">${LEGEND_ORDER.map((k) => say(lookup(LEGEND_KINDS, k).name)).join(say('・'))}</span>`
  );
}

/** 支道 bk にある伝説の物の種類。無ければ（年代記がまだ無い時も）null */
export const legendOfBranch = (bk: string): string | null => {
  const L = getLegend();
  if (!L) return null;
  return LEGEND_ORDER.find((k) => lookup(L.items, k).branch === bk) || null;
};
// 聞いた神託は、同じ探索の灯籠と一緒に覚えている。見える入口だけに、まだ手元にない品の印を添える。
const heard = () => Object.values(adventure.runState.lanterns ?? {}).find((l) => l.region === 'oracle' && l.read);

export function foretold(key: string) {
  if (!heard()) return;
  const item = legendOfBranch(key);
  return item && !getLegend()?.have.has(item) ? lookup(LEGEND_KINDS, item) : undefined;
}

export function oracleRows(border: string, width = Infinity): string[] {
  const oracle = heard();
  if (!oracle) return [];
  const L = getLegend();
  if (!L) return [];
  const row = chronicleLine(border, width);
  const list = row(say('神託の巻物'), 1, 'bold');
  if (oracle.reading && adventure.history) for (const line of verses(adventure.history, oracle.reading)) list.push(...row(say(line), 3));
  for (const k of LEGEND_ORDER) {
    const kd = lookup(LEGEND_KINDS, k),
      branch = lookup(L.items, k).branch;
    if (!branch) continue;
    list.push(...row(kd.ch + ' ' + say(kd.name) + '  ' + (L.have.has(k) ? say('入手済み') : say(lookup(BRANCHES, branch).name)), 3));
  }
  return list;
}

/** 伝説の物が3つそろったか */
export const legendAll = (): boolean => {
  const L = getLegend();
  return !!L && L.have.size >= 3;
};
/** 最深部の手前の階で、下りが封じられているか（伝説の物が3つそろうまで。支道・異界にはない） */
export const descentSealed = (): boolean =>
  currentLocation.depth === FINAL_DEPTH - 1 && !currentLocation.branch && !currentLocation.realm && !legendAll();
/** 伝説の物を世界の中に描く：床に落ちている伝説の物（光の柱）と、封じられた下り階段のまわりの3つの印（手にした物は光る） */
export function drawLegendWorld(t: number): void {
  const L = getLegend();
  if (!L || !currentLocation.level) return;
  const level = currentLocation.level;
  for (const it of level.items || []) {
    if (it.taken || it.kind !== 'legend') continue;
    const [x, z] = cellCenter(it.i),
      kd = lookup(LEGEND_KINDS, must(it.legend, '伝説の物の種類')),
      c = kd.col,
      b = 2.4 + 0.6 * Math.sin(t * 2.5);
    addDynamicGlyph(x, 1.0 + Math.sin(t * 1.6) * 0.08, z, glyphIndex(kd.ch), 0.7, nth(c, 0) * b, nth(c, 1) * b, nth(c, 2) * b);
    for (let k = 0; k < 10; k++) {
      const a = t * 0.9 + (k / 10) * Math.PI * 2;
      addDynamicGlyph(
        x + Math.cos(a) * 0.5,
        0.3 + k * 0.04,
        z + Math.sin(a) * 0.5,
        glyphIndex('*'),
        0.1,
        nth(c, 0) * 2,
        nth(c, 1) * 2,
        nth(c, 2) * 2,
      );
    }
    for (let y = 0; y < 10; y++)
      addDynamicGlyph(
        x,
        1.4 + y * 0.5,
        z,
        glyphIndex('|'),
        0.2,
        nth(c, 0) * (1.2 - y * 0.1),
        nth(c, 1) * (1.2 - y * 0.1),
        nth(c, 2) * (1.2 - y * 0.1),
      );
  }
  if (descentSealed()) {
    const [x, z] = cellCenter(level.stairs);
    if (Math.hypot(x - player.x, z - player.z) < 30)
      LEGEND_ORDER.forEach((k, j) => {
        const a = (j / 3) * Math.PI * 2 + t * 0.3,
          kd = lookup(LEGEND_KINDS, k),
          has = L.have.has(k),
          c = kd.col,
          br = has ? 2.4 : 0.35;
        addDynamicGlyph(
          x + Math.cos(a) * 1.1,
          0.9,
          z + Math.sin(a) * 1.1,
          glyphIndex(kd.ch),
          0.4,
          nth(c, 0) * br,
          nth(c, 1) * br,
          nth(c, 2) * br,
        );
        for (let q = 0; q < 8; q++) {
          const b2 = a + q * 0.09;
          addDynamicGlyph(x + Math.cos(b2) * 1.1, 0.12, z + Math.sin(b2) * 1.1, glyphIndex('.'), 0.1, 0.5, 0.45, 0.7);
        }
      });
  }
}
/** まだ手にしていない物の手掛かり。声を出す間隔は、巻物のほかの行と同じにする。 */
export function oracleLegendHints(): string[] {
  const L = getLegend();
  const lines: string[] = [];
  if (!L) return lines;
  for (const k of LEGEND_ORDER) {
    if (L.have.has(k)) continue;
    const it = lookup(L.items, k);
    lines.push(
      jp`<b style="color:#bfe4ff">「</b>${lookup(LEGEND_KINDS, k).name}は、${lookup(BRANCH_HINT, must(it.branch, '伝説の物がある支道'))}で、主に抱かれている」`,
    );
  }
  return lines;
}
