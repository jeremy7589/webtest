// Headless QA for story mode: loads the built app, steps through every chapter, screenshots each,
// then checks explore mode with OGIA overlays and the bore detail panel. Logs console errors.
const { chromium } = require('/opt/node-tools/node_modules/playwright')
const fs = require('fs')
const OUT = process.argv[2] || 'qa-out'
const URL = process.argv[3] || 'http://127.0.0.1:8787/surat3d/index.html'
const ONLY = process.argv[4] ? process.argv[4].split(',') : null
const CH = process.argv[5] ? process.argv[5].split(',').map(Number) : null   // chapter indices to shoot
const MOBILE = !!process.env.MOBILE
fs.mkdirSync(OUT, { recursive: true })
;(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] })
  const page = await browser.newPage(MOBILE ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 })
  const logs = []
  page.on('console', m => { const t = m.type(); if (t === 'error' || t === 'warning') logs.push(`[${t}] ${m.text().slice(0, 300)}`) })
  page.on('pageerror', e => logs.push(`[pageerror] ${e.message}`))
  page.on('requestfailed', r => logs.push(`[requestfailed] ${r.url()} ${r.failure() && r.failure().errorText}`))
  const t0 = Date.now()
  await page.goto(URL, { waitUntil: 'load', timeout: 120000 })
  try { await page.waitForFunction(() => !document.querySelector('#loader') || document.querySelector('#loader').classList.contains('done'), null, { timeout: 240000 }) } catch (e) { logs.push('[timeout] loader did not finish') }
  logs.push(`[info] loaded in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
  page.setDefaultTimeout(180000)
  // the phone layout never loads the 1 km detail, so only wait for it on a desktop viewport
  try { await page.waitForFunction(() => window.app && app.boreSeries && (app.model.lodId === 'lod1k' || innerWidth < 860) && !app._hiresLoading, null, { timeout: 240000 }) } catch (e) { logs.push('[warn] hires or bore series not finished') }
  const shot = async (name, wait = 1500) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 180000 }); logs.push(`[shot] ${name}`) }
  const n = await page.evaluate(() => app.story.chapters.length)
  const want = (s) => !ONLY || ONLY.includes(s)
  const flush = () => fs.writeFileSync(`${OUT}/log.txt`, logs.join('\n'))
  process.on('exit', flush)
  const state = async (tag) => { try { const st = await page.evaluate(() => ({ year: app.overlays.year, surface: app.surface, opacity: app.context.surfaceOpacity, d3: ['csg', 'wu', 'reg'].filter(k => app.overlays.is3D(k)), on: Object.entries(app.overlays.visible).filter(([, v]) => v).map(([k]) => k).join('.'), counts: app.overlays.columns.counts(), planned: app.overlays.showPlanned, hud: document.querySelector('#readout') && document.querySelector('#readout').textContent })); logs.push(`[state ${tag}] ${JSON.stringify(st)}`) } catch (e) { logs.push(`[state ${tag}] ${e.message}`) } }
  if (want('story')) for (let i = 0; i < n; i++) {
    if (CH && !CH.includes(i)) continue
    const id = await page.evaluate((i) => { app.story.go(i); return app.story.chapters[i].id }, i)
    await shot(`story-${String(i).padStart(2, '0')}-${id}`, i === 6 ? 6000 : 5000)
    await state(`${i} ${id}`)
    // chapter 6 runs a two stage time lapse (1995 to 2025, then the plan to 2060): shoot the end state as well
    if (i === 6) { await shot('story-06-wells-end', 17000); await state('6 wells end') }
  }
  // "Explore this view" from chapter 6 during the time lapse: the year must carry over to the Explore timeline
  if (want('story') && (!CH || CH.includes(6))) {
    await page.evaluate(() => app.story.go(6))
    await page.waitForTimeout(5000)
    // a DOM click: Playwright's actionability checks can take seconds under swiftshader, which lets the lapse run on
    const mid = await page.evaluate(() => { const y = app.overlays.year; document.querySelector('.story-explore').click(); return y })
    await page.waitForTimeout(1500)
    const st = await page.evaluate(() => ({ year: app.overlays.year, tl: document.querySelector('#tl-year').textContent, available: app.timeline.available, hidden: document.querySelector('#timeline').hidden, csg3D: app.overlays.is3D('csg'), surface: app.surface, mode: app.appMode, timelapsing: !!app._timelapsing }))
    logs.push(`[explore-from-ch6] year during the lapse ${mid} -> ${JSON.stringify(st)}`)
    await shot('story-06-explore-handoff', 1500)
    await page.evaluate(() => app.enterStory(0))
  }
  if (want('explore')) {
    await page.evaluate(() => { app.enterExplore(); app.reset(); app.overlays.setMany({ tenures: true, mines: true, mineLabels: true, csg: true, reg: true, rivers: true }); app.preset('overview', false) })
    await shot('explore-overlays', 3000)
    await page.evaluate(() => { app.overlays.setMany({ tenures: false, mines: false, csg: false, wu: true, reg: false }); app.cameraTo({ place: 'dalby', dist: 90, az: 160, el: 45, transition: false }) })
    await shot('explore-waterbores', 2500)
    // open an affected bore with a predicted series
    await page.evaluate(() => { app.overlays.setMany({ wu: false, reg: true }); const P = app.data.points.reg; let i = -1; for (let j = 0; j < P.rn.length; j++) if (P.cat[j] === 1 && app.boreSeries.index.has(P.rn[j])) { i = j; break } app._openPoint({ key: 'reg', index: i }); app.cameraTo({ x: P.x[i], y: P.y[i], z: app.overlays.groundKm(P.x[i], P.y[i]) * app.model.exag, dist: 40, az: 170, el: 40, transition: false }) })
    await shot('explore-bore-panel', 2500)
    await page.evaluate(() => { app.borePanel.hide(); app.overlays.setMany({ reg: false, csg: true }); const P = app.data.points.csg; let i = 0; for (let j = 0; j < P.rn?.length || 0; j++) {} for (let j = 0; j < P.sum.length; j++) if (P.sum[j] > 500) { i = j; break } app._openPoint({ key: 'csg', index: i }) })
    await shot('explore-csg-panel', 2000)
    await page.evaluate(() => { app.borePanel.hide(); app._showTab('view') })
    await shot('explore-view-tab', 1500)
  }
  try { const st = await page.evaluate(() => ({ lod: app.model.lodId, mem: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, chapters: app.story.chapters.length, points: app.data && app.data.points.counts })); logs.push(`[stats] ${JSON.stringify(st)}`) } catch (e) { logs.push(`[stats] ${e.message}`) }
  fs.writeFileSync(`${OUT}/log.txt`, logs.join('\n'))
  console.log(logs.filter(l => !l.includes('maxLeafTris')).join('\n'))
  await browser.close()
})().catch(e => { console.error(e); process.exit(1) })
