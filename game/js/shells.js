// Снаряд, бомба и торпеда: точёный металл, медные пояски, трафаретная маркировка.
import * as THREE from 'three';
import { maker } from './tex.js';
const Z0 = -1.07,
  ZL = 2.35;
let T = null;
function label(draw, N = 2048) {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, N, N);
  x.fillStyle = '#fff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  draw(x, N);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// круговая развёртка: cm по окружности и по длине
const wrap = (circ, len, z0, L) => (x, N) => {
  for (const q of L)
    for (const a of q.a) {
      x.save();
      x.translate(a * N, N - ((q.z - z0) / len) * N);
      x.scale(N / circ / 100, N / len / 100);
      if (q.r) x.rotate(q.r);
      x.font = `${q.w || 900} ${q.s}px "Arial Narrow",Impact,Arial,sans-serif`;
      x.fillText(q.t, 0, 0);
      x.restore();
    }
};
const COMMON = `float lat(float y,float k){return .5*vn(vec2(.5,y*k),4096.)+.3*vn(vec2(7.5,y*k*2.7),4096.)+.2*vn(vec2(3.5,y*k*.31),4096.);}
 float scr(vec2 u){float s=0.;for(int i=0;i<4;i++){float a=float(i)*1.9+.4;vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*(u-.5);float l=vn(vec2(q.x*7.+float(i)*9.,q.y*420.)+500.,4096.);s=max(s,smoothstep(.93,.985,l)*smoothstep(.45,.75,vn(q*vec2(5.,9.)+float(i)*31.+90.,4096.)));}return s;}
 float bnd(float z,float a,float b,float e){return smoothstep(a-e,a+e,z)*smoothstep(b+e,b-e,z);}
 void paint(inout vec3 c,inout float r,inout float m,inout float hh,vec3 pc,float k,vec2 u,float ed){float n=fbm(u,6.),d=fbm(u+.31,48.),s=scr(u);float ch=max(s,smoothstep(.66,.7,d*.62+n*.3+ed*.34));float pm=k*(1.-ch);vec3 q=pc*(.78+.34*n)*(.9+.2*d);q=mix(q,vec3(.05,.045,.038),smoothstep(.5,.8,fbm(vec2(u.x*2.,u.y*.4)+.6,14.))*.45);c=mix(c,q,pm);r=mix(r,.42+.25*d+.12*n,pm);m=mix(m,0.,pm);hh+=pm*.13+pm*d*.035;}`;
const STEEL = `float L=lat(u.y,900.);float n0=fbm(u,5.);vec3 c=mix(vec3(.42,.43,.45),vec3(.6,.6,.61),L)*(.8+.35*n0);float r=.24+.2*L+.18*n0,m=1.,hh=.4+L*.05;c=mix(c,vec3(.2,.12,.08),smoothstep(.6,.78,fbm(u+.77,18.))*.4);`;
const SHELL =
  STEEL +
  `float z=u.y*${ZL}+(${Z0});float a=u.x*6.2831853;float e=.0025;
 float ed=max(max(bnd(z,.13,.19,.02),bnd(z,.0,.04,.015)),max(bnd(z,-.56,-.52,.015),bnd(z,.94,1.,.02)));
 float body=max(bnd(z,.175,.978,e),bnd(z,-.545,.025,e));float mk=texture2D(lb,u).r;
 vec3 pc=vec3(.12,.135,.12);pc=mix(pc,vec3(.5,.035,.02),bnd(z,.40,.50,.0015));pc=mix(pc,vec3(.7,.66,.52),bnd(z,.535,.553,.0015));pc=mix(pc,vec3(.62,.4,.03),bnd(z,.80,.978,.0015));
 pc=mix(pc,vec3(.75,.72,.6),mk*smoothstep(.2,.45,fbm(u+.13,40.)));paint(c,r,m,hh,pc,body,u,ed);hh+=mk*.03*body;
 float cb=max(bnd(z,-.665,-.555,e),bnd(z,-.765,-.695,e));if(cb>.0){float g=fract((a/6.2831853)*36.+z*4.2);float gr=smoothstep(.42,.5,abs(g-.5)+.18);vec3 q=mix(vec3(.62,.24,.1),vec3(.86,.44,.24),L)*(.75+.45*n0);q=mix(q,vec3(.16,.1,.07),(1.-gr)*.55);q=mix(q,vec3(.12,.26,.2),smoothstep(.62,.8,fbm(u+.4,22.))*.35);c=mix(c,q,cb);r=mix(r,.24+.22*n0+.12*(1.-gr),cb);hh=mix(hh,.45+gr*.35+L*.03,cb);}
 float fz=smoothstep(.988,.992,z);if(fz>0.){vec3 q=mix(vec3(.66,.42,.14),vec3(.9,.66,.28),L)*(.8+.3*n0);float hq=.5+L*.05;float kn=bnd(z,.995,1.03,e)*(.5+.5*sin(a*80.));hq-=kn*.3;q*=1.-kn*.35;float tk=bnd(z,1.05,mod(floor(a/6.2831853*60.),5.)<.5?1.095:1.075,.001)*smoothstep(.2,.12,abs(fract(a/6.2831853*60.)-.5));q=mix(q,vec3(.05),tk);hq-=tk*.2;float gv=bnd(z,1.04,1.044,.001)+bnd(z,1.115,1.121,.001);q*=1.-gv*.7;hq-=gv*.3;float sl=bnd(z,1.135,1.2,.002)*smoothstep(.055,.045,abs(fract(a/6.2831853*2.)-.5));q=mix(q,vec3(.06,.05,.04),sl);hq-=sl*.45;c=mix(c,q,fz);r=mix(r,.22+.2*n0,fz);m=1.;hh=mix(hh,hq,fz);}
 float gp=bnd(z,.979,.988,e);c*=1.-gp*.85;hh-=gp*.3;c*=1.-.5*smoothstep(-.8,-1.02,z)*fbm(u+.2,9.);`;
const BASE = `vec2 p=(u-.5)*2.;float q=length(p),a=atan(p.y,p.x);float L=lat(q,420.);float n0=fbm(u,6.);vec3 c=mix(vec3(.34,.33,.33),vec3(.56,.55,.54),L)*(.7+.45*n0);float r=.3+.25*L+.15*n0,m=1.,hh=.5+L*.07;float mk=texture2D(lb,u).r;hh-=mk*.35;c*=1.-mk*.55;
 float rg=bnd(q,.84,.87,.004)+bnd(q,.47,.49,.004);hh-=rg*.35;c*=1.-rg*.7;for(int i=0;i<2;i++){float s=float(i)*2.-1.;float d=length(p-vec2(s*.36,0.));float o=smoothstep(.055,.045,d);hh-=o*.5;c=mix(c,vec3(.02),o);}
 float tr=smoothstep(.27,.25,q);c=mix(c,vec3(.05,.035,.03)*(.6+.8*fbm(u,40.)),tr);r=mix(r,.95,tr);m*=1.-tr;hh=mix(hh,.15+.25*fbm(u,30.),tr);float lip=bnd(q,.255,.31,.006);hh+=lip*.25;c=mix(c,vec3(.7,.36,.18)*(.8+.4*L),lip);c=mix(c,vec3(.04,.035,.03),smoothstep(.45,.75,fbm(u+.4,8.))*.5);
 vec3 em=vec3(tr*(.65+.7*fbm(u,18.))*1.25+smoothstep(.95,.2,q)*(1.-tr)*.16*(.4+1.2*n0)*(1.-rg*.7));`;
const BOMB =
  STEEL +
  `float a=u.x;float mk=texture2D(lb,u).r;vec3 pc=mix(vec3(.13,.16,.12),vec3(.68,.45,.03),bnd(u.y,.70,.745,.001));pc=mix(pc,vec3(.5,.04,.025),bnd(u.y,.765,.785,.001));pc=mix(pc,vec3(.75,.72,.6),mk*.9);float w=bnd(u.y,.30,.306,.001)+bnd(u.y,.62,.626,.001);paint(c,r,m,hh,pc,step(u.y,.955),u,w*.6);hh+=w*.25;float rv=max(bnd(u.y,.29,.30,.001),bnd(u.y,.626,.636,.001))*smoothstep(.3,.2,abs(fract(a*28.)-.5));hh+=rv*.3;`;
const TORP =
  STEEL +
  `float a=u.x;float mk=texture2D(lb,u).r;vec3 pc=vec3(.45,.03,.018);paint(c,r,m,hh,pc,smoothstep(.835,.836,u.y),u,bnd(u.y,.82,.85,.01));pc=vec3(.05,.055,.06);paint(c,r,m,hh,pc,smoothstep(.2,.199,u.y),u,0.);c=mix(c,vec3(.03),mk*.85);float s=0.;for(int i=0;i<6;i++){float y=.2+float(i)*.127;s+=bnd(u.y,y-.0012,y+.0012,.0004);float sc=bnd(u.y,y+.004,y+.010,.0008)*smoothstep(.2,.12,abs(fract(a*24.)-.5));hh-=sc*.3;c*=1.-sc*.5;}hh-=s*.4;c*=1.-s*.75;float ht=step(.44,a)*step(a,.56)*bnd(u.y,.5,.56,.0008);float hb=ht*(1.-step(.45,a)*step(a,.55)*bnd(u.y,.504,.556,.0008));hh-=hb*.3;c*=1.-hb*.6;`;
export async function initShells(R, N) {
  const mk = maker(R, N),
    fin = (k, o) =>
      new THREE.MeshStandardMaterial({
        map: k.a,
        normalMap: k.n,
        roughnessMap: k.o,
        metalnessMap: k.o,
        metalness: 1,
        roughness: 1,
        ...o,
      });
  const ls = label(
      wrap(1.646, ZL, Z0, [
        { t: '152', s: 15, z: -0.09, a: [0.25, 0.75] },
        { t: 'ОФ-540', s: 8.5, z: -0.215, a: [0.25, 0.75] },
        { t: '7-43-Ш', s: 6.5, z: -0.31, a: [0.25, 0.75] },
        { t: 'НА БОРТ', s: 7, z: -0.42, a: [0.25, 0.75] },
        { t: '+ +', s: 9, z: -0.2, a: [0, 0.5] },
        { t: 'Т', s: 9, z: -0.34, a: [0.5] },
        { t: '6900', s: 5, z: 0.33, a: [0.25, 0.75] },
      ]),
    ),
    lb = label((x, N) => {
      x.translate(N / 2, N / 2);
      const s = '152 ОФ-540  1943  ЗАВОД 75  ';
      x.font = `900 ${N * 0.075}px Arial,sans-serif`;
      for (let i = 0; i < s.length; i++) {
        x.save();
        x.rotate((i / s.length) * 6.2832);
        x.translate(0, -N * 0.335);
        x.fillText(s[i], 0, 0);
        x.restore();
      }
    }, 1024),
    lo = label(
      wrap(2.2, 2.6, 0, [
        { t: 'ФАБ-100', s: 17, z: 1.25, a: [0.25, 0.75] },
        { t: 'ТРОТИЛ 70 кг', s: 9, z: 1.05, a: [0.25, 0.75] },
        { t: '№ 2614', s: 8, z: 0.92, a: [0.25, 0.75] },
      ]),
    ),
    lt = label(
      wrap(1.9, 5, 0, [
        { t: '53-38', s: 16, z: 3.6, a: [0.25, 0.75] },
        { t: '№ 0417', s: 11, z: 3.38, a: [0.25, 0.75] },
        { t: 'НЕ БРОСАТЬ', s: 12, z: 1.6, a: [0.25, 0.75] },
      ]),
    );
  T = {
    shell: fin(mk(SHELL, { lb: ls }, COMMON)),
    bomb: fin(mk(BOMB, { lb: lo }, COMMON, false, 1024)),
    torp: fin(mk(TORP, { lb: lt }, COMMON, false, 1024)),
    dark: new THREE.MeshStandardMaterial({ color: 0x8a5a2c, metalness: 1, roughness: 0.32 }),
  };
  const b = mk(BASE, { lb }, COMMON, true, 1024);
  T.base = () => fin(b, { emissiveMap: b.e, emissive: 0xff5a14, emissiveIntensity: 3.2 });
  [ls, lb, lo, lt].forEach((t) => t.dispose());
}
const lathe = (pts, z0, len, mat, seg = 72) => {
  const g = new THREE.LatheGeometry(
    pts.map((a) => new THREE.Vector2(...a)),
    seg,
  );
  const p = g.attributes.position,
    u = g.attributes.uv;
  for (let i = 0; i < p.count; i++) u.setY(i, (p.getY(i) - z0) / len);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
};
const lay = (g) => {
  g.traverse((o) => o.layers.enable(2));
  return g;
};
export function shellMesh() {
  const g = new THREE.Group(),
    P = [
      [0.205, -1.02],
      [0.212, -1.005],
      [0.232, -0.92],
      [0.252, -0.825],
      [0.257, -0.8],
      [0.257, -0.77],
      [0.268, -0.768],
      [0.283, -0.755],
      [0.283, -0.705],
      [0.268, -0.692],
      [0.257, -0.69],
      [0.257, -0.67],
      [0.268, -0.668],
      [0.285, -0.655],
      [0.285, -0.565],
      [0.268, -0.552],
      [0.257, -0.55],
      [0.257, -0.3],
      [0.257, 0.02],
      [0.263, 0.03],
      [0.263, 0.17],
    ];
  for (let i = 1; i <= 18; i++) {
    const t = i / 18;
    P.push([0.122 + 0.139 * Math.pow(1 - Math.pow(t, 1.9), 0.92), 0.17 + 0.808 * t]);
  }
  P.push(
    [0.112, 0.98],
    [0.112, 0.988],
    [0.121, 0.99],
    [0.121, 1.03],
    [0.114, 1.036],
    [0.112, 1.11],
    [0.1, 1.13],
    [0.074, 1.2],
    [0.056, 1.225],
    [0.05, 1.262],
    [0.036, 1.279],
    [0.0005, 1.28],
  );
  g.add(lathe(P, Z0, ZL, T.shell));
  const B = [
      [0.205, -1.02],
      [0.19, -1.02],
      [0.178, -1.012],
      [0.17, -1.0],
      [0.07, -1.0],
      [0.062, -1.022],
      [0.054, -1.022],
      [0.05, -1.0],
      [0.05, -0.96],
      [0.0005, -0.96],
    ],
    bg = new THREE.LatheGeometry(
      B.reverse().map((a) => new THREE.Vector2(...a)),
      72,
    ).rotateX(Math.PI / 2),
    p = bg.attributes.position,
    u = bg.attributes.uv;
  for (let i = 0; i < p.count; i++) u.setXY(i, 0.5 - p.getX(i) / 0.41, 0.5 + p.getY(i) / 0.41);
  const m = T.base();
  m.side = THREE.DoubleSide;
  g.add(new THREE.Mesh(bg, m));
  g.userData.hot = m;
  return lay(g);
}
export function bombMesh() {
  const g = new THREE.Group(),
    P = [
      [0.05, -1.3],
      [0.12, -1.28],
      [0.2, -1.0],
      [0.31, -0.6],
      [0.35, -0.3],
      [0.35, 0.35],
    ];
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    P.push([0.35 * Math.pow(1 - Math.pow(t, 2.1), 0.6) + 0.045, 0.35 + 0.78 * t]);
  }
  P.push([0.09, 1.14], [0.09, 1.2], [0.05, 1.27], [0.0005, 1.3]);
  g.add(lathe(P, -1.3, 2.6, T.bomb));
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Shape(
        [
          [0.1, -1.45],
          [0.42, -1.45],
          [0.42, -1.05],
          [0.2, -0.72],
        ].map((q) => new THREE.Vector2(...q)),
      ),
      e = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: false });
    e.translate(0, 0, -0.011);
    e.rotateX(Math.PI / 2);
    e.rotateZ((i * Math.PI) / 2 + Math.PI / 4);
    const m = new THREE.Mesh(e, T.bomb);
    g.add(m);
  }
  const r = new THREE.CylinderGeometry(0.43, 0.43, 0.32, 40, 1, true).rotateX(Math.PI / 2);
  r.translate(0, 0, -1.29);
  const rm = T.bomb.clone();
  rm.side = THREE.DoubleSide;
  g.add(new THREE.Mesh(r, rm));
  for (const z of [-0.25, 0.2]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 8, 18), T.dark);
    t.rotation.y = Math.PI / 2;
    t.position.set(0, 0.4, z);
    g.add(t);
  }
  return lay(g);
}
export function torpMesh() {
  const g = new THREE.Group(),
    P = [
      [0.05, -2.5],
      [0.1, -2.48],
      [0.16, -2.2],
      [0.25, -1.75],
      [0.3, -1.4],
      [0.3, 2.0],
    ];
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    P.push([0.3 * Math.sqrt(1 - t * t) * 0.94 + 0.018, 2.0 + 0.42 * t]);
  }
  P.push([0.05, 2.43], [0.05, 2.49], [0.0005, 2.5]);
  g.add(lathe(P, -2.5, 5, T.torp));
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Shape(
        [
          [0.12, -2.3],
          [0.4, -2.3],
          [0.4, -2.05],
          [0.24, -1.6],
        ].map((q) => new THREE.Vector2(...q)),
      ),
      e = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false });
    e.translate(0, 0, -0.015);
    e.rotateX(Math.PI / 2);
    e.rotateZ((i * Math.PI) / 2);
    g.add(new THREE.Mesh(e, T.torp));
  }
  const pr = [];
  for (const [z, k] of [
    [-2.42, 1],
    [-2.62, -1],
  ]) {
    const q = new THREE.Group();
    q.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.14, 20).rotateX(Math.PI / 2), T.dark));
    for (let i = 0; i < 4; i++) {
      const b = new THREE.SphereGeometry(1, 14, 8);
      b.scale(0.075, 0.15, 0.014);
      b.rotateY(0.75 * k);
      b.translate(0, 0.17, 0);
      b.rotateZ((i * Math.PI) / 2);
      q.add(new THREE.Mesh(b, T.dark));
    }
    q.position.z = z;
    g.add(q);
    pr.push([q, k]);
  }
  g.userData.pr = pr;
  return lay(g);
}
