// Океан: три масштаба волн считаются в текстуры каждый кадр, вода отражает небо и корабли.
import * as THREE from 'three';
import { DIR_UV } from './sky.js';
const NW = 36,
  LS = [211, 43, 7.7];
const rng = ((a) => () => {
  a = (a * 16807) % 2147483647;
  return a / 2147483647;
})(4211);
export const CELL = 20,
  FZ = 165; // размер клетки и где лежат поля
export class Ocean {
  constructor(R, scene) {
    this.R = R;
    const T = (this.res = 256);
    this.casc = LS.map((L, i) => {
      const w = [],
        th0 = 2.2,
        seen = new Set();
      let g = 0;
      while (w.length < NW && g++ < 4000) {
        const r = 1 + Math.pow(rng(), 0.8) * (i ? 10 : 11),
          a = th0 + (rng() + rng() + rng() - 1.5) * (i === 2 ? 2.6 : 1.5);
        const nx = Math.round(Math.cos(a) * r),
          nz = Math.round(Math.sin(a) * r);
        if ((!nx && !nz) || seen.has(nx + ',' + nz)) continue;
        seen.add(nx + ',' + nz);
        const kx = (nx * 6.28318) / L,
          kz = (nz * 6.28318) / L,
          k = Math.hypot(kx, kz);
        w.push({ kx, kz, k, a: Math.pow(k, -1.55) * (0.5 + rng()), ph: rng() * 6.283, om: Math.sqrt(9.81 * k) });
      }
      const s = Math.sqrt(w.reduce((s, q) => s + q.a * q.a * q.k * q.k * 0.5, 0)),
        tg = [0.085, 0.115, 0.12][i];
      w.forEach((q) => (q.a0 = (q.a * tg) / s));
      const rt = () => {
        const t = new THREE.WebGLRenderTarget(T, T, {
          type: THREE.HalfFloatType,
          depthBuffer: false,
          generateMipmaps: true,
          minFilter: THREE.LinearMipmapLinearFilter,
        });
        t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping;
        t.texture.anisotropy = 8;
        return t;
      };
      return { L, w, u: w.map(() => new THREE.Vector4()), d: i < 2 ? rt() : null, n: rt() };
    });
    const V = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      mk = (b) =>
        new THREE.ShaderMaterial({
          vertexShader: V,
          depthTest: false,
          blending: THREE.NoBlending,
          uniforms: { w: { value: null }, L: { value: 1 }, ch: { value: 1 } },
          fragmentShader: `precision highp float;varying vec2 v;uniform vec4 w[${NW}];uniform float L,ch;void main(){vec2 p=v*L;vec4 o=vec4(0.);float xx=0.,zz=0.,xz=0.;for(int i=0;i<${NW};i++){float t=w[i].x*p.x+w[i].y*p.y+w[i].w,s=sin(t),c=cos(t),k=length(w[i].xy),a=w[i].z;${b}`,
        });
    this.mD = mk('o.xz-=ch*w[i].xy/k*a*s;o.y+=a*c;}gl_FragColor=o;}');
    this.mN = mk(
      'o.xy-=a*w[i].xy*s;float q=ch*a*c/k;xx+=q*w[i].x*w[i].x;zz+=q*w[i].y*w[i].y;xz+=q*w[i].x*w[i].y;}float J=(1.-xx)*(1.-zz)-xz*xz;gl_FragColor=vec4(o.xy,J,dot(o.xy,o.xy));}',
    );
    this.sc = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.q.frustumCulled = false;
    this.sc.add(this.q);
    const gt = () => {
      const t = new THREE.DataTexture(new Uint8Array(400), 10, 10);
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.needsUpdate = true;
      return t;
    };
    this.grid = [gt(), gt()];
    this.hull = [0, 1].map(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 512;
      const t = new THREE.CanvasTexture(c);
      t.flipY = false;
      return { c, t };
    });
    this.refRT = new THREE.WebGLRenderTarget(16, 16, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    this.refCam = new THREE.PerspectiveCamera();
    const c = this.casc;
    this.u = {
      d0: { value: c[0].d.texture },
      d1: { value: c[1].d.texture },
      n0: { value: c[0].n.texture },
      n1: { value: c[1].n.texture },
      n2: { value: c[2].n.texture },
      sky: { value: null },
      ref: { value: this.refRT.texture },
      rVP: { value: new THREE.Matrix4() },
      sun: { value: new THREE.Vector3() },
      scol: { value: new THREE.Vector3() },
      deep: { value: new THREE.Vector3() },
      sss: { value: new THREE.Vector3() },
      amb: { value: new THREE.Vector3() },
      T: { value: 0 },
      fl: { value: 0 },
      g0: { value: this.grid[0] },
      g1: { value: this.grid[1] },
      h0: { value: this.hull[0].t },
      h1: { value: this.hull[1].t },
      gOn: { value: new THREE.Vector2() },
      sp: { value: Array.from({ length: 14 }, () => new THREE.Vector4(0, 0, -99, 0)) },
      fp: { value: [new THREE.Vector4(), new THREE.Vector4()] },
      fc: { value: [new THREE.Vector3(), new THREE.Vector3()] },
      cen: { value: new THREE.Vector2() },
      hs: { value: 1 },
      shM: { value: null },
      shX: { value: new THREE.Matrix4() },
      shN: { value: 0 },
      land: { value: null },
      landK: { value: 0 },
      fogD: { value: 0.00042 },
    };
    const NR = 300,
      NA = 360,
      pos = new Float32Array(NR * NA * 3),
      ix = [];
    for (let r = 0; r < NR; r++)
      for (let a = 0; a < NA; a++) {
        const t = r / (NR - 1),
          R0 = 0.5 + t * 110 + Math.pow(t, 7) * 9000 + Math.pow(t, 3) * 420,
          th = (a / NA) * 6.28318;
        pos.set([Math.cos(th) * R0, 0, Math.sin(th) * R0], (r * NA + a) * 3);
        if (r < NR - 1) {
          const b = (a + 1) % NA,
            i = r * NA + a,
            j = r * NA + b;
          ix.push(i, j, i + NA, j, j + NA, i + NA);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(ix);
    const m = (this.mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      side: THREE.DoubleSide,
      vertexShader: `uniform sampler2D d0,d1;uniform vec2 cen;uniform mat4 rVP;uniform vec4 sp[14];uniform float T;varying vec3 P;varying vec2 q;varying vec4 rp;varying float H;
     void main(){vec2 x=position.xz+cen;float r=length(position.xz);float f0=smoothstep(1700.,500.,r),f1=smoothstep(330.,90.,r);q=x;vec3 D=texture2D(d0,x/${LS[0]}.).xyz*f0+texture2D(d1,x/${LS[1]}.).xyz*f1;
      for(int i=0;i<14;i++){float a=T-sp[i].z;if(a<5.&&sp[i].w>0.){float l=distance(x,sp[i].xy);float w=a*13.;D.y+=sp[i].w*sin((l-w)*.55)*exp(-abs(l-w)*.13)*exp(-a*.75)*1.7*smoothstep(0.,.15,a);}}
      P=vec3(x.x+D.x,D.y,x.y+D.z);H=D.y;rp=rVP*vec4(P.x,0.,P.z,1.);gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
      fragmentShader:
        DIR_UV +
        `precision highp float;varying vec3 P;varying vec2 q;varying vec4 rp;varying float H;uniform sampler2D n0,n1,n2,sky,ref,g0,g1,h0,h1;uniform vec3 sun,scol,deep,sss,amb;uniform float T,fl,hs;uniform vec2 gOn;uniform vec4 sp[14],fp[2];uniform vec3 fc[2];uniform sampler2D land;uniform float landK,fogD;uniform sampler2D shM;uniform mat4 shX;uniform float shN;
     float unp(vec4 v){return dot(v,vec4(.99609375/16777216.,.99609375/65536.,.99609375/256.,.99609375));}
     float shd(vec3 p,vec2 j){if(shN<1.)return 1.;vec4 c=shX*vec4(p,1.);c.xyz/=c.w;if(c.x<.01||c.y<.01||c.x>.99||c.y>.99||c.z>1.)return 1.;float s=0.;for(int i=0;i<8;i++){float a=float(i)*2.4+j.x*6.28;vec2 o=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/8.)*3.2/shN;s+=step(c.z-.0015,unp(texture2D(shM,c.xy+o)));}return s/8.;}
     float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
     float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
     float bx(vec2 p,vec2 b){p=abs(p)-b;return length(max(p,0.))+min(max(p.x,p.y),0.);}
     void field(sampler2D g,vec2 c,float on,inout vec3 col,inout vec3 em){vec2 u=(P.xz-c)/${CELL}.;vec2 k=u+5.;float w=max(fwidth(k.x),fwidth(k.y));float bd=abs(bx(u,vec2(5.)));float br=smoothstep(.035+w,.018,bd);if(on<.01)return;
       if(k.x>0.&&k.y>0.&&k.x<10.&&k.y<10.){vec2 id=floor(k),f=fract(k)-.5;vec4 s=texelFetch(g,ivec2(id),0)*255.;float st=floor(s.r+.5),hv=s.g/255.,sh=s.b/255.;float ln=max(smoothstep(.5-.012-w*1.1,.5-.004,abs(f.x)),smoothstep(.5-.012-w*1.1,.5-.004,abs(f.y)));
        em+=vec3(1.,.93,.78)*ln*.2*on;float a=w*1.2;float r=length(f);
        if(st==1.){float o=smoothstep(a,0.,abs(r-.17)-.022);col=mix(col,vec3(.9,.95,1.)*(amb+.35),o*on*.85);}
        if(st==2.||st==3.){vec2 d=abs(f);float x=smoothstep(a,0.,max(abs(d.x-d.y)*.707-.028,max(d.x,d.y)-.27));vec3 rc=st==2.?vec3(2.6,.42,.12):vec3(.9,.12,.06);em+=rc*(x*(.8+.25*sin(T*5.))+.13*smoothstep(.72,.2,max(d.x,d.y)*1.4))*on;}
        if(st==5.){float pu=fract(T*.8);em+=vec3(.15,1.5,1.1)*(smoothstep(a,0.,r-.09)+smoothstep(.05+a,0.,abs(r-pu*.45))*(1.-pu))*on;}
        if(st==6.)em+=vec3(.1,.55,.45)*smoothstep(a,0.,r-.05)*on;
        if(sh>.1){vec3 c2=sh>.7?vec3(1.7,.2,.08):vec3(.25,.85,.75);float bb=bx(f,vec2(.45));em+=c2*(.13+.7*smoothstep(.03+a,0.,abs(bb)))*on;}
        if(hv>.1){vec3 hc=hv>.8?vec3(1.9,1.35,.6):vec3(1.5,.7,.25);float bb=bx(f,vec2(.42));float cr=smoothstep(.03+a,0.,abs(bb))*step(.2,min(abs(f.x),abs(f.y))+.0*bb);em+=hc*(cr*1.2+.16+.2*smoothstep(.06,.0,r)+.1*sin(T*6.))*on;}}
       em+=vec3(1.,.86,.6)*br*.55*on;}
     float hull(sampler2D t,vec2 c){vec2 u=(P.xz-c)/220.+.5;if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)return 0.;return texture2D(t,u).r;}
     void main(){vec3 V=cameraPosition-P;float dist=length(V);V/=dist;vec4 a0=texture2D(n0,q/${LS[0]}.),a1=texture2D(n1,q/${LS[1]}.),a2=texture2D(n2,q/${LS[2]}),a3=texture2D(n2,q.yx/19.3+.37);
      float f2=smoothstep(420.,20.,dist);vec2 S=a0.xy+a1.xy*smoothstep(1800.,200.,dist)+a2.xy*f2*.9+a3.xy*.55*smoothstep(900.,60.,dist);if(dist<220.){float nr=smoothstep(220.,15.,dist);S+=(texture2D(n2,q*mat2(.8,.6,-.6,.8)/8.7+T*vec2(.012,.007)).xy*.85+texture2D(n2,q*mat2(.28,.96,-.96,.28)/3.9-T*vec2(.017,.021)).xy*.6*smoothstep(90.,8.,dist))*nr;}float fo=0.;
      for(int i=0;i<14;i++){float a=T-sp[i].z;if(a<16.&&sp[i].w>0.){vec2 e=P.xz-sp[i].xy;float l=length(e),w=a*13.;S+=e/(l+.01)*cos((l-w)*.55)*exp(-abs(l-w)*.13)*exp(-a*.75)*.55*sp[i].w;float rr=(5.+9.*(1.-exp(-a*.9)))*sp[i].w;fo+=smoothstep(rr,rr*.35,l+fb(P.xz*.35)*5.-2.)*exp(-a*.2)*1.15*smoothstep(0.,.2,a);fo+=exp(-abs(l-w)*.5)*exp(-a*1.1)*.7*sp[i].w;}}
      float hl=hull(h0,vec2(0.,${FZ}.))+hull(h1,vec2(0.,-${FZ}.));fo+=smoothstep(.3,.6,hl)*smoothstep(1.,.7,hl)*.85;
      vec3 N=normalize(vec3(-S.x,1.,-S.y));float var=clamp(a0.w*0.+dist*.00004,0.,.05)+.0025;
      float NV=max(dot(N,V),.02);vec3 Rf=reflect(-V,N);Rf.y=abs(Rf.y)+.015;Rf=normalize(Rf);float al=sqrt(var);float F=.02+.98*pow(1.-NV,5.)/(1.+dist*.0009);
      vec3 sk=textureLod(sky,dirUV(Rf),1.+min(4.,dist*.006)).rgb*(1.+fl*3.);
      vec2 ru=rp.xy/rp.w*.5+.5;ru+=vec2(-S.x,-S.y)*vec2(.05,.09)*min(1.,60./dist+.25);vec4 rr=textureLod(ref,ru,clamp(dist*.006,0.,2.5));if(rp.w>0.)sk=mix(sk,rr.rgb/max(rr.a,.01),clamp(rr.a,0.,1.));
      // рассеяние света в гребнях
      float back=pow(max(dot(V,-normalize(vec3(sun.x,0.05,sun.z))),0.),3.);vec3 wat=deep*(amb*1.6+scol*.4)+sss*(max(0.,H*.42/hs+.35)*back*scol*1.5+max(0.,.12+H*.12/hs)*amb*.55+pow(max(dot(N,V),0.),2.)*.05*amb);
      vec2 lu=P.xz/2600.+.5;vec4 ld=vec4(0.);if(landK>0.&&lu.x>0.&&lu.y>0.&&lu.x<1.&&lu.y<1.)ld=texture2D(land,lu);{float sh_=ld.r*landK;wat=mix(wat,mix(vec3(.02,.3,.3),vec3(.42,.6,.42),smoothstep(.45,1.,ld.r))*(amb*.75+scol*.34),smoothstep(.0,.9,sh_)*.9);float b_=sin(ld.r*34.-T*1.1+fb(P.xz*.05)*5.);fo+=ld.g*(.55+.6*smoothstep(.2,1.,b_))*1.2;}vec3 col=mix(wat,sk,F);vec3 Hv=normalize(V+sun);float nh=max(dot(N,Hv),0.),a_=max(al*al*1.2,.0016);float D=a_/(3.14159*pow(nh*nh*(a_-1.)+1.,2.));float fr=.02+.98*pow(1.-max(dot(Hv,V),0.),5.);float sh=shd(P+vec3(0.,.3,0.),vec2(h2(gl_FragCoord.xy),0.));col*=mix(.62,1.,sh);col+=sh*scol*min(D*fr*.25/max(.12,NV),60.)*smoothstep(-.02,.05,sun.y)*2.6*(1.-clamp(rr.a,0.,1.)*.9);
      for(int i=0;i<2;i++)if(fp[i].w>0.){vec3 e=fp[i].xyz-P;float d=length(e);e/=d;vec3 h=normalize(V+e);col+=fc[i]*fp[i].w*(pow(max(dot(N,h),0.),90.)*2.2+max(dot(N,e),0.)*.05)/(1.+d*d*.0012);}
      float J=a0.z*a1.z;float br=fb(P.xz*.55+T*.08),b2=fb(P.xz*2.3-T*.05);{vec2 wd=vec2(-.59,.81);vec2 sq=vec2(dot(P.xz,wd)*.045,dot(P.xz,vec2(wd.y,-wd.x))*.42);float st=fb(sq+vec2(T*.03,0.));fo+=smoothstep(.56,.8,st)*.15*smoothstep(700.,60.,dist)*min(hs,1.6);}fo+=smoothstep(.72,.35,J)*1.1*smoothstep(1500.,100.,dist)+smoothstep(.62,.25,J)*.6;float b3=.5;if(dist<150.)b3=mix(.5,fb(P.xz*8.5+S*.6),smoothstep(150.,25.,dist));fo*=smoothstep(.28,.66,br*.6+b2*.5+(b3-.5)*.55+min(fo,1.6)*.22)*(.72+.56*b3);fo=clamp(fo,0.,1.);
      col=mix(col,(amb*.95+scol*max(dot(N,sun)*.6+.25,0.)*.75*sh)*(.6+.4*b2+.2)*(1.+fl*2.),fo*.88);
      vec3 em=vec3(0.);field(g0,vec2(0.,${FZ}.),gOn.x,col,em);field(g1,vec2(0.,-${FZ}.),gOn.y,col,em);col+=em;
      float fg=1.-exp(-pow(dist*fogD,1.35));vec3 hz=textureLod(sky,dirUV(normalize(vec3(-V.x,.012+.7*pow(1.-min(1.,length(V.xz)),2.),-V.z))),3.).rgb*(1.+fl*2.);col=mix(col,hz,fg);gl_FragColor=vec4(col,1.);}`,
    }));
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(1);
    scene.add(this.mesh);
    this.si = 0;
  }
  weather(w, sky, mp) {
    const wv = w.wave * (mp?.wave ?? 1);
    const u = this.u;
    u.sky.value = sky.rt.texture;
    u.sun.value.copy(sky.sun);
    u.scol.value.set(...w.col).multiplyScalar(w.night ? 0.7 : w.rain ? 0.45 : w.fog ? 0.5 : 1.5);
    u.deep.value.set(...w.deep);
    u.sss.value.set(...w.sss);
    if (mp) {
      u.deep.value.multiply(new THREE.Vector3(...mp.td));
      u.sss.value.multiply(new THREE.Vector3(...mp.ts));
    }
    u.fogD.value = w.fog || 0.00042;
    u.amb.value.set(...w.amb);
    u.hs.value = wv;
    this.casc.forEach((c, i) => c.w.forEach((q) => (q.a = q.a0 * (i < 2 ? wv : 1 + (w.wave - 1) * 0.4))));
  }
  splash(x, z, s, T) {
    this.u.sp.value[this.si++ % 14].set(x, z, T, s);
  }
  height(x, z) {
    let h = 0;
    for (const q of this.casc[0].w) h += q.a * Math.cos(q.kx * x + q.kz * z + q.cp);
    return h;
  }
  slope(x, z) {
    let a = 0,
      b = 0;
    for (const q of this.casc[0].w) {
      if (q.k > 0.32) continue;
      const s = -q.a * Math.sin(q.kx * x + q.kz * z + q.cp);
      a += s * q.kx;
      b += s * q.kz;
    }
    return [a, b];
  }
  drawHull(f, ships) {
    const h = this.hull[f],
      x = h.c.getContext('2d'),
      k = 512 / 220;
    x.filter = 'none';
    x.fillStyle = '#000';
    x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#fff';
    x.filter = 'blur(4px)';
    for (const s of ships) {
      x.save();
      x.translate(s.lx * k + 256, s.lz * k + 256);
      x.rotate(-s.ry);
      x.beginPath();
      x.ellipse(0, 0, s.B * 0.5 * k + 2, s.L * 0.5 * k + 2, 0, 0, 7);
      x.fill();
      x.restore();
    }
    x.filter = 'none';
    h.t.needsUpdate = true;
  }
  setCell(f, x, y, st, hv = 0, sh = 0) {
    const d = this.grid[f].image.data,
      i = (y * 10 + x) * 4;
    d[i] = st;
    d[i + 1] = hv * 255;
    d[i + 2] = sh * 255;
    d[i + 3] = 255;
    this.grid[f].needsUpdate = true;
  }
  update(T) {
    const R = this.R;
    this.u.T.value = T;
    for (const c of this.casc) {
      c.w.forEach((q, i) => {
        q.cp = (q.ph - q.om * T) % 6.283185;
        c.u[i].set(q.kx, q.kz, q.a, q.cp);
      });
      for (const [m, t] of [
        [this.mD, c.d],
        [this.mN, c.n],
      ]) {
        if (!t) continue;
        m.uniforms.w.value = c.u;
        m.uniforms.L.value = c.L;
        m.uniforms.ch.value = 0.95;
        this.q.material = m;
        m.uniformsNeedUpdate = true;
        R.setRenderTarget(t);
        R.render(this.sc, this.cam);
      }
    }
    R.setRenderTarget(null);
  }
  reflect(scene, cam, w, h) {
    const R = this.R,
      r = this.refRT;
    w = Math.max(16, w >> 1);
    h = Math.max(16, h >> 1);
    if (r.width !== w || r.height !== h) r.setSize(w, h);
    const c = this.refCam,
      p = cam.position,
      f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion),
      u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    c.position.set(p.x, -p.y, p.z);
    c.up.set(u.x, -u.y, u.z);
    c.lookAt(p.x + f.x, -(p.y + f.y), p.z + f.z);
    c.projectionMatrix.copy(cam.projectionMatrix);
    c.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    c.updateMatrixWorld();
    c.layers.set(2);
    this.u.rVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const bg = scene.background;
    scene.background = null;
    R.setClearColor(0, 0);
    R.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.15)];
    R.setRenderTarget(r);
    R.clear();
    R.render(scene, c);
    R.clippingPlanes = [];
    R.setRenderTarget(null);
    scene.background = bg;
    this.u.cen.value.set(p.x, p.z);
  }
}
