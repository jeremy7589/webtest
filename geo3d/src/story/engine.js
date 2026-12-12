// Story engine: one chapter at a time, museum-screen pacing. Each chapter declares the full scene
// state it wants (so nothing leaks between chapters), a camera, optional figures and stats, and an
// optional animation. Supports keyboard, swipe, dots rail, auto-advance (attract) and idle reset.
export class StoryEngine extends EventTarget {
  constructor({ app, root, chapters, autoAdvance = false, kiosk = false }) {
    super()
    this.app = app; this.root = root; this.chapters = chapters
    this.i = -1; this.autoAdvance = autoAdvance; this.kiosk = kiosk
    this.last = 0   // the chapter the story was on when it stopped: Explore returns to it
    this._cancelAnim = null; this._timer = null; this._idleTimer = null
    this.els = {
      card: root.querySelector('.story-card'), kicker: root.querySelector('.story-kicker'), title: root.querySelector('.story-title'), body: root.querySelector('.story-body'),
      figure: root.querySelector('.story-figure'), stats: root.querySelector('.story-stats'), cta: root.querySelector('.story-cta'),
      prev: root.querySelector('.story-prev'), next: root.querySelector('.story-next'), rail: root.querySelector('.story-rail'), progress: root.querySelector('.story-progress'),
      count: root.querySelector('.story-count'), source: root.querySelector('.story-source'), auto: root.querySelector('.story-auto'),
      key: root.querySelector('.story-key'), explore: root.querySelector('.story-explore'),
    }
    this._buildRail()
    this.els.prev.addEventListener('click', () => this.prev())
    this.els.next.addEventListener('click', () => this.next())
    if (this.els.auto) this.els.auto.addEventListener('click', () => this.setAuto(!this.autoAdvance))
    if (this.els.explore) this.els.explore.addEventListener('click', () => this.app.enterExplore())
    this._keys = (e) => {
      if (!this.active || e.target.matches('input, textarea, select')) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); this.next() }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); this.prev() }
      else if (e.key === 'Home') { e.preventDefault(); this.go(0) }
    }
    addEventListener('keydown', this._keys)
    this._swipe()
    const bump = () => this._touch()
    for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, bump, { passive: true })
  }

  get active() { return this.i >= 0 }
  get chapter() { return this.chapters[this.i] }
  /** The current chapter while the story runs, else the one it stopped on (0 before the first run). */
  get lastIndex() { return this.i >= 0 ? this.i : this.last }
  set lastIndex(v) { v = Number(v); if (Number.isFinite(v)) this.last = Math.max(0, Math.min(this.chapters.length - 1, Math.round(v))) }
  /** The chapter Explore came from (or will return to), for the chapter aware profile. */
  get lastChapter() { return this.chapters[this.lastIndex] }

  _buildRail() {
    const rail = this.els.rail; rail.innerHTML = ''
    this.chapters.forEach((c, i) => {
      const b = document.createElement('button'); b.className = 'dot'; b.type = 'button'; b.setAttribute('aria-label', `${i + 1}. ${c.title}`); b.title = c.title
      b.addEventListener('click', () => this.go(i)); rail.appendChild(b)
    })
    this.dots = [...rail.children]
  }

  /** Show the story at chapter i; with no argument, at the chapter it stopped on (the round trip from Explore). */
  start(i) { if (i === undefined || i === null) i = this.last; this.root.hidden = false; this.go(i); this.dispatchEvent(new CustomEvent('start')) }
  stop() { this._clearTimers(); if (this._cancelAnim) { this._cancelAnim(); this._cancelAnim = null } if (this.i >= 0) this.last = this.i; this.i = -1; this.root.hidden = true; this.dispatchEvent(new CustomEvent('stop')) }
  /** The next chapter; after the last one a kiosk starts again and anyone else goes on to Explore (the button says so). */
  next() { if (this.i + 1 < this.chapters.length) this.go(this.i + 1); else if (this.kiosk || this.autoAdvance) this.go(0); else this.app.enterExplore() }
  prev() { if (this.i > 0) this.go(this.i - 1) }

  go(i) {
    i = Math.max(0, Math.min(this.chapters.length - 1, i))
    const prevI = this.i; this.i = i
    const c = this.chapters[i], E = this.els
    this._clearTimers(); if (this._cancelAnim) { this._cancelAnim(); this._cancelAnim = null }
    // card content with a soft swap
    E.card.classList.remove('in'); void E.card.offsetWidth
    E.kicker.textContent = c.kicker || `Chapter ${i}`
    E.title.textContent = c.title
    E.body.innerHTML = c.body
    E.figure.innerHTML = ''; E.stats.innerHTML = ''; E.cta.innerHTML = ''; if (E.key) E.key.innerHTML = ''
    // the key is a list, or a function of the app when its colours come from the data (the water bore aquifers)
    let key = null
    try { key = typeof c.key === 'function' ? c.key(this.app) : c.key } catch (e) { console.error('key failed', c.id, e) }
    if (key && E.key) for (const k of key) { const d = document.createElement('span'); d.className = 'ki'; const sw = document.createElement('i'); sw.className = 'sw' + (k.shape ? ' ' + k.shape : ''); sw.style.background = k.color; sw.style.color = k.color; d.appendChild(sw); d.appendChild(document.createTextNode(k.label)); E.key.appendChild(d) }
    if (c.stats) for (const s of c.stats) { const d = document.createElement('div'); d.className = 'stat'; d.innerHTML = `<b data-value="${s.value}">${typeof s.value === 'number' ? '0' : s.value}</b><span>${s.label}</span>`; E.stats.appendChild(d) }
    if (c.cta) for (const a of c.cta) { const b = document.createElement(a.href ? 'a' : 'button'); b.className = 'chip' + (a.primary ? ' primary' : ''); b.textContent = a.label; if (a.href) { b.href = a.href; b.target = '_blank'; b.rel = 'noopener' } else b.addEventListener('click', () => a.action(this.app, this)); E.cta.appendChild(b) }
    E.count.textContent = i === 0 ? `${this.chapters.length - 1} chapters` : `${i} / ${this.chapters.length - 1}`   // the cover is not a chapter
    E.source.textContent = c.source || ''
    E.prev.disabled = i === 0
    const last = i === this.chapters.length - 1
    E.next.textContent = ''
    if (last) E.next.textContent = this.kiosk ? 'Start again' : 'Explore'
    else { E.next.appendChild(document.createTextNode('Next')); const t = document.createElement('span'); t.className = 'next-title'; t.textContent = ' · ' + this.chapters[i + 1].title; E.next.appendChild(t) }
    E.next.setAttribute('aria-label', last ? E.next.textContent : `Next: ${this.chapters[i + 1].title}`)
    this.dots.forEach((d, j) => { d.classList.toggle('on', j === i); d.classList.toggle('done', j < i) })
    E.card.classList.add('in')
    document.body.dataset.chapter = c.id
    // apply scene state and camera, then figure and animation
    try { this.app.applyChapter(c, { direction: i >= prevI ? 1 : -1 }) } catch (e) { console.error('chapter apply failed', c.id, e) }
    if (c.figure) { try { const f = c.figure(this.app); if (f) E.figure.appendChild(f) } catch (e) { console.error('figure failed', c.id, e) } }
    // count-up stats
    for (const b of E.stats.querySelectorAll('b[data-value]')) { const v = Number(b.dataset.value); if (Number.isFinite(v)) this.app.countUp(b, v, c.statFormat) }
    if (c.animate) { try { this._cancelAnim = c.animate(this.app, this) || null } catch (e) { console.error('animate failed', c.id, e) } }
    this._arm()
    this.dispatchEvent(new CustomEvent('chapter', { detail: { index: i, chapter: c } }))
  }
  /** Build the current chapter's figure if it is still empty (data that arrives after the chapter opened, like the bore series). */
  refreshFigure() {
    const c = this.chapters[this.i], E = this.els
    if (!c || !c.figure || !E.figure || E.figure.childElementCount) return
    try { const f = c.figure(this.app); if (f) E.figure.appendChild(f) } catch (e) { console.error('figure failed', c.id, e) }
  }

  // --- auto-advance / kiosk idle --------------------------------------------
  setAuto(on) { this.autoAdvance = on; if (this.els.auto) { this.els.auto.classList.toggle('active', on); this.els.auto.setAttribute('aria-pressed', on) } this._arm() }
  _arm() {
    this._clearTimers()
    const c = this.chapter; if (!c) return
    if (this.autoAdvance) {
      const dur = (c.duration || 18) * 1000
      this.els.progress.style.transition = 'none'; this.els.progress.style.width = '0%'; void this.els.progress.offsetWidth
      this.els.progress.style.transition = `width ${dur}ms linear`; this.els.progress.style.width = '100%'
      this._timer = setTimeout(() => this.next(), dur)
    } else { this.els.progress.style.transition = 'none'; this.els.progress.style.width = '0%' }
  }
  _clearTimers() { if (this._timer) { clearTimeout(this._timer); this._timer = null } }
  _touch() {
    if (!this.kiosk) return
    if (this._idleTimer) clearTimeout(this._idleTimer)
    // after 3 minutes without input, return to the cover with auto-advance on
    this._idleTimer = setTimeout(() => { if (!this.active) this.app.enterStory(0); this.setAuto(true); this.go(0) }, 180000)
    if (this.autoAdvance && this.active && this.i > 0) { /* a person is here: stop auto play */ this.setAuto(false) }
  }
  _swipe() {
    let x0 = null, y0 = null, t0 = 0
    this.root.addEventListener('touchstart', (e) => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; t0 = performance.now() }, { passive: true })
    this.root.addEventListener('touchend', (e) => {
      if (x0 === null) return; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0
      if (performance.now() - t0 < 600 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx < 0) this.next(); else this.prev() }
      x0 = y0 = null
    }, { passive: true })
  }
}
