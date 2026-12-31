'use strict'
// Sage Home – Tablet: Thuis en rustmodus. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Tablet: Thuis en rustmodus ----------
// Voorkeuren per apparaat (niet op de server): wachttijd van de rustmodus en avond dimmen.
const TAB_KEY = 'sage-tablet'
const TAB_DELAYS = [[30, '30 seconden'], [60, '1 minuut'], [300, '5 minuten'], [0, 'Nooit']]
function tabPrefs() {
  let p = {}
  try { p = JSON.parse(localStorage.getItem(TAB_KEY) || '{}') || {} } catch {}
  return {
    delay: TAB_DELAYS.some(([v]) => v === p.delay) ? p.delay : 60,
    dim: p.dim === true
  }
}
function setTabPrefs(change) {
  const p = { ...tabPrefs(), ...change }
  try { localStorage.setItem(TAB_KEY, JSON.stringify(p)) } catch {}
  return p
}
// Automatisch: tablet als de kortste zijde van het venster minstens 700 CSS-pixels is. Daardoor blijven een liggende
// telefoon en een smal split-view-venster mobiel, en wisselt draaien de weergave niet.
const tabletAuto = () => Math.min(innerWidth, innerHeight) >= 700
const isTablet = tabletAuto
let tabWas = null
addEventListener('resize', () => {
  const t = isTablet()
  if (tabWas !== null && t !== tabWas && S && ui.page === 'home') render()
  tabWas = t
})

// Gedeelde gegevens voor Thuis (mobiel en tablet): weer, lucht, afval, tekst onder de titel.
function homeParts() {
  const sun = S.ha.sun
  const night = ui.sky ?? (sun === null ? document.body.classList.contains('dark') : !sun)
  const sens = S.ha.sensors
  const weather = sens.weather
  const missing = Object.values(S.settings.sensors).some(v => !v)
  const loc = [S.ha.location, clock(new Date(now()))].filter(Boolean).join(' · ')
  const wx = weather && weather.id.startsWith('weather.') && !['unavailable', 'unknown'].includes(weather.state) ? weather : null
  const kind = wx ? wxKind(wx.state) : 'clear'
  const darkSky = night || kind === 'storm'
  const bar = wx ? WX_BAR[night ? 'night' : 'day'][kind] : night ? SKY.night : SKY.day
  const sunDown = sun === null ? night : !sun
  const pill = wx ? button('wx', 'Weer: ' + wxLabel(wx.state) + ', ' + tempText(wx.value) + '. Verwachting openen', wxImg(wx.state, sunDown) + '<b>' + tempText(wx.value) + '</b>', 'weather')
    : weather && weather.id.startsWith('weather.') ? button('sky', 'Weer onbekend. Dag en nacht wisselen', wxImg('unknown') + '<b>—</b>', 'weather')
    : button(weather ? 'sky' : 'go:sensors', weather ? 'Dag en nacht' : 'Weer instellen', icon(night ? 'moon' : 'sun') + (weather ? sensorText(weather, 'weather') : 'Weer'), 'weather')
  const scene = wxScene(weather, night)
  const waste = wastePlan(), groups = wasteGroups(waste)
  scene.bins = waste.map(i => i.type)
  ui.wxScene = scene
  ui.wasteKey = JSON.stringify(waste)
  const vals = [['Binnen', sensorText(sens.indoor, 'temp'), missing ? 'go:sensors' : ''], ['Verbruik', sensorText(sens.power, 'power'), missing ? 'go:sensors' : 'go:energy'], ['Zonnepanelen', sensorText(sens.solar, 'solar'), missing ? 'go:sensors' : 'go:energy']]
  return { night, darkSky, bar, pill, scene, groups, loc, vals, wx }
}

// Indeling: liggend een brede woning (≈44 % hoog) met de lucht doorlopend, daaronder een rond paneel met drie waarden,
// de favorieten en het menu. Dezelfde kaarten en acties als mobiel; alleen de schikking verschilt.
function tabletHome() {
  const h = homeParts(), rest = tabIdle.asleep
  const binHit = h.groups.length ? button('modal:waste', 'Ophaaldag bekijken, ' + h.groups.map(d => d.when + ' ' + wasteNames(d.types)).join('; '), '', 'binHit tBin') : ''
  const list = (S.settings.favorites || []).filter(favAvail)
  if (!list.includes('printer') && printerFavs(false)) list.push('printer-auto')
  const tall = k => k === 'robot' || k === 'lights'
  // 3D-printer: één hoge tegel per printer (zelfde breedte als Verlichting en Dreame).
  const cell = k => k === 'printer' || k === 'printer-auto' ? printerFavList(k === 'printer').map(c => `<div class="tCell tall">${c}</div>`).join('') : `<div class="tCell${tall(k) ? ' tall' : ''}">${k === 'agenda' ? agRow() : k === 'music' ? musicCard() : favCard(k)}</div>`
  const favs = `<div class="favHead">${'<h3>Favorieten</h3>'}${button('modal:favs', 'Favorieten aanpassen', '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>', 'favAdd')}</div>` +
    (list.length ? `<div class="favs tFavs">${list.map(cell).join('')}</div>` : '<p class="notice">Nog geen favorieten. Voeg ze toe met de plusknop.</p>')
  const d = new Date(now())
  const date = d.toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' })
  return `<div class="phone tab front${rest ? ' rest' : ''}${rest && tabDimNow() ? ' tDim' : ''}" style="--homeSky:${ui.wxTop || h.bar}">
 <div class="tabUnit"><div class="tabHome" ${ui.modal || rest ? 'inert' : ''}>
  <div class="tLand land ${h.darkSky ? 'nightsky' : ''}" style="--sky:${ui.wxTop || h.bar}" data-wxland>
   <canvas class="wxCanvas wide" aria-hidden="true"></canvas>${binHit}
   <div class="tHead"><div class="tTitle"><h1>Mijn woning</h1><p><span class="clock">${safe(h.loc)}${h.scene.unknown ? ' · weer onbekend' : ''}</span></p></div>
    <div class="tRestTitle" aria-hidden="true"><b class="tRestTime">${clock(d)}</b><span class="tRestDate">${safe(date)}</span></div>${h.pill}</div>
  </div>
  <section class="tPanel">${banner()}<div class="tStats">${values(h.vals)}</div>
   <div class="tLower">${favs}</div>
   ${nav('home')}
  </section>
 </div></div>
 ${tabOverlay()}
 <button type="button" class="tWake" data-wake ${rest ? '' : 'hidden'} aria-label="Rustmodus: tik om het dashboard te openen"></button>
 ${bellNote()}
</div>`
}

// Vensters op de tablet: dezelfde mobiele detailcomponenten, alleen in een telefoonbrede kolom in het midden
// boven een gedimde, vervaagde achtergrond (CSS centreert de bladen).
const tabOverlay = () => `<div class="tabModal">${ui.modal ? '<div class="tVeil" data-action="close" aria-hidden="true"></div>' : ''}<div class="tabCol">${overlay()}</div></div>`

// Rustmodus (alleen tablet-Thuis). Alleen gebruikersactiviteit zet de termijn opnieuw; sensorupdates en de klok niet.
// Een schermvullende knop vangt de eerste tik op en geeft die nooit door aan apparaten, navigatie of meldingen.
const tabDimNow = () => { if (!tabPrefs().dim) return false; const h = new Date(now()).getHours(); return h >= 21 || h < 7 }
const tabIdle = {
  asleep: false, timer: 0, pressed: new Set(), focus: null, ctl: null,
  active() { return !!S && !ui.login && ui.page === 'home' && isTablet() && !!main.querySelector('.phone.tab') },
  // Geen rust tijdens aanraken, slepen, een open venster of invoer.
  blocked() {
    const a = document.activeElement
    return this.pressed.size > 0 || !!ui.modal || !!ui.dragging || !!ui.lampDrag || document.hidden ||
      !!(a && a !== document.body && a.matches?.('input:not([type=range]),select,textarea,[contenteditable]'))
  },
  arm() {
    clearTimeout(this.timer)
    const s = tabPrefs().delay
    if (this.asleep || !s || !this.active()) return
    this.timer = setTimeout(() => this.blocked() ? this.arm() : this.sleep(), s * 1000)
  },
  // Luisteraars alleen zolang tablet-Thuis zichtbaar is.
  sync() {
    const on = this.active()
    if (on && !this.ctl) {
      this.ctl = new AbortController()
      const o = { capture: true, signal: this.ctl.signal }
      addEventListener('pointerdown', e => { if (!this.asleep) { this.pressed.add(e.pointerId); this.arm() } }, o)
      for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { this.pressed.delete(e.pointerId); if (!this.asleep) this.arm() }, o)
      for (const n of ['wheel', 'input', 'change', 'pointermove', 'touchstart']) addEventListener(n, () => { if (!this.asleep) this.arm() }, { ...o, passive: true })
      // In rust: toetsen niet doorgeven (geen sneltoetsen of bediening). Enter/spatie op de ontwaakknop werkt als tik.
      addEventListener('keydown', e => {
        if (!this.asleep) return this.arm()
        const wake = e.target?.closest?.('[data-wake]')
        if (wake && (e.key === 'Enter' || e.key === ' ')) return
        e.preventDefault(); e.stopImmediatePropagation()
        main.querySelector('[data-wake]')?.focus({ preventScroll: true })
      }, o)
      // Alleen het venster zelf (naar de achtergrond); blur van knoppen bij het opnieuw tekenen telt niet als activiteit.
      addEventListener('blur', e => { if (e.target === window) { this.pressed.clear(); this.arm() } }, o)
      document.addEventListener('visibilitychange', () => { this.pressed.clear(); this.arm() }, o)
      // De ontwaakknop: pas wakker na de volledige klik; nooit al bij pointerdown.
      addEventListener('click', e => {
        if (!this.asleep) return
        e.preventDefault(); e.stopImmediatePropagation()
        // De deurbelmelding blijft in rust bedienbaar: eerst wakker, dan de gekozen actie (sluiten of bekijken).
        const bell = e.target?.closest?.('.bellNote [data-action]')
        if (bell) { const a = bell.dataset.action; this.wake(); handle(a); return }
        if (e.target?.closest?.('[data-wake]')) this.wake()
      }, o)
      for (const n of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchend', 'dblclick', 'contextmenu']) addEventListener(n, e => { if (this.asleep) { e.stopImmediatePropagation(); if (n !== 'pointerdown' && n !== 'touchend') e.preventDefault() } }, o)
      this.arm()
    } else if (!on && this.ctl) {
      this.ctl.abort(); this.ctl = null
      clearTimeout(this.timer); this.pressed.clear()
      if (this.asleep) { this.asleep = false; this.focus = null }
    } else if (on && !this.asleep && !this.timer) this.arm()
    if (on && this.asleep) { const w = main.querySelector('[data-wake]'); if (w && document.activeElement !== w) w.focus({ preventScroll: true }) }
  },
  sleep() {
    if (this.asleep || !this.active() || (this.blocked() && !this.forced)) return
    clearTimeout(this.timer); this.timer = 0
    this.focus = document.activeElement?.dataset?.action || null
    this.asleep = true
    const ph = main.querySelector('.phone.tab')
    ph?.classList.add('rest'); ph?.classList.toggle('tDim', tabDimNow())
    main.querySelector('.tabHome')?.setAttribute('inert', '')
    const w = main.querySelector('[data-wake]')
    if (w) { w.hidden = false; w.focus({ preventScroll: true }) }
    if (document.activeElement && !w?.contains(document.activeElement)) document.activeElement.blur?.()
    statusColor()
  },
  wake() {
    if (!this.asleep) return
    this.asleep = false
    const ph = main.querySelector('.phone.tab')
    ph?.classList.remove('rest', 'tDim')
    const w = main.querySelector('[data-wake]'); if (w) w.hidden = true
    if (!ui.modal) main.querySelector('.tabHome')?.removeAttribute('inert')
    if (ui.dirty) render()
    const f = this.focus && main.querySelector(`[data-action="${CSS.escape(this.focus)}"]`)
    if (f) f.focus({ preventScroll: true })
    this.focus = null
    this.arm()
  },
  // Rustmodus nu (vanuit Meer): naar Thuis en direct in rust, ook zonder wachttijd.
  now() { go('home'); this.forced = true; this.sync(); this.sleep(); this.forced = false }
}

function frame(cls, header, body, active, foot = '') {
  return `<div class="phone ${cls} ${active === null ? '' : 'hasnav'}"><div ${ui.modal ? 'inert' : ''}>${header}<div class="scroll">${banner()}${body}</div>${foot}${active === null ? '' : nav(active)}</div>${overlay()}</div>`
}
