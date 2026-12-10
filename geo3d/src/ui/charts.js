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

/** Big animated number. */
export function countUp(elm, to, { duration = 1200, format = (v) => Math.round(v).toLocaleString(), suffix = '' } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { elm.textContent = format(to) + suffix; return }
  const t0 = performance.now()
  const tick = () => { const t = Math.min(1, (performance.now() - t0) / duration); const e = 1 - Math.pow(1 - t, 3); elm.textContent = format(to * e) + suffix; if (t < 1) requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
}
