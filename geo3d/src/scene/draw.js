// Draw on the ground: the fence tool's vertex interaction, generalised so the LiDAR transect, the heat map area, the
// water statistics polygon and a single point all use one path. Click to add a vertex, double click or Enter to finish,
// Esc to cancel; a crosshair cursor and one hint line while armed; a draped preview line (or a fill for an area).
// Vertices are scene km on the ground (the surface footprint, the terrain or the model's land surface).
import * as THREE from 'three'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'

export const DRAW_HINT = 'Click to place points · double-click to finish · Esc to cancel'
const LIFT = 0.05   // km above the ground, before vertical exaggeration

export class GroundDraw extends THREE.EventDispatcher {
  /**
   * @param viewer    the Viewer (canvas, container, requestRender)
   * @param ground    (clientX, clientY) => { x, y } scene km of the ground under the pointer, or null
   * @param groundZ   (x, y) => ground height in km at a scene point (unexaggerated), for the preview
   * @param parent    the Object3D the preview joins (the overlays group under the model root, so z is in km)
   * @param setHint   (text) => void, the status line (empty string clears it)
   */
  constructor({ viewer, ground, groundZ, parent, setHint }) {
    super()
    this.viewer = viewer; this.ground = ground; this.groundZ = groundZ; this.parent = parent
    this.setHint = setHint || (() => {})
    this.mode = null; this.points = []; this.opts = {}
    this.group = new THREE.Group(); this.group.name = 'ground-draw'; this.group.visible = false
    parent.add(this.group)
    this.lineMat = new LineMaterial({ color: 0xffd166, linewidth: 2.2, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false })
    const fit = () => this.lineMat.resolution.set(viewer.container.clientWidth || 1, viewer.container.clientHeight || 1)
    fit(); if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(viewer.container)
    this.line = new LineSegments2(new LineSegmentsGeometry(), this.lineMat); this.line.renderOrder = 8; this.line.visible = false
    this.fillMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.16, depthWrite: false, depthTest: false, side: THREE.DoubleSide })
    this.fill = new THREE.Mesh(new THREE.BufferGeometry(), this.fillMat); this.fill.renderOrder = 7; this.fill.visible = false
    this.dots = new THREE.Group(); this.dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.95 })
    this.group.add(this.line, this.fill, this.dots)
    this._down = null
    this._onDown = (e) => { if (this.mode && e.button === 0) this._down = { x: e.clientX, y: e.clientY, t: performance.now() } }
    this._onUp = (e) => {
      if (!this.mode || !this._down) return
      const moved = Math.hypot(e.clientX - this._down.x, e.clientY - this._down.y), dt = performance.now() - this._down.t; this._down = null
      if (moved > 6 || dt > 600) return
      const p = this.ground(e.clientX, e.clientY); if (!p) return
      this.add(p.x, p.y)
    }
    this._onDbl = (e) => { if (this.mode) { e.preventDefault(); this.finish() } }
    this._onKey = (e) => {
      if (!this.mode || e.target.matches('input, textarea, select')) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.cancel() }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); this.finish() }
    }
  }

  get active() { return !!this.mode }

  /**
   * Arm the tool. mode: 'line' (polyline), 'polygon' (closed area), 'rect' (two corners), 'point' (one click).
   * onChange(points) after every vertex, onDone(points) when finished (also for the automatic finish of rect and point),
   * onCancel() on Esc. `keep` leaves the preview on the ground after the finish (areas keep it by default).
   */
  start(mode, { onChange, onDone, onCancel, hint = DRAW_HINT, color, keep } = {}) {
    if (this.mode) this.stop()
    this.mode = mode; this.points = []
    this.opts = { onChange, onDone, onCancel, keep: keep ?? (mode === 'polygon' || mode === 'rect') }
    const c = color !== undefined ? new THREE.Color(color) : new THREE.Color(0xffd166)
    this.lineMat.color.copy(c); this.fillMat.color.copy(c)
    this._clearPreview(); this.group.visible = true
    const canvas = this.viewer.canvas
    canvas.addEventListener('pointerdown', this._onDown); canvas.addEventListener('pointerup', this._onUp); canvas.addEventListener('dblclick', this._onDbl)
    addEventListener('keydown', this._onKey, true)
    canvas.classList.add('draw-cursor')
    this.setHint(mode === 'point' ? 'Click to place the point · Esc to cancel' : mode === 'rect' ? 'Click two corners · Esc to cancel' : hint)
    this.dispatchEvent({ type: 'start', mode })
  }

  /** Add a vertex (scene km). Rect and point finish themselves. */
  add(x, y) {
    if (!this.mode) return
    this.points.push({ x, y })
    if (this.mode === 'rect' && this.points.length === 2) { this._updatePreview(); this.finish(); return }
    if (this.mode === 'point') { this._updatePreview(); this.finish(); return }
    this._updatePreview()
    if (this.opts.onChange) this.opts.onChange(this.points.slice())
    this.dispatchEvent({ type: 'change', points: this.points.slice() })
  }

  /** Double click, Enter, or the automatic end of a rect or point. */
  finish() {
    if (!this.mode) return
    const pts = this.points
    // a double click adds its second click as a vertex on top of the first: drop that duplicate
    if (pts.length >= 2) { const a = pts[pts.length - 1], b = pts[pts.length - 2]; if (Math.hypot(a.x - b.x, a.y - b.y) < 0.05) pts.pop() }
    const need = this.mode === 'polygon' ? 3 : this.mode === 'line' ? 2 : this.mode === 'rect' ? 2 : 1
    if (pts.length < need) { this.cancel(); return }
    const result = this.mode === 'rect' ? rectPoints(pts[0], pts[1]) : pts.slice()
    const keep = this.opts.keep, onDone = this.opts.onDone, mode = this.mode
    this._updatePreview(result)
    this._disarm()
    if (!keep) this._clearPreview()
    if (onDone) onDone(result)
    this.dispatchEvent({ type: 'done', mode, points: result })
  }

  cancel() {
    if (!this.mode) return
    const onCancel = this.opts.onCancel
    this._disarm(); this._clearPreview()
    if (onCancel) onCancel()
    this.dispatchEvent({ type: 'cancel' })
  }

  /** Disarm and remove any preview. */
  stop() { if (this.mode) this._disarm(); this._clearPreview() }
  /** Remove a kept preview (the finished area) without changing the armed state. */
  clear() { this._clearPreview() }

  _disarm() {
    const canvas = this.viewer.canvas
    canvas.removeEventListener('pointerdown', this._onDown); canvas.removeEventListener('pointerup', this._onUp); canvas.removeEventListener('dblclick', this._onDbl)
    removeEventListener('keydown', this._onKey, true)
    canvas.classList.remove('draw-cursor')
    this.setHint(''); this.mode = null; this._down = null
  }

  _clearPreview() {
    this.line.visible = false; this.fill.visible = false
    for (const d of [...this.dots.children]) { this.dots.remove(d); d.geometry.dispose() }
    this.group.visible = false; this.viewer.requestRender()
  }

  _z(x, y) { return this.groundZ(x, y) + LIFT }
  /** Draped segment list between consecutive vertices (closed for areas), densified so the line follows the ground. */
  _segments(pts, closed) {
    const arr = [], n = pts.length
    const step = (a, b) => {
      const len = Math.hypot(b.x - a.x, b.y - a.y), k = Math.max(1, Math.ceil(len / 1.5))
      for (let s = 0; s < k; s++) {
        const x0 = a.x + (b.x - a.x) * s / k, y0 = a.y + (b.y - a.y) * s / k, x1 = a.x + (b.x - a.x) * (s + 1) / k, y1 = a.y + (b.y - a.y) * (s + 1) / k
        arr.push(x0, y0, this._z(x0, y0), x1, y1, this._z(x1, y1))
      }
    }
    for (let i = 0; i + 1 < n; i++) step(pts[i], pts[i + 1])
    if (closed && n >= 3) step(pts[n - 1], pts[0])
    return arr
  }
  _updatePreview(pts = this.points) {
    const closed = this.mode === 'polygon' || this.mode === 'rect'
    const shown = this.mode === 'rect' && pts.length === 2 ? rectPoints(pts[0], pts[1]) : pts
    this.group.visible = true
    // vertex dots: small discs on the ground, sized for the camera distance so they read at any zoom
    for (const d of [...this.dots.children]) { this.dots.remove(d); d.geometry.dispose() }
    const cam = this.viewer.camera
    for (const p of shown) {
      const z = this._z(p.x, p.y)
      const dist = cam.position.distanceTo(new THREE.Vector3(p.x, p.y, z * this.parent.getWorldScale(new THREE.Vector3()).z))
      const r = Math.max(0.02, dist * 0.004)   // 40 m across at the least, so a 1 km transect keeps its vertices in proportion
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 20), this.dotMat); m.position.set(p.x, p.y, z); m.renderOrder = 9
      this.dots.add(m)
    }
    const segs = this._segments(shown, closed)
    if (segs.length) {
      this.line.geometry.dispose(); const g = new LineSegmentsGeometry(); g.setPositions(segs); this.line.geometry = g; this.line.computeLineDistances(); this.line.visible = true
    } else this.line.visible = false
    if (closed && shown.length >= 3) {
      const shape = new THREE.Shape(shown.map(p => new THREE.Vector2(p.x, p.y)))
      const g = new THREE.ShapeGeometry(shape)
      const z = shown.reduce((s, p) => s + this._z(p.x, p.y), 0) / shown.length
      g.translate(0, 0, z)
      this.fill.geometry.dispose(); this.fill.geometry = g; this.fill.visible = true
    } else this.fill.visible = false
    this.viewer.requestRender()
  }
}

/** The four corners of the axis aligned rectangle spanned by two points (scene km), anticlockwise. */
export function rectPoints(a, b) {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y)
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]
}
