'use strict'
// Sage Home – Thuis: menubalk, weer, favorieten. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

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
    : page === 'lights' || page === 'room' || page === 'light' ? (ui.devCat === 'climate' && dock.includes('climate') ? 'climate' : 'devices')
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
const FAVS = { music: 'Muziek', lights: 'Verlichting', robot: 'Robot', agenda: 'Agenda (Vandaag)', match: 'Wedstrijd', printer: '3D-printer' }
// Zonder Valetudo (geen VALETUDO_URL) bestaat de stofzuiger nergens in de app: geen favoriet, menu of pagina's.
const hasRobot = () => !!S?.robot?.configured
const favAvail = k => !!FAVS[k] && (k !== 'robot' || hasRobot()) && (k !== 'match' || (!!S?.ha?.teams?.length && !isTablet())) && (k !== 'printer' || !!S?.ha?.printers?.length)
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
  // 3D-printer: handmatig vastgezet (één plek, alle printers) of automatisch bij een actieve/net voltooide print, nooit dubbel.
  if (!list.includes('printer') && printerFavs(false)) list.push('printer-auto')
  return `<div class="favHead"><h3>Favorieten</h3>${button('modal:favs', 'Favorieten aanpassen', '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>', 'favAdd')}</div>` +
    (list.length ? `<div class="favs">${list.map(k => k === 'agenda' ? agRow() : k === 'music' ? musicCard() : k === 'match' ? matchCard() : k === 'printer' ? printerFavs(true) : k === 'printer-auto' ? printerFavs(false) : favCard(k)).join('')}</div>` : `<p class="notice">Nog geen favorieten. Voeg ze toe met de plusknop.</p>`)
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
// Woning buiten beeld (Energie scrolt het paneel over de scène heen): animatie pauzeren.
const heroIO = typeof IntersectionObserver === 'function' ? new IntersectionObserver(es => {
  const el = es[es.length - 1], sc = el.target.closest('.scroll')
  const off = !el.isIntersecting || (getComputedStyle(el.target).position === 'sticky' && !!sc && sc.scrollTop >= el.target.offsetHeight - 2)
  if (off !== !!ui.heroOff) { ui.heroOff = off; syncWeather() }
}, { threshold: 0.02 }) : null
// De woning is 'sticky': het paneel schuift eroverheen. Volledig bedekt telt als buiten beeld.
main.addEventListener('scroll', e => {
  const sc = e.target, land = watchHero.el
  if (!land || !sc.classList?.contains('scroll') || !sc.contains(land) || getComputedStyle(land).position !== 'sticky') return
  const off = sc.scrollTop >= land.offsetHeight - 2
  if (off !== !!ui.heroOff) { ui.heroOff = off; syncWeather() }
}, { capture: true, passive: true })
function watchHero() {
  const land = main.querySelector('[data-wxland]')
  if (!heroIO || land === watchHero.el) return
  heroIO.disconnect(); watchHero.el = land; ui.heroOff = false
  if (land) heroIO.observe(land)
}
function syncWeather() {
  watchHero()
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
  const want = { ...ui.wxScene, paused: document.hidden || !!ui.heroOff }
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
