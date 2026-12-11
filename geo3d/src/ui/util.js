// Small shared helpers for the Explore UI: the Australian number format every readout uses, a toast, a text download,
// copy to the clipboard with a toast, and a dismissable popover anchored to a control (glossary terms, small explainers).

/** en-AU number with a fixed number of decimals; `empty` for anything that is not a finite number. */
export function fmtAU(n, decimals = 0, empty = 'n/a') {
  return Number.isFinite(n) ? n.toLocaleString('en-AU', { maximumFractionDigits: decimals, minimumFractionDigits: decimals }) : empty
}

let toastEl = null, toastTimer = 0
/** One status line at the top of the screen, replaced by the next message. */
export function toast(msg, ms = 3200) {
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl) }
  toastEl.textContent = msg; toastEl.classList.add('show')
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms)
}

/** Save text as a file through a temporary link (CSV, JSON, plain text). */
export function downloadText(name, text, mime = 'text/plain') {
  downloadBlob(name, new Blob([text], { type: `${mime};charset=utf-8` }))
}
/** Save a Blob (a PNG, a CSV built elsewhere) through a temporary link. */
export function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = name; a.rel = 'noopener'
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Copy text to the clipboard and say so; falls back to a hidden text area where the clipboard API is unavailable. */
export async function copyText(text, done = 'Copied') {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text)
    else {
      const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand && document.execCommand('copy'); ta.remove()
      if (!ok) throw new Error('copy command failed')
    }
    toast(done); return true
  } catch (e) { toast('Copy failed. Select the text and copy it by hand.'); return false }
}

let openPopover = null
/**
 * A 280 px card anchored under (or above) an element, closed by its x, a click outside, Esc or opening another one.
 * `html` is trusted markup from the app's own copy. Returns { el, close }.
 */
export function popover(anchorEl, html, { width = 280, title = '' } = {}) {
  if (openPopover) openPopover.close()
  const el = document.createElement('div'); el.className = 'popover'; el.setAttribute('role', 'dialog'); el.style.width = `${width}px`
  el.innerHTML = `<div class="popover-head">${title ? `<b>${title}</b>` : '<span></span>'}<button type="button" class="popover-close" aria-label="Close">✕</button></div><div class="popover-body">${html}</div>`
  document.body.appendChild(el)
  const place = () => {
    const r = anchorEl.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, pad = 8
    let left = Math.min(Math.max(pad, r.left), innerWidth - w - pad)
    let top = r.bottom + 6
    if (top + h > innerHeight - pad) top = Math.max(pad, r.top - h - 6)
    el.style.left = `${left}px`; el.style.top = `${top}px`
  }
  place()
  const onDown = (e) => { if (!el.contains(e.target) && e.target !== anchorEl && !anchorEl.contains(e.target)) close() }
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }
  const close = () => {
    if (!el.isConnected) return
    el.remove(); removeEventListener('pointerdown', onDown, true); removeEventListener('keydown', onKey, true); removeEventListener('resize', place)
    if (openPopover && openPopover.el === el) openPopover = null
  }
  el.querySelector('.popover-close').addEventListener('click', close)
  setTimeout(() => { addEventListener('pointerdown', onDown, true); addEventListener('keydown', onKey, true); addEventListener('resize', place) }, 0)
  openPopover = { el, close }
  return openPopover
}
