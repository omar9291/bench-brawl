// All sound is made in code with Web Audio: metal clanks, saw whirr, hover hum, trap horn, sparks, fire, UI ticks.
// makeAudio(ctx) also runs on an OfflineAudioContext, so the sounds can be rendered and measured without speakers.
export function makeAudio(ctx, opt = {}) {
  const own = !ctx; ctx = ctx || new (window.AudioContext || window.webkitAudioContext)()
  const out = ctx.createGain(), comp = ctx.createDynamicsCompressor(), sfx = ctx.createGain(), loops = ctx.createGain(); out.gain.value = .5; sfx.gain.value = .55; loops.gain.value = .0001
  comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .004; comp.release.value = .18; const lim = ctx.createDynamicsCompressor(), clip = ctx.createWaveShaper(), cv = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; cv[i] = Math.tanh(x * 1.5) / Math.tanh(1.5) * .86 } clip.curve = cv
  lim.threshold.value = -6; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .12
  sfx.connect(comp); loops.connect(comp); comp.connect(lim); lim.connect(out); out.connect(clip); clip.connect(ctx.destination)   // bus compressor -> limiter -> soft clip: the peak stays under -1 dBFS
  const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0); let br = 0; for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
  const bb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), bd = bb.getChannelData(0); for (let i = 0; i < bd.length; i++) { br = (br + .02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = br * 3.5 }
  const now = () => ctx.currentTime, R = (a, b) => a + Math.random() * (b - a)
  const pan = x => { const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (p.pan) p.pan.value = Math.max(-1, Math.min(1, (x || 0) / 10)); p.connect(sfx); return p }
  const env = (g, t, a, d, v) => { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d) }
  function tone(f, d, v, o = {}) { const t = now() + (o.at || 0), os = ctx.createOscillator(), g = ctx.createGain(); os.type = o.type || 'sine'; os.frequency.setValueAtTime(f, t); if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t + d); env(g, t, o.a || .004, d, v); os.connect(g); g.connect(o.dst || pan(o.x)); os.start(t); os.stop(t + d + .05) }
  function noise(d, v, o = {}) { const t = now() + (o.at || 0), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = o.brown ? bb : nb; s.loop = true; f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f || 1200, t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + d); f.Q.value = o.q || 1; env(g, t, o.a || .003, d, v); s.connect(f); f.connect(g); g.connect(o.dst || pan(o.x)); s.start(t, Math.random()); s.stop(t + d + .05) }
  // struck metal: a few partials that are not in tune with each other, plus a click
  function clank(x, size = 1, v = .5, at = 0) { const base = R(430, 600) / size, p = pan(x); for (const [m, k, d] of [[1, 1, .5], [1.51, .75, .42], [2.76, .6, .34], [4.07, .42, .26], [5.43, .3, .2], [6.79, .2, .14]]) tone(base * m * R(.985, 1.015), d * size, v * k * .5, { type: m > 5 ? 'triangle' : 'sine', dst: p, at, a: .002 }); noise(.05, v * .7, { type: 'highpass', f: 2500, dst: p, at }) }
  const thump = (x, v = .6, f = 110, at = 0) => { tone(f, .28, v * .32, { to: f * .5, x, at }); tone(f * 2.4, .2, v * .6, { type: 'triangle', to: f * 1.1, x, at }); noise(.14, v * .7, { f: 620, q: .7, x, at }) }   // small speakers play nothing under 150 Hz: the body sits at 250-700 Hz
  const zap = (x, v = .5, at = 0) => { tone(R(900, 1300), .16, v * .9, { type: 'sawtooth', to: 220, x, at }); noise(.12, v * 1.3, { f: 3200, q: 3, to: 900, x, at }) }
  const spark = (x, v = .16, at = 0) => noise(R(.02, .05), v, { type: 'highpass', f: R(4500, 7500), x, at })
  const horn = (x, v = .5) => { for (const at of [0, .26]) for (const f of [311, 392]) tone(f, .2, v, { type: 'sawtooth', x, at, a: .015 }); noise(.5, v * .12, { f: 700, q: 2, x }) }
  const boom = (x, v = .8) => { noise(.9, v, { type: 'lowpass', f: 2600, to: 240, x, a: .005 }); tone(150, .5, v * .3, { to: 70, x }); tone(300, .45, v * .4, { type: 'sawtooth', to: 80, x }); noise(.3, v * .5, { f: 1100, q: .8, x }); for (let k = 0; k < 4; k++) clank(x + R(-2, 2), R(.7, 1.3), .2, .12 + k * R(.07, .13)) }
  const chime = (x, v = .42) => { [659, 880, 1319].forEach((f, k) => { tone(f, .3, v, { type: 'triangle', x, at: k * .055 }); tone(f * 2, .18, v * .3, { x, at: k * .055 }) }) }
  // continuous layers, each one gain that update() steers
  function layer(build) { const g = ctx.createGain(); g.gain.value = 0; g.connect(loops); const ctl = build(g) || {}; return { g, ...ctl } }
  const osc = (type, f, dst, v = 1) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; o.connect(g); g.connect(dst); o.start(); return o }
  const src = (buf, dst, type, f, q = 1) => { const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(); s.buffer = buf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); fl.connect(dst); s.start(); return fl }
  const Ls = {
    room: layer(g => { src(bb, g, 'bandpass', 420, .6); const h = ctx.createGain(); h.gain.value = .05; h.connect(g); src(nb, h, 'bandpass', 1400, .7); osc('sawtooth', 100, g, .012) }),
    saw: layer(g => { const am = ctx.createGain(); am.gain.value = .6; am.connect(g); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = .8; bp.connect(am); const o = osc('sawtooth', 620, bp, .5), o2 = osc('sawtooth', 933, bp, .28), l = osc('sine', 90, am.gain, .07), f = src(nb, am, 'bandpass', 4200, 1.1); return { o, o2, l, f } }),
    fire: layer(g => { src(bb, g, 'bandpass', 700, .6); const c = ctx.createGain(); c.gain.value = .5; c.connect(g); src(nb, c, 'bandpass', 1800, .8); osc('sine', 11, c.gain, .45) }),
    hover: layer(g => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.connect(g); const a = osc('sawtooth', 110, f, .35), b = osc('triangle', 165.6, f, .4); osc('sine', 5.5, g.gain, .012); return { a, b } }),
    engine: layer(g => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; f.connect(g); const a = osc('sawtooth', 92, f, .5), b = osc('square', 46, f, .16); return { a, b, f } }),
    tread: layer(g => { const f = src(bb, g, 'bandpass', 340, 1.1); const am = osc('square', 14, g.gain, .03); return { f, am } }),
  }
  const set = (p, v, tc = .06) => p.setTargetAtTime(v, now(), tc)
  let muted = false, started = false, lastSec = -1, hopT = 0, lastClock = 99
  function unlock() { if (own && ctx.state !== 'running') ctx.resume(); if (!started) { started = true; set(loops.gain, 1, .4); set(Ls.room.g.gain, opt.room ?? .045, 1) } }
  function event(e, S) {
    if (!started) return; const x = e.x
    switch (e.k) {
      case 'ram': if (e.big) { clank(x, 1.5, .7); thump(x, .7, 95); spark(x, .2, .03) } else clank(x, 1, .32); break
      case 'bump': clank(x, .75, .12); break
      case 'wall': if (e.v > 3) { thump(x, Math.min(.5, e.v * .05), 140); clank(x, 1.2, Math.min(.3, e.v * .03)) } break
      case 'atk': { const m = S.m[e.i]; if (e.a === 'punch') { noise(.16, .25, { f: 400, to: 1800, q: 1.5, x: m.x }); tone(160, .12, .2, { type: 'square', to: 420, x: m.x }) } else if (e.a === 'dash') zap(m.x, .3); else if (e.a === 'shred') { tone(170, .75, .34, { type: 'sawtooth', to: 420, x: m.x, a: .05 }); noise(.75, .28, { f: 3000, q: 3, x: m.x, a: .05 }) } else { noise(.85, .42, { f: 500, to: 2600, q: .7, x: m.x, a: .03 }); tone(160, .85, .4, { type: 'sawtooth', to: 340, x: m.x, a: .03 }) } break }
      case 'punch': if (e.hit) { clank(x, 1.7, .75); thump(x, .8, 85) } break
      case 'shredHit': spark(x, .2); clank(x, .6, .16); break
      case 'sawHit': clank(x, .8, .5); for (let k = 0; k < 5; k++) spark(x, .22, k * .03); break
      case 'ballHit': clank(x, 2.2, .9); thump(x, 1, 70); break
      case 'clawSnap': clank(x, 1.1, e.hit ? .5 : .28); tone(300, .12, .12, { type: 'square', to: 700, x }); break
      case 'clawThrow': noise(.3, .22, { f: 600, to: 2400, q: 1.2, x }); break
      case 'ko': if (e.why === 'pit') { noise(1.1, .6, { type: 'lowpass', f: 2200, to: 200, x }); thump(x, .7, 80, .15) } else boom(x); break
      case 'fall': tone(900, .6, .16, { type: 'triangle', to: 160, x }); break
      case 'land': if (e.v > 6) thump(x, Math.min(.5, e.v * .04), 100); break
      case 'pick': tone(880, .07, .4, { type: 'triangle', x }); tone(1320, .12, .4, { type: 'triangle', x, at: .06 }); break
      case 'bank': chime(0); zap(0, .12, .05); break
      case 'steal': zap(S.m[e.i].x, .22); break
      case 'pad': thump(x, .7, 130); clank(x, 1.8, .4, .02); break
      case 'button': clank(x, 1.3, .4); tone(520, .1, .15, { type: 'square', x }); break
      case 'trap': horn(e.name === 'crane' ? 6 : e.name === 'claw' ? -6 : 0); break
      case 'trapOn': if (e.name === 'pits') { clank(0, 2, .5); noise(1.2, .4, { type: 'lowpass', f: 300, to: 1600, a: .2 }) } else if (e.name === 'saws') tone(120, .5, .25, { type: 'sawtooth', to: 380, a: .05 }); else if (e.name === 'crane') { for (let k = 0; k < 7; k++) spark(6, .12, k * .05); tone(70, .9, .3, { type: 'sawtooth', to: 110, x: 6, a: .1 }) } else tone(240, .2, .22, { type: 'sawtooth', to: 620, x: -6 }); break
      case 'trapOff': if (e.name === 'pits') clank(0, 2, .35); break
      case 'spawn': tone(330, .22, .14, { type: 'triangle', to: 990, x: S.m[e.i].x }); break
      case 'batBounce': if (e.v > 3) tone(R(1500, 1900), .04, .07, { type: 'triangle', x }); break
      case 'go': tone(1046, .5, .45, { type: 'square' }); tone(1568, .5, .22, { type: 'triangle' }); break
      case 'roundEnd': for (const f of [233, 294]) tone(f, 1.1, .3, { type: 'sawtooth', a: .02 }); break
      case 'matchEnd': [523, 659, 784, 1046, 784, 1046].forEach((f, k) => { tone(f, .28, .36, { type: 'square', at: k * .13 }); tone(f / 2, .28, .24, { type: 'triangle', at: k * .13 }) }); break
    }
  }
  // steer the loops from the match state; `quiet` keeps only the room tone (lobby)
  function update(S, dt, quiet) {
    if (!started) return; const tr = S.traps, play = !quiet && (S.phase === 'play' || S.phase === 'intro')
    set(Ls.saw.g.gain, play ? .14 * tr.saws.ext : 0); Ls.saw.o.frequency.value = 420 + 380 * tr.saws.ext; Ls.saw.o2.frequency.value = 632 + 572 * tr.saws.ext; Ls.saw.l.frequency.value = 60 + 50 * tr.saws.ext
    set(Ls.fire.g.gain, play && tr.pits.st === 'on' ? .13 : 0, .15)
    const sp = i => { const m = S.m[i]; return m.on && m.st === 'alive' ? Math.hypot(m.vx, m.vz) : -1 }, v1 = sp(1), v3 = sp(3), v0 = sp(0)
    set(Ls.hover.g.gain, play && v1 >= 0 ? .035 + .03 * Math.min(1, v1 / 7) : 0, .1); Ls.hover.a.frequency.value = 104 + v1 * 9; Ls.hover.b.frequency.value = 157 + v1 * 13.5
    set(Ls.engine.g.gain, play && v3 >= 0 ? .04 + .06 * Math.min(1, v3 / 8) : 0, .1); Ls.engine.a.frequency.value = 84 + v3 * 11; Ls.engine.b.frequency.value = 42 + v3 * 5.5; Ls.engine.f.frequency.value = 600 + v3 * 130
    set(Ls.tread.g.gain, play && v0 > .4 ? .18 * Math.min(1, v0 / 4) : 0, .08); Ls.tread.am.frequency.value = 8 + Math.max(0, v0) * 5
    if (play) { const m = S.m[2]; hopT -= dt; if (m.on && m.st === 'alive' && !m.air && Math.hypot(m.vx, m.vz) > 1.5 && hopT <= 0) { hopT = .27; tone(R(260, 300), .09, .05, { to: 520, x: m.x, type: 'triangle' }) } }
    if (!quiet && S.phase === 'intro') { const s = Math.ceil(S.t); if (s !== lastSec && s >= 1 && s <= 3) tone(523, .14, .25, { type: 'square' }); lastSec = s } else lastSec = -1
    if (!quiet && S.phase === 'play') { const c = Math.ceil(S.clock); if (c !== lastClock && c <= 10 && c > 0) tone(1760, .05, .14, { type: 'square' }); lastClock = c }
  }
  const ui = k => { if (!started) return; if (k === 'hover') tone(1400, .025, .04, { type: 'square' }); else if (k === 'join') { clank(0, .8, .3); tone(660, .12, .14, { type: 'triangle', at: .03 }) } else if (k === 'leave') tone(300, .1, .12, { type: 'triangle', to: 180 }); else if (k === 'bad') tone(160, .2, .2, { type: 'sawtooth' }); else { clank(0, 1.2, .2); tone(330, .06, .08, { type: 'square' }) } }
  const setMute = m => { muted = m; set(out.gain, m ? .0001 : .5, .03) }
  return { ctx, unlock, event, update, ui, setMute, get muted() { return muted }, clank, horn, boom, chime, zap, thump, spark }
}
