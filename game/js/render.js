import * as THREE from 'three';
const V = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class Post {
  constructor(R) {
    this.R = R;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.q.frustumCulled = false;
    this.sc = new THREE.Scene();
    this.sc.add(this.q);
    const M = (f, u) =>
        new THREE.ShaderMaterial({
          vertexShader: V,
          fragmentShader: 'precision highp float;varying vec2 v;' + f,
          uniforms: u,
          depthTest: false,
          depthWrite: false,
          blending: THREE.NoBlending,
        }),
      v2 = () => ({ value: new THREE.Vector2() });
    this.down = M(
      `uniform sampler2D t;uniform vec2 p;uniform float th;vec3 s(vec2 o){vec3 c=min(texture2D(t,v+o*p).rgb,vec3(30.));if(th>0.){float l=max(c.r,max(c.g,c.b));c*=max(0.,l-th)/(l+.001);}return c;}void main(){gl_FragColor=vec4(s(vec2(0))*.25+(s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1)))*.125+(s(vec2(2,0))+s(vec2(-2,0))+s(vec2(0,2))+s(vec2(0,-2)))*.0625,1.);}`,
      { t: { value: null }, p: v2(), th: { value: 0 } },
    );
    this.up = M(
      `uniform sampler2D t,b;uniform vec2 p;void main(){vec3 c=vec3(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)c+=texture2D(t,v+vec2(x,y)*p).rgb*(x==0?2.:1.)*(y==0?2.:1.);gl_FragColor=vec4(texture2D(b,v).rgb+c/16.*.85,1.);}`,
      { t: { value: null }, b: { value: null }, p: v2() },
    );
    // затенение в углах и под деталями (по глубине)
    this.ao = M(
      `uniform sampler2D d;uniform vec4 k;uniform vec2 p;float z(vec2 u){float q=texture2D(d,u).r;return k.x*k.y/(k.y-q*(k.y-k.x));}vec3 P(vec2 u,float w){return vec3((u*2.-1.)*k.zw*w,-w);}
   void main(){float w=z(v);if(w>420.){gl_FragColor=vec4(1.);return;}vec3 o=P(v,w);vec2 e=p;float zr=z(v+vec2(e.x,0.)),zl=z(v-vec2(e.x,0.)),zu=z(v+vec2(0.,e.y)),zd=z(v-vec2(0.,e.y));vec3 dx=abs(zr-w)<abs(zl-w)?P(v+vec2(e.x,0.),zr)-o:o-P(v-vec2(e.x,0.),zl),dy=abs(zu-w)<abs(zd-w)?P(v+vec2(0.,e.y),zu)-o:o-P(v-vec2(0.,e.y),zd);vec3 n=normalize(cross(dx,dy));
    float a=0.,h=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.28;float R=1.9;for(int i=0;i<12;i++){float f=(float(i)+.5)/12.,g=float(i)*2.4+h;vec2 u=v+vec2(cos(g),sin(g))*f*R/(w*k.zw)*.5;vec3 q=P(u,z(u))-o;float l=length(q);a+=max(0.,dot(q,n)/(l+.05)-.12)*smoothstep(R*1.7,R*.3,l);}gl_FragColor=vec4(vec3(clamp(1.-a/12.*2.5,0.,1.)),1.);}`,
      { d: { value: null }, k: { value: new THREE.Vector4() }, p: v2() },
    );
    this.fin = M(
      `uniform sampler2D t,b,m,ao;uniform float mb,aoK,dip;uniform float T,ex,fl,sv,bars,rain,sat;uniform vec2 sp,px;uniform vec3 sc;vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}float h(vec2 a){return fract(sin(dot(a,vec2(12.98,78.23)))*43758.55);}
   void main(){vec2 d=v-.5;float r=dot(d,d);vec2 w=vec2(0.);vec3 c=vec3(texture2D(t,v+w).r,texture2D(t,v).g,texture2D(t,v-w).b);vec3 nb=(texture2D(t,v+vec2(px.x,0.)).rgb+texture2D(t,v-vec2(px.x,0.)).rgb+texture2D(t,v+vec2(0.,px.y)).rgb+texture2D(t,v-vec2(0.,px.y)).rgb)*.25;vec3 sp_=min(c,vec3(4.))-min(nb,vec3(4.));c+=clamp(sp_*.45,-.12,.12);if(aoK>0.){float o=0.;for(int y=0;y<2;y++)for(int x=0;x<2;x++)o+=texture2D(ao,v+(vec2(x,y)-.5)*px*3.).r;o*=.25;c*=mix(1.,o,aoK*smoothstep(3.,.6,max(c.r,c.g)));}if(mb>.01){vec3 g=c;float j=h(v*vec2(731.,411.)+fract(T));for(int i=1;i<9;i++)g+=texture2D(t,v-d*(float(i)+j-.5)*.0135*mb*smoothstep(.0,.16,r)).rgb;c=g/9.;}c+=texture2D(b,v).rgb*.1;
    if(sv>.01){vec2 s=(sp-v)/28.;vec2 q=v+s*h(v*vec2(811.,633.)+fract(T));vec3 g=vec3(0.);float k=1.;for(int i=0;i<28;i++){g+=min(texture2D(m,clamp(q,0.,1.)).rgb,vec3(5.))*k;q+=s;k*=.955;}c+=g/28.*sv*.2*smoothstep(1.1,.0,length((sp-v)*vec2(px.y/px.x,1.)));}
    if(rain>0.){vec2 u=vec2(v.x*px.y/px.x,v.y);for(int i=0;i<3;i++){float f=float(i),z=16.+f*15.;vec2 q=vec2(u.x*z+u.y*(2.+f),u.y*(1.6+f*.5)+T*(4.5+f));float k=h(vec2(floor(q.x),f+floor(q.y)));c+=vec3(.55,.65,.72)*smoothstep(.5,.0,abs(fract(q.x)-.5)*5.)*smoothstep(.86,1.,k)*smoothstep(0.,.5,fract(q.y))*smoothstep(1.,.6,fract(q.y))*.1*rain;}}
    c*=ex*(1.+fl);c=aces(c);float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,sat);c=mix(c*vec3(.95,1.,1.07),c*vec3(1.04,1.,.95),smoothstep(0.,.6,l));c=pow(c,vec3(1./2.2));c*=1.-smoothstep(.16,.75,r)*.55;c+=(h(v*vec2(913.,771.)+fract(T)*61.)-.5)*.022;c*=1.-dip;c*=smoothstep(bars-.0005,bars,min(v.y,1.-v.y)+.0004);gl_FragColor=vec4(c,1.);}`,
      {
        t: { value: null },
        b: { value: null },
        m: { value: null },
        ao: { value: null },
        mb: { value: 0 },
        dip: { value: 0 },
        aoK: { value: 1 },
        T: { value: 0 },
        ex: { value: 1 },
        fl: { value: 0 },
        sv: { value: 0 },
        bars: { value: 0 },
        rain: { value: 0 },
        sat: { value: 1.1 },
        sp: v2(),
        px: v2(),
        sc: { value: new THREE.Vector3() },
      },
    );
  }
  size(w, h, s) {
    this.hdr?.dispose();
    this.m?.concat(this.u).forEach((t) => t.dispose());
    this.w = w;
    this.h = h;
    const o = { type: THREE.HalfFloatType };
    this.hdr = new THREE.WebGLRenderTarget(w, h, { ...o, samples: s });
    this.hdr.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.aoT?.dispose();
    this.aoT = new THREE.WebGLRenderTarget(Math.max(2, w >> 1), Math.max(2, h >> 1), { depthBuffer: false });
    this.m = [];
    let a = w,
      b = h;
    for (let i = 0; i < 6; i++) {
      a = Math.max(2, a >> 1);
      b = Math.max(2, b >> 1);
      this.m.push(new THREE.WebGLRenderTarget(a, b, { ...o, depthBuffer: false }));
    }
    this.u = this.m
      .slice(0, 5)
      .map((t) => new THREE.WebGLRenderTarget(t.width, t.height, { ...o, depthBuffer: false }));
  }
  pass(m, t) {
    this.q.material = m;
    this.R.setRenderTarget(t);
    this.R.render(this.sc, this.cam);
  }
  render(scene, cam) {
    const H = this.hdr;
    this.R.setRenderTarget(H);
    this.R.render(scene, cam);
    {
      const a = this.ao.uniforms,
        q = Math.tan((cam.fov * Math.PI) / 360);
      a.d.value = H.depthTexture;
      a.k.value.set(cam.near, cam.far, q * cam.aspect, q);
      a.p.value.set(1 / this.w, 1 / this.h);
      if (this.fin.uniforms.aoK.value > 0) this.pass(this.ao, this.aoT);
    }
    let s = H;
    this.m.forEach((t, i) => {
      this.down.uniforms.t.value = s.texture;
      this.down.uniforms.p.value.set(1 / s.width, 1 / s.height);
      this.down.uniforms.th.value = i ? 0 : 1.1;
      this.pass(this.down, t);
      s = t;
    });
    for (let i = 4; i >= 0; i--) {
      this.up.uniforms.t.value = s.texture;
      this.up.uniforms.b.value = this.m[i].texture;
      this.up.uniforms.p.value.set(1 / s.width, 1 / s.height);
      this.pass(this.up, this.u[i]);
      s = this.u[i];
    }
    const f = this.fin.uniforms;
    f.t.value = H.texture;
    f.b.value = s.texture;
    f.m.value = this.m[1].texture;
    f.ao.value = this.aoT.texture;
    f.px.value.set(1 / this.w, 1 / this.h);
    this.pass(this.fin, null);
  }
}
