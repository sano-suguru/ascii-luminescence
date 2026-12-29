import type { Court } from './courts.ts';
import type { RefugeKind } from './refuges.ts';
import type { Level } from './generate.ts';
import { say } from './lang.ts';
import { chronicleLine } from './chronicle.ts';
import { wrapPlain } from './text.ts';
import { MAP_WIDTH as W } from './world.ts';
import { must } from './array.ts';

export type Rubbing = RefugeKind | Court['kind'];
export const carvings: Record<Rubbing, { name: string; note: string }> = {
  press: { name: '石工の大書', note: '最後の頁だけ、文字が裏返っている。' },
  tombs: { name: '無銘の墓列', note: '墓の窪みに、刷り墨が残っている。' },
  well: { name: '星汲みの井戸', note: '釣瓶の底に、小さな夜空がある。' },
  stars: { name: '欠けた星座', note: '円の端で、一粒だけ星が動く。' },
  pier: { name: '宙の渡し場', note: '船べりに、子供の背丈を刻んだ跡。' },
  wreck: { name: '沈んだ帆', note: '折れた帆柱にも、同じ傷が並ぶ。' },
  grove: { name: '片岸の樹林', note: '水辺にだけ芽吹く木。根元に乳歯。' },
  fangs: { name: '獣の牙門', note: '牙の奥に年輪が見える。' },
  foundry: { name: '吊り槌の工房', note: '打ちかけの鍵が、どれも温かい。' },
  bellows: { name: '風を吐く炉', note: '鞴を踏む板に、小さな足跡が二つ。' },
  web: { name: '風捕りの巣', note: '蜘蛛の糸を指で弾くと、遠くで機が鳴る。' },
  loom: { name: '星織りの機', note: '経糸をたどると闇の奥まで続く。' },
  coil: { name: '蛇の抜け殻', note: '鱗に刻まれた、螺旋の目盛り。' },
  prism: { name: '逆さの螺旋', note: '硝子の塔に、鱗の形の穴がある。' },
  lens: { name: '氷の天窓', note: '氷の向こうで、風のない空に凧が揺れた。' },
  shuttle: { name: '深淵の大凧', note: '凧糸の結び目に霜が降りている。' },
  plume: { name: '灰の火鳥', note: '片翼にだけ、鋳型の継ぎ目がある。' },
  kiln: { name: '双子の鋳炉', note: '片方の炉から、銅の羽根がこぼれている。' },
  bell: { name: '四つ橋の鐘', note: '鐘には舌がない。内側に一筋の傷。' },
  watch: { name: '空の見張り台', note: '矢筒は空。窓辺に矢羽が一枚。' },
};

// 片方だけでも読める。もう一方をどこで見つけるかは、文と刻印から想像できる余地を残す。
const pairs: readonly { left: Rubbing; right: Rubbing; mark: string; reveal: string }[] = [
  { mark: '#', left: 'press', right: 'tombs', reveal: '石工は墓を版にして、死者の名を子に渡した。' },
  { mark: 'O', left: 'well', right: 'stars', reveal: '最初の星は、井戸の底から汲み上げられた。' },
  { mark: '~', left: 'pier', right: 'wreck', reveal: '舟が沈んだ年に、あの子は父の背を越えた。' },
  { mark: 'Y', left: 'grove', right: 'fangs', reveal: '森を守る獣は、百年ごとに牙を植え替えた。' },
  { mark: 'T', left: 'foundry', right: 'bellows', reveal: '弟が風を送り、姉が町の合鍵を打った。' },
  { mark: 'X', left: 'web', right: 'loom', reveal: '織り手が眠る間は、蜘蛛が夜を織っていた。' },
  { mark: 'S', left: 'coil', right: 'prism', reveal: '錬金術師は蛇の脱皮で歳月を測った。' },
  { mark: '*', left: 'lens', right: 'shuttle', reveal: '地上から来た最後の手紙は、凧に結ばれていた。' },
  { mark: 'V', left: 'plume', right: 'kiln', reveal: '砦の職人は火鳥にもう一度、翼を与えた。' },
  { mark: '=', left: 'bell', right: 'watch', reveal: '見張りは最後の矢で鐘を鳴らし、町を起こした。' },
];
export const pairFor = (k: Rubbing) =>
  must(
    pairs.find((p) => p.left === k || p.right === k),
    '刻印の対',
  );
export const sigil = (k: Rubbing): string => pairFor(k).mark;
export const isRubbings = (v: unknown): v is Rubbing[] =>
  Array.isArray(v) &&
  v.length <= pairs.length * 2 &&
  v.every((k) => typeof k === 'string' && Object.hasOwn(carvings, k)) &&
  new Set(v).size === v.length;
export const matched = (seen: readonly Rubbing[]): number => pairs.filter((p) => seen.includes(p.left) && seen.includes(p.right)).length;

export function rubbingAt(l: Level, i: number): Rubbing | undefined {
  const r = l.refuge,
    room = l.rooms[l.roomOf[i] ?? -1];
  const key = r?.kind ?? room?.court?.kind;
  if (!key) return;
  const center = r?.center ?? (room ? room.cy * W + room.cx : -1);
  if (i === center || Math.abs(i - center) === 1 || Math.abs(i - center) === W) {
    if ((r ? r.cells : room?.cells)?.includes(i)) return key;
  }
  return;
}
export function reveal(k: Rubbing, seen: readonly Rubbing[]): string | undefined {
  const p = pairFor(k);
  return seen.includes(p.left) && seen.includes(p.right) ? say(p.reveal) : undefined;
}

/** 年代記では見つけた順の逆に並べ、対はそろった所へまとめる。歩きながら開く時は最新の一枚だけ。 */
export function rubbingRows(seen: readonly Rubbing[], border: string, compact: boolean, width = Infinity): string[] {
  if (!seen.length) return [];
  const row = chronicleLine(border, width);
  const lines = row(say('刻印の拓本'), 1, 'bold', ' ' + seen.length + '   ' + say('対になった拓本') + ' ' + matched(seen));
  if (!compact) lines.push(...row(say('同じ印を二つ写すと、伝承が一つ増える。'), 3));
  const done = new Set<string>();
  for (const k of seen.toReversed()) {
    const p = pairFor(k);
    if (done.has(p.mark)) continue;
    done.add(p.mark);
    const end = reveal(k, seen);
    const entries = end && !compact ? [k, k === p.left ? p.right : p.left] : [k];
    for (const key of entries) {
      lines.push(...row('[' + p.mark + '] ' + say(carvings[key].name), 2, 'bold'));
      if (!compact || !end) for (const text of wrapPlain(say(carvings[key].note), 44)) lines.push(...row(text, 4));
    }
    if (end) for (const text of wrapPlain(end, 44)) lines.push(...row('+ ' + text, 2, 'gold'));
    if (compact) break;
  }
  return lines;
}

export function lastMark(seen: readonly Rubbing[] | undefined, border: string): string[] {
  if (!seen?.length) return [];
  const k = must(seen.at(-1));
  const intro = border + '  <b>[' + sigil(k) + '] ' + say(carvings[k].name) + '</b>';
  const text = reveal(k, seen) ?? say(carvings[k].note);
  return [intro, ...wrapPlain(text, 51).map((t) => border + '    ' + t)];
}
