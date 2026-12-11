// Web Worker: a weighted kernel density grid for one point set (the water explorer's heat maps, D14.2), coloured
// through a ramp and returned as RGBA pixels. Units are scene km. The grid spans the overlay fill bounds with row 0 at
// y0 (the south) and column 0 at x0, the same pixel space as OverlayLayer's fill canvas, so the main thread can draw the
// result straight into that canvas and it drapes on the terrain and the footprint with the other fills.
self.onmessage = (e) => {
  const { id, xs, ys, w, x0, y0, x1, y1, W, H, radiusKm, stops } = e.data
  try {
    const t0 = performance.now()
    const { dens, used } = density({ xs, ys, w, x0, y0, x1, y1, W, H, radiusKm })
    const { rgba, p98, max, cells } = paint(dens, W, H, stops)
    self.postMessage({ id, rgba, W, H, p98, max, cells, points: used, ms: performance.now() - t0 }, [rgba.buffer])
  } catch (err) {
    self.postMessage({ id, error: String(err && err.stack || err) })
  }
}

/**
 * Gaussian splats: every point with a positive weight adds weight x exp(-d² / 2σ²) to the cells within the radius
 * (σ = radius / 2, so the kernel has fallen to 14 % at its edge). The sum is not normalised; the painter scales it
 * to the 98th percentile, so only the relative density matters.
 */
function density({ xs, ys, w, x0, y0, x1, y1, W, H, radiusKm }) {
  const cell = (x1 - x0) / W, cellY = (y1 - y0) / H
  const rc = radiusKm / cell, R = Math.max(1, Math.ceil(rc)), sigma = Math.max(0.5, rc / 2), r2 = rc * rc
  const size = 2 * R + 1, K = new Float32Array(size * size)
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d2 = i * i + j * j; K[(j + R) * size + (i + R)] = d2 <= r2 ? Math.exp(-d2 / (2 * sigma * sigma)) : 0 }
  const dens = new Float32Array(W * H)
  let used = 0
  for (let p = 0, n = xs.length; p < n; p++) {
    const wt = w[p]; if (!(wt > 0)) continue
    const cx = Math.floor((xs[p] - x0) / cell), cy = Math.floor((ys[p] - y0) / cellY)
    if (cx < -R || cy < -R || cx >= W + R || cy >= H + R) continue
    used++
    for (let j = -R; j <= R; j++) {
      const yy = cy + j; if (yy < 0 || yy >= H) continue
      const row = yy * W, krow = (j + R) * size
      for (let i = -R; i <= R; i++) {
        const xx = cx + i; if (xx < 0 || xx >= W) continue
        const k = K[krow + i + R]; if (k > 0) dens[row + xx] += wt * k
      }
    }
  }
  return { dens, used }
}

/** Scale the density to its 98th percentile (positive cells, through a 4096 bin histogram on a square root scale) and colour it through the stops. */
function paint(dens, W, H, stops) {
  let max = 0, cells = 0
  for (let i = 0, n = dens.length; i < n; i++) { const v = dens[i]; if (v > 0) { cells++; if (v > max) max = v } }
  let p98 = max
  if (cells > 0 && max > 0) {
    const B = 4096, hist = new Uint32Array(B), s = Math.sqrt(max)
    for (let i = 0, n = dens.length; i < n; i++) { const v = dens[i]; if (v > 0) hist[Math.min(B - 1, Math.floor(Math.sqrt(v) / s * B))]++ }
    let acc = 0; const target = cells * 0.98
    for (let b = 0; b < B; b++) { acc += hist[b]; if (acc >= target) { const q = (b + 1) / B * s; p98 = q * q; break } }
  }
  const lut = buildLut(stops, 256), rgba = new Uint8ClampedArray(W * H * 4), inv = p98 > 0 ? 255 / p98 : 0
  for (let i = 0, n = dens.length; i < n; i++) {
    const v = dens[i]; if (!(v > 0)) continue
    const k = Math.min(255, Math.round(v * inv)) * 4, o = i * 4
    rgba[o] = lut[k]; rgba[o + 1] = lut[k + 1]; rgba[o + 2] = lut[k + 2]; rgba[o + 3] = lut[k + 3]
  }
  return { rgba, p98, max, cells }
}

/** stops: [[ratio, r, g, b, a 0..1], ...] in ratio order, interpolated linearly in every channel (alpha included). */
function buildLut(stops, n) {
  const lut = new Uint8ClampedArray(n * 4)
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    let a = stops[0], b = stops[stops.length - 1]
    for (let s = 0; s + 1 < stops.length; s++) if (t >= stops[s][0] && t <= stops[s + 1][0]) { a = stops[s]; b = stops[s + 1]; break }
    const f = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0
    for (let c = 0; c < 4; c++) { const v = a[c + 1] + (b[c + 1] - a[c + 1]) * f; lut[i * 4 + c] = c === 3 ? Math.round(v * 255) : Math.round(v) }
  }
  return lut
}
