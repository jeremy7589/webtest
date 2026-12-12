"""Pack harvested OGIA layers into compact web assets for Surat Underground (data pack v3).

Outputs (in OUT):
  overlays.json   polygons/lines/towns in scene km (relative to model centre), attributes, chart aggregates, lookups, provenance
  points.bin.gz   GEO3 container: csg wells, water-use bores, bore register (x,y km + quantised attributes)

v2 adds (every v1 array and lookup is kept, the app reads them):
  csg_inlet0, csg_inlet1, csg_installed (float32 m below ground, 0 unknown), csg_names and csg_hid (UTF-8 joined by
  newline), csg_start (uint16 year a well enters the timeline), csg_target (uint8 geological model layer k),
  wu_vol (uint16 ML x10, 1995..2024), wu_k, wu_sub, reg_k, reg_sub, the aggregates wuPumpingByYear, csgProducingByYear,
  csgPlannedByStart and the lookups kByWuFormation, kByRegFormation, subByName.
v3 adds (every v2 array and lookup is kept): the register fields the bore search tool shows, reg_iaa_date and
  reg_laa_date (uint16 year x 12 + month, 0 for the sentinel dates, 65535 for years beyond 2998), reg_baseline and
  reg_boreassess (uint8 1 = "Yes"), reg_review, reg_secondary and reg_comment (uint16 indexes into the lookups
  reviewComments, secondaryFormations and aquiferComments, 0 = none), reg_rule (uint8 index into lookups.rules, 0 = none),
  the lookups regCats (alias of cat), the IAA and LAA impact area contours per formation (overlays.json "contours", scene
  km simplified to about 100 m) and the aggregates regCountsByCat (the four map categories) and regPresets (the seven
  QA preset counts).
"""
import json, gzip, math, os, sys, datetime, collections, time
import numpy as np
from pyproj import Transformer

T0 = time.time()
H, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
CX, CY = 780500.3, 7120251.5  # model centre (metres MGA55) from surat3d manifest
tr = Transformer.from_crs('EPSG:4326', 'EPSG:28355', always_xy=True)
def km(lon, lat):
    x, y = tr.transform(lon, lat); return (x - CX) / 1000, (y - CY) / 1000
def load(n): return json.load(open(f'{H}/{n}.json'))['features']
def rings_km(geom, prec=2):
    out = []
    polys = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
    for poly in polys:
        rr = []
        for ring in poly:
            pts = [km(*c[:2]) for c in ring]
            rr.append([[round(x, prec), round(y, prec)] for x, y in pts])
        out.append(rr)
    return out
def rings_raw(geom):
    """Unrounded rings as float64 arrays (n, 2) in scene km, one list per polygon part, for point in polygon tests."""
    out = []
    polys = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
    for poly in polys:
        out.append([np.array([km(*c[:2]) for c in ring], np.float64) for ring in poly])
    return out
def lines_km(geom, prec=2):
    ls = geom['coordinates'] if geom['type'] == 'MultiLineString' else [geom['coordinates']]
    return [[[round(x, prec), round(y, prec)] for x, y in (km(*c[:2]) for c in line)] for line in ls]
def simplify(pts, tol):
    """Douglas-Peucker on an (n, 2) array; keeps the end points and every vertex further than tol from the chord."""
    n = len(pts)
    if n < 3: return pts
    keep = np.zeros(n, bool); keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        a, b = stack.pop()
        if b <= a + 1: continue
        seg = pts[a:b + 1]; p0 = pts[a]; d = pts[b] - p0; L = math.hypot(d[0], d[1])
        if L < 1e-12: dist = np.hypot(seg[:, 0] - p0[0], seg[:, 1] - p0[1])
        else: dist = np.abs(d[0] * (seg[:, 1] - p0[1]) - d[1] * (seg[:, 0] - p0[0])) / L
        i = int(np.argmax(dist[1:-1])) + 1
        if dist[i] > tol: keep[a + i] = True; stack.append((a, a + i)); stack.append((a + i, b))
    return pts[keep]
def ym(s, sentinels=()):
    """Date string 'YYYY-MM-DD' (or epoch ms) -> year x 12 + month (uint16); 0 for empty or sentinel dates, 65535 beyond 2998."""
    if s is None or s == '': return 0
    if isinstance(s, (int, float)): s = datetime.datetime.fromtimestamp(s / 1000, datetime.timezone.utc).strftime('%Y-%m-%d')
    s = str(s).strip()
    if s[:10] in sentinels: return 0
    try: y = int(s[:4]); mth = int(s[5:7])
    except Exception: return 0
    if y > 2998: return 65535
    if not (1 <= mth <= 12): mth = 1
    return y * 12 + mth
XMIN, XMAX, YMIN, YMAX = (551000 - CX) / 1000 - 120, (1010000 - CX) / 1000 + 120, (6795500 - CY) / 1000 - 120, (7445000 - CY) / 1000 + 120
def inside(x, y): return XMIN <= x <= XMAX and YMIN <= y <= YMAX

# --- point in polygon (numpy ray casting, even odd rule over all rings so holes are honoured) ----------
def points_in_ring(px, py, ring):
    """Boolean mask of points (px, py) inside one closed ring (m, 2); vectorised over edges x points."""
    if len(ring) < 4: return np.zeros(len(px), bool)
    if not np.allclose(ring[0], ring[-1]): ring = np.vstack([ring, ring[:1]])
    ax, ay = ring[:-1, 0][:, None], ring[:-1, 1][:, None]
    bx, by = ring[1:, 0][:, None], ring[1:, 1][:, None]
    straddle = (ay > py[None, :]) != (by > py[None, :])
    with np.errstate(divide='ignore', invalid='ignore'):
        xint = ax + (py[None, :] - ay) * (bx - ax) / (by - ay)
    cross = straddle & (px[None, :] < xint)
    return (cross.sum(axis=0) % 2) == 1
def points_in_polygon(px, py, parts):
    """parts: list of polygon parts, each a list of rings (outer first, then holes). Even odd over every ring."""
    allpts = np.vstack([r for part in parts for r in part])
    xmin, ymin = allpts.min(axis=0); xmax, ymax = allpts.max(axis=0)
    cand = np.nonzero((px >= xmin) & (px <= xmax) & (py >= ymin) & (py <= ymax))[0]
    out = np.zeros(len(px), bool)
    if len(cand) == 0: return out
    acc = np.zeros(len(cand), bool)
    for part in parts:
        for ring in part: acc ^= points_in_ring(px[cand], py[cand], ring)
    out[cand] = acc
    return out

# --- formation name -> geological model layer k and sub interval code -------------------------------------
# sub: 0 whole layer, 1 upper half, 2 lower half, 3 top third, 4 middle third, 5 bottom third
SUB_LABELS = ['whole layer', 'upper half', 'lower half', 'top third', 'middle third', 'bottom third']
K_MAP = {
    'Main Range Volcanics': (1, 0), 'Condamine Alluvium': (1, 0), 'Other Alluvium': (1, 0), 'Other Basalts': (1, 0), 'Cenozoic Sediments': (1, 0),
    'Upper Cretaceous formations': (2, 0), 'Wallumbilla Formation': (3, 0), 'Bungil Formation': (4, 0), 'Mooga Sandstone': (5, 0),
    'Orallo Formation': (6, 0), 'Gubberamunda Sandstone': (7, 0), 'Westbourne Formation': (8, 0),
    'Springbok Sandstone': (9, 0), 'Upper Springbok Sandstone': (9, 1), 'Lower Springbok Sandstone': (9, 2),
    'Walloon Coal Measures': (10, 0), 'Walloon Coal Measures NPZ': (10, 0), 'Upper Juandah Coal Measures': (10, 3), 'Lower Juandah Coal Measures': (10, 4), 'Taroom Coal Measures': (10, 5),
    'Durabilla Formation': (11, 0), 'Hutton Sandstone': (12, 0), 'Upper Hutton Sandstone': (12, 1), 'Lower Hutton Sandstone': (12, 2),
    'Upper Evergreen Formation': (13, 0), 'Evergreen Formation': (13, 0), 'Boxvale Sandstone Member': (14, 0), 'Lower Evergreen Formation': (15, 0),
    'Precipice Sandstone': (16, 0), 'Moolayember Formation': (17, 0), 'Clematis Group': (18, 0), 'Rewan Group': (19, 0),
    'Bandanna Formation': (20, 0), 'Bandanna Formation NPZ': (20, 0), 'Upper Bandanna Formation': (20, 1), 'Lower Bandanna Formation': (20, 2),
    'Upper & Lower Permian': (21, 0), 'Upper Permian': (21, 0), 'Lower Permian': (21, 0), 'Cattle Creek Formation': (21, 0),
    'Upper Cattle Creek Formation': (21, 0), 'Lower Cattle Creek Formation': (21, 0), 'Cattle Creek Formation NPZ': (21, 0),
    'Metamorphic/igneous/old basement rocks': (21, 0),
}
def k_sub(name):
    return K_MAP.get(name, (255, 0))
# CSG target formation (OGIA_PROD_) -> geological model layer k. The six named in the spec first; the rare units in the
# service are mapped to the model layer that holds them (Showgrounds Sandstone is the basal Clematis Group unit; Tinowon,
# Reid Dome Beds and Timbury Hills sit below the Bandanna in the undivided lower Bowen; Scotia Coal Member is Bandanna).
TARGET_K = {'Walloon Coal Measures': 10, 'Bandanna Formation': 20, 'Cattle Creek Formation': 21, 'Precipice Sandstone': 16, 'Clematis Group': 18, 'Evergreen Formation': 13,
            'Showgrounds Sandstone': 18, 'Tinowon Sand': 21, 'Rewan Group': 19, 'Moolayember Formation': 17, 'SBK': 9, 'Reid Dome Beds': 21, 'Boxvale Sandstone': 14,
            'Scotia Coal Member': 20, 'ORA': 6, 'Hutton Sandstone': 12, 'Timbury Hills Formation': 21, 'Wallumbilla Formation': 3}

ov = {'crs': 'scene km relative to model centre (EPSG:28355 E %.1f N %.1f)' % (CX, CY), 'generated': datetime.date.today().isoformat(), 'version': 2, 'sources': {}}
SRC = 'https://services1.arcgis.com/HrMiNYsSqqPpLTDE/arcgis/rest/services'

# --- polygons -------------------------------------------------------------
cma = load('cma')[0]; ov['cma'] = {'rings': rings_km(cma['geometry'])}; ov['sources']['cma'] = f'{SRC}/OGIA_Basemap_WFL1/FeatureServer/0'
ov['basins'] = [{'name': f['properties']['STRUCT_NAME'], 'age': f['properties']['AGE'], 'target': f['properties']['Targetformation'], 'activity': f['properties']['Activity'], 'depth': f['properties']['Depthrange'], 'rings': rings_km(f['geometry'], 2)} for f in load('basins')]
ov['sources']['basins'] = f'{SRC}/basin_QLD/FeatureServer/0'
HOLDER = {'QGC': 'QGC (Shell)', 'SANTOS': 'Santos (GLNG)', 'ORIGIN': 'Origin Energy (APLNG)', 'ARROW': 'Arrow Energy', 'SENEX': 'Senex Energy', 'ADZ Energy': 'ADZ Energy', 'Denison Gas': 'Denison Gas', 'OGT': 'OGT', 'Bridgeport Energy': 'Bridgeport Energy', 'AGL': 'AGL', 'Other': 'Other'}
tenure_feats = load('pgtenure')
ov['tenures'] = [{'id': i, 'holder': HOLDER.get(f['properties']['Responsible_tenure_Holder'], f['properties']['Responsible_tenure_Holder']), 'tenure': f['properties']['Tenure'], 'existing': f['properties'].get('Existing_wells') or 0, 'future': f['properties'].get('Future_wells') or 0, 'conventional': f['properties'].get('Active_conventional_wells') or 0, 'start': f['properties'].get('Production_commencement'), 'rings': rings_km(f['geometry'])} for i, f in enumerate(tenure_feats)]
ov['sources']['tenures'] = f'{SRC}/petroleum_replace_WFL1/FeatureServer/0 (PG_Tenure_SM_UWIR2025)'
ov['mines'] = [{'project': f['properties']['Project_Name'], 'mine': f['properties']['MineName'], 'status': f['properties']['OGIA_MineStatus'], 'operator': f['properties']['OGIA_OperatorName'], 'permit': f['properties']['permitname'] or f['properties']['Label'], 'type': f['properties']['permittype'], 'start': f['properties']['StartDate'], 'ha': f['properties']['shapeareahectares'], 'rings': rings_km(f['geometry'], 3)} for f in load('mining')]
ov['sources']['mines'] = f'{SRC}/Mining_tenure_oct_2025_WFL1/FeatureServer/0 (Mining_tenure_UWIR2025)'
# mine label points
ml = []
for f in load('mininglabels'):
    x, y = km(*f['geometry']['coordinates'][:2]); ml.append({'name': f['properties']['Name'], 'x': round(x, 2), 'y': round(y, 2)})
ov['mineLabels'] = ml

# --- lines ----------------------------------------------------------------
def clip_lines(feats, name_key, extra=None):
    out = []
    for f in feats:
        if not f.get('geometry'): continue
        for line in lines_km(f['geometry']):
            if not any(inside(x, y) for x, y in line): continue
            d = {'name': f['properties'].get(name_key), 'pts': line}
            if extra: d.update({k: f['properties'].get(v) for k, v in extra.items()})
            out.append(d)
    return out
ov['highways'] = clip_lines(load('highways'), 'name', {'cls': 'class_desc'})
ov['rivers'] = clip_lines(load('drainage'), 'NAME', {'perennial': 'PERENNIAL', 'basin': 'BASIN_NAME'})
ov['sources']['highways'] = f'{SRC}/OGIA_Basemap_WFL1/FeatureServer/2'; ov['sources']['rivers'] = f'{SRC}/OGIA_Basemap_WFL1/FeatureServer/3'

# --- towns ----------------------------------------------------------------
towns = []
for f in load('towns'):
    x, y = km(*f['geometry']['coordinates'][:2])
    if inside(x, y): towns.append({'name': f['properties']['name'], 'pop': f['properties'].get('population'), 'x': round(x, 2), 'y': round(y, 2)})
ov['towns'] = towns; ov['sources']['towns'] = f'{SRC}/OGIA_Basemap_WFL1/FeatureServer/1'

# --- IAA and LAA impact area contours per formation (v3) --------------------------------------
# One entry per formation and category, in the order and colours of the bore search tool's drawer; lines are flat
# [x, y, x, y, ...] arrays in scene km, simplified to about 100 m so the 24 features stay small.
CONTOUR_ORDER = ['CA', 'MRV', 'USBK', 'LSBK', 'UJCM', 'LJCM', 'TCM', 'HUT', 'PCP', 'CLM', 'BAN', 'CCK']
CONTOUR_COLORS = {'CA': '#FFC90E', 'MRV': '#B85117', 'USBK': '#E6B4D6', 'LSBK': '#D68ACF', 'UJCM': '#777777', 'LJCM': '#999999', 'TCM': '#AAAAAA', 'HUT': '#8DD9D9', 'PCP': '#00AEEF', 'CLM': '#DD8129', 'BAN': '#465069', 'CCK': '#E897B1'}
contours = []; cv_in = 0; cv_out = 0
try:
    cfeats = load('contours_iaa_laa')
    for f in cfeats:
        p = f['properties']; g = f['geometry']
        if not g: continue
        code = p.get('Formation_code') or p.get('Formation'); cat = (p.get('Impact_category') or '').strip().upper()
        raw = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
        lines = []
        for line in raw:
            pts = np.array([km(*c[:2]) for c in line], np.float64); cv_in += len(pts)
            if len(pts) < 2: continue
            s = simplify(pts, 0.1); cv_out += len(s)
            lines.append([round(float(v), 2) for xy in s for v in xy])
        contours.append({'formation': p.get('Formation') or code, 'code': code, 'full': p.get('Formation_full') or code, 'cat': cat, 'color': CONTOUR_COLORS.get(code, '#cccccc'), 'lines': lines})
    key = lambda c: (CONTOUR_ORDER.index(c['code']) if c['code'] in CONTOUR_ORDER else 99, 0 if c['cat'] == 'IAA' else 1)
    contours.sort(key=key)
    unknown = [c['code'] for c in contours if c['code'] not in CONTOUR_ORDER]
    if unknown: print('  contour note: codes outside the drawer order', unknown)
    ov['sources']['contours'] = f'{SRC}/bores_sm_export_20251110/FeatureServer/1 (IAA and LAA impact areas by formation, UWIR 2025)'
except FileNotFoundError:
    print('  contour note: harvest/contours_iaa_laa.json missing, no contours packed')
ov['contours'] = contours
print(f'[{time.time() - T0:.0f}s] polygons, lines and towns packed; contours {len(contours)} entries, vertices {cv_in} -> {cv_out} after 100 m simplification', flush=True)

# --- points: CSG wells ----------------------------------------------------
w = load('csgwells'); YRS = list(range(1995, 2026))
OPS = ['SANTOS', 'ORIGIN', 'QGC', 'ARROW', 'SENEX', 'AGL', 'ARMOUR', 'BRIDGEPORT']
BASINS = ['SURAT', 'BOWEN', 'BASEMENT', None]
FORMS = ['Walloon Coal Measures', 'Bandanna Formation', 'Cattle Creek Formation', 'Precipice Sandstone', 'Clematis Group', 'Evergreen Formation']
n = len(w)
cx_ = np.zeros(n, np.float32); cy_ = np.zeros(n, np.float32)
cop = np.zeros(n, np.uint8); cbas = np.zeros(n, np.uint8); cform = np.zeros(n, np.uint8); cplan = np.zeros(n, np.uint8); cpet = np.zeros(n, np.uint8)
cfirst = np.zeros(n, np.uint16); clast = np.zeros(n, np.uint16); csum = np.zeros(n, np.float32); cdepth = np.zeros(n, np.float32)
cvol = np.zeros((n, len(YRS)), np.uint16)  # 0.1 ML units
# v3.1: OGIA's Current_rate (the mean of VOL_2022 to VOL_2024, ML per year) kept exact, NaN where the service has none;
# the 0.1 ML quantisation of cvol would move two thirds of the wells at two decimals
ccur = np.full(n, np.nan, np.float32)
# v2
cinl0 = np.zeros(n, np.float32); cinl1 = np.zeros(n, np.float32); cinst = np.zeros(n, np.float32)
cstart = np.zeros(n, np.uint16); ctarget = np.full(n, 255, np.uint8)
cnames = []; chid = []
stats = collections.Counter()
for i, f in enumerate(w):
    p = f['properties']; x, y = km(*f['geometry']['coordinates'][:2]); cx_[i] = x; cy_[i] = y
    cop[i] = OPS.index(p['TENURE_HOL']) if p['TENURE_HOL'] in OPS else 255
    cbas[i] = BASINS.index(p.get('OGIA_BASIN')) if p.get('OGIA_BASIN') in BASINS else 3
    cform[i] = FORMS.index(p['OGIA_PROD_']) if p['OGIA_PROD_'] in FORMS else 255
    cplan[i] = 1 if p['Model_Well_Type'] == 'Planned' else 0
    cpet[i] = 1 if p['OGIA_PET_TYPE'] == 'Conventional P&G' else 0
    cfirst[i] = int(p['First_Prod'] or 0); clast[i] = int(p['Last_Prod'] or 0); csum[i] = p.get('SUMVOLUME') or 0
    cur = p.get('Current_rate')
    if cur is not None: ccur[i] = cur
    dep = p.get('BORE_DEPTH') or 0
    if dep < 0: stats['depth sentinel (negative) set to 0'] += 1; dep = 0   # one well carries -999
    cdepth[i] = dep
    for j, yv in enumerate(YRS):
        v = p.get(f'VOL_{yv}')
        if v and v > 0: cvol[i, j] = min(65535, int(round(v * 10)))
    # v2: production interval (m below ground), installed depth, names, target layer
    a = p.get('OGIA_INLET_FROM'); b = p.get('OGIA_INLET_TO')
    a = float(a) if a is not None and a >= 0 else 0.0; b = float(b) if b is not None and b >= 0 else 0.0
    if a > 0 and b > 0 and b < a: a, b = b, a; stats['inlet from/to swapped (to < from)'] += 1
    cinl0[i] = a; cinl1[i] = b
    inst = p.get('INSTALLED_DEPTH') or 0; cinst[i] = inst if inst > 0 else 0
    nm = (p.get('BORE_NAME') or '').replace('\n', ' ').strip(); cnames.append(nm)
    hid = (p.get('TENURE_HOLDER_BORE_ID') or '').replace('\n', ' ').strip(); chid.append(hid if hid and hid != nm else '')
    tk = TARGET_K.get(p.get('OGIA_PROD_'))
    if tk is None: stats[f'target unmapped: {p.get("OGIA_PROD_")}'] += 1
    else: ctarget[i] = tk
    if cplan[i] == 0: cstart[i] = cfirst[i]   # existing wells: first production year (0 when OGIA has no production record)
print(f'[{time.time() - T0:.0f}s] csg wells read: {n}; names {sum(len(s.encode()) for s in cnames)} bytes, holder ids {sum(1 for s in chid if s)} differ from the name')
for k2, v2 in sorted(stats.items()): print('  csg note:', k2, v2)

# planned wells enter the timeline at their tenure's production commencement (point in polygon in scene km)
plan_idx = np.nonzero(cplan == 1)[0]
PX = cx_[plan_idx].astype(np.float64); PY = cy_[plan_idx].astype(np.float64)
tenure_year = np.zeros(len(plan_idx), np.int32); tenure_hits = np.zeros(len(plan_idx), np.int32); tenure_of = np.full(len(plan_idx), -1, np.int32)
for ti, f in enumerate(tenure_feats):
    yr = f['properties'].get('Production_commencement')
    mask = points_in_polygon(PX, PY, rings_raw(f['geometry']))
    hit = np.nonzero(mask)[0]
    if len(hit) == 0: continue
    tenure_hits[hit] += 1
    if yr:
        yr = int(yr)
        take = (tenure_year[hit] == 0) | (yr < tenure_year[hit])   # earliest commencement wins where tenures overlap
        tenure_year[hit[take]] = yr; tenure_of[hit[take]] = ti
    else:
        take = tenure_of[hit] < 0; tenure_of[hit[take]] = ti
no_tenure = int((tenure_hits == 0).sum()); multi = int((tenure_hits > 1).sum()); no_year = int(((tenure_hits > 0) & (tenure_year == 0)).sum())
# a planned well is by definition not producing in the 2025 data, so a tenure that commenced earlier still gives 2026
cstart_plan = np.where(tenure_year > 0, np.maximum(tenure_year, 2026), 2030).astype(np.uint16)
cstart[plan_idx] = cstart_plan
print(f'[{time.time() - T0:.0f}s] planned wells {len(plan_idx)}: in no tenure {no_tenure} (start 2030), in a tenure without a commencement year {no_year} (2030), in more than one tenure {multi}')
print('  raw tenure commencement years of planned wells:', sorted(collections.Counter(int(v) for v in tenure_year if v).items()))
print('  csg_start distribution (planned):', sorted(collections.Counter(int(v) for v in cstart_plan).items()))
print('  csg_start distribution (existing, 0 = no production record):', sorted(collections.Counter(int(v) for v in cstart[cplan == 0]).items()))
print('  csg_target distribution:', sorted(collections.Counter(int(v) for v in ctarget).items()))

# --- points: water-use bores -----------------------------------------------
b = load('wubores')
WF = [k for k, _ in collections.Counter(f['properties']['FORMATION'] for f in b).most_common()]
m = len(b)
WU_Y0, WU_Y1 = 1995, 2024; WU_YRS = list(range(WU_Y0, WU_Y1 + 1))
bx = np.zeros(m, np.float32); by = np.zeros(m, np.float32); bform = np.zeros(m, np.uint8); bstat = np.zeros(m, np.uint8); bml = np.zeros(m, np.float32); brate = np.zeros(m, np.float32); byr0 = np.zeros(m, np.uint16); byr1 = np.zeros(m, np.uint16); brn = np.zeros(m, np.uint32)
wvol = np.zeros((m, len(WU_YRS)), np.uint16)  # 0.1 ML units, 1995..2024
wk = np.zeros(m, np.uint8); wsub = np.zeros(m, np.uint8)
WSTAT = ['EX', 'AD', 'AU', 'CF', 'PR', 'LR']
wu_by_year_form = collections.defaultdict(lambda: np.zeros(2025 - 1960, np.float64))
wu_cnt_raw = np.zeros(len(WU_YRS), np.int64); wu_ml_raw = np.zeros(len(WU_YRS), np.float64)   # exact per year figures from the raw values
wu_clamped = 0; wu_floored = 0; wu_unmapped = collections.Counter()
for i, f in enumerate(b):
    p = f['properties']; x, y = km(*f['geometry']['coordinates'][:2]); bx[i] = x; by[i] = y
    bform[i] = WF.index(p['FORMATION']); bstat[i] = WSTAT.index(p['BORE_STATUS']) if p['BORE_STATUS'] in WSTAT else 255
    bml[i] = p.get('ML_Bore') or 0; brate[i] = p.get('Rate__avg_prev_3yr_') or 0; byr0[i] = int(p.get('YEAR_min') or 0); byr1[i] = int(p.get('YEAR_max') or 0); brn[i] = int(p['RN'] or 0)
    kk, ss = k_sub(p['FORMATION']); wk[i] = kk; wsub[i] = ss
    if kk == 255: wu_unmapped[p['FORMATION']] += 1
    arr = wu_by_year_form[p['FORMATION']]
    for j, yv in enumerate(range(1960, 2025)):
        v = p.get(f'Vol_{yv}')
        if v:
            arr[j] += v
            if yv >= WU_Y0 and v > 0:
                jj = yv - WU_Y0; wu_cnt_raw[jj] += 1; wu_ml_raw[jj] += v
                q = int(round(v * 10))
                if q < 1: q = 1; wu_floored += 1   # keep any pumping visible: volumes under 0.05 ML are stored as 0.1 ML
                if q > 65535: wu_clamped += 1; q = 65535
                wvol[i, jj] = q
print(f'[{time.time() - T0:.0f}s] water use records {m}; wu_vol clamped {wu_clamped}, floored to 0.1 ML {wu_floored}; unmapped formations {dict(wu_unmapped)}')

# --- points: bore register --------------------------------------------------
r = load('bores')
CAT = ['Not listed', 'IAA (UWIR 2025)', 'LAA (UWIR 2025)', 'IAA (Previous UWIR) net', 'LAA (Previous UWIR)']
IMP = [k for k, _ in collections.Counter(f['properties']['UWIR25_impact_status'] for f in r).most_common()]
MGA = [None, 'Finalised MGA', 'In negotiations', 'Not triggered', 'Not commenced']
PURP = ['Stock and domestic', 'Agriculture', 'not specified', 'Town water supply', 'Industrial', 'P&G Ex.']
BSTAT = ['Existing', 'Abandoned and destroyed', 'Abandoned but usable', 'Could not be found', 'PR', 'LR', None]
RF = [k for k, _ in collections.Counter(f['properties']['Dominant_Formation'] for f in r).most_common()]
CONF = ['High', 'Medium', 'Low', None]
U21 = ['Not predicted to be impacted', 'Net IAA bore (previous UWIR)', 'LAA bore', 'IAA bore UWIR 2025']
k = len(r)
rx = np.zeros(k, np.float32); ry = np.zeros(k, np.float32); rrn = np.zeros(k, np.uint32); rcat = np.zeros(k, np.uint8); rimp = np.zeros(k, np.uint8); rmga = np.zeros(k, np.uint8); rpur = np.zeros(k, np.uint8); rst = np.zeros(k, np.uint8); rform = np.zeros(k, np.uint8); rconf = np.zeros(k, np.uint8); ru21 = np.zeros(k, np.uint8)
riaa = np.zeros(k, np.uint16); rlaa = np.zeros(k, np.uint16)  # drawdown fractions x100
rdrill = np.zeros(k, np.uint16)
rk = np.zeros(k, np.uint8); rsub = np.zeros(k, np.uint8)
# v3: the fields the bore search tool shows. Text fields are dictionary coded (0 = none); the lookups hold the texts
# most common first, so the UI can show the frequent ones without scanning.
def texts_of(field, order='common'):
    c = collections.Counter(str(f['properties'][field]).strip() for f in r if f['properties'].get(field) not in (None, ''))
    return [''] + ([t for t, _ in c.most_common()] if order == 'common' else sorted(c))
REVIEW = texts_of('Annual_review_2024_status'); SECOND = texts_of('Secondary_Formations', 'sorted'); ACOMM = texts_of('Aquifer_comment')
RULES = ['None'] + sorted({str(f['properties']['RULE_']) for f in r if f['properties'].get('RULE_') not in (None, '')})
assert len(RULES) < 256 and len(REVIEW) < 65536 and len(SECOND) < 65536 and len(ACOMM) < 65536
riaad = np.zeros(k, np.uint16); rlaad = np.zeros(k, np.uint16); rbase = np.zeros(k, np.uint8); rassess = np.zeros(k, np.uint8)
rrev = np.zeros(k, np.uint16); rsec = np.zeros(k, np.uint16); rcom = np.zeros(k, np.uint16); rrule = np.zeros(k, np.uint8)
IAA_SENTINELS = ('1990-01-01',); LAA_SENTINELS = ('1995-01-31', '1990-01-01')
reg_unmapped = collections.Counter(); date_stats = collections.Counter()
def idx_of(lst, v):
    if v in (None, ''): return 0
    s = str(v).strip(); return lst.index(s) if s in lst else 0
for i, f in enumerate(r):
    p = f['properties']; x, y = km(*f['geometry']['coordinates'][:2]); rx[i] = x; ry[i] = y
    rrn[i] = int(p['RN'] or 0); rcat[i] = CAT.index(p['UWIR25_cat']) if p['UWIR25_cat'] in CAT else 255; rimp[i] = IMP.index(p['UWIR25_impact_status'])
    rmga[i] = MGA.index(p.get('MGA_status')) if p.get('MGA_status') in MGA else 255; rpur[i] = PURP.index(p['Bore_purpose']) if p['Bore_purpose'] in PURP else 255
    rst[i] = BSTAT.index(p.get('Bore_status')) if p.get('Bore_status') in BSTAT else 255; rform[i] = RF.index(p['Dominant_Formation']); rconf[i] = CONF.index(p.get('Aquifer_confidence')) if p.get('Aquifer_confidence') in CONF else 3
    ru21[i] = U21.index(p['UWIR_2021_category']) if p['UWIR_2021_category'] in U21 else 255
    riaa[i] = min(65535, int(round((p.get('IAA') or 0) * 100))); rlaa[i] = min(65535, int(round((p.get('LAA') or 0) * 100)))
    dd = p.get('Drilled_date') or ''
    try: rdrill[i] = int(dd[:4]) if dd[:4].isdigit() else 0
    except Exception: rdrill[i] = 0
    kk, ss = k_sub(p['Dominant_Formation']); rk[i] = kk; rsub[i] = ss
    if kk == 255: reg_unmapped[str(p['Dominant_Formation'])] += 1
    # v3
    riaad[i] = ym(p.get('IAA_trigger_date'), IAA_SENTINELS); rlaad[i] = ym(p.get('LAA_max_date'), LAA_SENTINELS)
    if riaad[i]: date_stats['iaa dated'] += 1
    if rlaad[i] == 65535: date_stats['laa beyond 2998'] += 1
    elif rlaad[i]: date_stats['laa dated'] += 1
    rbase[i] = 1 if str(p.get('Baseline_assessment_submitted') or '').strip().lower() == 'yes' else 0
    rassess[i] = 1 if str(p.get('Bore_assessment_submitted') or '').strip().lower() == 'yes' else 0
    rrev[i] = idx_of(REVIEW, p.get('Annual_review_2024_status')); rsec[i] = idx_of(SECOND, p.get('Secondary_Formations')); rcom[i] = idx_of(ACOMM, p.get('Aquifer_comment'))
    rrule[i] = idx_of(RULES, p.get('RULE_'))
print(f'[{time.time() - T0:.0f}s] register bores {k}; unmapped formations {dict(reg_unmapped)}')
print(f'  v3 register fields: review comments {len(REVIEW) - 1} distinct ({int((rrev > 0).sum())} bores), secondary formations {len(SECOND) - 1} distinct ({int((rsec > 0).sum())} bores), aquifer comments {len(ACOMM) - 1} distinct ({int((rcom > 0).sum())} bores), rules {len(RULES) - 1} ({int((rrule > 0).sum())} bores), baseline yes {int(rbase.sum())}, bore assessment yes {int(rassess.sum())}, dates {dict(date_stats)}')
print('  aquifer comment texts:', [t[:80] for t in ACOMM[1:]])
print('  UWIR25_cat check:', {CAT[i]: int((rcat == i).sum()) for i in range(len(CAT))}, 'unmapped', int((rcat == 255).sum()))

# --- aggregates for charts ---------------------------------------------------
agg = {}
agg['csgVolumeByYear'] = {'years': YRS, 'surat': [round(float(cvol[cbas == 0, j].sum()) / 10) for j in range(len(YRS))], 'bowen': [round(float(cvol[cbas == 1, j].sum()) / 10) for j in range(len(YRS))], 'total': [round(float(cvol[:, j].sum()) / 10) for j in range(len(YRS))]}
agg['csgVolumeByOperator2024'] = {OPS[o]: round(float(cvol[cop == o, YRS.index(2024)].sum()) / 10) for o in range(len(OPS))}
cum_s, cum_b = [], []
for yv in YRS:
    cum_s.append(int(((cfirst <= yv) & (cfirst > 0) & (cbas == 0) & (cplan == 0)).sum())); cum_b.append(int(((cfirst <= yv) & (cfirst > 0) & (cbas == 1) & (cplan == 0)).sum()))
agg['csgWellsCumulative'] = {'years': YRS, 'surat': cum_s, 'bowen': cum_b, 'existingTotal': int((cplan == 0).sum()), 'plannedTotal': int((cplan == 1).sum())}
agg['csgWellsByOperator'] = {OPS[o]: {'existing': int(((cop == o) & (cplan == 0)).sum()), 'planned': int(((cop == o) & (cplan == 1)).sum())} for o in range(len(OPS))}
agg['csgCumulativeML'] = round(float(csum.sum()))
agg['wuVolumeByYear'] = {'years': list(range(1960, 2025)), 'total': [round(float(sum(a[j] for a in wu_by_year_form.values()))) for j in range(2025 - 1960)]}
top = sorted(wu_by_year_form.items(), key=lambda kv: -kv[1][-6:-1].sum())[:8]
agg['wuVolumeByYearTopFormations'] = {name: [round(float(v)) for v in arr] for name, arr in top}
agg['wuMLByFormation'] = {WF[i]: round(float(bml[bform == i].sum())) for i in range(len(WF))}
agg['wuBoreCount'] = int(len(set(brn.tolist()))); agg['wuRecordCount'] = m
agg['boreCounts'] = {'total': k, 'byCat': {CAT[i]: int((rcat == i).sum()) for i in range(len(CAT))}, 'byImpact': {IMP[i]: int((rimp == i).sum()) for i in range(len(IMP))}, 'byMGA': {str(MGA[i]): int((rmga == i).sum()) for i in range(len(MGA))}, 'byPurpose': {PURP[i]: int((rpur == i).sum()) for i in range(len(PURP))}, 'byU21': {U21[i]: int((ru21 == i).sum()) for i in range(len(U21))}, 'byStatus': {str(BSTAT[i]): int((rst == i).sum()) for i in range(len(BSTAT))}}
agg['tenureWells'] = {'existing': int(sum(t['existing'] for t in ov['tenures'])), 'future': int(sum(t['future'] for t in ov['tenures'])), 'conventional': int(sum(t['conventional'] for t in ov['tenures']))}
agg['mines'] = sorted({(mn['project'], mn['status'], mn['operator']) for mn in ov['mines']})
# v2 timeline aggregates. Counts and totals come from the raw service values (the published figures); the packed
# wu_vol array reproduces the counts exactly and the totals to within the 0.1 ML quantisation.
agg['wuPumpingByYear'] = {'years': WU_YRS, 'bores': [int(c) for c in wu_cnt_raw], 'ml': [round(float(v)) for v in wu_ml_raw],
                          'note': 'records (bore and aquifer) with a volume above zero that year; ML from the service values'}
existing = (cplan == 0) & (cfirst > 0)
agg['csgProducingByYear'] = {'years': YRS, 'wells': [int((existing & (cfirst <= yv) & ((clast >= yv) | (clast == 0))).sum()) for yv in YRS], 'partialYear': 2025,
                             'note': 'existing wells with First_Prod <= year and Last_Prod >= year (or none); 2025 is a partial year in the November 2025 snapshot'}
PLAN_YRS = list(range(2026, 2061))
agg['csgPlannedByStart'] = {'years': PLAN_YRS, 'cumulative': [int((cstart_plan <= yv).sum()) for yv in PLAN_YRS], 'total': int(len(plan_idx)), 'noTenure': no_tenure,
                            'note': 'planned wells whose start year (tenure production commencement, at least 2026; 2030 outside any tenure) is <= year'}
arr_cnt = [int((wvol[:, j] > 0).sum()) for j in range(len(WU_YRS))]; arr_ml = [round(float(wvol[:, j].astype(np.float64).sum()) / 10) for j in range(len(WU_YRS))]
print(f'  wuPumpingByYear 1995: {agg["wuPumpingByYear"]["bores"][0]} bores {agg["wuPumpingByYear"]["ml"][0]} ML; 2024: {agg["wuPumpingByYear"]["bores"][-1]} bores {agg["wuPumpingByYear"]["ml"][-1]} ML')
print(f'  from the packed wu_vol array: 1995 {arr_cnt[0]} bores {arr_ml[0]} ML; 2024 {arr_cnt[-1]} bores {arr_ml[-1]} ML (count must match, ML within quantisation)')
print(f'  csgProducingByYear 2005/2015/2024/2025: {[agg["csgProducingByYear"]["wells"][YRS.index(y)] for y in (2005, 2015, 2024, 2025)]}')
print(f'  csgPlannedByStart 2026/2030/2040/2060: {[agg["csgPlannedByStart"]["cumulative"][PLAN_YRS.index(y)] for y in (2026, 2030, 2040, 2060)]}')
# v3: the bore search tool's four map categories (UWIR_2021_category) and its seven QA presets, counted once here so the
# chips show live counts without a scan at runtime. Each preset keeps the owner's SQL where clause for reference; the app
# applies the same rule as a predicate on the packed fields.
agg['regCountsByCat'] = {U21[i]: int((ru21 == i).sum()) for i in range(len(U21))}
I_NOIMP = IMP.index('No impact predicted') if 'No impact predicted' in IMP else -1
I_SOON = IMP.index('Impacts predicted (<2029)') if 'Impacts predicted (<2029)' in IMP else -1
PRESETS = [
    ('new25', 'Newly listed in UWIR 2025 (map category not updated)', "UWIR_2021_category = 'Not predicted to be impacted' AND UWIR25_cat IN ('IAA (UWIR 2025)','LAA (UWIR 2025)')", (ru21 == 0) & ((rcat == 1) | (rcat == 2))),
    ('carried', 'Carried forward from a previous UWIR, no impact now modelled', "UWIR25_cat LIKE '%Previous UWIR%' AND UWIR25_impact_status = 'No impact predicted'", ((rcat == 3) | (rcat == 4)) & (rimp == I_NOIMP)),
    ('delisted', 'No longer listed', "UWIR_2021_category <> 'Not predicted to be impacted' AND UWIR25_cat = 'Not listed'", (ru21 != 0) & (rcat == 0)),
    ('abandoned', 'Abandoned but listed', "Bore_status = 'Abandoned and destroyed' AND UWIR25_cat <> 'Not listed'", (rst == BSTAT.index('Abandoned and destroyed')) & (rcat != 0)),
    ('mga', 'Make good agreement outstanding', "MGA_status IN ('In negotiations','Not commenced')", (rmga == MGA.index('In negotiations')) | (rmga == MGA.index('Not commenced'))),
    ('soon', 'Impacts predicted before 2029', "UWIR25_impact_status = 'Impacts predicted (<2029)'", rimp == I_SOON),
    ('lowconf', 'Listed with low aquifer confidence', "Aquifer_confidence = 'Low' AND UWIR25_cat <> 'Not listed'", (rconf == CONF.index('Low')) & (rcat != 0)),
]
agg['regPresets'] = [{'id': pid, 'label': label, 'where': where, 'count': int(mask.sum())} for pid, label, where, mask in PRESETS]
print('  regCountsByCat:', agg['regCountsByCat'])
print('  regPresets:', [(p['id'], p['count']) for p in agg['regPresets']])
ov['agg'] = agg
ov['lookups'] = {'operators': OPS, 'basins': ['Surat Basin', 'Bowen Basin', 'Basement', 'Unassigned'], 'csgFormations': FORMS, 'wuFormations': WF, 'wuStatus': WSTAT, 'cat': CAT, 'impact': IMP, 'mga': [str(x) for x in MGA], 'purpose': PURP, 'boreStatus': [str(x) for x in BSTAT], 'regFormations': RF, 'confidence': [str(x) for x in CONF], 'u21': U21, 'years': YRS,
                 # v2: formation name -> geological model layer k (255 unknown) and sub interval code, for the UI
                 'kByWuFormation': {nm: k_sub(nm)[0] for nm in WF}, 'kByRegFormation': {nm: k_sub(nm)[0] for nm in RF if nm is not None},
                 'subByName': {nm: s for nm, (kk, s) in K_MAP.items()}, 'subLabels': SUB_LABELS, 'csgTargetK': TARGET_K, 'wuYears': [WU_Y0, WU_Y1], 'plannedYears': [PLAN_YRS[0], PLAN_YRS[-1]],
                 # v3: register texts (index 0 = none), rules (index 0 = none), the five UWIR25_cat strings under the name the spec uses
                 'regCats': CAT, 'reviewComments': REVIEW, 'secondaryFormations': SECOND, 'aquiferComments': ACOMM, 'rules': RULES,
                 'contourOrder': CONTOUR_ORDER, 'contourColors': CONTOUR_COLORS}
ov['sources']['csgwells'] = f'{SRC}/CSG_prod_and_plan_UWIR2025_3_WFL1/FeatureServer/2 (CSG_prod_and_plan_UWIR2025_20251118)'
ov['sources']['wubores'] = f'{SRC}/Map3_WFL1/FeatureServer/2 (WU_bores_summary_20251113)'
ov['sources']['bores'] = f'{SRC}/bores_sm_export_20251110/FeatureServer/0 (bores_sm_export_20260317)'
json.dump(ov, open(f'{OUT}/overlays.json', 'w'), separators=(',', ':'))

# --- binary points container ----------------------------------------------------
arrays, blobs = [], []
def add(name, a):
    a = np.ascontiguousarray(a); bts = a.tobytes(); off = sum(len(x) for x in blobs); pad = (-len(bts)) % 4
    blobs.append(bts + b'\0' * pad); arrays.append(dict(name=name, dtype=a.dtype.name, shape=list(a.shape), offset=off, length=len(bts)))
names_u8 = np.frombuffer('\n'.join(cnames).encode('utf-8'), np.uint8)
hid_u8 = np.frombuffer('\n'.join(chid).encode('utf-8'), np.uint8)
for nm, a in [('csg_x', cx_), ('csg_y', cy_), ('csg_op', cop), ('csg_basin', cbas), ('csg_form', cform), ('csg_planned', cplan), ('csg_conv', cpet), ('csg_first', cfirst), ('csg_last', clast), ('csg_sum', csum), ('csg_depth', cdepth), ('csg_vol', cvol), ('csg_cur', ccur),
              ('csg_inlet0', cinl0), ('csg_inlet1', cinl1), ('csg_installed', cinst), ('csg_start', cstart), ('csg_target', ctarget), ('csg_names', names_u8), ('csg_hid', hid_u8),
              ('wu_x', bx), ('wu_y', by), ('wu_rn', brn), ('wu_form', bform), ('wu_status', bstat), ('wu_ml', bml), ('wu_rate', brate), ('wu_y0', byr0), ('wu_y1', byr1),
              ('wu_vol', wvol), ('wu_k', wk), ('wu_sub', wsub),
              ('reg_x', rx), ('reg_y', ry), ('reg_rn', rrn), ('reg_cat', rcat), ('reg_impact', rimp), ('reg_mga', rmga), ('reg_purpose', rpur), ('reg_status', rst), ('reg_form', rform), ('reg_conf', rconf), ('reg_u21', ru21), ('reg_iaa', riaa), ('reg_laa', rlaa), ('reg_drilled', rdrill),
              ('reg_k', rk), ('reg_sub', rsub),
              ('reg_iaa_date', riaad), ('reg_laa_date', rlaad), ('reg_baseline', rbase), ('reg_boreassess', rassess), ('reg_review', rrev), ('reg_secondary', rsec), ('reg_comment', rcom), ('reg_rule', rrule)]:
    add(nm, a)
hdr = json.dumps({'kind': 'points', 'version': 3, 'generated': ov['generated'], 'counts': {'csg': n, 'wu': m, 'reg': k}, 'csgYears': [YRS[0], YRS[-1]], 'wuYears': [WU_Y0, WU_Y1],
                  'units': {'csg_vol': 'ML x10 per year 1995..2025', 'csg_cur': 'OGIA Current_rate, ML per year (mean of 2022 to 2024), NaN when the service has none','wu_vol': 'ML x10 per year 1995..2024 (any volume above zero is stored as at least 1, so > 0 means pumping that year)', 'csg_inlet0': 'm below ground, 0 unknown', 'csg_inlet1': 'm below ground, 0 unknown', 'csg_installed': 'm, 0 unknown', 'csg_start': 'year the well enters the timeline (existing: first production, 0 unknown; planned: tenure commencement, at least 2026, 2030 when outside a tenure)', 'csg_target': 'geological model layer k of the target formation, 255 unknown', 'wu_k': 'geological model layer k, 255 unknown', 'wu_sub': 'sub interval: 0 whole, 1 upper half, 2 lower half, 3 top third, 4 middle third, 5 bottom third', 'csg_names': 'UTF-8 names joined by newline, point order', 'csg_hid': 'UTF-8 tenure holder bore ids joined by newline, empty where equal to the name or missing',
                            'reg_iaa_date': 'IAA trigger date as year x 12 + month, 0 when none (sentinel 1990-01-01)', 'reg_laa_date': 'LAA maximum date as year x 12 + month, 0 when none (sentinels 1995-01-31 and 1990-01-01), 65535 for years beyond 2998', 'reg_baseline': '1 when a baseline assessment was submitted', 'reg_boreassess': '1 when a bore assessment was submitted', 'reg_review': 'index into lookups.reviewComments (annual review 2024 status), 0 none', 'reg_secondary': 'index into lookups.secondaryFormations, 0 none', 'reg_comment': 'index into lookups.aquiferComments, 0 none', 'reg_rule': 'index into lookups.rules (OGIA assessment rule), 0 none'},
                  'arrays': arrays}, separators=(',', ':')).encode(); hdr += b' ' * ((-len(hdr)) % 4)
raw = b'GEO3' + np.uint32(len(hdr)).tobytes() + hdr + b''.join(blobs)
open(f'{OUT}/points.bin.gz', 'wb').write(gzip.compress(raw, 9))
print(f'[{time.time() - T0:.0f}s] overlays.json', os.path.getsize(f'{OUT}/overlays.json'), 'points raw', len(raw), 'gz', os.path.getsize(f'{OUT}/points.bin.gz'))
print('array bytes:', {a['name']: a['length'] for a in arrays if a['length'] > 100000})
print('csg', n, 'wu', m, 'reg', k, 'towns', len(towns), 'tenures', len(ov['tenures']), 'mines', len(ov['mines']), 'highways', len(ov['highways']), 'rivers', len(ov['rivers']))
print(json.dumps({k2: v for k2, v in agg.items() if k2 in ('csgVolumeByOperator2024', 'csgWellsByOperator', 'tenureWells', 'csgCumulativeML', 'wuBoreCount')}, indent=0)[:1500])
