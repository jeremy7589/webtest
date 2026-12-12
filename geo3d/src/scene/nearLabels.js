// Labels near the camera and the zoom pill (D14.3): the water explorer's zoomed in callouts. When the camera target is
// under 35 km away (the explorer's 1:90,000) and the CSG wells or the water supply bores are on, the points within 9 km
// of the target carry a CSS2D label, the well name (BORE_NAME) or "RN: n", white with a dark halo on a short leader,
// nearest first and at most 250. The set is rebuilt when the target moves more than 3 km or the state flips. The pill
// at the bottom left of the Explore view says how wide the view is and whether labels show; the story hides both.
import * as THREE from 'three'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'

export const LABEL_DIST_KM = 35     // camera to target distance under which labels show (the explorer's scale < 90,000)
export const LABEL_RADIUS_KM = 9    // around the camera target (the explorer's 9,000 m query)
export const LABEL_CAP = 250
export const LABEL_MOVE_KM = 3      // rebuild once the target has moved this far
const fmt1 = (v) => v.toLocaleString('en-AU', { maximumFractionDigits: 1, minimumFractionDigits: 1 })

export class NearLabels extends THREE.EventDispatcher {
  /**
   * @param overlays the OverlayLayer (point sets, spatial index, ground heights)
   * @param viewer   the Viewer (camera, controls)
   * @param pill     the #zoom-pill element (optional)
   */
  constructor({ overlays, viewer, pill, obstacles }) {
    super()
    this.ov = overlays; this.viewer = viewer; this.pill = pill || null
    this.obstacles = obstacles || null   // () => [DOMRect]: the chrome (panels, bars) a label must not show through
    this.group = new THREE.Group(); this.group.name = 'near-labels'; overlays.group.add(this.group)
    this.pool = []; this.enabled = false; this.last = null; this.count = 0; this.zoomed = false; this._v = new THREE.Vector3(); this._p = new THREE.Vector3(); this._t = 0
    let at = 0
    const onMove = () => {
      const now = performance.now()
      if (now - at < 150) { if (!this._t) this._t = setTimeout(() => { this._t = 0; this.update() }, 160); return }
      at = now; this.update()
    }
    viewer.controls.addEventListener('update', onMove)
    viewer.controls.addEventListener('rest', () => this.update())
    overlays.addEventListener('change', () => this.update(true))
    overlays.addEventListener('change3d', () => this.update(true))
  }

  /** Explore shows the labels and the pill; the story hides both. */
  setEnabled(on) { this.enabled = !!on; this.update(true) }
  /** The sets that carry labels (on, in the order the pill names them). */
  sets() { return ['csg', 'wu'].filter(k => this.ov.visible[k]) }
  /** Width of the view across the screen centre in km (camera distance, field of view and aspect). */
  viewWidthKm() {
    const v = this.viewer, d = v.controls.distance
    return 2 * d * Math.tan(THREE.MathUtils.degToRad(v.camera.fov / 2)) * (v.container.clientWidth / Math.max(1, v.container.clientHeight))
  }

  /** Re-evaluate: the pill always, the labels when the target moved 3 km or the state (sets, zoom, year, planned) changed. */
  update(force = false) {
    const sets = this.enabled ? this.sets() : []
    const ctl = this.viewer.controls, tgt = ctl.getTarget(this._v), zoomed = ctl.distance < LABEL_DIST_KM
    const key = `${sets.join('.')}|${zoomed}|${this.ov.year}|${this.ov.showPlanned}|${this.cap()}`
    this._pill(sets, zoomed)
    if (!force && this.last && this.last.key === key && Math.hypot(tgt.x - this.last.x, tgt.y - this.last.y) < LABEL_MOVE_KM) { this.clip(); return }
    this.last = { key, x: tgt.x, y: tgt.y }; this.zoomed = zoomed
    this._place(zoomed && sets.length ? this._candidates(sets, tgt.x, tgt.y) : [])
  }
  /** The label cap for the view: 250 up to a 10 km wide view, fewer as the view widens (40 from about 25 km), so a wide view is not papered with pills. */
  cap() { const w = this.viewWidthKm(); return w <= 10 ? LABEL_CAP : Math.max(40, Math.round(LABEL_CAP * (10 / w) ** 2)) }
  /** Labels whose screen position falls under a panel, the top bar or the HUD get the class under (hidden), so none shows through the glass. */
  clip() {
    if (!this.count) return
    const rects = this.obstacles ? this.obstacles() : []
    const cam = this.viewer.camera, box = this.viewer.container.getBoundingClientRect()
    cam.updateMatrixWorld()
    for (let k = 0; k < this.count; k++) {
      const o = this.pool[k]; if (!o.visible) continue
      const v = o.getWorldPosition(this._p).project(cam)
      const sx = box.left + (v.x + 1) / 2 * box.width, sy = box.top + (1 - v.y) / 2 * box.height
      let under = false
      for (const r of rects) if (sx >= r.left && sx <= r.right && sy >= r.top && sy <= r.bottom) { under = true; break }
      o.element.classList.toggle('under', under)
    }
  }
  /** Visible points of the sets within 9 km of (x, y), nearest first, capped. */
  _candidates(sets, x, y) {
    const out = [], r2 = LABEL_RADIUS_KM * LABEL_RADIUS_KM, year = this.ov.year, showPlanned = this.ov.showPlanned
    for (const key of sets) {
      const pts = this.ov.points[key]; if (!pts) continue
      const { cell, map, X, Y } = pts.userData.index, g = pts.geometry, size = g.attributes.aSize.array, yr = g.attributes.aYear.array, fl = g.attributes.aFlag.array
      const r = Math.ceil(LABEL_RADIUS_KM / cell), kx = Math.floor(x / cell), ky = Math.floor(y / cell)
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        const a = map.get((kx + dx) * 100003 + (ky + dy)); if (!a) continue
        for (const i of a) {
          if (size[i] <= 0 || yr[i] > year || (fl[i] > 0.5 && !showPlanned)) continue
          const d2 = (X[i] - x) ** 2 + (Y[i] - y) ** 2; if (d2 <= r2) out.push({ key, i, d2 })
        }
      }
    }
    out.sort((a, b) => a.d2 - b.d2)
    const cap = this.cap()
    return out.length > cap ? out.slice(0, cap) : out
  }
  _place(list) {
    const P = this.ov.data.points
    // deconfliction, as the explorer's labeler drops colliding labels: nearest first, a label whose box (text width, the
    // 18 px band above its leader) would overlap one already placed is left out of this rebuild
    const cam = this.viewer.camera, cw = this.viewer.container.clientWidth, ch = this.viewer.container.clientHeight
    cam.updateMatrixWorld(); this.group.updateWorldMatrix(true, false)
    const boxes = [], keep = []
    for (const c of list) {
      const S = P[c.key], z = this.ov.groundKm(S.x[c.i], S.y[c.i]) + 0.03
      const text = c.key === 'csg' ? ((S.name && S.name(c.i)) || `Well ${c.i + 1}`) : `RN: ${S.rn[c.i]}`
      const v = this.group.localToWorld(this._p.set(S.x[c.i], S.y[c.i], z)).project(cam)
      if (v.z < 1) {   // in front of the camera: it has a box to keep clear
        const sx = (v.x + 1) / 2 * cw, sy = (1 - v.y) / 2 * ch, w = text.length * 7.5 + 8
        const box = { l: sx - w / 2, r: sx + w / 2, t: sy - 40, b: sy - 22 }
        let hit = false
        for (const o of boxes) if (box.l < o.r && box.r > o.l && box.t < o.b && box.b > o.t) { hit = true; break }
        if (hit) continue
        boxes.push(box)
      }
      keep.push({ c, text, z })
    }
    while (this.pool.length < keep.length) {
      const el = document.createElement('div'); el.className = 'near-label'; el.innerHTML = '<span></span>'
      const o = new CSS2DObject(el); o.visible = false; this.group.add(o); this.pool.push(o)
    }
    keep.forEach(({ c, text, z }, k) => {
      const o = this.pool[k], S = P[c.key]
      o.element.className = `near-label ${c.key}`
      o.element.firstChild.textContent = text
      o.userData = { key: c.key, index: c.i }
      o.position.set(S.x[c.i], S.y[c.i], z); o.visible = true
    })
    for (let k = keep.length; k < this.pool.length; k++) this.pool[k].visible = false
    this.count = keep.length
    this.clip()
    this.dispatchEvent({ type: 'labels', count: this.count })
    this.viewer.requestRender()
  }
  /** "Zoom: 42.3 km · Zoom in for well names", green with "Well name labels visible" or "RN labels visible" once zoomed in. */
  _pill(sets, zoomed) {
    const el = this.pill; if (!el) return
    const show = this.enabled && sets.length > 0
    el.hidden = !show; if (!show) return
    const csg = sets.includes('csg'), wu = sets.includes('wu')
    const want = csg && wu ? 'well names and RNs' : csg ? 'well names' : 'RNs'
    const have = csg && wu ? 'Well name and RN labels visible' : csg ? 'Well name labels visible' : 'RN labels visible'
    el.classList.toggle('green', zoomed)
    el.querySelector('.zp-km').textContent = `${fmt1(this.viewWidthKm())} km`
    el.querySelector('.zp-hint').textContent = zoomed ? have : `Zoom in for ${want}`
  }
  dispose() { for (const o of this.pool) this.group.remove(o); this.pool = []; this.ov.group.remove(this.group) }
}
