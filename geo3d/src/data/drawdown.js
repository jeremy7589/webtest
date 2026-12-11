// Analysis of one bore's predicted drawdown series (the bore search tool's `M` helpers, ported line for line so the
// card, the chart tiles and the copied summary say exactly what OGIA's tool says). A series is the loader's
// { t: Float64Array ms, p5, p50, p95: Float32Array whole metres, n } with the samples in date order.

export const HORIZON_MS = Date.UTC(3000, 0, 1)
export const TRIGGER_M = 5
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY = 86400000

/** "31 May 2018" */
export const fmtDate = (ms) => { const d = new Date(ms); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` }
/** "May 2018" */
export const fmtMY = (ms) => { const d = new Date(ms); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` }
export const yearOf = (ms) => new Date(ms).getUTCFullYear()

/** Interval wording for "the crossing happened between sample i-1 and i" (the owner's intervalText). */
export function intervalText(s, i) {
  if (i <= 0) return `by ${fmtMY(s.t[0])}`
  const a = s.t[i - 1], b = s.t[i], gap = (b - a) / DAY
  if (gap <= 31) return `in ${fmtMY(b)}`
  if (gap <= 92) return `between ${fmtMY(a)} and ${fmtMY(b)}`
  if (gap <= 366) return `during ${yearOf(b)}`
  return `between ${yearOf(a)} and ${yearOf(b)}`
}
function cross(s, key, thr) {
  const arr = s[key]
  for (let i = 0; i < s.n; i++) if (arr[i] >= thr) return { i, date: s.t[i], text: intervalText(s, i), year: yearOf(s.t[i]) }
  return null
}
/** The last sample at or before time t: { p5, p50, p95, t, i } or null (step hold, as the owner's tool reads the table). */
export function stepHold(s, t) {
  let v = null
  for (let i = 0; i < s.n; i++) { if (s.t[i] <= t) v = i; else break }
  return v === null ? null : { i: v, t: s.t[v], p5: s.p5[v], p50: s.p50[v], p95: s.p95[v] }
}

/**
 * Milestones of a series against the trigger: crossings of P95, P50 and P5, the P50 peak (first and last sample holding
 * the maximum, with the owner's plateau wording), recovery below the trigger after the peak, step hold values at the key
 * dates and today. Mirrors the owner's milestones() so the sentences match the published tool.
 */
export function milestones(s, thr = TRIGGER_M, now = Date.now()) {
  const r = { thr, n: s ? s.n : 0, hasData: !!(s && s.n), cross: {}, peak: null, recover: null, maxP95: 0, maxP50: 0, layer: s ? s.layer : null, at: {}, today: null }
  if (!r.hasData) return r
  for (const k of ['p95', 'p50', 'p5']) r.cross[k] = cross(s, k, thr)
  let maxP95 = 0, maxP50 = 0
  for (let i = 0; i < s.n; i++) { if (s.p95[i] > maxP95) maxP95 = s.p95[i]; if (s.p50[i] > maxP50) maxP50 = s.p50[i] }
  r.maxP95 = maxP95; r.maxP50 = maxP50
  let first = -1, last = -1
  for (let i = 0; i < s.n; i++) if (s.p50[i] === maxP50) { if (first < 0) first = i; last = i }
  const atEnd = last === s.n - 1
  let plateau
  if (maxP50 === 0) plateau = ''
  else if (atEnd) plateau = 'and still increasing at the end of the model run'
  else if (first === last || yearOf(s.t[first]) === yearOf(s.t[last])) plateau = `around ${fmtMY(s.t[last])}`
  else plateau = `between ${yearOf(s.t[first])} and ${yearOf(s.t[last])}`
  r.peak = { value: maxP50, i: last, first: s.t[first], last: s.t[last], atEnd, text: plateau, year: yearOf(s.t[last]), p5: s.p5[last], p95: s.p95[last] }
  if (r.cross.p50) {
    let j = -1
    for (let i = last + 1; i < s.n; i++) if (s.p50[i] < thr) { j = i; break }
    r.recover = j < 0 ? { text: 'not within the modelled period', date: null } : { text: intervalText(s, j), date: s.t[j], year: yearOf(s.t[j]), i: j }
  }
  for (const y of [2030, 2040, 2050, 2075, 2100]) r.at[y] = stepHold(s, Date.UTC(y, 0, 1))
  r.today = stepHold(s, now)
  return r
}

/** The one line summary of the chart (the owner's chartSentence); `cat` is the UWIR25_cat string for the carried forward note. */
export function chartSentence(m, cat = '') {
  if (!m || !m.hasData) return ''
  const thr = m.thr
  let txt
  if (m.cross.p50) {
    txt = `OGIA's middle estimate crosses the ${thr} m trigger ${m.cross.p50.text}`
    const bare = (t) => t.replace(/^(in|during|by) /, '').replace(/^between (.+) and (.+)$/, '$1 to $2')
    const early = m.cross.p95 ? ` (possibly as early as ${bare(m.cross.p95.text)}` : ''
    if (early) txt += early + (m.cross.p5 ? `, or as late as ${bare(m.cross.p5.text)})` : '; the smaller-drop runs never reach it)')
    txt += `, reaching its largest drop of about ${m.peak.value} m ${m.peak.text}`
    txt += (m.recover && m.recover.date) ? ', then slowly recovering.' : '.'
  } else if (m.cross.p95) {
    txt = `The middle estimate stays below the ${thr} m trigger, but the larger-drop runs (P95) reach it ${m.cross.p95.text}.`
  } else if (m.maxP50 >= 1) {
    txt = `A small drop of up to about ${m.maxP50} m is predicted (up to ${m.maxP95} m in the larger-drop runs), below the ${thr} m trigger.`
  } else if (m.maxP95 >= 1) {
    txt = `The middle estimate predicts little or no drop at this bore; the larger-drop runs reach up to about ${m.maxP95} m, below the ${thr} m trigger.`
  } else {
    txt = 'The current model predicts little or no drop at this bore.'
  }
  if (/Previous UWIR/i.test(cat || '')) txt += ' It was listed in an earlier report.'
  return txt
}

/** One row per year (the last model step in that year) up to maxYear: [{ year, p5, p50, p95 }]. */
export function yearRows(s, maxYear = 2100) {
  const out = []
  let lastYear = null, last = -1
  for (let i = 0; i < s.n; i++) {
    const y = yearOf(s.t[i]); if (y > maxYear) break
    if (lastYear !== null && y !== lastYear) out.push({ year: lastYear, p5: s.p5[last], p50: s.p50[last], p95: s.p95[last] })
    lastYear = y; last = i
  }
  if (last >= 0) out.push({ year: lastYear, p5: s.p5[last], p50: s.p50[last], p95: s.p95[last] })
  return out
}

/** The owner's CSV: a two line "#" header then Date,P5,P50,P95 for every sample before the year 3000. */
export function csvText(s, rn, cat, vintage) {
  const lines = [`# OGIA UWIR 2025 predicted drawdown timeseries for RN ${rn} (${cat || ''}), data release ${vintage}`, '# Values are whole metres; P5/P50/P95 are percentiles of OGIA model runs', 'Date,P5,P50,P95']
  for (let i = 0; i < s.n; i++) lines.push(`${new Date(s.t[i]).toISOString().slice(0, 10)},${s.p5[i]},${s.p50[i]},${s.p95[i]}`)
  return lines.join('\n')
}
