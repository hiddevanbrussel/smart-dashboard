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
  const visible = S.ha.lights.filter(l => !l.hidden).concat((S.ha.media || []).filter(m => !m.hidden), (S.ha.covers || []).filter(c => !c.hidden), (S.ha.climates || []).filter(c => !c.hidden), (S.ha.kitchen || []).filter(k => !k.hidden), (S.ha.cameras || []).filter(c => !c.hidden))
  const map = new Map()
  for (const l of visible) {
    if (!map.has(l.areaId)) map.set(l.areaId, { id: l.areaId, name: l.areaId === '_none' ? 'Overig' : l.area || 'Overig', lights: [] })
    map.get(l.areaId).lights.push(l)
  }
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
