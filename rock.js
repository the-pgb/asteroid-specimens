// Procedural rock generator: shape types, cavity shading and fine grain.
export function makeRockKit(THREE, mergeVertices) {
// ---------- random, hash, noise ----------
const mulberry32=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
const fnv=s=>{let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193);}return h>>>0;};
function makeNoise(seed){const rnd=mulberry32(seed);const perm=[...Array(256).keys()];
  for(let i=255;i>0;i--){const j=Math.floor(rnd()*(i+1));[perm[i],perm[j]]=[perm[j],perm[i]];}
  const p=new Uint8Array(512);for(let i=0;i<512;i++)p[i]=perm[i&255];
  const grad=(h,x,y,z)=>{const g=h&15,u=g<8?x:y,v=g<4?y:(g===12||g===14?x:z);return((g&1)?-u:u)+((g&2)?-v:v);};
  const fade=t=>t*t*t*(t*(t*6-15)+10),L=(a,b,t)=>a+t*(b-a);
  return(x,y,z)=>{const fx=Math.floor(x),fy=Math.floor(y),fz=Math.floor(z),X=fx&255,Y=fy&255,Z=fz&255;x-=fx;y-=fy;z-=fz;
    const u=fade(x),v=fade(y),w=fade(z),A=p[X]+Y,AA=p[A]+Z,AB=p[A+1]+Z,B=p[X+1]+Y,BA=p[B]+Z,BB=p[B+1]+Z;
    return L(L(L(grad(p[AA],x,y,z),grad(p[BA],x-1,y,z),u),L(grad(p[AB],x,y-1,z),grad(p[BB],x-1,y-1,z),u),v),
             L(L(grad(p[AA+1],x,y,z-1),grad(p[BA+1],x-1,y,z-1),u),L(grad(p[AB+1],x,y-1,z-1),grad(p[BB+1],x-1,y-1,z-1),u),v),w);};}
const fbm=(n,x,y,z,o=5)=>{let s=0,a=.5,f=1;for(let i=0;i<o;i++){s+=a*n(x*f,y*f,z*f);a*=.5;f*=2.03;}return s;};
const ridged=(n,x,y,z,o=4)=>{let s=0,a=.5,f=1;for(let i=0;i<o;i++){const r=1-Math.abs(n(x*f,y*f,z*f));s+=a*r*r;a*=.5;f*=2.1;}return s;};
const randDir=r=>{const z=r()*2-1,t=r()*Math.PI*2,s=Math.sqrt(1-z*z);return[s*Math.cos(t),s*Math.sin(t),z];};
const makeCraters=(r,count,minR,maxR,depth,pow)=>Array.from({length:count},()=>{const rad=minR+(maxR-minR)*Math.pow(r(),pow);return{c:randDir(r),rad,d:depth*rad*(0.6+0.8*r())};});
function craterH(v,cs){let h=0;for(const k of cs){const dt=v[0]*k.c[0]+v[1]*k.c[1]+v[2]*k.c[2];if(dt<.5)continue;
  const t=Math.acos(Math.min(1,dt))/k.rad;if(t>1.6)continue;if(t<1)h+=k.d*(t*t-1);h+=k.d*.3*Math.exp(-Math.pow((t-1)/.22,2));}return h;}
const smin=(a,k)=>{let s=0;for(const x of a)s+=Math.exp(-x/k);return -k*Math.log(s);};
const smax=(a,k)=>{let m=-1e9;for(const x of a)m=Math.max(m,x);let s=0;for(const x of a)s+=Math.exp((x-m)/k);return m+k*Math.log(s);};

// ---------- rock types ----------
const TYPES={
  fractured:{label:'Fractured',albedo:.28,mottle:.35,aoK:9,grain:.0036,tone:.6},
  cratered:{label:'Cratered',albedo:.29,mottle:.35,aoK:9,grain:.0034,tone:.6},
  rubble:{label:'Rubble pile',albedo:.27,mottle:.4,aoK:12,grain:.0036,tone:.6},
  pebble:{label:'Pebble',albedo:.3,mottle:.25,aoK:8,grain:.0045,tone:.7},
  chalk:{label:'Chalk',albedo:.78,mottle:.12,aoK:6,grain:.002,tone:.25,rough:.9},
};
const ORDER=Object.keys(TYPES);
function shapeFn(type,seed){
  const r=mulberry32(seed),n=makeNoise(seed*7+1),n2=makeNoise(seed*13+5);
  const warp=(v,a,f)=>{const x=v[0]*f,y=v[1]*f,z=v[2]*f;return[v[0]+a*fbm(n2,x+3.1,y,z,3),v[1]+a*fbm(n2,x,y+7.7,z,3),v[2]+a*fbm(n2,x,y,z+1.9,3)];};
  const el=[.85+.3*r(),1.15+.45*r(),.7+.25*r()];
  if(type==='fractured'||type==='chalk'){
    const ch=type==='chalk',planes=Array.from({length:ch?10:16},()=>({n:randDir(r),d:.72+.3*r()})),k=ch?.012:.035;
    const pits=makeCraters(r,ch?25:260,.02,.16,.35,3);
    return{scale:el,r:v=>{const ds=[];for(const p of planes){const c=p.n[0]*v[0]+p.n[1]*v[1]+p.n[2]*v[2];if(c>.05)ds.push(p.d/c);}
      let b=Math.min(1.5,ds.length?smin(ds,k):1.5);const w=warp(v,.25,2);
      b*=1+.07*fbm(n,w[0]*2.4,w[1]*2.4,w[2]*2.4,5)+.035*ridged(n,v[0]*7,v[1]*7,v[2]*7,3)-.02;return b+craterH(v,pits);}};}
  if(type==='cratered'){const cs=makeCraters(r,140,.04,.55,.32,5);
    return{scale:[el[1]*.85,el[0],el[2]*1.2],r:v=>{const w=warp(v,.35,1.3);return 1+.16*fbm(n,w[0]*1.4,w[1]*1.4,w[2]*1.4,5)+craterH(v,cs)+.015*fbm(n,v[0]*14,v[1]*14,v[2]*14,3);}};}
  if(type==='rubble'){
    const blobs=[{c:[0,0,0],R:.5}];for(let i=0;i<8;i++){const d=randDir(r),m=.35+.3*r();blobs.push({c:[d[0]*m,d[1]*m*1.3,d[2]*m],R:.22+.32*r()});}
    const pits=makeCraters(r,120,.02,.12,.3,3);
    return{scale:[1,1,1],r:v=>{const ts=[];for(const b of blobs){const bb=b.c[0]*v[0]+b.c[1]*v[1]+b.c[2]*v[2],cc=b.c[0]**2+b.c[1]**2+b.c[2]**2,disc=b.R*b.R-(cc-bb*bb);if(disc>0)ts.push(bb+Math.sqrt(disc));}
      const w=warp(v,.3,3);return smax(ts,.012)+.045*fbm(n,w[0]*5,w[1]*5,w[2]*5,4)+craterH(v,pits);}};}
  // pebble
  const pits=makeCraters(r,900,.006,.05,.4,2.5);
  return{scale:[el[0],el[1]*1.15,el[2]],r:v=>{const w=warp(v,.2,2);return 1+.045*fbm(n,v[0]*1.3,v[1]*1.3,v[2]*1.3,3)+.012*fbm(n,w[0]*9,w[1]*9,w[2]*9,3)+craterH(v,pits);}};
}
function buildGeometry(type,seed,detail){
  const T=TYPES[type];let g=new THREE.IcosahedronGeometry(1,detail);g.deleteAttribute('normal');g.deleteAttribute('uv');g=mergeVertices(g);
  const sh=shapeFn(type,seed),pos=g.attributes.position,N=pos.count,v=[0,0,0];
  for(let i=0;i<N;i++){v[0]=pos.getX(i);v[1]=pos.getY(i);v[2]=pos.getZ(i);const l=Math.hypot(v[0],v[1],v[2]);v[0]/=l;v[1]/=l;v[2]/=l;
    const rr=sh.r(v);pos.setXYZ(i,v[0]*rr*sh.scale[0],v[1]*rr*sh.scale[1],v[2]*rr*sh.scale[2]);}
  g.computeVertexNormals();g.computeBoundingBox();const c=new THREE.Vector3();g.boundingBox.getCenter(c);g.translate(-c.x,-c.y,-c.z);
  const idx=g.index.array,nb=Array.from({length:N},()=>[]);
  for(let i=0;i<idx.length;i+=3){const a=idx[i],b=idx[i+1],d=idx[i+2];nb[a].push(b,d);nb[b].push(a,d);nb[d].push(a,b);}
  let P=Float32Array.from(pos.array),Q=new Float32Array(P.length);const it=detail>40?14:4;
  for(let k=0;k<it;k++){for(let i=0;i<N;i++){let x=0,y=0,z=0;const L=nb[i];for(const j of L){x+=P[j*3];y+=P[j*3+1];z+=P[j*3+2];}Q[i*3]=x/L.length;Q[i*3+1]=y/L.length;Q[i*3+2]=z/L.length;}[P,Q]=[Q,P];}
  const nor=g.attributes.normal,mn=makeNoise(seed+99),col=new Float32Array(N*3),aoK=T.aoK*(detail>40?1:.5);
  for(let i=0;i<N;i++){const cav=(P[i*3]-pos.getX(i))*nor.getX(i)+(P[i*3+1]-pos.getY(i))*nor.getY(i)+(P[i*3+2]-pos.getZ(i))*nor.getZ(i);
    const ao=Math.min(1,Math.max(.12,1-cav*aoK)),m=1+T.mottle*fbm(mn,pos.getX(i)*2.5,pos.getY(i)*2.5,pos.getZ(i)*2.5,4);
    col[i*3]=col[i*3+1]=col[i*3+2]=T.albedo*ao*m;}
  g.setAttribute('color',new THREE.BufferAttribute(col,3));g.computeBoundingSphere();return g;
}
const GLSL=`float h3(vec3 p){p=fract(p*.3183099+vec3(.1,.2,.3));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float gr(vec3 p){return vn(p*38.)*.45+vn(p*95.)*.33+vn(p*230.)*.22;}`;
function makeMat(type,fine){const T=TYPES[type],U={uRot:{value:new THREE.Matrix3()}};
  const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:T.rough||.95,metalness:0});m.userData.U=U;
  if(!fine)return m;
  m.onBeforeCompile=s=>{s.uniforms.uRot=U.uRot;
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vObjP;').replace('#include <begin_vertex>','#include <begin_vertex>\nvObjP=position;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vObjP;uniform mat3 uRot;\n'+GLSL)
     .replace('#include <color_fragment>',`#include <color_fragment>\ndiffuseColor.rgb*=mix(1.,.7+.6*gr(vObjP),${T.tone.toFixed(3)});`)
     .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      {vec3 p=vObjP;float e=.0012;vec3 g=vec3(gr(p+vec3(e,0,0))-gr(p-vec3(e,0,0)),gr(p+vec3(0,e,0))-gr(p-vec3(0,e,0)),gr(p+vec3(0,0,e))-gr(p-vec3(0,0,e)))/(2.*e);
       vec3 gv=mat3(viewMatrix)*(uRot*g);normal=normalize(normal-${T.grain.toFixed(5)}*(gv-dot(gv,normal)*normal));}`);};
  return m;}



return { TYPES, ORDER, buildGeometry, makeMat, fnv, mulberry32 };
}
