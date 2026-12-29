import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { facingLord, lordInView, duelText, drawDuel } from '../../src/lib/duel.ts';
import { MOVES } from '../../src/lib/moves.ts';
import { lang, LANGS } from '../../src/lib/lang.ts';
import { currentLocation, player, graphics, blaze, ui } from '../../src/lib/state.ts';
import { cellCenter, MAP_WIDTH as W, CELL_COUNT, LQ_WATER, SF_FOLIAGE, TILE_WALL, TILE_PILLAR, TILE_FLOOR } from '../../src/lib/world.ts';

let old, lord, floor;
const here = 10 * W + 12,
  target = here - 4 * W,
  mid = here - 2 * W;
beforeEach(() => {
  old = [currentLocation, player, graphics, blaze, lang].map((o) => [o, { ...o }]);
  [player.x, player.z] = cellCenter(here);
  player.yaw = player.pitch = 0;
  graphics.camera = { position: { x: player.x, y: 1.6, z: player.z }, fov: 70, aspect: 1.6 };
  const [x, z] = cellCenter(target);
  lord = { ty: { boss: true, scale: 1.7, name: '不死の王' }, visible: true, noticed: true, x, z, hp: 75, maxHp: 100 };
  floor = {
    solid: new Set(),
    tile: new Uint8Array(CELL_COUNT).fill(TILE_FLOOR),
    ceil: new Float32Array(CELL_COUNT).fill(6),
    vaultCell: new Uint8Array(CELL_COUNT),
    surface: new Uint8Array(CELL_COUNT),
    liquid: new Uint8Array(CELL_COUNT),
    bridge: new Uint8Array(CELL_COUNT),
    doorAt: new Int16Array(CELL_COUNT).fill(-1),
    doors: [{ o: 0 }],
  };
  Object.assign(blaze, { cellFlag: new Uint8Array(CELL_COUNT), burnt: new Uint8Array(CELL_COUNT) });
  Object.assign(currentLocation, {
    level: floor,
    monsters: [{ ty: { boss: false } }, lord],
    branch: { key: 'crypt' },
    transition: null,
    finalEncounter: false,
  });
});
afterEach(() => {
  for (const [o, v] of old) Object.assign(o, v);
});

it('照準と同じ主の名と残り体力をまとめ、技の間は数字と大見出しを退ける', () => {
  const tag = { textContent: '', className: '', dataset: {}, style: { getPropertyValue: () => '', setProperty() {} } };
  const look = { hidden: false, innerHTML: 'こちらに気づいている' };
  const classList = new Set(['show']);
  const title = { classList: { contains: (key) => classList.has(key), remove: (key) => classList.delete(key) } };
  const before = [ui.lookEl, ui.aimMon, ui.lookHTML, ui.lookPend];
  vi.stubGlobal('document', { getElementById: (id) => (id === 'duel' ? tag : id === 'stratum' ? title : null) });
  try {
    ui.lookEl = look;
    ui.lookHTML = ui.lookPend = look.innerHTML;
    ui.aimMon = lord;
    drawDuel(lordInView());
    expect(look.hidden).toBe(true);
    expect(tag.dataset.health).toBe('75/100');
    expect(classList.has('show')).toBe(true);
    lord.act = { phase: 'tell', mv: MOVES['lord:K'].find((m) => m.shape?.t === 'wet'), zones: [] };
    lord.wind = 1;
    drawDuel(lordInView());
    expect(look.hidden).toBe(true);
    expect(tag.textContent).toBe('大波');
    expect(classList.has('show')).toBe(false);
    ui.lookHTML = '転移中　動くと中断';
    drawDuel(lordInView());
    expect(look.hidden).toBe(false);
    ui.lookHTML = ui.lookPend;
    classList.add('show');
    ui.aimMon = currentLocation.monsters[0];
    drawDuel(lordInView());
    expect(classList.has('show')).toBe(false);
    expect(look.hidden).toBe(false);
    ui.aimMon = lord;
    drawDuel(lordInView());
    expect(look.hidden).toBe(true);
    lord.act.phase = 'rest';
    drawDuel(lordInView());
    expect(look.hidden).toBe(true);
    expect(tag.dataset.health).toBe('75/100');
    lord.hp = 68.1;
    drawDuel(lordInView());
    expect(tag.dataset.health).toBe('69/100');
    ui.aimMon = currentLocation.monsters[0];
    drawDuel(lordInView());
    expect(look.hidden).toBe(false);
    ui.aimMon = lord;
    lord.act.phase = 'tell';
    drawDuel(lordInView());
    expect(look.hidden).toBe(true);
    expect(tag.dataset.health).toBeUndefined();
    lord.act.phase = 'rest';
    drawDuel(lordInView());
    expect(tag.dataset.health).toBe('69/100');
    floor.tile[mid] = TILE_PILLAR;
    drawDuel(lordInView());
    expect(tag.dataset.health).toBeUndefined();
    expect(look.hidden).toBe(false);
    expect(tag.textContent).toBe('');
  } finally {
    drawDuel();
    [ui.lookEl, ui.aimMon, ui.lookHTML, ui.lookPend] = before;
    vi.unstubAllGlobals();
  }
});

it('大波の内側でだけ岸へ促す。橋に上がる、柱で切る、放ち終えると合図を外す', () => {
  const mv = MOVES['lord:K'].find((m) => m.shape?.t === 'wet');
  const z = { x: lord.x, z: lord.z, left: 1, delay: 0, yaw: 0 };
  lord.wind = 1;
  lord.act = { mv, phase: 'tell', zones: [z] };
  const action = () => duelText(lord).action;
  expect(action()).toBe('大波');
  floor.liquid[here] = LQ_WATER;
  expect(action()).toBe('大波　岸へ');
  floor.bridge[here] = 1;
  expect(action()).toBe('大波');
  floor.bridge[here] = 0;
  floor.tile[mid] = TILE_PILLAR;
  expect(action()).toBe('大波');
  floor.tile[mid] = TILE_FLOOR;
  Object.assign(lang, { cur: 'en', table: LANGS.en.table, missing: new Set() });
  expect(action()).toBe('Wave! Get ashore');
  z.left = 0;
  expect(action()).toBe('Great wave');
  expect(lang.missing.size).toBe(0);
});

it('主を見ながら戦う間だけ表示する。階の移動中や転移後、背中を向けたコマでは消える', () => {
  expect(lordInView()).toBe(lord);
  currentLocation.transition = {};
  expect(lordInView()).toBeUndefined();
  currentLocation.transition = null;
  currentLocation.branch = null;
  expect(lordInView()).toBeUndefined();
  currentLocation.finalEncounter = true;
  expect(lordInView()).toBe(lord);
  player.yaw = Math.PI;
  expect(lordInView()).toBeUndefined();
  player.yaw = 0;
  player.pitch = 1.1;
  expect(lordInView()).toBeUndefined();
  player.pitch = 0;
  graphics.camera.aspect = 0.46;
  player.yaw = 0.56;
  expect(lordInView()).toBeUndefined();
  graphics.camera.aspect = 1.6;
  expect(lordInView()).toBe(lord);
});

it.each([
  { visible: false },
  { hidden: true },
  { dead: true },
  { drawHide: true },
  { noticed: false },
  { sleep: true },
  { hp: 0 },
  { down: 0 },
])('見分けられない相手の名や技を表示しない %o', (state) => {
  expect(facingLord({ ...lord, ...state })).toBe(false);
});

it('壁、柱、茂み、閉じた扉、家具に隠れたら、前の visible が残っていても消える', () => {
  for (const tile of [TILE_WALL, TILE_PILLAR]) {
    floor.tile[mid] = tile;
    expect(facingLord(lord)).toBe(false);
  }
  floor.tile[mid] = TILE_FLOOR;
  floor.surface[mid] = SF_FOLIAGE;
  expect(facingLord(lord)).toBe(false);
  blaze.burnt[mid] = 1;
  expect(facingLord(lord)).toBe(true);
  floor.doorAt[mid] = 0;
  expect(facingLord(lord)).toBe(false);
  floor.doors[0].o = 1;
  floor.solid.add(mid);
  expect(facingLord(lord)).toBe(false);
  floor.solid.clear();
  expect(facingLord(lord)).toBe(true);
});

it('主5体と王の二つの姿。溜めた技の名と次の一撃までの間を示し、放ったら名に戻る', () => {
  const keys = Object.keys(MOVES).filter((k) => k.startsWith('lord:') || k.startsWith('final'));
  expect(keys).toHaveLength(7);
  for (const key of keys)
    for (const mv of MOVES[key]) {
      lord.wind = mv.tell;
      const act = (lord.act = {
        mv,
        phase: 'tell',
        zones: [
          { left: mv.tell * 0.2, delay: 0 },
          { left: mv.tell * 0.5, delay: mv.tell },
        ],
      });
      const jp = duelText(lord);
      expect(jp).toMatchObject({ action: mv.name, casting: true, rest: false, ratio: 0.75 });
      expect(jp.pressure).toBeCloseTo(0.8);
      Object.assign(lang, { cur: 'en', table: LANGS.en.table, missing: new Set() });
      expect(duelText(lord).action).toMatch(/[a-z]/i);
      expect(lang.missing.size).toBe(0);
      Object.assign(lang, { cur: 'ja', table: null });
      lord.wind = 0;
      act.phase = 'rest';
      expect(duelText(lord)).toMatchObject({ action: lord.ty.name, casting: false, rest: true, pressure: 0 });
    }
});
