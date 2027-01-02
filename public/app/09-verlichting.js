'use strict'
// Sage Home – Verlichting: kamerfilters, tegels, bediening. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Verlichting (kamerfilters, tegels, bediening, iconen) ----------
const lampGone = l => !S.ha.connected || l.state === 'unavailable' || l.state === 'unknown'
// Tekst op de tegel: Uit, het eigen percentage (ook 100%), Aan zonder helderheid, of Onbeschikbaar.
const lampTileState = l => lampGone(l) ? 'Onbeschikbaar' : l.state !== 'on' ? 'Uit' : l.dim && l.brightness != null ? l.brightness + '%' : 'Aan'
function defaultLampIcon(l) {
  const n = (l.name + ' ' + (l.area || '')).toLowerCase()
  if (/kerst|christmas|xmas/.test(n)) return 'ChristmasLights'
  if (/strip|ledstrip/.test(n)) return 'LightStrip'
  if (/grondspot|grond spot|ground/.test(n)) return 'GroundSpot'
  if (/bureau/.test(n)) return 'LampDesk'
  if (/sta(an)?lamp|vloer/.test(n)) return 'LampFloor'
  if (/spots|kookeiland|erker/.test(n)) return 'Spots'
  if (/spot|pui/.test(n)) return 'Spotlight'
  if (/hang|eettafel|plafond/.test(n)) return 'LampCeiling'
  if (/up.?down|boven.?en.?onder|op.?en.?neer/.test(n)) return 'LampWallUpDown'
  if (/wand|koffie/.test(n)) return 'LampWallDown'
  if (/tafel|bed|nacht/.test(n)) return 'Lamp'
  if (/tuin|buiten|overkapping|pad/.test(n)) return 'SunDim'
  return 'Lightbulb'
}
const lampIconName = l => { const k = S.settings.lightIcons?.[l.id]; return LIGHT_ICONS[k] ? k : defaultLampIcon(l) }
const lampIcon = l => LIGHT_ICONS[lampIconName(l)].svg
// Kamers uit Home Assistant op stabiele area_id; lampen zonder ruimte onder Overig (achteraan).
function lightAreas() {
  const visible = S.ha.lights.filter(l => !l.hidden).concat(printers(), vacuumCards().filter(v => !v.hidden), (S.ha.media || []).filter(m => !m.hidden), (S.ha.covers || []).filter(c => !c.hidden), (S.ha.climates || []).filter(c => !c.hidden), (S.ha.kitchen || []).filter(k => !k.hidden), (S.ha.cameras || []).filter(c => !c.hidden && !c.printer))
  const map = new Map()
  // Zigbee-apparaten: lokale ruimte uit Sage Home (Home Assistant-ruimte blijft ongewijzigd).
  const place = zbPlacement(), areaName = id => (S.ha.areaList || []).find(a => a.id === id)?.name
  for (let l of visible) {
    const z = place.get(l.id)
    if (z && z !== l.areaId && areaName(z)) l = { ...l, areaId: z, area: areaName(z) }
    if (!map.has(l.areaId)) map.set(l.areaId, { id: l.areaId, name: l.areaId === '_none' ? 'Overig' : l.area || 'Overig', lights: [] })
    map.get(l.areaId).lights.push(l)
  }
  if (zbOn()) for (const d of S.zigbee.devices || []) if (!map.has(d.areaId) && areaName(d.areaId)) map.set(d.areaId, { id: d.areaId, name: areaName(d.areaId), lights: [] })
  const list = [...map.values()]
  // Klimaattegels (twee rijen hoog) vooraan in hun kamer, links naast de lampen.
  // Grote keukenkaarten (ook twee rijen) direct daarna; verder blijft de volgorde zoals hij was.
  const span = d => isClimate(d) ? 2 : (isKitchen(d) && kitchenSize(d) === 'large') || (isCamera(d) && camSize(d) === 'large') ? 1 : 0
  for (const a of list) a.lights.sort((x, y) => span(y) - span(x))
  // Eigen kamervolgorde (Wijzig): bekende kamers in die volgorde, nieuwe kamers erachter in de oude volgorde.
  const order = S.settings.areaOrder || [], rank = id => { const i = order.indexOf(id); return i < 0 ? order.length : i }
  list.sort((x, y) => rank(x.id) - rank(y.id))
  return list.filter(a => a.id !== '_none').concat(list.filter(a => a.id === '_none'))
}
const isMedia = d => d.id.startsWith('media_player.')
// Actief = lamp aan, of speler aan/speelt (niet uit, stand-by of onbereikbaar).
const isCover = d => d.id.startsWith('cover.')
const isActive = d => isKitchen(d) ? ['run', 'heat', 'ready', 'pause', 'action'].includes(d.phase) : isClimate(d) ? climOn(d) : isCover(d) ? !coverGone(d) && d.state !== 'closed' : !lampGone(d) && (isMedia(d) ? !['off', 'standby'].includes(d.state) : d.state === 'on')
const litCount = list => list.filter(l => !isMedia(l) && !isCover(l) && !isClimate(l) && !isKitchen(l) && isActive(l)).length
// Rolluiken tellen niet mee als 'aan': de lampenteller (en spelers) blijft apart.
const activeCount = list => list.filter(d => !isCover(d) && isActive(d)).length

// ---------- Apparaten: filters op kamer en categorie ----------
// Eén record per zichtbare kaart (stabiel id, kamer-id, categorie, waarde). Onbekend of onbereikbaar = null.
function devCategory(d) {
  if (isClimate(d)) return 'climate'
  if (isKitchen(d) || isPrinter(d)) return 'appliances'
  if (isCamera(d)) return 'cameras'
  if (isCover(d)) return 'covers'
  if (isMedia(d)) return 'media'
  if (isVacuum(d)) return 'vacuum'
  if (d.id.startsWith('switch.')) return 'switches'
  if (d.id.startsWith('light.')) return 'lights'
  return ''
}
function devValue(d, cat) {
  if (!S.ha.connected) return null
  switch (cat) {
    case 'climate': return Number.isFinite(d.current) ? d.current : null
    case 'appliances': return isPrinter(d) ? (d.state === 'offline' ? null : PR_ACTIVE.includes(d.state)) : d.state === 'unavailable' || d.phase === 'gone' ? null : isActive(d)
    case 'cameras': return d.online === true ? true : d.online === false ? false : null
    case 'covers': return coverGone(d) ? null : Number.isFinite(d.position) ? d.position : d.state === 'closed' ? 0 : d.state === 'open' ? 100 : null
    case 'media': return lampGone(d) ? null : ['playing', 'buffering'].includes(d.state)
    case 'vacuum': { const v = vacCardState(d); return v.gone ? null : v.busy }
    default: return lampGone(d) ? null : d.state === 'on'
  }
}
function devRecords(areas) {
  const seen = new Set(), out = []
  for (const a of areas) for (const d of a.lights) {
    if (seen.has(d.id)) continue
    seen.add(d.id)
    const category = devCategory(d)
    out.push({ id: d.id, room: a.id, roomName: a.name, name: d.name, category, value: category ? devValue(d, category) : null, ...(category === 'vacuum' ? { status: vacCardState(d).text } : {}) })
  }
  return out
}
// Zichtbaarheid en volgorde van de categorieën: per aanmelding op de server (/api/devfilters).
const devPrefs = () => Filters.preferences(ui.devPrefs || {})
function devPrefsLoad() {
  if (ui.devPrefsAt) return
  ui.devPrefsAt = Date.now()
  call('GET', '/api/devfilters').then(r => { ui.devPrefs = r.prefs || {}; render() }).catch(() => { ui.devPrefsAt = 0 })
}
const DEV_TONE = { climate: '#5ad4f4', lights: '#ffda54', security: '#6ce5be', media: '#edacd9', covers: '#c8bcff', cameras: '#83d2ff', appliances: '#98e4c4', vacuum: '#d8b7ef', switches: '#ffc59e' }
const DEV_CHEVRON = '<svg class="devChev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'
const DEV_SVG = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'
function devGlyph(key) {
  switch (key) {
    case 'climate': return '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 12C3 9 8 0 12 3Q15 5 12 12C15 3 24 8 21 12Q19 15 12 12C21 15 16 24 12 21Q9 19 12 12C9 21 0 16 3 12Q5 9 12 12"/></svg>'
    case 'lights': return icon('bulb')
    case 'security': return icon('lock')
    case 'media': return icon('music')
    case 'covers': return DEV_SVG('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 8h16M4 12h16M4 16h16"/>')
    case 'cameras': return CAM_ICON.cctv
    case 'appliances': return KITCHEN_ICON.dishwasher
    case 'vacuum': return VAC_TILE_ICON
    case 'switches': return icon('plug')
    default: return ''
  }
}
// Categorieën aanpassen (Wijzig): tonen/verbergen en volgorde, met Bewaar, Annuleer en Herstel standaard.
function devCatsSheet() {
  const d = ui.devDraft ||= devPrefs()
  const rows = d.order.map((k, i) => `<div class="row devCatRow"><span class="devCatName"><i aria-hidden="true" style="--tone:${DEV_TONE[k]}">${devGlyph(k)}</i>${safe(Filters.labels[k])}</span>` +
    button('devmove:' + k + ':-1', Filters.labels[k] + ' omhoog', icon('up'), 'agBtn devMove', i ? '' : 'disabled') +
    button('devmove:' + k + ':1', Filters.labels[k] + ' omlaag', icon('down'), 'agBtn devMove', i < d.order.length - 1 ? '' : 'disabled') +
    `<button role="switch" class="switch" aria-label="${safe(Filters.labels[k])} tonen" aria-checked="${!d.hidden.includes(k)}" data-action="devshow:${k}"></button></div>`).join('')
  return `<header><h3>Categorieën</h3>${button('devcancel', 'Annuleer', icon('close'))}</header><p class="notice">Kies welke filterknoppen je ziet en in welke volgorde. Verborgen categorieën blijven gewoon in de lijst staan.</p><div class="box devCatList">${rows}</div><div class="devCatBtns">${button('devreset', 'Herstel standaard', 'Herstel standaard', 'chip')}${button('devcancel', 'Annuleer', 'Annuleer', 'chip')}${button('devsave', 'Bewaar', 'Bewaar', 'chip primary', ui.busy ? 'disabled' : '')}</div>`
}

function lightsPage() {
  devPrefsLoad()
  if (!S.ha.configured) return frame('', topbar('Apparaten', false), '<div class="box">Stel HA_URL en HA_TOKEN in op de server om je lampen en spelers te tonen.</div>', 'lights')
  const areas = lightAreas()
  const all = areas.flatMap(a => a.lights)
  const tablet = isTablet(), edit = ui.lightEdit
  // Filters (ontwerp 'Apparaten-filters'): kamer via de titel, één categorie in de rij eronder, zoeken. Alles samen (EN).
  if (ui.devRoom && !areas.some(a => a.id === ui.devRoom)) ui.devRoom = ''
  const res = Filters.select(devRecords(areas), { room: ui.devRoom, category: ui.devCat, query: ui.lightSearch ? ui.lightQuery || '' : '', prefs: devPrefs() })
  ui.devCat = res.active
  const keep = new Set(res.items.map(x => x.id))
  const filtered = !!(res.active || (ui.lightSearch && (ui.lightQuery || '').trim()))
  // Zigbee-sensorblokken tonen zonder filter of zoekopdracht (en bij Klimaat).
  const zbShow = zbOn() && (!res.active || res.active === 'climate') && !(ui.lightSearch && (ui.lightQuery || '').trim())
  const zbHas = id => zbShow && (S.zigbee.devices || []).some(d => d.areaId === id)
  const shown = areas.filter(a => !ui.devRoom || a.id === ui.devRoom).map(a => ({ ...a, lights: a.lights.filter(l => keep.has(l.id)) })).filter(a => a.lights.length || zbHas(a.id))
  const roomName = ui.devRoom ? areas.find(a => a.id === ui.devRoom)?.name || 'Alle kamers' : 'Alle kamers'
  const find = button('lightfind', ui.lightSearch ? 'Zoeken sluiten' : 'Zoeken', icon(ui.lightSearch ? 'close' : 'search'), 'agBtn' + (ui.lightSearch ? ' on' : ''), 'aria-expanded="' + !!ui.lightSearch + '"')
  // Wijzig als rond icoon (schuifjes); tijdens wijzigen een vinkje om af te ronden.
  const editBtn = button('lightedit', edit ? 'Klaar met wijzigen' : 'Wijzig: namen, iconen en categorieën', icon(edit ? 'check' : 'sliders'), 'agBtn' + (edit ? ' on' : ''), (all.length ? '' : 'disabled ') + 'aria-pressed="' + edit + '"')
  // Titel 'Apparaten ⌄' is de kiezer en blijft altijd kort; de gekozen kamer staat eronder (lange kamernamen passen zo).
  const title = `<button class="devTitle" data-action="devmenu" aria-haspopup="menu" aria-expanded="${!!ui.devMenu}" aria-label="Kamer kiezen, nu ${safe(ui.devRoom ? roomName : 'alle kamers')}"><span>Apparaten</span>${DEV_CHEVRON}</button>`
  const sub = ui.devRoom ? `<button class="devRoomName" data-action="devmenu" tabindex="-1" aria-hidden="true">${safe(roomName)}</button>` : ''
  // Onderaan het kamermenu: Kamers en apparaten kiezen (stond vroeger onder de lijst).
  const hiddenN = vacuumCards().filter(v => v.hidden).length + S.ha.lights.filter(l => l.hidden).length + (S.ha.media || []).filter(m => m.hidden).length + (S.ha.covers || []).filter(c => c.hidden).length + (S.ha.climates || []).filter(c => c.hidden).length
  const menu = ui.devMenu ? `<button class="devShade" data-action="devmenu" tabindex="-1" aria-hidden="true"></button><div class="devMenu" role="menu" aria-label="Kamers">${[{ id: '', name: 'Alle kamers' }, ...areas].map(a => `<button role="menuitemradio" data-action="devroom:${safe(a.id)}" aria-checked="${(ui.devRoom || '') === a.id}"><span>${safe(a.name)}</span>${(ui.devRoom || '') === a.id ? icon('check') : ''}</button>`).join('')}<button role="menuitem" class="devMenuSet" data-action="devlampset" aria-label="Kamers en apparaten kiezen${hiddenN ? ', ' + hiddenN + ' verborgen' : ''}">${icon('sliders')}<span>Kamers en apparaten kiezen${hiddenN ? `<small>${hiddenN} verborgen</small>` : ''}</span></button></div>` : ''
  let html = `<div class="lightsHead pageHead devHead"><h1>${title}</h1><div class="headBtns">${find}${zbOn() && isAdmin() ? button('zbadd', 'Apparaat toevoegen', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>', 'agBtn', 'aria-haspopup="dialog"') : ''}${isAdmin() ? editBtn : ''}</div>${menu}</div>${sub ? `<div class="devRoomRow">${sub}</div>` : ''}`
  if (!S.ha.connected) html += '<p class="pageSub" aria-live="polite">Niet verbonden</p>'
  if (res.chips.length) html += `<div class="filterbar devBar" role="group" aria-label="Filter op soort"><div class="scrolltags devCats">${res.chips.map(c => button('devcat:' + c.key, c.label + ', ' + c.status, `<i aria-hidden="true" style="--tone:${DEV_TONE[c.key]}">${devGlyph(c.key)}</i><span>${safe(c.label)}<small>${safe(c.status)}</small></span>`, 'tag devCat', 'aria-pressed="' + (res.active === c.key) + '"')).join('')}</div></div>`
  if (ui.lightSearch) html += `<label class="mSearch lsearch">${icon('search')}<input type="search" data-field="lightq" placeholder="Zoek een apparaat of kamer" aria-label="Zoek een apparaat of kamer" value="${safe(ui.lightQuery || '')}"></label>`
  if (edit) html += `<p class="lsummary">Tik op een apparaat om naam of icoon te wijzigen</p><div class="editTools">${areas.filter(x => x.id !== '_none').length > 1 && !ui.devRoom ? button('modal:areaorder', 'Volgorde van de kamers', icon('grip') + 'Volgorde van de kamers', 'areaOrderBtn') : ''}${button('modal:devcats', 'Categorieën aanpassen', icon('sliders') + 'Categorieën aanpassen', 'areaOrderBtn')}</div>`
  else html += '<div class="lgap"></div>'
  if (all.length && !shown.length) html += `<div class="box lempty" role="status">${filtered ? 'Geen apparaten gevonden' + ((ui.lightQuery || '').trim() && ui.lightSearch ? ` voor “${safe(ui.lightQuery.trim())}”` : '') + (ui.devRoom ? ' in deze kamer' : '') + '.' : 'Geen apparaten in deze kamer.'}</div>`
  if (!all.length) html += '<div class="box">Geen lampen, spelers of rolluiken gevonden in Home Assistant.</div>'
  for (const a of shown) {
    // In één kamer staat de naam al in de titel: geen dubbele kop.
    if (!ui.devRoom) {
      const key = a.id !== '_none' && sceneKey(a.id)
      html += `<h3 class="lgroup">${key && !edit ? button('room:' + a.id, a.name + ' openen', safe(a.name) + icon('arrow'), 'areaLink') : '<span>' + safe(a.name) + '</span>'}</h3>`
    }
    if (zbHas(a.id)) html += zbBlocks(a.id, edit)
    if (!a.lights.length) continue
    html += `<div class="lightGrid" role="group" aria-label="${safe(a.name)}">` + a.lights.map(l => {
      if (isClimate(l)) return climTile(l, '', edit)
      if (isKitchen(l)) return kitchenTile(l, { edit })
      if (isCamera(l)) return camTile(l, { edit })
      if (isVacuum(l)) return vacTile(l, a, edit)
      if (isPrinter(l)) return printerTile(l, a, edit)
      if (isCover(l)) {
        // Rolluik: de hele tegel opent de bediening (nooit een snelle motoropdracht vanuit de lijst).
        const gone = coverGone(l), open = isActive(l), text = edit ? 'Naam wijzigen' : coverText(l), go2 = edit ? 'lampicon:' + l.id : 'cover:' + l.id
        const dis = gone && !edit ? ' disabled' : ''
        return `<div class="lightTile cover" data-on="${open}" data-gone="${gone}" data-lamp="${safe(l.id)}">` +
          button(go2, '', coverIcon(l), 'tileToggle', 'tabindex="-1" aria-hidden="true"' + dis) +
          button(go2, (edit ? 'Naam wijzigen, ' : '') + a.name + ', ' + l.name + ', ' + text, `<span><b>${safe(l.name)}</b><small>${safe(text)}</small></span>`, 'tileOpen', 'aria-haspopup="dialog"' + dis) + '</div>'
      }
      if (isMedia(l)) {
        const gone = lampGone(l), on = mediaOn(l), text = edit ? 'Naam wijzigen' : mediaText(l), quick = mediaQuick(l)
        const qlabel = quick === 'play_pause' ? (l.state === 'playing' ? ' pauzeren' : ' afspelen') : on ? ' uitzetten' : ' aanzetten'
        return `<div class="lightTile media" data-on="${on}" data-gone="${gone}" data-lamp="${safe(l.id)}">` +
          button(edit ? 'lampicon:' + l.id : quick ? 'mediaact:' + l.id + ':' + quick : 'lamp:' + l.id, edit ? 'Naam wijzigen voor ' + l.name : l.name + qlabel, mediaIcon(l), 'tileToggle', (edit ? 'aria-haspopup="dialog"' : 'aria-pressed="' + on + '"') + (gone && !edit ? ' disabled' : '')) +
          button(edit ? 'lampicon:' + l.id : 'lamp:' + l.id, (edit ? 'Naam wijzigen, ' : '') + a.name + ', ' + l.name + ', ' + text, `<span><b>${safe(l.name)}</b><small>${safe(text)}</small></span>`, 'tileOpen', 'aria-haspopup="dialog"' + (gone && !edit ? ' disabled' : '')) + '</div>'
      }
      const gone = lampGone(l), on = l.state === 'on' && !gone, text = edit ? 'Kies icoon' : lampTileState(l)
      // Icoon = aan/uit (bij Wijzig: icoon kiezen); de rest van de tegel opent de bediening.
      const dis = gone && !edit ? ' disabled' : ''
      return `<div class="lightTile" data-on="${on}" data-gone="${gone}" data-lamp="${safe(l.id)}"${lampTint(l)}>` +
        button(edit ? 'lampicon:' + l.id : 'lamptoggle:' + l.id, edit ? 'Icoon kiezen voor ' + l.name : l.name + (on ? ' uitzetten' : ' aanzetten'), lampIcon(l), 'tileToggle', (edit ? 'aria-haspopup="dialog"' : 'aria-pressed="' + on + '"') + dis) +
        button(edit ? 'lampicon:' + l.id : 'lamp:' + l.id, (edit ? 'Naam en icoon wijzigen, ' : '') + a.name + ', ' + l.name + ', ' + text, `<span><b>${safe(l.name)}</b><small>${safe(text)}</small></span>`, 'tileOpen', 'aria-haspopup="dialog"' + dis) + '</div>'
    }).join('') + '</div>'
  }
  // Tablet: hetzelfde raster en dezelfde tegels over de volle breedte (4 kolommen liggend, 3 staand), zonder zijpaneel.
  if (tablet) return `<div class="phone tab tabPage lightsPage"><div class="tabUnit"><div class="tabScreen" ${ui.modal ? 'inert' : ''}><div class="scroll tScroll">${banner()}${html}</div>${nav('lights')}</div></div>${tabOverlay()}</div>`
  return `<div class="phone lightsPage hasnav"><div ${ui.modal ? 'inert' : ''}><div class="scroll">${banner()}${html}</div>${nav('lights')}</div>${overlay()}</div>`
}

// ---------- Robotstofzuiger op Apparaten ----------
// Kaart per vacuum.* uit Home Assistant. Is het de Valetudo-robot van Sage Home (id bevat 'valetudo'), dan komen status en
// bediening van Valetudo zelf (rijker: voortgang, kamers) en opent de kaart de Robot-pagina. Zonder HA-entiteit maar met
// Valetudo ingesteld: één kaart 'vacuum.sage_robot' bij Overig.
const isVacuum = d => d.id.startsWith('vacuum.')
const vacLinked = v => !!S.robot?.configured && (v.id === 'vacuum.sage_robot' || /valetudo/.test(v.id))
function vacuumCards() {
  const list = (S.ha.vacuums || []).slice()
  if (S.robot?.configured && !list.some(v => /valetudo/.test(v.id))) {
    const hid = (S.settings.hiddenLights || []).includes('vacuum.sage_robot')
    list.push({ id: 'vacuum.sage_robot', name: S.robot.model || 'Robot', state: S.robot.status?.value || 'unavailable', battery: S.robot.battery ?? null, area: '', areaId: '_none', canStart: true, canPause: true, canDock: true, hidden: hid, lampHidden: hid })
  }
  return list.map(v => ({ ...v, name: S.settings.lightNames?.[v.id] || v.name }))
}
// Eén toestand voor kaart, filter en knop: tekst, bezig, kan starten, onbereikbaar.
function vacCardState(v) {
  const linked = vacLinked(v), r = S.robot
  const st = linked ? (r.connected ? r.status?.value : 'unavailable') : v.state
  const gone = !S.ha.connected && !linked || !st || st === 'unavailable' || st === 'unknown'
  const busy = ['cleaning', 'moving', 'returning'].includes(st)
  const prog = linked && (st === 'cleaning' || st === 'paused') ? r.session?.progress ?? null : null
  const batt = linked ? r.battery : v.battery
  const base = gone ? 'Niet bereikbaar' : st === 'cleaning' ? 'Schoonmaak' : st === 'returning' ? 'Terug naar station' : statusLabels[st] || st
  const text = base + (prog != null ? ' · ' + prog + '%' : ['docked', 'idle', 'charging'].includes(st) && batt != null ? ' · ' + batt + '%' : '')
  const canGo = !gone && ['idle', 'docked', 'paused', 'charging'].includes(st) && (linked || v.canStart)
  const canPause = !gone && (st === 'cleaning' || st === 'moving') && (linked || v.canPause)
  return { st, gone, busy, text, canGo, canPause, linked, error: st === 'error' }
}
const VAC_TILE_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M6.6 9.6a6.4 6.4 0 0 1 10.8 0"/><circle cx="12" cy="13.5" r="2"/></svg>'
function vacTile(v, a, edit) {
  const s = vacCardState(v)
  const open = edit ? 'lampicon:' + v.id : s.linked ? 'go:robot' : 'vacuum:' + v.id
  const quick = edit ? 'lampicon:' + v.id : s.canPause ? 'vacact:' + v.id + ':pause' : s.canGo ? 'vacact:' + v.id + ':start' : ''
  const qLabel = edit ? 'Naam wijzigen voor ' + v.name : v.name + (s.canPause ? ' pauzeren' : s.canGo ? (s.st === 'paused' ? ' hervatten' : ' starten') : ', ' + s.text)
  const text = edit ? 'Naam wijzigen' : s.text
  return `<div class="lightTile vac" data-on="${s.busy}" data-gone="${s.gone}" data-err="${s.error}" data-lamp="${safe(v.id)}">` +
    button(quick || open, qLabel, VAC_TILE_ICON, 'tileToggle', (edit ? 'aria-haspopup="dialog"' : 'aria-pressed="' + s.busy + '"') + (!edit && !quick ? ' disabled' : '')) +
    button(open, (edit ? 'Naam wijzigen, ' : '') + a.name + ', ' + v.name + ', ' + text + (s.linked && !edit ? ', robot openen' : ''), `<span><b>${safe(v.name)}</b><small>${safe(text)}</small></span>`, 'tileOpen', (s.linked && !edit ? '' : 'aria-haspopup="dialog"') + (s.gone && !edit && !s.linked ? ' disabled' : '')) + '</div>'
}
// Venster voor een stofzuiger die alleen in Home Assistant zit: starten, pauzeren, naar het station.
function vacuumControls(id) {
  const v = vacuumCards().find(x => x.id === id)
  if (!v) return `<header><h3>Stofzuiger</h3>${button('close', 'Sluiten', icon('close'))}</header><p class="notice">Niet meer gevonden.</p>`
  const s = vacCardState(v), busy = ui.busy ? ' disabled' : ''
  return `<header><h3>${safe(v.name)}</h3>${button('close', 'Sluiten', icon('close'))}</header><p class="notice" aria-live="polite">${safe(s.text)}</p><div class="vacBtns">` +
    (v.canStart ? button('vacact:' + id + ':start', s.st === 'paused' ? 'Hervatten' : 'Starten', s.st === 'paused' ? 'Hervatten' : 'Starten', 'chip primary', (s.canGo ? '' : 'disabled') + busy) : '') +
    (v.canPause ? button('vacact:' + id + ':pause', 'Pauzeren', 'Pauzeren', 'chip', (s.canPause ? '' : 'disabled') + busy) : '') +
    (v.canDock ? button('vacact:' + id + ':dock', 'Naar station', 'Naar station', 'chip', (!s.gone && s.st !== 'docked' && s.st !== 'returning' ? '' : 'disabled') + busy) : '') + '</div>'
}

