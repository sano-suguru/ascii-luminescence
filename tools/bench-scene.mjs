// ページに送る関数。選ぶ条件と、実際に置けたかの照合を一度で行う。
export function benchCrowd(game = globalThis.__test) {
  game.clearAll();
  const { w, h } = game.size(),
    [px, pz] = game.state().pos;
  const cells = [];
  game.fov();
  for (let i = 0; i < w * h; i++) {
    const c = game.cell(i);
    if (!c.floor || !c.seen || c.water || c.bog || c.tall || c.fire > 0 || (i % w) % 2 !== 0) continue;
    const d = Math.hypot(c.x - px, c.z - pz);
    if (d > 3) cells.push({ i, d });
  }
  const near = cells.sort((a, b) => a.d - b.d).slice(0, 12);
  if (near.length !== 12) return { error: '置ける床が ' + near.length + ' しか無い' };
  const lineup = near.map(({ i }, n) => [['k', 'O', 'T', 's'][n % 4], i]);
  for (const [key, cell] of lineup) {
    const result = game.summon(key, cell);
    if (typeof result !== 'number') return { error: key + ' を置けない（' + result + '）' };
  }
  const actual = game.state().monsters;
  if (actual.length !== lineup.length) return { error: '群れが ' + actual.length + ' 体しかいない' };
  for (const [j, [key, cell]] of lineup.entries()) {
    const [kind, x, z] = actual[j];
    if (kind !== key || Math.floor(x / 2) + w * Math.floor(z / 2) !== cell) return { error: j + 1 + ' 体目の種類か配置が異なる' };
  }
  return { lineup };
}

export function sameScene(before, after) {
  return (
    !!before &&
    before.query === after.query &&
    before.form === after.form &&
    before.portrait === after.portrait &&
    (before.low ?? false) === after.low &&
    (before.frameCount ?? 4) === after.frameCount &&
    (before.sec ?? 6) === after.sec &&
    JSON.stringify(before.lineup) === JSON.stringify(after.lineup)
  );
}

// 生き物が近くにいるだけでは、その姿を描く負荷を測ったことにはならない。
export function bossInView({ target, form }, game = globalThis.__test) {
  const m = game.eyes().mobs.find((m) => m.key === target);
  if (!m?.front) return { error: '正面に主が見えない' };
  const view = game.monsterView(target);
  if (!view?.glyphs || view.form !== form || !(view.cut < 0.5)) return { error: '主の姿を確認できない' };
  const [x, z] = game.state().pos;
  return { distance: +Math.hypot(x - m.x, z - m.z).toFixed(2), pos: [x, z], foe: [m.x, m.z], cut: view.cut };
}
