// Небо: объёмные облака считаются лучами один раз при загрузке и ложатся в текстуру.
import * as THREE from 'three';
export const WEATHER = {
  day: {
    name: 'Ясный день',
    sun: [-0.5, 0.5, -0.7],
    col: [1, 0.94, 0.84],
    pow: 14,
    zen: [0.085, 0.21, 0.52],
    hor: [0.5, 0.66, 0.82],
    back: [0.36, 0.5, 0.68],
    cov: 0.52,
    dark: 0.3,
    wave: 0.8,
    deep: [0.005, 0.04, 0.07],
    sss: [0.03, 0.22, 0.2],
    exp: 0.58,
    amb: [0.4, 0.5, 0.66],
  },
  sunset: {
    name: 'Закат',
    sun: [-0.62, 0.085, -0.78],
    col: [1, 0.5, 0.2],
    pow: 26,
    zen: [0.1, 0.2, 0.4],
    hor: [0.95, 0.5, 0.27],
    back: [0.32, 0.3, 0.44],
    cov: 0.5,
    dark: 0.55,
    wave: 1,
    deep: [0.006, 0.035, 0.05],
    sss: [0.03, 0.2, 0.17],
    exp: 0.8,
    amb: [0.42, 0.45, 0.62],
  },
  storm: {
    name: 'Шторм',
    sun: [0.45, 0.42, -0.79],
    col: [0.62, 0.72, 0.82],
    pow: 7,
    zen: [0.13, 0.17, 0.21],
    hor: [0.36, 0.41, 0.44],
    back: [0.25, 0.3, 0.33],
    cov: 0.2,
    dark: 1.5,
    wave: 1.9,
    deep: [0.008, 0.03, 0.036],
    sss: [0.03, 0.13, 0.12],
    exp: 1.25,
    amb: [0.42, 0.5, 0.56],
    rain: 1,
  },
  fog: {
    name: 'Туман',
    sun: [-0.3, 0.34, -0.89],
    col: [0.95, 0.92, 0.86],
    pow: 5,
    zen: [0.4, 0.45, 0.48],
    hor: [0.58, 0.62, 0.63],
    back: [0.5, 0.55, 0.57],
    cov: 0.36,
    dark: 0.75,
    wave: 0.5,
    deep: [0.012, 0.034, 0.04],
    sss: [0.03, 0.11, 0.1],
    exp: 0.95,
    amb: [0.48, 0.53, 0.56],
    fog: 0.0026,
  },
  night: {
    name: 'Ночь',
    sun: [-0.38, 0.36, -0.85],
    col: [0.5, 0.68, 1],
    pow: 3.4,
    zen: [0.008, 0.014, 0.034],
    hor: [0.035, 0.055, 0.095],
    back: [0.018, 0.028, 0.055],
    cov: 0.56,
    dark: 0.8,
    wave: 0.85,
    deep: [0.001, 0.005, 0.01],
    sss: [0.004, 0.02, 0.028],
    exp: 1.9,
    amb: [0.05, 0.075, 0.13],
    night: 1,
  },
};
export const DIR_UV = `vec2 dirUV(vec3 d){return vec2(atan(d.z,d.x)*.15915494+.5,sqrt(clamp(asin(clamp(d.y,0.,1.))*.63661977,0.,1.)));}`;
const FS = `precision highp float;varying vec2 v;uniform vec4 rect;uniform vec3 sun,scol,zen,hor,back;uniform float cov,dark,night,steps;
float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float dens(vec3 p,int o){float y=(p.y-1.3)/1.9;float s=0.,a=.5;vec3 q=p*.62+vec3(3.1,0.,7.7);for(int i=0;i<6;i++){if(i>=o)break;s+=a*n(q);q=q*2.13+vec3(1.7,9.2,3.3);a*=.5;}
 float big=n(p*.13+vec3(5.,0.,2.));float c=cov+.1-big*.24;float sh=smoothstep(0.,.18,y)*smoothstep(1.,.35,y);return max(0.,s-c-(1.-sh)*.42)*3.4;}
vec3 air(vec3 d){float y=max(d.y,0.),m=max(dot(d,sun),0.);float k=exp(-y*4.6);vec3 side=mix(back,hor,smoothstep(-.7,1.,dot(normalize(d.xz+1e-5),normalize(sun.xz))));vec3 c=mix(zen,side,k);c+=scol*(pow(m,7.)*.32*k+pow(m,48.)*.38+pow(m,420.)*1.6);return c;}
void main(){vec2 u=rect.xy+v*rect.zw;float az=(u.x-.5)*6.2831853,el=u.y*u.y*1.5707963;vec3 d=vec3(cos(az)*cos(el),sin(el),sin(az)*cos(el));vec3 bg=air(d);
 // перистые
 if(d.y>.02){vec2 p=d.xz/d.y;float ci=n(vec3(p*vec2(.9,2.6),1.))*.5+n(vec3(p*vec2(2.2,7.),4.))*.3+n(vec3(p*vec2(5.,15.),9.))*.2;ci=smoothstep(.5,.85,ci)*smoothstep(.02,.22,d.y)*(1.-dark*.5);bg=mix(bg,scol*(.55+.8*pow(max(dot(d,sun),0.),3.))*mix(1.,.05,night)+zen,ci*.4);}
 float T=1.;vec3 C=vec3(0.);float yy=max(d.y,.012);float t0=1.3/yy,t1=min(3.2/yy,t0+34.);float st=(t1-t0)/steps;float mu=dot(d,sun);float ph=.35+.5*pow(max(mu,0.),3.)+1.9*pow(max(mu,0.),18.);
 float j=h(vec3(u*917.,1.));if(t0<95.)for(float i=0.;i<96.;i++){if(i>=steps||T<.01)break;float t=t0+(i+j)*st;vec3 p=d*t;float q=dens(p,6);if(q>.004){float l=0.,s=.12;vec3 lp=p;for(int k=0;k<5;k++){lp+=sun*s;l+=dens(lp,4)*s;s*=1.65;}
   float sh=exp(-l*2.6*(1.+dark*.4))*.85+exp(-l*.5)*.15;float hh=clamp((p.y-1.3)/1.9,0.,1.);vec3 li=scol*sh*ph*2.1*(1.-exp(-q*5.)*.6)+mix(back*.55,zen*1.5+back*.35,hh)*(1.1-dark*.33);
   float a=1.-exp(-q*st*2.3);float fog=1.-exp(-t*.034);li=mix(li,air(vec3(d.x,max(d.y,.03),d.z)),fog);C+=T*a*li;T*=1.-a;}}
 float hz=smoothstep(.045,.008,d.y);C*=1.-hz;T=mix(T,1.,hz);gl_FragColor=vec4(C+bg*T,T);}`;
export class Sky {
  constructor(R, scene) {
    this.R = R;
    this.u = {
      sky: { value: null },
      sun: { value: new THREE.Vector3() },
      scol: { value: new THREE.Vector3() },
      nt: { value: 0 },
      aur: { value: 0 },
      fgK: { value: 0 },
      hz: { value: new THREE.Vector3() },
      fl: { value: 0 },
      T: { value: 0 },
    };
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.u,
      vertexShader:
        'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader:
        DIR_UV +
        `varying vec3 d;uniform sampler2D sky;uniform vec3 sun,scol;uniform float nt,fl,T,aur,fgK;uniform vec3 hz;float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      void main(){vec3 q=normalize(d);q.y=max(q.y,.0005);vec4 s=texture2D(sky,dirUV(q));float m=dot(q,sun);vec3 c=s.rgb;float r=nt>.5?.99965:.99982;c+=scol*s.a*smoothstep(r,r+.00012,m)*(nt>.5?26.:60.);
       if(nt>.5){vec3 g=q*190.;vec3 i=floor(g);float k=h(i);float st=step(.9925,k)*smoothstep(.32,.0,length(fract(g)-.5));c+=s.a*st*vec3(.8,.9,1.)*(.5+.5*sin(T*2.+k*900.))*.9*smoothstep(.0,.25,q.y);}
       if(aur>0.){float a=0.;for(int i=0;i<3;i++){float k=float(i);float yy=.55+k*.33;vec2 p=q.xz/(q.y+.12)*yy;float w=sin(p.x*1.3+T*.07+k*2.+sin(p.y*1.7+T*.05)*1.4)+sin(p.x*3.1-T*.05+p.y*.6)*.35;float b=exp(-abs(w)*5.5)*smoothstep(.04,.26,q.y)*smoothstep(.95,.35,q.y);b*=.55+.45*sin(p.x*26.+p.y*9.+T*.6);a+=b;}c+=aur*s.a*a*mix(vec3(.1,1.,.5),vec3(.55,.2,.9),smoothstep(.2,.75,q.y))*.34;}
       if(fgK>0.)c=mix(c,hz,fgK*smoothstep(.62,.2,q.y));c*=1.+fl*(2.+3.*s.g);gl_FragColor=vec4(c,1.);}`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    scene.add(this.dome);
  }
  async bake(w, W, H, steps, tick) {
    this.u.sky.value?.dispose?.();
    this.rt?.dispose();
    const rt = (this.rt = new THREE.WebGLRenderTarget(W, H, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    }));
    rt.texture.wrapS = THREE.RepeatWrapping;
    const s = (this.sun = new THREE.Vector3(...w.sun).normalize()),
      m = new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: FS,
        blending: THREE.NoBlending,
        depthTest: false,
        uniforms: {
          rect: { value: new THREE.Vector4() },
          sun: { value: s },
          scol: { value: new THREE.Vector3(...w.col).multiplyScalar(w.night ? 0.32 : 1.25) },
          zen: { value: new THREE.Vector3(...w.zen) },
          hor: { value: new THREE.Vector3(...w.hor) },
          back: { value: new THREE.Vector3(...w.back) },
          cov: { value: w.cov },
          dark: { value: w.dark },
          night: { value: w.night || 0 },
          steps: { value: steps },
        },
      });
    const sc = new THREE.Scene(),
      c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
      q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
    q.frustumCulled = false;
    sc.add(q);
    const nx = 8,
      ny = 4,
      ac = this.R.autoClear;
    this.R.autoClear = false;
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        m.uniforms.rect.value.set(x / nx, y / ny, 1 / nx, 1 / ny);
        const mp = x === nx - 1 && y === ny - 1;
        rt.texture.generateMipmaps = mp;
        rt.viewport.set((x * W) / nx, (y * H) / ny, W / nx, H / ny);
        rt.scissor.copy(rt.viewport);
        rt.scissorTest = true;
        this.R.setRenderTarget(rt);
        this.R.render(sc, c);
        this.R.setRenderTarget(null);
        this.R.getContext().flush();
        if (x % 2) await tick((y * nx + x + 1) / (nx * ny));
      }
    rt.viewport.set(0, 0, W, H);
    rt.scissor.set(0, 0, W, H);
    rt.scissorTest = false;
    this.R.autoClear = ac;
    m.dispose();
    this.u.sky.value = rt.texture;
    this.u.sun.value.copy(s);
    this.u.scol.value.set(...w.col);
    this.u.nt.value = w.night || 0;
    const pm = new THREE.PMREMGenerator(this.R),
      es = new THREE.Scene(),
      e = new THREE.Mesh(
        new THREE.SphereGeometry(40, 32, 24),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          uniforms: { sky: { value: rt.texture }, w: { value: new THREE.Vector3(...w.deep) } },
          vertexShader:
            'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
          fragmentShader:
            DIR_UV +
            'varying vec3 d;uniform sampler2D sky;uniform vec3 w;void main(){vec3 q=normalize(d);vec3 c=texture2D(sky,dirUV(vec3(q.x,abs(q.y),q.z))).rgb;gl_FragColor=vec4(q.y<0.?mix(w*3.+c*.12,c*.6,pow(1.+q.y,5.)):c,1.);}',
        }),
      );
    es.add(e);
    this.env?.dispose();
    this.env = pm.fromScene(es, 0, 0.1, 100);
    pm.dispose();
    return this.env.texture;
  }
}
