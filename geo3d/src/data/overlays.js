// Loader for the OGIA overlay snapshots packed by scripts/pack_overlays.py and pack_borets.py.
// overlays.json: polygons, lines, towns, chart aggregates, lookups (scene km relative to the model centre); pack v3
//   adds `contours` (24 IAA and LAA impact area outlines by formation: { formation, code, full, cat, color, lines }, each
//   line a flat [x, y, x, y, ...] array in scene km), agg.regCountsByCat, agg.regPresets and the lookups regCats,
//   reviewComments, secondaryFormations, aquiferComments, rules, contourOrder, contourColors
// points.bin.gz: CSG wells, water-use bores and the bore register as typed arrays (pack version 2 adds the
//   production interval, installed depth, names, timeline start year and target layer of the wells, per year
//   water use 1995..2024 and the geological model layer of every water bore; version 3 adds the register's trigger
//   dates, assessment flags, review and aquifer comments, secondary formations and assessment rule)
// borets.bin.gz: predicted drawdown (P5/P50/P95) per affected bore, annual step-hold
import { fetchWithProgress, parseGeo3 } from './geo3.js'

/** Decode a packed year x 12 + month date: null for none (0), { year, month, far } with far = true for the 65535 "beyond 2998" code. */
export function ymDate(v) {
  if (!v) return null
  if (v === 65535) return { year: Infinity, month: 0, far: true }
  const m = v % 12 || 12
  return { year: (v - m) / 12, month: m, far: false }
}

/** Decode a newline joined UTF-8 string array lazily: the split happens once, on the first lookup. */
function lazyStrings(entry) {
  let list = null
  return (i) => {
    if (!list) list = entry ? new TextDecoder().decode(entry.data).split('\n') : []
    return list[i] || ''
  }
}

export async function loadOverlays(base, onProgress) {
  const [ovRes, pts] = await Promise.all([
    fetch(`${base}/overlays/overlays.json`).then(r => { if (!r.ok) throw new Error('overlays.json ' + r.status); return r.json() }),
    fetchWithProgress(`${base}/overlays/points.bin.gz`, onProgress),
  ])
  const { header, arrays } = parseGeo3(pts)
  const A = (n) => arrays[n] ? arrays[n].data : null
  const wuYear0 = header.wuYears ? header.wuYears[0] : 1995
  const points = {
    version: header.version || 1,
    counts: header.counts,
    csg: {
      x: A('csg_x'), y: A('csg_y'), op: A('csg_op'), basin: A('csg_basin'), form: A('csg_form'), planned: A('csg_planned'), conv: A('csg_conv'), first: A('csg_first'), last: A('csg_last'), sum: A('csg_sum'), depth: A('csg_depth'), vol: A('csg_vol'), nyears: arrays.csg_vol.meta.shape[1],
      year0: header.csgYears ? header.csgYears[0] : 1995,
      // v2: production interval (m below ground, 0 unknown), installed depth (m), timeline start year
      // (existing: first production, 0 unknown; planned: tenure commencement, at least 2026, 2030 outside a tenure),
      // geological model layer k of the target formation (255 unknown)
      inlet0: A('csg_inlet0'), inlet1: A('csg_inlet1'), installed: A('csg_installed'), start: A('csg_start'), target: A('csg_target'),
      // v3.1: OGIA's Current_rate (mean of 2022 to 2024, ML per year) exact, NaN where the service has none; null in an older pack
      cur: A('csg_cur'),
      /** Well name (BORE_NAME) for point i, decoded on first use. */
      name: lazyStrings(arrays.csg_names),
      /** Tenure holder bore id where it differs from the name, else ''. */
      hid: lazyStrings(arrays.csg_hid),
    },
    wu: {
      x: A('wu_x'), y: A('wu_y'), rn: A('wu_rn'), form: A('wu_form'), status: A('wu_status'), ml: A('wu_ml'), rate: A('wu_rate'), y0: A('wu_y0'), y1: A('wu_y1'),
      // v2: ML x10 per year (row i, column year - year0), any pumping stored as at least 1; model layer k and sub interval
      vol: A('wu_vol'), nyears: arrays.wu_vol ? arrays.wu_vol.meta.shape[1] : 0, year0: wuYear0, k: A('wu_k'), sub: A('wu_sub'),
    },
    reg: {
      x: A('reg_x'), y: A('reg_y'), rn: A('reg_rn'), cat: A('reg_cat'), impact: A('reg_impact'), mga: A('reg_mga'), purpose: A('reg_purpose'), status: A('reg_status'), form: A('reg_form'), conf: A('reg_conf'), u21: A('reg_u21'), iaa: A('reg_iaa'), laa: A('reg_laa'), drilled: A('reg_drilled'),
      // v2: geological model layer k of the dominant formation (255 unknown) and sub interval code
      k: A('reg_k'), sub: A('reg_sub'),
      // v3: trigger dates as year x 12 + month (0 none, 65535 beyond 2998; see ymDate), assessment flags (1 = yes),
      // dictionary coded texts (0 = none) into lookups.reviewComments, secondaryFormations, aquiferComments and rules
      iaaDate: A('reg_iaa_date'), laaDate: A('reg_laa_date'), baseline: A('reg_baseline'), boreAssess: A('reg_boreassess'),
      review: A('reg_review'), secondary: A('reg_secondary'), comment: A('reg_comment'), rule: A('reg_rule'),
    },
  }
  // a v2 pack has no contours or v3 lookups: the UI tests for them, so give them empty shapes
  const lookups = { regCats: ovRes.lookups ? ovRes.lookups.cat : [], reviewComments: [''], secondaryFormations: [''], aquiferComments: [''], rules: ['None'], contourOrder: [], contourColors: {}, ...(ovRes.lookups || {}) }
  return { ...ovRes, lookups, contours: ovRes.contours || [], points }
}

/**
 * Predicted drawdown per affected bore. Pack v2 keeps every model sample (555 shared dates, 1995-01-31 to 2999-12-31,
 * whole metres); a v1 pack (annual step hold, metres x10) is read as year end samples so an older data folder still works.
 */
export async function loadBoreSeries(base) {
  const gz = await fetchWithProgress(`${base}/overlays/borets.bin.gz`)
  const { header, arrays } = parseGeo3(gz)
  const n = header.count, rn = arrays.rn.data, index = new Map()
  for (let i = 0; i < n; i++) index.set(rn[i], i)
  const get = (name) => arrays[name].data
  const v2 = header.version === 2
  const ns = v2 ? header.samples : header.year1 - header.year0 + 1
  // shared sample times in ms since the epoch (a v1 year y reads as 31 December of y)
  const t = new Float64Array(ns)
  for (let j = 0; j < ns; j++) t[j] = v2 ? get('days')[j] * 86400000 : Date.UTC(header.year0 + j, 11, 31)
  const scale = v2 ? 1 : 0.1
  return {
    version: v2 ? 2 : 1, n, ns, t, index, rn, layer: get('layer'), maxP50: get('maxP50'), year5: get('year5'),
    /** Series for a registered number: { rn, t (shared ms), p5, p50, p95 (metres per sample), n, layer, maxP50, year5 } or null. */
    series(rnValue) {
      const i = index.get(Number(rnValue)); if (i === undefined) return null
      const pick = (arr) => { const out = new Float32Array(ns); for (let j = 0; j < ns; j++) { const v = arr[i * ns + j]; out[j] = v === -32768 ? 0 : v * scale } return out }
      return { rn: rn[i], t, p5: pick(get('p5')), p50: pick(get('p50')), p95: pick(get('p95')), n: ns, layer: get('layer')[i], maxP50: get('maxP50')[i], year5: get('year5')[i] || null }
    },
  }
}
