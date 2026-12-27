import { CELL, MAP_WIDTH, MAP_HEIGHT, TILE_WALL } from './world.ts';

// 上から下へ、5字×8段で石一枚。明るい点を面に散らさず、窪みの縁や金具へ寄せる。
// 奥の字は目地で透かし、明かりを持つ画は o の位置だけに置く。
const panels: Readonly<Record<string, readonly string[]>> = {
  maze: ['=###=', '[===]', '.|:|.', '.|.|.', '.|.|.', '.|:|.', '[===]', '=###='],
  ruins: ['=+#+=', ' I I ', ' | | ', ' : | ', ' |   ', ' I : ', ' I I ', '==#=='],
  crypt: ['-===-', ' /+\\ ', '/   \\', '| o |', '| T |', '|   |', '+===+', '#HHH#'],
  lab: ['+===+', '|lI/|', '|===|', '|o[]|', '|===|', '|/II|', '|III|', '+===+'],
  town: ['##=##', '/-=-\\', '|...|', '|[o]|', '|[o]|', '+===+', '|.:.|', '==#=='],
  bigroom: ['+===+', '|# #|', '|#o#|', '|###|', ' \\#/ ', '  V  ', '  :  ', '=---='],
  oracle: ['=+o+=', '\\ | /', ' \\|/ ', '  O  ', '  |  ', '  |  ', ' =+= ', '=###='],
  fortress: ['IH=HI', 'I# #I', 'I: :I', 'I o I', 'I===I', 'I=+=I', 'I=+=I', 'H###H'],
  abyss: ['==#==', ' :O: ', '  I  ', '  O  ', '  I  ', '  O  ', '  I  ', '  V  '],
  sunken: [' ~~~ ', '/=+=\\', '| o |', '| : |', ' |~| ', ' ~=~ ', '~=.~=', '~~=~~'],
  magma: ['_=#=_', '| o |', '| : |', '| : |', '| o |', '[---]', '#=o=#', '#####'],
};
// 壁に続く彫り物。部屋を回り込んでも、角を越えて柱と物入れが並ぶ。
export function panelAt(region: string, cell: number): readonly string[] | undefined {
  const x = cell % MAP_WIDTH,
    z = Math.floor(cell / MAP_WIDTH),
    n = x + z;
  if (region === 'lab') return n % 4 !== 0 ? panels[region] : undefined;
  if (region === 'crypt' || region === 'town' || region === 'fortress') return n % 2 === 0 ? panels[region] : undefined;
  return n % 3 === 0 ? panels[region] : undefined;
}

export function carving(rows: readonly string[], row: number, col: number) {
  const ch = rows[7 - row]?.[col] ?? ' ';
  // 窪みは元の面に残す。壁の裏へ押し込むと、隣の区切りに文字が移り、余計な Mesh が生まれる。
  if (ch === ' ' || ch === '.') return { ch: ch === ' ' ? '.' : ':', shade: ch === ' ' ? 0.09 : 0.22, relief: 0, light: false };
  const raised = ch === 'I' || ch === 'H' || ch === '+' || ch === '=';
  return { ch, shade: ch === ':' ? 0.28 : raised ? 0.83 : 0.58, relief: raised ? 0.092 : 0.038, light: ch === 'o' };
}

const { floor, abs } = Math;

// 岩の一番奥の層に、向こう側の部屋を隠す面を置く。入隅だけ壁の中で交差させ、
// 曲がり角から道の側にはみ出さないようにする。実際に通れる開口部には置かない。
export function backWall(
  out: number[],
  tile: ArrayLike<number>,
  x: number,
  z: number,
  dx: number,
  dz: number,
  bottom: number,
  top: number,
) {
  // 平らな壁と凹凸のある壁が続く時も、同じ奥行きに合わせて継ぎ目を閉じる。
  const inset = 0.74;
  const hidden = (side: number, depth: number) => {
    const a = x + dx * depth - dz * side,
      b = z + dz * depth + dx * side;
    return a < 0 || b < 0 || a >= MAP_WIDTH || b >= MAP_HEIGHT || tile[b * MAP_WIDTH + a] === TILE_WALL;
  };
  if (!hidden(0, 1)) return;
  const edge = (side: number) => CELL / 2 + (hidden(side, 0) && hidden(side, 1) ? inset : 0);
  const cx = (x + 0.5) * CELL + dx * (CELL / 2 + inset),
    cz = (z + 0.5) * CELL + dz * (CELL / 2 + inset),
    left = edge(-1),
    right = edge(1),
    ax = cx + dz * left,
    az = cz - dx * left,
    bx = cx - dz * right,
    bz = cz + dx * right;
  out.push(ax, bottom, az, bx, bottom, bz, bx, top, bz, ax, bottom, az, bx, top, bz, ax, top, az);
}

const distanceToLine = (v: number) => abs(v - Math.round(v));
// 岩の凹凸をまたぐ筋。距離や光源で同じ文字が毎秒入れ替わると、岩が動いて見える。
// 流れの位置を元の地層に合わせ、字の濃淡を組み立て時に決める。動く灯りと影はその上に重なる。
export function striae(region: string, x: number, y: number, z: number, band: number, layer: number) {
  const u = x + z;
  const ridge = distanceToLine(u * 0.136 + y * 0.094 + band * 0.22);
  const line = distanceToLine(y * 0.34 + band * 0.42);
  if (layer > 0) {
    const nick = distanceToLine(y * 0.65 - u * 0.42 + band);
    return {
      ch: nick < 0.12 ? '=' : line < 0.12 ? '_' : ridge > 0.32 ? ':' : '.',
      shade: layer === 1 ? 0.19 + 0.23 * nick : 0.16,
    };
  }
  if (region === 'ice') {
    const face = distanceToLine((x - z) * 0.2 - y * 0.125 + band * 0.09);
    return face < 0.086
      ? { ch: '/', shade: 0.91 }
      : ridge < 0.068
        ? { ch: '\\', shade: 0.84 }
        : { ch: face > 0.36 ? '|' : ':', shade: 0.24 + 0.64 * face };
  }
  if (region === 'nest') {
    const thread = distanceToLine(u * 0.19 - y * 0.25 + band * 0.1);
    if (thread < 0.069 || ridge < 0.05) return { ch: thread < 0.069 ? '/' : '\\', shade: 0.81 };
    if (line < 0.14) return { ch: '~', shade: 0.43 };
  }
  if (region === 'snake' || region === 'sunken') {
    const coil = distanceToLine(y * 0.43 + 0.31 * Math.sin(u * 0.55) + band * 0.22);
    return coil < 0.09 ? { ch: region === 'sunken' ? '~' : 'S', shade: 0.94 } : { ch: coil > 0.34 ? '_' : '.', shade: 0.18 + 0.48 * coil };
  }
  if (region === 'magma' || region === 'volcano') {
    const shaft = distanceToLine((x + z) * 0.245 + band * 0.18);
    if (shaft < 0.087) return { ch: line < 0.18 ? '#' : 'I', shade: 0.83 };
    return { ch: line < 0.085 ? '=' : shaft > 0.36 ? '|' : ':', shade: line < 0.085 ? 0.62 : 0.18 + shaft * 0.34 };
  }
  if (region === 'lair') {
    const tusk = distanceToLine(u * 0.16 + y * 0.04 + 0.1 * Math.cos(y * 0.72));
    return tusk < 0.114
      ? { ch: y < 1.1 ? 'V' : floor(u) % 2 === 0 ? '(' : ')', shade: 0.82 }
      : { ch: line < 0.12 ? '-' : '.', shade: 0.19 + band * 0.29 };
  }
  if (region === 'abyss') {
    if (ridge < 0.105) return { ch: line < 0.19 ? 'O' : '|', shade: 0.85 };
    return { ch: line < 0.06 ? '-' : '.', shade: 0.17 + band * 0.2 };
  }
  if (line < 0.07) return { ch: ridge < 0.2 ? '#' : '=', shade: 0.72 };
  const seam = distanceToLine(u * 0.62 - y * 0.41 + band * 0.84);
  if (ridge < 0.075) return { ch: seam < 0.15 ? '+' : band < 0.5 ? '/' : '\\', shade: 0.52 + 0.56 * seam };
  return {
    ch: band > 0.85 ? (seam > 0.24 ? '%' : '#') : seam < 0.09 ? '=' : seam < 0.19 ? ':' : band > 0.3 ? '-' : '.',
    shade: 0.14 + 0.3 * band + 0.26 * seam,
  };
}
