'use strict'
// Sage Home – Robot: planning, bewerken, statistiek, onderhoud. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

function nextRun(t, from = new Date(now())) {
  const [h, m] = t.time.split(':').map(Number)
  for (let add = 0; add < 8; add++) {
    const d = new Date(from); d.setDate(d.getDate() + add); d.setHours(h, m, 0, 0)
    if (d > from && t.days.includes(dayId(d))) return d
  }
  return null
}
function whenLabel(d) {
  const today = new Date(now()); today.setHours(0, 0, 0, 0)
  const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - today) / 864e5)
  return diff === 0 ? 'Vandaag' : diff === 1 ? 'Morgen' : ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'][dayId(d)]
}
function untilLabel(d) {
  const min = Math.max(1, Math.round((d - now()) / 60000))
  return min < 60 ? 'over ' + min + ' min' : min < 1440 ? 'over ' + Math.floor(min / 60) + ' u ' + (min % 60 ? (min % 60) + ' min' : '') : ''
}

function timersPage() {
  const order = segments().map(x => x.id)
  const timers = [...S.timers].sort((a, b) => a.time.localeCompare(b.time))
  const upcoming = timers.filter(t => t.enabled).map(t => ({ t, at: nextRun(t) })).filter(x => x.at).sort((a, b) => a.at - b.at)
  const next = upcoming[0]
  let html = ''
  if (next) {
    html += `<div class="box tnext">${icon('clock')}<div><small>Volgende ronde</small><b>${whenLabel(next.at)} ${next.t.time}</b><span>${safe(names(next.t.rooms))}${untilLabel(next.at) ? ' · ' + untilLabel(next.at) : ''}</span></div></div>`
  }
  // Week: per dag de tijden van actieve timers.
  html += '<div class="tweek">' + days.map((d, i) => {
    const list = timers.filter(t => t.enabled && t.days.includes(i))
    const isToday = i === dayId(new Date(now()))
    return `<div class="${isToday ? 'today' : ''}" title="${list.map(t => t.time).join(', ')}"><small>${d}</small><span class="tdots">${list.slice(0, 3).map(() => '<i></i>').join('')}</span></div>`
  }).join('') + '</div>'
  html += '<h4>Mijn timers</h4>'
  html += timers.map(t => {
    const at = t.enabled ? nextRun(t) : null
    const dayDots = days.map((d, i) => `<i class="${t.days.includes(i) ? 'on' : ''}">${d[0]}</i>`).join('')
    const rooms = (t.rooms || []).map(id => `<em><i class="dot c${Math.max(0, order.indexOf(id)) % 6}"></i>${safe(roomName(id))}</em>`).join('')
    const meta = [[(t.iterations || 1) > 1, 'refresh', t.iterations + '×'], [true, 'fan', presetLabel('fan', t.fan)], [!!t.water, 'drop', presetLabel('water', t.water)]].filter(x => x[0]).map(([, i, v]) => `<span>${icon(i)}${v}</span>`).join('')
    return `<div class="tcard ${t.enabled ? '' : 'off'}">
 ${button('edit:' + t.id, 'Bewerk timer ' + t.time, `<div class="ttop"><strong>${t.time}</strong><small>${at ? whenLabel(at) : t.enabled ? '' : 'Uit'}</small></div>
 <div class="tdays">${dayDots}</div><div class="trooms">${rooms}</div><div class="tmeta">${meta}</div>`, 'tedit')}
 <button role="switch" aria-label="Timer ${t.time} ${t.enabled ? 'uitzetten' : 'aanzetten'}" aria-checked="${t.enabled}" class="switch" data-action="switch:${t.id}" ${ui.busy ? 'disabled' : ''}></button></div>`
  }).join('') || `<div class="box tempty">${icon('clock')}<p>Nog geen timers. Plan een vaste ronde, bijvoorbeeld elke werkdag de keuken.</p></div>`
  html += button('new', 'Nieuwe timer', '＋ Nieuwe timer', 'primary') + '<p class="notice center">Timers draaien op de server, ook als deze app dicht is · ' + safe(S.tz) + '</p>'
  const sub = upcoming.length ? upcoming.length + ' actief' : timers.length ? 'Alle timers uit' : ''
  return frame('', topbar('Timers', true, sub), html, 'robot')
}

const daySummary = ds => {
  const k = [...ds].sort().join()
  return !ds.length ? 'Geen dagen' : k === '0,1,2,3,4,5,6' ? 'Elke dag' : k === '0,1,2,3,4' ? 'Werkdagen' : k === '5,6' ? 'Weekend' : [...ds].sort().map(d => days[d]).join(', ')
}

function editorPage() {
  const t = ui.draft
  const r = S.robot
  const order = segments().map(x => x.id)
  const area = id => ui.map?.segments.find(x => x.id === id)?.area
  const gone = t.rooms.filter(id => !segments().some(x => x.id === id))
  const seg = (ico, label, key, items, cur) => `<div class="optRow"><div class="optLabel">${icon(ico)}${label}</div><div class="segc${items.length > 4 ? ' many' : ''}" role="radiogroup" aria-label="${label}">${items.map(([v, n]) => `<button role="radio" aria-checked="${String(cur) === String(v)}" data-action="${key}:${v}">${n}</button>`).join('')}</div></div>`
  const k = [...t.days].sort().join()
  let html = `<label class="box ttime" for="time"><small>Starttijd</small><input id="time" type="time" required value="${t.time}" aria-label="Starttijd"></label>
 <h4>Herhalen</h4><div class="box tdaysEdit">
 <div class="dayRow">${days.map((d, i) => `<button data-action="day:${i}" aria-pressed="${t.days.includes(i)}" aria-label="${['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'][i]}">${d}</button>`).join('')}</div>
 <div class="segc" role="radiogroup" aria-label="Snelkeuze">${[['work', 'Werkdagen', '0,1,2,3,4'], ['weekend', 'Weekend', '5,6'], ['all', 'Elke dag', '0,1,2,3,4,5,6']].map(([v, n, m]) => `<button role="radio" aria-checked="${k === m}" data-action="tpreset:${v}">${n}</button>`).join('')}</div></div>
 <h4>Kamers</h4><div class="roomgrid">${segments().map(({ id, name }, i) => {
    const on = t.rooms.includes(id), m2 = area(id)
    return `<button class="roomCard" data-action="troom:${id}" aria-pressed="${on}"><i class="dot c${i % 6}"></i><b>${safe(name)}</b><small>${m2 ? m2 + ' m²' : '&nbsp;'}</small>${on ? '<em>' + icon('check') + '</em>' : ''}</button>`
  }).join('')}</div>
 ${gone.length ? '<p class="warn">' + gone.length + ' kamer(s) uit deze timer staan niet meer op de kaart. Kies de kamers opnieuw.</p>' : ''}`
  let opts = ''
  if (r.maxIterations > 1) opts += seg('refresh', 'Aantal keer', 'ttimes', Array.from({ length: Math.min(r.maxIterations, 4) }, (_, i) => [i + 1, (i + 1) + '×']), t.iterations || 1)
  if (r.presets.fan.length) opts += seg('fan', 'Zuigkracht', 'tfan', [['', 'Huidig'], ...r.presets.fan.filter(p => p !== 'off').map(p => [p, presetLabel('fan', p)])], t.fan || '')
  if (r.presets.water.length) opts += seg('drop', 'Water', 'twater', [['', 'Huidig'], ...r.presets.water.map(p => [p, presetLabel('water', p)])], t.water || '')
  if (opts) html += '<h4>Instellingen</h4><div class="box opts">' + opts + '</div>'
  if (t.id) html += button('delete', 'Verwijderen', icon('close') + (t.confirm ? 'Tik nogmaals om te verwijderen' : 'Timer verwijderen'), 'tdelete' + (t.confirm ? ' confirm' : ''))
  const ok = t.rooms.length && !gone.length && t.days.length && t.time
  const sum = !t.rooms.length ? 'Kies minstens één kamer' : !t.days.length ? 'Kies minstens één dag' : daySummary(t.days) + ' om ' + t.time + ' · ' + names(t.rooms)
  const foot = `<div class="mapFoot"><small class="${ok ? '' : 'muted'}">${safe(sum)}</small><button class="primary" data-action="save" ${ok && !ui.busy ? '' : 'disabled'}>${icon('check')}${ui.busy === 'save' ? 'Opslaan…' : t.id ? 'Opslaan' : 'Timer toevoegen'}</button></div>`
  return frame('teditor', topbar(t.id ? 'Timer bewerken' : 'Nieuwe timer'), html, null, foot)
}

function statsPage() {
  const weeks = ui.month ? 4 : 1
  const off = n => { const d = new Date(now()); d.setDate(d.getDate() - n); return d }
  const buckets = Array.from({ length: 7 }, (_, i) => {
    const from = off((7 - i) * weeks - 1), to = off((6 - i) * weeks)
    from.setHours(0, 0, 0, 0); to.setHours(23, 59, 59, 999)
    const runs = S.runs.filter(r => r.at >= +from && r.at <= +to)
    return { runs, label: weeks === 1 ? days[dayId(from)] : from.getDate() + '/' + (from.getMonth() + 1), min: runs.reduce((a, r) => a + r.min, 0) }
  })
  const runs = buckets.flatMap(b => b.runs)
  const max = Math.max(1, ...buckets.map(b => b.min))
  const icons2 = { voltooid: 'check', gestopt: 'stop', fout: 'close' }
  const src = { app: 'App', timer: 'Timer', extern: 'Extern' }
  const html = title('Statistieken') + `<div class="picks period">${[7, 28].map(n => `<button aria-pressed="${n === weeks * 7}" data-action="period:${n}">${n} dagen</button>`).join('')}</div>
 <div class="box plot"><b>Schoonmaaktijd in minuten</b><div class="bars">${buckets.map(b => `<div>${b.min}<b style="height:${b.min / max * 25}cqw"></b>${b.label}</div>`).join('')}</div><small>${weeks === 1 ? 'Per dag' : 'Per vier dagen vanaf de getoonde datum'}</small></div>
 <div class="totals">${[[runs.length, 'Rondes'], [runs.reduce((a, r) => a + r.min, 0), 'Minuten'], [runs.reduce((a, r) => a + (r.m2 || 0), 0), 'm²']].map(([v, k]) => '<div>' + v + '<small>' + k + '</small></div>').join('')}</div>
 <h4>Geschiedenis</h4>${[...S.runs].sort((a, b) => b.at - a.at).slice(0, 60).map(r => `<div class="entry k-${r.result}">${icon(icons2[r.result] || 'check')}<div>${safe(names(r.rooms, r))}<small>${stamp(new Date(r.at))} ${clock(new Date(r.at))} · ${r.min} min${r.m2 != null ? ' · ' + r.m2 + ' m²' : ''} · ${src[r.source] || r.source}${r.result !== 'voltooid' ? ' · ' + r.result : ''}</small></div></div>`).join('') || '<small>Nog geen rondes vastgelegd.</small>'}`
  return frame('', topbar('Statistieken'), html, 'robot')
}

function carePage() {
  const r = S.robot
  const fmt = c => c.value == null ? '—' : c.unit === 'percent' ? c.value + '%' : c.unit === 'minutes' ? nl(c.value / 60) + ' uur' : c.value + ' ' + safe(c.unit)
  let html = title('Onderhoud', safe(r.model || 'Robot'))
  html += '<div class="box">' + (r.consumables.length ? r.consumables.map(c => '<div class="row">' + safe(consumableLabels[c.type + ':' + c.sub] || c.type + ' ' + c.sub) + ' <b>' + fmt(c) + '</b></div>').join('') : '<div class="row">Geen gegevens over onderdelen</div>') + '</div>'
  const att = Object.entries(r.attachments || {})
  if (att.length) html += '<h4>Onderdelen</h4><div class="box">' + att.map(([k, v]) => '<div class="row">' + ({ dustbin: 'Stofbak', watertank: 'Watertank', mop: 'Dweilplaat' }[k] || safe(k)) + ' <b>' + (v ? 'Geplaatst' : 'Niet geplaatst') + '</b></div>').join('') + '</div>'
  html += '<h4>Software</h4><div class="box firmware">' + art('vacuum') + '<h3>Valetudo ' + safe(r.version || '—') + '</h3><small>Updater: ' + safe(r.updater || 'onbekend') + '</small><small>Sage Home leest dit alleen uit en installeert geen firmware. Updates doe je in Valetudo zelf.</small></div>'
  if (S.ha.vacuums.length) html += '<h4>In Home Assistant</h4><div class="box">' + S.ha.vacuums.map(v => '<div class="row">' + safe(v.name) + ' <b>' + safe(statusLabels[v.state] || v.state) + (v.battery != null ? ' · ' + v.battery + '%' : '') + '</b></div>').join('') + '</div><small>Alleen uitlezen. Opdrachten gaan rechtstreeks naar Valetudo, zodat er nooit dubbel wordt gestart.</small>'
  html += button('refresh', 'Gegevens vernieuwen', ui.busy === 'refresh' ? 'Vernieuwen…' : 'Gegevens vernieuwen', 'primary', r.connected ? '' : 'disabled')
  return frame('', topbar('Onderhoud'), html, 'robot')
}
