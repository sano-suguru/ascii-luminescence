// 診断側も階の情報を読むため、計測側から直接参照すると循環する。
type Sink = (k: string, ms: number, v?: Record<string, unknown>) => void;
let sink: Sink | null = null;
/** 記録する先を入れる（null で止める） */
export function setTookSink(s: Sink | null): void {
  sink = s;
}
/** t0（performance.now で読んだ時刻）から今までの時間を、名前 k で記録する。v は添える値 */
export function took(k: string, t0: number, v?: Record<string, unknown>): void {
  if (sink) sink(k, performance.now() - t0, v);
}
