// Parity QA: walks the feature matrix of the three reference apps (LiDAR Explorer, Bore Search Tool, Combined Water
// Data Explorer) in the built app, plus the story chapters 1, 5, 6, 7, 8, 10, 11 and 13 and the round trip, in headless
// Chromium at 1600x1000 (and 390x844 for the phone cases). Every interaction goes through the DOM like a user where
// possible (window.app otherwise), takes a named screenshot per matrix row, records every console error and page
// error (must be zero) and measures load time, heat map build times, patch build time, hover pick time over 50
// positions, frame time with columns and the drape on, and the JS heap.
// Run: node geo3d/scripts/qa_parity.cjs <outDir> [url] [desktop|mobile|all]
// Outputs in outDir: NN_*.png, log.txt, matrix.json (row id, status, screenshots, notes), metrics.json, errors.json
const { chromium } = require('playwright')
const fs = require('fs')
const OUT = process.argv[2] || 'qa-parity-out'
const URL = process.argv[3] || 'http://127.0.0.1:8787/surat3d/'
const WHAT = process.argv[4] || 'all'
fs.mkdirSync(OUT, { recursive: true })
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--enable-precise-memory-info']
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined
const J = (o) => JSON.stringify(o)
const logs = [], matrix = {}, metrics = {}, allErrors = { desktop: [], mobile: [] }
const log = (...a) => { const s = a.map(x => typeof x === 'string' ? x : J(x)).join(' '); console.log(s); logs.push(s) }
const flush = () => { fs.writeFileSync(`${OUT}/log.txt`, logs.join('\n') + '\n'); fs.writeFileSync(`${OUT}/matrix.json`, J(matrix)); fs.writeFileSync(`${OUT}/metrics.json`, JSON.stringify(metrics, null, 1)); fs.writeFileSync(`${OUT}/errors.json`, JSON.stringify(allErrors, null, 1)) }
const RANK = { cross: 0, partial: 1, tick: 2, excluded: 2 }
/** Record a matrix row: ok is true (tick), 'partial', 'excluded' or false (cross); the worst status seen wins. */
function row(id, ok, shot, note) {
  const st = ok === true ? 'tick' : ok === 'partial' ? 'partial' : ok === 'excluded' ? 'excluded' : 'cross'
  const r = matrix[id] || (matrix[id] = { status: st, shots: [], notes: [] })
  if (RANK[st] < RANK[r.status]) r.status = st
  if (shot && !r.shots.includes(shot)) r.shots.push(shot)
  if (note) r.notes.push(String(note).slice(0, 400))
  log(`  [${st}] ${id}${shot ? ' ' + shot : ''}${note ? ' · ' + String(note).slice(0, 240) : ''}`)
}
let shotN = 0
function wire(page, errors) {
  page.on('console', m => { const t = m.type(); if (t === 'error') errors.push('console: ' + m.text().slice(0, 300) + ' @ ' + ((m.location() || {}).url || '').slice(0, 120)); else if (t === 'warning') log('  [warn]', m.text().slice(0, 200)) })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')))
  page.on('requestfailed', r => { const u = r.url(); if (!/arcgis|qld\.gov/.test(u)) errors.push('requestfailed: ' + u + ' ' + (r.failure() || {}).errorText); else log('  [netfail]', u.slice(0, 100)) })
  page.on('response', r => { if (r.status() >= 400) log('  [http]', r.status(), r.url().slice(0, 140)) })
}
/** Load the app (through about:blank so a hash change is a real load), wait for every module, record the load time. */
async function ready(page, hash = '', tag = 'load') {
  await page.goto('about:blank')
  const t0 = Date.now()
  await page.goto(URL + hash, { waitUntil: 'load', timeout: 120000 })
  await page.waitForFunction(() => { const a = window.app; return a && a.data && a.overlays && a.lidar && a.lidarPanel && a.boreSearch && a.boreCard && a.areaStats && a.nearLabels && (!document.querySelector('#loader') || document.querySelector('#loader').classList.contains('done')) }, null, { timeout: 300000 })
  const loader = Date.now() - t0
  let hires = null
  if (page.viewportSize().width >= 860) {
    const ok = await page.waitForFunction(() => window.app.model.lodId === 'lod1k' && !window.app._hiresLoading && window.app.boreSeries, null, { timeout: 150000 }).then(() => true).catch(() => false)
    hires = ok ? Date.now() - t0 : 'not within 150 s'
  }
  metrics.load = metrics.load || []
  metrics.load.push({ tag, hash, loaderDoneMs: loader, fullDetailMs: hires })
  log(`  load (${tag}): loader done ${loader} ms, 1 km detail and bore series ${hires} ms`)
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const app = window.app
    window.__qa = { toasts: [] }
    window.__qa.sc = (x, y) => { const cam = app.viewer.camera, r = app.viewer.canvas.getBoundingClientRect(); cam.updateMatrixWorld(); const v = cam.position.clone().set(x, y, app._groundZ(x, y)); v.project(cam); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height] }
    window.__qa.onCanvas = (px, py) => document.elementFromPoint(px, py) === app.viewer.canvas
    let lastToast = ''
    new MutationObserver(() => { const t = document.querySelector('.toast'); if (t && t.classList.contains('show') && t.textContent !== lastToast) { lastToast = t.textContent; window.__qa.toasts.push(t.textContent) } if (t && !t.classList.contains('show')) lastToast = '' }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] })
  })
}
async function settle(page, timeout = 120000) {
  const t0 = Date.now(); let last = null
  while (Date.now() - t0 < timeout) {
    await page.waitForTimeout(400)
    const p = await page.evaluate(() => { const c = window.app.viewer.controls, v = window.app.viewer.camera.position.clone(); c.getPosition(v); return [v.x, v.y, v.z, c.active ? 1 : 0] })
    if (last && !p[3] && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) < 0.02) return true
    last = p
  }
  return false
}
async function heatReady(page, timeout = 90000) {
  await page.waitForFunction(() => { const h = window.app.overlays.heat; return ['csg', 'wu'].every(k => !h.on[k] || h.ready[k]) && h.busy === 0 }, null, { timeout })
  await page.waitForTimeout(400)
}
/** Full page screenshot; a stale hover chip is hidden first unless the chip is the subject. */
async function shot(page, name, wait = 600, { keepChip = false } = {}) {
  await page.evaluate((keep) => { const c = document.querySelector('#hover-chip'); if (c && !keep) c.hidden = true; window.app.viewer.requestRender() }, keepChip).catch(() => {})
  await page.waitForTimeout(wait)
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {})
  const file = `${String(++shotN).padStart(2, '0')}_${name}.png`
  await page.screenshot({ path: `${OUT}/${file}`, timeout: 180000 })
  log('  shot', file)
  return file
}
/** The whole detail panel in one frame (tall viewport, no max height for the moment of the shot). */
async function panelShot(page, name, sel = '#bore-panel') {
  const vp = page.viewportSize()
  await page.setViewportSize({ width: vp.width, height: 2200 })
  await page.evaluate((s) => { const p = document.querySelector(s); p.style.maxHeight = 'none'; p.scrollTop = 0 }, sel)
  await page.waitForTimeout(700)
  const file = `${String(++shotN).padStart(2, '0')}_${name}.png`
  await page.locator(sel).screenshot({ path: `${OUT}/${file}`, timeout: 180000 })
  await page.evaluate((s) => { document.querySelector(s).style.maxHeight = '' }, sel)
  await page.setViewportSize(vp)
  await page.waitForTimeout(300)
  log('  shot', file)
  return file
}
/** Element screenshot (a chart, the legend). */
async function elShot(page, sel, name) {
  const file = `${String(++shotN).padStart(2, '0')}_${name}.png`
  await page.locator(sel).first().screenshot({ path: `${OUT}/${file}`, timeout: 120000 })
  log('  shot', file)
  return file
}
async function step(name, fn, errors) {
  log(`\n== ${name}`)
  const t0 = Date.now()
  try { await fn() } catch (e) { log('  STEP FAILED', e && e.message ? e.message.slice(0, 400) : e); errors.push(`step ${name}: ${e && e.message ? e.message.slice(0, 300) : e}`) }
  log(`  (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
  flush()
}
// clicks change the hash (the app mirrors its state in the URL) and the software renderer can hold the input ack for
// long, so clicks are DOM clicks on the element (same listeners); page.mouse is used only on the canvas
const click = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no element ' + s); if (el.disabled) throw new Error('disabled ' + s); el.click() }, sel)
const clickText = (page, scope, re) => page.evaluate(([s, r]) => { const b = [...document.querySelectorAll(s + ' button, ' + s + ' a, ' + s + ' .chip')].find(b => new RegExp(r).test(b.textContent.trim())); if (!b) throw new Error('no button ' + r + ' in ' + s); b.click(); return b.textContent.trim() }, [scope, re.source])
const esc = (page) => page.evaluate(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })) })
const setInput = (page, sel, value, ev = 'input') => page.evaluate(([s, v, e]) => { const i = document.querySelector(s); i.value = v; i.dispatchEvent(new Event(e, { bubbles: true })) }, [sel, String(value), ev])
const text = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null }, sel)
const hash = (page) => page.evaluate(() => location.hash)
const toasts = (page, n = 3) => page.evaluate((n) => window.__qa.toasts.slice(-n), n)
const chipText = (page) => page.evaluate(() => { const c = document.querySelector('#hover-chip'); return c.hidden ? null : c.innerText.replace(/\s+/g, ' ').trim() })
/** Ground point among candidates (scene km) that projects onto the bare canvas: [px, py, x, y]. */
const groundPx = (page, cands) => page.evaluate((cands) => { for (const [x, y] of cands) { const [px, py] = window.__qa.sc(x, y); if (px > 4 && py > 4 && px < innerWidth - 4 && py < innerHeight - 4 && window.__qa.onCanvas(px, py)) return [px, py, x, y] } return null }, cands)
/** Visible text with an en or em dash inside the given roots (the copy rule). */
const dashScan = (page, sels) => page.evaluate((sels) => {
  const out = []
  for (const s of sels) for (const root of document.querySelectorAll(s)) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n
    while ((n = w.nextNode())) { if (/[–—]/.test(n.nodeValue)) { const el = n.parentElement; if (!el || !el.getClientRects().length) continue; out.push((el.id ? '#' + el.id : el.className ? '.' + String(el.className).split(' ')[0] : el.tagName.toLowerCase()) + ': ' + n.nodeValue.trim().slice(0, 70)) } }
  }
  return [...new Set(out)].slice(0, 10)
}, sels)
/** Horizontal overflow of the main containers and clipped text inside them. */
const overflowScan = (page) => page.evaluate(() => {
  const out = []
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page scrolls horizontally: ${document.documentElement.scrollWidth} > ${innerWidth}`)
  for (const s of ['#panel .tabpane.active', '#bore-panel', '#story', '#legend', '#explore-hint', '.hud', '#timeline']) {
    const el = document.querySelector(s); if (!el || el.hidden || !el.getClientRects().length) continue
    if (el.scrollWidth > el.clientWidth + 2) out.push(`${s} overflows horizontally: ${el.scrollWidth} > ${el.clientWidth}`)
    const r = el.getBoundingClientRect(); if (r.right > innerWidth + 1 || r.left < -1) out.push(`${s} outside the viewport: ${Math.round(r.left)}..${Math.round(r.right)}`)
  }
  return out
})
const storyState = (page) => page.evaluate(() => {
  const app = window.app, st = document.querySelector('#story')
  const q = (s) => { const e = st.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null }
  return { i: app.story.i, id: app.story.chapters[app.story.i].id, mode: app.appMode, model: app.modelState, surface: app.surface, kicker: q('.kicker'), title: q('h2') || q('h1'), keys: [...st.querySelectorAll('.ki')].map(k => k.textContent.trim()).slice(0, 8), stats: [...st.querySelectorAll('.stat')].map(s => s.textContent.replace(/\s+/g, ' ').trim()).slice(0, 6), ctas: [...st.querySelectorAll('.story-explore, .cta a, .cta button, .ctas a, .ctas button')].map(b => b.textContent.trim()), heat: { ...app.overlays.heat.on }, drape: app.lidar.drape.mode, year: app.overlays.year, contours: app.overlays.visible.contours, hash: location.hash, pill: getComputedStyle(document.querySelector('#zoom-pill')).display, hudHidden: !!(document.querySelector('.hud') && getComputedStyle(document.querySelector('.hud')).display === 'none') }
})

// ------------------------------------------------------------------------------------------------------ desktop
async function desktop(browser) {
  const errors = allErrors.desktop
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1, ignoreHTTPSErrors: true, acceptDownloads: true, geolocation: { latitude: -27.53, longitude: 151.19 }, permissions: ['geolocation', 'clipboard-read', 'clipboard-write'] })
  const page = await ctx.newPage(); wire(page, errors)
  page.setDefaultTimeout(120000)
  let FRAME = null, nChapters = 14

  await step('load', async () => {
    await ready(page, '', 'first load')
    nChapters = await page.evaluate(() => window.app.story.chapters.length)
    const s = await storyState(page)
    log('  cover:', J(s).slice(0, 300))
    const dashes = await dashScan(page, ['#story', '#panel', '.hud'])
    if (dashes.length) log('  DASHES on the cover:', J(dashes))
    await shot(page, 'cover', 800)
  }, errors)

  // ---- story chapters 1, 5, 6, 7, 8, 10, 11, 13
  for (const i of [1, 5, 6, 7, 8, 10, 11, 13]) {
    await step(`story chapter ${i}`, async () => {
      await page.evaluate((i) => window.app.enterStory(i), i)
      await page.waitForFunction((i) => window.app.story.i === i, i, { timeout: 60000, polling: 250 })   // go() sets i at once; the main thread then builds the chapter (about 10 s for chapter 8 under software rendering, more with a page full of state)
      if (i === 7 || i === 8) await heatReady(page)
      if (i === 11) {
        const drapeOk = await page.waitForFunction(() => window.app.lidar.drape.mode === 'both', null, { timeout: 60000 }).then(() => true).catch(() => false)
        FRAME = await page.evaluate(async () => { await window.app.lidar.ready(); return window.app.lidar.catalog.frame.bounds })
        log('  ch11 drape both:', drapeOk, 'frame', J(FRAME))
        await page.waitForTimeout(7500)   // the entry animation: hillshade, then the change colours after 5 s
      }
      await settle(page, i === 6 ? 15000 : 90000)
      await page.waitForTimeout(i === 6 ? 4000 : 800)
      const s = await storyState(page)
      log(`  ch${i}:`, J(s).slice(0, 700))
      const dashes = await dashScan(page, ['#story', '#legend'])
      if (dashes.length) { log('  DASHES:', J(dashes)); errors.push(`copy: chapter ${i} has an en or em dash: ${dashes[0]}`) }
      const ov = await overflowScan(page); if (ov.length) { log('  OVERFLOW:', J(ov)); errors.push(`layout: chapter ${i}: ${ov[0]}`) }
      const file = await shot(page, `story_ch${String(i).padStart(2, '0')}_${s.id}`, 900)
      if (i === 7) row('W2', s.heat.csg && !s.heat.wu && s.model === 'off', file, `chapter 7: CSG heat ${s.heat.csg}, model ${s.model}, keys ${s.keys.join(' | ')}`)
      if (i === 8) row('W2', s.heat.wu && !s.heat.csg && s.model === 'ghost', file, `chapter 8: WU heat ${s.heat.wu}, model ${s.model}, year ${s.year}`)
      if (i === 10) row('B9', s.contours === true, file, `chapter 10 contours on, keys ${s.keys.join(' | ')}`)
      if (i === 11) row('L26', s.drape === 'both' && s.model === 'off' && s.surface && s.ctas.some(c => /Explore the LiDAR/.test(c)), file, `drape ${s.drape}, model ${s.model}, keys ${s.keys.join(' | ')}, ctas ${s.ctas.join(' | ')}`)
      if (i === 11) { const inside = await groundPx(page, [[134, -173], [(FRAME[0] + FRAME[2]) / 2, (FRAME[1] + FRAME[3]) / 2], [120, -150]]); if (inside) { await page.mouse.move(inside[0], inside[1]); await page.waitForTimeout(150); await page.mouse.move(inside[0] + 2, inside[1] + 1); await page.waitForTimeout(500); const t = await chipText(page); log('  ch11 hover chip:', t); row('L15', !!t && /LiDAR .* m/.test(t), await shot(page, 'story_ch11_hover', 300, { keepChip: true }), 'hover in the frame: ' + t) } }
      metrics.storyShots = (metrics.storyShots || []).concat([{ chapter: i, id: s.id, file }])
    }, errors)
  }

  // ---- the round trip: next on the last chapter enters Explore with the chip; the top switch and T return to the chapter left
  await step('round trip', async () => {
    const last = nChapters - 1
    await page.evaluate((i) => window.app.enterStory(i), last)
    await page.waitForFunction((i) => window.app.story.i === i, last, { timeout: 60000, polling: 250 })
    await page.waitForTimeout(600)
    await click(page, '#story .story-next'); await page.waitForTimeout(800)
    const a = await page.evaluate(() => ({ mode: window.app.appMode, chip: !document.querySelector('#explore-hint').hidden, chipText: document.querySelector('#explore-hint').innerText.replace(/\s+/g, ' ').trim(), hash: location.hash }))
    log('  next on the last chapter:', J(a))
    const f1 = await shot(page, 'roundtrip_next_enters_explore', 800)
    await click(page, '#mode-switch [data-appmode="story"]'); await page.waitForTimeout(600)
    const b = await page.evaluate(() => ({ mode: window.app.appMode, i: window.app.story.i, hash: location.hash }))
    log('  top switch back to the story:', J(b))
    await page.keyboard.press('t'); await page.waitForTimeout(600)
    const c = await page.evaluate(() => ({ mode: window.app.appMode, hash: location.hash }))
    await click(page, '#explore-hint .eh-back'); await page.waitForTimeout(600)
    const d = await page.evaluate(() => ({ mode: window.app.appMode, i: window.app.story.i }))
    log('  T then Back to the story:', J(c), J(d))
    const ok = a.mode === 'explore' && a.chip && b.mode === 'story' && b.i === last && c.mode === 'explore' && d.mode === 'story' && d.i === last
    row('RT', ok, f1, `next: ${a.mode} chip ${a.chip} "${a.chipText.slice(0, 60)}"; switch: ${b.mode} ch ${b.i}; T: ${c.mode}; back: ${d.mode} ch ${d.i}`)
    // Explore from chapter 10 through the chapter's own button: the hint chip and the pulsed focus rows (the "splash" of the published bore tool)
    await page.evaluate(() => window.app.enterStory(10)); await page.waitForFunction(() => window.app.story.i === 10, null, { timeout: 60000, polling: 250 }); await page.waitForTimeout(800)
    await click(page, '#story .story-explore'); await page.waitForTimeout(900)
    const e = await page.evaluate(() => ({ mode: window.app.appMode, tab: (document.querySelector('.tab[aria-selected="true"]') || { dataset: {} }).dataset.tab, chip: document.querySelector('#explore-hint').innerText.replace(/\s+/g, ' ').trim(), pulsed: [...document.querySelectorAll('.focus-pulse')].map(e => e.dataset.key || e.id), hash: location.hash }))
    log('  explore from 10:', J(e))
    const f2 = await shot(page, 'roundtrip_explore_from_ch10_hint_chip', 600)
    row('B21', e.mode === 'explore' && /Back to the story/.test(e.chip), f2, `hint chip "${e.chip.slice(0, 90)}", pulsed ${e.pulsed.join(',')}`)
    row('RT', e.mode === 'explore' && /ch=10/.test(e.hash), f2, 'Explore from chapter 10 keeps ch=10')
    const dashes = await dashScan(page, ['#explore-hint', '#panel']); if (dashes.length) { log('  DASHES:', J(dashes)); errors.push('copy: Explore from chapter 10: ' + dashes[0]) }
  }, errors)

  // ---- LiDAR: Explore the LiDAR from chapter 11 (Advanced, Compare two, A and B generated at Cecil Plains)
  let genWall = null
  await step('L6 explore the LiDAR from chapter 11 (compare two)', async () => {
    await page.evaluate(() => window.app.enterStory(11)); await page.waitForFunction(() => window.app.story.i === 11 && window.app.lidar.drape.mode === 'both', null, { timeout: 60000, polling: 250 }); await page.waitForTimeout(1500)
    await clickText(page, '#story', /Explore the LiDAR/); await page.waitForTimeout(600)
    const s0 = await page.evaluate(() => ({ mode: window.app.appMode, tab: (document.querySelector('.tab[aria-selected="true"]') || { dataset: {} }).dataset.tab, adv: document.body.classList.contains('ld-adv'), compareHidden: document.querySelector('#ld-compare').hidden, exag: window.app.state.exag, status: document.querySelector('#ld-status').textContent }))
    log('  after the CTA:', J(s0))
    const t0 = Date.now(); let started = false, lastProg = ''
    for (;;) {
      const st = await page.evaluate(() => { const P = window.app.lidar.patches; return { busy: window.app.lidarPanel.gen.busy, a: !!P.A, b: !!P.B, prog: document.querySelector('#ld-prog span').textContent, status: document.querySelector('#ld-status').textContent } })
      if (st.busy && !started) { started = true; log('  generation started after', ((Date.now() - t0) / 1000).toFixed(1), 's') }
      if (st.prog && st.prog !== lastProg && /\b(0|25|50|75|100)%/.test(st.prog)) { log('   ', st.prog); lastProg = st.prog }
      if (started && !st.busy) break
      if (!started && Date.now() - t0 > 150000) throw new Error('generation did not start in 150 s: ' + J(st))
      if (Date.now() - t0 > 480000) throw new Error('generation did not finish in 480 s')
      await page.waitForTimeout(1000)
    }
    genWall = Date.now() - t0
    const r = await page.evaluate(() => { const P = window.app.lidar.patches; const h = (p) => p && { cap: p.capture, style: p.style, cell: p.grid.cell, size: p.grid.size, valid: p.grid.valid, buildMs: Math.round(p.ms), tilesMs: Math.round(p.grid.ms || 0) }; return { a: h(P.A), b: h(P.B), compare: window.app.lidar.compare, ghost: document.querySelector('#ld-ghost-val').textContent, labels: [...document.querySelectorAll('.ld-cmplabel')].map(e => e.textContent.replace(/\s+/g, ' ').trim()), selA: document.querySelector('#ld-cmp-a').value, selB: document.querySelector('#ld-cmp-b').value, exag: window.app.state.exag } })
    log('  patches:', J(r), 'wall', genWall, 'ms')
    metrics.patch = { profile: { wallMs: genWall, A: r.a, B: r.b } }
    await page.evaluate(() => document.querySelector('#ld-compare').scrollIntoView({ block: 'center' }))
    const f1 = await shot(page, 'lidar_compare_ghost50', 900)
    await setInput(page, '#ld-ghost', 0); await page.waitForTimeout(300)
    const g0 = await page.evaluate(() => ({ v: document.querySelector('#ld-ghost-val').textContent, labels: [...document.querySelectorAll('.ld-cmplabel')].map(e => e.textContent.replace(/\s+/g, ' ').trim()) }))
    const f2 = await shot(page, 'lidar_compare_ghost0', 500)
    await setInput(page, '#ld-ghost', 50)
    await click(page, '#ld-swap'); await page.waitForTimeout(300)
    const sw = await page.evaluate(() => ({ a: window.app.lidar.patches.A && window.app.lidar.patches.A.capture, b: window.app.lidar.patches.B && window.app.lidar.patches.B.capture, v: document.querySelector('#ld-ghost-val').textContent, selA: document.querySelector('#ld-cmp-a').value, selB: document.querySelector('#ld-cmp-b').value }))
    await click(page, '#ld-swap'); await page.waitForTimeout(300)
    await click(page, '#ld-solid [data-solid="B"]'); await page.waitForTimeout(300)
    const sb = await page.evaluate(() => ({ v: document.querySelector('#ld-ghost-val').textContent, compare: window.app.lidar.compare, labels: [...document.querySelectorAll('.ld-cmplabel')].map(e => e.className.replace(/\s+/g, ' ') + ': ' + e.textContent.replace(/\s+/g, ' ').trim()) }))
    log('  ghost 0:', J(g0), 'swap:', J(sw), 'solid B:', J(sb))
    await click(page, '#ld-solid [data-solid="A"]')
    const ok = !!r.a && !!r.b && /^Ghost · .* over .* · 50%$/.test(r.ghost) && r.labels.length === 2 && r.labels.some(l => /solid/.test(l)) && r.labels.some(l => /ghost 50%/.test(l)) && sw.a !== r.a.cap && sb.compare && sb.compare.solid === 'B'
    row('L6', ok, f1, `A ${r.a && r.a.cap} B ${r.b && r.b.cap}; "${r.ghost}"; labels ${r.labels.join(' | ')}; swap A->${sw.a}; solid B ok ${sb.compare && sb.compare.solid === 'B'}`)
    row('L6', true, f2, `ghost 0: "${g0.v}" labels ${g0.labels.join(' | ')}`)
    row('L26', s0.tab === 'lidar' && s0.adv && !s0.compareHidden && s0.exag === 3, f1, `CTA opened tab ${s0.tab}, advanced ${s0.adv}, compare ${!s0.compareHidden}, exag ${s0.exag}`)
    row('L21', s0.adv, f1, 'Advanced through the chapter profile')
    const dashes = await dashScan(page, ['[data-pane="lidar"]']); if (dashes.length) { log('  DASHES:', J(dashes)); errors.push('copy: LiDAR tab: ' + dashes[0]) }
    const ov = await overflowScan(page); if (ov.length) { log('  OVERFLOW:', J(ov)); errors.push('layout: LiDAR tab: ' + ov[0]) }
  }, errors)

  await step('L1 L2 L3 captures, timeline strip, presets', async () => {
    const c = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#ld-caps .ld-cap')].map(r => r.innerText.replace(/\s+/g, ' ').trim().slice(0, 100)), gaps: [...document.querySelectorAll('#ld-caps .ld-gap')].map(g => g.textContent.trim() + (g.classList.contains('big') ? ' (big)' : '')), swatches: document.querySelectorAll('#ld-caps .ld-cap i, #ld-caps .ld-cap .sw, #ld-caps .ld-cap [style*="background"]').length, ticks: document.querySelectorAll('#ld-strip g.tick').length, pins: [...document.querySelectorAll('#ld-strip g.pin')].map(p => p.className.baseVal || p.getAttribute('class')), years: [...document.querySelectorAll('#ld-strip text')].map(t => t.textContent).filter(t => /^\d{4}$/.test(t)), presets: [...document.querySelectorAll('[data-caps]')].map(b => b.textContent.trim()), count: document.querySelector('#ld-count').textContent.trim() }))
    log('  captures:', J(c).slice(0, 900))
    const counts = {}
    for (const p of ['None', 'Newest two', 'Oldest and newest', 'All']) { const b = await page.evaluate((p) => { const b = [...document.querySelectorAll('[data-caps]')].find(b => b.textContent.trim() === p); if (!b) return null; b.click(); return true }, p); await page.waitForTimeout(250); counts[p] = b ? await text(page, '#ld-count') : 'no button' }
    log('  preset counts:', J(counts))
    // a strip tick toggles the capture on the charts
    const tick = await page.evaluate(() => { const t = document.querySelector('#ld-strip g.tick[data-id]'); if (!t) return null; const id = t.dataset.id, before = window.app.lidarPanel.charted.has(id); t.dispatchEvent(new MouseEvent('click', { bubbles: true })); return { id, before, after: window.app.lidarPanel.charted.has(id), count: document.querySelector('#ld-count').textContent.trim() } })
    log('  tick toggle:', J(tick))
    if (tick && tick.before !== tick.after) await page.evaluate(() => { const b = [...document.querySelectorAll('[data-caps]')].find(b => b.textContent.trim() === 'All'); b && b.click() })
    await page.evaluate(() => document.querySelector('[data-group="ld-captures"]').scrollIntoView({ block: 'start' }))
    const f = await shot(page, 'lidar_captures_strip_presets', 600)
    row('L1', c.rows.length === 11 && c.gaps.length >= 9 && c.gaps.every(g => /mo between captures|y .*between captures|between captures/.test(g)), f, `${c.rows.length} rows, gaps ${c.gaps.slice(0, 3).join(' | ')} ...; first row "${c.rows[0]}"`)
    row('L2', c.ticks === 11 && c.pins.length === 2 && c.years.length >= 5 && !!tick && tick.before !== tick.after, f, `ticks ${c.ticks}, pins ${c.pins.join(',')}, years ${c.years.join(' ')}, tick ${tick && tick.id} ${tick && tick.before}->${tick && tick.after}`)
    row('L3', c.presets.join('|') === 'All|None|Newest two|Oldest and newest' && /^0 of 11$/.test(counts.None) && /^2 of 11$/.test(counts['Newest two']) && /^2 of 11$/.test(counts['Oldest and newest']) && /^11 of 11$/.test(counts.All), f, `presets ${c.presets.join('|')}; counts ${J(counts)}`)
  }, errors)

  await step('L4 L5 drape modes and opacity', async () => {
    const cx = (FRAME[0] + FRAME[2]) / 2, cy = (FRAME[1] + FRAME[3]) / 2
    await page.evaluate(([x, y]) => window.app.cameraTo({ x, y, z: window.app._groundZ(x, y), dist: 150, az: 160, el: 55, transition: false }), [cx, cy]); await page.waitForTimeout(500)
    await click(page, '#ld-drape-seg [data-drape="hillshade"]'); await page.waitForTimeout(300)
    const h = await page.evaluate(() => ({ mode: window.app.lidar.drape.mode, u: window.app.model.shared.uLidarMode.value, changeCtls: document.querySelector('#ld-change-ctls').hidden, seg: [...document.querySelectorAll('#ld-drape-seg button')].map(b => b.textContent.trim() + (b.classList.contains('active') || b.getAttribute('aria-pressed') === 'true' ? '*' : '')) }))
    await setInput(page, '#ld-op', 40); await page.waitForTimeout(300)
    const o = await page.evaluate(() => ({ op: window.app.lidar.drape.opacity, val: document.querySelector('#ld-op-val').textContent.trim(), min: document.querySelector('#ld-op').min, max: document.querySelector('#ld-op').max }))
    await page.evaluate(() => document.querySelector('[data-group="ld-drape"]').scrollIntoView({ block: 'start' }))
    const f1 = await shot(page, 'lidar_drape_hillshade_40pct', 900)
    await click(page, '#ld-drape-seg [data-drape="change"]'); await page.waitForTimeout(300)
    const ch = await page.evaluate(() => ({ mode: window.app.lidar.drape.mode, bar: document.querySelector('#ld-dz-bar') && !document.querySelector('#ld-change-ctls').hidden, lo: document.querySelector('#ld-dz-lo').textContent, hi: document.querySelector('#ld-dz-hi').textContent, pair: document.querySelector('#ld-pair').options[document.querySelector('#ld-pair').selectedIndex].textContent, scale: document.querySelector('#ld-scale').value, thr: document.querySelector('#ld-thr').value }))
    await setInput(page, '#ld-op', 95)
    const f2 = await shot(page, 'lidar_drape_change', 900)
    await click(page, '#ld-drape-seg [data-drape="both"]'); await page.waitForTimeout(300)
    log('  hillshade:', J(h), 'opacity:', J(o), 'change:', J(ch))
    row('L4', h.mode === 'hillshade' && h.u === 1 && h.seg.length === 4, f1, `seg ${h.seg.join(' ')}; change bar "${ch.lo} .. ${ch.hi}" pair "${ch.pair}" full colour ${ch.scale} m hide ${ch.thr} m`)
    row('L5', Math.abs(o.op - 0.4) < 0.02 && o.val === '40%' && o.min === '10' && o.max === '100', f1, `opacity ${o.op} "${o.val}" range ${o.min}..${o.max}`)
    row('L4', ch.mode === 'change' && ch.bar, f2, 'change drape with the bar')
  }, errors)

  await step('L7 generate styles with legends', async () => {
    await page.evaluate(() => window.app.cameraTo({ place: 'cecilplains', dist: 9, az: 150, el: 52, transition: false })); await page.waitForTimeout(500)
    await click(page, '#ld-genmode [data-genmode="single"]'); await page.waitForTimeout(200)
    const styles = await page.evaluate(() => [...document.querySelectorAll('#ld-style option')].map(o => o.value + ':' + o.textContent.trim()))
    const sizes = await page.evaluate(() => [...document.querySelectorAll('[data-size]')].map(b => b.textContent.trim()))
    log('  styles:', J(styles), 'sizes:', J(sizes))
    metrics.patch.styles = {}
    const files = []
    for (const style of ['md', 'tint', 'contours', 'slope']) {
      await page.selectOption('#ld-style', style); await page.waitForTimeout(200)
      await page.waitForFunction(() => !window.app.lidarPanel.gen.busy, null, { timeout: 120000, polling: 250 })   // a style change redraws the surfaces on the ground first; Generate is disabled while it does
      const extra = await page.evaluate(() => ({ ramps: document.querySelector('#ld-ramp-ctl').hidden ? null : [...document.querySelectorAll('#ld-ramp option')].map(o => o.textContent.trim()), intervals: document.querySelector('#ld-int-ctl').hidden ? null : [...document.querySelectorAll('#ld-interval option')].map(o => o.textContent.trim()) }))
      const t0 = Date.now()
      await click(page, '#ld-gen')
      await page.waitForFunction(() => !window.app.lidarPanel.gen.busy && window.app.lidar.patches.A, null, { timeout: 300000 })
      const r = await page.evaluate(() => { const P = window.app.lidar.patches.A; return { style: P.style, cap: P.capture, cell: P.grid.cell, size: P.grid.size, buildMs: Math.round(P.ms), legendKind: P.legend && P.legend.kind, classes: P.legend && P.legend.classes && P.legend.classes.length, lines: P.legend && P.legend.lines, interval: P.legend && P.legend.interval, legend: document.querySelector('#ld-legend').innerText.replace(/\s+/g, ' ').trim().slice(0, 160), box: (document.querySelector('#legend') || { innerText: '' }).innerText.replace(/\s+/g, ' ').trim().slice(0, 160), status: document.querySelector('#ld-status').textContent.trim() } })
      metrics.patch.styles[style] = { wallMs: Date.now() - t0, buildMs: r.buildMs, cell: r.cell, size: r.size }
      log(`  ${style} (${Date.now() - t0} ms wall, build ${r.buildMs} ms):`, J(r).slice(0, 500), extra.ramps ? 'ramps ' + extra.ramps.length : '', extra.intervals ? 'intervals ' + extra.intervals.join(',') : '')
      await page.evaluate(() => document.querySelector('#ld-legend').scrollIntoView({ block: 'center' }))
      const f = await shot(page, `lidar_generate_${style}`, 900); files.push(f)
      const good = r.style === style && r.legend.length > 0 && (style !== 'slope' || r.classes === 7) && (style !== 'tint' || (extra.ramps && extra.ramps.length === 5)) && (style !== 'contours' || (extra.intervals && extra.intervals.length >= 7))
      row('L7', good, f, `${style}: ${r.legend.slice(0, 90)}${extra.ramps ? ' · ramps ' + extra.ramps.join(',') : ''}${extra.intervals ? ' · intervals ' + extra.intervals.join(',') : ''}`)
    }
    row('L7', styles.length === 5 && sizes.length === 3, files[0], `styles ${styles.join(' | ')}; sizes ${sizes.join(' | ')}`)
    await page.selectOption('#ld-style', 'hs')
  }, errors)

  await step('L8 exaggeration chips', async () => {
    const chips = await page.evaluate(() => [...document.querySelectorAll('#ld-exag [data-exag]')].map(b => b.textContent.trim()))
    await click(page, '#ld-exag [data-exag="5"]'); await page.waitForTimeout(400)
    const e5 = await page.evaluate(() => ({ exag: window.app.state.exag, model: window.app.model.exag, badge: document.querySelector('#exag-val').textContent, active: (document.querySelector('#ld-exag .active, #ld-exag [aria-pressed="true"]') || {}).textContent, patchScale: window.app.lidar.patches.A && window.app.lidar.patches.A.mesh.matrixWorld.elements[10] }))
    await page.evaluate(() => document.querySelector('#ld-exag').scrollIntoView({ block: 'center' }))
    const f = await shot(page, 'lidar_exaggeration_5', 700)
    await click(page, '#ld-exag [data-exag="3"]'); await page.waitForTimeout(300)
    log('  chips:', J(chips), 'at 5:', J(e5))
    row('L8', chips.join(' ') === '1× 2× 3× 5× 10×' || chips.join(' ').replace(/x/g, '×') === '1× 2× 3× 5× 10×' && e5.exag === 5, f, `chips ${chips.join(' ')}; exag ${e5.exag}, model ${e5.model}, badge ${e5.badge}, patch world scale ${e5.patchScale}`)
    row('L9', 'excluded', null, 'Sink surfaces: D17 exclusion (patches sit on the model surface)')
  }, errors)

  await step('L10 L11 L12 transect and the charts', async () => {
    await page.evaluate(() => { window.app.lidarPanel.clearMeasure(); window.app.cameraTo({ place: 'cecilplains', dist: 9, az: 150, el: 52, transition: false }) }); await page.waitForTimeout(500)
    const a = await groundPx(page, [[133.3, -173.25], [133.4, -173.2]]), b = await groundPx(page, [[134.75, -172.95], [134.6, -173.0]])
    if (!a || !b) throw new Error('transect points not on the bare canvas ' + J([a, b]))
    await page.mouse.move(a[0] - 40, a[1] - 40)
    await page.keyboard.press('n'); await page.waitForTimeout(200)
    const armed = await page.evaluate(() => ({ draw: window.app.draw.mode, hint: document.querySelector('#readout').textContent.replace(/\s+/g, ' ').trim(), btn: document.querySelector('#ld-transect').textContent.trim() }))
    log('  N armed:', J(armed))
    await page.mouse.click(a[0], a[1]); await page.waitForTimeout(300); await page.mouse.dblclick(b[0], b[1]); await page.waitForTimeout(300)
    const t0 = Date.now()
    await page.waitForFunction(() => { const T = window.app.lidarPanel.transect; return T && T.sample && !T.pending }, null, { timeout: 240000 })
    const sampleMs = Date.now() - t0
    await page.waitForTimeout(500)
    const r = await page.evaluate(() => {
      const P = window.app.lidarPanel, T = P.transect, bp = document.querySelector('#bore-panel'), C = P._changeStats(), Q = P._chart2Stats()
      const tiles = (sel) => [...bp.querySelectorAll(sel)].map(t => t.innerText.replace(/\s+/g, ' ').trim())
      return { length: Math.round(T.sample.length), n: T.sample.n, sampled: T.sampled.size, meta: (bp.querySelector('.bp-sub') || bp.querySelector('.ld-dh') || {}).textContent, chips: [...bp.querySelectorAll('.ld-dchip')].map(c => c.textContent.trim() + (c.classList.contains('on') ? '*' : '')).slice(0, 12), charts: bp.querySelectorAll('.ld-chart').length, heads: [...bp.querySelectorAll('.ld-dh')].map(h => h.textContent.replace(/\s+/g, ' ').trim().slice(0, 60)), pair: C && [C.a, C.b], change: C && { mean: +C.mean.toFixed(3), lowered: +C.loweredPct.toFixed(1), cover: +C.coverPct.toFixed(1), flat: C.flat.map(f => f.id) }, tiles: tiles('.ld-tiles .ld-tile'), c2: Q && { used: Q.used, total: Q.total, net: +Q.net.toFixed(3), rate: +Q.rate.toFixed(4), trend: Q.trend, r2: +Q.r2.toFixed(2), excluded: Q.excluded }, c2Tiles: tiles('.ld-c2 .ld-tile'), ctls: [...bp.querySelectorAll('.ld-chg-ctls label, .ld-chg-ctls button')].map(l => l.textContent.replace(/\s+/g, ' ').trim()).slice(0, 10), c2Ctls: [...bp.querySelectorAll('.ld-c2 button, .ld-c2 label')].map(l => l.textContent.replace(/\s+/g, ' ').trim()).slice(0, 8), notes: [...bp.querySelectorAll('.bp-note')].map(n => n.textContent.trim().slice(0, 120)) }
    })
    log(`  transect (sampled in ${sampleMs} ms):`, J(r).slice(0, 1400))
    metrics.transect = { sampleMs, length: r.length, n: r.n, sampled: r.sampled }
    await page.evaluate(() => document.querySelector('#bore-panel .ld-dchips').scrollIntoView({ block: 'start' }))
    const f1 = await shot(page, 'lidar_transect_chart1', 600)
    const c1 = await page.evaluate(() => { const r = document.querySelector('#bore-panel .ld-chart svg').getBoundingClientRect(); return [r.left + r.width * 0.55, r.top + r.height * 0.5] })
    await page.mouse.move(c1[0], c1[1]); await page.waitForTimeout(300)
    const tip = await page.evaluate(() => { const t = document.querySelector('#bore-panel .ld-tip'); return t && t.style.display !== 'none' && !t.hidden ? t.innerText.replace(/\s+/g, ' ').slice(0, 160) : null })
    log('  chart 1 tip:', tip)
    const f1b = await elShot(page, '#bore-panel .ld-chart', 'lidar_transect_chart1_tooltip')
    await page.evaluate(() => document.querySelectorAll('#bore-panel .ld-dh')[1].scrollIntoView({ block: 'start' }))
    const f2 = await shot(page, 'lidar_transect_change_chart', 500)
    await click(page, '#bore-panel .ld-chgview [data-view="slope"]'); await page.waitForTimeout(400)
    const slopeTiles = await page.evaluate(() => [...document.querySelectorAll('#bore-panel .ld-tiles .ld-tile')].map(t => t.innerText.replace(/\s+/g, ' ').trim()))
    const f2b = await shot(page, 'lidar_transect_slope_view', 400)
    await click(page, '#bore-panel .ld-chgview [data-view="dz"]'); await page.waitForTimeout(200)
    await setInput(page, '#bore-panel [data-chg="thr"]', '0.1', 'change'); await page.waitForTimeout(300)
    const thrTiles = await page.evaluate(() => [...document.querySelectorAll('#bore-panel .ld-tiles .ld-tile')].map(t => t.innerText.replace(/\s+/g, ' ').trim()).slice(0, 6))
    await setInput(page, '#bore-panel [data-chg="thr"]', '0.05', 'change')
    await page.evaluate(() => document.querySelector('#bore-panel .ld-c2').scrollIntoView({ block: 'start' }))
    const f3 = await shot(page, 'lidar_transect_chart2', 500)
    const c2 = await page.evaluate(() => { const c = document.querySelector('#bore-panel .ld-c2'); const btn = c.querySelector('[data-stat="median"]'); if (btn) btn.click(); const common = c.querySelector('[data-common]'); const method = [...c.querySelectorAll('p, .ld-method, small')].map(p => p.textContent.trim()).filter(t => t.length > 40)[0]; return { medianBtn: !!btn, common: !!common, method: method && method.slice(0, 160), tilesAfter: [...c.querySelectorAll('.ld-tile')].map(t => t.innerText.replace(/\s+/g, ' ').trim()).slice(0, 7) } })
    log('  slope tiles:', J(slopeTiles).slice(0, 300), '| thr 0.1 tiles:', J(thrTiles).slice(0, 300), '| chart 2:', J(c2).slice(0, 500))
    const dashes = await dashScan(page, ['#bore-panel']); if (dashes.length) { log('  DASHES:', J(dashes)); errors.push('copy: transect dock: ' + dashes[0]) }
    const exclude = await page.evaluate(() => { const c = document.querySelector('#bore-panel .ld-dchip.on'); if (!c) return null; c.click(); const n = document.querySelectorAll('#bore-panel .ld-dchip.on').length; c.click(); return n })
    row('L10', r.length > 1200 && r.length < 1800 && r.n >= 40 && r.sampled >= 9 && r.chips.length >= 10 && r.charts >= 1 && armed.draw === 'line' && /pts|sampled/.test(r.meta || '') , f1, `N arms "${armed.hint.slice(0, 60)}"; ${r.length} m, ${r.n} pts, sampled ${r.sampled}; meta "${(r.meta || '').trim().slice(0, 60)}"; chips ${r.chips.slice(0, 4).join(' ')}; tip "${tip}"; chip click excludes (on count ${exclude})`)
    row('L10', !!tip, f1b, 'Chart 1 hover tooltip')
    row('L11', !!r.change && r.tiles.length >= 5 && r.tiles.some(t => /Mean/.test(t)) && r.tiles.some(t => /Lowered/.test(t)) && r.ctls.some(t => /threshold/i.test(t)) && slopeTiles.length >= 1 && thrTiles.length >= 1, f2, `pair ${r.pair && r.pair.join(' -> ')}; mean ${r.change && r.change.mean} m, lowered ${r.change && r.change.lowered} %, cover ${r.change && r.change.cover} %, flat ${r.change && r.change.flat.join(',')}; tiles ${r.tiles.slice(0, 6).join(' | ').slice(0, 220)}; ctls ${r.ctls.join(' | ').slice(0, 160)}`)
    row('L11', slopeTiles.length >= 1, f2b, `slope view tiles ${slopeTiles.join(' | ').slice(0, 160)}`)
    row('L12', !!r.c2 && r.c2Tiles.length >= 4 && c2.medianBtn && c2.common && !!c2.method, f3, `used ${r.c2 && r.c2.used} of ${r.c2 && r.c2.total}, net ${r.c2 && r.c2.net} m, rate ${r.c2 && r.c2.rate} m/year, trend ${r.c2 && r.c2.trend}, r2 ${r.c2 && r.c2.r2}; tiles ${r.c2Tiles.join(' | ').slice(0, 200)}; method "${c2.method}"`)
    // transect CSV download
    const d1 = page.waitForEvent('download', { timeout: 15000 }); await clickText(page, '#bore-panel', /^Download CSV$/); const dl = await d1
    const csv = fs.readFileSync(await dl.path(), 'utf8').split('\n')
    log('  transect csv:', dl.suggestedFilename(), csv.length, 'lines |', csv[0].slice(0, 100), '|', csv[1].slice(0, 100))
    row('L22', csv.length > 40, null, `transect CSV ${dl.suggestedFilename()} ${csv.length} lines, header "${csv[0].slice(0, 60)}"`)
    const d2 = page.waitForEvent('download', { timeout: 15000 }); await clickText(page, '#bore-panel .ld-c2', /trend CSV/i); const dl2 = await d2
    log('  trend csv:', dl2.suggestedFilename(), fs.readFileSync(await dl2.path(), 'utf8').split('\n').length, 'lines')
  }, errors)

  await step('L13 heat map over the area', async () => {
    await page.evaluate(() => { window.app.lidarPanel.clearMeasure(); window.app.borePanel.hide(); document.querySelector('[data-group="ld-heat"]').scrollIntoView({ block: 'start' }) })
    const ctl = await page.evaluate(() => ({ metrics: [...document.querySelectorAll('#ld-hm-metric option')].map(o => o.textContent.trim()), detail: [...document.querySelectorAll('#ld-hm-detail option')].map(o => o.textContent.trim()), hide: (document.querySelector('#ld-hm-hide').closest('label') || {}).textContent, area: document.querySelector('#ld-hm-area').textContent.trim(), draw: document.querySelector('#ld-hm-draw').textContent.trim() }))
    log('  controls:', J(ctl))
    metrics.lidarHeat = {}
    const files = {}, results = {}
    for (const metric of ['net', 'rate', 'pair', 'tilt']) {
      await page.selectOption('#ld-hm-metric', metric); await page.waitForTimeout(200)
      const thr = await page.evaluate(() => [document.querySelector('#ld-hm-thr-lab').textContent.trim(), document.querySelector('#ld-hm-thr').value])
      const t0 = Date.now()
      await click(page, '#ld-hm-run')
      for (;;) { const busy = await page.evaluate(() => window.app.lidarPanel.heat.busy); if (!busy && Date.now() - t0 > 1500) break; if (Date.now() - t0 > 600000) throw new Error('heat did not finish in 600 s'); await page.waitForTimeout(800) }
      const ms = Date.now() - t0
      const r = await page.evaluate(() => { const H = window.app.lidarPanel.heat.result, E = (id) => document.querySelector('#' + id).textContent.trim(); return H ? { metric: H.metric, unit: H.unit, cell: +H.cell.toFixed(1), comparable: H.stats.comparable, pct: +H.stats.pct.toFixed(1), mean: +H.stats.mean.toFixed(4), min: +H.stats.min.toFixed(3), max: +H.stats.max.toFixed(3), places: H.places.length, bar: [E('ld-hm-lo'), E('ld-hm-mid'), E('ld-hm-hi')], tiles: [...document.querySelectorAll('#ld-hm-tiles .ld-tile')].map(t => t.innerText.replace(/\s+/g, ' ').trim()).slice(0, 8), placesText: [...document.querySelectorAll('#ld-hm-places [data-place]')].slice(0, 2).map(t => t.innerText.replace(/\s+/g, ' ').trim()), target: window.app.lidar.heatState && window.app.lidar.heatState.target } : null })
      metrics.lidarHeat[metric] = { wallMs: ms, comparable: r && r.comparable, cell: r && r.cell }
      results[metric] = r
      log(`  ${metric} (${ms} ms, thr ${thr.join(' ')}):`, J(r).slice(0, 600))
      if (metric === 'net' || metric === 'tilt') { await page.evaluate(() => document.querySelector('#ld-hm-result').scrollIntoView({ block: 'center' })); files[metric] = await shot(page, `lidar_heat_${metric}`, 900) }
    }
    const go = await page.evaluate(() => { const b = document.querySelector('#ld-hm-places [data-place="0"]'); if (!b) return false; b.click(); return true })
    let goRead = null
    if (go) { await page.waitForFunction(() => window.app.lidarPanel.inspect && window.app.lidarPanel.inspect.rows, null, { timeout: 90000 }).catch(() => null); await settle(page, 60000); goRead = await page.evaluate(() => window.app.lidarPanel.inspect && { lat: +window.app.lidarPanel.inspect.lat.toFixed(5), rows: window.app.lidarPanel.inspect.rows.filter(r => Number.isFinite(r.z)).length }); files.go = await shot(page, 'lidar_heat_place_go', 700) }
    log('  Go:', go, J(goRead))
    const d1 = page.waitForEvent('download', { timeout: 15000 }); await click(page, '#ld-hm-bundle'); const dl1 = await d1
    const d2 = page.waitForEvent('download', { timeout: 15000 }); await click(page, '#ld-hm-csv'); const dl2 = await d2
    const bundle = fs.statSync(await dl1.path()).size, csvLines = fs.readFileSync(await dl2.path(), 'utf8').split('\n').length
    log('  downloads:', dl1.suggestedFilename(), bundle, 'bytes;', dl2.suggestedFilename(), csvLines, 'lines')
    const ok = ctl.metrics.length === 4 && ctl.detail.join('|') === 'Coarse 80|Medium 140|Fine 200' && /Hide changes smaller than the threshold/.test(ctl.hide) && results.net && results.net.comparable > 1000 && results.net.places > 0 && results.tilt && results.tilt.unit === '%' && go && !!goRead
    row('L13', ok, files.net, `metrics ${ctl.metrics.join(' | ')}; detail ${ctl.detail.join(' | ')}; "${(ctl.hide || '').trim()}"; net ${results.net && results.net.comparable} cells (${results.net && results.net.pct}%) mean ${results.net && results.net.mean} m, bar ${results.net && results.net.bar.join(' ')}, places ${results.net && results.net.places}; rate ${results.rate && results.rate.comparable} cells; pair ${results.pair && results.pair.comparable}; tilt ${results.tilt && results.tilt.comparable} cells ${results.tilt && results.tilt.unit}; Go read ${J(goRead)}; bundle ${bundle} B, csv ${csvLines} lines`)
    row('L13', true, files.tilt, `tilt tiles ${results.tilt && results.tilt.tiles.join(' | ').slice(0, 200)}`)
    if (files.go) row('L13', !!goRead, files.go, 'Go flies to the place and reads the point')
    row('L22', bundle > 1000 && csvLines > 100, null, `heat bundle ${dl1.suggestedFilename()} ${bundle} B, values CSV ${dl2.suggestedFilename()} ${csvLines} lines`)
    await page.evaluate(() => { window.app.lidarPanel.clearHeat(); window.app.lidarPanel.clearMarker(); window.app.borePanel.hide() })
  }, errors)

  await step('L14 L15 read a point (I) and the readout', async () => {
    await page.evaluate(() => window.app.cameraTo({ place: 'cecilplains', dist: 9, az: 150, el: 52, transition: false })); await page.waitForTimeout(600)
    const pt = await groundPx(page, [[134.1, -173.1], [133.9, -172.9], [134.3, -173.3]])
    if (!pt) throw new Error('no point on the bare canvas')
    // the readout bar and the hover chip over the patch (the Explorer's readout: coordinates, "<short> 312.40 m", scale)
    await page.mouse.move(pt[0] - 30, pt[1] - 30); await page.waitForTimeout(150); await page.mouse.move(pt[0] - 28, pt[1] - 29); await page.waitForTimeout(500)
    const hv = await page.evaluate(() => ({ chip: document.querySelector('#hover-chip').hidden ? null : document.querySelector('#hover-chip').innerText.replace(/\s+/g, ' ').trim(), readout: document.querySelector('#readout').innerText.replace(/\s+/g, ' ').trim(), scale: document.querySelector('#scale-label').textContent.trim() }))
    log('  hover over the patch:', J(hv))
    const fh = await shot(page, 'lidar_hover_readout', 300, { keepChip: true })
    row('L15', !!hv.chip && /LiDAR .* · [\d.]+ m/.test(hv.chip) && /E [\d,]+ N [\d,]+/.test(hv.readout) && /°S/.test(hv.readout) && /\d+ (m|km)/.test(hv.scale), fh, `chip "${hv.chip}", readout "${hv.readout}", scale "${hv.scale}"`)
    await page.keyboard.press('i'); await page.waitForTimeout(200)
    const armed = await page.evaluate(() => ({ draw: window.app.draw.mode, hint: document.querySelector('#readout').textContent.replace(/\s+/g, ' ').trim() }))
    await page.mouse.click(pt[0], pt[1])
    await page.waitForFunction(() => window.app.lidarPanel.inspect && window.app.lidarPanel.inspect.rows && window.app.lidarPanel.inspect.lotplan !== undefined, null, { timeout: 120000 })
    await page.waitForTimeout(400)
    const r = await page.evaluate(() => { const I = window.app.lidarPanel.inspect, bp = document.querySelector('#bore-panel'); return { lat: +I.lat.toFixed(5), lon: +I.lon.toFixed(5), lotplan: I.lotplan, qaqc: !!I.qaqc, withData: I.rows.filter(x => Number.isFinite(x.z)).length, kv: [...bp.querySelectorAll('table.kv tr')].map(t => t.innerText.replace(/\s+/g, ' ').trim()), head: [...bp.querySelectorAll('table.ld-table thead th')].map(t => t.textContent.trim()), rows: [...bp.querySelectorAll('table.ld-table tbody tr')].map(t => t.innerText.replace(/\s+/g, ' ').trim()).slice(0, 3), falls: bp.querySelectorAll('td.fall').length, rises: bp.querySelectorAll('td.rise').length, copy: !![...bp.querySelectorAll('button')].find(b => b.textContent.trim() === 'Copy as CSV'), title: (bp.querySelector('.bp-title') || {}).textContent } })
    log('  I armed:', J(armed), 'point:', J(r).slice(0, 800))
    const f = await shot(page, 'lidar_read_point_table', 500)
    const copied = await page.evaluate(() => { const b = [...document.querySelectorAll('#bore-panel button')].find(b => b.textContent.trim() === 'Copy as CSV'); if (!b) return false; b.click(); return true })
    await page.waitForTimeout(500)
    const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => null))
    log('  Copy as CSV:', copied, 'toast', J(await toasts(page, 1)), 'clipboard', clip ? clip.split('\n').slice(0, 2).map(l => l.slice(0, 90)) : null)
    row('L14', armed.draw === 'point' && r.withData >= 9 && r.head.join('|') === 'Capture|Elev m|Δ prev|Δ first|Slope %' && r.kv.some(k => /Lot/.test(k)) && r.kv.some(k => /Captures with data \d+ of 11/.test(k)) && r.copy && copied, f, `${r.withData} with data; kv ${r.kv.join(' | ').slice(0, 200)}; head ${r.head.join('|')}; falls ${r.falls} rises ${r.rises}; clipboard ${clip ? clip.split('\n').length + ' lines' : 'n/a'}`)
    row('L22', !!clip && /capture,elevation_m/.test(clip), null, 'point CSV to the clipboard')
    const dashes = await dashScan(page, ['#bore-panel']); if (dashes.length) { log('  DASHES:', J(dashes)); errors.push('copy: point dock: ' + dashes[0]) }
    await page.evaluate(() => { window.app.lidarPanel.clearMarker(); window.app.borePanel.hide() })
  }, errors)

  await step('L16 measure distance and area', async () => {
    const a = await groundPx(page, [[133.4, -173.3]]), b = await groundPx(page, [[134.6, -172.9]]), c = await groundPx(page, [[134.4, -173.6]])
    const tools = await page.evaluate(() => [...document.querySelectorAll('.ld-tools [data-tool]')].map(b => b.textContent.trim()))
    await click(page, '.ld-tools [data-tool="distance"]'); await page.waitForTimeout(200)
    await page.mouse.click(a[0], a[1]); await page.waitForTimeout(250); await page.mouse.dblclick(b[0], b[1]); await page.waitForTimeout(500)
    const d = await text(page, '#ld-measure-out')
    await click(page, '.ld-tools [data-tool="area"]'); await page.waitForTimeout(200)
    await page.mouse.click(a[0], a[1]); await page.waitForTimeout(250); await page.mouse.click(b[0], b[1]); await page.waitForTimeout(250); await page.mouse.dblclick(c[0], c[1]); await page.waitForTimeout(500)
    const ar = await text(page, '#ld-measure-out')
    log('  tools:', J(tools), '| distance:', d, '| area:', ar)
    await page.evaluate(() => document.querySelector('#ld-measure-out').scrollIntoView({ block: 'center' }))
    const f = await shot(page, 'lidar_measure_area', 600)
    await click(page, '#ld-measure-clear'); await page.waitForTimeout(200)
    const cleared = await text(page, '#ld-measure-out')
    row('L16', /^Distance direct [\d.,]+ (km|m) · horizontal [\d.,]+ (km|m) · vertical/.test(d || '') && /^Area [\d.,]+ (km²|ha|m²) · perimeter/.test(ar || '') && !cleared, f, `${d} / ${ar} / clear -> "${cleared}"`)
  }, errors)

  await step('L17 L18 go to coordinates, search', async () => {
    await setInput(page, '#ld-goto', '-27.53, 151.19'); await page.evaluate(() => document.querySelector('#ld-goto-form').requestSubmit()); await page.waitForTimeout(1500)
    const tgt = await page.evaluate(() => { const t = window.app.viewer.controls.getTarget(window.app.viewer.camera.position.clone()); return [+t.x.toFixed(2), +t.y.toFixed(2)] })
    const t1 = await toasts(page, 1)
    await setInput(page, '#ld-goto', '27.53 151.19'); await page.evaluate(() => document.querySelector('#ld-goto-form').requestSubmit()); await page.waitForTimeout(500)
    const t2 = await toasts(page, 1)
    await setInput(page, '#ld-goto', '350000 6952000'); await page.evaluate(() => document.querySelector('#ld-goto-form').requestSubmit()); await page.waitForTimeout(800)
    const t3 = await toasts(page, 1)
    log('  goto target km:', J(tgt), 'toasts:', J(t1), J(t2), J(t3))
    row('L17', /Moved to -27\.53000, 151\.19000/.test(t1[0] || '') && Math.abs(tgt[0] - 134) < 3 && Math.abs(tgt[1] + 173) < 3 ? (/Moved to/.test(t2[0] || '') ? true : 'partial') : false, null, `"${t1[0]}"; swapped pair -> "${t2[0]}"; MGA pair -> "${t3[0]}" (the Explorer swaps a reversed pair itself; here a hint)`)
    await page.fill('#ld-search', 'Cecil Plains'); await page.waitForTimeout(2500)
    const sug = await page.evaluate(() => [...document.querySelectorAll('#ld-suggest button')].map(b => b.innerText.replace(/\s+/g, ' ').trim()))
    await page.evaluate(() => document.querySelector('#ld-search-form').requestSubmit())
    await page.waitForFunction(() => !/Searching/.test(document.querySelector('#ld-search-out').textContent) && document.querySelector('#ld-search-out').textContent, null, { timeout: 30000 })
    const town = await text(page, '#ld-search-out')
    await page.fill('#ld-search', '235AG1047'); await page.evaluate(() => document.querySelector('#ld-search-form').requestSubmit())
    await page.waitForFunction(() => !/Searching/.test(document.querySelector('#ld-search-out').textContent) && document.querySelector('#ld-search-out').textContent, null, { timeout: 60000 })
    const lp = await text(page, '#ld-search-out')
    await page.fill('#ld-search', '12 Taylor Street Toowoomba'); await page.evaluate(() => document.querySelector('#ld-search-form').requestSubmit())
    await page.waitForFunction(() => !/Searching/.test(document.querySelector('#ld-search-out').textContent) && document.querySelector('#ld-search-out').textContent, null, { timeout: 60000 }).catch(() => null)
    const addr = await text(page, '#ld-search-out')
    log('  suggestions:', J(sug.slice(0, 4)), '| town:', town, '| lot/plan:', lp, '| address:', addr)
    await settle(page, 60000)
    await page.evaluate(() => document.querySelector('[data-group="ld-search"]').scrollIntoView({ block: 'center' }))
    const f = await shot(page, 'lidar_search_address', 600)
    row('L18', sug.length > 0 && !!town && /235AG1047|Lot 235/.test(lp || '') && !!addr && !/not found|No result/i.test(addr), f, `suggestions ${sug.slice(0, 2).join(' | ')}; town "${town}"; lot/plan "${lp}"; address "${addr}"`)
  }, errors)

  await step('L19 L20 footprints and QA/QC cells', async () => {
    const cx = (FRAME[0] + FRAME[2]) / 2, cy = (FRAME[1] + FRAME[3]) / 2
    await page.evaluate(([x, y]) => { window.app.borePanel.hide(); window.app.cameraTo({ x, y, z: window.app._groundZ(x, y), dist: 170, az: 160, el: 62, transition: false }) }, [cx, cy]); await page.waitForTimeout(500)
    await click(page, '#ld-fp'); await page.waitForTimeout(500)
    const fp = await page.evaluate(() => ({ on: window.app.lidar.getState().footprints, label: (document.querySelector('#ld-fp').closest('label') || document.querySelector('#ld-fp').parentElement).textContent.replace(/\s+/g, ' ').trim().slice(0, 160), hash: (window.app._syncUrl(), location.hash) }))
    await page.evaluate(() => document.querySelector('[data-group="ld-drape"]').scrollIntoView({ block: 'start' }))
    const f1 = await shot(page, 'lidar_footprints', 1000)
    await click(page, '#ld-qa'); await page.waitForTimeout(500)
    const qa = await page.evaluate(() => ({ on: window.app.lidar.getState().qaqc, n: document.querySelector('#ld-qa-n').textContent.trim(), label: (document.querySelector('#ld-qa').closest('label') || document.querySelector('#ld-qa').parentElement).textContent.replace(/\s+/g, ' ').trim().slice(0, 120) }))
    // find a cell by scanning the frame, click it on the canvas where it is bare (window.app otherwise)
    const hit = await page.evaluate(([x0, y0, x1, y1]) => { for (let y = y0 + 1; y < y1; y += 1.5) for (let x = x0 + 1; x < x1; x += 1.5) { const h = window.app.lidar.pickQaqc(x, y); if (h) return { x, y, index: h.index } } return null }, FRAME)
    log('  footprints:', J(fp), '| qaqc:', J(qa), 'hit', J(hit))
    let opened = null
    if (hit) {
      const px = await groundPx(page, [[hit.x, hit.y]])
      if (px) { await page.mouse.click(px[0], px[1]); await page.waitForTimeout(600) }
      opened = await page.evaluate(() => { const bp = document.querySelector('#bore-panel'); return bp.hidden ? null : { title: (bp.querySelector('.bp-title') || {}).textContent, kv: [...bp.querySelectorAll('.kv tr, .bp-body tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim().slice(0, 90)).slice(0, 4), readme: !![...bp.querySelectorAll('a')].find(a => /readme/i.test(a.textContent) || /readme/i.test(a.href)) } })
      if (!opened) { await page.evaluate((h) => window.app._openQaqc(window.app.lidar.pickQaqc(h.x, h.y)), hit); await page.waitForTimeout(500); opened = await page.evaluate(() => { const bp = document.querySelector('#bore-panel'); return bp.hidden ? null : { via: 'app', title: (bp.querySelector('.bp-title') || {}).textContent, kv: [...bp.querySelectorAll('.kv tr, .bp-body tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim().slice(0, 90)).slice(0, 4), readme: !![...bp.querySelectorAll('a')].find(a => /readme/i.test(a.textContent) || /readme/i.test(a.href)) } }) }
    }
    log('  qaqc card:', J(opened))
    const f2 = await shot(page, 'lidar_qaqc_cells_card', 800)
    row('L19', fp.on && /lf=1/.test(fp.hash), f1, `footprints on, "${fp.label}", url ${fp.hash.match(/lf=1/) ? 'lf=1' : 'no lf'}`)
    row('L20', qa.on && /^102$/.test(qa.n) && !!opened && opened.kv.some(k => /Dataset/.test(k)) && opened.kv.some(k => /Descriptio/.test(k)) && opened.readme, f2, `${qa.n} cells, "${qa.label}"; card ${J(opened).slice(0, 300)}`)
    await page.evaluate(() => window.app.borePanel.hide())
    await click(page, '#ld-qa'); await click(page, '#ld-fp')
  }, errors)

  await step('L21 L22 L23 L24 modes, exports, data pane, help and keys', async () => {
    await page.evaluate(() => window.app.cameraTo({ place: 'cecilplains', dist: 9, az: 150, el: 52, transition: false }))
    const d1 = page.waitForEvent('download', { timeout: 15000 }); await click(page, '#ld-save'); const dl1 = await d1
    const s = JSON.parse(fs.readFileSync(await dl1.path(), 'utf8'))
    const d2 = page.waitForEvent('download', { timeout: 15000 }); await click(page, '#ld-export'); const dl2 = await d2
    const a = JSON.parse(fs.readFileSync(await dl2.path(), 'utf8'))
    await click(page, '#ld-share'); await page.waitForTimeout(500)
    const shareToast = (await toasts(page, 1))[0]
    const h = await page.evaluate(() => (window.app._syncUrl(), location.hash))
    log('  session:', dl1.suggestedFilename(), Object.keys(s).join(','), '| analysis:', dl2.suggestedFilename(), Object.keys(a).join(','), '| sources', a.sources && Object.keys(a.sources).join(','), '| interpretation:', a.interpretation && a.interpretation.slice(0, 100), '| share toast:', shareToast, '| hash:', h)
    row('L22', !!s.state && Array.isArray(s.patches) && !!a.sources && !!a.interpretation && /copied|Link/i.test(shareToast || '') && /ld=/.test(h) && /lm=adv/.test(h), null, `Save session ${dl1.suggestedFilename()} (${Object.keys(s).join(',')}); Export analysis ${dl2.suggestedFilename()} (sources ${a.sources && Object.keys(a.sources).join(',')}; "${a.interpretation && a.interpretation.slice(0, 80)}"); Share -> "${shareToast}"; url ${h.slice(0, 120)}`)
    // Simple mode hides the advanced groups
    await click(page, '#ld-mode [data-mode="simple"]'); await page.waitForTimeout(300)
    const simple = await page.evaluate(() => ({ adv: document.body.classList.contains('ld-adv'), heat: document.querySelector('[data-group="ld-heat"]').offsetParent !== null, gen: document.querySelector('[data-group="ld-generate"]').offsetParent !== null, measure: document.querySelector('[data-group="ld-measure"]').offsetParent !== null, exports: document.querySelector('[data-group="ld-exports"]').offsetParent !== null, exag: document.querySelector('[data-group="ld-exag"]').offsetParent !== null, hash: (window.app._syncUrl(), location.hash), groups: [...document.querySelectorAll('[data-pane="lidar"] .dgroup')].filter(g => g.offsetParent !== null).map(g => g.dataset.group) }))
    await page.evaluate(() => document.querySelector('.ld-top').scrollIntoView({ block: 'start' }))
    const f1 = await shot(page, 'lidar_tab_simple', 500)
    await click(page, '#ld-mode [data-mode="adv"]'); await page.waitForTimeout(300)
    const f2 = await shot(page, 'lidar_tab_advanced', 500)
    log('  simple:', J(simple))
    row('L21', !simple.adv && !simple.heat && !simple.gen && !simple.exports && !simple.exag && simple.measure && !/lm=adv/.test(simple.hash), f1, `Simple shows ${simple.groups.join(',')}; Advanced adds heat, generate, compare, exaggeration, exports`)
    row('L21', true, f2, 'Advanced')
    // the Data and sources pane
    await page.evaluate(() => { const d = document.querySelector('#ld-data'); d.open = true; d.dispatchEvent(new Event('toggle')) })
    await page.waitForFunction(() => [...document.querySelectorAll('#ld-services .ld-reach')].filter(e => /Reachable|Unavailable|not published/.test(e.textContent)).length >= 10, null, { timeout: 30000 }).catch(() => {})
    const data = await page.evaluate(() => ({ svcs: [...document.querySelectorAll('#ld-services .ld-svc')].map(e => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 110)), links: document.querySelectorAll('#ld-data a[href*="arcgis"], #ld-data a[href*="qld.gov"], #ld-data a[href*="information"]').length, note: (document.querySelector('#ld-source-note') || {}).textContent, recheck: !!document.querySelector('#ld-recheck'), foot: (document.querySelector('#ld-foot') || {}).innerText }))
    log('  data pane:', J(data).slice(0, 900))
    await page.evaluate(() => document.querySelector('#ld-data').scrollIntoView({ block: 'start' }))
    const f3 = await shot(page, 'lidar_data_pane', 500)
    await page.evaluate(() => { document.querySelector('#ld-data').open = false })
    const reach = data.svcs.filter(s => /Reachable/.test(s)).length
    row('L23', data.svcs.length >= 11 && reach >= 9 && data.links >= 5 && data.recheck && / m\b|resolution|DEM/i.test(data.svcs.join(' ')), f3, `${data.svcs.length} services, ${reach} reachable, ${data.links} metadata links, recheck ${data.recheck}; e.g. "${data.svcs[0]}"`)
    // help, keys, draw hint, status pill, toasts
    await page.keyboard.press('?'); await page.waitForTimeout(400)
    const help = await page.evaluate(() => ({ open: document.querySelector('#help').open, text: document.querySelector('#help').innerText.replace(/\s+/g, ' ').slice(0, 2000) }))
    const f4 = await shot(page, 'help_dialog', 400)
    await esc(page); await page.waitForTimeout(200)
    const helpClosed = await page.evaluate(() => !document.querySelector('#help').open)
    await page.keyboard.press('n'); await page.waitForTimeout(200)
    const armed = await page.evaluate(() => ({ active: window.app.draw.active, mode: window.app.draw.mode, hint: document.querySelector('#readout').innerText.replace(/\s+/g, ' ').trim() }))
    await esc(page); await page.waitForTimeout(200)
    const cancelled = await page.evaluate(() => !window.app.draw.active)
    await page.evaluate(() => window.app.cameraTo({ place: 'cecilplains', dist: 300, az: 150, el: 52, transition: false })); await page.waitForTimeout(600)
    const far = await page.evaluate(() => ({ status: document.querySelector('#ld-status').innerText.replace(/\s+/g, ' ').trim(), gen: document.querySelector('#ld-gen').disabled, width: +window.app.lidarPanel.viewWidthKm().toFixed(0) }))
    await page.evaluate(() => window.app.cameraTo({ place: 'cecilplains', dist: 9, az: 150, el: 52, transition: false })); await page.waitForTimeout(400)
    const near = await text(page, '#ld-status')
    const allToasts = await page.evaluate(() => window.__qa.toasts)
    log('  help:', help.open, help.text.slice(0, 300), '| N:', J(armed), 'Esc cancels', cancelled, '| far status:', J(far), '| near status:', near, '| toasts so far:', allToasts.length)
    const helpOk = help.open && /LiDAR/.test(help.text) && /\bN\b/.test(help.text) && /\bI\b/.test(help.text) && /Esc/.test(help.text) && helpClosed
    row('L24', helpOk && armed.active && armed.mode === 'line' && /click|Click/.test(armed.hint) && cancelled && /Zoom in/.test(far.status) && far.gen && /Press Generate|Generate/.test(near || ''), f4, `help mentions LiDAR ${/LiDAR/.test(help.text)}; N arms "${armed.hint.slice(0, 70)}"; Esc cancels ${cancelled}; status at ${far.width} km "${far.status}" (Generate disabled ${far.gen}); near "${near}"; ${allToasts.length} toasts seen`)
    const dashes = await dashScan(page, ['#help']); if (dashes.length) { log('  DASHES in help:', J(dashes)); errors.push('copy: help dialog: ' + dashes[0]) }
  }, errors)

  await step('L25 basemaps and the layer list', async () => {
    await page.evaluate(() => window.app._showTab('view')); await page.waitForTimeout(300)
    const v = await page.evaluate(() => ({ basemaps: [...document.querySelectorAll('#basemap-seg button')].map(b => b.textContent.trim() + (b.classList.contains('active') || b.getAttribute('aria-pressed') === 'true' ? '*' : '')), layers: document.querySelectorAll('#layer-list .layer, #layer-list li, #layer-list [data-k]').length }))
    const f = await shot(page, 'view_tab_basemaps', 500)
    await page.evaluate(() => window.app._showTab('layers')); await page.waitForTimeout(300)
    const l = await page.evaluate(() => document.querySelectorAll('#layer-list *').length)
    log('  basemaps:', J(v), 'layer list nodes', l)
    row('L25', v.basemaps.length >= 3 && l > 20, f, `basemaps ${v.basemaps.join(' | ')}; layer list present`)
  }, errors)

  // ---- water explorer (Data tab)
  await step('W1 W2 W7 modes, heat maps, legend', async () => {
    await page.evaluate(() => { window.app.lidarPanel.clearPatches(); window.app.lidar.setDrape('off'); window.app.setExaggeration(12); window.app.enterExplore(false, { profile: 'none' }); window.app._showTab('data'); window.app._togglePanel(true); window.app.preset('overview', false) }); await page.waitForTimeout(500)
    const modeBtns = await page.evaluate(() => [...document.querySelectorAll('#wu-mode [data-wumode]')].map(b => b.textContent.trim()))
    await click(page, '[data-wumode="csg"]'); const t0 = Date.now(); await heatReady(page); const wall = Date.now() - t0
    const s1 = await page.evaluate(() => { const ov = window.app.overlays, h = ov.heat; return { vis: { ...ov.visible }, heat: { ...h.on }, radius: h.radius, stats: h.stats, legend: document.querySelector('#legend').innerText.replace(/\s+/g, ' ').trim().slice(0, 300), chips: [...document.querySelectorAll('[data-heat]')].map(b => b.dataset.heat + ':' + b.getAttribute('aria-pressed')), radii: [...document.querySelectorAll('[data-heat-radius]:not([hidden]) button')].map(b => b.textContent.trim() + (b.classList.contains('active') ? '*' : '')), hash: location.hash, mode: window.app.dataPanel.waterMode() } })
    await settle(page)
    const f1 = await shot(page, 'water_csg_heat_overview', 800)
    const fl = await elShot(page, '#legend', 'water_legend_csg_ramp')
    await click(page, '[data-heat-radius]:not([hidden]) [data-r="5"]'); await heatReady(page)
    const s5 = await page.evaluate(() => ({ radius: window.app.overlays.heat.radius, hash: location.hash, legend: document.querySelector('#legend').innerText.replace(/\s+/g, ' ').trim().slice(0, 200) }))
    await click(page, '[data-heat-radius]:not([hidden]) [data-r="2.5"]'); await heatReady(page)
    await click(page, '[data-wumode="wu"]'); const t1 = Date.now(); await heatReady(page); const wall1 = Date.now() - t1
    const s2 = await page.evaluate(() => { const ov = window.app.overlays, h = ov.heat; return { vis: { csg: ov.visible.csg, wu: ov.visible.wu }, heat: { ...h.on }, stats: h.stats, legend: document.querySelector('#legend').innerText.replace(/\s+/g, ' ').trim().slice(0, 300), hash: location.hash, mode: window.app.dataPanel.waterMode(), wuOpacity: ov.points.wu.material.uniforms.uOpacity.value } })
    await page.evaluate(() => window.app.cameraTo({ place: 'dalby', dist: 90, el: 50, az: 170 })); await settle(page); await page.waitForTimeout(300)
    const f2 = await shot(page, 'water_wu_heat_condamine', 800)
    metrics.waterHeat = { csg25: s1.stats['csg:2.5'], csg5: s5 && (await page.evaluate(() => window.app.overlays.heat.stats['csg:5'])), wu25: s2.stats['wu:2.5'], firstWallMs: wall, wuWallMs: wall1 }
    log('  csg:', J({ ...s1, stats: s1.stats['csg:2.5'] }).slice(0, 600), 'wall', wall, '| 5 km:', J(s5).slice(0, 200), '| wu:', J({ ...s2, stats: s2.stats['wu:2.5'] }).slice(0, 500), 'wall', wall1)
    row('W1', modeBtns.length === 2 && /Groundwater extraction by CSG/.test(modeBtns[0]) && /Groundwater use by other users/.test(modeBtns[1]) && s1.mode === 'csg' && s1.vis.csg && !s1.vis.wu && s2.mode === 'wu' && s2.vis.wu && !s2.vis.csg, f1, `buttons "${modeBtns.join('" | "')}"; csg mode -> csg on wu off; wu mode -> wu on csg off`)
    row('W2', s1.heat.csg && /CSG Water Production \(ML\)/.test(s1.legend) && /hm=csg/.test(s1.hash) && s2.heat.wu && /Water Use Volume \(ML\)/.test(s2.legend) && /hm=wu/.test(s2.hash) && s5.radius === 5 && /hr=5/.test(s5.hash), f1, `legend "${s1.legend.slice(0, 120)}"; radii ${s1.radii.join(' ')}; 5 km -> hr=5; wu legend "${s2.legend.slice(0, 100)}"; worker ms csg ${s1.stats['csg:2.5'] && s1.stats['csg:2.5'].worker}, wu ${s2.stats['wu:2.5'] && s2.stats['wu:2.5'].worker}`)
    row('W2', true, f2, 'water use heat map over the Condamine')
    row('W7', /CSG Water Production/.test(s1.legend), fl, 'legend widget with the heat ramp bar')
  }, errors)

  await step('W3 W4 labels near the camera and the zoom pill', async () => {
    await click(page, '[data-wumode="csg"]'); await heatReady(page)
    await page.evaluate(() => window.app.cameraTo({ place: 'miles', dist: 20, el: 50, az: 160 })); await settle(page); await page.waitForTimeout(600)
    const near = await page.evaluate(() => ({ labels: window.app.nearLabels.count, texts: [...document.querySelectorAll('.near-label span')].slice(0, 4).map(e => e.textContent), pill: document.querySelector('#zoom-pill').innerText.replace(/\s+/g, ' ').trim(), green: document.querySelector('#zoom-pill').classList.contains('green'), leaders: document.querySelectorAll('.near-label i, .near-label .leader, .near-leader').length }))
    const f1 = await shot(page, 'water_labels_miles_20km', 800)
    await page.evaluate(() => window.app.cameraTo({ place: 'miles', dist: 200, el: 45, az: 160 })); await settle(page); await page.waitForTimeout(500)
    const far = await page.evaluate(() => ({ labels: window.app.nearLabels.count, pill: document.querySelector('#zoom-pill').innerText.replace(/\s+/g, ' ').trim(), green: document.querySelector('#zoom-pill').classList.contains('green') }))
    const f2 = await shot(page, 'water_pill_far', 500)
    await click(page, '[data-wumode="wu"]'); await heatReady(page); await page.evaluate(() => window.app.cameraTo({ place: 'dalby', dist: 20, el: 50, az: 160 })); await settle(page); await page.waitForTimeout(600)
    const wu = await page.evaluate(() => ({ labels: window.app.nearLabels.count, texts: [...document.querySelectorAll('.near-label span')].slice(0, 3).map(e => e.textContent), pill: document.querySelector('#zoom-pill').innerText.replace(/\s+/g, ' ').trim() }))
    const f3 = await shot(page, 'water_labels_wu_dalby_20km', 800)
    log('  near:', J(near), '| far:', J(far), '| wu:', J(wu))
    const ov = await overflowScan(page); if (ov.length) { log('  OVERFLOW:', J(ov)); errors.push('layout: labels view: ' + ov[0]) }
    row('W3', near.labels > 0 && near.labels <= 250 && wu.labels > 0 && wu.texts.every(t => /^RN: ?\d+/.test(t)) && far.labels === 0, f1, `${near.labels} well labels at 20 km (e.g. ${near.texts.join(', ')}); ${wu.labels} RN labels in water use mode (${wu.texts.join(', ')}); 0 at 200 km`)
    row('W3', true, f3, 'RN labels')
    row('W4', /Zoom: ?[\d.]+ km/.test(near.pill) && near.green && /Well name labels visible/.test(near.pill) && !far.green && /Zoom in for well names/.test(far.pill) && /Zoom in for RNs|RN labels visible/.test(wu.pill), f2, `near "${near.pill}" green ${near.green}; far "${far.pill}"; wu "${wu.pill}"`)
  }, errors)

  await step('W5 draw a polygon and the area statistics', async () => {
    await click(page, '[data-wumode="csg"]'); await heatReady(page)
    await page.evaluate(() => { window.app._hideHint(); window.app.cameraTo({ place: 'chinchilla', dist: 120, el: 62, az: 160, transition: false }) }); await page.waitForTimeout(600)
    const [cx, cy] = await page.evaluate(() => window.app._placeKm('chinchilla'))
    const corners = [[cx - 22, cy + 14], [cx + 46, cy + 14], [cx + 46, cy - 52], [cx - 22, cy - 52]]
    await click(page, '#as-draw'); await page.waitForTimeout(200)
    const armed = await page.evaluate(() => ({ active: window.app.draw.active, mode: window.app.draw.mode, hint: document.querySelector('#readout').innerText.replace(/\s+/g, ' ').trim(), btn: document.querySelector('#as-draw').textContent.trim() }))
    let viaMouse = true
    for (let k = 0; k < corners.length; k++) { const p = await groundPx(page, [corners[k]]); if (!p) { viaMouse = false; break } if (k < corners.length - 1) { await page.mouse.click(p[0], p[1]); await page.waitForTimeout(250) } else { await page.mouse.dblclick(p[0], p[1]); await page.waitForTimeout(400) } }
    let got = await page.waitForFunction(() => window.app.overlays.area && !document.querySelector('#bore-panel').hidden && document.querySelector('#bore-panel').classList.contains('area-stats'), null, { timeout: 15000 }).then(() => true).catch(() => false)
    if (!got) { log('  mouse drawing did not finish (viaMouse ' + viaMouse + '); drawing through the ground tool API'); await page.evaluate((c) => { if (window.app.draw.active) window.app.draw.cancel(); window.app.areaStats.setPolygon(c.map(([x, y]) => ({ x, y }))) }, corners); await page.waitForTimeout(600); viaMouse = false; got = await page.evaluate(() => !!window.app.overlays.area && !document.querySelector('#bore-panel').hidden) }
    const panel = await page.evaluate(() => { const q = (s) => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null }; return { title: q('#bore-panel .bp-title'), sub: q('#bore-panel .bp-sub'), secs: [...document.querySelectorAll('.as-sec h4')].map(h => h.textContent.trim()), cards: [...document.querySelectorAll('.as-card')].map(c => c.textContent.replace(/\s+/g, ' ').trim()), heading: q('.as-heading'), forms: [...document.querySelectorAll('.as-form')].map(f => f.textContent.replace(/\s+/g, ' ').trim()), chart: !!document.querySelector('.as-chart svg'), ticks: [...document.querySelectorAll('.as-chart .ptick')].map(t => t.textContent).filter(t => /^\d{4}$/.test(t)), points: document.querySelectorAll('.as-chart circle').length, checksum: q('.as-checksum'), foot: q('.as-foot'), ytitle: q('.as-chart .ptitle') } })
    log('  armed:', J(armed), 'viaMouse', viaMouse, '| panel:', J(panel).slice(0, 900))
    const f1 = await panelShot(page, 'water_area_stats_csg_panel')
    const f1b = await shot(page, 'water_area_polygon_map', 500)
    await click(page, '.as-form:nth-child(1)'); await page.waitForTimeout(400)
    const filt = await page.evaluate(() => ({ cards: [...document.querySelectorAll('.as-card')].map(c => c.textContent.replace(/\s+/g, ' ').trim()), reset: !!document.querySelector('.as-reset'), active: (document.querySelector('.as-form.active') || {}).textContent, checksum: (document.querySelector('.as-checksum') || {}).textContent }))
    const f2 = await panelShot(page, 'water_area_stats_formation_filter')
    await click(page, '.as-reset'); await page.waitForTimeout(300)
    const back = await page.evaluate(() => ({ cards: [...document.querySelectorAll('.as-card')].map(c => c.textContent.replace(/\s+/g, ' ').trim()), reset: !!document.querySelector('.as-reset') }))
    await click(page, '[data-wumode="wu"]'); await heatReady(page); await page.waitForTimeout(500)
    const wu = await page.evaluate(() => { const q = (s) => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null }; return { secs: [...document.querySelectorAll('.as-sec h4')].map(h => h.textContent.trim()), cards: [...document.querySelectorAll('.as-card')].map(c => c.textContent.replace(/\s+/g, ' ').trim()), forms: [...document.querySelectorAll('.as-form')].map(f => f.textContent.replace(/\s+/g, ' ').trim()).slice(0, 5), foot: q('.as-foot'), checksum: q('.as-checksum'), area: !!window.app.overlays.area } })
    const f3 = await panelShot(page, 'water_area_stats_wu_panel')
    log('  filter:', J(filt).slice(0, 400), '| reset:', J(back).slice(0, 200), '| wu:', J(wu).slice(0, 600))
    const dashes = await dashScan(page, ['#bore-panel']); if (dashes.length) { log('  DASHES:', J(dashes)); errors.push('copy: area statistics: ' + dashes[0]) }
    await esc(page); await page.waitForTimeout(300)
    const afterEsc = await page.evaluate(() => ({ hidden: document.querySelector('#bore-panel').hidden, area: !!window.app.overlays.area, show: !document.querySelector('#as-show').hidden }))
    await click(page, '#as-show'); await page.waitForTimeout(300)
    await click(page, '#as-clear'); await page.waitForTimeout(300)
    const cleared = await page.evaluate(() => ({ hidden: document.querySelector('#bore-panel').hidden, area: !!window.app.overlays.area, disabled: document.querySelector('#as-clear').disabled }))
    log('  esc:', J(afterEsc), 'clear:', J(cleared))
    const ok = got && armed.active && armed.mode === 'polygon' && panel.title === 'Area statistics' && /^Wells [\d,]+$/.test(panel.cards[0] || '') && /^Total volume per year [\d,]+\.\d ML\/year$/.test(panel.cards[1] || '') && /^Contributing formation/.test(panel.heading || '') && panel.forms.every(f => /\d+\.\d%$/.test(f)) && panel.chart && panel.ticks.length >= 3 && /^Trend total: [\d,]+\.\d ML$/.test(panel.checksum || '') && panel.foot === '* Total volume of extracted water per year based on previous three years average' && filt.reset && !back.reset && /^Bores [\d,]+$/.test(wu.cards[0] || '') && /^\* Total volume of groundwater use per year based on previous three years average/.test(wu.foot || '') && afterEsc.area && cleared.hidden && !cleared.area
    row('W5', ok, f1, `drawn ${viaMouse ? 'with the mouse' : 'through the API after a mouse attempt'}; hint "${armed.hint.slice(0, 60)}"; ${panel.cards.join(' | ')}; ${panel.heading}: ${panel.forms.slice(0, 3).join(' | ')}; ticks ${panel.ticks[0]}..${panel.ticks[panel.ticks.length - 1]} pts ${panel.points}; ${panel.checksum}; foot "${panel.foot}"; filter -> ${filt.cards[1]} reset ${filt.reset}; wu -> ${wu.cards.join(' | ')} (${wu.forms.slice(0, 2).join(' | ')}) ${wu.checksum}; foot "${(wu.foot || '').slice(0, 90)}"`)
    row('W5', true, f1b, 'the polygon on the map')
    row('W5', true, f2, 'formation filter with Reset')
    row('W5', true, f3, 'water use mode statistics')
  }, errors)

  await step('W6 popups with the rate lines', async () => {
    const rates = await page.evaluate(() => { const P = window.app.data.points.csg; let idx = -1; for (let i = 0; i < P.x.length; i++) if (P.name(i) === 'ACRUX 146') { idx = i; break } if (idx < 0) return null; window.app.setOverlay('csg', true); window.app._openPoint({ key: 'csg', index: idx }); return { rows: [...document.querySelectorAll('#bore-panel .kv tr')].map(r => [...r.children].map(c => c.textContent.trim())), title: document.querySelector('#bore-panel .bp-title').textContent.trim() } })
    const ann = rates && rates.rows.find(r => r[0] === 'Annual rate since commencement'), cur = rates && rates.rows.find(r => r[0] === 'Current rate')
    const f1 = await panelShot(page, 'water_popup_csg_acrux146')
    const wuPop = await page.evaluate(() => { const P = window.app.data.points.wu; for (let i = 0; i < P.x.length; i++) if (P.rate[i] > 0) { window.app.setOverlay('wu', true); window.app._openPoint({ key: 'wu', index: i }); return { rate: P.rate[i], rows: [...document.querySelectorAll('#bore-panel .kv tr')].map(r => [...r.children].map(c => c.textContent.trim())), title: document.querySelector('#bore-panel .bp-title').textContent.trim() } } return null })
    const bs = wuPop && wuPop.rows.find(r => r[0] === 'Bore Status'), tv = wuPop && wuPop.rows.find(r => r[0] === 'Total volume per year'), fm = wuPop && wuPop.rows.find(r => /Formation|Aquifer/.test(r[0]))
    const f2 = await panelShot(page, 'water_popup_wu')
    log('  csg:', rates && rates.title, J(ann), J(cur), '| wu:', wuPop && wuPop.title, J(bs), J(tv), J(fm))
    await esc(page)
    row('W6', !!ann && /^35\.95 ML\/year/.test(ann[1]) && !!cur && /^105\.01 ML\/year/.test(cur[1]) && !!bs && !!tv && /ML\/year/.test(tv[1]) && !!fm, f1, `ACRUX 146: ${ann && ann.join(': ')}; ${cur && cur.join(': ')}; water use: ${bs && bs.join(': ')}; ${tv && tv.join(': ')}; ${fm && fm.join(': ')}`)
    row('W6', true, f2, 'water use popup')
  }, errors)

  // ---- bores (Data tab)
  await step('B1 B4 B5 RN search card, typeahead, validation, start here, not found', async () => {
    await page.evaluate(() => { window.app.borePanel.hide(); window.app.setOverlay('csg', false); window.app.setOverlay('wu', false); window.app.boreSearch.resetFilters(); localStorage.removeItem('su.boreStart'); window.app._showTab('data'); document.querySelector('#bore-search').scrollIntoView({ block: 'start' }) }); await page.waitForTimeout(400)
    const card = await page.evaluate(() => ({ title: document.querySelector('#bore-search h3').textContent.trim(), help: document.querySelector('#bs-rn-help').textContent.trim(), startOpen: document.querySelector('#bs-start').open, startBtns: [...document.querySelectorAll('#bs-start [data-start]')].map(b => b.textContent.trim()), where: (document.querySelector('#bs-where summary') || {}).textContent, locate: !!document.querySelector('#bs-locate'), vintage: (document.querySelector('.bs-vintage') || {}).textContent }))
    await page.evaluate(() => { document.querySelector('#bs-start').open = true; document.querySelector('#bs-where').open = true })
    const where = await text(page, '#bs-where')
    const f0 = await shot(page, 'bores_card_start_here_where', 400)
    await page.evaluate(() => { document.querySelector('#bs-where').open = false })
    await page.fill('#bs-rn', '2078'); await page.waitForTimeout(600)
    const rows = await page.evaluate(() => [...document.querySelectorAll('#bs-suggest button')].map(b => b.innerText.replace(/\s+/g, ' ').trim()))
    const f1 = await shot(page, 'bores_typeahead', 300)
    await page.keyboard.press('Escape'); await page.waitForTimeout(150)
    const sugHidden = await page.evaluate(() => document.querySelector('#bs-suggest').hidden)
    await page.fill('#bs-rn', 'abc'); await page.evaluate(() => document.querySelector('#bs-rn-form').requestSubmit()); await page.waitForTimeout(200)
    const err = await text(page, '#bs-err')
    await page.fill('#bs-rn', '999'); await page.evaluate(() => document.querySelector('#bs-rn-form').requestSubmit()); await page.waitForTimeout(400)
    const nf = await page.evaluate(() => ({ text: document.querySelector('#bs-notfound').innerText.replace(/\s+/g, ' ').trim(), link: (document.querySelector('#bs-notfound a') || {}).href }))
    const f2 = await shot(page, 'bores_not_found', 300)
    await page.evaluate(() => { const c = document.querySelector('#bs-notfound .bs-nf-close'); c && c.click() })
    log('  card:', J(card), '| where:', (where || '').slice(0, 120), '| rows:', rows.length, rows[0], '| sug hidden', sugHidden, '| err:', err, '| not found:', J(nf).slice(0, 300))
    row('B1', card.title === 'Find a bore' && rows.length > 0 && rows.length <= 8 && rows.every(r => /^2078/.test(r)) && sugHidden && err === 'Enter the registration number as digits only, for example 207803.', f1, `help "${card.help}"; ${rows.length} suggestions e.g. "${rows[0]}"; validation "${err}"`)
    row('B4', card.startOpen && card.startBtns.length === 3 && !!where && where.length > 40, f0, `Start here open on a first visit with ${card.startBtns.join(' | ')}; Where do I find my RN: "${(where || '').slice(0, 100)}"`)
    row('B5', /We could not find RN 999/.test(nf.text) && /Check the number/.test(nf.text) && /borereport.*p_rn=999/.test(nf.link || ''), f2, `"${nf.text.slice(0, 160)}" link ${nf.link}`)
  }, errors)

  await step('B12 B14 B15 B16 B17 the answer card for RN 207803', async () => {
    await page.fill('#bs-rn', '207803'); await click(page, '#bs-go')
    await page.waitForSelector('#bore-panel.register:not([hidden])', { timeout: 30000 })
    await page.waitForFunction(() => { const r = document.querySelector('[data-chartrow] .t'); return r && !/Checking/.test(r.textContent) }, null, { timeout: 30000 })
    await page.waitForFunction(() => { const t = document.querySelector('[data-tenure]'); return t && !/checking/.test(t.textContent) }, null, { timeout: 15000 }).catch(() => null)
    await page.waitForFunction(() => !window.app.viewer.controls.active, null, { timeout: 180000 }); await settle(page, 60000); await page.waitForTimeout(500)
    const c = await page.evaluate(() => {
      const q = (s) => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null }
      return { title: q('#bore-panel .bp-title'), from: q('.bc-from'), tenure: q('[data-tenure]'), verdict: q('.bc-verdict b'), verdictSub: q('.bc-verdict .sub'), tone: (document.querySelector('.bc-verdict') || { dataset: {} }).dataset.tone, caveats: [...document.querySelectorAll('.bc-caveat')].map(e => (e.querySelector('summary') || e).textContent.trim()), tiles: [...document.querySelectorAll('.bc-tiles .bc-tile')].map(t => [...t.children].map(c => c.textContent.trim())), foot: q('.bc-foot'), meaning: q('[data-meaning]'), quote: q('.bc-quote'), chartRow: q('[data-chartrow] .t'), chartBtn: q('[data-openchart]'), steps: [...document.querySelectorAll('[data-steps] .step')].map(s => (s.classList.contains('done') ? '[x] ' : '[ ] ') + s.querySelector('.t').textContent.trim()), kv: [...document.querySelectorAll('.bc-kv .k')].map((k, i) => k.textContent.trim() + ': ' + document.querySelectorAll('.bc-kv .v')[i].textContent.trim().slice(0, 60)), drawn: q('.bc-drawn'), actions: [...document.querySelectorAll('.bc-actions .chip')].map(b => b.textContent.trim()), ddOpen: !document.querySelector('[data-dd]').hidden, wide: document.querySelector('#bore-panel').classList.contains('chart-open'), width: Math.round(document.querySelector('#bore-panel').getBoundingClientRect().width), ring: window.app.overlays.selRing.visible && !!document.querySelector('.sel-ring'), dist: +window.app.viewer.controls.distance.toFixed(2), recent: [...document.querySelectorAll('#bs-recent [data-rn]')].map(b => b.dataset.rn), startOpen: document.querySelector('#bs-start').open, hash: location.hash, ddTiles: [...document.querySelectorAll('.dd-tile')].map(t => [...t.children].map(c => c.textContent.trim())), legend: q('.dd-legend'), ranges: [...document.querySelectorAll('[data-range]')].map(b => b.textContent.trim()), svgTexts: [...document.querySelectorAll('[data-plot] svg text')].map(t => t.textContent) }
    })
    log('  card:', J(c).slice(0, 1800))
    const ring = await page.evaluate(() => { const el = document.querySelector('.sel-ring i'); if (!el) return null; const b = el.getBoundingClientRect(); return [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)] })
    const f1 = await shot(page, 'bores_rn_207803_selected', 500)
    const f2 = await panelShot(page, 'bores_answer_card_207803')
    const dashes = await dashScan(page, ['#bore-panel']); if (dashes.length) { log('  DASHES:', J(dashes)); errors.push('copy: bore card: ' + dashes[0]) }
    const ov = await overflowScan(page); if (ov.length) { log('  OVERFLOW:', J(ov)); errors.push('layout: bore card: ' + ov[0]) }
    row('B17', c.ring && Math.abs(c.dist - 12) < 2 && !!ring && ring[0] > 360 && ring[0] < 1200, f1, `camera ${c.dist} km, ring at ${J(ring)} (free strip), ring visible ${c.ring}`)
    row('B1', c.recent.includes('207803') && !c.startOpen, f1, `recent chips ${c.recent.join(',')}; Start here collapsed after the search`)
    const okCard = /Registration number 207803/i.test(c.title.replace(/\s+/g, ' ')) && /Water comes from/.test(c.from || '') && !!c.tenure && !/checking/.test(c.tenure) && c.tone === 'red' && !!c.verdict && /Listed as/.test(c.verdictSub || '') && c.tiles.length === 2 && c.tiles[0][0] === 'Predicted drop within 3 years' && /Largest predicted drop/.test(c.tiles[1][0]) && !!c.meaning && !!c.chartRow && c.steps.length === 4 && c.kv.length >= 7 && /Drawn to/.test(c.drawn || '') && c.actions.join('|').replace('|Share', '') === 'Bore report (PDF)|Nearby bores|Copy link|Copy summary|Print|Clear'
    row('B12', okCard, f2, `from "${c.from}"; tenure "${c.tenure}"; verdict ${c.tone} "${c.verdict}" / "${c.verdictSub}"; caveats ${c.caveats.join(' | ')}; tiles ${J(c.tiles)}; foot "${c.foot}"; steps ${c.steps.join(' | ')}; details ${c.kv.length} rows; actions ${c.actions.join('|')}`)
    row('B15', /^OGIA's middle estimate crosses the 5 m trigger in \w+ \d{4} \(possibly as early as .*, or as late as .*\), reaching its largest drop of about \d+ m .*\.$/.test(c.chartRow || ''), f2, `"${c.chartRow}"`)
    row('B21', c.kv.length >= 7, f2, `Bore details ${c.kv.length} rows: ${c.kv.map(k => k.split(':')[0]).join(', ')}; plus RN, formation, IAA and LAA tiles and the listing on the card`)
    // the chart: ranges, tooltip, tiles, key dates, table, CSV, PNG
    const svgOk = c.svgTexts.includes('5 m make good trigger') && c.svgTexts.includes('Today') && c.svgTexts.includes('Crosses 5 m') && c.svgTexts.some(t => /^Largest drop \d+ m$/.test(t))
    await page.evaluate(() => document.querySelector('[data-plot] svg').scrollIntoView({ block: 'center' })); await page.waitForTimeout(700)
    let box = await page.locator('[data-plot] svg').first().boundingBox()
    if (box) { await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5); await page.waitForTimeout(300) }
    const tip = await page.evaluate(() => { const t = document.querySelector('.dd-chart .ld-tip'); return t && !t.hidden && t.style.display !== 'none' ? t.innerText.replace(/\s+/g, ' ').slice(0, 200) : null })
    const f3 = await elShot(page, '.dd', 'bores_chart_2100_tooltip')
    await page.mouse.move(5, 5)
    await click(page, '[data-range="25"]'); await page.waitForTimeout(300)
    const r25 = await page.evaluate(() => ({ range: document.querySelector('[data-plot] svg').dataset.range, years: [...document.querySelectorAll('[data-plot] svg text')].map(t => t.textContent).filter(t => /^20\d\d$/.test(t)) }))
    const f4 = await elShot(page, '.dd', 'bores_chart_next25')
    await click(page, '[data-range="full"]'); await page.waitForTimeout(300)
    const rf = await page.evaluate(() => ({ range: document.querySelector('[data-plot] svg').dataset.range, years: [...document.querySelectorAll('[data-plot] svg text')].map(t => t.textContent).filter(t => /^2\d\d\d$/.test(t)) }))
    const f5 = await elShot(page, '.dd', 'bores_chart_full_horizon')
    await click(page, '[data-range="2100"]'); await page.waitForTimeout(200)
    await click(page, '[data-dd-table]'); await page.waitForTimeout(300)
    const tbl = await page.evaluate(() => { const t = document.querySelector('[data-plot] table'); return t ? { caption: (t.querySelector('caption') || {}).textContent, rows: t.querySelectorAll('tbody tr').length, first: t.querySelector('tbody tr').textContent.trim().slice(0, 40), last: [...t.querySelectorAll('tbody tr')].pop().textContent.trim().slice(0, 40) } : null })
    const f6 = await elShot(page, '.dd', 'bores_chart_table_view')
    await click(page, '[data-dd-table]'); await page.waitForTimeout(200)
    await page.evaluate(() => { document.querySelector('.dd-keydates').open = true })
    const kd = await page.evaluate(() => [...document.querySelectorAll('[data-keydates] tbody tr')].map(tr => [...tr.children].map(td => td.textContent.trim()).join(' / ')))
    const f7 = await elShot(page, '.dd', 'bores_chart_key_dates')
    const d1 = page.waitForEvent('download', { timeout: 15000 }); await click(page, '[data-dd-csv]'); const dl1 = await d1
    const csv = fs.readFileSync(await dl1.path(), 'utf8').split('\n')
    const d2 = page.waitForEvent('download', { timeout: 30000 }); await click(page, '[data-dd-png]'); const dl2 = await d2
    const pngSize = fs.statSync(await dl2.path()).size; fs.copyFileSync(await dl2.path(), `${OUT}/${String(++shotN).padStart(2, '0')}_bores_chart_png_export.png`)
    log('  tip:', tip, '| 25:', J(r25), '| full:', J(rf), '| table:', J(tbl), '| key dates:', J(kd), '| csv:', dl1.suggestedFilename(), csv.length, csv[0].slice(0, 80), '| png:', dl2.suggestedFilename(), pngSize)
    row('B14', svgOk && !!tip && /P95/.test(tip) && /P50/.test(tip) && c.ranges.join('|') === 'Next 25 years|To 2100|Full horizon' && r25.range === '25' && rf.range === 'full' && rf.years.includes('2800') && !!tbl && tbl.rows >= 80 && kd.length === 6 && kd[0].startsWith('Today') && c.ddTiles.length === 3 && c.ddTiles[0][0] === 'Crosses 5 m trigger' && /Largest drop/.test(c.ddTiles[1][0]) && /Back below 5 m/.test(c.ddTiles[2][0]) && csv.length > 500 && csv[2] === 'Date,P5,P50,P95' && pngSize > 20000, f3, `svg labels ok ${svgOk}; tip "${tip}"; ranges ${c.ranges.join('|')}; tiles ${J(c.ddTiles)}; legend "${c.legend}"; table ${tbl && tbl.rows} rows (${tbl && tbl.first} .. ${tbl && tbl.last}); key dates ${kd.join(' ; ')}; CSV ${dl1.suggestedFilename()} ${csv.length} lines; PNG ${pngSize} B`)
    for (const f of [f4, f5, f6, f7]) row('B14', true, f)
    // compare up to 3 (Advanced): the form in the chart section
    const cands = await page.evaluate(() => { const out = []; for (const rn of window.app.boreSeries.rn) { if (rn !== 207803) out.push(rn); if (out.length === 4) break } return out })
    const add = async (rn) => page.evaluate((rn) => { const f = document.querySelector('[data-cmpform]'); const inp = f && f.querySelector('input'); if (!inp) return window.app.boreCard.addCompare(rn); inp.value = String(rn); f.requestSubmit(); return 'form' }, rn)
    await page.evaluate(() => { document.querySelector('[data-adv]').open = true })
    const a1 = await add(cands[0]); await page.waitForTimeout(400); const a2 = await add(cands[1]); await page.waitForTimeout(400); const a3 = await add(cands[2]); await page.waitForTimeout(400); const a4 = await add(cands[3]); await page.waitForTimeout(400)
    const cmp = await page.evaluate(() => ({ tray: document.querySelector('[data-tray]').textContent.replace(/\s+/g, ' ').trim(), chips: document.querySelectorAll('.dd-cmpchip').length, lines: document.querySelectorAll('[data-plot] svg path[stroke="#0A6FD6"], [data-plot] svg .cmp').length, hash: location.hash, toasts: window.__qa.toasts.slice(-3) }))
    const f8 = await elShot(page, '.dd', 'bores_chart_compare_3')
    log('  compare:', J([a1, a2, a3, a4]), J(cmp).slice(0, 400))
    row('B16', cmp.chips === 3 && /cmp=\d+/.test(cmp.hash) && cmp.toasts.some(t => /Compare up to 3 bores/.test(t)), f8, `tray "${cmp.tray.slice(0, 80)}"; ${cmp.chips} chips; 4th refused with "${cmp.toasts.filter(t => /Compare up to 3/.test(t))[0]}"; url ${cmp.hash.match(/cmp=[\d,]+/)}`)
    row('B20', 'excluded', f8, 'Staff mode, MGA reporting sheet and Report on this bore excluded (D17); presets and compare live under Advanced')
    await page.evaluate(() => { for (const c of [...document.querySelectorAll('.dd-cmpchip .x, .dd-cmpchip button')]) c.click() }); await page.waitForTimeout(300)
    await click(page, '[data-act="summary"]'); await page.waitForTimeout(400)
    const summary = await page.evaluate(() => window.app.boreCard.summaryText())
    await click(page, '[data-act="link"]'); await page.waitForTimeout(300)
    const tl = await toasts(page, 2)
    log('  summary first line:', summary.split('\n')[0], '| toasts:', J(tl))
    row('B12', tl.some(t => /Summary copied/.test(t)) && tl.some(t => /Link copied/.test(t)) && /^RN 207803: /.test(summary), null, `Copy summary and Copy link toasts; summary "${summary.split('\n')[0].slice(0, 80)}"`)
  }, errors)

  await step('B13 glossary popover and the help sheet', async () => {
    await page.evaluate(() => { document.querySelector('#bore-panel').scrollTop = 0 })
    const term = await page.evaluate(() => { const t = document.querySelector('#bore-panel .term'); if (!t) return null; t.scrollIntoView({ block: 'center' }); t.click(); return t.dataset.term || t.textContent })
    await page.waitForTimeout(300)
    const pop = await page.evaluate(() => { const p = document.querySelector('.popover'); return p ? { title: (p.querySelector('.popover-head b') || {}).textContent, body: (p.querySelector('.popover-body') || {}).textContent.slice(0, 120), w: Math.round(p.getBoundingClientRect().width), terms: document.querySelectorAll('#bore-panel .term').length } : null })
    const f1 = await shot(page, 'bores_glossary_popover', 300)
    await esc(page); await page.waitForTimeout(200)
    const popGone = await page.evaluate(() => !document.querySelector('.popover') && !document.querySelector('#bore-panel').hidden)
    await page.keyboard.press('?'); await page.waitForTimeout(400)
    const help = await page.evaluate(() => ({ open: document.querySelector('#help').open, steps: document.querySelectorAll('#help-steps li').length, about: (document.querySelector('#help-about') || {}).textContent.slice(0, 160), terms: document.querySelectorAll('#help-glossary dt').length, keys: (document.querySelector('.keys') || {}).innerText.replace(/\s+/g, ' ').slice(0, 300) }))
    await page.evaluate(() => document.querySelector('#help-glossary').scrollIntoView({ block: 'start' }))
    const f2 = await shot(page, 'help_glossary', 300)
    await esc(page); await page.waitForTimeout(200)
    log('  term:', term, J(pop), 'esc', popGone, '| help:', J(help).slice(0, 500))
    row('B13', !!pop && pop.w === 280 && !!pop.title && popGone && help.open && help.steps === 4 && help.terms === 12 && /\?/.test(help.keys) && /\//.test(help.keys) && /Esc/.test(help.keys), f1, `popover "${pop && pop.title}" ${pop && pop.w} px (${pop && pop.terms} terms on the card); help: ${help.steps} steps, ${help.terms} glossary terms, keys "${help.keys.slice(0, 120)}"`)
    row('B13', true, f2, 'help sheet glossary')
  }, errors)

  await step('B3 B18 nearby: address, radius, rows, location, empty state', async () => {
    await page.evaluate(() => { window.app.borePanel.hide(); window.app.boreSearch.resetFilters() })
    await page.fill('#bs-addr', 'Cecil Pl')
    await page.waitForFunction(() => document.querySelectorAll('#bs-addr-suggest button').length > 0, null, { timeout: 30000, polling: 200 }).catch(() => null)   // the 250 ms debounce can wait on a long software rendered frame
    const sug = await page.evaluate(() => [...document.querySelectorAll('#bs-addr-suggest button')].map(b => b.innerText.replace(/\s+/g, ' ').trim()))
    await page.fill('#bs-addr', 'Cecil Plains'); await page.evaluate(() => document.querySelector('#bs-addr-form').requestSubmit())
    await page.waitForFunction(() => document.querySelector('#bore-panel.nearby') && !document.querySelector('#bore-panel').hidden, null, { timeout: 20000 }); await page.waitForTimeout(400)
    const n5 = await page.evaluate(() => ({ title: document.querySelector('#bore-panel .bp-title').textContent.trim(), sub: (document.querySelector('#bore-panel .bp-sub') || {}).textContent, summary: (document.querySelector('#bore-panel .bs-summary') || {}).textContent, n: window.app.boreSearch.near.list.length, rows: [...document.querySelectorAll('#bore-panel .bs-row')].map(b => b.innerText.replace(/\s+/g, ' ').trim()).slice(0, 3), radii: [...document.querySelectorAll('#bore-panel .bs-radius [data-km]')].map(b => b.textContent.trim()), ring: !!window.app.overlays.near.ring, reg: window.app.overlays.visible.reg, hash: location.hash }))
    await page.hover('#bore-panel .bs-row'); await page.waitForTimeout(250)
    const hot = await page.evaluate(() => !!document.querySelector('.near-ring.hot'))
    await settle(page)
    const f1 = await shot(page, 'bores_nearby_cecil_plains_5km', 600)
    await click(page, '#bore-panel .bs-radius [data-km="10"]'); await page.waitForTimeout(400)
    const n10 = await page.evaluate(() => ({ n: window.app.boreSearch.near.list.length, sub: (document.querySelector('#bore-panel .bp-sub') || {}).textContent, note: /Showing the nearest 60 of/.test(document.querySelector('#bore-panel').innerText) }))
    await settle(page)
    const f2 = await shot(page, 'bores_nearby_10km', 500)
    await click(page, '#bore-panel .bs-radius [data-km="2"]'); await page.waitForTimeout(400)
    const n2 = await page.evaluate(() => window.app.boreSearch.near.list.length)
    await click(page, '#bore-panel .bs-row'); await page.waitForTimeout(500)
    const opened = await text(page, '#bore-panel .bp-title')
    await click(page, '#bore-panel .bp-close'); await page.waitForTimeout(300)
    // Use my location (the context's geolocation is Cecil Plains)
    await click(page, '#bs-locate')
    const locOk = await page.waitForFunction(() => document.querySelector('#bore-panel.nearby') && !document.querySelector('#bore-panel').hidden && window.app.boreSearch.near && window.app.boreSearch.near.kind !== 'place', null, { timeout: 20000 }).then(() => true).catch(() => false)
    const loc = await page.evaluate(() => ({ title: document.querySelector('#bore-panel .bp-title').textContent.trim(), kind: window.app.boreSearch.near && window.app.boreSearch.near.kind, n: window.app.boreSearch.near && window.app.boreSearch.near.list.length, toasts: window.__qa.toasts.slice(-2) }))
    await settle(page, 60000)
    const f3 = await shot(page, 'bores_nearby_my_location', 500)
    await click(page, '#bore-panel .bp-close'); await page.waitForTimeout(300)
    // empty state: an address outside the CMA
    await page.fill('#bs-addr', 'Brisbane'); await page.evaluate(() => document.querySelector('#bs-addr-form').requestSubmit())
    await page.waitForFunction(() => document.querySelector('#bore-panel.nearby') && !document.querySelector('#bore-panel').hidden, null, { timeout: 30000 }).catch(() => null); await page.waitForTimeout(500)
    const empty = await page.evaluate(() => ({ empty: (document.querySelector('#bore-panel .bs-empty') || {}).textContent, sub: (document.querySelector('#bore-panel .bp-sub') || {}).textContent, title: (document.querySelector('#bore-panel .bp-title') || {}).textContent }))
    const f4 = await shot(page, 'bores_nearby_empty_state', 400)
    await click(page, '#bore-panel .bp-close'); await page.waitForTimeout(300)
    log('  sug:', J(sug.slice(0, 2)), '| 5 km:', J(n5).slice(0, 600), 'hot', hot, '| 10 km:', J(n10), '| 2 km:', n2, '| row opened:', opened, '| location:', locOk, J(loc), '| empty:', J(empty))
    const ok = sug.some(s => /Cecil Plains/.test(s)) && n5.title === 'Bores near Cecil Plains' && /^\d+ bores? within 5 km: /.test(n5.summary || '') && n5.rows.length > 0 && /^\d+(\.\d)? km (N|NE|E|SE|S|SW|W|NW) \d+ /.test(n5.rows[0]) && n5.radii.join('|') === '2 km|5 km|10 km' && n5.ring && n5.reg && /near=/.test(n5.hash) && hot && n10.n >= n5.n && n2 <= n5.n && (n10.n <= 60 || n10.note) && /^Registration number \d+/i.test(opened || '') && locOk && loc.n > 0 && /No registered bores within 15 km of this point/.test(empty.empty || '')
    row('B3', ok, f1, `suggestion "${sug[0]}"; "${n5.title}": "${n5.summary}"; row "${n5.rows[0]}"; radii ${n5.radii.join('|')}; hover highlights ${hot}; 10 km ${n10.n} (nearest 60 note ${n10.note}); 2 km ${n2}; row opens "${opened}"; Use my location -> "${loc.title}" (${loc.n} bores, kind ${loc.kind}); empty state "${(empty.empty || '').slice(0, 90)}" (${empty.sub})`)
    row('B3', true, f2, '10 km'); row('B3', true, f3, 'Use my location'); row('B3', true, f4, 'empty state at 15 km')
    const reset = await page.evaluate(() => { const b = [...document.querySelectorAll('#panel button, #panel .chip, .hud button')].filter(b => /reset/i.test(b.textContent) || /reset/i.test(b.title || '')).map(b => (b.id ? '#' + b.id : '') + ' "' + (b.textContent.trim() || b.title) + '"'); return b })
    log('  reset controls:', J(reset))
    row('B18', locOk && reset.length > 0, f3, `Use my location works (${loc.n} bores); reset controls found: ${reset.join(', ') || 'none in the panel (Explore reset)'}`)
  }, errors)

  await step('B6 B7 B8 B11 categories, counts, all bores, presets, hidden by filter', async () => {
    await page.evaluate(() => { window.app.setOverlay('reg', true); window.app._showTab('data'); document.querySelector('#bs-cats').scrollIntoView({ block: 'start' }) }); await page.waitForTimeout(400)
    const cats = await page.evaluate(() => ({ chips: [...document.querySelectorAll('#bs-cats [data-cat]')].map(b => ({ cat: b.dataset.cat, n: b.querySelector('.n').textContent, active: b.classList.contains('active'), label: b.textContent.replace(/\s+/g, ' ').trim().slice(0, 70), dot: (b.querySelector('i') || { style: {} }).style.background })), count: document.querySelector('#bs-count').textContent.trim(), all: document.querySelector('#bs-cats .bs-all').textContent.replace(/\s+/g, ' ').trim(), shown: window.app.overlays.regFilterCount() }))
    const f1 = await shot(page, 'bores_categories', 400)
    await click(page, '#bs-cats [data-cat="laa"]'); await page.waitForTimeout(400)
    const laaOff = await page.evaluate(() => ({ count: document.querySelector('#bs-count').textContent.trim(), shown: window.app.overlays.regFilterCount(), hash: location.hash }))
    await click(page, '#bs-cats [data-cat="laa"]'); await page.waitForTimeout(200)
    await click(page, '#bs-cats .bs-all'); await page.waitForTimeout(600)
    const all = await page.evaluate(() => ({ count: document.querySelector('#bs-count').textContent.trim(), shown: window.app.overlays.regFilterCount(), chips: document.querySelectorAll('#bs-cats [data-cat]').length }))
    await page.evaluate(() => window.app.preset('overview')); await settle(page)
    const f2 = await shot(page, 'bores_all_bores_overview', 800)
    await click(page, '#bs-cats .bs-all'); await page.waitForTimeout(400)
    const back = await text(page, '#bs-count')
    log('  cats:', J(cats).slice(0, 700), '| laa off:', J(laaOff), '| all:', J(all), '| back:', back)
    row('B6', cats.chips.length === 3 && cats.chips.every(c => c.active && +c.n.replace(/,/g, '') > 0 && c.dot) && /31,556 extra points: slower on the 3D map/.test(cats.all) && all.chips === 4 && all.shown === 32300 && laaOff.shown < cats.shown, f1, `chips ${cats.chips.map(c => c.cat + ' ' + c.n).join(', ')}; "${cats.all.slice(0, 80)}"; all on -> ${all.count} (${all.chips} chips); LAA off -> ${laaOff.count}`)
    row('B6', true, f2, 'all bores on the map')
    row('B7', cats.count === '744 of 32,300 bores shown on the map' && all.count === '32,300 of 32,300 bores shown on the map' && back === cats.count, f1, `"${cats.count}" -> all "${all.count}" -> back "${back}"`)
    // presets
    await page.evaluate(() => { document.querySelector('#bs-adv').open = true; document.querySelector('#bs-adv').scrollIntoView({ block: 'start' }) }); await page.waitForTimeout(200)
    const presets = await page.evaluate(() => [...document.querySelectorAll('#bs-cats [data-preset]')].map(b => b.textContent.replace(/\s+/g, ' ').trim()))
    await click(page, '#bs-cats [data-preset="mga"]'); await page.waitForTimeout(500)
    const mga = await page.evaluate(() => ({ count: document.querySelector('#bs-count').textContent.trim(), shown: window.app.overlays.regFilterCount(), hash: location.hash, agg: window.app.data.agg.regPresets.map(p => p.id + ':' + p.count).join(' '), mine: window.app.boreSearch.presetCounts }))
    const f3 = await shot(page, 'bores_presets_mga', 400)
    const d1 = page.waitForEvent('download', { timeout: 15000 }); await click(page, '#bs-csv'); const dl = await d1
    const csv = fs.readFileSync(await dl.path(), 'utf8').split('\n')
    await click(page, '#bs-reset'); await page.waitForTimeout(400)
    const afterReset = await page.evaluate(() => ({ count: document.querySelector('#bs-count').textContent.trim(), preset: window.app.boreSearch.preset }))
    log('  presets:', J(presets), '| mga:', J(mga).slice(0, 400), '| csv:', dl.suggestedFilename(), csv.length, csv[0].slice(0, 80), '| reset:', J(afterReset))
    row('B8', presets.length === 7 && /^148 bores match the preset$/.test(mga.count) && mga.shown === 148 && /preset=mga/.test(mga.hash) && csv.length === 150 && /^# OGIA bore assessment export/.test(csv[0]) && afterReset.count === '744 of 32,300 bores shown on the map', f3, `${presets.length} presets: ${presets.map(p => p.replace(/\s*\d+$/, '')).join(' | ').slice(0, 220)}; mga "${mga.count}"; CSV ${dl.suggestedFilename()} ${csv.length} lines; Reset -> "${afterReset.count}"`)
    // hidden by the current filter
    const rn = await page.evaluate(() => { const P = window.app.data.points.reg; for (let i = 0; i < P.rn.length; i++) if (P.u21[i] === 0 && P.rn[i] > 100000) return P.rn[i]; return null })
    await page.fill('#bs-rn', String(rn)); await page.evaluate(() => document.querySelector('#bs-rn-form').requestSubmit()); await page.waitForTimeout(800)
    const flag = await page.evaluate(() => ({ flag: (document.querySelector('#bore-panel .bp-flag') || {}).textContent, kept: (() => { const i = window.app.overlays.columns.selected.index; return window.app.overlays.regShown(i) && window.app.overlays.regHiddenByFilter(i) })() }))
    await settle(page, 60000)
    const f4 = await shot(page, 'bores_hidden_by_filter_chip', 400)
    await click(page, '#bore-panel .bp-flag button'); await page.waitForTimeout(500)
    const after = await page.evaluate(() => ({ toast: window.__qa.toasts.slice(-1)[0], flag: !!document.querySelector('#bore-panel .bp-flag'), count: document.querySelector('#bs-count').textContent.trim() }))
    await page.evaluate(() => { window.app.boreSearch.setAll(false); window.app.borePanel.hide() }); await page.waitForTimeout(300)
    log('  hidden:', rn, J(flag), '->', J(after))
    row('B11', /Hidden by the current map filter/.test(flag.flag || '') && /Show its category/.test(flag.flag || '') && flag.kept && /bores are now shown on the map/.test(after.toast || '') && !after.flag, f4, `RN ${rn}: "${(flag.flag || '').replace(/\s+/g, ' ').trim()}" -> "${after.toast}", count "${after.count}"`)
  }, errors)

  await step('B9 B10 impact area contours and the switches', async () => {
    await page.evaluate(() => { document.querySelector('#bs-contours').scrollIntoView({ block: 'start' }) })
    await click(page, '[data-ov="contours"]'); await page.waitForTimeout(500)
    const c = await page.evaluate(() => ({ on: window.app.overlays.visible.contours, hash: location.hash, legend: document.querySelector('#bs-contours .bs-ct-legend').textContent.replace(/\s+/g, ' ').trim(), chips: [...document.querySelectorAll('#bs-contours [data-fm]')].map(b => b.textContent.trim()), swatches: document.querySelectorAll('#bs-contours [data-fm] i').length, sets: window.app.overlays.contours.length, iaa: window.app.overlays.contours.filter(x => x.cat === 'IAA' || /IAA/.test(x.cat)).length, box: document.querySelector('#legend').innerText.replace(/\s+/g, ' ').slice(0, 200), rowLabel: document.querySelector('.ditem[data-key="contours"] .dnm').textContent.replace(/\s+/g, ' ').trim().slice(0, 100) }))
    await page.evaluate(() => window.app.preset('overview')); await settle(page)
    const f1 = await shot(page, 'bores_contours_all_formations', 800)
    await click(page, '#bs-contours [data-fm="HUT"]')
    const lit = await page.evaluate(() => window.app.overlays.contours.find(x => x.code === 'HUT').obj.material.color.getHexString())
    const only = await page.evaluate(() => window.app.overlays.contours.every(c => c.obj.visible === (c.code === 'HUT')))
    const backOk = await page.waitForFunction(() => { const ov = window.app.overlays; return !ov._flashTimer && ov.contours.find(x => x.code === 'HUT').obj.material.color.getHexString() === '8dd9d9' }, null, { timeout: 40000, polling: 250 }).then(() => true).catch(() => false)
    const fmOk = await page.waitForFunction(() => /fm=HUT/.test(location.hash), null, { timeout: 40000, polling: 250 }).then(() => true).catch(() => false)
    await settle(page)
    const framed = await page.evaluate(() => { const ov = window.app.overlays, b = ov.contourExtent('HUT'), c = window.app.viewer.controls, t = window.app.viewer.camera.position.clone(); c.getTarget(t); return { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, tx: t.x, ty: t.y, w: b[2] - b[0], h: b[3] - b[1], d: +c.distance.toFixed(1) } })
    const f2 = await shot(page, 'bores_contours_hutton', 600)
    await click(page, '#bs-allforms'); await page.waitForTimeout(300)
    const allForms = await page.evaluate(() => window.app.overlays.contourFormation === null && window.app.overlays.contours.every(c => c.obj.visible))
    await click(page, '[data-ov="contours"]'); await page.waitForTimeout(300)
    const off = await page.evaluate(() => ({ on: window.app.overlays.visible.contours, hash: location.hash }))
    // the CMA boundary switch
    const cmaBefore = await page.evaluate(() => window.app.overlays.visible.cma)
    await click(page, '[data-ov="cma"]'); await page.waitForTimeout(300)
    const cmaAfter = await page.evaluate(() => window.app.overlays.visible.cma)
    await click(page, '[data-ov="cma"]'); await page.waitForTimeout(200)
    log('  contours:', J(c).slice(0, 700), '| HUT flash', lit, 'only', only, 'back', backOk, 'fm', fmOk, 'framed', J(framed), '| all forms', allForms, '| off', J(off), '| cma', cmaBefore, '->', cmaAfter)
    row('B9', c.on && c.sets === 24 && c.chips.length === 12 && c.swatches === 12 && c.legend === 'IAA: immediately affected area (solid) LAA: long-term affected area (dashed)' && lit === 'ffd166' && only && backOk && fmOk && Math.hypot(framed.tx - framed.cx, framed.ty - framed.cy) < Math.max(framed.w, framed.h) * 0.6 && allForms, f1, `${c.sets} line sets, 12 chips (${c.chips[0]} .. ${c.chips[11]}), legend "${c.legend}"; HUT flash ${lit} -> back ${backOk}, only HUT ${only}, flew to the extent (${framed.d} km), fm=HUT ${fmOk}; Show all formations ${allForms}`)
    row('B9', true, f2, 'Hutton Sandstone only')
    row('B10', c.on && /ct=1/.test(c.hash) && !off.on && !/ct=1/.test(off.hash) && cmaBefore === true && cmaAfter === false, f1, `impact areas row "${c.rowLabel}" (ct=1 while shown); Surat CMA row toggles ${cmaBefore} -> ${cmaAfter}`)
  }, errors)

  // ---- metrics: hover pick, frame time with columns and the drape, heap
  await step('metrics hover pick, frame time, heap', async () => {
    await page.evaluate(() => { window.app.borePanel.hide(); window.app.setOverlay('reg', true); window.app.setOverlay('csg', true); window.app.set3D('csg', true); window.app.setModelState('solid'); window.app.preset('condamine', false) }); await page.waitForTimeout(800)
    await page.evaluate(() => window.app.lidar.setDrape('both', { opacity: 0.95 })); await page.waitForTimeout(800)
    const st = await page.evaluate(() => ({ csg3d: window.app.overlays.is3D('csg'), columns: window.app.overlays.columns && window.app.overlays.columns.counts && window.app.overlays.columns.counts(), drape: window.app.lidar.drape.mode, model: window.app.modelState }))
    log('  state:', J(st))
    const hover = await page.evaluate(async () => {
      const c = window.app.viewer.canvas, r = c.getBoundingClientRect(), times = [], kinds = {}
      const x0 = Math.max(r.left + 380, r.left + 10), x1 = r.right - 20, y0 = r.top + 80, y1 = r.bottom - 120
      for (let k = 0; k < 50; k++) {
        const x = x0 + ((k * 7) % 10) / 9 * (x1 - x0), y = y0 + Math.floor(k / 10) / 4 * (y1 - y0)
        await new Promise(res => setTimeout(res, 50))   // the handler ignores moves within 40 ms of the last
        const t = performance.now(); c.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true, pointerType: 'mouse' })); times.push(performance.now() - t)
        const chip = document.querySelector('#hover-chip'); const kind = chip.hidden ? 'none' : (chip.innerText.match(/LiDAR/) ? 'lidar' : chip.innerText.match(/m AHD/) ? 'model' : 'point or polygon'); kinds[kind] = (kinds[kind] || 0) + 1
      }
      times.sort((a, b) => a - b)
      return { n: times.length, meanMs: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(2), medianMs: +times[25].toFixed(2), p90Ms: +times[45].toFixed(2), maxMs: +times[49].toFixed(2), kinds }
    })
    log('  hover pick:', J(hover))
    const frames = await page.evaluate(() => new Promise(res => { const v = window.app.viewer, ts = []; let n = 0; const onR = () => { ts.push(performance.now()); if (++n >= 12) { v.removeEventListener('rendered', onR); res(ts) } else v.requestRender() }; v.addEventListener('rendered', onR); v.requestRender() }))
    const deltas = frames.slice(1).map((t, i) => t - frames[i]).sort((a, b) => a - b)
    const frame = { frames: deltas.length, medianMs: +deltas[Math.floor(deltas.length / 2)].toFixed(1), minMs: +deltas[0].toFixed(1), maxMs: +deltas[deltas.length - 1].toFixed(1), note: 'software renderer (SwiftShader) at 1600x1000; a GPU is many times faster' }
    log('  frame time:', J(frame))
    const heap = await page.evaluate(() => performance.memory ? { usedMB: +(performance.memory.usedJSHeapSize / 1e6).toFixed(1), totalMB: +(performance.memory.totalJSHeapSize / 1e6).toFixed(1) } : null)
    log('  heap:', J(heap))
    metrics.hoverPick = hover; metrics.frame = { withColumnsAndDrape: frame, state: st }; metrics.heap = heap
    const f = await shot(page, 'metrics_columns_and_drape', 1200)
    await page.evaluate(() => { window.app.lidar.setDrape('off'); window.app.setOverlay('csg', false) })
    row('L4', st.drape === 'both', f, 'the drape on the scene with the model and the columns')
  }, errors)

  await step('B2 deep link #rn=48954 on load', async () => {
    await ready(page, '#rn=48954', 'rn deep link'); await page.waitForTimeout(800)
    const r = await page.evaluate(() => ({ title: (document.querySelector('#bore-panel .bp-title') || {}).textContent, mode: window.app.appMode, model: window.app.modelState, ring: window.app.overlays.selRing.visible, hash: location.hash }))
    await settle(page, 90000)
    const f = await shot(page, 'bores_deep_link_rn_48954', 600)
    // hashchange applied live
    await page.evaluate(() => { location.hash = location.hash.replace(/rn=\d+/, 'rn=207803') }); await page.waitForTimeout(1200)
    const live = await page.evaluate(() => (document.querySelector('#bore-panel .bp-title') || {}).textContent)
    log('  deep link:', J(r), '| hashchange ->', live)
    row('B2', /48954/.test((r.title || '')) && r.mode === 'explore' && r.ring && /rn=48954/.test(r.hash) && /207803/.test(live || ''), f, `#rn=48954 opens the card in Explore (model ${r.model}, ring ${r.ring}); hashchange to rn=207803 -> "${(live || '').replace(/\s+/g, ' ').trim()}"`)
    const heap = await page.evaluate(() => performance.memory ? +(performance.memory.usedJSHeapSize / 1e6).toFixed(1) : null)
    metrics.heapAfterReload = heap
  }, errors)

  log(`\ndesktop console/page errors: ${errors.length}`); for (const e of errors) log('  ERR', e)
  await ctx.close()
  return errors
}

// ------------------------------------------------------------------------------------------------------ mobile
async function mobile(browser) {
  const errors = allErrors.mobile
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true })
  const page = await ctx.newPage(); wire(page, errors)
  page.setDefaultTimeout(120000)
  await step('m1 story on the phone', async () => {
    await ready(page, '#v=story&ch=1', 'mobile')
    await settle(page, 60000); await page.waitForTimeout(800)
    const s = await storyState(page)
    const ov = await overflowScan(page); if (ov.length) { log('  OVERFLOW:', J(ov)); errors.push('layout mobile: chapter 1: ' + ov[0]) }
    const f1 = await shot(page, 'mobile_story_ch01', 600)
    await page.evaluate(() => window.app.enterStory(11)); await page.waitForFunction(() => window.app.story.i === 11 && window.app.lidar.drape.mode === 'both', null, { timeout: 90000 }).catch(() => null); await page.waitForTimeout(7000); await settle(page, 60000)
    const f2 = await shot(page, 'mobile_story_ch11', 800)
    log('  ch1:', J(s).slice(0, 300))
    row('M', s.i === 1 && !ov.length, f1, 'chapter 1 on the phone'); row('M', true, f2, 'chapter 11 on the phone')
  }, errors)
  await step('m2 explore sheet: data tab, heat, bore card, LiDAR tab', async () => {
    await page.evaluate(() => { window.app.enterExplore(false, { profile: 'none' }); window.app.setModelState('off'); window.app.setSurface(true) }); await page.waitForTimeout(400)
    const open = await page.evaluate(() => { const b = document.querySelector('#panel-open'); if (b && !b.hidden) { b.click(); return true } return false })
    await page.waitForTimeout(400)
    await page.evaluate(() => window.app._showTab('data')); await page.waitForTimeout(300)
    await click(page, '[data-wumode="csg"]'); await heatReady(page)
    const grid = await page.evaluate(() => window.app.overlays.heat.stats['csg:2.5'])
    const f1 = await shot(page, 'mobile_data_tab_heat', 800)
    await page.fill('#bs-rn', '207803'); await click(page, '#bs-go')
    await page.waitForSelector('#bore-panel.register:not([hidden])', { timeout: 30000 }); await page.waitForFunction(() => !window.app.viewer.controls.active, null, { timeout: 180000 }).catch(() => null); await page.waitForTimeout(800)
    const card = await page.evaluate(() => ({ title: (document.querySelector('#bore-panel .bp-title') || {}).textContent, w: Math.round(document.querySelector('#bore-panel').getBoundingClientRect().width), tiles: [...document.querySelectorAll('.bc-tiles .bc-tile')].map(t => Math.round(t.getBoundingClientRect().width)), ring: !!document.querySelector('.sel-ring'), ringY: (() => { const e = document.querySelector('.sel-ring i'); return e ? Math.round(e.getBoundingClientRect().top) : null })(), sheetTop: Math.round(document.querySelector('#bore-panel').getBoundingClientRect().top) }))
    const ov1 = await overflowScan(page)
    const f2 = await shot(page, 'mobile_bore_card', 600)
    await page.evaluate(() => { document.querySelector('#bore-panel').scrollTop = 600 }); await page.waitForTimeout(300)
    const f2b = await shot(page, 'mobile_bore_card_chart', 400)
    await page.evaluate(() => window.app.borePanel.hide())
    await page.evaluate(() => { const b = document.querySelector('#panel-open'); if (b && !b.hidden) b.click() }); await page.waitForTimeout(300)
    await click(page, '.tab[data-tab="lidar"]')
    await page.waitForFunction(() => window.app.lidar.isReady && document.querySelectorAll('#ld-caps .ld-cap').length === 11, null, { timeout: 90000 })
    const ld = await page.evaluate(() => { const t = document.querySelector('.tabs'), tab = document.querySelector('.tab[data-tab="lidar"]'); return { active: tab.getAttribute('aria-selected'), tabsScroll: t.scrollWidth > t.clientWidth, paneWidth: document.querySelector('[data-pane="lidar"]').clientWidth, overflowX: document.documentElement.scrollWidth > innerWidth, caps: document.querySelectorAll('#ld-caps .ld-cap').length } })
    const f3 = await shot(page, 'mobile_lidar_tab', 700)
    await click(page, '#ld-drape-seg [data-drape="both"]'); await page.waitForTimeout(300)
    await page.evaluate(() => { window.app.cameraTo({ x: 134, y: -173, z: window.app._groundZ(134, -173), dist: 30, az: 150, el: 45, transition: false }); document.querySelector('#panel-collapse').click() }); await page.waitForTimeout(600)
    const f4 = await shot(page, 'mobile_drape_collapsed', 1200)
    const ov2 = await overflowScan(page)
    log('  panel opened', open, '| heat grid:', J(grid), '| card:', J(card), 'overflow', J(ov1), '| lidar:', J(ld), 'overflow', J(ov2))
    if (ov1.length || ov2.length) errors.push('layout mobile: ' + (ov1[0] || ov2[0]))
    row('M', !!grid && card.title && /207803/.test(card.title) && card.w <= 390 && card.tiles.every(w => w <= 390) && card.ring && (card.ringY === null || card.ringY < card.sheetTop) && ld.active === 'true' && !ld.overflowX && ld.caps === 11 && !ov1.length && !ov2.length, f2, `heat worker ${grid && grid.worker} ms; card ${card.w} px, tiles ${card.tiles.join(',')}, ring y ${card.ringY} above the sheet top ${card.sheetTop}; LiDAR tab ${ld.paneWidth} px wide, tabs scroll ${ld.tabsScroll}, page overflow ${ld.overflowX}`)
    for (const f of [f1, f2b, f3, f4]) row('M', true, f)
  }, errors)
  log(`\nmobile console/page errors: ${errors.length}`); for (const e of errors) log('  ERR', e)
  await ctx.close()
  return errors
}

;(async () => {
  const t0 = Date.now()
  const browser = await chromium.launch({ args: ARGS, proxy })
  let all = []
  try {
    if (WHAT !== 'mobile') all = all.concat(await desktop(browser))
    if (WHAT !== 'desktop') all = all.concat(await mobile(browser))
  } catch (e) { log('FAILED', e && e.stack ? e.stack.slice(0, 600) : e); all.push('script: ' + (e && e.message)) }
  await browser.close()
  metrics.totalRunMs = Date.now() - t0
  const ids = Object.keys(matrix).sort()
  log(`\nmatrix: ${ids.filter(i => matrix[i].status === 'tick').length} tick, ${ids.filter(i => matrix[i].status === 'partial').length} partial, ${ids.filter(i => matrix[i].status === 'cross').length} cross, ${ids.filter(i => matrix[i].status === 'excluded').length} excluded of ${ids.length} rows`)
  for (const id of ids) log(`  ${matrix[id].status.padEnd(8)} ${id.padEnd(4)} ${matrix[id].shots.join(' ')}`)
  log('metrics:', J(metrics))
  log(all.length ? `DONE WITH ${all.length} ERRORS` : 'DONE CLEAN', `in ${((Date.now() - t0) / 60000).toFixed(1)} min`)
  flush()
  process.exit(all.length ? 1 : 0)
})()
