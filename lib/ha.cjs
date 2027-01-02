'use strict'
// Tuya-paintcode: base64, kort genoeg voor een strip (tot ~10 kleuren).
const PAINT = /^[A-Za-z0-9+/]{8,200}={0,2}$/
// Sleutel van een paintcode: alleen de kleuren (tint, grof de verzadiging), zonder snelheid of helderheid.
// Zo vallen combinaties die alleen in snelheid of helderheid verschillen samen. Zonder kleuren: 'wit'.
const paintKey = code => {
  const b = Buffer.from(code, 'base64'), out = []
  for (let i = 5; i + 6 <= b.length; i += 6) out.push(((b[i] << 8 | b[i + 1]) % 360) + '/' + Math.round((b[i + 2] << 8 | b[i + 3]) / 100))
  return out.join(',') || 'wit'
}
// Eén blijvende WebSocket-sessie met Home Assistant, aan de serverkant.
// Het token blijft op de server; de browser krijgt alleen gefilterde statussen.
const { EventEmitter } = require('node:events')

class HomeAssistant extends EventEmitter {
  constructor({ url, token, log = console }) {
    super()
    this.configured = !!(url && token)
    this.token = token
    this.log = log
    this.connected = false
    this.error = this.configured ? 'Verbinden…' : 'Niet ingesteld'
    this.states = new Map()
    this.areas = new Map()
    this.entityArea = new Map()
    this.config = {}
    this.pending = new Map()
    this.serial = 0
    this.retry = 1000
    if (this.configured) {
      const u = new URL(url)
      if (!['http:', 'https:'].includes(u.protocol) || u.search || u.hash) throw Error('Controleer HA_URL')
      this.wsUrl = (u.protocol === 'https:' ? 'wss://' : 'ws://') + u.host + u.pathname.replace(/\/$/, '') + '/api/websocket'
      this.httpBase = u.origin + u.pathname.replace(/\/$/, '')
    }
  }

  start() { if (this.configured) this.connect() }

  connect() {
    clearTimeout(this.reconnectTimer)
    let ws
    try { ws = new WebSocket(this.wsUrl) } catch (e) { return this.fail('Kan geen verbinding openen: ' + e.message) }
    this.ws = ws
    const watchdog = setTimeout(() => ws === this.ws && ws.close(), 15000)
    ws.onmessage = e => {
      if (ws !== this.ws) return
      let m
      try { m = JSON.parse(e.data) } catch { return }
      if (Array.isArray(m)) return m.forEach(x => this.receive(x))
      if (m.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: this.token }))
      else if (m.type === 'auth_invalid') { this.authInvalid = true; this.closeReason = 'Token geweigerd'; ws.close() }
      else if (m.type === 'auth_ok') { clearTimeout(watchdog); this.ready() }
      else this.receive(m)
    }
    ws.onclose = () => {
      clearTimeout(watchdog)
      if (ws !== this.ws) return
      this.ws = null
      this.fail(this.closeReason || (this.connected ? 'Verbinding verbroken' : 'Geen verbinding'))
      this.closeReason = ''
    }
    ws.onerror = () => {}
  }

  fail(message) {
    this.connected = false
    this.error = message
    for (const p of this.pending.values()) p.reject(Error(message))
    this.pending.clear()
    clearInterval(this.pingTimer)
    this.emit('change')
    // Bij een geweigerd token blijven we het rustig opnieuw proberen.
    const wait = this.authInvalid ? 300000 : this.retry
    this.retry = Math.min(this.retry * 2, 60000)
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = setTimeout(() => { this.authInvalid = false; this.connect() }, wait)
  }

  send(msg) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== 1) return reject(Error('Home Assistant is niet verbonden'))
      const id = ++this.serial
      const timer = setTimeout(() => { this.pending.delete(id); reject(Error('Geen antwoord')) }, 10000)
      this.pending.set(id, { resolve: v => { clearTimeout(timer); resolve(v) }, reject: e => { clearTimeout(timer); reject(e) } })
      this.ws.send(JSON.stringify({ ...msg, id }))
    })
  }

  receive(m) {
    if (m.type === 'event' && m.event?.event_type === 'state_changed') {
      const { entity_id, new_state } = m.event.data
      if (new_state) this.states.set(entity_id, new_state)
      else this.states.delete(entity_id)
      this.emit('change', entity_id)
      return
    }
    if (m.type === 'event' && m.event?.event_type?.endsWith('_registry_updated')) { this.loadRegistry().catch(() => {}); return }
    const p = this.pending.get(m.id)
    if (!p) return
    this.pending.delete(m.id)
    if (m.type === 'pong') return p.resolve(true)
    if (m.success) p.resolve(m.result)
    else p.reject(Error(m.error?.message || 'Opdracht geweigerd'))
  }

  async ready() {
    try {
      this.config = await this.send({ type: 'get_config' }) || {}
      await this.send({ type: 'subscribe_events', event_type: 'state_changed' })
      for (const t of ['area_registry_updated', 'entity_registry_updated', 'device_registry_updated']) await this.send({ type: 'subscribe_events', event_type: t }).catch(() => {})
      const states = await this.send({ type: 'get_states' })
      this.states = new Map(states.map(s => [s.entity_id, s]))
      await this.loadRegistry().catch(e => this.log.warn('Ruimtes niet geladen:', e.message))
      this.connected = true
      this.error = ''
      this.retry = 1000
      clearInterval(this.pingTimer)
      this.pingTimer = setInterval(() => this.send({ type: 'ping' }).catch(() => this.ws?.close()), 30000)
      this.emit('change')
    } catch (e) {
      this.closeReason = 'Starten mislukt: ' + e.message
      this.ws?.close()
    }
  }

  async loadRegistry() {
    const [areas, entities, devices] = await Promise.all([
      this.send({ type: 'config/area_registry/list' }),
      this.send({ type: 'config/entity_registry/list' }),
      this.send({ type: 'config/device_registry/list' })
    ])
    this.areas = new Map(areas.map(a => [a.area_id, a.name]))
    const deviceArea = new Map(devices.map(d => [d.id, d.area_id]))
    this.entityArea = new Map()
    this.hiddenEntities = new Set()
    this.platform = new Map()
    this.uid = new Map()
    // Home Connect (oven, magnetron): per apparaat de entiteiten op hun vaste BSH-sleutel uit unique_id.
    this.hcDevices = new Map(devices.filter(d => d.id).map(d => [d.id, { name: d.name_by_user || d.name || '', model: d.model || '', area: d.area_id || '' }]))
    this.hc = new Map()
    // Het voorvoegsel van unique_id is de haId van het toestel: 'SIEMENS-CM836GNB6-68A40E4F4F09' of alleen cijfers ('011060389287003330').
    const haIds = new Map(devices.map(d => [d.id, (d.identifiers || []).find(i => i && i[0] === 'homeconnect')?.[1]]))
    const hcKey = (uid, dev) => {
      const hid = haIds.get(dev)
      if (hid && uid.startsWith(hid + '-')) return uid.slice(hid.length + 1)
      const bsh = uid.match(/-((?:BSH|Cooking|Dishcare|LaundryCare|ConsumerProducts|Refrigeration)\..+)$/)
      if (bsh) return bsh[1]
      return /^\d+-/.test(uid) ? uid.replace(/^\d+-/, '') : uid.replace(/^[^-]+-[^-]+-[^-]+-/, '')
    }
    for (const e of entities) {
      if (e.platform === 'homeconnect' && e.device_id && typeof e.unique_id === 'string' && !e.disabled_by) {
        const key = hcKey(e.unique_id, e.device_id)
        if (!this.hc.has(e.device_id)) this.hc.set(e.device_id, new Map())
        this.hc.get(e.device_id).set(key, e.entity_id)
      }
    }
    // Per apparaat de entiteiten, voor extra's van lampen (Tuya-strips: paint-combinaties en scènes).
    this.devEntities = new Map(); this.entDevice = new Map(); this.entCat = new Map()
    // Zigbee2MQTT: apparaten via hun identifiers (['mqtt', 'zigbee2mqtt_<ieee>']) — nooit via een naam.
    this.devReg = new Map(devices.map(d => [d.id, { id: d.id, name: d.name_by_user || d.name || '', manufacturer: d.manufacturer || '', model: d.model || '', area: d.area_id || '', identifiers: d.identifiers || [] }]))
    for (const e of entities) {
      if (e.entity_category) this.entCat.set(e.entity_id, e.entity_category)
      if (!e.device_id || e.disabled_by) continue
      this.entDevice.set(e.entity_id, e.device_id)
      if (!this.devEntities.has(e.device_id)) this.devEntities.set(e.device_id, [])
      this.devEntities.get(e.device_id).push(e.entity_id)
    }
    // PlayStation Network: de mediaspeler (console) hangt via via_device aan het account; daar staan 'Aan het spelen' en de onlinestatus.
    // Die blijven werken als de console zelf 'uit' meldt (bijv. bij verborgen onlinestatus), dus koppel ze per console.
    const via = new Map(devices.map(d => [d.id, d.via_device_id || null]))
    this.psn = new Map()
    for (const e of entities) {
      if (e.platform !== 'playstation_network' || !e.entity_id.startsWith('media_player.') || e.disabled_by) continue
      const own = e.device_id, acc = via.get(own)
      const near = entities.filter(x => x.platform === 'playstation_network' && !x.disabled_by && (x.device_id === own || x.device_id === acc))
      const pick = (dom, key) => near.find(x => x.entity_id.startsWith(dom + '.') && x.translation_key === key)?.entity_id || null
      this.psn.set(e.entity_id, { game: pick('sensor', 'now_playing'), image: pick('image', 'now_playing_image'), online: pick('sensor', 'online_status') })
    }
    for (const e of entities) {
      const area = e.area_id || deviceArea.get(e.device_id)
      if (area) this.entityArea.set(e.entity_id, area)
      if (e.platform) this.platform.set(e.entity_id, e.platform)
      if (e.platform === 'music_assistant' && typeof e.unique_id === 'string') this.uid.set(e.entity_id, e.unique_id)
      if (e.hidden_by || e.disabled_by || e.entity_category) this.hiddenEntities.add(e.entity_id)
    }
    this.emit('change')
  }

  areaName(entityId) { return this.areas.get(this.entityArea.get(entityId)) || '' }

  lights(hidden = [], hiddenAreas = []) {
    const out = []
    for (const s of this.states.values()) {
      if (!s.entity_id.startsWith('light.') || this.hiddenEntities?.has(s.entity_id)) continue
      const a = s.attributes || {}
      // Lichtgroepen niet dubbel tellen: een groep waarvan alle leden als losse lamp bestaan, valt weg.
      if (Array.isArray(a.entity_id) && a.entity_id.length && a.entity_id.every(id => id !== s.entity_id && this.states.has(id))) continue
      const modes = a.supported_color_modes || []
      const areaId = this.areas.has(this.entityArea.get(s.entity_id)) ? this.entityArea.get(s.entity_id) : '_none'
      out.push({
        id: s.entity_id,
        name: a.friendly_name || s.entity_id,
        area: this.areaName(s.entity_id),
        areaId,
        state: s.state,
        hidden: hidden.includes(s.entity_id) || hiddenAreas.includes(areaId),
        lampHidden: hidden.includes(s.entity_id),
        brightness: typeof a.brightness === 'number' && a.brightness > 0 ? Math.max(1, Math.round(a.brightness * 100 / 255)) : null,
        dim: modes.some(m => m !== 'onoff'),
        temp: modes.includes('color_temp'),
        color: modes.some(m => ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'].includes(m)),
        kelvin: typeof a.color_temp_kelvin === 'number' ? Math.round(a.color_temp_kelvin) : null,
        minK: a.min_color_temp_kelvin ?? 2000,
        maxK: a.max_color_temp_kelvin ?? 6500,
        rgb: Array.isArray(a.rgb_color) ? a.rgb_color : null,
        mode: a.color_mode || null,
        ...this.lightExtras(s.entity_id)
      })
    }
    return out.sort((x, y) => (x.area || '~').localeCompare(y.area || '~') || x.name.localeCompare(y.name))
  }

  // Extra's van een lamp via hetzelfde apparaat: een tekst-entiteit '…_paint' (kleurcombinatie als Tuya-code)
  // en een keuzelijst '…_scene' (vaste scènes van de strip). Alleen lezen hier; zetten gaat via light().
  lightExtras(id) {
    const sib = this.devEntities?.get(this.entDevice?.get(id)) || []
    const out = {}
    const paint = sib.find(e => /^text\..+_paint$/.test(e) && this.states.has(e))
    if (paint) { const v = this.states.get(paint).state; out.paint = PAINT.test(v) ? v : ''; out.paintKey = out.paint ? paintKey(out.paint) : '' }
    const scene = sib.find(e => /^select\..+_scene$/.test(e) && Array.isArray(this.states.get(e)?.attributes?.options))
    if (scene) { const st = this.states.get(scene); out.scenes = st.attributes.options.slice(0, 80).map(String); out.scene = out.scenes.includes(st.state) ? st.state : null }
    return out
  }
  // Bewaarde kleurcombinaties: opties van een invoerlijst in de vorm 'Naam | code' (bijv. bijgehouden door een automatisering).
  paints() {
    const seen = new Set(), out = []
    for (const s of this.states.values()) {
      if (!s.entity_id.startsWith('input_select.')) continue
      const opts = s.attributes?.options
      if (!Array.isArray(opts) || !opts.length || !opts.every(o => typeof o === 'string' && /\|/.test(o))) continue
      for (const o of opts) {
        const i = o.lastIndexOf('|'), name = o.slice(0, i).trim(), code = o.slice(i + 1).trim()
        if (!PAINT.test(code)) continue
        const key = paintKey(code)
        if (seen.has(key)) continue
        seen.add(key); out.push({ name: name.slice(0, 60) || 'Combinatie', code, key })
      }
    }
    return out.slice(0, 60)
  }

  // TeamTracker (HACS): sensoren met team_abbr en opponent_abbr. Alleen lezen; scores als gehele getallen vanuit de gevolgde club.
  teams() {
    const out = [], str = (v, n) => typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null
    const int = v => /^\d{1,3}$/.test(String(v ?? '')) ? Number(v) : null
    const cols = c => Array.isArray(c) ? c.filter(x => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x)).slice(0, 2) : []
    for (const s of this.states.values()) {
      const a = s.attributes || {}
      if (!s.entity_id.startsWith('sensor.') || typeof a.team_abbr !== 'string' || !('opponent_abbr' in a)) continue
      const side = (p) => ({ abbr: str(a[p + '_abbr'], 8) || '?', name: str(a[p + '_long_name'], 60) || str(a[p + '_name'], 60) || str(a[p + '_abbr'], 8) || '?', colors: cols(a[p + '_colors']) })
      out.push({
        id: s.entity_id, phase: { PRE: 'pre', IN: 'live', POST: 'final' }[s.state] || 'off',
        event: str(a.event_id, 40), date: Date.parse(a.date) || null, clock: str(a.clock, 16),
        league: str(a.league_name, 60), venue: str(a.venue, 80), away: a.team_homeaway === 'away',
        team: side('team'), opp: side('opponent'), us: int(a.team_score), them: int(a.opponent_score),
        lastPlay: str(a.last_play, 240),
        url: typeof a.event_url === 'string' && /^https:\/\/www\.espn\.[a-z.]{2,10}\/[\w\-\/.?=&%]{1,300}$/.test(a.event_url) ? a.event_url : null
      })
    }
    return out.slice(0, 20)
  }

  // Camera's per kamer. Eén kaart per apparaat (een deurbel heeft vaak meerdere camera-entiteiten), geen kaartcamera's
  // van stofzuigers. Deurbel en beweging komen uit de instellingen; de kandidaten zijn binaire sensoren en events van
  // hetzelfde apparaat, anders uit dezelfde kamer.
  cameras(hidden = [], hiddenAreas = [], cfg = {}) {
    const out = [], seen = new Set()
    const list = [...this.states.values()].filter(s => s.entity_id.startsWith('camera.')).sort((a, b) => a.entity_id.localeCompare(b.entity_id))
    for (const s of list) {
      if (this.hiddenEntities?.has(s.entity_id)) continue
      if (/valetudo|_map(_data)?$/.test(s.entity_id) || this.platform?.get(s.entity_id) === 'valetudo') continue
      const dev = this.entDevice?.get(s.entity_id)
      if (dev) { if (seen.has(dev)) continue; seen.add(dev) }
      const a = s.attributes || {}, areaId = this.areas.has(this.entityArea.get(s.entity_id)) ? this.entityArea.get(s.entity_id) : '_none'
      const c = cfg[s.entity_id] || {}
      const sensor = id => { const x = id && this.states.get(id); return x ? { id, state: x.state, at: Date.parse(x.last_changed) || null } : null }
      const near = (dev ? this.devEntities?.get(dev) || [] : []).filter(e => /^(binary_sensor|event)\./.test(e))
      const cand = (near.length ? near : [...this.states.keys()].filter(e => /^(binary_sensor|event)\./.test(e) && areaId !== '_none' && this.entityArea.get(e) === areaId)).slice(0, 30)
      out.push({
        id: s.entity_id, kind: 'camera', name: a.friendly_name || s.entity_id, area: this.areaName(s.entity_id), areaId,
        state: s.state, online: !['unavailable', 'unknown'].includes(s.state), stream: ((a.supported_features || 0) & 2) === 2,
        hidden: hidden.includes(s.entity_id) || hiddenAreas.includes(areaId), lampHidden: hidden.includes(s.entity_id),
        bell: sensor(c.bell), motion: sensor(c.motion),
        sensors: cand.map(e => ({ id: e, name: this.states.get(e)?.attributes?.friendly_name || e }))
      })
    }
    return out.sort((x, y) => x.name.localeCompare(y.name, 'nl'))
  }
  // Stilstaand beeld van een camera via de eigen verbinding met Home Assistant (token blijft op de server).
  async cameraImage(id) {
    if (!this.httpBase) return null
    const res = await fetch(this.httpBase + '/api/camera_proxy/' + id, { headers: { Authorization: 'Bearer ' + this.token }, signal: AbortSignal.timeout(10000) })
    if (!res.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (!buf.length || buf.length > 8 * 1024 * 1024) return null
    const type = buf[0] === 0xff && buf[1] === 0xd8 ? 'image/jpeg' : buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG' ? 'image/png' : null
    return type ? { type, buf } : null
  }
  // Doorlopend beeld (MJPEG) van Home Assistant; de aanroeper stopt het met signal.
  cameraStream(id, signal) {
    if (!this.httpBase) return Promise.resolve(null)
    return fetch(this.httpBase + '/api/camera_proxy_stream/' + id, { headers: { Authorization: 'Bearer ' + this.token }, signal })
  }

  // Robotstofzuigers (vacuum.*): status, accu en wat ze kunnen (start/pauze/naar station), met kamer zoals andere kaarten.
  vacuums(hidden = [], hiddenAreas = []) {
    return [...this.states.values()].filter(s => s.entity_id.startsWith('vacuum.') && !this.hiddenEntities?.has(s.entity_id)).map(s => {
      const a = s.attributes || {}, f = a.supported_features || 0
      const areaId = this.areas.has(this.entityArea.get(s.entity_id)) ? this.entityArea.get(s.entity_id) : '_none'
      return {
        id: s.entity_id, name: a.friendly_name || s.entity_id, state: s.state,
        battery: typeof a.battery_level === 'number' ? a.battery_level : null,
        area: this.areaName(s.entity_id), areaId,
        canStart: (f & 8192) === 8192, canPause: (f & 4) === 4, canDock: (f & 16) === 16,
        hidden: hidden.includes(s.entity_id) || hiddenAreas.includes(areaId), lampHidden: hidden.includes(s.entity_id)
      }
    })
  }
  vacuumCommand(id, action) {
    const s = this.states.get(id)
    if (!s || !id.startsWith('vacuum.')) throw Object.assign(new Error('Onbekende stofzuiger'), { status: 404 })
    if (s.state === 'unavailable') throw Object.assign(new Error('Stofzuiger niet bereikbaar'), { status: 409 })
    const service = { start: 'start', pause: 'pause', dock: 'return_to_base' }[action]
    if (!service) throw Object.assign(new Error('Onbekende actie'), { status: 400 })
    return this.call(service, id, {}, 'vacuum')
  }

  sensor(id) {
    const s = id && this.states.get(id)
    if (!s) return null
    const a = s.attributes || {}
    if (id.startsWith('weather.')) return {
      id, state: s.state, value: a.temperature ?? null, unit: a.temperature_unit || '°C', name: a.friendly_name || id,
      feels: a.apparent_temperature ?? null, humidity: a.humidity ?? null, dew: a.dew_point ?? null,
      wind: a.wind_speed ?? null, gust: a.wind_gust_speed ?? null, bearing: a.wind_bearing ?? null, windUnit: a.wind_speed_unit || 'km/h',
      precipUnit: a.precipitation_unit || 'mm', pressure: a.pressure ?? null, visibility: a.visibility ?? null, uv: a.uv_index ?? null
    }
    return { id, state: s.state, value: s.state, unit: a.unit_of_measurement || '', name: a.friendly_name || id }
  }

  sun() {
    const s = this.states.get('sun.sun')
    return s ? s.state === 'above_horizon' : null
  }

  // Lijst voor de instellingenkeuze: sensoren en weer.
  // Entiteiten die een printerveld kunnen voeden (alleen lezen), plus knoppen en camera's voor de koppeling.
  printerPickable() {
    return [...this.states.values()]
      .filter(s => /^(sensor|binary_sensor|event|text|select|number|input_text|input_select|input_number|input_boolean|button|camera)\./.test(s.entity_id) && !this.hiddenEntities?.has(s.entity_id))
      .map(s => ({ id: s.entity_id, name: s.attributes?.friendly_name || s.entity_id, unit: s.attributes?.unit_of_measurement || '', state: String(s.state).slice(0, 80), area: this.areaName(s.entity_id), dev: this.entDevice?.get(s.entity_id) || '' }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }
  pickable() {
    return [...this.states.values()]
      .filter(s => /^(sensor|weather)\./.test(s.entity_id))
      .map(s => ({ id: s.entity_id, name: s.attributes?.friendly_name || s.entity_id, unit: s.attributes?.unit_of_measurement || (s.entity_id.startsWith('weather.') ? 'weer' : ''), cls: s.attributes?.device_class || '', state: s.state }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  // Weersverwachting via de (alleen-lezen) dienst weather.get_forecasts.
  async forecast(entityId, type) {
    if (!entityId?.startsWith('weather.') || !this.states.has(entityId)) return []
    const res = await this.send({ type: 'call_service', domain: 'weather', service: 'get_forecasts', service_data: { type }, target: { entity_id: entityId }, return_response: true })
    return res?.response?.[entityId]?.forecast || []
  }

  // Alleen lampen bedienen. Andere domeinen worden geweigerd.
  async light(body) {
    const id = body?.entity_id
    const s = typeof id === 'string' && this.states.get(id)
    if (!s || !id.startsWith('light.')) throw Object.assign(Error('Onbekende lamp'), { status: 404 })
    if (s.state === 'unavailable') throw Object.assign(Error('Lamp is niet bereikbaar'), { status: 409 })
    const a = s.attributes || {}
    const modes = a.supported_color_modes || []
    const action = body.action
    if (action === 'paint' || action === 'scene') {
      const x = this.lightExtras(id), sib = this.devEntities?.get(this.entDevice?.get(id)) || []
      if (action === 'paint') {
        const code = body.code, ent = sib.find(e => /^text\..+_paint$/.test(e))
        if (x.paint === undefined || !ent) throw Object.assign(Error('Deze lamp kent geen kleurcombinaties'), { status: 400 })
        if (typeof code !== 'string' || !PAINT.test(code)) throw Object.assign(Error('Ongeldige kleurcombinatie'), { status: 400 })
        if (s.state !== 'on') await this.call('turn_on', id, {})
        return this.call('set_value', ent, { value: code }, 'text')
      }
      const ent = sib.find(e => /^select\..+_scene$/.test(e))
      if (!x.scenes || !ent || !x.scenes.includes(body.scene)) throw Object.assign(Error('Onbekende scène'), { status: 400 })
      if (s.state !== 'on') await this.call('turn_on', id, {})
      return this.call('select_option', ent, { option: body.scene }, 'select')
    }
    if (action === 'off') return this.call('turn_off', id, {})
    if (action === 'toggle') return this.call('toggle', id, {})
    if (action !== 'on') throw Object.assign(Error('Onbekende actie'), { status: 400 })
    const data = {}
    if (body.brightness !== undefined) {
      const b = Number(body.brightness)
      if (!modes.some(m => m !== 'onoff') || !(b >= 1 && b <= 100)) throw Object.assign(Error('Dimmen niet ondersteund'), { status: 400 })
      data.brightness_pct = Math.round(b)
    }
    if (body.kelvin !== undefined) {
      const k = Number(body.kelvin)
      const min = a.min_color_temp_kelvin ?? 2000, max = a.max_color_temp_kelvin ?? 6500
      if (!modes.includes('color_temp') || !(k >= min && k <= max)) throw Object.assign(Error('Kleurtemperatuur niet ondersteund'), { status: 400 })
      data.color_temp_kelvin = Math.round(k)
    }
    if (body.rgb !== undefined) {
      const c = body.rgb
      if (!modes.some(m => ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'].includes(m)) || !Array.isArray(c) || c.length !== 3 || !c.every(v => Number.isInteger(v) && v >= 0 && v <= 255)) throw Object.assign(Error('Kleur niet ondersteund'), { status: 400 })
      data.rgb_color = c
    }
    return this.call('turn_on', id, data)
  }

  call(service, entity_id, service_data, domain = 'light') {
    return this.send({ type: 'call_service', domain, service, service_data, target: { entity_id } })
  }

  // Mediaspelers. Zonder ruimte standaard verborgen (telefoons, laptops, dubbele integraties), tenzij in 'shown'.
  // PlayStation: speelt er een spel volgens het account terwijl de console 'uit' meldt, dan geldt dat spel.
  // Alleen lezen; bediening blijft zoals HA die meldt (deze integratie kan niets bedienen).
  psnNow(id) {
    const l = this.psn?.get(id)
    if (!l) return null
    const ok = v => typeof v === 'string' && v.trim() && !['unknown', 'unavailable', 'none'].includes(v)
    const game = l.game && this.states.get(l.game)?.state, online = l.online && this.states.get(l.online)?.state
    const img = l.image && this.states.get(l.image)?.attributes?.entity_picture
    if (ok(game)) return { state: 'playing', title: game.trim().slice(0, 120), pic: typeof img === 'string' && img ? img : null }
    if (['availabletoplay', 'availabletocommunicate', 'busy'].includes(online)) return { state: 'on', title: null, pic: null }
    return null
  }

  media(hidden = [], hiddenAreas = [], shown = []) {
    const F = { pause: 1, seek: 2, volume: 4, mute: 8, prev: 16, next: 32, on: 128, off: 256, source: 2048, play: 16384, shuffle: 32768, repeat: 262144 }
    const out = []
    for (const s of this.states.values()) {
      if (!s.entity_id.startsWith('media_player.') || this.hiddenEntities?.has(s.entity_id)) continue
      const a = s.attributes || {}, f = a.supported_features || 0
      if (Array.isArray(a.entity_id) && a.entity_id.length && a.entity_id.every(id => id !== s.entity_id && this.states.has(id))) continue
      const areaId = this.areas.has(this.entityArea.get(s.entity_id)) ? this.entityArea.get(s.entity_id) : '_none'
      const can = Object.fromEntries(Object.entries(F).map(([k, bit]) => [k, (f & bit) === bit]))
      can.source &&= Array.isArray(a.source_list) && a.source_list.length > 0
      const ps = !['playing', 'paused'].includes(s.state) ? this.psnNow(s.entity_id) : null
      const pic = ps?.pic || a.entity_picture
      out.push({
        id: s.entity_id,
        name: a.friendly_name || s.entity_id,
        area: this.areaName(s.entity_id),
        areaId,
        state: ps?.state || s.state,
        hidden: (areaId === '_none' ? !shown.includes(s.entity_id) : hidden.includes(s.entity_id)) || hiddenAreas.includes(areaId),
        lampHidden: areaId === '_none' ? !shown.includes(s.entity_id) : hidden.includes(s.entity_id),
        kind: this.psn?.has(s.entity_id) || a.device_class === 'tv' || /\btv\b|televisie|webos|bravia|apple ?tv|atv/i.test((a.friendly_name || '') + ' ' + s.entity_id) ? 'tv' : 'speaker',
        volume: typeof a.volume_level === 'number' ? Math.round(a.volume_level * 100) : null,
        muted: a.is_volume_muted === true,
        title: ps?.title || (typeof a.media_title === 'string' ? a.media_title.slice(0, 120) : null),
        artist: typeof a.media_artist === 'string' ? a.media_artist.slice(0, 120) : null,
        app: typeof a.app_name === 'string' ? a.app_name.slice(0, 60) : null,
        source: typeof a.source === 'string' ? a.source : null,
        sources: can.source ? a.source_list.slice(0, 40).map(String) : [],
        // Hoes via de eigen server (HA-token blijft op de server); v wisselt met de afbeelding.
        art: typeof pic === 'string' && pic ? '/api/media/art?e=' + encodeURIComponent(s.entity_id) + '&v=' + hash(pic) : null,
        game: !!ps?.title,
        contentType: typeof a.media_content_type === 'string' ? a.media_content_type : null,
        duration: typeof a.media_duration === 'number' && a.media_duration > 0 ? a.media_duration : null,
        position: typeof a.media_position === 'number' ? a.media_position : null,
        positionAt: a.media_position_updated_at ? Date.parse(a.media_position_updated_at) || null : null,
        shuffle: typeof a.shuffle === 'boolean' ? a.shuffle : null,
        repeat: ['off', 'all', 'one'].includes(a.repeat) ? a.repeat : null,
        // Music Assistant-speler (geen dubbel geïmporteerde speler of display): platform uit het register.
        ma: this.platform?.get(s.entity_id) === 'music_assistant',
        maId: this.uid?.get(s.entity_id) || null,
        group: Array.isArray(a.group_members) ? a.group_members.filter(x => typeof x === 'string' && x.startsWith('media_player.')) : [],
        canGroup: ((a.supported_features || 0) & 524288) === 524288,
        can
      })
    }
    return out.sort((x, y) => (x.area || '~').localeCompare(y.area || '~') || x.name.localeCompare(y.name))
  }

  // Afvalwijzer: per fractie een record { type, date: 'YYYY-MM-DD' } in de tijdzone van de woning.
  // Een tijdstempel wordt eerst naar de lokale datum omgezet; een kale datum blijft een kalenderdatum.
  // Onbekende fracties of ongeldige/ontbrekende datums leveren niets op.
  waste() {
    const TYPES = { pmd: 'pmd', plastic: 'pmd', gft: 'gft', papier: 'papier', papier_en_karton: 'papier', oud_papier: 'papier', restafval: 'rest', rest: 'rest' }
    const zone = this.config.time_zone || 'Europe/Amsterdam'
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    const out = []
    for (const s of this.states.values()) {
      const m = /^sensor\.afvalwijzer_(.+)$/.exec(s.entity_id)
      const type = m && TYPES[m[1]]
      if (!type) continue
      const v = String(s.state || '')
      let date = null
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) date = v
      else if (/^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v))) date = fmt.format(new Date(v))
      if (date) out.push({ type, date, entity: s.entity_id })
    }
    return { zone, records: out.sort((a, b) => a.date.localeCompare(b.date)) }
  }

  // Hoes ophalen met het token van de server. Alleen de entity_picture die HA zelf voor deze speler meldt.
  async mediaArt(id) {
    const s = this.states.get(id)
    // Bij een PlayStation die 'uit' meldt maar wel een spel speelt: de spelhoes van het gekoppelde account.
    const pic = s && id.startsWith('media_player.') && ((!['playing', 'paused'].includes(s.state) && this.psnNow(id)?.pic) || s.attributes?.entity_picture)
    if (!pic || typeof pic !== 'string') return null
    const url = /^https?:\/\//.test(pic) ? pic : pic.startsWith('/') && this.httpBase ? this.httpBase + pic : null
    if (!url) return null
    const own = this.httpBase && url.startsWith(this.httpBase + '/')
    let res
    try { res = await fetch(url, { headers: own ? { Authorization: 'Bearer ' + this.token } : {}, redirect: 'follow', signal: AbortSignal.timeout(8000) }) }
    catch (e) { this.log.warn?.('Hoes niet bereikbaar voor ' + id + ': ' + (e.cause?.code || e.name)); return null }
    let type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!res.ok) { this.log.warn?.('Hoes niet opgehaald voor ' + id + ': HTTP ' + res.status); return null }
    const buf = Buffer.from(await res.arrayBuffer())
    if (!buf.length || buf.length > 6 * 1024 * 1024) return null
    // Sommige bronnen (Music Assistant, streamingdiensten) sturen een algemeen type; herken het beeld dan aan de inhoud.
    if (!/^image\/(png|jpe?g|webp|gif|avif|svg\+xml)$/.test(type)) {
      const h = buf.subarray(0, 12)
      type = h[0] === 0x89 && h.toString('latin1', 1, 4) === 'PNG' ? 'image/png'
        : h[0] === 0xff && h[1] === 0xd8 ? 'image/jpeg'
        : h.toString('latin1', 0, 4) === 'RIFF' && h.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp'
        : h.toString('latin1', 0, 4) === 'GIF8' ? 'image/gif' : ''
      if (!type) { this.log.warn?.('Hoes voor ' + id + ' is geen herkend beeld (' + (res.headers.get('content-type') || 'geen type') + ')'); return null }
    }
    return { type, buf }
  }

  // Klimaat (climate.*). Alleen wat Home Assistant meldt: geen afgeleide activiteit, geen verzonnen standen.
  climates(hidden = [], hiddenAreas = []) {
    const MODES = ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only']
    const num = v => typeof v === 'number' && Number.isFinite(v) ? v : null
    const out = []
    for (const s of this.states.values()) {
      if (!s.entity_id.startsWith('climate.') || this.hiddenEntities?.has(s.entity_id)) continue
      const a = s.attributes || {}, f = a.supported_features || 0
      const areaId = this.areas.has(this.entityArea.get(s.entity_id)) ? this.entityArea.get(s.entity_id) : '_none'
      const online = !['unknown', 'unavailable'].includes(s.state)
      const min = num(a.min_temp) ?? 7, max = num(a.max_temp) ?? 35, step = num(a.target_temp_step) > 0 ? num(a.target_temp_step) : (a.temperature_unit === '°F' ? 1 : 0.5)
      const low = num(a.target_temp_low), high = num(a.target_temp_high)
      out.push({
        id: s.entity_id, name: a.friendly_name || s.entity_id, area: this.areaName(s.entity_id), areaId, state: s.state,
        hidden: hidden.includes(s.entity_id) || hiddenAreas.includes(areaId), lampHidden: hidden.includes(s.entity_id),
        unit: typeof a.temperature_unit === 'string' ? a.temperature_unit : (this.config?.unit_system?.temperature || '°C'),
        current: online ? num(a.current_temperature) : null,
        target: online ? num(a.temperature) : null,
        low: online ? low : null, high: online ? high : null,
        min, max: max > min ? max : min + 1, step,
        action: online && typeof a.hvac_action === 'string' ? a.hvac_action : null,
        modes: Array.isArray(a.hvac_modes) ? a.hvac_modes.filter(m => MODES.includes(m)) : [],
        can: { target: (f & 1) === 1, range: (f & 2) === 2 && low !== null && high !== null }
      })
    }
    return out.sort((x, y) => x.name.localeCompare(y.name, 'nl'))
  }

  // Eén klimaatopdracht: stand of doeltemperatuur, binnen min/max en op de stapgrootte van het apparaat.
  async climateCommand(id, action, body) {
    const c = this.climates().find(x => x.id === id)
    if (!c) throw Object.assign(new Error('Onbekend klimaatapparaat'), { status: 404 })
    if (['unknown', 'unavailable'].includes(c.state)) throw Object.assign(new Error('Geen verbinding met het apparaat'), { status: 409 })
    const bad = m => Object.assign(new Error(m), { status: 400 })
    const fits = v => typeof v === 'number' && Number.isFinite(v) && v >= c.min - 1e-9 && v <= c.max + 1e-9 && Math.abs(Math.round((v - c.min) / c.step) * c.step + c.min - v) < 1e-6
    if (action === 'mode') {
      if (!c.modes.includes(body.mode)) throw bad('Deze stand kent het apparaat niet')
      return this.call('set_hvac_mode', id, { hvac_mode: body.mode }, 'climate')
    }
    if (c.state === 'off') throw Object.assign(new Error('Het apparaat staat uit'), { status: 409 })
    if (action === 'temp') {
      if (!c.can.target) throw bad('Dit apparaat heeft geen instelbare temperatuur')
      if (!fits(body.temperature)) throw bad('Ongeldige temperatuur')
      return this.call('set_temperature', id, { temperature: body.temperature }, 'climate')
    }
    if (action === 'range') {
      if (!c.can.range) throw bad('Dit apparaat heeft geen temperatuurbereik')
      if (!fits(body.low) || !fits(body.high) || body.low >= body.high) throw bad('Ongeldig bereik')
      return this.call('set_temperature', id, { target_temp_low: body.low, target_temp_high: body.high }, 'climate')
    }
    throw bad('Onbekende actie')
  }

  // Rolluiken (cover.*). Stand en beweging komen alleen uit de terugmelding van Home Assistant.
  covers(hidden = [], hiddenAreas = []) {
    const out = []
    for (const s of this.states.values()) {
      if (!s.entity_id.startsWith('cover.') || this.hiddenEntities?.has(s.entity_id)) continue
      const a = s.attributes || {}, f = a.supported_features || 0
      if (Array.isArray(a.entity_id) && a.entity_id.length && a.entity_id.every(id => id !== s.entity_id && this.states.has(id))) continue
      const areaId = this.areas.has(this.entityArea.get(s.entity_id)) ? this.entityArea.get(s.entity_id) : '_none'
      const online = ['open', 'closed', 'opening', 'closing'].includes(s.state)
      const p = a.current_position
      const position = online && Number.isFinite(p) && p >= 0 && p <= 100 ? Math.round(p) : null
      const has = bit => (f & bit) === bit
      out.push({
        id: s.entity_id,
        name: a.friendly_name || s.entity_id,
        area: this.areaName(s.entity_id),
        areaId,
        state: s.state,
        hidden: hidden.includes(s.entity_id) || hiddenAreas.includes(areaId),
        lampHidden: hidden.includes(s.entity_id),
        position,
        can: { open: has(1), close: has(2), set: has(4) && position !== null, stop: has(8) }
      })
    }
    return out.sort((x, y) => x.name.localeCompare(y.name, 'nl'))
  }

  // Eén rolluikopdracht; alleen wat de motor zegt te kunnen, positie als geheel getal 0–100.
  async coverCommand(id, action, value) {
    const c = this.covers().find(x => x.id === id)
    if (!c) throw Object.assign(new Error('Onbekend rolluik'), { status: 404 })
    if (!['open', 'closed', 'opening', 'closing'].includes(c.state)) throw Object.assign(new Error('Rolluik niet bereikbaar'), { status: 409 })
    const service = { open: 'open_cover', close: 'close_cover', stop: 'stop_cover', set: 'set_cover_position' }[action]
    if (!service) throw Object.assign(new Error('Onbekende actie'), { status: 400 })
    if (!c.can[action]) throw Object.assign(new Error('Dit rolluik kan dat niet'), { status: 400 })
    let data = {}
    if (action === 'set') {
      if (!(Number.isInteger(value) && value >= 0 && value <= 100)) throw Object.assign(new Error('Ongeldige stand'), { status: 400 })
      data = { position: value }
    }
    await this.call(service, id, data, 'cover')
  }

  // Eén mediaopdracht; alleen wat de speler zegt te kunnen.
  async mediaCommand(id, action, value) {
    const m = this.media().find(x => x.id === id)
    if (!m) throw Object.assign(new Error('Onbekende speler'), { status: 404 })
    if (m.state === 'unavailable') throw Object.assign(new Error('Speler niet bereikbaar'), { status: 409 })
    const deny = () => { throw Object.assign(new Error('Deze speler kan dat niet'), { status: 400 }) }
    let service, data = {}
    if (action === 'on') { if (!m.can.on) deny(); service = 'turn_on' }
    else if (action === 'off') { if (!m.can.off) deny(); service = 'turn_off' }
    else if (action === 'play_pause') { if (!m.can.pause && !m.can.play) deny(); service = 'media_play_pause' }
    else if (action === 'next') { if (!m.can.next) deny(); service = 'media_next_track' }
    else if (action === 'previous') { if (!m.can.prev) deny(); service = 'media_previous_track' }
    else if (action === 'volume') {
      if (!m.can.volume) deny()
      const v = Number(value)
      if (!(Number.isInteger(v) && v >= 0 && v <= 100)) throw Object.assign(new Error('Ongeldig volume'), { status: 400 })
      service = 'volume_set'; data = { volume_level: v / 100 }
    } else if (action === 'mute') {
      if (!m.can.mute || typeof value !== 'boolean') deny()
      service = 'volume_mute'; data = { is_volume_muted: value }
    } else if (action === 'seek') {
      const v = Number(value)
      if (!m.can.seek || !m.duration || !(v >= 0 && v <= m.duration)) deny()
      service = 'media_seek'; data = { seek_position: Math.round(v) }
    } else if (action === 'shuffle') {
      if (!m.can.shuffle || typeof value !== 'boolean') deny()
      service = 'shuffle_set'; data = { shuffle: value }
    } else if (action === 'repeat') {
      if (!m.can.repeat || !['off', 'all', 'one'].includes(value)) deny()
      service = 'repeat_set'; data = { repeat: value }
    } else if (action === 'source') {
      if (!m.can.source || !m.sources.includes(value)) deny()
      service = 'select_source'; data = { source: value }
    } else throw Object.assign(new Error('Onbekende actie'), { status: 400 })
    await this.call(service, id, data, 'media_player')
  }
}

const hash = t => { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36) }
module.exports = { HomeAssistant }
