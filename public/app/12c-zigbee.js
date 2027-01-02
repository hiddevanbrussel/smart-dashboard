'use strict'
// Sage Home – Zigbee2MQTT toevoegen (ontwerp Zigbee). Klassiek script: deelt de globale scope met de andere bestanden in public/app/.
// Alleen zichtbaar als de server de functie aanzet (S.features.zigbee). Het scherm openen doet niets op het netwerk;
// alleen 'Zoeken starten' vraagt de server om een sessie. De server opent, bewaakt en sluit het aanmeldvenster.

// Zigbee-merkteken uit het ontwerppakket en Lucide-pictogrammen (ISC-licentie, zie licenses/LUCIDE-LICENSE.txt).
const ZB_BADGE = '<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"><path d="M12 21H40L24 43H52M14 30a18 18 0 0 0 4 14M50 34a18 18 0 0 0-4-14M22 14Q32 8 41 13M23 51Q32 56 42 50"/></g></svg>'
const zbSvg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`
const ZB_ICON = {
  temperature: zbSvg('M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z'),
  humidity: zbSvg('M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z'),
  carbon_dioxide: zbSvg('M12.8 19.6A2 2 0 1 0 14 16H2M17.5 8a2.5 2.5 0 1 1 2 4H2M9.8 4.4A2 2 0 1 1 11 8H2'),
  illuminance: zbSvg('M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41'),
  battery: zbSvg('M22 14v-4M6 7h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z'),
  signal: zbSvg('M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 4v16'),
  motion: zbSvg('M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2'),
  door: zbSvg('M13 4h3a2 2 0 0 1 2 2v14M2 20h3M13 20h9M10 12v.01M13 4.56v16.86a.5.5 0 0 1-.6.49l-5.6-1.27A1 1 0 0 1 6 19.66V5.92a1 1 0 0 1 .76-.97l5.6-1.37a.5.5 0 0 1 .64.48Z'),
  other: zbSvg('M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2')
}
const zbIcon = e => ZB_ICON[e.cls] || (e.label === 'Signaalsterkte' ? ZB_ICON.signal : ['occupancy', 'presence', 'motion'].includes(e.cls) ? ZB_ICON.motion : ['door', 'window', 'opening'].includes(e.cls) ? ZB_ICON.door : e.cls === 'moisture' ? ZB_ICON.humidity : ZB_ICON.other)
const zbOn = () => S?.features?.zigbee === true && !!S.zigbee?.enabled
const zbStep = () => ui.zb?.step || 'ready'
const zbClock = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0') }
const zbName = c => c.description || [c.vendor, c.model].filter(Boolean).join(' ') || 'Zigbee-apparaat'

// Waarde zoals in de kamerweergave: binaire sensoren in woorden, getallen met een Nederlandse komma.
function zbValue(e) {
  if (e.value === null || e.value === undefined) return 'Onbekend'
  if (e.domain === 'binary_sensor') return e.value === 'on' ? ({ door: 'Open', window: 'Open', opening: 'Open', moisture: 'Nat', smoke: 'Rook!', gas: 'Gas!' }[e.cls] || 'Ja') : ({ door: 'Dicht', window: 'Dicht', opening: 'Dicht', moisture: 'Droog' }[e.cls] || 'Nee')
  const n = Number(e.value)
  if (!Number.isFinite(n)) return e.value
  const d = e.cls === 'temperature' ? 1 : Math.abs(n) < 10 && n % 1 ? 1 : 0
  return nl(n, d) + (e.unit ? (e.unit === '%' ? '%' : ' ' + e.unit) : '')
}

// ---------- Kamerweergave: sensorblok per apparaat (Kamer.png) ----------
// Controls (lamp, schakelaar…) gebruiken de bestaande kaartsoort; dit blok toont alleen meetwaarden met de apparaatnaam als bron.
function zbBlocks(areaId, edit) {
  if (!zbOn()) return ''
  return (S.zigbee.devices || []).filter(d => d.areaId === areaId).map(d => {
    const vals = d.entities.map(id => d.all.find(e => e.id === id)).filter(e => e && (e.domain === 'sensor' || e.domain === 'binary_sensor'))
    if (!vals.length && !edit) return ''
    const flash = ui.zbFlash?.id === d.id && Date.now() < ui.zbFlash.until
    const strip = edit ? button('zbedit:' + d.id, 'Sensoren aanpassen voor ' + d.name, 'Sensoren aanpassen', 'zbAdjust')
      : vals.map(e => `<span class="zbVal" role="listitem" aria-label="${safe(e.label + ' ' + zbValue(e))}">${zbIcon(e)}<b>${safe(zbValue(e))}</b></span>`).join('')
    return `<div class="zbBlock${flash ? ' flash' : ''}" data-zb="${d.id}">${isAdmin() ? button('zbedit:' + d.id, d.name + ' instellen', `<span>${safe(d.name)}</span>${icon('arrow')}`, 'zbName', 'aria-haspopup="dialog"') : `<div class="zbName"><span>${safe(d.name)}</span></div>`}<div class="zbVals" role="list">${strip}</div></div>`
  }).join('')
}
// Lokale plaatsing: lampen/schakelaars van een toegevoegd Zigbee-apparaat in de gekozen ruimte (HA-ruimte blijft ongewijzigd).
function zbPlacement() {
  const m = new Map()
  if (zbOn()) for (const d of S.zigbee.devices || []) for (const e of d.all) if (d.entities.includes(e.id) && !['sensor', 'binary_sensor'].includes(e.domain)) m.set(e.id, d.areaId)
  return m
}

// ---------- Toevoegvenster ----------
function zbOpen() {
  // Een volgende tik op + start een nieuwe toevoegroute (zonder netwerkverkeer).
  ui.zb = { step: 'ready', sid: null, session: null, cand: null, form: null, error: '', busy: false, confirmClose: false, said: '' }
  ui.zbFocus = document.activeElement?.dataset?.action || 'zbadd'
  ui.modal = { type: 'zigbee' }
  render()
  call('GET', '/api/zigbee/pending').then(r => { if (ui.zb) { ui.zb.pending = r.pending; render() } }).catch(() => {})
}
function zbSay(text) { if (ui.zb) ui.zb.said = text }

function zigbeeSheet() {
  const z = ui.zb || {}, st = S.zigbee || {}, step = zbStep()
  const head = (t) => `<div class="zbTop"><span class="zbSrc">Zigbee2MQTT</span><h2 id="zbTitle">${safe(t)}</h2>${button('zbclose', 'Sluiten', icon('close'), 'zbX')}</div>`
  const live = `<p class="sr" role="status" aria-live="polite">${safe(z.said || '')}</p>`
  if (z.confirmClose) {
    return head('Stoppen met instellen?') + `<p class="zbText">Het apparaat staat mogelijk al in Zigbee2MQTT. Als je nu stopt, wordt het niet aan je dashboard toegevoegd. Je kunt het later afmaken via de plusknop, zonder reset.</p>
 ${button('zbcloseyes', 'Later afmaken', 'Later afmaken', 'zbMain')}${button('zbcloseno', 'Verder instellen', 'Verder instellen', 'zbSecond')}` + live
  }
  if (step === 'ready') {
    const ok = st.bridge === 'online' && st.ready, open = st.permitOpen
    const status = st.bridge === 'online' ? (open ? 'Het netwerk staat al open voor nieuwe apparaten (buiten Sage Home).' : 'Verbonden met Zigbee2MQTT.') : st.bridge === 'offline' ? 'Zigbee2MQTT is offline.' : st.bridge === 'broker' ? 'Geen verbinding met de MQTT-broker' + (st.brokerError ? ': ' + st.brokerError.toLowerCase() : '') + '.' : 'Status van Zigbee2MQTT nog onbekend.'
    let h = head('Apparaat toevoegen') + `<div class="zbRadar still"><div>${ZB_BADGE}</div></div><h3 class="zbH">Zigbee</h3>
 <p class="zbNet ${ok && !open ? 'ok' : 'bad'}"><i></i>${safe(status)}</p>
 <p class="zbText">Zet je apparaat in de koppelmodus. Met Zoeken starten opent Zigbee2MQTT het netwerk twee minuten voor nieuwe apparaten; daarna gaat het vanzelf weer dicht.</p>`
    if (z.error) h += `<p class="warn" role="alert">${safe(z.error)}</p>`
    h += button('zbstart', 'Zoeken starten', z.busy ? 'Starten…' : 'Zoeken starten', 'zbMain', !ok || open || z.busy ? 'disabled' : '')
    if (!ok) h += button('zbreconnect', 'Opnieuw verbinden', 'Opnieuw verbinden', 'zbSecond')
    h += button('zbclose', 'Annuleren', 'Annuleren', 'zbSecond')
    if (z.pending?.length) h += `<h4 class="zbSub">Eerder gevonden, nog niet ingesteld</h4>` + z.pending.map(p => button('zbresume:' + p.id, 'Verder instellen: ' + (p.description || p.model || 'Zigbee-apparaat') + ', eindigt op ' + p.tail, `<span>${safe(p.description || [p.vendor, p.model].filter(Boolean).join(' ') || 'Zigbee-apparaat')}<small>…${safe(p.tail)}</small></span>${icon('arrow')}`, 'zbPend')).join('')
    return h + live
  }
  const s = z.session || {}
  if (step === 'search') {
    const cands = s.candidates || []
    const opening = s.window === 'opening'
    const text = cands.length ? 'Apparaat gevonden. Eigenschappen ophalen…' : opening ? 'Netwerk openen…' : 'Wachten op een nieuw Zigbee-apparaat in de buurt…'
    return head('Apparaat zoeken') + `<div class="zbRadar${opening ? ' still' : ''}"><div>${ZB_BADGE}</div></div>
 <h3 class="zbClock" aria-hidden="true">${s.endsAt ? zbClock(s.endsAt - (Date.now() - (s.skew || 0))) : '02:00'}</h3>
 <p class="zbText">${safe(text)}</p><p class="zbHint">Staat het apparaat in de koppelmodus? Houd het dicht bij een router of de coördinator.</p>
 ${z.error ? `<p class="warn" role="alert">${safe(z.error)}</p>` : ''}
 ${button('zbstop', 'Zoeken stoppen', 'Zoeken stoppen', 'zbSecond wide')}` + live
  }
  if (step === 'found') {
    const cands = s.candidates || []
    const close = s.closeState === 'confirmed' ? 'Netwerk gesloten.' : s.closeState === 'unconfirmed' ? 'Sluiting niet bevestigd. Controleer Zigbee2MQTT.' : s.closeState === 'pending' ? 'Netwerk sluiten…' : ''
    let h = head(cands.length ? (cands.length > 1 ? cands.length + ' apparaten gevonden' : 'Apparaat gevonden') : 'Geen apparaat gevonden')
    if (!cands.length) h += `<p class="zbText">${s.window === 'failed' ? safe(s.error || 'Zoeken mislukt.') : 'Er heeft zich geen nieuw apparaat aangemeld.'}</p>`
    if (close) h += `<p class="zbNet ${s.closeState === 'confirmed' ? 'ok' : 'bad'}"><i></i>${safe(close)}</p>`
    if (s.note) h += `<p class="zbHint">${safe(s.note)}</p>`
    if (cands.length > 1) h += '<p class="zbText">Kies elk apparaat en stel het apart in.</p>'
    h += cands.map(c => zbCandCard(c)).join('')
    if (!cands.length) h += button('zbagain', 'Opnieuw zoeken', 'Opnieuw zoeken', 'zbMain', st.bridge === 'online' && s.closeState !== 'unconfirmed' ? '' : 'disabled') + button('zbclose', 'Sluiten', 'Sluiten', 'zbSecond')
    return h + live
  }
  if (step === 'form') return zbForm() + live
  return head('Zigbee') + live
}
function zbCandCard(c) {
  const h = c.ha || {}
  let status = '', act = ''
  if (c.saved) status = 'Toegevoegd aan het dashboard.'
  else if (c.stage === 'joined') status = 'Aangemeld. Herkenning starten…'
  else if (c.stage === 'interview' || c.stage === 'verify') status = 'Eigenschappen ophalen…'
  else if (c.stage === 'failed') { status = 'Herkenning mislukt. Houd het apparaat wakker (druk kort op de knop) en controleer opnieuw.'; act = button('zbrecheck:' + c.id, 'Opnieuw controleren', 'Opnieuw controleren', 'zbSecond') }
  else if (c.stage === 'unsupported') status = 'Zigbee2MQTT ondersteunt dit model niet. Het staat wel in Zigbee2MQTT, maar Sage Home kan er geen kaarten of bediening voor maken.'
  else if (h.state === 'no_mqtt') { status = 'De MQTT-integratie in Home Assistant is niet actief.'; act = button('zbrecheck:' + c.id, 'Opnieuw controleren', 'Opnieuw controleren', 'zbSecond') }
  else if (h.state === 'waiting' || h.state === 'idle') { status = 'Wachten op Home Assistant…'; act = button('zbrecheck:' + c.id, 'Opnieuw controleren', 'Opnieuw controleren', 'zbSecond') }
  else if (h.state === 'choose') { status = 'Kies het juiste apparaat in Home Assistant:'; act = h.choices.map(x => button('zbhadev:' + c.id + ':' + x.id, x.name + ' ' + x.model, `${safe(x.name)}<small>${safe(x.model)}</small>`, 'zbPend')).join('') }
  else if (h.state === 'found') act = button('zbsetup:' + c.id, 'Instellen: ' + zbName(c), 'Instellen', 'zbMain')
  return `<div class="zbCand"><div class="zbProd">${zbProdArt(c)}<div><strong>${safe(c.vendor || 'Onbekend merk')}</strong><small>${safe(h.kind || c.description || c.model || 'Zigbee-apparaat')}</small><small class="zbIeee">${safe(c.model)}${c.model ? ' · ' : ''}…${safe(c.tail)}</small></div>${h.state === 'found' && c.stage === 'supported' ? '<span class="zbOk" aria-hidden="true">✓</span>' : ''}</div>
 ${status ? `<p class="zbText">${safe(status)}</p>` : ''}${act}</div>`
}
const zbProdArt = () => `<span class="zbArt">${ZB_BADGE}</span>`
function zbFormFrom(c, rec) {
  const ents = c.ha.entities
  const areaId = rec?.areaId || c.existing?.areaId || (ui.devRoom && ui.devRoom !== '_none' ? ui.devRoom : '') || (c.ha.area && (S.ha.areaList || []).some(a => a.id === c.ha.area) ? c.ha.area : '')
  return { cand: c, name: rec?.name || c.existing?.name || (c.description ? c.description.split(/[,(]/)[0].trim() : c.model || 'Zigbee-apparaat').slice(0, 40), areaId, order: ents.map(e => e.id), on: new Set(rec ? rec.entities : ents.filter(e => e.selected).map(e => e.id)), rec: rec || null, replace: false }
}
function zbForm() {
  const f = ui.zb.form, c = f.cand, rec = f.rec
  const ents = f.order.map(id => c.ha.entities.find(e => e.id === id)).filter(Boolean)
  const shown = ents.filter(e => e.role !== 'control'), ctl = ents.filter(e => e.role === 'control')
  const areas = S.ha.areaList || []
  let h = `<div class="zbTop"><span class="zbSrc">Zigbee2MQTT</span><h2 id="zbTitle">${rec ? 'Sensor instellen' : 'Apparaat gevonden'}</h2>${button('zbclose', 'Sluiten', icon('close'), 'zbX')}</div>`
  h += `<div class="zbProd">${zbProdArt(c)}<div><strong>${safe(c.vendor || 'Zigbee')}</strong><small>${safe(c.ha.kind || c.description)}</small>${c.tail ? `<small class="zbIeee">${safe(c.model)} · …${safe(c.tail)}</small>` : ''}</div><span class="zbOk" aria-hidden="true">✓</span></div>`
  h += `<div class="zbFields"><label><span>Naam</span><input data-field="zbname" maxlength="40" autocomplete="off" value="${safe(f.name)}" aria-label="Naam"></label>
 <label><span>Ruimte</span><select data-zbarea aria-label="Ruimte">${f.areaId ? '' : '<option value="" selected disabled>Kies een ruimte</option>'}${areas.map(a => `<option value="${safe(a.id)}"${a.id === f.areaId ? ' selected' : ''}>${safe(a.name)}</option>`).join('')}</select></label></div>`
  if (shown.length) {
    h += `<h4 class="zbSub">Tonen in de kamer</h4><div class="zbFields">` + shown.map((e, i) => {
      const on = f.on.has(e.id)
      const moves = rec ? button('zbmove:' + e.id + ':-1', e.label + ' omhoog', icon('up'), 'zbMove', i ? '' : 'disabled') + button('zbmove:' + e.id + ':1', e.label + ' omlaag', icon('down'), 'zbMove', i < shown.length - 1 ? '' : 'disabled') : ''
      return `<div class="zbRow">${zbIcon(e)}<span class="zbLbl">${safe(e.label)}<small>${safe(zbValue(e))}${e.role === 'optional' ? ' · optioneel' : ''}</small></span>${moves}<button type="button" role="switch" class="switch" aria-checked="${on}" aria-label="${safe(e.label)} tonen" data-action="zbent:${safe(e.id)}"></button></div>`
    }).join('') + '</div>'
  }
  if (ctl.length) h += `<p class="zbHint">Verschijnt als kaart bij Apparaten: ${safe([...new Set(ctl.map(e => e.label))].join(', '))}.</p>`
  if (!shown.length && !ctl.length) h += '<p class="zbText">Home Assistant meldt voor dit apparaat geen meetwaarden of bediening die Sage Home kan tonen.</p>'
  h += '<p class="zbHint">Alleen in Sage Home. De namen en ruimtes in Zigbee2MQTT en Home Assistant blijven ongewijzigd.</p>'
  if (ui.zb.error) h += `<p class="warn" role="alert">${safe(ui.zb.error)}</p>`
  if (ui.zb.exists) h += `<p class="warn" role="alert">${safe(ui.zb.exists)}</p>` + button('zbsave:replace', 'Vervangen', 'Vervangen', 'zbMain', ui.zb.busy ? 'disabled' : '')
  else h += button('zbsave', rec ? 'Bewaar' : 'Toevoegen', ui.zb.busy ? 'Bewaren…' : rec ? 'Bewaar' : 'Toevoegen', 'zbMain', ui.zb.busy || !f.name.trim() || !f.areaId ? 'disabled' : '')
  if (!rec && (ui.zb.session?.candidates || []).length > 1) h += button('zbback', 'Terug naar de lijst', 'Terug naar de lijst', 'zbSecond')
  return h
}

// ---------- Verloop: starten, volgen, stoppen ----------
function zbPollStart() {
  clearInterval(ui.zbPoll)
  ui.zbPoll = setInterval(zbPoll, 1000)
  clearInterval(ui.zbTick)
  ui.zbTick = setInterval(() => { const el = main.querySelector('.zbClock'), s = ui.zb?.session; if (el && s?.endsAt) el.textContent = zbClock(s.endsAt - (Date.now() - (s.skew || 0))) }, 250)
}
function zbPollStop() { clearInterval(ui.zbPoll); clearInterval(ui.zbTick); ui.zbPoll = ui.zbTick = null }
const ZB_SAY = { opening: 'Netwerk openen', open: 'Zoeken gestart, twee minuten', closing: 'Netwerk sluiten', closed: 'Netwerk gesloten', failed: 'Zoeken mislukt' }
function zbApply(s) {
  const z = ui.zb
  if (!z) return
  const before = z.session
  s.skew = Date.now() - s.now
  z.session = s
  const cands = s.candidates || []
  const searching = ['opening', 'open'].includes(s.window)
  if (z.step === 'search' && !searching) z.step = 'found'
  if (z.step === 'search' && cands.length && s.window !== 'open' && s.window !== 'opening') z.step = 'found'
  // Schermlezer: één melding per fasewissel of per nieuwe herkenning.
  const sig = s.window + '|' + s.closeState + '|' + cands.map(c => c.stage + c.ha.state).join(',')
  if (!before || before.sig !== sig) {
    const c = cands[0]
    zbSay(cands.length ? (c.stage === 'supported' && c.ha.state === 'found' ? 'Apparaat herkend: ' + zbName(c) : c.stage === 'failed' ? 'Herkenning mislukt' : c.ha.state === 'waiting' ? 'Wachten op Home Assistant' : 'Apparaat gevonden, eigenschappen ophalen') : ZB_SAY[s.window] || '')
  }
  s.sig = sig
  // Klaar met volgen als het venster bevestigd dicht is en elke kandidaat een eindtoestand heeft.
  const final = c => c.saved || ['failed', 'unsupported'].includes(c.stage) || (c.stage === 'supported' && c.ha.state === 'found')
  if (!searching && s.closeState !== 'pending' && cands.every(final) && (s.closeState === 'confirmed' || s.closeState === 'unconfirmed' || s.window === 'failed')) zbPollStop()
}
function zbPoll() {
  const z = ui.zb
  if (!z?.sid || ui.modal?.type !== 'zigbee') return zbPollStop()
  call('GET', '/api/zigbee/sessions/' + z.sid).then(s => { if (ui.zb?.sid !== s.id) return; zbApply(s); if (z.step !== 'form') render() })
    .catch(e => { if (!ui.zb) return; if (/niet gevonden/i.test(e.message)) { zbPollStop(); ui.zb.session = { ...(ui.zb.session || {}), window: 'closed' }; ui.zb.error = 'De zoeksessie is beëindigd (bijvoorbeeld door een herstart). Eerder gevonden apparaten kun je via + verder instellen.'; if (ui.zb.step === 'search') ui.zb.step = 'found'; render() } })
}
// Verlaten (sluiten, terug, omlaag vegen, andere pagina): eigen venster sluiten. Herhaalbaar; de server bewaakt de tijd ook zelf.
function zbLeave(keepalive) {
  const z = ui.zb
  zbPollStop()
  if (z?.sid) {
    const url = '/api/zigbee/sessions/' + z.sid + '/stop'
    if (keepalive) { try { fetch(url, { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'X-Sage': '1', 'Content-Type': 'application/json' }, body: '{}' }) } catch {} }
    else call('POST', url, {}).catch(() => {})
  }
  ui.zb = null
}
const zbNeedsConfirm = () => { const z = ui.zb; return !!z && !z.confirmClose && (z.step === 'form' && !z.form?.rec || (z.step === 'found' && (z.session?.candidates || []).some(c => !c.saved && c.stage !== 'unsupported'))) }
function zbCloseFocus() { const a = ui.zbFocus || 'zbadd'; setTimeout(() => main.querySelector(`[data-action="${CSS.escape(a)}"]`)?.focus({ preventScroll: true }), 30) }
window.addEventListener('pagehide', () => { if (ui.zb?.sid) zbLeave(true) })

// Acties: geregistreerd vanuit 20-acties.js (daar staat on()).
function zbActions() {
on(['zbadd'], () => zbOpen())
  on(['zbclose'], () => { if (zbNeedsConfirm()) { ui.zb.confirmClose = true; return render() } closeModal() })
  on(['zbcloseyes'], () => { ui.zb.confirmClose = false; ui.zb.step = 'ready'; closeModal() })
  on(['zbcloseno'], () => { ui.zb.confirmClose = false; render() })
  on(['zbreconnect'], () => { call('POST', '/api/zigbee/reconnect', {}).then(() => toast('Opnieuw verbinden…')).catch(e => toast(e.message, 'error')) })
  on(['zbstart', 'zbagain'], async () => {
    const z = ui.zb
    if (!z || z.busy) return
    z.busy = true; z.error = ''; render()
    try {
      const s = await call('POST', '/api/zigbee/sessions', {})
      if (ui.zb !== z) return call('POST', '/api/zigbee/sessions/' + s.id + '/stop', {}).catch(() => {})
      z.sid = s.id; z.step = 'search'; z.session = null; zbApply(s); zbPollStart()
    } catch (e) { z.error = e.message; z.step = 'ready' }
    z.busy = false; render()
  })
  on(['zbstop'], () => { const z = ui.zb; if (!z?.sid) return; call('POST', '/api/zigbee/sessions/' + z.sid + '/stop', {}).then(s => { if (!s.done) zbApply(s); z.step = 'found'; render() }).catch(e => { z.error = e.message; render() }); z.step = 'found'; render() })
  on(['zbrecheck'], arg => {
    const z = ui.zb
    if (z?.sid) call('POST', '/api/zigbee/sessions/' + z.sid + '/recheck', { candidate: arg }).then(s => { zbApply(s); zbPollStart(); render() }).catch(e => toast(e.message, 'error'))
    else if (z?.resume) zbResume(z.resume)
  })
  on(['zbhadev'], arg => {
    const [cid, dev] = arg.split(':'), z = ui.zb
    call('POST', '/api/zigbee/sessions/' + z.sid + '/recheck', { candidate: cid, haDevice: dev }).then(s => { zbApply(s); render() }).catch(e => toast(e.message, 'error'))
  })
  on(['zbsetup'], arg => {
    const c = (ui.zb.session?.candidates || []).find(x => x.id === arg)
    if (!c) return
    ui.zb.form = zbFormFrom(c); ui.zb.step = 'form'; ui.zb.error = ''; ui.zb.exists = ''
    zbSay('Apparaat instellen: ' + zbName(c)); render()
    main.querySelector('[data-field="zbname"]')?.focus({ preventScroll: true })
  })
  on(['zbback'], () => { ui.zb.step = 'found'; ui.zb.form = null; render() })
  on(['zbent'], arg => { const f = ui.zb.form; f.on.has(arg) ? f.on.delete(arg) : f.on.add(arg); render() })
  on(['zbmove'], arg => {
    const i = arg.lastIndexOf(':'), id = arg.slice(0, i), dir = Number(arg.slice(i + 1)), f = ui.zb.form
    const a = f.order.indexOf(id), b = a + dir
    if (a < 0 || b < 0 || b >= f.order.length) return
    ;[f.order[a], f.order[b]] = [f.order[b], f.order[a]]; render()
    main.querySelector(`[data-action="zbmove:${CSS.escape(id)}:${dir}"]`)?.focus({ preventScroll: true })
  })
  function zbResume(pid) {
    const z = ui.zb
    z.busy = true; z.resume = pid; render()
    call('POST', '/api/zigbee/pending/' + pid + '/check', {}).then(c => {
      z.busy = false
      if (c.stage === 'supported' && c.ha.state === 'found') { z.form = zbFormFrom(c); z.step = 'form' }
      else { z.session = { window: 'closed', closeState: 'confirmed', candidates: [c] }; z.step = 'found' }
      render()
    }).catch(e => { z.busy = false; z.error = e.message; render() })
  }
  on(['zbresume'], arg => zbResume(arg))
  on(['zbsave'], async arg => {
    const z = ui.zb, f = z?.form
    if (!f || z.busy) return
    const name = f.name.trim()
    if (!name) return main.querySelector('[data-field="zbname"]')?.focus()
    if (!f.areaId) return main.querySelector('select[data-zbarea]')?.focus()
    // Volgorde: de gekozen entiteiten in de volgorde van de lijst.
    const entities = f.order.filter(id => f.on.has(id))
    z.busy = true; z.error = ''; render()
    try {
      let r
      if (f.rec) { await call('PUT', '/api/zigbee/devices/' + f.rec.id, { name, areaId: f.areaId, entities }); r = { id: f.rec.id, areaId: f.areaId } }
      else if (z.resume && !z.sid) r = await call('POST', '/api/zigbee/pending/' + z.resume + '/save', { name, areaId: f.areaId, entities, replace: arg === 'replace' })
      else r = await call('POST', '/api/zigbee/sessions/' + z.sid + '/save', { candidate: f.cand.id, name, areaId: f.areaId, entities, replace: arg === 'replace' })
        const left = !f.rec && (z.session?.candidates || []).filter(c => !c.saved && c.id !== f.cand.id && c.stage !== 'unsupported' && c.stage !== 'failed')
      if (left && left.length) { f.cand.saved = true; const c = z.session.candidates.find(x => x.id === f.cand.id); if (c) c.saved = true; z.step = 'found'; z.form = null; z.busy = false; toast('Toegevoegd'); return render() }
      // Juiste kamer in beeld en de nieuwe waarden kort markeren.
      ui.zb = null; zbPollStop(); ui.modal = null
      ui.page = 'lights'; ui.devCat = ''; ui.lightSearch = false; ui.lightEdit = false
      if (ui.devRoom && ui.devRoom !== r.areaId) ui.devRoom = r.areaId
      ui.zbFlash = { id: r.id, until: Date.now() + 2600 }
      render()
      setTimeout(() => { const el = main.querySelector(`[data-zb="${r.id}"]`); el?.scrollIntoView({ block: 'center', behavior: 'auto' }); el?.querySelector('.zbName')?.focus({ preventScroll: true }) }, 80)
      setTimeout(() => { if (ui.zbFlash?.id === r.id) { ui.zbFlash = null; render() } }, 2700)
      toast(f.rec ? 'Opgeslagen' : 'Toegevoegd aan ' + ((S.ha.areaList || []).find(a => a.id === r.areaId)?.name || 'de kamer'))
    } catch (e) {
      z.busy = false
      if (e.status === 409 && /Vervangen/.test(e.message)) z.exists = e.message
      else z.error = e.message
      render()
    }
  })
  on(['zbedit'], arg => {
    const d = (S.zigbee?.devices || []).find(x => x.id === arg)
    if (!d) return
    const c = { vendor: 'Zigbee', model: '', description: '', tail: '', ha: { kind: '', entities: d.all.map(e => ({ ...e, role: ['sensor', 'binary_sensor'].includes(e.domain) ? (['battery', 'voltage'].includes(e.cls) || e.label === 'Signaalsterkte' ? 'optional' : 'measure') : 'control' })) } }
    const order = [...d.entities, ...d.all.map(e => e.id).filter(id => !d.entities.includes(id))]
    ui.zb = { step: 'form', form: { ...zbFormFrom(c, { id: d.id, name: d.name, areaId: d.areaId, entities: d.entities }), order }, busy: false, error: '', said: '' }
    ui.zbFocus = 'zbedit:' + arg
    ui.modal = { type: 'zigbee' }
    render()
  })
}
