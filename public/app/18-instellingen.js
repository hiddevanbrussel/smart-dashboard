'use strict'
// Sage Home – Instellingen (Meer). Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

function eventsPage() {
  const kinds = { error: 'close', warn: 'bell', info: 'check' }
  const html = title('Meldingen') + (S.events.map(e => `<div class="entry k-${e.kind}">${icon(kinds[e.kind] || 'bell')}<div>${safe(e.text)}<small>${stamp(new Date(e.at))} · ${clock(new Date(e.at))}</small></div></div>`).join('') || '<small>Nog geen meldingen.</small>')
  return frame('', topbar('Meldingen'), html, 'more')
}

function themes() {
  return '<h4>Weergave</h4><div class="themes">' + ['light', 'dark', 'system'].map((v, i) => `<button data-action="theme:${v}" aria-pressed="${v === theme}"><div>${art(i === 1 ? 'night' : 'day')}${i === 2 ? art('night') : ''}</div>${['Licht', 'Donker', 'Systeem'][i]}${theme === v ? icon('check') : ''}</button>`).join('') + '</div>'
    + '<h4>Accentkleur</h4><div class="accents" role="group" aria-label="Accentkleur">' + ACCENTS.map(([k, label, c, on]) => `<button data-action="accent:${k}" aria-label="${label}" aria-pressed="${accent === k}" style="--sw:${c};--swOn:${on}">${accent === k ? icon('check') : ''}</button>`).join('') + '</div>'
}

// Dit apparaat: weergave (Automatisch/Mobiel/Tablet) en, op de tablet, de rustmodus. Lokaal opgeslagen, niet op de server.
function tabletSettings() {
  const p = tabPrefs(), tab = isTablet()
  const opt = (list, cur) => list.map(([v, t]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${t}</option>`).join('')
  if (!tab) return ''
  let h = '<h4>Rustmodus</h4><div class="box tabSet">'
  h += `<label class="row selectRow"><span>Rustmodus na<small>Zonder aanraken toont Thuis een rustig scherm met klok en weer</small></span><select data-tabpref="delay" aria-label="Rustmodus na">${opt(TAB_DELAYS, p.delay)}</select></label>
<div class="row"><span>'s Avonds dimmen<small>In rust van 21.00 tot 07.00 uur; de schermhelderheid blijft ongewijzigd</small></span><button role="switch" class="switch" aria-label="In rust 's avonds dimmen" aria-checked="${p.dim}" data-action="tabdim"></button></div>`
  h += '</div>'
  h += button('tabrest', 'Rustmodus nu', icon('moon') + '<div>Rustmodus nu<small>Thuis gaat direct in rust; tik om terug te keren</small></div>' + icon('arrow'), 'choice')
  return h
}
function morePage() {
  musicStatus()
  const st = (c) => !c.configured ? 'Niet ingesteld' : c.connected ? 'Verbonden' : c.error
  const sensors = ['weather', 'indoor'].filter(k => S.settings.sensors[k]).length
  const en = S.settings.sensors, enSet = [en.power && 'Stroom', en.solar && 'Opwek'].filter(Boolean)
  const unread = S.events.filter(e => e.at > S.read && e.kind !== 'info').length
  const outside = Object.keys(NAV_ITEMS).filter(k => navAvailable(k) && !navChoices().includes(k))
  const glyphLine = (k) => button('nav:' + k, NAV_ITEMS[k].label, '<span aria-hidden="true">' + NAV_ITEMS[k].glyph() + '</span><div>' + NAV_ITEMS[k].label + '</div>' + icon('arrow'), 'choice')
  let html = '<div class="lightsHead pageHead"><h1>Meer</h1></div>' + (outside.length ? '<p class="pageSub">Deze onderdelen staan buiten je menubalk.</p>' : '') + (outside.length ? '<div class="navOut">' + outside.map(glyphLine).join('') + '</div>' : '') +
    '<h4>Voorkeuren</h4>' + button('go:navedit', 'Menu aanpassen', icon('sliders') + '<div>Menu aanpassen<small>' + navChoices().map(k => NAV_ITEMS[k].label).join(', ') + '</small></div>' + icon('arrow'), 'choice') +
    (S.ha.teams?.length ? line('go:teamset', 'ball', 'Wedstrijden', teamsFollowed().length + ' van ' + S.ha.teams.length + ' clubs gevolgd') : '') +
    line('go:musicset', 'music', 'Muziek', ui.music.status?.direct?.connected ? 'Music Assistant rechtstreeks verbonden' : ui.music.status?.direct?.configured ? 'Rechtstreekse koppeling werkt niet' : 'Via Home Assistant') +
    themes() + tabletSettings() + '<h4>Woning</h4>' +
    line('go:connections', 'link', 'Verbindingen', 'Home Assistant: ' + safe(st(S.ha)) + ' · Valetudo: ' + safe(st(S.robot))) +
    line('go:rooms', 'map', 'Kamers en kaart', segments().length + ' kamers op de kaart van Valetudo') +
    line('go:sensors', 'thermo', 'Startscherm', sensors + ' van 2 waarden ingesteld') +
    line('go:energyset', 'bolt', 'Energie', enSet.length === 2 ? 'Stroom en opwek ingesteld' : enSet.length ? enSet[0] + ' ingesteld, ' + (en.power ? 'opwek' : 'stroom') + ' nog niet' : 'Stroom en opwek nog niet ingesteld') +
    line('go:printers', 'print', '3D-printer', printers().length ? printers().map(p => p.name).join(', ') : 'Niet gekoppeld') +
    (S.features?.proHouse === true ? line('go:houseset', 'home', 'Woning', houseSummary()) : '') +
    line('go:lampset', 'bulb', 'Kamers en apparaten', 'Kies wat je onder Apparaten ziet') +
    '<h4>Gezin</h4>' + line('go:agenda', 'calendar', 'Agenda', agConfigs().length ? safe(agTodayText()) : 'Nog geen agenda\'s gekoppeld') + line('go:agendaset', 'settings', 'Agenda\'s koppelen', agConfigs().length + ' gekoppeld') +
    (hasRobot() ? '<h4>Stofzuiger</h4>' + line('go:timers', 'clock', 'Timers', S.timers.filter(t => t.enabled).length + ' actief') + line('go:events', 'bell', 'Meldingen', unread ? unread + ' nieuw' : 'Alles gelezen') + line('go:stats', 'chart', 'Statistieken') + line('go:care', 'wrench', 'Onderhoud en software') : '')
  if (S.login) html += '<p class="muted roleLine">' + (S.role === 'user' ? 'Aangemeld als gebruiker' : 'Aangemeld als beheerder') + '</p>' + button('logout', 'Afmelden', 'Afmelden', 'remove')
  return frame('pageTop lightsPage morePage', '', html, 'more')
}

// Menu aanpassen: concept met direct voorbeeld in de menubalk; Klaar slaat in één keer op, Annuleren herstelt.
function navEditPage() {
  const d = ui.nav.draft ||= [...navChoices()]
  const others = Object.keys(NAV_ITEMS).filter(k => navAvailable(k) && !d.includes(k))
  const row = (k, i) => dragRow('navmove', k, i, d.length, NAV_ITEMS[k].label, `<div class="navRow">${NAV_ITEMS[k].glyph()}<b>${NAV_ITEMS[k].label}</b>${button('navdel:' + k, NAV_ITEMS[k].label + ' uit het menu halen', '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/></svg>', 'navBtn del')}</div>`)
  let html = `<div class="navEditHead"><h2>Menu aanpassen</h2>${button('navsave', ui.nav.error ? 'Opnieuw proberen' : 'Klaar', ui.nav.saving ? 'Opslaan…' : ui.nav.error ? 'Opnieuw' : 'Klaar', 'navDone', ui.nav.saving ? 'disabled' : '')}</div>
<p class="muted">Thuis en Meer staan vast. Kies maximaal drie knoppen voor de plekken ertussen.</p>
${ui.nav.error ? `<p class="warn" role="alert">${safe(ui.nav.error)} Je keuze is bewaard; probeer het opnieuw.</p>` : ''}
<h4>Stijl</h4><div class="seg navStyles" role="group" aria-label="Stijl van de menubalk">${[['kleur', 'Gekleurd'], ['glas', 'Glas']].map(([k, l]) => button('navstyle:' + k, 'Menubalk ' + l.toLowerCase(), l, '', 'aria-pressed="' + (navStyle === k) + '"')).join('')}</div>
${isAdmin() ? '' : '<!--'}<div class="box navList"><div class="navRow"><b>Namen onder de knoppen</b><button role="switch" class="switch" aria-label="Namen onder de menuknoppen tonen" aria-checked="${navLabels()}" data-action="navlabels" ${ui.nav.saving ? 'disabled' : ''}></button></div></div>${isAdmin() ? '' : '-->'}
<div class="navSec"><h4>In het menu</h4><span aria-live="polite">${d.length + 2} van 5</span></div><div class="box navList">${d.length ? dragList('navmove', d.map(row).join('')) : '<p class="muted">Alleen Thuis en Meer.</p>'}</div>
<h4>Onder Meer</h4><div class="box navList">${others.length ? others.map(k => `<div class="navRow">${NAV_ITEMS[k].glyph()}<b>${NAV_ITEMS[k].label}</b>${button('navadd:' + k, NAV_ITEMS[k].label + ' aan het menu toevoegen', icon('plus'), 'navBtn')}</div>`).join('') : '<p class="muted">Alles staat in het menu.</p>'}</div>
${button('navcancel', 'Annuleren', 'Annuleren', 'link navCancel')}`
  return frame('', '', html, 'more')
}
function teamSetPage() {
  const all = S.ha.teams || [], hid = new Set(S.settings.teamsHidden || [])
  let html = title('Wedstrijden', 'Wedstrijden uit TeamTracker in Home Assistant. De kaart verschijnt bij Favorieten op Thuis zolang er een wedstrijd is.')
  // Per sensor: clubkleur (of initialen), naam, competitie en de huidige of laatste wedstrijd.
  const match = t => {
    if (t.phase === 'off' || !t.opp?.name || t.opp.name === '?') return 'Geen wedstrijd gepland'
    const vs = (t.away ? 'uit bij ' : 'thuis tegen ') + t.opp.name, score = (t.us ?? 0) + '–' + (t.them ?? 0)
    const first = t.phase === 'pre' ? teamStatus(t).replace(/^Aftrap /, '') : t.phase === 'live' ? score + ' (' + teamStatus(t) + ')' : score
    return `<b class="nw">${safe(first.charAt(0).toUpperCase() + first.slice(1))}</b> ${safe(vs)}`
  }
  html += all.length ? '<h4>Clubs</h4><div class="box teamSet">' + all.map(t => { const on = !hid.has(t.id); return `<div class="row"><span class="teamBadge" style="--c:${t.team.colors[0] || '#d9d4de'};--c2:${t.team.colors[1] || t.team.colors[0] || '#c9c2cf'}" aria-hidden="true">${t.team.colors.length ? '' : safe(t.team.abbr.slice(0, 3))}</span><div class="teamInfo"><b>${safe(t.team.name)}</b><small>${safe(t.league || 'Competitie onbekend')}</small><small class="teamNext">${match(t)}</small></div><button role="switch" class="switch" aria-label="${safe(t.team.name + (t.league ? ', ' + t.league : ''))} volgen" aria-checked="${on}" data-action="teamfollow:${safe(t.id)}" ${ui.busy ? 'disabled' : ''}><i></i></button></div>` }).join('') + '</div>'
    : '<p class="notice">Geen TeamTracker-sensoren gevonden in Home Assistant.</p>'
  return frame('', topbar('Wedstrijden'), html, 'more')
}
function musicSetPage() {
  const s = musicStatus(), cur = S.settings.musicEntry || s?.entry, d = s?.direct
  musicInfo()
  let html = title('Muziek', 'Music Assistant via Home Assistant, en optioneel rechtstreeks.')
  html += '<h4>Rechtstreekse koppeling</h4>' + (!s ? '<p class="mNote">Laden…</p>'
    : d?.connected ? '<div class="box"><div class="row"><b class="left">Music Assistant</b><b class="ok">Verbonden</b></div><div class="row"><small>Soort en merk per speaker, samen spelen volgens Music Assistant, favorieten met de ster en de wachtrij bewerken.</small></div></div>'
    : d?.configured ? `<div class="box"><div class="row"><b class="left">Music Assistant</b><b class="warn">Niet verbonden</b></div><div class="row"><small>${safe(d.error || 'Geen antwoord')}. Controleer MA_URL en MA_TOKEN in de containerinstellingen.</small></div></div>`
    : '<div class="box"><div class="row"><small>Niet ingesteld. Zet <b>MA_URL</b> (bijv. http://192.168.1.10:8095) en <b>MA_TOKEN</b> (Music Assistant → Instellingen → Profiel → langlevend token) in de containerinstellingen. Dan zie je per speaker het merk en de soort, en kun je favorieten en de wachtrij aanpassen.</small></div></div>')
  const info = ui.music.pinfo
  const all = maPlayers()
  if (all.length) html += '<h4>Speakers</h4><p class="muted">Kies welke speakers je bij Muziek kunt selecteren.</p><div class="box">' + all.map(m => { const on = !(S.settings.musicHidden || []).includes(m.id); return `<div class="row"><b class="left">${safe(musicLabel(m))}</b><button role="switch" class="switch" aria-label="${safe(musicLabel(m))} kiesbaar bij Muziek" aria-checked="${on}" data-action="mspk:${safe(m.id)}" ${ui.busy ? 'disabled' : ''}></button></div>` }).join('') + '</div>'
  const rows = musicRows(), keys = musicRowKeys()
  if (rows) {
    // Gekozen rijen eerst, in hun volgorde (met pijlen), daarna de rest.
    const on = keys.map(k => rows.find(r => r.key === k)).filter(Boolean), off = rows.filter(r => !keys.includes(r.key))
    html += '<h4>Rijen bij Voor jou</h4><p class="muted">Kies welke rijen je bij Muziek ziet, en in welke volgorde.' + (s?.direct?.connected ? '' : ' Met de rechtstreekse koppeling komen hier ook de rijen van de Music Assistant-startpagina bij.') + '</p><div class="box">'
      + dragList('mrowmove', on.map((r, i) => dragRow('mrowmove', r.key, i, on.length, r.name, `<div class="row mRowSet"><b class="left">${safe(r.name)}<small>${safe(r.source)}</small></b><button role="switch" class="switch" aria-label="${safe(r.name)} tonen" aria-checked="true" data-action="mrow:${safe(r.key)}" ${ui.busy ? 'disabled' : ''}></button></div>`)).join(''))
      + off.map(r => `<div class="dragRow"><span class="dragGrip off"></span><div class="row mRowSet"><b class="left">${safe(r.name)}<small>${safe(r.source)}</small></b><button role="switch" class="switch" aria-label="${safe(r.name)} tonen" aria-checked="false" data-action="mrow:${safe(r.key)}" ${ui.busy ? 'disabled' : ''}></button></div></div>`).join('') + '</div>'
  }
  html += '<h4>Installatie in Home Assistant</h4>'
  html += !s ? '' : !s.entries.length ? '<p class="notice">Geen Music Assistant gevonden in Home Assistant.</p>'
    : s.entries.map(e => button('musicentry:' + e.id, e.title, `<div>${safe(e.title)}</div>` + (cur === e.id ? icon('check') : ''), 'choice ' + (cur === e.id ? 'picked' : ''), 'aria-pressed="' + (cur === e.id) + '"')).join('')
  return frame('', topbar('Muziek'), html, 'more')
}
function navReplaceSheet() {
  const k = ui.modal.id, d = ui.nav.draft || []
  return `<header><h3>${safe(NAV_ITEMS[k]?.label || '')} toevoegen</h3>${button('close', 'Annuleren', 'Annuleren', 'link')}</header><p>Welke knop wil je vervangen?</p>` +
    d.map((x, i) => button('navswap:' + i + ':' + k, NAV_ITEMS[x].label + ' vervangen door ' + NAV_ITEMS[k].label, NAV_ITEMS[x].glyph() + '<div>' + NAV_ITEMS[x].label + '</div>' + icon('arrow'), 'choice')).join('')
}

function connectionsPage() {
  const block = (name, c, rows) => `<div class="box"><div class="row"><b class="left">${name}</b><b class="${c.connected ? 'ok' : 'warn'}">${!c.configured ? 'Niet ingesteld' : c.connected ? 'Verbonden' : 'Niet verbonden'}</b></div>${!c.connected && c.configured ? '<div class="row"><small>' + safe(c.error) + '</small></div>' : ''}${rows.map(([k, v]) => '<div class="row">' + k + ' <b>' + safe(v) + '</b></div>').join('')}</div>`
  let html = title('Verbindingen', 'Adressen en sleutels staan veilig op de server. Wijzig ze in de containerinstellingen.')
  html += block('Home Assistant', S.ha, S.ha.connected ? [['Locatie', S.ha.location || '—'], ['Lampen', S.ha.lights.length], ['Robotstofzuigers', S.ha.vacuums.length]] : [])
  html += block(hasRobot() ? 'Valetudo' : 'Valetudo (optioneel)', S.robot, S.robot.connected ? [['Robot', S.robot.model || '—'], ['Valetudo', S.robot.version || '—'], ['Segmenten op kaart', S.robot.segments.length]] : [])
  html += '<small>Home Assistant wordt alleen gebruikt om te lezen en lampen te bedienen. De robot wordt alleen via Valetudo bediend.</small>'
  if (hasRobot()) html += button('refresh', 'Robot opnieuw uitlezen', ui.busy === 'refresh' ? 'Vernieuwen…' : 'Robot opnieuw uitlezen', 'primary')
  return frame('', topbar('Verbindingen'), html, 'more')
}

function roomsPage() {
  const f = ui.form
  const segs = segments()
  let html = title('Kamers en kaart', 'De kamers komen uit de kaart van Valetudo. Geef ze hier een eigen naam; in Valetudo verandert niets.')
  html += `<div class="drawing small">${mapSvg([], { live: false, rot: f.rotation })}</div>`
  html += '<h4>Kaart draaien</h4><div class="picks">' + [0, 90, 180, 270].map(d => `<button data-action="rotate:${d}" aria-pressed="${(f.rotation ?? 0) === d}">${d}°</button>`).join('') + '</div>'
  if (hasRobot() && !S.robot.connected) html += '<p class="warn">Robot niet verbonden.</p>'
  else if (!segs.length) html += '<p class="warn">Geen kamers gevonden. Verdeel de kaart eerst in kamers in Valetudo.</p>'
  else html += '<h4>Namen</h4><div class="box">' + segs.map(x => `<label class="selectRow">${safe(x.raw && !/^Segment \d+$/.test(x.raw) ? x.raw : 'Kamer ' + x.id)}<input type="text" maxlength="40" data-field="segname:${safe(x.id)}" value="${safe(f.names[x.id] ?? '')}" placeholder="${safe(x.raw && !/^Segment \d+$/.test(x.raw) ? x.raw : 'Kamer ' + x.id)}" autocomplete="off"></label>`).join('') + '</div>'
  html += button('saveRooms', 'Opslaan', ui.busy === 'saveRooms' ? 'Opslaan…' : 'Opslaan', 'primary', ui.busy ? 'disabled' : '')
  html += '<small>Maak je de kaart in Valetudo opnieuw, dan kunnen kamers een ander nummer krijgen. Sage Home start dan niets en vraagt je de kamers opnieuw te kiezen.</small>'
  return frame('', topbar('Kamers en kaart'), html, 'more')
}

function sensorsPage() {
  const f = ui.form
  const list = ui.entities
  const fields = [['weather', 'Weer (buiten)', e => e.id.startsWith('weather.') || e.cls === 'temperature'], ['indoor', 'Binnentemperatuur', e => e.cls === 'temperature' || /°C|°F/.test(e.unit)]]
  let html = title('Startscherm', 'Kies welke Home Assistant-entiteiten het startscherm toont.')
  if (!S.ha.connected) html += '<p class="warn">Home Assistant niet verbonden.</p>'
  else if (!list) html += '<p class="notice">Entiteiten ophalen…</p>'
  else html += '<div class="box">' + fields.map(([k, label, fit]) => {
    const opts = list.filter(fit)
    const cur = f.sensors[k]
    if (cur && !opts.some(e => e.id === cur)) opts.unshift(list.find(e => e.id === cur) || { id: cur, name: cur, unit: '' })
    return `<label class="selectRow">${label}<select data-field="sensor:${k}"><option value="">Niet tonen</option>${opts.map(e => `<option value="${safe(e.id)}" ${e.id === cur ? 'selected' : ''}>${safe(e.name)}${e.unit ? ' (' + safe(e.unit) + ')' : ''}</option>`).join('')}</select></label>`
  }).join('') + '</div>'
  html += '<small>Stroom, opwek en gasdebiet kies je bij Meer → Energie.</small>'
  html += '<small>De afbeelding schakelt tussen dag en nacht op basis van sun.sun. Tik op de woning voor regen-, sneeuw- of onweereffecten.</small>'
  const hr = S.settings.wasteHour ?? 15, wn = (S.ha.waste?.records || []).length
  html += `<div class="box"><label class="row wasteHour"><span>Afval van morgen tonen vanaf<small>${wn ? wn + ' ophaaldagen uit Afvalwijzer' : 'Geen Afvalwijzer-gegevens gevonden'}</small></span><select data-wastehour aria-label="Uur waarop de inzameling van morgen verschijnt" ${ui.busy ? 'disabled' : ''}>${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === hr ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('')}</select></label></div>`
  html += button('saveSensors', 'Opslaan', ui.busy === 'saveSensors' ? 'Opslaan…' : 'Opslaan', 'primary', ui.busy || !list ? 'disabled' : '')
  return frame('', topbar('Startscherm'), html, 'more')
}

// Energie-instellingen: de actuele waarden bovenaan Energie (vermogen nu). Totalen, kosten en grafieken komen uit het
// Energie-dashboard van Home Assistant; dat deel is hier alleen-lezen.
const EN_W = /^[kM]?W$/
const EN_GRID = /(electricity_meter|p1|dsmr|slimme_meter|grid|netafname|net_?power|_fase_|_phase|_l[123]\b)/i
const EN_FIELDS = [
  ['power', 'Stroom', 'Wat het huis nu verbruikt', e => EN_W.test(e.unit) || e.cls === 'power', e => /consum|verbruik|house|home|woning|load/i.test(e.id + ' ' + e.name) && !EN_GRID.test(e.id) && !/forecast|pv|solar_?prod|dc_/i.test(e.id)],
  ['solar', 'Opwek', 'Wat de zonnepanelen nu leveren', e => EN_W.test(e.unit) || e.cls === 'power', e => /(solar|zon|pv|omvormer|inverter).*(output|ac|total|power|vermogen)|ac_output|productie/i.test(e.id + ' ' + e.name) && !/forecast|verwacht|geschat|_dc_|pv[12]|phase|fase|grid|battery|accu|load/i.test(e.id + ' ' + e.name)],
  ['gasFlow', 'Gasdebiet', 'Optioneel: gasverbruik nu in m³ per uur (niet de meterstand)', e => /^(m³\/h|m3\/h|m³\/u|L\/h|l\/h|L\/min|l\/min)$/.test(e.unit), () => false]]
function enValue(e) {
  const v = Number(e.state)
  return Number.isFinite(v) ? nl(v, Math.abs(v) < 10 && v % 1 ? 2 : 0) + ' ' + e.unit : e.state === 'unavailable' ? 'niet beschikbaar' : ''
}
function energySetPage() {
  const f = ui.form, list = ui.entities
  let html = title('Energie', 'Kies de sensoren voor de actuele waarden bovenaan Energie. Totalen, kosten en grafieken komen uit het Energie-dashboard van Home Assistant.')
  if (!S.ha.connected) html += '<p class="warn">Home Assistant niet verbonden.</p>'
  else if (!list) html += '<p class="notice">Sensoren ophalen…</p>'
  else {
    html += '<div class="box enSet">' + EN_FIELDS.map(([k, label, sub, fit, good]) => {
      const opts = list.filter(fit), cur = f.sensors[k]
      if (cur && !opts.some(e => e.id === cur)) opts.unshift(list.find(e => e.id === cur) || { id: cur, name: cur, unit: '', state: '' })
      const sug = opts.filter(good), rest = opts.filter(e => !good(e))
      const o = e => `<option value="${safe(e.id)}" ${e.id === cur ? 'selected' : ''}>${safe(e.name)}${enValue(e) ? ' · ' + safe(enValue(e)) : ''}</option>`
      const pick = list.find(e => e.id === cur)
      const warn = k === 'power' && cur && EN_GRID.test(cur) ? '<small class="warn">Dit lijkt de netafname van de slimme meter. Met zonnepanelen is dat niet wat het huis verbruikt: kies liever het verbruik van de omvormer.</small>' : ''
      return `<div class="enRow"><label for="en-${k}"><b>${label}</b><small>${sub}${pick && enValue(pick) ? ' · nu ' + safe(enValue(pick)) : ''}</small>${warn}</label><select id="en-${k}" data-field="sensor:${k}"><option value="">Niet tonen</option>${sug.length ? `<optgroup label="Aanbevolen">${sug.map(o).join('')}</optgroup><optgroup label="Alle vermogenssensoren">${rest.map(o).join('')}</optgroup>` : rest.map(o).join('')}</select></div>`
    }).join('') + '</div>'
    const d = eData('day', 0), c = d?.configured
    if (!d) loadEnergy(false, 'day', 0)
    const yes = v => v ? 'Gekoppeld' : 'Niet gekoppeld'
    html += '<h4>Uit het Energie-dashboard</h4>' + (c ? `<div class="box enInfo"><div class="row"><span>Net (afname en teruglevering)</span><b>${yes(c.grid)}</b></div><div class="row"><span>Zonnepanelen</span><b>${yes(c.solar)}</b></div><div class="row"><span>Thuisaccu</span><b>${yes(c.battery)}</b></div><div class="row"><span>Gas</span><b>${yes(c.gas)}</b></div></div><small>Dit pas je aan in Home Assistant: Instellingen → Dashboards → Energie.</small>` : '<p class="notice">Ophalen…</p>')
  }
  html += button('saveEnergySet', 'Opslaan', ui.busy === 'saveEnergySet' ? 'Opslaan…' : 'Opslaan', 'primary', ui.busy || !list ? 'disabled' : '')
  return frame('', topbar('Energie'), html, 'more')
}

function lampSetPage() {
  const devs = S.ha.lights.concat(S.ha.media || [], S.ha.covers || [], S.ha.climates || [], S.ha.kitchen || [], (S.ha.cameras || []).filter(c => !c.printer), vacuumCards())
  const withArea = devs.filter(d => !(isMedia(d) && d.areaId === '_none'))
  const loose = (S.ha.media || []).filter(m => m.areaId === '_none')
  const areas = [...new Map(withArea.map(l => [l.areaId, l.area || 'Zonder ruimte'])).entries()]
  const sw = (d, on) => `<button role="switch" class="switch" aria-label="${safe(d.name)} tonen" aria-checked="${on}" data-action="hide:${d.id}" ${ui.busy ? 'disabled' : ''}></button>`
  const row = d => `<div class="row sub"><span class="devName">${isCamera(d) ? CAM_ICON.cctv : isVacuum(d) ? VAC_TILE_ICON : isKitchen(d) ? KITCHEN_ICON[d.kind] : isClimate(d) ? climIcon(d) : isCover(d) ? coverIcon(d) : isMedia(d) ? mediaIcon(d) : LIGHT_ICONS[lampIconName(d)].svg}${safe(d.name)}</span>${sw(d, !d.lampHidden)}</div>`
  let html = title('Kamers en apparaten', 'Kies welke kamers, lampen, spelers, rolluiken en camera\'s je onder Apparaten ziet. Verborgen lampen tellen niet mee bij Alles aan en Alles uit.')
  if (!devs.length) html += '<div class="box"><div class="row">Geen lampen of spelers gevonden</div></div>'
  for (const [id, name] of areas) {
    const items = withArea.filter(l => l.areaId === id)
    const shown = !S.settings.hiddenAreas.includes(id)
    const n = items.length
    html += `<div class="box areaBox ${shown ? '' : 'off'}"><div class="row"><b class="left">${safe(name)}<small>${n} ${n === 1 ? 'apparaat' : 'apparaten'}</small></b><button role="switch" class="switch" aria-label="${safe(name)} tonen" aria-checked="${shown}" data-action="hidearea:${id}" ${ui.busy ? 'disabled' : ''}></button></div>`
    if (shown) html += items.map(row).join('')
    html += '</div>'
  }
  if (loose.length) html += `<div class="box areaBox"><div class="row"><b class="left">Spelers zonder ruimte<small>Standaard verborgen (telefoons, laptops, dubbele koppelingen)</small></b></div>${loose.map(row).join('')}</div>`
  return frame('', topbar('Kamers en apparaten'), html, 'lights')
}
