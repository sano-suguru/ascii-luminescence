/** 撮る歩番号。一歩はゲームの仮想時計を1回進める操作。装備を考える時間は歩に含めない。 */
export function shotFrames(spec) {
  const list = new Set();
  if (spec === '') return [];
  for (const part of String(spec).split(',')) {
    const m = /^(\d+)(?:-(\d+)(?::(\d+))?)?$/.exec(part);
    const first = Number(m?.[1]),
      last = Number(m?.[2] ?? first),
      step = Number(m?.[3] ?? 1);
    if (!(first >= 1 && last >= first && last <= Number.MAX_SAFE_INTEGER && step >= 1 && Number.isSafeInteger(step)))
      throw new Error('--shots は1から始まる歩番号か範囲（例 30,50-70:5）');
    for (let i = first; i <= last; i += step) {
      list.add(i);
      if (list.size > 1000) throw new Error('--shots は1周につき1000枚まで');
    }
  }
  return [...list].sort((a, b) => a - b);
}

// ゲームと同じページで動く。手を決めた後、時計を進める直前に、役に見えた情報だけを記録する。
export function installTrace({ shots, skip }) {
  const game = window.__test;
  const log = { steps: 0, longest: null, samples: [], photos: [] };
  const round = (n) => Math.round(n * 100) / 100;
  let next = 0,
    start = 1,
    lastPlace = '',
    warm = false,
    longest = 0;
  const observe = (e, seconds, quiet, goal, target, keys) => {
    const frame = ++log.steps;
    if (quiet === 0) start = frame;
    if (quiet > longest) {
      longest = quiet;
      log.longest = { place: e.place, first: start, last: frame, seconds: round(quiet) };
    }
    const photo = shots[next] === frame;
    // 直前から残る粒子・手の動きを用意。ふだんと同じ歩幅を保つ。
    const visible = shots[next] - frame <= 30;
    if (warm !== visible) {
      game.skipPhase(visible ? [] : skip);
      warm = visible;
    }
    if (photo || e.place !== lastPlace || frame % 30 === 0) {
      lastPlace = e.place;
      log.samples.push({
        frame,
        seconds: round(seconds),
        place: e.place,
        x: round(e.x),
        z: round(e.z),
        yaw: round(e.yaw),
        pitch: round(e.pitch),
        hp: round(e.hp),
        kills: e.rec.kills,
        rooms: e.rooms,
        items: e.items.length,
        target: target?.key ?? null,
        goal: goal?.why ?? null,
        cell: goal?.i ?? null,
        keys: [...keys],
        threat: e.mobs.filter((m) => m.front && m.hostile && !m.sleep).map((m) => m.key),
        quiet: round(quiet),
      });
    }
    if (photo) next++;
    return photo;
  };
  window.__play.trace = log;
  window.__play.record = async (n) => {
    const before = next;
    const result = window.__play.run(n, observe);
    if (before === next) return { result };
    await game.frames(1);
    log.photos.push(log.steps);
    return { frame: log.steps, result };
  };
}
