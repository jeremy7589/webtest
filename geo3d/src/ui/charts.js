// Small dependency-free SVG charts for the narrative cards and the bore panel.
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

/** Predicted drawdown band for one bore. series {years,p5,p50,p95}, trigger metres */
export function drawdownChart({ series, width = 420, height = 190, trigger = 5, today = new Date().getFullYear(), colour = '#ff4d6d' }) {
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart', role: 'img', 'aria-label': 'Predicted drop in water level' })
  const ml = 36, mr = 10, mt = 14, mb = 24, W = width - ml - mr, H = height - mt - mb
  const yrs = series.years, n = yrs.length
  const vals = [...series.p95, ...series.p50].filter(v => v !== null)
  const top = nice(Math.max(trigger * 1.3, ...vals) * 1.05)
  const x = (i) => ml + i / (n - 1) * W, y = (v) => mt + v / top * H   // drawdown grows downward
  const gN = (top / 4) % 1 === 0 ? 4 : 5   // round tick values (50 m → 10, 20, 30…)
  for (let g = 0; g <= gN; g++) { const v = top * g / gN; el('line', { x1: ml, x2: ml + W, y1: y(v), y2: y(v), class: 'grid' }, svg); el('text', { x: ml - 6, y: y(v) + 3, class: 'tick', 'text-anchor': 'end' }, svg).textContent = Math.round(v) + ' m' }
  yrs.forEach((yr, i) => { if (yr % 20 === 0) el('text', { x: x(i), y: height - 6, class: 'tick', 'text-anchor': 'middle' }, svg).textContent = yr })
  // band p5..p95
  let d = '', first = true
  for (let i = 0; i < n; i++) { if (series.p5[i] === null) continue; d += `${first ? 'M' : 'L'}${x(i).toFixed(1)},${y(series.p5[i]).toFixed(1)} `; first = false }
  for (let i = n - 1; i >= 0; i--) { if (series.p95[i] === null) continue; d += `L${x(i).toFixed(1)},${y(series.p95[i]).toFixed(1)} ` }
  if (d) el('path', { d: d + 'Z', fill: colour, opacity: 0.22 }, svg)
  let p = '', f2 = true
  for (let i = 0; i < n; i++) { if (series.p50[i] === null) continue; p += `${f2 ? 'M' : 'L'}${x(i).toFixed(1)},${y(series.p50[i]).toFixed(1)} `; f2 = false }
  if (p) el('path', { d: p, fill: 'none', stroke: colour, 'stroke-width': 2 }, svg)
  // trigger line and today
  el('line', { x1: ml, x2: ml + W, y1: y(trigger), y2: y(trigger), class: 'trigger' }, svg)
  el('text', { x: ml + W, y: y(trigger) - 4, class: 'tick strong', 'text-anchor': 'end' }, svg).textContent = `${trigger} m make good trigger`
  const ti = yrs.indexOf(today); if (ti >= 0) { el('line', { x1: x(ti), x2: x(ti), y1: mt, y2: mt + H, class: 'marker' }, svg); el('text', { x: x(ti) + 4, y: mt + 10, class: 'tick' }, svg).textContent = 'today' }
  return svg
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
  el('text', { x: ml + W, y: y(threshold) - 3, class: 'tick', 'text-anchor': 'end' }, svg).textContent = `±${threshold} m display threshold`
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
  const box = document.createElement('div'); box.className = 'ld-chart'; box.appendChild(svg)
  return box
}

/** Big animated number. */
export function countUp(elm, to, { duration = 1200, format = (v) => Math.round(v).toLocaleString(), suffix = '' } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { elm.textContent = format(to) + suffix; return }
  const t0 = performance.now()
  const tick = () => { const t = Math.min(1, (performance.now() - t0) / duration); const e = 1 - Math.pow(1 - t, 3); elm.textContent = format(to * e) + suffix; if (t < 1) requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
}
