// In-match HUD as DOM over the canvas: clock plate, score strip, mini-map, capture bar, player cards, callouts, banners.
import { MECHS, ROUNDS, CARRY_MAX } from './sim.js'
import { PCOL, PNAME } from './assets.js'
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e }
const SEG = 16, BATICON = '<svg viewBox="0 0 12 20" aria-hidden="true"><rect x="3.5" y="0" width="5" height="3" rx="1"/><rect x="1" y="2.5" width="10" height="17" rx="2"/><rect x="3" y="5" width="6" height="12" rx="1" class="f"/></svg>'
export function makeHud(root, L) {
  root.innerHTML = ''
  const top = el('div', 'top'), clock = el('div', 'clock', '<i class="cable l"></i><i class="cable r"></i><span class="lug l"></span><span class="lug r"></span><b>00:00</b>'), round = el('div', 'round'), scores = el('div', 'scores')
  const sc = MECHS.map((c, i) => { const d = el('div', 'sc', `<span>${PNAME[i]}</span><b>0</b>`); d.style.setProperty('--c', PCOL[i]); scores.append(d); return { d, b: d.lastChild, v: -1 } }); top.append(clock, round, scores)
  const map = el('canvas', 'map'); map.width = 372; map.height = 264; const mx = map.getContext('2d')
  const cap = el('div', 'cap', '<span></span><div class="bar"><i></i><u></u></div>'), capL = cap.firstChild, capI = cap.querySelector('i')
  const cards = el('div', 'cards'), cd = MECHS.map((c, i) => {
    const d = el('div', 'card', `<div class="por"><img alt="" src="assets/portrait_${c.id}.webp"><em>${c.name[0]}</em></div><div class="inf"><small>P${i + 1} ${PNAME[i]}<s></s></small><h3>${c.name}</h3><div class="hp"><span>HP</span><i class="br">[</i><div class="segs">${'<i></i>'.repeat(SEG)}</div><i class="br">]</i><b>100%</b></div><div class="bat">${BATICON}<span>0 BATTERIES</span></div></div><div class="ko">KNOCKED OUT</div>`)
    d.style.setProperty('--c', PCOL[i]); const img = d.querySelector('img'); img.onerror = () => img.remove(); cards.append(d)
    return { d, segs: [...d.querySelectorAll('.segs i')], pct: d.querySelector('.hp b'), bat: d.querySelector('.bat span'), who: d.querySelector('small s'), hp: -1, n: -1, carry: -1, dead: null, tag: '' }
  })
  const hint = el('div', 'hint'), calls = el('div', 'calls'), banner = el('div', 'banner', '<b></b><span></span>'), feed = el('div', 'feed')
  // what to do right now, in words, for the one player on this computer. A tag floats over each mech a human drives here, and a pointer over the thing to go for.
  const goal = el('div', 'goal'), ptr = el('div', 'ptr', '<span></span><i></i>'), you = MECHS.map((c, i) => { const d = el('div', 'you'); d.style.setProperty('--c', PCOL[i]); d.style.display = 'none'; return d }), koBy = [-1, -1, -1, -1]
  let goalTxt = '', goalCls = '', ptrTxt = null
  root.append(top, map, cap, cards, hint, goal, calls, feed, banner)
  let capTxt = '', lastClock = '', lastRound = '', mapT = 0
  const pool = Array.from({ length: 14 }, () => { const c = el('div', 'call'); calls.append(c); return { c, t: 0, x: 0, y: 0, z: 0, life: 1 } }); calls.append(ptr, ...you)
  function goalFor(S, i) {
    const m = S.m[i], H = S.hub, T = S.traps, hot = t => t.st === 'warn' || t.st === 'on', dh = Math.hypot(m.x, m.z)
    if (m.st === 'dead') return [`KNOCKED OUT${koBy[i] >= 0 ? ' BY ' + MECHS[koBy[i]].name.toUpperCase() : ''} · BACK IN ${Math.max(1, Math.ceil(m.stT))}`, 'bad']
    if (m.st !== 'alive') return ['', '']
    if (hot(T.pits) && L.pits.some(p => Math.abs(m.x - p.x) < p.hw + 1 && Math.abs(m.z - p.z) < p.hw + 1)) return [T.pits.st === 'on' ? 'THE PIT IS OPEN: GET AWAY FROM IT' : 'THE PIT OPENS: GET AWAY FROM IT', 'bad']
    if (hot(T.saws) && dh < L.saws.rad + L.saws.r + 1) return ['SAWS: GET OUT OF THE MIDDLE', 'bad']
    if (H.who === i) return [H.n > 1 ? 'A RIVAL SLOWS YOUR BANKING: PUSH IT OUT OF THE RING' : 'BANKING: STAY IN THE RING', 'good']
    if (m.carry > 0) return dh <= L.hub.ring ? ['A RIVAL BANKS FIRST: PUSH IT OUT OF THE RING', ''] : [(m.carry >= CARRY_MAX ? 'FULL LOAD: BANK' : `BANK ${m.carry} ${m.carry === 1 ? 'BATTERY' : 'BATTERIES'}`) + ' AT THE GLOWING HUB', '']
    return S.bat.length ? ['GRAB A BATTERY', ''] : ['NO BATTERY ON THE FLOOR: A NEW ONE DROPS IN A MOMENT', '']
  }
  function callout(text, x, y, z, cls = '', life = 1.25) { const q = pool.find(q => q.t <= 0) || pool[0]; q.c.textContent = text; q.c.className = 'call ' + cls; q.t = life; q.life = life; q.x = x; q.y = y; q.z = z; void q.c.offsetWidth; q.c.classList.add('go') }
  const fl = []; function feedLine(html) { const d = el('div', 'fl', html); feed.prepend(d); fl.push({ d, t: 3.2 }); while (fl.length > 3) fl.shift().d.remove() }
  let bt = 0; function showBanner(big, small = '', dur = 1.6, cls = '') { banner.firstChild.textContent = big; banner.lastChild.textContent = small; banner.className = 'banner on ' + cls; void banner.offsetWidth; banner.classList.add('pop'); bt = dur }
  const P = i => `<b style="color:${PCOL[i]}">P${i + 1}</b>`
  function event(e, S) {
    const m = e.i != null ? S.m[e.i] : null
    switch (e.k) {
      case 'bank': callout('+100 ENERGY!', 0, 2.3, 0, 'energy'); sc[e.i].d.classList.remove('bump'); void sc[e.i].d.offsetWidth; sc[e.i].d.classList.add('bump'); break
      case 'trapOn': callout('TRAP ACTIVE!', e.name === 'pits' ? 0 : e.name === 'saws' ? 0 : e.name === 'crane' ? 4.5 : -4.5, 2.6, e.name === 'pits' ? 0 : e.name === 'saws' ? -1.5 : e.name === 'crane' ? -4.5 : 4.5, 'trap', 1.5); break
      case 'ko': koBy[e.i] = e.by; callout('KNOCKOUT!', e.x, 2.2, e.z, 'ko', 1.6); feedLine(e.by >= 0 ? `${P(e.by)} ${e.why === 'pit' ? 'DUNKED' : 'SCRAPPED'} ${P(e.i)}! <em>+100 ENERGY</em>` : `${P(e.i)} ${e.why === 'pit' ? 'FELL IN THE PIT' : 'GOT SCRAPPED'}`); cd[e.i].d.classList.remove('hit'); break
      case 'ram': if (e.big) feedLine(`${P(e.a)} RAMMED ${P(e.b)}!`); break
      case 'steal': callout('STOLEN!', S.m[e.i].x, 2, S.m[e.i].z, 'steal'); break
      case 'dmg': if (e.d >= 6) { const c = cd[e.i].d; c.classList.remove('hit'); void c.offsetWidth; c.classList.add('hit') } break
      case 'pick': if (m && m.carry >= CARRY_MAX) callout('FULL LOAD!', e.x, 2, e.z, 'steal'); break
      case 'intro': showBanner('ROUND ' + e.round, e.round === ROUNDS ? 'FINAL ROUND' : e.round === 1 ? `MOST ENERGY AFTER ${ROUNDS} ROUNDS WINS` : 'BANK BATTERIES AT THE HUB', 2.2); break
      case 'go': showBanner('GO!', '', .8, 'go'); break
      case 'roundEnd': showBanner(e.round >= ROUNDS ? 'TIME!' : 'ROUND OVER', e.win.length === 1 ? PNAME[e.win[0]] + ' LEADS' : 'TIED AT THE TOP', 3.4); break
    }
  }
  function drawMap(S, sim) {
    const w = map.width, h = map.height, s = h / 17.5, ox = w / 2, oy = h / 2, X = x => ox + x * s, Z = z => oy + z * s, A = L.A, c = L.U - A
    mx.clearRect(0, 0, w, h); mx.lineJoin = 'round'
    mx.beginPath(); for (const [x, z] of [[-c, -A], [c, -A], [A, -c], [A, c], [c, A], [-c, A], [-A, c], [-A, -c]]) mx.lineTo(X(x), Z(z)); mx.closePath(); mx.fillStyle = '#1c2732'; mx.fill(); mx.lineWidth = 3; mx.strokeStyle = '#6f8aa3'; mx.stroke()
    L.spawn.forEach((p, i) => { mx.fillStyle = PCOL[i]; mx.globalAlpha = .9; mx.beginPath(); mx.moveTo(X(Math.sign(p[0]) * c), Z(Math.sign(p[1]) * A)); mx.lineTo(X(Math.sign(p[0]) * A), Z(Math.sign(p[1]) * c)); mx.lineTo(X(Math.sign(p[0]) * (A - 1.1)), Z(Math.sign(p[1]) * (c - 1.1))); mx.lineTo(X(Math.sign(p[0]) * (c - 1.1)), Z(Math.sign(p[1]) * (A - 1.1))); mx.fill(); mx.globalAlpha = 1 })
    const T = S.traps, hot = t => t.st === 'on' || t.st === 'warn', blink = (S.time * 6 | 0) % 2
    for (const p of L.pits) { mx.fillStyle = T.pits.st === 'on' ? '#ff6a1a' : T.pits.st === 'warn' && blink ? '#ffb347' : '#0d1218'; mx.strokeStyle = '#f5b921'; mx.lineWidth = 2; mx.beginPath(); mx.rect(X(p.x - p.hw), Z(p.z - p.hw), p.hw * 2 * s, p.hw * 2 * s); mx.fill(); mx.stroke() }
    for (const p of L.pads) { const t = T[p.trap]; mx.beginPath(); mx.arc(X(p.x), Z(p.z), p.r * s * .8, 0, 7); mx.strokeStyle = t.st === 'ready' ? (p.trap === 'pits' ? '#ff8a3c' : '#3fd6ff') : hot(t) ? '#ff4a3a' : '#3a4856'; mx.lineWidth = 2.5; mx.stroke() }
    for (const b of L.buttons) { const t = T[b.trap]; mx.strokeStyle = t.st === 'ready' ? (b.trap === 'crane' ? '#ffb347' : '#ff5a4a') : hot(t) ? '#fff' : '#3a4856'; mx.lineWidth = 4; mx.beginPath(); mx.moveTo(X(b.x - b.nz * 1), Z(b.z - b.nx * 1)); mx.lineTo(X(b.x + b.nz * 1), Z(b.z + b.nx * 1)); mx.stroke() }
    mx.beginPath(); mx.arc(ox, oy, L.hub.ring * s, 0, 7); mx.strokeStyle = S.hub.who >= 0 ? PCOL[S.hub.who] : '#3fd6ff'; mx.lineWidth = 2; mx.stroke(); mx.beginPath(); mx.arc(ox, oy, L.hub.r * s, 0, 7); mx.fillStyle = '#3fd6ff'; mx.fill()
    if (T.saws.ext > .05) { const q = { x: 0, z: 0 }; mx.fillStyle = '#ff4a3a'; for (let k = 0; k < L.saws.n; k++) { sim.sawPos(S, k, q); mx.beginPath(); mx.arc(X(q.x), Z(q.z), L.saws.r * s, 0, 7); mx.fill() } }
    if (hot(T.crane) || T.crane.st === 'back') { const q = sim.ballPos(T.crane, { x: 0, z: 0 }); mx.fillStyle = '#ffb347'; mx.beginPath(); mx.arc(X(q.x), Z(q.z), L.crane.ballR * s, 0, 7); mx.fill() }
    if (hot(T.claw) || T.claw.st === 'hold') { mx.strokeStyle = '#ff5a4a'; mx.lineWidth = 3; mx.beginPath(); mx.moveTo(X(L.claw.x), Z(L.claw.z)); mx.lineTo(X(T.claw.x), Z(T.claw.z)); mx.stroke() }
    mx.fillStyle = '#9fefff'; for (const b of S.bat) mx.fillRect(X(b.x) - 2, Z(b.z) - 3, 4, 6)
    S.m.forEach((m, i) => { if (!m.on || m.st === 'dead') return; mx.fillStyle = PCOL[i]; mx.strokeStyle = '#0b0f14'; mx.lineWidth = 2; mx.beginPath(); mx.arc(X(m.x), Z(m.z), 7, 0, 7); mx.fill(); mx.stroke(); mx.strokeStyle = '#fff'; mx.beginPath(); mx.moveTo(X(m.x), Z(m.z)); mx.lineTo(X(m.x) + Math.sin(m.th) * 9, Z(m.z) + Math.cos(m.th) * 9); mx.stroke() })
  }
  function update(S, sim, view, dt, tags, mine = []) {
    const t = Math.max(0, Math.ceil(S.clock)), cs = String(t / 60 | 0).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); if (cs !== lastClock) { clock.lastChild.textContent = lastClock = cs; clock.classList.toggle('low', t <= 10 && S.phase === 'play') }
    const rs = `ROUND ${S.round} / ${ROUNDS}`; if (rs !== lastRound) round.textContent = lastRound = rs
    let lead = -1; S.m.forEach(m => { lead = Math.max(lead, m.score) })
    S.m.forEach((m, i) => { const s = sc[i], c = cd[i]; if (s.v !== m.score) { s.v = m.score; s.b.textContent = m.score * 100 }   // one bank or knockout is the +100 ENERGY of the callout s.d.classList.toggle('lead', m.score === lead && lead > 0); s.d.classList.toggle('off', !m.on)
      const hp = Math.max(0, m.hp / MECHS[i].hp), n = Math.ceil(hp * SEG - 1e-6); if (n !== c.n) { c.segs.forEach((e, k) => { const on = k < n; if (!on && e.className === 'on') { e.className = 'lost'; setTimeout(() => { if (e.className === 'lost') e.className = '' }, 420) } else if (on) e.className = 'on' }); c.n = n }
      const pc = Math.round(hp * 100); if (pc !== c.hp) { c.pct.textContent = pc + '%'; c.hp = pc; c.d.classList.toggle('crit', hp < .3 && hp > 0) }
      if (m.carry !== c.carry) { c.bat.textContent = m.carry + (m.carry === 1 ? ' BATTERY' : ' BATTERIES'); c.carry = m.carry; c.bat.parentNode.classList.toggle('has', m.carry > 0); c.bat.parentNode.classList.remove('bump'); void c.bat.offsetWidth; c.bat.parentNode.classList.add('bump') }
      const dead = m.st === 'dead'; if (dead !== c.dead) { c.d.classList.toggle('dead', dead); c.dead = dead } c.d.classList.toggle('offline', !m.on)
      const tg = tags ? tags[i] : ''; if (tg !== c.tag) { c.who.textContent = tg ? ' · ' + tg : ''; c.tag = tg } })
    const H = S.hub; let txt, cls = ''
    if (H.who >= 0) { txt = `ENERGY HUB - ${H.n > 1 ? 'CONTESTED' : 'CAPTURING'}: ${Math.round(H.prog * 100)}%`; capI.style.transform = `scaleX(${H.prog})`; cap.style.setProperty('--c', PCOL[H.who]); cls = H.n > 1 ? 'on contest' : 'on' } else { txt = 'ENERGY HUB - BRING BATTERIES'; capI.style.transform = 'scaleX(0)' }
    if (txt !== capTxt) { capL.textContent = capTxt = txt; cap.className = 'cap ' + cls }
    const one = mine.length === 1 ? mine[0] : -1, me = one >= 0 ? S.m[one] : null, play = S.phase === 'play'; let g = '', gc = ''
    if (me && play) [g, gc] = goalFor(S, one)
    if (g !== goalTxt || gc !== goalCls) { goal.textContent = goalTxt = g; goal.className = 'goal ' + (goalCls = gc); if (one >= 0) goal.style.setProperty('--c', PCOL[one]) }
    you.forEach((d, i) => { const m = S.m[i]; let on = mine.includes(i) && m.on && (m.st === 'alive' || m.st === 'held') && S.phase !== 'matchEnd'; if (on) { const [x, y, ok] = view.project(m.x, m.y + 2.05, m.z); on = ok; d.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; const t = one >= 0 ? 'YOU' : 'P' + (i + 1); if (d.textContent !== t) d.textContent = t } const v = on ? '' : 'none'; if (d.style.display !== v) d.style.display = v })
    let pt = '', px = 0, py = 0, pz = 0
    if (me && play && me.st === 'alive') { if (me.carry > 0) { if (Math.hypot(me.x, me.z) > L.hub.ring) { pt = 'BANK HERE'; py = 2.75 } } else { let bd = 1e9; for (const b of S.bat) { const d = Math.hypot(b.x - me.x, b.z - me.z); if (d < bd) { bd = d; px = b.x; pz = b.z; py = b.y + .95; pt = 'BATTERY' } } } }
    if (pt) { const [x, y, ok] = view.project(px, py, pz); if (!ok) pt = ''; else { ptr.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; const t = S.round === 1 ? pt : ''; if (t !== ptrTxt) ptr.firstChild.textContent = ptrTxt = t } }
    { const v = pt ? 'block' : 'none'; if (ptr.style.display !== v) ptr.style.display = v }
    for (const q of pool) if (q.t > 0) { q.t -= dt; const [x, y, ok] = view.project(q.x, q.y, q.z); q.c.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (q.t <= 0 || !ok) { q.c.classList.remove('go'); q.t = 0 } }
    for (let k = fl.length - 1; k >= 0; k--) { fl[k].t -= dt; if (fl[k].t <= 0) { fl[k].d.remove(); fl.splice(k, 1) } else if (fl[k].t < .4) fl[k].d.style.opacity = fl[k].t / .4 }
    if (bt > 0) { bt -= dt; if (bt <= 0) banner.className = 'banner' }
    mapT -= dt; if (mapT <= 0) { mapT = .05; drawMap(S, sim) }
  }
  return { update, event, callout, showBanner, feedLine, setHint: h => { hint.innerHTML = h }, show: on => root.classList.toggle('on', on), hideBanner() { bt = 0; banner.className = 'banner' } }
}
