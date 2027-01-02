'use strict'
// Sage Home – Woning Pro (HOME_VARIANT=pro). Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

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
  const w = ui.wxScene || {}, paused = document.hidden || !!ui.heroOff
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
