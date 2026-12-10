// Timeline bar for Explore: plays the years 1995 to 2060. CSG wells arrive when they start producing (planned wells
// when their tenure is scheduled to start), water supply bores show the year they pumped, and the readout quotes
// OGIA's own yearly totals from the packed aggregates. The story's time lapse drives the same path (app.setYear), so
// the bar, the sprites and the columns can never disagree.
export const ALL_YEARS = 9999
const Y0 = 1995, Y1 = 2060, DATA_END = 2024, SLOW_UNTIL = 2025
const SLOW_MS = 1300, FAST_MS = 320
const fmt = (v) => Number.isFinite(v) ? Math.round(v).toLocaleString('en-AU') : ''

export class Timeline {
  /**
   * @param root the #timeline element
   * @param agg the packed aggregates (overlays.json agg): csgProducingByYear, csgVolumeByYear, wuPumpingByYear, csgPlannedByStart, csgWellsCumulative
   * @param onYear called with the year (or ALL_YEARS) whenever the person changes it here
   */
  constructor(root, { agg, onYear } = {}) {
    this.root = root; this.agg = agg || {}; this.onYear = onYear
    this.year = ALL_YEARS; this.playing = false; this.available = false; this._t = null
    this.reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const q = (s) => root.querySelector(s)
    this.els = { play: q('#tl-play'), year: q('#tl-year'), track: q('#tl-track'), range: q('#tl-range'), spark: q('#tl-spark'), ticks: q('#tl-ticks'), all: q('#tl-all'), readout: q('#tl-readout') }
    this.els.range.min = Y0; this.els.range.max = Y1
    this._buildTicks(); this._buildSpark()
    this.els.play.addEventListener('click', () => this.toggle())
    this.els.all.addEventListener('click', () => { this.pause(); this._set(ALL_YEARS) })
    this.els.range.addEventListener('input', () => { this.pause(); this._set(Number(this.els.range.value)) })
    root.addEventListener('keydown', (e) => this._key(e))
    this.setYear(ALL_YEARS)
  }

  // --- build ---------------------------------------------------------------------
  _x(y) { return (y - Y0) / (Y1 - Y0) }
  _buildTicks() {
    const el = this.els.ticks; el.innerHTML = ''
    for (let y = Y0; y <= Y1; y += 5) {
      const i = document.createElement('i'); i.style.left = `${(this._x(y) * 100).toFixed(3)}%`; if (y % 10 === 0) i.className = 'major'; el.appendChild(i)
      if (y % 10 === 0) { const s = document.createElement('span'); s.textContent = y; s.style.left = i.style.left; if (y % 20 === 0) s.className = 'm'; el.appendChild(s) }
    }
  }
  /** Muted stacked areas behind the track: CSG water produced (below) and groundwater used by other users (above), per year. */
  _buildSpark() {
    const svg = this.els.spark, A = this.agg
    svg.setAttribute('viewBox', '0 0 1000 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.innerHTML = ''
    const csg = A.csgVolumeByYear, wu = A.wuPumpingByYear
    if (!csg || !csg.years) return
    const years = csg.years.filter(y => y <= DATA_END)
    const c = years.map(y => csg.total[csg.years.indexOf(y)] || 0)
    const w = years.map(y => { const i = wu && wu.years ? wu.years.indexOf(y) : -1; return i >= 0 ? wu.ml[i] || 0 : 0 })
    const max = Math.max(1, ...years.map((_, i) => c[i] + w[i]))
    const X = (y) => (this._x(y) * 1000).toFixed(1), Y = (v) => (100 - v / max * 100).toFixed(1)
    const ns = 'http://www.w3.org/2000/svg'
    const area = (tops, bottoms, cls) => {
      let d = ''
      years.forEach((y, i) => { d += `${i ? 'L' : 'M'}${X(y)},${Y(tops[i])} ` })
      for (let i = years.length - 1; i >= 0; i--) d += `L${X(years[i])},${Y(bottoms[i])} `
      const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d + 'Z'); p.setAttribute('class', cls); svg.appendChild(p)
    }
    area(c, years.map(() => 0), 'a-csg')
    area(years.map((_, i) => c[i] + w[i]), c, 'a-wu')
  }

  // --- readout ---------------------------------------------------------------------
  _at(a, y, field) { if (!a || !a.years) return NaN; const i = a.years.indexOf(y); return i >= 0 ? a[field][i] : NaN }
  /** One line of counts and megalitres for the year (HTML; numbers in bold). */
  readoutHTML(y) {
    const A = this.agg, b = (v) => `<b>${fmt(v)}</b>`
    const cum = A.csgWellsCumulative || {}, existing = cum.existingTotal || 11798
    if (y === ALL_YEARS) return `All years · ${b(existing)} CSG wells · ${b(A.csgCumulativeML)} ML since 1995 · ${b(A.wuBoreCount)} water supply bores`
    if (y > SLOW_UNTIL) {
      const started = this._at(A.csgPlannedByStart, y, 'cumulative')
      return `${y} · ${b(started)} planned wells started · ${b(existing + (started || 0))} wells in all`
    }
    const yy = Math.min(y, DATA_END)   // 2025 is a partial year in the snapshot: quote the last full year
    const wells = this._at(A.csgProducingByYear, yy, 'wells'), ml = this._at(A.csgVolumeByYear, yy, 'total')
    const bores = this._at(A.wuPumpingByYear, yy, 'bores'), wml = this._at(A.wuPumpingByYear, yy, 'ml')
    return `${y} · ${b(wells)} CSG wells producing ${b(ml)} ML · ${b(bores)} bores pumping ${b(wml)} ML${y > DATA_END ? ` (${DATA_END} data)` : ''}`
  }
  readoutText(y) { return this.readoutHTML(y).replace(/<[^>]+>/g, '') }
  /** A shorter line for the HUD during the story's time lapse. */
  shortText(y) {
    const A = this.agg
    if (y === ALL_YEARS) return ''
    if (y > SLOW_UNTIL) return `${y} · ${fmt(this._at(A.csgPlannedByStart, y, 'cumulative'))} planned wells started`
    const yy = Math.min(y, DATA_END)
    return `${y} · ${fmt(this._at(A.csgProducingByYear, yy, 'wells'))} CSG wells producing · ${fmt(this._at(A.csgVolumeByYear, yy, 'total'))} ML`
  }

  // --- state ---------------------------------------------------------------------
  /** Reflect a year without telling the app (the app calls this from setYear). */
  setYear(y) {
    this.year = y
    const all = y === ALL_YEARS, E = this.els
    E.year.textContent = all ? 'All years' : String(y); E.year.classList.toggle('all', all)
    E.track.classList.toggle('all', all)
    if (!all) E.range.value = y
    E.all.setAttribute('aria-pressed', all)
    E.readout.innerHTML = this.readoutHTML(y)
    E.range.setAttribute('aria-valuetext', all ? 'all years' : String(y))
  }
  _set(y) { this.setYear(y); if (this.onYear) this.onYear(y) }
  /** Show the bar (Explore with the CSG wells or the water supply bores on) or hide it. */
  setAvailable(on) { this.available = !!on; this.root.hidden = !on; if (!on) this.pause() }

  // --- play -------------------------------------------------------------------------
  play() {
    if (this.playing) return
    this.playing = true; this.els.play.setAttribute('aria-pressed', 'true'); this.els.play.setAttribute('aria-label', 'Pause')
    if (this.year === ALL_YEARS || this.year >= Y1) this._set(Y0)
    this._schedule()
  }
  pause() {
    if (!this.playing) return
    this.playing = false; clearTimeout(this._t); this._t = null
    this.els.play.setAttribute('aria-pressed', 'false'); this.els.play.setAttribute('aria-label', 'Play the years')
  }
  toggle() { this.playing ? this.pause() : this.play() }
  _schedule() {
    // about 1.3 s a year through the production record, quicker through the planned build out; reduced motion steps
    // the same way (there is no motion to remove) but a little slower so each year can be read
    const slow = this.year < SLOW_UNTIL
    const ms = (slow ? SLOW_MS : FAST_MS) * (this.reduce ? 1.4 : 1)
    this._t = setTimeout(() => {
      if (!this.playing) return
      if (this.year >= Y1) { this.pause(); return }
      this._set(this.year + 1)
      if (this.year >= Y1) { this.pause(); return }
      this._schedule()
    }, ms)
  }
  /** Step the year by d (from "all years", the first step lands on 1995 going right and 2060 going left). */
  nudge(d) {
    const cur = this.year === ALL_YEARS ? (d > 0 ? Y0 - 1 : Y1 + 1) : this.year
    this.pause(); this._set(Math.max(Y0, Math.min(Y1, cur + d)))
  }
  _key(e) {
    const k = e.key
    if (k === ' ') { e.preventDefault(); e.stopPropagation(); this.toggle(); return }
    if (e.target === this.els.range) { e.stopPropagation(); return }   // the slider steps itself and fires input
    if (k === 'ArrowLeft' || k === 'ArrowRight') this.nudge(k === 'ArrowRight' ? 1 : -1)
    else if (k === 'Home') { this.pause(); this._set(Y0) }
    else if (k === 'End') { this.pause(); this._set(Y1) }
    else return
    e.preventDefault(); e.stopPropagation()
  }
}
