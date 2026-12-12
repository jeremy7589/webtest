// Area statistics (D14.4): the "Draw Polygon" panel of OGIA's Combined Water Data Explorer, computed in the browser over
// the packed points. Draw an area on the ground (scene/draw.js), then for every water set that is on: the wells or bores
// inside, "Total volume per year" (the three year average), "Contributing formation/s" with their shares (click one to
// filter the figures and the trend, Reset to return), the 1995 to 2024 trend (years with volume only, straight segments),
// "Trend total: N ML" and the footnote, in the explorer's words. Both sets when both are on; the polygon survives a mode
// switch and the analysis reruns for the new set, as the explorer does. Numbers are en-AU with one decimal.
import { trendChart } from './charts.js'
import { fmtAU } from './util.js'

export const AREA_FOOTNOTE = {
  csg: '* Total volume of extracted water per year based on previous three years average',
  wu: '* Total volume of groundwater use per year based on previous three years average',
}
/** The explorer's trend line colours: CSG navy on a faint navy fill, water use royal blue on a faint blue fill. */
export const TREND_COLORS = { csg: ['#0b3c5d', 'rgba(11,60,93,0.08)'], wu: ['#1d4ed8', 'rgba(29,78,216,0.08)'] }
export const MODE_TITLE = { csg: 'Groundwater extraction by CSG', wu: 'Groundwater use by other users' }
const TREND_YEARS = { first: 1995, last: 2024 }   // the explorer sums VOL_1995..VOL_2024 (VOL_2025 exists but is never queried)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
/** Swatch of the rank i row: hsl(i x 35, 65%, 65%) for CSG, hsl(i x 50, 70%, 60%) for water use (by rank, as the explorer colours them). */
export const swatchColor = (key, i) => key === 'csg' ? `hsl(${i * 35}, 65%, 65%)` : `hsl(${i * 50}, 70%, 60%)`
/** Area of a polygon in scene km (km²), shoelace. */
export function polygonAreaKm2(points) {
  let a = 0
  for (let i = 0, n = points.length, j = n - 1; i < n; j = i++) a += (points[j].x + points[i].x) * (points[j].y - points[i].y)
  return Math.abs(a / 2)
}

export class AreaStats {
  /** @param root the Area statistics group (#area-stats) with #as-draw, #as-clear and #as-show */
  constructor({ app, root }) {
    this.app = app; this.root = root
    this.polygon = null; this.stats = null; this.filter = { csg: null, wu: null }; this._sets = ''
    this.els = { draw: root.querySelector('#as-draw'), clear: root.querySelector('#as-clear'), show: root.querySelector('#as-show'), status: root.querySelector('#as-status') }
    this.els.draw.addEventListener('click', () => this.draw())
    this.els.clear.addEventListener('click', () => this.clear())
    this.els.show.addEventListener('click', () => this.render())
    // the Statistics chip appears while a polygon exists and the detail panel shows something else
    if (typeof MutationObserver !== 'undefined') new MutationObserver(() => this._sync()).observe(app.borePanel.root, { attributes: true, attributeFilter: ['hidden', 'class'] })
    this._sync()
  }
  get ov() { return this.app.overlays }
  /** True while the detail panel shows this panel. */
  isShowing() { const r = this.app.borePanel.root; return !r.hidden && r.classList.contains('area-stats') }
  /** The water sets that are on, in the order csg, wu. */
  activeSets() { return this.ov ? ['csg', 'wu'].filter(k => this.ov.visible[k]) : [] }

  /** Arm the polygon tool: click to add a corner, double click or Enter to finish, Esc cancels. */
  draw() {
    const d = this.app.draw; if (!d || !this.ov) return
    if (this.app.appMode !== 'explore') this.app.enterExplore(false, { profile: 'none' })
    this.els.draw.classList.add('active')
    d.start('polygon', { color: 0x2563eb, keep: false, hint: 'Click to outline the area · double-click to finish · Esc to cancel',
      onDone: (pts) => { this.els.draw.classList.remove('active'); this.setPolygon(pts) },
      onCancel: () => this.els.draw.classList.remove('active') })
  }
  /** A finished polygon (scene km): draw it, compute and show. */
  setPolygon(points) {
    if (!points || points.length < 3) return
    this.polygon = points.map(p => ({ x: p.x, y: p.y })); this.filter = { csg: null, wu: null }
    this.ov.setAreaPolygon(this.polygon)
    this.run(); this._sync()
  }
  /** Compute for the sets that are on and show the panel. */
  run() {
    if (!this.polygon || !this.ov) return
    const sets = this.activeSets(); this._sets = sets.join('.')
    this.stats = {}
    for (const k of sets) this.stats[k] = this.compute(k)
    this.render()
  }
  /** The sets changed (a row or the mode): the explorer reruns an open analysis for the new mode; here while the panel shows. */
  onSetsChange() {
    if (!this.polygon) return
    const sets = this.activeSets().join('.'); if (sets === this._sets) return
    this.filter = { csg: null, wu: null }
    if (this.isShowing()) this.run(); else { this.stats = null; this._sets = '' }
  }
  /** Everything over the polygon for one set: the points inside, the formation shares and the unfiltered figures. */
  compute(key) {
    const D = this.app.data, P = D.points[key], L = D.lookups, names = key === 'csg' ? L.csgFormations : L.wuFormations
    const idx = this.ov.pointsWithin(key, this.polygon), byForm = new Map()
    let total = 0
    for (const i of idx) {
      const name = names[P.form[i]] || 'Unknown', vol = key === 'csg' ? P.sum[i] : P.ml[i]
      const v = vol > 0 ? vol : 0; byForm.set(name, (byForm.get(name) || 0) + v); total += v
    }
    const forms = [...byForm.entries()].filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]).map(([name, vol], r) => ({ name, vol, pct: total > 0 ? vol / total * 100 : 0, color: swatchColor(key, r) }))
    return { key, idx, total, forms, ...this.figures(key, idx, null) }
  }
  /**
   * Count, three year average per year and the trend over the given points, one formation only when `formName` is set
   * (a clicked row). CSG: count of existing wells, sum of OGIA's Current_rate (the mean of 2022 to 2024 per well),
   * VOL_1995..VOL_2024 summed per year. Water use: records inside, sum of Rate__avg_prev_3yr_, Vol_1995..Vol_2024 per year.
   */
  figures(key, idx, formName) {
    const D = this.app.data, P = D.points[key], L = D.lookups, names = key === 'csg' ? L.csgFormations : L.wuFormations
    const ny = P.nyears, y0 = P.year0, nY = TREND_YEARS.last - TREND_YEARS.first + 1, perYear = new Float64Array(nY)
    let count = 0, rate = 0
    for (const i of idx) {
      if (formName !== null && (names[P.form[i]] || 'Unknown') !== formName) continue
      count++
      if (key === 'csg') { const c = P.cur ? P.cur[i] : NaN; rate += Number.isFinite(c) ? c : this._quantisedCurrent(P, i) }
      else rate += P.rate[i] > 0 ? P.rate[i] : 0
      if (P.vol) for (let y = TREND_YEARS.first; y <= TREND_YEARS.last; y++) { const j = y - y0; if (j >= 0 && j < ny) perYear[y - TREND_YEARS.first] += P.vol[i * ny + j] / 10 }
    }
    const years = [], values = []; let trendTotal = 0
    for (let k = 0; k < nY; k++) if (perYear[k] > 0) { years.push(TREND_YEARS.first + k); values.push(perYear[k]); trendTotal += perYear[k] }
    return { count, rate, years, values, trendTotal }
  }
  /** Older packs without csg_cur: the mean of the 0.1 ML quantised 2022 to 2024 volumes. */
  _quantisedCurrent(P, i) { if (!P.vol || !P.first[i]) return 0; const c = i * P.nyears + (2024 - P.year0); return c - 2 >= i * P.nyears ? (P.vol[c - 2] + P.vol[c - 1] + P.vol[c]) / 30 : 0 }

  /** Open (or refresh) the panel in the detail area: one section per set that is on. */
  render() {
    if (!this.polygon) return
    if (!this.stats) { const sets = this.activeSets(); this._sets = sets.join('.'); this.stats = {}; for (const k of sets) this.stats[k] = this.compute(k) }
    const bp = this.app.borePanel, sets = Object.keys(this.stats), area = polygonAreaKm2(this.polygon)
    const body = bp.open({ title: 'Area statistics', sub: `${fmtAU(area, 1)} km² · ${this.polygon.length} corners`, colour: '#2563eb', cls: 'area-stats' })
    if (!sets.length) {
      body.innerHTML = `<p class="bp-lead">Nothing to count yet.</p><p class="bp-note">Turn on the CSG wells or the water supply bores (or choose a mode above the rows) and the wells or bores inside this area are totalled here.</p>`
    } else for (const k of sets) body.appendChild(this._section(k, this.stats[k]))
    bp._links([['Draw again', null, () => this.draw()], ['Clear', null, () => this.clear()]])
    this._sync()
  }
  _section(key, S) {
    const f = this.filter[key], fig = f ? this.figures(key, S.idx, f) : S, [line, fill] = TREND_COLORS[key]
    const sec = document.createElement('section'); sec.className = `as-sec ${key}`
    sec.innerHTML = `<h4>${MODE_TITLE[key]}</h4>
      <div class="as-cards">
        <div class="as-card"><div class="as-title">${key === 'csg' ? 'Wells' : 'Bores'}</div><div class="as-value">${fmtAU(fig.count, 0)}</div></div>
        <div class="as-card"><div class="as-title">Total volume per year</div><div class="as-value">${fmtAU(fig.rate, 1)}<span class="as-unit">ML/year</span></div></div>
      </div>
      <div class="as-heading"><span>Contributing formation/s</span>${f ? '<button type="button" class="chip xs as-reset">Reset</button>' : ''}</div>
      <div class="as-forms"></div>
      <div class="as-chart"></div>
      <div class="as-checksum">Trend total: ${fmtAU(fig.trendTotal, 1)} ML</div>
      <div class="as-foot">${AREA_FOOTNOTE[key]}${key === 'wu' ? '<br>Here the three year average is 2022 to 2024.' : ''}</div>`
    const list = sec.querySelector('.as-forms')
    if (!S.forms.length) list.innerHTML = `<div class="as-empty">No ${key === 'csg' ? 'existing wells' : 'bores with recorded use'} inside the area.</div>`
    for (const r of S.forms) {
      const b = document.createElement('button'); b.type = 'button'; b.className = `as-form${f === r.name ? ' active' : ''}`; b.dataset.form = r.name
      b.title = `${fmtAU(r.vol, 1)} ML ${key === 'csg' ? 'produced' : 'on record'} · click to filter the figures and the trend`
      b.innerHTML = `<i style="background:${r.color}"></i><span class="nm">${esc(r.name)}</span><span class="pct">${fmtAU(r.pct, 1)}%</span>`
      b.addEventListener('click', () => { this.filter[key] = f === r.name ? null : r.name; this.render() })
      list.appendChild(b)
    }
    const rs = sec.querySelector('.as-reset'); if (rs) rs.addEventListener('click', () => { this.filter[key] = null; this.render() })
    const ch = sec.querySelector('.as-chart')
    if (fig.years.length) ch.appendChild(trendChart({ years: fig.years, values: fig.values, color: line, fill, width: 380, height: 250 }))
    else ch.innerHTML = '<div class="as-empty paper">No volume recorded inside the area between 1995 and 2024.</div>'
    return sec
  }
  /** Remove the polygon and close the panel when it shows the statistics. */
  clear() {
    const bp = this.app.borePanel
    this.polygon = null; this.stats = null; this.filter = { csg: null, wu: null }; this._sets = ''
    if (this.ov) this.ov.setAreaPolygon(null)
    if (this.app.draw && this.app.draw.active) this.app.draw.stop()
    this.els.draw.classList.remove('active')
    if (this.isShowing()) bp.hide()
    this._sync()
  }
  /** A chapter change or the app reset. */
  reset() { this.clear() }
  _sync() {
    const has = !!this.polygon
    this.els.clear.disabled = !has
    this.els.show.hidden = !has || this.isShowing()
    if (this.els.status) this.els.status.textContent = has ? `${fmtAU(polygonAreaKm2(this.polygon), 1)} km² outlined` : ''
  }
}
