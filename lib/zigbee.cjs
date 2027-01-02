'use strict'
// Zigbee2MQTT: één toevoegroute (ontwerp Zigbee). Eén duurzame MQTT-client, standaard uit (ZIGBEE2MQTT_ENABLED=true).
// De server bewaakt het aanmeldvenster: openen alleen op verzoek, maximaal 120 s, nooit verlengen of automatisch heropenen,
// sluiten bij eerste nieuwe aanmelding, stoppen, fout of tijdslimiet, en sluiting pas 'bevestigd' als bridge/info dat zegt.
// Alleen vijf topics lezen en één verzoektopic schrijven. Geen vrije publicatie, geen friendly_name of HA-wijzigingen.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const { Mqtt } = require('./mqtt.cjs')

const OPEN_SECONDS = 120
const IEEE = /^0x[0-9a-f]{16}$/i
const err = (status, message, code) => Object.assign(new Error(message), { status, code })

// Zelfde regels als server/protocol.mjs uit het ontwerppakket (en getest in test/zigbee.cjs).
function bridgeTopics(base = 'zigbee2mqtt') {
  if (typeof base !== 'string' || !base.trim() || /[+#\0]/.test(base) || base.split('/').includes('')) throw Error('Ongeldig MQTT-basistopic')
  const root = base + '/bridge/'
  return {
    info: root + 'info', devices: root + 'devices', state: root + 'state', event: root + 'event', response: root + 'response/permit_join',
    command(action, transaction) {
      if (!['open', 'close'].includes(action) || typeof transaction !== 'string' || !transaction.trim()) throw Error('Ongeldige opdracht')
      return { topic: root + 'request/permit_join', payload: JSON.stringify({ time: action === 'open' ? OPEN_SECONDS : 0, transaction }), options: { retain: false, qos: 0 } }
    }
  }
}
function acknowledgement(message, expected) {
  if (!expected || message?.transaction !== expected) return 'ignore'
  return message.status === 'ok' ? 'ok' : 'error'
}
function classify(event, known, retained = false) {
  const d = event?.data
  if (retained || typeof d?.ieee_address !== 'string' || !IEEE.test(d.ieee_address)) return null
  const address = d.ieee_address.toLowerCase()
  if (known.has(address)) return null
  if (event.type === 'device_joined') return { address, stage: 'joined' }
  if (event.type !== 'device_interview') return null
  if (d.status === 'started') return { address, stage: 'interview' }
  if (d.status === 'failed') return { address, stage: 'failed' }
  if (d.status !== 'successful') return null
  return { address, stage: d.supported === true ? 'supported' : d.supported === false ? 'unsupported' : 'verify' }
}

// Meetwaarden die standaard aan staan; batterij, signaal en spanning zijn optioneel.
const MEASURE = {
  temperature: 'Temperatuur', humidity: 'Luchtvochtigheid', pressure: 'Luchtdruk', atmospheric_pressure: 'Luchtdruk', carbon_dioxide: 'CO₂', illuminance: 'Lichtsterkte',
  pm25: 'Fijnstof', pm10: 'Fijnstof PM10', volatile_organic_compounds: 'VOC', volatile_organic_compounds_parts: 'VOC', power: 'Vermogen', energy: 'Energie',
  occupancy: 'Aanwezigheid', motion: 'Beweging', presence: 'Aanwezigheid', door: 'Deur', window: 'Raam', opening: 'Open of dicht', moisture: 'Vocht', smoke: 'Rook', gas: 'Gas', vibration: 'Trilling', carbon_monoxide: 'Koolmonoxide'
}
const OPTIONAL = { battery: 'Batterij', signal_strength: 'Signaalsterkte', voltage: 'Spanning' }
const CONTROL = { light: 'Lamp', switch: 'Schakelaar', cover: 'Rolluik of gordijn', climate: 'Thermostaat', fan: 'Ventilator', lock: 'Slot' }
const num = v => { const n = Number(v); return v !== '' && v !== null && Number.isFinite(n) ? n : null }
const clean = s => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim()

class Zigbee {
  constructor({ env = process.env, ha, store, dataDir, onChange = () => {} }) {
    this.enabled = String(env.ZIGBEE2MQTT_ENABLED || '').toLowerCase() === 'true'
    this.ha = ha; this.store = store; this.onChange = onChange
    this.base = env.ZIGBEE2MQTT_BASE_TOPIC || 'zigbee2mqtt'
    this.t = bridgeTopics(this.base)
    this.lockFile = path.join(dataDir, 'zigbee.lock')
    this.bridge = { state: 'unknown', info: null, devices: null }
    this.session = null
    this.mqttOpts = { host: env.MQTT_HOST || 'mosquitto', port: env.MQTT_PORT || 1883, username: env.MQTT_USERNAME || '', password: env.MQTT_PASSWORD || '', tls: String(env.MQTT_TLS || '').toLowerCase() === 'true', ca: env.MQTT_CA_FILE || '' }
    store.data.zigbee ||= {}
    store.data.zigbeePending ||= {}
    this.mqttEntry = null
  }
  start() {
    if (!this.enabled) return
    this.mqtt = new Mqtt({ ...this.mqttOpts, topics: [this.t.state, this.t.info, this.t.devices, this.t.event, this.t.response] })
    this.mqtt.on('message', (topic, payload, meta) => { try { this.message(topic, payload, meta) } catch {} })
    this.mqtt.on('offline', () => {
      this.bridge.state = 'unknown'; this.bridge.info = null
      const s = this.session
      if (s && ['pending'].includes(s.closeState)) s.closeState = 'unconfirmed'
      if (s && s.window === 'open') s.note = 'Verbinding met de broker verbroken. Sluiting niet bevestigd.'
      this.onChange()
    })
    this.mqtt.on('status', () => this.onChange())
    this.mqtt.start()
    this.haTimer = setInterval(() => this.recheckWaiting(), 2000)
  }
  stop() { this.mqtt?.stop(); clearInterval(this.haTimer); if (this.session) this.clearTimers(this.session) }
  // Herstelactie uit de app: direct opnieuw proberen te verbinden (opent nooit het netwerk).
  reconnect() { if (!this.enabled) throw err(404, 'Niet beschikbaar'); this.mqtt?.reconnect(); return this.status() }

  status() {
    const broker = !!this.mqtt?.connected
    return {
      enabled: this.enabled,
      bridge: !broker ? 'broker' : this.bridge.state === 'online' ? 'online' : this.bridge.state === 'offline' ? 'offline' : 'unknown',
      brokerError: broker ? '' : this.mqtt?.error || '',
      permitOpen: this.bridge.info?.permit_join === true,
      ready: broker && this.bridge.state === 'online' && !!this.bridge.info && Array.isArray(this.bridge.devices)
    }
  }

  // ---------- MQTT-berichten ----------
  message(topic, payload, { retain }) {
    let j = null
    try { j = JSON.parse(payload) } catch { j = null }
    if (topic === this.t.state) {
      const st = typeof j === 'object' && j ? j.state : String(payload).trim()
      this.bridge.state = st === 'online' ? 'online' : st === 'offline' ? 'offline' : 'unknown'
    } else if (topic === this.t.info && j && typeof j === 'object') {
      this.bridge.info = { permit_join: j.permit_join === true, permit_join_end: num(j.permit_join_end ?? j.permit_join_timeout_end) }
      this.onInfo()
    } else if (topic === this.t.devices && Array.isArray(j)) {
      this.bridge.devices = j.filter(d => d && typeof d.ieee_address === 'string')
      this.onDevices()
    } else if (topic === this.t.event && j && !retain) this.onEvent(j)
    else if (topic === this.t.response && j && !retain) this.onResponse(j)
    this.onChange()
  }

  onResponse(m) {
    const s = this.session
    if (!s) return
    const open = acknowledgement(m, s.openTx)
    if (open === 'ok') { s.openAck = true; this.onInfo() }
    else if (open === 'error') {
      s.window = 'failed'; s.error = 'Zigbee2MQTT kon het netwerk niet openen' + (typeof m.error === 'string' ? ': ' + clean(m.error).slice(0, 120) : '')
      clearTimeout(s.ackTimer)
      if (this.bridge.info?.permit_join) this.close('fout')
      else this.finishWindow()
    }
    const close = acknowledgement(m, s.closeTx)
    if (close === 'error') { s.closeState = 'unconfirmed'; s.note = 'Zigbee2MQTT meldt een fout bij sluiten. Controleer Zigbee2MQTT.' }
    else if (close === 'ok') this.onInfo()
  }

  onInfo() {
    const info = this.bridge.info
    if (!info) return
    const pj = info.permit_join === true
    // Na een herstart of verbindingsverlies: alleen een eigen, nog niet bevestigd gesloten venster sluiten.
    const rec = this.store.data.zigbeeOpen
    if (rec && (!this.session || this.session.id !== rec.sid || this.session.window !== 'open')) {
      if (!pj) { this.store.data.zigbeeOpen = null; this.store.save(); this.releaseLock(rec.sid) }
      else if (!this.session || this.session.id !== rec.sid || ['closing', 'failed', 'closed'].includes(this.session.window)) this.sendClose(rec)
    }
    const s = this.session
    if (!s) return
    if (s.window === 'opening' && s.openAck && pj) {
      clearTimeout(s.ackTimer)
      s.window = 'open'
      const end = info.permit_join_end
      s.endsAt = end ? (end > 1e12 ? end : end * 1000) : Date.now() + OPEN_SECONDS * 1000
      s.endsAt = Math.min(s.endsAt, Date.now() + OPEN_SECONDS * 1000)
      clearTimeout(s.deadline)
      s.deadline = setTimeout(() => { if (s.window === 'open') this.close('tijd') }, Math.max(0, s.endsAt - Date.now()) + 500)
    } else if (s.window === 'open' && !pj) {
      // Door Zigbee2MQTT zelf gesloten (tijd verlopen of extern): dat is een bevestigde sluiting.
      s.window = 'closed'; s.closeState = 'confirmed'; this.finishWindow()
    } else if (s.window === 'closing' && !pj) {
      s.window = 'closed'; s.closeState = 'confirmed'; this.finishWindow()
    }
  }

  onDevices() {
    const s = this.session
    if (s) for (const c of s.candidates.values()) this.support(c)
  }

  onEvent(e) {
    const s = this.session
    if (!s || !s.known) return
    const r = classify(e, s.known)
    if (!r) return
    const key = e.type + ':' + r.address + ':' + r.stage
    if (s.seen.has(key)) return
    s.seen.add(key)
    let c = s.candidates.get(r.address)
    if (!c) {
      if (s.candidates.size >= 8) return
      c = { ieee: r.address, id: crypto.createHash('sha256').update(s.id + r.address).digest('hex').slice(0, 12), stage: 'joined', joinedAt: Date.now(), interviewAt: null, haSince: null, def: null, ha: { state: 'idle' }, saved: false }
      s.candidates.set(r.address, c)
      this.pend(c)
      // Sluit het aanmeldvenster direct na de eerste bevestigde nieuwe aanmelding; blijf luisteren naar interviews.
      if (s.window === 'open' || s.window === 'opening') this.close('gevonden')
    }
    const order = { joined: 0, interview: 1, verify: 2, supported: 3, unsupported: 3, failed: 3 }
    if (r.stage === 'interview' || order[r.stage] >= order[c.stage]) c.stage = r.stage
    if (r.stage === 'interview') c.interviewAt ||= Date.now()
    const d = e.data?.definition
    if (d && typeof d === 'object') c.def = { vendor: clean(d.vendor).slice(0, 60), model: clean(d.model).slice(0, 60), description: clean(d.description).slice(0, 90) }
    this.support(c)
  }

  // Ondersteuning bevestigen met bridge/devices; pas daarna Home Assistant koppelen.
  support(c) {
    if (c.stage === 'verify' || c.stage === 'supported') {
      const d = (this.bridge.devices || []).find(x => x.ieee_address?.toLowerCase() === c.ieee)
      if (d) {
        if (d.definition) c.def = { vendor: clean(d.definition.vendor).slice(0, 60), model: clean(d.definition.model).slice(0, 60), description: clean(d.definition.description).slice(0, 90) }
        if (c.stage === 'verify') c.stage = d.supported === true ? 'supported' : d.supported === false || d.interview_completed && !d.definition ? 'unsupported' : 'verify'
        if (d.interview_state === 'FAILED' || d.interview_completed === false && d.interviewing === false && c.stage === 'verify') c.stage = 'failed'
      }
    }
    if (c.stage === 'supported') this.mapHa(c)
    this.persistPending(c)
  }

  // ---------- Home Assistant ----------
  async mqttActive() {
    if (this.mqttEntry && Date.now() - this.mqttEntry.at < 60000) return this.mqttEntry.ok
    let ok = null
    try { const list = await this.ha.send({ type: 'config_entries/get', domain: 'mqtt' }); ok = Array.isArray(list) && list.some(x => x.state === 'loaded') } catch { ok = null }
    this.mqttEntry = { at: Date.now(), ok }
    return ok
  }
  haDevices(ieee) {
    const want = 'zigbee2mqtt_' + ieee
    return [...(this.ha.devReg?.values() || [])].filter(d => d.identifiers.some(i => Array.isArray(i) && i[0] === 'mqtt' && String(i[1]).toLowerCase() === want))
  }
  entitiesOf(devId) {
    const out = []
    for (const id of this.ha.devEntities?.get(devId) || []) {
      const dom = id.split('.')[0], st = this.ha.states.get(id), a = st?.attributes || {}, cat = this.ha.entCat?.get(id)
      const cls = a.device_class || '', unit = a.unit_of_measurement || ''
      const lqi = /linkquality|lqi/i.test(id) || unit === 'lqi'
      let role = null, label = ''
      if (CONTROL[dom] && cat !== 'config') { role = 'control'; label = CONTROL[dom] }
      else if (dom === 'sensor' || dom === 'binary_sensor') {
        if (OPTIONAL[cls] || lqi) { role = 'optional'; label = lqi ? 'Signaalsterkte' : OPTIONAL[cls] }
        else if (cat) continue
        else if (MEASURE[cls]) { role = 'measure'; label = MEASURE[cls] }
        else if (dom === 'sensor' && unit) { role = 'other'; label = clean(a.friendly_name || id).slice(0, 40) }
      }
      if (!role) continue
      const raw = st?.state
      out.push({ id, role, label, unit, cls, domain: dom, value: raw === undefined || ['unavailable', 'unknown'].includes(raw) ? null : clean(raw).slice(0, 40), selected: role === 'measure' || role === 'control' })
    }
    const rank = { control: 0, measure: 1, other: 2, optional: 3 }
    return out.sort((x, y) => rank[x.role] - rank[y.role])
  }
  kindOf(list) {
    const doms = new Set(list.map(e => e.domain)), cls = new Set(list.map(e => e.cls))
    for (const d of ['light', 'switch', 'cover', 'climate', 'fan', 'lock']) if (doms.has(d)) return CONTROL[d]
    if (cls.has('temperature') && cls.has('humidity')) return 'Temperatuur en vocht'
    if (cls.has('occupancy') || cls.has('motion') || cls.has('presence')) return 'Bewegingssensor'
    if (cls.has('door') || cls.has('window') || cls.has('opening')) return 'Deur- of raamsensor'
    if (cls.has('moisture')) return 'Lekkagesensor'
    if (cls.has('carbon_dioxide')) return 'Luchtkwaliteit'
    if (cls.has('temperature')) return 'Temperatuursensor'
    return list.length ? 'Sensor' : 'Apparaat'
  }
  async mapHa(c, force) {
    if (c.ha.state === 'found' && !force) return
    if (c.ha.busy) return
    c.ha.busy = true
    try {
      const active = await this.mqttActive()
      const devs = this.haDevices(c.ieee)
      c.haSince ||= Date.now()
      if (active === false) c.ha = { state: 'no_mqtt' }
      else if (!devs.length) c.ha = { state: 'waiting' }
      else if (devs.length > 1 && !devs.some(d => d.id === c.ha.device)) c.ha = { state: 'choose', choices: devs.map(d => ({ id: d.id, name: clean(d.name).slice(0, 60), model: clean(d.model).slice(0, 60) })) }
      else {
        const dev = devs.find(d => d.id === c.ha.device) || devs[0]
        const ents = this.entitiesOf(dev.id)
        c.ha = { state: 'found', device: dev.id, area: dev.area, entities: ents, kind: this.kindOf(ents), choices: devs.length > 1 ? devs.map(d => ({ id: d.id, name: clean(d.name).slice(0, 60), model: clean(d.model).slice(0, 60) })) : undefined }
        if (!c.def) c.def = { vendor: clean(dev.manufacturer).slice(0, 60), model: clean(dev.model).slice(0, 60), description: '' }
      }
    } finally { c.ha.busy = false; this.onChange() }
  }
  recheckWaiting() {
    const s = this.session
    if (s) for (const c of s.candidates.values()) if (c.stage === 'supported' && ['waiting', 'no_mqtt'].includes(c.ha.state) && Date.now() - (c.haSince || 0) < 5 * 60000) this.mapHa(c)
  }

  // ---------- Sessie ----------
  lock(sid) {
    const data = JSON.stringify({ sid, pid: process.pid, host: os.hostname(), at: Date.now() })
    try { fs.writeFileSync(this.lockFile, data, { flag: 'wx' }); return true } catch (e) { if (e.code !== 'EEXIST') throw e }
    try {
      const cur = JSON.parse(fs.readFileSync(this.lockFile, 'utf8'))
      let alive = true
      if (cur.host === os.hostname()) { try { process.kill(cur.pid, 0) } catch { alive = false } }
      // Slot van een beëindigd proces of ouder dan 10 minuten (een venster duurt hooguit 2) mag worden overgenomen.
      if (cur.sid === sid || !alive || Date.now() - cur.at > 600000 || (cur.pid === process.pid && cur.host === os.hostname() && !this.active())) { fs.writeFileSync(this.lockFile, data); return true }
    } catch { fs.writeFileSync(this.lockFile, data); return true }
    return false
  }
  releaseLock(sid) {
    try { const cur = JSON.parse(fs.readFileSync(this.lockFile, 'utf8')); if (cur.sid === sid) fs.unlinkSync(this.lockFile) } catch {}
  }
  active() { const s = this.session; return !!s && (['opening', 'open', 'closing'].includes(s.window) || ['pending', 'unconfirmed'].includes(s.closeState)) }
  clearTimers(s) { clearTimeout(s.ackTimer); clearTimeout(s.deadline); clearTimeout(s.closeTimer) }

  startSession(owner) {
    if (!this.enabled) throw err(404, 'Niet beschikbaar')
    const st = this.status()
    if (st.bridge === 'broker') throw err(503, 'Geen verbinding met de MQTT-broker', 'broker')
    if (st.bridge !== 'online') throw err(503, 'Zigbee2MQTT is offline', 'offline')
    if (!st.ready) throw err(503, 'De status van Zigbee2MQTT is nog onbekend. Probeer het zo opnieuw.', 'unknown')
    if (this.active()) throw err(409, 'Er loopt al een zoeksessie', 'busy')
    if (this.bridge.info.permit_join) throw err(409, 'Het Zigbee-netwerk staat al open voor nieuwe apparaten. Sluit dat eerst in Zigbee2MQTT.', 'open')
    const sid = crypto.randomBytes(12).toString('hex')
    if (!this.lock(sid)) throw err(409, 'Een andere Sage Home-instantie zoekt al naar apparaten', 'busy')
    const s = this.session = {
      id: sid, owner, startedAt: Date.now(), window: 'opening', openAck: false, openTx: 'sage-open-' + crypto.randomBytes(6).toString('hex'), closeTx: null,
      closeState: 'none', endsAt: null, reason: '', error: '', note: '', candidates: new Map(), seen: new Set(),
      known: new Set(this.bridge.devices.map(d => d.ieee_address.toLowerCase()))
    }
    this.store.data.zigbeeOpen = { sid, at: Date.now() }
    this.store.save()
    const cmd = this.t.command('open', s.openTx)
    try { this.mqtt.publish(cmd.topic, cmd.payload) } catch (e) {
      this.session = null; this.store.data.zigbeeOpen = null; this.store.save(); this.releaseLock(sid); throw e
    }
    // Geen bevestiging binnen 10 s: controleer of het netwerk toch open staat en sluit het dan.
    s.ackTimer = setTimeout(() => {
      if (s.window !== 'opening') return
      s.window = 'failed'; s.error = 'Geen bevestiging van Zigbee2MQTT'
      if (this.bridge.info?.permit_join || !this.mqtt.connected) this.close('geen bevestiging')
      else this.finishWindow()
      this.onChange()
    }, 10000)
    this.onChange()
    return this.view(s)
  }

  sendClose(rec) {
    if (this.closingRec && Date.now() - this.closingRec < 5000) return
    this.closingRec = Date.now()
    // Eigen sessie nog in geheugen: via de normale sluitroute (met bevestiging). Anders (na herstart) alleen de opdracht.
    if (this.session && this.session.id === rec.sid) { this.session.closeState = 'unconfirmed'; return this.close('herstel') }
    const tx = 'sage-close-' + crypto.randomBytes(6).toString('hex')
    if (this.session && this.session.id === rec.sid) this.session.closeTx = tx
    const cmd = this.t.command('close', tx)
    try { this.mqtt.publish(cmd.topic, cmd.payload) } catch {}
  }

  close(reason) {
    const s = this.session
    if (!s) return
    s.reason ||= reason
    if (!['opening', 'open', 'failed'].includes(s.window) && s.closeState !== 'unconfirmed') return
    clearTimeout(s.deadline); clearTimeout(s.ackTimer)
    if (s.window !== 'failed') s.window = 'closing'
    s.closeTx = 'sage-close-' + crypto.randomBytes(6).toString('hex')
    const cmd = this.t.command('close', s.closeTx)
    try { this.mqtt.publish(cmd.topic, cmd.payload); s.closeState = 'pending' } catch { s.closeState = 'unconfirmed'; s.note = 'Geen verbinding met de broker. Sluiting niet bevestigd.' }
    clearTimeout(s.closeTimer)
    s.closeTimer = setTimeout(() => {
      if (s.closeState !== 'pending') return
      if (this.bridge.info && !this.bridge.info.permit_join && this.mqtt.connected) { s.closeState = 'confirmed'; if (s.window === 'closing') s.window = 'closed'; this.finishWindow() }
      else { s.closeState = 'unconfirmed'; s.note = 'Sluiting niet bevestigd door Zigbee2MQTT.' }
      this.onChange()
    }, 5000)
    this.onChange()
  }

  finishWindow() {
    const s = this.session
    if (!s) return
    this.clearTimers(s)
    if (s.window === 'closing') s.window = 'closed'
    if (s.closeState !== 'unconfirmed' && s.closeState !== 'pending') {
      if (s.closeState === 'none' && s.window !== 'failed') s.closeState = 'confirmed'
      if (this.store.data.zigbeeOpen?.sid === s.id) { this.store.data.zigbeeOpen = null; this.store.save() }
      this.releaseLock(s.id)
    }
  }

  own(owner, id) {
    const s = this.session
    if (!this.enabled) throw err(404, 'Niet beschikbaar')
    if (!s || s.id !== id) throw err(404, 'Sessie niet gevonden', 'gone')
    if (s.owner !== owner) throw err(403, 'Deze sessie is van een andere gebruiker')
    return s
  }
  get(owner, id) { return this.view(this.own(owner, id)) }
  // Stoppen is herhaalbaar en sluit alleen het eigen venster.
  stopSession(owner, id) {
    const s = this.own(owner, id)
    s.stopped = true
    if (['opening', 'open'].includes(s.window) || s.closeState === 'unconfirmed') this.close('gestopt')
    if (!this.active()) this.session = null
    return s === this.session ? this.view(s) : { id, window: s.window, closeState: s.closeState, done: true }
  }
  recheck(owner, id, cid, haDevice) {
    const s = this.own(owner, id)
    const c = [...s.candidates.values()].find(x => x.id === cid)
    if (!c) throw err(404, 'Apparaat niet gevonden')
    // Expliciete keuze uit de juiste Home Assistant-apparaten (alleen uit de aangeboden lijst).
    if (haDevice) { if (!c.ha.choices?.some(x => x.id === haDevice)) throw err(400, 'Onbekend Home Assistant-apparaat'); c.ha = { state: 'idle', device: haDevice, choices: c.ha.choices } }
    if (c.stage !== 'supported') this.support(c)
    else this.mapHa(c, true)
    return this.view(s)
  }

  view(s) {
    return {
      id: s.id, window: s.window, closeState: s.closeState, endsAt: s.endsAt, reason: s.reason, error: s.error, note: s.note, now: Date.now(),
      candidates: [...s.candidates.values()].map(c => this.cview(c))
    }
  }
  cview(c) {
    const h = c.ha || {}
    return {
      id: c.id, tail: c.ieee.slice(-4).toUpperCase(), stage: c.stage, saved: !!c.saved,
      vendor: c.def?.vendor || '', model: c.def?.model || '', description: c.def?.description || '',
      joinedAt: c.joinedAt, interviewAt: c.interviewAt, haSince: c.haSince,
      ha: { state: h.state || 'idle', area: h.area || '', kind: h.kind || '', choices: h.choices || [], device: h.device || '', entities: (h.entities || []).map(({ id, role, label, unit, cls, domain, value, selected }) => ({ id, role, label, unit, cls, domain, value, selected })) },
      existing: this.record(c.ieee) ? { name: this.record(c.ieee).name, areaId: this.record(c.ieee).areaId } : null
    }
  }

  // ---------- Opslag (dashboard, lokaal) ----------
  key(ieee) { return this.base + '|' + ieee }
  record(ieee) { return this.store.data.zigbee[this.key(ieee)] || null }
  pend(c) {
    const k = this.key(c.ieee)
    if (this.store.data.zigbee[k]) return
    this.store.data.zigbeePending[k] ||= { ieee: c.ieee, at: Date.now() }
    this.store.save()
  }
  persistPending(c) {
    const p = this.store.data.zigbeePending[this.key(c.ieee)]
    if (p && c.def) { p.def = c.def; p.stage = c.stage; this.store.save() }
  }
  pendingList() {
    if (!this.enabled) throw err(404, 'Niet beschikbaar')
    return Object.entries(this.store.data.zigbeePending).filter(([k]) => k.startsWith(this.base + '|')).map(([, p]) => ({
      id: crypto.createHash('sha256').update('p' + p.ieee).digest('hex').slice(0, 12), tail: p.ieee.slice(-4).toUpperCase(), vendor: p.def?.vendor || '', model: p.def?.model || '', description: p.def?.description || '', at: p.at
    }))
  }
  // Later opnieuw instellen: zonder het netwerk te openen, reset of verwijdering.
  async resume(pid) {
    const p = Object.values(this.store.data.zigbeePending).find(x => crypto.createHash('sha256').update('p' + x.ieee).digest('hex').slice(0, 12) === pid)
    if (!p) throw err(404, 'Apparaat niet gevonden')
    const d = (this.bridge.devices || []).find(x => x.ieee_address?.toLowerCase() === p.ieee)
    const c = { ieee: p.ieee, id: pid, stage: !d ? 'missing' : d.supported === true ? 'supported' : d.supported === false ? 'unsupported' : 'verify', def: p.def || null, ha: { state: 'idle' }, joinedAt: p.at }
    if (d?.definition) c.def = { vendor: clean(d.definition.vendor).slice(0, 60), model: clean(d.definition.model).slice(0, 60), description: clean(d.definition.description).slice(0, 90) }
    if (c.stage === 'supported') await this.mapHa(c, true)
    this.resumed = c
    return this.cview(c)
  }

  save(owner, id, body, pendingId) {
    let c
    if (pendingId) { c = this.resumed; if (!c || c.id !== pendingId) throw err(409, 'Controleer het apparaat eerst opnieuw') }
    else { const s = this.own(owner, id); c = [...s.candidates.values()].find(x => x.id === body?.candidate); if (!c) throw err(404, 'Apparaat niet gevonden') }
    if (c.stage !== 'supported') throw err(409, 'Dit apparaat is nog niet herkend of wordt niet ondersteund')
    if (body?.haDevice && c.ha.choices?.some(x => x.id === body.haDevice) && c.ha.device !== body.haDevice) { c.ha.device = body.haDevice; throw err(409, 'Controleer de gekozen Home Assistant-entiteiten opnieuw', 'recheck') }
    if (c.ha.state !== 'found') throw err(409, c.ha.state === 'choose' ? 'Kies eerst het juiste apparaat in Home Assistant' : 'Wachten op Home Assistant', 'ha')
    const name = clean(body?.name).slice(0, 40)
    if (!name) throw err(400, 'Geef het apparaat een naam')
    const areaId = typeof body?.areaId === 'string' ? body.areaId : ''
    if (!this.ha.areas?.has(areaId)) throw err(400, 'Kies een ruimte')
    const allowed = new Set(c.ha.entities.map(e => e.id))
    const ents = Array.isArray(body?.entities) ? body.entities : []
    if (ents.length > 30 || ents.some(e => typeof e !== 'string' || !allowed.has(e)) || new Set(ents).size !== ents.length) throw err(400, 'Ongeldige entiteiten voor dit apparaat')
    const k = this.key(c.ieee), cur = this.store.data.zigbee[k]
    const rec = { ieee: c.ieee, bridge: this.base, haDevice: c.ha.device, name, areaId, entities: ents, all: [...allowed], addedAt: cur?.addedAt || Date.now(), updatedAt: Date.now() }
    if (cur) {
      const same = cur.name === name && cur.areaId === areaId && JSON.stringify(cur.entities) === JSON.stringify(ents)
      if (same) { c.saved = true; return { ok: true, id: this.rid(c.ieee), areaId, repeat: true } }
      if (!body.replace) throw err(409, 'Dit apparaat staat al op het dashboard als “' + cur.name + '”. Vervangen?', 'exists')
    }
    this.store.data.zigbee[k] = rec
    delete this.store.data.zigbeePending[k]
    this.store.save()
    c.saved = true
    if (this.session && !this.active() && [...this.session.candidates.values()].every(x => x.saved)) this.session = null
    this.onChange()
    return { ok: true, id: this.rid(c.ieee), areaId }
  }
  rid(ieee) { return crypto.createHash('sha256').update('r' + ieee).digest('hex').slice(0, 12) }
  // Wijzigen: naam, ruimte, zichtbaarheid en volgorde (alleen in Sage Home).
  update(rid, body) {
    const [k, rec] = Object.entries(this.store.data.zigbee).find(([, r]) => this.rid(r.ieee) === rid) || []
    if (!rec) throw err(404, 'Apparaat niet gevonden')
    const name = body.name === undefined ? rec.name : clean(body.name).slice(0, 40)
    if (!name) throw err(400, 'Geef het apparaat een naam')
    const areaId = body.areaId === undefined ? rec.areaId : body.areaId
    if (!this.ha.areas?.has(areaId)) throw err(400, 'Kies een ruimte')
    const ents = body.entities === undefined ? rec.entities : body.entities
    const allowed = new Set(rec.all)
    if (!Array.isArray(ents) || ents.length > 30 || ents.some(e => typeof e !== 'string' || !allowed.has(e)) || new Set(ents).size !== ents.length) throw err(400, 'Ongeldige entiteiten voor dit apparaat')
    Object.assign(rec, { name, areaId, entities: ents, updatedAt: Date.now() })
    this.store.save(); this.onChange()
    return { ok: true }
  }

  // Momentopname voor de app: alleen wat de kaarten nodig hebben, met actuele waarden uit Home Assistant.
  snapshot() {
    if (!this.enabled) return { enabled: false }
    const devices = Object.values(this.store.data.zigbee).filter(r => r.bridge === this.base).map(r => {
      const all = r.all.map(id => {
        const st = this.ha.states.get(id), a = st?.attributes || {}, dom = id.split('.')[0], cls = a.device_class || ''
        const lqi = /linkquality|lqi/i.test(id) || a.unit_of_measurement === 'lqi'
        return { id, domain: dom, cls, unit: a.unit_of_measurement || '', label: CONTROL[dom] || MEASURE[cls] || (lqi ? 'Signaalsterkte' : OPTIONAL[cls]) || clean(a.friendly_name || id).slice(0, 40), value: !st || ['unavailable', 'unknown'].includes(st.state) ? null : clean(st.state).slice(0, 40) }
      })
      return { id: this.rid(r.ieee), name: r.name, areaId: r.areaId, entities: r.entities, all, addedAt: r.addedAt }
    })
    return { ...this.status(), devices, pending: Object.keys(this.store.data.zigbeePending).filter(k => k.startsWith(this.base + '|')).length }
  }
  // Voor gebruikers zonder beheerrol: alleen de toegevoegde apparaten (waarden in de kamer), geen netwerkstatus of open sessies.
  publicSnapshot() {
    if (!this.enabled) return { enabled: false }
    const { devices } = this.snapshot()
    return { enabled: true, devices }
  }
}

module.exports = { Zigbee, bridgeTopics, acknowledgement, classify }
