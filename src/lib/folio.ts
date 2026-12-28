import { nth } from './array.ts';
import { say } from './lang.ts';
import { carvings, matched, pairFor, reveal, type Rubbing } from './rubbings.ts';
import { boxText, wrapPlain } from './text.ts';

// 片面19文字、6段。波・糸・煙を中央の綴じ目でつなぐ。
const prints: Record<Rubbing, readonly string[]> = {
  press: [
    '          _____',
    "   .-----'    /|  .",
    '  / #### :== / | ..',
    ' /__=_#_____/  /#::',
    ' |===#=====:| /==--',
    " '---------''~  ..",
  ],
  tombs: [
    '         .   __',
    '  .--.   _  /  \\  .',
    '_/ #  \\ / \\ |  | //',
    ':| #  | | | |  |/__',
    '-|____|=|_|=:==::--',
    ' .   ^,     ,..',
  ],
  well: ['  .   --+-   .   *', '   _/===o===\\_', '   |   (*)   |  .', '   |   _|_   |   ..', '  /-----O-----\\ ...', "  '=[_]=[_]=[_]"],
  stars: ['       *------.', '  .     \\  .   \\  .', '        .O     *', " .    .'      /  .", "...*-' . __.-'", '    \\_.*       +'],
  pier: ['   .         *   .', '  i   i     _,,-', "  |___|.---'   .", '__|_:_|=========|__', '  |   |   |    |~', '~=~   =~  ~~~  ~~=~'],
  wreck: ['     .    /|', '    /    /:|   .', '   /    /--|', '.        \\/|', '~ ~ \\======+===/ ~~', '~===~=-    ~~=~=~'],
  grove: ['      .Y.      .', '  .v&v@v#v.   .Y', " '*Y&Y*#&Y' .v&Y*", "   \\\\|#//   '*Y*'", '  __\\Y#/      |', '~~===##=~==~~===~=~'],
  fangs: [
    ' .  ,_      _,    .',
    '  ./##\\____/##\\.',
    '  #/---v--v---\\#',
    ' /# \\        / #\\',
    '_#   V      V   #__',
    '~   . .    .  ::~..',
  ],
  foundry: ['     |    |    .', '     [####]   *', "    /_#TT#_\\   .  '", ' .    o--i    * .--', '  >========<   ./', '     |##|  \\___/'],
  bellows: ['    .      .  :', '           ) (', '   |\\     (^^^)', '-==) \\   [#####]', '   |/\\\\_ |{T.T}|', '____ .^^:/=====\\__'],
  web: ['\\    |    /      .', ' \\\\_/+\\_//   _', "--o-.X.-o---' '--..", " //'-+-'\\\\", "/    |    \\   .   '", "     '     '"],
  loom: ['    _________', ' .  |!|!|!|!|   *', '..--|===X===|...', "    | |*|:|*|  '--.", '   /|_|_|_|_|\\', '  /____/ \\____\\'],
  coil: ['    __       .', "  /'oo>  .--.", '  \\VV\\_ / /\\\\\\', '   \\VVV/ / . \\\\', "    '---'  \\_/S----", '  ..     .     ...'],
  prism: ['      /S\\S\\S\\S\\', '  .    \\S\\S\\S/   .', '        \\S\\S/', '   .     \\S/  .', '---S------V::.', "   ..        ':.."],
  lens: [' \\   |. * . |   /', '  \\__|_*____|__/', '     \\  *  /', '  .   \\___/ *----..', '    .  / \\     .', "   *  '   '"],
  shuttle: ['         .-^-.', ' .      /  |  \\', '    _. /---*---\\', ".--'  '\\   |   / .", '   .    \\  |  /', '         \\ V /'],
  plume: [
    '  \\\\\\     .  /  /',
    '    \\\\\\   __/  /',
    '   .  \\V>(= ) //',
    "  __     \\V\\//'  ..",
    "    '---/ ^  \\--",
    "   ^  ^ '/  ^ \\",
  ],
  kiln: ['     ..     ..', "  .  )'  .  ('", '    [V]    [V]', '.. /###\\  /###\\', '   #/^\\#  #/^\\#', '--=/~~~\\==/~~~\\=--'],
  bell: ['      __O__', '     /     \\', '    /   =   \\ .', '.  /____=____\\ <---', "--'-----o-----'----", "    '       '"],
  watch: ['          /\\', '         /=:\\', '      .-======-.', "----'  | =]  |", '-------|-----|-----', '   /  /|     |\\  \\\\'],
};
const clues: Record<Rubbing, string> = {
  press: '石の迷宮で、裏返った文字を探せ。',
  tombs: '墓所で、墨の匂いをたどれ。',
  well: '星を映す水が、石の迷宮にある。',
  stars: '深淵で、星の欠けたところを見上げよ。',
  pier: '大洞窟に、岸のない船着き場がある。',
  wreck: '水没神殿で、折れた柱を探せ。',
  grove: '大洞窟の川には、光る岸がある。',
  fangs: '獣の巣で、口を開けた門をくぐれ。',
  foundry: '溶岩の海の工房で、頭上に注意。',
  bellows: '溶岩の海で、息をする炎を探せ。',
  web: '蜘蛛の巣で、風の音を聴け。',
  loom: '古代の廃墟の水路で、細い糸をたどれ。',
  coil: '蛇の穴に、主のいない鱗がある。',
  prism: '研究所で、硝子の隙間をのぞけ。',
  lens: '氷の洞窟の天井に、空がのぞく。',
  shuttle: '深淵で、風に揺れる糸をたどれ。',
  plume: '火山の灰に、片方の翼が眠る。',
  kiln: '砦の奥で、二つ並んだ火を探せ。',
  bell: '廃墟で、四本の橋が交わる場所を探せ。',
  watch: '砦で、見張りのいない高みを探せ。',
};
const missing = [
  '.                 .',
  '                   ',
  '         .         ',
  '        .?.        ',
  '                   ',
  "'                 '",
];

export const sheetCount = Object.keys(prints).length;
export const pages = (seen: readonly Rubbing[]) => Array.from(new Set(seen.toReversed().map(pairFor)));
const border = '<span class="f">|</span> ';
const gold = '#ffcf80',
  blue = '#86ddf5';
const paint = (ink: string, s: string) => `<span style="color:${ink}">${s}</span>`;
const tab = (id: string, label: string) => `<button class="sl" type="button" id="${id}">[ ${label} ]</button>`;

export function folioText(seen: readonly Rubbing[], page: number): string {
  const list = pages(seen),
    p = nth(list, page),
    story = reveal(p.left, seen);
  const rows = [
    '+-- ' + say('拓本帳') + '  ' + seen.length + '/' + sheetCount + ' ---',
    border +
      '<b>[' +
      p.mark +
      ']</b>  ' +
      (page + 1) +
      ' / ' +
      list.length +
      '    ' +
      say('対になった拓本') +
      ' ' +
      matched(seen) +
      '/' +
      sheetCount / 2,
  ];
  const half = (key: Rubbing, y: number, ink: string) => {
    const known = seen.includes(key),
      row = nth(known ? prints[key] : missing, y)
        .padEnd(19)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    return known ? paint(ink, row) : '<span class="f">' + row + '</span>';
  };
  for (let y = 0; y < missing.length; y++) rows.push(border + '      ' + half(p.left, y, gold) + half(p.right, y, blue));
  for (const k of [p.left, p.right]) {
    if (!seen.includes(k)) {
      rows.push(border + '<span class="lab">[' + p.mark + ']  . . .</span>');
      for (const line of wrapPlain(say(clues[k]), 48)) rows.push(border + '  <span class="lab">' + line + '</span>');
      continue;
    }
    const { name, note } = carvings[k];
    rows.push(border + paint(k === p.left ? gold : blue, '[' + p.mark + '] ' + say(name)));
    for (const line of wrapPlain(say(note), 48)) rows.push(border + '  ' + line);
  }
  const caption = story ?? say('もう一枚は、どこかにある同じ印。');
  for (const line of wrapPlain(caption, 50)) rows.push(border + (story ? '<b>' + line + '</b>' : '<span class="lab">' + line + '</span>'));
  for (const line of wrapPlain(say('一度の探索で対をそろえると伝承 +1。'), 42)) rows.push(border + '<span class="lab">' + line + '</span>');
  const turn = list.length > 1 ? tab('folioPrev', say('前へ')) + '    ' + tab('folioNext', say('次へ')) + '    ' : '';
  rows.push(border + turn + tab('folioBack', say('もどる')), '+---');
  return boxText(rows, 52);
}
