// Data tab: OGIA's layers in four quiet groups (boundaries, industry, wells and bores, display). Each row is a
// swatch, a name and an eye; a row's options (colour rule, 3D depth, planned wells, size by water, affected or all
// bores) appear only while it is on, and the rarely used ones sit behind a chevron. The panel keeps the data-ov
// checkbox contract (applyChapter and the URL state call sync() to reflect the scene) and owns the legend keys that
// replace the stratigraphy legend in Explore while a categorical layer is on.
import { HOLDER_COLORS, OP_COLORS, BASIN_COLORS, CAT_COLORS, PURPOSE_COLORS, CSG_FORM_COLORS, WU_FORM_COLORS, WU_VOLUME_COLORS, STOPPED_COLOR, FALLBACK_COLOR } from '../scene/palette.js'
import { HEAT_SETS, heatGradientCss } from '../scene/heatmap.js'

/** Operator codes of the CSG layer (lookups.operators) to the names OGIA's story map uses. */
export const OPERATOR_NAMES = { SANTOS: 'Santos (GLNG)', ORIGIN: 'Origin Energy (APLNG)', QGC: 'QGC (Shell)', ARROW: 'Arrow Energy', SENEX: 'Senex Energy', AGL: 'AGL', ARMOUR: 'Armour Energy', BRIDGEPORT: 'Bridgeport Energy' }
/** Mine fill colours by OGIA mine status (the same values redrawFills paints). */
export const MINE_STATUS_COLORS = { Operational: 'rgba(255,99,71,0.9)', Proposed: 'rgba(255,171,64,0.8)', 'Care and maintenance': 'rgba(200,120,80,0.85)' }
export const BASIN_FILL_COLORS = { 'Surat Basin': '#19b3a6', 'Bowen Basin': '#e8a33d', other: '#8d99ae' }
/** Register categories (lookups.cat) in plain words. */
export const CAT_LABELS = { 'Not listed': 'not predicted to be affected', 'IAA (UWIR 2025)': 'affected within 3 years (UWIR 2025)', 'LAA (UWIR 2025)': 'affected long term (UWIR 2025)', 'IAA (Previous UWIR) net': 'affected within 3 years (earlier UWIR)', 'LAA (Previous UWIR)': 'affected long term (earlier UWIR)' }
export const PURPOSE_LABELS = { 'not specified': 'purpose not specified', 'P&G Ex.': 'petroleum and gas exploration' }
const POINT_KEYS = ['csg', 'wu', 'reg']
const fmt = (v) => Number.isFinite(v) ? v.toLocaleString('en-AU') : ''

export class DataPanel {
  /**
   * @param root the Data tab pane
   * @param legendEl the #legend box (shared with the LayerPanel, which yields to this panel's keys through legendOverride)
   */
  constructor({ root, legendEl, app, layerPanel }) {
    this.root = root; this.legendEl = legendEl; this.app = app; this.layerPanel = layerPanel
    this.items = new Map()
    for (const el of root.querySelectorAll('.ditem')) this.items.set(el.dataset.key, el)
    this._wire()
    if (layerPanel) layerPanel.legendOverride = () => this.renderKeys()
    // the bore panel keeps clear of the legend: its height goes into a CSS variable
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this._measureLegend()).observe(legendEl)
  }

  get overlays() { return this.app.overlays }

  _wire() {
    const app = this.app, root = this.root
    for (const cb of root.querySelectorAll('[data-ov]')) cb.addEventListener('change', () => app.setOverlay(cb.dataset.ov, cb.checked))
    for (const b of root.querySelectorAll('.dchev')) b.addEventListener('click', () => { const it = b.closest('.ditem'); const on = !it.classList.contains('expanded'); it.classList.toggle('expanded', on); b.setAttribute('aria-expanded', on) })
    for (const seg of root.querySelectorAll('[data-style]')) {
      for (const b of seg.querySelectorAll('button')) b.addEventListener('click', () => {
        app.setPointStyle(seg.dataset.style, b.dataset.v)
      })
    }
    for (const cb of root.querySelectorAll('[data-d3]')) cb.addEventListener('change', () => app.set3D(cb.dataset.d3, cb.checked))
    const planned = root.querySelector('#tg-planned'); if (planned) planned.addEventListener('change', () => app.setShowPlanned(planned.checked))
    const sizevol = root.querySelector('#tg-sizevol'); if (sizevol) sizevol.addEventListener('change', () => app.setSizeByVolume(sizevol.checked))
    const drilled = root.querySelector('#tg-drilled'); if (drilled) drilled.addEventListener('change', () => app.setRegByDrilled(drilled.checked))
    const size = root.querySelector('#wellsize'); if (size) size.addEventListener('input', () => app.setWellSize(Number(size.value)))
    const only = root.querySelector('#data-surface-only'); if (only) only.addEventListener('click', () => app.surfaceOnly())
    // the water explorer (D14.1): the two modes, the Heat map chip on the CSG and water use rows, the kernel radius
    for (const b of root.querySelectorAll('[data-wumode]')) b.addEventListener('click', () => app.setWaterMode(b.dataset.wumode))
    for (const b of root.querySelectorAll('[data-heat]')) b.addEventListener('click', () => app.setHeat(b.dataset.heat, b.getAttribute('aria-pressed') !== 'true'))
    for (const b of root.querySelectorAll('[data-heat-radius] button')) b.addEventListener('click', () => app.setHeatRadius(Number(b.dataset.r)))
  }

  /** The explorer's mode as the scene reads: 'csg' or 'wu' when that set alone is on with its heat map, else null (combined by hand). */
  waterMode() {
    const ov = this.overlays; if (!ov || !ov.heatOn) return null
    if (ov.visible.csg && ov.heatOn('csg') && !ov.visible.wu && !ov.heatOn('wu')) return 'csg'
    if (ov.visible.wu && ov.heatOn('wu') && !ov.visible.csg && !ov.heatOn('csg')) return 'wu'
    return null
  }

  /** Default 3D choice for a set when its row is turned on by hand: the Data tab checkbox (CSG on, the 30k bore sets off). */
  wants3D(key) { const cb = this.root.querySelector(`[data-d3="${key}"]`); return !!(cb && cb.checked) }

  /** Counts in the row captions and legend notes come from the pack's aggregates, never from copy. */
  fillCounts() {
    const D = this.app.data; if (!D || this.counts) return
    const A = D.agg || {}, bc = A.boreCounts || {}, cum = A.csgWellsCumulative || {}
    // the map categories (UWIR_2021_category) give the 744 bores predicted to be affected; the UWIR 2025 lists are the fallback
    const u = A.regCountsByCat, uTotal = u ? Object.values(u).reduce((s, v) => s + v, 0) : 0
    const total = uTotal || bc.total || (D.points.reg ? D.points.reg.cat.length : 0), listed = u ? uTotal - (u['Not predicted to be impacted'] || 0) : (bc.byCat ? total - (bc.byCat['Not listed'] || 0) : 0)
    this.counts = { regTotal: total, regListed: listed, wu: A.wuBoreCount || (D.points.wu ? D.points.wu.x.length : 0), csgExisting: cum.existingTotal || 0, csgPlanned: cum.plannedTotal || 0, tenures: D.tenures.length, mines: new Set(D.mines.map(m => m.project)).size, towns: D.towns.length }
    const c = this.counts
    const cap = (key, text) => { const el = this.root.querySelector(`.ditem[data-key="${key}"] .dnm small`); if (el) el.textContent = text }
    cap('reg', `${fmt(c.regListed)} predicted to be affected, or all ${fmt(c.regTotal)}`)
    cap('contours', `IAA and LAA outlines for ${fmt(new Set((D.contours || []).map(x => x.code)).size) || 12} formations, UWIR 2025`)
    cap('wu', `${fmt(c.wu)} bores with recorded use`)
    cap('csg', `${fmt(c.csgExisting)} existing wells and ${fmt(c.csgPlanned)} planned`)
    cap('tenures', `${fmt(c.tenures)} tenures by holder; click one for its wells`)
    cap('mines', `${c.mines === 7 ? 'seven' : fmt(c.mines)} open cut mines with their names`)
    cap('towns', `${fmt(c.towns)} places with their names`)
  }

  /** Reflect the scene state in every control (no events fire). */
  sync() {
    const ov = this.overlays; if (!ov) return
    this.fillCounts()
    for (const cb of this.root.querySelectorAll('[data-ov]')) { const on = !!ov.visible[cb.dataset.ov]; cb.checked = on; const it = cb.closest('.ditem'); if (it) it.classList.toggle('on', on) }
    const act = (key, v) => { const seg = this.root.querySelector(`[data-style="${key}"]`); if (seg) for (const b of seg.querySelectorAll('button')) b.classList.toggle('active', b.dataset.v === v) }
    act('csg', ov.pointMode.csg); act('wu', ov.pointMode.wu); act('reg', ov.pointMode.reg)
    if (this.app.boreSearch) this.app.boreSearch.sync()   // the category chips, the count head, the presets and the formation chips
    for (const cb of this.root.querySelectorAll('[data-d3]')) cb.checked = ov.is3D(cb.dataset.d3)
    const planned = this.root.querySelector('#tg-planned'); if (planned) planned.checked = ov.showPlanned
    const sizevol = this.root.querySelector('#tg-sizevol'); if (sizevol) sizevol.checked = ov.sizeByVolume
    const drilled = this.root.querySelector('#tg-drilled'); if (drilled) drilled.checked = !!ov.columns.regByDrilled
    const size = this.root.querySelector('#wellsize'); if (size) { size.value = ov.wellSize; const v = this.root.querySelector('#wellsize-val'); if (v) v.textContent = `${ov.wellSize} m` }
    // the water explorer's modes, heat map chips and radius (D14.1)
    const heatOn = (k) => !!(ov.heatOn && ov.heatOn(k)), mode = this.waterMode()
    for (const b of this.root.querySelectorAll('[data-wumode]')) b.classList.toggle('active', b.dataset.wumode === mode)
    for (const b of this.root.querySelectorAll('[data-heat]')) { const on = heatOn(b.dataset.heat); b.setAttribute('aria-pressed', on); b.classList.toggle('active', on) }
    for (const seg of this.root.querySelectorAll('[data-heat-radius]')) { const row = seg.closest('.ditem'); seg.hidden = !(row && heatOn(row.dataset.key)); for (const b of seg.querySelectorAll('button')) b.classList.toggle('active', ov.heat && Number(b.dataset.r) === ov.heat.radius) }
    // rows with hidden options expand themselves when one of those options is on, so the state is never invisible
    const csg = this.items.get('csg'); if (csg && (ov.showPlanned || ov.sizeByVolume)) csg.classList.add('expanded')
    const reg = this.items.get('reg'); if (reg && (ov.pointMode.reg !== 'category' || ov.columns.regByDrilled)) reg.classList.add('expanded')
    for (const it of this.items.values()) { const b = it.querySelector('.dchev'); if (b) b.setAttribute('aria-expanded', it.classList.contains('expanded')) }
    this.updateHint()
    this.renderLegend()
  }

  /** The columns go down into the model: say so while every formation hides them. */
  updateHint() {
    const el = this.root.querySelector('#data-model-hint'); if (!el) return
    const app = this.app, ov = this.overlays
    let visibleLayers = 0; for (const L of app.model.layers.values()) if (L.visible && L.opacity > 0.5) visibleLayers++
    el.hidden = !(ov && ov.any3D() && !app.surface && app.modelState === 'solid' && visibleLayers >= 3)
  }

  // --- legend ------------------------------------------------------------------
  renderLegend() { if (this.layerPanel) this.layerPanel.renderLegend(); else this.renderKeys() }
  _measureLegend() { const h = this.legendEl.offsetHeight; document.documentElement.style.setProperty('--legend-h', `${h > 0 ? h + 12 : 0}px`) }

  /** Colour keys of the categorical layers that are on (Explore only). Returns false when the stratigraphy legend should show instead. */
  renderKeys() {
    const app = this.app, ov = this.overlays, D = app.data
    if (!ov || !D || app.appMode !== 'explore') return false
    const L = D.lookups, sections = []
    const key = (title, rows, note) => sections.push(`<div class="lkey"><h4>${title}</h4><div class="key">${rows.map(([c, label, cls]) => `<span><i class="${cls || ''}" style="${cls === 'hollow' ? `color:${c}` : `background:${c}`}"></i>${label}</span>`).join('')}</div>${note ? `<div class="note">${note}</div>` : ''}</div>`)
    if (ov.visible.tenures) {
      const counts = new Map(); for (const t of D.tenures) counts.set(t.holder, (counts.get(t.holder) || 0) + 1)
      const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([h]) => [HOLDER_COLORS[h] || HOLDER_COLORS.Other, h])
      key('Petroleum and gas tenure', rows, 'Responsible tenure holder, UWIR 2025. Click a tenure for its wells.')
    }
    if (ov.visible.mines) key('Coal mines', Object.entries(MINE_STATUS_COLORS).map(([s, c]) => [c, s.toLowerCase()]), 'Mining leases, October 2025.')
    if (ov.visible.basins) key('Basins', [[BASIN_FILL_COLORS['Surat Basin'], 'Surat Basin'], [BASIN_FILL_COLORS['Bowen Basin'], 'Bowen Basin'], [BASIN_FILL_COLORS.other, 'Clarence-Moreton, Mulgildie, alluvium']], 'Dashed outlines. Click a basin for its target formations.')
    // the water explorer's heat maps (D14.2): the explorer's legend title over its ramp, with the radius and the sub text, above its set's key
    // (the ramp stays while the heat is on, even with the set's markers hidden by hand)
    const heatKey = (k) => {
      if (!(ov.heatOn && ov.heatOn(k))) return
      const H = HEAT_SETS[k], r = ov.heat.radius
      sections.push(`<div class="lkey"><h4>${H.title}</h4><div class="ld-bar heat-bar" style="background:${heatGradientCss(k)}"></div><div class="ld-bar-labels"><span>low</span><span>${r} km radius</span><span>high</span></div><div class="note">${H.sub[0].toUpperCase()}${H.sub.slice(1)}: ${H.note}</div></div>`)
    }
    heatKey('csg')
    if (ov.visible.csg) {
      const P = D.points.csg, mode = ov.pointMode.csg, rows = []
      if (mode === 'basin') rows.push([BASIN_COLORS[0], 'Surat Basin well'], [BASIN_COLORS[1], 'Bowen Basin well'])
      else if (mode === 'formation') L.csgFormations.forEach((f, i) => rows.push([CSG_FORM_COLORS[i] || FALLBACK_COLOR, f]))
      else L.operators.forEach((o, i) => { if (OP_COLORS[i]) rows.push([OP_COLORS[i], OPERATOR_NAMES[o] || o]) })
      if (ov.year < 9000) rows.push([STOPPED_COLOR, 'stopped producing before the year shown'])
      if (ov.showPlanned) rows.push(['#cfd8e6', ov.is3D('csg') ? 'planned well (ghost until its start year)' : 'planned well', 'hollow'])
      const notes = []
      if (ov.is3D('csg')) notes.push('Columns reach each well\'s recorded depth; the wider sleeve is its production interval.')
      if (ov.sizeByVolume) notes.push('Width follows the water produced in the year shown.')
      key(`CSG wells by ${mode === 'operator' ? 'operator' : mode === 'basin' ? 'basin' : 'target formation'}`, rows, notes.join(' '))
    }
    heatKey('wu')
    if (ov.visible.wu) {
      const P = D.points.wu, mode = ov.pointMode.wu, rows = []
      if (mode === 'volume') rows.push([WU_VOLUME_COLORS.high, 'more than 1,000 ML on record'], [WU_VOLUME_COLORS.mid, '100 to 1,000 ML'], [WU_VOLUME_COLORS.low, 'under 100 ML'])
      else {
        const counts = new Map(); for (let i = 0; i < P.form.length; i++) counts.set(P.form[i], (counts.get(P.form[i]) || 0) + 1)
        const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
        for (const [f] of top) rows.push([WU_FORM_COLORS[f] || FALLBACK_COLOR, L.wuFormations[f]])
        if (counts.size > top.length) rows.push([FALLBACK_COLOR, 'other aquifers'])
      }
      key(`Water supply bores by ${mode === 'volume' ? 'volume' : 'source aquifer'}`, rows, ov.is3D('wu') ? 'Drawn to the aquifer each bore draws from, as the model places it; width follows the water pumped.' : 'Size follows the water on record.')
    }
    if (ov.visible.reg && ov.pointMode.reg === 'purpose') {
      const rows = []; L.purpose.forEach((p, i) => rows.push([PURPOSE_COLORS[i] || FALLBACK_COLOR, PURPOSE_LABELS[p] || p.toLowerCase()]))
      key('Bore register by purpose', rows, ov.is3D('reg') ? 'Drawn to the aquifer each bore draws from, as the model places it.' : 'Click a bore for its predicted drop.')
    }
    // the register's map categories and the predicted impact areas (ui/boreSearch.js owns their wording and counts)
    if (app.boreSearch) { try { sections.push(...app.boreSearch.legendSections()) } catch (e) { console.warn('bore legend failed', e) } }
    // the LiDAR tab's keys (the change drape, QA/QC cells, generated surfaces, the heat map) share the box
    if (app.lidarPanel) { try { sections.push(...app.lidarPanel.legendSections()) } catch (e) { console.warn('lidar legend failed', e) } }
    if (!sections.length) return false
    this.legendEl.innerHTML = sections.join('')
    return true
  }
}
