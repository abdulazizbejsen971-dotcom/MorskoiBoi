// Карты: рельеф, лёд, пальмы, сосны, маяк, нефтяные вышки.
import * as THREE from 'three';
import { DIR_UV } from './sky.js';
import { B, materials, getTex } from './ships.js';
export const MAPS = {
  sea: { name: 'Открытое море', tag: 'Только вода до горизонта', td: [1, 1, 1], ts: [1, 1, 1], wave: 1 },
  tropic: { name: 'Тропики', tag: 'Острова, пальмы, лагуна', td: [0.8, 1.5, 1.25], ts: [1.4, 1.75, 1.6], wave: 0.62 },
  fjord: { name: 'Фьорд', tag: 'Скалы, сосны, маяк', td: [0.8, 0.8, 0.8], ts: [0.7, 0.8, 0.75], wave: 0.6 },
  arctic: { name: 'Арктика', tag: 'Айсберги и битый лёд', td: [1.3, 1.15, 1.2], ts: [1.3, 0.95, 1.2], wave: 0.62 },
  oil: { name: 'Нефтяной Каспий', tag: 'Вышки и горящие факелы', td: [1.2, 1, 0.8], ts: [1, 0.9, 0.6], wave: 0.85 },
};
const LS = 2600; // сторона карты берегов, м
const hs = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  },
  vn = (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      f = x - i,
      g = y - j,
      u = f * f * (3 - 2 * f),
      v = g * g * (3 - 2 * g);
    return (hs(i, j) * (1 - u) + hs(i + 1, j) * u) * (1 - v) + (hs(i, j + 1) * (1 - u) + hs(i + 1, j + 1) * u) * v;
  },
  fbm = (x, y, o = 5) => {
    let s = 0,
      a = 0.5;
    for (let i = 0; i < o; i++) {
      s += a * vn(x, y);
      const t = x * 1.6 + y * 1.2;
      y = -1.2 * x + 1.6 * y + 3.7;
      x = t + 1.3;
      a *= 0.5;
    }
    return s;
  },
  ridge = (x, y, o = 5) => {
    let s = 0,
      a = 0.55;
    for (let i = 0; i < o; i++) {
      const r = 1 - Math.abs(2 * vn(x, y) - 1);
      s += a * r * r;
      const t = x * 1.6 + y * 1.2;
      y = -1.2 * x + 1.6 * y + 3.7;
      x = t + 1.3;
      a *= 0.5;
    }
    return s;
  },
  ss = (a, b, x) => {
    x = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return x * x * (3 - 2 * x);
  };
const LAND = {
  tropic: [
    [-300, 150, 120, 26],
    [285, -70, 130, 34],
    [-265, -210, 95, 14],
    [330, 260, 110, 18],
    [-520, -420, 230, 85],
    [470, -520, 220, 70],
    [60, -640, 190, 46],
    [-640, 120, 190, 55],
    [720, 60, 230, 95],
  ],
  fjord: [
    [-560, -60, 350, 190],
    [-640, -520, 380, 260],
    [-600, 420, 340, 170],
    [590, 40, 360, 210],
    [640, -480, 400, 280],
    [560, 480, 330, 160],
    [0, -1000, 420, 300],
    [-260, -640, 120, 46],
    [250, -600, 95, 30],
  ],
  arctic: [
    [-900, -700, 420, 230],
    [850, -800, 460, 260],
    [0, -1180, 380, 210],
  ],
  oil: [],
  sea: [],
};
function height(map, x, z) {
  let H = -45;
  for (const [bx, bz, r, h] of LAND[map]) {
    const dx = x - bx,
      dz = z - bz,
      q = Math.hypot(dx, dz) / r;
    if (q > 1.6) continue;
    const w = q + (fbm(x * 0.011 + bx, z * 0.011 + bz) - 0.5) * (map === 'tropic' ? 0.75 : 0.6),
      b = ss(1.05, 0.05, w);
    let y;
    if (map === 'tropic')
      y =
        -17 +
        17.5 * ss(1.12, 0.72, w) +
        h * Math.pow(ss(0.8, 0.05, w), 1.3) * (0.45 + 0.9 * fbm(x * 0.02, z * 0.02)) +
        (fbm(x * 0.06, z * 0.06) - 0.5) * 3 * b;
    else
      y =
        -45 +
        46 * ss(1.08, 0.86, w) +
        h * Math.pow(b, 0.75) * (0.25 + 1.05 * ridge(x * 0.0062 + 3, z * 0.0062 + 7)) +
        (fbm(x * 0.04, z * 0.04) - 0.5) * 16 * b;
    H = Math.max(H, y);
  }
  return H;
}
const FOG = `uniform sampler2D sky;uniform float fogD,fl;` + DIR_UV;
export class World {
  constructor(scene, oc, fx) {
    this.s = scene;
    this.oc = oc;
    this.fx = fx;
    this.u = { sky: oc.u.sky, fogD: oc.u.fogD, fl: oc.u.fl, uT: oc.u.T, kind: { value: 0 } };
    this.g = null;
  }
  mat(kind, o = {}) {
    const m = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      vertexColors: !!o.vc,
      side: o.side ?? THREE.FrontSide,
      flatShading: !!o.flat,
    });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      {
        const t = getTex();
        for (const [n, k] of [
          ['rk', 'rock'],
          ['sa', 'sand'],
          ['gr', 'grass'],
        ]) {
          s.uniforms[n + 'A'] = { value: t[k].a };
          s.uniforms[n + 'N'] = { value: t[k].n };
        }
      }
      s.uniforms.kind = { value: kind };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 wP;varying vec3 wNn;uniform float uT;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\n${o.sway ? '{float a=uT*1.4+instanceMatrix[3].x*.3;transformed.xz+=vec2(sin(a),cos(a*.8))*.012*transformed.y*transformed.y*.16;}' : ''}`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
        {vec4 q=vec4(transformed,1.);vec3 nn=objectNormal;
        #ifdef USE_INSTANCING
        q=instanceMatrix*q;nn=mat3(instanceMatrix)*nn;
        #endif
        wP=(modelMatrix*q).xyz;wNn=mat3(modelMatrix)*nn;}`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
       varying vec3 wP;varying vec3 wNn;uniform float kind;${FOG}float hh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}float f3(vec3 p){return n3(p)*.5+n3(p*2.1+3.)*.25+n3(p*4.4+7.)*.13+n3(p*9.1+1.)*.07;}float gBump=0.;vec3 gDn=vec3(0.);uniform sampler2D rkA,rkN,saA,saN,grA,grN;
       vec3 trA(vec3 b,float s){return texture2D(rkA,wP.zy*s).rgb*b.x+texture2D(rkA,wP.xz*s).rgb*b.y+texture2D(rkA,wP.xy*s).rgb*b.z;}
       vec3 trN(vec3 b,float s){vec2 x=texture2D(rkN,wP.zy*s).xy*2.-1.,y=texture2D(rkN,wP.xz*s).xy*2.-1.,z=texture2D(rkN,wP.xy*s).xy*2.-1.;return vec3(0.,x.y,x.x)*b.x+vec3(y.x,0.,y.y)*b.y+vec3(z.x,z.y,0.)*b.z;}
       vec3 plN(sampler2D t,float s){vec2 y=texture2D(t,wP.xz*s).xy*2.-1.;return vec3(y.x,0.,y.y);}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
       {vec3 wn=normalize(wNn);float y=wP.y,n=f3(wP*.06),d=f3(wP*.55),st=n3(vec3(wP.x*.03,wP.y*.42+n*3.,wP.z*.03));float up=wn.y+(n-.45)*.35;vec3 bw=pow(abs(wn),vec3(5.));bw/=bw.x+bw.y+bw.z;${kind < 3 || kind === 4 ? 'vec3 rT=trA(bw,.071)*trA(bw,.019)*4.6;vec3 rN=trN(bw,.071)*1.1+trN(bw,.019)*.9;' : ''}
        ${
          kind === 0
            ? `vec3 rock=mix(vec3(.2,.16,.12),vec3(.36,.31,.25),st)*(.6+.8*d)*rT;vec3 sand=vec3(.86,.74,.52)*(.82+.3*d)*(texture2D(saA,wP.xz*.16).rgb*texture2D(saA,wP.zx*.037).rgb*4.4);vec3 grass=mix(vec3(.045,.11,.025),vec3(.13,.2,.05),d)*(.7+.7*n)*(texture2D(grA,wP.xz*.13).rgb*texture2D(grA,wP.zx*.031).rgb*6.5);float gm=smoothstep(.62,.8,up)*smoothstep(3.,6.5,y+n*3.),sm=1.-smoothstep(2.6,4.6,y+(n-.5)*3.);vec3 c=mix(rock,grass,gm);c=mix(c,sand,sm);gDn=mix(mix(rN,plN(grN,.13)*.9,gm),plN(saN,.16)*.7,sm);c*=mix(.5,1.,smoothstep(.0,1.3,y));diffuseColor.rgb=c;gBump=f3(wP*.5)*1.6+d*.4;`
            : kind === 1 || kind === 4
              ? `vec3 rock=mix(vec3(.09,.092,.1),vec3(.24,.235,.23),st*.55+.2)*(.55+.85*d)*rT;vec3 moss=mix(vec3(.032,.045,.02),vec3(.085,.092,.045),d)*(texture2D(grA,wP.xz*.11).rgb*texture2D(grA,wP.zx*.027).rgb*6.5);float gm=smoothstep(.6,.78,up)*smoothstep(150.,70.,y+n*50.)*smoothstep(4.,12.,y);vec3 c=mix(rock,moss,gm);float sw=smoothstep(${kind === 4 ? '.3,.52' : '.48,.66'},up)*smoothstep(${kind === 4 ? '2.,14.' : '95.,150.'},y+(n-.5)*${kind === 4 ? '10.' : '70.'});c=mix(c,vec3(.82,.87,.93)*(.8+.36*texture2D(saA,wP.xz*.05).r),sw);gDn=mix(mix(rN,plN(grN,.11)*.9,gm),plN(saN,.05)*.45,sw);c*=mix(.38,1.,smoothstep(.5,5.,y+n*3.));diffuseColor.rgb=c;gBump=st*.9+f3(wP*.3)*3.;`
              : kind === 2
                ? `vec3 c=mix(vec3(.5,.72,.84),vec3(.9,.95,.98),smoothstep(.15,.7,up+(d-.4)*.4));c=mix(vec3(.12,.42,.55),c,smoothstep(-.5,5.5,y+n*4.));c*=(.8+.3*st)*mix(vec3(1.),rT,.22);gDn=rN*.4;diffuseColor.rgb=c;gBump=st*.8+d*.6;`
                : 'diffuseColor.rgb*=.75+.5*d;'
        }}`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
       ${kind !== 3 ? `{vec3 a=dFdx(-vViewPosition),b=dFdy(-vViewPosition);vec3 r1=cross(b,normal),r2=cross(normal,a);float dt=dot(a,r1);vec3 g=sign(dt)*(dFdx(gBump)*r1+dFdy(gBump)*r2);normal=normalize(abs(dt)*normal-g*${kind === 1 || kind === 4 ? '1.3' : '.8'}*smoothstep(900.,150.,length(vViewPosition)));normal=normalize(normal+mat3(viewMatrix)*gDn*${kind === 2 ? '.7' : '1.'});}` : ''}`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `float roughnessFactor=${kind === 2 ? '.42' : '.93'};${kind < 2 ? 'roughnessFactor=mix(.25,roughnessFactor,smoothstep(.3,2.2,wP.y));' : ''}`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          kind === 2 ? 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(.02,.09,.13)*smoothstep(9.,0.,wP.y);' : '',
        )
        .replace(
          '#include <fog_fragment>',
          '{float ds=length(vViewPosition);vec3 v=normalize(wP-cameraPosition);float fg=1.-exp(-pow(ds*fogD,1.35));vec3 hz=textureLod(sky,dirUV(normalize(vec3(v.x,max(v.y,.015),v.z))),3.).rgb*(1.+fl*2.);gl_FragColor.rgb=mix(gl_FragColor.rgb,hz,fg);}',
        );
    };
    m.customProgramCacheKey = () => 'map' + kind + (o.sway ? 1 : 0) + (o.vc ? 1 : 0) + (o.flat ? 1 : 0);
    return m;
  }
  add(o) {
    o.traverse((q) => {
      q.layers.enable(2);
    });
    this.g.add(o);
    return o;
  }
  clear() {
    if (!this.g) return;
    this.s.remove(this.g);
    this.g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && !o.material.isPoint) [].concat(o.material).forEach((m) => m.dispose());
    });
    this.g = null;
  }
  async set(map, W, tick = async () => {}) {
    this.clear();
    this.map = map;
    this.W = W;
    this.fx.p = [];
    this.g = new THREE.Group();
    this.s.add(this.g);
    this.floes = null;
    this.flares = [];
    this.beam = null;
    let sd = 77;
    const R = (a = 1, b = 0) => {
      sd = (sd * 16807) % 2147483647;
      return b + (sd / 2147483647) * (a - b);
    };
    const N = 384,
      d = new Uint8Array(N * N * 4),
      any = LAND[map].length > 0;
    if (any)
      for (let j = 0; j < N; j++) {
        if (j % 96 === 0) await tick();
        for (let i = 0; i < N; i++) {
          const h = height(map, ((i + 0.5) / N) * LS - LS / 2, ((j + 0.5) / N) * LS - LS / 2),
            k = (j * N + i) * 4;
          d[k] = 255 * ss(-22, -1, h);
          d[k + 1] = 255 * ss(-9, -1.5, h) * ss(5, 0, h);
        }
      }
    const t = new THREE.DataTexture(d, N, N);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    this.oc.u.land.value?.dispose?.();
    this.oc.u.land.value = t;
    this.oc.u.landK.value = any ? (map === 'tropic' ? 1 : 0.4) : 0;
    for (const [bx, bz, r] of LAND[map]) {
      await tick();
      const n = Math.min(170, (60 + r * 0.4) | 0),
        q = r * 1.35,
        P = [],
        I = [];
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          const x = bx + ((i / n) * 2 - 1) * q,
            z = bz + ((j / n) * 2 - 1) * q;
          P.push(x, height(map, x, z), z);
        }
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const a = j * (n + 1) + i,
            b = a + 1,
            c = a + n + 1,
            e = c + 1;
          if (Math.max(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1], P[e * 3 + 1]) < -5) continue;
          I.push(a, c, b, b, c, e);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setIndex(I);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, this.mat(map === 'tropic' ? 0 : map === 'arctic' ? 4 : 1));
      m.castShadow = m.receiveShadow = true;
      this.add(m);
    }
    const inst = (geo, mat, L, f) => {
      const m = new THREE.InstancedMesh(geo, mat, L.length),
        M = new THREE.Matrix4(),
        q = new THREE.Quaternion(),
        e = new THREE.Euler(),
        c = new THREE.Color();
      L.forEach((p, i) => {
        const s = p[3];
        M.compose(
          new THREE.Vector3(p[0], p[1], p[2]),
          q.setFromEuler(e.set(p[5] || 0, p[4] || 0, p[6] || 0)),
          new THREE.Vector3(s, s * (p[7] || 1), s),
        );
        m.setMatrixAt(i, M);
        if (f) m.setColorAt(i, f(c, i));
      });
      m.frustumCulled = false;
      m.castShadow = true;
      return this.add(m);
    };
    const scatter = (n, ok) => {
      const L = [];
      let g = 0;
      while (L.length < n && g++ < n * 30) {
        const b = LAND[map][R(LAND[map].length) | 0],
          a = R(6.28),
          r = Math.sqrt(R()) * b[2] * 1.05,
          x = b[0] + Math.cos(a) * r,
          z = b[1] + Math.sin(a) * r,
          y = height(map, x, z);
        if (ok(x, y, z, Math.abs(height(map, x + 3, z) - y) + Math.abs(height(map, x, z + 3) - y)))
          L.push([x, y - 0.3, z]);
      }
      return L;
    };
    if (map === 'tropic') {
      const L = scatter(620, (x, y, z, s) => y > 1.8 && y < 26 && s < 3.2);
      L.forEach((p) => p.push(R(1.25, 0.7), R(6.28), R(0.14, -0.14), R(0.14, -0.14)));
      const [tr, fr] = palm();
      inst(tr, this.mat(3, { vc: 1, sway: 1 }), L);
      inst(fr, this.mat(3, { vc: 1, sway: 1, side: THREE.DoubleSide }), L);
      const K = scatter(260, (x, y, z, s) => y > 3.5 && s < 4);
      K.forEach((p) => p.push(R(3.4, 1.3), R(6)));
      const bg = new THREE.IcosahedronGeometry(1, 2);
      rough(bg, 0.5);
      tint(bg, 0.06, 0.13, 0.03);
      inst(bg, this.mat(3, { vc: 1 }), K);
      const S = scatter(90, (x, y) => y > -1.5 && y < 2.5);
      S.forEach((p) => p.push(R(3, 0.7), R(6), R(6)));
      const sg = new THREE.IcosahedronGeometry(1, 2);
      rough(sg, 0.6);
      tint(sg, 0.2, 0.17, 0.14);
      inst(sg, this.mat(3, { vc: 1 }), S);
    }
    if (map === 'fjord') {
      const L = scatter(1500, (x, y, z, s) => y > 5 && y < 105 && s < 6.5);
      L.forEach((p) => p.push(R(1.5, 0.75), R(6)));
      inst(pine(), this.mat(3, { vc: 1 }), L);
      const S = scatter(110, (x, y) => y > -3 && y < 5);
      S.forEach((p) => p.push(R(6, 1.4), R(6), R(6)));
      const sg = new THREE.IcosahedronGeometry(1, 2);
      rough(sg, 0.6);
      tint(sg, 0.13, 0.13, 0.14);
      inst(sg, this.mat(3, { vc: 1 }), S);
      this.light(-222, -625);
    }
    if (map === 'arctic') {
      for (let i = 0; i < 24; i++) {
        const near = i < 9,
          sg = i % 2 ? 1 : -1,
          x = near ? sg * R(330, 185) : sg * R(1100, 300),
          z = near ? R(330, -380) : R(500, -1100),
          s = near ? R(34, 15) : R(80, 28);
        const g = new THREE.IcosahedronGeometry(1, 5),
          p = g.attributes.position,
          pl = Array.from({ length: 7 }, () => [
            new THREE.Vector3(R(1, -1), R(0.6, -0.15), R(1, -1)).normalize(),
            R(0.92, 0.55),
          ]),
          v = new THREE.Vector3(),
          o = R(90);
        for (let k = 0; k < p.count; k++) {
          v.fromBufferAttribute(p, k);
          for (const [n, dd] of pl) {
            const e = v.dot(n) - dd;
            if (e > 0) v.addScaledVector(n, -e * 0.94);
          }
          const q = 1 + (fbm(v.x * 2 + o, v.z * 2 + v.y * 1.7 + o, 4) - 0.45) * 0.42;
          v.multiplyScalar(q);
          p.setXYZ(k, v.x * s * 1.25, v.y * s * R(1.0001, 1) * 0.95 + s * 0.12, v.z * s);
        }
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, this.mat(2, { flat: 1 }));
        m.position.set(x, 0, z);
        m.rotation.y = R(6);
        m.castShadow = true;
        this.add(m);
      }
      const L = [];
      while (L.length < 230) {
        const x = R(420, -420),
          z = R(430, -560);
        if (Math.abs(x) < 112 && Math.abs(Math.abs(z) - 165) < 112) continue;
        L.push([x, 0, z, R() < 0.15 ? R(11, 6) : R(5, 1.2), R(6)]);
      }
      const g = new THREE.CylinderGeometry(1, 1.12, 0.34, 9, 1);
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const a = Math.atan2(p.getZ(k), p.getX(k)),
          q = 0.72 + 0.45 * hs(Math.round(a * 3), 2);
        p.setX(k, p.getX(k) * q);
        p.setZ(k, p.getZ(k) * q);
      }
      g.computeVertexNormals();
      this.floes = { m: inst(g, this.mat(2, { flat: 1 }), L), L };
    }
    if (map === 'oil')
      for (const [x, z, s, r] of [
        [-235, -40, 1, 0.4],
        [255, -190, 1.1, 2.2],
        [-300, -330, 1.15, 1.2],
        [330, 130, 1, 3.6],
        [-520, 170, 1.2, 0.2],
        [120, -620, 1.2, 2.8],
      ]) {
        await tick();
        const g = rig();
        g.scale.setScalar(s);
        g.position.set(x, 0, z);
        g.rotation.y = r;
        this.add(g);
        g.updateMatrixWorld();
        if (this.flares.length < 3) this.flares.push(new THREE.Vector3(33, 53, 0).applyMatrix4(g.matrixWorld));
      }
  }
  light(x, z) {
    const y = Math.max(0, height('fjord', x, z)),
      b = new B();
    b.cyl('steel', '#e9e6dc', 2.6, 3.6, 22, 0, 11, 0, 0, 0, 0, 26);
    for (const k of [4, 12]) b.cyl('steel', '#a3261b', 3.45 - k * 0.045, 3.62 - k * 0.045, 4, 0, k + 2, 0, 0, 0, 0, 26);
    b.cyl('dark', '#333', 3.6, 3.6, 0.4, 0, 22.2, 0, 0, 0, 0, 22);
    b.cyl('glass', '#fff', 1.7, 1.7, 2.6, 0, 23.7, 0, 0, 0, 0, 16);
    b.cyl('steel', '#a3261b', 0.3, 2.2, 1.7, 0, 25.9, 0, 0, 0, 0, 18);
    b.box('steel', '#d9d5c8', 8, 4, 6, 7, 2, 3);
    const mt = materials(0).M;
    mt.inv.value.identity();
    const g = b.mesh(mt);
    g.position.set(x, y - 1, z);
    g.scale.setScalar(1.35);
    this.add(g);
    const c = new THREE.CylinderGeometry(26, 1.2, 360, 24, 1, true);
    c.translate(0, 180, 0);
    c.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(
      c,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { k: { value: 1 } },
        vertexShader:
          'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          'varying vec3 p;uniform float k;void main(){float z=clamp(p.z/360.,0.,1.);gl_FragColor=vec4(vec3(1.,.86,.55)*k*pow(1.-z,2.2)*.16,1.);}',
      }),
    );
    m.position.set(x, y + 31, z);
    m.material.uniforms.k.value = this.W.night ? 1.4 : this.W.rain || this.W.fog ? 0.55 : 0.07;
    this.beam = m;
    this.add(m);
  }
  step(dt, T) {
    if (!this.g) return;
    if (this.beam) this.beam.rotation.set(0.03, T * 0.55, 0, 'YXZ');
    for (const f of this.flares) this.fx.fire(f.x, f.y, f.z, 1.5, dt, 0.55);
    if (this.floes) {
      const M = (this.M ??= new THREE.Matrix4()),
        q = (this.q ??= new THREE.Quaternion()),
        e = (this.e ??= new THREE.Euler()),
        p = (this.p ??= new THREE.Vector3()),
        s = (this.sv ??= new THREE.Vector3()),
        L = this.floes.L;
      this.fi = ((this.fi || 0) + 1) % 2;
      for (let i = this.fi; i < L.length; i += 2) {
        const a = L[i],
          o = this.oc.slope(a[0], a[2]);
        M.compose(
          p.set(a[0], this.oc.height(a[0], a[2]) + 0.05, a[2]),
          q.setFromEuler(e.set(o[1] * 0.7, a[4], -o[0] * 0.7)),
          s.set(a[3], 1.5 + a[3] * 0.12, a[3]),
        );
        this.floes.m.setMatrixAt(i, M);
      }
      this.floes.m.instanceMatrix.needsUpdate = true;
    }
  }
}
function rough(g, k) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      q = 1 + (fbm(x * 2.2 + y * 3 + 9, z * 2.2 + 4, 3) - 0.44) * k * 1.6;
    p.setXYZ(i, x * q, y * q * 0.75, z * q);
  }
  g.computeVertexNormals();
}
function tint(g, r, b, c) {
  const n = g.attributes.position.count,
    a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([r, b, c], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
function join(L) {
  const P = [],
    N = [],
    C = [];
  for (let [g, c] of L) {
    if (g.index) g = g.toNonIndexed();
    g.computeVertexNormals();
    P.push(...g.attributes.position.array);
    N.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) C.push(...c);
  }
  const g = new THREE.BufferGeometry();
  for (const [k, a] of [
    ['position', P],
    ['normal', N],
    ['color', C],
  ])
    g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
  return g;
}
function palm() {
  const H = 9,
    cv = (t) => [Math.pow(t, 2) * 1.9, t * H, 0],
    T = [];
  for (let i = 0; i < 8; i++) {
    const a = cv(i / 8),
      b = cv((i + 1) / 8),
      d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], 0),
      g = new THREE.CylinderGeometry(0.15 + 0.09 * (1 - (i + 1) / 8), 0.19 + 0.1 * (1 - i / 8), d.length() * 1.04, 7);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
    T.push([g, i % 2 ? [0.2, 0.14, 0.09] : [0.27, 0.2, 0.13]]);
  }
  const top = cv(1),
    F = [];
  for (let k = 0; k < 13; k++) {
    const a = (k / 13) * 6.283 + (k % 2) * 0.2,
      up = k % 3 === 0 ? 0.75 : k % 3 === 1 ? 0.32 : -0.05,
      L = 3.9,
      P = [],
      I = [],
      n = 9;
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        r = L * t * (1 - 0.12 * t),
        y = up * L * t * 1.2 - t * t * L * 0.95,
        w = 0.62 * Math.sin(Math.min(1, t * 1.15 + 0.06) * Math.PI) ** 0.7 + 0.03,
        c = Math.cos(a),
        s = Math.sin(a);
      P.push(r * c - w * s, y - w * 0.45, r * s + w * c, r * c, y, r * s, r * c + w * s, y - w * 0.45, r * s - w * c);
      if (i < n) {
        const b = i * 3;
        I.push(b, b + 3, b + 1, b + 1, b + 3, b + 4, b + 1, b + 4, b + 2, b + 2, b + 4, b + 5);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(I);
    g.translate(...top);
    F.push([g, k % 2 ? [0.07, 0.17, 0.035] : [0.11, 0.22, 0.05]]);
  }
  for (let k = 0; k < 4; k++) {
    const g = new THREE.SphereGeometry(0.2, 7, 6);
    g.translate(top[0] + Math.cos(k * 1.6) * 0.28, top[1] - 0.25, Math.sin(k * 1.6) * 0.28);
    T.push([g, [0.16, 0.1, 0.05]]);
  }
  return [join(T), join(F)];
}
function pine() {
  const L = [[new THREE.CylinderGeometry(0.18, 0.3, 2, 6).translate(0, 1, 0), [0.1, 0.065, 0.045]]];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.ConeGeometry(2.5 - i * 0.42, 3.1, 9);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++)
      if (p.getY(k) < 0) {
        const a = Math.atan2(p.getZ(k), p.getX(k)),
          q = 0.8 + 0.4 * hs(Math.round(a * 4), i);
        p.setXYZ(k, p.getX(k) * q, p.getY(k) - 0.35 * hs(k, i), p.getZ(k) * q);
      }
    g.translate(0, 3 + i * 1.75, 0);
    L.push([g, i % 2 ? [0.022, 0.05, 0.026] : [0.03, 0.065, 0.032]]);
  }
  return join(L);
}
function rig() {
  const b = new B(),
    Y = '#c9971f',
    G = '#8d9296',
    O = '#b5532a';
  for (const x of [-14, 14])
    for (const z of [-14, 14]) {
      b.cyl('steel', Y, 1.3, 1.5, 46, x, 3, z, 0, 0, 0, 18);
      for (const y of [4, 14]) {
        b.rod('steel', Y, 0.35, [x, y, z], [-x, y + 10, z], 7);
        b.rod('steel', Y, 0.35, [x, y, z], [x, y + 10, -z], 7);
      }
    }
  for (const y of [4, 14, 24])
    for (const s of [-14, 14]) {
      b.rod('steel', Y, 0.4, [-14, y, s], [14, y, s], 7);
      b.rod('steel', Y, 0.4, [s, y, -14], [s, y, 14], 7);
    }
  b.box('steel', G, 38, 2, 34, 0, 26, 0);
  b.box('deck', '#999', 38, 0.3, 34, 0, 27.1, 0, 0, 0);
  b.box('steel', G, 34, 0.8, 30, 0, 33, -1);
  for (const x of [-17, 17]) for (const z of [-14, 13]) b.cyl('steel', Y, 0.4, 0.4, 6, x, 30, z);
  for (let i = 0; i < 15; i++) {
    const x = -15 + (i % 5) * 6.4,
      z = -11 + ((i / 5) | 0) * 9,
      k = (i * 7) % 4;
    if (Math.abs(x) < 5 && Math.abs(z) < 7) continue;
    k === 0
      ? b.cyl('steel', '#d8d4c8', 1.6, 1.6, 4.6, x, 29.5, z, 0, 0, 0, 18)
      : k === 1
        ? b.cyl('steel', O, 1.3, 1.3, 5.4, x, 28.8, z, 0, Math.PI / 2, 0, 16)
        : b.box('steel', k === 2 ? '#d8d4c8' : O, 4.6, 3.6, 3.6, x, 29, z);
  }
  b.box('steel', '#dedad0', 12, 8, 9, -11, 37.4, 9.5);
  for (let f = 0; f < 3; f++)
    for (let i = 0; i < 7; i++) {
      b.box('glass', '#fff', 1, 1, 0.1, -15.8 + i * 1.6, 35 + f * 2.4, 14.05, 0, 0);
      b.box('glass', '#fff', 0.1, 1, 1, -17.05, 35 + f * 2.4, 6 + i * 1.1, 0, 0);
    }
  b.cyl('steel', '#5c7a4a', 8, 8, 0.6, -13, 42.4, 11, 0, 0, 0, 26);
  b.cyl('steel', '#e9e6dc', 4, 4, 0.05, -13, 42.75, 11, 0, 0, 0, 26);
  const D = (y0, y1, w0, w1) => {
    for (const [sx, sz] of [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ])
      b.rod('steel', O, 0.28, [sx * w0, y0, sz * w0], [sx * w1, y1, sz * w1], 6);
  };
  D(33.4, 66, 4.6, 1.1);
  for (let i = 0; i < 9; i++) {
    const t = i / 9,
      u = (i + 1) / 9,
      w = 4.6 - 3.5 * t,
      v = 4.6 - 3.5 * u,
      y = 33.4 + 32.6 * t,
      e = 33.4 + 32.6 * u;
    for (const s of [1, -1]) {
      b.rod('steel', O, 0.13, [-w, y, s * w], [v, e, s * v], 4);
      b.rod('steel', O, 0.13, [w, y, s * w], [-v, e, s * v], 4);
      b.rod('steel', O, 0.13, [s * w, y, -w], [s * v, e, v], 4);
      b.rod('steel', O, 0.13, [s * w, y, w], [s * v, e, -v], 4);
      b.rod('steel', O, 0.15, [-w, y, s * w], [w, y, s * w], 4);
      b.rod('steel', O, 0.15, [s * w, y, -w], [s * w, y, w], 4);
    }
  }
  b.box('steel', G, 3, 2, 3, 0, 67, 0);
  b.cyl('steel', Y, 1.1, 1.3, 9, 13, 37.5, -11, 0, 0, 0, 14);
  b.box('steel', Y, 3, 3, 3.4, 13, 43, -11);
  b.rod('steel', Y, 0.4, [13, 43, -9], [4, 58, 14], 6);
  b.rod('dark', '#333', 0.07, [4, 58, 14], [4, 36, 14], 4);
  for (const q of [-0.8, 0.8]) {
    b.rod('steel', G, 0.22, [18, 28, q], [33, 51, q * 0.3], 5);
  }
  for (let i = 0; i < 8; i++) {
    const t = i / 8;
    b.rod('steel', G, 0.12, [18 + 15 * t, 28 + 23 * t, -0.8], [18 + 15 * (t + 0.12), 28 + 23 * (t + 0.12), 0.8], 4);
  }
  b.cyl('dark', '#333', 0.7, 0.4, 2.4, 33, 51.5, 0);
  for (let i = 0; i < 34; i++) {
    const x = -18 + i * 1.1;
    for (const z of [-16.8, 16.8]) b.rod('dark', '#bbb', 0.05, [x, 27.2, z], [x, 28.5, z], 3);
  }
  for (const z of [-16.8, 16.8])
    for (const y of [27.9, 28.5]) b.rod('dark', '#bbb', 0.04, [-18, y, z], [18.5, y, z], 3);
  const mt = materials(0).M;
  mt.inv.value.identity();
  return b.mesh(mt);
}
