import { lookup, nth } from '../../src/lib/array.ts';
import { describe, expect, it } from 'vitest';
import { css } from '../../src/lib/color.ts';
import * as GL from '../../src/lib/glyphs.ts';
import { VM_MIRROR, vmGlyph, vmGlyphS } from '../../src/lib/hands.ts';
import * as HUD from '../../src/lib/hud.ts';
import { LANTERN, type Light, computeVis, topLights } from '../../src/lib/light.ts';
import { flowW, jagged, lerpAngle, mCenter, sstep, turnDir } from '../../src/lib/math.ts';
import * as NM from '../../src/lib/names.ts';
import { META_DEF, UNLOCKS, expNeed, expOf } from '../../src/lib/progress.ts';
import { roll } from '../../src/lib/random.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import * as R from '../../src/lib/runes.ts';
import * as SH from '../../src/lib/shaders.ts';
import { SHAFT_FS, SHAFT_VS } from '../../src/lib/shafts.ts';
import * as SND from '../../src/lib/sound.ts';
import { stratumAtDepth } from '../../src/lib/strata.ts';
import * as TI from '../../src/lib/title.ts';
import * as W from '../../src/lib/world.ts';

const fnv = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
};
const fingerprint = (v: unknown): [string, number] => {
  const s = JSON.stringify(v);
  return [fnv(s), s.length];
};

// どれも、表と関数の値が思わず変わっていないかを見る
describe('値が思わず変わっていないか', () => {
  it('迷宮の大きさ・タイル・支道・異界・岩・層ごとの変化', () => {
    const v = [
      W.CELL,
      W.CEILING_HEIGHT,
      W.EYE,
      W.MAP_WIDTH,
      W.MAP_HEIGHT,
      W.CELL_COUNT,
      W.CHASM_DEPTH,
      W.TILE_WALL,
      W.TILE_FLOOR,
      W.TILE_PILLAR,
      W.TILE_CHASM,
      W.TILE_CRYSTAL,
      W.MAX_STATIC_LIGHTS,
      W.MAX_DYNAMIC_LIGHTS,
      W.PLAYER_RADIUS,
      W.CARDINAL_DIRECTIONS,
      W.CHUNK,
      W.CHUNK_COLUMNS,
      W.CHUNK_ROWS,
      W.BRANCHES,
      W.REALMS,
      W.ROCKS,
      W.VEIN_COL,
      W.VEIN_NAME,
      W.FOGS,
      W.RUIN_KIND_MSG,
      W.FORT_KIND_MSG,
      W.PROPHECIES,
      W.VAULT_WALL_H,
      [0, 1, 2, 3, 4, 5].map(W.blocksWalk),
      Array.from({ length: 14 }, (_, d) => W.depthProfile(d)),
    ];
    expect(fingerprint(v)).toEqual(['82422ba2', 6425]);
  });
  it('特性の値と説明・反応・装備の画面の括弧', () => {
    const texts: string[] = [];
    for (const k of Object.keys(R.TRAIT_VALUES)) for (const lv of R.TRAIT_LVS) texts.push(lookup(R.TRAIT_DESCRIPTIONS, k)(lv, '矢'));
    for (const [, ts] of Object.entries(R.TRAITS))
      for (const t of Object.values(ts)) for (const lv of R.TRAIT_LVS) texts.push(t.name + t.d(lv));
    const v = [
      R.TRAIT_VALUES,
      texts,
      R.REACT,
      R.TIER_COL,
      R.ELEM_POW,
      R.CAT_BR,
      R.CAT_NAME,
      R.SLOT_MAX,
      R.TWO_SLOTS,
      R.RUNE_FONT,
      ['atk', 'body', 'rune', 'elem', 'zzz'].map((c) => R.emptyChip(c, 'x')),
    ];
    expect(fingerprint(v)).toEqual(['f8be1b73', 9042]);
  });
  it('経験・伝承・解放', () => {
    expect(fingerprint([META_DEF, UNLOCKS, Array.from({ length: 12 }, (_, n) => expNeed(n))])).toEqual(['a59fe1d0', 1301]);
  });
  it('灯りから見えるマスと、点を照らす灯り（シードで決まる迷宮で）', () => {
    const rnd = mulberry32(5),
      tile = new Uint8Array(W.CELL_COUNT).map(() => nth([0, 1, 1, 1, 2, 3], Math.floor(rnd() * 6)));
    const lights: Light[] = Array.from({ length: 10 }, () => {
      const L = { x: rnd() * 140, y: rnd() * 3, z: rnd() * 92, rad: 2 + rnd() * 14 };
      return { ...L, vis: computeVis(L, tile) };
    });
    const tops: number[][] = [];
    for (let q = 0; q < 200; q++) {
      const I = new Int32Array(3),
        Wt = new Float32Array(3),
        x = rnd() * 140,
        y = rnd() * 3,
        z = rnd() * 92;
      topLights(lights, x, y, z, q % 2 ? rnd() - 0.5 : null, 0.3, 0.2, q % 3 ? Math.floor(rnd() * W.CELL_COUNT) : -1, I, Wt, 0);
      tops.push(Array.from(I), Array.from(Wt));
    }
    expect(fingerprint([lights.map((L) => Array.from(L.vis).join('')), tops])).toEqual(['ab136769', 36222]);
  });
});

describe('特性とルーン', () => {
  it('武器に無い特性の名前は、種類の名前のまま。段が無ければ 0', () => {
    expect(R.traitName('bolt', { k: 'pierce', lv: 1 })).toBe('貫き');
    expect(R.traitName('bolt', { k: 'pull', lv: 1 })).toBe('pull');
    expect(R.traitName('nope', { k: 'count', lv: 1 })).toBe('count');
    expect(R.traitLevel(null, 'count')).toBe(0);
    expect(R.traitValue({ tr: { range: 2 } }, 'range')).toBe(1.35);
  });
  it('手のルーンは、使える枠の分だけ数え、空きを除く。保存の形は種類・強い印・特性だけ', () => {
    const H = {
      slots: [{ uid: 0, type: 'fire' }, null, { uid: 0, type: 'fire' }, { uid: 0, type: 'ice' }],
      slotN: 3,
    };
    expect(R.handRunes(H).map((r) => r.type)).toEqual(['fire', 'fire']);
    expect(R.elemCount(H, 'fire')).toBe(2);
    expect(R.elemCount({}, 'fire')).toBe(0);
    expect(R.serializeRune({ uid: 0, type: 'orb', traits: [{ k: 'speed', lv: 5 }], named: 'x' })).toEqual({
      type: 'orb',
      strong: false,
      traits: [{ k: 'speed', lv: 5 }],
    });
  });
  it('武器の名前の色：特性が無ければ無し、段5か名のある武器は金', () => {
    expect(R.weaponCol({ uid: 0, type: 'blade' })).toBe('');
    expect(R.weaponCol({ uid: 0, type: 'blade', traits: [{ k: 'range', lv: 3 }] })).toBe('#9fdcf0');
    expect(R.weaponCol({ uid: 0, type: 'blade', traits: [{ k: 'range', lv: 5 }] })).toBe(css([1.0, 0.82, 0.3]));
  });
});

describe('経験', () => {
  it('的・小さな生き物は 0、強い個体は3倍、主は10倍、上限 60', () => {
    expect(expOf({ ty: { dummy: true } })).toBe(0);
    expect(expOf({ ty: {}, maxHp: 9 })).toBe(2);
    expect(expOf({ ty: {}, maxHp: 9, elite: true })).toBe(6);
    expect(expOf({ ty: {}, maxHp: 9000, key: 'lord' })).toBe(60);
  });
});

describe('小さな道具', () => {
  it('角度：近い向きに回る', () => {
    expect(lerpAngle(3, -3, 0.5)).toBeCloseTo(Math.PI, 1);
    const d = turnDir([1, 0.5, 0], Math.PI / 2);
    expect(d[0]).toBeCloseTo(0);
    expect(d[1]).toBe(0.5);
    expect(d[2]).toBeCloseTo(1);
    expect([sstep(0, 1, -1), sstep(0, 1, 0.5), sstep(0, 1, 2)]).toEqual([0, 0.5, 1]);
  });
  it('線の文字：横・斜め・縦。左右を入れ替えた文字', () => {
    expect([vmGlyph(1, 0), vmGlyph(1, 1), vmGlyph(0, 1), vmGlyph(-1, 1)]).toEqual(['-', '/', '|', '\\']);
    expect(vmGlyphS([0, 0, 1], [1, 1, 1])).toBe('/');
    expect(VM_MIRROR['/']).toBe('\\');
  });
  it('色：少し明るくして rgb() にする', () => {
    expect(css([0, 0, 0])).toBe('rgb(38,38,38)');
    expect(css([1, 1, 1])).toBe('rgb(255,255,255)');
  });
});

// タイトル・文字の並び・シェーダー・小さな関数。どれも、値が思わず変わっていないかを見る（シェーダーのソースは1字も違わないこと）
describe('タイトル・文字の並び・シェーダー・小さな関数：値が思わず変わっていないか', () => {
  const asJson = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_k, x: unknown) => (x instanceof Set ? ['Set', ...x] : x)));
  it('タイトル・文字の並び・シェーダーのソース・描画用の配列の大きさ', () => {
    const v = [
      TI.TITLE_LINES,
      TI.LOGO_ART,
      GL.RUNESET,
      GL.SWAPSET,
      GL.WALL_GLYPHS,
      GL.RAMP_CH,
      SH.GLSL_COMMON,
      SH.STATIC_VS,
      SH.WATER_VS,
      SH.WATER_FS,
      SH.GLYPH_FS,
      SH.DYN_VS,
      SH.PT_VS,
      SH.PT_FS,
      SH.MAX_DYNAMIC_GLYPHS,
      SH.DUST_COUNT,
      SH.MAX_GAS_POINTS,
      SH.MAX_PARTICLES,
      SH.MAX_POINTS,
      SH.PARTICLE_OFFSET,
    ];
    expect(fingerprint(v)).toEqual(['4121a98d', 25392]);
    expect(fingerprint([SHAFT_VS, SHAFT_FS])).toEqual(['84fe5474', 1044]);
  });
  it('表示の大きさ・名前と説明・音・ルーンの表', () => {
    const v = asJson([
      HUD.LIGHT_NAMES,
      HUD.LIGHT_COLS,
      HUD.MARK_HEIGHTS,
      HUD.MINIMAP_COLUMNS,
      HUD.MINIMAP_ROWS,
      HUD.MINIMAP_CELL_WIDTH,
      HUD.MINIMAP_CELL_HEIGHT,
      HUD.MINIMAP_PADDING,
      HUD.PACK_W,
      HUD.PACK_SLOT,
      HUD.BAG_LINES,
      HUD.ALTAR_W,
      NM.FIX_NAMES,
      NM.DECO_NAMES,
      NM.DECO_K,
      NM.TRAP_INFO,
      NM.LEGEND_KINDS,
      NM.LEGEND_ORDER,
      NM.BRANCH_HINT,
      NM.LORD_GAL,
      NM.DUMMY_KINDS,
      SND.SND_LV,
      SND.SND_NAME,
      SND.VOWELS,
      SND.CHANT_STEPS,
      R.RALLY_FROM,
      R.SLEEP_MULT,
      W.FIRE_TYPES,
      LANTERN,
    ]);
    expect(fingerprint(v)).toEqual(['1aa31512', 3144]);
  });
  it('小さな関数（たくさんの入力で）', () => {
    const out: unknown[] = [];
    const r = mulberry32(7);
    const saved = Math.random;
    Math.random = mulberry32(11);
    try {
      for (let s = 0; s < 200; s++) {
        const x = (r() - 0.5) * 40,
          p3 = (): [number, number, number] => [r() * 9, r() * 9, r() * 9];
        out.push(
          flowW(x),
          W.cellCenter(Math.floor(r() * W.CELL_COUNT)),
          HUD.tone(r() * 3),
          roll(s % 7, 10 + (s % 5)),
          stratumAtDepth(s % 18)?.k ?? null,
          mCenter({ x, y: r(), z: r(), ty: { scale: r() * 3 } }),
          jagged(p3(), p3(), r()),
          NM.monsterName({ ty: { col: p3(), name: '名', ch: 'a' } }),
          NM.lookLine('*', p3(), 'n', 'd'),
        );
      }
    } finally {
      Math.random = saved;
    }
    expect(fingerprint(out)).toEqual(['65f4301b', 198535]);
  });
});
