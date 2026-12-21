# OGIA story map web scene, story map sections and AEM tool: review for Explore v2

Sources, all read completely on 2026-12-10:
- scratch:research/dl/webscene_data.json (100,595 bytes): the ArcGIS Online web scene
  item 540af60278bf497eb0807941d54ff332, title "Story Map CMA Scene & Slides", owner org HrMiNYsSqqPpLTDE (qgsp),
  created 2024-10-09, modified 2026-06-01, public, 3,531 views. Web scene spec version 1.39, authored in the
  WebSceneViewer 2026.1.0. Item metadata in webscene_item.json (1,190 bytes).
- scratch:research/dl/storymap_data.json (64,242 bytes): the published StoryMap item
  1882a506465342e3b8ae687135f1ccb8, "Story Map: Surat Cumulative Management Area", snippet "Assessment and management
  of groundwater impacts - an illustrative summary", created 2024-09-25, first published 2024-10-22, published version
  26.13.1229 on 2026-03-26, draft last saved 2026-05-19, 2,263 views. 85 nodes, 5 resources, 5 inline actions.
- scratch:dl/tools/aem.html (47,439 bytes, 922 lines): OGIA AEM Tool, ArcGIS JS 4.32
  dark theme, saved from https://office-of-groundwater-impact-assessment.github.io/web-tools/aem/ (identical copy at
  scratchpad/dl/ogia/gh-aem.html).
- Supporting: scratchpad/dl/ogia/app3d-data.json and app3d-item.json (the Instant App config embedded in the story map's
  CSG development section), scratchpad/harvest2/layer_meta2.json (service metadata of the time enabled well layers),
  scratchpad/harvest/*.json (our harvested copies of the same services), geo3d/src/scene/overlays.js,
  geo3d/src/story/chapters.js, geo3d/index.html (our current overlay keys and controls).
- Dump scripts used (run with python3 -I, paths as arguments): scratchpad/research/scripts/dump_webscene.py
  (top | layers | slides | raw) and dump_storymap.py (tree | nodes | resources | actions).

Numbers below are quoted from the JSON. Colours are given as the JSON rgb triplet and the hex equivalent. ArcGIS
"transparency" is converted to opacity (transparency 70 = opacity 0.30). Quoted story map copy has the original dashes
replaced by commas (or by "to" in the one year range), nothing else changed.

## Summary (read this first)

1. The web scene is a "one theme at a time" scene. It has 12 operational layers. Only the "OGIA basemap" group (Surat
   CMA, Towns, Highways) is on by default; every thematic layer is off and each of the 10 slides switches exactly one
   theme on over the basemap group: CMA alone, then petroleum and gas tenure, then mining tenure with mine labels, then
   basins, then the whole 3D geology, then one formation per slide (Hutton, Walloon, Springbok, Precipice, Bandanna).
   That is the "just mines, then just this, then just that" the owner means. The CMA outline is itself switched off on
   the basin and geology slides, and highways go off on the geology slides, so nothing competes with the theme.
2. Every polygon theme is a 3D extrusion standing on a flat globe (the scene has no elevation layer: ground.layers is
   empty, surfaceColor white). CMA 5,000 m at 30% opacity; basins 4,985 to 11,000 m (a different height per basin);
   petroleum tenure 7,000 m opaque, coloured by holder; mining tenure 5,000 m, coloured by mine. Towns are 10,000 m
   cylinders with black labels, mine labels are 5,000 m cylinders with white labels. There are no wells or bores in
   this scene any more: the story map's layer list still carries 21 stale ids (PROD WELLS AR23, WU14 Wateruse current
   2022 XY, IAA and LAA contours, Combine LAA Timing, old mining tenures) that were removed from the scene, and the
   wells, bores and water data moved into the embedded web tools instead.
3. Geology is shown by making the ground see through, not by hiding the ground: slide "Geology 2" uses ground
   transparency 50, the five formation slides use 74, and the story map's inline formation links set ground opacity
   0.26. This is the inverse of our D3 surface mode (we hide the model to show the ground). Both are needed: the
   surface for data chapters, a translucent surface over one isolated formation for the geology chapters.
4. The story map is one sidecar slideshow with 10 sections. Sections 1 to 5 use the web scene (sections 2 to 5 are
   bound to slides 1 to 4 by `slideSelection`; the five formation slides are reached through text links in section 5
   that re-style the same scene). Sections 6 to 10 embed external apps: the "CSG development Dashboard" 3D viewer, the
   bore search tool, the Combined Water Data Explorer, the AEM tool and the LiDAR tool. Legend is shown and pinned on
   sections 2 to 5, hidden on section 1.
5. The time scroll the owner remembers is the Instant App 3D Viewer embedded in section 6 ("CSG development"): item
   b5221dbfc49249f88db8c8568f9955d7, "CSG development Dashboard", config `time: true, timeLoop: true,
   timeExpandAtStart: true`, dark theme, web scene 6b9cc47db30a46b7b306950c66997c9a. That scene's content was not
   captured, but the org publishes the time enabled well layers it must use: Prod_well_time_oct_WSL1 (22,591 wells,
   time fields Prod_Start and Prod_End, 1 year interval, extent 1994-08-26 to 2067-11-01, INT_Depth_From and
   INT_Depth_To) and Prod_Wells_Time_frames_WSL1 (20,591 wells, coloured BAN, CCK, WCM). So the reference behaviour
   is: wells appear at production start and leave at production end, one year steps, looping, expanded on load. Our
   D4 timeline reproduces that from First_Prod, Last_Prod and csg_start; per the spec those services are not used in
   v2 and are not mentioned in the UI.
6. Popup vocabulary to copy (section 1 below has every field): tenure "Tenure, Responsible tenure holder, Existing
   wells, Future wells, Production commencement, Active conventional wells"; mine "Mine name, Operator name, Mine
   status, Permit number, Start date (year)"; basin "Structure Name, Age, Target formation, Activity, Depth range";
   formation "Uses, Total vol (ML), Rate (ML/yr) (avg.prev_3yr)". Popups are disabled on CMA, Towns and Highways in
   the scene; D5 goes further (CMA and towns get popups), which is fine.
7. The AEM tool is a voxel viewer with two display states: "KML data" (plan view, transect curtains, hover highlight,
   click opens a bottom drawer with the PNG conductivity section) and "Voxel data" (orbit navigation, Z slice in
   mAHD 26.0 to 396.0, N/S slice, vertical exaggeration 1 to 5). Two popups: "Voxel attributes" (Electrical
   conductivity (mS/m), Elevation (mAHD)) and "Transect information" (Survey line). It has no CMA, tenure or bore
   layers. Its two step reveal (2D first, 3D on request) and its slider labels are what to copy for ch12.
8. OGIA has no single operator colour: the scene holds two petroleum tenure layers with different palettes (the
   older "Patroleum and gas tenure" [sic] with Tableau pastels at 3,021 m, unused by any slide; the current
   "Petroleum and gas tenure" at 7,000 m with cyan, gold, orange, pink). Our HOLDER_COLORS can stay; the legend
   labels and the holder set (ADZ, AGL, Arrow, Bridgeport, Denison Gas, QGC, OGT, ORIGIN, SANTOS, SENEX, Other)
   should match the scene's.

## 1. The web scene, layer by layer

Scene level: viewingMode global, spatialReference wkid 102100 (Web Mercator) with vertical CRS 115807 (EGM96 geoid,
heightModel gravity_related_height, metres). Basemap "Imagery" (World_Imagery tiled service, opacity 1). Ground: no
elevation layers, transparency 0, surfaceColor [255,255,255], navigationConstraint none. Lighting: sun, 2024-03-15
01:39 UTC (11:39 AEST, displayUTCOffset 10), atmosphere and stars on, weather sunny. Initial camera: Web Mercator
x 17,147,675 y -3,884,541 z 579,847 m (about 154.0 E 32.9 S, 580 km up, off the NSW coast), heading 331.84, tilt 52.0:
a high oblique from the south east looking north west over the CMA.

The operationalLayers array is listed bottom to top (ArcGIS draw order), 12 entries. "id" is the id the slides and the
story map reference. All services are under https://services1.arcgis.com/HrMiNYsSqqPpLTDE/arcgis/rest/services/.

### 1.1 Basin (id 195a7a1bc85-layer-120), feature layer basin_QLD/FeatureServer/0, default off
- Renderer uniqueValue on STRUCT_NAME, defaultLabel "Other" with no default symbol, so unmatched basins (our harvest's
  Mulgildie Basin, which has null attributes) are not drawn. Symbols are PolygonSymbol3D Extrude, authoring length unit
  metres:

  | STRUCT_NAME value | legend label | extrude height | colour | opacity |
  |---|---|---|---|---|
  | Alluvium Basin | Condamine Alluvium | 11,000 m | rgb(253,193,109) #fdc16d | 0.80 |
  | Clarence-Moreton Basin | Clarence-Moreton Basin | 4,985 m | rgb(32,214,150) #20d696 | 0.50 |
  | Surat Basin | Surat Basin | 10,000 m | rgb(79,180,227) #4fb4e3 | 0.50 |
  | Bowen Basin | Bowen Basin | 6,000 m | rgb(31,102,153) #1f6699 | 0.57 |

- No labels (showLabels false). Popup title "{STRUCT_NAME}", fields in order: Structure Name (STRUCT_NAME), Age (AGE),
  Parent, Province, Orogen, Target formation (Targetformation), Activity, Depth range (Depthrange). Key and OBJECTID
  hidden. Our harvest has STRUCT_NAME, AGE, Targetformation, Activity, Depthrange only (Parent, Province, Orogen were
  not harvested; they are generic geology framework fields, not needed).
- Harvest values for the popup: Surat Basin "JURASSIC - CRETACEOUS", "Walloon coal measures", "Coal & CSG", "Coal
  ( 20 to 150m),  CSG (50m - 900m)"; Bowen Basin "PERMIAN - TRIASSIC", "Bandanna formation & Cattle creek group",
  "CSG", "CSG (400m - 1300m)"; Clarence-Moreton "TRIASSIC - JURASSIC", "Walloon coal measures", "Coal & CSG", "Coal
  (15-60m), CSG (90m - 550m)"; Alluvium Basin "Quaternary", "Condamine Alluvium", "Water use", "Water (<10m -120m)".
  Trailing tabs and double spaces exist in the source strings; trim and reformat them in our popup (the dash rule
  applies: "50 to 900 m").

### 1.2 OGIA basemap (GroupLayer, id 196fb0dd956-layer-141), on, 6 children from OGIA_Basemap_WFL1/FeatureServer
Listed in the story map's layer list as "OGIA_Basemap_WFL1".
- /5 "Australian administrative boundaries" (id ...layer-142): off, never used.
- /4 "NAT FrameworkBoundaries" (...layer-143): off, never used.
- /3 "NAT AUS DRAINAGE 1M" (...layer-144): off, never used in any slide or section. This is the source of our
  `rivers` overlay (harvest drainage.json, 281 lines, fields NAME, PERENNIAL, BASIN_NAME).
- /2 "Highways" (id 196fb0ddc03-layer-145): on. No renderer override (service symbology), showLegend false,
  disablePopup true. Our harvest: 175 lines, fields name, class_desc (for example "BRUXNER HIGHWAY", "Principal").
- /1 "Towns" (id 196fb0ddc04-layer-146): on. maxScale 240,000 (hidden when zoomed in closer than 1:240,000),
  screenSizePerspective true, elevationInfo onTheGround offset 0. Renderer simple: PointSymbol3D with one Object symbol
  layer, resource primitive "cylinder", height 10,000 m, no material (API default colour) and no width or depth (they
  follow the primitive's proportions). Labels on: expression $feature.name, placement above right, LabelSymbol3D Text,
  Arial bold size 11, black [0,0,0], halo white size 0.5 at 30% opacity, horizontal alignment left, vertical bottom.
  Popup disabled (popupInfo exists: title "{name}", visible fields OBJECTID, NAME, name_ul, POPULATION). Our harvest:
  28 towns with name, population, featuretype.
- /0 "Surat cma" (id 196fb0ddc04-layer-147): on. Renderer simple PolygonSymbol3D Extrude 5,000 m, colour
  rgb(54,170,247) #36aaf7, opacity 0.30. showLegend false, disablePopup true, screenSizePerspective true. Labels
  defined (expression $feature["desc_"], white size 11, black halo size 1 at 50% opacity) but showLabels false.
  Harvest attribute desc_ = "Surat Cumulative Management Area".

### 1.3 MiningTenureLabels (id 197532c3e8d-layer-542), MiningTenureLabels/FeatureServer/0, default off
- definitionExpression: `Name IN ('Cameby Downs','Commodore','Elimatta','Kogan Creek','New Acland','Wandoan Coal
  Mine','Wilkie Creek','') OR Name IS NULL`. The service (and our harvest mininglabels.json) has 8 points; "The
  Range" is in the renderer but filtered out, so 7 labels show.
- Renderer uniqueValue on Name, every class the same PointSymbol3D Object cylinder, height 5,000 m, no material.
  Classes: Cameby Downs, Commodore, Elimatta, Kogan Creek, New Acland, The Range, Wilkie Creek, Wandoan Coal Mine.
- Labels on: $feature["Name"], placement above centre, white size 11 with black halo size 1 at 50% opacity.
  showLegend false, no popup.

### 1.4 Geology 3D (id 19753d8c742-layer-134), scene service Geology_3D/SceneServer/layers/0, default off
- No renderer override (service symbology). Popup title "{MERGE_SRC}", visible fields: Formation name (MERGE_SRC),
  Uses, Total_vol (label left raw), Rate (ML/yr) (avg.prev_3yr) (field Rate_ML_yr_avg_prev_3yr). This is the whole
  layered geology as one mesh; clicking a formation tells you what it is used for and how much water is taken from it.

### 1.5 to 1.9 Single formation scene layers, default off
Scene services Geological_Formation_3D_June_WSL5 to WSL1, SceneServer/layers/0, in array order:

| title | id | item | renderer |
|---|---|---|---|
| Hutton Sandstone | 1975739eedb-layer-113 | 2d29994a52234df29131454ced4dd4ba | service default |
| Springbok Sandstone | 197573d06af-layer-115 | 74ed144b70134c539286e2082e50f211 | MeshSymbol3D Fill rgb(220,169,206) #dca9ce, colorMixMode tint |
| Walloon Coal Measures | 197573d2bcd-layer-117 | 34330bd255de43f8948fce6309cc7fed | service default |
| Precipice Sandstone | 197573d3608-layer-119 | 3d59d0cd67e746d5b6f0d196329e7030 | service default |
| Bandanna Formation | 197573d398a-layer-120 | b5aaaae47b434775b3700915b5b81a9e | service default |

All five share the popup: title "{Area}", visible fields Uses, Total vol (ML) (Total_vol), Rate (ML/yr) (avg.prev_3yr)
(Rate). OBJECTID, SArea, MERGE_SRC hidden. Our equivalents are model layers k9 Springbok, k10 Walloon Coal Measures,
k12 Hutton, k16 Precipice, k20 Bandanna.

### 1.10 "Patroleum and gas tenure" [sic] (id 19a232831e7-layer-112), Patroleum_and_gas_tenure_oct_WFL1/FeatureServer/0
Default off and not used by any slide or story section (superseded by 1.12, kept in the scene). Renderer uniqueValue on
Responsible_tenure_Holder, Extrude 3,021 m (AGL 2,000 m), opaque: ADZ Energy rgb(255,181,90) #ffb55a; AGL
rgb(170,170,170) #aaaaaa; ARROW rgb(189,126,190) #bd7ebe; Bridgeport Energy rgb(203,236,196) #cbecc4; Denison Gas
rgb(190,185,219) #beb9db; OGT rgb(253,204,229) #fdcce5; ORIGIN rgb(178,224,97) #b2e061; Other rgb(255,238,101)
#ffee65; QGC rgb(253,127,111) #fd7f6f; SANTOS rgb(126,176,213) #7eb0d5; SENEX rgb(139,211,199) #8bd3c7. Popup title
"{Responsible_tenure_Holder}", fields Tenure, Responsible tenure holder, Existing wells, Future wells, Production
commencement (Active_conventional_wells hidden here).

### 1.11 Mining tenure (id 19a23557515-layer-171), Mining_tenure_oct_2025_WFL1/FeatureServer/0, default off
- Renderer uniqueValue on Project_Name, PolygonSymbol3D Extrude 5,000 m, opaque, defaultLabel "Other" (no default
  symbol):

  | Project_Name | colour |
  |---|---|
  | Wilkie Creek | rgb(253,127,111) #fd7f6f |
  | Cameby Downs | rgb(126,176,213) #7eb0d5 |
  | New Acland | rgb(178,224,97) #b2e061 |
  | Elimatta | rgb(189,126,190) #bd7ebe |
  | Wandoan Coal Mine | rgb(255,181,90) #ffb55a |
  | Commodore | rgb(255,238,101) #ffee65 |
  | Kogan Creek | rgb(190,185,219) #beb9db |

  Our harvest mining.json has 23 polygons with exactly these 7 Project_Name values (Wilkie Creek 6, Cameby Downs 5,
  New Acland 4, Wandoan Coal Mine 3, Elimatta 3, Commodore 1, Kogan Creek 1); OGIA_MineStatus Operational 11, Care and
  maintenance 6, Proposed 6; StartDate 1995, 2000, 2001, 2009, 2029, 2031; operators Genuity, New Hope, New Wilkie
  Energy, CS Energy, Yancoal, Glencore; permittype all "Mining Lease", permitstatus all "Granted".
- Labels defined on authorisedholdername (white 11, black halo) but showLabels false; the mine names come from the
  separate MiningTenureLabels layer, which the mining slide turns on together with this one.
- Popup title "{Project_Name}", visible fields in element order: Mine name (Project_Name), Operator name
  (OGIA_OperatorName), Mine status (OGIA_MineStatus), Permit number (displayname), Start date (StartDate, dateFormat
  year). Everything else (permit type, status, area, holder, MineName, Label) is hidden. D5 adds permit and type, start
  year and area (ha): keep those, they are in our pack already (permit, type, start, ha).

### 1.12 "Petroleum and gas tenure" (id 19a328de1f5-layer-113), petroleum_replace_WFL1/FeatureServer/0, default off
The title ends with a zero width space (U+200B) in the JSON; match by id, not title. This is the layer the PET LEASE
slide and story section 2 show.
- Renderer uniqueValue on Responsible_tenure_Holder, PolygonSymbol3D Extrude 7,000 m, opaque, defaultLabel "Other":

  | value | legend label | colour |
  |---|---|---|
  | ADZ Energy | ADZ | rgb(92,252,255) #5cfcff |
  | AGL | AGL | rgb(203,236,196) #cbecc4 |
  | ARROW | Arrow | rgb(198,247,247) #c6f7f7 |
  | Bridgeport Energy | Bridgeport | rgb(211,180,39) #d3b427 |
  | Denison Gas | Denison Gas | rgb(200,66,205) #c842cd |
  | QGC | QGC | rgb(214,178,79) #d6b24f |
  | OGT | OGT | rgb(251,253,206) #fbfdce |
  | ORIGIN | ORIGIN | rgb(178,224,97) #b2e061 |
  | SANTOS | SANTOS | rgb(235,174,89) #ebae59 |
  | SENEX | SENEX | rgb(235,188,217) #ebbcd9 |
  | Other | Other | rgb(170,170,170) #aaaaaa |

  Our harvest pgtenure.json (194 polygons) uses the same 11 values: QGC 42, SANTOS 41, ORIGIN 39, ARROW 23, ADZ Energy
  12, Other 11, Denison Gas 10, SENEX 7, OGT 7, Bridgeport Energy 1, AGL 1. Production_commencement is null for 46
  polygons, otherwise 1963 to 2039.
- No labels. Popup title "{Responsible_tenure_Holder}", visible fields in element order: Tenure, Responsible tenure
  holder, Existing wells, Future wells, Production commencement, Active conventional wells (integers, no digit
  separator; D5 wants en-AU separators, keep ours).

## 2. The slides (presentation.slides, 10 entries)

Each slide stores its own camera, the visible layer ids, ground transparency and lighting. "basemap group" below means
the OGIA basemap GroupLayer id 196fb0dd956-layer-141. Cameras are Web Mercator metres converted to approximate
longitude, latitude and height. All slides: sun lighting 2024-03-15 between 01:39 and 02:18 UTC, sunny, World Imagery.

| # | slide title | visible layers | camera | ground transparency | legend |
|---|---|---|---|---|---|
| 0 | Surat Cumulative Management Area | basemap group, Highways, Towns, Surat cma | 154.0 E 32.9 S, 580 km, heading 331.8, tilt 52.0 | 0 | not set |
| 1 | Relevant Tenure PET LEASE | basemap group, Highways, Towns, Surat cma, Petroleum and gas tenure (1.12) | 147.6 E 32.6 S, 538 km, heading 16.7, tilt 49.2 | 0 | visible |
| 2 | Relevant Tenure Mining LEASE | basemap group, Highways, Towns, Surat cma, MiningTenureLabels, Mining tenure | 150.2 E 29.9 S, 229 km, heading 359.4, tilt 51.3 | 0 | visible |
| 3 | Basin | Basin, basemap group, Highways, Towns (CMA off) | 151.4 E 31.9 S, 505 km, heading 345.9, tilt 48.5 | 0 | visible |
| 4 | Geology 2 | basemap group, Towns, Geology 3D (CMA and Highways off) | 145.4 E 32.7 S, 180 km, heading 30.4, tilt 73.4 | 50 | visible |
| 5 | Hutton | basemap group, Towns, Hutton Sandstone | same as slide 4 | 74 | visible |
| 6 | Walloon | basemap group, Towns, Walloon Coal Measures | same as slide 4 | 74 | visible |
| 7 | Springbok | basemap group, Towns, Springbok Sandstone | same as slide 4 | 74 | visible |
| 8 | precipice sandstone | basemap group, Towns, Precipice Sandstone | same as slide 4 | 74 | visible |
| 9 | Bandana formation [sic] | basemap group, Towns, Bandanna Formation | same as slide 4 | 74 | visible |

What the sequence teaches for our chapters:
- One theme per view. The CMA outline stays under tenures and mines (slides 1 and 2) but is removed when the theme is
  itself a boundary set (basins) or geology, so two boundary styles never overlap.
- Towns stay on in every slide; highways only on the four "map" slides.
- The camera climbs for area wide themes (505 to 580 km, tilt 48 to 52, looking roughly north) and drops to a low
  oblique for mines (229 km, from the south) and for geology (180 km, tilt 73.4, from the south west looking north
  east, so extrusions and formation thickness read). D7's "lower camera so the columns read" for ch6 matches the
  geology slides' tilt.
- Legend is on whenever a categorical theme is on (slides 1 to 9), off on the plain CMA slide.
- Mines are shown with their labels as a pair (slide 2 turns Mining tenure and MiningTenureLabels on together); our
  `mines` row should keep switching `mineLabels` with it.

## 3. The story map, section by section

Cover (node n-paqJkW, type sidebyside, title panel top start, gradient style): title " Surat Cumulative Management
Area", summary "Assessment and management of groundwater impacts - an illustrative summary", byline "Published by the
Office of Groundwater Impact Assessment (OGIA) October 2025", cover image 1024 x 1024. Theme "summit" (item
debdf00366f7499aa2d01d2d73d31fb8). Empty navigation, then one immersive block (n-gaj7X4, type sidecar, subtype
slideshow, narrative panel at the start, medium) with 10 slides, every transition "fade", every narrative panel size
small and themed. After it: separator and empty credits.

| # | heading (h3) | media | layers or app | narrative in brief |
|---|---|---|---|---|
| 1 | Surat Cumulative Management Area | web scene, no slide binding | basemap group, Highways, Towns, Surat cma; camera 152.1 E 33.6 S 587 km heading 335.0 tilt 51.5; ground opacity 1; legend off | What a CMA is; "established in 2011, primarily in response to extensive coal seam gas (CSG) development and later extended to include coal mining"; independent and periodic assessment |
| 2 | Petroleum and gas tenures in the Surat CMA | web scene, slideSelection slide 1 | adds Petroleum and gas tenure (1.12); legend shown and pinned | three activity types (CSG, conventional oil and gas, coal mining); "CSG is the predominant activity, covering 14,000 square km of tenures footprint and comprising approximately 11,000 existing production wells as of 2024. This number is forecast to increase to about 21,000 wells. There are five main operators: QGC, Santos, Origin, Arrow and Senex."; conventional production "dates back to 1967"; what CSG is |
| 3 | Coal mining tenures in the CMA | web scene, slide 2 | adds MiningTenureLabels and Mining tenure; camera 229 km from the south; legend pinned | "seven existing and proposed coal mines in the Surat Basin, all of which are open-cut. Five are operational, New Acland, Cameby Downs, Kogan Creek, Wilkie Creek and Commodore."; open cut dewatering explained; "In the Surat Basin, groundwater seepage to the pits is small and only in-pit sump pumping is needed." |
| 4 | Geological context | web scene, slide 3 | Basin, basemap group, Highways, Towns; CMA off; legend pinned | three basins (southern Bowen, northern Surat on top, western Clarence-Moreton laterally continuous) and the Condamine Alluvium on top; Walloon Coal Measures the source of CSG and coal; Bandanna and other Permian coal targeted in the Bowen (paragraph duplicated in the source) |
| 5 | Groundwater systems | web scene, slide 4, caption "3D Tiles Formations" | basemap group, Towns, Geology 3D; ground opacity 0.5; legend pinned; five inline text actions (below) | GAB (Jurassic to Cretaceous aquifers and aquitards), Bowen Basin (Permian to Triassic), Main Range Volcanics, Condamine Alluvium; "Click on the formations below to find out more about some of the important aquifers of the GAB that are accessed for groundwater." |
| 6 | CSG development | text, image 1415 x 689, embed | Instant App 3D Viewer "CSG development Dashboard" (appid b5221dbfc49249f88db8c8568f9955d7, title "jj"), time slider enabled | production area definition ("existing" versus "projected" production area); "The current development plan schedule for the CSG industry will see production ceasing around 2065." |
| 7 | Immediately Affected Area (IAA) and Long-term Affected Area (LAA) | embed | Bore Search Tool ("Bore Search Tool V1033 (All Bores from Scene)", hint "Please enter RN in the search box if known, otherwise zoom to search for a bore.") | IAA within three years, LAA any time; "a total of 744 water bores are predicted to be impact in the long- term. Of those, 77 are likely to be impacted within the next three years (2026 to 2028)."; "As of late 2025, 212 make good agreements have been completed and an additional 82 are in negotiations." |
| 8 | Groundwater extracted during CSG production; Groundwater extracted for consumptive use (two h3) | text, image 1975 x 1412, embed | Combined Water Data Explorer ("List View, Server-side CSG Stats") | "about 11,000 CSG wells in production, as at the end of 2024 ... around 43,000 ML/year, is from the Surat Basin, while extraction from the Bowen Basin is around 9,000 ML/year."; "approximately 31,000 water supply bores (existing or usable) ... (80%) are for non-S&D purposes, predominately irrigation."; "Zoom in to explore CSG and non-CSG water production details. Draw a polygon to calculate water production volumes from multiple wells." |
| 9 | Explore airborne electromagnetic (AEM) survey data in the Condamine Alluvium | embed | OGIA AEM Tool | what AEM measures; "OGIA commissioned SkyTEM to conduct an AEM survey in 2023 ... to further characterise the Horrane Fault system"; connectivity between the Condamine Alluvium and the Walloon Coal Measures |
| 10 | Monitoring of landform changes through LiDAR | embed | OGIA Lidar Tool (instructions: New Profile, single click to start a section line, double click to finish) | LiDAR explained; "Since 2021, OGIA has been using data received from aerial LiDAR surveys to help assess the impact of CSG-induced subsidence" |

### 3.1 The five inline formation actions (section 5, text node n-pN3oDf, config size wide)
The paragraph is five `text-style-action` spans, one per line: "Springbok", "Wallon coal measures" [sic], "Hutton
Sandstone", "Precipice Sandstone", "Bandanna formation ". Each fires WebMap_UpdateData on the section's web scene
(node n-fbaRYW). All five set ground opacity 0.26, visible layers = basemap group + Towns + one formation, camera
145.4 E 32.7 S, 180 km, heading 30.4, tilt 73.4 (identical to slides 4 to 9), and a slightly different target:

| span text | actionId | formation layer shown | target lon lat |
|---|---|---|---|
| Springbok | a-nHcVVh | Springbok Sandstone (197573d06af-layer-115) | 149.25 E 26.81 S |
| Wallon coal measures | a-WdkVfx | Walloon Coal Measures (197573d2bcd-layer-117) | 149.25 E 26.81 S |
| Hutton Sandstone | a-8JqrBo | Hutton Sandstone (1975739eedb-layer-113) | 149.19 E 26.90 S |
| Precipice Sandstone | a-JJKfvF | Precipice Sandstone (197573d3608-layer-119) | 149.25 E 26.81 S |
| Bandanna formation | a-DzBvZ7 | Bandanna Formation (197573d398a-layer-120) | 149.25 E 26.81 S |

This is the clearest statement of the owner's wish: a reader clicks a word and the same scene shows just that one
thing, with the ground faded to 26% so the formation is seen in context. Our equivalent is the Layers tab "click a
swatch to isolate" plus a translucent surface; for the story, ch3 ("Aquifers and aquitards") can carry the same five
links in its card, in the same order (Springbok, Walloon, Hutton, Precipice, Bandanna).

### 3.2 Stale layer references worth knowing
Every web scene node in the story map carries a long `mapLayers` list (31 entries in section 1, 33 in sections 2 to
5). Of the 33, only 12 are the scene's current layers; the other 21 no longer exist in the scene:
MiningTenure_2025_Kogan_creek, _Cameby_Downs, _Commodore, _New_Acland; 4_StoryMap2024_WFL1; MiningTenure_20210329_*
(four); Combine LAA Timing (twice); WU14 Wateruse current 2022 XY; Immediately affected area contours; Long-term
affected area contours; Basin QLD GEO STRUCT FWORK; MiningTenure 20210329; Production Summary PL v2; PROD WELLS AR23
20231101; Mining tenures; MINES QLD COMBINED PET LEASE 20210412; Surat cumulative management area. Section 1's older
list also has a stale "Patroleum and gas tenures" id 1979b3ba7ce-layer-112 in place of the two current tenure layers.
So the scene once held wells, 2022 water use points and the IAA and LAA
contours directly; they were removed and the story now sends readers to the embedded tools for them. Putting wells and
bores back into one 3D scene (our v2) restores what the scene used to do, with the tools' interactivity.

### 3.3 The time scroll (section 6 embed)
app3d-data.json is the Instant App config, not the scene: `"webscene": "6b9cc47db30a46b7b306950c66997c9a"`,
`"time": true`, `"timeLoop": true`, `"timeExpandAtStart": true`, `"timeVisible": false`, `"timeIntervalUnits":
"weeks"`, `"durationPeriod": "weeks"`, `"snapTime": false`, `"theme": "dark"`, legend top right, time widget bottom
left, layer list bottom right, published 2026-05-19. The scene 6b9cc47d... itself was not downloaded. The org's time
enabled well services (harvest2/layer_meta2.json):
- Prod_well_time_oct_WSL1/0 (IDP_UWIR25_wells_FINAL_XYTableToPoint, 22,591 points): timeInfo startTimeField
  Prod_Start, endTimeField Prod_End, interval 1 year, extent 1994-08-26 to 2067-11-01; fields include Well_Name,
  TENURE_HOLDER_BORE_ID, GasField, Model_Well_Type, Target_Formation, INT_Depth_From, INT_Depth_To, UWIR25_prod_status,
  UWIR25_well_status, scenario; renderer a 4 pt circle rgb(216,201,252) with 0.7 pt black outline.
- Prod_Wells_Time_frames_WSL1/0 (PROD_WELLS_AR23_20231101, 20,591 points): same time fields, extent 1994-12-01 to
  2061-10-13; uniqueValue on FORMATION: BAN rgb(252,184,189), CCK rgb(179,252,183), WCM rgb(179,182,252), other grey.
The reference behaviour for D4 is therefore: a year stepped slider from the mid 1990s to the 2060s, wells appear at
production start and drop out at production end, loop on, slider open on load. Our pack has First_Prod and Last_Prod
for existing wells and csg_start for planned wells, which gives the same motion without those services (the spec says
not to use or mention them).

## 4. The AEM tool (aem.html)

Stack: ArcGIS JS 4.32, dark theme CSS, Font Awesome 6 icons, body background #1a1a1a, accent #42a5ff and #2684ff,
cards rgba(35,35,45,0.98) radius 18, mobile breakpoint 620 px, viewport zoom disabled.

Layers:
- WebScene portal item 0fd2e8fc2f0e4433b2695601c94a2464 (its own layers plus basemap forced to "hybrid").
- VoxelLayer portal item 3cbe5783875c4f23bf079367d65a24cd (the AEM conductivity voxel), added to the scene, popup
  enabled, popupTemplate title "Voxel attributes", fields Conductivity -> "Electrical conductivity (mS/m)" (2 decimal
  places), Voxel.Depth -> "Elevation (mAHD)" (1 place).
- Multipatch layer found in the scene by title "AEM_Tool_multipatch_WSL1" (the flight line transects standing as
  curtains), popup title "Transect information", field Name -> "Survey line". It has PNG attachments (the conductivity
  section image per transect).
- Legend: a fixed custom legend (not the Legend widget), title "Electrical conductivity (mS/m)", vertical bar 170 px:
  #8000FF at 0% (500, top), #FF0000 14%, #E6A100 28%, #FFFF73 42%, #05D800 56%, #77FCE6 70%, #8FBFFC 84%, #0012D1 100%
  (50, bottom); tick labels 500, 400, 300, 200, 100, 50 at 0, 20, 40, 60, 80, 100%.

Two display states (buttons top left: "KML data", "Voxel data" (blinks for 15 s on load), "Reset view", "AEM report
(PDF)" external link; an "i" button opens a Read Me link):
- "KML data" (default, 2D): navigation mode classic, tilt 0 to 180, heading free; multipatch visible; voxel kept
  loaded at opacity 0.01 (invisible but ready); slider card hidden. Hover: hitTest on the multipatch, layerView
  highlight follows the pointer. Click: cyan highlight [0,255,255] for 800 ms, then queryAttachments (image/png) and the
  bottom drawer opens (42vh, min 260 px, rounded top, handle bar) with the section image, fit to width, zoom 1.0 to 3.0
  in 0.33 steps with + and - buttons, drag to pan when zoomed, Escape or the handle closes. Spinners: "Loading
  transect data...", "Loading image...".
- "Voxel data" (3D): navigation mode orbit, tilt 0 to 90; multipatch hidden, highlights cleared, drawer closed; voxel
  opacity 1 and the slider card appears (top 250 px, right 26 px): "Z slice (elevation, mAHD)" with a live readout
  (index mapped linearly from 26.0 m to 396.0 m), "Y slice (N/S)" (VoxelSlice orientation 174, tilt 90, slider
  reversed so left is north), "Vertical exaggeration" 1 to 5 (jumps to 5 on entering 3D, back to 1 in 2D). Spinner
  "Loading voxel...". Camera is kept when switching modes; "Reset view" flies to the scene's initial camera in 1 s.
- Popups dock top right (dockEnabled, breakpoint false). Splash card "About this app": "This interactive tool enables
  the public to view and interact with data from an AEM survey conducted between Dalby and Cecil Plains. Users can
  navigate and click transects to display the geoelectrical conductivity AEM profiles. For advanced subsurface
  visualisation, use the sliders to explore the cross-sections in 3D."

What to take for ch12 "Under the Condamine" and the Cut tab: the two step reveal (plan view first, 3D sliders only on
request), the slider labels "Z slice (elevation, mAHD)" and "Vertical exaggeration", hover highlight then click to open
a bottom drawer, Escape to close, and a fixed legend with units in the title. The voxel and the transect images are
portal items we have not harvested, so our chapter keeps its slice through Cecil Plains and offers "Open the AEM tool"
as the link, with no conductivity colours of our own.

## 5. Recommended Data tab order, grouping and mapping to our overlay keys

Current state (geo3d/index.html View tab, `#overlay-ctls`): checkboxes data-ov cma (checked), tenures, mines, basins,
rivers, highways; csg, tg-planned, wu, reg, tg-allbores; a 1995 to 2025 year slider; csg-style seg operator | basin |
formation. Towns live in the Surroundings block (#tg-towns). overlays.js keys: cma, basins, towns, highways, rivers,
tenures, mines, mineLabels, csg, wu, reg; `set('mines')` in main.js also sets mineLabels. Fill draw order in
redrawFills: basins, cma, tenures, mines (same stacking as the web scene: Basin at the bottom, CMA, then tenures, then
mines and labels on top).

### 5.1 Rows for the new Data tab (D6), in this order
Boundaries (the web scene's "OGIA basemap" group plus Basin)
1. Surat CMA, key `cma`, on by default (on in slides 0 to 2 and story sections 1 to 3). Swatch: blue edge.
2. Basins, key `basins`, off (slide 3 only). Colour key when on: four basins.
3. Towns, key `towns`, on (on in every slide). Move the #tg-towns toggle here and keep its id for the URL state.
4. Highways, key `highways`, off (on in slides 0 to 3).
5. Rivers, key `rivers`, off (never on in the scene; keep it for our cover and ch1 which already use it).

Industry
6. Petroleum and gas tenure, key `tenures`, off. When on: legend by holder with the scene's eleven labels (ADZ, AGL,
   Arrow, Bridgeport, Denison Gas, QGC, OGT, ORIGIN, SANTOS, SENEX, Other). Our HOLDER_COLORS keys are the long names
   the packer maps to ('QGC (Shell)', 'Santos (GLNG)', 'Origin Energy (APLNG)', 'Arrow Energy', 'Senex Energy', ...),
   so the legend text can show the long name with the scene's short label in brackets, or just the long name.
7. Coal mines, key `mines` (+ `mineLabels` switched with it, as slide 2 does). Legend by status (Operational, Proposed,
   Care and maintenance) since we colour by status, not by mine. Labels: the scene shows 7 names and hides "The Range"
   by definition query; our mininglabels pack has all 8, so drop "The Range" when building labels to match (it is not a
   mining tenure polygon in the Mining tenure layer either).

Wells and bores (not in the web scene; mirrors the embedded tools, see waterusecsg.md and boresearch.md)
8. CSG wells, key `csg`: style operator | basin | formation (existing seg), planned wells, 3D depth, size by water.
9. Water supply bores, key `wu`: style aquifer | volume (overlays.styleWu 'formation' | 'volume'), 3D depth.
10. Bore register, key `reg`: affected only | all bores (setRegFilter), style category | purpose, 3D depth.

Display
11. Well size slider (D2 radius 40 to 400 m). The year control leaves this tab for the D4 timeline.

Ground surface stays in the Layers tab as D3 says; the "Hide all" chip turning the surface on reproduces what every
non geology slide of the web scene looks like (imagery with themes on it).

### 5.2 Layer mapping: web scene layer to our key, how each side draws it, and what to change

| web scene layer | our key | web scene drawing | our drawing today (overlays.js) | recommendation |
|---|---|---|---|---|
| Surat cma (basemap group /0) | cma | Extrude 5,000 m #36aaf7 at 0.30; labels off; popup off | white line 2.2 px at 0.9, fill rgba(255,255,255,0.045) | In surface mode add a soft blue fill rgba(54,170,247,0.10) under the white edge so the CMA reads on imagery like the scene; keep the label off; give it the D5 popup (name, declared 2011, area). |
| Basin | basins | 4 extrusions, heights 4,985 to 11,000 m, #fdc16d 0.80, #20d696 0.50, #4fb4e3 0.50, #1f6699 0.57; Mulgildie not drawn | dashed grey line 1.2 px, fills Surat rgba(25,179,166,0.10), Bowen rgba(232,163,61,0.10), others 0.08 grey | Keep our teal and orange (they also colour CSG "by basin" and read on the dark basemap; #1f6699 would not) but raise fill alpha to about 0.25 in surface mode, add Condamine Alluvium and Clarence-Moreton fills, skip Mulgildie like the scene, and use the scene's popup fields (Structure Name, Age, Target formation, Activity, Depth range). |
| Towns (basemap group /1) | towns | 10,000 m cylinder, black bold 11 label with white halo, above right; hidden closer than 1:240,000 | CSS2D labels (major above 5,000 population) | Keep labels (the cylinders exist because the scene has no terrain); add a 2 px dot at the ground point so the label has an anchor; popup name and population (D5). |
| Highways (basemap group /2) | highways | service default; popup off; legend off | line 0xf5ead6 1.1 px at 0.6 | no change; hover name (name, class_desc) is enough. |
| NAT AUS DRAINAGE 1M (basemap group /3) | rivers | off in every slide | line 0x7ec8ff 1.3 px at 0.75 | no change; keep off by default in Explore. |
| Petroleum and gas tenure (1.12) | tenures | Extrude 7,000 m opaque, 11 holder colours (table 1.12), legend labels ADZ ... Other | fill HOLDER_COLORS at 0.42 + white 1 px edges | Keep our palette (two OGIA layers already disagree with each other), raise fill alpha to about 0.6 in surface mode so tenures read like the slide, show the legend whenever on, popup fields in the scene's order: Tenure, Responsible tenure holder, Existing wells, Future wells, Production commencement, Active conventional wells. |
| Mining tenure + MiningTenureLabels | mines + mineLabels | Extrude 5,000 m, one colour per mine (table 1.11); 7 labels white 11 with black halo, above centre | fills by status (Operational rgba(255,99,71,0.75), Proposed rgba(255,171,64,0.55), other rgba(200,120,80,0.6)) + 0xffd7b5 edge; mine labels CSS2D | Keep status colours; always switch labels with the fill; drop "The Range" label; popup: Mine name, Operator name, Mine status, Permit number, Start date, plus permit type and area (ha) from D5. Because mines are small at CMA scale, give ch5 a second beat (or camera move to 229 km from the south like slide 2) where tenures fade and only mines with labels remain: the scene shows them on separate pages. |
| Geology 3D, Hutton, Springbok, Walloon, Precipice, Bandanna | model layers (all), k12, k9, k10, k16, k20 | one formation at a time over a ground at 26% to 50% opacity; popup Uses, Total vol (ML), Rate (ML/yr) (avg.prev_3yr) | Layers tab isolate; no popups on layers | Add the five formation links to ch3 in the scene's order; consider an optional translucent surface (footprint at 0.25 opacity) for geology chapters as the inverse of D3; optional later: a layer popup that aggregates our wu data by formation (bores pumping, ML in 2024, 3 year average) to mirror the formation popups. |
| (removed from scene) PROD WELLS, WU14 Wateruse, IAA and LAA contours | csg, wu, reg | gone from the scene, live in the embedded tools | sprites today, columns in v2 | v2 brings them back into the one scene, with the tools' popups (see the sibling reviews). |

### 5.3 Legend, visibility and camera rules to carry over
- Legend box (#legend) in Explore: show the active key whenever a categorical overlay is on: tenures by holder, mines
  by status, basins (four names), CSG by operator, basin or formation, water bores by aquifer or volume, register by
  category or purpose. Hide it on the plain CMA view. This matches "legendInfo visible" on slides 1 to 9 and the pinned
  legend on story sections 2 to 5.
- Chapter visibility pattern (D7 already says surface for ch1, 5, 6, 7, 8, 10, 11, 13): follow the slide rule of one
  theme per beat, towns always on, highways only on map style beats, CMA off when the theme is basins or geology.
- Cameras: area themes from high and roughly north facing (our 'top' and 'overview'), mines from the south at about a
  third of that height, geology and columns from a low south west oblique (tilt about 73).
- URL state: the story map binds sections to slide ids and the actions are addressable; our `o=` overlay list plus
  `sf=1`, `yr=`, `wr=` give the same shareable "just this" views.
