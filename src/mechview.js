// One mech on screen: the Blender rig and its clips, plus the parts code drives (treads, wheels, saw, jets, eyes).
import * as THREE from 'three'
import { load, EM } from './assets.js'
import { MECHS } from './sim.js'
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI }
const QX = new THREE.Quaternion(), QY = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), M4 = new THREE.Matrix4(), P3 = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1)
const RINGV = 'varying vec2 vU; void main(){vU=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'
const RINGF = 'uniform vec3 uC; uniform float uA,uCd; varying vec2 vU; void main(){ float r=length(vU); float ring=smoothstep(.80,.86,r)*smoothstep(1.,.94,r); float a=atan(vU.x,vU.y); float notch=smoothstep(.22,.0,abs(a))*smoothstep(1.,.9,r)*smoothstep(.55,.75,r); float cd=step(a/6.2832+.5,uCd)*smoothstep(.62,.66,r)*smoothstep(.76,.72,r); gl_FragColor=vec4(uC*(ring*1.5+notch*2.2+cd*.7)*uA+uC*.10*smoothstep(1.,.2,r)*uA,1.); }'
export async function makeMech(i, scene, fx) {
  const c = MECHS[i], g = await load(c.id + '.glb', { own: {}, key: c.id, lens: .8 }), root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt); tilt.add(g.scene); g.scene.scale.setScalar(1.18)   /* the mechs read bigger from the gameplay camera, like the target picture, and fill their floor ring */; scene.add(root)
  const col = new THREE.Color(c.color), cl = [col.r, col.g, col.b]
  // clips: code-driven bones are never keyed by a clip
  const mixer = new THREE.AnimationMixer(g.scene), act = {}
  for (const cp of g.clips) { cp.tracks = cp.tracks.filter(t => !/^(spin_|steer)/.test(t.name)); const a = mixer.clipAction(cp); act[cp.name] = a; a.setEffectiveWeight(0); if (cp.name === 'idle' || cp.name === 'move') { a.play() } else { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true } }
  const one = { name: null, w: 0, t: 0, dur: 0, hold: false }
  function play(name, dur, hold = false) { const a = act[name]; if (!a) return; if (one.name && act[one.name] !== a) act[one.name].stop(); a.reset(); a.timeScale = dur ? a.getClip().duration / dur : 1; a.play(); one.name = name; one.t = 0; one.dur = dur || a.getClip().duration; one.hold = hold }
  // code-driven bones
  const bone = n => g.node(n), rest = new Map(); const spin = [...g.names.keys()].filter(n => /^(spin_|steer)/.test(n)); spin.forEach(n => rest.set(n, bone(n).quaternion.clone()))
  const setRot = (n, ax, ang) => { const b = bone(n); if (b) b.quaternion.setFromAxisAngle(ax, ang).multiply(rest.get(n)) }
  const ang = {}; let steer = 0
  // tread links (Cinder): one baked link, placed along its loop
  let belt = null; g.scene.traverse(o => { if (o.isMesh && o.userData.belt) { const B = JSON.parse(o.userData.belt), n = B.pts.length, im = new THREE.InstancedMesh(o.geometry, o.material, n * B.x.length); im.castShadow = true; im.frustumCulled = false; im.position.copy(o.position); im.quaternion.copy(o.quaternion); im.scale.copy(o.scale); o.parent.add(im); o.visible = false; belt = { B, im, n, s: B.x.map(() => 0) } } })
  function beltUpdate() { const { B, im, n, s } = belt; let k = 0
    B.x.forEach((x, side) => { const off = -s[side] / B.pitch; for (let j = 0; j < n; j++) { let u = (j + off) % n; if (u < 0) u += n; const a = Math.floor(u), f = u - a, p = B.pts[a], q = B.pts[(a + 1) % n], y = p[0] + (q[0] - p[0]) * f, z = p[1] + (q[1] - p[1]) * f, an = p[2] + wrap(q[2] - p[2]) * f
      QX.setFromAxisAngle(AX, an); M4.compose(P3.set(x, z, -y), QX, S1); im.setMatrixAt(k++, M4) } }); im.instanceMatrix.needsUpdate = true }
  if (belt) beltUpdate()
  // glow parts keep their base colour so they can dim and flare
  const em = g.em.map(o => ({ o, base: o.material.color.clone() })), mats = new Set(); g.scene.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) mats.add(o.material) })
  for (const o of g.fx) o.material.uniforms.uLen.value = /plasma/.test(o.name) ? 2.4 : 1.5
  // ring on the floor in the player colour, with a nose mark and the attack cooldown arc
  const rg = new THREE.PlaneGeometry(1, 1); rg.rotateX(-Math.PI / 2); const ring = new THREE.Mesh(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: col.clone() }, uA: { value: 1 }, uCd: { value: 0 } }, vertexShader: RINGV, fragmentShader: RINGF }))
  ring.scale.setScalar((c.r + .34) * 2); ring.renderOrder = 1; scene.add(ring)
  const st = { x: 0, z: 0, y: 0, th: 0, init: false, lean: 0, roll: 0, lastTh: 0, puffT: 0, hitT: 0, deadT: 0, wasSt: 'alive', vis: 1, squash: 0 }
  function event(e) {
    if (e.k === 'atk' && e.i === i) play('attack', c.dur)
    if (e.k === 'dmg' && e.i === i && e.d >= 7 && one.name !== 'attack' && one.name !== 'ko') play('hit', .42)
    if (e.k === 'ko' && e.i === i) { play('ko', 1, true); st.deadT = 0 }
    if (e.k === 'spawn' && e.i === i) { if (one.name) { act[one.name].stop(); one.name = null; one.w = 0 } st.init = false }
    if (e.k === 'land' && e.i === i) st.squash = 1
  }
  function update(m, dt, time, snap, ground = 0) {
    const sp = Math.hypot(m.vx, m.vz), fx_ = Math.sin(m.th), fz_ = Math.cos(m.th), vf = m.vx * fx_ + m.vz * fz_
    if (!st.init || snap) { st.x = m.x; st.z = m.z; st.y = m.y; st.th = m.th; st.lastTh = m.th; st.init = true }
    const k = 1 - Math.exp(-28 * dt); st.x += (m.x - st.x) * k; st.z += (m.z - st.z) * k; st.y += (m.y - st.y) * (1 - Math.exp(-40 * dt)); st.th += wrap(m.th - st.th) * (1 - Math.exp(-22 * dt))
    const om = wrap(st.th - st.lastTh) / Math.max(dt, 1e-4); st.lastTh = st.th
    root.position.set(st.x, st.y, st.z); root.rotation.y = st.th
    // lean into acceleration and knocks: chunky toy weight
    const side = m.vx * fz_ - m.vz * fx_; st.lean += ((m.stun > 0 ? -vf * .035 : 0) - st.lean) * (1 - Math.exp(-10 * dt)); st.roll += ((m.stun > 0 ? side * .05 : -om * .012 * Math.min(1, sp / 4)) - st.roll) * (1 - Math.exp(-10 * dt))
    st.squash = Math.max(0, st.squash - dt * 5); const sq = Math.sin(st.squash * Math.PI) * .16; tilt.rotation.set(st.lean, 0, st.roll); tilt.scale.set(1 + sq * .5, 1 - sq, 1 + sq * .5)
    if (m.st === 'fall') tilt.rotation.x = time * 7
    // clips
    const moving = Math.min(1, sp / (c.top * .45)); if (one.name) { one.t += dt; const a = act[one.name], end = one.t >= one.dur; one.w = Math.min(1, one.w + dt / .06); if (end && !one.hold) { one.w = Math.max(0, one.w - dt / .03 - 1e-3); if (one.t >= one.dur + .14) { a.stop(); one.name = null; one.w = 0 } else one.w = Math.max(0, 1 - (one.t - one.dur) / .14) } if (one.name) a.setEffectiveWeight(one.w) }
    const base = 1 - (one.name ? one.w : 0); act.idle?.setEffectiveWeight(base * (1 - moving)); act.move?.setEffectiveWeight(base * moving); if (act.move) act.move.timeScale = .6 + .9 * Math.min(1.4, sp / c.top)
    mixer.update(dt)
    // code-driven parts
    if (belt) { belt.s[0] += (vf + om * .44) / 1.18 * dt; belt.s[1] += (vf - om * .44) / 1.18 * dt; beltUpdate() }
    for (const n of spin) {
      if (n.startsWith('spin_w')) { ang[n] = (ang[n] || 0) + vf / .283 * dt; setRot(n, AX, ang[n]) }
      else if (n.startsWith('spin_')) { const fast = m.atk > 0 ? 62 : 9; ang[n] = (ang[n] || 0) + fast * dt; setRot(n, AX, ang[n]) }
    }
    if (rest.has('steerL')) { steer += (Math.max(-.5, Math.min(.5, om * .22)) - steer) * (1 - Math.exp(-12 * dt)); setRot('steerL', AY, steer); setRot('steerR', AY, steer) }
    // glow, flames
    const alive = m.st !== 'dead', boost = m.atk > 0 ? 1 : 0, fl = .85 + .15 * Math.sin(time * 23 + i * 2)
    for (const e of em) e.o.material.color.copy(e.base).multiplyScalar(alive ? fl * (1 + boost * 1.2) : .06 + .2 * Math.max(0, Math.sin(time * 30)) * (st.deadT < .5 ? 1 : 0))
    for (const o of g.fx) { o.material.uniforms.uT.value = time + i; o.material.uniforms.uPow.value = alive ? Math.min(1.6, .35 + sp / c.top * .6 + boost * .9) : 0; o.visible = alive }
    st.hitT = Math.max(0, m.flash * 5.5); for (const mt of mats) mt.emissive.setRGB(st.hitT * .9, st.hitT * .75, st.hitT * .6)
    // visibility: wreck fades out, respawn blinks
    if (m.st === 'dead') { st.deadT += dt; st.vis = st.deadT < 1 ? 1 : Math.max(0, 1 - (st.deadT - 1) * 4); root.visible = st.vis > .02; root.scale.setScalar(.4 + .6 * st.vis) }
    else { root.scale.setScalar(1); root.visible = m.on && !(m.inv > 0 && Math.sin(time * 38) > .35) }
    ring.visible = m.on && m.st !== 'dead' && m.st !== 'fall' && m.y < 2; ring.position.set(st.x, ground + .025, st.z); ring.rotation.y = st.th
    ring.material.uniforms.uA.value = (m.inv > 0 ? .5 + .5 * Math.sin(time * 20) : 1) * (m.st === 'held' ? .4 : 1); ring.material.uniforms.uCd.value = m.cd > 0 ? 1 - m.cd / c.cd : 0
    // exhaust, dust, knock-back trail
    st.puffT -= dt
    if (alive && root.visible && st.puffT <= 0) {
      st.puffT = .05
      if (m.stun > .05 && sp > 5) { fx.puff(st.x, st.y + .25, st.z, { size: .45, life: .5, alpha: .35, shade: .75, vy: .5 }); fx.spark(st.x, st.y + .5, st.z, -m.vx * .1, 1, -m.vz * .1, cl[0] * 3, cl[1] * 3, cl[2] * 3, .35, .09, .12, 2) }
      else if (c.style === 'tank' && Math.random() < .25 + sp * .08) { const s = Math.random() < .5 ? 1 : -1; fx.puff(st.x - fx_ * .47 + fz_ * s * .39, st.y + 1.5, st.z - fz_ * .47 - fx_ * s * .39, { size: .16, life: .7, alpha: .3 + boost * .3, shade: .25, hot: boost * .6, vy: 1.6, grow: 2.2 }) }
      else if (c.style === 'car' && (m.atk > 0 || sp > 6) && Math.random() < .6) fx.puff(st.x - fx_ * .6, st.y + .15, st.z - fz_ * .6, { size: .3, life: .5, alpha: .3, shade: .7, vy: .4, hot: boost * .5 })
      else if (c.style === 'hop' && m.atk > 0) fx.burst(st.x + fx_ * .5, st.y + .7, st.z + fz_ * .5, 2, { speed: 5, up: 1, life: .25 })
    }
  }
  return { root, update, event, color: cl, get shown() { return st }, mixer, act, g }
}
