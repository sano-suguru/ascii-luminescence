import {
  CELL,
  CELL_ROWS,
  MAP_HEIGHT,
  MAP_WIDTH,
  MAX_DYNAMIC_LIGHTS,
  MAX_FOOT_SHADOWS,
  MAX_BODY_SHADOWS,
  MAX_STATIC_LIGHTS,
} from './world.ts';

/**
 * どのシェーダーも使う関数（hash と、文字の絵の表の中の座標 glyphUV）と、測る描画の値。
 * 測る描画：uPick が 0 ならふだんどおり。1 なら、色の代わりに、見たい物を白・ほかの物を黒で描く。2 なら、見たい物だけを白で描く。
 * 見たい物は、描く部品の印（PICK_STATIC・PICK_WATER・PICK_DYN）とマスで決める：マスの印の絵 uPickMask の赤に、そのマスで見たい部品の印の和が入っている。
 * pickOf(点, 印) は、点のあるマスで、その部品が見たい物なら 1
 */
export const GLSL_COMMON = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 glyphUV(float g, vec2 uv){ uv=uv*0.94+0.03; float cx=mod(g,16.0); float cy=floor(g/16.0); return vec2((cx+uv.x)/16.0, 1.0-(cy+1.0-uv.y)/7.0); }
uniform vec2 uDawn;
// 灯る波（src/lib/dawn.ts。uDawn は広がりの半径 m と、縁の光の強さ。半径が負なら無い）。目からの距離 d の文字の、x は灯り具合、y は縁の強さ
vec2 dawnOf(float d, float ph){
  if(uDawn.x<0.0) return vec2(1.0,0.0);
  float w=d+(fract(ph*37.7)-0.5)*5.0, e=(uDawn.x-w)/2.2;
  return vec2(smoothstep(-0.2,1.0,e),exp(-e*e)*uDawn.y);
}
uniform float uPick; uniform sampler2D uPickMask;
float pickOf(vec3 p, float bit){
  vec2 c=floor(p.xz/${CELL}.0);
  if(c.x<0.0||c.y<0.0||c.x>=${MAP_WIDTH}.0||c.y>=${MAP_HEIGHT}.0) return 0.0;
  float m=floor(texture2D(uPickMask,(c+0.5)/vec2(${MAP_WIDTH}.0,${MAP_HEIGHT}.0)).r*255.0+0.5);
  return mod(floor(m/bit),2.0);
}
`;
/**
 * 頂点の値を 16 ビットの整数に縮める時の、値の上限（0 から上限を 0 から 1 に縮めて送り、シェーダーの中で上限を掛けて戻す）：
 * 階の文字の灯りの重み weight・大きさ size・色 color・光り emis、置いた文字と粒子の色 glow（強く光る文字は 1 を大きく越える）・大きさ span・向き turn（ラジアン）
 */
export const PACK = { weight: 2, size: 4, color: 4, emis: 4, glow: 16, span: 8, turn: 6.2831853 } as const;
/** 遠くで省く文字が、縮んで消えきる距離（m）：奥の層（霧でほとんど見えない）・細かい文字（床の字の列が、画面の1画素ほどに詰まる） */
export const FADE_BACK = 30,
  FADE_FINE = 13;
/** 床の細かい文字の大きさ（初めからある床の文字の何倍か）。まわりに細かい文字がある間は、初めからある文字もこの大きさに縮む */
export const FINE_SIZE = 0.64;
/** 測る描画で、描く部品ごとの印（マスの印の絵の赤に、和で入れる）：迷宮の動かない文字・水面・置いた文字 */
export const PICK_STATIC = 1,
  PICK_WATER = 2,
  PICK_DYN = 4;
/**
 * 迷宮の動かない文字（壁・床・備品など）の頂点シェーダー。文字1つは四角1枚（頂点4つ。角は頂点の番号の下の2桁）で、値は文字ごと（4つの頂点に同じ値。
 * buildWorld が PACK の上限で縮めて写す）：position は真ん中の位置、iRot は向き（左右の向きの cos・sin と、上下の傾きの cos・sin）、iLight は3つの灯りの重みと大きさ、
 * iCol は色と揺れの位相、iEmit は光りと表面の印（溶岩の皮・彫った岩肌）、iId は文字と3つの灯りの番号（1 から。0 は無し）、iKind は種類と遠くで省く段
 */
export const STATIC_VS = `
#define NSL ${MAX_STATIC_LIGHTS}
#define NDL ${MAX_DYNAMIC_LIGHTS}
attribute vec4 iRot; attribute vec4 iLight; attribute vec4 iCol; attribute vec2 iEmit; attribute vec4 iId; attribute vec2 iKind;
uniform vec4 uSh[${MAX_BODY_SHADOWS * 3}]; uniform int uShN; uniform vec4 uFoot[${MAX_FOOT_SHADOWS}]; uniform int uFootN;
uniform float uTime; uniform vec3 uSL[NSL]; uniform vec4 uDLP[NDL]; uniform vec3 uDLC[NDL]; uniform float uFogDen; uniform float uRamp[16]; uniform float uAmb; uniform sampler2D uCell; uniform float uCollT; uniform vec4 uDay; uniform vec3 uCamP; uniform vec3 uCutP; uniform float uCut;
varying vec2 vUv; varying vec3 vCol; varying float vFog; varying float vPick;
${GLSL_COMMON}
void main(){
  float kind=iKind.x, ph=iCol.w, iGlyph=iId.x; vec3 iColor=iCol.rgb*${PACK.color}.0;
  vec3 ctr=position;
  vec4 cc=projectionMatrix*viewMatrix*vec4(ctr,1.0);
  // 奥の層と細かい文字は、遠いほど縮めて、区切りごと省く所では消えている
  float cd=distance(ctr,cameraPosition), size=iLight.w*${PACK.size}.0;
  // 建築をくぐる瞬間も大きな一文字が視野を埋めないように、目からの奥行きに応じて上限を設ける。
  if(kind>13.5) size=min(size*mix(0.27,1.0,smoothstep(0.3,3.4,cd)),0.115*max(cc.w,0.0));
  // 茂みを抜ける時、揺れる葉の一文字で照準が消えないようにする。茂みの奥の視界は別に遮る。
  else if(kind>12.5) size=min(size,0.091*max(cc.w,0.0));
  else if(abs(iRot.z)>0.8 && kind<8.5) size*=mix(0.50,1.0,smoothstep(0.28,2.55,cd));
  if(iKind.y>2.5) size*=mix(${FINE_SIZE},1.0,smoothstep(${FADE_FINE}.0*0.7,${FADE_FINE}.0,cd));
  else if(iKind.y>0.5){ float cut=iKind.y>1.5?${FADE_FINE}.0:${FADE_BACK}.0; size*=1.0-smoothstep(cut*0.7,cut,cd); if(iKind.y>1.5) size*=smoothstep(1.9,3.4,cd); }
  int corner=gl_VertexID&3;
  vec2 cuv=vec2(float(corner&1),1.0-float(corner>>1)), pos=cuv-0.5;
  if(kind>4.5&&kind<5.5) pos.x+=sin(uTime*1.4+ph*40.0)*0.16*(pos.y+0.5);
  if(kind>12.5&&kind<13.5) pos.x+=sin(uTime*1.1+ph*40.0)*0.08*(pos.y+0.5);
  vec3 rt=vec3(iRot.x,0.0,-iRot.y), up=vec3(iRot.y*iRot.w,iRot.z,iRot.x*iRot.w), n=vec3(iRot.y*iRot.z,-iRot.w,iRot.x*iRot.z);
  vec4 wp=vec4(ctr+(rt*pos.x+up*pos.y)*size,1.0);
  float cutG=0.0;
  if(uCut>0.5){ vec3 seg=uCutP-uCamP; float L2=max(dot(seg,seg),1e-4); float tc=clamp(dot(ctr-uCamP,seg)/L2,0.0,1.0);
    float rc=mix(2.6,0.9,tc), dc=length(ctr-(uCamP+seg*tc));
    if(tc<0.97&&dc<rc){ if(fract(ph*91.7)>0.1) wp.xyz=vec3(0.0,-1000.0,0.0); else cutG=1.0; }
    else if(tc<0.97&&dc<rc+0.35) cutG=-1.0; }
  // cell state: r = firelight (smooth), g = own fire, b = ash, a = event flag (100 statue gone, 200 floor collapsed)
  vec2 csz=vec2(${MAP_WIDTH}.0,${CELL_ROWS}.0);
  float fireL=texture2D(uCell,(ctr.xz+n.xz*0.6)/(csz*${CELL}.0)).r;
  vec4 cs=texture2D(uCell,(floor(ctr.xz/${CELL}.0)+0.5)/csz);
  float evf=cs.a*255.0;
  bool isFloor=(kind>0.5&&kind<1.5)||(kind>4.5&&kind<5.5)||(kind>8.5&&kind<9.5);
  if(kind>11.5&&kind<12.5&&evf<150.0) wp.xyz=vec3(0.0,-1000.0,0.0);
  if(evf>150.0&&isFloor){ float ft=max(uTime-uCollT,0.0); wp.y-=4.9*ft*ft; if(ft>2.5) wp.xyz=vec3(0.0,-1000.0,0.0); }
  if(evf>50.0&&evf<150.0&&kind>7.5&&kind<8.5) wp.xyz=vec3(0.0,-1000.0,0.0);
  if(cs.b>0.5&&kind>4.5&&kind<5.5) wp.xyz=vec3(0.0,-1000.0,0.0);
  if(kind>12.5&&kind<13.5){ if(cs.b>0.5||(evf>40.0&&evf<80.0)) wp.xyz=vec3(0.0,-1000.0,0.0); else { wp.x+=sin(uTime*0.9+ctr.z*0.6+ph*9.0)*0.035*ctr.y; if(evf>15.0&&evf<25.0) wp.y*=0.16; } }
  if(evf>40.0&&evf<80.0){ if(kind>4.5&&kind<5.5) wp.xyz=vec3(0.0,-1000.0,0.0); else if(isFloor) wp.y+=0.05+sin(uTime*1.5+ctr.x*1.7)*0.015; }
  if(kind>2.5&&kind<3.5){ wp.y+=(sin(ctr.x*1.7+uTime*1.6)+sin(ctr.z*1.3-uTime*1.1))*0.018; }
  // 消した文字と、画面の外の文字は、ここで終わる（この先の灯りの計算が、頂点の手間のほとんど）。四隅で答えが割れないように、文字の真ん中と大きさで決める。落ちていく床は除く
  float rim=size+0.3;
  bool off=cc.w<-rim||abs(cc.x)>cc.w+rim*(projectionMatrix[0][0]+1.0)||abs(cc.y)>cc.w+rim*(projectionMatrix[1][1]+1.0);
  if(wp.y<-500.0||size<=0.0||(off&&evf<150.0)){ vUv=vec2(0.0); vCol=vec3(0.0); vFog=1.0; vPick=0.0; gl_Position=vec4(2.0,2.0,2.0,1.0); return; }
  // 大きな建築の縁と灯り。離れても文字の明滅で線がちぎれないよう、面でゆっくり明暗を付ける。
  if(kind>13.5){
    vec2 dw=dawnOf(cd,ph);
    float power=iEmit.x*${PACK.emis}.0*(0.92+0.08*sin(ctr.y*1.5+ctr.x*0.3+uTime*0.7));
    float day=uDay.w>0.0?smoothstep(0.0,8.0,uDay.z-length(ctr.xz-uDay.xy)-ctr.y*0.6):0.0;
    vCol=iColor*(min(power,mix(0.43,2.5,smoothstep(1.1,5.6,cd)))*dw.x+dw.y+day*0.6);
    if(cutG>0.5)vCol*=0.22;
    vUv=glyphUV(iGlyph,cuv);
    vPick=uPick>0.5?pickOf(ctr,${PICK_STATIC}.0):0.0;
    float d=uFogDen*cd;
    vFog=1.0-exp(-d*d*0.48)*(1.0-smoothstep(1.85,2.35,d));
    gl_Position=projectionMatrix*viewMatrix*wp;
    return;
  }
  // 影（src/lib/shades.ts）：文字から灯りまでの線が体の楕円体を通る時、その灯りの残る割合 open3（階の灯り3つ）・openD（動く灯り）を減らす。体から離れるほど、縁がぼける
  vec3 open3=vec3(1.0); float openD[NDL]; for(int i=0;i<NDL;i++) openD[i]=1.0;
  for(int i=0;i<uShN;i++){
    vec4 a=uSh[i*3]; bvec3 mine=equal(iId.yzw,vec3(a.w));
    if(a.w<float(NSL)+0.5&&!any(mine)) continue;
    vec4 b=uSh[i*3+1], c=uSh[i*3+2];
    vec3 e=ctr-a.xyz, p=vec3(e.x*b.x-e.z*b.y,e.y*b.z,(e.x*b.y+e.z*b.x)*c.w/length(b.xy)), d=c.xyz-p;
    float t=clamp(-dot(p,d)/max(dot(d,d),1e-4),0.0,1.0), w=0.12+0.35*t;
    float s=1.0-b.w*(1.0-smoothstep(1.0-w,1.0+w,length(p+d*t)));
    if(a.w>float(NSL)+0.5) openD[int(a.w)-NSL-1]*=s; else open3*=mix(vec3(1.0),vec3(s),vec3(mine));
  }
  vec3 lit=vec3(0.0), hid=vec3(0.0);
  for(int k=0;k<3;k++){ int id=int(iId[k+1]+0.5); if(id>0){ vec3 q=uSL[id-1]*(iLight[k]*${PACK.weight}.0); lit+=q*open3[k]; hid+=q*(1.0-open3[k]); } }
  for(int i=0;i<NDL;i++){
    if(uDLP[i].w<=0.0) continue; // 使っていない灯り
    vec3 d=uDLP[i].xyz-ctr; float dist=length(d); float x=clamp(1.0-dist/max(uDLP[i].w,0.001),0.0,1.0);
    if(x<=0.0) continue;
    // 0 番（手元の灯り）は、目のすぐそばなので、さえぎられた所は写らない。ほかの灯りは、その向きの壁までの距離より先に届かない
    if(i>0){
      float far=texture2D(uCell,vec2(fract(atan(-d.z,-d.x)/6.2831853+1.0),(${MAP_HEIGHT}.5+1.0+float(i))/${CELL_ROWS}.0)).r*uDLP[i].w;
      x*=1.0-smoothstep(0.5,1.1,length(d.xz)-far);
    }
    float ndl=max(dot(n,d/max(dist,0.001))*0.6+0.4,0.0);
    vec3 q=uDLC[i]*x*x*ndl; lit+=q*openD[i]; hid+=q*(1.0-openD[i]);
  }
  // light of burning cells (kept moderate: walls and floor behind a creature in a fire would bloom over its body and wash it out)
  lit+=vec3(1.0,0.45,0.12)*fireL*1.7*(0.85+0.15*sin(uTime*11.0+ctr.x*3.0));
  // さえぎられた分が多い所ほど、残った光も少し抑える（色はそのまま。影の形が、残りの灯りにまぎれないように）
  float hm=max(max(hid.r,hid.g),hid.b); lit*=1.0-0.78*hm/(hm+max(max(lit.r,lit.g),lit.b)+0.02);
  // 足もとの影：灯りによらず暗くし、床の文字は、真ん中の芯だけ消す（溶岩・水面・草は消さない）
  if(ctr.y<0.6) for(int i=0;i<uFootN;i++){
    vec4 f=uFoot[i]; float q=length(ctr.xz-f.xy)/f.z;
    lit*=1.0-0.88*f.w*(1.0-smoothstep(0.55,1.7,q));
    if(q<0.62&&f.w>0.55&&isFloor&&kind!=5.0) wp.xyz=vec3(0.0,-1000.0,0.0);
  }
  // soft knee: lifts dim light, compresses hot spots near light sources while keeping hue
  float lm=max(max(lit.r,lit.g),lit.b);
  lit*=1.55/(1.0+lm*0.8);
  float spd=0.4+fract(ph*17.3)*0.9;
  float emis=iEmit.x*${PACK.emis}.0*(0.72+0.28*sin(uTime*spd+ph*6.2831));
  if(kind<2.5||(kind>5.5&&kind<6.5)||(kind>7.5&&kind<9.5)) emis*=uAmb;
  float g=iGlyph;
  float tt=floor(uTime*(0.3+fract(ph*7.1)*0.5)+ph*31.0);
  float h=hash(vec2(ph*97.13,tt));
  float flash=0.0;
  if(kind<0.5||(kind>5.5&&kind<6.5)){
    if(h>0.991 && uDawn.y>0.5) flash=0.35*smoothstep(1.5,5.0,cd);
  } else if(kind>3.5&&kind<4.5){
    emis*=1.0+0.55*uDawn.y*pow(0.5+0.5*sin(uTime*2.0+ph*20.0),4.0);
  } else if(kind>1.5&&kind<2.5){
    emis*=0.45+1.3*pow(0.5+0.5*sin(uTime*(1.2+ph*2.5)+ph*50.0),6.0);
  } else if(kind>2.5&&kind<3.5){
    float wv=sin(ctr.x*2.1+ctr.z*1.3-uTime*1.8);
    g = wv>0.62 ? 13.0 : (wv<-0.75 ? 29.0 : iGlyph);
    emis*=0.7+0.6*(0.5+0.5*wv);
  } else if(kind>6.5&&kind<7.5){
    emis*=0.6+0.6*pow(0.5+0.5*sin(uTime*0.9+ph*30.0),3.0);
  } else if(kind>10.5){
    float sh=0.5+0.5*sin(uTime*1.3+ctr.y*2.2+ph*20.0);
    emis*=0.7+0.7*sh*sh;
  }
  float wave=pow(0.5+0.5*sin(dot(ctr,vec3(0.23,0.11,0.17))-uTime*0.55),14.0);
  emis+=wave*0.09+flash*0.6;
  float heat=0.0;
  if(kind>9.5&&kind<10.5){
    // lava: slow flowing heat bands; the glyph itself shows the temperature
    float f1=sin(ctr.x*0.9+ctr.z*0.4-uTime*0.55+sin(ctr.z*0.7+uTime*0.3)*1.6);
    float f2=sin(ctr.z*1.3-ctr.x*0.6+uTime*0.8);
    heat=clamp(0.5+0.32*f1+0.22*f2,0.0,1.0);
    if(iEmit.y>0.5) heat*=0.22;
    else g = heat>0.82 ? 10.0 : (heat>0.55 ? 94.0 : (heat>0.32 ? 29.0 : 13.0));
    wp.y+=sin(uTime*1.3+ph*30.0)*0.02;
  }
  vCol=iColor*(lit+vec3(emis));
  // 戻ってくる光（src/lib/ending.ts。uDay は中心の x・z、広がり、縁の強さ：設定の「揺れと光」）：波の縁は金色に光って化け、通った後は、夜明けの空の色（低い所は金、高い所は青）が残る
  if(uDay.w>0.0){
    float dy=uDay.z-length(ctr.xz-uDay.xy)-ctr.y*0.6-(fract(ph*37.7)-0.5)*3.0;
    float edge=exp(-dy*dy/4.0), day=smoothstep(0.0,9.0,dy);
    vec3 sky=mix(vec3(1.0,0.56,0.22),vec3(0.95,0.5,0.55),smoothstep(0.5,5.0,ctr.y));
    sky=mix(sky,vec3(0.3,0.58,1.0),smoothstep(4.0,11.0,ctr.y));
    float tone=dot(iColor,vec3(0.4,0.4,0.2));
    vCol+=((iColor*0.35+sky*(0.25+tone*0.9))*day*(0.75+0.25*sin(uTime*0.9+ctr.x*0.35+ctr.z*0.27+ctr.y*0.2))+vec3(1.0,0.72,0.35)*edge*1.5*uDay.w);
    if(edge>0.35) g=3.0+floor(hash(vec2(floor(uTime*18.0*uDay.w),ph*13.7))*90.0);
  }
  if(kind>10.5){ vec3 pr=0.55+0.45*cos(6.2831*(vec3(0.0,0.33,0.67)+ctr.y*0.12+uTime*0.04+ph*0.5)); vCol=iColor*mix(vec3(1.0),pr,0.55)*(lit*0.7+vec3(emis)); }
  else if(kind>9.5){ vCol=mix(vec3(0.6,0.06,0.02),vec3(1.0,0.47,0.115),heat)*(0.52+1.78*heat*heat)+lit*iColor*0.105; }
  else if(kind>7.5 && iEmit.y<0.5){
    // ASCII-art shading: the glyph itself encodes how much light the rock receives
    float L=dot(vCol,vec3(0.3,0.55,0.15));
    float ri=sqrt(L*2.4)*15.99+(fract(ph*13.7)-0.5)*1.8;
    if(kind>8.5) ri=min(ri*0.6,8.0);
    g=uRamp[int(clamp(ri,0.0,15.0))];
  }
  if(isFloor){
    if(cs.b>0.5){ vCol*=vec3(0.32,0.3,0.3); g=hash(vec2(ph,3.0))>0.5?12.0:14.0; }
    if(evf>25.0&&evf<35.0&&kind>4.5&&kind<5.5){ vCol*=vec3(0.22,0.3,0.25); }
    if(evf>40.0&&evf<60.0){ float wv=sin(ctr.x*2.1+ctr.z*1.3-uTime*1.8); g=wv>0.5?13.0:94.0; vCol=vec3(0.25,0.6,1.0)*(lit*0.55+vec3(0.14+0.06*wv)); }
    else if(evf>60.0&&evf<80.0){ float f1=sin(ctr.x*0.9+ctr.z*0.4-uTime*0.55+sin(ctr.z*0.7+uTime*0.3)*1.6); float ht=clamp(0.5+0.4*f1,0.0,1.0); g=ht>0.75?10.0:(ht>0.45?94.0:29.0); vCol=mix(vec3(0.6,0.06,0.02),vec3(1.0,0.47,0.115),ht)*(0.52+1.78*ht*ht); }
    if(cs.g>0.02){ float fk=cs.g*(1.6+0.6*sin(uTime*13.0+ph*30.0)); vCol=mix(vCol,vec3(1.0,0.5,0.12)*fk*2.2,min(1.0,cs.g*1.2)); if(hash(vec2(ph,floor(uTime*6.0)))>0.6) g=62.0; }
  }
  if(kind>12.5&&kind<13.5&&evf>15.0&&evf<25.0) vCol*=0.55;
  vec2 dw=dawnOf(cd,ph);
  vCol=vCol*dw.x+(iColor*0.6+mix(vec3(0.30,0.16,0.62),vec3(0.62,0.34,0.12),clamp(uDawn.x/34.0,0.0,1.0)))*dw.y*1.6;
  if(dw.y>0.45) g=3.0+floor(hash(vec2(floor(uTime*18.0),ph*13.7))*90.0);
  if(cutG>0.5) vCol*=0.22; else if(cutG<-0.5) vCol=vCol*1.35+vec3(0.08,0.06,0.04);
  vUv=glyphUV(g,cuv);
  vPick=uPick>0.5?pickOf(ctr,${PICK_STATIC}.0):0.0;
  vec4 mv=viewMatrix*wp;
  float dd=length(mv.xyz);
  // すぐ近くの立っている字（壁・柱）は大きく写り、明るいと画面全体が白く飛ぶ：近いほど、色を保ったまま明るさの上を抑える（床・溶岩・水の字は寝ていて小さく写るので、そのまま）
  if(abs(n.y)<0.5) vCol*=mix(1.0,min(1.0,0.39/max(max(vCol.r,max(vCol.g,vCol.b)),0.001)),1.0-smoothstep(1.4,5.0,cd));
  vFog=1.0-exp(-uFogDen*uFogDen*dd*dd);
  gl_Position=projectionMatrix*mv;
}`;
/**
 * 水面：1枚の板に、フラグメントシェーダーで '~' '-' '=' の文字を描く。文字の間は、ごく暗い水の色で半透明に塗る（深い所ほど暗い。水面より下の魚や底の文字がうっすら透ける）。
 * 文字ごとに、波の傾きから水面の向きを決め、近い灯り（水面の絵のマスごとの2つ uWaterL と、その位置 uSLP）と動く灯りの光が目へ跳ね返る所を、
 * 明るく・少し大きくする（灯りの下から目の方へ伸びる、光の筋になる）。筋は文字の間にも、うすく敷く。低い目線の遠くの水面ほど、霧の色を映して明るい
 */
export const WATER_VS = `
varying vec3 vW;
void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const WATER_FS = `
#define NSL ${MAX_STATIC_LIGHTS}
#define NDL ${MAX_DYNAMIC_LIGHTS}
uniform sampler2D uAtlas; uniform sampler2D uWater; uniform sampler2D uWaterL; uniform float uTime;
uniform vec3 uSL[NSL]; uniform vec4 uSLP[NSL]; uniform vec4 uDLP[NDL]; uniform vec3 uDLC[NDL]; uniform float uFogDen; uniform vec3 uFogColor;
varying vec3 vW;
${GLSL_COMMON}
// 止まった水の波：向きと速さの違う3つの波を重ねる（1つだけだと、模様がそろって同じ向きに進み、タイルの床に見える）。
// 返すのは、高さ（-1 から 1 ほど）と、x・z の傾き
vec3 waveAt(vec2 p){
  float p1=dot(p,vec2(2.1,1.3))-uTime*1.8, p2=dot(p,vec2(-1.1,2.4))-uTime*1.3, p3=dot(p,vec2(3.3,-1.7))-uTime*2.6;
  vec2 g=cos(p1)*vec2(2.1,1.3)*0.55+cos(p2)*vec2(-1.1,2.4)*0.3+cos(p3)*vec2(3.3,-1.7)*0.15;
  return vec3(sin(p1)*0.55+sin(p2)*0.3+sin(p3)*0.15,g);
}
// 灯り lp（位置）の色 lc の光が、水面の点 p で、向き n の水面に跳ね返って目 v へ届く強さ（光の筋）
vec3 glint(vec3 p, vec3 n, vec3 v, vec3 lp, vec3 lc, float reach){
  vec3 d=lp-p; float dist=length(d);
  float h=max(dot(n,normalize(v+d/max(dist,0.001))),0.0);
  return lc*pow(h,28.0)*clamp(1.4-dist/max(reach*2.2,0.001),0.0,1.0);
}
// 点 p の、階の灯りの光の筋。まわりの4マスの近い灯り（uWaterL）を、マスの真ん中までの近さで混ぜる
// （p のマスの灯りだけで数えると、マスの境で灯りが入れ替わった所で、筋が横にまっすぐ切れる）
vec3 glintCells(vec3 p, vec3 n, vec3 v){
  vec2 csz=vec2(${MAP_WIDTH}.0,${MAP_HEIGHT}.0), fq=p.xz/${CELL}.0-0.5, f0=floor(fq), ft=fq-f0;
  vec3 s=vec3(0.0);
  for(int j=0;j<4;j++){
    vec2 o=vec2(mod(float(j),2.0),floor(float(j)/2.0));
    float wt=(o.x>0.5?ft.x:1.0-ft.x)*(o.y>0.5?ft.y:1.0-ft.y);
    vec4 L=texture2D(uWaterL,(f0+o+0.5)/csz);
    if(L.x>0.5){ int k=int(L.x-0.5); s+=wt*glint(p,n,v,uSLP[k].xyz,uSL[k],uSLP[k].w*1.6); }
    if(L.z>0.5){ int k=int(L.z-0.5); s+=wt*glint(p,n,v,uSLP[k].xyz,uSL[k],uSLP[k].w*1.6); }
  }
  return s;
}
void main(){
  vec2 csz=vec2(${MAP_WIDTH}.0,${MAP_HEIGHT}.0); vec2 cc=floor(vW.xz/${CELL}.0);
  if(cc.x<0.0||cc.y<0.0||cc.x>=csz.x||cc.y>=csz.y) discard;
  vec4 w=texture2D(uWater,(cc+0.5)/csz);
  if(w.r<0.25) discard;
  bool deep=w.r>0.75;
  float sub=deep?${CELL}.0/3.0:${CELL}.0/4.0;
  vec2 sp=vW.xz/sub; sp.x+=mod(floor(sp.y),2.0)*0.5; vec2 si=floor(sp), lp=fract(sp);
  vec2 ctr=(si+0.5)*sub;
  float hh=hash(si*0.37+1.3);
  lp+=vec2(hash(si+7.1),hash(si+3.3))*0.36-0.18;
  // 文字の真ん中の、世界の位置（ctr は、1行おきに半分ずらした座標の物）。光の筋はここで数える
  vec2 cw=vec2(ctr.x-mod(si.y,2.0)*0.5*sub,ctr.y);
  // 波の高さ wv と、その傾き gr（文字ごと。水面の向きにする）
  // 文字を選ぶ境 hiT・loT は、波の高さの散らばりに合わせる（重ねた波は、端の値が出にくい。'-' と '=' が、1つの波の時と同じくらいの割合で出るように）
  vec3 wa=waveAt(ctr); float wv=wa.x; vec2 gr=wa.yz; float hiT=0.25, loT=-0.34;
  // 文字の横の向き（流れのある水では、流れの向き。文字を流れに沿って置く）
  vec2 ax=vec2(1.0,0.0); bool flow=false;
  if(w.g>0.0005){ float an=(w.g-0.001)*6.2831; vec2 fd=vec2(cos(an),sin(an)), sd=vec2(-fd.y,fd.x); ax=fd; flow=true;
    float ph2=dot(ctr,fd)*1.8-uTime*3.2+sin(dot(ctr,sd)*0.7+uTime*0.4)*0.9;
    wv=sin(ph2); gr=cos(ph2)*fd*1.8; hiT=0.62; loT=-0.75; }
  vec2 tw=vec2(hash(si+5.7),hash(si+9.1))-0.5;
  vec2 tl=-gr*0.1+tw*0.3+0.05*vec2(sin(uTime*2.3+hh*6.2831),cos(uTime*1.9+hh*6.2831));
  vec3 nrm=normalize(vec3(tl.x,1.0,tl.y));
  vec3 P=vec3(cw.x,vW.y,cw.y), V=normalize(cameraPosition-P);
  vec4 L=texture2D(uWaterL,(cc+0.5)/csz);
  vec3 lit=vec3(0.0), gl=glintCells(P,nrm,V);
  if(L.x>0.5) lit+=uSL[int(L.x-0.5)]*L.y;
  if(L.z>0.5) lit+=uSL[int(L.z-0.5)]*L.w;
  for(int i=0;i<NDL;i++){ vec3 d=uDLP[i].xyz-vW; float dist=length(d); float x=clamp(1.0-dist/max(uDLP[i].w,0.001),0.0,1.0); lit+=uDLC[i]*x*x*(max(d.y/max(dist,0.001),0.0)*0.6+0.4);
    // 0番の手元の灯りは目のすぐそばなので、映ると足元が四角く光るだけになる。筋には数えない
    if(i>0) gl+=glint(P,nrm,V,uDLP[i].xyz,uDLC[i],uDLP[i].w); }
  float lm=max(max(lit.r,lit.g),lit.b); lit*=1.55/(1.0+lm*0.8);
  float gm=max(max(gl.r,gl.g),gl.b); gl*=1.0/(1.0+gm*0.6);
  // 低い目線ほど 1 に近い（斜めから見た水面）
  float fr=pow(1.0-clamp(V.y,0.0,1.0),4.0);
  vec3 wc=deep?vec3(0.1,0.22,0.55):(w.b>0.5?vec3(0.22,0.72,1.0):vec3(0.28,0.62,1.0));
  float g=wv>hiT?13.0:(wv<loT?29.0:94.0);
  if(gm>0.35) g=29.0;
  float scale=(deep?0.58:0.5)/sub*(0.75+0.5*hash(si+11.7))*(flow?1.0:1.0+0.35*clamp(gm,0.0,1.0)); // 流れに沿って傾けた文字は、大きくすると枠からはみ出して端が切れるので大きくしない
  vec2 q=lp-0.5; q=vec2(dot(q,ax),dot(q,vec2(-ax.y,ax.x)));
  vec2 uv=q/scale+0.5; uv.y=1.0-uv.y;
  // 文字の絵を読むのと fwidth は、枠の外の点でも同じように行い、後で枠の外を 0 にする（画素ごとに違う if の中で読むと、隣の画素との差が決まらない）
  float inb=step(0.0,uv.x)*step(0.0,uv.y)*step(uv.x,1.0)*step(uv.y,1.0);
  float a=texture2D(uAtlas,glyphUV(g,clamp(uv,0.0,1.0)),-0.6).a; float fw=max(fwidth(a),0.04); a=clamp((a-0.42)/fw+0.5,0.0,1.0)*inb;
  vec3 col;
  if(a>=0.03){
    float wn=clamp(wv*0.62/hiT,-1.0,1.0); // 波の高さを、1つの波の時の幅にそろえた物
    float emis=(deep?(w.b>0.5?0.12:0.06):(w.b>0.5?0.24:0.16))*(0.7+0.6*(0.5+0.5*wn));
    col=wc*(0.8+0.4*hh)*(lit+vec3(emis))*(1.0+0.8*fr)+gl*0.7;
    if(w.a>0.5){ float ap=0.5+0.5*sin(uTime*0.9+ctr.x*0.7+ctr.y*0.5+hh*6.0); col+=vec3(0.15,0.9,0.55)*(0.25+0.55*ap*ap); }
  } else {
    // 文字の間：ごく暗い水の色と、うすい光の筋と、斜めから見た時に映る霧の色
    // 深さ（深い 1・浅い 0）を、まわりの4マスからなめらかにつなぐ（マスの境で四角く変わらないように。水でないマスは浅い所として数える）
    vec2 fq=vW.xz/${CELL}.0-0.5, f0=floor(fq), ft=fq-f0;
    float d00=step(0.75,texture2D(uWater,(f0+0.5)/csz).r), d10=step(0.75,texture2D(uWater,(f0+vec2(1.5,0.5))/csz).r);
    float d01=step(0.75,texture2D(uWater,(f0+vec2(0.5,1.5))/csz).r), d11=step(0.75,texture2D(uWater,(f0+1.5)/csz).r);
    float dk=mix(mix(d00,d10,ft.x),mix(d01,d11,ft.x),ft.y);
    vec3 base=mix(vec3(0.28,0.62,1.0)*0.015,vec3(0.1,0.22,0.55)*0.011,dk);
    // 文字の間の光の筋は、文字ごとの向きでなく、その点のなめらかな波の向きで数える（文字の形の四角いまだらにならないように）
    // 流れのある水では、文字と同じ流れの波から向きを出す（止まった水の波だと、筋が流れと食い違って動く）。遠い所（小さくしか写らない）では数えない（重いので）
    vec3 gs3=vec3(0.0);
    if(distance(cameraPosition,vW)<24.0){
      vec2 gs=waveAt(vW.xz).yz*0.1;
      if(flow){ vec2 sd=vec2(-ax.y,ax.x); float pf=dot(vW.xz,ax)*1.8-uTime*3.2+sin(dot(vW.xz,sd)*0.7+uTime*0.4)*0.9; gs=cos(pf)*ax*1.8*0.1; }
      gs3=glintCells(vW,normalize(vec3(-gs.x,1.0,-gs.y)),normalize(cameraPosition-vW));
    }
    float sm=max(max(gs3.r,gs3.g),gs3.b); gs3*=1.0/(1.0+sm*0.6);
    col=base*(0.5+lit*0.6)+gs3*0.1+uFogColor*fr*0.08;
    // 半分ほど透けさせる（水面より下の魚や、深い水の底の文字が、うっすら見えるように）
    a=0.55;
  }
  float dd=distance(cameraPosition,vW); float fog=1.0-exp(-uFogDen*uFogDen*dd*dd);
  vec2 dw=dawnOf(dd,0.2); col=col*dw.x+vec3(0.12,0.16,0.3)*dw.y;
  gl_FragColor=vec4(mix(col,uFogColor,fog),a);
  if(uPick>0.5){ float pk=pickOf(vW,${PICK_WATER}.0); if(uPick>1.5&&pk<0.5) discard; gl_FragColor=vec4(vec3(pk),1.0); }
}`;
/** 文字のフラグメントシェーダー */
export const GLYPH_FS = `
uniform sampler2D uAtlas; uniform vec3 uFogColor; uniform float uPick;
varying vec2 vUv; varying vec3 vCol; varying float vFog; varying float vPick;
void main(){
  float a=texture2D(uAtlas,vUv,-0.6).a;
  float fw=max(fwidth(a),0.04);
  a=clamp((a-0.42)/fw+0.5,0.0,1.0);
  if(a<0.03) discard;
  gl_FragColor=vec4(mix(vCol,uFogColor,vFog),a);
  if(uPick>0.5){ if(uPick>1.5&&vPick<0.5) discard; gl_FragColor=vec4(vec3(vPick),1.0); }
}`;
export const DYN_VS = `
attribute vec3 iPos; attribute vec4 iCol; attribute vec2 iPar;
uniform float uFogDen;
varying vec2 vUv; varying vec3 vCol; varying float vFog; varying float vPick;
${GLSL_COMMON}
void main(){
  // 縮めて送った値を戻す：iP は、文字・大きさ・描き方と傾き・向き（src/lib/render.ts の flushDyn）
  float md=floor(iPar.x/128.0);
  vec4 iP=vec4(iPar.x-md*128.0,iCol.w*${PACK.span}.0,md<0.5?0.0:(md>500.0?2.0:1.0+(md-1.0)/256.0),iPar.y*${PACK.turn}/65535.0);
  vec2 p=position.xy*iP.y;
  vec4 mv;
  if(iP.z<0.5){ mv=viewMatrix*vec4(iPos,1.0); mv.xy+=p; }
  else{
    float c=cos(iP.w), s=sin(iP.w); vec3 w=iPos;
    if(iP.z<1.5){ float tl=iP.z-1.0, ct=cos(tl); w+=vec3(p.x*c-p.y*ct*s,p.y*sin(tl),p.x*s+p.y*ct*c); }
    else w+=vec3(p.x*c,p.y,-p.x*s);
    mv=viewMatrix*vec4(w,1.0);
  }
  vCol=iCol.rgb*${PACK.glow}.0; vUv=glyphUV(iP.x,uv);
  vPick=uPick>0.5?pickOf(iPos,${PICK_DYN}.0):0.0;
  float dd=length(mv.xyz); vFog=1.0-exp(-uFogDen*uFogDen*dd*dd);
  // 目の前で大きく写る字（主の体・階段の印）は、明るいと画面全体が白く飛ぶ（手元の武器の字は、これより小さい）：写る大きさに合わせて、色を保ったまま、にじみ始める明るさ
  // （0.76。src/lib/render.ts の bloom）の手前に抑え、画面をふさぐほど大きい物は、さらに暗く沈める
  float big=iP.y/max(dd,0.001);
  vCol*=mix(1.0,min(1.0,mix(0.72,0.3,smoothstep(0.3,0.9,big))/max(max(vCol.r,max(vCol.g,vCol.b)),0.001)),smoothstep(0.2,0.4,big));
  gl_Position=projectionMatrix*mv;
}`;
/** 粒子（点）の頂点シェーダーとフラグメントシェーダー */
export const PT_VS = `
attribute vec4 aCol; attribute float aGlyph;
uniform float uScale; uniform float uFogDen;
varying vec3 vCol; varying float vGlyph; varying float vHalo;
void main(){
  vec4 mv=viewMatrix*vec4(position,1.0);
  float dd=length(mv.xyz);
  vCol=aCol.rgb*${PACK.glow}.0*exp(-uFogDen*uFogDen*dd*dd)*smoothstep(0.25,1.4,dd);
  // 明るい火花が重なっても次の弾を読めるよう、手前ほど光の芯だけを残す。
  // 塵など弱い光の周りのにじみはそのまま。弾の本体・予兆は別の文字で描く。
  float span=aCol.w*${PACK.span}.0/max(-mv.z,0.05);
  float peak=max(max(vCol.r,vCol.g),vCol.b);
  float nearK=1.0-smoothstep(4.0,16.0,dd);
  float knee=0.75-0.38*nearK;
  float excess=max(0.0,peak-knee),head=0.61-0.31*nearK;
  vCol*=1.0-(excess/(excess+head))*(excess/max(peak,0.001));
  float hot=smoothstep(0.26,0.76,peak);
  vCol*=1.0-0.52*smoothstep(0.035,0.17,span)*hot;
  vHalo=0.30-0.236*hot;
  vGlyph=aGlyph;
  gl_PointSize=clamp(min(span,0.11)*uScale,0.0,256.0);
  gl_Position=projectionMatrix*mv;
}`;
export const PT_FS = `
uniform sampler2D uAtlas;
varying vec3 vCol; varying float vGlyph; varying float vHalo;
void main(){
  vec2 pc=vec2(gl_PointCoord.x,1.0-gl_PointCoord.y);
  vec2 uv=pc*0.94+0.03;
  float cx=mod(vGlyph,16.0), cy=floor(vGlyph/16.0);
  float a=texture2D(uAtlas,vec2((cx+uv.x)/16.0,1.0-(cy+1.0-uv.y)/7.0)).a;
  float r=length(pc-0.5);
  float k=a+exp(-r*r*20.0)*vHalo;
  if(k<0.01) discard;
  gl_FragColor=vec4(vCol*k,1.0);
}`;

export const MAX_DYNAMIC_GLYPHS = 30000;
export const DUST_COUNT = 900,
  MAX_GAS_POINTS = 700,
  MAX_PARTICLES = 3600,
  MAX_POINTS = DUST_COUNT + MAX_GAS_POINTS + MAX_PARTICLES,
  PARTICLE_OFFSET = DUST_COUNT + MAX_GAS_POINTS;
