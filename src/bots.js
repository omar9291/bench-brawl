// Computer players. Reads the sim state, returns the same input a human gives: {x, z, act}.
import { MECHS } from './sim.js'
export function makeBots(sim) {
  // skill 0 easy, 1 normal, 2 hard. think: seconds between decisions, atk: chance per tick to attack a rival in reach, hunt: chance to chase a rival when no battery is near,
  // carrier: chance to go for a rival with 2+ batteries, pad: chance to walk to a trap pad, spring: chance per tick to spring a trap on a rival in its zone, speed: stick deflection
  const SKILL = [
    { think: [.55, .6], atk: .03, hunt: .12, carrier: .12, pad: .03, spring: .01, speed: .8, space: 1.9 },
    { think: [.35, .4], atk: .08, hunt: .4, carrier: .35, pad: .07, spring: .05, speed: .92, space: 1.4 },
    { think: [.25, .3], atk: .25, hunt: .7, carrier: .6, pad: .10, spring: 1, speed: 1, space: 0 },
  ]
  let K = SKILL[1]
  const L = sim.L, mem = [0, 1, 2, 3].map(i => ({ t: 0, goal: null, jx: 0, jz: 0, hold: 0, seed: 77 + i * 131, press: 0 }))
  const rnd = b => { b.seed = (Math.imul(b.seed, 1103515245) + 12345) >>> 0; return b.seed / 4294967296 }
  const P = { x: 0, z: 0 }
  function think(S, i, dt) {
    const m = S.m[i], c = MECHS[i], b = mem[i], out = { x: 0, z: 0, act: 0 }
    if (S.phase !== 'play' || m.st !== 'alive') return out
    b.t -= dt; b.press = Math.max(0, b.press - dt)
    // nearest rival
    let foe = -1, fd = 99; S.m.forEach((o, j) => { if (j === i || !o.on || o.st !== 'alive') return; const d = Math.hypot(o.x - m.x, o.z - m.z); if (d < fd) { fd = d; foe = j } })
    if (b.t <= 0) {
      b.t = K.think[0] + rnd(b) * K.think[1]; b.jx = (rnd(b) - .5) * .5; b.jz = (rnd(b) - .5) * .5
      const sawsUp = S.traps.saws.st === 'warn' || S.traps.saws.st === 'on'
      if (m.carry >= 1 && !(sawsUp && m.carry < 3)) { const a = Math.atan2(m.x, m.z) + b.jx * .4; b.goal = { x: Math.sin(a) * 1.95, z: Math.cos(a) * 1.95, why: 'bank' } }
      else {
        let best = null, bd = 99; for (const q of S.bat) { if (q.y > 1.5) continue; const d = Math.hypot(q.x - m.x, q.z - m.z) + (sawsUp && Math.hypot(q.x, q.z) < 3.2 ? 6 : 0); if (d < bd) { bd = d; best = q } }
        if (best) b.goal = { x: best.x, z: best.z, why: 'bat' }
        else if (foe >= 0 && rnd(b) < K.hunt) b.goal = { x: S.m[foe].x, z: S.m[foe].z, why: 'hunt' }
        else { const p = L.pads[(rnd(b) * 4) | 0]; b.goal = { x: p.x, z: p.z, why: 'pad' } }
        // a rival carries a lot: go and ram it
        if (foe >= 0 && S.m[foe].carry >= 2 && fd < 5 && rnd(b) < K.carrier) b.goal = { x: S.m[foe].x, z: S.m[foe].z, why: 'hunt' }
        // sometimes spring a trap on purpose
        if (rnd(b) < K.pad) { const k = (rnd(b) * 4) | 0, p = L.pads[k]; if (S.traps[p.trap].st === 'ready') b.goal = { x: p.x, z: p.z, why: 'pad' } }
        else if (rnd(b) < K.pad * .5) { const k = (rnd(b) * 4) | 0, q = L.buttons[k]; if (S.traps[q.trap].st === 'ready') b.goal = { x: q.x - q.nx * .2, z: q.z - q.nz * .2, why: 'button' } }
      }
    }
    let tx = b.goal ? b.goal.x : 0, tz = b.goal ? b.goal.z : 3
    if (b.goal && b.goal.why === 'hunt' && foe >= 0) { tx = S.m[foe].x; tz = S.m[foe].z }
    let dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d
    // walk around the hub instead of into it
    const t = clamp(-(m.x * dx + m.z * dz), 0, d), cx = m.x + dx * t, cz = m.z + dz * t, cd = Math.hypot(cx, cz), R = L.hub.r + c.r + .25
    if (cd < R && d > R && !(b.goal && b.goal.why === 'bank')) { const s = (m.x * dz - m.z * dx) > 0 ? 1 : -1, k = (R - cd) / R * 1.6; dx += dz * s * k; dz += -dx * s * k }
    // keep off open or opening pits
    const pit = S.traps.pits.st
    if (pit === 'warn' || pit === 'on') for (const p of L.pits) { const ex = m.x - p.x, ez = m.z - p.z, e = Math.max(Math.abs(ex), Math.abs(ez)); if (e < p.hw + 1.1) { const k = (p.hw + 1.1 - e) * 2.2, n = Math.hypot(ex, ez) || 1; dx += ex / n * k; dz += ez / n * k } }
    // keep clear of the saws and the swinging ball
    if (S.traps.saws.ext > .3 || S.traps.saws.st === 'warn') { const r = Math.hypot(m.x, m.z); if (r < L.saws.rad + 1.3) { const k = (L.saws.rad + 1.3 - r) * 1.5; dx += m.x / (r || 1) * k; dz += m.z / (r || 1) * k } }
    if (S.traps.crane.st === 'warn' || S.traps.crane.st === 'on') { sim.ballPos(S.traps.crane, P); const ex = m.x - P.x, ez = m.z - P.z, e = Math.hypot(ex, ez); if (e < 3) { dx += ex / (e || 1) * (3 - e); dz += ez / (e || 1) * (3 - e) } }
    if (K.space && !(b.goal && b.goal.why === 'hunt')) S.m.forEach((o, j) => { if (j === i || !o.on || o.st !== 'alive') return; const ex = m.x - o.x, ez = m.z - o.z, e = Math.hypot(ex, ez) || 1; if (e < K.space) { const k = (K.space - e) / K.space * 2.2; dx += ex / e * k; dz += ez / e * k } })
    const n = Math.hypot(dx, dz) || 1; out.x = dx / n * K.speed; out.z = dz / n * K.speed
    if (b.goal && d < .25 && b.goal.why !== 'hunt') { out.x *= .2; out.z *= .2 }
    // attack: a rival in reach, or stand on a ready pad while rivals are in its trap zone
    if (m.cd <= 0 && foe >= 0 && S.m[foe].inv <= 0) {
      const o = S.m[foe], fx = Math.sin(m.th), fz = Math.cos(m.th), ex = (o.x - m.x) / (fd || 1), ez = (o.z - m.z) / (fd || 1), facing = fx * ex + fz * ez
      const reach = c.atk === 'punch' ? 1.75 : c.atk === 'dash' ? 3.6 : c.atk === 'shred' ? 1.45 : 4.2
      if (fd < reach && (c.atk === 'shred' || facing > .8) && b.press <= 0 && rnd(b) < K.atk) { out.act = 1; b.press = .3; if (c.atk === 'dash') { out.x = ex; out.z = ez } }
    }
    if (m.cd <= 0 && b.press <= 0) for (const p of L.pads) if (Math.hypot(m.x - p.x, m.z - p.z) < p.r && S.traps[p.trap].st === 'ready') {
      let danger = 0; S.m.forEach((o, j) => { if (j === i || !o.on || o.st !== 'alive') return; if (p.trap === 'saws' ? Math.hypot(o.x, o.z) < 3 : sim.inPit(o.x, o.z, .5) >= 0) danger++ })
      const self = p.trap === 'saws' ? Math.hypot(m.x, m.z) < 3.2 : sim.inPit(m.x, m.z, .6) >= 0
      if (((danger > 0 && rnd(b) < K.spring) || (b.goal && b.goal.why === 'pad' && rnd(b) < .08)) && !self) { out.act = 1; b.press = .4 }
    }
    return out
  }
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v
  return { think, setSkill(k) { K = SKILL[Math.max(0, Math.min(2, k | 0))] }, get skill() { return SKILL.indexOf(K) } }
}
