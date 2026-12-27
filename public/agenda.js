// Agenda-logica (zonder DOM), afgeleid van het ontwerp 'Agenda v2' (logic.js). Datum = lokale kalenderdag 'YYYY-MM-DD',
// tijd = 'HH:MM' (24 uur) in de tijdzone van de woning. Einde is exclusief.
const agDayKey = d => d.toISOString().slice(0, 10)
function agAddDate(date, delta) {
  const d = new Date(date + 'T12:00Z')
  d.setUTCDate(d.getUTCDate() + delta)
  return agDayKey(d)
}
const agMonday = date => agAddDate(date, -((new Date(date + 'T12:00Z').getUTCDay() + 6) % 7))
function agLocal(ms, zone) {
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map(v => [v.type, v.value]))
  return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute }
}
function agStamp(value, zone) {
  if (typeof value !== 'string') throw new Error('Geen tijdstip')
  if (/^\d{4}-\d\d-\d\d$/.test(value)) return { date: value, time: '00:00', allDay: true }
  if (!/(Z|[+-]\d\d:?\d\d)$/i.test(value)) throw new Error('Tijdzone ontbreekt')
  return { ...agLocal(Date.parse(value), zone), allDay: false }
}
// Het deel van een afspraak dat op 'date' valt (meerdaags: 00:00 of 24:00 aan de randen).
function agForDay(raw, date, source, zone) {
  const a = agStamp(raw.start, zone), b = agStamp(raw.end, zone)
  const start = date === a.date ? a.time : '00:00', end = date === b.date ? b.time : '24:00'
  if (date < a.date || date > b.date || start >= end) return null
  return { date, start, end, allDay: a.allDay, source, title: raw.summary || 'Afspraak', place: raw.location || '' }
}
// Lessen per leerling + bron + dag samengevoegd tot één schooldag; uitgevallen lessen tellen niet mee voor begin en einde.
function agDaily(events, date, sources) {
  const result = [], schools = new Map()
  for (const e of events) {
    if (e.date !== date || !sources.includes(e.source)) continue
    if (e.kind === 'lesson' && !e.allDay) {
      const key = e.source + '|' + e.person
      if (!schools.has(key)) schools.set(key, [])
      schools.get(key).push(e)
    } else if (!e.cancelled) result.push(e)
  }
  for (const lessons of schools.values()) {
    lessons.sort((a, b) => a.start.localeCompare(b.start))
    const active = lessons.filter(e => !e.cancelled), first = active[0] || lessons[0]
    result.push({ ...first, kind: 'school', lessons, cancelled: !active.length, title: first.person + (active.length ? ' op school' : ' · Lesvrij'),
      end: active.length ? active.map(e => e.end).sort().at(-1) : first.start })
  }
  return result.sort((a, b) => Number(!!b.allDay) - Number(!!a.allDay) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title, 'nl'))
}
const agOngoing = (e, time) => !e.cancelled && !e.allDay && e.start <= time && time < e.end
function agSummary(list, time) {
  const live = list.filter(e => agOngoing(e, time)).sort((a, b) => b.start.localeCompare(a.start))[0]
  const next = list.find(e => !e.cancelled && !e.allDay && e.start > time)
  if (live) return live.title + ' tot ' + (live.end === '24:00' ? 'middernacht' : live.end)
  if (next) return next.start + ' · ' + next.title
  const all = list.find(e => e.allDay && !e.cancelled)
  return all ? all.title + ' · Hele dag' : 'Geen afspraken meer vandaag'
}
// response: { [entity_id]: { events } } zoals de server die per bron doorgeeft. De server heeft Magister-lessen al herkend
// (kind/cancelled/subject); een onbekende indeling blijft een gewone afspraak.
function agFromResponse(response, configs, date, zone = 'Europe/Amsterdam') {
  const events = [], issues = []
  for (const config of configs) {
    const rows = response?.[config.id]?.events
    if (!Array.isArray(rows)) { issues.push({ id: config.id, reason: 'Geen kalendergegevens' }); continue }
    for (const raw of rows) {
      try {
        const entry = agForDay(raw, date, config.id, zone)
        if (!entry) continue
        const item = { ...entry, person: config.person || config.name, kind: raw.kind === 'lesson' ? 'lesson' : 'calendar', cancelled: raw.cancelled === true }
        if (item.kind === 'lesson') { if (raw.subject) item.title = raw.subject; if (item.allDay || !config.person) item.kind = 'calendar' }
        events.push(item)
      } catch { issues.push({ id: config.id, reason: 'Controleer afspraak of tijdzone' }) }
    }
  }
  return { events, issues }
}
if (typeof module !== 'undefined') module.exports = { agAddDate, agMonday, agLocal, agStamp, agForDay, agDaily, agOngoing, agSummary, agFromResponse }
