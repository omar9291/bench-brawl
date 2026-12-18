// Effects: spark streaks, smoke puffs, shock rings, lightning, flying scrap. All pooled, a handful of draw calls.
import * as THREE from 'three'
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a)
export function makeFx(scene) {
  // ------------------------------------------------------------ sparks: instanced streak quads, drawn along their velocity
  const NS = 1600, sp = { n: 0, p: new Float32Array(NS * 3), v: new Float32Array(NS * 3), c: new Float32Array(NS * 4), s: new Float32Array(NS * 2), g: new Float32Array(NS), t: new Float32Array(NS), life: new Float32Array(NS) }
  const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -.5, 0, 1, -.5, 0, 1, .5, 0, 0, .5, 0]), 3)); sg.setIndex([0, 1, 2, 0, 2, 3])
  const aP = new THREE.InstancedBufferAttribute(sp.p, 3), aV = new THREE.InstancedBufferAttribute(sp.v, 3), aC = new THREE.InstancedBufferAttribute(sp.c, 4), aS = new THREE.InstancedBufferAttribute(sp.s, 2)
  for (const a of [aP, aV, aC, aS]) a.setUsage(THREE.DynamicDrawUsage); sg.setAttribute('iP', aP); sg.setAttribute('iV', aV); sg.setAttribute('iC', aC); sg.setAttribute('iS', aS)
  const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uAsp: { value: 1.78 } },
    vertexShader: `attribute vec3 iP,iV; attribute vec4 iC; attribute vec2 iS; uniform float uAsp; varying vec4 vC; varying vec2 vQ;
      void main(){ vec4 a=projectionMatrix*viewMatrix*vec4(iP,1.), b=projectionMatrix*viewMatrix*vec4(iP-iV*iS.y,1.); vec2 d=(a.xy/a.w-b.xy/b.w)*vec2(uAsp,1.); d=normalize(d+vec2(1e-5,0.)); vec2 n=vec2(-d.y,d.x)/vec2(uAsp,1.);
        vec4 p=mix(a,b,position.x); p.xy+=n*position.y*iS.x*projectionMatrix[1][1]; vC=iC; vQ=position.xy; gl_Position=p; }`,
    fragmentShader: `varying vec4 vC; varying vec2 vQ; void main(){ float e=smoothstep(.5,.0,abs(vQ.y)); float h=1.-vQ.x*.85; gl_FragColor=vec4(vC.rgb*e*h*vC.a,1.); }` })
  const sparks = new THREE.Mesh(sg, sm); sparks.frustumCulled = false; sparks.renderOrder = 6; scene.add(sparks)
  /** one streak. g gravity, w width, st streak time (length = speed * st) */
  function spark(x, y, z, vx, vy, vz, r, gg, b, life = .5, w = .05, st = .05, g = 16) {
    if (sp.n >= NS) return; const i = sp.n++; sp.p[i * 3] = x; sp.p[i * 3 + 1] = y; sp.p[i * 3 + 2] = z; sp.v[i * 3] = vx; sp.v[i * 3 + 1] = vy; sp.v[i * 3 + 2] = vz
    sp.c[i * 4] = r; sp.c[i * 4 + 1] = gg; sp.c[i * 4 + 2] = b; sp.c[i * 4 + 3] = 1; sp.s[i * 2] = w; sp.s[i * 2 + 1] = st; sp.g[i] = g; sp.t[i] = life; sp.life[i] = life
  }
  function burst(x, y, z, n, o = {}) {
    const { speed = 7, up = 3, col = [5, 2.6, .8], life = .45, w = .05, dir, spread = 1, g = 16, st = .05 } = o
    for (let k = 0; k < n; k++) {
      const a = rnd(6.283), e = rnd(-.2, 1), s = speed * rnd(.35, 1); let vx = Math.cos(a) * s * Math.sqrt(1 - e * e * .6), vz = Math.sin(a) * s * Math.sqrt(1 - e * e * .6), vy = e * s * .7 + up
      if (dir) { vx = vx * spread + dir[0] * speed; vy = vy * spread + (dir[1] || 0) * speed; vz = vz * spread + dir[2] * speed }
      const h = rnd(.6, 1.2); spark(x, y, z, vx, vy, vz, col[0] * h, col[1] * h, col[2] * h, life * rnd(.5, 1.2), w * rnd(.6, 1.3), st, g)
    }
  }
  /** jagged lightning between two points, lives a few frames */
  function bolt(a, b, col = [1.2, 5, 7], segs = 9, jit = .35, w = .07, life = .09) {
    let px = a.x, py = a.y, pz = a.z
    for (let k = 1; k <= segs; k++) { const u = k / segs, j = k < segs ? jit : 0, x = a.x + (b.x - a.x) * u + rnd(-j, j), y = a.y + (b.y - a.y) * u + rnd(-j, j) * .6, z = a.z + (b.z - a.z) * u + rnd(-j, j)
      spark(x, y, z, x - px, y - py, z - pz, col[0], col[1], col[2], life, w, 1, 0); const i = sp.n - 1; sp.g[i] = -1; px = x; py = y; pz = z }
  }
  // ------------------------------------------------------------ smoke: soft points
  const NM = 420, mk = { n: 0, p: new Float32Array(NM * 3), v: new Float32Array(NM * 3), d: new Float32Array(NM * 4), t: new Float32Array(NM), life: new Float32Array(NM), gr: new Float32Array(NM), s0: new Float32Array(NM), a0: new Float32Array(NM) }
  const mg = new THREE.BufferGeometry(); const mP = new THREE.BufferAttribute(mk.p, 3), mD = new THREE.BufferAttribute(mk.d, 4); mP.setUsage(THREE.DynamicDrawUsage); mD.setUsage(THREE.DynamicDrawUsage); mg.setAttribute('position', mP); mg.setAttribute('aD', mD)
  const mm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: { value: 800 } },
    vertexShader: `attribute vec4 aD; uniform float uH; varying vec4 vD; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize=aD.x*uH*projectionMatrix[1][1]/-mv.z*.5; vD=aD; }`,
    fragmentShader: `varying vec4 vD; void main(){ vec2 q=gl_PointCoord-.5; float r=length(q)*2.; float a=smoothstep(1.,.15,r)*vD.y; vec3 c=mix(vec3(.05,.045,.04),vec3(.55,.5,.45),vD.z)+vec3(3.,1.1,.2)*vD.w; gl_FragColor=vec4(c,a); }` })
  const smoke = new THREE.Points(mg, mm); smoke.frustumCulled = false; smoke.renderOrder = 3; scene.add(smoke)
  /** shade 0 black soot .. 1 pale dust, hot 0..1 adds fire glow */
  function puff(x, y, z, o = {}) {
    if (mk.n >= NM) return; const { size = .5, grow = 1.2, life = .9, alpha = .5, shade = .5, hot = 0, vx = 0, vy = .8, vz = 0 } = o, i = mk.n++
    mk.p[i * 3] = x; mk.p[i * 3 + 1] = y; mk.p[i * 3 + 2] = z; mk.v[i * 3] = vx; mk.v[i * 3 + 1] = vy; mk.v[i * 3 + 2] = vz; mk.d[i * 4] = size; mk.d[i * 4 + 1] = alpha; mk.d[i * 4 + 2] = shade; mk.d[i * 4 + 3] = hot; mk.t[i] = life; mk.life[i] = life; mk.gr[i] = grow; mk.s0[i] = size; mk.a0[i] = alpha
  }
  function cloud(x, y, z, n, o = {}) { for (let k = 0; k < n; k++) puff(x + rnd(-.3, .3) * (o.r || 1), y + rnd(0, .3), z + rnd(-.3, .3) * (o.r || 1), { ...o, vx: rnd(-1, 1) * (o.sp || 1), vz: rnd(-1, 1) * (o.sp || 1), vy: rnd(.4, 1.6) * (o.rise ?? 1), size: (o.size || .5) * rnd(.6, 1.3), life: (o.life || .9) * rnd(.7, 1.3) }) }
  // ------------------------------------------------------------ shock rings on the floor
  const rings = [], rgeo = new THREE.PlaneGeometry(1, 1); rgeo.rotateX(-Math.PI / 2)
  for (let k = 0; k < 14; k++) { const m = new THREE.Mesh(rgeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color() }, uA: { value: 0 }, uW: { value: .2 } },
    vertexShader: 'varying vec2 vU; void main(){vU=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 uC; uniform float uA,uW; varying vec2 vU; void main(){ float r=length(vU); float a=smoothstep(1.,1.-uW*.5,r)*smoothstep(1.-uW*2.,1.-uW*.5,r); gl_FragColor=vec4(uC*a*uA,1.); }' }))
    m.visible = false; m.renderOrder = 2; scene.add(m); rings.push({ m, t: 0, life: 1, r0: 0, r1: 1 }) }
  function ring(x, y, z, col, r0 = .3, r1 = 2.2, life = .35, k = 3, w = .25) { const q = rings.find(q => !q.m.visible) || rings[0]; q.m.visible = true; q.m.position.set(x, y + .03, z); q.t = life; q.life = life; q.r0 = r0; q.r1 = r1; q.k = k; q.m.material.uniforms.uC.value.setRGB(col[0], col[1], col[2]); q.m.material.uniforms.uW.value = w }
  // ------------------------------------------------------------ flying scrap (meshes come from props.glb)
  const scrap = [], SCR = 28; let floorAt = () => 0
  function setScrap(meshes, heightFn) { floorAt = heightFn || floorAt; meshes.forEach(src => { const im = new THREE.InstancedMesh(src.geometry, src.material, SCR); im.count = 0; im.castShadow = true; im.frustumCulled = false; scene.add(im); scrap.push({ im, n: 0, it: Array.from({ length: SCR }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), t: 0, s: 1 })) }) }) }
  function debris(x, y, z, n, speed = 6, scale = 1.6) { if (!scrap.length) return; for (let k = 0; k < n; k++) { const S = scrap[(Math.random() * scrap.length) | 0]; const it = S.it[S.n % SCR]; S.n++; const a = rnd(6.283), s = speed * rnd(.3, 1); it.p.set(x, y, z); it.v.set(Math.cos(a) * s, rnd(3, 8), Math.sin(a) * s); it.w.set(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)); it.t = rnd(1.6, 2.8); it.s = scale * rnd(.7, 1.4); it.q.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize() } }
  const M4 = new THREE.Matrix4(), V3 = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler()
  function update(dt, cam, vh) {
    sm.uniforms.uAsp.value = cam.aspect; mm.uniforms.uH.value = vh
    for (let i = 0; i < sp.n;) {
      sp.t[i] -= dt
      if (sp.t[i] <= 0) { const j = --sp.n; if (j !== i) { for (let k = 0; k < 3; k++) { sp.p[i * 3 + k] = sp.p[j * 3 + k]; sp.v[i * 3 + k] = sp.v[j * 3 + k] } for (let k = 0; k < 4; k++) sp.c[i * 4 + k] = sp.c[j * 4 + k]; sp.s[i * 2] = sp.s[j * 2]; sp.s[i * 2 + 1] = sp.s[j * 2 + 1]; sp.g[i] = sp.g[j]; sp.t[i] = sp.t[j]; sp.life[i] = sp.life[j] } continue }
      if (sp.g[i] >= 0) { sp.v[i * 3 + 1] -= sp.g[i] * dt; const f = Math.exp(-1.6 * dt); sp.v[i * 3] *= f; sp.v[i * 3 + 2] *= f; sp.p[i * 3] += sp.v[i * 3] * dt; sp.p[i * 3 + 1] += sp.v[i * 3 + 1] * dt; sp.p[i * 3 + 2] += sp.v[i * 3 + 2] * dt
        if (sp.p[i * 3 + 1] < .03 && sp.v[i * 3 + 1] < 0 && sp.g[i] > 0) { sp.p[i * 3 + 1] = .03; sp.v[i * 3 + 1] *= -.4 } }
      sp.c[i * 4 + 3] = Math.min(1, sp.t[i] / sp.life[i] * 2.2); i++
    }
    sg.instanceCount = sp.n; aP.needsUpdate = aV.needsUpdate = aC.needsUpdate = aS.needsUpdate = true
    for (let i = 0; i < mk.n;) {
      mk.t[i] -= dt
      if (mk.t[i] <= 0) { const j = --mk.n; if (j !== i) { for (let k = 0; k < 3; k++) { mk.p[i * 3 + k] = mk.p[j * 3 + k]; mk.v[i * 3 + k] = mk.v[j * 3 + k] } for (let k = 0; k < 4; k++) mk.d[i * 4 + k] = mk.d[j * 4 + k]; mk.t[i] = mk.t[j]; mk.life[i] = mk.life[j]; mk.gr[i] = mk.gr[j]; mk.s0[i] = mk.s0[j]; mk.a0[i] = mk.a0[j] } continue }
      const u = 1 - mk.t[i] / mk.life[i], f = Math.exp(-2.2 * dt); mk.v[i * 3] *= f; mk.v[i * 3 + 2] *= f; mk.p[i * 3] += mk.v[i * 3] * dt; mk.p[i * 3 + 1] += mk.v[i * 3 + 1] * dt; mk.p[i * 3 + 2] += mk.v[i * 3 + 2] * dt
      mk.d[i * 4] = mk.s0[i] * (1 + mk.gr[i] * u); mk.d[i * 4 + 1] = mk.a0[i] * Math.min(1, u * 8) * (1 - u) * (1 - u); mk.d[i * 4 + 3] *= Math.exp(-7 * dt); i++
    }
    mg.setDrawRange(0, mk.n); mP.needsUpdate = mD.needsUpdate = true
    for (const q of rings) if (q.m.visible) { q.t -= dt; if (q.t <= 0) { q.m.visible = false; continue } const u = 1 - q.t / q.life, e = 1 - (1 - u) * (1 - u), r = q.r0 + (q.r1 - q.r0) * e; q.m.scale.set(r * 2, 1, r * 2); q.m.material.uniforms.uA.value = (1 - u) * q.k }
    for (const S of scrap) { let c = 0
      for (const it of S.it) { if (it.t <= 0) continue; it.t -= dt; it.v.y -= 22 * dt; it.p.addScaledVector(it.v, dt); const fl = floorAt(it.p.x, it.p.z) + .05
        if (it.p.y < fl && it.v.y < 0) { it.p.y = fl; it.v.y *= -.42; it.v.x *= .7; it.v.z *= .7; it.w.multiplyScalar(.6); if (Math.abs(it.v.y) < .6) { it.v.y = 0; it.w.set(0, 0, 0) } }
        E.set(it.w.x * dt, it.w.y * dt, it.w.z * dt); Q.setFromEuler(E); it.q.premultiply(Q); const s = it.s * Math.min(1, it.t * 3); M4.compose(it.p, it.q, V3.set(s, s, s)); S.im.setMatrixAt(c++, M4) }
      S.im.count = c; S.im.instanceMatrix.needsUpdate = true }
  }
  return { spark, burst, bolt, puff, cloud, ring, debris, setScrap, update, get counts() { return [sp.n, mk.n] } }
}
