# E4 parity review, bores and water, round 1 (build e2c5d6f, read only)

Reference apps: the owner's Bore Search Tool (bore_search_tool/index.html) and OGIA's Combined Water Data Explorer (waterusecsg.html). Driver: scratch:qa/parity-round1/e4/review_bw.cjs (logs search.log, cards.log, water.log, story.log, mobile.log in that folder). D17 exclusions and the issues already in progress.md are not repeated; the 31 December one year late decode is known from the code review.

## Findings

### F1 · minor · geo3d/src/ui/boreSearch.js (fmtTrigger, fmtMaxDate; optionally scripts/pack_overlays.py)
Problem: the card tiles read "5 m trigger predicted by March 2026" and "around September 2045" (RN 207803). The owner's formatters (index.html lines 785 to 802, MONTHS = Jan..Dec) read "5 m trigger predicted by 31 Mar 2026" and "around Sep 2045"; the chart tiles and sentence in the same card already use the short months ("in May 2018", "Aug 2017"), so the card is inconsistent with itself and with the owner's wording. The day is lost because the pack stores year x 12 + month.
Fix: use the three letter MONTHS in both formatters; for the trigger write "by the end of Mar 2026" (the published trigger dates are quarter ends) or pack the day (uint8) and print "by 31 Mar 2026" as the owner does.
Evidence: search.log lines 65 to 70 and 110 to 112 (card text), owner's source lines 785, 793, 799.

### F2 · minor · geo3d/src/ui/boreCard.js (applyUrl / stateForUrl)
Problem: the owner's deep link key `chart=0` ("a listed bore's chart is closed, so a shared link can open quietly", boresearch.md section 5) is ignored: loading #rn=207803&chart=0 opens the chart (chart.open true). Links copied from the owner's tool carry this key.
Fix: read `chart=0` on load (open the card with the chart closed) and write it while a bore with a timeseries has its chart closed by hand, as the owner's Url.build() does.
Evidence: search.log line 749 ("chart open with chart=0: true").

### F3 · minor · geo3d/src/main.js (the #rn= boot path)
Problem: a bare #rn=48954 link opens the card but leaves the panel on the Layers tab; the Find a bore card (RN field, recent chips, nearby) is on the Data tab, so a visitor who arrives through a shared link does not see how to look up another bore. In the owner's tool the card and the RN field share one panel.
Fix: when the URL carries rn= and no tab of its own, open the Data tab (the chapter profile logic already knows how).
Evidence: search.log line 746 ("tab: Layers | panel open: true").

### F4 · important · geo3d/src/scene/heatmap.js or overlays.js (heat compose) and dataPanel.js (mode control)
Reference: the explorer draws its cyan ramp (transparent, #e0f7fa .. #29b6f6) over dark satellite imagery, so even the pale low density stops read. Ours: from the Explore cover (model solid, surface coloured by formation) the mode control turns the heat map on over the saturated yellow, orange and pink outcrop fill, where the ramp is reduced to faint whitish haze near Miles, Chinchilla and Dalby; the same on a phone. With the model off (chapters 7 and 8, their Explore handoffs) the glow reads well over the muted relief, so the Explore default state is the broken case.
Fix: while a heat map is on, darken or desaturate the fill beneath the glow (a dark multiply underlay where density > 0, or dim the formation fill to the relief look as the chapter does), or switch Model to off with a toast when the mode control is used with the model solid.
Evidence: bores_water/e4_csg_heat_overview.png (Explore, model solid: glow barely visible) against qa/water/10_ch7_story.png and bores_water/e4_ch7_explore_heat.png (model off: glow clear); bores_water/e4_mobile_heat.png.

### F5 · important · geo3d/src/scene/nearLabels.js
Reference: the explorer's esri labeler shows well names within 9 km below 1:90,000 and drops labels that collide, so every label it draws is readable. Ours: all 222 labels are drawn at 22 km over Miles (cap 250, nearest first) and in the Condabri North field they overprint into an unreadable block; the pill still says "Well name labels visible".
Fix: deconflict per rebuild (project each candidate, skip it when its box overlaps a label already placed, nearest first) or lower the cap with screen density; the same for "RN: n" labels (245 drawn at Chinchilla).
Evidence: bores_water/e4_csg_labels_miles_20km.png; extra.log ("n":222 at 22.0 km).

### F6 · minor · geo3d/src/main.js (hashchange handler)
Reference: "clearing rn from the hash clears the selection" (boresearch.md section 5). Ours: editing the hash to another RN opens that bore and back/forward work, but removing rn= from the hash leaves the card open.
Fix: on hashchange without rn while a register card is open, close the card (keep the camera).
Evidence: final.log ("after removing rn: card hidden: false").

### F7 · minor · geo3d/src/main.js (Esc order) and ui/boreCard.js
Reference: Esc unwinds one layer at a time (popover, suggestions, help, drawer, chart); the selected bore stays until Clear. Ours: Esc closes the glossary popover first (good), then the next Esc closes the whole card, chart included (chart.open stays true internally).
Fix: let Esc close the open chart section first, then the card on the following press, as the help text already promises ("Close a glossary popover, the hint, the help, the chart or a detail card").
Evidence: extra.log ("esc 2: chart open: true | card hidden: true"), final.log.

### F8 · minor · geo3d/src/style.css (.legend hidden under 860 px) and ui/dataPanel.js
Reference: the explorer's Legend widget (ramp titled "CSG Water Production (ML)" or "Water Use Volume (ML)") shows on every device. Ours: the legend is display none on phones, so the heat map has no ramp, title or radius on a 390 px screen (the Data tab and the pill show, the ramp never does).
Fix: on phones render the ramp with its title and radius inside the heat chip row (or under the mode control) in the sheet.
Evidence: mobile.log (legendBox 0 x 0 while the legend text holds the ramp); bores_water/e4_mobile_heat.png.

## Coverage: checked and found at parity with the reference apps
- RN search: label, placeholder, help, normaliseRN (RN 207,803 and abc and 5), the error line, typeahead 3 to 9 digits (8 rows: RN, short badge, formation; hidden at 2 digits; arrow keys), Recent chips with the verbatim Clear title, Start here (open on first visit, collapsed after a search) and its three buttons, Where do I find my RN, the not found card with the statewide bore report link, vintage chip "Data: March 2026".
- Nearby: town instant then geocoder suggestions, address search ("Bores near Warrego Highway, Miles, ..."), Use my location inside (5 km list) and outside the CMA (verbatim toast), radius 2 | 5 | 10 widened to 15 when nothing within 10, summary by short badge, rows "0.5 km SW · RN · badge · formation · purpose", nearest 60 note, row click opens the card, the ring and hollow marks, near= link.
- Categories: four chips with OGIA colours, labels, blurbs and counts 77 / 350 / 317 / 31,556, all bores switch and small print, count head, cat= key, hidden by the current map filter chip with Show its category and its toast; Advanced: the seven presets with counts, preset= key, CSV (the owner's columns plus IAA_trigger_display and LAA_max_display, filter line), Reset map filters.
- Contours: legend lines, 12 chips with the formation colours, single formation filter with the flash and the flight, Show all formations, fm= and ct= keys, legend entries.
- Answer card for IAA, LAA (both statuses), no impact with and without a small LAA, abandoned before impacts, low confidence mismatch carried forward, review with finalised MGA, limited contribution, under review, proposed, and a water use only RN: eyebrow, RN, source formation, tenure line with the owner's holder names, verdict badge and sentence for every status met, listed explainers, caveat chips, tiles with fmtM and the sentinel rules, trigger foot, What this means rules, OGIA comment quote, chart row sentence (interval wording, plateau rule, carried forward suffix), next steps with done dots or the unlisted step, Bore details, actions, summary text, print footer.
- Glossary: 12 terms as 280 px popovers; help: Find a bore steps, keyboard, About the data, glossary.
- Drawdown chart: inverted axis with max(6, ceil(1.1 x P95)), band with dashed edges, P50, trigger line and label, shaded past, Today, milestones, three ranges (2025 to 2050, 2000 to 2100, 2000 to 3000), tooltip rows, three tiles, key dates table, table view (one row per model year), CSV (two header lines, 555 rows), PNG, compare up to 3 with the toasts, chips and cmp= key.
- Water explorer: mode control wording, CSG and water use heat maps with their legends, sub text and radius 1 | 2.5 | 5 km, hm= and hr= keys, the zoom pill texts and colours in both modes, labels within 9 km under 35 km, Draw Polygon statistics in both modes (Wells 1,583 and 13,361.0 ML/year with Walloon Coal Measures 100.0 %; Bores 1,708 and 5,420.3 ML/year with Condamine Alluvium 52.9 %), click to filter with Reset, trend chart and tooltip, Trend total, footnotes, Esc keeps the polygon, Clear; popup lines (ACRUX 146: 35.95 and 105.01 ML/year; water use Bore Status and Total volume per year; n/a).
- Chapters 7, 8, 10 and 13: copy, keys, layer states, the compact chart in 10, and the Explore handoffs (tab, hint, mode).
- Mobile 390 x 844: the card and its chart in the sheet, the Data tab, the heat map and the pill, no horizontal overflow.
