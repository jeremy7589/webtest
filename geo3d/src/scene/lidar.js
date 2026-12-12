// LiDAR in the scene: the May 2026 hillshade and the change grids draped on the land surface through the shared
// terrain shader patch, live 1 m patches built from LERC tiles (hillshade, multidirectional, tinted, contours, slope),
// an A over B compare, the heat map of change, capture footprints, the QA/QC cells, and the sampling and measuring
// helpers the LiDAR tab and chapter 11 use. Grids come from scene/lidarTiles.js; the painting code is the LiDAR
// Explorer's, ported as it stands so both apps read the same.
import * as THREE from 'three'
import { gunzipSync } from 'fflate'
import { MeshBVH } from 'three-mesh-bvh'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LidarTiles, crossSlope, MAX_CELLS } from './lidarTiles.js'
import { FOOTPRINT_LIFT_M } from './context.js'

export { crossSlope, MAX_CELLS }

export const DRAPE_MODES = ['off', 'hillshade', 'change', 'both']
export const PATCH_STYLES = ['hs', 'md', 'tint', 'contours', 'slope']
export const RAMPS = {
  terrain: [[38, 84, 64], [120, 180, 100], [230, 220, 150], [170, 110, 60], [245, 245, 245]],
  spectrum: [[49, 54, 149], [69, 117, 180], [116, 173, 209], [171, 217, 233], [255, 255, 191], [253, 174, 97], [244, 109, 67], [215, 48, 39], [165, 0, 38]],
  viridis: [[68, 1, 84], [65, 68, 135], [42, 120, 142], [34, 168, 132], [122, 209, 81], [253, 231, 37]],
  copper: [[35, 18, 8], [110, 60, 30], [180, 120, 75], [230, 190, 150], [255, 240, 220]],
  ocean: [[8, 29, 88], [37, 52, 148], [34, 94, 168], [29, 145, 192], [65, 182, 196], [127, 205, 187], [199, 233, 180], [237, 248, 217], [255, 255, 255]],
}
/** Slope classes (% rise; 1 % = 1 m per 100 m; 45 degrees = 100 %) and their YlOrRd colours. */
export const SLOPE_BREAKS = [0.5, 1, 2, 5, 10, 20]
export const SLOPE_COLORS = [[255, 255, 204], [255, 237, 160], [254, 217, 118], [253, 141, 60], [240, 59, 32], [189, 0, 38], [128, 0, 38]]
export const SLOPE_LABELS = ['under 0.5', '0.5 to 1', '1 to 2', '2 to 5', '5 to 10', '10 to 20', '20 and over']
export const CONTOUR_COLORS = { a: { index: [245, 165, 36], line: [248, 250, 252] }, b: { index: [56, 189, 248], line: [125, 211, 252] } }
export const CONTOUR_INTERVALS = ['auto', 0.5, 1, 2, 5, 10, 20]
export const TILT_RAMP = [[255, 247, 236], [253, 212, 158], [252, 141, 89], [215, 48, 31], [127, 0, 0]]
export const HEAT_COLORS = { lower: [170, 60, 39], rise: [39, 92, 109] }
export const QAQC_COLOR = 'rgb(160,82,70)'
const DZ_SCALE_M = 0.30, DZ_THRESHOLD_M = 0.05
const PATCH_LIFT_MIN_M = 2, PATCH_LIFT_MAX_M = 80
const YEAR_MS = 365.25 * 86400000

// --- painting (LiDAR Explorer) ---------------------------------------------------------------------------------------
/** Hillshade 0..1 per cell; azimuth and altitude in degrees, zf a vertical factor for coarse cells. */
export function hillshade(grid, W, H, cellX, cellY, azimuthDeg, altitudeDeg, zf) {
  const out = new Float32Array(W * H).fill(NaN)
  const az = (360 - azimuthDeg + 90) * Math.PI / 180, alt = altitudeDeg * Math.PI / 180
  const cosAlt = Math.cos(alt), sinAlt = Math.sin(alt)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i; if (!Number.isFinite(grid[k])) continue
    const g = (ii, jj) => { const v = grid[Math.min(H - 1, Math.max(0, jj)) * W + Math.min(W - 1, Math.max(0, ii))]; return Number.isFinite(v) ? v : grid[k] }
    const a = g(i - 1, j - 1), b = g(i, j - 1), c = g(i + 1, j - 1), d = g(i - 1, j), f = g(i + 1, j), gg = g(i - 1, j + 1), hh = g(i, j + 1), ii2 = g(i + 1, j + 1)
    const dzdx = ((c + 2 * f + ii2) - (a + 2 * d + gg)) / (8 * cellX) * zf
    const dzdy = ((gg + 2 * hh + ii2) - (a + 2 * b + c)) / (8 * cellY) * zf
    const slope = Math.atan(Math.sqrt(dzdx * dzdx + dzdy * dzdy))
    let aspect = 0; if (dzdx !== 0) { aspect = Math.atan2(dzdy, -dzdx); if (aspect < 0) aspect += 2 * Math.PI } else aspect = dzdy > 0 ? Math.PI / 2 : dzdy < 0 ? 1.5 * Math.PI : 0
    const hs = sinAlt * Math.cos(slope) + cosAlt * Math.sin(slope) * Math.cos(az - aspect)
    out[k] = Math.max(0, Math.min(1, hs))
  }
  return out
}
export function rampColor(name, t) {
  const stops = RAMPS[name] || RAMPS.terrain; const u = Math.max(0, Math.min(0.999999, t)) * (stops.length - 1); const i = Math.floor(u), f = u - i
  const c0 = stops[i], c1 = stops[Math.min(stops.length - 1, i + 1)]
  return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f]
}
/** True ground slope (no vertical exaggeration), Horn's 3x3 method, as percent rise. cellX, cellY in ground metres. */
export function slopeGrid(grid, W, H, cellX, cellY) {
  const out = new Float32Array(W * H).fill(NaN)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i; if (!Number.isFinite(grid[k])) continue
    const g = (ii, jj) => { const v = grid[Math.min(H - 1, Math.max(0, jj)) * W + Math.min(W - 1, Math.max(0, ii))]; return Number.isFinite(v) ? v : grid[k] }
    const a = g(i - 1, j - 1), b = g(i, j - 1), c = g(i + 1, j - 1), d = g(i - 1, j), f = g(i + 1, j), gg = g(i - 1, j + 1), hh = g(i, j + 1), ii2 = g(i + 1, j + 1)
    const dzdx = ((c + 2 * f + ii2) - (a + 2 * d + gg)) / (8 * cellX), dzdy = ((gg + 2 * hh + ii2) - (a + 2 * b + c)) / (8 * cellY)
    out[k] = 100 * Math.sqrt(dzdx * dzdx + dzdy * dzdy)
  }
  return out
}
export function slopeClass(p) { let c = 0; while (c < SLOPE_BREAKS.length && p >= SLOPE_BREAKS[c]) c++; return c }
/** 2nd and 98th percentile (lo, hi) plus min, max and n of the finite values, or null under ten values. */
export function gridRange(grid) {
  const vals = []; for (let k = 0; k < grid.length; k++) if (Number.isFinite(grid[k])) vals.push(grid[k])
  if (vals.length < 10) return null; vals.sort((a, b) => a - b)
  const lo = vals[Math.floor(vals.length * 0.02)], hi = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.98))]
  return { lo, hi, min: vals[0], max: vals[vals.length - 1], n: vals.length }
}
/** Paint a style into a canvas the size of the grid (the patch texture). range = shared [lo, hi] for A and B. */
export function paintTerrain(grid, W, H, cellX, cellY, style, { ramp = 'terrain', range = null } = {}) {
  const r = gridRange(grid); if (!r) return null
  const lo = range ? range[0] : r.lo, hi = range ? range[1] : r.hi, span = hi > lo ? hi - lo : 1
  const zf = 1 + Math.log2(Math.max(1, cellX / 2))
  let hs = null
  if (style === 'hs' || style === 'tint' || style === 'contours' || style === 'slope') hs = hillshade(grid, W, H, cellX, cellY, 315, 45, zf)
  else if (style === 'md') { const h1 = hillshade(grid, W, H, cellX, cellY, 225, 45, zf), h2 = hillshade(grid, W, H, cellX, cellY, 270, 45, zf), h3 = hillshade(grid, W, H, cellX, cellY, 315, 45, zf), h4 = hillshade(grid, W, H, cellX, cellY, 360, 45, zf); hs = new Float32Array(W * H); for (let k = 0; k < hs.length; k++) hs[k] = 0.15 * h1[k] + 0.25 * h2[k] + 0.35 * h3[k] + 0.25 * h4[k] }
  const sl = style === 'slope' ? slopeGrid(grid, W, H, cellX, cellY) : null
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d')
  const img = ctx.createImageData(W, H); const px = img.data
  for (let k = 0; k < grid.length; k++) {
    const z = grid[k]; if (!Number.isFinite(z)) continue; const o = k * 4
    if (style === 'tint') { const c = rampColor(ramp, (z - lo) / span); const sh = 0.45 + 0.75 * hs[k]; px[o] = Math.min(255, c[0] * sh); px[o + 1] = Math.min(255, c[1] * sh); px[o + 2] = Math.min(255, c[2] * sh) }
    else if (style === 'contours') { const g = Math.round(150 + 105 * Math.pow(hs[k], 0.9)); px[o] = g; px[o + 1] = g; px[o + 2] = g }
    else if (style === 'slope') { const c = SLOPE_COLORS[slopeClass(sl[k])], sh = 0.72 + 0.32 * hs[k]; px[o] = Math.min(255, c[0] * sh); px[o + 1] = Math.min(255, c[1] * sh); px[o + 2] = Math.min(255, c[2] * sh) }
    else { const g = Math.round(255 * Math.pow(hs[k], 0.9)); px[o] = g; px[o + 1] = g; px[o + 2] = g }
    px[o + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return { canvas: cv, lo, hi, min: r.min, max: r.max, cellM: (cellX + cellY) / 2, slope: sl }
}
/* Contours by marching squares on the sampled grid (values at the nodes). Segments are chained into paths. */
export function niceInterval(range, target = 12) { const raw = range / target; return [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200].find(n => n >= raw) || 500 }
export function contourSegments(grid, W, H, level) {
  const lvl = level + 1e-6   // avoid exact ties with cell values (keeps contours off grid corners so chains stay connected)
  const segs = []; const byEdge = new Map()
  const edgeKey = (kind, i, j) => kind + ':' + i + ':' + j
  const push = (e0, p0, e1, p1) => { const idx = segs.length; segs.push({ e0, e1, p0, p1 }); (byEdge.get(e0) || byEdge.set(e0, []).get(e0)).push(idx); (byEdge.get(e1) || byEdge.set(e1, []).get(e1)).push(idx) }
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = grid[j * W + i], b = grid[j * W + i + 1], c = grid[(j + 1) * W + i + 1], d = grid[(j + 1) * W + i]
    if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d))) continue
    const idx = (a >= lvl ? 8 : 0) | (b >= lvl ? 4 : 0) | (c >= lvl ? 2 : 0) | (d >= lvl ? 1 : 0)
    if (idx === 0 || idx === 15) continue
    const t = (v0, v1) => (v1 === v0) ? 0.5 : (lvl - v0) / (v1 - v0)
    const top = () => [[i + t(a, b), j], edgeKey('h', i, j)], right = () => [[i + 1, j + t(b, c)], edgeKey('v', i + 1, j)], bottom = () => [[i + t(d, c), j + 1], edgeKey('h', i, j + 1)], left = () => [[i, j + t(a, d)], edgeKey('v', i, j)]
    const join = (A, B) => { const [pa, ea] = A(), [pb, eb] = B(); push(ea, pa, eb, pb) }
    switch (idx) {
      case 1: case 14: join(left, bottom); break
      case 2: case 13: join(bottom, right); break
      case 3: case 12: join(left, right); break
      case 4: case 11: join(top, right); break
      case 6: case 9: join(top, bottom); break
      case 7: case 8: join(left, top); break
      case 5: join(left, top); join(bottom, right); break
      case 10: join(top, right); join(left, bottom); break
    }
  }
  const used = new Uint8Array(segs.length); const paths = []
  const nextFrom = (edge, exclude) => { const arr = byEdge.get(edge) || []; for (const k of arr) if (k !== exclude && !used[k]) return k; return -1 }
  for (let sIdx = 0; sIdx < segs.length; sIdx++) {
    if (used[sIdx]) continue; used[sIdx] = 1
    const s0 = segs[sIdx]; const path = [s0.p0, s0.p1]
    let edge = s0.e1, prev = sIdx, guard = 0
    while (guard++ < 100000) { const k = nextFrom(edge, prev); if (k < 0) break; used[k] = 1; const sg = segs[k]; if (sg.e0 === edge) { path.push(sg.p1); edge = sg.e1 } else { path.push(sg.p0); edge = sg.e0 } prev = k }
    edge = s0.e0; prev = sIdx; guard = 0
    while (guard++ < 100000) { const k = nextFrom(edge, prev); if (k < 0) break; used[k] = 1; const sg = segs[k]; if (sg.e1 === edge) { path.unshift(sg.p0); edge = sg.e0 } else { path.unshift(sg.p1); edge = sg.e1 } prev = k }
    if (path.length >= 2) paths.push(path)
  }
  return paths
}
export function contourLevels(range, wanted = 'auto') {
  if (![range?.min, range?.max, range?.lo, range?.hi].every(Number.isFinite)) return { levels: [], interval: 1 }
  let interval = wanted === 'auto' || wanted == null ? niceInterval(range.hi - range.lo, 12) : Number(wanted)
  if (!(interval > 0) || !Number.isFinite(interval)) interval = niceInterval(Math.max(0.1, range.max - range.min), 12)
  if ((range.max - range.min) / interval > 80) interval = niceInterval(range.max - range.min, 40)
  interval = Math.max(0.001, interval || 1)
  const levels = [], first = Math.ceil(range.min / interval) * interval
  for (let i = 0; i < 81; i++) { const v = first + i * interval; if (v > range.max + 1e-9) break; levels.push(+v.toFixed(6)) }
  return { levels, interval }
}

// --- heat map (LiDAR Explorer) ----------------------------------------------------------------------------------------
/**
 * Change per cell across captures. epochs: [{ id, label, mid (ms) }], grids: { id: Float32Array }, metric 'net' |
 * 'rate' | 'pair' | 'tilt', thr the display threshold in the metric's unit, cell in ground metres, minScale the
 * smallest colour range. For 'pair' pass exactly two epochs, earlier first.
 */
export function computeHeat(epochs, grids, W, H, metric, thr, cell = { x: 1, y: 1 }, minScale = 0.1) {
  const n = W * H, val = new Float32Array(n).fill(NaN), cnt = new Uint16Array(n)
  const firstCapture = new Int16Array(n).fill(-1), lastCapture = new Int16Array(n).fill(-1)
  const ts = epochs.map(e => e.mid), t0 = Math.min(...ts)
  const yrs = ts.map(t => (t - t0) / YEAR_MS), gs = epochs.map(e => grids[e.id])
  const periods = new Map()
  for (let k = 0; k < n; k++) {
    let m = 0, fi = -1, li = -1, sx = 0, sy = 0, sxx = 0, sxy = 0
    for (let q = 0; q < gs.length; q++) {
      const v = gs[q][k]; if (!Number.isFinite(v)) continue
      m++; if (fi < 0 || ts[q] < ts[fi]) fi = q; if (li < 0 || ts[q] > ts[li]) li = q
      sx += yrs[q]; sy += v; sxx += yrs[q] ** 2; sxy += yrs[q] * v
    }
    cnt[k] = m
    if (fi >= 0) { firstCapture[k] = fi; lastCapture[k] = li }
    if (metric === 'pair') {
      if (gs.length === 2 && Number.isFinite(gs[0][k]) && Number.isFinite(gs[1][k])) val[k] = gs[1][k] - gs[0][k]
    } else if (metric === 'rate') {
      const denominator = m * sxx - sx * sx
      if (m >= 3 && denominator > 1e-9) val[k] = (m * sxy - sx * sy) / denominator
    } else if (m >= 2 && ts[li] > ts[fi]) val[k] = gs[li][k] - gs[fi][k]   // net; for 'tilt' this net change is turned into its gradient below
    if (Number.isFinite(val[k])) {
      const key = `${fi}:${li}`
      if (!periods.has(key)) periods.set(key, { firstIndex: fi, lastIndex: li, firstId: epochs[fi].id, lastId: epochs[li].id, first: epochs[fi].label, last: epochs[li].label, start: new Date(ts[fi]).toISOString().slice(0, 10), end: new Date(ts[li]).toISOString().slice(0, 10), years: (ts[li] - ts[fi]) / YEAR_MS, cells: 0 })
      periods.get(key).cells++
    }
  }
  /* Change in slope (tilt): the gradient of the net-change surface. Uneven lowering tilts the ground; a uniform drop does
     not. The net change is first smoothed over 3x3 cells, then differenced across neighbouring cells; the result is the
     magnitude of the tilt in % (1 % = 1 m per 100 m). */
  let noiseFloor = NaN
  if (metric === 'tilt') {
    const net = Float32Array.from(val), smooth = new Float32Array(n).fill(NaN)
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i; if (!Number.isFinite(net[k])) continue; let s2 = 0, c2 = 0
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const y = j + dj, x = i + di; if (y < 0 || y >= H || x < 0 || x >= W) continue; const v = net[y * W + x]; if (Number.isFinite(v)) { s2 += v; c2++ } }
      if (c2 >= 5) smooth[k] = s2 / c2
    }
    val.fill(NaN)
    const at = (i, j) => (i < 0 || j < 0 || i >= W || j >= H) ? NaN : smooth[j * W + i]
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i; if (!Number.isFinite(smooth[k])) continue
      const l = at(i - 1, j), r = at(i + 1, j), u = at(i, j - 1), d = at(i, j + 1)
      const gx = Number.isFinite(l) && Number.isFinite(r) ? (r - l) / (2 * cell.x) : Number.isFinite(r) ? (r - smooth[k]) / cell.x : Number.isFinite(l) ? (smooth[k] - l) / cell.x : NaN
      const gy = Number.isFinite(u) && Number.isFinite(d) ? (u - d) / (2 * cell.y) : Number.isFinite(u) ? (u - smooth[k]) / cell.y : Number.isFinite(d) ? (smooth[k] - d) / cell.y : NaN
      if (Number.isFinite(gx) && Number.isFinite(gy)) val[k] = 100 * Math.hypot(gx, gy)
    }
    noiseFloor = 100 * 0.05 * Math.SQRT2 / (2 * Math.min(cell.x, cell.y)) / 3   // 0.05 m per capture, reduced about 3x by the 3x3 smoothing
  }
  let valid = 0, low = 0, high = 0, sum = 0, min = Infinity, max = -Infinity, imin = -1, imax = -1
  const abs = []
  for (let k = 0; k < n; k++) {
    const v = val[k]; if (!Number.isFinite(v)) continue
    valid++; sum += v; if (v < min) { min = v; imin = k } if (v > max) { max = v; imax = k }
    if (v < 0 && v <= -thr) low++; else if (v > 0 && v >= thr) high++; abs.push(Math.abs(v))
  }
  abs.sort((a, b) => a - b)
  const scale = Math.max(minScale, abs.length ? abs[Math.min(abs.length - 1, Math.floor(abs.length * 0.98))] : 0)
  const cellM = (cell.x + cell.y) / 2
  const sm = new Float32Array(n).fill(NaN)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i; if (!Number.isFinite(val[k])) continue
    let sum2 = 0, count = 0
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const y = j + dj, x = i + di; if (y < 0 || y >= H || x < 0 || x >= W) continue
      const v = val[y * W + x]; if (Number.isFinite(v)) { sum2 += v; count++ }
    }
    if (count >= 3) sm[k] = sum2 / count
  }
  const pick = sign => {
    const candidates = []
    for (let j = 2; j < H - 2; j++) for (let i = 2; i < W - 2; i++) {
      const k = j * W + i, v = sm[k]; if (!Number.isFinite(val[k]) || !Number.isFinite(v) || v * sign <= thr || val[k] * sign <= 0) continue
      let ok = true
      for (let dj = -2; dj <= 2 && ok; dj++) for (let di = -2; di <= 2; di++) { if (!di && !dj) continue; const u = sm[(j + dj) * W + i + di]; if (Number.isFinite(u) && u * sign > v * sign) { ok = false; break } }
      if (ok) candidates.push({ k, i, j, v: val[k], sv: v })
    }
    candidates.sort((a, b) => (b.sv - a.sv) * sign)
    const result = [], separation = Math.max(6, Math.round(Math.min(W, H) / 12))
    for (const candidate of candidates) { if (result.every(o => Math.abs(o.i - candidate.i) >= separation || Math.abs(o.j - candidate.j) >= separation)) result.push(candidate); if (result.length >= (sign < 0 || metric === 'tilt' ? 5 : 3)) break }
    return result
  }
  const periodList = [...periods.values()]
  return { val, cnt, firstCapture, lastCapture, periods: periodList, varyingPeriods: periodList.length > 1,
    valid, n, low, high, mean: valid ? sum / valid : NaN, min: valid ? min : NaN, max: valid ? max : NaN, imin, imax, scale, spotsLow: metric === 'tilt' ? [] : pick(-1), spotsHigh: pick(1), thr, cellM, noiseFloor }
}
/** Heat colour [r, g, b, a255]: lowering red through transparent to rise blue; the OrRd ramp for tilt. */
export function heatColor(v, scale, thr, hide, metric) {
  const a = Math.abs(v); if (hide && a < thr) return [0, 0, 0, 0]
  const t = Math.min(1, a / scale)
  if (metric === 'tilt') { const u = t * (TILT_RAMP.length - 1), i = Math.min(TILT_RAMP.length - 2, Math.floor(u)), f = u - i, c0 = TILT_RAMP[i], c1 = TILT_RAMP[i + 1]; return [Math.round(c0[0] + (c1[0] - c0[0]) * f), Math.round(c0[1] + (c1[1] - c0[1]) * f), Math.round(c0[2] + (c1[2] - c0[2]) * f), Math.round(255 * (0.45 + 0.55 * t))] }
  const c = v < 0 ? HEAT_COLORS.lower : HEAT_COLORS.rise
  let alpha = 0.92 * Math.pow(t, 0.7); if (a >= thr) alpha = Math.max(alpha, 0.22)
  return [c[0], c[1], c[2], Math.round(255 * alpha)]
}

// --- small grid helpers ----------------------------------------------------------------------------------------------
const clamp = (v, a, b) => v < a ? a : v > b ? b : v
/** Bilinear value of a node grid ({ data, w, h, bounds }) at scene km, or null outside or on no data. */
export function gridValueAt(g, x, y) {
  if (!g || !g.data) return null
  const [x0, y0, x1, y1] = g.bounds; if (x < x0 || x > x1 || y < y0 || y > y1) return null
  const fx = (x - x0) / (x1 - x0) * (g.w - 1), fy = (y1 - y) / (y1 - y0) * (g.h - 1)
  const i0 = clamp(Math.floor(fx), 0, g.w - 2), j0 = clamp(Math.floor(fy), 0, g.h - 2)
  const tx = clamp(fx - i0, 0, 1), ty = clamp(fy - j0, 0, 1), k = j0 * g.w + i0, d = g.data
  const v00 = d[k], v10 = d[k + 1], v01 = d[k + g.w], v11 = d[k + g.w + 1]
  let s = 0, ws = 0, wt
  wt = (1 - tx) * (1 - ty); if (v00 === v00) { s += v00 * wt; ws += wt }
  wt = tx * (1 - ty); if (v10 === v10) { s += v10 * wt; ws += wt }
  wt = (1 - tx) * ty; if (v01 === v01) { s += v01 * wt; ws += wt }
  wt = tx * ty; if (v11 === v11) { s += v11 * wt; ws += wt }
  return ws > 0.5 ? s / ws : null
}
/** Bilinear value of a cell grid (values at cell centres, cell metres, row 0 north), or null. */
function cellValueAt(g, x, y) {
  if (!g || !g.data) return null
  const [x0, y0, x1, y1] = g.bounds; if (x < x0 || x > x1 || y < y0 || y > y1) return null
  const fx = (x - x0) * 1000 / g.cell - 0.5, fy = (y1 - y) * 1000 / g.cell - 0.5
  const i0 = clamp(Math.floor(fx), 0, g.w - 2), j0 = clamp(Math.floor(fy), 0, g.h - 2)
  const tx = clamp(fx - i0, 0, 1), ty = clamp(fy - j0, 0, 1), k = j0 * g.w + i0, d = g.data
  const v00 = d[k], v10 = d[k + 1], v01 = d[k + g.w], v11 = d[k + g.w + 1]
  let s = 0, ws = 0, wt
  wt = (1 - tx) * (1 - ty); if (v00 === v00) { s += v00 * wt; ws += wt }
  wt = tx * (1 - ty); if (v10 === v10) { s += v10 * wt; ws += wt }
  wt = (1 - tx) * ty; if (v01 === v01) { s += v01 * wt; ws += wt }
  wt = tx * ty; if (v11 === v11) { s += v11 * wt; ws += wt }
  return ws > 0.5 ? s / ws : null
}
/** Copy of a grid with the no data nodes filled from their neighbours (three passes) and then the mean: hidden triangles must not spike. */
function fillHoles(data, w, h) {
  let src = Float32Array.from(data), holes = 0, sum = 0, cnt = 0
  for (let k = 0; k < src.length; k++) { const v = src[k]; if (v === v) { sum += v; cnt++ } else holes++ }
  if (!holes) return src
  const mean = cnt ? sum / cnt : 0
  for (let pass = 0; pass < 3 && holes; pass++) {
    const next = Float32Array.from(src); holes = 0
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i; if (src[k] === src[k]) continue
      let s = 0, c = 0
      for (let dj = -1; dj <= 1; dj++) { const jj = j + dj; if (jj < 0 || jj >= h) continue; for (let di = -1; di <= 1; di++) { const ii = i + di; if (ii < 0 || ii >= w) continue; const v = src[jj * w + ii]; if (v === v) { s += v; c++ } } }
      if (c) next[k] = s / c; else holes++
    }
    src = next
  }
  for (let k = 0; k < src.length; k++) if (src[k] !== src[k]) src[k] = mean
  return src
}
const yieldFrame = () => new Promise(r => setTimeout(r, 0))
const rgb = (c) => new THREE.Color(`rgb(${c[0]},${c[1]},${c[2]})`)

// --- the layer ----------------------------------------------------------------------------------------------------------
export class LidarLayer extends THREE.EventDispatcher {
  /**
   * @param model GeoModel (root, shared uniforms, clipPlanes, grid, lod, cx, cy)   @param viewer Viewer
   * @param context ContextLayer (dem fallback)   @param overlays OverlayLayer or null (ground sampling)
   * @param dataBase './data'   @param maxTexture largest hillshade texture side   @param lruMax decoded tiles kept
   */
  constructor({ model, viewer, context, overlays = null, dataBase = './data', maxTexture = 4096, lruMax = 600 }) {
    super()
    this.model = model; this.viewer = viewer; this.context = context; this.overlays = overlays
    this.dataBase = dataBase; this.maxTexture = maxTexture; this.lruMax = lruMax
    this.group = new THREE.Group(); this.group.name = 'lidar'; model.root.add(this.group)
    this.patchGroup = new THREE.Group(); this.patchGroup.name = 'lidar-patches'; this.group.add(this.patchGroup)
    this.catalog = null; this.tiles = null
    this.products = { hs: null, z: null, change: [] }
    this.drape = { mode: 'off', opacity: 1, pair: 0, scale: DZ_SCALE_M, threshold: DZ_THRESHOLD_M }
    this.patches = { A: null, B: null }; this.compare = { solid: 'A', ghost: 50 }
    this.heatState = null; this.heatQuad = null
    this.footprintLines = null; this.qaqcMesh = null; this.qaqcLines = null
    this.footprintsOn = false; this.qaqcOn = false
    this.lineMaterials = []
    this._ready = null; this._liftCache = null
    const onResize = () => { const w = viewer.container.clientWidth, h = viewer.container.clientHeight; for (const m of this.lineMaterials) m.resolution.set(w, h) }
    this._ro = new ResizeObserver(onResize); this._ro.observe(viewer.container)
    this._onModelChange = (e) => { if (e.what === 'clip') this._applyClipping() }
    model.addEventListener('change', this._onModelChange)
  }

  // --- products -----------------------------------------------------------------
  /** Loads lidar.json, the hillshade, the 64 m elevation and the first change grid once; resolves to this layer. */
  ready() {
    if (!this._ready) this._ready = this._load().catch(e => { this._ready = null; throw e })
    return this._ready
  }
  get isReady() { return !!(this.catalog && this.products.hs) }
  _whenReady(fn) { if (this.isReady) return fn(); return this.ready().then(fn, e => console.warn('LiDAR products unavailable', e)) }
  async _load() {
    const res = await fetch(`${this.dataBase}/lidar/lidar.json`); if (!res.ok) throw new Error(`lidar.json ${res.status}`)
    const cat = await res.json()
    this.catalog = cat
    this.tiles = new LidarTiles(cat, { lruMax: this.lruMax })
    this.tiles.addEventListener('lidar-offline', (e) => { this.dispatchEvent({ type: 'lidar-offline', message: e.message }); window.dispatchEvent(new CustomEvent('lidar-offline', { detail: { message: e.message } })) })
    this.tiles.addEventListener('lidar-online', () => { this.dispatchEvent({ type: 'lidar-online' }); window.dispatchEvent(new CustomEvent('lidar-online')) })
    const [hs, z, dz] = await Promise.all([this._loadHillshade(cat.products.hillshade), this._loadGrid(cat.products.elevation), this._loadGrid(cat.products.change[0])])
    this.products.hs = hs; this.products.z = z
    this.products.change = cat.products.change.map((p, i) => i === 0 ? dz : null)
    this._setDrapeUniforms()
    this.dispatchEvent({ type: 'ready' })
    this.viewer.requestRender()
    return this
  }
  async _loadGrid(p) {
    const res = await fetch(`${this.dataBase}/lidar/${p.file}`); if (!res.ok) throw new Error(`${p.file} ${res.status}`)
    let raw = gunzipSync(new Uint8Array(await res.arrayBuffer()))
    if (raw.byteOffset % 2) raw = new Uint8Array(raw)
    const n = p.width * p.height
    const src = p.dtype === 'int16' ? new Int16Array(raw.buffer, raw.byteOffset, n) : new Uint16Array(raw.buffer, raw.byteOffset, n)
    const data = new Float32Array(n)
    for (let i = 0; i < n; i++) { const v = src[i]; data[i] = v === p.nodata ? NaN : v * p.scale }
    return { data, w: p.width, h: p.height, bounds: p.bounds, cell: p.cell, meta: p, tex: null }
  }
  async _loadHillshade(p) {
    const img = await new THREE.ImageLoader().loadAsync(`${this.dataBase}/lidar/${p.file}`)
    let source = img
    const maxSide = Math.min(this.maxTexture, this.viewer.renderer.capabilities.maxTextureSize)
    if (img.width > maxSide || img.height > maxSide) {
      const s = maxSide / Math.max(img.width, img.height), cv = document.createElement('canvas')
      cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s)
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); source = cv
    }
    const tex = new THREE.Texture(source)
    tex.colorSpace = THREE.NoColorSpace; tex.flipY = true
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
    tex.anisotropy = Math.min(8, this.viewer.renderer.capabilities.getMaxAnisotropy())
    tex.needsUpdate = true
    return { tex, bounds: p.bounds, width: source.width, height: source.height, meta: p }
  }
  _setDrapeUniforms() {
    const sh = this.model.shared, hs = this.products.hs
    if (!sh.uLidarHs) return
    sh.uLidarHs.value = hs.tex; sh.uLidarHsBounds.value.set(hs.bounds[0], hs.bounds[1], hs.bounds[2], hs.bounds[3])
    sh.uLidarMode.value = DRAPE_MODES.indexOf(this.drape.mode); sh.uLidarOpacity.value = this.drape.opacity
    sh.uDzScale.value = this.drape.scale; sh.uDzThreshold.value = this.drape.threshold
    this._uploadDz(this.drape.pair)
  }
  _uploadDz(i) {
    const g = this.products.change[i], sh = this.model.shared; if (!g || !sh.uLidarDz) return
    if (!g.tex) {
      // half float, rows bottom first (DataTexture v = 0 is the bottom), no data as 0 so filtering never invents change
      const half = new Uint16Array(g.w * g.h)
      for (let j = 0; j < g.h; j++) { const s = (g.h - 1 - j) * g.w, d = j * g.w; for (let x = 0; x < g.w; x++) { const v = g.data[s + x]; half[d + x] = THREE.DataUtils.toHalfFloat(v === v ? v : 0) } }
      const tex = new THREE.DataTexture(half, g.w, g.h, THREE.RedFormat, THREE.HalfFloatType)
      tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false
      tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true
      g.tex = tex
    }
    sh.uLidarDz.value = g.tex; sh.uLidarDzBounds.value.set(g.bounds[0], g.bounds[1], g.bounds[2], g.bounds[3])
  }

  // --- drape -------------------------------------------------------------------
  /**
   * Drape on the land surface: 'off' | 'hillshade' | 'change' | 'both' (or 0..3). opacity 0..1; pair an index into
   * catalog.products.change or [a, b] capture ids; scale metres of change at full colour; threshold metres hidden.
   */
  setDrape(mode, { opacity, pair, scale, threshold } = {}) {
    const m = typeof mode === 'number' ? (DRAPE_MODES[mode] || 'off') : (DRAPE_MODES.includes(mode) ? mode : mode === true ? 'both' : 'off')
    this.drape.mode = m
    if (opacity != null) this.drape.opacity = clamp(+opacity || 0, 0, 1)
    if (scale != null && scale > 0) this.drape.scale = +scale
    if (threshold != null && threshold >= 0) this.drape.threshold = +threshold
    const sh = this.model.shared
    if (sh.uLidarMode) { sh.uLidarMode.value = DRAPE_MODES.indexOf(m); sh.uLidarOpacity.value = this.drape.opacity; sh.uDzScale.value = this.drape.scale; sh.uDzThreshold.value = this.drape.threshold; if (sh.uLidarDzMix) sh.uLidarDzMix.value = 1 }
    if (pair != null) this.setPair(pair)
    if (m !== 'off' && !this.isReady) this.ready().catch(e => console.warn('LiDAR products unavailable', e))
    this.viewer.requestRender()
    this.dispatchEvent({ type: 'drape', mode: m, opacity: this.drape.opacity, pair: this.drape.pair })
  }
  /** Fade of the change colours only (0 hidden, 1 full), for the chapter entry animation; setDrape puts it back to 1. */
  setChangeMix(v) {
    const sh = this.model.shared
    if (sh.uLidarDzMix) sh.uLidarDzMix.value = clamp(+v || 0, 0, 1)
    this.viewer.requestRender()
  }
  /** Which change grid drapes: an index into catalog.products.change, or [a, b] capture ids. Loads it on first use. */
  async setPair(pair) {
    await this.ready()
    const list = this.catalog.products.change
    const idx = Array.isArray(pair) ? list.findIndex(p => (p.a === pair[0] && p.b === pair[1]) || (p.a === pair[1] && p.b === pair[0])) : +pair
    if (!(idx >= 0 && idx < list.length)) return null
    this.drape.pair = idx
    if (!this.products.change[idx]) { const g = await this._loadGrid(list[idx]); this.products.change[idx] = this.products.change[idx] || g }
    if (this.drape.pair !== idx) return list[idx]
    this._uploadDz(idx); this.viewer.requestRender()
    this.dispatchEvent({ type: 'drape', mode: this.drape.mode, opacity: this.drape.opacity, pair: idx })
    return list[idx]
  }
  // --- live tiles (LidarTiles, after ready()) ------------------------------------
  /** LidarTiles.grid: a square grid of heights for one capture (see scene/lidarTiles.js). */
  async grid(captureId, centreKm, sizeM, cellM, opts) { await this.ready(); return this.tiles.grid(captureId, centreKm, sizeM, cellM, opts) }
  /** LidarTiles.sampleLine: heights along a polyline for several captures at about 2 m spacing. */
  async sampleLine(captureIds, pointsKm, opts) { await this.ready(); return this.tiles.sampleLine(captureIds, pointsKm, opts) }
  /** LidarTiles.samplePoint: the five point cross (centre, 5 m east, west, north, south) for several captures. */
  async samplePoint(captureIds, pKm, opts) { await this.ready(); return this.tiles.samplePoint(captureIds, pKm, opts) }
  /** LidarTiles.samplePoints: heights of one capture at arbitrary scene points. */
  async samplePoints(captureId, xs, ys, opts) { await this.ready(); return this.tiles.samplePoints(captureId, xs, ys, opts) }
  /** Ground height (m AHD, May 2026 at 64 m) at scene km, or null outside the frame or on no data. */
  sampleZ(x, y) { return cellValueAt(this.products.z, x, y) }
  /** Change (m, later minus earlier) of the draped pair (or the pair index given) at scene km, or null. */
  sampleDz(x, y, pair = this.drape.pair) { return cellValueAt(this.products.change[pair], x, y) }
  capture(id) { return this.catalog ? this.catalog.captures.find(c => c.id === id) || null : null }
  /** Ground height in scene km at x, y from the model grid or the context DEM (the lines and cells drape on it). */
  groundKm(x, y) {
    if (this.overlays) return this.overlays.groundKm(x, y)
    const g = this.model.grid, lod = this.model.lod, px = x * 1000 + this.model.cx, py = y * 1000 + this.model.cy
    if (g && lod) { const loc = g.locate(px, py); if (loc) { const v = g.sample(lod.dem, loc); if (Number.isFinite(v)) return v / 1000 } }
    return this.context && this.context.dem ? this.context._demAt(px, py) / 1000 : 0
  }

  // --- footprints and QA/QC cells ---------------------------------------------
  _densify(pts, maxKm) {
    const out = []
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (i === 0) { out.push(p); continue }
      const q = pts[i - 1], dx = p[0] - q[0], dy = p[1] - q[1], len = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(len / maxKm))
      for (let s = 1; s <= n; s++) out.push([q[0] + dx * s / n, q[1] + dy * s / n])
    }
    return out
  }
  _segments(ring, lift, maxKm = 1.5) {
    const arr = [], d = this._densify(ring, maxKm)
    for (let i = 0; i + 1 < d.length; i++) { const a = d[i], b = d[i + 1]; arr.push(a[0], a[1], this.groundKm(a[0], a[1]) + lift, b[0], b[1], this.groundKm(b[0], b[1]) + lift) }
    return arr
  }
  _line(positions, { color, width = 1.5, opacity = 0.9, dashed = false }) {
    const geo = new LineSegmentsGeometry(); geo.setPositions(positions)
    const mat = new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthWrite: false, dashed, dashSize: 3, gapSize: 2 })
    mat.resolution.set(this.viewer.container.clientWidth, this.viewer.container.clientHeight)
    const obj = new LineSegments2(geo, mat); obj.computeLineDistances(); obj.renderOrder = 2
    this.lineMaterials.push(mat)
    return obj
  }
  /** The eleven capture outlines in the capture colours, draped like the other lines; coincident outlines step inwards so each stays visible. */
  setFootprints(on) {
    this.footprintsOn = !!on
    return this._whenReady(() => {
      if (on && !this.footprintLines) this._buildFootprints()
      if (this.footprintLines) this.footprintLines.visible = this.footprintsOn
      this.viewer.requestRender()
    })
  }
  _buildFootprints() {
    const grp = new THREE.Group(); grp.name = 'lidar-footprints'
    const seen = new Map()
    for (const c of this.catalog.captures) {
      const f = c.footprint; if (!f) continue
      const key = f.map(v => v.toFixed(1)).join(','), dup = seen.get(key) || 0; seen.set(key, dup + 1)
      const d = dup * 0.3, ring = [[f[0] + d, f[1] + d], [f[2] - d, f[1] + d], [f[2] - d, f[3] - d], [f[0] + d, f[3] - d], [f[0] + d, f[1] + d]]
      const obj = this._line(this._segments(ring, 0.04), { color: new THREE.Color(c.color), width: c.available === false ? 1.2 : 1.7, opacity: c.available === false ? 0.6 : 0.92, dashed: c.available === false })
      obj.name = `lidar-footprint-${c.id}`; obj.userData.capture = c.id
      grp.add(obj)
    }
    this.group.add(grp); this.footprintLines = grp
  }
  /** The QA/QC cells OGIA flags (steps, voids, artefacts): flat draped squares, fill rgb(160,82,70) at 0.55 with a thin outline, pickable. */
  setQaqc(on) {
    this.qaqcOn = !!on
    return this._whenReady(() => {
      if (on && !this.qaqcMesh) this._buildQaqc()
      if (this.qaqcMesh) { this.qaqcMesh.visible = this.qaqcOn; this.qaqcLines.visible = this.qaqcOn }
      this.viewer.requestRender()
    })
  }
  _buildQaqc() {
    const cells = this.catalog.qaqc || [], N = 4, lift = 0.025
    const pos = [], idx = [], linePos = []
    cells.forEach((c) => {
      const base = pos.length / 3
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = c.x0 + (c.x1 - c.x0) * i / N, y = c.y0 + (c.y1 - c.y0) * j / N; pos.push(x, y, this.groundKm(x, y) + lift) }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = base + j * (N + 1) + i, b = a + 1, c2 = a + N + 1, d2 = c2 + 1; idx.push(a, b, d2, a, d2, c2) }
      const ring = [[c.x0, c.y0], [c.x1, c.y0], [c.x1, c.y1], [c.x0, c.y1], [c.x0, c.y0]]
      const seg = this._segments(ring, lift + 0.004, 0.3); for (const v of seg) linePos.push(v)
    })
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeBoundingSphere()
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(QAQC_COLOR), transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    const mesh = new THREE.Mesh(geo, mat); mesh.name = 'lidar-qaqc'; mesh.renderOrder = 3; mesh.userData.facesPerCell = N * N * 2
    const lines = this._line(linePos, { color: 0x6e6e6e, width: 1.0, opacity: 0.9 }); lines.name = 'lidar-qaqc-outline'
    this.group.add(mesh); this.group.add(lines); this.qaqcMesh = mesh; this.qaqcLines = lines
    this._applyClipping()
  }
  /** The QA/QC cell under scene km x, y as { kind: 'qaqc', index, cell }, or null. */
  pickQaqc(x, y) {
    const cells = this.catalog ? this.catalog.qaqc || [] : []
    for (let i = 0; i < cells.length; i++) { const c = cells[i]; if (x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1) return { kind: 'qaqc', index: i, cell: c } }
    return null
  }

  // --- patches -----------------------------------------------------------------
  /** Lift (metres) that keeps a patch above the surface footprint (DEM + 15 m) over the grid's bounds, shared by A and B of the same bounds. */
  _liftFor(grid) {
    const key = grid.bounds.map(v => v.toFixed(4)).join(',')
    if (this._liftCache && this._liftCache.key === key) return this._liftCache.lift
    const [x0, y0, x1, y1] = grid.bounds, N = 32; let need = -Infinity
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = x0 + (x1 - x0) * i / N, y = y1 - (y1 - y0) * j / N
      const z = gridValueAt(grid, x, y); if (z == null) continue
      need = Math.max(need, this.groundKm(x, y) * 1000 + FOOTPRINT_LIFT_M - z)
    }
    const lift = clamp((Number.isFinite(need) ? need : 0) + PATCH_LIFT_MIN_M, PATCH_LIFT_MIN_M, PATCH_LIFT_MAX_M)
    this._liftCache = { key, lift }
    return lift
  }
  /**
   * Build a patch from a grid (LidarTiles.grid result) in style 'hs' | 'md' | 'tint' | 'contours' | 'slope'.
   * options: { slot: 'A' | 'B', ramp (tint), range: [lo, hi] shared with the other patch, interval: 'auto' | metres (contours) }.
   * Resolves the handle { slot, mesh, capture, grid, style, legend: { kind, lo, hi, interval, lines, classes, ramp, cellM }, liftM, ms }.
   */
  async buildPatch(captureId, grid, style = 'hs', options = {}) {
    await this.ready()
    if (!grid || !grid.data || grid.w * grid.h > MAX_CELLS) throw new RangeError('buildPatch needs a grid from LidarTiles.grid')
    if (!PATCH_STYLES.includes(style)) style = 'hs'
    const t0 = performance.now()
    let slot = options.slot === 'A' || options.slot === 'B' ? options.slot : (!this.patches.A ? 'A' : !this.patches.B ? 'B' : (this.patches.A.capture === captureId ? 'A' : 'B'))
    const other = this.patches[slot === 'A' ? 'B' : 'A']
    const range = options.range || (other && other.style === style && style === 'tint' && Number.isFinite(other.legend.lo) ? [other.legend.lo, other.legend.hi] : null)
    const ramp = options.ramp && RAMPS[options.ramp] ? options.ramp : (other && other.legend.ramp) || 'terrain'
    const painted = paintTerrain(grid.data, grid.w, grid.h, grid.cell, grid.cell, style, { ramp, range })
    if (!painted) throw new Error('the grid has no data to paint')
    await yieldFrame()
    // geometry: the plane sits at the grid centre under the model root, so the vertical exaggeration applies
    const liftM = this._liftFor(grid), sizeKm = grid.size / 1000
    const geo = new THREE.PlaneGeometry(sizeKm, sizeKm, grid.w - 1, grid.h - 1)
    const filled = fillHoles(grid.data, grid.w, grid.h), pos = geo.attributes.position
    for (let k = 0; k < grid.w * grid.h; k++) pos.setZ(k, filled[k] / 1000 + liftM / 1000)
    pos.needsUpdate = true; geo.computeBoundingBox(); geo.computeBoundingSphere()
    await yieldFrame()
    geo.boundsTree = new MeshBVH(geo)
    const tex = new THREE.CanvasTexture(painted.canvas)
    tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter
    tex.anisotropy = Math.min(8, this.viewer.renderer.capabilities.getMaxAnisotropy())
    const mat = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, transparent: false, opacity: 1 })
    const mesh = new THREE.Mesh(geo, mat); mesh.name = `lidar-patch-${slot}`; mesh.renderOrder = 4
    mesh.position.set((grid.bounds[0] + grid.bounds[2]) / 2, (grid.bounds[1] + grid.bounds[3]) / 2, 0)
    mesh.castShadow = false; mesh.receiveShadow = false
    const handle = { slot, mesh, material: mat, tex, canvas: painted.canvas, capture: captureId, grid, style, liftM, heatTex: null, contours: null,
      legend: { kind: style, lo: painted.lo, hi: painted.hi, min: painted.min, max: painted.max, interval: null, lines: 0, classes: style === 'slope' ? SLOPE_LABELS.map((label, i) => ({ label, color: SLOPE_COLORS[i] })) : null, ramp: style === 'tint' ? ramp : null, cellM: grid.cell, unit: style === 'slope' ? '%' : 'm AHD' } }
    if (style === 'contours') {
      const { levels, interval } = contourLevels({ min: painted.min, max: painted.max, lo: painted.lo, hi: painted.hi }, options.interval || 'auto')
      handle.legend.interval = interval; handle.legend.lines = levels.length
      handle.contours = this._contourLines(grid, filled, levels, interval, slot, liftM)
      for (const o of handle.contours) mesh.add(o)
    }
    this._disposePatch(this.patches[slot])
    this.patches[slot] = handle
    this.patchGroup.add(mesh)
    this._applyClipping()
    this.setCompare(this.patches.A, this.patches.B, this.compare)
    handle.ms = Math.round(performance.now() - t0)
    this.dispatchEvent({ type: 'patches', slot, handle })
    this.viewer.requestRender()
    return handle
  }
  /** Contour lines in patch local km (child objects of the mesh): index lines every fifth interval in the role's colours. */
  _contourLines(grid, filled, levels, interval, slot, liftM) {
    const role = slot === 'B' ? 'b' : 'a', colours = CONTOUR_COLORS[role]
    const half = grid.size / 2000, step = grid.cell / 1000, zAt = (i, j) => {
      const i0 = clamp(Math.floor(i), 0, grid.w - 2), j0 = clamp(Math.floor(j), 0, grid.h - 2), tx = clamp(i - i0, 0, 1), ty = clamp(j - j0, 0, 1), k = j0 * grid.w + i0
      return (filled[k] * (1 - tx) + filled[k + 1] * tx) * (1 - ty) + (filled[k + grid.w] * (1 - tx) + filled[k + grid.w + 1] * tx) * ty
    }
    const index = [], plain = []
    for (const level of levels) {
      const isIndex = Math.round(level / interval) % 5 === 0, arr = isIndex ? index : plain
      for (const path of contourSegments(filled, grid.w, grid.h, level)) {
        for (let q = 0; q + 1 < path.length; q++) {
          const a = path[q], b = path[q + 1]
          arr.push(-half + a[0] * step, half - a[1] * step, (zAt(a[0], a[1]) + liftM + 0.5) / 1000, -half + b[0] * step, half - b[1] * step, (zAt(b[0], b[1]) + liftM + 0.5) / 1000)
        }
      }
    }
    const out = []
    if (plain.length) { const o = this._line(plain, { color: rgb(colours.line), width: 0.9, opacity: 0.85 }); o.name = 'contours'; out.push(o) }
    if (index.length) { const o = this._line(index, { color: rgb(colours.index), width: 1.8, opacity: 1 }); o.name = 'contours-index'; out.push(o) }
    for (const o of out) o.renderOrder = 6
    return out
  }
  /** A over B: the solid patch draws as it is, the other as a ghost (ghost / 100 opacity, no depth write) rendered after it. */
  setCompare(a, b, { solid = 'A', ghost = 50 } = {}) {
    this.compare = { solid: solid === 'B' ? 'B' : 'A', ghost: clamp(+ghost || 0, 0, 100) }
    const solidH = this.compare.solid === 'B' ? b : a, ghostH = this.compare.solid === 'B' ? a : b
    for (const h of [a, b]) if (h) h.mesh.visible = false
    if (solidH) {
      solidH.mesh.visible = true; solidH.material.transparent = false; solidH.material.opacity = 1; solidH.material.depthWrite = true; solidH.mesh.renderOrder = 4
      if (solidH.contours) for (const o of solidH.contours) { o.material.opacity = o.name === 'contours' ? 0.85 : 1 }
    }
    if (ghostH) {
      const op = this.compare.ghost / 100
      ghostH.mesh.visible = op > 0; ghostH.material.transparent = true; ghostH.material.opacity = op; ghostH.material.depthWrite = false; ghostH.mesh.renderOrder = 5
      if (ghostH.contours) for (const o of ghostH.contours) { o.material.opacity = (o.name === 'contours' ? 0.85 : 1) * op }
    }
    this.viewer.requestRender()
    this.dispatchEvent({ type: 'compare', solid: this.compare.solid, ghost: this.compare.ghost })
  }
  _disposePatch(h) {
    if (!h) return
    this.patchGroup.remove(h.mesh)
    if (h.contours) for (const o of h.contours) { o.geometry.dispose(); o.material.dispose(); const i = this.lineMaterials.indexOf(o.material); if (i >= 0) this.lineMaterials.splice(i, 1) }
    h.mesh.geometry.dispose(); h.material.dispose(); h.tex.dispose(); if (h.heatTex) h.heatTex.dispose()
    for (const s of ['A', 'B']) if (this.patches[s] === h) this.patches[s] = null
  }
  clearPatches() {
    this.clearHeat()
    this._disposePatch(this.patches.A); this._disposePatch(this.patches.B)
    this._liftCache = null
    this.viewer.requestRender(); this.dispatchEvent({ type: 'patches', slot: null, handle: null })
  }
  _applyClipping() {
    const planes = this.model.clipPlanes, cp = planes && planes.length ? planes : null
    for (const h of [this.patches.A, this.patches.B]) if (h) { h.material.clippingPlanes = cp; h.material.needsUpdate = true; if (h.contours) for (const o of h.contours) o.material.clippingPlanes = cp }
    if (this.heatQuad) { this.heatQuad.material.clippingPlanes = cp; this.heatQuad.material.needsUpdate = true }
    if (this.qaqcMesh) { this.qaqcMesh.material.clippingPlanes = cp; this.qaqcMesh.material.needsUpdate = true }
  }

  // --- heat map ----------------------------------------------------------------
  /**
   * Change across captures on matching grids ({ id: LidarTiles.grid result }, same centre, size and cell).
   * metric 'net' (each cell's own first and last capture) | 'rate' (least squares slope, m/year, three captures or
   * more) | 'pair' ([a, b] later minus earlier) | 'tilt' (gradient of the smoothed net change, %).
   * Returns { metric, values, w, h, bounds, cell, unit, scale, threshold, hideSmall, stats, places, epochs }.
   */
  heat(gridsByCapture, { metric = 'net', threshold = 0.05, rateThreshold = 0.01, tiltThreshold = 0.5, hideSmall = true, pair = null } = {}) {
    if (!this.catalog) throw new Error('call ready() first')
    const byId = Object.fromEntries(this.catalog.captures.map(c => [c.id, c]))
    let epochs = Object.keys(gridsByCapture).filter(id => gridsByCapture[id] && gridsByCapture[id].data && byId[id]).map(id => ({ id, label: byId[id].label, mid: Date.parse(byId[id].mid) })).sort((a, b) => a.mid - b.mid)
    if (metric === 'pair') {
      const ids = pair && pair.length === 2 ? pair : epochs.length >= 2 ? [epochs[0].id, epochs[epochs.length - 1].id] : []
      epochs = epochs.filter(e => ids.includes(e.id))
    }
    if (epochs.length < 2) throw new Error('the heat map needs two captures or more with grids')
    const ref = gridsByCapture[epochs[0].id], { w, h, bounds, cell } = ref
    for (const e of epochs) { const g = gridsByCapture[e.id]; if (g.w !== w || g.h !== h || g.bounds.some((v, i) => Math.abs(v - bounds[i]) > 1e-6)) throw new Error(`grid for ${e.id} does not match ${epochs[0].id}`) }
    const grids = Object.fromEntries(epochs.map(e => [e.id, gridsByCapture[e.id].data]))
    const thr = metric === 'rate' ? rateThreshold : metric === 'tilt' ? tiltThreshold : threshold
    const minScale = metric === 'rate' ? 0.01 : metric === 'tilt' ? 0.5 : 0.1
    const R = computeHeat(epochs, grids, w, h, metric, thr, { x: cell, y: cell }, minScale)
    const unit = metric === 'rate' ? 'm/year' : metric === 'tilt' ? '%' : 'm'
    const step = cell / 1000
    const place = (s) => ({ x: bounds[0] + s.i * step, y: bounds[3] - s.j * step, i: s.i, j: s.j, value: s.v, smoothed: s.sv, captures: [epochs[R.firstCapture[s.k]].id, epochs[R.lastCapture[s.k]].id], first: epochs[R.firstCapture[s.k]].label, last: epochs[R.lastCapture[s.k]].label })
    const places = [...R.spotsLow, ...R.spotsHigh].sort((p, q) => Math.abs(q.sv) - Math.abs(p.sv)).slice(0, 6).map(place)
    const valid = R.valid
    const stats = { comparable: valid, cells: R.n, pct: R.n ? 100 * valid / R.n : 0, mean: R.mean, lowerPct: valid ? 100 * R.low / valid : 0, risePct: valid ? 100 * R.high / valid : 0, lower: R.low, rise: R.high, min: R.min, max: R.max, noiseFloor: R.noiseFloor,
      dateCombos: R.periods.map(p => ({ ...p, pct: valid ? 100 * p.cells / valid : 0 })).sort((p, q) => q.cells - p.cells) }
    return { metric, values: R.val, count: R.cnt, w, h, bounds, cell, unit, scale: R.scale, threshold: thr, hideSmall, stats, places, epochs: epochs.map(e => e.id) }
  }
  /** Paint a heat result onto the B patch (or A, or a flat quad draped on the 64 m surface) at the given opacity. */
  paintHeat(result, opacity = 0.85) {
    this.clearHeat()
    const cv = document.createElement('canvas'); cv.width = result.w; cv.height = result.h
    const ctx = cv.getContext('2d'), img = ctx.createImageData(result.w, result.h), px = img.data
    for (let k = 0; k < result.values.length; k++) {
      const v = result.values[k]; if (!Number.isFinite(v)) continue
      const c = heatColor(v, result.scale, result.threshold, result.hideSmall, result.metric), o = k * 4
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = c[3]
    }
    ctx.putImageData(img, 0, 0)
    // the B patch when it is on screen (a ghost at 0 is not), else A, else a flat quad draped on the 64 m surface
    const overlaps = (h) => h && h.mesh.visible && h.grid.bounds[0] < result.bounds[2] && h.grid.bounds[2] > result.bounds[0] && h.grid.bounds[1] < result.bounds[3] && h.grid.bounds[3] > result.bounds[1]
    const target = overlaps(this.patches.B) ? this.patches.B : overlaps(this.patches.A) ? this.patches.A : null
    if (target) {
      const base = target.canvas, comp = document.createElement('canvas'); comp.width = base.width; comp.height = base.height
      const c2 = comp.getContext('2d'); c2.drawImage(base, 0, 0)
      const pb = target.grid.bounds, W = base.width, H = base.height, rb = result.bounds
      const dx = (rb[0] - pb[0]) / (pb[2] - pb[0]) * W, dy = (pb[3] - rb[3]) / (pb[3] - pb[1]) * H, dw = (rb[2] - rb[0]) / (pb[2] - pb[0]) * W, dh = (rb[3] - rb[1]) / (pb[3] - pb[1]) * H
      c2.globalAlpha = clamp(opacity, 0, 1); c2.imageSmoothingEnabled = true; c2.drawImage(cv, dx, dy, dw, dh)
      const tex = new THREE.CanvasTexture(comp); tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = target.tex.anisotropy
      target.heatTex = tex; target.material.map = tex
      this.heatState = { result, opacity, target: target.slot }
    } else {
      const N = 32, [x0, y0, x1, y1] = result.bounds
      const lattice = { data: new Float32Array((N + 1) * (N + 1)), w: N + 1, h: N + 1, bounds: result.bounds }
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * i / N, y = y1 - (y1 - y0) * j / N; const z = this.sampleZ(x, y); lattice.data[j * (N + 1) + i] = z == null ? NaN : z }
      const liftM = this._liftFor(lattice) + 1, filled = fillHoles(lattice.data, N + 1, N + 1)
      const geo = new THREE.PlaneGeometry(x1 - x0, y1 - y0, N, N), pos = geo.attributes.position
      for (let k = 0; k < (N + 1) * (N + 1); k++) pos.setZ(k, (filled[k] + liftM) / 1000)
      pos.needsUpdate = true; geo.computeBoundingSphere()
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: clamp(opacity, 0, 1), depthWrite: false, side: THREE.DoubleSide })
      const mesh = new THREE.Mesh(geo, mat); mesh.name = 'lidar-heat'; mesh.renderOrder = 6; mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0)
      this.patchGroup.add(mesh); this.heatQuad = mesh
      this.heatState = { result, opacity, target: 'quad' }
      this._applyClipping()
    }
    this.viewer.requestRender(); this.dispatchEvent({ type: 'heat', result })
    return this.heatState
  }
  clearHeat() {
    for (const h of [this.patches.A, this.patches.B]) if (h && h.heatTex) { h.material.map = h.tex; h.heatTex.dispose(); h.heatTex = null }
    if (this.heatQuad) { this.patchGroup.remove(this.heatQuad); this.heatQuad.geometry.dispose(); this.heatQuad.material.map.dispose(); this.heatQuad.material.dispose(); this.heatQuad = null }
    if (this.heatState) { this.heatState = null; this.dispatchEvent({ type: 'heat', result: null }) }
    this.viewer.requestRender()
  }

  // --- measuring and picking ---------------------------------------------------
  /** Height (m AHD) at scene km from the solid patch, then the other patch, then the 64 m product; null when unknown. */
  heightAt(x, y) {
    const order = this.compare.solid === 'B' ? ['B', 'A'] : ['A', 'B']
    for (const s of order) { const h = this.patches[s]; if (h) { const z = gridValueAt(h.grid, x, y); if (z != null) return z } }
    return this.sampleZ(x, y)
  }
  /** Distance between two scene km points in metres: { direct, horizontal, vertical } (vertical and direct use the LiDAR heights; vertical null when unknown). */
  distance(aKm, bKm) {
    const horizontal = Math.hypot(bKm[0] - aKm[0], bKm[1] - aKm[1]) * 1000
    const za = this.heightAt(aKm[0], aKm[1]), zb = this.heightAt(bKm[0], bKm[1])
    const vertical = za != null && zb != null ? zb - za : null
    return { direct: vertical != null ? Math.hypot(horizontal, vertical) : horizontal, horizontal, vertical }
  }
  /** Planar area of a polygon ([[x, y], ...] scene km) in square metres. */
  planarArea(polygonKm) {
    let s = 0; const n = polygonKm.length
    for (let i = 0, j = n - 1; i < n; j = i++) s += (polygonKm[j][0] * polygonKm[i][1] - polygonKm[i][0] * polygonKm[j][1])
    return Math.abs(s) / 2 * 1e6
  }
  /** What a ray lands on: { kind: 'patch', slot, capture, point, distance, z } or { kind: 'qaqc', index, cell, point, distance }, or null. */
  pick(raycaster) {
    const objs = []
    for (const s of ['A', 'B']) { const h = this.patches[s]; if (h && h.mesh.visible) objs.push(h.mesh) }
    if (this.qaqcMesh && this.qaqcMesh.visible) objs.push(this.qaqcMesh)
    if (!objs.length) return null
    const prev = raycaster.firstHitOnly; raycaster.firstHitOnly = false
    const hits = raycaster.intersectObjects(objs, false); raycaster.firstHitOnly = prev
    const planes = this.model.clipPlanes || []
    for (const hit of hits) {
      let clipped = false; for (const p of planes) if (p.distanceToPoint(hit.point) < -1e-6) { clipped = true; break } if (clipped) continue
      if (hit.object === this.qaqcMesh) { const index = Math.floor(hit.faceIndex / this.qaqcMesh.userData.facesPerCell); return { kind: 'qaqc', index, cell: this.catalog.qaqc[index], point: hit.point, distance: hit.distance } }
      const h = this.patches.A && hit.object === this.patches.A.mesh ? this.patches.A : this.patches.B
      const z = gridValueAt(h.grid, hit.point.x, hit.point.y); if (z == null) continue   // a hidden (no data) triangle
      return { kind: 'patch', slot: h.slot, capture: h.capture, point: hit.point, distance: hit.distance, z }
    }
    return null
  }

  // --- state ---------------------------------------------------------------------
  /** Chapter hook: null clears everything; { drape, opacity, pair, footprints, qaqc, keepPatches } applies that state (products load on demand). */
  applyChapterState(st) {
    if (!st) { this.reset(); return }
    if (!st.keepPatches) this.clearPatches()
    this.setDrape(st.drape == null ? 'off' : st.drape, { opacity: st.opacity, pair: st.pair, scale: st.scale, threshold: st.threshold })
    this.setFootprints(!!st.footprints); this.setQaqc(!!st.qaqc)
  }
  reset() {
    this.clearPatches()
    this.setDrape('off', { opacity: 1, scale: DZ_SCALE_M, threshold: DZ_THRESHOLD_M })
    this.drape.pair = 0
    if (this.footprintLines) this.footprintLines.visible = false; this.footprintsOn = false
    if (this.qaqcMesh) { this.qaqcMesh.visible = false; this.qaqcLines.visible = false } this.qaqcOn = false
    this.viewer.requestRender()
  }
  /** Current state for the URL and the tab. */
  getState() { return { drape: this.drape.mode, opacity: this.drape.opacity, pair: this.drape.pair, footprints: this.footprintsOn, qaqc: this.qaqcOn, patches: ['A', 'B'].map(s => this.patches[s] ? { slot: s, capture: this.patches[s].capture, style: this.patches[s].style, size: this.patches[s].grid.size, cell: this.patches[s].grid.cell, centre: [(this.patches[s].grid.bounds[0] + this.patches[s].grid.bounds[2]) / 2, (this.patches[s].grid.bounds[1] + this.patches[s].grid.bounds[3]) / 2] } : null), compare: { ...this.compare }, heat: this.heatState ? { metric: this.heatState.result.metric, opacity: this.heatState.opacity } : null } }
  dispose() {
    this.reset()
    if (this.footprintLines) { this.footprintLines.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose() }); this.group.remove(this.footprintLines); this.footprintLines = null }
    if (this.qaqcMesh) { this.qaqcMesh.geometry.dispose(); this.qaqcMesh.material.dispose(); this.qaqcLines.geometry.dispose(); this.qaqcLines.material.dispose(); this.group.remove(this.qaqcMesh); this.group.remove(this.qaqcLines); this.qaqcMesh = this.qaqcLines = null }
    const sh = this.model.shared
    if (sh.uLidarHs) { sh.uLidarHs.value = null; sh.uLidarDz.value = null; sh.uLidarMode.value = 0 }
    if (this.products.hs) this.products.hs.tex.dispose()
    for (const g of this.products.change) if (g && g.tex) g.tex.dispose()
    this.products = { hs: null, z: null, change: [] }
    if (this.tiles) this.tiles.dispose()
    this.model.removeEventListener('change', this._onModelChange)
    this._ro.disconnect(); this.lineMaterials.length = 0
    this.model.root.remove(this.group)
    this._ready = null; this.catalog = null
  }
}
