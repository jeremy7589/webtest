"""Pack OGIA predicted water level time series (P5/P50/P95 per LAA bore) to a GEO3 container.

Version 2 keeps every model sample (the bore search tool's data: 1995-01-31, month ends to 2025, quarter ends to about
2071, year ends through the 2070s, then 5, 10, 50 and 100 year steps to 2999-12-31; the rows dated 3000 and later are
model placeholders and are dropped, as both OGIA tools do). All bores share one date list, stored once as days since
1970-01-01 (int32); the values are whole metres of drawdown (uint16, null read as 0 like the owner's cleanSeries).
maxP50 and year5 (the year P50 first reaches 5 m) stay for the story's example bore.
"""
import json, gzip, sys, os, datetime, collections
import numpy as np
H, OUT = sys.argv[1], sys.argv[2]
HORIZON_MS = 32503680000000  # 3000-01-01T00:00Z
rows = json.load(open(f'{H}/borets.json'))['features']
by = collections.defaultdict(dict)
dates = set()
for f in rows:
    a = f['attributes']
    d = a['Date']
    if d is None or d >= HORIZON_MS: continue  # sentinel far-future rows
    if d % 86400000: raise SystemExit(f'date not at midnight UTC: {d}')
    dates.add(d)
    by[int(a['RN'])][d] = (a['Layer'], a['P5'] or 0, a['P50'] or 0, a['P95'] or 0)
dates = sorted(dates)
ns = len(dates)
rns = sorted(by)
n = len(rns)
days = np.array([d // 86400000 for d in dates], np.int32)
rn = np.array(rns, np.uint32); layer = np.zeros(n, np.uint8)
p5 = np.zeros((n, ns), np.uint16); p50 = np.zeros((n, ns), np.uint16); p95 = np.zeros((n, ns), np.uint16)
mx = np.zeros(n, np.float32); yr5 = np.zeros(n, np.uint16)
missing = 0
for i, r in enumerate(rns):
    recs = by[r]
    for j, d in enumerate(dates):
        rec = recs.get(d)
        if rec is None: missing += 1; continue
        L, a, b, c = rec
        if L and not layer[i]: layer[i] = L
        p5[i, j] = min(65535, abs(int(round(a)))); p50[i, j] = min(65535, abs(int(round(b)))); p95[i, j] = min(65535, abs(int(round(c))))
    mx[i] = p50[i].max()
    hit = np.nonzero(p50[i] >= 5)[0]
    if len(hit): yr5[i] = datetime.datetime.fromtimestamp(dates[hit[0]] / 1000, datetime.UTC).year
arrays, blobs = [], []
def add(name, a):
    a = np.ascontiguousarray(a); bts = a.tobytes(); off = sum(len(x) for x in blobs); pad = (-len(bts)) % 4
    blobs.append(bts + b'\0' * pad); arrays.append(dict(name=name, dtype=a.dtype.name, shape=list(a.shape), offset=off, length=len(bts)))
for nm, a in [('rn', rn), ('layer', layer), ('days', days), ('p5', p5), ('p50', p50), ('p95', p95), ('maxP50', mx), ('year5', yr5)]: add(nm, a)
hdr = json.dumps({'kind': 'borets', 'version': 2, 'count': n, 'samples': ns, 'units': 'drawdown whole metres; days = days since 1970-01-01 UTC of each shared sample date',
                  'arrays': arrays, 'source': 'https://services1.arcgis.com/HrMiNYsSqqPpLTDE/arcgis/rest/services/bores_sm_export_20251110/FeatureServer/2 (boreTS_20260317)'}, separators=(',', ':')).encode()
hdr += b' ' * ((-len(hdr)) % 4)
raw = b'GEO3' + np.uint32(len(hdr)).tobytes() + hdr + b''.join(blobs)
os.makedirs(OUT, exist_ok=True)
open(f'{OUT}/borets.bin.gz', 'wb').write(gzip.compress(raw, 9))
iso = lambda d: datetime.datetime.fromtimestamp(d / 1000, datetime.UTC).strftime('%Y-%m-%d')
print('bores', n, 'samples', ns, 'missing cells', missing, 'raw', len(raw), 'gz', os.path.getsize(f'{OUT}/borets.bin.gz'))
print('dates', iso(dates[0]), iso(dates[1]), '...', iso(dates[-2]), iso(dates[-1]))
print('maxP50 distribution', collections.Counter(int(v) for v in mx).most_common(8))
print('year5 distribution', sorted(collections.Counter(int(v) for v in yr5 if v).items())[:30])
i = int(np.argmax(mx)); print('deepest predicted RN', int(rn[i]), 'layer', int(layer[i]), 'max P50', float(mx[i]))
k = rns.index(207803) if 207803 in by else -1
if k >= 0:
    s = p50[k]; j = int(np.nonzero(s >= 5)[0][0]); print('RN 207803: P50 crosses 5 m at', iso(dates[j]), 'peak', int(s.max()), 'at', iso(dates[int(np.nonzero(s == s.max())[0][-1])]), 'layer', int(layer[k]))
