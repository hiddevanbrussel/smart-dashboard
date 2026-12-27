'use strict'
// Gezinsagenda: leest afspraken via calendar.get_events (alleen lezen). Agenda-inhoud komt nooit in logs.

const DATE = /^\d{4}-\d\d-\d\d$/

// Kalenderdag rekenen op de middag (UTC), zodat zomer- en wintertijd nooit een dag verschuiven.
function addDate(date, delta) {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + delta)
  return d.toISOString().slice(0, 10)
}
const mondayOf = date => addDate(date, -((new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7))

// Verschil tussen lokale wandklok in 'zone' en UTC, in minuten, op tijdstip ms.
function offsetAt(ms, zone) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, x.value]))
  return Math.round((Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms) / 60000)
}
// Lokale middernacht van 'date' in 'zone' als ISO met offset (bijv. 2027-03-29T00:00:00+02:00).
function midnight(date, zone) {
  const guess = Date.parse(date + 'T00:00:00Z')
  let off = offsetAt(guess, zone)
  off = offsetAt(guess - off * 60000, zone)
  const sign = off < 0 ? '-' : '+', a = Math.abs(off)
  return date + 'T00:00:00' + sign + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0')
}
function today(zone, ms = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]))
  return p.year + '-' + p.month + '-' + p.day
}

// Magister-rooster (zoals de integratie het in de beschrijving zet): "Soort: Les", "Status: Vervallen …", "Vak: …".
// Alleen een herkenbare les wordt een les; al het andere (toets, ouderavond, vakantie) blijft een gewone afspraak.
function magister(raw) {
  const d = typeof raw.description === 'string' ? raw.description : ''
  const get = k => (d.match(new RegExp('^' + k + ':[ \\t]*(.+)$', 'mi')) || [])[1]?.trim() || ''
  if (get('Soort').toLowerCase() !== 'les') return {}
  const vak = get('Vak')
  return { kind: 'lesson', cancelled: /^vervallen/i.test(get('Status')), subject: vak ? vak[0].toUpperCase() + vak.slice(1) : '' }
}

const stamp = v => typeof v === 'string' ? v : v && typeof v === 'object' ? (v.dateTime || v.date || '') : ''
const text = (v, n) => typeof v === 'string' ? v.slice(0, n) : ''

// Eén bron → nette afspraken. De beschrijving gaat niet naar de browser, alleen wat eruit is afgeleid.
function normalise(rows, type) {
  const out = []
  for (const raw of Array.isArray(rows) ? rows : []) {
    const start = stamp(raw.start), end = stamp(raw.end)
    if (!start || !end) continue
    const e = { start, end, summary: text(raw.summary, 200), location: text(raw.location, 120) }
    if (type === 'magister') Object.assign(e, magister(raw))
    out.push(e)
  }
  return out
}

class Agenda {
  constructor(ha, settings) {
    this.ha = ha
    this.settings = settings
    this.cache = new Map()
    this.rev = 0
    // Een wijziging van een kalender (status) of van de instellingen maakt de cache ongeldig.
    ha.on?.('change', id => { if (typeof id === 'string' && id.startsWith('calendar.')) this.invalidate() })
  }
  invalidate() { this.cache.clear(); this.rev++ }
  zone() { return this.ha.config?.time_zone || 'Europe/Amsterdam' }

  async week(from) {
    if (!DATE.test(from || '') || Number.isNaN(Date.parse(from + 'T12:00:00Z'))) throw Object.assign(new Error('Ongeldige datum'), { status: 400 })
    const zone = this.zone(), monday = mondayOf(from)
    const configs = (this.settings().calendars || []).filter(c => c.id.startsWith('calendar.'))
    const key = monday + '|' + zone + '|' + JSON.stringify(configs)
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < 5 * 60000) return hit.data
    const start = midnight(monday, zone), end = midnight(addDate(monday, 7), zone)
    // Per bron apart: één onbereikbare kalender laat de andere staan.
    const sources = await Promise.all(configs.map(async c => {
      try {
        const r = await this.ha.send({ type: 'call_service', domain: 'calendar', service: 'get_events', target: { entity_id: c.id }, service_data: { start_date_time: start, end_date_time: end }, return_response: true })
        const rows = r?.response?.[c.id]?.events
        if (!Array.isArray(rows)) return { id: c.id, error: 'Geen kalendergegevens' }
        return { id: c.id, events: normalise(rows, c.type) }
      } catch {
        return { id: c.id, error: 'Niet bereikbaar' }
      }
    }))
    const data = { monday, zone, today: today(zone), sources }
    // Alleen bewaren als alles lukte; bij uitval meteen opnieuw proberen bij de volgende vraag.
    if (sources.every(s => !s.error)) {
      this.cache.set(key, { at: Date.now(), data })
      if (this.cache.size > 12) this.cache.delete(this.cache.keys().next().value)
    }
    return data
  }
}

module.exports = { Agenda, addDate, mondayOf, midnight, magister, normalise, today }
