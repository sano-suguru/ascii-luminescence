// three.js と、画面の後処理の4つの部品（T）と、霧の色 fogCol。
// ここで作ってよいのは、作る時に乱数を引かない物だけ（three.js の Object3D・Material などは、作る時に Math.random で uuid を作る。
// このモジュールはテスト用モードの乱数の入れ替えより先に読まれるので、ここで作ると、その後の見た目の乱数がずれる）。場面 scene は src/lib/render.ts の initRenderer が作る（gfx.scene）
// three.js は npm の three から組み立てに入れる（CDN からは読まない）。型は @types/three。
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  Float32BufferAttribute,
  FloatType,
  Frustum,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Line,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  NearestFilter,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Sphere,
  Sprite,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FOGS } from './world.ts';
import { nth } from './array.ts';

/** three.js の使う部品と、画面の後処理の部品（光のにじみなど）。使う物だけを並べる（丸ごと入れると、組み立てた物が約1MB大きくなる） */
export const T = {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  EffectComposer,
  Euler,
  Float32BufferAttribute,
  FloatType,
  Frustum,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Line,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  NearestFilter,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  RGBAFormat,
  RenderPass,
  Scene,
  ShaderMaterial,
  ShaderPass,
  Sphere,
  Sprite,
  UnrealBloomPass,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
};
/** 霧の色（シェーダーと、画面を消す色に使う。src/lib/build.ts の setFog が階ごとに書き換える）。丸ごと入れ替えない */
export const fogCol = new T.Vector3(...nth(FOGS, 0));
