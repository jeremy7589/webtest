"""Snapshot OGIA public ArcGIS layers to local JSON (paged queries, WGS84 geometry)."""
import json, ssl, sys, time, urllib.request, urllib.parse, os
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
ctx = ssl.create_default_context(cafile='/root/.ccr/ca-bundle.crt')
B = 'https://services1.arcgis.com/HrMiNYsSqqPpLTDE/arcgis/rest/services'
# model bbox with margin, lon/lat
ENV = '147.3,-29.4,152.6,-22.7'

def get(url, params):
    q = urllib.parse.urlencode(params)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url + '?' + q, timeout=120, context=ctx) as r:
                d = json.loads(r.read().decode())
            if 'error' in d: raise RuntimeError(d['error'])
            return d
        except Exception as e:
            if attempt == 3: raise
            time.sleep(2 ** attempt)

def harvest(name, svc, layer, fields='*', where='1=1', geom=True, envelope=None, maxpages=400, pagesize=2000, extra=None):
    url = f'{B}/{svc}/FeatureServer/{layer}/query'
    feats, offset = [], 0
    p = dict(where=where, outFields=fields, f='geojson' if geom else 'json', outSR=4326, resultRecordCount=pagesize, returnGeometry='true' if geom else 'false')
    if envelope: p.update(geometry=envelope, geometryType='esriGeometryEnvelope', inSR=4326, spatialRel='esriSpatialRelIntersects')
    if extra: p.update(extra)
    t0 = time.time()
    for page in range(maxpages):
        p['resultOffset'] = offset
        d = get(url, p)
        batch = d.get('features', [])
        feats.extend(batch)
        more = d.get('exceededTransferLimit') or (d.get('properties', {}) or {}).get('exceededTransferLimit')
        if len(batch) < pagesize and not more: break
        if not batch: break
        offset += len(batch)
    out = {'type': 'FeatureCollection', 'features': feats} if geom else {'features': feats}
    json.dump(out, open(f'{OUT}/{name}.json', 'w'))
    print(f'{name}: {len(feats)} features in {time.time()-t0:.0f}s', flush=True)
    return feats

jobs = sys.argv[2:] or ['all']
A = lambda k: 'all' in jobs or k in jobs
if A('cma'): harvest('cma', 'OGIA_Basemap_WFL1', 0, fields='id,desc_')
if A('towns'): harvest('towns', 'OGIA_Basemap_WFL1', 1, fields='name,population,featuretype')
if A('highways'): harvest('highways', 'OGIA_Basemap_WFL1', 2, fields='name,class_desc', envelope=ENV, extra={'geometryPrecision': 4, 'maxAllowableOffset': 0.002})
if A('drainage'): harvest('drainage', 'OGIA_Basemap_WFL1', 3, fields='NAME,PERENNIAL,BASIN_NAME', envelope=ENV, extra={'geometryPrecision': 4, 'maxAllowableOffset': 0.002})
if A('basins'): harvest('basins', 'basin_QLD', 0, fields='STRUCT_NAME,AGE,Targetformation,Activity,Depthrange', extra={'geometryPrecision': 4, 'maxAllowableOffset': 0.002})
if A('pgtenure'): harvest('pgtenure', 'petroleum_replace_WFL1', 0, extra={'geometryPrecision': 4, 'maxAllowableOffset': 0.001})
if A('mining'): harvest('mining', 'Mining_tenure_oct_2025_WFL1', 0, fields='permitname,permittype,permitstatus,authorisedholdername,OGIA_MineStatus,MineName,Project_Name,OGIA_OperatorName,StartDate,Label,shapeareahectares', extra={'geometryPrecision': 4, 'maxAllowableOffset': 0.001})
if A('mininglabels'): harvest('mininglabels', 'MiningTenureLabels', 0)
if A('csgwells'): harvest('csgwells', 'CSG_prod_and_plan_UWIR2025_3_WFL1', 2, extra={'geometryPrecision': 5})
if A('wubores'): harvest('wubores', 'Map3_WFL1', 2, fields='RN,FORMATION,LAYER,BORE_STATUS,YEAR_min,YEAR_max,ML_Bore,ML_Aquifer_mean,Rate__avg_prev_3yr_,' + ','.join(f'Vol_{y}' for y in range(1960, 2025)), extra={'geometryPrecision': 5})
if A('bores'): harvest('bores', 'bores_sm_export_20251110', 0, extra={'geometryPrecision': 5})
if A('lidarqaqc'): harvest('lidarqaqc', 'LiDAR_tool_QAQC', 1, extra={'geometryPrecision': 4, 'maxAllowableOffset': 0.001})
if A('borets_sample'): harvest('borets_sample', 'bores_sm_export_20251110', 2, geom=False, maxpages=1, pagesize=50)
if A('borets'): harvest('borets', 'bores_sm_export_20251110', 2, geom=False, where="RN IN (SELECT 1)" if False else '1=1', pagesize=2000)
print('done')
