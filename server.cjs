'use strict'
// Sage Home server: levert de app, houdt de verbindingen met Home Assistant en
// Valetudo vast en bewaart planning en historie in DATA_DIR.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { Store, cleanSettings, cleanTimer } = require('./lib/store.cjs')
const { HomeAssistant } = require('./lib/ha.cjs')
const { Robot, httpError } = require('./lib/robot.cjs')
const { Scheduler } = require('./lib/scheduler.cjs')
const { Energy } = require('./lib/energy.cjs')
const { Agenda } = require('./lib/agenda.cjs')
const { Music } = require('./lib/music.cjs')
const { MaDirect } = require('./lib/ma.cjs')
const { Kitchen } = require('./lib/kitchen.cjs')
const house = require('./lib/house.cjs')
const { Printers, validate: validatePrinters } = require('./lib/printers.cjs')

const env = process.env
const port = Number(env.PORT || 8098)
const appOrigin = env.APP_ORIGIN ? new URL(env.APP_ORIGIN) : null
const password = env.APP_PASSWORD || ''
// Rollen: ADMIN_PASSWORD geeft beheer. Zonder ADMIN_PASSWORD is iedereen die (eventueel) inlogt beheerder, zoals voorheen.
const adminPassword = env.ADMIN_PASSWORD || ''
const needLogin = !!(password || adminPassword)
if (password && adminPassword && password === adminPassword) console.warn('APP_PASSWORD en ADMIN_PASSWORD zijn gelijk: iedereen die inlogt is beheerder')
const store = new Store(env.DATA_DIR || path.join(__dirname, 'data'))
const ha = new HomeAssistant({ url: env.HA_URL, token: env.HA_TOKEN })
const printers = new Printers(ha, store)
const robot = new Robot({ url: env.VALETUDO_URL, user: env.VALETUDO_USER, password: env.VALETUDO_PASSWORD, store })
const energy = new Energy(ha, store)
const { Zigbee } = require('./lib/zigbee.cjs')
const zigbee = new Zigbee({ ha, store, dataDir: env.DATA_DIR || path.join(__dirname, 'data'), onChange: () => changed() })
zigbee.start()
const zigStarts = new Map()
const agenda = new Agenda(ha, () => store.data.settings)
const kitchen = new Kitchen(ha)
const music = new Music(ha, () => store.data.settings, console, new MaDirect({ url: env.MA_URL, token: env.MA_TOKEN }))
const scheduler = new Scheduler({ store, robot, onChange: () => changed() })

// Statische bestanden: alleen wat bij het opstarten in public/ staat.
const root = path.join(__dirname, 'public')
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', mjs: 'text/javascript; charset=utf-8', webp: 'image/webp', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json' }
const files = new Map()
const cameraLive = new Set() // lopende camerastreams (AbortControllers)
;(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, f.name)
    if (f.isDirectory()) walk(full)
    else if (types[f.name.split('.').pop()]) files.set('/' + path.relative(root, full).split(path.sep).join('/'), full)
  }
})(root)
// Woning Pro: bestanden staan buiten public/ en worden alleen geserveerd als HOME_VARIANT=pro (runtime, per verzoek).
const proRoot = path.join(__dirname, 'pro', 'woning')
const proFiles = new Map()
try { for (const f of fs.readdirSync(proRoot)) if (/^(house\.mjs|bridge\.mjs|house\.css|night\.webp)$/.test(f)) proFiles.set('/assets/woning-pro/' + f, path.join(proRoot, f)) } catch {}

// Optionele aanmelding met APP_PASSWORD.
store.data.logins ||= []
store.data.navs ||= {}
// Menu per gebruiker: per aanmelding (zonder wachtwoord één gedeelde indeling). Thuis en Meer staan vast.
const NAV_OPTIONS = ['devices', 'music', 'energy', 'vacuum', 'calendar', 'climate']
const NAV_DEFAULT = ['devices', 'music', 'energy']
const navKey = req => needLogin ? hash(cookies(req).sage || '') : 'default'
const navValid = v => Array.isArray(v) && v.length <= 3 && new Set(v).size === v.length && v.every(x => NAV_OPTIONS.includes(x))
const hash = v => crypto.createHash('sha256').update(v).digest('hex')
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p.length === 2))
}
function loginOf(req) {
  const token = cookies(req).sage
  return token ? store.data.logins.find(l => l.hash === hash(token)) || null : null
}
function loggedIn(req) {
  return !needLogin || !!loginOf(req)
}
// 'admin' of 'user'. Oude aanmeldingen zonder rol tellen als gebruiker zodra ADMIN_PASSWORD bestaat.
function roleOf(req) {
  if (!adminPassword || (password && password === adminPassword)) return 'admin'
  return loginOf(req)?.role === 'admin' ? 'admin' : 'user'
}
// Beheer: Zigbee, instellingen (ook indeling, favorieten en kamers) en printeropdrachten.
function adminRoute(method, p) {
  if (p.startsWith('/api/zigbee/')) return true
  if (method === 'GET') return ['/api/house/settings', '/api/ha/entities', '/api/printers', '/api/printers/suggest'].includes(p)
  return ['PUT /api/settings', 'PUT /api/printers', 'POST /api/printer/command', 'POST /api/house/configure', 'POST /api/house/style'].includes(method + ' ' + p)
}
let failures = 0

// Momentopname voor de browser.
function snapshot(role = 'admin') {
  const s = store.data.settings
  // Verwachting op de achtergrond ophalen zodra er een weer-entiteit is.
  if (ha.connected && s.sensors.weather?.startsWith('weather.') && !forecastCache.busy && (forecastCache.id !== s.sensors.weather || Date.now() - forecastCache.at > 600000)) weather(s.sensors.weather).catch(() => {})
  const limit = Date.now() - 35 * 864e5
  return {
    now: Date.now(),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    login: needLogin,
    role,
    ha: {
      configured: ha.configured, connected: ha.connected, error: ha.error,
      location: ha.config.location_name || '', sun: ha.sun(),
      lights: ha.lights(s.hiddenLights, s.hiddenAreas), media: ha.media(s.hiddenLights, s.hiddenAreas, s.shownMedia), covers: ha.covers(s.hiddenLights, s.hiddenAreas), climates: ha.climates(s.hiddenLights, s.hiddenAreas), kitchen: kitchen.list().map(k => ({ ...k, lampHidden: s.hiddenLights.includes(k.id), hidden: s.hiddenLights.includes(k.id) || s.hiddenAreas.includes(k.areaId) })), waste: ha.waste(), vacuums: ha.vacuums(s.hiddenLights, s.hiddenAreas), paints: ha.paints(), teams: ha.teams(), cameras: ha.cameras(s.hiddenLights, s.hiddenAreas, s.cameras || {}).map(c => printerCams().has(c.id) ? { ...c, printer: true } : c), printers: printers.snapshot(), areaList: [...ha.areas].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'nl')), zone: ha.config.time_zone || 'Europe/Amsterdam',
      calendars: [...ha.states.values()].filter(x => x.entity_id.startsWith('calendar.')).map(x => ({ id: x.entity_id, name: x.attributes?.friendly_name || x.entity_id })).sort((a, b) => a.name.localeCompare(b.name, 'nl')), agendaRev: agenda.rev,
      sensors: Object.fromEntries(Object.entries(s.sensors).map(([k, id]) => [k, ha.sensor(id)])),
      soon: forecastCache.id === s.sensors.weather && forecastCache.data ? forecastCache.data.hourly.slice(0, 12).map(f => ({ at: f.at, condition: f.condition, chance: f.chance })) : []
    },
    robot: robot.snapshot(),
    settings: s,
    timers: store.data.timers,
    runs: store.data.runs.filter((r, i) => r.at > limit || i < 50),
    events: store.data.events.slice(0, 60),
    read: store.data.read || 0,
    // Alleen proHouse gaat naar de client; koppelingen en status alleen als de variant actief is.
    features: { ...house.homeFeatures(), zigbee: zigbee.enabled },
    zigbee: role === 'admin' ? zigbee.snapshot() : zigbee.publicSnapshot(),
    ...(house.homeFeatures().proHouse ? { house: houseSnap() } : {})
  }
}
const DEV_KEYS = ['climate', 'lights', 'security', 'media', 'covers', 'cameras', 'appliances', 'vacuum', 'switches']
function devPrefsValid(p) {
  const ok = a => Array.isArray(a) ? a.filter(k => DEV_KEYS.includes(k)) : []
  return { order: [...new Set([...ok(p?.order), ...DEV_KEYS])], hidden: [...new Set(ok(p?.hidden))] }
}
// Camera's die bij een 3D-printer horen: niet als losse camerakaart (wel bereikbaar voor de printerdetail).
function printerCams() { return new Set(printers.list.map(p => p.camera).filter(Boolean)) }
function houseData() { return (store.data.house ||= { style: 'pro', mapping: {} }) }
function houseSnap() {
  const h = houseData()
  return { style: h.style, mapping: { ...h.mapping }, states: house.houseStates(ha.states, h.mapping) }
}
function houseService() {
  return house.createHouseService({
    load: () => ({ ...houseData().mapping }),
    save: map => { houseData().mapping = map; store.save(); changed(); return { ...map } },
    allowedLights: () => ha.connected ? house.allowedFromStates(ha.states, ha.hiddenEntities) : [],
    allowedTVs: () => ha.connected ? house.allowedTVsFromStates(ha.states, ha.hiddenEntities) : [],
    read: id => ha.states.get(id) || null,
    call: (domain, service, data) => {
      if (!ha.connected) throw httpError(503, 'Home Assistant is niet verbonden')
      // Nooit eindeloos wachten op Home Assistant.
      return Promise.race([ha.call(service, data.entity_id, {}, domain), new Promise((_, no) => setTimeout(() => no(httpError(504, 'Home Assistant reageert niet')), 8000))])
    }
  })
}

// Weersverwachting: 10 minuten bewaren; de korte melding op Thuis komt mee in de momentopname.
const forecastCache = { id: '', at: 0, data: null, busy: null }
async function weather(id) {
  if (forecastCache.id === id && forecastCache.data && Date.now() - forecastCache.at < 600000) return forecastCache.data
  if (forecastCache.busy) return forecastCache.busy
  forecastCache.busy = (async () => {
    const [hourly, daily] = await Promise.all([ha.forecast(id, 'hourly').catch(() => []), ha.forecast(id, 'daily').catch(() => [])])
    const pick = f => ({ at: Date.parse(f.datetime), condition: f.condition || '', temp: f.temperature ?? null, low: f.templow ?? null, precip: f.precipitation ?? null, chance: f.precipitation_probability ?? null, wind: f.wind_speed ?? null })
    const data = { hourly: hourly.map(pick).filter(f => f.at > Date.now() - 36e5).slice(0, 24), daily: daily.map(pick).slice(0, 10) }
    Object.assign(forecastCache, { id, at: Date.now(), data })
    changed()
    return data
  })().finally(() => { forecastCache.busy = null })
  return forecastCache.busy
}
setInterval(() => { const id = store.data.settings.sensors.weather; if (ha.connected && id?.startsWith('weather.')) weather(id).catch(() => {}) }, 600000)

// Live updates via Server-Sent Events.
const clients = new Set()
let pushTimer = null
// Alleen versturen als er voor de app echt iets veranderd is (Home Assistant meldt ook alle andere entiteiten).
let lastSent = ''
function changed() {
  if (pushTimer) return
  pushTimer = setTimeout(() => {
    pushTimer = null
    if (!clients.size) return
    const snaps = {}, msg = r => snaps[r] ||= 'data: ' + JSON.stringify(snapshot(r)) + '\n\n'
    const { now, ...rest } = snapshot('admin')
    const key = JSON.stringify(rest)
    if (key === lastSent) return
    lastSent = key
    for (const res of clients) res.write(msg(res.sageRole || 'admin'))
  }, 600)
}
ha.on('change', changed)
robot.on('change', changed)
setInterval(() => { for (const res of clients) res.write(': ping\n\n') }, 25000)

async function readJson(req) {
  let s = ''
  for await (const part of req) { s += part; if (s.length > 20000) throw httpError(413, 'Verzoek te groot') }
  try { return s ? JSON.parse(s) : {} } catch { throw httpError(400, 'Ongeldige JSON') }
}

function send(res, code, body, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...headers })
  res.end(body === undefined ? '' : JSON.stringify(body))
}

async function api(req, res, url) {
  const route = req.method + ' ' + url.pathname
  if (route === 'POST /api/login') {
    if (!needLogin) return send(res, 200, { ok: true })
    const body = await readJson(req)
    const same = (a, b) => !!b && typeof a === 'string' && crypto.timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)))
    const isAdmin = same(body.password, adminPassword), isUser = same(body.password, password)
    if (!isAdmin && !isUser) {
      failures++
      await new Promise(r => setTimeout(r, Math.min(failures, 10) * 500))
      return send(res, 401, { error: 'Onjuist wachtwoord' })
    }
    failures = 0
    const token = crypto.randomBytes(32).toString('hex')
    store.data.logins = [{ hash: hash(token), at: Date.now(), role: isAdmin ? 'admin' : 'user' }, ...store.data.logins].slice(0, 30)
    store.save()
    const secure = (appOrigin?.protocol === 'https:' || req.headers['x-forwarded-proto'] === 'https') ? '; Secure' : ''
    return send(res, 200, { ok: true }, { 'Set-Cookie': `sage=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000${secure}` })
  }
  if (!loggedIn(req)) return send(res, 401, { error: 'Aanmelden vereist', login: true })
  const role = roleOf(req)
  if (role !== 'admin' && adminRoute(req.method, url.pathname)) return send(res, 403, { error: 'Alleen een beheerder kan dit' })
  if (route === 'POST /api/logout') {
    const token = cookies(req).sage
    store.data.logins = store.data.logins.filter(l => l.hash !== hash(token || ''))
    delete store.data.navs[hash(token || '')]
    store.save()
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'sage=; Path=/; Max-Age=0' })
  }
  if (route === 'GET /api/state') return send(res, 200, snapshot(role))
  if (route === 'GET /api/stream') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
    res.sageRole = role
    res.write('retry: 3000\ndata: ' + JSON.stringify(snapshot(role)) + '\n\n')
    clients.add(res)
    req.on('close', () => clients.delete(res))
    return
  }
  if (route === 'GET /api/house/settings') {
    const out = await houseService().settings()
    const names = out.choices.map(id => { const x = ha.states.get(id); return { id, name: x?.attributes?.friendly_name || id, area: ha.areaName(id) || '', state: x?.state || 'missing' } })
    const tvs = out.tvChoices.map(id => { const x = ha.states.get(id); return { id, name: x?.attributes?.friendly_name || id, area: ha.areaName(id) || '', state: x?.state || 'missing' } })
    return send(res, 200, { mapping: out.mapping, choices: names, tvChoices: tvs, style: houseData().style })
  }
  if (route === 'GET /api/ha/entities') return send(res, 200, ha.pickable())
  // 3D-printers: instellingen (velden, statustabel, camera, knoppen), voorstel uit apparaatmetadata, opdrachten.
  if (route === 'GET /api/printers') return send(res, 200, { printers: printers.list, entities: ha.printerPickable() })
  if (route === 'GET /api/printers/suggest') {
    const id = url.searchParams.get('e') || ''
    if (!/^(sensor|select|text)\.[a-z0-9_]{1,120}$/.test(id) || !ha.states.has(id)) throw httpError(400, 'Kies eerst een statussensor')
    return send(res, 200, printers.suggest(id))
  }
  if (route === 'GET /api/agenda') {
    if (!ha.connected) throw httpError(503, 'Home Assistant is niet verbonden')
    try { return send(res, 200, await agenda.week(url.searchParams.get('from') || '')) } catch (e) { throw e.status ? httpError(e.status, e.message) : e }
  }
  // Apparaten-filters: welke categorieën en in welke volgorde, per aanmelding (zoals de menubalk).
  if (route === 'GET /api/devfilters') return send(res, 200, { prefs: devPrefsValid((store.data.devFilters ||= {})[navKey(req)]) })
  if (route === 'GET /api/nav') {
    const saved = store.data.navs[navKey(req)]
    return send(res, 200, { items: navValid(saved) ? saved : NAV_DEFAULT, saved: navValid(saved), options: NAV_OPTIONS })
  }
  if (route === 'GET /api/music') return send(res, 200, await music.status())
  if (route.startsWith('GET /api/music/')) {
    if (!ha.connected && url.pathname !== '/api/music/img') throw httpError(503, 'Home Assistant is niet verbonden')
    try {
      if (url.pathname === '/api/music/img') {
        const img = await music.image(url.searchParams.get('h'))
        if (!img) return send(res, 404, { error: 'Geen afbeelding' })
        res.writeHead(200, { 'Content-Type': img.type, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" })
        return res.end(img.buf)
      }
      if (url.pathname === '/api/music/library') return send(res, 200, await music.library({ type: url.searchParams.get('type') || 'track', favorite: url.searchParams.get('favorite') === '1', order: url.searchParams.get('order') || '', offset: Number(url.searchParams.get('offset') || 0) }))
      if (url.pathname === '/api/music/search') return send(res, 200, await music.search(url.searchParams.get('q')))
      if (url.pathname === '/api/music/queue') return send(res, 200, await music.queue(url.searchParams.get('player')))
      if (url.pathname === '/api/music/players') return send(res, 200, await music.players())
      if (url.pathname === '/api/music/items') return send(res, 200, await music.tracks(url.searchParams.get('uri'), url.searchParams.get('player')))
      if (url.pathname === '/api/music/recent') return send(res, 200, await music.recent())
      if (url.pathname === '/api/music/rows') return send(res, 200, await music.rows())
      if (url.pathname === '/api/music/row') return send(res, 200, await music.row(url.searchParams.get('key')))
    } catch (e) { throw e.status ? httpError(e.status, e.message) : httpError(502, 'Music Assistant gaf geen antwoord') }
  }
  // Zigbee2MQTT (standaard uit). Elke route: ingelogd (hierboven), eigen sessie, CSRF-header bij wijzigingen.
  let zm
  if (route === 'GET /api/zigbee/pending') return send(res, 200, { pending: zigbee.pendingList() })
  if (req.method === 'GET' && (zm = url.pathname.match(/^\/api\/zigbee\/sessions\/([0-9a-f]{24})$/))) return send(res, 200, zigbee.get(navKey(req), zm[1]))
  if (route === 'GET /api/energy') return send(res, 200, await energy.report(url.searchParams.get('period') || 'day', url.searchParams.get('offset') || 0))
  // Camera's: beelden alleen via deze server (geautoriseerd), nooit een openbare camera-URL of token naar de browser.
  if (route === 'GET /api/camera/snap' || route === 'GET /api/camera/live') {
    const id = url.searchParams.get('e') || '', s = store.data.settings
    const cam = /^camera\.[a-z0-9_]{1,100}$/.test(id) && ha.cameras(s.hiddenLights, s.hiddenAreas, s.cameras || {}).find(c => c.id === id && !c.hidden)
    if (!cam) throw httpError(404, 'Camera niet gevonden')
    if (!ha.connected) throw httpError(503, 'Home Assistant is niet verbonden')
    const head = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" }
    if (route === 'GET /api/camera/snap') {
      const img = await ha.cameraImage(id).catch(() => null)
      if (!img) return send(res, 502, { error: 'Geen beeld' })
      res.writeHead(200, { ...head, 'Content-Type': img.type, 'X-Image-At': String(Date.now()) })
      return res.end(img.buf)
    }
    if (!cam.stream) throw httpError(409, 'Deze camera heeft geen stream')
    if (cameraLive.size >= 4) throw httpError(429, 'Te veel camerabeelden tegelijk')
    const ctl = new AbortController(), stop = () => { ctl.abort(); cameraLive.delete(ctl) }
    cameraLive.add(ctl)
    req.on('close', stop)
    const timer = setTimeout(stop, 10 * 60e3) // nooit eindeloos doorlopen
    try {
      const up = await ha.cameraStream(id, ctl.signal)
      const type = up?.headers.get('content-type') || ''
      if (!up || !up.ok || !/^multipart\/x-mixed-replace/i.test(type)) { stop(); clearTimeout(timer); return send(res, 502, { error: 'Geen stream' }) }
      res.writeHead(200, { ...head, 'Content-Type': type })
      for await (const chunk of up.body) { if (ctl.signal.aborted) break; if (!res.write(chunk)) await new Promise(r => res.once('drain', r)) }
    } catch {} finally { clearTimeout(timer); stop(); if (!res.headersSent) send(res, 502, { error: 'Geen stream' }); else res.end() }
    return
  }
  if (route === 'GET /api/media/art') {
    const id = url.searchParams.get('e') || ''
    if (!/^media_player\.[a-z0-9_]+$/.test(id)) throw httpError(400, 'Ongeldige speler')
    const img = await ha.mediaArt(id).catch(() => null)
    if (!img) return send(res, 404, { error: 'Geen hoes' })
    res.writeHead(200, { 'Content-Type': img.type, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" })
    return res.end(img.buf)
  }
  if (route === 'GET /api/weather') {
    const id = store.data.settings.sensors.weather
    if (!id || !id.startsWith('weather.')) throw httpError(404, 'Kies eerst een weer-entiteit bij Meer → Startscherm')
    if (!ha.connected) throw httpError(503, 'Home Assistant is niet verbonden')
    return send(res, 200, await weather(id))
  }
  if (route === 'GET /api/map') {
    if (!robot.map) return send(res, 404, { error: robot.mapError || 'Nog geen kaart' })
    return send(res, 200, { version: robot.mapVersion, ...robot.map })
  }

  const body = await readJson(req)
  if (route === 'POST /api/zigbee/sessions') {
    const k = navKey(req), last = zigStarts.get(k) || 0
    if (Date.now() - last < 3000) throw httpError(429, 'Even wachten')
    zigStarts.set(k, Date.now())
    return send(res, 201, zigbee.startSession(k))
  }
  if (route === 'POST /api/zigbee/reconnect') return send(res, 200, zigbee.reconnect())
  if (req.method === 'POST' && (zm = url.pathname.match(/^\/api\/zigbee\/sessions\/([0-9a-f]{24})\/(stop|save|recheck)$/))) {
    if (zm[2] === 'stop') return send(res, 200, zigbee.stopSession(navKey(req), zm[1]))
    if (zm[2] === 'recheck') return send(res, 200, zigbee.recheck(navKey(req), zm[1], String(body.candidate || ''), typeof body.haDevice === 'string' ? body.haDevice : ''))
    return send(res, 200, zigbee.save(navKey(req), zm[1], body))
  }
  if (req.method === 'POST' && (zm = url.pathname.match(/^\/api\/zigbee\/pending\/([0-9a-f]{12})\/(check|save)$/))) {
    if (!zigbee.enabled) throw httpError(404, 'Niet beschikbaar')
    if (zm[2] === 'check') return send(res, 200, await zigbee.resume(zm[1]))
    return send(res, 200, zigbee.save(navKey(req), null, body, zm[1]))
  }
  if (req.method === 'PUT' && (zm = url.pathname.match(/^\/api\/zigbee\/devices\/([0-9a-f]{12})$/))) {
    if (!zigbee.enabled) throw httpError(404, 'Niet beschikbaar')
    return send(res, 200, zigbee.update(zm[1], body))
  }
  if (route === 'PUT /api/devfilters') {
    const p = body.prefs
    if (!p || typeof p !== 'object' || !Array.isArray(p.order) || !Array.isArray(p.hidden) || [...p.order, ...p.hidden].some(k => !DEV_KEYS.includes(k))) throw httpError(400, 'Ongeldige categorieën')
    const prefs = devPrefsValid(p)
    ;(store.data.devFilters ||= {})[navKey(req)] = prefs
    if (needLogin) for (const k of Object.keys(store.data.devFilters)) if (!store.data.logins.some(l => l.hash === k)) delete store.data.devFilters[k]
    store.save()
    return send(res, 200, { prefs })
  }
  if (route === 'PUT /api/nav') {
    if (!navValid(body.items)) throw httpError(400, 'Kies maximaal drie verschillende knoppen')
    store.data.navs[navKey(req)] = [...body.items]
    // Alleen indelingen van bestaande aanmeldingen bewaren.
    if (needLogin) for (const k of Object.keys(store.data.navs)) if (!store.data.logins.some(l => l.hash === k)) delete store.data.navs[k]
    store.save()
    return send(res, 200, { items: body.items, saved: true, options: NAV_OPTIONS })
  }
  if (route === 'POST /api/music') {
    if (!ha.connected) throw httpError(503, 'Home Assistant is niet verbonden')
    try {
      if (body.action === 'play') await music.play(body.player, body.uri, body.enqueue || 'play', body.start ?? null, body.shuffle ?? null)
      else if (body.action === 'join') await music.join(body.player, body.members)
      else if (body.action === 'unjoin') await music.unjoin(body.player)
      else if (body.action === 'fav') await music.favorite(body.uri, body.on === true)
      else if (body.action === 'queue') await music.queueEdit(body.player, body.edit, body.item)
      else throw httpError(400, 'Onbekende actie')
    } catch (e) { throw e.status ? httpError(e.status, e.message) : httpError(502, e.message || 'Music Assistant weigerde de opdracht') }
    return send(res, 200, { ok: true })
  }
  if (route === 'POST /api/house/configure') {
    if (!ha.connected) throw httpError(503, 'Home Assistant is niet verbonden')
    return send(res, 200, { mapping: await houseService().configure(body.mapping) })
  }
  if (route === 'POST /api/house/change') {
    const keys = Object.keys(body)
    if (keys.some(k => k !== 'room' && k !== 'on')) throw httpError(400, 'Ongeldige opdracht')
    await houseService().change(body.room, body.on)
    return send(res, 200, { ok: true })
  }
  if (route === 'POST /api/house/style') {
    if (!house.homeFeatures().proHouse) throw httpError(404, 'Niet beschikbaar')
    if (body.style !== 'pro' && body.style !== 'classic') throw httpError(400, 'Ongeldige woning')
    houseData().style = body.style; store.save(); changed()
    return send(res, 200, { style: body.style })
  }
  if (route === 'POST /api/light') { await ha.light(body); return send(res, 200, { ok: true }) }
  if (route === 'POST /api/media') {
    if (typeof body.entity_id !== 'string' || !body.entity_id.startsWith('media_player.')) throw httpError(400, 'Ongeldige speler')
    try { await ha.mediaCommand(body.entity_id, body.action, body.value) } catch (e) { throw e.status ? httpError(e.status, e.message) : e }
    return send(res, 200, { ok: true })
  }
  // Keukenapparaten: alleen expliciete opdrachten; start pas na bevestiging in de app (de server controleert alles opnieuw).
  if (route === 'POST /api/kitchen') {
    if (!ha.connected) throw httpError(409, 'Geen verbinding met Home Assistant')
    const id = typeof body.id === 'string' && /^[a-f0-9]{8,64}$/.test(body.id) ? body.id : null
    if (!id) throw httpError(400, 'Ongeldig apparaat')
    try {
      if (body.action === 'start') return send(res, 200, await kitchen.start(id, { program: body.program, tempC: body.tempC, seconds: body.seconds }))
      await kitchen.command(id, body.action, body.value)
      return send(res, 200, { ok: true })
    } catch (e) { throw e.status ? httpError(e.status, e.message) : e }
  }
  if (route === 'POST /api/climate') {
    if (typeof body.entity_id !== 'string' || !/^climate\.[a-z0-9_]+$/.test(body.entity_id)) throw httpError(400, 'Ongeldig klimaatapparaat')
    try { await ha.climateCommand(body.entity_id, body.action, body) } catch (e) { throw e.status ? httpError(e.status, e.message) : e }
    return send(res, 200, { ok: true })
  }
  if (route === 'PUT /api/printers') {
    const list = validatePrinters(body.printers, ha)
    store.data.printers = list
    for (const k of Object.keys(store.data.printJobs || {})) if (!list.some(p => p.id === k)) delete store.data.printJobs[k]
    store.save(); changed()
    return send(res, 200, { printers: list })
  }
  if (route === 'POST /api/printer/command') {
    if (!ha.connected) throw httpError(503, 'Home Assistant is niet verbonden')
    try { return send(res, 200, await printers.command(body)) } catch (e) { throw e.status ? httpError(e.status, e.message) : e }
  }
  if (route === 'POST /api/vacuum') {
    if (typeof body.entity_id !== 'string' || !/^vacuum\.[a-z0-9_]+$/.test(body.entity_id)) throw httpError(400, 'Ongeldige stofzuiger')
    if (!ha.connected) throw httpError(503, 'Home Assistant is niet verbonden')
    try { await ha.vacuumCommand(body.entity_id, body.action) } catch (e) { throw e.status ? httpError(e.status, e.message) : e }
    return send(res, 200, { ok: true })
  }
  if (route === 'POST /api/cover') {
    if (typeof body.entity_id !== 'string' || !/^cover\.[a-z0-9_]+$/.test(body.entity_id)) throw httpError(400, 'Ongeldig rolluik')
    try { await ha.coverCommand(body.entity_id, body.action, body.value) } catch (e) { throw e.status ? httpError(e.status, e.message) : e }
    return send(res, 200, { ok: true })
  }
  if (route === 'POST /api/lights') {
    if (!['on', 'off'].includes(body.action)) throw httpError(400, 'Onbekende actie')
    const ids = ha.lights(store.data.settings.hiddenLights, store.data.settings.hiddenAreas)
      .filter(l => l.state !== 'unavailable' && (Array.isArray(body.ids) ? body.ids.includes(l.id) : !l.hidden && (body.area === undefined || l.area === body.area)))
      .filter(l => l.state !== body.action)
      .map(l => l.id)
    if (ids.length) await ha.call(body.action === 'on' ? 'turn_on' : 'turn_off', ids, {})
    return send(res, 200, { ok: true, count: ids.length })
  }
  // Favoriet Verlichting: de zichtbare lampen als één groep. Uit onthoudt welke lampen aan waren en hoe fel.
  if (route === 'POST /api/group') {
    const action = body.action
    if (!['on', 'off', 'dim'].includes(action)) throw httpError(400, 'Onbekende actie')
    const v = action === 'dim' ? Number(body.brightness) : null
    if (action === 'dim' && !(Number.isInteger(v) && v >= 0 && v <= 100)) throw httpError(400, 'Ongeldige helderheid')
    const group = ha.lights(store.data.settings.hiddenLights, store.data.settings.hiddenAreas).filter(l => !l.hidden && l.state !== 'unavailable')
    if (!group.length) throw httpError(409, 'Geen bereikbare lampen')
    const lit = group.filter(l => l.state === 'on')
    const last = store.data.lastLights || { ids: [], brightness: null }
    const off = async () => {
      if (!lit.length) return 0
      const dims = lit.filter(l => l.dim && l.brightness != null)
      store.data.lastLights = { ids: lit.map(l => l.id), brightness: dims.length ? Math.round(dims.reduce((a, l) => a + l.brightness, 0) / dims.length) : last.brightness }
      store.save()
      await ha.call('turn_off', lit.map(l => l.id), {})
      return lit.length
    }
    const on = async bri => {
      let pick = group.filter(l => (last.ids || []).includes(l.id))
      if (!pick.length) pick = group
      const dims = pick.filter(l => l.dim).map(l => l.id), rest = pick.filter(l => !l.dim).map(l => l.id)
      bri = bri ?? last.brightness
      if (bri) { store.data.lastLights = { ids: pick.map(l => l.id), brightness: bri }; store.save() }
      if (dims.length) await ha.call('turn_on', dims, bri ? { brightness_pct: bri } : {})
      if (rest.length) await ha.call('turn_on', rest, {})
      return pick.length
    }
    let count
    if (action === 'off' || (action === 'dim' && v === 0)) count = await off()
    else if (action === 'on' || !lit.length) count = await on(v)
    else {
      const dims = lit.filter(l => l.dim).map(l => l.id)
      if (dims.length) await ha.call('turn_on', dims, { brightness_pct: v })
      store.data.lastLights = { ids: lit.map(l => l.id), brightness: v }; store.save()
      count = dims.length
    }
    return send(res, 200, { ok: true, count })
  }
  if (route === 'POST /api/robot/clean') { await robot.clean({ rooms: body.rooms, fan: body.fan, water: body.water, iterations: body.iterations ?? 1 }); changed(); return send(res, 200, { ok: true }) }
  if (route === 'POST /api/robot/command') { await robot.command(body.action); changed(); return send(res, 200, { ok: true }) }
  if (route === 'POST /api/robot/preset') { await robot.preset(body.type, body.name); changed(); return send(res, 200, { ok: true }) }
  if (route === 'POST /api/robot/refresh') { await robot.refresh(); return send(res, 200, { ok: true }) }
  if (route === 'PUT /api/settings') {
    store.data.settings = cleanSettings(body, store.data.settings)
    if (body.calendars !== undefined) agenda.invalidate()
    store.save(); changed()
    return send(res, 200, store.data.settings)
  }
  if (route === 'POST /api/timers') {
    const t = cleanTimer(body, robot.presets)
    if (robot.segments.length && t.iterations > robot.maxIterations) throw httpError(400, 'Deze robot kan maximaal ' + robot.maxIterations + '× per ronde')
    if (robot.segments.length) {
      const unknown = t.rooms.filter(id => !robot.segments.some(s => s.id === id))
      if (unknown.length) throw httpError(400, 'Onbekende kamer op de kaart')
    }
    const old = store.data.timers.find(x => x.id === t.id)
    if (old?.last) t.last = old.last
    store.data.timers = [...store.data.timers.filter(x => x.id !== t.id), t]
    store.event('Timer ' + t.time + (old ? ' bijgewerkt' : ' opgeslagen') + ' · ' + robot.label(t.rooms) + (t.enabled ? '' : ' (uit)'))
    changed()
    return send(res, 200, t)
  }
  const del = route.match(/^DELETE \/api\/timers\/(\d+)$/)
  if (del) {
    const t = store.data.timers.find(x => x.id === Number(del[1]))
    if (!t) throw httpError(404, 'Timer niet gevonden')
    store.data.timers = store.data.timers.filter(x => x !== t)
    store.event('Timer ' + t.time + ' verwijderd')
    changed()
    return send(res, 200, { ok: true })
  }
  if (route === 'POST /api/read') { store.data.read = Date.now(); store.save(); changed(); return send(res, 200, { ok: true }) }
  throw httpError(404, 'Onbekend adres')
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
  // Bescherming tegen DNS-rebinding wanneer APP_ORIGIN is ingesteld.
  if (appOrigin && req.headers.host !== appOrigin.host) return send(res, 403, { error: 'Onbekende host' })
  let url
  try { url = new URL(req.url, 'http://local') } catch { return send(res, 400) }
  if (url.pathname.startsWith('/api/')) {
    if (req.method !== 'GET') {
      // Aangepaste header dwingt een CORS-preflight af die deze server niet beantwoordt.
      if (req.headers['x-sage'] !== '1') return send(res, 403, { error: 'Geweigerd' })
      const origin = req.headers.origin
      if (origin) {
        let host = ''
        try { host = new URL(origin).host } catch {}
        if (host !== req.headers.host && origin !== appOrigin?.origin) return send(res, 403, { error: 'Andere herkomst geweigerd' })
      }
    }
    try { await api(req, res, url) } catch (e) {
      if (!res.headersSent) send(res, e.status || 502, { error: e.message })
    }
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405)
  let file = files.get(url.pathname === '/' ? '/index.html' : url.pathname)
  if (!file && proFiles.has(url.pathname) && house.homeFeatures().proHouse && loggedIn(req)) file = proFiles.get(url.pathname)
  if (!file) return send(res, 404, { error: 'Niet gevonden' })
  const ext = file.split('.').pop()
  res.setHeader('Content-Type', types[ext])
  if (ext === 'html') res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
  else if (ext === 'webp' || ext === 'png') res.setHeader('Cache-Control', 'public, max-age=86400')
  res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(file))
})

ha.start()
robot.start()
scheduler.start()
server.listen(port, env.BIND || '0.0.0.0', () => {
  console.log(`Sage Home luistert op poort ${port} · Home Assistant: ${ha.configured ? 'ingesteld' : 'niet ingesteld'} · Valetudo: ${robot.configured ? 'ingesteld' : 'niet ingesteld'} · Aanmelden: ${needLogin ? 'aan' : 'uit'}${adminPassword ? ' · met rollen' : ''}`)
})
// Bij afsluiten een eigen open aanmeldvenster sluiten (bevestiging volgt na herstart via bridge/info).
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { const w = zigbee.active(); if (w) zigbee.close('afsluiten'); store.flush(); setTimeout(() => process.exit(0), w ? 300 : 0) })

module.exports = { server, store, ha, robot, scheduler }
