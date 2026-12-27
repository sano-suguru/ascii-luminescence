// 画素の比が 1 を切ると文字が潰れるので、先に光のにじみを切る。
// 低電力モードなど端末側の制限なら画質を落としても速くならない。同じ場面の安定したフレーム同士で効果を比べる。
export const QUALITY = {
  slowFrameSeconds: 1 / 48,
  warmupSeconds: 3,
  sampleWindowSeconds: 2.5,
  pixelRatioStep: 0.2,
  sharpRatio: 1,
  minimumRatio: 0.75,
  minimumGain: 0.1,
};

export interface Quality {
  /** 描く細かさ（画素の比） */
  pr: number;
  /** 光のにじみを描くか */
  bloom: boolean;
}

export function nextQuality(avg: number, q: Quality): Quality | null {
  if (!(avg > QUALITY.slowFrameSeconds)) return null;
  // 100分の1に丸める（0.2 ずつ引くと、小数の誤差で止まる所のすぐ上に止まり、もう1段かかるため）
  const down = (to: number): number => Math.max(to, Math.round((q.pr - QUALITY.pixelRatioStep) * 100) / 100);
  if (q.pr > QUALITY.sharpRatio) return { pr: down(QUALITY.sharpRatio), bloom: q.bloom };
  if (q.bloom) return { pr: q.pr, bloom: false };
  if (q.pr > QUALITY.minimumRatio) return { pr: down(QUALITY.minimumRatio), bloom: false };
  return null;
}

/** 画質を下げる途中の状態：今の画質 q・直前に1段下げたなら、その前の画質と平均 prev・効かずに戻して、もう変えないか done */
export interface QualityRun {
  q: Quality;
  prev: { q: Quality; avg: number } | null;
  done: boolean;
}

export function stepQuality(avg: number, run: QualityRun): QualityRun {
  if (run.done) return run;
  // 直前に下げた段が効いたか。効かなければ、前の画質に戻して止める
  if (run.prev && !(avg < run.prev.avg * (1 - QUALITY.minimumGain))) return { q: run.prev.q, prev: null, done: true };
  const q = nextQuality(avg, run.q);
  return q ? { q, prev: { q: run.q, avg }, done: false } : { q: run.q, prev: null, done: false };
}

// 測定中の画質は効果が未確認なので、比較が途切れたら戻す。
export function holdQuality(run: QualityRun): QualityRun {
  return run.prev && !run.done ? { q: run.prev.q, prev: null, done: false } : run;
}
