# Surat Underground, Part 3: full parity with the three reference apps ("nothing should be missing")

Owner request (verbatim, 2026-12-10, after the Explore v2 merge): "there are still too many features missing from the web
apps I've given you. The latest slider I don't see at all. So basically in the story map you're doing, when we go explore the
LiDAR, we should see, feel and have everything the same interaction as the latest LiDAR tool I gave you. Same for the bores,
like the bores we should be able to search. The CSG we should see the water use, we should see the heat map. Check every web
app I've given you, and whatever you can do or see there, we should be able to do and see in your story map. You understand?
Nothing should be missing. So for this, the model tool cutting and things is nice, but it's not as necessary as the other
important things that are in this subject from this map. So do better. Keep going, keep working, and allow everything,
because I'm going to bed. So allow everything that you need to allow, and complete it."

Reading of the request:
- "The latest slider" = the LiDAR Explorer's Compare two slider (ghost capture over a solid one, 0 to 100 %) and its
  capture timeline strip; neither exists in our app yet. They are the first things to build (spec D10, plus D15 below).
- "the bores we should be able to search" = the Bore Search Tool: RN search with typeahead, nearby by address or location,
  category filters with counts, formation impact areas, the answer card and the drawdown chart (D13).
- "the CSG we should see the water use, we should see the heat map" = the Combined Water Data Explorer: the CSG and water use
  heat maps, the draw a polygon statistics panel with the formation shares and the 1995 to 2024 trend (D14).
- Priority: these three before anything else about the geological model. The cut and probe tools stay as they are.
- Autonomy: build everything, QA it, merge to main, verify the live site. Do not stop to ask.

This file extends scratch:research/explore_v2_spec.md (D1 to D12; D9 to D12 are still to
build). Everything in that file stays in force (conventions, commit footer, build command, copy rules: no em or en dashes
anywhere, plain language, only public data). The app review notes in research/apps/*.md hold the exact strings, colours and
rules of each reference app; quote them, do not paraphrase labels.

Current state of the code (HEAD a3e9837 on main and on claude/zealous-shannon-m1h8c2): Explore v2 Part 1 is live
(columns, timeline, surface mode, Data tab, popups, URL state). surat3d/data/lidar/ holds the LiDAR products (D10.1).
geo3d has `lerc@4.3.2` installed (package.json updated, not yet committed). The 24 IAA/LAA contour lines are harvested at
scratch:harvest/contours_iaa_laa.json (GeoJSON WGS84, 24,843 vertices, fields Formation,
Impact_category, Formation_code, Formation_full). The bore register harvest (harvest/bores.json) carries every field the
Bore Search Tool uses, including IAA_trigger_date, LAA_max_date, Baseline_assessment_submitted, Bore_assessment_submitted,
Annual_review_2024_status, Secondary_Formations, Aquifer_comment, RULE_; the current pack only carries a subset (see D13.1).

## Feature matrix (every feature of the three apps; status: HAVE = in the app today; A, B, C, D = the stage that builds it)

### LiDAR Explorer v2.3 (research/apps/lidar.md)
| Feature | Status |
|---|---|
| Capture catalogue, 11 captures newest first, swatch, label, sub label, gap rows "n mo between captures" (big at 24 mo) | B (D10.3) |
| Timeline strip 2014-06 to 2027-01, tick per capture at midpoint, odd year labels, click toggles, A and B pins | B (D10.3) |
| Presets All, None, Newest two, Oldest and newest; counter "k of 11" | B |
| Single capture drape as hillshade on the scene (precomputed 32 m hillshade for May 2026; live 1 m tiles when generating) | B (D10.2) |
| Opacity slider 10 to 100 % | B |
| Compare two: A and B selects, swap, Solid surface A or B, ghost slider 0 to 100 %, on map labels "A · label · solid" and "B · label · ghost 50%" | B (the "latest slider") |
| Generate terrain for the view: styles Hillshade, Multi-directional hillshade, Tinted hillshade (5 ramps), Contours (interval auto, 0.5 to 20 m, index every 5), Slope (% rise, 7 classes) with legends | B (D10.2, D10.3) |
| Vertical exaggeration chips 1x 2x 3x 5x 10x | B: chips in the LiDAR tab set the scene exaggeration (one scale for model and patches; see D15.6) |
| Sink surfaces into the scene ground | excluded (D17) |
| Transect: draw a line (N), Chart 1 elevation profiles per capture, dock chips per capture, meta "length · k pts · sampled" | B (D10.3 item 5) |
| Change chart B minus A with threshold bands, fills, stat tiles, flat run caution, slope view of the chart | B |
| Chart 2 Elevation through time (mean or median per capture, least squares line, Common ground only, exclusions) with summary tiles | B (D15.1) |
| Heat map over an area: metrics Net change, Rate of change, Two captures, Change in slope; detail Coarse 80, Medium 140, Fine 200; thresholds; "Hide changes smaller than the threshold"; legend bar; result tiles; "Places to explore" with Go | B (D15.2) |
| Inspect (I): read a point, table Capture, Elev m, Δ prev, Δ first, Slope %, lat lon, Lot/Plan, captures with data k of 11, Copy as CSV | B |
| Readout bar: coordinates, "<short> 312.40 m" or "no data", scale | B (hover chip line; scale from the scale bar) |
| Measure distance and area (planar), Clear | B (D15.3) |
| Go to coordinates (lat, lon; swaps if reversed) | B (D15.4) |
| Search an address, place or Lot/Plan | B (D15.5): ArcGIS World geocoder suggest and find (no key, as the owner's tools do), Qld cadastre LotPlan query |
| Capture footprints toggle with the caveat | B |
| QA/QC cells (102) with popup Dataset and Descriptio, link to the readme | B |
| Simple and Advanced mode (Advanced adds Chart 2, heat map, terrain styles, Generate, Compare two, exaggeration, exports) | B (D15.7) |
| Share URL (hash keys), Save session JSON, Export analysis JSON with source manifest and interpretation sentence, CSV downloads (transect, heat map values, point) | B (D15.8) |
| Data and session pane: capture services Reachable or Unavailable, actual DEM resolution, source service metadata links | B (D15.9) |
| Help text, keyboard N, I, Esc, draw hint, status pill ("Zoom in to ..."), toasts for recoverable errors | B |
| Basemap gallery and scene layer list | HAVE (relief, topo, none basemaps; Layers and Data tabs) |
| Chapter 11 drape (model off, surface on, hillshade then change colours), key chips, copy, CTA "Explore the LiDAR" | B (D10.4) |

### Bore Search Tool (research/apps/boresearch.md; the owner's version, plus OGIA's published one)
| Feature | Status |
|---|---|
| RN search: numeric input, validation and error text, Search button, typeahead after 3 to 9 digits (8 rows: RN, short badge, formation, abandoned), Recent chips (last 8, localStorage, Clear) | C (D13.2) |
| Deep link #rn=<RN> (pushState on select, replaceState on filter, hashchange applied live) | C |
| Find bores near an address (geocoder with Queensland bias), Use my location (geolocation), radius 2, 5, 10 km (15 when empty), summary "N bores within K km: 3 IAA, 12 LAA, 40 Not listed", rows "4.2 km NE · RN · badge · formation · purpose" (nearest 60), hover row highlights the bore, dashed ring on the map, empty states | C (D13.3) |
| Start card: "Start here" with the three tasks and "Where do I find my RN?" | C (inside the Data tab bore search group, collapsed after first use) |
| Not found card (three sentences, link to the statewide bore report) | C |
| Bore categories on the map: four chips with colour dot, label, blurb, live count; "All bores, including not predicted" switch with "31,556 extra points: slower on the 3D map" | C (D13.4); counts from the packed data |
| Count head "N of 32,300 bores shown on the map" | C |
| Staff QA presets (7 named filters) | C (D13.4, under an "Advanced" disclosure, client side filters) |
| Predicted impact areas by formation: 24 IAA (solid 3 px) and LAA (dashed 3.5 px) lines in the 12 formation colours, radio chips, "Show all formations", flash on select, zoom to the formation extent | C (D13.1, D13.5) |
| Switches "Show impact area contours", "Show Surat CMA boundary" | C (CMA exists in the Data tab already) |
| Filters never hide the selected bore: chip "Hidden by the current map filter" + "Show its category" | C |
| Answer card: eyebrow, RN, "Water comes from", tenure line (point in tenure polygon, holder names), verdict badge with tone and sentence table, "Listed as", caveat chips, tiles (Predicted drop within 3 years, Largest predicted drop long term) with the formatting rules, "What this means" sentences, OGIA comment quote, chart row, "Your next steps" (4 steps with done dots), "Bore details" collapsed list, actions (Bore report PDF, Nearby bores, Copy link, Share, Copy summary, Print, Clear) | C (D13.6) |
| Glossary popovers (11 terms) and the Help sheet (steps, keyboard "/", "?", Esc, About the data) | C (D13.7) |
| Drawdown chart: inverted Y, P5 to P95 band, P50 line, 5 m trigger dashed red, shaded past, Today line, milestones "Crosses 5 m" and "Largest drop N m", tooltip, range segments Next 25 years, To 2100, Full horizon; side tiles (Crosses 5 m trigger, Largest drop, Back below 5 m) and Key dates table; Table view; CSV; PNG | C (D13.8); PNG via the existing screenshot path of the chart SVG |
| Chart sentence generator (M.chartSentence) | C |
| Compare up to 3 bores (P50 overlay) | C (D13.8, Advanced) |
| Selection: fly to the bore (scale 20,000, tilt 60, 1.2 s), highlight ring on a leader | C (cameraTo dist 12 km el 45; selected column tint plus a ring sprite) |
| Reset view, Use my location map buttons | C (Use my location; Reset view exists as the Explore reset) |
| Theme toggle light and dark | excluded (one museum theme; D17) |
| Staff mode toggle, MGA reporting sheet, "Report on this bore" | excluded (D17), except the staff presets and compare which move under Advanced |
| OGIA published tool: splash with three instructions, legend widget, address search, attribute panel of 11 rows | C (attribute rows are inside "Bore details"; the splash is the hint chip of D9) |

### Combined Water Data Explorer (research/apps/waterusecsg.md)
| Feature | Status |
|---|---|
| Two modes "Groundwater extraction by CSG" and "Groundwater use by other users" (one dataset at a time) | D (D14.1): a segmented control in the Data tab that also drives the heat map |
| CSG heat map weighted by SUMVOLUME (existing wells only), cyan ramp; water use heat map weighted by ML_Bore, blue ramp; legend "CSG Water Production (ML)" and "Water Use Volume (ML)" | D (D14.2) |
| Zoomed in callouts within 9 km of the view centre under 1:90,000: well name labels (CSG) and "RN: n" labels (water use), leader lines | D (D14.3) |
| Zoom pill: view width in km, "Zoom in for well names" or "Well name labels visible" (green when zoomed) | D (D14.3) |
| Draw Polygon and Clear; statistics panel: Wells or Bores count, Total volume per year (ML/year, three year average rules), Contributing formation/s list with percentages and click to filter plus Reset, trend chart 1995 to 2024 (line, straight segments), "Trend total: N ML", footnote | D (D14.4) |
| Popups: CSG "Well name, Annual rate since commencement, Current rate"; water use "RN, Bore Status, Formation, Total volume per year" | HAVE (richer popups); D adds the two rate lines with the exact definitions |
| Legend widget | HAVE (#legend) plus the heat ramp bars (D) |

### Already in the app (keep): 3D columns to depth, 1995 to 2060 timeline with play, surface mode, Data tab, popups for every layer, URL state, story chapters.

## D13. Bore search parity (stage C; files: geo3d/src/ui/boreSearch.js new, borePanel.js, dataPanel.js, charts.js, index.html, style.css, main.js, scene/overlays.js for the contours and the selection ring, data loader)

### D13.1 Data (stage A, before C): pack v3
- Register: add to pack_overlays.py and the loader `reg_iaa_date` (uint16 year x 12 + month, 0 when sentinel "1990-01-01" or empty),
  `reg_laa_date` (same encoding; sentinels "1995-01-31" and "1990-01-01" stored as 0; years above 2998 stored as 65535),
  `reg_baseline` (uint8 1 = "Yes"), `reg_boreassess` (uint8), `reg_review` (uint16 index into `lookups.reviewComments`, 0 = none;
  5,669 bores carry one), `reg_secondary` (uint16 index into `lookups.secondaryFormations`, 0 = none), `reg_comment` (uint16 index
  into `lookups.aquiferComments`; the field is a paragraph on every bore but the distinct texts are few; verify and report the
  count), `reg_rule` (uint8 index into `lookups.rules`), `reg_cat25` already exists as reg_cat (check the mapping to the five
  UWIR25_cat strings and expose `lookups.regCats`), `reg_u21` exists. Keep every existing array.
- Contours: pack harvest/contours_iaa_laa.json as `overlays.json` entries `contours: [{ formation, code, full, cat: 'IAA' | 'LAA',
  color, lines: [[x, y, ...] in scene km] }]` (24 entries, simplified to about 100 m tolerance; report the vertex count; the
  colours per formation are in boresearch.md section 1.3: CA #FFC90E, MRV #B85117, USBK #E6B4D6, LSBK #D68ACF, UJCM #777777,
  LJCM #999999, TCM #AAAAAA, HUT #8DD9D9, PCP #00AEEF, CLM #DD8129, BAN #465069, CCK #E897B1). Order as the owner's drawer (CA,
  MRV, USBK, LSBK, UJCM, LJCM, TCM, HUT, PCP, CLM, BAN, CCK).
- Agg: `regCountsByCat` (the four map categories: 31,556 / 350 / 317 / 77) and the preset counts (D13.4) so the chips show live
  counts without scanning at runtime (or compute once at load; either is fine, report which).
- Loader: expose the new arrays and lookups; keep points.bin.gz under 4 MB gzipped (report the size).

### D13.2 RN search
- Where: the Data tab, group "Wells and bores", a card "Find a bore" at the top of the group (visible whenever the tab is open):
  label "Bore registration number (RN)", numeric input placeholder "e.g. 207803", button "Search", help "Numbers only. The RN is
  printed on your bore card or licence." Validation per boresearch.md 2.1 (normaliseRN: strip a leading RN, spaces, commas; 1 to 10
  digits; 10 <= n <= 1,300,000,000; error "Enter the registration number as digits only, for example 207803.").
- Typeahead after 3 to 9 digits (250 ms debounce) over the register RNs (prefix match on the decimal string; 8 rows ordered by RN):
  each row RN, the short badge (IAA, LAA, Not listed, Limited, Abandoned, Review), formation, "abandoned" when the status says so.
  "Recent:" chips (last 8 RNs in localStorage key `su.recentRN`, Clear with the title "Nothing is sent to OGIA; this list is stored
  only in your browser").
- Hit: fly to the bore (cameraTo x, y, dist 12 km, el 45, 1.2 s), turn the register layer on (relax "affected only" when the RN is
  not affected and show the chip "Hidden by the current map filter" with "Show its category" when a category filter hides it),
  select it (column tint plus a hollow ring sprite on a short leader above the ground), open the answer card (D13.6), push
  `rn=<RN>` to the URL (`#rn=207803` alone must also work on load, as in the owner's tool). The water use set is searched second
  (same RN space): if the RN is only a water use bore, open the water use popup instead and say so.
- Miss: the not found card: "We could not find RN <n> in the Surat CMA bore list", "Check the number: it should be digits only,
  without letters or spaces.", "Your bore may be outside the Surat CMA. Open the statewide bore report for this RN." (link
  https://resources.information.qld.gov.au/groundwater/reports/borereport?gw_pub_borecard&p_rn=<RN>), "Your bore may be new or not
  yet registered. This tool uses OGIA's March 2026 data release. Contact OGIA if you believe your bore should be listed."
- Keyboard: "/" focuses the RN field when Explore is active (and not typing); Esc clears suggestions, then closes the card.
- "Start here" (first visit, in the same card, collapsed after a search): the owner's three sentences and the "Where do I find my
  RN?" disclosure text, verbatim from boresearch.md 2.1.

### D13.3 Nearby
- "Find bores near an address": text input placeholder "Town, road or property address", button "Use my location". Geocoding: the
  ArcGIS World GeocodeServer `suggest` (location bias 150, -26.5, countryCode AU, text suffixed ", Queensland") then
  `findAddressCandidates` with the magicKey, exactly as the owner's tool (no key; it is public; handle failure with the toast
  "Address search is not available right now" and offer the town list instead). Towns in our data (28) answer instantly without
  the network: match the typed text against the town names first.
- Result: a nearby panel in the bore panel area: "Bores near <label>", radius segment 2 km | 5 km | 10 km (default 5; 15 when
  nothing is found), summary line "N bores within K km: 3 IAA, 12 LAA, 40 Not listed", rows "4.2 km NE · RN · badge · formation ·
  purpose" (nearest 60, "Showing the nearest 60 of N."), hover highlights the bore, click opens its card. Empty states verbatim.
  Map: a dashed ring (LineSegments2 circle on the ground), the listed bores lifted with small rings, camera framing the ring from
  above (el 70). The register set is turned on and, within the ring, the category filter is relaxed (all bores inside the ring
  are drawn) so the list and the map agree.
- Geolocation: navigator.geolocation; outside the CMA, say "Your location is outside the Surat CMA" and do nothing else.

### D13.4 Categories, counts, presets, contours switches (Data tab, register row expanded content)
- Replace the current "affected only | all bores" control with the four category chips (colour dot in CAT_COLORS order matched to
  OGIA's palette: IAA 2025 #BD7EBE, IAA previous #7EB0D5, LAA #B2E061, Not predicted #FD7F6F; check CAT_COLORS and align the
  legend to these), label, blurb, live count; default on: IAA 2025, IAA previous, LAA; the fourth chip is the "All bores, including
  not predicted" switch with the small print "31,556 extra points: slower on the 3D map". Count head "744 of 32,300 bores shown on
  the map" (live).
- "Advanced" disclosure inside the row: the seven QA presets as radio chips with counts (names and rules verbatim from
  boresearch.md 2.2; implement each `where` as a client side predicate on the packed fields), "Download filtered bores (CSV)" (up to
  2,000 rows, columns as the owner's export incl. IAA_trigger_display and LAA_max_display), "Reset map filters".
- Contours: row "Predicted impact areas" in the Data tab (Wells and bores group) with eye, legend lines "IAA: immediately affected
  area (solid)", "LAA: long-term affected area (dashed)", the 12 formation radio chips (3 px line swatch and the display name) and
  "Show all formations"; selecting one shows only that formation's two lines, flashes them twice and flies to their extent (expanded
  1.25); dashed LAA lines (LineSegments2 supports dashed; otherwise draw the dash as alternating segments). URL `fm=<code>`,
  `ct=0` when hidden. Chapter 10 turns the contours on (all formations) with the affected bores.

### D13.5 Selection and highlight
- Selected register bore: existing column tint plus a hollow accent ring (sprite or ring geometry, 20 px, leader line) so it stays
  visible among neighbours; the camera keeps the bore clear of the panel (offset the target by the panel width in screen space).

### D13.6 Answer card (replaces the current register popup; keep the modelled depth note)
Follow boresearch.md 3.1 top to bottom with the exact labels, number formatting (fmtM, fmtTrigger, fmtMaxDate), the verdict
table keyed by UWIR25_impact_status (ten rows; keep the owner's sentences, they are the published tool's words), listed
explainers, caveat chips, the "What this means" sentence rules, the OGIA comment quote, the chart row with the chart sentence,
"Your next steps" with done dots, the collapsed "Bore details" (Bore purpose, Bore status, Drilled, Aquifer confidence with the
comment disclosure, Also draws from, Map category with swatch and the mismatch note, UWIR 2025 impact status), then our own
"Drawn to" line (depth and the modelled note), the actions: "Bore report (PDF)", "Nearby bores" (opens D13.3 at the bore),
"Copy link", "Share" (navigator.share when present), "Copy summary", "Print" (window.print with a print stylesheet for the card
and chart), "Clear". The tenure line uses our tenure polygons (point in polygon) with the holder names of boresearch.md 1.4.
Glossary words are dotted underline buttons opening a 280 px popover (D13.7). Disclaimer sentences verbatim.

### D13.7 Glossary and help
- Glossary: the 11 terms verbatim (boresearch.md 3.2) as popovers from the card and listed in the help dialog under "Glossary".
- Help dialog: add a "Find a bore" section with the owner's four steps, keyboard "/" and "?" and Esc, and "About the data"
  (timeseries wording). Keep the existing help content.

### D13.8 Drawdown chart (charts.js drawdownChart upgrade, used by the card and chapter 10)
- Inverted Y (0 at top), min 0, max = max(6, ceil(1.1 x largest P95)), band P5 to P95 (accent at 0.18), edge lines dashed, P50
  2.5 px, 5 m trigger dashed red with the label "5 m make good trigger", shaded past (1990 to today), vertical "Today" line with
  rotated label, milestone bullets "Crosses 5 m" and "Largest drop N m", hover tooltip (date, P95, P50, P5, "Above the 5 m make good
  trigger"), range segments "Next 25 years" | "To 2100" (default) | "Full horizon" (to 3000), side tiles "Crosses 5 m trigger (P50)",
  "Largest drop (P50)", "Back below 5 m (P50)" with their sub lines, collapsed "Key dates table" (Today, 2030, 2040, 2050, 2075,
  2100 step hold values), "Table" view (one row per year), "CSV" download `RN_<n>_drawdown.csv` with the two line header, "PNG"
  (serialize the SVG to a canvas and download). Caption: "Band = 5th to 95th percentile of OGIA model runs; values are whole
  metres; model steps are monthly to 2025, quarterly to about 2070, coarser after." Drop rows dated 3000 and later.
- Compare (Advanced): up to 3 RNs' P50 lines in #0A6FD6, #B54708, #0F766E; URL `cmp=a,b`.
- Chart sentence per boresearch.md 4.2 (interval wording rules).

## D14. Water explorer parity (stage D; files: geo3d/src/scene/heatmap.js new, ui/areaStats.js new, overlays.js, dataPanel.js,
borePanel.js, index.html, style.css, main.js, chapters.js for ch7 and ch8)

### D14.1 Modes
- Data tab, group "Wells and bores": the CSG wells row gains a "Heat map" option (chip) and so does the water supply bores row.
  A segmented control at the top of the group, "Groundwater extraction by CSG | Groundwater use by other users", is the one
  click path of the reference app: it turns the chosen set on with its heat map and the other set off (the rows can still be
  combined by hand). Chapter 7 (water) opens with the CSG heat map on; chapter 8 (users) with the water use heat map on.

### D14.2 Heat map rendering (scene/heatmap.js)
- A kernel density canvas (2048 px over the overlay fill bounds) weighted by SUMVOLUME (CSG, existing wells only, every planned
  well excluded, all years regardless of the timeline; note this in the legend sub text "all production to 2025") or by ML_Bore
  (water use, total on record), Gaussian kernel with a radius in metres (default 2.5 km, chips 1 · 2.5 · 5 km), normalised to the
  98th percentile, painted with the exact colour stops of waterusecsg.md 1.1 and 1.2 (CSG: transparent, #e0f7fa, #b2ebf2, #81d4fa,
  #4fc3f7, #29b6f6; water use: rgba(230,245,255,0), rgba(179,229,252,.7), rgba(66,165,245,.8), rgba(21,101,192,.9),
  rgba(13,71,161,1)). Draped on the terrain and the footprint through the existing fill texture mechanism of OverlayLayer (add a
  layer slot for it so it composes with the tenure and mine fills). Rebuild off the main thread (worker) or in chunks so the UI
  does not freeze; cache per set and radius. Legend: a ramp bar titled "CSG Water Production (ML)" or "Water Use Volume (ML)" with
  "low · high" ends and the radius. When the heat map is on, the sprites of that set dim to 35 % unless 3D is on.

### D14.3 Labels near the camera and the zoom pill
- When the camera target is under 35 km away (the reference's 1:90,000) and a well or bore set is on, show CSS2D labels for the
  points within 9 km of the target (cap 250, nearest first): CSG well names (BORE_NAME) and "RN: n" for water use bores, white
  text with a dark halo, a short leader. Rebuild when the target moves more than 3 km or the zoom state flips. Pill at the bottom
  left of the Explore view: "Zoom: 42.3 km · Zoom in for well names" turning green with "Well name labels visible" or "RN labels
  visible" (text per the active set). Hidden in story mode.

### D14.4 Draw a polygon statistics (ui/areaStats.js)
- Data tab group "Area statistics" (under Wells and bores): "Draw Polygon" (arms clicks on the ground; reuse the fence vertex
  drawing: click to add, double click or Enter to finish, Esc cancels; fill rgba(0,0,0,.2), outline #2563eb 1.5 px, draped) and
  "Clear". On finish, aggregate client side over the active set (the mode of D14.1; both when both are on, as two panels):
  CSG: Wells (existing wells inside; planned excluded), "Total volume per year" = (sum VOL_2022 + VOL_2023 + VOL_2024) / 3
  "ML/year", "Contributing formation/s" (OGIA_PROD_ target formation, sum SUMVOLUME, percentage of the polygon total, swatch
  hsl(i x 35, 65%, 65%), click filters the stats and trend to that formation, "Reset"), trend chart 1995 to 2024 (years with sum
  > 0 only, line #0b3c5d on rgba(11,60,93,.08), straight segments, y "Volume (ML)", tooltip "N ML"), "Trend total: N ML",
  footnote "* Total volume of extracted water per year based on previous three years average".
  Water use: Bores (records inside), "Total volume per year" = sum over bores of the mean of 2022 to 2024 (our packed years; say
  "three year average 2022 to 2024" in the footnote), formations by FORMATION with sum ML_Bore, swatch hsl(i x 50, 70%, 60%),
  trend from wu.vol, line #1d4ed8 on rgba(29,78,216,.08), footnote "* Total volume of groundwater use per year based on previous
  three years average". Numbers en-AU with thousands separators (the reference app's toFixed(1) without separators is the one
  deviation; keep one decimal).
- The panel opens in the bore panel area (right) with the stat cards (title 12 px uppercase, value 22 px bold, unit), the list,
  the chart (250 px), the checksum line and the footnote. Esc or Clear closes it. The polygon and the panel survive a mode switch
  (rerun for the new set), as the reference app does.

### D14.5 Popup lines
- CSG popup: add "Annual rate since commencement: N ML/year" (SUMVOLUME / (Last_Prod - First_Prod + 1)) and "Current rate: N
  ML/year" (mean of 2022 to 2024), two decimals, "n/a" when unknown. Water use popup: "Total volume per year: N ML/year" (mean of
  2022 to 2024) and "Bore Status". Keep the existing richer content.

## D15. LiDAR additions beyond D10 (stage B)
1. Chart 2 "Elevation through time · one value per capture" (Advanced): for the transect, the mean (or median, toggle) of the
   sampled elevations per included capture against the capture midpoint, a dashed least squares line, "Common ground only" switch
   (positions covered by every included capture; needs at least max(10, 20 %) shared positions), captures covering less than half
   the transect excluded and named; summary tiles "Net elevation change", "Average change m/year", "Trend" badge, "Compared first →
   last · y years", "Linear fit", "Captures used k of n"; the method sentence (lidar.md section 2.2 and 3.2, verbatim where quoted).
2. Heat map metrics: "Net change · latest − earliest capture in each cell", "Rate of change · m/year fitted through all captures",
   "Two captures · B − A (pair from the Transect panel)", "Change in slope · tilt caused by uneven movement, latest vs earliest (%)";
   detail Coarse (80) / Medium (140) / Fine (200) cells along the longer side; thresholds (m, m/year 0.005, % 0.10) and the "Hide
   changes smaller than the threshold" switch; each cell records its own first and last capture ("Survey windows vary across n date
   combinations"); legend bar "−scale · no change · +scale" (98th percentile, minimum range; tilt: OrRd "thr % · change in slope ·
   ≥ scale %"); result tiles per lidar.md 2.2; "Places to explore" with Go. The area is the generated patch's square (2, 4 or 8 km)
   or a drawn rectangle (two clicks) when no patch exists; the heat map paints onto the patch or a flat quad. Rate and tilt need
   every capture: show the tile count and a progress line before fetching and allow cancel. Opacity slider 10 to 100 %.
3. Measure: "Distance" (click points, double click to finish; reports direct, horizontal and vertical separation between the last
   two points and the running total), "Area" (planar polygon area in ha and km²), "Clear"; the hint sentences verbatim.
4. Go to coordinates: input placeholder "-26.6178, 150.1852", help "WGS84 decimal degrees, latitude then longitude.", swap when
   reversed, toast "Moved to <lat>, <lon> · WGS84"; also accepts MGA55 "E, N" when both numbers are above 10,000.
5. Search: one field "Find an address, place or Lot/Plan (e.g. 235AG1047)": towns first (local), then the World geocoder suggest and
   find (shared helper with D13.3), then the Qld cadastre LotPlan query
   (https://spatial-gis.information.qld.gov.au/arcgis/rest/services/PlanningCadastre/LandParcelPropertyFramework/MapServer/4/query
   with `where=lotplan='<text>'`, outSR 4326, returnExtentOnly); the Inspect result prints "Lot / Plan" from the same layer (point
   intersect, 8 s timeout, silent on failure).
6. Exaggeration chips 1x 2x 3x 5x 10x (and the current value) in the LiDAR tab set the scene exaggeration (app.setExaggeration) so
   the model surface, the footprint and the LiDAR patches always share one vertical scale; the LiDAR profile of the subsidence
   chapter sets exag 3 (so a 4 km patch does not tower) and the tab says "Vertical exaggeration applies to the whole scene".
7. Simple and Advanced: a switch at the top of the LiDAR tab ("Simple shows the everyday tools. Advanced adds Chart 2, the heat
   map, terrain styles, Generate terrain, Compare two, exaggeration and exports."); state kept in localStorage `su.lidarMode` and
   URL `lm=adv`. Default Simple, except the subsidence chapter's Explore profile which opens Advanced with Compare visible (so the
   slider the owner asked for is on screen at once, with A = Jul 2025 and B = May 2026 ready; the ghost slider is live as soon as
   the two patches have generated: generate both automatically at the view centre at 4 km / 8 m when entering from the chapter,
   showing progress).
8. Exports: "Share" (the app's URL with the LiDAR keys), "Save session" (JSON of the tab state, transect vertices, inspected point,
   patch requests), "Export analysis JSON" (session plus the results and a `sources` manifest: service URLs, availability, cell
   sizes, and the interpretation sentence "Exploratory observed elevation differences, not a validated subsidence diagnosis. Verify
   datum, survey error, coverage and processing. Display thresholds are not detection limits."), CSV for the transect (distance and
   one column per capture), the heat map values and the inspected point (header as lidar.md 3.2).
9. Data pane (bottom of the tab, Advanced): each capture with "Reachable" / "Unavailable" / "Checking" (a GET of `<url>?f=pjson`
   with a 6 s timeout, run once when the tab opens), "n QA/QC notes", the Arrow accuracy strings in the row tooltip, link "Source
   service metadata ↗". Footer: the four caveats of D10.3 item 7 plus "Review of OGIA's public LiDAR services; not an OGIA product."

## D16. Story integration (stage B for ch11, stage C for ch10, stage D for ch7 and ch8; profiles in stage A and refined later)
- ch7 water: `model: 'off'`, surface, csg heat map on, wells 3D sized by 2024 water as now; key adds the heat ramp chip.
- ch8 users: `model: 'ghost'` (D11), surface, water use heat map on, wu 3D by aquifer at 2024; key adds the ramp chip.
- ch10 bores: contours on (all formations), affected bores 3D, csg faded; Explore profile focuses the bore search card and the
  categories; hint "Bores with predicted drawdown. Search by RN, or click a bore for its card and chart."
- ch11 subsidence: per D10.4; Explore profile opens the LiDAR tab in Advanced with Compare and the two patches generating.
- Every chapter's explore profile (D9) is updated for the new groups: ch6 and ch7 focus the CSG row (heat map chip visible), ch8
  the water use row and the mode control, ch10 the bore search card.

## D17. Exclusions (say these in the final report)
- Bore Search Tool: the MGA reporting sheet (a tenure holder form that runs in demonstration mode), "Report on this bore" and the
  staff sign in (role based), the light and dark theme toggle (the story map has one museum theme). Staff presets, exports and
  compare are kept under Advanced.
- LiDAR Explorer: "Sink surfaces into the scene ground" (our patches sit on the model's own surface; no world terrain to sink),
  the basemap gallery (replaced by the app's relief, topo and none basemaps), May 2024 capture tiles (not published by OGIA).
- Water explorer: nothing excluded.

## Stage plan (one agent at a time for code; each stage builds, verifies in headless Chromium, commits and pushes)
A. Data pack v3 (D13.1) + engine round trip, chapter aware Explore with the hint chip and profiles, model solid/ghost/off (D9, D11),
   plus the shared helpers the later stages need: a geocoder helper (ui/geocode.js: towns first, World geocoder suggest and find,
   LotPlan query), a draw-on-ground helper generalised from the fence tool (scene/draw.js: polyline and polygon with the hint,
   Esc, Enter, double click), a CSV download helper, a popover helper. Commit "Explore v3 base: ...".
B. LiDAR (D10 + D15 + D16 ch11): split in two agent runs: B1 scene (lidar.js, tiles.js, shader patch, patches, heat, sampling,
   utils inverse projection), B2 tab UI and chapter 11. Commit after each.
C. Bore search (D13 + D16 ch10): C1 search, nearby, categories, presets, contours, selection ring; C2 answer card, chart, glossary,
   help, exports. Commit after each.
D. Water explorer (D14 + D16 ch7, ch8): one agent run. Commit.
E. QA: a feature matrix check (every row above screenshotted and ticked), adversarial code review, design review, fix rounds until
   no blocker or important item remains; then merge to main, push, verify the live site.
