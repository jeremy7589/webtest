# Surat Underground

A story-driven 3D web app for the Surat Cumulative Management Area. It combines **generalised geological surfaces derived from the OGIA 2017 regional geological model** (21 formations from the Cenozoic cover to the undivided lower Bowen Basin, 460 × 650 km; the published surfaces are smoothed to a 2 km scale and rounded to 5 m, so they are a visualisation product, not the model) with **OGIA's public ArcGIS Online layers** behind the Surat CMA story map and the Underground Water Impact Report 2025.

Two modes, one scene:

- **Story**: thirteen chapters, museum-screen pacing. Each chapter declares the full scene state it wants (layers, palette, exaggeration, cut, overlays, camera), carries a short text with a bold lead sentence, at most one chart, a colour key and its sources. `Explore this view` hands the exact state over to Explore. Keyboard ← → Space, swipe, dots rail, and auto-advance. `#kiosk=1` starts a self-running loop that returns to the cover after three minutes without input, with larger type for a public screen.
- **Explore**: the full toolkit (layers, cuts, probe, OGIA data overlays, time-lapse of CSG wells by year, bore and well detail panels with predicted water levels, shareable URL state).

The deployable app is the sibling folder **`../surat3d/`** (`index.html`, `assets/`, `data/`): open it from any static host, e.g. GitHub Pages at `/webtest/surat3d/`. This folder (`geo3d/`) is the Vite source project; `npm run build` writes into `../surat3d/`.

## What it does

- Lit 3D bodies for every formation (top, base and boundary walls), built in a Web Worker from the horizon grids, with a 2 km version for instant load and a 1 km version streamed in behind it (the 1 km version is an interpolation of the 2 km surfaces, it carries no extra detail).
- **Cut**: slice and slab sections with exact caps computed from the grid, draggable in 3D, plus free-form **fence diagrams**; a 2D profile panel is drawn from the same data.
- **Probe**: click to drill a virtual borehole and read every formation top, base, thickness and depth (copy as CSV).
- Exploded view, vertical exaggeration, contours, and colouring by formation, age (ICS colours), hydro role (OGIA classes), elevation or thickness.
- Queensland Government relief or topographic basemap draped on surrounding terrain, towns, MGA grid, fault traces, shareable URL state, screenshots, keyboard shortcuts.
- **OGIA data overlays** (public ArcGIS Online layers, packed as static files in `../surat3d/data/overlays/`): CMA boundary, basins, petroleum and gas tenure by holder, mining tenure, highways and drainage drawn as draped lines and fills on the ground; 21,900 CSG wells (existing and planned, with annual volumes 1995 to 2025 for the time-lapse), 39,319 water use bore records and the 32,300-bore register with UWIR 2025 impact categories, make good status and, for 743 bores, OGIA's predicted water level paths (P5, P50, P95) to 2089. Click any point for its detail panel; register bores link to the OGIA Bore Search Tool.

## Data pipeline

`scripts/` converted the Petrel export (the raw archive and the detailed grids are not in the repo and are not kept anywhere by this project):

1. `expand.c`: streams the 4.5 GB `ZCORN` and `COORD` ASCII files (with `n*v` repeat counts) to binary.
2. `reduce.py`: averages the corner depths of the active cells meeting at each pillar node to produce a top and a base grid per layer (elevation = −depth, m AHD), plus per-layer fault indicators (corner discrepancies > 10 m).
3. `pack.py`: decimates to 1 km and 2 km (block means, masks require ≥ 25 % active fine cells), quantises to 16 bit per grid with per-grid scale/offset, and writes a small self-describing container (`GEO3` magic, JSON header, 4-byte aligned arrays) that is gzipped and decoded in the browser with fflate.
4. `context_dem.py`: builds the surrounding terrain from public Terrarium tiles; the basemaps are exports from the Queensland Government ArcGIS services (CC BY 4.0).
5. OGIA overlays: a harvester pages every public feature layer through its REST endpoint (`resultOffset`, 2,000 records per page), then `pack_overlays.py` writes `overlays.json` (polygons, lines, towns and chart aggregates in scene kilometres) and `points.bin.gz` (typed arrays for wells and bores), and `pack_borets.py` writes `borets.bin.gz` (predicted water level series). Snapshot dates are recorded in `overlays.json` under `provenance`. Pack version 2 (`version: 2` in both headers) adds, per CSG well, the production interval, installed depth, name, timeline start year (planned wells take the production commencement of the tenure that contains them, found by ray casting) and target model layer; per water bore, the volume pumped each year 1995 to 2024 and the geological model layer of its aquifer; and the timeline aggregates `wuPumpingByYear`, `csgProducingByYear` and `csgPlannedByStart`. Run it as `python3 -I scripts/pack_overlays.py <harvest dir> ../surat3d/data/overlays`.

6. `generalise.py`: the published product. It smooths every horizon of the detailed 2 km pack with a Gaussian of one cell, rounds elevations to 5 m, snaps the nodes to a regular lattice and interpolates the 1 km pack from the result. This is the only model data in the repo.

Coordinates are GDA94 / MGA zone 55 (EPSG:28355); elevations m AHD, nodes on a regular lattice from the model origin.

## Development

```
npm install
npm run dev      # http://localhost:5173
npm run build    # writes ../surat3d/index.html and ../surat3d/assets (data stays in ../surat3d/data)
node scripts/qa_screenshots.cjs out/ http://127.0.0.1:8787/surat3d/index.html   # headless screenshots and console check (explore)
node scripts/qa_story.cjs out/ http://127.0.0.1:8787/surat3d/index.html          # every chapter, then explore and the detail panels
MOBILE=1 node scripts/qa_story.cjs out/ http://127.0.0.1:8787/surat3d/index.html story 0,6,10   # phone viewport, chosen chapters
```

Stack: Three.js 0.186, camera-controls, three-mesh-bvh, postprocessing + N8AO, fflate, proj4, Vite 8.

## Attribution

Model: generalised surfaces derived from the Office of Groundwater Impact Assessment (Queensland Government) 2017 Surat CMA geological model; smoothed and rounded for visualisation, not the model itself. OGIA public ArcGIS Online layers (Surat CMA boundary, towns, highways, drainage, basins, petroleum and gas tenure and mining tenure for UWIR 2025, CSG production and plan, water use bore summary, bore register and predicted water levels), snapshot December 2025 to March 2026; story text draws on the OGIA Surat CMA story map (October 2025), the UWIR 2025 and the Queensland Government releases around it. Predictions are OGIA model results and may be superseded. Basemaps © State of Queensland (Department of Natural Resources and Mines, Manufacturing and Regional and Rural Development), CC BY 4.0. Terrain: Mapzen / AWS Terrarium tiles (SRTM). Colour maps: Fabio Crameri (batlow).
