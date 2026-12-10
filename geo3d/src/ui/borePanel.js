// Detail panel for a clicked point: registered bore, water supply bore or CSG well.
import { drawdownChart, stackedAreaChart } from './charts.js'
import { TOOLS } from '../story/chapters.js'
import { OP_COLORS, BASIN_COLORS, CAT_COLORS } from '../scene/overlays.js'

const fmt = (v, d = 0) => Number.isFinite(v) ? v.toLocaleString('en-AU', { maximumFractionDigits: d }) : '–'
const QLD_BORE = (rn) => `https://resources.information.qld.gov.au/groundwater/reports/borereport?gw_pub_borecard&p_rn=${rn}`

export class BorePanel {
  constructor(root, app) {
    this.root = root; this.app = app
    this.body = root.querySelector('.bp-body'); this.title = root.querySelector('.bp-title'); this.sub = root.querySelector('.bp-sub')
    root.querySelector('.bp-close').addEventListener('click', () => this.hide())
  }
  hide() { this.root.hidden = true; this.app.overlays && this.app.overlays.setSelected(null, -1) }
  show() { this.root.hidden = false }

  showRegister(i) {
    const D = this.app.data, P = D.points.reg, L = D.lookups
    const rn = P.rn[i], cat = L.cat[P.cat[i]], impact = L.impact[P.impact[i]], mga = L.mga[P.mga[i]], purpose = L.purpose[P.purpose[i]], status = L.boreStatus[P.status[i]], form = L.regFormations[P.form[i]], conf = L.confidence[P.conf[i]]
    this.title.textContent = `Bore RN ${rn}`
    this.sub.innerHTML = `<i style="background:${CAT_COLORS[P.cat[i]] || '#7b8794'}"></i>${cat === 'Not listed' ? 'Not predicted to be affected' : cat}`
    const rows = [['Source aquifer', `${form}${conf && conf !== 'null' ? ` <small>(${conf.toLowerCase()} confidence)</small>` : ''}`], ['Purpose', purpose || '–'], ['Status', status || '–'], ['UWIR 2025 impact status', impact], ['Make good agreement', mga && mga !== 'null' ? mga : 'Not applicable'], ['Drilled', P.drilled[i] ? String(P.drilled[i]) : '–']]
    if (P.iaa[i] || P.laa[i]) rows.push(['Predicted drop', `${(P.iaa[i] / 100).toFixed(1)} m within 3 years · ${(P.laa[i] / 100).toFixed(1)} m long term`])
    let html = `<table class="kv">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`
    this.body.innerHTML = html
    const s = this.app.boreSeries && this.app.boreSeries.series(rn)
    if (s) {
      const h = document.createElement('h4'); h.textContent = 'Predicted drop in water level'; this.body.appendChild(h)
      this.body.appendChild(drawdownChart({ series: s }))
      const p = document.createElement('p'); p.className = 'hint'
      p.textContent = `Most likely path (P50) with the range of OGIA model runs (P5 to P95), model layer ${s.layer}.${s.year5 ? ` The five metre trigger is first crossed around ${s.year5}.` : ''}`
      this.body.appendChild(p)
    }
    this.body.appendChild(this._links([[`Open in the OGIA Bore Search Tool`, `${TOOLS.bore}#rn=${rn}`], ['Queensland Government bore report', QLD_BORE(rn)]]))
    this.show()
  }

  showWaterUse(i) {
    const D = this.app.data, P = D.points.wu, L = D.lookups
    const rn = P.rn[i]
    this.title.textContent = `Water supply bore RN ${rn}`
    this.sub.innerHTML = `<i style="background:#4cc9f0"></i>${L.wuFormations[P.form[i]]}`
    const rows = [['Status', ({ EX: 'Existing', AD: 'Abandoned and destroyed', AU: 'Abandoned but usable', CF: 'Could not be found', PR: 'Proposed', LR: 'Lapsed' })[L.wuStatus[P.status[i]]] || '–'], ['Years on record', P.y0[i] && P.y1[i] ? `${P.y0[i]} to ${P.y1[i]}` : '–'], ['Volume on record', `${fmt(P.ml[i])} ML`], ['Recent rate', `${fmt(P.rate[i], 1)} ML per year (3 year average)`]]
    this.body.innerHTML = `<table class="kv">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`
    this.body.appendChild(this._links([['Queensland Government bore report', QLD_BORE(rn)], ['Open the water data explorer', TOOLS.water]]))
    this.show()
  }

  showCsg(i) {
    const D = this.app.data, P = D.points.csg, L = D.lookups
    const op = L.operators[P.op[i]] || 'Other', basin = L.basins[P.basin[i]], form = L.csgFormations[P.form[i]] || '–'
    this.title.textContent = P.planned[i] ? 'Planned CSG well' : (P.conv[i] ? 'Conventional petroleum well' : 'CSG production well')
    this.sub.innerHTML = `<i style="background:${OP_COLORS[P.op[i]] || '#8d99ae'}"></i>${op} · ${basin}`
    const rows = [['Target formation', form], ['Production', P.first[i] ? `${P.first[i]} to ${P.last[i] || 'present'}` : 'not yet started'], ['Water produced', `${fmt(P.sum[i])} ML in total`], ['Well depth', P.depth[i] ? `${fmt(P.depth[i])} m` : '–']]
    this.body.innerHTML = `<table class="kv">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`
    if (!P.planned[i] && P.sum[i] > 0) {
      const years = L.years, n = P.nyears, vals = []
      for (let j = 0; j < n; j++) vals.push(P.vol[i * n + j] / 10)
      const h = document.createElement('h4'); h.textContent = 'Water produced by year'; this.body.appendChild(h)
      this.body.appendChild(stackedAreaChart({ years, series: [{ name: 'ML', color: BASIN_COLORS[P.basin[i]] || '#19b3a6', values: vals }], unit: 'ML', bars: true, height: 140 }))
    }
    this.body.appendChild(this._links([['Open the water data explorer', TOOLS.water]]))
    this.show()
  }

  _links(items) {
    const d = document.createElement('div'); d.className = 'row gap wrap bp-links'
    for (const [label, href] of items) { const a = document.createElement('a'); a.className = 'chip'; a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = label; d.appendChild(a) }
    return d
  }
}
