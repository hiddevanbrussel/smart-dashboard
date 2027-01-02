'use strict'
// Sage Home – Basis: helpers, kamers, labels, serververbinding. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Basis ----------
const main = document.querySelector('main')
let S = null // momentopname van de server
let skew = 0 // verschil tussen serverklok en browserklok
const ui = { page: 'home', back: [], energy: { period: 'day', offset: 0, data: null, key: '', error: '' }, modal: null, toast: null, sel: null, map: null, mapLoading: '', run: {}, month: false, sky: null, draft: null, light: '', form: null, entities: null, busy: '', offline: false, dragging: false, dirty: false, login: false, loginError: '', devRoom: '', devCat: '', devMenu: false, devPrefs: null, devDraft: null, lightEdit: false, lampDrag: null, lastBri: {} }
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
  printerTick()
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

// Rollen: een gebruiker (APP_PASSWORD) ziet geen beheer. De server weigert beheer sowieso (403); dit verbergt alleen de ingangen.
const isAdmin = () => S?.role !== 'user'
const ADMIN_KINDS = new Set(['zbadd', 'zbedit', 'zbsetup', 'zbresume', 'zbstart', 'zbagain', 'zbreconnect', 'mrow', 'mrowmove', 'mspk', 'musicentry', 'navlabels',
  'printerset', 'prsize', 'prauto', 'prsave', 'prquick', 'prask', 'prgo', 'predit', 'prsuggest', 'prdauto', 'prdcancel', 'prdelete', 'prdsave',
  'devlampset', 'areamove', 'lightedit', 'lampicon', 'savename', 'ksize', 'seticon', 'image', 'hidearea', 'hide', 'housepick', 'houseset', 'housestyle',
  'teamfollow', 'favmove', 'favset', 'cardsize', 'csset', 'cssave', 'saveRooms', 'saveSensors', 'rotate', 'saveCals', 'agcal', 'agcol'])
const ADMIN_PAGES = new Set(['energyset', 'rooms', 'sensors', 'printers', 'houseset', 'lampset', 'agendaset', 'teamset', 'musicset'])
document.head.append(Object.assign(document.createElement('style'), { textContent: 'body.roleUser :is(' + [...ADMIN_KINDS].map(k => `[data-action="${k}"],[data-action^="${k}:"]`).concat([...ADMIN_PAGES].map(p => `[data-action="go:${p}"]`)).join(',') + '){display:none!important}' }))
