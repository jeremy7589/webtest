// Loader for the OGIA overlay snapshots packed by scripts/pack_overlays.py and pack_borets.py.
// overlays.json: polygons, lines, towns, chart aggregates (scene km relative to the model centre)
// points.bin.gz: CSG wells, water-use bores and the bore register as typed arrays
// borets.bin.gz: predicted drawdown (P5/P50/P95) per affected bore, annual step-hold
import { fetchWithProgress, parseGeo3 } from './geo3.js'

export async function loadOverlays(base, onProgress) {
  const [ovRes, pts] = await Promise.all([
    fetch(`${base}/overlays/overlays.json`).then(r => { if (!r.ok) throw new Error('overlays.json ' + r.status); return r.json() }),
    fetchWithProgress(`${base}/overlays/points.bin.gz`, onProgress),
  ])
  const { header, arrays } = parseGeo3(pts)
  const A = (n) => arrays[n].data
  const points = {
    counts: header.counts,
    csg: { x: A('csg_x'), y: A('csg_y'), op: A('csg_op'), basin: A('csg_basin'), form: A('csg_form'), planned: A('csg_planned'), conv: A('csg_conv'), first: A('csg_first'), last: A('csg_last'), sum: A('csg_sum'), depth: A('csg_depth'), vol: A('csg_vol'), nyears: arrays.csg_vol.meta.shape[1] },
    wu: { x: A('wu_x'), y: A('wu_y'), rn: A('wu_rn'), form: A('wu_form'), status: A('wu_status'), ml: A('wu_ml'), rate: A('wu_rate'), y0: A('wu_y0'), y1: A('wu_y1') },
    reg: { x: A('reg_x'), y: A('reg_y'), rn: A('reg_rn'), cat: A('reg_cat'), impact: A('reg_impact'), mga: A('reg_mga'), purpose: A('reg_purpose'), status: A('reg_status'), form: A('reg_form'), conf: A('reg_conf'), u21: A('reg_u21'), iaa: A('reg_iaa'), laa: A('reg_laa'), drilled: A('reg_drilled') },
  }
  return { ...ovRes, points }
}

export async function loadBoreSeries(base) {
  const gz = await fetchWithProgress(`${base}/overlays/borets.bin.gz`)
  const { header, arrays } = parseGeo3(gz)
  const n = header.count, ny = header.year1 - header.year0 + 1
  const rn = arrays.rn.data, index = new Map()
  for (let i = 0; i < n; i++) index.set(rn[i], i)
  const get = (name) => arrays[name].data
  return {
    year0: header.year0, year1: header.year1, ny, n, index, rn, layer: get('layer'), maxP50: get('maxP50'), year5: get('year5'),
    /** Series for a registered number: arrays of metres (null where no data). */
    series(rnValue) {
      const i = index.get(Number(rnValue)); if (i === undefined) return null
      const pick = (arr) => { const out = new Array(ny); for (let j = 0; j < ny; j++) { const v = arr[i * ny + j]; out[j] = v === -32768 ? null : v / 10 } return out }
      return { years: Array.from({ length: ny }, (_, j) => header.year0 + j), p5: pick(get('p5')), p50: pick(get('p50')), p95: pick(get('p95')), layer: get('layer')[i], maxP50: get('maxP50')[i], year5: get('year5')[i] || null }
    },
  }
}
