'use strict'
// Sage Home – Kamerafbeeldingen en isometrische kamers. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Kamerafbeeldingen (assets/rooms, licht en donker) ----------
const ROOM_ART = ['hal', 'keuken', 'slaapkamer', 'tuin', 'werkkamer', 'woonkamer']
const ROOM_SKY = { light: '#e5e2e0', dark: '#34234f' }
const slug = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
function roomArt(areaId, areaName) {
  for (const k of [slug(areaName), slug(areaId)]) if (ROOM_ART.includes(k)) return k
  const n = slug(areaName) + ' ' + slug(areaId)
  const hints = [['keuken', /keuken|kitchen/], ['woonkamer', /woon|living|lounge|zit/], ['hal', /hal|gang|hall|entree|overloop/], ['tuin', /tuin|garden|buiten|terras|patio|balkon/], ['werkkamer', /werk|kantoor|office|studeer/], ['slaapkamer', /slaap|bed|kinder/]]
  return hints.find(([, re]) => re.test(n))?.[0] || 'woonkamer'
}
const roomSrc = (key, hero) => 'assets/rooms/' + key + '-' + (document.body.classList.contains('dark') ? 'dark' : 'light') + (hero ? '-ios' : '') + '.webp'
const roomSky = () => ROOM_SKY[document.body.classList.contains('dark') ? 'dark' : 'light']

// Mengt een kleur met de paginakleur, voor de kop van de lamppagina.
function mixHex(rgb, t) {
  const paper = document.body.classList.contains('dark') ? [28, 20, 38] : [243, 245, 237]
  return '#' + rgb.map((v, i) => Math.round(v * t + paper[i] * (1 - t)).toString(16).padStart(2, '0')).join('')
}
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
// Kleurlampen die aan staan: het rondje om het icoon krijgt de kleur van de lamp. Witte stand of geen kleur: geel zoals altijd.
// Lichte kleuren krijgen een donker icoon zodat het leesbaar blijft.
function lampTint(l) {
  if (l.state !== 'on' || !l.color || !Array.isArray(l.rgb) || l.rgb.length < 3) return ''
  const [r, g, b] = l.rgb.map(v => Math.max(0, Math.min(255, Math.round(Number(v) || 0))))
  if (l.mode === 'color_temp' || l.mode === 'white' || (!l.mode && l.kelvin)) return '' // in de witte stand
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return ` data-tint style="--lampC:rgb(${r},${g},${b});--lampInk:${lum > 0.62 ? '#3b2a12' : '#fff'}"`
}
const lampGlow = l => l.state !== 'on' ? null : l.rgb ? l.rgb : l.kelvin ? hexRgb(kelvinColor(l.kelvin)) : [255, 211, 77]

// ---------- Isometrische kamers (assets/scenes/<kamer>) ----------
// Eén configuratie per kamer: vierkante lagen van gelijke grootte, per lamp een lichtlaag en een tikpunt.
// De lamp bij een zone wordt in Home Assistant gezocht op naam (match), eerst in deze kamer, anders in het hele huis.
const SCENES = {
  keuken: {
    size: 1254,
    zones: [
      { id: 'eiland', name: 'Kookeiland', x: 797, y: 805, match: /kookeiland|eiland/ },
      { id: 'koffie', name: 'Koffiehoek', x: 1073, y: 495, match: /koffie/ },
      { id: 'tafel', name: 'Eettafel', x: 410, y: 517, match: /eettafel|tafel/ },
      { id: 'pui', name: 'Pui', x: 205, y: 380, match: /\bpui\b/ }
    ]
  }
}
const sceneKey = areaId => {
  const l = S.ha.lights.find(x => x.areaId === areaId)
  const k = roomArt(areaId, l?.area)
  return SCENES[k] && (slug(l?.area) + ' ' + slug(areaId)).includes(k) ? k : null
}
function sceneLamps(key, areaId) {
  const used = new Set()
  const find = (z, list) => list.find(l => !used.has(l.id) && z.match.test((l.haName || l.name).toLowerCase()))
  return SCENES[key].zones.map(z => {
    const l = find(z, S.ha.lights.filter(l => l.areaId === areaId)) || find(z, S.ha.lights)
    if (l) used.add(l.id)
    return { ...z, name: l?.name || z.name, lamp: l || null }
  })
}
const sceneOn = z => z.lamp?.state === 'on'
const sceneLevel = (z, day) => sceneOn(z) ? (z.lamp.dim && z.lamp.brightness != null ? z.lamp.brightness : 100) / 100 * (day ? 0.68 : 1) : 0
const sceneDay = () => ui.sceneDay ?? !document.body.classList.contains('dark')
function sceneArt(key, zones, pins) {
  const sc = SCENES[key], day = sceneDay(), base = 'assets/scenes/' + key + '/'
  let h = `<div class="iso" data-scene="${key}"><img alt="" src="${base}${day ? 'dag' : 'nacht'}.webp" width="${sc.size}" height="${sc.size}">`
  h += zones.map(z => `<img alt="" class="sceneLight" data-zone="${z.id}" src="${base}${z.id}.webp" width="${sc.size}" height="${sc.size}" style="opacity:${sceneLevel(z, day).toFixed(3)}">`).join('')
  if (pins) h += zones.map(z => {
    const l = z.lamp, gone = !l || l.state === 'unavailable' || !S.ha.connected
    const label = !l ? z.name + ': niet gevonden in Home Assistant' : gone ? z.name + ': niet beschikbaar' : z.name + (sceneOn(z) ? ' uitzetten' : ' aanzetten')
    return button(l ? 'toggle:' + l.id : 'noop', label, icon('bulb'), 'scenePin' + (sceneOn(z) ? ' on' : '') + (gone ? ' gone' : ''), `style="left:${(z.x / sc.size * 100).toFixed(2)}%;top:${(z.y / sc.size * 100).toFixed(2)}%" aria-pressed="${sceneOn(z)}"` + (gone ? ' disabled' : ''))
  }).join('')
  return h + '</div>'
}

function roomPage() {
  const key = sceneKey(ui.room)
  if (!key) return frame('', topbar('Kamer'), '<div class="box">Voor deze kamer is geen tekening.</div>', 'lights')
  const zones = sceneLamps(key, ui.room)
  const area = S.ha.lights.find(l => l.areaId === ui.room)?.area || 'Kamer'
  const found = zones.filter(z => z.lamp), live = found.filter(z => z.lamp.state !== 'unavailable')
  const on = zones.filter(sceneOn).length
  const down = !S.ha.connected || !live.length
  const day = sceneDay()
  const sub = !S.ha.connected ? 'Niet verbonden' : on ? on + ' van ' + zones.length + ' aan' : 'Alles uit'
  const hero = `<div class="lightHero sceneHero ${day ? 'day' : 'night'}">${sceneArt(key, zones, true)}
 <div class="sceneSky" role="group" aria-label="Weergave">${button('sceneday:1', 'Dag', icon('sun'), '', 'aria-pressed="' + day + '"')}${button('sceneday:0', 'Avond', icon('moon'), '', 'aria-pressed="' + !day + '"')}</div></div>`
  let html = `<div class="lampTitle"><div><h2>${safe(area)}</h2><p>${safe(sub)}</p></div>${button('scene:' + (on ? 'off' : 'on'), on ? 'Alle lampen in ' + area + ' uit' : 'Alle lampen in ' + area + ' aan', icon('power'), 'power' + (on ? ' on' : ''), (down ? 'disabled ' : '') + 'aria-pressed="' + !!on + '"')}</div><div class="sceneRows">`
  html += zones.map(z => {
    const l = z.lamp, gone = !l || l.state === 'unavailable' || !S.ha.connected, lit = sceneOn(z)
    const bright = l?.brightness ?? 100
    const state = !l ? 'Niet gevonden' : l.state === 'unavailable' ? 'Niet beschikbaar' : !S.ha.connected ? 'Offline' : lit ? (l.dim ? bright + '%' : 'Aan') : 'Uit'
    return `<div class="box sceneRow ${lit ? 'on' : ''} ${gone ? 'gone' : ''}">
 ${button(l ? 'toggle:' + l.id : 'noop', z.name + (lit ? ' uitzetten' : ' aanzetten'), icon('bulb'), 'tileIcon', (gone ? 'disabled ' : '') + 'aria-pressed="' + lit + '"')}
 ${l ? button('light:' + l.id, 'Instellingen ' + z.name, '<b>' + safe(z.name) + '</b><output>' + safe(state) + '</output>', 'tileText') : '<div class="tileText"><b>' + safe(z.name) + '</b><output>' + state + '</output></div>'}
 ${l && l.dim ? `<input class="pill" type="range" min="1" max="100" step="1" value="${lit ? bright : 1}" style="--p:${lit ? bright : 0}%" data-range="brightness" data-entity="${safe(l.id)}" data-zone="${z.id}" aria-label="Helderheid ${safe(z.name)}" ${gone ? 'disabled' : ''}>` : ''}</div>`
  }).join('') + '</div>'
  const missing = zones.filter(z => !z.lamp).map(z => z.name)
  if (missing.length) html += `<p class="notice center">Niet gevonden in Home Assistant: ${safe(missing.join(', '))}. Geef de lamp een naam met dit woord erin.</p>`
  return `<div class="phone lightfull roomfull ${day ? '' : 'night'} hasnav"><div ${ui.modal ? 'inert' : ''}><div class="scroll pagescroll">${hero}<div class="dock lightDock">${banner()}${html}</div></div><div class="floatHead">${topbar('Kamer')}</div>${nav('lights')}</div>${overlay()}</div>`
}

function lightPage() {
  const l = S.ha.lights.find(x => x.id === ui.light)
  if (!l) return frame('', topbar('Lamp'), '<div class="box">Deze lamp bestaat niet meer.</div>', 'lights')
  const on = l.state === 'on', down = l.state === 'unavailable' || !S.ha.connected
  const glow = lampGlow(l)
  const bright = l.brightness ?? (on ? 100 : 0)
  const sky = roomSky()
  const hero = `<div class="lightHero roomHero ${on ? 'on' : ''}" style="--room-sky:${sky};--bar:${sky}${glow ? ';--lampGlow:rgb(' + glow.join(',') + ')' : ''}"><img alt="" src="${roomSrc(roomArt(l.areaId, l.area), true)}" width="1240" height="930"></div>`
  let html = `<div class="lampTitle"><div><h2>${safe(l.name)}</h2><p>${safe(l.area || 'Zonder ruimte')} · ${safe(lampStatus(l))}</p></div>${button('toggle:' + l.id, on ? 'Uitzetten' : 'Aanzetten', icon('power'), 'power' + (on ? ' on' : ''), (down ? 'disabled ' : '') + 'aria-pressed="' + on + '"')}</div>`
  if (l.dim) html += `<div class="box ctl"><label class="ctlHead" for="r-b">${icon('sun')}Helderheid<output>${on ? bright + '%' : 'Uit'}</output></label>
 <input id="r-b" class="pill" type="range" min="1" max="100" step="1" value="${on ? bright : 1}" style="--p:${on ? bright : 0}%" data-range="brightness" ${down ? 'disabled' : ''}></div>`
  if (l.temp) {
    const k = l.kelvin ?? Math.round((l.minK + l.maxK) / 2)
    html += `<div class="box ctl"><label class="ctlHead" for="r-k">${icon('thermo')}Kleurtemperatuur<output>${l.kelvin ? l.kelvin + ' K' : '—'}</output></label>
 <input id="r-k" class="pill kelvin" type="range" min="${l.minK}" max="${l.maxK}" step="50" value="${k}" data-range="kelvin" ${down ? 'disabled' : ''}>
 <div class="ctlEnds"><span>Warm</span><span>Koel</span></div></div>`
  }
  if (l.color) {
    const colors = [[255, 147, 41], [255, 197, 143], [255, 255, 255], [255, 82, 82], [255, 105, 180], [126, 211, 33], [74, 144, 226], [189, 16, 224]]
    html += `<div class="box ctl"><div class="ctlHead">${icon('drop')}Kleur</div><div class="swatches">` + colors.map(c => `<button data-action="rgb:${c.join(',')}" aria-label="Kleur ${c.join(', ')}" style="background:rgb(${c.join(',')})" aria-pressed="${!!l.rgb && l.rgb.join() === c.join()}" ${down ? 'disabled' : ''}></button>`).join('') + '</div></div>'
  }
  if (!l.dim && !l.temp && !l.color) html += '<div class="box"><p class="center">Deze lamp kan alleen aan en uit.</p></div>'
  html += `<h4>Weergave</h4><div class="box ctl">
 <div class="row">Tonen in Sage Home <button role="switch" class="switch" aria-label="Tonen in Sage Home" aria-checked="${!l.lampHidden}" data-action="hide:${l.id}"></button></div>
 <div class="row"><small class="left">Entiteit</small><small>${safe(l.id)}</small></div></div>`
  return `<div class="phone lightfull hasnav"><div ${ui.modal ? 'inert' : ''}><div class="scroll pagescroll">${hero}<div class="dock lightDock">${banner()}${html}</div></div><div class="floatHead">${topbar('Lamp')}</div>${nav('lights')}</div>${overlay()}</div>`
}

function robotPage() {
  const r = S.robot
  if (!r.configured) return frame('', topbar('Stofzuiger', false), title('Stofzuiger') + '<div class="box">Stel VALETUDO_URL in op de server om je robot te koppelen.</div>', 'robot')
  const v = r.status?.value
  const s = r.session
  const busy = !!ui.busy || !r.connected
  const label = !r.connected ? 'Offline' : (statusLabels[v] || v || 'Onbekend') + (s ? ' · ' + summary(s.rooms) : '')
  let actions
  if (v === 'cleaning' || v === 'moving') actions = button('cmd:pause', 'Pauzeren', icon('pause') + 'Pauzeren', 'run', busy ? 'disabled' : '') + button('cmd:stop', 'Stoppen', icon('stop'), 'round', busy ? 'disabled' : '') + button('cmd:home', 'Naar station', icon('home'), 'round', busy ? 'disabled' : '')
  else if (v === 'paused') actions = button('cmd:start', 'Hervatten', icon('play') + 'Hervatten', 'run', busy ? 'disabled' : '') + button('cmd:stop', 'Stoppen', icon('stop'), 'round', busy ? 'disabled' : '') + button('cmd:home', 'Naar station', icon('home'), 'round', busy ? 'disabled' : '')
  else if (v === 'returning') actions = button('go:map', 'Kamers kiezen', icon('map') + 'Kamers kiezen', 'run', 'disabled') + button('cmd:stop', 'Stoppen', icon('stop'), 'round', busy ? 'disabled' : '')
  else actions = button('go:map', 'Kamers kiezen', icon('map') + 'Kamers kiezen', 'run', !r.connected ? 'disabled' : '') + button('whole', 'Hele woning nu starten', icon('play'), 'round', busy ? 'disabled' : '') + (v !== 'docked' ? button('cmd:home', 'Naar station', icon('home'), 'round', busy ? 'disabled' : '') : '')
  const secs = s ? s.seconds + (s.live ? Math.max(0, (now() - S.now) / 1000) : 0) : 0
  const hero = `<div class="machinePanel robotHero"><div class="headSpace"></div><h2>${safe(r.model || 'Robot')}</h2><p>${safe(label)}</p>
 ${v === 'error' ? '<p class="warn">' + safe(r.status.error) + '</p>' : ''}
 ${s || ['returning', 'moving'].includes(v) ? `<div class="liveMap">${mapSvg(s?.rooms || [], { live: true })}</div>` : `<div class="wheel">${art('overhead')}</div>`}<div class="actions">${actions}</div></div>`
  let html = `${values([['Accu', r.battery != null ? r.battery + '%' : '—'], ['Tijd', s ? '<span class="duration" data-base="' + s.seconds + '" data-at="' + S.now + '" data-live="' + !!s.live + '">' + duration(secs) + '</span>' : '—'], ['Oppervlak', s && s.m2 != null ? s.m2 + ' m²' : '—']])}
 <div class="pair">${button('modal:fan', 'Zuigkracht', icon('fan') + 'Zuigkracht<small>' + presetLabel('fan', r.fan) + '</small>', 'short', r.presets.fan.length && r.connected ? '' : 'disabled')}${r.presets.water.length ? button('modal:water', 'Water', icon('drop') + 'Water<small>' + presetLabel('water', r.water) + '</small>', 'short', r.connected ? '' : 'disabled') : ''}</div>
 <div class="tiles">${button('go:map', 'Kaart', icon('map') + '<div>Kaart<small>' + summary(selected()) + '</small></div>', 'chip')}${button('go:timers', 'Timers', icon('clock') + '<div>Timers<small>' + S.timers.filter(t => t.enabled).length + ' actief</small></div>', 'chip')}${button('go:stats', 'Historie', icon('chart') + '<div>Historie<small>' + S.runs.length + ' rondes</small></div>', 'chip')}${button('go:care', 'Onderhoud', icon('wrench') + '<div>Onderhoud<small>Onderdelen</small></div>', 'chip')}</div>`
  if (r.pending && !s) html += '<p class="notice center">Opdracht verstuurd · wachten op de robot…</p>'
  return `<div class="phone robotfull hasnav"><div ${ui.modal ? 'inert' : ''}><div class="scroll pagescroll">${hero}<div class="dock robotDock">${banner()}${html}</div></div><div class="floatHead">${topbar('Stofzuiger', false)}</div>${nav('robot')}</div>${overlay()}</div>`
}

function mapPage() {
  const r = S.robot
  const sel = selected()
  const busyRobot = !!r.session || r.pending || ['cleaning', 'paused', 'returning', 'moving'].includes(r.status?.value)
  const fan = ui.run.fan ?? r.fan ?? '', water = ui.run.water ?? r.water ?? ''
  const times = ui.run.iterations ?? 1
  let reason = ''
  if (!r.connected) reason = 'Robot niet verbonden'
  else if (!r.canRooms) reason = 'Deze robot ondersteunt geen kamerreiniging'
  else if (!segments().length) reason = 'Geen kamers op de kaart · verdeel de kaart eerst in Valetudo'
  else if (busyRobot) reason = 'De robot is bezig · stop eerst de huidige ronde'
  else if (!sel.length) reason = 'Tik op een kamer op de kaart of hieronder'
  const area = id => ui.map?.segments.find(x => x.id === id)?.area
  const total = sel.reduce((a, id) => a + (area(id) || 0), 0)
  // Kamers als kaartjes met dezelfde kleur als op de kaart.
  let html = `<div class="mapTitle"><h2>Kies kamers</h2>${segments().length ? button('all', 'Selectie wisselen', sel.length ? 'Wis alles' : 'Alles kiezen', 'link') : ''}</div>
 <div class="roomgrid">${segments().map(({ id, name }, i) => {
    const on = sel.includes(id), m2 = area(id)
    return `<button class="roomCard" data-action="segsel:${id}" aria-pressed="${on}"><i class="dot c${i % 6}"></i><b>${safe(name)}</b><small>${m2 ? m2 + ' m²' : '&nbsp;'}</small>${on ? '<em>' + icon('check') + '</em>' : ''}</button>`
  }).join('')}</div>`
  // Instellingen als segmentschakelaars.
  const seg = (ico, label, key, items, cur) => `<div class="optRow"><div class="optLabel">${icon(ico)}${label}</div><div class="segc${items.length > 4 ? ' many' : ''}" role="radiogroup" aria-label="${label}">${items.map(([v, n]) => `<button role="radio" aria-checked="${String(cur) === String(v)}" data-action="${key}:${v}">${n}</button>`).join('')}</div></div>`
  let opts = ''
  if (r.maxIterations > 1) opts += seg('refresh', 'Aantal keer', 'runtimes', Array.from({ length: Math.min(r.maxIterations, 4) }, (_, i) => [i + 1, (i + 1) + '×']), times)
  if (r.presets.fan.length) opts += seg('fan', 'Zuigkracht', 'runfan', r.presets.fan.filter(p => p !== 'off').map(p => [p, presetLabel('fan', p)]), fan)
  if (r.presets.water.length) opts += seg('drop', 'Water', 'runwater', r.presets.water.map(p => [p, presetLabel('water', p)]), water)
  if (opts) html += '<h4>Instellingen</h4><div class="box opts">' + opts + '</div>'
  html += '<div class="mapLinks">' + line('go:rooms', 'sliders', 'Kamernamen en kaart', 'Hernoem kamers of draai de kaart') + button('confirm:all', 'Hele woning zuigen', 'Hele woning zuigen', 'demoLink', !r.connected || busyRobot ? 'disabled' : '') + '</div>'
  const summaryText = reason || names(sel) + (total ? ' · ' + total + ' m²' : '') + (times > 1 ? ' · ' + times + '×' : '')
  const foot = `<div class="mapFoot"><small class="${reason ? 'muted' : ''}">${safe(summaryText)}</small><button class="primary" data-action="start" ${reason || ui.busy ? 'disabled' : ''}>${icon('play')}${ui.busy === 'start' ? 'Starten…' : 'Start stofzuigen'}</button></div>`
  return `<div class="phone mapfull"><div ${ui.modal ? 'inert' : ''}><div class="scroll pagescroll">
 <div class="mapHero"><div class="headSpace"></div><div class="heroMap">${mapSvg(sel, { click: true, live: true })}</div></div>
 <div class="dock mapDock">${banner()}${html}</div></div><div class="floatHead">${topbar('Kaart')}</div>${foot}
 </div>${overlay()}</div>`
}
