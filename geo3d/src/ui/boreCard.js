// The answer card for a registered bore (parity with OGIA's Bore Search Tool, D13.6 to D13.8): the owner's card top to
// bottom with its exact labels, number formatting, verdict table, caveat chips, plain language sentences, next steps and
// details; the predicted drawdown chart with its range segments, tiles, key dates, table view, CSV and PNG; glossary
// popovers; copy, share and print. Everything renders into the shared detail panel (ui/borePanel.js), class "register".
import { CAT_COLORS } from '../scene/palette.js'
import { CAT_LABELS } from './dataPanel.js'
import { drawdownChart, svgToPng } from './charts.js'
import { milestones, chartSentence, yearRows, csvText, fmtDate, TRIGGER_M } from '../data/drawdown.js'
import { QLD_BORE, fmtTrigger, fmtMaxDate, DATA_VINTAGE, shortBadge } from './boreSearch.js'
import { copyText, downloadText, downloadBlob, toast, popover } from './util.js'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
export const COMPARE_COLORS = ['#0A6FD6', '#B54708', '#0F766E']
const HOLDER_NAMES = { Other: 'Other tenure holder' }

/** The owner's copy, verbatim (TEXT in bore_search_tool/index.html). */
export const TEXT = {
  disclaimer: "This is OGIA's model prediction, not a determination of make good obligations. Contact OGIA to discuss.",
  contact: 'If you believe your bore is affected, or have questions about the assessment, contact OGIA or the gas company named in your correspondence.',
  status: {
    'Impacts predicted (<2029)': { tone: 'red', badge: 'Predicted to be affected within the next 3 years', sentence: "OGIA's model predicts that CSG water extraction is likely to lower the water level in this bore by more than 5 metres before 2029." },
    'Located in an IAA': { tone: 'red', badge: 'Located in an immediately affected area', sentence: 'This bore sits inside an immediately affected area for its source aquifer, so a drop of more than 5 metres is predicted within about 3 years.' },
    'Short term DD 5+ predicted, outside IAA, and outside LAA': { tone: 'red', badge: 'Short-term drop of more than 5 m predicted (assessed individually)', sentence: 'A short-term drop of more than 5 metres is predicted at this bore even though it sits outside the mapped affected areas, so it has been assessed individually.' },
    'Impacts predicted (longterm)': { tone: 'amber', badge: 'Predicted to be affected in the longer term (after 2029)', sentence: "OGIA's model predicts that CSG water extraction is likely to lower the water level in this bore by more than 5 metres, but only after 2029." },
    'Located in an LAA': { tone: 'amber', badge: 'Located in a long-term affected area', sentence: 'This bore sits inside a long-term affected area for its source aquifer, so a drop of more than 5 metres is predicted at some point in the modelled period.' },
    'CA bore with WCM intrusion': { tone: 'amber', badge: 'Condamine Alluvium bore assessed individually', sentence: 'This Condamine Alluvium bore is listed because of predicted intrusion from the Walloon Coal Measures rather than the usual drawdown test.' },
    'Bore under review': { tone: 'blue', badge: 'Assessment under review (provisional)', sentence: 'OGIA is currently reviewing the assessment for this bore. The figures shown are provisional.' },
    'AD before impacts predicted': { tone: 'grey', badge: 'Recorded as abandoned before predicted impacts', sentence: 'OGIA records this bore as abandoned and destroyed before the predicted impact would occur.' },
    'Limited contribution': { tone: 'grey', badge: 'Some drop predicted, CSG share assessed as limited: not listed', sentence: 'Some drop is predicted at this bore, but the share OGIA attributes to CSG extraction is assessed as limited, so it is not listed.' },
    'No impact predicted': { tone: 'green', badge: 'Not predicted to be affected by CSG extraction', sentence: "OGIA's model does not predict a CSG-related drop of 5 m or more in this bore at any time." },
  },
  listed: {
    'Not listed': 'Not on the UWIR 2025 list of affected bores.',
    'IAA (UWIR 2025)': 'Listed in UWIR 2025 as immediately affected.',
    'LAA (UWIR 2025)': 'Listed in UWIR 2025 as long-term affected.',
    'IAA (Previous UWIR) net': 'Listed as immediately affected in an earlier UWIR and carried forward.',
    'LAA (Previous UWIR)': 'Listed as long-term affected in an earlier UWIR and carried forward.',
  },
  steps: {
    listed: 'The bore appears on the list of affected bores published in an Underground Water Impact Report.',
    baseline: "A baseline assessment records the bore's condition and yield before impacts occur.",
    assessment: "A bore assessment checks whether the bore's capacity to supply water has been, or will be, impaired.",
    mga: 'A make good agreement is an agreement between the bore owner and the responsible tenure holder to restore the water supply.',
    none: 'No steps are recorded for this bore at present.',
    noneSub: 'The assessment is revised with each UWIR; check again after the next report.',
    foot: "OGIA's records may lag the company's. Contact OGIA if you believe a step has been completed.",
  },
  chart: { none: "No prediction timeseries is published for this bore. OGIA's assessment is based on the figures above.", checking: 'Checking for a prediction timeseries…' },
  caption: "Band = 5th to 95th percentile of OGIA model runs; values are whole metres; model steps are monthly to 2025, quarterly to about 2070, coarser after. The chart reads OGIA's modelled P50 series; the dates in the tiles above come from OGIA's register, so they can differ.",
  help: {
    steps: [
      'Type your bore\'s registration number (RN) and press Enter, or search an address to list bores nearby, or click a bore on the map.',
      'Read the answer card: the coloured badge is OGIA\'s current classification, the two tiles are the predicted drop within 3 years and in the long term.',
      'For listed bores the chart opens automatically. The band is the range of model runs, the solid line the most likely path, the red dashed line the 5 m trigger.',
      'Use Explore to change which bore categories and formation impact areas are drawn on the map. Filters never remove the bore you have selected.',
    ],
    about: 'Timeseries values are whole metres of predicted drawdown at monthly steps to 2025, quarterly to about 2070 and coarser after that. Rows dated beyond the year 2999 are model placeholders and are not shown.',
  },
}
/** The 11 glossary terms, verbatim: key -> [title, definition]. */
export const GLOSSARY = {
  UWIR: ['Underground Water Impact Report', "OGIA's report that predicts, for the whole Surat Cumulative Management Area, how coal seam gas water extraction will change groundwater levels, and lists the bores predicted to be affected. UWIR 2025 is the current report."],
  IAA: ['Immediately affected area', 'The area where the water level in an aquifer is predicted to drop by more than the trigger threshold (5 m for rock aquifers) within about 3 years. Bores drawing from that aquifer inside the area are immediately affected bores.'],
  LAA: ['Long-term affected area', 'The area where the water level in an aquifer is predicted to drop by more than the trigger threshold at any time in the modelled period. Bores inside it are long-term affected bores.'],
  drawdown: ['Drawdown (drop in water level)', 'How far the water level in a bore is predicted to fall because of coal seam gas water extraction, measured in metres from what it would otherwise be.'],
  trigger: ['Trigger threshold', 'The drop in water level that triggers make good obligations: 5 metres for consolidated (rock) aquifers and 2 metres for some unconsolidated aquifers. This tool shows the 5 m line only.'],
  P50: ['P5, P50 and P95', 'OGIA runs its groundwater model many times with different plausible inputs. P50 is the middle (most likely) result, P95 is a larger drop that only 5 percent of runs exceed, and P5 is a smaller drop that 95 percent of runs exceed. Together they show how uncertain the prediction is.'],
  'make good': ['Make good agreement', "An agreement between a bore owner and the responsible gas tenure holder to restore the bore's water supply, for example by deepening the bore, drilling a new one or supplying water another way."],
  baseline: ['Baseline assessment', "An assessment of a bore's condition and yield carried out before impacts occur, so that later changes can be measured."],
  'bore assessment': ['Bore assessment', "An assessment carried out by the tenure holder of whether a bore's capacity to supply water has been, or is likely to be, impaired by CSG extraction."],
  formation: ['Dominant source formation', "The geological formation (aquifer) that OGIA assesses as supplying most of the bore's water, based on the bore's depth, screens and OGIA's geological model."],
  confidence: ['Aquifer confidence', 'How confident OGIA is about which aquifer the bore draws from. Low confidence means construction details were incomplete and the aquifer was inferred from nearby bores.'],
  CMA: ['Surat Cumulative Management Area', 'The region of southern Queensland where OGIA manages the cumulative groundwater impacts of coal seam gas and mining operations.'],
}
const ICONS = {
  red: '<svg viewBox="0 0 24 24"><path d="M12 3 2 21h20L12 3z"/><path d="M12 10v5M12 18h.01"/></svg>',
  amber: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  blue: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  grey: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>',
  green: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
  tick: '<svg viewBox="0 0 24 24"><path d="m5 12 4 4 10-10"/></svg>',
}
/** The owner's fmtM: 0 "none predicted", under 1 "less than 1 m", else one decimal. */
export const fmtM = (v) => { v = Math.abs(+v || 0); if (v === 0) return 'none predicted'; if (v < 1) return 'less than 1 m'; return v.toFixed(1) + ' m' }
/** A glossary term: a dotted underline button that opens the popover. */
export const term = (key, text) => GLOSSARY[key] ? `<button type="button" class="term" data-term="${esc(key)}">${esc(text)}</button>` : esc(text)
const isAbandoned = (a) => /^(Abandoned and destroyed|Abandoned but usable|Could not be found)$/i.test(a.Bore_status || '')
const isMismatch = (a) => a.UWIR_2021_category === 'Not predicted to be impacted' && !!a.UWIR25_cat && a.UWIR25_cat !== 'Not listed'
/** The verdict tones as dot colours (the .bc-verdict palette). */
const TONE_COLOR = { red: '#ff6b6b', amber: '#ffab40', blue: '#4cc9f0', grey: '#9aa5b5', green: '#74c69d' }
/** The owner's verdictOf from the UWIR 2025 fields. */
export function verdictOf(a) {
  const st = a.UWIR25_impact_status, meta = st && TEXT.status[st]
  if (meta) return { tone: meta.tone, badge: meta.badge, sentence: meta.sentence, status: st }
  const cat = a.UWIR25_cat
  if (st) return { tone: 'grey', badge: `OGIA classification: ${st}`, sentence: `OGIA's UWIR 2025 impact status for this bore is "${st}".`, status: st }
  if (cat && cat !== 'Not listed') return { tone: 'amber', badge: `Listed: ${cat}`, sentence: TEXT.listed[cat] || '', status: null }
  return { tone: 'green', badge: TEXT.status['No impact predicted'].badge, sentence: TEXT.status['No impact predicted'].sentence, status: null }
}
/** The owner's caveats(): [{ kind: 'warn' | 'info', text, detail }]. */
export function caveats(a) {
  const out = []
  const conf = a.Aquifer_confidence
  if (conf === 'Low') out.push({ kind: 'warn', text: 'Low confidence in the source aquifer', detail: a.Aquifer_comment })
  else if (conf === 'Medium') out.push({ kind: 'info', text: 'Medium confidence in the source aquifer', detail: a.Aquifer_comment })
  if (isAbandoned(a)) out.push({ kind: 'warn', text: `Bore status: ${a.Bore_status}` })
  else if (a.Bore_status === 'PR') out.push({ kind: 'info', text: 'Proposed bore (not yet drilled)' })
  else if (a.Bore_status === 'LR') out.push({ kind: 'info', text: 'Status code LR' })
  if (a.Secondary_Formations) out.push({ kind: 'info', text: 'Water may also come from: ' + a.Secondary_Formations.split(',').map(s => s.trim()).filter(Boolean).join(', ') })
  if (a.UWIR25_impact_status === 'Bore under review') out.push({ kind: 'warn', text: 'Assessment under review: figures are provisional' })
  if (isMismatch(a)) out.push({ kind: 'info', text: 'Classification updated in UWIR 2025; the map symbol shows the earlier category' })
  if (/Previous UWIR/i.test(a.UWIR25_cat || '') && a.UWIR25_impact_status === 'No impact predicted') out.push({ kind: 'info', text: 'Carried forward from an earlier UWIR although the current model predicts no impact' })
  return out
}

export class BoreCard {
  /** @param app the App: data, overlays, borePanel, boreSeries, boreSearch, cameraClear, _syncUrl */
  constructor({ app }) {
    this.app = app
    this.i = -1; this.a = null; this.series = null; this.ms = null
    this.chart = { open: false, range: '2100', table: false, cmp: [], theme: 'dark' }
    this._cmpSeries = new Map()
    this._onResize = () => { clearTimeout(this._rt); this._rt = setTimeout(() => { if (this.chart.open && this.isOpen()) this._renderPlot() }, 150) }
    addEventListener('resize', this._onResize)
    addEventListener('afterprint', () => { if (this.chart.theme === 'light') { this.chart.theme = 'dark'; if (this.isOpen()) this._renderPlot() } })
    // glossary terms anywhere in the document (the card, the help dialog)
    document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.term[data-term]'); if (b) { e.preventDefault(); this.openTerm(b) } })
  }
  get D() { return this.app.data }
  get bp() { return this.app.borePanel }
  isOpen() { return !!this.bp && !this.bp.root.hidden && this.bp.root.classList.contains('register') && this.i >= 0 }
  /** True when opening bore i will show its chart (a prediction timeseries exists): the flight keeps room for the wider card. */
  willOpenChart(i) { const P = this.D && this.D.points.reg; return !!(P && this.app.boreSeries && i >= 0 && this.app.boreSeries.index.has(P.rn[i])) }

  /** The register row as the owner's attribute names (decoded from the pack), so the ported rules read as written. */
  attrs(i) {
    const D = this.D, P = D.points.reg, L = D.lookups
    const txt = (list, idx, none = 'None') => { const v = list && list[idx]; return v && v !== none && v !== 'null' ? v : null }
    return {
      RN: P.rn[i], x: P.x[i], y: P.y[i],
      Dominant_Formation: txt(L.regFormations, P.form[i]),
      UWIR25_impact_status: txt(L.impact, P.impact[i]), UWIR25_cat: txt(L.cat, P.cat[i]), UWIR_2021_category: txt(L.u21, P.u21[i]),
      IAA: P.iaa[i] / 100, LAA: P.laa[i] / 100, IAA_trigger_date: P.iaaDate ? P.iaaDate[i] : 0, LAA_max_date: P.laaDate ? P.laaDate[i] : 0,
      Bore_purpose: txt(L.purpose, P.purpose[i]), Bore_status: txt(L.boreStatus, P.status[i]), Drilled_year: P.drilled[i] || 0,
      Aquifer_confidence: txt(L.confidence, P.conf[i]), Aquifer_comment: P.comment ? txt(L.aquiferComments, P.comment[i], '') : null,
      Secondary_Formations: P.secondary ? txt(L.secondaryFormations, P.secondary[i], '') : null,
      Annual_review_2024_status: P.review ? txt(L.reviewComments, P.review[i], '') : null,
      Baseline_assessment_submitted: P.baseline ? P.baseline[i] === 1 : false, Bore_assessment_submitted: P.boreAssess ? P.boreAssess[i] === 1 : false,
      MGA_status: txt(L.mga, P.mga[i]), RULE_: P.rule ? txt(L.rules, P.rule[i]) : null,
    }
  }

  // ---------------------------------------------------------------- the card
  show(i) {
    const D = this.D, P = D.points.reg; if (!D || !(i >= 0 && i < P.rn.length)) return
    const bp = this.bp, a = this.attrs(i), v = verdictOf(a)
    this.i = i; this.a = a
    this.series = this.app.boreSeries ? this.app.boreSeries.series(a.RN) : null
    this.ms = this.series ? milestones(this.series, TRIGGER_M) : null
    const u21 = (P.u21 || P.cat)[i]
    // the line under the number carries the verdict (keyed by the UWIR 2025 impact status, as the heading is), then the listing as context
    const v0 = verdictOf(a), shortText = v0.status === 'No impact predicted' ? 'No impact predicted' : shortBadge(a.UWIR25_impact_status, a.UWIR25_cat).text
    const body = bp.open({ title: String(a.RN), colour: TONE_COLOR[v0.tone] || CAT_COLORS[u21] || '#7b8794', sub: `${shortText} · listed as ${CAT_LABELS[a.UWIR25_cat] || a.UWIR25_cat || 'not recorded'}`, cls: 'register' })
    bp.title.insertAdjacentHTML('afterbegin', '<small class="bc-eyebrow">Registration number</small>')
    const iaa = a.IAA, laa = a.LAA
    const layer = bp._layerText(P, i)
    const h = []
    // source aquifer and tenure
    h.push(`<p class="bc-from">Water comes from: ${a.Dominant_Formation ? term('formation', a.Dominant_Formation) : 'formation not recorded'}${layer ? `<br><small>in the model: ${esc(layer)}</small>` : ''}</p>`)
    h.push(`<p class="bc-tenure">Responsible tenure holder: <span data-tenure>checking…</span></p>`)
    // verdict
    const carried = /Previous UWIR/i.test(a.UWIR25_cat || '')
    h.push(`<div class="bc-verdict ${v.tone}" data-tone="${v.tone}">${ICONS[v.tone]}<div><b>${esc(v.badge)}</b><span class="sub">Listed as: ${a.UWIR25_cat ? this._catTerm(a.UWIR25_cat) : 'not recorded'}${carried ? ' (carried forward from an earlier report)' : ''}${a.UWIR25_cat && TEXT.listed[a.UWIR25_cat] ? ' · ' + esc(TEXT.listed[a.UWIR25_cat]) : ''}</span></div></div>`)
    // caveats, then the slot the "Hidden by the current map filter" chip goes into
    const cav = caveats(a)
    if (cav.length) h.push(`<div class="bc-caveats">${cav.map(c => c.detail ? `<details class="bc-caveat ${c.kind}"><summary>${esc(c.text)}</summary><p>${esc(c.detail)}</p></details>` : `<span class="bc-caveat ${c.kind}">${esc(c.text)}</span>`).join('')}</div>`)
    h.push('<div class="bp-flagslot"></div>')
    // tiles
    const showIaa = !(iaa === 0 && !a.IAA_trigger_date), showLaa = !(laa === 0 && !a.LAA_max_date)
    const tile = (k, val, small, c) => `<div class="bc-tile"><div class="k">${k}</div><div class="v${small ? ' small' : ''}">${val}</div><div class="c">${c}</div></div>`
    let tiles = ''
    if (showIaa) tiles += tile('Predicted drop within 3 years', iaa >= 1 ? 'up to ' + fmtM(iaa) : fmtM(iaa), iaa < 1, esc(fmtTrigger(a.IAA_trigger_date)))
    if (showLaa) tiles += tile('Largest predicted drop, long term', laa >= 1 ? 'up to ' + fmtM(laa) : fmtM(laa), laa < 1, esc(fmtMaxDate(a.LAA_max_date, laa)))
    if (!showIaa && !showLaa) tiles += `<div class="bc-tile wide"><div class="k">Predicted drop</div><div class="v small">No drop of 5 m or more predicted</div><div class="c">at any time in the modelled period</div></div>`
    h.push(`<div class="bc-tiles">${tiles}</div>`)
    h.push(`<p class="bc-foot">The make good ${term('trigger', 'trigger')} is 5 m for consolidated (rock) aquifers; some unconsolidated aquifers have a 2 m trigger not shown here.</p>`)
    // what this means
    const sentences = [v.sentence]
    if (v.status === 'No impact predicted' && laa > 0) sentences[0] = `A small long-term drop of ${fmtM(laa)} is predicted, below the 5 m trigger.`
    if (laa >= 5) sentences.push(`The largest predicted drop is ${fmtM(laa)}, ${fmtMaxDate(a.LAA_max_date, laa)}.`)
    if (isAbandoned(a)) sentences.push(`OGIA records this bore as "${a.Bore_status}".`)
    if (a.Aquifer_confidence && a.Aquifer_confidence !== 'High') sentences.push(`OGIA has ${a.Aquifer_confidence.toLowerCase()} confidence in which aquifer this bore draws from, so the prediction could change.`)
    if (isMismatch(a)) sentences.push(`This bore was not listed in the earlier assessment; it is newly classified as "${a.UWIR25_cat}" in UWIR 2025.`)
    h.push(`<h4>What this means</h4><div class="bc-prose" data-meaning><p>${esc(sentences.filter(Boolean).join(' '))}</p><p class="muted">${esc(TEXT.disclaimer)} ${esc(TEXT.contact)}</p></div>`)
    if (a.Annual_review_2024_status) h.push(`<blockquote class="bc-quote"><span class="k">OGIA comment (2024 annual review)</span>${esc(a.Annual_review_2024_status)}</blockquote>`)
    // chart row and the chart section
    h.push(`<div class="bc-chartrow" data-chartrow><span class="t">${TEXT.chart.checking}</span></div>`)
    h.push('<section class="dd" data-dd hidden></section>')
    // next steps
    let steps
    if (!a.UWIR25_cat || a.UWIR25_cat === 'Not listed') steps = `<li class="step"><span class="dot"></span><div><div class="t">${esc(TEXT.steps.none)}</div><div class="s">${esc(TEXT.steps.noneSub)}</div></div></li>`
    else {
      const mk = (done, title, status, expl) => `<li class="step${done ? ' done' : ''}"><span class="dot">${done ? ICONS.tick : ''}</span><div><div class="t">${title}: <span>${esc(status)}</span></div><div class="s">${esc(expl)}</div></div></li>`
      steps = mk(true, `Listed in a ${term('UWIR', 'UWIR')}`, a.UWIR25_cat, TEXT.steps.listed)
        + mk(a.Baseline_assessment_submitted, term('baseline', 'Baseline assessment'), a.Baseline_assessment_submitted ? 'Submitted' : 'Not yet recorded', TEXT.steps.baseline)
        + mk(a.Bore_assessment_submitted, term('bore assessment', 'Bore assessment'), a.Bore_assessment_submitted ? 'Submitted' : 'Not yet recorded', TEXT.steps.assessment)
        + mk(/Finalised/i.test(a.MGA_status || ''), term('make good', 'Make good agreement'), a.MGA_status || 'Not yet recorded', TEXT.steps.mga)
    }
    h.push(`<h4>Your next steps</h4><ol class="bc-steps" data-steps>${steps}</ol><p class="bc-foot">${esc(TEXT.steps.foot)}</p>`)
    // bore details (collapsed), then our own drawn depth line
    const pills = a.Secondary_Formations ? a.Secondary_Formations.split(',').map(s => s.trim()).filter(Boolean).map(s => `<span class="pill">${esc(s)}</span>`).join('') : 'None recorded'
    const confRow = `<span class="pill">${esc(a.Aquifer_confidence || 'Not recorded')}</span>${a.Aquifer_comment ? `<details class="bc-sub"><summary>What this means</summary><p>${esc(a.Aquifer_comment)}</p></details>` : ''}`
    const mapCat = `<i class="swatch" style="background:${CAT_COLORS[u21] || '#7b8794'}"></i>${esc(a.UWIR_2021_category || 'Not recorded')}${isMismatch(a) ? '<span class="muted"> (differs from the UWIR 2025 listing above)</span>' : ''}`
    const kv = [['Bore purpose', esc(a.Bore_purpose || 'Not recorded')], ['Bore status', esc(a.Bore_status || 'Not recorded')], ['Drilled', a.Drilled_year ? String(a.Drilled_year) : 'Not recorded'], [term('confidence', 'Aquifer confidence'), confRow], ['Also draws from', pills], ['Map category', mapCat], ['UWIR 2025 impact status', esc(a.UWIR25_impact_status || 'Not recorded')]]
    h.push(`<details class="bc-details" data-details><summary>Bore details</summary><div class="bc-kv">${kv.map(([k, val]) => `<div class="k">${k}</div><div class="v">${val}</div>`).join('')}</div></details>`)
    h.push(`<p class="bc-foot bc-drawn"><b>Drawn to:</b> ${esc(bp._depthNote('reg', i, a.Dominant_Formation || 'source aquifer', layer))}</p>`)
    // actions
    const act = [`<a class="chip" href="${QLD_BORE(a.RN)}" target="_blank" rel="noopener">Bore report (PDF)</a>`, '<button type="button" class="chip" data-act="nearby">Nearby bores</button>', '<button type="button" class="chip" data-act="link">Copy link</button>']
    if (navigator.share) act.push('<button type="button" class="chip" data-act="share">Share</button>')
    act.push('<button type="button" class="chip" data-act="summary">Copy summary</button>', '<button type="button" class="chip" data-act="print">Print</button>', '<button type="button" class="chip" data-act="clear">Clear</button>')
    h.push(`<div class="row gap wrap bp-links bc-actions">${act.join('')}</div>`)
    h.push('<p class="bc-printfoot" data-printfoot></p>')
    body.innerHTML = h.join('')
    this._tenure(body.querySelector('[data-tenure]'), a)
    body.querySelector('.bc-actions').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) this.action(b.dataset.act) })
    this._chartRow()
    // the owner's chart=0 link opens the card quietly, chart closed (E4-F2); the flag is spent on this card
    const quiet = this._chartClosed; this._chartClosed = false; this._quiet = quiet
    if (this.series) { if (!quiet) this.openChart(false) }
    else if (!this.app.boreSeries) this._waitSeries()
    this.app._syncUrlSoon && this.app._syncUrlSoon()
  }
  /** "IAA (UWIR 2025)" with its leading IAA or LAA as a glossary term. */
  _catTerm(cat) { const m = /^(IAA|LAA)\b(.*)$/.exec(cat); return m ? term(m[1], m[1]) + esc(m[2]) : esc(cat) }
  /** Responsible tenure holder from our tenure polygons (point in polygon), with the owner's holder names. */
  _tenure(span, a) {
    if (!span) return
    const ov = this.app.overlays, D = this.D
    try {
      const hit = ov ? ov.polygonAt(a.x, a.y, { visibleOnly: false, kinds: ['tenures'] }) : null
      const t = hit ? D.tenures[hit.index] : null
      span.textContent = t ? `${HOLDER_NAMES[t.holder] || t.holder} (${t.tenure})` : 'outside the mapped CSG tenure'
    } catch (e) { span.textContent = 'not available' }
  }
  /** The timeseries arrives a little after the register: poll until it does, then fill the chart row. */
  _waitSeries() {
    const i = this.i, t0 = Date.now()
    clearInterval(this._wait)
    this._wait = setInterval(() => {
      if (this.i !== i || !this.isOpen()) { clearInterval(this._wait); return }
      if (this.app.boreSeries) {
        clearInterval(this._wait)
        this.series = this.app.boreSeries.series(this.a.RN); this.ms = this.series ? milestones(this.series, TRIGGER_M) : null
        this._chartRow(); if (this.series && !this._quiet) this.openChart(false)
        this._quiet = false
      } else if (Date.now() - t0 > 60000) { clearInterval(this._wait); this._chartRow(true) }
    }, 300)
  }
  _chartRow(failed = false) {
    const row = this.bp.body.querySelector('[data-chartrow]'); if (!row) return
    if (!this.app.boreSeries && !failed) { row.innerHTML = `<span class="t">${TEXT.chart.checking}</span>`; return }
    if (!this.series) { row.innerHTML = `<span class="t">${esc(TEXT.chart.none)}</span>`; row.dataset.empty = '1'; return }
    row.innerHTML = `<span class="t">${esc(chartSentence(this.ms, this.a.UWIR25_cat))}</span><button type="button" class="chip primary xs" data-openchart>${this.chart.open ? 'Chart open below' : 'Open chart'}</button>`
    row.querySelector('[data-openchart]').addEventListener('click', () => { this.openChart(true); this.bp.body.querySelector('[data-dd]').scrollIntoView({ behavior: 'smooth', block: 'start' }) })
  }

  // ---------------------------------------------------------------- the chart section
  openChart(scroll = false) {
    const sec = this.bp.body.querySelector('[data-dd]'); if (!sec || !this.series) return
    this.chart.open = true
    this.bp.root.classList.add('chart-open')
    this._renderSection(sec)
    this._chartRow()
    if (scroll) sec.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  closeChart() {
    const sec = this.bp.body.querySelector('[data-dd]')
    this.chart.open = false; this.bp.root.classList.remove('chart-open')
    if (sec) { sec.hidden = true; sec.innerHTML = '' }
    this._chartRow()
  }
  _renderSection(sec) {
    const a = this.a, rn = a.RN
    sec.hidden = false
    sec.innerHTML = `<div class="dd-head"><h4>Predicted drop in water level · RN ${rn}</h4><button type="button" class="icon-btn small dd-close" aria-label="Close the chart">✕</button></div>
      <div class="dd-legend"><span><i class="band"></i>Range of model runs (P5 to P95)</span><span><i class="p50"></i>${term('P50', 'Most likely (P50)')}</span><span><i class="trig"></i>5 m make good trigger</span></div>
      <div class="dd-tools"><div class="seg sm dd-range" role="group" aria-label="Time range">${[['25', 'Next 25 years'], ['2100', 'To 2100'], ['full', 'Full horizon']].map(([r, l]) => `<button type="button" data-range="${r}" class="${this.chart.range === r ? 'active' : ''}" aria-pressed="${this.chart.range === r}">${l}</button>`).join('')}</div>
      <div class="dd-btns"><button type="button" class="chip xs${this.chart.table ? ' active' : ''}" data-dd-table aria-pressed="${this.chart.table}">Table</button><button type="button" class="chip xs" data-dd-csv>CSV</button><button type="button" class="chip xs" data-dd-png>PNG</button></div></div>
      <div class="dd-plot" data-plot></div>
      <div class="dd-tiles" data-tiles></div>
      <details class="dd-keydates"><summary>Key dates table</summary><div data-keydates></div></details>
      <details class="dd-adv" data-adv${this.chart.cmp.length ? ' open' : ''}><summary>Advanced</summary><div class="dd-cmp"><p class="hint">Compare the most likely path (P50) of up to 3 other bores on this chart.</p><form class="row gap dd-cmpform" data-cmpform><input type="text" inputmode="numeric" placeholder="Add a bore by RN" aria-label="Registration number to compare"><button type="submit" class="chip xs">Add</button></form><div class="dd-tray" data-tray></div></div></details>
      <p class="hint dd-caption">${esc(TEXT.caption)}</p>`
    sec.querySelector('.dd-close').addEventListener('click', () => this.closeChart())
    sec.querySelectorAll('[data-range]').forEach(b => b.addEventListener('click', () => this.setRange(b.dataset.range)))
    sec.querySelector('[data-dd-table]').addEventListener('click', () => this.toggleTable())
    sec.querySelector('[data-dd-csv]').addEventListener('click', () => this.downloadCsv())
    sec.querySelector('[data-dd-png]').addEventListener('click', () => this.downloadPng())
    sec.querySelector('[data-cmpform]').addEventListener('submit', (e) => { e.preventDefault(); const inp = e.target.querySelector('input'); this.addCompare(inp.value); inp.value = '' })
    this._renderTiles(); this._renderTray()
    requestAnimationFrame(() => this._renderPlot())
  }
  _plotWidth() { const r = this.bp.body.getBoundingClientRect(); return Math.max(300, Math.min(600, Math.floor(r.width) - 36)) }
  _renderPlot() {
    const host = this.bp.body.querySelector('[data-plot]'); if (!host || !this.series) return
    host.innerHTML = ''
    if (this.chart.table) { host.appendChild(this._table()); return }
    const w = this._plotWidth(), compare = this.chart.cmp.map((rn, k) => ({ rn, series: this._cmpSeries.get(rn), color: COMPARE_COLORS[k % 3] }))
    host.appendChild(drawdownChart({ series: this.series, ms: this.ms, range: this.chart.range, compare, width: w, height: Math.round(Math.min(280, Math.max(200, w * 0.44))), theme: this.chart.theme }))
  }
  _renderTiles() {
    const t = this.bp.body.querySelector('[data-tiles]'), kd = this.bp.body.querySelector('[data-keydates]'); if (!t || !this.ms) return
    const ms = this.ms
    const tile = (k, v, c) => `<div class="bc-tile dd-tile"><div class="k">${k}</div><div class="v small">${esc(v)}</div>${c ? `<div class="c">${esc(c)}</div>` : ''}</div>`
    t.innerHTML = tile('Crosses 5 m trigger (P50)', ms.cross.p50 ? ms.cross.p50.text : 'not within the modelled period', ms.cross.p95 ? `Larger-drop runs: ${ms.cross.p95.text}` + (ms.cross.p5 ? `; smaller-drop runs: ${ms.cross.p5.text}` : '') : null)
      + tile('Largest drop (P50)', ms.peak && ms.peak.value > 0 ? `${ms.peak.value} m` : 'none', ms.peak && ms.peak.value > 0 ? ms.peak.text + (ms.peak.p95 != null ? ` (range ${ms.peak.p5} to ${ms.peak.p95} m)` : '') : null)
      + tile('Back below 5 m (P50)', ms.recover ? ms.recover.text : 'not applicable', ms.recover && !ms.recover.date ? 'still above the trigger at the end of the model run' : null)
    const row = (label, p) => `<tr><td>${label}</td><td>${p ? p.p5 : 'n/a'}</td><td>${p ? p.p50 : 'n/a'}</td><td>${p ? p.p95 : 'n/a'}</td></tr>`
    kd.innerHTML = `<table class="dd-table"><thead><tr><th>At</th><th>P5</th><th>P50</th><th>P95</th></tr></thead><tbody>${row('Today', ms.today)}${[2030, 2040, 2050, 2075, 2100].map(y => row(String(y), ms.at[y])).join('')}</tbody></table>`
  }
  _table() {
    const wrap = document.createElement('div'); wrap.className = 'dd-tablewrap'
    const rows = yearRows(this.series, this.chart.range === 'full' ? 2999 : 2100)
    wrap.innerHTML = `<table class="dd-table dd-years"><caption>Predicted drop in metres, one row per year (last model step in that year)</caption><thead><tr><th>Year</th><th>P5</th><th>P50</th><th>P95</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.year}</td><td>${r.p5}</td><td>${r.p50}</td><td>${r.p95}</td></tr>`).join('')}</tbody></table>`
    return wrap
  }
  setRange(r) {
    if (!['25', '2100', 'full'].includes(r)) return
    this.chart.range = r
    this.bp.body.querySelectorAll('[data-range]').forEach(b => { const on = b.dataset.range === r; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)) })
    this._renderPlot()
  }
  toggleTable(on = !this.chart.table) {
    this.chart.table = on
    const b = this.bp.body.querySelector('[data-dd-table]'); if (b) { b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)) }
    this._renderPlot()
  }
  downloadCsv() { if (this.series) downloadText(`RN_${this.a.RN}_drawdown.csv`, csvText(this.series, this.a.RN, this.a.UWIR25_cat, DATA_VINTAGE), 'text/csv') }
  async downloadPng() {
    const svg = this.bp.body.querySelector('[data-plot] svg'); if (!svg) { toast('Open the chart view first (Table is showing).'); return }
    try { downloadBlob(`RN_${this.a.RN}_drawdown.png`, await svgToPng(svg)) } catch (e) { toast('The chart image could not be created.') }
  }
  /** Compare: the P50 of up to 3 other bores (the owner's staff feature, here under Advanced). */
  addCompare(rnText) {
    const rn = Number(String(rnText || '').replace(/^rn\s*/i, '').replace(/[\s,]/g, '')); if (!rn) return false
    if (this.a && rn === this.a.RN) { toast('That is the bore on the chart already.'); return false }
    if (this.chart.cmp.includes(rn)) { toast(`RN ${rn} is already in the comparison.`); return false }
    if (this.chart.cmp.length >= 3) { toast('Compare up to 3 bores. Remove one first.'); return false }
    const s = this.app.boreSeries ? this.app.boreSeries.series(rn) : null
    if (!s) { toast(`RN ${rn} has no prediction timeseries to compare.`); return false }
    this.chart.cmp.push(rn); this._cmpSeries.set(rn, s)
    const adv = this.bp.body.querySelector('[data-adv]'); if (adv) adv.open = true
    this._renderTray(); this._renderPlot(); this.app._syncUrlSoon && this.app._syncUrlSoon()
    return true
  }
  removeCompare(rn) { this.chart.cmp = this.chart.cmp.filter(x => x !== rn); this._cmpSeries.delete(rn); this._renderTray(); this._renderPlot(); this.app._syncUrlSoon && this.app._syncUrlSoon() }
  _renderTray() {
    const tr = this.bp.body.querySelector('[data-tray]'); if (!tr) return
    tr.hidden = !this.chart.cmp.length
    tr.innerHTML = this.chart.cmp.length ? `<span>Comparing P50 of: </span>${this.chart.cmp.map((rn, k) => `<span class="chip xs dd-cmpchip" style="border-color:${COMPARE_COLORS[k % 3]}">RN ${rn}<button type="button" class="x" aria-label="Remove RN ${rn}" data-rm="${rn}">×</button></span>`).join('')}` : ''
    tr.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => this.removeCompare(Number(b.dataset.rm))))
  }

  // ---------------------------------------------------------------- actions, summary, print, glossary
  action(name) {
    const app = this.app, a = this.a; if (!a) return
    if (name === 'nearby') { if (app.boreSearch) app.boreSearch.nearbyAt(this.i) }
    else if (name === 'link') { app._syncUrl && app._syncUrl(); copyText(location.href, 'Link copied') }
    else if (name === 'share') { app._syncUrl && app._syncUrl(); navigator.share({ title: `Surat Underground: bore RN ${a.RN}`, url: location.href }).catch(() => {}) }
    else if (name === 'summary') copyText(this.summaryText(), 'Summary copied')
    else if (name === 'print') this.print()
    else if (name === 'clear') { this.bp.hide(); app._rnSel = null; app._syncUrlSoon && app._syncUrlSoon() }
  }
  /** The owner's summaryText: one fact per line, for the clipboard. */
  summaryText() {
    const a = this.a, v = verdictOf(a)
    this.app._syncUrl && this.app._syncUrl()
    return [
      `RN ${a.RN}: ${v.badge}.`, `Listed as: ${a.UWIR25_cat || 'not recorded'}.`,
      `Predicted drop within 3 years: ${fmtM(a.IAA)} (${fmtTrigger(a.IAA_trigger_date)}).`,
      `Largest long-term drop: ${fmtM(a.LAA)} (${fmtMaxDate(a.LAA_max_date, a.LAA)}).`,
      this.ms ? chartSentence(this.ms, a.UWIR25_cat) : null,
      `Make good agreement: ${a.MGA_status || 'Not yet recorded'}.`, `Bore status: ${a.Bore_status || 'not recorded'}.`,
      `OGIA comment: ${a.Annual_review_2024_status || 'none'}.`, TEXT.disclaimer, `Link: ${location.href}`, `Data: ${DATA_VINTAGE}, viewed ${fmtDate(Date.now())}.`,
    ].filter(Boolean).join('\n')
  }
  /** Lay the card out for paper: the footer line, the chart in its light palette; the afterprint handler restores the screen. */
  printPrepare() {
    this.app._syncUrl && this.app._syncUrl()
    const f = this.bp.body.querySelector('[data-printfoot]'); if (f) f.textContent = `Generated ${fmtDate(Date.now())} from OGIA UWIR 2025 data (${DATA_VINTAGE}). ${TEXT.disclaimer} ${location.href}`
    // paper shows the details and the key dates in full (a closed <details> cannot be opened by the print stylesheet)
    this._printDetails = [...this.bp.body.querySelectorAll('details.bc-details, details.dd-keydates')].map(d => [d, d.open])
    for (const [d] of this._printDetails) d.open = true
    if (this.chart.open) { this.chart.theme = 'light'; this._renderPlot() }
  }
  printRestore() {
    for (const [d, was] of this._printDetails || []) if (d.isConnected) d.open = was
    this._printDetails = null
    if (this.chart.theme !== 'dark') { this.chart.theme = 'dark'; if (this.chart.open && this.isOpen()) this._renderPlot() }
  }
  print() { this.printPrepare(); setTimeout(() => { try { window.print() } finally { setTimeout(() => this.printRestore(), 500) } }, 50) }
  /** A glossary popover (280 px) under a term button. */
  openTerm(btn) {
    const g = GLOSSARY[btn.dataset.term]; if (!g) return
    popover(btn, `<p>${esc(g[1])}</p>`, { title: g[0] })
  }
  /** The glossary list for the help dialog. */
  glossaryHtml() { return `<dl class="bc-glossary">${Object.values(GLOSSARY).map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join('')}</dl>` }
  helpStepsHtml() { return `<ol class="bc-helpsteps">${TEXT.help.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` }
  helpAboutHtml() { return `<p>${esc(TEXT.help.about)}</p>` }
  /** URL: cmp=a,b while the chart compares other bores; chart=0 while a bore with a timeseries has its chart closed (the owner's Url.build). */
  stateForUrl(q) {
    if (!this.isOpen()) return
    if (this.chart.cmp.length) q.set('cmp', this.chart.cmp.join(','))
    if (this.series && !this.chart.open) q.set('chart', '0')
  }
  applyUrl(q) {
    if (q.get('chart') === '0') this._chartClosed = true
    const v = q.get('cmp'); if (!v) return
    this._pendingCmp = v.split(',').map(Number).filter(Boolean).slice(0, 3)
  }
  /** Esc unwinds one layer: an open chart closes first and the card stays; false when there is nothing to unwind here. */
  escape() { if (this.isOpen() && this.chart.open) { this.closeChart(); return true } return false }
  /** After the bore of a link opens: add the compared bores the link carried (the series load a little after the register). */
  resumeUrl() {
    const list = this._pendingCmp; if (!list || !list.length) return
    if (!this.app.boreSeries || !this.isOpen()) { setTimeout(() => this.resumeUrl(), 400); return }
    this._pendingCmp = null
    if (!this.chart.open) this.openChart(false)
    for (const rn of list) this.addCompare(rn)
  }
  reset() { this.chart.cmp = []; this._cmpSeries.clear(); this.chart.table = false; this.chart.theme = 'dark' }
}
