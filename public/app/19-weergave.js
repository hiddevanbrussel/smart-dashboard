'use strict'
// Sage Home – Weergave: login, vensters, render. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

function loginPage() {
  return `<div class="phone setup"><div><div class="scroll"><div class="scene">${art('day', 'sky')}</div>${title('Sage Home', 'Meld je aan om je woning te bedienen.')}
 <label>Wachtwoord<input id="password" type="password" autocomplete="current-password"></label>
 ${ui.loginError ? '<div role="alert">' + safe(ui.loginError) + '</div>' : ''}
 <button class="primary" data-action="login" ${ui.busy ? 'disabled' : ''}>${ui.busy ? 'Aanmelden…' : 'Aanmelden'} ${icon('arrow')}</button></div></div></div>`
}

function overlay() {
  let html = ''
  const m = ui.modal
  if (!m) ui.modalKey = null
  if (m) {
    const r = S.robot
    let body = ''
    if (m.type === 'fan' || m.type === 'water') {
      const list = r.presets[m.type], cur = r[m.type]
      body = `<header><h3>${m.type === 'fan' ? 'Zuigkracht' : 'Water'}</h3>${button('close', 'Sluiten', icon('close'))}</header>` + list.map(p => button('preset:' + m.type + ':' + p, presetLabel(m.type, p), icon(m.type === 'fan' ? 'fan' : 'drop') + '<div>' + presetLabel(m.type, p) + '</div>' + (p === cur ? icon('check') : ''), 'choice ' + (p === cur ? 'picked' : ''), ui.busy ? 'disabled' : '')).join('')
    } else if (m.type === 'lamp' || m.type === 'cover' || m.type === 'climate') {
      body = null
    } else if (m.type === 'lampicon') {
      body = iconPicker(m.id)
    } else if (m.type === 'musicrooms') {
      body = musicRoomsSheet()
    } else if (m.type === 'mspeaker') {
      body = musicSpeakerSheet()
    } else if (m.type === 'cardsize') {
      body = cardSizeSheet()
    } else if (m.type === 'areaorder') {
      const rooms = lightAreas().filter(x => x.id !== '_none')
      body = `<header><h3>Volgorde kamers</h3>${button('close', 'Sluiten', icon('close'))}</header><p class="muted favHint">Sleep om de volgorde bij Apparaten te bepalen.</p>`
        + dragList('areamove', rooms.map((r, i) => dragRow('areamove', r.id, i, rooms.length, r.name, `<div class="choice dragName"><div>${safe(r.name)}</div><small>${r.lights.length} ${r.lights.length === 1 ? 'apparaat' : 'apparaten'}</small></div>`)).join(''))
    } else if (m.type === 'mitem') {
      body = musicItemSheet(m.uri)
    } else if (m.type === 'navreplace') {
      body = navReplaceSheet()
    } else if (m.type === 'agevent') {
      body = agEventSheet()
    } else if (m.type === 'agfilter') {
      body = agFilterSheet()
    } else if (m.type === 'match') {
      body = matchSheet()
    } else if (m.type === 'waste') {
      body = wasteSheet()
    } else if (m.type === 'printer') {
      body = printerControls(m.id)
    } else if (m.type === 'zigbee') {
      body = zigbeeSheet()
    } else if (m.type === 'printerset') {
      body = printerSetSheet(m.id)
    } else if (m.type === 'vacuum') {
      body = vacuumControls(m.id)
    } else if (m.type === 'devcats') {
      body = devCatsSheet()
    } else if (m.type === 'housepick') {
      body = housePickSheet(m.id)
    } else if (m.type === 'favs') {
      const cur = S.settings.favorites || []
      // Aan: in de volgorde op Thuis, met sleepgreep (en pijltjes voor toetsenbord/schermlezer). Uit: daaronder.
      const keys = [...cur.filter(favAvail), ...Object.keys(FAVS).filter(k => favAvail(k) && !cur.includes(k))]
      const on = cur.filter(favAvail), off = Object.keys(FAVS).filter(k => favAvail(k) && !cur.includes(k))
      const nm = k => k === 'robot' ? (S.robot.model || 'Robot') : FAVS[k]
      const sw = (k, v) => button('favset:' + k, nm(k) + ' op Thuis', `<div>${safe(nm(k))}</div><i class="sw" aria-hidden="true"></i>`, 'choice favSw', (ui.busy ? 'disabled ' : '') + 'role="switch" aria-checked="' + v + '"')
      body = `<header><h3>Favorieten</h3>${button('close', 'Sluiten', icon('close'))}</header><p class="muted favHint">Sleep om de volgorde op Thuis te bepalen.</p>`
        + dragList('favmove', on.map((k, i) => dragRow('favmove', k, i, on.length, nm(k), sw(k, true))).join(''))
        + (off.length ? `<div class="favList">${off.map(k => `<div class="dragRow"><span class="dragGrip off"></span>${sw(k, false)}</div>`).join('')}</div>` : '')
    } else if (m.type === 'confirm') {
      body = `<header><h3>${safe(m.title)}</h3>${button('close', 'Sluiten', icon('close'))}</header><p>${safe(m.text)}</p>${button(m.action, m.ok, m.ok, 'primary')}${button('close', 'Annuleren', 'Annuleren', 'demoLink')}`
    }
    const veil = '<div class="wxShade cShade" data-action="close"></div>'
    // Alleen bij openen laten opkomen, niet bij elke herteken.
    const mk = m.type + ':' + m.id, enter = ui.modalKey !== mk; ui.modalKey = mk
    const pop = h => h
    const part = m.type === 'camera' ? veil + cameraControls(m.id) : m.type === 'kitchen' ? veil + pop(kitchenControls(m.id)) : m.type === 'climate' ? veil + pop(climateControls(m.id)) : m.type === 'cover' ? veil + pop(coverControls(m.id)) : m.type === 'lamp' ? (m.id.startsWith('media_player.') ? veil + '<div class="mpSlot"></div>' : veil + pop(lampControls(m.id))) : m.type === 'weather' ? weatherSheet() : `<div class="shade" data-action="close"><aside role="dialog" aria-modal="true" ${m.type === 'zigbee' ? 'aria-labelledby="zbTitle" class="zbSheet"' : 'aria-label="' + m.type + '"'}>${body}</aside></div>`
    html += enter ? `<div class="mEnter">${part}</div>` : part
  }
  if (!isTablet() || ui.page !== 'home') html += bellNote() // tablet-Thuis: boven de rustmodus (zie tabletHome)
  if (ui.toast) html += `<div class="toast ${ui.toast.kind}" role="${ui.toast.kind === 'error' ? 'alert' : 'status'}">${safe(ui.toast.text)}</div>`
  return html
}

const ROBOT_PAGES = new Set(['robot', 'map', 'timers', 'timer', 'stats', 'care', 'events', 'rooms'])
const pages = { home, energy: energyPage, lights: lightsPage, light: lightPage, room: roomPage, agenda: agendaPage, agschool: agSchoolPage, agendaset: agendaSetPage, navedit: navEditPage, music: musicPage, musicset: musicSetPage, teamset: teamSetPage, robot: robotPage, map: mapPage, timers: timersPage, timer: editorPage, stats: statsPage, care: carePage, events: eventsPage, more: morePage, connections: connectionsPage, rooms: roomsPage, sensors: sensorsPage, energyset: energySetPage, lampset: lampSetPage, printers: printersPage, houseset: houseSetPage }

// Zwevende kopregel: achtergrond tonen zodra het paneel eronder schuift.
function checkCovered() {
  const sc = main.querySelector('.pagescroll'), head = main.querySelector('.floatHead'), dock = sc?.querySelector('.dock')
  if (!sc || !head || !dock) return
  main.querySelector('.phone')?.classList.toggle('covered', dock.getBoundingClientRect().top < head.getBoundingClientRect().bottom)
}
// Apparaten: titel en Wijzig in één vaste balk. Alleen de titel schaalt (30 → 24 over 54 punten, rond het midden links);
// de achtergrond wordt in de eerste 10 punten zichtbaar. Gemeten op het interne scrollvlak (.scroll), niet op window.
function titleState(y, reduced = false) {
  const p = Math.max(0, Math.min(1, y / 54))
  const size = reduced ? (p >= 0.5 ? 1 : 0) : p * p * (3 - 2 * p)
  return { scale: 1 - size * (1 - 24 / 30), glass: Math.max(0, Math.min(1, y / 10)) }
}
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)')
let titleFrame = 0
function refreshTitle() {
  titleFrame = 0
  const bar = main.querySelector('.lightsPage .lightsHead'), sc = bar?.closest('.scroll')
  if (!bar || !sc) return
  const { scale, glass } = titleState(Math.max(0, sc.scrollTop), lessMotion.matches)
  bar.style.setProperty('--scale', scale)
  bar.style.setProperty('--glass', glass)
}
const queueTitle = () => { if (!titleFrame) titleFrame = requestAnimationFrame(refreshTitle) }
addEventListener('resize', queueTitle)
addEventListener('pageshow', queueTitle)
lessMotion.addEventListener('change', queueTitle)
main.addEventListener('scroll', e => {
  scrollIdle = Date.now() + 350
  if (e.target.parentElement?.parentElement?.classList?.contains('lightsPage') || e.target.classList?.contains('tScroll')) queueTitle()
  if (e.target.classList?.contains('pagescroll')) checkCovered()
  if (e.target.classList?.contains('lampPager')) {
    const pg = e.target, i = Math.round(pg.scrollLeft / Math.max(1, pg.clientWidth))
    if (i !== ui.lampPane) { ui.lampPane = i; pg.parentElement.querySelectorAll('.lpTabs [role=radio]').forEach((t, n) => t.setAttribute('aria-checked', String(n === i))) }
  }
}, { capture: true, passive: true })

// Filters en tabs: de gekozen pil schuift naar de nieuwe keuze in plaats van te verspringen.
// Na het vervangen van de pagina tekent een losse pil (.glide) de oude plek en beweegt naar de nieuwe.
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const GLIDE = [['.filterbar', '.tag[aria-pressed=true]'], ['.mTabs', '[aria-selected=true]'], ['.segc:not(.lpTabs)', '[aria-checked=true]']]
function glideSnap() {
  const out = new Map()
  for (const [g, sel] of GLIDE) main.querySelectorAll(g).forEach((el, i) => {
    const on = el.querySelector(sel); if (!on) return
    // Loopt er nog een pil (de pagina werd opnieuw getekend tijdens het schuiven), dan gaat die verder vanaf waar hij is.
    const live = el.querySelector(':scope > .glide'), anim = live?.getAnimations()[0]
    const left = anim ? Math.max(0, 300 - (anim.currentTime || 0)) : 0
    out.set(g + i, { r: (left > 40 ? live : on).getBoundingClientRect(), a: on.dataset.action || on.textContent, left: left > 40 ? left : 0 })
  })
  return out
}
function glideRun(prev, railShift) {
  if (!prev.size || reduceMotion()) return
  for (const [g, sel] of GLIDE) main.querySelectorAll(g).forEach((el, i) => {
    const old = prev.get(g + i), on = el.querySelector(sel)
    if (!old || !on || (!old.left && old.a === (on.dataset.action || on.textContent))) return
    const r = on.getBoundingClientRect(), shift = on.closest('.scrolltags') ? railShift : 0
    if (!r.width || Math.abs(r.top - old.r.top) > r.height / 2) return
    const gr = el.getBoundingClientRect(), cs = getComputedStyle(on)
    const X = v => v - gr.left + el.scrollLeft, Y = v => v - gr.top + el.scrollTop
    const d = document.createElement('span')
    d.className = 'glide'; d.setAttribute('aria-hidden', 'true')
    d.style.cssText = `background:${cs.backgroundColor};border-radius:${cs.borderRadius};box-shadow:${cs.boxShadow}`
    el.classList.add('gliding'); on.classList.add('glideTo'); el.append(d)
    const from = { left: X(old.r.left) + 'px', top: Y(old.r.top) + 'px', width: old.r.width + 'px', height: old.r.height + 'px' }
    const to = { left: X(r.left - shift) + 'px', top: Y(r.top) + 'px', width: r.width + 'px', height: r.height + 'px' }
    Object.assign(d.style, to)
    const T = { duration: old.left || 300, easing: old.left ? 'cubic-bezier(.2,.6,.3,1)' : 'cubic-bezier(.3,.8,.25,1)' }
    const anim = d.animate([from, to], T)
    // De tekst kleurt mee: eerst de kleur van een niet-gekozen knop, aan het eind de gekozen kleur.
    const sib = [...el.querySelectorAll('button')].find(b => b !== on && !b.matches(sel))
    if (sib) on.animate([{ color: getComputedStyle(sib).color }, { color: cs.color }], T)
    const done = () => { d.remove(); el.classList.remove('gliding'); on.classList.remove('glideTo') }
    anim.onfinish = done; anim.oncancel = done
  })
}
function render() {
  ui.dirty = false
  applyTheme()
  document.body.classList.toggle('roleUser', !isAdmin())
  queueMicrotask(statusColor)
  if (ui.login) { main.innerHTML = loginPage(); return }
  if (!S) { main.innerHTML = `<div class="phone"><div><div class="scroll center"><div class="scene">${art('day', 'sky')}</div>${title('Sage Home', ui.offline ? 'Geen verbinding met de server. Opnieuw proberen…' : 'Laden…')}</div></div></div>`; return }
  if (!hasRobot() && ROBOT_PAGES.has(ui.page)) { ui.page = 'home'; ui.modal = null }
  const scroll = main.querySelector('.scroll')?.scrollTop || 0
  const focus = document.activeElement?.dataset?.action
  const samePage = render.last === ui.page
  render.last = ui.page
  const html = pages[ui.page]()
  if (samePage && html === render.html) { checkCovered(); if (mp.el) mpUpdate(); syncWeather(); tabIdle.sync(); return }
  render.html = html
  const mpFocus = mp.el?.contains(document.activeElement) ? document.activeElement : null
  const rollFocus = document.activeElement?.classList?.contains('rollbar')
  const mq = document.activeElement?.dataset?.field === 'musicq' ? document.activeElement.selectionStart : null
  const lq = document.activeElement?.dataset?.field === 'lightq' ? document.activeElement.selectionStart : null
  const hq = document.activeElement?.dataset?.field === 'houseq' ? document.activeElement.selectionStart : null
  const climFocus = document.activeElement?.classList?.contains('cbar') ? document.activeElement.dataset.which : null
  const oldFx = main.querySelector('.fx'), sheetTop = main.querySelector('.wxSheet')?.scrollTop || 0
  // Scrollstand van een open venster (lampvenster, keuken, kiezers) bewaren zolang hetzelfde venster open blijft.
  const modalKey = ui.modal ? JSON.stringify([ui.modal.type, ui.modal.id || '']) : ''
  const modalTops = modalKey && modalKey === render.modalKey ? [...main.querySelectorAll('.controls, .shade aside')].map(el => el.scrollTop) : null
  render.modalKey = modalKey
  const glide = samePage ? glideSnap() : null
  main.innerHTML = html
  trDom(main)
  // Het weereffect laten doorlopen in plaats van opnieuw te starten.
  const newFx = main.querySelector('.fx')
  if (oldFx && newFx && oldFx.dataset.key === newFx.dataset.key) newFx.replaceWith(oldFx)
  syncWeather()
  syncYear()
  syncMusicNotes()
  syncClub()
  syncVac()
  syncCams()
  syncCamLive()
  syncMediaDetail()
  if (mpFocus && mp.el?.contains(mpFocus)) mpFocus.focus({ preventScroll: true })
  if (rollFocus) main.querySelector('.rollbar')?.focus({ preventScroll: true })
  if (mq !== null) { const i = main.querySelector('[data-field="musicq"]'); if (i) { i.focus({ preventScroll: true }); i.setSelectionRange(mq, mq) } }
  if (lq !== null) { const i = main.querySelector('[data-field="lightq"]'); if (i) { i.focus({ preventScroll: true }); i.setSelectionRange(lq, lq) } }
  if (hq !== null) { const i = main.querySelector('[data-field="houseq"]'); if (i) { i.focus({ preventScroll: true }); i.setSelectionRange(hq, hq) } }
  if (climFocus) main.querySelector(`.cbar[data-which="${climFocus}"]`)?.focus({ preventScroll: true })
  const sheet = main.querySelector('.wxSheet')
  if (sheet && sheetTop) sheet.scrollTop = sheetTop
  if (modalTops) main.querySelectorAll('.controls, .shade aside').forEach((el, i) => { if (modalTops[i]) el.scrollTop = modalTops[i] })
  // Lampscherm: blijf op hetzelfde (Licht / Kleur en sfeer) na elke verversing.
  main.querySelectorAll('.lampPager').forEach(pg => { if (ui.lampPane) pg.scrollLeft = ui.lampPane * pg.clientWidth })
  if (samePage) {
    const sc = main.querySelector('.scroll')
    if (sc) sc.scrollTop = scroll
    if (focus) main.querySelector(`[data-action="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true })
  }
  if (ui.modal && !main.querySelector('.mpSlot, .mp') && !main.querySelector('.controls, .shade')?.contains(document.activeElement)) main.querySelector(ui.modal.type === 'lamp' ? '.plunger' : 'aside button, .wxGrab')?.focus({ preventScroll: true })
  checkCovered()
  // Direct na het vervangen (zelfde taak, vóór het tekenen): geen flits van een grote titel bij een update of kamerwissel.
  refreshTitle()
  const rail = main.querySelector('.scrolltags')
  let railShift = 0
  if (rail) {
    // Na een filterwissel schuift de balk vloeiend naar de gekozen kamer in plaats van te springen.
    if (ui.tagFrom != null && ui.tagFrom !== (ui.tagX || 0) && !reduceMotion()) {
      rail.scrollLeft = ui.tagFrom; railShift = rail.scrollLeft
      rail.scrollTo({ left: ui.tagX || 0, behavior: 'smooth' })
      railShift = Math.max(0, Math.min(ui.tagX || 0, rail.scrollWidth - rail.clientWidth)) - railShift
    } else rail.scrollLeft = ui.tagX || 0
    ui.tagFrom = null
    rail.onscroll = () => { if (ui.tagFrom == null) ui.tagX = rail.scrollLeft }
  }
  if (glide) glideRun(glide, railShift)
  const tab = main.querySelector('nav .chosen')?.dataset.action?.slice(4)
  if (tab) moveNav(tab)
  syncSwitch()
  syncLiquid()
  tabIdle.sync()
}
