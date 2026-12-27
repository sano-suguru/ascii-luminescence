import type { Color } from './color.ts';
import { graphics } from './state.ts';
import { THREE } from './three.ts';

/** 岩の裂け目から落ちる光。光の筋と、その下で広がる霞を同じ面で描く。 */
export interface Shaft {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  color: Color;
  light: number;
  /** 上端のずれ。巻き上がる霞には傾きを付けない */
  leanX: number;
  leanZ: number;
}

// 見上げても光の上端が横に倒れないよう、視点に対して鉛直な面を使う。
export const SHAFT_VS = `
attribute vec3 aColor;
attribute vec4 aSize;
attribute vec2 aCorner;
uniform float uFogDen;
uniform vec2 uDawn;
uniform float uPick;
varying vec3 vTint;
varying vec2 vP;
varying float vBeam;
void main(){
  vP=aCorner;
  vec2 delta=cameraPosition.xz-position.xz;
  float d=length(delta);
  vec2 side=vec2(delta.y,-delta.x)/max(d,0.001);
  vec3 p=position+vec3(side.x*aCorner.x*aSize.x,aCorner.y*aSize.y,side.y*aCorner.x*aSize.x);
  p.xz+=aCorner.y*aSize.zw;
  vBeam=step(0.001,length(aSize.zw));
  float dawn=uDawn.x<0.0?1.0:smoothstep(0.0,3.0,uDawn.x-d);
  float vis=smoothstep(1.0,5.5,d)*exp(-uFogDen*uFogDen*d*d*0.75);
  vTint=aColor*vis*dawn;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);
  if(uPick>0.5 || vis<0.001)gl_Position=vec4(2.0,2.0,2.0,1.0);
}`;

export const SHAFT_FS = `
varying vec3 vTint;
varying vec2 vP;
varying float vBeam;
void main(){
  float x=vP.x*(1.0+vBeam*(0.35+0.33*vP.y));
  float s=max(0.0,1.0-x*x);
  float t=max(0.0,1.0-vP.y*vP.y);
  gl_FragColor=vec4(vTint*s*s*s*t*mix(t*t,1.0,vBeam),1.0);
}`;

// 霞は透明で奥行きに書き込まず、壁や手前の文字には隠れる。階ごとに1回にまとめる。
export function setShafts(list: readonly Shaft[]): void {
  const mesh = graphics.shafts;
  if (!mesh) return;
  const geo = mesh.geometry;
  geo.dispose();
  mesh.visible = list.length > 0;
  if (!mesh.visible) return;
  const pos: number[] = [],
    corners: number[] = [],
    sizes: number[] = [],
    colors: number[] = [];
  for (const s of list) {
    for (const k of [0, 1, 2, 2, 1, 3]) {
      pos.push(s.x, s.y, s.z);
      corners.push(k & 1 ? 1 : -1, k & 2 ? 1 : -1);
      sizes.push(s.width / 2, s.height / 2, s.leanX, s.leanZ);
      colors.push(s.color[0] * s.light, s.color[1] * s.light, s.color[2] * s.light);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aCorner', new THREE.Float32BufferAttribute(corners, 2));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 4));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
}
