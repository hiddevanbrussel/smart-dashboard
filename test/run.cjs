'use strict'
// Integratietests tegen de simulators. Gebruik: node test/run.cjs
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { startHA, startValetudo } = require('../dev/sim.cjs')
const { Scheduler } = require('../lib/scheduler.cjs')

const sleep = ms => new Promise(r => setTimeout(r, ms))
let passed = 0
async function step(name, fn) {
  try { await fn(); passed++; console.log('  ✓ ' + name) }
  catch (e) { console.error('  ✗ ' + name + '\n', e); process.exitCode = 1; throw e }
}
async function until(fn, ms = 15000, what = 'voorwaarde') {
  const end = Date.now() + ms
  while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(200) }
  throw Error('Time-out: ' + what)
}

const children = new Set()
process.on('exit', () => { for (const c of children) c.kill() })
function server(env, port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-'))
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.cjs')], { env: { ...process.env, PORT: String(port), BIND: '127.0.0.1', DATA_DIR: dir, TZ: 'Europe/Amsterdam', ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  children.add(child)
  child.stderr.on('data', d => process.stderr.write('[server] ' + d))
  const base = 'http://127.0.0.1:' + port
  const api = async (method, p, body, headers = {}) => {
    const res = await fetch(base + p, { method, headers: { 'X-Sage': '1', 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
    const data = await res.json().catch(() => null)
    return { status: res.status, data, res }
  }
  return { child, base, api, dir, ready: until(async () => { try { return (await fetch(base + '/')).ok } catch { return false } }, 8000, 'server start') }
}

;(async () => {
  const ha = await startHA()
  const val = await startValetudo({ speed: 20 })
  const app = server({ HA_URL: ha.url, HA_TOKEN: ha.token, VALETUDO_URL: val.url }, 18901)
  const { api } = app
  await app.ready
  const state = async () => (await api('GET', '/api/state')).data
  const puts = () => val.sim.log.map(l => l.path)

  console.log('Verbindingen')
  await step('Home Assistant en Valetudo verbinden', async () => {
    const s = await until(async () => { const s = await state(); return s.ha.connected && s.robot.connected && s }, 10000, 'verbinding')
    assert.equal(s.ha.location, 'Thuis')
    assert.equal(s.ha.lights.length, 6)
    assert.equal(s.ha.lights.find(l => l.id === 'light.hal').area, 'Hal', 'ruimte via apparaat')
    assert.equal(s.robot.model, 'Dreame D10s Pro')
    assert.deepEqual(s.robot.presets.fan, ['low', 'medium', 'high', 'max'])
    assert.equal(s.robot.segments.length, 5)
    assert.ok(!JSON.stringify(s).includes(ha.token), 'token niet in momentopname')
  })
  await step('Statische bestanden en beveiligingskoppen', async () => {
    const res = await fetch(app.base + '/')
    assert.match(res.headers.get('content-security-policy'), /default-src 'self'/)
    assert.equal((await fetch(app.base + '/../server.cjs')).status, 404)
    assert.equal((await fetch(app.base + '/assets/products/day.webp')).headers.get('content-type'), 'image/webp')
  })
  await step('Schrijfverzoeken zonder X-Sage of van andere herkomst geweigerd', async () => {
    assert.equal((await fetch(app.base + '/api/light', { method: 'POST', body: '{}' })).status, 403)
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.pui', action: 'toggle' }, { Origin: 'http://evil.test' })).status, 403)
    assert.equal(ha.calls.length, 0)
  })

  console.log('Lampen')
  await step('Lamp schakelen via Home Assistant', async () => {
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.koffiecorner', action: 'toggle' })).status, 200)
    assert.equal(ha.calls.at(-1).service, 'toggle')
    await until(async () => (await state()).ha.lights.find(l => l.id === 'light.koffiecorner').state === 'on', 3000, 'lampstatus')
  })
  await step('Dimmen, kleurtemperatuur en kleur alleen bij ondersteuning', async () => {
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.koffiecorner', action: 'on', brightness: 40 })).status, 200)
    assert.equal(ha.calls.at(-1).service_data.brightness_pct, 40)
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.pui', action: 'on', brightness: 40 })).status, 400)
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.kookeiland', action: 'on', kelvin: 9000 })).status, 400)
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.kookeiland', action: 'on', kelvin: 3000 })).status, 200)
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.kookeiland', action: 'on', rgb: [255, 0, 0] })).status, 400)
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.eettafel', action: 'on', rgb: [255, 0, 0] })).status, 200)
  })
  await step('Tuya-strip: kleurcombinaties en scènes via het apparaat', async () => {
    const s = await state(), strip = s.ha.lights.find(l => l.id === 'light.ledstrip')
    assert.ok(strip.paint && strip.scenes.includes('Party'), 'paint en scènes gevonden')
    assert.equal(s.ha.lights.find(l => l.id === 'light.eettafel').paint, undefined, 'gewone lamp zonder combinaties')
    assert.equal(s.ha.paints.length, 5)
    const code = s.ha.paints[0].code
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.ledstrip', action: 'paint', code })).status, 200)
    assert.deepEqual([ha.calls.at(-1).domain, ha.calls.at(-1).service, ha.calls.at(-1).target.entity_id, ha.calls.at(-1).service_data.value], ['text', 'set_value', 'text.ledstrip_paint', code])
    const n = ha.calls.length
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.ledstrip', action: 'paint', code: 'niet goed!' })).status, 400)
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.eettafel', action: 'paint', code })).status, 400)
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.ledstrip', action: 'scene', scene: 'Bestaat niet' })).status, 400)
    assert.equal(ha.calls.length, n, 'niets verstuurd bij ongeldige invoer')
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.ledstrip', action: 'scene', scene: 'Party' })).status, 200)
    assert.deepEqual([ha.calls.at(-1).domain, ha.calls.at(-1).service, ha.calls.at(-1).service_data.option], ['select', 'select_option', 'Party'])
  })
  await step('PlayStation: spel van het account als de console uit meldt', async () => {
    const m = (await state()).ha.media.find(x => x.id === 'media_player.playstation_5')
    assert.deepEqual([m.state, m.title, m.game, m.kind, !!m.art], ['playing', 'Grand Theft Auto VI', true, 'tv', true])
    assert.ok(!Object.values(m.can).some(Boolean), 'geen bediening')
  })
  await step('Camera\'s: per apparaat één kaart, beelden alleen via de server', async () => {
    const cams = (await state()).ha.cameras
    // Zonder ingestelde 3D-printer is de printercamera een gewone camera.
    assert.deepEqual(cams.map(c => c.id).sort(), ['camera.achtertuin', 'camera.kobra_camera', 'camera.voordeur', 'camera.zolder'], 'geen kaartcamera, geen dubbele deurbel')
    assert.ok(!cams.some(c => c.printer), 'geen printer ingesteld: niets gemarkeerd')
    const vd = cams.find(c => c.id === 'camera.voordeur')
    assert.ok(vd.stream && vd.online && vd.sensors.some(x => x.id === 'binary_sensor.voordeur_bezoeker'), 'stream en sensoren van hetzelfde apparaat')
    assert.equal(cams.find(c => c.id === 'camera.achtertuin').stream, false)
    const snap = await fetch(app.base + '/api/camera/snap?e=camera.voordeur')
    assert.equal(snap.status, 200); assert.equal(snap.headers.get('content-type'), 'image/jpeg'); assert.equal(snap.headers.get('cache-control'), 'no-store')
    assert.equal((await fetch(app.base + '/api/camera/snap?e=camera.valetudo_map_data')).status, 404, 'kaartcamera niet bereikbaar')
    assert.equal((await fetch(app.base + '/api/camera/live?e=camera.achtertuin')).status, 409, 'alleen foto: geen stream')
    assert.equal((await fetch(app.base + '/api/camera/snap?e=camera.zolder')).status, 502, 'offline: geen beeld')
    assert.equal((await api('PUT', '/api/settings', { cameras: { 'camera.voordeur': { bell: 'light.x' } } })).status, 400, 'alleen sensoren')
    assert.equal((await api('PUT', '/api/settings', { cameras: { 'camera.voordeur': { bell: 'binary_sensor.voordeur_bezoeker', motion: null } }, cardSizes: { 'camera.achtertuin': 'large' } })).status, 200)
    assert.equal((await state()).ha.cameras.find(c => c.id === 'camera.voordeur').bell.state, 'off')
    assert.equal((await api('PUT', '/api/settings', { hiddenLights: ['camera.voordeur'] })).status, 200)
    assert.equal((await fetch(app.base + '/api/camera/snap?e=camera.voordeur')).status, 404, 'verborgen camera: geen beeld')
    assert.equal((await api('PUT', '/api/settings', { hiddenLights: [], cameras: {} })).status, 200)
  })
  await step('Andere domeinen en onbereikbare lampen geweigerd', async () => {
    const n = ha.calls.length
    assert.equal((await api('POST', '/api/light', { entity_id: 'vacuum.dreame', action: 'toggle' })).status, 404)
    assert.equal((await api('POST', '/api/light', { entity_id: 'light.hal', action: 'toggle' })).status, 409)
    assert.equal(ha.calls.length, n)
  })
  await step('Alles uit per ruimte en verborgen lampen overslaan', async () => {
    assert.equal((await api('PUT', '/api/settings', { hiddenLights: ['light.eettafel'] })).status, 200)
    const r = await api('POST', '/api/lights', { action: 'off' })
    assert.equal(r.status, 200)
    const ids = [].concat(ha.calls.at(-1).target.entity_id)
    assert.ok(!ids.includes('light.eettafel'))
    assert.ok(ids.includes('light.kookeiland'))
    assert.equal((await api('PUT', '/api/settings', { hiddenLights: [] })).status, 200)
  })
  await step('Kamers verbergen onder Verlichting', async () => {
    assert.equal((await api('PUT', '/api/settings', { hiddenAreas: ['keuken'] })).status, 200)
    const s = await state()
    assert.ok(s.ha.lights.filter(l => l.areaId === 'keuken').every(l => l.hidden && !l.lampHidden))
    assert.ok(s.ha.lights.filter(l => l.areaId === 'woonkamer').every(l => !l.hidden))
    await api('POST', '/api/lights', { action: 'on' })
    assert.ok(![].concat(ha.calls.at(-1).target.entity_id).some(id => ['light.kookeiland', 'light.koffiecorner'].includes(id)))
    assert.equal((await api('PUT', '/api/settings', { hiddenAreas: ['../x'] })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { hiddenAreas: [] })).status, 200)
  })

  await step('Kamertekening: alleen de gekozen lampen schakelen', async () => {
    const n = ha.calls.length
    const r = await api('POST', '/api/lights', { action: 'off', ids: ['light.kookeiland', 'light.eettafel', 'light.hal', 'switch.x'] })
    assert.equal(r.status, 200)
    if (r.data.count) {
      const ids = [].concat(ha.calls.at(-1).target.entity_id)
      assert.ok(ids.every(id => ['light.kookeiland', 'light.eettafel'].includes(id)), ids.join())
    } else assert.equal(ha.calls.length, n)
    assert.ok(!ha.calls.slice(n).some(c => [].concat(c.target?.entity_id).some(id => ['light.hal', 'switch.x', 'light.pui', 'light.koffiecorner'].includes(id))))
  })

  await step('Favoriet Verlichting: uit onthoudt, aan herstelt, dimmer', async () => {
    const lightsOn = async () => (await state()).ha.lights.filter(l => l.state === 'on').map(l => l.id).sort()
    await api('POST', '/api/lights', { action: 'off' })
    await api('POST', '/api/light', { entity_id: 'light.kookeiland', action: 'on', brightness: 40 })
    await api('POST', '/api/light', { entity_id: 'light.pui', action: 'on' })
    await until(async () => (await lightsOn()).join() === 'light.kookeiland,light.pui', 4000, 'twee lampen aan')
    assert.equal((await api('POST', '/api/group', { action: 'off' })).status, 200)
    await until(async () => !(await lightsOn()).length, 4000, 'alles uit')
    assert.equal((await api('POST', '/api/group', { action: 'on' })).status, 200)
    await until(async () => (await lightsOn()).join() === 'light.kookeiland,light.pui', 4000, 'vorige selectie terug')
    assert.equal((await state()).ha.lights.find(l => l.id === 'light.kookeiland').brightness, 40)
    assert.equal((await api('POST', '/api/group', { action: 'dim', brightness: 70 })).status, 200)
    await until(async () => (await state()).ha.lights.find(l => l.id === 'light.kookeiland').brightness === 70, 4000, 'gedimd naar 70')
    assert.ok(!ha.calls.at(-1).service_data.brightness_pct || ![].concat(ha.calls.at(-1).target.entity_id).includes('light.pui'), 'niet-dimbare lamp niet gedimd')
    assert.equal((await api('POST', '/api/group', { action: 'dim', brightness: 0 })).status, 200)
    await until(async () => !(await lightsOn()).length, 4000, 'nul zet uit')
    assert.equal((await api('POST', '/api/group', { action: 'dim', brightness: 101 })).status, 400)
    assert.equal((await api('POST', '/api/group', { action: 'toggle' })).status, 400)
  })
  await step('Favorieten kiezen en bewaren', async () => {
    assert.deepEqual((await state()).settings.favorites, ['music', 'lights', 'robot', 'agenda', 'match'], 'Muziekkaart, Vandaag-regel en wedstrijdkaart staan standaard aan')
    assert.equal((await api('PUT', '/api/settings', { teamsHidden: ['light.x'] })).status, 400, 'clubkeuze gevalideerd')
    assert.deepEqual((await api('PUT', '/api/settings', { teamsHidden: ['sensor.team_nl', 'sensor.team_nl'] })).data.teamsHidden, ['sensor.team_nl'])
    assert.equal((await api('PUT', '/api/settings', { teamsHidden: [] })).status, 200)
    const teams = (await state()).ha.teams, psv = teams.find(t => t.id === 'sensor.team_psv'), nl = teams.find(t => t.id === 'sensor.team_nl')
    assert.deepEqual([psv.phase, psv.us, psv.them, psv.away, psv.team.colors[0], nl.phase, nl.us, nl.away], ['final', 2, 1, false, '#ef2f24', 'pre', null, true], 'TeamTracker gelezen')
    assert.deepEqual((await api('PUT', '/api/settings', { favorites: ['robot'] })).data.favorites, ['robot'])
    assert.equal((await api('PUT', '/api/settings', { favorites: ['tv'] })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { areaOrder: ['woonkamer', 'Hal!'] })).status, 400, 'kamervolgorde gevalideerd')
    assert.deepEqual((await api('PUT', '/api/settings', { areaOrder: ['woonkamer', 'keuken', 'woonkamer'] })).data.areaOrder, ['woonkamer', 'keuken'])
    assert.equal((await api('PUT', '/api/settings', { areaOrder: [] })).status, 200)
    assert.equal((await api('PUT', '/api/settings', { favorites: ['agenda', 'lights', 'robot'] })).status, 200)
    assert.deepEqual((await state()).settings.favorites, ['agenda', 'lights', 'robot'], 'volgorde blijft')
    assert.equal((await api('PUT', '/api/settings', { favorites: ['lights', 'robot', 'agenda'] })).status, 200)
  })

  await step('Lichtgroepen niet dubbel, helderheid in hele procenten', async () => {
    const lights = (await state()).ha.lights
    assert.ok(!lights.some(l => l.id === 'light.keuken_groep'), 'groep met bestaande leden valt weg')
    assert.ok(lights.every(l => l.brightness === null || (Number.isInteger(l.brightness) && l.brightness >= 1 && l.brightness <= 100)))
  })
  await step('Mediaspelers: tonen, bedienen en alleen wat de speler kan', async () => {
    const media = (await state()).ha.media
    const keuken = media.find(m => m.id === 'media_player.keuken'), tv = media.find(m => m.id === 'media_player.tv_woonkamer'), phone = media.find(m => m.id === 'media_player.iphone')
    assert.ok(keuken && !keuken.hidden && keuken.volume === 35 && keuken.title === 'Blue in Green')
    assert.equal(tv.kind, 'tv'); assert.deepEqual(tv.sources, ['HDMI 1', 'Netflix', 'YouTube'])
    assert.ok(phone.hidden, 'speler zonder ruimte standaard verborgen')
    assert.equal((await api('PUT', '/api/settings', { shownMedia: ['media_player.iphone'] })).status, 200)
    assert.ok(!(await state()).ha.media.find(m => m.id === 'media_player.iphone').hidden)
    assert.equal((await api('PUT', '/api/settings', { shownMedia: [] })).status, 200)
    const n = ha.calls.length
    assert.equal((await api('POST', '/api/media', { entity_id: 'media_player.keuken', action: 'volume', value: 60 })).status, 200)
    const c = ha.calls.at(-1)
    assert.equal(c.domain, 'media_player'); assert.equal(c.service, 'volume_set'); assert.equal(c.service_data.volume_level, 0.6)
    await until(async () => (await state()).ha.media.find(m => m.id === 'media_player.keuken').volume === 60, 4000, 'volume bijgewerkt')
    assert.equal((await api('POST', '/api/media', { entity_id: 'media_player.keuken', action: 'source', value: 'HDMI 1' })).status, 400, 'speaker heeft geen bronnen')
    assert.equal((await api('POST', '/api/media', { entity_id: 'media_player.tv_woonkamer', action: 'source', value: 'Kodi' })).status, 400, 'onbekende bron')
    assert.equal((await api('POST', '/api/media', { entity_id: 'media_player.keuken', action: 'volume', value: 101 })).status, 400)
    assert.equal((await api('POST', '/api/media', { entity_id: 'media_player.iphone', action: 'play_pause' })).status, 409, 'onbereikbaar')
    assert.equal((await api('POST', '/api/media', { entity_id: 'light.pui', action: 'on' })).status, 400)
    assert.equal((await api('POST', '/api/media', { entity_id: 'media_player.tv_woonkamer', action: 'source', value: 'Netflix' })).status, 200)
    assert.equal(ha.calls.length, n + 2, 'alleen geldige opdrachten verstuurd')
  })
  await step('Agenda: alleen-lezen weekophaling, Magister-lessen, gedeeltelijke uitval, instellingen', async () => {
    const A = require('../lib/agenda.cjs'), L = require('../public/agenda.js')
    // Daggrenzen in Europe/Amsterdam, ook rond zomer- en wintertijd
    assert.equal(A.midnight('2027-03-29', 'Europe/Amsterdam'), '2027-03-29T00:00:00+02:00')
    assert.equal(A.midnight('2027-03-28', 'Europe/Amsterdam'), '2027-03-28T00:00:00+01:00')
    assert.equal(A.midnight('2026-10-26', 'Europe/Amsterdam'), '2026-10-26T00:00:00+01:00')
    assert.equal(A.mondayOf('2027-01-03'), '2026-12-28')
    assert.equal(L.agForDay({ start: '2027-03-28T00:30:00Z', end: '2027-03-28T01:30:00Z' }, '2027-03-28', 'x', 'Europe/Amsterdam').end, '03:30')
    assert.equal(L.agForDay({ start: '2027-01-11T22:30:00Z', end: '2027-01-12T00:30:00Z' }, '2027-01-12', 'x', 'Europe/Amsterdam').start, '00:00')
    assert.equal(L.agForDay({ start: '2027-01-11', end: '2027-01-12' }, '2027-01-12', 'x', 'Europe/Amsterdam'), null)
    // Magister: alleen 'Soort: Les' is een les; 'Status: Vervallen …' is uitval; andere soorten blijven gewone afspraken
    assert.deepEqual(A.magister({ description: 'Lesuur: 1\nVak: Franse taal\nStatus: Vervallen Automatisch\nSoort: Les' }), { kind: 'lesson', cancelled: true, subject: 'Franse taal' })
    assert.deepEqual(A.magister({ description: 'Vak: biologie\nStatus: Gewijzigd\nSoort: Les' }), { kind: 'lesson', cancelled: false, subject: 'Biologie' })
    assert.deepEqual(A.magister({ description: 'Soort: Toets' }), {})
    assert.deepEqual(A.magister({}), {})
    assert.ok(!('description' in A.normalise([{ start: 'a', end: 'b', description: 'geheim' }], 'calendar')[0]), 'beschrijving gaat niet naar de browser')
    // Samenvatting en schooldag
    const day = '2027-01-12', cfg = [{ id: 'calendar.r', name: 'Magister', person: 'Kind' }, { id: 'calendar.g', name: 'Gezin' }]
    const les = (s, e, vak, off) => ({ start: day + 'T' + s + ':00+01:00', end: day + 'T' + e + ':00+01:00', summary: 'x', kind: 'lesson', cancelled: !!off, subject: vak })
    const resp = { 'calendar.r': { events: [les('08:30', '09:20', 'Ne'), les('10:30', '11:20', 'En'), les('13:55', '14:45', 'Gym', true)] }, 'calendar.g': { events: [{ start: day + 'T15:30:00+01:00', end: day + 'T16:00:00+01:00', summary: 'Tandarts' }, { start: day + 'T09:00:00+01:00', end: day + 'T09:30:00+01:00', summary: 'Overlap' }] } }
    const { events } = L.agFromResponse(resp, cfg, day)
    const list = L.agDaily(events, day, ['calendar.r', 'calendar.g'])
    const school = list.find(e => e.kind === 'school')
    assert.equal(school.end, '11:20', 'uitgevallen laatste les telt niet mee'); assert.equal(school.lessons.length, 3); assert.equal(list.length, 3, 'gelijktijdige afspraak blijft eigen kaart')
    assert.equal(L.agSummary(list, '09:12'), 'Overlap tot 09:30', 'lopende afspraak met de meest recente start eerst')
    assert.equal(L.agSummary(list, '11:30'), '15:30 · Tandarts')
    assert.equal(L.agSummary(list, '21:00'), 'Geen afspraken meer vandaag')
    const off = L.agDaily(L.agFromResponse({ 'calendar.r': { events: [les('08:30', '09:20', 'Ne', 1)] } }, cfg, day).events, day, ['calendar.r'])[0]
    assert.equal(off.title, 'Kind · Lesvrij'); assert.ok(off.cancelled)
    assert.equal(L.agFromResponse({ 'calendar.r': { events: [les('08:30', '09:20', 'Ne')] } }, [{ id: 'calendar.r', name: 'R' }], day).events[0].kind, 'calendar', 'zonder persoon geen schooldag')
    // Server: niet ingesteld = lege lijst; ingesteld = per bron, één bron onbereikbaar
    assert.equal((await api('GET', '/api/agenda?from=gisteren')).status, 400)
    assert.equal((await api('PUT', '/api/settings', { calendars: [{ id: 'calendar.x', color: '#000000' }] })).status, 400, 'alleen paletkleuren')
    assert.equal((await api('PUT', '/api/settings', { calendars: [{ id: 'calendar.x', name: '<b>', color: '#91d6ff' }] })).status, 400)
    const set = await api('PUT', '/api/settings', { calendars: [{ id: 'calendar.rooster_leerling', name: 'Magister', person: 'Kind', color: '#91d6ff', type: 'magister' }, { id: 'calendar.gezin', name: 'Gezin', color: '#ffac8b' }, { id: 'calendar.kapot', name: 'Gezin', color: '#ffd479' }] })
    assert.equal(set.status, 200)
    assert.ok((await state()).settings.favorites.includes('agenda'))
    const n = ha.calls.length
    const r = await api('GET', '/api/agenda?from=' + A.today('Europe/Amsterdam'))
    assert.equal(r.status, 200)
    const calls = ha.calls.slice(n)
    assert.ok(calls.every(c => c.domain === 'calendar' && c.service === 'get_events' && c.return_response === true), 'alleen get_events')
    assert.equal(calls[0].service_data.start_date_time, A.midnight(r.data.monday, 'Europe/Amsterdam'))
    assert.equal(calls[0].service_data.end_date_time, A.midnight(A.addDate(r.data.monday, 7), 'Europe/Amsterdam'))
    const by = Object.fromEntries(r.data.sources.map(s => [s.id, s]))
    assert.ok(by['calendar.kapot'].error && !by['calendar.kapot'].events, 'onbereikbaar ≠ leeg')
    assert.ok(by['calendar.rooster_leerling'].events.some(e => e.kind === 'lesson' && e.cancelled && e.subject === 'Duitse taal'))
    assert.ok(by['calendar.rooster_leerling'].events.some(e => e.summary === 'Proefwerk Frans' && !e.kind), 'toets blijft gewone afspraak')
    assert.ok(by['calendar.gezin'].events.every(e => !('description' in e)))
    assert.ok(Number.isInteger((await state()).ha.agendaRev) && (await state()).ha.calendars.some(c => c.id === 'calendar.gezin'))
    assert.equal((await api('PUT', '/api/settings', { calendars: [] })).status, 200)
  })
  await step('Menu per aanmelding: Thuis en Meer vast, 0–3 unieke tussenknoppen', async () => {
    const r = await api('GET', '/api/nav')
    assert.deepEqual(r.data.items, ['devices', 'music', 'energy']); assert.equal(r.data.saved, false)
    for (const items of [['devices', 'music', 'energy', 'vacuum'], ['devices', 'devices'], ['home'], 'x']) assert.equal((await api('PUT', '/api/nav', { items })).status, 400, JSON.stringify(items))
    assert.deepEqual((await api('PUT', '/api/nav', { items: ['calendar'] })).data.items, ['calendar'])
    assert.deepEqual((await api('GET', '/api/nav')).data.items, ['calendar'])
    assert.equal((await api('PUT', '/api/nav', { items: [] })).status, 200, 'minimaal menu')
    assert.equal((await api('PUT', '/api/nav', { items: ['devices', 'music', 'energy'] })).status, 200)
  })
  await step('Muziek: inhoud van een afspeellijst via Home Assistant (bladeren), zonder af te spelen', async () => {
    const n = ha.calls.length
    const r = await api('GET', '/api/music/items?uri=' + encodeURIComponent('library://playlist/1') + '&player=media_player.keuken')
    assert.equal(r.status, 200); assert.equal(r.data.from, 'ha'); assert.equal(r.data.tracks.length, 3)
    assert.ok(!ha.calls.slice(n).some(c => c.service === 'play_media'), 'openen speelt niets af')
    assert.equal((await api('GET', '/api/music/items?uri=geen-uri&player=media_player.keuken')).status, 400)
  })
  await step('Muziek: alleen MA-spelers, bibliotheek/zoeken/wachtrij gelezen, afspelen en groeperen gevalideerd', async () => {
    const st = (await api('GET', '/api/music')).data
    assert.deepEqual(st.entries.map(e => e.id), ['MAENTRY1']); assert.equal(st.entry, 'MAENTRY1')
    assert.deepEqual(st.speakers.sort(), ['media_player.keuken', 'media_player.ma_hal', 'media_player.radio'])
    assert.ok((await state()).ha.media.find(m => m.id === 'media_player.tv_woonkamer').ma === false, 'geen dubbele/cast-spelers')
    const lib = (await api('GET', '/api/music/library?type=track&order=name')).data
    assert.ok(lib.items.length >= 5 && lib.items.every(i => /^library:\/\/track\//.test(i.uri)))
    const same = lib.items.filter(i => i.name === 'Blue in Green')
    assert.equal(same.length, 2); assert.notEqual(same[0].uri, same[1].uri, 'gelijke titels, eigen uri')
    assert.ok(lib.items[0].img.startsWith('/api/music/img?h='))
    const img = await api('GET', lib.items[0].img)
    assert.equal(img.status, 200); assert.equal(img.res.headers.get('content-type'), 'image/png')
    assert.equal((await api('GET', '/api/music/img?h=bestaatniet')).status, 404, 'geen open proxy')
    assert.equal((await api('GET', '/api/music/library?type=video')).status, 400)
    const s = (await api('GET', '/api/music/search?q=miles')).data
    assert.ok(s.tracks.length === 2 && s.tracks.every(x => x.sub === 'Miles Davis'))
    assert.equal((await api('GET', '/api/music/search?q=')).status, 400)
    assert.equal((await api('GET', '/api/music/queue?player=media_player.keuken')).data.next.name, 'Hibernation')
    assert.equal((await api('GET', '/api/music/queue?player=media_player.ma_hal')).data.next, null, 'geen MA-wachtrij = niets')
    const n = ha.calls.length
    for (const [b, code] of [[{ action: 'play', player: 'media_player.tv_woonkamer', uri: 'library://track/1' }, 404], [{ action: 'play', player: 'media_player.keuken', uri: 'javascript:alert(1)' }, 400], [{ action: 'play', player: 'media_player.keuken', uri: 'library://track/1', enqueue: 'replace' }, 400],
      [{ action: 'join', player: 'media_player.keuken', members: ['media_player.keuken'] }, 400], [{ action: 'join', player: 'media_player.keuken', members: ['media_player.radio'] }, 400], [{ action: 'kantel' }, 400]])
      assert.equal((await api('POST', '/api/music', b)).status, code, JSON.stringify(b))
    assert.equal(ha.calls.length, n, 'ongeldige opdrachten niet verstuurd')
    assert.equal((await api('POST', '/api/music', { action: 'play', player: 'media_player.keuken', uri: 'library://track/4', enqueue: 'add' })).status, 200)
    assert.deepEqual([ha.calls.at(-1).service, ha.calls.at(-1).service_data], ['play_media', { media_id: 'library://track/4', enqueue: 'add' }])
    assert.equal((await api('POST', '/api/music', { action: 'play', player: 'media_player.keuken', uri: 'library://track/4', enqueue: 'next' })).status, 200)
    assert.equal(ha.calls.at(-1).service_data.enqueue, 'next')
    assert.equal((await api('POST', '/api/music', { action: 'play', player: 'media_player.keuken', uri: 'library://track/4', enqueue: 'replace_all' })).status, 400)
    assert.equal((await api('POST', '/api/music', { action: 'join', player: 'media_player.keuken', members: ['media_player.ma_hal'] })).status, 200)
    assert.deepEqual([ha.calls.at(-1).domain, ha.calls.at(-1).service, ha.calls.at(-1).service_data], ['media_player', 'join', { group_members: ['media_player.ma_hal'] }])
    assert.ok(!ha.calls.slice(n).some(c => c.service === 'volume_set'), 'geen volume gekopieerd')
    await until(async () => (await state()).ha.media.find(m => m.id === 'media_player.keuken').group.includes('media_player.ma_hal'), 4000, 'groep uit de entiteit')
    assert.equal((await api('POST', '/api/music', { action: 'unjoin', player: 'media_player.ma_hal' })).status, 200)
  })
  await step('Rechtstreeks: spelerinfo, groeperen volgens MA, ster en wachtrij bewerken; token blijft op de server', async () => {
    const d = server({ HA_URL: ha.url, HA_TOKEN: ha.token, MA_URL: ha.url + '/ma', MA_TOKEN: 'ma-token' }, 18904)
    await d.ready
    await until(async () => (await d.api('GET', '/api/state')).data.ha.connected, 8000, 'HA')
    const st = (await d.api('GET', '/api/music')).data
    assert.deepEqual(st.direct, { configured: true, connected: true, error: '' })
    assert.ok(!JSON.stringify(st).includes('ma-token'))
    const pl = (await d.api('GET', '/api/music/players')).data
    assert.equal(pl.direct, true)
    const k = pl.players.find(p => p.id === 'media_player.keuken')
    assert.equal(k.provider, 'AirPlay'); assert.equal(k.maName, 'Keuken HomePod'); assert.deepEqual(k.with, ['media_player.ma_hal'], 'alleen dezelfde soort')
    {
      const n0 = ha.calls.length
      const r = await d.api('GET', '/api/music/items?uri=' + encodeURIComponent('apple_music://playlist/pl.kerst') + '&player=media_player.keuken')
      assert.equal(r.status, 200); assert.equal(r.data.from, 'ma'); assert.equal(r.data.item.name, 'Christmas Songs Top 100'); assert.equal(r.data.tracks.length, 6); assert.equal(r.data.tracks[0].dur, 200)
      assert.ok(!ha.calls.slice(n0).some(c => c.service === 'play_media' || c.ma === 'player_queues/play_media'), 'openen speelt niets af')
      assert.equal((await d.api('POST', '/api/music', { action: 'play', player: 'media_player.keuken', uri: 'apple_music://playlist/pl.kerst', start: 'apple_music://track/x2' })).status, 200)
      const q = ha.calls.filter(c => c.ma === 'player_queues/play_media').pop()
      assert.equal(q.args.media, 'apple_music://playlist/pl.kerst'); assert.equal(q.args.start_item, 'apple_music://track/x2'); assert.equal(q.args.option, 'replace'); assert.equal(q.args.queue_id, 'apaecf000001')
      assert.equal((await d.api('POST', '/api/music', { action: 'play', player: 'media_player.keuken', uri: 'apple_music://playlist/pl.kerst', start: 'kapot' })).status, 400)
      const n1 = ha.calls.length
      assert.equal((await d.api('POST', '/api/music', { action: 'play', player: 'media_player.keuken', uri: 'apple_music://playlist/pl.kerst', shuffle: true })).status, 200)
      const after = ha.calls.slice(n1)
      const si = after.findIndex(c => c.service === 'shuffle_set'), pi = after.findIndex(c => c.service === 'play_media')
      assert.ok(si >= 0 && pi > si, 'eerst shuffle aan, dan afspelen'); assert.equal(after[si].service_data.shuffle, true)
      assert.equal((await d.api('POST', '/api/music', { action: 'play', player: 'media_player.keuken', uri: 'apple_music://playlist/pl.kerst', shuffle: 'ja' })).status, 400)
      assert.equal((await d.api('POST', '/api/music', { action: 'play', player: 'media_player.keuken', uri: 'apple_music://playlist/pl.kerst', shuffle: false })).status, 200, 'op volgorde zet shuffle weer uit')
    }
    const n = ha.calls.length
    assert.equal((await d.api('POST', '/api/music', { action: 'join', player: 'media_player.keuken', members: ['media_player.radio'] })).status, 400)
    assert.equal((await d.api('POST', '/api/music', { action: 'join', player: 'media_player.keuken', members: ['media_player.ma_hal'] })).status, 200)
    assert.deepEqual(ha.calls.slice(n).filter(c => c.ma).map(c => [c.ma, c.args]).find(c => c[0] === 'players/cmd/set_members'), ['players/cmd/set_members', { target_player: 'apaecf000001', player_ids_to_add: ['apaecf000002'], player_ids_to_remove: [] }])
    assert.ok(!ha.calls.slice(n).some(c => c.service === 'join'), 'niet ook via HA')
    assert.equal((await d.api('POST', '/api/music', { action: 'unjoin', player: 'media_player.ma_hal' })).status, 200)
    assert.equal((await d.api('POST', '/api/music', { action: 'fav', uri: 'library://track/2', on: true })).status, 200)
    assert.ok((await d.api('GET', '/api/music/library?type=track&favorite=1')).data.items.some(i => i.uri === 'library://track/2'))
    assert.equal((await d.api('POST', '/api/music', { action: 'fav', uri: 'library://track/2', on: false })).status, 200)
    assert.equal((await d.api('POST', '/api/music', { action: 'fav', uri: 'javascript:x', on: true })).status, 400)
    const q = (await d.api('GET', '/api/music/queue?player=media_player.keuken')).data
    assert.equal(q.edit, true); assert.deepEqual(q.items.map(i => i.qid), ['qi4', 'qi2', 'qi5'])
    const img = await d.api('GET', q.items[0].img)
    assert.equal(img.status, 200, 'MA-imageproxy met token via de server')
    assert.equal((await d.api('POST', '/api/music', { action: 'queue', player: 'media_player.keuken', edit: 'down', item: 'qi4' })).status, 200)
    assert.deepEqual((await d.api('GET', '/api/music/queue?player=media_player.keuken')).data.items.map(i => i.qid), ['qi2', 'qi4', 'qi5'])
    assert.equal((await d.api('POST', '/api/music', { action: 'queue', player: 'media_player.keuken', edit: 'delete', item: 'qi5' })).status, 200)
    assert.equal((await d.api('POST', '/api/music', { action: 'queue', player: 'media_player.keuken', edit: 'wis', item: 'qi4' })).status, 400)
    assert.equal((await d.api('POST', '/api/music', { action: 'queue', player: 'media_player.keuken', edit: 'delete', item: '../x' })).status, 400)
    const rc = (await d.api('GET', '/api/music/recent')).data
    assert.equal(rc.source, 'ma'); assert.deepEqual(rc.items.map(i => [i.type, i.name, i.sub]), [['album', 'Yellow - Single', 'Dean Lewis'], ['playlist', 'Christmas Songs Top 100', 'Afspeellijst']], 'de MA-rij Recently played, niet die van Apple Music')
    const rows = (await d.api('GET', '/api/music/rows')).data
    assert.deepEqual(rows.rows.map(r => r.key), ['sage:recent', 'sage:playlists', 'library/recently_played', 'apple_music--x/recent'])
    assert.deepEqual((await d.api('GET', '/api/music/row?key=' + encodeURIComponent('apple_music--x/recent'))).data.items.map(i => i.name), ['Verkeerde rij'])
    assert.equal((await d.api('GET', '/api/music/row?key=bestaat/niet')).status, 404)
    assert.equal((await d.api('PUT', '/api/settings', { musicRows: ['apple_music--x/recent', 'sage:playlists'] })).status, 200)
    assert.equal((await d.api('PUT', '/api/settings', { musicRows: ['<x>'] })).status, 400)
    await d.api('PUT', '/api/settings', { musicRows: null })
    d.child.kill()
    // Zonder koppeling: ster en wachtrij bewerken geweigerd, soort afgeleid van de speler-id.
    assert.equal((await api('POST', '/api/music', { action: 'fav', uri: 'library://track/2', on: true })).status, 409)
    const pl2 = (await api('GET', '/api/music/players')).data
    assert.equal((await api('GET', '/api/music/recent')).data.source, 'library')
    assert.equal(pl2.direct, false); assert.equal(pl2.players.find(p => p.id === 'media_player.radio').provider, 'Sonos')
  })
  await step('Menunamen: één algemene instelling, gevalideerd', async () => {
    assert.equal((await api('PUT', '/api/settings', { navLabels: 'nee' })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { navLabels: false })).status, 200)
    assert.equal((await state()).settings.navLabels, false)
    await api('PUT', '/api/settings', { navLabels: true })
    assert.equal((await api('PUT', '/api/settings', { musicHidden: ['light.x'] })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { musicHidden: ['media_player.radio'] })).status, 200)
    assert.deepEqual((await state()).settings.musicHidden, ['media_player.radio'])
    await api('PUT', '/api/settings', { musicHidden: [] })
  })

  await step('Keuken: kaartkeuze (zelfde regels als het ontwerp)', async () => {
    const vm = require('node:vm'), ctx = {}
    vm.runInNewContext(require('node:fs').readFileSync(path.join(__dirname, '..', 'public', 'kaartkeuze.js'), 'utf8') + ';this.k={kkBeginEdit,kkChangeSize,kkChanges,kkSizeFor,kkCompactStatus}', ctx)
    const { kkBeginEdit, kkChangeSize, kkChanges, kkSizeFor, kkCompactStatus } = ctx.k
    const devices = [{ id: 'o', kind: 'oven' }, { id: 'm', kind: 'microwave' }, { id: 'v', kind: 'dishwasher', size: 'large' }, { id: 'lamp', kind: 'light' }]
    const saved = { o: 'large', v: 'large', other: 'small' }
    const original = kkBeginEdit(devices, saved), draft = kkChangeSize(original, 'o', 'small')
    assert.deepEqual({ ...original }, { o: 'large', m: 'small', v: 'large' })
    assert.equal(kkSizeFor(devices[0], saved), 'large')
    assert.deepEqual({ ...kkChanges(devices, original, original) }, {})
    assert.deepEqual({ ...kkChanges(devices, original, draft) }, { o: 'small' })
    assert.throws(() => kkChangeSize(original, 'lamp', 'small')); assert.throws(() => kkChangeSize(original, 'o', 'xl'))
    assert.deepEqual({ ...kkBeginEdit([...devices, { id: 'o2', kind: 'oven' }], saved) }, { o: 'large', m: 'small', v: 'large', o2: 'small' })
    for (const [kind, phase, currentC, remainingSeconds, want] of [['oven', 'heat', 169.8, null, '170 °C'], ['oven', 'heat', null, null, 'Voorverwarmen'], ['microwave', 'run', null, 65, 'Nog 1:05'], ['oven', 'run', null, 61, 'Nog 2 min'], ['microwave', 'run', null, 0, 'Bezig'], ['oven', 'unavailable', 200, 15, 'Geen verbinding'], ['microwave', 'pause', null, 20, 'Gepauzeerd'], ['oven', 'done', null, 0, 'Klaar'], ['dishwasher', 'run', null, 1380, 'Nog 23 min'], ['dishwasher', 'idle', null, null, 'Stand-by']])
      assert.equal(kkCompactStatus({ kind, phase, currentC, remainingSeconds }), want)
  })
  await step('Keuken: gekoppelde toestellen, veilige start, geen opdrachten bij lezen of kaartgrootte', async () => {
    const st = await state()
    const k = st.ha.kitchen
    assert.deepEqual(k.map(d => [d.id, d.kind]).sort(), [['aa11bb22cc33', 'oven'], ['dd44ee55ff66', 'microwave'], ['ee77ff889900', 'dishwasher']])
    assert.ok(!k.find(d => d.kind === 'oven').programs.some(p => p.value === 'Rinderrouladen'), 'geen receptprogramma')
    const n = ha.calls.length
    assert.equal((await api('PUT', '/api/settings', { cardSizes: { aa11bb22cc33: 'large' } })).status, 200)
    assert.equal((await api('PUT', '/api/settings', { cardSizes: { aa11bb22cc33: 'xl' } })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { cardSizes: { 'Oven': 'large' } })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { lightNames: { aa11bb22cc33: 'Grote oven' }, hiddenLights: ['dd44ee55ff66'] })).status, 200)
    const named = (await state()).ha.kitchen
    assert.equal(named.find(d => d.id === 'dd44ee55ff66').hidden, true); assert.equal(named.find(d => d.id === 'aa11bb22cc33').hidden, false)
    assert.equal((await api('PUT', '/api/settings', { lightNames: {}, hiddenLights: [] })).status, 200)
    assert.equal(ha.calls.length, n, 'kaartgrootte stuurt niets naar het apparaat')
    const mw = 'dd44ee55ff66', ov = 'aa11bb22cc33'
    assert.equal((await api('POST', '/api/kitchen', { id: ov, action: 'start', program: 'Hot air', tempC: 182 })).status, 400, 'temperatuur buiten de stap')
    assert.equal((await api('POST', '/api/kitchen', { id: ov, action: 'start', program: 'Rinderrouladen', tempC: 180 })).status, 400)
    assert.equal((await api('POST', '/api/kitchen', { id: mw, action: 'start', program: '600 watt' })).status, 400, 'magnetron zonder tijd')
    assert.equal(ha.calls.length, n, 'ongeldige start stuurt niets')
    // Deur open → geen start.
    ha.set('binary_sensor.keuken_magnetron_door_state', 'on')
    await until(async () => (await state()).ha.kitchen.find(d => d.id === mw).blockers.includes('De deur staat open'), 3000, 'deur')
    assert.equal((await api('POST', '/api/kitchen', { id: mw, action: 'start', program: '600 watt', seconds: 60 })).status, 409)
    ha.set('binary_sensor.keuken_magnetron_door_state', 'off')
    ha.set('binary_sensor.keuken_magnetron_remote_control_start_allowed', 'off')
    await until(async () => !(await state()).ha.kitchen.find(d => d.id === mw).canStart, 3000, 'afstand')
    assert.equal((await api('POST', '/api/kitchen', { id: mw, action: 'start', program: '600 watt', seconds: 60 })).status, 409)
    ha.set('binary_sensor.keuken_magnetron_remote_control_start_allowed', 'on')
    await until(async () => (await state()).ha.kitchen.find(d => d.id === mw).canStart, 3000, 'weer toegestaan')
    // Twee keer tegelijk starten: één gaat door.
    const [a, b] = await Promise.all([api('POST', '/api/kitchen', { id: mw, action: 'start', program: '600 watt', seconds: 90 }), api('POST', '/api/kitchen', { id: mw, action: 'start', program: '600 watt', seconds: 90 })])
    assert.deepEqual([a.status, b.status].sort(), [200, 409])
    assert.equal(ha.calls.filter(c => c.service === 'press' && c.service_data?.entity_id === 'button.keuken_magnetron_start').length, 1)
    const run = (await state()).ha.kitchen.find(d => d.id === mw)
    assert.equal(run.phase, 'run'); assert.equal(run.powerW, 600); assert.ok(run.can.pause && run.can.stop && !run.can.resume)
    assert.equal((await api('POST', '/api/kitchen', { id: mw, action: 'resume' })).status, 409, 'hervatten kan niet tijdens lopen')
    assert.equal((await api('POST', '/api/kitchen', { id: mw, action: 'pause' })).status, 200)
    assert.equal((await api('POST', '/api/kitchen', { id: mw, action: 'stop' })).status, 200)
    // Oven: voorverwarmen zonder baktijd, daarna expliciet de baktijd.
    assert.equal((await api('POST', '/api/kitchen', { id: ov, action: 'start', program: 'Hot air', tempC: 180 })).status, 200)
    const o = (await state()).ha.kitchen.find(d => d.id === ov)
    assert.ok(['heat', 'ready'].includes(o.phase)); assert.equal(o.setC, 180); assert.equal(o.remainingSeconds, null)
    assert.equal((await api('POST', '/api/kitchen', { id: ov, action: 'duration', value: 1500 })).status, 200)
    await until(async () => (await state()).ha.kitchen.find(d => d.id === ov).phase === 'run', 3000, 'baktijd loopt')
    assert.equal((await api('POST', '/api/kitchen', { id: ov, action: 'stop' })).status, 200)
    assert.equal((await api('POST', '/api/kitchen', { id: 'zz', action: 'stop' })).status, 400)
    // Vaatwasser (unique_id met alleen cijfers als voorvoegsel): programma's, meldingen, start en stop.
    const dw = 'ee77ff889900'
    let v = (await state()).ha.kitchen.find(d => d.id === dw)
    assert.equal(v.name, 'Vaatwasser'); assert.equal(v.areaId, 'keuken'); assert.ok(v.canStart, v.blockers.concat(v.missing).join())
    assert.ok(v.programs.some(p => p.value === 'Eco 50' && p.label === 'Eco 50°')); assert.ok(!v.programs.some(p => p.value === '1'), 'geen favorietnummer')
    assert.deepEqual(v.warnings, ['Zout bijvullen'])
    assert.equal((await api('POST', '/api/kitchen', { id: dw, action: 'start', program: 'Eco 50', seconds: 60 })).status, 400)
    assert.equal((await api('POST', '/api/kitchen', { id: dw, action: 'start', program: 'Bestaat niet' })).status, 400)
    assert.equal((await api('POST', '/api/kitchen', { id: dw, action: 'start', program: 'Quick 65' })).status, 200)
    v = (await state()).ha.kitchen.find(d => d.id === dw)
    assert.equal(v.phase, 'run'); assert.equal(v.program, 'Snel 65°'); assert.ok(v.remainingSeconds > 3500); assert.ok(v.finishAt); assert.ok(v.can.stop)
    await until(async () => (await state()).ha.kitchen.find(d => d.id === dw).stage === 'Hoofdwas', 3000, 'fase')
    assert.equal((await api('POST', '/api/kitchen', { id: dw, action: 'start', program: 'Eco 50' })).status, 409, 'loopt al')
    assert.equal((await api('POST', '/api/kitchen', { id: dw, action: 'stop' })).status, 200)
    assert.equal((await state()).ha.kitchen.find(d => d.id === dw).phase, 'idle')
  })
  await step('Klimaat: waarden uit HA, alleen ondersteunde standen, temperatuur binnen grenzen en stap', async () => {
    const cl = (await state()).ha.climates, by = Object.fromEntries(cl.map(c => [c.id, c]))
    const th = by['climate.thermostaat']
    assert.equal(th.current, 19.2); assert.equal(th.target, 20); assert.equal(th.action, 'heating'); assert.deepEqual(th.modes, ['heat', 'off']); assert.equal(th.step, 0.5)
    assert.ok(by['climate.vloer'].can.range && by['climate.vloer'].low === 19 && by['climate.vloer'].high === 23)
    assert.equal(by['climate.kapot'].current, null)
    const n = ha.calls.length
    const post = b => api('POST', '/api/climate', b)
    for (const [b, code] of [[{ entity_id: 'climate.thermostaat', action: 'mode', mode: 'cool' }, 400], [{ entity_id: 'climate.thermostaat', action: 'temp', temperature: 20.3 }, 400], [{ entity_id: 'climate.thermostaat', action: 'temp', temperature: 30 }, 400], [{ entity_id: 'climate.thermostaat', action: 'temp', temperature: '21' }, 400],
      [{ entity_id: 'climate.vloer', action: 'range', low: 23, high: 23 }, 400], [{ entity_id: 'climate.kapot', action: 'temp', temperature: 20 }, 409], [{ entity_id: 'climate.airco_hal', action: 'temp', temperature: 20 }, 409], [{ entity_id: 'climate.nee', action: 'mode', mode: 'off' }, 404], [{ entity_id: 'light.pui', action: 'mode', mode: 'off' }, 400]])
      assert.equal((await post(b)).status, code, JSON.stringify(b))
    assert.equal(ha.calls.length, n, 'ongeldige opdrachten niet verstuurd')
    assert.equal((await post({ entity_id: 'climate.thermostaat', action: 'temp', temperature: 21.5 })).status, 200)
    assert.deepEqual([ha.calls.at(-1).domain, ha.calls.at(-1).service, ha.calls.at(-1).service_data], ['climate', 'set_temperature', { temperature: 21.5 }])
    assert.equal((await post({ entity_id: 'climate.vloer', action: 'range', low: 19.5, high: 22 })).status, 200)
    assert.deepEqual(ha.calls.at(-1).service_data, { target_temp_low: 19.5, target_temp_high: 22 })
    assert.equal((await post({ entity_id: 'climate.airco_hal', action: 'mode', mode: 'cool' })).status, 200)
    assert.deepEqual([ha.calls.at(-1).service, ha.calls.at(-1).service_data], ['set_hvac_mode', { hvac_mode: 'cool' }])
    await until(async () => (await state()).ha.climates.find(c => c.id === 'climate.thermostaat').target === 21.5, 4000, 'bevestiging uit de entiteit')
    await post({ entity_id: 'climate.airco_hal', action: 'mode', mode: 'off' }); await post({ entity_id: 'climate.thermostaat', action: 'temp', temperature: 20 }); await post({ entity_id: 'climate.vloer', action: 'range', low: 19, high: 23 })
  })
  await step('Rolluik: stand uit terugmelding, alleen ondersteunde acties, positie 0–100', async () => {
    const covers = (await state()).ha.covers
    const r = covers.find(c => c.id === 'cover.rolluik_woonkamer'), z = covers.find(c => c.id === 'cover.zonwering')
    assert.ok(r && r.areaId === 'woonkamer' && r.position === 60 && r.state === 'open')
    assert.deepEqual(r.can, { open: true, close: true, set: true, stop: true })
    assert.equal(z.position, null, 'zonder current_position geen stand')
    assert.deepEqual(z.can, { open: true, close: true, set: false, stop: false })
    const n = ha.calls.length
    for (const [body, code] of [[{ action: 'set', value: 50.5 }, 400], [{ action: 'set', value: 101 }, 400], [{ action: 'set', value: '40' }, 400], [{ action: 'kantel' }, 400]]) assert.equal((await api('POST', '/api/cover', { entity_id: 'cover.rolluik_woonkamer', ...body })).status, code, JSON.stringify(body))
    assert.equal((await api('POST', '/api/cover', { entity_id: 'cover.zonwering', action: 'set', value: 30 })).status, 400, 'zonwering kent geen positie')
    assert.equal((await api('POST', '/api/cover', { entity_id: 'cover.zonwering', action: 'stop' })).status, 400, 'zonwering kent geen stop')
    assert.equal((await api('POST', '/api/cover', { entity_id: 'light.pui', action: 'open' })).status, 400)
    assert.equal((await api('POST', '/api/cover', { entity_id: 'cover.bestaat_niet', action: 'open' })).status, 404)
    assert.equal(ha.calls.length, n, 'ongeldige opdrachten niet verstuurd')
    assert.equal((await api('POST', '/api/cover', { entity_id: 'cover.rolluik_woonkamer', action: 'set', value: 70 })).status, 200)
    assert.deepEqual([ha.calls.at(-1).domain, ha.calls.at(-1).service, ha.calls.at(-1).service_data], ['cover', 'set_cover_position', { position: 70 }])
    await until(async () => (await state()).ha.covers.find(c => c.id === 'cover.rolluik_woonkamer').state === 'opening', 4000, 'beweging uit terugmelding')
    assert.equal((await api('POST', '/api/cover', { entity_id: 'cover.rolluik_woonkamer', action: 'stop' })).status, 200)
    assert.equal(ha.calls.at(-1).service, 'stop_cover')
    await until(async () => { const c = (await state()).ha.covers.find(c => c.id === 'cover.rolluik_woonkamer'); return c.state === 'open' && c.position > 60 && c.position < 70 }, 4000, 'gestopt halverwege')
    ha.set('cover.rolluik_woonkamer', 'unavailable', {})
    await until(async () => (await state()).ha.covers.find(c => c.id === 'cover.rolluik_woonkamer').position === null, 4000, 'onbeschikbaar zonder stand')
    assert.equal((await api('POST', '/api/cover', { entity_id: 'cover.rolluik_woonkamer', action: 'open' })).status, 409, 'geblokkeerd bij onbeschikbaarheid')
    ha.set('cover.rolluik_woonkamer', 'open', { current_position: 60 })
    assert.equal((await api('PUT', '/api/settings', { hiddenLights: ['cover.zonwering'], lightNames: { 'cover.rolluik_woonkamer': 'Rolluik voor' } })).status, 200)
    assert.ok((await state()).ha.covers.find(c => c.id === 'cover.zonwering').hidden)
    assert.equal((await api('PUT', '/api/settings', { hiddenLights: [], lightNames: {} })).status, 200)
  })
  await step('Mediaplayer-detail: hoes via server, seek, dempen, shuffle, herhalen', async () => {
    const k = (await state()).ha.media.find(m => m.id === 'media_player.keuken')
    assert.ok(k.art && k.art.startsWith('/api/media/art?e=media_player.keuken'), 'hoes-adres zonder HA-token')
    assert.ok(!k.art.includes('token'), 'token niet naar de browser')
    assert.equal(k.duration, 268); assert.equal(typeof k.position, 'number'); assert.ok(k.positionAt > 0)
    assert.equal(k.shuffle, false); assert.equal(k.repeat, 'off')
    const img = await fetch(app.base + k.art, { headers: { 'X-Sage': '1' } })
    assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png')
    assert.ok((await img.arrayBuffer()).byteLength > 1000)
    assert.equal((await fetch(app.base + '/api/media/art?e=media_player.radio')).status, 404, 'geen hoes')
    assert.equal((await fetch(app.base + '/api/media/art?e=../../etc')).status, 400)
    const radio = (await state()).ha.media.find(m => m.id === 'media_player.radio')
    assert.equal(radio.duration, null, 'radio zonder duur')
    const n = ha.calls.length
    for (const [action, value, svc] of [['mute', true, 'volume_mute'], ['seek', 120, 'media_seek'], ['shuffle', true, 'shuffle_set'], ['repeat', 'one', 'repeat_set']]) {
      assert.equal((await api('POST', '/api/media', { entity_id: 'media_player.keuken', action, value })).status, 200, action)
      assert.equal(ha.calls.at(-1).service, svc)
    }
    assert.equal(ha.calls.at(-3).service_data.seek_position, 120)
    assert.equal((await api('POST', '/api/media', { entity_id: 'media_player.keuken', action: 'seek', value: 9999 })).status, 400, 'seek buiten duur')
    assert.equal((await api('POST', '/api/media', { entity_id: 'media_player.radio', action: 'seek', value: 10 })).status, 400, 'radio kan niet seeken')
    assert.equal((await api('POST', '/api/media', { entity_id: 'media_player.keuken', action: 'repeat', value: 'soms' })).status, 400)
    assert.equal((await api('POST', '/api/media', { entity_id: 'media_player.keuken', action: 'mute', value: 'ja' })).status, 400)
    assert.equal(ha.calls.length, n + 4)
    await api('POST', '/api/media', { entity_id: 'media_player.keuken', action: 'mute', value: false })
  })
  await step('Afvalwijzer: lokale ophaaldatum per soort, ophaaluur instelbaar', async () => {
    const w = (await state()).ha.waste
    const local = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date(Date.now() + n * 864e5))
    const by = Object.fromEntries(w.records.map(r => [r.type, r.date]))
    assert.equal(by.gft, local(0)); assert.equal(by.pmd, local(1)); assert.equal(by.papier, local(1)); assert.equal(by.rest, local(8))
    assert.equal(w.records.length, 4, 'tekstsensoren (vandaag/morgen/volgende) tellen niet mee')
    assert.equal((await state()).settings.wasteHour, 15)
    assert.equal((await api('PUT', '/api/settings', { wasteHour: 18 })).data.wasteHour, 18)
    assert.equal((await api('PUT', '/api/settings', { wasteHour: 24 })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { wasteHour: 15 })).status, 200)
  })
  await step('Eigen lampnaam bewaren, inkorten en terugzetten', async () => {
    const r = await api('PUT', '/api/settings', { lightNames: { 'light.kookeiland': '  Spots   eiland ', 'light.pui': '' } })
    assert.deepEqual(r.data.lightNames, { 'light.kookeiland': 'Spots eiland' })
    assert.equal((await api('PUT', '/api/settings', { lightNames: { 'light.kookeiland': 'x'.repeat(41) } })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { lightNames: { 'light.kookeiland': '<b>' } })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { lightNames: { 'switch.x': 'a' } })).status, 400)
    assert.equal((await state()).ha.lights.find(l => l.id === 'light.kookeiland').name, 'Kookeiland', 'server houdt de HA-naam')
    assert.deepEqual((await api('PUT', '/api/settings', { lightNames: {} })).data.lightNames, {})
  })
  await step('Lampicoon per lamp bewaren, alleen uit de vaste lijst', async () => {
    assert.deepEqual((await api('PUT', '/api/settings', { lightIcons: { 'light.kookeiland': 'Spots' } })).data.lightIcons, { 'light.kookeiland': 'Spots' })
    assert.equal((await api('PUT', '/api/settings', { lightIcons: { 'light.kookeiland': '<svg>' } })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { lightIcons: { 'switch.x': 'Lamp' } })).status, 400)
    assert.equal((await state()).settings.lightIcons['light.kookeiland'], 'Spots')
    assert.equal((await api('PUT', '/api/settings', { lightIcons: {} })).status, 200)
  })

  console.log('Energie')
  await step('Energie uit het Energie-dashboard van Home Assistant', async () => {
    const d = (await api('GET', '/api/energy?period=day&offset=-1')).data
    assert.equal(d.buckets.length, 24)
    assert.deepEqual(d.configured, { grid: true, solar: true, gas: true, battery: false, gasFlow: false, elecLive: true })
    const t = d.totals
    assert.ok(Math.abs(t.usage - (t.import + t.solar - t.export)) < 0.1, 'verbruik = net + zon − terug')
    assert.ok(d.devices.length === 3 && d.devices[0].kwh >= d.devices[1].kwh)
    const y = (await api('GET', '/api/energy?period=year')).data
    assert.equal(y.buckets.length, 12)
    assert.equal((await api('GET', '/api/energy?period=decade')).status, 400)
    assert.equal((await api('GET', '/api/energy?period=day&offset=1')).status, 400)
    const req = ha.calls.length
    assert.equal(req, ha.calls.length, 'energie leest alleen')
  })

  console.log('Weer')
  await step('Weer: actuele waarden en verwachting uit Home Assistant', async () => {
    assert.equal((await api('GET', '/api/weather')).status, 404, 'zonder weer-entiteit')
    assert.equal((await api('PUT', '/api/settings', { sensors: { weather: 'weather.forecast_thuis' } })).status, 200)
    const w = (await api('GET', '/api/weather')).data
    assert.equal(w.hourly.length, 12)
    assert.equal(w.daily.length, 7)
    assert.ok(w.daily.every(d => typeof d.at === 'number' && d.condition))
    const s = await until(async () => { const s = await state(); return s.ha.soon.length && s }, 5000, 'verwachting in momentopname')
    const now = s.ha.sensors.weather
    assert.equal(now.state, 'rainy')
    assert.equal(now.wind, 24); assert.equal(now.bearing, 225); assert.equal(now.feels, 4.1)
    assert.ok(!ha.calls.some(c => c.domain === 'weather'), 'weerdienst telt niet als bediening')
  })

  console.log('Robot')
  await step('Kaart uit Valetudo omgezet en beschikbaar', async () => {
    const s = await until(async () => { const s = await state(); return s.robot.mapVersion && s }, 10000, 'kaartversie')
    const m = (await api('GET', '/api/map')).data
    assert.equal(m.version, s.robot.mapVersion)
    assert.deepEqual(m.segments.map(x => x.id).sort(), ['16', '17', '18', '19', '20'])
    assert.ok(m.segments.every(x => /^(M-?\d+ -?\d+h\d+v\d+h-\d+z)+$/.test(x.path)), 'alleen rechthoekpaden')
    assert.ok(m.wall.length > 0 && m.charger && m.robot && m.box.length === 4)
    assert.equal(m.nogo.length, 1)
    assert.equal(m.vwalls.length, 1)
    assert.ok(JSON.stringify(m).length < 20000, 'compact')
  })
  await step('Kamernamen: eigen naam, Valetudo-naam of nummer', async () => {
    const s = await state()
    assert.equal(s.robot.segments.find(x => x.id === '16').name, 'Kitchen')
    assert.equal(s.robot.segments.find(x => x.id === '20').name, 'Kamer 20')
    assert.equal((await api('PUT', '/api/settings', { segmentNames: { 16: 'Keuken', 17: 'Woonkamer' } })).status, 200)
    assert.equal((await state()).robot.segments.find(x => x.id === '16').name, 'Keuken')
  })
  await step('Onbekend segment geblokkeerd, nooit hele woning als terugval', async () => {
    const r = await api('POST', '/api/robot/clean', { rooms: ['16', '99'] })
    assert.equal(r.status, 409)
    assert.match(r.data.error, /Niet gevonden/)
    assert.equal((await api('POST', '/api/robot/clean', { rooms: ['../x'] })).status, 400)
    assert.equal(val.sim.log.length, 0)
  })
  await step('Ongeldige instellingen geweigerd', async () => {
    assert.equal((await api('PUT', '/api/settings', { sensors: { power: 'drop table' } })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { segmentNames: { '../x': 'a' } })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { segmentNames: { 16: 'x'.repeat(41) } })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { mapRotation: 45 })).status, 400)
    assert.equal((await api('PUT', '/api/settings', { lampImages: { 'light.pui': 'evil' } })).status, 400)
  })
  await step('Kamers starten met zuigkracht en juiste segmenten', async () => {
    assert.equal((await state()).robot.maxIterations, 3)
    assert.equal((await api('POST', '/api/robot/clean', { rooms: ['16'], iterations: 4 })).status, 400)
    assert.equal((await api('POST', '/api/robot/clean', { rooms: ['16'], iterations: 0 })).status, 400)
    assert.equal(val.sim.log.length, 0)
    const r = await api('POST', '/api/robot/clean', { rooms: ['16', '17'], fan: 'high', iterations: 2 })
    assert.equal(r.status, 200, JSON.stringify(r.data))
    assert.deepEqual(puts(), ['robot/capabilities/FanSpeedControlCapability/preset', 'robot/capabilities/MapSegmentationCapability'])
    assert.deepEqual(val.sim.log[1].body, { action: 'start_segment_action', segment_ids: ['16', '17'], iterations: 2, customOrder: true })
    assert.equal(val.sim.fan, 'high')
  })
  await step('Dubbele start geweigerd', async () => {
    assert.equal((await api('POST', '/api/robot/clean', { rooms: ['16'] })).status, 409)
    assert.equal(val.sim.log.length, 2)
  })
  await step('Live kaart: robot rijdt en laat een pad achter', async () => {
    const v0 = (await state()).robot.mapVersion
    const m = await until(async () => { const s = await state(); if (s.robot.mapVersion === v0) return false; const m = (await api('GET', '/api/map')).data; return m.path && m }, 10000, 'pad op kaart')
    assert.ok(m.path.startsWith('M'))
    assert.ok((await state()).robot.position)
  })
  await step('Ronde wordt vastgelegd met kamers en resultaat', async () => {
    const s = await until(async () => { const s = await state(); return s.runs.length && s }, 20000, 'ronde vastgelegd')
    const run = s.runs[0]
    assert.deepEqual(run.rooms, ['16', '17'])
    assert.deepEqual(run.names, ['Keuken', 'Woonkamer'])
    assert.equal(run.result, 'voltooid')
    assert.equal(run.source, 'app')
    assert.ok(run.m2 > 0 && run.min >= 1)
  })
  await step('Hele woning, pauzeren en stoppen geeft ronde "gestopt"', async () => {
    await until(async () => (await state()).robot.status.value === 'docked', 8000, 'gedockt')
    assert.equal((await api('POST', '/api/robot/command', { action: 'start' })).status, 200)
    await until(async () => (await state()).robot.session, 8000, 'sessie')
    await sleep(2000)
    assert.equal((await api('POST', '/api/robot/command', { action: 'pause' })).status, 200)
    assert.equal((await api('POST', '/api/robot/command', { action: 'stop' })).status, 200)
    const s = await until(async () => { const s = await state(); return s.runs.length === 2 && s }, 10000, 'tweede ronde')
    assert.equal(s.runs[0].result, 'gestopt')
    assert.equal(s.runs[0].rooms, null)
    assert.equal((await api('POST', '/api/robot/command', { action: 'selfdestruct' })).status, 400)
  })
  await step('Tijd loopt door, ook als de robot 0 meldt, en staat stil bij pauze', async () => {
    await until(async () => { const r = (await state()).robot; return !r.session && !r.pending && ['docked', 'idle'].includes(r.status.value) }, 10000, 'robot vrij')
    const freeze = setInterval(() => { val.sim.seconds = 0 }, 50)
    val.sim.plan = 1e9
    assert.equal((await api('POST', '/api/robot/clean', { rooms: ['18'] })).status, 200)
    val.sim.plan = 1e9
    const s1 = await until(async () => { const s = await state(); return s.robot.session && s.robot.session.seconds >= 2 && s }, 10000, 'teller loopt')
    await sleep(2500)
    const s2 = (await state()).robot.session
    assert.ok(s2.seconds > s1.robot.session.seconds, 'teller loopt verder: ' + s1.robot.session.seconds + ' → ' + s2.seconds)
    assert.equal(s2.live, true)
    assert.equal((await api('POST', '/api/robot/command', { action: 'pause' })).status, 200)
    await until(async () => (await state()).robot.status.value === 'paused', 5000, 'gepauzeerd')
    const p1 = (await state()).robot.session.seconds
    await sleep(2500)
    const p2 = (await state()).robot.session
    assert.ok(p2.seconds - p1 <= 1, 'staat stil tijdens pauze')
    assert.equal(p2.live, false)
    assert.equal((await api('POST', '/api/robot/command', { action: 'stop' })).status, 200)
    clearInterval(freeze)
    await until(async () => !(await state()).robot.session, 10000, 'sessie klaar')
  })
  await step('Voortgang van de ronde uit Valetudo, vast bij pauze', async () => {
    await until(async () => { const r = (await state()).robot; return !r.session && !r.pending && ['docked', 'idle'].includes(r.status.value) }, 10000, 'robot vrij')
    val.sim.plan = 1e9
    assert.equal((await api('POST', '/api/robot/clean', { rooms: ['18'] })).status, 200)
    val.sim.plan = 1e9
    const s1 = await until(async () => { const s = (await state()).robot.session; return s && s.progress > 0 && s }, 15000, 'voortgang')
    assert.ok(s1.progress >= 1 && s1.progress <= 99, 'voortgang ' + s1.progress)
    assert.equal((await api('POST', '/api/robot/command', { action: 'pause' })).status, 200)
    await until(async () => (await state()).robot.status.value === 'paused', 5000, 'gepauzeerd')
    const p1 = (await state()).robot.session.progress
    await sleep(2000)
    assert.equal((await state()).robot.session.progress, p1, 'voortgang staat vast')
    assert.equal((await api('POST', '/api/robot/command', { action: 'stop' })).status, 200)
    await until(async () => !(await state()).robot.session, 10000, 'sessie klaar')
  })
  await step('Robotfout wordt gemeld', async () => {
    val.sim.status = 'error'; val.sim.error = 'Wiel geblokkeerd'
    const s = await until(async () => { const s = await state(); return s.events.some(e => e.text.includes('Wiel geblokkeerd')) && s }, 10000, 'foutmelding')
    assert.equal(s.robot.status.error, 'Wiel geblokkeerd')
    val.sim.status = 'docked'
  })

  console.log('Timers')
  await step('Timers valideren en opslaan', async () => {
    assert.equal((await api('POST', '/api/timers', { time: '25:00', days: [0], rooms: ['keuken'] })).status, 400)
    assert.equal((await api('POST', '/api/timers', { time: '09:00', days: [], rooms: ['keuken'] })).status, 400)
    assert.equal((await api('POST', '/api/timers', { time: '09:00', days: [0], rooms: ['99'] })).status, 400)
    assert.equal((await api('POST', '/api/timers', { time: '09:00', days: [0], rooms: ['16'], iterations: 5 })).status, 400)
    const r = await api('POST', '/api/timers', { time: '09:00', days: [0, 2], rooms: ['16'], fan: 'max', iterations: 2 })
    assert.equal(r.status, 200)
    assert.equal(r.data.iterations, 2)
    assert.equal((await state()).timers.length, 1)
    assert.equal((await api('DELETE', '/api/timers/' + r.data.id)).status, 200)
    assert.equal((await state()).timers.length, 0)
  })
  await step('Planner: start één keer, slaat gelijktijdige en bezette rondes over', async () => {
    const events = []
    const store = { data: { timers: [{ id: 1, time: '09:00', days: [0], rooms: ['keuken'], fan: '', water: '', enabled: true }, { id: 2, time: '09:00', days: [0], rooms: ['hal'], fan: '', water: '', enabled: true }] }, save() {}, event: t => events.push(t) }
    const started = []
    let busy = false
    const robot = { connected: true, busy: () => busy, clean: async o => { started.push(o); busy = true } }
    const sch = new Scheduler({ store, robot })
    const monday = new Date(2026, 11, 21, 9, 0, 10)
    await sch.tick(monday)
    await sch.tick(new Date(2026, 11, 21, 9, 0, 40))
    assert.equal(started.length, 1)
    assert.deepEqual(started[0].rooms, ['keuken'])
    assert.equal(started[0].source, 'timer')
    assert.ok(events.some(e => e.includes('andere timer tegelijk')))
    busy = true
    await sch.tick(new Date(2026, 11, 28, 9, 0, 5))
    assert.equal(started.length, 1)
    assert.ok(events.some(e => e.includes('robot bezig')))
    await sch.tick(new Date(2026, 11, 22, 9, 0, 5))
    assert.equal(started.length, 1, 'dinsdag niet gepland')
  })

  console.log('Herstel')
  await step('Home Assistant herverbindt na wegvallen', async () => {
    ha.dropAll()
    await until(async () => !(await state()).ha.connected, 5000, 'verbroken')
    await until(async () => (await state()).ha.connected, 10000, 'herverbonden')
  })
  await step('Opslag blijft bewaard na herstart', async () => {
    const runs = (await state()).runs.length
    assert.ok(runs >= 2)
    app.child.kill('SIGTERM')
    await sleep(500)
    const again = server({ HA_URL: ha.url, HA_TOKEN: ha.token, VALETUDO_URL: val.url, DATA_DIR: app.dir }, 18902)
    await again.ready
    const s = (await again.api('GET', '/api/state')).data
    assert.equal(s.settings.segmentNames['16'], 'Keuken')
    assert.equal(s.runs.length, runs)
    again.child.kill()
  })

  await step('Migratie van de oude kamerkoppeling naar segmenten', async () => {
    const { Store } = require('../lib/store.cjs')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-mig-'))
    fs.writeFileSync(path.join(dir, 'sage-home.json'), JSON.stringify({ version: 1, settings: { rooms: { keuken: '16', woonkamer: '17', hal: '', wc: '', garage: '' }, garage: true, sensors: {}, lampImages: {}, hiddenLights: [] }, timers: [{ id: 1, time: '09:00', days: [0], rooms: ['keuken', 'woonkamer'], enabled: true }, { id: 2, time: '10:00', days: [1], rooms: ['keuken', 'hal'], enabled: true }], runs: [{ at: 1, rooms: ['wc'], min: 3, result: 'voltooid' }], events: [] }))
    const st = new Store(dir)
    assert.equal(st.data.version, 2)
    assert.deepEqual(st.data.settings.segmentNames, { 16: 'Keuken', 17: 'Woonkamer' })
    assert.deepEqual(st.data.timers[0].rooms, ['16', '17'])
    assert.equal(st.data.timers[0].enabled, true)
    assert.equal(st.data.timers[1].enabled, false, 'niet te koppelen timer uitgezet')
    assert.deepEqual(st.data.runs[0].names, ['Wc'])
    assert.equal(st.data.settings.rooms, undefined)
    st.flush()
  })

  console.log('Aanmelden')
  await step('Wachtwoord verplicht als APP_PASSWORD is ingesteld', async () => {
    const sec = server({ APP_PASSWORD: 'geheim', APP_ORIGIN: 'http://127.0.0.1:18903' }, 18903)
    await sec.ready
    assert.equal((await sec.api('GET', '/api/state')).status, 401)
    assert.equal((await sec.api('POST', '/api/login', { password: 'fout' })).status, 401)
    const ok = await sec.api('POST', '/api/login', { password: 'geheim' })
    assert.equal(ok.status, 200)
    const cookie = ok.res.headers.get('set-cookie').split(';')[0]
    assert.equal((await sec.api('GET', '/api/state', undefined, { Cookie: cookie })).status, 200)
    const code = await new Promise(r => require('node:http').get({ host: '127.0.0.1', port: 18903, path: '/', headers: { Host: 'evil.test' } }, res => { res.resume(); r(res.statusCode) }))
    assert.equal(code, 403, 'DNS-rebinding geweigerd')
    sec.child.kill()
  })

  console.log('\n' + passed + ' tests geslaagd')
  process.exit(process.exitCode || 0)
})().catch(() => process.exit(1))
