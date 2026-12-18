// Loads the Blender exports and gives every part its material by name:
// baked parts (userData.atlas) -> col / orm / height textures, em_<colour>_* -> glow, fx_* -> flame, glass_* -> glass.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
const gl = new GLTFLoader(), tl = new THREE.TextureLoader(), mats = new Map()
export const EM = { amber: [1, .40, .05], cyan: [.10, .78, 1], green: [.18, 1, .16], yellow: [1, .80, .16], red: [1, .16, .08], white: [1, .95, .85], blue: [.22, .5, 1], orange: [1, .36, .06] }
export const PCOL = ['#e0432f', '#3b8cf0', '#58c244', '#f5b921'], PNAME = ['RED', 'BLUE', 'GREEN', 'YELLOW']
export const tex = async (f, srgb) => { const t = await tl.loadAsync('assets/' + f); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t }
export const exists = async f => { try { return (await fetch('assets/' + f, { method: 'HEAD' })).ok } catch { return false } }
export async function atlas(n, opt = {}) {
  const k = n + (opt.key || ''); if (mats.has(k)) return mats.get(k)
  const p = (async () => {
    const [c, o, h] = await Promise.all([tex(n + '_col.webp', true), tex(n + '_orm.webp').catch(() => null), tex(n + '_h.webp').catch(() => null)])
    if (opt.unlit) return new THREE.MeshBasicMaterial({ name: n, map: c })
    return new THREE.MeshStandardMaterial({ name: n, map: c, aoMap: o, roughnessMap: o, metalnessMap: o, bumpMap: h, bumpScale: opt.bump ?? 1.1, roughness: 1, metalness: 1, envMapIntensity: opt.env ?? 1 })
  })(); mats.set(k, p); return p
}
/** glow with a hot core and a darker, coloured rim, like a lit lens or slot (the thinnest box axis is ignored) */
export function lens(col, k, geo) {
  geo.computeBoundingBox(); const bb = geo.boundingBox, c = bb.getCenter(new THREE.Vector3()), r = bb.getSize(new THREE.Vector3()).multiplyScalar(.5), mn = Math.min(r.x, r.y, r.z)
  if (r.x === mn) r.x = 1e3; else if (r.y === mn) r.y = 1e3; else r.z = 1e3
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(col[0] * k, col[1] * k, col[2] * k), toneMapped: false })
  m.onBeforeCompile = s => { s.uniforms.uLc = { value: c }; s.uniforms.uLr = { value: r }
    s.vertexShader = 'uniform vec3 uLc,uLr; varying float vLd;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLd=length((position-uLc)/uLr)*.72;')
    s.fragmentShader = 'varying float vLd;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n float core=1.-smoothstep(.1,1.,vLd); diffuseColor.rgb=diffuseColor.rgb*(.34+.9*core+1.5*core*core*core)+vec3(.9)*pow(core,5.)*dot(diffuseColor.rgb,vec3(.33));') }
  return m
}
export const glow = (col, k = 3) => new THREE.MeshBasicMaterial({ color: new THREE.Color(col[0] * k, col[1] * k, col[2] * k), toneMapped: false })
const FLAME_V = `uniform float uT,uPow,uLen; varying vec3 vN,vV; void main(){ vec3 p=position; float w=sin(uT*31.+p.y*18.)*.5+sin(uT*17.3+p.y*9.)*.5; p.xz*=1.+.22*w*smoothstep(0.,.4,p.y); p.y*=(.55+.75*uPow+.10*sin(uT*43.))*uLen; vec4 mv=modelViewMatrix*vec4(p,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`
const FLAME_F = `uniform vec3 uC; uniform float uPow; varying vec3 vN,vV; void main(){ float f=pow(abs(dot(normalize(vN),normalize(vV))),1.4); gl_FragColor=vec4(uC*(1.2+5.*f)*(.35+uPow),f*(.25+.75*uPow)); }`
/** flame or plasma jet: the model is a teardrop with its origin at the nozzle, pointing along its local +y (Blender +z) */
export function flame(col) { return new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uLen: { value: 1 }, uPow: { value: .6 }, uC: { value: new THREE.Color(...col) } }, vertexShader: FLAME_V, fragmentShader: FLAME_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }) }
export const glass = () => new THREE.MeshPhysicalMaterial({ color: 0xbfe9f5, roughness: .28, metalness: 0, transparent: true, opacity: .32, depthWrite: false, envMapIntensity: 1.6, emissive: new THREE.Color(.05, .35, .45), emissiveIntensity: .6 })
/** load one GLB. Returns {scene, clips, node(name), all(prefix), em: [meshes], fx: [meshes]} */
export async function load(file, opt = {}) {
  const g = await gl.loadAsync('assets/' + file), jobs = [], em = [], fx = [], names = new Map()
  g.scene.traverse(o => {
    names.set(o.name, o); if (!o.isMesh) return
    const n = o.name; o.castShadow = o.receiveShadow = true
    if (n.startsWith('em_')) { const c = n.split('_')[1]; o.material = opt.lens ? lens(EM[c] || EM.white, opt.lens, o.geometry) : glow(EM[c] || EM.white, opt.glow ?? 3); o.userData.em = c; o.castShadow = o.receiveShadow = false; em.push(o) }
    else if (n.startsWith('fx_')) { o.material = flame(/plasma|blue/.test(n) ? [.25, .55, 1] : [1, .42, .08]); o.castShadow = o.receiveShadow = false; o.renderOrder = 5; fx.push(o) }
    else if (n.startsWith('glass')) { o.material = glass(); o.castShadow = false; o.renderOrder = 4 }
    else if (o.userData.atlas) { const a = o.userData.atlas, un = opt.unlit?.includes(a); if (un) o.castShadow = o.receiveShadow = false; jobs.push(atlas(a, { unlit: un, key: opt.key, bump: opt.bump, env: opt.env }).then(m => { o.material = opt.own ? (opt.own[a] ??= m.clone()) : m })) }
    else o.material = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: .7 })
  })
  await Promise.all(jobs); g.scene.updateMatrixWorld(true)
  return { scene: g.scene, clips: g.animations, node: n => names.get(n), names, em, fx }
}
