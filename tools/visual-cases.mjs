import { PNG } from 'pngjs';

// --only は --update と一緒に使える。一つでも名前が違ったら、撮影や上書きを始める前に止める。
export function visualCases(all, args) {
  const wanted = new Set();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === '--only') {
      const names = args[++i]?.split(',') ?? [''];
      for (const name of names) {
        if (!all.some((s) => s.name === name))
          throw new Error(`--only に場面の名前を書く（${name || '指定なし'}）。選べる場面：${all.map((s) => s.name).join(',')}`);
        wanted.add(name);
      }
    } else if (!['--update', '--soft', '--sheet'].includes(flag)) throw new Error(`知らない指定：${flag}`);
  }
  const update = args.includes('--update'),
    sheet = args.includes('--sheet');
  if (update && sheet) throw new Error('先に --sheet で差を確かめてから、--update で基準を更新する');
  return { scenes: wanted.size ? all.filter((s) => wanted.has(s.name)) : all, update, soft: args.includes('--soft'), sheet };
}

export function compareRow(before, current, diff) {
  const { width, height } = before;
  const strip = new PNG({ width: 3 * width, height });
  for (const [i, png] of [before, current, diff].entries()) PNG.bitblt(png, strip, 0, 0, width, height, i * width, 0);
  return strip;
}
