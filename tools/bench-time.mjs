// Chromium の同じページで区間の両端だけを読む。1歩ごとに問い合わせると通信待ちが入る。
export async function sampleTime(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
}

export function interval(start, end) {
  const delta = (name) => 1000 * (end[name] - start[name]);
  const wall = delta('Timestamp'),
    cpu = delta('ThreadTime'),
    process = delta('ProcessTime');
  if (![wall, cpu].every((n) => Number.isFinite(n) && n >= 0)) return null;
  // 同じスレッドの時刻も計測命令の途中で読まれる。わずかな逆転で負の待ち時間は作らない。
  return { wall, cpu, other: Math.max(0, wall - cpu), process: Number.isFinite(process) && process >= 0 ? process : null };
}
