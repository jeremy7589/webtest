# OGIA LiDAR tool and LiDAR Explorer: review for Explore v2

Sources (read 2026-12-10):
- scratch:dl/tools/lidar.html (8,581 bytes, read fully): OGIA's published "OGIA Lidar Tool",
  saved from https://office-of-groundwater-impact-assessment.github.io/web-tools/lidar/ (ArcGIS JS 4.25, dark theme).
  Identical copies: dl/ogia/gh-lidar.html.
- /home/user/webtest/lidar_explorer/lidar_ogia_app_v2_3.html (558,572 bytes, 3,923 lines): the owner's "OGIA LiDAR Explorer"
  v2.3.0 (BUILD_DATE 2026-10-14, version note "8 December 2026", ArcGIS Maps SDK 5.1 web components, light theme). Read by
  grep plus the HTML panels (lines 847 to 1358) and the code regions for epochs, layers, compare, transect, heat map,
  inspect, share URL and provenance. Lines 853, 1230 and 1353 are 84 KB base64 Queensland Government logos (skipped).
  Identical copies: scratchpad/apps/lidar.html, dl/ogia/user-lidar.html.
- Service metadata already on disk: dl/ogia/svc/img-*.json (the 11 ImageServers), dl/layer_meta.json and
  dl/ogia/svc/LiDAR_tool_QAQC.json (QA/QC polygons), dl/owner_items.json (AGOL item records), harvest/lidarqaqc.json
  (102 QA/QC polygons, GeoJSON). The readme PDF (https://www.dlgwv.qld.gov.au/__data/assets/pdf_file/0003/1713837/lidar-tool-readme.pdf)
  was NOT readable: dl/ogia/lidar-readme.pdf is a 5 KB Cloudflare "Just a moment..." challenge page.
- Subsidence facts: scratch:research/uwir2025.md section 12 (verified copy for the story).

## Summary (read this first)

Both apps are built on the same eleven 1 m LiDAR digital elevation models (Arrow Energy surveys 2014-15, 2020, 2021 and
OGIA hosted surveys 2022 to May 2026), published as cached elevation ImageServers in the qgsp ArcGIS Online organisation
(HrMiNYsSqqPpLTDE, the same org as every OGIA feature service we harvested). Neither app has a TimeSlider, a swipe widget
or a time-enabled layer. "Scrolling through surveys" means:

- Published tool: eleven elevation profiles drawn at once along a user-drawn section line (ArcGIS ElevationProfile widget,
  one coloured line per capture). That is the whole app: scene + search + legend + profile widget + an instruction box.
- Explorer v2.3: a capture list (newest first) with a radio to drape ONE capture as hillshade, a "Compare two" mode that
  fades a ghost capture over a solid one with a 0 to 100 % slider, a transect with Chart 1 (profiles) and Chart 2
  (elevation through time, one point per capture), a B minus A change chart, an area heat map (net, rate, pair, tilt),
  and an Inspect click that tabulates the elevation of all eleven captures at a point. The time axis is a horizontal
  timeline strip (2014-06 to 2027-01) with a tick per capture midpoint; clicking a tick toggles the capture.

The rasters themselves are not harvestable (TilesOnly LERC caches at a single 1:3,780 level, about 93 x 104 km each at
1 m), so our 3D app cannot show hillshade, change or profiles. It can carry the capture catalogue, the footprints, the
QA/QC polygons (already harvested, not yet packed), the wording and the measured subsidence facts, and deep link to the
Explorer. Section 7 lists this precisely.

## 1. Layers and services

### 1.1 The eleven LiDAR captures (both apps, same ImageServers)

Base URL (TILES): `https://tiles.arcgis.com/tiles/HrMiNYsSqqPpLTDE/arcgis/rest/services/<name>/ImageServer`.
Every service: 1 band, pixelType F32, pixel size 1.0 x 1.0 m, spatialReference 102100/3857 (Web Mercator), no vertical
coordinate system declared, cacheType "Elevation", serviceDataType esriImageServiceDataTypeElevation, capabilities
"Image,TilesOnly,Tilemap" (tiles and elevation queries only; no exportImage, no server-side identify), one LOD with
minScale = maxScale = 3779.52, no published min/max/mean statistics, noData not declared (the Explorer treats -999999,
the service noDataValue and demResolution -1 as no data). Elevation values are metres (AHD for the three Arrow services
whose metadata we have; the OGIA ones carry no description).

Explorer EPOCHS table (lines 1373 to 1384; id, label, short, capture window, midpoint used for time maths, service,
Explorer colour, published tool profile colour, bounding extent of the service in degrees, gap from the previous midpoint
as the Explorer prints it):

| id | label | short | window | midpoint | service | Explorer colour | 4.25 tool colour | extent lon / lat | gap |
|---|---|---|---|---|---|---|---|---|---|
| e2014 | Nov 2014, Feb 2015 | 2014 to 15 | 2014-11-01 to 2015-02-28 | 2014-12-30 | lidar_2014_w | #6C4796 | #8400A8 | 149.87..151.42 / −27.65..−26.02 (154 x 181 km) | |
| e2020 | Oct, Nov 2020 | 2020 | 2020-10-01 to 2020-11-30 | 2020-10-31 | Arrow_2020_web | #1C66A4 | #E69800 | 150.55..151.43 / −27.85..−26.69 (87 x 130 km) | 5 y 10 mo |
| e2021 | Nov, Dec 2021 | 2021 | 2021-11-01 to 2021-12-31 | 2021-12-01 | Surat_Basin_1m_DEM_AAM_2021_ | #147785 | #0047AB | 150.86..151.25 / −27.58..−26.99 (39 x 66 km) | 13 mo |
| e2022 | Jun, Aug 2022 | 2022 | 2022-06-01 to 2022-08-31 | 2022-07-16 | LiDAR2022_Nov_Reprocessed | #237447 | #4CE600 | 149.95..151.44 / −27.89..−26.21 (147 x 187 km) | 7 mo |
| e2023a | May, Jun 2023 | May 23 | 2023-05-01 to 2023-06-30 | 2023-05-31 | LiDAR_2023_May_WGS84 | #67751D | #Ffffb1 | 150.51..151.44 / −27.68..−26.75 (93 x 104 km) | 10 mo |
| e2023b | Aug 2023 | Aug 23 | 2023-08-01 to 2023-08-31 | 2023-08-16 | dem_lerc_Surat_CMA_2023_OGIA_august | #916A00 | #FF5733 | same as May 23 | 3 mo |
| e2023c | Oct 2023 | Oct 23 | 2023-10-01 to 2023-10-31 | 2023-10-16 | dem_lerc_Surat_CMA_2023_OGIA_october | #A65316 | #FFD700 | same | 2 mo |
| e2024a | May 2024 | May 24 | 2024-05-01 to 2024-05-31 | 2024-05-16 | May_2024WGS84_v2_tif | #A73676 | #00FFFF | same | 7 mo |
| e2024b | Oct 2024 | Oct 24 | 2024-10-01 to 2024-10-31 | 2024-10-16 | LiDAR_October_2024_1m | #AA3C27 | #FF1493 | same | 5 mo |
| e2025 | Jul 2025 | Jul 25 | 2025-07-01 to 2025-07-31 | 2025-07-16 | July_2025_1m_84 | #48596E | #BFFF00 | same | 9 mo |
| e2026 | May 2026 | May 26 | 2026-05-01 to 2026-05-31 | 2026-05-16 | May_2026_1m_WGS84_tif | #003C6A | #FFFFFF | same | 10 mo |

Published tool titles differ slightly: "LiDAR (May 2026)", "LiDAR (July 2025)", "LiDAR (Oct 2024)", "LiDAR (May 2024)",
"LiDAR (October 2023)", "LiDAR (August 2023)", "LiDAR (May 2023 - June 2023)", "LiDAR (June 2022, August 2022)",
"LiDAR (November 2021, December 2021)", "LiDAR (October 2020, November 2020)", "LiDAR (November 2014, February 2015)".
The QA/QC layer calls the 2025 capture "LiDAR (July - August 2025)" (see section 5); the Explorer notes this conflict.

Extents are the services' tile bounding boxes, not data coverage. The 2014-15 and 2022 captures are Arrow's whole Surat
Gas Project area (about 150 x 180 km); 2021 is a small 39 x 66 km block; everything from May 2023 on shares one
93 x 104 km frame (lon 150.51 to 151.44, lat −27.68 to −26.75: the Condamine Alluvium floodplain between Dalby, Cecil
Plains, Millmerran and Chinchilla, where UWIR 2021 requires Arrow to fly LiDAR annually).

Provenance text on the three Arrow services (ImageServer description, verbatim after HTML stripping):
- lidar_2014_w: "High resolution elevation data (1m DEM) captured between November 2014 to February 2015 for Arrow Energy
  Pty Ltd. Key metadata details include: - Horizontal Accuracy: +/- 0.15m @ 68% CI - Vertical Accuracy: +/- 0.07m @ 68%
  CI - Point Density: 4ppsm - Classification: Ground / Non-Ground - Datum: GDA94 + AHD (AusGeoid09) This service delivers
  an elevation layer with a LERC cache for performant 3D visualisation and profile querying. ... This dataset is not
  currently available for download or purchase." Copyright "© Arrow Energy Pty Ltd 2023".
- Arrow_2020_web: "captured between 15 October 2020 to 6 November 2020 for Arrow Energy Pty Ltd ... Horizontal Accuracy:
  +/- 0.20m @ 68% CI - Vertical Accuracy: +/- 0.05m @ 68% CI - Point Density: 4ppsm - Classification: Ground (ICSM L2) /
  Non-Ground - Datum: GDA2020 + AHD (AusGeoid2020)".
- Surat_Basin_1m_DEM_AAM_2021_: "captured between 15 November 2021 to 22 December 2021 for Arrow Energy Pty Ltd ...
  Horizontal Accuracy: +/- 0.10m @ 68% CI - Vertical Accuracy: +/- 0.05m @ 68% CI - Point Density: 4ppsm ... Datum:
  GDA2020 + AHD (AusGeoid2020)".
- The eight OGIA services (2022 to 2026) have empty descriptions. AGOL item snippets: July_2025_1m_84 =
  "dem_lerc_Surat_CMA_2025_OGIA_July" (item created 2026-08-17), May_2026_1m_WGS84_tif = "ogia lidar may 2026 1m"
  (created 2026-09-30, tag "lidar"). The Explorer's own manifest says for every capture: verticalDatum "Verify source
  metadata", verticalAccuracy "Not supplied in app configuration".

### 1.2 How each app draws the captures

Published tool (lidar.html): the captures are NOT drawn as layers by the app code. Each is an `ElevationLayer` used only as a
`type: "query"` profile source in the ElevationProfile widget (eleven profiles, colours above, `visibleElements:
{ selectButton: false, uniformChartScalingToggle: false }`, widget docked bottom-right, CSS width 650 px). Whatever is
visible on the map comes from the web scene (section 1.3).

Explorer v2.3:
- `e.elev = new ElevationLayer({ url, title: label })` per capture, for profiles, point queries and heat-map sampling
  (`queryElevation` with `demResolution: "finest-contiguous"`, or "auto" above 8,000 sample points). Never set as ground.
- `ImageryTileLayer` per capture, created on demand (`ensureImgLayer`): title `LiDAR <label>`, `renderer =
  RasterShadedReliefRenderer({ hillshadeType: "traditional" | "multi-directional", altitude: 45, azimuth: 315, zFactor: 1,
  scalingType: "adjusted" })`, opacity 0.85 (slider 10 to 100 %), `minScale: 24000` (NATIVE_MAX_SCALE: live 1 m tiles only
  when zoomed in past 1:24,000), `listMode: "hide"`, `legendEnabled: false`. Only the selected capture (or the A/B pair) is
  visible. Hillshade is a greyscale relief; there is no elevation colour ramp on the live tiles.
- "Generate terrain" (Advanced, at 1:32,000 or closer): samples the selected capture(s) on a grid over the view, builds a
  `Mesh` graphic (absolute height, `mesh-3d` fill, colorMixMode multiply) in a GraphicsLayer and paints it in the chosen
  style. Styles (select `selStyle`): "Hillshade", "Multi-directional hillshade" (az 225/270/315/360 weighted
  0.15/0.25/0.35/0.25), "Tinted hillshade", "Contours (lines)", "Slope (% rise)".
  - Tinted hillshade colour ramps (RAMPS, RGB stops, applied over the 2nd to 98th percentile of elevation in view; legend
    shows "<lo> m · elevation in view · <hi> m"):
    terrain "green · sand · brown · white" [38,84,64] [120,180,100] [230,220,150] [170,110,60] [245,245,245];
    spectrum "blue → red" [49,54,149] [69,117,180] [116,173,209] [171,217,233] [255,255,191] [253,174,97] [244,109,67]
    [215,48,39] [165,0,38]; viridis "purple → yellow" [68,1,84] [65,68,135] [42,120,142] [34,168,132] [122,209,81]
    [253,231,37]; copper "dark → light" [35,18,8] [110,60,30] [180,120,75] [230,190,150] [255,240,220]; ocean "deep blue →
    white" [8,29,88] [37,52,148] [34,94,168] [29,145,192] [65,182,196] [127,205,187] [199,233,180] [237,248,217]
    [255,255,255]. Default "terrain".
  - Contours: interval "Auto (about 12 lines in view)" or 0.5 / 1 / 2 / 5 / 10 / 20 m, index line every 5 x interval.
    Legend text "<interval> m interval · <n> lines · index every <5i> m". Colours: capture A index [245,165,36] width 1.8,
    ordinary [248,250,252] width 0.9; capture B index [56,189,248], ordinary [125,211,252].
  - Slope: Horn 3x3 on the sampled grid, % rise, 7 classes with breaks 0.5, 1, 2, 5, 10, 20 and YlOrRd colours
    [255,255,204] [255,237,160] [254,217,118] [253,141,60] [240,59,32] [189,0,38] [128,0,38]; labels "<0.5", "0.5 to 1",
    "1 to 2", "2 to 5", "5 to 10", "10 to 20", "≥20"; note "Slope in % rise (1 % = 1 m per 100 m; 5 % ≈ 2.9°, 20 % ≈ 11.3°)."
  - Vertical exaggeration 1 to 10x (chips 1x 2x 3x 5x 10x) stretches generated surfaces around their mean elevation only;
    "Sink surfaces into the scene ground" lowers the scene ground under the generated area with feathered edges.

### 1.3 Vector and auxiliary layers

- Web scene `d88ab1ab597447d0933356f832f4258d` (AGOL item "lidar_scene", snippet "Lidar Scene", tag lidar, public,
  ViewingMode-Local, created 2024-11-18, modified 2026-10-01, 1,887 views). Both apps load it (`WebScene({ portalItem })`);
  the Explorer falls back to `Map({ basemap: "satellite", ground: "world-elevation" })` centred 149.6, −26.7 zoom 8 with the
  toast "The OGIA web scene could not be loaded. Showing satellite imagery with world elevation instead." Its operational
  layer list was not harvested (only the item record), so the exact scene layers are unconfirmed. Inference: it holds the
  QA/QC polygon layer (the QA/QC feature service was created seven minutes before the scene on 2024-11-18 and both were last
  updated within 15 minutes of each other on 2026-10-01, the day after the May 2026 ImageServer was published; the
  Explorer's Data pane calls it "The existing QA/QC layer"). The Explorer surfaces the scene layers only through
  `<arcgis-layer-list>` ("Scene layers") and `<arcgis-legend>` in its Basemap pane; the published tool through its Legend
  Expand widget.
- Cadastre: `https://spatial-gis.information.qld.gov.au/arcgis/rest/services/PlanningCadastre/LandParcelPropertyFramework/MapServer/4`.
  Published tool: a FeatureLayer used as a Search source (`searchFields: ["lotplan"]`, `displayField: "LotPlan"`,
  `exactMatch: false`, placeholder "LotPlan: 235AG1047", `allPlaceholder: "Find Adress or LotPlan"` [sic], default
  sources included, `popupEnabled: false`). Explorer: `<arcgis-search all-placeholder="Find an address, place or Lot/Plan
  (e.g. 235AG1047)">` plus a cadastre FeatureLayer source, and `queryFeatures(intersects point, outFields ["lotplan"])` to
  print "Lot / Plan" in the Inspect result (8 s timeout, silent on failure).
- Explorer GraphicsLayers (all `listMode: "hide"`, `legendEnabled: false`): "Inspected point" (marker: simple-marker circle
  colour [39,92,109,0.95] size 11, white outline width 2), "LiDAR capture footprints" (one polygon per capture from
  `ElevationLayer.fullExtent`, simple-fill transparent with outline in the capture colour width 1.5; toggled by "Show
  capture footprints"), "Heat map area" (simple-fill [39,92,109,0.06], outline [39,92,109,0.95] width 1.5), the heat-map
  raster (canvas painted into a layer), the generated surfaces layer (absolute height), compare labels.
- Basemap gallery (Explorer, `<arcgis-basemap-gallery>`); the published tool's basemap is whatever the scene holds.
- Published tool popup settings: `defaultPopupTemplateEnabled: false, dockEnabled: true, dockOptions: { buttonEnabled:
  false, breakpoint: false }`, so scene layers with popupInfo open docked popups; the cadastre search does not.

## 2. Time and epoch controls

Neither app uses TimeSlider, timeExtent, timeInfo or Swipe (grep over both files finds none; the Explorer's only "swipe"
word is its "ghost" slider). Time is handled as a catalogue of eleven discrete captures:

### 2.1 Published tool
One control: the ElevationProfile widget. The user presses "New Profile", clicks to start, moves, double-clicks to finish;
the chart draws eleven lines (one per capture, legend by title and colour), hover gives distance and elevation per line,
and the widget's own statistics (min, max, gain, loss per profile) appear in its legend. Nothing on the map changes with
time; there is no way to show one survey's surface versus another except by reading the profile.

### 2.2 Explorer v2.3
- Capture lists: three lists built by `buildEpochUI()`, always newest first, each row = colour swatch + name + sub label +
  controls. Transect list: sub label "Elevation surface · nominal 1 m", a magnifier button "Zoom to this capture's extent"
  and a checkbox "Show on the profile chart"; between rows a gap line "<n> mo between captures" or "<y> y <m> mo between
  captures" (class `big` when 24 months or more, so the 5 y 10 mo gap 2015 to 2020 stands out). Terrain list: radio
  "layerEpoch" with a first row "None / basemap only"; sub label "1 m LiDAR". Heat list: checkboxes, sub label changes to
  "bounding extent overlaps" (green), "no coverage here, skipped" (amber) or "coverage unknown" after the area is chosen.
- Presets (chips): "All", "None", "Newest two", "Oldest and newest" for the charts; "All", "None", "Only those covering
  the area" for the heat map. Counter "<k> of 11".
- Timeline strip (`renderTimeline`): axis from 2014-06-01 to 2027-01-01, year labels every odd year (2015, 2017, ...), one
  tick per capture at its window midpoint in the capture colour (`on` when included); in the compare variant two pins "A"
  and "B" sit on the chosen captures. Clicking a tick toggles that capture in every chart.
- Dock filter chips above the charts: short labels ("May 26", "Jul 25", ... "2014 to 15") with a colour dot, title "<label>, click to include or exclude from every chart"; one Set `state.onChart` drives Chart 1, Chart 2 and the CSV.
- Single capture drape: radio in the Terrain list; `state.activeLayer`; URL param `L`.
- Compare two (Advanced): selects A and B (defaults A = Jul 2025, B = May 2026), a swap button "⇄", "Solid surface" A|B
  segment, slider "Ghost · <ghost short> over <solid short> · 50%" (0 to 100). Ghost opacity = layer opacity x pos/100;
  the ghost layer is reordered above the solid one. On-map labels top-left/right: "A" tag + "<label> · solid" or
  "<label> · ghost 50%" (A label colour [255,214,130], B [125,211,252]). Note verbatim: "The solid surface stays put; the
  other one appears over or under it as a ghost as you move the slider (0% hidden, 100% fully there), so a hill or a pit
  that changed between the two dates emerges out of the reference. Each surface carries a label with its date." Compare
  timeline shows A/B pins. URL param `cmp=a,b,pos`, `sd=b` when B is solid.
- Change pair for the B − A chart: selects "A · reference" and "B · comparison" (defaults second newest and newest, or
  auto-picked as the earliest and latest capture covering at least 50 % of the transect), "Change threshold (m)" default
  0.05 with title "Display filter only. This is not a validated detection limit or survey uncertainty.", "Update
  automatically" switch, "Sample" button.
- Chart 2 "Elevation through time · one value per capture" (Advanced): mean or median of the sampled elevations per capture
  plotted against the capture midpoint, with a dashed least-squares line; "Common ground only" switch (only positions
  covered by every included capture; needs at least max(10, 20 %) shared positions); captures covering less than half the
  transect are excluded and named.
- Heat map (Advanced): the only "difference product" over an area. Metrics (select text verbatim): "Net change · latest −
  earliest capture in each cell", "Rate of change · m/year fitted through all captures", "Two captures · B − A (pair from
  the Transect panel)", "Change in slope · tilt caused by uneven movement, latest vs earliest (%)". Detail "Coarse (fast)"
  80 / "Medium" 140 / "Fine (slower)" 200 cells along the longer side. Thresholds: Transect threshold (m) for net and pair,
  "Rate display threshold (m/year)" 0.005, "Change-in-slope display threshold (%)" 0.10; "Hide changes smaller than the
  threshold" on by default. Each cell records its own first and last capture, so the result reports "Survey windows vary
  across <n> date combinations" when captures do not all cover the area.
- Readout capture: the hover elevation in the bottom bar reads from compare B, else the active layer, else the newest
  capture (`readoutEpoch`), labelled with the short name ("May 26 12.34 m").

## 3. Popups and point queries

### 3.1 Published tool
No app-defined popups. Scene layer popups (if the scene defines them) dock, without the dock button. The only "query" is the
profile: ArcGIS ElevationProfile shows, per profile line, the elevation at the hovered distance and its min/max/gain/loss
statistics, in metres (widget defaults, `elevation-unit` not set in 4.25 code). The cadastre search is popup-less.

### 3.2 Explorer v2.3
- Hover readout bar (bottom of the map): "<lat>, <lon> · WGS84" to 5 decimals, "<short> <z.toFixed(2)> m" or "no data",
  "Scale 1:<n>". Elevation comes from `queryElevation(point, demResolution "finest-contiguous")` on the readout capture,
  debounced 160 ms.
- Inspect (rail "Inspect", shortcut I, button text "Read a point on the map" → "Reading… click the map (Esc to stop)",
  crosshair cursor). One click queries all eleven ElevationLayers with a 5-point cross (centre plus 5 m E, W, N, S) in a
  single request each, drops a marker and renders:
  - "Point (WGS84)" lat, lon to 6 decimals; "Lot / Plan" from the cadastre or ", "; "Captures with data" "<k> of 11".
  - Table columns: "Capture" (swatch + label) | "Elev m" (2 dp or "no data") | "Δ prev" | "Δ first" | "Slope %" (2 dp plus
    compass direction the ground falls towards; hover title "<deg>° · falls towards <dir> (<deg>°)"). Delta cells are
    classed fall / rise when beyond ±0.005 m; `fmtDelta` prints "+0.12" / "−0.08" / ", ".
  - Note: "Slope is taken across 10 m centred on the point (heights 5 m east, west, north and south), in % rise; hover a
    value for degrees and the exact downslope direction."
  - "Copy as CSV" (Advanced) header `capture,elevation_m,delta_prev_m,delta_first_m,slope_pct,downslope_aspect_deg`, first
    line `# OGIA LiDAR Explorer point export <iso> · WGS84 lat <lat> lon <lon> · lot/plan <lotplan>`.
  - Status while reading: "Reading 11 captures at <lat>, <lon>…"; empty state "No point read yet."
- Transect sampling: the drawn polyline is densified to n = clamp(round(length / 2 m), 40, 700) positions (about 2 m
  spacing up to 1.4 km, coarser beyond), one Multipoint `queryElevation` per capture, three in parallel; dock meta
  "<length> · <k> pts · sampled <done>/<total>". Chart 1 is the ArcGIS `<arcgis-elevation-profile>` with
  `elevation-unit="meters" distance-unit="metric"`, select/start/clear buttons and legend hidden; one `query` profile per
  included capture, colour = capture colour.
- Change chart (B − A, canvas): y in metres, dashed threshold bands, red-brown fill rgba(170,60,39,.22) below zero and teal
  rgba(39,92,109,.22) above, line #023A57. Stat tiles: "Mean change", "Median", "Minimum change <v> m at <dist>",
  "Maximum change <v> m at <dist>", "Lowered ≥ <thr> m <x>% of valid samples", "Both captures cover <x>% of sample
  positions". Note: "<B label> minus <A label>. <valid>/<n> paired samples, spacing ≈ <s> m. Actual DEM resolution: A <r>;
  B <r>. Negative = B lower than A (B is the earlier capture). Threshold is a display filter, not survey uncertainty." A
  flat-run warning is prefixed when a capture is perfectly flat for 20 m or more: "Caution: <short> is perfectly flat over
  <d> (longest stretch from <d>). Flat stretches are usually water surfaces or filled voids, so elevation and slope changes
  there are not ground movement."
- Slope view of the same chart: lines for A and B in % rise; tiles "Mean slope A (<short>)" "<v> % (<deg>°)", "Mean slope
  B", "Steepest on B <v> % at <dist>", "End-to-end grade A → B (over <d>)", "Change in end-to-end grade", "Largest local
  change in slope <v> % at <dist>". Note explains "end-to-end grade is the overall fall between the first and last positions
  both captures cover, the figure that matters for drainage and irrigation layouts."
- Chart 2 summary tiles: "Net elevation change <±v> m", "Average change <±v> m/year", "Trend" badge "Lower elevation" /
  "Higher elevation" / "Within display threshold" (|net| < threshold) / "Need two captures", "Compared <first> → <last> ·
  <y> years", "Linear fit, all captures <±v> m/year · r² <r>", "Captures used <k> of <n> · <e> excluded". Method text
  starts "Method: mean of the LiDAR elevations sampled every ~<s> m along the <L> transect ..., one value per capture. Net
  change = latest minus earliest capture; average change = net change ÷ years between them. Threshold 0.05 m is a display
  filter, not an uncertainty limit. Capture dates use window midpoints."
- Heat-map result: legend bar with "−<scale> <unit> · no change · +<scale> <unit>" (scale = 98th percentile, min display
  range; tilt variant "<thr> % · change in slope · ≥ <scale> %"), tiles "Comparable grid cells <n> (<pct>%)", "Mean of cell
  changes" or "Mean of cell rates", "Lowering ≥ <thr> <unit> <pct>% of comparable cells", "Rise ≥ <thr> <unit>", "Minimum
  change", "Maximum change" (tilt: "Mean change in slope", "Cells tilted ≥ <thr> %", "Largest change in slope <v> % (≈ <n>
  mm per km)", "Cell size used", "Indicative noise floor ≈ <v> % for 0.05 m survey noise"). "Places to explore": ranked
  local extremes "<±v> m" / "<lat>, <lon> · WGS84 · <k> captures" / "<first label> → <last label>" with a "Go" button
  (goTo scale max(3000, cell x 300), tilt 35); empty text "No valid local extremes exceed this display threshold. This does
  not establish ground stability." Downloads: "Download heat map bundle", "Download values CSV".
- Measure pane: "Distance", "Area", "Clear"; "Pick Distance or Area, then click on the map. Double-click to finish.";
  "Distance reports direct, horizontal and vertical separation. Area measurements use a planar calculation and do not
  represent terrain surface area."
- Go to coordinates: input placeholder "-26.6178, 150.1852", "WGS84 decimal degrees, latitude then longitude."; swaps
  lat/lon if entered the other way; toast "Moved to <lat>, <lon> · WGS84".

## 4. Legends and explanatory text (verbatim where short)

Published tool instruction box (Expand with question icon, top-left, collapses on any map click):
"Click the >> button to close this box" / "To start" / "• Find an area of interest, pan around, zoom in and out, or use the
search box above." / "• Click the "New Profile" button below." / "• Single-click on the map to initiate the section line."
/ "• Move the mouse to trace the desired section line." / "• Double-click to finish and process the section line." /
"Learn more about this application and the LiDAR metadata Read Me." (link to the DLGWV readme PDF). Legend: ArcGIS Legend
widget in a second Expand (legend icon), content = whatever the web scene provides.

Explorer v2.3:
- Header: "OGIA LiDAR Explorer" with sub "11 LiDAR captures · 2014 to 2026 · sections, change and point histories".
  Mode switch title: "Simple shows the everyday tools. Advanced adds Chart 2, the heat map, terrain styles, Generate
  terrain, Compare two, exaggeration and exports."
- Workflow card: "Start your analysis, Find a location → Draw a transect → Compare & export".
- Analysis note (Transect): "Display threshold ≠ measurement uncertainty. The threshold filters the display; it is not a
  survey accuracy or confidence limit. Confirm capture accuracy and vertical datum before interpreting small differences."
- Change note default: "Draw a transect, then the difference B − A is sampled here. Negative values mean B is lower than A."
- Terrain, Generate: "Pick a capture and a style, zoom to 1:32,000 or closer, then press Generate." and "Hillshade styles
  show live 1 m tiles automatically once you are zoomed in past about 1:24,000. Generate builds a real 3D surface per
  selected capture from the LiDAR heights for exactly the view you are looking at (available at 1:32,000 and closer),
  painted in the chosen style, and keeps it until you press Generate again or Clear."
- Coverage: "Show capture footprints", "Footprints are the bounding extents of each capture; coverage inside an extent can
  still be partial. Use the magnifier next to a capture to zoom to it."
- Heat map lead: "Compares the LiDAR captures cell by cell across an area and paints where the ground has lowered (red) or
  risen (blue), so you know where to go and draw a transect." Threshold note: "Net and pair maps use the Transect threshold
  in metres (default 0.05 m). Rate maps use the separate m/year setting above; change-in-slope maps use the % setting.
  These are display filters, not validated detection limits."
- Inspect: "Click anywhere on the map to list the elevation from every capture at that spot, with the change since the
  previous capture."
- Help lead (Simple): "Compare the ground surface across 11 LiDAR captures: draw a transect for profiles, drape any capture
  over the terrain, or read the elevation history at a point." Help, Slope: "Heat map → Change in slope shows where the
  ground has tilted between the earliest and latest capture: uneven lowering changes the slope, uniform lowering does
  not." "About the data": list of the eleven captures with service names, then "All captures are 1 m LiDAR digital
  elevation models hosted by OGIA. Elevation values are in metres. Differences between captures include survey and
  processing uncertainty; treat small changes with care and check the metadata before drawing conclusions."
- Data & session pane ("Trace the result"): lead "Eleven capture windows, one transparent analysis. Review availability,
  save your setup and take the evidence with you." Interpretation block: "These are observed elevation differences. Survey
  uncertainty, processing, datum differences and real surface changes can all contribute. A display threshold does not
  establish detectable subsidence." / "Source grids are described as nominal 1 m DEMs. Sample spacing, actual DEM
  resolution and vertical accuracy are separate. Verify vertical datum and survey accuracy in the source metadata before
  formal use." / "Capture windows follow the supplied app configuration and require owner confirmation; time calculations
  use their midpoints. The existing QA/QC layer describes the 2025 capture as July, August, while this catalogue uses July.
  Generated terrain can be lifted or exaggerated for display." "Capture services" list: each capture with "Reachable" /
  "Unavailable" / "Checking", "<pct>% valid on transect", "Actual queried DEM resolution: ...", link "Source service
  metadata ↗" (`<url>?f=pjson`). Footer: "Review candidate v2.3 · built 8 December 2026. Operational release requires OGIA
  data validation and testing on the supported workplace browser."
- Evidence JSON `interpretation`: "Exploratory observed elevation differences, not a validated subsidence diagnosis. Verify
  datum, survey error, coverage and processing. Display thresholds are not detection limits."
- Layer status pill: "Zoom in to 1:24,000 or closer to see the 1 m terrain tiles (now 1:<n>)", "Loading <label> 1 m
  terrain tiles…", "Press Generate terrain in the Layers panel to render <style> of <shorts> for this view".
- Keyboard: "N new transect · Esc stop drawing or reading · I read a point". Draw hint: "Click to place points ·
  double-click to finish · Esc to cancel".
- Legends drawn by the app: tinted-hillshade ramp bar with lo/mid/hi labels; contour legend (orange index bands); slope
  swatch row with the seven class labels; heat bar red → transparent → blue (or the OrRd tilt ramp) with "no change" /
  "change in slope" in the middle. No legend for the live hillshade tiles (`legendEnabled: false`) or for the capture
  colours other than the swatches in the lists and chips.

## 5. QA/QC layer

Service: `https://services1.arcgis.com/HrMiNYsSqqPpLTDE/arcgis/rest/services/LiDAR_tool_QAQC/FeatureServer/1`, layer name
"LiDAR_tool_QAQC_v6" (AGOL item 4996447ee6bf4712895e116fcbbce38f "lidar_QAQC", public, created 2024-11-18, data last edited
2026-10-01 02:22 UTC). An earlier public item "QA/QC info" (LiDAR_tool_QAQC_v2, item c2ffa3d6289e480b888036972ea078dd,
modified 2026-07-30) still exists. Harvested as harvest/lidarqaqc.json (102 polygons, WGS84, geometryPrecision 4).
Not yet in surat3d/data/overlays/overlays.json (pack_overlays.py has no lidar/qaqc reference).

Schema: FID (OID), Dataset (string, displayField), Descriptio (string), Shape_Leng, Shape_Le_1, Shape__Area,
Shape__Length. No labels, no popupInfo in the service (htmlPopupType "esriServerHTMLPopupTypeAsHTMLText", so a client shows
the field list), capabilities "Query", 2,000 record limit. Service renderer: simple solid fill rgb(160,82,70) (brick red
brown), outline rgb(110,110,110) width 0.7. The web scene may override this; unconfirmed.

Geometry: every feature is a 1 km grid cell (about 1,017 x 1,016 m, Shape__Area ≈ 1.26 km²; Shape_Leng is 4000 for 67
features and 0 for the 35 May 2026 features added later). All 102 cells lie within lon 150.61 to 151.42, lat −27.63 to
−26.80, the Condamine Alluvium floodplain.

Values (Dataset: count; wording verbatim):
- "LiDAR (May 2026)": 35 cells. 20 x "Elevation surface accuracy may be compromised within the May 2026 LiDAR dataset.
  Refer to the readme file for more information." and 15 x "An elevation step is present in this area within the May 2026
  LiDAR dataset. Refer to the readme file for more information."
- "LiDAR (July - August 2025)": 29 cells. 26 x "Elevation surface accuracy may be compromised within the July - August 2025
  LiDAR dataset. ..." and 3 x "An elevation step is present in this area within the July - August 2025 LiDAR dataset. ..."
- "LiDAR (October 2024)": 15 cells, all "An elevation step is present in this area within the October 2024 LiDAR dataset.
  Refer to the readme file for more information."
- "LiDAR (May - June 2023)": 10 cells, elevation step.
- "LiDAR (May 2024)": 9 cells, elevation step.
- "LiDAR (August 2023)": 2 cells, elevation step.
- "LiDAR (October 2023)": 2 cells, elevation step.
No cells for 2014-15, 2020, 2021 or 2022. Two note types only: "elevation step" (a seam between flight blocks or
processing tiles) and "accuracy may be compromised" (whole-block caveat, 2025 and 2026 only).

Use in the apps: the published tool shows it through the web scene (legend + docked popup with Dataset and Descriptio);
the Explorer never references it in code, it is only reachable through the Basemap pane's scene layer list and legend, and
the Data pane sentence quoted above acknowledges the July, August versus July naming conflict. Neither app masks or warns
inside the charts when a transect or point falls in a QA/QC cell; that is a gap we can do better on (section 7).

## 6. Interaction patterns worth copying

1. Catalogue of discrete captures, newest first, each row swatch + name + one-line sub label + quiet controls (zoom
   magnifier, checkbox or radio), with "<n> mo between captures" gap rows that make the 2015 to 2020 hole visible.
2. A thin timeline strip with a coloured tick per capture at the window midpoint, odd-year labels, A/B pins, click-to-toggle.
   This maps directly onto our 1995 to 2060 year axis: LiDAR ticks at 2014-12, 2020-10, 2021-12, 2022-07, 2023-05/08/10,
   2024-05/10, 2025-07, 2026-05.
3. Presets as chips ("All", "None", "Newest two", "Oldest and newest") and short-label filter chips with colour dots.
4. A/B compare as "solid" plus "ghost" with a percentage slider and on-map labels naming each surface and its state.
5. A hover readout bar: coordinates · value of the active layer · scale; "no data" spelled out rather than blank.
6. A scale-dependent status pill telling the user why nothing is drawn and what to do ("Zoom in to 1:24,000 ...").
7. Simple / Advanced progressive disclosure, state preserved when switching, share links remembering the mode.
8. Share = URL hash of small keys (`threshold, stat, common, vp` (base64 Viewpoint JSON), `line, epochs, L, s, m, cmp, chg,
   r, ci, x, sd, sk`), plus "Save session" JSON and an "Export analysis JSON" with a source manifest (service URL,
   availability, requested versus actual resolution) and an interpretation sentence.
9. Every number carries its caveat next to it: "display filter, not detection limit", "dates are window midpoints",
   "bounding extents, coverage can be partial", "verify datum". Copy this tone for our modelled depths and predictions.
10. Inspect table pattern: one row per capture, value, Δ previous, Δ first, with colour classes only beyond a tolerance.
11. "Places to explore": ranked extremes with "Go" buttons that fly the camera and pre-read the point.
12. Footprints as outlines in the capture colour on the terrain; a magnifier per capture to zoom to it.
13. Keyboard: N (new transect), I (read a point), Esc (cancel); crosshair cursor and button text change while armed.
14. Toasts for recoverable errors ("Choose two different captures.", "Extent not available for this capture yet.").
15. Provenance pane listing each service with a "Source service metadata ↗" link (`?f=pjson`).

## 7. What our 3D app cannot and can replicate

### Cannot (no rasters on disk)
- The eleven 1 m DEMs were not harvested and cannot be: each is a LERC tile cache of about 93 x 104 km (2014-15 and 2022
  about 150 x 185 km) at 1 m, so about 10^10 cells per capture; the services are "TilesOnly" at one LOD (1:3,779.52) with
  no exportImage, no statistics and no download ("not currently available for download or purchase"). Nothing in
  scratchpad/harvest is raster.
- Therefore no hillshade drape, no compare/ghost fade, no transect profiles or B − A chart, no heat map, no point
  elevation history, no contours or slope classes from LiDAR. Our terrain is the coarse context DEM (lod.dem) and cannot
  show centimetre change; do not imply that it can.
- A runtime path exists but is out of scope for v2: a browser can fetch LERC tiles from tiles.arcgis.com and decode them
  (npm `lerc`), which is what ArcGIS `ElevationLayer.queryElevation` does client-side. It needs the network (fails in the
  kiosk/offline case) and a decoder; note it as a possible later "elevation history at this point" feature only.

### Can (data and wording already on disk)
- Capture catalogue: the table in section 1.1 (ids, labels, windows, midpoints, service names, colours, Arrow versus OGIA
  provenance, the three Arrow accuracy/datum statements) as a static "LiDAR surveys" strip in chapter 11 and a row in the
  Data tab; LiDAR ticks on the Explore timeline as in section 6 item 2. Say "11 captures, Nov 2014 to May 2026, 1 m DEMs"
  and that dates are survey windows.
- Footprints: the eleven service extents (five distinct rectangles) from dl/ogia/svc/img-*.json, drawn as outlines in the
  capture colours on the ground surface with the verbatim caveat "Footprints are the bounding extents of each capture;
  coverage inside an extent can still be partial."
- QA/QC polygons: pack harvest/lidarqaqc.json (102 x 1 km cells, about 10 KB packed) as a flat polygon overlay on the
  surface, fill rgb(160,82,70) at about 0.55 alpha, popup title "LiDAR QA/QC note", rows Dataset and Descriptio verbatim,
  footer link to the readme PDF; legend key "LiDAR QA/QC cell (1 km)". We can go one better than both apps: when the
  overlay is on, state the count per capture (May 2026: 35, Jul, Aug 2025: 29, Oct 2024: 15, May, Jun 2023: 10, May 2024: 9,
  Aug 2023: 2, Oct 2023: 2) and distinguish the two note types by hatch or outline.
- Wording for chapter 11 and the Data tab, reusing the Explorer's caveats: "observed elevation differences", "display
  threshold, not detection limit", "survey windows, midpoints", "verify datum". Our current chapter 11 copy ("About 13.5
  centimetres has been measured so far in the oldest fields beside the plain", "Since 2021 OGIA has tracked it with
  repeated LiDAR flights and satellite radar") stays true to uwir2025.md.
- Measured and predicted subsidence facts for copy (uwir2025.md section 12, all verified there): cumulative CSG-induced
  subsidence in mature fields beside the Condamine Alluvium about 100 mm since 2015 (UWIR 2021), about 120 mm (OGIA 2022),
  about 135 mm (OGIA 2023 review); rate on the western Condamine margins "10 to 15 mm/year", "some instances of
  20 mm/year"; natural background motion ±25 mm/year; UWIR 2025 prediction mostly under 100 to 150 mm, over 250 mm in
  localised areas, regional slope change mostly under 10 mm/km, up to 40 mm/km near the Horrane Fault (use mm/km, not the
  disputed percentage); OGIA FAQ: repeat LiDAR surveys "may be vertically offset by 50 to 100mm" and OGIA "does not
  recommend using LiDAR data to assess or compare changes in ground motion at a particular location" (which is exactly why
  the Explorer repeats its threshold caveats); UWIR 2021 requires Arrow to fly "at least one airborne LiDAR survey
  annually" and Arrow flies "currently about four surveys per year" (matches the 2023 to 2026 cadence in the catalogue:
  May, Aug, Oct 2023; May, Oct 2024; Jul 2025; May 2026); OGIA drone LiDAR 2021 to 2022; Arrow 2024 to 25 InSAR: 78.48 % of
  cells stable within ±20 mm/year. StoryMap sentences (verbatim, section title "Monitoring of landform changes through
  LiDAR"): "LiDAR stands for 'light detection and ranging'. It is a technology that uses light signals to measure distances
  to objects and create three- dimensional maps of landscapes." and "Since 2021, OGIA has been using data received from
  aerial LiDAR surveys to help assess the impact of CSG-induced subsidence in the Surat CMA. The surface drainage patterns
  across paddocks can be derived from aerial LiDAR surveys. LiDAR also helps to identify minor slopes and depressions,
  which can be used to predict CSG-induced subsidence in the future."
- Deep link: the Explorer restores state from its URL hash, so the chapter CTA (TOOLS.lidar in geo3d/src/story/chapters.js)
  can open it in Advanced compare mode at Cecil Plains, e.g. `#m=adv&s=hs&L=e2026&cmp=e2025,e2026,50&vp=<base64 of
  Viewpoint.toJSON()>` (`vp` is base64 of the ArcGIS Viewpoint JSON; capture one once with the Explorer's Share button
  rather than constructing it). Without `vp` the hash still applies the mode, capture and compare pair.
- Point-and-profile UX ideas transfer to our own data: the Inspect table layout for a bore's drawdown history (P5/P50/P95
  per date), the "Places to explore" list for the largest predicted drawdowns, and the ghost/solid idea for predicted
  versus current states.
