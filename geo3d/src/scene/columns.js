// Bore columns: vertical cylinders drawn to depth for the CSG wells (body, production interval sleeve, planned
// wells as ghosts), the water supply bores and the bore register. One THREE.InstancedMesh per set, placed under
// the overlay group inside the model root so Z follows the vertical exaggeration while the radius does not.
// Instance matrices are rebuilt on the CPU when the year, style, size or filter changes. Visible instances are
// packed to the front of each buffer (mesh.count = visible count), so hidden bores cost nothing to draw or pick.
// Heights come from the data where it exists (BORE_DEPTH, inlets) and otherwise from the geological model
// (middle of the mapped layer interval at the bore's XY), with fixed fallbacks where the layer is absent.
import * as THREE from 'three'
import { colourOf, STOPPED_COLOR } from './palette.js'

export const ALL_YEARS = 9999
const DATA_END = 2024        // last full year of CSG volumes and water use; later years reuse it
const PARTIAL_YEAR = 2025    // CSG volumes for 2025 are partial, so a well last seen in 2024 still counts as producing
const SETS = ['csg', 'wu', 'reg']
const WHITE = new THREE.Color(1, 1, 1)
// fraction of the layer thickness below its top for the sub interval codes: whole, upper half, lower half, top, middle, bottom third
const SUB_FRAC = [0.5, 0.25, 0.75, 1 / 6, 0.5, 5 / 6]
// planned or depthless CSG wells where the target layer is absent in the model at that XY (metres)
const CSG_FALLBACK_M = { 10: 600, 20: 900, 21: 1000, 16: 700, 18: 800, 13: 550 }
const MODE_NAMES = ['fallback', 'data', 'model']

const _inv = new THREE.Matrix4(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3()
const _tint = new THREE.Color(), _light = new THREE.Color()

/** Unit cylinder with its axis along +Z, radius 1, top at z = 0 and bottom at z = -1, 8 radial segments. */
function unitCylinder(openEnded = false) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 8, 1, openEnded)
  g.rotateX(Math.PI / 2); g.translate(0, 0, -0.5)
  g.computeBoundingSphere()
  return g
}

/** Radius multiplier from a yearly volume in ML: 0.6x for nothing, 3x from about 900 ML a year. */
export function volumeFactor(ml) { return Math.min(3, Math.max(0.6, 0.6 + 0.08 * Math.sqrt(Math.max(0, ml || 0)))) }

/** One instanced set: packed slots of visible instances plus the per slot picking data. */
export class ColumnSet {
  constructor({ key, pickKey = key, n, geometry, material, castShadow = false, renderOrder = 1 }) {
    this.key = key; this.pickKey = pickKey; this.n = n
    const mesh = new THREE.InstancedMesh(geometry, material, n)
    mesh.count = 0
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
    mesh.castShadow = castShadow; mesh.receiveShadow = true
    mesh.boundingSphere = new THREE.Sphere()
    mesh.name = `columns-${key}`; mesh.renderOrder = renderOrder; mesh.visible = false
    mesh.raycast = () => {}   // picking goes through Columns.pick (analytic cylinders over the packed slots)
    this.mesh = mesh
    this.count = 0
    this.slotIndex = new Int32Array(n)           // slot -> data index
    this.indexSlot = new Int32Array(n).fill(-1)  // data index -> slot (-1 hidden)
    // per slot picking data in the parent's local space (km, z before exaggeration)
    this.px = new Float32Array(n); this.py = new Float32Array(n); this.pr = new Float32Array(n); this.pz = new Float32Array(n); this.ph = new Float32Array(n)
    this._b = [0, 0, 0, 0, 0, 0]
  }
  begin() { this.count = 0; this.indexSlot.fill(-1); this._b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }
  /** Append a visible instance: centre (x, y), top z, height h (all km), radius r (km), THREE.Color c. */
  add(i, x, y, zTop, h, r, c) {
    const s = this.count++
    this.slotIndex[s] = i; this.indexSlot[i] = s
    const m = this.mesh.instanceMatrix.array, o = s * 16
    m[o] = r; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0
    m[o + 4] = 0; m[o + 5] = r; m[o + 6] = 0; m[o + 7] = 0
    m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = h; m[o + 11] = 0
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = zTop; m[o + 15] = 1
    const col = this.mesh.instanceColor.array; col[s * 3] = c.r; col[s * 3 + 1] = c.g; col[s * 3 + 2] = c.b
    this.px[s] = x; this.py[s] = y; this.pr[s] = r; this.pz[s] = zTop; this.ph[s] = h
    const b = this._b
    if (x - r < b[0]) b[0] = x - r; if (y - r < b[1]) b[1] = y - r; if (zTop - h < b[2]) b[2] = zTop - h
    if (x + r > b[3]) b[3] = x + r; if (y + r > b[4]) b[4] = y + r; if (zTop > b[5]) b[5] = zTop
  }
  end() {
    const mesh = this.mesh, n = this.count
    mesh.count = n
    for (const a of [mesh.instanceMatrix, mesh.instanceColor]) { a.clearUpdateRanges(); if (n) a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true }
    const b = this._b, sp = mesh.boundingSphere
    if (n) { sp.center.set((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2); sp.radius = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2 }
    else { sp.center.set(0, 0, 0); sp.radius = 0 }
  }
  /** Recolour one slot in place (selection tint). */
  colourAt(s, c) { const col = this.mesh.instanceColor.array; col[s * 3] = c.r; col[s * 3 + 1] = c.g; col[s * 3 + 2] = c.b; this.mesh.instanceColor.needsUpdate = true }
}

export class Columns {
  /**
   * @param overlay the OverlayLayer (ground sampling, colour functions)
   * @param castShadow desktop only: columns cast shadows on the ground
   */
  constructor({ model, viewer, overlay, data, castShadow = true }) {
    this.model = model; this.viewer = viewer; this.overlay = overlay; this.data = data
    this.group = new THREE.Group(); this.group.name = 'columns'
    this.year = ALL_YEARS; this.showPlanned = false; this.regByDrilled = false
    this.regShown = null   // (index) -> bool, the register filter shared with the sprites (overlay.regShown); null draws every bore
    this.baseRadiusKm = 0.12; this.sizeByVolume = false
    this.visible = { csg: false, wu: false, reg: false }
    this.selected = { key: null, index: -1 }
    this.heights = { csg: null, wu: null, reg: null }
    this.stats = { heightsMs: {}, rebuildMs: {} }
    const P = data.points
    const solid = unitCylinder(false), open = unitCylinder(true)
    this.geometries = [solid, open]
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.05 })
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: 0.1 })
    const ghostMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide })
    this.materials = [bodyMat, sleeveMat, ghostMat]
    this.sets = {
      csg: new ColumnSet({ key: 'csg', n: P.counts.csg, geometry: solid, material: bodyMat, castShadow }),
      sleeve: new ColumnSet({ key: 'sleeve', pickKey: 'csg', n: P.counts.csg, geometry: solid, material: sleeveMat }),
      ghost: new ColumnSet({ key: 'ghost', pickKey: 'csg', n: P.counts.csg, geometry: open, material: ghostMat, renderOrder: 4 }),
      wu: new ColumnSet({ key: 'wu', n: P.counts.wu, geometry: solid, material: bodyMat, castShadow }),
      reg: new ColumnSet({ key: 'reg', n: P.counts.reg, geometry: solid, material: bodyMat, castShadow }),
    }
    for (const s of Object.values(this.sets)) this.group.add(s.mesh)
    // selection halo: a translucent open cylinder around the selected column
    this.halo = new THREE.Mesh(open, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }))
    this.halo.renderOrder = 5; this.halo.visible = false; this.halo.raycast = () => {}
    this.group.add(this.halo)
  }

  // --- heights ----------------------------------------------------------------
  _layerByK() {
    const lod = this.model.lod
    if (this._lodRef !== lod) { this._lodRef = lod; this._byK = new Map((lod ? lod.layers : []).map(L => [L.k, L])) }
    return this._byK
  }
  /** Elevation (m AHD) of the middle of the (sub)interval of layer k at a map point (metres), NaN where the layer is absent. */
  _intervalMid(k, sub, px, py) {
    const g = this.model.grid, L = this._layerByK().get(k)
    if (!g || !L) return NaN
    const loc = g.locate(px, py); if (!loc) return NaN
    if (L.mask[loc.j * g.nxc + loc.i] !== 1) return NaN
    const top = g.sample(L.top, loc), bot = g.sample(L.bot, loc)
    if (!(top > bot)) return NaN
    return top - (top - bot) * (SUB_FRAC[sub] ?? 0.5)
  }
  _heightsCsg() {
    const P = this.data.points.csg, n = P.x.length, cx = this.model.cx, cy = this.model.cy
    const zTop = new Float32Array(n), h = new Float32Array(n), mode = new Uint8Array(n), sleeveZ = new Float32Array(n), sleeveH = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const x = P.x[i], y = P.y[i], ground = this.overlay.groundKm(x, y)
      zTop[i] = ground
      let depth = 0, m = 0
      if (!P.planned[i]) {
        // the body reaches the deepest figure on record so the inlet sleeve never hangs below it
        depth = Math.max(P.depth[i] || 0, P.inlet1 ? P.inlet1[i] || 0 : 0, P.installed ? P.installed[i] || 0 : 0)
        if (depth > 0) m = 1
      }
      if (depth <= 0) {
        const k = P.target ? P.target[i] : 255
        const mid = k !== 255 ? this._intervalMid(k, 0, x * 1000 + cx, y * 1000 + cy) : NaN
        if (Number.isFinite(mid) && ground * 1000 - mid > 5) { depth = ground * 1000 - mid; m = 2 }
        else { depth = CSG_FALLBACK_M[k] || 700; m = 0 }
      }
      h[i] = depth / 1000; mode[i] = m
      const a = P.inlet0 ? P.inlet0[i] || 0 : 0, b = P.inlet1 ? P.inlet1[i] || 0 : 0
      if (!P.planned[i] && a > 0 && b > a) { sleeveZ[i] = ground - a / 1000; sleeveH[i] = (b - a) / 1000 }
    }
    return { zTop, h, mode, sleeveZ, sleeveH }
  }
  _heightsBores(P) {
    const n = P.x.length, cx = this.model.cx, cy = this.model.cy
    const zTop = new Float32Array(n), h = new Float32Array(n), mode = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      const x = P.x[i], y = P.y[i], ground = this.overlay.groundKm(x, y)
      zTop[i] = ground
      const k = P.k ? P.k[i] : 255, sub = P.sub ? P.sub[i] : 0
      let depth = 0, m = 0
      if (k !== 255) {
        const mid = this._intervalMid(k, sub, x * 1000 + cx, y * 1000 + cy)
        if (Number.isFinite(mid) && ground * 1000 - mid > 2) { depth = ground * 1000 - mid; m = 2 }
      }
      if (depth <= 0) { depth = (k === 1 || k === 255) ? 40 : 150; m = 0 }
      h[i] = depth / 1000; mode[i] = m
    }
    return { zTop, h, mode }
  }
  _ensureHeights(key) {
    if (this.heights[key]) return
    const t0 = performance.now()
    this.heights[key] = key === 'csg' ? this._heightsCsg() : this._heightsBores(this.data.points[key])
    this.stats.heightsMs[key] = Math.round((performance.now() - t0) * 10) / 10
  }
  /** Drawn depth of a bore and where it came from: { depthM, mode: 'data' | 'model' | 'fallback', inlet: [from, to] | null }. */
  depthInfo(key, i) {
    this._ensureHeights(key)
    const H = this.heights[key]
    const inlet = key === 'csg' && H.sleeveH[i] > 0 ? [Math.round((H.zTop[i] - H.sleeveZ[i]) * 1000), Math.round((H.zTop[i] - H.sleeveZ[i] + H.sleeveH[i]) * 1000)] : null
    return { depthM: Math.round(H.h[i] * 1000), mode: MODE_NAMES[H.mode[i]], inlet }
  }
  /** Ground heights or the model changed (LOD swap): recompute the sets that have been computed. */
  refreshHeights() {
    this._lodRef = null
    for (const k of SETS) if (this.heights[k]) { this.heights[k] = null; if (this.visible[k]) { this._ensureHeights(k); this._rebuild(k) } }
  }

  // --- rebuild -----------------------------------------------------------------
  _csgVolume(P, i, year) {
    const ny = P.nyears, y0 = P.year0
    if (year === ALL_YEARS || year > PARTIAL_YEAR) { const c = i * ny + (DATA_END - y0); return (P.vol[c - 2] + P.vol[c - 1] + P.vol[c]) / 30 } // ML, mean of 2022 to 2024
    const col = year - y0
    return col < 0 || col >= ny ? 0 : P.vol[i * ny + col] / 10
  }
  _rebuildCsg() {
    const P = this.data.points.csg, H = this.heights.csg, S = this.sets, fn = this.overlay.colourFn('csg')
    const year = this.year, all = year === ALL_YEARS, base = this.baseRadiusKm, sel = this.selected.key === 'csg' ? this.selected.index : -1
    const stopped = colourOf(STOPPED_COLOR), lastFull = Math.min(year, DATA_END)
    S.csg.begin(); S.sleeve.begin(); S.ghost.begin()
    for (let i = 0, n = P.x.length; i < n; i++) {
      const planned = P.planned[i] === 1
      let ghost = false
      if (planned) {
        const start = (P.start && P.start[i]) || 2030
        if (all || year < start) { if (!this.showPlanned) continue; ghost = true }
      } else if (!all) {
        const start = (P.start && P.start[i]) || P.first[i] || 1995
        if (start > year) continue
      }
      let c = fn(i)
      if (!planned && !all && P.last[i] > 0 && P.last[i] < lastFull) c = stopped
      let r = base
      if (!ghost && this.sizeByVolume && !planned) r = base * volumeFactor(this._csgVolume(P, i, year))
      if (i === sel) c = _tint.copy(c).lerp(WHITE, 0.55)
      const x = P.x[i], y = P.y[i]
      if (ghost) { S.ghost.add(i, x, y, H.zTop[i], H.h[i], r, c); continue }
      S.csg.add(i, x, y, H.zTop[i], H.h[i], r, c)
      if (H.sleeveH[i] > 0) S.sleeve.add(i, x, y, H.sleeveZ[i], H.sleeveH[i], r * 1.7, _light.copy(c).lerp(WHITE, 0.25))
    }
    S.csg.end(); S.sleeve.end(); S.ghost.end()
  }
  _rebuildWu() {
    const P = this.data.points.wu, H = this.heights.wu, S = this.sets.wu, fn = this.overlay.colourFn('wu')
    const year = this.year, all = year === ALL_YEARS, base = this.baseRadiusKm, sel = this.selected.key === 'wu' ? this.selected.index : -1
    const ny = P.nyears, col = all ? -1 : Math.min(year, DATA_END) - P.year0, byYear = !all && P.vol && col >= 0 && col < ny
    S.begin()
    for (let i = 0, n = P.x.length; i < n; i++) {
      let v
      if (byYear) { v = P.vol[i * ny + col] / 10; if (v <= 0) continue }
      else v = P.rate[i] || 0
      let c = fn(i); if (i === sel) c = _tint.copy(c).lerp(WHITE, 0.55)
      S.add(i, P.x[i], P.y[i], H.zTop[i], H.h[i], base * volumeFactor(v), c)
    }
    S.end()
  }
  _rebuildReg() {
    const P = this.data.points.reg, H = this.heights.reg, S = this.sets.reg, fn = this.overlay.colourFn('reg')
    const year = this.year, all = year === ALL_YEARS, base = this.baseRadiusKm, sel = this.selected.key === 'reg' ? this.selected.index : -1
    const shown = this.regShown, minor = P.u21 || P.cat   // bores not predicted to be affected are drawn thinner
    S.begin()
    for (let i = 0, n = P.x.length; i < n; i++) {
      if (shown && !shown(i)) continue
      if (this.regByDrilled && !all && P.drilled && P.drilled[i] > year) continue
      let c = fn(i); if (i === sel) c = _tint.copy(c).lerp(WHITE, 0.55)
      S.add(i, P.x[i], P.y[i], H.zTop[i], H.h[i], base * (minor[i] === 0 ? 0.6 : 1), c)
    }
    S.end()
  }
  _rebuild(key) {
    if (!this.visible[key]) return
    const t0 = performance.now()
    if (key === 'csg') this._rebuildCsg(); else if (key === 'wu') this._rebuildWu(); else this._rebuildReg()
    this.stats.rebuildMs[key] = Math.round((performance.now() - t0) * 10) / 10
    this._placeHalo()
    this.viewer.requestRender()
  }
  _placeHalo() {
    const { key, index } = this.selected
    const set = key === 'csg' ? (this.sets.csg.indexSlot[index] >= 0 ? this.sets.csg : this.sets.ghost) : this.sets[key]
    const s = set && this.visible[key] && index >= 0 ? set.indexSlot[index] : -1
    if (s < 0) { this.halo.visible = false; return }
    const r = set.pr[s] * 1.5
    this.halo.scale.set(r, r, set.ph[s] + 0.02); this.halo.position.set(set.px[s], set.py[s], set.pz[s] + 0.02); this.halo.visible = true
  }
  _meshes(key) { return key === 'csg' ? [this.sets.csg.mesh, this.sets.sleeve.mesh, this.sets.ghost.mesh] : [this.sets[key].mesh] }

  // --- public state --------------------------------------------------------------
  /** Draw a set as columns (heights are computed on first use). */
  setVisible(key, on) {
    on = !!on
    if (!SETS.includes(key) || this.visible[key] === on) return
    this.visible[key] = on
    if (on) { this._ensureHeights(key); this._rebuild(key) }
    for (const m of this._meshes(key)) m.visible = on
    if (!on) this._placeHalo()
    this.viewer.requestRender()
  }
  isVisible(key) { return !!this.visible[key] }
  /** Timeline year 1995..2060, or ALL_YEARS (9999). */
  setYear(y) { if (this.year === y) return; this.year = y; this._rebuild('csg'); this._rebuild('wu'); if (this.regByDrilled) this._rebuild('reg') }
  setShowPlanned(on) { on = !!on; if (this.showPlanned === on) return; this.showPlanned = on; this._rebuild('csg') }
  /** The register filter changed (categories, preset, nearby ring or the kept selection): the shown set is rebuilt. */
  setRegFilter(shownFn) { this.regShown = typeof shownFn === 'function' ? shownFn : null; this._rebuild('reg') }
  /** Tiny option: show register bores only once drilled (year mode). */
  setRegByDrilled(on) { on = !!on; if (this.regByDrilled === on) return; this.regByDrilled = on; this._rebuild('reg') }
  setBaseRadius(km) { const r = Math.min(1, Math.max(0.01, km)); if (this.baseRadiusKm === r) return; this.baseRadiusKm = r; for (const k of SETS) this._rebuild(k) }
  setSizeByVolume(on) { on = !!on; if (this.sizeByVolume === on) return; this.sizeByVolume = on; this._rebuild('csg') }
  /** Colours changed for a set (style switch). */
  restyle(key) { this._rebuild(key) }
  setSelected(key, i) {
    const prev = this.selected.key
    this.selected = { key: SETS.includes(key) ? key : null, index: Number.isInteger(i) ? i : -1 }
    if (prev && prev !== this.selected.key) this._rebuild(prev)
    if (this.selected.key) this._rebuild(this.selected.key); else { this.halo.visible = false; this.viewer.requestRender() }
  }
  /** Number of instances drawn per set. */
  counts() { return { csg: this.sets.csg.count, ghost: this.sets.ghost.count, sleeve: this.sets.sleeve.count, wu: this.sets.wu.count, reg: this.sets.reg.count } }

  // --- picking ---------------------------------------------------------------------
  /**
   * Nearest visible column along a world-space ray, as an analytic capped cylinder test over the packed slots
   * (hidden instances are never visited). tolKm widens every radius, for hover tolerance.
   * Returns { key, index, distance, point } or null.
   */
  pick(raycaster, tolKm = 0) {
    this.group.updateWorldMatrix(true, false)
    _inv.copy(this.group.matrixWorld).invert()
    const o = _o.copy(raycaster.ray.origin).applyMatrix4(_inv)
    const d = _d.copy(raycaster.ray.origin).add(raycaster.ray.direction).applyMatrix4(_inv).sub(o) // local direction; t keeps its world meaning
    const ox = o.x, oy = o.y, oz = o.z, dx = d.x, dy = d.y, dz = d.z
    const L2 = dx * dx + dy * dy, L = Math.sqrt(L2)
    let bestT = Infinity, bestSet = null, bestSlot = -1
    for (const set of Object.values(this.sets)) {
      if (!set.mesh.visible || set.count === 0) continue
      const { px, py, pr, pz, ph, count } = set
      for (let s = 0; s < count; s++) {
        const R = pr[s] + tolKm, ex = px[s] - ox, ey = py[s] - oy
        let t
        if (L2 < 1e-14) {
          if (ex * ex + ey * ey > R * R) continue
          t = dz < 0 ? (pz[s] - oz) / dz : (pz[s] - ph[s] - oz) / dz
          if (!(t > 0)) continue
        } else {
          const cross = ex * dy - ey * dx
          if (cross * cross > R * R * L2) continue                 // passes wider than the radius
          const dot = ex * dx + ey * dy, tc = dot / L2
          if (tc + R / L < 0) continue                              // behind the ray origin
          const zTop = pz[s], zBot = zTop - ph[s], zc = oz + dz * tc, slack = R * Math.abs(dz) / L
          if (zc > zTop + slack || zc < zBot - slack) continue      // over or under the column
          const b = -2 * dot, c = ex * ex + ey * ey - R * R, disc = b * b - 4 * L2 * c
          if (disc < 0) continue
          const sq = Math.sqrt(disc), t1 = (-b - sq) / (2 * L2), t2 = (-b + sq) / (2 * L2)
          t = Infinity
          const z1 = oz + dz * t1
          if (t1 > 0 && z1 <= zTop && z1 >= zBot) t = t1
          else if (dz !== 0) {
            const tt = (zTop - oz) / dz, tb = (zBot - oz) / dz
            if (tt > 0 && tt >= t1 && tt <= t2) t = tt
            if (tb > 0 && tb >= t1 && tb <= t2 && tb < t) t = tb
          }
          if (t === Infinity) continue
        }
        if (t < bestT) { bestT = t; bestSet = set; bestSlot = s }
      }
    }
    if (!bestSet) return null
    const point = _p.copy(raycaster.ray.direction).multiplyScalar(bestT).add(raycaster.ray.origin).clone()
    return { key: bestSet.pickKey, index: bestSet.slotIndex[bestSlot], distance: bestT, point }
  }

  dispose() {
    for (const s of Object.values(this.sets)) { this.group.remove(s.mesh); s.mesh.dispose() }
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    this.halo.material.dispose()
  }
}
