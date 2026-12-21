# OGIA Bore Search Tool (owner's bore_search_tool/index.html and OGIA's boresearch.html): review for Explore v2

Sources, all read completely on 2026-12-10:
- /home/user/webtest/bore_search_tool/index.html (260,297 bytes, 2,664 lines). Owner's tool, `<title>OGIA Bore Search Tool</title>`,
  `window.__boreTool.version "2.0.0"`, MGA module `appVersion "3.1.0"`. Stack: ArcGIS Maps SDK for JavaScript 4.34 (AMD build,
  WebScene + SceneView, light and dark esri themes swapped at runtime), amCharts 5 (index, xy, exporting, themes Animated and Dark),
  Inter from Google Fonts, SheetJS 0.18.5 loaded on demand for the MGA Excel export. Identical copies sit at
  scratch:apps/bore.html and .../scratchpad/dl/ogia/user-bore.html (byte for byte).
- scratch:dl/tools/boresearch.html (31,909 bytes, 607 lines), OGIA's published version from
  https://office-of-groundwater-impact-assessment.github.io/web-tools/boresearch/ , `<title>Bore Search Tool OGIA</title>`,
  ArcGIS JS 4.32 dark theme, amCharts 5. Identical copy at .../scratchpad/dl/ogia/gh-boresearch.html. The story map embeds this
  URL on its IAA and LAA slide under the title "Bore Search Tool V1033 (All Bores from Scene)".
- Fetched for this review (public ArcGIS Online, saved under scratch:dl/boresearch_svc/):
  webscene_bea5b503.json (the WebScene both tools load), bores_layer0.json, bores_table2.json, bores_service.json,
  contours_layer0.json, contours_groups.json, live_*.json (category counts from the live service), ts_207803.json and
  bore_207803.json (one worked example). Counts were also cross checked against harvest/bores.json (32,300 features).

Everything in quotes below is verbatim from the source. My own prose avoids dashes; quoted strings keep whatever they contain.

## Summary (read this first)

1. Both tools are thin shells over one ArcGIS WebScene (item `bea5b50329774f138cbaa986da9648f7`): imagery basemap on the world
   terrain, a basemap group (highways, towns, Surat CMA, drainage), one point layer of 32,300 registered bores symbolised by
   `UWIR_2021_category` (4 classes, pastel palette, 3.75 pt or 7.5 pt circles), and one polyline layer of 24 dissolved IAA and
   LAA contour lines (12 formations x 2 categories) that both tools re-symbolise at runtime: solid 3 px for IAA, dashed 3.5 px
   for LAA, one colour per formation (section 1.3 table).
2. There is no time control in either tool, and no hover. Interaction is click a bore (hitTest on the bore layer only), search
   an RN, or search an address; everything else is filter chips. The owner's tool has no map popup at all: a bore opens a left
   hand "answer card" with a verdict badge, two tiles (predicted drop within 3 years, largest long term drop), a plain English
   paragraph, the compliance steps, and a collapsed "Bore details" list. OGIA's version shows an 11 row attribute panel on the
   right. Section 3 lists every label and the attribute behind it.
3. The chart (section 4) is the one real "time" element: predicted drawdown per bore from table 2 of the service (743 bores,
   562 rows each, P5 / P50 / P95 in whole metres, monthly to 2025, quarterly to 2070, coarser after, placeholder rows to year
   9999). The owner draws it as an inverted Y axis (0 at the top, drop increasing downward) with a P5 to P95 band, a bold P50
   line, a red dashed "5 m make good trigger", a "Today" line, and milestone bullets; OGIA draws three lines of negative metres.
4. Deep link is `#rn=<RN>` plus `cat`, `preset`, `fm`, `contours=0`, `near=lat,lng,km`, `chart=0`, `cmp`, `mga=1` (section 5).
   Selecting a bore pushes history; filter changes replace it; `hashchange` is applied live.
5. The live service was re-published in March 2026 (layer name now `bores_sm_export_20260317`, table `boreTS_20260317`,
   same URL path `bores_sm_export_20251110`). Every category count on the live service equals the November 2025 harvest, so
   harvest/bores.json is still exactly the published register. The owner's tool reads the vintage from the table name at
   runtime ("Data: March 2026").
6. Numbers worth reusing in copy: 744 bores carry a listed map category (317 "LAA bore" + 350 "Net IAA bore (previous UWIR)"
   + 77 "IAA bore UWIR 2025"), which is the story map's "a total of 744 water bores are predicted to be impact in the long-
   term. Of those, 77 are likely to be impacted within the next three years (2026 to 2028)". 31,556 are "Not predicted to be
   impacted" (the tool's "31,556 extra points" string). 1,351 bores are listed by `UWIR25_cat` (172 + 136 + 350 + 693), so
   607 bores are listed in UWIR 2025 while still drawn as "Not predicted" on the map; the tool flags these (section 3.1 caveats).

## 1. Layers and services

### 1.1 The WebScene both tools load

`WEBSCENE_ID: "bea5b50329774f138cbaa986da9648f7"` (WebScene version 1.39, authored in WebSceneViewer 2026.1.0, `viewingMode:
"global"`, gravity related heights in metres). Contents, in draw order:

| Layer (title in scene) | Type and service | Default visibility | Notes |
|---|---|---|---|
| Group "Basemap" | GroupLayer | on | |
| "NAT AUS DRAINAGE 1M" | FeatureLayer, OGIA_Basemap_WFL1/FeatureServer/3 | off | rivers, never turned on by the tools |
| "Highways" | FeatureLayer, OGIA_Basemap_WFL1/FeatureServer/2 | on | simple `LineSymbol3D` black `[0,0,0]`, size 1.5, bevel join, round cap |
| "Towns" | FeatureLayer, OGIA_Basemap_WFL1/FeatureServer/1 | on | `PointSymbol3D` Icon square black, size 4.5, outline black 75% transparent 0.75; label `$feature.name`, Arial bold 11, black with white halo 1, placement above right |
| "Surat cma" | FeatureLayer, OGIA_Basemap_WFL1/FeatureServer/0 | off in the scene; the owner's tool turns it on (`S.showCma = true`) | service symbology, polygon outline of the CMA |
| "boresearch_contours" | FeatureLayer, contours_friday3_WFL1/FeatureServer/0 | on | popups disabled in the scene (`disablePopup: true`); renderer replaced at runtime, see 1.3 |
| "boresearch_bores_20251110" | FeatureLayer, bores_sm_export_20251110/FeatureServer/0 | on | `screenSizePerspective: true`, `showLabels: false`; renderer kept, see 1.2 |

Basemap: `"Imagery"` (World_Imagery tiles). Ground: `WorldElevation3D/Terrain3D`, `navigationConstraint: stayAbove`,
surface colour white. Environment: sun lighting fixed at 2024-03-15 11:47 AEST (`displayUTCOffset: 10`), atmosphere and stars
on, weather sunny. Initial camera (Web Mercator metres): position x 17,032,146.8, y -3,708,728.1, z 338,829.8 (about 153.0 E,
31.6 S, 339 km up), heading 334.8, tilt 56.9: a view from the south east looking north north west across the whole CMA. One
slide "Slide 1": 149.8 E, 26.4 S, 876 km up, heading 0, tilt 0 (straight down), only the elevation layer listed as visible.
The scene also carries an unused table "Bores sm export.csv" (bores_iaa_laa/FeatureServer/2).

The owner's tool keeps the scene's camera as "Reset view" (`scene.initialViewProperties.viewpoint`). `SceneView` options:
`popupEnabled: false`, `qualityProfile: isPhone() ? "low" : "medium"`, UI components `["zoom", "navigation-toggle",
"compass", "attribution"]` (phones: attribution only). Two custom map buttons are added top left (bottom right on phones):
"Reset view" (house icon) and "Use my location". There is no Legend widget in the owner's tool (the Explore drawer is the
legend). OGIA's version adds the stock `Home`, an `Expand` holding a `Legend` (`respectLayerVisibility: true`), and a `Search`
widget with one source, the World geocoder, `countryCode: "AU"`, name "Australian Addresses", placeholder "Search Australian
Address", and sets `boresLayer.title = "Impacted bore categories"`, `contoursLayer.title = "Predicted Drawdown Contours"` for
that legend. The owner's tool renames them "Bore category (map)" and "Predicted impact areas".

### 1.2 Bores layer (the register)

Service: `https://services1.arcgis.com/HrMiNYsSqqPpLTDE/arcgis/rest/services/bores_sm_export_20251110/FeatureServer/0`
(item 60337be247b6405dad1646b7e5a609c3). Layer name on the live service `bores_sm_export_20260317`, 32,300 points,
`maxRecordCount 2000`, `displayField IAA_trigger_date`. 25 fields: `OBJECTID`, `RN` (double), `IAA` (double, m), `IAA_trigger_date`
(string, ISO date), `LAA` (double, m), `LAA_max_date` (string, ISO date), `GIS_LAT`, `GIS_LNG` (double), `RULE_`,
`Dominant_Formation`, `Secondary_Formations`, `Bore_purpose`, `Drilled_date` (string, d/mm/yyyy), `Bore_status`,
`UWIR25_impact_status`, `UWIR25_cat`, `UWIR_2021_category`, `Baseline_assessment_submitted`, `Bore_assessment_submitted`,
`MGA_status`, `Annual_review_2024_status`, `Aquifer_confidence`, `Aquifer_comment`, `IAA_status`, `LAA_status` (the last two are
null for every bore). No coded value domains on the service. The service's own default renderer (a simple 4 px circle
`[199,200,252]` with a 0.7 black outline) is never seen; the WebScene renderer below is what both tools display.

WebScene renderer (kept by both tools; "The owner's bore renderer is never replaced"): `uniqueValue` on `field1:
"UWIR_2021_category"`, `defaultLabel "Other"`, no default symbol, so any other value is not drawn. Every class is a
`PointSymbol3D` with one `Icon` layer, `primitive "circle"`, outline `[26,26,26]` at 75% transparency, 0.75 px,
`occludedVisibility: hidden`, `verticalOffset { screenLength: 20, maxWorldLength: 500000 }`, callout line black 0.75 px
(the icons float 20 px above the ground on a thin leader line, which is why bores read as pins in the 3D view).

| `UWIR_2021_category` value (= legend label) | Colour (WebScene) | Size (pt) | Count | Owner's label and blurb (Explore chip) | tone |
|---|---|---|---|---|---|
| "Not predicted to be impacted" | `[253,127,111]` `#FD7F6F` salmon | 3.75 | 31,556 | "Not predicted to be impacted" / "No impact of 5 m or more predicted" | green |
| "Net IAA bore (previous UWIR)" | `[126,176,213]` `#7EB0D5` blue | 7.5 | 350 | "IAA bore (previous UWIR)" / "Immediately affected in an earlier report and still listed" | red |
| "LAA bore" | `[178,224,97]` `#B2E061` green | 7.5 | 317 | "LAA bore" / "Long-term affected: impact of 5 m or more predicted at some time" | amber |
| "IAA bore UWIR 2025" | `[189,126,190]` `#BD7EBE` purple | 7.5 | 77 | "IAA bore (UWIR 2025)" / "Immediately affected: impact of 5 m or more predicted within 3 years" | red |

The owner's tool reads these colours from the renderer at runtime (`MapCtl.catColor`) and keeps the same hex values as
fallbacks in `CATS`. Slugs for the URL: `iaa25`, `net`, `laa`, `none`. Default on: `iaa25`, `net`, `laa` (744 bores);
"Not predicted" is off by default.

Runtime changes by the owner's tool: `popupTemplate = null`, `outFields = ["OBJECTID", "RN", "UWIR_2021_category", "UWIR25_cat",
"Dominant_Formation"]`, two tier filtering (section 2.3), and when "Not predicted" is on: `featureReduction = { type:
"selection" }` and `minScale = 1500000` with the toast "Zoom in to see individual bores while all bores are shown."
Selection highlight: the view's default highlight set to `color "#FFFFFF"`, `haloColor` = accent (`#0A6FD6` light,
`#3B9EFF` dark), `haloOpacity 0.9`, `fillOpacity 0.35`, plus a GraphicsLayer "Selection" (`listMode: "hide"`) holding a hollow
circle (`point-3d` icon, transparent fill, outline accent 2.5 px, size 20, `verticalOffset { screenLength: 20,
maxWorldLength: 5000, minWorldLength: 20 }`, callout line accent 1.5). Fly to on select: `scale 20000, tilt 60`, 1,200 ms,
`out-cubic` (both tools use scale 20,000 and tilt 60). OGIA's version highlights with a `simple-marker` circle 12 px
`[78,121,167,0.95]` with a 2 px white outline.

### 1.3 Impact area contours (IAA and LAA)

Service: `https://services1.arcgis.com/HrMiNYsSqqPpLTDE/arcgis/rest/services/contours_friday3_WFL1/FeatureServer/0`, layer name
`IAA_LAA_Diss_Merg_ready`, polylines (no Z), exactly 24 features: one dissolved multipart line per formation and category.
Fields: `Formation` (code), `Impact_category` ("IAA" or "LAA"), `Formation_code` (same code), `Formation_full`, `Shape__Length`.
Extent 148.48 to 151.75 E, 28.11 to 23.98 S. Not in the harvest folder (it is public and small if the story map wants it).

The scene's own renderer is `uniqueValue` on `Formation` with 1.5 px `LineSymbol3D` lines in the same pastel palette as the
bores (BAN `#FD7F6F`, CCK `#7EB0D5`, CLM `#B2E061`, HUT `#BD7EBE`, LJCM `#FFB55A`, LSBK `#FFEE65`, MRV `#BEB9DB`, PCP `#FDCCE5`,
TCM `#8BD3C7`, UJCM `#CBECC4`, no class for CA or USBK). Both tools throw it away and set, at runtime:
`type: "unique-value", valueExpression: "$feature.Formation_full + '|' + $feature.Impact_category"` with, per formation,
`{value: "<full>|IAA", symbol: simple-line, color, width "3px", style "solid"}` and `{value: "<full>|LAA", ... width "3.5px",
style "dash"}`. Legend text in the owner's drawer: "IAA: immediately affected area (solid)", "LAA: long-term affected area
(dashed)". The colours are identical in both tools:

| order | `Formation_code` | `Formation_full` (display name) | colour | IAA length | LAA length |
|---|---|---|---|---|---|
| 1 | CA | Cenozoic Alluvium | `#FFC90E` | 67 km | 125 km |
| 2 | MRV | Main Range Volcanics | `#B85117` | 14 km | 22 km |
| 3 | USBK | Upper Springbok Sandstone | `#E6B4D6` | 524 km | 1,099 km |
| 4 | LSBK | Lower Springbok Sandstone | `#D68ACF` | 1,059 km | 1,137 km |
| 5 | UJCM | Upper Juandah Coal Measures | `#777777` (chip swatch `#8C8C8C`) | 1,276 km | 1,176 km |
| 6 | LJCM | Lower Juandah Coal Measures | `#999999` (swatch `#A8A8A8`) | 1,237 km | 1,312 km |
| 7 | TCM | Taroom Coal Measures | `#AAAAAA` (swatch `#C4C4C4`) | 1,422 km | 1,471 km |
| 8 | HUT | Hutton Sandstone | `#8DD9D9` | 84 km | 292 km |
| 9 | PCP | Precipice Sandstone | `#00AEEF` | 221 km | 260 km |
| 10 | CLM | Clematis Sandstone | `#DD8129` | 63 km | 304 km |
| 11 | BAN | Bandanna Formation | `#465069` | 833 km | 1,040 km |
| 12 | CCK | Cattle Creek (shown as "Cattle Creek Formation") | `#E897B1` | 95 km | 208 km |

Filtering a formation sets `definitionExpression = "Formation_code = '<code>'"` (owner) or `"Formation_full = '<full>'"`
(OGIA), zooms to the union extent expanded 1.25 (owner) or 1.2 (OGIA), and flashes the layer view highlight twice (350 ms on,
250 ms off; OGIA: 4 toggles at 350 ms). The owner's "Show impact area contours" switch sets `contours.visible`.

### 1.4 Services queried outside the scene (owner's tool)

- Bores REST (`restQuery`, plain fetch POST with 15 s timeout and 3 tries, independent of the SDK so search works if the scene
  fails): by RN `where RN = n, outFields *, outSR 4326`; by OBJECTID; typeahead (`RN` range OR clauses, 8 rows, `orderByFields
  RN ASC`); nearby (point buffer `distance km*1.15` then haversine filter, `outFields` light list, 2,000 cap, toast "More than
  2,000 bores are within this radius; the list may be incomplete. Try a smaller radius."); group counts by
  `UWIR_2021_category`; preset counts; CSV rows (2,000 cap).
- Timeseries table: `.../FeatureServer/2`, `where RN = n, outFields Date,P5,P50,P95,Layer, orderByFields Date ASC`, cached per RN.
  `tsAvailability()` = distinct RN list (returns null if more than 2,000; today 743).
- Tenure at a point: `petroleum_replace_WFL1/FeatureServer/0`, `outFields Responsible_tenure_Holder,Tenure` (point intersect),
  shown as "Responsible tenure holder: Arrow Energy (PL 123); ..." or "outside the mapped CSG tenure". Holder codes to names:
  ARROW "Arrow Energy", ORIGIN "Origin Energy (APLNG)", SANTOS "Santos (GLNG)", QGC "QGC (Shell)", SENEX "Senex Energy", plus
  "ADZ Energy", "Denison Gas", "OGT", "AGL", "Bridgeport Energy", "Other tenure holder".
- Geocoder: World GeocodeServer, suggestions biased to `Point(150, -26.5)`, text suffixed ", Queensland", `countryCode AU`.
- Bore report: `https://resources.information.qld.gov.au/groundwater/reports/borereport?gw_pub_borecard&p_rn=<RN>`
  (link text "Bore report (PDF)"; OGIA: "View PDF"). OGIA site link `https://www.ogia.water.qld.gov.au/`.
- Vintage: `GET .../FeatureServer/2?f=json`, regex `(\d{4})(\d{2})(\d{2})$` on the table name, shown as "Data: March 2026".

## 2. Search and filter UI

### 2.1 Owner's tool: Find panel (left, 420 px; bottom sheet on phones)

Top bar: brand "OGIA Bore Search Tool", sub "Surat Cumulative Management Area · UWIR 2025 predictions", chip "Data: March 2026"
(title "Release of the OGIA bore assessment data shown here"), buttons "Explore" (title "Filters, legend and formation impact
areas"), "MGA reporting", "Help", theme toggle, staff toggle (title "Staff mode: raw fields, QA presets, compare").

Find panel (`h2 "Find a bore"`, retitled "RN 207803 · <badge>" once a bore is selected):
- "Bore registration number (RN)": numeric input, placeholder "e.g. 207803", button "Search", help "Numbers only. The RN is
  printed on your bore card or licence." Validation (`normaliseRN`): strips a leading "RN", spaces and commas, accepts 1 to 10
  digits, 10 <= n <= 1,300,000,000; error "Enter the registration number as digits only, for example 207803." Typeahead after
  3 to 9 digits (250 ms debounce): rows show RN, a mini badge (section 3.1 `shortBadge`) and "formation · abandoned".
  "Recent:" chips (last 8, localStorage, "Clear" with title "Nothing is sent to OGIA; this list is stored only in your browser").
- "Find bores near an address": placeholder "Town, road or property address", locate button "Use my location".
- Start card "Start here": "This tool shows whether OGIA's UWIR 2025 predicts that coal seam gas water extraction will lower the
  water level in a bore, by how much and roughly when. It covers registered bores in the Surat Cumulative Management Area
  only." Three big buttons: "I know my bore's registration number", "Find bores near an address", "Use my location".
  Collapsed "Where do I find my RN?": "The registration number (RN) is a 2 to 10 digit number printed on your bore card, water
  licence, driller's report or correspondence from OGIA or the gas company. If you cannot find it, use the address search
  above to list bores near your property."
- Not found card: "We could not find RN <n> in the Surat CMA bore list", "Check the number: it should be digits only, without
  letters or spaces.", "Your bore may be outside the Surat CMA. Open the statewide bore report for this RN.", "Your bore may be
  new or not yet registered. This tool uses OGIA's March 2026 data release. Contact OGIA if you believe your bore should be
  listed."
- Error banner: "Something went wrong talking to the OGIA data service." + message + "Retry".
- Nearby panel: "Bores near <label>" with "Close", radius segment "2 km" | "5 km" | "10 km" (default 5, widened to 15 when
  nothing is found), "within N km", summary "N bores within K km: 3 IAA, 12 LAA, 40 Not listed" (counts by short badge), rows
  "4.2 km NE · RN · badge · formation · purpose" (nearest 60, "Showing the nearest 60 of N."), hover on a row highlights the
  bore on the map. Empty: "No registered bores within 15 km of this point. Your bore may be outside the Surat CMA." or "No other
  registered bores within N km." Map shows a dashed accent ring (`simple-fill [10,111,214,0.06]`, outline accent 1.5 dash) and
  11 px hollow circles for the listed bores, then `goTo` the ring extent expanded 1.15 at tilt 0.

### 2.2 Owner's tool: Explore drawer (right, 340 px, closed by default, state remembered)

`h2 "Explore the map"`, count head "N of 32,300 bores shown on the map" (or "N bores match the preset", "Loading bore counts…").
- "Bore categories on the map": four toggle chips, each a colour dot, label, small blurb and live count (table in 1.2).
- Switch "All bores, including not predicted" with small print "31,556 extra points: slower on the 3D map" (turns `none` on and
  the heavy mode of 1.2).
- "Staff QA presets" (staff mode only, radio chips with counts; each is a server `where`):
  "Newly listed in UWIR 2025 (map category not updated)" `UWIR_2021_category = 'Not predicted to be impacted' AND UWIR25_cat IN
  ('IAA (UWIR 2025)','LAA (UWIR 2025)')`; "Carried forward from a previous UWIR, no impact now modelled" `UWIR25_cat LIKE
  '%Previous UWIR%' AND UWIR25_impact_status = 'No impact predicted'`; "No longer listed" `UWIR_2021_category <> 'Not predicted
  to be impacted' AND UWIR25_cat = 'Not listed'`; "Abandoned but listed" `Bore_status = 'Abandoned and destroyed' AND UWIR25_cat
  <> 'Not listed'`; "Make good agreement outstanding" `MGA_status IN ('In negotiations','Not commenced')`; "Impacts predicted
  before 2029" `UWIR25_impact_status = 'Impacts predicted (<2029)'`; "Listed with low aquifer confidence" `Aquifer_confidence =
  'Low' AND UWIR25_cat <> 'Not listed'`.
- "Predicted impact areas by formation": legend lines "IAA: immediately affected area (solid)", "LAA: long-term affected area
  (dashed)", then 12 radio chips (a coloured 3 px line swatch and the display name, table in 1.3) and "Show all formations".
- Switches "Show impact area contours" (default on) and "Show Surat CMA boundary" (default on).
- Staff: "Download filtered bores (CSV)" with help "Current map filter, up to 2,000 rows." (CSV adds "IAA_trigger_display" and
  "LAA_max_display" columns using the formatters in 3.1.)
- "Reset map filters".
Filters never hide the selected bore: the card shows a chip "Hidden by the current map filter" with a button "Show its
category" (toast "<label> bores are now shown on the map.").

### 2.3 Filter semantics (owner's tool)

Tier 1, server side `definitionExpression`: a preset's `where`, else `"1=1"` when all four categories (or `none`) are on, else
`"UWIR_2021_category <> 'Not predicted to be impacted'"`. Tier 2, client side `FeatureFilter` on the layer view:
`"UWIR_2021_category IN (...)"` of the selected values (`"1=0"` when none). Contours: `visible = showContours`,
`definitionExpression = "Formation_code = '<code>'"` or `"1=1"`. CMA: `visible = showCma`.

### 2.4 OGIA's published tool (three column dark layout)

Splash "Welcome to the Bore Search Tool": "Please enter RN in the search box if known, otherwise zoom to search for a bore.",
"Click on any bore to see information held by OGIA.", "Use the filter panel on the left to explore the predicted impact
areas.", button "Continue". Left panel: "Impacted bore categories" (one button per renderer class, built from the WebScene
renderer labels, sorted LAA, IAA 2025, IAA previous, Not predicted, plus "All Bores"; default active: "LAA bore" only, so the
published tool opens showing just the 317 LAA bores; selecting none falls back to "All Bores") and "Impact areas for
different formations" (12 buttons tinted with the formation colour at 50% alpha, plus "Reset formations"; one formation at a
time, `definitionExpression = "Formation_full = '<full>'"`). Right panel: "Search by Registration Number", placeholder "Enter
Registration Number", "Search" (alerts "RN must be a number", "No bore found for RN: <n>"), and "Selected Bore Attributes"
("Select a bore to see details."). Bottom: chart panel (collapsed to 0 px until "Chart available" is clicked), "Close".
Changing any filter clears the selection, the attribute panel and the chart.

## 3. Bore detail (popup or answer card)

### 3.1 Owner's answer card (`renderCard`), top to bottom

| Element | Label or text (verbatim) | Attribute | Formatting and wording rules |
|---|---|---|---|
| Eyebrow | "Registration number" | | |
| RN | e.g. "207803" | `RN` | `String(a.RN)`, 24 px, no thousands separator |
| Source aquifer | "Water comes from: " + formation (dotted underline glossary term "Dominant source formation") or "formation not recorded" | `Dominant_Formation` | 40 distinct values, e.g. "Main Range Volcanics" 8,669, "Condamine Alluvium" 3,872, "Upper Hutton Sandstone" 3,328 |
| Tenure line | "Responsible tenure holder: " then "checking…" then "Arrow Energy (PL 123)" or "outside the mapped CSG tenure" or "not available" | point in tenure polygon query | holder code mapped to company name (1.4) |
| Verdict badge | tone colour + icon + badge text, sub line "Listed as: <UWIR25_cat or not recorded>" + " (carried forward from an earlier report)" when the cat contains "Previous UWIR" + " · " + listed explainer | `UWIR25_impact_status`, `UWIR25_cat` | table below |
| Caveat chips | see list below | several | only when applicable |
| Filter chip | "Hidden by the current map filter" + "Show its category" | `UWIR_2021_category` vs filter | |
| Tile 1 | "Predicted drop within 3 years" / value / `fmtTrigger(IAA_trigger_date)` | `IAA`, `IAA_trigger_date` | hidden when IAA = 0 and the date is a sentinel |
| Tile 2 | "Largest predicted drop, long term" / value / `fmtMaxDate(LAA_max_date, LAA)` | `LAA`, `LAA_max_date` | hidden when LAA = 0 and the date is a sentinel |
| Tile (none) | "Predicted drop" / "No drop of 5 m or more predicted" / "at any time in the modelled period" | | shown when both tiles are hidden |
| Foot | "The make good trigger is 5 m for consolidated (rock) aquifers; some unconsolidated aquifers have a 2 m trigger not shown here." ("trigger" is a glossary term) | | |
| "What this means" | paragraph of sentences (rules below) + "This is OGIA's model prediction, not a determination of make good obligations. Contact OGIA to discuss." + "If you believe your bore is affected, or have questions about the assessment, contact OGIA or the gas company named in your correspondence." | | |
| Quote | "OGIA comment (2024 annual review)" + text | `Annual_review_2024_status` | only when present (5,669 bores); e.g. "Trigger threshold of 5m impacts is likely to be reached after 2040" |
| Chart row | "Checking for a prediction timeseries…" then either "No prediction timeseries is published for this bore. OGIA's assessment is based on the figures above." or the chart sentence (4.2) + button "Open chart" / "Chart open below" | table 2 | |
| "Your next steps" | steps list (below) + foot "OGIA's records may lag the company's. Contact OGIA if you believe a step has been completed." | | |
| "Bore details" (collapsed `<details>`) | "Bore purpose", "Bore status", "Drilled", "Aquifer confidence" (pill + collapsed "What this means" showing `Aquifer_comment`), "Also draws from" (pills or "None recorded"), "Map category" (colour swatch + value, + " (differs from the UWIR 2025 listing above)" when mismatched), "UWIR 2025 impact status" | `Bore_purpose`, `Bore_status`, `Drilled_date`, `Aquifer_confidence`, `Aquifer_comment`, `Secondary_Formations`, `UWIR_2021_category`, `UWIR25_impact_status` | "Not recorded" for nulls; `drilled()`: null, "1/01/1900" or "1/01/19x0" show "Not recorded", else "29 May 2024" |
| Staff only | "Aquifer assignment rule" (`RULE_`, 19 values e.g. "RULE_3a"), "Coordinates" (5 dp + "Copy"), "All fields (staff)" table, "Consistency checks (staff)" | | |
| Actions | "Bore report (PDF)", "Nearby bores", "Copy link", "Share" (if `navigator.share`), "Copy summary", "Print", "Compare" (staff), "Report on this bore" (tenure holder role), "Clear" | | |

Number formatting (`M.fmtM`): 0 -> "none predicted"; below 1 -> "less than 1 m"; else one decimal + " m" (29.25 -> "29.3 m");
tiles prefix "up to " when >= 1. Trigger date (`fmtTrigger`): sentinel "1990-01-01" or empty -> "No short-term (IAA) trigger
predicted"; unparseable -> "Trigger timing not available"; a 31 December date -> "5 m trigger predicted by the end of 2028";
else "5 m trigger predicted by 31 Mar 2026". Peak date (`fmtMaxDate`): sentinels "1995-01-31" or "1990-01-01" -> "timing not
available" if LAA > 0 else "no long-term impact predicted"; year <= 2070 -> "around Sep 2045"; <= 2100 -> "around 2087";
<= 2998 -> "well after 2100 (the model places the peak around 2249)"; >= 2999 -> "not reached within the modelled period:
still slowly increasing at the end of the model run". Data reality: 31,723 bores have the IAA sentinel; LAA_max_date is
"1995-01-31" for 11,200, "1990-01-01" for 2,316, "2999-12-31" for 2,078 and 2149 to 2399 year ends for about 6,300 more.

Verdict table (`TEXT.status`, keyed by `UWIR25_impact_status`; lines OGIA has not confirmed are marked REVIEW:OGIA in the
source and are flagged here with *):

| `UWIR25_impact_status` (count) | tone | badge | sentence |
|---|---|---|---|
| "Impacts predicted (<2029)" (460) | red | "Predicted to be affected within the next 3 years" | "OGIA's model predicts that CSG water extraction is likely to lower the water level in this bore by more than 5 metres before 2029." |
| "Located in an IAA" (28) * | red | "Located in an immediately affected area" | "This bore sits inside an immediately affected area for its source aquifer, so a drop of more than 5 metres is predicted within about 3 years." |
| "Short term DD 5+ predicted, outside IAA, and outside LAA" (2) * | red | "Short-term drop of more than 5 m predicted (assessed individually)" | "A short-term drop of more than 5 metres is predicted at this bore even though it sits outside the mapped affected areas, so it has been assessed individually." |
| "Impacts predicted (longterm)" (121) | amber | "Predicted to be affected in the longer term (after 2029)" | "OGIA's model predicts that CSG water extraction is likely to lower the water level in this bore by more than 5 metres, but only after 2029." |
| "Located in an LAA" (301) * | amber | "Located in a long-term affected area" | "This bore sits inside a long-term affected area for its source aquifer, so a drop of more than 5 metres is predicted at some point in the modelled period." |
| "CA bore with WCM intrusion" (6) * | amber | "Condamine Alluvium bore assessed individually" | "This Condamine Alluvium bore is listed because of predicted intrusion from the Walloon Coal Measures rather than the usual drawdown test." |
| "Bore under review" (3) | blue | "Assessment under review (provisional)" | "OGIA is currently reviewing the assessment for this bore. The figures shown are provisional." |
| "AD before impacts predicted" (203) * | grey | "Recorded as abandoned before predicted impacts" | "OGIA records this bore as abandoned and destroyed before the predicted impact would occur." |
| "Limited contribution" (3,261) * | grey | "Some drop predicted, CSG share assessed as limited: not listed" | "Some drop is predicted at this bore, but the share OGIA attributes to CSG extraction is assessed as limited, so it is not listed." |
| "No impact predicted" (27,915) | green | "Not predicted to be affected by CSG extraction" | "OGIA's model does not predict a CSG-related drop of 5 m or more in this bore at any time." |

Tone colours (light theme): red bg `#FEE4E2` fg `#B42318`; amber `#FEF7E0` / `#93370D`; blue `#EFF4FF` / `#175CD3`; grey
`#F2F4F7` / `#475467`; green `#DCFAE6` / `#067647`. Icons: red warn triangle, amber clock, blue info, grey minus, green check.

Listed explainers (`TEXT.listed`, by `UWIR25_cat`): "Not listed" (30,949) "Not on the UWIR 2025 list of affected bores.";
"IAA (UWIR 2025)" (172) "Listed in UWIR 2025 as immediately affected."; "LAA (UWIR 2025)" (136) "Listed in UWIR 2025 as
long-term affected."; "IAA (Previous UWIR) net" (350) "Listed as immediately affected in an earlier UWIR and carried
forward."; "LAA (Previous UWIR)" (693) "Listed as long-term affected in an earlier UWIR and carried forward."

Short badge (`shortBadge`, used in typeahead and nearby rows): "IAA" for "Impacts predicted (<2029)" or "Located in an IAA";
"LAA" for "Impacts predicted (longterm)" or "Located in an LAA"; "Not listed"; "Limited"; "Abandoned"; "Review"; else the cat
without its bracket.

Caveat chips (`caveats`): "Low confidence in the source aquifer" (warn, expands to `Aquifer_comment`; 2,827 bores) or "Medium
confidence in the source aquifer" (info; 4,342); "Bore status: Abandoned and destroyed" (warn, also "Abandoned but usable",
"Could not be found"); "Proposed bore (not yet drilled)" for status "PR" (251); "Status code LR" (6); "Water may also come
from: <Secondary_Formations list>" (7,055 bores); "Assessment under review: figures are provisional"; "Classification updated
in UWIR 2025; the map symbol shows the earlier category" (map category "Not predicted" but listed in UWIR25_cat, 607 bores);
"Carried forward from an earlier UWIR although the current model predicts no impact".

"What this means" sentence rules: the verdict sentence; if status "No impact predicted" and LAA > 0 it becomes "A small
long-term drop of <fmtM(LAA)> is predicted, below the 5 m trigger."; if LAA >= 5 add "The largest predicted drop is <fmtM(LAA)>,
<fmtMaxDate>."; if abandoned add 'OGIA records this bore as "<Bore_status>".'; if confidence is not High add "OGIA has low
confidence in which aquifer this bore draws from, so the prediction could change."; if mismatched add 'This bore was not
listed in the earlier assessment; it is newly classified as "<UWIR25_cat>" in UWIR 2025.'

"Your next steps": for unlisted bores one step "No steps are recorded for this bore at present." with "The assessment is
revised with each UWIR; check again after the next report." For listed bores four steps with a done dot: "Listed in a UWIR:
<UWIR25_cat>" ("The bore appears on the list of affected bores published in an Underground Water Impact Report."), "Baseline
assessment: Submitted | Not yet recorded" (`Baseline_assessment_submitted === "Yes"`, 3,804 bores; "A baseline assessment
records the bore's condition and yield before impacts occur."), "Bore assessment: Submitted | Not yet recorded"
(`Bore_assessment_submitted`, 321; "A bore assessment checks whether the bore's capacity to supply water has been, or will be,
impaired."), "Make good agreement: <MGA_status or Not yet recorded>" (done when it contains "Finalised"; values "Finalised
MGA" 328, "In negotiations" 89, "Not triggered" 63, "Not commenced" 59; "A make good agreement is an agreement between the
bore owner and the responsible tenure holder to restore the water supply.").

Other field values seen: `Bore_purpose` "Stock and domestic" 26,810, "Agriculture" 3,170, "not specified" 1,951, "Town water
supply" 283, "Industrial" 85, "P&G Ex." 1. `Bore_status` "Existing" 26,026, "Abandoned and destroyed" 4,795, "Abandoned but
usable" 945, "Could not be found" 275, "PR" 251, "LR" 6. `Aquifer_comment` is a paragraph on every bore, e.g. "This bore has
high quality construction information and the bore inlet intersects an area of high confidence in OGIA's geological model.
High confidence areas are those locations within 15 km of a geological model control point."

### 3.2 Glossary (`TEXT.glossary`, opened from dotted underline terms as a 280 px popover; also listed in the Help sheet)

- "UWIR": "Underground Water Impact Report": "OGIA's report that predicts, for the whole Surat Cumulative Management Area, how
  coal seam gas water extraction will change groundwater levels, and lists the bores predicted to be affected. UWIR 2025 is
  the current report."
- "IAA": "Immediately affected area": "The area where the water level in an aquifer is predicted to drop by more than the
  trigger threshold (5 m for rock aquifers) within about 3 years. Bores drawing from that aquifer inside the area are
  immediately affected bores."
- "LAA": "Long-term affected area": "The area where the water level in an aquifer is predicted to drop by more than the
  trigger threshold at any time in the modelled period. Bores inside it are long-term affected bores."
- "drawdown": "Drawdown (drop in water level)": "How far the water level in a bore is predicted to fall because of coal seam
  gas water extraction, measured in metres from what it would otherwise be."
- "trigger": "Trigger threshold": "The drop in water level that triggers make good obligations: 5 metres for consolidated
  (rock) aquifers and 2 metres for some unconsolidated aquifers. This tool shows the 5 m line only."
- "P50": "P5, P50 and P95": "OGIA runs its groundwater model many times with different plausible inputs. P50 is the middle
  (most likely) result, P95 is a larger drop that only 5 percent of runs exceed, and P5 is a smaller drop that 95 percent of
  runs exceed. Together they show how uncertain the prediction is."
- "make good": "Make good agreement": "An agreement between a bore owner and the responsible gas tenure holder to restore the
  bore's water supply, for example by deepening the bore, drilling a new one or supplying water another way."
- "baseline": "Baseline assessment": "An assessment of a bore's condition and yield carried out before impacts occur, so that
  later changes can be measured."
- "bore assessment": "Bore assessment": "An assessment carried out by the tenure holder of whether a bore's capacity to supply
  water has been, or is likely to be, impaired by CSG extraction."
- "formation": "Dominant source formation": "The geological formation (aquifer) that OGIA assesses as supplying most of the
  bore's water, based on the bore's depth, screens and OGIA's geological model."
- "confidence": "Aquifer confidence": "How confident OGIA is about which aquifer the bore draws from. Low confidence means
  construction details were incomplete and the aquifer was inferred from nearby bores."
- "CMA": "Surat Cumulative Management Area": "The region of southern Queensland where OGIA manages the cumulative groundwater
  impacts of coal seam gas and mining operations."

Help sheet extras: "Help and glossary"; steps "Type your bore's registration number (RN) and press Enter, or search an address to
list bores nearby, or click a bore on the map.", "Read the answer card: the coloured badge is OGIA's current classification,
the two tiles are the predicted drop within 3 years and in the long term.", "For listed bores the chart opens automatically.
The band is the range of model runs, the solid line the most likely path, the red dashed line the 5 m trigger.", "Use Explore
to change which bore categories and formation impact areas are drawn on the map. Filters never remove the bore you have
selected."; "Keyboard": "/" focus the RN search, "?" open help, "Esc" close popovers, panels and the chart; "About the data":
"Timeseries values are whole metres of predicted drawdown at monthly steps to 2025, quarterly to about 2070 and coarser after
that. Rows dated beyond the year 2999 are model placeholders and are not shown."

### 3.3 OGIA's published attribute panel (`displayAttributes`, "Selected Bore Attributes", `<label>: value`, "N/A" for null)

| Label (verbatim) | Attribute |
|---|---|
| "Registration number" | `RN` |
| "UWIR 2025 category" | `UWIR_2021_category` (note: the field is the map category, labelled as the 2025 category) |
| "Comment" | `Annual_review_2024_status` |
| "Baseline assessment submitted" | `Baseline_assessment_submitted` |
| "Bore assessment submitted" | `Bore_assessment_submitted` |
| "Status of make good agreement" | `MGA_status` |
| "Bore purpose" | `Bore_purpose` |
| "Drilled date" | `Drilled_date` |
| "Dominant source of water from" | `Dominant_Formation` |
| "Secondary source of water from" | `Secondary_Formations` |
| "Bore status" | `Bore_status` |
| "Bore Report:" "View PDF" | bore report URL |
| "Predicted impact timeseries:" "Checking…" then "Chart available for RN <n>" (button) or "None available" | table 2 existence |

It does not show IAA, LAA, the dates, confidence or `UWIR25_cat`. The WebScene's own popup (disabled in both tools) is a raw
field list titled `{IAA_trigger_date}` with every field under its database name, six decimals on numbers.

## 4. Predicted water level chart

### 4.1 Data

Table `.../bores_sm_export_20251110/FeatureServer/2` (`boreTS_20260317`): fields `Date` (esriFieldTypeDate), `Layer` (int, OGIA
groundwater model layer: values 1, 6 to 19 and 29 occur), `P5`, `P50`, `P95` (int, whole metres of drawdown, positive), `RN`
(int), `RN_INT`. 417,566 rows = 743 bores x 562 rows. Every bore has the same date list: 1995-01-31 then month ends to 2025,
quarter ends 2025 to about 2071, year ends through the 2070s, then 5 and 10 year steps to 2139, 50 year steps (2149-12-31,
2199-12-31, 2249-12-31, 2299-12-31), 100 year steps (2399-12-31 to 2999-12-31) and 1000 year steps (3999-12-31 to
9999-12-31). The `LAA_max_date` values in the register (2149, 2199, 2249, 2299, 2399 and 2999 year ends) are exactly these
sample dates: a peak dated 2999-12-31 means the drop is still rising at the last modelled step, which is what the owner's
wording "not reached within the modelled period: still slowly increasing at the end of the model run" says. Both tools drop
the 7 rows dated 3999 and later (owner: `t >= Date.UTC(3000, 0, 1)`; OGIA: `>= 3000-01-01`) and keep 555 rows per bore. Of
the 743 bores, 661 peak at 5 m or more (P50) and 13 below 1 m; the largest P50 anywhere is 434 m. Owner's rule for whether to
look: `UWIR_2021_category !== "Not predicted to be impacted"` or the RN is in the distinct RN set.

Worked example RN 207803 (Lower Springbok Sandstone, "IAA bore UWIR 2025", IAA 29.25 m with trigger 2026-03-31, LAA 63.05 m
with max date 2045-09-30, Layer 10): P95 first reaches 5 m 2017-08-31, P50 2018-05-31, P5 2019-05-31; P50 peaks at 63 m on
2044-12-31 (P5 55, P95 70); step hold values (P5, P50, P95) at 2025 (8, 10, 11), 2030 (26, 32, 39), 2050 (50, 57, 64),
2075 (30, 35, 41), 2100 (21, 25, 31).

### 4.2 Owner's chart (amCharts 5, bottom drawer 320 px, opens automatically for listed bores)

Header: "Predicted drop in water level · RN 207803"; legend "Range of model runs (P5 to P95)" (band swatch), "Most likely (P50)"
(line), "5 m make good trigger" (red dashed); range segment "Next 25 years" | "To 2100" (default) | "Full horizon" (staff);
buttons "Table", "CSV", "PNG", close. Caption under the side tiles: "Band = 5th to 95th percentile of OGIA model runs; values are
whole metres; model steps are monthly to 2025, quarterly to about 2070, coarser after."

- X axis: `DateAxis`, base interval 1 day, `min 2000-01-01`, `max 2100-01-01` (staff "Full horizon": 3000-01-01), grid at
  1, 2, 5, 10, 20, 50, 100, 200 years, labels "MMM yyyy", 12 px. "Next 25 years" zooms to today minus 2 years to today plus 25.
- Y axis: `ValueAxis` `inversed: true`, `min 0`, `max = max(6, ceil(1.1 x largest P95))`, `strictMinMax`, title "Predicted drop
  in water level (m)" (rotated), number format "#" (integers). So 0 sits at the top and the line falls as drawdown grows.
- Series, in draw order: band `LineSeries valueYField p95, openValueYField p5`, fill accent at opacity 0.18, no stroke; edge
  lines "Smaller drop (P5)" and "Larger drop (P95)" accent 1 px dashed [4,3] at opacity 0.6; "Most likely (P50)" foreground
  colour (`--fg-0`, `#0F172A` light, `#E6EBF0` dark) 2.5 px with the only tooltip: "[bold]{valueX.formatDate()}[/]\nLarger drop
  (P95): {p95} m\nMost likely (P50): {valueY} m\nSmaller drop (P5): {p5} m" plus "\nAbove the 5 m make good trigger" when P50
  >= 5; staff compare series "RN <n> (P50)" in `#0A6FD6`, `#B54708`, `#0F766E` (up to 3).
- Annotations: horizontal axis range at 5 m, `--danger` (`#DC2626`) dashed [6,4] 1.5 px, label "5 m make good trigger" inside
  top left; shaded past 1990 to today (`--fg-1` at 0.06); vertical "Today" line dashed [2,3] with a rotated label; staff only:
  dashed verticals "IAA trigger date" and "LAA max date" at the listed dates; milestone bullets (5 px circle, bg fill, 2 px
  fg stroke) with labels "Crosses 5 m" at the first P50 >= 5 and "Largest drop <N> m" at the last peak sample.
- Cursor: `XYCursor behavior zoomX`, snaps to the P50 series, horizontal line hidden, vertical dashed [3,3]. Wheel zooms X,
  pinch zoom X, pan X. Reduced motion disables the appear animation.
- Side panel (250 px): the chart sentence (below), tiles "Crosses 5 m trigger (P50)" (value e.g. "in May 2018" or "not within
  the modelled period", sub "Larger-drop runs: ...; smaller-drop runs: ..."), "Largest drop (P50)" ("63 m", sub "around Dec
  2044 (range 55 to 70 m)"), "Back below 5 m (P50)" ("not within the modelled period" / interval text / "not applicable", sub
  "still above the trigger at the end of the model run"), staff "Step-hold values (P50)"; collapsed "Key dates table" with
  columns "At", "P5", "P50", "P95" and rows "Today", 2030, 2040, 2050, 2075, 2100 (step hold: last sample at or before the
  date).
- "Table" swaps the plot for "Predicted drop in metres, one row per year (last model step in that year)" with Year, P5, P50,
  P95. "CSV" writes `RN_<n>_drawdown.csv` with a two line "#" header; "PNG" exports at 900 x 320 minimum. Print mode embeds the
  PNG and a footer "Generated <date> from OGIA UWIR 2025 data (March 2026). <disclaimer> <url>".

Chart sentence (`M.chartSentence`, also the card's chart row): if P50 crosses 5 m: "OGIA's middle estimate crosses the 5 m
trigger <in May 2018>" + " (possibly as early as <Aug 2017>" + ", or as late as <May 2019>)" or "; the smaller-drop runs never
reach it)" + ", reaching its largest drop of about <63> m <around Dec 2044>" + ", then slowly recovering." or "."; else if P95
crosses: "The middle estimate stays below the 5 m trigger, but the larger-drop runs (P95) reach it <text>."; else if max P50 >=
1: "A small drop of up to about <N> m is predicted (up to <M> m in the larger-drop runs), below the 5 m trigger."; else if max
P95 >= 1: "The middle estimate predicts little or no drop at this bore; the larger-drop runs reach up to about <M> m, below the
5 m trigger."; else "The current model predicts little or no drop at this bore."; carried forward bores add " It was listed
in an earlier report." Interval wording: samples a month apart "in Mon YYYY"; a quarter "between Mon YYYY and Mon YYYY"; a
year "during YYYY"; longer "between YYYY and YYYY"; a peak held across years "between YYYY and YYYY"; a peak at the last
sample "and still increasing at the end of the model run".

### 4.3 OGIA's published chart

Dark amCharts, fills the 350 px bottom row of the grid. Values are negated (`-Math.abs`), Y axis not inverted, title "Predicted
impact (m)", X axis max 2100-01-01 with grid at 1, 5, 10, 20, 50 years and a horizontal scrollbar. Three lines: "P5"
`#4E79A7` dashed [8,6] 2 px, "P50" `#E0E0E0` 4 px, "P95" `#F28E2B` dashed [8,6] 2 px; legend on the right, vertical, order
P95, P50, P5. No trigger line, no band, no annotations. Clicking the plot opens a fixed popup "RN <n>, <yyyy-mm-dd>" with
three rows (swatch + "P95" / "P50" / "P5" and the value to 2 decimals), nearest sample by date; clicking outside hides it.

## 5. Deep link behaviour (`#rn=`)

Hash parameters (`URLSearchParams` on `location.hash`), built by `Url.build()` and only written when they differ from defaults:

| key | meaning | example |
|---|---|---|
| `rn` | selected bore; `normaliseRN` applied (strips "RN", 10 <= n <= 1.3e9) | `#rn=207803` |
| `cat` | sorted comma list of category slugs when not the default `iaa25,laa,net` | `cat=iaa25,laa,net,none` |
| `preset` | staff preset slug | `preset=mga` |
| `fm` | formation code of the contour filter | `fm=LSBK` |
| `contours` | `0` when contours are hidden | `contours=0` |
| `near` | `lat,lng,km` of a nearby search (5 dp; km must be 2, 5, 10 or 15 else 5) | `near=-27.10640,150.76972,5` |
| `chart` | `0` when a listed bore's chart is closed (so a shared link can open quietly) | `chart=0` |
| `cmp` | staff compare RNs | `cmp=207803,24478` |
| `mga` | `1` opens the MGA reporting sheet (also checked at boot with a 300 ms delay) | `mga=1` |

Rules: selecting a bore (search, suggest, recent, nearby, map click, API) does `history.pushState`; filter, chart and nearby
changes `replaceState`; a selection that came from the hash itself does not push. `hashchange` re-applies the state live, so
back and forward work and so does editing the URL; clearing `rn` from the hash clears the selection. On boot `Url.apply(true)`
runs before the scene has loaded: the card and chart render from the REST service, and the map catches up when ready
(`showSelection`, `showNearby`, `flashFormation`). "Copy link" copies `location.href`; "Share" uses `navigator.share` with title
"OGIA Bore Search: RN <n>". OGIA's published tool has no URL state at all. `window.__boreTool` exposes `select(rn)`, `clear()`,
`setFilters({...})`, `state()`, the layers, chart and URL objects for tests.

## 6. Layout and interaction patterns worth copying for a museum style screen

- Everything is hidden until needed. On load you see the map, the top bar and the "Start here" card with three tasks; the
  Explore drawer is closed (its open state is remembered), the chart drawer is off screen (`translateY(100% + 24px)`), the
  nearby panel, caveat chips, tiles, "Hidden by the current map filter", recent chips, staff items, glossary popovers, the
  help and MGA sheets are all absent until a condition makes them relevant. Collapsed `<details>` carry the second tier:
  "Where do I find my RN?", "Bore details", "Key dates table", "What this means" under a caveat, "All fields (staff)".
- The answer comes first, data second: a colour coded verdict in one sentence, then two large numbers (26 px) with a one
  line qualifier each, then a plain paragraph, then the compliance checklist, then the raw fields. Glossary words are dotted
  underline buttons that open a 280 px popover, so jargon is explained in place without leaving the card.
- The map responds to the panel: `view.padding` keeps the selected bore clear of the left panel (`panel-w + 24` px) and the top
  bar; the selection flies to scale 20,000 at tilt 60 in 1.2 s with `out-cubic` easing; `prefers-reduced-motion` turns
  animation off everywhere (fly, flash, chart appear, shimmer). The selected bore is both highlighted (white with accent halo)
  and marked with a hollow accent ring on a 20 px leader so it stays visible above its neighbours.
- Phones: the find panel becomes a draggable bottom sheet with three states (`peek` 150 px, `half` 55vh, `full` 92vh) and a
  grab handle; the chart moves inside the sheet; the Explore drawer becomes a bottom sheet; the top bar shrinks to icons.
- Quiet feedback: a 2 px progress bar under the top bar while anything is busy, a "Loading 3D map…" pill, skeleton shimmer
  while a card loads, toasts capped at three (ok, warn, err tones, pause on hover), an aria live region announcing "Bore 207803
  found: <badge>". Search works even if the 3D scene fails ("The 3D map could not be loaded. Search still works without it.").
- Filters never remove the current selection and say so; counts are live ("744 of 32,300 bores shown on the map"); the heavy
  option (all 31,556 unlisted bores) is a deliberate switch with a cost warning and a scale dependent hint.
- Two audiences, one page: a staff toggle reveals QA presets, raw fields, consistency checks, compare up to 3 bores and
  exports, all hidden from landholders by default. Light and dark themes swap the esri CSS as well as the tokens.
- Keyboard: "/" focuses search, "?" opens help, Esc unwinds one layer at a time (popover, suggestions, help, drawer, chart).
- OGIA's version adds a one time splash with three instructions and "Continue", a good pattern for a kiosk attract state.

## 7. What to carry into the story map (maps to spec D5 and D6)

- Register bore popup (D5 "as now plus drilled year, plus the depth note"): follow the owner's card order and labels:
  "Registration number" RN; "Water comes from: <Dominant_Formation>" (and its geological model layer name); verdict badge from
  `UWIR25_impact_status` with the sentence table in 3.1 (prefer the six lines OGIA confirmed; the starred ones are the owner's
  inferences); "Listed as: <UWIR25_cat>"; tiles "Predicted drop within 3 years" (IAA, `fmtM`, trigger wording) and "Largest
  predicted drop, long term" (LAA, `fmtMaxDate`); "Bore purpose", "Bore status", "Drilled" (`drilled()` sentinel rule),
  "Aquifer confidence" with the `Aquifer_comment` expander, "Also draws from", "Map category" with its swatch, "Make good
  agreement: <MGA_status>"; then the spec's depth note ("drawn to the aquifer it draws from, as the model places it"); links
  "Bore report (PDF)" and the water data explorer. Keep the disclaimer sentence.
- Category colours: the published palette is `#BD7EBE` IAA 2025, `#7EB0D5` IAA previous, `#B2E061` LAA, `#FD7F6F` not
  predicted (sizes 7.5 vs 3.75 pt: listed bores twice the size of unlisted ones). The overlay code's existing CAT_COLORS should
  be compared against these so the story map's legend matches OGIA's tools.
- Default visibility: both tools open with listed bores only (owner: the 744 across three categories; OGIA: LAA only), and
  "all bores" is an explicit, heavier choice. This matches D6 "Bore register [affected only | all bores]".
- Drawdown timeseries chart for a register bore: reuse the owner's design (inverted axis, P5 to P95 band, bold P50, red dashed
  5 m trigger, "Today", milestone labels, "Key dates" at 2030 / 2050 / 2100) from the packed borets data; the sentence
  generator in 4.2 gives a ready made one line summary for the popup. Copy rule: the story map must not use dashes, so write
  "Long term affected area" or keep OGIA's hyphenated terms only inside quoted labels.
- Optional small layer: the 24 IAA and LAA contour lines (section 1.3, solid IAA 3 px and dashed LAA 3.5 px, one colour per
  formation) are public and tiny; they are the clearest way to show "where the drop is predicted" on the surface mode without
  drawing 32,300 points. Not in the harvest yet.
- Deep link: `#rn=<RN>` is the only link format the owner's audience knows; the story map's URL state should accept `rn=` and
  select plus fly to that register bore (and keep its own `yr`, `sf`, `wr` keys alongside).
