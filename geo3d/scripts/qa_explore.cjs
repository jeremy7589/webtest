// Headless QA for Explore v2 (spec D8). Loads the built app, drives the Explore scenarios through window.app
// (surface mode with tenures and mines, CSG columns through the years over Miles, water supply bores near Dalby,
// the affected register over Chinchilla, a popup for every layer, the Data tab, the legend, the timeline playing),
// measures load, heights, frame, hover and click times and the JS heap, then steps through the story chapters.
// Every console error, page error and failed request is recorded; the run exits 2 when any occurred.
//
//   node geo3d/scripts/qa_explore.cjs <outdir> [url] [groups] [chapters]
//     groups: comma list of explore,popups,ui,perf,story (default: all)
//     chapters: comma list of chapter indices (default: 0,1,5,6,8,10,11,13; with MOBILE=1: 0,6,8)
//   MOBILE=1 gives a 390x844 touch viewport (the story chapters plus the Explore bottom sheet and timeline)
//   HIRES=0 skips the wait for the 1 km detail on a desktop viewport (the build is otherwise measured on the final model)
// Outputs: <outdir>/*.png, <outdir>/log.txt (one line per step), <outdir>/summary.json (every measurement and
// check) and one "STATS {json}" line on stdout.
const { chromium } = require('/opt/node-tools/node_modules/playwright')
const fs = require('fs')
const OUT = process.argv[2] || 'qa-explore-out'
const URL = process.argv[3] || 'http://127.0.0.1:8787/surat3d/'
const GROUPS = process.argv[4] ? new Set(process.argv[4].split(',')) : null
const MOBILE = !!process.env.MOBILE
const HIRES = process.env.HIRES !== '0' && !MOBILE
const CH = process.argv[5] ? process.argv[5].split(',').map(Number) : (MOBILE ? [0, 6, 8] : [0, 1, 5, 6, 8, 10, 11, 13])
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox']
fs.mkdirSync(OUT, { recursive: true })

const logs = [], errors = [], warnings = []
const log = (s) => { logs.push(s); console.log(s) }
const flush = () => fs.writeFileSync(`${OUT}/log.txt`, logs.join('\n'))
process.on('exit', flush)
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const want = (g) => !GROUPS || GROUPS.has(g)
const round = (x, d = 2) => Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null

/** Console errors, page errors and failed requests fail the run; warnings are kept for the summary (GL driver chatter is dropped). */
function watch(page) {
  page.on('console', m => { const t = m.type(), txt = m.text(); if (t === 'error') { errors.push(txt.slice(0, 400)); log(`[console.error] ${txt.slice(0, 300)}`) } else if (t === 'warning' && !/GL Driver Message|maxLeafTris/.test(txt)) warnings.push(txt.slice(0, 300)) })
  page.on('pageerror', e => { errors.push('pageerror: ' + e.message); log(`[pageerror] ${e.message}`) })
  page.on('requestfailed', r => { const s = `requestfailed: ${r.url()} ${r.failure() ? r.failure().errorText : ''}`; errors.push(s); log(`[${s}]`) })
}

/** Load the app and wait until the data and the model are ready (and the 1 km detail, on a desktop viewport). */
async function boot(page, hash) {
  page.setDefaultTimeout(180000)
  const t0 = Date.now()
  await page.goto(URL + hash, { waitUntil: 'load', timeout: 180000 })
  await page.waitForFunction(() => window.app && window.app.data && window.app.overlays && window.app.timeline && (!document.querySelector('#loader') || document.querySelector('#loader').classList.contains('done')), null, { timeout: 300000 })
  const loadMs = Date.now() - t0
  let hiresMs = null
  if (HIRES) { try { await page.waitForFunction(() => window.app.model.lodId === 'lod1k' && !window.app._hiresLoading, null, { timeout: 480000 }); hiresMs = Date.now() - t0 } catch (e) { log('[warn] the 1 km detail did not finish in time') } }
  try { await page.waitForFunction(() => !!window.app.boreSeries, null, { timeout: 60000 }) } catch (e) { log('[warn] bore series not loaded') }
  const lod = await page.evaluate(() => window.app.model.lodId)
  log(`[info] loaded in ${(loadMs / 1000).toFixed(1)}s${hiresMs ? `, 1 km detail at ${(hiresMs / 1000).toFixed(1)}s` : ''} (${lod})`)
  await installHelpers(page)
  return { loadMs, hiresMs, lod }
}

/** Page side helpers under window.__qa (plain data out, so results serialise). */
const installHelpers = (page) => page.evaluate(() => {
  const app = window.app, Q = {}
  const txt = (el) => (el ? el.textContent : '').trim().replace(/\s+/g, ' ')
  Q.rows = () => [...document.querySelectorAll('#bore-panel .kv tr')].map(tr => [...tr.children].map(td => txt(td)).join(' = '))
  Q.panel = () => { const p = document.querySelector('#bore-panel'); return { open: !p.hidden, title: txt(p.querySelector('.bp-title')), sub: txt(p.querySelector('.bp-sub')), rows: Q.rows(), h4: [...p.querySelectorAll('h4')].map(txt), charts: p.querySelectorAll('.bp-body svg').length, notes: [...p.querySelectorAll('.bp-body p')].map(x => txt(x).slice(0, 220)), links: [...p.querySelectorAll('a')].map(a => [txt(a), a.href]), scrollH: p.scrollHeight, clientH: p.clientHeight } }
  // a point in the overlay group's space (scene km, z before the vertical exaggeration) to screen pixels
  Q.toScreen = (x, y, zLocal) => {
    const C = app.overlays.columns, cam = app.viewer.camera; C.group.updateWorldMatrix(true, false)
    const v = cam.position.clone().set(x, y, zLocal).applyMatrix4(C.group.matrixWorld); const dist = v.distanceTo(cam.position); v.project(cam)
    const r = app.viewer.canvas.getBoundingClientRect()
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, nz: v.z, dist }
  }
  Q.groundScreen = (x, y) => Q.toScreen(x, y, app.overlays.groundKm(x, y))
  Q.rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const cs = getComputedStyle(el); if (el.hidden || cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return null; const r = el.getBoundingClientRect(); if (!r.width || !r.height) return null; return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) } }
  Q.boxes = () => { const out = {}; for (const id of ['#panel', '#legend', '.hud', '#timeline', '#bore-panel', '#section2d', '#hover-chip', '.story-card', '.story-nav', '#panel-open', '.topbar', '.brand']) { const r = Q.rect(id); if (r) out[id] = r } out._vw = innerWidth; out._vh = innerHeight; return out }
  /** Which floating UI boxes contain a screen point (a clicked feature should not sit under its own popup). */
  Q.covered = (sx, sy) => { const hits = []; for (const id of ['#bore-panel', '#panel', '#legend', '.hud', '#timeline', '.story-card', '.topbar']) { const r = Q.rect(id); if (r && sx >= r.x && sx <= r.r && sy >= r.y && sy <= r.b) hits.push(id) } return { onScreen: sx >= 0 && sy >= 0 && sx <= innerWidth && sy <= innerHeight, under: hits } }
  /** Copy scan of everything visible: dashes (the copy rule), NaN, undefined and the like. */
  Q.scan = () => {
    const t = document.body.innerText, out = { dashes: [], bad: [] }
    const re = /[–—]/g; let m
    while ((m = re.exec(t)) && out.dashes.length < 10) out.dashes.push(t.slice(Math.max(0, m.index - 35), m.index + 35).replace(/\s+/g, ' '))
    const bad = /\bNaN\b|\bundefined\b|\bInfinity\b|\[object |\bnull\b/g
    while ((m = bad.exec(t)) && out.bad.length < 10) out.bad.push(t.slice(Math.max(0, m.index - 35), m.index + 35).replace(/\s+/g, ' '))
    return out
  }
  /** Text that overflows its box horizontally inside the floating UI (ellipsis is reported as such). */
  Q.overflow = () => {
    const out = []
    for (const root of ['#bore-panel', '#legend', '#timeline', '.story-card', '[data-pane="data"]', '.hud', '#hover-chip']) {
      const R = document.querySelector(root); if (!R || R.hidden) continue
      for (const el of [R, ...R.querySelectorAll('*')]) {
        if (!el.clientWidth || el.tagName === 'svg' || el.closest('svg')) continue
        // the tick labels sit on absolute offsets past the track's edge and the compass is a shadowed svg: both measure as overflow without any clipped text
        if (el.matches('.tl-track, .tl-ticks, .tl-ticks *, .compass, .compass *, .hud')) continue
        const cs = getComputedStyle(el); if (cs.display === 'none' || cs.overflowX === 'auto' || cs.overflowX === 'scroll') continue
        if (el.scrollWidth > el.clientWidth + 2) { out.push(`${root} ${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''} ${el.scrollWidth - el.clientWidth}px${cs.textOverflow === 'ellipsis' ? ' (ellipsis)' : ''}: ${txt(el).slice(0, 60)}`); if (out.length >= 14) return out }
      }
    }
    return out
  }
  Q.state = () => { const ov = app.overlays; return { mode: app.appMode, year: ov.year, surface: app.surface, surfaceOpacity: app.context.surfaceOpacity, layersVisible: [...app.model.layers.values()].filter(L => L.visible).length, d3: ['csg', 'wu', 'reg'].filter(k => ov.is3D(k)), on: Object.entries(ov.visible).filter(([, v]) => v).map(([k]) => k).join('.'), counts: ov.columns.counts(), planned: ov.showPlanned, styles: { ...ov.pointMode }, wellSize: ov.wellSize, tlYear: txt(document.querySelector('#tl-year')), tlReadout: txt(document.querySelector('#tl-readout')), tlShown: !document.querySelector('#timeline').hidden, hud: txt(document.querySelector('#readout')), legend: txt(document.querySelector('#legend')).slice(0, 240), legendKeys: document.querySelectorAll('#legend .lkey').length, hash: location.hash, lod: app.model.lodId, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null } }
  /** Column placement: tops on the ground, sleeves inside their bodies, depth provenance per set. */
  Q.columnsCheck = (key) => {
    const C = app.overlays.columns; C._ensureHeights(key); const H = C.heights[key], P = app.data.points[key], n = H.h.length
    let topOff = 0, sleeveOut = 0, sleeves = 0, maxTop = 0, deep2 = 0, maxDepth = 0; const modes = [0, 0, 0]
    for (let i = 0; i < n; i++) {
      const g = app.overlays.groundKm(P.x[i], P.y[i]); const d = Math.abs(H.zTop[i] - g); if (d > maxTop) maxTop = d; if (d > 1e-4) topOff++
      modes[H.mode[i]]++; if (H.h[i] > 2) deep2++; if (H.h[i] > maxDepth) maxDepth = H.h[i]
      if (H.sleeveH && H.sleeveH[i] > 0) { sleeves++; if (H.sleeveZ[i] > H.zTop[i] + 1e-6 || H.sleeveZ[i] - H.sleeveH[i] < H.zTop[i] - H.h[i] - 1e-6) sleeveOut++ }
    }
    return { n, topsOffGround: topOff, maxTopOffsetM: Math.round(maxTop * 1e6) / 1000, sleeves, sleevesOutsideBody: sleeveOut, modes: { fallback: modes[0], data: modes[1], model: modes[2] }, deeperThan2km: deep2, maxDepthM: Math.round(maxDepth * 1000), heightsMs: C.stats.heightsMs[key] }
  }
  /** Centroid of a polygon feature's first ring that actually lies inside it (scene km), or null. */
  Q.insidePoint = (kind, index) => {
    const D = app.data, items = { tenures: D.tenures, mines: D.mines, basins: D.basins, cma: [D.cma] }[kind], f = items[index]; if (!f) return null
    const ring = f.rings[0][0]; let cx = 0, cy = 0; for (const p of ring) { cx += p[0]; cy += p[1] } cx /= ring.length; cy /= ring.length
    const tries = [[cx, cy], ...ring.filter((_, i) => i % Math.max(1, Math.floor(ring.length / 40)) === 0).map(p => [(p[0] * 2 + cx) / 3, (p[1] * 2 + cy) / 3])]
    for (const [x, y] of tries) { const h = app.overlays.polygonAt(x, y, { visibleOnly: false, kinds: [kind] }); if (h && h.index === index) return { x, y } }
    return null
  }
  /** The timeline readout for a list of years (the numbers are checked against the data facts). */
  Q.readouts = (years) => Object.fromEntries(years.map(y => [y, app.timeline.readoutText(y)]))
  /** The hover chip: it must not be drawn while its hidden attribute is set (an author display rule would override [hidden]). */
  Q.chipCheck = () => { const c = document.querySelector('#hover-chip'), cs = getComputedStyle(c), r = c.getBoundingClientRect(); return { hiddenAttr: c.hidden, display: cs.display, drawnWhileHidden: c.hidden && cs.display !== 'none' && r.width > 0, rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }, text: c.textContent.trim().replace(/\s+/g, ' ').slice(0, 80) } }
  /** A click as the app's own handler sees it (pointerdown then pointerup at one point, dispatched back to back on the canvas). */
  Q.clickAt = (x, y) => {
    const c = app.viewer.canvas, o = { clientX: x, clientY: y, button: 0, buttons: 1, bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true }
    c.dispatchEvent(new PointerEvent('pointerdown', o)); c.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 }))
    const p = document.querySelector('#bore-panel'); return { open: !p.hidden, title: txt(p.querySelector('.bp-title')), selected: { ...app.overlays.columns.selected } }
  }
  /** Page side timing of the last real pointer click (the app drops a click that lasts over 600 ms or moves over 6 px). */
  Q.watchClicks = () => { const c = app.viewer.canvas; Q.lastClick = {}; c.addEventListener('pointerdown', e => { Q.lastClick = { down: performance.now(), x: e.clientX, y: e.clientY } }); c.addEventListener('pointerup', e => { Q.lastClick.ms = Math.round(performance.now() - Q.lastClick.down); Q.lastClick.moved = Math.hypot(e.clientX - Q.lastClick.x, e.clientY - Q.lastClick.y) }) }
  Q.watchClicks()
  // a small seeded generator so the random cursor positions repeat between runs
  Q.rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  window.__qa = Q
})

/** Overlapping floating boxes and boxes outside the viewport (from Q.boxes). */
function overlaps(B) {
  const keys = Object.keys(B).filter(k => !k.startsWith('_')), bad = []
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = B[keys[i]], b = B[keys[j]]
    const ox = Math.min(a.r, b.r) - Math.max(a.x, b.x), oy = Math.min(a.b, b.b) - Math.max(a.y, b.y)
    if (ox > 2 && oy > 2) bad.push(`${keys[i]} x ${keys[j]} (${ox}x${oy}px)`)
  }
  for (const k of keys) { const a = B[k]; if (a.x < -1 || a.y < -1 || a.r > B._vw + 1 || a.b > B._vh + 1) bad.push(`${k} leaves the viewport (${a.x},${a.y})..(${a.r},${a.b})`) }
  return bad
}

;(async () => {
  const browser = await chromium.launch({ headless: true, args: ARGS })
  const page = await browser.newPage(MOBILE ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 })
  watch(page)
  const summary = { mobile: MOBILE, url: URL, groups: GROUPS ? [...GROUPS] : 'all', steps: {}, perf: {}, checks: {} }
  const booted = await boot(page, MOBILE ? '#v=story' : '#v=explore')
  Object.assign(summary, booted)
  const ev = (fn, ...args) => page.evaluate(fn, ...args)
  // the hover chip before anything has been hovered: it must not be drawn as an empty pill
  summary.checks.hoverChipAtBoot = await ev(() => window.__qa.chipCheck())
  log(`[check hover chip at boot] ${JSON.stringify(summary.checks.hoverChipAtBoot)}${summary.checks.hoverChipAtBoot.drawnWhileHidden ? ' | DRAWN WHILE HIDDEN' : ''}`)
  const settle = async (ms = 2500) => { await sleep(ms); await ev(() => new Promise(r => { window.app.viewer.requestRender(); requestAnimationFrame(() => requestAnimationFrame(r)) })); await sleep(250) }
  const shot = async (name, wait = 2500) => { await settle(wait); await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 180000 }); log(`[shot] ${name}`) }
  /** Record a step: scene state, floating boxes and their overlaps, copy scan, text overflow. */
  const record = async (name, extra = {}) => {
    const st = await ev(() => ({ state: window.__qa.state(), boxes: window.__qa.boxes(), scan: window.__qa.scan(), overflow: window.__qa.overflow() }))
    st.overlaps = overlaps(st.boxes); Object.assign(st, extra)
    summary.steps[name] = st
    const flags = [st.overlaps.length ? `overlaps ${st.overlaps.join('; ')}` : '', st.scan.dashes.length ? `dashes ${st.scan.dashes.length}` : '', st.scan.bad.length ? `bad text ${st.scan.bad.join(' | ')}` : '', st.overflow.length ? `overflow ${st.overflow.length}` : ''].filter(Boolean)
    log(`[state ${name}] year ${st.state.year} ${st.state.on} d3 ${st.state.d3.join('+') || 'none'} counts ${JSON.stringify(st.state.counts)}${st.state.tlShown ? ` tl "${st.state.tlReadout.slice(0, 90)}"` : ''}${flags.length ? ' | ' + flags.join(' | ') : ''}`)
    return st
  }
  const cam = (o) => ev((o) => window.app.cameraTo({ ...o, transition: false }), o)
  /** Where a feature sits on screen once the camera has settled (a column by its slot, else a ground point), and which floating boxes cover it. */
  const featureOn = (key, i, x, y) => ev(({ key, i, x, y }) => {
    const Q = window.__qa, C = window.app.overlays.columns; let scr = null
    if (key) { const S = C.sets[key], s = S.indexSlot[i]; if (s >= 0) scr = Q.toScreen(S.px[s], S.py[s], S.pz[s]) }
    if (!scr) scr = Q.groundScreen(x, y)
    return { x: Math.round(scr.x), y: Math.round(scr.y), ...Q.covered(scr.x, scr.y) }
  }, { key, i, x, y })

  // ------------------------------------------------------------------ Explore scenarios (desktop)
  if (!MOBILE && want('explore')) {
    // 1. surface mode with the tenures and the mines from the top: the story map's "just this" view
    await ev(() => { const app = window.app; app.enterExplore(false); app.reset(); app.surfaceOnly(); app.setOverlay('tenures', true); app.setOverlay('mines', true); app.preset('top', false) })
    await settle(3000)
    const hov = await ev(() => { const Q = window.__qa, D = window.app.data; const i = D.tenures.findIndex(t => t.holder === 'QGC (Shell)' && t.existing > 200); const p = Q.insidePoint('tenures', i); if (!p) return null; const s = Q.groundScreen(p.x, p.y); return { i, holder: D.tenures[i].holder, tenure: D.tenures[i].tenure, x: s.x, y: s.y } })
    let chip = null
    if (hov) { await page.mouse.move(hov.x - 30, hov.y - 30); await sleep(90); await page.mouse.move(hov.x, hov.y); await sleep(250); chip = await ev(() => { const c = document.querySelector('#hover-chip'); return { hidden: c.hidden, text: c.textContent.trim().replace(/\s+/g, ' ').slice(0, 140), cursor: window.app.viewer.canvas.style.cursor } }) }
    await shot('explore-01-surface-tenures-mines-top', 800)
    await record('explore-01-surface-tenures-mines-top', { hover: { at: hov, chip } })
    await page.mouse.move(5, 500)

    // 2. CSG wells as columns through the years, low camera over Miles (the model hidden, the surface translucent)
    await ev(() => { const app = window.app; app.borePanel.hide(); app.setOverlay('tenures', false); app.setOverlay('mines', false); app.setOverlay('csg', true); app.set3D('csg', true); app.setPointStyle('csg', 'operator') })
    summary.checks.csgColumns = await ev(() => window.__qa.columnsCheck('csg'))
    log(`[check csg columns] ${JSON.stringify(summary.checks.csgColumns)}`)
    for (const y of [2008, 2016, 2025, 2045]) {
      await ev((y) => { const app = window.app; app.setShowPlanned(y >= 2025); app.setYear(y) }, y)
      await cam({ place: 'miles', dist: 120, az: 150, el: 30 })
      await shot(`explore-02-csg3d-${y}-miles`)
      await record(`explore-02-csg3d-${y}-miles`)
    }
    // the owner's complaint for the record: the same columns with every formation on (the Data tab shows its hint)
    await ev(() => { const app = window.app; app.setYear(2016); app.setShowPlanned(false); app.model.setAllVisible(true); app.setSurface(false); app._showTab('data') })
    await shot('explore-02x-csg3d-2016-model-on', 2500)
    await record('explore-02x-csg3d-2016-model-on', { hintShown: await ev(() => !document.querySelector('#data-model-hint').hidden) })
    await ev(() => { window.app.surfaceOnly(); window.app._showTab('layers') })

    // 3. water supply bores as columns near Dalby in 2024, by aquifer then by volume
    await ev(() => { const app = window.app; app.setOverlay('csg', false); app.setOverlay('wu', true); app.set3D('wu', true); app.setPointStyle('wu', 'formation'); app.setYear(2024) })
    summary.checks.wuColumns = await ev(() => window.__qa.columnsCheck('wu'))
    log(`[check wu columns] ${JSON.stringify(summary.checks.wuColumns)}`)
    await cam({ place: 'dalby', dist: 45, az: 160, el: 35 })
    await shot('explore-03-wu3d-2024-dalby-aquifer')
    await record('explore-03-wu3d-2024-dalby-aquifer')
    await ev(() => window.app.setPointStyle('wu', 'volume'))
    await shot('explore-04-wu3d-2024-dalby-volume', 1500)
    await record('explore-04-wu3d-2024-dalby-volume')

    // 4. the bore register, affected bores only, as columns over Chinchilla
    await ev(() => { const app = window.app; app.setOverlay('wu', false); app.setPointStyle('wu', 'formation'); app.setOverlay('reg', true); app.set3D('reg', true); app.setRegFilter(true); app.setYear(9999) })
    summary.checks.regColumns = await ev(() => window.__qa.columnsCheck('reg'))
    log(`[check reg columns] ${JSON.stringify(summary.checks.regColumns)}`)
    await cam({ place: 'chinchilla', dist: 90, az: 150, el: 42 })
    await shot('explore-05-reg3d-affected-chinchilla')
    await record('explore-05-reg3d-affected-chinchilla')
  }

  // ------------------------------------------------------------------ popups (desktop)
  if (!MOBILE && want('popups')) {
    // a CSG well: hover and click the column itself, then make sure the intended well is open
    const csg = await ev(() => {
      const app = window.app, P = app.data.points.csg, Q = window.__qa
      app.borePanel.hide(); app.setOverlay('reg', false); app.setOverlay('csg', true); app.set3D('csg', true); app.setShowPlanned(false); app.setYear(9999); app.surfaceOnly()
      let i = -1, best = 0
      for (let k = 0; k < P.x.length; k++) if (!P.planned[k] && P.depth[k] > 0 && P.inlet1 && P.inlet1[k] > P.inlet0[k] && P.inlet0[k] > 0 && P.first[k] >= 2010 && P.sum[k] > best) { best = P.sum[k]; i = k }
      app.cameraTo({ x: P.x[i], y: P.y[i], z: app.overlays.groundKm(P.x[i], P.y[i]) * app.model.exag, dist: 14, az: 150, el: 26, transition: false })
      return { i, name: P.name(i), depth: P.depth[i], inlet: [P.inlet0[i], P.inlet1[i]], sum: P.sum[i], first: P.first[i], last: P.last[i] }
    })
    await settle(1200)
    // the camera settles on the next frame, so the column is projected to the screen only now
    csg.screen = await ev((i) => { const Q = window.__qa, C = window.app.overlays.columns, s = C.sets.csg.indexSlot[i]; return s >= 0 ? Q.toScreen(C.sets.csg.px[s], C.sets.csg.py[s], C.sets.csg.pz[s] - C.sets.csg.ph[s] * 0.35) : null }, csg.i)
    const click = { chip: null, opened: null }
    if (csg.screen) {
      log(`[popup csg] ${csg.name} (index ${csg.i}) projected to ${Math.round(csg.screen.x)},${Math.round(csg.screen.y)} at ${csg.screen.dist.toFixed(1)} km`)
      await page.mouse.move(csg.screen.x - 40, csg.screen.y - 40); await sleep(90); await page.mouse.move(csg.screen.x, csg.screen.y); await sleep(250)
      // the chip and the direct pick at that screen point (the hover path the chip comes from)
      click.chip = await ev(({ x, y }) => { const app = window.app, pt = app._pickPoint(app._pickContext(x, y), 9); return { ...window.__qa.chipCheck(), directPick: pt ? { key: pt.key, index: pt.index } : null, cursor: app.viewer.canvas.style.cursor } }, csg.screen)
      await page.mouse.click(csg.screen.x, csg.screen.y); await sleep(500)
      click.opened = await ev(() => { const p = document.querySelector('#bore-panel'); return { open: !p.hidden, title: p.querySelector('.bp-title').textContent.trim(), selected: { ...window.app.overlays.columns.selected }, halo: window.app.overlays.columns.halo.visible, timing: window.__qa.lastClick } })
      // a click the app's handler sees back to back, in case the real one was slowed by a swiftshader frame
      if (!click.opened.open) click.synthetic = await ev(({ x, y }) => window.__qa.clickAt(x, y), csg.screen)
      await page.mouse.move(5, 500); await sleep(120)
      click.chipAfterLeave = await ev(() => window.__qa.chipCheck())
      log(`[popup csg click] chip ${JSON.stringify(click.chip)} | real click ${JSON.stringify(click.opened)}${click.synthetic ? ` | synthetic ${JSON.stringify(click.synthetic)}` : ''} | chip after moving away ${JSON.stringify(click.chipAfterLeave)}`)
    }
    await ev((i) => { const app = window.app; if (app.overlays.columns.selected.index !== i || document.querySelector('#bore-panel').hidden) app._openPoint({ key: 'csg', index: i }) }, csg.i)
    await shot('popup-01-csg-well', 1500)
    const csgPanel = await ev((i) => { const Q = window.__qa, C = window.app.overlays.columns, s = C.sets.csg.indexSlot[i]; const scr = Q.toScreen(C.sets.csg.px[s], C.sets.csg.py[s], C.sets.csg.pz[s]); return { panel: Q.panel(), feature: { x: Math.round(scr.x), y: Math.round(scr.y), ...Q.covered(scr.x, scr.y) }, depthInfo: window.app.overlays.depthInfo('csg', i) } }, csg.i)
    await record('popup-01-csg-well', { well: csg, click, ...csgPanel })
    log(`[popup csg] ${csgPanel.panel.title} | ${csgPanel.panel.rows.join(' | ')}`)

    // a planned well's popup rows (the tenure start) for the record
    summary.checks.plannedPopup = await ev(() => { const app = window.app, P = app.data.points.csg; let i = -1; for (let k = 0; k < P.x.length; k++) if (P.planned[k] && P.start && P.start[k] > 2026) { i = k; break } if (i < 0) return null; app.borePanel.showCsg(i); return { i, ...window.__qa.panel() } })

    // a water supply bore with its yearly chart
    const wu = await ev(() => {
      const app = window.app, P = app.data.points.wu, Q = window.__qa
      app.borePanel.hide(); app.setOverlay('csg', false); app.setOverlay('wu', true); app.set3D('wu', true); app.setYear(9999)
      let i = -1, best = 0
      for (let k = 0; k < P.x.length; k++) if (P.ml[k] > best && P.y1[k] >= 2022 && P.k && P.k[k] !== 255 && P.k[k] !== 1) { best = P.ml[k]; i = k }
      app.cameraTo({ x: P.x[i], y: P.y[i], z: app.overlays.groundKm(P.x[i], P.y[i]) * app.model.exag, dist: 24, az: 160, el: 30, transition: false })
      app._openPoint({ key: 'wu', index: i })
      return { i, rn: P.rn[i], ml: P.ml[i], k: P.k[i], x: P.x[i], y: P.y[i], panel: Q.panel(), depthInfo: app.overlays.depthInfo('wu', i) }
    })
    await shot('popup-02-water-bore', 2000)
    wu.feature = await featureOn('wu', wu.i, wu.x, wu.y)
    await record('popup-02-water-bore', wu)
    log(`[popup wu] ${wu.panel.title} | ${wu.panel.rows.join(' | ')} | h4 ${wu.panel.h4.join(',')} charts ${wu.panel.charts}`)

    // a register bore with its drawdown chart: the story's example bore, found by RN
    const reg = await ev(() => {
      const app = window.app, P = app.data.points.reg, Q = window.__qa
      app.borePanel.hide(); app.setOverlay('wu', false); app.setOverlay('reg', true); app.set3D('reg', true)
      const rn = app.exampleBoreRN(); let i = -1; for (let k = 0; k < P.rn.length; k++) if (P.rn[k] === rn) { i = k; break }
      if (i < 0) return { rn, i }
      if (P.cat[i] === 0) app.setRegFilter(false)
      app.cameraTo({ x: P.x[i], y: P.y[i], z: app.overlays.groundKm(P.x[i], P.y[i]) * app.model.exag, dist: 22, az: 160, el: 30, transition: false })
      app._openPoint({ key: 'reg', index: i })
      const series = app.boreSeries.series(rn)
      return { rn, i, cat: app.data.lookups.cat[P.cat[i]], x: P.x[i], y: P.y[i], hasSeries: !!series, year5: series && series.year5, maxP50: series && series.maxP50, panel: Q.panel(), depthInfo: app.overlays.depthInfo('reg', i) }
    })
    await shot('popup-03-register-bore', 2000)
    if (reg.panel) reg.feature = await featureOn('reg', reg.i, reg.x, reg.y)
    await record('popup-03-register-bore', reg)
    log(`[popup reg] RN ${reg.rn} ${reg.panel ? reg.panel.title + ' | ' + reg.panel.rows.join(' | ') + ' | h4 ' + reg.panel.h4.join(',') : 'not found'}`)
    // the drawdown chart sits below the fold of the panel: scroll it into view for its own shot
    if (reg.panel && reg.panel.charts) {
      reg.chartScrolled = await ev(() => { const p = document.querySelector('#bore-panel'), h = p.querySelector('h4'); if (!h) return null; h.scrollIntoView({ block: 'start' }); const r = p.querySelector('svg').getBoundingClientRect(), pr = p.getBoundingClientRect(); return { scrollTop: p.scrollTop, chartInView: r.top >= pr.top - 1 && r.bottom <= pr.bottom + 1, chart: { y: Math.round(r.top), h: Math.round(r.height) } } })
      await shot('popup-03b-register-bore-chart', 800)
      log(`[popup reg chart] ${JSON.stringify(reg.chartScrolled)}`)
    }

    // a tenure and a mine, through polygonAt at a point inside each (the click path), then a basin and the CMA
    const ten = await ev(() => {
      const app = window.app, D = app.data, Q = window.__qa
      app.borePanel.hide(); app.setOverlay('reg', false); app.setRegFilter(true); app.setOverlay('tenures', true); app.surfaceOnly()
      const i = D.tenures.findIndex(t => t.holder === 'QGC (Shell)' && t.existing > 200), p = Q.insidePoint('tenures', i)
      app.cameraTo({ x: p.x, y: p.y, z: app.overlays.groundKm(p.x, p.y) * app.model.exag, dist: 90, az: 150, el: 50, transition: false })
      const hit = app.overlays.polygonAt(p.x, p.y); app.borePanel.showPolygon(hit)
      return { i, hit, at: p, tenure: D.tenures[i].tenure, panel: Q.panel() }
    })
    await shot('popup-04-tenure', 2000)
    ten.feature = await featureOn(null, -1, ten.at.x, ten.at.y)
    await record('popup-04-tenure', ten)
    log(`[popup tenure] ${ten.panel.title} | ${ten.panel.rows.join(' | ')}`)
    const mine = await ev(() => {
      const app = window.app, D = app.data, Q = window.__qa
      app.borePanel.hide(); app.setOverlay('mines', true)
      const i = D.mines.findIndex(m => m.status === 'Operational'), p = Q.insidePoint('mines', i)
      app.cameraTo({ x: p.x, y: p.y, z: app.overlays.groundKm(p.x, p.y) * app.model.exag, dist: 40, az: 160, el: 45, transition: false })
      const hit = app.overlays.polygonAt(p.x, p.y); app.borePanel.showPolygon(hit)
      return { i, hit, at: p, panel: Q.panel() }
    })
    await shot('popup-05-mine', 2000)
    mine.feature = await featureOn(null, -1, mine.at.x, mine.at.y)
    await record('popup-05-mine', mine)
    log(`[popup mine] ${mine.panel.title} | ${mine.panel.rows.join(' | ')}`)
    const basin = await ev(() => {
      const app = window.app, D = app.data, Q = window.__qa
      app.borePanel.hide(); app.setOverlay('mines', false); app.setOverlay('tenures', false); app.setOverlay('basins', true); app.preset('overview', false)
      const [x, y] = app._placeKm('miles'); const hit = app.overlays.polygonAt(x, y, { kinds: ['basins'] }); app.borePanel.showPolygon(hit || { kind: 'basins', index: D.basins.findIndex(b => b.name === 'Surat Basin') })
      return { hit, at: { x, y }, name: hit ? D.basins[hit.index].name : null, raw: hit ? { age: D.basins[hit.index].age, depth: D.basins[hit.index].depth, activity: D.basins[hit.index].activity } : null, panel: Q.panel() }
    })
    await shot('popup-06-basin', 2500)
    basin.feature = await featureOn(null, -1, basin.at.x, basin.at.y)
    await record('popup-06-basin', basin)
    log(`[popup basin] ${basin.panel.title} | ${basin.panel.rows.join(' | ')}`)
    const cma = await ev(() => { const app = window.app; app.borePanel.hide(); app.setOverlay('basins', false); app.borePanel.showCma(); return { panel: window.__qa.panel() } })
    await shot('popup-07-cma', 1000)
    await record('popup-07-cma', cma)
    log(`[popup cma] ${cma.panel.title} | ${cma.panel.rows.join(' | ')}`)
  }

  // ------------------------------------------------------------------ Data tab, legend, timeline (desktop)
  if (!MOBILE && want('ui')) {
    await ev(() => { const app = window.app; app.borePanel.hide(); app.enterExplore(false); app.surfaceOnly(); app.setOverlay('csg', true); app.set3D('csg', true); app.setPointStyle('csg', 'operator'); app.setShowPlanned(false); app.setYear(2016); app._showTab('data'); const chev = document.querySelector('.ditem[data-key="csg"] .dchev'); if (chev && !chev.closest('.ditem').classList.contains('expanded')) chev.click() })
    await cam({ place: 'miles', dist: 160, az: 150, el: 38 })
    await shot('ui-01-data-tab', 2500)
    const dataTab = await ev(() => { const root = document.querySelector('[data-pane="data"]'); return { captions: [...root.querySelectorAll('.ditem .dnm small')].map(s => s.textContent), rowsOn: [...root.querySelectorAll('.ditem.on')].map(r => r.dataset.key), optsVisible: [...root.querySelectorAll('.ditem')].filter(r => { const o = r.querySelector('.dopts'); return o && getComputedStyle(o).display !== 'none' }).map(r => r.dataset.key), moreVisible: [...root.querySelectorAll('.ditem')].filter(r => { const o = r.querySelector('.dmore'); return o && getComputedStyle(o).display !== 'none' }).map(r => r.dataset.key), hint: !document.querySelector('#data-model-hint').hidden, wellsize: document.querySelector('#wellsize-val').textContent, paneScroll: root.scrollHeight, paneClient: root.clientHeight } })
    await record('ui-01-data-tab', { dataTab })
    log(`[data tab] on ${dataTab.rowsOn.join(',')} opts ${dataTab.optsVisible.join(',')} more ${dataTab.moreVisible.join(',')} captions ${dataTab.captions.length}`)

    // the legend with two categorical keys (CSG wells by operator with the stopped swatch, tenures by holder)
    await ev(() => { const app = window.app; app.setOverlay('tenures', true); app._showTab('layers') })
    await settle(1500)
    await page.locator('#legend').screenshot({ path: `${OUT}/ui-02-legend-crop.png` }); log('[shot] ui-02-legend-crop')
    await shot('ui-02-legend', 500)
    const legend = await ev(() => { const L = document.querySelector('#legend'); const keys = [...L.querySelectorAll('.lkey')].map(k => { const sw = [...k.querySelectorAll('.key i')].map(i => i.style.background || i.style.color); const dup = sw.filter((c, j) => c && sw.indexOf(c) !== j); return { title: k.querySelector('h4').textContent, rows: k.querySelectorAll('.key span').length, duplicateSwatches: [...new Set(dup)], note: (k.querySelector('.note') || {}).textContent || '' } }); return { keys, h: Math.round(L.getBoundingClientRect().height), scrollH: L.scrollHeight, clientH: L.clientHeight, fontPx: getComputedStyle(L.querySelector('.key span') || L).fontSize } })
    await record('ui-02-legend', { legend })
    log(`[legend] ${JSON.stringify(legend)}`)
    // the water bore aquifer key too (the palette repeats a swatch: the known issue)
    summary.checks.wuLegend = await ev(() => { const app = window.app; app.setOverlay('tenures', false); app.setOverlay('csg', false); app.setOverlay('wu', true); app.set3D('wu', true); const L = document.querySelector('#legend'); const sw = [...L.querySelectorAll('.lkey .key i')].map(i => i.style.background); const labels = [...L.querySelectorAll('.lkey .key span')].map(s => s.textContent); const dup = {}; sw.forEach((c, j) => { (dup[c] = dup[c] || []).push(labels[j]) }); app.setOverlay('wu', false); app.setOverlay('csg', true); return Object.fromEntries(Object.entries(dup).filter(([, v]) => v.length > 1)) })

    // the timeline playing: two frames, then the readout wording at the years that matter
    await ev(() => { const app = window.app; app.setYear(2000); document.querySelector('#tl-play').click() })
    await cam({ place: 'miles', dist: 170, az: 150, el: 36 })
    await sleep(1500); await page.screenshot({ path: `${OUT}/ui-03-timeline-playing-1.png` }); log('[shot] ui-03-timeline-playing-1')
    const f1 = await ev(() => ({ year: window.app.overlays.year, playing: window.app.timeline.playing, pressed: document.querySelector('#tl-play').getAttribute('aria-pressed'), readout: document.querySelector('#tl-readout').textContent }))
    await sleep(1700); await page.screenshot({ path: `${OUT}/ui-03-timeline-playing-2.png` }); log('[shot] ui-03-timeline-playing-2')
    const f2 = await ev(() => { const r = { year: window.app.overlays.year, playing: window.app.timeline.playing, readout: document.querySelector('#tl-readout').textContent }; document.querySelector('#tl-play').click(); r.pausedYear = window.app.overlays.year; r.playingAfter = window.app.timeline.playing; return r })
    summary.checks.timelinePlay = { frame1: f1, frame2: f2 }
    summary.checks.readouts = await ev(() => window.__qa.readouts([1995, 2005, 2015, 2024, 2025, 2026, 2030, 2040, 2060, 9999]))
    await record('ui-03-timeline-playing-2')
    log(`[timeline] ${JSON.stringify(summary.checks.timelinePlay)}`)
    for (const [y, t] of Object.entries(summary.checks.readouts)) log(`[readout ${y}] ${t}`)
  }

  // ------------------------------------------------------------------ performance (desktop)
  if (!MOBILE && want('perf')) {
    await ev(() => { const app = window.app; app.borePanel.hide(); app.timeline.pause(); app.enterExplore(false); app.surfaceOnly(); for (const k of ['csg', 'wu', 'reg']) { app.setOverlay(k, true); app.set3D(k, true) } app.setRegFilter(false); app.setShowPlanned(true); app.setYear(9999); app.preset('overview', false) })
    await settle(3000)
    const measure = (tag) => ev(async (tag) => {
      const app = window.app, v = app.viewer, C = app.overlays.columns, Q = window.__qa
      const avg = a => a.reduce((s, x) => s + x, 0) / a.length, round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d
      const info = v.renderer.info; info.autoReset = false
      const frames = []
      for (let i = 0; i < 30; i++) { await new Promise(r => requestAnimationFrame(r)); info.reset(); const t = performance.now(); v.composer.render(1 / 60); frames.push(performance.now() - t) }
      const draw = { calls: info.render.calls, triangles: info.render.triangles, points: info.render.points }
      info.autoReset = true
      const r = v.canvas.getBoundingClientRect(), rnd = Q.rng(42), pts = []
      for (let i = 0; i < 50; i++) pts.push([r.left + r.width * (0.05 + 0.9 * rnd()), r.top + r.height * (0.05 + 0.9 * rnd())])
      const hover = [], pickOnly = []; let hoverHits = 0
      for (const [x, y] of pts) { const t = performance.now(); const ctx = app._pickContext(x, y); const t1 = performance.now(); const h = app._pickPoint(ctx, 9); pickOnly.push(performance.now() - t1); if (!h) app._pickPolygon(ctx, true); hover.push(performance.now() - t); if (h) hoverHits++ }
      const click = []; let clickHits = 0
      for (const [x, y] of pts) { const t = performance.now(); const ctx = app._pickContext(x, y); const h = app._pickPoint(ctx, 10) || app._pickPolygon(ctx); click.push(performance.now() - t); if (h) clickHits++ }
      return { tag, frameJsMs: { avg: round(avg(frames)), max: round(Math.max(...frames)), min: round(Math.min(...frames)) }, draw, hoverMs: { avg: round(avg(hover)), max: round(Math.max(...hover)) }, pickPointMs: { avg: round(avg(pickOnly)), max: round(Math.max(...pickOnly)) }, hoverHits, clickMs: { avg: round(avg(click)), max: round(Math.max(...click)) }, clickHits, counts: C.counts(), heightsMs: { ...C.stats.heightsMs }, rebuildMs: { ...C.stats.rebuildMs }, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, lod: app.model.lodId }
    }, tag)
    summary.perf.overview = await measure('overview, csg+wu+reg 3D, all bores, planned on')
    await shot('perf-01-all-3d-overview', 500)
    await record('perf-01-all-3d-overview')
    log(`[perf overview] ${JSON.stringify(summary.perf.overview)}`)
    await cam({ place: 'miles', dist: 120, az: 150, el: 30 })
    await settle(1500)
    summary.perf.dense = await measure('low over Miles, csg+wu+reg 3D')
    await shot('perf-02-all-3d-miles', 500)
    log(`[perf dense] ${JSON.stringify(summary.perf.dense)}`)
    await ev(() => { const app = window.app; app.setRegFilter(true); app.setShowPlanned(false); for (const k of ['wu', 'reg']) { app.set3D(k, false); app.setOverlay(k, false) } })
  }

  // ------------------------------------------------------------------ story chapters (desktop and mobile)
  if (want('story')) {
    const n = await ev(() => window.app.story.chapters.length)
    await ev(() => { const app = window.app; app.borePanel.hide(); if (app.appMode !== 'story') app.enterStory(0) })
    for (const i of CH) {
      if (i < 0 || i >= n) continue
      const id = await ev((i) => { window.app.story.go(i); return window.app.story.chapters[i].id }, i)
      const name = `story-${String(i).padStart(2, '0')}-${id}${MOBILE ? '-mobile' : ''}`
      await shot(name, i === 6 ? 6000 : 5000)
      const card = await ev(() => { const c = document.querySelector('.story-card'); return { scrollH: c.scrollHeight, clientH: c.clientHeight, overflows: c.scrollHeight > c.clientHeight + 2, exploreBtnVisible: (() => { const b = document.querySelector('.story-explore'); const r = b.getBoundingClientRect(), cr = c.getBoundingClientRect(); return r.bottom <= cr.bottom + 1 && r.top >= cr.top - 1 })(), words: (document.querySelector('.story-body').innerText.match(/\S+/g) || []).length, keyItems: document.querySelectorAll('.story-key .ki').length, stats: [...document.querySelectorAll('.story-stats .stat')].map(s => s.textContent.trim().replace(/\s+/g, ' ')) } })
      await record(name, { card })
      log(`[story ${i} ${id}] words ${card.words} key ${card.keyItems} card ${card.scrollH}/${card.clientH}${card.overflows ? ' OVERFLOWS' : ''} explore button ${card.exploreBtnVisible ? 'in view' : 'scrolled off'} stats ${card.stats.join(' | ')}`)
      if (i === 6) { await shot(`${name}-end`, 17000); await record(`${name}-end`) }
    }
  }

  // ------------------------------------------------------------------ the Explore sheet on a phone
  if (MOBILE && want('explore')) {
    await ev(() => { const app = window.app; app.enterExplore(false); app.reset(); app.surfaceOnly(); app.setOverlay('csg', true); app.set3D('csg', true); app.setYear(2016) })
    await cam({ place: 'miles', dist: 160, az: 150, el: 36 })
    await shot('mobile-explore-01-csg3d-timeline', 2500)
    await record('mobile-explore-01-csg3d-timeline')
    await ev(() => window.app._showTab('data'))
    await shot('mobile-explore-02-data-tab', 1500)
    await record('mobile-explore-02-data-tab')
    const pop = await ev(() => { const app = window.app, P = app.data.points.csg; let i = -1, best = 0; for (let k = 0; k < P.x.length; k++) if (!P.planned[k] && P.depth[k] > 0 && P.sum[k] > best) { best = P.sum[k]; i = k } app._togglePanel(false); app._openPoint({ key: 'csg', index: i }); return { i, panel: window.__qa.panel() } })
    await shot('mobile-explore-03-popup', 1500)
    await record('mobile-explore-03-popup', pop)
    await ev(() => window.app.borePanel.hide())
  }

  // ------------------------------------------------------------------ wrap up
  summary.final = await ev(() => window.__qa.state())
  summary.errors = errors; summary.warnings = warnings.slice(0, 30)
  const stats = { mobile: MOBILE, loadMs: summary.loadMs, hiresMs: summary.hiresMs, lod: summary.final.lod, points: await ev(() => window.app.data.points.counts), heightsMs: (summary.perf.overview || {}).heightsMs || await ev(() => ({ ...window.app.overlays.columns.stats.heightsMs })), frameJsMs: summary.perf.overview && summary.perf.overview.frameJsMs, frameJsMsDense: summary.perf.dense && summary.perf.dense.frameJsMs, draw: summary.perf.overview && summary.perf.overview.draw, hoverMs: summary.perf.overview && summary.perf.overview.hoverMs, hoverMsDense: summary.perf.dense && summary.perf.dense.hoverMs, pickPointMs: summary.perf.overview && summary.perf.overview.pickPointMs, pickPointMsDense: summary.perf.dense && summary.perf.dense.pickPointMs, clickMs: summary.perf.overview && summary.perf.overview.clickMs, clickMsDense: summary.perf.dense && summary.perf.dense.clickMs, instances: summary.perf.overview && summary.perf.overview.counts, heapMB: summary.final.heapMB, heapMBPerf: summary.perf.overview && summary.perf.overview.heapMB, hoverChipDrawnWhileHidden: !!(summary.checks.hoverChipAtBoot && summary.checks.hoverChipAtBoot.drawnWhileHidden), consoleErrors: errors.length, warnings: warnings.length, screenshots: logs.filter(l => l.startsWith('[shot]')).length, overlapsFound: Object.entries(summary.steps).filter(([, s]) => s.overlaps && s.overlaps.length).map(([k]) => k), dashesFound: Object.entries(summary.steps).filter(([, s]) => s.scan && s.scan.dashes.length).map(([k]) => k), badTextFound: Object.entries(summary.steps).filter(([, s]) => s.scan && s.scan.bad.length).map(([k]) => k), overflowFound: Object.entries(summary.steps).filter(([, s]) => s.overflow && s.overflow.length).map(([k]) => k) }
  summary.stats = stats
  fs.writeFileSync(`${OUT}/summary.json`, JSON.stringify(summary, null, 2))
  console.log('STATS ' + JSON.stringify(stats))
  flush()
  await browser.close()
  process.exit(errors.length ? 2 : 0)
})().catch(e => { console.error(e); log(`[fatal] ${e.stack || e.message}`); flush(); process.exit(1) })
