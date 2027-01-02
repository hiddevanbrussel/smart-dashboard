'use strict'
// Sage Home – Gebeurtenissen en opstarten. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Gebeurtenissen ----------
main.addEventListener('click', e => {
  const el = e.target.closest('[data-action]')
  if (!el || el.disabled) return
  if (el.classList.contains('shade') && e.target !== el) return
  if (HAPTIC_KINDS.has(el.dataset.action.split(':')[0])) haptic()
  handle(el.dataset.action)
})
main.addEventListener('keydown', e => {
  if (['Enter', ' '].includes(e.key) && e.target.matches('g[data-action],div[data-action]')) { e.preventDefault(); handle(e.target.dataset.action) }
  if (e.key === 'Enter' && e.target.id === 'password') handle('login')
  // Energiegrafiek: pijltjes, Home en End kiezen een interval (roving tabindex).
  if (e.target.matches?.('.eHit') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
    e.preventDefault()
    const all = [...main.querySelectorAll('.eHit')], i = all.indexOf(e.target)
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))
    const sc = main.querySelector('.scroll'), y = sc?.scrollTop
    eShow(j)
    const n = main.querySelector('.scroll'); if (n && y != null) n.scrollTop = y
    main.querySelector(`.eHit[data-i="${j}"]`)?.focus({ preventScroll: true })
  }
})
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.modal) closeModal() })
// Periodemenu op Energie: Escape of Tab sluit (focus terug op de knop), pijltjes lopen door de keuzes.
document.addEventListener('keydown', e => {
  if (!ui.energy.menu || ui.page !== 'energy' || ui.modal) return
  if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); return handle('emenu') }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const items = [...main.querySelectorAll('.eMenu [role=menuitemradio]')], n = items.length
  if (!n) return
  e.preventDefault()
  const i = items.indexOf(document.activeElement)
  items[((i < 0 ? 0 : i + (e.key === 'ArrowDown' ? 1 : -1)) + n) % n].focus()
})
// Energiegrafiek: horizontaal slepen kiest een tijdvak; verticaal blijft scrollen (touch-action: pan-y).
main.addEventListener('pointerdown', e => {
  const hits = e.target.closest?.('.eHits'); if (!hits) return
  const x0 = e.clientX, y0 = e.clientY, id = e.pointerId
  let on = e.pointerType === 'mouse'
  const pick = ev => { const h = main.querySelector('.eHits'); if (!h) return; const r = h.getBoundingClientRect(), n = h.children.length; eShow(Math.floor((ev.clientX - r.left) / r.width * n)) }
  const move = ev => {
    if (ev.pointerId !== id) return
    if (!on) { if (Math.abs(ev.clientX - x0) < 8 || Math.abs(ev.clientX - x0) < Math.abs(ev.clientY - y0)) return; on = true }
    if (on && (ev.buttons || ev.pointerType !== 'mouse')) { ui.energy.dragged = Date.now(); pick(ev) }
  }
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up) }
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
})
// Kamermenu op Apparaten: Escape sluit, pijltjes lopen door de keuzes (focus blijft in het menu).
document.addEventListener('keydown', e => {
  if (!ui.devMenu || ui.modal) return
  // Escape of Tab: menu dicht, focus terug op de titel.
  if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); return handle('devmenu') }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const items = [...main.querySelectorAll('.devMenu [role^=menuitem]')]
  if (!items.length) return
  e.preventDefault()
  const i = items.indexOf(document.activeElement), n = items.length
  items[((i < 0 ? 0 : i + (e.key === 'ArrowDown' ? 1 : -1)) + n) % n].focus()
})

// Sluiten herstelt de focus op de tegel waar de bediening vandaan kwam (filter en scroll blijven staan).
function closeModal() {
  // Zigbee: na een aanmelding eerst vragen (apparaat kan al in Zigbee2MQTT staan); daarna eigen venster sluiten en focus terug.
  if (ui.modal?.type === 'zigbee') {
    if (zbNeedsConfirm()) { ui.zb.confirmClose = true; return render() }
    zbLeave(); ui.modal = null; render(); zbCloseFocus(); return
  }
  const from = ['lamp', 'lampicon', 'cover', 'climate', 'kitchen', 'camera'].includes(ui.modal?.type) ? ui.lampFrom : null
  // Klimaat: een nog wachtende ±-wijziging wordt bij sluiten alsnog verstuurd (bewuste keuze), slepen is dan al afgerond.
  if (ui.modal?.type === 'climate' && ui.climTimer && ui.climDrag) { const c = (S.ha.climates || []).find(x => x.id === ui.climDrag.id); climSend(c, ui.climDrag) }
  clearTimeout(ui.climTimer); ui.climTimer = null; if (!ui.climDrag?.sent) ui.climDrag = null
  // Sluiten stuurt nooit een rolluikopdracht: een wachtende toetsenbordwaarde vervalt.
  clearTimeout(ui.coverTimer); ui.coverTimer = null; ui.coverDrag = null
  // Camera geopend vanuit de printerdetail: terug naar die detail (stream sluit omdat het cameravenster weg is).
  if (ui.modal?.type === 'camera' && ui.camBack) { ui.modal = { type: 'printer', id: ui.camBack }; ui.camBack = null; return render() }
  if (ui.modal?.type === 'printer') { ui.prConfirm = null; ui.prError = null }
  if (ui.modal?.type === 'printerset') { ui.prName = null; ui.prArea = null; ui.prAuto = null }
  ui.modal = null; ui.lampDrag = null
  render()
  if (from) (main.querySelector(`.lightTile[data-lamp="${CSS.escape(from)}"] .tileOpen, .lightTile[data-lamp="${CSS.escape(from)}"] .camOpen`) || main.querySelector(`[data-action="kitchen:${CSS.escape(from)}"]:not([tabindex="-1"])`) || main.querySelector(`[data-action="kitchen:${CSS.escape(from)}"]`))?.focus({ preventScroll: true })
}

// Schakelaar met dezelfde vloeiende druppel als het menu, maar verticaal (aan = boven, uit = onder).
// Baanlengte L volgt de echte maat, zodat de druppel rond blijft. Positie staat buiten de DOM: een nieuwe weergave
// of een onderbroken beweging gaat verder vanaf waar de druppel nu is.
const switchAnim = { id: null, x: null, to: null, raf: 0 }
function switchGeom(el) {
  const r = el.getBoundingClientRect()
  if (!r.width || !r.height) return null
  const L = 64 * r.height / r.width
  return { L, H: r.height, top: 34, bottom: L - 34 }
}
function paintSwitch(el, x, d) {
  const g = switchGeom(el), svg = el.querySelector('.knob'), path = svg?.querySelector('path'), ic = el.querySelector('.knobIcon')
  if (!g || !path) return
  svg.setAttribute('viewBox', `0 0 64 ${g.L.toFixed(2)}`)
  d ||= drop(x, x, 1)
  path.setAttribute('d', d.path); path.setAttribute('transform', d.transform)
  switchAnim.x = x
  if (ic) ic.style.top = (x / g.L * 100) + '%'
}
function switchTo(el, on) {
  const ctl = el.closest('.controls')
  ctl.dataset.on = on; el.setAttribute('aria-checked', on)
  const g = switchGeom(el)
  if (!g) return
  const target = on ? g.top : g.bottom
  if (switchAnim.to === target && switchAnim.raf) return
  cancelAnimationFrame(switchAnim.raf)
  const from = switchAnim.x ?? target, start = performance.now()
  switchAnim.to = target
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const frame = time => {
    const t = reduce || Math.abs(from - target) < .5 ? 1 : Math.min(1, Math.max(0, (time - start) / 420))
    const cur = main.querySelector('.plunger.binary')
    if (!cur) { switchAnim.raf = 0; return }
    const d = drop(from, target, t)
    paintSwitch(cur, d.x, d)
    switchAnim.raf = t < 1 ? requestAnimationFrame(frame) : 0
  }
  frame(start)
}
// Na elke weergave: druppel op de juiste plek (zelfde lamp: verder bewegen; andere lamp: direct neerzetten).
function syncSwitch() {
  const el = main.querySelector('.plunger.binary')
  if (!el) { switchAnim.id = null; return }
  if (ui.switchDrag) { paintSwitch(el, switchAnim.x, null); return }
  const on = el.getAttribute('aria-checked') === 'true', g = switchGeom(el)
  if (!g) return
  if (switchAnim.id !== el.dataset.plunger) { switchAnim.id = el.dataset.plunger; cancelAnimationFrame(switchAnim.raf); switchAnim.raf = 0; switchAnim.to = on ? g.top : g.bottom; paintSwitch(el, switchAnim.to); return }
  if (switchAnim.raf) { paintSwitch(el, switchAnim.x, null); return switchTo(el, on) }
  switchTo(el, on)
}

// Dimmer als vloeistof: het niveau veert naar de gekozen waarde (licht doorschietend), het oppervlak golft en
// klotst harder bij snelle bewegingen, daarna komt het tot rust met een zachte rimpeling. Bij minder beweging: vlak en direct.
const liquid = { id: null, level: 0, target: 0, vel: 0, amp: 0, phase: 0, raf: 0, last: 0 }
function liquidPath(level, amp, phase, freq, shift) {
  if (level <= 0.2) return ''
  const pts = []
  for (let x = 0; x <= 100; x += 5) pts.push(x + ',' + (100 - level + amp * Math.sin(phase + x * freq + shift)).toFixed(2))
  return 'M0,100 L' + pts.join(' L') + ' L100,100Z'
}
function drawLiquid(el) {
  const q = liquid, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const a = reduce ? 0 : q.amp
  el.querySelector('.fluid .front')?.setAttribute('d', liquidPath(q.level, a, q.phase, .085, 0))
  el.querySelector('.fluid .back')?.setAttribute('d', liquidPath(Math.min(100, q.level + (q.level > 0.2 ? 1.4 : 0)), a * .85, q.phase * 1.25, .065, 1.8))
}
function kickLiquid() { if (!liquid.raf) { liquid.last = performance.now(); liquid.raf = requestAnimationFrame(liquidFrame) } }
function liquidFrame(time) {
  const el = main.querySelector('.plunger:not(.binary)')
  if (!el) { liquid.raf = 0; liquid.id = null; return }
  const q = liquid, dt = Math.min(.05, (time - q.last) / 1000); q.last = time
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduce) { q.level = q.target; q.vel = 0; q.amp = 0 }
  else {
    const acc = (q.target - q.level) * 140 - q.vel * 16
    q.vel += acc * dt; q.level += q.vel * dt
    q.level = Math.max(0, Math.min(100, q.level))
    const want = (q.level > 0.5 ? 1.1 : 0) + Math.min(5, Math.abs(q.vel) * .045)
    q.amp += (want - q.amp) * Math.min(1, dt * (want > q.amp ? 14 : 2.2))
    q.phase += dt * (2.2 + Math.min(6, Math.abs(q.vel) * .05))
  }
  drawLiquid(el)
  const settled = Math.abs(q.target - q.level) < .05 && Math.abs(q.vel) < .05
  q.raf = reduce && settled ? 0 : requestAnimationFrame(liquidFrame)
}
// Na elke weergave: zelfde lamp → verder vanaf het huidige niveau; andere lamp → direct op zijn niveau.
function syncLiquid() {
  const el = main.querySelector('.plunger:not(.binary)')
  if (!el) return
  const v = Number(el.getAttribute('aria-valuenow')) || 0
  if (liquid.id !== el.dataset.plunger) { Object.assign(liquid, { id: el.dataset.plunger, level: v, target: v, vel: 0, amp: v ? 1.1 : 0 }) }
  else if (!ui.lampDrag) liquid.target = v
  drawLiquid(el); kickLiquid()
}

// Lampbediening: verticale schuif (dimbaar) of schakelaar.
let plungerPointer = null
function plungerValue(el, e) { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(100, Math.round((r.bottom - e.clientY) * 100 / r.height))) }
function paintPlunger(el, v) {
  el.style.setProperty('--level', v + '%')
  liquid.target = v; kickLiquid()
  if (el.dataset.plunger.startsWith('media_player.')) { el.setAttribute('aria-valuenow', v); el.setAttribute('aria-valuetext', 'Volume ' + v + '%'); return }
  el.setAttribute('aria-valuenow', v); el.setAttribute('aria-valuetext', v ? v + '%' : 'Uit')
  const out = el.closest('.detail')?.querySelector('output'); if (out) out.textContent = v ? v + '%' : 'Uit'
  el.closest('.controls').dataset.on = v > 0
}
main.addEventListener('pointerdown', e => {
  const el = e.target.closest('.plunger')
  if (!el || el.getAttribute('aria-disabled') === 'true' || !e.isPrimary || e.button !== 0) return
  const id = el.dataset.plunger
  if (el.classList.contains('binary')) {
    // Schakelaar: omhoog vegen = aan, omlaag = uit, tikken = wisselen. Eén opdracht bij loslaten.
    plungerPointer = e.pointerId; el.setPointerCapture(e.pointerId)
    ui.dragging = true
    ui.switchDrag = { id, y: e.clientY, on: el.closest('.controls').dataset.on === 'true', moved: false }
    return
  }
  plungerPointer = e.pointerId; el.setPointerCapture(e.pointerId)
  ui.dragging = true
  ui.lampDrag = { id, v: plungerValue(el, e) }
  paintPlunger(el, ui.lampDrag.v)
})
main.addEventListener('pointermove', e => {
  if (plungerPointer === e.pointerId && ui.switchDrag) {
    const d = ui.switchDrag, dy = e.clientY - d.y, el = main.querySelector('.plunger.binary')
    if (Math.abs(dy) > 8) d.moved = true
    // Druppel volgt de vinger binnen de baan.
    const g = switchGeom(el)
    if (g) { cancelAnimationFrame(switchAnim.raf); switchAnim.to = null; paintSwitch(el, Math.max(g.top, Math.min(g.bottom, (d.on ? g.top : g.bottom) + dy * g.L / g.H)), null) }
    el.closest('.controls').dataset.on = d.moved && Math.abs(dy) > 24 ? dy < 0 : d.on
    return
  }
  if (plungerPointer !== e.pointerId || !ui.lampDrag) return
  const el = e.target.closest('.plunger') || main.querySelector('.plunger')
  ui.lampDrag.v = plungerValue(el, e); paintPlunger(el, ui.lampDrag.v)
})
const plungerEnd = e => {
  if (plungerPointer !== e.pointerId) return
  plungerPointer = null; ui.dragging = false
  if (ui.switchDrag) {
    const d = ui.switchDrag, el = main.querySelector('.plunger.binary'); ui.switchDrag = null
    const dy = e.clientY - d.y
    const to = e.type === 'pointercancel' ? d.on : !d.moved ? !d.on : Math.abs(dy) > 24 ? dy < 0 : d.on
    switchTo(el, to)
    if (to !== d.on) { haptic(); sendLamp(d.id, to ? 100 : 0) }
    return flushDirty()
  }
  const d = ui.lampDrag; ui.lampDrag = null
  if (d) { if (e.type === 'pointerup') haptic(); sendLamp(d.id, d.v) }
  flushDirty()
}
main.addEventListener('pointerup', plungerEnd)
main.addEventListener('pointercancel', plungerEnd)
main.addEventListener('keydown', e => {
  const el = e.target.closest?.('.plunger')
  if (!el || el.getAttribute('aria-disabled') === 'true') return
  const id0 = el.dataset.plunger
  if (id0.startsWith('media_player.')) {
    const m = S.ha.media.find(x => x.id === id0)
    if (!m) return
    const cur = m.volume ?? 0
    const to = { ArrowUp: cur + 2, ArrowRight: cur + 2, ArrowDown: cur - 2, ArrowLeft: cur - 2, PageUp: cur + 10, PageDown: cur - 10, Home: 0, End: 100 }
    if (Object.hasOwn(to, e.key)) { e.preventDefault(); const v = Math.max(0, Math.min(100, to[e.key])); paintPlunger(el, v); clearTimeout(el._t); el._t = setTimeout(() => sendMedia(id0, 'volume', v), 350) }
    return
  }
  const l = S.ha.lights.find(x => x.id === id0)
  if (!l) return
  const cur = l.state === 'on' ? (l.brightness ?? 100) : 0
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault()
    if (e.repeat) return
    if (!l.dim) switchTo(el, l.state !== 'on')
    sendLamp(l.id, l.state === 'on' ? 0 : l.dim ? ui.lastBri?.[l.id] || l.brightness || 100 : 100)
    return
  }
  if (!l.dim) return
  const to = { ArrowUp: cur + 1, ArrowRight: cur + 1, ArrowDown: cur - 1, ArrowLeft: cur - 1, PageUp: cur + 10, PageDown: cur - 10, Home: 0, End: 100 }
  if (Object.hasOwn(to, e.key)) { e.preventDefault(); const v = Math.max(0, Math.min(100, to[e.key])); paintPlunger(el, v); clearTimeout(el._t); el._t = setTimeout(() => sendLamp(l.id, v), 350) }
})
main.addEventListener('change', e => {
  const zsel = e.target.closest?.('select[data-zbarea]')
  if (zsel && ui.zb?.form) { ui.zb.form.areaId = zsel.value; return render() }
  const pa = e.target.closest?.('select[data-prarea]')
  if (pa) { ui.prArea = pa.value; return }
  // 3D-printer instellen: concept bijwerken (pas bewaard met Bewaar).
  const pf = e.target.closest?.('select[data-prfield]'), d = ui.prDraft
  if (pf && pf.dataset.prfield === 'newstate') { ui.prNewState = pf.value; return render() }
  if (pf && d) {
    const k = pf.dataset.prfield
    if (k === 'camera') d.camera = pf.value
    else if (k.startsWith('act_')) d.actions[k.slice(4)] = pf.value
    else if (pf.value) d.fields[k] = { ...(d.fields[k]?.id === pf.value ? d.fields[k] : {}), id: pf.value }
    else delete d.fields[k]
    return render()
  }
  const pm = e.target.closest?.('select[data-prmap]')
  if (pm && d) { if (pm.value) d.statusMap[pm.dataset.prmap] = pm.value; else delete d.statusMap[pm.dataset.prmap]; return }
  const pd = e.target.closest?.('select[data-prdarea]')
  if (pd && d) { d.areaId = pd.value; return }
  const pfx = e.target.closest?.('input[data-prfactor]')
  if (pfx && d) { const x = Number(String(pfx.value).replace(',', '.')); if (Number.isFinite(x) && x > 0) d.fields[pfx.dataset.prfactor].factor = x; else pfx.value = d.fields[pfx.dataset.prfactor].factor ?? 1; return }
  const t = e.target
  if (t.dataset.field) {
    const [k, id] = t.dataset.field.split(':')
    if (k === 'segname') return
    if (k === 'agf') { const i = t.dataset.field.lastIndexOf(':'), cid = t.dataset.field.slice(4, i), fld = t.dataset.field.slice(i + 1); if (ui.form.cals?.[cid]) ui.form.cals[cid][fld] = t.value; if (t.tagName === 'INPUT') return }
    if (k === 'sensor') ui.form.sensors[id] = t.value
    t.blur()
    return render()
  }
  if (t.hasAttribute('data-fav-dim')) {
    ui.dragging = false
    return act('favdim', () => call('POST', '/api/group', { action: 'dim', brightness: Number(t.value) }))
  }
  if (t.dataset.range) {
    ui.dragging = false
    const body = { entity_id: t.dataset.entity || ui.light, action: 'on', [t.dataset.range]: Number(t.value) }
    return act('range', () => call('POST', '/api/light', body))
  }
})
main.addEventListener('input', e => {
  const t = e.target
  if (t.dataset.field === 'kcprog' && ui.kc) { ui.kc.program = t.value; t.blur(); return render() }
  if (t.dataset.field?.startsWith('segname:')) ui.form.names[t.dataset.field.slice(8)] = t.value
  // Zoeken in muziek: korte vertraging; verouderde antwoorden worden genegeerd (volgnummer).
  if (t.dataset.field === 'kctemp' && ui.kc) {
    ui.kc.tempC = Number(t.value)
    const o = main.querySelector('#kcto'); if (o) o.textContent = t.value + ' °C'
    const b = main.querySelector('.kitchenCtl .kTime strong'); if (b) b.textContent = t.value + '°'
    t.style.setProperty('--p', ((t.value - t.min) / (t.max - t.min) * 100).toFixed(1) + '%')
  }
  if (t.dataset.field === 'lightq') { ui.lightQuery = t.value; return render() }
  if (t.dataset.field === 'houseq') { ui.houseQuery = t.value; return render() }
  if (t.dataset.field === 'prname') { ui.prName = t.value; return }
  if (t.dataset.field === 'zbname' && ui.zb?.form) { ui.zb.form.name = t.value; const b = main.querySelector('[data-action="zbsave"]'); if (b) b.disabled = !t.value.trim() || !ui.zb.form.areaId || ui.zb.busy; return }
  if (t.dataset.field === 'prdname' && ui.prDraft) { ui.prDraft.name = t.value; return }
  if (t.dataset.field === 'musicq') { ui.music.q = t.value; clearTimeout(ui.music.timer); ui.music.timer = setTimeout(musicSearch, 350) }
  if (t.dataset.field?.startsWith('agf:') && t.tagName === 'INPUT') { const i = t.dataset.field.lastIndexOf(':'), cid = t.dataset.field.slice(4, i); if (ui.form.cals?.[cid]) ui.form.cals[cid][t.dataset.field.slice(i + 1)] = t.value }
  if (t.id === 'time' && ui.draft) {
    ui.draft.time = t.value
    const b = main.querySelector('[data-action=save]')
    if (b) b.disabled = !(t.value && ui.draft.days.length && ui.draft.rooms.length)
  }
  if (t.hasAttribute('data-fav-dim')) {
    // Kaart direct laten meebewegen; de opdracht gaat bij loslaten.
    ui.dragging = true
    const v = Number(t.value), card = t.closest('.fcard'), n = lightGroup().lit.length
    t.style.setProperty('--p', v + '%'); t.setAttribute('aria-valuetext', v + '%')
    card.style.setProperty('--shine', (v / 115).toFixed(3))
    card.classList.toggle('warm', v > 0)
    const img = card.querySelector('img')
    img.classList.toggle('off', !v); img.src = 'assets/fav/' + (v ? 'lamp' : 'lamp-uit') + '.webp'
    card.querySelector('.fquick').classList.toggle('on', v > 0)
    card.querySelector('[data-fav-status]').textContent = !v ? 'Alles uit' : n ? lightsText(n, v) : 'Aan · ' + v + '%'
  }
  if (t.dataset.range) {
    ui.dragging = true
    const out = t.closest('.ctl,label,.sceneRow')?.querySelector('output')
    if (out) out.textContent = t.value + (t.dataset.range === 'brightness' ? '%' : ' K')
    // Het licht in de tekening schuift direct mee.
    const layer = t.dataset.zone && main.querySelector(`.sceneLight[data-zone="${t.dataset.zone}"]`)
    if (layer) layer.style.opacity = (t.value / 100 * (sceneDay() ? 0.68 : 1)).toFixed(3)
    if (t.dataset.range === 'brightness') t.style.setProperty('--p', t.value + '%')
  }
})
// Uitgestelde update pas tekenen als er niet getypt of getikt wordt, zodat geen tik verloren gaat.
main.addEventListener('focusout', () => setTimeout(flushDirty, 0))
// Een touchend van een element dat tijdens het slepen opnieuw getekend is, bereikt document niet meer (iOS en Chrome);
// daarom telt ook pointerup/pointercancel als 'vinger los', anders bleef de app wachten tot je ergens anders tikte.
const release = () => setTimeout(() => { pointerDown = false; touching = false; ui.dragging = false; flushDirty() }, 50)
document.addEventListener('pointerdown', () => { pointerDown = true }, true)
document.addEventListener('pointerup', release, true)
// iOS breekt een tik af zodra je gaat scrollen: dan komt er pointercancel in plaats van pointerup.
document.addEventListener('pointercancel', release, true)
document.addEventListener('touchstart', () => { touching = true }, { capture: true, passive: true })
addEventListener('touchend', e => { if (!e.touches.length) { touching = false; release() } }, { passive: true })
document.addEventListener('touchend', () => { touching = false; release() }, { capture: true, passive: true })
document.addEventListener('touchcancel', () => { touching = false; release() }, { capture: true, passive: true })

// Safari 26 kleurt de statusbalk naar de achtergrond van body; oudere versies en Android gebruiken theme-color.
const narrow = window.matchMedia('(max-width: 540px)')
function statusColor() {
  const land = main.querySelector('.land'), hero = main.querySelector('.mapHero,.robotHero,.lightHero')
  // Lamp- of spelerbediening open: statusbalk loopt naadloos over in de bovenkant ervan.
  const sheet = null
  let color = sheet ? getComputedStyle(sheet).getPropertyValue('--bar').trim() : land ? getComputedStyle(land).getPropertyValue('--sky').trim() : hero ? getComputedStyle(hero).getPropertyValue('--bar').trim() : getComputedStyle(main.querySelector('.phone') || document.body).backgroundColor
  // Een donkere waas over de pagina (weer, keuzemenu's): de statusbalk krijgt dezelfde verdonkering mee.
  const veil = !sheet && main.querySelector('.wxShade, .shade')
  if (veil && color) color = mixVeil(color, getComputedStyle(veil).backgroundColor)
  if (color) for (const m of document.querySelectorAll('meta[name=theme-color]')) m.setAttribute('content', color)
  const bg = narrow.matches || main.querySelector('.phone.tab') ? color : ''
  document.documentElement.style.backgroundColor = bg
  document.body.style.backgroundColor = bg
}
const rgbOf = c => { const d = document.createElement('i'); d.style.color = c; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return (v.match(/[\d.]+/g) || []).map(Number) }
function mixVeil(base, veil) {
  const [r, g, b] = rgbOf(base), [vr, vg, vb, va = 1] = rgbOf(veil)
  if ([r, g, b, vr].some(x => x == null || Number.isNaN(x))) return base
  const m = (x, y) => Math.round(x * (1 - va) + y * va)
  return `rgb(${m(r, vr)}, ${m(g, vg)}, ${m(b, vb)})`
}
narrow.addEventListener?.('change', statusColor)

const dark = window.matchMedia('(prefers-color-scheme: dark)')
function applyTheme() {
  document.body.classList.toggle('dark', theme === 'dark' || (theme === 'system' && dark.matches))
  for (const [k] of ACCENTS) document.body.classList.toggle('acc-' + k, k === accent && k !== 'paars')
  document.body.classList.toggle('navGlass', navStyle === 'glas')
}
dark.addEventListener?.('change', () => render())

setInterval(() => { if (ui.page === 'energy' && ui.energy.offset === 0 && !document.hidden) loadEnergy(true) }, 60000)

// Klok en duur bijwerken zonder volledige herteken.
setInterval(() => {
  if (!S) return
  for (const n of main.querySelectorAll('.duration')) {
    const base = Number(n.dataset.base), at = Number(n.dataset.at)
    n.textContent = duration(base + (n.dataset.live === 'true' ? Math.max(0, (now() - at) / 1000) : 0))
  }
  const c = main.querySelector('.clock')
  if (c) c.textContent = [S.ha.location, clock(new Date(now()))].filter(Boolean).join(' · ') + (ui.wxScene?.unknown && !(c.closest('.front') && yearLabel()) ? ' · weer onbekend' : '')
  // Rustmodus op de tablet: klok, datum en avonddimmen bijwerken zonder de pagina opnieuw op te bouwen.
  const rt = main.querySelector('.tRestTime')
  if (rt) {
    const d = new Date(now())
    rt.textContent = clock(d)
    main.querySelector('.tRestDate').textContent = d.toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' })
    main.querySelector('.phone.tab')?.classList.toggle('tDim', tabIdle.asleep && tabDimNow())
  }
}, 1000)

function disabled() { return ui.busy ? 'disabled' : '' }

render()
boot()

// Niet zoomen: iOS negeert user-scalable=no, dus knijpen hier tegenhouden (dubbeltikken doet touch-action in de CSS).
for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, e => e.preventDefault(), { passive: false })
document.addEventListener('touchmove', e => { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault() }, { passive: false })
// Enter in het naamveld bewaart de naam.
main.addEventListener('submit', e => {
  const f = e.target.closest('.nameForm')
  if (!f) return
  e.preventDefault()
  f.querySelector('.saveName')?.click()
})
// Speler kiezen in de bibliotheek: alleen de keuze, geen opdracht (de wachtrij verplaatst niet).
// Stand van een klimaatapparaat (dropdown bij meer dan drie standen): alleen bij een bewuste keuze.
main.addEventListener('change', e => {
  const sel = e.target.closest?.('select[data-climmode]')
  if (!sel || !sel.value) return
  const c = (S.ha.climates || []).find(x => x.id === sel.dataset.climmode)
  if (!c || climGone(c) || c.state === sel.value || !c.modes.includes(sel.value)) return
  call('POST', '/api/climate', { entity_id: c.id, action: 'mode', mode: sel.value }).catch(err => { toast(err.message, 'error'); render.html = null; render() })
})
// Bronkeuze van een mediaspeler.
main.addEventListener('change', e => {
  const sel = e.target.closest?.('select[data-source]')
  if (!sel || !sel.value) return
  sendMedia(sel.dataset.source, 'source', sel.value)
})
// Terug in de app (ook na iOS-achtergrond of terug-cache): weeranimatie opnieuw laten lopen.
for (const t of ['visibilitychange', 'pageshow', 'focus']) window.addEventListener(t, () => { if (document.hidden) return; if (S) { for (const w of Object.values(ui.ag.weeks)) w.at = 0; if (['home', 'agenda', 'agschool', 'more'].includes(ui.page)) requestRender() } if (ui.page === 'home' && S && JSON.stringify(wastePlan()) !== ui.wasteKey) render(); syncWeather() })
// Afvalmelding opnieuw bepalen om middernacht en op het ingestelde uur (elke minuut controleren is genoeg).
setInterval(() => { if (ui.page === 'home' && S && JSON.stringify(wastePlan()) !== ui.wasteKey) render() }, 60000)
main.addEventListener('change', e => {
  const cs = isAdmin() && e.target.closest?.('select[data-camcfg]')
  if (cs) {
    const [id, k] = [cs.dataset.camcfg.slice(0, cs.dataset.camcfg.lastIndexOf(':')), cs.dataset.camcfg.slice(cs.dataset.camcfg.lastIndexOf(':') + 1)]
    const cur = { ...(S.settings.cameras || {}) }, c = { bell: null, motion: null, ...(cur[id] || {}) }
    c[k] = cs.value || null; cur[id] = c
    act('camcfg', async () => { S.settings = await call('PUT', '/api/settings', { cameras: cur }) }); return
  }
  const ls = e.target.closest?.('select[data-lampscene]')
  if (ls) { if (ls.value) act('scene', () => call('POST', '/api/light', { entity_id: ls.dataset.lampscene, action: 'scene', scene: ls.value })); return }
  const tp = e.target.closest?.('select[data-tabpref]')
  if (tp) {
    const k = tp.dataset.tabpref
    setTabPrefs({ [k]: k === 'delay' ? Number(tp.value) : tp.value })
    tabIdle.arm(); return render()
  }
  const sel = isAdmin() && e.target.closest?.('select[data-wastehour]')
  if (sel) act('wastehour', async () => { S.settings = await call('PUT', '/api/settings', { wasteHour: Number(sel.value) }) })
})

// Agenda: samenvatting op minuutgrenzen opnieuw berekenen (ook na middernacht); data via agLoad (5 min cache, revisie).
;(function agTick() {
  setTimeout(() => { if (S && !document.hidden && ['home', 'agenda', 'agschool', 'more'].includes(ui.page)) requestRender(); agTick() }, 60000 - (Date.now() - skew) % 60000 + 50)
})()
// Week vegen: horizontaal > 50 punten = vorige/volgende week. Een veeg opent geen dag.
main.addEventListener('pointerdown', e => { const w = e.target.closest('.agWeek'); ui.ag.swipe = w && e.isPrimary ? { x: e.clientX, y: e.clientY } : null })
main.addEventListener('pointerup', e => {
  const s = ui.ag.swipe; ui.ag.swipe = null
  if (!s) return
  const dx = e.clientX - s.x, dy = e.clientY - s.y
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { ui.ag.swipedAt = Date.now(); handle('agweek:' + (dx < 0 ? 5 : -5)) }
})
main.addEventListener('pointercancel', () => { ui.ag.swipe = null })

// Trekken om te vernieuwen: bovenaan een pagina omlaag trekken (≥ 80 pt) laadt de app opnieuw, zodat een nieuwe versie
// na een rebuild meteen actief is. Niet in vensters, niet op schuifregelaars of andere sleepbare bediening.
;(function pullToRefresh() {
  let start = null, el = null, armed = false
  const SKIP = '.mGrid, .plunger, .rollbar, input, select, textarea, .agWeek, .liquid, .scrolltags, .mp, .controls, .shade, .wxSheet, [data-fav-dim]'
  const remove = () => { el?.remove(); el = null }
  main.addEventListener('touchstart', e => {
    start = null
    if (ui.modal || e.touches.length !== 1 || e.target.closest(SKIP)) return
    const sc = e.target.closest('.scroll')
    if (!sc || sc.scrollTop > 0) return
    start = { y: e.touches[0].clientY, x: e.touches[0].clientX, sc }
  }, { passive: true })
  main.addEventListener('touchmove', e => {
    if (!start) return
    const dy = e.touches[0].clientY - start.y, dx = e.touches[0].clientX - start.x
    if (start.sc.scrollTop > 0 || Math.abs(dx) > Math.abs(dy) || dy < 0) { start = null; armed = false; remove(); return }
    if (dy < 12) return
    if (!el) { el = document.createElement('div'); el.className = 'ptr'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<span>' + (icons.refresh || '') + '</span>'; main.querySelector('.phone')?.append(el) }
    const p = Math.min(1, dy / 80)
    armed = p >= 1
    el.style.setProperty('--p', p)
    el.classList.toggle('armed', armed)
  }, { passive: true })
  const end = () => {
    if (armed && el) { haptic(); el.classList.add('busy'); try { sessionStorage.setItem('sage-page', ui.page) } catch {} setTimeout(() => location.reload(), 150) }
    else remove()
    start = null; armed = false
  }
  main.addEventListener('touchend', end)
  main.addEventListener('touchcancel', () => { start = null; armed = false; remove() })
})()

// Lopende keukentimers elke seconde bijwerken (alleen als ze in beeld zijn).
setInterval(() => {
  if (!S?.ha?.kitchen?.some(k => k.phase === 'run' && Number.isFinite(k.remainingSeconds))) return
  if (ui.page !== 'lights' && ui.page !== 'home' && ui.modal?.type !== 'kitchen') return
  if (!userBusy()) render()
}, 1000)
