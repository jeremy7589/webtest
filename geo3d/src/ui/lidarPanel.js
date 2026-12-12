// The LiDAR tab (explore_v2_spec D10.3, parity spec D15): every LiDAR Explorer tool under one roof. Simple shows the
// everyday tools (the drape, the eleven captures, a transect, a point, measuring, search); Advanced adds Chart 2, the
// heat map, terrain styles, Generate, Compare two, exaggeration and exports. Labels, notes and stat tiles follow the
// Explorer (research/apps/lidar.md) so the same facts read the same way; the scene work is in scene/lidar.js.
import * as THREE from 'three'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { toast, downloadText, copyText } from './util.js'
import { suggest, find, lotPlan, lotPlanAt, normaliseLotPlan } from './geocode.js'
import { profileChart, changeChart, slopeChart, timeChart } from './charts.js'
import { toLonLat, toMga } from '../scene/context.js'
import { RAMPS, SLOPE_LABELS, SLOPE_COLORS, HEAT_COLORS, CONTOUR_INTERVALS, CONTOUR_COLORS, TILT_RAMP, rampColor, gridValueAt, crossSlope } from '../scene/lidar.js'

const SIZES = [2000, 4000, 8000]
const CELL_FOR = { 2000: 8, 4000: 8, 8000: 16 }
const MAX_VIEW_KM = 20
const STYLE_NAMES = { hs: 'Hillshade', md: 'Multi-directional hillshade', tint: 'Tinted hillshade', contours: 'Contours (lines)', slope: 'Slope (% rise)' }
const METRICS = [
  ['net', 'Net change · latest − earliest capture in each cell'],
  ['rate', 'Rate of change · m/year fitted through all captures'],
  ['pair', 'Two captures · B − A (pair from the Transect panel)'],
  ['tilt', 'Change in slope · tilt caused by uneven movement, latest vs earliest (%)'],
]
const DETAIL = [[80, 'Coarse (fast)'], [140, 'Medium'], [200, 'Fine (slower)']]
const EXAG_CHIPS = [1, 2, 3, 5, 10]
const A_COLOR = 'rgb(255,214,130)', B_COLOR = 'rgb(125,211,252)'
const MARKER_COLOR = `rgb(${HEAT_COLORS.rise.join(',')})`
const INTERPRETATION = 'Exploratory observed elevation differences, not a validated subsidence diagnosis. Verify datum, survey error, coverage and processing. Display thresholds are not detection limits.'
const MODE_TITLE = 'Simple shows the everyday tools. Advanced adds Chart 2, the heat map, terrain styles, Generate terrain, Compare two, exaggeration and exports.'
const THRESHOLD_TITLE = 'Display filter only. This is not a validated detection limit or survey uncertainty.'
const KEYS_HINT = 'N new transect · Esc stop drawing or reading · I read a point'
const COMPARE_NOTE = 'The solid surface stays put; the other one appears over or under it as a ghost as you move the slider (0% hidden, 100% fully there), so a hill or a pit that changed between the two dates emerges out of the reference. Each surface carries a label with its date.'
const SLOPE_NOTE = 'Slope is taken across 10 m centred on the point (heights 5 m east, west, north and south), in % rise; hover a value for degrees and the exact downslope direction.'
const SLOPE_LEGEND_NOTE = 'Slope in % rise (1 % = 1 m per 100 m; 5 % ≈ 2.9°, 20 % ≈ 11.3°).'
const HEAT_LEAD = 'Compares the LiDAR captures cell by cell across an area and paints where the ground has lowered (red) or risen (blue), so you know where to go and draw a transect.'
const HEAT_THR_NOTE = 'Net and pair maps use the Transect threshold in metres (default 0.05 m). Rate maps use the separate m/year setting; change-in-slope maps use the % setting. These are display filters, not validated detection limits.'
const HEAT_EMPTY = 'No valid local extremes exceed this display threshold. This does not establish ground stability.'
const MEASURE_HINT = 'Pick Distance or Area, then click on the map. Double-click to finish.'
const MEASURE_NOTE = 'Distance reports direct, horizontal and vertical separation. Area measurements use a planar calculation and do not represent terrain surface area.'
const GOTO_NOTE = 'WGS84 decimal degrees, latitude then longitude.'
const SEARCH_PLACEHOLDER = 'Find an address, place or Lot/Plan (e.g. 235AG1047)'
const GENERATE_NOTE = 'Changing the captures or the style regenerates automatically; moving the camera needs a press of Generate.'
const SIMPLE_HINT = 'Other styles, Generate terrain, Compare two and vertical exaggeration are in Advanced (top of this tab).'
const MAX_HEAT_M = 8000   // the largest heat map square (the largest Generate size)
const STRIP_T0 = Date.UTC(2014, 5, 1), STRIP_T1 = Date.UTC(2027, 0, 1)
const DAY = 86400000, YEAR_MS = 365.25 * DAY
const MAGNIFIER = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>'

const fin = (v) => Number.isFinite(v)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
/** Fixed decimals with a real minus sign; `empty` for anything that is not a number. */
const num = (v, d = 2, empty = 'no data') => fin(v) ? (v < 0 ? '−' : '') + Math.abs(v).toFixed(d) : empty
/** Signed value ("+0.12", "−0.08", "0.00"); the Explorer's fmtDelta prints a dash for nothing, we print a dot. */
const signed = (v, d = 2, empty = '·') => fin(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d) : empty
const fmtDist = (m) => fin(m) ? (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`) : '·'
const fmtLen = (m) => fin(m) ? (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 1 : 2)} km` : `${Math.round(m)} m`) : '·'
const fmtArea = (m2) => fin(m2) ? (m2 >= 1e6 ? `${(m2 / 1e6).toFixed(2)} km²` : m2 >= 1e4 ? `${(m2 / 1e4).toFixed(2)} ha` : `${Math.round(m2).toLocaleString('en-AU')} m²`) : '·'
const pct = (v, d = 0) => fin(v) ? `${v.toFixed(d)}%` : '·'
const deg = (slopePct) => fin(slopePct) ? Math.atan(slopePct / 100) * 180 / Math.PI : NaN
const rgb = (c) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`
const compass = (a) => fin(a) ? ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((a % 360) + 360) % 360 / 45) % 8] : ''
const mean = (arr) => { let s = 0, n = 0; for (const v of arr) if (fin(v)) { s += v; n++ } return n ? s / n : NaN }
const median = (arr) => { const v = Array.from(arr).filter(fin).sort((a, b) => a - b); if (!v.length) return NaN; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2 }
/** Least squares of value against time: slope per ms, intercept at t0, r². */
function linearFit(ts, vs) {
  const n = ts.length; if (n < 2) return null
  const t0 = ts[0], mt = ts.reduce((s, t) => s + (t - t0), 0) / n, mv = vs.reduce((s, v) => s + v, 0) / n
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) { const dx = ts[i] - t0 - mt, dy = vs[i] - mv; sxy += dx * dy; sxx += dx * dx; syy += dy * dy }
  const slope = sxx > 0 ? sxy / sxx : 0, r2 = sxx > 0 && syy > 0 ? (sxy * sxy) / (sxx * syy) : 0
  return { slope, intercept: mv - slope * mt, t0, r2 }
}
const years = (ms) => ms / YEAR_MS
const gapText = (ms) => { const mo = Math.round(ms / (YEAR_MS / 12)); if (mo < 24) return `${mo} mo between captures`; const y = Math.floor(mo / 12), m = mo % 12; return `${y} y${m ? ` ${m} mo` : ''} between captures` }
const css = (stops) => `linear-gradient(90deg, ${stops.map((c, i) => `${rgb(c)} ${(100 * i / (stops.length - 1)).toFixed(1)}%`).join(', ')})`
const heatBarCss = (metric) => metric === 'tilt' ? css(TILT_RAMP) : `linear-gradient(90deg, ${rgb(HEAT_COLORS.lower)} 0%, rgba(170,60,39,0) 48%, rgba(39,92,109,0) 52%, ${rgb(HEAT_COLORS.rise)} 100%)`

/**
 * The tab. root: the <section data-pane="lidar">; app: the App (lidar, viewer, model, overlays, draw, borePanel, camera helpers).
 * Public: setActive(on), setMode('simple' | 'adv'), mode, active, applyProfile(p), hoverLine(g), startTransect(),
 * startInspect(), generate(opts), legendSections(), syncExag(), getState(), stateForUrl(), applyUrl(q), reset(), dispose().
 */
export class LidarPanel {
  constructor({ root, app }) {
    this.root = root; this.app = app; this.lidar = app.lidar
    this.active = false; this.mode = 'simple'
    try { if (localStorage.getItem('su.lidarMode') === 'adv') this.mode = 'adv' } catch (e) { /* storage blocked */ }
    this.catalog = null; this.caps = []; this.byId = {}
    this.charted = new Set()
    this.surfaceId = 'e2026'
    this.gen = { style: 'hs', ramp: 'terrain', interval: 'auto', size: 4000, mode: 'single', a: 'e2025', b: 'e2026', busy: false }
    this.transect = null       // { points: [[x, y]], sample: { n, length, dist, x, y, z }, ids, sampled: Set, pending }
    this.inspect = null        // { x, y, lon, lat, mga, rows, lotplan, qaqc }
    this.change = { a: null, b: null, threshold: 0.05, auto: true, view: 'dz', pending: null }   // pending: { a, b } chosen while Update automatically is off, applied by Sample
    this.chart2 = { stat: 'mean', common: true }
    this._urlLoad = null       // generated surface, compare and charted set from a shared link, applied once the catalogue is ready
    this.heat = { metric: 'net', detail: 140, rateThr: 0.005, tiltThr: 0.10, hide: true, opacity: 0.85, area: null, grids: null, gridKey: '', result: null, busy: false }
    this.measure = { tool: null }
    this.labels = { A: null, B: null }; this.marker = null
    this.reach = {}            // capture id -> 'ok' | 'bad' | 'checking'
    this._abort = null; this._heatAbort = null
    this._build()
    this._wire()
    this._onLidar = {
      patches: (e) => this._onPatches(e), compare: () => this._syncCompareUi(), drape: () => this._syncDrapeUi(), heat: () => this._syncHeatUi(),
      ready: () => this._onReady(), 'lidar-offline': () => this._offline(),
    }
    for (const [k, fn] of Object.entries(this._onLidar)) this.lidar.addEventListener(k, fn)
    // the Generate button and its status follow the view width: at rest, and throttled while the camera moves
    this._onRest = () => { this._syncGenerateButton(); this._syncLabelDistance() }
    let lastSync = 0
    this._onUpdate = () => { const now = performance.now(); if (now - lastSync > 300) { lastSync = now; this._syncGenerateButton(); this._syncLabelDistance() } }
    app.viewer.controls.addEventListener('rest', this._onRest)
    app.viewer.controls.addEventListener('update', this._onUpdate)
    this.setMode(this.mode, false)
    this._syncDrapeUi(); this._syncGenerateButton()
    if (this.lidar.isReady) this._onReady()
  }

  // ------------------------------------------------------------------ markup
  _build() {
    const sel = (id, opts, cls = 'ld-select') => `<select id="${id}" class="${cls}">${opts.map(([v, t, on]) => `<option value="${v}"${on ? ' selected' : ''}>${t}</option>`).join('')}</select>`
    this.root.classList.add('ld-pane')
    this.root.innerHTML = `
<div class="ld-top">
  <p class="ld-lead">Eleven 1 m LiDAR surveys of the Condamine floodplain, Nov 2014 to May 2026, flown for Arrow Energy and OGIA.</p>
  <div class="seg sm ld-modeseg" id="ld-mode" role="group" aria-label="Tool set" title="${MODE_TITLE}"><button type="button" data-mode="simple">Simple</button><button type="button" data-mode="adv">Advanced</button></div>
</div>
<div class="dgroup" data-group="ld-drape">
  <div class="dgroup-title">On the model</div>
  <div class="ditem on ld-item" data-key="drape">
    <div class="seg sm" id="ld-drape-seg" role="group" aria-label="Drape"><button type="button" data-drape="off">Off</button><button type="button" data-drape="hillshade">Hillshade</button><button type="button" data-drape="change">Change</button><button type="button" data-drape="both">Both</button></div>
    <label class="ctl"><span>Drape opacity <b id="ld-op-val">95%</b></span><input type="range" id="ld-op" min="10" max="100" step="5" value="95" aria-label="Drape opacity" /></label>
    <div id="ld-change-ctls">
      <div class="ld-bar" id="ld-dz-bar" style="background:${heatBarCss('net')}"></div>
      <div class="ld-bar-labels"><span>lower <b id="ld-dz-lo">−0.30 m</b></span><span>no change</span><span><b id="ld-dz-hi">+0.30 m</b> higher</span></div>
      <label class="ctl"><span>Change pair</span>${sel('ld-pair', [])}</label>
      <div class="row gap adv-only">
        <label class="ctl grow"><span>Full colour at (m)</span>${sel('ld-scale', [[0.1, '0.1'], [0.3, '0.3', true], [1, '1']])}</label>
        <label class="ctl grow" title="${THRESHOLD_TITLE}"><span>Hide under (m)</span>${sel('ld-thr', [[0.02, '0.02'], [0.05, '0.05', true], [0.1, '0.10'], [0.2, '0.20']])}</label>
      </div>
    </div>
    <div class="toggles ld-toggles">
      <label class="tog sm"><input type="checkbox" id="ld-fp" /><span>Capture footprints</span></label>
      <label class="tog sm"><input type="checkbox" id="ld-qa" /><span>QA/QC notes <small id="ld-qa-n"></small></span></label>
    </div>
  </div>
</div>
<div class="dgroup" data-group="ld-captures">
  <div class="dgroup-title row between"><span>Captures</span><span class="ld-count mono" id="ld-count"></span></div>
  <svg class="ld-strip" id="ld-strip" viewBox="0 0 300 46" preserveAspectRatio="none" role="img" aria-label="Capture timeline, Nov 2014 to May 2026"></svg>
  <div id="ld-caps" class="ld-caps"><div class="hint">Loading the LiDAR catalogue…</div></div>
  <div class="row gap wrap ld-capchips"><span class="ld-lab">Charts</span><button type="button" class="chip xs" data-caps="all">All</button><button type="button" class="chip xs" data-caps="none">None</button><button type="button" class="chip xs" data-caps="newest2">Newest two</button><button type="button" class="chip xs" data-caps="ends">Oldest and newest</button></div>
  <div class="hint">Ticks on the strip and the chart boxes choose the captures every chart samples. The magnifier flies to a capture's footprint.</div>
</div>
<div class="dgroup adv-only" data-group="ld-generate">
  <div class="dgroup-title">Surface here</div>
  <div class="seg sm" id="ld-genmode" role="group" aria-label="Surface mode"><button type="button" data-genmode="single">Single capture</button><button type="button" data-genmode="compare">Compare two</button></div>
  <div id="ld-compare" hidden>
    <div class="row gap ld-ab">
      <label class="ctl grow"><span><b class="ld-tag a">A</b></span>${sel('ld-cmp-a', [])}</label>
      <button type="button" class="chip xs ld-swap" id="ld-swap" title="Swap A and B" aria-label="Swap A and B">⇄</button>
      <label class="ctl grow"><span><b class="ld-tag b">B</b></span>${sel('ld-cmp-b', [])}</label>
    </div>
    <div class="row gap between ld-solidrow"><span class="ld-lab">Solid surface</span><div class="seg sm ld-solid" id="ld-solid" role="group" aria-label="Solid surface"><button type="button" data-solid="A">A</button><button type="button" data-solid="B">B</button></div></div>
    <label class="ctl ld-ghost"><span><b id="ld-ghost-val">Ghost · May 26 over Jul 25 · 50%</b></span><input type="range" id="ld-ghost" min="0" max="100" step="1" value="50" aria-label="Ghost opacity" /></label>
    <p class="hint">${COMPARE_NOTE}</p>
  </div>
  <div class="row gap ld-stylerow">
    <label class="ctl grow"><span>Style</span>${sel('ld-style', Object.entries(STYLE_NAMES).map(([v, t]) => [v, t, v === 'hs']))}</label>
    <label class="ctl grow" id="ld-ramp-ctl" hidden><span>Colours</span>${sel('ld-ramp', Object.keys(RAMPS).map(k => [k, k[0].toUpperCase() + k.slice(1), k === 'terrain']))}</label>
    <label class="ctl grow" id="ld-int-ctl" hidden><span>Interval</span>${sel('ld-interval', CONTOUR_INTERVALS.map(v => [v, v === 'auto' ? 'Auto' : `${v} m`, v === 'auto']))}</label>
  </div>
  <div class="row gap wrap ld-sizes"><span class="ld-lab">Size</span>${SIZES.map(s => `<button type="button" class="chip xs${s === 4000 ? ' active' : ''}" data-size="${s}">${s / 1000} km</button>`).join('')}<span class="hint ld-cell" id="ld-cell">8 m cells</span></div>
  <div class="row gap wrap"><button type="button" class="chip primary" id="ld-gen">Generate at the view centre</button><button type="button" class="chip" id="ld-gen-cancel" hidden>Cancel</button><button type="button" class="chip" id="ld-clear">Clear</button></div>
  <div class="hint">${GENERATE_NOTE}</div>
  <div class="ld-status" id="ld-status" role="status"></div>
  <div class="ld-prog" id="ld-prog" hidden><div class="ld-prog-bar"><i></i></div><span></span></div>
  <div id="ld-legend" class="ld-legend"></div>
</div>
<div class="dgroup adv-only" data-group="ld-heat">
  <div class="dgroup-title">Heat map</div>
  <p class="hint">${HEAT_LEAD}</p>
  <label class="ctl"><span>Metric</span>${sel('ld-hm-metric', METRICS.map(([v, t]) => [v, t, v === 'net']))}</label>
  <div class="row gap">
    <label class="ctl grow"><span>Detail</span>${sel('ld-hm-detail', DETAIL.map(([v, t]) => [v, t, v === 140]))}</label>
    <label class="ctl grow" title="${THRESHOLD_TITLE}"><span id="ld-hm-thr-lab">Threshold (m)</span><input type="number" class="ld-input" id="ld-hm-thr" step="0.01" min="0" value="0.05" /></label>
  </div>
  <label class="tog sm"><input type="checkbox" id="ld-hm-hide" checked /><span>Hide changes smaller than the threshold</span></label>
  <label class="ctl"><span>Opacity <b id="ld-hm-op-val">85%</b></span><input type="range" id="ld-hm-op" min="10" max="100" step="5" value="85" aria-label="Heat map opacity" /></label>
  <div class="row gap wrap"><button type="button" class="chip primary" id="ld-hm-run">Compute the heat map</button><button type="button" class="chip" id="ld-hm-draw">Draw an area</button><button type="button" class="chip" id="ld-hm-cancel" hidden>Cancel</button><button type="button" class="chip" id="ld-hm-clear" hidden>Clear</button></div>
  <div class="hint" id="ld-hm-area"></div>
  <div class="ld-prog" id="ld-hm-prog" hidden><div class="ld-prog-bar"><i></i></div><span></span></div>
  <div id="ld-hm-result" hidden>
    <div class="ld-bar" id="ld-hm-bar"></div>
    <div class="ld-bar-labels"><span id="ld-hm-lo"></span><span id="ld-hm-mid">no change</span><span id="ld-hm-hi"></span></div>
    <div class="ld-tiles" id="ld-hm-tiles"></div>
    <div class="ld-sub">Places to explore</div>
    <div class="ld-places" id="ld-hm-places"></div>
    <div class="row gap wrap"><button type="button" class="chip xs" id="ld-hm-bundle">Download heat map bundle</button><button type="button" class="chip xs" id="ld-hm-csv">Download values CSV</button></div>
  </div>
  <p class="hint">${HEAT_THR_NOTE}</p>
</div>
<div class="dgroup" data-group="ld-measure">
  <div class="dgroup-title">Measure</div>
  <div class="row gap wrap ld-tools">
    <button type="button" class="chip" data-tool="transect" id="ld-transect">Transect <kbd>N</kbd></button>
    <button type="button" class="chip" data-tool="inspect" id="ld-inspect">Read a point <kbd>I</kbd></button>
    <button type="button" class="chip" data-tool="distance">Distance</button>
    <button type="button" class="chip" data-tool="area">Area</button>
    <button type="button" class="chip" id="ld-measure-clear">Clear</button>
  </div>
  <div class="hint">${MEASURE_HINT} A transect opens its profiles and change charts in the detail panel; a point lists every capture's elevation there.</div>
  <div class="ld-result" id="ld-measure-out" hidden></div>
  <div class="hint">${MEASURE_NOTE}</div>
  <div class="hint ld-keys">${KEYS_HINT}</div>
  <div class="hint simple-only">${SIMPLE_HINT}</div>
</div>
<div class="dgroup" data-group="ld-goto">
  <div class="dgroup-title">Go to coordinates</div>
  <form class="row gap" id="ld-goto-form"><input class="ld-input grow" id="ld-goto" placeholder="-26.6178, 150.1852" autocomplete="off" spellcheck="false" aria-label="Coordinates" /><button type="submit" class="chip">Go</button></form>
  <div class="hint">${GOTO_NOTE} MGA zone 55 easting and northing also work.</div>
</div>
<div class="dgroup" data-group="ld-search">
  <div class="dgroup-title">Search</div>
  <form class="row gap ld-searchbox" id="ld-search-form"><input class="ld-input grow" id="ld-search" placeholder="${SEARCH_PLACEHOLDER}" autocomplete="off" spellcheck="false" aria-label="Search" /><button type="submit" class="chip">Find</button></form>
  <div class="ld-suggest" id="ld-suggest" hidden role="listbox"></div>
  <div class="hint" id="ld-search-out"></div>
</div>
<div class="dgroup adv-only" data-group="ld-exag">
  <div class="dgroup-title">Vertical exaggeration <b class="ld-exag-now" id="ld-exag-now"></b></div>
  <div class="row gap wrap" id="ld-exag">${EXAG_CHIPS.map(e => `<button type="button" class="chip xs" data-exag="${e}">${e}×</button>`).join('')}</div>
  <div class="hint">Vertical exaggeration applies to the whole scene, generated surfaces included; the View tab has the full range.</div>
</div>
<div class="dgroup adv-only" data-group="ld-exports">
  <div class="dgroup-title">Session and exports</div>
  <div class="row gap wrap"><button type="button" class="chip" id="ld-share">Share</button><button type="button" class="chip" id="ld-save">Save session</button><button type="button" class="chip" id="ld-open">Open session</button><button type="button" class="chip" id="ld-export">Export analysis JSON</button><input type="file" id="ld-open-file" accept="application/json,.json" hidden /></div>
  <div class="hint">Share copies a link to this view with the transect, the read point, the generated surfaces, the comparison and the charted captures. Save session keeps this tab's settings, the transect, the read point and the generated surfaces as JSON; Export analysis JSON adds the sampled values and a manifest of the source services.</div>
</div>
<details class="ld-data" id="ld-data">
  <summary>Data and sources</summary>
  <p class="hint" id="ld-source-note"></p>
  <div id="ld-services" class="ld-services"></div>
  <div class="row gap wrap"><button type="button" class="chip xs" id="ld-recheck">Recheck sources</button></div>
  <p class="hint">Review of OGIA's public LiDAR services; not an OGIA product.</p>
</details>
<div class="ld-foot" id="ld-foot"></div>`
    const q = (id) => this.root.querySelector(`#${id}`)
    this.els = {
      mode: q('ld-mode'), drapeSeg: q('ld-drape-seg'), op: q('ld-op'), opVal: q('ld-op-val'), changeCtls: q('ld-change-ctls'), dzLo: q('ld-dz-lo'), dzHi: q('ld-dz-hi'), pair: q('ld-pair'), scale: q('ld-scale'), thr: q('ld-thr'), fp: q('ld-fp'), qa: q('ld-qa'), qaN: q('ld-qa-n'),
      count: q('ld-count'), strip: q('ld-strip'), caps: q('ld-caps'),
      genmode: q('ld-genmode'), compare: q('ld-compare'), cmpA: q('ld-cmp-a'), cmpB: q('ld-cmp-b'), swap: q('ld-swap'), solid: q('ld-solid'), ghost: q('ld-ghost'), ghostVal: q('ld-ghost-val'),
      style: q('ld-style'), rampCtl: q('ld-ramp-ctl'), ramp: q('ld-ramp'), intCtl: q('ld-int-ctl'), interval: q('ld-interval'), cell: q('ld-cell'), gen: q('ld-gen'), genCancel: q('ld-gen-cancel'), clear: q('ld-clear'), status: q('ld-status'), prog: q('ld-prog'), legend: q('ld-legend'),
      hmMetric: q('ld-hm-metric'), hmDetail: q('ld-hm-detail'), hmThr: q('ld-hm-thr'), hmThrLab: q('ld-hm-thr-lab'), hmHide: q('ld-hm-hide'), hmOp: q('ld-hm-op'), hmOpVal: q('ld-hm-op-val'), hmRun: q('ld-hm-run'), hmDraw: q('ld-hm-draw'), hmCancel: q('ld-hm-cancel'), hmClear: q('ld-hm-clear'), hmArea: q('ld-hm-area'), hmProg: q('ld-hm-prog'), hmResult: q('ld-hm-result'), hmBar: q('ld-hm-bar'), hmLo: q('ld-hm-lo'), hmMid: q('ld-hm-mid'), hmHi: q('ld-hm-hi'), hmTiles: q('ld-hm-tiles'), hmPlaces: q('ld-hm-places'), hmBundle: q('ld-hm-bundle'), hmCsv: q('ld-hm-csv'),
      tools: this.root.querySelector('.ld-tools'), transect: q('ld-transect'), inspect: q('ld-inspect'), measureClear: q('ld-measure-clear'), measureOut: q('ld-measure-out'),
      gotoForm: q('ld-goto-form'), goto: q('ld-goto'), searchForm: q('ld-search-form'), search: q('ld-search'), suggest: q('ld-suggest'), searchOut: q('ld-search-out'),
      exag: q('ld-exag'), exagNow: q('ld-exag-now'), share: q('ld-share'), save: q('ld-save'), open: q('ld-open'), openFile: q('ld-open-file'), export: q('ld-export'),
      sourceNote: q('ld-source-note'), services: q('ld-services'), recheck: q('ld-recheck'), foot: q('ld-foot'), data: q('ld-data'),
    }
  }

  // ------------------------------------------------------------------ wiring
  _wire() {
    const E = this.els, L = this.lidar, app = this.app
    E.mode.querySelectorAll('button').forEach(b => b.addEventListener('click', () => this.setMode(b.dataset.mode)))
    // drape
    E.drapeSeg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { L.setDrape(b.dataset.drape, { opacity: Number(E.op.value) / 100 }); this._touchUrl() }))
    E.op.addEventListener('input', () => { E.opVal.textContent = `${E.op.value}%`; if (L.drape.mode !== 'off') L.setDrape(L.drape.mode, { opacity: Number(E.op.value) / 100 }); this._touchUrl() })
    E.pair.addEventListener('change', () => { L.setPair(Number(E.pair.value)).then(() => { this._syncDrapeUi(); this._touchUrl() }) })
    E.scale.addEventListener('change', () => { L.setDrape(L.drape.mode, { scale: Number(E.scale.value) }); this._syncDrapeUi() })
    E.thr.addEventListener('change', () => { L.setDrape(L.drape.mode, { threshold: Number(E.thr.value) }); this._syncDrapeUi() })
    E.fp.addEventListener('change', () => { L.setFootprints(E.fp.checked); this._touchUrl() })
    E.qa.addEventListener('change', () => { L.setQaqc(E.qa.checked); this._touchUrl() })
    // captures
    this.root.querySelectorAll('[data-caps]').forEach(b => b.addEventListener('click', () => this._capsPreset(b.dataset.caps)))
    E.caps.addEventListener('change', (e) => {
      const t = e.target
      if (t.matches('input[data-chart]')) this._setCharted(t.dataset.chart, t.checked)
      else if (t.matches('input[name="ld-surface"]')) { this.surfaceId = t.value; this._syncStatus(); if (this.gen.mode === 'single') this._regenerate() }
    })
    E.caps.addEventListener('click', (e) => { const b = e.target.closest('.ld-zoom'); if (b) this.flyToCapture(b.dataset.id) })
    // generate and compare
    E.genmode.querySelectorAll('button').forEach(b => b.addEventListener('click', () => this.setGenMode(b.dataset.genmode)))
    E.cmpA.addEventListener('change', () => { this.gen.a = E.cmpA.value; this._syncCompareUi(); this._renderStrip(); this._regenerate() })
    E.cmpB.addEventListener('change', () => { this.gen.b = E.cmpB.value; this._syncCompareUi(); this._renderStrip(); this._regenerate() })
    E.swap.addEventListener('click', () => this.swapAB())
    E.solid.querySelectorAll('button').forEach(b => b.addEventListener('click', () => this.setSolid(b.dataset.solid)))
    E.ghost.addEventListener('input', () => this.setGhost(Number(E.ghost.value)))
    E.style.addEventListener('change', () => { this.gen.style = E.style.value; this._syncStyleUi(); this._syncStatus(); this._restyle() })
    E.ramp.addEventListener('change', () => { this.gen.ramp = E.ramp.value; this._restyle() })
    E.interval.addEventListener('change', () => { this.gen.interval = E.interval.value === 'auto' ? 'auto' : Number(E.interval.value); this._restyle() })
    this.root.querySelectorAll('[data-size]').forEach(b => b.addEventListener('click', () => { this.gen.size = Number(b.dataset.size); this.root.querySelectorAll('[data-size]').forEach(x => x.classList.toggle('active', x === b)); E.cell.textContent = `${CELL_FOR[this.gen.size]} m cells`; this._syncGenerateButton() }))
    E.gen.addEventListener('click', () => this.generate())
    E.genCancel.addEventListener('click', () => { if (this._abort) this._abort.abort() })
    E.clear.addEventListener('click', () => this.clearPatches())
    // heat map
    E.hmMetric.addEventListener('change', () => { this.heat.metric = E.hmMetric.value; this._syncHeatControls() })
    E.hmDetail.addEventListener('change', () => { this.heat.detail = Number(E.hmDetail.value) })
    E.hmThr.addEventListener('change', () => { const v = Number(E.hmThr.value); if (!(v >= 0)) return; if (this.heat.metric === 'rate') this.heat.rateThr = v; else if (this.heat.metric === 'tilt') this.heat.tiltThr = v; else { this.change.threshold = v; this._renderDock() } })
    E.hmHide.addEventListener('change', () => { this.heat.hide = E.hmHide.checked; if (this.heat.result) this._repaintHeat() })
    E.hmOp.addEventListener('input', () => { this.heat.opacity = Number(E.hmOp.value) / 100; E.hmOpVal.textContent = `${E.hmOp.value}%`; if (this.heat.result) this._repaintHeat() })
    E.hmRun.addEventListener('click', () => this.runHeat())
    E.hmDraw.addEventListener('click', () => this.drawHeatArea())
    E.hmCancel.addEventListener('click', () => { if (this._heatAbort) this._heatAbort.abort() })
    E.hmClear.addEventListener('click', () => this.clearHeat())
    E.hmBundle.addEventListener('click', () => this.downloadHeatBundle())
    E.hmCsv.addEventListener('click', () => this.downloadHeatCsv())
    // measure, go to, search
    E.tools.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => this.startTool(b.dataset.tool)))
    E.measureClear.addEventListener('click', () => this.clearMeasure())
    E.gotoForm.addEventListener('submit', (e) => { e.preventDefault(); this.goTo(E.goto.value) })
    E.searchForm.addEventListener('submit', (e) => { e.preventDefault(); this.search(E.search.value) })
    E.search.addEventListener('input', () => this._suggest(E.search.value))
    E.search.addEventListener('keydown', (e) => { if (e.key === 'Escape') { E.suggest.hidden = true; e.stopPropagation() } })
    E.suggest.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; const s = this._suggestions[Number(b.dataset.i)]; E.suggest.hidden = true; E.search.value = s.label; this.search(s) })
    addEventListener('pointerdown', (e) => { if (!E.suggest.hidden && !E.suggest.contains(e.target) && e.target !== E.search) E.suggest.hidden = true }, true)
    // exaggeration and exports
    E.exag.querySelectorAll('[data-exag]').forEach(b => b.addEventListener('click', () => app.setExaggeration(Number(b.dataset.exag))))
    E.share.addEventListener('click', () => { if (app._syncUrl) app._syncUrl(); app._share() })   // the link carries the transect, the point and the surfaces
    E.save.addEventListener('click', () => this.saveSession())
    E.open.addEventListener('click', () => E.openFile.click())
    E.openFile.addEventListener('change', () => { const f = E.openFile.files && E.openFile.files[0]; if (f) { f.text().then(t => this.openSession(t)).catch(() => toast('That file could not be read.')); E.openFile.value = '' } })
    E.export.addEventListener('click', () => this.exportAnalysis())
    E.recheck.addEventListener('click', () => this.checkSources(true))
    E.data.addEventListener('toggle', () => { if (E.data.open) this.checkSources(false) })
    this.syncExag()
  }
  _touchUrl() { if (this.app._syncUrlSoon) this.app._syncUrlSoon() }

  // ------------------------------------------------------------------ mode and visibility
  /** 'simple' | 'adv' (D15.7): Advanced reveals the heat map, Generate, Compare two, Chart 2, exaggeration and exports. */
  setMode(mode, remember = true) {
    this.mode = mode === 'adv' ? 'adv' : 'simple'
    document.body.classList.toggle('ld-adv', this.mode === 'adv')
    this.els.mode.querySelectorAll('button').forEach(b => { const on = b.dataset.mode === this.mode; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on) })
    if (remember) { try { localStorage.setItem('su.lidarMode', this.mode) } catch (e) { /* storage blocked */ } }
    if (this.mode === 'simple' && this.gen.mode === 'compare' && !this.lidar.patches.B) this.setGenMode('single', false)
    this._renderDock()
    this._touchUrl()
  }
  /**
   * A style, ramp or interval change with a surface on the ground: every patch is rebuilt from its cached grid (no
   * tiles are fetched), the legend and the status follow. Generate stays for camera moves.
   */
  async _restyle() {
    const P = this.lidar.patches, on = ['A', 'B'].map(s => P[s]).filter(Boolean)
    if (!on.length || this.gen.busy) return
    this.gen.busy = true; this.els.gen.disabled = true
    this._syncStatus(`Redrawing as ${STYLE_NAMES[this.gen.style].toLowerCase()}…`)
    try {
      for (const h of on) await this.lidar.buildPatch(h.capture, h.grid, this.gen.style, { slot: h.slot, ramp: this.gen.ramp, interval: this.gen.interval })
      if (this.lidar.patches.A && this.lidar.patches.B) this.lidar.setCompare(this.lidar.patches.A, this.lidar.patches.B, this.lidar.compare)
      if (this.heat.result) this._repaintHeat()
    } catch (e) { console.warn('restyle failed', e); toast(`The surface could not be redrawn: ${e && e.message ? e.message : e}`) }
    this.gen.busy = false
    this._syncGenerateButton(); this._syncStatus(); this._renderLegend(); this._placeLabels(); this._touchUrl()
  }
  /** A capture change with a surface on the ground: the same square is generated again for the new capture(s). */
  _regenerate() {
    const P = this.lidar.patches, h = P.A || P.B
    if (!h || this.gen.busy) return
    const b = h.grid.bounds
    this.generate({ size: h.grid.size, centre: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] })
  }
  /** The tab is the active panel tab: the catalogue loads, the keys N and I answer and the hover chip carries the LiDAR line. */
  setActive(on) {
    this.active = !!on
    if (on && !this.lidar.isReady) this.lidar.ready().catch(() => { this.els.caps.innerHTML = '<div class="hint">The LiDAR catalogue could not be loaded. Check the connection and open the tab again.</div>' })
    if (on) this._syncGenerateButton()
    if (!on && this.app.draw.active && this._drawing) this.app.draw.cancel()
  }
  /** A chapter's Explore profile (D10.4, D15.7): Advanced, Compare two, an exaggeration and the automatic A and B surfaces at a place. */
  applyProfile(p) {
    if (!p) return
    if (p.advanced) this.setMode('adv')
    if (p.compare) this.setGenMode('compare', false)
    if (fin(p.exag)) this.app.setExaggeration(p.exag)
    if (p.generate) {
      const run = () => { if (this.app.appMode !== 'explore') return; this.generate({ captures: p.generate.captures || [this.gen.a, this.gen.b], size: p.generate.size || 4000, style: p.generate.style || 'hs' }) }
      const fly = p.view ? this.app.cameraTo({ place: p.view, dist: p.viewDist || 9, az: p.viewAz ?? 150, el: p.viewEl ?? 52 }) : null
      if (fly && fly.then) fly.then(run, run); else setTimeout(run, 900)
    }
  }

  // ------------------------------------------------------------------ catalogue
  _onReady() {
    const C = this.lidar.catalog; if (!C || this.catalog === C) return
    this.catalog = C; this.caps = C.captures; this.byId = Object.fromEntries(C.captures.map(c => [c.id, c]))
    if (!this.charted.size) for (const c of this.caps) if (c.available !== false) this.charted.add(c.id)
    if (!this.byId[this.surfaceId]) this.surfaceId = this.caps[0].id
    const E = this.els
    E.qaN.textContent = `(${(C.qaqc || []).length} cells)`
    E.pair.innerHTML = C.products.change.map((p, i) => `<option value="${i}">${this.short(p.a)} → ${this.byId[p.b].label} · ${p.years} years</option>`).join('')
    const opts = this.caps.filter(c => c.available !== false).map(c => `<option value="${c.id}">${c.label}</option>`).join('')
    E.cmpA.innerHTML = opts; E.cmpB.innerHTML = opts; E.cmpA.value = this.gen.a; E.cmpB.value = this.gen.b
    E.sourceNote.textContent = C.caveats.source
    E.foot.innerHTML = `<p class="hint">${esc(C.caveats.offsets)}</p><p class="hint">${esc(C.caveats.threshold)}</p><p class="hint">${esc(C.caveats.windows)}</p><p class="hint">${esc(C.caveats.footprints)}</p>
      <div class="row gap wrap"><a class="chip" href="${esc(C.explorer)}#m=adv&s=hs&L=e2026&cmp=e2025,e2026,50" target="_blank" rel="noopener">Open the LiDAR Explorer ↗</a><a class="chip" href="${esc(C.readme)}" target="_blank" rel="noopener">LiDAR readme (PDF) ↗</a></div>`
    this._renderCaptures(); this._renderStrip(); this._renderServices()
    this._syncDrapeUi(); this._syncCompareUi(); this._syncHeatControls(); this._syncStatus()
  }
  cap(id) { return this.byId[id] || null }
  short(id) { const c = this.byId[id]; return c ? c.short : id }
  label(id) { const c = this.byId[id]; return c ? c.label : id }
  /** Captures sorted oldest first by window midpoint. */
  get byDate() { return [...this.caps].sort((a, b) => Date.parse(a.mid) - Date.parse(b.mid)) }

  _renderCaptures() {
    const rows = []
    this.caps.forEach((c, i) => {
      const qa = c.qaqc ? `${c.qaqc} QA/QC ${c.qaqc === 1 ? 'note' : 'notes'}` : ''
      const sub = c.available === false ? `1 m · ${esc(c.provider)} · tiles not published${qa ? ` · ${qa}` : ''}` : `1 m · ${esc(c.provider)}${qa ? ` · ${qa}` : ''}`
      rows.push(`<div class="ld-cap${c.available === false ? ' na' : ''}" data-id="${c.id}">
        <i class="dsw" style="background:${c.color}"></i>
        <div class="dnm" ${c.accuracy ? `title="${esc(c.accuracy)}"` : ''}>${esc(c.label)}<small>${sub}</small></div>
        <label class="ld-radio adv-only" title="Surface capture for Generate"><input type="radio" name="ld-surface" value="${c.id}"${c.id === this.surfaceId ? ' checked' : ''}${c.available === false ? ' disabled' : ''} /><span>surface</span></label>
        <label class="ld-check" title="Include ${esc(c.label)} in every chart"><input type="checkbox" data-chart="${c.id}"${this.charted.has(c.id) ? ' checked' : ''}${c.available === false ? ' disabled' : ''} /><span>charts</span></label>
        <button type="button" class="ld-zoom" data-id="${c.id}" title="Fly to the ${esc(c.label)} footprint" aria-label="Fly to ${esc(c.label)}">${MAGNIFIER}</button>
      </div>`)
      const next = this.caps[i + 1]
      if (next) { const gap = Date.parse(c.mid) - Date.parse(next.mid); rows.push(`<div class="ld-gap${gap >= 24 * YEAR_MS / 12 ? ' big' : ''}">${gapText(gap)}</div>`) }
    })
    this.els.caps.innerHTML = rows.join('')
    this._syncCount()
  }
  _syncCount() { const k = [...this.charted].filter(id => this.byId[id] && this.byId[id].available !== false).length; this.els.count.textContent = `${k} of ${this.caps.length} on charts` }
  _setCharted(id, on) {
    if (on) this.charted.add(id); else this.charted.delete(id)
    const cb = this.els.caps.querySelector(`input[data-chart="${id}"]`); if (cb) cb.checked = on
    this._syncCount(); this._renderStrip(); this._touchUrl()
    if (this.transect) this._sampleTransect()   // newly charted captures are sampled; the dock re-renders
    else this._renderDock()
  }
  _capsPreset(which) {
    const avail = this.caps.filter(c => c.available !== false), byDate = this.byDate.filter(c => c.available !== false)
    let ids = []
    if (which === 'all') ids = avail.map(c => c.id)
    else if (which === 'newest2') ids = byDate.slice(-2).map(c => c.id)
    else if (which === 'ends') ids = [byDate[0].id, byDate[byDate.length - 1].id]
    this.charted = new Set(ids)
    this.els.caps.querySelectorAll('input[data-chart]').forEach(cb => { cb.checked = this.charted.has(cb.dataset.chart) })
    this._syncCount(); this._renderStrip(); this._touchUrl()
    if (this.transect) this._sampleTransect(); else this._renderDock()
  }
  /** The capture timeline strip: Nov 2014 to May 2026 with a tick per capture (filled when charted), odd year labels, A and B pins. */
  _renderStrip() {
    const svg = this.els.strip; if (!this.caps.length) return
    const x = (t) => 8 + (t - STRIP_T0) / (STRIP_T1 - STRIP_T0) * 284
    const parts = [`<line x1="8" x2="292" y1="22" y2="22" class="base" />`]
    for (let y = 2015; y <= 2026; y += 2) parts.push(`<line x1="${x(Date.UTC(y, 0, 1)).toFixed(1)}" x2="${x(Date.UTC(y, 0, 1)).toFixed(1)}" y1="22" y2="27" class="yt" /><text x="${x(Date.UTC(y, 0, 1)).toFixed(1)}" y="40" text-anchor="middle" class="yl">${y}</text>`)
    const pins = { [this.gen.a]: 'A', [this.gen.b]: 'B' }
    for (const c of this.caps) {
      const cx = x(Date.parse(c.mid)).toFixed(1), on = this.charted.has(c.id), na = c.available === false
      parts.push(`<g class="tick${on ? ' on' : ''}${na ? ' na' : ''}" data-id="${c.id}" tabindex="0" role="button" aria-label="${esc(c.label)}${on ? ', on charts' : ''}"><title>${esc(c.label)}${na ? ' · tiles not published' : on ? ' · on every chart · click to exclude' : ' · click to include in every chart'}</title><circle cx="${cx}" cy="22" r="9" class="hit" /><circle cx="${cx}" cy="22" r="${on ? 4.6 : 3.8}" fill="${on ? c.color : 'none'}" stroke="${c.color}" stroke-width="1.6"${na ? ' stroke-dasharray="2 1.5"' : ''} /></g>`)
      if (this.gen.mode === 'compare' && pins[c.id]) parts.push(`<g class="pin ${pins[c.id].toLowerCase()}"><path d="M${cx} 13 l-4 -7 h8 z" /><text x="${cx}" y="5.5" text-anchor="middle">${pins[c.id]}</text></g>`)
    }
    svg.innerHTML = parts.join('')
    svg.querySelectorAll('g.tick').forEach(g => {
      const toggle = () => { const id = g.dataset.id; if (this.byId[id].available === false) { toast('Extent not available for this capture yet.'); return } this._setCharted(id, !this.charted.has(id)) }
      g.addEventListener('click', toggle); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle() } })
    })
  }
  /** Fly over a capture's footprint (the magnifier). */
  flyToCapture(id) {
    const c = this.byId[id]; if (!c || !c.footprint) return
    const [x0, y0, x1, y1] = c.footprint, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, span = Math.max(x1 - x0, y1 - y0)
    this.app.cameraTo({ x: cx, y: cy, z: this.app._groundZ(cx, cy), dist: span * 1.5, az: 160, el: 50 })
  }

  // ------------------------------------------------------------------ drape
  _syncDrapeUi() {
    const L = this.lidar, E = this.els, d = L.drape
    E.drapeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.drape === d.mode))
    E.op.value = Math.round(d.opacity * 100); E.opVal.textContent = `${Math.round(d.opacity * 100)}%`
    E.changeCtls.hidden = !(d.mode === 'change' || d.mode === 'both')
    E.dzLo.textContent = `−${d.scale.toFixed(2)} m`; E.dzHi.textContent = `+${d.scale.toFixed(2)} m`
    if (E.pair.options.length) E.pair.value = String(d.pair)
    E.scale.value = String(d.scale); E.thr.value = String(d.threshold)
    E.fp.checked = !!L.footprintsOn; E.qa.checked = !!L.qaqcOn
    if (this.app.panel && this.app.appMode === 'explore') this.app.panel.renderLegend()
  }

  // ------------------------------------------------------------------ generate (D10.3 item 4, D15.6)
  _syncStyleUi() {
    const s = this.gen.style
    this.els.rampCtl.hidden = s !== 'tint'; this.els.intCtl.hidden = s !== 'contours'
    this.els.style.value = s
  }
  /** The view width at the camera target in km: 2 d tan(fov / 2) times the aspect ratio. */
  viewWidthKm() {
    const v = this.app.viewer, cam = v.camera, d = v.controls.distance
    const h = 2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    return h * (v.container.clientWidth / Math.max(1, v.container.clientHeight))
  }
  _syncGenerateButton() {
    if (!this.els.gen || this.gen.busy) return
    const w = this.viewWidthKm(), ok = w <= MAX_VIEW_KM
    this.els.gen.disabled = !ok
    this.els.gen.title = ok ? `${this.gen.size / 1000} km square at ${CELL_FOR[this.gen.size]} m cells, centred on the view` : `Zoom in until the view is under ${MAX_VIEW_KM} km across (now ${Math.round(w)} km)`
    this._syncStatus()
  }
  /** The status pill: what Generate would do, what is loading, or what is on the ground. */
  _syncStatus(text) {
    const E = this.els; if (!E.status) return
    if (text != null) { E.status.textContent = text; return }
    const P = this.lidar.patches, on = ['A', 'B'].map(s => P[s]).filter(Boolean)
    if (this.gen.busy) return
    if (on.length) {
      const styles = [...new Set(on.map(h => STYLE_NAMES[h.style]))].join(' and ')
      E.status.textContent = `${styles} of ${on.map(h => this.short(h.capture)).join(' and ')} · ${on[0].grid.size / 1000} km at ${on[0].grid.cell} m cells${this.gen.mode === 'compare' && on.length === 2 ? ` · ghost ${this.lidar.compare.ghost}%` : ''}`
      return
    }
    const w = this.viewWidthKm()
    if (w > MAX_VIEW_KM) { E.status.textContent = `Zoom in until the view is under ${MAX_VIEW_KM} km across (now ${Math.round(w)} km).`; return }
    const want = this.gen.mode === 'compare' ? [this.gen.a, this.gen.b] : [this.surfaceId]
    const ids = want.filter(id => this.byId[id])
    if (ids.length < want.length) { E.status.textContent = this.gen.mode === 'compare' ? 'Choose captures A and B, then press Generate.' : 'Choose a surface capture, then press Generate.'; return }
    E.status.textContent = `Press Generate to render ${STYLE_NAMES[this.gen.style].toLowerCase()} of ${ids.map(id => this.short(id)).join(' and ')} for this view`
  }
  _progress(el, text, frac) {
    el.hidden = frac == null
    if (frac == null) return
    el.querySelector('i').style.width = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%`; el.querySelector('span').textContent = text
  }
  /**
   * Generate the surface(s) at the view centre: the single capture, or A and B in Compare two. Each capture samples a
   * sizeM square of 1 m tiles at the cell for that size, with "Sampling <label>: <pct>%" progress, then builds a patch.
   */
  async generate({ captures, size, style, centre: at } = {}) {
    if (this.gen.busy) return
    if (!this.lidar.isReady) { try { await this.lidar.ready() } catch (e) { toast('Live LiDAR tiles need an internet connection'); return } }
    if (style) { this.gen.style = style; this._syncStyleUi() }
    if (size) { this.gen.size = size; this.root.querySelectorAll('[data-size]').forEach(x => x.classList.toggle('active', Number(x.dataset.size) === size)); this.els.cell.textContent = `${CELL_FOR[size]} m cells` }
    let ids = captures || (this.gen.mode === 'compare' ? [this.gen.a, this.gen.b] : [this.surfaceId])
    if (ids.length === 2 && ids[0] === ids[1]) { toast('Choose two different captures.'); return }
    for (const id of ids) { const c = this.byId[id]; if (!c || c.available === false) { toast('Extent not available for this capture yet.'); return } }
    if (!at && this.viewWidthKm() > MAX_VIEW_KM) { toast(`Zoom in until the view is under ${MAX_VIEW_KM} km across`); return }
    const centre = at || this._viewCentre(); if (!centre) { toast('Point the camera at the ground first.'); return }
    // a 1 m surface stretched 12x reads as a cliff field: the first surface of the tab brings the scene to 3x (the Explorer's range is 1 to 10x)
    if (!this.lidar.patches.A && !this.lidar.patches.B && this.app.state.exag > 10 && !captures) { this.app.setExaggeration(3); toast('Vertical exaggeration set to 3× for the 1 m surface') }
    const sizeM = this.gen.size, cellM = CELL_FOR[sizeM]
    this.gen.busy = true; this.els.gen.disabled = true; this.els.genCancel.hidden = false
    const ctl = new AbortController(); this._abort = ctl
    const compare = ids.length === 2
    if (compare !== (this.gen.mode === 'compare')) this.setGenMode(compare ? 'compare' : 'single', false)
    if (compare) { this.gen.a = ids[0]; this.gen.b = ids[1]; this.els.cmpA.value = ids[0]; this.els.cmpB.value = ids[1] }
    let built = 0
    try {
      this.lidar.clearPatches()
      for (let k = 0; k < ids.length; k++) {
        const id = ids[k], c = this.byId[id]
        this._syncStatus(`Loading ${c.label} 1 m terrain tiles…`)
        const grid = await this.lidar.grid(id, centre, sizeM, cellM, { signal: ctl.signal, onProgress: (done, total) => this._progress(this.els.prog, `Sampling ${c.label}: ${total ? Math.round(100 * done / total) : 0}%`, total ? (k + done / total) / ids.length : k / ids.length) })
        if (!grid.valid) {
          // offline, every sample is NaN: the layer has already shown the connection toast once, so only the status says why
          if (this.lidar.tiles && this.lidar.tiles.offline) { this._syncStatus('Live LiDAR tiles need an internet connection'); break }
          toast(`No ${c.label} LiDAR data at the view centre.`); continue
        }
        await this.lidar.buildPatch(id, grid, this.gen.style, { slot: compare ? (k === 0 ? 'A' : 'B') : 'A', ramp: this.gen.ramp, interval: this.gen.interval })
        built++
      }
      if (compare && built === 2) this.lidar.setCompare(this.lidar.patches.A, this.lidar.patches.B, this.lidar.compare)
    } catch (e) {
      if (e && e.name === 'AbortError') toast('Generation cancelled.')
      else if (this.lidar.tiles && this.lidar.tiles.offline) toast('Live LiDAR tiles need an internet connection')
      else { console.warn('generate failed', e); toast(`The surface could not be built: ${e && e.message ? e.message : e}`) }
    }
    this._progress(this.els.prog, '', null)
    this.gen.busy = false; this.els.genCancel.hidden = true; this._abort = null
    const offline = !built && this.lidar.tiles && this.lidar.tiles.offline
    this._syncGenerateButton(); if (offline) this._syncStatus('Live LiDAR tiles need an internet connection'); else this._syncStatus()
    this._renderLegend(); this._syncHeatControls()
    this._touchUrl()
    return built
  }
  /** Scene km under the middle of the view (the ground, a patch or the footprint), or the camera target. */
  _viewCentre() {
    const v = this.app.viewer, r = v.canvas.getBoundingClientRect()
    const p = this.app._rayToModel(r.left + r.width / 2, r.top + r.height / 2)
    if (p) return [p.x, p.y]
    const t = new THREE.Vector3(); v.controls.getTarget(t); return [t.x, t.y]
  }
  clearPatches() {
    if (this._abort) this._abort.abort()
    this.lidar.clearPatches()
    this._syncStatus(); this._renderLegend(); this._syncHeatControls(); this._touchUrl()
  }
  _onPatches() { this._syncCompareUi(); this._placeLabels(); this._renderLegend(); this._syncStatus(); this._syncHeatControls(); if (this.app.panel && this.app.appMode === 'explore') this.app.panel.renderLegend() }

  // ------------------------------------------------------------------ compare two (D15.6 slider emphasis)
  setGenMode(mode, syncLabels = true) {
    this.gen.mode = mode === 'compare' ? 'compare' : 'single'
    this.els.genmode.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.genmode === this.gen.mode))
    this.els.compare.hidden = this.gen.mode !== 'compare'
    this.root.classList.toggle('ld-compare', this.gen.mode === 'compare')   // the single capture radios step aside for A and B
    this._renderStrip(); this._syncStatus()
    if (syncLabels) this._placeLabels()
  }
  swapAB() {
    const a = this.gen.a; this.gen.a = this.gen.b; this.gen.b = a
    this.els.cmpA.value = this.gen.a; this.els.cmpB.value = this.gen.b
    const P = this.lidar.patches
    if (P.A && P.B) {
      // the handles swap slots so the labels and the solid choice keep meaning A and B as the selects now read them
      const pa = P.A, pb = P.B; pa.slot = 'B'; pb.slot = 'A'; pa.mesh.name = 'lidar-patch-B'; pb.mesh.name = 'lidar-patch-A'; P.A = pb; P.B = pa
      this.lidar.setCompare(P.A, P.B, this.lidar.compare)
    }
    this._syncCompareUi(); this._renderStrip(); this._placeLabels()
  }
  setSolid(which) { this.lidar.setCompare(this.lidar.patches.A, this.lidar.patches.B, { solid: which, ghost: this.lidar.compare.ghost }); this._syncCompareUi() }
  setGhost(pos) { this.lidar.setCompare(this.lidar.patches.A, this.lidar.patches.B, { solid: this.lidar.compare.solid, ghost: pos }); this._syncCompareUi() }
  _syncCompareUi() {
    const E = this.els, C = this.lidar.compare, solidId = C.solid === 'B' ? this.gen.b : this.gen.a, ghostId = C.solid === 'B' ? this.gen.a : this.gen.b
    E.solid.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.solid === C.solid))
    E.ghost.value = C.ghost
    E.ghostVal.textContent = `Ghost · ${this.short(ghostId)} over ${this.short(solidId)} · ${C.ghost}%`
    this._placeLabels(); this._syncStatus(); this._touchUrl()
    if (this.heat.result && this.lidar.heatState && this.lidar.heatState.target !== 'quad') this._repaintHeat()
  }
  /** The A and B labels hide once the view is so wide that they would pile on each other and the town names. */
  _syncLabelDistance() {
    const far = this.viewWidthKm() > 40
    for (const s of ['A', 'B']) if (this.labels[s]) this.labels[s].element.classList.toggle('far', far)
  }
  /** The two on map labels at the patch corners: "A" tag plus "<label> · solid" or "<label> · ghost 50%" (CSS2D, under the model root). */
  _placeLabels() {
    const P = this.lidar.patches, C = this.lidar.compare
    for (const slot of ['A', 'B']) {
      const h = P[slot]
      if (!h || this.gen.mode !== 'compare') { if (this.labels[slot]) this.labels[slot].visible = false; continue }
      let obj = this.labels[slot]
      if (!obj) {
        const el = document.createElement('div'); el.className = `ld-cmplabel ${slot.toLowerCase()}`; el.innerHTML = `<span class="tag">${slot}</span><span class="txt"></span>`
        obj = new CSS2DObject(el); obj.name = `lidar-label-${slot}`; this.lidar.patchGroup.add(obj); this.labels[slot] = obj
      }
      const b = h.grid.bounds, x = slot === 'A' ? b[0] + (b[2] - b[0]) * 0.08 : b[2] - (b[2] - b[0]) * 0.08, y = b[3] - (b[3] - b[1]) * 0.06
      const zm = gridValueAt(h.grid, x, y); const z = (fin(zm) ? zm : (this.lidar.heightAt(x, y) ?? this.lidar.groundKm(x, y) * 1000)) / 1000 + h.liftM / 1000 + 0.012
      obj.position.set(x, y, z)
      const solid = C.solid === slot
      obj.element.querySelector('.txt').textContent = `${this.label(h.capture)} · ${solid ? 'solid' : `ghost ${C.ghost}%`}`
      obj.element.classList.toggle('ghost', !solid)
      obj.visible = solid || C.ghost > 0
    }
    this._syncLabelDistance()
    this.app.viewer.requestRender()
  }

  // ------------------------------------------------------------------ legends (the tab and the legend box)
  /** Legend markup for a patch handle: tint ramp with lo, mid, hi; contour interval line; slope swatch row. */
  _patchLegendHtml(h) {
    const L = h.legend, who = `${this.label(h.capture)} · ${STYLE_NAMES[h.style]} · ${L.cellM} m cells`
    if (h.style === 'tint') return `<div class="ld-lg"><div class="ld-lg-t">${who}</div><div class="ld-bar" style="background:${css(RAMPS[L.ramp] || RAMPS.terrain)}"></div><div class="ld-bar-labels"><span>${num(L.lo, 1)} m</span><span>elevation in view</span><span>${num(L.hi, 1)} m</span></div></div>`
    if (h.style === 'contours') { const c = CONTOUR_COLORS[h.slot === 'B' ? 'b' : 'a']; return `<div class="ld-lg"><div class="ld-lg-t">${who}</div><div class="ld-lg-n"><i class="ld-ln" style="background:${rgb(c.line)}"></i>${L.interval} m interval · ${L.lines} lines · <i class="ld-ln idx" style="background:${rgb(c.index)}"></i>index every ${+(L.interval * 5).toFixed(2)} m</div></div>` }
    if (h.style === 'slope') return `<div class="ld-lg"><div class="ld-lg-t">${who}</div><div class="ld-sw">${SLOPE_LABELS.map((lab, i) => `<span><i style="background:${rgb(SLOPE_COLORS[i])}"></i>${lab}</span>`).join('')}</div><div class="ld-lg-n">${SLOPE_LEGEND_NOTE}</div></div>`
    return `<div class="ld-lg"><div class="ld-lg-t">${who}</div><div class="ld-lg-n">${h.style === 'md' ? 'Four light directions (225°, 270°, 315°, 360°) blended; lighter faces the light.' : 'Light from the north west at 45°.'} ${num(L.min, 1)} to ${num(L.max, 1)} m AHD in view.</div></div>`
  }
  _renderLegend() {
    const P = this.lidar.patches, parts = []
    for (const s of ['A', 'B']) if (P[s]) parts.push(this._patchLegendHtml(P[s]))
    this.els.legend.innerHTML = parts.join('')
  }
  /** Sections for the legend box (dataPanel.renderKeys): the drape key while the change drape is on, the patch legends, the heat map bar. */
  legendSections() {
    if (this.app.appMode !== 'explore' || !this.lidar.isReady) return []
    const out = [], d = this.lidar.drape
    if (d.mode === 'change' || d.mode === 'both') {
      const pr = this.catalog.products.change[d.pair]
      out.push(`<div class="lkey"><h4>LiDAR change</h4><div class="key"><span><i style="background:${rgb(HEAT_COLORS.lower)}"></i>ground lower than in ${this.short(pr.a)}</span><span><i style="background:${rgb(HEAT_COLORS.rise)}"></i>ground higher</span></div><div class="note">${this.label(pr.b)} minus ${this.label(pr.a)}, 64 m cells; changes under ${d.threshold} m are not coloured, full colour at ${d.scale} m.</div></div>`)
    } else if (d.mode === 'hillshade') out.push(`<div class="lkey"><h4>LiDAR hillshade</h4><div class="note">${this.label(this.catalog.products.hillshade.capture)} 1 m LiDAR averaged to ${this.catalog.products.hillshade.cell} m cells.</div></div>`)
    if (this.lidar.qaqcOn) out.push(`<div class="lkey"><h4>LiDAR QA/QC</h4><div class="key"><span><i style="background:rgb(160,82,70)"></i>LiDAR QA/QC cell (1 km)</span></div><div class="note">Steps and accuracy notes OGIA flags in a capture. Click a cell for its note.</div></div>`)
    for (const s of ['A', 'B']) if (this.lidar.patches[s]) out.push(`<div class="lkey">${this._patchLegendHtml(this.lidar.patches[s])}</div>`)
    if (this.heat.result) { const R = this.heat.result; out.push(`<div class="lkey"><h4>Heat map · ${METRICS.find(m => m[0] === R.metric)[1].split(' · ')[0]}</h4><div class="ld-bar" style="background:${heatBarCss(R.metric)}"></div><div class="ld-bar-labels"><span>${this.els.hmLo.textContent}</span><span>${this.els.hmMid.textContent}</span><span>${this.els.hmHi.textContent}</span></div></div>`) }
    return out
  }

  // ------------------------------------------------------------------ heat map (D15.2)
  _syncHeatControls() {
    const E = this.els, m = this.heat.metric
    E.hmThrLab.textContent = m === 'rate' ? 'Rate display threshold (m/year)' : m === 'tilt' ? 'Change-in-slope display threshold (%)' : 'Threshold (m)'
    E.hmThr.step = m === 'rate' ? '0.001' : '0.01'
    E.hmThr.value = String(m === 'rate' ? this.heat.rateThr : m === 'tilt' ? this.heat.tiltThr : this.change.threshold)
    const area = this._heatArea()
    const P = this.lidar.patches, hasPatch = !!(P.A || P.B)
    E.hmArea.textContent = !area ? 'Generate a surface or draw an area first; the heat map samples every charted capture over it.'
      : area.tooBig ? `Draw a smaller area (under ${MAX_HEAT_M / 1000} km across): this one is ${(area.size / 1000).toFixed(1)} km.`
      : area.from === 'patch' ? `Area: the ${area.size / 1000} km square of the generated surface.`
      : `Area: the drawn rectangle, sampled as a ${(area.size / 1000).toFixed(1)} km square around it.${hasPatch ? ' Clear the heat map to use the generated surface instead.' : ''}`
    E.hmRun.disabled = !area || !!area.tooBig || this.heat.busy
  }
  /** The square the heat map samples: the drawn rectangle's bounding square (capped at 8 km), else the generated patch's bounds, else null. */
  _heatArea() {
    const a = this.heat.area
    if (a) {
      const w = (a[2] - a[0]) * 1000, hh = (a[3] - a[1]) * 1000, size = Math.max(200, Math.ceil(Math.max(w, hh) / 100) * 100)
      const cx = (a[0] + a[2]) / 2, cy = (a[1] + a[3]) / 2, half = size / 2000
      return { from: 'rect', centre: [cx, cy], size, bounds: [cx - half, cy - half, cx + half, cy + half], tooBig: size > MAX_HEAT_M }
    }
    const P = this.lidar.patches, h = P.A || P.B
    if (h) { const b = h.grid.bounds; return { from: 'patch', centre: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], size: h.grid.size, bounds: b } }
    return null
  }
  drawHeatArea() {
    this._startDraw('rect', { color: 0x4cc9f0, hint: 'Heat map area: click two corners · Esc to cancel', keep: true, onDone: (pts) => {
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y)
      this.heat.area = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
      this._syncHeatControls(); this.els.hmArea.scrollIntoView({ block: 'nearest' })
    } })
  }
  /** Sample every charted capture over the area (one grid each, cached by area and detail), then compute and paint the metric. */
  async runHeat() {
    if (this.heat.busy) return
    const area = this._heatArea(); if (!area) return
    if (area.tooBig) { toast(`Draw a smaller area (under ${MAX_HEAT_M / 1000} km across).`); return }
    if (!this.lidar.isReady) { try { await this.lidar.ready() } catch (e) { toast('Live LiDAR tiles need an internet connection'); return } }
    const m = this.heat.metric
    let ids = m === 'pair' ? [this.change.a || this.gen.a, this.change.b || this.gen.b] : this.byDate.filter(c => this.charted.has(c.id) && c.available !== false).map(c => c.id)
    ids = ids.filter(id => this.byId[id] && this.byId[id].available !== false)
    if (m === 'pair' && ids.length === 2 && ids[0] === ids[1]) { toast('Choose two different captures.'); return }
    if (ids.length < 2) { toast('The heat map needs two captures or more on the charts.'); return }
    if (m === 'rate' && ids.length < 3) { toast('Rate of change needs three captures or more on the charts.'); return }
    const cells = this.heat.detail, cellM = Math.max(2, Math.round(area.size / cells * 10) / 10)
    const key = `${area.centre.map(v => v.toFixed(4)).join(',')}|${area.size}|${cellM}`
    if (this.heat.gridKey !== key) { this.heat.grids = {}; this.heat.gridKey = key }
    const grids = this.heat.grids, todo = ids.filter(id => !grids[id])
    this.heat.busy = true; this.els.hmRun.disabled = true; this.els.hmCancel.hidden = false
    const ctl = new AbortController(); this._heatAbort = ctl
    try {
      for (let k = 0; k < todo.length; k++) {
        const id = todo[k], c = this.byId[id]
        grids[id] = await this.lidar.grid(id, area.centre, area.size, cellM, { signal: ctl.signal, onProgress: (done, total) => this._progress(this.els.hmProg, `Sampling ${c.label}: ${total ? Math.round(100 * done / total) : 0}% · capture ${k + 1} of ${todo.length}`, total ? (k + done / total) / todo.length : k / todo.length) })
      }
      const use = {}; for (const id of ids) if (grids[id] && grids[id].valid) use[id] = grids[id]
      if (Object.keys(use).length < 2) throw new Error('fewer than two captures have data over this area')
      const result = this.lidar.heat(use, { metric: m, threshold: this.change.threshold, rateThreshold: this.heat.rateThr, tiltThreshold: this.heat.tiltThr, hideSmall: this.heat.hide, pair: m === 'pair' ? ids : null })
      this.heat.result = result
      this.lidar.paintHeat(result, this.heat.opacity)
      this._renderHeatResult()
    } catch (e) {
      if (e && e.name === 'AbortError') toast('Heat map cancelled.')
      else if (this.lidar.tiles && this.lidar.tiles.offline) toast('Live LiDAR tiles need an internet connection')
      else { console.warn('heat map failed', e); toast(`The heat map could not be computed: ${e && e.message ? e.message : e}`) }
    }
    this._progress(this.els.hmProg, '', null)
    this.heat.busy = false; this.els.hmCancel.hidden = true; this._heatAbort = null
    this._syncHeatControls()
  }
  _repaintHeat() {
    const R = this.heat.result; if (!R) return
    R.hideSmall = this.heat.hide
    this.lidar.paintHeat(R, this.heat.opacity)
  }
  clearHeat() {
    this.heat.result = null; this.lidar.clearHeat(); this.els.hmResult.hidden = true; this.els.hmClear.hidden = true
    // the drawn rectangle goes with the result, so the next heat map starts from the generated surface or a fresh area
    if (this.heat.area) { this.heat.area = null; if (!this.transect && !this.app.draw.active && this.measure.tool !== 'distance' && this.measure.tool !== 'area') this.app.draw.clear() }
    this._syncHeatControls()
    if (this.app.panel && this.app.appMode === 'explore') this.app.panel.renderLegend()
  }
  _syncHeatUi() { if (!this.lidar.heatState && this.heat.result && !this.heat.busy) { this.heat.result = null; this.els.hmResult.hidden = true; this.els.hmClear.hidden = true } }
  _renderHeatResult() {
    const R = this.heat.result, E = this.els, S = R.stats, unit = R.unit, tilt = R.metric === 'tilt', rate = R.metric === 'rate'
    E.hmResult.hidden = false; E.hmClear.hidden = false
    E.hmBar.style.background = heatBarCss(R.metric)
    const sc = +R.scale.toPrecision(2)
    if (tilt) { E.hmLo.textContent = `${R.threshold} %`; E.hmMid.textContent = 'change in slope'; E.hmHi.textContent = `≥ ${sc} %` }
    else { E.hmLo.textContent = `−${sc} ${unit}`; E.hmMid.textContent = 'no change'; E.hmHi.textContent = `+${sc} ${unit}` }
    const tile = (k, v, sub) => `<div class="ld-tile"><span>${k}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`
    const d = rate ? 4 : tilt ? 3 : 3
    const tiles = [tile('Comparable grid cells', `${S.comparable.toLocaleString('en-AU')} (${pct(S.pct)})`)]
    if (tilt) {
      tiles.push(tile('Mean change in slope', `${signed(S.mean, 3)} %`), tile(`Cells tilted ≥ ${R.threshold} %`, pct(S.lowerPct + S.risePct, 1), 'of comparable cells'),
        tile('Largest change in slope', `${num(Math.max(Math.abs(S.min), Math.abs(S.max)), 3)} %`, `≈ ${Math.round(Math.max(Math.abs(S.min), Math.abs(S.max)) * 10)} mm per km`), tile('Cell size used', `${R.cell} m`), tile('Indicative noise floor', `≈ ${num(S.noiseFloor, 3)} %`, 'for 0.05 m survey noise'))
    } else {
      tiles.push(tile(rate ? 'Mean of cell rates' : 'Mean of cell changes', `${signed(S.mean, d)} ${unit}`), tile(`Lowering ≥ ${R.threshold} ${unit}`, pct(S.lowerPct, 1), 'of comparable cells'), tile(`Rise ≥ ${R.threshold} ${unit}`, pct(S.risePct, 1), 'of comparable cells'),
        tile('Minimum change', `${signed(S.min, d)} ${unit}`), tile('Maximum change', `${signed(S.max, d)} ${unit}`))
    }
    const span = (c) => `${this.short(c.firstId) || c.first} → ${this.short(c.lastId) || c.last}`
    if (S.dateCombos && S.dateCombos.length > 1) tiles.push(tile('Survey windows vary', `${S.dateCombos.length} date combinations`, `most cells ${span(S.dateCombos[0])}`))
    else if (S.dateCombos && S.dateCombos.length === 1) tiles.push(tile('Compared', span(S.dateCombos[0]), `${num(S.dateCombos[0].years, 1)} years`))
    E.hmTiles.innerHTML = tiles.join('')
    if (!R.places.length) E.hmPlaces.innerHTML = `<div class="hint">${HEAT_EMPTY}</div>`
    else {
      // the captures with data at the cell (the rate fits through all of them; the pair uses two)
      const used = (p) => R.count && fin(p.i) && fin(p.j) ? R.count[p.j * R.w + p.i] : (p.captures || []).length
      E.hmPlaces.innerHTML = R.places.map((p, i) => { const [lon, lat] = this._lonLat(p.x, p.y); const ids = p.captures || []; const n = used(p) || ids.length; return `<div class="ld-place"><div><b>${signed(p.value, d)} ${unit}</b><small>${lat.toFixed(5)}, ${lon.toFixed(5)} · WGS84 · ${n} capture${n === 1 ? '' : 's'}</small><small>${ids.length === 2 ? `${this.short(ids[0])} → ${this.short(ids[1])}` : `${p.first} → ${p.last}`}</small></div><button type="button" class="chip xs" data-place="${i}">Go</button></div>` }).join('')
      E.hmPlaces.querySelectorAll('[data-place]').forEach(b => b.addEventListener('click', () => this.goToPlace(R.places[Number(b.dataset.place)])))
    }
    if (this.app.panel && this.app.appMode === 'explore') this.app.panel.renderLegend()
  }
  /** Fly to a place from the heat map list and read the point there (the Explorer's Go). */
  goToPlace(p) {
    const cell = this.heat.result ? this.heat.result.cell : 30
    this.app.cameraTo({ x: p.x, y: p.y, z: this.app._groundZ(p.x, p.y), dist: Math.max(2.5, cell * 0.05), az: 160, el: 55 })   // about 1.5 km across: the place and its surroundings
    this.readPoint(p.x, p.y)
  }
  downloadHeatBundle() {
    const R = this.heat.result; if (!R) return
    const b = R.bounds, corners = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => this._lonLat(x, y))
    const vals = Array.from(R.values, v => fin(v) ? +v.toFixed(4) : null)
    const out = { app: 'Surat Underground', exported: new Date().toISOString(), kind: 'lidar-heat-map', metric: R.metric, unit: R.unit, threshold: R.threshold, hideSmall: R.hideSmall, scale: R.scale, cell_m: R.cell, width: R.w, height: R.h, bounds_scene_km: b, bounds_wgs84: corners, epochs: R.epochs.map(id => ({ id, label: this.label(id), service: this.byId[id].url })), stats: R.stats, places: R.places.map(p => ({ ...p, lonlat: this._lonLat(p.x, p.y) })), values_row_major_north_first: vals, interpretation: INTERPRETATION }
    downloadText(`lidar-heat-${R.metric}-${Date.now()}.json`, JSON.stringify(out), 'application/json')
  }
  downloadHeatCsv() {
    const R = this.heat.result; if (!R) return
    const lines = [`# OGIA LiDAR heat map · ${R.metric} (${R.unit}) · ${R.epochs.map(id => this.label(id)).join(', ')} · exported ${new Date().toISOString()}`, 'x_mga55,y_mga55,lon,lat,value']
    const step = R.cell / 1000
    for (let j = 0; j < R.h; j++) for (let i = 0; i < R.w; i++) { const v = R.values[j * R.w + i]; if (!fin(v)) continue; const x = R.bounds[0] + i * step, y = R.bounds[3] - j * step; const [lon, lat] = this._lonLat(x, y); lines.push(`${(x * 1000 + this.app.model.cx).toFixed(0)},${(y * 1000 + this.app.model.cy).toFixed(0)},${lon.toFixed(6)},${lat.toFixed(6)},${v.toFixed(4)}`) }
    downloadText(`lidar-heat-values-${R.metric}-${Date.now()}.csv`, lines.join('\n'), 'text/csv')
  }
  _lonLat(x, y) { return toLonLat(x * 1000 + this.app.model.cx, y * 1000 + this.app.model.cy) }
  _sceneKm(lon, lat) { const [mx, my] = toMga(lon, lat); return [(mx - this.app.model.cx) / 1000, (my - this.app.model.cy) / 1000] }

  // ------------------------------------------------------------------ measure, transect and point (D10.3 items 2 and 3, D15.3)
  _startDraw(mode, opts) {
    const draw = this.app.draw
    if (this.app.section && this.app.section.mode === 'fence') this.app._setCut('off', false)
    this._drawing = mode
    const done = () => { this._drawing = null; this._syncTools() }
    draw.start(mode, { ...opts, onDone: (pts) => { done(); if (opts.onDone) opts.onDone(pts) }, onCancel: () => { done(); if (opts.onCancel) opts.onCancel() } })
    this._syncTools()
  }
  _syncTools() {
    this.els.tools.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('active', !!this._drawing && b.dataset.tool === this.measure.tool))
    const t = this.els.transect, i = this.els.inspect
    t.innerHTML = this._drawing && this.measure.tool === 'transect' ? 'Drawing… <kbd>Esc</kbd>' : 'Transect <kbd>N</kbd>'
    i.innerHTML = this._drawing && this.measure.tool === 'inspect' ? 'Reading… click the map (Esc to stop)' : 'Read a point <kbd>I</kbd>'
  }
  startTool(tool) {
    if (this._drawing && this.measure.tool === tool) { this.app.draw.cancel(); return }
    this.measure.tool = tool
    if (tool === 'transect') this.startTransect()
    else if (tool === 'inspect') this.startInspect()
    else if (tool === 'distance') this._startDraw('line', { color: 0xffd166, hint: 'Distance: click to place points · double-click to finish · Esc to cancel', keep: true, onDone: (pts) => this._measureDistance(pts) })
    else if (tool === 'area') this._startDraw('polygon', { color: 0xffd166, hint: 'Area: click the corners · double-click to finish · Esc to cancel', keep: true, onDone: (pts) => this._measureArea(pts) })
  }
  /** N: a new transect; the finished polyline stays on the ground and its profiles open in the detail panel. */
  startTransect() {
    this.measure.tool = 'transect'
    this._startDraw('line', { color: 0xffffff, hint: 'Transect: click to place points · double-click to finish · Esc to cancel', keep: true, onDone: (pts) => this.setTransect(pts.map(p => [p.x, p.y])) })
  }
  /** I: read a point; one click lists every capture's elevation there. */
  startInspect() {
    this.measure.tool = 'inspect'
    this._startDraw('point', { color: 0x4cc9f0, hint: 'Read a point: click the ground · Esc to cancel', keep: false, onDone: (pts) => this.readPoint(pts[0].x, pts[0].y) })
  }
  clearMeasure() {
    if (this.app.draw.active) this.app.draw.cancel(); else this.app.draw.clear()
    this.els.measureOut.hidden = true; this.els.measureOut.textContent = ''
    this.transect = null; this.change.a = this.change.b = null; this.change.pending = null
    this.clearMarker()
    if (this.app.borePanel.root.classList.contains('lidar-dock')) this.app.borePanel.hide()
    this._syncTools(); this._touchUrl()
  }
  _measureDistance(pts) {
    let horizontal = 0, direct = 0, vertical = null
    for (let i = 1; i < pts.length; i++) { const d = this.lidar.distance([pts[i - 1].x, pts[i - 1].y], [pts[i].x, pts[i].y]); horizontal += d.horizontal; direct += d.direct }
    if (pts.length >= 2) { const a = this.lidar.heightAt(pts[0].x, pts[0].y), b = this.lidar.heightAt(pts[pts.length - 1].x, pts[pts.length - 1].y); if (a != null && b != null) vertical = b - a }
    this.els.measureOut.hidden = false
    this.els.measureOut.innerHTML = `<b>Distance</b> direct ${fmtLen(direct)} · horizontal ${fmtLen(horizontal)} · vertical ${vertical == null ? 'no LiDAR height' : `${signed(vertical, 2)} m`}<small>${pts.length} points · heights from the LiDAR surface in view</small>`
  }
  _measureArea(pts) {
    const a = this.lidar.planarArea(pts.map(p => [p.x, p.y]))
    let per = 0; for (let i = 0; i < pts.length; i++) { const q = pts[(i + 1) % pts.length]; per += Math.hypot(q.x - pts[i].x, q.y - pts[i].y) * 1000 }
    this.els.measureOut.hidden = false
    this.els.measureOut.innerHTML = `<b>Area</b> ${fmtArea(a)} · perimeter ${fmtLen(per)}<small>${pts.length} corners · planar, MGA zone 55</small>`
  }

  /** A transect from scene km vertices: sampled for every charted capture (about 2 m spacing), then the dock opens. */
  setTransect(points) {
    if (!points || points.length < 2) return
    this.transect = { points, sample: null, sampled: new Set(), pending: null, done: 0, total: 0 }
    this.change.a = this.change.b = null; this.change.pending = null
    this._touchUrl()
    this._sampleTransect()
  }
  async _sampleTransect() {
    const T = this.transect; if (!T) return
    if (!this.lidar.isReady) { try { await this.lidar.ready() } catch (e) { toast('Live LiDAR tiles need an internet connection'); return } }
    const want = this.byDate.filter(c => (this.charted.has(c.id) || c.id === this.change.a || c.id === this.change.b) && c.available !== false).map(c => c.id)
    const ids = want.filter(id => !T.sampled.has(id))
    if (!ids.length) { this._renderDock(); return }
    if (T.pending) T.pending.abort()
    const ctl = new AbortController(); T.pending = ctl; T.total = ids.length; T.done = 0
    this._renderDock()
    try {
      const S = await this.lidar.sampleLine(ids, T.points, { signal: ctl.signal, onProgress: (done, total) => { T.done = done; T.total = total; this._dockMeta() } })
      if (this.transect !== T) return
      if (!T.sample) T.sample = S; else for (const id of ids) T.sample.z[id] = S.z[id]
      for (const id of ids) T.sampled.add(id)
      T.pending = null; T.done = T.total
      this._autoPair()
      this._renderDock()
    } catch (e) {
      if (this.transect !== T) return
      T.pending = null
      if (e && e.name === 'AbortError') return
      if (this.lidar.tiles && this.lidar.tiles.offline) toast('Live LiDAR tiles need an internet connection'); else { console.warn('transect sampling failed', e); toast('The transect could not be sampled.') }
      this._renderDock()
    }
  }
  /** Coverage of a capture along the transect, 0..1. */
  _coverage(id) { const S = this.transect && this.transect.sample; if (!S || !S.z[id]) return 0; let k = 0; const z = S.z[id]; for (let i = 0; i < z.length; i++) if (z[i] === z[i]) k++; return k / z.length }
  /** A and B for the change chart: the two newest with data, or the earliest and latest covering at least half the transect. */
  _autoPair() {
    const T = this.transect; if (!T || !T.sample) return
    const ok = this.byDate.filter(c => T.sampled.has(c.id) && this._coverage(c.id) >= 0.5).map(c => c.id)
    if (this.change.a && this.change.b && T.sampled.has(this.change.a) && T.sampled.has(this.change.b)) return
    if (ok.length >= 2) { this.change.a = ok[0]; this.change.b = ok[ok.length - 1] }
    else { const any = this.byDate.filter(c => T.sampled.has(c.id) && this._coverage(c.id) > 0).map(c => c.id); this.change.a = any[0] || null; this.change.b = any[any.length - 1] || null }
  }
  /** Read a point (scene km): the five point cross on every capture, the Lot/Plan, the QA/QC cell; the result opens in the detail panel. */
  async readPoint(x, y) {
    if (!this.lidar.isReady) { try { await this.lidar.ready() } catch (e) { toast('Live LiDAR tiles need an internet connection'); return } }
    const [lon, lat] = this._lonLat(x, y)
    const I = { x, y, lon, lat, mga: [x * 1000 + this.app.model.cx, y * 1000 + this.app.model.cy], rows: null, lotplan: undefined, qaqc: this.lidar.pickQaqc(x, y) }
    this.inspect = I; this._touchUrl()
    this._placeMarker(x, y)
    this.app.hud.setReadout(`Reading ${this.caps.length} captures at ${lat.toFixed(5)}, ${lon.toFixed(5)}…`)
    this._renderInspectDock()
    lotPlanAt(lon, lat).then(lp => { if (this.inspect === I) { I.lotplan = lp; this._renderInspectDock() } })
    try {
      const ids = this.caps.map(c => c.id)
      const res = await this.lidar.samplePoint(ids, [x, y])
      if (this.inspect !== I) return
      const byDate = this.byDate, zOf = {}
      for (const c of byDate) { const v = res[c.id]; const cs = v ? crossSlope(v) : { z: NaN, slope: NaN, aspect: NaN }; zOf[c.id] = cs }
      let first = null, prev = null
      const rowsAsc = byDate.map(c => { const cs = zOf[c.id], has = fin(cs.z); const row = { id: c.id, label: c.label, color: c.color, z: cs.z, slope: cs.slope, aspect: cs.aspect, dPrev: has && prev != null ? cs.z - prev : NaN, dFirst: has && first != null ? cs.z - first : NaN, available: c.available !== false }; if (has) { if (first == null) first = cs.z; prev = cs.z } return row })
      I.rows = rowsAsc.reverse()
    } catch (e) {
      if (this.inspect !== I) return
      I.rows = []; if (this.lidar.tiles && this.lidar.tiles.offline) toast('Live LiDAR tiles need an internet connection'); else { console.warn('read point failed', e); toast('The point could not be read.') }
    }
    this.app.hud.setReadout('')
    this._renderInspectDock()
  }
  _placeMarker(x, y) {
    if (!this.marker) {
      const el = document.createElement('div'); el.className = 'ld-marker'; el.innerHTML = '<i></i><span>point</span>'
      this.marker = new CSS2DObject(el); this.marker.name = 'lidar-inspect-marker'; this.lidar.group.add(this.marker)
    }
    const z = (this.lidar.heightAt(x, y) ?? this.lidar.groundKm(x, y) * 1000) / 1000
    this.marker.position.set(x, y, z + 0.02); this.marker.visible = true; this.app.viewer.requestRender()
  }
  clearMarker() { const had = !!this.inspect; this.inspect = null; if (this.marker) { this.marker.visible = false; this.app.viewer.requestRender() } if (had) this._touchUrl() }

  // ------------------------------------------------------------------ go to coordinates and search (D15.4, D15.5)
  /** "lat, lon" (WGS84, swapped when entered the other way) or "E N" (MGA zone 55 when both exceed 10,000). */
  goTo(text) {
    const nums = String(text || '').match(/-?\d+(?:\.\d+)?/g); if (!nums || nums.length < 2) { toast('Enter latitude and longitude, for example -26.6178, 150.1852'); return }
    let a = Number(nums[0]), b = Number(nums[1]), lon, lat, south = false
    if (Math.abs(a) > 10000 && Math.abs(b) > 10000) { if (a > b) [a, b] = [b, a]; [lon, lat] = toLonLat(a, b) }
    else {
      if (Math.abs(a) > 90 && Math.abs(b) <= 90) [a, b] = [b, a]   // a reversed pair is swapped, as the Explorer swaps it
      if (Math.abs(a) > 90 || Math.abs(b) > 180) { toast('Those coordinates are out of range.'); return }
      lat = a; lon = b
      // a northern latitude over Australia's longitudes is a dropped minus sign: read it as south
      if (lat >= 10 && lat <= 45 && lon >= 110 && lon <= 160) { lat = -lat; south = true }
    }
    if (!(lat <= -10 && lat >= -45 && lon >= 110 && lon <= 160)) { toast('Those coordinates are outside Australia. Use WGS84 decimal degrees, latitude then longitude.'); return }
    this.flyTo(lon, lat, 6)
    toast(`Moved to ${lat.toFixed(5)}, ${lon.toFixed(5)} · WGS84${south ? ' (latitude read as south)' : ''}`)
  }
  flyTo(lon, lat, dist = 6, el = 50) {
    const [x, y] = this._sceneKm(lon, lat)
    return this.app.cameraTo({ x, y, z: this.app._groundZ(x, y), dist, az: 160, el })
  }
  async _suggest(text) {
    const E = this.els, q = String(text || '').trim()
    if (this._sugAbort) this._sugAbort.abort()
    if (q.length < 2 || /^\d+[A-Za-z]{1,3}\d+$/.test(normaliseLotPlan(q))) { E.suggest.hidden = true; return }
    const ctl = new AbortController(); this._sugAbort = ctl
    try {
      const list = await suggest(q, { signal: ctl.signal, limit: 6 })
      if (ctl.signal.aborted) return
      this._suggestions = list
      E.suggest.innerHTML = list.map((s, i) => `<button type="button" role="option" data-i="${i}"><span>${esc(s.label)}</span><small>${s.source === 'town' ? 'town' : 'place'}</small></button>`).join('')
      E.suggest.hidden = !list.length
    } catch (e) { if (e.name !== 'AbortError') E.suggest.hidden = true }
  }
  /** Towns first, then the geocoder, or the cadastre for a Lot/Plan (235AG1047); flies there and says what it found. */
  async search(textOrSuggestion) {
    const E = this.els, text = typeof textOrSuggestion === 'string' ? textOrSuggestion.trim() : textOrSuggestion.label
    if (!text) return
    E.suggest.hidden = true; E.searchOut.textContent = 'Searching…'
    try {
      const lp = normaliseLotPlan(text)
      let r = null
      if (/^\d+[A-Z]{1,3}\d+$/.test(lp) && typeof textOrSuggestion === 'string') r = await lotPlan(lp)
      if (!r) r = await find(textOrSuggestion)
      if (!r) { E.searchOut.textContent = `Nothing found for "${text}".`; toast(`Nothing found for "${text}"`); return }
      const [x, y] = this._sceneKm(r.lon, r.lat)
      let dist = 6
      if (r.extent) { const [x0, y0] = this._sceneKm(r.extent[0], r.extent[1]), [x1, y1] = this._sceneKm(r.extent[2], r.extent[3]); dist = Math.max(1.5, Math.hypot(x1 - x0, y1 - y0) * 2.2) }
      this.app.cameraTo({ x, y, z: this.app._groundZ(x, y), dist, az: 160, el: 52 })
      E.searchOut.textContent = `${r.label} · ${r.lat.toFixed(5)}, ${r.lon.toFixed(5)} · ${r.source === 'cadastre' ? 'Queensland cadastre' : r.source === 'town' ? 'OGIA towns' : 'ArcGIS World geocoder'}`
    } catch (e) { E.searchOut.textContent = 'The search service did not answer.'; toast('The search service did not answer') }
  }

  // ------------------------------------------------------------------ data pane (D15.9)
  _renderServices() {
    const E = this.els, T = this.transect
    E.services.innerHTML = this.caps.map(c => {
      const st = c.available === false ? 'Tiles not published' : this.reach[c.id] === 'ok' ? 'Reachable' : this.reach[c.id] === 'bad' ? 'Unavailable' : this.reach[c.id] === 'checking' ? 'Checking' : ''
      const cov = T && T.sampled.has(c.id) ? ` · ${Math.round(this._coverage(c.id) * 100)}% valid on transect` : ''
      return `<div class="ld-svc"><i class="dsw" style="background:${c.color}"></i><div class="dnm">${esc(c.label)}<small>${esc(c.service)} · ${c.tiles ? `${c.tiles.toLocaleString('en-AU')} tiles` : 'no tiles'}${cov}${c.qaqc ? ` · ${c.qaqc} QA/QC notes` : ''}</small></div><span class="ld-reach ${this.reach[c.id] || (c.available === false ? 'na' : '')}">${st}</span><a href="${esc(c.url)}?f=pjson" target="_blank" rel="noopener" title="Source service metadata">↗</a></div>`
    }).join('')
  }
  /** GET <service>?f=pjson once per capture (6 s), "Reachable" / "Unavailable"; a recheck asks again. */
  async checkSources(force) {
    if (!this.caps.length) return
    const todo = this.caps.filter(c => c.available !== false && (force || !this.reach[c.id]))
    if (!todo.length) return
    for (const c of todo) this.reach[c.id] = 'checking'
    this._renderServices()
    await Promise.all(todo.map(async (c) => {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000)
      try { const r = await fetch(`${c.url}?f=pjson`, { signal: ctl.signal }); const j = await r.json(); this.reach[c.id] = r.ok && j && !j.error ? 'ok' : 'bad' } catch (e) { this.reach[c.id] = 'bad' } finally { clearTimeout(t) }
    }))
    this._renderServices()
  }

  // ------------------------------------------------------------------ hover (D10.3 item 6, D12)
  /**
   * The LiDAR line for the hover chip while the tab is active or the drape is on: the patch height under the cursor,
   * the 64 m elevation and change inside the frame, or "no LiDAR data"; nothing outside the frame. { html, color } or null.
   */
  hoverLine(g) {
    if (!g || !this.lidar.isReady || !(this.active || this.lidar.drape.mode !== 'off')) return null
    const C = this.catalog
    if (g.kind === 'lidar' && g.lidar && g.lidar.kind === 'patch') { const c = this.byId[g.lidar.capture]; return { html: `LiDAR ${c.label} · ${num(g.lidar.z, 2)} m · ${this.lidar.patches[g.lidar.slot].grid.cell} m cell`, color: c.color } }
    if (g.kind === 'qaqc' && g.lidar) { const cell = g.lidar.cell; return { html: `LiDAR QA/QC cell · ${esc(cell.dataset)} · ${cell.kind}`, color: 'rgb(160,82,70)' } }
    const p = g.point, [x0, y0, x1, y1] = C.frame.bounds
    if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) return null
    const z = this.lidar.sampleZ(p.x, p.y)
    if (z == null) return { html: 'no LiDAR data', color: '#6b7280' }
    const pr = C.products.change[this.lidar.drape.pair], dz = this.lidar.sampleDz(p.x, p.y)
    return { html: `LiDAR ${this.label(C.products.elevation.capture)} · ${num(z, 1)} m${pr && dz != null ? ` · change since ${this.short(pr.a)} ${signed(dz, 2)} m (${pr.cell} m cell)` : ''}`, color: this.byId[C.products.elevation.capture].color }
  }
  _offline() { /* the layer toasts the connection message once; sampling shows no data until it returns */ }

  // ------------------------------------------------------------------ exaggeration, state, exports (D15.8)
  syncExag() { const e = this.app.state.exag; this.els.exag.querySelectorAll('[data-exag]').forEach(b => b.classList.toggle('active', Number(b.dataset.exag) === e)); if (this.els.exagNow) this.els.exagNow.textContent = fin(e) ? `${e}×` : '' }
  /** The tab's state for the session file and the URL. */
  getState() {
    const L = this.lidar
    return { mode: this.mode, drape: L.getState(), charted: [...this.charted], surface: this.surfaceId, generate: { style: this.gen.style, ramp: this.gen.ramp, interval: this.gen.interval, size: this.gen.size, mode: this.gen.mode, a: this.gen.a, b: this.gen.b }, compare: { ...L.compare }, change: { ...this.change }, chart2: { ...this.chart2 }, heat: { metric: this.heat.metric, detail: this.heat.detail, rateThr: this.heat.rateThr, tiltThr: this.heat.tiltThr, hide: this.heat.hide, opacity: this.heat.opacity, area: this.heat.area }, transect: this.transect ? this.transect.points : null, point: this.inspect ? [this.inspect.x, this.inspect.y] : null, exag: this.app.state.exag }
  }
  /** Save session: the tab state, the transect vertices, the read point and the patch requests, as JSON. */
  saveSession() {
    const s = this.getState()
    const out = { app: 'Surat Underground', kind: 'lidar-session', saved: new Date().toISOString(), url: location.href, state: s, patches: s.drape.patches.filter(Boolean), transect_wgs84: s.transect ? s.transect.map(([x, y]) => this._lonLat(x, y)) : null, point_wgs84: s.point ? this._lonLat(s.point[0], s.point[1]) : null }
    downloadText(`lidar-session-${Date.now()}.json`, JSON.stringify(out, null, 1), 'application/json')
    toast('Session saved')
  }
  /** Open session: the settings come back, the transect is re-sampled, the point re-read and the surfaces regenerated. */
  async openSession(text) {
    let s; try { s = JSON.parse(text) } catch (e) { toast('That file is not a saved session.'); return }
    const st = s && s.kind === 'lidar-session' && s.state; if (!st) { toast('That file is not a saved session.'); return }
    if (!this.lidar.isReady) { try { await this.lidar.ready() } catch (e) { toast('Live LiDAR tiles need an internet connection'); return } }
    this.setMode(st.mode)
    if (Array.isArray(st.charted)) { this.charted = new Set(st.charted.filter(id => this.byId[id])); this.els.caps.querySelectorAll('input[data-chart]').forEach(cb => { cb.checked = this.charted.has(cb.dataset.chart) }); this._syncCount(); this._renderStrip() }
    if (st.surface && this.byId[st.surface]) { this.surfaceId = st.surface; const r = this.els.caps.querySelector(`input[name="ld-surface"][value="${st.surface}"]`); if (r) r.checked = true }
    if (st.generate) { Object.assign(this.gen, st.generate); this._syncStyleUi(); this.els.ramp.value = this.gen.ramp; this.els.interval.value = String(this.gen.interval); this.els.cmpA.value = this.gen.a; this.els.cmpB.value = this.gen.b; this.root.querySelectorAll('[data-size]').forEach(x => x.classList.toggle('active', Number(x.dataset.size) === this.gen.size)); this.setGenMode(this.gen.mode, false) }
    if (st.change) Object.assign(this.change, st.change)
    if (st.chart2) Object.assign(this.chart2, st.chart2)
    if (st.heat) { Object.assign(this.heat, { metric: st.heat.metric, detail: st.heat.detail, rateThr: st.heat.rateThr, tiltThr: st.heat.tiltThr, hide: st.heat.hide, opacity: st.heat.opacity, area: st.heat.area }); this.els.hmMetric.value = this.heat.metric; this.els.hmDetail.value = String(this.heat.detail); this.els.hmHide.checked = this.heat.hide; this.els.hmOp.value = Math.round(this.heat.opacity * 100); this.els.hmOpVal.textContent = `${Math.round(this.heat.opacity * 100)}%`; this._syncHeatControls() }
    if (st.drape) this.lidar.applyChapterState({ drape: st.drape.drape, opacity: st.drape.opacity, pair: st.drape.pair, footprints: st.drape.footprints, qaqc: st.drape.qaqc, keepPatches: true })
    if (fin(st.exag)) this.app.setExaggeration(st.exag)
    const patches = (s.patches || []).filter(Boolean)
    if (patches.length) {
      const p = patches[0]; this.app.cameraTo({ x: p.centre[0], y: p.centre[1], z: this.app._groundZ(p.centre[0], p.centre[1]), dist: p.size / 1000 * 2.2, az: 160, el: 50 })
      setTimeout(() => this.generate({ captures: patches.map(q => q.capture), size: p.size, style: p.style }), 900)
    }
    if (st.transect && st.transect.length >= 2) this.setTransect(st.transect)
    if (st.point) this.readPoint(st.point[0], st.point[1])
    if (st.compare) setTimeout(() => this.lidar.setCompare(this.lidar.patches.A, this.lidar.patches.B, st.compare), 1200)
    toast('Session opened')
  }
  /** Export analysis JSON: the state, the sampled transect and point, the heat result and a manifest of the sources. */
  exportAnalysis() {
    const s = this.getState(), T = this.transect, I = this.inspect, R = this.heat.result
    const out = {
      app: 'Surat Underground', kind: 'lidar-analysis', exported: new Date().toISOString(), url: location.href, interpretation: INTERPRETATION, state: s,
      sources: { catalogue: `${this.app.lidar.dataBase}/lidar/lidar.json`, generated: this.catalog.generated, crs: this.catalog.crs, tiling: this.catalog.tiling, readme: this.catalog.readme, explorer: this.catalog.explorer, captures: this.caps.map(c => ({ id: c.id, label: c.label, start: c.start, end: c.end, mid: c.mid, provider: c.provider, service: c.service, url: c.url, available: c.available !== false, accuracy: c.accuracy || null, reachability: this.reach[c.id] || 'not checked' })), products: this.catalog.products, caveats: this.catalog.caveats },
      transect: T && T.sample ? { vertices_scene_km: T.points, vertices_wgs84: T.points.map(([x, y]) => this._lonLat(x, y)), length_m: T.sample.length, samples: T.sample.n, spacing_m: T.sample.n > 1 ? T.sample.length / (T.sample.n - 1) : 0, dist_m: Array.from(T.sample.dist, v => +v.toFixed(2)), elevation_m: Object.fromEntries([...T.sampled].map(id => [id, Array.from(T.sample.z[id], v => fin(v) ? +v.toFixed(3) : null)])), change: this._changeStats(), chart2: this._chart2Stats() } : null,
      point: I && I.rows ? { scene_km: [I.x, I.y], wgs84: [I.lon, I.lat], mga55: I.mga, lotplan: I.lotplan || null, qaqc: I.qaqc ? I.qaqc.cell : null, rows: I.rows.map(r => ({ id: r.id, label: r.label, elevation_m: fin(r.z) ? +r.z.toFixed(3) : null, delta_prev_m: fin(r.dPrev) ? +r.dPrev.toFixed(3) : null, delta_first_m: fin(r.dFirst) ? +r.dFirst.toFixed(3) : null, slope_pct: fin(r.slope) ? +r.slope.toFixed(3) : null, downslope_aspect_deg: fin(r.aspect) ? +r.aspect.toFixed(1) : null })) } : null,
      heat: R ? { metric: R.metric, unit: R.unit, threshold: R.threshold, cell_m: R.cell, bounds_scene_km: R.bounds, epochs: R.epochs, stats: R.stats, places: R.places } : null,
    }
    downloadText(`lidar-analysis-${Date.now()}.json`, JSON.stringify(out), 'application/json')
    toast('Analysis exported')
  }
  /**
   * URL keys (D10.3 item 7): ld=<mode>,<opacity>,<pair>, lf=1, lq=1, lm=adv; and the analysis itself:
   * lg=<style>,<size m>,<lon>,<lat>,<capture ids joined by .> (the generated surface or pair), lc=<solid>,<ghost %>,
   * lt=<lon,lat_lon,lat...> (the transect), lp=<lon,lat> (the read point), lx=<charted ids joined by .> when not every capture is charted.
   */
  stateForUrl(q) {
    const L = this.lidar
    if (L.drape.mode !== 'off') q.set('ld', `${L.drape.mode},${Math.round(L.drape.opacity * 100)},${L.drape.pair}`)
    if (L.footprintsOn) q.set('lf', '1')
    if (L.qaqcOn) q.set('lq', '1')
    if (this.mode === 'adv') q.set('lm', 'adv')
    const ps = L.getState().patches.filter(Boolean)
    if (ps.length) {
      const p = ps[0], [lon, lat] = this._lonLat(p.centre[0], p.centre[1])
      q.set('lg', `${p.style},${p.size},${lon.toFixed(5)},${lat.toFixed(5)},${ps.map(x => x.capture).join('.')}`)
      if (ps.length === 2) q.set('lc', `${L.compare.solid},${L.compare.ghost}`)
    }
    if (this.transect) q.set('lt', this.transect.points.map(([x, y]) => this._lonLat(x, y).map(v => v.toFixed(5)).join(',')).join('_'))
    if (this.inspect) q.set('lp', this._lonLat(this.inspect.x, this.inspect.y).map(v => v.toFixed(5)).join(','))
    if (this.caps.length) { const avail = this.caps.filter(c => c.available !== false); if (avail.some(c => !this.charted.has(c.id))) q.set('lx', [...this.charted].join('.')) }
  }
  applyUrl(q) {
    if (q.get('lm') === 'adv') this.setMode('adv', false)
    const ld = q.get('ld')
    if (ld) { const [mode, op, pair] = ld.split(','); this.lidar.setDrape(mode, { opacity: fin(Number(op)) ? Number(op) / 100 : undefined, pair: fin(Number(pair)) ? Number(pair) : undefined }) }
    if (q.get('lf') === '1') this.lidar.setFootprints(true)
    if (q.get('lq') === '1') this.lidar.setQaqc(true)
    const u = { lg: q.get('lg'), lc: q.get('lc'), lt: q.get('lt'), lp: q.get('lp'), lx: q.get('lx') }
    if (u.lg || u.lt || u.lp || u.lx) { this._urlLoad = u; this._applyUrlLoad() }
  }
  /** The shared analysis: the catalogue first, then the charted set, the surface or pair (at its own centre), the transect and the point. */
  async _applyUrlLoad() {
    const u = this._urlLoad; if (!u) return; this._urlLoad = null
    try { if (!this.lidar.isReady) await this.lidar.ready() } catch (e) { return }
    this._onReady(); if (!this.caps.length) return
    const pair = (s) => { const v = String(s || '').split(',').map(Number); return v.length === 2 && v.every(fin) ? v : null }
    if (u.lx) {
      const ids = u.lx.split('.').filter(id => this.byId[id])
      if (ids.length) { this.charted = new Set(ids); this.els.caps.querySelectorAll('input[data-chart]').forEach(cb => { cb.checked = this.charted.has(cb.dataset.chart) }); this._syncCount(); this._renderStrip() }
    }
    if (this.app.appMode !== 'explore') return   // the surface, the transect and the point are Explore's; the story keeps its own view
    if (u.lg) {
      const [style, size, lon, lat, caps] = u.lg.split(','), ids = String(caps || '').split('.').filter(id => this.byId[id] && this.byId[id].available !== false)
      const at = fin(Number(lon)) && fin(Number(lat)) ? this._sceneKm(Number(lon), Number(lat)) : null
      if (ids.length && ids.length <= 2 && at) {
        await new Promise(r => setTimeout(r, 1200))   // the camera in the address lands first
        if (this.app.appMode === 'explore') {
          await this.generate({ captures: ids, size: CELL_FOR[Number(size)] ? Number(size) : undefined, style: STYLE_NAMES[style] ? style : undefined, centre: at })
          const c = u.lc ? u.lc.split(',') : null
          if (c && c.length === 2 && this.lidar.patches.A && this.lidar.patches.B) this.lidar.setCompare(this.lidar.patches.A, this.lidar.patches.B, { solid: c[0] === 'B' ? 'B' : 'A', ghost: fin(Number(c[1])) ? Number(c[1]) : this.lidar.compare.ghost })
        }
      }
    }
    if (u.lt) { const pts = u.lt.split('_').map(pair).filter(Boolean).map(([lon, lat]) => this._sceneKm(lon, lat)); if (pts.length >= 2) this.setTransect(pts) }
    const lp = pair(u.lp); if (lp) { const [x, y] = this._sceneKm(lp[0], lp[1]); this.readPoint(x, y) }
  }
  reset() {
    if (this._abort) this._abort.abort(); if (this._heatAbort) this._heatAbort.abort()
    this.transect = null; this.change.a = this.change.b = null; this.change.pending = null; this.heat.result = null; this.heat.area = null; this.heat.grids = null; this.heat.gridKey = ''
    this.clearMarker(); this.els.measureOut.hidden = true
    for (const s of ['A', 'B']) if (this.labels[s]) this.labels[s].visible = false
    this._syncDrapeUi(); this._syncStatus(); this._renderLegend(); this._syncHeatControls(); this.els.hmResult.hidden = true; this.els.hmClear.hidden = true
  }
  dispose() {
    for (const [k, fn] of Object.entries(this._onLidar)) this.lidar.removeEventListener(k, fn)
    this.app.viewer.controls.removeEventListener('rest', this._onRest)
    this.app.viewer.controls.removeEventListener('update', this._onUpdate)
  }

  // ------------------------------------------------------------------ the dock: transect charts in the detail panel
  _dock() { const bp = this.app.borePanel; bp.body.innerHTML = ''; return bp }
  /** Chart width from the dock body (18 px padding each side), 300 to 560; the design width when the panel has no layout yet. */
  _chartWidth() { const b = this.app.borePanel.body, w = b ? b.getBoundingClientRect().width : 0; return w > 0 ? Math.max(300, Math.min(560, Math.floor(w) - 36)) : 560 }
  _renderDock() { if (this.transect) this._renderTransectDock(); else if (this.inspect) this._renderInspectDock() }
  _dockMeta() {
    const T = this.transect; if (!T) return
    const bp = this.app.borePanel; if (!bp.root.classList.contains('lidar-dock')) return
    const L = T.sample ? T.sample.length : T.points.reduce((s, p, i) => i ? s + Math.hypot(p[0] - T.points[i - 1][0], p[1] - T.points[i - 1][1]) * 1000 : 0, 0)
    const n = T.sample ? T.sample.n : Math.max(40, Math.min(700, Math.round(L / 2)))
    bp.sub.innerHTML = `<i style="background:#ffffff"></i>${fmtLen(L)} · ${n} pts · sampled ${T.sampled.size + (T.pending ? T.done : 0)}/${T.sampled.size + (T.pending ? T.total : 0)}`
  }
  /** The capture ids on the charts, oldest first, among those sampled. */
  _chartIds() { const T = this.transect; return this.byDate.filter(c => this.charted.has(c.id) && T && T.sampled.has(c.id)).map(c => c.id) }
  /** Series along the transect (central differences, % rise), NaN where a neighbour is missing. */
  _slopeSeries(z, dist) {
    const n = z.length, out = new Float32Array(n).fill(NaN)
    for (let i = 1; i < n - 1; i++) { const a = z[i - 1], b = z[i + 1], d = dist[i + 1] - dist[i - 1]; if (a === a && b === b && d > 0) out[i] = 100 * (b - a) / d }
    return out
  }
  /** The longest run of identical values (20 m or more): { length, from } or null. */
  _flatRun(z, dist) {
    let best = null, start = 0
    for (let i = 1; i <= z.length; i++) {
      const same = i < z.length && z[i] === z[i] && z[i - 1] === z[i - 1] && Math.abs(z[i] - z[i - 1]) < 1e-4
      if (!same) { const len = dist[i - 1] - dist[start]; if (len >= 20 && (!best || len > best.length)) best = { length: len, from: dist[start] }; start = i }
    }
    return best
  }
  /** B − A along the transect with the Explorer's stat tiles. */
  _changeStats() {
    const T = this.transect, S = T && T.sample, a = this.change.a, b = this.change.b
    if (!S || !a || !b || !S.z[a] || !S.z[b]) return null
    const n = S.n, zA = S.z[a], zB = S.z[b], diff = new Float32Array(n).fill(NaN), vals = []
    let imin = -1, imax = -1, low = 0
    for (let i = 0; i < n; i++) { const d = zB[i] - zA[i]; if (d !== d) continue; diff[i] = d; vals.push(d); if (imin < 0 || d < diff[imin]) imin = i; if (imax < 0 || d > diff[imax]) imax = i; if (d <= -this.change.threshold) low++ }
    const valid = vals.length, spacing = n > 1 ? S.length / (n - 1) : 0
    const flat = [a, b].map(id => ({ id, run: this._flatRun(S.z[id], S.dist) })).filter(f => f.run)
    const sA = this._slopeSeries(zA, S.dist), sB = this._slopeSeries(zB, S.dist)
    let first = -1, last = -1; for (let i = 0; i < n; i++) if (diff[i] === diff[i]) { if (first < 0) first = i; last = i }
    const grade = (z) => first >= 0 && last > first ? 100 * (z[last] - z[first]) / (S.dist[last] - S.dist[first]) : NaN
    let steep = -1, jump = -1
    for (let i = 0; i < n; i++) { if (sB[i] === sB[i] && (steep < 0 || Math.abs(sB[i]) > Math.abs(sB[steep]))) steep = i; const dj = sB[i] - sA[i]; if (dj === dj && (jump < 0 || Math.abs(dj) > Math.abs(sB[jump] - sA[jump]))) jump = i }
    return { a, b, diff, valid, n, spacing, mean: mean(vals), median: median(vals), min: imin >= 0 ? diff[imin] : NaN, minAt: imin >= 0 ? S.dist[imin] : NaN, max: imax >= 0 ? diff[imax] : NaN, maxAt: imax >= 0 ? S.dist[imax] : NaN, loweredPct: valid ? 100 * low / valid : NaN, coverPct: 100 * valid / n, flat,
      slopeA: sA, slopeB: sB, meanSlopeA: mean(Array.from(sA, Math.abs)), meanSlopeB: mean(Array.from(sB, Math.abs)), steep: steep >= 0 ? sB[steep] : NaN, steepAt: steep >= 0 ? S.dist[steep] : NaN, gradeA: grade(zA), gradeB: grade(zB), gradeOver: first >= 0 && last > first ? S.dist[last] - S.dist[first] : NaN, jump: jump >= 0 ? sB[jump] - sA[jump] : NaN, jumpAt: jump >= 0 ? S.dist[jump] : NaN }
  }
  /** Chart 2: one value per charted capture (mean or median along the transect), the fit and the tiles. */
  _chart2Stats() {
    const T = this.transect, S = T && T.sample; if (!S) return null
    const ids = this._chartIds(), n = S.n
    const excluded = ids.filter(id => this._coverage(id) < 0.5), used = ids.filter(id => !excluded.includes(id))
    let mask = null, commonNote = ''
    if (this.chart2.common && used.length) {
      mask = new Uint8Array(n).fill(1); let k = 0
      for (let i = 0; i < n; i++) { for (const id of used) if (S.z[id][i] !== S.z[id][i]) { mask[i] = 0; break } if (mask[i]) k++ }
      if (k < Math.max(10, 0.2 * n)) { mask = null; commonNote = `Common ground would leave ${k} shared positions, under the minimum of ${Math.max(10, Math.ceil(0.2 * n))}, so every position with data counts instead.` }
    }
    const points = ids.map(id => {
      const c = this.byId[id], z = S.z[id], vals = []
      for (let i = 0; i < n; i++) if (z[i] === z[i] && (!mask || mask[i])) vals.push(z[i])
      return { id, label: c.label, short: c.short, color: c.color, t: Date.parse(c.mid), value: this.chart2.stat === 'median' ? median(vals) : mean(vals), excluded: excluded.includes(id), coverage: this._coverage(id) }
    })
    const ok = points.filter(p => !p.excluded && fin(p.value)).sort((p, q) => p.t - q.t)
    const first = ok[0], last = ok[ok.length - 1]
    const net = ok.length >= 2 ? last.value - first.value : NaN, yrs = ok.length >= 2 ? years(last.t - first.t) : NaN
    const fit = ok.length >= 2 ? linearFit(ok.map(p => p.t), ok.map(p => p.value)) : null
    const thr = this.change.threshold
    const trend = ok.length < 2 ? 'Need two captures' : Math.abs(net) < thr ? 'Within display threshold' : net < 0 ? 'Lower elevation' : 'Higher elevation'
    return { points, used: ok.length, total: ids.length, excluded, net, years: yrs, rate: fin(yrs) && yrs > 0 ? net / yrs : NaN, fit, fitPerYear: fit ? fit.slope * YEAR_MS : NaN, r2: fit ? fit.r2 : NaN, trend, first: first ? first.short : '', last: last ? last.short : '', firstLabel: first ? first.label : '', lastLabel: last ? last.label : '', spacing: n > 1 ? S.length / (n - 1) : 0, length: S.length, common: !!mask, commonNote }
  }
  _renderTransectDock() {
    const T = this.transect; if (!T) return
    const bp = this._dock(), S = T.sample, body = bp.body
    bp._head('Transect', '#ffffff', '')
    bp.show('lidar-dock'); this._dockMeta()
    const ids = this._chartIds()
    const div = (cls, html) => { const d = document.createElement('div'); d.className = cls; if (html != null) d.innerHTML = html; body.appendChild(d); return d }
    // the dock chips: one per sampled capture, title "<label>: click to include or exclude from every chart"
    const chips = div('ld-dchips')
    for (const c of this.byDate.filter(c => c.available !== false)) {
      const on = this.charted.has(c.id), b = document.createElement('button'); b.type = 'button'; b.className = `ld-dchip${on ? ' on' : ''}`; b.style.setProperty('--c', c.color)
      b.title = `${c.label}: click to include or exclude from every chart`; b.innerHTML = `<i></i>${esc(c.short)}`
      b.addEventListener('click', () => this._setCharted(c.id, !this.charted.has(c.id)))
      chips.appendChild(b)
    }
    if (!S) { div('bp-note', T.pending ? `Sampling ${T.total} captures along the transect…` : 'The transect could not be sampled. Check the connection and press Sample.'); return }
    // Chart 1
    div('ld-dh', `<h4>Elevation along the transect</h4><small>one line per LiDAR capture · same transect</small>`)
    const W = this._chartWidth()
    if (ids.length) body.appendChild(profileChart({ dist: S.dist, length: S.length, width: W, lines: ids.map(id => ({ id, label: this.label(id), short: this.short(id), color: this.byId[id].color, z: S.z[id] })) }))
    else div('bp-note', 'No capture is on the charts. Tick one above.')
    if (T.pending) div('bp-note ld-sampling', `Sampling ${T.total - T.done} more capture${T.total - T.done === 1 ? '' : 's'}…`)
    // the change block
    const sampledIds = this.byDate.filter(c => c.available !== false).map(c => c.id)
    const opt = (sel) => sampledIds.map(id => `<option value="${id}"${id === sel ? ' selected' : ''}>${esc(this.label(id))}${T.sampled.has(id) ? '' : ' (not sampled)'}</option>`).join('')
    const P = this.change.pending, cur = P || { a: this.change.a, b: this.change.b }   // with Update automatically off, a new A or B waits for Sample
    div('ld-dh', `<h4>Elevation change</h4><small>B − A along the transect</small>`)
    const ctl = div('ld-chg-ctls', `<div class="row gap"><label class="ctl grow"><span><b class="ld-tag a">A</b> · reference</span><select class="ld-select" data-chg="a">${opt(cur.a)}</select></label><label class="ctl grow"><span><b class="ld-tag b">B</b> · comparison</span><select class="ld-select" data-chg="b">${opt(cur.b)}</select></label></div>
      <div class="row gap wrap"><label class="ctl ld-thrctl" title="${THRESHOLD_TITLE}"><span>Change threshold (m)</span><input type="number" class="ld-input" data-chg="thr" step="0.01" min="0" value="${this.change.threshold}" /></label><label class="tog sm"><input type="checkbox" data-chg="auto"${this.change.auto ? ' checked' : ''} /><span>Update automatically</span></label><button type="button" class="chip xs" data-chg="sample">Sample</button></div>
      <div class="seg sm ld-chgview"><button type="button" data-view="dz"${this.change.view === 'dz' ? ' class="active"' : ''}>Elevation change</button><button type="button" data-view="slope"${this.change.view === 'slope' ? ' class="active"' : ''}>Slope along the line</button></div>`)
    const sampleNow = () => { const q = this.change.pending; if (q) { this.change.a = q.a; this.change.b = q.b; this.change.pending = null } this._sampleTransect() }
    const pick = (k, v) => { if (this.change.auto) { this.change[k] = v; this.change.pending = null; sampleNow() } else { this.change.pending = { ...cur, [k]: v }; this._renderDock() } }
    ctl.querySelector('[data-chg="a"]').addEventListener('change', (e) => pick('a', e.target.value))
    ctl.querySelector('[data-chg="b"]').addEventListener('change', (e) => pick('b', e.target.value))
    ctl.querySelector('[data-chg="thr"]').addEventListener('change', (e) => { const v = Number(e.target.value); if (v >= 0) { this.change.threshold = v; this._syncHeatControls(); this._renderDock() } })
    ctl.querySelector('[data-chg="auto"]').addEventListener('change', (e) => { this.change.auto = e.target.checked; if (this.change.auto && this.change.pending) sampleNow() })
    ctl.querySelector('[data-chg="sample"]').addEventListener('click', sampleNow)
    ctl.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { this.change.view = b.dataset.view; this._renderDock() }))
    if (P) div('bp-note ld-pending', 'A or B changed: press Sample to update the chart.')
    const C = this._changeStats()
    const tile = (k, v, sub) => `<div class="ld-tile"><span>${k}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`
    if (!C) div('bp-note', this.change.a && this.change.b && (!T.sampled.has(this.change.a) || !T.sampled.has(this.change.b)) ? 'A or B is not sampled yet: press Sample, or turn on Update automatically.' : 'Draw a transect, then the difference B − A is sampled here. Negative values mean B is lower than A.')
    else if (!C.valid) div('bp-note', `${this.label(C.b)} and ${this.label(C.a)} share no positions with data along this transect.`)
    else {
      const caution = C.flat.map(f => `Caution: ${this.short(f.id)} is perfectly flat over ${fmtDist(f.run.length)} (longest stretch from ${fmtDist(f.run.from)}). Flat stretches are usually water surfaces or filled voids, so elevation and slope changes there are not ground movement.`).join(' ')
      if (this.change.view === 'dz') {
        body.appendChild(changeChart({ dist: S.dist, length: S.length, width: W, values: C.diff, threshold: this.change.threshold, labelA: this.short(C.a), labelB: this.short(C.b) }))
        div('ld-tiles', [tile('Mean change', `${signed(C.mean, 3)} m`), tile('Median', `${signed(C.median, 3)} m`), tile('Minimum change', `${signed(C.min, 3)} m`, `at ${fmtDist(C.minAt)}`), tile('Maximum change', `${signed(C.max, 3)} m`, `at ${fmtDist(C.maxAt)}`), tile(`Lowered ≥ ${this.change.threshold} m`, pct(C.loweredPct, 1), 'of valid samples'), tile('Both captures cover', pct(C.coverPct, 1), 'of sample positions')].join(''))
        div('bp-note', `${caution ? `<b>${esc(caution)}</b> ` : ''}${esc(this.label(C.b))} minus ${esc(this.label(C.a))}. ${C.valid}/${C.n} paired samples, spacing ≈ ${C.spacing.toFixed(1)} m. Source grids are nominal 1 m DEMs read at ${CELL_FOR[2000]} m or finer. ${Date.parse(this.byId[C.b].mid) < Date.parse(this.byId[C.a].mid) ? 'Negative = B lower than A (B is the earlier capture).' : 'Negative = B lower than A.'} Threshold is a display filter, not survey uncertainty.`)
      } else {
        body.appendChild(slopeChart({ dist: S.dist, length: S.length, width: W, lines: [{ label: `A · ${this.short(C.a)}`, color: A_COLOR, values: C.slopeA }, { label: `B · ${this.short(C.b)}`, color: B_COLOR, values: C.slopeB }] }))
        div('ld-tiles', [tile(`Mean slope A (${this.short(C.a)})`, `${num(C.meanSlopeA, 2)} % (${num(deg(C.meanSlopeA), 2)}°)`), tile(`Mean slope B (${this.short(C.b)})`, `${num(C.meanSlopeB, 2)} % (${num(deg(C.meanSlopeB), 2)}°)`), tile('Steepest on B', `${num(Math.abs(C.steep), 2)} %`, `at ${fmtDist(C.steepAt)}`), tile('End-to-end grade A → B', `${signed(C.gradeA, 3)} % → ${signed(C.gradeB, 3)} %`, `over ${fmtDist(C.gradeOver)}`), tile('Change in end-to-end grade', `${signed(C.gradeB - C.gradeA, 3)} %`), tile('Largest local change in slope', `${signed(C.jump, 2)} %`, `at ${fmtDist(C.jumpAt)}`)].join(''))
        div('bp-note', `${caution ? `<b>${esc(caution)}</b> ` : ''}Slope is the rise along the line in % over ≈ ${(2 * C.spacing).toFixed(0)} m; the end-to-end grade is the overall fall between the first and last positions both captures cover, the figure that matters for drainage and irrigation layouts.`)
      }
    }
    // Chart 2 (Advanced)
    const c2 = div('adv-only ld-c2')
    c2.innerHTML = `<div class="ld-dh"><h4>Elevation through time</h4><small>one value per capture</small></div><div class="row gap wrap ld-c2ctl"><div class="seg sm"><button type="button" data-stat="mean"${this.chart2.stat === 'mean' ? ' class="active"' : ''}>Mean</button><button type="button" data-stat="median"${this.chart2.stat === 'median' ? ' class="active"' : ''}>Median</button></div><label class="tog sm"><input type="checkbox" data-common${this.chart2.common ? ' checked' : ''} /><span>Common ground only</span></label></div>`
    c2.querySelectorAll('[data-stat]').forEach(b => b.addEventListener('click', () => { this.chart2.stat = b.dataset.stat; this._renderDock() }))
    c2.querySelector('[data-common]').addEventListener('change', (e) => { this.chart2.common = e.target.checked; this._renderDock() })
    const Q = this._chart2Stats()
    if (Q && Q.points.length) {
      c2.appendChild(timeChart({ points: Q.points, fit: Q.fit, width: W }))
      const tiles = document.createElement('div'); tiles.className = 'ld-tiles'
      tiles.innerHTML = [tile('Net elevation change', `${signed(Q.net, 3)} m`), tile('Average change', `${signed(Q.rate, 4)} m/year`), `<div class="ld-tile"><span>Trend</span><b class="ld-badge ${Q.trend === 'Lower elevation' ? 'low' : Q.trend === 'Higher elevation' ? 'high' : ''}">${Q.trend}</b></div>`, tile('Compared', `${esc(Q.first)} → ${esc(Q.last)}`, fin(Q.years) ? `${Q.years.toFixed(1)} years` : ''), tile('Linear fit, all captures', `${signed(Q.fitPerYear, 4)} m/year`, fin(Q.r2) ? `r² ${Q.r2.toFixed(2)}` : ''), tile('Captures used', `${Q.used} of ${Q.total}`, `${Q.excluded.length} excluded`)].join('')
      c2.appendChild(tiles)
      const m = document.createElement('p'); m.className = 'bp-note'
      m.textContent = `Method: ${this.chart2.stat} of the LiDAR elevations sampled every ~${Q.spacing.toFixed(1)} m along the ${fmtLen(Q.length)} transect${Q.common ? ', at the positions every included capture covers' : ', at every position with data'}, one value per capture. Net change = latest minus earliest capture; average change = net change ÷ years between them. Threshold ${this.change.threshold} m is a display filter, not an uncertainty limit. Capture dates use window midpoints.${Q.excluded.length ? ` Excluded for covering under half the transect: ${Q.excluded.map(id => this.label(id)).join(', ')}.` : ''}${Q.commonNote ? ` ${Q.commonNote}` : ''}`
      c2.appendChild(m)
      const row = document.createElement('div'); row.className = 'row gap wrap'; row.innerHTML = '<button type="button" class="chip xs" data-trend-csv>Download trend CSV</button>'
      row.querySelector('[data-trend-csv]').addEventListener('click', () => downloadText(`lidar-trend-${Date.now()}.csv`, ['capture,label,mid,value_m,coverage_pct,excluded', ...Q.points.map(p => `${p.id},"${p.label}",${this.byId[p.id].mid},${fin(p.value) ? p.value.toFixed(3) : ''},${(p.coverage * 100).toFixed(1)},${p.excluded ? 1 : 0}`)].join('\n'), 'text/csv'))
      c2.appendChild(row)
    } else { const p = document.createElement('p'); p.className = 'bp-note'; p.textContent = 'No capture is on the charts.'; c2.appendChild(p) }
    // actions
    const act = div('row gap wrap ld-dock-actions')
    const mk = (label, fn, cls = 'chip xs') => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.addEventListener('click', fn); act.appendChild(b) }
    mk('Zoom to transect', () => { const xs = T.points.map(p => p[0]), ys = T.points.map(p => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2; this.app.cameraTo({ x: cx, y: cy, z: this.app._groundZ(cx, cy), dist: Math.max(1.5, S.length / 1000 * 1.6), az: 160, el: 50 }) })
    mk('Download CSV', () => this.downloadTransectCsv(), 'chip xs adv-only')
    mk('Clear', () => this.clearMeasure())
    this._renderServices()   // the data pane quotes each capture's coverage on the transect
  }
  downloadTransectCsv() {
    const T = this.transect, S = T && T.sample; if (!S) return
    const ids = [...T.sampled].sort((a, b) => Date.parse(this.byId[a].mid) - Date.parse(this.byId[b].mid))
    const lines = [`# OGIA LiDAR transect export ${new Date().toISOString()} · ${fmtLen(S.length)} · ${S.n} positions · elevations m AHD`, `distance_m,x_mga55,y_mga55,lon,lat,${ids.map(id => `${id}_${this.byId[id].label.replace(/\W+/g, '_')}`).join(',')}`]
    for (let i = 0; i < S.n; i++) { const [lon, lat] = this._lonLat(S.x[i], S.y[i]); lines.push(`${S.dist[i].toFixed(2)},${(S.x[i] * 1000 + this.app.model.cx).toFixed(1)},${(S.y[i] * 1000 + this.app.model.cy).toFixed(1)},${lon.toFixed(6)},${lat.toFixed(6)},${ids.map(id => { const v = S.z[id][i]; return v === v ? v.toFixed(3) : '' }).join(',')}`) }
    downloadText(`lidar-transect-${Date.now()}.csv`, lines.join('\n'), 'text/csv')
  }

  // ------------------------------------------------------------------ the dock: a read point
  _renderInspectDock() {
    const I = this.inspect; if (!I) return
    const bp = this._dock(), body = bp.body
    bp._head('Point', MARKER_COLOR, `${I.lat.toFixed(6)}, ${I.lon.toFixed(6)} · WGS84`)
    bp.show('lidar-dock')
    const kv = document.createElement('table'); kv.className = 'kv'
    const n = I.rows ? I.rows.filter(r => fin(r.z)).length : null
    kv.innerHTML = `<tr><td>Point (WGS84)</td><td>${I.lat.toFixed(6)}, ${I.lon.toFixed(6)}</td></tr><tr><td>MGA zone 55</td><td>E ${I.mga[0].toFixed(0)} N ${I.mga[1].toFixed(0)}</td></tr><tr><td>Lot / Plan</td><td>${I.lotplan === undefined ? 'looking up…' : I.lotplan ? esc(I.lotplan) : '·'}</td></tr><tr><td>Captures with data</td><td>${n == null ? 'reading…' : `${n} of ${this.caps.length}`}</td></tr>`
    body.appendChild(kv)
    if (!I.rows) { const p = document.createElement('p'); p.className = 'bp-note'; p.textContent = `Reading ${this.caps.length} captures at ${I.lat.toFixed(5)}, ${I.lon.toFixed(5)}…`; body.appendChild(p) }
    else {
      const t = document.createElement('table'); t.className = 'ld-table'
      t.innerHTML = `<thead><tr><th>Capture</th><th>Elev m</th><th>Δ prev</th><th>Δ first</th><th>Slope %</th></tr></thead><tbody>${I.rows.map(r => {
        const cls = (v) => fin(v) ? (v < -0.005 ? ' class="fall"' : v > 0.005 ? ' class="rise"' : '') : ''
        const slope = fin(r.slope) ? `<span title="${deg(r.slope).toFixed(2)}° · falls towards ${compass(r.aspect)} (${fin(r.aspect) ? r.aspect.toFixed(0) : '·'}°)">${r.slope.toFixed(2)} ${compass(r.aspect)}</span>` : '·'
        return `<tr><td><i style="background:${r.color}"></i>${esc(r.label)}</td><td>${fin(r.z) ? r.z.toFixed(2) : 'no data'}</td><td${cls(r.dPrev)}>${signed(r.dPrev)}</td><td${cls(r.dFirst)}>${signed(r.dFirst)}</td><td>${slope}</td></tr>` }).join('')}</tbody>`
      const wrap = document.createElement('div'); wrap.className = 'ld-tablewrap'; wrap.appendChild(t)   // scrolls sideways on a narrow screen
      body.appendChild(wrap)
      const note = document.createElement('p'); note.className = 'bp-note'
      note.textContent = n === 0 && this.lidar.tiles && this.lidar.tiles.offline ? 'Live LiDAR tiles need an internet connection: no capture could be read here. Try again when the connection is back.' : SLOPE_NOTE
      body.appendChild(note)
    }
    if (I.qaqc) { const q = document.createElement('p'); q.className = 'bp-note ld-qaline'; q.innerHTML = `<b>Inside a LiDAR QA/QC cell:</b> ${esc(I.qaqc.cell.dataset)}. ${esc(I.qaqc.cell.note)}`; body.appendChild(q) }
    const act = document.createElement('div'); act.className = 'row gap wrap ld-dock-actions'
    const mk = (label, fn, cls = 'chip xs') => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.addEventListener('click', fn); act.appendChild(b); return b }
    if (I.rows) mk('Copy as CSV', () => this.copyPointCsv(), 'chip xs adv-only')
    mk('Clear marker', () => { this.clearMarker(); bp.hide() })
    body.appendChild(act)
  }
  copyPointCsv() {
    const I = this.inspect; if (!I || !I.rows) return
    const lines = [`# OGIA LiDAR Explorer point export ${new Date().toISOString()} · WGS84 lat ${I.lat.toFixed(6)} lon ${I.lon.toFixed(6)} · lot/plan ${I.lotplan || ''}`, 'capture,elevation_m,delta_prev_m,delta_first_m,slope_pct,downslope_aspect_deg']
    for (const r of I.rows) lines.push(`"${r.label}",${fin(r.z) ? r.z.toFixed(3) : ''},${fin(r.dPrev) ? r.dPrev.toFixed(3) : ''},${fin(r.dFirst) ? r.dFirst.toFixed(3) : ''},${fin(r.slope) ? r.slope.toFixed(3) : ''},${fin(r.aspect) ? r.aspect.toFixed(1) : ''}`)
    copyText(lines.join('\n'), 'Point copied as CSV')
  }
}
