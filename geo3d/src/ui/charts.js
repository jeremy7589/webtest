// Small dependency-free SVG charts for the narrative cards and the bore panel.
const NS = 'http://www.w3.org/2000/svg'
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e }
const fmtK = (v) => v >= 1e6 ? (v / 1e6).toFixed(1) + ' M' : v >= 1000 ? Math.round(v / 1000).toLocaleString() + ' k' : String(Math.round(v))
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
  if (markYear !== null) { const i = years.indexOf(markYear); if (i >= 0) { el('line', { x1: x(i), x2: x(i), y1: mt, y2: mt + H, class: 'marker' }, svg); el('text', { x: x(i) + 4, y: mt + 10, class: 'tick strong' }, svg).textContent = markYear } }
  if (unit) el('text', { x: ml, y: 11, class: 'unit' }, svg).textContent = unit
  // legend
  let lx = width - mr
  for (const s of [...series].reverse()) { const t = el('text', { x: lx, y: 11, class: 'legend', 'text-anchor': 'end' }, svg); t.textContent = s.name; lx -= t.getComputedTextLength ? 0 : 0; lx -= s.name.length * 6.2 + 22; el('rect', { x: lx + 4, y: 3, width: 10, height: 10, rx: 2, fill: s.color }, svg) }
  return svg
}

/** Horizontal bars: items [{label, value, color}] */
export function barChart({ items, width = 420, unit = '', maxValue = null, format = fmtK }) {
  const rowH = 22, height = items.length * rowH + 8
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart' })
  const top = maxValue || Math.max(...items.map(i => i.value)) || 1
  const ml = 132, W = width - ml - 60
  items.forEach((it, i) => {
    const yy = 4 + i * rowH
    el('text', { x: ml - 8, y: yy + 14, class: 'label', 'text-anchor': 'end' }, svg).textContent = it.label
    el('rect', { x: ml, y: yy + 4, width: Math.max(1, W * it.value / top), height: 13, rx: 3, fill: it.color || '#4cc9f0' }, svg)
    el('text', { x: ml + Math.max(1, W * it.value / top) + 6, y: yy + 14, class: 'value' }, svg).textContent = format(it.value) + (unit ? ' ' + unit : '')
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
  for (let g = 0; g <= 4; g++) { const v = top * g / 4; el('line', { x1: ml, x2: ml + W, y1: y(v), y2: y(v), class: 'grid' }, svg); el('text', { x: ml - 6, y: y(v) + 3, class: 'tick', 'text-anchor': 'end' }, svg).textContent = Math.round(v) + ' m' }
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
