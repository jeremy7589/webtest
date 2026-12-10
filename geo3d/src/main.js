import './style.css'
import * as THREE from 'three'
import { DATA_BASE } from './config.js'
import { Viewer } from './scene/viewer.js'
import { GeoModel, MODE } from './scene/model.js'
import { SectionTool } from './scene/section.js'
import { ProbeTool } from './scene/probe.js'
import { ContextLayer, toMga, toLonLat } from './scene/context.js'
import { OverlayLayer, CAT_COLORS, OP_COLORS } from './scene/overlays.js'
import { LayerPanel } from './ui/layerPanel.js'
import { Section2D } from './ui/section2d.js'
import { Hud } from './ui/hud.js'
import { BorePanel } from './ui/borePanel.js'
import { countUp } from './ui/charts.js'
import { StoryEngine } from './story/engine.js'
import { CHAPTERS } from './story/chapters.js'
import { loadOverlays, loadBoreSeries } from './data/overlays.js'
import { FORMATIONS, byK } from './data/formations.js'
import { rampTexture } from './scene/material.js'

const $ = (s) => document.querySelector(s)
const $$ = (s) => [...document.querySelectorAll(s)]
const isMobile = matchMedia('(pointer: coarse)').matches || innerWidth < 860
const CONTOURS = [0, 50, 100, 200, 500, 1000]
const fmt = (v, d = 0) => Number.isFinite(v) ? v.toLocaleString('en-AU', { maximumFractionDigits: d, minimumFractionDigits: d }) : '–'
const PLACES = { chinchilla: [150.627, -26.738], dalby: [151.263, -27.182], roma: [148.787, -26.567], miles: [150.187, -26.658], wandoan: [149.960, -26.123], toowoomba: [151.954, -27.561], cecilplains: [151.19, -27.53] }

class App {
  constructor(manifest) {
    this.manifest = manifest
    this.viewer = new Viewer($('#view'), { shadows: !isMobile, ao: !isMobile, maxDpr: isMobile ? 1.5 : 2, shadowMapSize: isMobile ? 2048 : 4096 })
    this.model = new GeoModel(manifest, DATA_BASE)
    this.viewer.scene.add(this.model.root)
    this.section = new SectionTool(this.model, this.viewer)
    this.probe = new ProbeTool(this.model, this.viewer)
    this.context = new ContextLayer(this.model, this.viewer, DATA_BASE)
    this.hud = new Hud(this.viewer, { compass: $('#compass'), scaleBar: $('#scalebar .bar'), scaleLabel: $('#scale-label'), readout: $('#readout') })
    this.section2d = new Section2D($('#section2d'), $('#s2d-canvas'), (hit, pos) => this._onSectionHover(hit, pos))
    this.section2d.visibleK = (k) => this.model.layers.get(k).visible
    this.panel = new LayerPanel({ listEl: $('#layer-list'), legendEl: $('#legend'), model: this.model, viewer: this.viewer, onFly: (k) => this.flyToLayer(k) })
    this.borePanel = new BorePanel($('#bore-panel'), this)
    const q = new URLSearchParams(location.hash.slice(1))
    this.kiosk = q.get('kiosk') === '1'
    if (this.kiosk) document.documentElement.dataset.profile = 'kiosk'
    this.story = new StoryEngine({ app: this, root: $('#story'), chapters: CHAPTERS, autoAdvance: this.kiosk, kiosk: this.kiosk })
    this.story.addEventListener('chapter', () => this._syncUrlSoon())
    this.mode = MODE.LAYER; this.contourIdx = 0; this.fenceDrawing = false; this.ghost = false; this.appMode = 'story'
    this.state = { exag: 12, explode: 0 }
    this.overlays = null; this.data = null; this.boreSeries = null
    this.surface = false
    this.probe.pickGround = (ray) => this._footprintHit(ray)
    this._wireUI(); this._wireHover(); this._wireKeys()
    this.model.addEventListener('change', () => { this.viewer.requestRender(); this._syncUrlSoon() })
    this.section.addEventListener('change', () => this._onSectionChange())
    this.viewer.controls.addEventListener('rest', () => this._syncUrlSoon())
    this.viewer.addEventListener('beforerender', () => { if (this.section.handle.visible) this.section.refreshHandle() })
  }

  // ---------------------------------------------------------------- loading
  async load() {
    const bar = $('#progress-bar'), status = $('#loader-status'), strata = $('#loader-strata')
    strata.innerHTML = FORMATIONS.map(f => `<div data-k="${f.k}" style="background:${f.color}"></div>`).join('')
    const lod = await this.model.load('lod2k', (rec, tot) => { const p = tot ? rec / tot : 0; bar.style.width = `${(p * 35).toFixed(1)}%`; status.textContent = `Downloading the 2 km model… ${(rec / 1e6).toFixed(1)} MB` })
    status.textContent = 'Building formations…'
    this.model.explodeGap = 140; this.model.applyExplode()
    const ctxLoad = this.context.load().catch(e => console.warn('context failed', e))
    await this.model.build(lod, (k, n, total) => { bar.style.width = `${(35 + 40 * n / total).toFixed(1)}%`; status.textContent = `Built ${byK[k].name}`; strata.querySelector(`[data-k="${k}"]`).classList.add('on') })
    await ctxLoad
    status.textContent = 'Placing wells and bores…'
    try {
      this.data = await loadOverlays(DATA_BASE, (rec, tot) => { bar.style.width = `${(75 + 20 * rec / (tot || 1)).toFixed(1)}%` })
      this.overlays = new OverlayLayer({ model: this.model, viewer: this.viewer, context: this.context, data: this.data })
      this.context.setTownsVisible(false)
      loadBoreSeries(DATA_BASE).then(s => { this.boreSeries = s }).catch(e => console.warn('bore series failed', e))
    } catch (e) { console.error('overlays failed', e); status.textContent = 'OGIA layers unavailable, continuing with the model' }
    bar.style.width = '100%'; status.textContent = 'Ready'
    const urlMode = this._applyUrlState()
    this._intro(urlMode)
    $('#loader').classList.add('done')
    setTimeout(() => $('#loader').remove(), 900)
    if (!isMobile && $('#tg-hires').checked) this._loadHires()
  }

  async _loadHires() {
    if (this._hiresLoading || this.model.lodId === 'lod1k') return
    this._hiresLoading = true
    try {
      const lod = await this.model.load('lod1k', (rec, tot) => this.hud.setReadout(`Loading 1 km detail… ${(100 * rec / (tot || 1)).toFixed(0)}%`))
      this.hud.setReadout('Building 1 km detail…')
      await this.model.build(lod)
      if (this.section.mode !== 'off') this.section.mode === 'fence' ? this.section.updateFence() : this.section.update()
      if (this.probe.column) this.probe.probeXY(this.probe.column.x, this.probe.column.y)
      if (this.overlays) this.overlays.refreshHeights()
      this.hud.setReadout('')
      this.viewer.requestRender(); this._updateStats()
    } catch (e) { console.warn('hires failed', e); this.hud.setReadout('') }
    this._hiresLoading = false
  }

  _intro(urlMode) {
    const box = this._modelBox()
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3())
    if (!this._urlHadCamera) this.viewer.controls.setLookAt(c.x + 1, c.y - s.y * 0.6, s.y * 3.2, c.x, c.y, c.z, false)
    if (urlMode && urlMode.mode === 'explore') { this.model.setExplode(this.state.explode); this.enterExplore(false); if (!this._urlHadCamera) this.preset('overview'); return }
    this.enterStory(urlMode ? urlMode.chapter : 0)
  }

  /** Box of the unexploded model in world units. */
  _modelBox() {
    const ex = this.manifest.extent, cx = this.model.cx, cy = this.model.cy, zr = this.manifest.zRange, e = this.model.exag
    return new THREE.Box3(new THREE.Vector3((ex[0] - cx) / 1000, (ex[1] - cy) / 1000, zr[0] / 1000 * e), new THREE.Vector3((ex[2] - cx) / 1000, (ex[3] - cy) / 1000, zr[1] / 1000 * e))
  }

  // ---------------------------------------------------------------- story / explore
  enterStory(i = 0) {
    this.appMode = 'story'
    document.body.classList.add('mode-story'); document.body.classList.remove('mode-explore')
    $$('#mode-switch button').forEach(b => b.setAttribute('aria-pressed', b.dataset.appmode === 'story'))
    this.borePanel.hide(); if (this.probe.enabled) this.setProbe(false)
    this.story.start(i)
  }
  enterExplore(fromStory = true) {
    this.appMode = 'explore'
    document.body.classList.remove('mode-story'); document.body.classList.add('mode-explore')
    $$('#mode-switch button').forEach(b => b.setAttribute('aria-pressed', b.dataset.appmode === 'explore'))
    if (this.story.active) this.story.stop()
    if (this._cancelAnim) { this._cancelAnim(); this._cancelAnim = null }
    if (!isMobile) this._togglePanel(true)
    if (fromStory) this._toast('Explore mode: the panel on the left has layers, cuts, probe and OGIA data. Press T to return to the story.')
    this._syncUrlSoon()
  }

  /** Apply a chapter's full scene state, then move the camera. */
  applyChapter(c, { direction } = {}) {
    const st = c.state; this._applying = true
    if (this._cancelAnim) { this._cancelAnim(); this._cancelAnim = null }
    this.borePanel.hide(); this.probe.clear(); if (this.probe.enabled) this.setProbe(false)
    // layers
    if (st.layers === 'all') this.model.setAllVisible(true)
    else if (st.layers === 'none') this.model.setAllVisible(false)
    else for (const L of this.model.layers.values()) this.model.setVisible(L.k, st.layers.includes(L.k))
    if (this.xray !== !!st.xray) this.setXray(!!st.xray); else if (!st.xray) for (const L of this.model.layers.values()) if (L.opacity !== 1) this.model.setOpacity(L.k, 1)
    if (this.ghost) this.setGhost(false)
    this.setMode(st.palette || 'formation'); this.setContour(st.contour || 0); this.setExaggeration(st.exag || 12)
    this.setExplode(st.explode || 0)
    this.context.setTerrainVisible(st.terrain !== false); $('#tg-terrain').checked = st.terrain !== false
    this.context.setGridVisible(!!st.grid); $('#tg-grid').checked = !!st.grid
    this.setSurface(!!st.surface); this.setSurfaceOpacity(st.surfaceOpacity ?? 1)
    // section
    if (st.section) { const sec = st.section; const [lon, lat] = PLACES[sec.through] || PLACES.chinchilla; const [x, y] = toMga(lon, lat); this.section.azimuth = sec.azimuth; this.section.offset = this._offsetFor(sec.azimuth, x, y); this.section.width = sec.width || 40; this._setCut(sec.mode, false) }
    else if (this.section.mode !== 'off') this._setCut('off', false)
    // overlays
    if (this.overlays) {
      this.overlays.setMany(st.overlays)
      for (const k of ['csg', 'wu', 'reg']) this.overlays.set3D(k, !!(st.d3 && st.d3[k]))
      const yr = st.year ?? st.csgYear ?? 9999
      this.overlays.setYear(yr); $('#year').value = Math.min(2025, yr); $('#year-val').textContent = yr < 9999 ? yr : 2025
      this.overlays.setShowPlanned(!!st.showPlanned); $('#tg-planned').checked = !!st.showPlanned
      this.overlays.setWellSize(st.wellSize || 120); this.overlays.setSizeByVolume(!!st.sizeByVolume)
      if (st.wuStyle && this.overlays.pointMode.wu !== st.wuStyle) this.overlays.styleWu(st.wuStyle)
      if (st.regStyle && this.overlays.pointMode.reg !== st.regStyle) this.overlays.styleReg(st.regStyle)
      if (st.csgStyle && this.overlays.pointMode.csg !== st.csgStyle) { this.overlays.styleCsg(st.csgStyle); $$('#csg-style button').forEach(b => b.classList.toggle('active', b.dataset.csg === st.csgStyle)) }
      this.overlays.setRegFilter(st.regAffectedOnly !== false); $('#tg-allbores').checked = st.regAffectedOnly === false
      $$('#overlay-ctls [data-ov]').forEach(cb => { cb.checked = !!this.overlays.visible[cb.dataset.ov] })
    }
    this._applying = false
    // camera
    const cam = c.camera || { preset: 'overview' }
    const ctl = this.viewer.controls, prev = ctl.smoothTime; ctl.smoothTime = cam.slow ? 1.4 : 0.8
    const done = () => { ctl.smoothTime = prev }
    const p = cam.preset ? this.preset(cam.preset) : this.cameraTo(cam)
    if (p && p.then) p.then(done, done); else done()
    setTimeout(done, 3000)
  }
  _offsetFor(az, x, y) { const a = az * Math.PI / 180; const nx = Math.cos(a), ny = -Math.sin(a); return nx * (x - this.model.cx) / 1000 + ny * (y - this.model.cy) / 1000 }

  /** Animate the explode gap from a far-apart stack to the current value (layers assemble). */
  assemble(dur = 2000) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null
    const to = this.state.explode, from = Math.max(to, 120)
    this.model.setExplode(from)
    const start = performance.now(); let alive = true
    this.viewer.holdAnimation(true)
    const tick = () => {
      if (!alive) return
      const t = Math.min(1, (performance.now() - start) / dur); const e = 1 - Math.pow(1 - t, 3)
      this.model.setExplode(from + (to - from) * e)
      if (t < 1) requestAnimationFrame(tick); else { this.viewer.holdAnimation(false); this._updateStats() }
    }
    requestAnimationFrame(tick)
    const cancel = () => { if (!alive) return; alive = false; this.viewer.holdAnimation(false); this.model.setExplode(to) }
    this._cancelAnim = cancel
    return cancel
  }
  /** Animate the CSG time-lapse year. */
  timelapse(from, to, ms = 10000, onDone) {
    if (!this.overlays) return null
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) { this.overlays.setYear(to); onDone && onDone(); return null }
    const start = performance.now(); let alive = true, last = -1
    this.viewer.holdAnimation(true)
    const tick = () => {
      if (!alive) return
      const t = Math.min(1, (performance.now() - start) / ms); const y = Math.floor(from + (to - from) * t)
      if (y !== last) { last = y; this.overlays.setYear(y); $('#year').value = y; $('#year-val').textContent = y; this.hud.setReadout(`CSG wells producing by ${y}`) }
      if (t < 1) requestAnimationFrame(tick); else { this.viewer.holdAnimation(false); this.hud.setReadout(''); onDone && onDone() }
    }
    requestAnimationFrame(tick)
    const cancel = () => { if (!alive) return; alive = false; this.viewer.holdAnimation(false); this.hud.setReadout(''); this.overlays.setYear(9999) }
    this._cancelAnim = cancel
    return cancel
  }
  countUp(el, v, format) { countUp(el, v, { format: format || ((x) => Math.round(x).toLocaleString('en-AU')) }) }
  /** A representative affected bore for the story's example chart: crosses 5 m in the next few years. */
  exampleBoreRN() {
    const s = this.boreSeries; if (!s) return null
    let best = null, bd = Infinity
    for (let i = 0; i < s.n; i++) { const y5 = s.year5[i], m = s.maxP50[i]; if (!y5 || m < 8 || m > 25) continue; const d = Math.abs(y5 - 2028); if (d < bd) { bd = d; best = s.rn[i] } }
    return best ?? s.rn[0]
  }

  // ---------------------------------------------------------------- state API
  reset() {
    this.model.setAllVisible(true); for (const L of this.model.layers.values()) if (L.opacity !== 1) this.model.setOpacity(L.k, 1)
    this.setMode('formation'); this.setContour(0); this.setExplode(0); this.setExaggeration(12)
    this.section.setMode('off'); $$('#cut-seg button').forEach(b => b.classList.toggle('active', b.dataset.cut === 'off')); this._cutControls('off')
    this.probe.clear(); this.setProbe(false); this.setGhost(false); if (this.xray) this.setXray(false)
    this.setSurface(false); this.setSurfaceOpacity(1)
    if (this.overlays) {
      this.overlays.setMany({ cma: true, towns: true, tenures: false, mines: false, mineLabels: false, basins: false, rivers: false, highways: false, csg: false, wu: false, reg: false }); this.overlays.setYear(9999); this.overlays.setShowPlanned(false)
      for (const k of ['csg', 'wu', 'reg']) this.overlays.set3D(k, false); this.overlays.setWellSize(120); this.overlays.setSizeByVolume(false)
    }
  }
  setExaggeration(e) { this.state.exag = e; this.model.setExaggeration(e); $('#exag').value = e; $('#exag-val').textContent = `${e}×`; $('#exag-badge').textContent = `${e}× vertical`; this.viewer.requestRender() }
  setExplode(km) { this.state.explode = km; this.model.setExplode(km); $('#explode').value = km; $('#explode-val').textContent = `${km} km`; this.viewer.requestRender() }
  setMode(mode, range) {
    if (mode === 0 || mode === '0') mode = 'formation'
    const isPalette = typeof mode === 'string' && isNaN(Number(mode))
    if (!isPalette) mode = Number(mode)
    this.mode = mode
    const m = isPalette ? MODE.LAYER : mode
    if (isPalette) this.model.setPalette(mode)
    const r = range || (m === MODE.ELEV ? [this.manifest.zRange[0], this.manifest.zRange[1]] : m === MODE.THICK ? [0, 800] : [0, 1])
    const ramp = m === MODE.THICK ? 'thick' : 'batlow'
    this.model.setRamp(rampTexture(ramp)); this.model.setMode(m, r)
    this.panel.setMode(m, r, ramp)
    $$('#mode-seg button').forEach(b => b.classList.toggle('active', String(b.dataset.mode) === String(mode)))
    this.viewer.requestRender()
  }
  setContour(idx) { this.contourIdx = idx; const m = CONTOURS[idx]; this.model.setContour(m); $('#contour').value = idx; $('#contour-val').textContent = m ? `${m} m` : 'off'; this.viewer.requestRender() }
  setProbe(on) { this.probe.setEnabled(on); $('#tg-probe').checked = on; if (on) this._showTab('probe') }
  setGhost(on) { this.ghost = on; for (const L of this.model.layers.values()) this.model.setOpacity(L.k, on ? 0.18 : 1); $('#fence-ghost').classList.toggle('active', on); this.viewer.requestRender() }
  setXray(on) { this.xray = on; for (const L of this.model.layers.values()) this.model.setOpacity(L.k, on ? 0.22 : 1); $('#tg-xray').checked = on; this.viewer.requestRender() }
  /** Surface mode: the ground footprint over the model area, so overlays read when the layers are hidden. */
  setSurface(on) {
    this.surface = !!on
    this.context.setSurface(this.surface)
    const cb = $('#tg-surface'); if (cb) cb.checked = this.surface
    this.viewer.requestRender(); this._syncUrlSoon()
  }
  /** Footprint opacity (0.15..1): below 1 the surface is translucent so columns under it read from above. */
  setSurfaceOpacity(a) { this.context.setSurfaceOpacity(a); this.viewer.requestRender() }

  // ---------------------------------------------------------------- camera
  /** Generic camera: look at (x,y,z world km) from distance along azimuth (deg clockwise from north) and elevation (deg). */
  cameraTo({ x = 0, y = 0, z = 0, dz = 0, place, dist = 300, az = 160, el = 35, transition = true }) {
    if (place) { const [lon, lat] = PLACES[place]; const [mx, my] = toMga(lon, lat); x = (mx - this.model.cx) / 1000; y = (my - this.model.cy) / 1000; if (this.overlays) z = this.overlays.groundKm(x, y) * this.model.exag }
    z += dz
    const a = az * Math.PI / 180, e = el * Math.PI / 180
    const px = x + Math.sin(a) * Math.cos(e) * dist, py = y + Math.cos(a) * Math.cos(e) * dist, pz = z + Math.sin(e) * dist
    return this.viewer.controls.setLookAt(px, py, pz, x, y, z, transition)
  }
  preset(name, transition = true) {
    const box = this._modelBox(); const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3())
    const ctl = this.viewer.controls
    const look = (px, py, pz, tx = c.x, ty = c.y, tz = c.z) => ctl.setLookAt(px, py, pz, tx, ty, tz, transition)
    switch (name) {
      case 'overview': return look(c.x + s.x * 0.25, c.y - s.y * 1.05, s.y * 0.75)
      case 'cover': return look(c.x + s.x * 0.95, c.y - s.y * 1.15, s.y * 0.55, c.x, c.y + s.y * 0.05, c.z)
      case 'north': return look(c.x, c.y + s.y * 1.1, s.y * 0.7)
      case 'south': return look(c.x, c.y - s.y * 1.1, s.y * 0.7)
      case 'top': return look(c.x, c.y - 0.001, s.y * 1.25)
      case 'explode': {
        const wb = this.model.worldBox(); const wc = wb.getCenter(new THREE.Vector3()), ws = wb.getSize(new THREE.Vector3())
        const d = Math.max(ws.x, ws.y, ws.z * 1.35) * 2.0
        return look(wc.x + d * 0.55, wc.y - d * 0.95, wc.z + d * 0.22, wc.x, wc.y, wc.z - ws.z * 0.04)
      }
      case 'coal': {
        const wb = this.model.worldBox(); const wc = wb.getCenter(new THREE.Vector3()), ws = wb.getSize(new THREE.Vector3())
        const d = Math.max(ws.x, ws.y, ws.z) * 1.55
        return look(wc.x + d * 0.75, wc.y - d * 0.72, wc.z + d * 0.5, wc.x, wc.y, wc.z)
      }
      case 'gasfields': return this.cameraTo({ place: 'miles', dist: 330, az: 150, el: 48, transition })
      case 'pressure': return this.cameraTo({ place: 'chinchilla', dist: 185, az: 202, el: 11, dz: -12, transition })
      case 'condamine-cut': return this.cameraTo({ place: 'cecilplains', dist: 95, az: 188, el: 16, dz: -9, transition })
      case 'subsidence': return this.cameraTo({ place: 'cecilplains', dist: 150, az: 215, el: 30, transition })
      case 'condamine': return this.cameraTo({ place: 'dalby', dist: 190, az: 150, el: 40, transition })
      case 'condamine-low': return this.cameraTo({ place: 'cecilplains', dist: 120, az: 200, el: 24, transition })
      case 'trough': { const [x, y] = [771000, 7120500]; const tx = (x - this.model.cx) / 1000, ty = (y - this.model.cy) / 1000; return look(tx + 120, ty - 260, 150, tx, ty, -3 * this.model.exag) }
      case 'trough-cut': { const [x, y] = [771000, 7120500]; const tx = (x - this.model.cx) / 1000, ty = (y - this.model.cy) / 1000; return look(tx + 60, ty - 330, 120, tx, ty, -3.5 * this.model.exag) }
    }
  }
  flyToLayer(k, from = 'southeast') {
    const box = this.model.layerWorldBox(k); if (!box) return
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3())
    const d = Math.max(s.x, s.y) * 1.15
    const dir = from === 'southeast' ? [0.6, -0.8] : [0.2, -1]
    this.viewer.controls.setLookAt(c.x + dir[0] * d, c.y + dir[1] * d, c.z + d * 0.7, c.x, c.y, c.z, true)
  }
  cutPreset(name) {
    const sec = this.section
    if (name === 'ew-trough') { sec.azimuth = 90; sec.offset = this._offsetFor(90, 771000, 7120500) }
    else if (name === 'ns-condamine') { const [x, y] = toMga(151.26, -27.18); sec.azimuth = 0; sec.offset = this._offsetFor(0, x, y) }
    else if (name === 'nw-se') { sec.azimuth = 135; sec.offset = 0 }
    this._setCut('slice')
  }

  // ---------------------------------------------------------------- UI wiring
  _wireUI() {
    $$('.tab').forEach(t => t.addEventListener('click', () => this._showTab(t.dataset.tab)))
    $('#panel-collapse').addEventListener('click', () => this._togglePanel(false))
    $('#panel-open').addEventListener('click', () => this._togglePanel(true))
    $$('#mode-switch button').forEach(b => b.addEventListener('click', () => b.dataset.appmode === 'story' ? this.enterStory(Math.max(0, this.story.i)) : this.enterExplore()))
    // layers
    $('#layers-all').addEventListener('click', () => this.model.setAllVisible(true))
    $('#layers-none').addEventListener('click', () => this.model.setAllVisible(false))
    $('#layers-surat').addEventListener('click', () => { for (const L of this.model.layers.values()) this.model.setVisible(L.k, L.k <= 16) })
    $('#layers-bowen').addEventListener('click', () => { for (const L of this.model.layers.values()) this.model.setVisible(L.k, L.k >= 17) })
    // view
    $('#exag').addEventListener('input', (e) => this.setExaggeration(Number(e.target.value)))
    $('#explode').addEventListener('input', (e) => this.setExplode(Number(e.target.value)))
    $$('#mode-seg button').forEach(b => b.addEventListener('click', () => this.setMode(b.dataset.mode)))
    $('#contour').addEventListener('input', (e) => this.setContour(Number(e.target.value)))
    $('#tg-terrain').addEventListener('change', (e) => this.context.setTerrainVisible(e.target.checked))
    $('#tg-towns').addEventListener('change', (e) => { if (this.overlays) this.overlays.set('towns', e.target.checked); else this.context.setTownsVisible(e.target.checked) })
    $('#tg-grid').addEventListener('change', (e) => this.context.setGridVisible(e.target.checked))
    $('#tg-faults').addEventListener('change', (e) => this._setFaults(e.target.checked))
    $('#tg-xray').addEventListener('change', (e) => this.setXray(e.target.checked))
    $$('#basemap-seg button').forEach(b => b.addEventListener('click', () => { $$('#basemap-seg button').forEach(x => x.classList.toggle('active', x === b)); this.context.setBasemap(b.dataset.bm) }))
    $('#tg-ao').addEventListener('change', (e) => this.viewer.setAO(e.target.checked))
    $('#tg-shadows').addEventListener('change', (e) => this.viewer.setShadows(e.target.checked))
    $('#tg-shadows').checked = !isMobile; $('#tg-ao').checked = !isMobile
    $('#tg-hires').addEventListener('change', (e) => { if (e.target.checked) this._loadHires() })
    $$('#presets .chip').forEach(b => b.addEventListener('click', () => this.preset(b.dataset.preset)))
    // OGIA overlays
    $$('#overlay-ctls [data-ov]').forEach(cb => cb.addEventListener('change', () => { if (!this.overlays) return; this.overlays.set(cb.dataset.ov, cb.checked); if (cb.dataset.ov === 'mines') this.overlays.set('mineLabels', cb.checked); this._syncUrlSoon() }))
    $('#tg-planned').addEventListener('change', (e) => this.overlays && this.overlays.setShowPlanned(e.target.checked))
    $('#tg-allbores').addEventListener('change', (e) => this.overlays && this.overlays.setRegFilter(!e.target.checked))
    $('#year').addEventListener('input', (e) => { const y = Number(e.target.value); $('#year-val').textContent = y; if (this.overlays) this.overlays.setYear(y >= 2025 ? 9999 : y) })
    $$('#csg-style button').forEach(b => b.addEventListener('click', () => { $$('#csg-style button').forEach(x => x.classList.toggle('active', x === b)); this.overlays && this.overlays.styleCsg(b.dataset.csg) }))
    // cut
    $$('#cut-seg button').forEach(b => b.addEventListener('click', () => this._setCut(b.dataset.cut)))
    $('#azimuth').addEventListener('input', (e) => { this.section.setAzimuth(Number(e.target.value)); this._azLabel() })
    $('#offset').addEventListener('input', (e) => this.section.setOffset(Number(e.target.value)))
    $('#width').addEventListener('input', (e) => { this.section.setWidth(Number(e.target.value)); $('#width-val').textContent = `${e.target.value} km` })
    $('#fence-clear').addEventListener('click', () => { this.section.clearFence(); this.fenceDrawing = true })
    $('#fence-ghost').addEventListener('click', () => this.setGhost(!this.ghost))
    $$('#cut-presets .chip').forEach(b => b.addEventListener('click', () => this.cutPreset(b.dataset.cutpreset)))
    $('#s2d-close').addEventListener('click', () => this._setCut('off'))
    // probe
    $('#tg-probe').addEventListener('change', (e) => this.setProbe(e.target.checked))
    $('#probe-clear').addEventListener('click', () => this.probe.clear())
    $('#probe-copy').addEventListener('click', () => this._copyProbe())
    this.probe.addEventListener('probe', (e) => this._renderProbe(e.column))
    this.probe.addEventListener('cleared', () => { $('#probe-out').innerHTML = '<div class="probe-empty">No probe yet.</div>'; $('#probe-copy').disabled = true })
    // top bar
    $('#btn-share').addEventListener('click', () => this._share())
    $('#btn-shot').addEventListener('click', () => this._screenshot())
    $('#btn-full').addEventListener('click', () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
    $('#btn-help').addEventListener('click', () => this._help(true))
    $('#help-close').addEventListener('click', () => this._help(false))
    $('#help').addEventListener('click', (e) => { if (e.target === $('#help')) this._help(false) })
    // clicks on the model: points first (bore / well detail), then fence vertices
    const canvas = this.viewer.canvas; let down = null
    canvas.addEventListener('pointerdown', (e) => { if (e.button === 0) down = { x: e.clientX, y: e.clientY, t: performance.now() } })
    canvas.addEventListener('pointerup', (e) => {
      if (!down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null
      if (moved > 6 || dt > 600) return
      const hitPt = this._pickPoint(e.clientX, e.clientY, isMobile ? 18 : 10)
      if (hitPt) { this._openPoint(hitPt); return }
      if (this.section.mode !== 'fence' || !this.fenceDrawing) return
      const p = this._rayToModel(e.clientX, e.clientY); if (!p) return
      this.section.addFencePoint({ x: p.x, y: p.y })
    })
    canvas.addEventListener('dblclick', () => { if (this.section.mode === 'fence') this.fenceDrawing = false })
    if (isMobile) this._togglePanel(false)
  }
  _showTab(name) { $$('.tab').forEach(t => { const on = t.dataset.tab === name; t.classList.toggle('active', on); t.setAttribute('aria-selected', on) }); $$('.tabpane').forEach(p => p.classList.toggle('active', p.dataset.pane === name)); this._togglePanel(true) }
  _togglePanel(open) { $('#panel').classList.toggle('collapsed', !open); $('#panel-open').hidden = open; $('#panel-collapse').setAttribute('aria-expanded', open) }
  _help(open) { const d = $('#help'); if (open) { this._updateStats(); if (!d.open) d.showModal() } else if (d.open) d.close() }
  _azLabel() { const a = this.section.azimuth; const names = { 0: 'N–S', 45: 'NE–SW', 90: 'E–W', 135: 'NW–SE' }; const near = Object.keys(names).map(Number).find(x => Math.abs(x - a) < 3); $('#az-val').textContent = near !== undefined ? names[near] : `${a}°` }
  _cutControls(mode) { $('#cut-plane-ctls').hidden = !(mode === 'slice' || mode === 'slab'); $('#width-ctl').hidden = mode !== 'slab'; $('#cut-fence-ctls').hidden = mode !== 'fence' }
  _setCut(mode, showTab = true) {
    $$('#cut-seg button').forEach(b => b.classList.toggle('active', b.dataset.cut === mode))
    this._cutControls(mode)
    const [lo, hi] = this.section.offsetRange(); $('#offset').min = lo.toFixed(0); $('#offset').max = hi.toFixed(0)
    $('#azimuth').value = this.section.azimuth; $('#offset').value = this.section.offset; $('#width').value = this.section.width; this._azLabel()
    this.fenceDrawing = mode === 'fence'
    if (mode !== 'fence' && this.ghost) this.setGhost(false)
    this.section.setMode(mode)
    if (mode !== 'off' && showTab && this.appMode === 'explore') this._showTab('cut')
  }
  _onSectionChange() {
    const p = this.section.profile, sec = this.section
    const title = sec.mode === 'fence' ? 'Fence diagram' : sec.mode === 'slab' ? `Slab · ${$('#az-val').textContent} · profile on the ${fmt(sec.offset - sec.width / 2, 1)} km face (slab ${fmt(sec.offset - sec.width / 2, 1)} to ${fmt(sec.offset + sec.width / 2, 1)} km)` : `Slice · ${$('#az-val').textContent} · ${fmt(sec.offset, 1)} km`
    const show = !!(p && p.segments.length) && this.appMode === 'explore'
    this.section2d.setProfile(show ? p : null, title)
    document.body.classList.toggle('has-section', show)
    $('#offset').value = this.section.offset; $('#off-val').textContent = `${fmt(this.section.offset, 1)} km`
    this.viewer.requestRender(); this._syncUrlSoon()
  }
  _onSectionHover(hit, pos) {
    for (const L of this.model.layers.values()) this.model.setHighlight(L.k, !!hit && hit.k === L.k)
    this.viewer.requestRender()
    $('#s2d-hint').textContent = hit ? `${byK[hit.k].name}: top ${fmt(hit.zt * 1000)} m, base ${fmt(hit.zb * 1000)} m, thickness ${fmt((hit.zt - hit.zb) * 1000)} m at ${fmt(hit.s, 1)} km` : (pos ? `${fmt(pos.s, 1)} km, ${fmt(pos.z * 1000)} m AHD` : 'Hover for formation and depth')
  }
  _ray(clientX, clientY) {
    const r = this.viewer.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.viewer.camera); ray.firstHitOnly = true
    return ray
  }
  _rayToModel(clientX, clientY) {
    const ray = this._ray(clientX, clientY)
    const hit = this.model.pick(ray), fp = this._footprintHit(ray)
    if (hit && (!fp || hit.distance <= fp.distance)) return hit.point
    if (fp) return fp.point
    const p = new THREE.Vector3(); if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p)) return p
    return null
  }
  /** Nearest unclipped hit on the surface footprint (surface mode), or null. */
  _footprintHit(ray) {
    const fp = this.context.footprint; if (!fp || !fp.visible) return null
    const planes = this.model.clipPlanes, prev = ray.firstHitOnly
    ray.firstHitOnly = planes.length === 0 && prev !== false
    const hits = ray.intersectObject(fp, false); ray.firstHitOnly = prev
    for (const h of hits) { let clipped = false; for (const p of planes) if (p.distanceToPoint(h.point) < -1e-6) { clipped = true; break } if (!clipped) return h }
    return null
  }
  /** Ground point under the cursor: the model layers, the surface footprint, or the terrain outside the model. */
  _groundUnder(clientX, clientY, ray = this._ray(clientX, clientY)) {
    const hit = this.model.pick(ray), fp = this._footprintHit(ray)
    if (hit && (!fp || hit.distance <= fp.distance)) return hit.point
    if (fp) return fp.point
    if (this.context.terrain) { const t = ray.intersectObject(this.context.terrain, false)[0]; if (t) return t.point }
    return null
  }
  /** Point feature under the cursor as { key, index, dist }: columns by ray when a set is in 3D, sprites by nearest point on the ground. */
  _pickPoint(clientX, clientY, px = 10) {
    if (!this.overlays) return null
    const ray = this._ray(clientX, clientY)
    const g = this._groundUnder(clientX, clientY, ray)
    const cam = this.viewer.camera, dist = g ? cam.position.distanceTo(g) : this.viewer.controls.distance
    const kmPerPx = 2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / this.viewer.container.clientHeight
    const radius = px * kmPerPx
    let best = null
    if (this.overlays.any3D()) { const c = this.overlays.pick(ray, radius * 0.5); if (c) best = { key: c.key, index: c.index, dist: 0, point: c.point } }
    if (!g) return best
    for (const key of ['reg', 'csg', 'wu']) { if (this.overlays.is3D(key)) continue; const n = this.overlays.nearest(key, g.x, g.y, radius); if (n && (!best || n.dist < best.dist)) best = { key, ...n } }
    return best
  }
  _openPoint(hit) {
    this.overlays.setSelected(hit.key, hit.index)
    if (hit.key === 'reg') this.borePanel.showRegister(hit.index)
    else if (hit.key === 'wu') this.borePanel.showWaterUse(hit.index)
    else this.borePanel.showCsg(hit.index)
  }
  _pointLabel(hit) {
    const D = this.data, L = D.lookups
    if (hit.key === 'reg') { const P = D.points.reg, i = hit.index; const cat = L.cat[P.cat[i]]; return { color: CAT_COLORS[P.cat[i]], title: `Bore RN ${P.rn[i]}`, sub: `${L.regFormations[P.form[i]]} · ${cat === 'Not listed' ? 'not predicted to be affected' : cat}` } }
    if (hit.key === 'wu') { const P = D.points.wu, i = hit.index; return { color: '#4cc9f0', title: `Water supply bore RN ${P.rn[i]}`, sub: `${L.wuFormations[P.form[i]]} · ${fmt(P.ml[i])} ML on record` } }
    const P = D.points.csg, i = hit.index; return { color: OP_COLORS[P.op[i]] || '#8d99ae', title: P.planned[i] ? 'Planned CSG well' : 'CSG well', sub: `${L.operators[P.op[i]] || 'Other'} · ${L.basins[P.basin[i]]}${P.first[i] ? ` · since ${P.first[i]}` : ''}` }
  }
  _setFaults(on) {
    if (!this.faultGroup) {
      this.faultGroup = new THREE.Group(); this.faultGroup.name = 'faults'
      const lod = this.model.lod, g = this.model.grid
      const mat = new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide })
      for (const L of lod.layers) {
        if (!L.fault) continue
        const pos = [], idx = []
        for (let j = 0; j < g.nyc; j++) for (let i = 0; i < g.nxc; i++) {
          if (!L.fault[j * g.nxc + i]) continue
          const n = j * g.nxn + i, corners = [n, n + 1, n + g.nxn + 1, n + g.nxn]
          if (corners.some(c => !Number.isFinite(L.top[c]))) continue
          const base = pos.length / 3
          for (const c of corners) pos.push(g.X[c], g.Y[c], L.top[c] / 1000 + 0.002)
          idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
        }
        if (!pos.length) continue
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); geo.setIndex(idx); geo.computeBoundingSphere()
        const mesh = new THREE.Mesh(geo, mat); mesh.name = `fault-${L.k}`; mesh.userData.fault = true; mesh.renderOrder = 3
        this.model.layers.get(L.k).group.add(mesh)
      }
    }
    this.model.root.traverse(o => { if (o.userData.fault) o.visible = on })
    this.viewer.requestRender()
  }

  // ---------------------------------------------------------------- hover
  _wireHover() {
    const chip = $('#hover-chip'); let last = 0, hoverK = null
    const canvas = this.viewer.canvas
    canvas.addEventListener('pointermove', (e) => {
      if (isMobile) return
      const now = performance.now(); if (now - last < 40) return; last = now
      if (e.buttons) { chip.hidden = true; return }
      // points take priority
      const pt = this._pickPoint(e.clientX, e.clientY, 9)
      if (pt) {
        if (hoverK !== null) { this.model.setHighlight(hoverK, false); hoverK = null; this.viewer.requestRender() }
        const lab = this._pointLabel(pt)
        chip.innerHTML = `<i style="background:${lab.color}"></i><span>${lab.title}<small class="sub">${lab.sub}</small></span>`
        chip.style.left = `${e.clientX}px`; chip.style.top = `${e.clientY}px`; chip.hidden = false; canvas.style.cursor = 'pointer'
        return
      }
      canvas.style.cursor = ''
      const ray = this._ray(e.clientX, e.clientY)
      const hit = this.model.pick(ray)
      if (hoverK !== null && (!hit || hit.k !== hoverK)) { this.model.setHighlight(hoverK, false); hoverK = null; this.viewer.requestRender() }
      if (!hit) { chip.hidden = true; return }
      if (hoverK !== hit.k) { hoverK = hit.k; this.model.setHighlight(hit.k, true); this.viewer.requestRender() }
      const f = byK[hit.k]
      const localZ = (hit.point.z / this.model.exag - this.model.explodeOffsetKm(hit.k)) * 1000
      const x = hit.point.x * 1000 + this.model.cx, y = hit.point.y * 1000 + this.model.cy
      const col = this.model.grid.column(x, y)
      const depth = col && Number.isFinite(col.ground) ? col.ground - localZ : NaN
      const Lc = col && col.layers.find(l => l.k === hit.k)
      chip.innerHTML = `<i style="background:${this.model.layerColor(hit.k)}"></i><span>${f.k} · ${f.name}</span><small>${fmt(localZ)} m AHD${Number.isFinite(depth) && depth > 1 ? ` · ${fmt(depth)} m deep` : ''}${Lc && Lc.active ? ` · ${fmt(Lc.thick)} m thick` : ''}</small>`
      chip.style.left = `${e.clientX}px`; chip.style.top = `${e.clientY}px`; chip.hidden = false
      const [lon, lat] = toLonLat(x, y)
      this.hud.setReadout(`E ${fmt(x)}  N ${fmt(y)}\n${Math.abs(lat).toFixed(4)}°S, ${lon.toFixed(4)}°E`)
    })
    canvas.addEventListener('pointerleave', () => { chip.hidden = true; canvas.style.cursor = ''; if (hoverK !== null) { this.model.setHighlight(hoverK, false); hoverK = null; this.viewer.requestRender() } })
  }

  // ---------------------------------------------------------------- keys
  _wireKeys() {
    addEventListener('keydown', (e) => {
      if (e.target.matches('input, textarea')) return
      const k = e.key.toLowerCase()
      const presets = ['overview', 'north', 'south', 'top', 'trough', 'condamine']
      if (k === 't') { this.appMode === 'story' ? this.enterExplore() : this.enterStory(Math.max(0, this.story.i)); e.preventDefault(); return }
      if (k === '?') { this._help(!$('#help').open); e.preventDefault(); return }
      if (k === 'escape') { this._help(false); this.borePanel.hide(); if (this.section.mode === 'fence') this.section.clearFence(); e.preventDefault(); return }
      if (this.appMode === 'story') return   // the story engine owns the arrows and space
      if (/^[1-6]$/.test(k)) this.preset(presets[Number(k) - 1])
      else if (k === 's') this._setCut(this.section.mode === 'slice' ? 'off' : 'slice')
      else if (k === 'b') this._setCut(this.section.mode === 'slab' ? 'off' : 'slab')
      else if (k === 'f' && !e.metaKey && !e.ctrlKey) this._setCut(this.section.mode === 'fence' ? 'off' : 'fence')
      else if (k === 'p') this.setProbe(!this.probe.enabled)
      else if (k === 'e') this.setExplode(this.state.explode > 0 ? 0 : 40)
      else if (k === '[') this.setExaggeration(Math.max(1, this.state.exag - 1))
      else if (k === ']') this.setExaggeration(Math.min(40, this.state.exag + 1))
      else if (k === 'arrowleft' || k === 'arrowright') {
        if (this.section.mode === 'slice' || this.section.mode === 'slab') { const [lo, hi] = this.section.offsetRange(); this.section.setOffset(Math.min(hi, Math.max(lo, this.section.offset + (k === 'arrowright' ? 5 : -5)))) }
        else return
      }
      else if (k === 'h') this._togglePanel($('#panel').classList.contains('collapsed'))
      else if (k === 'enter') { if (this.section.mode === 'fence') this.fenceDrawing = false }
      else return
      e.preventDefault()
    })
  }

  // ---------------------------------------------------------------- probe output
  _renderProbe(col) {
    const [lon, lat] = toLonLat(col.x, col.y)
    const rows = col.layers.map(L => {
      const f = byK[L.k]
      if (!L.active) return `<div class="probe-row absent"><span class="bar" style="background:${f.color}"></span><div class="nm">${f.name}<small>absent</small></div><span class="v">–</span><span class="v">–</span></div>`
      const depthTop = col.ground - L.top
      return `<div class="probe-row" title="${f.name}: top ${fmt(L.top)} m AHD, base ${fmt(L.bot)} m AHD"><span class="bar" style="background:${f.color}"></span><div class="nm">${f.name}<small>${fmt(depthTop)} m deep · ${fmt(L.thick)} m thick</small></div><span class="v">${fmt(L.top)}</span><span class="v">${fmt(L.bot)}</span></div>`
    }).join('')
    $('#probe-out').innerHTML = `<div class="probe-head">E <b>${fmt(col.x)}</b> N <b>${fmt(col.y)}</b> (MGA55)<br>${Math.abs(lat).toFixed(4)}°S ${lon.toFixed(4)}°E · ground <b>${fmt(col.ground)} m AHD</b><div class="probe-cols"><span>formation</span><span>top · base (m AHD)</span></div></div>${rows}`
    $('#probe-copy').disabled = false
    this._showTab('probe')
  }
  _copyProbe() {
    const col = this.probe.column; if (!col) return
    const lines = ['formation,k,top_mAHD,base_mAHD,thickness_m,depth_to_top_m']
    for (const L of col.layers) if (L.active) lines.push(`"${byK[L.k].name}",${L.k},${L.top.toFixed(1)},${L.bot.toFixed(1)},${L.thick.toFixed(1)},${(col.ground - L.top).toFixed(1)}`)
    navigator.clipboard.writeText(`# E ${col.x.toFixed(0)} N ${col.y.toFixed(0)} MGA55, ground ${col.ground.toFixed(1)} m AHD\n${lines.join('\n')}`).then(() => this._toast('Borehole copied as CSV'))
  }

  // ---------------------------------------------------------------- misc
  _toast(msg) { let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); Object.assign(t.style, { position: 'absolute', left: '50%', top: '18px', transform: 'translateX(-50%)', background: 'var(--glass-strong)', border: '1px solid var(--line-strong)', borderRadius: '10px', padding: '8px 14px', zIndex: 50, fontSize: '13px', transition: 'opacity .3s', maxWidth: 'min(520px, 90vw)', textAlign: 'center' }); document.body.appendChild(t) } t.textContent = msg; t.style.opacity = 1; clearTimeout(this._toastT); this._toastT = setTimeout(() => t.style.opacity = 0, 3200) }
  _share() {
    this._syncUrl()
    const data = { title: 'Surat Underground', text: 'Beneath the Surat: groundwater, gas and the people who watch it', url: location.href }
    if (isMobile && navigator.share && (!navigator.canShare || navigator.canShare(data))) { navigator.share(data).catch(() => {}); return }
    navigator.clipboard.writeText(location.href).then(() => this._toast('Link copied'), () => this._toast('Copy failed: the link is in the address bar'))
  }
  _screenshot() {
    const url = this.viewer.screenshot()
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const ctx = c.getContext('2d')
      const grad = ctx.createRadialGradient(img.width * 0.7, img.height * 0.1, 0, img.width * 0.7, img.height * 0.1, img.width * 1.1)
      grad.addColorStop(0, '#141d33'); grad.addColorStop(0.45, '#0b1120'); grad.addColorStop(1, '#05080f')
      ctx.fillStyle = grad; ctx.fillRect(0, 0, img.width, img.height)
      ctx.drawImage(img, 0, 0)
      const pad = Math.round(img.width * 0.012), fs = Math.max(12, Math.round(img.width * 0.011))
      const lines = ['Surat Underground · OGIA 2017 Surat CMA geological model and OGIA public data (UWIR 2025)', `GDA94 / MGA zone 55 · elevations m AHD · vertical exaggeration ${this.state.exag}× · ${new Date().toISOString().slice(0, 10)}`]
      ctx.font = `${fs}px Inter, system-ui, sans-serif`; ctx.textBaseline = 'bottom'
      const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + pad * 2, h = fs * 2.6 + pad
      ctx.fillStyle = 'rgba(5,8,15,0.72)'; ctx.fillRect(img.width - w - pad, img.height - h - pad, w, h)
      ctx.fillStyle = '#e8edf5'; ctx.fillText(lines[0], img.width - w, img.height - pad - fs * 1.4)
      ctx.fillStyle = '#9aa6bb'; ctx.fillText(lines[1], img.width - w, img.height - pad - fs * 0.2)
      const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `surat-underground-${Date.now()}.png`; a.click()
      this._toast('Screenshot saved')
    }
    img.src = url
  }
  _updateStats() { let tris = 0, cells = 0; for (const L of this.model.layers.values()) if (L.counts) { tris += L.counts.tris; cells += L.counts.cells } $('#help-stats').textContent = `${this.model.lodId || ''} · ${fmt(cells)} cells · ${fmt(tris)} triangles` }

  // URL state --------------------------------------------------------------
  _syncUrlSoon() { clearTimeout(this._urlT); this._urlT = setTimeout(() => this._syncUrl(), 400) }
  _syncUrl() {
    if (this._applying) return
    const q = new URLSearchParams()
    if (this.kiosk) q.set('kiosk', '1')
    if (this.appMode === 'story') { q.set('v', 'story'); q.set('ch', String(Math.max(0, this.story.i))); history.replaceState(null, '', `#${q.toString()}`); return }
    q.set('v', 'explore')
    const c = this.viewer.controls, p = new THREE.Vector3(), t = new THREE.Vector3(); c.getPosition(p); c.getTarget(t)
    q.set('c', [p.x, p.y, p.z, t.x, t.y, t.z].map(v => v.toFixed(1)).join(','))
    q.set('e', this.state.exag); if (this.state.explode) q.set('x', this.state.explode)
    if (this.mode && this.mode !== 'formation') q.set('m', this.mode); if (this.contourIdx) q.set('k', this.contourIdx)
    const vis = [...this.model.layers.values()].map(L => L.visible ? '1' : '0').join(''); if (vis.includes('0')) q.set('l', vis)
    if (this.section.mode === 'slice' || this.section.mode === 'slab') q.set('s', `${this.section.mode},${this.section.azimuth},${this.section.offset.toFixed(1)},${this.section.width}`)
    if (this.probe.column) q.set('p', `${this.probe.column.x.toFixed(0)},${this.probe.column.y.toFixed(0)}`)
    if (this.overlays) { const on = Object.entries(this.overlays.visible).filter(([k, v]) => v && !['cma', 'towns'].includes(k)).map(([k]) => k); if (on.length) q.set('o', on.join('.')) }
    if (this.surface) q.set('sf', '1')
    history.replaceState(null, '', `#${q.toString()}`)
  }
  _applyUrlState() {
    const h = location.hash.slice(1); if (!h) return null
    const q = new URLSearchParams(h); this._applying = true
    const result = { mode: q.get('v') === 'explore' ? 'explore' : 'story', chapter: Number(q.get('ch') || 0) }
    try {
      if (result.mode === 'explore') {
        if (q.get('e')) this.setExaggeration(Number(q.get('e')))
        if (q.get('x')) this.state.explode = Number(q.get('x'))
        if (q.get('m')) this.setMode(q.get('m'))
        if (q.get('k')) this.setContour(Number(q.get('k')))
        if (q.get('l')) { const v = q.get('l'); [...this.model.layers.values()].forEach((L, i) => this.model.setVisible(L.k, v[i] !== '0')) }
        if (q.get('s')) { const [mode, az, off, w] = q.get('s').split(','); this.section.azimuth = Number(az); this.section.offset = Number(off); this.section.width = Number(w); this._setCut(mode, false) }
        if (q.get('c')) { const v = q.get('c').split(',').map(Number); this.viewer.controls.setLookAt(v[0], v[1], v[2], v[3], v[4], v[5], false); this._urlHadCamera = true }
        if (q.get('p')) { const [x, y] = q.get('p').split(',').map(Number); setTimeout(() => this.probe.probeXY(x, y), 50) }
        if (q.get('sf') === '1') this.setSurface(true)
        if (q.get('o') && this.overlays) { const on = {}; for (const k of q.get('o').split('.')) on[k] = true; this.overlays.setMany(on); $$('#overlay-ctls [data-ov]').forEach(cb => { cb.checked = !!this.overlays.visible[cb.dataset.ov] }) }
      }
    } catch (e) { console.warn('bad url state', e) }
    this._applying = false
    return result
  }
}

async function boot() {
  try {
    const manifest = await (await fetch(`${DATA_BASE}/manifest.json`)).json()
    const app = new App(manifest); window.app = app
    await app.load()
  } catch (e) {
    console.error(e)
    const s = document.querySelector('#loader-status'); if (s) s.textContent = `Failed to load: ${e.message}`
  }
}
boot()
