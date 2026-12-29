'use strict'
// Sage Home – Keuken: oven, magnetron, vaatwasser. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Keuken: oven, magnetron en vaatwasser (Home Connect) ----------
const KITCHEN_ICON = {
  oven: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M5 2h14q3 0 3 3v14q0 3-3 3H5q-3 0-3-3V5q0-3 3-3ZM2 8h20M6 5h.02M10 5h.02M16 5h2M7 11h10M8 18c-2-2 2-2 0-4M12 18c-2-2 2-2 0-4M16 18c-2-2 2-2 0-4"/></svg>',
  microwave: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM16 4v16M5 10q2-2 4 0t4 0M5 14q2-2 4 0t4 0M19 9h.01M19 15h.01"/></svg>',
  dishwasher: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2" width="19" height="20" rx="3"/><path d="M2.5 7.5h19M6 4.75h3M17.7 4.75h.1"/><circle cx="9.3" cy="14.5" r="4"/><path d="M13.7 10.6a4.1 4.1 0 0 1 0 7.8M6 18.6h12"/></svg>'
}
const hhmm = iso => new Date(iso).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' })
// Resterende tijd loopt in de app door tussen twee updates van Home Assistant.
function kitchenRemaining(k) {
  if (!Number.isFinite(k.remainingSeconds)) return null
  if (k.phase !== 'run' || !k.remainingAt) return k.remainingSeconds
  return Math.max(0, k.remainingSeconds - (Date.now() - Date.parse(k.remainingAt)) / 1000)
}
const kitchenStatus = k => kkCompactStatus({ kind: k.kind, phase: k.phase, currentC: k.currentC, remainingSeconds: kitchenRemaining(k) })
const kitchenSize = (k, draft) => kkSizeFor(k, draft || S.settings.cardSizes || {})
const kitchenRunning = k => ['run', 'heat', 'ready', 'pause', 'action'].includes(k.phase)
const mmss = t => Math.floor(t / 60) + ':' + String(Math.round(t % 60)).padStart(2, '0')
// Grote kaart: groot getal (gemeten temperatuur of resterende tijd), programma, en ingestelde waarde.
function kitchenBig(k) {
  const rem = kitchenRemaining(k)
  if (k.kind === 'oven' && kitchenRunning(k) && Number.isFinite(k.currentC)) return [Math.round(k.currentC) + ' °C', '']
  if (kitchenRunning(k) && Number.isFinite(rem) && rem > 0) return k.kind !== 'microwave' ? [String(Math.ceil(rem / 60)), 'min'] : [mmss(Math.ceil(rem)), '']
  return [kitchenStatus(k), '']
}
function kitchenMeta(k) {
  const rem = kitchenRemaining(k), bits = []
  if (k.kind === 'oven' && kitchenRunning(k) && Number.isFinite(k.setC)) bits.push('Ingesteld op ' + Math.round(k.setC) + ' °C')
  if (k.kind === 'dishwasher') {
    if (kitchenRunning(k)) { if (k.stage) bits.push(k.stage); if (k.finishAt) bits.push('klaar om ' + hhmm(k.finishAt)) }
    else if (k.warnings?.length) bits.push(k.warnings[0])
    else bits.push(k.phase === 'unavailable' ? 'Alleen-lezen' : 'Tik om te kiezen')
    return bits.join(' · ')
  }
  if (kitchenRunning(k) && Number.isFinite(rem) && rem > 0) bits.push(k.kind === 'oven' ? 'nog ' + Math.ceil(rem / 60) + ' min' : 'nog ' + mmss(Math.ceil(rem)))
  if (!kitchenRunning(k)) bits.push(k.phase === 'unavailable' ? 'Alleen-lezen' : 'Tik om in te stellen')
  return bits.join(' · ')
}
// Grote kaart, zoals de klimaatkaart: linksboven één groot getal (of het icoon als er niets loopt),
// onderaan de naam en één korte statusregel. Meer staat in het detailvenster.
function kitchenFace(k) {
  const rem = kitchenRemaining(k), left = Number.isFinite(rem) && rem > 0
  const set = Number.isFinite(k.setC) ? Math.round(k.setC) + '°' : ''
  const temp = Number.isFinite(k.currentC) ? [String(Math.round(k.currentC)), '°C'] : null
  const time = left ? (k.kind === 'microwave' ? [mmss(Math.ceil(rem)), ''] : [String(Math.ceil(rem / 60)), 'min']) : null
  const join = (...a) => a.filter(Boolean).join(' · ')
  if (k.phase === 'unavailable') return { line: 'Geen verbinding', tone: 'muted' }
  if (k.phase === 'pause') return { big: time, line: 'Gepauzeerd', tone: 'on' }
  if (k.phase === 'action') return { big: time, line: 'Actie nodig', tone: 'warn' }
  if (k.phase === 'error') return { line: 'Storing', tone: 'warn' }
  if (k.kind === 'oven') {
    if (k.phase === 'heat') return { big: temp, line: set ? 'Opwarmen tot ' + set : 'Voorverwarmen', tone: 'on' }
    if (k.phase === 'ready') return { big: temp, line: 'Op temperatuur', tone: 'on' }
    if (k.phase === 'run') return { big: time || temp, line: join(k.program, set), tone: 'on' }
  }
  if (k.kind === 'microwave' && k.phase === 'run') return { big: time, line: k.powerW ? (k.powerW === 'max' ? 'Max vermogen' : k.powerW + ' W') : k.program, tone: 'on' }
  if (k.kind === 'dishwasher' && k.phase === 'run') return { big: time, line: k.finishAt ? 'Klaar om ' + hhmm(k.finishAt) : k.stage || k.program || 'Bezig', tone: 'on' }
  if (k.phase === 'done') return { line: 'Klaar', tone: 'on' }
  if (k.warnings?.length) return { line: k.warnings[0], tone: 'warn' }
  return { line: 'Stand-by', tone: 'muted' }
}
// Kaart in twee formaten; in het voorbeeld (Kaartgrootte) niet bedienbaar.
function kitchenTile(k, { edit = false, preview = false, draft = null } = {}) {
  const size = kitchenSize(k, draft), on = isActive(k), gone = k.phase === 'unavailable'
  const status = edit ? 'Naam wijzigen' : kitchenStatus(k), label = [k.name, status, size === 'large' ? kitchenFace(k).line : ''].filter(Boolean).join(', ')
  const act = preview ? '' : (edit ? 'lampicon:' : 'kitchen:') + k.id
  const wrap = (cls, inner) => preview ? `<div class="${cls}" aria-hidden="true">${inner}</div>` : button(act, edit ? 'Naam wijzigen, ' + k.name : label, inner, cls, 'aria-haspopup="dialog"')
  if (size === 'large') {
    const f = kitchenFace(k), tone = edit ? 'on' : f.tone
    const top = f.big ? `<strong>${safe(f.big[0])}${f.big[1] ? `<small>${f.big[1]}</small>` : ''}</strong>` : `<span class="cicon">${KITCHEN_ICON[k.kind]}</span>`
    const bar = k.kind === 'dishwasher' && k.progress != null && kitchenRunning(k) && !edit ? `<span class="kEdge" style="width:${k.progress}%"></span>` : ''
    return `<div class="lightTile kitchen large" data-kind="${k.kind}" data-on="${on}" data-gone="${gone}">` +
      wrap('kOpen', `${top}<span class="kfoot"><b class="cname">${safe(k.name)}</b><span class="kstate" data-tone="${tone}">${safe(edit ? 'Naam wijzigen' : f.line)}</span></span>${bar}`) + '</div>'
  }
  return `<div class="lightTile kitchen" data-kind="${k.kind}" data-on="${on}" data-gone="${gone}">` +
    (preview ? `<span class="tileToggle" aria-hidden="true">${KITCHEN_ICON[k.kind]}</span>` : button(act, '', KITCHEN_ICON[k.kind], 'tileToggle', 'tabindex="-1" aria-hidden="true"')) +
    wrap('tileOpen', `<span><b>${safe(k.name)}</b><small>${safe(status)}</small></span>`) + '</div>'
}

// Detailvenster oven/magnetron. Instellen gebeurt lokaal; pas 'Ja, starten' stuurt een opdracht (na bevestiging).
function kcDraft(k) {
  if (ui.kc?.id === k.id) return ui.kc
  const pick = k.kind === 'microwave' ? (k.programs.find(p => p.value === '600 watt') || k.programs[0]) : k.kind === 'dishwasher' ? (k.programs.find(p => p.label === k.program) || k.programs.find(p => p.value === 'Eco 50') || k.programs[0]) : k.programs[0]
  const t = k.temp ? Math.min(k.temp.max, Math.max(k.temp.min, Math.round((k.setC ?? 180) / k.temp.step) * k.temp.step)) : null
  return (ui.kc = { id: k.id, program: pick?.value || '', tempC: t, min: 0, sec: 60, durMin: 25, confirm: null, pending: false })
}
const KC_IC = {
  salt: '<svg viewBox="0 0 24 24"><path d="M8 3h8l1 4H7zM7 7h10l1 13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z"/><path d="M10 12h.01M14 12h.01M12 15h.01M10 18h.01M14 18h.01"/></svg>',
  drop: '<svg viewBox="0 0 24 24"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/><path d="M9.5 15a2.5 2.5 0 0 0 2.5 2.5"/></svg>',
  door: '<svg viewBox="0 0 24 24"><path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18M15 12h.01"/></svg>',
  remote: '<svg viewBox="0 0 24 24"><path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0M12 19.5h.01"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  hand: '<svg viewBox="0 0 24 24"><path d="M9 11V5a1.5 1.5 0 0 1 3 0v5M12 10V4a1.5 1.5 0 0 1 3 0v6M15 10V6a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-3l-2.5-4.5a1.5 1.5 0 0 1 2.6-1.5L9 15"/></svg>'
}
// Detailvenster als een apparaat-app: kop met programma en status naast de illustratie, groot de tijd of temperatuur,
// voortgang, twee kerngetallen, knoppen als pillen en onderaan de status die het apparaat zelf meldt.
function kitchenControls(id) {
  const k = (S.ha.kitchen || []).find(x => x.id === id)
  if (!k) return `<div class="controls" role="dialog" aria-modal="true" aria-label="Keukenapparaat">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail"><h2>Dit apparaat is niet meer gekoppeld</h2></div></div>`
  const d = kcDraft(k), run = kitchenRunning(k), rem = kitchenRemaining(k), busy = d.pending || !!ui.busy, off = busy || !!d.confirm
  const art = k.kind === 'dishwasher' ? 'vaatwasser.svg' : k.kind === 'microwave' ? 'magnetron.svg' : run ? 'oven-aan.svg' : 'oven-uit.svg'
  const prog = k.programs.find(p => p.value === d.program)
  const pad = n => String(n).padStart(2, '0')
  const unit = (v, l) => `<div><strong>${v}</strong><small>${l}</small></div>`
  // Groot getal in delen: min/sec, uur/min of één waarde met een omschrijving.
  const clock = sec => { sec = Math.max(0, Math.ceil(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60
    if (k.kind !== 'microwave') { const mm = Math.ceil(sec / 60), hh = Math.floor(mm / 60); return hh ? unit(hh, 'Uur') + unit(pad(mm % 60), 'Minuten') : unit(mm, mm === 1 ? 'Minuut' : 'Minuten') }
    return h ? unit(h, 'Uur') + unit(pad(m), 'Minuten') : unit(pad(m), 'Minuten') + unit(pad(s), 'Seconden') }
  const stat = (v, l) => `<div class="kStat"><b>${safe(v)}</b><span>${safe(l)}</span></div>`
  const pill = (a, label, text, ic, extra = '', on = false) => button(a, label, (ic ? `<span class="kIc" aria-hidden="true">${ic}</span>` : '') + text, 'kPill' + (on ? ' go' : ''), extra)
  const IC = { pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>', stop: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>', play: '<svg viewBox="0 0 24 24"><path d="m7 5 12 7-12 7z"/></svg>' }
  const confirmBox = (text, go) => `<div class="kConfirm" role="alertdialog" aria-labelledby="kcq"><p id="kcq">${safe(text)}</p><div class="kPair">${button('kccancel', 'Niet starten', 'Annuleren', 'kPill', busy ? 'disabled' : '')}${button(go, 'Ja, starten', d.pending ? 'Wachten op het apparaat…' : 'Ja, starten', 'kPill go', busy ? 'disabled' : '')}</div></div>`

  // Kop: wat er draait en hoe het ervoor staat.
  const what = run ? (k.kind === 'microwave' ? 'Opwarmen' : k.program || kitchenStatus(k))
    : k.canStart ? (prog?.label || 'Kies een programma') : k.name
  const how = k.phase === 'pause' ? 'Gepauzeerd' : k.phase === 'heat' ? 'Voorverwarmen' : k.phase === 'ready' ? 'Op temperatuur' : k.kind === 'dishwasher' && run && k.stage ? k.stage
    : run ? 'Bezig' : k.canStart ? 'Klaar om te starten' : kitchenStatus(k)
  let h = `<div class="kHero"><div class="kHead"><div class="roomName">${safe(k.area || 'Keuken')} · ${safe(k.name)}</div><h2 id="kname">${safe(what)}</h2><p>${safe(how)}</p></div><img class="kArt" src="kitchen/${art}" alt="" width="150" height="150"></div>`

  // Groot getal en voortgang.
  let big = '', bar = null
  if (run) {
    if (k.kind === 'oven' && (k.phase === 'heat' || k.phase === 'ready' || !(rem > 0)) && Number.isFinite(k.currentC)) {
      big = unit(Math.round(k.currentC) + '°', 'Gemeten'); if (k.phase === 'heat' && k.setC) bar = Math.min(100, Math.round(k.currentC / k.setC * 100))
    } else if (rem > 0) big = clock(rem)
    if (k.kind === 'dishwasher' && k.progress != null) bar = k.progress
  } else if (k.canStart) {
    if (k.kind === 'microwave') big = clock(d.sec)
    else if (k.kind === 'oven') big = unit((d.tempC ?? '—') + '°', 'Temperatuur') + unit(d.min || '—', d.min ? 'Minuten' : 'Geen baktijd')
  }
  if (big) h += `<div class="kTime">${big}</div>`
  if (bar != null) h += `<div class="kProg" role="progressbar" aria-label="Voortgang" aria-valuenow="${bar}" aria-valuemin="0" aria-valuemax="100"><i style="width:${bar}%"></i></div>`

  // Twee kerngetallen.
  const stats = []
  if (run) {
    const until = rem > 0 ? hhmm(new Date(Date.now() + rem * 1000).toISOString()) : ''
    if (k.kind === 'oven') {
      if (Number.isFinite(k.setC)) stats.push(stat(Math.round(k.setC) + '°', 'Ingesteld'))
      stats.push(rem > 0 && k.phase === 'run' ? (Number.isFinite(k.currentC) ? stat(Math.round(k.currentC) + '°', 'Gemeten') : stat(until, 'Klaar om')) : stat('Nog niet', 'Baktijd'))
    }
    if (k.kind === 'microwave' && until) { if (k.powerW) stats.push(stat(k.powerW === 'max' ? 'Max' : k.powerW + ' W', 'Vermogen')); stats.push(stat(until, 'Klaar om')) }
    if (k.kind === 'dishwasher') { if (k.progress != null) stats.push(stat(k.progress + '%', 'Voortgang')); if (k.finishAt) stats.push(stat(hhmm(k.finishAt), 'Klaar om')) }
  }
  if (stats.length) h += `<div class="kStats">${stats.join('')}</div>`

  if (run) {
    const acts = [k.can.pause ? pill('kccmd:pause', 'Pauzeren', 'Pauzeren', IC.pause, busy ? 'disabled' : '') : '', k.can.resume ? pill('kccmd:resume', 'Hervatten', 'Hervatten', IC.play, busy ? 'disabled' : '', true) : '', k.can.stop ? pill('kccmd:stop', 'Stoppen', 'Stoppen', IC.stop, busy ? 'disabled' : '') : ''].filter(Boolean)
    if (acts.length) h += `<div class="kPair">${acts.join('')}</div>`
    if (k.can.setDuration && k.duration) {
      h += d.confirm === 'duration' ? confirmBox(`${k.name}: baktijd van ${d.durMin} min beginnen?`, 'kcdurgo')
        : `<div class="kSet"><div class="kLabel">Baktijd<output>${d.durMin} min</output></div><div class="kPills">${[-5, -1, 1, 5].map(n => pill('kcdur:' + n, (n > 0 ? n + ' minuten meer' : -n + ' minuten minder'), (n > 0 ? '+' : '−') + Math.abs(n) + ' min', '', busy ? 'disabled' : '')).join('')}</div>${pill('kcdurask', 'Baktijd beginnen', 'Baktijd beginnen', IC.play, busy ? 'disabled' : '', true)}</div>`
    }
  } else if (k.canStart) {
    const chips = k.programs.map(p => button('kcprog:' + p.value, p.label, safe(p.label), 'kChip' + (p.value === d.program ? ' on' : ''), (off ? 'disabled ' : '') + 'aria-pressed="' + (p.value === d.program) + '"')).join('')
    h += k.kind === 'dishwasher'
      ? `<div class="kSet"><label class="kLabel" for="kcsel">Programma</label><div class="kSelect"><select id="kcsel" data-field="kcprog" ${off ? 'disabled' : ''}>${k.programs.map(p => `<option value="${safe(p.value)}"${p.value === d.program ? ' selected' : ''}>${safe(p.label)}</option>`).join('')}</select><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></div></div>`
      : `<div class="kSet"><div class="kLabel">${k.kind === 'oven' ? 'Stand' : 'Vermogen'}</div><div class="kChips">${chips}</div></div>`
    if (k.kind === 'oven' && k.temp) h += `<div class="kSet"><label class="kLabel" for="kct">Temperatuur<output id="kcto">${d.tempC} °C</output></label><input id="kct" class="pill ktemp" type="range" min="${k.temp.min}" max="${k.temp.max}" step="${k.temp.step}" value="${d.tempC}" style="--p:${((d.tempC - k.temp.min) / (k.temp.max - k.temp.min) * 100).toFixed(1)}%" data-field="kctemp" ${off ? 'disabled' : ''}></div>
 <div class="kSet"><div class="kLabel">Baktijd<output>${d.min ? d.min + ' min' : 'Geen'}</output></div><div class="kPills">${[-5, -1, 1, 5].map(n => pill('kcmin:' + n, (n > 0 ? n + ' minuten meer' : -n + ' minuten minder'), (n > 0 ? '+' : '−') + Math.abs(n) + ' min', '', off || (n < 0 && !d.min) ? 'disabled' : '')).join('')}</div><small class="kHint">${d.min ? 'De oven warmt op en houdt daarna ' + d.min + ' min aan.' : 'Alleen voorverwarmen; de baktijd begin je straks hier.'}</small></div>`
    if (k.kind === 'microwave') h += `<div class="kSet"><div class="kLabel">Tijd</div><div class="kPills">${[[-30, '−30 s'], [30, '+30 s'], [60, '+1 min'], [120, '+2 min']].map(([n, t]) => pill('kcsec:' + n, n > 0 ? t.slice(1) + ' meer' : '30 seconden minder', t, '', off || (n < 0 && d.sec <= 30) ? 'disabled' : '')).join('')}</div></div>`
    const sum = k.kind === 'dishwasher' ? `${k.name} · ${prog?.label || '—'}` : k.kind === 'oven' ? `${k.name} · ${prog?.label || '—'} · ${d.tempC} °C · ${d.min ? d.min + ' min baktijd' : 'alleen voorverwarmen'}` : `${k.name} · ${prog?.label || '—'} · ${mmss(d.sec)}`
    const go = k.kind === 'dishwasher' ? 'Vaatwasser starten' : k.kind === 'oven' ? (d.min ? 'Oven starten' : 'Voorverwarmen') : 'Magnetron starten'
    h += d.confirm === 'start' ? confirmBox(sum + '. Op afstand starten?', 'kcgo') : button('kcask', go, `<span class="kIc" aria-hidden="true">${IC.play}</span>` + go, 'kPill go wide', busy || !prog ? 'disabled' : '')
  } else {
    // Alleen-lezen: waarom er nu niet gestart kan worden, en welke gegevens nog ontbreken.
    h += `<div class="kSet kInfo">${k.blockers.length ? '<b>Starten kan nu niet</b><ul>' + k.blockers.map(b => `<li>${safe(b)}</li>`).join('') + '</ul>' : ''}${k.missing.length ? '<b>Ontbreekt in Home Assistant</b><ul>' + k.missing.map(b => `<li>${safe(b)}</li>`).join('') + '</ul>' : ''}</div>`
  }

  // Status onderaan, alleen-lezen: wat het apparaat zelf meldt.
  // Status als tegels: icoon, naam en waarde; de kleur zegt of het in orde is (ok), aandacht vraagt (warn) of uit staat (off).
  const f = k.flags || {}, sp = k.supplies || {}, tiles = []
  const tile = (ic, label, val, state) => tiles.push(`<div class="kTile" data-s="${state}"><span class="kTi" aria-hidden="true">${KC_IC[ic]}</span><span class="kTt"><b>${safe(label)}</b><small>${safe(val)}</small></span></div>`)
  const supply = { ok: ['In orde', 'ok'], low: ['Bijna op', 'warn'], empty: ['Bijvullen', 'bad'] }
  if (sp.salt) tile('salt', 'Zout', ...supply[sp.salt])
  if (sp.rinseAid) tile('drop', 'Glansmiddel', ...supply[sp.rinseAid])
  if (f.door != null) tile('door', 'Deur', f.door ? 'Open' : 'Dicht', f.door ? 'warn' : 'ok')
  if (f.remoteStart != null) tile('remote', 'Op afstand', f.remoteStart ? 'Toegestaan' : 'Uit', f.remoteStart ? 'ok' : 'off')
  if (f.childLock != null) tile('lock', 'Kinderslot', f.childLock ? 'Aan' : 'Uit', f.childLock ? 'warn' : 'off')
  if (f.localControl) tile('hand', 'Bediening', 'Op het apparaat', 'warn')
  if (tiles.length) h += `<section class="kStatus" aria-label="Status van het apparaat"><div class="kSec"><span>Status</span></div><div class="kTiles">${tiles.join('')}</div></section>`
  return `<div class="controls kitchenCtl" role="dialog" aria-modal="true" aria-labelledby="kname" data-kind="${k.kind}" data-on="${run}">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail">${h}</div></div>`
}
// Kaartgrootte (vanuit Wijzig): concept, voorbeeld, Annuleer verwerpt, Klaar slaat alleen de verschillen op.
function cardSizeSheet() {
  const c = ui.cs
  if (!c) return ''
  const list = sizeDevices().filter(k => !c.only || k.id === c.only)
  const rows = list.map(k => `<div class="csRow"><b>${safe(k.name)}</b><div class="seg csSeg" role="group" aria-label="Formaat ${safe(k.name)}">${[['small', 'Klein'], ['large', 'Groot']].map(([v, l]) => button('csset:' + k.id + ':' + v, l + ', ' + k.name, l, '', (c.saving ? 'disabled ' : '') + 'aria-pressed="' + (c.draft[k.id] === v) + '"')).join('')}</div></div>`).join('')
  return `<header class="csHead">${button('cscancel', 'Annuleren', 'Annuleer', 'link', c.saving ? 'disabled' : '')}<h3>${c.only && list[0] ? safe(list[0].name) : 'Kaartgrootte'}</h3>${button('cssave', 'Klaar', c.saving ? 'Opslaan…' : 'Klaar', 'csDone', c.saving ? 'disabled' : '')}</header>
<p class="muted favHint">${c.only ? 'Kies het formaat van de kaart.' : 'Kies per apparaat een formaat.'}</p>${c.error ? `<p class="warn" role="alert">${safe(c.error)} Je keuze is bewaard; probeer het opnieuw.</p>` : ''}<div class="csList">${rows}</div>
<h4>Voorbeeld</h4><div class="lightGrid csPreview" aria-hidden="true">${list.slice().sort((x, y) => (c.draft[y.id] === 'large') - (c.draft[x.id] === 'large')).map(k => isCamera(k) ? camTile(k, { preview: true, draft: c.draft }) : kitchenTile(k, { preview: true, draft: c.draft })).join('')}</div>`
}

function climTile(c, room, edit) {
  const gone = climGone(c), tone = climTone(c), set = climTargetText(c)
  // Compact: naam, kamertemperatuur groot, één regel met activiteit en (alleen als hij aan staat) het doel.
  const line = climStatus(c) + (!gone && c.state !== 'off' && set ? ' · ' + set : '')
  const label = (edit ? 'Naam wijzigen, ' : '') + [room, c.name, 'nu ' + climSay(c.current, c), climStatus(c), !gone && c.state !== 'off' && set ? 'ingesteld op ' + set.replace(' – ', ' tot ').replace(/°/g, ' graden') : ''].filter(Boolean).join(', ')
  return `<div class="lightTile climate" data-tone="${tone}" data-on="${climOn(c)}" data-gone="${gone}" data-lamp="${safe(c.id)}">` +
    button(edit ? 'lampicon:' + c.id : 'climate:' + c.id, label, `<strong>${safe(climT(c.current, c))}</strong><span class="cfoot"><b class="cname">${safe(c.name)}</b><span class="cstate">${safe(edit ? 'Naam wijzigen' : line)}</span></span>`, 'climOpen', 'aria-haspopup="dialog"' + (gone && !edit ? ' disabled' : '')) + '</div>'
}
const climSnap = (v, c) => Math.min(c.max, Math.max(c.min, +(Math.round((v - c.min) / c.step) * c.step + c.min).toFixed(4)))
// Waarde die nu getoond wordt: lokaal (slepen/± nog niet bevestigd) of uit Home Assistant.
function climVal(c, which) {
  const d = ui.climDrag
  if (d && d.id === c.id && d.v[which] != null) return d.v[which]
  return which === 't' ? c.target : which === 'low' ? c.low : c.high
}
function climBar(c, which, disabled) {
  const v = climVal(c, which), lvl = v == null ? 0 : (v - c.min) / (c.max - c.min) * 100
  const name = which === 't' ? 'Ingestelde temperatuur' : which === 'low' ? 'Ondergrens' : 'Bovengrens'
  return `<div class="cbar" role="slider" tabindex="${disabled ? -1 : 0}" aria-orientation="vertical" aria-label="${name}, ${safe(c.name)}" aria-valuemin="${c.min}" aria-valuemax="${c.max}" aria-valuenow="${v ?? ''}" aria-valuetext="${safe(climSay(v, c))}" ${disabled ? 'aria-disabled="true"' : ''} data-clim="${safe(c.id)}" data-which="${which}" style="--level:${lvl.toFixed(2)}%"><span class="fill"></span><span class="handle"></span>${which === 't' ? `<span class="bicon">${climIcon(c)}</span>` : ''}</div>`
}
function climStepper(c, which, disabled) {
  const v = climVal(c, which), name = which === 't' ? 'Ingesteld' : which === 'low' ? 'Vanaf' : 'Tot'
  const atMin = v == null || v <= c.min + 1e-9 || (which === 'high' && climVal(c, 'low') != null && v - c.step <= climVal(c, 'low') + 1e-9)
  const atMax = v == null || v >= c.max - 1e-9 || (which === 'low' && climVal(c, 'high') != null && v + c.step >= climVal(c, 'high') - 1e-9)
  return `<div class="cstep">${button('climstep:' + c.id + ':' + which + ':-1', 'Lager, ' + name.toLowerCase(), '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 12h12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>', 'cpm', disabled || atMin ? 'disabled' : '')}<div><output data-cval="${which}">${safe(climT(v, c))}</output><small>${name}</small></div>${button('climstep:' + c.id + ':' + which + ':1', 'Hoger, ' + name.toLowerCase(), '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 12h12M12 6v12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>', 'cpm', disabled || atMax ? 'disabled' : '')}</div>`
}
function climateControls(id) {
  const c = (S.ha.climates || []).find(x => x.id === id)
  if (!c) return `<div class="controls climate" role="dialog" aria-modal="true" aria-label="Klimaat">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail"><h2>Dit apparaat bestaat niet meer</h2></div></div>`
  // Bevestiging uit de entiteit: lokale waarde loslaten zodra Home Assistant hem meldt.
  const d = ui.climDrag
  if (d && d.id === id && d.sent && !ui.climTimer && Object.entries(d.v).every(([w, v]) => Math.abs((w === 't' ? c.target : w === 'low' ? c.low : c.high) - v) < 1e-6)) ui.climDrag = null
  const gone = climGone(c), off = c.state === 'off', tone = climTone(c), lock = gone || off
  const room = c.areaId === '_none' ? '' : c.area || ''
  let ctl = ''
  if (c.can.range) ctl = `<div class="cbars two">${climBar(c, 'low', lock)}${climBar(c, 'high', lock)}</div><div class="csteps">${climStepper(c, 'low', lock)}${climStepper(c, 'high', lock)}</div>`
  else if (c.can.target && c.target != null) ctl = `<div class="cbars">${climBar(c, 't', lock)}</div>${climStepper(c, 't', lock)}`
  else ctl = `<div class="cart" aria-hidden="true">${climIcon(c)}</div>`
  const modes = c.modes.length > 3 ? `<label class="sourcePick cmodePick"><span>Stand</span><select data-climmode="${safe(c.id)}" aria-label="Stand van ${safe(c.name)}" ${gone ? 'disabled' : ''}>${c.modes.includes(c.state) ? '' : '<option value="" selected disabled>Kies…</option>'}${c.modes.map(m => `<option value="${m}" ${c.state === m ? 'selected' : ''}>${CLIM_MODE[m]}</option>`).join('')}</select><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></i></label>`
    : c.modes.length ? `<div class="cmodes" role="group" aria-label="Stand">${c.modes.map(m => button('climmode:' + c.id + ':' + m, CLIM_MODE[m], CLIM_MODE[m], 'cmode', 'aria-pressed="' + (c.state === m) + '"' + (gone ? ' disabled' : ''))).join('')}</div>` : ''
  return `<div class="controls climate" role="dialog" aria-modal="true" aria-labelledby="fixture" data-tone="${tone}">${button('close', 'Sluiten', '', 'dismiss grab')}
 <div class="detail">${room ? `<div class="roomName">${safe(room)}</div>` : ''}<h2 id="fixture">${safe(c.name)}</h2><p class="cnow">Nu in de kamer · ${safe(climT(c.current, c))}</p><span class="cstate" role="status">${safe(climStatus(c))}</span>${ctl}${modes}</div></div>`
}
function climSend(c, d) {
  clearTimeout(ui.climTimer); ui.climTimer = null
  if (!c || climGone(c) || c.state === 'off') { ui.climDrag = null; return requestRender() }
  const body = c.can.range ? { entity_id: c.id, action: 'range', low: d.v.low ?? c.low, high: d.v.high ?? c.high } : { entity_id: c.id, action: 'temp', temperature: d.v.t }
  d.sent = true
  const sent = d
  setTimeout(() => { if (ui.climDrag === sent) { ui.climDrag = null; requestRender() } }, 8000)
  call('POST', '/api/climate', body).catch(e => {
    // Fout: terug naar de laatst bevestigde waarde, met melding.
    if (ui.climDrag === sent) ui.climDrag = null
    toast(e.message, 'error')
  })
}
// Begrenzen: ondergrens altijd minstens één stap onder de bovengrens.
function climClamp(c, which, v) {
  v = climSnap(v, c)
  if (which === 'low') { const h = climVal(c, 'high'); if (h != null) v = Math.min(v, climSnap(h - c.step, c)) }
  if (which === 'high') { const l = climVal(c, 'low'); if (l != null) v = Math.max(v, climSnap(l + c.step, c)) }
  return v
}
function climPaint(c, which, v) {
  const el = main.querySelector(`.cbar[data-which="${which}"]`), out = main.querySelector(`output[data-cval="${which}"]`)
  if (el) { el.style.setProperty('--level', ((v - c.min) / (c.max - c.min) * 100).toFixed(2) + '%'); el.setAttribute('aria-valuenow', v); el.setAttribute('aria-valuetext', climSay(v, c)) }
  if (out) out.textContent = climT(v, c)
}
function climLocal(c, which, v) {
  if (!ui.climDrag || ui.climDrag.id !== c.id || ui.climDrag.sent) ui.climDrag = { id: c.id, v: {} }
  ui.climDrag.v[which] = v
  climPaint(c, which, v)
}
let climPointer = null
const climFromY = (el, e, c) => { const r = el.getBoundingClientRect(); return c.min + Math.max(0, Math.min(1, (r.bottom - e.clientY) / r.height)) * (c.max - c.min) }
main.addEventListener('pointerdown', e => {
  const el = e.target.closest('.cbar[data-clim]')
  if (!el || el.getAttribute('aria-disabled') === 'true' || !e.isPrimary || e.button !== 0 || climPointer) return
  const c = (S.ha.climates || []).find(x => x.id === el.dataset.clim)
  if (!c) return
  clearTimeout(ui.climTimer); ui.climTimer = null
  climPointer = { id: e.pointerId, which: el.dataset.which, start: { ...(ui.climDrag?.id === c.id && !ui.climDrag.sent ? ui.climDrag.v : {}) } }
  el.setPointerCapture(e.pointerId); ui.dragging = true
  climLocal(c, el.dataset.which, climClamp(c, el.dataset.which, climFromY(el, e, c)))
})
main.addEventListener('pointermove', e => {
  if (!climPointer || climPointer.id !== e.pointerId) return
  const el = main.querySelector(`.cbar[data-which="${climPointer.which}"]`), c = (S.ha.climates || []).find(x => x.id === el?.dataset.clim)
  if (el && c) climLocal(c, climPointer.which, climClamp(c, climPointer.which, climFromY(el, e, c)))
})
function climEnd(e) {
  if (!climPointer || climPointer.id !== e.pointerId) return
  const p = climPointer; climPointer = null; ui.dragging = false
  const c = (S.ha.climates || []).find(x => x.id === ui.climDrag?.id)
  if (e.type === 'pointerup' && c && ui.climDrag) { haptic(); climSend(c, ui.climDrag) }
  else if (ui.climDrag) { ui.climDrag.v = p.start; if (!Object.keys(p.start).length) ui.climDrag = null }
  render.html = null; render()
}
main.addEventListener('pointerup', climEnd)
main.addEventListener('pointercancel', climEnd)
main.addEventListener('lostpointercapture', climEnd, true)
// ± en toetsen: lokaal bijwerken, na 350 ms rust één opdracht.
function climNudge(c, which, v) {
  climLocal(c, which, climClamp(c, which, v))
  clearTimeout(ui.climTimer)
  ui.climTimer = setTimeout(() => { ui.climTimer = null; if (ui.climDrag) climSend(c, ui.climDrag); render.html = null; render() }, 350)
}
main.addEventListener('keydown', e => {
  const el = e.target.closest?.('.cbar[data-clim]')
  if (!el || el.getAttribute('aria-disabled') === 'true' || climPointer) return
  const c = (S.ha.climates || []).find(x => x.id === el.dataset.clim), w = el.dataset.which
  if (!c) return
  const cur = climVal(c, w) ?? c.min, big = Math.max(c.step, 1)
  const to = { ArrowUp: cur + c.step, ArrowRight: cur + c.step, ArrowDown: cur - c.step, ArrowLeft: cur - c.step, PageUp: cur + big, PageDown: cur - big, Home: c.min, End: c.max }
  if (!Object.hasOwn(to, e.key)) return
  e.preventDefault()
  climNudge(c, w, to[e.key])
})
