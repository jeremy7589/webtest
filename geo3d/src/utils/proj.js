// Map projections for the LiDAR tiles, closed form and dependency free: GDA94 / MGA zone 55 (Transverse Mercator on
// GRS80, Krueger series to the fourth order in n, better than 0.1 mm across the zone) both ways, and Web Mercator both
// ways. The LiDAR sampler projects up to a million grid points per patch, too many for proj4 on the main thread; the
// proj4 based toMga and toLonLat in scene/context.js stay for everything else.
const A = 6378137, F = 1 / 298.257222101
const N = F / (2 - F), N2 = N * N, N3 = N2 * N, N4 = N3 * N
const ECC = 2 * Math.sqrt(N) / (1 + N)                        // first eccentricity, exactly 2 sqrt(n) / (1 + n)
const AA = A / (1 + N) * (1 + N2 / 4 + N4 / 64)               // rectifying radius
const ALPHA = [N / 2 - 2 * N2 / 3 + 5 * N3 / 16 + 41 * N4 / 180, 13 * N2 / 48 - 3 * N3 / 5 + 557 * N4 / 1440, 61 * N3 / 240 - 103 * N4 / 140, 49561 * N4 / 161280]
const BETA = [N / 2 - 2 * N2 / 3 + 37 * N3 / 96 - N4 / 360, N2 / 48 + N3 / 15 - 437 * N4 / 1440, 17 * N3 / 480 - 37 * N4 / 840, 4397 * N4 / 161280]
const DELTA = [2 * N - 2 * N2 / 3 - 2 * N3 + 116 * N4 / 45, 7 * N2 / 3 - 8 * N3 / 5 - 227 * N4 / 45, 56 * N3 / 15 - 136 * N4 / 35, 4279 * N4 / 630]
const D2R = Math.PI / 180, R2D = 180 / Math.PI

/** MGA (UTM south) constants; zone 55 has its central meridian at 147 degrees east. */
export const MGA = { k0: 0.9996, falseE: 500000, falseN: 10000000, zone: 55 }
const lon0 = (zone) => (zone * 6 - 183) * D2R

/** Longitude and latitude (degrees) to MGA eastings and northings (metres) in the given zone (default 55). */
export function tmForward(lon, lat, zone = MGA.zone) {
  const phi = lat * D2R, dl = lon * D2R - lon0(zone)
  const s = Math.sin(phi)
  const t = Math.sinh(Math.atanh(s) - ECC * Math.atanh(ECC * s))
  const xi0 = Math.atan2(t, Math.cos(dl)), eta0 = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t))
  let xi = xi0, eta = eta0
  for (let j = 1; j <= 4; j++) { const a = ALPHA[j - 1]; xi += a * Math.sin(2 * j * xi0) * Math.cosh(2 * j * eta0); eta += a * Math.cos(2 * j * xi0) * Math.sinh(2 * j * eta0) }
  return [MGA.falseE + MGA.k0 * AA * eta, MGA.falseN + MGA.k0 * AA * xi]
}

/** MGA eastings and northings (metres) to longitude and latitude (degrees). */
export function tmInverse(E, Nn, zone = MGA.zone) {
  const xi = (Nn - MGA.falseN) / (MGA.k0 * AA), eta = (E - MGA.falseE) / (MGA.k0 * AA)
  let xi0 = xi, eta0 = eta
  for (let j = 1; j <= 4; j++) { const b = BETA[j - 1]; xi0 -= b * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); eta0 -= b * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta) }
  const chi = Math.asin(Math.sin(xi0) / Math.cosh(eta0))
  let phi = chi
  for (let j = 1; j <= 4; j++) phi += DELTA[j - 1] * Math.sin(2 * j * chi)
  const lam = lon0(zone) + Math.atan2(Math.sinh(eta0), Math.cos(xi0))
  return [lam * R2D, phi * R2D]
}

/** Web Mercator (EPSG:3857) metres from longitude and latitude (degrees), and back. */
export const WM_R = 6378137
export function toWebMercator(lon, lat) { return [WM_R * lon * D2R, WM_R * Math.atanh(Math.sin(lat * D2R))] }
export function fromWebMercator(x, y) { return [x / WM_R * R2D, Math.atan(Math.sinh(y / WM_R)) * R2D] }

/** The LiDAR products are relative to this MGA55 point (lidar.json crs); the model centre is within 2 cm of it. */
export const LIDAR_CX = 780500.3, LIDAR_CY = 7120251.5
export function sceneToMga(xKm, yKm, cx = LIDAR_CX, cy = LIDAR_CY) { return [xKm * 1000 + cx, yKm * 1000 + cy] }
export function mgaToScene(E, Nn, cx = LIDAR_CX, cy = LIDAR_CY) { return [(E - cx) / 1000, (Nn - cy) / 1000] }
export function sceneToLonLat(xKm, yKm, cx = LIDAR_CX, cy = LIDAR_CY) { return tmInverse(xKm * 1000 + cx, yKm * 1000 + cy) }
export function lonLatToScene(lon, lat, cx = LIDAR_CX, cy = LIDAR_CY) { const [E, Nn] = tmForward(lon, lat); return mgaToScene(E, Nn, cx, cy) }
export function sceneToWebMercator(xKm, yKm, cx = LIDAR_CX, cy = LIDAR_CY) { const [lon, lat] = sceneToLonLat(xKm, yKm, cx, cy); return toWebMercator(lon, lat) }
export function webMercatorToScene(x, y, cx = LIDAR_CX, cy = LIDAR_CY) { const [lon, lat] = fromWebMercator(x, y); return lonLatToScene(lon, lat, cx, cy) }

/** Ground metres per Web Mercator metre at a latitude (degrees): the tiles are 1 m in Web Mercator, about 0.89 m on the ground here. */
export function groundFactor(lat) { return Math.cos(lat * D2R) }
