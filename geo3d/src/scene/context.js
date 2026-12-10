// Context: surrounding terrain (public Terrarium DEM) draped with the Queensland Government relief
// basemap, the ground surface footprint over the model area (surface mode, so overlays read when the layers are
// hidden), an MGA graticule, and town labels (CSS2D).
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import proj4 from 'proj4'
import { loadContextDem } from '../data/geo3.js'
import { TOWNS } from '../data/formations.js'

export const MGA55 = '+proj=utm +zone=55 +south +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs'
export function toMga(lon, lat) { return proj4('EPSG:4326', MGA55, [lon, lat]) }
export function toLonLat(x, y) { return proj4(MGA55, 'EPSG:4326', [x, y]) }

// basemap image extent (metres, MGA55) as exported by scripts (matches context DEM extent)
const BM = { x0: 431000, y0: 6675500, x1: 1131000, y1: 7565500 }
// the footprint floats a little above the model's land surface so both can be on together without z fighting
export const FOOTPRINT_LIFT_M = 15

export class ContextLayer extends THREE.EventDispatcher {
  constructor(model, viewer, dataBase) {
    super()
    this.model = model; this.viewer = viewer; this.dataBase = dataBase
    this.group = new THREE.Group(); this.group.name = 'context'
    model.root.add(this.group)
    this.labels = new CSS2DRenderer(); this.labels.domElement.className = 'labels'
    viewer.container.appendChild(this.labels.domElement)
    viewer.addEventListener('rendered', () => this.labels.render(viewer.scene, viewer.camera))
    const ro = new ResizeObserver(() => this.labels.setSize(viewer.container.clientWidth, viewer.container.clientHeight)); ro.observe(viewer.container)
    this.labels.setSize(viewer.container.clientWidth, viewer.container.clientHeight)
    this.terrain = null; this.footprint = null; this.textures = {}; this.townObjs = []; this.gridLines = null
    this.visibleTerrain = true; this.visibleTowns = true; this.visibleGrid = false; this.useBuiltinTowns = false
    this.visibleSurface = false; this.surfaceOpacity = 1
    // one material for the surrounding terrain and a twin for the footprint: same basemap and overlay fills, but only
    // the footprint takes the section clipping planes (the terrain outside the model must never be cut)
    this.terrainMat = this._surfaceMaterial(2)
    this.footprintMat = this._surfaceMaterial(1)   // a smaller offset: with the model on as well, the far field would otherwise show the layers through it
    this.basemap = null; this.footprintStats = null
    model.addEventListener('built', () => { if (model.lod) this.buildFootprint(model.lod) })
    model.addEventListener('change', (e) => { if (e.what === 'clip') this._applyClipping() })
  }

  _surfaceMaterial(offset) { return new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset }) }
  /** Every material that drapes the land surface (the overlay layer patches all of them with the same fill shader). */
  surfaceMaterials() { return [this.terrainMat, this.footprintMat] }

  async load() {
    const dem = await loadContextDem(`${this.dataBase}/context_dem.bin.gz`)
    this.dem = dem
    this._buildTerrain(dem)
    if (this.model.lod && !this.footprint) this.buildFootprint(this.model.lod)
    await this.setBasemap('relief')
    this._buildGrid(dem)
    this.setGridVisible(this.visibleGrid)
    // towns now come from OGIA's own layer (see scene/overlays.js); the built-in list is a fallback
    if (this.useBuiltinTowns) this._buildTowns(dem)
    this.viewer.requestRender()
  }

  _demAt(x, y) { // metres -> elevation from context DEM (bilinear)
    const d = this.dem; if (!d) return 0
    const fx = (x - d.origin[0]) / d.step, fy = (y - d.origin[1]) / d.step
    const i = Math.max(0, Math.min(d.nxn - 2, Math.floor(fx))), j = Math.max(0, Math.min(d.nyn - 2, Math.floor(fy)))
    const u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fy - j))
    const g = d.dem, n = j * d.nxn + i
    return (g[n] * (1 - u) + g[n + 1] * u) * (1 - v) + (g[n + d.nxn] * (1 - u) + g[n + d.nxn + 1] * u) * v
  }

  _buildTerrain(dem) {
    const { nxn, nyn, origin, step } = dem
    const cx = this.model.cx, cy = this.model.cy
    const lod = this.model.lod
    // footprint mask on the context grid: remove cells under the model (eroded by one cell)
    const inModel = new Uint8Array((nxn - 1) * (nyn - 1))
    if (lod) {
      const g = this.model.grid
      for (let j = 0; j < nyn - 1; j++) for (let i = 0; i < nxn - 1; i++) {
        const px = origin[0] + (i + 0.5) * step, py = origin[1] + (j + 0.5) * step
        const ci = Math.floor((px - g.x0) / g.dx), cj = Math.floor((py - g.y0) / g.dy)
        if (ci < 0 || cj < 0 || ci >= g.nxc || cj >= g.nyc) continue
        inModel[j * (nxn - 1) + i] = lod.outcrop[cj * g.nxc + ci] > 0 ? 1 : 0
      }
    }
    const keep = (i, j) => {
      if (i < 0 || j < 0 || i >= nxn - 1 || j >= nyn - 1) return false
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj
        if (ii < 0 || jj < 0 || ii >= nxn - 1 || jj >= nyn - 1) return true
        if (!inModel[jj * (nxn - 1) + ii]) return true
      }
      return false
    }
    const pos = new Float32Array(nxn * nyn * 3), uv = new Float32Array(nxn * nyn * 2)
    for (let j = 0; j < nyn; j++) for (let i = 0; i < nxn; i++) {
      const n = j * nxn + i, x = origin[0] + i * step, y = origin[1] + j * step
      pos[n * 3] = (x - cx) / 1000; pos[n * 3 + 1] = (y - cy) / 1000; pos[n * 3 + 2] = (dem.dem[n] - 25) / 1000
      uv[n * 2] = (x - BM.x0) / (BM.x1 - BM.x0); uv[n * 2 + 1] = (y - BM.y0) / (BM.y1 - BM.y0)
    }
    const kept = new Uint8Array((nxn - 1) * (nyn - 1)); let ncell = 0
    for (let j = 0; j < nyn - 1; j++) for (let i = 0; i < nxn - 1; i++) if (keep(i, j)) { kept[j * (nxn - 1) + i] = 1; ncell++ }
    const idx = new Uint32Array(ncell * 6); let t = 0
    for (let j = 0; j < nyn - 1; j++) for (let i = 0; i < nxn - 1; i++) {
      if (!kept[j * (nxn - 1) + i]) continue
      const a = j * nxn + i, b = a + 1, c = a + nxn + 1, d = a + nxn
      idx[t++] = a; idx[t++] = b; idx[t++] = c; idx[t++] = a; idx[t++] = c; idx[t++] = d
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals(); g.computeBoundingSphere()
    const mesh = new THREE.Mesh(g, this.terrainMat); mesh.name = 'context-terrain'; mesh.receiveShadow = true; mesh.castShadow = false
    mesh.visible = this.visibleTerrain
    this.terrain = mesh; this.group.add(mesh)
    this._requestBvh(g)
  }

  /**
   * Ground surface over the model footprint from the lod node grid (cells with outcrop > 0), draped with the basemap and
   * the overlay fills like the terrain, lifted FOOTPRINT_LIFT_M above the model's land surface and clipped by the
   * section planes. Rebuilt on every LOD swap (model 'built').
   */
  buildFootprint(lod) {
    const t0 = performance.now()
    const { nxn, nyn, x, y, dem, outcrop } = lod, cx = this.model.cx, cy = this.model.cy
    const nxc = nxn - 1, nyc = nyn - 1, N = nxn * nyn
    const pos = new Float32Array(N * 3), uv = new Float32Array(N * 2)
    for (let n = 0; n < N; n++) {
      const z = dem[n]
      pos[n * 3] = (x[n] - cx) / 1000; pos[n * 3 + 1] = (y[n] - cy) / 1000; pos[n * 3 + 2] = Number.isFinite(z) ? (z + FOOTPRINT_LIFT_M) / 1000 : 0
      uv[n * 2] = (x[n] - BM.x0) / (BM.x1 - BM.x0); uv[n * 2 + 1] = (y[n] - BM.y0) / (BM.y1 - BM.y0)
    }
    let ncell = 0
    for (let c = 0; c < outcrop.length; c++) if (outcrop[c] > 0) ncell++
    const idx = new Uint32Array(ncell * 6); let t = 0
    for (let j = 0; j < nyc; j++) for (let i = 0; i < nxc; i++) {
      if (!(outcrop[j * nxc + i] > 0)) continue
      const a = j * nxn + i, b = a + 1, c = a + nxn + 1, d = a + nxn
      if (!Number.isFinite(dem[a]) || !Number.isFinite(dem[b]) || !Number.isFinite(dem[c]) || !Number.isFinite(dem[d])) continue
      idx[t++] = a; idx[t++] = b; idx[t++] = c; idx[t++] = a; idx[t++] = c; idx[t++] = d
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.setIndex(new THREE.BufferAttribute(t === idx.length ? idx : idx.slice(0, t), 1))
    g.computeVertexNormals(); g.computeBoundingSphere()
    if (this.footprint) { this.group.remove(this.footprint); this.footprint.geometry.dispose() }
    const mesh = new THREE.Mesh(g, this.footprintMat); mesh.name = 'surface-footprint'; mesh.receiveShadow = true; mesh.castShadow = false
    mesh.userData.isFootprint = true; mesh.visible = this.visibleSurface
    this.footprint = mesh; this.group.add(mesh)
    this._applyClipping()
    this._requestBvh(g)
    this.footprintStats = { lod: lod.lod, cells: t / 6, ms: Math.round((performance.now() - t0) * 10) / 10 }
    this.dispatchEvent({ type: 'footprint', lod: lod.lod })
    this.viewer.requestRender()
  }

  /** Build a BVH for a big static surface in the worker pool, so hover raycasts do not visit every triangle. */
  _requestBvh(geometry) {
    const pos = geometry.attributes.position.array, idx = geometry.index.array
    this.model.pool.run({ kind: 'bvh', position: pos.slice(), index: idx.slice() }).then((res) => {
      const current = (this.terrain && this.terrain.geometry === geometry) || (this.footprint && this.footprint.geometry === geometry)
      if (!current || !res.bvh) return   // the mesh was rebuilt while the job ran
      try { geometry.boundsTree = MeshBVH.deserialize(res.bvh, geometry, { setIndex: false }) } catch (e) { console.warn('surface BVH failed', e) }
      this.dispatchEvent({ type: 'bvh', geometry })
    }).catch(e => console.warn('surface BVH failed', e))
  }

  /** Surface mode: show the ground footprint over the model area. */
  setSurface(on) { this.visibleSurface = !!on; if (this.footprint) this.footprint.visible = this.visibleSurface; this.viewer.requestRender() }
  /** Footprint opacity 0.15..1; below 1 the surface turns translucent so columns beneath it read from above. */
  setSurfaceOpacity(a) {
    a = Math.min(1, Math.max(0.15, Number(a) || 1)); this.surfaceOpacity = a
    const m = this.footprintMat, tr = a < 1
    if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true }
    m.opacity = a; this.viewer.requestRender()
  }
  _applyClipping() { const planes = this.model.clipPlanes; this.footprintMat.clippingPlanes = planes && planes.length ? planes : null; this.footprintMat.needsUpdate = true }

  async setBasemap(name) { // 'relief' | 'topo' | 'none'
    const mats = this.surfaceMaterials()
    if (name === 'none') { for (const m of mats) { m.map = null; m.color.set(0x6f7781); m.needsUpdate = true } this.basemap = name; this.viewer.requestRender(); return }
    if (!this.textures[name]) {
      const tex = await new THREE.TextureLoader().loadAsync(`${this.dataBase}/basemap_${name}.jpg`)
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, this.viewer.renderer.capabilities.getMaxAnisotropy())
      tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true
      this.textures[name] = tex
    }
    for (const m of mats) { m.map = this.textures[name]; m.color.set(name === 'topo' ? 0xd8dde3 : 0xc9ced4); m.needsUpdate = true }
    this.basemap = name
    this.viewer.requestRender()
  }

  _buildGrid(dem) {
    const cx = this.model.cx, cy = this.model.cy
    const pts = []
    const step = 100000
    const x0 = Math.ceil(BM.x0 / step) * step, y0 = Math.ceil(BM.y0 / step) * step
    for (let x = x0; x <= BM.x1; x += step) for (let y = BM.y0; y < BM.y1; y += 5000) {
      pts.push((x - cx) / 1000, (y - cy) / 1000, (this._demAt(x, y) + 15) / 1000, (x - cx) / 1000, (y + 5000 - cy) / 1000, (this._demAt(x, y + 5000) + 15) / 1000)
    }
    for (let y = y0; y <= BM.y1; y += step) for (let x = BM.x0; x < BM.x1; x += 5000) {
      pts.push((x - cx) / 1000, (y - cy) / 1000, (this._demAt(x, y) + 15) / 1000, (x + 5000 - cx) / 1000, (y - cy) / 1000, (this._demAt(x + 5000, y) + 15) / 1000)
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3))
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12 }))
    lines.name = 'mga-grid'; this.gridLines = lines; this.group.add(lines)
    // edge labels
    this.gridLabels = []
    for (let x = x0; x <= BM.x1; x += step) this._label(`${(x / 1000) | 0} 000 E`, x, BM.y0 + 12000, 'grid-label', this.gridLabels)
    for (let y = y0; y <= BM.y1; y += step) this._label(`${(y / 1000) | 0} 000 N`, BM.x0 + 12000, y, 'grid-label', this.gridLabels)
  }

  _label(text, x, y, cls, bucket, zOffset = 200) {
    const el = document.createElement('div'); el.className = cls; el.textContent = text
    const obj = new CSS2DObject(el)
    obj.position.set((x - this.model.cx) / 1000, (y - this.model.cy) / 1000, (this._demAt(x, y) + zOffset) / 1000)
    this.group.add(obj); bucket.push(obj); return obj
  }

  _buildTowns() {
    for (const t of TOWNS) {
      const [x, y] = toMga(t.lon, t.lat)
      if (x < BM.x0 || x > BM.x1 || y < BM.y0 || y > BM.y1) continue
      const obj = this._label(t.name, x, y, `town-label${t.major ? ' major' : ''}`, this.townObjs, 60)
      obj.userData.town = t
    }
  }

  setTerrainVisible(v) { this.visibleTerrain = v; if (this.terrain) this.terrain.visible = v; this.viewer.requestRender() }
  setTownsVisible(v) { this.visibleTowns = v; for (const o of this.townObjs) o.visible = v; this.viewer.requestRender() }
  setGridVisible(v) { this.visibleGrid = v; if (this.gridLines) this.gridLines.visible = v; for (const o of this.gridLabels || []) o.visible = v; this.viewer.requestRender() }
}
