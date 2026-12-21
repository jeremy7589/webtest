# QA round 1 (Stage E1): issues, missing rows, metrics

Build: HEAD e2c5d6f on claude/zealous-shannon-m1h8c2; app at http://127.0.0.1:8787/surat3d/ served from the committed surat3d/. Headless Chromium (SwiftShader software renderer) through Playwright, desktop 1600x1000 and mobile 390x844, device scale factor 1. Script: geo3d/scripts/qa_parity.cjs (committed as cb408e6 and pushed); outputs in scratch:qa/parity-round1/ (log.txt, matrix.json, metrics.json, errors.json, screenshots NN_*.png). A follow-up probe (probe/probe.cjs, probe/blob.cjs, scratch only) re-checked the help dialog, the N and I keys, the status pill without a patch, the HUD and a mouse-drawn polygon; its log and screenshots are in probe/. The matrix with evidence per row is matrix.md next to this file.

Judgement bar: nothing missing versus the three reference apps, museum simplicity, no dashes in copy, no overlaps or overflow, plausible numbers, zero console and page errors, mobile usable.

D17 exclusions, stated: Bore tool MGA reporting sheet, "Report on this bore", staff sign in and theme toggle (presets, exports and compare are kept under Advanced); LiDAR "Sink surfaces into the scene ground", the basemap gallery (the app's Relief, Topographic, None stand in) and the May 2024 capture tiles (not published); nothing excluded for the water explorer. Matrix rows L9, B19 and B20 are graded excluded on that basis.

## Console and page errors

Zero. Desktop walk: 0 console errors, 0 page errors, 0 failed requests other than the ArcGIS and qld.gov hosts that are unreachable from this container. Mobile: 0 and 0. Probe: 0 and 0. The script's own "DONE WITH 7 ERRORS" line counts layout scan hits (issue 13 and the mobile false positive in the notes), not browser errors; errors.json holds the empty lists.

## Issues

Severity: blocker = a feature does not work; important = wrong, misleading or a visible parity gap; minor = cosmetic or a detail.

1. important, Explore and every mobile screen on a fresh load: a dark rounded blob about 20 px wide is drawn by the WebGL canvas at the top left corner (x 25, y 20), over the "S" of the logo. document.elementFromPoint there returns the canvas, so it is something rendered in screen space, not an HTML element. It shows on the deep link load (79_bores_deep_link_rn_48954.png), on all seven mobile screens (80 to 86) and on the probe loads (probe/02, 03, 04, probe/blob_1600.png, probe/blob_390.png); it is absent from the desktop screens reached through the story (13 to 78). Evidence: 79_bores_deep_link_rn_48954.png, 80_mobile_story_ch01.png, probe/blob_390.png.
2. important, LiDAR QA/QC note card: the capture name is run through a thousands separator, so the card reads "LiDAR (May to June 2,023) · elevation step" and "within the May to June 2,023 LiDAR dataset" (the dataset field is formatted as a number where it holds a year). Evidence: 36_lidar_qaqc_cells_card.png.
3. important, bore answer card verdict for LAA bores: RN 48954 carries the eyebrow "affected long term (earlier UWIR)" and the chip "Listed as: LAA (Previous UWIR)", yet the verdict box heading says "Predicted to be affected within the next 3 years" and the narrative "lower the water level in this bore by more than 5 metres before 2029". The heading appears to come from the modelled drop (24.7 m within 3 years) rather than the listing; a bore owner reads two different verdicts on one card. Check the reference tool's verdict rule before changing it. Evidence: 79_bores_deep_link_rn_48954.png.
4. important, memory: the JS heap reads 790 MB used (791.8 MB total) at the end of the desktop walk (1 km detail, bore series, two patches, four LiDAR heat maps, two water heat maps, columns on). No failure was observed, but the number matters for phones; the mobile walk itself ran clean. Evidence: metrics.json (heapAfterReload), log.txt.
5. minor, help dialog: it opens scrolled to its end (scrollTop 1562 on #help, focus lands on the Close button), so the first thing seen is the end of the glossary and the data note, not the steps; the footer line "lod1k · 2,054,814 cells · 8,422,748 triangles" is renderer statistics in a public help sheet; and in the probe the Escape key did not close the dialog while the "?" key, the Close button and the backdrop click do. Evidence: probe/01_help_dialog_button.png, probe/probe.log.
6. minor, mobile tab strip: at 390 px the tabs row clips the last tab to "Pro" and the collapse chevron sits over it. Evidence: 82_mobile_data_tab_heat.png, 85_mobile_lidar_tab.png.
7. minor, labels over the chrome: well name and RN labels draw over the left panel (MEENAWARRA labels across the LiDAR tab text) and, on mobile, over the header buttons (SEAN labels across the Story and Explore switch). The .labels layer has z-index 1 but it still paints above the panel. Separately, at the 22 km label threshold a dense field (Condabri North, Dalby RNs) shows hundreds of overlapping labels. Evidence: 13_lidar_compare_ghost50.png, 22_lidar_exaggeration_5.png, 45_water_labels_miles_20km.png, 47_water_labels_wu_dalby_20km.png, 83_mobile_bore_card.png, 85_mobile_lidar_tab.png.
8. minor, L5 parity: the drape opacity slider minimum is 20 %; the reference slider runs 10 to 100. Evidence: 16_lidar_drape_hillshade_40pct.png (slider), log.txt (min attribute).
9. minor, L17 parity: a reversed latitude longitude pair is refused with the toast "Those coordinates are outside Australia. Use WGS84 decimal degrees, latitude then longitude." where the reference swaps the pair and flies. Evidence: log.txt (goto step), 35_lidar_goto_mga.png for the MGA path that works.
10. minor, area statistics: the contributing formation list shows "Unknown 0.0%" as a row (48, 50); a polygon finished with a double click reports "5 corners" for four clicks (probe/04) while the LiDAR area tool reports "3 corners" for three clicks (33), so the two tools count the closing click differently. Evidence: 48_water_area_stats_csg_panel.png, probe/04_polygon_by_mouse.png, 33_lidar_measure_area.png.
11. minor, nearby bores summary: the category order changes between queries ("4 IAA, 55 Not listed, 1 LAA, 3 Limited, 2 Abandoned" at Cecil Plains, "4 IAA, 2 Limited, 45 Not listed, 1 LAA, 2 Abandoned" at your location) and formation names in the rows are cut with an ellipsis ("Lower Springbok Sandston..."). Evidence: 68_bores_nearby_cecil_plains_5km.png, 70_bores_nearby_my_location.png.
12. minor, story counter: chapter 1 shows "2 / 14" because the cover counts as the first step, so the kicker "CHAPTER 1" sits next to "2 / 14". Evidence: 80_mobile_story_ch01.png, probe/probe.log.
13. minor, HUD layout scan: in story chapters 6, 7, 8, 10, 11 and 13 the .hud element's scrollWidth exceeded its clientWidth by 10 to 12 px (455 > 443, 318 > 306, 326 > 314, 282 > 271, 278 > 266, 338 > 328); nothing is visibly clipped in those screenshots. In 30_lidar_heat_place_go.png the exaggeration badge is not visible beside a long scale bar at a 2.8 km view with the Point card open; the probe could not reproduce it (badge visible at 2.8, 9.9, 60 and 300 km). Evidence: log.txt, 30_lidar_heat_place_go.png, probe/03_hud_at_2_8km.png.
14. minor, hover chip persistence: the LiDAR readout chip from chapter 11 stayed on screen through chapter 13 and the round trip into Explore, and the "AVON DOWNS 136" chip stayed through the whole bore walk, because the pointer never moved. A reader who leaves the mouse still sees a stale readout over other content after a chapter change, a camera flight or hiding the layer. Evidence: 10_story_ch13.png, 11, 12, 54_bores_card_start_here_where.png to 77.
15. minor, bore card 207803 dates: the trigger date is given three ways on one card, tile "5 m trigger predicted by March 2026", narrative "more than 5 metres before 2029", chart tile "Crosses 5 m trigger (P50) in May 2018". Probably register versus model series; a reconciling line would help. Evidence: 58_bores_answer_card_207803.png.
16. minor, far zoom patch labels: the A and B labels overlap each other and the Cecil Plains town label at 165 km. Evidence: 16_lidar_drape_hillshade_40pct.png, 17_lidar_drape_change.png.
17. minor, chart annotations: "±0.05 m display threshold" overlaps the change line at the right end of the elevation change chart (25); "Largest drop 63 m" crosses the band on the drawdown chart (58). Evidence: 25_lidar_transect_change_chart.png, 58_bores_answer_card_207803.png.
18. minor, plausibility checks for E2: the preset "No longer listed" counts 0 (74); the "Full horizon" range runs the x axis to the year 3000 (61); the heat map "Net change" metric label uses the minus sign U+2212, not a dash, so the copy rule holds. Evidence: 74_bores_presets_mga.png, 61_bores_chart_full_horizon.png, probe/probe.log.

No dashes (en or em) were found in the visible copy of any screen the script scanned, including the help sheet.

## Missing or partial matrix rows

- L5 Opacity slider 10 to 100 %: partial (minimum 20).
- L17 Go to coordinates swaps a reversed pair: partial (refuses with a hint instead of swapping).
- B18 Reset view and Use my location map buttons: partial (Use my location works; there is no Reset view button; camera presets and the mode switch stand in).
- L9, B19, B20: excluded by D17, not missing.
- No row is a cross.

## Metrics

All times from the SwiftShader software renderer in a container; frame time is not representative of a GPU.

- Load time: first load, loader done 7,571 ms; 1 km detail plus bore series ready 26,104 ms. Reload with #rn=48954: loader 6,818 ms, full detail 15,469 ms. Mobile loader 4,078 ms.
- Heat map build times. LiDAR heat over the 4 km patch area: net change 51,509 ms (19,881 cells at 28.6 m, six places), rate of change 1,631 ms, two captures 1,768 ms, change in slope 1,789 ms (19,877 cells, five places); heat bundle 140,912 bytes, values CSV 19,879 lines. Water heat maps (worker time, end to end in brackets): CSG 2.5 km 60 ms (4,813 ms; 161,598 cells, 11,237 wells), water use 2.5 km 131 ms (9,587 ms; 1,070,777 cells, 33,642 bores), mobile CSG 24 ms (40,821 cells).
- Patch build time: A Jul 2025 and B May 2026 at 4 km and 8 m cells, 28,194 ms wall in total (A tiles 10,280 ms plus build 395 ms; B tiles 6,647 ms plus build 400 ms; 251,001 valid nodes each). Style rebuilds, build time (wall in brackets): multi-directional 663 ms (2,582), tinted 395 ms (2,170), contours 1,291 ms (2,336; 14 lines at 2 m), slope 1,042 ms (2,036). Transect of 1,463 m, 700 points, ten captures sampled in 1,877 ms.
- Hover pick time over 50 positions: mean 0.85 ms, median 0.8 ms, p90 1.1 ms, max 3 ms (hits: none 36, point or polygon 8, LiDAR 6).
- Frame time with CSG columns (11,798 wells, 3D depth on), the solid model and the drape on at 1600x1000: median 3,230 ms per frame (min 3,181, max 3,288) over 11 rendered frames under SwiftShader.
- JS heap: 790 MB used, 791.8 MB total at the end of the desktop walk (performance.memory with precise memory info).

## Notes on the run

- Script check artefacts, not app defects: several row checks compared textContent without the spaces between elements ("Wells1,583"), expected mixed case where CSS uppercases the legend, matched [data-range] on the chart svg, pressed "?" and "n" while an input still had focus (so the help did not open in 40_help_dialog.png and 67_help_glossary.png, and the RN field reads "207803?" from shot 67 onward), and read the URL hash 500 ms after a click, before the 400 ms debounce had written it. The probe re-ran those paths with the focus cleared; the matrix grades use the probe results.
- The mobile scan hit "#panel .tabpane.active outside the viewport" came from measuring the pane after collapsing the panel (86_mobile_drape_collapsed.png); false positive.
- The polygon in the main run fell back to areaStats.setPolygon because two corners landed on the panel; the probe drew one with mouse clicks (probe/04).
- The QA/QC card was opened through app._openQaqc, the function the canvas click handler calls for a qaqc hit (src/main.js line 770), not by a mouse click on a cell.
- Under the software renderer the chapter 11 flight and patch generation take tens of seconds; waits are condition based, so the timings above include tile fetches from the OGIA services.
- Stale files from an earlier phase sit in the folder (desk-lidar.png, desk-rn.png, mob-lidar.png, mob-rn.png, narrow-960.png, layout_probe.*); they were not used.
