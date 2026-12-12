// Bore search (parity with OGIA's Bore Search Tool, D13.2 to D13.5): the "Find a bore" card at the top of the Data
// tab's Wells and bores group (RN search with validation, typeahead and recent numbers; bores near an address or the
// visitor's location), the nearby list in the detail panel with its ring on the map, the four map categories with live
// counts, the staff QA presets, the filtered CSV, and the predicted impact area contours by formation. The wording,
// the validation rule, the short badges, the preset rules and the colours are the owner's tool's, verbatim.
import { toast, downloadText, fmtAU } from './util.js'
import { suggest, find, townList, townMatches } from './geocode.js'
import { toMga, toLonLat } from '../scene/context.js'
import { CAT_COLORS } from '../scene/palette.js'
import { ymDate } from '../data/overlays.js'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const fmt = (n) => fmtAU(n, 0, '')
export const QLD_BORE = (rn) => `https://resources.information.qld.gov.au/groundwater/reports/borereport?gw_pub_borecard&p_rn=${rn}`
export const DATA_VINTAGE = 'March 2026'
const RECENT_KEY = 'su.recentRN', START_KEY = 'su.boreStart'
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** The four map categories (UWIR_2021_category) with the owner's slugs, labels and blurbs; u21 is the lookups.u21 index. */
export const CATS = [
  { slug: 'iaa25', u21: 3, value: 'IAA bore UWIR 2025', label: 'IAA bore (UWIR 2025)', blurb: 'Immediately affected: impact of 5 m or more predicted within 3 years' },
  { slug: 'net', u21: 1, value: 'Net IAA bore (previous UWIR)', label: 'IAA bore (previous UWIR)', blurb: 'Immediately affected in an earlier report and still listed' },
  { slug: 'laa', u21: 2, value: 'LAA bore', label: 'LAA bore', blurb: 'Long-term affected: impact of 5 m or more predicted at some time' },
  { slug: 'none', u21: 0, value: 'Not predicted to be impacted', label: 'Not predicted to be impacted', blurb: 'No impact of 5 m or more predicted' },
]
export const DEFAULT_CATS = ['iaa25', 'net', 'laa']
const CAT_BY_SLUG = Object.fromEntries(CATS.map(c => [c.slug, c]))
const CAT_BY_U21 = Object.fromEntries(CATS.map(c => [c.u21, c]))

/** The seven staff QA presets, names and where clauses verbatim; `test` builds the client side predicate from the lookups. */
export const PRESETS = [
  { slug: 'newly', agg: 'new25', label: 'Newly listed in UWIR 2025 (map category not updated)', where: "UWIR_2021_category = 'Not predicted to be impacted' AND UWIR25_cat IN ('IAA (UWIR 2025)','LAA (UWIR 2025)')",
    test: (P, X) => (i) => P.u21[i] === X.u21None && (P.cat[i] === X.catIaa25 || P.cat[i] === X.catLaa25) },
  { slug: 'carried', agg: 'carried', label: 'Carried forward from a previous UWIR, no impact now modelled', where: "UWIR25_cat LIKE '%Previous UWIR%' AND UWIR25_impact_status = 'No impact predicted'",
    test: (P, X) => (i) => X.catPrev.has(P.cat[i]) && P.impact[i] === X.impNone },
  { slug: 'delisted', agg: 'delisted', label: 'No longer listed', where: "UWIR_2021_category <> 'Not predicted to be impacted' AND UWIR25_cat = 'Not listed'",
    test: (P, X) => (i) => P.u21[i] !== X.u21None && P.cat[i] === X.catNone },
  { slug: 'abandoned', agg: 'abandoned', label: 'Abandoned but listed', where: "Bore_status = 'Abandoned and destroyed' AND UWIR25_cat <> 'Not listed'",
    test: (P, X) => (i) => P.status[i] === X.stAD && P.cat[i] !== X.catNone },
  { slug: 'mga', agg: 'mga', label: 'Make good agreement outstanding', where: "MGA_status IN ('In negotiations','Not commenced')",
    test: (P, X) => (i) => X.mgaOpen.has(P.mga[i]) },
  { slug: 'pre2029', agg: 'soon', label: 'Impacts predicted before 2029', where: "UWIR25_impact_status = 'Impacts predicted (<2029)'",
    test: (P, X) => (i) => P.impact[i] === X.impSoon },
  { slug: 'lowconf', agg: 'lowconf', label: 'Listed with low aquifer confidence', where: "Aquifer_confidence = 'Low' AND UWIR25_cat <> 'Not listed'",
    test: (P, X) => (i) => P.conf[i] === X.confLow && P.cat[i] !== X.catNone },
]
const PRESET_BY_SLUG = Object.fromEntries(PRESETS.map(p => [p.slug, p]))
/** Chip swatches of the three grey coal measure formations are lifted a little so they read on the dark panel (the owner does the same). */
const SWATCH = { UJCM: '#8C8C8C', LJCM: '#A8A8A8', TCM: '#C4C4C4' }

/** The owner's normaliseRN: strips a leading "RN", spaces and commas; 1 to 10 digits; 10 <= n <= 1,300,000,000; null otherwise. */
export function normaliseRN(input) {
  const s = String(input == null ? '' : input).trim().replace(/^rn\s*[:#.-]?\s*/i, '').replace(/[\s,]/g, '')
  if (!/^\d{1,10}$/.test(s)) return null
  const n = parseInt(s, 10)
  return (n >= 10 && n <= 1300000000) ? n : null
}
/** The owner's shortBadge from the impact status and the UWIR25 category strings: text and a tone class. */
export function shortBadge(impact, cat) {
  const c = cat || ''
  if (impact === 'Impacts predicted (<2029)' || impact === 'Located in an IAA') return { text: 'IAA', tone: 'red' }
  if (impact === 'Impacts predicted (longterm)' || impact === 'Located in an LAA') return { text: 'LAA', tone: 'amber' }
  if (impact === 'No impact predicted' && c === 'Not listed') return { text: 'Not listed', tone: 'green' }
  if (impact === 'Limited contribution') return { text: 'Limited', tone: 'grey' }
  if (impact === 'AD before impacts predicted') return { text: 'Abandoned', tone: 'grey' }
  if (impact === 'Bore under review') return { text: 'Review', tone: 'blue' }
  return c === 'Not listed' ? { text: 'Not listed', tone: 'green' } : { text: c.replace(/ \(.*\)/, ''), tone: /^IAA/.test(c) ? 'red' : 'amber' }
}
/** IAA_trigger_display from the packed year and month (the owner's fmtTrigger; the release carries whole months here). */
export function fmtTrigger(ym) {
  const d = ymDate(ym); if (!d) return 'No short-term (IAA) trigger predicted'
  if (d.far) return 'Trigger timing not available'
  if (d.month === 12) return `5 m trigger predicted by the end of ${d.year}`
  return `5 m trigger predicted by the end of ${MONTHS[d.month - 1].slice(0, 3)} ${d.year}`   // the owner prints the day (31 Mar 2026); the pack keeps the month, and the published dates are quarter ends
}
/** LAA_max_display (the owner's fmtMaxDate). */
export function fmtMaxDate(ym, laa) {
  const d = ymDate(ym); if (!d) return laa > 0 ? 'timing not available' : 'no long-term impact predicted'
  if (d.far) return 'not reached within the modelled period: still slowly increasing at the end of the model run'
  const y = d.year
  if (y <= 2070) return `around ${MONTHS[d.month - 1].slice(0, 3)} ${y}`   // the owner's short months, as the chart tiles already use
  if (y <= 2100) return `around ${y}`
  if (y <= 2998) return `well after 2100 (the model places the peak around ${y})`
  return 'not reached within the modelled period: still slowly increasing at the end of the model run'
}
const isoYM = (ym) => { const d = ymDate(ym); return !d || d.far ? '' : `${d.year}-${String(d.month).padStart(2, '0')}` }

export class BoreSearch {
  /** @param app the App (overlays, data, borePanel, selectRN, cameraTo); the cards mount into #bore-search, #bs-cats and #bs-contours */
  constructor({ app }) {
    this.app = app
    this.root = document.querySelector('#bore-search'); this.catsRoot = document.querySelector('#bs-cats'); this.ctRoot = document.querySelector('#bs-contours')
    this.recent = this._loadRecent()
    this.near = null            // { x, y, lon, lat, label, kind: 'place' | 'location' | 'bore', km, list, exclude }
    this.preset = null          // preset slug
    this.suggestions = []; this.sugIdx = -1; this.addrSuggestions = []
    this._renderCard()
    this._wireCard()
  }
  get D() { return this.app.data }
  get ov() { return this.app.overlays }

  /** After the data loads: lookup indexes, the sorted RN index, the preset predicates and counts, the chips. */
  init() {
    const D = this.D, L = D.lookups, P = D.points.reg
    const ix = (arr, name, dflt = -1) => { const i = (arr || []).indexOf(name); return i < 0 ? dflt : i }
    this.X = {
      u21None: ix(L.u21, 'Not predicted to be impacted', 0), catNone: ix(L.cat, 'Not listed', 0), catIaa25: ix(L.cat, 'IAA (UWIR 2025)'), catLaa25: ix(L.cat, 'LAA (UWIR 2025)'),
      catPrev: new Set((L.cat || []).map((c, i) => /Previous UWIR/.test(c) ? i : -1).filter(i => i >= 0)), impNone: ix(L.impact, 'No impact predicted'), impSoon: ix(L.impact, 'Impacts predicted (<2029)'),
      stAD: ix(L.boreStatus, 'Abandoned and destroyed'), mgaOpen: new Set([ix(L.mga, 'In negotiations'), ix(L.mga, 'Not commenced')].filter(i => i >= 0)), confLow: ix(L.confidence, 'Low'),
      abandoned: new Set(['Abandoned and destroyed', 'Abandoned but usable', 'Could not be found'].map(s => ix(L.boreStatus, s)).filter(i => i >= 0)),
    }
    // the RN index for the typeahead: numbers sorted, with the register index of each
    const n = P.rn.length, order = new Uint32Array(n); for (let i = 0; i < n; i++) order[i] = i
    order.sort((a, b) => P.rn[a] - P.rn[b])
    this.rnOrder = order; this.rnSorted = new Float64Array(n); for (let k = 0; k < n; k++) this.rnSorted[k] = P.rn[order[k]]
    // presets: predicates and counts (checked against the pack's aggregates in QA)
    this.presetFns = {}; this.presetCounts = {}
    for (const p of PRESETS) { const fn = p.test(P, this.X); this.presetFns[p.slug] = fn; let c = 0; for (let i = 0; i < n; i++) if (fn(i)) c++; this.presetCounts[p.slug] = c }
    const agg = (D.agg && D.agg.regCountsByCat) || {}
    this.catCounts = {}; for (const c of CATS) { let v = agg[c.value]; if (!Number.isFinite(v)) { v = 0; for (let i = 0; i < n; i++) if (P.u21[i] === c.u21) v++ } this.catCounts[c.slug] = v }
    this.total = Object.values(this.catCounts).reduce((a, b) => a + b, 0) || n
    this._renderCats(); this._renderContours(); this.sync()
    if (this.ov) this.ov.addEventListener('regfilter', () => { this.sync(); this._flagSelected(); this._legend() })
  }

  // --- the card -----------------------------------------------------------------------------------------------------
  _renderCard() {
    const started = this._started()
    this.root.innerHTML = `
      <div class="bs-head"><h3>Find a bore</h3><span class="bs-vintage" title="Release of the OGIA bore assessment data shown here">Data: ${DATA_VINTAGE}</span></div>
      <label class="bs-label" for="bs-rn">Bore registration number (RN)</label>
      <form class="bs-form" id="bs-rn-form" autocomplete="off" novalidate>
        <div class="bs-field"><input id="bs-rn" class="ld-input" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" placeholder="e.g. 207803" aria-describedby="bs-rn-help" aria-autocomplete="list" aria-controls="bs-suggest" aria-expanded="false" />
        <div class="ld-suggest bs-suggest" id="bs-suggest" role="listbox" hidden></div></div>
        <button type="submit" class="chip primary" id="bs-go">Search</button>
      </form>
      <div class="bs-help" id="bs-rn-help">Numbers only. The RN is printed on your bore card or licence.</div>
      <div class="bs-error" id="bs-err" role="alert" hidden></div>
      <div class="bs-recent" id="bs-recent" hidden></div>
      <label class="bs-label" for="bs-addr">Find bores near an address</label>
      <form class="bs-form" id="bs-addr-form" autocomplete="off" novalidate>
        <div class="bs-field"><input id="bs-addr" class="ld-input" type="text" autocomplete="off" placeholder="Town, road or property address" aria-autocomplete="list" aria-controls="bs-addr-suggest" aria-expanded="false" />
        <div class="ld-suggest bs-suggest" id="bs-addr-suggest" role="listbox" hidden></div></div>
        <button type="button" class="chip bs-locate" id="bs-locate" title="Use my location" aria-label="Use my location"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="8"/></svg><span class="sr-only">Use my location</span></button>
        <button type="button" class="chip bs-locate" id="bs-home" title="Reset view" aria-label="Reset view"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/></svg><span class="sr-only">Reset view</span></button>
      </form>
      <details class="bs-start" id="bs-start"${started ? '' : ' open'}>
        <summary>Start here</summary>
        <p>This tool shows whether OGIA's UWIR 2025 predicts that coal seam gas water extraction will lower the water level in a bore, by how much and roughly when. It covers registered bores in the Surat Cumulative Management Area only.</p>
        <div class="row gap wrap bs-startbtns"><button type="button" class="chip xs" data-start="rn">I know my bore's registration number</button><button type="button" class="chip xs" data-start="addr">Find bores near an address</button><button type="button" class="chip xs" data-start="locate">Use my location</button></div>
        <details class="bs-where" id="bs-where"><summary>Where do I find my RN?</summary><p>The registration number (RN) is a 2 to 10 digit number printed on your bore card, water licence, driller's report or correspondence from OGIA or the gas company. If you cannot find it, use the address search above to list bores near your property.</p></details>
      </details>
      <div class="bs-notfound" id="bs-notfound" hidden></div>`
    const q = (id) => this.root.querySelector(`#${id}`)
    this.els = { rnForm: q('bs-rn-form'), rn: q('bs-rn'), go: q('bs-go'), suggest: q('bs-suggest'), err: q('bs-err'), recent: q('bs-recent'), addrForm: q('bs-addr-form'), addr: q('bs-addr'), addrSuggest: q('bs-addr-suggest'), locate: q('bs-locate'), home: q('bs-home'), start: q('bs-start'), where: q('bs-where'), notfound: q('bs-notfound') }
    this._renderRecent()
  }
  _wireCard() {
    const E = this.els
    E.rnForm.addEventListener('submit', (e) => { e.preventDefault(); this.search(E.rn.value) })
    E.rn.addEventListener('input', () => { E.err.hidden = true; E.rn.removeAttribute('aria-invalid'); E.notfound.hidden = true; this._typeahead() })
    E.rn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); this._moveSuggest(1) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); this._moveSuggest(-1) }
      else if (e.key === 'Enter') { e.preventDefault(); if (!E.suggest.hidden && this.sugIdx >= 0) this._pickSuggestion(this.sugIdx); else this.search(E.rn.value) }
      else if (e.key === 'Escape') { if (!E.suggest.hidden) { this._hideSuggest(); e.stopPropagation() } else if (!E.notfound.hidden) { E.notfound.hidden = true; e.stopPropagation() } else E.rn.blur() }
    })
    E.rn.addEventListener('blur', () => setTimeout(() => this._hideSuggest(), 150))
    E.suggest.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); this._pickSuggestion(Number(b.dataset.i)) } })
    E.recent.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rn]'); if (b) { E.rn.value = b.dataset.rn; this.search(b.dataset.rn); return }
      if (e.target.closest('.bs-clear')) { this.recent = []; this._saveRecent(); this._renderRecent() }
    })
    E.addrForm.addEventListener('submit', (e) => { e.preventDefault(); this.searchAddress(E.addr.value) })
    E.addr.addEventListener('input', () => this._addrSuggest(E.addr.value))
    E.addr.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!E.addrSuggest.hidden) { E.addrSuggest.hidden = true; e.stopPropagation() } else E.addr.blur() } })
    E.addr.addEventListener('blur', () => setTimeout(() => { E.addrSuggest.hidden = true }, 150))
    E.addrSuggest.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); const s = this.addrSuggestions[Number(b.dataset.i)]; E.addrSuggest.hidden = true; if (s) { E.addr.value = s.label; this.searchAddress(s) } } })
    E.locate.addEventListener('click', () => this.useMyLocation())
    E.home.addEventListener('click', () => { this.app.preset('overview'); toast('View reset') })   // the reference map's house button: the opening viewpoint
    E.start.addEventListener('click', (e) => { const b = e.target.closest('[data-start]'); if (!b) return; const k = b.dataset.start; if (k === 'rn') E.rn.focus(); else if (k === 'addr') E.addr.focus(); else this.useMyLocation() })
    E.notfound.addEventListener('click', (e) => { if (e.target.closest('.bs-nf-close')) E.notfound.hidden = true })
  }
  _started() { try { return localStorage.getItem(START_KEY) === '1' } catch (e) { return false } }
  /** The first search collapses "Start here" for good (remembered in this browser). */
  _markStarted() { if (this.els.start.open) this.els.start.open = false; try { localStorage.setItem(START_KEY, '1') } catch (e) { /* private mode */ } }
  focusRN() { this.els.rn.focus(); this.els.rn.select() }
  /** Esc order inside the card: suggestions, then the not found card. True when something closed. */
  escape() {
    const E = this.els
    if (!E.suggest.hidden) { this._hideSuggest(); return true }
    if (!E.addrSuggest.hidden) { E.addrSuggest.hidden = true; return true }
    if (!E.notfound.hidden) { E.notfound.hidden = true; return true }
    return false
  }

  // --- RN search ----------------------------------------------------------------------------------------------------
  search(text) {
    const E = this.els; this._hideSuggest()
    const rn = normaliseRN(text)
    if (rn === null) { E.err.textContent = 'Enter the registration number as digits only, for example 207803.'; E.err.hidden = false; E.rn.setAttribute('aria-invalid', 'true'); E.rn.focus(); return false }
    E.err.hidden = true; E.rn.removeAttribute('aria-invalid'); E.rn.value = String(rn)
    this._markStarted()
    const ok = this.app.selectRN(rn, { from: 'search' })
    if (ok) { E.notfound.hidden = true; this._remember(rn); return true }
    this._notFound(rn); return false
  }
  _notFound(rn) {
    const E = this.els
    E.notfound.innerHTML = `<div class="bs-nf-head"><b>We could not find RN ${esc(rn)} in the Surat CMA bore list</b><button type="button" class="icon-btn small bs-nf-close" aria-label="Close">✕</button></div>
      <p>Check the number: it should be digits only, without letters or spaces.</p>
      <a class="chip bs-nf-link" href="${QLD_BORE(rn)}" target="_blank" rel="noopener">Your bore may be outside the Surat CMA. Open the statewide bore report for this RN.</a>
      <p>Your bore may be new or not yet registered. This tool uses OGIA's ${DATA_VINTAGE} data release. Contact OGIA if you believe your bore should be listed.</p>`
    E.notfound.hidden = false; E.start.open = false
    E.notfound.scrollIntoView({ block: 'nearest' })
  }
  /** Register indices whose RN starts with the typed digits, in RN order, at most `limit`. */
  rnPrefix(prefix, limit = 8) {
    const out = [], S = this.rnSorted, O = this.rnOrder; if (!S) return out
    const p = String(prefix).replace(/^0+/, '') || '0', len = p.length
    for (let L = len; L <= 10 && out.length < limit; L++) {
      const scale = Math.pow(10, L - len), lo = Number(p) * scale, hi = lo + scale - 1
      let a = 0, b = S.length; while (a < b) { const m = (a + b) >> 1; if (S[m] < lo) a = m + 1; else b = m }
      for (let k = a; k < S.length && S[k] <= hi && out.length < limit; k++) out.push(O[k])
    }
    return out
  }
  badge(i) { const L = this.D.lookups, P = this.D.points.reg; return shortBadge(L.impact[P.impact[i]], L.cat[P.cat[i]]) }
  _typeahead() {
    clearTimeout(this._typeT)
    this._typeT = setTimeout(() => {
      const raw = this.els.rn.value.trim().replace(/^rn\s*[:#.-]?\s*/i, '').replace(/[\s,]/g, '')
      if (!/^\d{3,9}$/.test(raw)) { this._hideSuggest(); return }
      this._renderSuggest(this.rnPrefix(raw, 8))
    }, 250)
  }
  _renderSuggest(list) {
    const E = this.els, L = this.D.lookups, P = this.D.points.reg
    this.suggestions = list; this.sugIdx = -1
    if (!list.length) { this._hideSuggest(); return }
    E.suggest.innerHTML = list.map((i, k) => {
      const b = this.badge(i), form = L.regFormations[P.form[i]] || '', meta = [form, this.X.abandoned.has(P.status[i]) ? 'abandoned' : null].filter(Boolean).join(' · ')
      return `<button type="button" role="option" id="bs-opt-${k}" data-i="${k}" aria-selected="false"><span class="rn mono">${P.rn[i]}</span><span class="bs-badge ${b.tone}">${esc(b.text)}</span><small>${esc(meta)}</small></button>`
    }).join('')
    E.suggest.hidden = false; E.rn.setAttribute('aria-expanded', 'true')
    E.suggest.scrollIntoView({ block: 'nearest' })   // the list opens inside the scrolling pane: bring its tail into view
  }
  _hideSuggest() { const E = this.els; E.suggest.hidden = true; E.rn.setAttribute('aria-expanded', 'false'); this.suggestions = []; this.sugIdx = -1; clearTimeout(this._typeT) }
  _moveSuggest(d) {
    const E = this.els; if (E.suggest.hidden || !this.suggestions.length) return
    this.sugIdx = (this.sugIdx + d + this.suggestions.length) % this.suggestions.length
    ;[...E.suggest.children].forEach((c, i) => c.setAttribute('aria-selected', String(i === this.sugIdx)))
    E.rn.setAttribute('aria-activedescendant', `bs-opt-${this.sugIdx}`)
  }
  _pickSuggestion(k) { const i = this.suggestions[k]; if (i === undefined) return; const rn = this.D.points.reg.rn[i]; this._hideSuggest(); this.els.rn.value = String(rn); this.search(rn) }
  _loadRecent() { try { const a = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(a) ? a.filter(n => Number.isFinite(n)).slice(0, 8) : [] } catch (e) { return [] } }
  _saveRecent() { try { localStorage.setItem(RECENT_KEY, JSON.stringify(this.recent)) } catch (e) { /* private mode */ } }
  /** Remember a found RN (last 8, newest first), stored only in this browser. */
  _remember(rn) { this.recent = [rn, ...this.recent.filter(n => n !== rn)].slice(0, 8); this._saveRecent(); this._renderRecent() }
  _renderRecent() {
    const E = this.els; if (!E) return
    E.recent.hidden = !this.recent.length
    E.recent.innerHTML = this.recent.length ? `<span class="bs-recent-lab">Recent:</span>${this.recent.map(n => `<button type="button" class="chip xs mono" data-rn="${n}">${n}</button>`).join('')}<button type="button" class="bs-clear" title="Nothing is sent to OGIA; this list is stored only in your browser">Clear</button>` : ''
  }

  // --- nearby (D13.3) ------------------------------------------------------------------------------------------------
  _sceneKm(lon, lat) { const [mx, my] = toMga(lon, lat); return [(mx - this.app.model.cx) / 1000, (my - this.app.model.cy) / 1000] }
  _lonLat(x, y) { return toLonLat(x * 1000 + this.app.model.cx, y * 1000 + this.app.model.cy) }
  async _addrSuggest(text) {
    const E = this.els, q = String(text || '').trim()
    clearTimeout(this._addrT)
    if (this._addrAbort) this._addrAbort.abort()
    if (q.length < 2) { E.addrSuggest.hidden = true; return }
    this._addrT = setTimeout(async () => {
      const ctl = new AbortController(); this._addrAbort = ctl
      const local = townMatches(q, 6)
      if (local.length) this._showAddrSuggestions(local)   // towns answer at once; the geocoder's places are merged in when they arrive
      try {
        const list = await suggest(q, { signal: ctl.signal, limit: 6 })
        if (ctl.signal.aborted) return
        this._showAddrSuggestions(list)
      } catch (e) { if (e.name !== 'AbortError' && !local.length) E.addrSuggest.hidden = true }
    }, 250)
  }
  _showAddrSuggestions(list) {
    const E = this.els; this.addrSuggestions = list
    E.addrSuggest.innerHTML = list.map((s, i) => `<button type="button" role="option" data-i="${i}"><span>${esc(s.label)}</span><small>${s.source === 'town' ? 'town' : 'place'}</small></button>`).join('')
    E.addrSuggest.hidden = !list.length; E.addr.setAttribute('aria-expanded', String(!!list.length))
  }
  /** Resolve the typed place (towns first, then the ArcGIS World geocoder) and list the bores around it. */
  async searchAddress(textOrSuggestion) {
    const E = this.els, text = typeof textOrSuggestion === 'string' ? textOrSuggestion.trim() : (textOrSuggestion && textOrSuggestion.label) || ''
    if (!text) { E.addr.focus(); return }
    clearTimeout(this._addrT); if (this._addrAbort) this._addrAbort.abort()   // a pending suggestion list must not reopen over the result
    E.addrSuggest.hidden = true; E.locate.disabled = true
    let r = null
    try { r = await find(textOrSuggestion) }
    catch (e) {
      // the geocoder did not answer: say so and offer the towns in the data instead
      toast('Address search is not available right now')
      const towns = townList(), q = text.toLowerCase()
      const hits = towns.filter(t => t.name.toLowerCase().includes(q)); this._showAddrSuggestions((hits.length ? hits : towns).slice(0, 8).map(t => ({ label: `${t.name}, Queensland`, lon: t.lon, lat: t.lat, source: 'town' })))
      E.locate.disabled = false; return
    }
    E.locate.disabled = false
    if (!r) { toast(`Nothing found for "${text}"`); return }
    this._markStarted()
    this.nearby({ lon: r.lon, lat: r.lat, label: r.label.replace(/, Queensland$/, ''), kind: 'place' }, 5)
  }
  useMyLocation() {
    if (!navigator.geolocation) { toast('Location is not available in this browser. Try the address search.'); return }
    const E = this.els; E.locate.disabled = true
    navigator.geolocation.getCurrentPosition((pos) => {
      E.locate.disabled = false
      const lon = pos.coords.longitude, lat = pos.coords.latitude, [x, y] = this._sceneKm(lon, lat)
      const inside = this.ov && this.ov.polygonAt(x, y, { visibleOnly: false, kinds: ['cma'] })
      if (!inside) { toast('Your location is outside the Surat CMA'); return }
      this._markStarted()
      this.nearby({ lon, lat, label: 'your location', kind: 'location' }, 5)
    }, () => { E.locate.disabled = false; toast('Location not available. Try the address search.') }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 })
  }
  /** The list around a register bore (the card's "Nearby bores"), the bore itself left out. */
  nearbyAt(regIndex, km = 5) {
    const P = this.D.points.reg; if (!(regIndex >= 0 && regIndex < P.rn.length)) return
    const [lon, lat] = this._lonLat(P.x[regIndex], P.y[regIndex])
    this.nearby({ lon, lat, label: `RN ${P.rn[regIndex]}`, kind: 'bore', exclude: regIndex }, km)
  }
  /**
   * Bores within km of a WGS84 point, listed in the detail panel (nearest 60) and marked on the map inside a dashed
   * ring; 2, 5 or 10 km, widened to 15 when a place has none. Turns the register on and relaxes the filter inside the ring.
   */
  nearby(anchor, km = 5, { camera = true } = {}) {
    const app = this.app, ov = this.ov; if (!ov) return
    if (![2, 5, 10, 15].includes(km)) km = 5
    const [x, y] = this._sceneKm(anchor.lon, anchor.lat)
    const exclude = anchor.kind === 'bore' ? anchor.exclude : -1
    let list = ov.regWithin(x, y, km, { exclude }), used = km
    if (!list.length && anchor.kind !== 'bore' && km < 15) { list = ov.regWithin(x, y, 15, { exclude }); used = 15 }
    this.near = { ...anchor, x, y, km: used, list, exclude }
    if (app.appMode !== 'explore') app.enterExplore(false, { profile: 'none' })
    if (!ov.visible.reg) app.setOverlay('reg', true)
    ov.setNearby({ x, y, r: used, indices: list.slice(0, 60).map(e => e.index) })
    this._renderNearby()
    if (camera) app.cameraClear({ x, y, z: app._groundZ(x, y), dist: Math.max(3, used * 2.7), el: 70 })
    app._syncUrlSoon()
  }
  _renderNearby() {
    const N = this.near, bp = this.app.borePanel, L = this.D.lookups, P = this.D.points.reg
    const body = bp.open({ title: `Bores near ${N.label}`, colour: '#ffd166', sub: `within ${N.km} km`, cls: 'nearby' })
    const seg = `<div class="seg sm bs-radius" role="group" aria-label="Search radius">${[2, 5, 10].map(r => `<button type="button" data-km="${r}" class="${r === N.km ? 'active' : ''}" aria-pressed="${r === N.km}">${r} km</button>`).join('')}</div>`
    let html = `<div class="row gap wrap bs-near-head">${seg}<span class="hint bs-within">within ${N.km} km</span></div>`
    if (!N.list.length) html += `<div class="bs-empty">${N.kind === 'bore' ? `No other registered bores within ${N.km} km.` : 'No registered bores within 15 km of this point. Your bore may be outside the Surat CMA.'}</div>`
    else {
      const counts = {}; for (const e of N.list) { const b = this.badge(e.index).text; counts[b] = (counts[b] || 0) + 1 }
      const order = ['IAA', 'LAA', 'Limited', 'Review', 'Abandoned', 'Not listed'], rank = (k) => { const i = order.indexOf(k); return i < 0 ? order.length : i }   // the same order for every query
      html += `<div class="bs-summary">${N.list.length} bore${N.list.length === 1 ? '' : 's'} within ${N.km} km: ${Object.entries(counts).sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0])).map(([k, n]) => `${n} ${esc(k)}`).join(', ')}</div>`
      html += `<div class="bs-rows">${N.list.slice(0, 60).map(e => {
        const i = e.index, b = this.badge(i), form = L.regFormations[P.form[i]] || '', purpose = L.purpose[P.purpose[i]] || ''
        const meta = [form, purpose && purpose !== 'not specified' ? purpose : null].filter(Boolean).join(' · ')
        return `<button type="button" class="bs-row" data-i="${i}" data-rn="${P.rn[i]}" title="${esc(`${e.dist < 10 ? e.dist.toFixed(1) : Math.round(e.dist)} km ${e.dir} · RN ${P.rn[i]} · ${b.text} · ${meta}`)}"><span class="dist mono">${e.dist < 10 ? e.dist.toFixed(1) : Math.round(e.dist)} km ${e.dir}</span><span class="rn mono">${P.rn[i]}</span><span class="bs-badge ${b.tone}">${esc(b.text)}</span><span class="meta">${esc(meta)}</span></button>`
      }).join('')}</div>`
      if (N.list.length > 60) html += `<div class="hint">Showing the nearest 60 of ${N.list.length}.</div>`
    }
    body.innerHTML = html
    body.querySelector('.bs-radius').addEventListener('click', (e) => { const b = e.target.closest('[data-km]'); if (b) this.nearby(this.near, Number(b.dataset.km)) })
    const rows = body.querySelector('.bs-rows')
    if (rows) {
      rows.addEventListener('pointerover', (e) => { const r = e.target.closest('.bs-row'); if (r) this.ov.setNearHot(Number(r.dataset.i)) })
      rows.addEventListener('pointerleave', () => this.ov.setNearHot(-1))
      rows.addEventListener('click', (e) => { const r = e.target.closest('.bs-row'); if (!r) return; this.ov.setNearHot(-1); const rn = Number(r.dataset.rn); if (this.app.selectRN(rn, { from: 'nearby' })) this._remember(rn) })
    }
  }
  /** The detail panel closed, or a chapter changed: the ring and the marks go; the register stays as it is. */
  clearNearby() { if (!this.near) return; this.near = null; if (this.ov) { this.ov.setNearby(null); this.ov.setNearHot(-1) } this.app._syncUrlSoon() }
  /** The nearby list again (the panel shows a bore card at the moment). */
  reopenNearby() { if (this.near) this.nearby(this.near, this.near.km, { camera: false }) }

  // --- categories, presets, CSV (D13.4) --------------------------------------------------------------------------------
  _renderCats() {
    if (!this.catsRoot) return
    const chips = CATS.filter(c => c.slug !== 'none').map(c => `<button type="button" class="bs-cat" data-cat="${c.slug}" role="switch" aria-checked="false"><i style="background:${CAT_COLORS[c.u21]}"></i><span class="lab">${c.label}<small>${c.blurb}</small></span><b class="n mono">${fmt(this.catCounts[c.slug])}</b></button>`).join('')
    const all = CAT_BY_SLUG.none
    this.catsRoot.innerHTML = `
      <div class="bs-count" id="bs-count" aria-live="polite"></div>
      <div class="bs-chips">${chips}</div>
      <label class="bs-all" title="${all.blurb}"><input type="checkbox" id="bs-all" /><i style="background:${CAT_COLORS[all.u21]}"></i><span class="lab">All bores, including not predicted<small>${fmt(this.catCounts.none)} extra points: slower on the 3D map</small></span></label>
      <details class="bs-adv" id="bs-adv"><summary>Advanced</summary>
        <div class="bs-adv-title">Staff QA presets</div>
        <div class="bs-presets" role="radiogroup" aria-label="Staff QA presets">${PRESETS.map(p => `<button type="button" class="bs-preset" data-preset="${p.slug}" role="radio" aria-checked="false" title="${esc(p.where)}"><span>${p.label}</span><b class="mono">${fmt(this.presetCounts[p.slug])}</b></button>`).join('')}</div>
        <div class="row gap wrap bs-adv-actions"><button type="button" class="chip xs" id="bs-csv">Download filtered bores (CSV)</button><button type="button" class="chip xs" id="bs-reset">Reset map filters</button></div>
        <div class="hint">Current map filter, up to 2,000 rows.</div>
      </details>`
    this.catsRoot.addEventListener('click', (e) => {
      const cat = e.target.closest('[data-cat]'); if (cat) { this.toggleCat(cat.dataset.cat); return }
      const pre = e.target.closest('[data-preset]'); if (pre) { this.setPreset(this.preset === pre.dataset.preset ? null : pre.dataset.preset); return }
      if (e.target.closest('#bs-csv')) this.downloadCsv()
      else if (e.target.closest('#bs-reset')) this.resetFilters()
    })
    this.catsRoot.querySelector('#bs-all').addEventListener('change', (e) => this.setAll(e.target.checked))
  }
  /** Slugs of the categories on (from the layer's filter). */
  cats() { const F = this.ov.regFilter; return CATS.filter(c => F.cats[c.u21]).map(c => c.slug) }
  setCats(slugs) {
    const on = new Set(slugs.filter(s => CAT_BY_SLUG[s])); const arr = [false, false, false, false]
    for (const s of on) arr[CAT_BY_SLUG[s].u21] = true
    this.preset = null; this.ov.setRegCats(arr); this.app._afterDataChange()
  }
  toggleCat(slug) { const s = new Set(this.cats()); if (this.preset) this.preset = null; if (s.has(slug)) s.delete(slug); else s.add(slug); this.setCats([...s]) }
  /** The "All bores, including not predicted" switch: every category, or the default three. */
  setAll(on) { this.setCats(on ? CATS.map(c => c.slug) : DEFAULT_CATS) }
  setPreset(slug) {
    const p = slug && PRESET_BY_SLUG[slug] ? slug : null
    this.preset = p; this.ov.setRegPreset(p ? this.presetFns[p] : null); this.app._afterDataChange()
  }
  /** The card's "Show its category": the preset goes, the bore's map category comes on, and a toast says so. */
  showCategoryOf(i) {
    const c = CAT_BY_U21[this.D.points.reg.u21[i]]; if (!c) return
    const hadPreset = !!this.preset
    this.setCats([...new Set([...this.cats(), c.slug])])
    toast(hadPreset ? `Staff preset cleared; ${c.label} bores are now shown on the map.` : `${c.label} bores are now shown on the map.`)
  }
  resetFilters() { this.preset = null; this.ov.setRegPreset(null); this.ov.setRegCats([false, true, true, true]); this.setFormation(null, { fly: false }); this.app._afterDataChange() }
  /** Reflect the layer's filter in the chips, the switch, the presets, the count head and the contour chips (no events fire). */
  sync() {
    if (!this.catsRoot || !this.ov || !this.X) return
    const F = this.ov.regFilter, on = this.cats(), preset = F.preset ? this.preset : null
    if (!F.preset) this.preset = null
    for (const b of this.catsRoot.querySelectorAll('[data-cat]')) { const a = !preset && on.includes(b.dataset.cat); b.classList.toggle('active', a); b.setAttribute('aria-checked', String(a)) }
    const all = this.catsRoot.querySelector('#bs-all'); if (all) all.checked = !preset && on.includes('none')
    for (const b of this.catsRoot.querySelectorAll('[data-preset]')) { const a = b.dataset.preset === preset; b.classList.toggle('active', a); b.setAttribute('aria-checked', String(a)) }
    if (preset) this.catsRoot.querySelector('#bs-adv').open = true
    const head = this.catsRoot.querySelector('#bs-count')
    if (head) head.textContent = preset ? `${fmt(this.presetCounts[preset])} bores match the preset` : `${fmt(on.reduce((s, k) => s + this.catCounts[k], 0))} of ${fmt(this.total)} bores shown on the map`
    this._syncContours()
  }
  /** The card chip "Hidden by the current map filter" with "Show its category", for the selected register bore. */
  _flagSelected() {
    const bp = this.app.borePanel, sel = this.ov && this.ov.columns.selected
    if (!bp.root.hidden && sel && sel.key === 'reg' && sel.index >= 0 && bp.root.classList.contains('register')) this.flagHidden(sel.index)
  }
  flagHidden(i) {
    const bp = this.app.borePanel
    if (!this.ov || !this.ov.regHiddenByFilter(i)) { bp.clearFlag(); return }
    const row = bp.flag(`<span class="bs-caveat">Hidden by the current map filter</span><button type="button" class="chip xs" data-showcat>Show its category</button>`)
    row.querySelector('[data-showcat]').addEventListener('click', () => this.showCategoryOf(i))
  }
  /** The owner's export: the current map filter, up to 2,000 rows, with IAA_trigger_display and LAA_max_display. */
  downloadCsv() {
    const D = this.D, L = D.lookups, P = D.points.reg, ov = this.ov
    const rows = []; for (let i = 0, n = P.rn.length; i < n; i++) if (!ov.regHiddenByFilter(i)) rows.push(i)
    if (rows.length > 2000) { toast(`${fmt(rows.length)} bores match. Narrow the filter to 2,000 or fewer; full extracts come from ArcGIS Online.`); return }
    const where = this.preset ? PRESET_BY_SLUG[this.preset].where : `UWIR_2021_category IN (${this.cats().map(s => `'${CAT_BY_SLUG[s].value}'`).join(',')})`
    const cols = ['RN', 'UWIR_2021_category', 'UWIR25_cat', 'UWIR25_impact_status', 'IAA', 'IAA_trigger_date', 'LAA', 'LAA_max_date', 'Dominant_Formation', 'Secondary_Formations', 'Bore_purpose', 'Bore_status', 'Drilled_date', 'MGA_status', 'Baseline_assessment_submitted', 'Bore_assessment_submitted', 'Annual_review_2024_status', 'Aquifer_confidence', 'RULE_', 'GIS_LAT', 'GIS_LNG']
    const q = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
    const none = (s) => !s || s === 'None' || s === 'null' ? '' : s
    const lines = [`# OGIA bore assessment export, filter: ${where}, data release ${DATA_VINTAGE}`, [...cols, 'IAA_trigger_display', 'LAA_max_display'].join(',')]
    for (const i of rows) {
      const [lon, lat] = this._lonLat(P.x[i], P.y[i]), iaa = P.iaa[i] / 100, laa = P.laa[i] / 100
      const vals = [P.rn[i], L.u21[P.u21[i]], L.cat[P.cat[i]], L.impact[P.impact[i]], iaa.toFixed(2), isoYM(P.iaaDate && P.iaaDate[i]), laa.toFixed(2), isoYM(P.laaDate && P.laaDate[i]), L.regFormations[P.form[i]], L.secondaryFormations[P.secondary ? P.secondary[i] : 0], L.purpose[P.purpose[i]], none(L.boreStatus[P.status[i]]), P.drilled[i] || '', none(L.mga[P.mga[i]]), P.baseline && P.baseline[i] ? 'Yes' : '', P.boreAssess && P.boreAssess[i] ? 'Yes' : '', L.reviewComments[P.review ? P.review[i] : 0], none(L.confidence[P.conf[i]]), none(L.rules[P.rule ? P.rule[i] : 0]), lat.toFixed(6), lon.toFixed(6)]
      lines.push([...vals.map(q), q(fmtTrigger(P.iaaDate && P.iaaDate[i])), q(fmtMaxDate(P.laaDate && P.laaDate[i], laa))].join(','))
    }
    downloadText('ogia_bores_filtered.csv', lines.join('\n'), 'text/csv')
    toast(`${fmt(rows.length)} bores exported.`)
  }

  // --- predicted impact areas (D13.4 contours) -------------------------------------------------------------------------
  /** The twelve formations in the drawer's order with their display names and colours. */
  formations() {
    const D = this.D, order = (D.lookups.contourOrder || []).length ? D.lookups.contourOrder : [...new Set(D.contours.map(c => c.code))]
    return order.map(code => { const c = D.contours.find(x => x.code === code) || {}; const full = c.full === 'Cattle Creek' ? 'Cattle Creek Formation' : (c.full || code); return { code, full, color: c.color || (D.lookups.contourColors || {})[code] || '#ffffff', swatch: SWATCH[code] || c.color || '#ffffff' } })
  }
  _renderContours() {
    if (!this.ctRoot) return
    const F = this.formations()
    this.ctRoot.innerHTML = `
      <div class="bs-ct-legend"><span><i class="solid"></i>IAA: immediately affected area (solid)</span><span><i class="dash"></i>LAA: long-term affected area (dashed)</span></div>
      <div class="bs-forms" role="radiogroup" aria-label="Formation">${F.map(f => `<button type="button" class="bs-form-chip" data-fm="${f.code}" role="radio" aria-checked="false"><i style="background:${f.swatch}"></i>${esc(f.full)}</button>`).join('')}</div>
      <button type="button" class="chip xs bs-allforms" id="bs-allforms">Show all formations</button>`
    this.ctRoot.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fm]'); if (b) { this.setFormation(this.ov.contourFormation === b.dataset.fm ? null : b.dataset.fm); return }
      if (e.target.closest('#bs-allforms')) this.setFormation(null)
    })
  }
  /** Show one formation's IAA and LAA lines (the contours row comes on), flash them twice and fly to their extent; null shows all. */
  setFormation(code, { fly = true, flash = true } = {}) {
    const ov = this.ov, app = this.app; if (!ov) return
    const F = this.formations(), ok = code && F.some(f => f.code === code) ? code : null
    ov.setContourFormation(ok)
    if (ok && !ov.visible.contours) app.setOverlay('contours', true)
    if (ok && flash) ov.flashContours(ok)
    if (ok && fly) { const b = ov.contourExtent(ok); if (b) app.flyToExtent(b, 1.25) }
    app._afterDataChange()
  }
  /** Redraw the legend box (the register key follows the categories, the preset and the nearby ring). */
  _legend() { const dp = this.app.dataPanel; if (dp && dp.renderLegend) { try { dp.renderLegend() } catch (e) { console.warn('[boreSearch] legend', e) } } }
  _syncContours() {
    if (!this.ctRoot || !this.ov) return
    const fm = this.ov.contourFormation
    for (const b of this.ctRoot.querySelectorAll('[data-fm]')) { const a = b.dataset.fm === fm; b.classList.toggle('active', a); b.setAttribute('aria-checked', String(a)) }
    const all = this.ctRoot.querySelector('#bs-allforms'); if (all) all.classList.toggle('active', !fm)
  }
  /** Legend sections (the Data tab's key box) for the register categories and the impact areas while they are on. */
  legendSections() {
    const ov = this.ov, out = []; if (!ov || !this.X) return out
    const key = (title, rows, note) => out.push(`<div class="lkey"><h4>${title}</h4><div class="key">${rows.join('')}</div>${note ? `<div class="note">${note}</div>` : ''}</div>`)
    if (ov.visible.reg && ov.pointMode.reg === 'category') {
      const F = ov.regFilter, rows = []
      if (F.preset) { const p = PRESET_BY_SLUG[this.preset]; for (const c of CATS) rows.push(`<span><i style="background:${CAT_COLORS[c.u21]}"></i>${c.label}</span>`); key('Bore register, staff preset', rows, `${p ? p.label : 'Preset'}: ${fmt(this.presetCounts[this.preset])} bores. Click one for its predicted drop.`) }
      else { for (const c of CATS) if (F.cats[c.u21]) rows.push(`<span><i style="background:${CAT_COLORS[c.u21]}"></i>${c.label}</span>`); const n = this.cats().reduce((s, k) => s + this.catCounts[k], 0); key('Bore register by map category', rows, `${fmt(n)} of ${fmt(this.total)} registered bores, UWIR 2025. Click one for its predicted drop.${F.ring ? ' Every bore inside the ring is drawn.' : ''}`) }
    }
    if (ov.visible.contours) {
      const fm = ov.contourFormation, F = this.formations().filter(f => !fm || f.code === fm)
      const rows = F.map(f => `<span><i class="line" style="background:${f.swatch}"></i>${esc(f.full)}</span>`)
      key('Predicted impact areas', rows, 'IAA: immediately affected area (solid). LAA: long-term affected area (dashed). UWIR 2025.')
    }
    return out
  }

  // --- state: URL, chapters ------------------------------------------------------------------------------------------------
  /** cat=<slugs> when not the default, preset=<slug>, fm=<code>, ct=1 while the impact areas show, near=lat,lng,km. */
  stateForUrl(q) {
    const ov = this.ov; if (!ov || !this.X) return
    if (this.preset && ov.regFilter.preset) q.set('preset', this.preset)
    else { const on = this.cats().sort(); if (on.join(',') !== [...DEFAULT_CATS].sort().join(',')) q.set('cat', on.join(',')) }
    if (ov.contourFormation) q.set('fm', ov.contourFormation)
    if (ov.visible.contours) q.set('ct', '1')
    if (this.near) q.set('near', `${this.near.lat.toFixed(5)},${this.near.lon.toFixed(5)},${this.near.km}`)
  }
  /** Read the keys above (the nearby search runs once the app is ready: the result carries it). */
  applyUrl(q) {
    const ov = this.ov, out = {}; if (!ov) return out
    if (q.get('cat') != null) { const slugs = q.get('cat').split(',').filter(s => CAT_BY_SLUG[s]); if (slugs.length) { const arr = [false, false, false, false]; for (const s of slugs) arr[CAT_BY_SLUG[s].u21] = true; ov.setRegCats(arr) } }
    if (q.get('ab') === '1') ov.setRegCats([true, true, true, true])   // the older key
    const p = q.get('preset'); if (p && PRESET_BY_SLUG[p] && this.presetFns) { this.preset = p; ov.setRegPreset(this.presetFns[p]) }
    if (q.get('ct') === '1') ov.set('contours', true); else if (q.get('ct') === '0') ov.set('contours', false)
    const fm = q.get('fm'); if (fm) ov.setContourFormation(fm)
    const near = q.get('near'); if (near) { const [lat, lon, km] = near.split(',').map(Number); if (Number.isFinite(lat) && Number.isFinite(lon)) out.near = { lat, lon, km: [2, 5, 10, 15].includes(km) ? km : 5 } }
    return out
  }
  /** A chapter change or app.reset: the nearby ring, the preset and the formation filter go; the categories follow the chapter. */
  reset() { this.preset = null; if (this.ov) { this.ov.setRegPreset(null); this.ov.setContourFormation(null) } this.clearNearby() }
}
