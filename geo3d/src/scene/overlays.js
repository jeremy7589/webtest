// OGIA data overlays on the 3D scene: draped fills (canvas texture painted on the land surface),
// crisp draped lines (fat lines), point sprites for wells and bores with a time-lapse year,
// and nearest-point picking.
import * as THREE from 'three'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { OVERLAY_GLSL } from './material.js'

export const HOLDER_COLORS = { 'QGC (Shell)': '#f2b134', 'Santos (GLNG)': '#e4572e', 'Origin Energy (APLNG)': '#4cc9f0', 'Arrow Energy': '#9b5de5', 'Senex Energy': '#52b788', 'ADZ Energy': '#f28482', 'Denison Gas': '#c9ada7', 'OGT': '#a3b18a', 'Bridgeport Energy': '#ffafcc', 'AGL': '#bde0fe', 'Other': '#adb5bd' }
export const OP_COLORS = ['#e4572e', '#4cc9f0', '#f2b134', '#9b5de5', '#52b788', '#bde0fe', '#c9ada7', '#ffafcc'] // SANTOS, ORIGIN, QGC, ARROW, SENEX, AGL, ARMOUR, BRIDGEPORT
export const BASIN_COLORS = ['#19b3a6', '#e8a33d', '#8d99ae', '#8d99ae']
export const CAT_COLORS = ['#7b8794', '#ff4d6d', '#ffb703', '#ff8fa3', '#ffd166'] // not listed, IAA 2025, LAA 2025, IAA previous, LAA previous
export const PURPOSE_COLORS = ['#74c69d', '#f4a261', '#8d99ae', '#4cc9f0', '#e9c46a', '#adb5bd']

const POINT_VERT = `
attribute vec3 aColor; attribute float aSize; attribute float aYear; attribute float aFlag;
uniform float uYear; uniform float uPixelRatio; uniform float uScale; uniform float uShowPlanned; uniform float uOpacity; uniform float uSelected;
varying vec3 vColor; varying float vAlpha; varying float vFlag; varying float vSel;
void main() {
  vColor = aColor; vFlag = aFlag;
  float visible = 1.0;
  if (aYear > uYear) visible = 0.0;                       // time-lapse: not yet producing
  if (aFlag > 0.5 && uShowPlanned < 0.5) visible = 0.0;    // planned wells hidden unless asked
  vAlpha = visible * uOpacity;
  vSel = (uSelected >= 0.0 && abs(float(gl_VertexID) - uSelected) < 0.5) ? 1.0 : 0.0;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float px = aSize * uScale * uPixelRatio;
  gl_PointSize = visible > 0.5 ? max(px + vSel * 8.0, 1.0) : 0.0;
  gl_Position = projectionMatrix * mv;
}`
const POINT_FRAG = `
varying vec3 vColor; varying float vAlpha; varying float vFlag; varying float vSel;
void main() {
  vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0;
  if (d > 1.0 || vAlpha <= 0.0) discard;
  float edge = fwidth(d) * 1.5;
  float body = 1.0 - smoothstep(1.0 - edge, 1.0, d);
  float rim = smoothstep(0.62, 0.72, d) * (1.0 - smoothstep(0.92, 1.0, d));
  vec3 col = vColor;
  if (vFlag > 0.5) { col = mix(col, vec3(1.0), 0.25); body *= (d > 0.55 ? 1.0 : 0.25); } // planned: hollow ring
  col = mix(col, col * 0.55, rim * 0.6);
  if (vSel > 0.5) col = mix(col, vec3(1.0), smoothstep(0.75, 0.85, d));
  gl_FragColor = vec4(col, body * vAlpha);
}`

export class OverlayLayer extends THREE.EventDispatcher {
  constructor({ model, viewer, context, data }) {
    super()
    this.model = model; this.viewer = viewer; this.context = context; this.data = data
    this.group = new THREE.Group(); this.group.name = 'overlays'
    model.root.add(this.group)
    this.lines = {}; this.points = {}; this.labels = { towns: [], mines: [] }
    this.visible = { cma: true, tenures: false, mines: false, basins: false, rivers: false, highways: false, towns: true, mineLabels: false, csg: false, wu: false, reg: false }
    this.pointMode = { csg: 'operator', wu: 'formation', reg: 'category' }
    this.year = 9999
    this.lineMaterials = []
    this._initFillTexture()
    this._buildLines()
    this._buildPoints()
    this._buildLabels()
    this._patchTerrain()
    this.redrawFills()
    const onResize = () => { const w = viewer.container.clientWidth, h = viewer.container.clientHeight; for (const m of this.lineMaterials) m.resolution.set(w, h) }
    new ResizeObserver(onResize).observe(viewer.container); onResize()
  }

  // --- ground sampling -------------------------------------------------------
  groundKm(x, y) {
    const g = this.model.grid, lod = this.model.lod
    const px = x * 1000 + this.model.cx, py = y * 1000 + this.model.cy
    if (g) { const loc = g.locate(px, py); if (loc) { const v = g.sample(lod.dem, loc); if (Number.isFinite(v)) return v / 1000 } }
    return this.context && this.context.dem ? this.context._demAt(px, py) / 1000 : 0
  }

  // --- fills (canvas texture) ------------------------------------------------
  _initFillTexture() {
    const ex = this.model.manifest.extent, cx = this.model.cx, cy = this.model.cy
    const pad = 60
    this.bounds = { x0: (ex[0] - cx) / 1000 - pad, y0: (ex[1] - cy) / 1000 - pad, x1: (ex[2] - cx) / 1000 + pad, y1: (ex[3] - cy) / 1000 + pad }
    const W = Math.min(2560, this.viewer.renderer.capabilities.maxTextureSize), H = Math.round(W * (this.bounds.y1 - this.bounds.y0) / (this.bounds.x1 - this.bounds.x0))
    this.canvas = document.createElement('canvas'); this.canvas.width = W; this.canvas.height = H
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.flipY = false
    this.tex.minFilter = THREE.LinearMipmapLinearFilter; this.tex.anisotropy = Math.min(8, this.viewer.renderer.capabilities.getMaxAnisotropy())
    const sh = this.model.shared
    sh.uOverlay.value = this.tex; sh.uOverlayBounds.value.set(this.bounds.x0, this.bounds.y0, this.bounds.x1, this.bounds.y1)
  }
  _px(x, y) { const b = this.bounds, W = this.canvas.width, H = this.canvas.height; return [(x - b.x0) / (b.x1 - b.x0) * W, (y - b.y0) / (b.y1 - b.y0) * H] }
  _path(ctx, rings) { ctx.beginPath(); for (const poly of rings) for (const ring of poly) { ring.forEach((p, i) => { const [X, Y] = this._px(p[0], p[1]); if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y) }); ctx.closePath() } }
  redrawFills() {
    const ctx = this.canvas.getContext('2d'); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    const d = this.data
    if (this.visible.basins) for (const b of d.basins) { this._path(ctx, b.rings); ctx.fillStyle = b.name === 'Surat Basin' ? 'rgba(25,179,166,0.10)' : b.name === 'Bowen Basin' ? 'rgba(232,163,61,0.10)' : 'rgba(141,153,174,0.08)'; ctx.fill('evenodd') }
    if (this.visible.cma) { this._path(ctx, d.cma.rings); ctx.fillStyle = 'rgba(255,255,255,0.045)'; ctx.fill('evenodd') }
    if (this.visible.tenures) for (const t of d.tenures) { this._path(ctx, t.rings); const c = new THREE.Color(HOLDER_COLORS[t.holder] || '#adb5bd'); ctx.fillStyle = `rgba(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0},0.42)`; ctx.fill('evenodd') }
    if (this.visible.mines) for (const m of d.mines) { this._path(ctx, m.rings); ctx.fillStyle = m.status === 'Operational' ? 'rgba(255,99,71,0.75)' : m.status === 'Proposed' ? 'rgba(255,171,64,0.55)' : 'rgba(200,120,80,0.6)'; ctx.fill('evenodd') }
    this.tex.needsUpdate = true
    const on = this.visible.cma || this.visible.tenures || this.visible.mines || this.visible.basins
    this.model.shared.uOverlayOn.value = on ? 1 : 0
    this.viewer.requestRender()
  }
  _patchTerrain() {
    const mat = this.context && this.context.terrainMat; if (!mat) return
    const sh = this.model.shared
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uOverlay = sh.uOverlay; shader.uniforms.uOverlayOn = sh.uOverlayOn; shader.uniforms.uOverlayBounds = sh.uOverlayBounds
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vWorldXY;`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${OVERLAY_GLSL.vertex}`)
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${OVERLAY_GLSL.uniforms}`).replace('#include <color_fragment>', `#include <color_fragment>\nvec3 base = diffuseColor.rgb; ${OVERLAY_GLSL.apply} diffuseColor.rgb = base;`)
    }
    mat.customProgramCacheKey = () => 'terrain-overlay'
    mat.needsUpdate = true
  }

  // --- lines -----------------------------------------------------------------
  _densify(pts, maxKm = 1.5) {
    const out = []
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (i === 0) { out.push(p); continue }
      const q = pts[i - 1], dx = p[0] - q[0], dy = p[1] - q[1], len = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(len / maxKm))
      for (let s = 1; s <= n; s++) out.push([q[0] + dx * s / n, q[1] + dy * s / n])
    }
    return out
  }
  _segmentsFrom(polylines, lift) {
    const arr = []
    for (const pts of polylines) {
      const d = this._densify(pts)
      for (let i = 0; i + 1 < d.length; i++) {
        const a = d[i], b = d[i + 1]
        arr.push(a[0], a[1], this.groundKm(a[0], a[1]) + lift, b[0], b[1], this.groundKm(b[0], b[1]) + lift)
      }
    }
    return arr
  }
  _addLines(key, polylines, { color, width = 1.5, opacity = 0.8, lift = 0.035, dashed = false }) {
    const geo = new LineSegmentsGeometry(); geo.setPositions(this._segmentsFrom(polylines, lift))
    const mat = new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthWrite: false, dashed, dashSize: 4, gapSize: 3, alphaToCoverage: false })
    const obj = new LineSegments2(geo, mat); obj.computeLineDistances(); obj.name = `lines-${key}`; obj.visible = !!this.visible[key]; obj.renderOrder = 2
    this.group.add(obj); this.lines[key] = obj; this.lineMaterials.push(mat); return obj
  }
  _buildLines() {
    const d = this.data
    const ringsToLines = (items) => items.flatMap(it => it.rings.flatMap(poly => poly))
    this._addLines('cma', ringsToLines([d.cma]), { color: 0xffffff, width: 2.2, opacity: 0.9, lift: 0.05 })
    this._addLines('basins', ringsToLines(d.basins), { color: 0xaab4c8, width: 1.2, opacity: 0.55, dashed: true })
    this._addLines('tenures', ringsToLines(d.tenures), { color: 0xffffff, width: 1.0, opacity: 0.5 })
    this._addLines('mines', ringsToLines(d.mines), { color: 0xffd7b5, width: 1.6, opacity: 0.95, lift: 0.045 })
    this._addLines('rivers', d.rivers.map(r => r.pts), { color: 0x7ec8ff, width: 1.3, opacity: 0.75 })
    this._addLines('highways', d.highways.map(r => r.pts), { color: 0xf5ead6, width: 1.1, opacity: 0.6 })
  }

  // --- points ----------------------------------------------------------------
  _buildPoints() {
    const P = this.data.points
    const mk = (key, n, X, Y) => {
      const pos = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) { pos[i * 3] = X[i]; pos[i * 3 + 1] = Y[i]; pos[i * 3 + 2] = this.groundKm(X[i], Y[i]) + 0.02 }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
      geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n).fill(6), 1))
      geo.setAttribute('aYear', new THREE.BufferAttribute(new Float32Array(n), 1))
      geo.setAttribute('aFlag', new THREE.BufferAttribute(new Float32Array(n), 1))
      geo.computeBoundingSphere()
      const mat = new THREE.ShaderMaterial({ vertexShader: POINT_VERT, fragmentShader: POINT_FRAG, transparent: true, depthWrite: false, depthTest: true,
        uniforms: { uYear: { value: 9999 }, uPixelRatio: { value: this.viewer.dpr }, uScale: { value: 1 }, uShowPlanned: { value: 0 }, uOpacity: { value: 1 }, uSelected: { value: -1 } } })
      const pts = new THREE.Points(geo, mat); pts.name = `points-${key}`; pts.visible = !!this.visible[key]; pts.renderOrder = 3; pts.frustumCulled = false
      this.group.add(pts); this.points[key] = pts
      // spatial index (5 km cells) for picking
      const cell = 5, index = new Map()
      for (let i = 0; i < n; i++) { const kx = Math.floor(X[i] / cell), ky = Math.floor(Y[i] / cell); const kk = kx * 100003 + ky; let a = index.get(kk); if (!a) index.set(kk, a = []); a.push(i) }
      pts.userData.index = { cell, map: index, X, Y }
      return pts
    }
    mk('csg', P.counts.csg, P.csg.x, P.csg.y)
    mk('wu', P.counts.wu, P.wu.x, P.wu.y)
    mk('reg', P.counts.reg, P.reg.x, P.reg.y)
    this.styleCsg('operator'); this.styleWu('formation'); this.styleReg('category')
  }
  _setColors(key, fn, sizeFn, yearFn, flagFn) {
    const pts = this.points[key], g = pts.geometry, n = g.attributes.position.count
    const col = g.attributes.aColor.array, size = g.attributes.aSize.array, yr = g.attributes.aYear.array, fl = g.attributes.aFlag.array
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) { c.set(fn(i)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; size[i] = sizeFn ? sizeFn(i) : 6; yr[i] = yearFn ? yearFn(i) : 0; fl[i] = flagFn ? flagFn(i) : 0 }
    g.attributes.aColor.needsUpdate = true; g.attributes.aSize.needsUpdate = true; g.attributes.aYear.needsUpdate = true; g.attributes.aFlag.needsUpdate = true
    this.viewer.requestRender()
  }
  styleCsg(mode = 'operator') {
    const P = this.data.points.csg; this.pointMode.csg = mode
    const FORM_COL = ['#d6c3a5', '#3b4a6b', '#6c757d', '#2fc3ef', '#b4a3d8', '#7fb069']
    const colour = mode === 'basin' ? (i => BASIN_COLORS[P.basin[i]]) : mode === 'formation' ? (i => FORM_COL[P.form[i]] || '#8d99ae') : (i => OP_COLORS[P.op[i]] || '#8d99ae')
    this._setColors('csg', colour, i => P.planned[i] ? 5 : 5.5, i => P.first[i] || 1995, i => P.planned[i])
  }
  styleWu(mode = 'formation') {
    const P = this.data.points.wu, forms = this.data.lookups.wuFormations; this.pointMode.wu = mode
    const palette = ['#f2d335', '#2bb5b4', '#f2d335', '#e9d96b', '#d6c3a5', '#d6c3a5', '#8ea24d', '#6c7cb5', '#a7b5b7', '#e8a33d', '#f2d335', '#6f4a39', '#3f7f4f', '#d6c3a5', '#d4893a', '#e6b04a', '#d9546b', '#e1a8d2', '#f2d335', '#d6c3a5', '#2fc3ef', '#d94fa3', '#8dc63f', '#5b8a52', '#8d99ae']
    const colour = mode === 'volume' ? (i => P.ml[i] > 1000 ? '#ff6b6b' : P.ml[i] > 100 ? '#ffb703' : '#74c69d') : (i => palette[P.form[i]] || '#8d99ae')
    this._setColors('wu', colour, i => Math.min(14, 3.5 + Math.sqrt(Math.max(0, P.ml[i])) * 0.12), null, null)
  }
  styleReg(mode = 'category') {
    const P = this.data.points.reg; this.pointMode.reg = mode
    const colour = mode === 'purpose' ? (i => PURPOSE_COLORS[P.purpose[i]] || '#adb5bd') : (i => CAT_COLORS[P.cat[i]] || '#7b8794')
    this._setColors('reg', colour, i => P.cat[i] === 0 ? 3.2 : 7.5, null, null)
  }
  /** Show only affected bores (IAA/LAA) or all. */
  setRegFilter(onlyAffected) {
    const P = this.data.points.reg, g = this.points.reg.geometry, size = g.attributes.aSize.array
    for (let i = 0; i < size.length; i++) size[i] = onlyAffected ? (P.cat[i] === 0 ? 0 : 7.5) : (P.cat[i] === 0 ? 3.2 : 7.5)
    g.attributes.aSize.needsUpdate = true; this.viewer.requestRender()
  }

  // --- labels ----------------------------------------------------------------
  _buildLabels() {
    for (const t of this.data.towns) {
      const el = document.createElement('div'); el.className = `town-label ogia${(t.pop || 0) > 5000 ? ' major' : ''}`; el.textContent = t.name
      const o = new CSS2DObject(el); o.position.set(t.x, t.y, this.groundKm(t.x, t.y) + 0.08); o.visible = this.visible.towns; this.group.add(o); this.labels.towns.push(o)
    }
    for (const m of this.data.mineLabels) {
      const el = document.createElement('div'); el.className = 'mine-label'; el.textContent = m.name
      const o = new CSS2DObject(el); o.position.set(m.x, m.y, this.groundKm(m.x, m.y) + 0.1); o.visible = false; this.group.add(o); this.labels.mines.push(o)
    }
  }

  // --- state -----------------------------------------------------------------
  set(key, on) {
    if (this.visible[key] === on) return
    this.visible[key] = on
    if (this.lines[key]) this.lines[key].visible = on
    if (this.points[key]) this.points[key].visible = on
    if (key === 'towns') for (const o of this.labels.towns) o.visible = on
    if (key === 'mineLabels') for (const o of this.labels.mines) o.visible = on
    if (['cma', 'tenures', 'mines', 'basins'].includes(key)) this.redrawFills()
    this.dispatchEvent({ type: 'change', key, on }); this.viewer.requestRender()
  }
  setMany(obj) { for (const [k, v] of Object.entries(obj)) this.set(k, v) }
  setYear(y) { this.year = y; for (const p of Object.values(this.points)) p.material.uniforms.uYear.value = y; this.viewer.requestRender() }
  setShowPlanned(on) { this.points.csg.material.uniforms.uShowPlanned.value = on ? 1 : 0; this.viewer.requestRender() }
  setPointOpacity(key, a) { this.points[key].material.uniforms.uOpacity.value = a; this.viewer.requestRender() }
  setPointScale(s) { for (const p of Object.values(this.points)) p.material.uniforms.uScale.value = s; this.viewer.requestRender() }
  setSelected(key, i) { for (const [k, p] of Object.entries(this.points)) p.material.uniforms.uSelected.value = k === key ? i : -1; this.viewer.requestRender() }
  /** Reposition everything after a LOD swap (ground heights may change slightly). */
  refreshHeights() {
    for (const p of Object.values(this.points)) { const pos = p.geometry.attributes.position; const { X, Y } = p.userData.index; for (let i = 0; i < pos.count; i++) pos.setZ(i, this.groundKm(X[i], Y[i]) + 0.02); pos.needsUpdate = true }
  }

  /** Nearest visible point of a layer to a ground location (scene km) within radius km. */
  nearest(key, x, y, radiusKm) {
    const pts = this.points[key]; if (!pts || !pts.visible) return null
    const { cell, map, X, Y } = pts.userData.index, g = pts.geometry, size = g.attributes.aSize.array, yr = g.attributes.aYear.array, fl = g.attributes.aFlag.array
    const showPlanned = pts.material.uniforms.uShowPlanned.value > 0.5
    const r = Math.ceil(radiusKm / cell); const kx = Math.floor(x / cell), ky = Math.floor(y / cell)
    let best = -1, bd = radiusKm * radiusKm
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      const a = map.get((kx + dx) * 100003 + (ky + dy)); if (!a) continue
      for (const i of a) {
        if (size[i] <= 0 || yr[i] > this.year || (fl[i] > 0.5 && !showPlanned)) continue
        const d2 = (X[i] - x) ** 2 + (Y[i] - y) ** 2; if (d2 < bd) { bd = d2; best = i }
      }
    }
    return best >= 0 ? { index: best, dist: Math.sqrt(bd) } : null
  }
}
