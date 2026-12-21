# Surat Underground, Explore v2: 3D bores, timeline, surface mode, popups

Owner request (verbatim, shorthand): "i d like the bores in 3d cylinder depth you should have the data and the ability for
time scroll just like one of this app so when we go explore we should be able to do the same as the others apps all of them
the water extraction explorer the bore search tool the new one i gave you (LiDAR explorer). all the layers in story map should
match: see the page, you can see just mines then just this then just that; in yours if you keep the model on we dont really
see them. review layer visibility and layer 3d types and interactivity and click pop up on each app i gave you so that you
replicate them within the story map."

Goal: the Explore mode (and the data chapters of the story) must do what OGIA's own tools do, inside the 3D model:
1. Wells and bores drawn as vertical cylinders to depth (true depth for CSG wells, modelled depth to the source aquifer
   for water bores), with the production or screened interval highlighted.
2. A time scroll (year slider with play) that drives CSG wells (first production year, planned build out) and water
   supply bores (volume pumped that year), with a live readout of counts and megalitres.
3. A "surface" display state where the geological model is hidden and the ground surface (basemap draped on the
   model's own DEM) fills the model footprint, so overlays read cleanly, like the story map pages that show just the
   mines or just the tenures.
4. Click popups for every layer (tenure polygons, mines, basins, CMA, towns, wells, bores) with the same facts the
   reference apps show, and hover labels.
5. A Data tab in Explore that mirrors the story map's layer list, grouped and quiet (an invitation, not a wall of
   controls). Advanced options live inside expandable rows.

Tone and copy rules: plain language, no em dashes or en dashes anywhere (use commas, colons, full stops, brackets).
Customer facing copy warm and polished. Only public OGIA data. Never claim a bore's construction depth when it is
modelled: say "drawn to the aquifer it draws from, as the model places it".

## Repository and conventions
- Repo /home/user/webtest, branch claude/zealous-shannon-m1h8c2 (work and commit here, push with
  `git push -u origin claude/zealous-shannon-m1h8c2`). Never push another branch. Commit after each stage.
- Commit messages end with the two attribution footer lines used throughout this repository's history (see git log).
  No model names anywhere else (code, comments, HTML).
- Source: geo3d/ (Vite 8, Three.js 0.186, camera-controls, three-mesh-bvh, postprocessing + N8AO, CSS2DRenderer).
  Deployable: surat3d/ (index.html, assets/, data/). Build:
  `cd /home/user/webtest/geo3d && rm -f /home/user/webtest/surat3d/assets/*.js /home/user/webtest/surat3d/assets/*.css && npm run build`
- Local server already running: http://127.0.0.1:8787/surat3d/ (python http.server on the repo root; do not restart it).
- QA screenshots: `node geo3d/scripts/qa_story.cjs <outdir> http://127.0.0.1:8787/surat3d/ story 0,5,6` (chapter indices)
  or `... explore`. `MOBILE=1` env gives a 390x844 touch viewport. Read the script before extending it. Playwright and
  Chromium are preinstalled (require('playwright') works; never run `playwright install`). Write screenshots under
  scratch:qa/<run>/ and LOOK at them with the Read tool.
- Edit files with the Read/Edit/Write tools, not shell heredocs.
- Python 3 with numpy 2.5 and pyproj 3.8 (no shapely). Run data scripts with `python3 -I`.

## Current architecture (read these files first)
- geo3d/src/main.js (App: load, story/explore modes, applyChapter, timelapse, UI wiring, picking, hover, URL state)
- geo3d/src/scene/overlays.js (OverlayLayer: canvas fill texture draped on terrain and model, LineSegments2 lines,
  THREE.Points sprites for csg/wu/reg with aYear/aFlag attributes, 5 km cell spatial index, nearest() picking,
  groundKm(x,y) sampling, colour constants HOLDER_COLORS, OP_COLORS, BASIN_COLORS, CAT_COLORS, PURPOSE_COLORS)
- geo3d/src/scene/context.js (ContextLayer: surrounding terrain mesh from context DEM with a footprint hole where the
  model is, basemap textures relief/topo, MGA grid, town labels; terrainMat is patched by overlays to show fills)
- geo3d/src/scene/model.js (GeoModel: root group with scale.z = exag, 21 layer groups, explode offsets, pick())
- geo3d/src/scene/grid.js (GridHelper: locate(px,py) metres, sample(arr, loc), column(px,py) virtual borehole with
  every layer top/bot/mask; lod.layers[].top/bot are Float32 m AHD node arrays, lod.dem the ground)
- geo3d/src/data/overlays.js (loader of overlays.json, points.bin.gz, borets.bin.gz via parseGeo3)
- geo3d/src/ui/borePanel.js (detail panel for a clicked point), geo3d/src/ui/charts.js (svg charts),
  geo3d/src/ui/layerPanel.js, geo3d/src/ui/hud.js, geo3d/src/story/engine.js, geo3d/src/story/chapters.js,
  geo3d/index.html (panel tabs: Layers, View, Cut, Probe; the OGIA data toggles currently sit in View), geo3d/src/style.css
- Scene units: kilometres, centred on the model centre (MGA55 E 780500.3 N 7120251.5), Z up = elevation km (m AHD / 1000),
  the model root is scaled by the vertical exaggeration (default 12). The context terrain group follows the same scale
  (check in context.js). Anything placed under model.root in km is exaggerated automatically in Z only.

## Data on disk (scratchpad, harvested from OGIA's public ArcGIS Online services in Dec 2025)
Raw: scratch:harvest/*.json (GeoJSON WGS84; scripts in ../scripts/harvest.py).
Packers: scratch:scripts/pack_overlays.py and pack_borets.py (read them; v1 output is in
/home/user/webtest/surat3d/data/overlays/). Packed point arrays are read by geo3d/src/data/overlays.js.

Fields that matter for v2:
- csgwells.json (21,900 points; CSG_prod_and_plan_UWIR2025_3_WFL1/2): TENURE_HOL, BORE_NAME, TENURE_HOLDER_BORE_ID,
  Model_Well_Type (Existing 11,798 / Planned 10,102), OGIA_PROD_ (target formation), OGIA_PET_TYPE (CSG / Conventional P&G
  288), OGIA_BASIN (SURAT/BOWEN), BORE_DEPTH (m, 11,170 wells, median 738, max 3,338), INSTALLED_DEPTH, OGIA_INLET_FROM,
  OGIA_INLET_TO (m below ground, 11,140 wells: the production/screened interval), VOL_1995..VOL_2025 (ML per year),
  First_Prod, Last_Prod, SUMVOLUME, Current_rate. Planned wells have no depth and no dates.
- wubores.json (39,319 records = 30,981 bores, some bores have one record per aquifer; Map3_WFL1/2 WU_bores_summary):
  RN, FORMATION (28 names), LAYER (OGIA groundwater model layer number, not the geological model layer), BORE_STATUS,
  YEAR_min, YEAR_max, ML_Bore (total on record), ML_Aquifer_mean, Rate__avg_prev_3yr_, Vol_1960..Vol_2024 (ML per year;
  effectively 1995 to 2024; max 3,150 ML in a year; bores pumping per year: 1995 20,898 bores 113,951 ML ... 2024 28,039
  bores 127,403 ML). No depth field.
- bores.json (32,300 points; bores_sm_export_20251110/0, the UWIR 2025 bore register): RN, IAA, LAA (m), Dominant_Formation
  (40 names incl. Upper/Lower sub units), Bore_purpose, Drilled_date, Bore_status, UWIR25_impact_status, UWIR25_cat,
  UWIR_2021_category, MGA_status, Aquifer_confidence, Aquifer_comment. No depth field.
- borets.json (417,566 rows, table bores_sm_export_20251110/2): predicted P5/P50/P95 drawdown per LAA bore per date
  (already packed to borets.bin.gz; keep).
- pgtenure.json (194 polygons): Responsible_tenure_Holder, Tenure, Existing_wells, Future_wells,
  Active_conventional_wells, Production_commencement (year). mining.json (23 polygons): permitname, permittype,
  permitstatus, authorisedholdername, OGIA_MineStatus (Operational / Proposed / Care and maintenance), MineName,
  Project_Name, OGIA_OperatorName, StartDate, Label, shapeareahectares. basins.json (5): STRUCT_NAME, AGE,
  Targetformation, Activity, Depthrange. cma.json (1). towns (28), highways (175), drainage (281), lidarqaqc (102
  polygons, LiDAR QA notes), mininglabels (8).
- Other public OGIA services exist with the same content (Prod_well_time_oct_WSL1 is a time enabled version of the
  wells with Prod_Start/Prod_End dates and INT_Depth_From/To; the 3D "Stratigraphic1" layers are 8 petroleum wells with
  formation tops). Not needed for v2; mention nothing about them in the UI.

Reference apps (read for layer lists, symbology, popups, time controls):
- /home/user/webtest/bore_search_tool/index.html (owner's OGIA Bore Search Tool, ArcGIS JS 4.34, deep link #rn=<RN>)
- scratch:dl/tools/waterusecsg.html (OGIA Combined Water Data Explorer, from
  https://office-of-groundwater-impact-assessment.github.io/web-tools/waterusecsg/)
- /home/user/webtest/lidar_explorer/lidar_ogia_app_v2_3.html (OGIA LiDAR Explorer, 558 KB)
- scratch:dl/tools/aem.html (OGIA AEM tool), boresearch.html (OGIA's own bore search)
- scratch:research/dl/webscene_data.json (OGIA 3D web scene behind the story map:
  operationalLayers with renderers and popupInfo; slides list) and storymap_data.json (story map content)
- scratch:research/uwir2025.md (verified facts and numbers for copy)
- Note: waterusecsg_test1/ in the repo is NOT the water explorer (it is an unrelated test page); ignore it.

## Design decisions (do these; deviate only with a stated reason in your report)

### D1. Data pack v2 (python, scratchpad/scripts/pack_overlays.py -> surat3d/data/overlays/)
Keep every existing array and lookup (the app reads them) and add:
- csg: `csg_inlet0`, `csg_inlet1` (float32 m below ground, 0 when unknown), `csg_installed` (float32), `csg_names`
  (one uint8 array holding UTF-8 names joined by "\n", in point order; also `csg_hid` for TENURE_HOLDER_BORE_ID if
  different, else skip), `csg_start` (uint16: year a planned well enters the timeline = Production_commencement of the
  tenure polygon that contains it (point in polygon in scene km; implement ray casting with numpy, no shapely), else
  2030; existing wells get First_Prod). `csg_target` (uint8 geological model layer k of the target formation:
  Walloon Coal Measures 10, Bandanna 20, Cattle Creek/other Permian 21, Precipice 16, Clematis 18, Evergreen 13).
- wu: `wu_vol` uint16 (n, 30) ML x10 for 1995..2024 (no clamping needed: max 3,150 ML), `wu_k` uint8 geological
  model layer for FORMATION (map below), `wu_sub` uint8 sub interval code (0 whole layer, 1 upper half, 2 lower half,
  3 top third, 4 middle third, 5 bottom third).
- reg: `reg_k`, `reg_sub` from Dominant_Formation (same map).
- agg: `wuPumpingByYear` {years:[1995..2024], bores:[count with vol>0], ml:[total]}; `csgProducingByYear`
  {years:[1995..2025], wells:[count with first<=y and (last>=y or last==0)]}; `csgPlannedByStart` {years:[2026..2060],
  cumulative count}.
- lookups: add `kByWuFormation` and `kByRegFormation` (name -> k) and `subByName` for the UI.
- overlays.json: keep structure; add `tenures[i].id` (index) and nothing else heavy. Record `generated` date and
  `version: 2` in the header.
Formation name -> geological model layer k (sub interval in brackets):
  k1 Cenozoic: Main Range Volcanics, Condamine Alluvium, Other Alluvium, Other Basalts, Cenozoic Sediments
  k2: Upper Cretaceous formations; k3: Wallumbilla Formation; k4: Bungil Formation; k5: Mooga Sandstone;
  k6: Orallo Formation; k7: Gubberamunda Sandstone; k8: Westbourne Formation;
  k9: Springbok Sandstone, Upper Springbok Sandstone (upper half), Lower Springbok Sandstone (lower half);
  k10: Walloon Coal Measures, Walloon Coal Measures NPZ, Upper Juandah Coal Measures (top third), Lower Juandah Coal
       Measures (middle third), Taroom Coal Measures (bottom third);
  k11: Durabilla Formation; k12: Hutton Sandstone, Upper Hutton Sandstone (upper half), Lower Hutton Sandstone (lower half);
  k13: Upper Evergreen Formation, Evergreen Formation; k14: Boxvale Sandstone Member; k15: Lower Evergreen Formation;
  k16: Precipice Sandstone; k17: Moolayember Formation; k18: Clematis Group; k19: Rewan Group;
  k20: Bandanna Formation, Bandanna Formation NPZ, Upper Bandanna Formation (upper half), Lower Bandanna Formation (lower half);
  k21: Upper & Lower Permian, Upper Permian, Lower Permian, Cattle Creek Formation, Upper Cattle Creek Formation,
       Lower Cattle Creek Formation, Cattle Creek Formation NPZ, Metamorphic/igneous/old basement rocks.
  Unknown or null -> k 255 (treated as k1 with the fallback depth).
Update geo3d/src/data/overlays.js to expose the new arrays. Keep points.bin.gz under about 3.5 MB gzipped.

### D2. Columns (new file geo3d/src/scene/columns.js, used by OverlayLayer)
- One THREE.InstancedMesh per set: csg body, csg inlet sleeve, wu, reg (unit cylinder geometry rotated so its axis is
  +Z, 8 radial segments, closed ends). Instances live under the overlay group inside model.root so Z follows the
  vertical exaggeration while radius does not. Instance matrices rebuilt on the CPU when the year, style, size or
  filter changes (fast enough for 90k instances; hide an instance with a zero scale).
- Heights: CSG existing = BORE_DEPTH (fallback: inlet1, then modelled target depth). CSG inlet sleeve from inlet0 to
  inlet1, radius x1.7, lighter tint of the body colour (emissive). CSG planned = modelled mid depth of the target layer
  k at that XY (sample lod layer top/bot via GridHelper.locate/sample; if absent there, 600 m for WCM, 900 m for
  Bandanna), drawn as a ghost (opacity 0.35, hollow look if cheap) until its start year passes on the timeline, after
  which it draws solid in the operator colour.
- WU and register bores: height = depth from ground to the middle of the mapped (sub)interval of layer k at the bore's
  XY, from the geological model; if the layer is absent there, 40 m for k1 and 150 m otherwise. Keep a per bore
  `depthMode` (model / fallback) for the popup wording. Compute once after the model is built (and again after the
  1 km LOD swap, like refreshHeights).
- Radius: base 120 m (Explore slider "Well size" 40 to 400 m, URL `wr`). WU bores: radius scales with the square root
  of the volume for the current year (or the 3 year average rate in "all years"), between 0.6x and 3x base. CSG: option
  "size by water produced" scales with sqrt of that year's volume.
- Colour: same rules as the 2D sprites (operator/basin/formation; aquifer/volume; category/purpose), wells that have
  stopped producing before the current year draw in a muted grey. Selected instance gets a white emissive tint.
- Time: year 1995..2060, 9999 = all years. CSG visible when start <= year (existing: First_Prod; planned: csg_start)
  and planned only when the planned toggle is on or year >= its start. WU visible when wu_vol[year] > 0 (year > 2024
  uses 2024; all years = any record). Register visible always (optionally when drilled <= year; make it a tiny
  option, default off).
- Picking: raycast against the instanced meshes (three.js InstancedMesh.raycast gives instanceId; set a bounding
  sphere; keep a visibility index so hidden instances are skipped). Clicks use the ray; hover may use the cheaper
  nearest-point-on-ground test when 3D is off and the ray when 3D is on. Measure: a hover test must stay under 8 ms.
- Shadows: columns cast shadows on desktop (off on mobile). MeshStandardMaterial with vertexColors via instanceColor.
- 2D sprites remain the default when 3D is off; a Data tab toggle per set switches to columns (default on in Explore
  for CSG when the layer is turned on; off for the 30k bore sets until the user asks, except where a chapter sets it).

### D3. Surface mode (context.js + model)
- ContextLayer gains `buildFootprint(lod)` creating a mesh over the model footprint from the lod node grid (lod.x,
  lod.y, lod.dem, only cells with outcrop > 0), UV mapped to the same basemap bounds BM, sharing terrainMat (so the
  overlay fills paint on it), polygonOffset, receiveShadow, clipping planes shared with the model layers so slices
  cut it. `setSurface(on)`. Rebuild on LOD swap. It lives in the same scaled space as the context terrain.
- App: `setSurface(on)` = footprint visible; chapter state `surface: true` means all layers hidden + footprint on.
  Layers tab gets a first row "Ground surface" with an eye (and the "Hide all" chip turns the surface on, "Show all"
  turns it off). The hover/probe/ground picking functions treat the footprint like terrain (`_groundUnder`).
- URL state: `sf=1`.

### D4. Timeline (Explore only; new ui/timeline.js + markup in index.html)
- Bottom centre bar, visible when the csg or wu layer is on in Explore: play/pause button, range 1995..2060 with ticks
  every 5 years and labels every 10, a thin stacked sparkline behind the track (CSG water by year from
  agg.csgVolumeByYear and water use from agg.wuPumpingByYear, muted), the year in large mono digits, an "All years"
  chip. Keyboard: left/right nudge the year when the timeline is focused, space plays. Play speed about 1.3 s per year
  for 1995 to 2025, faster after 2025 (planned build out).
- Readout under the year (one line): "2015 · 6,432 CSG wells producing · 62,874 ML · 25,420 bores pumping 155,490 ML"
  with numbers from agg. After 2025 the CSG line reads "… planned wells started" and the water use line is omitted
  (no data beyond 2024).
- Drives overlays.setYear(y) for sprites and columns together. The old year slider in the View tab is removed
  (its logic moves here). The story's timelapse uses the same engine.
- URL state: `yr=2015`.

### D5. Popups and hover (borePanel.js, main.js)
Click order: columns or points first, then polygons (mines, tenures, basins, CMA) by point in polygon at the ground
hit (precompute polygon bboxes), then nothing. Hover chip: well/bore label as now; over a polygon, its name (tenure
holder and tenure id; mine name and status; basin name). Keep hover under 8 ms (throttle stays at 40 ms).
Popup content (match the reference apps; the apps review file lists their exact fields, follow it):
- CSG well: name, operator (colour), basin, target formation, type (CSG or conventional, existing or planned),
  depth (m) and installed depth, production interval (inlet from to m), production years, total water (ML), chart of
  water by year, for planned wells the tenure's production commencement, links (water data explorer).
- Water supply bore: RN, aquifer (and its geological model layer name), status, years on record, total ML, 3 year
  average rate, chart of ML per year 1995..2024 (new), the depth drawn with the note about modelled depth, links (Queensland
  Government bore report, water data explorer).
- Register bore: as now plus drilled year, plus the depth note.
- Tenure: holder, tenure id, existing wells, future wells, active conventional wells, production commencement.
- Mine: project, mine, status, operator, permit and type, start year, area (ha).
- Basin: name, age, target formation, activity, depth range. CMA: name, declared 2011, area (km² from rings).
All numbers formatted en-AU with thousands separators; dashes never used as separators (use a middle dot or a comma).

### D6. Data tab (index.html, style.css, main.js)
Replace the "OGIA data" block in the View tab with a new panel tab "Data" between Layers and View:
  Boundaries: Surat CMA (on), Basins, Towns (on), Highways, Rivers
  Industry: Petroleum and gas tenure (legend by holder when on), Coal mines (labels on with it)
  Wells and bores: CSG wells [style operator | basin | formation] [planned wells] [3D depth] [size by water];
                   Water supply bores [style aquifer | volume] [3D depth];
                   Bore register [affected only | all bores] [style category | purpose] [3D depth]
  Display: Well size slider; (the Ground surface eye lives in Layers)
Each row: swatch or colour key, name, eye toggle; style options appear only when the row is on (quiet UI). Keep the
existing data-ov checkbox contract or replace it cleanly (applyChapter and _applyUrlState sync the controls).
Legend box (#legend) shows the active point/column key when a well or bore layer is on (operator colours, aquifer
colours, category colours) in Explore.

### D7. Story chapters (chapters.js) and engine
Chapter state gains `surface` (bool), `d3` (array of 'csg'|'wu'|'reg' drawn as columns), `wuStyle`, `regStyle`,
`year`, `wellSize`. Update: ch1 CMA (surface, top view), ch5 tenures and mines (surface), ch6 wells (surface, csg 3D by
basin, time lapse 1995 to 2025 then planned wells to 2060 with the ghost columns turning solid; lower camera so the
columns read), ch7 water (surface, csg 3D sized by 2024 water), ch8 water users (surface, wu 3D by aquifer, year 2024),
ch10 affected bores (surface, reg affected 3D, csg muted 2D), ch11 subsidence (surface, csg 3D near Cecil Plains),
ch13 (surface, reg affected 3D + csg 3D). Geology chapters (2, 3, 4, 9, 12) unchanged. Add one honest sentence where
the depth is modelled. Keep the kiosk auto advance working (durations may grow by a few seconds).

### D8. QA and acceptance
- Extend geo3d/scripts/qa_story.cjs (or add qa_explore.cjs) with explore scenarios driven by URL hash state and by
  clicks: surface + tenures + mines; csg 3D at 2008, 2016, 2025, 2045; wu 3D 2024 near Dalby (use the app's
  cameraTo through window.app); popups for a well, a bore, a tenure, a mine (click at projected screen position of a
  known feature, or call app methods directly then screenshot); mobile cover and ch6. Zero console errors. Report
  load time, point counts, hover timing (measure window.app._pickPoint over 50 random positions) and frame time with
  90k columns visible.
- Desktop screenshots must show: columns readable at the chapter cameras, popups not covering the clicked feature,
  timeline not colliding with the story card or the HUD, legend keys readable, no text overflow.

---

# Part 2 (added after D1 to D8 were under way): chapter aware Explore, LiDAR under one roof, model states

Owner request (verbatim, shorthand): "when user click explore the explore panel should have different capabilities and
features for every story page? also when they come back to story it should come back to the page they were at initially.
example you talk in the story about lidar right? so data from this app here should come up on top of your model view which
itself becomes transparent (https://jeremy7589.github.io/webtest/lidar_explorer/lidar_ogia_app_v2_3.html) like the latest
lidar hillshade or whatever works for that scale and then when user go explore they find all the tools from this app. in the
end everything should be under the same roof and all layers should be explorable and interactive from the view of the model
you created but obviously the model should be turned off or transparent for some story page. you research you look at
visuals and what make sense."

Three requirements, each a design decision below:
- D9: Explore is chapter aware (it opens on the tools that match the page the visitor came from) and Story returns to the
  page they left, re-applying it.
- D10: the LiDAR surveys from the LiDAR Explorer come into the model view: a precomputed drape on the subsidence chapter
  (model off, ground surface on) and the Explorer's tools (captures, hillshade styles, compare two, transect profiles and
  B minus A, read a point, heat map, readout bar, caveats) in an Explore tab, fed by the live 1 m LERC tiles.
- D11: every chapter says whether the model is solid, a faint ghost, or off (ground surface only).

Important correction to the apps review (research/apps/lidar.md section 7 says the rasters "cannot" be used): they can.
Verified 2026-12-10 from this container: every ImageServer is public, `tile/0/{row}/{col}` returns a LERC1 ("CntZImage")
tile of 257 x 257 float32 metres (one pixel overlap; use [:256, :256]) with HTTP 200 and `image/lerc`, about 30 KB where
there is data, 3 to 10 KB where there is none; 48 parallel requests sustain 270 tiles/s; the `tilemap/0/{row}/{col}/128/128`
endpoint works when the request is aligned to 128 tile bundles. Python `lerc` 4.0.1 (pip) and npm `lerc` 4.3.2 decode them.
The May 2024 service (May_2024WGS84_v2_tif) has no tiles at all (404 for every tile; tilemap empty): catalogue it as
"tiles not published" and treat it as no data everywhere.

Tiling scheme (identical for all eleven services): EPSG:3857, origin x -20037700 y 30241100, 256 px tiles at 1.0 m,
single level 0 (scale 1:3779.52). Tile (row, col) covers x from origin.x + col * 256 to + 256 and y from origin.y - row * 256
down to - 256. The Condamine frame shared by every capture from May 2023 on is rows 130207 to 130664, cols 143718 to 144125
(458 x 408 = 186,864 tiles, 104 x 117 km in Web Mercator metres, about 93 x 104 km on the ground; Web Mercator metres are
stretched by 1/cos(latitude) = 1.12 here). The 2014-15 and 2022 captures extend well beyond the frame; only the frame is
harvested.

## D9. Chapter aware Explore and the round trip (main.js, story/engine.js, chapters.js, index.html, style.css)

Facts about the current code that drive this:
- `StoryEngine.stop()` sets `this.i = -1`, so `enterStory(Math.max(0, this.story.i))` (mode switch and the T key) always
  returns to chapter 0. That is the bug the owner describes.
- `enterExplore(fromStory)` keeps the scene exactly as the chapter left it, opens the panel on whatever tab was active,
  shows a generic toast, and `_syncUrl` drops `ch` in explore mode.
- `applyChapter` re-applies the chapter's full state (layers, palette, overlays, camera), so "coming back" simply means
  calling `enterStory(lastIndex)`.

Do this:
1. Engine: keep `this.last` (the index at the moment of `stop()`, default 0) and expose `get lastIndex()`. `enterStory()`
   with no argument uses it. The mode switch, the T key and every "Back to the story" button call `enterStory()` with no
   argument. URL: in explore mode `_syncUrl` also writes `ch=<lastIndex>` so a reload lands in Explore with the story's
   place remembered; `_applyUrlState` reads it.
2. Chapter explore profile: every chapter object gets `explore: { tab, focus, timeline, hint }`.
   `tab` is the panel tab to open ('layers' | 'data' | 'view' | 'cut' | 'probe' | 'lidar'); `focus` is a list of row or
   group ids in that tab to expand and pulse once (CSS keyframe, 1.2 s, then still); `timeline: true` shows the D4
   timeline immediately; `hint` is one warm sentence. Profiles (ids as in chapters.js; adjust group ids to the D6 markup):
   - cover: tab layers; hint "Everything is on. Click a formation to isolate it, or try Cut and Probe."
   - cma (ch1): data, focus boundaries; hint "The Surat CMA outline and the towns inside it. Turn the basins and highways on."
   - basins (ch2): layers, focus ['layers-surat', 'layers-bowen'] chips; hint "Surat only or Bowen only shows each basin by itself."
   - aquifers (ch3): probe; hint "Click anywhere on the model for a virtual bore: every layer it passes, top and bottom."
   - coal (ch4): layers, focus rows k10 and k20; hint "The two coal measures are isolated. Add Hutton or Precipice to see the sandstones around them."
   - tenures (ch5): data, focus industry; hint "Click a tenure or a mine for who holds it and how many wells it has."
   - wells (ch6): data, focus csg, timeline; hint "Drag the timeline to watch the wells arrive. Click a well for its water history."
   - water (ch7): data, focus csg (size by water on), timeline; hint "Wells are sized by the water they produced that year."
   - users (ch8): data, focus wu and the RN search, timeline; hint "Water supply bores by aquifer. Search a bore by its RN."
   - pressure (ch9): cut; hint "The slice is live: drag the position, change the direction, switch to a fence."
   - bores (ch10): data, focus reg and the RN search; hint "Bores with predicted drawdown. Search by RN or click a bore."
   - subsidence (ch11): lidar, focus drape; hint "Eleven LiDAR surveys of the Condamine floodplain. Generate a 1 m surface where you are looking."
   - aem (ch12): cut, focus the slice controls; hint "The slice sits across the Condamine at Cecil Plains. Raise the exaggeration to read the top 200 metres." (external CTA to the AEM tool stays on the card)
   - next (ch13): data, focus reg and csg, timeline at 2060; hint "Planned wells to 2060 and the bores that may be affected."
3. `enterExplore(fromStory)`: when `fromStory` and the story has a chapter, apply its profile: select the tab, expand and
   pulse the focus items, show the timeline if asked, and replace the generic toast with the hint chip described next. When
   Explore is entered from the URL or the top switch with no story context, use the cover profile.
4. Hint chip `#explore-hint` at the top of the panel (above the tabs on desktop, above the sheet on mobile): a small
   coloured dot, "Chapter 6 · Thirty years of wells", the hint sentence, and two buttons: "Back to the story" (primary,
   calls `enterStory()`) and a close (x) that hides the chip for this visit to Explore. It also appears when the user
   switches tab, unchanged (it describes where they came from, not the tab).
5. RN search (bore search tool parity): a search field "Find a bore by RN" in the Data tab (wells and bores group) and
   URL `rn=<RN>`. It looks in the register set first, then the water use set; on a hit it flies the camera to the bore
   (`cameraTo({ x, y, dist: 12 km, el: 45 })`), turns the set on if needed (affected only filter relaxed when the RN is not
   affected), selects it and opens its popup; on a miss it shows "No bore <RN> in the public register" under the field.
   `#rn=48954` style deep links (the owner's bore tool uses `#rn=`) must work on load: parse `rn` from the hash with the
   other keys.
6. Keyboard: T toggles Story and Explore as now (returning to the last chapter). Esc in Explore with the hint chip open
   closes the chip first.

## D10. LiDAR under one roof

### D10.1 Data products (done outside the workflow, by the orchestrator; read, do not regenerate)
Files in /home/user/webtest/surat3d/data/lidar/ (loaded lazily the first time the drape or the LiDAR tab is needed):
- `lidar.json`: `{ version, generated, captures: [...], tiling: {...}, products: {...}, qaqc: [...], caveats: {...} }`.
  - `captures[]`: `{ id, label, short, start, end, mid (ISO date), service (name), url (ImageServer), color, provider
    ('Arrow Energy' | 'OGIA'), accuracy (string or null), footprint: [x0, y0, x1, y1] in scene km (the service extent
    reprojected to MGA55 and shifted by the model centre), tiles (count from the tilemap), available (false for May 2024),
    qaqc (count of QA/QC cells naming this capture) }`. Order newest first, as the Explorer lists them.
  - `tiling`: `{ origin: [-20037700, 30241100], tile: 256, level: 0, crs: 'EPSG:3857', urlTemplate:
    'https://tiles.arcgis.com/tiles/HrMiNYsSqqPpLTDE/arcgis/rest/services/{service}/ImageServer/tile/0/{row}/{col}',
    format: 'lerc', overlap: 1, frame: { rows: [130207, 130664], cols: [143718, 144125] } }`.
  - `products.hillshade`: `{ file: 'hs_e2026.webp', capture: 'e2026', cell: 32, bounds: [x0, y0, x1, y1] (scene km, MGA55
    aligned), width, height, method }` (greyscale with alpha 0 where no data; multi-directional hillshade of the May 2026
    1 m DEM averaged to 32 m cells).
  - `products.elevation`: `{ file: 'z_e2026_64m.bin.gz', capture: 'e2026', cell: 64, bounds, width, height, dtype:
    'uint16', scale: 0.1, offset: 0, nodata: 0 }` (metres AHD = value * 0.1).
  - `products.change[]`: one or more `{ file: 'dz_<a>_<b>_64m.bin.gz', a, b, years, cell: 64, bounds, width, height,
    dtype: 'int16', scale: 0.001, nodata: -32768, method }` (metres = value * 0.001; B minus A; negative = ground lower in
    B; only cells where both captures cover at least half of the 64 m cell). The first entry is e2014 to e2026 (11.4 years);
    others may be e2022 to e2026 and e2021 to e2026 when harvested.
  - `qaqc[]`: `{ x0, y0, x1, y1 (scene km), dataset, note }` for the 102 1 km QA/QC cells (verbatim strings).
  - `caveats`: `{ footprints, threshold, offsets, windows, source }` strings (see D10.5).
  Row 0 of every grid is the north edge; x increases east. All bounds are in scene km (x = (E - 780500.3) / 1000,
  y = (N - 7120251.5) / 1000). Read .bin.gz with the existing gzip path used for points.bin.gz (DecompressionStream or the
  parseGeo3 helper; these files are raw little-endian arrays, not GEO3 containers, so add a small reader).

### D10.2 Scene (new file geo3d/src/scene/lidar.js: `LidarLayer`, plus one shared terrain shader patch)
- Drape: add LiDAR uniforms to the ONE terrain shader patch that overlays.js already installs on `context.terrainMat`
  (and, via D3, on the footprint): `uLidarHs` (sampler2D, the hillshade WebP), `uLidarDz` (sampler2D, the change grid
  uploaded as a 16 bit or float texture), `uLidarBounds` (vec4 scene km), `uLidarMode` (0 off, 1 hillshade, 2 change,
  3 both), `uLidarOpacity`, `uDzScale` (metres at full colour, default 0.30), `uDzThreshold` (metres, default 0.05).
  Fragment: UV from world xy over `uLidarBounds`; if inside and the hillshade alpha > 0: in modes 1 and 3 multiply the
  base colour by the hillshade grey (soft light: `mix(base, base * (0.35 + 1.3 * hs), opacity)`); in modes 2 and 3 colour
  the change with a diverging ramp (lowering: rgb(170, 60, 39) through transparent at |dz| < threshold to rising:
  rgb(39, 92, 109), alpha rising with |dz| / uDzScale, clamped) blended over the top. Where the hillshade alpha is 0 draw
  nothing (the basemap shows through), so the frame edge is the data edge, not a rectangle. Nearest or linear filtering
  with no mipmaps on the dz texture; linear with mipmaps on the hillshade.
- `LidarLayer.setDrape(mode, opacity)`, `setThreshold(m)`, `setScale(m)`, `sampleZ(x, y)` and `sampleDz(x, y)` in scene km
  (bilinear on the 64 m grids; return null outside or on nodata), `setFootprints(on)` (eleven rectangles as LineSegments2
  outlines in the capture colours, draped like the other lines), `setQaqc(on)` (102 flat polygons filled rgb(160, 82, 70)
  at 0.55 alpha with a thin outline, pickable, popup title "LiDAR QA/QC note", rows Dataset and Descriptio verbatim, footer
  link to the readme PDF), `dispose()`.
- Live tiles (`LidarTiles`): `npm i lerc@4` in geo3d (package layout: LercDecode.es.js plus a separate lerc-wasm.wasm;
  in Vite do `import wasmUrl from 'lerc/lerc-wasm.wasm?url'` and `await Lerc.load({ locateFile: () => wasmUrl })` once,
  lazily, the first time a tile is needed; `Lerc.decode(arrayBuffer)` returns `{ width, height, pixels: [Float32Array],
  mask?: Uint8Array, ... }`; the tiles are 257 x 257 with a one pixel overlap on the right and bottom edges). `fetchTile(service, row, col)` with an LRU cache of 600 decoded tiles, 12 parallel
  requests, AbortController per request, retries twice, 404 recorded as empty. `grid(captureId, centreKm, sizeM, cellM,
  onProgress, signal)` returns `{ data: Float32Array (NaN = no data), w, h, bounds (scene km), cell }` sampled bilinearly
  from the tiles (convert scene km to MGA55 to lon/lat (inverse of toMga; implement the Transverse Mercator inverse in
  utils) to Web Mercator), with the one pixel overlap handled. A 4 km patch at 8 m needs about 256 tiles per capture
  (about 8 MB); limit sizes to 2, 4 and 8 km and cells to 2, 4, 8, 16 m such that w * h <= 1,002,001.
- Surface patch (the Explorer's "Generate terrain"): `LidarLayer.buildPatch(captureId, grid, style)` builds a
  PlaneGeometry (w-1 x h-1 segments) displaced by the LiDAR heights in km, placed under the model root so the vertical
  exaggeration applies, lifted by 2 m, with a CanvasTexture painted in the chosen style from the grid at the grid's
  resolution: 'hs' (az 315, alt 45), 'md' (az 225 / 270 / 315 / 360 weights 0.15 / 0.25 / 0.35 / 0.25), 'tint' (hillshade
  times the 'terrain' ramp over the 2nd to 98th percentile of elevation in the patch, legend "<lo> m · elevation in view ·
  <hi> m"), 'contours' (interval auto for about 12 lines, or 0.5 / 1 / 2 / 5 / 10 / 20 m; index line every 5 intervals,
  colours as the Explorer: index [245, 165, 36] width 1.8, ordinary [248, 250, 252] width 0.9), 'slope' (Horn 3 x 3, % rise,
  7 classes with breaks 0.5, 1, 2, 5, 10, 20 and the YlOrRd colours listed in research/apps/lidar.md). Port the Explorer's
  `hillshade(grid, W, H, cellX, cellY, azimuth, altitude, zf)` and the ramps verbatim (it is the owner's own code). A patch
  is a Mesh with MeshStandardMaterial (map, flat shading off, polygonOffset); two patches at once for Compare (A solid,
  B ghost with `opacity = ghost / 100`, depthWrite false, rendered after A). Patches clip with the section planes like
  the model.
- Heat map: `LidarLayer.heat(gridA, gridB, thresholdM)` returns `{ dz: Float32Array, stats: { comparable, pct, mean,
  lowerPct, risePct, min, max, places: [...] } }` and paints a diverging canvas (red through transparent to blue, scale =
  98th percentile of |dz|, minimum 0.1 m) onto the B patch (or a flat quad at the patch bounds when no patch exists).
  `places` = ranked local extremes (3 x 3 maxima of |dz| beyond the threshold, top 6) with scene km positions.
- Transect and point sampling: `LidarTiles.sampleLine(captureIds, pointsKm)` (2 m spacing, n clamped 40 to 700, three
  captures in parallel) and `LidarTiles.samplePoint(captureIds, pKm)` (5 point cross: centre, 5 m E, W, N, S) using the
  same tile cache; both return per capture arrays with NaN for no data.
- Offline and failure: every network call resolves to no data with one toast "Live LiDAR tiles need an internet
  connection" (once per minute at most); the precomputed drape, footprints and QA/QC cells keep working from the repo.

### D10.3 LiDAR tab (index.html, style.css, new geo3d/src/ui/lidarPanel.js)
Add a fifth tab "LiDAR" after Data (tabs: Layers · Data · View · Cut · Probe · LiDAR; on mobile the tab strip scrolls).
Quiet at first, one group at a time:
1. Lead: "Eleven 1 m LiDAR surveys of the Condamine floodplain, Nov 2014 to May 2026, flown for Arrow Energy and OGIA."
2. "On the model" (always visible): segmented control [Off · Hillshade · Change · Both] driving `setDrape`; opacity
   slider 20 to 100 %; under it the change legend bar "lower −0.30 m · no change · +0.30 m higher" (scale select 0.1 /
   0.3 / 1 m; threshold select 0.02 / 0.05 / 0.10 / 0.20 m with the Explorer's title text "Display filter only. This is not
   a validated detection limit or survey uncertainty."); pair select listing `products.change` entries ("2014-15 → May
   2026 · 11.4 years"). Checkboxes "Capture footprints" and "QA/QC notes (102 cells)".
3. "Captures" list, newest first (swatch, label, sub label "1 m · <provider>" plus "<n> QA/QC notes" when any, or "tiles
   not published" for May 2024), a radio "surface" (capture A, default May 2026), a checkbox "charts" (default all
   available), a magnifier that flies to the capture footprint; gap rows "<n> mo between captures" / "<y> y <m> mo between
   captures" with class big when 24 months or more. Chips "All", "None", "Newest two", "Oldest and newest" for the chart
   set. A thin timeline strip 2014-06 to 2027-01 with one tick per capture at its midpoint in the capture colour, odd year
   labels, click to toggle; A and B pins when Compare is on. Counter "<k> of 11".
4. "Surface here" group: style select (Hillshade, Multi-directional hillshade, Tinted hillshade, Contours (lines), Slope
   (% rise)), size chips 2 km · 4 km · 8 km, button "Generate at the view centre" (uses the camera target on the ground;
   disabled with the reason "Zoom in until the view is under 20 km across" when the view is wider), progress text
   "Sampling May 2026: 42%", "Clear". Interval select appears for Contours. Legend bars as the Explorer (tint ramp with
   lo/mid/hi, contour legend, slope swatch row with the seven class labels). Advanced disclosure: "Compare two" (A and B
   selects, swap, "Solid surface" A|B, ghost slider "Ghost · <B short> over <A short> · 50%") and "Heat map of the patch"
   (metric Net change B − A; threshold from above; result tiles "Comparable grid cells <n> (<pct>%)", "Mean of cell
   changes", "Lowering ≥ <thr> m <pct>%", "Rise ≥ <thr> m <pct>%", "Minimum change", "Maximum change"; "Places to explore"
   list with "Go" buttons that fly the camera and pre-read the point).
5. "Measure" group: "Transect (N)" arms a two-or-more-click line on the ground (reuse the fence vertex interaction;
   double click or Enter to finish; Esc cancels; crosshair cursor; hint "Click to place points · double-click to finish ·
   Esc to cancel"); result opens in the detail panel (borePanel area) as Chart 1 (profiles, one line per charted capture,
   capture colours, hover gives distance and elevation per line) and Chart 2 "B − A" (A reference and B comparison selects,
   defaults the two newest with data; dashed threshold bands; red-brown fill below zero rgba(170, 60, 39, .22), teal above
   rgba(39, 92, 109, .22), line #023A57; stat tiles Mean change, Median, Minimum change <v> m at <dist>, Maximum change <v>
   m at <dist>, "Lowered ≥ <thr> m <x>% of valid samples", "Both captures cover <x>% of sample positions"; the flat-run
   caution sentence when a capture is perfectly flat over 20 m or more). "Read a point (I)" arms a single click and shows
   the Inspect table: Point (WGS84 lat, lon to 6 decimals; MGA55 E, N), "Captures with data <k> of 11", rows Capture |
   Elev m | Δ prev | Δ first | Slope % (with the 10 m cross note), fall/rise classes beyond ±0.005 m, "Copy as CSV". If the
   point or any transect vertex falls inside a QA/QC cell, add one line "Inside a LiDAR QA/QC cell: <note>" (this is
   better than both reference apps and costs nothing).
6. Readout: when the LiDAR tab is active or the drape is on, the hover chip adds a LiDAR line: "LiDAR May 2026 · 312.4 m
   · change since 2014-15 −0.09 m (64 m cell)" from the grids, or the patch value when hovering a patch, or "no LiDAR
   data".
7. Footer caveats (verbatim, small): "Footprints are the bounding extents of each capture; coverage inside an extent can
   still be partial." · "Display threshold ≠ measurement uncertainty. The threshold filters the display; it is not a
   survey accuracy or confidence limit. Confirm capture accuracy and vertical datum before interpreting small differences."
   · "OGIA advises that repeat LiDAR surveys may be vertically offset by 50 to 100 mm and does not recommend LiDAR for
   comparing ground motion at a single location. Read patterns across an area, not single points." · "Capture dates are
   survey windows; time maths use their midpoints." Link chip "Open the LiDAR Explorer ↗"
   (https://jeremy7589.github.io/webtest/lidar_explorer/lidar_ogia_app_v2_3.html#m=adv&s=hs&L=e2026&cmp=e2025,e2026,50).
URL state: `ld=<mode>,<opacity>,<pair index>` for the drape, `lf=1` footprints, `lq=1` QA/QC. Patches, transects and
inspected points are session only.
Keyboard: N transect, I read a point, Esc cancel (only while the LiDAR tab is active, so they do not fight existing keys;
check `_wireKeys` for collisions and resolve them in favour of the active tab).

### D10.4 Story chapter 11 (chapters.js, engine, main.js)
- State: `model: 'off'`, `surface: true`, `lidar: { drape: 'both', opacity: 0.95, pair: 0, threshold: 0.05, scale: 0.3 }`,
  overlays `{ cma: true, towns: true, rivers: true, csg: true }` with csg drawn 2D and muted (small sprites) so the
  surface reads; QA/QC off; footprints off.
- Camera: a new preset `condamine-lidar` framing the whole hillshade frame from the south-east at about 25 degrees
  elevation (the frame is roughly x +120 to +215 km, y −225 to −120 km in scene km: compute from products.hillshade.bounds
  at runtime rather than hard coding), then the kiosk animation slowly drifts closer over the chapter's duration.
- Animation: drape opacity 0 → 0.95 over 1.5 s on entry; after 5 s the change colours fade in over 1.5 s (so the visitor
  first sees the hillshade, then where the ground has lowered). Cancel cleanly on chapter change.
- Key (legend chips on the card): "Ground lower than in 2014-15" (rgb(170, 60, 39)), "Ground higher" (rgb(39, 92, 109)),
  "May 2026 LiDAR, 32 m cells".
- Copy: keep the verified sentences already in the chapter (13.5 cm measured in the oldest fields beside the plain;
  LiDAR flights since 2021; satellite radar) and add: "The ground you see here is the <b>May 2026 LiDAR survey</b>,
  averaged to 32 m cells and laid over the model's surface. The colours show how it differs from the <b>2014-15 survey</b>.
  Repeat surveys can sit 50 to 100 millimetres apart, so read the patterns, not single points." Stats: "11 LiDAR surveys",
  "12,246 km² surveyed each flight" (frame area), "135 mm measured so far" (existing). CTA: "Explore the LiDAR" (enters
  Explore on the LiDAR tab, D9 profile) and the external "Open the LiDAR Explorer". Source line names the eleven
  ImageServers' organisation ("OGIA public LiDAR services, tiles.arcgis.com") and the UWIR 2025.
- Duration grows to about 30 s. Mobile: the drape still shows (the WebP is one texture); the LiDAR tab's live tools are
  desktop first but must not break on touch.

Products are in place (2026-12-10 02:53, untracked until the next commit): lidar.json (37 KB), hs_e2026.webp (446 KB,
3011 x 3340, bounds x 65.21657 to 161.56857, y −190.34231 to −83.46231), z_e2026_64m.bin.gz (701 KB, 1506 x 1670, bounds
x 65.21657 to 161.60057, same y), and three change grids with the same 64 m geometry: dz_e2014_e2026 (888 KB, 11.4 years,
25.4 % of frame cells comparable, median −0.022 m, 36 % of comparable cells lower by more than 0.05 m), dz_e2022_e2026
(842 KB, 3.8 years, median −0.026 m, 29 % lower by more than 0.05 m, only 5 % higher) and dz_e2021_e2026 (255 KB, 4.5
years, only the 2021 Arrow block of 7 % of the frame, median −0.046 m, 46 % lower by more than 0.05 m: the clearest
subsidence signal, a coherent lowering along the corridor west of Dalby). Every product carries its own bounds and size;
always read them from lidar.json, never assume the grids share one geometry. Default pair for the story: index 0
(2014-15 to May 2026); the LiDAR tab's pair select lists all three with their years.

What the precomputed products look like (orchestrator, 2026-12-10, previews in
scratch:lidar/products/_preview/): the May 2026 capture covers a diagonal corridor from the
Chinchilla and Kogan ridges in the north west down the Condamine floodplain past Dalby and Cecil Plains to Millmerran in
the south east (32 % of the frame cells have data; the rest of the frame is empty and must stay transparent). The
multi-directional hillshade at 32 m reads well: creeks, the floodplain's levelled paddocks, the basalt hills near
Millmerran. The 2014-15 to May 2026 change grid shows (a) a broad lowering across the mature gas fields west of
Chinchilla and around Kogan (the known subsidence area, tens of millimetres to over 100 mm), (b) field by field red and
blue patches on the floodplain where paddocks have been worked and levelled (land use, not ground movement) and (c) creek
lines and dams that moved. Chapter 11 copy and the LiDAR tab caveats must say (b) plainly: "Square patches on the farmland
are paddocks that have been worked or levelled since the earlier survey, not ground movement." Frame bounds in scene km
are about x 65 to 162, y −190 to −83; Cecil Plains is at (134, −173), Dalby (142, −134), Kogan (92, −117), Chinchilla
(81, −83). Product sizes: hillshade WebP 446 KB (3011 x 3340), elevation grid 701 KB, change grid 888 KB, lidar.json 36 KB.

### D10.5 Catalogue copy for the UI (from research/apps/lidar.md; keep verbatim where quoted)
Labels and windows: Nov 2014, Feb 2015 (Arrow), Oct, Nov 2020 (Arrow), Nov, Dec 2021 (Arrow), Jun, Aug 2022 (OGIA), May, Jun
2023, Aug 2023, Oct 2023, May 2024 (tiles not published), Oct 2024, Jul 2025, May 2026. Use the Explorer's colours. Note the
en dash inside these date labels is the owner's own label text copied from the Explorer; everywhere else use "to".
Provider accuracy strings for the three Arrow captures are in lidar.md section 1.1 (show them in the capture row tooltip).

## D11. Model state per chapter (chapters.js, main.js, index.html)
- Chapter state `model: 'solid' | 'ghost' | 'off'` (default 'solid'). `ghost` sets every layer to opacity 0.12 with
  depthWrite off and shadows off, so the formations read as a faint glass block under the overlays and columns; `off`
  hides every layer. `surface: true` (D3) shows the ground footprint; chapters with `model: 'off'` must also set
  `surface: true` or the footprint hole shows the void (assert this in a dev check).
- Explore: the View tab gets a segmented control "Model" [Solid · Ghost · Off] (this absorbs the X-ray toggle; keep
  `setXray` as an alias that selects Ghost). URL `md=ghost|off`. The Layers tab eye states remain the per layer control;
  the Model control is the whole model.
- Assignments (QA screenshots decide the final choice; start here): cover solid; ch1 off + surface + top view; ch2, 3, 4,
  9, 12 solid; ch5 off + surface; ch6 ghost (3D columns visible through the faint model, surface on); ch7 off + surface
  (wells sized by water); ch8 ghost (water bores into the alluvium and the sandstones); ch10 off + surface; ch11 off +
  surface + LiDAR drape; ch13 ghost.

## D12. Acceptance for Part 2 (extend qa_explore.cjs; zero console errors)
- Round trip: load `#v=story&ch=6`, press "Explore this view", change the year and hide a layer, press "Back to the story":
  chapter 6 is shown with its own state (year 1995 time lapse restarts) and the URL reads `ch=6`. Repeat with the T key and
  with the top switch. Reload `#v=explore&ch=10` then press Story: chapter 10.
- Profiles: for every chapter, enter Explore and screenshot the panel: the expected tab is active, the focus rows are
  expanded, the hint names the chapter. Fourteen desktop screenshots (and the cover and ch11 on mobile).
- RN search: `#v=explore&rn=48954` flies to the bore and opens its popup; a wrong RN shows the miss text.
- LiDAR drape: ch11 screenshot shows the hillshade with the change colours, the model off, the surface on, the key chips;
  hover over the floodplain prints an elevation and a change value; hover outside the frame prints no LiDAR line.
- LiDAR tools (network on): generate a 4 km surface at Cecil Plains in 'md' and 'tint' (screenshots), Compare two with
  the ghost slider at 50 % (screenshot with the A and B labels), Read a point shows a table with 10 captures with data and
  May 2024 as "no data", a 1.5 km transect shows Chart 1 and Chart 2 with stat tiles, heat map tiles and places list.
  Measure: patch build under 8 s at 8 m on the QA machine; the hover chip stays under 8 ms.
- Offline: with Playwright routing tiles.arcgis.com to abort, the LiDAR tab shows the drape, the generate button reports
  the connection message once, nothing throws.
- Model states: ch6 ghost and ch1 off screenshots; the View tab Model control reflects the chapter state; `md=off` in the
  URL loads with the model off and the surface on.
