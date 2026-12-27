/** 灯りの段階の名前と色（暗がり・薄明かり・光の中） */
export const LIGHT_NAMES = ['暗がり', '薄明かり', '光の中'],
  LIGHT_COLS = ['#8a92d6', '#d8c07e', '#ffd27a'];
// 拡大前の頭頂と印の間隔は 0.1 以上 0.7 以下にする。
export const MARK_HEIGHTS = {
  humanoid: 2.05,
  snapjaw: 1.85,
  goblin: 1.8,
  kobold: 1.5,
  skeleton: 1.85,
  armor: 2.0,
  werewolf: 1.7,
  monkey: 1.6,
  wolf: 1.1,
  angel: 1.85,
  quad: 1.1,
  salamander: 0.5,
  orb: 0.95,
  bat: 0.38,
  bloat: 0.68,
  wraith: 2.0,
  jelly: 1.0,
  eel: 1.2,
  snake: 0.6,
  shroom: 1.25,
  spider: 1.0,
  cleaner: 0.8,
  watcher: 2.0,
  golem: 1.9,
  shadowking: 4.6,
  shadowbeast: 4.75,
};
const markTable: Readonly<Record<string, number>> = MARK_HEIGHTS;
/** 頭の上の印（眠っている z・気づいた v・怪しんでいる ?・攻撃の溜めの !）の、足もとからの高さ（MARK_HEIGHTS に体の大きさを掛けて 0.25 足す） */
export const markHeight = (ty: { look?: string | null | undefined; form: string; scale: number }): number =>
  (markTable[ty.look ?? ''] || markTable[ty.form] || 1.5) * ty.scale + 0.25;
export const MINIMAP_COLUMNS = 33,
  MINIMAP_ROWS = 19,
  MINIMAP_CELL_WIDTH = 8,
  MINIMAP_CELL_HEIGHT = 13,
  MINIMAP_PADDING = 11;
/** ミニマップの明るさ（0 から 1 より上）を、色の値（0 から 255）にする */
export const tone = (v: number): number => Math.round(255 * (1 - Math.exp(-v * 1.7)));
/** 装備の画面の幅 PACK_W、手の枠の幅 PACK_SLOT（身の護符の枠は、名前が長いので1つ半）、袋の行の数 BAG_LINES */
export const PACK_W = 84,
  PACK_SLOT = 15,
  BAG_LINES = 2;
/** 祭壇の画面の幅 */
export const ALTAR_W = 72;
