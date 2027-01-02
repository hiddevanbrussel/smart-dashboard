'use strict'
// Persistente opslag in DATA_DIR: instellingen, timers, rondes en meldingen.
const fs = require('node:fs')
const path = require('node:path')

// Kamers uit de eerste versie (getekende plattegrond), alleen nog voor migratie.
const OLD_ROOMS = { keuken: 'Keuken', woonkamer: 'Woonkamer', hal: 'Hal', wc: 'Wc', garage: 'Garage' }
const SEGMENT = /^[\w-]{1,40}$/
const SENSOR_KEYS = ['weather', 'indoor', 'power', 'solar', 'gasFlow']
const IMAGES = ['island', 'coffee', 'table', 'patio']
const FAVORITES = ['lights', 'robot', 'agenda', 'music', 'match', 'printer']
const CAL_COLORS = ['#91d6ff', '#ffac8b', '#9ddab7', '#e3b6ff', '#ffd479', '#ff9fb8', '#b5c0ff', '#c9c2cf']
const MEDIA_ICONS = ["HomePodMini",  "HomePod",  "Speaker",  "Soundbar",  "Tv",  "AppleTv",  "Console",  "Radio",  "Cast",  "Laptop",  "Phone"]
const LIGHT_ICONS = ['Lamp', 'LampCeiling', 'LampDesk', 'LampFloor', 'LampWallDown', 'LampWallUp', 'Lightbulb', 'LightbulbOff', 'Spotlight', 'Sun', 'SunDim', 'Spots', 'LampWallUpDown', 'GroundSpot', 'LightStrip', 'ChristmasLights']

function defaults() {
  return {
    version: 2,
    settings: {
      segmentNames: {},
      mapRotation: 0,
      sensors: Object.fromEntries(SENSOR_KEYS.map(k => [k, ''])),
      lampImages: {},
      hiddenLights: [],
      hiddenAreas: [],
      favorites: ['lights', 'robot', 'agenda'],
      lightIcons: {},
      lightNames: {},
      shownMedia: [],
      wasteHour: 15,
      calendars: [],
      areaOrder: [],
      navLabels: true,
      musicHidden: [],
      teamsHidden: [],
      cameras: {},
      musicRows: null,
      cardSizes: {}
    },
    lastLights: { ids: [], brightness: null },
    timers: [],
    runs: [],
    events: []
  }
}

class Store {
  constructor(dir) {
    this.dir = dir
    this.file = path.join(dir, 'sage-home.json')
    fs.mkdirSync(dir, { recursive: true })
    this.data = defaults()
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      const base = defaults()
      this.data = { ...base, ...saved, settings: { ...base.settings, ...saved.settings } }
      this.data.settings.sensors = { ...base.settings.sensors, ...saved.settings?.sensors }
    } catch (e) {
      if (e.code !== 'ENOENT') console.error('Opslag onleesbaar, standaardwaarden gebruikt:', e.message)
    }
    this.migrate()
    // Agenda nieuw: de Vandaag-regel staat standaard aan (eenmalig, daarna bepaalt de plusknop het).
    // Muziek nieuw: de muziekkaart staat eenmalig bij de favorieten (daarna bepaalt de plusknop het).
    if (!this.data.settings.musicAdded) {
      if (!this.data.settings.favorites.includes('music')) this.data.settings.favorites.unshift('music')
      this.data.settings.musicAdded = true
    }
    // Wedstrijd nieuw: de kaart staat eenmalig bij de favorieten; zonder relevante wedstrijd is hij onzichtbaar.
    if (!this.data.settings.matchAdded) {
      if (!this.data.settings.favorites.includes('match')) this.data.settings.favorites.push('match')
      this.data.settings.matchAdded = true
    }
    if (!this.data.settings.agendaAdded) {
      if (!this.data.settings.favorites.includes('agenda')) this.data.settings.favorites.push('agenda')
      this.data.settings.agendaAdded = true
    }
    this.timer = null
  }
  // Versie 1 koppelde getekende kamers aan segmenten; versie 2 werkt direct met segmenten.
  migrate() {
    const d = this.data
    if ((d.version || 1) >= 2) return
    const link = d.settings.rooms || {}
    for (const [room, seg] of Object.entries(link)) if (seg && OLD_ROOMS[room] && !d.settings.segmentNames[seg]) d.settings.segmentNames[seg] = OLD_ROOMS[room]
    for (const t of d.timers) {
      const rooms = (t.rooms || []).map(r => OLD_ROOMS[r] ? link[r] : r).filter(Boolean)
      if (rooms.length !== (t.rooms || []).length) t.enabled = false
      t.rooms = rooms
    }
    for (const run of d.runs) {
      if (run.rooms && run.rooms.some(r => OLD_ROOMS[r])) {
        run.names = run.rooms.map(r => OLD_ROOMS[r] || r)
        run.rooms = run.rooms.map(r => link[r] || null)
      }
    }
    delete d.settings.rooms
    delete d.settings.garage
    d.version = 2
    this.save()
  }
  save() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), 200)
  }
  flush() {
    clearTimeout(this.timer)
    const tmp = this.file + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1))
    fs.renameSync(tmp, this.file)
  }
  event(text, kind = 'info') {
    this.data.events.unshift({ text, kind, at: Date.now() })
    this.data.events.length = Math.min(this.data.events.length, 100)
    this.save()
  }
  addRun(run) {
    this.data.runs.unshift(run)
    const limit = Date.now() - 400 * 864e5
    this.data.runs = this.data.runs.filter(r => r.at > limit).slice(0, 2000)
    this.save()
  }
}

// Validatie van instellingen die uit de browser komen.
const bad = m => Object.assign(Error(m), { status: 400 })
const str = (v, max = 200) => typeof v === 'string' && v.length <= max
const entityId = v => v === '' || (str(v, 255) && /^[a-z_]+\.[a-z0-9_]+$/.test(v))

function cleanSettings(input, current) {
  if (!input || typeof input !== 'object') throw bad('Ongeldige instellingen')
  const out = JSON.parse(JSON.stringify(current))
  if (input.segmentNames !== undefined) {
    if (!input.segmentNames || typeof input.segmentNames !== 'object') throw bad('Ongeldige namen')
    for (const [id, v] of Object.entries(input.segmentNames)) {
      if (!SEGMENT.test(id)) throw bad('Ongeldig segment')
      if (v === '' || v === null) { delete out.segmentNames[id]; continue }
      if (!str(v, 40) || !v.trim()) throw bad('Naam te lang of leeg')
      out.segmentNames[id] = v.trim()
    }
  }
  if (input.mapRotation !== undefined) {
    if (![0, 90, 180, 270].includes(input.mapRotation)) throw bad('Ongeldige draaiing')
    out.mapRotation = input.mapRotation
  }
  if (input.sensors !== undefined) {
    for (const k of SENSOR_KEYS) {
      const v = input.sensors[k]
      if (v === undefined) continue
      if (!entityId(v)) throw bad('Ongeldige entiteit voor ' + k)
      out.sensors[k] = v
    }
  }
  if (input.lampImages !== undefined) {
    for (const [k, v] of Object.entries(input.lampImages)) {
      if (!entityId(k) || !k.startsWith('light.')) throw bad('Ongeldige lamp')
      if (v === '' || v === null) delete out.lampImages[k]
      else if (IMAGES.includes(v)) out.lampImages[k] = v
      else throw bad('Ongeldige afbeelding')
    }
  }
  if (input.hiddenLights !== undefined) {
    if (!Array.isArray(input.hiddenLights) || input.hiddenLights.length > 500 || !input.hiddenLights.every(v => (entityId(v) && /^(light|media_player|cover|climate|camera|vacuum)\./.test(v)) || /^[a-f0-9]{8,64}$/.test(v))) throw bad('Ongeldige lijst')
    out.hiddenLights = [...new Set(input.hiddenLights)]
  }
  if (input.hiddenAreas !== undefined) {
    if (!Array.isArray(input.hiddenAreas) || input.hiddenAreas.length > 200 || !input.hiddenAreas.every(v => str(v, 100) && /^[\w-]+$/.test(v))) throw bad('Ongeldige lijst')
    out.hiddenAreas = [...new Set(input.hiddenAreas)]
  }
  if (input.lightIcons !== undefined) {
    // Gekozen icoon per lamp (entity_id → Lucide-naam uit de vaste lijst). Onbekende namen worden geweigerd.
    const v = input.lightIcons
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad('Ongeldige iconen')
    const out2 = {}
    for (const [id, name] of Object.entries(v)) {
      if (!(/^light\.[a-z0-9_]+$/.test(id) && LIGHT_ICONS.includes(name)) && !(/^media_player\.[a-z0-9_]+$/.test(id) && MEDIA_ICONS.includes(name))) throw bad('Ongeldig icoon voor ' + id)
      out2[id] = name
    }
    out.lightIcons = out2
  }
  if (input.wasteHour !== undefined) {
    // Vanaf dit uur (lokale tijd) toont Thuis de inzameling van morgen.
    if (!Number.isInteger(input.wasteHour) || input.wasteHour < 0 || input.wasteHour > 23) throw bad('Ongeldig uur')
    out.wasteHour = input.wasteHour
  }
  if (input.shownMedia !== undefined) {
    // Mediaspelers zonder ruimte die je toch wilt zien.
    if (!Array.isArray(input.shownMedia) || input.shownMedia.length > 200 || !input.shownMedia.every(v => entityId(v) && v.startsWith('media_player.'))) throw bad('Ongeldige lijst')
    out.shownMedia = [...new Set(input.shownMedia)]
  }
  if (input.lightNames !== undefined) {
    // Eigen naam per lamp (entity_id → tekst, max. 40 tekens). Leeg = naam uit Home Assistant.
    const v = input.lightNames
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad('Ongeldige namen')
    const out2 = {}
    for (const [id, name] of Object.entries(v)) {
      if (!(/^(light|media_player|cover|climate|vacuum)\.[a-z0-9_]+$/.test(id) || /^[a-f0-9]{8,64}$/.test(id)) || typeof name !== 'string') throw bad('Ongeldige naam voor ' + id)
      const t = name.replace(/\s+/g, ' ').trim()
      if (t.length > 40 || /[\u0000-\u001f\u007f<>]/.test(t)) throw bad('Naam te lang of met ongeldige tekens')
      if (t) out2[id] = t
    }
    out.lightNames = out2
  }
  if (input.musicEntry !== undefined) {
    if (input.musicEntry !== '' && (typeof input.musicEntry !== 'string' || !/^[A-Za-z0-9_]{1,64}$/.test(input.musicEntry))) throw bad('Ongeldige Music Assistant-installatie')
    out.musicEntry = input.musicEntry
  }
  if (input.cardSizes !== undefined) {
    const v = input.cardSizes
    if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length > 50) throw bad('Ongeldige kaartgroottes')
    for (const [k, x] of Object.entries(v)) if (!(/^[a-f0-9]{8,64}$/.test(k) || /^(camera|printer)\.[a-z0-9_]{1,100}$/.test(k)) || !['small', 'large'].includes(x)) throw bad('Ongeldige kaartgrootte')
    out.cardSizes = { ...v }
  }
  if (input.musicRows !== undefined) {
    if (input.musicRows !== null && (!Array.isArray(input.musicRows) || input.musicRows.length > 30 || !input.musicRows.every(v => typeof v === 'string' && /^[\w.:\/-]{1,200}$/.test(v)))) throw bad('Ongeldige rijenkeuze')
    out.musicRows = input.musicRows === null ? null : [...new Set(input.musicRows)]
  }
  // Per camera een deurbeltrigger en een bewegingssensor (binary_sensor of event); leeg = geen.
  if (input.cameras !== undefined) {
    const v = input.cameras, sensor = x => x === null || x === '' || (typeof x === 'string' && /^(binary_sensor|event)\.[a-z0-9_]{1,100}$/.test(x))
    if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length > 30) throw bad('Ongeldige camera-instellingen')
    for (const [k, x] of Object.entries(v)) if (!/^camera\.[a-z0-9_]{1,100}$/.test(k) || !x || typeof x !== 'object' || !sensor(x.bell ?? null) || !sensor(x.motion ?? null)) throw bad('Ongeldige camera-instellingen')
    out.cameras = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, { bell: x.bell || null, motion: x.motion || null }]))
  }
  if (input.teamsHidden !== undefined) {
    if (!Array.isArray(input.teamsHidden) || input.teamsHidden.length > 50 || !input.teamsHidden.every(v => typeof v === 'string' && /^sensor\.[a-z0-9_]{1,100}$/.test(v))) throw bad('Ongeldige clubkeuze')
    out.teamsHidden = [...new Set(input.teamsHidden)]
  }
  if (input.musicHidden !== undefined) {
    if (!Array.isArray(input.musicHidden) || input.musicHidden.length > 100 || !input.musicHidden.every(v => typeof v === 'string' && /^media_player\.[a-z0-9_]{1,100}$/.test(v))) throw bad('Ongeldige speakerkeuze')
    out.musicHidden = [...new Set(input.musicHidden)]
  }
  if (input.navLabels !== undefined) {
    if (typeof input.navLabels !== 'boolean') throw bad('Ongeldige keuze voor menunamen')
    out.navLabels = input.navLabels
  }
  if (input.areaOrder !== undefined) {
    if (!Array.isArray(input.areaOrder) || input.areaOrder.length > 100 || !input.areaOrder.every(v => typeof v === 'string' && /^[a-z0-9_]{1,64}$/.test(v))) throw bad('Ongeldige kamervolgorde')
    out.areaOrder = [...new Set(input.areaOrder)]
  }
  if (input.calendars !== undefined) {
    if (!Array.isArray(input.calendars) || input.calendars.length > 20) throw bad('Ongeldige agenda\'s')
    const seen = new Set(), cals = []
    const txt = (v, n, what) => {
      if (v === undefined || v === null) return ''
      if (typeof v !== 'string') throw bad('Ongeldige ' + what)
      const s = v.replace(/\s+/g, ' ').trim()
      if (s.length > n || /[\u0000-\u001f\u007f<>]/.test(s)) throw bad(what[0].toUpperCase() + what.slice(1) + ' te lang of met ongeldige tekens')
      return s
    }
    for (const c of input.calendars) {
      if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^calendar\.[a-z0-9_]+$/.test(c.id)) throw bad('Ongeldige agenda')
      if (seen.has(c.id)) continue
      seen.add(c.id)
      if (!CAL_COLORS.includes(c.color)) throw bad('Ongeldige kleur')
      if (!['calendar', 'magister'].includes(c.type || 'calendar')) throw bad('Ongeldig soort agenda')
      cals.push({ id: c.id, name: txt(c.name, 30, 'naam'), person: txt(c.person, 30, 'persoon'), color: c.color, type: c.type || 'calendar' })
    }
    out.calendars = cals
  }
  if (input.favorites !== undefined) {
    if (!Array.isArray(input.favorites) || !input.favorites.every(v => FAVORITES.includes(v))) throw bad('Ongeldige favorieten')
    out.favorites = [...new Set(input.favorites)]
  }
  return out
}

function cleanTimer(t, presets) {
  if (!t || typeof t !== 'object') throw bad('Ongeldige timer')
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time)) throw bad('Ongeldige tijd')
  const days = [...new Set(t.days)].filter(d => Number.isInteger(d) && d >= 0 && d <= 6).sort()
  if (!Array.isArray(t.rooms) || t.rooms.length > 50) throw bad('Ongeldige kamers')
  const rooms = [...new Set(t.rooms.map(String))].filter(r => SEGMENT.test(r))
  if (!days.length) throw bad('Kies minstens één dag')
  if (!rooms.length) throw bad('Kies minstens één kamer')
  const fan = t.fan && (presets.fan.includes(t.fan) ? t.fan : null)
  const water = t.water && (presets.water.includes(t.water) ? t.water : null)
  const iterations = t.iterations === undefined ? 1 : Number(t.iterations)
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > 10) throw bad('Ongeldig aantal keer')
  return { id: Number.isInteger(t.id) && t.id > 0 ? t.id : Date.now(), time: t.time, days, rooms, fan: fan || '', water: water || '', iterations, enabled: t.enabled !== false }
}

module.exports = { Store, SENSOR_KEYS, IMAGES, FAVORITES, LIGHT_ICONS, CAL_COLORS, cleanSettings, cleanTimer }
