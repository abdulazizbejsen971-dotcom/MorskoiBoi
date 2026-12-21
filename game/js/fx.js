// Дым, огонь, брызги, искры, обломки.
import * as THREE from 'three';
const MAX = 2600,
  R = (a = 1, b = 0) => b + Math.random() * (a - b);
export class FX {
  constructor(R0, scene, ocean) {
    this.oc = ocean;
    this.p = [];
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.A = new Float32Array(MAX * 4);
    this.B = new Float32Array(MAX * 4);
    this.C = new Float32Array(MAX * 4);
    for (const [n, a] of [
      ['a', this.A],
      ['b', this.B],
      ['c', this.C],
    ]) {
      const q = new THREE.InstancedBufferAttribute(a, 4);
      q.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(n, q);
    }
    this.g = g;
    this.u = {
      sun: { value: new THREE.Vector3() },
      scol: { value: new THREE.Vector3() },
      amb: { value: new THREE.Vector3() },
      fl: { value: 0 },
      fogD: ocean.u.fogD,
    };
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: this.u,
      vertexShader: `attribute vec4 a,b,c;varying vec2 u;varying vec4 B,C;varying vec3 S;uniform vec3 sun;uniform float fogD;void main(){u=position.xy;B=b;C=c;vec4 p=viewMatrix*vec4(a.xyz,1.);float s=sin(b.x),k=cos(b.x);vec2 o=mat2(k,s,-s,k)*position.xy;S=(viewMatrix*vec4(sun,0.)).xyz;S.xy=mat2(k,-s,s,k)*S.xy;p.xy+=o*a.w*(c.w>2.5?vec2(.12,1.):vec2(1.));B.y*=exp(-pow(length(p.xyz)*fogD,1.35));p.z+=a.w*.25;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec2 u;varying vec4 B,C;varying vec3 S;uniform vec3 scol,amb;uniform float fl;float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}float fb(vec2 p){return vn(p)*.5+vn(p*2.1+3.)*.25+vn(p*4.3+7.)*.14+vn(p*8.7+1.)*.08;}
     void main(){float t=C.w,al=B.y,he=B.z,sd=B.w,r=length(u);if(r>1.)discard;if(t>1.5&&t<2.5){float g=pow(max(0.,1.-r),2.);gl_FragColor=vec4(C.rgb*g*al,0.);return;}if(t>2.5){float g=smoothstep(1.,0.,r)*al;gl_FragColor=vec4((amb*.8+scol*.4)*g*.7,g*.5);return;}
      float n=fb(u*1.5+sd*31.),n2=fb(u*3.6-sd*17.);float d=1.-r+(n-.48)*1.25+(n2-.48)*.5;float a=smoothstep(.12,t>.5?.75:.55,d)*al;if(a<.004)discard;vec2 gr=vec2(fb((u+vec2(.12,0.))*1.5+sd*31.)-n,fb((u+vec2(0.,.12))*1.5+sd*31.)-n);vec3 N=normalize(vec3(u*.8-gr*5.,sqrt(max(.05,1.-r*r))));float l=clamp(dot(N,normalize(S))*.55+.45,0.,1.);float th=S.z<0.?pow(1.-a,2.)*.9:0.;
      vec3 c=C.rgb*(amb*.75+scol*(l*.85+th))*(1.+fl*2.);if(he>0.){float k=clamp(he*(d*1.1+n2*.6),0.,1.6);c=mix(c,vec3(0.),min(1.,he));c+=vec3(7.5,2.1,.32)*k*k+vec3(6.,4.5,2.2)*pow(max(0.,k-.65),2.)*3.;}
      gl_FragColor=vec4(c*a,a*(he>.5?.75:1.));}`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.layers.enable(2);
    scene.add(this.mesh);
    const dg = new THREE.TetrahedronGeometry(1, 1);
    this.dm = new THREE.InstancedMesh(
      dg,
      new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 0.7, metalness: 0.4 }),
      160,
    );
    this.dm.frustumCulled = false;
    this.dm.castShadow = true;
    this.dm.layers.enable(2);
    scene.add(this.dm);
    this.deb = [];
    this.M = new THREE.Matrix4();
    this.Q = new THREE.Quaternion();
    this.E = new THREE.Euler();
    this.li = [0, 1].map(() => {
      const l = new THREE.PointLight(0xffa050, 0, 160, 1.6);
      scene.add(l);
      return { l, k: 0, d: 1 };
    });
    this.ln = 0;
  }
  add(o) {
    if (this.p.length < MAX)
      this.p.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        s: 1,
        gs: 0,
        r: R(6.28),
        vr: R(0.4, -0.4),
        a: 1,
        h: 0,
        hd: 0,
        l: 1,
        t: 0,
        g: 0,
        dr: 0,
        c: [0.5, 0.5, 0.5],
        k: 0,
        sd: Math.random(),
        ...o,
      });
  }
  light(x, y, z, k, d, c = 0xffa050) {
    const q = this.li[this.ln++ % 2];
    q.l.position.set(x, y, z);
    q.l.color.set(c);
    q.k = k;
    q.d = d;
    q.t = 0;
  }
  debris(x, y, z, n, s) {
    for (let i = 0; i < n; i++)
      this.deb.push({
        x,
        y,
        z,
        vx: R(16, -16) * s,
        vy: R(30, 9) * s,
        vz: R(16, -16) * s,
        s: R(0.7, 0.15) * s,
        r: [R(6), R(6), R(6)],
        w: [R(9, -9), R(9, -9)],
        t: 0,
        tr: Math.random() < 0.35,
      });
  }
  boom(x, y, z, s = 1, thin = 0) {
    for (let i = 0; i < 26; i++) {
      const a = R(6.28),
        v = R(9, 2) * s;
      this.add({
        x: x + R(1.5, -1.5) * s,
        y: y + R(1, 0) * s,
        z: z + R(1.5, -1.5) * s,
        vx: Math.cos(a) * v,
        vy: R(17, 3) * s,
        vz: Math.sin(a) * v,
        s: R(3.4, 1.4) * s,
        gs: R(5, 2.5) * s,
        l: R(1.5, 0.6),
        h: R(1.5, 1),
        hd: 1.35,
        dr: 2.2,
        a: 0.95,
        c: [0.06, 0.055, 0.05],
      });
    }
    for (let i = 0; i < (thin ? 6 : 20); i++) {
      const a = R(6.28),
        v = R(7, 1) * s;
      this.add({
        x,
        y: y + 1,
        z,
        vx: Math.cos(a) * v + 3,
        vy: R(16, 6) * s,
        vz: Math.sin(a) * v,
        s: R(2.6, 1.2) * s,
        gs: R(2.6, 1.3) * s,
        l: thin ? R(2.4, 1.4) : R(4.6, 2.4),
        a: thin ? 0.4 : 0.62,
        dr: 0.75,
        c: [0.1, 0.095, 0.09],
        h: 0.35,
        hd: 0.9,
      });
    }
    for (let i = 0; i < 46; i++)
      this.add({
        x,
        y,
        z,
        vx: R(30, -30) * s,
        vy: R(36, 4) * s,
        vz: R(30, -30) * s,
        s: R(0.5, 0.16) * s,
        l: R(1.8, 0.6),
        g: -16,
        k: 2,
        c: [9, 3.6, 0.8],
        dr: 0.5,
      });
    this.add({ x, y: y + 2, z, s: 13 * s, l: 0.2, k: 2, c: [6, 3.3, 1.3] });
    this.debris(x, y, z, (14 * s) | 0, s);
    this.light(x, y + 7, z, 3400 * s, 1.1);
    this.oc.splash(x, z, s * 1.1, this.T);
  }
  magazine(x, y, z) {
    this.boom(x, y, z, 2.1);
    for (let i = 0; i < 70; i++) {
      const a = R(6.28),
        q = R(1),
        up = R(34, 10);
      this.add({
        x: x + Math.cos(a) * 3,
        y: y + 2,
        z: z + Math.sin(a) * 3,
        vx: Math.cos(a) * q * 10,
        vy: up,
        vz: Math.sin(a) * q * 10,
        s: R(6, 3),
        gs: R(5, 3),
        l: R(2.8, 1.4),
        h: 1.6,
        hd: 0.85,
        dr: 1.15,
        a: 0.95,
        c: [0.06, 0.05, 0.045],
      });
    }
    for (let i = 0; i < 54; i++) {
      const a = R(6.28);
      this.add({
        x: x + Math.cos(a) * R(5),
        y: y + R(20, 4),
        z: z + Math.sin(a) * R(5),
        vx: Math.cos(a) * R(7, 1) + 4,
        vy: R(19, 9),
        vz: Math.sin(a) * R(7, 1),
        s: R(6, 3),
        gs: R(3, 1.5),
        l: R(7, 4),
        h: 0.6,
        hd: 0.5,
        dr: 0.3,
        a: 0.7,
        c: [0.07, 0.066, 0.063],
      });
    }
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * 6.28;
      this.add({
        x,
        y: 1.2,
        z,
        vx: Math.cos(a) * 46,
        vy: R(4),
        vz: Math.sin(a) * 46,
        s: 3,
        gs: 6,
        l: 1.1,
        dr: 1.6,
        a: 0.42,
        c: [0.85, 0.88, 0.9],
      });
    }
    this.debris(x, y, z, 46, 1.7);
    this.light(x, y + 14, z, 11000, 0.5);
  }
  salvo(x, z, dx, dz) {
    for (let i = 0; i < 46; i++) {
      const a = R(1.25, -1.25),
        c = Math.cos(a),
        s = Math.sin(a),
        v = R(30, 10);
      this.add({
        x: x + dx * R(5),
        y: this.oc.height(x, z) + 0.4,
        z: z + dz * R(5),
        vx: (dx * c - dz * s) * v,
        vy: R(7, 1.5),
        vz: (dz * c + dx * s) * v,
        s: R(1.4, 0.6),
        gs: R(5, 2.5),
        l: R(1.7, 0.8),
        dr: 1.7,
        g: -5,
        a: 0.5,
        c: [0.92, 0.96, 1],
      });
    }
    this.oc.splash(x + dx * 7, z + dz * 7, 1.25, this.T);
  }
  boil(x, z, r, dt) {
    if (Math.random() < dt * 26) {
      const a = R(6.28),
        q = R(r);
      this.add({
        x: x + Math.cos(a) * q,
        y: this.oc.height(x, z) + 0.2,
        z: z + Math.sin(a) * q,
        vx: R(2, -2),
        vy: R(9, 2),
        vz: R(2, -2),
        s: R(2.2, 0.8),
        gs: R(2.4, 1),
        l: R(1.8, 0.8),
        g: -9,
        a: 0.75,
        c: [0.9, 0.95, 1],
      });
    }
  }
  splash(x, z, s = 1) {
    const y = this.oc.height(x, z),
      c = [0.93, 0.97, 1];
    for (let i = 0; i < 44; i++) {
      const a = R(6.28),
        q = Math.pow(Math.random(), 2) * 3.4 * s,
        h = R(1, 0.25);
      this.add({
        x: x + Math.cos(a) * q,
        y,
        z: z + Math.sin(a) * q,
        vx: Math.cos(a) * q * 0.75,
        vy: 37 * h * s * (1 - (q * 0.12) / s),
        vz: Math.sin(a) * q * 0.75,
        s: R(1.7, 0.8) * s,
        gs: R(1.7, 0.8) * s,
        l: R(2.9, 1.8),
        g: -19,
        a: 0.9,
        c,
        dr: 0.12,
      });
    }
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * 6.28,
        v = R(15, 8) * s;
      this.add({
        x: x + Math.cos(a) * 2,
        y,
        z: z + Math.sin(a) * 2,
        vx: Math.cos(a) * v,
        vy: R(11, 4) * s,
        vz: Math.sin(a) * v,
        s: R(1.3, 0.6) * s,
        gs: 2 * s,
        l: R(1.4, 0.8),
        g: -19,
        a: 0.8,
        c,
      });
    }
    for (let i = 0; i < 12; i++)
      this.add({
        x: x + R(4, -4),
        y: y + R(12, 2) * s,
        z: z + R(4, -4),
        vy: R(2),
        vx: R(2.5, 1),
        s: 4 * s,
        gs: 2.6,
        l: R(4, 2),
        a: 0.28,
        c,
        t: -R(0.8),
      });
    for (let i = 0; i < 30; i++)
      this.add({
        x,
        y,
        z,
        vx: R(12, -12) * s,
        vy: R(33, 12) * s,
        vz: R(12, -12) * s,
        s: R(0.35, 0.12),
        l: 2.4,
        g: -19,
        a: 0.9,
        c,
      });
    this.oc.splash(x, z, s, this.T);
  }
  muzzle(p, d, s = 1) {
    for (let i = 0; i < 9; i++) {
      const v = R(38, 8) * s;
      this.add({
        x: p.x,
        y: p.y,
        z: p.z,
        vx: d.x * v + R(3, -3),
        vy: d.y * v + R(3, -1),
        vz: d.z * v + R(3, -3),
        s: R(1.5, 0.6) * s,
        gs: R(7, 3) * s,
        l: R(0.45, 0.2),
        h: 1.15,
        hd: 2.9,
        dr: 5,
        a: 0.95,
        c: [0.4, 0.33, 0.27],
      });
    }
    for (let i = 0; i < 8; i++) {
      const v = R(24, 3) * s;
      this.add({
        x: p.x,
        y: p.y,
        z: p.z,
        vx: d.x * v + R(2.5, -2.5),
        vy: d.y * v + R(2.5, -0.5),
        vz: d.z * v + R(2.5, -2.5),
        s: R(1.3, 0.6) * s,
        gs: R(3.6, 1.6) * s,
        l: R(4, 1.6),
        dr: 3,
        a: 0.6,
        c: [0.5, 0.47, 0.43],
      });
    }
    this.add({
      x: p.x + d.x * 2 * s,
      y: p.y + d.y * 2 * s,
      z: p.z + d.z * 2 * s,
      s: 4.6 * s,
      l: 0.12,
      k: 2,
      c: [5, 2.8, 1.1],
    });
    this.light(p.x + d.x * 4, p.y + 3, p.z + d.z * 4, 1500 * s, 4.5);
  }
  fire(x, y, z, s, dt, q = 1) {
    if (Math.random() < dt * 11 * q)
      this.add({
        x: x + R(1.8, -1.8) * s,
        y: y + R(0.4),
        z: z + R(1.8, -1.8) * s,
        vy: R(5, 2.4) * s,
        vx: R(1.6, 0.2),
        s: R(1.3, 0.6) * s,
        gs: R(0.7, 0.1),
        l: R(0.95, 0.5),
        h: 1.35,
        hd: 1.25,
        a: 0.85,
        c: [0.07, 0.06, 0.05],
      });
    if (Math.random() < dt * 4.2 * q)
      this.add({
        x: x + R(1, -1) * s,
        y: y + 1.8 * s,
        z: z + R(1, -1) * s,
        vy: R(6, 3.6) * s,
        vx: R(3.2, 1.6),
        vz: R(0.6, -0.6),
        s: R(1.7, 0.9) * s,
        gs: R(2.1, 1.3) * s,
        l: R(7, 4.5),
        a: 0.62,
        h: 0.3,
        hd: 0.8,
        dr: 0.12,
        c: [0.075, 0.07, 0.068],
      });
    if (Math.random() < dt * 5 * q)
      this.add({
        x: x + R(1, -1),
        y: y + 1,
        z: z + R(1, -1),
        vx: R(3, -1),
        vy: R(8, 3),
        vz: R(2, -2),
        s: R(0.17, 0.07),
        l: R(2, 0.9),
        k: 2,
        c: [8, 3, 0.6],
        g: -2,
      });
  }
  puff(x, y, z, s, dt) {
    if (Math.random() < dt * 3.2)
      this.add({
        x,
        y,
        z,
        vy: R(2.4, 1.4),
        vx: R(3, 1.8),
        vz: R(0.4, -0.4),
        s: R(0.8, 0.5) * s,
        gs: R(1.1, 0.7) * s,
        l: R(5, 3),
        a: 0.3,
        c: [0.2, 0.19, 0.19],
      });
  }
  trail(x, y, z) {
    this.add({ x, y, z, s: 0.45, gs: 0.5, l: 1.1, a: 0.32, c: [0.8, 0.8, 0.8], vx: 0.6 });
    this.add({ x, y, z, s: 0.75, l: 0.07, k: 2, c: [2.6, 1.1, 0.35] });
  }
  bubble(x, z, s) {
    const y = this.oc.height(x, z);
    this.add({
      x,
      y,
      z,
      vx: R(2, -2),
      vy: R(5, 1.5),
      vz: R(2, -2),
      s: R(1.8, 0.7) * s,
      gs: 1.3,
      l: R(1.6, 0.8),
      g: -7,
      a: 0.7,
      c: [0.9, 0.96, 1],
    });
  }
  weather(w, sun) {
    this.u.sun.value.copy(sun);
    this.u.scol.value.set(...w.col).multiplyScalar(w.night ? 0.35 : w.rain ? 0.4 : w.fog ? 0.5 : 1.5);
    this.u.amb.value.set(...w.amb);
  }
  step(dt, T, cam) {
    this.T = T;
    const f = [];
    for (const p of this.p) {
      p.t += dt;
      if (p.t > p.l) continue;
      f.push(p);
      if (p.t < 0) continue;
      const k = Math.exp(-p.dr * dt);
      p.vx *= k;
      p.vy = p.vy * k + p.g * dt;
      p.vz *= k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.r += p.vr * dt;
      p.s += p.gs * dt;
      p.h = Math.max(0, p.h - p.hd * dt);
      p.d = (p.x - cam.x) ** 2 + (p.y - cam.y) ** 2 + (p.z - cam.z) ** 2;
    }
    f.sort((a, b) => b.d - a.d);
    this.p = f;
    let n = 0;
    for (const p of f) {
      if (p.t < 0) continue;
      const i = n++ * 4,
        e = p.t / p.l,
        a = p.a * Math.min(1, p.t * 9 + 0.25) * (1 - e * e) * (p.k === 2 ? 1 - e : 1);
      this.A.set([p.x, p.y, p.z, p.s], i);
      this.B.set([p.r, a, p.h, p.sd], i);
      this.C.set([p.c[0], p.c[1], p.c[2], p.k], i);
    }
    this.g.instanceCount = n;
    for (const k of 'abc') {
      const q = this.g.attributes[k];
      q.needsUpdate = true;
    }
    this.deb = this.deb
      .filter((d) => {
        d.t += dt;
        d.vy -= 20 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        d.r[0] += d.w[0] * dt;
        d.r[1] += d.w[1] * dt;
        if (d.tr && Math.random() < dt * 22)
          this.add({ x: d.x, y: d.y, z: d.z, s: 0.5, gs: 1.1, l: 1.4, a: 0.5, h: 0.9, hd: 2.4, c: [0.09, 0.08, 0.08] });
        if (d.y < this.oc.height(d.x, d.z) - 0.3) {
          for (let i = 0; i < 3; i++)
            this.add({
              x: d.x,
              y: d.y + 0.3,
              z: d.z,
              vx: R(2, -2),
              vy: R(7, 3),
              vz: R(2, -2),
              s: 0.5,
              gs: 0.8,
              l: 0.8,
              g: -14,
              a: 0.7,
              c: [0.9, 0.95, 1],
            });
          return false;
        }
        return true;
      })
      .slice(-160);
    this.deb.forEach((d, i) => {
      this.M.compose(
        new THREE.Vector3(d.x, d.y, d.z),
        this.Q.setFromEuler(this.E.set(...d.r)),
        new THREE.Vector3(d.s, d.s * 0.4, d.s * 1.3),
      );
      this.dm.setMatrixAt(i, this.M);
    });
    this.dm.count = this.deb.length;
    this.dm.instanceMatrix.needsUpdate = true;
    this.li.forEach((q, i) => {
      q.k *= Math.exp(-q.d * 3 * dt);
      q.l.intensity = q.k;
      const u = this.oc.u;
      u.fp.value[i].set(q.l.position.x, q.l.position.y, q.l.position.z, q.k > 1 ? q.k * 0.0022 : 0);
      u.fc.value[i].set(q.l.color.r, q.l.color.g, q.l.color.b);
    });
  }
}
