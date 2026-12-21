import * as THREE from 'three';
import { Sky, WEATHER } from './sky.js';
import { Ocean, CELL, FZ } from './ocean.js';
import { bake } from './tex.js';
import { makeShip, makePlane, setTex, lamp, CLASS } from './ships.js';
import { initShells, shellMesh, bombMesh, torpMesh } from './shells.js';
import { FX } from './fx.js';
import { Post } from './render.js';
import { init as initAudio, snd, mute, preload, music, vol, setVol } from './audio.js';
import { Net } from './net.js';
import { World, MAPS } from './maps.js';
import { Perf } from './perf.js';
import { APP, buzz, exit, onBack } from './platform.js';
const $ = (i) => document.getElementById(i),
  R = (a = 1, b = 0) => b + Math.random() * (a - b),
  any = (a) => a[(Math.random() * a.length) | 0],
  lerp = (a, b, t) => a + (b - a) * t,
  cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  ease = (t) => t * t * (3 - 2 * t),
  V = (x, y, z) => new THREE.Vector3(x, y, z);
const mem = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem('sea_' + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('sea_' + k, JSON.stringify(v));
    } catch {}
  },
};
const opt = {
  q: mem.get('q', APP === 'android' ? 'low' : 'mid'),
  w: mem.get('w2', 'rnd'),
  map: mem.get('map', 'rnd'),
  lv: mem.get('lv', 1),
  ars: mem.get('ars', true),
  cine: mem.get('cine', true),
  fps: mem.get('fps', false),
};
const QL = {
  low: [0.62, 0, 2048, 512, 30, 2048],
  mid: [0.9, 2, 3072, 768, 42, 4096],
  high: [1, 4, 4096, 1024, 58, 4096],
  ...(window.__Q || {}),
};
const LET = 'АБВГДЕЖЗИК',
  FLEET = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
let shells = [],
  loose = [],
  world,
  bore,
  cur = {},
  ts = 1;
let G3,
  scene,
  cam,
  sky,
  oc,
  fx,
  post,
  sunL,
  hemi,
  fleets = [[], []],
  planes = [],
  shell,
  torp,
  bomb,
  W,
  T = 0,
  real = 0,
  ff = 1,
  ready = false,
  scale = 1,
  slow = 0,
  paused = false;
/* ---------- Загрузка ---------- */
const bar = async (p, t) => {
  $('bar').style.width = p * 100 + '%';
  $('bt').textContent = t;
  await new Promise((r) => setTimeout(r, 0));
};
async function boot() {
  try {
    G3 = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
  } catch (e) {
    $('bt').textContent =
      'Браузер не дал включить 3D. Включи аппаратное ускорение в настройках Chrome и обнови страницу.';
    throw e;
  }
  G3.shadowMap.enabled = true;
  G3.shadowMap.type = THREE.PCFSoftShadowMap;
  G3.shadowMap.autoUpdate = false;
  G3.toneMapping = THREE.NoToneMapping;
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(42, 1, 1, 14000);
  cam.layers.enable(1);
  sunL = new THREE.DirectionalLight(0xffffff, 3);
  sunL.castShadow = true;
  sunL.layers.enable(2);
  const s = sunL.shadow,
    c = s.camera;
  c.left = c.bottom = -135;
  c.right = c.top = 135;
  c.near = 10;
  c.far = 700;
  s.bias = -0.0006;
  s.normalBias = 0.12;
  s.mapSize.setScalar(QL[opt.q][5]);
  hemi = new THREE.HemisphereLight(0xffffff, 0x223344, 0.5);
  hemi.layers.enable(2);
  scene.add(sunL, sunL.target, hemi);
  sky = new Sky(G3, scene);
  oc = new Ocean(G3, scene);
  fx = new FX(G3, scene, oc);
  fx.li.forEach((q) => q.l.layers.enable(2));
  await bar(0.03, 'Крашу сталь и палубы');
  setTex(await bake(G3, opt.q === 'high' ? 2048 : 1024, (p) => bar(0.03 + p * 0.1, 'Крашу сталь и палубы')));
  await initShells(G3, opt.q === 'low' ? 1024 : 2048);
  let k = 0;
  for (const t of [0, 1])
    for (const n of FLEET) {
      const m = makeShip(n, t);
      scene.add(m.G);
      m.G.visible = false;
      fleets[t].push({ n, m, C: m.C, f: t, hits: [], fires: [] });
      await bar(0.13 + (++k / 20) * 0.32, `Спускаю на воду: ${m.C.name.toLowerCase()}`);
    }
  for (const t of [0, 1]) {
    planes.push(
      [0, 1, 2].map(() => {
        const p = makePlane(t);
        p.G.visible = false;
        p.G.scale.setScalar(1.25);
        scene.add(p.G);
        return p;
      }),
    );
  }
  world = new World(scene, oc, fx);
  bore = mkBore();
  scene.add(bore);
  scene.fog = new THREE.FogExp2(0x888888, 0.0004);
  shells = [0, 1, 2].map(() => {
    const q = shellMesh();
    q.visible = false;
    scene.add(q);
    return q;
  });
  shell = shells[0];
  torp = torpMesh();
  torp.scale.setScalar(1.7);
  bomb = bombMesh();
  bomb.scale.setScalar(1.7);
  torp.visible = false;
  scene.add(torp);
  preload();
  post = new Post(G3);
  await setWorld(pickKey('map', MAPS), pickKey('w', WEATHER), (p) => bar(0.46 + p * 0.48, 'Рисую небо и берега'));
  size();
  toMenu();
  await bar(0.96, 'Последние приготовления');
  {
    const w = [0, 1].map((t) => {
      const h = fleets[t][0].m.half();
      h.ms.cut.value.set(0, 1);
      h.H.visible = true;
      h.H.position.set(20, -30, 140);
      scene.add(h.H);
      return h.H;
    });
    frame(0.016);
    w.forEach((h) => scene.remove(h));
  }
  await bar(1, 'Готово');
  $('boot').classList.add('off');
  ready = true;
  Perf.init({
    G3,
    opt,
    fleets,
    get cur() {
      return cur;
    },
    V,
    FZ,
    start,
    toMenu,
    show,
    scatter,
    recheck,
    camPlace,
    go,
    get g() {
      return g;
    },
    fresh() {
      scale = 1;
      size();
    },
  });
  Perf.show(opt.fps);
  let last = performance.now();
  const loop = (t) => {
    requestAnimationFrame(loop);
    if (window.__stop) return;
    const raw = (t - last) / 1000;
    last = t;
    if (!paused) {
      Perf.begin(raw);
      frame(Math.min(0.05, raw));
      Perf.end();
    }
    if (raw < 0.25 && !document.hidden && !Perf.locked && $('ld').hidden) {
      slow = lerp(slow || 0.016, raw, 0.03);
      if (slow > 0.031 && scale > 0.72) {
        scale *= 0.87;
        slow = 0.018;
        size();
      }
    }
  };
  requestAnimationFrame(loop);
}
const pickKey = (k, L) => {
  const v = opt[k];
  if (L[v]) return v;
  const K = Object.keys(L).filter((q) => q !== cur[k]);
  return any(K);
};
async function setWorld(map, w, tick) {
  shells.forEach((q) => q.scale.setScalar(1));
  const nx =
    tick ||
    (async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  if (cur.w !== w) {
    W = WEATHER[w];
    const q = QL[opt.q];
    scene.environment = await sky.bake(W, q[2], q[3], q[4], nx);
    fx.weather(W, sky.sun);
    lamp.value = W.night ? 1.5 : W.rain ? 0.9 : W.fog ? 0.8 : w === 'sunset' ? 0.7 : 0.1;
    sunL.color.setRGB(...W.col);
    sunL.intensity = W.night ? 0.9 : W.rain ? 1.1 : W.fog ? 1.3 : w === 'day' ? 5.2 : 4.6;
    hemi.color.setRGB(...W.amb);
    hemi.groundColor.setRGB(...W.deep).multiplyScalar(3);
    hemi.intensity = W.night ? 0.8 : 0.7;
    scene.fog.color.setRGB(...W.hor);
    scene.fog.density = W.fog ? 0.003 : 0.00055;
    const u = sky.u;
    u.fgK.value = W.fog ? 0.96 : 0;
    u.hz.value.set(...W.hor);
  }
  if (cur.w !== w || cur.map !== map) {
    oc.weather(W, sky, MAPS[map]);
    sky.u.aur.value = W.night && map === 'arctic' ? 1 : 0;
    await world.set(map, W, async () => nx(0.98));
  }
  cur = { map, w };
  const f = post?.fin.uniforms;
  if (f) {
    f.ex.value = W.exp;
    f.rain.value = W.rain || 0;
    f.sat.value = W.rain || W.fog ? 0.9 : 1.18;
  }
}
async function travel(map, w) {
  if (cur.map === map && cur.w === w) return;
  const l = $('ld');
  l.hidden = false;
  $('ldt').textContent = `${MAPS[map].name}. ${WEATHER[w].name}`;
  await new Promise((r) => setTimeout(r, 60));
  let n = 0;
  await setWorld(map, w, async (p) => {
    $('ldb').style.width = Math.max(p || 0, (n += 0.004)) * 100 + '%';
    await new Promise((r) => setTimeout(r, 0));
  });
  l.hidden = true;
  $('ldb').style.width = 0;
}
function mkBore() {
  const L = 11,
    g = new THREE.CylinderGeometry(0.4, 0.4, L, 56, 1, true);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, -L / 2);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { f: { value: 0 }, m: { value: 1 }, sc: { value: new THREE.Vector3(1, 0.8, 0.6) } },
    vertexShader:
      'varying vec3 p;varying vec3 w;void main(){p=position;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `varying vec3 p;varying vec3 w;uniform float f,m;uniform vec3 sc;float h(vec2 a){return fract(sin(dot(a,vec2(12.98,78.2)))*43758.5);}float n(vec2 a){vec2 i=floor(a),q=fract(a);q=q*q*(3.-2.*q);return mix(mix(h(i),h(i+vec2(1,0)),q.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),q.x),q.y);}
  void main(){float a=atan(p.y,p.x)/6.2831853,g=(a+p.z*.052)*22.;float t=abs(fract(g)-.5)*2.;float w_=fwidth(g)*2.+.02;float gr=smoothstep(.46-w_,.46+w_,t);float e=smoothstep(.1+w_,.0,abs(t-.46));float d=-p.z;float nz=n(vec2(a*90.,p.z*1.6))*.6+n(vec2(a*300.,p.z*9.))*.4;vec3 c=vec3(.2,.205,.215)*(.35+.75*gr)*(.6+.7*nz);float day=exp(-d*.42)*1.9+.05;float side=.55+.45*sin(a*6.283+1.);vec3 l=sc*day*(c*2.2+e*.55*side);float hot=f*exp(-max(0.,11.-d)*.16);l+=vec3(2.6,.62,.07)*(c*2.2+e*.5+.01)*hot*(.25+1.3*nz*nz);gl_FragColor=vec4(l*m,1.);}`,
  });
  const q = new THREE.Mesh(g, m);
  q.visible = false;
  q.frustumCulled = false;
  return q;
}
function size() {
  if (!post) return;
  const q = QL[opt.q],
    k = Math.min(devicePixelRatio || 1, 1.5) * q[0] * scale,
    w = Math.max(200, (innerWidth * k) | 0),
    h = Math.max(120, (innerHeight * k) | 0);
  G3.setPixelRatio(1);
  G3.setSize(w, h, false);
  post.size(w, h, q[1]);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
}
addEventListener('resize', size);

/* ---------- Доски ---------- */
let g = null; // партия
const zf = (f) => (f ? -FZ : FZ),
  sgn = (p) => (p ? -1 : 1),
  wx = (x) => (x - 4.5) * CELL,
  wz = (f, y) => zf(f) + (y - 4.5) * CELL;
const cellsOf = (s) => Array.from({ length: s.n }, (_, i) => (s.h ? [s.x + i, s.y] : [s.x, s.y + i]));
function setPos(s) {
  const o = (s.n - 1) / 2;
  s.lx = wx(s.x + (s.h ? o : 0));
  s.lz = (s.y + (s.h ? 0 : o) - 4.5) * CELL;
  s.ry = (s.h ? Math.PI / 2 : 0) + (s.flip ? Math.PI : 0);
}
function valid(b, s) {
  for (const [x, y] of cellsOf(s)) {
    if (x < 0 || y < 0 || x > 9 || y > 9) return false;
    for (const q of b.ships)
      if (q !== s && q.on)
        for (const [a, c] of cellsOf(q)) if (Math.abs(a - x) < 2 && Math.abs(c - y) < 2) return false;
  }
  return true;
}
function scatter(b) {
  for (let t = 0; t < 400; t++) {
    b.ships.forEach((s) => (s.on = false));
    let ok = true;
    for (const s of b.ships) {
      let k = 0;
      do {
        s.h = Math.random() < 0.5;
        s.flip = Math.random() < 0.5;
        s.x = R(s.h ? 11 - s.n : 10) | 0;
        s.y = R(s.h ? 10 : 11 - s.n) | 0;
      } while (!valid(b, s) && ++k < 200);
      if (k >= 200) {
        ok = false;
        break;
      }
      s.on = true;
      setPos(s);
    }
    if (ok) break;
  }
  oc.drawHull(b.f, []);
}
function newBoard(f) {
  return { f, ships: fleets[f], shot: Array.from({ length: 100 }, () => 0), radar: {} };
}
const at = (b, x, y) => b.ships.find((s) => cellsOf(s).some((c) => c[0] === x && c[1] === y));
function hulls() {
  for (const f of [0, 1])
    oc.drawHull(
      f,
      fleets[f]
        .filter((s) => s.m.G.visible && !s.sunk)
        .map((s) => ({ lx: s.lx, lz: s.lz, ry: s.ry, B: s.C.W, L: s.C.L })),
    );
}
function visible() {
  const v = g?.view ?? 0;
  for (const f of [0, 1])
    for (const s of fleets[f]) {
      s.m.G.visible = !!s.on && (g?.all || f === v || s.sunk);
      if (s.half) s.half.H.visible = s.m.G.visible;
    }
  hulls();
}
function paint(hv = []) {
  if (!g) return;
  for (const f of [0, 1]) {
    const b = g.b[f];
    for (let y = 0; y < 10; y++)
      for (let x = 0; x < 10; x++) {
        const i = y * 10 + x;
        let st = b.shot[i],
          sh = 0,
          h = 0;
        if (!st && b.radar[i]) st = b.radar[i];
        if (g.phase === 'place' && f === g.cur) {
          const s = at(b, x, y);
          if (s) sh = s.bad ? 1 : 0.5;
        }
        for (const q of hv) if (q[0] === f && q[1] === x && q[2] === y) h = q[3] || 1;
        oc.setCell(f, x, y, st, h, sh);
      }
  }
  drawMap();
}
const seaY = (x, z) => oc.height(x, z);

/* ---------- Камера ---------- */
const C = { p: V(0, 40, 300), l: V(0, 0, 0), f: 42, to: null, sh: 0, fol: null };
function go(p, l, d = 1.2, f = 42) {
  if (d <= 0) {
    C.p.copy(p);
    C.l.copy(l);
    C.f = f;
    C.to = null;
  } else C.to = { p0: C.p.clone(), l0: C.l.clone(), f0: C.f, p, l, f, d, t: 0 };
  C.fol = null;
}
const narrow = () => Math.max(1, 1.55 / (innerWidth / innerHeight));
function camAim(p, d = 1.4) {
  const s = sgn(p),
    z = zf(1 - p),
    k = narrow();
  go(V(0, 142 * k, z + s * (212 * k)), V(0, -8, z + s * 36), d, 42);
}
function camPlace(p, d = 1.4) {
  const s = sgn(p),
    z = zf(p),
    k = narrow();
  go(V(0, 190 * k, z + s * 170 * k), V(0, 0, z + s * 38), d, 42);
}
function camOwn(p, d = 1.2) {
  const s = sgn(p),
    z = zf(p),
    k = narrow();
  go(V(-60, 92 * k, z + s * 190 * k), V(0, -6, z + s * 8), d, 42);
}

/* ---------- Время ---------- */
let timers = [];
const wait = (s) => new Promise((r) => timers.push({ t: s, r })),
  run = (d, f) => new Promise((r) => timers.push({ t: d, d, f, r }));
let sess = 0;
class Stop extends Error {}
const chk = (s) => {
  if (s !== sess) throw new Stop();
};

/* ---------- Кадр ---------- */
let dip = 0,
  mblur = 0,
  flash = 0,
  nextL = 6,
  mx = 0,
  my = 0;
const inv = new THREE.Matrix4(),
  tmp = V(0, 0, 0);
function shipStep(s, dt) {
  const m = s.m,
    G = m.G;
  if (!G.visible) return;
  const x = s.lx,
    z = s.lz + zf(s.f),
    L = s.C.L * 0.36,
    fx_ = Math.sin(s.ry),
    fz = Math.cos(s.ry);
  const a = seaY(x + fx_ * L, z + fz * L),
    b = seaY(x - fx_ * L, z - fz * L),
    c = seaY(x, z),
    sl = oc.slope(x, z);
  const soft = s.n === 1 ? 1 : 0.62;
  let y = ((a + b + c) / 3) * soft,
    pit = -Math.atan2(a - b, L * 2) * soft,
    rol = -(sl[0] * fz - sl[1] * fx_) * (s.n === 1 ? 1 : 0.5);
  s.y3 = lerp(s.y3 ?? y, y, cl(dt * 3.5));
  s.pi = lerp(s.pi ?? pit, pit, cl(dt * 2.5));
  s.ro = lerp(s.ro ?? rol, rol, cl(dt * 2));
  if (s.kick) {
    s.ro += s.kick * dt * 3;
    s.kick *= Math.exp(-dt * 2.2);
  }
  if (s.sunk) s.sk = Math.min(1, (s.sk || 0) + dt / 8.5);
  const k = s.sk || 0;
  let dy = 0,
    dp = 0,
    dr = 0;
  if (s.sunk && !s.half) {
    const e = ease(k),
      L_ = s.C.L,
      F = s.C.F;
    if (s.how === 'roll') {
      dr = s.dir * (2.62 * ease(cl(k * 1.35)));
      dy = -(e * 0.9 + Math.sin(cl(k * 1.6) * Math.PI) * 0.8) * F * 0.62;
      dp = 0.05 * e;
    } else if (s.how === 'nose') {
      dp = ease(cl(k * 1.25)) * 0.62;
      dy = -L_ * 0.5 * Math.sin(dp) * 0.55 - ease(cl(k * 1.4 - 0.4)) * F * 2.1;
      dr = s.dir * 0.16 * e;
    } else {
      dy = -e * (F * 1.12 + 0.5);
      dr = s.dir * 0.55 * e;
      dp = 0.1 * e;
    }
  }
  if (s.half) {
    const e = ease(cl(k * 1.15)),
      F = s.C.F,
      c = s.cutZ,
      sf = 1;
    for (const [H, ms, sd] of [
      [G, m.ms, -1],
      [s.half.H, s.half.ms, 1],
    ]) {
      const len = sd > 0 ? s.C.L / 2 - c : s.C.L / 2 + c,
        mid = c + (sd * len) / 2,
        an = sd * (0.18 + 0.4 * e) * ease(cl(k * 2.2)) * 1.35,
        gap = sd * (2.2 * ease(cl(k * 3)) + 3.4 * e);
      const ox = Math.sin(s.ry) * (mid + gap),
        oz = Math.cos(s.ry) * (mid + gap);
      H.rotation.set(s.pi - an, s.ry, s.ro + s.dir * sd * (0.1 + 0.32 * e), 'YXZ');
      const o = tmp.set(0, 0, -mid).applyEuler(H.rotation);
      H.position.set(x + ox + o.x, s.y3 + o.y - e * (F * 0.95 + len * 0.13), z + oz + o.z);
      H.updateMatrixWorld();
      ms.M.inv.value.copy(inv.copy(H.matrixWorld).invert());
      ms.uT.value = T;
    }
    if (k < 1) {
      fx.boil(x, z, 6 + s.n * 3, dt * 2);
      if (Math.random() < dt * 9) {
        tmp.set(R(3, -3), F + R(2), c + R(1.6, -1.6)).applyMatrix4(G.matrixWorld);
        fx.fire(tmp.x, Math.max(1, tmp.y), tmp.z, 1.3, 0.12, 1);
      }
    }
  } else {
    if (s.how === 'nose' && s.sunk) {
      const o = tmp.set(0, 0, 0);
      G.position.set(x, s.y3 + dy, z);
    } else G.position.set(x, s.y3 + dy, z);
    G.rotation.set(s.pi + dp, s.ry, s.ro + dr, 'YXZ');
    if (s.drag) G.position.y += 2.5;
    G.updateMatrixWorld();
    m.ms.M.inv.value.copy(inv.copy(G.matrixWorld).invert());
    m.ms.uT.value = T;
    if (s.sunk && k < 1)
      fx.boil(
        x + R(1, -1) * s.C.L * 0.3 * Math.sin(s.ry),
        z + R(1, -1) * s.C.L * 0.3 * Math.cos(s.ry),
        3 + s.n,
        dt * 1.4,
      );
  }
  for (const q of m.spin) q[0].rotation.y = q[2] ? Math.sin(T * q[1]) * q[2] : T * q[1];
  if (!s.sunk && s.aim) {
    for (const t of m.tur) {
      if (t.userData.sec) continue;
      const w = Math.atan2(s.aim.x - x, s.aim.z - z) - s.ry;
      let h = w;
      const d = ((((h - t.rotation.y + Math.PI * 3) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
      t.rotation.y += d * cl(dt * 3.2);
      for (const br of t.userData.br) br.rotation.x = lerp(br.rotation.x, -0.36, cl(dt * 2.6));
    }
  }
  for (const t of m.tur)
    for (const br of t.userData.br) {
      const u = br.userData;
      if (u.k > 0) {
        u.k = Math.max(0, u.k - dt * 1.6);
      }
      br.position.z = 1.05 - (u.k || 0) ** 2 * 0.9;
    }
  if (!s.sunk)
    for (const f of m.fun) {
      tmp.set(...f).applyMatrix4(G.matrixWorld);
      fx.puff(tmp.x, tmp.y, tmp.z, s.n * 0.32, dt);
    }
}
function wreck(s) {
  // выбираем, как именно гибнет корабль
  s.dir = Math.random() < 0.5 ? 1 : -1;
  const r = Math.random();
  s.how =
    s.n === 4
      ? r < 0.6
        ? 'mag'
        : r < 0.85
          ? 'break'
          : 'nose'
      : s.n === 3
        ? r < 0.3
          ? 'mag'
          : r < 0.6
            ? 'break'
            : r < 0.8
              ? 'roll'
              : 'nose'
        : s.n === 2
          ? r < 0.45
            ? 'break'
            : r < 0.75
              ? 'nose'
              : 'roll'
          : r < 0.6
            ? 'roll'
            : 'flat';
  if (g?.how) s.how = g.how;
  if (s.how === 'mag' || s.how === 'break') {
    s.cutZ = R(0.09, -0.09) * s.C.L;
    const h = (s.half = s.m.half());
    h.ms.cut.value.set(s.cutZ, 1);
    s.m.ms.cut.value.set(s.cutZ, -1);
    h.H.traverse((o) => {
      if (o.isMesh && o.geometry === s.m.flag.geometry) o.visible = false;
    });
    for (const m of Object.values(s.m.ms.M))
      if (m.isMaterial && m.side !== THREE.DoubleSide) {
        m.side = THREE.DoubleSide;
        m.needsUpdate = true;
      }
    scene.add(h.H);
  }
}
function mend(s) {
  if (s.half) {
    scene.remove(s.half.H);
    Object.values(s.half.ms.M).forEach((m) => m.dispose?.());
    s.half = null;
  }
  s.m.ms.cut.value.set(0, 0);
  s.how = null;
  s.sk = 0;
  s.tossed = null;
}
function toss(s) {
  // башню срывает взрывом
  const t = s.m.tur.find((q) => !q.userData.sec && q.position.z > s.cutZ),
    H = s.half.H;
  if (!t) return;
  const i = s.m.G.children.indexOf(t),
    c = H.children[i];
  if (!c) return;
  H.updateMatrixWorld();
  c.updateMatrix();
  const L = c.matrix.clone(),
    fm = s.m.fresh();
  c.traverse((o) => {
    if (o.isMesh && fm.M[o.material.name]) {
      o.material = fm.M[o.material.name];
      o.material.side = THREE.DoubleSide;
    }
  });
  fm.burn.value[0].set(c.position.x, c.position.y, c.position.z - 1.5, 2.6);
  scene.attach(c);
  loose.push({ L, fm, o: c, v: V(R(9, -9), R(34, 27), R(9, -9)), w: V(R(4, -4), R(3, -3), R(4, -4)), t: 0, s });
}
function looseStep(dt) {
  loose = loose.filter((q) => {
    q.t += dt;
    q.v.y -= 17 * dt;
    q.o.position.addScaledVector(q.v, dt);
    q.o.rotation.x += q.w.x * dt;
    q.o.rotation.y += q.w.y * dt;
    q.o.rotation.z += q.w.z * dt;
    q.o.updateMatrixWorld();
    q.fm.M.inv.value.copy(q.L).multiply(inv.copy(q.o.matrixWorld).invert());
    const p = q.o.position;
    if (Math.random() < dt * 34)
      fx.add({ x: p.x, y: p.y, z: p.z, s: 1.2, gs: 2, l: 2.2, a: 0.6, h: 0.9, hd: 1.6, c: [0.08, 0.07, 0.07] });
    if (p.y < seaY(p.x, p.z) - 1) {
      fx.splash(p.x, p.z, 0.9);
      snd('splash');
      scene.remove(q.o);
      return false;
    }
    return true;
  });
}
function frame(dt0) {
  const dt = dt0 * ff * ts;
  real += dt0;
  T += dt;
  const tq = timers;
  timers = [];
  for (const t of tq) {
    t.t -= dt;
    if (t.f) t.f(cl(1 - t.t / t.d));
    if (t.t <= 0) t.r();
    else timers.push(t);
  }
  oc.update(T);
  fx.T = T;
  for (const f of fleets) for (const s of f) shipStep(s, dt);
  looseStep(dt);
  world.step(dt, T);
  for (const f of [0, 1])
    for (const s of fleets[f])
      for (const h of s.fires) {
        const q = s.sunk ? 0.3 * (1 - (s.sk || 0) * 0.7) + 0.12 : 1;
        if (s.m.G.visible) {
          tmp.copy(h.l).applyMatrix4(s.m.G.matrixWorld);
          fx.fire(tmp.x, Math.max(tmp.y, seaY(tmp.x, tmp.z) + 0.3), tmp.z, s.n === 1 ? 0.65 : 1, dt, q);
        } else fx.fire(h.w.x, seaY(h.w.x, h.w.z) + 0.5, h.w.z, 0.8, dt, 0.75);
        if (s.sunk && s.sk < 1 && Math.random() < dt * 7) fx.bubble(s.lx + R(14, -14), s.lz + zf(f) + R(14, -14), 1.1);
      }
  for (const ps of planes) for (const p of ps) if (p.G.visible) p.P.rotation.z += dt * 38;
  if (C.to) {
    const k = C.to;
    k.t += dt;
    const e = ease(cl(k.t / k.d));
    C.p.lerpVectors(k.p0, k.p, e);
    C.l.lerpVectors(k.l0, k.l, e);
    C.f = lerp(k.f0, k.f, e);
    if (k.t >= k.d) C.to = null;
  }
  if (C.fol) C.fol(dt);
  C.sh *= Math.exp(-dt * 3.2);
  const j = C.sh;
  cam.position.copy(C.p);
  const free = (g && g.wantInput) || !g;
  const sw = bore.visible ? 0 : 1;
  cam.position.x += Math.sin(T * 0.31) * 0.6 * sw + (free ? mx * 9 : 0) + R(j, -j);
  cam.position.y += Math.sin(T * 0.43) * 0.35 * sw - (free ? my * 5 : 0) + R(j, -j);
  const mh = seaY(cam.position.x, cam.position.z) + 1.8;
  if (!bore.visible && cam.position.y < mh) cam.position.y = mh;
  cam.up.set(Math.sin(T * 0.37) * 0.006, 1, 0);
  cam.lookAt(C.l.x + R(j, -j) * 0.5, C.l.y + R(j, -j) * 0.5, C.l.z);
  cam.fov = C.f;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  fx.step(dt, T, cam.position);
  if (W.rain) {
    nextL -= dt;
    if (nextL < 0) {
      nextL = R(13, 5);
      flash = R(1.3, 0.6);
      const s = sess;
      setTimeout(() => s === sess && !paused && snd('far', 0.7), R(1600, 500));
    }
  }
  flash = flash > 0.02 ? flash * Math.exp(-dt * (Math.random() < 0.2 ? 11 : 3.2)) : 0;
  sky.u.fl.value = oc.u.fl.value = fx.u.fl.value = flash;
  sky.u.T.value = T;
  hemi.intensity = (W.night ? 0.8 : 0.7) + flash * 5;
  const ce = C.l;
  sunL.target.position.set(
    cl(ce.x, -60, 60),
    0,
    Math.abs(ce.z) > 40 ? Math.sign(ce.z) * FZ + cl(ce.z - Math.sign(ce.z) * FZ, -60, 60) : 0,
  );
  sunL.position.copy(sunL.target.position).addScaledVector(sky.sun, 340);
  const gt = !g || g.quiet ? 0 : 1,
    A = g?.phase === 'place' ? (g.cur ? [0, 1] : [1, 0]) : g ? (g.view ? [1, 0.3] : [0.3, 1]) : [0, 0],
    on = oc.u.gOn.value;
  on.x = lerp(on.x, A[0] * (g?.cine ? 0.13 : 1) * gt, cl(dt0 * 4));
  on.y = lerp(on.y, A[1] * (g?.cine ? 0.13 : 1) * gt, cl(dt0 * 4));
  oc.reflect(scene, cam, post.w, post.h);
  G3.shadowMap.needsUpdate = true;
  const f = post.fin.uniforms;
  f.T.value = T;
  f.mb.value = mblur;
  f.aoK.value = opt.q === 'low' ? 0 : 0.85;
  f.fl.value = flash * 0.25;
  {
    const m = sunL.shadow.map,
      o = oc.u;
    o.shM.value = m ? m.texture : null;
    o.shN.value = m ? m.width : 0;
    o.shX.value.copy(sunL.shadow.matrix);
  }
  f.bars.value = lerp(f.bars.value, g?.cine ? 0.085 : 0, cl(dt0 * 4));
  tmp.copy(cam.position).addScaledVector(sky.sun, 5000).project(cam);
  const inF = tmp.z < 1;
  f.dip.value = dip;
  f.sp.value.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5);
  f.sv.value = inF
    ? smooth(1.7, 0.8, Math.max(Math.abs(tmp.x), Math.abs(tmp.y))) * (W.rain || W.fog ? 0.15 : W.night ? 0.45 : 1)
    : 0;
  post.render(scene, cam);
}
const smooth = (a, b, x) => {
  x = cl((x - a) / (b - a));
  return x * x * (3 - 2 * x);
};

/* ---------- Выстрелы ---------- */
const cellPos = (f, x, y, s) => {
  const X = wx(x),
    Z = wz(f, y);
  return V(X, seaY(X, Z) + (s ? s.C.F * 0.9 : 0), Z);
};
function mark(p, x, y) {
  const b = g.b[1 - p],
    i = y * 10 + x,
    s = at(b, x, y);
  if (b.shot[i]) return null;
  g.st[p].n++;
  if (!s || !s.on) {
    b.shot[i] = 1;
    return { r: 'miss' };
  }
  b.shot[i] = 2;
  g.st[p].h++;
  s.hits.push(i);
  if (s.hits.length === s.n) return { r: 'sunk', s };
  return { r: 'hit', s };
}
function impact(p, x, y, res) {
  const f = 1 - p,
    P = cellPos(f, x, y, res.s && res.s.m.G.visible ? res.s : null);
  if (res.r === 'miss') {
    fx.splash(P.x, P.z, 1);
    snd('splash');
    C.sh = 0.35;
  } else {
    const s = res.s,
      ci = cellsOf(s).findIndex((c) => c[0] === x && c[1] === y),
      off = (ci - (s.n - 1) / 2) * CELL * (s.flip ? -1 : 1) * (s.C.L / (s.n * CELL - 2)),
      l = V(R(1, -1), s.m.deckY(off) + 0.4, off);
    s.fires.push({ l, w: V(P.x, 0, P.z) });
    s.m.ms.burn.value[s.fires.length - 1].set(l.x, l.y, l.z, s.n === 1 ? 3.4 : R(7, 5.4));
    fx.boom(P.x, P.y + 1, P.z, s.n === 1 ? 0.85 : 1.15);
    snd(f === (g.view || 0) && !g.two ? 'hitme' : 'boom');
    buzz(f === 0 && !g.two ? [70, 40, 160] : 45);
    s.kick = R(0.35, 0.2) * (Math.random() < 0.5 ? -1 : 1);
    C.sh = 1.5;
    if (res.r === 'sunk') {
      s.sunk = true;
      s.sk = 0;
      wreck(s);
      cellsOf(s).forEach(([a, c]) => (g.b[f].shot[c * 10 + a] = 3));
      for (const [a, c] of cellsOf(s))
        for (let v = -1; v < 2; v++)
          for (let u = -1; u < 2; u++) {
            const X = a + u,
              Y = c + v;
            if (X >= 0 && Y >= 0 && X < 10 && Y < 10 && !g.b[f].shot[Y * 10 + X]) g.b[f].shot[Y * 10 + X] = 1;
          }
      visible();
    }
  }
  paint();
}
async function sinkShow(p, s) {
  const f = 1 - p,
    Z = s.lz + zf(f),
    me = !g.bots[p] || g.two,
    d = 27 + s.n * 10.5,
    k = sgn(g.view),
    sd = Math.random() < 0.5 ? 1 : -1,
    X = s.lx,
    big = s.how === 'mag';
  let a = Math.atan2(k * 0.8, sd * 0.75);
  const w = k * sd * 0.075;
  const pos = (a, q) => V(X + Math.cos(a) * d * q, 8 + s.n * 2.4, Z + Math.sin(a) * d * q);
  go(pos(a, 1), V(X, 4, Z), 1, big ? 50 : 45);
  say(`${s.C.name} ${me ? 'потоплен' : 'потерян'}`, 3.4);
  const at_ = (o, y) => V(X + Math.sin(s.ry) * o, y, Z + Math.cos(s.ry) * o);
  for (let i = 0; i < s.n; i++)
    wait(0.15 + i * 0.3).then(() => {
      const q = at_(((i - (s.n - 1) / 2) * s.C.L) / s.n, s.C.F + 1);
      fx.boom(q.x, q.y, q.z, 0.8, 1);
      if (i % 2 === 0) snd('boom', 0.55);
      C.sh = 1;
    });
  await wait(1);
  let t0 = 0;
  const tl = big ? V(X, 13, Z) : V(X, 4, Z);
  C.fol = (dt) => {
    t0 += dt;
    a += w * dt;
    C.p.lerp(pos(a, big ? 1.25 : 1), cl(dt * 2.2));
    C.l.lerp(t0 < 2.2 ? tl : V(X, 3, Z), cl(dt * 2));
  };
  if (s.how === 'mag') {
    await wait(0.25);
    const q = at_(s.cutZ, s.C.F + 2);
    fx.magazine(q.x, q.y, q.z);
    snd('magazine');
    C.sh = 3.2;
    flash = 1.1;
    toss(s);
    s.kick = 0.7;
  } else if (s.how === 'break') {
    await wait(0.2);
    const q = at_(s.cutZ, s.C.F);
    fx.boom(q.x, q.y, q.z, 1.5, 1);
    snd('boom');
    C.sh = 1.8;
  }
  snd('sink');
  await wait(big ? 5.4 : 4.7);
  C.fol = null;
}
function flight(A, Bp, d, hgt, follow) {
  shell.visible = true;
  let lt = 0;
  const P = (t) => V(lerp(A.x, Bp.x, t), lerp(A.y, Bp.y, t) + Math.sin(t * Math.PI) * hgt, lerp(A.z, Bp.z, t));
  return run(d, (t) => {
    const p = P(t),
      q = P(Math.min(1, t + 0.01));
    shell.position.copy(p);
    if (t < 0.99) shell.lookAt(q);
    if (T - lt > 0.02) {
      lt = T;
      fx.trail(p.x, p.y, p.z);
    }
    if (follow) follow(t, p, q);
  }).then(() => (shell.visible = false));
}
const mix = (a, b, t) => a.clone().lerp(b, t);
let deckS = [];
const nextShot = () => {
  if (!deckS.length) deckS = ['bore', 'slow', 'front', 'target', 'chase'].sort(() => Math.random() - 0.5);
  return deckS.pop();
}; // подряд не повторяются
async function volley(p, x, y, sid) {
  const f = 1 - p,
    human = !g.bots[p],
    tg = cellPos(f, x, y);
  const own = g.b[p].ships.filter((s) => !s.sunk && s.n > 1),
    bigs = own.filter((s) => s.n >= 3),
    gun = own.length ? any(bigs.length ? bigs : own) : g.b[p].ships.find((s) => !s.sunk);
  const cine = human && opt.cine;
  let A, dir;
  if (human) for (const s of g.b[p].ships) s.aim = tg;
  if (human) {
    // одна непрерывная съёмка: ствол, выстрел, полёт, падение
    const G = gun.m.G.position,
      D = V(tg.x - G.x, 0, tg.z - G.z).normalize(),
      S = V(-D.z, 0, D.x).multiplyScalar(G.x * -D.z > 0 ? -1 : 1),
      main = gun.m.tur.filter((t) => !t.userData.sec);
    const T0 =
      main.reduce((a, t) => {
        const q = t.getWorldPosition(V(0, 0, 0));
        return !a || q.dot(D) > a.dot(D) ? q : a;
      }, null) || G.clone();
    const u = main[0]?.userData.s || 0.5,
      camA = T0.clone()
        .addScaledVector(D, 5 + u * 4.5)
        .addScaledVector(S, 6.5 + u * 5.5)
        .add(V(0, 1.6 + u * 1.7, 0)),
      lookA = T0.clone()
        .addScaledVector(D, 3.4 * u)
        .add(V(0, 1.1 * u, 0));
    const st = cine ? g.shotStyle || nextShot() : '';
    let tube = null;
    const muzz = () => {
      gun.m.G.updateMatrixWorld();
      let b = null;
      for (const t of main)
        t.userData.br.forEach((br) => {
          const pt = V(0, 0, 4.6).applyMatrix4(br.matrixWorld),
            d = V(0, 0, 1).transformDirection(br.matrixWorld);
          if (!b || pt.distanceTo(T0) < b[0].distanceTo(T0)) b = [pt, d];
        });
      return b || [G.clone().add(V(0, 3, 0)), D.clone()];
    };
    const boomGun = (k = 1) => {
      for (const t of main)
        t.userData.br.forEach((br) => {
          const pt = V(0, 0, 4.6).applyMatrix4(br.matrixWorld),
            d = V(0, 0, 1).transformDirection(br.matrixWorld);
          br.userData.k = 1;
          fx.muzzle(pt, d, 0.6 + t.userData.s * 0.36);
        });
      if (!main.length) fx.muzzle(A, D, 0.6);
      snd(st === 'target' ? 'far' : 'gun');
      C.sh = cine ? 2.4 * k : 0.4;
      gun.kick = 0.3 * (Math.random() < 0.5 ? 1 : -1);
      if (cine) {
        flash = 0.35 * k;
        fx.salvo(A.x, A.z, D.x, D.z);
      }
    };
    if (st === 'target') {
      go(
        tg
          .clone()
          .addScaledVector(D, 27)
          .addScaledVector(S, 8)
          .add(V(0, 5, 0)),
        G.clone().add(V(0, 9, 0)),
        1.9,
        15,
      );
      await wait(2.1);
    } else if (st === 'bore') {
      const m0 = T0.clone()
        .addScaledVector(D, -15)
        .add(V(0, 6, 0));
      go(
        m0,
        T0.clone()
          .addScaledVector(D, 30)
          .add(V(0, 5, 0)),
        1.15,
        44,
      );
      await wait(1.2);
    } else if (cine) {
      go(camA, lookA, 1.15, 40);
      await wait(1.05);
      chk(sid);
      go(camA.clone().addScaledVector(D, -1.6).addScaledVector(S, -1.2), lookA, 1.1, 36);
      await wait(0.55);
    } else await wait(0.25);
    chk(sid);
    const mz = muzz();
    A = mz[0];
    dir = mz[1].clone().normalize();
    const hg = cine ? 64 : 40,
      P = (t) => V(lerp(A.x, tg.x, t), lerp(A.y, tg.y + 1, t) + Math.sin(t * Math.PI) * hg, lerp(A.z, tg.z, t)),
      n = gun.n >= 3 ? 3 : gun.n === 2 ? 2 : 1,
      off = [
        [0, 0, 0],
        [2.6, -0.7, 3.4],
        [-2.9, 0.5, 5.2],
      ],
      end = [
        [0, 0],
        [R(6, 3), R(5, -5)],
        [R(-3, -6), R(5, -5)],
      ];
    let lt = 0;
    const place = (pr) => {
      const q = P(pr),
        d = P(Math.min(1, pr + 0.012)).sub(q);
      if (d.lengthSq() < 1e-6) d.set(D.x, -1.2, D.z);
      d.normalize();
      shells.forEach((s, i) => {
        s.visible = i < n;
        if (i >= n) return;
        s.position
          .copy(q)
          .addScaledVector(S, lerp(off[i][0], end[i][0], pr))
          .addScaledVector(D, -off[i][2] * (1 - pr) + end[i][1] * pr * 0.4);
        s.position.y += off[i][1] * (1 - pr);
        s.lookAt(s.position.clone().add(d));
        s.rotateZ(T * 21);
      });
      if (T - lt > 0.016) {
        lt = T;
        for (let i = 0; i < n; i++) {
          const s = shells[i].position;
          fx.trail(s.x, s.y, s.z);
        }
      }
      return [q, d];
    };
    const F = tg
        .clone()
        .addScaledVector(D, -47)
        .addScaledVector(S, 10)
        .add(V(0, 12.5, 0)),
      prog = (t) => 0.035 * cl(t / 0.12) + 0.965 * Math.pow(cl((t - 0.05) / 0.95), 1.62);
    const finish = () => {
        mblur = 0;
        shells.forEach((s) => (s.visible = false));
        for (let i = 1; i < n; i++)
          wait(0.07 * i + 0.05).then(() => {
            const e = tg.clone().addScaledVector(S, end[i][0]).addScaledVector(D, end[i][1]);
            fx.splash(e.x, e.z, 0.62);
          });
      },
      settle = () => {
        C.p.copy(F);
        C.l.set(tg.x, 7, tg.z);
        C.f = 46;
        go(
          F.clone()
            .addScaledVector(D, -4)
            .add(V(0, 1.5, 0)),
          V(tg.x, 8, tg.z),
          2.4,
          44,
        );
      };
    // погоня за снарядом от любой точки до цели
    const chase = (dur, p0 = 0, f0 = 36) => {
      const cS = C.p.clone(),
        lS = C.l.clone();
      C.to = null;
      C.fol = null;
      return run(dur, (t) => {
        const pr = p0 + (1 - p0) * (p0 ? Math.pow(t, 1.5) : prog(t)),
          [q, d] = place(pr);
        const back = lerp(6.4, 10.5, smooth(0.2, 0.6, pr)),
          fl = q
            .clone()
            .addScaledVector(d, -back)
            .addScaledVector(S, lerp(2.6, 1.5, pr))
            .add(V(0, 1.7, 0)),
          a = smooth(0.035, 0.25, t),
          b = smooth(0.76, 1, pr);
        C.p.copy(mix(mix(cS, fl, a), F, b));
        C.l.copy(
          mix(
            mix(mix(lS, q, cl(t * 12)), q.clone().addScaledVector(d, 13), a),
            V(tg.x, 7, tg.z),
            smooth(0.6, 0.95, pr),
          ),
        );
        C.f = lerp(lerp(f0, 68, a), 46, b);
        mblur = a * (1 - smooth(0.86, 1, pr)) * (0.55 + pr * 0.9);
      }).then(() => {
        finish();
        settle();
      });
    };
    if (!cine) {
      boomGun();
      const s = sgn(p),
        k = narrow();
      go(V(tg.x * 0.55, 62 * k, tg.z + s * 98 * k), V(tg.x * 0.9, 2, tg.z), 0.95, 40);
      snd('fly', 0.5);
      await flight(V(tg.x * 0.4, 95, tg.z + s * 190), tg, 0.95, 26);
    } else if (st === 'chase') {
      boomGun();
      snd('fly');
      await chase(3.5);
    } else if (st === 'bore') {
      // камера внутри ствола, снаряд уходит вперёд по нарезам
      try {
        const L = 11,
          u = bore.material.uniforms,
          A0 = A.clone().add(V(0, Math.max(0, 3.6 - (A.y - L * dir.y)), 0)),
          at_ = (z) => A0.clone().addScaledVector(dir, -z);
        await run(0.22, (t) => (dip = t));
        chk(sid);
        gun.m.G.visible = false;
        bore.visible = true;
        bore.position.copy(A0);
        bore.lookAt(A0.clone().add(dir));
        u.f.value = 0;
        u.sc.value.set(...W.col).multiplyScalar(W.night ? 0.14 : W.rain ? 0.5 : 0.9);
        cam.near = 0.04;
        C.to = null;
        const sh = shells[0],
          hotM = sh.userData.hot;
        hotM.emissiveIntensity = 0;
        const set = (z, c) => {
          sh.visible = true;
          sh.scale.setScalar(1.36);
          sh.position.copy(at_(z));
          sh.lookAt(sh.position.clone().add(dir));
          sh.rotateZ(-z * 1.15);
          C.p
            .copy(at_(c))
            .addScaledVector(V(0, 1, 0), 0.12)
            .addScaledVector(S, -0.1);
          C.l.copy(at_(c - 6));
          C.f = 62;
        };
        snd('load');
        await run(1.25, (t) => {
          dip = 1 - smooth(0, 0.2, t);
          set(lerp(9.6, 7.7, ease(cl(t * 1.7))), 10.75);
        });
        chk(sid);
        snd('gun');
        await run(0.62, (t) => {
          const e = Math.pow(t, 2.6);
          hotM.emissiveIntensity = 3.2 * smooth(0, 0.12, t);
          u.f.value = smooth(0, 0.1, t) * (1.5 + Math.sin(t * 60) * 0.25);
          C.sh = 0.05 + t * 0.05;
          set(lerp(7.7, -3, e), lerp(10.75, 0.15, Math.pow(t, 3.4)));
          C.f = lerp(62, 82, t);
          mblur = t * 1.5;
        });
        chk(sid);
      } finally {
        bore.visible = false;
        shells[0].userData.hot.emissiveIntensity = 3.2;
        shells[0].scale.setScalar(1);
        cam.near = 1;
        dip = 0;
        visible();
      }
      for (const t of main)
        t.userData.br.forEach((br) => {
          const pt = V(0, 0, 4.6).applyMatrix4(br.matrixWorld),
            d = V(0, 0, 1).transformDirection(br.matrixWorld);
          br.userData.k = 1;
          fx.muzzle(pt, d, 0.6 + t.userData.s * 0.3);
        });
      C.sh = 2;
      gun.kick = 0.3;
      flash = 0.3;
      fx.salvo(A.x, A.z, D.x, D.z);
      snd('fly');
      await chase(3, 0.012, 82);
    } else if (st === 'slow') {
      // время почти встаёт, камера обходит снаряд у самого дула
      boomGun(0.8);
      snd('fly', 0.6);
      try {
        ts = 0.085;
        const c0 = C.p.clone(),
          f0 = C.f;
        C.to = null;
        await run(0.21, (t) => {
          const pr = 0.012 + t * 0.022,
            [q, d] = place(pr);
          if (Math.random() < 0.3)
            fx.add({
              x: q.x - d.x * 0.4,
              y: q.y - d.y * 0.4,
              z: q.z - d.z * 0.4,
              s: 0.25,
              gs: 7,
              l: 0.05,
              a: 0.2,
              c: [0.9, 0.92, 0.95],
            });
          const a = lerp(0.15, 2.75, ease(t)),
            o = S.clone()
              .multiplyScalar(Math.sin(a) * 3.4)
              .addScaledVector(D, Math.cos(a) * 3.8)
              .add(V(0, 0.75 + Math.sin(t * 3.1) * 0.5, 0));
          C.p.copy(mix(c0, q.clone().add(o), smooth(0, 0.16, t)));
          C.l.copy(q);
          C.f = lerp(f0, 40, cl(t * 4));
          C.sh = Math.min(C.sh, 0.04);
        });
      } finally {
        ts = 1;
      }
      chk(sid);
      C.sh = 0.5;
      await chase(2.9, 0.034, 40);
    } else if (st === 'front') {
      // летим перед снарядом: корабль уменьшается, потом разворот на цель
      boomGun();
      snd('fly');
      const cS = C.p.clone(),
        lS = C.l.clone();
      C.to = null;
      await run(3.6, (t) => {
        const pr = prog(t),
          [q, d] = place(pr),
          a = smooth(0.02, 0.2, t),
          b = smooth(0.78, 1, pr),
          th = Math.PI * smooth(0.32, 0.62, pr),
          fl = q
            .clone()
            .addScaledVector(d, Math.cos(th) * 8.5)
            .addScaledVector(S, Math.sin(th) * 7 + 1.2)
            .add(V(0, 1.5, 0));
        C.p.copy(mix(mix(cS, fl, a), F, b));
        C.l.copy(
          mix(
            mix(mix(lS, q, cl(t * 10)), q.clone().addScaledVector(d, -4 * Math.cos(th)), a),
            V(tg.x, 7, tg.z),
            smooth(0.62, 0.95, pr),
          ),
        );
        C.f = lerp(lerp(36, 62, a), 46, b);
        mblur = a * (1 - smooth(0.86, 1, pr)) * (0.3 + pr * 0.9);
      });
      finish();
      settle();
    } else {
      // ждём у цели: вспышка на горизонте, и снаряды падают на нас
      boomGun(0.5);
      const c0 = C.p.clone(),
        l0 = C.l.clone();
      C.to = null;
      let w = 0;
      await run(3.3, (t) => {
        const pr = 0.01 + 0.99 * Math.pow(t, 1.35),
          [q] = place(pr);
        if (t > 0.45 && !w) {
          w = 1;
          snd('fly', 1);
        }
        C.p.copy(c0).add(V(0, Math.sin(t * 2) * 0.5, 0));
        C.l.copy(mix(mix(l0, q, smooth(0.06, 0.3, t)), V(tg.x, 5, tg.z), smooth(0.86, 1, t)));
        C.f = lerp(lerp(15, 34, smooth(0.12, 0.5, t)), 58, smooth(0.6, 1, t));
        C.sh = Math.max(C.sh, smooth(0.8, 1, t) * 0.12);
      });
      finish();
      go(
        c0
          .clone()
          .addScaledVector(D, 9)
          .add(V(0, 3, 0)),
        V(tg.x, 8, tg.z),
        2.2,
        50,
      );
    }
  } else {
    A = V(wx(x) + R(120, -120), 40, zf(p) + sgn(p) * 40);
    const s = sgn(g.view),
      k = narrow();
    go(V(tg.x + (tg.x > 0 ? -1 : 1) * 46 * k, 30 * k, tg.z + s * 66 * k), V(tg.x, 3, tg.z), 1.15, 42);
    snd('far');
    await wait(0.35);
    snd('fly', 0.6);
    await flight(A, tg, 1.15, 80);
  }
  chk(sid);
  const res = mark(p, x, y) || { r: 'miss' };
  impact(p, x, y, res);
  if (res.r === 'hit') say(human || g.two ? 'Попал! Стреляй ещё' : 'В нас попали', 1.6);
  if (res.r === 'miss') say(human ? 'Мимо' : 'Он промазал', 1.2);
  await wait(res.r === 'miss' ? 1.5 : 1.6);
  chk(sid);
  if (res.r === 'sunk') {
    await sinkShow(p, res.s);
    chk(sid);
  }
  return res.r !== 'miss';
}
async function torpedo(p, x, sid) {
  const f = 1 - p,
    s = sgn(p),
    b = g.b[f],
    ys = s > 0 ? [9, 8, 7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  let hit = null;
  const X = wx(x);
  torp.visible = true;
  snd('torp');
  say('Торпеда пошла', 1.6);
  const z0 = zf(f) + s * 150;
  let stop = ys.length;
  for (let i = 0; i < 10; i++) {
    const q = at(b, x, ys[i]);
    if (q && b.shot[ys[i] * 10 + x] !== 2 && !q.sunk) {
      stop = i;
      hit = q;
      break;
    }
  }
  const z1 = hit ? wz(f, ys[stop]) : zf(f) - s * 140,
    D = Math.abs(z1 - z0),
    dur = D / 78;
  const vis = g.view === p || g.two;
  let done = 0,
    bt = 0;
  const tp0 = C.p.clone(),
    tl0 = C.l.clone();
  await run(dur, (t) => {
    const z = lerp(z0, z1, t),
      y = seaY(X, z) - 0.12;
    torp.position.set(X, y, z);
    torp.userData.pr.forEach(([q, k]) => (q.rotation.z = T * 26 * k));
    torp.rotation.y = s > 0 ? Math.PI : 0;
    if (T - bt > 0.025) {
      bt = T;
      fx.add({
        x: X + R(0.6, -0.6),
        y: y + 0.35,
        z: z + s * 5.5,
        s: 0.7,
        gs: 1.5,
        l: 3.2,
        a: 0.42,
        c: [0.92, 0.97, 1],
      });
    }
    C.to = null;
    const k = smooth(0.34, 0.7, t),
      jn = smooth(0, 0.14, t);
    C.p.lerpVectors(tp0, V(X + lerp(6.5, 13, k), lerp(2.6, 8, k), z + s * lerp(4.5, 27, k)), jn);
    C.l.lerpVectors(tl0, V(X, lerp(0.4, 1, k), z - s * lerp(1.5, 26, k)), jn);
    C.f = lerp(C.f, 50, 0.05);
    while (done < stop && (z - wz(f, ys[done])) * s < -4) {
      const i = ys[done] * 10 + x;
      if (!b.shot[i]) {
        b.shot[i] = 1;
        paint();
      }
      done++;
    }
  });
  torp.visible = false;
  chk(sid);
  if (!hit) {
    say('Торпеда прошла мимо', 1.6);
    await wait(1);
    return false;
  }
  const res = mark(p, x, ys[stop]);
  impact(p, x, ys[stop], res);
  fx.splash(X + R(3, -3), z1, 1.25);
  snd('splash');
  say(vis ? 'Торпеда в цель!' : 'Торпеда попала в нас', 1.6);
  await wait(1.7);
  chk(sid);
  if (res.r === 'sunk') await sinkShow(p, res.s);
  return true;
}
async function air(p, x, y, sid) {
  const f = 1 - p,
    s = sgn(g.view),
    cs = cross(x, y).filter(([a, c]) => !g.b[f].shot[c * 10 + a]),
    Z = wz(f, y),
    X = wx(x),
    dir = Math.random() < 0.5 ? 1 : -1,
    k = narrow();
  say('Авианалёт', 1.5);
  snd('plane');
  go(V(X - dir * 36 * k, 20, Z + s * 86 * k), V(X, 15, Z), 1.2, 46);
  const ps = planes[p];
  let any_ = false;
  const sunk = [];
  const job = cs.map(([a, c], i) =>
    wait(1.72 + i * 0.17).then(async () => {
      const q = cellPos(f, a, c);
      snd('fly', 0.5);
      const st = V(q.x - dir * 26, 44, q.z);
      const bm = bomb.clone();
      bm.visible = true;
      scene.add(bm);
      await run(0.75, (t) => {
        bm.position.set(lerp(st.x, q.x, t), lerp(st.y, q.y, t * t), q.z);
        bm.lookAt(q.x, q.y - 20, q.z);
      });
      scene.remove(bm);
      if (sid !== sess) return;
      const r = mark(p, a, c);
      if (!r) return;
      impact(p, a, c, r);
      if (r.r !== 'miss') any_ = true;
      if (r.r === 'sunk') sunk.push(r.s);
    }),
  );
  ps.forEach((q, i) => {
    q.G.visible = true;
    q.G.rotation.set(0, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
  });
  await run(4.1, (t) => {
    ps.forEach((q, i) => {
      const u = (t - 0.5) * 2;
      q.G.position.set(
        X + dir * (u * 330 - Math.abs(i - 1) * 15),
        44 + u * u * u * 34 + Math.sin(T * 2 + i) * 0.7,
        Z + (i - 1) * 20,
      );
      q.G.rotation.z = Math.sin(T * 1.7 + i) * 0.06;
      q.G.rotation.x = -Math.max(0, u) * 0.24;
    });
    C.l.y = lerp(C.l.y, t < 0.45 ? 20 : 6, 0.04);
  });
  ps.forEach((q) => (q.G.visible = false));
  await Promise.all(job);
  chk(sid);
  if (!any_) say('Бомбы в воду', 1.4);
  await wait(0.7);
  for (const q of sunk) {
    await sinkShow(p, q);
    chk(sid);
  }
  return any_;
}
const cross = (x, y) =>
    [
      [x, y],
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ].filter(([a, b]) => a >= 0 && b >= 0 && a < 10 && b < 10),
  sq = (x, y) => {
    const o = [];
    for (let b = -1; b < 2; b++)
      for (let a = -1; a < 2; a++) if (x + a >= 0 && y + b >= 0 && x + a < 10 && y + b < 10) o.push([x + a, y + b]);
    return o;
  };
async function radar(p, x, y, sid) {
  const b = g.b[1 - p];
  snd('radar');
  let n = 0;
  const cs = sq(x, y);
  oc.splash(wx(x), wz(1 - p, y), 0.28, T);
  await wait(0.6);
  chk(sid);
  for (const [a, c] of cs) {
    const i = c * 10 + a;
    if (b.shot[i]) continue;
    const s = at(b, a, c);
    b.radar[i] = s ? 5 : 6;
    if (s) n++;
  }
  paint();
  say(n ? `Радар видит клеток с кораблями: ${n}` : 'Радар: тут пусто', 2.2);
  await wait(0.8);
}
const COST = { gun: 0, radar: 2, torp: 3, air: 4 },
  WN = { gun: 'Залп', radar: 'Радар', torp: 'Торпеда', air: 'Авианалёт' };

/* ---------- Бот ---------- */
function botPick(b) {
  const free = [];
  b.shot.forEach((v, i) => v || free.push(i));
  const open = b.ships.filter((s) => !s.sunk && s.hits.length),
    L = opt.lv,
    X = (i) => i % 10,
    Y = (i) => (i / 10) | 0;
  if (!L && Math.random() < 0.35) return any(free);
  if (open.length) {
    const h = open[0].hits.slice().sort((a, b) => a - b),
      c = [];
    const ok = (x, y) => x >= 0 && y >= 0 && x < 10 && y < 10 && !b.shot[y * 10 + x] && c.push(y * 10 + x);
    if (h.length > 1) {
      const hor = Y(h[0]) === Y(h[1]);
      hor
        ? (ok(X(h[0]) - 1, Y(h[0])), ok(X(h.at(-1)) + 1, Y(h[0])))
        : (ok(X(h[0]), Y(h[0]) - 1), ok(X(h[0]), Y(h.at(-1)) + 1));
    } else
      for (const [a, d] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        ok(X(h[0]) + a, Y(h[0]) + d);
    if (c.length) return any(c);
  }
  if (L < 2) return any(free);
  const w = new Float32Array(100);
  for (const s of b.ships.filter((s) => !s.sunk))
    for (let y = 0; y < 10; y++)
      for (let x = 0; x < 10; x++)
        for (const h of s.n > 1 ? [0, 1] : [0]) {
          const c = [];
          for (let i = 0; i < s.n; i++) {
            const a = x + (h ? i : 0),
              d = y + (h ? 0 : i);
            if (a > 9 || d > 9 || b.shot[d * 10 + a]) break;
            c.push(d * 10 + a);
          }
          if (c.length === s.n) c.forEach((i) => (w[i] += 1));
        }
  const m = Math.max(...free.map((i) => w[i]));
  return any(free.filter((i) => w[i] >= m * 0.93));
}

/* ---------- Партия ---------- */
let inputR = null;
const net = new Net();
let round = 0;
const h32 = (t) => {
  let h = 7;
  for (const c of t) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h >>> 0;
};
const pack = (b) => b.ships.map((s) => [s.x, s.y, s.h ? 1 : 0, s.flip ? 1 : 0]);
function unpack(b, l) {
  if (!Array.isArray(l) || l.length !== 10) return false;
  b.ships.forEach((s) => (s.on = false));
  for (const [i, s] of b.ships.entries()) {
    const q = l[i];
    if (!Array.isArray(q) || !q.every(Number.isInteger)) return false;
    s.h = !!q[2];
    s.flip = !q[3];
    s.x = 9 - q[0] - (s.h ? s.n - 1 : 0);
    s.y = 9 - q[1] - (s.h ? 0 : s.n - 1);
    if (!valid(b, s)) return false;
    s.on = true;
    setPos(s);
  }
  return true;
}
async function start(two, lan) {
  if (lan) {
    const r = round + 1;
    let c;
    if (net.n) {
      try {
        c = await net.next('cfg', r);
      } catch {
        return;
      }
      if (!MAPS[c.map] || !WEATHER[c.w]) {
        leave();
        return;
      }
    } else {
      c = { map: pickKey('map', MAPS), w: pickKey('w', WEATHER) };
      net.send({ t: 'cfg', r, ...c });
    }
    await travel(c.map, c.w);
    if (!net.peer) return;
  } else await travel(pickKey('map', MAPS), pickKey('w', WEATHER));
  const sid = ++sess;
  // новый бой: возвращаем чёткость, если раньше её пришлось снизить
  slow = 0.016;
  if (scale < 1) {
    scale = 1;
    size();
  }
  timers = [];
  ff = ts = 1;
  dip = 0;
  bore.visible = false;
  cam.near = 1;
  fx.p = [];
  fx.deb = [];
  shells.forEach((q) => (q.visible = false));
  torp.visible = false;
  mblur = 0;
  loose.forEach((q) => scene.remove(q.o));
  loose = [];
  fleets.flat().forEach(mend);
  planes.flat().forEach((p) => (p.G.visible = false));
  g = {
    two,
    net: !!lan,
    ars: opt.ars,
    bots: [false, !two],
    b: [newBoard(0), newBoard(1)],
    cur: 0,
    view: 0,
    phase: 'place',
    ch: [1, 1],
    st: [
      { n: 0, h: 0 },
      { n: 0, h: 0 },
    ],
    first: true,
    wpn: 'gun',
    t0: T,
  };
  fleets.flat().forEach((s, i) => {
    Object.assign(s, {
      id: i,
      hits: [],
      fires: [],
      sunk: false,
      sk: 0,
      on: true,
      aim: null,
      kick: 0,
      bad: false,
      drag: false,
    });
    s.m.ms.burn.value.forEach((b) => (b.w = 0));
    s.m.tur.forEach((t) => {
      t.rotation.y = t.userData.home;
      t.userData.br.forEach((b) => (b.rotation.x = -0.06));
    });
  });
  g.b.forEach(scatter);
  try {
    for (const p of two ? [0, 1] : [0]) {
      if (two) await curtain(p, 'Расставь корабли. Второй игрок не смотрит.');
      chk(sid);
      await placing(p);
      chk(sid);
    }
    let p = 0;
    if (lan) {
      // обмен расстановкой, правила берём у первого игрока
      const r = ++round;
      g.r = r;
      const mine = pack(g.b[0]);
      net.send({ t: 'fleet', r, s: mine, ars: opt.ars });
      $('ptl').textContent = 'Ждём друга';
      $('pl').classList.add('wait');
      snd('wait');
      const m = await net.next('fleet', r);
      $('pl').classList.remove('wait');
      chk(sid);
      if (!unpack(g.b[1], m.s)) {
        netEnd('Версии игры не совпали. Обновите страницу на обоих компах.');
        return;
      }
      const a = JSON.stringify(net.n ? m.s : mine),
        b = JSON.stringify(net.n ? mine : m.s);
      if (net.n) g.ars = !!m.ars;
      p = (h32(a + b) + r) % 2 === net.n ? 0 : 1;
      visible();
    }
    g.phase = 'play';
    hud();
    snd('start');
    music('game');
    if (two) {
      g.view = 0;
    }
    for (;;) {
      g.cur = p;
      if (g.ars && !g.again) g.ch[p] = Math.min(6, g.ch[p] + 1);
      if (two && !g.again) {
        g.cine = false;
        g.wantInput = false;
        hud();
        await curtain(p, 'Твой ход.');
        chk(sid);
      }
      g.view = two ? p : 0;
      visible();
      paint();
      let hit = false;
      if (g.net && p === 1) {
        g.cine = false;
        g.wantInput = false;
        ff = 1;
        hud();
        if (!g.again) {
          camOwn(0, 1.5);
          snd('wait');
        }
        const a = await net.next('act', g.r);
        chk(sid);
        a.x = 9 - a.x;
        a.y = 9 - a.y; // друг смотрит на поле с другой стороны
        if (
          !(a.k in COST) ||
          ![a.x, a.y].every((v) => Number.isInteger(v) && v >= 0 && v < 10) ||
          g.ch[1] < COST[a.k] ||
          (COST[a.k] && !g.ars)
        ) {
          netEnd('Пришёл неверный ход. Начните бой заново.');
          return;
        }
        g.ch[1] -= COST[a.k];
        if (a.k === 'radar') {
          snd('radar', 0.6);
          say('Друг включил радар', 1.6);
          g.again = true;
          continue;
        }
        g.cine = true;
        hud();
        hit =
          a.k === 'torp'
            ? await torpedo(1, a.x, sid)
            : a.k === 'air'
              ? await air(1, a.x, a.y, sid)
              : await volley(1, a.x, a.y, sid);
      } else if (g.bots[p]) {
        g.cine = true;
        hud();
        if (!g.again) {
          camOwn(0, 1.1);
          say('Ход противника', 1.2);
          await wait(1.15);
        }
        chk(sid);
        const b = g.b[0],
          can = g.ars && opt.lv && !b.ships.some((s) => !s.sunk && s.hits.length);
        if (can && g.ch[1] >= 4 && Math.random() < 0.5) {
          g.ch[1] -= 4;
          const i = botPick(b);
          hit = await air(1, cl(i % 10, 1, 8), cl((i / 10) | 0, 1, 8), sid);
        } else if (can && g.ch[1] >= 3 && Math.random() < 0.35) {
          g.ch[1] -= 3;
          hit = await torpedo(1, botPick(b) % 10, sid);
        } else {
          const i = botPick(b);
          hit = await volley(1, i % 10, (i / 10) | 0, sid);
        }
      } else {
        g.cine = false;
        g.wantInput = true;
        g.quiet = false;
        ff = 1;
        camAim(p, g.again ? 1.1 : 1.5);
        hud();
        if (!g.again) snd('turn');
        const a = await new Promise((r) => (inputR = r));
        inputR = null;
        chk(sid);
        if (g.net) net.send({ t: 'act', r: g.r, k: a.k, x: a.x, y: a.y });
        g.wantInput = false;
        g.cine = a.k !== 'radar';
        paint();
        hud();
        g.ch[p] -= COST[a.k];
        if (a.k === 'radar') {
          await radar(p, a.x, a.y, sid);
          g.again = true;
          g.wpn = 'gun';
          continue;
        }
        hit =
          a.k === 'torp'
            ? await torpedo(p, a.x, sid)
            : a.k === 'air'
              ? await air(p, a.x, a.y, sid)
              : await volley(p, a.x, a.y, sid);
        g.wpn = 'gun';
      }
      chk(sid);
      if (g.b[1 - p].ships.every((s) => s.sunk)) {
        await over(p, sid);
        return;
      }
      g.again = hit;
      if (!hit) p = 1 - p;
    }
  } catch (e) {
    if (!(e instanceof Stop) && e.message !== 'net') throw e;
  }
}
function netEnd(t) {
  if (!g?.net) return;
  toMenu();
  lobby(t);
}
async function over(p, sid) {
  const me = !g.bots[p];
  g.all = true;
  g.over = true;
  visible();
  hud();
  g.quiet = true;
  snd(me ? 'win' : 'lose');
  const s = any(g.b[1 - p].ships.filter((s) => s.n > 2)),
    Z = s.lz + zf(s.f);
  ff = 1;
  let a = 0;
  C.fol = (d) => {
    a += d * 0.09;
    C.p.set(s.lx + Math.cos(a) * 88, 17, Z + Math.sin(a) * 88);
    C.l.set(s.lx, 6, Z);
    C.f = 44;
  };
  await wait(2.2);
  chk(sid);
  const st = g.st[p],
    b = g.st[1 - p],
    pr = (q) => (q.n ? Math.round((q.h / q.n) * 100) : 0);
  music('menu');
  $('et').textContent = g.two ? `Победил игрок ${p + 1}` : me ? 'Флот противника на дне' : 'Наш флот на дне';
  $('ep').textContent = g.two
    ? ''
    : me
      ? 'Море твоё.'
      : g.net
        ? 'Друг оказался точнее. Реванш?'
        : 'Он оказался точнее. Реванш?';
  $('es').innerHTML = [
    [g.two ? 'Игрок 1' : 'Ты', g.st[0], 1],
    [g.two ? 'Игрок 2' : g.net ? 'Друг' : 'Противник', g.st[1], 0],
  ]
    .map(
      ([n, q, f]) =>
        `<tr><th>${n}</th><td>выстрелов ${q.n}</td><td>точность ${pr(q)}%</td><td>потоплено ${g.b[f].ships.filter((s) => s.sunk).length}</td></tr>`,
    )
    .join('');
  show('end');
}

/* ---------- Расстановка ---------- */
let drag = null;
function placing(p) {
  g.cur = g.view = p;
  g.phase = 'place';
  g.wantInput = true;
  g.cine = false;
  visible();
  paint();
  camPlace(p, 1.6);
  hud();
  return new Promise(
    (r) =>
      (g.go = () => {
        if (g.b[p].ships.some((s) => s.bad)) {
          say('Корабли не должны касаться друг друга', 2);
          return;
        }
        g.go = null;
        g.wantInput = false;
        r();
      }),
  );
}
function recheck() {
  const b = g.b[g.cur];
  b.ships.forEach((s) => (s.bad = !valid(b, s)));
  visible();
  paint();
}
function clampS(s) {
  s.x = cl(s.x, 0, s.h ? 10 - s.n : 9);
  s.y = cl(s.y, 0, s.h ? 9 : 10 - s.n);
}
function rot(s) {
  s.h = !s.h;
  clampS(s);
  setPos(s);
  snd('place');
  recheck();
}
const ray = new THREE.Raycaster();
function pick(e, f) {
  const v = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, (-e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(v, cam);
  const r = ray.ray;
  if (r.direction.y > -0.01) return null;
  const t = -r.origin.y / r.direction.y,
    x = r.origin.x + r.direction.x * t,
    z = r.origin.z + r.direction.z * t,
    X = Math.floor(x / CELL + 5),
    Y = Math.floor((z - zf(f)) / CELL + 5);
  return { x: X, y: Y, in: X >= 0 && Y >= 0 && X < 10 && Y < 10 };
}
let hov = null;
const cv = $('view');
cv.addEventListener('pointerdown', (e) => {
  initAudio();
  if (!g || paused) return;
  if (g.cine) {
    ff = 4;
    return;
  }
  if (!g.wantInput) return;
  if (g.phase === 'place') {
    const c = pick(e, g.cur);
    if (!c?.in) return;
    const s = at(g.b[g.cur], c.x, c.y);
    if (!s) return;
    if (e.button === 2) {
      rot(s);
      return;
    }
    snd('pick');
    drag = { s, dx: c.x - s.x, dy: c.y - s.y, ox: s.x, oy: s.y, mv: false };
    s.drag = true;
    try {
      cv.setPointerCapture(e.pointerId);
    } catch {}
    return;
  }
  if (e.pointerType !== 'mouse') hover(e);
  if (e.button === 2) {
    setW('gun');
    return;
  }
  if (e.pointerType === 'mouse') fire(pick(e, 1 - g.cur));
});
cv.addEventListener('pointermove', (e) => {
  mx = (e.clientX / innerWidth) * 2 - 1;
  my = (e.clientY / innerHeight) * 2 - 1;
  if (drag) {
    const c = pick(e, g.cur);
    if (!c) return;
    const s = drag.s,
      x = s.x,
      y = s.y;
    s.x = c.x - drag.dx;
    s.y = c.y - drag.dy;
    clampS(s);
    if (s.x !== x || s.y !== y) {
      drag.mv = true;
      setPos(s);
      recheck();
    }
    return;
  }
  hover(e);
});
cv.addEventListener('pointerup', (e) => {
  if (drag) {
    const d = drag,
      s = d.s;
    drag = null;
    s.drag = false;
    if (!d.mv) rot(s);
    else if (!valid(g.b[g.cur], s)) {
      s.x = d.ox;
      s.y = d.oy;
      clampS(s);
      setPos(s);
      snd('no');
    } else snd('place');
    recheck();
    return;
  }
  // пальцем: сначала выбираем клетку, потом «Огонь» или ещё раз по той же клетке
  if (e.pointerType !== 'mouse' && g?.wantInput && g.phase === 'play') {
    const c = pick(e, 1 - g.cur);
    if (!c?.in) setAim(null);
    else if (aim && aim.x === c.x && aim.y === c.y) fire(c);
    else {
      setAim(c);
      snd('pick');
    }
  }
});
addEventListener('contextmenu', (e) => e.preventDefault());
function area(c) {
  return g.wpn === 'air'
    ? cross(c.x, c.y)
    : g.wpn === 'radar'
      ? sq(c.x, c.y)
      : g.wpn === 'torp'
        ? Array.from({ length: 10 }, (_, i) => [c.x, i])
        : [[c.x, c.y]];
}
function hover(e) {
  const t = $('tag');
  if (!g || !g.wantInput || g.phase !== 'play') {
    t.hidden = true;
    return;
  }
  const f = 1 - g.cur,
    c = pick(e, f);
  if (!c?.in) {
    t.hidden = true;
    if (hov) {
      hov = null;
      paint();
    }
    return;
  }
  const k = c.x + ',' + c.y + g.wpn;
  t.hidden = false;
  t.style.transform = `translate(${Math.min(e.clientX + 18, innerWidth - 90)}px,${e.clientY - 34}px)`;
  t.textContent = g.wpn === 'torp' ? `Линия ${LET[c.x]}` : `${LET[c.x]}${c.y + 1}`;
  if (k !== hov) {
    hov = k;
    paint(area(c).map((q) => [f, q[0], q[1], g.wpn === 'gun' ? 1 : 0.6]));
  }
}
let aim = null;
function setAim(c) {
  aim = c;
  $('fire').hidden = !c;
}
function fire(c) {
  if (!c?.in || !inputR || !g?.wantInput) return;
  const f = 1 - g.cur;
  const b = g.b[f];
  if (g.wpn === 'gun' && b.shot[c.y * 10 + c.x]) {
    snd('no');
    say('Сюда уже стреляли', 1);
    return;
  }
  if (area(c).every(([a, d]) => b.shot[d * 10 + a])) {
    snd('no');
    say('Тут уже всё проверено', 1);
    return;
  }
  setAim(null);
  $('tag').hidden = true;
  hov = null;
  snd('click');
  inputR({ k: g.wpn, x: c.x, y: c.y });
}
function setW(w) {
  if (!g?.wantInput || g.phase !== 'play' || g.ch[g.cur] < COST[w]) return;
  g.wpn = w;
  hov = null;
  setAim(null);
  $('tag').hidden = true;
  snd('click');
  hud();
  paint();
}
addEventListener('keydown', (e) => {
  if (!g) return;
  if (e.code === 'Escape') pause();
  if (e.code === 'Space' && g.cine) {
    ff = 4;
    e.preventDefault();
  }
  if (e.code === 'KeyR' && drag) {
    drag.mv = true;
    rot(drag.s);
  }
  const k = { Digit1: 'gun', Digit2: 'radar', Digit3: 'torp', Digit4: 'air' }[e.code];
  if (k && g.ars) setW(k);
});

/* ---------- Экран ---------- */
let sayT = 0;
function say(t, s = 2) {
  const m = $('say');
  m.textContent = t;
  m.classList.add('on');
  clearTimeout(sayT);
  sayT = setTimeout(() => m.classList.remove('on'), (s * 1000) / Math.max(1, ff * 0.6));
}
function drawMap() {
  const c = $('map'),
    x = c.getContext('2d'),
    k = 16;
  x.clearRect(0, 0, 160, 160);
  if (!g) return;
  const b = g.b[g.view];
  x.fillStyle = 'rgba(6,20,28,.62)';
  x.fillRect(0, 0, 160, 160);
  x.fillStyle = '#dfe8e6';
  if (!g.hideMap)
    for (const s of b.ships)
      if (s.on) for (const [a, d] of cellsOf(s)) x.fillRect(a * k + 1.5, d * k + 1.5, k - 3, k - 3);
  x.strokeStyle = 'rgba(255,243,220,.22)';
  x.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    x.beginPath();
    x.moveTo(i * k, 0);
    x.lineTo(i * k, 160);
    x.moveTo(0, i * k);
    x.lineTo(160, i * k);
    x.stroke();
  }
  b.shot.forEach((v, i) => {
    const a = (i % 10) * k + 8,
      d = ((i / 10) | 0) * k + 8;
    if (v === 1) {
      x.fillStyle = 'rgba(255,243,220,.6)';
      x.beginPath();
      x.arc(a, d, 2, 0, 7);
      x.fill();
    }
    if (v > 1) {
      x.fillStyle = v === 3 ? '#5c1409' : '#ff5a30';
      x.fillRect(a - 6.5, d - 6.5, 13, 13);
      x.strokeStyle = '#fff3dc';
      x.lineWidth = 2;
      x.beginPath();
      x.moveTo(a - 4, d - 4);
      x.lineTo(a + 4, d + 4);
      x.moveTo(a + 4, d - 4);
      x.lineTo(a - 4, d + 4);
      x.stroke();
    }
  });
}
function hud() {
  if (!g?.wantInput || g.phase !== 'play') $('tag').hidden = true;
  const on = !!g && !g.over;
  $('hud').hidden = !on;
  if (!on) return;
  const pl = g.phase === 'place';
  $('hud').className = g.cine ? 'cine' : '';
  $('pl').hidden = !pl;
  $('gm').hidden = pl;
  if (pl) {
    $('ptl').textContent = g.two ? `Игрок ${g.cur + 1}, расставь флот` : 'Расставь флот';
    return;
  }
  $('tn').textContent = g.bots[g.cur]
    ? g.net
      ? 'Друг целится'
      : 'Ход противника'
    : g.two
      ? `Ход игрока ${g.cur + 1}`
      : 'Твой ход';
  $('fl').innerHTML = g.b[1 - g.view].ships
    .map((s) => `<i class="${s.sunk ? 'x' : ''}" style="--n:${s.n}"></i>`)
    .join('');
  const w = $('wp');
  w.hidden = !g.ars || !g.wantInput;
  $('chg').textContent = `Заряд ${g.ch[g.cur]} из 6`;
  for (const b of w.querySelectorAll('button')) {
    const k = b.dataset.w;
    b.disabled = g.ch[g.cur] < COST[k];
    b.setAttribute('aria-pressed', g.wpn === k);
  }
  $('skip').hidden = !g.cine;
  drawMap();
}
function show(id) {
  for (const s of ['menu', 'mode', 'setup', 'opts', 'pause', 'end', 'cur', 'lan']) $(s).hidden = s !== id;
}
function curtain(p, t) {
  show('cur');
  g.hideMap = true;
  const v = g.view;
  g.view = -1;
  visible();
  $('ct').textContent = `Ход игрока ${p + 1}`;
  $('cp').textContent = t;
  return new Promise(
    (r) =>
      ($('cb').onclick = () => {
        initAudio();
        fx.p = [];
        show(null);
        g.hideMap = false;
        g.view = p;
        r();
      }),
  );
}
function leave() {
  net.close();
  toMenu();
}
const lanView = (t, list) => {
  show('lan');
  $('ls').textContent = t;
  $('ls').hidden = !t;
  $('lg').hidden = $('lj').hidden = $('lc').hidden = !list;
  $('la').hidden = $('lh').hidden = true;
};
const link = () => {
  net.on = (k, why) => {
    if (k === 'full') lobby('В эту игру уже зашли или её закрыли.');
    if (k === 'peer') {
      round = 0;
      show(null);
      say(net.n ? 'Ты в игре' : 'Друг подключился', 2);
      snd('win', 0.4);
      paused = false;
      start(false, true);
    }
    if (k === 'lost') {
      if (g?.net) {
        const o = g.over;
        if (o && why !== 'server') $('ep').textContent = 'Друг вышел из игры.';
        else netEnd(why === 'server' ? 'Связь с игрой пропала.' : 'Друг отключился.');
      } else if (!$('lan').hidden) lobby('Не получилось подключиться. Попробуй ещё раз.');
    }
  };
};
const addr = async () => {
  const i = await Net.info(),
    here = /^(localhost|127\.)/.test(location.hostname),
    u = here ? (Array.isArray(i?.urls) ? i.urls.map(String) : []) : [location.origin];
  $('la').querySelector('b').textContent = u.join('  или  ');
  return u.length > 0;
};
// Создать игру и ждать второго
async function hostGame() {
  lanView('Игра создана. Жду второго игрока.', false);
  link();
  net.open({ map: opt.map, w: opt.w });
  const ok = await addr();
  if (!$('lan').hidden && $('lg').hidden) $('la').hidden = !ok;
}
function joinGame(q) {
  lanView('Захожу в игру', false);
  link();
  net.open({ join: q.id }, q.host);
}
// Живой список игр в сети
let lobbyN = 0;
async function lobby(msg = '') {
  const n = ++lobbyN,
    here = () => n === lobbyN && !$('lan').hidden && !$('lg').hidden;
  net.close();
  lanView(msg, true);
  $('lg').textContent = 'Ищу игры рядом';
  let old = null;
  while (here()) {
    const l = await Net.games();
    if (!here()) return;
    if (!l) {
      lanView('Чтобы играть по Wi-Fi, запусти игру через PLAY.bat.', false);
      $('lh').hidden = false;
      return;
    }
    const k = JSON.stringify(l);
    if (k !== old) {
      old = k;
      $('lg').textContent = l.length ? '' : 'Пока игр нет. Как только друг создаст игру, она появится здесь.';
      for (const q of l) {
        const b = document.createElement('button'),
          t = document.createElement('small');
        b.className = 'b two';
        b.textContent = q.name || 'Игра';
        t.textContent = `${MAPS[q.map]?.name || 'Случайная карта'}, ${(WEATHER[q.w]?.name || 'случайная погода').toLowerCase()}`;
        b.append(t);
        b.onclick = () => {
          initAudio();
          joinGame(q);
        };
        $('lg').append(b);
      }
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
function toMenu() {
  music('menu');
  ts = 1;
  dip = 0;
  bore.visible = false;
  cam.near = 1;
  $('pl').classList.remove('wait');
  sess++;
  timers = [];
  mblur = 0;
  loose.forEach((q) => scene.remove(q.o));
  loose = [];
  shells.forEach((q) => (q.visible = false));
  torp.visible = false;
  planes.flat().forEach((q) => (q.G.visible = false));
  fleets.flat().forEach(mend);
  ff = 1;
  inputR = null;
  setAim(null);
  $('tag').hidden = true;
  g = null;
  fx.p = [];
  const m = { f: 0 };
  fleets.flat().forEach((s, i) => {
    s.id = i;
    s.on = true;
    s.sunk = false;
    s.sk = 0;
    s.fires = [];
    s.hits = [];
    s.bad = false;
    s.m.ms.burn.value.forEach((b) => (b.w = 0));
    s.aim = null;
  });
  scatter({ f: 0, ships: fleets[0] });
  scatter({ f: 1, ships: fleets[1] });
  const s = fleets[0][0];
  s.h = true;
  s.flip = true;
  s.lx = 0;
  s.lz = -6;
  s.ry = -1.25;
  const e = fleets[0][1];
  e.lx = -62;
  e.lz = -74;
  e.ry = -1.1;
  const d = fleets[0][3];
  d.lx = 78;
  d.lz = -60;
  d.ry = -1.35;
  [...fleets[0], ...fleets[1]].forEach((q) => (q.m.G.visible = [s, e, d].includes(q)));
  oc.drawHull(
    0,
    [s, e, d].map((q) => ({ lx: q.lx, lz: q.lz, ry: q.ry, B: q.C.W, L: q.C.L })),
  );
  oc.drawHull(1, []);
  [s, e, d].forEach((q) => (q.aim = V(-200, 0, FZ - 260)));
  let a = 0;
  C.fol = (dt) => {
    a += dt * 0.05;
    const n = narrow();
    C.p.set(30 + Math.sin(a) * 22, 8.5 + Math.sin(a * 0.7) * 2, FZ - 6 + 66 * n);
    C.l.set(n > 1.4 ? -2 : -14, n > 1.4 ? 14 : 9.5, FZ - 14);
    C.f = 46;
  };
  C.to = null;
  hud();
  show('menu');
}
function pause() {
  if (!g || g.over || !$('cur').hidden) return;
  if (!g.net) {
    paused = true;
  }
  show('pause');
}
const on = (i, f) =>
  $(i).addEventListener('click', () => {
    initAudio();
    f();
  });
let want = 'solo';
const setup = (k) => {
  want = k;
  $('sth').textContent = { solo: 'Против бота', duo: 'С одного устройства', lan: 'Новая игра' }[k];
  $('rbot').hidden = k !== 'solo';
  $('sgo').textContent = k === 'lan' ? 'Создать игру' : 'В бой';
  sync();
  show('setup');
};
on('fire', () => fire(aim));
$('exit').hidden = APP !== 'pc';
on('exit', exit);
// Кнопка «Назад» на Android. false: мы в главном меню, приложение можно свернуть
onBack(() => {
  if (!ready || Perf.locked) return true;
  const id = ['mode', 'setup', 'opts', 'pause', 'end', 'cur', 'lan'].find((s) => !$(s).hidden);
  if (id) $({ mode: 'mb', setup: 'sb', opts: 'ob', pause: 'res', end: 'em', lan: 'lx' }[id])?.click();
  else if (g) pause();
  else return false;
  return true;
});
// видеокарта сбросила картинку (часто после сворачивания): загружаемся заново
$('view').addEventListener('webglcontextlost', () => {
  const re = () => location.reload();
  document.hidden ? document.addEventListener('visibilitychange', re, { once: true }) : re();
});
on('playb', () => show('mode'));
on('optb', () => show('opts'));
on('mb', () => show('menu'));
on('ob', () => show('menu'));
on('sb', () => (want === 'lan' ? lobby() : show('mode')));
on('solo', () => setup('solo'));
on('duo', () => setup('duo'));
on('lan_', () => lobby());
on('lc', () => setup('lan'));
on('sgo', () => {
  if (want === 'lan') hostGame();
  else {
    show(null);
    start(want === 'duo');
  }
});
on('rnd', () => {
  scatter(g.b[g.cur]);
  snd('place');
  recheck();
});
on('go', () => g.go?.());
on('pz', pause);
on('res', () => {
  paused = false;
  show(null);
});
on('quit', () => {
  paused = false;
  leave();
});
on('again', () => {
  const t = g.two,
    n = g.net;
  if (n && !net.peer) {
    toMenu();
    lobby();
    return;
  }
  show(null);
  start(t, n);
});
on('em', leave);
on('lx', leave);
on('skip', () => (ff = 4));
document.querySelectorAll('#wp button').forEach((b) => b.addEventListener('click', () => setW(b.dataset.w)));
$('maps').innerHTML = [['rnd', 'Случайно'], ...Object.entries(MAPS).map(([k, v]) => [k, v.name])]
  .map(([k, n]) => `<button data-o="map:${k}">${n}</button>`)
  .join('');
$('weas').innerHTML = [['rnd', 'Случайно'], ...Object.entries(WEATHER).map(([k, v]) => [k, v.name])]
  .map(([k, n]) => `<button data-o="w:${k}">${n}</button>`)
  .join('');
document.querySelectorAll('[data-o]').forEach((b) =>
  b.addEventListener('click', async () => {
    initAudio();
    const [k, v] = b.dataset.o.split(':');
    if (k === 'q') {
      opt.q = v;
      mem.set('q', v);
      scale = 1;
      size();
      sunL.shadow.mapSize.setScalar(QL[v][5]);
      sunL.shadow.map?.dispose();
      sunL.shadow.map = null;
    }
    if (k === 'lv') {
      opt.lv = +v;
      mem.set('lv', +v);
    }
    if (k === 'ars') {
      opt.ars = v === '1';
      mem.set('ars', opt.ars);
    }
    if (k === 'fps') setFps(v === '1');
    if (k === 'cine') {
      opt.cine = v === '1';
      mem.set('cine', opt.cine);
    }
    sync();
    if (k === 'w') {
      opt.w = v;
      mem.set('w2', v);
    }
    if (k === 'map') {
      opt.map = v;
      mem.set('map', v);
    }
    snd('click');
    sync();
  }),
);
function setFps(v) {
  opt.fps = v;
  mem.set('fps', v);
  Perf.show(v);
}
on('bn', () => Perf.run());
addEventListener('keydown', (e) => {
  if (e.code !== 'F3' || !ready) return;
  e.preventDefault();
  setFps(!opt.fps);
  sync();
});
function sync() {
  const m = {
    q: opt.q,
    w: opt.w,
    map: opt.map,
    lv: String(opt.lv),
    ars: opt.ars ? '1' : '0',
    cine: opt.cine ? '1' : '0',
    fps: opt.fps ? '1' : '0',
  };
  document.querySelectorAll('[data-o]').forEach((b) => {
    const [k, v] = b.dataset.o.split(':');
    b.setAttribute('aria-pressed', m[k] === v);
  });
  $('mpt').textContent = MAPS[opt.map]?.tag || 'Карта выпадет сама, каждый бой новая';
}
sync();
document.addEventListener('visibilitychange', () => mute(document.hidden));
for (const [k, i] of [
  ['m', 'vm'],
  ['f', 'vf'],
])
  document.querySelectorAll('.' + i).forEach((q) => {
    q.value = vol[k];
    q.oninput = () => {
      initAudio();
      setVol(k, +q.value);
      document.querySelectorAll('.' + i).forEach((z) => (z.value = q.value));
    };
    q.onchange = () => k === 'f' && snd('pick');
  });
addEventListener('pointerdown', () => initAudio(), { once: true });
Net.info().then((i) => {
  if (i && !/^(localhost|127\.)/.test(location.hostname)) $('lan_').classList.add('m');
});
window.__s = {
  frame,
  start,
  toMenu,
  get g() {
    return g;
  },
  C,
  go,
  fleets,
  setWorld,
  travel,
  get world() {
    return world;
  },
  get cur() {
    return cur;
  },
  get G3() {
    return G3;
  },
  opt,
  get fx() {
    return fx;
  },
  get oc() {
    return oc;
  },
  get cam() {
    return cam;
  },
  get inR() {
    return inputR;
  },
  setW,
  cellsOf,
  V,
  FZ,
  get post() {
    return post;
  },
  net,
  get T() {
    return T;
  },
};
boot().catch((e) => {
  console.error(e);
  if (!$('bt').textContent.startsWith('Браузер')) $('bt').textContent = 'Не загрузилось: ' + e.message;
});
