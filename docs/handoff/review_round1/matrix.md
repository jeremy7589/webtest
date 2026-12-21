# Feature matrix check, QA round 1 (Stage E1)

Build under test: branch claude/zealous-shannon-m1h8c2, HEAD e2c5d6f (surat3d/ built from HEAD). Script: geo3d/scripts/qa_parity.cjs (committed as cb408e6), run into scratch:qa/parity-round1/ (screenshots NN_*.png, log.txt, matrix.json, metrics.json, errors.json). A small follow-up probe (probe/probe.cjs, probe/blob.cjs, not committed) re-checked the help dialog, the N and I keys, the status pill without a patch, the HUD and a mouse-drawn polygon; its screenshots are in probe/. Headless Chromium with the SwiftShader software renderer, desktop 1600x1000, phone 390x844, device scale factor 1.

Legend: tick = seen working in a screenshot or a measured value; partial = present but incomplete or different from the reference in a detail named in report.md; cross = missing or broken; excluded = D17 exclusion (not built by design). Evidence names are screenshot files in this folder unless prefixed probe/ or log.

Totals: 55 rows; 50 tick, 3 partial (L5, L17, B18), 0 cross, 3 excluded (L9, B19, B20). Console errors 0, page errors 0 (desktop and mobile).

## LiDAR Explorer v2.3

| # | Feature | Status | Evidence |
|---|---------|--------|----------|
| L1 | Capture catalogue, 11 captures newest first, swatch, label, sub label, gap rows | tick | 15 (eleven rows, gaps such as "5 y 10 mo between captures", May 2024 "tiles not published") |
| L2 | Timeline strip 2014-06 to 2027-01, tick per capture, odd year labels, click toggles, A and B pins | tick | 15, 38 (strip with A and B pins); log: a strip tick toggle gives "9 of 11 on charts" |
| L3 | Presets All, None, Newest two, Oldest and newest; counter "k of 11" | tick | 15 (four presets; counter reads "10 of 11 on charts" after All because May 2024 has no tiles, a D17 consequence; suffix "on charts" added to the reference wording) |
| L4 | Single capture drape as hillshade on the scene | tick | 16 (Hillshade at 40 %), 17 (Change at 95 %) |
| L5 | Opacity slider 10 to 100 % | partial | 16; the slider minimum is 20 (reference min 10) |
| L6 | Compare two: A and B selects, swap, Solid surface A or B, ghost slider, on map labels | tick | 13 (ghost 50 %, labels "A Jul 2025 · solid", "B May 2026 · ghost 50%"), 14 (ghost 0 %) |
| L7 | Generate terrain: Hillshade, Multi-directional, Tinted (5 ramps), Contours (intervals), Slope (7 classes) with legends | tick | 13 (hillshade), 18 (multi-directional), 19 (tinted, Terrain ramp with legend), 20 (contours "2 m interval · 14 lines · index every 10 m"), 21 (slope, seven classes); the number of tint ramps was not counted |
| L8 | Vertical exaggeration chips 1x 2x 3x 5x 10x | tick | 22 (5x applied to the model and the patch, badge "5× vertical") |
| L9 | Sink surfaces into the scene ground | excluded (D17) | |
| L10 | Transect (N), Chart 1 profiles per capture, dock chips, meta | tick | 23, 24 (tooltip at 760 m with ten captures), 26 ("1.46 km · 700 pts · sampled 10/10"); probe.log: N arms with the keyboard, Esc cancels |
| L11 | Change chart B minus A: threshold bands, fills, stat tiles, flat run caution, slope view | tick | 25 (tiles, "Caution: May 26 is perfectly flat over 36 m", "Slope along the line" toggle) |
| L12 | Chart 2 Elevation through time (mean or median, least squares, Common ground only, exclusions) with tiles | tick | 27 (Mean and Median, Common ground only, linear fit, "10 of 10 · 0 excluded", Download trend CSV) |
| L13 | Heat map over an area: 4 metrics, detail Coarse 80 Medium 140 Fine 200, thresholds, hide small, legend bar, tiles, Places to explore with Go | tick | 28 (net change), 29 (change in slope), 30 (Go flies to the place and opens the point table); log: rate and pair maps built; probe.log: four metric options, detail options "Coarse (fast)", "Medium", "Fine (slower)" |
| L14 | Inspect (I): point table Capture, Elev m, Δ prev, Δ first, Slope %, lat lon, Lot/Plan, k of 11, Copy as CSV | tick | 32; probe.log: I arms point mode |
| L15 | Readout bar: coordinates, "<short> 312.40 m" or "no data", scale | tick | 31 (readout E 914,383 N 6,947,202 and lat lon, chip "LiDAR May 2026 · 357.19 m · 8 m cell"), 78 ("no LiDAR data") |
| L16 | Measure distance and area (planar), Clear | tick | 33 ("Area 37.12 ha · perimeter 3.00 km · 3 corners · planar, MGA zone 55"); log: distance result and Clear |
| L17 | Go to coordinates (lat, lon; swaps if reversed) | partial | 35 (MGA pair accepted and flown); log: a reversed lat lon pair is refused with the toast "Those coordinates are outside Australia. Use WGS84 decimal degrees, latitude then longitude." instead of being swapped |
| L18 | Search an address, place or Lot/Plan | tick | 34 (address through the ArcGIS geocoder), 36 (town); log: Lot/Plan 235AG1047 through the cadastre |
| L19 | Capture footprints toggle with the caveat | tick | 35 (footprints drawn, lf=1 in the URL); the caveat wording was not checked |
| L20 | QA/QC cells (102) with popup Dataset and Descriptio, link to the readme | tick | 36 (cells drawn, card "LiDAR QA/QC note" with the readme link); the card was opened through the click handler function, not a mouse click; the dataset name reads "May to June 2,023" (report issue 2) |
| L21 | Simple and Advanced mode | tick | 37, 38 |
| L22 | Share URL, Save session JSON, Export analysis JSON (source manifest, interpretation), CSV downloads (transect, heat map values, point) | tick | 37 (toast "Link copied"); log: session JSON keys, analysis export with sources manifest and interpretation, transect CSV, heat values CSV (19,879 lines), point CSV |
| L23 | Data and session pane: services Reachable or Unavailable, DEM resolution, metadata links | tick | 39 (eleven services, ten Reachable, May 2024 "Tiles not published") |
| L24 | Help text, keyboard N, I, Esc, draw hint, status pill, toasts | tick | probe/01 (help with 4 steps, 12 glossary terms, key list), 23 (draw hint), probe.log: status "Zoom in until the view is under 20 km across (now 331 km)." with Generate disabled, "Press Generate to render hillshade of May 26 for this view" when close; see report issue 4 for the help scroll and Esc |
| L25 | Basemap gallery and scene layer list (HAVE) | tick | 41 (Basemap Relief, Topographic, None; layers in the Layers tab) |
| L26 | Chapter 11 drape (model off, surface on, hillshade then change colours), key chips, copy, CTA "Explore the LiDAR" | tick | 07, 08 (chapter 11 with both CTAs and the hover chip), 13 (Explore the LiDAR lands on the compare view) |

## Bore Search Tool

| # | Feature | Status | Evidence |
|---|---------|--------|----------|
| B1 | RN search: input, validation and error text, Search, typeahead after 3 to 9 digits, Recent chips | tick | 55 (typeahead for 2078), 56 (validation text), 57 (Recent chip) |
| B2 | Deep link #rn=<RN>, hashchange applied live | tick | 79 (#rn=48954 opens the card and ring in Explore); log: hashchange to 207803 applied live |
| B3 | Nearby: address (Queensland bias), Use my location, radius 2, 5, 10 km (15 when empty), summary, rows nearest 60, hover highlight, dashed ring, empty states | tick | 68 (Cecil Plains 5 km, 65 bores), 69 (10 km, 220 bores), 70 (your location), 71 (Brisbane, "within 15 km" empty state); hover highlight not exercised |
| B4 | Start card: "Start here" with the three tasks and "Where do I find my RN?" | tick | 54 |
| B5 | Not found card (three sentences, statewide bore report link) | tick | 56 |
| B6 | Bore categories: four chips with colour dot, label, blurb, live count; all bores switch with "31,556 extra points: slower on the 3D map" | tick | 72 (three category cards 77, 350, 317 and the all bores switch carrying the fourth count) |
| B7 | Count head "N of 32,300 bores shown on the map" | tick | 72 (744 of 32,300), 73 (32,300 of 32,300) |
| B8 | Staff QA presets (7 named filters) under Advanced | tick | 74 (seven presets with counts, Download filtered bores (CSV), Reset map filters); log: CSV 150 lines for the 148 bore preset |
| B9 | Predicted impact areas by formation: 24 IAA (solid) and LAA (dashed) lines, 12 formation chips, Show all formations, flash, zoom to extent | tick | 76 (all formations), 77 (Hutton only); log: 24 sets, 12 formations, flash colour |
| B10 | Switches "Show impact area contours", "Show Surat CMA boundary" | tick | 76, 77 (contours switch, ct=1), 49 (Surat CMA layer switch) |
| B11 | Filters never hide the selected bore: chip "Hidden by the current map filter" + "Show its category" | tick | 75 |
| B12 | Answer card: eyebrow, RN, Water comes from, tenure line, verdict badge, Listed as, caveat chips, tiles, What this means, OGIA comment, chart row, Your next steps, Bore details, actions | tick | 58 (full card for 207803) |
| B13 | Glossary popovers and the Help sheet (steps, keyboard "/", "?", Esc, About the data) | tick | 66 (popover "Dominant source formation"), probe/01 (help sheet: 4 steps, 12 terms, keys, About the data) |
| B14 | Drawdown chart: inverted Y, band, P50, trigger, shaded past, Today, milestones, tooltip, ranges, side tiles, Key dates, Table, CSV, PNG | tick | 58, 59 (tooltip), 60 (Next 25 years), 61 (Full horizon), 62 (Table), 63 (Key dates), 64 (PNG export); log: CSV 558 lines |
| B15 | Chart sentence generator | tick | 57, 58 ("OGIA's middle estimate crosses the 5 m trigger in May 2018 ...") |
| B16 | Compare up to 3 bores (P50 overlay, Advanced) | tick | 65; log: three chips, fourth refused "Compare up to 3 bores. Remove one first.", cmp= in the URL |
| B17 | Selection: fly to the bore, highlight ring on a leader | tick | 57, 79 |
| B18 | Reset view, Use my location map buttons | partial | 70 (Use my location works); no "Reset view" button exists (camera presets on the View tab and the mode switch cover it) |
| B19 | Theme toggle light and dark | excluded (D17) | |
| B20 | Staff mode toggle, MGA reporting sheet, "Report on this bore" | excluded (D17); presets and compare kept under Advanced | 74, 65 |
| B21 | OGIA published tool: splash (hint chip), legend widget, address search, attribute panel | tick | 11, 12 (hint chip), 57 (legend widget "Bore register by map category"), 68 (address search), 58 (attribute panel as the card) |

## Combined Water Data Explorer

| # | Feature | Status | Evidence |
|---|---------|--------|----------|
| W1 | Two modes "Groundwater extraction by CSG" and "Groundwater use by other users" | tick | 42, 44 |
| W2 | CSG heat map (SUMVOLUME, cyan ramp) and water use heat map (ML_Bore, blue ramp) with legends "CSG Water Production (ML)" and "Water Use Volume (ML)" | tick | 42, 43 (legend), 44 (legend headings are rendered in capitals by CSS, wording identical) |
| W3 | Zoomed in callouts within 9 km under 1:90,000: well name labels (CSG) and "RN: n" labels (water use), leader lines | tick | 45 (well names at 22 km), 47 (RN labels at 22 km); dense fields are unreadable at that zoom, report issue 6 |
| W4 | Zoom pill: view width in km, "Zoom in for well names" or "Well name labels visible" (green when zoomed) | tick | 42, 46 (red, far), 45 (green, "Well name labels visible"), 47 ("RN labels visible") |
| W5 | Draw Polygon and Clear; statistics: Wells or Bores count, Total volume per year, Contributing formation/s with percentages and click to filter plus Reset, trend chart, Trend total, footnote | tick | 48 (1,583 wells, 13,361.0 ML/year, Trend total 193,522.5 ML), 49 (polygon on the map), 50 (formation filter with Reset), 51 (water use panel), probe/04 (polygon drawn with mouse clicks, empty state "Nothing to count yet.") |
| W6 | Popups: CSG "Annual rate since commencement", "Current rate"; water use "RN, Bore Status, Formation, Total volume per year" | tick | 52 (ACRUX 146: 35.95 and 105.01 ML/year), 53 (RN 80671) |
| W7 | Legend widget plus the heat ramp bars | tick | 42, 43, 44 |

## Story chapters and the round trip

| Check | Status | Evidence |
|-------|--------|----------|
| Chapters 1, 5, 6, 7, 8, 10, 11, 13 | tick | 01 (cover), 02, 03, 04, 05, 06, 07, 08, 09, 10 |
| Round trip: next on the last chapter enters Explore with the chip; the top switch, T and Back to the story return to the chapter left; Explore from a chapter keeps ch= | tick | 11 (Explore after chapter 13 with the chip), 12 (Explore from chapter 10 with the chip and the chapter legend); log: T and Back to the story return to the chapter, ch= kept |
| Mobile 390x844: story, data tab with the heat map, bore card as a sheet, LiDAR tab, drape | tick | 80, 81 (story), 82 (data tab), 83, 84 (bore card sheet), 85 (LiDAR tab), 86 (drape with the panel collapsed); the tab strip clips "Probe" (report issue 5) and the dark dot over the logo shows on every mobile screen (report issue 1) |

## Run status

Run 1 finished (run1.out, 29.1 min, "DONE WITH 7 ERRORS": six HUD overflow scan hits and one mobile pane position hit, all from the script's own layout scans, see report.md; zero console and page errors). Probe finished with zero console and page errors. The QA script is committed (cb408e6) and pushed.
