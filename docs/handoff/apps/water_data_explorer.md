# OGIA Combined Water Data Explorer (waterusecsg.html): review for Explore v2

Source: scratch:dl/tools/waterusecsg.html (34,751 bytes, 1,143 lines), saved from
https://office-of-groundwater-impact-assessment.github.io/web-tools/waterusecsg/ . Read completely on 2026-12-10.
Page title: "Combined Water Data Explorer". Stack: ArcGIS JS 4.32 (SceneView, light theme), Chart.js 2.8.0 (cdnjs).
Font stack: "Inter", system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif. Viewport meta disables user zoom
(initial-scale=1, maximum-scale=1, user-scalable=no).

## Summary (read this first)

The app is a two mode heatmap viewer with a draw a polygon statistics panel. One mode shows CSG wells (existing only),
the other shows water supply bores; they are never shown together. Zooming in past scale 1:90,000 adds labelled point
callouts within 9 km of the view centre. Two things the computed task asked about are NOT in this app:

1. There is no time control. No TimeSlider widget, no year filter, no play button, nothing on the map changes by year.
   The only year dimension is the trend line chart in the statistics panel (sum of VOL_1995..VOL_2024 or Vol_1995..Vol_2024
   inside the drawn polygon). Section 2 documents exactly that. A grep for TimeSlider, timeSlider, timeExtent, timeInfo
   over every reference HTML tool (dl/tools/*.html, bore_search_tool/index.html, lidar_explorer/*.html) finds nothing,
   so the "time scroll" the owner remembers is not in any of the HTML tools; the only hits in the research dumps are one
   each in research/dl/storymap_data.json and research/dl/viewer3d_data.json (not checked here, out of scope for this step).
   The D4 timeline is therefore a new design, informed by this app's year fields and its 3 year average definitions.
2. There is no CMA layer (and no tenure, basin or mine layer). The map holds exactly three feature layers: CSG wells,
   water use bores, towns, plus a sketch GraphicsLayer and a transient client side callout layer.

Everything below quotes the source exactly.

## 1. Layers and services

Map: `basemap: "satellite"`, `layers: [csgLayer, wuLayer, townsLayer]` (draw order bottom to top), then `sketchLayer`
(GraphicsLayer) is added, and `localCalloutLayer` is added or removed at runtime. View: `SceneView`, camera
`position: [150.0, -32.0, 400000]` (lon, lat, height in metres), `tilt: 55`. Legend widget docked `"bottom-right"`.

### 1.1 CSG wells (`csgLayer`)
- Service: `https://services1.arcgis.com/HrMiNYsSqqPpLTDE/ArcGIS/rest/services/CSG_prod_and_plan_UWIR2025_3_WFL1/FeatureServer/2`
  (same service as harvest/csgwells.json).
- Geometry: points. `outFields: ["*"]`. `definitionExpression: "Model_Well_Type = 'Existing'"`, so the 10,102 planned
  wells are excluded from the map, the heatmap, the statistics and the popups.
- Default visibility: visible (CSG is the start mode).
- Renderer (regional): `HeatmapRenderer`, `field: "SUMVOLUME"` (total water produced, ML, weights the density),
  `maxDensity: 0.8`, radius not set (library default), `legendOptions: { title: " " }` (blank sub title). Colour stops:

  | ratio | colour |
  |---|---|
  | 0 | `rgba(255,255,255,0)` |
  | 0.2 | `#e0f7fa` |
  | 0.4 | `#b2ebf2` |
  | 0.6 | `#81d4fa` |
  | 0.8 | `#4fc3f7` |
  | 1 | `#29b6f6` |

  (Material cyan / light blue ramp, fully transparent at zero.)
- Renderer (zoomed in callouts, `csgCalloutRenderer`): `point-3d` icon, `primitive: "circle"`, `material.color "#ff8c42"`
  (orange), `size: 5`.
- Labels (`csgLabelingInfo`): `labelPlacement: "above-center"`, expression `$feature.BORE_NAME`, `label-3d` text,
  colour `[255, 255, 255, 1]`, halo `[0, 0, 0, 0.7]` size 1, font Arial 12 bold, `verticalOffset { screenLength: 80,
  maxWorldLength: 200, minWorldLength: 50 }`, callout line `size: 0.5`, colour `[0, 0, 0, 0.7]`.
- Fields the app touches: SUMVOLUME, BORE_NAME, Ann_rate, Current_rate, Model_Well_Type, OGIA_PROD_, OBJECTID,
  VOL_1995 .. VOL_2024 (VOL_2025 exists in the service and in the harvest but is never queried).

### 1.2 Water use bores (`wuLayer`)
- Service: `https://services1.arcgis.com/HrMiNYsSqqPpLTDE/arcgis/rest/services/Map3_WFL1/FeatureServer/2`
  (same as harvest/wubores.json, one record per bore per aquifer).
- Geometry: points. `outFields: ["*"]`. No definition expression.
- Default visibility: `visible: false` (shown only in WU mode).
- Renderer (regional): `HeatmapRenderer`, `field: "ML_Bore"` (total volume on record for the bore, ML), `maxDensity: 4`,
  `minDensity: 0`, `radius: 12`, `legendOptions: { title: " " }`. Colour stops:

  | ratio | colour |
  |---|---|
  | 0 | `rgba(230, 245, 255, 0)` |
  | 0.1 | `rgba(179, 229, 252, 0.7)` |
  | 0.4 | `rgba(66, 165, 245, 0.8)` |
  | 0.8 | `rgba(21, 101, 192, 0.9)` |
  | 1.0 | `rgba(13, 71, 161, 1.0)` |

  (Material blue ramp, deeper and more saturated than the CSG ramp so the two modes read differently.)
- Renderer (callouts, `wuCalloutRenderer`): `point-3d` icon circle, `material.color "black"`, `size: 4`.
- Labels (`wuLabelingInfo`): `"RN: " + $feature.RN`, above-center, white text, halo `[0, 0, 0, 0.7]` size 1, Arial 10
  bold, `verticalOffset { screenLength: 40, maxWorldLength: 200, minWorldLength: 20 }`, callout line size 0.5 colour
  `[0,0,0]` with `border: { color: [255,255,255,0.8] }`.
- Fields touched: ML_Bore, RN, BORE_STATUS, FORMATION, Rate__avg_prev_3yr_, OBJECTID, Vol_1995 .. Vol_2024 (the app
  filters the year list to fields that exist on the layer: `wuLayer.fields.some(f => f.name === \`Vol_${y}\`)`).

### 1.3 Towns (`townsLayer`)
- Service: `https://services1.arcgis.com/HrMiNYsSqqPpLTDE/arcgis/rest/services/OGIA_Basemap_WFL1/FeatureServer/1`.
- Simple renderer: `simple-marker`, `style: "square"`, `size: 8`, `color: "black"`, `outline: { color: "white", width: 1 }`.
- Labels: `$feature.NAME`, `label-3d` text black, halo white size 1, Arial 10 (regular weight), callout line size .5 black.
- `elevationInfo: { mode: "on-the-ground" }`. Always visible in both modes. No popupTemplate (towns do not open a popup).

### 1.4 Sketch and callout layers
- `sketchLayer` (GraphicsLayer) with `SketchViewModel`, polygon symbol `simple-fill`, fill `[0,0,0,.2]`, outline
  `"#2563eb"` width 1.5.
- `localCalloutLayer`: a client side FeatureLayer rebuilt from `layer.queryFeatures` with `q.geometry = view.center`,
  `q.distance = 9000`, `q.units = 'meters'`; `elevationInfo: { mode: "relative-to-ground" }`; uses the mode's callout
  renderer and labelingInfo; no popupTemplate of its own. Exists only while `view.scale < 90000`; rebuilt when the centre
  moves more than 9,000 m (`geometryEngine.distance(view.center, lastUpdateCenter, 'meters')`) or the zoom state flips;
  removed when zoomed back out.

### 1.5 Visibility model
`setMode(mode)`: `csgLayer.visible = isCSG; wuLayer.visible = !isCSG;` (strictly one dataset at a time), legend swapped,
camera cloned and restored so the view does not jump, callouts refreshed, and if a polygon exists the analysis is rerun
for the new mode, otherwise the results panel is hidden. There are no per layer checkboxes; the only layer control is
the two button mode switch.

## 2. The time control

None. To be explicit about what the owner might be remembering:
- No `esri/widgets/TimeSlider`, no `timeExtent`, no `timeInfo`, no `definitionExpression` that mentions a year, no
  play or step control, no keyboard handling, no readout of a year. Symbols are not sized or filtered by year.
- The year dimension lives only in the statistics panel trend chart (section 4): after a polygon is drawn the app sums
  each year field inside the polygon, `VOL_1995 .. VOL_2024` for CSG and `Vol_1995 .. Vol_2024` for water use (a fixed
  list of 30 years, hard coded twice), keeps only years whose sum is > 0 (`if(v>0)`), and draws them as a line. Because
  zero years are dropped the x axis can skip years.
- "Current" values are three year means, defined two different ways:
  - CSG: `computeThreeYearAvgFromTrendUsingFixedYears(trend)` = (sum VOL_2022 + sum VOL_2023 + sum VOL_2024) / 3 over the
    polygon (fixed years, zero if missing), shown as "Total volume per year" with unit "ML/year".
  - Water use: server side `sum` of the field `Rate__avg_prev_3yr_` over the polygon (the per bore three year average
    held in the service), also shown as "Total volume per year" "ML/year".
- Per well, the service fields used in the popup are also time derived; verified against harvest/csgwells.json (all
  11,798 existing wells): `Ann_rate == SUMVOLUME / (Last_Prod - First_Prod + 1)` for 11,237 of 11,237 non null values,
  and `Current_rate == (VOL_2022 + VOL_2023 + VOL_2024) / 3` for 11,549 of 11,549 non null values (never the last three
  producing years). So the story map can recompute both from the packed per year volumes without extra fields.

Implication for D4: the timeline is new work. The pieces worth borrowing from this app are the year range 1995..2024 for
water use and 1995..2024 (2025 available) for CSG, the "ML/year" unit wording, and the three year average definitions
above, which the readout and popups should reuse so numbers match OGIA's tool.

## 3. Popups

Popups are the stock esri popup opened by clicking a feature of the active heatmap layer. No charts, no images, no
actions, no links in either popup. Towns and callout dots define no popup template.

### 3.1 CSG well, `popupTemplate.title: "CSG Well Information"`
Content is a function returning three lines separated by `<br>`:
```
Well name: ${name}<br>
Annual rate since commencement: ${formattedAnn} ML/year<br>
Current rate: ${formattedCurr} ML/year
```
- `name = attrs.BORE_NAME || "Unknown"`.
- `formattedAnn`: `Ann_rate`, `Number(ann).toFixed(2)` (two decimals, no thousands separator), or the placeholder `", "`
  (U+2014 em dash) when null or NaN. Same for `formattedCurr` from `Current_rate`.
- Example from the harvest: ACRUX 146 shows "Annual rate since commencement: 35.95 ML/year" and
  "Current rate: 105.01 ML/year" (SUMVOLUME 359.459 over 2015..2024; mean of 2022..2024 = 105.007).
- Not shown: operator, basin, formation, depth, interval, dates, total volume, planned wells (filtered out).

### 3.2 Water use bore, `popupTemplate.title: "Water Usage Details"`
Content is a plain field template (esri default field formatting applies, numbers get locale digit separators):
```
RN: {RN}<br>
Bore Status: {BORE_STATUS}<br>
Formation: {FORMATION}<br>
Total volume per year: {Rate__avg_prev_3yr_} ML/year
```
- One popup per record; a bore with two aquifer records can therefore open two popups (esri pages through features).
- Not shown: years on record, ML_Bore total, layer number, any link to the Queensland bore report.

### 3.3 Hover
No hover handling at all. Identification at distance relies on the labelled callouts (well name, "RN: <RN>") that appear
only within 9 km of the view centre when `view.scale < 90000`.

## 4. Statistics panel (right side `#resultDiv`, shown after drawing a polygon)

Workflow: bottom centre buttons `Draw Polygon` and `Clear` (Clear starts disabled, enabled once a polygon completes).
On sketch `create` complete the geometry is stored (`lastGeom`) and `runAnalysis(geometry)` runs three server side
statistics queries in parallel, with a centred spinner (`#loader`, 54 px, `#e5e7eb` ring, `#007ac2` top) while waiting.
Error state replaces the panel with `<div class="info-message">Analysis Error</div>`.

### 4.1 CSG mode panel (`renderCSGPanel`)
Order top to bottom:
1. Stat cards (3 column grid, third cell empty):
   - `Wells`: `(overall.wells||0).toLocaleString()`; count of OBJECTID inside the polygon (existing wells only).
   - `Total volume per year`: `Number(overall.currentRate||0).toFixed(1)` + unit span `ML/year`; the fixed years
     2022..2024 mean described in section 2.
2. Heading `Contributing formation/s`, then a clickable list: `groupByFieldsForStatistics: ["OGIA_PROD_"]` with
   `sum(SUMVOLUME)` as `total_volume`, key `OGIA_PROD_ || 'Unknown'`, sorted by volume descending. Each row shows a
   12 px swatch, the formation name and a percentage `((totalVol / pctBase) * 100).toFixed(1)` + `%` of the polygon
   total. Swatch colour is by rank, not by formation: `hsl(${i*35}, 65%, 65%)` (i = 0 based rank), so the same
   formation can change colour between polygons. Clicking a row refilters the stats and the trend with
   `OGIA_PROD_ = '<name>'` (single quotes doubled for safety) while the list itself stays unfiltered (cached volumes), and
   a `Reset` button (background `#0ea5e9`) appears, `display: inline-flex` only when a category is selected.
3. Trend chart (250 px tall canvas `#trendChart`), Chart.js 2.8 `type: 'line'`:
   - labels: years with sum > 0 as strings; dataset `label: 'Volume/Year (ML)'`; `borderColor: '#0b3c5d'`,
     `backgroundColor: 'rgba(11,60,93,0.08)'`, `fill: true`, `lineTension: 0` (straight segments), `pointRadius: 2`,
     `borderWidth: 2`.
   - options: `responsive: true`, `maintainAspectRatio: false`, `animation: false`, legend hidden; x ticks
     `autoSkip: true, maxRotation: 90, minRotation: 0`, x grid lines off; y `beginAtZero: true`, grid
     `rgba(0,0,0,0.05)`, axis title `'Volume (ML)'`; tooltip label `parseFloat(item.yLabel).toFixed(1) + ' ML'`.
4. Checksum line (`.checksum`, 12 px, `#64748b`, right aligned): `'Trend total: ' + sum.toFixed(1) + ' ML'` (sum of the
   plotted values, which equals the polygon's SUMVOLUME total for 1995..2024).
5. Footnote (12 px, `#475569`): `* Total volume of extracted water per year based on previous three years average`.
6. Right aligned `Reset` button row.

### 4.2 Water use mode panel (`renderWUPanel`)
Same layout with these differences:
1. Stat cards: `Bores` (count of OBJECTID, which counts bore aquifer records, not unique RNs) and
   `Total volume per year` = server `sum(Rate__avg_prev_3yr_)` as `total_rate`, `.toFixed(1)` + `ML/year`.
2. `Contributing formation/s`: `groupByFieldsForStatistics: ["FORMATION"]`, `sum(ML_Bore)`, key `FORMATION || 'Unknown'`,
   swatch `hsl(${i*50}, 70%, 60%)`, click filter `FORMATION = '<name>'`, `Reset` button id `resetWU`.
3. Trend: `sum(Vol_<year>)` for 1995..2024, line `borderColor: '#1d4ed8'`, `backgroundColor: 'rgba(29,78,216,0.08)'`,
   otherwise identical options and tooltip.
4. Checksum: `Trend total: <sum> ML`.
5. Footnote: `* Total volume of groundwater use per year based on previous three years average`.

### 4.3 Aggregations available (what is aggregated by what)
- By polygon: well or bore count; three year average volume; per year volume 1995..2024 (line); total volume by
  formation (list with percentages). All statistics are server side `outStatistics` queries on the feature services.
- Not aggregated anywhere: by operator (TENURE_HOL), by basin, by tenure, by bore status, by year count of wells, nor
  any whole of CMA totals. There are no statistics before a polygon is drawn.

## 5. Legend content

- Esri `Legend` widget, bottom right, driven by `layerInfos`:
  - CSG mode: `{ layer: csgLayer, title: "CSG Water Production (ML)" }`.
  - WU mode: `{ layer: wuLayer, title: "Water Use Volume (ML)" }`.
- Each shows a continuous heatmap ramp built from the colour stops in section 1 with the renderer's own sub title
  blanked (`legendOptions: { title: " " }`); no min or max labels are set in code, so the library defaults apply.
- Towns, the drawn polygon and the callout layer are not in the legend.
- The statistics panel's formation list doubles as an ad hoc legend of formation shares, but its colours are rank
  based and are not drawn on the map.

## 6. Layout and interaction patterns

### 6.1 Chrome (all absolutely positioned over a full screen `#viewDiv`)
- Top centre pill `.topbar` (white, `border-radius: 999px`, shadow `0 6px 18px rgba(0,0,0,.15)`, padding 8 px, z 1100)
  holding a `.segmented` control (background `#f1f5f9`, inner padding 4 px). Buttons: `Groundwater extraction by CSG`
  (id `btnCSG`, active at start) and `Groundwater use by other users` (id `btnWU`). Button text 600 weight `#334155`,
  padding 8 px 16 px, `white-space: nowrap`; active state white background, shadow `0 1px 4px rgba(0,0,0,.12)`,
  colour `#0f172a`.
- Bottom centre `#bottomControls` (bottom 20 px, `rgba(255,255,255,.95)`, radius 10 px, gap 10 px, z 1050) with
  `.esri-button` styled buttons: background `#007ac2`, white 700 text, radius 8 px, padding 10 px 16 px; disabled
  `#9aa6b2` with `cursor: not-allowed`.
- Bottom left zoom pill `#zoomSplash` (bottom 20 px, left 12 px, radius 999 px, 2 px border `#ef4444`, 600 weight 14 px,
  z 1030): `<strong>Zoom:</strong>` then `#zoomMeters` (initial `, `) then `#zoomHint` (initial `Zoom in to see labels`).
  On every `scale` or `center` change: `zoomMeters = Math.round(view.resolution * view.width)` (ground width of the view in
  metres) shown as `${(zoomMeters/1000).toFixed(1)} km`; `isZoomed = view.scale < 90000` toggles class `green`
  (border `#22c55e`, text `#16a34a`, background `#dcfce7`). Hint text:
  - zoomed in, CSG: `Well name labels visible`; WU: `RN labels visible`
  - zoomed out, CSG: `Zoom in for well names`; WU: `Zoom in for RNs`
- Right panel `#resultDiv.panel` (top 15 px, right 15 px, width 450 px, `max-height: calc(100vh - 40px)`, padding 18 px,
  vertical scroll, radius 12 px, shadow `0 4px 16px rgba(0,0,0,.25)`), hidden until an analysis completes.
- Legend widget bottom right (esri default styling).

### 6.2 Design tokens worth reusing
- Stat card: background `#f8fafc`, border `1px solid #e2e8f0`, radius 10 px, padding 10 px, centred text.
  `.stat-title` 12 px uppercase `#6b7280` 700 letter spacing .3 px; `.stat-value` 22 px 800 `#0ea5e9`; `.stat-unit`
  12 px 600 `#334155` with 2 px left margin.
- `.panel-heading` 15 px 700 `#0f172a`, margin 14 px 0 6 px.
- `.legend-item` padding 8 px, radius 8 px, hover `#f1f5f9`, swatch 12 x 12 radius 3 border `rgba(0,0,0,.15)`,
  `.legend-pct` 800 `#334155`.
- Chart line colours: CSG `#0b3c5d` on `rgba(11,60,93,0.08)`, water use `#1d4ed8` on `rgba(29,78,216,0.08)`.

### 6.3 Interaction summary
1. One dataset at a time via the segmented toggle; switching keeps the camera and reruns any open analysis.
2. Scale dependent detail: heatmap everywhere, individual labelled points only within 9 km of centre below 1:90,000,
   with a persistent traffic light pill telling the user why labels are or are not visible and how wide the view is.
3. Draw a polygon to get numbers; the panel is the only place totals appear. Drill down by clicking a formation row,
   Reset to return. Clear removes the polygon and hides the panel.
4. Popups: stock esri popup on feature click, three or four plain text lines, no charts.
5. No URL state, no deep links, no keyboard shortcuts, no hover, no 3D extrusion (points are flat icons on the ground
   even though the view is a SceneView), no basemap switcher, no layer list widget.

## 7. What to carry into the story map (recommendations, not findings)

- Wording to reuse: `Groundwater extraction by CSG`, `Groundwater use by other users`, `Wells`, `Bores`,
  `Total volume per year` with `ML/year`, `Contributing formation/s`, `Well name`, `Annual rate since commencement`,
  `Current rate`, `RN`, `Bore Status`, `Formation`, `CSG Water Production (ML)`, `Water Use Volume (ML)`,
  `Volume (ML)` axis title, `Trend total: N ML`.
- Definitions to match so our numbers agree with OGIA's tool: annual rate since commencement = SUMVOLUME divided by
  (Last_Prod minus First_Prod plus 1); current rate = mean of 2022, 2023 and 2024 volumes; water use "total volume per
  year" = Rate__avg_prev_3yr_ (per bore) or its sum (per area). Use two decimals for the per well rates and one decimal
  for area totals as the app does, but add en-AU thousands separators per the spec.
- Colour cues: orange `#ff8c42` for CSG well points and black for water bores are this app's point colours (the spec's
  operator, basin and aquifer palettes take priority in the story map; these two can serve as the "plain" fallback
  style). The two blue heatmap ramps are a good reference for a muted density or volume style.
- Replace the em dash placeholder `, ` with `n/a` or a middle dot in our popups (copy rule: no dashes).
- The scale dependent label pill is a pattern worth copying for the 3D model: show well names only near the camera and
  tell the user so.
- Nothing here constrains D4: build the timeline from the spec, and reuse the year range 1995..2024 (2025 for CSG where
  VOL_2025 exists) and the three year average semantics above for the readout.
