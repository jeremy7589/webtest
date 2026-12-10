"""Pack OGIA predicted water level time series (P5/P50/P95 per LAA bore) to an annual GEO3 container."""
import json, gzip, sys, os, datetime, collections
import numpy as np
H, OUT = sys.argv[1], sys.argv[2]
rows = json.load(open(f'{H}/borets.json'))['features']
by = collections.defaultdict(list)
for f in rows:
    a = f['attributes']
    if a['Date'] is None or a['Date'] > 4e12: continue  # sentinel far-future rows
    by[int(a['RN'])].append((a['Date'], a['Layer'], a['P5'], a['P50'], a['P95']))
Y0, Y1 = 1995, 2100
NY = Y1 - Y0 + 1
rns = sorted(by)
n = len(rns)
rn = np.array(rns, np.uint32); layer = np.zeros(n, np.uint8)
p5 = np.full((n, NY), -32768, np.int16); p50 = np.full((n, NY), -32768, np.int16); p95 = np.full((n, NY), -32768, np.int16)
mx = np.zeros(n, np.float32); yr5 = np.zeros(n, np.uint16)  # year P50 first reaches 5 m
dates_seen = collections.Counter()
for i, r in enumerate(rns):
    recs = sorted(by[r]); layer[i] = recs[0][1] or 0
    # step-hold: value in force at end of each year = last record on or before 31 Dec
    yearly = {}
    for d, L, a, b, c in recs:
        y = datetime.datetime.utcfromtimestamp(d / 1000).year; dates_seen[y] += 1
        if y < Y0 or y > Y1: continue
        yearly[y] = (a, b, c)
    last = None
    for y in range(Y0, Y1 + 1):
        if y in yearly: last = yearly[y]
        if last is None: continue
        a, b, c = last
        j = y - Y0
        if a is not None: p5[i, j] = int(round(a * 10))
        if b is not None: p50[i, j] = int(round(b * 10))
        if c is not None: p95[i, j] = int(round(c * 10))
    vals = [v[3] for v in recs if v[3] is not None]
    mx[i] = max(vals) if vals else 0
    for d, L, a, b, c in recs:
        if b is not None and b >= 5: yr5[i] = datetime.datetime.utcfromtimestamp(d / 1000).year; break
arrays, blobs = [], []
def add(name, a):
    a = np.ascontiguousarray(a); bts = a.tobytes(); off = sum(len(x) for x in blobs); pad = (-len(bts)) % 4
    blobs.append(bts + b'\0' * pad); arrays.append(dict(name=name, dtype=a.dtype.name, shape=list(a.shape), offset=off, length=len(bts)))
for nm, a in [('rn', rn), ('layer', layer), ('p5', p5), ('p50', p50), ('p95', p95), ('maxP50', mx), ('year5', yr5)]: add(nm, a)
hdr = json.dumps({'kind': 'borets', 'year0': Y0, 'year1': Y1, 'units': 'drawdown metres x10, -32768 = no data', 'count': n, 'arrays': arrays,
                  'source': 'https://services1.arcgis.com/HrMiNYsSqqPpLTDE/arcgis/rest/services/bores_sm_export_20251110/FeatureServer/2 (boreTS_20260317)'}, separators=(',', ':')).encode()
hdr += b' ' * ((-len(hdr)) % 4)
raw = b'GEO3' + np.uint32(len(hdr)).tobytes() + hdr + b''.join(blobs)
os.makedirs(OUT, exist_ok=True)
open(f'{OUT}/borets.bin.gz', 'wb').write(gzip.compress(raw, 9))
print('bores', n, 'raw', len(raw), 'gz', os.path.getsize(f'{OUT}/borets.bin.gz'))
print('years with records', sorted(dates_seen.items())[:5], '...', sorted(dates_seen.items())[-5:])
print('maxP50 distribution', collections.Counter(int(v) for v in mx).most_common(12))
print('year5 distribution', sorted(collections.Counter(int(v) for v in yr5 if v).items())[:40])
i = int(np.argmax(mx)); print('deepest predicted RN', int(rn[i]), 'layer', int(layer[i]), 'max P50', float(mx[i]), 'p50 by decade', [(Y0 + j, p50[i, j] / 10) for j in range(0, NY, 10)])
