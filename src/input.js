// Local controls: four keyboard layouts and gamepads. Every device gives {x, z, act}; up on screen is -z.
export const KEYS = {
  k1: { label: 'WASD + SPACE', up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', act: ['Space', 'KeyQ', 'KeyE'], show: ['W', 'A', 'S', 'D', 'SPACE'] },
  k2: { label: 'ARROWS + ENTER', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', act: ['Enter', 'ShiftRight', 'Slash'], show: ['↑', '←', '↓', '→', 'ENTER'] },
  k3: { label: 'IJKL + O', up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL', act: ['KeyO', 'KeyU'], show: ['I', 'J', 'K', 'L', 'O'] },
  k4: { label: 'NUMPAD 8456 + 0', up: 'Numpad8', down: 'Numpad5', left: 'Numpad4', right: 'Numpad6', act: ['Numpad0', 'NumpadEnter', 'Numpad7'], show: ['8', '4', '5', '6', '0'] },
}
export function makeInput() {
  const down = new Set(), hit = new Set(), listeners = []
  const typing = e => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')
  addEventListener('keydown', e => { if (typing(e)) return; if (!e.repeat) { down.add(e.code); hit.add(e.code); for (const f of listeners) f(e.code) } if (/^(Arrow|Space|Numpad)/.test(e.code)) e.preventDefault() })
  addEventListener('keyup', e => down.delete(e.code)); addEventListener('blur', () => down.clear())
  const pads = () => [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean), padPrev = {}
  const dz = v => Math.abs(v) < .22 ? 0 : (v - Math.sign(v) * .22) / .78
  function read(dev) {
    let x = 0, z = 0, act = false
    if (dev[0] === 'k') { const k = KEYS[dev]; if (!k) return { x: 0, z: 0, act: false }; x = (down.has(k.right) ? 1 : 0) - (down.has(k.left) ? 1 : 0); z = (down.has(k.down) ? 1 : 0) - (down.has(k.up) ? 1 : 0); act = k.act.some(c => down.has(c)); const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l } }
    else { const p = pads().find(p => p.index === +dev.slice(1)); if (p) { x = dz(p.axes[0] || 0) + ((p.buttons[15]?.pressed ? 1 : 0) - (p.buttons[14]?.pressed ? 1 : 0)); z = dz(p.axes[1] || 0) + ((p.buttons[13]?.pressed ? 1 : 0) - (p.buttons[12]?.pressed ? 1 : 0)); const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l } act = [0, 1, 2, 5, 7].some(b => p.buttons[b]?.pressed) } }
    return { x, z, act }
  }
  // devices whose attack button went down since the last call: used to join a seat in the lobby
  function joins() { const out = []; for (const id in KEYS) if (KEYS[id].act.some(c => hit.has(c))) out.push(id); for (const p of pads()) { const on = [0, 1, 2, 9].some(b => p.buttons[b]?.pressed); if (on && !padPrev[p.index]) out.push('g' + p.index); padPrev[p.index] = on } hit.clear(); return out }
  const label = dev => dev[0] === 'k' ? KEYS[dev].label : 'GAMEPAD ' + (+dev.slice(1) + 1)
  const keysHtml = dev => dev[0] === 'k' ? `Move ${KEYS[dev].show.slice(0, 4).map(k => `<kbd>${k}</kbd>`).join('')}<br>Attack and slam pads <kbd>${KEYS[dev].show[4]}</kbd>` : 'Move with the left stick<br>Attack and slam pads <kbd>A</kbd>'
  // any local device at once: used by an online guest who owns exactly one seat
  function any() { let x = 0, z = 0, act = false; for (const d of [...Object.keys(KEYS).slice(0, 2), ...pads().map(p => 'g' + p.index)]) { const r = read(d); x += r.x; z += r.z; act = act || r.act } const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l } return { x, z, act } }
  return { read, joins, label, keysHtml, any, onKey: f => listeners.push(f), down }
}
