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
  // Week: zeven kalenderdagen tot en met vandaag (niet maandag–zondag); terugbladeren schuift zeven dagen.
  else if (period === 'week') { s.setDate(s.getDate() - 6 + offset * 7); e = new Date(s); e.setDate(e.getDate() + 7) }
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

const MONTHS_LONG = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december']
const hm = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
// Titel en datum zoals in het ontwerp: 'Vandaag' links, '14 juni · 15:30' rechts.
function heading(period, offset, s, e, now = new Date()) {
  if (period === 'live') return { title: 'Afgelopen uur', date: hm(s) + '–' + hm(e) }
  if (period === 'day') return { title: label('day', s, e), date: s.getDate() + ' ' + MONTHS_LONG[s.getMonth()] + (offset === 0 ? ' · ' + hm(now) : '') }
  if (period === 'week') return { title: offset === 0 ? 'Laatste 7 dagen' : 'Week', date: label('week', s, e) }
  if (period === 'month') return { title: offset === 0 ? 'Deze maand' : offset === -1 ? 'Vorige maand' : label('month', s, e), date: MONTHS_LONG[s.getMonth()] + ' ' + s.getFullYear() }
  return { title: offset === 0 ? 'Dit jaar' : offset === -1 ? 'Vorig jaar' : label('year', s, e), date: String(s.getFullYear()) }
}
// Tekst op de periodeknop bij terugbladeren: de concrete datum of het bereik, met jaartal bij een andere jaargang.
// Bij offset 0 toont de app de naam uit het menu (Live, Vandaag, Laatste 7 dagen, Deze maand, Dit jaar).
function pill(period, offset, s, e, now = new Date()) {
  if (!offset) return null
  const yr = d => d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : ''
  if (period === 'live') return s.getDate() + ' ' + MONTHS[s.getMonth()] + yr(s) + ' · ' + hm(s) + ' – ' + hm(e)
  if (period === 'day') return offset === -1 ? 'Gisteren' : DAYS[(s.getDay() + 6) % 7] + ' ' + s.getDate() + ' ' + MONTHS_LONG[s.getMonth()] + yr(s)
  if (period === 'week') { const last = new Date(+e - 864e5); return '7 dagen t/m ' + last.getDate() + ' ' + MONTHS[last.getMonth()] + yr(last) }
  if (period === 'month') return MONTHS_LONG[s.getMonth()] + ' ' + s.getFullYear()
  return String(s.getFullYear())
}
const PREV = { live: 'T.o.v. uur ervoor', day: 'T.o.v. gisteren', week: 'T.o.v. vorige week', month: 'T.o.v. vorige maand', year: 'T.o.v. vorig jaar' }
const POWER = { W: 1, kW: 1000, MW: 1e6 }
const FLOW = { 'm³/h': 1, 'm3/h': 1, 'm³/u': 1, 'L/h': .001, 'l/h': .001, 'L/min': .06, 'l/min': .06 }
const num = v => { const n = typeof v === 'number' ? v : typeof v === 'string' && /^[+-]?(\d+\.?\d*|\.\d+)$/.test(v.trim()) ? Number(v) : NaN; return Number.isFinite(n) ? n : null }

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
// Kostenbronnen: de kosten- en vergoedingsstatistiek uit de Energie-instellingen, of de kostensensor die Home Assistant
// zelf aanmaakt bij een prijs (<energiesensor>_cost / _compensation). Geen eigen tarieven.
function sources(prefs) {
  const src = { import: [], export: [], solar: [], gas: [], batteryIn: [], batteryOut: [], devices: [], cost: { import: [], export: [], gas: [] } }
  const cost = (list, stat, explicit, suffix) => list.push({ stat, cost: explicit || null, suffix })
  for (const s of prefs?.energy_sources || []) {
    if (s.type === 'grid') {
      for (const f of s.flow_from || []) if (f.stat_energy_from) { src.import.push(f.stat_energy_from); cost(src.cost.import, f.stat_energy_from, f.stat_cost, 'cost') }
      for (const f of s.flow_to || []) if (f.stat_energy_to) { src.export.push(f.stat_energy_to); cost(src.cost.export, f.stat_energy_to, f.stat_compensation, 'compensation') }
      if (s.stat_energy_from) { src.import.push(s.stat_energy_from); cost(src.cost.import, s.stat_energy_from, s.stat_cost, 'cost') }
      if (s.stat_energy_to) { src.export.push(s.stat_energy_to); cost(src.cost.export, s.stat_energy_to, s.stat_compensation, 'compensation') }
    } else if (s.type === 'solar' && s.stat_energy_from) src.solar.push(s.stat_energy_from)
    else if (s.type === 'gas' && s.stat_energy_from) { src.gas.push(s.stat_energy_from); cost(src.cost.gas, s.stat_energy_from, s.stat_cost, 'cost') }
    else if (s.type === 'battery') {
      if (s.stat_energy_to) src.batteryIn.push(s.stat_energy_to)
      if (s.stat_energy_from) src.batteryOut.push(s.stat_energy_from)
    }
  }
  for (const d of prefs?.device_consumption || []) if (d.stat_consumption) src.devices.push({ id: d.stat_consumption, name: d.name || '', rate: d.stat_rate || null, parent: d.included_in_stat || null })
  return src
}

const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d
const toMs = v => typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v)

class Energy {
  constructor(ha, store) { this.ha = ha; this.store = store; this.prefs = null; this.prefsAt = 0; this.cache = new Map() }

  async getPrefs() {
    if (this.prefs && Date.now() - this.prefsAt < 600000) return this.prefs
    try { this.prefs = await this.ha.send({ type: 'energy/get_prefs' }) }
    catch (e) { if (/not.?found|no.?prefs/i.test(e.message)) this.prefs = {}; else throw e }
    this.prefsAt = Date.now()
    return this.prefs
  }

  // Kosten-ID per bron: expliciete statistiek, anders de sensor die HA zelf aanmaakt. null = onbekend.
  costIds(list) {
    return list.map(c => c.cost || (c.stat.startsWith('sensor.') && this.ha.states.has(c.stat + '_' + c.suffix) ? c.stat + '_' + c.suffix : null))
  }
  async stats(ids, s, e, period, types = ['change']) {
    if (!ids.length) return {}
    return await this.ha.send({ type: 'recorder/statistics_during_period', start_time: s.toISOString(), end_time: e.toISOString(), statistic_ids: ids, period, types, units: { energy: 'kWh', volume: 'm³' } }) || {}
  }
  // Som van 'change' over statistieken; null als er voor geen enkele statistiek rijen zijn (onbekend ≠ 0).
  static total(stats, ids) {
    let seen = false, sum = 0
    for (const id of ids) for (const r of stats[id] || []) if (typeof r.change === 'number') { seen = true; sum += r.change }
    return seen ? round(sum, 3) : null
  }
  // Grootste actuele verbruikers: gemeten vermogen (stat_rate of een vermogenssensor op hetzelfde apparaat).
  // Groepen die andere apparaten bevatten (included_in_stat) vallen weg, zodat niets dubbel telt.
  powerNow(src) {
    const parents = new Set(src.devices.map(d => d.parent).filter(Boolean))
    const seen = new Set(), out = []
    for (const d of src.devices) {
      if (parents.has(d.id)) continue
      let id = d.rate && this.ha.states.has(d.rate) ? d.rate : null
      if (!id) {
        const sib = this.ha.devEntities?.get(this.ha.entDevice?.get(d.id)) || []
        id = sib.find(x => { const st = this.ha.states.get(x); return x.startsWith('sensor.') && st?.attributes?.device_class === 'power' && POWER[st.attributes.unit_of_measurement] }) || null
      }
      if (!id || seen.has(id)) continue
      const st = this.ha.states.get(id), v = num(st?.state), f = POWER[st?.attributes?.unit_of_measurement]
      if (v === null || !f || v < 0) continue
      seen.add(id)
      const en = this.ha.states.get(d.id)
      out.push({ id, name: d.name || en?.attributes?.friendly_name || st.attributes.friendly_name || d.id, area: this.ha.areaName?.(d.id) || '', w: Math.round(v * f) })
    }
    return out.filter(x => x.w > 0).sort((a, b) => b.w - a.w).slice(0, 6)
  }
  // Minuutgemiddelden uit de geschiedenis van één sensor (stapfunctie). Onbeschikbaar of geen meting = hiaat (null).
  async minutes(id, factors, s, e) {
    const st = id && this.ha.states.get(id)
    const f = st && factors[st.attributes?.unit_of_measurement]
    const n = Math.round((e - s) / 6e4), out = Array(n).fill(null)
    if (!f) return { values: out, ok: false }
    let rows = []
    try {
      const r = await this.ha.send({ type: 'history/history_during_period', start_time: s.toISOString(), end_time: e.toISOString(), entity_ids: [id], minimal_response: true, no_attributes: true, include_start_time_state: true, significant_changes_only: false })
      rows = (r?.[id] || []).map(x => ({ t: toMs(x.lu ?? x.last_updated ?? x.last_changed), v: num(x.s ?? x.state) }))
    } catch { return { values: out, ok: false } }
    rows.sort((a, b) => a.t - b.t)
    for (let i = 0; i < n; i++) {
      const a = +s + i * 6e4, b = a + 6e4
      if (a >= Date.now()) break
      let acc = 0, dur = 0
      for (let j = 0; j < rows.length; j++) {
        const from = Math.max(a, rows[j].t), to = Math.min(b, j + 1 < rows.length ? rows[j + 1].t : Math.min(b, Date.now()))
        if (to <= from || rows[j].v === null) continue
        acc += rows[j].v * (to - from); dur += to - from
      }
      out[i] = dur >= 3e4 ? round(acc / dur * f, 4) : null
    }
    return { values: out, ok: true }
  }
  async live(src, offset = 0) {
    if (!this.ha.connected) throw Object.assign(Error('Home Assistant is niet verbonden'), { status: 503 })
    const e = new Date(Math.ceil(Date.now() / 6e4) * 6e4 + offset * 36e5), s = new Date(+e - 36e5)
    const sens = this.store?.data?.settings?.sensors || {}
    const [pw, sol, flow] = await Promise.all([this.minutes(sens.power, POWER, s, e), this.minutes(sens.solar, POWER, s, e), this.minutes(sens.gasFlow, FLOW, s, e)])
    // Totalen uit de 5-minutenstatistieken van de energiebronnen (nooit losse vermogensmetingen optellen).
    const ci = this.costIds(src.cost.import), ce = this.costIds(src.cost.export), cg = this.costIds(src.cost.gas)
    const five = new Date(Math.floor(+s / 3e5) * 3e5)
    const ids = [...new Set([...src.import, ...src.export, ...src.solar, ...src.gas, ...ci, ...ce, ...cg].filter(Boolean))]
    const st = await this.stats(ids, five, e, '5minute')
    const prevGas = src.gas.length ? await this.stats(src.gas, new Date(+five - 36e5), five, '5minute') : {}
    const gasBuckets = []
    if (!flow.ok) for (let t = +five; t < +e; t += 3e5) {
      const rows = src.gas.flatMap(id => (st[id] || []).filter(r => toMs(r.start) === t && typeof r.change === 'number'))
      gasBuckets.push({ start: t, label: hm(new Date(t)), gas: rows.length ? round(rows.reduce((a, r) => a + r.change, 0), 4) : null })
    }
    const list = pw.values.map((v, i) => ({ start: +s + i * 6e4, label: hm(new Date(+s + i * 6e4)), usage: v === null ? null : round(v / 1000, 3), solar: sol.values[i] === null ? null : round(sol.values[i] / 1000, 3), gas: flow.ok ? flow.values[i] : undefined }))
    return this.finish(src, st, prevGas, { period: 'live', offset, s, e, list, gasList: flow.ok ? null : gasBuckets, unit: { elec: 'kW', gas: flow.ok ? 'm³/u' : 'm³' }, elecLive: pw.ok || sol.ok, ci, ce, cg })
  }
  // Totalen, kosten en gasvergelijking; gedeeld door Live en de kalenderperioden.
  finish(src, st, prevGas, o) {
    const imp = Energy.total(st, src.import), exp = Energy.total(st, src.export), sol = Energy.total(st, src.solar), gas = Energy.total(st, src.gas)
    const usage = imp === null && sol === null ? null : round(Math.max(0, (imp || 0) + (sol || 0) - (exp || 0)), 3)
    let cost = null, costNote = ''
    if (!src.import.length) costNote = ''
    else if (o.ci.some(x => !x)) costNote = 'Geen prijs voor stroom ingesteld in Home Assistant'
    else if (src.export.length && o.ce.some(x => !x)) costNote = 'Geen terugleververgoeding ingesteld in Home Assistant'
    else { const a = Energy.total(st, o.ci), b = src.export.length ? Energy.total(st, o.ce) : 0; cost = a === null ? null : round(a - (b || 0), 2); if (cost === null) costNote = 'Nog geen kostengegevens' }
    let gasCost = null, gasCostNote = ''
    if (src.gas.length) {
      if (o.cg.some(x => !x)) gasCostNote = 'Geen gasprijs ingesteld in Home Assistant'
      else { gasCost = Energy.total(st, o.cg); if (gasCost !== null) gasCost = round(gasCost, 2); else gasCostNote = 'Nog geen kostengegevens' }
    }
    const gasPrev = src.gas.length ? Energy.total(prevGas, src.gas) : null
    const head = heading(o.period, o.offset, o.s, o.e)
    return {
      period: o.period, offset: o.offset, label: head.title, title: head.title, date: head.date, pill: pill(o.period, o.offset, o.s, o.e), prevLabel: PREV[o.period], start: +o.s, end: +o.e,
      configured: { grid: src.import.length > 0, solar: src.solar.length > 0, gas: src.gas.length > 0, battery: src.batteryIn.length + src.batteryOut.length > 0, gasFlow: o.unit?.gas === 'm³/u', elecLive: o.elecLive !== false },
      unit: o.unit, buckets: o.list, gasBuckets: o.gasList || null,
      // Zelf gebruikt alleen met een teruglevermeting: zonder weten we niet wat er het net op ging.
      totals: { usage, import: imp, export: exp, solar: sol, gas, cost, gasCost, selfUsed: sol === null || !src.export.length || exp === null ? null : round(Math.max(0, sol - exp), 3) },
      gasPrev, costNote, gasCostNote, power: this.powerNow(src), future: o.offset === 0
    }
  }

  async report(period = 'day', offset = 0) {
    offset = Math.trunc(Number(offset) || 0)
    if (period === 'live') {
      // Terugbladeren per uur, zolang Home Assistant de korte geschiedenis bewaart (standaard 10 dagen).
      if (offset > 0 || offset < -240) throw Object.assign(Error('Ongeldige periode'), { status: 400 })
      const key = 'live:' + offset, hit = this.cache.get(key)
      if (hit && Date.now() - hit.at < (offset === 0 ? 20000 : 300000)) return hit.data
      const data = await this.live(sources(await this.getPrefs()), offset)
      this.cache.set(key, { at: Date.now(), data })
      if (this.cache.size > 50) this.cache.delete(this.cache.keys().next().value)
      return data
    }
    if (!PERIODS[period]) throw Object.assign(Error('Onbekende periode'), { status: 400 })
    if (offset > 0 || offset < -400) throw Object.assign(Error('Ongeldige periode'), { status: 400 })
    if (!this.ha.connected) throw Object.assign(Error('Home Assistant is niet verbonden'), { status: 503 })
    const key = period + ':' + offset
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < (offset === 0 ? 60000 : 900000)) return hit.data
    const src = sources(await this.getPrefs())
    const [s, e] = range(period, offset)
    const base = { period, offset, label: label(period, s, e), configured: { grid: src.import.length > 0, solar: src.solar.length > 0, gas: src.gas.length > 0, battery: src.batteryIn.length + src.batteryOut.length > 0 } }
    const ids = [...new Set([...src.import, ...src.export, ...src.solar, ...src.gas, ...src.batteryIn, ...src.batteryOut, ...src.devices.map(d => d.id)])]
    if (!ids.length) return { ...base, title: base.label, date: '', empty: true, buckets: [], totals: {}, devices: [], power: [] }
    const ci = this.costIds(src.cost.import), ce = this.costIds(src.cost.export), cg = this.costIds(src.cost.gas)
    const stats = await this.stats([...new Set([...ids, ...ci, ...ce, ...cg].filter(Boolean))], s, e, PERIODS[period])
    // Gas: zelfde verstreken tijd in de vorige periode (lopende periode) of de hele vorige periode.
    let prevGas = {}
    if (src.gas.length) {
      // Uurstatistieken lopen tot het laatste volle uur; dezelfde grens in de vorige periode (uur, of dag voor een jaar).
      const [ps] = range(period, offset - 1), upto = Math.min(Math.floor(Date.now() / 36e5) * 36e5, +e) - s
      prevGas = await this.stats(src.gas, ps, new Date(Math.min(+ps + upto, +s)), period === 'year' ? 'day' : 'hour')
    }
    const list = buckets(period, s, e)
    const index = new Map(list.map((b, i) => [b.start, i]))
    const sum = (group, field) => {
      for (const id of group) for (const row of stats[id] || []) {
        const i = index.get(toMs(row.start))
        if (i !== undefined && typeof row.change === 'number') list[i][field] = (list[i][field] || 0) + row.change
      }
    }
    sum(src.import, 'import'); sum(src.export, 'export'); sum(src.solar, 'solar'); sum(src.gas, 'gas'); sum(src.batteryIn, 'batteryIn'); sum(src.batteryOut, 'batteryOut')
    // Verbruik = van het net + zelf opgewekt − teruggeleverd (+ accu-saldo). Geen meting = null (hiaat), echte nul = 0.
    for (const b of list) {
      const any = ['import', 'solar', 'export', 'batteryIn', 'batteryOut'].some(f => b[f] !== undefined)
      b.usage = any ? round(Math.max(0, (b.import || 0) + (b.solar || 0) - (b.export || 0) + (b.batteryOut || 0) - (b.batteryIn || 0))) : null
      for (const f of ['import', 'export', 'solar', 'gas']) b[f] = b[f] === undefined ? null : round(b[f], 3)
      delete b.batteryIn; delete b.batteryOut
    }
    const data = { ...this.finish(src, stats, prevGas, { period, offset, s, e, list, unit: { elec: 'kWh', gas: 'm³' }, ci, ce, cg }), devices: src.devices.map(d => ({ id: d.id, name: d.name || this.ha.states.get(d.id)?.attributes?.friendly_name || d.id, kwh: Energy.total(stats, [d.id]) })).filter(d => d.kwh > 0) }
    this.cache.set(key, { at: Date.now(), data })
    if (this.cache.size > 50) this.cache.delete(this.cache.keys().next().value)
    return data
  }
}

module.exports = { Energy, range, sources, heading, pill }
