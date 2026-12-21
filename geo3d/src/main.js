import './style.css'
import * as THREE from 'three'
import { DATA_BASE } from './config.js'
import { Viewer } from './scene/viewer.js'
import { GeoModel, MODE } from './scene/model.js'
import { SectionTool } from './scene/section.js'
import { ProbeTool } from './scene/probe.js'
import { ContextLayer, toMga, toLonLat } from './scene/context.js'
import { OverlayLayer, HOLDER_COLORS, ALL_YEARS } from './scene/overlays.js'
import { LayerPanel } from './ui/layerPanel.js'
import { Section2D } from './ui/section2d.js'
import { Hud } from './ui/hud.js'
import { BorePanel, tidy } from './ui/borePanel.js'
import { DataPanel, OPERATOR_NAMES, MINE_STATUS_COLORS, BASIN_FILL_COLORS, CAT_LABELS } from './ui/dataPanel.js'
import { Timeline } from './ui/timeline.js'
import { countUp } from './ui/charts.js'
import { StoryEngine } from './story/engine.js'
import { CHAPTERS } from './story/chapters.js'
import { loadOverlays, loadBoreSeries } from './data/overlays.js'
import { FORMATIONS, byK } from './data/formations.js'
import { rampTexture } from './scene/material.js'
import { GroundDraw } from './scene/draw.js'
import { LidarLayer } from './scene/lidar.js'
import { LidarPanel } from './ui/lidarPanel.js'
import { toast } from './ui/util.js'
import { setTowns } from './ui/geocode.js'
import { BoreSearch } from './ui/boreSearch.js'
import { BoreCard } from './ui/boreCard.js'
import { AreaStats } from './ui/areaStats.js'
import { NearLabels } from './scene/nearLabels.js'

const $ = (s) => document.querySelector(s)
const $$ = (s) => [...document.querySelectorAll(s)]
const isMobile = matchMedia('(pointer: coarse)').matches || innerWidth < 860
const CONTOURS = [0, 50, 100, 200, 500, 1000]
const fmt = (v, d = 0) => Number.isFinite(v) ? v.toLocaleString('en-AU', { maximumFractionDigits: d, minimumFractionDigits: d }) : '·'
const POINT_KEYS = ['csg', 'wu', 'reg']
const STYLES = { csg: ['operator', 'basin', 'formation'], wu: ['formation', 'volume'], reg: ['category', 'purpose'] }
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
    this.dataPanel = new DataPanel({ root: $('[data-pane="data"]'), legendEl: $('#legend'), app: this, layerPanel: this.panel })
    // the bore search card, the register categories and the impact areas (D13); init() once the data is in
    try { this.boreSearch = new BoreSearch({ app: this }) } catch (e) { console.error('bore search failed', e); this.boreSearch = null }
    try { this.boreCard = new BoreCard({ app: this }) } catch (e) { console.error('bore card failed', e); this.boreCard = null }
    this.timeline = null
    // how a point set is drawn when its row is turned on by hand: the CSG wells as columns, the 30,000 bore sets flat
    this.pref3D = { csg: true, wu: false, reg: false }
    const q = new URLSearchParams(location.hash.slice(1))
    this.kiosk = q.get('kiosk') === '1'
    if (this.kiosk) document.documentElement.dataset.profile = 'kiosk'
    this.story = new StoryEngine({ app: this, root: $('#story'), chapters: CHAPTERS, autoAdvance: this.kiosk, kiosk: this.kiosk })
    this.story.addEventListener('chapter', () => this._syncUrlSoon())
    this.mode = MODE.LAYER; this.contourIdx = 0; this.appMode = 'story'
    // model state (D11): 'solid' | 'ghost' | 'off'; the layers that were on before Off, so Solid brings them back
    this.modelState = 'solid'; this._visBeforeOff = null
    this.state = { exag: 12, explode: 0 }
    this.overlays = null; this.data = null; this.boreSeries = null; this.lidar = null; this.lidarPanel = null
    this.areaStats = null; this.nearLabels = null   // the water explorer's statistics polygon and labels near the camera (D14), built with the overlays
    this.surface = false
    this.probe.pickGround = (ray) => this._footprintHit(ray)
    // one draw-on-the-ground tool: the fence now, the LiDAR transect and the statistics area in later stages
    this.draw = new GroundDraw({ viewer: this.viewer, ground: (cx, cy) => { const p = this._rayToModel(cx, cy); return p ? { x: p.x, y: p.y } : null }, groundZ: (x, y) => this.overlays ? this.overlays.groundKm(x, y) : 0, parent: this.model.root, setHint: (t) => this.hud.setReadout(t) })
    this._wireUI(); this._wireHover(); this._wireKeys()
    this.model.addEventListener('change', (e) => { if (e.what === 'visible') this._syncModelState(); this.viewer.requestRender(); this.dataPanel.updateHint(); this._syncUrlSoon() })
    addEventListener('hashchange', () => this._onHashChange())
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
      this.overlays = new OverlayLayer({ model: this.model, viewer: this.viewer, context: this.context, data: this.data, heatWidth: isMobile ? 1024 : 2048 })
      this.context.setTownsVisible(false)
      this.timeline = new Timeline($('#timeline'), { agg: this.data.agg, onYear: (y) => this.setYear(y) })
      // the water explorer (D14): labels near the camera with the zoom pill, and the draw a polygon statistics
      try {
        // the chrome the labels must not show through: the panels, the bars, the hint, the HUD, the timeline and the legend
        const chrome = ['#panel', '.bore-panel', '.topbar', '.brand', '#explore-hint', '.hud', '#timeline', '#legend']
        const obstacles = () => chrome.flatMap(s => [...document.querySelectorAll(s)]).filter(el => !el.hidden && !el.classList.contains('collapsed') && el.offsetWidth > 0 && getComputedStyle(el).visibility !== 'hidden').map(el => el.getBoundingClientRect())
        this.nearLabels = new NearLabels({ overlays: this.overlays, viewer: this.viewer, pill: $('#zoom-pill'), obstacles })
        // a panel opening or closing moves the chrome without moving the camera: clip the labels again
        const mo = new MutationObserver(() => { if (this.nearLabels) this.nearLabels.clip() })
        for (const s of ['#panel', '.bore-panel', '#explore-hint', '#timeline']) { const el = $(s); if (el) mo.observe(el, { attributes: true, attributeFilter: ['class', 'hidden'] }) }
        mo.observe(document.body, { attributes: true, attributeFilter: ['class'] })
        // body.heat-on while a heat map is on: phones show the ramp, title and radius of the legend then
        this.overlays.addEventListener('heat', () => document.body.classList.toggle('heat-on', !!(this.overlays.heatOn('csg') || this.overlays.heatOn('wu'))))
      } catch (e) { console.error('near labels failed', e); this.nearLabels = null }
      try { this.areaStats = new AreaStats({ app: this, root: $('#area-stats') }) } catch (e) { console.error('area statistics failed', e); this.areaStats = null }
      this.dataPanel.sync()
      // the packed OGIA towns answer the place search first (ui/geocode.js)
      setTowns(this.data.towns.map(t => { const [lon, lat] = toLonLat(t.x * 1000 + this.model.cx, t.y * 1000 + this.model.cy); return { name: t.name, lon, lat } }))
      if (this.boreSearch) { try { this.boreSearch.init() } catch (e) { console.error('bore search init failed', e) } }
      loadBoreSeries(DATA_BASE).then(s => { this.boreSeries = s; if (this.story && this.story.refreshFigure) this.story.refreshFigure() }).catch(e => console.warn('bore series failed', e))
    } catch (e) { console.error('overlays failed', e); status.textContent = 'OGIA layers unavailable, continuing with the model' }
    // LiDAR (D10): the drape, live patches and samplers; its products load on first use through app.lidar.ready()
    this.lidar = new LidarLayer({ model: this.model, viewer: this.viewer, context: this.context, overlays: this.overlays, dataBase: DATA_BASE, maxTexture: isMobile ? 2048 : 4096, lruMax: isMobile ? 300 : 600 })
    this.lidar.addEventListener('lidar-offline', () => toast('Live LiDAR tiles need an internet connection'))
    // the LiDAR tab (D10.3): every Explorer tool, wired to the layer above
    try { this.lidarPanel = new LidarPanel({ root: $('[data-pane="lidar"]'), app: this }) } catch (e) { console.error('lidar tab failed', e); this.lidarPanel = null }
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
    if (urlMode && urlMode.mode === 'explore') {
      this.model.setExplode(this.state.explode)
      // a chapter in the address (ch=) is story context: that chapter's Explore profile and hint; otherwise the cover's
      this.enterExplore(false, { profile: urlMode.hadChapter ? 'chapter' : 'cover' })
      if (urlMode.rn) {
        // a bare bore link shows the ground with the bore on it (model off, surface on, as in the bores chapter) unless the address sets the view
        if (!urlMode.hadView) this.setModelState('off')
        this._rnFromUrl = urlMode.rn; if (!this.selectRN(urlMode.rn)) this._toast(`No bore with RN ${urlMode.rn} in the register or the water use set`); else if (this.boreCard) this.boreCard.resumeUrl()   // cmp=
        if (!urlMode.hadChapter) this._showTab('data', !isMobile)   // the Find a bore card (RN field, recent, nearby) sits with the answer, as the owner's panel does
      }
      else if (urlMode.near && this.boreSearch) {
        // a shared nearby search (near=lat,lng,km): the list and the ring, framed from above unless the address sets the camera
        const n = urlMode.near; if (!urlMode.hadView) this.setModelState('off')
        this.boreSearch.nearby({ lon: n.lon, lat: n.lat, label: `${n.lat.toFixed(5)}, ${n.lon.toFixed(5)}`, kind: 'place' }, n.km, { camera: !this._urlHadCamera })
      }
      else if (!this._urlHadCamera) this.preset('overview')
      return
    }
    this.enterStory(urlMode ? urlMode.chapter : 0)
  }

  /** Box of the unexploded model in world units. */
  _modelBox() {
    const ex = this.manifest.extent, cx = this.model.cx, cy = this.model.cy, zr = this.manifest.zRange, e = this.model.exag
    return new THREE.Box3(new THREE.Vector3((ex[0] - cx) / 1000, (ex[1] - cy) / 1000, zr[0] / 1000 * e), new THREE.Vector3((ex[2] - cx) / 1000, (ex[3] - cy) / 1000, zr[1] / 1000 * e))
  }

  // ---------------------------------------------------------------- story / explore
  /** Show the story at chapter i; with no argument, at the chapter it left for Explore (the round trip, D9.1). */
  enterStory(i) {
    this.appMode = 'story'
    document.body.classList.add('mode-story'); document.body.classList.remove('mode-explore')
    $$('#mode-switch button').forEach(b => b.setAttribute('aria-pressed', b.dataset.appmode === 'story'))
    this.borePanel.hide(); if (this.probe.enabled) this.setProbe(false)
    if (this.draw.active) this.draw.stop()
    this._hideHint()
    if (this.nearLabels) this.nearLabels.setEnabled(false)
    this._updateTimeline()
    this.story.start(i)   // go() re-applies the chapter in full, animation and time lapse included
    this.panel.renderLegend()
  }
  /**
   * Explore mode. From the story (fromStory, or a chapter in the address) the chapter's `explore` profile opens its
   * tab, expands and pulses its focus rows once, shows the timeline when asked and puts the hint chip above the panel;
   * without story context the cover profile applies and no chip shows. `profile` overrides: 'chapter' | 'cover' | 'none'.
   */
  enterExplore(fromStory = true, { profile } = {}) {
    this.appMode = 'explore'
    document.body.classList.remove('mode-story'); document.body.classList.add('mode-explore')
    $$('#mode-switch button').forEach(b => b.setAttribute('aria-pressed', b.dataset.appmode === 'explore'))
    if (this.story.active) this.story.stop()
    if (this._cancelAnim) { this._cancelAnim(); this._cancelAnim = null }
    // a chapter's faded markers (pointOpacity) have no control in the Data tab, so Explore starts at full opacity;
    // the timeline bar now carries the year, so the HUD's time lapse line can go
    if (this.overlays) for (const k of POINT_KEYS) this.overlays.setPointOpacity(k, 1)
    this.hud.setReadout('')
    if (!isMobile) this._togglePanel(true)
    this.dataPanel.sync(); this._updateTimeline()
    if (this.nearLabels) this.nearLabels.setEnabled(true)
    this._applyProfile(profile || (fromStory ? 'chapter' : 'cover'))
    this._syncUrlSoon()
  }
  /** The chapter aware part of Explore (D9.2): tab, focus rows, timeline and hint chip from a chapter's `explore` profile. */
  _applyProfile(kind) {
    if (kind === 'none') return
    const c = kind === 'chapter' ? this.story.lastChapter : CHAPTERS[0]
    const p = (c && c.explore) || CHAPTERS[0].explore || { tab: 'layers', focus: [] }
    this._showTab(p.tab || 'layers', kind === 'chapter' || !isMobile)   // a tab that does not exist yet falls back to Data
    if (kind !== 'chapter') { this._hideHint(); return }
    if (p.timeline !== undefined && p.timeline !== false && this.timeline) {
      if (Number.isFinite(p.timeline)) this.setYear(p.timeline)
      this._updateTimeline(); if (this.timeline.available) this._pulse($('#timeline'))
    }
    // the LiDAR profile keys (advanced, compare, exag, view, generate) belong to the LiDAR tab (D10.4, D15.7)
    if (this.lidarPanel && p.tab === 'lidar') this.lidarPanel.applyProfile(p)
    this._focus(p.focus || [])
    this._showHint(c, p)
  }
  /** Expand and pulse the controls a profile names: data rows and groups, layer rows, the basin chips, the cut and probe controls. */
  _focus(ids) {
    const els = []
    for (const id of ids) {
      let el = null
      if (/^k\d+$/.test(id)) el = $(`.layer[data-k="${id.slice(1)}"]`)
      else if (id === 'layers-surat' || id === 'layers-bowen') el = $(`#${id}`)
      else if (id === 'cut-plane') el = $('#cut-plane-ctls')
      else if (id === 'probe-on') { const t = $('#tg-probe'); el = t && t.closest('label') }
      else if (['boundaries', 'industry', 'wells', 'area', 'display'].includes(id)) el = $(`.dgroup[data-group="${id}"]`)
      else if (id === 'rn-search') el = $('#bore-search')
      else if (id === 'categories') el = $('#bs-cats')
      else if (id === 'wu-mode') el = $('#wu-mode')   // the water explorer's mode control (D14.1)
      else el = $(`.ditem[data-key="${id}"]`)   // 'drape' is the LiDAR tab's drape control; 'wu-mode' arrives with a later stage
      if (!el) continue
      if (el.classList.contains('ditem') && el.classList.contains('on')) { el.classList.add('expanded'); const b = el.querySelector('.dchev'); if (b) b.setAttribute('aria-expanded', 'true') }
      els.push(el)
    }
    if (!els.length) return
    els[0].scrollIntoView({ block: 'nearest' })
    for (const el of els) this._pulse(el)
  }
  /** One 1.2 s flash (CSS keyframe focus-pulse); under reduced motion the class is simply dropped after the same time. */
  _pulse(el) {
    if (!el) return
    el.classList.remove('focus-pulse'); void el.offsetWidth; el.classList.add('focus-pulse')
    const off = () => el.classList.remove('focus-pulse')
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) setTimeout(off, 1200); else el.addEventListener('animationend', off, { once: true })
  }
  /** The hint chip (D9.4): the chapter's colour, "Chapter 6 · Thirty years of wells", one hint sentence, the way back. */
  _showHint(c, p) {
    const el = $('#explore-hint'); if (!el || !c) return
    let key = null; try { key = typeof c.key === 'function' ? c.key(this) : c.key } catch (e) { key = null }
    const color = (Array.isArray(key) && key[0] && key[0].color) || 'var(--accent)'
    el.querySelector('.eh-dot').style.background = color
    const m = /^Chapter (\d+)$/.exec(c.kicker || '')
    el.querySelector('.eh-ch').textContent = m ? `Chapter ${m[1]}` : 'Cover'
    el.querySelector('.eh-name').textContent = c.title
    el.querySelector('.eh-hint').textContent = p.hint || ''
    el.hidden = false; document.body.classList.add('has-hint'); this._measureHint()
  }
  _hideHint() { const el = $('#explore-hint'); if (!el || el.hidden) return; el.hidden = true; document.body.classList.remove('has-hint'); this._measureHint() }
  /** The chip's height pushes the panel down on a desktop (--hint-h); the phone sheet keeps its own geometry. */
  _measureHint() { const el = $('#explore-hint'); document.documentElement.style.setProperty('--hint-h', `${el && !el.hidden ? el.offsetHeight : 0}px`) }

  /** Apply a chapter's full scene state, then move the camera. */
  applyChapter(c, { direction } = {}) {
    const st = c.state; this._applying = true
    if (this._cancelAnim) { this._cancelAnim(); this._cancelAnim = null }
    this.hud.setReadout(''); this._hideChip()
    this.borePanel.hide(); this.probe.clear(); if (this.probe.enabled) this.setProbe(false)
    if (this.boreSearch) this.boreSearch.reset()   // nearby ring, staff preset and the formation filter go; the categories follow the chapter
    if (this.areaStats) this.areaStats.reset()     // the statistics polygon is Explore's
    // layers
    if (st.layers === 'all') this.model.setAllVisible(true)
    else if (st.layers === 'none') this.model.setAllVisible(false)
    else for (const L of this.model.layers.values()) this.model.setVisible(L.k, st.layers.includes(L.k))
    for (const L of this.model.layers.values()) if (L.opacity !== 1) this.model.setOpacity(L.k, 1)   // per layer opacity is Explore's
    this.setMode(st.palette || 'formation'); this.setContour(st.contour || 0); this.setExaggeration(st.exag || 12)
    this.setExplode(st.explode || 0)
    this.context.setTerrainVisible(st.terrain !== false); $('#tg-terrain').checked = st.terrain !== false
    this.context.setGridVisible(!!st.grid); $('#tg-grid').checked = !!st.grid
    this.setSurface(!!st.surface)
    // model state (D11): solid, a faint ghost, or off; off needs the ground surface, or there is nothing to look at
    const ms = st.model || (st.xray ? 'ghost' : 'solid')
    console.assert(ms !== 'off' || st.surface, `chapter ${c.id}: model off needs surface true`)
    this.setModelState(ms)
    // section
    if (st.section) { const sec = st.section; const [lon, lat] = PLACES[sec.through] || PLACES.chinchilla; const [x, y] = toMga(lon, lat); this.section.azimuth = sec.azimuth; this.section.offset = this._offsetFor(sec.azimuth, x, y); this.section.width = sec.width || 40; this._setCut(sec.mode, false) }
    else if (this.section.mode !== 'off') this._setCut('off', false)
    // overlays
    if (this.overlays) {
      const ov = this.overlays
      ov.setMany(st.overlays)
      // d3: an array of point keys drawn as columns ('csg' | 'wu' | 'reg'); the older object form still works
      const d3 = Array.isArray(st.d3) ? st.d3 : Object.entries(st.d3 || {}).filter(([, v]) => v).map(([k]) => k)
      for (const k of POINT_KEYS) ov.set3D(k, d3.includes(k))
      ov.setShowPlanned(!!st.showPlanned)
      ov.setWellSize(st.wellSize || 120); ov.setSizeByVolume(!!st.sizeByVolume)
      this.setPointStyle('csg', st.csgStyle || 'operator'); this.setPointStyle('wu', st.wuStyle || 'formation'); this.setPointStyle('reg', st.regStyle || 'category')
      ov.setRegFilter(st.regAffectedOnly !== false); ov.setRegByDrilled(!!st.regByDrilled)
      // pointOpacity: { csg: 0.3 } fades a set drawn as flat markers (a chapter's background layer)
      const po = st.pointOpacity || {}
      for (const k of POINT_KEYS) ov.setPointOpacity(k, Number.isFinite(po[k]) ? po[k] : 1)
      this.setYear(st.year ?? st.csgYear ?? ALL_YEARS)
      // heat: 'csg' | 'wu' | ['csg', 'wu'] glows that set's heat map (D14.2, chapters 7 and 8); absent clears both
      const heat = st.heat ? [].concat(st.heat) : []
      for (const k of ['csg', 'wu']) ov.setHeat(k, heat.includes(k))
      ov.setHeatRadius(st.heatRadius || 2.5)
      this.dataPanel.sync()
    }
    // surfaceOpacity (0.15..1) is explicit in a chapter; otherwise the surface goes translucent over columns or a ghost model
    this.setSurfaceOpacity(st.surfaceOpacity ?? ((this.overlays && this.overlays.any3D()) || ms === 'ghost' ? 0.5 : 1))
    // lidar (D10.4): { drape: 'off' | 'hillshade' | 'change' | 'both', opacity, pair, footprints, qaqc }; absent clears the LiDAR scene
    if (this.lidar) this.lidar.applyChapterState(st.lidar || null)
    if (this.lidarPanel) this.lidarPanel.reset()
    this._updateTimeline()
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
  /**
   * Chapter 11's entry (D10.4): the hillshade fades in over 1.5 s, the change colours arrive after 5 s over 1.5 s, and a
   * kiosk then drifts slowly closer. Cancelling restores the chapter's final state at once (reduced motion skips it all).
   */
  lidarEntry() {
    const L = this.lidar; if (!L) return null
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null
    const final = { opacity: L.drape.opacity, pair: L.drape.pair, scale: L.drape.scale, threshold: L.drape.threshold }
    let alive = true, raf = 0, prevSmooth = null
    const timers = []
    const restoreSmooth = () => { if (prevSmooth !== null) { this.viewer.controls.smoothTime = prevSmooth; prevSmooth = null } }
    L.setDrape('hillshade', { opacity: 0 }); L.setChangeMix(0)
    this.viewer.holdAnimation(true)
    const ease = (t) => 1 - Math.pow(1 - t, 3)
    const ramp = (ms, step, then) => { const t0 = performance.now(); const tick = () => { if (!alive) return; const t = Math.min(1, (performance.now() - t0) / ms); step(ease(t)); if (t < 1) raf = requestAnimationFrame(tick); else if (then) then() }; raf = requestAnimationFrame(tick) }
    ramp(1500, (e) => L.setDrape('hillshade', { opacity: final.opacity * e }))
    timers.push(setTimeout(() => { if (!alive) return; L.setDrape('both', { opacity: final.opacity }); L.setChangeMix(0); ramp(1500, (e) => L.setChangeMix(e), () => { L.setChangeMix(1) }) }, 5000))
    if (this.kiosk) timers.push(setTimeout(() => { if (!alive) return; const ctl = this.viewer.controls; prevSmooth = ctl.smoothTime; ctl.smoothTime = 6; ctl.dolly(ctl.distance * 0.35, true); timers.push(setTimeout(restoreSmooth, 8000)) }, 9000))
    timers.push(setTimeout(() => { if (alive) this.viewer.holdAnimation(false) }, 7000))
    const cancel = () => { if (!alive) return; alive = false; cancelAnimationFrame(raf); for (const t of timers) clearTimeout(t); restoreSmooth(); this.viewer.holdAnimation(false); L.setDrape('both', final); L.setChangeMix(1) }
    this._cancelAnim = cancel
    return cancel
  }
  /**
   * Animate the time-lapse year from one year to another through the shared setYear path (sprites, columns and the
   * Explore timeline move together). The year stays where the lapse stops: a chapter change applies its own year,
   * and "Explore this view" keeps the year on the timeline. The HUD keeps the last year line until the next chapter.
   */
  timelapse(from, to, ms = 10000, onDone) {
    if (!this.overlays) return null
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) { this.setYear(to); onDone && onDone(); return null }
    const start = performance.now(); let alive = true, last = -1
    this.viewer.holdAnimation(true); this._timelapsing = true
    const readout = (y) => this.timeline ? this.timeline.shortText(y) : `CSG wells producing by ${y}`
    const tick = () => {
      if (!alive) return
      const t = Math.min(1, (performance.now() - start) / ms); const y = Math.floor(from + (to - from) * t)
      if (y !== last) { last = y; this.setYear(y); this.hud.setReadout(readout(y)) }
      if (t < 1) requestAnimationFrame(tick); else { alive = false; this.viewer.holdAnimation(false); this._timelapsing = false; onDone && onDone() }
    }
    requestAnimationFrame(tick)
    const cancel = () => { if (!alive) return; alive = false; this.viewer.holdAnimation(false); this._timelapsing = false; this.hud.setReadout('') }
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
    if (this.boreCard) this.boreCard.reset()
    this.model.setAllVisible(true); for (const L of this.model.layers.values()) if (L.opacity !== 1) this.model.setOpacity(L.k, 1)
    this.setMode('formation'); this.setContour(0); this.setExplode(0); this.setExaggeration(12)
    if (this.draw.active) this.draw.stop()
    this.section.setMode('off'); $$('#cut-seg button').forEach(b => b.classList.toggle('active', b.dataset.cut === 'off')); this._cutControls('off')
    this.probe.clear(); this.setProbe(false); this.setModelState('solid')
    this.setSurface(false)
    if (this.lidar) this.lidar.reset()
    if (this.lidarPanel) this.lidarPanel.reset()
    if (this.boreSearch) this.boreSearch.reset()
    if (this.areaStats) this.areaStats.reset()
    if (this.overlays) {
      const ov = this.overlays
      ov.setMany({ cma: true, towns: true, tenures: false, mines: false, mineLabels: false, basins: false, rivers: false, highways: false, csg: false, wu: false, reg: false, contours: false })
      for (const k of POINT_KEYS) { ov.set3D(k, false); ov.setPointOpacity(k, 1) }
      ov.setShowPlanned(false); ov.setWellSize(120); ov.setSizeByVolume(false); ov.setRegFilter(true); ov.setRegByDrilled(false)
      for (const k of ['csg', 'wu']) ov.setHeat(k, false); ov.setHeatRadius(2.5)
      this.setPointStyle('csg', 'operator'); this.setPointStyle('wu', 'formation'); this.setPointStyle('reg', 'category')
      this.setYear(ALL_YEARS); this.dataPanel.sync()
    }
    this.setSurfaceOpacity(1)
    this._updateTimeline()
  }
  setExaggeration(e) { this.state.exag = e; this.model.setExaggeration(e); $('#exag').value = e; $('#exag-val').textContent = `${e}×`; $('#exag-badge').textContent = `${e}× vertical`; if (this.lidarPanel) this.lidarPanel.syncExag(); this.viewer.requestRender() }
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
  /**
   * Model state (D11): 'solid' draws the formations as they are; 'ghost' turns every layer into a faint glass block
   * (GeoModel.setGhost: opacity 0.12, no depth write, no shadows) so wells, bores and cuts read through it; 'off' hides
   * every layer and turns the ground surface on. Leaving 'off' brings back the layers that were on before it.
   */
  setModelState(s) {
    s = s === 'ghost' || s === 'off' ? s : 'solid'
    const prev = this.modelState; this.modelState = s
    if (s === 'off') {
      if (prev !== 'off') this._visBeforeOff = [...this.model.layers.values()].filter(L => L.visible).map(L => L.k)
      this.model.setGhost(false); this.model.setAllVisible(false)
      if (!this.surface) this.setSurface(true)
    } else {
      if (prev === 'off') { const back = this._visBeforeOff && this._visBeforeOff.length ? this._visBeforeOff : null; if (back) for (const L of this.model.layers.values()) this.model.setVisible(L.k, back.includes(L.k)); else this.model.setAllVisible(true); this._visBeforeOff = null }
      this.model.setGhost(s === 'ghost')
    }
    this._reflectModelState(); this._autoSurfaceOpacity(); this.viewer.requestRender(); this._syncUrlSoon()
  }
  get xray() { return this.modelState === 'ghost' }
  get ghost() { return this.modelState === 'ghost' }
  /** The older X-ray and fence Ghost switches both mean Model: Ghost now. */
  setXray(on) { this.setModelState(on ? 'ghost' : 'solid') }
  setGhost(on) { this.setModelState(on ? 'ghost' : 'solid') }
  /** Layer eyes can empty or refill the model by hand: the Model control follows (off when nothing is on, back when something is). */
  _syncModelState() {
    const any = [...this.model.layers.values()].some(L => L.visible)
    if (!any && this.modelState !== 'off') { this.modelState = 'off'; this._visBeforeOff = null }
    else if (any && this.modelState === 'off') this.modelState = this.model.ghost ? 'ghost' : 'solid'
    else return
    this._reflectModelState()
  }
  _reflectModelState() { $$('#model-seg button').forEach(b => b.classList.toggle('active', b.dataset.model === this.modelState)); $('#fence-ghost').classList.toggle('active', this.modelState === 'ghost'); this.dataPanel.updateHint() }
  /** Surface mode: the ground footprint over the model area, so overlays read when the layers are hidden. */
  setSurface(on) {
    this.surface = !!on
    this.context.setSurface(this.surface)
    const cb = $('#tg-surface'); if (cb) cb.checked = this.surface
    const row = $('#surface-row'); if (row) row.classList.toggle('off', !this.surface)
    this.dataPanel.updateHint(); this._autoSurfaceOpacity()
    this.viewer.requestRender(); this._syncUrlSoon()
  }
  /** Footprint opacity (0.15..1): below 1 the surface is translucent so columns under it read from above. */
  setSurfaceOpacity(a) { this.context.setSurfaceOpacity(a); this.viewer.requestRender() }

  // ---------------------------------------------------------------- OGIA data API (Data tab, chapters, URL)
  /** Turn an OGIA layer on or off. Mines carry their labels; towns fall back to the context layer when the overlays failed. */
  setOverlay(key, on) {
    on = !!on
    if (!this.overlays) { if (key === 'towns') this.context.setTownsVisible(on); return }
    const ov = this.overlays
    if (POINT_KEYS.includes(key) && on && !ov.visible[key]) ov.set3D(key, this.pref3D[key])
    ov.set(key, on)
    if (key === 'mines') ov.set('mineLabels', on)
    this._afterDataChange()
  }
  /** Draw a point set as columns to depth (true) or as flat markers (false). */
  set3D(key, on) { if (!this.overlays) return; this.pref3D[key] = !!on; this.overlays.set3D(key, !!on); this._afterDataChange() }
  /** Colour rule: csg operator | basin | formation, wu formation | volume, reg category | purpose. */
  setPointStyle(key, mode) {
    const ov = this.overlays; if (!ov || !STYLES[key] || !STYLES[key].includes(mode) || ov.pointMode[key] === mode) return
    if (key === 'csg') ov.styleCsg(mode); else if (key === 'wu') ov.styleWu(mode); else ov.styleReg(mode)
    this._afterDataChange()
  }
  setRegFilter(onlyAffected) { if (!this.overlays) return; this.overlays.setRegFilter(onlyAffected); this._afterDataChange() }
  setShowPlanned(on) { if (!this.overlays) return; this.overlays.setShowPlanned(on); this._afterDataChange() }
  setSizeByVolume(on) { if (!this.overlays) return; this.overlays.setSizeByVolume(on); this._afterDataChange() }
  setRegByDrilled(on) { if (!this.overlays) return; this.overlays.setRegByDrilled(on); this._afterDataChange() }
  /** The water explorer's heat map of a set (csg | wu) on or off (D14.2). */
  setHeat(key, on) { if (!this.overlays) return; this.overlays.setHeat(key, on); if (on) this._heatModelOff(); this._afterDataChange() }
  /** A heat map over the solid, formation coloured model reads as haze: the model goes off, as chapters 7 and 8 have it, and a toast says so. */
  _heatModelOff() {
    if (this.appMode !== 'explore' || this._applying || this.modelState === 'off') return
    this.setModelState('off'); this._toast('Model switched off so the heat map reads. View tab, Model turns it back on.')
  }
  /** Heat map kernel radius in km (1, 2.5 or 5). */
  setHeatRadius(km) { if (!this.overlays) return; this.overlays.setHeatRadius(km); this._afterDataChange() }
  /** The explorer's one click modes (D14.1): the chosen set on with its heat map, the other set and its heat map off. */
  setWaterMode(mode) {
    if (!this.overlays || !['csg', 'wu'].includes(mode)) return
    const ov = this.overlays, other = mode === 'csg' ? 'wu' : 'csg', was = this._applying
    this._applying = true
    ov.setHeat(other, false); this.setOverlay(other, false)
    this.setOverlay(mode, true); ov.setHeat(mode, true)
    this._applying = was
    this._heatModelOff()
    this._afterDataChange()
  }
  /** Column radius in metres (40..400). */
  setWellSize(m) { if (!this.overlays) return; this.overlays.setWellSize(m); const v = $('#wellsize-val'); if (v) v.textContent = `${Math.round(m)} m`; this._syncUrlSoon() }
  /** The year shown (1995..2060) or ALL_YEARS: drives sprites and columns, the timeline bar, the legend and the URL. */
  setYear(y) {
    if (!this.overlays) return
    y = y === ALL_YEARS || !Number.isFinite(y) ? ALL_YEARS : Math.max(1995, Math.min(2060, Math.round(y)))
    const prev = this.overlays.year
    this.overlays.setYear(y)
    if (this.timeline) this.timeline.setYear(y)
    if (this.nearLabels) this.nearLabels.update(true)   // labels follow the wells of the year shown
    if ((prev === ALL_YEARS) !== (y === ALL_YEARS) && this.appMode === 'explore' && !this._applying) this.panel.renderLegend()
    this._syncUrlSoon()
  }
  /** Hide every formation and show the ground surface, so the columns and polygons read from above. */
  surfaceOnly() { this.setModelState('off') }
  /** The surface goes translucent while columns hang under it or the model is a ghost, so they read from above; opaque otherwise. */
  _autoSurfaceOpacity() { if (this.surface && !this._applying) this.setSurfaceOpacity((this.overlays && this.overlays.any3D()) || this.modelState === 'ghost' ? 0.5 : 1) }
  _afterDataChange() {
    if (this._applying) return
    this.dataPanel.sync(); this._updateTimeline(); this._autoSurfaceOpacity()
    if (this.nearLabels) this.nearLabels.update(true)
    if (this.areaStats) this.areaStats.onSetsChange()
    this._syncUrlSoon()
  }
  /** The timeline bar shows in Explore while the CSG wells or the water supply bores are on. */
  _updateTimeline() {
    if (!this.timeline) return
    const ov = this.overlays, on = this.appMode === 'explore' && !!ov && (ov.visible.csg || ov.visible.wu)
    this.timeline.setAvailable(on)
    document.body.classList.toggle('has-timeline', on)
  }

  // ---------------------------------------------------------------- bores by registered number
  /**
   * Fly to a bore by its registered number: the register first, then the water use set. Turns the set on (and relaxes
   * the Affected only filter when the bore is not listed), selects it and opens its card. True when found.
   */
  selectRN(rn, { from = 'link' } = {}) {
    if (!this.overlays || !this.data) return false
    const n = Number(String(rn).trim()); if (!Number.isFinite(n)) return false
    let key = 'reg', i = this._rnIndex('reg').get(n)
    if (i === undefined) { key = 'wu'; i = this._rnIndex('wu').get(n) }
    if (i === undefined) return false
    const ov = this.overlays, P = this.data.points[key]
    if (this.appMode !== 'explore') this.enterExplore(false, { profile: 'none' })
    if (!ov.visible[key]) this.setOverlay(key, true)
    const x = P.x[i], y = P.y[i]
    // the selected bore is never hidden by the category filter (the card carries "Hidden by the current map filter" instead);
    // a bore with a prediction timeseries opens its chart, so the card is 640 px wide and the flight keeps clear of it
    const wide = key === 'reg' && this.boreCard && this.boreCard.willOpenChart(i)
    this.cameraClear({ x, y, z: this._groundZ(x, y), dist: 12, el: 45, cardW: wide ? 640 : 400 })
    this._openPoint({ key, index: i })
    // the water use set is searched second (same RN space): a bore found only there opens its water use record, and the card says so
    if (key === 'wu' && from !== 'click') this.borePanel.note(`RN ${n} is not in OGIA's Surat CMA bore register, so no UWIR 2025 assessment is shown; this is its water use record.`)
    return true
  }
  /** Which bores does the nearby list hold: the bore search module answers (null when none). */
  get nearby() { return this.boreSearch ? this.boreSearch.near : null }
  /**
   * cameraTo with the subject kept clear of the panels: on a desktop the detail card covers the right 400 px (and the
   * panel the left), so the target shifts until the subject sits in the middle of the free strip; on a phone the detail
   * sheet covers the lower 60 %, so the target lifts and the subject rises into the top 40 %.
   */
  cameraClear(opts) {
    const W = innerWidth, H = innerHeight, el = opts.el ?? 35, t = Math.tan(THREE.MathUtils.degToRad(this.viewer.camera.fov / 2))
    let shift = 0, lift = 0
    if (isMobile) lift = Math.min(0.5, 0.3 * 2 * t / Math.max(0.25, Math.sin(el * Math.PI / 180)))
    else {
      const panel = $('#panel'), left = panel && !panel.classList.contains('collapsed') ? panel.getBoundingClientRect().right : 0
      const right = W - 16 - Math.min(opts.cardW || 400, W - 32)
      const fx = ((left + right) / 2 - W / 2) / W
      shift = Math.max(-0.4, Math.min(0.4, fx * 2 * t * (W / H) / Math.max(0.25, Math.cos(el * Math.PI / 180))))
    }
    return this.cameraTo({ ...opts, shift, lift })
  }
  /** Frame a scene km extent [x0, y0, x1, y1] expanded by `expand` (the bore tools use 1.25), from the south east. */
  flyToExtent(b, expand = 1.25, { el = 55, az = 160 } = {}) {
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, s = Math.max(4, Math.hypot(b[2] - b[0], b[3] - b[1]) * expand * 0.8)
    const t = Math.tan(THREE.MathUtils.degToRad(this.viewer.camera.fov / 2)), aspect = this.viewer.container.clientWidth / Math.max(1, this.viewer.container.clientHeight)
    const dist = Math.max(s / (2 * t * Math.min(aspect, 1.8)), s * Math.sin(el * Math.PI / 180) / (2 * t)) * 1.1
    return this.cameraClear({ x: cx, y: cy, z: this._groundZ(cx, cy), dist, el, az })
  }
  _rnIndex(key) {
    this._rnMaps = this._rnMaps || {}
    if (!this._rnMaps[key]) { const P = this.data.points[key], m = new Map(); for (let i = 0; i < P.rn.length; i++) m.set(P.rn[i], i); this._rnMaps[key] = m }
    return this._rnMaps[key]
  }
  /** #rn=<number> typed or pasted into the address while the app runs (the app's own rewrites do not fire this). */
  _onHashChange() {
    const q = new URLSearchParams(location.hash.slice(1)), rn = q.get('rn')
    if (!rn) { this._rnFromUrl = null; if (this.boreCard && this.boreCard.isOpen()) this.borePanel.hide(); return }   // clearing rn clears the selection; the camera stays
    if (rn === this._rnFromUrl) return
    this._rnFromUrl = rn
    if (!this.selectRN(rn)) this._toast(`No bore with RN ${rn} in the register or the water use set`)
  }

  // ---------------------------------------------------------------- camera
  /**
   * Generic camera: look at (x,y,z world km) from distance along azimuth (deg clockwise from north) and elevation (deg).
   * The look target can sit off the subject so the subject lands clear of the story card: `lift` moves the target
   * toward the camera (the subject rises in the frame, for the phone's bottom sheet) and `shift` moves it to the left
   * (the subject moves right, clear of the desktop card); both are fractions of the ground distance.
   */
  cameraTo({ x = 0, y = 0, z = 0, dz = 0, place, dist = 300, az = 160, el = 35, lift = 0, shift = 0, transition = true }) {
    this._hideChip()   // a flight leaves the readout under the pointer stale
    if (place) { [x, y] = this._placeKm(place); z = this._groundZ(x, y) }
    z += dz
    const a = az * Math.PI / 180, e = el * Math.PI / 180
    const px = x + Math.sin(a) * Math.cos(e) * dist, py = y + Math.cos(a) * Math.cos(e) * dist, pz = z + Math.sin(e) * dist
    const k = dist * Math.cos(e), fx = -Math.sin(a), fy = -Math.cos(a), rx = fy, ry = -fx   // forward and right on the ground
    const tx = x - (lift * fx + shift * rx) * k, ty = y - (lift * fy + shift * ry) * k
    return this.viewer.controls.setLookAt(px, py, pz, tx, ty, z, transition)
  }
  /** Scene km of a named place (PLACES). */
  _placeKm(name) { const [lon, lat] = PLACES[name]; const [mx, my] = toMga(lon, lat); return [(mx - this.model.cx) / 1000, (my - this.model.cy) / 1000] }
  /** A point part way (t) from one place to another, nudged north by dy km. */
  _between(a, b, t = 0.5, dy = 0) { const [ax, ay] = this._placeKm(a), [bx, by] = this._placeKm(b); return [ax + (bx - ax) * t, ay + (by - ay) * t + dy] }
  /** Ground height in world units (exaggerated km) at a scene point, for camera targets. */
  _groundZ(x, y) { return this.overlays ? this.overlays.groundKm(x, y) * this.model.exag : 0 }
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
      case 'map': {   // straight down, the model clear of the story card: right of it on a desktop, above it on a phone
        const dx = isMobile ? 0 : -s.x * 0.2, dy = isMobile ? -s.y * 1.05 : 0, h = s.y * (isMobile ? 5.1 : 1.45)
        return look(c.x + dx, c.y + dy - 0.001, h, c.x + dx, c.y + dy, c.z)
      }
      case 'gasfields': return this.cameraTo({ place: 'miles', dist: 330, az: 150, el: 48, transition })
      // the column chapters: low enough that the wells read as depth, the subject clear of the card
      case 'wells': return this.cameraTo({ place: 'miles', dist: isMobile ? 380 : 245, az: 150, el: isMobile ? 42 : 32, shift: isMobile ? 0 : 0.2, lift: isMobile ? 0.3 : 0, transition })
      // the water bores: the Condamine Alluvium and the Main Range Volcanics carry the biggest share, so the camera sits
      // over the Darling Downs between Chinchilla and Toowoomba with the Hutton country towards Roma in the distance
      case 'users': { const [x, y] = this._between('dalby', 'cecilplains', 0.4, 6); return this.cameraTo({ x, y, z: this._groundZ(x, y), dist: isMobile ? 330 : 230, az: 150, el: isMobile ? 46 : 38, shift: isMobile ? 0 : 0.16, lift: isMobile ? 0.3 : 0, transition }) }
      case 'affected': { const [x, y] = this._between('chinchilla', 'dalby', 0.5, 0); return this.cameraTo({ x, y, z: this._groundZ(x, y), dist: isMobile ? 250 : 175, az: 160, el: isMobile ? 46 : 40, shift: isMobile ? 0 : 0.16, lift: isMobile ? 0.3 : 0, transition }) }
      case 'next': return this.cameraTo({ place: 'miles', dist: isMobile ? 700 : 520, az: 160, el: 42, shift: isMobile ? 0 : 0.14, lift: isMobile ? 0.28 : 0, transition })
      case 'pressure': return this.cameraTo({ place: 'chinchilla', dist: 185, az: 202, el: 11, dz: -12, transition })
      case 'condamine-cut': return this.cameraTo({ place: 'cecilplains', dist: 95, az: 188, el: 16, dz: -9, transition })
      case 'subsidence': return this.cameraTo({ place: 'cecilplains', dist: isMobile ? 220 : 150, az: 215, el: isMobile ? 40 : 30, shift: isMobile ? 0 : 0.15, lift: isMobile ? 0.3 : 0, transition })
      case 'condamine': return this.cameraTo({ place: 'dalby', dist: 190, az: 150, el: 40, transition })
      case 'condamine-low': return this.cameraTo({ place: 'cecilplains', dist: 120, az: 200, el: 24, transition })
      case 'condamine-lidar': {   // the whole LiDAR frame from the south east at about 25 degrees (chapter 11)
        const hs = this.lidar && this.lidar.catalog && this.lidar.catalog.products.hillshade, b = (hs && hs.bounds) || [65.21657, -190.34231, 161.56857, -83.46231]
        const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, span = Math.max(b[2] - b[0], b[3] - b[1])
        return this.cameraTo({ x, y, z: this._groundZ(x, y), dist: span * (isMobile ? 2.4 : 1.75), az: 135, el: isMobile ? 32 : 25, shift: isMobile ? 0 : 0.18, lift: isMobile ? 0.3 : 0, transition })
      }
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
    $$('#mode-switch button').forEach(b => b.addEventListener('click', () => b.dataset.appmode === 'story' ? this.enterStory() : this.enterExplore()))
    // the hint chip above the panel: close, or back to the chapter Explore came from
    $('#explore-hint .eh-close').addEventListener('click', () => this._hideHint())
    $('#explore-hint .eh-back').addEventListener('click', () => this.enterStory())
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this._measureHint()).observe($('#explore-hint'))
      new ResizeObserver(() => document.documentElement.style.setProperty('--tl-h', `${$('#timeline').offsetHeight}px`)).observe($('#timeline'))
    }
    // layers
    $('#layers-all').addEventListener('click', () => { this.model.setAllVisible(true); this.setSurface(false) })
    $('#layers-none').addEventListener('click', () => { this.model.setAllVisible(false); this.setSurface(true) })
    $('#tg-surface').addEventListener('change', (e) => this.setSurface(e.target.checked))
    $('#layers-surat').addEventListener('click', () => { for (const L of this.model.layers.values()) this.model.setVisible(L.k, L.k <= 16) })
    $('#layers-bowen').addEventListener('click', () => { for (const L of this.model.layers.values()) this.model.setVisible(L.k, L.k >= 17) })
    // view
    $('#exag').addEventListener('input', (e) => this.setExaggeration(Number(e.target.value)))
    $('#explode').addEventListener('input', (e) => this.setExplode(Number(e.target.value)))
    $$('#mode-seg button').forEach(b => b.addEventListener('click', () => this.setMode(b.dataset.mode)))
    $('#contour').addEventListener('input', (e) => this.setContour(Number(e.target.value)))
    $('#tg-terrain').addEventListener('change', (e) => this.context.setTerrainVisible(e.target.checked))
    $('#tg-grid').addEventListener('change', (e) => this.context.setGridVisible(e.target.checked))
    $('#tg-faults').addEventListener('change', (e) => this._setFaults(e.target.checked))
    $$('#model-seg button').forEach(b => b.addEventListener('click', () => this.setModelState(b.dataset.model)))
    $$('#basemap-seg button').forEach(b => b.addEventListener('click', () => { $$('#basemap-seg button').forEach(x => x.classList.toggle('active', x === b)); this.context.setBasemap(b.dataset.bm) }))
    $('#tg-ao').addEventListener('change', (e) => this.viewer.setAO(e.target.checked))
    $('#tg-shadows').addEventListener('change', (e) => this.viewer.setShadows(e.target.checked))
    $('#tg-shadows').checked = !isMobile; $('#tg-ao').checked = !isMobile
    $('#tg-hires').addEventListener('change', (e) => { if (e.target.checked) this._loadHires() })
    $$('#presets .chip').forEach(b => b.addEventListener('click', () => this.preset(b.dataset.preset)))
    // OGIA data: the Data tab wires itself (dataPanel.js) and calls the setOverlay / set3D / setPointStyle family above
    // cut
    $$('#cut-seg button').forEach(b => b.addEventListener('click', () => this._setCut(b.dataset.cut)))
    $('#azimuth').addEventListener('input', (e) => { this.section.setAzimuth(Number(e.target.value)); this._azLabel() })
    $('#offset').addEventListener('input', (e) => this.section.setOffset(Number(e.target.value)))
    $('#width').addEventListener('input', (e) => { this.section.setWidth(Number(e.target.value)); $('#width-val').textContent = `${e.target.value} km` })
    $('#fence-clear').addEventListener('click', () => { this.section.clearFence(); this._armFence() })
    $('#fence-ghost').addEventListener('click', () => this.setModelState(this.modelState === 'ghost' ? 'solid' : 'ghost'))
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
    // clicks on the model: points first (well or bore detail), then the probe, fence vertices, then polygons (mine, tenure, basin, CMA)
    const canvas = this.viewer.canvas; let down = null
    canvas.addEventListener('pointerdown', (e) => { if (e.button === 0) down = { x: e.clientX, y: e.clientY, t: performance.now() } })
    canvas.addEventListener('pointerup', (e) => {
      if (!down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null
      if (moved > 6 || dt > 600) return
      if (this.draw.active) return   // the draw tool (fence vertices) owns this click
      const ctx = this._pickContext(e.clientX, e.clientY)
      const hitPt = this._pickPoint(ctx, isMobile ? 18 : 10)
      if (hitPt) { this._openPoint(hitPt); return }
      if (this.probe.enabled) return   // the probe tool owns this click
      if (ctx.g && ctx.g.kind === 'qaqc' && ctx.g.lidar) { this._openQaqc(ctx.g.lidar); return }
      const poly = this._pickPolygon(ctx)
      if (poly) this._openPolygon(poly)
    })
    if (isMobile) this._togglePanel(false)
  }
  /** Show a panel tab; a tab that does not exist (a profile written ahead of its stage) falls back to Data. */
  _showTab(name, open = true) {
    if (!$(`.tab[data-tab="${name}"]`)) name = 'data'
    $$('.tab').forEach(t => { const on = t.dataset.tab === name; t.classList.toggle('active', on); t.setAttribute('aria-selected', on) }); $$('.tabpane').forEach(p => p.classList.toggle('active', p.dataset.pane === name))
    if (this.lidarPanel) this.lidarPanel.setActive(name === 'lidar')
    const tab = $(`.tab[data-tab="${name}"]`); if (tab && tab.scrollIntoView) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (open) this._togglePanel(true)
  }
  _togglePanel(open) { $('#panel').classList.toggle('collapsed', !open); $('#panel-open').hidden = open; $('#panel-collapse').setAttribute('aria-expanded', open); document.body.classList.toggle('sheet-open', !!open) }
  _help(open) {
    const d = $('#help')
    if (open) {
      this._updateStats(); this._helpExtras(); if (!d.open) d.showModal()
      // showModal focuses the first control, the Close button at the end: the sheet opens at its top instead
      const card = d.querySelector('.modal-card'); if (card) { card.setAttribute('tabindex', '-1'); card.focus({ preventScroll: true }) }
      d.scrollTop = 0; if (card) card.scrollTop = 0
    } else if (d.open) d.close()
  }
  _hideChip() { const c = $('#hover-chip'); if (c) c.hidden = true }
  /** The bore search tool's help copy (Find a bore steps, About the data, the glossary), filled once from the card module. */
  _helpExtras() {
    if (this._helpDone || !this.boreCard) return
    this._helpDone = true
    const s = $('#help-steps'), a = $('#help-about'), g = $('#help-glossary')
    if (s) s.innerHTML = this.boreCard.helpStepsHtml(); if (a) a.innerHTML = this.boreCard.helpAboutHtml(); if (g) g.innerHTML = this.boreCard.glossaryHtml()
  }
  _azLabel() { const a = this.section.azimuth; const names = { 0: 'N to S', 45: 'NE to SW', 90: 'E to W', 135: 'NW to SE' }; const near = Object.keys(names).map(Number).find(x => Math.abs(x - a) < 3); $('#az-val').textContent = near !== undefined ? names[near] : `${a}°` }
  _cutControls(mode) { $('#cut-plane-ctls').hidden = !(mode === 'slice' || mode === 'slab'); $('#width-ctl').hidden = mode !== 'slab'; $('#cut-fence-ctls').hidden = mode !== 'fence' }
  _setCut(mode, showTab = true) {
    $$('#cut-seg button').forEach(b => b.classList.toggle('active', b.dataset.cut === mode))
    this._cutControls(mode)
    const [lo, hi] = this.section.offsetRange(); $('#offset').min = lo.toFixed(0); $('#offset').max = hi.toFixed(0)
    $('#azimuth').value = this.section.azimuth; $('#offset').value = this.section.offset; $('#width').value = this.section.width; this._azLabel()
    if (mode === 'fence') this._armFence(); else if (this.draw.active) this.draw.stop()
    this.section.setMode(mode)
    if (mode !== 'off' && showTab && this.appMode === 'explore') this._showTab('cut')
  }
  /** The fence is drawn with the shared ground tool: every vertex updates the fence, Esc clears it, a finished fence stays. */
  _armFence() {
    // keep: the finished trace stays on the ground, so the fence can be read against the map even with the model solid
    this.draw.start('line', { keep: true, color: 0xffffff, hint: 'Fence: click to add vertices · double-click or Enter to finish · Esc clears', onChange: (pts) => this.section.setFencePoints(pts), onDone: (pts) => this.section.setFencePoints(pts), onCancel: () => this.section.clearFence() })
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
    const hit = this.model.pick(ray), fp = this._footprintHit(ray), lp = this._lidarHit(ray)
    const best = [hit, fp, lp].filter(Boolean).sort((a, b) => a.distance - b.distance)[0]
    if (best) return best.point
    const p = new THREE.Vector3(); if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p)) return p
    return null
  }
  /** Nearest LiDAR patch or QA/QC cell under the ray (scene/lidar.js), or null. */
  _lidarHit(ray) { return this.lidar ? this.lidar.pick(ray) : null }
  /** Nearest unclipped hit on the surface footprint (surface mode), or null. */
  _footprintHit(ray) {
    const fp = this.context.footprint; if (!fp || !fp.visible) return null
    const planes = this.model.clipPlanes, prev = ray.firstHitOnly
    ray.firstHitOnly = planes.length === 0 && prev !== false
    const hits = ray.intersectObject(fp, false); ray.firstHitOnly = prev
    for (const h of hits) { let clipped = false; for (const p of planes) if (p.distanceToPoint(h.point) < -1e-6) { clipped = true; break } if (!clipped) return h }
    return null
  }
  /** What the ray lands on: { point, kind: 'model' | 'footprint' | 'terrain', k } or null (the model layers, the surface footprint, the terrain outside). */
  _groundHit(ray) {
    // a ghost model under the ground surface is context, not a subject: hover and clicks go to the surface and its data
    const hit = this.modelState === 'ghost' && this.surface ? null : this.model.pick(ray), fp = this._footprintHit(ray), lp = this._lidarHit(ray)
    if (lp && (!hit || lp.distance <= hit.distance) && (!fp || lp.distance <= fp.distance)) return { point: lp.point, kind: lp.kind === 'qaqc' ? 'qaqc' : 'lidar', lidar: lp }
    if (hit && (!fp || hit.distance <= fp.distance)) return { point: hit.point, kind: 'model', k: hit.k }
    if (fp) return { point: fp.point, kind: 'footprint' }
    if (this.context.terrain) { const t = ray.intersectObject(this.context.terrain, false)[0]; if (t) return { point: t.point, kind: 'terrain' } }
    return null
  }
  /** One ray and one ground hit per pointer event, shared by the point, formation and polygon tests. */
  _pickContext(clientX, clientY) { const ray = this._ray(clientX, clientY); return { ray, g: this._groundHit(ray) } }
  /** Point feature under the cursor as { key, index, dist }: columns by ray when a set is in 3D, sprites by nearest point on the ground. */
  _pickPoint(ctx, px = 10) {
    if (!this.overlays) return null
    const { ray, g } = ctx, gp = g ? g.point : null
    const cam = this.viewer.camera, dist = gp ? cam.position.distanceTo(gp) : this.viewer.controls.distance
    const kmPerPx = 2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / this.viewer.container.clientHeight
    const radius = px * kmPerPx
    let best = null
    if (this.overlays.any3D()) { const c = this.overlays.pick(ray, radius * 0.5); if (c) best = { key: c.key, index: c.index, dist: 0, point: c.point } }
    if (!gp) return best
    for (const key of ['reg', 'csg', 'wu']) { if (this.overlays.is3D(key)) continue; const n = this.overlays.nearest(key, gp.x, gp.y, radius); if (n && (!best || n.dist < best.dist)) best = { key, ...n } }
    return best
  }
  /**
   * Polygon under the ground hit: mines over tenures over basins, each only while its layer is on. The CMA answers a
   * click in Explore only, and only off the model (on the surface footprint or the terrain), so clicking a formation
   * never opens it; hover never names the CMA, which would sit under the whole model.
   */
  _pickPolygon(ctx, hover = false) {
    const ov = this.overlays, g = ctx.g
    if (!ov || !g || !ov.anyPolygonOn()) return null
    const kinds = ['mines', 'tenures', 'basins']
    if (!hover && this.appMode === 'explore' && g.kind !== 'model') kinds.push('cma')
    return ov.polygonAt(g.point.x, g.point.y, { kinds })
  }
  _openPoint(hit) {
    this._rnSel = hit.key === 'reg' || hit.key === 'wu' ? this.data.points[hit.key].rn[hit.index] : null
    this.overlays.setSelected(hit.key, hit.index)
    if (hit.key === 'reg') { this.borePanel.showRegister(hit.index); if (this.boreSearch) this.boreSearch.flagHidden(hit.index) }
    else if (hit.key === 'wu') this.borePanel.showWaterUse(hit.index)
    else this.borePanel.showCsg(hit.index)
  }
  _openPolygon(hit) { this._rnSel = null; this.overlays.setSelected(null, -1); this.borePanel.showPolygon(hit) }
  /** A LiDAR QA/QC cell: OGIA's dataset name and note verbatim, with the readme. */
  _openQaqc(hit) {
    const c = hit.cell, bp = this.borePanel, cat = this.lidar.catalog
    this._rnSel = null; if (this.overlays) this.overlays.setSelected(null, -1)
    bp.body.innerHTML = ''
    bp._head('LiDAR QA/QC note', 'rgb(160,82,70)', `${tidy(c.dataset)} · ${c.kind === 'step' ? 'elevation step' : 'accuracy note'}`)
    bp._p(tidy(c.note), 'bp-lead')
    const x = (c.x0 + c.x1) / 2 * 1000 + this.model.cx, y = (c.y0 + c.y1) / 2 * 1000 + this.model.cy
    bp._p(`1 km cell centred on E ${fmt(x)} N ${fmt(y)} (MGA zone 55). OGIA flags steps and accuracy limits it found while checking each capture; treat elevation differences inside the cell with care.`)
    bp._links([['LiDAR readme (PDF)', cat && cat.readme ? cat.readme : 'https://www.dlgwv.qld.gov.au/__data/assets/pdf_file/0003/1713837/lidar-tool-readme.pdf']])
    bp.show()
  }
  _pointLabel(hit) {
    const D = this.data, L = D.lookups, i = hit.index, color = `#${this.overlays.colourFn(hit.key)(i).getHexString()}`
    if (hit.key === 'reg') { const P = D.points.reg; const cat = L.cat[P.cat[i]]; return { color, title: `Bore RN ${P.rn[i]}`, sub: `${L.regFormations[P.form[i]] || 'formation not recorded'} · ${CAT_LABELS[cat] || cat}` } }
    if (hit.key === 'wu') { const P = D.points.wu; return { color, title: `Water supply bore RN ${P.rn[i]}`, sub: `${L.wuFormations[P.form[i]] || 'formation not recorded'} · ${fmt(P.ml[i])} ML on record` } }
    const P = D.points.csg, code = L.operators[P.op[i]], name = P.name ? P.name(i) : 'CSG well', planned = !!P.planned[i]
    const when = planned ? (P.start && P.start[i] ? ` · from ${P.start[i]}` : '') : (P.first[i] ? ` · since ${P.first[i]}` : '')
    return { color, title: planned ? `Planned well ${name}` : name, sub: `${OPERATOR_NAMES[code] || code || 'Other'} · ${L.basins[P.basin[i]]}${when}` }
  }
  _polygonLabel(hit) {
    const D = this.data
    if (hit.kind === 'tenures') { const t = D.tenures[hit.index]; return { color: HOLDER_COLORS[t.holder] || HOLDER_COLORS.Other, title: t.holder, sub: `${t.tenure} · ${fmt(t.existing)} existing wells · ${fmt(t.future)} planned` } }
    if (hit.kind === 'mines') { const m = D.mines[hit.index]; return { color: MINE_STATUS_COLORS[m.status] || MINE_STATUS_COLORS.Proposed, title: m.project || m.mine || 'Coal mine', sub: `coal mine · ${(m.status || 'status not recorded').toLowerCase()}${m.operator ? ` · ${m.operator}` : ''}` } }
    if (hit.kind === 'basins') { const b = D.basins[hit.index]; return { color: BASIN_FILL_COLORS[b.name] || BASIN_FILL_COLORS.other, title: b.name, sub: b.age ? tidy(b.age).toLowerCase() : 'structural basin' } }
    return { color: '#ffffff', title: 'Surat Cumulative Management Area', sub: 'declared 2011 · click for details' }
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
    const clearK = () => { if (hoverK !== null) { this.model.setHighlight(hoverK, false); hoverK = null; this.viewer.requestRender() } }
    const place = (e, html) => { chip.innerHTML = html; chip.style.left = `${e.clientX}px`; chip.style.top = `${e.clientY}px`; chip.hidden = false }
    const named = (lab) => `<i style="background:${lab.color}"></i><span>${lab.title}${lab.sub ? `<small class="sub">${lab.sub}</small>` : ''}</span>`
    canvas.addEventListener('pointermove', (e) => {
      if (isMobile) return
      const now = performance.now(); if (now - last < 40) return; last = now
      if (e.buttons) { chip.hidden = true; return }
      const ctx = this._pickContext(e.clientX, e.clientY), g = ctx.g
      // points take priority, then a formation (with the polygon under it as a second line), then a polygon on its own
      const pt = this._pickPoint(ctx, 9)
      if (pt) { clearK(); place(e, named(this._pointLabel(pt))); canvas.style.cursor = 'pointer'; return }
      const poly = this.probe.enabled ? null : this._pickPolygon(ctx, true)
      canvas.style.cursor = poly || (g && g.kind === 'qaqc') ? 'pointer' : ''
      // the LiDAR line (D10.3 item 6): the patch height, or the 64 m elevation and change inside the frame, while the tab is active or the drape is on
      const ld = g && this.lidarPanel ? this.lidarPanel.hoverLine(g) : null
      const ldLine = ld ? `<small class="sub ldl">${ld.html}</small>` : ''
      if (!g || g.kind !== 'model') {
        clearK()
        if (poly) place(e, named(this._polygonLabel(poly)) + ldLine)
        else if (ld) place(e, `<i style="background:${ld.color}"></i><span><small class="ldl">${ld.html}</small></span>`)
        else chip.hidden = true
        if (g && !this._timelapsing && !this.draw.active) this._readoutAt(g.point)
        return
      }
      if (hoverK !== g.k) { clearK(); hoverK = g.k; this.model.setHighlight(g.k, true); this.viewer.requestRender() }
      const f = byK[g.k]
      const localZ = (g.point.z / this.model.exag - this.model.explodeOffsetKm(g.k)) * 1000
      const x = g.point.x * 1000 + this.model.cx, y = g.point.y * 1000 + this.model.cy
      const col = this.model.grid.column(x, y)
      const depth = col && Number.isFinite(col.ground) ? col.ground - localZ : NaN
      const Lc = col && col.layers.find(l => l.k === g.k)
      const under = poly ? `<small class="sub">${this._polygonLabel(poly).title}</small>` : ''
      const onGround = !(Number.isFinite(depth) && depth > 1)   // the land surface of the model carries the LiDAR line too
      place(e, `<i style="background:${this.model.layerColor(g.k)}"></i><span>${f.k} · ${f.name}${under}${onGround ? ldLine : ''}</span><small>${fmt(localZ)} m AHD${Number.isFinite(depth) && depth > 1 ? ` · ${fmt(depth)} m deep` : ''}${Lc && Lc.active ? ` · ${fmt(Lc.thick)} m thick` : ''}</small>`)
      if (!this._timelapsing && !this.draw.active) this._readoutAt(g.point)
    })
    canvas.addEventListener('pointerleave', () => { chip.hidden = true; canvas.style.cursor = ''; clearK() })
  }
  _readoutAt(p) {
    const x = p.x * 1000 + this.model.cx, y = p.y * 1000 + this.model.cy
    const [lon, lat] = toLonLat(x, y)
    this.hud.setReadout(`E ${fmt(x)}  N ${fmt(y)}\n${Math.abs(lat).toFixed(4)}°S, ${lon.toFixed(4)}°E`)
  }

  // ---------------------------------------------------------------- keys
  _wireKeys() {
    addEventListener('keydown', (e) => {
      if (e.target.matches('input, textarea')) return
      const k = e.key.toLowerCase()
      const presets = ['overview', 'north', 'south', 'top', 'trough', 'condamine']
      if (k === 't') { this.appMode === 'story' ? this.enterExplore() : this.enterStory(); e.preventDefault(); return }
      if (k === '?') { this._help(!$('#help').open); e.preventDefault(); return }
      // "/" finds a bore: the Data tab with the registration number field focused (Explore only)
      if (k === '/' && this.appMode === 'explore' && this.boreSearch && !e.metaKey && !e.ctrlKey && !e.altKey) { this._showTab('data'); this.boreSearch.focusRN(); e.preventDefault(); return }
      // Esc: the hint chip first, then the search suggestions and the not found card, the help, a detail card and a finished fence (the draw tool takes Esc itself while drawing)
      if (k === 'escape') {
        e.preventDefault()
        if ($('#help').open) { this._help(false); return }
        if (!$('#explore-hint').hidden) { this._hideHint(); return }
        if (this.boreSearch && this.boreSearch.escape()) return
        if (this.boreCard && this.boreCard.escape()) return   // an open chart closes first; the card stays until the next press
        this._help(false); this.borePanel.hide()
        if (this.section.mode === 'fence') { this.section.clearFence(); this._armFence() }
        return
      }
      if (this.appMode === 'story') return   // the story engine owns the arrows and space
      const tl = this.timeline && this.timeline.available ? this.timeline : null
      if (k === ' ' && tl && e.target.tagName !== 'BUTTON') { tl.toggle(); e.preventDefault(); return }
      // the LiDAR tab's keys (D10.3 item 7), only while it is the active tab: N a new transect, I read a point
      if (this.lidarPanel && this.lidarPanel.active && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (k === 'n') { this.lidarPanel.startTool('transect'); e.preventDefault(); return }
        if (k === 'i') { this.lidarPanel.startTool('inspect'); e.preventDefault(); return }
      }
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
        else if (tl) tl.nudge(k === 'arrowright' ? 1 : -1)
        else return
      }
      else if (k === 'h') this._togglePanel($('#panel').classList.contains('collapsed'))
      else return
      e.preventDefault()
    })
  }

  // ---------------------------------------------------------------- probe output
  _renderProbe(col) {
    const [lon, lat] = toLonLat(col.x, col.y)
    const rows = col.layers.map(L => {
      const f = byK[L.k]
      if (!L.active) return `<div class="probe-row absent"><span class="bar" style="background:${f.color}"></span><div class="nm">${f.name}<small>absent</small></div><span class="v">·</span><span class="v">·</span></div>`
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
  _toast(msg) { toast(msg) }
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
      const lines = ['Surat Underground · generalised surfaces derived from the OGIA 2017 Surat CMA geological model, and OGIA public data (UWIR 2025)', `GDA94 / MGA zone 55 · elevations m AHD · vertical exaggeration ${this.state.exag}× · ${new Date().toISOString().slice(0, 10)}`]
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
  /** Renderer statistics for the console and the data attribute, not the public help sheet. */
  _updateStats() { let tris = 0, cells = 0; for (const L of this.model.layers.values()) if (L.counts) { tris += L.counts.tris; cells += L.counts.cells } const el = $('#help-stats'); if (el) { el.dataset.stats = `${this.model.lodId || ''} · ${fmt(cells)} cells · ${fmt(tris)} triangles`; el.textContent = ''; el.hidden = true } }

  // URL state --------------------------------------------------------------
  _syncUrlSoon() { clearTimeout(this._urlT); this._urlT = setTimeout(() => this._syncUrl(), 400) }
  _syncUrl() {
    if (this._applying) return
    const q = new URLSearchParams()
    if (this.kiosk) q.set('kiosk', '1')
    if (this.appMode === 'story') { q.set('v', 'story'); q.set('ch', String(Math.max(0, this.story.i))); history.replaceState(null, '', `#${q.toString()}`); return }
    q.set('v', 'explore'); q.set('ch', String(this.story.lastIndex))   // the chapter Explore came from, so a reload still finds its way back
    const c = this.viewer.controls, p = new THREE.Vector3(), t = new THREE.Vector3(); c.getPosition(p); c.getTarget(t)
    q.set('c', [p.x, p.y, p.z, t.x, t.y, t.z].map(v => v.toFixed(1)).join(','))
    q.set('e', this.state.exag); if (this.state.explode) q.set('x', this.state.explode)
    if (this.mode && this.mode !== 'formation') q.set('m', this.mode); if (this.contourIdx) q.set('k', this.contourIdx)
    const vis = [...this.model.layers.values()].map(L => L.visible ? '1' : '0').join(''); if (vis.includes('0')) q.set('l', vis)
    if (this.modelState !== 'solid') q.set('md', this.modelState)
    if (this._rnSel && !this.borePanel.root.hidden) q.set('rn', String(this._rnSel))
    if (this.section.mode === 'slice' || this.section.mode === 'slab') q.set('s', `${this.section.mode},${this.section.azimuth},${this.section.offset.toFixed(1)},${this.section.width}`)
    if (this.probe.column) q.set('p', `${this.probe.column.x.toFixed(0)},${this.probe.column.y.toFixed(0)}`)
    if (this.overlays) {
      const ov = this.overlays
      const on = Object.entries(ov.visible).filter(([k, v]) => v && !['cma', 'towns', 'mineLabels', 'contours'].includes(k)).map(([k]) => k); if (on.length) q.set('o', on.join('.'))   // contours travel as ct=
      const off = ['cma', 'towns'].filter(k => !ov.visible[k]); if (off.length) q.set('off', off.join('.'))
      const d3 = POINT_KEYS.filter(k => ov.is3D(k)); if (d3.length) q.set('d3', d3.join('.'))
      if (ov.year !== ALL_YEARS) q.set('yr', ov.year)
      if (ov.wellSize !== 120) q.set('wr', ov.wellSize)
      if (ov.pointMode.csg !== 'operator') q.set('cs', ov.pointMode.csg)
      if (ov.pointMode.wu !== 'formation') q.set('ws', ov.pointMode.wu)
      if (ov.pointMode.reg !== 'category') q.set('rs', ov.pointMode.reg)
      if (ov.showPlanned) q.set('pl', '1')
      if (ov.sizeByVolume) q.set('sv', '1')
      if (ov.columns.regByDrilled) q.set('rd', '1')
      const hs = ov.heatSets(); if (hs.length) q.set('hm', hs.length === 2 ? 'both' : hs[0]); if (ov.heat.radius !== 2.5) q.set('hr', String(ov.heat.radius))   // the water explorer's heat maps
    }
    if (this.surface) q.set('sf', '1')
    if (this.lidarPanel) this.lidarPanel.stateForUrl(q)   // ld, lf, lq, lm
    if (this.boreSearch) this.boreSearch.stateForUrl(q)   // cat, preset, fm, ct, near
    if (this.boreCard) this.boreCard.stateForUrl(q)   // cmp
    history.replaceState(null, '', `#${q.toString()}`)
  }
  _applyUrlState() {
    const h = location.hash.slice(1); if (!h) return null
    const q = new URLSearchParams(h); this._applying = true
    // a bare #rn=<number> is a bore link: Explore, with the bore selected (see _intro)
    const mode = q.get('v') === 'explore' || (!q.get('v') && q.has('rn')) ? 'explore' : 'story'
    const result = { mode, chapter: Number(q.get('ch') || 0), hadChapter: q.has('ch'), rn: q.get('rn') || null, hadView: q.has('md') || q.has('sf') || q.has('l') }
    try {
      if (result.mode === 'explore') {
        if (q.has('ch')) this.story.lastIndex = result.chapter   // the chapter Explore came from (the round trip)
        if (q.get('e')) this.setExaggeration(Number(q.get('e')))
        if (q.get('x')) this.state.explode = Number(q.get('x'))
        if (q.get('m')) this.setMode(q.get('m'))
        if (q.get('k')) this.setContour(Number(q.get('k')))
        if (q.get('l')) { const v = q.get('l'); [...this.model.layers.values()].forEach((L, i) => this.model.setVisible(L.k, v[i] !== '0')) }
        if (q.get('md')) this.setModelState(q.get('md'))
        if (q.get('s')) { const [mode, az, off, w] = q.get('s').split(','); this.section.azimuth = Number(az); this.section.offset = Number(off); this.section.width = Number(w); this._setCut(mode, false) }
        if (q.get('c')) { const v = q.get('c').split(',').map(Number); this.viewer.controls.setLookAt(v[0], v[1], v[2], v[3], v[4], v[5], false); this._urlHadCamera = true }
        if (q.get('p')) { const [x, y] = q.get('p').split(',').map(Number); setTimeout(() => this.probe.probeXY(x, y), 50) }
        if (q.get('sf') === '1') this.setSurface(true)
        if (this.lidarPanel) this.lidarPanel.applyUrl(q)
        if (this.overlays) {
          const ov = this.overlays, list = (key) => (q.get(key) || '').split('.').filter(k => k in ov.visible)
          const on = {}; for (const k of list('o')) on[k] = true; if (on.mines) on.mineLabels = true; ov.setMany(on)
          for (const k of list('off')) ov.set(k, false)
          for (const k of list('d3')) if (POINT_KEYS.includes(k)) ov.set3D(k, true)
          if (q.get('wr')) ov.setWellSize(Math.min(400, Math.max(40, Number(q.get('wr')) || 120)))
          if (q.get('cs')) this.setPointStyle('csg', q.get('cs')); if (q.get('ws')) this.setPointStyle('wu', q.get('ws')); if (q.get('rs')) this.setPointStyle('reg', q.get('rs'))
          if (q.get('pl') === '1') ov.setShowPlanned(true)
          if (this.boreSearch) { const bs = this.boreSearch.applyUrl(q); if (bs.near) result.near = bs.near }   // cat (and the older ab), preset, fm, ct, near
          if (this.boreCard) this.boreCard.applyUrl(q)   // cmp, applied once the bore of rn= is open
          if (q.get('sv') === '1') ov.setSizeByVolume(true)
          if (q.get('rd') === '1') ov.setRegByDrilled(true)
          if (q.get('hr')) ov.setHeatRadius(Number(q.get('hr')))
          const hm = q.get('hm'); if (hm) for (const k of ['csg', 'wu']) if (hm === 'both' || hm === k) ov.setHeat(k, true)   // hm=csg|wu|both
          if (q.get('yr')) { const y = Number(q.get('yr')); if (y >= 1995 && y <= 2060) this.setYear(y) }
          this.dataPanel.sync()
        }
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
