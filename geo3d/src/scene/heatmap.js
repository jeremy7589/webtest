// Heat maps of the water explorer (D14.2): OGIA's Combined Water Data Explorer draws its two sets as kernel density
// heat maps, the CSG wells weighted by SUMVOLUME (existing wells only) and the water supply bores by ML_Bore (the total
// on record). Here the density is computed in a worker (workers/heat.js) on a grid over the overlay fill bounds, scaled
// to its 98th percentile, painted with the explorer's exact colour stops and kept as a canvas per set and radius. The
// OverlayLayer composes the canvas into its fill texture, so the glow drapes on the terrain and the footprint with the
// tenure and mine fills.

/** The two sets: the explorer's legend titles, its colour stops [ratio, r, g, b, alpha] and the words for the legend note. */
export const HEAT_SETS = {
  csg: {
    title: 'CSG Water Production (ML)', sub: 'all production to 2025',
    note: 'the water produced by every existing well as a density on the ground, brighter where the fields have produced more; planned wells are left out.',
    stops: [[0, 255, 255, 255, 0], [0.2, 224, 247, 250, 1], [0.4, 178, 235, 242, 1], [0.6, 129, 212, 250, 1], [0.8, 79, 195, 247, 1], [1, 41, 182, 246, 1]],
  },
  wu: {
    title: 'Water Use Volume (ML)', sub: 'total on record',
    note: 'the water on record for every bore as a density on the ground, deeper blue where more has been pumped.',
    stops: [[0, 230, 245, 255, 0], [0.1, 179, 229, 252, 0.7], [0.4, 66, 165, 245, 0.8], [0.8, 21, 101, 192, 0.9], [1, 13, 71, 161, 1]],
  },
}
/** Kernel radius chips in km and the default. */
export const HEAT_RADII = [1, 2.5, 5]
export const HEAT_RADIUS_DEFAULT = 2.5

/** CSS gradient of a set's ramp for legend bars and key chips. */
export function heatGradientCss(key) {
  const s = HEAT_SETS[key]; if (!s) return 'transparent'
  return `linear-gradient(90deg, ${s.stops.map(st => `rgba(${st[1]},${st[2]},${st[3]},${st[4]}) ${Math.round(st[0] * 100)}%`).join(', ')})`
}

export class HeatMap {
  /**
   * @param data    the packed overlays (data.points.csg and .wu)
   * @param bounds  { x0, y0, x1, y1 } scene km of the overlay fill canvas
   * @param width   grid width in cells (2048 on a desktop, 1024 on a phone); the height keeps the cells square
   * @param cacheMax canvases kept (each W x H x 4 bytes)
   */
  constructor({ data, bounds, width = 2048, cacheMax = 3 }) {
    this.data = data; this.bounds = bounds
    this.W = width; this.H = Math.max(1, Math.round(width * (bounds.y1 - bounds.y0) / (bounds.x1 - bounds.x0)))
    this.cache = new Map(); this.cacheMax = cacheMax; this.pending = new Map()
    this.worker = null; this.jobs = new Map(); this.seq = 0
  }

  _key(set, radius) { return `${set}:${radius}` }
  /** A ready canvas for a set and radius, or null (touches the LRU order). */
  get(set, radius) {
    const k = this._key(set, radius), e = this.cache.get(k); if (!e) return null
    this.cache.delete(k); this.cache.set(k, e); return e
  }
  /** Weights per point: SUMVOLUME of the existing CSG wells (planned 0), ML_Bore of the water supply bores. */
  weights(set) {
    const P = this.data.points[set], n = P.x.length, w = new Float32Array(n)
    if (set === 'csg') { for (let i = 0; i < n; i++) w[i] = P.planned[i] ? 0 : Math.max(0, P.sum[i] || 0) }
    else for (let i = 0; i < n; i++) w[i] = Math.max(0, P.ml[i] || 0)
    return { xs: P.x, ys: P.y, w }
  }
  _worker() {
    if (this.worker) return this.worker
    const w = new Worker(new URL('../workers/heat.js', import.meta.url), { type: 'module' })
    w.onmessage = (e) => { const j = this.jobs.get(e.data.id); if (!j) return; this.jobs.delete(e.data.id); if (e.data.error) j.reject(new Error(e.data.error)); else j.resolve(e.data) }
    w.onerror = (e) => { const err = new Error((e && e.message) || 'heat worker failed'); for (const j of this.jobs.values()) j.reject(err); this.jobs.clear(); this.worker = null }
    return this.worker = w
  }
  _run(msg) { return new Promise((resolve, reject) => { const id = ++this.seq; this.jobs.set(id, { resolve, reject }); this._worker().postMessage({ id, ...msg }) }) }

  /**
   * Build (or fetch from the cache) the canvas of a set at a radius. Resolves with
   * { set, radius, canvas, W, H, p98, max, cells, points, ms (worker time) }.
   */
  build(set, radius) {
    const k = this._key(set, radius), cached = this.get(set, radius)
    if (cached) return Promise.resolve(cached)
    if (this.pending.has(k)) return this.pending.get(k)
    const S = HEAT_SETS[set]; if (!S) return Promise.reject(new Error(`unknown heat set ${set}`))
    const b = this.bounds, { xs, ys, w } = this.weights(set)
    const p = this._run({ xs, ys, w, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, W: this.W, H: this.H, radiusKm: radius, stops: S.stops }).then(res => {
      const canvas = document.createElement('canvas'); canvas.width = res.W; canvas.height = res.H
      canvas.getContext('2d').putImageData(new ImageData(res.rgba, res.W, res.H), 0, 0)
      const entry = { set, radius, canvas, W: res.W, H: res.H, p98: res.p98, max: res.max, cells: res.cells, points: res.points, ms: res.ms }
      this.cache.set(k, entry)
      while (this.cache.size > this.cacheMax) { const first = this.cache.keys().next().value; this.cache.delete(first) }
      return entry
    }).finally(() => this.pending.delete(k))
    this.pending.set(k, p)
    return p
  }
  dispose() { if (this.worker) this.worker.terminate(); this.worker = null; this.cache.clear(); this.jobs.clear() }
}
