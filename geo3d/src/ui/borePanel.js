// Detail panel for anything clicked in the scene: a CSG well, a water supply bore, a registered bore, a petroleum
// and gas tenure, a coal mine, a basin or the Surat CMA. Labels and definitions follow OGIA's own tools (the water
// data explorer, the bore search tool and the story map scene) so the same facts read the same way here. Depths of
// water bores are the model's placement of the aquifer, never a construction depth, and the panel says so.
import { drawdownChart, stackedAreaChart } from './charts.js'
import { TOOLS } from '../story/chapters.js'
import { byK } from '../data/formations.js'
import { OP_COLORS, BASIN_COLORS, CAT_COLORS, HOLDER_COLORS } from '../scene/palette.js'
import { OPERATOR_NAMES, MINE_STATUS_COLORS, BASIN_FILL_COLORS, CAT_LABELS } from './dataPanel.js'

const fmt = (v, d = 0) => Number.isFinite(v) ? v.toLocaleString('en-AU', { maximumFractionDigits: d }) : 'not recorded'
const QLD_BORE = (rn) => `https://resources.information.qld.gov.au/groundwater/reports/borereport?gw_pub_borecard&p_rn=${rn}`
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
// en dash (8211) and em dash (8212) are found by code point, so neither character appears in the source or the bundle
const DASH_CODES = [8211, 8212]
const undash = (s) => Array.from(s, (ch) => DASH_CODES.includes(ch.charCodeAt(0)) ? '-' : ch).join('')
const DASHES = /\s*-\s*/g   // a hyphen (after undash) with the spaces around it becomes " to "
const WU_STATUS = { EX: 'Existing', AD: 'Abandoned and destroyed', AU: 'Abandoned but usable', CF: 'Could not be found', PR: 'Proposed', LR: 'Lapsed' }
/** OGIA's confirmed plain language for the register's impact status (the bore search tool's verdict table). */
const IMPACT_SENTENCES = {
  'Impacts predicted (<2029)': 'OGIA\'s model predicts that CSG water extraction is likely to lower the water level in this bore by more than 5 metres before 2029.',
  'Impacts predicted (longterm)': 'OGIA\'s model predicts that CSG water extraction is likely to lower the water level in this bore by more than 5 metres, but only after 2029.',
  'Bore under review': 'OGIA is currently reviewing the assessment for this bore. The figures shown are provisional.',
  'No impact predicted': 'OGIA\'s model does not predict a CSG related drop of 5 metres or more in this bore at any time.',
}

/** OGIA's attribute strings with their tabs, doubled spaces and dashes tidied (the copy rule allows no dashes). */
export function tidy(s) {
  if (s === null || s === undefined) return ''
  return undash(String(s)).replace(/\t/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/\(\s+/g, '(').replace(/\s+\)/g, ')')
    .replace(/<\s*(\d+)\s*m\b/g, 'under $1 m')
    .replace(/(\d)\s*m\b/g, '$1 m')
    .replace(DASHES, ' to ')
    .replace(/\s*&\s*/g, ' and ')
    .replace(/\b(\d)(\d{3})\b/g, '$1,$2')
}
const titleCase = (s) => tidy(s).toLowerCase().replace(/(^|[\s(])(\S)/g, (m, a, b) => a + b.toUpperCase()).replace(/\bTo\b/g, 'to').replace(/\bAnd\b/g, 'and').replace(/\bCsg\b/g, 'CSG')
/** Area of a multipolygon in scene km (km²): outer rings minus holes. */
function polyArea(rings) {
  const ringArea = (r) => { let a = 0; for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a / 2) }
  let a = 0; for (const poly of rings) poly.forEach((ring, k) => { a += (k === 0 ? 1 : -1) * ringArea(ring) }); return a
}
const kv = (rows) => `<table class="kv">${rows.filter(Boolean).map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`

export class BorePanel {
  constructor(root, app) {
    this.root = root; this.app = app
    this.body = root.querySelector('.bp-body'); this.title = root.querySelector('.bp-title'); this.sub = root.querySelector('.bp-sub')
    root.querySelector('.bp-close').addEventListener('click', () => this.hide())
  }
  hide() {
    this.root.hidden = true; this.root.className = 'bore-panel'; this.app.overlays && this.app.overlays.setSelected(null, -1); document.body.classList.remove('has-detail')
    if (this.app.boreSearch) this.app.boreSearch.clearNearby()   // the nearby ring belongs to the panel
  }
  /** Open the panel; `cls` widens or restyles it for a caller (the LiDAR dock's charts use 'lidar-dock'). */
  show(cls = '') { this.root.className = `bore-panel${cls ? ` ${cls}` : ''}`; this.root.hidden = false; this.root.scrollTop = 0; document.body.classList.add('has-detail') }
  /** A caller's own content (the nearby list): header, class and an empty body to fill. Returns the body element. */
  open({ title, sub = '', colour = '#ffd166', cls = '' }) { this._head(title, colour, sub); this.body.innerHTML = ''; this.show(cls); return this.body }
  /** A flag row at the top of the body (the "Hidden by the current map filter" chip and its button); one at a time. */
  flag(html) { this.clearFlag(); const d = document.createElement('div'); d.className = 'bp-flag'; d.innerHTML = html; this.body.prepend(d); return d }
  clearFlag() { const f = this.body.querySelector('.bp-flag'); if (f) f.remove() }
  /** One line of plain text above the card's content (a search that landed on the water use set says so). */
  note(text) { const p = document.createElement('p'); p.className = 'bp-note bp-flagnote'; p.textContent = text; this.body.prepend(p); return p }
  _head(title, colour, sub) { this.title.textContent = title; this.sub.innerHTML = `<i style="background:${colour}"></i>${sub}` }
  _h4(text) { const h = document.createElement('h4'); h.textContent = text; this.body.appendChild(h) }
  _p(html, cls = 'bp-note') { const p = document.createElement('p'); p.className = cls; p.innerHTML = html; this.body.appendChild(p); return p }
  /** Chips: [label, href] opens a link in a new tab; [label, null, onClick] is an action in the app. */
  _links(items) {
    const d = document.createElement('div'); d.className = 'row gap wrap bp-links'
    for (const [label, href, onClick] of items) {
      if (onClick) { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = label; b.addEventListener('click', onClick); d.appendChild(b); continue }
      const a = document.createElement('a'); a.className = 'chip'; a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = label; d.appendChild(a)
    }
    this.body.appendChild(d); return d
  }
  /** Model layer name for a water bore (wu or reg arrays carry k and the sub interval code). */
  _layerText(P, i) {
    const L = this.app.data.lookups, k = P.k ? P.k[i] : 255
    if (k === undefined || k === 255 || !byK[k]) return null
    const sub = P.sub ? P.sub[i] : 0
    return `${byK[k].name}${sub ? `, ${L.subLabels[sub]}` : ''}`
  }
  /** The drawn depth and where it came from, in words that never claim a construction depth. */
  _depthNote(key, i, aquifer, layerText) {
    const ov = this.app.overlays; if (!ov) return ''
    const d = ov.depthInfo(key, i)
    if (key === 'csg') {
      if (d.mode === 'data') return `Drawn to its recorded depth, ${fmt(d.depthM)} m.`
      if (d.mode === 'model') return `No depth is recorded for this well, so it is drawn to the ${layerText || aquifer} as the model places it here, ${fmt(d.depthM)} m.`
      return `No depth is recorded and the target formation is absent in the model here, so it is drawn to a nominal ${fmt(d.depthM)} m.`
    }
    if (d.mode === 'model') return `Drawn to the aquifer it draws from, as the model places it: the middle of the ${layerText}, ${fmt(d.depthM)} m below ground. The public layer carries no construction depth for this bore.`
    return `The ${aquifer || 'source aquifer'} is not in the model at this point, so the bore is drawn to a nominal ${fmt(d.depthM)} m. The public layer carries no construction depth for this bore.`
  }

  // --- points ----------------------------------------------------------------------
  showRegister(i) {
    const D = this.app.data, P = D.points.reg, L = D.lookups
    if (!(i >= 0 && i < P.rn.length)) return
    const rn = P.rn[i], cat = L.cat[P.cat[i]], impact = L.impact[P.impact[i]], mga = L.mga[P.mga[i]], purpose = L.purpose[P.purpose[i]], status = L.boreStatus[P.status[i]], form = L.regFormations[P.form[i]] || 'formation not recorded', conf = L.confidence[P.conf[i]]
    const layer = this._layerText(P, i)
    this._head(`Bore RN ${rn}`, CAT_COLORS[(P.u21 || P.cat)[i]] || '#7b8794', CAT_LABELS[cat] || cat)
    const rows = [
      ['Water comes from', `${esc(form)}${conf && conf !== 'None' && conf !== 'null' ? ` <small>(${conf.toLowerCase()} confidence)</small>` : ''}${layer ? `<br><small>in the model: ${esc(layer)}</small>` : ''}`],
      ['Bore purpose', purpose && purpose !== 'not specified' ? esc(purpose) : 'not specified'],
      ['Bore status', status && status !== 'None' ? esc(status) : 'not recorded'],
      ['Drilled', P.drilled[i] ? String(P.drilled[i]) : 'not recorded'],
      ['UWIR 2025 impact status', esc(impact)],
      ['Listed as', esc(cat)],
      ['Make good agreement', mga && mga !== 'None' && mga !== 'null' ? esc(mga) : 'not applicable'],
    ]
    if (P.iaa[i] || P.laa[i]) rows.push(['Predicted drop', `${(P.iaa[i] / 100).toFixed(1)} m within 3 years · ${(P.laa[i] / 100).toFixed(1)} m long term`])
    rows.push(['Drawn depth', this._depthNote('reg', i, form, layer)])
    this.body.innerHTML = kv(rows)
    if (IMPACT_SENTENCES[impact]) this._p(`${IMPACT_SENTENCES[impact]} This is OGIA's model prediction, not a determination of make good obligations.`, 'bp-note')
    const s = this.app.boreSeries && this.app.boreSeries.series(rn)
    if (s) {
      this._h4('Predicted drop in water level')
      this.body.appendChild(drawdownChart({ series: s }))
      this._p(`Most likely path (P50) with the range of OGIA model runs (P5 to P95), model layer ${s.layer}.${s.year5 ? ` The five metre trigger is first crossed around ${s.year5}.` : ''}`, 'hint')
    }
    this._links([['Nearby bores', null, () => this.app.boreSearch && this.app.boreSearch.nearbyAt(i)], ['Open in the OGIA Bore Search Tool', `${TOOLS.bore}#rn=${rn}`], ['Bore report (PDF)', QLD_BORE(rn)]])
    this.show('register')
  }

  showWaterUse(i) {
    const D = this.app.data, P = D.points.wu, L = D.lookups, ov = this.app.overlays
    if (!(i >= 0 && i < P.rn.length)) return
    const rn = P.rn[i], form = L.wuFormations[P.form[i]] || 'formation not recorded', layer = this._layerText(P, i)
    const colour = ov ? `#${ov.colourFn('wu')(i).getHexString()}` : '#4cc9f0'
    this._head(`Water supply bore RN ${rn}`, colour, esc(form))
    const rows = [
      ['Formation', `${esc(form)}${layer ? `<br><small>in the model: ${esc(layer)}</small>` : ''}`],
      ['Bore status', WU_STATUS[L.wuStatus[P.status[i]]] || 'not recorded'],
      ['Years on record', P.y0[i] && P.y1[i] ? `${P.y0[i]} to ${P.y1[i]}` : 'not recorded'],
      ['Volume on record', `${fmt(P.ml[i])} ML`],
      ['Total volume per year', `${fmt(P.rate[i], 1)} ML per year <small>(average of the previous three years)</small>`],
      ['Drawn depth', this._depthNote('wu', i, form, layer)],
    ]
    this.body.innerHTML = kv(rows)
    if (P.vol && P.nyears) {
      const n = P.nyears, years = Array.from({ length: n }, (_, j) => P.year0 + j), vals = []
      let any = 0; for (let j = 0; j < n; j++) { const v = P.vol[i * n + j] / 10; vals.push(v); any += v }
      if (any > 0) {
        this._h4('Water use by year')
        this.body.appendChild(stackedAreaChart({ years, series: [{ name: 'ML', color: colour, values: vals }], unit: 'ML per year', bars: true, height: 140 }))
        this._p('Metered or estimated use recorded against this bore and aquifer, 1995 to 2024.', 'hint')
      }
    }
    this._links([['Queensland Government bore report', QLD_BORE(rn)], ['Open the water data explorer', TOOLS.water]])
    this.show()
  }

  showCsg(i) {
    const D = this.app.data, P = D.points.csg, L = D.lookups, ov = this.app.overlays
    if (!(i >= 0 && i < P.x.length)) return
    const code = L.operators[P.op[i]], op = OPERATOR_NAMES[code] || code || 'Other', basin = L.basins[P.basin[i]] || 'basin not recorded', form = L.csgFormations[P.form[i]] || 'not recorded'
    const planned = !!P.planned[i], conv = !!P.conv[i], name = (P.name && P.name(i)) || `Well ${i + 1}`, hid = P.hid ? P.hid(i) : ''
    const colour = ov ? `#${ov.colourFn('csg')(i).getHexString()}` : (OP_COLORS[P.op[i]] || '#8d99ae')
    this._head(planned ? `Planned well ${name}` : name, colour, `${esc(op)} · ${esc(basin)}`)
    const first = P.first[i], last = P.last[i], sum = P.sum[i]
    const ann = first && last >= first ? sum / (last - first + 1) : NaN
    const ny = P.nyears, c = i * ny + (2024 - P.year0), cur = P.vol ? (P.vol[c - 2] + P.vol[c - 1] + P.vol[c]) / 30 : NaN
    const k = P.target ? P.target[i] : 255, layerText = k !== 255 && byK[k] ? byK[k].name : null
    const depth = P.depth ? P.depth[i] : 0, installed = P.installed ? P.installed[i] : 0, inlet = ov ? ov.depthInfo('csg', i).inlet : null
    const rows = [
      ['Well type', planned ? 'Planned CSG well (not yet drilled)' : conv ? 'Conventional petroleum well' : 'CSG production well'],
      hid ? ['Tenure holder bore ID', esc(hid)] : null,
      ['Target formation', `${esc(form)}${layerText && layerText !== form ? ` <small>(${esc(layerText)} in the model)</small>` : ''}`],
    ]
    if (planned) {
      const start = P.start ? P.start[i] : 0
      const hit = ov ? ov.polygonAt(P.x[i], P.y[i], { visibleOnly: false, kinds: ['tenures'] }) : null
      const t = hit ? D.tenures[hit.index] : null
      rows.push(['Planned start', t ? `${start || 'not recorded'}, the production commencement of ${esc(t.tenure)} (${esc(t.holder)})` : `${start || 'not recorded'} <small>(the well lies outside the mapped tenures, so a nominal start year is used)</small>`])
    } else {
      rows.push(['Well depth', depth > 0 ? `${fmt(depth)} m` : 'not recorded'])
      rows.push(['Installed depth', installed > 0 ? `${fmt(installed)} m` : 'not recorded'])
      rows.push(['Production interval', inlet ? `${fmt(inlet[0])} to ${fmt(inlet[1])} m below ground` : 'not recorded'])
      rows.push(['Production', first ? (last >= 2024 ? `since ${first}` : `${first} to ${last}`) : 'no production recorded'])
      rows.push(['Water produced', `${fmt(sum)} ML in total`])
      if (Number.isFinite(ann)) rows.push(['Annual rate since commencement', `${fmt(ann, 1)} ML per year`])
      if (Number.isFinite(cur)) rows.push(['Current rate', `${fmt(cur, 1)} ML per year <small>(mean of 2022 to 2024)</small>`])
    }
    rows.push(['Drawn depth', this._depthNote('csg', i, form, layerText)])
    this.body.innerHTML = kv(rows)
    if (!planned && sum > 0 && P.vol) {
      const years = L.years, vals = []
      for (let j = 0; j < ny; j++) vals.push(P.vol[i * ny + j] / 10)
      this._h4('Water produced by year')
      this.body.appendChild(stackedAreaChart({ years, series: [{ name: 'ML', color: BASIN_COLORS[P.basin[i]] || '#19b3a6', values: vals }], unit: 'ML per year', bars: true, height: 140 }))
      this._p('2025 is a partial year in the November 2025 snapshot.', 'hint')
    }
    this._links([['Open the water data explorer', TOOLS.water]])
    this.show()
  }

  // --- polygons ----------------------------------------------------------------------
  /** Dispatch for overlays.polygonAt results: { kind: 'tenures' | 'mines' | 'basins' | 'cma', index }. */
  showPolygon(hit) {
    if (!hit) return
    if (hit.kind === 'tenures') this.showTenure(hit.index)
    else if (hit.kind === 'mines') this.showMine(hit.index)
    else if (hit.kind === 'basins') this.showBasin(hit.index)
    else if (hit.kind === 'cma') this.showCma()
  }

  showTenure(i) {
    const D = this.app.data, t = D.tenures[i]; if (!t) return
    const held = D.tenures.filter(x => x.holder === t.holder).length
    this._head(t.holder, HOLDER_COLORS[t.holder] || HOLDER_COLORS.Other, `Petroleum and gas tenure · ${esc(t.tenure)}`)
    this.body.innerHTML = kv([
      ['Tenure', esc(t.tenure)],
      ['Responsible tenure holder', `${esc(t.holder)} <small>(${held} of the ${D.tenures.length} tenures in the CMA)</small>`],
      ['Existing wells', fmt(t.existing)],
      ['Future wells', fmt(t.future)],
      ['Active conventional wells', fmt(t.conventional)],
      ['Production commencement', t.start ? String(t.start) : 'not recorded'],
    ])
    this._p('Planned wells inside this tenure enter the timeline in its production commencement year. Well counts are OGIA\'s per tenure figures for UWIR 2025 and can differ slightly from the wells drawn, which come from the production and plan layer.', 'bp-note')
    this.show()
  }

  showMine(i) {
    const D = this.app.data, m = D.mines[i]; if (!m) return
    const label = D.mineLabels && D.mineLabels.find(x => x.name === m.project)
    this._head(m.project || m.mine || 'Coal mine', MINE_STATUS_COLORS[m.status] || MINE_STATUS_COLORS.Proposed, `Coal mine · ${esc(m.status || 'status not recorded').toLowerCase()}`)
    this.body.innerHTML = kv([
      ['Mine name', esc(m.mine || m.project)],
      ['Operator name', esc(m.operator || 'not recorded')],
      ['Mine status', esc(m.status || 'not recorded')],
      ['Permit number', esc(m.permit || 'not recorded')],
      ['Permit type', esc(m.type || 'not recorded')],
      ['Start date', m.start ? esc(String(m.start)) : 'not recorded'],
      ['Area', Number.isFinite(m.ha) ? `${fmt(m.ha)} ha` : 'not recorded'],
    ])
    this._p(`All seven Surat Basin coal mines are open cut. Their pits reach below the water table, so the small seepage into them is pumped from in pit sumps.${label ? '' : ' This lease is part of a project whose name sits on its main lease.'}`, 'bp-note')
    this.show()
  }

  showBasin(i) {
    const D = this.app.data, b = D.basins[i]; if (!b) return
    const colour = BASIN_FILL_COLORS[b.name] || BASIN_FILL_COLORS.other
    this._head(b.name, colour, b.age ? titleCase(b.age) : 'Structural basin')
    this.body.innerHTML = kv([
      ['Structure name', esc(b.name)],
      ['Age', b.age ? titleCase(b.age) : 'not recorded'],
      ['Target formation', b.target ? titleCase(b.target) : 'not recorded'],
      ['Activity', b.activity ? tidy(b.activity) : 'not recorded'],
      ['Depth range', b.depth ? tidy(b.depth) : 'not recorded'],
    ])
    this._p('Basin outlines from the Geological Survey of Queensland structural framework, as OGIA shows them in the Surat CMA story map.', 'bp-note')
    this.show()
  }

  showCma() {
    const D = this.app.data, A = D.agg || {}, bc = A.boreCounts || {}, cum = A.csgWellsCumulative || {}
    const km2 = polyArea(D.cma.rings)
    const affected = bc.byCat ? Object.entries(bc.byCat).filter(([k]) => k !== 'Not listed').reduce((s, [, v]) => s + v, 0) : null
    this._head('Surat Cumulative Management Area', '#ffffff', 'Declared 2011 under the Water Act 2000')
    this.body.innerHTML = ''
    this._p('Where gas fields and coal mines overlap, their effects on groundwater overlap too. The CMA is the area where one independent office, OGIA, assesses those combined effects and says who must monitor and make good.', 'bp-lead')
    this.body.appendChild(Object.assign(document.createElement('div'), { innerHTML: kv([
      ['Declared', '2011'],
      ['Area', `about ${fmt(Math.round(km2 / 1000) * 1000)} km² <small>(from the mapped boundary)</small>`],
      ['Assessed by', 'Office of Groundwater Impact Assessment (OGIA)'],
      ['Impact reports', '2012, 2016, 2019, 2021 and 2025'],
      ['CSG wells', `${fmt(cum.existingTotal)} existing, ${fmt(cum.plannedTotal)} planned`],
      ['Water supply bores', fmt(A.wuBoreCount)],
      ['Registered bores', affected !== null ? `${fmt(bc.total)}, of which ${fmt(affected)} are predicted to be affected` : fmt(bc.total)],
    ]) }))
    this._links([['OGIA and the UWIR 2025', TOOLS.uwir], ['Surat CMA story map', TOOLS.storymap]])
    this.show()
  }
}
