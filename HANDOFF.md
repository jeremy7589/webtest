# Surat Underground: handoff notes

Read this first if you are picking the project up cold (a person or an AI assistant).
It says where everything is, how to build and test, what the data is and where it
comes from, what was matched against the three reference apps, and what is still open.

- Live site: https://jeremy7589.github.io/webtest/surat3d/ (GitHub Pages serves the
  `surat3d/` folder of the `main` branch; a push to `main` goes live in a few minutes)
- Repository: https://github.com/jeremy7589/webtest (public)
- Source README with the product overview and the model pipeline: `geo3d/README.md`

## 1. Repository layout

| Path | What it is |
|---|---|
| `geo3d/` | The Vite source project. `npm run build` writes into `../surat3d/`. |
| `geo3d/src/main.js` | The App class: Story and Explore modes, chapter apply, click order, URL state, keyboard, help. |
| `geo3d/src/scene/` | Three.js scene: `model.js` formation bodies, `section.js` cuts and fences, `probe.js` virtual borehole, `overlays.js` OGIA overlays and point sets, `columns.js` 3D bore columns, `heatmap.js` heat maps, `nearLabels.js` labels near the camera, `draw.js` polygon drawing, `lidar.js` LiDAR drape, compare, heat map and sampling, `lidarTiles.js` LERC tile fetcher with a cache, `context.js` surrounding terrain and basemaps, `grid.js` MGA grid, `viewer.js` renderer and camera controls. |
| `geo3d/src/ui/` | Panels: `dataPanel.js` Data tab, `layerPanel.js` Layers tab, `lidarPanel.js` LiDAR tab, `boreSearch.js` Find a bore, `boreCard.js` the bore answer card and drawdown chart, `borePanel.js` popups for every point and polygon, `areaStats.js` draw a polygon statistics, `charts.js` all SVG charts, `timeline.js` the 1995 to 2060 time control, `section2d.js` the 2D profile, `geocode.js` address, place and Lot/Plan search, `hud.js`, `util.js`. |
| `geo3d/src/story/` | `chapters.js` the fourteen chapters (text, scene state, camera, chart, key, sources), `engine.js` navigation, kiosk loop, round trip to Explore. |
| `geo3d/src/data/` | Decoders: `geo3.js` the GEO3 container, `overlays.js` the point pack, `drawdown.js` the predicted water level series, `formations.js`, `colormaps.js`. |
| `geo3d/src/workers/` | `mesher.js` builds the formation meshes, `heat.js` builds heat map grids. |
| `geo3d/src/utils/proj.js` | MGA zone 55 and WGS84 conversions without a dependency. |
| `geo3d/scripts/` | Data pipeline (`expand.c`, `reduce.py`, `pack.py`, `context_dem.py`, `harvest.py`, `pack_overlays.py`, `pack_borets.py`) and QA (`qa_story.cjs`, `qa_explore.cjs`, `qa_parity.cjs`, `qa_screenshots.cjs`, `qa_screenshots_mobile.cjs`, `qa_images.py`). |
| `surat3d/` | The deployable site: `index.html`, `assets/` (the built bundle, committed), `data/` (packed data, about 20 MB). |
| `lidar_explorer/`, `bore_search_tool/`, `waterusecsg_test1/` | The three reference apps the parity work matched feature by feature. They are plain HTML files and run on their own. |
| `docs/handoff/` | The working notes kept from the build: the specs, the notes on each reference app, the build log, and the review round 1 reports. Paths starting with `scratch:` in them point at files that were not kept. |

## 2. Build, run, test

```
cd geo3d
npm install
npm run dev                      # http://localhost:5173
rm -f ../surat3d/assets/*.js ../surat3d/assets/*.css && npm run build   # writes ../surat3d/index.html and assets/
cd .. && python3 -m http.server 8787 --bind 127.0.0.1                   # serve the built site for the QA scripts
node geo3d/scripts/qa_story.cjs out/ http://127.0.0.1:8787/surat3d/ story 0,7,10,11   # chapters, screenshots, console check
node geo3d/scripts/qa_explore.cjs out/ http://127.0.0.1:8787/surat3d/                  # Explore tools
node geo3d/scripts/qa_parity.cjs out/ http://127.0.0.1:8787/surat3d/                   # the 55 row feature matrix, about 30 min
MOBILE=1 node geo3d/scripts/qa_story.cjs out/ http://127.0.0.1:8787/surat3d/ story 0,6,10  # phone viewport
```

The QA scripts use Playwright with headless Chromium. A pass means zero console errors and
zero page errors, plus the screenshots looked at. Under a software renderer a frame can take
a second, so the scripts wait on app state, not on fixed delays.

Stack: Vite 8, Three.js 0.186, camera-controls, three-mesh-bvh, postprocessing with N8AO,
CSS2DRenderer, fflate, proj4 (pipeline only), lerc.

## 3. Data: what it is and where it is hosted

Everything the site shows comes from public sources. The only private input is the raw
geological model archive.

| Data | What | Source and host | Copy in the app |
|---|---|---|---|
| Geological surfaces | 21 formation tops and bases, generalised from the OGIA 2017 Surat CMA model: smoothed to a 2 km scale, rounded to 5 m, regular lattice (`geo3d/scripts/generalise.py`) | The source model was supplied by OGIA and is not kept by this project: the raw archive and the detailed grids were removed on 21 December 2026, including from the git history | `surat3d/data/lod1k.bin.gz`, `lod2k.bin.gz`, `manifest.json` (the 1 km pack is an interpolation of the 2 km one) |
| Surrounding terrain | SRTM elevations around the model | Mapzen Terrarium tiles on AWS (public) | `surat3d/data/context_dem.bin.gz` |
| Basemaps | Relief and topographic images | Queensland Government ArcGIS services (CC BY 4.0) | `surat3d/data/basemap_relief.jpg`, `basemap_topo.jpg` |
| CMA boundary, towns, highways, drainage | OGIA basemap layers | OGIA ArcGIS Online, `OGIA_Basemap_WFL1` feature service | `surat3d/data/overlays/overlays.json` |
| Basins | Queensland basins | OGIA ArcGIS Online, `basin_QLD` | `overlays.json` |
| Petroleum and gas tenure, mining tenure | UWIR 2025 tenure polygons by holder | OGIA ArcGIS Online, `petroleum_replace_WFL1`, `Mining_tenure_oct_2025_WFL1` | `overlays.json` |
| CSG wells | 21,900 existing and planned wells with annual volumes 1995 to 2025 | OGIA ArcGIS Online, `CSG_prod_and_plan_UWIR2025_3_WFL1` | `surat3d/data/overlays/points.bin.gz` |
| Water use bores | 39,319 bore records with volumes by year | OGIA ArcGIS Online, `Map3_WFL1` (WU bores summary) | `points.bin.gz` |
| Bore register | 32,300 bores with UWIR 2025 categories, make good status and the bore search fields | OGIA ArcGIS Online, `bores_sm_export_20251110` layer 0 | `points.bin.gz` |
| Impact area contours | IAA and LAA areas per formation | OGIA ArcGIS Online, `bores_sm_export_20251110` layer 1 | `overlays.json` (`contours`) |
| Predicted water levels | P5, P50, P95 drawdown paths for 743 bores, 1995 to 2999 | OGIA ArcGIS Online, the Bore Search Tool's time series table | `surat3d/data/overlays/borets.bin.gz` |
| LiDAR | Eleven 1 m DEM captures, November 2014 to May 2026 | OGIA ArcGIS image services on tiles.arcgis.com (account `HrMiNYsSqqPpLTDE`), read live as LERC tiles when you generate terrain, compare, sample or run a transect; the May 2024 capture has no published tiles | `surat3d/data/lidar/lidar.json` (catalogue, QA/QC cells, caveats), `hs_e2026.webp` (May 2026 hillshade), `z_e2026_64m.bin.gz`, `dz_*_64m.bin.gz` (64 m elevation and change grids) |
| Address and place search | Geocoding for Nearby and the LiDAR search | ArcGIS World Geocoder, live | none |
| Lot/Plan search | Queensland cadastre | Queensland Government spatial service (`LandParcelPropertyFramework`), live | none |
| Story facts | Numbers and wording in the chapters | UWIR 2025 and the OGIA Surat CMA story map (public web pages) | `docs/handoff/uwir2025_facts.md` |

All service URLs with their snapshot dates are recorded in `overlays.json` under `sources`
and in `lidar.json` under `captures`. The overlays snapshot is 10 December 2026 harvest of
layers dated November 2025 to March 2026. OGIA predictions can be superseded; keep the
attribution in `geo3d/README.md`.

### Packed formats

- GEO3 container (`geo3.js`): magic `GEO3`, a JSON header, then 4 byte aligned typed arrays, gzipped.
- `points.bin.gz` is pack v3: every v1 and v2 array is kept and v3 adds the register fields
  the bore search needs. The full field list is in the docstring of `geo3d/scripts/pack_overlays.py`.
  Dates are packed as year x 12 + month (0 for sentinel dates, 65535 for years beyond 2998);
  December must decode as month 12 of the same year (`data/overlays.js` `ymDate`).
- `borets.bin.gz` is pack v2: one shared date list (days since 1970) and whole metres of
  drawdown per bore and series (`geo3d/scripts/pack_borets.py`).
- Scene coordinates are kilometres relative to the model centre (E 780500.3, N 7120251.5 in
  MGA zone 55), Z up in metres AHD, with the vertical exaggeration applied on the root scale.

### Re-running the pipeline

1. Model: `expand.c`, `reduce.py`, `pack.py` need the raw archive, which this project no longer holds; ask OGIA for the model if the surfaces must be rebuilt, then run `generalise.py` on the detailed 2 km pack before publishing anything.
2. Overlays: `harvest.py` pages every public feature layer, then
   `python3 -I scripts/pack_overlays.py <harvest dir> ../surat3d/data/overlays` and
   `python3 -I scripts/pack_borets.py <harvest dir> ../surat3d/data/overlays`.
3. LiDAR products were built from the live image services (see `docs/handoff/build_log.md`, stage B1).

## 4. URL state

The whole view is in the hash so links can be shared. Keys written by `main.js` `_syncUrl`:

- `v` story or explore, `ch` chapter (in Explore, the chapter it came from), `kiosk=1`
- `c` camera, `e` exaggeration, `x` explode, `m` colour mode, `k` contour interval, `l` layer visibility, `md` model state (solid, ghost, off), `sf=1` surface mode
- `s` cut (mode, azimuth, offset, width), `p` probe column
- `o` overlays on, `off` CMA or towns off, `d3` point sets drawn as columns, `yr` timeline year, `wr` well size, `cs` `ws` `rs` point colour modes, `pl` planned wells, `sv` size by volume, `rd` register by drilled depth, `hm` heat map (csg, wu, both), `hr` heat radius
- `rn` selected bore (a bare `#rn=<number>` is a bore link), `cat` `preset` `fm` `ct` `near` from Find a bore, `cmp` compared bores, `chart=0` keeps the drawdown chart closed
- `ld` `lf` `lq` `lm` `lg` `lc` `lt` `lp` `lx` from the LiDAR tab (drape, footprints, QA/QC cells, mode, generated surface, compare, transect, point, charted captures)

## 5. Parity with the reference apps

The brief was that every feature of the owner's three apps must exist in this app. The spec
is `docs/handoff/parity_spec.md` (sections D13 to D17) and the feature matrix with evidence is
`docs/handoff/review_round1/matrix.md` (55 rows). After the review round 1 fixes every row is
in except the exclusions agreed in D17:

- LiDAR Explorer: the "Sink surfaces" option and the May 2024 tiles (not published by OGIA).
- Bore Search Tool: the staff sign in, the MGA reporting sheet, "Report on this bore" and the
  light and dark theme toggle. The staff QA presets and the compare tool stay under Advanced.
- Water Data Explorer: the basemap gallery.

Review round 1 (code review, LiDAR review, bores and water review, QA run) and the fixes
made for each finding are in `docs/handoff/review_round1/` and in `build_log.md` under
"Fix round 1". The final QA run on the shipped build had zero console and page errors on
desktop and on a 390 px phone.

## 6. Known issues (open, all minor)

- The Roma town label can sit under the title at the top left on chapter 10.
- Desktop memory use is about 790 MB with the LiDAR tile cache (600 tiles) and the 1 km model. By design, no leak found.
- Entering chapter 8 blocks the main thread for several seconds under a software renderer (test machines); fine on a GPU.
- `qa_parity.cjs` reports 16 rows as crosses because its text expectations differ from the final wording; the matrix ticks them from the screenshots. Updating those expectations is a test chore, not an app defect.
- The parity script's layout scan flags the HUD overflowing by 10 px while a detail card hides it, and the collapsed tab pane sitting off screen on phones; both are by design.

## 7. Rules for anyone changing the project

- Only public data in the repository. The raw model archive and anything restricted never go in.
- Keep `surat3d/` built from `geo3d/` and commit the built assets with the source change; the site is static.
- Work on a branch, run the QA scripts before merging, merge to `main` to deploy.
- Copy style: plain language, Australian spelling, no em or en dashes (use commas, colons, parentheses), no jargon without a glossary entry. Customer facing text is warm and short.
- Do not put AI model names or session links in code, comments, HTML or docs. The commit history carries its own attribution footers; leave those as they are.
- Numbers in the story come from UWIR 2025 and the OGIA story map; verify against `docs/handoff/uwir2025_facts.md` before changing one.
- Keep the attribution section of `geo3d/README.md` when you add data.

## 8. History

`docs/handoff/build_log.md` lists every stage with its commit: Stage A (data pack v3, round
trip, model states), B1 and B2 (LiDAR scene and tab), C1 and C2 (bore search and answer card),
D (water explorer), E (QA, reviews, fix round 1). `git log` on `main` shows the merges in order.

On 21 December 2026 the git history was rewritten to remove the detailed model grids (the 1 km and 2 km
packs made straight from the OGIA model), so the commit hashes quoted in `build_log.md` and the review
reports no longer resolve; the sequence of changes is unchanged. Only the generalised grids exist in the
repository now, at every point in history.
