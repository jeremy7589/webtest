// Chapters of "Surat Underground". Each chapter is a full scene state plus words.
// Numbers come from OGIA's public story map (October 2025), the UWIR 2025 and its release (DLGWV,
// October 2025 to March 2026), and the packed snapshots of OGIA's public ArcGIS layers (counts
// recomputed from the data itself). Copy follows museum label rules: one idea per card, a bold
// lead sentence, short body, one chart, every figure traceable to its source line.
// The data chapters show the ground surface (state.surface) with the model off or as a faint ghost
// (state.model: 'solid' | 'ghost' | 'off'), so the wells and bores read like the pages of OGIA's own
// story map: one theme at a time. Point sets listed in state.d3 are drawn as columns to depth; the
// CSG wells to their reported depth, the water bores to the aquifer they draw from, as the model
// places it. Each chapter's `explore` profile says how Explore opens from it: the panel tab, the rows
// to expand and pulse once, whether the timeline shows (true, or a year to jump to), whether the
// Advanced tools open, and one hint sentence for the chip at the top of the panel.
import { stackedAreaChart, barChart, drawdownChart, fmtPct } from '../ui/charts.js'
import { HOLDER_COLORS, BASIN_COLORS, CAT_COLORS, STOPPED_COLOR, WU_FORM_COLORS } from '../scene/overlays.js'
import { HYDRO } from '../data/formations.js'

const OGIA = 'https://www.ogia.water.qld.gov.au/'
const TOOLS = {
  bore: 'https://jeremy7589.github.io/webtest/bore_search_tool/',
  lidar: 'https://jeremy7589.github.io/webtest/lidar_explorer/lidar_ogia_app_v2_3.html',
  aem: 'https://office-of-groundwater-impact-assessment.github.io/web-tools/aem/',
  water: 'https://office-of-groundwater-impact-assessment.github.io/web-tools/waterusecsg/',
  storymap: 'https://storymaps.arcgis.com/stories/1882a506465342e3b8ae687135f1ccb8',
  uwir: 'https://www.ogia.water.qld.gov.au/surat-cma',
}
const base = { layers: 'all', palette: 'formation', exag: 12, explode: 0, contour: 0, section: null, model: 'solid', xray: false, terrain: true, grid: false, surface: false,
  overlays: { cma: true, towns: true, tenures: false, mines: false, mineLabels: false, basins: false, rivers: false, highways: false, csg: false, wu: false, reg: false, contours: false },
  d3: [], csgYear: 9999, showPlanned: false, regAffectedOnly: true, probe: null }
const S = (o) => ({ ...base, ...o, overlays: { ...base.overlays, ...(o.overlays || {}) } })

// keys (small colour legends under the chart)
const KEY_HYDRO = [
  { color: HYDRO.regional.color, label: 'regional aquifer' }, { color: HYDRO.partial.color, label: 'partial aquifer' },
  { color: HYDRO.tight.color, label: 'aquitard' }, { color: HYDRO.coal.color, label: 'coal measures' }, { color: HYDRO.cover.color, label: 'young cover' },
]
const KEY_BASIN = [{ color: BASIN_COLORS[0], label: 'Surat Basin well' }, { color: BASIN_COLORS[1], label: 'Bowen Basin well' }]
const KEY_STOPPED = { color: STOPPED_COLOR, label: 'no longer producing' }
const KEY_PLANNED = { color: '#cfd8e6', label: 'planned well, faint until it starts', shape: 'hollow' }
// the water explorer's heat map ramps (D14.2) as key chips: the CSG cyan ramp and the water use blue ramp, opaque ends
const KEY_HEAT_CSG = { color: 'linear-gradient(90deg, #e0f7fa, #81d4fa, #29b6f6)', label: 'glow: water produced since 1995, brighter where more', shape: 'ramp' }
const KEY_HEAT_WU = { color: 'linear-gradient(90deg, rgb(179,229,252), rgb(66,165,245), rgb(13,71,161))', label: 'glow: water on record, deeper blue where more', shape: 'ramp' }
const OPERATOR = { SANTOS: ['Santos', 'Santos (GLNG)'], ORIGIN: ['Origin', 'Origin Energy (APLNG)'], QGC: ['QGC', 'QGC (Shell)'], ARROW: ['Arrow', 'Arrow Energy'], SENEX: ['Senex', 'Senex Energy'] }

/**
 * Key for the water supply bores: the source aquifers with the most recorded use, in the colours the bores are
 * drawn in. Two aquifers share one swatch where the palette gives them the same colour (the Condamine Alluvium and
 * the Main Range Volcanics are both young cover), so the key never shows two identical dots.
 */
const keyWuAquifers = (app) => {
  const L = app.data.lookups.wuFormations, use = app.data.agg.wuMLByFormation, by = new Map()
  for (const [name] of Object.entries(use).sort((a, b) => b[1] - a[1])) {
    const i = L.indexOf(name), color = i >= 0 ? WU_FORM_COLORS[i] : null
    if (!color) continue
    const g = by.get(color)
    if (g) { if (g.length < 2) g.push(name) } else if (by.size < 6) by.set(color, [name])
  }
  return [...by].map(([color, names]) => ({ color, label: names.join(' and ') }))
}

/** Chapter 6: the wells arrive year by year, then the plan appears as faint columns and fills in to 2060. */
const wellsTimelapse = (app) => {
  const cancels = []; let pause = null
  const run = (from, to, ms, then) => { const c = app.timelapse(from, to, ms, then); if (c) cancels.push(c) }
  run(1995, 2025, 11000, () => { app.setShowPlanned(true); pause = setTimeout(() => run(2026, 2060, 8000), 1400) })
  return () => { clearTimeout(pause); for (const c of cancels) c() }
}

export const CHAPTERS = [
  {
    id: 'cover', kicker: 'Surat Cumulative Management Area · Queensland', title: 'Beneath the Surat',
    body: `<p class="lead">Under the farms, towns and gas fields of southern Queensland lies one of Australia's most closely watched groundwater systems.</p><p>This is a journey down through it: twenty-one layers of rock, the water they hold, the wells that reach it, and the people whose job is to watch.</p><p class="muted">Thirteen short chapters, about five minutes. Use the arrows, swipe, or press →. Any view can be explored freely.</p>`,
    state: S({ overlays: { cma: true, towns: true, rivers: true } }), camera: { preset: 'cover' }, duration: 14,
    cta: [{ label: 'Begin the story', primary: true, action: (app, eng) => eng.next() }, { label: 'Explore freely', action: (app) => app.enterExplore() }],
    explore: { tab: 'layers', focus: [], hint: 'Everything is on. Click a formation to isolate it, or try Cut and Probe.' },
    source: 'Built from public OGIA data: generalised surfaces derived from the 2017 geological model, and the layers behind the Surat CMA story map (2025)',
  },
  {
    id: 'cma', kicker: 'Chapter 1', title: 'One area, watched independently',
    body: `<p class="lead">Where gas fields and coal mines overlap, their effects on groundwater overlap too.</p><p>So in 2011 Queensland declared the <b>Surat Cumulative Management Area</b>, roughly 400 by 600 kilometres, and gave one independent office the job of assessing those combined effects: the Office of Groundwater Impact Assessment, <b>OGIA</b>.</p><p>Its <b>Underground Water Impact Report</b> says what is predicted, what must be monitored and who must fix what. Reports so far: 2012, 2016, 2019, 2021 and 2025.</p>`,
    stats: [{ value: 2011, label: 'area declared' }, { value: 5, label: 'impact reports so far' }, { value: 21, label: 'rock layers in the model' }],
    statFormat: (v) => String(Math.round(v)),
    key: [{ color: '#ffffff', label: 'Surat CMA', shape: 'line' }, { color: '#7ec8ff', label: 'rivers', shape: 'line' }, { color: '#f5ead6', label: 'highways', shape: 'line' }],
    state: S({ model: 'off', surface: true, overlays: { cma: true, towns: true, rivers: true, highways: true } }), camera: { preset: 'map' }, duration: 20,
    explore: { tab: 'data', focus: ['boundaries'], hint: 'The Surat CMA outline and the towns inside it. Turn the basins and highways on.' },
    source: 'OGIA, Surat CMA story map (October 2025); Water Act 2000',
  },
  {
    id: 'basins', kicker: 'Chapter 2', title: 'Three basins, stacked like pages',
    body: `<p class="lead">The ground here is three sedimentary basins laid one on another over roughly 300 million years.</p><p>The deep <b>Bowen Basin</b> holds Permian coal. The <b>Surat Basin</b> rests on it, with the Jurassic coal seams and the sandstones of the Great Artesian Basin. To the east the <b>Clarence-Moreton Basin</b> continues the same layers. Over everything lies a thin skin of young alluvium and basalt.</p><p>Watch the twenty-one layers settle into place.</p>`,
    key: [{ color: 'rgba(25,179,166,1)', label: 'Surat Basin', shape: 'line' }, { color: 'rgba(232,163,61,1)', label: 'Bowen Basin', shape: 'line' }],
    state: S({ overlays: { cma: true, towns: true, basins: true } }), camera: { preset: 'overview' }, duration: 20,
    animate: (app) => app.assemble(1800),
    explore: { tab: 'layers', focus: ['layers-surat', 'layers-bowen'], hint: 'Surat only or Bowen only shows each basin by itself.' },
    source: 'Generalised surfaces derived from the OGIA 2017 geological model (21 units, 2 km); Geological Survey of Queensland basin outlines',
  },
  {
    id: 'aquifers', kicker: 'Chapter 3', title: 'Aquifers and aquitards',
    body: `<p class="lead">Some layers carry water. Others hold it back.</p><p>Sandstones such as the <b>Precipice</b>, <b>Hutton</b>, <b>Gubberamunda</b> and <b>Mooga</b> are aquifers: water moves through them and bores draw from them. Between them lie aquitards, mudstones and siltstones that slow water down and keep pressure in. The <b>Wallumbilla Formation</b> seals the Great Artesian Basin from above.</p><p>Here each layer is coloured by its role rather than its name.</p>`,
    key: KEY_HYDRO,
    state: S({ palette: 'hydro', explode: 16, overlays: { cma: false, towns: false } }), camera: { preset: 'explode' }, duration: 22,
    explore: { tab: 'probe', focus: ['probe-on'], hint: 'Click anywhere on the model for a virtual bore: every layer it passes, top and bottom.' },
    source: 'OGIA hydrostratigraphy (UWIR 2021 and 2025)',
  },
  {
    id: 'coal', kicker: 'Chapter 4', title: 'The coal seams',
    body: `<p class="lead">Coal seam gas is held in the coal by the pressure of the water around it.</p><p>To release the gas, that water is pumped out. In the Surat Basin the target is the <b>Walloon Coal Measures</b>, hundreds of metres below the surface. In the Bowen Basin it is the deeper <b>Bandanna Formation</b>.</p><p>The two coal-bearing formations are shown alone and lifted apart so their shapes can be read.</p>`,
    key: [{ color: '#f4a261', label: 'Walloon Coal Measures (Surat Basin)', shape: 'sq' }, { color: '#e63946', label: 'Bandanna Formation (Bowen Basin)', shape: 'sq' }],
    state: S({ layers: [10, 20], palette: 'coal', explode: 18, overlays: { cma: true, towns: true } }), camera: { preset: 'coal' }, duration: 20,
    explore: { tab: 'layers', focus: ['k10', 'k20'], hint: 'The two coal measures are isolated. Add Hutton or Precipice to see the sandstones around them.' },
    source: 'OGIA, Surat CMA story map (October 2025); generalised surfaces derived from the OGIA 2017 geological model',
  },
  {
    id: 'tenures', kicker: 'Chapter 5', title: 'Who works the ground',
    body: `<p class="lead">Five companies run nearly all of the gas fields.</p><p>Coal seam gas tenures cover about <b>14,000 square kilometres</b>, held mainly by QGC, Santos, Origin, Arrow and Senex. Conventional oil and gas, produced here since 1967, is small by comparison.</p><p>Seven open-cut coal mines operate or are proposed in the Surat Basin, among them New Acland, Cameby Downs, Kogan Creek and Commodore. Their pits reach below the water table, so the seepage into them is pumped out.</p>`,
    figure: (app) => { const w = app.data.agg.csgWellsByOperator; const items = Object.keys(OPERATOR).map((o) => ({ label: OPERATOR[o][0], value: w[o] ? w[o].existing : 0, color: HOLDER_COLORS[OPERATOR[o][1]] })).sort((a, b) => b.value - a.value); return barChart({ items, unit: 'existing CSG wells by operator (2025)', labelWidth: 70 }) },
    key: [{ color: HOLDER_COLORS['QGC (Shell)'], label: 'QGC', shape: 'sq' }, { color: HOLDER_COLORS['Santos (GLNG)'], label: 'Santos', shape: 'sq' }, { color: HOLDER_COLORS['Origin Energy (APLNG)'], label: 'Origin', shape: 'sq' }, { color: HOLDER_COLORS['Arrow Energy'], label: 'Arrow', shape: 'sq' }, { color: HOLDER_COLORS['Senex Energy'], label: 'Senex', shape: 'sq' }, { color: 'rgba(255,99,71,0.9)', label: 'operating coal mine', shape: 'sq' }, { color: 'rgba(255,171,64,0.8)', label: 'proposed mine', shape: 'sq' }],
    state: S({ model: 'off', surface: true, overlays: { cma: true, towns: true, tenures: true, mines: true, mineLabels: true } }), camera: { preset: 'map' }, duration: 22,
    explore: { tab: 'data', focus: ['industry'], hint: 'Click a tenure or a mine for who holds it and how many wells it has.' },
    source: 'OGIA petroleum and gas tenure (UWIR 2025) and mining tenure layers, October 2025; story map',
  },
  {
    id: 'wells', kicker: 'Chapter 6', title: 'Thirty years of wells',
    body: `<p class="lead">Coal seam gas has been produced here since the mid 1990s.</p><p>Development took off from 2013 as the export gas plants at Gladstone were built. Around <b>11,000 wells</b> now produce gas and water, and operators plan roughly <b>10,000 more</b>: about <b>21,000 by 2060</b>.</p><p>Watch them arrive year by year, each drawn to its reported depth. After 2025 the plan appears as faint columns that fill in as their fields come on. In Explore, the timeline scrolls every year.</p>`,
    figure: (app) => { const a = app.data.agg.csgWellsCumulative; return stackedAreaChart({ years: a.years, series: [{ name: 'Surat Basin', color: BASIN_COLORS[0], values: a.surat }, { name: 'Bowen Basin', color: BASIN_COLORS[1], values: a.bowen }], unit: 'producing wells, cumulative', bars: true, markYear: 2024 }) },
    key: [...KEY_BASIN, KEY_PLANNED, KEY_STOPPED],
    state: S({ model: 'ghost', surface: true, overlays: { cma: true, towns: true, csg: true }, d3: ['csg'], csgStyle: 'basin', year: 1995, showPlanned: false, wellSize: 170 }), camera: { preset: 'wells' }, duration: 34,
    animate: wellsTimelapse,
    explore: { tab: 'data', focus: ['csg', 'wu-mode'], timeline: true, hint: 'Drag the timeline to watch the wells arrive. Click a well for its water history.' },
    source: 'OGIA CSG production and plan layer (UWIR 2025), counts recomputed from the layer; DLGWV release, October 2025',
  },
  {
    id: 'water', kicker: 'Chapter 7', title: 'Water comes with the gas',
    body: `<p class="lead">Taking the pressure off the coal means lifting water to the surface.</p><p>Extraction peaked in the mid 2010s and has settled near <b>53,000 megalitres a year</b>: about 44,000 from the Surat Basin and 9,000 from the Bowen Basin, roughly 21,000 Olympic pools. Since 1995 the industry has produced about <b>785,000 megalitres</b>.</p><p>Most is treated and reused for irrigation, towns and industry; about 4,500 megalitres a year goes back into the deep Precipice Sandstone. Here each well is as wide as the water it produced in 2024, and the blue glow on the ground is the water produced by each field since 1995.</p>`,
    figure: (app) => { const a = app.data.agg.csgVolumeByYear; return stackedAreaChart({ years: a.years.slice(0, -1), series: [{ name: 'Surat Basin', color: BASIN_COLORS[0], values: a.surat.slice(0, -1) }, { name: 'Bowen Basin', color: BASIN_COLORS[1], values: a.bowen.slice(0, -1) }], unit: 'ML of water per year' }) },
    stats: [{ value: 53396, label: 'ML extracted in 2024' }, { value: 785311, label: 'ML since 1995' }],
    key: [...KEY_BASIN, KEY_STOPPED, KEY_HEAT_CSG],
    state: S({ model: 'off', surface: true, overlays: { cma: true, towns: true, csg: true }, d3: ['csg'], csgStyle: 'basin', year: 2024, sizeByVolume: true, wellSize: 150, heat: 'csg' }), camera: { preset: 'wells' }, duration: 24,
    explore: { tab: 'data', focus: ['csg', 'wu-mode'], timeline: true, hint: 'Wells are sized by the water they produced that year, the glow by every field\'s total. Draw Polygon totals an area.' },
    source: 'OGIA CSG production layer, annual volumes summed by basin; reinjection and reuse from UWIR 2025',
  },
  {
    id: 'users', kicker: 'Chapter 8', title: "Everyone else's water",
    body: `<p class="lead">About 31,000 water supply bores draw on the same ground.</p><p>Most are stock and domestic bores on farms, with town supplies and the high-yield irrigation bores of the Darling Downs. Together they take around <b>58,000 megalitres a year</b>, more than the gas industry.</p><p>By volume the <b>Condamine Alluvium</b> and the <b>Main Range Volcanics</b> near Toowoomba carry the biggest share, then the Hutton and Gubberamunda sandstones. Each bore is drawn to the aquifer it draws from, as the model places it, and widens with the water it pumped in 2024. The deeper blue glow on the ground is the water on record for the bores around it.</p>`,
    figure: (app) => { const m = app.data.agg.wuMLByFormation; const total = Object.values(m).reduce((s, v) => s + v, 0) || 1; const L = app.data.lookups.wuFormations; const items = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, v]) => ({ label: k.replace(' Formation', ' Fm').replace('Sandstone', 'Sst'), value: v / total * 100, color: WU_FORM_COLORS[L.indexOf(k)] || '#8d99ae' })); return barChart({ items, unit: 'share of all recorded use, by source aquifer', format: fmtPct, maxValue: 100 }) },
    stats: [{ value: 30981, label: 'water supply bores' }, { value: 28039, label: 'pumped in 2024' }],
    key: (app) => [...keyWuAquifers(app), KEY_HEAT_WU],
    state: S({ model: 'ghost', surface: true, overlays: { cma: true, towns: true, wu: true }, d3: ['wu'], wuStyle: 'formation', year: 2024, wellSize: 150, heat: 'wu' }), camera: { preset: 'users' }, duration: 24,
    explore: { tab: 'data', focus: ['wu', 'wu-mode', 'rn-search'], timeline: true, hint: 'Water supply bores by aquifer, with the glow of their recorded use. Search a bore by its RN.' },
    source: 'OGIA water use bore summary layer (November 2025), shares and the 2024 count from the recorded volumes; annual take from the story map',
  },
  {
    id: 'pressure', kicker: 'Chapter 9', title: 'Pressure travels',
    body: `<p class="lead">Lowering pressure in the coal seams slowly draws down pressure in the layers around them.</p><p>Inside the gas fields, pressure in the Walloon Coal Measures has already fallen by up to <b>280 metres</b>, with effects reaching 5 to 10 kilometres beyond. The aquitards delay the spread by years to decades. Signs are now appearing in the <b>Springbok Sandstone</b> above and the <b>Precipice Sandstone</b> below. The Condamine Alluvium shows no gas effect yet.</p><p>The cut runs east to west through Chinchilla, coloured by each layer's role.</p>`,
    key: KEY_HYDRO,
    state: S({ palette: 'hydro', section: { mode: 'slice', azimuth: 90, through: 'chinchilla' }, overlays: { cma: false, towns: true } }), camera: { preset: 'pressure' }, duration: 24,
    explore: { tab: 'cut', focus: [], hint: 'The slice is live: drag the position, change the direction, switch to a fence.' },
    source: 'UWIR 2025 (observed impacts); DLGWV release, October 2025',
  },
  {
    id: 'bores', kicker: 'Chapter 10', title: 'Bores that need care',
    body: `<p class="lead">OGIA's model predicts that 744 water bores will drop more than the trigger: five metres in rock, two in alluvium.</p><p>77 of them within three years. Each is listed by its registered number; the responsible gas company must assess it and, if needed, <b>make good</b>: deepen it, replace it or supply water another way. Of 350 bores listed earlier, <b>212</b> have finalised agreements.</p><p>Click a highlighted bore for its predicted drop. Each is drawn to the aquifer it draws from, as the model places it; the gas wells sit faded behind.</p>`,
    figure: (app) => { const s = app.boreSeries && app.boreSeries.series(app.exampleBoreRN()); return s ? drawdownChart({ series: s, compact: true, width: 460, height: 180 }) : null },
    stats: [{ value: 744, label: 'bores predicted to be affected' }, { value: 77, label: 'within three years' }],
    key: [{ color: CAT_COLORS[3], label: 'affected within three years' }, { color: CAT_COLORS[2], label: 'affected long term' }, { color: CAT_COLORS[1], label: 'listed by earlier reports' }, { color: '#e8edf5', label: 'IAA (solid) and LAA (dashed) impact areas', shape: 'line' }, { color: 'rgba(25,179,166,0.45)', label: 'gas well, faded' }],
    state: S({ model: 'off', surface: true, overlays: { cma: true, towns: true, reg: true, csg: true, contours: true }, d3: ['reg'], regAffectedOnly: true, csgStyle: 'basin', pointOpacity: { csg: 0.3 } }), camera: { preset: 'affected' }, duration: 28,
    explore: { tab: 'data', focus: ['reg', 'rn-search'], hint: 'Bores with predicted drawdown. Search by RN, or click a bore for its card and chart.' },
    source: 'UWIR 2025; OGIA story map (October 2025); OGIA bore register export (March 2026) and model runs (P5, P50, P95)',
  },
  {
    id: 'subsidence', kicker: 'Chapter 11', title: 'Watching the ground itself',
    body: `<p class="lead">When a coal seam loses pressure it compacts slightly, and the ground above can settle.</p><p>On the flat irrigated plains of the Condamine even a few centimetres matter, because drainage depends on slope. OGIA expects mostly less than 10 to 15 centimetres over the life of the industry, more than 25 in places, with the sharpest change of slope near the <b>Horrane Fault</b>. About 13.5 centimetres has been measured in the oldest fields beside the plain.</p><p>The ground you see here is the <b>May 2026 LiDAR survey</b>, averaged to 32 m cells and laid over the model's surface. The colours show how it differs from the <b>2014-15 survey</b>. Repeat surveys can sit 50 to 100 millimetres apart, so read the patterns, not single points.</p><p>Square patches on the farmland are paddocks that have been worked or levelled since the earlier survey, not ground movement.</p>`,
    stats: [{ value: 11, label: 'LiDAR surveys' }, { value: 12246, label: 'km² surveyed each flight' }, { value: 135, label: 'mm measured so far' }],
    cta: [{ label: 'Explore the LiDAR', primary: true, action: (app) => app.enterExplore(true) }, { label: 'Open the LiDAR Explorer', href: `${TOOLS.lidar}#m=adv&s=hs&L=e2026&cmp=e2025,e2026,50` }],
    key: [{ color: 'rgb(170,60,39)', label: 'Ground lower than in 2014-15', shape: 'sq' }, { color: 'rgb(39,92,109)', label: 'Ground higher', shape: 'sq' }, { color: '#8e9096', label: 'May 2026 LiDAR, 32 m cells', shape: 'sq' }],
    // the model is off and the ground surface carries the hillshade and change drape (D10.4); the wells stay flat and faded
    state: S({ model: 'off', surface: true, overlays: { cma: true, towns: true, rivers: true, csg: true }, d3: [], csgStyle: 'basin', pointOpacity: { csg: 0.3 }, lidar: { drape: 'both', opacity: 0.95, pair: 0, scale: 0.3, threshold: 0.05 } }),
    camera: { preset: 'condamine-lidar', slow: true }, duration: 30,
    animate: (app) => app.lidarEntry(),
    explore: { tab: 'lidar', focus: ['drape'], advanced: true, compare: true, exag: 3, view: 'cecilplains', generate: { captures: ['e2025', 'e2026'], size: 4000, style: 'hs' }, hint: 'Eleven LiDAR surveys of the Condamine floodplain. Two 1 m surfaces are being built at Cecil Plains: slide the ghost to compare them, or draw a transect (N).' },
    source: 'UWIR 2025 subsidence assessment; OGIA public LiDAR services (tiles.arcgis.com), eleven captures 2014 to 2026; OGIA annual reviews 2022 and 2023',
  },
  {
    id: 'aem', kicker: 'Chapter 12', title: 'Under the Condamine',
    body: `<p class="lead">How connected is the Condamine Alluvium to the coal seams beneath it?</p><p>In May 2023 OGIA flew a helicopter electromagnetic survey (SkyTEM) along 2,200 line kilometres between Dalby and Cecil Plains, mapping electrical conductivity in the top 200 metres. It sharpened the picture of the <b>Horrane Fault</b>, which runs further south than earlier seismic mapping showed, and of the layers in the top 200 metres.</p><p>The verdict so far: connection is low and localised, a predicted net loss of about <b>920 megalitres a year</b> from the alluvium, and no measurable effect on its water levels yet.</p>`,
    cta: [{ label: 'Open the AEM tool', href: TOOLS.aem }],
    key: [{ color: '#f2d335', label: 'alluvium and basalt (Cenozoic)', shape: 'sq' }, { color: '#e1a8d2', label: 'Springbok Sandstone', shape: 'sq' }, { color: '#d6c3a5', label: 'Walloon Coal Measures', shape: 'sq' }, { color: '#2bb5b4', label: 'Hutton Sandstone', shape: 'sq' }],
    state: S({ exag: 25, section: { mode: 'slice', azimuth: 90, through: 'cecilplains' }, overlays: { cma: false, towns: true, rivers: true } }), camera: { preset: 'condamine-cut' }, duration: 24,
    explore: { tab: 'cut', focus: ['cut-plane'], hint: 'The slice sits across the Condamine at Cecil Plains. Raise the exaggeration to read the top 200 metres.' },
    source: 'OGIA, acquisition and interpretation of airborne electromagnetics in the Condamine Alluvium (June 2025); UWIR 2025',
  },
  {
    id: 'next', kicker: 'Chapter 13', title: 'What happens next',
    body: `<p class="lead">The UWIR 2025 was approved on 11 March 2026 and took effect on 1 May 2026.</p><p>It sets the monitoring: <b>888</b> water level and chemistry points plus about 3,100 complementary sites. It lists <b>51 spring groups</b> and <b>84 watercourse locations</b> where pressure may fall, and the company responsible for each affected bore. Gas production is scheduled to wind down around 2065; the groundwater will take far longer to settle.</p><p>Here are every well planned to 2060 and the bores listed as affected. The story now hands over to you.</p>`,
    stats: [{ value: 888, label: 'monitoring points' }, { value: 51, label: 'spring groups listed' }, { value: 84, label: 'watercourse locations listed' }],
    cta: [{ label: 'Explore the model', primary: true, action: (app) => app.enterExplore() }, { label: 'Bore search tool', href: TOOLS.bore }, { label: 'Water data explorer', href: TOOLS.water }, { label: 'OGIA', href: OGIA }],
    key: [...KEY_BASIN, KEY_STOPPED, { color: CAT_COLORS[3], label: 'affected bore' }],
    state: S({ model: 'ghost', surface: true, overlays: { cma: true, towns: true, csg: true, reg: true }, d3: ['csg', 'reg'], regAffectedOnly: true, csgStyle: 'basin', year: 2060, showPlanned: true, wellSize: 260 }), camera: { preset: 'next' }, duration: 32,
    explore: { tab: 'data', focus: ['reg', 'csg'], timeline: 2060, hint: 'Planned wells to 2060 and the bores that may be affected.' },
    source: 'OGIA publications; UWIR 2025; Department of Local Government, Water and Volunteers (October 2025)',
  },
]
export { TOOLS }
