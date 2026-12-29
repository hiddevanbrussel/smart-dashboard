'use strict'
// Sage Home – Rolluiken (cover.*). Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Rolluiken (cover.*) ----------
// Stand en beweging komen uitsluitend uit de terugmelding van Home Assistant. Slepen toont het doel;
// bij loslaten gaat één opdracht. Annuleren (pointercancel, sluiten, Escape) stuurt niets.
const COVER_ONLINE = ['open', 'closed', 'opening', 'closing']
const coverGone = c => !S.ha.connected || !COVER_ONLINE.includes(c.state)
const coverMoving = c => !coverGone(c) && (c.state === 'opening' || c.state === 'closing')
function coverText(c) {
  if (!S.ha.connected) return 'Niet verbonden'
  if (!COVER_ONLINE.includes(c.state)) return c.state === 'unavailable' ? 'Niet beschikbaar' : 'Stand onbekend'
  const p = c.position, frac = p === null ? '' : p === 0 ? 'Gesloten' : p === 100 ? 'Open' : p + '% open'
  const motion = { opening: 'Gaat omhoog', closing: 'Gaat omlaag' }[c.state]
  return motion ? motion + (frac ? ' · ' + frac : '') : frac || (c.state === 'closed' ? 'Gesloten' : 'Open')
}
// Icoon: Lucide 'blinds'. Hoe verder dicht, hoe meer lamellen; geheel dicht = het originele icoon.
function coverIcon(c) {
  const n = c.position ?? (c.state === 'closed' ? 0 : c.state === 'open' ? 100 : 60)
  const slats = [['M20 7H8', 1], ['M20 11H8', 2], ['M8 15h12', 3], ['M10 19h10', 4]].filter(([, i]) => i <= Math.round((100 - n) / 25)).map(([d]) => '<path d="' + d + '"/>').join('')
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3h18"/>' + slats + '<path d="M4 3v14"/><circle cx="4" cy="19" r="2"/></svg>'
}
const COVER_SVG = {
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M5 15L12 8L19 15"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M5 9L12 16L19 9"/></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor"/></svg>'
}
// Rechtstreeks (niet via act): Stop mag nooit wachten op een andere opdracht. Fouten als melding.
function sendCover(id, action, value) {
  clearTimeout(ui.coverTimer); ui.coverTimer = null
  const c = (S.ha.covers || []).find(x => x.id === id)
  if (!c || coverGone(c) || !c.can[action]) return
  if (action === 'set' && !(Number.isInteger(value) && value >= 0 && value <= 100)) return
  return call('POST', '/api/cover', { entity_id: id, action, ...(action === 'set' ? { value } : {}) }).catch(e => { if (e.message !== 'Aanmelden vereist') toast(e.message, 'error') })
}
function coverControls(id) {
  const c = (S.ha.covers || []).find(x => x.id === id)
  if (!c) return `<div class="controls" role="dialog" aria-modal="true" aria-label="Rolluik">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail"><h2>Dit rolluik bestaat niet meer</h2></div></div>`
  const gone = coverGone(c), drag = ui.coverDrag?.id === id ? ui.coverDrag.v : null
  const room = c.areaId === '_none' ? 'Overig' : c.area || 'Overig'
  const text = drag !== null ? 'Doel · ' + drag + '% open' : coverText(c)
  const v = drag ?? c.position
  const bar = c.can.set && v !== null
    ? `<div class="rollbar" role="slider" tabindex="0" aria-orientation="vertical" aria-label="${safe(c.name)}, percentage open" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" aria-valuetext="${v}% open" data-cover="${safe(c.id)}" ${gone ? 'aria-disabled="true"' : ''} style="--level:${v}%"><span class="slats"></span><span class="handle"></span></div>`
    : `<div class="coverArt" aria-hidden="true">${coverIcon(c)}</div>`
  const cb = (act2, label, inner, cls = '') => c.can[act2] ? button('coveract:' + c.id + ':' + act2, label, inner, 'cbtn ' + cls, gone || (act2 === 'stop' && !coverMoving(c)) ? 'disabled' : '') : ''
  const btns = cb('open', 'Volledig openen', COVER_SVG.up) + cb('stop', 'Stoppen', COVER_SVG.stop + 'Stop', 'stop') + cb('close', 'Volledig sluiten', COVER_SVG.down)
  return `<div class="controls cover" role="dialog" aria-modal="true" aria-labelledby="fixture" data-moving="${coverMoving(c)}">${button('close', 'Sluiten', '', 'dismiss grab')}
 <div class="detail"><div class="roomName">${safe(room)}</div><h2 id="fixture">${safe(c.name)}</h2><output>${safe(text)}</output>${bar}<div class="coverBtns">${btns}</div></div></div>`
}
function paintCover(el, v) {
  el.style.setProperty('--level', v + '%')
  el.setAttribute('aria-valuenow', v); el.setAttribute('aria-valuetext', v + '% open')
  const out = el.closest('.detail')?.querySelector('output'); if (out) out.textContent = 'Doel · ' + v + '% open'
}
let coverPointer = null
const coverValue = (el, e) => { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(100, Math.round((r.bottom - e.clientY) * 100 / r.height))) }
main.addEventListener('pointerdown', e => {
  const el = e.target.closest('.rollbar[data-cover]')
  if (!el || el.getAttribute('aria-disabled') === 'true' || !e.isPrimary || e.button !== 0 || coverPointer !== null) return
  clearTimeout(ui.coverTimer); ui.coverTimer = null
  coverPointer = e.pointerId; el.setPointerCapture(e.pointerId)
  ui.dragging = true
  ui.coverDrag = { id: el.dataset.cover, v: coverValue(el, e) }
  paintCover(el, ui.coverDrag.v)
})
main.addEventListener('pointermove', e => {
  if (coverPointer !== e.pointerId || !ui.coverDrag) return
  const el = main.querySelector('.rollbar[data-cover]')
  if (!el) return
  ui.coverDrag.v = coverValue(el, e); paintCover(el, ui.coverDrag.v)
})
function coverEnd(e) {
  if (coverPointer !== e.pointerId) return
  coverPointer = null; ui.dragging = false
  const d = ui.coverDrag; ui.coverDrag = null
  if (d && e.type === 'pointerup') { const el = main.querySelector('.rollbar[data-cover]'); if (el) d.v = coverValue(el, e); haptic(); sendCover(d.id, 'set', d.v) }
  render.html = null; render()
}
main.addEventListener('pointerup', coverEnd)
main.addEventListener('pointercancel', coverEnd)
main.addEventListener('lostpointercapture', coverEnd, true)
main.addEventListener('keydown', e => {
  const el = e.target.closest?.('.rollbar[data-cover]')
  if (!el || el.getAttribute('aria-disabled') === 'true' || coverPointer !== null) return
  const c = (S.ha.covers || []).find(x => x.id === el.dataset.cover)
  if (!c) return
  const cur = ui.coverDrag?.id === c.id ? ui.coverDrag.v : c.position ?? 0
  const to = { ArrowUp: cur + 1, ArrowRight: cur + 1, ArrowDown: cur - 1, ArrowLeft: cur - 1, PageUp: cur + 10, PageDown: cur - 10, Home: 0, End: 100 }
  if (!Object.hasOwn(to, e.key)) return
  e.preventDefault()
  const v = Math.max(0, Math.min(100, to[e.key]))
  ui.coverDrag = { id: c.id, v }; paintCover(el, v)
  clearTimeout(ui.coverTimer)
  // Pas na een korte pauze één opdracht, zodat herhaald drukken niet elke stap naar de motor stuurt.
  ui.coverTimer = setTimeout(() => { ui.coverTimer = null; ui.coverDrag = null; sendCover(c.id, 'set', v); render.html = null; render() }, 600)
})
