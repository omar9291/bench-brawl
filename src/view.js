// Everything drawn in 3D: workshop, arena, traps, mechs, batteries, effects, camera. Reads the sim state, never changes it.
import * as THREE from 'three'
import { load, exists, EM, glow } from './assets.js'
import { makePost } from './post.js'
import { makeFx } from './fx.js'
import { makeMech } from './mechview.js'
import { MECHS, CARRY_MAX } from './sim.js'
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) }, lerp = (a, b, t) => a + (b - a) * t
const TRAPCOL = { pits: EM.orange, saws: EM.cyan, crane: EM.amber, claw: EM.red }
export async function makeView(canvas, L, sim, progress = () => { }) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap
  const scene = new THREE.Scene(); scene.background = new THREE.Color(.010, .011, .014); const cam = new THREE.PerspectiveCamera(34, 16 / 9, 1, 140), post = makePost(r), fx = makeFx(scene)
  // ---------------------------------------------------------------- light: warm clamp lamps, cool window, cyan hub
  { const es = new THREE.Scene(), box = (w, h, d, x, y, z, c, k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); es.add(m) }
    box(60, 40, 60, 0, 8, 0, 0x2a2018, .55); box(10, .5, 8, -9, 14, -7, 0xffc98a, 16); box(8, .5, 6, 10, 13, -7, 0xffc98a, 11); box(.5, 9, 14, -24, 12, -8, 0xd6dff0, 6); box(30, .5, 30, 0, -9, 0, 0x4a3524, .8)   // no cyan and no strong blue in here: it turned every yellow part green
    const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(es, .03).texture; scene.environmentIntensity = .55; pm.dispose() }
  const hemi = new THREE.HemisphereLight(0xb9c4d6, 0x4a3828, .46); scene.add(hemi)
  const key = new THREE.DirectionalLight(0xffe6cc, 1.9); key.position.set(-8.5, 19, -6.5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 2, far: 50 }); key.shadow.bias = -.0005; key.shadow.normalBias = .03; key.shadow.radius = 3; scene.add(key, key.target)
  const fill = new THREE.DirectionalLight(0xffeedd, 1.05); fill.position.set(7, 11, 15);   /* from the camera side: the key comes from behind, so the faces the player sees need this */ scene.add(fill); const cool = new THREE.DirectionalLight(0xbccdea, 1.15);
  // the two clamp lamps of the workshop: warm pools on the table, dark corners
  const lamps = [[-11.2, 6.86, -9.35, -1.5], [11.2, 6.86, -9.0, 1.5]].map(([x, y, z, tx]) => { const l = new THREE.SpotLight(0xffcf9c, 820, 46, .58, .8, 2); l.position.set(x, y, z); l.target.position.set(tx, 0, .5); scene.add(l, l.target); return l })
  void 0; cool.position.set(-20, 12, -6); scene.add(cool)
  const hubL = new THREE.PointLight(0x35d8ff, 40, 7.5, 1.8); hubL.position.set(0, 1.6, 0); scene.add(hubL)
  const pitL = L.pits.map(p => { const l = new THREE.PointLight(0xff5a10, 0, 7, 1.6); l.position.set(p.x, .4, p.z); scene.add(l); return l })
  // ---------------------------------------------------------------- assets
  let done = 0; const files = ['arena.glb', 'traps.glb', 'props.glb', 'workshop.glb'], total = files.length + 4, tick = () => progress(++done / total)
  const tryLoad = async (f, opt) => { let g = null; if (await exists(f)) { try { g = await load(f, opt) } catch (e) { console.warn('asset failed', f, e.message) } } else console.warn('asset missing', f); tick(); return g }
  const [arena, traps, props, shop, ...mechs] = await Promise.all([tryLoad('arena.glb'), tryLoad('traps.glb'), tryLoad('props.glb'), tryLoad('workshop.glb', { unlit: ['shop'] }),
    ...MECHS.map((c, i) => exists(c.id + '.glb').then(ok => ok ? makeMech(i, scene, fx) : null).catch(e => { console.warn('mech failed', c.id, e.message); return null }).finally(tick))])
  for (const [n, g] of [['arena', arena], ['traps', traps], ['props', props], ['shop', shop]]) if (g) g.scene.name = n
  // tints: the targets show dark gunmetal and dark walnut, the cyan hub is the brightest thing in the picture
  if (arena) arena.scene.traverse(o => { if (o.isMesh && o.userData.atlas === 'floor') o.material.color.setRGB(.56, .61, .70); else if (o.isMesh && o.userData.atlas === 'walls') o.material.color.setRGB(.84, .82, .80) })
  if (shop) { shop.scene.traverse(o => { if (o.isMesh && o.userData.atlas === 'shop') o.material.color.setRGB(.50, .46, .45); else if (o.isMesh && o.userData.atlas === 'bench') o.material.color.setRGB(.50, .43, .38) })
    scene.add(shop.scene); shop.scene.traverse(o => { if (o.isMesh) o.castShadow = false }) }
  const T = { pads: [], buttons: [], doors: [], saws: [], em: {} }
  const tint = (o, c, k) => o && o.material.color.setRGB(c[0] * k, c[1] * k, c[2] * k)
  if (arena) { scene.add(arena.scene); for (const o of arena.em) { o.material = o.material.clone(); (T.em[o.name.replace(/\d+$/, '')] ??= []).push(o); T.em[o.name] = [o] } }
  if (traps) {
    const src = n => { const o = traps.node(n); if (!o) console.warn('trap part missing', n); return o }, inst = (n, own) => { const o = src(n); if (!o) return new THREE.Group(); const c = o.clone(); if (own) c.material = o.material.clone(); return c }
    scene.add(traps.scene)
    for (const n of ['saw_arm', 'spin_sawblade', 'pad', 'em_white_padrim', 'button_housing', 'button', 'em_white_buttonbar', 'pitdoor', 'crane_ball', 'chain_link', 'claw_boom1', 'claw_boom2', 'claw_boom3', 'claw_head', 'claw_finger']) { const o = src(n); if (o) o.visible = false }
    const show = o => { o.visible = true; return o }
    T.core = src('em_cyan_core'); T.ring = src('em_cyan_ring'); for (const o of [T.core, T.ring]) if (o) o.material = o.material.clone()
    T.collar = new THREE.Group(); scene.add(T.collar)
    for (let k = 0; k < L.saws.n; k++) { const piv = new THREE.Group(), arm = show(inst('saw_arm')), blade = show(inst('spin_sawblade')); piv.rotation.y = k * 2 * Math.PI / L.saws.n; blade.position.set(0, .30, L.saws.rad); arm.add(blade); piv.add(arm); T.collar.add(piv); T.saws.push({ arm, blade }) }
    L.pads.forEach(p => { const g = new THREE.Group(), body = show(inst('pad')), rim = show(inst('em_white_padrim', true)); g.position.set(p.x, 0, p.z); g.add(body, rim); scene.add(g); T.pads.push({ g, rim, p, press: 0 }) })
    L.buttons.forEach(b => { const g = new THREE.Group(), h = show(inst('button_housing')), bar = new THREE.Group(), bb = show(inst('button')), strip = show(inst('em_white_buttonbar', true)); g.position.set(b.x, 0, b.z); g.rotation.y = Math.atan2(b.nx, b.nz); bar.add(bb, strip); g.add(h, bar); scene.add(g); T.buttons.push({ g, bar, strip, b, press: 0 }) })
    L.pits.forEach((p, k) => { for (const s of [-1, 1]) { const out = new THREE.Group(), hinge = new THREE.Group(), leaf = show(inst('pitdoor')); out.position.set(p.x + s * p.hw, 0, p.z); out.rotation.y = s > 0 ? Math.PI : 0; hinge.add(leaf); out.add(hinge); scene.add(out); T.doors.push({ hinge, pit: k }) } })
    T.mast = src('crane_mast'); T.lamp = src('em_amber_cranelamp'); if (T.mast && T.lamp) { T.lamp.material = T.lamp.material.clone(); T.mast.attach(T.lamp) }
    T.ball = show(inst('crane_ball')); scene.add(T.ball); const cl = src('chain_link'); if (cl) { T.chain = new THREE.InstancedMesh(cl.geometry, cl.material, 28); T.chain.castShadow = true; T.chain.frustumCulled = false; scene.add(T.chain) }
    T.turret = src('claw_turret'); T.boom = new THREE.Group(); T.b1 = show(inst('claw_boom1')); T.b2 = show(inst('claw_boom2')); T.b3 = show(inst('claw_boom3')); T.boom.add(T.b1, T.b2, T.b3); scene.add(T.boom)
    T.head = new THREE.Group(); T.head.add(show(inst('claw_head'))); T.fingers = [0, 1, 2].map(k => { const a = new THREE.Group(), f = show(inst('claw_finger')); a.rotation.y = k * 2.0944; f.position.set(-.22, 0, 0); a.add(f); T.head.add(a); return f }); scene.add(T.head)
    scene.traverse(o => { if (o.isMesh) o.frustumCulled = o.frustumCulled && !o.isInstancedMesh })
  }
  let bat = null
  if (props) { const b = props.node('battery'), band = props.node('em_cyan_batband'); if (b) { const N = 40; bat = { body: new THREE.InstancedMesh(b.geometry, b.material, N), band: band ? new THREE.InstancedMesh(band.geometry, glow(EM.cyan, 3.2), N) : null, N }; bat.body.castShadow = true; bat.body.frustumCulled = false; scene.add(bat.body); if (bat.band) { bat.band.frustumCulled = false; scene.add(bat.band) } }
    fx.setScrap(['debris_bolt', 'debris_nut', 'debris_gear', 'debris_plate'].map(n => props.node(n)).filter(Boolean), sim.height) }
  // ---------------------------------------------------------------- camera: whole arena, gentle zoom on the action, shake
  const camS = { tx: 0, tz: -1.5, zoom: 1, trauma: 0, t: 0 }, CAMDIR = new THREE.Vector3(0, 16.5, 19.0), look = new THREE.Vector3()
  let stop = 0, flash = 0, time = 0
  const shake = (a, hs = 0) => { camS.trauma = Math.min(1, Math.max(camS.trauma, a)); stop = Math.max(stop, hs) }
  let dbg = null
  function camera(S, dt, lob) {
    if (dbg) { cam.position.set(dbg[0], dbg[1], dbg[2]); cam.lookAt(dbg[3], dbg[4], dbg[5]); if (dbg[6] && cam.fov !== dbg[6]) { cam.fov = dbg[6]; cam.updateProjectionMatrix() } return }
    let n = 0, cx = 0, cz = 0, sprd = 0; for (const m of S.m) if (m.on && m.st !== 'dead') { cx += m.x; cz += m.z; n++ } if (n) { cx /= n; cz /= n; for (const m of S.m) if (m.on && m.st !== 'dead') sprd = Math.max(sprd, Math.hypot(m.x - cx, m.z - cz)) }
    const play = S.phase === 'play' || S.phase === 'intro', wide = cam.aspect < 1.5 ? 1.5 / cam.aspect : 1, k = 1 - Math.exp(-2.2 * dt)
    camS.tx += ((lob ? -3.3 + Math.sin(time * .13) * .5 : play ? cx * .22 : 0) - camS.tx) * k; camS.tz += ((play ? cz * .2 : 0) - 1.5 - camS.tz) * k; camS.zoom += ((lob ? .97 : play ? lerp(.90, 1, ss(2.5, 7, sprd)) : 1.04) * wide - camS.zoom) * k
    camS.trauma = Math.max(0, camS.trauma - dt * 1.9); camS.t += dt; const s = camS.trauma * camS.trauma, nx = Math.sin(camS.t * 61) + Math.sin(camS.t * 37.7 + 1), ny = Math.sin(camS.t * 53 + 2) + Math.sin(camS.t * 29.3)
    look.set(camS.tx, -.2, camS.tz); cam.position.copy(CAMDIR).multiplyScalar(camS.zoom).add(look); cam.position.x += nx * s * .22; cam.position.y += ny * s * .18; cam.lookAt(look); cam.rotation.z += nx * s * .008
  }
  // ---------------------------------------------------------------- traps and arena lights from the sim state
  const ball = { x: 0, z: 0 }, saw = { x: 0, z: 0 }, M4 = new THREE.Matrix4(), V = new THREE.Vector3(), V2 = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), DOWN = new THREE.Vector3(0, -1, 0), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0)
  const C1 = new THREE.Color()
  const anim = { pit: [0, 0], claw: { x: sim.clawRest.x, y: 3.4, z: sim.clawRest.z, open: 0 }, hubC: new THREE.Color(EM.cyan[0], EM.cyan[1], EM.cyan[2]), boltT: 0, fireT: 0 }
  function trapsUpdate(S, dt) {
    const tr = S.traps, pulse = .8 + .2 * Math.sin(time * 4), blink = Math.sin(time * 26) > 0 ? 1 : .25
    const stateK = (t, c) => t.st === 'ready' ? [c, 2.4 * pulse] : t.st === 'warn' ? [EM.white, 4.5 * blink] : t.st === 'cool' ? [c, .22] : [EM.red, 3.6 * (.7 + .3 * Math.sin(time * 14))]
    for (const p of T.pads) { p.press = Math.max(0, p.press - dt * 4); p.g.position.y = -.06 * Math.min(1, p.press * 1.6); const [c, k] = stateK(tr[p.p.trap], TRAPCOL[p.p.trap]); tint(p.rim, c, k) }
    for (const b of T.buttons) { b.press = Math.max(0, b.press - dt * 3); b.bar.position.z = -.1 * Math.min(1, b.press * 1.6); const [c, k] = stateK(tr[b.b.trap], TRAPCOL[b.b.trap]); tint(b.strip, c, k) }
    // pits
    const po = tr.pits.st === 'on' ? 1 : 0
    L.pits.forEach((p, k) => { const a = anim.pit[k] += (po - anim.pit[k]) * (1 - Math.exp(-(po ? 16 : 6) * dt)); const rattle = tr.pits.st === 'warn' ? .035 * Math.sin(time * 70 + k) + .03 : 0; for (const d of T.doors) if (d.pit === k) d.hinge.rotation.z = -(a * 1.5 + rattle)
      pitL[k].intensity = a * 60 + (tr.pits.st === 'warn' ? 6 * blink : 0); const e = T.em['em_orange_embers' + k]; if (e) tint(e[0], EM.orange, .5 + 3.2 * a + .3 * Math.sin(time * 9 + k)) })
    anim.fireT -= dt; if (anim.fireT <= 0) { anim.fireT = .035; L.pits.forEach((p, k) => { if (anim.pit[k] > .5) { const x = p.x + (Math.random() - .5) * 1.5, z = p.z + (Math.random() - .5) * 1.5; fx.spark(x, -.4, z, (Math.random() - .5) * 1.5, 4 + Math.random() * 5, (Math.random() - .5) * 1.5, 5, 1.8 + Math.random(), .3, .6, .05, .05, -3); if (Math.random() < .3) fx.puff(x, .1, z, { size: .5, life: .9, alpha: .3, shade: .1, hot: .7, vy: 2.2 }) } }) }
    // saws
    const sw = tr.saws; T.collar.rotation.y = sw.ang; T.saws.forEach((s, k) => { s.arm.position.z = (sw.ext - 1) * .9; s.blade.rotation.y -= dt * (8 + 70 * sw.ext); if (sw.ext > .5 && Math.random() < .35) { sim.sawPos(S, k, saw); fx.spark(saw.x, .12, saw.z, (Math.random() - .5) * 5, 1 + Math.random() * 3, (Math.random() - .5) * 5, 5, 3, 1, .3, .04, .04) } })
    // crane
    const c = tr.crane; if (T.mast) T.mast.rotation.y = c.phi; sim.ballPos(c, ball)
    const out = ss(5.9, 7.3, Math.max(Math.abs(ball.x), Math.abs(ball.z))), by = Math.max(lerp(2.7, .86, c.drop), lerp(.86, 2.05, out))
    if (T.ball) { T.ball.position.set(ball.x, by, ball.z); T.ball.rotation.y = c.bphi * 2 }
    if (T.chain) { const tx = L.crane.x - L.crane.R * Math.cos(c.phi), tz = L.crane.z + L.crane.R * Math.sin(c.phi); V.set(ball.x - tx, by + .95 - 3.55, ball.z - tz); const len = V.length(), n = Math.min(28, Math.ceil(len / .2)); V.normalize(); Q.setFromUnitVectors(DOWN, V)
      for (let i = 0; i < n; i++) { Q2.setFromAxisAngle(UP, i % 2 ? 1.5708 : 0); M4.compose(V2.set(tx, 3.55, tz).addScaledVector(V, i * .2), Q.clone().multiply(Q2), ONE); T.chain.setMatrixAt(i, M4) } T.chain.count = n; T.chain.instanceMatrix.needsUpdate = true }
    if (T.lamp) tint(T.lamp, EM.amber, c.st === 'warn' || c.st === 'on' ? 5 * blink : .5)
    // claw: turret aims, boom telescopes to the wrist, head hangs level
    const w = tr.claw, A = anim.claw, ty = w.st === 'warn' ? 3.2 : w.st === 'on' ? lerp(3.2, 1.95, 1 - w.t / .22) : w.st === 'hold' ? 1.95 + w.lift * 1.5 : 3.4
    A.x = w.x; A.z = w.z; A.y += (ty - A.y) * (1 - Math.exp(-(w.st === 'on' ? 60 : 9) * dt)); A.open += (((w.st === 'warn' || w.st === 'on') ? 1 : w.st === 'hold' ? 0 : .35) - A.open) * (1 - Math.exp(-18 * dt))
    if (T.head) { const px = L.claw.x, py = 1.6, pz = L.claw.z, dx = A.x - px, dz = A.z - pz, d = Math.hypot(dx, dz), dy = A.y - py, len = Math.max(2.75, Math.hypot(d, dy)), yaw = Math.atan2(dx, dz), pitch = Math.atan2(dy, d)
      if (T.turret) T.turret.rotation.y = yaw; T.boom.position.set(px, py, pz); T.boom.rotation.set(-pitch, yaw, 0, 'YXZ'); T.b3.position.z = len - 2.7; T.b2.position.z = (len - 2.7) / 2
      T.head.position.set(px + Math.sin(yaw) * Math.cos(pitch) * len, py + Math.sin(pitch) * len, pz + Math.cos(yaw) * Math.cos(pitch) * len); T.head.rotation.y = yaw + time * (w.st === 'hold' ? 5 : 0); for (const f of T.fingers) f.rotation.z = -A.open * .75 + .12 }
    // hub: colour of whoever is banking, bolts to the carrier
    const H = S.hub, hc = H.who >= 0 ? mechs[H.who]?.color || EM.cyan : EM.cyan, danger = sw.st === 'warn' || sw.st === 'on'; anim.hubC.lerp(C1.setRGB(danger ? 1 : hc[0], danger ? .15 : hc[1], danger ? .1 : hc[2]), 1 - Math.exp(-8 * dt))
    const hk = 2.6 * (.85 + .15 * Math.sin(time * 5)) + (H.who >= 0 ? 1.6 * H.prog : 0) + (danger ? blink : 0); if (T.core) T.core.material.color.copy(anim.hubC).multiplyScalar(hk); if (T.ring) T.ring.material.color.copy(anim.hubC).multiplyScalar(1.6 + (H.who >= 0 ? 1.5 : 0) * (.6 + .4 * Math.sin(time * 12)))
    hubL.color.copy(anim.hubC); hubL.intensity = 34 + 22 * Math.sin(time * 5) * .2 + (H.who >= 0 ? 30 : 0)
    anim.boltT -= dt; if (H.who >= 0 && anim.boltT <= 0) { anim.boltT = .07; const m = S.m[H.who]; fx.bolt({ x: 0, y: 1.15, z: 0 }, { x: m.x, y: m.y + .8, z: m.z }, [hc[0] * 5 + .6, hc[1] * 5 + .6, hc[2] * 5 + .6], 8, .3, .06) }
    const cd = T.em.em_cyan_conduit; if (cd) tint(cd[0], danger || tr.pits.st === 'on' || tr.pits.st === 'warn' ? EM.orange : EM.cyan, 1.5 + .5 * Math.sin(time * 3) + (H.who >= 0 ? 1 : 0))
    S.m.forEach((m, i) => { const col = ['red', 'blue', 'green', 'yellow'][i], k = m.on ? (m.st === 'dead' ? .3 + .7 * Math.abs(Math.sin(time * 9)) : 1.7 + .3 * Math.sin(time * 2 + i)) : .15; for (const o of T.em['em_' + col + '_rail'] || []) tint(o, EM[col], k * 1.3); for (const o of T.em['em_' + col + '_spawn'] || []) tint(o, EM[col], m.inv > 0 ? 2.2 * blink : k) })
  }
  function batteries(S, dt) {
    if (!bat) return; let n = 0; const put = (x, y, z, ry, tiltA, s) => { if (n >= bat.N) return; Q.setFromAxisAngle(UP, ry); Q2.setFromAxisAngle(V2.set(1, 0, 0), tiltA); M4.compose(V.set(x, y, z), Q.multiply(Q2), V2.set(s, s, s)); bat.body.setMatrixAt(n, M4); bat.band?.setMatrixAt(n, M4); n++ }
    for (const b of S.bat) { const rest = b.vy === 0 && b.y < 1; put(b.x, b.y + (rest ? .32 + .08 * Math.sin(time * 3 + b.id) : .15), b.z, time * 2 + b.id, rest ? .35 : time * 6 + b.id, 1.05) }
    S.m.forEach((m, i) => { const v = mechs[i]; if (!v || !m.on || m.st === 'dead') return; for (let k = 0; k < Math.min(m.carry, CARRY_MAX); k++) { const a = time * 2.6 + k * 6.283 / Math.max(1, m.carry); put(v.shown.x + Math.sin(a) * .62, v.shown.y + 1.85 + .06 * Math.sin(time * 5 + k), v.shown.z + Math.cos(a) * .62, a, .5, .62) } })
    bat.body.count = n; bat.body.instanceMatrix.needsUpdate = true; if (bat.band) { bat.band.count = n; bat.band.instanceMatrix.needsUpdate = true }
  }
  // ---------------------------------------------------------------- effects for sim events
  const WHITE = [6, 5, 3.4], HOT = [6, 2.6, .7]
  function event(e, S) {
    for (const v of mechs) v?.event(e)
    const c = i => mechs[i]?.color || [1, 1, 1], c3 = (i, k = 4) => { const q = c(i); return [q[0] * k + .4, q[1] * k + .4, q[2] * k + .4] }
    switch (e.k) {
      case 'ram': fx.burst(e.x, .6, e.z, e.big ? 46 : 16, { speed: e.big ? 11 : 7, col: WHITE }); if (e.big) { fx.ring(e.x, 0, e.z, [3, 2.4, 1.6], .3, 2.6, .32); fx.debris(e.x, .7, e.z, 4); fx.cloud(e.x, .4, e.z, 4, { shade: .7, alpha: .3 }); shake(.62, .07); flash = Math.max(flash, .1) } else shake(.22, .02); break
      case 'bump': fx.burst(e.x, .5, e.z, 5, { speed: 4, life: .25 }); break
      case 'wall': fx.burst(e.x, .5, e.z, Math.min(22, 4 + e.v * 1.6), { speed: 3 + e.v * .5, col: HOT }); if (e.v > 6) { shake(.3); fx.cloud(e.x, .3, e.z, 2, { shade: .7, alpha: .25 }) } break
      case 'punch': if (e.hit) { fx.burst(e.x, .8, e.z, 34, { speed: 10, col: WHITE }); fx.ring(e.x, 0, e.z, [3.5, 1.6, .5], .2, 2.2, .28); shake(.55, .07) } else fx.cloud(e.x, .7, e.z, 2, { shade: .8, alpha: .2, size: .3 }); break
      case 'shredHit': fx.burst(e.x, .7, e.z, 12, { speed: 9, col: WHITE, life: .3 }); shake(.2); break
      case 'sawHit': fx.burst(e.x, .5, e.z, 40, { speed: 11, col: WHITE }); fx.ring(e.x, 0, e.z, [3, 3, 3], .3, 2, .25); fx.debris(e.x, .5, e.z, 3); shake(.5, .05); break
      case 'ballHit': fx.burst(e.x, .8, e.z, 60, { speed: 13, col: WHITE }); fx.ring(e.x, 0, e.z, [4, 3, 1.5], .5, 3.6, .4); fx.debris(e.x, .8, e.z, 7, 9); fx.cloud(e.x, .5, e.z, 6, { shade: .6, alpha: .35 }); shake(.95, .11); flash = Math.max(flash, .18); break
      case 'ko': if (e.why === 'pit') { fx.burst(e.x, .2, e.z, 70, { speed: 5, up: 9, col: HOT, life: .8, g: 8 }); fx.cloud(e.x, .3, e.z, 10, { shade: .1, hot: 1, alpha: .5, size: .8, rise: 2.5 }); shake(.8, .1) }
        else { fx.burst(e.x, .7, e.z, 90, { speed: 12, col: WHITE, life: .7 }); fx.burst(e.x, .7, e.z, 40, { speed: 8, col: c3(e.i, 6), life: .9, w: .08 }); fx.cloud(e.x, .5, e.z, 14, { shade: .12, hot: 1, alpha: .55, size: .9, life: 1.4, sp: 2.2 }); fx.debris(e.x, .8, e.z, 12, 10); fx.ring(e.x, 0, e.z, c3(e.i, 5), .4, 4.2, .5, 4, .3); shake(1, .13) } flash = Math.max(flash, .22); break
      case 'fall': fx.burst(e.x, .1, e.z, 24, { speed: 5, up: 4, col: HOT }); shake(.3); break
      case 'land': fx.cloud(e.x, .15, e.z, 5, { shade: .75, alpha: .3, size: .4, rise: .3, sp: 2.4 }); fx.ring(e.x, sim.height(e.x, e.z), e.z, [1.2, 1.1, 1], .2, 1.4, .25, 2); if (e.v > 8) shake(.4, .03); break
      case 'pick': fx.burst(e.x, .5, e.z, 10, { speed: 3, up: 4, col: [1, 4.5, 6], life: .4, g: 6 }); fx.ring(e.x, sim.height(e.x, e.z), e.z, [.6, 3, 4], .1, 1, .25, 2.5); break
      case 'bank': { const m = S.m[e.i]; for (let k = 0; k < 3; k++) fx.bolt({ x: 0, y: 1.2, z: 0 }, { x: m.x, y: m.y + .8, z: m.z }, c3(e.i, 6), 9, .4, .09, .16); fx.burst(0, 1.45, 0, 26, { speed: 6, up: 5, col: c3(e.i, 6), life: .6 }); fx.ring(0, 0, 0, c3(e.i, 4), 1.2, 3.4, .45, 3, .2); shake(.16); break }
      case 'trap': shake(.2); if (e.name === 'pits') for (const p of L.pits) fx.ring(p.x, 0, p.z, [4, 1.2, .2], .4, 1.9, .7, 3); if (e.name === 'saws') fx.ring(0, 0, 0, [4, .6, .3], 1.2, 2.6, .6, 3); break
      case 'trapOn': if (e.name === 'pits') for (const p of L.pits) { fx.burst(p.x, 0, p.z, 40, { speed: 4, up: 9, col: HOT, life: .7, g: 10 }); fx.cloud(p.x, .2, p.z, 5, { shade: .1, hot: 1, alpha: .5 }) } if (e.name === 'saws') fx.burst(0, .3, 0, 50, { speed: 9, col: WHITE }); shake(.35); break
      case 'pad': { const p = T.pads.find(p => p.p.x === e.x && p.p.z === e.z); if (p) p.press = 1; fx.ring(e.x, 0, e.z, [3, 3, 3], .7, 2.1, .4, 3, .15); fx.burst(e.x, .1, e.z, 16, { speed: 6, up: 2, col: HOT }); fx.cloud(e.x, .1, e.z, 4, { shade: .75, alpha: .3, sp: 3, rise: .2 }); shake(.4, .04); break }
      case 'button': { const b = T.buttons.find(b => b.b.x === e.x && b.b.z === e.z); if (b) b.press = 1; fx.burst(e.x, .5, e.z, 22, { speed: 7, col: WHITE }); shake(.3); break }
      case 'clawSnap': fx.burst(e.x, 1, e.z, e.hit ? 30 : 12, { speed: 7, col: WHITE }); shake(e.hit ? .5 : .2, e.hit ? .05 : 0); break
      case 'clawThrow': fx.cloud(e.x, 1.6, e.z, 4, { shade: .7, alpha: .3 }); break
      case 'spawn': { const sp = L.spawn[e.i]; fx.ring(sp[0], sim.height(sp[0], sp[1]), sp[1], c3(e.i, 4), .1, 1.7, .5, 3); fx.burst(sp[0], 1, sp[1], 20, { speed: 4, up: 5, col: c3(e.i, 5), g: 8 }); break }
      case 'batBounce': if (e.v > 3) fx.burst(e.x, .1, e.z, 4, { speed: 2.5, up: 2, col: [1, 3.5, 5], life: .25 }); break
      case 'steal': { const a = S.m[e.i], b = S.m[e.j]; fx.bolt({ x: b.x, y: b.y + .9, z: b.z }, { x: a.x, y: a.y + .9, z: a.z }, [1.5, 4, 7], 7, .3, .08, .14); break }
      case 'atk': { const m = S.m[e.i]; if (e.a === 'dash') { fx.ring(m.x, m.y, m.z, [1.2, 3, 6], .3, 1.8, .3, 3); for (let k = 0; k < 4; k++) fx.bolt({ x: m.x, y: m.y + .6, z: m.z }, { x: m.x + (Math.random() - .5) * 2.4, y: m.y + .2 + Math.random(), z: m.z + (Math.random() - .5) * 2.4 }, [1.5, 4, 7], 5, .2, .05, .12) } if (e.a === 'nitro') { fx.cloud(m.x - Math.sin(m.th) * .7, m.y + .3, m.z - Math.cos(m.th) * .7, 6, { shade: .2, hot: 1, alpha: .5 }) } break }
    }
  }
  // ---------------------------------------------------------------- frame
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, quality.dpr); r.setPixelRatio(dpr); r.setSize(w, h, false); cam.aspect = w / h; cam.fov = 34; cam.updateProjectionMatrix(); post.resize(quality.msaa) }
  const quality = { dpr: 1.5, msaa: 4 }
  function frame(S, dt, simDt, o) {
    time += dt; flash = Math.max(0, flash - dt * 1.6); post.U.uFlash.value = flash * .5; post.U.uTime.value = time; post.U.uAb.value = o && o.lobby ? 0 : camS.trauma * camS.trauma * .3
    S.m.forEach((m, i) => mechs[i]?.update(m, simDt, time, false, sim.height(m.x, m.z)))
    if (traps) trapsUpdate(S, simDt); batteries(S, simDt); camera(S, dt, o && o.lobby); fx.update(simDt > 0 ? dt : dt * .15, cam, canvas.clientHeight); post.render(scene, cam)
  }
  const P = new THREE.Vector3(); function project(x, y, z) { P.set(x, y, z).project(cam); return [(P.x * .5 + .5) * canvas.clientWidth, (-P.y * .5 + .5) * canvas.clientHeight, P.z < 1] }
  resize()
  return { setCam(a) { dbg = a; if (!a) { cam.fov = 34; cam.updateProjectionMatrix() } }, frame, event, resize, project, shake, fx, scene, cam, r, post, mechs, quality, T, lights: { key, fill, cool, hemi, hubL }, takeStop() { const s = stop; stop = 0; return s }, missing: [arena, traps, props, shop].map((a, i) => a ? null : files[i]).filter(Boolean) }
}
