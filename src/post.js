// Picture pipeline: scene into a float target, soft bloom from a mip chain, filmic tone curve, vignette, grain.
import * as THREE from 'three'
const V = 'varying vec2 vU; void main(){vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.);}'
export function makePost(r) {
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  const mesh = new THREE.Mesh(tri); mesh.frustumCulled = false; const sc = new THREE.Scene(); sc.add(mesh); const cam = new THREE.Camera()
  const M = (fs, u) => new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: 'varying vec2 vU;' + fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false })
  const down = M(`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 o){vec3 c=min(texture2D(t,vU+o*px).rgb,vec3(30.)); if(first>.5){float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.9,2.2,l);} return c;}
    void main(){ vec3 c=s(vec2(0))*.25+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625; gl_FragColor=vec4(max(c,vec3(0.)),1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } })
  const upm = M(`uniform sampler2D t,b; uniform vec2 px; void main(){ vec3 c=texture2D(t,vU).rgb*.25; for(int i=0;i<4;i++){float a=float(i)*1.5708; vec2 d=vec2(cos(a),sin(a)); c+=texture2D(t,vU+d*px).rgb*.125+texture2D(t,vU+vec2(d.x-d.y,d.x+d.y)*px).rgb*.0625;} gl_FragColor=vec4(texture2D(b,vU).rgb+c*.92,1.); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } })
  const U = { t: { value: null }, b: { value: null }, uBloom: { value: .075 }, uExp: { value: 1 }, uTime: { value: 0 }, uFade: { value: 0 }, uFlash: { value: 0 }, uAsp: { value: 1.78 }, uRes: { value: new THREE.Vector2() }, uAb: { value: 0 } }
  const comp = M(`uniform sampler2D t,b; uniform float uBloom,uExp,uTime,uFade,uFlash,uAsp,uAb; uniform vec2 uRes; float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    // neutral tone curve: painted colours stay as painted, only the brightest values roll off and lose colour slowly
    vec3 tone(vec3 c){ float x=min(c.r,min(c.g,c.b)); float off=x<.08?x-6.25*x*x:.04; c-=off; float pk=max(c.r,max(c.g,c.b)); if(pk<.76) return c; float d=.24; float np=1.-d*d/(pk+d-.76); c*=np/pk; float g=1.-1./(.10*(pk-np)+1.); return mix(c,vec3(np),g); } vec3 tosrgb(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));}
    void main(){ vec2 q=(vU-.5)*vec2(uAsp/1.78,1.); vec2 o=q*uAb*.012; vec3 c=vec3(texture2D(t,vU+o).r,texture2D(t,vU).g,texture2D(t,vU-o).b)+texture2D(b,vU).rgb*uBloom; c=max(c,vec3(0.))*uExp;
      c*=1.-.42*smoothstep(.32,1.0,length(q)); c+=uFlash*vec3(1.,.9,.75); c=tone(c); float l=dot(c,vec3(.25,.6,.15)); c=mix(vec3(l),c,1.06); c=c*c*(3.-2.*c)*.35+c*.65; c=tosrgb(clamp(c,0.,1.)); c+=(h(vU*uRes+fract(uTime)*61.)-.5)*.014; c*=1.-uFade; gl_FragColor=vec4(c,1.); }`, U)
  let rt = null, ch = [], up = []; const size = new THREE.Vector2()
  const mk = (w, h, o) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o })
  function resize(samples = 4) { r.getDrawingBufferSize(size); rt?.dispose(); ch.forEach(x => x.dispose()); up.forEach(x => x.dispose()); rt = mk(size.x, size.y, { depthBuffer: true, samples }); ch = []; up = []; let w = size.x, h = size.y; for (let i = 0; i < 6; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); ch.push(mk(w, h)); if (i < 5) up.push(mk(w, h)) } U.uRes.value.copy(size); U.uAsp.value = size.x / size.y }
  const pass = (m, to) => { mesh.material = m; r.setRenderTarget(to); r.render(sc, cam) }
  function render(scene, camera) {
    r.setRenderTarget(rt); r.clear(); r.render(scene, camera); const sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false
    let src = rt; ch.forEach((c, i) => { down.uniforms.t.value = src.texture; down.uniforms.px.value.set(1 / src.width, 1 / src.height); down.uniforms.first.value = i ? 0 : 1; pass(down, c); src = c })
    for (let i = 4; i >= 0; i--) { upm.uniforms.t.value = src.texture; upm.uniforms.b.value = ch[i].texture; upm.uniforms.px.value.set(1 / src.width, 1 / src.height); pass(upm, up[i]); src = up[i] }
    U.t.value = rt.texture; U.b.value = src.texture; pass(comp, null); r.shadowMap.autoUpdate = sh
  }
  return { U, resize, render }
}
