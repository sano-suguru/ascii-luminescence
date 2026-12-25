// 画面の外で溜めている敵の向き threats（src/lib/arrows.ts）の単体テスト：溜めていて、画面の外にいて、近い敵だけを挙げるか。向きの正と負（右と左）が合っているか。
import { PerspectiveCamera } from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { threats } from '../../src/lib/arrows.ts';
import { makeMonster } from '../../src/lib/monsters.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { gfx, here, player } from '../../src/lib/state.ts';

/** プレイヤーから見て (dx, dz) の所に、放つまで wind 秒の敵を置く */
function foe(dx: number, dz: number, wind: number): void {
  const m = makeMonster({ key: 'k', cx: 5, cz: 5, g: -1, lead: true }, mulberry32(1));
  m.x = player.x + dx;
  m.z = player.z + dz;
  m.wind = wind;
  here.monsters.push(m);
}

describe('threats', () => {
  const old = { camera: gfx.camera, monsters: here.monsters };
  beforeEach(() => {
    gfx.camera = new PerspectiveCamera(70, 16 / 9, 0.05, 80);
    here.monsters = [];
    player.x = 50;
    player.z = 50;
    player.yaw = 0; // 向き 0 は、z が減る方を見る
  });
  afterEach(() => {
    gfx.camera = old.camera;
    here.monsters = old.monsters;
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
    foe(0, 3, 0.5);
    const last = here.monsters.at(-1);
    if (last) last.dead = true;
    expect(threats()).toEqual([]);
  });
});
