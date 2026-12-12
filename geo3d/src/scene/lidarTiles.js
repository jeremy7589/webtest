// Live LiDAR: LERC tiles from OGIA's eleven 1 m elevation services, decoded in the browser, kept in a small cache and
// sampled into grids, lines and points in scene kilometres. Nothing here touches the scene; scene/lidar.js draws
// the results. Coordinates: scene km -> MGA55 metres -> lon lat -> Web Mercator -> tile row and col (utils/proj.js).
import * as THREE from 'three'
import { load as lercLoad, decode as lercDecode } from 'lerc'
import wasmUrl from 'lerc/lerc-wasm.wasm?url'
import { sceneToWebMercator } from '../utils/proj.js'

const TILE_M = 256                 // Web Mercator metres per tile at level 0 (1 m pixels)
export const MAX_CELLS = 1002001   // 1001 x 1001 nodes: an 8 km grid at 8 m, or 2 km at 2 m
const PARALLEL = 12, RETRIES = 2, TIMEOUT_MS = 20000
const OFFLINE_EVENT_MS = 60000     // 'lidar-offline' fires at most this often
const FAST_FAIL_MS = 8000, FAST_FAIL_AFTER = 4    // after four failures in a row, skip the network for a while
const CROSS_M = 5                  // samplePoint: metres from the centre to each of the four slope neighbours

const abortError = () => { try { return new DOMException('The operation was aborted.', 'AbortError') } catch { const e = new Error('aborted'); e.name = 'AbortError'; return e } }
const sleep = (ms) => new Promise(res => setTimeout(res, ms))

/** Bilinear sample inside one decoded tile; lx, ly in pixel units from the tile's north west node. NaN where no data. */
function sampleTile(t, lx, ly) {
  const w = t.w, d = t.data
  let i0 = Math.floor(lx), j0 = Math.floor(ly)
  if (i0 > w - 2) i0 = w - 2; if (j0 > t.h - 2) j0 = t.h - 2; if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0
  const fx = lx - i0, fy = ly - j0, k = j0 * w + i0
  const v00 = d[k], v10 = d[k + 1], v01 = d[k + w], v11 = d[k + w + 1]
  let s = 0, ws = 0, wt
  wt = (1 - fx) * (1 - fy); if (v00 === v00) { s += v00 * wt; ws += wt }
  wt = fx * (1 - fy); if (v10 === v10) { s += v10 * wt; ws += wt }
  wt = (1 - fx) * fy; if (v01 === v01) { s += v01 * wt; ws += wt }
  wt = fx * fy; if (v11 === v11) { s += v11 * wt; ws += wt }
  return ws > 0.5 ? s / ws : NaN
}

/** Slope and aspect from the five point cross of samplePoint ([centre, east, west, north, south], metres). */
export function crossSlope(v) {
  const z = v[0], gx = (v[1] - v[2]) / (2 * CROSS_M), gy = (v[3] - v[4]) / (2 * CROSS_M)
  const slope = Number.isFinite(gx) && Number.isFinite(gy) ? 100 * Math.hypot(gx, gy) : NaN
  let aspect = NaN; if (Number.isFinite(slope) && slope > 0) aspect = (Math.atan2(-gx, -gy) * 180 / Math.PI + 360) % 360   // direction the ground falls towards, degrees from north
  return { z: Number.isFinite(z) ? z : NaN, slope, aspect }
}

export class LidarTiles extends THREE.EventDispatcher {
  /** @param catalog the parsed lidar.json (captures with service, footprint and available; tiling with origin and urlTemplate) */
  constructor(catalog, { lruMax = 600, parallel = PARALLEL } = {}) {
    super()
    this.catalog = catalog
    this.captures = catalog.captures
    this.byId = Object.fromEntries(catalog.captures.map(c => [c.id, c]))
    this.origin = catalog.tiling.origin; this.urlTemplate = catalog.tiling.urlTemplate
    this.lruMax = lruMax; this.parallel = parallel
    this.cache = new Map()        // key -> { data: Float32Array (NaN = no data), w, h } | null (an empty tile)
    this.inflight = new Map()     // key -> Promise of the same
    this.queue = []; this.active = 0
    this.offline = false; this._offlineAt = 0; this._failRun = 0; this._lastFail = 0
    this.stats = { requests: 0, bytes: 0, ms: 0, failures: 0, empty: 0, decoded: 0 }
    this._lerc = null
  }

  /** Loads the LERC decoder (wasm) once; every sampler awaits it. */
  ready() {
    if (!this._lerc) this._lerc = lercLoad({ locateFile: () => wasmUrl }).then(() => true, (e) => { this._lerc = null; throw e })
    return this._lerc
  }
  capture(id) { return this.byId[id] || null }
  url(service, row, col) { return this.urlTemplate.replace('{service}', service).replace('{row}', row).replace('{col}', col) }
  /** Web Mercator metres to the tile and the position inside it (pixel units, 0..256 from the north west node). */
  locate(x, y) {
    const fx = (x - this.origin[0]) / TILE_M, fy = (this.origin[1] - y) / TILE_M
    const col = Math.floor(fx), row = Math.floor(fy)
    return { row, col, lx: (fx - col) * TILE_M, ly: (fy - row) * TILE_M }
  }

  // --- fetching ----------------------------------------------------------------
  /** One decoded tile ({ data, w, h }) or null when the tile is empty, missing or could not be fetched. Cached (LRU). */
  fetchTile(service, row, col, { signal } = {}) {
    const key = `${service}/${row}/${col}`
    if (this.cache.has(key)) { const v = this.cache.get(key); this.cache.delete(key); this.cache.set(key, v); return Promise.resolve(v) }
    // one fetch per tile however many samplers want it: the fetch has its own controller, aborted only when every sharer has gone
    let entry = this.inflight.get(key)
    if (!entry) {
      const ctl = new AbortController()
      entry = { ctl, sharers: 0, promise: null }
      entry.promise = this._slot(() => this._fetchDecode(service, row, col, ctl.signal), ctl.signal)
        .then(tile => { this._store(key, tile); return tile }, (err) => { if (err && err.name === 'AbortError') throw err; this._failed(err); return null })
        .finally(() => this.inflight.delete(key))
      this.inflight.set(key, entry)
    }
    return this._share(entry, signal)
  }
  /** One caller's view of a shared fetch: its own AbortError on its own signal, while the other callers keep their tile. */
  _share(entry, signal) {
    entry.sharers++
    if (!signal) return entry.promise
    if (signal.aborted) { entry.sharers--; return Promise.reject(abortError()) }
    return new Promise((resolve, reject) => {
      let settled = false
      const onAbort = () => { if (settled) return; settled = true; entry.sharers--; if (entry.sharers <= 0) entry.ctl.abort(); reject(abortError()) }
      signal.addEventListener('abort', onAbort, { once: true })
      entry.promise.then(v => { if (settled) return; settled = true; signal.removeEventListener('abort', onAbort); resolve(v) }, e => { if (settled) return; settled = true; signal.removeEventListener('abort', onAbort); reject(e) })
    })
  }
  _slot(fn, signal) { return new Promise((resolve, reject) => { this.queue.push({ fn, signal, resolve, reject }); this._pump() }) }
  _pump() {
    while (this.active < this.parallel && this.queue.length) {
      const job = this.queue.shift()
      if (job.signal && job.signal.aborted) { job.reject(abortError()); continue }
      this.active++
      Promise.resolve().then(job.fn).then(v => { this.active--; job.resolve(v); this._pump() }, e => { this.active--; job.reject(e); this._pump() })
    }
  }
  async _fetchDecode(service, row, col, signal) {
    await this.ready()
    if (this._failRun >= FAST_FAIL_AFTER && performance.now() - this._lastFail < FAST_FAIL_MS) { const e = new Error('offline'); e.fastFail = true; throw e }
    const url = this.url(service, row, col)
    let lastErr = null
    for (let attempt = 0; attempt <= RETRIES; attempt++) {
      if (signal && signal.aborted) throw abortError()
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT_MS), t0 = performance.now()
      try {
        const res = await fetch(url, { signal: ctl.signal, mode: 'cors', credentials: 'omit' })
        if (res.status === 404 || res.status === 204) { this.stats.empty++; this._online(); return null }
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const buf = await res.arrayBuffer()
        this.stats.requests++; this.stats.bytes += buf.byteLength; this.stats.ms += performance.now() - t0
        this._online()
        return this._decode(buf)
      } catch (err) {
        if (signal && signal.aborted) throw abortError()
        lastErr = err
        if (attempt < RETRIES) await sleep(350 * (attempt + 1) + Math.random() * 250)
      } finally { clearTimeout(timer) }
    }
    throw lastErr || new Error('tile failed')
  }
  _decode(buf) {
    const r = lercDecode(buf)
    this.stats.decoded++
    if (!r.validPixelCount || !r.pixels || !r.pixels[0]) { this.stats.empty++; return null }
    const n = r.width * r.height, px = r.pixels[0]
    const data = px instanceof Float32Array && px.length === n ? px : Float32Array.from(px)
    if (r.mask) for (let i = 0; i < n; i++) if (!r.mask[i]) data[i] = NaN
    const nd = r.noDataValues ? r.noDataValues[0] : null
    for (let i = 0; i < n; i++) { const v = data[i]; if (v === nd || v < -1000 || v > 10000) data[i] = NaN }   // voids as sentinels
    return { data, w: r.width, h: r.height }
  }
  _store(key, tile) {
    if (this.cache.has(key)) this.cache.delete(key)
    this.cache.set(key, tile)
    while (this.cache.size > this.lruMax) this.cache.delete(this.cache.keys().next().value)
  }
  _online() { this._failRun = 0; if (this.offline) { this.offline = false; this.dispatchEvent({ type: 'lidar-online' }) } }
  _failed(err) {
    this.offline = true
    if (err && err.fastFail) return            // skipped while offline: not a new failure, and no new event
    this.stats.failures++; this._failRun++; this._lastFail = performance.now()
    const now = Date.now()
    if (now - this._offlineAt >= OFFLINE_EVENT_MS) { this._offlineAt = now; this.dispatchEvent({ type: 'lidar-offline', message: String((err && err.message) || err || 'network') }) }
  }

  // --- sampling ----------------------------------------------------------------
  /**
   * Heights (m AHD) of one capture at scene points: a Float32Array with NaN where there is no data. Points outside the
   * capture footprint, and every point of a capture that is not available (May 2024), resolve without the network.
   */
  async samplePoints(captureId, xs, ys, { onProgress, signal } = {}) {
    const n = xs.length, out = new Float32Array(n).fill(NaN)
    const cap = this.byId[captureId]; if (!cap || cap.available === false) return out
    const fp = cap.footprint
    const groups = new Map(), lx = new Float32Array(n), ly = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const x = xs[i], y = ys[i]
      if (fp && (x < fp[0] || x > fp[2] || y < fp[1] || y > fp[3])) continue
      const [mx, my] = sceneToWebMercator(x, y)
      const loc = this.locate(mx, my)
      lx[i] = loc.lx; ly[i] = loc.ly
      const key = `${loc.row}/${loc.col}`
      let g = groups.get(key); if (!g) { g = { row: loc.row, col: loc.col, idx: [] }; groups.set(key, g) }
      g.idx.push(i)
    }
    const keys = [...groups.keys()].sort((a, b) => { const A = groups.get(a), B = groups.get(b); return A.row - B.row || A.col - B.col })
    const total = keys.length; let done = 0
    if (onProgress) onProgress(0, total)
    // bands of tiles small enough for the cache, so an 8 km grid (about 1200 tiles) never evicts what it still needs
    const band = Math.max(this.parallel * 4, Math.floor(this.lruMax / 3))
    for (let b = 0; b < keys.length; b += band) {
      if (signal && signal.aborted) throw abortError()
      const slice = keys.slice(b, b + band)
      const tiles = await Promise.all(slice.map(k => { const g = groups.get(k); return this.fetchTile(cap.service, g.row, g.col, { signal }).then(t => { done++; if (onProgress) onProgress(done, total); return t }) }))
      for (let q = 0; q < slice.length; q++) {
        const t = tiles[q]; if (!t) continue
        const idx = groups.get(slice[q]).idx
        for (let m = 0; m < idx.length; m++) { const i = idx[m]; out[i] = sampleTile(t, lx[i], ly[i]) }
      }
    }
    return out
  }

  /**
   * A square grid of heights centred on centreKm ([x, y] scene km), sizeM across, one node every cellM metres (so
   * sizeM / cellM + 1 nodes per side, edge to edge). Row 0 is the north edge. Throws a RangeError over MAX_CELLS.
   * Resolves { data: Float32Array (NaN = no data), w, h, bounds [x0, y0, x1, y1] scene km, cell, size, capture, ms }.
   */
  async grid(captureId, centreKm, sizeM, cellM, { onProgress, signal } = {}) {
    const cells = Math.round(sizeM / cellM), w = cells + 1, h = w
    if (!(cells > 0)) throw new RangeError('grid needs a positive size and cell')
    if (w * h > MAX_CELLS) throw new RangeError(`grid too large: ${w} x ${h} nodes (limit ${MAX_CELLS})`)
    const half = sizeM / 2000, bounds = [centreKm[0] - half, centreKm[1] - half, centreKm[0] + half, centreKm[1] + half]
    const xs = new Float64Array(w * h), ys = new Float64Array(w * h), step = cellM / 1000
    for (let j = 0; j < h; j++) { const y = bounds[3] - j * step; for (let i = 0; i < w; i++) { const k = j * w + i; xs[k] = bounds[0] + i * step; ys[k] = y } }
    const t0 = performance.now()
    const data = await this.samplePoints(captureId, xs, ys, { onProgress, signal })
    let valid = 0; for (let k = 0; k < data.length; k++) if (data[k] === data[k]) valid++
    return { data, w, h, bounds, cell: cellM, size: sizeM, capture: captureId, valid, ms: Math.round(performance.now() - t0) }
  }

  /**
   * Heights along a polyline ([[x, y], ...] scene km) for several captures, at about 2 m spacing (40 to 700 samples),
   * three captures in parallel. Resolves { n, length (m), dist: Float32Array (m along), x, y (scene km), z: { id: Float32Array } }.
   */
  async sampleLine(captureIds, pointsKm, { onProgress, signal } = {}) {
    const segs = []; let L = 0
    for (let i = 1; i < pointsKm.length; i++) { const d = Math.hypot(pointsKm[i][0] - pointsKm[i - 1][0], pointsKm[i][1] - pointsKm[i - 1][1]) * 1000; segs.push(d); L += d }
    const n = Math.max(40, Math.min(700, Math.round(L / 2)))
    const xs = new Float64Array(n), ys = new Float64Array(n), dist = new Float32Array(n)
    let seg = 0, acc = 0
    for (let q = 0; q < n; q++) {
      const s = n > 1 ? L * q / (n - 1) : 0
      while (seg < segs.length - 1 && s > acc + segs[seg]) { acc += segs[seg]; seg++ }
      const a = pointsKm[seg], b = pointsKm[Math.min(pointsKm.length - 1, seg + 1)], t = segs[seg] > 0 ? Math.min(1, (s - acc) / segs[seg]) : 0
      xs[q] = a[0] + (b[0] - a[0]) * t; ys[q] = a[1] + (b[1] - a[1]) * t; dist[q] = s
    }
    const ids = [...new Set(captureIds)], z = {}, queue = ids.slice(); let done = 0
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length) { const id = queue.shift(); z[id] = await this.samplePoints(id, xs, ys, { signal }); done++; if (onProgress) onProgress(done, ids.length) }
    }))
    return { n, length: L, dist, x: xs, y: ys, z }
  }

  /**
   * The five point cross at pKm (scene km) for several captures: [centre, 5 m east, west, north, south] metres AHD per
   * capture (NaN = no data), three captures in parallel. crossSlope() turns one row into height, slope and aspect.
   */
  async samplePoint(captureIds, pKm, { signal } = {}) {
    const d = CROSS_M / 1000, [x, y] = pKm
    const xs = [x, x + d, x - d, x, x], ys = [y, y, y, y + d, y - d]
    const ids = [...new Set(captureIds)], out = {}, queue = ids.slice()
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length) { const id = queue.shift(); out[id] = await this.samplePoints(id, xs, ys, { signal }) }
    }))
    return out
  }

  clearCache() { this.cache.clear() }
  dispose() { this.cache.clear(); this.inflight.clear(); this.queue.length = 0 }
}
