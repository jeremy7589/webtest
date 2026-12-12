// Small dependency-free SVG charts for the narrative cards and the bore panel.
import { milestones } from '../data/drawdown.js'
const NS = 'http://www.w3.org/2000/svg'
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e }
const fmtK = (v) => v >= 1e6 ? (v / 1e6).toFixed(1) + ' M' : v >= 1000 ? Math.round(v / 1000).toLocaleString() + ' k' : String(Math.round(v))
export const fmtGL = (ml) => ml >= 1e5 ? Math.round(ml / 1000).toLocaleString('en-AU') + ' GL' : ml >= 1e3 ? (ml / 1000).toFixed(1) + ' GL' : Math.round(ml) + ' ML'
export const fmtPct = (v) => (v >= 10 ? Math.round(v) : v.toFixed(1)) + '%'
const nice = (max) => { const p = Math.pow(10, Math.floor(Math.log10(max || 1))); const m = max / p; const s = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10; return s * p }

/** Stacked area (or bars) by year. series: [{name, color, values}], years: [] */
export function stackedAreaChart({ years, series, width = 420, height = 170, unit = '', title = '', bars = false, markYear = null, yMax = null }) {
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart', role: 'img', 'aria-label': title })
  const ml = 44, mr = 10, mt = 18, mb = 26, W = width - ml - mr, H = height - mt - mb
  const n = years.length, totals = years.map((_, i) => series.reduce((s, q) => s + (q.values[i] || 0), 0))
  const top = nice(yMax || Math.max(...totals) * 1.05)
  const x = (i) => ml + (n > 1 ? i / (n - 1) * W : 0), y = (v) => mt + H - v / top * H
  // grid
  for (let g = 0; g <= 4; g++) { const v = top * g / 4; el('line', { x1: ml, x2: ml + W, y1: y(v), y2: y(v), class: 'grid' }, svg); el('text', { x: ml - 6, y: y(v) + 3, class: 'tick', 'text-anchor': 'end' }, svg).textContent = fmtK(v) }
  const step = n > 40 ? 10 : n > 20 ? 5 : n > 10 ? 2 : 1
  years.forEach((yr, i) => { if (yr % step === 0) el('text', { x: x(i), y: height - 8, class: 'tick', 'text-anchor': 'middle' }, svg).textContent = yr })
  // stacks
  const base = new Array(n).fill(0)
  for (const s of series) {
    if (bars) {
      const bw = Math.max(1.5, W / n * 0.7)
      for (let i = 0; i < n; i++) { const v = s.values[i] || 0; if (!v) continue; el('rect', { x: x(i) - bw / 2, y: y(base[i] + v), width: bw, height: y(base[i]) - y(base[i] + v), fill: s.color, opacity: s.opacity ?? 0.95 }, svg); base[i] += v }
    } else {
      let d = ''
      for (let i = 0; i < n; i++) d += `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(base[i] + (s.values[i] || 0)).toFixed(1)} `
      for (let i = n - 1; i >= 0; i--) d += `L${x(i).toFixed(1)},${y(base[i]).toFixed(1)} `
      el('path', { d: d + 'Z', fill: s.color, opacity: s.opacity ?? 0.85 }, svg)
      for (let i = 0; i < n; i++) base[i] += s.values[i] || 0
    }
  }
  if (markYear !== null) { const i = years.indexOf(markYear); if (i >= 0) { const right = i > n * 0.7; el('line', { x1: x(i), x2: x(i), y1: mt, y2: mt + H, class: 'marker' }, svg); el('text', { x: x(i) + (right ? -4 : 4), y: mt + 10, class: 'tick strong', 'text-anchor': right ? 'end' : 'start' }, svg).textContent = markYear } }
  if (unit) el('text', { x: ml, y: 11, class: 'unit' }, svg).textContent = unit
  // key (direct, right-aligned; mono font so 6.3 px per character is a safe width estimate)
  let lx = width - mr
  for (const s of [...series].reverse()) { el('text', { x: lx, y: 11, class: 'key', 'text-anchor': 'end' }, svg).textContent = s.name; lx -= s.name.length * 6.3 + 8; el('rect', { x: lx - 10, y: 3, width: 10, height: 10, rx: 2, fill: s.color }, svg); lx -= 18 }
  return svg
}

/** Horizontal bars: items [{label, value, color}] */
export function barChart({ items, width = 420, unit = '', maxValue = null, format = fmtK, labelWidth = 132 }) {
  const rowH = 22, head = unit ? 16 : 0, height = items.length * rowH + 8 + head
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart', role: 'img', 'aria-label': unit || 'bar chart' })
  const top = maxValue || Math.max(...items.map(i => i.value)) || 1
  const ml = labelWidth, mr = 8, W = width - ml - mr
  if (unit) el('text', { x: ml, y: 11, class: 'unit' }, svg).textContent = unit
  items.forEach((it, i) => {
    const yy = 4 + head + i * rowH, bw = Math.max(1, W * it.value / top), txt = format(it.value)
    el('text', { x: ml - 8, y: yy + 14, class: 'label', 'text-anchor': 'end' }, svg).textContent = it.label
    el('rect', { x: ml, y: yy + 4, width: bw, height: 13, rx: 3, fill: it.color || '#4cc9f0' }, svg)
    // value inside the bar when it fits, otherwise just after it (never past the right edge)
    const tw = txt.length * 6.3 + 10
    if (bw > tw + 6) el('text', { x: ml + bw - 6, y: yy + 14, class: 'value in', 'text-anchor': 'end' }, svg).textContent = txt
    else el('text', { x: Math.min(ml + bw + 6, width - mr - tw), y: yy + 14, class: 'value' }, svg).textContent = txt
  })
  return svg
}

// ---------------------------------------------------------------- predicted drawdown (ui/boreCard.js, chapter 10)
const DD = { fg: '#e6ebf0', fg1: '#9aa6bc', bg: '#0b1120', accent: '#ffd166', danger: '#ff6b6b', font: 'Inter, system-ui, sans-serif' }
const DD_LIGHT = { fg: '#0f172a', fg1: '#475467', bg: '#ffffff', accent: '#0a6fd6', danger: '#dc2626', font: DD.font }   // paper
const YEAR_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500]
/** Years in [t0, t1] on a step that keeps at most maxN ticks (the owner's 1, 2, 5, 10, 20, 50, 100, 200 year grid). */
function yearTicks(t0, t1, maxN) {
  const y0 = new Date(t0).getUTCFullYear(), y1 = new Date(t1).getUTCFullYear()
  const step = YEAR_STEPS.find(s => (y1 - y0) / s <= maxN) || 500
  const out = []
  for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) { const t = Date.UTC(y, 0, 1); if (t >= t0 && t <= t1) out.push({ y, t }) }
  return out
}
/** The time window of a range: "25" today minus 2 years to today plus 25; "2100" 2000 to 2100; "full" 2000 to 3000. */
export function drawdownWindow(range, now = Date.now()) {
  if (range === '25' || range === 25) return [now - 2 * 365.25 * 86400000, now + 25 * 365.25 * 86400000]
  if (range === 'full') return [Date.UTC(2000, 0, 1), Date.UTC(3000, 0, 1)]
  return [Date.UTC(2000, 0, 1), Date.UTC(2100, 0, 1)]
}
/**
 * Predicted drawdown for one bore in the bore search tool's design: inverted Y (0 at the top, max(6, ceil(1.1 x largest
 * P95))), the P5 to P95 band with dashed edge lines, the P50 line, the dashed red 5 m make good trigger, the shaded past,
 * a "Today" line, milestone bullets ("Crosses 5 m", "Largest drop N m") and a hover tooltip. series is the loader's
 * { t, p5, p50, p95, n }; ms the milestones of data/drawdown.js (computed here when absent); range "25" | "2100" | "full";
 * compare [{ rn, series, color }] overlays other bores' P50. Everything is drawn with inline presentation attributes so
 * the svg exports to PNG as it looks on screen. Returns div.ld-chart (svg + .ld-tip); compact is the story card's form.
 */
export function drawdownChart({ series, ms = null, range = '2100', compare = [], width = 600, height = 260, compact = false, trigger = 5, now = Date.now(), theme = 'dark' }) {
  const box = document.createElement('div'); box.className = 'ld-chart dd-chart'
  const C = theme === 'light' ? DD_LIGHT : DD
  if (!series || !series.n) { box.textContent = 'No prediction timeseries.'; return box }
  const s = series, n = s.n
  const m = ms || milestonesOf(s, trigger, now)
  const ml = compact ? 34 : 46, mr = 16, mt = compact ? 12 : 18, mb = compact ? 22 : 28, W = width - ml - mr, H = height - mt - mb
  const [x0, x1] = drawdownWindow(range, now)
  let top = 0
  for (let i = 0; i < n; i++) if (s.t[i] >= x0 && s.t[i] <= x1 && s.p95[i] > top) top = s.p95[i]
  for (const c of compare) if (c.series) for (let i = 0; i < c.series.n; i++) if (c.series.t[i] >= x0 && c.series.t[i] <= x1 && c.series.p50[i] > top) top = c.series.p50[i]
  const yMax = Math.max(6, Math.ceil(1.1 * top))
  const x = (t) => ml + (t - x0) / (x1 - x0) * W, y = (v) => mt + v / yMax * H
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'dd-svg', role: 'img', 'aria-label': 'Predicted drop in water level', 'font-family': C.font, 'data-range': range })
  const clipId = `ddclip${Math.floor(Math.random() * 1e9)}`
  const defs = el('defs', {}, svg); el('rect', { x: ml, y: mt, width: W, height: H }, el('clipPath', { id: clipId }, defs))
  // shaded past (1990 to today) and the grid
  const pa = Math.max(x0, Date.UTC(1990, 0, 1)), pb = Math.min(now, x1)
  if (pb > pa) el('rect', { x: x(pa), y: mt, width: x(pb) - x(pa), height: H, fill: C.fg1, 'fill-opacity': 0.08 }, svg)
  const yStep = YEAR_STEPS.find(st => yMax / st <= 6) || 500
  for (let v = 0; v <= yMax; v += yStep) {
    el('line', { x1: ml, x2: ml + W, y1: y(v), y2: y(v), stroke: '#ffffff', 'stroke-opacity': v === 0 ? 0.25 : 0.08 }, svg)
    el('text', { x: ml - 6, y: y(v) + 3.5, fill: C.fg1, 'font-size': 10.5, 'text-anchor': 'end' }, svg).textContent = String(v)
  }
  for (const tk of yearTicks(x0, x1, compact ? 6 : 9)) {
    el('line', { x1: x(tk.t), x2: x(tk.t), y1: mt, y2: mt + H, stroke: '#ffffff', 'stroke-opacity': 0.06 }, svg)
    el('text', { x: x(tk.t), y: height - 8, fill: C.fg1, 'font-size': 10.5, 'text-anchor': 'middle' }, svg).textContent = String(tk.y)
  }
  el('text', { x: 12, y: mt + H / 2, fill: C.fg1, 'font-size': 10.5, 'text-anchor': 'middle', transform: `rotate(-90 12 ${mt + H / 2})` }, svg).textContent = compact ? 'Drop (m)' : 'Predicted drop in water level (m)'
  // the samples inside the window, with one neighbour each side so the lines run to the edges (clipped)
  let ia = 0, ib = n - 1
  while (ia < n - 1 && s.t[ia + 1] < x0) ia++
  while (ib > 0 && s.t[ib - 1] > x1) ib--
  const g = el('g', { 'clip-path': `url(#${clipId})` }, svg)
  const line = (ser, key, a, b) => { let d = ''; for (let i = a; i <= b; i++) d += `${i === a ? 'M' : 'L'}${x(ser.t[i]).toFixed(1)},${y(ser[key][i]).toFixed(1)} `; return d }
  let band = line(s, 'p5', ia, ib)
  for (let i = ib; i >= ia; i--) band += `L${x(s.t[i]).toFixed(1)},${y(s.p95[i]).toFixed(1)} `
  el('path', { d: band + 'Z', fill: C.accent, 'fill-opacity': 0.18 }, g)
  el('path', { d: line(s, 'p5', ia, ib), fill: 'none', stroke: C.accent, 'stroke-opacity': 0.6, 'stroke-width': 1, 'stroke-dasharray': '4 3' }, g)
  el('path', { d: line(s, 'p95', ia, ib), fill: 'none', stroke: C.accent, 'stroke-opacity': 0.6, 'stroke-width': 1, 'stroke-dasharray': '4 3' }, g)
  for (const c of compare) {
    if (!c.series || !c.series.n) continue
    let ca = 0, cb = c.series.n - 1
    while (ca < cb && c.series.t[ca + 1] < x0) ca++
    while (cb > 0 && c.series.t[cb - 1] > x1) cb--
    el('path', { d: line(c.series, 'p50', ca, cb), fill: 'none', stroke: c.color, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }, g)
  }
  el('path', { d: line(s, 'p50', ia, ib), fill: 'none', stroke: C.fg, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, g)
  // the trigger, Today and the milestones
  if (trigger <= yMax) {
    el('line', { x1: ml, x2: ml + W, y1: y(trigger), y2: y(trigger), stroke: C.danger, 'stroke-width': 1.5, 'stroke-dasharray': '6 4', 'stroke-opacity': 0.95 }, svg)
    // the label sits at the right end of the line: the crossing milestone usually lands at the left
    el('text', { x: ml + W - 4, y: y(trigger) - 4, fill: C.danger, 'font-size': 10, 'text-anchor': 'end', 'paint-order': 'stroke', stroke: C.bg, 'stroke-width': 3, 'stroke-linejoin': 'round' }, svg).textContent = `${trigger} m make good trigger`
  }
  if (now >= x0 && now <= x1) {
    el('line', { x1: x(now), x2: x(now), y1: mt, y2: mt + H, stroke: C.fg1, 'stroke-dasharray': '2 3' }, svg)
    el('text', { x: x(now) - 4, y: mt + H - 4, fill: C.fg1, 'font-size': 11, transform: `rotate(-90 ${x(now) - 4} ${mt + H - 4})` }, svg).textContent = 'Today'
  }
  const marks = []
  if (m.cross.p50) marks.push({ t: m.cross.p50.date, v: s.p50[m.cross.p50.i], label: `Crosses ${trigger} m` })
  if (m.peak && m.peak.value > 0) marks.push({ t: m.peak.last, v: m.peak.value, label: `Largest drop ${m.peak.value} m` })
  let lastX = -Infinity
  for (const mk of marks) {
    if (mk.t < x0 || mk.t > x1) continue
    const cx = x(mk.t), cy = y(mk.v), below = cx - lastX < 90 || cy - 9 < mt + 9   // close to the last label or the top edge: the label goes under its point
    el('circle', { cx, cy, r: 5, fill: C.bg, stroke: C.fg, 'stroke-width': 2 }, svg)
    // a halo in the chart's background keeps the label legible over the band (inline, so the PNG export keeps it)
    el('text', { x: Math.min(Math.max(cx, ml + 40), ml + W - 40), y: below ? cy + 17 : cy - 9, fill: C.fg, 'font-size': 11, 'text-anchor': 'middle', 'paint-order': 'stroke', stroke: C.bg, 'stroke-width': 3, 'stroke-linejoin': 'round' }, svg).textContent = mk.label
    lastX = cx
  }
  box.appendChild(svg)
  // hover: snap to the nearest sample in the window, the owner's tooltip rows
  const tip = document.createElement('div'); tip.className = 'ld-tip'; tip.hidden = true; box.appendChild(tip)
  const cursor = el('line', { x1: 0, x2: 0, y1: mt, y2: mt + H, stroke: C.fg1, 'stroke-dasharray': '3 3', visibility: 'hidden', 'pointer-events': 'none' }, svg)
  const nearest = (clientX) => {
    const r = svg.getBoundingClientRect(), px = (clientX - r.left) / r.width * width
    const target = x0 + Math.max(0, Math.min(1, (px - ml) / W)) * (x1 - x0)
    let best = -1, bd = Infinity
    for (let i = ia; i <= ib; i++) { if (s.t[i] < x0 || s.t[i] > x1) continue; const d = Math.abs(s.t[i] - target); if (d < bd) { bd = d; best = i } }
    return best
  }
  svg.addEventListener('pointermove', (e) => {
    const i = nearest(e.clientX); if (i < 0) return
    cursor.setAttribute('x1', x(s.t[i])); cursor.setAttribute('x2', x(s.t[i])); cursor.setAttribute('visibility', 'visible')
    const d = new Date(s.t[i]), MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    let html = `<div class="ld-tip-h"><b>${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}</b></div><div>Larger drop (P95) <b>${s.p95[i]} m</b></div><div>Most likely (P50) <b>${s.p50[i]} m</b></div><div>Smaller drop (P5) <b>${s.p5[i]} m</b></div>`
    for (const c of compare) if (c.series) { let j = 0, jd = Infinity; for (let k = 0; k < c.series.n; k++) { const dd = Math.abs(c.series.t[k] - s.t[i]); if (dd < jd) { jd = dd; j = k } } html += `<div><i style="background:${c.color}"></i>RN ${c.rn} (P50) <b>${c.series.p50[j]} m</b></div>` }
    if (s.p50[i] >= trigger) html += `<div>Above the ${trigger} m make good trigger</div>`
    tip.innerHTML = html; tip.hidden = false
    const r = box.getBoundingClientRect(), left = e.clientX - r.left
    tip.style.left = `${Math.min(Math.max(0, left + 12), Math.max(0, r.width - tip.offsetWidth - 2))}px`
  })
  svg.addEventListener('pointerleave', () => { tip.hidden = true; cursor.setAttribute('visibility', 'hidden') })
  return box
}
const milestonesOf = (s, trigger, now) => milestones(s, trigger, now)
/** Rasterise an svg (viewBox based, inline presentation) to a PNG Blob on a dark background, at least minWidth wide. */
export function svgToPng(svg, { background = DD.bg, minWidth = 900, minHeight = 320, scale = 2 } = {}) {
  return new Promise((resolve, reject) => {
    const vb = svg.viewBox.baseVal, w = Math.max(minWidth, vb.width * scale), h = Math.max(minHeight, vb.height * (w / vb.width))
    const clone = svg.cloneNode(true); clone.setAttribute('xmlns', NS); clone.setAttribute('width', w); clone.setAttribute('height', h)
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = w; c.height = h
      const ctx = c.getContext('2d'); ctx.fillStyle = background; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h)
      c.toBlob((b) => b ? resolve(b) : reject(new Error('toBlob failed')), 'image/png')
    }
    img.onerror = () => reject(new Error('svg image failed'))
    img.src = url
  })
}

// ---------------------------------------------------------------- LiDAR charts (ui/lidarPanel.js)
const fin = (v) => Number.isFinite(v)
const fmtM = (v, d = 2) => fin(v) ? (v < 0 ? '−' : '') + Math.abs(v).toFixed(d) : ''
const fmtDistM = (m) => fin(m) ? (m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.round(m) + ' m') : ''
/** Vertical range with a little air, rounded to tidy ticks; never collapses to zero height. */
function yRange(vals, pad = 0.08, symmetric = false) {
  let lo = Infinity, hi = -Infinity
  for (const v of vals) if (fin(v)) { if (v < lo) lo = v; if (v > hi) hi = v }
  if (!fin(lo)) { lo = 0; hi = 1 }
  if (symmetric) { const m = Math.max(Math.abs(lo), Math.abs(hi), 1e-3); lo = -m; hi = m }
  if (hi - lo < 1e-6) { lo -= 0.5; hi += 0.5 }
  const span = hi - lo; lo -= span * pad; hi += span * pad
  return [lo, hi]
}
/** Tick step for a range: about `n` ticks on 1, 2, 2.5, 5 x 10^k. */
function tickStep(lo, hi, n = 5) {
  const raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(raw || 1))), m = raw / p
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p
}
function yTicks(svg, lo, hi, y, ml, W, unit, decimals) {
  const step = tickStep(lo, hi), start = Math.ceil(lo / step) * step
  for (let v = start; v <= hi + 1e-9; v += step) {
    const yy = y(v); el('line', { x1: ml, x2: ml + W, y1: yy, y2: yy, class: Math.abs(v) < 1e-9 ? 'grid zero' : 'grid' }, svg)
    el('text', { x: ml - 6, y: yy + 3, class: 'tick', 'text-anchor': 'end' }, svg).textContent = fmtM(v, decimals ?? (step < 1 ? (step < 0.1 ? 2 : 1) : 0))
  }
  if (unit) el('text', { x: 4, y: 11, class: 'unit' }, svg).textContent = unit
}
function xTicksDist(svg, length, x, height, mt, H) {
  const step = tickStep(0, length, 6)
  for (let d = 0; d <= length + 1e-6; d += step) { el('line', { x1: x(d), x2: x(d), y1: mt + H, y2: mt + H + 4, class: 'grid' }, svg); el('text', { x: x(d), y: height - 6, class: 'tick', 'text-anchor': 'middle' }, svg).textContent = step >= 1000 ? `${(d / 1000).toFixed(d % 1000 ? 1 : 0)} km` : `${Math.round(d)} m` }
}
/** A polyline through finite values only (gaps where data is missing). */
function pathOf(xs, ys, n, x, y) {
  let d = '', pen = false
  for (let i = 0; i < n; i++) { const v = ys[i]; if (!fin(v)) { pen = false; continue } d += `${pen ? 'L' : 'M'}${x(xs[i]).toFixed(1)},${y(v).toFixed(1)} `; pen = true }
  return d
}
/** Wrap an svg in a chart box with one hover tooltip and a vertical cursor; `probe(i)` returns the tooltip rows for sample i. */
function hoverable(svg, { n, xs, x, mt, H, ml, W, probe, onHover }) {
  const box = document.createElement('div'); box.className = 'ld-chart'
  box.appendChild(svg)
  const tip = document.createElement('div'); tip.className = 'ld-tip'; tip.hidden = true; box.appendChild(tip)
  const cursor = el('line', { x1: 0, x2: 0, y1: mt, y2: mt + H, class: 'cursor' }, svg); cursor.setAttribute('visibility', 'hidden')
  const vb = svg.viewBox.baseVal
  const nearest = (clientX) => {
    const r = svg.getBoundingClientRect(); const px = (clientX - r.left) / r.width * vb.width
    const t = Math.max(0, Math.min(1, (px - ml) / W)), target = xs[0] + (xs[n - 1] - xs[0]) * t
    let best = 0, bd = Infinity; for (let i = 0; i < n; i++) { const d = Math.abs(xs[i] - target); if (d < bd) { bd = d; best = i } }
    return best
  }
  svg.addEventListener('pointermove', (e) => {
    const i = nearest(e.clientX); const rows = probe(i); if (!rows) { tip.hidden = true; cursor.setAttribute('visibility', 'hidden'); return }
    cursor.setAttribute('x1', x(xs[i])); cursor.setAttribute('x2', x(xs[i])); cursor.setAttribute('visibility', 'visible')
    tip.innerHTML = rows; tip.hidden = false
    const r = box.getBoundingClientRect(); const left = e.clientX - r.left; tip.style.left = `${Math.min(Math.max(0, left + 12), Math.max(0, r.width - tip.offsetWidth - 2))}px`
    if (onHover) onHover(i)
  })
  svg.addEventListener('pointerleave', () => { tip.hidden = true; cursor.setAttribute('visibility', 'hidden'); if (onHover) onHover(null) })
  return box
}

/**
 * The water explorer's trend line (D14.4): one value per year (years with volume only), straight segments, a soft fill
 * under the line, small points, y from zero titled "Volume (ML)", hover "N ML". Drawn on paper (a light card) as the
 * explorer draws it, so its own line colours read. Returns div.ld-chart (svg + tooltip).
 */
export function trendChart({ years, values, color = '#0b3c5d', fill = 'rgba(11,60,93,0.08)', width = 380, height = 250, yTitle = 'Volume (ML)' }) {
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart paper trend', role: 'img', 'aria-label': yTitle })
  const ml = 56, mr = 12, mt = 12, mb = 30, W = width - ml - mr, H = height - mt - mb, n = years.length
  const top = nice(Math.max(1, ...values) * 1.05)
  const x = (i) => ml + (n > 1 ? i / (n - 1) * W : W / 2), y = (v) => mt + H - v / top * H
  for (let g = 0; g <= 5; g++) { const v = top * g / 5; el('line', { x1: ml, x2: ml + W, y1: y(v), y2: y(v), class: 'pgrid' }, svg); el('text', { x: ml - 8, y: y(v) + 3.5, class: 'ptick', 'text-anchor': 'end' }, svg).textContent = v.toLocaleString('en-AU', { maximumFractionDigits: 0 }) }
  el('text', { x: 12, y: mt + H / 2, class: 'ptitle', 'text-anchor': 'middle', transform: `rotate(-90 12 ${mt + H / 2})` }, svg).textContent = yTitle
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(W / 40))))
  years.forEach((yr, i) => { if (i % every === 0) el('text', { x: x(i), y: height - 10, class: 'ptick', 'text-anchor': 'middle' }, svg).textContent = yr })
  if (n) {
    let d = ''; for (let i = 0; i < n; i++) d += `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(values[i]).toFixed(1)} `
    el('path', { d: `${d}L${x(n - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`, fill }, svg)
    el('path', { d, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg)
    for (let i = 0; i < n; i++) el('circle', { cx: x(i), cy: y(values[i]), r: 2, fill: color }, svg)
  }
  const xs = years.map((_, i) => i)
  return hoverable(svg, { n, xs, x, mt, H, ml, W, probe: (i) => `<div class="ld-tip-h">${years[i]}</div><div>Volume/Year (ML) <b>${values[i].toLocaleString('en-AU', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} ML</b></div>` })
}

/**
 * Chart 1: one elevation profile per capture along a transect. lines: [{ id, label, short, color, z: Float32Array }],
 * dist: metres along (shared), length metres. Returns a div.ld-chart (svg + tooltip with distance and elevation per line).
 */
export function profileChart({ dist, length, lines, width = 560, height = 230, onHover }) {
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart ld-svg', role: 'img', 'aria-label': 'Elevation along the transect' })
  const ml = 46, mr = 10, mt = 16, mb = 26, W = width - ml - mr, H = height - mt - mb, n = dist.length
  const all = []; for (const L of lines) for (let i = 0; i < n; i++) all.push(L.z[i])
  const [lo, hi] = yRange(all)
  const x = (d) => ml + (length > 0 ? d / length : 0) * W, y = (v) => mt + H - (v - lo) / (hi - lo) * H
  yTicks(svg, lo, hi, y, ml, W, 'm AHD'); xTicksDist(svg, length, x, height, mt, H)
  for (const L of lines) { const d = pathOf(dist, L.z, n, x, y); if (d) el('path', { d, fill: 'none', stroke: L.color, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }, svg) }
  const probe = (i) => {
    const rows = lines.map(L => fin(L.z[i]) ? `<div><i style="background:${L.color}"></i>${L.short} <b>${L.z[i].toFixed(2)} m</b></div>` : '').join('')
    return `<div class="ld-tip-h">${fmtDistM(dist[i])}</div>${rows || '<div>no data</div>'}`
  }
  return hoverable(svg, { n, xs: dist, x, mt, H, ml, W, probe, onHover })
}

/**
 * The B − A change chart: values (metres, NaN where a capture has no data) along dist; the threshold band is dashed,
 * lowering fills red-brown rgba(170,60,39,.22) below zero and rise teal rgba(39,92,109,.22) above, line #023A57.
 */
export function changeChart({ dist, length, values, threshold = 0.05, width = 560, height = 210, labelA = 'A', labelB = 'B' }) {
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart ld-svg', role: 'img', 'aria-label': `Elevation change, ${labelB} minus ${labelA}` })
  const ml = 46, mr = 10, mt = 16, mb = 26, W = width - ml - mr, H = height - mt - mb, n = dist.length
  const [lo, hi] = yRange([...values, threshold * 1.5, -threshold * 1.5], 0.1, true)
  const x = (d) => ml + (length > 0 ? d / length : 0) * W, y = (v) => mt + H - (v - lo) / (hi - lo) * H
  yTicks(svg, lo, hi, y, ml, W, 'm', 2); xTicksDist(svg, length, x, height, mt, H)
  // fills: runs of finite values, split at zero by clipping above and below the axis
  const y0 = y(0)
  const area = (sign) => {
    let d = '', run = []
    const flush = () => { if (run.length < 2) { run = []; return } d += `M${x(dist[run[0]]).toFixed(1)},${y0.toFixed(1)} `; for (const i of run) d += `L${x(dist[i]).toFixed(1)},${y(values[i]).toFixed(1)} `; d += `L${x(dist[run[run.length - 1]]).toFixed(1)},${y0.toFixed(1)} Z `; run = [] }
    for (let i = 0; i < n; i++) { if (fin(values[i])) run.push(i); else flush() } flush()
    const clipId = `ldclip-${sign > 0 ? 'up' : 'dn'}-${Math.random().toString(36).slice(2, 7)}`
    const clip = el('clipPath', { id: clipId }, svg); el('rect', { x: ml, y: sign > 0 ? mt : y0, width: W, height: sign > 0 ? Math.max(0, y0 - mt) : Math.max(0, mt + H - y0) }, clip)
    if (d) el('path', { d, fill: sign > 0 ? 'rgba(39,92,109,.45)' : 'rgba(170,60,39,.45)', 'clip-path': `url(#${clipId})` }, svg)
  }
  area(1); area(-1)
  for (const t of [threshold, -threshold]) { if (t > lo && t < hi) el('line', { x1: ml, x2: ml + W, y1: y(t), y2: y(t), class: 'trigger thin' }, svg) }
  el('line', { x1: ml, x2: ml + W, y1: y0, y2: y0, class: 'grid zero' }, svg)
  const d = pathOf(dist, values, n, x, y); if (d) el('path', { d, fill: 'none', stroke: '#4cc9f0', 'stroke-width': 1.5 }, svg)
  el('text', { x: ml + W, y: y(threshold) - 3, class: 'tick halo', 'text-anchor': 'end' }, svg).textContent = `±${threshold} m display threshold`
  const probe = (i) => `<div class="ld-tip-h">${fmtDistM(dist[i])}</div><div>${labelB} − ${labelA} <b>${fin(values[i]) ? fmtM(values[i], 3) + ' m' : 'no data'}</b></div>`
  return hoverable(svg, { n, xs: dist, x, mt, H, ml, W, probe })
}

/** Slope along the line for two captures, in % rise. lines: [{ label, color, values }] with NaN gaps. */
export function slopeChart({ dist, length, lines, width = 560, height = 210 }) {
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart ld-svg', role: 'img', 'aria-label': 'Slope along the transect' })
  const ml = 46, mr = 10, mt = 16, mb = 26, W = width - ml - mr, H = height - mt - mb, n = dist.length
  const all = []; for (const L of lines) for (let i = 0; i < n; i++) all.push(L.values[i])
  const [lo, hi] = yRange(all, 0.1, true)
  const x = (d) => ml + (length > 0 ? d / length : 0) * W, y = (v) => mt + H - (v - lo) / (hi - lo) * H
  yTicks(svg, lo, hi, y, ml, W, '% rise'); xTicksDist(svg, length, x, height, mt, H)
  el('line', { x1: ml, x2: ml + W, y1: y(0), y2: y(0), class: 'grid zero' }, svg)
  for (const L of lines) { const d = pathOf(dist, L.values, n, x, y); if (d) el('path', { d, fill: 'none', stroke: L.color, 'stroke-width': 1.4 }, svg) }
  const probe = (i) => `<div class="ld-tip-h">${fmtDistM(dist[i])}</div>${lines.map(L => `<div><i style="background:${L.color}"></i>${L.label} <b>${fin(L.values[i]) ? fmtM(L.values[i], 2) + ' %' : 'no data'}</b></div>`).join('')}`
  return hoverable(svg, { n, xs: dist, x, mt, H, ml, W, probe })
}

/**
 * Chart 2: one value per capture against its window midpoint, with a dashed least squares line.
 * points: [{ id, label, short, color, t (ms), value, excluded }], fit: { slope (m per ms), intercept, t0 } or null.
 */
export function timeChart({ points, fit = null, width = 560, height = 210, unit = 'm AHD' }) {
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart ld-svg', role: 'img', 'aria-label': 'Elevation through time' })
  const ml = 46, mr = 14, mt = 16, mb = 26, W = width - ml - mr, H = height - mt - mb
  const used = points.filter(p => !p.excluded && fin(p.value))
  const ts = points.map(p => p.t), t0 = Math.min(...ts), t1 = Math.max(...ts), span = Math.max(t1 - t0, 365.25 * 86400000)
  const padT = span * 0.06
  const [lo, hi] = yRange(used.map(p => p.value), 0.15)
  const x = (t) => ml + (t - (t0 - padT)) / (span + 2 * padT) * W, y = (v) => mt + H - (v - lo) / (hi - lo) * H
  yTicks(svg, lo, hi, y, ml, W, unit)
  const yA = new Date(t0).getUTCFullYear(), yB = new Date(t1).getUTCFullYear()
  for (let yr = yA; yr <= yB + 1; yr++) { const t = Date.UTC(yr, 0, 1); if (t < t0 - padT || t > t1 + padT) continue; el('line', { x1: x(t), x2: x(t), y1: mt + H, y2: mt + H + 4, class: 'grid' }, svg); el('text', { x: x(t), y: height - 6, class: 'tick', 'text-anchor': 'middle' }, svg).textContent = yr }
  if (fit && used.length >= 2) { const ta = t0 - padT * 0.5, tb = t1 + padT * 0.5; el('line', { x1: x(ta), x2: x(tb), y1: y(fit.intercept + fit.slope * (ta - fit.t0)), y2: y(fit.intercept + fit.slope * (tb - fit.t0)), class: 'marker' }, svg) }
  const sorted = [...used].sort((a, b) => a.t - b.t)
  if (sorted.length >= 2) el('path', { d: sorted.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.value).toFixed(1)}`).join(' '), fill: 'none', stroke: 'rgba(255,255,255,0.35)', 'stroke-width': 1 }, svg)
  for (const p of points) {
    if (!fin(p.value)) continue
    const c = el('circle', { cx: x(p.t), cy: y(p.value), r: p.excluded ? 3.5 : 5, fill: p.excluded ? 'none' : p.color, stroke: p.color, 'stroke-width': 1.5, opacity: p.excluded ? 0.5 : 1 }, svg)
    el('title', {}, c).textContent = `${p.label} · ${p.value.toFixed(2)} ${unit}${p.excluded ? ' · excluded' : ''}`
  }
  // hover: the nearest capture in time, its date and value, and the change since the first and the previous capture
  const all = points.filter(p => fin(p.value)).sort((a, b) => a.t - b.t)
  if (!all.length) { const box = document.createElement('div'); box.className = 'ld-chart'; box.appendChild(svg); return box }
  const when = (t) => new Date(t).toLocaleDateString('en-AU', { month: 'short', year: 'numeric', timeZone: 'UTC' })
  const probe = (i) => {
    const p = all[i], first = all[0], prev = i > 0 ? all[i - 1] : null
    return `<div class="ld-tip-h">${p.label} · ${when(p.t)}${p.excluded ? ' · excluded' : ''}</div><div>Elevation <b>${p.value.toFixed(2)} ${unit}</b></div>${i > 0 ? `<div>Since first (${when(first.t)}) <b>${fmtM(p.value - first.value, 3)} m</b></div>` : ''}${prev ? `<div>Since previous (${when(prev.t)}) <b>${fmtM(p.value - prev.value, 3)} m</b></div>` : ''}`
  }
  return hoverable(svg, { n: all.length, xs: all.map(p => p.t), x, mt, H, ml, W, probe })
}

/** Big animated number. */
export function countUp(elm, to, { duration = 1200, format = (v) => Math.round(v).toLocaleString(), suffix = '' } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { elm.textContent = format(to) + suffix; return }
  const t0 = performance.now()
  const tick = () => { const t = Math.min(1, (performance.now() - t0) / duration); const e = 1 - Math.pow(1 - t, 3); elm.textContent = format(to * e) + suffix; if (t < 1) requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
}
