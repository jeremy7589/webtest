"""Generalise the model grids for publication.

Reads the detailed 2 km pack (lod2k.bin.gz, a block mean of the 250 m model) and writes a
generalised product that can be published on its own: every horizon is smoothed with a
Gaussian of one 2 km cell (about a 4 to 6 km footprint), rounded to 5 m steps and snapped to a
regular lattice, so the result is a visualisation surface set, not the source model. The 1 km
pack is a bilinear interpolation of the generalised 2 km grids (no extra information), kept only
so the mesh stays smooth up close.

Usage: python3 -I scripts/generalise.py <dir with lod2k.bin.gz and manifest.json> <out dir>
Writes lod2k.bin.gz, lod1k.bin.gz and manifest.json into <out dir>.
"""
import sys, os, json, gzip, datetime
import numpy as np

IN, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
SIGMA, RADIUS, ROUND = 1.0, 2, 5.0


def read_geo3(path):
    raw = gzip.decompress(open(path, 'rb').read())
    assert raw[:4] == b'GEO3', path
    hl = int(np.frombuffer(raw[4:8], np.uint32)[0])
    header = json.loads(raw[8:8 + hl].decode())
    base = 8 + hl
    arrays = {}
    for a in header['arrays']:
        dt = np.dtype(a['dtype'])
        arr = np.frombuffer(raw, dt, count=a['length'] // dt.itemsize, offset=base + a['offset']).reshape(a['shape'])
        arrays[a['name']] = (a, arr)
    return header, arrays


def dequant(entry):
    a, arr = entry
    if 'scale' not in a:
        return arr.astype(np.float32)
    out = arr.astype(np.float32) * a['scale'] + a['add']
    out[arr == a.get('nodata', 65535)] = np.nan
    return out


def gauss_kernel(sigma, r):
    x = np.arange(-r, r + 1)
    k = np.exp(-0.5 * (x / sigma) ** 2)
    return k / k.sum()


def smooth_nan(g):
    """Normalised Gaussian convolution: NaN nodes carry no weight; NaN stays NaN (no growth)."""
    valid = ~np.isnan(g)
    v = np.where(valid, g, 0.0).astype(np.float64)
    w = valid.astype(np.float64)
    k = gauss_kernel(SIGMA, RADIUS)

    def conv1(a, axis):
        out = np.zeros_like(a)
        pad = [(0, 0), (0, 0)]
        pad[axis] = (RADIUS, RADIUS)
        ap = np.pad(a, pad, constant_values=0.0)
        n = a.shape[axis]
        for i, kk in enumerate(k):
            sl = [slice(None), slice(None)]
            sl[axis] = slice(i, i + n)
            out += kk * ap[tuple(sl)]
        return out

    num = conv1(conv1(v, 0), 1)
    den = conv1(conv1(w, 0), 1)
    out = np.full(g.shape, np.nan, np.float32)
    ok = valid & (den > 1e-6)
    out[ok] = (num[ok] / den[ok]).astype(np.float32)
    return out


def rounded(g):
    return (np.round(g / ROUND) * ROUND).astype(np.float32)


def upsample2(g2):
    """Bilinear 2 km nodes to 1 km nodes; a NaN corner is left out of the average."""
    ny2, nx2 = g2.shape
    out = np.full((2 * ny2 - 1, 2 * nx2 - 1), np.nan, np.float32)
    valid = ~np.isnan(g2)
    v = np.where(valid, g2, 0.0).astype(np.float64)
    wv = valid.astype(np.float64)

    def avg(parts, weights):
        num = sum(parts); den = sum(weights)
        r = np.full(num.shape, np.nan, np.float32)
        ok = den > 0
        r[ok] = (num[ok] / den[ok]).astype(np.float32)
        return r

    out[0::2, 0::2] = g2
    out[0::2, 1::2] = avg([v[:, :-1], v[:, 1:]], [wv[:, :-1], wv[:, 1:]])
    out[1::2, 0::2] = avg([v[:-1, :], v[1:, :]], [wv[:-1, :], wv[1:, :]])
    out[1::2, 1::2] = avg([v[:-1, :-1], v[:-1, 1:], v[1:, :-1], v[1:, 1:]],
                          [wv[:-1, :-1], wv[:-1, 1:], wv[1:, :-1], wv[1:, 1:]])
    return out


def rep2(cells):
    return np.repeat(np.repeat(cells, 2, axis=0), 2, axis=1)


def corners_ok(g, mask):
    """True per active cell when its four corner nodes are valid."""
    c00 = g[:-1, :-1]; c10 = g[:-1, 1:]; c01 = g[1:, :-1]; c11 = g[1:, 1:]
    return ~(np.isnan(c00) | np.isnan(c10) | np.isnan(c01) | np.isnan(c11)) | ~mask


def enforce_order(tops, bots, masks):
    """Base never above top; the next layer's top never above this layer's base."""
    changed = 0
    for k in range(len(tops)):
        if k > 0:
            both = ~np.isnan(tops[k]) & ~np.isnan(bots[k - 1])
            over = both & (tops[k] > bots[k - 1])
            changed += int(over.sum())
            tops[k][over] = bots[k - 1][over]
        both = ~np.isnan(tops[k]) & ~np.isnan(bots[k])
        inv = both & (bots[k] > tops[k])
        changed += int(inv.sum())
        bots[k][inv] = tops[k][inv]
    return changed


# ---------------------------------------------------------------- container writer (as pack.py)
arrays, blobs = [], []


def add(name, arr, dtype, scale=None, add_=None, nodata=None):
    global arrays, blobs
    a = np.ascontiguousarray(arr.astype(dtype))
    b = a.tobytes()
    off = sum(len(x) for x in blobs)
    blobs.append(b + b'\0' * ((-len(b)) % 4))
    e = dict(name=name, dtype=np.dtype(dtype).name, shape=list(arr.shape), offset=off, length=len(b))
    if scale is not None:
        e.update(scale=scale, add=add_)
    if nodata is not None:
        e['nodata'] = nodata
    arrays.append(e)


def quant16(g):
    ok = ~np.isnan(g)
    if not ok.any():
        return np.full(g.shape, 65535, np.uint16), 1.0, 0.0
    mn, mx = float(g[ok].min()), float(g[ok].max())
    scale = (mx - mn) / 65000.0 if mx > mn else 1.0
    q = np.full(g.shape, 65535, np.uint16)
    q[ok] = np.clip(np.round((g[ok] - mn) / scale), 0, 65000).astype(np.uint16)
    return q, scale, mn


def write_container(path, header):
    hj = json.dumps(header, separators=(',', ':')).encode()
    hj += b' ' * ((-len(hj)) % 4)
    raw = b'GEO3' + np.uint32(len(hj)).tobytes() + hj + b''.join(blobs)
    gz = gzip.compress(raw, compresslevel=9)
    open(path, 'wb').write(gz)
    return len(raw), len(gz)


def write_lod(name, factor, x, y, tops, bots, masks, faults, dem, outcrop, note):
    global arrays, blobs
    arrays, blobs = [], []
    nyn, nxn = x.shape
    add('x', x, np.float32); add('y', y, np.float32)
    meta = []
    for i, (t, b, m, f) in enumerate(zip(tops, bots, masks, faults)):
        k = i + 1
        qt, st, at = quant16(t); qb, sb, ab = quant16(b)
        add(f'top_{k:02d}', qt, np.uint16, st, at, 65535)
        add(f'bot_{k:02d}', qb, np.uint16, sb, ab, 65535)
        add(f'mask_{k:02d}', m.astype(np.uint8), np.uint8)
        if f is not None and f.any():
            add(f'fault_{k:02d}', f.astype(np.uint8), np.uint8)
        okt, okb = ~np.isnan(t), ~np.isnan(b)
        meta.append(dict(k=k, cells=int(m.sum()),
                         elevTop=[float(t[okt].min()), float(t[okt].max())] if okt.any() else None,
                         elevBot=[float(b[okb].min()), float(b[okb].max())] if okb.any() else None,
                         faultCells=int(f.sum()) if f is not None else 0))
    qd, sd, ad = quant16(dem); add('dem', qd, np.uint16, sd, ad, 65535)
    add('outcrop', outcrop, np.uint8)
    header = dict(lod=name, factor=factor, cellSize=250 * factor, nxn=nxn, nyn=nyn, nxc=nxn - 1, nyc=nyn - 1,
                  generalised=note, arrays=arrays, layers=meta)
    raw, gz = write_container(f'{OUT}/{name}.bin.gz', header)
    print(f'{name}: nodes {nxn}x{nyn} raw {raw / 1e6:.1f} MB gz {gz / 1e6:.2f} MB')
    return dict(id=name, factor=factor, cellSize=250 * factor, nxn=nxn, nyn=nyn, file=f'{name}.bin.gz',
                rawBytes=raw, gzBytes=gz, layers=meta)


# ---------------------------------------------------------------- read the detailed 2 km pack
manifest = json.load(open(f'{IN}/manifest.json'))
h2, a2 = read_geo3(f'{IN}/lod2k.bin.gz')
NZ = len(h2['layers'])
x2 = a2['x'][1].astype(np.float32); y2 = a2['y'][1].astype(np.float32)
tops_o = [dequant(a2[f'top_{k:02d}']) for k in range(1, NZ + 1)]
bots_o = [dequant(a2[f'bot_{k:02d}']) for k in range(1, NZ + 1)]
masks = [a2[f'mask_{k:02d}'][1].astype(bool) for k in range(1, NZ + 1)]
faults = [a2[f'fault_{k:02d}'][1].astype(bool) if f'fault_{k:02d}' in a2 else None for k in range(1, NZ + 1)]
outcrop2 = a2['outcrop'][1].astype(np.uint8)
cell2 = h2['cellSize']

# how conformable is the source: base of k equals top of k+1 where both exist
conf = []
for k in range(NZ - 1):
    both = ~np.isnan(bots_o[k]) & ~np.isnan(tops_o[k + 1])
    eq = both & (np.abs(bots_o[k] - tops_o[k + 1]) < 0.6)
    conf.append((both, eq))
print('conformable interfaces:', sum(int(e.sum()) for _, e in conf), 'of', sum(int(b.sum()) for b, _ in conf), 'shared nodes')

# ---------------------------------------------------------------- generalise at 2 km
tops = [rounded(smooth_nan(t)) for t in tops_o]
bots = [rounded(smooth_nan(b)) for b in bots_o]
for k in range(NZ - 1):          # keep the shared interfaces shared
    _, eq = conf[k]
    bots[k][eq] = tops[k + 1][eq]
changed = enforce_order(tops, bots, masks)
print('order fixes at 2 km:', changed)
dem2 = np.full(tops[0].shape, np.nan, np.float32)
for t in tops:
    dem2 = np.fmax(dem2, t)

# regular lattice: snap the (wobbly) pillar positions to the 250 m origin
ox, oy = manifest['origin']
x2l = (ox + np.round((x2 - ox) / cell2) * cell2).astype(np.float32)
y2l = (oy + np.round((y2 - oy) / cell2) * cell2).astype(np.float32)

# every active cell keeps four valid corners (smoothing never removes a node, but check)
for k in range(NZ):
    masks[k] &= corners_ok(tops[k], masks[k]) & corners_ok(bots[k], masks[k])

# difference from the source, for the record
diffs = []
for k in range(NZ):
    both = ~np.isnan(tops[k]) & ~np.isnan(tops_o[k])
    d = tops[k][both] - tops_o[k][both]
    if d.size:
        diffs.append((k + 1, float(np.sqrt(np.mean(d * d))), float(np.abs(d).max())))
print('top difference vs source (layer, rms m, max m):', ' '.join(f'{k}:{r:.1f}/{m:.0f}' for k, r, m in diffs))

# ---------------------------------------------------------------- 1 km by interpolation
tops1 = [upsample2(t) for t in tops]
bots1 = [upsample2(b) for b in bots]
masks1 = [rep2(m) for m in masks]
faults1 = [rep2(f) if f is not None else None for f in faults]
outcrop1 = rep2(outcrop2)
changed1 = enforce_order(tops1, bots1, masks1)
for k in range(NZ):
    masks1[k] &= corners_ok(tops1[k], masks1[k]) & corners_ok(bots1[k], masks1[k])
dem1 = np.full(tops1[0].shape, np.nan, np.float32)
for t in tops1:
    dem1 = np.fmax(dem1, t)
x1 = upsample2(x2l); y1 = upsample2(y2l)
print('order fixes at 1 km:', changed1)

# ---------------------------------------------------------------- write
today = datetime.date.today().isoformat()
note = dict(method='Gaussian smoothing of one 2 km cell (radius 2), elevations rounded to 5 m, regular lattice; 1 km is a bilinear interpolation of the 2 km grids',
            source='block mean of the OGIA 2017 Surat CMA model, generalised for visualisation; not the model', date=today)
lods = [write_lod('lod2k', 8, x2l, y2l, tops, bots, masks, faults, dem2, outcrop2, note),
        write_lod('lod1k', 4, x1, y1, tops1, bots1, masks1, faults1, dem1, outcrop1, note)]

# manifest: statistics describe the generalised grids, not the source
stats = []
zmin, zmax = np.inf, -np.inf
for k in range(NZ):
    t, b, m = tops[k], bots[k], masks[k]
    okt, okb = ~np.isnan(t), ~np.isnan(b)
    if okt.any(): zmax = max(zmax, float(t[okt].max()))
    if okb.any(): zmin = min(zmin, float(b[okb].min()))
    both = okt & okb
    th = (t - b)[both]
    stats.append(dict(k=k + 1, active=int(m.sum()) * 64,
                      top_elev_min=float(t[okt].min()) if okt.any() else None, top_elev_max=float(t[okt].max()) if okt.any() else None,
                      bot_elev_min=float(b[okb].min()) if okb.any() else None, bot_elev_max=float(b[okb].max()) if okb.any() else None,
                      thick_min=float(th.min()) if th.size else None, thick_max=float(th.max()) if th.size else None,
                      thick_mean=float(th.mean()) if th.size else None, thick_median=float(np.median(th)) if th.size else None))
manifest['name'] = 'Generalised geological surfaces of the Surat CMA (derived from the OGIA 2017 model, 2 km, smoothed)'
manifest['generalised'] = note
manifest['cellSize'] = 2000
manifest['nx'] = int(h2['nxc']); manifest['ny'] = int(h2['nyc'])
manifest['zRange'] = [zmin, zmax]
manifest['layerStats'] = stats
manifest['lods'] = lods
json.dump(manifest, open(f'{OUT}/manifest.json', 'w'), separators=(',', ':'))
print('manifest written; zRange', [round(zmin), round(zmax)])

# ---------------------------------------------------------------- verify what was written
for name in ('lod2k', 'lod1k'):
    h, a = read_geo3(f'{OUT}/{name}.bin.gz')
    bad_corner = inverted = overlap = 0
    prev_bot = None
    for lm in h['layers']:
        k = lm['k']
        t = dequant(a[f'top_{k:02d}']); b = dequant(a[f'bot_{k:02d}']); m = a[f'mask_{k:02d}'][1].astype(bool)
        bad_corner += int((~corners_ok(t, m)).sum()) + int((~corners_ok(b, m)).sum())
        both = ~np.isnan(t) & ~np.isnan(b)
        inverted += int((both & (b > t + 0.3)).sum())
        if prev_bot is not None:
            both2 = ~np.isnan(t) & ~np.isnan(prev_bot)
            overlap += int((both2 & (t > prev_bot + 0.3)).sum())
        prev_bot = b
    print(f'{name} check: cells with a missing corner {bad_corner}, inverted nodes {inverted}, layer overlaps {overlap}, layers {len(h["layers"])}')
