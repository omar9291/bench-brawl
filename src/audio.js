// All sound is made in code with Web Audio: stamped, worn, loud. Metal clanks, pneumatics, electric motors, sparks, bells, saw whirr, hover hum, trap horn.
// makeAudio(ctx) also runs on an OfflineAudioContext, so the sounds can be rendered and measured without speakers.
// No square-wave bleeps for things in the world: a raw oscillator reads as a chiptune, so tones go through band filters or come as bell/metal partials.
export function makeAudio(ctx, opt = {}) {
  const own = !ctx; ctx = ctx || new (window.AudioContext || window.webkitAudioContext)()
  const out = ctx.createGain(), comp = ctx.createDynamicsCompressor(), sfx = ctx.createGain(), loops = ctx.createGain(); out.gain.value = .5; sfx.gain.value = .55; loops.gain.value = .0001
  comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .004; comp.release.value = .18; const lim = ctx.createDynamicsCompressor(), clip = ctx.createWaveShaper(), cv = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; cv[i] = Math.tanh(x * 1.5) / Math.tanh(1.5) * .86 } clip.curve = cv
  lim.threshold.value = -6; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .12
  sfx.connect(comp); loops.connect(comp); comp.connect(lim); lim.connect(out); out.connect(clip); clip.connect(ctx.destination)   // bus compressor -> limiter -> soft clip: the peak stays under -1 dBFS
  const other = ctx.createGain(); other.gain.value = .45; other.connect(sfx)   // events of mechs nobody on this computer drives: present, but under your own
  const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0); let br = 0; for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
  const bb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), bd = bb.getChannelData(0); for (let i = 0; i < bd.length; i++) { br = (br + .02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = br * 3.5 }
  const now = () => ctx.currentTime, R = (a, b) => a + Math.random() * (b - a)
  let bus = sfx   // event() points this at sfx or `other` while it builds one event's sound
  const pan = x => { if (x && x.connect) return x; const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (p.pan) p.pan.value = Math.max(-1, Math.min(1, (x || 0) / 10)); p.connect(bus); return p }   // a node passes through: attack voices route all layers into one gain
  const env = (g, t, a, d, v, h = 0) => { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + a); if (h) g.gain.setValueAtTime(Math.max(.0002, v), t + a + h); g.gain.exponentialRampToValueAtTime(.0001, t + a + h + d) }   // h = hold: sustained sounds stay up as long as the thing they belong to
  function tone(f, d, v, o = {}) { const t = now() + (o.at || 0), a = o.a || .004, h = o.h || 0, os = ctx.createOscillator(), g = ctx.createGain(); os.type = o.type || 'sine'; os.frequency.setValueAtTime(f, t); if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t + a + h + d); env(g, t, a, d, v, h); os.connect(g); g.connect(o.dst || pan(o.x)); os.start(t); os.stop(t + a + h + d + .05) }
  function noise(d, v, o = {}) { const t = now() + (o.at || 0), a = o.a || .003, h = o.h || 0, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = o.brown ? bb : nb; s.loop = true; f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f || 1200, t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + a + h + d); f.Q.value = o.q || 1; env(g, t, a, d, v, h); s.connect(f); f.connect(g); g.connect(o.dst || pan(o.x)); s.start(t, Math.random()); s.stop(t + a + h + d + .05) }
  // motor / thruster / buzzer: detuned saws through one band filter, so only the gritty middle of the spectrum is left
  function buzz(f, d, v, o = {}) { const t = now() + (o.at || 0), a = o.a || .006, h = o.h || 0, e = t + a + h + d, fl = ctx.createBiquadFilter(), g = ctx.createGain(); fl.type = o.ft || 'bandpass'; fl.frequency.setValueAtTime(o.bf || 1500, t); if (o.bto) fl.frequency.exponentialRampToValueAtTime(o.bto, e); fl.Q.value = o.q || 1; env(g, t, a, d, v, h); fl.connect(g); g.connect(o.dst || pan(o.x))
    for (const k of o.det || [1, 1.009]) { const os = ctx.createOscillator(); os.type = 'sawtooth'; os.frequency.setValueAtTime(f * k, t); if (o.to) os.frequency.exponentialRampToValueAtTime(o.to * k, e); os.connect(fl); os.start(t); os.stop(e + .05) } }
  // noise chopped by an oscillator: saw teeth, engine firing, mains buzz in an arc. r = chop rate in Hz. Noise carries the grit, the chop rate carries the 'pitch' without a pure tone
  function rasp(d, v, o = {}) { const t = now() + (o.at || 0), a = o.a || .01, h = o.h || 0, e = t + a + h + d, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), am = ctx.createGain(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain()
    s.buffer = nb; s.loop = true; f.type = 'bandpass'; f.frequency.setValueAtTime(o.f || 1500, t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, e); f.Q.value = o.q || 1
    l.type = o.wave || 'sawtooth'; l.frequency.setValueAtTime(o.r || 60, t); if (o.rto) l.frequency.exponentialRampToValueAtTime(o.rto, e); am.gain.value = .5; lg.gain.value = .5; l.connect(lg); lg.connect(am.gain)
    env(g, t, a, d, v, h); s.connect(f); f.connect(am); am.connect(g); g.connect(o.dst || pan(o.x)); s.start(t, Math.random()); s.stop(e + .05); l.start(t); l.stop(e + .05) }
  // resonant noise hit: a narrow band of noise rings like thick plate without a clean pitch (pure sine partials read as a marimba or a phone)
  const knock = (x, f, v, d = .08, at = 0, q = 6) => { noise(d, v * 2, { f: f * R(.94, 1.06), q, x, at, a: .001 }); noise(.012, v * .4, { type: 'highpass', f: 2000, x, at, a: .001 }) }
  // struck metal: a few partials that are not in tune with each other, plus a click
  function clank(x, size = 1, v = .5, at = 0) { const base = R(430, 600) / size, p = pan(x); for (const [m, k, d] of [[1, 1, .5], [1.51, .75, .42], [2.76, .6, .34], [4.07, .42, .26], [5.43, .3, .2], [6.79, .2, .14]]) tone(base * m * R(.985, 1.015), d * size, v * k * .5, { type: m > 5 ? 'triangle' : 'sine', dst: p, at, a: .002 }); noise(.05, v * .7, { type: 'highpass', f: 2500, dst: p, at }) }
  // cast bell: hum, prime, minor third, fifth, nominal and upper partials; the low ones ring longest. Rewards and round calls, never a square wave
  function bell(x, f, v = .4, d = 1.2, at = 0) { const p = pan(x); for (const [m, k, q] of [[.5, .3, 1], [1, 1, .85], [1.19, .5, .6], [1.5, .4, .5], [2, .55, .45], [2.51, .28, .3], [2.66, .22, .28], [3.01, .2, .22], [4.1, .1, .14]]) tone(f * m * R(.997, 1.003), d * q, v * k * .4, { dst: p, at, a: .002 }); noise(.025, v * .5, { type: 'highpass', f: 3200, dst: p, at, a: .001 }) }
  const thump = (x, v = .6, f = 110, at = 0) => { tone(f, .28, v * .32, { to: f * .5, x, at }); tone(f * 2.4, .2, v * .6, { type: 'triangle', to: f * 1.1, x, at }); noise(.14, v * .7, { f: 620, q: .7, x, at }) }   // small speakers play nothing under 150 Hz: the body sits at 250-700 Hz
  const crackle = (x, d, v, n, at = 0) => { for (let k = 0; k < n; k++) noise(R(.003, .01), v * R(.4, 1), { f: R(1800, 6000), q: 2, x, at: at + R(0, d), a: .001 }) }   // arcing contacts: short random snaps
  const zap = (x, v = .5, at = 0) => { rasp(.12, v * 1.3, { f: 2800, q: .8, r: 120, x, at, a: .002 }); crackle(x, .14, v * 1.2, 9, at) }   // electric arc, steady pitch (a falling sweep reads as a laser)
  const spark = (x, v = .16, at = 0) => noise(R(.02, .05), v, { type: 'highpass', f: R(4500, 7500), x, at })
  const tick = (x, v = .3, size = .3, at = 0) => { noise(.006, v, { type: 'highpass', f: 2500, x, at, a: .001 }); clank(x, size, v * .5, at) }   // small mechanism: a dry click and a short tink
  const hiss = (x, d, v, o = {}) => noise(d, v, { f: o.f || 4200, to: o.to, q: o.q || .8, x, at: o.at, a: o.a || .008, h: o.h })   // compressed air out of a valve
  const horn = (x, v = .5) => { for (const at of [0, .26]) for (const f of [311, 392]) tone(f, .2, v, { type: 'sawtooth', x, at, a: .015 }); noise(.5, v * .12, { f: 700, q: 2, x }) }
  const boom = (x, v = .8) => { noise(.9, v, { type: 'lowpass', f: 2600, to: 240, x, a: .005 }); tone(150, .5, v * .3, { to: 70, x }); tone(300, .45, v * .4, { type: 'sawtooth', to: 80, x }); noise(.3, v * .5, { f: 1100, q: .8, x }); for (let k = 0; k < 4; k++) clank(x + R(-2, 2), R(.7, 1.3), .2, .12 + k * R(.07, .13)) }
  const chime = (x, v = .42) => { [659, 880, 1319].forEach((f, k) => bell(x, f, v * .8, .7, k * .07)) }
  // continuous layers, each one gain that update() steers
  function layer(build) { const g = ctx.createGain(); g.gain.value = 0; g.connect(loops); const ctl = build(g) || {}; return { g, ...ctl } }
  const osc = (type, f, dst, v = 1) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; o.connect(g); g.connect(dst); o.start(); return o }
  const src = (buf, dst, type, f, q = 1) => { const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(); s.buffer = buf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); fl.connect(dst); s.start(); return fl }
  const Ls = {
    room: layer(g => { src(bb, g, 'bandpass', 420, .6); const h = ctx.createGain(); h.gain.value = .05; h.connect(g); src(nb, h, 'bandpass', 1400, .7); osc('sawtooth', 100, g, .012) }),
    saw: layer(g => { const am = ctx.createGain(); am.gain.value = .6; am.connect(g); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = .8; bp.connect(am); const o = osc('sawtooth', 620, bp, .5), o2 = osc('sawtooth', 933, bp, .28), l = osc('sine', 90, am.gain, .07), f = src(nb, am, 'bandpass', 4200, 1.1); return { o, o2, l, f } }),
    fire: layer(g => { src(bb, g, 'bandpass', 700, .6); const c = ctx.createGain(); c.gain.value = .5; c.connect(g); src(nb, c, 'bandpass', 1800, .8); osc('sine', 11, c.gain, .45) }),
    hover: layer(g => { const w = ctx.createGain(); w.connect(g); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.connect(w); const a = osc('sawtooth', 110, f, .35), b = osc('triangle', 165.6, f, .4); osc('sine', 5.5, w.gain, .2); return { a, b } }),   // wobble on an inner gain: on the layer gain it leaked the hum at -47 dBFS while the layer was 'off'
    engine: layer(g => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; f.connect(g); const a = osc('sawtooth', 92, f, .5), b = osc('square', 46, f, .16); return { a, b, f } }),
    tread: layer(g => { const w = ctx.createGain(); w.connect(g); const f = src(bb, w, 'bandpass', 340, 1.1); const am = osc('square', 14, w.gain, .19); return { f, am } }),
  }
  const set = (p, v, tc = .06) => p.setTargetAtTime(v, now(), tc)
  let muted = false, started = false, lastSec = -1, hopPh = 0, lastClock = 99, mine = []
  const av = []   // per seat: the gain of the running attack sound, cut when the sim ends the attack early (nitro stopped by a crash, grabbed by the claw)
  const voice = (i, x) => { const g = ctx.createGain(); g.connect(pan(x)); av[i] = { g, seen: 0 }; return g }
  const isMine = i => !mine.length || mine.includes(i)
  const WORLD = new Set(['trap', 'trapOn', 'trapOff', 'clawSnap', 'go', 'roundEnd', 'matchEnd'])   // traps and round calls: always full
  // does the event touch a seat played on this computer? seat fields first; a bump has none, so it counts when one of yours is right there
  function involves(e, S) { const f = [e.i, e.a, e.b, e.by, e.j].filter(v => typeof v === 'number' && v >= 0); if (f.length) return f.some(isMine); if (e.x == null) return true; return S.m.some((m, i) => isMine(i) && m.on && Math.hypot(m.x - e.x, m.z - (e.z || 0)) < 1.6) }
  function unlock() { if (own && ctx.state !== 'running') ctx.resume(); if (!started) { started = true; set(loops.gain, 1, .4); set(Ls.room.g.gain, opt.room ?? .045, 1) } }
  function event(e, S) {
    if (!started) return; const x = e.x; bus = WORLD.has(e.k) || !mine.length || involves(e, S) ? sfx : other
    switch (e.k) {
      case 'ram': if (e.big) { clank(x, 1.5, .7); thump(x, .7, 95); spark(x, .2, .03) } else clank(x, 1, .32); break
      case 'bump': clank(x, .75, .12); break
      case 'wall': if (e.v > 3) { thump(x, Math.min(.5, e.v * .05), 140); clank(x, 1.2, Math.min(.3, e.v * .03)) } break
      case 'atk': { const m = S.m[e.i], g = voice(e.i, m.x)   // each one lasts as long as the attack runs in sim.js (MECHS dur)
        if (e.a === 'punch') { hiss(g, .11, .45, { f: 2600, to: 5200, a: .006, q: .6 }); knock(g, 450, 1.6, .12, .12, 2); knock(g, 1100, .4, .08, .12, 5); hiss(g, .2, .2, { f: 3600, to: 2000, at: .28, a: .02, q: .6 }); knock(g, 1300, .25, .06, .5, 4) }   // .55 s: valve hiss, piston slams out at .12 (the hit frame), air out, piston home
        else if (e.a === 'dash') { rasp(.14, .4, { f: 1700, q: .7, r: 120, h: .22, dst: g, a: .006 }); noise(.14, .22, { f: 3000, q: .6, h: .22, dst: g, a: .006 }); crackle(g, .3, .35, 16) }   // .30 s: thruster burst, mains-chopped noise + crackle, no falling pitch
        else if (e.a === 'shred') { rasp(.18, .4, { f: 3000, q: 1.2, r: 90, rto: 150, h: .65, dst: g, a: .012 }); buzz(520, .18, .06, { to: 640, h: .65, bf: 2000, q: 2, dst: g, a: .012 }); crackle(g, .75, .25, 18) }   // .75 s: saw arm motor spins up, teeth rasp, sparks
        else { rasp(.24, .45, { f: 700, to: 1500, q: .7, r: 30, rto: 70, h: .72, dst: g, a: .012 }); noise(.24, .22, { f: 1200, q: .5, h: .72, dst: g, a: .012 }); buzz(95, .24, .05, { to: 190, bf: 700, bto: 1500, q: .8, h: .72, dst: g, a: .012 }); for (let k = 0; k < 3; k++) knock(g, R(1500, 2500), .3, .04, R(.2, .75), 2) }   // .85 s nitro: engine revs up, exhaust roar, backfire pops
        break }
      case 'punch': if (e.hit) { clank(x, 1.7, .75); thump(x, .8, 85) } break
      case 'shredHit': spark(x, .2); clank(x, .6, .16); break
      case 'sawHit': clank(x, .8, .5); for (let k = 0; k < 5; k++) spark(x, .22, k * .03); break
      case 'ballHit': clank(x, 2.2, .9); thump(x, 1, 70); break
      case 'clawSnap': clank(x, 1.1, e.hit ? .5 : .28); noise(.05, .25, { f: 1400, q: 1.5, x, a: .002 }); tick(x, .2, .4, .04); break   // jaws: hydraulic snap and a latch
      case 'clawThrow': noise(.3, .22, { f: 600, to: 2400, q: 1.2, x }); break
      case 'ko': if (e.why === 'pit') { noise(1.1, .6, { type: 'lowpass', f: 2200, to: 200, x }); thump(x, .7, 80, .15) } else boom(x); break
      case 'fall': rasp(.4, .6, { f: 1800, to: 700, q: 2, r: 23, rto: 11, x, a: .008 }); for (let k = 0; k < 10; k++) knock(x, R(700, 3000), .4 * (1 - k / 12), R(.03, .07), .05 + k * R(.05, .09), R(3, 6)); break   // scrapes over the rim, clatters down and away
      case 'land': if (e.v > 6) thump(x, Math.min(.5, e.v * .04), 100); break
      case 'pick': clank(x, .3, .34); tick(x, .2, .22); tone(2300, .05, .05, { to: 3000, x, at: .035 }); crackle(x, .05, .1, 3, .03); break   // small steel cell clinks onto the mech, a short charge tick
      case 'bank': chime(0); zap(0, .12, .05); break
      case 'steal': zap(S.m[e.i].x, .45); break
      case 'pad': thump(x, .7, 130); clank(x, 1.8, .4, .02); break
      case 'button': clank(x, 1.3, .4); tick(x, .25, .3); break   // big wall switch
      case 'trap': horn(e.name === 'crane' ? 6 : e.name === 'claw' ? -6 : 0); break
      case 'trapOn': if (e.name === 'pits') { clank(0, 2, .5); noise(1.2, .4, { type: 'lowpass', f: 300, to: 1600, a: .2 }) } else if (e.name === 'saws') { noise(.5, .5, { f: 1500, to: 4000, q: 1.5, a: .05 }); rasp(.5, .6, { f: 2500, q: 1, r: 30, rto: 90, a: .05 }); crackle(0, .5, .2, 8) } else if (e.name === 'crane') { for (let k = 0; k < 7; k++) spark(6, .12, k * .05); rasp(.9, 1.1, { f: 650, q: .8, r: 25, rto: 45, wave: 'square', x: 6, a: .1 }) } else { noise(.22, .5, { f: 1200, to: 2400, q: 3, x: -6 }); rasp(.22, .5, { f: 1800, q: 1, r: 45, x: -6 }); knock(-6, 1200, .25, .05, .22, 4) } break   // motors as chopped noise rising in rate: a raw saw sweep read as a chiptune
      case 'trapOff': if (e.name === 'pits') clank(0, 2, .35); break
      case 'spawn': { const sx = S.m[e.i].x; hiss(sx, .34, .4, { to: 3000, q: .6 }); knock(sx, 420, 1.6, .14, .25, 2); knock(sx, 1000, .35, .1, .25, 5); break }   // air release, the mech is set down on the steel
      case 'batBounce': if (e.v > 3) clank(x, R(.28, .36), Math.min(.14, e.v * .02)); break
      case 'go': bell(0, 880, .6, 1.6); break   // ring bell: fight
      case 'roundEnd': for (let k = 0; k < 3; k++) bell(0, 760, .45, .9, k * .22); break
      case 'matchEnd': [523, 659, 784, 1046, 784, 1046].forEach((f, k) => bell(0, f, .36, k > 4 ? 1.6 : .8, k * .13)); clank(0, 2.4, .3); break
    }
    bus = sfx
  }
  // steer the loops from the match state; `quiet` keeps only the room tone (lobby)
  function update(S, dt, quiet) {
    if (!started) return; const tr = S.traps, play = !quiet && (S.phase === 'play' || S.phase === 'intro'), lv = i => isMine(i) ? 1 : .3
    set(Ls.saw.g.gain, play ? .14 * tr.saws.ext : 0); Ls.saw.o.frequency.value = 420 + 380 * tr.saws.ext; Ls.saw.o2.frequency.value = 632 + 572 * tr.saws.ext; Ls.saw.l.frequency.value = 60 + 50 * tr.saws.ext
    set(Ls.fire.g.gain, play && tr.pits.st === 'on' ? .13 : 0, .15)
    const sp = i => { const m = S.m[i]; return m.on && m.st === 'alive' ? Math.hypot(m.vx, m.vz) : -1 }, v1 = sp(1), v3 = sp(3), v0 = sp(0)
    set(Ls.hover.g.gain, play && v1 >= 0 ? (.035 + .03 * Math.min(1, v1 / 7)) * lv(1) : 0, .1); Ls.hover.a.frequency.value = 104 + v1 * 9; Ls.hover.b.frequency.value = 157 + v1 * 13.5
    set(Ls.engine.g.gain, play && v3 >= 0 ? (.04 + .06 * Math.min(1, v3 / 8)) * lv(3) : 0, .1); Ls.engine.a.frequency.value = 84 + v3 * 11; Ls.engine.b.frequency.value = 42 + v3 * 5.5; Ls.engine.f.frequency.value = 600 + v3 * 130
    set(Ls.tread.g.gain, play && v0 > .4 ? .18 * Math.min(1, v0 / 4) * lv(0) : 0, .08); Ls.tread.am.frequency.value = 8 + Math.max(0, v0) * 5
    S.m.forEach((m, i) => { const a = av[i]; if (!a) return; if (m.atk > 0) a.seen = 1; else if (a.seen || m.st !== 'alive') { set(a.g.gain, .0001, .02); av[i] = null } })
    // Springbox lands on its springs twice per 'move' clip (16 frames at 30 fps), and mechview plays the clip at .6 + .9 * speed/top: tick on each landing, not on a timer
    if (play) { const m = S.m[2], v = sp(2); if (v > 1.35 && !m.air && m.atk <= 0) { const ph = hopPh + dt * (.6 + .9 * Math.min(1.4, v / 6)) / (8 / 30); if (Math.floor(ph) > Math.floor(hopPh)) { bus = isMine(2) ? sfx : other; knock(m.x, 1800, .14, .06, 0, 8); bus = sfx } hopPh = ph % 64 } }
    if (!quiet && S.phase === 'intro') { const s = Math.ceil(S.t); if (s !== lastSec && s >= 1 && s <= 3) tick(0, .42, .55); lastSec = s } else lastSec = -1   // countdown: a heavy ratchet clack
    if (!quiet && S.phase === 'play') { const c = Math.ceil(S.clock); if (c !== lastClock && c <= 10 && c > 0) tick(0, .26, c % 2 ? .26 : .34); lastClock = c }   // last ten seconds: tick, tock
  }
  const ui = k => { if (!started) return; if (k === 'hover') { noise(.006, .07, { type: 'highpass', f: 4000, a: .001 }); clank(0, .18, .035) } else if (k === 'join') { clank(0, .8, .3); tick(0, .15, .35, .03) } else if (k === 'leave') { clank(0, 1.4, .18); thump(0, .2, 180, .02) } else if (k === 'bad') buzz(150, .16, .22, { bf: 800, q: 2, h: .05 }); else { clank(0, 1.2, .2); tick(0, .18, .3) } }
  const setMute = m => { muted = m; set(out.gain, m ? .0001 : .5, .03) }
  const setMine = list => { mine = (list || []).filter(i => i >= 0 && i < 4) }   // seats driven by a human on this computer; empty = everything full
  return { ctx, unlock, event, update, ui, setMute, setMine, get muted() { return muted }, clank, horn, boom, chime, zap, thump, spark }
}
