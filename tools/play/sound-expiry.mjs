// --draw は本物の音源で動く。仮想時計が実時間より先に進むと、すでに鳴り終えた音が
// ブラウザでは数十分先に予約されたままになる。音源だけを止め直し、後始末は本来の ended に任せる。
// テスト時計の設定後、迷宮に入る前に、そのページに一度だけ入れる。
export function installSoundExpiry(w = window) {
  if (!w.AudioContext || !w.AudioScheduledSourceNode || !w.AudioBufferSourceNode) return;
  const p = w.AudioScheduledSourceNode.prototype,
    b = w.AudioBufferSourceNode.prototype,
    { value: stop } = Object.getOwnPropertyDescriptor(p, 'stop'),
    { value: start } = Object.getOwnPropertyDescriptor(b, 'start'),
    playing = new Map();
  // 旋律や残響に使う一回限りの音は、stop の予約がなくてもバッファの終わりで止まる。
  // ゲーム中のバッファは再生速度を開始時に決め、その後は変えない。
  b.start = function (...args) {
    start.apply(this, args);
    if (!(this.context instanceof w.AudioContext) || this.loop || !this.buffer) return;
    const [when = 0, offset = 0, duration = Infinity] = args,
      rate = this.playbackRate.value;
    if (!(rate > 0)) return;
    const length = Math.max(0, Math.min(duration, this.buffer.duration - offset)) / rate,
      end = Math.max(when, this.context.currentTime) + length;
    playing.set(this, { end, until: end });
  };
  // stop は最後に予約した時刻が有効。曲の場面が切り替わる時など、同じ音を止め直すことがある。
  p.stop = function (...args) {
    stop.apply(this, args);
    if (!(this.context instanceof w.AudioContext)) return;
    const [when = 0] = args;
    if (when === 0) {
      playing.delete(this);
      return;
    }
    const end = playing.get(this)?.end ?? Infinity;
    playing.set(this, { end, until: Math.min(end, when) });
  };
  w.setInterval(() => {
    for (const [src, time] of playing) {
      if (src.context.currentTime < time.until) continue;
      playing.delete(src);
      stop.call(src, 0);
    }
  }, 500);
}
