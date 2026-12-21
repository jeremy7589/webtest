# Stage E3 parity review, LiDAR, round 1 (2026-12-12)

Reference: OGIA LiDAR Explorer v2.3 (lidar_explorer/lidar_ogia_app_v2_3.html) and research/apps/lidar.md. App under review: surat3d built from e2c5d6f, http://127.0.0.1:8787/surat3d/#v=explore, LiDAR tab. Findings are appended as confirmed. Severity: blocker (missing feature or broken control), important, minor. D17 exclusions and the known issues in qa/progress.md (B1, B2) are not repeated unless worse.

## Findings

### LD-1 · important · geo3d/src/ui/lidarPanel.js (_heatArea, drawHeatArea, _syncHeatControls)
Problem: "Draw an area" is accepted but ignored while a generated surface exists. The Explorer's heat map always samples the chosen area ("Use current view" or "Draw an area"); here `_heatArea()` returns the patch's bounds first and only falls back to the drawn rectangle when no patch exists, so after drawing the two corners the hint still reads "Area: the 2 km square of the generated surface." and Compute samples the patch square.
Evidence: lidar/s4.log step "draw an area": heat.area became [133.60, -173.40, 134.40, -172.94] after the two clicks, hint unchanged, result 81 x 81 cells at 25 m (the 2 km square, not the 0.8 km rectangle).
Fix: make the drawn rectangle take precedence (clear it on Clear), or add an explicit choice like the Explorer's "Use current view | Draw an area" (here "Generated surface | Drawn area") and update the hint from the choice.

### LD-2 · important · geo3d/src/ui/lidarPanel.js (style, ramp, interval and capture change handlers)
Problem: changing the Style, the Colours ramp, the Contour interval or the surface capture does nothing until Generate is pressed again. The Explorer note (which our panel omits) says "Changing the captures or the style regenerates automatically; moving the camera needs a press of Generate", and the Colours and Interval selects are only meaningful when applied: picking "Spectrum" leaves the terrain ramp on the patch and in the legend.
Evidence: lidar/s2.log: "style md: after select (auto regenerate?): hs busy false -> pressing Generate" (same for tint, contours, slope); "ramp spectrum -> legend still the terrain gradient, patch ramp terrain".
Fix: when a patch exists, rebuild it from the cached grid on any style, ramp, interval or capture change (buildPatch is 20 to 130 ms at 8 m per progress.md B1), refresh the legend, and keep Generate for camera moves; or at least apply the ramp and the interval immediately.

### LD-3 · minor · geo3d/src/ui/lidarPanel.js (_build capture rows, setGenMode)
Problem: in Compare two the "surface" radio of every capture row stays visible although it only drives Single capture; the Explorer swaps the single list for the compare block. Clutter and a false affordance.
Evidence: lidar/s2.log "surface radios visible in compare? true"; lidar/s2_compare.png.
Fix: hide .ld-radio (or grey it with a title) while gen.mode is "compare".

### LD-4 · minor · geo3d/src/ui/lidarPanel.js (_syncGenerateButton status text)
Problem: with B set to May 2024 (tiles not published) the status reads "Press Generate to render hillshade of May 26 and for this view" (dangling "and", empty capture name).
Evidence: lidar/s2.log step "clear and help": after Clear.
Fix: name every selected capture (short label) regardless of tile availability, or drop the "and <b>" when the second capture has no label.

### LD-5 · minor · geo3d/src/ui/lidarPanel.js (ld-exag group) and the Explore defaults
Problem: Explore opens at 12x vertical, so the LiDAR tab's exaggeration chips (1, 2, 3, 5, 10) show no active chip and the generated 1 m surfaces are stretched 12x (the Explorer's range is 1 to 10x, default 1x, and shows the current value in the block title "3D vertical exaggeration 1x"). The chapter 11 handoff sets 3x, but a user who opens the tab from Explore gets 12x.
Evidence: lidar/s3b.log "exag chips active at start: [] badge 12x vertical"; lidar/s2_compare.png (badge "12x vertical" beside a 2 km surface).
Fix: show the current value in the group title (as the View tab's badge does) and, when the tab generates its first surface in Advanced at an exaggeration above 10x, set 3x (the chapter profile value) with a toast, or add the current value as an active chip.

### LD-6 · minor · geo3d/src/ui/lidarPanel.js line 91 (chart2.common)
Problem: Chart 2 "Common ground only" defaults to off; the Explorer's switch is checked by default (chkCommon checked), so its default trend compares every capture on the same ground.
Evidence: lidar/s3b.log: default method text "at every position with data"; after toggling: "at the positions every included capture covers".
Fix: default common: true (and in the session and URL state).

### LD-7 · minor · geo3d/src/ui/lidarPanel.js (change controls: data-chg="auto" and "sample")
Problem: "Update automatically" and "Sample" have no observable effect: with the switch off, changing A from Jul 2025 to 2014-15 recomputed the B minus A tiles at once, and Sample changed nothing. In the Explorer the switch defers the B minus A sampling until Sample is pressed.
Evidence: lidar/s3b.log step "chips, threshold, pair": "auto off, A = 2014-15: tiles ... Mean change +0.001 m" (the 2014-15 pair) then "after Sample" identical.
Fix: either make the switch defer the recomputation until Sample (Explorer behaviour) or drop both controls, since every capture is sampled once here and the difference is instant.

### LD-8 · minor · geo3d/src/ui/lidarPanel.js (heat places list)
Problem: "Places to explore" prints "2 captures" for the Rate of change metric although the rate is fitted through every sampled capture (10 here); the Explorer prints the number of captures with data at the cell.
Evidence: lidar/s4.log step "heat rate": places "+0.2402 m/year -27.52209, 151.19173 · WGS84 · 2 captures 2014-15 → May 26".
Fix: count the captures used in the cell (result.epochs with data at i, j) instead of the first/last pair.

### LD-9 · minor · geo3d/src/ui/lidarPanel.js (_renderLegend, tint)
Problem: the tinted hillshade legend shows the elevation range twice: bar labels "353.8 361.5 369.3" and then the Explorer line "353.8 m · elevation in view · 369.3 m".
Evidence: lidar/s2.log step "style tint" legendHtml; lidar/s2_tint.png.
Fix: keep one row: the Explorer's "<lo> m · elevation in view · <hi> m" under the bar.

### LD-10 · minor · geo3d/src/ui/lidarPanel.js (transect dock actions)
Problem: "Download CSV" (the transect CSV) shows in Simple; in the Explorer it is adv-only (Simple keeps Zoom to transect and Clear).
Evidence: lidar/s3b.log "simple: Download CSV visible true".
Fix: add the adv-only class to the transect Download CSV chip (Chart 2 and Copy as CSV are already hidden in Simple).

### LD-11 · minor · geo3d/src/ui/lidarPanel.js (_build, Simple mode)
Problem: Simple gives no invitation to Advanced apart from the mode switch's tooltip; the Explorer's Simple Terrain pane says "Other styles, Generate terrain, Compare two and vertical exaggeration are in Advanced (top right)."
Evidence: lidar/s1.log Simple dump (no such sentence; ld-generate, ld-heat, ld-exag, ld-exports hidden).
Fix: one simple-only hint after the Measure group, for example "Generate 1 m surfaces, Compare two, the heat map, Chart 2 and the exports are in Advanced."

### LD-12 · important · geo3d/src/style.css (the LiDAR dock on phones: #bore-panel.lidar-dock table.ld-table) and ui/lidarPanel.js (point table)
Problem: on a 390 px phone the Read a point table is wider than the sheet, so the "Slope %" column is cut off ("SLO", "1.7(", "1.2(") with no way to scroll to it; the Explorer's Inspect table fits its panel.
Evidence: lidar/s6_point.png; lidar/s6.log "table w [31,519,379,319]" (right edge 410 px in a 390 px viewport).
Fix: on narrow screens shrink the cell padding and font or drop the compass direction to a title, or wrap the table in an overflow-x: auto container, so all five columns read.

### LD-13 · minor · geo3d/src/ui/charts.js (fixed 560 px viewBox) and ui/lidarPanel.js (dock charts on phones)
Problem: on a 390 px phone the three dock charts are drawn in a 560 x 230 viewBox scaled to 328 px, so their 10 px axis labels render at about 6 px (unreadable: "m AHD", "355", "0 m" in lidar/s6_dock.png); the tiles and notes stay at 12.5 px.
Evidence: lidar/s9.log "chart svgs": viewBox "0 0 560 230", width 328, textFont 10px, rendered text height 8 px; lidar/s6_dock.png.
Fix: build the charts at the dock's real width (pass the container width to profileChart, changeChart, slopeChart and timeChart, or rebuild on resize) so the text keeps its 10 to 11 px size, or scale the font up when the svg is narrower than its viewBox.

### LD-14 · important · geo3d/src/ui/lidarPanel.js (stateForUrl, applyUrl, the Share chip) and main.js (_applyUrlState)
Problem: Share copies only the camera, the drape and the mode. With a 1.52 km transect drawn, Compare two generated (A Jul 2025, B May 2026, ghost 70%) and nine captures charted, the copied link was "#v=explore&ch=0&c=134.8,-176.0,8.9,133.5,-172.4,4.3&e=12&lm=adv": no transect, no pair, no ghost, no surfaces, no capture set. The Explorer's Share ("Copy a link to this view, section line and comparison") restores line, epochs, L, cmp (a,b,pos), sd, s, m, threshold, stat and common, and the tab's own hint promises "Share copies this view's address" only. Save session carries all of it, but a link is what people pass around.
Evidence: lidar/s5.log step "transect + compare for share and session": "share clip: ...&e=12&lm=adv"; the session JSON saved seconds later holds patches, transect_wgs84 and state.
Fix: add compact keys to stateForUrl/applyUrl (for example lt=<lon,lat;lon,lat> for the transect, lc=<a,b,solid,ghost> for Compare two, lg=<style,size,captures> for the generated surface, lx=<charted ids>) and regenerate on load as Open session already does; keep lm, ld, lf, lq.

### LD-15 · minor · geo3d/src/ui/geocode.js or ui/lidarPanel.js (search)
Problem: a nonsense query is not rejected: "zzzzqqq" moved the camera to "Queensland · -22.57812, 144.53232 · ArcGIS World geocoder" (the state centroid). The Explorer's search widget answers "No results found" for such input; the toast "Nothing found for ..." already exists in the code but is not reached.
Evidence: lidar/s5.log step "search": "nothing -> Queensland · -22.57812, 144.53232 · ArcGIS World geocoder".
Fix: discard geocoder candidates whose score is low or whose type is a region/state that does not contain the query text, and show the "Nothing found for <text>" toast instead.

### LD-16 · important · geo3d/src/ui/borePanel.js line 30 (tidy adds thousands separators) and main.js _openQaqc
Problem: the QA/QC cell card prints OGIA's dataset name and note as "LiDAR (May 2,024) · elevation step" and "An elevation step is present in this area within the May 2,024 LiDAR dataset. Refer to the readme file for more information." The hover chip and the Read a point line print "May 2024" correctly. Cause: tidy() applies `.replace(/\b(\d)(\d{3})\b/g, '$1,$2')` to any four digit number, years included.
Evidence: lidar/s10.log and s11.log "card: LiDAR QA/QC note LiDAR (May 2,024) · elevation step ... May 2,024 LiDAR dataset"; lidar/s10_qaqc.png.
Fix: skip 19xx and 20xx in that replace (or only group numbers of five digits and more), or pass the LiDAR dataset and note through without tidy; the Explorer and OGIA print "May 2024".

### LD-17 · minor · geo3d/src/scene/nearLabels.js (CSS2D well name labels near the camera) and style.css (the CSS2D label layer z-index against .panel z-index 5)
Problem: in the chapter 11 handoff view the well name labels near the camera (MEENAWARRA-7, MEENAWARRA 12, MEENAWARRA-30, MEENAWARRA 31; CSS2DObject DOM labels from nearLabels.js) are drawn over the LiDAR panel over the Simple | Advanced switch and the "On the model" control, cluttering the controls; the DOM town labels are correctly hidden under the panel (z-index 1 under the panel's 5) but the CSS2D label layer sits above the panel.
Evidence: lidar/s7_handoff.png (labels over the panel at x 250 to 400, y 410 to 480); the round's own QA shot parity-round1/desk-lidar.png shows the same.
Fix: give the CSS2D label layer a z-index below the panel and the dock (as .labels has z-index 1 under .panel 5), or hide near labels whose projected position falls inside the panel or dock rectangles.

### LD-18 · minor · geo3d/src/ui/charts.js (timeChart)
Problem: Chart 2 has no hover readout: its points carry only an SVG <title> ("Jul 2025 · 359.53 m AHD", a native tooltip after a delay, none on touch), while Chart 1 and the change chart have the .ld-tip readout and the Explorer's Chart 2 has its trendTip.
Evidence: lidar/s11.log "chart2 tip: has false ... <title>Jul 2025 · 359.53 m AHD</title>".
Fix: give timeChart the same .ld-tip hover as the other charts (capture, date, value, change since first and previous).

## At parity (checked, no finding)
- Simple | Advanced switch with the Explorer's title sentence, remembered (localStorage su.lidarMode, URL lm=adv), Advanced groups hidden in Simple; Simple keeps drape, captures, measure, go to, search, data, caveats.
- Drape Off | Hillshade | Change | Both, opacity slider, change bar with lower / no change / higher, Change pair (three precomputed pairs), Full colour at and Hide under (Advanced), URL ld=mode,opacity,pair, legend box "LiDAR change" section.
- Captures list newest first with swatch, label, provider, QA/QC note count, "tiles not published" for May 2024, Arrow accuracy and datum titles, surface radio (Advanced), charts checkbox, magnifier flight, gap rows ("5 y 10 mo between captures"); timeline strip Nov 2014 to May 2026 with odd year labels, a tick per capture that toggles it (titles "May 2026 · on every chart · click to exclude"), A and B pins in Compare two; presets All, None, Newest two, Oldest and newest; counter "k of 11 on charts".
- Footprints and QA/QC toggles (URL lf=1, lq=1; 102 cells), QA/QC hover chip "LiDAR QA/QC cell · dataset · step", pointer cursor, card with title, dataset, kind, note, cell centre, readme link (wording bug LD-16), the "Inside a LiDAR QA/QC cell" line in Read a point.
- Generate: size chips 2 | 4 | 8 km with 8 / 8 / 16 m cells, disabled with the reason over 20 km, progress "Sampling May 2026: 42%", Cancel, Clear, status pill "Loading May 2026 1 m terrain tiles…" then "Hillshade of May 26 · 2 km at 8 m cells"; the five styles with legends (hillshade note, multi-directional note, tinted ramp bar with the five Explorer ramps, contours "2 m interval · 10 lines · index every 10 m" with index and ordinary colours, slope seven classes with the Explorer note); legend box mirrors the tab; hover chip over a patch "LiDAR May 2026 · 355.13 m · 8 m cell".
- Compare two: A and B selects (defaults Jul 2025 and May 2026), swap, Solid surface A | B, slider "Ghost · May 26 over Jul 25 · 50%", the Explorer's note verbatim, on map labels "A Jul 2025 · solid" and "B May 2026 · ghost 50%" (ghost 0 hides B, 100 full), toasts "Choose two different captures." and "Extent not available for this capture yet.".
- Transect (N, click, double click; hint "Transect: click to place points · double-click to finish · Esc to cancel"): dock meta "1.52 km · 700 pts · sampled 10/10", capture chips with titles, Chart 1 "Elevation along the transect · one line per LiDAR capture · same transect" with a hover readout of every capture, change block "B − A along the transect" with A · reference, B · comparison, Change threshold (m) with the display filter title, the B − A chart with the ±threshold band and the six tiles, the note sentence, Elevation change | Slope along the line with the six slope tiles and the end to end grade note, Chart 2 "Elevation through time · one value per capture" with Mean | Median, Common ground only, the six tiles and the Method sentence, Download trend CSV, Zoom to transect, Download CSV (header line and columns), Clear; the dock chip exclusion flows to the tab count and every chart; the transect threshold feeds the heat threshold.
- Read a point (I): "Reading… click the map (Esc to stop)", crosshair, marker, Point (WGS84), MGA zone 55, Lot / Plan (cadastre), Captures with data 10 of 11, table Capture | Elev m | Δ prev | Δ first | Slope % with fall and rise classes and the degree and direction titles, the 10 m cross note verbatim, Copy as CSV (Advanced only) with the Explorer's header line and columns, Clear marker.
- Heat map: the four metrics verbatim, Detail Coarse | Medium | Fine, per metric threshold label and default (0.05 m, 0.005 m/year, 0.10 %), Hide changes smaller than the threshold, opacity, Compute, Cancel, Clear, legend bar "−0.32 m · no change · +0.32 m" and the tilt variant "0.1 % · change in slope · ≥ 0.98 %", the result tiles per metric (net, rate, pair, tilt with noise floor and mm per km), Places to explore with coordinates, captures and dates and Go (flies and reads the point), Download heat map bundle (JSON) and Download values CSV; Draw an area works when no surface is generated (LD-1 otherwise).
- Measure: Distance (direct, horizontal, vertical), Area (planar, perimeter), Clear, hints and the planar note verbatim.
- Go to coordinates: placeholder and note verbatim, swapped pairs accepted, MGA55 pairs accepted, toast "Moved to -27.56000, 151.21000 · WGS84", bad input toasts.
- Search: placeholder verbatim, suggestions (towns first), town, address and Lot/Plan results with coordinates and source.
- Exaggeration chips 1 2 3 5 10 (apply to the scene; see LD-5), Save session and Open session (restores the transect, the compare pair, the ghost and the surfaces), Export analysis JSON (state, transect, point, heat, sources manifest, the interpretation sentence verbatim), Share (toast "Link copied"; content LD-14).
- Data and sources pane: eleven services with tile counts, QA/QC counts, Reachable | Tiles not published, metadata links (?f=pjson), Recheck sources; footer caveats (OGIA 50 to 100 mm offset, display threshold, survey windows and midpoints, footprints), Open the LiDAR Explorer (#m=adv&s=hs&L=e2026&cmp=e2025,e2026,50), LiDAR readme (PDF); help dialog row "N I · LiDAR tab: new transect, read a point (Esc stops drawing or reading)".
- Keyboard N, I, Esc while the tab is active; mobile 390x844: no page overflow, the tab pane fits 338 px, the dock as a sheet (LD-12 and LD-13 for the table and chart text).
- Chapter 11: drape both at 0.95 over the Condamine, copy, key chips, stats 11 / 12,246 / 135, CTAs "Explore the LiDAR" and "Open the LiDAR Explorer", hover chip inside the frame; the handoff opens the LiDAR tab in Advanced, Compare two, 3x, the hint card, flies to Cecil Plains and builds A Jul 2025 and B May 2026 at 4 km / 8 m with labels; Back to the story returns to chapter 11 with the drape and clears the surfaces.
- Zero console or page errors in every run (lidar/s1.log to s11.log).
