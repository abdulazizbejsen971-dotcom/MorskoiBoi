// Корабли собираются из сотен деталей: корпус по обводам, башни, надстройки, леера, мачты.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
let tex;
export const setTex = (t) => (tex = t),
  getTex = () => tex;
const GS = { steel: '9.3', deck: '4.1', dark: '4.7', cloth: '1.7' };
export const lamp = { value: 1 };
const SC = { steel: 7, deck: 3.2, dark: 3, cloth: 1.2, glass: 1 };
export const TEAM = [
  { a: [0.6, 0.65, 0.68], b: [0.07, 0.13, 0.22], c: [0.3, 0.46, 0.56] },
  { a: [0.56, 0.5, 0.42], b: [0.2, 0.045, 0.035], c: [0.6, 0.33, 0.12] },
];
export class B {
  constructor() {
    this.b = {};
  }
  add(g, key, col, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    const o = (this.b[key] ??= { p: [], n: [], u: [], c: [] });
    if (g.index) g = g.toNonIndexed();
    const P = g.attributes.position,
      Q = g.attributes.normal,
      sc = SC[key],
      M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z),
      v = new THREE.Vector3(),
      n = new THREE.Vector3(),
      C = new THREE.Color(col);
    for (let i = 0; i < P.count; i += 3) {
      let ax = 0,
        ay = 0,
        az = 0;
      const V = [];
      for (let j = 0; j < 3; j++) {
        v.fromBufferAttribute(P, i + j).applyMatrix4(M);
        n.fromBufferAttribute(Q, i + j).transformDirection(M);
        ax += Math.abs(n.x);
        ay += Math.abs(n.y);
        az += Math.abs(n.z);
        V.push([v.x, v.y, v.z, n.x, n.y, n.z]);
      }
      for (const a of V) {
        o.p.push(a[0], a[1], a[2]);
        o.n.push(a[3], a[4], a[5]);
        o.c.push(C.r, C.g, C.b);
        const w = ay > ax && ay > az ? [a[0], a[2]] : ax > az ? [a[2], a[1]] : [a[0], a[1]];
        o.u.push(w[0] / sc, w[1] / sc);
      }
    }
    return this;
  }
  box(k, c, w, h, d, x, y, z, ry = 0, r = 0.06, rx = 0, rz = 0) {
    return this.add(
      r ? new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.1, h / 2.1, d / 2.1)) : new THREE.BoxGeometry(w, h, d),
      k,
      c,
      x,
      y,
      z,
      ry,
      rx,
      rz,
    );
  }
  cyl(k, c, a, b, h, x, y, z, ry = 0, rx = 0, rz = 0, s = 14) {
    return this.add(new THREE.CylinderGeometry(a, b, h, s), k, c, x, y, z, ry, rx, rz);
  }
  rod(k, c, r, A, Z, s = 5) {
    const a = new THREE.Vector3(...A),
      z = new THREE.Vector3(...Z),
      d = z.clone().sub(a),
      L = d.length(),
      g = new THREE.CylinderGeometry(r, r, L, s);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const m = a.add(z).multiplyScalar(0.5);
    return this.add(g, k, c, m.x, m.y, m.z);
  }
  mesh(mats) {
    const G = new THREE.Group();
    for (const [k, o] of Object.entries(this.b)) {
      const g = new THREE.BufferGeometry();
      for (const [n, a, s] of [
        ['position', o.p, 3],
        ['normal', o.n, 3],
        ['uv', o.u, 2],
        ['color', o.c, 3],
      ])
        g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
      const m = new THREE.Mesh(g, mats[k]);
      m.castShadow = m.receiveShadow = true;
      G.add(m);
    }
    return G;
  }
}
// ---------- Один корабль = одна сетка на материал ----------
// Башни, стволы и антенны остаются отдельными узлами и крутятся как раньше, но рисуются вместе с корпусом:
// каждая вершина помнит номер своего узла (как кости у персонажа).
export const tick = { n: 0 }; // номер кадра: матрицы узлов считаем один раз на кадр, а не на каждый проход
const cache = {}; // у одинаковых кораблей общая геометрия
function collect(G, mats) {
  const parts = [],
    by = new Map();
  G.traverse((o) => {
    if (!o.isMesh || !mats.includes(o.material)) return;
    const node = o.parent === G ? G : o.parent.parent === null ? G : o.parent.parent;
    if (!parts.includes(node)) parts.push(node);
    if (!by.has(o.material)) by.set(o.material, []);
    by.get(o.material).push([o, parts.indexOf(node)]);
  });
  return { parts, by };
}
function mergeGeo(list) {
  const n = list.reduce((a, [o]) => a + o.geometry.attributes.position.count, 0),
    g = new THREE.BufferGeometry(),
    ix = new Uint8Array(n * 4),
    w = new Uint8Array(n * 4);
  for (const [k, s] of [
    ['position', 3],
    ['normal', 3],
    ['uv', 2],
    ['color', 3],
  ]) {
    const a = new Float32Array(n * s);
    let i = 0;
    for (const [o] of list) {
      a.set(o.geometry.attributes[k].array, i);
      i += o.geometry.attributes[k].array.length;
    }
    g.setAttribute(k, new THREE.BufferAttribute(a, s));
  }
  let i = 0;
  for (const [o, b] of list)
    for (let j = o.geometry.attributes.position.count; j--; i += 4) {
      ix[i] = b;
      w[i] = 255;
    }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(ix, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4, true));
  return g;
}
function bind(G, nodes, geos, mats, ball) {
  const one = new THREE.Matrix4(),
    sk = new THREE.Skeleton(
      nodes,
      nodes.map(() => one),
    ),
    up = sk.update;
  let last = -1;
  sk.update = function () {
    if (last === tick.n) return;
    last = tick.n;
    up.call(this);
  };
  for (const [k, g] of Object.entries(geos)) {
    const m = new THREE.SkinnedMesh(g, mats[k]);
    m.bind(sk, one);
    m.boundingSphere = ball;
    m.castShadow = m.receiveShadow = true;
    m.layers.enable(2);
    G.add(m);
  }
  return sk;
}
const place = (a, b) => {
  a.position.copy(b.position);
  a.quaternion.copy(b.quaternion);
  a.scale.copy(b.scale);
  return a;
};
export function materials(team) {
  const t = TEAM[team],
    cut = { value: new THREE.Vector2(0, 0) },
    burn = { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, -99, 0, 0)) },
    uT = { value: 0 },
    M = {};
  for (const k of ['steel', 'deck', 'dark', 'cloth']) {
    const m = new THREE.MeshStandardMaterial({
      map: tex[k].a,
      normalMap: tex[k].n,
      vertexColors: true,
      metalness: k === 'dark' ? 0.5 : k === 'steel' ? 0.15 : 0,
      roughness: 1,
    });
    m.normalScale.setScalar(k === 'steel' ? 0.75 : 0.9);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        gA: { value: tex.grain.a },
        gN: { value: tex.grain.n },
        burn,
        uT,
        cut,
        cA: { value: new THREE.Vector3(...t.a) },
        cB: { value: new THREE.Vector3(...t.b) },
        cC: { value: new THREE.Vector3(...t.c) },
      });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 lp;varying vec3 wp;uniform mat4 shipInv;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nwp=(modelMatrix*vec4(transformed,1.)).xyz;lp=(shipInv*vec4(wp,1.)).xyz;',
        );
      s.uniforms.shipInv = M.inv;
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
       varying vec3 lp;varying vec3 wp;uniform sampler2D gA,gN;uniform vec4 burn[4];uniform float uT;uniform vec2 cut;uniform vec3 cA,cB,cC;float bh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}float bn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);float r=0.;for(int k=0;k<8;k++){vec3 o=vec3(k&1,(k>>1)&1,k>>2);vec3 m=mix(1.-f,f,o);r+=bh(i+o)*m.x*m.y*m.z;}return r;}`,
        )
        .replace(
          '#include <map_fragment>',
          `float jag=0.;if(abs(cut.y)>.5){jag=(lp.z-cut.x+(bn(vec3(lp.xy*.9,3.))-.5)*3.2+(bn(vec3(lp.xy*3.3,9.))-.5)*1.1)*cut.y;if(jag<0.)discard;}vec4 tx=texture2D(map,vMapUv);vec4 ga=texture2D(gA,vMapUv*${GS[k]});tx.rgb*=mix(1.,ga.r*2.,.38);tx.a=clamp(tx.a+(ga.a-.5)*.45,.06,1.);diffuseColor.rgb*=tx.rgb*tx.rgb;float wet=smoothstep(1.3,.1,wp.y);
       ${
         k === 'steel'
           ? `{vec3 p=lp;float side=p.x>0.?1.:-1.;float bl=floor((p.z+p.y*.55*side+3.)/8.5);float an=mod(bl,3.)<1.?.9:mod(bl,3.)<2.?-1.25:.25;float s=(p.z+p.y*an*2.)/(3.3+mod(bl,2.)*1.6);float w=fwidth(s)*1.;float st=smoothstep(-w,w,abs(fract(s)-.5)-.25);vec3 c=mix(cA,mod(bl,2.)<1.?cB:cC,st);
        float hullv=step(wp.y,1e3);if(vColor.r>.97)diffuseColor.rgb=tx.rgb*tx.rgb*1.25*c;
        if(vColor.r>.97){float wl=smoothstep(.62,.5,p.y);diffuseColor.rgb=mix(diffuseColor.rgb,tx.rgb*vec3(.03),wl);diffuseColor.rgb=mix(diffuseColor.rgb,tx.rgb*tx.rgb*vec3(.42,.07,.045),smoothstep(-.02,-.14,p.y));float sl=smoothstep(2.1,.55,p.y+(texture2D(gA,vec2(p.z*.05,p.y*.02)).g-.5)*3.2);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.55,.6,.5)+vec3(.012,.016,.008),sl*.6);}}`
           : ''
       }
       float ch=0.,glw=0.;for(int i=0;i<4;i++)if(burn[i].w>0.){float d=distance(lp,burn[i].xyz)/burn[i].w+(bn(lp*1.1)-.5)*.7;ch=max(ch,smoothstep(1.05,.55,d));glw=max(glw,smoothstep(.62,.2,d)*smoothstep(.45,.75,bn(lp*2.6+vec3(0.,-uT*.25,0.))));}
       if(abs(cut.y)>.5){ch=max(ch,smoothstep(3.4,.3,jag));glw=max(glw,smoothstep(1.3,0.,jag)*smoothstep(.35,.7,bn(lp*2.2+uT*.2)));if(!gl_FrontFacing){ch=max(ch,.8);glw=max(glw,.35*smoothstep(7.,0.,jag)*bn(lp*1.7-vec3(0.,uT*.4,0.)));}}diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.011,.01),ch*.95);diffuseColor.rgb*=1.-wet*.35;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor=mix(clamp(roughness*tx.a,.08,1.),.12,wet*.75);roughnessFactor=mix(roughnessFactor,.95,ch);',
        )
        .replace(
          '#include <normal_fragment_maps>',
          THREE.ShaderChunk.normal_fragment_maps.replace(
            'mapN.xy *= normalScale;',
            `mapN.xy=mapN.xy*normalScale+(texture2D(gN,vNormalMapUv*${GS[k]}).xy*2.-1.)*.42;`,
          ),
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(3.4,.75,.1)*glw*(.7+.3*sin(uT*9.+lp.z));',
        );
    };
    m.customProgramCacheKey = () => 'ship' + k;
    m.name = k;
    M[k] = m;
  }
  M.inv = { value: new THREE.Matrix4() };
  M.glass = new THREE.MeshStandardMaterial({
    color: 0x0c1418,
    roughness: 0.08,
    metalness: 0.4,
    emissive: new THREE.Color(1, 0.62, 0.25),
    emissiveIntensity: 0.9,
  });
  M.glass.onBeforeCompile = (s) => {
    s.uniforms.cut = cut;
    s.uniforms.lamp = lamp;
    s.uniforms.shipInv = M.inv;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float lz;uniform mat4 shipInv;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nlz=(shipInv*modelMatrix*vec4(transformed,1.)).z;',
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float lz;uniform vec2 cut;uniform float lamp;')
      .replace(
        '#include <emissivemap_fragment>',
        '{float q=fract(sin(floor(lz*1.61+.5)*12.98)*43758.5);totalEmissiveRadiance*=lamp*(q>.42?.7+q*.6:.05);}',
      )
      .replace('#include <map_fragment>', 'if(abs(cut.y)>.5&&(lz-cut.x)*cut.y<0.)discard;');
  };
  M.glass.name = 'glass';
  M.glass.customProgramCacheKey = () => 'shipglass';
  return { M, burn, uT, cut };
}
const smooth = (a, b, x) => {
  x = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
function hullGeo(b, { L, W, D, F, rake = 0.12, flare = 0.35, stern = 0.72, fine = 2.1 }) {
  const NS = 56,
    NV = 16,
    P = [];
  const half = (t) => {
      let r = 1;
      if (t > 0.5) r = 1 - Math.pow((t - 0.5) / 0.5, fine);
      else r = stern + (1 - stern) * Math.sqrt(Math.max(0, 1 - Math.pow(1 - t / 0.5, 2)));
      return ((Math.max(0.004, r) * W) / 2) * (t < 0.03 ? 0.55 + 0.45 * Math.sqrt(t / 0.03) : 1);
    },
    deckY = (t) => F * (1 + 0.6 * Math.pow(smooth(0.55, 1, t), 1.6) + 0.06 * smooth(0.3, 0, t));
  for (let i = 0; i <= NS; i++) {
    const t = i / NS,
      row = [];
    for (let j = 0; j <= NV; j++) {
      const s = j / NV,
        yd = deckY(t),
        y = -D + (yd + D) * s;
      const under = y < 0 ? Math.pow(Math.max(0, 1 - Math.pow(-y / D, 2.6)), 0.5) : 1;
      const bow = smooth(0.55, 1, t);
      let w = half(t) * under;
      if (y > 0) w *= 1 - bow * flare * (1 - y / yd);
      w *= y < 0 ? 1 - bow * flare : 1;
      const z =
        (t - 0.5) * L * (1 - rake * 0.5) +
        bow * bow * rake * L * ((0.5 * (y + D)) / (yd + D) + 0.12) -
        (1 - smooth(0, 0.12, t)) * Math.max(0, -y) * 0.55 * -1;
      row.push([w, y, z]);
    }
    P.push(row);
  }
  const g = new THREE.BufferGeometry(),
    v = [],
    ix = [];
  for (const sd of [1, -1]) {
    const o = v.length / 3;
    for (const r of P) for (const q of r) v.push(q[0] * sd, q[1], q[2]);
    for (let i = 0; i < NS; i++)
      for (let j = 0; j < NV; j++) {
        const a = o + i * (NV + 1) + j,
          c = a + NV + 1;
        sd > 0 ? ix.push(a, a + 1, c, a + 1, c + 1, c) : ix.push(a, c, a + 1, a + 1, c, c + 1);
      }
  }
  const o = v.length / 3;
  for (let j = 0; j <= NV; j++) for (const s of [1, -1]) v.push(P[0][j][0] * s, P[0][j][1], P[0][j][2]);
  for (let j = 0; j < NV; j++) {
    const a = o + j * 2;
    ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  b.add(g, 'steel', '#fff');
  const dg = new THREE.BufferGeometry(),
    dv = [],
    dx = [];
  P.forEach((r, i) => {
    const q = r[NV];
    dv.push(q[0] * 0.985, q[1] - 0.12, q[2], -q[0] * 0.985, q[1] - 0.12, q[2]);
    if (i < NS) {
      const a = i * 2;
      dx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  dg.setAttribute('position', new THREE.Float32BufferAttribute(dv, 3));
  dg.setIndex(dx);
  dg.computeVertexNormals();
  if (dg.attributes.normal.getY(4) < 0) {
    for (let i = 0; i < dx.length; i += 3) [dx[i], dx[i + 1]] = [dx[i + 1], dx[i]];
    dg.setIndex(dx);
    dg.computeVertexNormals();
  }
  b.add(dg, 'deck', '#fff');
  // леера и привальный брус
  const e = P.map((r) => r[NV]);
  for (const s of [1, -1])
    for (let i = 1; i < NS - 1; i++) {
      const a = e[i],
        c = e[i + 1];
      b.rod('steel', '#777', 0.07, [a[0] * s, a[1], a[2]], [c[0] * s, c[1], c[2]], 4);
      if (i % 2) b.rod('dark', '#bbb', 0.022, [a[0] * s * 0.97, a[1], a[2]], [a[0] * s * 0.97, a[1] + 0.85, a[2]], 4);
      for (const h of [0.45, 0.85])
        b.rod('dark', '#bbb', 0.013, [a[0] * s * 0.97, a[1] + h, a[2]], [c[0] * s * 0.97, c[1] + h, c[2]], 3);
    }
  for (let i = 6; i < NS - 7; i += 1)
    for (const s of [1, -1]) {
      const q = P[i][NV - 4],
        n = P[i][NV - 5];
      b.add(
        new THREE.CylinderGeometry(0.13, 0.13, 0.06, 10),
        'glass',
        '#fff',
        (q[0] + 0.01) * s,
        q[1],
        q[2],
        0,
        0,
        Math.PI / 2,
      );
    }
  return {
    deckY: (z) => {
      const t = Math.max(0, Math.min(1, z / L + 0.5));
      return deckY(t) - 0.12;
    },
    half: (z) => half(Math.max(0, Math.min(1, z / L + 0.5))),
  };
}
function turret(mats, s, n, col = '#fff') {
  const g = new THREE.Group(),
    b = new B();
  const sh = new THREE.Shape(
      [
        [-1.5, 0],
        [1.35, 0],
        [1.75, 0.35],
        [1.15, 1.15],
        [-1.5, 1.3],
      ].map((p) => new THREE.Vector2(...p)),
    ),
    w = n > 2 ? 2.7 : n > 1 ? 2.1 : 1.5;
  const e = new THREE.ExtrudeGeometry(sh, {
    depth: w,
    bevelEnabled: true,
    bevelSize: 0.07,
    bevelThickness: 0.07,
    bevelSegments: 1,
  });
  e.translate(0, 0, -w / 2);
  e.rotateY(-Math.PI / 2);
  b.add(e, 'steel', col, 0, 0.1, 0);
  b.cyl('steel', '#888', 1.25, 1.3, 0.5, 0, -0.12, 0, 0, 0, 0, 26);
  for (const q of [-1, 1])
    (b.box('steel', '#999', 0.55, 0.28, 0.3, q * (w / 2 + 0.18), 0.95, -0.9),
      b.box('dark', '#222', 0.12, 0.16, 0.2, q * (w / 2 + 0.42), 0.95, -0.75));
  b.box('steel', '#8a8a8a', 0.4, 0.2, 0.5, 0.3, 1.42, -0.8);
  b.rod('dark', '#aaa', 0.02, [-w / 2, 0.3, -1.62], [-w / 2, 1.4, -1.62]);
  for (let i = 0; i < 3; i++) b.box('dark', '#666', 0.35, 0.04, 0.04, -w / 3, 0.35 + i * 0.28, -1.6, 0, 0);
  const m = b.mesh(mats);
  g.add(m);
  const br = [];
  for (let i = 0; i < n; i++) {
    const k = new B(),
      x = (i - (n - 1) / 2) * (w / (n + 0.25));
    k.cyl('cloth', '#9a9484', 0.3, 0.24, 0.55, 0, 0, 0.15, 0, Math.PI / 2);
    k.cyl('steel', '#8d9296', 0.11, 0.17, 2.5, 0, 0, 1.5, 0, Math.PI / 2);
    k.cyl('steel', '#8d9296', 0.085, 0.105, 1.8, 0, 0, 3.5, 0, Math.PI / 2);
    k.cyl('dark', '#333', 0.13, 0.12, 0.3, 0, 0, 4.35, 0, Math.PI / 2);
    k.cyl('dark', '#000', 0.07, 0.07, 0.02, 0, 0, 4.51, 0, Math.PI / 2);
    const q = new THREE.Group();
    q.add(k.mesh(mats));
    q.position.set(x, 0.62, 1.05);
    q.rotation.x = -0.06;
    g.add(q);
    br.push(q);
  }
  g.scale.setScalar(s);
  g.userData = { br, s };
  return g;
}
const wins = (b, w, d, x, y, z, h = 0.34) => {
  for (const [l, a, X, Z] of [
    [w, 0, x, z + d / 2],
    [w, Math.PI, x, z - d / 2],
    [d, Math.PI / 2, x + w / 2, z],
    [d, -Math.PI / 2, x - w / 2, z],
  ]) {
    const n = Math.max(1, Math.round(l / 0.62));
    for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * 0.6;
      b.box('glass', '#fff', 0.42, h, 0.05, X + Math.cos(a) * u, y, Z - Math.sin(a) * u, a, 0);
    }
  }
};
const aa = (b, x, y, z, s = 1, r = 0) => {
  b.cyl('steel', '#8b9094', 0.62 * s, 0.62 * s, 0.5 * s, x, y + 0.2 * s, z, 0, 0, 0, 14);
  b.cyl('dark', '#444', 0.16 * s, 0.2 * s, 0.6 * s, x, y + 0.4 * s, z);
  for (const q of [-0.12, 0.12])
    b.cyl(
      'dark',
      '#333',
      0.03 * s,
      0.045 * s,
      1.5 * s,
      x + Math.cos(r) * q + Math.sin(r) * 0.5 * s,
      y + 1.05 * s,
      z - Math.sin(r) * q + Math.cos(r) * 0.5 * s,
      r,
      1.05,
      0,
      7,
    );
};
const boat = (b, x, y, z, s) => {
  const g = new THREE.SphereGeometry(1, 14, 8, 0, 6.29, Math.PI / 2, Math.PI / 2);
  g.scale(0.55 * s, 0.55 * s, 1.7 * s);
  b.add(g, 'cloth', '#d8d2c0', x, y, z);
  const c = new THREE.SphereGeometry(1, 14, 6, 0, 6.29, 0, Math.PI / 2);
  c.scale(0.56 * s, 0.2 * s, 1.7 * s);
  b.add(c, 'cloth', '#7d8a80', x, y, z);
  for (const q of [-1, 1]) b.rod('steel', '#999', 0.05, [x, y - 0.6 * s, z + q * s], [x * 1.0, y + 1 * s, z + q * s]);
};
const funnel = (b, x, y, z, w, d, h, rk = 0.12) => {
  const g = new THREE.CylinderGeometry(1, 1.08, h, 26, 1);
  g.scale(w / 2, 1, d / 2);
  b.add(g, 'steel', '#fff', x, y + h / 2, z, 0, -rk);
  const t = new THREE.CylinderGeometry(1.05, 1.02, h * 0.14, 26, 1, true);
  t.scale(w / 2, 1, d / 2);
  b.add(t, 'dark', '#1c1c1c', x, y + h * 0.95, z - rk * h * 0.45, 0, -rk);
  const c = new THREE.CylinderGeometry(0.92, 0.92, 0.05, 26);
  c.scale(w / 2, 1, d / 2);
  b.add(c, 'dark', '#050505', x, y + h * 0.97, z - rk * h * 0.47, 0, -rk);
  for (const q of [-1, 1])
    b.cyl(
      'steel',
      '#8b9094',
      0.08,
      0.08,
      h * 0.95,
      x + q * (w / 2 + 0.1),
      y + h / 2,
      z + d * 0.3 - rk * h * 0.1,
      0,
      -rk,
      0,
      7,
    );
};
const mast = (b, x, y, z, h, s = 1) => {
  b.cyl('steel', '#8d9296', 0.1 * s, 0.2 * s, h, x, y + h / 2, z, 0, 0, 0, 9);
  for (const q of [-1, 1])
    b.rod('steel', '#8d9296', 0.08 * s, [x + q * 1.1 * s, y, z - 1.4 * s], [x, y + h * 0.62, z], 7);
  b.box('steel', '#8d9296', 4.4 * s, 0.08, 0.08, x, y + h * 0.72, z, 0, 0);
  b.box('steel', '#8d9296', 2.8 * s, 0.07, 0.07, x, y + h * 0.86, z, 0, 0);
  for (const q of [-1, 1]) {
    b.rod('dark', '#444', 0.018, [x + q * 2.2 * s, y + h * 0.72, z], [x + q * 0.9, y, z - 2], 3);
    b.rod('dark', '#444', 0.018, [x + q * 2.2 * s, y + h * 0.72, z], [x, y + h, z], 3);
  }
  b.cyl('steel', '#9a9ea2', 0.55 * s, 0.62 * s, 0.5 * s, x, y + h * 0.6, z, 0, 0, 0, 16);
  return [x, y + h * 0.95, z];
};
const searchl = (b, x, y, z, s = 0.4) => {
  b.cyl('steel', '#888', s * 0.3, s * 0.4, s, x, y + s / 2, z);
  b.cyl('dark', '#444', s, s, s * 0.8, x, y + s * 1.6, z, 0, Math.PI / 2, 0, 18);
  b.cyl('glass', '#fff', s * 0.92, s * 0.92, 0.04, x, y + s * 1.6, z + s * 0.42, 0, Math.PI / 2, 0, 18);
};
export const CLASS = {
  4: { name: 'Линкор', L: 75, W: 12.4, D: 3.6, F: 3.4 },
  3: { name: 'Крейсер', L: 55, W: 8.8, D: 2.8, F: 2.9, stern: 0.6 },
  2: { name: 'Эсминец', L: 36, W: 5.6, D: 1.9, F: 2.1, stern: 0.62 },
  1: { name: 'Катер', L: 15.4, W: 4.6, D: 0.9, F: 1.25, stern: 0.92, fine: 2.6, rake: 0.16 },
};
export function makeShip(n, team) {
  const C = CLASS[n],
    ms = materials(team),
    mt = ms.M,
    b = new B(),
    G = new THREE.Group(),
    h = hullGeo(b, C),
    Y = h.deckY,
    tur = [],
    spin = [],
    T = (s, k, z, y, back, x = 0) => {
      const t = turret(mt, s, k);
      t.position.set(x, y, z);
      t.rotation.y = t.userData.home = back ? Math.PI : 0;
      G.add(t);
      tur.push(t);
    };
  const bar = (z, y, r) => b.cyl('steel', '#fff', r, r * 1.03, y - Y(z) + 0.4, 0, (y + Y(z)) / 2 - 0.2, z, 0, 0, 0, 30);
  if (n === 4) {
    bar(22, Y(22) + 0.6, 2.9);
    T(1.85, 3, 22, Y(22) + 0.75);
    bar(14.2, Y(14) + 3, 2.9);
    T(1.85, 3, 14.2, Y(14) + 3.15);
    bar(-20.5, Y(-20) + 0.6, 2.9);
    T(1.85, 3, -20.5, Y(-20) + 0.75, 1);
    bar(-12.8, Y(-13) + 3, 2.9);
    T(1.85, 3, -12.8, Y(-13) + 3.15, 1);
    const y = Y(0);
    b.box('steel', '#fff', 8.6, 2.7, 17, 0, y + 1.3, 0.6, 0, 0.25);
    wins(b, 8.6, 17, 0, y + 1.5, 0.6, 0.26);
    b.box('steel', '#fff', 6.8, 2.5, 12, 0, y + 3.8, 2, 0, 0.2);
    wins(b, 6.8, 12, 0, y + 4, 2, 0.26);
    b.box('deck', '#ddd', 9.4, 0.12, 13, 0, y + 2.72, 1.4, 0, 0);
    b.box('steel', '#fff', 5.4, 2.6, 5, 0, y + 6.2, 5.6, 0, 0.3);
    b.box('steel', '#fff', 6.9, 1.5, 4.3, 0, y + 8.2, 5.6, 0, 0.4);
    wins(b, 6.7, 4.2, 0, y + 8.4, 5.62, 0.5);
    b.box('steel', '#ccc', 7.6, 0.12, 4.9, 0, y + 9.05, 5.6, 0, 0);
    b.box('steel', '#fff', 4.2, 1.9, 3.4, 0, y + 10, 5.2, 0, 0.25);
    b.cyl('steel', '#fff', 1.6, 1.8, 2.2, 0, y + 12, 5, 0, 0, 0, 24);
    wins(b, 3.2, 3, 0, y + 10.3, 5.2, 0.35);
    const rf = new B();
    rf.box('steel', '#9a9ea2', 6.4, 0.75, 0.9, 0, 0, 0, 0, 0.2);
    rf.cyl('steel', '#9a9ea2', 1.1, 1.2, 1.1, 0, 0.1, 0, 0, 0, 0, 20);
    for (const q of [-1, 1]) rf.box('glass', '#fff', 0.5, 0.4, 0.1, q * 2.9, 0, 0.46);
    const r = new THREE.Group();
    r.add(rf.mesh(mt));
    r.position.set(0, y + 13.6, 5);
    G.add(r);
    spin.push([r, 0.12, 0.5]);
    funnel(b, 0, y + 5, -1.6, 3.6, 5.2, 6.4);
    funnel(b, 0, y + 2.5, -7.2, 3.2, 4.4, 6.6);
    const m = mast(b, 0, y + 4.8, -4.6, 14, 1.15);
    const ra = new B();
    for (let i = -3; i <= 3; i++) ra.box('dark', '#bbb', 0.05, 1.5, 0.05, i * 0.42, 0, 0, 0, 0);
    for (const q of [-0.7, 0, 0.7]) ra.box('dark', '#bbb', 2.8, 0.05, 0.05, 0, q, 0, 0, 0);
    const R = new THREE.Group();
    R.add(ra.mesh(mt));
    R.position.set(m[0], m[1] + 0.8, m[2]);
    G.add(R);
    spin.push([R, 1.1]);
    for (const s of [-1, 1]) {
      for (const z of [5.8, 0.2, -5.4]) {
        b.cyl('steel', '#fff', 1.05, 1.1, 0.8, s * 4.95, y + 0.2, z);
        T(0.62, 2, z, y + 0.65, 0, s * 4.95);
        const t = tur.at(-1);
        t.rotation.y = t.userData.home = (s * Math.PI) / 2;
        t.userData.sec = 1;
      }
      for (const z of [9.4, 3, -2.8, -9]) aa(b, s * 4.1, y + 2.75, z, 0.85, s * 1.2);
      boat(b, s * 4.2, y + 4, -6.6, 1.1);
      searchl(b, s * 2.6, y + 7.3, 0.6, 0.5);
    }
    b.rod('steel', '#8d9296', 0.14, [2.4, y, -26], [2.4, y + 4.5, -26], 8);
    b.rod('steel', '#8d9296', 0.1, [2.4, y + 4.4, -26], [0, y + 3.2, -31], 7);
  }
  if (n === 3) {
    bar(16, Y(16) + 0.4, 2);
    T(1.28, 3, 16, Y(16) + 0.5);
    bar(10.4, Y(10) + 2.2, 2);
    T(1.28, 3, 10.4, Y(10) + 2.3);
    bar(-15.6, Y(-15) + 0.4, 2);
    T(1.28, 3, -15.6, Y(-15) + 0.5, 1);
    const y = Y(0);
    b.box('steel', '#fff', 6, 2.3, 14, 0, y + 1.1, -0.6, 0, 0.2);
    wins(b, 6, 14, 0, y + 1.3, -0.6, 0.25);
    b.box('steel', '#fff', 4.8, 2.1, 5.5, 0, y + 3.2, 3.6, 0, 0.2);
    b.box('steel', '#fff', 5.6, 1.4, 3.4, 0, y + 4.9, 3.8, 0, 0.3);
    wins(b, 5.4, 3.3, 0, y + 5.1, 3.82, 0.42);
    b.box('steel', '#ccc', 6.2, 0.1, 3.9, 0, y + 5.65, 3.8, 0, 0);
    b.cyl('steel', '#fff', 1.1, 1.25, 1.5, 0, y + 6.4, 3.4, 0, 0, 0, 20);
    b.box('steel', '#9a9ea2', 3.8, 0.5, 0.6, 0, y + 7.3, 3.4);
    funnel(b, 0, y + 2.2, -0.9, 2.5, 3.4, 5.6, 0.16);
    funnel(b, 0, y + 2.2, -5.2, 2.3, 3, 5.2, 0.16);
    const m = mast(b, 0, y + 4, 1, 10.5, 0.85);
    const ra = new B();
    ra.box('dark', '#bbb', 2.6, 0.9, 0.08, 0, 0, 0, 0, 0);
    const R = new THREE.Group();
    R.add(ra.mesh(mt));
    R.position.set(m[0], m[1] + 0.7, m[2]);
    G.add(R);
    spin.push([R, 1.5]);
    mast(b, 0, y + 2, -8.4, 7, 0.7);
    for (const s of [-1, 1]) {
      for (const z of [1.2, -4]) {
        T(0.46, 2, z, y + 0.3, 0, s * 3.55);
        const t = tur.at(-1);
        t.rotation.y = t.userData.home = (s * Math.PI) / 2;
        t.userData.sec = 1;
      }
      for (const z of [6.6, -7.6]) aa(b, s * 2.5, y + 0.2, z, 0.75, s * 1.1);
      boat(b, s * 2.7, y + 3.2, -3, 0.85);
      searchl(b, s * 1.8, y + 5.75, 2.4, 0.35);
    }
  }
  if (n === 2) {
    bar(10.4, Y(10) + 0.2, 1.2);
    T(0.8, 2, 10.4, Y(10) + 0.3);
    T(0.8, 2, -11.2, Y(-11) + 0.2, 1);
    const y = Y(0);
    b.box('steel', '#fff', 3.8, 1.9, 6.6, 0, y + 0.9, 3.6, 0, 0.15);
    wins(b, 3.8, 6.6, 0, y + 1.1, 3.6, 0.24);
    b.box('steel', '#fff', 3.9, 1.2, 2.7, 0, y + 2.4, 4.7, 0, 0.2);
    wins(b, 3.8, 2.6, 0, y + 2.6, 4.72, 0.36);
    b.box('steel', '#ccc', 4.2, 0.08, 3, 0, y + 3.05, 4.7, 0, 0);
    b.box('steel', '#9a9ea2', 2.3, 0.4, 0.5, 0, y + 3.6, 4.2);
    funnel(b, 0, y, 0.0 - 0.8, 1.7, 2.4, 4.6, 0.2);
    funnel(b, 0, y, -4.4, 1.6, 2.2, 4.1, 0.2);
    const m = mast(b, 0, y + 2, 2.4, 8, 0.62);
    const ra = new B();
    ra.box('dark', '#bbb', 1.7, 0.6, 0.06, 0, 0, 0, 0, 0);
    const R = new THREE.Group();
    R.add(ra.mesh(mt));
    R.position.set(m[0], m[1] + 0.55, m[2]);
    G.add(R);
    spin.push([R, 2]);
    for (const z of [-2.6, -6.9]) {
      b.cyl('steel', '#888', 0.6, 0.7, 0.35, 0, y + 0.2, z);
      for (let i = 0; i < 4; i++)
        b.cyl('steel', '#9a9ea2', 0.17, 0.17, 3.1, (i - 1.5) * 0.38, y + 0.62, z, 0.9, Math.PI / 2, 0, 10);
    }
    for (const s of [-1, 1]) {
      aa(b, s * 1.6, y, -9, 0.6, s * 1.2);
      boat(b, s * 1.75, y + 1.4, 0.9, 0.6);
      for (let i = 0; i < 3; i++)
        b.cyl('dark', '#555', 0.22, 0.22, 0.6, s * (1.2 + i * 0.02), Y(-15) + 0.35, -14.2 - i * 0.6, 0, 0, Math.PI / 2);
    }
  }
  if (n === 1) {
    const y = Y(0);
    b.box('steel', '#fff', 2.6, 1, 3.9, 0, y + 0.45, 0.7, 0, 0.2);
    b.box('steel', '#fff', 2.4, 0.8, 1.9, 0, y + 1.3, 1.2, 0, 0.25);
    wins(b, 2.4, 1.9, 0, y + 1.4, 1.2, 0.34);
    b.box('steel', '#ccc', 2.6, 0.07, 2.1, 0, y + 1.74, 1.2, 0, 0);
    T(0.34, 2, 4.6, Y(4.6) + 0.05);
    aa(b, 0, y - 0.05, -3.6, 0.62, Math.PI);
    const m = mast(b, 0, y + 1.6, -0.4, 3.6, 0.34);
    searchl(b, 0.7, y + 1.75, 0.7, 0.22);
    for (const s of [-1, 1]) {
      b.cyl('steel', '#9a9ea2', 0.26, 0.26, 4.4, s * 1.7, y + 0.45, 0.4, s * 0.06, Math.PI / 2, 0, 14);
      b.cyl('dark', '#7a2a1e', 0.24, 0.05, 0.5, s * (1.7 + 0.15), y + 0.45, 2.8, s * 0.06, Math.PI / 2, 0, 14);
      for (let i = 0; i < 2; i++) b.cyl('dark', '#555', 0.2, 0.2, 0.5, s * 1.5, y + 0.2, -5.4 - i * 0.6);
    }
  }
  // мелочи на палубе
  for (let i = 0; i < n * 7; i++) {
    const z = Math.sin(i * 12.9) * 0.5 * C.L * 0.82,
      x = Math.cos(i * 7.7) * h.half(z) * 0.72;
    if (Math.abs(x) < C.W * 0.2) continue;
    i % 3
      ? b.cyl('steel', '#9a9ea2', 0.16, 0.2, 0.5, x, Y(z) + 0.25, z, 0, 0, 0, 10)
      : b.box('steel', '#8b9094', 0.7, 0.35, 0.5, x, Y(z) + 0.17, z, i);
  }
  for (const s of [-1, 1]) {
    const z = C.L * 0.4;
    b.rod('dark', '#333', 0.07, [s * 0.5, Y(z) + 0.08, z], [s * h.half(z) * 0.9, Y(z) + 0.05, z + C.L * 0.03], 5);
    b.box('dark', '#3a3a3a', 0.16, n * 0.28, 0.5, s * (h.half(z) * 0.94), Y(z) * 0.62, z, 0, 0.04);
  }
  const zf = -C.L / 2 + 0.6;
  b.rod('steel', '#ccc', 0.05, [0, Y(zf), zf], [0, Y(zf) + n * 0.8 + 1.4, zf - 0.6], 6);
  const fg = new THREE.PlaneGeometry(1.1 * Math.sqrt(n), 0.7 * Math.sqrt(n), 10, 4);
  fg.translate(0.55 * Math.sqrt(n), 0, 0);
  const cv = document.createElement('canvas');
  cv.width = 96;
  cv.height = 64;
  const x = cv.getContext('2d');
  x.fillStyle = team ? '#e8862a' : '#f3ead6';
  x.fillRect(0, 0, 96, 64);
  x.fillStyle = team ? '#1c2a2e' : '#1d4a7a';
  if (team) {
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(52, 32);
    x.lineTo(0, 64);
    x.fill();
  } else x.fillRect(0, 22, 96, 20);
  const ft = new THREE.CanvasTexture(cv);
  ft.colorSpace = THREE.SRGBColorSpace;
  const fm = new THREE.MeshStandardMaterial({ map: ft, side: THREE.DoubleSide, roughness: 0.9 });
  fm.onBeforeCompile = (s) => {
    s.uniforms.uT = ms.uT;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uT;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed.z+=sin(position.x*3.4-uT*7.)*.17*position.x;transformed.y+=sin(position.x*2.-uT*5.)*.05*position.x;',
      );
  };
  const f = new THREE.Mesh(fg, fm);
  f.position.set(0, Y(zf) + n * 0.8 + 1.05, zf - 0.55);
  f.rotation.y = 2.4;
  G.add(f);
  {
    const st = -C.L / 2,
      ns = n > 2 ? 2 : 1;
    for (let i = 0; i < (n > 2 ? 2 : n); i++) {
      const s = n === 1 ? 0 : i ? 1 : -1,
        x = s * C.W * 0.24,
        y = -C.D * 0.55,
        z = st + C.L * 0.1;
      b.cyl('dark', '#555', 0.05 * n + 0.04, 0.05 * n + 0.04, C.L * 0.16, x, y, z + C.L * 0.07, 0, Math.PI / 2, 0, 10);
      const R = C.D * 0.34;
      for (let k = 0; k < 4; k++) {
        const g = new THREE.SphereGeometry(1, 10, 8);
        g.scale(R * 0.3, R * 0.52, R * 0.07);
        g.translate(0, R * 0.5, 0);
        b.add(g, 'dark', '#c8923c', x, y, z - C.L * 0.012, 0, 0, (k * Math.PI) / 2 + 0.3);
      }
      b.cyl('dark', '#b8843a', R * 0.16, R * 0.2, R * 0.5, x, y, z - C.L * 0.012, 0, Math.PI / 2);
    }
    b.box('steel', '#8a3a2c', 0.22 + n * 0.05, C.D * 0.75, C.L * 0.045, 0, -C.D * 0.5, st + C.L * 0.045);
  }
  G.add(b.mesh(mt));
  const { parts, by } = collect(G, Object.values(mt)),
    geos = (cache[n] ??= Object.fromEntries([...by].map(([m, l]) => [m.name, mergeGeo(l)]))),
    ball = new THREE.Sphere(new THREE.Vector3(0, 4, 0), C.L * 0.62 + 10);
  // отдельные детали башен нужны, только когда башню срывает взрывом
  const solo = new Map();
  for (const l of by.values())
    for (const [o, i] of l) {
      if (!solo.has(parts[i])) solo.set(parts[i], []);
      solo.get(parts[i]).push(o);
    }
  for (const l of by.values()) for (const [o] of l) o.removeFromParent();
  G.children.concat(...parts.map((p) => p.children)).forEach((o) => {
    if (o.isGroup && !o.children.length && !parts.includes(o)) o.removeFromParent();
  });
  bind(G, parts, geos, mt, ball);
  G.traverse((o) => {
    o.layers.enable(2);
  });
  tur.forEach((t) => (t.userData.pos = t.position.clone()));
  // башня отдельным предметом, в той же позе
  const loose = (t, mats) => {
    const make = (q) => {
      const r = place(new THREE.Group(), q);
      for (const o of solo.get(q) || []) {
        const m = new THREE.Mesh(o.geometry, mats[o.material.name]);
        m.material.side = THREE.DoubleSide;
        m.castShadow = m.receiveShadow = true;
        r.add(m);
      }
      return r;
    };
    const r = make(t);
    for (const b of t.userData.br) r.add(make(b));
    r.traverse((o) => o.layers.enable(2));
    return r;
  };
  // вторая половина для разлома: те же детали, но свои материалы
  const half = () => {
    const m2 = materials(team),
      map = new Map(),
      copy = (q) => {
        const r = place(new THREE.Group(), q);
        map.set(q, r);
        for (const c of q.children) if (!c.isMesh) r.add(copy(c));
        return r;
      },
      H = copy(G);
    for (const m of Object.values(m2.M)) if (m.isMaterial) m.side = THREE.DoubleSide;
    const s2 = bind(
      H,
      parts.map((p) => map.get(p)),
      geos,
      m2.M,
      ball,
    );
    m2.burn.value.forEach((b, i) => b.copy(ms.burn.value[i]));
    return { H, ms: m2, map, free: () => s2.dispose() };
  };
  return {
    G,
    ms,
    half,
    loose,
    fresh: () => materials(team),
    flag: f,
    tur,
    spin,
    C,
    n,
    deckY: Y,
    fun:
      n === 4
        ? [
            [0, Y(0) + 11.5, -2.4],
            [0, Y(0) + 9.2, -8],
          ]
        : n === 3
          ? [
              [0, Y(0) + 7.6, -1.8],
              [0, Y(0) + 7.2, -6],
            ]
          : n === 2
            ? [
                [0, Y(0) + 4.5, -1.7],
                [0, Y(0) + 4, -5.2],
              ]
            : [],
  };
}
export function makePlane(team) {
  const mt = materials(team).M,
    b = new B(),
    G = new THREE.Group();
  const f = new THREE.SphereGeometry(1, 18, 14);
  f.scale(0.75, 0.8, 4.6);
  b.add(f, 'steel', '#fff', 0, 0, 0);
  b.cyl('dark', '#333', 0.72, 0.6, 1.1, 0, 0, 3.7, 0, Math.PI / 2, 0, 20);
  const w = new THREE.SphereGeometry(1, 20, 10);
  w.scale(6.4, 0.13, 1.05);
  b.add(w, 'steel', '#fff', 0, -0.25, 0.8);
  const t = new THREE.SphereGeometry(1, 14, 8);
  t.scale(2.1, 0.08, 0.6);
  b.add(t, 'steel', '#fff', 0, 0.2, -3.9);
  const v = new THREE.SphereGeometry(1, 12, 8);
  v.scale(0.08, 1.1, 0.7);
  b.add(v, 'steel', '#fff', 0, 0.8, -3.9);
  const c = new THREE.SphereGeometry(1, 14, 10);
  c.scale(0.42, 0.5, 1.3);
  b.add(c, 'glass', '#fff', 0, 0.65, 0.3);
  const p = new B();
  p.box('dark', '#222', 0.2, 3.4, 0.06, 0, 0, 0, 0, 0);
  p.box('dark', '#222', 3.4, 0.2, 0.06, 0, 0, 0, 0, 0);
  const P = p.mesh(mt);
  P.position.z = 4.5;
  G.add(b.mesh(mt), P);
  G.traverse((o) => o.layers.enable(2));
  return { G, P, mt };
}
