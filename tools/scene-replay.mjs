import { basename } from 'node:path';

// 画像は開いた場所の一組だけ読む。30階を連写した時に、全ての原寸画像を先に展開しない。
function playback({ clips, frames, seed }) {
  const get = (id) => globalThis.document.getElementById(id);
  const place = get('place'),
    progress = get('progress'),
    play = get('play');
  const framesAt = () => clips[place.selectedIndex].images;
  for (const clip of clips) place.add(new globalThis.Option(clip.place));
  let timer;
  const pause = () => {
    clearTimeout(timer);
    timer = undefined;
    play.textContent = '再生';
  };
  function show(index) {
    const { before, after } = framesAt()[index];
    const state = (s) => s.place + '　' + s.pos.join(', ') + '　体力 ' + s.hp;
    const showSide = (id, s) => {
      const box = get(id);
      box.hidden = !s;
      if (!s) return;
      const url = './' + encodeURIComponent(s.src);
      box.querySelector('img').src = url;
      box.querySelector('a').href = url;
      box.querySelector('span').textContent = state(s);
    };
    progress.value = String(index);
    showSide('old', before);
    showSide('now', after);
    get('details').textContent = 'シード ' + seed + '　' + frames[index] + '歩　' + (frames[index] / 30).toFixed(2) + ' 秒　' + after.input;
    const diff = before && !after.same;
    get('comparison').textContent = !before ? '' : diff ? '視点か場所が異なります' : '同じ視点';
    get('comparison').className = diff ? 'warn' : '';
  }
  const move = (i) => {
    pause();
    show(Math.max(0, Math.min(frames.length - 1, i)));
  };
  function run(i) {
    show(i);
    if (i === frames.length - 1) {
      pause();
      return;
    }
    play.textContent = '停止';
    timer = setTimeout(() => run(i + 1), (1000 * (frames[i + 1] - frames[i])) / 30);
  }
  place.onchange = () => move(0);
  progress.max = String(frames.length - 1);
  progress.oninput = () => move(+progress.value);
  get('prev').onclick = () => move(+progress.value - 1);
  get('next').onclick = () => move(+progress.value + 1);
  play.onclick = () => (timer !== undefined ? pause() : run(+progress.value === frames.length - 1 ? 0 : +progress.value));
  get('mono').onchange = (event) => get('screens').classList.toggle('mono', event.target.checked);
  move(0);
}

export function replayPage(rows, steps, seed) {
  const frames = [0],
    labels = ['開始'];
  for (const step of steps) {
    frames.push(frames.at(-1) + step.frames);
    labels.push(step.input.join('+') || '休止');
  }
  const frame = (s, i) => {
    if (!s) return;
    const src = basename(s.file);
    if (!/^[\w-]+\.png$/.test(src)) throw Error('連写のファイル名が不正です');
    return { src, place: s.place, pos: s.pos, hp: s.hp, input: labels[i], same: s.sameView };
  };
  const clips = rows.map((row) => {
    const previous = [row['shot-old'], ...(row['path-old'] ?? [])];
    const images = [row.shot, ...row.path].map((s, i) => ({ before: frame(previous[i], i), after: frame(s, i) }));
    return { place: row.place, images };
  });
  const json = JSON.stringify({ clips, frames, seed }).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>RUNE &amp; WICK　連写</title>
<style>
body{background:#0c0c14;color:#f4eedd;font:15px/1.6 system-ui,sans-serif;margin:2vw}
header,nav,#screens{display:flex;align-items:center;flex-wrap:wrap;gap:12px}
button,select{background:#242636;color:inherit;font:inherit;border:1px solid #626580;padding:4px 14px;border-radius:5px}
input{accent-color:#f5d594}#progress{flex:1;min-width:8rem}output,figcaption{font-variant-numeric:tabular-nums}#screens{margin-top:12px;align-items:start}
figure{margin:0;flex:1 1 min(100%,440px);max-width:1100px}img{width:100%;display:block;height:auto;aspect-ratio:16/9}
figcaption{color:#f2c890}figure span{color:#eee;margin-left:1em}#comparison{color:#95e4c9}#comparison.warn{color:#ffb056}
.mono img{filter:grayscale(1)}p{color:#b9b9cd}
</style>
<header><strong>RUNE &amp; WICK</strong><select id="place" aria-label="場所"></select><label><input type="checkbox" id="mono"> 白黒</label>
<output id="details"></output><span id="comparison"></span></header>
<div id="screens">
<figure id="old" hidden><figcaption>比較元<span></span></figcaption><a><img alt="比較元の画面"></a></figure>
<figure id="now"><figcaption>今回<span></span></figcaption><a><img alt="今回の画面"></a></figure>
</div>
<nav><button id="prev">前</button><button id="play">再生</button><button id="next">次</button><input type="range" min="0" id="progress" aria-label="コマ送り"></nav>
<p>写真を選ぶと原寸で開きます。表示秒数は最初の一枚から進めたゲーム内時間です。再生速度は描画性能の測定に使えません。</p>
<script>(${playback.toString()})(${json})</script></html>`;
}
