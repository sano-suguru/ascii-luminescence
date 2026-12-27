import { MAP_WIDTH, TILE_FLOOR, LQ_DEEP, LQ_LAVA } from '../src/lib/world.ts';

// 柱や台に置かれた物は、隣のマスまで到達できればよい。階段と門はそのマスに踏み込む必要がある。
export function reachProblems(level, isFinalFloor, avoid) {
  const cellCount = level.tile.length,
    walkable = (i) => i >= 0 && i < cellCount && level.tile[i] === TILE_FLOOR && level.liquid[i] !== LQ_DEEP && level.liquid[i] !== LQ_LAVA;
  // 上下左右の隣（左右は行の端で回り込まない）
  const neighbors = (c) =>
    [c % MAP_WIDTH > 0 ? c - 1 : -1, c % MAP_WIDTH < MAP_WIDTH - 1 ? c + 1 : -1, c - MAP_WIDTH, c + MAP_WIDTH].filter(
      (j) => j >= 0 && j < cellCount,
    );
  const distance = new Int32Array(cellCount).fill(-1),
    queue = [level.start];
  distance[level.start] = 0;
  for (let head = 0; head < queue.length; head++) {
    const c = queue[head];
    for (const j of neighbors(c)) {
      if (walkable(j) && !avoid?.has(j) && distance[j] < 0) {
        distance[j] = distance[c] + 1;
        queue.push(j);
      }
    }
  }
  const reach = (i) => distance[i] >= 0 || neighbors(i).some((j) => distance[j] >= 0);
  const goals = [];
  if (level.stairs >= 0) goals.push(['階段', level.stairs]);
  if (level.bstairs) goals.push(['支道の入口', level.bstairs.cell]);
  if (level.portal) goals.push(['異界の門', level.portal.cell]);
  if (level.upstairs >= 0) goals.push(['戻りの階段', level.upstairs]);
  // 踏まずに先へ進む検査でも、避けた入口までは来られて、踏めば入れる必要がある。
  const blocked = goals.filter(([, i]) => !walkable(i) || (avoid?.has(i) ? !reach(i) : distance[i] < 0));
  for (const it of level.items) if (!reach(it.i)) blocked.push([`物（${it.kind}）`, it.i]);
  const missing = blocked.map(([k, i]) => `${k} @${i % MAP_WIDTH},${(i / MAP_WIDTH) | 0}`);
  if (!walkable(level.start)) missing.unshift('スタートが歩けないマス');
  if (level.stairs < 0 && !isFinalFloor && !level.bstairs) missing.push('階段が無い');
  return missing;
}

// ブラウザから Node へ渡す、調べるのに要る所だけ。タイルと液体は、1マス1文字の文字列に詰める（数の配列のままだと、渡すのが遅い）。
// ページの中で動かすので、外の名前を使わない
export const reachPart = (level) => {
  const pack = (a) => {
    let s = '';
    for (let i = 0; i < a.length; i += 4096) s += String.fromCharCode(...a.subarray(i, i + 4096));
    return s;
  };
  return {
    tile: pack(level.tile),
    liquid: pack(level.liquid),
    start: level.start,
    stairs: level.stairs,
    bstairs: level.bstairs && { cell: level.bstairs.cell },
    portal: level.portal && { cell: level.portal.cell },
    upstairs: level.upstairs,
    items: level.items.map((it) => ({ kind: it.kind, i: it.i })),
  };
};
// reachPart で詰めた物を、reachProblems に渡せる形に戻す
export const unpackReach = (packed) => ({
  ...packed,
  tile: Uint8Array.from(packed.tile, (c) => c.charCodeAt(0)),
  liquid: Uint8Array.from(packed.liquid, (c) => c.charCodeAt(0)),
});
