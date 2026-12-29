'use strict'
// Sage Home – app in de browser. Alle echte opdrachten lopen via de eigen server.

// ---------- Basis ----------
const main = document.querySelector('main')
let S = null // momentopname van de server
let skew = 0 // verschil tussen serverklok en browserklok
const ui = { page: 'home', back: [], energy: { period: 'day', offset: 0, data: null, key: '', error: '' }, modal: null, toast: null, sel: null, map: null, mapLoading: '', run: {}, month: false, sky: null, draft: null, light: '', form: null, entities: null, busy: '', offline: false, dragging: false, dirty: false, login: false, loginError: '', lightFilter: 'all', lightEdit: false, lampDrag: null, lastBri: {} }
// Na trekken-om-te-vernieuwen terug naar dezelfde hoofdpagina.
try { const pg = sessionStorage.getItem('sage-page'); sessionStorage.removeItem('sage-page'); if (['home', 'lights', 'energy', 'robot', 'more', 'agenda'].includes(pg)) ui.page = pg } catch {}

const store = {
  get(k, d) { try { const v = localStorage.getItem('sage-' + k); return v === null ? d : JSON.parse(v) } catch { return d } },
  set(k, v) { try { localStorage.setItem('sage-' + k, JSON.stringify(v)) } catch {} }
}
let theme = store.get('theme', 'system')
let accent = store.get('accent', 'paars')
let navStyle = store.get('navStyle', 'kleur')
const ACCENTS = [['paars', 'Paars', '#875699', '#fff'], ['koraal', 'Koraal', '#e65747', '#fff'], ['amber', 'Amber', '#f5c46b', '#2b1f08'], ['geel', 'Geel', '#faeb95', '#2b2608'], ['mint', 'Mint', '#90dcca', '#0f2b24'], ['roze', 'Roze', '#ca6180', '#fff']]
ui.sel = store.get('segments', null)

const safe = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const icon = n => '<span aria-hidden="true">' + (icons[n] || '') + '</span>'
const button = (a, label, inside, cls = 'round', extra = '') => `<button class="${cls}" data-action="${a}" aria-label="${safe(label)}" ${extra}>${inside}</button>`
const art = (k, cl = '') => '<img alt="" class="' + cl + '" src="assets/products/' + k + '.webp">'
const title = (t, sub = '') => '<h2>' + t + '</h2>' + (sub ? '<p>' + sub + '</p>' : '')
const line = (a, i, t, s = '', cls = '') => button(a, t, icon(i) + '<div>' + t + (s ? '<small>' + s + '</small>' : '') + '</div>' + icon('arrow'), 'choice ' + cls)
const values = arr => '<div class="numbers">' + arr.map(([k, v, a]) => '<div' + (a ? ' data-action="' + a + '" role="button" tabindex="0"' : '') + '><b>' + v + '</b><small>' + k + '</small></div>').join('') + '</div>'
const now = () => Date.now() - skew
const nl = (v, d = 0) => Number(v).toLocaleString(LOC, { minimumFractionDigits: d, maximumFractionDigits: d })
const clock = d => d.toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' })
const stamp = d => d.toLocaleDateString(LOC, { day: 'numeric', month: 'short' })
const days = ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo']
const dayId = d => (d.getDay() + 6) % 7
const duration = s => Math.floor(s / 60) + ':' + String(Math.floor(s) % 60).padStart(2, '0')

// ---------- Kamers en kaart (uit Valetudo) ----------
const segments = () => S?.robot.segments || []
const roomName = id => segments().find(x => x.id === id)?.name || 'Kamer ' + id
const names = (ids, run) => run?.names ? run.names.join(', ') : ids ? ids.map(roomName).join(', ') : 'Hele woning'
const summary = ids => !ids ? 'Hele woning' : !ids.length ? 'Niets gekozen' : ids.length === 1 ? roomName(ids[0]) : ids.length === segments().length ? 'Alle kamers' : ids.length + ' kamers'
const selected = () => {
  const ok = segments().map(x => x.id)
  return (ui.sel || []).filter(id => ok.includes(id))
}

// Haal de kaart op zodra de server een nieuwe versie meldt.
function syncMap() {
  const v = S?.robot.mapVersion
  if (!v || ui.map?.version === v || ui.mapLoading === v) return
  ui.mapLoading = v
  call('GET', '/api/map').then(m => { ui.map = m; ui.mapLoading = ''; requestRender() }).catch(() => { ui.mapLoading = '' })
}

// Tekent de Valetudo-kaart in Sage-stijl. sel: gekozen segmenten; opts.click: kamers aanklikbaar; opts.live: robot, pad en station tonen.
function mapSvg(sel, opts = {}) {
  const m = ui.map
  if (!m) return `<div class="mapEmpty">${icon('map')}<p>${safe(S.robot.mapError || (S.robot.connected ? 'Kaart laden…' : 'Robot niet verbonden'))}</p></div>`
  const rot = opts.rot ?? S.settings.mapRotation ?? 0
  const [bx, by, bw, bh] = m.box
  const cx = bx + bw / 2, cy = by + bh / 2
  const side = rot % 180 !== 0
  const vb = side ? [cx - bh / 2, cy - bw / 2, bh, bw] : [bx, by, bw, bh]
  const unit = Math.max(bw, bh) / 100
  const order = segments().map(x => x.id)
  const robot = opts.live !== false ? (S.robot.position || m.robot) : null
  const active = S.robot.session?.rooms || []
  const segs = m.segments.map(g => {
    const on = sel.includes(g.id)
    const hue = order.indexOf(g.id) % 6
    const cls = 'seg c' + (hue < 0 ? 0 : hue) + (on ? ' on' : '') + (active.includes(g.id) ? ' busy' : '')
    const attrs = opts.click ? `role="button" tabindex="0" aria-pressed="${on}" data-action="segsel:${g.id}" aria-label="${safe(roomName(g.id))}"` : ''
    return `<g class="${cls}" ${attrs}><path d="${g.path}"/></g>`
  }).join('')
  const labels = m.segments.map(g => {
    const on = sel.includes(g.id)
    return `<g class="label${on ? ' on' : ''}" transform="translate(${g.cx} ${g.cy}) rotate(${-rot})">
 ${on ? `<g transform="translate(0 ${-unit * 5.2})"><circle r="${unit * 2.6}"/><path d="M${-unit * 1.2} 0l${unit * .9} ${unit * .9} ${unit * 1.8}-${unit * 1.8}" fill="none" stroke-width="${unit * .7}"/></g>` : ''}
 <text font-size="${unit * 3.6}" dy="${unit * 1.2}">${safe(roomName(g.id))}</text></g>`
  }).join('')
  const charger = m.charger ? `<g class="charger" transform="translate(${m.charger.x} ${m.charger.y}) rotate(${-rot})"><rect x="${-unit * 2.4}" y="${-unit * 2.4}" width="${unit * 4.8}" height="${unit * 4.8}" rx="${unit * 1.2}"/><path d="M${unit * .3} ${-unit * 1.6}l${-unit * 1.3} ${unit * 1.9}h${unit * 1.4}l${-unit * .7} ${unit * 1.5}" fill="none" stroke-width="${unit * .5}"/></g>` : ''
  const bot = robot ? `<g class="bot" transform="translate(${robot.x} ${robot.y}) rotate(${robot.angle || 0})"><circle r="${unit * 3.4}"/><circle class="tower" cy="${unit * .6}" r="${unit * 1.2}"/><path d="M${-unit * 2.4} ${-unit * 1.6}h${unit * 4.8}" stroke-width="${unit * .45}"/></g>` : ''
  return `<svg class="vmap" viewBox="${vb.join(' ')}" xmlns="http://www.w3.org/2000/svg" aria-label="Kaart van Valetudo">
 <g transform="rotate(${rot} ${cx} ${cy})">
 ${m.floor ? `<path class="floorLayer" d="${m.floor}"/>` : ''}${segs}
 ${m.nogo.map(z => `<path class="nogo" d="${z.d}" stroke-width="${unit * .5}"/>`).join('')}
 ${m.wall ? `<path class="wallLayer" d="${m.wall}"/>` : ''}
 ${m.vwalls.map(w => `<path class="vwall" d="${w}" stroke-width="${unit * .7}"/>`).join('')}
 ${opts.live !== false && m.path ? `<path class="trail" d="${m.path}" stroke-width="${unit * .4}"/>` : ''}
 ${charger}${bot}${labels}</g></svg>`
}

// ---------- Labels ----------
const statusLabels = { docked: 'In station', idle: 'Gereed', cleaning: 'Bezig', paused: 'Gepauzeerd', returning: 'Op weg naar station', moving: 'Onderweg', error: 'Fout', manual_control: 'Handmatige bediening', charging: 'Opladen' }
const fanLabels = { off: 'Uit', min: 'Minimaal', low: 'Stil', medium: 'Standaard', high: 'Sterk', max: 'Max', turbo: 'Turbo', custom: 'Aangepast' }
const waterLabels = { off: 'Uit', min: 'Minimaal', low: 'Weinig', medium: 'Gemiddeld', high: 'Veel', max: 'Maximaal', custom: 'Aangepast' }
const presetLabel = (type, v) => !v ? 'Huidige stand' : (type === 'fan' ? fanLabels : waterLabels)[v] || v[0].toUpperCase() + v.slice(1).replace(/_/g, ' ')
const consumableLabels = { 'brush:main': 'Hoofdborstel', 'brush:side_right': 'Zijborstel', 'brush:side_left': 'Zijborstel links', 'filter:main': 'Filter', 'sensor:all': 'Sensoren', 'mop:main': 'Dweil', 'detergent:main': 'Schoonmaakmiddel', 'bin:main': 'Stofzak' }
const imageNames = { island: 'Kookeiland', coffee: 'Koffiecorner', table: 'Eettafel', patio: 'Pui' }

function lampImage(l) {
  const set = S.settings.lampImages[l.id]
  if (set) return set
  const n = (l.name + ' ' + l.id).toLowerCase()
  return /eiland|island|keuken/.test(n) ? 'island' : /koffie|coffee/.test(n) ? 'coffee' : /pui|tuin|patio|buiten/.test(n) ? 'patio' : 'table'
}
// Benadering van de lichtkleur bij een kleurtemperatuur, voor het icoon.
const kelvinColor = k => k < 2700 ? '#ffb45c' : k < 3500 ? '#ffc977' : k < 4500 ? '#ffe2a8' : k < 5500 ? '#fff1d6' : '#eef4ff'
const lampStatus = l => l.state === 'unavailable' ? 'Offline' : l.state === 'on' ? 'Aan' + (l.brightness != null && l.dim ? ' · ' + l.brightness + '%' : '') : l.state === 'off' ? 'Uit' : l.state

function sensorText(s, kind) {
  if (!s) return '—'
  const v = Number(s.value)
  if (['unavailable', 'unknown'].includes(s.state) || s.value === null || Number.isNaN(v)) return '—'
  const u = s.unit
  if (kind === 'power' || kind === 'solar') {
    const w = u === 'kW' ? v * 1000 : u === 'W' ? v : null
    if (w === null) return nl(v, 1) + ' ' + safe(u)
    return Math.abs(w) >= 1000 ? nl(w / 1000, 1) + ' kW' : nl(w) + ' W'
  }
  return nl(v, Math.abs(v) < 100 && v % 1 ? 1 : 0) + ' ' + safe(u)
}

// ---------- Server ----------
async function call(method, path, body) {
  const res = await fetch(path, { method, headers: { 'X-Sage': '1', 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store', credentials: 'same-origin' })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && data.login) { ui.login = true; render(); throw Error('Aanmelden vereist') }
  if (!res.ok) throw Error(data.error || 'Serverfout ' + res.status)
  return data
}

async function act(key, fn, okText) {
  if (ui.busy) return
  ui.busy = key
  render()
  try {
    await fn()
    if (okText) toast(okText)
  } catch (e) {
    if (e.message !== 'Aanmelden vereist') toast(e.message, 'error')
  } finally {
    ui.busy = ''
    render()
  }
}

function toast(text, kind = 'ok') {
  ui.toast = { text, kind }
  clearTimeout(toast.t)
  toast.t = setTimeout(() => { ui.toast = null; requestRender() }, kind === 'error' ? 7000 : 3500)
  render()
}

let source = null
async function boot() {
  ui.teamCatchup = true; ui.bellCatchup = true
  try {
    const res = await fetch('/api/state', { cache: 'no-store' })
    if (res.status === 401) { ui.login = true; render(); return }
    receive(await res.json())
  } catch { ui.offline = true; render(); setTimeout(boot, 5000); return }
  loadNav()
  source?.close()
  source = new EventSource('/api/stream')
  let lost = null
  source.onmessage = e => { clearTimeout(lost); if (ui.offline) { ui.offline = false } ; receive(JSON.parse(e.data)) }
  source.onerror = () => { ui.teamCatchup = true; ui.bellCatchup = true; clearTimeout(lost); lost = setTimeout(() => { ui.offline = true; render() }, 4000) }
}

function receive(data) {
  S = data
  rememberBri()
  skew = Date.now() - data.now
  ui.login = false
  syncMap()
  teamTick()
  bellTick()
  camForget()
  houseReceive()
  requestRender()
}

// Niet opnieuw opbouwen terwijl iemand scrolt, aanraakt, sleept of typt; daarna alsnog.
let scrollIdle = 0, touching = false, pointerDown = false, flushTimer = null
const userBusy = () => ui.dragging || pointerDown || touching || Date.now() < scrollIdle || !!document.activeElement?.matches?.('input:not([type=range]),select')
function requestRender() {
  if (userBusy()) { ui.dirty = true; clearTimeout(flushTimer); flushTimer = setTimeout(flushDirty, 500); return }
  render()
}
function flushDirty() {
  if (!ui.dirty) return
  if (userBusy()) { clearTimeout(flushTimer); flushTimer = setTimeout(flushDirty, 400); return }
  render()
}

// ---------- Agenda (ontwerp 'Agenda v2'): Vandaag-regel bij Favorieten, tijdlijn per week, lesrooster ----------
// Alleen lezen uit Home Assistant via de server (/api/agenda). Titels en locaties altijd als tekst (safe).
const CAL_COLORS = ['#91d6ff', '#ffac8b', '#9ddab7', '#e3b6ff', '#ffd479', '#ff9fb8', '#b5c0ff', '#c9c2cf']
const NAV_DEVICES = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><rect x="2.25" y="2.25" width="7.5" height="7.5" rx="2.35"/><rect x="14.25" y="2.25" width="7.5" height="7.5" rx="2.35"/><rect x="2.25" y="14.25" width="7.5" height="7.5" rx="2.35"/><rect x="14.25" y="14.25" width="7.5" height="7.5" rx="2.35"/></svg>'
ui.ag = { weeks: {}, loading: {}, errors: {}, date: null, hidden: store.get('agHidden', []), school: null, event: null, swipe: null, swipedAt: 0 }
const agZone = () => S.ha.zone || 'Europe/Amsterdam'
const agNow = () => agLocal(now(), agZone())
const agConfigs = () => S.settings.calendars || []
const agCfg = id => agConfigs().find(c => c.id === id)
function agLoad(date, force) {
  if (!S?.ha.connected || !agConfigs().length) return
  const mon = agMonday(date), w = ui.ag.weeks[mon]
  if (ui.ag.loading[mon]) return
  if (!force && w && w.rev === S.ha.agendaRev && now() - w.at < 5 * 60000) return
  if (!force && !w && ui.ag.errors[mon] && now() - ui.ag.errors[mon].at < 30000) return
  ui.ag.loading[mon] = true
  const rev = S.ha.agendaRev
  call('GET', '/api/agenda?from=' + mon)
    .then(d => { ui.ag.weeks[mon] = { ...d, at: now(), rev }; delete ui.ag.errors[mon] })
    .catch(e => { ui.ag.errors[mon] = { text: e.message, at: now() } })
    .finally(() => { delete ui.ag.loading[mon]; requestRender() })
}
// Eén dag: status (loading/error/ok), de afspraken en welke bronnen ontbreken. Nooit een lege dag bij uitval.
function agDay(date, filtered = true) {
  const mon = agMonday(date), w = ui.ag.weeks[mon], cfg = agConfigs()
  if (!w) return { state: ui.ag.errors[mon] && !ui.ag.loading[mon] ? 'error' : 'loading', list: [], failed: cfg }
  const response = Object.fromEntries(w.sources.filter(s => !s.error).map(s => [s.id, { events: s.events }]))
  const usable = cfg.filter(c => response[c.id]), failed = cfg.filter(c => !response[c.id])
  const { events } = agFromResponse(response, usable, date, w.zone)
  const shown = usable.filter(c => !filtered || !ui.ag.hidden.includes(c.id)).map(c => c.id)
  return { state: usable.length ? 'ok' : 'error', list: agDaily(events, date, shown), failed, filteredAll: filtered && usable.length > 0 && !shown.length }
}
function agTodayText() {
  if (!agConfigs().length) return 'Kies welke agenda\'s je wilt zien'
  if (!S.ha.connected) return 'Agenda niet bereikbaar'
  const n = agNow()
  agLoad(n.date)
  const d = agDay(n.date, false)
  if (d.state === 'loading') return 'Agenda laden…'
  if (d.state === 'error') return 'Agenda niet bereikbaar'
  return agSummary(d.list, n.time)
}
function agRow() {
  const text = agTodayText(), to = agConfigs().length ? 'go:agenda' : 'go:agendaset'
  // Kaart in dezelfde stijl als de muziekkaart: datumblokje, Vandaag + samenvatting, pijl.
  const n = new Date(), mon = n.toLocaleDateString(LOC, { month: 'short', timeZone: agZone() }).replace('.', ''), day = n.toLocaleDateString(LOC, { day: 'numeric', timeZone: agZone() })
  return `<div class="musicCard agCard">${button(to, 'Vandaag, ' + text + '. Agenda openen', `<span class="mcArt agDay" aria-hidden="true"><small>${safe(mon)}</small><b>${safe(day)}</b></span><span class="mcText"><b>Vandaag</b><small>${safe(text)}</small></span>`, 'mcOpen')}${button(to, 'Agenda openen', icon('arrow'), 'mcBtn')}</div>`
}
const agLabel = (date, opts = { weekday: 'long', day: 'numeric', month: 'long' }) => { const s = new Date(date + 'T12:00Z').toLocaleDateString(LOC, { ...opts, timeZone: 'UTC' }); return s[0].toUpperCase() + s.slice(1) }
// Herkenbaar icoon op basis van soort of titel; anders een kalender.
const AG_ICON = [[/school|proefwerk|huiswerk|toets|ouderavond|rapport|mentor/i, 'school'], [/tandarts|dokter|huisarts|arts\b|ziekenhuis|fysio|orthodont/i, 'doctor'], [/sport|training|voetbal|hockey|taekwondo|judo|zwem|gym|tennis|turnen|atletiek|fitness/i, 'sport'],
  [/dans|ballet|muziek|piano|gitaar|zang|koor|band/i, 'music'], [/verjaardag|jarig|feest/i, 'cake'], [/vakantie|vlucht|reis|vliegveld/i, 'plane'], [/\bwerk\b|vergadering|meeting|kantoor/i, 'work'],
  [/bezorg|pakket|postnl|dhl/i, 'package'], [/psv|ajax|feyenoord|wedstrijd|competitie/i, 'trophy'], ]
// Bezorgagenda's (PostNL, DHL, …) hebben de afzender als titel ("Kiwi Electronics B.V."): kijk dan naar de agenda zelf.
const AG_PARCEL = /postnl|dhl|dpd|\bups\b|\bgls\b|bezorg|pakket|parcel/i
const agIcon = e => e.kind === 'school' ? 'school' : AG_PARCEL.test((e.source || '') + ' ' + (agCfg(e.source)?.name || '')) ? 'package' : (AG_ICON.find(([r]) => r.test(e.title)) || [0, 'calendar'])[1]
function agHead(h1, back = 'back', filter = true) {
  return `<div class="lightsHead pageHead agHead">${button(back, 'Terug', icon('chevl'), 'agBtn')}<h1>${safe(h1)}</h1>${filter ? button('modal:agfilter', 'Agenda\'s filteren', icon('sliders'), 'agBtn' + (ui.ag.hidden.some(id => agCfg(id)) ? ' on' : '')) : '<span class="agBtnGap"></span>'}</div>`
}
const agFrame = (head, html) => `<div class="phone lightsPage agendaPage hasnav"><div ${ui.modal ? 'inert' : ''}><div class="scroll">${head}${banner()}${html}</div>${nav('agenda')}</div>${overlay()}</div>`
function agendaPage() {
  const n = agNow(), date = ui.ag.date || n.date, today = date === n.date
  // Vijf dagen in beeld: standaard gisteren t/m overmorgen+1; de geselecteerde dag valt altijd binnen het venster.
  let start = ui.ag.start
  if (!start || date < start || date > agAddDate(start, 4)) start = ui.ag.start = agAddDate(date, -1)
  const days = [0, 1, 2, 3, 4].map(i => agAddDate(start, i))
  for (const m of new Set(days.map(agMonday))) agLoad(m)
  agLoad(date); if (!today) agLoad(n.date)
  let html = `<div class="agDate"><h2 aria-live="polite">${safe(agLabel(date))}</h2>${today ? '' : button('agtoday', 'Naar vandaag', 'Vandaag', 'agToday')}</div>`
  const short = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za']
  html += `<div class="agWeekWrap">${button('agweek:-5', 'Vorige vijf dagen', icon('chevl'), 'agBtn')}<div class="agWeek" role="group" aria-label="${safe(agLabel(days[0], { day: 'numeric', month: 'long' }) + ' tot en met ' + agLabel(days[4], { day: 'numeric', month: 'long' }))}">` + days.map(d => {
    const info = agDay(d), busy = info.state === 'ok' && info.list.length
    return `<button data-action="agday:${d}" aria-label="${safe(agLabel(d))}${d === n.date ? ', vandaag' : ''}${busy ? ', ' + info.list.length + (info.list.length === 1 ? ' afspraak' : ' afspraken') : ''}" aria-pressed="${d === date}" class="${busy ? 'busy' : ''} ${d === n.date ? 'now' : ''}">${short[new Date(d + 'T12:00Z').getUTCDay()]}<b>${Number(d.slice(-2))}</b></button>`
  }).join('') + `</div>${button('agweek:5', 'Volgende vijf dagen', icon('arrow'), 'agBtn')}</div>`
  if (!agConfigs().length) return agFrame(agHead('Agenda'), html + `<div class="agEmpty"><p>Er zijn nog geen agenda's gekoppeld.</p>${button('go:agendaset', 'Agenda\'s kiezen', 'Agenda\'s kiezen', 'primary')}</div>`)
  const d = agDay(date)
  if (!S.ha.connected) html += '<div class="agEmpty" role="status">Home Assistant is niet verbonden. De agenda kan nu niet worden opgehaald.</div>'
  else if (d.state === 'loading') html += '<div class="agEmpty" role="status">Agenda laden…</div>'
  else if (d.state === 'error') html += `<div class="agEmpty" role="alert"><p>De agenda is nu niet bereikbaar. Dat betekent niet dat er niets gepland staat.</p>${button('agretry', 'Opnieuw proberen', 'Opnieuw proberen', 'primary')}</div>`
  else {
    if (d.failed.length) html += `<p class="agWarn" role="status">Niet bijgewerkt: ${safe(d.failed.map(c => c.name || c.id).join(', '))}. De andere agenda's zijn wel actueel.</p>`
    if (d.filteredAll) html += `<div class="agEmpty">Alle agenda's zijn uitgefilterd.</div>`
    else if (!d.list.length) html += '<div class="agEmpty">Geen afspraken op deze dag.</div>'
    else html += '<ol class="agLine">' + d.list.map((e, i) => {
      const c = agCfg(e.source) || {}, school = e.kind === 'school', live = today && agOngoing(e, n.time)
      const sub = school ? (e.cancelled ? 'Alle lessen vervallen' : 'Tot ' + e.end) : e.allDay ? 'Hele dag' : (c.person || c.name || '')
      const when = e.allDay ? 'Hele dag' : e.start + (school ? '' : ' tot ' + e.end)
      const label = [when, e.title, e.allDay ? '' : sub, c.name && c.name !== sub ? c.name : '', live ? 'nu bezig' : ''].filter(Boolean).join(', ')
      return `<li>${button('agopen:' + i, label, `<time>${e.allDay ? 'Dag' : e.start}</time><i class="agDot" style="--c:${c.color || '#c9c2cf'}"></i><span class="agEvent${live ? ' live' : ''}">${icon(agIcon(e))}<span><b>${safe(e.title)}</b><small>${safe(sub)}</small></span>${school && c.name ? `<em>${safe(c.name)}</em>` : ''}</span>`, 'agItem')}</li>`
    }).join('') + '</ol>'
  }
  return agFrame(agHead(today ? 'Vandaag' : 'Agenda'), html)
}
function agSchoolPage() {
  const s = ui.ag.school, n = agNow()
  if (!s) return agendaPage()
  const c = agCfg(s.source) || {}, d = agDay(s.date, false)
  const e = d.list.find(x => x.kind === 'school' && x.source === s.source && x.person === s.person)
  let html = `<p class="agSub">${safe(s.person)} · ${safe(agLabel(s.date, { weekday: 'short', day: 'numeric', month: 'long' }))}</p>`
  if (!e) html += `<div class="agEmpty" role="status">${d.state === 'loading' ? 'Rooster laden…' : d.state === 'error' ? 'Het rooster is nu niet bereikbaar.' : 'Geen lessen op deze dag.'}</div>`
  else {
    html += `<div class="agSchool"><div><b>${e.cancelled ? 'Lesvrij' : safe(e.end)}</b><span>${e.cancelled ? 'Alle lessen vervallen' : 'Uit school'}</span></div>${icon('bag')}</div><h3 class="agH3">Lesrooster</h3><ol class="agLessons">`
    html += e.lessons.map(l => {
      const cur = s.date === n.date && agOngoing(l, n.time)
      return `<li class="${cur ? 'now' : ''}${l.cancelled ? ' off' : ''}" aria-label="${safe(l.start + ' tot ' + l.end + ', ' + l.title + (l.cancelled ? ', uitval' : l.place ? ', lokaal ' + l.place : '') + (cur ? ', nu bezig' : ''))}"><time>${safe(l.start)}</time>${l.cancelled ? `<s>${safe(l.title)}</s><span class="agCancel">Uitval</span>` : `<b>${safe(l.title)}</b><span>${safe(l.place)}</span>`}</li>`
    }).join('') + '</ol>'
  }
  return agFrame(agHead(c.name || 'Rooster', 'back', false), html)
}
function agEventSheet() {
  const e = ui.ag.event
  if (!e) return ''
  const c = agCfg(e.source) || {}
  return `<header><h3>${safe(e.title)}</h3>${button('close', 'Sluiten', icon('close'))}</header><div class="agDetail"><p><b>${safe(agLabel(e.date))}</b><br>${e.allDay ? 'Hele dag' : safe(e.start + ' – ' + (e.end === '24:00' ? '24:00' : e.end))}</p>
 <p><i class="agDot" style="--c:${c.color || '#c9c2cf'}"></i>${safe(c.name || '')}${c.person ? ' · ' + safe(c.person) : ''}</p>${e.place ? `<p>${safe(e.place)}</p>` : ''}</div>`
}
function agFilterSheet() {
  return `<header><h3>Agenda's</h3>${button('close', 'Sluiten', icon('close'))}</header>` + agConfigs().map(c => {
    const on = !ui.ag.hidden.includes(c.id)
    return button('agfilt:' + c.id, (c.name || c.id) + (on ? ' verbergen' : ' tonen'), `<i class="agDot" style="--c:${c.color}"></i><div>${safe(c.name || c.id)}${c.person ? `<small>${safe(c.person)}</small>` : ''}</div>` + (on ? icon('check') : ''), 'choice ' + (on ? 'picked' : ''), 'aria-pressed="' + on + '"')
  }).join('') + line('go:agendaset', 'settings', 'Agenda\'s koppelen', 'Naam, kleur, persoon en soort')
}
function agendaSetPage() {
  const f = ui.form
  let html = title('Agenda\'s', 'Kies welke agenda\'s uit Home Assistant in Sage Home verschijnen. Sage Home leest alleen; er verandert niets in je agenda.')
  if (!S.ha.connected) html += '<p class="warn">Home Assistant niet verbonden.</p>'
  else if (!S.ha.calendars.length) html += '<p class="notice">Geen agenda\'s gevonden in Home Assistant.</p>'
  else html += S.ha.calendars.map(cal => {
    const c = f.cals[cal.id], on = !!c, k = safe(cal.id)
    let h = `<div class="box agSet">${button('agcal:' + cal.id, cal.name + (on ? ' niet meer gebruiken' : ' gebruiken'), `<div>${safe(cal.name)}<small>${k}</small></div><span class="agSwitch" aria-hidden="true"></span>`, 'agSetHead', 'aria-pressed="' + on + '"')}`
    if (on) h += `<label class="selectRow">Naam<input type="text" maxlength="30" data-field="agf:${k}:name" value="${safe(c.name)}" autocomplete="off"></label>
 <label class="selectRow">Persoon<input type="text" maxlength="30" data-field="agf:${k}:person" value="${safe(c.person)}" placeholder="Optioneel" autocomplete="off"></label>
 <label class="selectRow">Soort<select data-field="agf:${k}:type"><option value="calendar" ${c.type !== 'magister' ? 'selected' : ''}>Agenda</option><option value="magister" ${c.type === 'magister' ? 'selected' : ''}>Schoolrooster (Magister)</option></select></label>
 ${c.type === 'magister' && !c.person ? '<p class="warn small">Vul een persoon in, dan worden de lessen samengevoegd tot één schooldag.</p>' : ''}
 <div class="agColors" role="radiogroup" aria-label="Kleur voor ${safe(c.name || cal.name)}">${CAL_COLORS.map((col, i) => `<button role="radio" data-action="agcol:${k}:${col}" aria-checked="${c.color === col}" aria-label="Kleur ${i + 1}" style="--c:${col}"></button>`).join('')}</div>`
    return h + '</div>'
  }).join('')
  html += button('saveCals', 'Opslaan', ui.busy === 'saveCals' ? 'Opslaan…' : 'Opslaan', 'primary', ui.busy || !S.ha.connected ? 'disabled' : '')
  return frame('', topbar('Agenda\'s'), html, 'more')
}

// ---------- Schermen ----------
// ---------- Menubalk per gebruiker (ontwerp 'Muziek en menu') ----------
// Thuis links en Meer rechts vast; daartussen nul tot drie gekozen knoppen (per aanmelding bewaard via /api/nav).
const NAV_MUSIC = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-3v13M9 18a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M21 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0"/></svg>'
const NAV_ITEMS = {
  devices: { page: 'lights', label: 'Apparaten', glyph: () => NAV_DEVICES },
  music: { page: 'music', label: 'Muziek', glyph: () => NAV_MUSIC },
  energy: { page: 'energy', label: 'Energie', glyph: () => icon('bolt') },
  vacuum: { page: 'robot', label: 'Stofzuiger', glyph: () => NAV_ROBOT },
  calendar: { page: 'agenda', label: 'Agenda', glyph: () => icon('calendar') },
  climate: { page: 'lights', label: 'Klimaat', glyph: () => CLIM_SVG.heat }
}
const NAV_DEFAULT = ['devices', 'music', 'energy']
ui.nav = { items: null, draft: null, saving: false, error: '' }
// Alleen modules die er zijn: stofzuiger met Valetudo, klimaat met klimaatapparaten. De rest is altijd bruikbaar.
const navAvailable = k => !!NAV_ITEMS[k] && (k !== 'vacuum' || S?.robot.configured) && (k !== 'climate' || (S?.ha.climates || []).some(c => !c.hidden))
function navChoices() {
  const list = ui.page === 'navedit' && ui.nav.draft ? ui.nav.draft : ui.nav.items || NAV_DEFAULT
  return list.filter(navAvailable)
}
const navDock = () => ['home', ...navChoices(), 'more']
// Pagina → menuknop; een verborgen route markeert Meer.
function navKeyOf(page) {
  const dock = navDock()
  const k = page === 'home' ? 'home' : page === 'more' ? 'more'
    : page === 'lights' || page === 'room' || page === 'light' ? (ui.lightFilter === 'climate' && dock.includes('climate') ? 'climate' : 'devices')
    : page === 'music' ? 'music' : page === 'energy' ? 'energy' : page === 'robot' ? 'vacuum' : page === 'agenda' || page === 'agschool' ? 'calendar' : 'more'
  return dock.includes(k) ? k : 'more'
}
const navX = (key, dock = navDock()) => { const i = dock.indexOf(key), w = 340 / dock.length; return i < 0 ? null : w / 2 + i * w }
function nav(active) {
  const unread = S ? S.events.filter(e => e.at > S.read && e.kind !== 'info').length : 0
  const dock = navDock(), cur = navKeyOf(active)
  const lit = S && S.ha.connected ? S.ha.lights.filter(l => !l.hidden && l.state === 'on').length : 0
  const badge = { more: unread ? ['badge', unread, unread + ' nieuwe meldingen'] : null, devices: lit ? ['badge lit', lit, lit + (lit === 1 ? ' lamp aan' : ' lampen aan')] : null }
  const x = navX(cur, dock)
  if (navAnim.x === null && x !== null) navAnim.x = navAnim.to = x
  if (navAnim.n !== dock.length) { navAnim.n = dock.length; if (x !== null) navAnim.x = navAnim.to = x }
  const d = navAnim.x === null ? null : drop(navAnim.x, navAnim.x, 1)
  const blob = `<svg class="liquid" viewBox="0 0 340 64" preserveAspectRatio="none" aria-hidden="true"><path${d ? ` d="${d.path}" transform="${d.transform}"` : ''}/></svg>`
  const labels = navLabels()
  return `<nav aria-label="Hoofdmenu" class="${[labels ? '' : 'nolabels', cur === 'energy' ? 'atEnergy' : ''].join(' ').trim()}" style="--n:${dock.length}">` + blob + dock.map(k => {
    const b = badge[k], item = NAV_ITEMS[k]
    const label = k === 'home' ? 'Thuis' : k === 'more' ? 'Meer' : item.label
    const glyph = k === 'home' ? NAV_HOME : k === 'more' ? icon('more') : item.glyph()
    return button('nav:' + k, label + (b ? ', ' + b[2] : ''), glyph + (labels ? `<small aria-hidden="true">${label}</small>` : '') + (b ? `<em class="${b[0]}">${b[1]}</em>` : ''), cur === k ? 'chosen' : '', cur === k ? 'aria-current="page"' : '')
  }).join('') + '</nav>'
}
// Namen onder de menuknoppen: één algemene instelling; tijdens Menu aanpassen het concept.
const navLabels = () => ui.page === 'navedit' && ui.nav.labelsDraft != null ? ui.nav.labelsDraft : S?.settings?.navLabels !== false
function loadNav() {
  call('GET', '/api/nav').then(r => { ui.nav.items = Array.isArray(r.items) ? r.items : NAV_DEFAULT; render() }).catch(() => { ui.nav.items ||= NAV_DEFAULT })
}

// Lachend huisje (Thuis) en lachende robot (Stofzuiger): gevuld met uitsparingen (evenodd), kleur via currentColor.
const NAV_HOME = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M9.8 2.35 Q12 .58 14.2 2.35 L20.36 7.29 Q22 8.6 22 10.64 V18.95 Q22 22.5 18.45 22.5 H5.55 Q2 22.5 2 18.95 V10.64 Q2 8.6 3.64 7.29 Z M7.44 17.27 C9.82 19.93 14.18 19.93 16.56 17.27 A.96 .96 0 0 0 15.14 15.98 C13.57 17.76 10.43 17.76 8.86 15.98 A.96 .96 0 0 0 7.44 17.27Z"/></svg>'
const NAV_ROBOT = '<svg aria-hidden="true" class="vacuum-icon" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><ellipse cx="12" cy="5.6" rx="3.15" ry="1.45"/><path d="M7.75 5.85v1.1c0 3.15 8.5 3.15 8.5 0v-1.1C20.1 6.4 22.8 7.77 22.8 9.3c0 2.26-5.3 3.68-10.8 3.68S1.2 11.56 1.2 9.3c0-1.53 2.7-2.9 6.55-3.45Z"/><path fill-rule="evenodd" d="M1 11.5c4.2 3.78 17.8 3.78 22 0v3.28c0 2.48-5.1 4.22-11 4.22S1 17.26 1 14.78Zm7.67 4.15a.7.7 0 0 0 .4.91 8.3 8.3 0 0 0 5.86 0 .7.7 0 1 0-.5-1.31 6.9 6.9 0 0 1-4.86 0 .7.7 0 0 0-.9.4Z"/><path d="m4.2 17.12-2.48 2.24m2.8-2.17.86 2.96" fill="none" stroke="currentColor" stroke-width="1.43" stroke-linecap="round"/></svg>'
// Paarse selectie die in 420 ms naar de nieuwe tab vloeit (vorm uit het ontwerp). De positie leeft buiten de DOM,
// zodat een nieuwe weergave of een onderbroken beweging verder gaat vanaf waar de selectie nu is.
const navAnim = { x: null, to: null, raf: 0, n: 0 }
function drop(a, b, t) {
  const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x) }
  const x = a + (b - a) * ease(t / .86), dir = Math.sign(b - a)
  const p = Math.sin(Math.PI * ease(t / .94)), stretch = Math.min(40, Math.abs(a - b) * .5) * p
  const r = 28 - 6 * p, h = 26 - 4 * p, k = 26 - 17 * p
  const l = x - stretch * .55, m = x - stretch * .16
  const f = n => +n.toFixed(2)
  return { x, path: `M${f(x + r)} 0 C${f(x + r)} ${f(-h * .67)} ${f(x + r * .5)} ${f(-h)} ${f(x)} ${f(-h)} C${f(m)} ${f(-h)} ${f(l)} ${f(-k)} ${f(l - 5)} ${f(-k)} C${f(l - 18)} ${f(-k)} ${f(l - r)} ${f(-k * .65)} ${f(l - r)} 0 C${f(l - r)} ${f(k * .65)} ${f(l - 18)} ${f(k)} ${f(l - 5)} ${f(k)} C${f(l)} ${f(k)} ${f(m)} ${f(h)} ${f(x)} ${f(h)} C${f(x + r * .5)} ${f(h)} ${f(x + r)} ${f(h * .67)} ${f(x + r)} 0Z`, transform: `translate(${f(x)} 32) scale(${dir || 1} 1) translate(${f(-x)} 0)` }
}
function moveNav(key) {
  const target = navX(key)
  if (target === null) return
  if (navAnim.to === target) return
  cancelAnimationFrame(navAnim.raf)
  const from = navAnim.x ?? target, start = performance.now()
  navAnim.to = target
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const frame = time => {
    const t = reduce || from === target ? 1 : Math.min(1, Math.max(0, (time - start) / 420))
    const d = drop(from, target, t)
    navAnim.x = d.x
    const p = main.querySelector('nav .liquid path')
    if (p) { p.setAttribute('d', d.path); p.setAttribute('transform', d.transform) }
    if (t < 1) navAnim.raf = requestAnimationFrame(frame)
  }
  frame(start)
}
const topbar = (label, back = true, sub = '') => `<header>${back ? button('back', 'Terug', icon('back')) : '<i></i>'}<b>${label}${sub ? '<small>' + sub + '</small>' : ''}</b>${button('go:more', 'Instellingen', icon('settings'))}</header>`

function banner() {
  const out = []
  if (ui.offline) out.push(['Geen verbinding met de Sage Home-server', ''])
  else {
    if (S.ha.configured && !S.ha.connected) out.push(['Home Assistant: ' + S.ha.error, 'go:connections'])
    if (S.robot.configured && !S.robot.connected) out.push(['Robot: ' + S.robot.error, 'go:connections'])
  }
  return out.map(([t, a]) => a ? button(a, t, icon('link') + '<div>' + safe(t) + '</div>', 'banner') : '<div class="banner" role="status">' + icon('link') + '<div>' + safe(t) + '</div></div>').join('')
}

const SKY = { day: '#9fc5f1', night: '#a35aac' }

// ---------- Weer ----------
const WX = { sunny: ['clear', 'Zonnig'], 'clear-night': ['clear', 'Helder'], partlycloudy: ['cloudy', 'Half bewolkt'], cloudy: ['cloudy', 'Bewolkt'], windy: ['cloudy', 'Winderig'], 'windy-variant': ['cloudy', 'Winderig'], rainy: ['rain', 'Regen'], drizzle: ['rain', 'Motregen'], pouring: ['rain', 'Zware regen'], lightning: ['storm', 'Onweer'], 'lightning-rainy': ['storm', 'Onweersbuien'], hail: ['storm', 'Hagel'], exceptional: ['storm', 'Extreem weer'], snowy: ['snow', 'Sneeuw'], 'snowy-rainy': ['snow', 'Natte sneeuw'], fog: ['fog', 'Mist'] }
const wxKind = c => WX[c]?.[0] || 'cloudy'
const wxLabel = c => WX[c]?.[1] || 'Onbekend'
const WXP = {
  sun: 'M16 12a4 4 0 1 1-8 0a4 4 0 1 1 8 0M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41',
  moon: 'M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401',
  cloud: 'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9',
  rain: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242M16 14v6M8 14v6M12 16v6',
  snow: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242M8 15h.01M8 19h.01M12 17h.01M12 21h.01M16 15h.01M16 19h.01',
  storm: 'M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973M13 12l-3 5h4l-3 5',
  fog: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242M16 17H7M17 21H9',
  wind: 'M12.8 19.6A2 2 0 1 0 14 16H2M17.5 8a2.5 2.5 0 1 1 2 4H2M9.8 4.4A2 2 0 1 1 11 8H2',
  drops: 'M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05M12.56 6.6A11 11 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97',
  thermo: 'M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z',
  drop: 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z',
  cal: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  clock: 'M12 6v6l4 2M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0'
}
const svgPath = (d, w = 2) => `<span class="wxi" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg></span>`
// Weericoon naast de buitentemperatuur (ontwerp 'Weericonen'): eigen SVG per Home Assistant-conditie, als afbeelding
// zodat de kleurverlopen blijven en Lucide-stijlen er niet aan zitten. Nacht volgt de zon, niet het thema.
const WX_ICON = { sunny: 'Zonnig', 'clear-night': 'Heldere nacht', partlycloudy: 'Halfbewolkt', 'partlycloudy-night': 'Wolken bij nacht', cloudy: 'Bewolkt', fog: 'Mist', drizzle: 'Motregen', rainy: 'Regen', pouring: 'Stortregen', lightning: 'Bliksem', 'lightning-rainy': 'Onweersbui', hail: 'Hagel', snowy: 'Sneeuw', 'snowy-rainy': 'Natte sneeuw', windy: 'Wind', 'windy-variant': 'Wind en wolken', exceptional: 'Extreem weer', unknown: 'Onbekend' }
function wxImg(state, night) {
  let key = Object.hasOwn(WX_ICON, state) ? state : 'unknown'
  if (key === 'partlycloudy' && night) key = 'partlycloudy-night'
  if (key === 'sunny' && night) key = 'clear-night'
  return `<img class="wxImg" src="weather/${key}.svg" alt="" width="28" height="28">`
}
const WX_BAR = { day: { clear: '#9fc5f1', cloudy: '#a9bed2', rain: '#8299b0', storm: '#5b6478', snow: '#c1cfdf', fog: '#c7cdd2' }, night: { clear: '#a35aac', cloudy: '#8c5a99', rain: '#7a4f8a', storm: '#4a3a5e', snow: '#9a7bb0', fog: '#8d7d99' } }
const hh = at => String(new Date(at).getHours()).padStart(2, '0') + ':00'
const wet = c => ['rain', 'storm', 'snow'].includes(wxKind(c))
const tempText = v => v == null || isNaN(v) ? '—' : Math.round(v) + '°'
const windText = (v, u) => v == null ? '—' : Math.round(v) + ' ' + (u === 'km/h' ? 'km/u' : u)
const compass = b => b == null ? '' : ['N', 'NO', 'O', 'ZO', 'Z', 'ZW', 'W', 'NW'][Math.round(((b % 360) + 360) % 360 / 45) % 8]

// Korte melding onder de titel, uit de uurverwachting.
function wxHint(w, soon) {
  const label = wxLabel(w.state)
  const future = (soon || []).filter(f => f.at > now() - 30 * 60000)
  if (wxKind(w.state) === 'snow' && Number(w.value) <= 1) return label + ' · kans op gladheid'
  if (wet(w.state)) {
    const dry = future.find(f => !wet(f.condition) && (f.chance ?? 0) < 40)
    return dry ? label + ' tot ca. ' + hh(dry.at) : label + ' de komende uren'
  }
  const next = future.slice(0, 8).find(f => wet(f.condition) || (f.chance ?? 0) >= 60)
  if (next) return (wet(next.condition) ? wxLabel(next.condition) : 'Neerslag') + ' verwacht rond ' + hh(next.at)
  if (wxKind(w.state) === 'fog') return 'Mist' + (w.visibility ? ' · zicht ± ' + (w.visibility < 1 ? Math.round(w.visibility * 1000) + ' m' : nl(w.visibility, 1) + ' km') : '')
  return future.length ? 'Droog de komende uren' : label
}

// Bewegend weer over de woning. Vaste posities (zaad), zodat het bij elke update gelijk blijft.
function wxFx(c, night) {
  const kind = wxKind(c), heavy = c === 'pouring' || kind === 'storm'
  let seed = 7
  const r = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
  const f = (v, d = 2) => v.toFixed(d)
  let h = ''
  if (kind === 'clear' && !night) h += '<i class="wx-glow"></i>'
  if (night && (kind === 'clear' || kind === 'cloudy')) for (let i = 0; i < 30; i++) h += `<i class="wx-star" style="left:${f(r() * 100, 1)}%;top:${f(24 + r() * 40, 1)}cqw;animation-duration:${f(1.5 + r() * 2.5, 1)}s;animation-delay:-${f(r() * 3, 1)}s"></i>`
  if (kind === 'cloudy' || kind === 'rain' || kind === 'storm') {
    const op = kind === 'cloudy' ? 0.85 : 0.5
    ;[[8, 34, 44, 14], [49, 46, 36, 18], [28, 58, 51, 22]].forEach(([x, y, w, d], i) => { h += `<i class="wx-cloud" style="left:${x}%;top:${y}cqw;width:${w}cqw;opacity:${f(night ? op * 0.5 : op)};animation-duration:${d}s;animation-delay:-${i * 4}s"></i>` })
  }
  if (kind === 'fog') for (let i = 0; i < 4; i++) h += `<i class="wx-band" style="top:${52 + i * 18}cqw;height:${28 + i * 3}cqw;animation-duration:${10 + i * 3}s;animation-delay:-${i * 2}s"></i>`
  if (kind === 'rain' || kind === 'storm') {
    const n = heavy ? 95 : 70
    for (let i = 0; i < n; i++) {
      const dur = (heavy ? 0.42 : 0.6) + r() * 0.35
      h += `<i class="wx-drop" style="left:${f(r() * 118, 1)}%;height:${f(3 + r() * 3, 1)}cqw;opacity:${f(0.35 + r() * 0.45)};animation-duration:${f(dur)}s;animation-delay:-${f(r() * dur)}s;transform:translateY(${f(r() * 130, 0)}cqw) rotate(8deg)"></i>`
    }
    const m = heavy ? 26 : 16
    for (let i = 0; i < m; i++) {
      const depth = r(), dur = (heavy ? 1.1 : 1.6) + r() * 1.6, w = 2.6 + depth * 2.6
      h += `<span class="wx-splash" style="left:${f(3 + r() * 94, 1)}%;bottom:${f(24 - depth * 16, 1)}cqw;width:${f(w)}cqw;height:${f(w / 3)}cqw;animation-duration:${f(dur)}s;animation-delay:-${f(r() * dur)}s"><i></i><i></i></span>`
    }
  }
  if (kind === 'snow') for (let i = 0; i < 60; i++) {
    const size = 0.65 + r() * 1.05, dur = 7 + r() * 7
    h += `<i class="wx-flake" style="left:${f(r() * 100, 1)}%;width:${f(size)}cqw;height:${f(size)}cqw;opacity:${f(0.55 + r() * 0.45)};animation-duration:${f(dur, 1)}s;animation-delay:-${f(r() * dur, 1)}s;transform:translateY(${f(r() * 130, 0)}cqw)"></i>`
  }
  if (kind === 'storm') h += '<i class="wx-flash"></i>'
  const tint = { clear: 0, cloudy: 0.18, rain: c === 'pouring' ? 0.38 : 0.3, storm: 0.5, snow: 0.22, fog: 0.3 }[kind]
  const tc = kind === 'snow' || kind === 'fog' ? (night ? '60,50,90' : '232,236,242') : (night ? '20,10,40' : '45,58,80')
  return `<div class="fx" data-key="${c}-${night}" aria-hidden="true"><i class="wx-tint" style="background:rgba(${tc},${tint})"></i>${h}</div>`
}

function weatherSheet() {
  const w = S.ha.sensors.weather
  if (!w) return ''
  const night = (ui.sky ?? (S.ha.sun === null ? false : !S.ha.sun)) || w.state === 'clear-night'
  const kind = wxKind(w.state), bar = WX_BAR[night ? 'night' : 'day'][kind]
  const d = ui.wx?.data
  const hourly = d?.hourly || [], daily = d?.daily || []
  const today = daily[0]
  const card = (title, ico, body, cls = '') => `<section class="wxCard ${cls}">${title ? `<h4>${svgPath(ico, 2.2)}${title}</h4>` : ''}${body}</section>`
  let html = `<div class="wxHead"><div class="wxPlace">${safe(S.ha.location || 'Thuis')}</div><div class="wxTemp">${tempText(w.value)}</div><div class="wxLabel">${safe(wxLabel(w.state))}</div>${today ? `<div class="wxHL">H:${tempText(today.temp)}  L:${tempText(today.low)}</div>` : ''}</div>`
  if (ui.wx?.error) html += card('', '', `<p class="wxSum">${safe(ui.wx.error)}</p>`)
  else if (!d) html += card('', '', '<p class="wxSum">Verwachting laden…</p>')
  else {
    const sum = wxHint(w, hourly) + '.' + (w.gust ? ' Windstoten tot ' + windText(w.gust, w.windUnit) + '.' : '')
    if (hourly.length) html += card('', '', `<p class="wxSum">${safe(sum)}</p><div class="wxHours">${hourly.slice(0, 12).map((f, i) => `<div><b>${i === 0 ? 'Nu' : new Date(f.at).getHours()}</b><span class="wxIco">${wxImg(f.condition, new Date(f.at).getHours() < 7 || new Date(f.at).getHours() > 18)}<small>${(f.chance ?? 0) >= 20 ? f.chance + '%' : ''}</small></span><b>${tempText(f.temp)}</b></div>`).join('')}</div>`)
    if (daily.length) {
      const lo = Math.min(...daily.map(f => f.low ?? f.temp)), hi = Math.max(...daily.map(f => f.temp))
      const span = Math.max(1, hi - lo)
      const dname = (f, i) => i === 0 ? 'Vandaag' : ['Zo', 'Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za'][new Date(f.at).getDay()]
      html += card(daily.length + '-daagse verwachting', WXP.cal, daily.map((f, i) => {
        const a = f.low ?? f.temp, b = f.temp
        const dot = i === 0 && w.value != null ? `<i class="wxNow" style="left:calc(${Math.max(0, Math.min(100, (w.value - lo) / span * 100))}% - 5px)"></i>` : ''
        return `<div class="wxDay"><span>${dname(f, i)}</span><span class="wxIco">${wxImg(f.condition)}<small>${(f.chance ?? 0) >= 30 ? f.chance + '%' : ''}</small></span><span class="lo">${tempText(a)}</span><span class="wxBar"><i style="left:${(a - lo) / span * 100}%;width:${Math.max(6, (b - a) / span * 100)}%"></i>${dot}</span><span class="hi">${tempText(b)}</span></div>`
      }).join(''), 'days')
    }
  }
  const tiles = []
  if (w.wind != null) tiles.push(['Wind', WXP.wind, windText(w.wind, w.windUnit), [compass(w.bearing) && 'Uit ' + compass(w.bearing), w.gust && 'windstoten ' + windText(w.gust, w.windUnit)].filter(Boolean).join(' · ')])
  const rainNow = hourly[0]?.precip, rainDay = today?.precip
  if (rainNow != null || rainDay != null) tiles.push(['Neerslag', WXP.drops, nl(rainNow ?? rainDay, 1) + ' ' + (w.precipUnit || 'mm'), rainNow != null ? 'Komend uur' + (rainDay != null ? ' · vandaag ' + nl(rainDay, 1) + ' ' + (w.precipUnit || 'mm') : '') : 'Vandaag'])
  if (w.feels != null) tiles.push(['Gevoel', WXP.thermo, tempText(w.feels), w.feels < w.value - 2 ? 'Door de wind voelt het kouder.' : w.feels > w.value + 2 ? 'Voelt warmer dan het is.' : 'Ongeveer de echte temperatuur.'])
  if (w.humidity != null) tiles.push(['Vochtigheid', WXP.drop, Math.round(w.humidity) + '%', w.dew != null ? 'Dauwpunt ' + tempText(w.dew) : ''])
  if (tiles.length) html += `<div class="wxTiles">${tiles.map(([t, i, v, n]) => card(t, i, `<div class="v">${v}</div><div class="n">${safe(n)}</div>`, 'wxTile')).join('')}</div>`
  html += `<p class="wxSrc">Bron: ${safe(w.name)} in Home Assistant</p>`
  return `<div class="wxShade" data-action="close"></div><div class="wxSheet ${night || kind === 'storm' ? 'wxDark' : ''}" role="dialog" aria-modal="true" aria-label="Weer" style="--wxa:${bar}">${button('close', 'Weer sluiten', '', 'wxGrab')}${html}</div>`
}

// ---------- Favorieten op Thuis ----------
const FAVS = { music: 'Muziek', lights: 'Verlichting', robot: 'Robot', agenda: 'Agenda (Vandaag)', match: 'Wedstrijd' }
// Zonder Valetudo (geen VALETUDO_URL) bestaat de stofzuiger nergens in de app: geen favoriet, menu of pagina's.
const hasRobot = () => !!S?.robot?.configured
const favAvail = k => !!FAVS[k] && (k !== 'robot' || hasRobot()) && (k !== 'match' || (!!S?.ha?.teams?.length && !isTablet()))
// Verlichting = de zichtbare lampen als groep (dezelfde keuze als onder Verlichting).
function lightGroup() {
  const group = S.ha.lights.filter(l => !l.hidden && l.state !== 'unavailable')
  const lit = group.filter(l => l.state === 'on'), dims = lit.filter(l => l.dim && l.brightness != null)
  return { group, lit, bri: lit.length ? (dims.length ? Math.round(dims.reduce((a, l) => a + l.brightness, 0) / dims.length) : 100) : 0, canDim: group.some(l => l.dim) }
}
const lightsText = (n, bri) => (n ? n + (n === 1 ? ' lamp aan' : ' lampen aan') : 'Alles uit') + (n && bri ? ' · ' + bri + '%' : '')
function favCard(id) {
  const play = 'M7 5L18 12 7 19Z', pause = 'M8 5v14M16 5v14', power = 'M12 2v9M6 5a9 9 0 1 0 12 0'
  const svg = (d, fill) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${d === pause ? 4 : 2}"><path d="${d}"/></svg>`
  if (id === 'lights') {
    const g = lightGroup(), on = g.lit.length > 0
    const down = !S.ha.connected || !g.group.length
    const status = !S.ha.connected ? 'Niet verbonden' : !g.group.length ? 'Geen lampen' : lightsText(g.lit.length, g.bri)
    const label = on ? 'Verlichting, alle lampen uit' : 'Verlichting, vorige verlichting aan'
    return `<article class="fcard ${on ? 'warm' : ''}" data-fav="lights" style="--shine:${(g.bri / 115).toFixed(3)}">
 ${button('go:lights', 'Verlichting openen, ' + status, `<span class="fart"><img alt="" class="lamp ${on ? '' : 'off'}" src="assets/fav/${on ? 'lamp' : 'lamp-uit'}.webp"></span><strong>Verlichting${icon('arrow')}</strong><small data-fav-status>${safe(status)}</small>`, 'fopen')}
 ${button('fav:lights:' + (on ? 'off' : 'on'), label, `<span>${svg(power)}</span>`, 'fquick' + (on ? ' on' : ''), down ? 'disabled' : '')}
 ${g.canDim ? `<input class="fdim" type="range" min="0" max="100" step="1" value="${g.bri}" style="--p:${g.bri}%" data-fav-dim aria-label="Helderheid verlichting" aria-valuetext="${g.bri}%" ${down ? 'disabled' : ''}>` : ''}</article>`
  }
  const r = S.robot, v = r.status?.value
  const busy = v === 'cleaning' || v === 'moving'
  const canGo = ['idle', 'docked', 'paused'].includes(v)
  const online = r.configured && r.connected
  const ok = online && (busy || canGo)
  const name = r.model || 'Robot'
  // Kleur: mint in rust/station, lichtblauw actief (ook terug naar station), lila bij pauze.
  const mode = !online || v === 'error' ? 'fault' : v === 'paused' ? 'paused' : busy || v === 'returning' ? 'running' : 'docked'
  const prog = r.session?.progress ?? null
  const level = mode === 'docked' ? r.battery : mode === 'running' || mode === 'paused' ? prog : null
  const base = !r.configured ? 'Niet ingesteld' : !r.connected ? 'Niet bereikbaar' : v === 'error' ? 'Fout' : v === 'returning' ? 'Terug naar station' : v === 'cleaning' ? 'Schoonmaak' : (statusLabels[v] || v || 'Onbekend')
  const shown = mode === 'docked' && r.battery != null ? base + ' · ' + r.battery + '%' : (mode === 'running' || mode === 'paused') && prog != null ? base + ' · ' + prog + '%' : base
  const batt = mode === 'docked' && r.battery != null ? `<svg class="battery" viewBox="0 0 22 12" aria-hidden="true"><rect x="1" y="1" width="17" height="10" rx="2" fill="none" stroke="currentColor"/><path d="M20 4v4" stroke="currentColor" stroke-width="2"/><rect x="3" y="3" width="${(13 * r.battery / 100).toFixed(1)}" height="6" rx="1" fill="currentColor"/></svg>` : ''
  const meter = level != null ? `<span class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${level}" aria-label="${mode === 'docked' ? 'Accu' : 'Voortgang schoonmaak'}" style="--level:${level}%"></span>` : '<span class="meter empty" aria-hidden="true"></span>'
  const verb = busy ? 'Pauzeren' : v === 'paused' ? 'Hervatten' : 'Starten'
  return `<article class="fcard vac ${mode}" data-fav="robot">
 ${button('go:robot', name + ' openen, ' + shown, `<span class="fart"><img alt="" class="robot" src="assets/fav/robot.webp"></span><strong>${safe(name)}${icon('arrow')}</strong><small>${batt}${safe(shown)}</small>${meter}`, 'fopen')}
 ${button('fav:robot:' + (busy ? 'pause' : 'start'), name + ', ' + (ok ? verb : shown), `<span>${svg(busy ? pause : play, !busy)}</span>`, 'fquick' + (busy ? ' on' : ''), ok && !ui.busy ? '' : 'disabled')}</article>`
}
function favorites() {
  const list = (S.settings.favorites || []).filter(favAvail)
  return `<div class="favHead"><h3>Favorieten</h3>${button('modal:favs', 'Favorieten aanpassen', '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>', 'favAdd')}</div>` +
    (list.length ? `<div class="favs">${list.map(k => k === 'agenda' ? agRow() : k === 'music' ? musicCard() : k === 'match' ? matchCard() : favCard(k)).join('')}</div>` : `<p class="notice">Nog geen favorieten. Voeg ze toe met de plusknop.</p>`)
}

// Weer uit Home Assistant → modus en intensiteit van de animatie. Geen of onbekende data: basisillustratie.
const WX_MODE = { rainy: ['rain', .65], drizzle: ['rain', .35], pouring: ['rain', 1], snowy: ['snow', .65], 'snowy-rainy': ['snow', .5], lightning: ['storm', .8], 'lightning-rainy': ['storm', .8], hail: ['storm', .8], fog: ['fog', .7], cloudy: ['clouds', .8], partlycloudy: ['clouds', .35], windy: ['clouds', .6], 'windy-variant': ['clouds', .6], sunny: ['clear', 0], 'clear-night': ['clear', 0], exceptional: ['clouds', .8] }
function wxScene(w, night) {
  const ok = w && w.id.startsWith('weather.') && WX_MODE[w.state]
  const [mode, intensity] = ok ? WX_MODE[w.state] : ['clear', 0]
  return { mode, intensity, day: !night, unknown: !ok }
}
// Eén scène voor de hele sessie; het canvas wordt bij elke weergave teruggezet in plaats van opnieuw gemaakt.
const wx = { scene: null, canvas: null, key: '' }
function syncWeather() {
  syncHouse()
  const slot = main.querySelector('canvas.wxCanvas')
  // Buiten Thuis pauzeren en dat onthouden, zodat de animatie bij terugkomst weer start.
  if (!slot) { if (wx.scene && !wx.paused) { wx.scene.set({ paused: true }); wx.paused = true } return }
  if (typeof mountWeather !== 'function') return
  // Tablet en mobiel gebruiken elk een eigen scène (breed of vast 440×404); bij een wissel de oude opruimen.
  const wide = slot.classList.contains('wide')
  if (wx.canvas && wx.wide !== wide) { wx.scene?.destroy(); wx.canvas = null; wx.scene = null }
  if (wx.canvas && slot !== wx.canvas) { slot.replaceWith(wx.canvas); if (wide) wx.scene.layout() }
  else if (!wx.canvas) { wx.canvas = slot; wx.wide = wide; wx.scene = mountWeather(slot, { base: 'weer/', ...ui.wxScene, wide, paused: false }); wx.key = JSON.stringify(ui.wxScene) }
  const want = { ...ui.wxScene, paused: document.hidden }
  const key = JSON.stringify(ui.wxScene)
  if (key !== wx.key || wx.paused !== want.paused) { wx.scene.set({ mode: want.mode, day: want.day, intensity: want.intensity, bins: want.bins || [], paused: want.paused }); wx.key = key; wx.paused = want.paused }
  sampleSky()
}
// Kleur bovenaan het canvas → lucht boven het canvas (iOS safe area) en statusbalk.
function sampleSky() {
  clearTimeout(sampleSky.t)
  sampleSky.t = setTimeout(() => {
    const c = hp.canvas?.isConnected ? hp.canvas : wx.canvas, land = main.querySelector('[data-wxland]')
    if (!c || !land || !c.isConnected) return
    try {
      const [r, g, b] = c.getContext('2d').getImageData(Math.round(c.width / 2), 1, 1, 1).data
      if (r + g + b === 0) return sampleSky()
      const col = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')
      if (col !== ui.wxTop) { ui.wxTop = col; land.style.setProperty('--sky', col); land.closest('.phone')?.style.setProperty('--homeSky', col); statusColor() }
    } catch {}
  }, 400)
}
main.addEventListener('click', e => {
  if (e.target.closest('button,a,input,select,[data-action]')) return
  if (hp.scene && hp.canvas?.isConnected && e.target !== hp.canvas && e.target.closest('[data-wxland]')) {
    const b = hp.canvas.getBoundingClientRect()
    if (e.clientY >= b.top) hp.scene.react((e.clientX - b.left) * 440 / b.width, (e.clientY - b.top) * 404 / b.height)
    if (ny.fx && main.querySelector('canvas.nyCanvas') === ny.canvas) ny.fx.tap(e)
    return
  }
  if (!wx.scene) return
  const land = e.target.closest('[data-wxland]')
  if (!land) return
  const b = wx.canvas.getBoundingClientRect()
  if (e.clientY < b.top) return
  wx.scene.react(...wx.scene.toScene(e.clientX - b.left, e.clientY - b.top))
  if (ny.fx && main.querySelector('canvas.nyCanvas') === ny.canvas) ny.fx.tap(e)
})


// ---------- Jaarwisseling (alleen mobiele Thuis) ----------
// Vuurwerk boven de woning op oudejaarsavond en nieuwjaarsnacht, met een klein label onder de tijd. Tijden volgen de klok
// van de woning (tijdzone uit Home Assistant). Eén canvas voor de sessie, dat bij elke weergave wordt teruggezet (zoals het weer);
// buiten Thuis of op een tablet wordt het opgeruimd. Het label staat los in de opmaak (geen nieuwe weergave per seconde).
const ny = { fx: null, canvas: null, text: '', off: false }
function homeClock() {
  const p = {}
  for (const x of new Intl.DateTimeFormat('en-US', { timeZone: agZone(), year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(now()))) p[x.type] = +x.value
  return new Date(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second)
}
const yearOn = () => !ny.off && typeof newYearPhase === 'function' && newYearPhase(homeClock()).stage !== 'off'
const yearLayer = () => yearOn() ? '<canvas class="nyCanvas" aria-hidden="true"></canvas>' : ''
const yearLabel = () => ny.off || typeof newYearPhase !== 'function' ? '' : newYearPhase(homeClock()).label
function yearChip() {
  if (ny.off || typeof newYearPhase !== 'function') return ''
  const label = yearLabel()
  return `<span class="nyChip"${label ? '' : ' hidden'}></span>`
}
// Het label: mountYear schrijft via dit object naar het label dat nu in de pagina staat.
const nyLabel = {
  set textContent(v) { ny.text = v; const el = main.querySelector('.nyChip'); if (el && el.textContent !== v) el.textContent = v },
  set hidden(v) { const el = main.querySelector('.nyChip'); if (el && el.hidden !== v) el.hidden = v }
}
function syncYear() {
  const slot = main.querySelector('canvas.nyCanvas')
  if (!slot) { if (ny.fx) { ny.fx.destroy(); ny.fx = null; ny.canvas = null } return }
  if (typeof mountYear !== 'function') return
  if (ny.canvas && slot !== ny.canvas) slot.replaceWith(ny.canvas)
  else if (!ny.canvas) { ny.canvas = slot; ny.fx = mountYear(slot, nyLabel, homeClock) }
  const chip = main.querySelector('.nyChip')
  if (chip && ny.text && chip.textContent !== ny.text) chip.textContent = ny.text
}


// ---------- Muzieknoten bij de woning (alleen mobiele Thuis) ----------
// Kleine noten bij het raam zolang de muziekspeler van Thuis (of de groep waar hij in zit) echt muziek afspeelt.
// Pauze, stop, onbekend, onbereikbaar, tv of video: geen noten. Eén laag per sessie, teruggezet bij elke weergave.
const mn = { box: null, notes: null }
function musicNotesOn() {
  const p = musicSource(musicPlayer())
  if (!p || p.state !== 'playing' || p.kind === 'tv' || lampGone(p)) return false
  return /^(music|track|playlist|album|artist|radio|podcast|audiobook)$/i.test(p.contentType || '')
}
function syncMusicNotes() {
  const slot = main.querySelector('.noteBox')
  if (!slot) { if (mn.notes) { mn.notes.destroy(); mn.notes = null; mn.box = null } return }
  if (typeof mountMusicNotes !== 'function') return
  if (mn.box && slot !== mn.box) slot.replaceWith(mn.box)
  else if (!mn.box) { mn.box = slot; mn.notes = mountMusicNotes(slot) }
  mn.notes.setPlaying(musicNotesOn())
}


// ---------- Wedstrijd (TeamTracker, alleen mobiele Thuis) ----------
// Eén kaart in Favorieten met de meest relevante wedstrijd van de gevolgde clubs: live eerst, dan de eerstvolgende aftrap
// binnen drie uur, dan de laatste uitslag (tot 14 uur na de aftrap), dan een aftrap binnen 24 uur. Zonder zo'n wedstrijd geen kaart.
// Een nieuw doelpunt van de gevolgde club geeft 3,8 s vuurwerk in de clubkleuren boven het huis (club.js); verder geen effecten.
const TEAM_PRE = 24 * 3600e3, TEAM_FINAL = 14 * 3600e3
const teamsFollowed = () => (S?.ha?.teams || []).filter(t => !(S.settings.teamsHidden || []).includes(t.id))
function teamMatch() {
  const T = now(), list = teamsFollowed()
  const live = list.filter(t => t.phase === 'live')
  if (live.length) return live[0]
  const pre = list.filter(t => t.phase === 'pre' && t.date && t.date - T < TEAM_PRE && t.date - T > -3 * 3600e3).sort((a, b) => a.date - b.date)
  if (pre[0] && pre[0].date - T < 3 * 3600e3) return pre[0] // aftrap binnen drie uur gaat voor een uitslag
  const fin = list.filter(t => t.phase === 'final' && t.date && T - t.date < TEAM_FINAL).sort((a, b) => b.date - a.date)
  return fin[0] || pre[0] || null
}
function teamStatus(m) {
  if (m.phase === 'live') return /^(HT|Halftime|Rust)$/i.test(m.clock || '') ? 'Rust' : (m.clock || 'Live')
  if (m.phase === 'final') return 'Einde'
  if (!m.date) return 'Aftrap onbekend'
  const d = new Date(m.date), day = new Intl.DateTimeFormat(LOC, { timeZone: agZone(), year: 'numeric', month: 'numeric', day: 'numeric' })
  const key = x => day.format(x), t = new Intl.DateTimeFormat(LOC, { timeZone: agZone(), hour: '2-digit', minute: '2-digit' }).format(d)
  const today = new Date(now()), tomorrow = new Date(now() + 864e5)
  return 'Aftrap ' + (key(d) === key(today) ? t : key(d) === key(tomorrow) ? 'morgen ' + t : new Intl.DateTimeFormat(LOC, { timeZone: agZone(), weekday: 'short' }).format(d) + ' ' + t)
}
// Thuisploeg links, zoals op het scorebord; de gevolgde club krijgt een markering.
function teamSides(m) {
  const us = { ...m.team, score: m.us, ours: true }, them = { ...m.opp, score: m.them, ours: false }
  return m.away ? [them, us] : [us, them]
}
const teamDot = t => `<i class="tDot" style="--c:${t.colors[0] || '#8c8c8c'};--c2:${t.colors[1] || t.colors[0] || '#bdbdbd'}" aria-hidden="true"></i>`
function teamSay(m) {
  const [l, r] = teamSides(m), st = teamStatus(m)
  return m.phase === 'pre' ? `${l.name} tegen ${r.name}, ${st}` : `${l.name} ${l.score ?? 0}, ${r.name} ${r.score ?? 0}, ${st}`
}
function matchCard() {
  const m = teamMatch()
  if (!m) return ''
  const [l, r] = teamSides(m), st = teamStatus(m)
  const side = t => `<span class="tSide${t.ours ? ' ours' : ''}">${teamDot(t)}<b>${safe(t.abbr)}</b></span>`
  const mid = m.phase === 'pre' ? `<span class="tVs">–</span>` : `<span class="tScore">${l.score ?? 0}<i>–</i>${r.score ?? 0}</span>`
  return `<article class="fcard match ${m.phase}" data-fav="match">${button('modal:match', 'Wedstrijd: ' + teamSay(m) + '. Details openen',
    `<small class="tLeague">${m.phase === 'live' ? '<span class="tLive">Live</span>' : ''}${safe(m.league || 'Wedstrijd')}</small><span class="tRow">${side(l)}${mid}${side(r)}</span><small class="tState">${safe(st)}</small>`, 'fopen')}</article>`
}
function matchSheet() {
  const m = teamMatch() || (S.ha.teams || []).find(t => t.id === ui.modal.id)
  if (!m) return `<header><h3>Wedstrijd</h3>${button('close', 'Sluiten', icon('close'))}</header><p class="notice">Er is nu geen wedstrijd.</p>`
  const [l, r] = teamSides(m), st = teamStatus(m)
  const side = t => `<div class="tBig${t.ours ? ' ours' : ''}">${teamDot(t)}<b>${safe(t.name)}</b><small>${safe(t.abbr)}</small></div>`
  const when = m.date ? new Intl.DateTimeFormat(LOC, { timeZone: agZone(), weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(m.date)) : null
  const row = (k, v) => v ? `<div class="row"><b class="left">${k}</b><span>${safe(v)}</span></div>` : ''
  return `<header><h3>${safe(m.league || 'Wedstrijd')}</h3>${button('close', 'Sluiten', icon('close'))}</header>
<div class="tBoard ${m.phase}" role="group" aria-label="${safe(teamSay(m))}">${side(l)}<div class="tMid">${m.phase === 'pre' ? '<span class="tVs">–</span>' : `<span class="tScore">${l.score ?? 0}<i>–</i>${r.score ?? 0}</span>`}<small>${m.phase === 'live' ? '<span class="tLive">Live</span> ' : ''}${safe(st)}</small></div>${side(r)}</div>
<div class="box">${row('Aftrap', when)}${row('Stadion', m.venue)}${row('Thuis of uit', m.away ? 'Uitwedstrijd' : 'Thuiswedstrijd')}</div>` +
    (m.lastPlay ? `<h4>Verloop</h4><div class="box"><div class="row"><small>${safe(m.lastPlay)}</small></div></div>` : '') +
    (m.url ? `<a class="choice" href="${safe(m.url)}" target="_blank" rel="noopener noreferrer">${icon('link')}<div>Wedstrijd bij ESPN<small>Volledig scoreverloop en opstellingen</small></div>${icon('arrow')}</a>` : '')
}
// Doelpunt-effect: alleen bij een nieuw doelpunt van de gevolgde club, nooit opnieuw voor dezelfde stand.
const club = { box: null, fx: null, colors: '', played: new Set() }
function teamTick() {
  const m = teamMatch()
  const next = m && m.event ? { id: m.event, team: m.id, phase: m.phase, us: m.us, them: m.them, fresh: !ui.teamCatchup } : null
  ui.teamCatchup = false
  const r = typeof teamEvent === 'function' ? teamEvent(ui.teamPrev, next) : 'show'
  ui.teamPrev = next
  if (r === 'hide') { club.fx?.clear(); return }
  if (r !== 'goal') return
  const key = next.id + ':' + next.us
  if (club.played.has(key)) return
  club.played.add(key)
  if (club.fx && main.querySelector('.clubBox') === club.box && (S.settings.favorites || []).includes('match')) club.fx.play('goal')
}
function syncClub() {
  const slot = main.querySelector('.clubBox')
  // Clubkleuren voor het vuurwerk; heel donkere kleuren (zwart) zie je niet in de lucht, die worden warm wit.
  const lum = h => { const n = parseInt(h.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 255 }
  const m = teamMatch(), colors = (m?.team.colors.length ? m.team.colors : ['#ff4157', '#fff6f1']).map(c => lum(c) < 0.18 ? '#fff6f1' : c).join(',')
  if (!slot) { if (club.fx) { club.fx.destroy(); club.fx = null; club.box = null } return }
  if (typeof mountClub !== 'function') return
  if (club.fx && club.colors !== colors) { club.fx.destroy(); club.fx = null; club.box = null }
  if (club.box && slot !== club.box) slot.replaceWith(club.box)
  else if (!club.box) { club.box = slot; club.colors = colors; club.fx = mountClub(slot, colors.split(',')) }
}


// ---------- Woning Pro (optioneel, alleen mobiele Thuis) ----------
// Alleen als de server meldt dat HOME_VARIANT=pro actief is (S.features.proHouse) én de gebruiker niet de klassieke woning
// koos. Bestanden (house.mjs, bridge.mjs, house.css, night.webp) komen pas dan van /assets/woning-pro/ en de server geeft ze
// alleen in die variant. Schakelen gaat via de server: de app stuurt ruimte + aan/uit, de server kiest de entiteit.
const HOUSE_ROOMS = [['living', 'Woonkamer'], ['kitchen', 'Keuken'], ['bed', 'Slaapkamer'], ['office', 'Werkkamer'], ['bath', 'Badkamer']]
const hp = { el: null, canvas: null, view: null, scene: null, watch: null, loading: false, failedAt: 0, css: null, key: '', paused: false, map: '' }
// Zelfde lijst als bridge.mjs: bij deze toestanden is het scherm actief. Controleer idle per tv.
const TV_ON = ['on', 'playing', 'paused', 'idle', 'buffering']
function houseTvSheet() {
  const cfg = ui.houseCfg, cur = S.house?.mapping?.tv || '', q = (ui.houseQuery || '').trim().toLowerCase()
  let h = `<header><h3>Televisie</h3>${button('close', 'Sluiten', icon('close'))}</header>`
  if (!cfg) return h + '<p class="notice">Televisies ophalen…</p>'
  const list = (cfg.tvChoices || []).filter(c => !q || (c.name + ' ' + c.area + ' ' + c.id).toLowerCase().includes(q))
  if ((cfg.tvChoices || []).length > 6) h += `<label class="mSearch lsearch">${icon('search')}<input type="search" data-field="houseq" placeholder="Zoek een tv" aria-label="Zoek een tv" value="${safe(ui.houseQuery || '')}"></label>`
  h += '<div class="box">' + button('houseset:tv:', 'Niet gekoppeld', `<div>Niet gekoppeld</div>${!cur ? icon('check') : ''}`, 'choice', 'aria-pressed="' + !cur + '"')
  h += list.map(c => button('houseset:tv:' + c.id, c.name, `<div>${safe(c.name)}<small>${safe([c.area, c.state === 'unavailable' || c.state === 'missing' ? 'Niet beschikbaar' : ''].filter(Boolean).join(' · ') || c.id)}</small></div>${cur === c.id ? icon('check') : ''}`, 'choice', 'aria-pressed="' + (cur === c.id) + '"')).join('') + '</div>'
  if (!list.length) h += '<p class="notice">Geen televisie gevonden.</p>'
  return h
}
const proOn = () => S?.features?.proHouse === true && S.house?.style !== 'classic' && !isTablet()
// Een opdracht mag nooit blijven hangen: na 8 s een duidelijke melding.
function callT(method, path, body, ms = 8000) {
  return Promise.race([call(method, path, body).catch(e => { throw e instanceof TypeError ? Error('Geen verbinding met de server') : e }), new Promise((_, no) => setTimeout(() => no(Error('Geen antwoord van de server')), ms))])
}
const houseApi = {
  settings: () => callT('GET', '/api/house/settings'),
  configure: async map => (await callT('POST', '/api/house/configure', { mapping: map })).mapping,
  change: (room, on) => callT('POST', '/api/house/change', { room, on })
}
function houseUnmount() {
  try { hp.view?.destroy() } catch {}
  Object.assign(hp, { el: null, canvas: null, view: null, scene: null, watch: null, key: '', paused: false, map: '' })
}
async function houseMount() {
  if (hp.loading || Date.now() - hp.failedAt < 15000) return
  hp.loading = true
  try {
    if (!hp.css) { hp.css = document.createElement('link'); hp.css.rel = 'stylesheet'; hp.css.href = '/assets/woning-pro/house.css'; document.head.append(hp.css) }
    const [{ mountHouse }, { connectHouse }] = await Promise.all([import('/assets/woning-pro/house.mjs'), import('/assets/woning-pro/bridge.mjs')])
    const el = hp.el
    if (!el || !proOn() || hp.view) return
    const w = ui.wxScene || {}
    hp.view = connectHouse({
      mountHouse: (e, o) => (hp.scene = mountHouse(e, { ...o, mode: w.mode || 'clear', day: !!w.day, intensity: w.intensity ?? .8, bins: w.bins || [], paused: document.hidden })),
      element: el, features: { proHouse: S.features.proHouse }, api: houseApi, base: '/assets/woning-pro/',
      mapping: { ...(S.house?.mapping || {}) },
      watch: cb => { hp.watch = cb; cb(S.house?.states || {}); return () => { hp.watch = null } },
      onError: e => { if (e?.message !== 'Aanmelden vereist') toast(e?.message || 'Schakelen mislukt', 'error') }
    })
    hp.canvas = el.querySelector('canvas')
    hp.map = JSON.stringify(S.house?.mapping || {})
    hp.key = ''
    houseZones()
    syncHouse()
  } catch (e) {
    hp.failedAt = Date.now()
    toast('Woning Pro kon niet laden', 'error')
  } finally { hp.loading = false }
}
// Ramen zonder (werkende) koppeling krijgen een naam die zegt waarom ze niet reageren.
function houseZones() {
  if (!hp.el) return
  const map = S.house?.mapping || {}, st = S.house?.states || {}
  for (const b of hp.el.querySelectorAll('.zone')) {
    const room = HOUSE_ROOMS.find(([, n]) => b.title === n || b.dataset.room === n)
    if (!room) continue
    b.dataset.room = room[1]
    const id = map[room[0]], s = st[id]?.state
    b.title = room[1]
    b.setAttribute('aria-label', !id ? room[1] + ': niet gekoppeld' : s === 'on' || s === 'off' ? room[1] + ', licht ' + (s === 'on' ? 'aan' : 'uit') : room[1] + ': lamp niet beschikbaar')
  }
}
function houseReceive() {
  if (!hp.view) return
  if (!proOn()) return
  const m = JSON.stringify(S.house?.mapping || {})
  if (m !== hp.map) { hp.map = m; hp.view.remap({ ...(S.house?.mapping || {}) }) }
  hp.watch?.(S.house?.states || {})
  houseZones()
}
function syncHouse() {
  if (!proOn()) { if (hp.view || hp.el) houseUnmount(); return }
  const slot = main.querySelector('[data-prohouse]')
  if (!slot) { if (hp.scene && !hp.paused) { hp.scene.set({ paused: true }); hp.paused = true } return }
  if (hp.el && slot !== hp.el) slot.replaceWith(hp.el)
  else if (!hp.el) { hp.el = slot; houseMount(); return }
  if (!hp.view) { houseMount(); return }
  // Bestaande weerbron en dagstand blijven leidend (dezelfde scène-instellingen als de klassieke woning).
  const w = ui.wxScene || {}, paused = document.hidden
  const key = JSON.stringify([w.mode, w.day, w.intensity, w.bins || [], paused])
  if (key !== hp.key) { hp.scene.set({ mode: w.mode || 'clear', day: !!w.day, intensity: w.intensity ?? .8, bins: w.bins || [], paused }); hp.key = key; hp.paused = paused }
  sampleSky()
}
// Instellingen > Woning > Ruimtes koppelen.
const houseName = id => [...(ui.houseCfg?.choices || []), ...(ui.houseCfg?.tvChoices || [])].find(c => c.id === id)?.name || S.ha.lights.find(l => l.id === id)?.name || id
function houseSummary() {
  const n = HOUSE_ROOMS.filter(([k]) => S.house?.mapping?.[k]).length
  return S.house?.style === 'classic' ? 'Standaard woning' : 'Woning Pro · ' + n + ' van 5 ruimtes gekoppeld'
}
function houseLoad() {
  houseApi.settings().then(r => { ui.houseCfg = r; render() }).catch(e => { ui.houseCfg = { error: e.message, choices: [], mapping: S.house?.mapping || {} }; render() })
}
function houseSet(room, id) {
  if (room !== 'tv' && !HOUSE_ROOMS.some(([k]) => k === room)) return
  const next = { ...(S.house?.mapping || {}) }
  for (const [k] of HOUSE_ROOMS) next[k] ||= ''
  next[room] = id
  if (!next.tv) delete next.tv
  ui.modal = null
  return act('houseset', async () => {
    const saved = await houseApi.configure(next)
    if (S.house) S.house.mapping = saved
    if (ui.houseCfg) ui.houseCfg.mapping = saved
    houseReceive()
  }, 'Koppeling opgeslagen')
}
function houseToggle(room) {
  const id = S.house?.mapping?.[room], s = S.house?.states?.[id]?.state
  if (!id || (s !== 'on' && s !== 'off')) return
  ui.housePending = room
  render()
  houseApi.change(room, s !== 'on').catch(e => { if (e.message !== 'Aanmelden vereist') toast(e.message, 'error') }).finally(() => { ui.housePending = ''; render() })
}
const HOUSE_ICON = { living: 'home', kitchen: 'flame', bed: 'moon', office: 'work', bath: 'drop' }
const TV_ICON = '<span aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></svg></span>'
// Eén rij: tik op de tekst = kiezen, rechts een schakelaar (als er iets te schakelen valt) of een pijl.
function houseRow(action, label, iconHtml, name, sub, bad, sw) {
  return `<div class="hpRow">${button(action, label, `${iconHtml}<div>${safe(name)}<small class="${bad ? 'bad' : ''}">${sub}</small></div>${sw ? '' : icon('arrow')}`, 'choice', ui.busy ? 'disabled' : '')}${sw}</div>`
}
function houseSetPage() {
  const cfg = ui.houseCfg, map = S.house?.mapping || {}, st = S.house?.states || {}
  const pro = S.house?.style !== 'classic'
  const n = HOUSE_ROOMS.filter(([k]) => map[k]).length
  let html = title('Woning', 'Kies welke woning je op Thuis ziet.')
  html += `<div class="box hpList"><div class="hpRow"><div class="choice hpStatic">${icon('home')}<div>Woning Pro<small>${pro ? 'Aan · vijf ruimtes, licht per raam' : 'Uit · standaard woning'}</small></div></div><button role="switch" class="switch" aria-label="Woning Pro" aria-checked="${pro}" data-action="housestyle:${pro ? 'classic' : 'pro'}" ${ui.busy ? 'disabled' : ''}></button></div></div>`
  if (!S.ha.connected) html += '<p class="warn">Home Assistant niet verbonden.</p>'
  if (cfg?.error) html += `<p class="warn" role="alert">${safe(cfg.error)}</p>`
  if (!pro) return frame('', topbar('Woning'), html + '<p class="notice">Zet Woning Pro aan om per ruimte een lamp te koppelen. Eerdere koppelingen blijven bewaard.</p>', 'more')
  html += `<h4>Ruimtes <small class="hpCount">${n} van 5 gekoppeld</small></h4><div class="box hpList">` + HOUSE_ROOMS.map(([k, name]) => {
    const id = map[k], s = st[id]?.state, ok = s === 'on' || s === 'off', busy = ui.housePending === k
    const sub = !id ? 'Niet gekoppeld' : safe(houseName(id)) + (ok ? '' : ' · niet beschikbaar')
    const sw = id && ok ? `<button role="switch" class="switch" aria-label="${safe(name)} licht" aria-checked="${s === 'on'}" data-action="houseroom:${k}" ${busy || ui.busy ? 'disabled' : ''}></button>` : ''
    return houseRow('housepick:' + k, name + ' koppelen, nu: ' + (id ? houseName(id) : 'niet gekoppeld'), icon(HOUSE_ICON[k]), name, sub, id && !ok, sw)
  }).join('') + '</div>'
  // Televisie: alleen uitlezen. Aan = zachte tv-gloed in het woonkamerraam; er gaat nooit een opdracht naar de tv.
  const tvId = map.tv, tvS = st[tvId]?.state, tvGone = tvId && (!tvS || tvS === 'missing' || tvS === 'unavailable')
  const tvSub = !tvId ? 'Niet gekoppeld · optioneel' : safe(houseName(tvId)) + (tvGone ? ' · niet beschikbaar' : TV_ON.includes(tvS) ? ' · scherm aan' : ' · uit')
  html += '<h4>Televisie</h4><div class="box hpList">' + houseRow('housepick:tv', 'Televisie koppelen, nu: ' + (tvId ? houseName(tvId) : 'niet gekoppeld'), TV_ICON, 'Woonkamer-tv', tvSub, tvGone, '') + '</div>'
  html += '<p class="notice">De tv wordt alleen uitgelezen voor het tv-licht in de woonkamer. Schakelaars verschijnen alleen als ze in Home Assistant een lampicoon hebben.</p>'
  return frame('', topbar('Woning'), html, 'more')
}
function housePickSheet(room) {
  if (room === 'tv') return houseTvSheet()
  const name = HOUSE_ROOMS.find(([k]) => k === room)?.[1] || 'Ruimte'
  const cfg = ui.houseCfg, map = S.house?.mapping || {}, q = (ui.houseQuery || '').trim().toLowerCase()
  let h = `<header><h3>${safe(name)}</h3>${button('close', 'Sluiten', icon('close'))}</header>`
  h += `<label class="mSearch lsearch">${icon('search')}<input type="search" data-field="houseq" placeholder="Zoek een lamp of kamer" aria-label="Zoek een lamp of kamer" value="${safe(ui.houseQuery || '')}"></label>`
  if (!cfg) return h + '<p class="notice">Lampen ophalen…</p>'
  const used = Object.fromEntries(HOUSE_ROOMS.filter(([k]) => k !== room && map[k]).map(([k, n]) => [map[k], n]))
  const list = cfg.choices.filter(c => !q || (c.name + ' ' + c.area + ' ' + c.id).toLowerCase().includes(q))
  h += '<div class="box">' + button('houseset:' + room + ':', 'Niet gekoppeld', `<div>Niet gekoppeld</div>${!map[room] ? icon('check') : ''}`, 'choice', 'aria-pressed="' + !map[room] + '"')
  h += list.map(c => {
    const other = used[c.id], cur = map[room] === c.id, gone = c.state === 'unavailable' || c.state === 'missing'
    return button('houseset:' + room + ':' + c.id, c.name + (other ? ', al gekoppeld aan ' + other : ''), `<div>${safe(c.name)}<small>${safe([c.area, other ? 'Bij ' + other : '', gone ? 'Niet beschikbaar' : ''].filter(Boolean).join(' · ') || c.id)}</small></div>${cur ? icon('check') : ''}`, 'choice', (other ? 'disabled ' : '') + 'aria-pressed="' + cur + '"')
  }).join('') + '</div>'
  if (!list.length) h += '<p class="notice">Niets gevonden.</p>'
  return h
}


// ---------- Dreame in het raam (alleen mobiele Thuis) ----------
// Een kleine robot op de vloer achter het raam: rijdt heen en weer tijdens schoonmaken, staat stil bij pauze en rijdt
// terug bij terugkeren. In het station of bij andere statussen is hij weg. Eén instantie per sessie, zoals het weer.
const VAC_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 404" class="windowVac" aria-hidden="true"> <g transform="translate(0 360.4)"> <g id="machine" transform="translate(296 0)"> <rect x="-3.4" y="-8.7" width="6.8" height="3.1" rx="1.25" fill="#51454a"/> <rect x="-11.5" y="-6.6" width="23" height="6.8" rx="2.1" fill="#332e3a"/> <path d="M-11.5-4.6q0-2 2-2h19q2 0 2 2Z" fill="#5a5055"/> <rect id="led" x="-1.5" y="-4" width="3" height="1.45" rx=".7" fill="#b9e8d2"/> </g> </g> </svg>'
const vac = { box: null, fx: null }
function vacState() {
  const v = S.robot?.connected ? S.robot.status?.value : null
  return v === 'cleaning' || v === 'moving' ? 'cleaning' : v === 'paused' ? 'paused' : v === 'returning' ? 'returning' : v === 'docked' ? 'docked' : 'hidden'
}
function syncVac() {
  const slot = main.querySelector('.vacBox')
  if (!slot) { if (vac.fx) { vac.fx.destroy(); vac.fx = null; vac.box = null } return }
  if (typeof windowRobot !== 'function') return
  if (vac.box && slot !== vac.box) slot.replaceWith(vac.box)
  else if (!vac.box) { vac.box = slot; slot.innerHTML = VAC_SVG; vac.fx = windowRobot(slot.querySelector('svg')) }
  vac.fx.set(vacState())
}


// ---------- Camera's (Apparaten) ----------
// Klein (standaard): icoon, naam, status. Groot: twee kolommen met een stilstaand beeld dat elke 30 s wordt ververst,
// alleen zolang de kaart zichtbaar is, de pagina zichtbaar is en er geen detail open staat. Beelden lopen via de eigen
// server (/api/camera/snap en /api/camera/live) en staan alleen in het geheugen (object-URL's); niets in opslag of logs.
const CAM_SVG = (d, w = 1.85) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
const CAM_ICON = { cctv: CAM_SVG('M2 9l15-6 4 8-15 6zM11 15l2 4h8M21 16v6'), video: CAM_SVG('M2 5h14v14H2zM16 10l6-4v12l-6-4Z'), expand: CAM_SVG('M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6'), snap: CAM_SVG('M2 7h5l2-3h6l2 3h5v13H2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0'), run: CAM_SVG('M13 4a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M5 21l4-6 3 2 1-5-4-1-3 3M12 12l4 2 3-1M9 15l-1-4'), bell: CAM_SVG('M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0') }
const camSize = (c, draft) => kkSizeFor(c, draft || S.settings.cardSizes || {})
const sizeDevices = () => (S.ha.kitchen || []).concat(S.ha.cameras || [])
const cams = { snaps: new Map(), io: null, seen: new Set(), timer: 0 }
const camTime = t => new Intl.DateTimeFormat(LOC, { timeZone: agZone(), hour: '2-digit', minute: '2-digit' }).format(new Date(t))
// Status: alleen groen bij een bekende, werkende toestand; beweging alleen met een gekoppelde sensor.
function camStatus(c) {
  if (!c.online) return { text: 'Offline', tone: 'off' }
  if (c.motion?.state === 'on') return { text: 'Beweging', tone: 'warn' }
  if (['idle', 'streaming', 'recording'].includes(c.state)) return { text: c.state === 'recording' ? 'Neemt op' : 'Online', tone: 'ok' }
  return { text: 'Status onbekend', tone: 'muted' }
}
function camTile(c, { edit = false, preview = false, draft = null } = {}) {
  const size = camSize(c, draft), st = camStatus(c)
  const act = edit ? 'lampicon:' + c.id : 'camera:' + c.id
  const wrap = (cls, inner, label) => preview ? `<div class="${cls}" aria-hidden="true">${inner}</div>` : button(act, label, inner, cls, 'aria-haspopup="dialog"')
  if (size === 'large') {
    const x = cams.snaps.get(c.id)
    const age = !c.online ? 'Offline' : x?.at ? 'Opgehaald ' + camTime(x.at) : 'Beeld laden…'
    return `<div class="lightTile camera large" data-lamp="${safe(c.id)}" data-online="${c.online}">` +
      wrap('camOpen', `<span class="camImg" data-cam="${safe(c.id)}"><img alt=""></span><span class="camAge">${safe(edit ? 'Naam wijzigen' : age)}</span><span class="camCap">${CAM_ICON.video}<b>${safe(c.name)}</b></span><span class="camExp">${CAM_ICON.expand}</span>`, (edit ? 'Naam wijzigen, ' : '') + c.name + ', ' + age + '. Beeld openen') +
      (preview || edit ? '' : `<div class="camFail" data-camfail="${safe(c.id)}" hidden><span>Geen beeld</span>${button('camretry:' + c.id, 'Opnieuw proberen, ' + c.name, 'Opnieuw proberen', 'camRetry')}</div>`) + '</div>'
  }
  return `<div class="lightTile camera" data-lamp="${safe(c.id)}" data-online="${c.online}">` +
    (preview ? `<span class="tileToggle" aria-hidden="true">${CAM_ICON.cctv}</span>` : button(act, '', CAM_ICON.cctv, 'tileToggle', 'tabindex="-1" aria-hidden="true"')) +
    wrap('tileOpen', `<span><b>${safe(c.name)}</b><small data-tone="${st.tone}">${st.tone === 'ok' ? '<span class="camDot" aria-hidden="true"></span>' : ''}${safe(edit ? 'Naam wijzigen' : st.text)}</small></span>`, (edit ? 'Naam wijzigen, ' : '') + c.name + ', ' + st.text) + '</div>'
}
// Na elke weergave: beelden terugzetten en zichtbare grote kaarten volgen.
function syncCams() {
  const slots = [...main.querySelectorAll('.camImg[data-cam]')]
  if (!cams.io) cams.io = new IntersectionObserver(es => { for (const e of es) e.isIntersecting ? cams.seen.add(e.target.dataset.cam) : cams.seen.delete(e.target.dataset.cam); camPump() })
  cams.io.disconnect(); cams.seen.clear()
  for (const el of slots) { camPaint(el.dataset.cam); cams.io.observe(el) }
  if (!slots.length) clearInterval(cams.timer), cams.timer = 0
  else if (!cams.timer) cams.timer = setInterval(camPump, 1000)
}
function camPaint(id) {
  const x = cams.snaps.get(id), img = main.querySelector(`.camImg[data-cam="${CSS.escape(id)}"] img`), fail = main.querySelector(`[data-camfail="${CSS.escape(id)}"]`)
  if (img && x?.url && img.getAttribute('src') !== x.url) img.src = x.url
  if (img) img.closest('.camImg').classList.toggle('has', !!x?.url)
  if (fail) fail.hidden = !x?.err
  const age = img?.closest('.lightTile')?.querySelector('.camAge'), c = (S.ha.cameras || []).find(k => k.id === id)
  if (age && c?.online && x?.at && !ui.lightEdit) age.textContent = 'Opgehaald ' + camTime(x.at)
}
const camWanted = () => ui.page === 'lights' && !document.hidden && ui.modal?.type !== 'camera'
function camPump() {
  if (!camWanted()) return
  for (const id of cams.seen) {
    const c = (S.ha.cameras || []).find(k => k.id === id), x = cams.snaps.get(id)
    if (!c || !c.online || x?.busy || x?.err) continue
    if (!x?.at || Date.now() - x.at >= 30000) camFetch(id)
  }
}
async function camFetch(id) {
  const x = cams.snaps.get(id) || {}
  if (x.busy) return // nooit twee aanvragen tegelijk voor dezelfde camera
  x.busy = true; cams.snaps.set(id, x)
  try {
    const r = await fetch('/api/camera/snap?e=' + encodeURIComponent(id), { cache: 'no-store', credentials: 'same-origin' })
    if (!r.ok) throw Error()
    const blob = await r.blob(), url = URL.createObjectURL(blob)
    if (x.url) URL.revokeObjectURL(x.url)
    Object.assign(x, { url, at: Number(r.headers.get('X-Image-At')) || Date.now(), err: false, blob })
  } catch { x.err = true; x.at = Date.now() }
  x.busy = false
  if (cams.snaps.get(id) === x) camPaint(id)
}
// Camera verdwenen of niet meer toegankelijk: het beeld gaat weg.
function camForget() {
  const ok = new Set((S?.ha?.cameras || []).filter(c => !c.hidden).map(c => c.id))
  for (const [id, x] of cams.snaps) if (!ok.has(id)) { if (x.url) URL.revokeObjectURL(x.url); cams.snaps.delete(id) }
  if (live.id && !ok.has(live.id)) camLiveStop()
}
function camClear() {
  for (const x of cams.snaps.values()) if (x.url) URL.revokeObjectURL(x.url)
  cams.snaps.clear(); camLiveStop(); bellHide()
}
document.addEventListener('visibilitychange', () => { if (document.hidden) camLiveStop(); else { camPump(); if (ui.modal?.type === 'camera') render() } })

// ---------- Cameradetail ----------
// Paneel van onderen (mobiel) of dialoog (tablet). Live via MJPEG door de eigen server (zonder geluid; die bron heeft
// geen audio, dus geen geluidsknop en geen terugspreken). Geen live beeld: een foto met tijdstip. Sluiten stopt alles.
const live = { id: null, el: null, img: null, playing: false, timer: 0, photo: null }
function cameraControls(id) {
  const c = (S.ha.cameras || []).find(x => x.id === id)
  if (!c) return `<div class="controls camCtl" role="dialog" aria-modal="true" aria-label="Camera">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail"><p class="notice">Deze camera is niet meer beschikbaar.</p></div></div>`
  const mot = c.motion, can = !!document.fullscreenEnabled || !!document.webkitFullscreenEnabled
  const motion = mot ? `<div class="camMotion">${CAM_ICON.run}<span>Laatste beweging</span><b>${mot.state === 'on' ? 'Nu' : mot.at ? safe(camTime(mot.at)) : '—'}</b></div>` : ''
  return `<div class="controls camCtl" role="dialog" aria-modal="true" aria-labelledby="camname">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail">
<div class="camHead"><div><small>${safe(c.area || 'Overig')}</small><h3 id="camname">${safe(c.name)}</h3></div></div>
<div class="camStageSlot" data-stage="${safe(c.id)}"></div>
<div class="camActs">${can && c.online ? button('camfull', 'Vergroten', `<span class="camBtn">${CAM_ICON.expand}</span><small>Vergroten</small>`, 'camAct') : ''}${c.online ? button('camshot:' + c.id, 'Momentopname bewaren', `<span class="camBtn">${CAM_ICON.snap}</span><small>Momentopname</small>`, 'camAct', ui.busy ? 'disabled' : '') : ''}</div>
${motion}${c.online ? '' : '<p class="warn" role="status">De camera is offline.</p>'}</div></div>`
}
function syncCamLive() {
  const slot = main.querySelector('.camStageSlot')
  const id = ui.modal?.type === 'camera' ? ui.modal.id : null
  if (!slot || !id) { if (live.id) camLiveStop(); return }
  const c = (S.ha.cameras || []).find(x => x.id === id)
  if (live.id !== id) { camLiveStop(); camLiveStart(c) }
  slot.replaceWith(live.el)
}
function camLiveStart(c) {
  live.id = c?.id || null
  const el = document.createElement('div'); el.className = 'camStage'
  el.innerHTML = '<img alt=""><span class="camBadge" hidden></span><p class="camNo" hidden><span>Geen beeld</span></p>'
  live.el = el; live.img = el.querySelector('img'); live.playing = false
  const badge = el.querySelector('.camBadge'), no = el.querySelector('.camNo')
  const photo = async () => {
    if (live.el !== el) return
    clearTimeout(live.timer); live.img.onload = live.img.onerror = null; live.img.removeAttribute('src')
    try {
      const r = await fetch('/api/camera/snap?e=' + encodeURIComponent(c.id), { cache: 'no-store' })
      if (!r.ok || live.el !== el) throw Error()
      const url = URL.createObjectURL(await r.blob()); if (live.photo) URL.revokeObjectURL(live.photo); live.photo = url
      live.img.src = url; badge.hidden = false; badge.className = 'camBadge photo'; badge.textContent = 'Foto ' + camTime(Number(r.headers.get('X-Image-At')) || Date.now())
    } catch { if (live.el === el) { no.hidden = false; badge.hidden = true; if (!no.querySelector('button')) { const b = document.createElement('button'); b.className = 'camRetry'; b.textContent = 'Opnieuw proberen'; b.onclick = () => { no.hidden = true; c.stream ? stream() : photo() }; no.append(b); trDom(no) } } }
  }
  const stream = () => {
    if (live.el !== el || document.hidden) return
    live.img.onload = () => { if (live.el !== el) return; clearTimeout(live.timer); live.playing = true; badge.hidden = false; badge.className = 'camBadge live'; badge.textContent = 'Live'; trDom(badge) }
    live.img.onerror = () => { if (live.el === el) photo() }
    live.img.src = '/api/camera/live?e=' + encodeURIComponent(c.id)
    live.timer = setTimeout(() => { if (!live.playing) photo() }, 12000) // vertraagde of hangende stream: foto
  }
  if (!c?.online) { no.hidden = false; return }
  c.stream ? stream() : photo()
}
// Stoppen = de afbeelding loskoppelen; de browser breekt de stream dan af en de server stopt de verbinding met Home Assistant.
function camLiveStop() {
  clearTimeout(live.timer)
  if (live.img) { live.img.onload = live.img.onerror = null; live.img.removeAttribute('src'); live.img.src = 'data:,' }
  if (live.photo) URL.revokeObjectURL(live.photo)
  live.el?.remove()
  Object.assign(live, { id: null, el: null, img: null, playing: false, photo: null })
}
async function camShot(id) {
  const c = (S.ha.cameras || []).find(x => x.id === id)
  if (!c) return
  try {
    const r = await fetch('/api/camera/snap?e=' + encodeURIComponent(id), { cache: 'no-store' })
    if (!r.ok) throw Error()
    const url = URL.createObjectURL(await r.blob()), a = document.createElement('a')
    const d = new Date(Number(r.headers.get('X-Image-At')) || Date.now()), p = n => String(n).padStart(2, '0')
    a.href = url; a.download = `${c.name.replace(/[^\w\- ]+/g, '').trim() || 'camera'} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}.jpg`
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000)
    toast('Momentopname bewaard')
  } catch { toast('Geen beeld voor een momentopname', 'error') }
}
// Instellingen per camera (Wijzig → camera): naam, tonen, formaat, deurbel en beweging; melding en foto per scherm.
function camSettings(c) {
  const cfg = S.settings.cameras?.[c.id] || {}, p = bellPrefs()
  const opt = (cur, none) => `<option value="">${none}</option>` + c.sensors.map(x => `<option value="${safe(x.id)}" ${x.id === cur ? 'selected' : ''}>${safe(x.name)}</option>`).join('')
  const sw = (k, label, on, dis) => `<div class="row">${label}<button role="switch" class="switch" aria-label="${safe(label)}" aria-checked="${on}" data-action="bellpref:${safe(c.id)}:${k}" ${dis ? 'disabled' : ''}></button></div>`
  return `<header><h3>${safe(c.name)}</h3>${button('close', 'Sluiten', icon('close'))}</header>
<div class="box ctl"><div class="row">Tonen in Sage Home <button role="switch" class="switch" aria-label="${safe(c.name)} tonen in Sage Home" aria-checked="${!c.lampHidden}" data-action="hide:${safe(c.id)}"></button></div>
<div class="row">Kaartgrootte<div class="seg csSeg" role="group" aria-label="Kaartgrootte">${[['small', 'Klein'], ['large', 'Groot']].map(([v, t]) => button('ksize:' + c.id + ':' + v, t, t, '', (ui.busy ? 'disabled ' : '') + 'aria-pressed="' + (camSize(c) === v) + '"')).join('')}</div></div></div>
<h4>Aanbellen en beweging</h4><div class="box ctl camCfg">
<label class="row selectRow"><span>Deurbel</span><select data-camcfg="${safe(c.id)}:bell" ${ui.busy ? 'disabled' : ''}>${opt(cfg.bell, 'Geen')}</select></label>
<label class="row selectRow"><span>Beweging</span><select data-camcfg="${safe(c.id)}:motion" ${ui.busy ? 'disabled' : ''}>${opt(cfg.motion, 'Geen')}</select></label></div>
<h4>Dit scherm</h4><div class="box ctl">${sw('on', 'Melding bij aanbellen', !!p.on?.[c.id], !cfg.bell)}${sw('photo', 'Foto in de melding', !!p.photo?.[c.id], !cfg.bell || !p.on?.[c.id])}</div>
<p class="muted favHint">${cfg.bell ? 'De melding verschijnt alleen op dit scherm, op Thuis of in de rustmodus, en verdwijnt na 15 seconden.' : 'Kies eerst welke sensor aanbellen meldt.'}</p>`
}

// ---------- Aanbellen ----------
// Per scherm (localStorage, standaard uit): een tijdelijke melding met naam en optioneel foto op Thuis of in de rustmodus.
// Geen geluid, microfoon, video of navigatie. Opnieuw bellen vernieuwt dezelfde melding; na 15 s weg.
const bellPrefs = () => { try { const p = JSON.parse(localStorage.getItem('sage-bell') || '{}'); return p && typeof p === 'object' ? p : {} } catch { return {} } }
const bellSave = p => { try { localStorage.setItem('sage-bell', JSON.stringify({ on: p.on || {}, photo: p.photo || {} })) } catch {} }
function bellTick() {
  const prev = ui.bellPrev || {}, next = {}, catchup = ui.bellCatchup
  ui.bellCatchup = false
  for (const c of S.ha.cameras || []) {
    if (!c.bell || c.hidden) continue
    const st = c.bell.id.startsWith('event.') ? String(c.bell.at || '') : c.bell.state
    next[c.id] = st
    const was = prev[c.id]
    const rang = c.bell.id.startsWith('event.') ? was !== undefined && st && st !== was : was === 'off' && st === 'on'
    if (rang && !catchup) bellRing(c)
  }
  ui.bellPrev = next
}
function bellRing(c) {
  const p = bellPrefs()
  if (!p.on?.[c.id] || ui.page !== 'home') return
  const same = ui.bell?.id === c.id
  if (!same) bellHide()
  ui.bell = { id: c.id, at: now(), img: same ? ui.bell.img : null }
  clearTimeout(bellRing.t); bellRing.t = setTimeout(() => { bellHide(); render() }, 15000)
  if (p.photo?.[c.id]) fetch('/api/camera/snap?e=' + encodeURIComponent(c.id), { cache: 'no-store' }).then(r => r.ok ? r.blob() : null).then(b => {
    if (!b || ui.bell?.id !== c.id) return
    if (ui.bell.img) URL.revokeObjectURL(ui.bell.img)
    ui.bell.img = URL.createObjectURL(b); render()
  }).catch(() => {})
  render()
}
function bellHide() {
  clearTimeout(bellRing.t)
  if (ui.bell?.img) URL.revokeObjectURL(ui.bell.img)
  ui.bell = null
}
function bellNote() {
  const b = ui.bell, c = b && (S.ha.cameras || []).find(x => x.id === b.id)
  if (!c) return ''
  return `<div class="bellNote" role="status">${b.img ? `<img alt="" src="${b.img}">` : `<span class="bellIco">${CAM_ICON.bell}</span>`}<div class="bellText"><b>Er wordt aangebeld</b><small>${safe(c.name)} · ${safe(camTime(b.at))}</small></div>${button('bellopen', 'Beeld van ' + c.name + ' openen', 'Bekijken', 'bellOpen')}${button('bellclose', 'Melding sluiten', icon('close'), 'bellX')}</div>`
}

// ---------- Afval (Afvalwijzer) ----------
// Vandaag tot middernacht, morgen vanaf het ingestelde uur (standaard 15.00, lokale tijd van de woning).
function wastePlan() {
  const w = S.ha.waste
  if (!w || typeof collectionPlan !== 'function') return []
  return collectionPlan(w.records, new Date(now()), w.zone || 'Europe/Amsterdam', S.settings.wasteHour ?? 15)
}
// Gegroepeerd per dag: [{ when: 'Vandaag', types: ['pmd', 'papier'] }, …]
function wasteGroups(plan) {
  const g = []
  for (const it of plan) { let d = g.find(x => x.when === it.when); if (!d) g.push(d = { when: it.when, date: it.date, types: [] }); d.types.push(it.type) }
  return g
}
const wasteNames = types => types.map(t => WASTE[t].name).join(' + ')
const wasteText = groups => groups.map(d => d.when + ' · ' + wasteNames(d.types)).join(' · ')
function wasteSheet() {
  const plan = wastePlan(), groups = wasteGroups(plan)
  const fmt = new Intl.DateTimeFormat(LOC, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  const day = d => fmt.format(new Date(d + 'T00:00:00Z'))
  let h = `<header><h3>Afval ophalen</h3>${button('close', 'Sluiten', icon('close'))}</header>`
  for (const g of groups) {
    const one = g.types.length === 1
    const advice = (one ? 'Zet de container met het ' + WASTE[g.types[0]].colour + ' deksel' : 'Zet ' + (g.types.length === 2 ? 'beide containers' : 'de containers')) + (g.when === 'Vandaag' ? ' aan de weg als de wagen nog niet is geweest.' : ' vanavond aan de weg.')
    h += `<section class="wasteDay"><h4>${g.when} · ${safe(day(g.date))}</h4><ul>${g.types.map(t => `<li><i style="--dot:${WASTE[t].lid}"></i>${safe(WASTE[t].name)}</li>`).join('')}</ul><p>${advice}</p></section>`
  }
  // Volgende ophaaldag per soort, zoals Afvalwijzer die meldt.
  const next = new Map()
  for (const r of S.ha.waste?.records || []) if (!next.has(r.type)) next.set(r.type, r.date)
  if (next.size) h += `<section class="wasteDay"><h4>Volgende ophaaldagen</h4><ul>${[...next].map(([t, d]) => `<li><i style="--dot:${WASTE[t].lid}"></i>${safe(WASTE[t].name)}<span>${safe(day(d))}</span></li>`).join('')}</ul></section>`
  else h += '<p class="notice">Geen ophaalgegevens van Afvalwijzer gevonden in Home Assistant.</p>'
  return h
}

function home() {
  if (isTablet()) return tabletHome()
  const { darkSky, bar, pill, scene, groups, loc, vals } = homeParts()
  // Kop met weeranimatie (canvas, 440×404). De echte tekst en knoppen liggen erboven; tikken op lege ruimte gaat naar de scène.
  // Melding (ontwerp 'Afvalwijzer'): de dag één keer per ophaaldatum, per afvalsoort een eigen stip en naam.
  const kinds = groups.reduce((n, g) => n + g.types.length, 0)
  const note = groups.length ? button('modal:waste', 'Afval: ' + groups.map(d => d.when + ' ' + d.types.map(x => WASTE[x].name).join(' en ')).join('; ') + '. Ophaalinformatie openen',
    groups.map(g => `<span class="grp"><span class="when">${safe(g.when)}</span>` + g.types.map(x => `<span class="kind" style="--dot:${WASTE[x].lid}">${safe(WASTE[x].name)}</span>`).join('') + '</span>').join(''), 'wasteNote' + (kinds > 1 ? ' multi' : '')) : ''
  const binHit = groups.length ? button('modal:waste', 'Ophaaldag bekijken, ' + groups.map(d => d.when + ' ' + wasteNames(d.types)).join('; '), '', 'binHit') : ''
  return `<div class="phone front hasnav" style="--homeSky:${ui.wxTop || bar}"><div><div class="scroll pagescroll"><div class="land ${darkSky ? 'nightsky' : ''}${proOn() ? ' pro' : ''}" style="--sky:${ui.wxTop || bar}" data-wxland>
 ${proOn() ? '<div class="pro-house proBox" data-prohouse><canvas class="proCanvas" aria-label="Woning met vijf ruimtes" role="img"></canvas></div>' : '<canvas class="wxCanvas" aria-hidden="true"></canvas>'}${yearLayer()}<div class="noteBox" aria-hidden="true"></div>${S.ha.teams?.length ? '<div class="clubBox" aria-hidden="true"></div>' : ''}${hasRobot() ? '<div class="vacBox" aria-hidden="true"></div>' : ''}
 <header class="homeHead">${pill}${note}</header>${binHit}
 <h1>Mijn woning</h1><p><span class="clock">${safe(loc)}${scene.unknown && !yearLabel() ? ' · weer onbekend' : ''}</span>${yearChip()}</p></div>
 <div class="dock">${banner()}${values(vals)}
 ${favorites()}</div></div>
 ${nav('home')}</div>${overlay()}</div>`
}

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
  const tall = k => k === 'robot' || k === 'lights'
  const favs = `<div class="favHead">${'<h3>Favorieten</h3>'}${button('modal:favs', 'Favorieten aanpassen', '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>', 'favAdd')}</div>` +
    (list.length ? `<div class="favs tFavs">${list.map(k => `<div class="tCell${tall(k) ? ' tall' : ''}">${k === 'agenda' ? agRow() : k === 'music' ? musicCard() : favCard(k)}</div>`).join('')}</div>` : '<p class="notice">Nog geen favorieten. Voeg ze toe met de plusknop.</p>')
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

// ---------- Verlichting (kamerfilters, tegels, bediening, iconen) ----------
const lampGone = l => !S.ha.connected || l.state === 'unavailable' || l.state === 'unknown'
// Tekst op de tegel: Uit, het eigen percentage (ook 100%), Aan zonder helderheid, of Onbeschikbaar.
const lampTileState = l => lampGone(l) ? 'Onbeschikbaar' : l.state !== 'on' ? 'Uit' : l.dim && l.brightness != null ? l.brightness + '%' : 'Aan'
function defaultLampIcon(l) {
  const n = (l.name + ' ' + (l.area || '')).toLowerCase()
  if (/kerst|christmas|xmas/.test(n)) return 'ChristmasLights'
  if (/strip|ledstrip/.test(n)) return 'LightStrip'
  if (/grondspot|grond spot|ground/.test(n)) return 'GroundSpot'
  if (/bureau/.test(n)) return 'LampDesk'
  if (/sta(an)?lamp|vloer/.test(n)) return 'LampFloor'
  if (/spots|kookeiland|erker/.test(n)) return 'Spots'
  if (/spot|pui/.test(n)) return 'Spotlight'
  if (/hang|eettafel|plafond/.test(n)) return 'LampCeiling'
  if (/up.?down|boven.?en.?onder|op.?en.?neer/.test(n)) return 'LampWallUpDown'
  if (/wand|koffie/.test(n)) return 'LampWallDown'
  if (/tafel|bed|nacht/.test(n)) return 'Lamp'
  if (/tuin|buiten|overkapping|pad/.test(n)) return 'SunDim'
  return 'Lightbulb'
}
const lampIconName = l => { const k = S.settings.lightIcons?.[l.id]; return LIGHT_ICONS[k] ? k : defaultLampIcon(l) }
const lampIcon = l => LIGHT_ICONS[lampIconName(l)].svg
// Kamers uit Home Assistant op stabiele area_id; lampen zonder ruimte onder Overig (achteraan).
function lightAreas() {
  const visible = S.ha.lights.filter(l => !l.hidden).concat((S.ha.media || []).filter(m => !m.hidden), (S.ha.covers || []).filter(c => !c.hidden), (S.ha.climates || []).filter(c => !c.hidden), (S.ha.kitchen || []).filter(k => !k.hidden), (S.ha.cameras || []).filter(c => !c.hidden))
  const map = new Map()
  for (const l of visible) {
    if (!map.has(l.areaId)) map.set(l.areaId, { id: l.areaId, name: l.areaId === '_none' ? 'Overig' : l.area || 'Overig', lights: [] })
    map.get(l.areaId).lights.push(l)
  }
  const list = [...map.values()]
  // Klimaattegels (twee rijen hoog) vooraan in hun kamer, links naast de lampen.
  // Grote keukenkaarten (ook twee rijen) direct daarna; verder blijft de volgorde zoals hij was.
  const span = d => isClimate(d) ? 2 : (isKitchen(d) && kitchenSize(d) === 'large') || (isCamera(d) && camSize(d) === 'large') ? 1 : 0
  for (const a of list) a.lights.sort((x, y) => span(y) - span(x))
  // Eigen kamervolgorde (Wijzig): bekende kamers in die volgorde, nieuwe kamers erachter in de oude volgorde.
  const order = S.settings.areaOrder || [], rank = id => { const i = order.indexOf(id); return i < 0 ? order.length : i }
  list.sort((x, y) => rank(x.id) - rank(y.id))
  return list.filter(a => a.id !== '_none').concat(list.filter(a => a.id === '_none'))
}
const isMedia = d => d.id.startsWith('media_player.')
// Actief = lamp aan, of speler aan/speelt (niet uit, stand-by of onbereikbaar).
const isCover = d => d.id.startsWith('cover.')
const isActive = d => isKitchen(d) ? ['run', 'heat', 'ready', 'pause', 'action'].includes(d.phase) : isClimate(d) ? climOn(d) : isCover(d) ? !coverGone(d) && d.state !== 'closed' : !lampGone(d) && (isMedia(d) ? !['off', 'standby'].includes(d.state) : d.state === 'on')
const litCount = list => list.filter(l => !isMedia(l) && !isCover(l) && !isClimate(l) && !isKitchen(l) && isActive(l)).length
// Rolluiken tellen niet mee als 'aan': de lampenteller (en spelers) blijft apart.
const activeCount = list => list.filter(d => !isCover(d) && isActive(d)).length

// ---------- Mediaspelers ----------
// Iconen voor mediaspelers (kiesbaar per speler in Wijzig; standaard afgeleid uit naam en soort).
const MEDIA_ICONS = {
  HomePodMini: { label: "HomePod mini", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12.5\" r=\"8\"/><ellipse cx=\"12\" cy=\"7.3\" rx=\"4.3\" ry=\"1.5\"/></svg>" },
  HomePod: { label: "HomePod", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M6 6.5C6 4.6 8.7 3 12 3s6 1.6 6 3.5v11c0 1.9-2.7 3.5-6 3.5s-6-1.6-6-3.5z\"/><ellipse cx=\"12\" cy=\"6.5\" rx=\"3.6\" ry=\"1.3\"/></svg>" },
  Speaker: { label: "Speaker", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect width=\"16\" height=\"20\" x=\"4\" y=\"2\" rx=\"2\" /> <path d=\"M12 6h.01\" /> <circle cx=\"12\" cy=\"14\" r=\"4\" /> <path d=\"M12 14h.01\" /></svg>" },
  Soundbar: { label: "Soundbar", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"2\" y=\"9.5\" width=\"20\" height=\"6\" rx=\"3\"/><path d=\"M6.5 12.5h.01M10 12.5h.01M14 12.5h.01M17.5 12.5h.01\"/></svg>" },
  Tv: { label: "Tv", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m17 2-5 5-5-5\" /> <rect width=\"20\" height=\"15\" x=\"2\" y=\"7\" rx=\"2\" /></svg>" },
  AppleTv: { label: "Apple TV", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"4\" y=\"7\" width=\"16\" height=\"10\" rx=\"3.2\"/><path d=\"M8.5 20h7\"/></svg>" },
  Console: { label: "Spelcomputer", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><line x1=\"6\" x2=\"10\" y1=\"11\" y2=\"11\" /> <line x1=\"8\" x2=\"8\" y1=\"9\" y2=\"13\" /> <line x1=\"15\" x2=\"15.01\" y1=\"12\" y2=\"12\" /> <line x1=\"18\" x2=\"18.01\" y1=\"10\" y2=\"10\" /> <path d=\"M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258q-.01-.075-.017-.151A4 4 0 0 0 17.32 5\" /></svg>" },
  Radio: { label: "Radio", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M16.247 7.761a6 6 0 0 1 0 8.478\" /> <path d=\"M19.075 4.933a10 10 0 0 1 0 14.134\" /> <path d=\"M4.925 19.067a10 10 0 0 1 0-14.134\" /> <path d=\"M7.753 16.239a6 6 0 0 1 0-8.478\" /> <circle cx=\"12\" cy=\"12\" r=\"2\" /></svg>" },
  Cast: { label: "Cast", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6\" /> <path d=\"M2 12a9 9 0 0 1 8 8\" /> <path d=\"M2 16a5 5 0 0 1 4 4\" /> <line x1=\"2\" x2=\"2.01\" y1=\"20\" y2=\"20\" /></svg>" },
  Laptop: { label: "Laptop", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2z\" /> <path d=\"M20.054 15.987H3.946\" /></svg>" },
  Phone: { label: "Telefoon", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"6\" y=\"2\" width=\"12\" height=\"20\" rx=\"2\" ry=\"2\" /> <path d=\"M12 18h.01\" /></svg>" }
}
function defaultMediaIcon(m) {
  const s = (m.haName || m.name) + ' ' + m.id
  return /homepod.?mini/i.test(s) ? 'HomePodMini' : /homepod/i.test(s) ? 'HomePod' : /\batv|apple.?tv/i.test(s) ? 'AppleTv' : /playstation|ps5|xbox|switch/i.test(s) ? 'Console'
    : /soundbar|tv.?speaker|beam|\barc\b/i.test(s) ? 'Soundbar' : /radio/i.test(s) ? 'Radio' : /macbook|laptop/i.test(s) ? 'Laptop' : /iphone|phone|xiaomi|redmi/i.test(s) ? 'Phone'
    : /chromecast|\bcast\b/i.test(s) ? 'Cast' : m.kind === 'tv' ? 'Tv' : 'Speaker'
}
const mediaIconName = m => { const k = S.settings.lightIcons?.[m.id]; return MEDIA_ICONS[k] ? k : defaultMediaIcon(m) }
const mediaIcon = m => MEDIA_ICONS[mediaIconName(m)].svg
const MEDIA_SVG = {
  tv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="15" x="2" y="7" rx="2"/><path d="m17 2-5 5-5-5"/></svg>',
  speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="16" height="20" x="4" y="2" rx="2"/><path d="M12 6h.01"/><circle cx="12" cy="14" r="4"/><path d="M12 14h.01"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6 3 20 12 6 21Z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1.5"/><rect x="14" y="4" width="5" height="16" rx="1.5"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 20 9 12l10-8Z"/><path d="M5 19V5" fill="none"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 4 10 8-10 8Z"/><path d="M19 5v14" fill="none"/></svg>'
}
const mediaOn = m => isActive(m)
function mediaText(m) {
  if (lampGone(m)) return 'Onbeschikbaar'
  if (['off', 'standby'].includes(m.state)) return 'Uit'
  const what = m.title ? m.title + (m.artist ? ' – ' + m.artist : '') : m.app || m.source || ''
  if (m.state === 'playing') return what ? 'Speelt · ' + what : 'Speelt'
  if (m.state === 'paused') return what ? 'Pauze · ' + what : 'Pauze'
  return what || 'Aan'
}
// Tik op het icoon: aan/uit als de speler dat kan, anders afspelen/pauze.
const mediaQuick = m => m.can.on && m.can.off ? (mediaOn(m) ? 'off' : 'on') : m.can.pause || m.can.play ? 'play_pause' : null
function sendMedia(id, action, value) {
  const m = S.ha.media.find(x => x.id === id)
  if (!m || lampGone(m)) return
  return act('media', () => call('POST', '/api/media', { entity_id: id, action, value }))
}
// ---------- Muziek (Music Assistant, ontwerp 'Muziek en menu') ----------
// Eén gedeelde spelerstatus: de kaart op Thuis, de minispeler in de bibliotheek en de detailspeler tonen dezelfde
// (groeps)speler uit S.ha.media. Navigeren start of stopt nooit muziek; alleen expliciete knoppen sturen opdrachten.
ui.music = { player: store.get('musicPlayer', null), tab: 'foryou', rpages: 1, cache: {}, searching: false, q: '', results: null, seq: 0, status: null, statusAt: 0, pages: 1, timer: 0, busy: '' }
// Alle Music Assistant-spelers, ook als je ze onder Apparaten verbergt (daar verberg je vaak juist de MA-dubbelganger).
const maPlayers = () => (S?.ha.media || []).filter(m => m.ma)
// Speakers die je bij Muziek kunt kiezen (Meer → Muziek); alle MA-spelers min de uitgezette.
const musicChoice = () => maPlayers().filter(m => !(S.settings.musicHidden || []).includes(m.id))
function musicPlayer() {
  const list = musicChoice()
  if (!list.length) return null
  return list.find(m => m.id === ui.music.player) || list.find(m => m.state === 'playing') || list[0]
}
// Lid van een groep: toon de status van de hoofdspeler (eerste in group_members).
function musicSource(p) {
  if (p?.group?.length && p.group[0] !== p.id) return (S.ha.media || []).find(m => m.id === p.group[0]) || p
  return p
}
const musicRoom = m => m.area || m.name
function musicGroupLabel(p) {
  const ids = p.group?.length ? p.group : [p.id]
  return ids.map(id => (S.ha.media || []).find(x => x.id === id)).filter(Boolean).map(musicRoom).join(' + ')
}
const musicActive = p => !!p && ['playing', 'paused', 'buffering'].includes(p.state) && !!p.title
const MUSIC_EQ = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-3v13M9 18a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M21 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0"/></svg>'
const mCover = (src, cls) => src ? `<span class="${cls}" style="--img:url('${safe(src)}')"></span>` : `<span class="${cls} none">${MUSIC_EQ}</span>`
function musicCard(mini) {
  const p0 = musicPlayer()
  if (!p0) return mini ? '' : `<div class="musicCard">${button('go:music', 'Muziek: geen Music Assistant-speler gevonden', mCover(null, 'mcArt') + '<span class="mcText"><b>Muziek</b><small>Geen Music Assistant-speler gevonden</small></span>', 'mcOpen')}</div>`
  const p = musicSource(p0), active = musicActive(p), gone = lampGone(p), room = musicGroupLabel(p)
  const info = active ? `<b>${safe(p.title)}</b><small>${safe([p.artist, room].filter(Boolean).join(' · '))}</small>` : `<b>Kies muziek</b><small>${safe((gone ? 'Niet bereikbaar · ' : '') + room)}</small>`
  const open = active ? button('lamp:' + p.id, 'Speler openen, ' + p.title + (p.artist ? ' van ' + p.artist : '') + ', ' + room, mCover(p.art, 'mcArt') + `<span class="mcText">${info}</span>`, 'mcOpen')
    : button('go:music', 'Kies muziek, ' + room, mCover(null, 'mcArt') + `<span class="mcText">${info}</span>`, 'mcOpen')
  const pp = active && (p.can.pause || p.can.play) ? button('mcpp:' + p.id, p.state === 'playing' ? 'Pauzeren' : 'Afspelen', p.state === 'playing' ? MEDIA_SVG.pause : MEDIA_SVG.play, 'mcBtn', gone ? 'disabled' : '') : ''
  return `<div class="musicCard${mini ? ' mini' : ''}">${open}${pp}${button('go:music', 'Muziekbibliotheek openen', MUSIC_EQ, 'mcBtn')}</div>`
}
function musicStatus() {
  if (S?.ha.connected && now() - ui.music.statusAt > 600000) {
    ui.music.statusAt = now()
    call('GET', '/api/music').then(s => { ui.music.status = s; requestRender() }).catch(() => {})
  }
  return ui.music.status
}
// Spelerinfo (soort, merk/model, met wie samen kan spelen). Rechtstreeks uit MA als dat gekoppeld is.
function musicInfo(force) {
  const c = ui.music.pinfo
  if (S?.ha.connected && !ui.music.pinfoBusy && (force || !c || now() - c.at > 60000)) {
    ui.music.pinfoBusy = true
    call('GET', '/api/music/players').then(r => { ui.music.pinfo = { ...r, at: now(), by: Object.fromEntries((r.players || []).map(p => [p.id, p])) } }).catch(() => {}).finally(() => { ui.music.pinfoBusy = false; requestRender() })
  }
  return ui.music.pinfo
}
const mInfo = id => ui.music.pinfo?.by?.[id] || null
// Leesbare regel per speler: "Keuken · HomePod (AirPlay)"; dubbele delen vallen weg.
function musicLabel(m) {
  const i = mInfo(m.id), room = musicRoom(m), name = i?.maName || m.name
  return room + (name && name !== room ? ' · ' + name : '')
}
function musicKind(m) {
  const i = mInfo(m.id)
  if (!i) return ''
  // "Sonos · Sonos Era 100" → "Sonos · Era 100"
  const model = i.provider && i.model.toLowerCase().startsWith(i.provider.toLowerCase() + ' ') ? i.model.slice(i.provider.length + 1) : i.model
  return [i.provider, model].filter(Boolean).join(' · ')
}
const musicDirect = () => !!ui.music.status?.direct?.connected
// Bibliotheek ophalen met cache (5 min); oude gegevens blijven zichtbaar tijdens verversen.
// Beschikbare rijen (eigen + Music Assistant-startpagina) en de gekozen volgorde.
function musicRows() {
  const c = mFetch('rows', '/api/music/rows')
  return c.data?.rows || null
}
const musicRowKeys = () => Array.isArray(S.settings.musicRows) ? S.settings.musicRows : ['sage:recent', 'sage:playlists']
function mFetch(key, url) {
  const c = ui.music.cache[key]
  if (c && !c.loading && (c.data || c.err) && now() - c.at < 300000) return c
  if (!c?.loading && S?.ha.connected) {
    ui.music.cache[key] = { ...(c || {}), loading: true }
    call('GET', url).then(d => { ui.music.cache[key] = { data: d, at: now() } }).catch(e => { ui.music.cache[key] = { data: c?.data, err: e.message, at: now() } }).finally(requestRender)
  }
  return ui.music.cache[key] || {}
}
function mRow(it, dis) {
  const fav = musicDirect() ? button('mfav:' + it.uri, (it.fav ? 'Uit favorieten halen: ' : 'Aan favorieten toevoegen: ') + it.name, icon('star'), 'mAdd mFav' + (it.fav ? ' on' : ''), 'aria-pressed="' + it.fav + '"') : ''
  if (mOpens(it)) return `<li class="mRow">${button('mopen:' + it.uri, 'Openen: ' + it.name + (it.sub ? ', ' + it.sub : ''), mCover(it.img, 'mCov') + `<span class="mText"><b>${safe(it.name)}</b><small>${safe(it.sub)}</small></span>`, 'mMain')}${fav}</li>`
  return `<li class="mRow">${button('mplay:' + it.uri, 'Afspelen: ' + it.name + (it.sub ? ', ' + it.sub : ''), mCover(it.img, 'mCov') + `<span class="mText"><b>${safe(it.name)}</b><small>${safe(it.sub)}</small></span>`, 'mMain', dis)}${fav}${it.type === 'track' ? button('madd:' + it.uri, 'Toevoegen aan wachtrij: ' + it.name, icon('plus'), 'mAdd', dis) : ''}</li>`
}
const mOpens = it => it.type === 'playlist' || it.type === 'album'
function mCard(it, dis) {
  if (mOpens(it)) return button('mopen:' + it.uri, 'Openen: ' + it.name + (it.sub ? ', ' + it.sub : ''), mCover(it.img, 'mPl') + `<b>${safe(it.name)}</b>${it.sub ? `<small>${safe(it.sub)}</small>` : ''}`, 'mCard')
  return button('mplay:' + it.uri, 'Afspelen: ' + it.name, mCover(it.img, 'mPl') + `<b>${safe(it.name)}</b>${it.sub ? `<small>${safe(it.sub)}</small>` : ''}`, 'mCard', dis)
}
const M_TYPE = { track: 'Nummer', album: 'Album', playlist: 'Afspeellijst', artist: 'Artiest', radio: 'Radio', podcast: 'Podcast', audiobook: 'Luisterboek' }
function mTopCard(it, label, size, dis) {
  const inner = `<span class="mtImg"${it.img ? ` style="--img:url('${safe(it.img)}')"` : ''}></span><span class="mtText">${label ? `<em>${safe(label)}</em>` : ''}<small>${M_TYPE[it.type] || ''}</small><b>${safe(it.name)}</b>${it.sub ? `<span class="mtSub">${safe(it.sub)}</span>` : ''}</span>`
  const cls = 'mTopCard' + (size ? ' ' + size : '')
  return mOpens(it) ? button('mopen:' + it.uri, 'Openen: ' + it.name + (it.sub ? ', ' + it.sub : ''), inner, cls) : button('mplay:' + it.uri, 'Afspelen: ' + it.name, inner, cls, dis)
}
const mState = (c, what) => c.data ? '' : c.err ? `<p class="mNote" role="alert">${safe(c.err)}</p>` : `<p class="mNote" role="status">${what} laden…</p>`
function musicPage() {
  musicStatus(); musicInfo()
  const p0 = musicPlayer(), p = p0 && musicSource(p0), dis = !p0 || lampGone(p0) ? 'disabled' : ''
  const head = `<div class="lightsHead pageHead agHead"><h1>Muziek</h1>${musicChoice().length ? button('modal:mspeaker', 'Speaker kiezen, nu ' + (musicPlayer() ? musicLabel(musicPlayer()) : 'geen'), icon('speaker'), 'agBtn mSpkBtn') : ''}${button('musicsearch', ui.music.searching ? 'Zoeken sluiten' : 'Zoeken', ui.music.searching ? icon('close') : icon('search'), 'agBtn' + (ui.music.searching ? ' on' : ''), 'aria-pressed="' + ui.music.searching + '"')}</div>`
  const players = musicChoice()
  if (ui.music.open && players.length) return musicListPage(p0, dis)
  let html = ''
  if (!S.ha.connected) html += '<p class="warn">Home Assistant is niet verbonden.</p>'
  else if (!players.length) html += `<div class="agEmpty"><p>Er is geen Music Assistant-speler gevonden. Controleer de Music Assistant-integratie in Home Assistant.</p></div>`
  if (players.length && ui.music.searching) {
    html += `<label class="mSearch">${icon('search')}<input type="search" data-field="musicq" value="${safe(ui.music.q)}" placeholder="Nummers, artiesten, afspeellijsten, radio" aria-label="Zoeken in muziek" autocomplete="off" enterkeyhint="search"></label>`
    const r = ui.music.results
    if (ui.music.q.trim().length < 2) html += '<p class="mNote">Typ minstens twee tekens.</p>'
    else if (!r) html += '<p class="mNote" role="status">Zoeken…</p>'
    else if (r.err) html += `<p class="mNote" role="alert">${safe(r.err)}</p>`
    else {
      const sec = (t, list, card) => list?.length ? `<h3 class="mH">${t}</h3>` + (card ? `<div class="mGrid">${list.map(x => mCard(x, dis)).join('')}</div>` : `<ul class="mList">${list.map(x => mRow(x, dis)).join('')}</ul>`) : ''
      const out = sec('Nummers', r.tracks) + sec('Afspeellijsten', r.playlists, true) + sec('Albums', r.albums, true) + sec('Radio', r.radio, true) + sec('Artiesten', r.artists)
      html += out || '<p class="mNote">Niets gevonden.</p>'
    }
  } else if (players.length) {
    const tabs = [['foryou', 'Voor jou'], ['favs', 'Favorieten'], ['tracks', 'Nummers'], ['radio', 'Radio']]
    html += `<div class="mTabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-action="mtab:${k}" aria-selected="${ui.music.tab === k}">${l}</button>`).join('')}</div>`
    if (ui.music.tab === 'foryou') {
      // Rijen zoals gekozen in Meer → Muziek; standaard Recent afgespeeld en Afspeellijsten.
      const keys = musicRowKeys(), names = musicRows()
      // Topkeuzes voor jou (zoals Music Assistant): het eerste item van elke rij, met de rij als label. De eerste groot, de rest
      // klein in kolommen van twee ernaast; de rij schuift opzij zoals de andere kaartrijen.
      const picks = []
      for (const key of keys) {
        const c = ui.music.cache['row:' + key], it = c?.data?.items?.[0]
        if (!it || picks.some(p => p.it.uri === it.uri)) continue
        picks.push({ it, label: names?.find(r => r.key === key)?.name || (key === 'sage:recent' ? 'Recent afgespeeld' : key === 'sage:playlists' ? 'Afspeellijsten' : '') })
        if (picks.length === 7) break
      }
      if (picks.length >= 2) html += '<h3 class="mH">Topkeuzes voor jou</h3><div class="mTop">' + picks.map((p, i) => mTopCard(p.it, p.label, i === 0 ? 'big' : i === picks.length - 1 && i % 2 === 1 ? 'tall' : '', dis)).join('') + '</div>'
      for (const key of keys) {
        const c = mFetch('row:' + key, '/api/music/row?key=' + encodeURIComponent(key))
        const title = names?.find(r => r.key === key)?.name || (key === 'sage:recent' ? 'Recent afgespeeld' : key === 'sage:playlists' ? 'Afspeellijsten' : '')
        if (c.err && !c.data) continue
        if (c.data && !c.data.items.length) continue
        html += `<h3 class="mH">${safe(title || 'Muziek')}</h3>` + (mState(c, title || 'Muziek') || `<div class="mGrid">${c.data.items.map(x => mCard(x, dis)).join('')}</div>`)
      }
      if (!keys.length) html += '<p class="mNote">Kies onder Meer → Muziek welke rijen je hier wilt zien.</p>'
    } else if (ui.music.tab === 'favs') {
      const ft = mFetch('favt', '/api/music/library?type=track&favorite=1&order=name'), fp = mFetch('favp', '/api/music/library?type=playlist&favorite=1&order=name')
      if (fp.data?.items.length) html += '<h3 class="mH">Afspeellijsten</h3>' + `<div class="mGrid">${fp.data.items.map(x => mCard(x, dis)).join('')}</div>`
      html += '<h3 class="mH">Nummers</h3>' + (mState(ft, 'Favorieten') || (ft.data.items.length ? `<ul class="mList">${ft.data.items.map(x => mRow(x, dis)).join('')}</ul>` : '<p class="mNote">Nog geen favoriete nummers in Music Assistant.</p>'))
    } else if (ui.music.tab === 'radio') {
      // Radiozenders uit de bibliotheek van Music Assistant (bijvoorbeeld via TuneIn of Radio Browser); tik = direct afspelen.
      const fr = mFetch('favr', '/api/music/library?type=radio&favorite=1&order=name')
      let all = [], more = false, state = ''
      for (let i = 0; i < ui.music.rpages; i++) {
        const c = mFetch('radio' + i, '/api/music/library?type=radio&order=name&offset=' + i * 40)
        if (!c.data) { state = mState(c, 'Zenders'); break }
        all = all.concat(c.data.items); more = c.data.more
      }
      const favs = fr.data?.items || [], favSet = new Set(favs.map(x => x.uri)), rest = all.filter(x => !favSet.has(x.uri))
      const grid = list => `<div class="mGrid">${list.map(x => mCard(x, dis)).join('')}</div>`
      if (favs.length) html += '<h3 class="mH">Favoriete zenders</h3>' + grid(favs)
      if (rest.length) html += `<h3 class="mH">${favs.length ? 'Alle zenders' : 'Zenders'}</h3>` + grid(rest)
      if (!favs.length && !all.length) html += state || '<p class="mNote">Nog geen radiozenders in je bibliotheek. Voeg ze toe in Music Assistant, bijvoorbeeld via TuneIn of Radio Browser.</p>'
      else if (state) html += state
      if (more && !state) html += button('mmoreradio', 'Meer zenders laden', 'Meer laden', 'link mMore')
    } else {
      let all = [], more = false, state = ''
      for (let i = 0; i < ui.music.pages; i++) {
        const c = mFetch('tracks' + i, '/api/music/library?type=track&order=name&offset=' + i * 40)
        if (!c.data) { state = mState(c, 'Nummers'); break }
        all = all.concat(c.data.items); more = c.data.more
      }
      html += '<h3 class="mH">Nummers</h3>' + (all.length ? `<ul class="mList">${all.map(x => mRow(x, dis)).join('')}</ul>` : state || '<p class="mNote">Geen nummers in je bibliotheek.</p>')
      if (all.length && state) html += state
      if (more && !state) html += button('mmore', 'Meer nummers laden', 'Meer laden', 'link mMore')
    }
  }
  // Minispeler boven de menubalk; verborgen zodra een detailweergave of venster open is.
  const mini = p && musicActive(p) && !ui.modal ? `<div class="mMini">${musicCard(true)}</div>` : ''
  return `<div class="phone lightsPage agendaPage musicPage hasnav${mini ? ' hasMini' : ''}"><div ${ui.modal ? 'inert' : ''}><div class="scroll">${head}${banner()}${html}</div>${mini}${nav('music')}</div>${overlay()}</div>`
}
// Inhoud van een afspeellijst of album: grote hoes, afspelen, en de nummers; tik op een nummer = vanaf daar afspelen.
function musicListPage(p0, dis) {
  const uri = ui.music.open, host = p0 && musicSource(p0)
  const c = mFetch('items:' + uri, '/api/music/items?uri=' + encodeURIComponent(uri) + '&player=' + encodeURIComponent(host?.id || ''))
  // Hoes: die van de lijst zelf, anders die van de kaart waarop je tikte (MA geeft niet altijd een hoes bij de lijst).
  const known = musicItem(uri), it = c.data?.item ? { ...c.data.item, sub: c.data.item.sub || known?.sub || '' } : known || { uri, name: 'Afspeellijst', sub: '' }
  // Meerdere lagen: lukt de eerste hoes niet, dan is de volgende eronder zichtbaar.
  const pics = [...new Set([c.data?.item?.img, known?.img, ...(c.data?.tracks || []).map(t => t.img)].filter(Boolean))].slice(0, 3)
  const cover = pics.length ? `<span class="mHeroCov" style="--imgs:${pics.map(u => `url('${safe(u)}')`).join(', ')}"></span>` : mCover(null, 'mHeroCov')
  const tracks = c.data?.tracks || [], secs = tracks.reduce((n, t) => n + (t.dur || 0), 0)
  const len = s => s >= 3600 ? Math.floor(s / 3600) + ' u ' + Math.round(s % 3600 / 60) + ' min' : Math.round(s / 60) + ' min'
  const meta = [tracks.length ? tracks.length + (tracks.length === 1 ? ' nummer' : ' nummers') : '', secs ? len(secs) : ''].filter(Boolean).join(' · ')
  const head = `<div class="lightsHead pageHead agHead">${button('mclose', 'Terug naar muziek', icon('chevl'), 'agBtn')}<h1 class="mListTitle">${it.type === 'album' ? 'Album' : 'Afspeellijst'}</h1></div>`
  let html = `<div class="mHero">${cover}<h2>${safe(it.name)}</h2>${it.sub ? `<p class="mHeroSub">${safe(it.sub)}</p>` : ''}${meta ? `<small class="mHeroMeta">${meta}</small>` : ''}
 <div class="mHeroBtns">${button('mlist:play', 'Afspelen: ' + it.name, icon('play') + 'Afspelen', 'mBig go', dis)}${button('mlist:shuffle', 'Willekeurig afspelen: ' + it.name, '<span aria-hidden="true">' + MPI.shuffle + '</span>', 'mBig mRound', dis)}${button('mlpnext:' + uri, 'Speel hierna: ' + it.name, icon('listmusic'), 'mBig mRound', dis)}</div></div>`
  if (!c.data) html += mState(c, 'Nummers')
  else if (!tracks.length) html += '<p class="mNote">Deze lijst is leeg.</p>'
  else html += `<ol class="mList mTracks">${tracks.map((t, i) => `<li class="mRow">${button('mfrom:' + i, 'Afspelen vanaf ' + t.name + (t.sub ? ', ' + t.sub : ''), `<span class="mNr">${i + 1}</span><span class="mText"><b>${safe(t.name)}</b><small>${safe([t.sub, t.dur ? mmss(t.dur) : ''].filter(Boolean).join(' · '))}</small></span>`, 'mMain', dis)}${button('madd:' + t.uri, 'Toevoegen aan wachtrij: ' + t.name, icon('plus'), 'mAdd', dis)}</li>`).join('')}</ol>`
  const mini = p0 && musicActive(musicSource(p0)) && !ui.modal ? `<div class="mMini">${musicCard(true)}</div>` : ''
  return `<div class="phone lightsPage agendaPage musicPage hasnav${mini ? ' hasMini' : ''}"><div ${ui.modal ? 'inert' : ''}><div class="scroll">${head}${banner()}${html}</div>${mini}${nav('music')}</div>${overlay()}</div>`
}
function musicSearch() {
  const q = ui.music.q.trim(), seq = ++ui.music.seq
  ui.music.results = null
  if (q.length < 2) return render()
  render()
  call('GET', '/api/music/search?q=' + encodeURIComponent(q))
    .then(r => { if (seq === ui.music.seq) ui.music.results = r })
    .catch(e => { if (seq === ui.music.seq) ui.music.results = { err: e.message } })
    .finally(() => { if (seq === ui.music.seq && ui.page === 'music') render() })
}
function musicPlay(uri, enqueue, start, shuffle) {
  const p0 = musicPlayer()
  if (!p0 || lampGone(p0)) return toast('Geen speler beschikbaar', 'error')
  const host = musicSource(p0)
  return call('POST', '/api/music', { action: 'play', player: host.id, uri, enqueue, ...(start ? { start } : {}), ...(typeof shuffle === 'boolean' ? { shuffle } : {}) })
    .then(() => { if (enqueue === 'add') toast('Achteraan de wachtrij gezet'); else if (enqueue === 'next') toast('Speelt hierna'); mp.qKey = '' })
    .catch(e => toast(e.message, 'error'))
}
// Lang drukken op een nummer, album of afspeellijst: keuzemenu (nu, hierna, achteraan, ster).
const musicItem = uri => Object.values(ui.music.cache).flatMap(c => c?.data?.items || []).concat(...['tracks', 'playlists', 'albums', 'artists'].map(k => ui.music.results?.[k] || [])).find(x => x.uri === uri)
function musicItemSheet(uri) {
  const it = musicItem(uri) || { uri, name: 'Muziek', sub: '' }
  const opt = (a, ic, label) => button(a + ':' + uri, label + ': ' + it.name, icon(ic) + `<div>${label}</div>`, 'choice', ui.busy ? 'disabled' : '')
  return `<header>${mCover(it.img, 'mCov')}<h3 class="mSheetTitle">${safe(it.name)}${it.sub ? `<small>${safe(it.sub)}</small>` : ''}</h3>${button('close', 'Sluiten', icon('close'))}</header>`
    + opt('mlpplay', 'play', 'Nu afspelen') + opt('mlpnext', 'listmusic', 'Speel hierna') + opt('mlpadd', 'plus', 'Achteraan de wachtrij')
    + (musicDirect() ? opt('mlpfav', 'star', it.fav ? 'Uit favorieten' : 'Aan favorieten toevoegen') : '')
}
// Speaker kiezen (knop naast zoeken): alleen de kiesbare speakers; de keuze geldt voor afspelen en de minispeler.
function musicSpeakerSheet() {
  musicInfo()
  const cur = musicPlayer()
  return `<header><h3>Speel af op</h3>${button('close', 'Sluiten', icon('close'))}</header>` + musicChoice().map(m => {
    const on = cur?.id === m.id, p = musicSource(m), sub = [lampGone(m) ? 'Niet bereikbaar' : musicActive(p) ? 'Speelt ' + p.title : '', musicKind(m)].filter(Boolean).join(' · ')
    return button('mspkset:' + m.id, musicLabel(m) + (sub ? ', ' + sub : '') + (on ? ', gekozen' : ''), icon('speaker') + `<div>${safe(musicLabel(m))}${sub ? `<small>${safe(sub)}</small>` : ''}</div>` + (on ? icon('check') : ''), 'choice mRoom' + (on ? ' picked' : ''), 'aria-pressed="' + on + '"')
  }).join('')
}
// Kamers kiezen: alleen spelers die groeperen ondersteunen; de hoofdspeler blijft. Elke tik is één opdracht.
function musicRoomsSheet() {
  const host = (S.ha.media || []).find(m => m.id === ui.modal.id)
  if (!host) return `<header><h3>Speel af in</h3>${button('close', 'Sluiten', icon('close'))}</header><p>Deze speler bestaat niet meer.</p>`
  const members = host.group?.length ? host.group : [host.id]
  musicInfo()
  const hi = mInfo(host.id)
  const rows = maPlayers().filter(m => m.id === host.id || members.includes(m.id) || !(S.settings.musicHidden || []).includes(m.id)).map(m => {
    const isHost = m.id === host.id, on = members.includes(m.id), kind = musicKind(m)
    const other = hi && !hi.with.includes(m.id) && host.canGroup && m.canGroup && !lampGone(m)
    const can = host.canGroup && m.canGroup && !lampGone(m) && !other
    const label = musicLabel(m)
    const why = isHost ? 'Hoofdspeler' : lampGone(m) ? 'Niet bereikbaar' : !m.canGroup ? 'Kan niet meespelen' : other ? 'Kan niet samen met ' + (hi.provider || 'deze speler') : ''
    const sub = [why, kind].filter(Boolean).join(' · ')
    return button(isHost ? 'noop' : 'mjoin:' + m.id, label + (kind ? ', ' + kind : '') + (isHost ? ', hoofdspeler' : on ? ', speelt mee. Tik om te stoppen' : can ? ', tik om mee te laten spelen' : ', ' + why.toLowerCase()),
      icon('speaker') + `<div>${safe(label)}${sub ? `<small>${safe(sub)}</small>` : ''}</div>` + (on ? icon('check') : can ? icon('plus') : ''), 'choice mRoom' + (on ? ' picked' : ''), (isHost || (!can && !on) || ui.music.busy ? 'disabled ' : '') + 'aria-pressed="' + on + '"')
  }).join('')
  return `<header><h3>Speel af in</h3>${button('mroomsdone:' + host.id, 'Klaar', 'Klaar', 'link')}</header><p>${host.canGroup ? 'Kies één of meer kamers. Het volume per kamer blijft zoals het is.' : 'Deze speler kan geen kamers samenvoegen.'}</p>${rows}`
}

// ---------- Klimaat (climate.*, ontwerp 'Klimaat in Apparaten') ----------
// Alles uit Home Assistant: current_temperature groot, temperature (of low/high) als doel, hvac_action als activiteit.
// Slepen en toetsen werken lokaal bij; bij loslaten één set_temperature, ± gebundeld binnen 350 ms. Openen stuurt nooit iets.
const isClimate = d => d.id.startsWith('climate.')
const isCamera = d => d.kind === 'camera'
const isKitchen = d => d.kind === 'oven' || d.kind === 'microwave' || d.kind === 'dishwasher'
const CLIM_MODE = { off: 'Uit', heat: 'Verwarmen', cool: 'Koelen', heat_cool: 'Verwarmen en koelen', auto: 'Automatisch', dry: 'Drogen', fan_only: 'Ventileren' }
const CLIM_ACT = { heating: 'Verwarmt', preheating: 'Voorverwarmen', cooling: 'Koelt', idle: 'Stand-by', drying: 'Droogt', fan: 'Ventileert', defrosting: 'Ontdooit' }
const CLIM_SVG = {
  heat: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 13.5V5a3 3 0 0 0-6 0v8.5a5 5 0 1 0 6 0ZM11 9v9m6-12h3m-3 4h2"/></svg>',
  cool: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4M20 14l-4 1 1 4M4 14l4 1-1 4M20 10l-4-1 1-4"/></svg>'
}
const climGone = c => !S.ha.connected || ['unknown', 'unavailable'].includes(c.state)
const climOn = c => !climGone(c) && c.state !== 'off'
const climT = (v, c) => v == null ? '—' : v.toLocaleString(LOC, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + (c.unit === '°F' ? '°F' : '°')
const climSay = (v, c) => v == null ? 'onbekend' : v.toLocaleString(LOC, { maximumFractionDigits: 1 }) + (c.unit === '°F' ? ' graden Fahrenheit' : ' graden')
// Kleur: uit de activiteit (heating/cooling/idle). Uit gaat voor; zonder activiteit de ingestelde stand.
function climTone(c) {
  if (climGone(c)) return 'gone'
  if (c.state === 'off') return 'off'
  const a = c.action
  if (a === 'heating' || a === 'preheating') return 'heat'
  if (a === 'cooling') return 'cool'
  if (a && a !== 'off') return 'idle'
  return c.state === 'cool' ? 'coolmode' : c.state === 'heat' ? 'heatmode' : 'idle'
}
function climStatus(c) {
  if (climGone(c)) return 'Geen verbinding'
  if (c.state === 'off') return 'Uit'
  return (c.action && CLIM_ACT[c.action]) || CLIM_MODE[c.state] || c.state
}
const climIcon = c => CLIM_SVG[['cool', 'coolmode'].includes(climTone(c)) || (c.state === 'off' && c.modes.includes('cool')) ? 'cool' : 'heat']
const climTargetText = c => c.can.range ? climT(c.low, c) + ' – ' + climT(c.high, c) : c.can.target && c.target != null ? climT(c.target, c) : ''
// ---------- Keuken: oven, magnetron en vaatwasser (Home Connect) ----------
const KITCHEN_ICON = {
  oven: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M5 2h14q3 0 3 3v14q0 3-3 3H5q-3 0-3-3V5q0-3 3-3ZM2 8h20M6 5h.02M10 5h.02M16 5h2M7 11h10M8 18c-2-2 2-2 0-4M12 18c-2-2 2-2 0-4M16 18c-2-2 2-2 0-4"/></svg>',
  microwave: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM16 4v16M5 10q2-2 4 0t4 0M5 14q2-2 4 0t4 0M19 9h.01M19 15h.01"/></svg>',
  dishwasher: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2" width="19" height="20" rx="3"/><path d="M2.5 7.5h19M6 4.75h3M17.7 4.75h.1"/><circle cx="9.3" cy="14.5" r="4"/><path d="M13.7 10.6a4.1 4.1 0 0 1 0 7.8M6 18.6h12"/></svg>'
}
const hhmm = iso => new Date(iso).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' })
// Resterende tijd loopt in de app door tussen twee updates van Home Assistant.
function kitchenRemaining(k) {
  if (!Number.isFinite(k.remainingSeconds)) return null
  if (k.phase !== 'run' || !k.remainingAt) return k.remainingSeconds
  return Math.max(0, k.remainingSeconds - (Date.now() - Date.parse(k.remainingAt)) / 1000)
}
const kitchenStatus = k => kkCompactStatus({ kind: k.kind, phase: k.phase, currentC: k.currentC, remainingSeconds: kitchenRemaining(k) })
const kitchenSize = (k, draft) => kkSizeFor(k, draft || S.settings.cardSizes || {})
const kitchenRunning = k => ['run', 'heat', 'ready', 'pause', 'action'].includes(k.phase)
const mmss = t => Math.floor(t / 60) + ':' + String(Math.round(t % 60)).padStart(2, '0')
// Grote kaart: groot getal (gemeten temperatuur of resterende tijd), programma, en ingestelde waarde.
function kitchenBig(k) {
  const rem = kitchenRemaining(k)
  if (k.kind === 'oven' && kitchenRunning(k) && Number.isFinite(k.currentC)) return [Math.round(k.currentC) + ' °C', '']
  if (kitchenRunning(k) && Number.isFinite(rem) && rem > 0) return k.kind !== 'microwave' ? [String(Math.ceil(rem / 60)), 'min'] : [mmss(Math.ceil(rem)), '']
  return [kitchenStatus(k), '']
}
function kitchenMeta(k) {
  const rem = kitchenRemaining(k), bits = []
  if (k.kind === 'oven' && kitchenRunning(k) && Number.isFinite(k.setC)) bits.push('Ingesteld op ' + Math.round(k.setC) + ' °C')
  if (k.kind === 'dishwasher') {
    if (kitchenRunning(k)) { if (k.stage) bits.push(k.stage); if (k.finishAt) bits.push('klaar om ' + hhmm(k.finishAt)) }
    else if (k.warnings?.length) bits.push(k.warnings[0])
    else bits.push(k.phase === 'unavailable' ? 'Alleen-lezen' : 'Tik om te kiezen')
    return bits.join(' · ')
  }
  if (kitchenRunning(k) && Number.isFinite(rem) && rem > 0) bits.push(k.kind === 'oven' ? 'nog ' + Math.ceil(rem / 60) + ' min' : 'nog ' + mmss(Math.ceil(rem)))
  if (!kitchenRunning(k)) bits.push(k.phase === 'unavailable' ? 'Alleen-lezen' : 'Tik om in te stellen')
  return bits.join(' · ')
}
// Grote kaart, zoals de klimaatkaart: linksboven één groot getal (of het icoon als er niets loopt),
// onderaan de naam en één korte statusregel. Meer staat in het detailvenster.
function kitchenFace(k) {
  const rem = kitchenRemaining(k), left = Number.isFinite(rem) && rem > 0
  const set = Number.isFinite(k.setC) ? Math.round(k.setC) + '°' : ''
  const temp = Number.isFinite(k.currentC) ? [String(Math.round(k.currentC)), '°C'] : null
  const time = left ? (k.kind === 'microwave' ? [mmss(Math.ceil(rem)), ''] : [String(Math.ceil(rem / 60)), 'min']) : null
  const join = (...a) => a.filter(Boolean).join(' · ')
  if (k.phase === 'unavailable') return { line: 'Geen verbinding', tone: 'muted' }
  if (k.phase === 'pause') return { big: time, line: 'Gepauzeerd', tone: 'on' }
  if (k.phase === 'action') return { big: time, line: 'Actie nodig', tone: 'warn' }
  if (k.phase === 'error') return { line: 'Storing', tone: 'warn' }
  if (k.kind === 'oven') {
    if (k.phase === 'heat') return { big: temp, line: set ? 'Opwarmen tot ' + set : 'Voorverwarmen', tone: 'on' }
    if (k.phase === 'ready') return { big: temp, line: 'Op temperatuur', tone: 'on' }
    if (k.phase === 'run') return { big: time || temp, line: join(k.program, set), tone: 'on' }
  }
  if (k.kind === 'microwave' && k.phase === 'run') return { big: time, line: k.powerW ? (k.powerW === 'max' ? 'Max vermogen' : k.powerW + ' W') : k.program, tone: 'on' }
  if (k.kind === 'dishwasher' && k.phase === 'run') return { big: time, line: k.finishAt ? 'Klaar om ' + hhmm(k.finishAt) : k.stage || k.program || 'Bezig', tone: 'on' }
  if (k.phase === 'done') return { line: 'Klaar', tone: 'on' }
  if (k.warnings?.length) return { line: k.warnings[0], tone: 'warn' }
  return { line: 'Stand-by', tone: 'muted' }
}
// Kaart in twee formaten; in het voorbeeld (Kaartgrootte) niet bedienbaar.
function kitchenTile(k, { edit = false, preview = false, draft = null } = {}) {
  const size = kitchenSize(k, draft), on = isActive(k), gone = k.phase === 'unavailable'
  const status = edit ? 'Naam wijzigen' : kitchenStatus(k), label = [k.name, status, size === 'large' ? kitchenFace(k).line : ''].filter(Boolean).join(', ')
  const act = preview ? '' : (edit ? 'lampicon:' : 'kitchen:') + k.id
  const wrap = (cls, inner) => preview ? `<div class="${cls}" aria-hidden="true">${inner}</div>` : button(act, edit ? 'Naam wijzigen, ' + k.name : label, inner, cls, 'aria-haspopup="dialog"')
  if (size === 'large') {
    const f = kitchenFace(k), tone = edit ? 'on' : f.tone
    const top = f.big ? `<strong>${safe(f.big[0])}${f.big[1] ? `<small>${f.big[1]}</small>` : ''}</strong>` : `<span class="cicon">${KITCHEN_ICON[k.kind]}</span>`
    const bar = k.kind === 'dishwasher' && k.progress != null && kitchenRunning(k) && !edit ? `<span class="kEdge" style="width:${k.progress}%"></span>` : ''
    return `<div class="lightTile kitchen large" data-kind="${k.kind}" data-on="${on}" data-gone="${gone}">` +
      wrap('kOpen', `${top}<span class="kfoot"><b class="cname">${safe(k.name)}</b><span class="kstate" data-tone="${tone}">${safe(edit ? 'Naam wijzigen' : f.line)}</span></span>${bar}`) + '</div>'
  }
  return `<div class="lightTile kitchen" data-kind="${k.kind}" data-on="${on}" data-gone="${gone}">` +
    (preview ? `<span class="tileToggle" aria-hidden="true">${KITCHEN_ICON[k.kind]}</span>` : button(act, '', KITCHEN_ICON[k.kind], 'tileToggle', 'tabindex="-1" aria-hidden="true"')) +
    wrap('tileOpen', `<span><b>${safe(k.name)}</b><small>${safe(status)}</small></span>`) + '</div>'
}

// Detailvenster oven/magnetron. Instellen gebeurt lokaal; pas 'Ja, starten' stuurt een opdracht (na bevestiging).
function kcDraft(k) {
  if (ui.kc?.id === k.id) return ui.kc
  const pick = k.kind === 'microwave' ? (k.programs.find(p => p.value === '600 watt') || k.programs[0]) : k.kind === 'dishwasher' ? (k.programs.find(p => p.label === k.program) || k.programs.find(p => p.value === 'Eco 50') || k.programs[0]) : k.programs[0]
  const t = k.temp ? Math.min(k.temp.max, Math.max(k.temp.min, Math.round((k.setC ?? 180) / k.temp.step) * k.temp.step)) : null
  return (ui.kc = { id: k.id, program: pick?.value || '', tempC: t, min: 0, sec: 60, durMin: 25, confirm: null, pending: false })
}
const KC_IC = {
  salt: '<svg viewBox="0 0 24 24"><path d="M8 3h8l1 4H7zM7 7h10l1 13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z"/><path d="M10 12h.01M14 12h.01M12 15h.01M10 18h.01M14 18h.01"/></svg>',
  drop: '<svg viewBox="0 0 24 24"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/><path d="M9.5 15a2.5 2.5 0 0 0 2.5 2.5"/></svg>',
  door: '<svg viewBox="0 0 24 24"><path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18M15 12h.01"/></svg>',
  remote: '<svg viewBox="0 0 24 24"><path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0M12 19.5h.01"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  hand: '<svg viewBox="0 0 24 24"><path d="M9 11V5a1.5 1.5 0 0 1 3 0v5M12 10V4a1.5 1.5 0 0 1 3 0v6M15 10V6a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-3l-2.5-4.5a1.5 1.5 0 0 1 2.6-1.5L9 15"/></svg>'
}
// Detailvenster als een apparaat-app: kop met programma en status naast de illustratie, groot de tijd of temperatuur,
// voortgang, twee kerngetallen, knoppen als pillen en onderaan de status die het apparaat zelf meldt.
function kitchenControls(id) {
  const k = (S.ha.kitchen || []).find(x => x.id === id)
  if (!k) return `<div class="controls" role="dialog" aria-modal="true" aria-label="Keukenapparaat">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail"><h2>Dit apparaat is niet meer gekoppeld</h2></div></div>`
  const d = kcDraft(k), run = kitchenRunning(k), rem = kitchenRemaining(k), busy = d.pending || !!ui.busy, off = busy || !!d.confirm
  const art = k.kind === 'dishwasher' ? 'vaatwasser.svg' : k.kind === 'microwave' ? 'magnetron.svg' : run ? 'oven-aan.svg' : 'oven-uit.svg'
  const prog = k.programs.find(p => p.value === d.program)
  const pad = n => String(n).padStart(2, '0')
  const unit = (v, l) => `<div><strong>${v}</strong><small>${l}</small></div>`
  // Groot getal in delen: min/sec, uur/min of één waarde met een omschrijving.
  const clock = sec => { sec = Math.max(0, Math.ceil(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60
    if (k.kind !== 'microwave') { const mm = Math.ceil(sec / 60), hh = Math.floor(mm / 60); return hh ? unit(hh, 'Uur') + unit(pad(mm % 60), 'Minuten') : unit(mm, mm === 1 ? 'Minuut' : 'Minuten') }
    return h ? unit(h, 'Uur') + unit(pad(m), 'Minuten') : unit(pad(m), 'Minuten') + unit(pad(s), 'Seconden') }
  const stat = (v, l) => `<div class="kStat"><b>${safe(v)}</b><span>${safe(l)}</span></div>`
  const pill = (a, label, text, ic, extra = '', on = false) => button(a, label, (ic ? `<span class="kIc" aria-hidden="true">${ic}</span>` : '') + text, 'kPill' + (on ? ' go' : ''), extra)
  const IC = { pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>', stop: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>', play: '<svg viewBox="0 0 24 24"><path d="m7 5 12 7-12 7z"/></svg>' }
  const confirmBox = (text, go) => `<div class="kConfirm" role="alertdialog" aria-labelledby="kcq"><p id="kcq">${safe(text)}</p><div class="kPair">${button('kccancel', 'Niet starten', 'Annuleren', 'kPill', busy ? 'disabled' : '')}${button(go, 'Ja, starten', d.pending ? 'Wachten op het apparaat…' : 'Ja, starten', 'kPill go', busy ? 'disabled' : '')}</div></div>`

  // Kop: wat er draait en hoe het ervoor staat.
  const what = run ? (k.kind === 'microwave' ? 'Opwarmen' : k.program || kitchenStatus(k))
    : k.canStart ? (prog?.label || 'Kies een programma') : k.name
  const how = k.phase === 'pause' ? 'Gepauzeerd' : k.phase === 'heat' ? 'Voorverwarmen' : k.phase === 'ready' ? 'Op temperatuur' : k.kind === 'dishwasher' && run && k.stage ? k.stage
    : run ? 'Bezig' : k.canStart ? 'Klaar om te starten' : kitchenStatus(k)
  let h = `<div class="kHero"><div class="kHead"><div class="roomName">${safe(k.area || 'Keuken')} · ${safe(k.name)}</div><h2 id="kname">${safe(what)}</h2><p>${safe(how)}</p></div><img class="kArt" src="kitchen/${art}" alt="" width="150" height="150"></div>`

  // Groot getal en voortgang.
  let big = '', bar = null
  if (run) {
    if (k.kind === 'oven' && (k.phase === 'heat' || k.phase === 'ready' || !(rem > 0)) && Number.isFinite(k.currentC)) {
      big = unit(Math.round(k.currentC) + '°', 'Gemeten'); if (k.phase === 'heat' && k.setC) bar = Math.min(100, Math.round(k.currentC / k.setC * 100))
    } else if (rem > 0) big = clock(rem)
    if (k.kind === 'dishwasher' && k.progress != null) bar = k.progress
  } else if (k.canStart) {
    if (k.kind === 'microwave') big = clock(d.sec)
    else if (k.kind === 'oven') big = unit((d.tempC ?? '—') + '°', 'Temperatuur') + unit(d.min || '—', d.min ? 'Minuten' : 'Geen baktijd')
  }
  if (big) h += `<div class="kTime">${big}</div>`
  if (bar != null) h += `<div class="kProg" role="progressbar" aria-label="Voortgang" aria-valuenow="${bar}" aria-valuemin="0" aria-valuemax="100"><i style="width:${bar}%"></i></div>`

  // Twee kerngetallen.
  const stats = []
  if (run) {
    const until = rem > 0 ? hhmm(new Date(Date.now() + rem * 1000).toISOString()) : ''
    if (k.kind === 'oven') {
      if (Number.isFinite(k.setC)) stats.push(stat(Math.round(k.setC) + '°', 'Ingesteld'))
      stats.push(rem > 0 && k.phase === 'run' ? (Number.isFinite(k.currentC) ? stat(Math.round(k.currentC) + '°', 'Gemeten') : stat(until, 'Klaar om')) : stat('Nog niet', 'Baktijd'))
    }
    if (k.kind === 'microwave' && until) { if (k.powerW) stats.push(stat(k.powerW === 'max' ? 'Max' : k.powerW + ' W', 'Vermogen')); stats.push(stat(until, 'Klaar om')) }
    if (k.kind === 'dishwasher') { if (k.progress != null) stats.push(stat(k.progress + '%', 'Voortgang')); if (k.finishAt) stats.push(stat(hhmm(k.finishAt), 'Klaar om')) }
  }
  if (stats.length) h += `<div class="kStats">${stats.join('')}</div>`

  if (run) {
    const acts = [k.can.pause ? pill('kccmd:pause', 'Pauzeren', 'Pauzeren', IC.pause, busy ? 'disabled' : '') : '', k.can.resume ? pill('kccmd:resume', 'Hervatten', 'Hervatten', IC.play, busy ? 'disabled' : '', true) : '', k.can.stop ? pill('kccmd:stop', 'Stoppen', 'Stoppen', IC.stop, busy ? 'disabled' : '') : ''].filter(Boolean)
    if (acts.length) h += `<div class="kPair">${acts.join('')}</div>`
    if (k.can.setDuration && k.duration) {
      h += d.confirm === 'duration' ? confirmBox(`${k.name}: baktijd van ${d.durMin} min beginnen?`, 'kcdurgo')
        : `<div class="kSet"><div class="kLabel">Baktijd<output>${d.durMin} min</output></div><div class="kPills">${[-5, -1, 1, 5].map(n => pill('kcdur:' + n, (n > 0 ? n + ' minuten meer' : -n + ' minuten minder'), (n > 0 ? '+' : '−') + Math.abs(n) + ' min', '', busy ? 'disabled' : '')).join('')}</div>${pill('kcdurask', 'Baktijd beginnen', 'Baktijd beginnen', IC.play, busy ? 'disabled' : '', true)}</div>`
    }
  } else if (k.canStart) {
    const chips = k.programs.map(p => button('kcprog:' + p.value, p.label, safe(p.label), 'kChip' + (p.value === d.program ? ' on' : ''), (off ? 'disabled ' : '') + 'aria-pressed="' + (p.value === d.program) + '"')).join('')
    h += k.kind === 'dishwasher'
      ? `<div class="kSet"><label class="kLabel" for="kcsel">Programma</label><div class="kSelect"><select id="kcsel" data-field="kcprog" ${off ? 'disabled' : ''}>${k.programs.map(p => `<option value="${safe(p.value)}"${p.value === d.program ? ' selected' : ''}>${safe(p.label)}</option>`).join('')}</select><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></div></div>`
      : `<div class="kSet"><div class="kLabel">${k.kind === 'oven' ? 'Stand' : 'Vermogen'}</div><div class="kChips">${chips}</div></div>`
    if (k.kind === 'oven' && k.temp) h += `<div class="kSet"><label class="kLabel" for="kct">Temperatuur<output id="kcto">${d.tempC} °C</output></label><input id="kct" class="pill ktemp" type="range" min="${k.temp.min}" max="${k.temp.max}" step="${k.temp.step}" value="${d.tempC}" style="--p:${((d.tempC - k.temp.min) / (k.temp.max - k.temp.min) * 100).toFixed(1)}%" data-field="kctemp" ${off ? 'disabled' : ''}></div>
 <div class="kSet"><div class="kLabel">Baktijd<output>${d.min ? d.min + ' min' : 'Geen'}</output></div><div class="kPills">${[-5, -1, 1, 5].map(n => pill('kcmin:' + n, (n > 0 ? n + ' minuten meer' : -n + ' minuten minder'), (n > 0 ? '+' : '−') + Math.abs(n) + ' min', '', off || (n < 0 && !d.min) ? 'disabled' : '')).join('')}</div><small class="kHint">${d.min ? 'De oven warmt op en houdt daarna ' + d.min + ' min aan.' : 'Alleen voorverwarmen; de baktijd begin je straks hier.'}</small></div>`
    if (k.kind === 'microwave') h += `<div class="kSet"><div class="kLabel">Tijd</div><div class="kPills">${[[-30, '−30 s'], [30, '+30 s'], [60, '+1 min'], [120, '+2 min']].map(([n, t]) => pill('kcsec:' + n, n > 0 ? t.slice(1) + ' meer' : '30 seconden minder', t, '', off || (n < 0 && d.sec <= 30) ? 'disabled' : '')).join('')}</div></div>`
    const sum = k.kind === 'dishwasher' ? `${k.name} · ${prog?.label || '—'}` : k.kind === 'oven' ? `${k.name} · ${prog?.label || '—'} · ${d.tempC} °C · ${d.min ? d.min + ' min baktijd' : 'alleen voorverwarmen'}` : `${k.name} · ${prog?.label || '—'} · ${mmss(d.sec)}`
    const go = k.kind === 'dishwasher' ? 'Vaatwasser starten' : k.kind === 'oven' ? (d.min ? 'Oven starten' : 'Voorverwarmen') : 'Magnetron starten'
    h += d.confirm === 'start' ? confirmBox(sum + '. Op afstand starten?', 'kcgo') : button('kcask', go, `<span class="kIc" aria-hidden="true">${IC.play}</span>` + go, 'kPill go wide', busy || !prog ? 'disabled' : '')
  } else {
    // Alleen-lezen: waarom er nu niet gestart kan worden, en welke gegevens nog ontbreken.
    h += `<div class="kSet kInfo">${k.blockers.length ? '<b>Starten kan nu niet</b><ul>' + k.blockers.map(b => `<li>${safe(b)}</li>`).join('') + '</ul>' : ''}${k.missing.length ? '<b>Ontbreekt in Home Assistant</b><ul>' + k.missing.map(b => `<li>${safe(b)}</li>`).join('') + '</ul>' : ''}</div>`
  }

  // Status onderaan, alleen-lezen: wat het apparaat zelf meldt.
  // Status als tegels: icoon, naam en waarde; de kleur zegt of het in orde is (ok), aandacht vraagt (warn) of uit staat (off).
  const f = k.flags || {}, sp = k.supplies || {}, tiles = []
  const tile = (ic, label, val, state) => tiles.push(`<div class="kTile" data-s="${state}"><span class="kTi" aria-hidden="true">${KC_IC[ic]}</span><span class="kTt"><b>${safe(label)}</b><small>${safe(val)}</small></span></div>`)
  const supply = { ok: ['In orde', 'ok'], low: ['Bijna op', 'warn'], empty: ['Bijvullen', 'bad'] }
  if (sp.salt) tile('salt', 'Zout', ...supply[sp.salt])
  if (sp.rinseAid) tile('drop', 'Glansmiddel', ...supply[sp.rinseAid])
  if (f.door != null) tile('door', 'Deur', f.door ? 'Open' : 'Dicht', f.door ? 'warn' : 'ok')
  if (f.remoteStart != null) tile('remote', 'Op afstand', f.remoteStart ? 'Toegestaan' : 'Uit', f.remoteStart ? 'ok' : 'off')
  if (f.childLock != null) tile('lock', 'Kinderslot', f.childLock ? 'Aan' : 'Uit', f.childLock ? 'warn' : 'off')
  if (f.localControl) tile('hand', 'Bediening', 'Op het apparaat', 'warn')
  if (tiles.length) h += `<section class="kStatus" aria-label="Status van het apparaat"><div class="kSec"><span>Status</span></div><div class="kTiles">${tiles.join('')}</div></section>`
  return `<div class="controls kitchenCtl" role="dialog" aria-modal="true" aria-labelledby="kname" data-kind="${k.kind}" data-on="${run}">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail">${h}</div></div>`
}
// Kaartgrootte (vanuit Wijzig): concept, voorbeeld, Annuleer verwerpt, Klaar slaat alleen de verschillen op.
function cardSizeSheet() {
  const c = ui.cs
  if (!c) return ''
  const list = sizeDevices().filter(k => !c.only || k.id === c.only)
  const rows = list.map(k => `<div class="csRow"><b>${safe(k.name)}</b><div class="seg csSeg" role="group" aria-label="Formaat ${safe(k.name)}">${[['small', 'Klein'], ['large', 'Groot']].map(([v, l]) => button('csset:' + k.id + ':' + v, l + ', ' + k.name, l, '', (c.saving ? 'disabled ' : '') + 'aria-pressed="' + (c.draft[k.id] === v) + '"')).join('')}</div></div>`).join('')
  return `<header class="csHead">${button('cscancel', 'Annuleren', 'Annuleer', 'link', c.saving ? 'disabled' : '')}<h3>${c.only && list[0] ? safe(list[0].name) : 'Kaartgrootte'}</h3>${button('cssave', 'Klaar', c.saving ? 'Opslaan…' : 'Klaar', 'csDone', c.saving ? 'disabled' : '')}</header>
<p class="muted favHint">${c.only ? 'Kies het formaat van de kaart.' : 'Kies per apparaat een formaat.'}</p>${c.error ? `<p class="warn" role="alert">${safe(c.error)} Je keuze is bewaard; probeer het opnieuw.</p>` : ''}<div class="csList">${rows}</div>
<h4>Voorbeeld</h4><div class="lightGrid csPreview" aria-hidden="true">${list.slice().sort((x, y) => (c.draft[y.id] === 'large') - (c.draft[x.id] === 'large')).map(k => isCamera(k) ? camTile(k, { preview: true, draft: c.draft }) : kitchenTile(k, { preview: true, draft: c.draft })).join('')}</div>`
}

function climTile(c, room, edit) {
  const gone = climGone(c), tone = climTone(c), set = climTargetText(c)
  // Compact: naam, kamertemperatuur groot, één regel met activiteit en (alleen als hij aan staat) het doel.
  const line = climStatus(c) + (!gone && c.state !== 'off' && set ? ' · ' + set : '')
  const label = (edit ? 'Naam wijzigen, ' : '') + [room, c.name, 'nu ' + climSay(c.current, c), climStatus(c), !gone && c.state !== 'off' && set ? 'ingesteld op ' + set.replace(' – ', ' tot ').replace(/°/g, ' graden') : ''].filter(Boolean).join(', ')
  return `<div class="lightTile climate" data-tone="${tone}" data-on="${climOn(c)}" data-gone="${gone}" data-lamp="${safe(c.id)}">` +
    button(edit ? 'lampicon:' + c.id : 'climate:' + c.id, label, `<strong>${safe(climT(c.current, c))}</strong><span class="cfoot"><b class="cname">${safe(c.name)}</b><span class="cstate">${safe(edit ? 'Naam wijzigen' : line)}</span></span>`, 'climOpen', 'aria-haspopup="dialog"' + (gone && !edit ? ' disabled' : '')) + '</div>'
}
const climSnap = (v, c) => Math.min(c.max, Math.max(c.min, +(Math.round((v - c.min) / c.step) * c.step + c.min).toFixed(4)))
// Waarde die nu getoond wordt: lokaal (slepen/± nog niet bevestigd) of uit Home Assistant.
function climVal(c, which) {
  const d = ui.climDrag
  if (d && d.id === c.id && d.v[which] != null) return d.v[which]
  return which === 't' ? c.target : which === 'low' ? c.low : c.high
}
function climBar(c, which, disabled) {
  const v = climVal(c, which), lvl = v == null ? 0 : (v - c.min) / (c.max - c.min) * 100
  const name = which === 't' ? 'Ingestelde temperatuur' : which === 'low' ? 'Ondergrens' : 'Bovengrens'
  return `<div class="cbar" role="slider" tabindex="${disabled ? -1 : 0}" aria-orientation="vertical" aria-label="${name}, ${safe(c.name)}" aria-valuemin="${c.min}" aria-valuemax="${c.max}" aria-valuenow="${v ?? ''}" aria-valuetext="${safe(climSay(v, c))}" ${disabled ? 'aria-disabled="true"' : ''} data-clim="${safe(c.id)}" data-which="${which}" style="--level:${lvl.toFixed(2)}%"><span class="fill"></span><span class="handle"></span>${which === 't' ? `<span class="bicon">${climIcon(c)}</span>` : ''}</div>`
}
function climStepper(c, which, disabled) {
  const v = climVal(c, which), name = which === 't' ? 'Ingesteld' : which === 'low' ? 'Vanaf' : 'Tot'
  const atMin = v == null || v <= c.min + 1e-9 || (which === 'high' && climVal(c, 'low') != null && v - c.step <= climVal(c, 'low') + 1e-9)
  const atMax = v == null || v >= c.max - 1e-9 || (which === 'low' && climVal(c, 'high') != null && v + c.step >= climVal(c, 'high') - 1e-9)
  return `<div class="cstep">${button('climstep:' + c.id + ':' + which + ':-1', 'Lager, ' + name.toLowerCase(), '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 12h12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>', 'cpm', disabled || atMin ? 'disabled' : '')}<div><output data-cval="${which}">${safe(climT(v, c))}</output><small>${name}</small></div>${button('climstep:' + c.id + ':' + which + ':1', 'Hoger, ' + name.toLowerCase(), '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 12h12M12 6v12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>', 'cpm', disabled || atMax ? 'disabled' : '')}</div>`
}
function climateControls(id) {
  const c = (S.ha.climates || []).find(x => x.id === id)
  if (!c) return `<div class="controls climate" role="dialog" aria-modal="true" aria-label="Klimaat">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail"><h2>Dit apparaat bestaat niet meer</h2></div></div>`
  // Bevestiging uit de entiteit: lokale waarde loslaten zodra Home Assistant hem meldt.
  const d = ui.climDrag
  if (d && d.id === id && d.sent && !ui.climTimer && Object.entries(d.v).every(([w, v]) => Math.abs((w === 't' ? c.target : w === 'low' ? c.low : c.high) - v) < 1e-6)) ui.climDrag = null
  const gone = climGone(c), off = c.state === 'off', tone = climTone(c), lock = gone || off
  const room = c.areaId === '_none' ? '' : c.area || ''
  let ctl = ''
  if (c.can.range) ctl = `<div class="cbars two">${climBar(c, 'low', lock)}${climBar(c, 'high', lock)}</div><div class="csteps">${climStepper(c, 'low', lock)}${climStepper(c, 'high', lock)}</div>`
  else if (c.can.target && c.target != null) ctl = `<div class="cbars">${climBar(c, 't', lock)}</div>${climStepper(c, 't', lock)}`
  else ctl = `<div class="cart" aria-hidden="true">${climIcon(c)}</div>`
  const modes = c.modes.length > 3 ? `<label class="sourcePick cmodePick"><span>Stand</span><select data-climmode="${safe(c.id)}" aria-label="Stand van ${safe(c.name)}" ${gone ? 'disabled' : ''}>${c.modes.includes(c.state) ? '' : '<option value="" selected disabled>Kies…</option>'}${c.modes.map(m => `<option value="${m}" ${c.state === m ? 'selected' : ''}>${CLIM_MODE[m]}</option>`).join('')}</select><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></i></label>`
    : c.modes.length ? `<div class="cmodes" role="group" aria-label="Stand">${c.modes.map(m => button('climmode:' + c.id + ':' + m, CLIM_MODE[m], CLIM_MODE[m], 'cmode', 'aria-pressed="' + (c.state === m) + '"' + (gone ? ' disabled' : ''))).join('')}</div>` : ''
  return `<div class="controls climate" role="dialog" aria-modal="true" aria-labelledby="fixture" data-tone="${tone}">${button('close', 'Sluiten', '', 'dismiss grab')}
 <div class="detail">${room ? `<div class="roomName">${safe(room)}</div>` : ''}<h2 id="fixture">${safe(c.name)}</h2><p class="cnow">Nu in de kamer · ${safe(climT(c.current, c))}</p><span class="cstate" role="status">${safe(climStatus(c))}</span>${ctl}${modes}</div></div>`
}
function climSend(c, d) {
  clearTimeout(ui.climTimer); ui.climTimer = null
  if (!c || climGone(c) || c.state === 'off') { ui.climDrag = null; return requestRender() }
  const body = c.can.range ? { entity_id: c.id, action: 'range', low: d.v.low ?? c.low, high: d.v.high ?? c.high } : { entity_id: c.id, action: 'temp', temperature: d.v.t }
  d.sent = true
  const sent = d
  setTimeout(() => { if (ui.climDrag === sent) { ui.climDrag = null; requestRender() } }, 8000)
  call('POST', '/api/climate', body).catch(e => {
    // Fout: terug naar de laatst bevestigde waarde, met melding.
    if (ui.climDrag === sent) ui.climDrag = null
    toast(e.message, 'error')
  })
}
// Begrenzen: ondergrens altijd minstens één stap onder de bovengrens.
function climClamp(c, which, v) {
  v = climSnap(v, c)
  if (which === 'low') { const h = climVal(c, 'high'); if (h != null) v = Math.min(v, climSnap(h - c.step, c)) }
  if (which === 'high') { const l = climVal(c, 'low'); if (l != null) v = Math.max(v, climSnap(l + c.step, c)) }
  return v
}
function climPaint(c, which, v) {
  const el = main.querySelector(`.cbar[data-which="${which}"]`), out = main.querySelector(`output[data-cval="${which}"]`)
  if (el) { el.style.setProperty('--level', ((v - c.min) / (c.max - c.min) * 100).toFixed(2) + '%'); el.setAttribute('aria-valuenow', v); el.setAttribute('aria-valuetext', climSay(v, c)) }
  if (out) out.textContent = climT(v, c)
}
function climLocal(c, which, v) {
  if (!ui.climDrag || ui.climDrag.id !== c.id || ui.climDrag.sent) ui.climDrag = { id: c.id, v: {} }
  ui.climDrag.v[which] = v
  climPaint(c, which, v)
}
let climPointer = null
const climFromY = (el, e, c) => { const r = el.getBoundingClientRect(); return c.min + Math.max(0, Math.min(1, (r.bottom - e.clientY) / r.height)) * (c.max - c.min) }
main.addEventListener('pointerdown', e => {
  const el = e.target.closest('.cbar[data-clim]')
  if (!el || el.getAttribute('aria-disabled') === 'true' || !e.isPrimary || e.button !== 0 || climPointer) return
  const c = (S.ha.climates || []).find(x => x.id === el.dataset.clim)
  if (!c) return
  clearTimeout(ui.climTimer); ui.climTimer = null
  climPointer = { id: e.pointerId, which: el.dataset.which, start: { ...(ui.climDrag?.id === c.id && !ui.climDrag.sent ? ui.climDrag.v : {}) } }
  el.setPointerCapture(e.pointerId); ui.dragging = true
  climLocal(c, el.dataset.which, climClamp(c, el.dataset.which, climFromY(el, e, c)))
})
main.addEventListener('pointermove', e => {
  if (!climPointer || climPointer.id !== e.pointerId) return
  const el = main.querySelector(`.cbar[data-which="${climPointer.which}"]`), c = (S.ha.climates || []).find(x => x.id === el?.dataset.clim)
  if (el && c) climLocal(c, climPointer.which, climClamp(c, climPointer.which, climFromY(el, e, c)))
})
function climEnd(e) {
  if (!climPointer || climPointer.id !== e.pointerId) return
  const p = climPointer; climPointer = null; ui.dragging = false
  const c = (S.ha.climates || []).find(x => x.id === ui.climDrag?.id)
  if (e.type === 'pointerup' && c && ui.climDrag) { haptic(); climSend(c, ui.climDrag) }
  else if (ui.climDrag) { ui.climDrag.v = p.start; if (!Object.keys(p.start).length) ui.climDrag = null }
  render.html = null; render()
}
main.addEventListener('pointerup', climEnd)
main.addEventListener('pointercancel', climEnd)
main.addEventListener('lostpointercapture', climEnd, true)
// ± en toetsen: lokaal bijwerken, na 350 ms rust één opdracht.
function climNudge(c, which, v) {
  climLocal(c, which, climClamp(c, which, v))
  clearTimeout(ui.climTimer)
  ui.climTimer = setTimeout(() => { ui.climTimer = null; if (ui.climDrag) climSend(c, ui.climDrag); render.html = null; render() }, 350)
}
main.addEventListener('keydown', e => {
  const el = e.target.closest?.('.cbar[data-clim]')
  if (!el || el.getAttribute('aria-disabled') === 'true' || climPointer) return
  const c = (S.ha.climates || []).find(x => x.id === el.dataset.clim), w = el.dataset.which
  if (!c) return
  const cur = climVal(c, w) ?? c.min, big = Math.max(c.step, 1)
  const to = { ArrowUp: cur + c.step, ArrowRight: cur + c.step, ArrowDown: cur - c.step, ArrowLeft: cur - c.step, PageUp: cur + big, PageDown: cur - big, Home: c.min, End: c.max }
  if (!Object.hasOwn(to, e.key)) return
  e.preventDefault()
  climNudge(c, w, to[e.key])
})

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
// ---------- Mediaplayer-detail (schermvullend, ontwerp 'Mediaplayer') ----------
// Eén zelfstandig onderdeel: het blijft staan tussen weergaven door en krijgt alleen nieuwe gegevens (update).
// Zo blijven volume tijdens slepen, de scrubpositie en de focus behouden. Opdrachten gaan direct naar /api/media.
const mp = { el: null, id: null, vol: null, layer: 0, art: undefined, artReq: 0, scrub: false, audible: {}, pending: null }
const MPI = {
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M1 5Q1 3 3 4L12 10V5Q12 3 14 4L23 11Q24 12 23 13L14 20Q12 21 12 19V14L3 20Q1 21 1 19Z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3Q6 1 8 2L22 11Q23 12 22 13L8 22Q6 23 6 21Z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 3h5v18H5ZM14 3h5v18h-5Z"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h2q2 0 4 3l6 8q1 1 3 1h3m-3-3 3 3-3 3M3 18h2q2 0 4-3l1-1m4-5 1-2q1-1 3-1h3m-3-3 3 3-3 3"/></svg>',
  repeat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10V8a3 3 0 0 0-3-3H4m3-3L4 5l3 3M4 14v2a3 3 0 0 0 3 3h13m-3-3 3 3-3 3"/></svg>',
  repeatOne: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10V8a3 3 0 0 0-3-3H4m3-3L4 5l3 3M4 14v2a3 3 0 0 0 3 3h13m-3-3 3 3-3 3"/><path d="M11 10.5 12.5 9.5V14.5" stroke-width="1.8"/></svg>',
  output: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2M6 21l6-8 6 8Z"/></svg>',
  power: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 2v9M6 5a9 9 0 1 0 12 0"/></svg>',
  speaker: on => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 9h5l5-4v14l-5-4H2Z" fill="currentColor"/><path d="${on ? 'M16 8q4 4 0 8M19 5q7 7 0 14' : 'M16 9l6 6m0-6-6 6'}"/></svg>`
}
const mpClock = t => { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s2 = String(t % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + s2 : m + ':' + s2 }
// Actuele positie: alleen doorlopen zolang de speler afspeelt.
function mpPosition(m) {
  if (m.position == null || !m.duration) return null
  const run = m.state === 'playing' && m.positionAt ? (now() - m.positionAt) / 1000 : 0
  return Math.max(0, Math.min(m.duration, m.position + run))
}
function mpSend(id, action, value) {
  return call('POST', '/api/media', { entity_id: id, action, value }).catch(e => { toast(e.message, 'error'); throw e })
}
function mpCreate(m) {
  const el = document.createElement('div')
  el.className = 'mp'
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'mpRoom')
  el.innerHTML = `<header class="mpHead"><div class="mpArt"></div><div class="mpArt"></div><div class="mpShade"></div>
 <div class="mpHeading"><div><h1 id="mpRoom"></h1><span class="mpDev"></span></div><button class="mpClose" aria-label="Sluiten"></button></div></header>
 <section class="mpPanel"><div class="mpInfo">
  <div class="mpMeta" aria-live="polite"><h2 class="mpTitle"></h2><span class="mpArtist"></span></div>
  <div class="mpTimeline"><input class="mpSeek" type="range" min="0" step="1" value="0" aria-label="Afspeelpositie"><div class="mpTimes"><span class="mpEl"></span><span class="mpRem"></span></div></div>
  <div class="mpRow mpTransport"><button class="mpPrev" aria-label="Vorig nummer">${MPI.next}</button><button class="mpPlay"></button><button class="mpNext" aria-label="Volgend nummer">${MPI.next}</button></div>
  <div class="mpRow mpMa" hidden><button class="mpRooms" aria-haspopup="dialog"><span class="mpRoomsIcon"></span><span class="mpRoomsLabel"></span></button><button class="mpLib" aria-label="Muziekbibliotheek openen"><span>Bibliotheek</span>${MUSIC_EQ}</button></div>
  <div class="mpRow mpExtra"><button class="mpShuffle" aria-label="Willekeurig afspelen" aria-pressed="false">${MPI.shuffle}</button><label class="mpOut">${MPI.output}<span class="sr">Bron</span><select aria-label="Bron of uitvoer"></select></label><button class="mpPower"></button><button class="mpRepeat" aria-pressed="false"></button></div>
  <div class="mpUp" hidden><h3>Hierna</h3><div class="mpUpItem"></div></div>
 </div>
 <div class="mpVol"><div class="mpFill"></div><output class="mpPct"></output><div class="mpSlider" tabindex="0" role="slider" aria-orientation="vertical" aria-label="Volume" aria-valuemin="0" aria-valuemax="100"></div><button class="mpMute"></button></div>
 </section>`
  const q = c => el.querySelector(c)
  const cur = () => S.ha.media.find(x => x.id === mp.id)
  q('.mpClose').onclick = () => closeModal()
  // Volumeschuif schuift mee omhoog, maar stopt met ruimte onder de inklapknop.
  const volStop = () => {
    const v = q('.mpVol'), c = q('.mpClose')
    if (!v || !c) return
    const shift = parseFloat(v.style.getPropertyValue('--vs')) || 0
    const natural = v.getBoundingClientRect().top - shift, min = c.getBoundingClientRect().bottom + 16
    v.style.setProperty('--vs', Math.max(0, min - natural) + 'px')
  }
  el.addEventListener('scroll', () => requestAnimationFrame(volStop), { passive: true })
  q('.mpRooms').onclick = () => { ui.modal = { type: 'musicrooms', id: mp.id }; render() }
  q('.mpLib').onclick = () => { closeModal(); go('music') }
  q('.mpPlay').onclick = () => { const x = cur(); if (x) mpSend(x.id, ['off', 'standby'].includes(x.state) && x.can.on ? 'on' : 'play_pause').catch(() => {}) }
  q('.mpPrev').onclick = () => mpSend(mp.id, 'previous').catch(() => {})
  q('.mpNext').onclick = () => mpSend(mp.id, 'next').catch(() => {})
  q('.mpShuffle').onclick = () => { const x = cur(); if (x) mpSend(x.id, 'shuffle', !x.shuffle).catch(() => {}) }
  q('.mpRepeat').onclick = () => { const x = cur(); if (x) mpSend(x.id, 'repeat', { off: 'all', all: 'one', one: 'off' }[x.repeat || 'off']).catch(() => {}) }
  q('.mpPower').onclick = () => { const x = cur(); if (x) mpSend(x.id, mediaOn(x) ? 'off' : 'on').catch(() => {}) }
  q('.mpOut select').onchange = e => { if (e.target.value) mpSend(mp.id, 'source', e.target.value).catch(() => {}) }
  // Tijdlijn: alleen lokaal bijwerken tijdens schuiven, positie in seconden bij loslaten. Raakt het volume nooit.
  const seek = q('.mpSeek')
  seek.addEventListener('pointerdown', () => { mp.scrub = true; ui.dragging = true })
  seek.oninput = () => { mp.scrub = true; mpTimes(Number(seek.value), Number(seek.max)) }
  seek.onchange = () => { mp.scrub = false; ui.dragging = false; mpSend(mp.id, 'seek', Number(seek.value)).catch(() => mpUpdate()); flushDirty() }
  for (const t of ['pointerup', 'pointercancel']) seek.addEventListener(t, () => { setTimeout(() => { mp.scrub = false; ui.dragging = false }, 0) })
  // Volume: tijdens slepen alleen lokaal, bij loslaten één opdracht; mislukt → bevestigde waarde terug.
  const paint = n => {
    q('.mpPct').textContent = n + '%'
    q('.mpFill').style.height = n + '%'
    el.style.setProperty('--volFill', n)
    const x = cur(); if (x && n) mp.audible[x.id] = n
    q('.mpMute').innerHTML = MPI.speaker(n > 0)
    q('.mpMute').setAttribute('aria-label', n ? 'Dempen' : 'Geluid herstellen')
    el.classList.toggle('mpHigh', n >= 89); el.classList.toggle('mpLow', n < 11)
  }
  const confirmed = () => { const x = cur(); return x ? (x.muted ? 0 : x.volume ?? 0) : 0 }
  mp.vol = bindVolume(q('.mpSlider'), confirmed(), paint, f => {
    const v = Math.round(f * 100), x = cur()
    if (!x) return
    const tasks = x.muted && v > 0 && x.can.mute ? [mpSend(x.id, 'mute', false)] : []
    tasks.push(mpSend(x.id, 'volume', v))
    Promise.all(tasks).catch(() => mp.vol.sync(confirmed()))
  })
  // Uit of onbereikbaar: volume niet bedienbaar (vóór bindVolume afvangen).
  const blocked = e => { if (q('.mpVol').classList.contains('blocked')) { e.stopImmediatePropagation(); e.preventDefault() } }
  for (const t of ['pointerdown', 'keydown']) q('.mpSlider').addEventListener(t, blocked, true)
  q('.mpSlider').addEventListener('pointerdown', () => { if (!q('.mpVol').classList.contains('blocked')) ui.dragging = true })
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) q('.mpSlider').addEventListener(t, () => { ui.dragging = false; flushDirty() })
  q('.mpMute').onclick = () => {
    const x = cur(); if (!x) return
    const silent = x.muted || (x.volume ?? 0) === 0
    if (x.can.mute) { mp.vol.sync(silent ? (x.volume || mp.audible[x.id] || 30) : 0); return mpSend(x.id, 'mute', !silent).catch(() => mp.vol.sync(confirmed())) }
    const back = mp.audible[x.id] || 30
    mp.vol.sync(silent ? back : 0)
    mpSend(x.id, 'volume', silent ? back : 0).catch(() => mp.vol.sync(confirmed()))
  }
  return el
}
function mpTimes(p, total) {
  const el = mp.el
  el.querySelector('.mpEl').textContent = mpClock(p)
  el.querySelector('.mpRem').textContent = '−' + mpClock(total - p)
  const seek = el.querySelector('.mpSeek')
  seek.style.setProperty('--progress', (total ? 100 * p / total : 0) + '%')
  seek.setAttribute('aria-valuetext', mpClock(p) + ' van ' + mpClock(total))
}
// Kleur uit de hoes: rustige paneeltint binnen het thema, met voldoende contrast.
function mpPalette(img) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 12
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, 12, 12)
    const d = g.getImageData(0, 0, 12, 12).data
    let r = 0, gg = 0, b = 0, n = 0
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++ }
    r /= n; gg /= n; b /= n
    const max = Math.max(r, gg, b), min = Math.min(r, gg, b), l = (max + min) / 510
    let h = 0
    if (max !== min) { const dd = max - min; h = max === r ? ((gg - b) / dd) % 6 : max === gg ? (b - r) / dd + 2 : (r - gg) / dd + 4; h = Math.round(h * 60 + 360) % 360 }
    const sat = max === min ? 0 : Math.min(60, Math.round((max - min) / (255 - Math.abs(max + min - 255)) * 100))
    return { h, s: sat, l }
  } catch { return null }
}
function mpApplyPalette(p) {
  const el = mp.el, darkUI = document.body.classList.contains('dark')
  if (!p) { el.style.removeProperty('--mpPanel'); el.style.removeProperty('--mpAccent'); el.style.removeProperty('--bar'); return }
  const s2 = Math.min(p.s, 45)
  el.style.setProperty('--mpPanel', darkUI ? `hsl(${p.h} ${Math.round(s2 * .55)}% 10%)` : `hsl(${p.h} ${Math.round(s2 * .5)}% 95%)`)
  el.style.setProperty('--mpAccent', darkUI ? `hsl(${p.h} ${Math.max(35, s2)}% 80%)` : `hsl(${p.h} ${Math.max(30, s2)}% 34%)`)
}
function mpSetArt(m) {
  const want = m.art || null
  if (want === mp.art) return
  mp.art = want
  const req = ++mp.artReq
  const show = (src, poster, img) => {
    if (req !== mp.artReq || !mp.el) return
    const layers = mp.el.querySelectorAll('.mpArt')
    layers[mp.layer].classList.remove('on')
    mp.layer = 1 - mp.layer
    const L = layers[mp.layer]
    L.style.setProperty('--img', 'url("' + src + '")')
    L.classList.toggle('poster', poster)
    L.classList.add('on')
    mpApplyPalette(img ? mpPalette(img) : null)
    statusColor()
  }
  const fallback = () => show('media/fallback.svg', false, null)
  if (!want) return fallback()
  // Eerst laden, pas wisselen als het gelukt is; oude verzoeken worden genegeerd.
  const img = new Image()
  img.onload = () => show(want, img.naturalHeight > img.naturalWidth * 1.08 && (m.kind === 'tv' || /movie|tvshow|video|episode/.test(m.contentType || '')), img)
  img.onerror = () => { if (req === mp.artReq) fallback() }
  img.src = want
}
function mpUpdate() {
  const m = S.ha.media.find(x => x.id === mp.id), el = mp.el
  if (!m || !el) return
  const q = c => el.querySelector(c)
  const gone = lampGone(m), on = mediaOn(m), off = !gone && !on
  const room = m.areaId === '_none' ? 'Overig' : m.area || 'Overig'
  q('#mpRoom').textContent = room
  q('.mpDev').textContent = m.name
  // Music Assistant: kamerkeuze, bibliotheek en 'Hierna' uit de werkelijke wachtrij.
  q('.mpMa').hidden = !m.ma
  if (m.ma) {
    q('.mpRoomsIcon').innerHTML = icon('speaker')
    q('.mpRoomsLabel').textContent = musicGroupLabel(m)
    q('.mpRooms').setAttribute('aria-label', 'Speel af in: ' + musicGroupLabel(m) + '. Kamers kiezen')
    q('.mpRooms').disabled = lampGone(m)
    const key = m.id + '|' + (m.title || '') + '|' + (m.artist || '')
    if (mp.qKey !== key) {
      mp.qKey = key
      const up = el.querySelector('.mpUp')
      call('GET', '/api/music/queue?player=' + encodeURIComponent(m.id)).then(r => {
        if (mp.qKey !== key || !mp.el) return
        const n = r.next
        up.hidden = !n
        if (!n) return
        const box = up.querySelector('.mpUpItem')
        box.replaceChildren()
        // Rechtstreeks gekoppeld: tot vijf nummers, met omhoog/omlaag/weghalen. Anders alleen het volgende nummer.
        const list = r.edit ? r.items.slice(0, 5) : [n]
        list.forEach((it, i) => {
          const row = document.createElement('div'); row.className = 'mpUpRow'
          const cov = document.createElement('span'); cov.className = 'mCov' + (it.img ? '' : ' none'); if (it.img) cov.style.setProperty('--img', `url("${it.img}")`); else cov.innerHTML = MUSIC_EQ
          const txt = document.createElement('span'); txt.className = 'mText'
          const b = document.createElement('b'); b.textContent = it.name
          const s = document.createElement('small'); s.textContent = it.sub || ''
          txt.append(b, s); row.append(cov, txt)
          if (r.edit && it.qid) {
            const mk = (edit, ic, label, dis) => { const k = document.createElement('button'); k.type = 'button'; k.className = 'mpQBtn'; k.dataset.action = 'mqedit:' + edit + ':' + it.qid; k.setAttribute('aria-label', label + ': ' + it.name); k.innerHTML = icons[ic] || ''; k.disabled = !!dis; return k }
            row.append(mk('up', 'up', 'Eerder afspelen', i === 0), mk('down', 'down', 'Later afspelen', i === list.length - 1 && r.items.length <= list.length), mk('delete', 'trash', 'Uit de wachtrij halen'))
          }
          box.append(row)
        })
      }).catch(() => { if (mp.qKey === key && mp.el) up.hidden = true })
    }
  }
  el.dataset.state = gone ? 'gone' : off ? 'off' : m.state
  q('.mpTitle').textContent = gone ? 'Onbeschikbaar' : off ? 'Uit' : m.title || m.app || m.source || (m.state === 'playing' ? 'Speelt' : 'Aan')
  q('.mpArtist').textContent = gone ? 'Deze speler is niet bereikbaar' : off ? (m.can.on ? 'Tik op aan om te starten' : '') : m.artist || (m.title && (m.app || m.source)) || ''
  // Tijdlijn alleen met een duur (niet bij radio of live tv) en alleen als de speler aan staat.
  const pos = mpPosition(m), showTime = on && !gone && m.duration && pos != null
  q('.mpTimeline').hidden = !showTime
  const seek = q('.mpSeek')
  seek.disabled = !m.can.seek
  if (showTime && !mp.scrub) { seek.max = Math.round(m.duration); seek.value = Math.round(pos); mpTimes(pos, m.duration) }
  const playing = m.state === 'playing'
  const block = gone || ui.busy === 'media'
  const btn = (c, show, dis) => { const b = q(c); b.hidden = !show; b.disabled = !!dis }
  btn('.mpPrev', m.can.prev, block || off)
  btn('.mpNext', m.can.next, block || off)
  const canPlay = m.can.pause || m.can.play
  btn('.mpPlay', canPlay || (off && m.can.on), block)
  q('.mpPlay').innerHTML = off && m.can.on ? MPI.power : playing ? MPI.pause : MPI.play
  q('.mpPlay').setAttribute('aria-label', off && m.can.on ? m.name + ' aanzetten' : playing ? 'Pauzeren' : 'Afspelen')
  btn('.mpShuffle', m.can.shuffle && m.shuffle !== null, block || off)
  q('.mpShuffle').setAttribute('aria-pressed', !!m.shuffle)
  btn('.mpRepeat', m.can.repeat && m.repeat !== null, block || off)
  q('.mpRepeat').setAttribute('aria-pressed', m.repeat && m.repeat !== 'off' ? 'true' : 'false')
  q('.mpRepeat').innerHTML = m.repeat === 'one' ? MPI.repeatOne : MPI.repeat
  q('.mpRepeat').setAttribute('aria-label', { off: 'Herhalen staat uit', all: 'Alles herhalen', one: 'Nummer herhalen' }[m.repeat || 'off'])
  btn('.mpPower', m.can.on && m.can.off && on, block)
  q('.mpPower').innerHTML = MPI.power; q('.mpPower').setAttribute('aria-label', m.name + ' uitzetten')
  // Bron/uitvoer alleen als de speler bronnen meldt.
  const out = q('.mpOut'), sel = q('.mpOut select')
  out.hidden = !(m.sources.length && on && !gone)
  const opts = (m.source && !m.sources.includes(m.source) ? [m.source] : []).concat(m.sources)
  const html = (m.source ? '' : '<option value="" selected disabled>Kies…</option>') + opts.map(o => `<option value="${safe(o)}" ${o === m.source ? 'selected' : ''}>${safe(o)}</option>`).join('')
  if (sel.dataset.html !== html) { sel.innerHTML = html; sel.dataset.html = html }
  sel.disabled = block
  const shownExtra = [...q('.mpExtra').children].filter(c => !c.hidden).length
  q('.mpExtra').hidden = !shownExtra
  q('.mpExtra').classList.toggle('few', shownExtra < 3)
  q('.mpTransport').classList.toggle('few', !m.can.prev && !m.can.next)
  // Volume: bevestigde waarde terug (niet tijdens slepen; bindVolume negeert dat zelf).
  const vb = q('.mpVol')
  vb.hidden = !m.can.volume
  vb.classList.toggle('blocked', gone || off)
  q('.mpSlider').setAttribute('aria-disabled', gone || off ? 'true' : 'false')
  q('.mpMute').disabled = gone || off
  if (m.can.volume) mp.vol.sync(m.muted ? 0 : m.volume ?? 0)
  mpSetArt(m)
}
function syncMediaDetail() {
  const slot = main.querySelector('.mpSlot')
  const id = slot && ui.modal?.id
  if (!slot) { if (mp.el) { mp.vol?.destroy(); mp.el.remove(); Object.assign(mp, { el: null, id: null, vol: null, art: undefined, scrub: false }) } return }
  if (mp.id !== id) {
    if (mp.el) { mp.vol?.destroy(); mp.el.remove() }
    Object.assign(mp, { id, art: undefined, layer: 0, scrub: false })
    mp.el = mpCreate(S.ha.media.find(x => x.id === id) || { id })
    mp.el.classList.add('enter'); mp.el.addEventListener('animationend', () => mp.el?.classList.remove('enter'), { once: true })
    slot.replaceWith(mp.el)
    mpUpdate()
    mp.el.querySelector('.mpClose').focus({ preventScroll: true })
    return
  }
  slot.replaceWith(mp.el)
  mpUpdate()
}
// Positie elke seconde bijwerken zolang de detailweergave open is en de speler speelt.
setInterval(() => {
  if (!mp.el || mp.scrub || document.hidden) return
  const m = S.ha.media.find(x => x.id === mp.id)
  if (!m || m.state !== 'playing' || !m.duration) return
  const p = mpPosition(m)
  if (p == null) return
  const seek = mp.el.querySelector('.mpSeek'); seek.value = Math.round(p); mpTimes(p, m.duration)
}, 1000)

function mediaControls(id) {
  const m = S.ha.media.find(x => x.id === id)
  if (!m) return `<div class="controls" role="dialog" aria-modal="true" aria-label="Speler">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail"><h2>Deze speler bestaat niet meer</h2></div></div>`
  const gone = lampGone(m), on = mediaOn(m), room = m.areaId === '_none' ? 'Overig' : m.area || 'Overig'
  const v = ui.lampDrag?.id === id ? ui.lampDrag.v : m.volume ?? 0
  const playing = m.state === 'playing'
  const what = m.title ? `<p class="nowPlaying"><b>${safe(m.title)}</b>${m.artist ? '<span>' + safe(m.artist) + '</span>' : ''}</p>` : m.app || m.source ? `<p class="nowPlaying"><span>${safe(m.app || m.source)}</span></p>` : ''
  const showVol = m.can.volume && on && !gone
  let h = `<div class="controls media" role="dialog" aria-modal="true" aria-labelledby="fixture" data-on="${on}">${button('close', 'Sluiten', '', 'dismiss grab')}
 <div class="detail"><div class="roomName">${safe(room)}</div><h2 id="fixture">${safe(m.name)}</h2><output>${safe(gone ? 'Onbeschikbaar' : !on ? 'Uit' : m.state === 'playing' ? 'Speelt' : m.state === 'paused' ? 'Pauze' : 'Aan')}</output>${what}`
  h += showVol
    ? `<div class="plunger" role="slider" tabindex="0" aria-orientation="vertical" aria-label="${safe(m.name)}, volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" aria-valuetext="Volume ${v}%" data-plunger="${safe(m.id)}" style="--level:${v}%"><svg class="fluid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="back"/><path class="front"/></svg><span class="fluidIcon">${mediaIcon(m)}</span></div>`
    : `<div class="mediaArt" aria-hidden="true">${mediaIcon(m)}</div>`
  const tb = (act2, label, svg, cls = '') => button('mediaact:' + m.id + ':' + act2, label, svg, 'mbtn ' + cls, gone || !on ? 'disabled' : '')
  h += '<div class="transport">'
  if (m.can.prev) h += tb('previous', 'Vorige', MEDIA_SVG.prev)
  if (m.can.pause || m.can.play) h += tb('play_pause', playing ? 'Pauzeren' : 'Afspelen', playing ? MEDIA_SVG.pause : MEDIA_SVG.play, 'main')
  if (m.can.next) h += tb('next', 'Volgende', MEDIA_SVG.next)
  if (m.can.on && m.can.off) h += button('mediaact:' + m.id + ':' + (on ? 'off' : 'on'), m.name + (on ? ' uitzetten' : ' aanzetten'), icon('power'), 'flipIcon' + (on ? ' on' : ''), (gone ? 'disabled ' : '') + 'aria-pressed="' + on + '"')
  h += '</div>'
  // Bron als keuzelijst (op iPhone het eigen keuzewiel); wisselen stuurt één opdracht.
  if (m.sources.length && on && !gone) {
    const opts = (m.source && !m.sources.includes(m.source) ? [m.source] : []).concat(m.sources)
    h += `<label class="sourcePick"><span>Bron</span><select data-source="${safe(m.id)}" aria-label="Bron van ${safe(m.name)}" ${ui.busy ? 'disabled' : ''}>${m.source ? '' : '<option value="" selected disabled>Kies…</option>'}${opts.map(src => `<option value="${safe(src)}" ${src === m.source ? 'selected' : ''}>${safe(src)}</option>`).join('')}</select><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></i></label>`
  }
  return h + '</div></div>'
}


function lightsPage() {
  if (!S.ha.configured) return frame('', topbar('Apparaten', false), '<div class="box">Stel HA_URL en HA_TOKEN in op de server om je lampen en spelers te tonen.</div>', 'lights')
  const areas = lightAreas()
  const climates = areas.flatMap(a => a.lights).filter(isClimate)
  if (ui.lightFilter !== 'all' && !(ui.lightFilter === 'climate' ? climates.length : areas.some(a => a.id === ui.lightFilter))) ui.lightFilter = 'all'
  const all = areas.flatMap(a => a.lights)
  const climView = ui.lightFilter === 'climate'
  let shown = ui.lightFilter === 'all' ? areas : climView ? [{ id: 'climate', name: 'Klimaat', lights: climates }] : areas.filter(a => a.id === ui.lightFilter)
  // Zoeken (tablet): in de bestaande namen van apparaat en kamer, samen met het kamerfilter.
  const tablet = isTablet(), q = tablet ? (ui.lightQuery || '').trim().toLowerCase() : ''
  if (q) shown = shown.map(a => ({ ...a, lights: a.lights.filter(l => (l.name + ' ' + (l.area || a.name)).toLowerCase().includes(q)) })).filter(a => a.lights.length)
  const tag = (id, name, list) => { const n = activeCount(list); return button('lfilter:' + id, name + ', ' + n + ' aan', safe(name) + '<span>' + n + '</span>', 'tag', 'aria-pressed="' + (ui.lightFilter === id) + '"') }
  const edit = ui.lightEdit
  const summary = (list, clim) => {
    const lamps = list.filter(d => !isMedia(d) && !isCover(d) && !isClimate(d) && !isKitchen(d)), players = list.filter(isMedia), on = activeCount(players), climList = list.filter(isClimate), con = activeCount(climList)
    if (clim) return con + (con === 1 ? ' klimaatapparaat aan' : ' klimaatapparaten aan')
    return [lamps.length ? litCount(lamps) + ' van ' + lamps.length + (lamps.length === 1 ? ' lamp aan' : ' lampen aan') : '', players.length ? (on ? on + (on === 1 ? ' speler aan' : ' spelers aan') : 'spelers uit') : ''].filter(Boolean).join(' · ')
  }
  const total = !S.ha.connected ? 'Niet verbonden' : summary(all)
  const find = tablet ? button('lightfind', ui.lightSearch ? 'Zoeken sluiten' : 'Zoeken', icon(ui.lightSearch ? 'close' : 'search'), 'agBtn' + (ui.lightSearch ? ' on' : ''), 'aria-expanded="' + !!ui.lightSearch + '"') : ''
  const editBtn = button('lightedit', edit ? 'Klaar met wijzigen' : 'Namen en iconen wijzigen', icon(edit ? 'check' : 'sliders'), 'agBtn' + (edit ? ' on' : ''), (all.length ? '' : 'disabled ') + 'aria-pressed="' + edit + '"')
  let html = `<div class="lightsHead pageHead"><h1>Apparaten</h1>${tablet ? `<div class="headBtns">${find}${editBtn}</div>` : editBtn}</div>${total ? '<p class="pageSub" aria-live="polite">' + total + '</p>' : ''}`
  html += `<div class="filterbar" role="group" aria-label="Filter op kamer">${tag('all', 'Alles', all)}<div class="scrolltags">${climates.length ? tag('climate', 'Klimaat', climates) : ''}${areas.map(a => tag(a.id, a.name, a.lights)).join('')}</div></div>`
  const scope = shown.flatMap(a => a.lights)
  // Onder de filters alleen iets als het iets toevoegt: de gekozen kamer, of uitleg bij Wijzig.
  const line = !S.ha.connected ? '' : edit ? (ui.lightFilter === 'all' ? 'Tik op een apparaat om naam of icoon te wijzigen' : 'Tik op een apparaat om naam of icoon te wijzigen') : climView ? summary(scope, true) : ui.lightFilter !== 'all' ? (areas.find(x => x.id === ui.lightFilter)?.name || '') + ': ' + summary(scope) : ''
  if (tablet && ui.lightSearch) html += `<label class="mSearch lsearch">${icon('search')}<input type="search" data-field="lightq" placeholder="Zoek een apparaat of kamer" aria-label="Zoek een apparaat of kamer" value="${safe(ui.lightQuery || '')}" autocomplete="off" enterkeyhint="search"></label>`
  html += line ? `<p class="lsummary">${safe(line)}</p>` : '<div class="lgap"></div>'
  if (q && !shown.length) html += `<div class="box lempty" role="status">Geen apparaten gevonden voor “${safe(ui.lightQuery.trim())}”${ui.lightFilter !== 'all' ? ' in deze kamer' : ''}.</div>`
  if (edit && ui.lightFilter === 'all' && areas.filter(x => x.id !== '_none').length > 1) html += `<div class="editTools">${button('modal:areaorder', 'Volgorde van de kamers', icon('grip') + 'Volgorde van de kamers', 'areaOrderBtn')}</div>`
  if (!all.length) html += '<div class="box">Geen lampen, spelers of rolluiken gevonden in Home Assistant.</div>'
  for (const a of shown) {
    if (ui.lightFilter === 'all') {
      const key = a.id !== '_none' && sceneKey(a.id)
      const rooms = shown.filter(x => x.id !== '_none'), idx = rooms.indexOf(a)
      const move = ''
      html += `<h3 class="lgroup${move ? ' movable' : ''}">${key && !edit ? button('room:' + a.id, a.name + ' openen', safe(a.name) + icon('arrow'), 'areaLink') : '<span>' + safe(a.name) + '</span>'}${move}</h3>`
    }
    html += `<div class="lightGrid" role="group" aria-label="${safe(a.name)}">` + a.lights.map(l => {
      if (isClimate(l)) return climTile(l, climView && l.areaId !== '_none' ? l.area : '', edit)
      if (isKitchen(l)) return kitchenTile(l, { edit })
      if (isCamera(l)) return camTile(l, { edit })
      if (isCover(l)) {
        // Rolluik: de hele tegel opent de bediening (nooit een snelle motoropdracht vanuit de lijst).
        const gone = coverGone(l), open = isActive(l), text = edit ? 'Naam wijzigen' : coverText(l), go2 = edit ? 'lampicon:' + l.id : 'cover:' + l.id
        const dis = gone && !edit ? ' disabled' : ''
        return `<div class="lightTile cover" data-on="${open}" data-gone="${gone}" data-lamp="${safe(l.id)}">` +
          button(go2, '', coverIcon(l), 'tileToggle', 'tabindex="-1" aria-hidden="true"' + dis) +
          button(go2, (edit ? 'Naam wijzigen, ' : '') + a.name + ', ' + l.name + ', ' + text, `<span><b>${safe(l.name)}</b><small>${safe(text)}</small></span>`, 'tileOpen', 'aria-haspopup="dialog"' + dis) + '</div>'
      }
      if (isMedia(l)) {
        const gone = lampGone(l), on = mediaOn(l), text = edit ? 'Naam wijzigen' : mediaText(l), quick = mediaQuick(l)
        const qlabel = quick === 'play_pause' ? (l.state === 'playing' ? ' pauzeren' : ' afspelen') : on ? ' uitzetten' : ' aanzetten'
        return `<div class="lightTile media" data-on="${on}" data-gone="${gone}" data-lamp="${safe(l.id)}">` +
          button(edit ? 'lampicon:' + l.id : quick ? 'mediaact:' + l.id + ':' + quick : 'lamp:' + l.id, edit ? 'Naam wijzigen voor ' + l.name : l.name + qlabel, mediaIcon(l), 'tileToggle', (edit ? 'aria-haspopup="dialog"' : 'aria-pressed="' + on + '"') + (gone && !edit ? ' disabled' : '')) +
          button(edit ? 'lampicon:' + l.id : 'lamp:' + l.id, (edit ? 'Naam wijzigen, ' : '') + a.name + ', ' + l.name + ', ' + text, `<span><b>${safe(l.name)}</b><small>${safe(text)}</small></span>`, 'tileOpen', 'aria-haspopup="dialog"' + (gone && !edit ? ' disabled' : '')) + '</div>'
      }
      const gone = lampGone(l), on = l.state === 'on' && !gone, text = edit ? 'Kies icoon' : lampTileState(l)
      // Icoon = aan/uit (bij Wijzig: icoon kiezen); de rest van de tegel opent de bediening.
      const dis = gone && !edit ? ' disabled' : ''
      return `<div class="lightTile" data-on="${on}" data-gone="${gone}" data-lamp="${safe(l.id)}"${lampTint(l)}>` +
        button(edit ? 'lampicon:' + l.id : 'lamptoggle:' + l.id, edit ? 'Icoon kiezen voor ' + l.name : l.name + (on ? ' uitzetten' : ' aanzetten'), lampIcon(l), 'tileToggle', (edit ? 'aria-haspopup="dialog"' : 'aria-pressed="' + on + '"') + dis) +
        button(edit ? 'lampicon:' + l.id : 'lamp:' + l.id, (edit ? 'Naam en icoon wijzigen, ' : '') + a.name + ', ' + l.name + ', ' + text, `<span><b>${safe(l.name)}</b><small>${safe(text)}</small></span>`, 'tileOpen', 'aria-haspopup="dialog"' + dis) + '</div>'
    }).join('') + '</div>'
  }
  const hidden = S.ha.lights.filter(l => l.hidden).length + (S.ha.media || []).filter(m => m.hidden).length + (S.ha.covers || []).filter(c => c.hidden).length + (S.ha.climates || []).filter(c => c.hidden).length
  html += button('go:lampset', 'Kamers en apparaten kiezen', icon('sliders') + 'Kamers en apparaten kiezen' + (hidden ? '<small>' + hidden + ' verborgen</small>' : ''), 'chip wide')
  // Tablet: hetzelfde raster en dezelfde tegels over de volle breedte (4 kolommen liggend, 3 staand), zonder zijpaneel.
  if (tablet) return `<div class="phone tab tabPage lightsPage"><div class="tabUnit"><div class="tabScreen" ${ui.modal ? 'inert' : ''}><div class="scroll tScroll">${banner()}${html}</div>${nav('lights')}</div></div>${tabOverlay()}</div>`
  return `<div class="phone lightsPage hasnav"><div ${ui.modal ? 'inert' : ''}><div class="scroll">${banner()}${html}</div>${nav('lights')}</div>${overlay()}</div>`
}

// Schermvullende bediening van één lamp (modal 'lamp'). Slepen past direct aan; de eindwaarde gaat bij loslaten.
function lampControls(id) {
  const l = S.ha.lights.find(x => x.id === id)
  if (!l) return `<div class="controls" role="dialog" aria-modal="true" aria-label="Lamp">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail"><h2>Deze lamp bestaat niet meer</h2></div></div>`
  const gone = lampGone(l), on = l.state === 'on' && !gone
  const v = ui.lampDrag?.id === id ? ui.lampDrag.v : on ? (l.dim && l.brightness != null ? l.brightness : 100) : 0
  const text = ui.lampDrag?.id === id ? (v ? v + '%' : 'Uit') : lampTileState(l)
  const room = l.areaId === '_none' ? 'Overig' : l.area || 'Overig'
  const bar = l.dim
    ? `<div class="plunger" role="slider" tabindex="0" aria-orientation="vertical" aria-label="${safe(l.name)}, helderheid" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" aria-valuetext="${safe(text)}" data-plunger="${safe(l.id)}" ${gone ? 'aria-disabled="true"' : ''} style="--level:${v}%"><svg class="fluid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="back"/><path class="front"/></svg><span class="fluidIcon">${lampIcon(l)}</span></div>`
    : `<div class="plunger binary" role="switch" tabindex="0" aria-label="${safe(l.name)}" aria-checked="${on}" data-plunger="${safe(l.id)}" ${gone ? 'aria-disabled="true"' : ''}><svg class="knob" preserveAspectRatio="none" aria-hidden="true"><g transform="translate(64 0) rotate(90)"><path/></g></svg><span class="knobIcon">${lampIcon(l)}</span></div>`
  const caption = gone ? 'Onbeschikbaar' : l.dim ? button('lampflip:' + l.id, l.name + (on ? ' uitzetten' : ' aanzetten'), icon('power'), 'flipIcon' + (on ? ' on' : ''), 'aria-pressed="' + on + '"') : 'Tik of veeg om te schakelen'
  const extra = lampExtras(l, gone)
  const main1 = `<div class="roomName">${safe(room)}</div><h2 id="fixture">${safe(l.name)}</h2><output>${safe(text)}</output>${bar}<div class="caption">${caption}</div>`
  if (!extra) return `<div class="controls" role="dialog" aria-modal="true" aria-labelledby="fixture" data-on="${on}">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail">${main1}</div></div>`
  // Twee schermen naast elkaar: Licht (helderheid) en Kleur en sfeer (warmte, kleur, combinaties, scène). Vegen of tikken op de tabs.
  const pane = ui.lampPane || 0
  const tabs = [['Licht', 0], ['Kleur en sfeer', 1]].map(([t, i]) => `<button role="radio" data-action="lpane:${i}" aria-checked="${pane === i}" aria-controls="lp-${i}">${t}</button>`).join('')
  return `<div class="controls lampPaged" role="dialog" aria-modal="true" aria-labelledby="fixture" data-on="${on}">${button('close', 'Sluiten', '', 'dismiss grab')}
 <div class="segc lpTabs" role="radiogroup" aria-label="Lampscherm">${tabs}</div>
 <div class="lampPager"><div class="detail lpPane" id="lp-0" role="group" aria-label="Licht">${main1}</div>
 <div class="detail lpPane lpExtra" id="lp-1" role="group" aria-label="Kleur en sfeer"><div class="roomName">${safe(room)}</div><h2>${safe(l.name)}</h2><output>${safe(text)}</output>${extra}</div></div></div>`
}
// Warmte en kleur direct in het lampvenster (helderheid is de grote schuif).
const LAMP_COLORS = [[255, 147, 41], [255, 197, 143], [255, 255, 255], [255, 82, 82], [255, 105, 180], [126, 211, 33], [74, 144, 226], [189, 16, 224]]
function lampExtras(l, gone) {
  let h = ''
  if (l.temp) {
    const k = l.kelvin ?? Math.round((l.minK + l.maxK) / 2)
    h += `<div class="lampCtl"><label class="ctlHead" for="lk-${safe(l.id)}">${icon('thermo')}Warmte<output>${l.kelvin ? l.kelvin + ' K' : '—'}</output></label>
 <input id="lk-${safe(l.id)}" class="pill kelvin" type="range" min="${l.minK}" max="${l.maxK}" step="50" value="${k}" data-range="kelvin" data-entity="${safe(l.id)}" ${gone ? 'disabled' : ''}>
 <div class="ctlEnds"><span>Warm</span><span>Koel</span></div></div>`
  }
  if (l.color) {
    h += `<div class="lampCtl"><div class="ctlHead">${icon('drop')}Kleur</div><div class="swatches">` + LAMP_COLORS.map(c => `<button data-action="rgb:${safe(l.id)}@${c.join(',')}" aria-label="Kleur ${c.join(', ')}" style="background:rgb(${c.join(',')})" aria-pressed="${!!l.rgb && l.rgb.join(',') === c.join(',')}" ${gone ? 'disabled' : ''}></button>`).join('') + '</div></div>'
  }
  // Tuya-strips: bewaarde kleurcombinaties (paint) en vaste scènes van de strip.
  if (l.paint !== undefined) {
    const list = S.ha.paints || []
    h += `<div class="lampCtl"><div class="ctlHead">${icon('sliders')}Combinaties</div>` + (list.length
      ? '<div class="paints">' + list.map((p, i) => button('paint:' + l.id + '@' + i, 'Combinatie ' + p.name, `<span class="pSw" style="background:${paintCss(p.code)}"></span>${icon('check')}`, 'paint', `title="${safe(p.name)}" aria-pressed="${l.paint === p.code}"${gone ? ' disabled' : ''}`)).join('') + '</div>'
      : '<p class="ctlNote">Nog geen bewaarde combinaties. Een invoerlijst in Home Assistant met opties als ‘Naam | code’ verschijnt hier vanzelf.</p>') + '</div>'
  }
  if (l.scenes?.length) {
    h += `<div class="lampCtl"><label class="ctlHead" for="ls-${safe(l.id)}">${icon('star')}Scène</label><select id="ls-${safe(l.id)}" class="lampScene" data-lampscene="${safe(l.id)}" ${gone ? 'disabled' : ''}>${l.scene ? '' : '<option value="" selected>Kies een scène…</option>'}${l.scenes.map(o => `<option value="${safe(o)}" ${o === l.scene ? 'selected' : ''}>${safe(o)}</option>`).join('')}</select></div>`
  }
  return h ? `<div class="lampExtras">${h}</div>` : ''
}
// Tuya-paintcode → CSS-achtergrond (cirkel met taartpunten): elke kleur is 6 bytes (tint 0–360, verzadiging en helderheid 0–1000) na een kop van 5 bytes.
function paintCss(code) {
  let b
  try { b = Uint8Array.from(atob(code), c => c.charCodeAt(0)) } catch { return '#ccc' }
  const cols = []
  for (let i = 5; i + 5 < b.length + 1 && i + 6 <= b.length; i += 6) {
    const h = (b[i] << 8 | b[i + 1]) % 360, sat = Math.min(1, (b[i + 2] << 8 | b[i + 3]) / 1000), v = 1 // helderheid niet tonen: dezelfde kleur gedimd blijft dezelfde kleur
    const f = n => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * sat * Math.max(0, Math.min(k, 4 - k, 1)))) }
    cols.push(`rgb(${f(5)},${f(3)},${f(1)})`)
  }
  if (!cols.length) return '#fff8e7'
  // Taartpunten zoals in de app van de strip: elke kleur een gelijk deel, vanaf boven met de klok mee.
  const n = cols.length
  return n === 1 ? cols[0] : `conic-gradient(${cols.map((c, i) => `${c} ${(i * 360 / n).toFixed(2)}deg ${((i + 1) * 360 / n).toFixed(2)}deg`).join(',')})`
}
function iconPicker(id) {
  const l = S.ha.lights.find(x => x.id === id) || S.ha.media.find(x => x.id === id) || (S.ha.covers || []).find(x => x.id === id) || (S.ha.climates || []).find(x => x.id === id) || (S.ha.kitchen || []).find(x => x.id === id) || (S.ha.cameras || []).find(x => x.id === id)
  if (!l) return ''
  if (isCamera(l)) return camSettings(l)
  const cur = isCover(l) || isClimate(l) || isKitchen(l) ? '' : isMedia(l) ? mediaIconName(l) : lampIconName(l)
  const custom = S.settings.lightNames?.[l.id] || ''
  return `<header><h3>${safe(l.name)}</h3>${button('close', 'Sluiten', icon('close'))}</header>
 <form class="nameForm" data-lampname="${safe(l.id)}"><label for="lampName">Naam</label><div><input id="lampName" name="name" maxlength="40" autocomplete="off" enterkeyhint="done" value="${safe(custom || l.name)}" placeholder="${safe(l.haName || l.name)}">${button('savename:' + l.id, 'Naam bewaren', 'Bewaar', 'saveName', ui.busy ? 'disabled' : '')}</div>
 <small>In Home Assistant: ${safe(l.haName || l.name)}${custom ? ' <span class="nowrap">· ' + button('savename:' + l.id + ':reset', 'Naam uit Home Assistant terugzetten', 'Terugzetten', 'link') + '</span>' : ''}</small></form>
` + (S.ha.lights.some(x => x.id === l.id) || isKitchen(l) ? `<div class="box ctl"><div class="row">Tonen in Sage Home <button role="switch" class="switch" aria-label="${safe(l.name)} tonen in Sage Home" aria-checked="${!l.lampHidden}" data-action="hide:${safe(l.id)}"></button></div>${isKitchen(l) ? `<div class="row">Kaartgrootte<div class="seg csSeg" role="group" aria-label="Kaartgrootte">${[['small', 'Klein'], ['large', 'Groot']].map(([v, t]) => button('ksize:' + l.id + ':' + v, t, t, '', (ui.busy ? 'disabled ' : '') + 'aria-pressed="' + (kitchenSize(l) === v) + '"')).join('')}</div></div>` : ''}</div>` : '') + (isCover(l) || isClimate(l) || isKitchen(l) ? '' : ` <p class="muted">Kies een icoon</p><div class="symbols">` +
    Object.entries(isMedia(l) ? MEDIA_ICONS : LIGHT_ICONS).map(([k, v]) => button('seticon:' + l.id + ':' + k, v.label, v.svg + '<span>' + safe(v.label) + '</span>', '', 'aria-pressed="' + (cur === k) + '"' + (ui.busy ? ' disabled' : ''))).join('') +
    `</div>${button('seticon:' + l.id + ':', 'Standaard herstellen', 'Standaard herstellen', 'reset', ui.busy ? 'disabled' : '')}`)
}
// Onthoud per lamp de laatste positieve helderheid voor 'Zet aan'.
function rememberBri() {
  // Eigen lampnamen toepassen; de naam uit Home Assistant blijft in haName (o.a. voor de kamertekening).
  for (const l of S.ha.lights.concat(S.ha.media || [], S.ha.covers || [], S.ha.climates || [], S.ha.kitchen || [])) { if (l.haName === undefined) l.haName = l.name; l.name = S.settings.lightNames?.[l.id] || l.haName }
  ui.lastBri ||= {}
  for (const l of S.ha.lights) if (l.state === 'on' && l.brightness) ui.lastBri[l.id] = l.brightness
}
function sendLamp(id, v) {
  if (id.startsWith('media_player.')) return sendMedia(id, 'volume', v)
  const l = S.ha.lights.find(x => x.id === id)
  if (!l || lampGone(l)) return
  const body = v > 0 ? { entity_id: id, action: 'on', ...(l.dim ? { brightness: v } : {}) } : { entity_id: id, action: 'off' }
  return act('lamp', () => call('POST', '/api/light', body))
}

// ---------- Kamerafbeeldingen (assets/rooms, licht en donker) ----------
const ROOM_ART = ['hal', 'keuken', 'slaapkamer', 'tuin', 'werkkamer', 'woonkamer']
const ROOM_SKY = { light: '#e5e2e0', dark: '#34234f' }
const slug = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
function roomArt(areaId, areaName) {
  for (const k of [slug(areaName), slug(areaId)]) if (ROOM_ART.includes(k)) return k
  const n = slug(areaName) + ' ' + slug(areaId)
  const hints = [['keuken', /keuken|kitchen/], ['woonkamer', /woon|living|lounge|zit/], ['hal', /hal|gang|hall|entree|overloop/], ['tuin', /tuin|garden|buiten|terras|patio|balkon/], ['werkkamer', /werk|kantoor|office|studeer/], ['slaapkamer', /slaap|bed|kinder/]]
  return hints.find(([, re]) => re.test(n))?.[0] || 'woonkamer'
}
const roomSrc = (key, hero) => 'assets/rooms/' + key + '-' + (document.body.classList.contains('dark') ? 'dark' : 'light') + (hero ? '-ios' : '') + '.webp'
const roomSky = () => ROOM_SKY[document.body.classList.contains('dark') ? 'dark' : 'light']

// Mengt een kleur met de paginakleur, voor de kop van de lamppagina.
function mixHex(rgb, t) {
  const paper = document.body.classList.contains('dark') ? [28, 20, 38] : [243, 245, 237]
  return '#' + rgb.map((v, i) => Math.round(v * t + paper[i] * (1 - t)).toString(16).padStart(2, '0')).join('')
}
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
// Kleurlampen die aan staan: het rondje om het icoon krijgt de kleur van de lamp. Witte stand of geen kleur: geel zoals altijd.
// Lichte kleuren krijgen een donker icoon zodat het leesbaar blijft.
function lampTint(l) {
  if (l.state !== 'on' || !l.color || !Array.isArray(l.rgb) || l.rgb.length < 3) return ''
  const [r, g, b] = l.rgb.map(v => Math.max(0, Math.min(255, Math.round(Number(v) || 0))))
  if (l.mode === 'color_temp' || l.mode === 'white' || (!l.mode && l.kelvin)) return '' // in de witte stand
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return ` data-tint style="--lampC:rgb(${r},${g},${b});--lampInk:${lum > 0.62 ? '#3b2a12' : '#fff'}"`
}
const lampGlow = l => l.state !== 'on' ? null : l.rgb ? l.rgb : l.kelvin ? hexRgb(kelvinColor(l.kelvin)) : [255, 211, 77]

// ---------- Isometrische kamers (assets/scenes/<kamer>) ----------
// Eén configuratie per kamer: vierkante lagen van gelijke grootte, per lamp een lichtlaag en een tikpunt.
// De lamp bij een zone wordt in Home Assistant gezocht op naam (match), eerst in deze kamer, anders in het hele huis.
const SCENES = {
  keuken: {
    size: 1254,
    zones: [
      { id: 'eiland', name: 'Kookeiland', x: 797, y: 805, match: /kookeiland|eiland/ },
      { id: 'koffie', name: 'Koffiehoek', x: 1073, y: 495, match: /koffie/ },
      { id: 'tafel', name: 'Eettafel', x: 410, y: 517, match: /eettafel|tafel/ },
      { id: 'pui', name: 'Pui', x: 205, y: 380, match: /\bpui\b/ }
    ]
  }
}
const sceneKey = areaId => {
  const l = S.ha.lights.find(x => x.areaId === areaId)
  const k = roomArt(areaId, l?.area)
  return SCENES[k] && (slug(l?.area) + ' ' + slug(areaId)).includes(k) ? k : null
}
function sceneLamps(key, areaId) {
  const used = new Set()
  const find = (z, list) => list.find(l => !used.has(l.id) && z.match.test((l.haName || l.name).toLowerCase()))
  return SCENES[key].zones.map(z => {
    const l = find(z, S.ha.lights.filter(l => l.areaId === areaId)) || find(z, S.ha.lights)
    if (l) used.add(l.id)
    return { ...z, name: l?.name || z.name, lamp: l || null }
  })
}
const sceneOn = z => z.lamp?.state === 'on'
const sceneLevel = (z, day) => sceneOn(z) ? (z.lamp.dim && z.lamp.brightness != null ? z.lamp.brightness : 100) / 100 * (day ? 0.68 : 1) : 0
const sceneDay = () => ui.sceneDay ?? !document.body.classList.contains('dark')
function sceneArt(key, zones, pins) {
  const sc = SCENES[key], day = sceneDay(), base = 'assets/scenes/' + key + '/'
  let h = `<div class="iso" data-scene="${key}"><img alt="" src="${base}${day ? 'dag' : 'nacht'}.webp" width="${sc.size}" height="${sc.size}">`
  h += zones.map(z => `<img alt="" class="sceneLight" data-zone="${z.id}" src="${base}${z.id}.webp" width="${sc.size}" height="${sc.size}" style="opacity:${sceneLevel(z, day).toFixed(3)}">`).join('')
  if (pins) h += zones.map(z => {
    const l = z.lamp, gone = !l || l.state === 'unavailable' || !S.ha.connected
    const label = !l ? z.name + ': niet gevonden in Home Assistant' : gone ? z.name + ': niet beschikbaar' : z.name + (sceneOn(z) ? ' uitzetten' : ' aanzetten')
    return button(l ? 'toggle:' + l.id : 'noop', label, icon('bulb'), 'scenePin' + (sceneOn(z) ? ' on' : '') + (gone ? ' gone' : ''), `style="left:${(z.x / sc.size * 100).toFixed(2)}%;top:${(z.y / sc.size * 100).toFixed(2)}%" aria-pressed="${sceneOn(z)}"` + (gone ? ' disabled' : ''))
  }).join('')
  return h + '</div>'
}

function roomPage() {
  const key = sceneKey(ui.room)
  if (!key) return frame('', topbar('Kamer'), '<div class="box">Voor deze kamer is geen tekening.</div>', 'lights')
  const zones = sceneLamps(key, ui.room)
  const area = S.ha.lights.find(l => l.areaId === ui.room)?.area || 'Kamer'
  const found = zones.filter(z => z.lamp), live = found.filter(z => z.lamp.state !== 'unavailable')
  const on = zones.filter(sceneOn).length
  const down = !S.ha.connected || !live.length
  const day = sceneDay()
  const sub = !S.ha.connected ? 'Niet verbonden' : on ? on + ' van ' + zones.length + ' aan' : 'Alles uit'
  const hero = `<div class="lightHero sceneHero ${day ? 'day' : 'night'}">${sceneArt(key, zones, true)}
 <div class="sceneSky" role="group" aria-label="Weergave">${button('sceneday:1', 'Dag', icon('sun'), '', 'aria-pressed="' + day + '"')}${button('sceneday:0', 'Avond', icon('moon'), '', 'aria-pressed="' + !day + '"')}</div></div>`
  let html = `<div class="lampTitle"><div><h2>${safe(area)}</h2><p>${safe(sub)}</p></div>${button('scene:' + (on ? 'off' : 'on'), on ? 'Alle lampen in ' + area + ' uit' : 'Alle lampen in ' + area + ' aan', icon('power'), 'power' + (on ? ' on' : ''), (down ? 'disabled ' : '') + 'aria-pressed="' + !!on + '"')}</div><div class="sceneRows">`
  html += zones.map(z => {
    const l = z.lamp, gone = !l || l.state === 'unavailable' || !S.ha.connected, lit = sceneOn(z)
    const bright = l?.brightness ?? 100
    const state = !l ? 'Niet gevonden' : l.state === 'unavailable' ? 'Niet beschikbaar' : !S.ha.connected ? 'Offline' : lit ? (l.dim ? bright + '%' : 'Aan') : 'Uit'
    return `<div class="box sceneRow ${lit ? 'on' : ''} ${gone ? 'gone' : ''}">
 ${button(l ? 'toggle:' + l.id : 'noop', z.name + (lit ? ' uitzetten' : ' aanzetten'), icon('bulb'), 'tileIcon', (gone ? 'disabled ' : '') + 'aria-pressed="' + lit + '"')}
 ${l ? button('light:' + l.id, 'Instellingen ' + z.name, '<b>' + safe(z.name) + '</b><output>' + safe(state) + '</output>', 'tileText') : '<div class="tileText"><b>' + safe(z.name) + '</b><output>' + state + '</output></div>'}
 ${l && l.dim ? `<input class="pill" type="range" min="1" max="100" step="1" value="${lit ? bright : 1}" style="--p:${lit ? bright : 0}%" data-range="brightness" data-entity="${safe(l.id)}" data-zone="${z.id}" aria-label="Helderheid ${safe(z.name)}" ${gone ? 'disabled' : ''}>` : ''}</div>`
  }).join('') + '</div>'
  const missing = zones.filter(z => !z.lamp).map(z => z.name)
  if (missing.length) html += `<p class="notice center">Niet gevonden in Home Assistant: ${safe(missing.join(', '))}. Geef de lamp een naam met dit woord erin.</p>`
  return `<div class="phone lightfull roomfull ${day ? '' : 'night'} hasnav"><div ${ui.modal ? 'inert' : ''}><div class="scroll pagescroll">${hero}<div class="dock lightDock">${banner()}${html}</div></div><div class="floatHead">${topbar('Kamer')}</div>${nav('lights')}</div>${overlay()}</div>`
}

function lightPage() {
  const l = S.ha.lights.find(x => x.id === ui.light)
  if (!l) return frame('', topbar('Lamp'), '<div class="box">Deze lamp bestaat niet meer.</div>', 'lights')
  const on = l.state === 'on', down = l.state === 'unavailable' || !S.ha.connected
  const glow = lampGlow(l)
  const bright = l.brightness ?? (on ? 100 : 0)
  const sky = roomSky()
  const hero = `<div class="lightHero roomHero ${on ? 'on' : ''}" style="--room-sky:${sky};--bar:${sky}${glow ? ';--lampGlow:rgb(' + glow.join(',') + ')' : ''}"><img alt="" src="${roomSrc(roomArt(l.areaId, l.area), true)}" width="1240" height="930"></div>`
  let html = `<div class="lampTitle"><div><h2>${safe(l.name)}</h2><p>${safe(l.area || 'Zonder ruimte')} · ${safe(lampStatus(l))}</p></div>${button('toggle:' + l.id, on ? 'Uitzetten' : 'Aanzetten', icon('power'), 'power' + (on ? ' on' : ''), (down ? 'disabled ' : '') + 'aria-pressed="' + on + '"')}</div>`
  if (l.dim) html += `<div class="box ctl"><label class="ctlHead" for="r-b">${icon('sun')}Helderheid<output>${on ? bright + '%' : 'Uit'}</output></label>
 <input id="r-b" class="pill" type="range" min="1" max="100" step="1" value="${on ? bright : 1}" style="--p:${on ? bright : 0}%" data-range="brightness" ${down ? 'disabled' : ''}></div>`
  if (l.temp) {
    const k = l.kelvin ?? Math.round((l.minK + l.maxK) / 2)
    html += `<div class="box ctl"><label class="ctlHead" for="r-k">${icon('thermo')}Kleurtemperatuur<output>${l.kelvin ? l.kelvin + ' K' : '—'}</output></label>
 <input id="r-k" class="pill kelvin" type="range" min="${l.minK}" max="${l.maxK}" step="50" value="${k}" data-range="kelvin" ${down ? 'disabled' : ''}>
 <div class="ctlEnds"><span>Warm</span><span>Koel</span></div></div>`
  }
  if (l.color) {
    const colors = [[255, 147, 41], [255, 197, 143], [255, 255, 255], [255, 82, 82], [255, 105, 180], [126, 211, 33], [74, 144, 226], [189, 16, 224]]
    html += `<div class="box ctl"><div class="ctlHead">${icon('drop')}Kleur</div><div class="swatches">` + colors.map(c => `<button data-action="rgb:${c.join(',')}" aria-label="Kleur ${c.join(', ')}" style="background:rgb(${c.join(',')})" aria-pressed="${!!l.rgb && l.rgb.join() === c.join()}" ${down ? 'disabled' : ''}></button>`).join('') + '</div></div>'
  }
  if (!l.dim && !l.temp && !l.color) html += '<div class="box"><p class="center">Deze lamp kan alleen aan en uit.</p></div>'
  html += `<h4>Weergave</h4><div class="box ctl">
 <div class="row">Tonen in Sage Home <button role="switch" class="switch" aria-label="Tonen in Sage Home" aria-checked="${!l.lampHidden}" data-action="hide:${l.id}"></button></div>
 <div class="row"><small class="left">Entiteit</small><small>${safe(l.id)}</small></div></div>`
  return `<div class="phone lightfull hasnav"><div ${ui.modal ? 'inert' : ''}><div class="scroll pagescroll">${hero}<div class="dock lightDock">${banner()}${html}</div></div><div class="floatHead">${topbar('Lamp')}</div>${nav('lights')}</div>${overlay()}</div>`
}

function robotPage() {
  const r = S.robot
  if (!r.configured) return frame('', topbar('Stofzuiger', false), title('Stofzuiger') + '<div class="box">Stel VALETUDO_URL in op de server om je robot te koppelen.</div>', 'robot')
  const v = r.status?.value
  const s = r.session
  const busy = !!ui.busy || !r.connected
  const label = !r.connected ? 'Offline' : (statusLabels[v] || v || 'Onbekend') + (s ? ' · ' + summary(s.rooms) : '')
  let actions
  if (v === 'cleaning' || v === 'moving') actions = button('cmd:pause', 'Pauzeren', icon('pause') + 'Pauzeren', 'run', busy ? 'disabled' : '') + button('cmd:stop', 'Stoppen', icon('stop'), 'round', busy ? 'disabled' : '') + button('cmd:home', 'Naar station', icon('home'), 'round', busy ? 'disabled' : '')
  else if (v === 'paused') actions = button('cmd:start', 'Hervatten', icon('play') + 'Hervatten', 'run', busy ? 'disabled' : '') + button('cmd:stop', 'Stoppen', icon('stop'), 'round', busy ? 'disabled' : '') + button('cmd:home', 'Naar station', icon('home'), 'round', busy ? 'disabled' : '')
  else if (v === 'returning') actions = button('go:map', 'Kamers kiezen', icon('map') + 'Kamers kiezen', 'run', 'disabled') + button('cmd:stop', 'Stoppen', icon('stop'), 'round', busy ? 'disabled' : '')
  else actions = button('go:map', 'Kamers kiezen', icon('map') + 'Kamers kiezen', 'run', !r.connected ? 'disabled' : '') + button('whole', 'Hele woning nu starten', icon('play'), 'round', busy ? 'disabled' : '') + (v !== 'docked' ? button('cmd:home', 'Naar station', icon('home'), 'round', busy ? 'disabled' : '') : '')
  const secs = s ? s.seconds + (s.live ? Math.max(0, (now() - S.now) / 1000) : 0) : 0
  const hero = `<div class="machinePanel robotHero"><div class="headSpace"></div><h2>${safe(r.model || 'Robot')}</h2><p>${safe(label)}</p>
 ${v === 'error' ? '<p class="warn">' + safe(r.status.error) + '</p>' : ''}
 ${s || ['returning', 'moving'].includes(v) ? `<div class="liveMap">${mapSvg(s?.rooms || [], { live: true })}</div>` : `<div class="wheel">${art('overhead')}</div>`}<div class="actions">${actions}</div></div>`
  let html = `${values([['Accu', r.battery != null ? r.battery + '%' : '—'], ['Tijd', s ? '<span class="duration" data-base="' + s.seconds + '" data-at="' + S.now + '" data-live="' + !!s.live + '">' + duration(secs) + '</span>' : '—'], ['Oppervlak', s && s.m2 != null ? s.m2 + ' m²' : '—']])}
 <div class="pair">${button('modal:fan', 'Zuigkracht', icon('fan') + 'Zuigkracht<small>' + presetLabel('fan', r.fan) + '</small>', 'short', r.presets.fan.length && r.connected ? '' : 'disabled')}${r.presets.water.length ? button('modal:water', 'Water', icon('drop') + 'Water<small>' + presetLabel('water', r.water) + '</small>', 'short', r.connected ? '' : 'disabled') : ''}</div>
 <div class="tiles">${button('go:map', 'Kaart', icon('map') + '<div>Kaart<small>' + summary(selected()) + '</small></div>', 'chip')}${button('go:timers', 'Timers', icon('clock') + '<div>Timers<small>' + S.timers.filter(t => t.enabled).length + ' actief</small></div>', 'chip')}${button('go:stats', 'Historie', icon('chart') + '<div>Historie<small>' + S.runs.length + ' rondes</small></div>', 'chip')}${button('go:care', 'Onderhoud', icon('wrench') + '<div>Onderhoud<small>Onderdelen</small></div>', 'chip')}</div>`
  if (r.pending && !s) html += '<p class="notice center">Opdracht verstuurd · wachten op de robot…</p>'
  return `<div class="phone robotfull hasnav"><div ${ui.modal ? 'inert' : ''}><div class="scroll pagescroll">${hero}<div class="dock robotDock">${banner()}${html}</div></div><div class="floatHead">${topbar('Stofzuiger', false)}</div>${nav('robot')}</div>${overlay()}</div>`
}

function mapPage() {
  const r = S.robot
  const sel = selected()
  const busyRobot = !!r.session || r.pending || ['cleaning', 'paused', 'returning', 'moving'].includes(r.status?.value)
  const fan = ui.run.fan ?? r.fan ?? '', water = ui.run.water ?? r.water ?? ''
  const times = ui.run.iterations ?? 1
  let reason = ''
  if (!r.connected) reason = 'Robot niet verbonden'
  else if (!r.canRooms) reason = 'Deze robot ondersteunt geen kamerreiniging'
  else if (!segments().length) reason = 'Geen kamers op de kaart · verdeel de kaart eerst in Valetudo'
  else if (busyRobot) reason = 'De robot is bezig · stop eerst de huidige ronde'
  else if (!sel.length) reason = 'Tik op een kamer op de kaart of hieronder'
  const area = id => ui.map?.segments.find(x => x.id === id)?.area
  const total = sel.reduce((a, id) => a + (area(id) || 0), 0)
  // Kamers als kaartjes met dezelfde kleur als op de kaart.
  let html = `<div class="mapTitle"><h2>Kies kamers</h2>${segments().length ? button('all', 'Selectie wisselen', sel.length ? 'Wis alles' : 'Alles kiezen', 'link') : ''}</div>
 <div class="roomgrid">${segments().map(({ id, name }, i) => {
    const on = sel.includes(id), m2 = area(id)
    return `<button class="roomCard" data-action="segsel:${id}" aria-pressed="${on}"><i class="dot c${i % 6}"></i><b>${safe(name)}</b><small>${m2 ? m2 + ' m²' : '&nbsp;'}</small>${on ? '<em>' + icon('check') + '</em>' : ''}</button>`
  }).join('')}</div>`
  // Instellingen als segmentschakelaars.
  const seg = (ico, label, key, items, cur) => `<div class="optRow"><div class="optLabel">${icon(ico)}${label}</div><div class="segc${items.length > 4 ? ' many' : ''}" role="radiogroup" aria-label="${label}">${items.map(([v, n]) => `<button role="radio" aria-checked="${String(cur) === String(v)}" data-action="${key}:${v}">${n}</button>`).join('')}</div></div>`
  let opts = ''
  if (r.maxIterations > 1) opts += seg('refresh', 'Aantal keer', 'runtimes', Array.from({ length: Math.min(r.maxIterations, 4) }, (_, i) => [i + 1, (i + 1) + '×']), times)
  if (r.presets.fan.length) opts += seg('fan', 'Zuigkracht', 'runfan', r.presets.fan.filter(p => p !== 'off').map(p => [p, presetLabel('fan', p)]), fan)
  if (r.presets.water.length) opts += seg('drop', 'Water', 'runwater', r.presets.water.map(p => [p, presetLabel('water', p)]), water)
  if (opts) html += '<h4>Instellingen</h4><div class="box opts">' + opts + '</div>'
  html += '<div class="mapLinks">' + line('go:rooms', 'sliders', 'Kamernamen en kaart', 'Hernoem kamers of draai de kaart') + button('confirm:all', 'Hele woning zuigen', 'Hele woning zuigen', 'demoLink', !r.connected || busyRobot ? 'disabled' : '') + '</div>'
  const summaryText = reason || names(sel) + (total ? ' · ' + total + ' m²' : '') + (times > 1 ? ' · ' + times + '×' : '')
  const foot = `<div class="mapFoot"><small class="${reason ? 'muted' : ''}">${safe(summaryText)}</small><button class="primary" data-action="start" ${reason || ui.busy ? 'disabled' : ''}>${icon('play')}${ui.busy === 'start' ? 'Starten…' : 'Start stofzuigen'}</button></div>`
  return `<div class="phone mapfull"><div ${ui.modal ? 'inert' : ''}><div class="scroll pagescroll">
 <div class="mapHero"><div class="headSpace"></div><div class="heroMap">${mapSvg(sel, { click: true, live: true })}</div></div>
 <div class="dock mapDock">${banner()}${html}</div></div><div class="floatHead">${topbar('Kaart')}</div>${foot}
 </div>${overlay()}</div>`
}

// ---------- Energie ----------
const kwh = (v, d) => v == null ? '—' : nl(v, d ?? (Math.abs(v) >= 100 ? 0 : 1))
function loadEnergy(force) {
  const e = ui.energy
  const key = e.period + ':' + e.offset
  if (!force && (e.key === key || e.loading === key)) return
  e.loading = key
  call('GET', '/api/energy?period=' + e.period + '&offset=' + e.offset)
    .then(d => { if (e.loading !== key) return; e.data = d; e.key = key; e.error = ''; e.loading = ''; requestRender() })
    .catch(err => { if (e.loading !== key) return; e.error = err.message; e.loading = ''; requestRender() })
}

function energyChart(d) {
  const list = d.buckets
  const W = 300, H = 150, top = 8, base = 112, low = 132
  const self = b => Math.max(0, (b.solar || 0) - (b.export || 0))
  const max = Math.max(0.001, ...list.map(b => (b.import || 0) + self(b)))
  const maxOut = Math.max(0.001, ...list.map(b => b.export || 0))
  const bw = W / list.length, gap = Math.min(3, bw * 0.28)
  const every = list.length > 24 ? 5 : list.length > 12 ? 3 : 1
  const nowMs = Date.now() - skew
  const bars = list.map((b, i) => {
    const x = i * bw + gap / 2, w = bw - gap
    const hs = self(b) / max * (base - top), hi = (b.import || 0) / max * (base - top), he = (b.export || 0) / maxOut * (low - base - 4)
    const future = b.start > nowMs
    return `<g class="${future ? 'future' : ''}"><title>${safe(b.label)}: ${kwh(b.usage, 2)} kWh verbruikt</title>
 ${hs > 0 ? `<rect class="b-self" x="${x}" y="${base - hs}" width="${w}" height="${hs}" rx="${Math.min(2, w / 3)}"/>` : ''}
 ${hi > 0 ? `<rect class="b-grid" x="${x}" y="${base - hs - hi}" width="${w}" height="${hi}" rx="${Math.min(2, w / 3)}"/>` : ''}
 ${he > 0 ? `<rect class="b-out" x="${x}" y="${base + 2}" width="${w}" height="${he}" rx="${Math.min(2, w / 3)}"/>` : ''}
 ${i % every === 0 ? `<text x="${x + w / 2}" y="${H - 2}">${safe(b.label)}</text>` : ''}</g>`
  }).join('')
  return `<svg class="echart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="Energieverbruik per ${d.period === 'day' ? 'uur' : d.period === 'year' ? 'maand' : 'dag'}">
 <line x1="0" x2="${W}" y1="${base + 1}" y2="${base + 1}" class="axis"/>${bars}</svg>`
}

function energyPage() {
  const e = ui.energy
  if (!S.ha.configured) return frame('', topbar('Energie', false), '<div class="box">Stel HA_URL en HA_TOKEN in op de server om energie te tonen.</div>', 'energy')
  loadEnergy()
  const d = e.data && e.key === e.period + ':' + e.offset ? e.data : null
  const periods = [['day', 'Dag'], ['week', 'Week'], ['month', 'Maand'], ['year', 'Jaar']]
  let html = `<div class="segc" role="radiogroup" aria-label="Periode">${periods.map(([v, n]) => `<button role="radio" aria-checked="${e.period === v}" data-action="eperiod:${v}">${n}</button>`).join('')}</div>
 <div class="enav">${button('eprev', 'Vorige periode', icon('back'), 'round')}<b>${safe(d?.label || '…')}</b>${button('enext', 'Volgende periode', icon('arrow'), 'round', e.offset >= 0 ? 'disabled' : '')}</div>`
  if (e.error && !d) html += `<div class="box"><p class="warn">${safe(e.error)}</p></div>`
  else if (!d) html += '<p class="notice center">Laden…</p>'
  else if (d.empty) html += '<div class="box"><h3>Nog geen energiebronnen</h3><p>Stel het Energie-dashboard in Home Assistant in (Instellingen → Dashboards → Energie). Sage Home gebruikt dezelfde bronnen.</p></div>'
  else {
    const t = d.totals
    const live = S.ha.sensors.power ? sensorText(S.ha.sensors.power, 'power') : ''
    html += `<div class="box ehero"><small>Verbruikt</small><div class="big">${kwh(t.usage)}<span>kWh</span></div>
 ${d.offset === 0 && live && live !== '—' ? `<p class="live"><i></i>Nu ${live}${S.ha.sensors.solar ? ' · zon ' + sensorText(S.ha.sensors.solar, 'solar') : ''}</p>` : ''}
 ${energyChart(d)}
 <div class="legend">${d.configured.solar ? '<span><i class="b-self"></i>Eigen zon</span>' : ''}<span><i class="b-grid"></i>Van het net</span>${d.configured.solar ? '<span><i class="b-out"></i>Teruggeleverd</span>' : ''}</div></div>`
    const cards = [['plug', 'Van het net', kwh(t.import), 'kWh']]
    if (d.configured.solar) cards.push(['sun', 'Opgewekt', kwh(t.solar), 'kWh'], ['bolt', 'Teruggeleverd', kwh(t.export), 'kWh'], ['check', 'Eigen gebruik zon', t.selfShare == null ? '—' : t.selfShare, '%'])
    if (d.configured.gas) cards.push(['flame', 'Gas', kwh(t.gas, 1), 'm³'])
    html += '<div class="ecards">' + cards.map(([i, k, v, u]) => `<div class="ecard">${icon(i)}<small>${k}</small><b>${v}<span>${u}</span></b></div>`).join('') + '</div>'
    if (d.devices.length) {
      const top = d.devices[0].kwh
      html += '<h4>Grootste verbruikers</h4><div class="box devices">' + d.devices.map(x => `<div class="dev"><div class="row"><span class="name">${safe(x.name.replace(/\s*(energie|energy|verbruik)$/i, ''))}</span><b>${kwh(x.kwh, 1)} kWh</b></div><div class="meter"><i style="width:${Math.max(3, x.kwh / top * 100)}%"></i></div></div>`).join('') + '</div>'
    }
    html += '<small class="center">Bron: Energie-dashboard van Home Assistant</small>'
  }
  // Kop zoals bij Verlichting: grote titel, daaronder het verbruik van de gekozen periode.
  const sub = d && !d.empty ? kwh(d.totals.usage) + ' kWh · ' + d.label : ''
  const head = `<div class="lightsHead pageHead"><h1>Energie</h1>${button('go:more', 'Instellingen', icon('settings'), 'agBtn')}</div>${sub ? '<p class="pageSub">' + sub + '</p>' : ''}`
  return frame('energy pageTop lightsPage energyPage', '', head + html, 'energy')
}

// Eerstvolgende start van een timer, in de tijdzone van de browser.
function nextRun(t, from = new Date(now())) {
  const [h, m] = t.time.split(':').map(Number)
  for (let add = 0; add < 8; add++) {
    const d = new Date(from); d.setDate(d.getDate() + add); d.setHours(h, m, 0, 0)
    if (d > from && t.days.includes(dayId(d))) return d
  }
  return null
}
function whenLabel(d) {
  const today = new Date(now()); today.setHours(0, 0, 0, 0)
  const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - today) / 864e5)
  return diff === 0 ? 'Vandaag' : diff === 1 ? 'Morgen' : ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'][dayId(d)]
}
function untilLabel(d) {
  const min = Math.max(1, Math.round((d - now()) / 60000))
  return min < 60 ? 'over ' + min + ' min' : min < 1440 ? 'over ' + Math.floor(min / 60) + ' u ' + (min % 60 ? (min % 60) + ' min' : '') : ''
}

function timersPage() {
  const order = segments().map(x => x.id)
  const timers = [...S.timers].sort((a, b) => a.time.localeCompare(b.time))
  const upcoming = timers.filter(t => t.enabled).map(t => ({ t, at: nextRun(t) })).filter(x => x.at).sort((a, b) => a.at - b.at)
  const next = upcoming[0]
  let html = ''
  if (next) {
    html += `<div class="box tnext">${icon('clock')}<div><small>Volgende ronde</small><b>${whenLabel(next.at)} ${next.t.time}</b><span>${safe(names(next.t.rooms))}${untilLabel(next.at) ? ' · ' + untilLabel(next.at) : ''}</span></div></div>`
  }
  // Week: per dag de tijden van actieve timers.
  html += '<div class="tweek">' + days.map((d, i) => {
    const list = timers.filter(t => t.enabled && t.days.includes(i))
    const isToday = i === dayId(new Date(now()))
    return `<div class="${isToday ? 'today' : ''}" title="${list.map(t => t.time).join(', ')}"><small>${d}</small><span class="tdots">${list.slice(0, 3).map(() => '<i></i>').join('')}</span></div>`
  }).join('') + '</div>'
  html += '<h4>Mijn timers</h4>'
  html += timers.map(t => {
    const at = t.enabled ? nextRun(t) : null
    const dayDots = days.map((d, i) => `<i class="${t.days.includes(i) ? 'on' : ''}">${d[0]}</i>`).join('')
    const rooms = (t.rooms || []).map(id => `<em><i class="dot c${Math.max(0, order.indexOf(id)) % 6}"></i>${safe(roomName(id))}</em>`).join('')
    const meta = [[(t.iterations || 1) > 1, 'refresh', t.iterations + '×'], [true, 'fan', presetLabel('fan', t.fan)], [!!t.water, 'drop', presetLabel('water', t.water)]].filter(x => x[0]).map(([, i, v]) => `<span>${icon(i)}${v}</span>`).join('')
    return `<div class="tcard ${t.enabled ? '' : 'off'}">
 ${button('edit:' + t.id, 'Bewerk timer ' + t.time, `<div class="ttop"><strong>${t.time}</strong><small>${at ? whenLabel(at) : t.enabled ? '' : 'Uit'}</small></div>
 <div class="tdays">${dayDots}</div><div class="trooms">${rooms}</div><div class="tmeta">${meta}</div>`, 'tedit')}
 <button role="switch" aria-label="Timer ${t.time} ${t.enabled ? 'uitzetten' : 'aanzetten'}" aria-checked="${t.enabled}" class="switch" data-action="switch:${t.id}" ${ui.busy ? 'disabled' : ''}></button></div>`
  }).join('') || `<div class="box tempty">${icon('clock')}<p>Nog geen timers. Plan een vaste ronde, bijvoorbeeld elke werkdag de keuken.</p></div>`
  html += button('new', 'Nieuwe timer', '＋ Nieuwe timer', 'primary') + '<p class="notice center">Timers draaien op de server, ook als deze app dicht is · ' + safe(S.tz) + '</p>'
  const sub = upcoming.length ? upcoming.length + ' actief' : timers.length ? 'Alle timers uit' : ''
  return frame('', topbar('Timers', true, sub), html, 'robot')
}

const daySummary = ds => {
  const k = [...ds].sort().join()
  return !ds.length ? 'Geen dagen' : k === '0,1,2,3,4,5,6' ? 'Elke dag' : k === '0,1,2,3,4' ? 'Werkdagen' : k === '5,6' ? 'Weekend' : [...ds].sort().map(d => days[d]).join(', ')
}

function editorPage() {
  const t = ui.draft
  const r = S.robot
  const order = segments().map(x => x.id)
  const area = id => ui.map?.segments.find(x => x.id === id)?.area
  const gone = t.rooms.filter(id => !segments().some(x => x.id === id))
  const seg = (ico, label, key, items, cur) => `<div class="optRow"><div class="optLabel">${icon(ico)}${label}</div><div class="segc${items.length > 4 ? ' many' : ''}" role="radiogroup" aria-label="${label}">${items.map(([v, n]) => `<button role="radio" aria-checked="${String(cur) === String(v)}" data-action="${key}:${v}">${n}</button>`).join('')}</div></div>`
  const k = [...t.days].sort().join()
  let html = `<label class="box ttime" for="time"><small>Starttijd</small><input id="time" type="time" required value="${t.time}" aria-label="Starttijd"></label>
 <h4>Herhalen</h4><div class="box tdaysEdit">
 <div class="dayRow">${days.map((d, i) => `<button data-action="day:${i}" aria-pressed="${t.days.includes(i)}" aria-label="${['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'][i]}">${d}</button>`).join('')}</div>
 <div class="segc" role="radiogroup" aria-label="Snelkeuze">${[['work', 'Werkdagen', '0,1,2,3,4'], ['weekend', 'Weekend', '5,6'], ['all', 'Elke dag', '0,1,2,3,4,5,6']].map(([v, n, m]) => `<button role="radio" aria-checked="${k === m}" data-action="tpreset:${v}">${n}</button>`).join('')}</div></div>
 <h4>Kamers</h4><div class="roomgrid">${segments().map(({ id, name }, i) => {
    const on = t.rooms.includes(id), m2 = area(id)
    return `<button class="roomCard" data-action="troom:${id}" aria-pressed="${on}"><i class="dot c${i % 6}"></i><b>${safe(name)}</b><small>${m2 ? m2 + ' m²' : '&nbsp;'}</small>${on ? '<em>' + icon('check') + '</em>' : ''}</button>`
  }).join('')}</div>
 ${gone.length ? '<p class="warn">' + gone.length + ' kamer(s) uit deze timer staan niet meer op de kaart. Kies de kamers opnieuw.</p>' : ''}`
  let opts = ''
  if (r.maxIterations > 1) opts += seg('refresh', 'Aantal keer', 'ttimes', Array.from({ length: Math.min(r.maxIterations, 4) }, (_, i) => [i + 1, (i + 1) + '×']), t.iterations || 1)
  if (r.presets.fan.length) opts += seg('fan', 'Zuigkracht', 'tfan', [['', 'Huidig'], ...r.presets.fan.filter(p => p !== 'off').map(p => [p, presetLabel('fan', p)])], t.fan || '')
  if (r.presets.water.length) opts += seg('drop', 'Water', 'twater', [['', 'Huidig'], ...r.presets.water.map(p => [p, presetLabel('water', p)])], t.water || '')
  if (opts) html += '<h4>Instellingen</h4><div class="box opts">' + opts + '</div>'
  if (t.id) html += button('delete', 'Verwijderen', icon('close') + (t.confirm ? 'Tik nogmaals om te verwijderen' : 'Timer verwijderen'), 'tdelete' + (t.confirm ? ' confirm' : ''))
  const ok = t.rooms.length && !gone.length && t.days.length && t.time
  const sum = !t.rooms.length ? 'Kies minstens één kamer' : !t.days.length ? 'Kies minstens één dag' : daySummary(t.days) + ' om ' + t.time + ' · ' + names(t.rooms)
  const foot = `<div class="mapFoot"><small class="${ok ? '' : 'muted'}">${safe(sum)}</small><button class="primary" data-action="save" ${ok && !ui.busy ? '' : 'disabled'}>${icon('check')}${ui.busy === 'save' ? 'Opslaan…' : t.id ? 'Opslaan' : 'Timer toevoegen'}</button></div>`
  return frame('teditor', topbar(t.id ? 'Timer bewerken' : 'Nieuwe timer'), html, null, foot)
}

function statsPage() {
  const weeks = ui.month ? 4 : 1
  const off = n => { const d = new Date(now()); d.setDate(d.getDate() - n); return d }
  const buckets = Array.from({ length: 7 }, (_, i) => {
    const from = off((7 - i) * weeks - 1), to = off((6 - i) * weeks)
    from.setHours(0, 0, 0, 0); to.setHours(23, 59, 59, 999)
    const runs = S.runs.filter(r => r.at >= +from && r.at <= +to)
    return { runs, label: weeks === 1 ? days[dayId(from)] : from.getDate() + '/' + (from.getMonth() + 1), min: runs.reduce((a, r) => a + r.min, 0) }
  })
  const runs = buckets.flatMap(b => b.runs)
  const max = Math.max(1, ...buckets.map(b => b.min))
  const icons2 = { voltooid: 'check', gestopt: 'stop', fout: 'close' }
  const src = { app: 'App', timer: 'Timer', extern: 'Extern' }
  const html = title('Statistieken') + `<div class="picks period">${[7, 28].map(n => `<button aria-pressed="${n === weeks * 7}" data-action="period:${n}">${n} dagen</button>`).join('')}</div>
 <div class="box plot"><b>Schoonmaaktijd in minuten</b><div class="bars">${buckets.map(b => `<div>${b.min}<b style="height:${b.min / max * 25}cqw"></b>${b.label}</div>`).join('')}</div><small>${weeks === 1 ? 'Per dag' : 'Per vier dagen vanaf de getoonde datum'}</small></div>
 <div class="totals">${[[runs.length, 'Rondes'], [runs.reduce((a, r) => a + r.min, 0), 'Minuten'], [runs.reduce((a, r) => a + (r.m2 || 0), 0), 'm²']].map(([v, k]) => '<div>' + v + '<small>' + k + '</small></div>').join('')}</div>
 <h4>Geschiedenis</h4>${[...S.runs].sort((a, b) => b.at - a.at).slice(0, 60).map(r => `<div class="entry k-${r.result}">${icon(icons2[r.result] || 'check')}<div>${safe(names(r.rooms, r))}<small>${stamp(new Date(r.at))} ${clock(new Date(r.at))} · ${r.min} min${r.m2 != null ? ' · ' + r.m2 + ' m²' : ''} · ${src[r.source] || r.source}${r.result !== 'voltooid' ? ' · ' + r.result : ''}</small></div></div>`).join('') || '<small>Nog geen rondes vastgelegd.</small>'}`
  return frame('', topbar('Statistieken'), html, 'robot')
}

function carePage() {
  const r = S.robot
  const fmt = c => c.value == null ? '—' : c.unit === 'percent' ? c.value + '%' : c.unit === 'minutes' ? nl(c.value / 60) + ' uur' : c.value + ' ' + safe(c.unit)
  let html = title('Onderhoud', safe(r.model || 'Robot'))
  html += '<div class="box">' + (r.consumables.length ? r.consumables.map(c => '<div class="row">' + safe(consumableLabels[c.type + ':' + c.sub] || c.type + ' ' + c.sub) + ' <b>' + fmt(c) + '</b></div>').join('') : '<div class="row">Geen gegevens over onderdelen</div>') + '</div>'
  const att = Object.entries(r.attachments || {})
  if (att.length) html += '<h4>Onderdelen</h4><div class="box">' + att.map(([k, v]) => '<div class="row">' + ({ dustbin: 'Stofbak', watertank: 'Watertank', mop: 'Dweilplaat' }[k] || safe(k)) + ' <b>' + (v ? 'Geplaatst' : 'Niet geplaatst') + '</b></div>').join('') + '</div>'
  html += '<h4>Software</h4><div class="box firmware">' + art('vacuum') + '<h3>Valetudo ' + safe(r.version || '—') + '</h3><small>Updater: ' + safe(r.updater || 'onbekend') + '</small><small>Sage Home leest dit alleen uit en installeert geen firmware. Updates doe je in Valetudo zelf.</small></div>'
  if (S.ha.vacuums.length) html += '<h4>In Home Assistant</h4><div class="box">' + S.ha.vacuums.map(v => '<div class="row">' + safe(v.name) + ' <b>' + safe(statusLabels[v.state] || v.state) + (v.battery != null ? ' · ' + v.battery + '%' : '') + '</b></div>').join('') + '</div><small>Alleen uitlezen. Opdrachten gaan rechtstreeks naar Valetudo, zodat er nooit dubbel wordt gestart.</small>'
  html += button('refresh', 'Gegevens vernieuwen', ui.busy === 'refresh' ? 'Vernieuwen…' : 'Gegevens vernieuwen', 'primary', r.connected ? '' : 'disabled')
  return frame('', topbar('Onderhoud'), html, 'robot')
}

function eventsPage() {
  const kinds = { error: 'close', warn: 'bell', info: 'check' }
  const html = title('Meldingen') + (S.events.map(e => `<div class="entry k-${e.kind}">${icon(kinds[e.kind] || 'bell')}<div>${safe(e.text)}<small>${stamp(new Date(e.at))} · ${clock(new Date(e.at))}</small></div></div>`).join('') || '<small>Nog geen meldingen.</small>')
  return frame('', topbar('Meldingen'), html, 'more')
}

function themes() {
  return '<h4>Weergave</h4><div class="themes">' + ['light', 'dark', 'system'].map((v, i) => `<button data-action="theme:${v}" aria-pressed="${v === theme}"><div>${art(i === 1 ? 'night' : 'day')}${i === 2 ? art('night') : ''}</div>${['Licht', 'Donker', 'Systeem'][i]}${theme === v ? icon('check') : ''}</button>`).join('') + '</div>'
    + '<h4>Accentkleur</h4><div class="accents" role="group" aria-label="Accentkleur">' + ACCENTS.map(([k, label, c, on]) => `<button data-action="accent:${k}" aria-label="${label}" aria-pressed="${accent === k}" style="--sw:${c};--swOn:${on}">${accent === k ? icon('check') : ''}</button>`).join('') + '</div>'
}

// Dit apparaat: weergave (Automatisch/Mobiel/Tablet) en, op de tablet, de rustmodus. Lokaal opgeslagen, niet op de server.
function tabletSettings() {
  const p = tabPrefs(), tab = isTablet()
  const opt = (list, cur) => list.map(([v, t]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${t}</option>`).join('')
  if (!tab) return ''
  let h = '<h4>Rustmodus</h4><div class="box tabSet">'
  h += `<label class="row selectRow"><span>Rustmodus na<small>Zonder aanraken toont Thuis een rustig scherm met klok en weer</small></span><select data-tabpref="delay" aria-label="Rustmodus na">${opt(TAB_DELAYS, p.delay)}</select></label>
<div class="row"><span>'s Avonds dimmen<small>In rust van 21.00 tot 07.00 uur; de schermhelderheid blijft ongewijzigd</small></span><button role="switch" class="switch" aria-label="In rust 's avonds dimmen" aria-checked="${p.dim}" data-action="tabdim"></button></div>`
  h += '</div>'
  h += button('tabrest', 'Rustmodus nu', icon('moon') + '<div>Rustmodus nu<small>Thuis gaat direct in rust; tik om terug te keren</small></div>' + icon('arrow'), 'choice')
  return h
}
function morePage() {
  musicStatus()
  const st = (c) => !c.configured ? 'Niet ingesteld' : c.connected ? 'Verbonden' : c.error
  const sensors = Object.values(S.settings.sensors).filter(Boolean).length
  const unread = S.events.filter(e => e.at > S.read && e.kind !== 'info').length
  const outside = Object.keys(NAV_ITEMS).filter(k => navAvailable(k) && !navChoices().includes(k))
  const glyphLine = (k) => button('nav:' + k, NAV_ITEMS[k].label, '<span aria-hidden="true">' + NAV_ITEMS[k].glyph() + '</span><div>' + NAV_ITEMS[k].label + '</div>' + icon('arrow'), 'choice')
  let html = '<div class="lightsHead pageHead"><h1>Meer</h1></div>' + (outside.length ? '<p class="pageSub">Deze onderdelen staan buiten je menubalk.</p>' : '') + (outside.length ? '<div class="navOut">' + outside.map(glyphLine).join('') + '</div>' : '') +
    '<h4>Voorkeuren</h4>' + button('go:navedit', 'Menu aanpassen', icon('sliders') + '<div>Menu aanpassen<small>' + navChoices().map(k => NAV_ITEMS[k].label).join(', ') + '</small></div>' + icon('arrow'), 'choice') +
    (S.ha.teams?.length ? line('go:teamset', 'ball', 'Wedstrijden', teamsFollowed().length + ' van ' + S.ha.teams.length + ' clubs gevolgd') : '') +
    line('go:musicset', 'music', 'Muziek', ui.music.status?.direct?.connected ? 'Music Assistant rechtstreeks verbonden' : ui.music.status?.direct?.configured ? 'Rechtstreekse koppeling werkt niet' : 'Via Home Assistant') +
    themes() + tabletSettings() + '<h4>Woning</h4>' +
    line('go:connections', 'link', 'Verbindingen', 'Home Assistant: ' + safe(st(S.ha)) + ' · Valetudo: ' + safe(st(S.robot))) +
    line('go:rooms', 'map', 'Kamers en kaart', segments().length + ' kamers op de kaart van Valetudo') +
    line('go:sensors', 'thermo', 'Startscherm', sensors + ' van 4 waarden ingesteld') +
    (S.features?.proHouse === true ? line('go:houseset', 'home', 'Woning', houseSummary()) : '') +
    line('go:lampset', 'bulb', 'Kamers en apparaten', 'Kies wat je onder Apparaten ziet') +
    '<h4>Gezin</h4>' + line('go:agenda', 'calendar', 'Agenda', agConfigs().length ? safe(agTodayText()) : 'Nog geen agenda\'s gekoppeld') + line('go:agendaset', 'settings', 'Agenda\'s koppelen', agConfigs().length + ' gekoppeld') +
    (hasRobot() ? '<h4>Stofzuiger</h4>' + line('go:timers', 'clock', 'Timers', S.timers.filter(t => t.enabled).length + ' actief') + line('go:events', 'bell', 'Meldingen', unread ? unread + ' nieuw' : 'Alles gelezen') + line('go:stats', 'chart', 'Statistieken') + line('go:care', 'wrench', 'Onderhoud en software') : '')
  if (S.login) html += button('logout', 'Afmelden', 'Afmelden', 'remove')
  return frame('pageTop lightsPage morePage', '', html, 'more')
}

// Menu aanpassen: concept met direct voorbeeld in de menubalk; Klaar slaat in één keer op, Annuleren herstelt.
function navEditPage() {
  const d = ui.nav.draft ||= [...navChoices()]
  const others = Object.keys(NAV_ITEMS).filter(k => navAvailable(k) && !d.includes(k))
  const row = (k, i) => dragRow('navmove', k, i, d.length, NAV_ITEMS[k].label, `<div class="navRow">${NAV_ITEMS[k].glyph()}<b>${NAV_ITEMS[k].label}</b>${button('navdel:' + k, NAV_ITEMS[k].label + ' uit het menu halen', '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/></svg>', 'navBtn del')}</div>`)
  let html = `<div class="navEditHead"><h2>Menu aanpassen</h2>${button('navsave', ui.nav.error ? 'Opnieuw proberen' : 'Klaar', ui.nav.saving ? 'Opslaan…' : ui.nav.error ? 'Opnieuw' : 'Klaar', 'navDone', ui.nav.saving ? 'disabled' : '')}</div>
<p class="muted">Thuis en Meer staan vast. Kies maximaal drie knoppen voor de plekken ertussen.</p>
${ui.nav.error ? `<p class="warn" role="alert">${safe(ui.nav.error)} Je keuze is bewaard; probeer het opnieuw.</p>` : ''}
<h4>Stijl</h4><div class="seg navStyles" role="group" aria-label="Stijl van de menubalk">${[['kleur', 'Gekleurd'], ['glas', 'Glas']].map(([k, l]) => button('navstyle:' + k, 'Menubalk ' + l.toLowerCase(), l, '', 'aria-pressed="' + (navStyle === k) + '"')).join('')}</div>
<div class="box navList"><div class="navRow"><b>Namen onder de knoppen</b><button role="switch" class="switch" aria-label="Namen onder de menuknoppen tonen" aria-checked="${navLabels()}" data-action="navlabels" ${ui.nav.saving ? 'disabled' : ''}></button></div></div>
<div class="navSec"><h4>In het menu</h4><span aria-live="polite">${d.length + 2} van 5</span></div><div class="box navList">${d.length ? dragList('navmove', d.map(row).join('')) : '<p class="muted">Alleen Thuis en Meer.</p>'}</div>
<h4>Onder Meer</h4><div class="box navList">${others.length ? others.map(k => `<div class="navRow">${NAV_ITEMS[k].glyph()}<b>${NAV_ITEMS[k].label}</b>${button('navadd:' + k, NAV_ITEMS[k].label + ' aan het menu toevoegen', icon('plus'), 'navBtn')}</div>`).join('') : '<p class="muted">Alles staat in het menu.</p>'}</div>
${button('navcancel', 'Annuleren', 'Annuleren', 'link navCancel')}`
  return frame('', '', html, 'more')
}
function teamSetPage() {
  const all = S.ha.teams || [], hid = new Set(S.settings.teamsHidden || [])
  let html = title('Wedstrijden', 'Wedstrijden uit TeamTracker in Home Assistant. De kaart verschijnt bij Favorieten op Thuis zolang er een wedstrijd is.')
  // Per sensor: clubkleur (of initialen), naam, competitie en de huidige of laatste wedstrijd.
  const match = t => {
    if (t.phase === 'off' || !t.opp?.name || t.opp.name === '?') return 'Geen wedstrijd gepland'
    const vs = (t.away ? 'uit bij ' : 'thuis tegen ') + t.opp.name, score = (t.us ?? 0) + '–' + (t.them ?? 0)
    const first = t.phase === 'pre' ? teamStatus(t).replace(/^Aftrap /, '') : t.phase === 'live' ? score + ' (' + teamStatus(t) + ')' : score
    return `<b class="nw">${safe(first.charAt(0).toUpperCase() + first.slice(1))}</b> ${safe(vs)}`
  }
  html += all.length ? '<h4>Clubs</h4><div class="box teamSet">' + all.map(t => { const on = !hid.has(t.id); return `<div class="row"><span class="teamBadge" style="--c:${t.team.colors[0] || '#d9d4de'};--c2:${t.team.colors[1] || t.team.colors[0] || '#c9c2cf'}" aria-hidden="true">${t.team.colors.length ? '' : safe(t.team.abbr.slice(0, 3))}</span><div class="teamInfo"><b>${safe(t.team.name)}</b><small>${safe(t.league || 'Competitie onbekend')}</small><small class="teamNext">${match(t)}</small></div><button role="switch" class="switch" aria-label="${safe(t.team.name + (t.league ? ', ' + t.league : ''))} volgen" aria-checked="${on}" data-action="teamfollow:${safe(t.id)}" ${ui.busy ? 'disabled' : ''}><i></i></button></div>` }).join('') + '</div>'
    : '<p class="notice">Geen TeamTracker-sensoren gevonden in Home Assistant.</p>'
  return frame('', topbar('Wedstrijden'), html, 'more')
}
function musicSetPage() {
  const s = musicStatus(), cur = S.settings.musicEntry || s?.entry, d = s?.direct
  musicInfo()
  let html = title('Muziek', 'Music Assistant via Home Assistant, en optioneel rechtstreeks.')
  html += '<h4>Rechtstreekse koppeling</h4>' + (!s ? '<p class="mNote">Laden…</p>'
    : d?.connected ? '<div class="box"><div class="row"><b class="left">Music Assistant</b><b class="ok">Verbonden</b></div><div class="row"><small>Soort en merk per speaker, samen spelen volgens Music Assistant, favorieten met de ster en de wachtrij bewerken.</small></div></div>'
    : d?.configured ? `<div class="box"><div class="row"><b class="left">Music Assistant</b><b class="warn">Niet verbonden</b></div><div class="row"><small>${safe(d.error || 'Geen antwoord')}. Controleer MA_URL en MA_TOKEN in de containerinstellingen.</small></div></div>`
    : '<div class="box"><div class="row"><small>Niet ingesteld. Zet <b>MA_URL</b> (bijv. http://192.168.1.10:8095) en <b>MA_TOKEN</b> (Music Assistant → Instellingen → Profiel → langlevend token) in de containerinstellingen. Dan zie je per speaker het merk en de soort, en kun je favorieten en de wachtrij aanpassen.</small></div></div>')
  const info = ui.music.pinfo
  const all = maPlayers()
  if (all.length) html += '<h4>Speakers</h4><p class="muted">Kies welke speakers je bij Muziek kunt selecteren.</p><div class="box">' + all.map(m => { const on = !(S.settings.musicHidden || []).includes(m.id); return `<div class="row"><b class="left">${safe(musicLabel(m))}</b><button role="switch" class="switch" aria-label="${safe(musicLabel(m))} kiesbaar bij Muziek" aria-checked="${on}" data-action="mspk:${safe(m.id)}" ${ui.busy ? 'disabled' : ''}></button></div>` }).join('') + '</div>'
  const rows = musicRows(), keys = musicRowKeys()
  if (rows) {
    // Gekozen rijen eerst, in hun volgorde (met pijlen), daarna de rest.
    const on = keys.map(k => rows.find(r => r.key === k)).filter(Boolean), off = rows.filter(r => !keys.includes(r.key))
    html += '<h4>Rijen bij Voor jou</h4><p class="muted">Kies welke rijen je bij Muziek ziet, en in welke volgorde.' + (s?.direct?.connected ? '' : ' Met de rechtstreekse koppeling komen hier ook de rijen van de Music Assistant-startpagina bij.') + '</p><div class="box">'
      + dragList('mrowmove', on.map((r, i) => dragRow('mrowmove', r.key, i, on.length, r.name, `<div class="row mRowSet"><b class="left">${safe(r.name)}<small>${safe(r.source)}</small></b><button role="switch" class="switch" aria-label="${safe(r.name)} tonen" aria-checked="true" data-action="mrow:${safe(r.key)}" ${ui.busy ? 'disabled' : ''}></button></div>`)).join(''))
      + off.map(r => `<div class="dragRow"><span class="dragGrip off"></span><div class="row mRowSet"><b class="left">${safe(r.name)}<small>${safe(r.source)}</small></b><button role="switch" class="switch" aria-label="${safe(r.name)} tonen" aria-checked="false" data-action="mrow:${safe(r.key)}" ${ui.busy ? 'disabled' : ''}></button></div></div>`).join('') + '</div>'
  }
  html += '<h4>Installatie in Home Assistant</h4>'
  html += !s ? '' : !s.entries.length ? '<p class="notice">Geen Music Assistant gevonden in Home Assistant.</p>'
    : s.entries.map(e => button('musicentry:' + e.id, e.title, `<div>${safe(e.title)}</div>` + (cur === e.id ? icon('check') : ''), 'choice ' + (cur === e.id ? 'picked' : ''), 'aria-pressed="' + (cur === e.id) + '"')).join('')
  return frame('', topbar('Muziek'), html, 'more')
}
function navReplaceSheet() {
  const k = ui.modal.id, d = ui.nav.draft || []
  return `<header><h3>${safe(NAV_ITEMS[k]?.label || '')} toevoegen</h3>${button('close', 'Annuleren', 'Annuleren', 'link')}</header><p>Welke knop wil je vervangen?</p>` +
    d.map((x, i) => button('navswap:' + i + ':' + k, NAV_ITEMS[x].label + ' vervangen door ' + NAV_ITEMS[k].label, NAV_ITEMS[x].glyph() + '<div>' + NAV_ITEMS[x].label + '</div>' + icon('arrow'), 'choice')).join('')
}

function connectionsPage() {
  const block = (name, c, rows) => `<div class="box"><div class="row"><b class="left">${name}</b><b class="${c.connected ? 'ok' : 'warn'}">${!c.configured ? 'Niet ingesteld' : c.connected ? 'Verbonden' : 'Niet verbonden'}</b></div>${!c.connected && c.configured ? '<div class="row"><small>' + safe(c.error) + '</small></div>' : ''}${rows.map(([k, v]) => '<div class="row">' + k + ' <b>' + safe(v) + '</b></div>').join('')}</div>`
  let html = title('Verbindingen', 'Adressen en sleutels staan veilig op de server. Wijzig ze in de containerinstellingen.')
  html += block('Home Assistant', S.ha, S.ha.connected ? [['Locatie', S.ha.location || '—'], ['Lampen', S.ha.lights.length], ['Robotstofzuigers', S.ha.vacuums.length]] : [])
  html += block(hasRobot() ? 'Valetudo' : 'Valetudo (optioneel)', S.robot, S.robot.connected ? [['Robot', S.robot.model || '—'], ['Valetudo', S.robot.version || '—'], ['Segmenten op kaart', S.robot.segments.length]] : [])
  html += '<small>Home Assistant wordt alleen gebruikt om te lezen en lampen te bedienen. De robot wordt alleen via Valetudo bediend.</small>'
  if (hasRobot()) html += button('refresh', 'Robot opnieuw uitlezen', ui.busy === 'refresh' ? 'Vernieuwen…' : 'Robot opnieuw uitlezen', 'primary')
  return frame('', topbar('Verbindingen'), html, 'more')
}

function roomsPage() {
  const f = ui.form
  const segs = segments()
  let html = title('Kamers en kaart', 'De kamers komen uit de kaart van Valetudo. Geef ze hier een eigen naam; in Valetudo verandert niets.')
  html += `<div class="drawing small">${mapSvg([], { live: false, rot: f.rotation })}</div>`
  html += '<h4>Kaart draaien</h4><div class="picks">' + [0, 90, 180, 270].map(d => `<button data-action="rotate:${d}" aria-pressed="${(f.rotation ?? 0) === d}">${d}°</button>`).join('') + '</div>'
  if (hasRobot() && !S.robot.connected) html += '<p class="warn">Robot niet verbonden.</p>'
  else if (!segs.length) html += '<p class="warn">Geen kamers gevonden. Verdeel de kaart eerst in kamers in Valetudo.</p>'
  else html += '<h4>Namen</h4><div class="box">' + segs.map(x => `<label class="selectRow">${safe(x.raw && !/^Segment \d+$/.test(x.raw) ? x.raw : 'Kamer ' + x.id)}<input type="text" maxlength="40" data-field="segname:${safe(x.id)}" value="${safe(f.names[x.id] ?? '')}" placeholder="${safe(x.raw && !/^Segment \d+$/.test(x.raw) ? x.raw : 'Kamer ' + x.id)}" autocomplete="off"></label>`).join('') + '</div>'
  html += button('saveRooms', 'Opslaan', ui.busy === 'saveRooms' ? 'Opslaan…' : 'Opslaan', 'primary', ui.busy ? 'disabled' : '')
  html += '<small>Maak je de kaart in Valetudo opnieuw, dan kunnen kamers een ander nummer krijgen. Sage Home start dan niets en vraagt je de kamers opnieuw te kiezen.</small>'
  return frame('', topbar('Kamers en kaart'), html, 'more')
}

function sensorsPage() {
  const f = ui.form
  const list = ui.entities
  const fields = [['weather', 'Weer (buiten)', e => e.id.startsWith('weather.') || e.cls === 'temperature'], ['indoor', 'Binnentemperatuur', e => e.cls === 'temperature' || /°C|°F/.test(e.unit)], ['power', 'Verbruik', e => /^[kM]?Wh?$/.test(e.unit)], ['solar', 'Zonnepanelen', e => /^[kM]?Wh?$/.test(e.unit)]]
  let html = title('Startscherm', 'Kies welke Home Assistant-entiteiten het startscherm toont.')
  if (!S.ha.connected) html += '<p class="warn">Home Assistant niet verbonden.</p>'
  else if (!list) html += '<p class="notice">Entiteiten ophalen…</p>'
  else html += '<div class="box">' + fields.map(([k, label, fit]) => {
    const opts = list.filter(fit)
    const cur = f.sensors[k]
    if (cur && !opts.some(e => e.id === cur)) opts.unshift(list.find(e => e.id === cur) || { id: cur, name: cur, unit: '' })
    return `<label class="selectRow">${label}<select data-field="sensor:${k}"><option value="">Niet tonen</option>${opts.map(e => `<option value="${safe(e.id)}" ${e.id === cur ? 'selected' : ''}>${safe(e.name)}${e.unit ? ' (' + safe(e.unit) + ')' : ''}</option>`).join('')}</select></label>`
  }).join('') + '</div>'
  html += '<small>De afbeelding schakelt tussen dag en nacht op basis van sun.sun. Tik op de woning voor regen-, sneeuw- of onweereffecten.</small>'
  const hr = S.settings.wasteHour ?? 15, wn = (S.ha.waste?.records || []).length
  html += `<div class="box"><label class="row wasteHour"><span>Afval van morgen tonen vanaf<small>${wn ? wn + ' ophaaldagen uit Afvalwijzer' : 'Geen Afvalwijzer-gegevens gevonden'}</small></span><select data-wastehour aria-label="Uur waarop de inzameling van morgen verschijnt" ${ui.busy ? 'disabled' : ''}>${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === hr ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('')}</select></label></div>`
  html += button('saveSensors', 'Opslaan', ui.busy === 'saveSensors' ? 'Opslaan…' : 'Opslaan', 'primary', ui.busy || !list ? 'disabled' : '')
  return frame('', topbar('Startscherm'), html, 'more')
}

function lampSetPage() {
  const devs = S.ha.lights.concat(S.ha.media || [], S.ha.covers || [], S.ha.climates || [], S.ha.kitchen || [], S.ha.cameras || [])
  const withArea = devs.filter(d => !(isMedia(d) && d.areaId === '_none'))
  const loose = (S.ha.media || []).filter(m => m.areaId === '_none')
  const areas = [...new Map(withArea.map(l => [l.areaId, l.area || 'Zonder ruimte'])).entries()]
  const sw = (d, on) => `<button role="switch" class="switch" aria-label="${safe(d.name)} tonen" aria-checked="${on}" data-action="hide:${d.id}" ${ui.busy ? 'disabled' : ''}></button>`
  const row = d => `<div class="row sub"><span class="devName">${isCamera(d) ? CAM_ICON.cctv : isKitchen(d) ? KITCHEN_ICON[d.kind] : isClimate(d) ? climIcon(d) : isCover(d) ? coverIcon(d) : isMedia(d) ? mediaIcon(d) : LIGHT_ICONS[lampIconName(d)].svg}${safe(d.name)}</span>${sw(d, !d.lampHidden)}</div>`
  let html = title('Kamers en apparaten', 'Kies welke kamers, lampen, spelers, rolluiken en camera\'s je onder Apparaten ziet. Verborgen lampen tellen niet mee bij Alles aan en Alles uit.')
  if (!devs.length) html += '<div class="box"><div class="row">Geen lampen of spelers gevonden</div></div>'
  for (const [id, name] of areas) {
    const items = withArea.filter(l => l.areaId === id)
    const shown = !S.settings.hiddenAreas.includes(id)
    const n = items.length
    html += `<div class="box areaBox ${shown ? '' : 'off'}"><div class="row"><b class="left">${safe(name)}<small>${n} ${n === 1 ? 'apparaat' : 'apparaten'}</small></b><button role="switch" class="switch" aria-label="${safe(name)} tonen" aria-checked="${shown}" data-action="hidearea:${id}" ${ui.busy ? 'disabled' : ''}></button></div>`
    if (shown) html += items.map(row).join('')
    html += '</div>'
  }
  if (loose.length) html += `<div class="box areaBox"><div class="row"><b class="left">Spelers zonder ruimte<small>Standaard verborgen (telefoons, laptops, dubbele koppelingen)</small></b></div>${loose.map(row).join('')}</div>`
  return frame('', topbar('Kamers en apparaten'), html, 'lights')
}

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
    const part = m.type === 'camera' ? veil + cameraControls(m.id) : m.type === 'kitchen' ? veil + pop(kitchenControls(m.id)) : m.type === 'climate' ? veil + pop(climateControls(m.id)) : m.type === 'cover' ? veil + pop(coverControls(m.id)) : m.type === 'lamp' ? (m.id.startsWith('media_player.') ? veil + '<div class="mpSlot"></div>' : veil + pop(lampControls(m.id))) : m.type === 'weather' ? weatherSheet() : `<div class="shade" data-action="close"><aside role="dialog" aria-modal="true" aria-label="${m.type}">${body}</aside></div>`
    html += enter ? `<div class="mEnter">${part}</div>` : part
  }
  if (!isTablet() || ui.page !== 'home') html += bellNote() // tablet-Thuis: boven de rustmodus (zie tabletHome)
  if (ui.toast) html += `<div class="toast ${ui.toast.kind}" role="${ui.toast.kind === 'error' ? 'alert' : 'status'}">${safe(ui.toast.text)}</div>`
  return html
}

const ROBOT_PAGES = new Set(['robot', 'map', 'timers', 'timer', 'stats', 'care', 'events', 'rooms'])
const pages = { home, energy: energyPage, lights: lightsPage, light: lightPage, room: roomPage, agenda: agendaPage, agschool: agSchoolPage, agendaset: agendaSetPage, navedit: navEditPage, music: musicPage, musicset: musicSetPage, teamset: teamSetPage, robot: robotPage, map: mapPage, timers: timersPage, timer: editorPage, stats: statsPage, care: carePage, events: eventsPage, more: morePage, connections: connectionsPage, rooms: roomsPage, sensors: sensorsPage, lampset: lampSetPage, houseset: houseSetPage }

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

// ---------- Acties ----------
function go(page, push = true) {
  if (page === ui.page) return
  if (push && !['home', 'more', ...navChoices().map(k => NAV_ITEMS[k].page)].includes(page)) ui.back.push(ui.page)
  else if (push) ui.back = []
  ui.page = page
  ui.modal = null
  if (page === 'rooms') ui.form = { names: { ...S.settings.segmentNames }, rotation: S.settings.mapRotation || 0 }
  if (page === 'sensors') {
    ui.form = { sensors: { ...S.settings.sensors } }
    ui.entities = null
    call('GET', '/api/ha/entities').then(list => { ui.entities = list; render() }).catch(e => toast(e.message, 'error'))
  }
  if (page === 'houseset') houseLoad()
  if (page === 'events') call('POST', '/api/read', {}).catch(() => {})
  if (page === 'navedit') { ui.nav.draft = [...navChoices()]; ui.nav.error = '' }
  if (page === 'agendaset') ui.form = { cals: Object.fromEntries(agConfigs().map(c => [c.id, { ...c }])), order: agConfigs().map(c => c.id) }
  if (page === 'agenda' && push && ui.back.at(-1) !== 'agschool') { ui.ag.date = null; ui.ag.start = null }
  render()
  main.querySelector('.scroll')?.scrollTo?.(0, 0)
  main.querySelector('header button,nav [aria-current]')?.focus({ preventScroll: true })
}

function handle(a) {
  const [kind, ...rest] = a.split(':')
  const arg = rest.join(':')
  const r = S?.robot
  if (kind === 'go') return go(arg)
  if (kind === 'lightfind') {
    ui.lightSearch = !ui.lightSearch
    if (!ui.lightSearch) ui.lightQuery = ''
    render()
    if (ui.lightSearch) main.querySelector('[data-field="lightq"]')?.focus({ preventScroll: true })
    return
  }
  if (kind === 'tabdim') { setTabPrefs({ dim: !tabPrefs().dim }); return render() }
  if (kind === 'tabrest') return tabIdle.now()
  if (kind === 'mcpp') { const m = S.ha.media.find(x => x.id === arg); if (m) mpSend(arg, 'play_pause').catch(() => {}); return }
  if (kind === 'mtab') { ui.music.tab = arg; return render() }
  if (kind === 'mmore') { ui.music.pages++; return render() }
  if (kind === 'mmoreradio') { ui.music.rpages++; return render() }
  if (kind === 'musicsearch') { ui.music.searching = !ui.music.searching; if (!ui.music.searching) { ui.music.q = ''; ui.music.results = null; ui.music.seq++ } render(); if (ui.music.searching) main.querySelector('[data-field="musicq"]')?.focus(); return }
  if (kind === 'mplay') return musicPlay(arg, 'play')
  if (kind === 'mlpplay' || kind === 'mlpnext' || kind === 'mlpadd') { ui.modal = null; render(); return musicPlay(arg, kind === 'mlpplay' ? 'play' : kind === 'mlpnext' ? 'next' : 'add') }
  if (kind === 'mlpfav') { ui.modal = null; return handle('mfav:' + arg) }
  if (kind === 'madd') return musicPlay(arg, 'add')
  if (kind === 'mopen') { ui.music.open = arg; main.querySelector('.scroll')?.scrollTo(0, 0); render(); main.querySelector('.scroll')?.scrollTo(0, 0); return }
  if (kind === 'mclose') { ui.music.open = null; return render() }
  if (kind === 'mfrom') {
    const t = ui.music.cache['items:' + ui.music.open]?.data?.tracks?.[Number(arg)]
    return t ? musicPlay(ui.music.open, 'play', t.uri, false) : undefined
  }
  if (kind === 'mlist') return musicPlay(ui.music.open, 'play', null, arg === 'shuffle')
  if (kind === 'mrooms') { ui.modal = { type: 'musicrooms', id: arg }; return render() }
  if (kind === 'mroomsdone') { ui.modal = { type: 'lamp', id: arg }; return render() }
  if (kind === 'mjoin') {
    const host = S.ha.media.find(m => m.id === ui.modal?.id), m = S.ha.media.find(x => x.id === arg)
    if (!host || !m) return
    const on = (host.group || []).includes(arg)
    ui.music.busy = arg; render()
    return call('POST', '/api/music', on ? { action: 'unjoin', player: arg } : { action: 'join', player: host.id, members: [arg] })
      .catch(e => toast(e.message || 'Samen spelen lukte niet', 'error')).finally(() => { ui.music.busy = ''; musicInfo(true); render() })
  }
  if (kind === 'mspkset') { ui.music.player = arg; store.set('musicPlayer', arg); ui.modal = null; return render() }
  if (kind === 'mrow' || kind === 'mrowmove') {
    const list = [...musicRowKeys()]
    if (kind === 'mrow') { const i = list.indexOf(arg); i >= 0 ? list.splice(i, 1) : list.push(arg) }
    else { const cut = arg.lastIndexOf(':'), key = arg.slice(0, cut), d = Number(arg.slice(cut + 1)), i = list.indexOf(key), j = i + d; if (i < 0 || j < 0 || j >= list.length) return; list.splice(j, 0, list.splice(i, 1)[0]) }
    return act('mrow', async () => { S.settings = await call('PUT', '/api/settings', { musicRows: list }) })
  }
  if (kind === 'mspk') {
    const hid = new Set(S.settings.musicHidden || [])
    hid.has(arg) ? hid.delete(arg) : hid.add(arg)
    return act('mspk', async () => { S.settings = await call('PUT', '/api/settings', { musicHidden: [...hid] }) })
  }
  if (kind === 'mfav') {
    // Ster: meteen omzetten in alle lijsten; bij een fout terug. Favorietenlijsten worden opnieuw opgehaald.
    const items = Object.values(ui.music.cache).flatMap(c => c?.data?.items || []).concat(...['tracks', 'playlists', 'albums', 'artists'].map(k => ui.music.results?.[k] || []))
    const was = items.find(x => x.uri === arg)?.fav === true
    const setAll = v => { for (const x of items) if (x.uri === arg) x.fav = v }
    setAll(!was); render()
    return call('POST', '/api/music', { action: 'fav', uri: arg, on: !was })
      .then(() => { delete ui.music.cache.favt; delete ui.music.cache.favp; delete ui.music.cache.favr; toast(was ? 'Uit favorieten gehaald' : 'Aan favorieten toegevoegd') })
      .catch(e => { setAll(was); toast(e.message, 'error') }).finally(render)
  }
  if (kind === 'mqedit') {
    const [edit, qid] = [arg.split(':')[0], arg.split(':').slice(1).join(':')]
    const host = mp.id && musicSource((S.ha.media || []).find(m => m.id === mp.id))
    if (!host) return
    return call('POST', '/api/music', { action: 'queue', player: host.id, edit, item: qid })
      .then(() => { mp.qKey = ''; mpUpdate() }).catch(e => toast(e.message, 'error'))
  }
  if (kind === 'musicentry') return act(a, async () => { S.settings = await call('PUT', '/api/settings', { musicEntry: arg }); ui.music.statusAt = 0; ui.music.cache = {} }, 'Opgeslagen')
  if (kind === 'navmove') { const i = arg.lastIndexOf(':'), k = arg.slice(0, i), d = ui.nav.draft, at = d.indexOf(k), to = at + Number(arg.slice(i + 1)); if (at >= 0 && to >= 0 && to < d.length) { d.splice(at, 1); d.splice(to, 0, k) } render(); main.querySelector(`[data-action="${CSS.escape(a)}"]:not([disabled])`)?.focus({ preventScroll: true }); return }
  if (kind === 'navdel') { ui.nav.draft = ui.nav.draft.filter(x => x !== arg); return render() }
  if (kind === 'navadd') { if (ui.nav.draft.length >= 3) { ui.modal = { type: 'navreplace', id: arg }; return render() } ui.nav.draft.push(arg); return render() }
  if (kind === 'navswap') { const [i, k] = [Number(arg.slice(0, arg.indexOf(':'))), arg.slice(arg.indexOf(':') + 1)]; if (ui.nav.draft[i] && NAV_ITEMS[k] && !ui.nav.draft.includes(k)) ui.nav.draft[i] = k; ui.modal = null; return render() }
  if (kind === 'navlabels') { ui.nav.labelsDraft = !navLabels(); return render() }
  if (kind === 'navcancel') { ui.nav.draft = null; ui.nav.labelsDraft = null; ui.nav.error = ''; return go('more', false) }
  if (kind === 'navsave') {
    const items = [...ui.nav.draft]
    ui.nav.saving = true; ui.nav.error = ''; render()
    const labels = ui.nav.labelsDraft
    return call('PUT', '/api/nav', { items })
      .then(r => { ui.nav.items = r.items; return labels != null && labels !== (S.settings.navLabels !== false) ? call('PUT', '/api/settings', { navLabels: labels }).then(() => { S.settings.navLabels = labels }) : null })
      .then(() => { ui.nav.draft = null; ui.nav.labelsDraft = null; ui.nav.saving = false; go('more', false); toast('Menu opgeslagen') })
      .catch(e => { ui.nav.saving = false; ui.nav.error = e.message || 'Opslaan mislukt.'; render() })
  }
  if (kind === 'nav') {
    if (arg === 'home' || arg === 'more') return go(arg)
    const it = NAV_ITEMS[arg]
    if (!it) return
    if (arg === 'climate') ui.lightFilter = 'climate'
    else if (arg === 'devices' && ui.lightFilter === 'climate') ui.lightFilter = 'all'
    if (ui.page === it.page) return render()
    return go(it.page)
  }
  if (kind === 'back') return go(ui.back.pop() || 'home', false)
  if (kind === 'close') { closeModal(); return }
  if (kind === 'login') {
    const pw = document.querySelector('#password').value
    ui.busy = 'login'; render()
    return fetch('/api/login', { method: 'POST', headers: { 'X-Sage': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) })
      .then(async res => { ui.busy = ''; if (res.ok) { ui.loginError = ''; ui.login = false; boot() } else { ui.loginError = (await res.json().catch(() => ({}))).error || 'Aanmelden mislukt'; render() } })
      .catch(() => { ui.busy = ''; ui.loginError = 'Server niet bereikbaar'; render() })
  }
  if (kind === 'logout') return act('logout', async () => { await call('POST', '/api/logout', {}); source?.close(); camClear(); S = null; ui.login = true })
  if (kind === 'theme') { theme = arg; store.set('theme', theme); return render() }
  if (kind === 'navstyle') { if (!['kleur', 'glas'].includes(arg)) return; navStyle = arg; store.set('navStyle', arg); applyTheme(); return render() }
  if (kind === 'accent') { if (!ACCENTS.some(([k]) => k === arg)) return; accent = arg; store.set('accent', accent); applyTheme(); return render() }
  if (kind === 'wx') {
    ui.modal = { type: 'weather' }
    if (!ui.wx || Date.now() - ui.wx.at > 300000) {
      ui.wx = { at: Date.now(), data: ui.wx?.data || null, error: '' }
      call('GET', '/api/weather').then(d => { ui.wx.data = d; requestRender() }).catch(e => { ui.wx.error = e.message; requestRender() })
    }
    return render()
  }
  if (kind === 'sky') { const isNight = main.querySelector('.land .sky')?.src.includes('night'); ui.sky = !isNight; return render() }
  // Lampen
  if (kind === 'toggle') return act('toggle', () => call('POST', '/api/light', { entity_id: arg, action: 'toggle' }))
  if (kind === 'light') { ui.light = arg; return go('light') }
  if (kind === 'lfilter') {
    // Gekozen kamer schuift naar links in de balk; Alles zet de balk terug. Wisselen stuurt geen opdrachten.
    const rail = main.querySelector('.scrolltags')
    const tagEl = main.querySelector(`.tag[data-action="${CSS.escape(a)}"]`)
    if (rail) { ui.tagFrom = rail.scrollLeft; ui.tagX = arg === 'all' || !tagEl ? 0 : rail.scrollLeft + (tagEl.getBoundingClientRect().left - rail.getBoundingClientRect().left) }
    ui.lightFilter = arg; render(); main.querySelector('.scroll')?.scrollTo(0, 0)
    main.querySelector(`.tag[data-action="lfilter:${CSS.escape(arg)}"]`)?.focus({ preventScroll: true })
    return
  }
  if (kind === 'areamove') {
    const i = arg.lastIndexOf(':'), id = arg.slice(0, i), dir = Number(arg.slice(i + 1))
    const ids = lightAreas().map(x => x.id).filter(x => x !== '_none'), at = ids.indexOf(id), to = at + dir
    if (at < 0 || to < 0 || to >= ids.length) return
    ids.splice(to, 0, ids.splice(at, 1)[0])
    const prev = S.settings.areaOrder
    S.settings.areaOrder = ids; render()
    call('PUT', '/api/settings', { areaOrder: ids }).then(s => { S.settings = s }).catch(e => { S.settings.areaOrder = prev; toast(e.message, 'error'); render() })
    return
  }
  if (kind === 'lightedit') { ui.lightEdit = !ui.lightEdit; return render() }
  if (kind === 'lpane') { const pg = main.querySelector('.lampPager'); if (pg) pg.scrollTo({ left: Number(arg) * pg.clientWidth, behavior: reduceMotion() ? 'auto' : 'smooth' }); return }
  if (kind === 'lamp') { ui.lampPane = 0; ui.lampFrom = arg; ui.modal = { type: 'lamp', id: arg }; render(); main.querySelector('.plunger')?.focus({ preventScroll: true }); return }
  if (kind === 'agday') { if (Date.now() - ui.ag.swipedAt < 400) return; ui.ag.date = arg === agNow().date ? null : arg; return render() }
  if (kind === 'agweek') { const n = Number(arg); if (ui.ag.start) ui.ag.start = agAddDate(ui.ag.start, n); ui.ag.date = agAddDate(ui.ag.date || agNow().date, n); if (ui.ag.date === agNow().date) ui.ag.date = null; return render() }
  if (kind === 'agtoday') { ui.ag.date = null; ui.ag.start = null; render(); main.querySelector('.agWeek [aria-pressed=true]')?.focus({ preventScroll: true }); return }
  if (kind === 'agretry') { const d = ui.ag.date || agNow().date; delete ui.ag.errors[agMonday(d)]; agLoad(d, true); return render() }
  if (kind === 'agopen') {
    const date = ui.ag.date || agNow().date, e = agDay(date).list[Number(arg)]
    if (!e) return render()
    if (e.kind === 'school') { ui.ag.school = { source: e.source, person: e.person, date }; return go('agschool') }
    ui.ag.event = e; ui.modal = { type: 'agevent' }; return render()
  }
  if (kind === 'agfilt') { const h = ui.ag.hidden; ui.ag.hidden = h.includes(arg) ? h.filter(x => x !== arg) : [...h, arg]; store.set('agHidden', ui.ag.hidden); return render() }
  if (kind === 'agcal') {
    const f = ui.form, cal = S.ha.calendars.find(c => c.id === arg)
    if (f.cals[arg]) { delete f.cals[arg]; f.order = f.order.filter(x => x !== arg) }
    else if (cal) {
      const used = Object.values(f.cals).map(c => c.color)
      f.cals[arg] = { id: arg, name: cal.name.replace(/\s+kalender$/i, '').slice(0, 30), person: '', type: /magister/i.test(cal.name + arg) ? 'magister' : 'calendar', color: CAL_COLORS.find(c => !used.includes(c)) || CAL_COLORS[0] }
      f.order.push(arg)
    }
    return render()
  }
  if (kind === 'agcol') { const i = arg.lastIndexOf(':'), id = arg.slice(0, i); if (ui.form.cals[id]) ui.form.cals[id].color = arg.slice(i + 1); return render() }
  if (kind === 'saveCals') {
    const f = ui.form, calendars = f.order.filter(id => f.cals[id]).map(id => ({ ...f.cals[id], name: (f.cals[id].name || '').trim() || (S.ha.calendars.find(c => c.id === id)?.name || id).slice(0, 30) }))
    return act('saveCals', async () => { S.settings = await call('PUT', '/api/settings', { calendars }); ui.ag.weeks = {}; ui.ag.errors = {} }, 'Agenda\'s opgeslagen')
  }
  if (kind === 'climate') { ui.lampFrom = arg; ui.climDrag = null; ui.modal = { type: 'climate', id: arg }; render(); (main.querySelector('.cbar:not([aria-disabled])') || main.querySelector('.controls.climate .dismiss'))?.focus({ preventScroll: true }); return }
  if (kind === 'climstep') {
    const [cid, which, dir] = [arg.slice(0, arg.indexOf(':')), ...arg.slice(arg.indexOf(':') + 1).split(':')]
    const c = (S.ha.climates || []).find(x => x.id === cid)
    if (!c || climGone(c) || c.state === 'off') return
    climNudge(c, which, (climVal(c, which) ?? c.min) + Number(dir) * c.step)
    render.html = null; render()
    main.querySelector(`[data-action="${CSS.escape(a)}"]:not([disabled])`)?.focus({ preventScroll: true })
    return
  }
  if (kind === 'climmode') {
    const i = arg.lastIndexOf(':'), cid = arg.slice(0, i), mode = arg.slice(i + 1), c = (S.ha.climates || []).find(x => x.id === cid)
    if (!c || climGone(c) || c.state === mode) return
    return call('POST', '/api/climate', { entity_id: cid, action: 'mode', mode }).catch(e => toast(e.message, 'error'))
  }
  if (kind === 'cover') { ui.lampFrom = arg; ui.coverDrag = null; ui.modal = { type: 'cover', id: arg }; render(); (main.querySelector('.rollbar[data-cover]') || main.querySelector('.coverBtns button:not([disabled])') || main.querySelector('.controls .dismiss'))?.focus({ preventScroll: true }); return }
  if (kind === 'coveract') { const i = arg.lastIndexOf(':'); ui.coverDrag = null; return sendCover(arg.slice(0, i), arg.slice(i + 1)) }
  if (kind === 'lampicon') { ui.lampFrom = arg; ui.modal = { type: 'lampicon', id: arg }; return render() }
  if (kind === 'lampmore') { ui.modal = null; ui.light = arg; return go('light') }
  if (kind === 'mediaact') { const i = arg.lastIndexOf(':'); return sendMedia(arg.slice(0, i), arg.slice(i + 1)) }
  if (kind === 'mediasrc') { const i = arg.indexOf(':', arg.indexOf('.')); return sendMedia(arg.slice(0, i), 'source', arg.slice(i + 1)) }
  if (kind === 'lamptoggle') {
    const l = S.ha.lights.find(x => x.id === arg)
    if (!l || lampGone(l)) return
    return sendLamp(arg, l.state === 'on' ? 0 : l.dim ? ui.lastBri?.[arg] || l.brightness || 100 : 100)
  }
  if (kind === 'lampflip') {
    const l = S.ha.lights.find(x => x.id === arg)
    if (!l) return
    return sendLamp(arg, l.state === 'on' ? 0 : ui.lastBri?.[arg] || l.brightness || 100)
  }
  if (kind === 'savename') {
    const [id, reset] = arg.split(':')
    const input = main.querySelector('#lampName')
    const l = S.ha.lights.find(x => x.id === id) || S.ha.media.find(x => x.id === id) || (S.ha.kitchen || []).find(x => x.id === id)
    let name = reset ? '' : (input?.value || '').replace(/\s+/g, ' ').trim()
    if (l && name === l.haName) name = ''
    const lightNames = { ...(S.settings.lightNames || {}) }
    if (name) lightNames[id] = name; else delete lightNames[id]
    return act(a, async () => { S.settings = await call('PUT', '/api/settings', { lightNames }); rememberBri() })
  }
  if (kind === 'ksize') {
    const i = arg.lastIndexOf(':'), id = arg.slice(0, i), v = arg.slice(i + 1)
    if (!['small', 'large'].includes(v)) return
    return act(a, async () => { S.settings = await call('PUT', '/api/settings', { cardSizes: { ...(S.settings.cardSizes || {}), [id]: v } }) })
  }
  if (kind === 'seticon') {
    const i = arg.indexOf(':'), id = arg.slice(0, i), name = arg.slice(i + 1)
    const lightIcons = { ...(S.settings.lightIcons || {}) }
    if (name) lightIcons[id] = name; else delete lightIcons[id]
    return act(a, async () => { S.settings = await call('PUT', '/api/settings', { lightIcons }); ui.modal = null })
  }
  if (kind === 'room') { ui.room = arg; return go('room') }
  if (kind === 'sceneday') { ui.sceneDay = arg === '1'; return render() }
  if (kind === 'scene') {
    const ids = sceneLamps(sceneKey(ui.room), ui.room).filter(z => z.lamp && z.lamp.state !== 'unavailable').map(z => z.lamp.id)
    return act(a, () => call('POST', '/api/lights', { action: arg, ids }))
  }
  if (kind === 'noop') return
  if (kind === 'lights') return act(a, () => call('POST', '/api/lights', { action: arg }).then(d => d.count === 0 && toast(arg === 'on' ? 'Alle lampen zijn al aan' : 'Alle lampen zijn al uit')))
  if (kind === 'area') return act(a, () => call('POST', '/api/lights', { action: 'off', area: arg }))
  if (kind === 'paint') { const at = arg.lastIndexOf('@'), id = arg.slice(0, at), p = (S.ha.paints || [])[Number(arg.slice(at + 1))]; if (!p) return; return act(a, () => call('POST', '/api/light', { entity_id: id, action: 'paint', code: p.code })) }
  if (kind === 'rgb') { const at = arg.indexOf('@'), id = at >= 0 ? arg.slice(0, at) : ui.light, c = (at >= 0 ? arg.slice(at + 1) : arg).split(',').map(Number); return act(a, () => call('POST', '/api/light', { entity_id: id, action: 'on', rgb: c })) }
  if (kind === 'image') return act(a, () => call('PUT', '/api/settings', { lampImages: { [ui.light]: arg } }))
  if (kind === 'hidearea') {
    const set = new Set(S.settings.hiddenAreas)
    set.has(arg) ? set.delete(arg) : set.add(arg)
    return act(a, () => call('PUT', '/api/settings', { hiddenAreas: [...set] }))
  }
  if (kind === 'hide') {
    const loose = (S.ha.media || []).find(m => m.id === arg && m.areaId === '_none')
    if (loose) {
      const shown = new Set(S.settings.shownMedia || [])
      shown.has(arg) ? shown.delete(arg) : shown.add(arg)
      return act(a, () => call('PUT', '/api/settings', { shownMedia: [...shown] }))
    }
    const hidden = new Set(S.settings.hiddenLights)
    hidden.has(arg) ? hidden.delete(arg) : hidden.add(arg)
    return act(a, () => call('PUT', '/api/settings', { hiddenLights: [...hidden] }))
  }
  // Robot
  if (kind === 'cmd') {
    if (arg === 'stop' && !(ui.modal?.type === 'confirm')) { ui.modal = { type: 'confirm', title: 'Ronde stoppen?', text: 'De robot stopt waar hij is. Daarna kun je hem naar het station sturen.', ok: 'Stoppen', action: 'cmdok:stop' }; return render() }
    return act(a, () => call('POST', '/api/robot/command', { action: arg }))
  }
  if (kind === 'cmdok') { ui.modal = null; return act('cmd:' + arg, () => call('POST', '/api/robot/command', { action: arg })) }
  if (kind === 'modal') { ui.modal = { type: arg }; return render() }
  if (kind === 'housepick') { ui.houseQuery = ''; ui.modal = { type: 'housepick', id: arg }; if (!ui.houseCfg) houseLoad(); return render() }
  if (kind === 'houseset') return houseSet(arg.split(':')[0], arg.split(':')[1] || '')
  if (kind === 'housestyle') return act(a, async () => { const r = await call('POST', '/api/house/style', { style: arg }); if (S.house) S.house.style = r.style })
  if (kind === 'houseroom') return houseToggle(arg)
  if (kind === 'teamfollow') {
    const hid = new Set(S.settings.teamsHidden || [])
    hid.has(arg) ? hid.delete(arg) : hid.add(arg)
    return act('teamfollow', async () => { S.settings = await call('PUT', '/api/settings', { teamsHidden: [...hid] }) })
  }
  if (kind === 'fav') {
    const [what, how] = arg.split(':')
    if (what === 'lights') return act(a, () => call('POST', '/api/group', { action: how }))
    if (what === 'robot') return act(a, () => call('POST', '/api/robot/command', { action: how === 'pause' ? 'pause' : 'start' }))
    return
  }
  if (kind === 'camera') { ui.lampFrom = arg; ui.modal = { type: 'camera', id: arg }; return render() }
  if (kind === 'camretry') { const x = cams.snaps.get(arg); if (x) { x.err = false; x.at = 0 } camFetch(arg); return render() }
  if (kind === 'camlive') { camLiveStop(); return render() }
  if (kind === 'camfull') { const st = main.querySelector('.camStage'); (st?.requestFullscreen || st?.webkitRequestFullscreen)?.call(st); return }
  if (kind === 'camshot') return camShot(arg)
  if (kind === 'bellclose') { bellHide(); return render() }
  if (kind === 'bellopen') { const id = ui.bell?.id; bellHide(); if (id) { ui.lampFrom = null; ui.modal = { type: 'camera', id } } return render() }
  if (kind === 'bellpref') { const [id, k] = [arg.slice(0, arg.lastIndexOf(':')), arg.slice(arg.lastIndexOf(':') + 1)]; const p = bellPrefs(); p[k] = { ...(p[k] || {}), [id]: !p[k]?.[id] }; bellSave(p); return render() }
  if (kind === 'kitchen') { ui.lampFrom = arg; ui.kc = null; ui.modal = { type: 'kitchen', id: arg }; return render() }
  if (kind.startsWith('kc')) {
    const k = (S.ha.kitchen || []).find(x => x.id === ui.modal?.id)
    if (!k) return
    const d = kcDraft(k)
    if (kind === 'kcprog') { if (k.programs.some(p => p.value === arg)) d.program = arg; return render() }
    if (kind === 'kcmin') { d.min = Math.max(0, Math.min(600, d.min + Number(arg))); return render() }
    if (kind === 'kcsec') { d.sec = Math.max(10, Math.min(5940, d.sec + Number(arg))); return render() }
    if (kind === 'kcdur') { d.durMin = Math.max(1, Math.min(600, d.durMin + Number(arg))); return render() }
    if (kind === 'kcask') { d.confirm = 'start'; render(); return main.querySelector('.kConfirm [data-action="kcgo"]')?.focus() }
    if (kind === 'kcdurask') { d.confirm = 'duration'; render(); return main.querySelector('.kConfirm [data-action="kcdurgo"]')?.focus() }
    if (kind === 'kccancel') { d.confirm = null; return render() }
    // Eén opdracht tegelijk; de app wacht op de bevestigde status van het apparaat en herhaalt niets vanzelf.
    const send = (body, okText) => { if (d.pending) return; d.pending = true; render()
      return call('POST', '/api/kitchen', { id: k.id, ...body })
        .then(r => { d.confirm = null; toast(r?.confirmed === false ? 'Opdracht verstuurd · wachten op het apparaat' : okText) })
        .catch(e => toast(e.message || 'Het apparaat weigerde de opdracht', 'error'))
        .finally(() => { d.pending = false; render() }) }
    if (kind === 'kcgo') return send(k.kind === 'dishwasher' ? { action: 'start', program: d.program } : k.kind === 'oven' ? { action: 'start', program: d.program, tempC: d.tempC, ...(d.min ? { seconds: d.min * 60 } : {}) } : { action: 'start', program: d.program, seconds: d.sec }, k.name + ' is gestart')
    if (kind === 'kcdurgo') return send({ action: 'duration', value: d.durMin * 60 }, 'Baktijd loopt')
    if (kind === 'kccmd' && ['pause', 'resume', 'stop'].includes(arg)) return send({ action: arg }, { pause: 'Gepauzeerd', resume: 'Hervat', stop: 'Gestopt' }[arg])
    return
  }
  if (kind === 'cardsize') { const init = kkBeginEdit(sizeDevices(), S.settings.cardSizes || {}); ui.cs = { initial: init, draft: { ...init }, saving: false, error: '', only: arg || '' }; ui.modal = { type: 'cardsize' }; return render() }
  if (kind === 'csset') { const i = arg.lastIndexOf(':'); try { ui.cs.draft = kkChangeSize(ui.cs.draft, arg.slice(0, i), arg.slice(i + 1)) } catch {} return render() }
  if (kind === 'cscancel') { ui.cs = null; ui.modal = null; return render() }
  if (kind === 'cssave') {
    const c = ui.cs, patch = kkChanges(sizeDevices(), c.initial, c.draft)
    if (!Object.keys(patch).length) { ui.cs = null; ui.modal = null; return render() }
    c.saving = true; c.error = ''; render()
    return call('PUT', '/api/settings', { cardSizes: { ...(S.settings.cardSizes || {}), ...patch } })
      .then(st => { S.settings = st; ui.cs = null; ui.modal = null; toast('Kaartgrootte opgeslagen') })
      .catch(e => { c.error = e.message || 'Opslaan lukte niet.' })
      .finally(() => { if (ui.cs) ui.cs.saving = false; render() })
  }
  if (kind === 'favmove') {
    const [k, d] = arg.split(':'), list = [...(S.settings.favorites || [])], i = list.indexOf(k), j = i + Number(d)
    if (i < 0 || j < 0 || j >= list.length) return
    list.splice(j, 0, list.splice(i, 1)[0])
    return act(a, async () => { S.settings = await call('PUT', '/api/settings', { favorites: list }) })
  }
  if (kind === 'favset') {
    const cur = S.settings.favorites || []
    const favorites = cur.includes(arg) ? cur.filter(k => k !== arg) : [...cur, arg]
    return act(a, async () => { S.settings = await call('PUT', '/api/settings', { favorites }) })
  }
  if (kind === 'preset') { const [type, name] = arg.split(':'); return act(a, async () => { await call('POST', '/api/robot/preset', { type, name }); ui.modal = null }) }
  // Stofzuiger: kamer kiezen op de kaart of in de lijst. Eigen actienaam; 'room:' opent de kamertekening van Apparaten.
  if (kind === 'segsel') {
    const sel = selected()
    ui.sel = sel.includes(arg) ? sel.filter(x => x !== arg) : [...sel, arg]
    store.set('segments', ui.sel)
    return render()
  }
  if (kind === 'all') { ui.sel = selected().length ? [] : segments().map(x => x.id); store.set('segments', ui.sel); return render() }
  if (kind === 'runfan') { ui.run.fan = arg; return render() }
  if (kind === 'runwater') { ui.run.water = arg; return render() }
  if (kind === 'runtimes') { ui.run.iterations = Number(arg); return render() }
  if (kind === 'start') return act('start', async () => { await call('POST', '/api/robot/clean', { rooms: selected(), fan: ui.run.fan ?? r.fan ?? undefined, water: ui.run.water ?? r.water ?? undefined, iterations: ui.run.iterations ?? 1 }); ui.run = {}; go('robot') }, 'Opdracht verstuurd')
  if (kind === 'confirm' && arg === 'all') { ui.modal = { type: 'confirm', title: 'Hele woning zuigen?', text: 'De robot zuigt alle kamers op de kaart.', ok: 'Hele woning starten', action: 'whole' }; return render() }
  if (kind === 'whole') { ui.modal = null; return act('whole', async () => { await call('POST', '/api/robot/command', { action: 'start' }); go('robot') }, 'Opdracht verstuurd') }
  if (kind === 'refresh') return act('refresh', () => call('POST', '/api/robot/refresh', {}), 'Bijgewerkt')
  // Timers
  if (kind === 'new' || kind === 'edit') {
    const t = kind === 'new' ? { time: '09:00', days: [0, 1, 2, 3, 4], rooms: selected(), fan: '', water: '', iterations: 1 } : S.timers.find(x => x.id === Number(arg))
    if (!t) return
    ui.draft = JSON.parse(JSON.stringify(t))
    return go('timer')
  }
  if (kind === 'switch') { const t = S.timers.find(x => x.id === Number(arg)); return t && act(a, () => call('POST', '/api/timers', { ...t, enabled: !t.enabled })) }
  if (['day', 'troom'].includes(kind)) {
    const k = kind === 'day' ? 'days' : 'rooms', v = kind === 'day' ? Number(arg) : arg
    ui.draft[k] = ui.draft[k].includes(v) ? ui.draft[k].filter(x => x !== v) : [...ui.draft[k], v]
    return render()
  }
  if (kind === 'tfan') { ui.draft.fan = arg; return render() }
  if (kind === 'tpreset') { ui.draft.days = { work: [0, 1, 2, 3, 4], weekend: [5, 6], all: [0, 1, 2, 3, 4, 5, 6] }[arg]; return render() }
  if (kind === 'ttimes') { ui.draft.iterations = Number(arg); return render() }
  if (kind === 'twater') { ui.draft.water = arg; return render() }
  if (kind === 'save') return act('save', async () => { await call('POST', '/api/timers', { ...ui.draft, enabled: true }); go(ui.back.pop() || 'timers', false) }, 'Timer opgeslagen')
  if (kind === 'delete') {
    if (!ui.draft.confirm) { ui.draft.confirm = true; return render() }
    return act('delete', async () => { await call('DELETE', '/api/timers/' + ui.draft.id); go(ui.back.pop() || 'timers', false) }, 'Timer verwijderd')
  }
  if (kind === 'eperiod') { ui.energy.period = arg; ui.energy.offset = 0; return render() }
  if (kind === 'eprev') { ui.energy.offset--; return render() }
  if (kind === 'enext') { ui.energy.offset = Math.min(0, ui.energy.offset + 1); return render() }
  if (kind === 'period') { ui.month = arg === '28'; return render() }
  // Instellingen
  if (kind === 'rotate') { ui.form.rotation = Number(arg); return render() }
  if (kind === 'saveRooms') {
    const names = Object.fromEntries(segments().map(x => [x.id, (ui.form.names[x.id] || '').trim()]))
    return act('saveRooms', () => call('PUT', '/api/settings', { segmentNames: names, mapRotation: ui.form.rotation }), 'Opgeslagen')
  }
  if (kind === 'saveSensors') return act('saveSensors', () => call('PUT', '/api/settings', { sensors: ui.form.sensors }), 'Startscherm opgeslagen')
}

// Sleepbare lijst (favorieten, menu, rijen bij Muziek, kamers): greep + verborgen ±1-knoppen voor toetsenbord/schermlezer.
// Loslaten roept handle(`${kind}:${key}:${verschuiving}`) aan; elke handler verplaatst (splice), niet wisselen.
function dragRow(kind, key, i, n, label, inner, extra = '') {
  return `<div class="dragRow" data-key="${safe(key)}"><span class="dragGrip" aria-hidden="true">${icon('grip')}</span>${inner}<span class="srMove">${button(kind + ':' + key + ':-1', label + ' hoger', icon('up'), 'sr', i === 0 ? 'disabled' : '')}${button(kind + ':' + key + ':1', label + ' lager', icon('down'), 'sr', i === n - 1 ? 'disabled' : '')}</span>${extra}</div>`
}
const dragList = (kind, rows) => `<div class="dragList" data-drag="${kind}">${rows}</div>`

// ---------- Haptiek ----------
// Lichte tik bij bediening, alleen waar de browser trillen ondersteunt (Android). iOS heeft geen trilfunctie voor
// webapps; de schakelaar-truc werkt sinds iOS 26.5 niet meer en is weggehaald.
const HAPTIC_KINDS = new Set(['nav', 'toggle', 'power', 'lamptoggle', 'lampflip', 'light', 'switch', 'mcpp', 'mediaact', 'mplay', 'mfrom', 'mlist', 'madd', 'mjoin',
  'fav', 'favset', 'coveract', 'climmode', 'climstep', 'scene', 'start', 'cmd', 'cmdok', 'preset', 'areamove', 'navmove', 'navadd', 'navdel', 'navswap', 'navsave', 'navlabels', 'mtab', 'mfav', 'mspk', 'mspkset', 'mrow', 'mrowmove', 'mlpplay', 'mlpnext', 'mlpadd', 'mqedit', 'rgb', 'kcprog', 'csset', 'lfilter', 'eperiod', 'agtoday'])
const haptic = () => { try { navigator.vibrate?.(8) } catch {} }

// Sleepbare lijsten (dragList/dragRow): slepen aan de greep, loslaten = één ±n-actie.
;(function listDrag() {
  let d = null
  main.addEventListener('pointerdown', e => {
    const h = e.target.closest?.('.dragList .dragGrip:not(.off)')
    if (!h) return
    const row = h.closest('.dragRow'), list = row.closest('.dragList')
    const rows = [...list.children].filter(r => r.classList.contains('dragRow'))
    const gap = rows[1] ? rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().bottom : 0
    d = { row, rows, kind: list.dataset.drag, from: rows.indexOf(row), to: rows.indexOf(row), y: e.clientY, h: row.getBoundingClientRect().height + gap }
    ui.dragging = true; row.classList.add('dragging'); h.setPointerCapture?.(e.pointerId); e.preventDefault()
  })
  main.addEventListener('pointermove', e => {
    if (!d) return
    const dy = Math.max(-d.from * d.h - 8, Math.min((d.rows.length - 1 - d.from) * d.h + 8, e.clientY - d.y))
    d.row.style.transform = `translateY(${dy}px)`
    const to = Math.max(0, Math.min(d.rows.length - 1, d.from + Math.round(dy / d.h)))
    if (to !== d.to) {
      d.to = to
      d.rows.forEach((r, i) => { if (r === d.row) return; const shift = d.from < to ? (i > d.from && i <= to ? -d.h : 0) : (i < d.from && i >= to ? d.h : 0); r.style.transform = shift ? `translateY(${shift}px)` : '' })
    }
  })
  const end = () => {
    if (!d) return
    const { row, rows, kind, from, to } = d; d = null
    ui.dragging = false; row.classList.remove('dragging')
    rows.forEach(r => { r.style.transform = '' })
    if (from !== to && kind) handle(kind + ':' + row.dataset.key + ':' + (to - from))
    else requestRender()
  }
  main.addEventListener('pointerup', end); main.addEventListener('pointercancel', end)
})()

// Omlaag vegen sluit het weervenster en de keuzevensters (alleen als de inhoud bovenaan staat).
;(function swipeClose() {
  let st = null
  main.addEventListener('touchstart', e => {
    const sh = e.target.closest?.('.wxSheet, .shade > aside, .controls, .mp')
    if (!sh || e.touches.length !== 1 || e.target.closest('input, select, .plunger, .rollbar, .cbar, .scrolltags, [data-fav-dim], .mpVol, .mpSeek, .mpSlider, .dragGrip')) return
    st = { sh, y: e.touches[0].clientY, x: e.touches[0].clientX, t: Date.now(), dy: 0, on: false }
  }, { passive: true })
  main.addEventListener('touchmove', e => {
    if (!st) return
    const dy = e.touches[0].clientY - st.y, dx = e.touches[0].clientX - st.x
    if (!st.on) {
      if (Math.abs(dx) > Math.abs(dy) || dy < 8 || st.sh.scrollTop > 0) { if (Math.abs(dy) > 8 || Math.abs(dx) > 8) st = null; return }
      st.on = true; ui.dragging = true; st.sh.style.transition = 'none'; st.sh.style.animation = 'none'
    }
    e.preventDefault()
    st.dy = Math.max(0, dy); st.sh.style.transform = `translateY(${st.dy}px)`
  }, { passive: false })
  const end = () => {
    if (!st) return
    const { sh, dy, t, on } = st; st = null
    if (!on) return
    ui.dragging = false
    const fast = dy / Math.max(1, Date.now() - t) > 0.6
    sh.style.transition = 'transform .22s ease-out'
    if (dy > 110 || (fast && dy > 40)) { sh.style.transform = 'translateY(100%)'; setTimeout(() => handle('close'), 180) }
    else { sh.style.transform = ''; setTimeout(() => { sh.style.transition = '' }, 240) }
  }
  main.addEventListener('touchend', end); main.addEventListener('touchcancel', end)
})()

// Lang drukken (± ½ s) op een afspeelknop opent het keuzemenu; de klik daarna wordt genegeerd.
;(function longPress() {
  let t = null, start = null, fired = 0
  const cancel = () => { clearTimeout(t); t = null }
  main.addEventListener('pointerdown', e => {
    const el = e.target.closest?.('[data-action^="mplay:"], [data-action^="mopen:"]')
    if (!el || el.disabled || (e.pointerType === 'mouse' && e.button !== 0)) return
    start = [e.clientX, e.clientY]
    cancel()
    t = setTimeout(() => { t = null; fired = Date.now(); ui.modal = { type: 'mitem', uri: el.dataset.action.replace(/^m(play|open):/, '') }; haptic(); render() }, 480)
  })
  main.addEventListener('pointermove', e => { if (t && start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 10) cancel() })
  for (const ev of ['pointerup', 'pointercancel', 'scroll']) main.addEventListener(ev, cancel, true)
  main.addEventListener('contextmenu', e => {
    const el = e.target.closest?.('[data-action^="mplay:"], [data-action^="mopen:"]')
    if (!el) return
    e.preventDefault(); cancel()
    if (Date.now() - fired > 800) { fired = Date.now(); ui.modal = { type: 'mitem', uri: el.dataset.action.replace(/^m(play|open):/, '') }; render() }
  })
  main.addEventListener('click', e => { if (Date.now() - fired < 800 && e.target.closest?.('[data-action^="mplay:"], [data-action^="mopen:"]')) { e.stopImmediatePropagation(); e.preventDefault() } }, true)
})()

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
})
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.modal) closeModal() })
// Sluiten herstelt de focus op de tegel waar de bediening vandaan kwam (filter en scroll blijven staan).
function closeModal() {
  const from = ['lamp', 'lampicon', 'cover', 'climate', 'kitchen', 'camera'].includes(ui.modal?.type) ? ui.lampFrom : null
  // Klimaat: een nog wachtende ±-wijziging wordt bij sluiten alsnog verstuurd (bewuste keuze), slepen is dan al afgerond.
  if (ui.modal?.type === 'climate' && ui.climTimer && ui.climDrag) { const c = (S.ha.climates || []).find(x => x.id === ui.climDrag.id); climSend(c, ui.climDrag) }
  clearTimeout(ui.climTimer); ui.climTimer = null; if (!ui.climDrag?.sent) ui.climDrag = null
  // Sluiten stuurt nooit een rolluikopdracht: een wachtende toetsenbordwaarde vervalt.
  clearTimeout(ui.coverTimer); ui.coverTimer = null; ui.coverDrag = null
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
  const cs = e.target.closest?.('select[data-camcfg]')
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
  const sel = e.target.closest?.('select[data-wastehour]')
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
