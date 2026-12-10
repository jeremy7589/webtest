// Chapters of "Surat Underground". Each chapter is a full scene state plus words.
// Numbers come from OGIA's public story map (October 2025), the UWIR 2025 release, and the packed
// snapshots of OGIA's public ArcGIS layers (counts recomputed from the data itself).
import { stackedAreaChart, barChart, drawdownChart } from '../ui/charts.js'
import { OP_COLORS, HOLDER_COLORS, BASIN_COLORS } from '../scene/overlays.js'
import { MODE } from '../scene/material.js'

const OGIA = 'https://www.ogia.water.qld.gov.au/'
const TOOLS = {
  bore: 'https://jeremy7589.github.io/webtest/bore_search_tool/',
  lidar: 'https://jeremy7589.github.io/webtest/lidar_explorer/lidar_ogia_app_v2_3.html',
  aem: 'https://office-of-groundwater-impact-assessment.github.io/web-tools/aem/',
  water: 'https://office-of-groundwater-impact-assessment.github.io/web-tools/waterusecsg/',
  storymap: 'https://storymaps.arcgis.com/stories/1882a506465342e3b8ae687135f1ccb8',
  uwir: 'https://www.ogia.water.qld.gov.au/surat-cma',
}
const fmt = (v) => Math.round(v).toLocaleString('en-AU')
const base = { layers: 'all', palette: 'formation', exag: 12, explode: 0, contour: 0, section: null, xray: false, terrain: true, grid: false,
  overlays: { cma: true, towns: true, tenures: false, mines: false, mineLabels: false, basins: false, rivers: false, highways: false, csg: false, wu: false, reg: false }, csgYear: 9999, showPlanned: false, regAffectedOnly: true, probe: null }
const S = (o) => ({ ...base, ...o, overlays: { ...base.overlays, ...(o.overlays || {}) } })

export const CHAPTERS = [
  {
    id: 'cover', kicker: 'Surat Cumulative Management Area · Queensland', title: 'Beneath the Surat',
    body: `<p>Under the farms, towns and gas fields of southern Queensland lies one of the most studied groundwater systems in the world. This is a journey down through it: twenty-one layers of rock, the water they hold, the wells that reach them, and the people whose job is to watch.</p><p class="muted">Built from public OGIA data. Use the arrows, swipe, or press →. Every view can be explored freely.</p>`,
    state: S({ overlays: { cma: true, towns: true, rivers: true } }), camera: { preset: 'cover' }, duration: 14,
    cta: [{ label: 'Begin the story', primary: true, action: (app, eng) => eng.next() }, { label: 'Explore freely', action: (app) => app.enterExplore() }],
  },
  {
    id: 'cma', kicker: 'Chapter 1', title: 'One area, watched independently',
    body: `<p>Where coal seam gas and coal mining overlap, their effects on groundwater overlap too. In 2011 Queensland declared the <b>Surat Cumulative Management Area</b>, the only one of its kind in the state, so those combined effects could be assessed by one independent office rather than mine by mine and field by field.</p><p>Every three years the Office of Groundwater Impact Assessment publishes an <b>Underground Water Impact Report</b>: 2012, 2016, 2019, 2021 and now 2025.</p>`,
    stats: [{ value: 2011, label: 'CMA declared', fmt: 'year' }, { value: 5, label: 'impact reports so far' }, { value: 3, label: 'year review cycle' }],
    statFormat: (v) => String(Math.round(v)),
    state: S({ overlays: { cma: true, towns: true, rivers: true, highways: true } }), camera: { preset: 'top' }, duration: 20,
    source: 'OGIA, Surat CMA story map (October 2025); Water Act 2000',
  },
  {
    id: 'basins', kicker: 'Chapter 2', title: 'Three basins, stacked like pages',
    body: `<p>The ground here is built from three sedimentary basins laid one on another over 250 million years. The deep <b>Bowen Basin</b> holds Permian coal measures. The <b>Surat Basin</b> rests on top of it with the Jurassic coal seams and sandstones of the Great Artesian Basin. To the east, the <b>Clarence-Moreton Basin</b> continues the same layers. Over everything lies a thin skin of young alluvium and basalt.</p>`,
    state: S({ overlays: { cma: true, towns: true, basins: true } }), camera: { preset: 'overview' }, duration: 20,
    animate: (app) => app.assemble(1800),
    source: 'OGIA 2017 geological model (21 units, 250 m grid); GSQ basin framework',
  },
  {
    id: 'aquifers', kicker: 'Chapter 3', title: 'Aquifers, and the layers that hold them apart',
    body: `<p>Sandstones such as the <b>Precipice</b>, <b>Hutton</b>, <b>Gubberamunda</b> and <b>Mooga</b> are aquifers: water moves through them and bores draw from them. Between them lie aquitards, mudstones and siltstones that slow water down and keep pressure in. The <b>Wallumbilla Formation</b> seals the whole Great Artesian Basin from above.</p><p>Colour here shows each layer's role rather than its name.</p>`,
    state: S({ palette: 'hydro', explode: 22, overlays: { cma: false, towns: false } }), camera: { preset: 'explode' }, duration: 22,
    source: 'OGIA hydrostratigraphic classes (UWIR 2021 and 2025)',
  },
  {
    id: 'coal', kicker: 'Chapter 4', title: 'The coal seams',
    body: `<p>Coal seam gas is held in thin coal seams by the pressure of the water around them. To release it, that water is pumped out. In the Surat Basin the target is the <b>Walloon Coal Measures</b>, typically 200 to 1,000 metres below the surface; in the Bowen Basin, the deeper <b>Bandanna Formation</b>.</p><p>Here the two coal-bearing formations are shown alone, pulled apart so their shapes can be read.</p>`,
    state: S({ layers: [10, 20], explode: 30, overlays: { cma: true, towns: true } }), camera: { preset: 'coal' }, duration: 20,
    source: 'OGIA, Surat CMA story map (October 2025)',
  },
  {
    id: 'tenures', kicker: 'Chapter 5', title: 'Who works the ground',
    body: `<p>Coal seam gas tenures cover about <b>14,000 square kilometres</b>, held mainly by five operators: QGC, Santos, Origin, Arrow and Senex. Conventional oil and gas has been produced here since 1967 and is small by comparison.</p><p>Seven open-cut coal mines exist or are proposed in the Surat Basin, including New Acland, Cameby Downs, Kogan Creek and Commodore. Their pits reach below the water table, so the small seepage into them is pumped out from in-pit sumps.</p>`,
    figure: (app) => { const w = app.data.agg.csgWellsByOperator; const ops = app.data.lookups.operators; const items = ops.slice(0, 5).map((o, i) => ({ label: HOLDER_COLORS[o] ? o : ({ SANTOS: 'Santos', ORIGIN: 'Origin', QGC: 'QGC', ARROW: 'Arrow', SENEX: 'Senex' })[o], value: w[o].existing, color: OP_COLORS[i] })); return barChart({ items, unit: 'existing wells' }) },
    state: S({ overlays: { cma: true, towns: true, tenures: true, mines: true, mineLabels: true } }), camera: { preset: 'top' }, duration: 22,
    source: 'OGIA petroleum and gas tenure (UWIR 2025) and mining tenure layers, October 2025',
  },
  {
    id: 'wells', kicker: 'Chapter 6', title: 'Thirty years of wells',
    body: `<p>The first coal seam gas wells were drilled in the 1990s. Development accelerated after 2013 when the export gas plants at Gladstone were built. By the end of 2024 about <b>11,800 wells</b> had produced, and operators plan roughly <b>10,000 more</b>, taking the total to about <b>21,000 by 2060</b>.</p><p>Watch them appear, year by year. Hollow rings are wells still to be drilled.</p>`,
    figure: (app) => { const a = app.data.agg.csgWellsCumulative; return stackedAreaChart({ years: a.years, series: [{ name: 'Surat Basin', color: BASIN_COLORS[0], values: a.surat }, { name: 'Bowen Basin', color: BASIN_COLORS[1], values: a.bowen }], unit: 'producing wells', bars: true, markYear: 2024 }) },
    state: S({ overlays: { cma: true, towns: true, csg: true }, csgYear: 1995, csgStyle: 'basin' }), camera: { preset: 'gasfields' }, duration: 26,
    animate: (app, eng) => app.timelapse(1995, 2025, 11000, () => { app.overlays.setShowPlanned(true) }),
    source: 'OGIA CSG production and plan layer (UWIR 2025), well counts recomputed from the layer',
  },
  {
    id: 'water', kicker: 'Chapter 7', title: 'The water that comes with the gas',
    body: `<p>Depressurising coal seams means lifting water to the surface. Extraction climbed to a peak of about <b>63,000 megalitres</b> in 2015 and has settled near <b>53,000 megalitres a year</b>: around 44,000 from the Surat Basin and 9,000 from the Bowen Basin. Since 1995 the industry has produced about <b>785,000 megalitres</b> in total.</p><p>Most of it is treated and reused for irrigation, towns and industry, or injected back into the deep Precipice Sandstone.</p>`,
    figure: (app) => { const a = app.data.agg.csgVolumeByYear; return stackedAreaChart({ years: a.years.slice(0, -1), series: [{ name: 'Surat Basin', color: BASIN_COLORS[0], values: a.surat.slice(0, -1) }, { name: 'Bowen Basin', color: BASIN_COLORS[1], values: a.bowen.slice(0, -1) }], unit: 'ML per year' }) },
    stats: [{ value: 53396, label: 'ML extracted in 2024' }, { value: 785311, label: 'ML since 1995' }],
    state: S({ overlays: { cma: true, towns: true, csg: true }, csgStyle: 'basin' }), camera: { preset: 'gasfields' }, duration: 22,
    source: 'OGIA CSG production layer, annual volumes summed by basin (2025 is a partial year)',
  },
  {
    id: 'users', kicker: 'Chapter 8', title: "Everyone else's water",
    body: `<p>About <b>31,000 water supply bores</b> draw on the same ground: stock and domestic bores on nearly every property, town supplies, and the high-yield irrigation bores of the Darling Downs. By volume, the <b>Condamine Alluvium</b> and the <b>Main Range Volcanics</b> basalts near Toowoomba carry the biggest share, followed by the Hutton and Gubberamunda sandstones.</p>`,
    figure: (app) => { const m = app.data.agg.wuMLByFormation; const items = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, v]) => ({ label: k.replace(' Formation', ' Fm').replace('Sandstone', 'Sst'), value: v, color: '#4cc9f0' })); return barChart({ items, unit: 'ML on record' }) },
    stats: [{ value: 30981, label: 'water supply bores' }],
    state: S({ overlays: { cma: true, towns: true, wu: true } }), camera: { preset: 'condamine' }, duration: 22,
    source: 'OGIA water use bore summary layer (November 2025); OGIA story map',
  },
  {
    id: 'pressure', kicker: 'Chapter 9', title: 'Pressure travels',
    body: `<p>Lowering pressure in the coal seams slowly draws down pressure in the layers above and below. The aquitards delay it by years to decades, which is why effects reach the <b>Springbok Sandstone</b> above and the <b>Hutton Sandstone</b> below long after pumping begins.</p><p>OGIA's regional groundwater model predicts that, over the life of the industry, water levels in about <b>744 bores</b> will fall more than the trigger thresholds (five metres in rock aquifers, two in alluvium). <b>77</b> of them are expected to be affected within three years.</p>`,
    state: S({ section: { mode: 'slice', azimuth: 90, through: 'chinchilla' }, overlays: { cma: false, towns: true } }), camera: { preset: 'pressure' }, duration: 24,
    source: 'OGIA, Surat CMA story map (October 2025); UWIR 2025',
  },
  {
    id: 'bores', kicker: 'Chapter 10', title: 'Bores that need care',
    body: `<p>Each bore predicted to be affected is listed by its registered number. The responsible gas company must assess it and, if needed, <b>make good</b>: deepen it, replace it, or supply water another way. OGIA's register records <b>328</b> finalised make good agreements and <b>89</b> in negotiation.</p><p>Click any highlighted bore to read its predicted drop in water level, drawn as the range of model runs around the most likely path.</p>`,
    figure: (app) => { const s = app.boreSeries && app.boreSeries.series(app.exampleBoreRN()); return s ? drawdownChart({ series: s }) : null },
    stats: [{ value: 744, label: 'bores predicted to be affected' }, { value: 77, label: 'within three years' }, { value: 328, label: 'make good agreements finalised' }],
    state: S({ overlays: { cma: true, towns: true, reg: true }, regAffectedOnly: true }), camera: { preset: 'gasfields' }, duration: 26,
    source: 'OGIA bore register export (March 2026); predicted levels from OGIA model runs (P5, P50, P95)',
  },
  {
    id: 'subsidence', kicker: 'Chapter 11', title: 'Watching the ground itself',
    body: `<p>When pressure in a coal seam falls, the seam compacts a little and the land surface above can settle by a few centimetres. On the flat irrigated plains of the Condamine even that matters. Since 2021 OGIA has flown repeated <b>LiDAR</b> surveys that measure the ground to within centimetres, alongside satellite radar. Most predicted subsidence is below 10 to 15 centimetres by 2060, with the steepest slope changes near the Horrane Fault.</p>`,
    cta: [{ label: 'Open the LiDAR Explorer', href: TOOLS.lidar }],
    state: S({ layers: [1], contour: 0, overlays: { cma: true, towns: true, rivers: true } }), camera: { preset: 'condamine-low' }, duration: 22,
    source: 'OGIA LiDAR program (2021 to 2026); UWIR 2025 subsidence assessment',
  },
  {
    id: 'aem', kicker: 'Chapter 12', title: 'Looking under the Condamine',
    body: `<p>The Condamine Alluvium is the most valuable shallow aquifer in the area, and it sits above the coal measures. How connected are they? In 2023 OGIA flew an <b>airborne electromagnetic survey</b> (SkyTEM) across the plain to map electrical conductivity in the top few hundred metres, sharpening the picture of the <b>Horrane Fault</b> and the clays that separate the two systems. So far, monitoring shows no measurable effect in the alluvium.</p>`,
    cta: [{ label: 'Open the AEM tool', href: TOOLS.aem }],
    state: S({ layers: [1, 10], xray: false, explode: 12, overlays: { cma: false, towns: true } }), camera: { preset: 'condamine' }, duration: 22,
    source: 'OGIA AEM acquisition and interpretation report (2024); Surat CMA story map',
  },
  {
    id: 'next', kicker: 'Chapter 13', title: 'What happens next',
    body: `<p>The <b>UWIR 2025</b> was approved on 11 March 2026 and took effect on 1 May 2026. It sets the monitoring that must happen, the springs that must be protected, and which company is responsible for each affected bore. The monitoring network now has <b>888</b> water level and chemistry points plus about <b>3,100</b> complementary sites. Gas production is scheduled to wind down around 2065; the groundwater will take far longer to recover.</p><p>This is where the story hands over to you.</p>`,
    cta: [{ label: 'Explore the model', primary: true, action: (app) => app.enterExplore() }, { label: 'Bore search tool', href: TOOLS.bore }, { label: 'Water data explorer', href: TOOLS.water }, { label: 'OGIA', href: OGIA }],
    state: S({ overlays: { cma: true, towns: true, csg: true, reg: true }, regAffectedOnly: true, csgStyle: 'basin' }), camera: { preset: 'overview' }, duration: 30,
    source: 'OGIA; Department of Local Government, Water and Volunteers (March 2026)',
  },
]
export { TOOLS }
