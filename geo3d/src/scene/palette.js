// Colour rules for the OGIA point layers, shared by the 2D sprites (overlays.js) and the 3D columns (columns.js)
// so both always agree. Every function returns a cached THREE.Color per point index (read only).
import * as THREE from 'three'

export const HOLDER_COLORS = { 'QGC (Shell)': '#f2b134', 'Santos (GLNG)': '#e4572e', 'Origin Energy (APLNG)': '#4cc9f0', 'Arrow Energy': '#9b5de5', 'Senex Energy': '#52b788', 'ADZ Energy': '#f28482', 'Denison Gas': '#c9ada7', 'OGT': '#a3b18a', 'Bridgeport Energy': '#ffafcc', 'AGL': '#bde0fe', 'Other': '#adb5bd' }
export const OP_COLORS = ['#e4572e', '#4cc9f0', '#f2b134', '#9b5de5', '#52b788', '#bde0fe', '#c9ada7', '#ffafcc'] // SANTOS, ORIGIN, QGC, ARROW, SENEX, AGL, ARMOUR, BRIDGEPORT
export const BASIN_COLORS = ['#19b3a6', '#e8a33d', '#8d99ae', '#8d99ae']
// bore register map categories (lookups.u21, OGIA's UWIR_2021_category) in the palette of OGIA's bore search tool and
// story map: not predicted to be impacted, net IAA bore (previous UWIR), LAA bore, IAA bore UWIR 2025
export const CAT_COLORS = ['#FD7F6F', '#7EB0D5', '#B2E061', '#BD7EBE']
export const PURPOSE_COLORS = ['#74c69d', '#f4a261', '#8d99ae', '#4cc9f0', '#e9c46a', '#adb5bd']
export const CSG_FORM_COLORS = ['#d6c3a5', '#3b4a6b', '#6c757d', '#2fc3ef', '#b4a3d8', '#7fb069'] // Walloon, Bandanna, Cattle Creek, Precipice, Clematis, Evergreen
// water use source aquifers in lookups.wuFormations order (model layer colours where a formation maps to one)
export const WU_FORM_COLORS = ['#f2d335', '#2bb5b4', '#f2d335', '#e9d96b', '#d6c3a5', '#d6c3a5', '#8ea24d', '#6c7cb5', '#a7b5b7', '#e8a33d', '#f2d335', '#6f4a39', '#3f7f4f', '#d6c3a5', '#d4893a', '#e6b04a', '#d9546b', '#e1a8d2', '#f2d335', '#d6c3a5', '#2fc3ef', '#d94fa3', '#8dc63f', '#5b8a52', '#8d99ae']
export const WU_VOLUME_COLORS = { high: '#ff6b6b', mid: '#ffb703', low: '#74c69d' } // more than 1,000 ML on record, more than 100, the rest
export const FALLBACK_COLOR = '#8d99ae'
/** Muted grey for a CSG well that stopped producing before the year shown. */
export const STOPPED_COLOR = '#5c6370'

const cache = new Map()
/** Cached THREE.Color for a CSS colour string. Treat the result as read only. */
export function colourOf(css) {
  let c = cache.get(css)
  if (!c) { c = new THREE.Color(css); cache.set(css, c) }
  return c
}

// Basin of each target formation in lookups.csgFormations order (Walloon, Bandanna, Cattle Creek, Precipice, Clematis,
// Evergreen): the layer's OGIA_BASIN is unassigned for every planned well, so the colour by basin falls back to the
// basin its target formation belongs to. The popup still reports the layer's own basin field.
const FORM_BASIN = [0, 1, 1, 0, 1, 0]
/** Basin index of a CSG well for colouring: the layer's basin, else the basin of its target formation. */
export function csgBasinOf(P, i) { const b = P.basin[i]; return b < 2 ? b : (FORM_BASIN[P.form[i]] ?? b) }

/** CSG wells: operator (default) | basin | formation. */
export function csgColourFn(P, mode = 'operator') {
  if (mode === 'basin') return (i) => colourOf(BASIN_COLORS[csgBasinOf(P, i)] || FALLBACK_COLOR)
  if (mode === 'formation') return (i) => colourOf(CSG_FORM_COLORS[P.form[i]] || FALLBACK_COLOR)
  return (i) => colourOf(OP_COLORS[P.op[i]] || FALLBACK_COLOR)
}
/** Water supply bores: formation (aquifer, default) | volume. */
export function wuColourFn(P, mode = 'formation') {
  if (mode === 'volume') return (i) => colourOf(P.ml[i] > 1000 ? WU_VOLUME_COLORS.high : P.ml[i] > 100 ? WU_VOLUME_COLORS.mid : WU_VOLUME_COLORS.low)
  return (i) => colourOf(WU_FORM_COLORS[P.form[i]] || FALLBACK_COLOR)
}
/** Bore register: category (default) | purpose. */
export function regColourFn(P, mode = 'category') {
  if (mode === 'purpose') return (i) => colourOf(PURPOSE_COLORS[P.purpose[i]] || '#adb5bd')
  const cat = P.u21 || P.cat
  return (i) => colourOf(CAT_COLORS[cat[i]] || '#7b8794')
}
