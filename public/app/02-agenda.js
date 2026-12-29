'use strict'
// Sage Home – Agenda: Vandaag-regel, tijdlijn, lesrooster. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Agenda (ontwerp 'Agenda v2'): Vandaag-regel bij Favorieten, tijdlijn per week, lesrooster ----------
// Alleen lezen uit Home Assistant via de server (/api/agenda). Titels en locaties altijd als tekst (safe).
const CAL_COLORS = ['#91d6ff', '#ffac8b', '#9ddab7', '#e3b6ff', '#ffd479', '#ff9fb8', '#b5c0ff', '#c9c2cf']
const NAV_DEVICES = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><rect x="2.25" y="2.25" width="7.5" height="7.5" rx="2.35"/><rect x="14.25" y="2.25" width="7.5" height="7.5" rx="2.35"/><rect x="2.25" y="14.25" width="7.5" height="7.5" rx="2.35"/><rect x="14.25" y="14.25" width="7.5" height="7.5" rx="2.35"/></svg>'
ui.ag = { weeks: {}, loading: {}, errors: {}, date: null, hidden: store.get('agHidden', []), school: null, event: null, swipe: null, swipedAt: 0 }
const agZone = () => S.ha.zone || 'Europe/Amsterdam'
const agNow = () => agLocal(now(), agZone())
const agConfigs = () => S.settings.calendars || []
const agCfg = id => agConfigs().find(c => c.id === id)
function agLoad(date, force) {
  if (!S?.ha.connected || !agConfigs().length) return
  const mon = agMonday(date), w = ui.ag.weeks[mon]
  if (ui.ag.loading[mon]) return
  if (!force && w && w.rev === S.ha.agendaRev && now() - w.at < 5 * 60000) return
  if (!force && !w && ui.ag.errors[mon] && now() - ui.ag.errors[mon].at < 30000) return
  ui.ag.loading[mon] = true
  const rev = S.ha.agendaRev
  call('GET', '/api/agenda?from=' + mon)
    .then(d => { ui.ag.weeks[mon] = { ...d, at: now(), rev }; delete ui.ag.errors[mon] })
    .catch(e => { ui.ag.errors[mon] = { text: e.message, at: now() } })
    .finally(() => { delete ui.ag.loading[mon]; requestRender() })
}
// Eén dag: status (loading/error/ok), de afspraken en welke bronnen ontbreken. Nooit een lege dag bij uitval.
function agDay(date, filtered = true) {
  const mon = agMonday(date), w = ui.ag.weeks[mon], cfg = agConfigs()
  if (!w) return { state: ui.ag.errors[mon] && !ui.ag.loading[mon] ? 'error' : 'loading', list: [], failed: cfg }
  const response = Object.fromEntries(w.sources.filter(s => !s.error).map(s => [s.id, { events: s.events }]))
  const usable = cfg.filter(c => response[c.id]), failed = cfg.filter(c => !response[c.id])
  const { events } = agFromResponse(response, usable, date, w.zone)
  const shown = usable.filter(c => !filtered || !ui.ag.hidden.includes(c.id)).map(c => c.id)
  return { state: usable.length ? 'ok' : 'error', list: agDaily(events, date, shown), failed, filteredAll: filtered && usable.length > 0 && !shown.length }
}
function agTodayText() {
  if (!agConfigs().length) return 'Kies welke agenda\'s je wilt zien'
  if (!S.ha.connected) return 'Agenda niet bereikbaar'
  const n = agNow()
  agLoad(n.date)
  const d = agDay(n.date, false)
  if (d.state === 'loading') return 'Agenda laden…'
  if (d.state === 'error') return 'Agenda niet bereikbaar'
  return agSummary(d.list, n.time)
}
function agRow() {
  const text = agTodayText(), to = agConfigs().length ? 'go:agenda' : 'go:agendaset'
  // Kaart in dezelfde stijl als de muziekkaart: datumblokje, Vandaag + samenvatting, pijl.
  const n = new Date(), mon = n.toLocaleDateString(LOC, { month: 'short', timeZone: agZone() }).replace('.', ''), day = n.toLocaleDateString(LOC, { day: 'numeric', timeZone: agZone() })
  return `<div class="musicCard agCard">${button(to, 'Vandaag, ' + text + '. Agenda openen', `<span class="mcArt agDay" aria-hidden="true"><small>${safe(mon)}</small><b>${safe(day)}</b></span><span class="mcText"><b>Vandaag</b><small>${safe(text)}</small></span>`, 'mcOpen')}${button(to, 'Agenda openen', icon('arrow'), 'mcBtn')}</div>`
}
const agLabel = (date, opts = { weekday: 'long', day: 'numeric', month: 'long' }) => { const s = new Date(date + 'T12:00Z').toLocaleDateString(LOC, { ...opts, timeZone: 'UTC' }); return s[0].toUpperCase() + s.slice(1) }
// Herkenbaar icoon op basis van soort of titel; anders een kalender.
const AG_ICON = [[/school|proefwerk|huiswerk|toets|ouderavond|rapport|mentor/i, 'school'], [/tandarts|dokter|huisarts|arts\b|ziekenhuis|fysio|orthodont/i, 'doctor'], [/sport|training|voetbal|hockey|taekwondo|judo|zwem|gym|tennis|turnen|atletiek|fitness/i, 'sport'],
  [/dans|ballet|muziek|piano|gitaar|zang|koor|band/i, 'music'], [/verjaardag|jarig|feest/i, 'cake'], [/vakantie|vlucht|reis|vliegveld/i, 'plane'], [/\bwerk\b|vergadering|meeting|kantoor/i, 'work'],
  [/bezorg|pakket|postnl|dhl/i, 'package'], [/psv|ajax|feyenoord|wedstrijd|competitie/i, 'trophy'], ]
// Bezorgagenda's (PostNL, DHL, …) hebben de afzender als titel ("Kiwi Electronics B.V."): kijk dan naar de agenda zelf.
const AG_PARCEL = /postnl|dhl|dpd|\bups\b|\bgls\b|bezorg|pakket|parcel/i
const agIcon = e => e.kind === 'school' ? 'school' : AG_PARCEL.test((e.source || '') + ' ' + (agCfg(e.source)?.name || '')) ? 'package' : (AG_ICON.find(([r]) => r.test(e.title)) || [0, 'calendar'])[1]
function agHead(h1, back = 'back', filter = true) {
  return `<div class="lightsHead pageHead agHead">${button(back, 'Terug', icon('chevl'), 'agBtn')}<h1>${safe(h1)}</h1>${filter ? button('modal:agfilter', 'Agenda\'s filteren', icon('sliders'), 'agBtn' + (ui.ag.hidden.some(id => agCfg(id)) ? ' on' : '')) : '<span class="agBtnGap"></span>'}</div>`
}
const agFrame = (head, html) => `<div class="phone lightsPage agendaPage hasnav"><div ${ui.modal ? 'inert' : ''}><div class="scroll">${head}${banner()}${html}</div>${nav('agenda')}</div>${overlay()}</div>`
function agendaPage() {
  const n = agNow(), date = ui.ag.date || n.date, today = date === n.date
  // Vijf dagen in beeld: standaard gisteren t/m overmorgen+1; de geselecteerde dag valt altijd binnen het venster.
  let start = ui.ag.start
  if (!start || date < start || date > agAddDate(start, 4)) start = ui.ag.start = agAddDate(date, -1)
  const days = [0, 1, 2, 3, 4].map(i => agAddDate(start, i))
  for (const m of new Set(days.map(agMonday))) agLoad(m)
  agLoad(date); if (!today) agLoad(n.date)
  let html = `<div class="agDate"><h2 aria-live="polite">${safe(agLabel(date))}</h2>${today ? '' : button('agtoday', 'Naar vandaag', 'Vandaag', 'agToday')}</div>`
  const short = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za']
  html += `<div class="agWeekWrap">${button('agweek:-5', 'Vorige vijf dagen', icon('chevl'), 'agBtn')}<div class="agWeek" role="group" aria-label="${safe(agLabel(days[0], { day: 'numeric', month: 'long' }) + ' tot en met ' + agLabel(days[4], { day: 'numeric', month: 'long' }))}">` + days.map(d => {
    const info = agDay(d), busy = info.state === 'ok' && info.list.length
    return `<button data-action="agday:${d}" aria-label="${safe(agLabel(d))}${d === n.date ? ', vandaag' : ''}${busy ? ', ' + info.list.length + (info.list.length === 1 ? ' afspraak' : ' afspraken') : ''}" aria-pressed="${d === date}" class="${busy ? 'busy' : ''} ${d === n.date ? 'now' : ''}">${short[new Date(d + 'T12:00Z').getUTCDay()]}<b>${Number(d.slice(-2))}</b></button>`
  }).join('') + `</div>${button('agweek:5', 'Volgende vijf dagen', icon('arrow'), 'agBtn')}</div>`
  if (!agConfigs().length) return agFrame(agHead('Agenda'), html + `<div class="agEmpty"><p>Er zijn nog geen agenda's gekoppeld.</p>${button('go:agendaset', 'Agenda\'s kiezen', 'Agenda\'s kiezen', 'primary')}</div>`)
  const d = agDay(date)
  if (!S.ha.connected) html += '<div class="agEmpty" role="status">Home Assistant is niet verbonden. De agenda kan nu niet worden opgehaald.</div>'
  else if (d.state === 'loading') html += '<div class="agEmpty" role="status">Agenda laden…</div>'
  else if (d.state === 'error') html += `<div class="agEmpty" role="alert"><p>De agenda is nu niet bereikbaar. Dat betekent niet dat er niets gepland staat.</p>${button('agretry', 'Opnieuw proberen', 'Opnieuw proberen', 'primary')}</div>`
  else {
    if (d.failed.length) html += `<p class="agWarn" role="status">Niet bijgewerkt: ${safe(d.failed.map(c => c.name || c.id).join(', '))}. De andere agenda's zijn wel actueel.</p>`
    if (d.filteredAll) html += `<div class="agEmpty">Alle agenda's zijn uitgefilterd.</div>`
    else if (!d.list.length) html += '<div class="agEmpty">Geen afspraken op deze dag.</div>'
    else html += '<ol class="agLine">' + d.list.map((e, i) => {
      const c = agCfg(e.source) || {}, school = e.kind === 'school', live = today && agOngoing(e, n.time)
      const sub = school ? (e.cancelled ? 'Alle lessen vervallen' : 'Tot ' + e.end) : e.allDay ? 'Hele dag' : (c.person || c.name || '')
      const when = e.allDay ? 'Hele dag' : e.start + (school ? '' : ' tot ' + e.end)
      const label = [when, e.title, e.allDay ? '' : sub, c.name && c.name !== sub ? c.name : '', live ? 'nu bezig' : ''].filter(Boolean).join(', ')
      return `<li>${button('agopen:' + i, label, `<time>${e.allDay ? 'Dag' : e.start}</time><i class="agDot" style="--c:${c.color || '#c9c2cf'}"></i><span class="agEvent${live ? ' live' : ''}">${icon(agIcon(e))}<span><b>${safe(e.title)}</b><small>${safe(sub)}</small></span>${school && c.name ? `<em>${safe(c.name)}</em>` : ''}</span>`, 'agItem')}</li>`
    }).join('') + '</ol>'
  }
  return agFrame(agHead(today ? 'Vandaag' : 'Agenda'), html)
}
function agSchoolPage() {
  const s = ui.ag.school, n = agNow()
  if (!s) return agendaPage()
  const c = agCfg(s.source) || {}, d = agDay(s.date, false)
  const e = d.list.find(x => x.kind === 'school' && x.source === s.source && x.person === s.person)
  let html = `<p class="agSub">${safe(s.person)} · ${safe(agLabel(s.date, { weekday: 'short', day: 'numeric', month: 'long' }))}</p>`
  if (!e) html += `<div class="agEmpty" role="status">${d.state === 'loading' ? 'Rooster laden…' : d.state === 'error' ? 'Het rooster is nu niet bereikbaar.' : 'Geen lessen op deze dag.'}</div>`
  else {
    html += `<div class="agSchool"><div><b>${e.cancelled ? 'Lesvrij' : safe(e.end)}</b><span>${e.cancelled ? 'Alle lessen vervallen' : 'Uit school'}</span></div>${icon('bag')}</div><h3 class="agH3">Lesrooster</h3><ol class="agLessons">`
    html += e.lessons.map(l => {
      const cur = s.date === n.date && agOngoing(l, n.time)
      return `<li class="${cur ? 'now' : ''}${l.cancelled ? ' off' : ''}" aria-label="${safe(l.start + ' tot ' + l.end + ', ' + l.title + (l.cancelled ? ', uitval' : l.place ? ', lokaal ' + l.place : '') + (cur ? ', nu bezig' : ''))}"><time>${safe(l.start)}</time>${l.cancelled ? `<s>${safe(l.title)}</s><span class="agCancel">Uitval</span>` : `<b>${safe(l.title)}</b><span>${safe(l.place)}</span>`}</li>`
    }).join('') + '</ol>'
  }
  return agFrame(agHead(c.name || 'Rooster', 'back', false), html)
}
function agEventSheet() {
  const e = ui.ag.event
  if (!e) return ''
  const c = agCfg(e.source) || {}
  return `<header><h3>${safe(e.title)}</h3>${button('close', 'Sluiten', icon('close'))}</header><div class="agDetail"><p><b>${safe(agLabel(e.date))}</b><br>${e.allDay ? 'Hele dag' : safe(e.start + ' – ' + (e.end === '24:00' ? '24:00' : e.end))}</p>
 <p><i class="agDot" style="--c:${c.color || '#c9c2cf'}"></i>${safe(c.name || '')}${c.person ? ' · ' + safe(c.person) : ''}</p>${e.place ? `<p>${safe(e.place)}</p>` : ''}</div>`
}
function agFilterSheet() {
  return `<header><h3>Agenda's</h3>${button('close', 'Sluiten', icon('close'))}</header>` + agConfigs().map(c => {
    const on = !ui.ag.hidden.includes(c.id)
    return button('agfilt:' + c.id, (c.name || c.id) + (on ? ' verbergen' : ' tonen'), `<i class="agDot" style="--c:${c.color}"></i><div>${safe(c.name || c.id)}${c.person ? `<small>${safe(c.person)}</small>` : ''}</div>` + (on ? icon('check') : ''), 'choice ' + (on ? 'picked' : ''), 'aria-pressed="' + on + '"')
  }).join('') + line('go:agendaset', 'settings', 'Agenda\'s koppelen', 'Naam, kleur, persoon en soort')
}
function agendaSetPage() {
  const f = ui.form
  let html = title('Agenda\'s', 'Kies welke agenda\'s uit Home Assistant in Sage Home verschijnen. Sage Home leest alleen; er verandert niets in je agenda.')
  if (!S.ha.connected) html += '<p class="warn">Home Assistant niet verbonden.</p>'
  else if (!S.ha.calendars.length) html += '<p class="notice">Geen agenda\'s gevonden in Home Assistant.</p>'
  else html += S.ha.calendars.map(cal => {
    const c = f.cals[cal.id], on = !!c, k = safe(cal.id)
    let h = `<div class="box agSet">${button('agcal:' + cal.id, cal.name + (on ? ' niet meer gebruiken' : ' gebruiken'), `<div>${safe(cal.name)}<small>${k}</small></div><span class="agSwitch" aria-hidden="true"></span>`, 'agSetHead', 'aria-pressed="' + on + '"')}`
    if (on) h += `<label class="selectRow">Naam<input type="text" maxlength="30" data-field="agf:${k}:name" value="${safe(c.name)}" autocomplete="off"></label>
 <label class="selectRow">Persoon<input type="text" maxlength="30" data-field="agf:${k}:person" value="${safe(c.person)}" placeholder="Optioneel" autocomplete="off"></label>
 <label class="selectRow">Soort<select data-field="agf:${k}:type"><option value="calendar" ${c.type !== 'magister' ? 'selected' : ''}>Agenda</option><option value="magister" ${c.type === 'magister' ? 'selected' : ''}>Schoolrooster (Magister)</option></select></label>
 ${c.type === 'magister' && !c.person ? '<p class="warn small">Vul een persoon in, dan worden de lessen samengevoegd tot één schooldag.</p>' : ''}
 <div class="agColors" role="radiogroup" aria-label="Kleur voor ${safe(c.name || cal.name)}">${CAL_COLORS.map((col, i) => `<button role="radio" data-action="agcol:${k}:${col}" aria-checked="${c.color === col}" aria-label="Kleur ${i + 1}" style="--c:${col}"></button>`).join('')}</div>`
    return h + '</div>'
  }).join('')
  html += button('saveCals', 'Opslaan', ui.busy === 'saveCals' ? 'Opslaan…' : 'Opslaan', 'primary', ui.busy || !S.ha.connected ? 'disabled' : '')
  return frame('', topbar('Agenda\'s'), html, 'more')
}
