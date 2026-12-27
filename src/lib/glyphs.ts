// 文字の絵の表（アトラス）の番号。描画の文字の絵の表と同じ並び。

/** ルーン文字（文字の絵の表の 96 番から） */
export const RUNE_CHARS = 'ᚦᛏᛜᛞᚲᛁᛊᚾᚱᚺ';

// 祭壇の石碑が選ぶ10字の並びと、すでに割り当てている番号は保つ。
// ASCII の最後の空き（DEL）と、塗りつぶした丸の手前の5枡で強化の6字を描く。
export const ATLAS_RUNES = 'ᚷ' + RUNE_CHARS + 'ᚢᛉᚹᛈᚠ';

/** ASCII は 0 から 94、ルーン文字は 95 から 110、無い文字は 31 */
export const glyphIndex = (ch: string): number => {
  const c = ch.charCodeAt(0);
  if (c >= 32 && c < 127) return c - 32;
  const k = ch.length === 1 ? ATLAS_RUNES.indexOf(ch) : -1;
  return k >= 0 ? 95 + k : 31;
};

/** 塗りつぶした丸の、文字の絵の表の中の番号（体の地）。文字ではないので、文字の並びの後ろの空いた枡に置く */
export const G_DISC = 111;

// 飾りと描画に使う文字の並び
/** 壁などに刻むルーンの代わりの記号 */
export const RUNESET = ['&', '%', '$', '?', '!', '#', '+', 'x', 'Y', 'Z', '8', '0', '*', '~', '^', '=', '<', '>', '{', '}', '/', '\\'];
/** 生き物の文字が、ときどき入れ替わる時の文字 */
export const SWAPSET = '#$%&*+=?@0123456789ABCDEFGHJKLMNPQRSTUVWXYZ<>{}[]~^';
export const WALL_GLYPHS = '###########%%&8HX=+#$#';
/** 明るさの段ごとの文字（暗い方から。シェーダーの uRamp に渡す） */
export const RAMP_CH = '.`,:-~=+*^%%#&08';
