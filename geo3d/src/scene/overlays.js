// OGIA data overlays on the 3D scene: draped fills (canvas texture painted on the land surface and the
// surface footprint), crisp draped lines (fat lines), point sprites for wells and bores with a time-lapse year,
// instanced columns to depth (columns.js) that any point set can switch to, nearest-point, column and polygon picking.
import * as THREE from 'three'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { OVERLAY_GLSL, LIDAR_GLSL, LIDAR_UNIFORM_KEYS } from './material.js'
import { Columns, ALL_YEARS } from './columns.js'
import { HOLDER_COLORS, OP_COLORS, BASIN_COLORS, CAT_COLORS, PURPOSE_COLORS, CSG_FORM_COLORS, WU_FORM_COLORS, WU_VOLUME_COLORS, STOPPED_COLOR, colourOf, csgColourFn, wuColourFn, regColourFn } from './palette.js'

export { HOLDER_COLORS, OP_COLORS, BASIN_COLORS, CAT_COLORS, PURPOSE_COLORS, CSG_FORM_COLORS, WU_FORM_COLORS, WU_VOLUME_COLORS, STOPPED_COLOR, colourOf, csgColourFn, wuColourFn, regColourFn, ALL_YEARS }

const POINT_KEYS = ['csg', 'wu', 'reg']
const POLYGON_KINDS = ['mines', 'tenures', 'basins', 'cma']   // top most first (the fill draw order reversed)

const POINT_VERT = `
attribute vec3 aColor; attribute float aSize; attribute float aYear; attribute float aLast; attribute float aFlag;
uniform float uYear; uniform float uPixelRatio; uniform float uScale; uniform float uShowPlanned; uniform float uOpacity; uniform float uSelected; uniform vec3 uStopped;
varying vec3 vColor; varying float vAlpha; varying float vFlag; varying float vSel;
void main() {
  vColor = aColor; vFlag = aFlag;
  // a well that stopped producing before the year shown draws in a muted grey (2025 is a partial year, so 2024 still counts as current)
  if (uYear < 9000.0 && aLast > 0.5 && aLast < min(uYear, 2024.0)) vColor = uStopped;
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

/** Even-odd point in polygon over the rings of one polygon part (flat [x0, y0, x1, y1, ...] arrays). */
function insideRings(rings, x, y) {
  let inside = false
  for (const r of rings) {
    for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
      const xi = r[i * 2], yi = r[i * 2 + 1], xj = r[j * 2], yj = r[j * 2 + 1]
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside
    }
  }
  return inside
}

export class OverlayLayer extends THREE.EventDispatcher {
  constructor({ model, viewer, context, data }) {
    super()
    this.model = model; this.viewer = viewer; this.context = context; this.data = data
    this.group = new THREE.Group(); this.group.name = 'overlays'
    model.root.add(this.group)
    this.lines = {}; this.points = {}; this.labels = { towns: [], mines: [] }
    this.visible = { cma: true, tenures: false, mines: false, basins: false, rivers: false, highways: false, towns: true, mineLabels: false, csg: false, wu: false, reg: false }
    this.d3 = { csg: false, wu: false, reg: false }            // sets drawn as columns instead of sprites
    this.pointMode = { csg: 'operator', wu: 'formation', reg: 'category' }
    this.colourFns = {}
    this.year = ALL_YEARS; this.showPlanned = false; this.regAffectedOnly = true
    this.lineMaterials = []
    this._initFillTexture()
    this._buildLines()
    this._buildPoints()
    this.columns = new Columns({ model, viewer, overlay: this, data, castShadow: viewer.renderer.shadowMap.enabled })
    this.group.add(this.columns.group)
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
  /** One shader patch for every surface material (context terrain and the model footprint) so the fills look identical on both. */
  _patchTerrain() {
    const mats = this.context ? (this.context.surfaceMaterials ? this.context.surfaceMaterials() : [this.context.terrainMat]) : []
    const sh = this.model.shared
    for (const mat of mats) {
      if (!mat) continue
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uOverlay = sh.uOverlay; shader.uniforms.uOverlayOn = sh.uOverlayOn; shader.uniforms.uOverlayBounds = sh.uOverlayBounds
        for (const k of LIDAR_UNIFORM_KEYS) if (sh[k]) shader.uniforms[k] = sh[k]   // the LiDAR drape (scene/lidar.js) shares the same patch
        shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vWorldXY;`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${OVERLAY_GLSL.vertex}`)
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${OVERLAY_GLSL.uniforms}\n${LIDAR_GLSL.uniforms}`).replace('#include <color_fragment>', `#include <color_fragment>\nvec3 base = diffuseColor.rgb; ${LIDAR_GLSL.apply} ${OVERLAY_GLSL.apply} diffuseColor.rgb = base;`)
      }
      mat.customProgramCacheKey = () => 'terrain-overlay'
      mat.needsUpdate = true
    }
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
    const stopped = colourOf(STOPPED_COLOR)
    const mk = (key, n, X, Y) => {
      const pos = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) { pos[i * 3] = X[i]; pos[i * 3 + 1] = Y[i]; pos[i * 3 + 2] = this.groundKm(X[i], Y[i]) + 0.02 }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
      geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n).fill(6), 1))
      geo.setAttribute('aYear', new THREE.BufferAttribute(new Float32Array(n), 1))
      geo.setAttribute('aLast', new THREE.BufferAttribute(new Float32Array(n), 1))
      geo.setAttribute('aFlag', new THREE.BufferAttribute(new Float32Array(n), 1))
      geo.computeBoundingSphere()
      const mat = new THREE.ShaderMaterial({ vertexShader: POINT_VERT, fragmentShader: POINT_FRAG, transparent: true, depthWrite: false, depthTest: true,
        uniforms: { uYear: { value: ALL_YEARS }, uPixelRatio: { value: this.viewer.dpr }, uScale: { value: 1 }, uShowPlanned: { value: 0 }, uOpacity: { value: 1 }, uSelected: { value: -1 }, uStopped: { value: new THREE.Vector3(stopped.r, stopped.g, stopped.b) } } })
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
  _setColors(key, fn, sizeFn, yearFn, flagFn, lastFn) {
    const pts = this.points[key], g = pts.geometry, n = g.attributes.position.count
    const col = g.attributes.aColor.array, size = g.attributes.aSize.array, yr = g.attributes.aYear.array, fl = g.attributes.aFlag.array, la = g.attributes.aLast.array
    for (let i = 0; i < n; i++) { const c = fn(i); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; size[i] = sizeFn ? sizeFn(i) : 6; yr[i] = yearFn ? yearFn(i) : 0; fl[i] = flagFn ? flagFn(i) : 0; la[i] = lastFn ? lastFn(i) : 0 }
    for (const a of ['aColor', 'aSize', 'aYear', 'aFlag', 'aLast']) g.attributes[a].needsUpdate = true
    this.viewer.requestRender()
  }
  /** Colour function (index -> THREE.Color) of a point set under its current style; shared by sprites and columns. */
  colourFn(key) { return this.colourFns[key] }
  styleCsg(mode = 'operator') {
    const P = this.data.points.csg; this.pointMode.csg = mode
    const fn = this.colourFns.csg = csgColourFn(P, mode)
    this._setColors('csg', fn, i => P.planned[i] ? 5 : 5.5, i => P.first[i] || 1995, i => P.planned[i], i => P.planned[i] ? 0 : P.last[i])
    this.columns && this.columns.restyle('csg')
  }
  styleWu(mode = 'formation') {
    const P = this.data.points.wu; this.pointMode.wu = mode
    const fn = this.colourFns.wu = wuColourFn(P, mode)
    this._setColors('wu', fn, i => Math.min(14, 3.5 + Math.sqrt(Math.max(0, P.ml[i])) * 0.12), null, null, null)
    this.columns && this.columns.restyle('wu')
  }
  styleReg(mode = 'category') {
    const P = this.data.points.reg; this.pointMode.reg = mode
    const fn = this.colourFns.reg = regColourFn(P, mode)
    this._setColors('reg', fn, i => P.cat[i] === 0 ? (this.regAffectedOnly ? 0 : 3.2) : 7.5, null, null, null)
    this.columns && this.columns.restyle('reg')
  }
  /** Show only affected bores (IAA/LAA) or all. */
  setRegFilter(onlyAffected) {
    this.regAffectedOnly = !!onlyAffected
    const P = this.data.points.reg, g = this.points.reg.geometry, size = g.attributes.aSize.array
    for (let i = 0; i < size.length; i++) size[i] = onlyAffected ? (P.cat[i] === 0 ? 0 : 7.5) : (P.cat[i] === 0 ? 3.2 : 7.5)
    g.attributes.aSize.needsUpdate = true
    this.columns.setRegFilter(this.regAffectedOnly)
    this.viewer.requestRender()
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
    on = !!on
    if (this.visible[key] === on) return
    this.visible[key] = on
    if (this.lines[key]) this.lines[key].visible = on
    if (this.points[key]) this._applyPointVisibility(key)
    if (key === 'towns') for (const o of this.labels.towns) o.visible = on
    if (key === 'mineLabels') for (const o of this.labels.mines) o.visible = on
    if (['cma', 'tenures', 'mines', 'basins'].includes(key)) this.redrawFills()
    this.dispatchEvent({ type: 'change', key, on }); this.viewer.requestRender()
  }
  setMany(obj) { for (const [k, v] of Object.entries(obj)) this.set(k, v) }
  _applyPointVisibility(key) {
    const on = this.visible[key], d3 = this.d3[key]
    this.points[key].visible = on && !d3
    this.columns.setVisible(key, on && d3)
  }
  /** Draw a point set (csg | wu | reg) as columns to depth instead of sprites. */
  set3D(key, on) {
    on = !!on
    if (!this.points[key] || this.d3[key] === on) return
    this.d3[key] = on
    this._applyPointVisibility(key)
    this.dispatchEvent({ type: 'change3d', key, on }); this.viewer.requestRender()
  }
  is3D(key) { return !!this.d3[key] }
  /** True when at least one visible point set is drawn as columns. */
  any3D() { return POINT_KEYS.some(k => this.d3[k] && this.visible[k]) }
  /** True when a polygon layer (mines, tenures, basins, CMA) is on, so hover and click can test polygons. */
  anyPolygonOn() { return POLYGON_KINDS.some(k => this.visible[k]) }
  /** Timeline year 1995..2060, ALL_YEARS (9999) for everything; drives sprites and columns together. */
  setYear(y) { this.year = y; for (const p of Object.values(this.points)) p.material.uniforms.uYear.value = y; this.columns.setYear(y); this.viewer.requestRender() }
  setShowPlanned(on) { this.showPlanned = !!on; this.points.csg.material.uniforms.uShowPlanned.value = on ? 1 : 0; this.columns.setShowPlanned(this.showPlanned); this.viewer.requestRender() }
  /** Register bores appear only once drilled when the timeline is on a year (tiny option, default off). */
  setRegByDrilled(on) { this.columns.setRegByDrilled(on) }
  setPointOpacity(key, a) { this.points[key].material.uniforms.uOpacity.value = a; this.viewer.requestRender() }
  setPointScale(s) { for (const p of Object.values(this.points)) p.material.uniforms.uScale.value = s; this.viewer.requestRender() }
  setSelected(key, i) { for (const [k, p] of Object.entries(this.points)) p.material.uniforms.uSelected.value = k === key ? i : -1; this.columns.setSelected(key, i); this.viewer.requestRender() }
  /** Base column radius in metres (Explore "Well size", 40 to 400). */
  setWellSize(metres) { this.columns.setBaseRadius(metres / 1000) }
  get wellSize() { return Math.round(this.columns.baseRadiusKm * 1000) }
  /** CSG columns scale with the square root of the water produced in the year shown (mean of 2022 to 2024 for all years). */
  setSizeByVolume(on) { this.columns.setSizeByVolume(on) }
  get sizeByVolume() { return this.columns.sizeByVolume }
  /** Drawn depth of a bore and its provenance for the popups: { depthM, mode: 'data' | 'model' | 'fallback', inlet }. */
  depthInfo(key, i) { return this.columns.depthInfo(key, i) }
  /** Reposition everything after a LOD swap (ground heights may change slightly; column heights are recomputed). */
  refreshHeights() {
    for (const p of Object.values(this.points)) { const pos = p.geometry.attributes.position; const { X, Y } = p.userData.index; for (let i = 0; i < pos.count; i++) pos.setZ(i, this.groundKm(X[i], Y[i]) + 0.02); pos.needsUpdate = true }
    this.columns.refreshHeights()
    this.viewer.requestRender()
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
  /** Nearest visible column along a world ray (sets drawn in 3D only): { key, index, distance, point } or null. */
  pick(raycaster, tolKm = 0) { return this.columns.pick(raycaster, tolKm) }

  // --- polygons --------------------------------------------------------------
  _buildPolygonIndex() {
    const flat = (ring) => { const a = new Float64Array(ring.length * 2); for (let i = 0; i < ring.length; i++) { a[i * 2] = ring[i][0]; a[i * 2 + 1] = ring[i][1] } return a }
    const bboxOf = (rings) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const r of rings) for (let i = 0; i < r.length; i += 2) { const x = r[i], y = r[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y } return [x0, y0, x1, y1] }
    const prep = (items) => items.map(it => {
      const parts = it.rings.map(poly => { const rings = poly.map(flat); return { rings, bbox: bboxOf(rings) } })
      const bbox = parts.length ? [Math.min(...parts.map(p => p.bbox[0])), Math.min(...parts.map(p => p.bbox[1])), Math.max(...parts.map(p => p.bbox[2])), Math.max(...parts.map(p => p.bbox[3]))] : [1, 1, 0, 0]
      return { parts, bbox }
    })
    const d = this.data
    this._polys = { mines: prep(d.mines), tenures: prep(d.tenures), basins: prep(d.basins), cma: prep([d.cma]) }
  }
  /**
   * Top most polygon under a ground location (scene km): { kind: 'mines' | 'tenures' | 'basins' | 'cma', index } or null.
   * Only layers that are on are tested unless visibleOnly is false.
   */
  polygonAt(x, y, { visibleOnly = true, kinds = POLYGON_KINDS } = {}) {
    if (!this._polys) this._buildPolygonIndex()
    for (const kind of kinds) {
      if (visibleOnly && !this.visible[kind]) continue
      const feats = this._polys[kind]
      for (let f = 0; f < feats.length; f++) {
        const F = feats[f], b = F.bbox
        if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue
        for (const part of F.parts) { const pb = part.bbox; if (x < pb[0] || x > pb[2] || y < pb[1] || y > pb[3]) continue; if (insideRings(part.rings, x, y)) return { kind, index: f } }
      }
    }
    return null
  }
}
