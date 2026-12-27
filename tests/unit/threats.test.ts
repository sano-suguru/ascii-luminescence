import { PerspectiveCamera } from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { threats } from '../../src/lib/arrows.ts';
import { lookup, nth } from '../../src/lib/array.ts';
import { MOVES } from '../../src/lib/moves.ts';
import { makeMonster } from '../../src/lib/monsters.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { graphics, currentLocation, player } from '../../src/lib/state.ts';

/** プレイヤーから見て (dx, dz) の所に、放つまで wind 秒の敵を置く */
function foe(dx: number, dz: number, wind: number) {
  const m = makeMonster({ key: 'k', cx: 5, cz: 5, g: -1, lead: true }, mulberry32(1));
  m.x = player.x + dx;
  m.z = player.z + dz;
  m.visible = true;
  m.wind = wind;
  m.noticed = true;
  currentLocation.monsters.push(m);
  return m;
}

describe('threats', () => {
  const old = { camera: graphics.camera, monsters: currentLocation.monsters };
  beforeEach(() => {
    graphics.camera = new PerspectiveCamera(70, 16 / 9, 0.05, 80);
    graphics.camera.position.y = 1.6;
    currentLocation.monsters = [];
    player.x = 50;
    player.z = 50;
    player.pitch = 0;
    player.yaw = 0; // 向き 0 は、z が減る方を見る
  });
  afterEach(() => {
    graphics.camera = old.camera;
    currentLocation.monsters = old.monsters;
  });
  it('後ろと横で溜めている敵を、向きと放つまでの秒で挙げる', () => {
    foe(0, 3, 0.4);
    foe(3, 0, 0.5);
    foe(-3, 0, 0.6);
    const ts = threats();
    expect(ts.map((t) => t.left)).toEqual([0.4, 0.5, 0.6]);
    expect(ts.map((t) => +Math.abs(t.th).toFixed(2))).toEqual([3.14, 1.57, 1.57]);
    expect(ts.map((t) => Math.sign(t.th)).slice(1)).toEqual([1, -1]);
  });
  it('プレイヤーが向きを変えると、向きも変わる（右を向くと、右にいた敵は画面の中）', () => {
    foe(3, 0, 0.5);
    expect(threats()).toHaveLength(1);
    player.yaw = -Math.PI / 2;
    expect(threats()).toEqual([]);
  });
  it('画面の中の敵・溜めていない敵・遠い敵・倒れた敵は挙げない', () => {
    foe(0, -3, 0.5);
    foe(0, 3, 0);
    foe(0, 13, 0.5);
    foe(0, 3, 0.5).dead = true;
    foe(0, 3, 0.5).visible = false;
    foe(0, 3, 0.5).hidden = true;
    foe(0, 3, 0.5).down = 1;
    foe(0, 3, 0.5).noticed = false; // 見失った敵は、溜めの途中で止まっている
    expect(threats()).toEqual([]);
  });
  it('正面の敵も、真下や真上を見ていて写らない時は挙げる', () => {
    foe(0, -3, 0.5);
    for (const pitch of [-1.3, 1.3]) {
      player.pitch = pitch;
      expect(threats()).toEqual([{ th: 0, left: 0.5 }]);
    }
  });
  it('撃つ前の溜め（charge）も挙げる', () => {
    foe(0, 3, 0).charge = 0.6;
    expect(threats().map((t) => t.left)).toEqual([0.6]);
  });
  it('続けて当たる技は、最後の一撃でなく、まだ当てていない一番早い一撃までの秒', () => {
    const m = foe(0, 3, 1.95),
      mv = nth(lookup(MOVES, 'W'), 0),
      zone = (left: number, delay: number) => ({ x: 0, z: 0, yaw: 0, left, delay, fade: 0.2 });
    m.act = { mv, phase: 'tell', left: 1.95, yaw: 0, zones: [zone(0.85, 0), zone(0.85, 0.55), zone(0.85, 1.1)] };
    expect(threats().map((t) => +t.left.toFixed(2))).toEqual([0.85]);
    nth(m.act.zones, 0).left = 0;
    expect(threats().map((t) => +t.left.toFixed(2))).toEqual([1.4]);
  });
});
