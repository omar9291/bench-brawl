// Boot, lobby, match loop and online glue. The host (or a solo browser) runs the rules; guests mirror the host's state.
import { makeSim, DT, MECHS, ROUNDS } from './sim.js'
import { makeBots } from './bots.js'
import { makeView } from './view.js'
import { makeHud } from './hud.js'
import { makeInput } from './input.js'
import { makeAudio } from './audio.js'
import { makeNet, newCode, cleanCode } from './net.js'
import { PCOL, PNAME } from './assets.js'
const TITLE = ['Bench', 'Brawl'], ATK = ['HEAVY · PUNCH', 'FAST · DASH STEALS A BATTERY', 'SHREDDER · SAW SPIN', 'RAMMER · NITRO']
const Q = new URLSearchParams(location.search), $ = (s, r = document) => r.querySelector(s), ui = $('#ui'), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const head = `<header><span class="kicker">4 PLAYERS · LOCAL OR ONLINE</span><h1>${TITLE[0]}<br><i>${TITLE[1]}</i></h1><p class="how"><b>1</b> Grab batteries. <b>2</b> Bank them at the glowing hub, +100 each. <b>3</b> Knock out rivals, +100 each. Most energy after ${ROUNDS} rounds wins.</p></header>`
ui.innerHTML = `<div class="veil"></div><div class="lobby">${head}<div class="load"><span>LOADING THE WORKSHOP</span><div><i></i></div></div></div>`
const L = await (await fetch('assets/layout.json')).json(), sim = makeSim(L), bots = makeBots(sim), bar = $('.load i')
const view = await makeView($('#view'), L, sim, p => { bar.style.width = Math.round(p * 100) + '%' }), hud = makeHud($('#hud'), L), input = makeInput()
let audio = { event() { }, update() { }, ui() { }, unlock() { }, setMute() { }, setMine() { }, muted: false }, wantMute = localStorage.bbMute === '1'
const SKILL = ['EASY', 'NORMAL', 'HARD']; let skill = Math.max(0, Math.min(2, +(localStorage.bbSkill ?? 0) | 0))   // bot strength, easy unless the player picks more
const wake = () => { if (!audio.ctx) { audio = makeAudio(); audio.setMute(wantMute); audio.setMine?.(mine()) } audio.unlock() }; addEventListener('pointerdown', wake); addEventListener('keydown', wake)
addEventListener('resize', () => view.resize())

// ---------------------------------------------------------------- state
let S = sim.create({ seed: 7 }), mode = 'lobby', role = 'solo', paused = false, code = '', note = '', noteBad = false, mySeat = -1, hostTick = 0, hostIn = [{}, {}, {}, {}], evOut = [], epoch = 0, gEpoch = -1, gDone = -1, guestKinds = null
const seats = MECHS.map((c, i) => i === 0 ? { kind: 'local', dev: 'k1' } : { kind: 'bot' }), remoteIn = new Map(), seen = new Map(), zero = { x: 0, z: 0, act: false }
// a closed tab is noticed late by WebRTC: both sides ping once a second and drop a peer that stays silent for 5 s
setInterval(() => { if (role === 'solo') return; const now = performance.now(); net.send(null, { t: 'p' }); for (const p of [...net.peers.values()]) { if (!p.open) continue; if (!seen.has(p.id)) seen.set(p.id, now); if (now - seen.get(p.id) > 5000) { seen.delete(p.id); net.kick(p.id) } } }, 1000)
addEventListener('pagehide', () => { if (role === 'guest') net.send(null, { t: 'bye' }) })
const net = makeNet({
  onPeer(id) { if (role !== 'host') return; const i = seats.findIndex(s => s.kind === 'bot'); if (i >= 0) { seats[i] = { kind: 'remote', peer: id }; if (mode === 'match') S.m[i].bot = 0 } say('A friend joined the room.'); audio.ui('join'); sendLobby(); if (mode === 'match') net.send(id, { t: 'start', n: epoch }) },
  onLeave(id) { if (role === 'host') { const i = seats.findIndex(s => s.peer === id); if (i >= 0) { seats[i] = { kind: 'bot' }; if (mode === 'match') S.m[i].bot = 1 } remoteIn.delete(id); say('A friend left. A bot took the seat.'); sendLobby(); if (mode === 'lobby') lobby() } else if (role === 'guest') { leaveRoom('The host left. The room is closed.', true) } },
  onMsg(id, m) {
    seen.set(id, performance.now())
    if (role === 'host') { if (m.t === 'bye') { net.kick(id); return } if (m.t === 'i') remoteIn.set(id, { x: +m.x || 0, z: +m.z || 0, act: !!m.a }); else if (m.t === 'seat' && mode === 'lobby') { const from = seats.findIndex(s => s.peer === id), to = m.i | 0; if (from >= 0 && seats[to]?.kind === 'bot') { seats[to] = seats[from]; seats[from] = { kind: 'bot' }; sendLobby(); lobby() } } }
    else if (role === 'guest') {
      if (m.t === 'lobby') { guestKinds = m.seats; mySeat = m.you; code = m.code || code; audio.setMine?.(mine()); if (m.back) gDone = gEpoch; if (m.back || mode === 'lobby') { mode = 'lobby'; lobby() } }
      else if (m.t === 'start') { if (m.n !== gEpoch || mode !== 'match') { gEpoch = m.n; S = sim.create({ seed: 1 }); hostTick = 0; enterMatch() } }
      else if (m.t === 's') { if (m.n <= gDone || m.n < gEpoch) return; if (m.n !== gEpoch) { if (m.s.phase === 'matchEnd') return; gEpoch = m.n; hostTick = 0 } if (m.s.tick >= hostTick) { m.s.ev = []; S = m.s; hostTick = S.tick; hostIn = m.in; if (mode !== 'match' && S.phase !== 'lobby' && S.phase !== 'matchEnd') enterMatch() } }
      else if (m.t === 'e') { if (m.n === gEpoch) for (const e of m.ev) dispatch(e) }
    }
  },
  onState(t) { say(t) },
})
const say = (t, bad = false) => { note = t; noteBad = bad; const n = $('#note'); if (n) { n.textContent = t; n.className = 'note' + (bad ? ' bad' : '') } }
const kinds = () => role === 'guest' && guestKinds ? guestKinds : seats.map(s => s.kind)
const sendLobby = (back = false) => { if (role !== 'host') return; for (const p of net.peers.values()) net.send(p.id, { t: 'lobby', seats: seats.map(s => s.kind === 'local' ? 'remote' : s.kind), you: seats.findIndex(s => s.peer === p.id), code, back }) }
const locals = () => seats.filter(s => s.kind === 'local')
// the seats a human drives on this computer: the HUD marks them and the sound puts them in front
const mine = () => role === 'guest' ? (mySeat >= 0 ? [mySeat] : []) : seats.flatMap((s, i) => s.kind === 'local' ? [i] : [])
const tags = () => { const k = kinds(), one = locals().length === 1; return k.map((kd, i) => role === 'guest' ? (i === mySeat ? 'YOU' : kd === 'bot' ? 'BOT' : 'PLAYER') : kd === 'bot' ? 'BOT' : kd === 'remote' ? 'ONLINE' : one ? 'YOU' : input.label(seats[i].dev).split(' ')[0]) }

// ---------------------------------------------------------------- lobby
function lobby() {
  // inside the Mac app the invite link is the public page: the app's own address means nothing to a friend
  mode = 'lobby'; paused = false; hud.show(false); hud.hideBanner(); const k = kinds(), guest = role === 'guest', link = code ? `${window.BB_APP ? BB_APP.link : location.origin + location.pathname}?room=${code}` : '', local = /^(localhost|127\.|\[::1\])/.test(location.hostname)
  const seatHtml = MECHS.map((c, i) => { const s = seats[i], kd = k[i], me = guest ? i === mySeat : kd === 'local', who = guest ? (me ? 'YOU · WASD OR ARROWS' : kd === 'bot' ? 'BOT · CLICK TO SIT HERE' : 'PLAYER') : kd === 'local' ? input.label(s.dev) : kd === 'remote' ? 'FRIEND ONLINE' : 'BOT · CLICK TO PLAY'
    return `<button class="seat ${kd === 'bot' ? 'bot' : 'human'}" data-i="${i}" style="--c:${PCOL[i]}" aria-label="Seat ${i + 1}, ${c.name}, ${esc(who)}"><div class="keys">${me ? (guest ? input.keysHtml('k1').replace('<kbd>SPACE</kbd>', '<kbd>SPACE</kbd> or <kbd>ENTER</kbd>') : input.keysHtml(s.dev)) : ''}</div><div class="row"><div class="por"><em>${c.name[0]}</em><img alt="" src="assets/portrait_${c.id}.webp" onerror="this.remove()"></div><div class="inf"><small>P${i + 1} ${PNAME[i]}</small><h3>${c.name}</h3><div class="tag">${ATK[i]}</div><div class="who"><i></i>${who}</div></div></div></button>` }).join('')
  const friends = seats.filter(s => s.kind === 'remote').length
  const room = guest ? `<div class="room"><div class="rhead"><label>IN ROOM</label><button id="leave">LEAVE ROOM</button></div><div class="code">${code}</div><p>The host starts the match. Click a bot seat to switch mechs.</p></div>`
    : code ? `<div class="room"><div class="rhead"><label>ROOM CODE</label><button id="leave">CLOSE ROOM</button></div><div class="code">${code}</div><div class="link"><code>${esc(link)}</code><button id="copy">COPY LINK</button></div><p>${friends ? friends + (friends === 1 ? ' friend is' : ' friends are') + ' in the room.' : local ? 'This address only works on this computer.' : 'Friends open the link or type the code.'}</p></div>`
      : `<button class="btn" id="invite">INVITE FRIENDS <small>GET A ROOM CODE</small></button><form class="join" id="join"><input id="codein" maxlength="5" placeholder="ROOM CODE" autocomplete="off" spellcheck="false" aria-label="Room code"><button class="btn">JOIN</button></form>`
  ui.innerHTML = `<div class="veil"></div><div class="lobby${code ? ' inroom' : ''}">${head}<div class="menu">${guest ? '' : `<button class="btn main" id="start">START MATCH <small>${k.includes('bot') ? SKILL[skill] + ' BOTS' : ROUNDS + ' ROUNDS'}</small></button>`}${room}<p class="note${noteBad ? ' bad' : ''}" id="note">${esc(note)}</p></div><div class="seats">${seatHtml}</div><div class="foot">${guest ? '' : `<button id="skill" aria-label="Bot strength: ${SKILL[skill]}. Click to change.">BOTS: ${SKILL[skill]}</button>`}<button id="mute">${wantMute ? 'SOUND OFF' : 'SOUND ON'}</button></div></div>`
  $('#start')?.addEventListener('click', () => { audio.ui('go'); startMatch() }); $('#invite')?.addEventListener('click', openRoom); $('#leave')?.addEventListener('click', () => leaveRoom('', false)); $('#mute').addEventListener('click', toggleMute)
  $('#skill')?.addEventListener('click', () => { skill = (skill + 1) % 3; localStorage.bbSkill = skill; audio.ui(); lobby(); $('#skill').focus() })
  $('#copy')?.addEventListener('click', async e => { try { if (window.BB_APP) webkit.messageHandlers.copy.postMessage(link); else await navigator.clipboard.writeText(link); e.target.textContent = 'COPIED' } catch { e.target.textContent = 'SELECT IT' } audio.ui() })
  $('#join')?.addEventListener('submit', e => { e.preventDefault(); joinRoom($('#codein').value) }); $('#codein')?.addEventListener('input', e => { e.target.value = cleanCode(e.target.value) })
  for (const b of ui.querySelectorAll('.seat')) { b.addEventListener('click', () => seatClick(+b.dataset.i)); b.addEventListener('pointerenter', () => audio.ui('hover')) }
  for (const b of ui.querySelectorAll('.btn')) b.addEventListener('pointerenter', () => audio.ui('hover'))
}
function seatClick(i) {
  if (role === 'guest') { if (kinds()[i] === 'bot') net.send(null, { t: 'seat', i }); return }
  const s = seats[i]; if (s.kind === 'remote') return
  if (s.kind === 'local') { seats[i] = { kind: 'bot' }; audio.ui('leave') }
  else { const mine = locals(); if (mine.length === 1) { const j = seats.indexOf(mine[0]); seats[i] = seats[j]; seats[j] = { kind: 'bot' } } else { const dev = freeDev(); if (!dev) return; seats[i] = { kind: 'local', dev } } audio.ui('join') }
  sendLobby(); lobby()
}
const freeDev = () => ['k1', 'k2', 'k3', 'k4'].find(d => !seats.some(s => s.dev === d))
function lobbyKeys() { // a device joins with its attack button
  if (role === 'guest') { input.joins(); return } let ch = false
  for (const dev of input.joins()) { if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'BUTTON' && dev[0] === 'k' && dev !== 'k3' && dev !== 'k4') continue; if (seats.some(s => s.dev === dev)) continue; const i = seats.findIndex(s => s.kind === 'bot'); if (i >= 0) { seats[i] = { kind: 'local', dev }; ch = true; audio.ui('join') } }
  if (ch) { sendLobby(); lobby() }
}
async function openRoom() { say('Opening a room…'); audio.ui(); try { code = await net.host(newCode()); role = 'host'; say('') } catch (e) { net.close(); role = 'solo'; code = ''; say(e.message, true); audio.ui('bad') } lobby() }
async function joinRoom(raw) {
  const c = cleanCode(raw); if (c.length < 5) { say('A room code has 5 characters.', true); return } say('Joining room ' + c + '…'); audio.ui()
  try { role = 'guest'; code = c; guestKinds = null; mySeat = -1; await net.join(c); say('') } catch (e) { net.close(); role = 'solo'; code = ''; say(e.message, true); audio.ui('bad') } if (mode === 'lobby') lobby()
}
function leaveRoom(msg, bad) { const was = role; net.close(); role = 'solo'; code = ''; guestKinds = null; mySeat = -1; for (let i = 0; i < 4; i++) if (seats[i].kind === 'remote') seats[i] = { kind: 'bot' }; if (!locals().length) seats[0] = { kind: 'local', dev: 'k1' }; history.replaceState(null, '', location.pathname); say(msg || '', bad); if (was === 'guest' || mode !== 'match') { demo(); lobby() } }
function toggleMute() { wantMute = !wantMute; localStorage.bbMute = wantMute ? '1' : '0'; audio.setMute(wantMute); const b = $('#mute'); if (b) b.textContent = wantMute ? 'SOUND OFF' : 'SOUND ON' }

// ---------------------------------------------------------------- match
function demo() { S = sim.create({ seed: (Math.random() * 1e9) | 0 }); S.m.forEach(m => { m.bot = 1 }); bots.setSkill(1); sim.startMatch(S); S.t = .2; S.ev.length = 0 }
function startMatch() { S = sim.create({ seed: +Q.get('seed') || (Math.random() * 1e9) | 0 }); S.m.forEach((m, i) => { m.bot = seats[i].kind === 'bot' ? 1 : 0 }); bots.setSkill(skill); sim.startMatch(S); evOut = []; epoch++; if (role === 'host') net.send(null, { t: 'start', n: epoch }); enterMatch() }
function enterMatch() { mode = 'match'; paused = false; ui.innerHTML = ''; hud.show(true); audio.setMine?.(mine()); const d = role === 'guest' ? null : locals()[0]?.dev, key = role === 'guest' ? 'SPACE / ENTER' : d ? (d[0] === 'k' ? input.keysHtml(d).match(/<kbd>([^<]+)<\/kbd>$/)[1] : 'A') : ''; hud.setHint(key ? `<b>[${key}]</b> ATTACK · ON A FLOOR PAD: SET OFF A TRAP` : '') }
function dispatch(e) { view.event(e, S); if (mode === 'lobby') return; hud.event(e, S); audio.event(e, S); if (e.k === 'matchEnd') results(e.win) }
function results(win) {
  mode = 'results'; hud.show(false); const w = win.length === 1 ? win[0] : -1, guest = role === 'guest', rows = S.m.map((m, i) => ({ i, m })).sort((a, b) => b.m.score - a.m.score || b.m.kos - a.m.kos)
  ui.innerHTML = `<div class="results"><div class="box" style="--c:${w >= 0 ? PCOL[w] : '#fff'}"><span class="kicker">MATCH OVER</span><h2>${w >= 0 ? MECHS[w].name + ' WINS' : 'DRAW'}</h2><div class="sub">${w >= 0 ? `P${w + 1} ${PNAME[w]} · ${S.m[w].score * 100} ENERGY` : S.m[win[0]].score === 0 ? 'NOBODY BANKED ANY ENERGY' : (win.length === 4 ? 'ALL FOUR' : win.slice(0, -1).map(i => MECHS[i].name).join(', ') + ' AND ' + MECHS[win[win.length - 1]].name) + ' SHARE THE TOP'}</div>
  <table><tr><th>MECH</th><th>BANKED</th><th>KNOCKOUTS</th><th>ENERGY</th></tr>${rows.map(({ i, m }) => `<tr class="${win.includes(i) ? 'win' : ''}" style="--c:${PCOL[i]}"><td>${MECHS[i].name}</td><td>${m.score - m.kos}</td><td>${m.kos}</td><td>${m.score * 100}</td></tr>`).join('')}</table>
  <div class="btns">${guest ? '<button class="btn" id="leave">LEAVE ROOM</button>' : '<button class="btn main" id="again">REMATCH</button><button class="btn" id="back">LOBBY</button>'}</div>${guest ? '<p class="note">The host picks the next match.</p>' : ''}</div></div>`
  $('#again')?.addEventListener('click', () => { audio.ui('go'); startMatch() }); $('#back')?.addEventListener('click', toLobby); $('#leave')?.addEventListener('click', () => leaveRoom('', false)); $('#again')?.focus()
}
function toLobby() { demo(); sendLobby(true); lobby() }
function pause(on) {
  if (mode !== 'match') return; paused = on && role === 'solo'; if (!on) { ui.innerHTML = ''; return }
  ui.innerHTML = `<div class="pause"><div class="box"><h2>${role === 'solo' ? 'PAUSED' : 'MENU'}</h2><button class="btn main" id="res">RESUME</button><button class="btn" id="mute">${wantMute ? 'SOUND OFF' : 'SOUND ON'}</button><button class="btn" id="quit">${role === 'guest' ? 'LEAVE ROOM' : 'BACK TO LOBBY'}</button></div></div>`
  $('#res').addEventListener('click', () => pause(false)); $('#mute').addEventListener('click', toggleMute); $('#quit').addEventListener('click', () => role === 'guest' ? leaveRoom('', false) : toLobby()); $('#res').focus()
}
input.onKey(c => { if (c === 'Escape') { if (mode === 'match') pause(!$('.pause')) } else if (c === 'KeyM' && document.activeElement?.tagName !== 'INPUT') toggleMute() })

// ---------------------------------------------------------------- loop
const snap = () => { const { ev, ...s } = S; return s }
function tick() {
  if (role === 'guest' && mode !== 'lobby') {
    const me = input.any(); if (S.tick % 2 === 0) net.send(null, { t: 'i', x: me.x, z: me.z, a: me.act ? 1 : 0 }, true)
    if (S.tick < hostTick + 5 && S.phase !== 'lobby') { const inp = hostIn.map(i => i || zero); if (mySeat >= 0) inp[mySeat] = me; sim.step(S, inp); S.ev.length = 0 } return
  }
  const inp = S.m.map((m, i) => { const s = seats[i]; return mode === 'lobby' || s.kind === 'bot' ? bots.think(S, i, DT) : s.kind === 'local' ? input.read(s.dev) : remoteIn.get(s.peer) || zero })
  sim.step(S, inp); const evs = S.ev.splice(0); for (const e of evs) dispatch(e)
  if (mode === 'lobby') { if (S.phase === 'matchEnd' || S.phase === 'roundEnd') demo(); return }
  if (role === 'host') { if (evs.length) net.send(null, { t: 'e', n: epoch, ev: evs }); if (S.tick % 3 === 0 && S.phase !== 'matchEnd') net.send(null, { t: 's', n: epoch, s: snap(), in: inp.map(i => ({ x: i.x || 0, z: i.z || 0, act: !!i.act })) }, true) }
}
let last = performance.now(), acc = 0, stop = 0
function advance(now, draw) {
  const dt = Math.min(.1, (now - last) / 1000); last = now; let sd = 0; stop = Math.max(stop - dt, view.takeStop()); if (mode === 'lobby') { stop = 0; lobbyKeys() }
  if (!paused && stop <= 0) { acc = Math.min(acc + dt, .1); while (acc >= DT) { tick(); acc -= DT; sd += DT } }
  if (!draw) return; view.frame(S, Math.min(dt, .05), sd, { lobby: mode !== 'match' }); if (mode !== 'lobby') hud.update(S, sim, view, dt, tags(), mine()); audio.update(S, dt, mode !== 'match')
}
const loop = now => { advance(now, true); requestAnimationFrame(loop) }
// a hidden host tab gets no animation frames: a worker timer keeps the match running for the guests
try { const wk = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)'], { type: 'text/javascript' }))); wk.onmessage = () => { if (document.hidden && role === 'host' && mode === 'match') advance(performance.now(), false) } } catch { }
demo(); lobby()
const ff = +Q.get('ff') || 0; if (Q.get('auto')) { if (Q.get('p') !== '1') seats[0] = { kind: 'bot' }; startMatch(); S.t = .05 } for (let i = 0; i < ff; i++) tick()
if (Q.get('room') && !Q.get('auto')) joinRoom(Q.get('room'))
Object.defineProperty(window, 'S', { get: () => S }); Object.assign(window, { sim, view, hud, net, seats, bots, game: { startMatch, toLobby, results, openRoom, joinRoom, get skill() { return skill }, get mine() { return mine() }, get mode() { return mode }, get role() { return role }, get code() { return code }, get mySeat() { return mySeat } } })
requestAnimationFrame(loop); window.__ready = true
