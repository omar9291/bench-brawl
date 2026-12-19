// Game rules only: no drawing, no DOM. The same code runs in the browser, in Node tests, on the host and on guests.
// World: x right, z toward the camera, y up. Heading th: 0 looks along +z, sin(th) is x.
export const DT = 1 / 60, G = 24, ROUND_TIME = 100, ROUNDS = 3, CARRY_MAX = 5, BAT_MAX = 7
export const MECHS = [
  { id: 'cinder', name: 'CINDER', tag: 'HEAVY BRAWLER', color: '#e0432f', r: .62, mass: 1.45, hp: 130, top: 4.9, accel: 26, drag: 9, turn: 9, style: 'tank', atk: 'punch', cd: 1.2, dur: .55 },
  { id: 'volt', name: 'VOLT', tag: 'FAST STRIKER', color: '#3b8cf0', r: .52, mass: .85, hp: 105, top: 7.8, accel: 15, drag: 2.2, turn: 14, style: 'hover', atk: 'dash', cd: 1.1, dur: .30 },
  { id: 'springbox', name: 'SPRINGBOX', tag: 'SHREDDER', color: '#58c244', r: .54, mass: 1.0, hp: 125, top: 6.0, accel: 30, drag: 10, turn: 12, style: 'hop', atk: 'shred', cd: 1.4, dur: .75 },
  { id: 'bumper', name: 'BUMPER', tag: 'RAMMER', color: '#f5b921', r: .60, mass: 1.3, hp: 150, top: 8.2, accel: 16, drag: 5, turn: 5.6, mag: .72, style: 'car', atk: 'nitro', cd: 2.2, dur: .85 },
]
const TRAP = { pits: { warn: 1.5, on: 3.5, cool: 9 }, saws: { warn: 1.2, on: 4.2, cool: 9 }, crane: { warn: 1.3, on: 1.25, back: 1.6, cool: 9 }, claw: { warn: 1.1, on: .22, hold: .55, back: .5, cool: 9 } }
// Knock-back: every hit goes through KB and a speed cap, and a stunned mech brakes hard. A punch moves a mech about 3 units of the 14 wide arena, not across it.
const KB = .58, KBCAP = 10.5, STUN_DRAG = 3, REGEN_WAIT = 3.5, REGEN = 6   // left alone for 3.5 s, a mech repairs 6 HP a second: knockouts come from big hits and traps, not from small bumps adding up
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v

export function makeSim(L) {
  const A = L.A, U = L.U, R = L.ramp
  const height = (x, z) => { const ax = Math.abs(x), az = Math.abs(z), u = ax + az; if (u <= R.u0 || Math.abs(ax - az) > R.w) return 0; return R.h * Math.min(1, (u - R.u0) / (R.u1 - R.u0)) }
  const rnd = S => { S.seed = (Math.imul(S.seed, 1664525) + 1013904223) >>> 0; return S.seed / 4294967296 }
  const inPit = (x, z, grow = 0) => L.pits.findIndex(p => Math.abs(x - p.x) < p.hw + grow && Math.abs(z - p.z) < p.hw + grow)
  const ballPos = (c, out) => { out.x = L.crane.x - L.crane.R * Math.cos(c.bphi); out.z = L.crane.z + L.crane.R * Math.sin(c.bphi); return out }
  const sawPos = (S, k, out) => { const s = S.traps.saws, a = s.ang + k * 2 * Math.PI / L.saws.n, r = L.hub.r - .15 + (L.saws.rad - L.hub.r + .15) * s.ext; out.x = Math.sin(a) * r; out.z = Math.cos(a) * r; return out }
  const clawRest = { x: L.claw.x + 1.5, z: L.claw.z - 1.5 }
  const tmp = { x: 0, z: 0 }

  function create(opts = {}) {
    const S = { tick: 0, time: 0, seed: (opts.seed ?? 12345) >>> 0, phase: 'lobby', t: 0, round: 1, clock: ROUND_TIME, m: [], bat: [], batT: 1, nid: 1, ev: [],
      hub: { who: -1, prog: 0, n: 0 },
      traps: { pits: { st: 'ready', t: 0, owner: -1 }, saws: { st: 'ready', t: 0, owner: -1, ang: 0, ext: 0 },
        crane: { st: 'ready', t: 0, owner: -1, phi: 0, bphi: 0, w: 0, drop: 0, hit: 0 }, claw: { st: 'ready', t: 0, owner: -1, x: clawRest.x, z: clawRest.z, tx: 0, tz: 0, grab: -1, lift: 0, tgt: -1 } } }
    for (let i = 0; i < 4; i++) S.m.push({ on: 1, bot: 0, x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, th: 0, hp: MECHS[i].hp, st: 'alive', stT: 0, inv: 0, cd: 0, atk: 0, hitDone: 0, tick: 0, stun: 0, carry: 0, score: 0, kos: 0, lastHit: -1, lastHitT: -99, air: 0, act0: 0, flash: 0, dist: 0 })
    place(S); return S
  }
  function place(S) {
    S.m.forEach((m, i) => { const sp = L.spawn[i]; m.x = sp[0]; m.z = sp[1]; m.y = height(m.x, m.z); m.vx = m.vz = m.vy = 0; m.th = Math.atan2(-m.x, -m.z); m.hp = MECHS[i].hp; m.st = 'alive'; m.inv = 0; m.cd = 0; m.atk = 0; m.stun = 0; m.carry = 0; m.air = 0; m.lastHit = -1 })
    S.bat.length = 0; S.batT = .6; S.hub.who = -1; S.hub.prog = 0
    for (const k in S.traps) { const t = S.traps[k]; t.st = 'ready'; t.t = 0; t.owner = -1 }
    Object.assign(S.traps.saws, { ext: 0 }); Object.assign(S.traps.crane, { phi: 0, bphi: 0, w: 0, drop: 0 }); Object.assign(S.traps.claw, { x: clawRest.x, z: clawRest.z, grab: -1, lift: 0 })
  }
  function startMatch(S) { S.round = 1; S.m.forEach(m => { m.score = 0; m.kos = 0 }); startRound(S) }
  function startRound(S) { place(S); S.phase = 'intro'; S.t = 3; S.clock = ROUND_TIME; S.ev.push({ k: 'intro', round: S.round }) }

  function trigger(S, name, by) { const t = S.traps[name]; if (t.st !== 'ready') return false; t.st = 'warn'; t.t = TRAP[name].warn; t.owner = by; if (name === 'crane') t.hit = 0; S.ev.push({ k: 'trap', name, by }); return true }
  function dropBat(S, i, n, kick = 4) {
    const m = S.m[i]
    for (let k = 0; k < n && m.carry > 0; k++) { m.carry--; const a = rnd(S) * 6.283, sp = kick * (.6 + rnd(S) * .8); S.bat.push({ id: S.nid++, x: m.x, z: m.z, y: m.y + .6, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, vy: 5 + rnd(S) * 3, no: i, noT: .9 }) }
  }
  function hurt(S, i, d, by, kind) {
    const m = S.m[i]; if (m.st !== 'alive' && m.st !== 'held' || m.inv > 0) return 0
    m.hp -= d; m.flash = .18; m.hurtT = S.time; if (by >= 0 && by !== i) { m.lastHit = by; m.lastHitT = S.time }
    S.ev.push({ k: 'dmg', i, d, by, kind, x: m.x, z: m.z }); if (m.hp <= 0) ko(S, i, 'boom'); return 1
  }
  function ko(S, i, why) {
    const m = S.m[i]; if (m.st === 'dead') return
    let by = S.time - m.lastHitT < 5 ? m.lastHit : -1
    if (by < 0 && why === 'pit' && S.traps.pits.owner !== i) by = S.traps.pits.owner
    dropBat(S, i, m.carry, 6); m.hp = 0; m.st = 'dead'; m.stT = 2.2; m.vx = m.vz = 0; m.atk = 0
    if (by >= 0) { S.m[by].score++; S.m[by].kos++ }
    S.ev.push({ k: 'ko', i, by, why, x: m.x, z: m.z })
  }
  function capSpeed(m, cap) { const sp = Math.hypot(m.vx, m.vz); if (sp > cap) { m.vx *= cap / sp; m.vz *= cap / sp } }
  function knock(S, i, ix, iz, stun, cap = KBCAP) { const m = S.m[i], k = KB / Math.sqrt(MECHS[i].mass); if (m.inv > 0) return; m.vx += ix * k; m.vz += iz * k; capSpeed(m, cap); m.stun = Math.max(m.stun, stun) }

  function stepMech(S, i, inp, dt) {
    const m = S.m[i], c = MECHS[i]; if (!m.on) return
    m.flash = Math.max(0, m.flash - dt); m.inv = Math.max(0, m.inv - dt); m.cd = Math.max(0, m.cd - dt)
    if (m.st === 'dead') { m.stT -= dt; if (m.stT <= 0) { const sp = L.spawn[i]; Object.assign(m, { st: 'alive', x: sp[0], z: sp[1], y: height(sp[0], sp[1]), vx: 0, vz: 0, vy: 0, hp: c.hp, inv: 2.5, stun: 0, air: 0, atk: 0, th: Math.atan2(-sp[0], -sp[1]) }); S.ev.push({ k: 'spawn', i }) } return }
    if (m.st === 'fall') { m.stT -= dt; m.y -= (2 + (.7 - m.stT) * 14) * dt; m.th += 9 * dt; if (m.stT <= 0) ko(S, i, 'pit'); return }
    if (m.st === 'held') return
    if (m.hp < c.hp && S.phase === 'play' && S.time - (m.hurtT || 0) > REGEN_WAIT) m.hp = Math.min(c.hp, m.hp + REGEN * dt)
    let ix = inp.x || 0, iz = inp.z || 0, mag = Math.hypot(ix, iz); if (mag > 1) { ix /= mag; iz /= mag; mag = 1 }
    const act = inp.act ? 1 : 0, playing = S.phase === 'play'; if (!playing) { ix = iz = mag = 0 }
    // ---- attack
    if (playing && act && !m.act0 && m.cd <= 0 && !m.air && m.stun < .25) {
      m.cd = c.cd; m.atk = c.dur; m.hitDone = 0; m.tick = 0; S.ev.push({ k: 'atk', i, a: c.atk })
      for (const p of L.pads) if (Math.hypot(m.x - p.x, m.z - p.z) < p.r + .25 && trigger(S, p.trap, i)) S.ev.push({ k: 'pad', i, x: p.x, z: p.z })
      if (c.atk === 'dash') { const a = mag > .2 ? Math.atan2(ix, iz) : m.th; m.th = a; m.vx = Math.sin(a) * 12.5; m.vz = Math.cos(a) * 12.5 }
    }
    m.act0 = act
    let top = c.top, acc = c.accel
    if (m.atk > 0) {
      const el = c.dur - m.atk; m.atk = Math.max(0, m.atk - dt)
      if (c.atk === 'punch' && !m.hitDone && el >= .12) {
        m.hitDone = 1; const fx = Math.sin(m.th), fz = Math.cos(m.th); m.vx += fx * 2.5; m.vz += fz * 2.5; let any = 0
        S.m.forEach((o, j) => { if (j === i || !o.on || o.st !== 'alive' || o.air) return; const dx = o.x - m.x, dz = o.z - m.z, d = Math.hypot(dx, dz); if (d < c.r + MECHS[j].r + .75 && (dx * fx + dz * fz) / (d || 1) > .45) { knock(S, j, fx * 20, fz * 20, .45); hurt(S, j, 15, i, 'punch'); any = 1 } })
        S.ev.push({ k: 'punch', i, hit: any, x: m.x + fx * 1.1, z: m.z + fz * 1.1 })
      }
      if (c.atk === 'shred') { top *= .8; m.tick -= dt; if (m.tick <= 0) { m.tick = .2; S.m.forEach((o, j) => { if (j === i || !o.on || o.st !== 'alive' || o.air) return; const dx = o.x - m.x, dz = o.z - m.z, d = Math.hypot(dx, dz) || 1; if (d < c.r + MECHS[j].r + .5) { knock(S, j, dx / d * 3.2, dz / d * 3.2, .14); hurt(S, j, 5, i, 'shred'); S.ev.push({ k: 'shredHit', i, j, x: (m.x + o.x) / 2, z: (m.z + o.z) / 2 }) } }) } }
      if (c.atk === 'nitro') { top *= 1.65; acc *= 3.6 }
      if (c.atk === 'dash') { acc = 0 }
    }
    // ---- drive
    const ctl = m.stun > 0 ? .12 : 1; if (ctl < 1 && !m.air) { const k = Math.exp(-STUN_DRAG * dt); m.vx *= k; m.vz *= k } m.stun = Math.max(0, m.stun - dt)
    if (!m.air) {
      if (c.style === 'car') {
        const sp = Math.hypot(m.vx, m.vz)
        if (mag > .15) { const d = wrap(Math.atan2(ix, iz) - m.th), tr = c.turn * (.5 + .5 * Math.min(1, sp / 3)) * (m.atk > 0 ? .7 : 1); m.th += clamp(d, -tr * dt, tr * dt) }
        const fx = Math.sin(m.th), fz = Math.cos(m.th); let vf = m.vx * fx + m.vz * fz, vs = m.vx * fz - m.vz * fx
        const al = mag > .15 ? Math.cos(wrap(Math.atan2(ix, iz) - m.th)) : 1, want = mag > .15 ? (al < -.25 && m.atk <= 0 ? -top * .55 * mag : top * mag * (m.atk > 0 ? 1 : .4 + .6 * Math.max(0, al))) : 0   // target behind: back up while turning
        if (mag > .15 || m.atk > 0) vf += clamp((m.atk > 0 ? top : want) - vf, -acc * 2 * dt, acc * dt) * ctl; else vf *= Math.exp(-c.drag * dt)
        vs *= Math.exp(-(m.stun > 0 ? 1.5 : 7) * dt); m.vx = fx * vf + fz * vs; m.vz = fz * vf - fx * vs
      } else if (c.style === 'hover') {
        if (mag > .05) { m.vx += ix * acc * dt * ctl; m.vz += iz * acc * dt * ctl; m.th += clamp(wrap(Math.atan2(ix, iz) - m.th), -c.turn * dt, c.turn * dt) }
        const k = Math.exp(-(mag > .05 ? .9 : c.drag) * dt); m.vx *= k; m.vz *= k; const sp = Math.hypot(m.vx, m.vz); if (sp > top && m.atk <= 0 && m.stun <= 0) { const f = 1 - (1 - top / sp) * Math.min(1, 6 * dt); m.vx *= f; m.vz *= f }
      } else {
        if (mag > .05) { const dx = ix * top * mag - m.vx, dz = iz * top * mag - m.vz, d = Math.hypot(dx, dz), st = Math.min(d, acc * dt * ctl); if (d > 1e-6) { m.vx += dx / d * st; m.vz += dz / d * st } m.th += clamp(wrap(Math.atan2(ix, iz) - m.th), -c.turn * dt, c.turn * dt) }
        else { const k = Math.exp(-(m.stun > 0 ? 2 : c.drag) * dt); m.vx *= k; m.vz *= k }
      }
    }
    // ---- move, ground, walls
    const ox = m.x, oz = m.z; m.x += m.vx * dt; m.z += m.vz * dt; m.dist += Math.hypot(m.vx, m.vz) * dt
    if (height(m.x, m.z) - m.y > .28) { if (height(m.x, oz) - m.y <= .28) { m.z = oz; m.vz *= -.3 } else if (height(ox, m.z) - m.y <= .28) { m.x = ox; m.vx *= -.3 } else { m.x = ox; m.z = oz; m.vx *= -.3; m.vz *= -.3 } }
    const h = height(m.x, m.z)
    if (m.air) { m.vy -= G * dt; m.y += m.vy * dt; if (m.y <= h) { const v = -m.vy; m.y = h; m.vy = 0; m.air = 0; if (v > 5) { S.ev.push({ k: 'land', i, x: m.x, z: m.z, v }); if (m.thrown) { hurt(S, i, 12, m.thrown - 1, 'throw'); m.stun = Math.max(m.stun, .5) } } m.thrown = 0 } }
    else if (h < m.y - .14) { m.air = 1; m.vy = 0 } else m.y = h
    const lim = A - c.r, e = .5
    const wall = (speed, bx, bz) => { if (speed > 2.4) { S.ev.push({ k: 'wall', i, x: m.x, z: m.z, v: speed }); for (const b of L.buttons) if (b.nx === bx && b.nz === bz && Math.abs(bx ? m.z - b.z : m.x - b.x) < 1.05 && trigger(S, b.trap, i)) S.ev.push({ k: 'button', i, x: b.x, z: b.z }) } if (speed > 7.5 && m.stun > 0) hurt(S, i, Math.min(8, (speed - 7.5) * 1.6), m.lastHit, 'wall') }
    if (m.x > lim) { m.x = lim; if (m.vx > 0) { wall(m.vx, -1, 0); m.vx *= -e } } else if (m.x < -lim) { m.x = -lim; if (m.vx < 0) { wall(-m.vx, 1, 0); m.vx *= -e } }
    if (m.z > lim) { m.z = lim; if (m.vz > 0) { wall(m.vz, 0, -1); m.vz *= -e } } else if (m.z < -lim) { m.z = -lim; if (m.vz < 0) { wall(-m.vz, 0, 1); m.vz *= -e } }
    const over = (Math.abs(m.x) + Math.abs(m.z) - (U - c.r * 1.414)) / 1.414
    if (over > 0) { const nx = Math.sign(m.x) * .7071, nz = Math.sign(m.z) * .7071; m.x -= nx * over; m.z -= nz * over; const vn = m.vx * nx + m.vz * nz; if (vn > 0) { wall(vn, 9, 9); m.vx -= (1 + e) * vn * nx; m.vz -= (1 + e) * vn * nz } }
    // hub body
    const dh = Math.hypot(m.x, m.z), rr = L.hub.r + c.r
    if (dh < rr && !m.air) { const nx = m.x / (dh || 1), nz = m.z / (dh || 1); m.x = nx * rr; m.z = nz * rr; const vn = m.vx * nx + m.vz * nz; if (vn < 0) { if (-vn > 2.4) S.ev.push({ k: 'wall', i, x: m.x, z: m.z, v: -vn }); m.vx -= 1.5 * vn * nx; m.vz -= 1.5 * vn * nz } }
    // pits
    if (S.traps.pits.st === 'on' && !m.air && m.inv <= 0 && inPit(m.x, m.z, -.15) >= 0) { m.st = 'fall'; m.stT = .7; m.vx = m.vz = 0; S.ev.push({ k: 'fall', i, x: m.x, z: m.z }) }
  }

  function collide(S) {
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      const a = S.m[i], b = S.m[j]; if (!a.on || !b.on || a.st !== 'alive' || b.st !== 'alive' || a.air || b.air || Math.abs(a.y - b.y) > .5) continue
      const ca = MECHS[i], cb = MECHS[j]; let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); const rr = ca.r + cb.r; if (d >= rr) continue
      if (d < 1e-4) { dx = 1; dz = 0; d = 1 } const nx = dx / d, nz = dz / d, pen = rr - d, wa = cb.mass / (ca.mass + cb.mass), wb = 1 - wa
      a.x -= nx * pen * wa; a.z -= nz * pen * wa; b.x += nx * pen * wb; b.z += nz * pen * wb
      const va = a.vx * nx + a.vz * nz, vb = b.vx * nx + b.vz * nz, rel = va - vb; if (rel <= 0) continue
      const agg = va > -vb ? i : j, vic = agg === i ? j : i, A_ = S.m[agg], cA = MECHS[agg]            // the one driving into the other
      let boost = 1, dmgK = 1, bonus = 0
      if (A_.atk > 0 && (cA.atk === 'dash' || cA.atk === 'nitro')) { boost = 1.25; dmgK = 1.4; bonus = cA.atk === 'dash' ? 8 : 9 }
      if (cA.style === 'car') { const fx = Math.sin(A_.th), fz = Math.cos(A_.th), s = agg === i ? 1 : -1; if ((fx * nx + fz * nz) * s > .6) { boost *= 1.15; dmgK *= 1.25 } }
      const J = (1 + .4) * rel / (1 / ca.mass + 1 / cb.mass)
      a.vx -= J / ca.mass * nx * (agg === j ? boost : 1); a.vz -= J / ca.mass * nz * (agg === j ? boost : 1); b.vx += J / cb.mass * nx * (agg === i ? boost : 1); b.vz += J / cb.mass * nz * (agg === i ? boost : 1); capSpeed(S.m[vic], boost > 1.2 ? (cA.atk === 'nitro' ? 14.5 : 12.5) : KBCAP)
      const nitroHit = cA.atk === 'nitro' && A_.atk > 0 && rel > 4.2; if (nitroHit) { A_.atk = 0; A_.vx *= .55; A_.vz *= .55 }   // a nitro charge is spent on the first hard hit: one throw, no pushing a mech across the whole floor
      if (rel > 4.2 || (bonus && cA.atk === 'dash')) {
        const d_ = Math.min(nitroHit ? 26 : 18, Math.max(0, rel - 4.2) * 1.15 * dmgK * Math.sqrt(cA.mass) + (cA.atk === 'dash' || nitroHit ? bonus : 0)), V = S.m[vic]
        V.stun = Math.max(V.stun, Math.min(.6, .12 + rel * .04)); S.ev.push({ k: 'ram', a: agg, b: vic, x: a.x + nx * ca.r, z: a.z + nz * ca.r, f: rel * boost, big: rel * boost > 7 })
        if (V.inv <= 0) { if (bonus && cA.atk === 'dash' && V.carry > 0 && A_.carry < CARRY_MAX) { V.carry--; A_.carry++; S.ev.push({ k: 'steal', i: agg, j: vic }) } else if (rel * boost > 6.5 && V.carry > 0) dropBat(S, vic, 1) }
        if (S.time >= (V.ramT || 0)) { V.ramT = S.time + .45; hurt(S, vic, d_, agg, 'ram'); if (d_ > 6) hurt(S, agg, d_ * .12, -1, 'recoil') }
      } else if (rel > 1.2) S.ev.push({ k: 'bump', x: a.x + nx * ca.r, z: a.z + nz * ca.r, f: rel })
    }
  }

  function stepTraps(S, dt) {
    const T = S.traps
    for (const name in T) { const t = T[name]; if (t.st === 'ready') continue; t.t -= dt
      if (t.t <= 0) {
        if (t.st === 'warn') { t.st = 'on'; t.t = TRAP[name].on; S.ev.push({ k: 'trapOn', name }) }
        else if (t.st === 'on') { if (name === 'crane') { t.st = 'back'; t.t = TRAP.crane.back } else if (name === 'claw') { const g = clawStrike(S); t.st = g ? 'hold' : 'back'; t.t = g ? TRAP.claw.hold : TRAP.claw.back } else { t.st = 'cool'; t.t = TRAP[name].cool; S.ev.push({ k: 'trapOff', name }) } }
        else if (t.st === 'hold') { clawThrow(S); t.st = 'back'; t.t = TRAP.claw.back }
        else if (t.st === 'back') { t.st = 'cool'; t.t = TRAP[name].cool; S.ev.push({ k: 'trapOff', name }) }
        else if (t.st === 'cool') { t.st = 'ready'; t.owner = -1; S.ev.push({ k: 'trapReady', name }) }
      } }
    // saws: arms slide out, the collar turns
    const s = T.saws, up = s.st === 'on' && s.t > .35; s.ext += clamp((up ? 1 : 0) - s.ext, -3 * dt, 3 * dt); if (s.ext > 0) s.ang += L.saws.speed * dt * s.ext
    if (s.ext > .6) for (let k = 0; k < L.saws.n; k++) { sawPos(S, k, tmp); S.m.forEach((m, i) => { if (!m.on || m.st !== 'alive' || m.air || m.sawT > S.time) return; const dx = m.x - tmp.x, dz = m.z - tmp.z, d = Math.hypot(dx, dz) || 1; if (d < L.saws.r + MECHS[i].r - .08) { m.sawT = S.time + .5; knock(S, i, dx / d * 11, dz / d * 11, .3); hurt(S, i, 12, s.owner === i ? -1 : s.owner, 'saw'); S.ev.push({ k: 'sawHit', i, x: tmp.x, z: tmp.z }) } }) }
    // crane: the boom swings a quarter turn, the ball lags behind on its chain
    const c = T.crane, P2 = Math.PI / 2
    if (c.st === 'warn') c.drop = Math.min(1, c.drop + dt / .7)
    else if (c.st === 'on') { const u = 1 - c.t / TRAP.crane.on; c.phi = P2 * u * u * (3 - 2 * u) }
    else if (c.st === 'back') { c.drop = Math.max(0, c.drop - dt / .5); c.phi = P2 * Math.max(0, c.t / TRAP.crane.back) }
    else { c.phi = 0 }
    c.w += (70 * (c.phi - c.bphi) - 8 * c.w) * dt; c.bphi += c.w * dt
    if (c.drop > .85 && Math.abs(c.w) > .6) { ballPos(c, tmp); const tx = Math.sin(c.bphi) * Math.sign(c.w), tz = Math.cos(c.bphi) * Math.sign(c.w), sp = clamp(Math.abs(c.w) * L.crane.R, 6, 15)
      S.m.forEach((m, i) => { if (!m.on || m.st !== 'alive' || m.air || (c.hit >> i & 1)) return; if (Math.hypot(m.x - tmp.x, m.z - tmp.z) < L.crane.ballR + MECHS[i].r) { c.hit |= 1 << i; knock(S, i, tx * sp * 1.6, tz * sp * 1.6, .55, 13); hurt(S, i, 24, c.owner === i ? -1 : c.owner, 'ball'); if (m.carry) dropBat(S, i, 1); S.ev.push({ k: 'ballHit', i, x: tmp.x, z: tmp.z }) } }) }
    // claw: aims at the nearest mech, lunges, lifts and throws
    const w = T.claw
    if (w.st === 'warn') { if (w.t > .10) { let best = -1, bd = L.claw.reach; S.m.forEach((m, i) => { if (!m.on || m.st !== 'alive' || m.air || m.y > .3 || m.inv > 0) return; const d = Math.hypot(m.x - L.claw.x, m.z - L.claw.z); if (d < bd) { bd = d; best = i } }); w.tgt = best; if (best >= 0) { w.tx = S.m[best].x; w.tz = S.m[best].z } else { w.tx = -3.4; w.tz = 3.4 } } w.x += (clawRest.x - w.x) * Math.min(1, 8 * dt); w.z += (clawRest.z - w.z) * Math.min(1, 8 * dt) }
    else if (w.st === 'on') { const u = 1 - w.t / TRAP.claw.on, q = S.m[w.tgt]; if (q && q.st === 'alive' && !q.air) { const ex = q.x - w.tx, ez = q.z - w.tz, e = Math.hypot(ex, ez), st = Math.min(e, 6.5 * dt); if (e > 1e-6) { w.tx += ex / e * st; w.tz += ez / e * st } } w.x = clawRest.x + (w.tx - clawRest.x) * u; w.z = clawRest.z + (w.tz - clawRest.z) * u }
    else if (w.st === 'hold') { w.lift = Math.min(1, w.lift + dt / .35); const m = S.m[w.grab]; if (m && m.st === 'held') { m.x = w.x; m.z = w.z; m.y = w.lift * 1.5; m.th += 5 * dt } }
    else { w.lift = Math.max(0, w.lift - dt * 3); w.x += (clawRest.x - w.x) * Math.min(1, 5 * dt); w.z += (clawRest.z - w.z) * Math.min(1, 5 * dt) }
  }
  function clawStrike(S) { const w = S.traps.claw; w.x = w.tx; w.z = w.tz; let g = -1, bd = 1.3; S.m.forEach((m, i) => { if (!m.on || m.st !== 'alive' || m.air || m.inv > 0) return; const d = Math.hypot(m.x - w.x, m.z - w.z); if (d < bd) { bd = d; g = i } }); w.grab = g; S.ev.push({ k: 'clawSnap', hit: g >= 0, x: w.x, z: w.z }); if (g < 0) return false; const m = S.m[g]; m.st = 'held'; m.vx = m.vz = 0; m.atk = 0; w.lift = 0; return true }
  function clawThrow(S) {
    const w = S.traps.claw, m = S.m[w.grab]; if (!m || m.st !== 'held') { w.grab = -1; return }
    let tx = 0, tz = 2.0; if (S.traps.pits.st === 'on' || S.traps.pits.st === 'warn') { const p = L.pits[0]; tx = p.x; tz = p.z }
    const vy = 6.5, tf = (vy + Math.sqrt(vy * vy + 2 * G * m.y)) / G, dx = tx - m.x, dz = tz - m.z
    m.st = 'alive'; m.air = 1; m.vy = vy; m.vx = dx / tf; m.vz = dz / tf; m.stun = tf + .3; m.thrown = (w.owner === w.grab ? -1 : w.owner) + 1; if (w.owner >= 0 && w.owner !== w.grab) { m.lastHit = w.owner; m.lastHitT = S.time }
    if (m.carry) dropBat(S, w.grab, 1); S.ev.push({ k: 'clawThrow', i: w.grab, x: m.x, z: m.z }); w.grab = -1
  }

  function stepBats(S, dt) {
    S.batT -= dt
    if (S.batT <= 0) { S.batT = 1.8; if (S.bat.length < BAT_MAX) for (let k = 0; k < 14; k++) { const x = (rnd(S) * 2 - 1) * 6, z = (rnd(S) * 2 - 1) * 6; if (Math.hypot(x, z) < 3 || inPit(x, z, .4) >= 0 || Math.abs(x) + Math.abs(z) > 7.6) continue; S.bat.push({ id: S.nid++, x, z, y: 7, vx: 0, vz: 0, vy: 0, no: -1, noT: 0 }); break } }
    for (let k = S.bat.length - 1; k >= 0; k--) {
      const b = S.bat[k]; b.noT -= dt; b.vy -= G * dt; b.y += b.vy * dt; b.x += b.vx * dt; b.z += b.vz * dt; const h = height(b.x, b.z) + .16
      if (b.y < h) { if (S.traps.pits.st === 'on' && inPit(b.x, b.z) >= 0) { if (b.y < -1.5) { S.bat.splice(k, 1) } continue } b.y = h; if (b.vy < -3) { b.vy *= -.38; S.ev.push({ k: 'batBounce', x: b.x, z: b.z, v: -b.vy }) } else b.vy = 0; const f = Math.exp(-3.5 * dt); b.vx *= f; b.vz *= f }
      const lim = A - .25; if (Math.abs(b.x) > lim) { b.x = Math.sign(b.x) * lim; b.vx *= -.6 } if (Math.abs(b.z) > lim) { b.z = Math.sign(b.z) * lim; b.vz *= -.6 }
      const ov = (Math.abs(b.x) + Math.abs(b.z) - (U - .35)) / 1.414; if (ov > 0) { const nx = Math.sign(b.x) * .7071, nz = Math.sign(b.z) * .7071; b.x -= nx * ov; b.z -= nz * ov; const vn = b.vx * nx + b.vz * nz; if (vn > 0) { b.vx -= 1.6 * vn * nx; b.vz -= 1.6 * vn * nz } }
      const dh = Math.hypot(b.x, b.z); if (dh < L.hub.r + .2) { b.x *= (L.hub.r + .2) / (dh || 1); b.z *= (L.hub.r + .2) / (dh || 1) }
      if (b.y < h + .5) for (let i = 0; i < 4; i++) { const m = S.m[i]; if (!m.on || m.st !== 'alive' || m.carry >= CARRY_MAX || (b.no === i && b.noT > 0)) continue; if (Math.hypot(m.x - b.x, m.z - b.z) < MECHS[i].r + (MECHS[i].mag || .38) && Math.abs(m.y - b.y) < 1) { m.carry++; S.bat.splice(k, 1); S.ev.push({ k: 'pick', i, x: b.x, z: b.z }); break } }
    }
  }
  function stepHub(S, dt) {
    const H = S.hub; let n = 0, cand = -1
    S.m.forEach((m, i) => { if (!m.on || m.st !== 'alive' || m.air || Math.hypot(m.x, m.z) > L.hub.ring) return; n++; if (m.carry > 0 && (cand < 0 || i === H.who)) cand = i })
    H.n = n; if (cand !== H.who) { H.who = cand; H.prog = 0 } if (cand < 0) return
    H.prog += dt / .9 * (n > 1 ? .35 : 1)
    if (H.prog >= 1) { H.prog = 0; const m = S.m[cand]; m.carry--; m.score++; S.ev.push({ k: 'bank', i: cand }) }
  }
  function step(S, inputs, dt = DT) {
    S.tick++; S.time += dt
    if (S.phase === 'lobby' || S.phase === 'matchEnd') return S
    if (S.phase === 'intro') { S.t -= dt; if (S.t <= 0) { S.phase = 'play'; S.ev.push({ k: 'go' }) } }
    else if (S.phase === 'roundEnd') { S.t -= dt; if (S.t <= 0) { if (S.round < ROUNDS) { S.round++; startRound(S) } else { S.phase = 'matchEnd'; S.ev.push({ k: 'matchEnd', win: leaders(S) }) } } return S }
    for (let i = 0; i < 4; i++) stepMech(S, i, inputs[i] || {}, dt)
    collide(S)
    if (S.phase === 'play') { stepTraps(S, dt); stepBats(S, dt); stepHub(S, dt); S.clock -= dt; if (S.clock <= 0) { S.clock = 0; S.phase = 'roundEnd'; S.t = 5; S.ev.push({ k: 'roundEnd', round: S.round, win: leaders(S) }) } }
    return S
  }
  const leaders = S => { let b = -1; S.m.forEach(m => { if (m.on) b = Math.max(b, m.score) }); return S.m.map((m, i) => m.on && m.score === b ? i : -1).filter(i => i >= 0) }
  return { create, step, startMatch, startRound, height, ballPos, sawPos, inPit, trigger, clawRest, L }
}
