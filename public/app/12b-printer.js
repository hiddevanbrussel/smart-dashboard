'use strict'
// Sage Home – 3D-printer: kaart (klein/groot) op Apparaten en in Favorieten, detailvenster, instellingen.
// Gegevens komen van de server (S.ha.printers, al genormaliseerd met public/printer.js). Hier alleen weergave en
// het model per moment (aftellen tot de vaste eindtijd; de eindtijd verandert alleen bij een nieuwe sensorwaarde).

const PRINTER_ICON = '<svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h22M7 4v8h18V4M13 12v4l3 2 3-2v-4M16 18v2M9 23h14M7 26h18M4 29h24"/></svg>'
const PR_ACTIVE = ['preparing', 'printing', 'paused', 'error']
const PR_TTL = 5 * 60e3
const isPrinter = d => d.kind === 'printer'
const printers = () => S.ha.printers || []
function prModel(p, now = Date.now()) {
  // Resterend = vaste eindtijd min nu (aftellen); geen nieuwe eindtijd per weergave.
  const remaining = p.state === 'printing' && p.finish ? Math.max(0, (p.finish - now) / 60000) : p.remaining
  return Printer.model({ state: p.state, progress: p.progress, remaining, finish: p.finish, completedAt: p.completedAt, capabilities: p.actions }, now, PR_TTL)
}
const prSize = p => S.settings.cardSizes?.[p.id] === 'large' ? 'large' : 'small'
const prTime = t => new Date(t).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' })
// Eindtijd met datum als die op een andere dag valt.
function prEnd(t) {
  const d = new Date(t), today = new Date(), tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1)
  if (d.toDateString() === today.toDateString()) return 'Klaar om ' + prTime(t)
  if (d.toDateString() === tomorrow.toDateString()) return 'Klaar morgen om ' + prTime(t)
  return 'Klaar ' + d.toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short' }) + ' om ' + prTime(t)
}
function prCaption(p, m) {
  if (m.end) return prEnd(m.end)
  if (p.state === 'error') return p.error || 'Controleer de printer'
  if (p.state === 'completed') return 'De print is klaar'
  if (p.state === 'paused') return 'Gepauzeerd'
  if (p.state === 'offline') return 'Niet bereikbaar'
  return ''
}
const prMeter = (m, label) => m.progress === null ? '' : `<div class="prMeter" role="progressbar" aria-label="${safe(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(m.progress)}"><div class="prTrack"><i style="width:${Math.round(m.progress)}%"></i></div><span>${Math.round(m.progress)}%</span></div>`
// Geen preview van de integratie: het printericoon met de balk (geen voorbeeldobject).
const prGlyph = (p, m) => `<div class="prGlyph" data-state="${p.state}">${m.state === 'completed' ? '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>' : PRINTER_ICON}</div>`

// Kaart op Apparaten (klein of groot) en in Favorieten (altijd groot).
function printerTile(p, a, edit, fav) {
  const m = prModel(p), big = fav || prSize(p) === 'large'
  const open = edit ? 'printerset:' + p.key : 'printer:' + p.key
  const status = p.state === 'offline' ? 'Niet bereikbaar' : m.short || m.label
  const label = (a?.name ? a.name + ', ' : '') + p.name + ', ' + status + (edit ? ', wijzigen' : '')
  if (!big) return `<div class="lightTile printer" data-on="${PR_ACTIVE.includes(p.state)}" data-gone="${p.state === 'offline'}" data-pstate="${p.state}" data-lamp="${safe(p.id)}">` +
    button(open, label, PRINTER_ICON, 'tileToggle', 'aria-haspopup="dialog"') +
    button(open, label, `<span><b>${safe(p.name)}</b><small>${safe(edit ? 'Wijzigen' : status)}</small></span>`, 'tileOpen', 'aria-haspopup="dialog"') + '</div>'
  const cap = prCaption(p, m)
  return `<div class="prCard${fav ? ' prFav' : ''}" data-pstate="${p.state}" data-lamp="${safe(p.id)}">${button(open, label, `<span class="prTop"><b>${safe(p.name)}</b>${icon('arrow')}</span><small class="prObj">${safe(p.object || p.area || (edit ? 'Wijzigen' : ''))}</small><span class="prBody"><span class="prText"><strong>${safe(m.state === 'completed' ? '✓ Print voltooid' : m.headline)}</strong>${cap && !(m.state === 'paused' && m.headline === 'Gepauzeerd') ? `<small>${safe(cap)}</small>` : ''}</span>${prGlyph(p, m)}</span>${prMeter(m, 'Voortgang ' + p.name)}`, 'prOpen', 'aria-haspopup="dialog"')}</div>`
}

// Favorieten: handmatig vastgezet ('printer') toont alle printers; automatisch bij actieve of net voltooide print.
const printerFavList = pinned => printers().filter(p => pinned || (p.auto && prModel(p).favorite)).map(printerFav)
const printerFavs = pinned => printerFavList(pinned).join('')
// Favorietentegel (ontwerp Printer-Balans): zelfde tegel als Verlichting en Dreame, één van twee kolommen.
// Tik op de kaart → detail; aparte knop rechtsboven alleen voor pauzeren/hervatten als die echt beschikbaar is,
// en die opent de bestaande bevestiging (de server controleert de actieve print opnieuw).
function printerFav(p) {
  const m = prModel(p)
  const line = p.state === 'offline' ? 'Niet bereikbaar' : p.state === 'error' ? 'Storing' + (p.error ? ' · ' + p.error : '') : m.short || m.label
  const mode = p.state === 'paused' ? 'paused' : ['error', 'offline', 'unknown'].includes(p.state) ? 'fault' : ''
  const level = m.progress === null ? null : Math.round(m.progress)
  const meter = level !== null && p.state !== 'offline' ? `<span class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${level}" aria-label="Voortgang print" style="--level:${level}%"></span>` : '<span class="meter empty" aria-hidden="true"></span>'
  const act = m.actions.find(a => a === 'pause' || a === 'resume')
  const verb = act === 'pause' ? 'Pauzeren' : 'Hervatten'
  const svg = act === 'pause' ? '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M8 5v14M16 5v14"/></svg>' : '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 5L18 12 7 19Z"/></svg>'
  const busy = ui.prBusy === p.key
  return `<article class="fcard vac prt ${mode}" data-fav="printer" data-pstate="${p.state}" data-lamp="${safe(p.id)}">
 ${button('printer:' + p.key, p.name + ' openen, ' + line, `<span class="fart"><img alt="" class="machine" src="assets/fav/machine.svg"></span><strong><span class="prtName">${safe(p.name)}</span>${icon('arrow')}</strong><small>${safe(line)}</small>${meter}`, 'fopen', 'aria-haspopup="dialog"')}
 ${act ? button('prquick:' + p.key + ':' + act, p.name + ', ' + verb, `<span>${svg}</span>`, 'fquick', busy ? 'disabled aria-haspopup="dialog"' : 'aria-haspopup="dialog"') : ''}</article>`
}
// Verdwijnen na voltooiing plannen zonder nieuwe statusupdate (op basis van het opgeslagen voltooid-tijdstip).
let prTimer = null
function printerTick() {
  clearTimeout(prTimer)
  const now = Date.now(), next = printers().map(p => p.state === 'completed' && p.completedAt ? p.completedAt + PR_TTL - now : Infinity).filter(x => x > 0).sort((a, b) => a - b)[0]
  // Elke minuut verversen tijdens een print (aftellen), anders precies op het moment dat 'voltooid' verloopt.
  const busy = printers().some(p => p.state === 'printing')
  const wait = Math.min(busy ? 60e3 - now % 60e3 + 50 : Infinity, next ?? Infinity)
  if (Number.isFinite(wait)) prTimer = setTimeout(() => { render(); printerTick() }, wait)
}

// Detailvenster: alleen beschikbare velden; camera via de bestaande cameraweergave; bediening met bevestiging.
function printerControls(key) {
  const p = printers().find(x => x.key === key)
  if (!p) return `<header><h3>3D-printer</h3>${button('close', 'Sluiten', icon('close'))}</header><p class="notice">Niet meer gevonden.</p>`
  const m = prModel(p), cap = prCaption(p, m), cam = p.camera && (S.ha.cameras || []).find(c => c.id === p.camera)
  const facts = [
    p.layer !== null && p.layers !== null ? [Math.round(p.layer) + ' / ' + Math.round(p.layers), 'Laag'] : p.layer !== null ? [String(Math.round(p.layer)), 'Laag'] : null,
    p.nozzle !== null ? [Math.round(p.nozzle) + ' °C', 'Nozzle'] : null,
    p.bed !== null ? [Math.round(p.bed) + ' °C', 'Printbed'] : null
  ].filter(Boolean)
  let h = `<header><div><small class="prRoom">${safe(p.area || '')}</small><h3>${safe(p.name)}</h3></div>${button('close', 'Sluiten', icon('close'))}</header>`
  if (cam) h += `<div class="prCam">${button('camera:' + cam.id, 'Camera ' + p.name + ' bekijken', `<img data-camimg="${safe(cam.id)}" alt="" hidden><span class="prCamCta">${CAM_ICON.cctv}<span>Camera bekijken</span></span>`, 'prCamBtn')}</div>`
  h += `<div class="prDetail"><b class="prObjName">${safe(p.object || 'Geen print')}</b><span class="prState" data-pstate="${p.state}"><i aria-hidden="true"></i>${safe(m.label)}</span>`
  if (m.duration || m.state === 'completed') h += `<strong class="prBig">${safe(m.state === 'completed' ? '✓ Print voltooid' : m.headline)}</strong>`
  if (cap && p.state !== 'paused') h += `<small class="prCap">${safe(cap)}</small>`
  h += prMeter(m, 'Voortgang') + '</div>'
  if (facts.length) h += `<div class="prFacts">${facts.map(([v, k]) => `<div><strong>${safe(v)}</strong><small>${k}</small></div>`).join('')}</div>`
  const extra = [p.material ? ['Materiaal', p.material] : null, p.color ? ['Kleur', `<i class="prSwatch" style="background:${p.color}"></i>${safe(p.color)}`] : null].filter(Boolean)
  if (extra.length) h += '<div class="box prList">' + extra.map(([k, v]) => `<div class="row"><span>${k}</span><span>${k === 'Kleur' ? v : safe(v)}</span></div>`).join('') + '</div>'
  // Bediening: alleen beschikbare acties voor deze print; eerst bevestigen, dan één opdracht.
  const pend = ui.prConfirm?.key === key ? ui.prConfirm : null
  const NAMES = { pause: 'Pauzeren', resume: 'Hervatten', stop: 'Stoppen' }
  if (pend) h += `<div class="prAsk" role="alertdialog" aria-label="Bevestigen"><p>${pend.action === 'stop' ? 'De print stoppen? Dit kan niet ongedaan worden.' : NAMES[pend.action] + '?'}</p><div class="prBtns">${button('prcancel', 'Annuleren', 'Annuleren', 'chip')}${button('prgo', 'Ja, ' + NAMES[pend.action].toLowerCase(), 'Ja, ' + NAMES[pend.action].toLowerCase(), 'chip ' + (pend.action === 'stop' ? 'danger' : 'primary'), ui.prBusy ? 'disabled' : '')}</div></div>`
  else if (m.actions.length) h += `<div class="prBtns">${m.actions.map(a => button('prask:' + key + ':' + a, NAMES[a], (a === 'pause' ? '<i class="prI">❚❚</i>' : a === 'resume' ? '<i class="prI">▶</i>' : '<i class="prI stop"></i>') + NAMES[a], 'chip' + (a === 'stop' ? ' danger' : ''), ui.prBusy ? 'disabled' : '')).join('')}</div>`
  if (ui.prBusy === key) h += '<p class="notice" role="status">Wachten op bevestiging van de printer…</p>'
  if (ui.prError?.key === key) h += `<p class="warn" role="alert">${safe(ui.prError.msg)}</p>`
  return h
}

// Wijzig (per printer): naam, kamer en kaartgrootte. Naam en kamer horen bij de printer-instelling.
function printerSetSheet(key) {
  const p = printers().find(x => x.key === key)
  if (!p) return `<header><h3>3D-printer</h3>${button('close', 'Sluiten', icon('close'))}</header>`
  const areas = lightAreas().filter(a => a.id !== '_none')
  const size = prSize(p)
  return `<header><h3>${safe(p.name)}</h3>${button('close', 'Sluiten', icon('close'))}</header>
  <label class="fieldLbl">Naam<input data-field="prname" maxlength="60" value="${safe(ui.prName ?? p.name)}"></label>
  <label class="fieldLbl">Kamer<select data-prarea>${[{ id: '', name: 'Kamer van de printer in Home Assistant' }, ...(S.ha.areaList || areas)].map(a => `<option value="${safe(a.id)}"${(ui.prArea ?? p.areaSet) === a.id ? ' selected' : ''}>${safe(a.name)}</option>`).join('')}</select></label>
  <div class="box ctl"><div class="row"><span>Kaartgrootte</span><div class="segc" role="radiogroup" aria-label="Kaartgrootte">${[['small', 'Klein'], ['large', 'Groot']].map(([k, l]) => `<button role="radio" aria-checked="${size === k}" data-action="prsize:${key}:${k}">${l}</button>`).join('')}</div></div>
  <div class="row"><span>Automatisch in Favorieten</span><button role="switch" class="switch" aria-label="Automatisch tonen in Favorieten" aria-checked="${p.auto}" data-action="prauto:${key}"></button></div></div>
  <div class="devCatBtns">${button('close', 'Annuleer', 'Annuleer', 'chip')}${button('prsave:' + key, 'Bewaar', 'Bewaar', 'chip primary', ui.busy ? 'disabled' : '')}</div>`
}

// ---------- Instellingen: Meer → 3D-printer ----------
// Per veld een entiteit kiezen (eerst die van hetzelfde apparaat), statustabel bevestigen, camera en knoppen koppelen.
const PR_FIELDS = [
  ['state', 'Status (verplicht)'], ['printing', 'Bezig met printen (aan/uit)'], ['paused', 'Gepauzeerd (aan/uit)'], ['event', 'Printgebeurtenis'],
  ['name', 'Bestand of objectnaam'], ['jobId', 'Unieke print-ID'], ['progress', 'Voortgang (%)'], ['remaining', 'Resterende tijd'], ['finish', 'Eindtijd'],
  ['layer', 'Huidige laag'], ['layers', 'Aantal lagen'], ['nozzle', 'Nozzle (°C)'], ['bed', 'Printbed (°C)'], ['material', 'Materiaal'], ['color', 'Kleur'], ['error', 'Foutmelding']
]
const PR_FACTOR = ['progress', 'remaining', 'layer', 'layers', 'nozzle', 'bed']
const PR_DOM = { printing: /^(binary_sensor|input_boolean)\./, paused: /^(binary_sensor|input_boolean)\./, event: /^event\./ }
function printersLoad() {
  call('GET', '/api/printers').then(r => { ui.prCfg = r; render() }).catch(e => { ui.prCfg = { error: e.message, printers: [], entities: [] }; render() })
}
const prSlug = name => (name || 'printer').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'printer'
function prEntSelect(field, cur, ents, dev, dom) {
  const list = ents.filter(e => dom.test(e.id))
  const mine = dev ? list.filter(e => e.dev === dev) : [], rest = list.filter(e => !mine.includes(e))
  const opt = e => `<option value="${safe(e.id)}"${e.id === cur ? ' selected' : ''}>${safe(e.name)}${e.state && !/^(button|camera)\./.test(e.id) ? ' · ' + safe(e.state.slice(0, 24)) + (e.unit ? ' ' + safe(e.unit) : '') : ''}</option>`
  return `<select data-prfield="${field}" aria-label="${safe(field)}"><option value="">Niet gekoppeld</option>${mine.length ? `<optgroup label="Van deze printer">${mine.map(opt).join('')}</optgroup><optgroup label="Overige">${rest.map(opt).join('')}</optgroup>` : rest.map(opt).join('')}</select>`
}
function printersPage() {
  const cfg = ui.prCfg, d = ui.prDraft
  let html = title('3D-printer', 'Koppel de sensoren van je printer. Niets wordt aangenomen: kies en bevestig zelf.')
  if (!cfg) return frame('', topbar('3D-printer'), html + '<p class="notice">Ophalen…</p>', 'more')
  if (cfg.error) html += `<p class="warn" role="alert">${safe(cfg.error)}</p>`
  if (!d) {
    html += cfg.printers.length ? cfg.printers.map(p => line('predit:' + p.id, 'print', p.name, (printers().find(x => x.key === p.id) ? Printer.labels[printers().find(x => x.key === p.id).state] : '') + ' · ' + Object.keys(p.fields).length + ' velden')).join('') : '<p class="notice">Nog geen 3D-printer gekoppeld.</p>'
    if (cfg.printers.length < 5) html += `<h4>Printer toevoegen</h4><div class="box ctl"><label class="fieldLbl">Statussensor van de printer${prEntSelect('newstate', ui.prNewState || '', cfg.entities, '', /^(sensor|select|text)\./)}</label><div class="devCatBtns">${button('prsuggest', 'Voorstel maken', 'Voorstel maken', 'chip primary', ui.prNewState ? '' : 'disabled')}</div></div>`
    return frame('', topbar('3D-printer'), html, 'more')
  }
  const ents = cfg.entities, dev = ents.find(e => e.id === d.fields.state?.id)?.dev || ''
  html += `<label class="fieldLbl">Naam<input data-field="prdname" maxlength="60" value="${safe(d.name)}"></label>`
  html += `<label class="fieldLbl">Kamer<select data-prdarea>${[{ id: '', name: 'Kamer van de printer in Home Assistant' }, ...(S.ha.areaList || [])].map(a => `<option value="${safe(a.id)}"${d.areaId === a.id ? ' selected' : ''}>${safe(a.name)}</option>`).join('')}</select></label>`
  html += `<div class="box ctl"><div class="row"><span>Automatisch in Favorieten</span><button role="switch" class="switch" aria-label="Automatisch tonen in Favorieten" aria-checked="${d.auto}" data-action="prdauto"></button></div></div>`
  html += '<h4>Velden</h4><div class="box prFields">' + PR_FIELDS.map(([k, l]) => `<div class="prField"><label class="fieldLbl">${l}${prEntSelect(k, d.fields[k]?.id || '', ents, dev, PR_DOM[k] || (k === 'state' ? /^(sensor|select|text)\./ : /^(sensor|text|select|number|input_text|input_select|input_number)\./))}</label>${PR_FACTOR.includes(k) && d.fields[k] ? `<label class="fieldLbl prFactor">Factor<input data-prfactor="${k}" inputmode="decimal" value="${safe(String(d.fields[k].factor ?? 1))}" aria-label="Factor ${safe(l)}"></label>` : ''}</div>`).join('') + '</div>'
  html += '<p class="notice">Factor: 60 als de resterende tijd in uren is, 0.016666666666666666 bij seconden, 100 bij een fractie (0–1) voor voortgang.</p>'
  // Statustabel: de ruwe waarden van de statussensor → status in de app. Huidige waarde staat bovenaan.
  const raw = ents.find(e => e.id === d.fields.state?.id)?.state
  const keys = [...new Set([...(raw && !['unknown', 'unavailable'].includes(raw) ? [raw] : []), ...Object.keys(d.statusMap)])]
  html += `<h4>Statustabel</h4><p class="notice">${raw ? 'Nu meldt de printer: “' + safe(raw) + '”. ' : ''}Koppel elke ruwe waarde aan een status. Onbekende waarden tonen “Onbekend”.</p><div class="box prMap">` + keys.map(k => `<div class="row"><span>${safe(k)}</span><select data-prmap="${safe(k)}" aria-label="Status voor ${safe(k)}"><option value="">Niet gebruiken</option>${Object.keys(Printer.labels).map(v => `<option value="${v}"${d.statusMap[k] === v ? ' selected' : ''}>${safe(Printer.labels[v])}</option>`).join('')}</select></div>`).join('') + '</div>'
  html += `<h4>Camera en bediening</h4><div class="box prFields"><label class="fieldLbl">Camera${prEntSelect('camera', d.camera, ents, dev, /^camera\./)}</label>${['pause', 'resume', 'stop'].map(a => `<label class="fieldLbl">${{ pause: 'Knop pauzeren', resume: 'Knop hervatten', stop: 'Knop stoppen' }[a]}${prEntSelect('act_' + a, d.actions[a] || '', ents, dev, /^button\./)}</label>`).join('')}</div><p class="notice">Alleen knoppen van dezelfde printer. Elke opdracht vraagt eerst om bevestiging.</p>`
  html += `<div class="devCatBtns">${d.isNew ? '' : button('prdelete', 'Printer verwijderen', 'Verwijderen', 'chip danger')}${button('prdcancel', 'Annuleer', 'Annuleer', 'chip')}${button('prdsave', 'Bewaar', 'Bewaar', 'chip primary', ui.busy ? 'disabled' : '')}</div>`
  return frame('', topbar('3D-printer'), html, 'more')
}
