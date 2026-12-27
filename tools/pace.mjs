#!/usr/bin/env node
// 実戦の獲得量ではなく、各階に初めからいる敵だけで見積もる。途中で湧く敵、寄り道、倒し方による差は含まない。
// 頭数の割合と経験の割合は一致しないので、経験の少ない順と多い順で幅を見る。
// node tools/pace.mjs [--seeds 202,1,2] [--to oracle|town|bigroom|fortress|深さ] [--rate 0.7] [--json]
import { withBrowser, newPage, openTest } from '../tests/lib.mjs';

// 引数：知らない物（--seed の書き間違い、--rate=0.6 の形など）は、黙って既定で走らないように止める
const VALUED = ['--seeds', '--to', '--rate'];
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (VALUED.includes(a)) i++;
  else if (a !== '--json') throw new Error(`知らない引数：${a}（使えるのは ${[...VALUED, '--json'].join('・')}）`);
}
// 値の要る引数：書いたのに値が無い（最後にある・次が -- で始まる）時は止める
const opt = (k, d) => {
  const i = process.argv.indexOf(k);
  if (i < 0) return d;
  const v = process.argv[i + 1];
  if (v === undefined || v.startsWith('--')) throw new Error(`${k} の後に値が無い`);
  return v;
};
const seedArg = opt('--seeds', '202,1,2,3,4,5,6,7,8,9').split(',');
// 空の項目（202,,1 や終わりのコンマ）は Number で 0 になるので、数字だけの項目かで見る
if (seedArg.some((s) => !/^\d+$/.test(s))) throw new Error('--seeds は 0 以上の整数をコンマで区切る（空の項目は置かない）');
const seeds = seedArg.map(Number);
const to = opt('--to', null);
const rate = Number(opt('--rate', '0.7'));
if (!(rate > 0 && rate <= 1)) throw new Error(`--rate は 0 より大きく 1 以下：${rate}`);
// 見出しの割合（0.7 は「7割」、0.65 は「6.5割」。小数の誤差を出さない）
const wari = `${Math.round(rate * 100) / 10}割`;

const CASES = [
  ['total', `合計の${wari}`],
  ['headLow', `頭数${wari}(少)`],
  ['headHigh', `頭数${wari}(多)`],
  ['all', '全部'],
];

// 経験 e を、レベル 1 から積んだ時のレベル（need[n-1] はレベル n から次へ要る量）。表の終わりを越えたら、上限の値を本当の値に見せないよう止める
const levelOf = (e, need) => {
  let n = 1;
  for (const k of need) {
    if (e < k) return n;
    e -= k;
    n++;
  }
  throw new Error(`経験が、__test.expHere の要る経験の表（Lv${need.length} まで）を越えた。表を長くする`);
};
const sum = (a) => a.reduce((s, v) => s + v, 0);
// 頭数の割合：階ごとに、その階の敵の round(頭数×割合) 体を、経験の少ない方から（high なら多い方から）取って足す。
// 階ごとに丸めるので、敵の少ない階が多いと、全部の頭数の割合からずれる（0.7 なら、1体の階は1体、3体の階は2体）
const headPart = (exp, high) => sum([...exp].sort((x, y) => (high ? y - x : x - y)).slice(0, Math.round(exp.length * rate)));
// 道を --to で切る（特別な階の key か、深さの数。そこまでを含む）
const cut = (route) => {
  if (to === null) return route;
  const i = route.findIndex((p) => (/^\d+$/.test(to) ? p.depth === Number(to) : p.inter === to));
  if (i < 0) throw new Error(`--to ${to} が本道に無い（${route.map((p) => p.inter ?? p.depth).join('・')}）`);
  return route.slice(0, i + 1);
};

const errs = [];
const rows = await withBrowser(async ({ browser, base }) => {
  const out = [];
  for (const seed of seeds) {
    const pg = await newPage(browser, errs, { width: 320, height: 180 });
    await openTest(pg, base, `seed=${seed}`);
    const route = cut(await pg.evaluate(() => __test.route()));
    const acc = { total: 0, headLow: 0, headHigh: 0, all: 0 };
    const stops = [];
    for (const p of route) {
      // 入った直後に読む（newLevel がその場で生き物を置く。ゲームを進めると、倒れる物や湧く物で数がずれる）
      const h = await pg.evaluate((p) => {
        if (p.inter) dbg.inter(p.inter);
        else dbg.go(p.depth);
        return __test.expHere();
      }, p);
      const exp = h.mobs.map((m) => m.exp).filter((e) => e > 0);
      // 着いた時のレベル（それより前の場所で入った経験）を記してから、この場所の敵の分を足す
      stops.push({
        place: h.place,
        special: !!p.inter,
        count: exp.length,
        exp: sum(exp),
        cases: Object.fromEntries(CASES.map(([k]) => [k, { exp: acc[k], lvl: levelOf(acc[k], h.need) }])),
      });
      acc.all += sum(exp);
      acc.total = Math.floor(acc.all * rate);
      acc.headLow += headPart(exp, false);
      acc.headHigh += headPart(exp, true);
    }
    await pg.close();
    out.push({ seed, stops });
  }
  return out;
});

// process.exit は使わない（パイプへの書き出しが非同期の所では、JSON が書き切られる前に終わることがある）
if (errs.length) {
  console.error(errs.join('\n'));
  process.exitCode = 1;
} else if (process.argv.includes('--json')) console.log(JSON.stringify({ rate, rows }, null, 2));
else printTable();

function printTable() {
  // 全角の文字は2マスとして、幅 w に左寄せ
  const pad = (s, w) => s + ' '.repeat(Math.max(1, w - [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0xff ? 2 : 1), 0)));
  const name = (st) => (st.special ? '＊' : '') + (/^\d+$/.test(st.place) ? `深度${st.place}` : st.place);
  for (const r of rows) {
    console.log(`\nシード ${r.seed}`);
    console.log('  ' + pad('着いた場所', 16) + pad('敵', 6) + CASES.map(([, l]) => pad(l, 13)).join(''));
    for (const st of r.stops)
      console.log(
        '  ' +
          pad(name(st), 16) +
          pad(String(st.count), 6) +
          CASES.map(([k]) => pad(`Lv${st.cases[k].lvl}（${st.cases[k].exp}）`, 13)).join(''),
      );
  }
  // 場所ごとの散らばり（大広間と砦は、シードで入る深さが違うので、場所の名前でまとめる）
  console.log('\nまとめ（着いた場所ごとの、レベルとシードの数）');
  const names = [];
  for (const r of rows) for (const st of r.stops) if (!names.includes(name(st))) names.push(name(st));
  for (const n of names) {
    const parts = CASES.map(([k, l]) => {
      const by = {};
      for (const r of rows) {
        const st = r.stops.find((s) => name(s) === n);
        if (st) by[st.cases[k].lvl] = (by[st.cases[k].lvl] || 0) + 1;
      }
      return `${l} ${Object.entries(by)
        .map(([lv, c]) => `Lv${lv}:${c}`)
        .join(' ')}`;
    });
    console.log('  ' + pad(n, 16) + parts.join(' ｜ '));
  }
}
