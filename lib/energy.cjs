'use strict'
// Energiestatistieken uit Home Assistant: dezelfde bronnen als het Energie-dashboard
// (energy/get_prefs) en de langetermijnstatistieken (recorder/statistics_during_period).

const PERIODS = { day: 'hour', week: 'day', month: 'day', year: 'month' }
const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const DAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']

// Begin en eind van de periode in de lokale tijdzone van de server (TZ).
function range(period, offset, now = new Date()) {
  const s = new Date(now)
  s.setHours(0, 0, 0, 0)
  let e
  if (period === 'day') { s.setDate(s.getDate() + offset); e = new Date(s); e.setDate(e.getDate() + 1) }
  else if (period === 'week') { s.setDate(s.getDate() - ((s.getDay() + 6) % 7) + offset * 7); e = new Date(s); e.setDate(e.getDate() + 7) }
  else if (period === 'month') { s.setDate(1); s.setMonth(s.getMonth() + offset); e = new Date(s); e.setMonth(e.getMonth() + 1) }
  else { s.setMonth(0, 1); s.setFullYear(s.getFullYear() + offset); e = new Date(s); e.setFullYear(e.getFullYear() + 1) }
  return [s, e]
}

function label(period, s, e) {
  const today = range('day', 0)[0]
  if (period === 'day') {
    const diff = Math.round((s - today) / 864e5)
    return diff === 0 ? 'Vandaag' : diff === -1 ? 'Gisteren' : DAYS[(s.getDay() + 6) % 7] + ' ' + s.getDate() + ' ' + MONTHS[s.getMonth()]
  }
  if (period === 'week') { const last = new Date(e - 864e5); return s.getDate() + ' ' + MONTHS[s.getMonth()] + ' – ' + last.getDate() + ' ' + MONTHS[last.getMonth()] }
  if (period === 'month') return MONTHS[s.getMonth()][0].toUpperCase() + MONTHS[s.getMonth()].slice(1) + ' ' + s.getFullYear()
  return String(s.getFullYear())
}

function buckets(period, s, e) {
  const out = []
  const d = new Date(s)
  while (d < e) {
    const start = new Date(d)
    if (period === 'day') { out.push({ start: +start, label: String(d.getHours()) }); d.setHours(d.getHours() + 1) }
    else if (period === 'year') { out.push({ start: +start, label: MONTHS[d.getMonth()] }); d.setMonth(d.getMonth() + 1) }
    else { out.push({ start: +start, label: period === 'week' ? DAYS[(d.getDay() + 6) % 7] : String(d.getDate()) }); d.setDate(d.getDate() + 1) }
  }
  return out
}

// Bronnen uit de Energie-instellingen van Home Assistant.
function sources(prefs) {
  const src = { import: [], export: [], solar: [], gas: [], batteryIn: [], batteryOut: [], devices: [] }
  for (const s of prefs?.energy_sources || []) {
    if (s.type === 'grid') {
      for (const f of s.flow_from || []) if (f.stat_energy_from) src.import.push(f.stat_energy_from)
      for (const f of s.flow_to || []) if (f.stat_energy_to) src.export.push(f.stat_energy_to)
      if (s.stat_energy_from) src.import.push(s.stat_energy_from)
      if (s.stat_energy_to) src.export.push(s.stat_energy_to)
    } else if (s.type === 'solar' && s.stat_energy_from) src.solar.push(s.stat_energy_from)
    else if (s.type === 'gas' && s.stat_energy_from) src.gas.push(s.stat_energy_from)
    else if (s.type === 'battery') {
      if (s.stat_energy_to) src.batteryIn.push(s.stat_energy_to)
      if (s.stat_energy_from) src.batteryOut.push(s.stat_energy_from)
    }
  }
  for (const d of prefs?.device_consumption || []) if (d.stat_consumption) src.devices.push({ id: d.stat_consumption, name: d.name || '' })
  return src
}

const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d
const toMs = v => typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v)

class Energy {
  constructor(ha) { this.ha = ha; this.prefs = null; this.prefsAt = 0; this.cache = new Map() }

  async getPrefs() {
    if (this.prefs && Date.now() - this.prefsAt < 600000) return this.prefs
    try { this.prefs = await this.ha.send({ type: 'energy/get_prefs' }) }
    catch (e) { if (/not.?found|no.?prefs/i.test(e.message)) this.prefs = {}; else throw e }
    this.prefsAt = Date.now()
    return this.prefs
  }

  async report(period = 'day', offset = 0) {
    if (!PERIODS[period]) throw Object.assign(Error('Onbekende periode'), { status: 400 })
    offset = Math.trunc(Number(offset) || 0)
    if (offset > 0 || offset < -400) throw Object.assign(Error('Ongeldige periode'), { status: 400 })
    if (!this.ha.connected) throw Object.assign(Error('Home Assistant is niet verbonden'), { status: 503 })
    const key = period + ':' + offset
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < (offset === 0 ? 60000 : 900000)) return hit.data
    const src = sources(await this.getPrefs())
    const [s, e] = range(period, offset)
    const base = { period, offset, label: label(period, s, e), configured: { grid: src.import.length > 0, solar: src.solar.length > 0, gas: src.gas.length > 0, battery: src.batteryIn.length + src.batteryOut.length > 0 } }
    const ids = [...new Set([...src.import, ...src.export, ...src.solar, ...src.gas, ...src.batteryIn, ...src.batteryOut, ...src.devices.map(d => d.id)])]
    if (!ids.length) return { ...base, empty: true, buckets: [], totals: {}, devices: [] }
    const stats = await this.ha.send({ type: 'recorder/statistics_during_period', start_time: s.toISOString(), end_time: e.toISOString(), statistic_ids: ids, period: PERIODS[period], types: ['change'], units: { energy: 'kWh', volume: 'm³' } }) || {}
    const list = buckets(period, s, e)
    const index = new Map(list.map((b, i) => [b.start, i]))
    const sum = (group, field) => {
      for (const id of group) for (const row of stats[id] || []) {
        const i = index.get(toMs(row.start))
        if (i !== undefined && typeof row.change === 'number') list[i][field] = (list[i][field] || 0) + row.change
      }
    }
    sum(src.import, 'import'); sum(src.export, 'export'); sum(src.solar, 'solar'); sum(src.gas, 'gas'); sum(src.batteryIn, 'batteryIn'); sum(src.batteryOut, 'batteryOut')
    const totals = {}
    for (const f of ['import', 'export', 'solar', 'gas', 'batteryIn', 'batteryOut']) totals[f] = round(list.reduce((a, b) => a + (b[f] || 0), 0))
    // Verbruik = van het net + zelf opgewekt − teruggeleverd (+ accu-saldo).
    for (const b of list) {
      b.usage = round(Math.max(0, (b.import || 0) + (b.solar || 0) - (b.export || 0) + (b.batteryOut || 0) - (b.batteryIn || 0)))
      for (const f of ['import', 'export', 'solar', 'gas']) if (b[f] !== undefined) b[f] = round(b[f])
      delete b.batteryIn; delete b.batteryOut
    }
    totals.usage = round(list.reduce((a, b) => a + b.usage, 0))
    totals.selfUsed = round(Math.max(0, totals.solar - totals.export))
    totals.selfShare = totals.usage > 0 ? Math.round(Math.min(1, totals.selfUsed / totals.usage) * 100) : null
    const devices = src.devices.map(d => {
      const st = this.ha.states.get(d.id)
      return { id: d.id, name: d.name || st?.attributes?.friendly_name || d.id, kwh: round((stats[d.id] || []).reduce((a, r) => a + (typeof r.change === 'number' ? r.change : 0), 0)) }
    }).filter(d => d.kwh > 0).sort((a, b) => b.kwh - a.kwh).slice(0, 8)
    const data = { ...base, buckets: list, totals, devices, future: offset === 0 }
    this.cache.set(key, { at: Date.now(), data })
    if (this.cache.size > 50) this.cache.delete(this.cache.keys().next().value)
    return data
  }
}

module.exports = { Energy, range, sources }
