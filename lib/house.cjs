'use strict'
// Woning Pro (optioneel). Alleen actief als de server draait met HOME_VARIANT=pro (exact, hoofdlettergevoelig).
// Overgenomen uit het aangeleverde pakket (server.mjs), omgezet naar CommonJS. Elke functie controleert de variant
// opnieuw; de routes in server.cjs zitten bovendien achter de normale aanmelding en de X-Sage-controle.
const ROOMS = ['living', 'kitchen', 'bed', 'office', 'bath']
const ROOM_NAMES = { living: 'Woonkamer', kitchen: 'Keuken', bed: 'Slaapkamer', office: 'Werkkamer', bath: 'Badkamer' }

function homeFeatures(env = process.env) {
  return { proHouse: env.HOME_VARIANT === 'pro' }
}
function requirePro() {
  if (!homeFeatures().proHouse) throw Object.assign(new Error('Niet beschikbaar'), { status: 404 })
}
const bad = msg => Object.assign(new Error(msg), { status: 400 })

function createHouseService({ load, save, allowedLights, allowedTVs = async () => [], read, call }) {
  async function checked(map) {
    requirePro()
    if (!map || typeof map !== 'object' || Array.isArray(map) || Object.keys(map).some(k => k !== 'tv' && !ROOMS.includes(k))) throw bad('Ongeldige ruimtes')
    const allow = new Set(await allowedLights()), used = new Set(), out = {}
    for (const id of ROOMS) {
      const key = map[id] ?? ''
      if (key !== '' && (typeof key !== 'string' || !/^(light|switch)\.[a-z0-9_]+$/.test(key) || !allow.has(key) || used.has(key))) throw bad('Ongeldige of dubbele lichtbron')
      if (key) used.add(key)
      out[id] = key
    }
    // Televisie: optioneel, alleen uitlezen (gloed in het woonkamerraam). Nooit een opdracht naar de tv.
    if (map.tv) {
      if (typeof map.tv !== 'string' || !/^media_player\.[a-z0-9_]+$/.test(map.tv) || !(await allowedTVs()).includes(map.tv)) throw bad('Ongeldige televisie')
      out.tv = map.tv
    }
    return out
  }
  return {
    async settings() { requirePro(); return { mapping: await load(), choices: await allowedLights(), tvChoices: await allowedTVs() } },
    async configure(map) { requirePro(); return save(await checked(map)) },
    async change(room, on) {
      requirePro()
      if (!ROOMS.includes(room) || typeof on !== 'boolean') throw bad('Ongeldige opdracht')
      const key = (await load())?.[room]
      if (!key) throw Object.assign(new Error('Geen koppeling'), { status: 409 })
      await checked({ [room]: key })
      const entity = await read(key)
      if (!['on', 'off'].includes(entity?.state)) throw Object.assign(new Error('Niet beschikbaar'), { status: 409 })
      if ((entity.state === 'on') === on) return
      return call(key.split('.')[0], on ? 'turn_on' : 'turn_off', { entity_id: key })
    }
  }
}

// Schakelaars tellen alleen als verlichting als ze in Home Assistant een lampicoon hebben gekregen (expliciete keuze).
const LAMP_ICON = /^mdi:(lightbulb|lamp|lamps|ceiling-light|floor-lamp|desk-lamp|led-strip|string-lights|wall-sconce|track-light|chandelier|outdoor-lamp|coach-lamp|light-recessed|light-flood|vanity-light|globe-light|spotlight)/
function allowedFromStates(states, hiddenEntities) {
  const out = []
  for (const s of states.values()) {
    const id = s.entity_id
    if (hiddenEntities?.has(id)) continue
    if (id.startsWith('light.') || (id.startsWith('switch.') && LAMP_ICON.test(s.attributes?.icon || ''))) out.push(id)
  }
  return out.sort()
}

// Televisies: media_player die Sage Home als tv herkent (zelfde regel als de mediaspelers), niet verborgen.
const TV_NAME = /(^|[^a-z])tv([^a-z]|$)|televisie|webos|bravia|apple ?tv|atv/i
function allowedTVsFromStates(states, hiddenEntities) {
  const out = []
  for (const s of states.values()) {
    const id = s.entity_id
    if (!id.startsWith('media_player.') || hiddenEntities?.has(id)) continue
    const a = s.attributes || {}, name = (a.friendly_name || '') + ' ' + id
    // Soundbars en speakers ("Tv Speaker") zijn geen scherm.
    if (a.device_class === 'speaker' || a.device_class === 'receiver' || /speaker|soundbar|sonos/i.test(name)) continue
    if (a.device_class === 'tv' || TV_NAME.test(name)) out.push(id)
  }
  return out.sort()
}

// Alleen de status die de woning nodig heeft (aan/uit/onbereikbaar en helderheid) voor de gekoppelde entiteiten.
function houseStates(states, mapping) {
  const out = {}
  for (const id of Object.values(mapping || {})) {
    if (!id) continue
    const s = states.get(id)
    out[id] = s ? { state: s.state, attributes: typeof s.attributes?.brightness === 'number' ? { brightness: s.attributes.brightness } : {} } : { state: 'missing', attributes: {} }
  }
  return out
}

module.exports = { ROOMS, ROOM_NAMES, homeFeatures, createHouseService, allowedFromStates, allowedTVsFromStates, houseStates }
