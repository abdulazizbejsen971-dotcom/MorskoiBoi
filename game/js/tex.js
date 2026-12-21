// Краска, палуба и железо рисуются видеокартой при загрузке.
import * as THREE from 'three';
const LIB = `precision highp float;varying vec2 v;float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p,float r){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(mod(i,r)),h(mod(i+vec2(1,0),r)),f.x),mix(h(mod(i+vec2(0,1),r)),h(mod(i+vec2(1,1),r)),f.x),f.y);}
float fbm(vec2 u,float r){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*vn(u*r,r);r*=2.;a*=.5;}return s;}`;
const S = {
  // лист обшивки 7 м: сварные швы, заклёпки, вмятины, потёки
  steel: `vec2 q=vec2(u.x*3.,u.y*5.);q.x+=mod(floor(q.y),2.)*.5;vec2 id=mod(floor(q),vec2(3.,5.)),f=fract(q);float k=h(id+2.);vec2 e=min(f,1.-f)/vec2(3.,5.);float dm=min(e.x,e.y);float seam=1.-smoothstep(.0008,.0026,dm);float bead=smoothstep(.0045,.0015,dm)*(.6+.4*sin((e.x<e.y?u.y:u.x)*1700.));float n=fbm(u,5.),d=fbm(u+.3,40.),fi=fbm(u+.11,150.);
  float rv=0.;for(int i=0;i<2;i++){float o=.0085+float(i)*.0075;vec2 c1=vec2(abs(e.y-o),abs(fract(u.x*66.)-.5)/66.),c2=vec2(abs(e.x-o),abs(fract(u.y*66.)-.5)/66.);rv=max(rv,max(smoothstep(.0026,.0012,length(c1)),i==0?smoothstep(.0026,.0012,length(c2)):0.));}
  float dent=fbm(u+.57,9.);float cx=floor(u.x*180.),rs=h(vec2(cx,id.y+7.)),dn=1.-f.y;float st=step(.8,rs)*smoothstep(.5,.1,abs(fract(u.x*180.)-.5))*smoothstep(.02,.05,dn)*pow(max(0.,1.-dn/(.25+rs*.7)),1.6)*smoothstep(.3,.7,fbm(vec2(u.x,u.y*.15)+.2,60.)+.12);
  float grime=smoothstep(.16,.0,dn)*.2+smoothstep(.45,.8,fbm(vec2(u.x,u.y*.1)+.4,30.))*.3;float near=smoothstep(.022,.0,dm);float cn=d*.55+fi*.45;float chip=smoothstep(.665,.69,cn+near*.075+(n-.5)*.16),halo=smoothstep(.6,.685,cn+near*.075+(n-.5)*.16);
  c=vec3(.93)*(.93+.07*k)*(.88+.2*n)*(.95+.1*fi);c*=1.-grime*vec3(.22,.26,.3);c=mix(c,vec3(.56,.36,.22),halo*.35);c=mix(c,vec3(.52,.3,.17),st*.55);c=mix(c,mix(vec3(.3,.17,.1),vec3(.5,.5,.52),smoothstep(.5,.62,fi)),chip);c*=1.-seam*.4;c*=1.-smoothstep(.0045,.002,abs(dm-.0055))*.12;c*=1.+rv*.05;r=mix(.38+.2*n+.12*fi,.85,max(st*.6,chip));hh=.4+bead*.16-seam*.1+rv*.3+dent*.22+d*.03+fi*.02-chip*.05;`,
  deck: `float w=u.x*14.;float i=floor(w),f=fract(w);float y=u.y*2.+h(vec2(i,3.));float j=floor(y),g=fract(y);float k=h(vec2(mod(i,14.),mod(j,2.))+5.);float cg=max(1.-smoothstep(.02,.05,min(f,1.-f)),1.-smoothstep(.0015,.004,min(g,1.-g)));float gr=fbm(vec2(u.x*6.,u.y*.35)+k,16.),fg=fbm(vec2(u.x*8.,u.y*.25)+k*3.,64.),n=fbm(u,4.);float kn=smoothstep(.09,.0,length(vec2((f-.5)*.9,(g-.2-k*.6)*9.))*step(.6,k)+step(k,.6));float ring=.5+.5*sin(gr*42.+fg*6.);
  vec2 bq=vec2(abs(abs(f-.5)-.22),min(g,1.-g)-.035);float bolt=smoothstep(.055,.035,length(bq*vec2(1.,6.8)));c=mix(vec3(.45,.33,.22),vec3(.7,.57,.42),k*.55+gr*.45);c*=.86+.18*ring*fg+.1*fg;c=mix(c,vec3(.52,.5,.46),smoothstep(.35,.75,n)*.55);c=mix(c,vec3(.24,.15,.09),kn*.7);c=mix(c,vec3(.3,.22,.15),bolt*.6);c=mix(c,vec3(.045,.04,.036),cg*.95);r=.55+.3*n+.1*fg;hh=.6-cg*.34+gr*.08+fg*.1+ring*.03-bolt*.1+(k-.5)*.05;`,
  dark: `float n=fbm(u,6.),d=fbm(u,50.),fi=fbm(u+.4,170.);float s=smoothstep(.6,.66,fbm(vec2(u.x*.2,u.y*3.),60.));c=vec3(.4)*(.72+.4*n)*(.85+.3*d);c=mix(c,vec3(.62),s*.35);c=mix(c,vec3(.36,.2,.12),smoothstep(.6,.72,d*.6+n*.4)*.55);r=.3+.35*n+.12*fi-s*.1;hh=.5+d*.08+fi*.08-s*.05;`,
  cloth: `vec2 q=u*60.;float w=.5+.25*sin(q.x*6.283)+.25*sin(q.y*6.283);float n=fbm(u,5.),fo=fbm(vec2(u.x*.5,u.y*2.),9.);c=vec3(.8)*(.7+.3*w)*(.65+.35*n+.25*fo);r=.95;hh=.5+w*.1+n*.4+fo*.4;`,
  // мелкая фактура, ложится поверх всего вблизи
  grain: `float a=fbm(u,24.),b=fbm(u+.37,96.),s=0.;for(int i=0;i<4;i++){float t=float(i)*1.571;vec2 p=i==0?u:i==1?u.yx:i==2?fract(u+u.yx*vec2(1.,0.)):fract(u.yx+u*vec2(1.,0.));s=max(s,smoothstep(.76,.86,vn(vec2(p.x*5.,p.y*230.)+float(i)*13.,230.*0.+1024.))*smoothstep(.5,.7,vn(p*7.+float(i)*3.,1024.)));}float pit=smoothstep(.68,.76,fbm(u+.71,70.));float v2=.5+(a-.5)*.35+(b-.5)*.45+s*.2-pit*.22;c=vec3(v2,fbm(vec2(u.x,u.y*.08),40.),pit);r=.5+(b-.5)*.6-s*.2;hh=.5+a*.12+b*.22-s*.2-pit*.3;`,
  rock: `float n=fbm(u,4.),d=fbm(u+.21,24.),fi=fbm(u+.6,110.);vec2 w=u+vec2(n,d)*.07;float cr=1.;for(int o=0;o<2;o++){float R=o==0?6.:17.;vec2 p=w*R,ip=floor(p),fp=fract(p);float d1=9.,d2=9.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),id=mod(ip+g,R);vec2 q=g+vec2(h(id+1.),h(id+9.))-fp;float l=dot(q,q);if(l<d1){d2=d1;d1=l;}else d2=min(d2,l);}cr=min(cr,smoothstep(0.,o==0?.09:.16,sqrt(d2)-sqrt(d1))+float(o)*.35);}float str=.5+.5*sin((u.y+n*.09)*6.2832*9.);float li=smoothstep(.6,.7,fbm(u+.83,30.));c=vec3(.5)*(.62+.5*d)*(.8+.4*fi)*(.86+.26*str)*mix(.42,1.,cr);c=mix(c,vec3(.58,.57,.46),li*.3);r=.9;hh=.3+cr*.34+d*.42+fi*.13+str*.12;`,
  sand: `float n=fbm(u,5.),fi=fbm(u+.3,160.),g=h(floor(u*900.));float rp=.5+.5*sin((u.x+fbm(u,6.)*.16)*6.2832*16.+sin(u.y*6.2832)*1.4);rp*=smoothstep(.25,.6,n);float sh=step(.9985,h(floor(u*170.)+3.))*smoothstep(.5,.3,length(fract(u*170.)-.5));c=vec3(.5)*(.82+.26*rp)*(.86+.3*n)*(.82+.36*g);c=mix(c,vec3(.72),sh);r=.95;hh=.4+rp*.32+n*.3+g*.07+fi*.1+sh*.3;`,
  grass: `float n=fbm(u,6.),d=fbm(u+.4,34.);float b=0.;for(int i=0;i<3;i++){float t=.5+float(i)*1.1;vec2 p=mat2(cos(t),sin(t),-sin(t),cos(t))*(u-.5);b=max(b,vn(vec2(p.x*190.,p.y*34.)+400.+float(i)*50.,4096.)*(.7+.3*vn(p*60.+90.,4096.)));}c=mix(vec3(.24,.3,.2),vec3(.72,.76,.5),b)*(.62+.45*d)*(.75+.5*n);r=.95;hh=.2+b*.65+d*.3;`,
};
function kit(R) {
  const V = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)),
    sc = new THREE.Scene();
  q.frustumCulled = false;
  sc.add(q);
  return {
    rt: (N, type, m) => {
      const t = new THREE.WebGLRenderTarget(N, N, {
        type,
        depthBuffer: false,
        generateMipmaps: m,
        minFilter: m ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
      });
      t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping;
      t.texture.anisotropy = m ? 16 : 1;
      return t;
    },
    M: (f, u = {}) =>
      new THREE.ShaderMaterial({
        vertexShader: V,
        fragmentShader: f,
        uniforms: u,
        blending: THREE.NoBlending,
        depthTest: false,
      }),
    draw: (m, t) => {
      q.material = m;
      R.setRenderTarget(t);
      R.render(sc, cam);
    },
    nm: 'precision highp float;varying vec2 v;uniform sampler2D t;uniform float p,k;void main(){float a=texture2D(t,v+vec2(p,0)).r-texture2D(t,v-vec2(p,0)).r,b=texture2D(t,v+vec2(0,p)).r-texture2D(t,v-vec2(0,p)).r;gl_FragColor=vec4(normalize(vec3(-a*k,-b*k,1.))*.5+.5,1.);}',
  };
}
// набор карт для одной детали: цвет, рельеф, металл и шероховатость
export function maker(R, N1) {
  const K = kit(R),
    B = THREE.UnsignedByteType;
  return (code, tex, common, em, N = N1) => {
    const H = K.rt(N, THREE.HalfFloatType, false),
      u = { lb: { value: tex.lb } },
      f = (o) => K.M(LIB + common + `uniform sampler2D lb;void main(){vec2 u=v;${code}${o}}`, u),
      A = K.rt(N, B, true),
      Q = K.rt(N, B, true),
      O = K.rt(N, B, true);
    K.draw(f('gl_FragColor=vec4(clamp(c,0.,1.),1.);'), A);
    K.draw(f('gl_FragColor=vec4(1.,clamp(r,.05,1.),clamp(m,0.,1.),1.);'), O);
    K.draw(f('gl_FragColor=vec4(hh);'), H);
    K.draw(K.M(K.nm, { t: { value: H.texture }, p: { value: 1 / N }, k: { value: N / 230 } }), Q);
    const o = { a: A.texture, n: Q.texture, o: O.texture };
    if (em) {
      const E = K.rt(N, B, true);
      K.draw(f('gl_FragColor=vec4(clamp(em,0.,1.),1.);'), E);
      o.e = E.texture;
    }
    H.dispose();
    R.setRenderTarget(null);
    return o;
  };
}
export async function bake(R, N0, tick) {
  const K = kit(R),
    B = THREE.UnsignedByteType,
    out = {},
    HH = {},
    hf = (N) =>
      (HH[N] ??= (() => {
        const H = K.rt(N, THREE.HalfFloatType, false);
        return { H, nm: K.M(K.nm, { t: { value: H.texture }, p: { value: 1 / N }, k: { value: N / 150 } }) };
      })()),
    n = Object.keys(S).length;
  let i = 0;
  for (const [k, b] of Object.entries(S)) {
    const N = /dark|cloth|sand|grass/.test(k) ? N0 / 2 : N0,
      { H, nm } = hf(N),
      f = (o) => K.M(LIB + `void main(){vec2 u=v;vec3 c;float r,hh;${b}${o}}`),
      A = K.rt(N, B, true),
      Q = K.rt(N, B, true);
    K.draw(f('gl_FragColor=vec4(clamp(c,0.,1.),clamp(r,.05,1.));'), A);
    K.draw(f('gl_FragColor=vec4(hh);'), H);
    K.draw(nm, Q);
    out[k] = { a: A.texture, n: Q.texture };
    await tick(++i / n);
  }
  Object.values(HH).forEach((q) => q.H.dispose());
  R.setRenderTarget(null);
  return out;
}
