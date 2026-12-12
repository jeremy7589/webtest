// Place search shared by the bore search and the LiDAR tools: the towns in the app's own data answer first and without
// the network; then the ArcGIS World geocoder (suggest, then findAddressCandidates) with the same Queensland bias the
// owner's bore search tool uses; and the Queensland cadastre for a Lot/Plan. Every result is { label, lon, lat, source }.
import { TOWNS } from '../data/formations.js'

const GEOCODER = 'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer'
const CADASTRE = 'https://spatial-gis.information.qld.gov.au/arcgis/rest/services/PlanningCadastre/LandParcelPropertyFramework/MapServer/4/query'
const BIAS = [150, -26.5]   // longitude, latitude: the middle of the Surat CMA
const SUFFIX = ', Queensland'

let towns = TOWNS.map(t => ({ name: t.name, lon: t.lon, lat: t.lat }))
/** Replace the town list with the app's own (name, lon, lat), so the packed OGIA towns answer first. */
export function setTowns(list) {
  const ok = (Array.isArray(list) ? list : []).filter(t => t && t.name && Number.isFinite(t.lon) && Number.isFinite(t.lat))
  if (ok.length) towns = ok
}
/** The towns that answer without the network ({ name, lon, lat }), for a fallback list when the geocoder is down. */
export function townList() { return towns.slice() }
const norm = (s) => String(s || '').trim().toLowerCase().replace(/,\s*(queensland|qld)\s*$/i, '').replace(/\s+/g, ' ')

/** The towns matching typed text, instantly and without the network: the same rows suggest() puts first. */
export function townMatches(text, limit = 6) {
  const q = norm(text); if (!q) return []
  const starts = towns.filter(t => norm(t.name).startsWith(q))
  const within = towns.filter(t => !starts.includes(t) && norm(t.name).includes(q))
  return [...starts, ...within].slice(0, limit).map(t => ({ label: `${t.name}${SUFFIX}`, lon: t.lon, lat: t.lat, source: 'town' }))
}

async function getJson(url, { signal, timeout = 8000 } = {}) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout)
  if (signal) signal.addEventListener('abort', () => ctl.abort(), { once: true })
  try {
    const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const j = await r.json(); if (j && j.error) throw new Error(j.error.message || 'service error')
    return j
  } finally { clearTimeout(t) }
}

/**
 * Suggestions for a typed place: towns first (instant), then up to `limit` geocoder suggestions. Each is
 * { label, source: 'town' | 'arcgis', lon?, lat?, magicKey? }; pass one to find() to resolve it.
 */
export async function suggest(text, { signal, limit = 6 } = {}) {
  const local = townMatches(text, limit)
  const q = String(text || '').trim()
  if (q.length < 3) return local
  let remote = []
  try {
    const p = new URLSearchParams({ f: 'json', text: `${q}${SUFFIX}`, location: BIAS.join(','), countryCode: 'AU', maxSuggestions: String(limit) })
    const j = await getJson(`${GEOCODER}/suggest?${p}`, { signal })
    remote = (j.suggestions || []).filter(s => !s.isCollection && s.text).map(s => ({ label: s.text, magicKey: s.magicKey, source: 'arcgis' }))
  } catch (e) { if (e.name === 'AbortError') throw e }
  const seen = new Set(local.map(s => norm(s.label)))
  return [...local, ...remote.filter(s => !seen.has(norm(s.label)))].slice(0, Math.max(limit, local.length))
}

/**
 * Resolve typed text or a suggestion to { label, lon, lat, source }, or null when nothing is found. A town name
 * answers without the network; otherwise findAddressCandidates with the suggestion's magicKey (or the text plus
 * ", Queensland"), one candidate, Australia only, WGS84.
 */
export async function find(textOrSuggestion, { signal } = {}) {
  const s = typeof textOrSuggestion === 'string' ? { label: textOrSuggestion } : (textOrSuggestion || {})
  if (Number.isFinite(s.lon) && Number.isFinite(s.lat)) return { label: s.label || `${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}`, lon: s.lon, lat: s.lat, source: s.source || 'town' }
  const text = String(s.label || '').trim(); if (!text) return null
  if (!s.magicKey) { const t = townMatches(text, 1); if (t.length && norm(t[0].label) === norm(text)) return t[0] }
  const p = new URLSearchParams({ f: 'json', SingleLine: s.magicKey ? text : `${text}${SUFFIX}`, maxLocations: '1', countryCode: 'AU', outFields: '*', outSR: '4326', location: BIAS.join(',') })
  if (s.magicKey) p.set('magicKey', s.magicKey)
  const j = await getJson(`${GEOCODER}/findAddressCandidates?${p}`, { signal })
  const c = (j.candidates || [])[0]
  if (!c || !c.location || !Number.isFinite(c.location.x) || !Number.isFinite(c.location.y)) return null
  // a state or country centroid for a place the geocoder does not know is not a find (the state suffix invites it): say nothing was found
  const type = String((c.attributes || {}).Addr_type || ''), address = String(c.address || ''), head = address.split(',')[0].trim()
  const broad = /^(Region|Country|Territory|Subregion)$/i.test(type) || /^(Queensland|Australia)$/i.test(head)
  if (broad && !(head && norm(text).includes(norm(head)))) return null
  if (!s.magicKey && Number.isFinite(c.score) && c.score < 75) return null
  return { label: c.address || text, lon: c.location.x, lat: c.location.y, source: 'arcgis', score: c.score }
}

/** "235AG1047" or "235 AG 1047" -> "235AG1047"; letters and digits only, upper case, at most 20 characters. */
export function normaliseLotPlan(text) { return String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20) }

/**
 * Extent of a Lot/Plan from the Queensland cadastre: { lotplan, label, lon, lat, extent: [xmin, ymin, xmax, ymax] }
 * in WGS84, or null when the parcel is unknown or the service does not answer.
 */
export async function lotPlan(text, { signal } = {}) {
  const lp = normaliseLotPlan(text); if (!lp) return null
  try {
    const p = new URLSearchParams({ f: 'json', where: `lotplan='${lp}'`, returnExtentOnly: 'true', outSR: '4326' })
    const j = await getJson(`${CADASTRE}?${p}`, { signal })
    const e = j.extent; if (!e || ![e.xmin, e.ymin, e.xmax, e.ymax].every(Number.isFinite)) return null
    return { lotplan: lp, label: `Lot/Plan ${lp}`, lon: (e.xmin + e.xmax) / 2, lat: (e.ymin + e.ymax) / 2, extent: [e.xmin, e.ymin, e.xmax, e.ymax], source: 'cadastre' }
  } catch (e) { return null }
}

/** The Lot/Plan under a WGS84 point, or null (8 s timeout, silent on failure, as the LiDAR Explorer's Inspect does). */
export async function lotPlanAt(lon, lat, { signal } = {}) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null
  try {
    const p = new URLSearchParams({ f: 'json', geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'lotplan', returnGeometry: 'false' })
    const j = await getJson(`${CADASTRE}?${p}`, { signal, timeout: 8000 })
    const f = (j.features || [])[0]; const v = f && f.attributes && (f.attributes.lotplan || f.attributes.LOTPLAN)
    return v ? String(v) : null
  } catch (e) { return null }
}
