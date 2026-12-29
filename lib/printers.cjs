'use strict'
// 3D-printers: één samengestelde kaart per printer uit gekoppelde Home Assistant-entiteiten.
// De gebruiker kiest per veld een entiteit (instellingen); de server leest, normaliseert (public/printer.js) en voert
// alleen toegestane opdrachten uit (knop drukken van dezelfde printer), na controle van status en print-ID.
const Printer = require('../public/printer.js')

const FIELDS = ['state', 'printing', 'paused', 'event', 'name', 'jobId', 'progress', 'remaining', 'finish', 'completedAt', 'layer', 'layers', 'nozzle', 'bed', 'material', 'color', 'error']
const ACTIONS = ['pause', 'resume', 'stop']
const STATES = Object.keys(Printer.labels)
const ACTIVE = ['preparing', 'printing', 'paused', 'error']
const FIELD_DOMAIN = /^(sensor|binary_sensor|event|text|select|number|input_text|input_select|input_number|input_boolean)\.[a-z0-9_]{1,120}$/
// Voorstel voor ruwe statuswaarden; de gebruiker bevestigt de tabel in de instellingen (niets wordt stil aangenomen).
const SUGGEST_MAP = {
  idle: 'idle', ready: 'idle', standby: 'idle', free: 'idle', operational: 'idle',
  preparing: 'preparing', heating: 'preparing', prepare: 'preparing', busy: 'printing', printing: 'printing', running: 'printing',
  paused: 'paused', pausing: 'paused', pause: 'paused', error: 'error', failed: 'error', fault: 'error',
  finished: 'completed', finish: 'completed', complete: 'completed', completed: 'completed', done: 'completed',
  stopped: 'cancelled', stop: 'cancelled', cancelled: 'cancelled', canceled: 'cancelled', offline: 'offline'
}
const bad = msg => Object.assign(new Error(msg), { status: 400 })

function validate(list, ha) {
  if (!Array.isArray(list) || list.length > 5) throw bad('Ongeldige printers')
  const ids = new Set()
  return list.map(p => {
    if (!p || typeof p !== 'object') throw bad('Ongeldige printer')
    const id = String(p.id || '')
    if (!/^[a-z0-9_]{1,40}$/.test(id) || ids.has(id)) throw bad('Ongeldig printer-ID')
    ids.add(id)
    const name = String(p.name || '').trim().slice(0, 60) || '3D-printer'
    const areaId = typeof p.areaId === 'string' && /^[a-z0-9_]{0,80}$/.test(p.areaId) ? p.areaId : ''
    const fields = {}
    for (const [k, f] of Object.entries(p.fields || {})) {
      if (!FIELDS.includes(k) || !f || !f.id) continue
      if (!FIELD_DOMAIN.test(f.id)) throw bad('Ongeldige entiteit voor ' + k)
      if (k === 'event' && !f.id.startsWith('event.')) throw bad('Kies een gebeurtenis (event.*)')
      const out = { id: f.id }
      if (f.attribute) { if (!/^[a-z0-9_]{1,40}$/.test(f.attribute)) throw bad('Ongeldig attribuut'); out.attribute = f.attribute }
      if (f.factor !== undefined && f.factor !== null && f.factor !== '') { const x = Number(f.factor); if (!Number.isFinite(x) || x <= 0 || x > 1e6) throw bad('Ongeldige factor'); out.factor = x }
      fields[k] = out
    }
    if (!fields.state) throw bad('Kies minstens de status')
    const statusMap = {}
    for (const [raw, v] of Object.entries(p.statusMap || {})) {
      if (typeof raw !== 'string' || raw.length > 60 || !STATES.includes(v)) throw bad('Ongeldige statustabel')
      statusMap[raw] = v
    }
    if (Object.keys(statusMap).length > 40) throw bad('Statustabel te groot')
    const camera = typeof p.camera === 'string' && /^camera\.[a-z0-9_]{1,100}$/.test(p.camera) ? p.camera : ''
    // Opdrachten: alleen knoppen (button.press) van hetzelfde apparaat als de status, als Home Assistant dat weet.
    const actions = {}
    const dev = ha?.entDevice?.get(fields.state.id)
    for (const a of ACTIONS) {
      const b = p.actions?.[a]
      if (!b) continue
      if (typeof b !== 'string' || !/^button\.[a-z0-9_]{1,120}$/.test(b)) throw bad('Alleen knoppen (button.*) als opdracht')
      if (dev && ha.entDevice.get(b) && ha.entDevice.get(b) !== dev) throw bad('Knop hoort niet bij deze printer')
      actions[a] = b
    }
    return { id, name, areaId, auto: p.auto !== false, fields, statusMap, camera, actions }
  })
}

const iso = v => typeof v === 'string' && /T.*(Z|[+-]\d\d:\d\d)$/.test(v) ? Date.parse(v) : null
const COLOR = /^#[0-9a-f]{6}$/i
// Bestandsnaam leesbaar: map, extensies en slicer-achtervoegsels weg. Blijft gewone tekst (de app ontsnapt hem).
function objectName(file) {
  if (typeof file !== 'string' || !file.trim()) return null
  let n = file.split(/[\\/]/).pop().replace(/(\.gcode|\.3mf|\.bgcode|\.ufp)+$/i, '')
  n = n.replace(/^\d{4}-\d{4}-/, '').replace(/_plate\(\d+\).*$/i, '').replace(/_(PLA|PETG|ABS|ASA|TPU)_.*$/i, '').replace(/_/g, ' ').trim()
  return n.slice(0, 80) || null
}

class Printers {
  constructor(ha, store) { this.ha = ha; this.store = store; this.busy = new Set() }
  get list() { return this.store.data.printers || [] }
  jobs() { return (this.store.data.printJobs ||= {}) }

  // Ruwe invoer → genormaliseerd (Printer.read) plus binaire sensoren, gebeurtenis, schatting eindtijd en print-ID.
  input(cfg, now = Date.now()) {
    const st = this.ha.states, pick = {}
    for (const f of Object.values(cfg.fields)) if (st.has(f.id)) pick[f.id] = st.get(f.id)
    const r = Printer.read(pick, cfg)
    const on = k => cfg.fields[k] && st.get(cfg.fields[k].id)?.state === 'on'
    if (r.state !== 'offline') {
      if (on('paused')) r.state = 'paused'
      else if (on('printing') && ['idle', 'unknown', 'completed', 'cancelled'].includes(r.state)) r.state = 'printing'
    }
    const job = this.jobs()[cfg.id] || {}
    // Gebeurtenis (event.*): bevestigde einde-status. 'finished' telt alleen als hij na de start van deze print kwam.
    const ev = cfg.fields.event && st.get(cfg.fields.event.id)
    const evAt = ev ? iso(ev.state) ?? Date.parse(ev.last_changed) : null, evType = ev?.attributes?.event_type
    if (r.state !== 'offline' && !ACTIVE.includes(r.state) && evAt && now - evAt < 6 * 3600e3 && (!job.start || evAt >= job.start - 5000)) {
      if (evType === 'finished') { r.state = 'completed'; r.completedAt ??= evAt }
      else if (evType === 'stopped' && r.state !== 'completed') r.state = 'cancelled'
    }
    // Eindtijd: eenmalig per update van de resterende-tijd-sensor (last_updated + resterend), dan aftellen in de app.
    if (r.finish === null && r.remaining !== null && r.state === 'printing') {
      const src = st.get(cfg.fields.remaining.id), at = Date.parse(src?.last_updated || src?.last_changed)
      if (Number.isFinite(at)) r.finish = at + r.remaining * 60000
    }
    r.file = r.name; r.name = objectName(r.name)
    r.color = typeof r.color === 'string' && COLOR.test(r.color) ? r.color.toLowerCase() : null
    r.error = r.state === 'error' && typeof r.error === 'string' ? r.error.slice(0, 160) : null
    // Alleen opdrachten waarvan de knop er echt is en beschikbaar is.
    r.capabilities = ACTIONS.filter(a => cfg.actions[a] && st.has(cfg.actions[a]) && st.get(cfg.actions[a]).state !== 'unavailable')
    return r
  }

  // Print-ID en voltooid-tijdstip bijhouden (opgeslagen, dus ook na herstart gelijk). Geeft true als er iets wijzigde.
  track(cfg, r, now = Date.now()) {
    const jobs = this.jobs(), job = jobs[cfg.id] || {}
    let changed = false
    const active = ACTIVE.includes(r.state)
    // Nieuwe print, ook als einde en start tussen twee metingen vielen: ander bestand, of voortgang/laag die terugloopt.
    const back = job.active && ((Number.isFinite(r.progress) && Number.isFinite(job.progress) && r.progress < job.progress - 0.5) || (Number.isFinite(r.layer) && Number.isFinite(job.layer) && r.layer < job.layer))
    if (active && (!job.active || back || (r.file && job.file && r.file !== job.file))) {
      Object.assign(job, { active: true, start: now, file: r.file || null, completedAt: null, seen: r.jobId ? 'sensor' : 'start' }); changed = true
    } else if (active && !job.file && r.file) { job.file = r.file; changed = true }
    if (!active && job.active) { job.active = false; job.ended = now; changed = true }
    if (r.state === 'completed' && !job.completedAt) { job.completedAt = r.completedAt ?? now; changed = true }
    if (active) { job.progress = Number.isFinite(r.progress) ? r.progress : null; job.layer = Number.isFinite(r.layer) ? r.layer : null }
    jobs[cfg.id] = job
    // Print-ID: uit een sensor, anders printer + bestand + starttijd. Zonder bestandsnaam niet betrouwbaar → geen bediening.
    r.jobId = r.jobId ? String(r.jobId).slice(0, 120) : job.start && (r.file || job.file) ? cfg.id + ':' + (r.file || job.file) + ':' + job.start : null
    if (r.state === 'completed') r.completedAt = r.completedAt ?? job.completedAt
    return changed
  }

  snapshot(now = Date.now()) {
    let changed = false
    const out = this.list.map(cfg => {
      const r = this.input(cfg, now)
      changed = this.track(cfg, r, now) || changed
      const area = cfg.areaId && this.ha.areas.has(cfg.areaId) ? cfg.areaId : (this.ha.entityArea.get(cfg.fields.state.id) || '')
      const cam = cfg.camera && this.ha.states.get(cfg.camera)
      return {
        id: 'printer.' + cfg.id, key: cfg.id, kind: 'printer', name: cfg.name, auto: cfg.auto, areaSet: cfg.areaId,
        areaId: this.ha.areas.has(area) ? area : '_none', area: this.ha.areas.get(area) || '',
        state: r.state, progress: r.progress, remaining: r.remaining, finish: r.finish, completedAt: r.completedAt ?? null,
        object: r.name, layer: r.layer, layers: r.layers, nozzle: r.nozzle, bed: r.bed, material: typeof r.material === 'string' ? r.material.slice(0, 40) : null,
        color: r.color, error: r.error, jobId: r.jobId, actions: r.jobId ? r.capabilities : [],
        camera: cam ? cfg.camera : null
      }
    })
    if (changed) this.store.save()
    return out
  }

  // Opdracht: alleen pause/resume/stop, bevestigd, zelfde print, toegestaan in de huidige status, één tegelijk per printer.
  async command({ printer, action, jobId, confirmed }) {
    const cfg = this.list.find(p => 'printer.' + p.id === printer)
    if (!cfg) throw Object.assign(new Error('Printer niet gevonden'), { status: 404 })
    if (!ACTIONS.includes(action) || !cfg.actions[action]) throw Object.assign(new Error('Deze opdracht is niet ingesteld'), { status: 400 })
    if (this.busy.has(cfg.id)) throw Object.assign(new Error('Er loopt al een opdracht voor deze printer'), { status: 409 })
    this.busy.add(cfg.id)
    try {
      const current = () => { const r = this.input(cfg); this.track(cfg, r); return r }
      await Printer.command({ action, jobId, confirmed: confirmed === true, readCurrent: async () => current(), dispatch: () => this.ha.call('press', cfg.actions[action], {}, 'button') })
        .catch(e => { throw e.status ? e : Object.assign(e, { status: 409 }) })
      // Wachten op bevestiging van de printer zelf (geen herhaling, ook niet bij stoppen).
      const want = { pause: s => s === 'paused', resume: s => s === 'printing' || s === 'preparing', stop: s => !['printing', 'paused', 'preparing'].includes(s) }[action]
      const until = Date.now() + 20000
      while (Date.now() < until) { if (want(current().state)) return { ok: true }; await new Promise(r => setTimeout(r, 500)) }
      throw Object.assign(new Error('Geen bevestiging van de printer (time-out). Controleer de printer.'), { status: 504 })
    } finally { this.busy.delete(cfg.id) }
  }

  // Voorstel uit apparaatmetadata: entiteiten van het apparaat van een gekozen statussensor. De gebruiker bevestigt.
  suggest(stateId) {
    const ha = this.ha, dev = ha.entDevice?.get(stateId)
    const ents = dev ? ha.devEntities.get(dev) || [] : []
    const find = (re, dom = 'sensor') => ents.find(e => e.startsWith(dom + '.') && re.test(e)) || null
    const unitOf = id => ha.states.get(id)?.attributes?.unit_of_measurement
    const remaining = find(/remain|time_left|left_time/)
    const fields = {
      state: { id: stateId }, printing: find(/printing$/, 'binary_sensor'), paused: find(/paused$/, 'binary_sensor'), event: find(/print_event|event/, 'event'),
      name: find(/file|job_name|filename/), progress: find(/progress|percent/), remaining, layer: find(/current_layer|layer$/), layers: find(/total_layer/),
      nozzle: find(/nozzle_temp|hotend_temp|nozzle_temperature|extruder/), bed: find(/bed_temp/), material: find(/filament_type|material/), error: find(/error|pause_reason|print_error/)
    }
    const out = {}
    for (const [k, v] of Object.entries(fields)) if (v) out[k] = typeof v === 'string' ? { id: v } : v
    if (out.remaining) { const u = unitOf(out.remaining.id); out.remaining.factor = u === 'h' ? 60 : u === 's' ? 1 / 60 : 1 }
    if (out.progress && Number(ha.states.get(out.progress.id)?.state) <= 1 && unitOf(out.progress.id) !== '%') out.progress.factor = 100
    const btn = re => ents.find(e => e.startsWith('button.') && re.test(e)) || ''
    const camera = ents.find(e => e.startsWith('camera.')) || ''
    const raw = ha.states.get(stateId)?.state
    const statusMap = { ...SUGGEST_MAP }
    if (raw && !(raw in statusMap) && !['unknown', 'unavailable'].includes(raw)) statusMap[raw] = 'unknown'
    return { fields: out, actions: { pause: btn(/_pause$/), resume: btn(/_resume$/), stop: btn(/_stop$/) }, camera, statusMap, areaId: ha.entityArea.get(stateId) || '', name: (ha.states.get(stateId)?.attributes?.friendly_name || '').replace(/\s*(print)?\s*status$/i, '').trim() }
  }
}

module.exports = { Printers, validate, FIELDS, ACTIONS, SUGGEST_MAP, objectName }
