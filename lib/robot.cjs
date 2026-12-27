'use strict'
// Valetudo-koppeling: status uitlezen, kamers zuigen, rondes vastleggen.
const { EventEmitter } = require('node:events')
const crypto = require('node:crypto')
const { convert } = require('./map.cjs')

const BUSY = ['cleaning', 'returning', 'moving', 'paused']
const LIVE = ['cleaning', 'moving']

class Robot extends EventEmitter {
  constructor({ url, user, password, store, log = console, fetchImpl = fetch }) {
    super()
    this.configured = !!url
    this.store = store
    this.log = log
    this.fetch = fetchImpl
    this.connected = false
    this.error = this.configured ? 'Verbinden…' : 'Niet ingesteld'
    this.info = null
    this.version = null
    this.updater = null
    this.capabilities = []
    this.segments = []
    this.presets = { fan: [], water: [] }
    this.maxIterations = 1
    this.status = null
    this.battery = null
    this.fan = null
    this.water = null
    this.attachments = {}
    this.consumables = []
    this.stats = null
    this.session = null
    this.pending = null
    this.lock = false
    this.map = null
    this.mapVersion = ''
    this.mapAt = 0
    this.mapError = ''
    if (this.configured) {
      const u = new URL(url)
      if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw Error('Controleer VALETUDO_URL: alleen het basisadres, zonder pad')
      this.base = u.origin
      this.auth = user ? 'Basic ' + Buffer.from(user + ':' + (password || '')).toString('base64') : ''
    }
  }

  start() {
    if (!this.configured) return
    this.loop()
  }

  async api(path, body) {
    const headers = {}
    if (this.auth) headers.Authorization = this.auth
    if (body) headers['Content-Type'] = 'application/json'
    const res = await this.fetch(this.base + '/api/v2/' + path, { method: body ? 'PUT' : 'GET', headers, body: body && JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(8000) })
    if (res.status === 401 || res.status === 403) throw Error('Inloggegevens geweigerd')
    if (!res.ok) throw Error('Valetudo-fout ' + res.status + ' bij ' + path.split('/').pop())
    const text = await res.text()
    if (!text) return null
    try { return JSON.parse(text) } catch { return text }
  }

  has(cap) { return this.capabilities.includes(cap) }

  async loop() {
    clearTimeout(this.loopTimer)
    try {
      if (!this.capabilities.length || Date.now() - (this.metaAt || 0) > 600000) await this.loadMeta()
      await this.poll()
      if (!this.connected) { this.connected = true; this.error = '' }
      const live = this.session || (this.status && BUSY.includes(this.status.value))
      if (Date.now() - this.mapAt > (live ? 4000 : 60000)) await this.loadMap()
    } catch (e) {
      const wasConnected = this.connected
      this.connected = false
      this.error = e.name === 'TimeoutError' || e.name === 'AbortError' ? 'Geen antwoord' : /fetch failed|ECONN|EHOST|ENOTFOUND/.test(e.message + (e.cause?.code || '')) ? 'Niet bereikbaar' : e.message
      if (wasConnected) this.log.warn('Valetudo:', this.error)
    }
    this.emit('change')
    const fast = this.session || this.pending || (this.status && BUSY.includes(this.status.value))
    this.loopTimer = setTimeout(() => this.loop(), !this.connected ? 10000 : fast ? 2000 : 6000)
  }

  async loadMeta() {
    this.info = await this.api('robot')
    this.capabilities = await this.api('robot/capabilities') || []
    this.version = await this.api('valetudo/version').catch(() => null)
    this.updater = await this.api('updater/state').catch(() => null)
    this.segments = this.has('MapSegmentationCapability')
      ? (await this.api('robot/capabilities/MapSegmentationCapability') || []).map(s => ({ id: String(s.id), name: s.name || 'Segment ' + s.id })).sort((a, b) => a.name.localeCompare(b.name))
      : []
    const props = this.has('MapSegmentationCapability') ? await this.api('robot/capabilities/MapSegmentationCapability/properties').catch(() => null) : null
    this.maxIterations = Math.max(1, Math.min(10, Number(props?.iterationCount?.max) || 1))
    this.presets.fan = this.has('FanSpeedControlCapability') ? await this.api('robot/capabilities/FanSpeedControlCapability/presets').catch(() => []) : []
    this.presets.water = this.has('WaterUsageControlCapability') ? await this.api('robot/capabilities/WaterUsageControlCapability/presets').catch(() => []) : []
    this.mapAt = 0
    this.consumables = this.has('ConsumableMonitoringCapability') ? await this.api('robot/capabilities/ConsumableMonitoringCapability').catch(() => []) : []
    this.metaAt = Date.now()
  }

  async loadMap() {
    this.mapAt = Date.now()
    try {
      const raw = await this.api('robot/state/map')
      const map = convert(raw)
      if (!map) { this.mapError = 'Nog geen kaart in Valetudo'; return }
      const version = crypto.createHash('sha1').update(JSON.stringify(map)).digest('hex').slice(0, 12)
      if (version !== this.mapVersion) { this.map = map; this.mapVersion = version }
      this.mapError = ''
    } catch (e) {
      this.mapError = 'Kaart niet geladen: ' + e.message
    }
  }

  // Weergavenaam van een segment: eigen naam in Sage Home, anders de naam uit Valetudo.
  name(id) {
    const own = this.store.data.settings.segmentNames?.[id]
    if (own) return own
    const seg = this.segments.find(s => s.id === id)
    return seg?.name && !/^Segment \d+$/.test(seg.name) ? seg.name : 'Kamer ' + id
  }
  label(ids) { return !ids ? 'Hele woning' : ids.map(id => this.name(id)).join(', ') }

  // Voortgang van de ronde: schoongemaakte m² uit Valetudo t.o.v. de oppervlakte van de gekozen kamers op de kaart.
  // Geen statistiek of geen kameroppervlakte: null (dan toont de app alleen de status). Bij pauze blijft de waarde staan.
  progress() {
    const s = this.session
    if (!s) return null
    const segs = (this.map?.segments || []).filter(g => !s.rooms || s.rooms.includes(g.id))
    const total = segs.reduce((a, g) => a + (g.area || 0), 0) * (s.iterations || 1)
    if (this.stats?.m2 != null && total > 0 && (!s.rooms || segs.length === s.rooms.length)) {
      s.progress = Math.max(s.progress || 0, Math.min(99, Math.round(this.stats.m2 / total * 100)))
    }
    return s.progress
  }

  async poll() {
    const attrs = await this.api('robot/state/attributes')
    if (!Array.isArray(attrs)) throw Error('Onverwacht antwoord van Valetudo')
    const status = attrs.find(a => a.__class === 'StatusStateAttribute')
    if (!status) throw Error('Geen Valetudo-status gevonden')
    const prev = this.status?.value
    this.status = {
      value: status.value,
      flag: status.flag || 'none',
      error: status.value === 'error' ? (status.error?.message || status.metaData?.error_description || 'Onbekende fout') : ''
    }
    this.battery = attrs.find(a => a.__class === 'BatteryStateAttribute')?.level ?? null
    const preset = type => attrs.find(a => a.__class === 'PresetSelectionStateAttribute' && a.type === type)?.value ?? null
    this.fan = preset('fan_speed')
    this.water = preset('water_grade')
    this.attachments = Object.fromEntries(attrs.filter(a => a.__class === 'AttachmentStateAttribute').map(a => [a.type, !!a.attached]))
    if (this.session || BUSY.includes(this.status.value)) {
      if (this.has('CurrentStatisticsCapability')) {
        const points = await this.api('robot/capabilities/CurrentStatisticsCapability').catch(() => null)
        if (Array.isArray(points)) {
          const get = t => points.find(p => p.type === t)?.value
          this.stats = { seconds: get('time') ?? null, m2: typeof get('area') === 'number' ? Math.round(get('area') / 10000) : null }
        }
      }
    }
    this.track(prev)
  }

  // Een ronde begint als de robot gaat zuigen en eindigt als hij weer rust.
  track(prev) {
    const v = this.status.value
    const now = Date.now()
    if (this.pending && now - this.pending.at > 90000) {
      if (!this.session) this.store.event('Geen bevestiging van de robot na de opdracht', 'warn')
      this.pending = null
    }
    if (!this.session && (v === 'cleaning' || (v === 'moving' && this.pending))) {
      const p = this.pending
      this.session = { at: now, rooms: p?.rooms || null, iterations: p?.iterations || 1, source: p?.source || 'extern', fan: this.fan, stopped: false, error: '', active: 0, tick: now, progress: null }
      this.pending = null
      this.stats = null
      if (!p) this.store.event('Ronde gestart buiten Sage Home', 'info')
    }
    if (this.session) {
      // Eigen teller: alleen tijd waarin de robot zuigt of rijdt telt mee, pauzes niet.
      if (LIVE.includes(prev)) this.session.active += now - this.session.tick
      this.session.tick = now
      if (v === 'error') this.session.error = this.status.error
      if (['docked', 'idle', 'charging'].includes(v) || (v === 'error' && prev !== 'error')) this.finish()
    }
    if (v === 'error' && prev && prev !== 'error') this.store.event('Robotfout: ' + this.status.error, 'error')
  }

  finish() {
    const s = this.session
    this.session = null
    const seconds = Math.max(this.stats?.seconds || 0, this.elapsed(s))
    const result = s.error ? 'fout' : s.stopped ? 'gestopt' : 'voltooid'
    const run = { at: s.at, end: Date.now(), rooms: s.rooms, names: s.rooms ? s.rooms.map(id => this.name(id)) : null, source: s.source, min: Math.max(1, Math.round(seconds / 60)), m2: this.stats?.m2 ?? null, result, fan: s.fan }
    if (seconds >= 30) {
      this.store.addRun(run)
      this.store.event((result === 'voltooid' ? 'Ronde voltooid' : result === 'gestopt' ? 'Ronde gestopt' : 'Ronde afgebroken door fout') + ' · ' + this.label(s.rooms), result === 'fout' ? 'error' : 'info')
    }
    this.stats = null
  }

  // Verstreken zuigtijd in seconden op dit moment (eigen teller, loopt nooit terug).
  elapsed(s) {
    const running = LIVE.includes(this.status?.value) ? Date.now() - s.tick : 0
    return Math.round((s.active + running) / 1000)
  }

  busy() { return !!this.session || !!this.pending || (this.status && BUSY.includes(this.status.value)) }

  // Kamers (Valetudo-segmenten) starten. Onbekende segmenten: niets versturen.
  async clean({ rooms, fan, water, iterations = 1, source = 'app' }) {
    if (!this.connected) throw httpError(503, 'Robot niet verbonden')
    if (!this.has('MapSegmentationCapability')) throw httpError(409, 'Deze robot ondersteunt geen kamerreiniging')
    if (!Array.isArray(rooms) || !rooms.length) throw httpError(400, 'Kies minstens één kamer')
    const ids = [...new Set(rooms.map(String))]
    if (!ids.every(id => /^[\w-]{1,40}$/.test(id))) throw httpError(400, 'Onbekende kamer')
    let unknown = ids.filter(id => !this.segments.some(s => s.id === id))
    if (unknown.length) { await this.loadMeta().catch(() => {}); unknown = ids.filter(id => !this.segments.some(s => s.id === id)) }
    if (unknown.length) throw httpError(409, 'Niet gevonden op de actieve kaart: ' + unknown.map(id => this.name(id)).join(', ') + '. Is de kaart in Valetudo gewijzigd?')
    iterations = Number(iterations)
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > this.maxIterations) throw httpError(400, 'Aantal keer moet tussen 1 en ' + this.maxIterations + ' liggen')
    if (fan && !this.presets.fan.includes(fan)) throw httpError(400, 'Onbekende zuigkracht')
    if (water && !this.presets.water.includes(water)) throw httpError(400, 'Onbekende waterstand')
    if (this.lock || this.busy()) throw httpError(409, 'De robot is al bezig')
    this.lock = true
    try {
      if (fan && fan !== this.fan) await this.api('robot/capabilities/FanSpeedControlCapability/preset', { name: fan })
      if (water && water !== this.water) await this.api('robot/capabilities/WaterUsageControlCapability/preset', { name: water })
      await this.api('robot/capabilities/MapSegmentationCapability', { action: 'start_segment_action', segment_ids: ids, iterations, customOrder: true })
      this.pending = { at: Date.now(), rooms: ids, source, iterations }
      this.store.event((source === 'timer' ? 'Timer gestart' : 'Ronde gestart') + ' · ' + this.label(ids) + (iterations > 1 ? ' · ' + iterations + '×' : ''))
    } catch (e) {
      // Bewust geen terugval op het hele huis.
      this.store.event('Start mislukt · ' + e.message, 'error')
      throw httpError(502, 'Start mislukt: ' + e.message)
    } finally {
      this.lock = false
      this.kick()
    }
  }

  async command(action) {
    if (!this.connected) throw httpError(503, 'Robot niet verbonden')
    if (!['start', 'pause', 'stop', 'home'].includes(action)) throw httpError(400, 'Onbekende opdracht')
    if (action === 'start' && !this.session && this.busy()) throw httpError(409, 'De robot is al bezig')
    try {
      await this.api('robot/capabilities/BasicControlCapability', { action })
    } catch (e) { throw httpError(502, e.message) }
    if (action === 'stop' && this.session) this.session.stopped = true
    if (action === 'start' && !this.session) this.pending = { at: Date.now(), rooms: null, source: 'app' }
    this.store.event({ start: this.session ? 'Ronde hervat' : 'Hele woning gestart', pause: 'Ronde gepauzeerd', stop: 'Ronde gestopt', home: 'Terug naar station' }[action])
    this.kick()
  }

  async preset(type, name) {
    if (!this.connected) throw httpError(503, 'Robot niet verbonden')
    const cap = type === 'fan' ? 'FanSpeedControlCapability' : type === 'water' ? 'WaterUsageControlCapability' : null
    if (!cap || !this.presets[type].includes(name)) throw httpError(400, 'Onbekende stand')
    try { await this.api('robot/capabilities/' + cap + '/preset', { name }) } catch (e) { throw httpError(502, e.message) }
    this[type] = name
    this.kick()
  }

  async refresh() {
    this.metaAt = 0
    await this.loop()
  }

  kick() { clearTimeout(this.loopTimer); this.loopTimer = setTimeout(() => this.loop(), 600) }

  snapshot() {
    return {
      configured: this.configured, connected: this.connected, error: this.error,
      model: this.info ? [this.info.manufacturer, this.info.modelName].filter(Boolean).join(' ') : '',
      version: this.version?.release || '', updater: this.updater?.__class?.replace(/^Valetudo|State$/g, '') || '',
      status: this.status, battery: this.battery, fan: this.fan, water: this.water, attachments: this.attachments,
      presets: this.presets, maxIterations: this.maxIterations, segments: this.segments.map(s => ({ id: s.id, name: this.name(s.id), raw: s.name })).sort((a, b) => a.name.localeCompare(b.name, 'nl')), canRooms: this.has('MapSegmentationCapability'),
      consumables: this.consumables.map(c => ({ type: c.type, sub: c.subType, value: c.remaining?.value ?? null, unit: c.remaining?.unit || '' })),
      session: this.session && { at: this.session.at, rooms: this.session.rooms, source: this.session.source, seconds: this.elapsed(this.session), live: LIVE.includes(this.status?.value), m2: this.stats?.m2 ?? null, progress: this.progress() },
      pending: !!this.pending,
      mapVersion: this.mapVersion, mapError: this.mapError,
      position: this.map?.robot || null
    }
  }
}

const httpError = (status, message) => Object.assign(Error(message), { status })

module.exports = { Robot, httpError }
