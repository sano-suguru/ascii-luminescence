// 入り直した同じ階は訪問ごとに分ける。歩いている時間と装備の画面を見ている時間は別の時計で数える。
export function installPace(port = window.__play) {
  let previous,
    tile,
    before,
    lastX,
    lastZ,
    quietSteps = 0,
    walk = 0,
    cells;
  port.countStep = (place, i, x, z, step, quiet, cell) => {
    if (previous !== place) {
      previous = place;
      cells = new Set([i]);
      tile = i;
      before = undefined;
      lastX = x;
      lastZ = z;
      quietSteps = walk = 0;
      place.pace = { cells: 1, repeat: 0, back: 0, walk: 0, quietWalk: 0, pack: 0 };
      return;
    }
    const p = place.pace;
    // 1歩で1マス以上飛ぶワープは歩行にも引き返しにも数えない。
    const d = Math.hypot(x - lastX, z - lastZ);
    if (quiet <= 0) quietSteps = 0;
    if (d > 0.01 && d < cell) {
      walk++;
      p.walk = Math.round(walk * step * 10) / 10;
      if (quiet > 0) {
        quietSteps++;
        p.quietWalk = Math.max(p.quietWalk, Math.round(quietSteps * step * 10) / 10);
      }
    }
    if (tile !== i) {
      if (d < cell) {
        if (cells.has(i)) p.repeat++;
        if (before === i) p.back++;
      }
      cells.add(i);
      p.cells = cells.size;
      before = d < cell ? tile : undefined;
      tile = i;
    }
    lastX = x;
    lastZ = z;
  };
}

export function playScreen(value, shooting) {
  if (!value) return shooting ? { width: 960, height: 540 } : { width: 480, height: 270 };
  const match = /^(\d+)[x×](\d+)$/.exec(value);
  if (!match) throw Error('--viewport は 1280x800 のように指定する');
  const width = Number(match[1]),
    height = Number(match[2]);
  if (width < 160 || height < 90 || width > 4096 || height > 4096) throw Error('画面の幅は160〜4096、高さは90〜4096');
  return { width, height };
}
