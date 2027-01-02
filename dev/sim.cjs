'use strict'
// Lokale simulators voor Home Assistant (WebSocket) en Valetudo (REST).
// Gebruik: node dev/sim.cjs  → start beide simulators en Sage Home op poort 8098.
const http = require('node:http')
const crypto = require('node:crypto')

// ---------- Minimale WebSocket-server (alleen tekstframes) ----------
function wsAccept(req, socket, onMessage) {
  const key = req.headers['sec-websocket-key']
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n')
  let buf = Buffer.alloc(0)
  const conn = {
    send(obj) {
      if (socket.destroyed) return
      const data = Buffer.from(JSON.stringify(obj))
      const len = data.length
      const head = len < 126 ? Buffer.from([0x81, len]) : len < 65536 ? Buffer.from([0x81, 126, len >> 8, len & 255]) : (() => { const b = Buffer.alloc(10); b[0] = 0x81; b[1] = 127; b.writeBigUInt64BE(BigInt(len), 2); return b })()
      socket.write(Buffer.concat([head, data]))
    },
    close() { socket.end(Buffer.from([0x88, 0])) },
    socket
  }
  socket.on('data', chunk => {
    buf = Buffer.concat([buf, chunk])
    while (buf.length >= 2) {
      const op = buf[0] & 15
      let len = buf[1] & 127, off = 2
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4 }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10 }
      const masked = buf[1] & 128
      const total = off + (masked ? 4 : 0) + len
      if (buf.length < total) return
      let payload = buf.subarray(off + (masked ? 4 : 0), total)
      if (masked) { const m = buf.subarray(off, off + 4); payload = Buffer.from(payload.map((b, i) => b ^ m[i % 4])) }
      buf = buf.subarray(total)
      if (op === 8) { socket.end(); return }
      if (op === 9) { socket.write(Buffer.from([0x8a, 0])); continue }
      if (op === 1) { try { onMessage(JSON.parse(payload.toString()), conn) } catch {} }
    }
  })
  socket.on('error', () => {})
  return conn
}

// ---------- Energiestatistieken (nagebootst, reproduceerbaar) ----------
function fakeStats(m) {
  const step = { '5minute': 3e5, hour: 36e5, day: 864e5, month: 0 }[m.period]
  const start = new Date(m.start_time), end = Math.min(Date.parse(m.end_time), Date.now())
  const slots = []
  for (const d = new Date(start); +d < end;) {
    slots.push(+d)
    if (m.period === 'month') d.setMonth(d.getMonth() + 1)
    else d.setTime(+d + step)
  }
  const hours = m.period === '5minute' ? 1 / 12 : m.period === 'hour' ? 1 : m.period === 'day' ? 24 : 730
  const short = m.period === '5minute'
  const wave = (t, k) => (Math.sin(t / 36e5 / 7 + k) + 1.3) / 2.3
  // Kosten: vaste simulatieprijs per kWh/m³ over de gesimuleerde hoeveelheid (alleen de simulator, nooit productie).
  const PRICE = { '_cost': 0.27, '_compensation': 0.08 }, GASPRICE = 1.35
  const per = (id, t, inner) => {
    const cm = id.match(/^(.*)(_cost|_compensation)$/)
    if (cm) return per(cm[1], t, inner) * (cm[1] === 'sensor.gasmeter' ? GASPRICE : PRICE[cm[2]])
    if (short && !inner) { const saved = m.period; m.period = 'hour'; const v = per(id, t, true) / 12; m.period = saved; return v }
    const h = new Date(t).getHours(), mo = new Date(t).getMonth()
    const sunny = m.period === 'hour' ? Math.max(0, Math.sin((h - 6) / 13 * Math.PI)) : 0.45
    const season = 0.4 + 0.6 * Math.sin((mo - 2) / 12 * 2 * Math.PI + 0.6) ** 2
    switch (id) {
      case 'sensor.p1_import_t1': return (m.period === 'hour' ? (h >= 7 && h < 23 ? 0.35 : 0) : 5.5) * wave(t, 1) * (m.period === 'hour' ? 1 : hours / 24)
      case 'sensor.p1_import_t2': return (m.period === 'hour' ? (h >= 7 && h < 23 ? 0 : 0.18) : 2.2) * wave(t, 2) * (m.period === 'hour' ? 1 : hours / 24)
      case 'sensor.omvormer_energie': return 1.6 * sunny * season * wave(t, 3) * hours / (m.period === 'hour' ? 1 : 2.2)
      case 'sensor.p1_export': return 0.7 * sunny * season * wave(t, 4) * hours / (m.period === 'hour' ? 1 : 2.4)
      case 'sensor.gasmeter': return (m.period === 'hour' ? 0.09 : 2.1) * (1.4 - season) * wave(t, 5) * (m.period === 'hour' ? 1 : hours / 24)
      case 'sensor.wasmachine_energie': return 0.06 * hours * wave(t, 6)
      case 'sensor.vaatwasser_energie': return 0.04 * hours * wave(t, 7)
      case 'sensor.koelkast_energie': return 0.03 * hours
      default: return 0
    }
  }
  return Object.fromEntries(m.statistic_ids.map(id => [id, slots.map(t => ({ start: t, end: t + (step || 2.6e9), change: Math.round(per(id, t) * 1000) / 1000 }))]))
}

// ---------- Home Assistant ----------
function startHA({ port = 0, token = 'test-token' } = {}) {
  const now = () => new Date().toISOString()
  const st = (entity_id, state, attributes) => ({ entity_id, state, attributes, last_changed: now(), last_updated: now(), context: {} })
  const states = new Map([
    st('light.kookeiland', 'on', { friendly_name: 'Kookeiland', brightness: 204, supported_color_modes: ['color_temp'], color_mode: 'color_temp', color_temp_kelvin: 2700, min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500 }),
    st('light.koffiecorner', 'off', { friendly_name: 'Koffiecorner', supported_color_modes: ['brightness'] }),
    st('light.eettafel', 'on', { friendly_name: 'Eettafel', brightness: 128, supported_color_modes: ['color_temp', 'hs'], color_mode: 'hs', rgb_color: [255, 170, 90], color_temp_kelvin: null, min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500 }),
    st('light.pui', 'off', { friendly_name: 'Pui', supported_color_modes: ['onoff'] }),
    // Woning Pro: een schakelaar met lampicoon telt als verlichting, een gewone schakelaar niet.
    st('switch.badkamer_licht', 'off', { friendly_name: 'Badkamer licht', icon: 'mdi:ceiling-light' }),
    st('switch.koffiezetter', 'off', { friendly_name: 'Koffiezetter' }),
    // Mediaspelers: speaker in de keuken (speelt), tv in de woonkamer (uit, met bronnen), telefoon zonder ruimte.
    st('media_player.keuken', 'playing', { friendly_name: 'Keuken', group_members: [], mass_player_type: 'player', supported_features: 1 | 2 | 4 | 8 | 16 | 32 | 128 | 256 | 512 | 16384 | 32768 | 262144 | 524288, volume_level: 0.35, is_volume_muted: false, media_title: 'Blue in Green', media_artist: 'Miles Davis', app_name: 'Spotify', media_content_type: 'music', media_duration: 268, media_position: 82, media_position_updated_at: new Date().toISOString(), shuffle: false, repeat: 'off', entity_picture: '/api/media_player_proxy/media_player.keuken?token=abc&cache=1' }),
    // Afvalwijzer zoals de integratie het meldt: tijdstempel op lokale middernacht (Europe/Amsterdam), plus tekstsensoren.
    ...(() => {
      const day = n => { const d = new Date(Date.now() + n * 864e5); const local = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(d); return new Date(local + 'T00:00:00+01:00').toISOString().replace('.000Z', '+00:00') }
      return [st('sensor.afvalwijzer_gft', day(0), { device_class: 'timestamp', friendly_name: 'Afvalwijzer GFT' }), st('sensor.afvalwijzer_pmd', day(1), { device_class: 'timestamp', friendly_name: 'Afvalwijzer PMD' }), st('sensor.afvalwijzer_papier', day(1), { device_class: 'timestamp', friendly_name: 'Afvalwijzer Papier' }), st('sensor.afvalwijzer_restafval', day(8), { device_class: 'timestamp', friendly_name: 'Afvalwijzer Restafval' }), st('sensor.afvalwijzer_today', 'gft', {}), st('sensor.afvalwijzer_tomorrow', 'pmd, papier', {}), st('sensor.afvalwijzer_next_date', day(0), { device_class: 'timestamp' })]
    })(),
    st('media_player.ma_hal', 'idle', { friendly_name: 'HomePod mini', group_members: [], mass_player_type: 'player', supported_features: 1 | 4 | 8 | 16 | 32 | 512 | 16384 | 524288, volume_level: 0.2 }),
    st('media_player.radio', 'playing', { friendly_name: 'Radio', supported_features: 1 | 4 | 8 | 128 | 256 | 16384, volume_level: 0.5, media_title: 'NPO Radio 2', media_content_type: 'music' }),
    st('media_player.tv_woonkamer', 'off', { friendly_name: 'Tv Woonkamer', device_class: 'tv', supported_features: 1 | 4 | 8 | 128 | 256 | 2048 | 16384, volume_level: 0.12, source_list: ['HDMI 1', 'Netflix', 'YouTube'], source: 'HDMI 1', media_title: 'Velden van goud', media_content_type: 'movie', entity_picture: '/api/media_player_proxy/media_player.tv_woonkamer?token=def' }),
    st('cover.rolluik_woonkamer', 'open', { friendly_name: 'Rolluik', current_position: 60, supported_features: 15, device_class: 'shutter' }),
    st('cover.zonwering', 'closed', { friendly_name: 'Zonwering', supported_features: 3, device_class: 'awning' }),
    st('calendar.rooster_leerling', 'off', { friendly_name: 'Magister Leerling Kalender' }),
    st('calendar.gezin', 'off', { friendly_name: 'Gezin' }),
    st('calendar.postnl_bezorgingen', 'off', { friendly_name: 'PostNL Bezorgingen' }),
    st('calendar.sport', 'off', { friendly_name: 'Gezin' }),
    st('calendar.kapot', 'unavailable', { friendly_name: 'Werk' }),
    st('climate.thermostaat', 'heat', { friendly_name: 'Thermostaat', hvac_modes: ['heat', 'off'], hvac_action: 'heating', current_temperature: 19.2, temperature: 20, min_temp: 5, max_temp: 25, target_temp_step: 0.5, temperature_unit: '°C', supported_features: 385 }),
    st('climate.airco_keuken', 'cool', { friendly_name: 'Airco', hvac_modes: ['cool', 'heat', 'off'], hvac_action: 'cooling', current_temperature: 23.5, temperature: 21, min_temp: 16, max_temp: 30, target_temp_step: 1, temperature_unit: '°C', supported_features: 1 }),
    st('climate.airco_hal', 'off', { friendly_name: 'Airco boven', hvac_modes: ['off', 'auto', 'cool', 'dry', 'heat', 'fan_only'], hvac_action: 'off', current_temperature: 18.5, temperature: 21, min_temp: 16, max_temp: 30, target_temp_step: 0.5, temperature_unit: '°C', supported_features: 937 }),
    st('climate.vloer', 'heat_cool', { friendly_name: 'Vloerklimaat', hvac_modes: ['heat_cool', 'off'], hvac_action: 'idle', current_temperature: 21.3, target_temp_low: 19, target_temp_high: 23, min_temp: 15, max_temp: 28, target_temp_step: 0.5, temperature_unit: '°C', supported_features: 2 }),
    st('climate.kapot', 'unavailable', { friendly_name: 'Badkamer', hvac_modes: ['heat', 'off'], supported_features: 1 }),
    st('media_player.iphone', 'unavailable', { friendly_name: 'iPhone', supported_features: 1 | 4 }),
    // PlayStation Network: console meldt 'uit' (verborgen onlinestatus), het account meldt wel het spel.
    st('media_player.playstation_5', 'off', { friendly_name: 'PlayStation 5', device_class: 'receiver', supported_features: 0 }),
    st('sensor.speler_aan_het_spelen', 'Grand Theft Auto VI', { friendly_name: 'speler Aan het spelen' }),
    st('sensor.speler_onlinestatus', 'offline', { friendly_name: 'speler Onlinestatus', device_class: 'enum' }),
    st('image.speler_aan_het_spelen', '2026-12-29T16:37:08+00:00', { friendly_name: 'speler Aan het spelen', entity_picture: '/api/image_proxy/image.speler_aan_het_spelen?token=sim' }),
    st('light.hal', 'unavailable', { friendly_name: 'Hal plafond', supported_color_modes: ['brightness'] }),
    st('light.keuken_groep', 'on', { friendly_name: 'Keuken', entity_id: ['light.kookeiland', 'light.koffiecorner'], supported_color_modes: ['brightness'], brightness: 204 }),
    st('vacuum.dreame', 'docked', { friendly_name: 'Dreame D10s Pro', battery_level: 100 }),
    st('sun.sun', 'above_horizon', { friendly_name: 'Zon' }),
    st('weather.forecast_thuis', 'rainy', { friendly_name: 'Weer thuis', temperature: 7.4, temperature_unit: '°C', apparent_temperature: 4.1, humidity: 92, dew_point: 6.1, wind_speed: 24, wind_gust_speed: 41, wind_bearing: 225, wind_speed_unit: 'km/h', precipitation_unit: 'mm', pressure: 1004 }),
    st('sensor.woonkamer_temperatuur', '20.8', { friendly_name: 'Woonkamer temperatuur', unit_of_measurement: '°C', device_class: 'temperature' }),
    st('sensor.p1_vermogen', '640', { friendly_name: 'P1 vermogen', unit_of_measurement: 'W', device_class: 'power' }),
    st('sensor.p1_import_t1_cost', '812.4', { friendly_name: 'Stroom T1 kosten', unit_of_measurement: 'EUR', device_class: 'monetary' }),
    st('sensor.p1_import_t2_cost', '301.9', { friendly_name: 'Stroom T2 kosten', unit_of_measurement: 'EUR', device_class: 'monetary' }),
    st('sensor.p1_export_compensation', '120.5', { friendly_name: 'Teruglevering vergoeding', unit_of_measurement: 'EUR', device_class: 'monetary' }),
    st('sensor.gasmeter_cost', '950.2', { friendly_name: 'Gas kosten', unit_of_measurement: 'EUR', device_class: 'monetary' }),
    st('sensor.gas_debiet', '0.12', { friendly_name: 'Gasdebiet', unit_of_measurement: 'm³/h', state_class: 'measurement' }),
    st('sensor.wasmachine_vermogen', '1850', { friendly_name: 'Wasmachine vermogen', unit_of_measurement: 'W', device_class: 'power' }),
    st('sensor.vaatwasser_vermogen', 'unavailable', { friendly_name: 'Vaatwasser vermogen', unit_of_measurement: 'W', device_class: 'power' }),
    st('sensor.koelkast_vermogen', '0.09', { friendly_name: 'Koelkast vermogen', unit_of_measurement: 'kW', device_class: 'power' }),
    st('sensor.wasmachine_energie', '412', { friendly_name: 'Wasmachine energie', unit_of_measurement: 'kWh', device_class: 'energy' }),
    st('sensor.vaatwasser_energie', '233', { friendly_name: 'Vaatwasser energie', unit_of_measurement: 'kWh', device_class: 'energy' }),
    st('sensor.omvormer_vermogen', '1.84', { friendly_name: 'Omvormer vermogen', unit_of_measurement: 'kW', device_class: 'power' }),
    // TeamTracker (HACS): een gespeelde thuiswedstrijd en een uitwedstrijd morgen.
    st('sensor.team_psv', 'POST', { friendly_name: 'team_psv', sport: 'soccer', league_name: 'Eredivisie', team_abbr: 'PSV', team_name: 'PSV', team_long_name: 'PSV', team_homeaway: 'home', team_colors: ['#ef2f24', '#000000'], team_score: '2', opponent_abbr: 'PEC', opponent_name: 'PEC', opponent_long_name: 'PEC Zwolle', opponent_colors: ['#0000d4', '#000000'], opponent_score: '1', event_id: '401875505', date: new Date(Date.now() - 3 * 3600e3).toISOString(), clock: 'FT', venue: 'Philips Stadion', last_play: null, event_url: 'https://www.espn.nl/voetbal/wedstrijd/_/wedstrijdId/401875505/pec-zwolle-psv' }),
    st('sensor.team_nl', 'PRE', { friendly_name: 'team_nl', sport: 'soccer', league_name: 'Vriendschappelijk', team_abbr: 'NED', team_name: 'Nederland', team_long_name: 'Nederland', team_homeaway: 'away', team_colors: ['#ff7f00', '#ffffff'], team_score: null, opponent_abbr: 'BEL', opponent_name: 'België', opponent_long_name: 'België', opponent_colors: ['#e30613', '#000000'], opponent_score: null, event_id: '501', date: new Date(Date.now() + 20 * 3600e3).toISOString(), clock: null, venue: 'Koning Boudewijnstadion' }),
    // Camera's: deurbel met stream, beweging en belknop (hetzelfde apparaat); tuin alleen foto; zolder offline.
    st('camera.voordeur', 'idle', { friendly_name: 'Voordeur', supported_features: 2, entity_picture: '/api/camera_proxy/camera.voordeur?token=x' }),
    st('camera.voordeur_foto', 'idle', { friendly_name: 'Voordeur foto', supported_features: 0 }),
    st('binary_sensor.voordeur_bezoeker', 'off', { friendly_name: 'Voordeur bezoeker' }),
    st('binary_sensor.voordeur_beweging', 'off', { friendly_name: 'Voordeur beweging', device_class: 'motion' }),
    st('camera.achtertuin', 'idle', { friendly_name: 'Achtertuin', supported_features: 0 }),
    st('camera.zolder', 'unavailable', { friendly_name: 'Zolder', supported_features: 2 }),
    st('camera.valetudo_map_data', 'idle', { friendly_name: 'Valetudo kaart' }),
    // 3D-printer zoals de Anycubic-integratie hem levert (ruwe status, uren resterend, knoppen, gebeurtenis, camera).
    st('sensor.kobra_status', 'idle', { friendly_name: 'Kobra S1 Status' }),
    st('binary_sensor.kobra_printing', 'off', { friendly_name: 'Kobra S1 Printing' }),
    st('binary_sensor.kobra_paused', 'off', { friendly_name: 'Kobra S1 Paused' }),
    st('event.kobra_print_event', 'unknown', { friendly_name: 'Kobra S1 Print event', event_types: ['started', 'paused', 'resumed', 'finished', 'stopped', 'error'] }),
    st('sensor.kobra_file_name', 'unknown', { friendly_name: 'Kobra S1 File name' }),
    st('sensor.kobra_progress', 'unknown', { friendly_name: 'Kobra S1 Progress', unit_of_measurement: '%' }),
    st('sensor.kobra_time_remaining', 'unknown', { friendly_name: 'Kobra S1 Time remaining', unit_of_measurement: 'h', device_class: 'duration' }),
    st('sensor.kobra_current_layer', 'unknown', { friendly_name: 'Kobra S1 Current layer' }),
    st('sensor.kobra_total_layers', 'unknown', { friendly_name: 'Kobra S1 Total layers' }),
    st('sensor.kobra_nozzle_temperature', '22', { friendly_name: 'Kobra S1 Nozzle temperature', unit_of_measurement: '°C' }),
    st('sensor.kobra_bed_temperature', '19', { friendly_name: 'Kobra S1 Bed temperature', unit_of_measurement: '°C' }),
    st('sensor.kobra_pause_reason', 'unknown', { friendly_name: 'Kobra S1 Pause reason' }),
    st('button.kobra_pause', 'unavailable', { friendly_name: 'Kobra S1 Pause' }),
    st('button.kobra_resume', 'unavailable', { friendly_name: 'Kobra S1 Resume' }),
    st('button.kobra_stop', 'unavailable', { friendly_name: 'Kobra S1 Stop' }),
    st('camera.kobra_camera', 'idle', { friendly_name: 'Kobra S1 Camera', supported_features: 2 }),
    // Robotstofzuigers: de Valetudo-robot ook via HA (wordt aan de Sage-robot gekoppeld) en een losse HA-stofzuiger.
    st('vacuum.valetudo_simrobot', 'docked', { friendly_name: 'Valetudo D10S Pro', battery_level: 100, supported_features: 8192 | 4 | 16 }),
    st('vacuum.boven', 'docked', { friendly_name: 'Robot boven', battery_level: 87, supported_features: 8192 | 4 | 16 }),
    // Tuya-strip (zoals tuya-local): kleurcombinatie als paint-code, vaste scènes, en een invoerlijst met bewaarde combinaties.
    st('light.ledstrip', 'on', { friendly_name: 'Ledstrip', brightness: 168, supported_color_modes: ['color_temp', 'hs'], color_mode: 'hs', rgb_color: [255, 105, 180], color_temp_kelvin: null, min_color_temp_kelvin: 2700, max_color_temp_kelvin: 6500, effect_list: ['Scene', 'Music', 'off'], effect: 'off' }),
    st('text.ledstrip_paint', 'AAMACgAA2AMDA+AA/wMcA5oBYgPQA9gAGQPoA+gAKAPkA+g=', { friendly_name: 'Ledstrip Paint' }),
    st('select.ledstrip_scene', 'unknown', { friendly_name: 'Ledstrip Scene', options: ['Iceland blue', 'Northern lights', 'Christmas eve', 'Party', 'Meditation'] }),
    st('input_select.led_strip_paint_presets', 'Blauw, paars, rood, oranje | AAMACgAA2AMDA+AA/wMcA5oBYgPQA9gAGQPoA+gAKAPkA+g=', { friendly_name: 'LED strip paint-presets', options: ['Paars, roze, oranje, geel | AAMACgABHQMJAuEBUgKLA+gBUwPQA9gAGQPoA+gAOwLoA+Q=', 'Blauw, paars, rood, oranje | AAMACgAA2AMDA+AA/wMcA5oBYgPQA9gAGQPoA+gAKAPkA+g=', 'Roze | AAEAFAABIgOiA+g=', 'Wit | AAEAFAAAAAAAA+g=', 'Groen, cyaan, paars | AAMACgAAXAFzA2MAwQKjA9wAwQPkA9wBAwKwA+A='] })
  ].map(s => [s.entity_id, s]))
  const areas = [{ area_id: 'keuken', name: 'Keuken' }, { area_id: 'woonkamer', name: 'Woonkamer' }, { area_id: 'hal', name: 'Hal' }, { area_id: 'zolder', name: 'Zolder' }]
  const energyEnt = [['sensor.wasmachine_energie', 'dev_was'], ['sensor.wasmachine_vermogen', 'dev_was'], ['sensor.vaatwasser_energie', 'dev_vaat'], ['sensor.vaatwasser_vermogen', 'dev_vaat'], ['sensor.koelkast_energie', 'dev_koel'], ['sensor.koelkast_vermogen', 'dev_koel']].map(([entity_id, device_id]) => ({ entity_id, device_id, platform: 'template' }))
  // Zigbee2MQTT-discovery (alleen simulator): apparaat met identifiers ['mqtt', 'zigbee2mqtt_<ieee>'] en vier sensoren.
  const zbEnt = []
  function addZigbee(ieee, { vendor = 'Aqara', model = 'WSDCGQ11LM', twice = false } = {}) {
    const mk = n => {
      const did = 'dev_zb_' + ieee.slice(-6) + (n ? '_' + n : '')
      devices.push({ id: did, area_id: null, name: vendor + ' ' + model, manufacturer: vendor, model, identifiers: [['mqtt', 'zigbee2mqtt_' + ieee]] })
      const base = 'sensor.' + ieee + (n ? '_' + n : '') + '_'
      for (const [suf, cls, unit, val, cat] of [['temperature', 'temperature', '°C', '21.2'], ['humidity', 'humidity', '%', '46'], ['battery', 'battery', '%', '98', 'diagnostic'], ['linkquality', null, 'lqi', '124', 'diagnostic']]) {
        zbEnt.push({ entity_id: base + suf, device_id: did, platform: 'mqtt', entity_category: cat || null })
        set(base + suf, val, { friendly_name: vendor + ' ' + model + ' ' + suf, unit_of_measurement: unit, ...(cls ? { device_class: cls } : {}), state_class: 'measurement' })
      }
    }
    mk(0); if (twice) mk(2)
    for (const c of conns) for (const [t, id] of Object.entries(c.reg || {})) if (/registry_updated$/.test(t)) c.send({ id, type: 'event', event: { event_type: t, data: { action: 'create' } } })
  }
  const psnEnt = [{ entity_id: 'media_player.playstation_5', platform: 'playstation_network', device_id: 'dev_ps5', translation_key: 'playstation' }, { entity_id: 'sensor.speler_aan_het_spelen', platform: 'playstation_network', device_id: 'dev_psn', translation_key: 'now_playing' }, { entity_id: 'sensor.speler_onlinestatus', platform: 'playstation_network', device_id: 'dev_psn', translation_key: 'online_status' }, { entity_id: 'image.speler_aan_het_spelen', platform: 'playstation_network', device_id: 'dev_psn', translation_key: 'now_playing_image' }]
  const entities = [...['sensor.kobra_status', 'binary_sensor.kobra_printing', 'binary_sensor.kobra_paused', 'event.kobra_print_event', 'sensor.kobra_file_name', 'sensor.kobra_progress', 'sensor.kobra_time_remaining', 'sensor.kobra_current_layer', 'sensor.kobra_total_layers', 'sensor.kobra_nozzle_temperature', 'sensor.kobra_bed_temperature', 'sensor.kobra_pause_reason', 'button.kobra_pause', 'button.kobra_resume', 'button.kobra_stop', 'camera.kobra_camera'].map(e => [e, null, 'dev_kobra']), ['light.kookeiland', 'keuken'], ['light.koffiecorner', 'keuken'], ['light.eettafel', 'woonkamer'], ['light.pui', 'woonkamer'], ['light.hal', null, 'dev_hal'], ['media_player.keuken', 'keuken'], ['media_player.tv_woonkamer', 'woonkamer'], ['media_player.radio', 'woonkamer'], ['cover.rolluik_woonkamer', 'woonkamer'], ['cover.zonwering', 'woonkamer'], ['climate.thermostaat', 'woonkamer'], ['climate.airco_keuken', 'keuken'], ['climate.airco_hal', 'hal'], ['climate.vloer', 'woonkamer'], ['media_player.ma_hal', 'hal'], ['light.ledstrip', 'woonkamer', 'dev_strip'], ['camera.voordeur', 'hal', 'dev_bell'], ['camera.voordeur_foto', 'hal', 'dev_bell'], ['binary_sensor.voordeur_bezoeker', null, 'dev_bell'], ['binary_sensor.voordeur_beweging', null, 'dev_bell'], ['camera.achtertuin', 'woonkamer'], ['camera.zolder', 'woonkamer'], ['text.ledstrip_paint', null, 'dev_strip'], ['select.ledstrip_scene', null, 'dev_strip']].map(([entity_id, area_id, device_id]) => ({ entity_id, area_id, device_id: device_id || null, platform: ['media_player.keuken', 'media_player.radio', 'media_player.ma_hal'].includes(entity_id) ? 'music_assistant' : entity_id.split('.')[0] === 'media_player' ? 'cast' : 'demo', unique_id: { 'media_player.keuken': 'apaecf000001', 'media_player.ma_hal': 'apaecf000002', 'media_player.radio': 'RINCON_TEST01400' }[entity_id] || entity_id }))
  const devices = [{ id: 'dev_ps5', area_id: 'woonkamer', name: 'PlayStation 5', via_device_id: 'dev_psn' }, { id: 'dev_psn', area_id: 'woonkamer', name: 'speler' }, { id: 'dev_kobra', area_id: 'zolder', name: 'Kobra S1' }, { id: 'dev_hal', area_id: 'hal' }, { id: 'dev_strip', area_id: 'woonkamer', name: 'Ledstrip' }, { id: 'dev_bell', area_id: 'hal', name: 'Deurbel' }]
  // Keuken (Home Connect, zoals de echte koppeling): oven en combimagnetron, entiteiten op BSH-sleutel in unique_id.
  const hcDev = { aa11bb22cc33: { slug: 'oven', name: 'Oven', model: 'HB1', mw: false }, dd44ee55ff66: { slug: 'magnetron', name: 'Magnetron', model: 'CM1', mw: true } }
  const hcProgs = d => d.mw ? ['Hot air (Heating mode)', 'Top bottom heating (Heating mode)', '90 watt', '180 watt', '360 watt', '600 watt', 'Max', 'Pizza mit duennem boden 1 stueck'] : ['Hot air', 'Top bottom heating', 'Grill large area', 'Pizza setting', 'Keep warm', 'Rinderrouladen']
  const hcEnt = []
  for (const [dev, d] of Object.entries(hcDev)) {
    devices.push({ id: dev, area_id: 'keuken', name: d.name, name_by_user: null, model: d.model })
    const add = (domain, key, state, attrs = {}) => {
      const id = domain + '.keuken_' + d.slug + '_' + key.split('.').pop().replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/-/g, '_')
      states.set(id, st(id, state, { friendly_name: d.name + ' ' + key.split('.').pop(), ...attrs }))
      hcEnt.push({ entity_id: id, platform: 'homeconnect', device_id: dev, unique_id: 'SIEMENS-' + d.model + '-ABCDEF' + dev.slice(0, 6).toUpperCase() + '-' + key })
      return id
    }
    d.e = {
      program: add('select', 'program', 'unknown', { options: hcProgs(d) }),
      active: add('sensor', 'active-program', 'unknown'),
      start: add('button', 'start', 'unknown'), stop: add('button', 'stop', 'unavailable'),
      pause: add('button', 'BSH.Common.Command.PauseProgram', 'unavailable'), resume: add('button', 'BSH.Common.Command.ResumeProgram', 'unavailable'),
      duration: add('number', 'BSH.Common.Option.Duration', 'unavailable', { min: 1, max: 86340, step: 1, unit_of_measurement: 's' }),
      setpoint: add('number', 'Cooking.Oven.Option.SetpointTemperature', 'unavailable', { min: 30, max: d.mw ? 275 : 300, step: d.mw ? 1 : 5, unit_of_measurement: '°C' }),
      cavity: add('sensor', 'Cooking.Oven.Status.CurrentCavityTemperature', '21.0', { unit_of_measurement: '°C' }),
      remaining: add('sensor', 'BSH.Common.Option.RemainingProgramTime', 'unavailable', { unit_of_measurement: 's' }),
      op: add('sensor', 'BSH.Common.Status.OperationState', 'Inactive', { value: 'BSH.Common.EnumType.OperationState.Inactive' }),
      door: add('binary_sensor', 'BSH.Common.Status.DoorState', 'off'),
      remoteStart: add('binary_sensor', 'BSH.Common.Status.RemoteControlStartAllowed', 'on'),
      localControl: add('binary_sensor', 'BSH.Common.Status.LocalControlActive', 'off'),
      childLock: add('switch', 'BSH.Common.Setting.ChildLock', 'off'),
      connection: add('binary_sensor', 'connection', 'on'),
      preheatDone: add('binary_sensor', 'Cooking.Oven.Event.PreheatFinished', 'off')
    }
    if (d.mw) d.e.power = add('select', 'Cooking.Oven.Option.MicrowavePower', 'unavailable', { options: ['Off', '90 watt', '180 watt', '360 watt', '600 watt', '1000 watt'] })
  }
  // Vaatwasser zoals de echte (Bosch): unique_id begint met alleen cijfers (haId), apparaat draagt die haId als identifier.
  {
    const dev = 'ee77ff889900', hid = '011060389287003330', d = { slug: 'vaatwasser', name: 'Vaatwasser', dw: true }
    hcDev[dev] = d
    devices.push({ id: dev, area_id: 'keuken', name: d.name, name_by_user: null, model: 'SMV6', identifiers: [['homeconnect', hid]] })
    const add = (domain, key, state, attrs = {}) => {
      const id = domain + '.keuken_vaatwasser_' + key.split('.').pop().replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/-/g, '_')
      states.set(id, st(id, state, { friendly_name: 'Vaatwasser ' + key.split('.').pop(), ...attrs }))
      hcEnt.push({ entity_id: id, platform: 'homeconnect', device_id: dev, unique_id: hid + '-' + key })
      return id
    }
    d.e = {
      program: add('select', 'program', 'Eco 50', { options: ['1', 'Auto 2', 'Eco 50', 'Glas 40', 'Intensiv 70', 'Machine care', 'Night wash', 'Quick 65'] }),
      active: add('sensor', 'active-program', 'unknown'),
      start: add('button', 'start', 'unknown'), stop: add('button', 'stop', 'unavailable'), abort: add('button', 'BSH.Common.Command.AbortProgram', 'unknown'),
      remaining: add('sensor', 'BSH.Common.Option.RemainingProgramTime', 'unavailable', { unit_of_measurement: 's' }),
      progress: add('sensor', 'BSH.Common.Option.ProgramProgress', 'unavailable'),
      dwPhase: add('sensor', 'Dishcare.Dishwasher.Status.ProgramPhase', 'unknown'),
      finishAt: add('sensor', 'finish-at', 'unavailable', { device_class: 'timestamp' }),
      op: add('sensor', 'BSH.Common.Status.OperationState', 'Ready', { value: 'BSH.Common.EnumType.OperationState.Ready' }),
      door: add('binary_sensor', 'BSH.Common.Status.DoorState', 'off'),
      remoteStart: add('binary_sensor', 'BSH.Common.Status.RemoteControlStartAllowed', 'on'),
      connection: add('binary_sensor', 'connection', 'on'),
      salt: add('binary_sensor', 'Dishcare.Dishwasher.Event.SaltLack', 'on'),
      rinseAid: add('binary_sensor', 'Dishcare.Dishwasher.Event.RinseAidLack', 'off')
    }
  }
  const hcTick = new Map()
  entities.push(...hcEnt)
  const conns = new Set()
  const calls = []
  const favs = new Set([3]), maQueue = [{ id: 'qi4', t: 4 }, { id: 'qi2', t: 2 }, { id: 'qi5', t: 5 }]
  const MA_TOKEN = 'ma-token'
  // Voorbeeldagenda's rond vandaag (Europe/Amsterdam), in de vorm van calendar.get_events.
  const { midnight, addDate, today: todayIn } = require('../lib/agenda.cjs')
  const at = (offset, hm) => { const d = addDate(todayIn('Europe/Amsterdam'), offset), base = Date.parse(midnight(d, 'Europe/Amsterdam')); const [h, mi] = hm.split(':').map(Number); const ms = base + (h * 60 + mi) * 60000; const off = midnight(d, 'Europe/Amsterdam').slice(19); return new Date(ms + (off[0] === '-' ? -1 : 1) * (Number(off.slice(1, 3)) * 60 + Number(off.slice(4))) * 60000).toISOString().slice(0, 19) + off }
  const les = (o, s, e, vak, lok, status = 'Geroosterd Automatisch') => ({ start: at(o, s), end: at(o, e), summary: vak.slice(0, 2).toLowerCase() + ' - abc - 1a', description: 'Lesuur: 1\nVak: ' + vak + '\nDocent: X\nStatus: ' + status + '\nSoort: Les', location: lok })
  const calendars = {
    'calendar.rooster_leerling': () => [
      les(0, '08:30', '09:20', 'Nederlandse taal', 'B12'), les(0, '09:20', '10:10', 'wiskunde', 'C04'), les(0, '10:30', '11:20', 'Engelse taal', 'A08'),
      les(0, '11:20', '12:10', 'biologie', 'B06'), les(0, '12:10', '13:00', 'Duitse taal', 'A04', 'Vervallen Automatisch'), les(0, '13:05', '13:55', 'geschiedenis', 'A11'),
      les(0, '13:55', '14:45', 'lichamelijke opvoeding', 'Zaal 2', 'Vervallen Automatisch'),
      { start: at(0, '15:00'), end: at(0, '15:30'), summary: 'Proefwerk Frans', description: 'Soort: Toets', location: '' },
      les(1, '08:30', '09:20', 'wiskunde', 'C04', 'Vervallen Automatisch'), les(1, '09:20', '10:10', 'Engelse taal', 'A08', 'Vervallen Automatisch'),
      les(2, '08:30', '09:20', 'wiskunde', 'C04'), les(2, '09:20', '12:10', 'Een heel lang vak met een naam die niet op één regel past', 'B12')
    ],
    // PostNL zet de afzender als titel; het pakket-icoon komt van de agenda zelf.
    'calendar.postnl_bezorgingen': () => [{ start: at(0, '08:00'), end: at(0, '18:00'), summary: 'Kiwi Electronics B.V.', description: 'Status: in_transit' }],
    'calendar.gezin': () => [
      { start: at(0, '15:30'), end: at(0, '16:00'), summary: 'Tandarts', location: 'Dorpsstraat 1' },
      { start: addDate(todayIn('Europe/Amsterdam'), 0), end: addDate(todayIn('Europe/Amsterdam'), 1), summary: 'Oud papier ophalen' },
      { start: at(-1, '18:00'), end: at(-1, '19:00'), summary: 'Samen eten' },
      { start: at(1, '15:00'), end: at(1, '16:00'), summary: 'Bibliotheek <b>niet vet</b>' },
      { start: at(7, '16:00'), end: at(7, '16:30'), summary: 'Kapper' }
    ],
    'calendar.sport': () => [
      { start: at(0, '17:00'), end: at(0, '18:00'), summary: 'Dansles' },
      { start: at(0, '19:00'), end: at(0, '20:00'), summary: 'Taekwondo training' },
      { start: at(0, '19:30'), end: at(0, '20:30'), summary: 'Zwemmen' }
    ]
  }
  const motors = new Map()
  const subs = []
  function set(id, state, attrs) {
    const old = states.get(id) || { entity_id: id, attributes: {}, last_changed: now(), context: {} }
    const next = { ...old, state, attributes: { ...old.attributes, ...attrs }, last_updated: now() }
    states.set(id, next)
    for (const c of conns) for (const sub of c.subs) c.send({ id: sub, type: 'event', event: { event_type: 'state_changed', data: { entity_id: id, old_state: old, new_state: next } } })
  }
  // Gesimuleerde print. Ruwe waarden zoals de Anycubic-integratie: status idle/printing/paused/stopped/error, uren resterend.
  const kobra = (() => {
    let pct = 0, timer = null, mode = 'idle'
    const iso = () => new Date().toISOString().replace('Z', '+00:00')
    const ev = type => set('event.kobra_print_event', iso(), { event_type: type, filename: 'telefoonhouder.gcode' })
    const btns = (p, r, s) => { set('button.kobra_pause', p ? 'unknown' : 'unavailable', {}); set('button.kobra_resume', r ? 'unknown' : 'unavailable', {}); set('button.kobra_stop', s ? 'unknown' : 'unavailable', {}) }
    const push = () => {
      set('sensor.kobra_progress', String(Math.round(pct)), {}); set('sensor.kobra_current_layer', String(Math.round(pct * 2)), {})
      set('sensor.kobra_time_remaining', ((100 - pct) / 100 * 1.2).toFixed(2), {})
    }
    const status = v => { mode = v; set('sensor.kobra_status', v, {}); set('binary_sensor.kobra_printing', v === 'printing' ? 'on' : 'off', {}); set('binary_sensor.kobra_paused', v === 'paused' ? 'on' : 'off', {}) }
    const tick = () => { if (mode !== 'printing') return; pct = Math.min(100, pct + 1); push(); if (pct >= 100) finish() }
    function start() { pct = 0; set('sensor.kobra_file_name', '1226-1340-Telefoonhouder_plate(01)_PLA_0.2_1h12m.gcode', {}); set('sensor.kobra_total_layers', '200', {}); set('sensor.kobra_nozzle_temperature', '215', {}); set('sensor.kobra_bed_temperature', '60', {}); status('printing'); push(); ev('started'); btns(1, 0, 1); clearInterval(timer); timer = setInterval(tick, Number(process.env.SIM_PRINT_TICK || 1000)); timer.unref?.() }
    function finish() { pct = 100; push(); set('sensor.kobra_time_remaining', '0.0', {}); status('idle'); ev('finished'); btns(0, 0, 0); clearInterval(timer) }
    return { start, finish, status, pause() { status('paused'); ev('paused'); btns(0, 1, 1) }, resume() { status('printing'); ev('resumed'); btns(1, 0, 1) }, stop() { status('stopped'); ev('stopped'); btns(0, 0, 0); clearInterval(timer) } }
  })()
  // Hoezen zoals Home Assistant ze via /api/media_player_proxy levert (alleen met token).
  const streams = { n: 0 } // open camerastreams, voor tests (GET /sim/streams)
  const server = http.createServer((req, res) => {
    if (req.url === '/sim/streams') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(streams)) }
    // Externe wijziging nabootsen (alsof iemand in Home Assistant schakelt), voor tests: /sim/set?e=light.x&s=on&b=128 of s=gone.
    // 3D-printer: /sim/print?start (snel: 1% per seconde), ?finish, ?error, ?offline
    if (req.url.startsWith('/sim/zb?')) {
      const q = new URL(req.url, 'http://x').searchParams, zb = globalThis.__zbSim
      if (!zb) { res.writeHead(404); return res.end() }
      if (q.get('join')) zb.join(q.get('join'), { supported: q.get('supported') || 'true', ha: q.get('ha') || 'now', interviewFirst: q.get('first') === 'interview', model: q.get('model') || undefined, vendor: q.get('vendor') || undefined })
      if (q.get('bridge')) zb.bridge(q.get('bridge'))
      if (q.get('noack')) zb.z.noack = q.get('noack') === '1'
      if (q.get('err')) zb.z.err = q.get('err') === '1'
      if (q.get('endin')) zb.z.endIn = Number(q.get('endin'))
      if (q.get('down')) zb.z.downUntil = Date.now() + Number(q.get('down'))
      if (q.get('forget')) { zb.z.devices = zb.z.devices.filter(d => d.ieee_address !== q.get('forget')); zb.devices() }
      if (q.get('drop')) zb.drop()
      if (q.get('open')) zb.setOpen(Number(q.get('open')))
      if (q.get('twice')) addZigbee(q.get('twice'), { twice: true })
      res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ open: zb.z.open, log: zb.log.slice(-400) }))
    }
    if (req.url.startsWith('/sim/print?')) {
      const q = req.url.slice(11)
      if (q === 'start') kobra.start()
      else if (q === 'finish') kobra.finish()
      else if (q === 'error') { kobra.status('error'); set('sensor.kobra_pause_reason', 'Filament op') }
      else if (q === 'offline') for (const id of [...states.keys()].filter(k => k.includes('kobra'))) set(id, 'unavailable', {})
      res.writeHead(200); return res.end()
    }
    if (req.url.startsWith('/sim/set?')) {
      const q = new URL(req.url, 'http://x').searchParams, id = q.get('e'), cur = states.get(id)
      if (q.get('s') === 'gone') { states.delete(id); for (const c of conns) for (const sub of c.subs) c.send({ id: sub, type: 'event', event: { event_type: 'state_changed', data: { entity_id: id, old_state: cur, new_state: null } } }) }
      else if (cur) set(id, q.get('s'), q.has('b') ? { brightness: Number(q.get('b')) } : {})
      res.writeHead(cur ? 200 : 404); return res.end()
    }
    // Nagebootste Music Assistant-server: POST /ma/api met Bearer-token.
    if (req.url === '/ma/api' && req.method === 'POST') {
      let raw = ''
      req.on('data', c => { raw += c })
      req.on('end', () => {
        const out = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)) }
        if (req.headers.authorization !== 'Bearer ' + MA_TOKEN) return out(401, { error: 'unauthorized' })
        let m; try { m = JSON.parse(raw) } catch { return out(400, { error: 'bad json' }) }
        calls.push({ ma: m.command, args: m.args })
        const a = m.args || {}
        const names = { 1: 'Blue in Green', 2: 'So What', 4: 'Hibernation', 5: 'Een heel lang nummer met een titel die echt niet op één regel past' }
        const players = [
          { player_id: 'apaecf000001', provider: 'airplay--x1', name: 'Keuken HomePod', available: true, type: 'player', device_info: { manufacturer: 'Apple', model: 'HomePod' }, group_members: states.get('media_player.keuken').attributes.group_members?.length ? ['apaecf000001', 'apaecf000002'] : [], can_group_with: ['airplay--x1'] },
          { player_id: 'apaecf000002', provider: 'airplay--x1', name: 'Hal HomePod mini', available: true, type: 'player', device_info: { manufacturer: 'Apple', model: 'HomePod mini' }, group_members: [], can_group_with: ['airplay--x1'] },
          { player_id: 'RINCON_TEST01400', provider: 'sonos--s1', name: 'Woonkamer Radio', available: true, type: 'player', device_info: { manufacturer: 'Sonos', model: 'Era 100' }, group_members: [], can_group_with: ['sonos--s1'] }
        ]
        const pid = { apaecf000001: 'media_player.keuken', apaecf000002: 'media_player.ma_hal', RINCON_TEST01400: 'media_player.radio' }
        switch (m.command) {
          case 'players/all': return out(200, players)
          case 'music/item_by_uri': { const pl = /playlist/.test(a.uri), id = a.uri.split('/').pop(); return out(200, { media_type: pl ? 'playlist' : /album/.test(a.uri) ? 'album' : 'track', item_id: id, provider: a.uri.split(':')[0], uri: a.uri, name: pl ? 'Christmas Songs Top 100' : 'Yellow - Single', owner: 'Apple Music', image: null }) }
          case 'music/playlists/playlist_tracks': case 'music/albums/album_tracks':
            return out(200, ['Last Christmas', 'All I Want for Christmas Is You', 'Driving Home for Christmas', 'Een heel lang nummer met een titel die echt niet op één regel past', 'Jingle Bell Rock', 'Feliz Navidad'].map((name, i) => ({ media_type: 'track', item_id: 't' + i, provider: 'apple_music', uri: 'apple_music://track/x' + i, name, artists: [{ name: ['Wham!', 'Mariah Carey', 'Chris Rea', 'Iemand', 'Bobby Helms', 'José Feliciano'][i] }], duration: 200 + i * 17 })))
          case 'player_queues/play_media': return out(200, null)
          case 'music/recommendations': return out(200, [{ item_id: 'recently_played', provider: 'library', name: 'Recently played', items: [] }, { item_id: 'recent', provider: 'apple_music--x', name: 'Onlangs afgespeeld', items: [] }])
          case 'music/recommendations/items': return a.provider === 'library' ? out(200, [{ media_type: 'album', uri: 'apple_music://album/yellow', name: 'Yellow - Single', artists: [{ name: 'Dean Lewis' }], provider: 'apple_music' }, { media_type: 'playlist', uri: 'apple_music://playlist/pl.kerst', name: 'Christmas Songs Top 100', provider: 'apple_music' }]) : out(200, [{ media_type: 'playlist', uri: 'apple_music://playlist/x', name: 'Verkeerde rij', provider: 'apple_music' }])
          case 'music/recently_played_items': return out(200, [{ media_type: 'playlist', uri: 'apple_music://playlist/pl.kerst', name: 'Christmas Songs Top 100', provider: 'apple_music', image: { path: 'http://127.0.0.1:' + server.address().port + '/img/cover?k', provider: 'apple_music', remotely_accessible: true } }, { media_type: 'track', uri: 'apple_music://track/1440', name: 'Yellow', artists: [{ name: 'Dean Lewis' }], provider: 'apple_music', image: null }, { media_type: 'radio', uri: 'library://radio/1', name: 'NPO Radio 2', provider: 'library' }].slice(0, a.limit || 10))
          case 'player_queues/get_active_queue': return a.player_id === 'apaecf000001' ? out(200, { queue_id: 'qk', current_index: 0 }) : out(200, null)
          case 'player_queues/items': return out(200, maQueue.slice(Math.max(0, (a.offset || 0) - 1), Math.max(0, (a.offset || 0) - 1) + (a.limit || 10)).map(q => ({ queue_item_id: q.id, name: names[q.t], media_item: { media_type: 'track', uri: 'library://track/' + q.t, name: names[q.t], artists: [{ name: 'Artiest ' + q.t }], favorite: favs.has(q.t) }, image: { path: '/img/cover', provider: 'builtin', remotely_accessible: false } })))
          case 'player_queues/delete_item': { const i = maQueue.findIndex(q => q.id === a.item_id_or_index); if (i < 0) return out(404, { error: 'not found' }); maQueue.splice(i, 1); return out(200, null) }
          case 'player_queues/move_item': { const i = maQueue.findIndex(q => q.id === a.queue_item_id), j = i + a.pos_shift; if (i < 0 || j < 0 || j >= maQueue.length) return out(400, { error: 'bad move' }); const [x] = maQueue.splice(i, 1); maQueue.splice(j, 0, x); return out(200, null) }
          case 'music/favorites/add_item': { const n = /library:\/\/track\/(\d+)/.exec(a.item); if (n) favs.add(Number(n[1])); return out(200, null) }
          case 'music/favorites/remove_item': favs.delete(Number(a.library_item_id)); return out(200, null)
          case 'players/cmd/set_members': {
            const host = pid[a.target_player]
            if ((a.player_ids_to_add || []).some(x => !players.find(p => p.player_id === a.target_player).can_group_with.includes(players.find(p => p.player_id === x)?.provider))) return out(400, { error: 'cannot group' })
            set(host, states.get(host).state, { group_members: [host, ...(a.player_ids_to_add || []).map(x => pid[x])] }); return out(200, null)
          }
          case 'players/cmd/ungroup': { for (const id of Object.values(pid)) { const g = states.get(id).attributes.group_members || []; if (g.includes(pid[a.player_id])) set(id, states.get(id).state, { group_members: [] }) } return out(200, null) }
          default: return out(404, { error_code: 'invalid_command', details: 'Onbekend commando ' + m.command })
        }
      })
      return
    }
    // Camera's zoals Home Assistant ze levert: /api/camera_proxy (foto) en /api/camera_proxy_stream (MJPEG), alleen met token.
    const cam = req.url.split('?')[0].match(/^\/api\/camera_proxy(_stream)?\/(camera\.[a-z0-9_]+)$/)
    if (cam) {
      if (req.headers.authorization !== 'Bearer ' + token) { res.statusCode = 401; return res.end() }
      const st = states.get(cam[2]), fsx = require('node:fs'), pth = require('node:path')
      if (!st || st.state === 'unavailable') { res.statusCode = 500; return res.end() }
      const pics = cam[2] === 'camera.achtertuin' ? ['cam-tuin.jpg'] : ['cam-voordeur.jpg', 'cam-voordeur2.jpg']
      if (!cam[1]) { res.writeHead(200, { 'Content-Type': 'image/jpeg' }); return res.end(fsx.readFileSync(pth.join(__dirname, 'media', pics[0]))) }
      res.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace;boundary=frame' })
      let i = 0
      const frame = () => { const b = fsx.readFileSync(pth.join(__dirname, 'media', pics[i++ % pics.length])); res.write('--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ' + b.length + '\r\n\r\n'); res.write(b); res.write('\r\n') }
      // SIM_CAM_DELAY: vertraagde stream nabootsen (ms tot het eerste beeld).
      const t0 = setTimeout(() => { frame(); timer = setInterval(frame, 500) }, Number(process.env.SIM_CAM_DELAY || 0))
      let timer = null
      streams.n++
      req.on('close', () => { clearTimeout(t0); clearInterval(timer); streams.n-- })
      return
    }
    const file = { '/api/media_player_proxy/media_player.keuken': ['cover.png', 'application/octet-stream'], '/api/media_player_proxy/media_player.tv_woonkamer': ['poster.svg', 'image/svg+xml'] }[req.url.split('?')[0]]
    // Afbeeldingen zoals Music Assistant ze via zijn imageproxy aanbiedt (zonder token).
    if (req.url.startsWith('/img/cover') || (req.url.startsWith('/ma/imageproxy') && req.headers.authorization === 'Bearer ' + MA_TOKEN)) { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(require('node:fs').readFileSync(require('node:path').join(__dirname, 'media', 'cover.png'))) }
    if (file && req.headers.authorization === 'Bearer ' + token) {
      res.writeHead(200, { 'Content-Type': file[1] }); return res.end(require('node:fs').readFileSync(require('node:path').join(__dirname, 'media', file[0])))
    }
    res.statusCode = file ? 401 : 404; res.end()
  })
  server.on('upgrade', (req, socket) => {
    if (req.url !== '/api/websocket') return socket.destroy()
    let authed = false
    const conn = wsAccept(req, socket, (m, c) => {
      if (!authed) {
        if (m.type === 'auth' && m.access_token === token) { authed = true; c.send({ type: 'auth_ok', ha_version: '2026.12.0' }) }
        else { c.send({ type: 'auth_invalid', message: 'Invalid access token' }); c.close() }
        return
      }
      const ok = result => c.send({ id: m.id, type: 'result', success: true, result })
      const fail = message => c.send({ id: m.id, type: 'result', success: false, error: { code: 'service_validation_error', message } })
      if (m.type === 'get_config') ok({ location_name: 'Thuis', time_zone: 'Europe/Amsterdam' })
      else if (m.type === 'get_states') ok([...states.values()])
      else if (m.type === 'subscribe_events') { if (m.event_type === 'state_changed') c.subs.push(m.id); else (c.reg ||= {})[m.event_type] = m.id; subs.push(m.event_type); ok(null) }
      else if (m.type === 'config/area_registry/list') ok(areas)
      else if (m.type === 'config/entity_registry/list') ok([...entities, ...psnEnt, ...energyEnt, ...zbEnt])
      else if (m.type === 'config/device_registry/list') ok(devices)
      else if (m.type === 'ping') c.send({ id: m.id, type: 'pong' })
      else if (m.type === 'media_player/browse_media') { calls.push({ browse: m.media_content_id }); ok({ title: 'Lijst ' + m.media_content_id.split('/').pop(), media_content_id: m.media_content_id, thumbnail: null, children: [1, 2, 4].map(n => ({ title: 'Nummer ' + n, media_content_id: 'library://track/' + n, media_content_type: 'track', thumbnail: null })) }) }
      else if (m.type === 'energy/get_prefs') ok({
        energy_sources: [
          { type: 'grid', flow_from: [{ stat_energy_from: 'sensor.p1_import_t1' }, { stat_energy_from: 'sensor.p1_import_t2' }], flow_to: [{ stat_energy_to: 'sensor.p1_export' }], cost_adjustment_day: 0 },
          { type: 'solar', stat_energy_from: 'sensor.omvormer_energie' },
          { type: 'gas', stat_energy_from: 'sensor.gasmeter' }
        ],
        device_consumption: [{ stat_consumption: 'sensor.wasmachine_energie' }, { stat_consumption: 'sensor.vaatwasser_energie' }, { stat_consumption: 'sensor.koelkast_energie', name: 'Koelkast' }]
      })
      else if (m.type === 'recorder/statistics_during_period') ok(fakeStats(m))
      // Geschiedenis (minimaal formaat): vermogen en gasdebiet per 20 s, met een gat van vijf minuten in het debiet.
      else if (m.type === 'history/history_during_period') {
        const a = Date.parse(m.start_time), b = Math.min(Date.parse(m.end_time), Date.now()), out = {}
        for (const id of m.entity_ids) {
          const rows = []
          for (let t = a; t < b; t += 2e4) {
            const k = t / 6e4
            let v = id === 'sensor.p1_vermogen' ? 420 + 380 * (Math.sin(k / 6) + 1) + (Math.floor(k) % 17 < 3 ? 1700 : 0)
              : id === 'sensor.omvormer_vermogen' ? Math.max(0, 1.2 + 0.5 * Math.sin(k / 9)) : id === 'sensor.gas_debiet' ? Math.max(0, 0.15 * Math.sin(k / 8) + 0.08) : null
            if (v === null) continue
            const gap = id === 'sensor.gas_debiet' && b - t > 20 * 6e4 && b - t < 25 * 6e4
            rows.push({ s: gap ? 'unavailable' : String(Math.round(v * 1000) / 1000), lu: t / 1000 })
          }
          out[id] = rows
        }
        ok(out)
      }
      else if (m.type === 'call_service' && m.domain === 'weather' && m.service === 'get_forecasts') {
        const id = m.target.entity_id, hourly = m.service_data.type === 'hourly', base = Date.now() - Date.now() % 36e5
        const conds = hourly ? ['rainy', 'rainy', 'rainy', 'cloudy', 'cloudy', 'partlycloudy', 'partlycloudy', 'clear-night', 'clear-night', 'cloudy', 'rainy', 'rainy'] : ['rainy', 'cloudy', 'rainy', 'sunny', 'partlycloudy', 'snowy', 'cloudy']
        const forecast = conds.map((c, i) => ({ datetime: new Date(hourly ? base + i * 36e5 : base + i * 864e5).toISOString(), condition: c, temperature: hourly ? 7 - Math.round(i / 3) : 9 + (i % 3), templow: hourly ? undefined : 2 + (i % 2), precipitation: /rain/.test(c) ? 1.2 : 0, precipitation_probability: /rain|snow/.test(c) ? 80 - i * 3 : 10, wind_speed: 20 + i }))
        ok({ context: {}, response: { [id]: { forecast } } })
      }
      else if (m.type === 'config_entries/get') ok(m.domain === 'music_assistant' ? [{ entry_id: 'MAENTRY1', domain: 'music_assistant', title: 'Music Assistant', state: 'loaded' }] : m.domain === 'mqtt' ? [{ entry_id: 'MQTT1', domain: 'mqtt', title: 'Mosquitto', state: process.env.SIM_NO_MQTT ? 'not_loaded' : 'loaded' }] : [])
      else if (m.type === 'call_service' && ['select', 'number', 'button'].includes(m.domain) && Object.values(hcDev).some(d => Object.values(d.e).includes(m.service_data?.entity_id || m.target?.entity_id))) {
        const eid = m.service_data?.entity_id || m.target?.entity_id, d = Object.values(hcDev).find(x => Object.values(x.e).includes(eid))
        calls.push({ domain: m.domain, service: m.service, service_data: { ...m.service_data, entity_id: eid } })
        const e = d.e, op = () => states.get(e.op).state, setOp = v => set(e.op, v, { value: 'BSH.Common.EnumType.OperationState.' + v })
        const stopTick = () => { clearInterval(hcTick.get(e.op)); hcTick.delete(e.op) }
        const tick = () => { stopTick(); hcTick.set(e.op, setInterval(() => {
          if (op() !== 'Run') return
          if (d.dw) { const r = Number(states.get(e.remaining).state); set(e.progress, String(Math.min(99, Math.round((1 - r / 3600) * 100)))); set(e.dwPhase, r > 1200 ? 'MainWash' : 'Drying', { value: 'Dishcare.Dishwasher.EnumType.ProgramPhase.' + (r > 1200 ? 'MainWash' : 'Drying') }) }
          const t = d.dw ? NaN : Number(states.get(e.cavity).state), target = d.dw ? NaN : Number(states.get(e.setpoint).state)
          if (!d.mw && Number.isFinite(target) && t < target) { const n = Math.min(target, t + 15); set(e.cavity, n.toFixed(1)); if (n >= target) set(e.preheatDone, 'on') }
          const r = Number(states.get(e.remaining).state)
          if (Number.isFinite(r)) { if (r <= 1) { set(e.remaining, '0'); setOp('Finished'); for (const k of ['stop', 'pause', 'resume']) if (e[k]) set(e[k], 'unavailable'); stopTick() } else set(e.remaining, String(r - 1)) }
        }, 1000).unref()) }
        if (eid === e.program && m.service === 'select_option') {
          if (!['Inactive', 'Ready', 'Finished'].includes(op())) return fail('Programma loopt al')
          set(e.program, m.service_data.option); setOp('Ready')
          if (d.dw) return ok(null)
          const mw = /watt|^Max$/.test(m.service_data.option)
          set(e.duration, mw ? '60' : 'unknown'); if (!mw) set(e.setpoint, '180')
          if (e.power) set(e.power, mw ? m.service_data.option.replace('Max', '1000 watt') : 'Off')
          return ok(null)
        }
        if (m.domain === 'number' && m.service === 'set_value') {
          if (states.get(eid).state === 'unavailable') return fail('Niet beschikbaar')
          set(eid, String(m.service_data.value))
          if (eid === e.duration && op() === 'Run') set(e.remaining, String(m.service_data.value))
          return ok(null)
        }
        if (m.domain === 'button' && m.service === 'press') {
          if (states.get(eid).state === 'unavailable') return fail('Niet beschikbaar')
          if (eid === e.start) {
            if (states.get(e.remoteStart).state !== 'on' || states.get(e.door).state === 'on') return fail('Starten op afstand niet toegestaan')
            if (op() !== 'Ready') return fail('Kies eerst een programma')
            const dur = d.dw ? 3600 : Number(states.get(e.duration).state)
            if (d.dw) set(e.finishAt, new Date(Date.now() + 3600e3).toISOString())
            set(e.active, states.get(e.program).state); if (e.preheatDone) set(e.preheatDone, 'off')
            set(e.remaining, Number.isFinite(dur) ? String(dur) : 'unavailable')
            setOp('Run'); set(e.stop, 'unknown'); if (e.pause) { set(e.pause, 'unknown'); set(e.resume, 'unavailable') } tick()
          } else if (eid === e.pause) { setOp('Pause'); set(e.pause, 'unavailable'); set(e.resume, 'unknown') }
          else if (eid === e.resume) { setOp('Run'); set(e.resume, 'unavailable'); set(e.pause, 'unknown') }
          else if (eid === e.stop || eid === e.abort) { stopTick(); setOp(d.dw ? 'Ready' : 'Inactive'); for (const k of ['stop', 'pause', 'resume']) if (e[k]) set(e[k], 'unavailable'); set(e.active, 'unknown'); set(e.remaining, 'unavailable'); if (e.duration) { set(e.duration, 'unavailable'); set(e.setpoint, 'unavailable') } if (d.dw) { set(e.progress, 'unavailable'); set(e.finishAt, 'unavailable') } }
          return ok(null)
        }
        return fail('Niet ondersteund')
      }
      else if (m.type === 'call_service' && m.domain === 'music_assistant') {
        calls.push(m)
        const d = m.service_data || {}
        const tr = (i, name, artist) => ({ media_type: 'track', uri: 'library://track/' + i, name, favorite: favs.has(i), artists: [{ name: artist }], album: { name: 'Album', image: 'http://127.0.0.1:' + server.address().port + '/img/cover?' + i } })
        const tracks = [tr(1, 'Blue in Green', 'Miles Davis'), tr(2, 'So What', 'Miles Davis'), tr(3, 'Blue in Green', 'Bill Evans'), tr(4, 'Hibernation', 'DI-RECT'), tr(5, 'Een heel lang nummer met een titel die echt niet op één regel past', 'Iemand')]
        const lists = [{ media_type: 'playlist', uri: 'library://playlist/1', name: 'Onderweg', image: 'http://127.0.0.1:' + server.address().port + '/img/cover', favorite: true }, { media_type: 'playlist', uri: 'library://playlist/2', name: 'Rustige avond', image: null }, ...['Kerst Top 100', 'Zondagochtend', 'Hardlopen', 'Nieuwe releases'].map((name, i) => ({ media_type: 'playlist', uri: 'library://playlist/' + (i + 3), name, owner: 'Apple Music', image: 'http://127.0.0.1:' + server.address().port + '/img/cover?p' + i }))]
        const radios = [['npo2', 'NPO Radio 2', true], ['538', 'Radio 538', false], ['qmusic', 'Qmusic', true], ['sky', 'Sky Radio', false], ['bnr', 'BNR Nieuwsradio', false]].map(([k, name, fav]) => ({ media_type: 'radio', uri: 'tunein://radio/' + k, name, favorite: fav, image: 'http://127.0.0.1:' + server.address().port + '/img/cover?r' + k }))
        if (m.service === 'get_library') {
          if (d.config_entry_id !== 'MAENTRY1') return fail('Onbekende installatie')
          let items = d.media_type === 'playlist' ? lists : d.media_type === 'track' ? tracks : d.media_type === 'radio' ? radios : []
          if (d.favorite) items = items.filter(x => x.favorite)
          ok({ context: {}, response: { items: items.slice(d.offset || 0, (d.offset || 0) + (d.limit || 25)), limit: d.limit, offset: d.offset || 0 } })
        } else if (m.service === 'search') {
          const q = String(d.name).toLowerCase()
          setTimeout(() => ok({ context: {}, response: { tracks: tracks.filter(x => x.name.toLowerCase().includes(q) || x.artists[0].name.toLowerCase().includes(q)), playlists: lists.filter(x => x.name.toLowerCase().includes(q)), albums: [], artists: [], radio: radios.filter(x => x.name.toLowerCase().includes(q)) } }), q.length < 3 ? 400 : 60)
        } else if (m.service === 'get_queue') {
          const id = m.target.entity_id
          if (id !== 'media_player.keuken') return fail('The player is not playing from a Music Assistant queue')
          ok({ context: {}, response: { [id]: { queue_id: 'q', active: true, current_item: { media_item: tracks[0] }, next_item: { media_item: tracks[3] }, items: [] } } })
        } else if (m.service === 'play_media') {
          const id = m.target.entity_id, t2 = tracks.find(x => x.uri === d.media_id) || lists.find(x => x.uri === d.media_id) || radios.find(x => x.uri === d.media_id)
          ok(null)
          if (d.enqueue === 'play' && t2) setTimeout(() => set(id, 'playing', { media_title: t2.name, media_artist: t2.artists?.[0]?.name || '', media_position: 0, media_position_updated_at: new Date().toISOString() }), 40)
        } else fail('Onbekende actie')
      }
      else if (m.type === 'call_service' && m.domain === 'media_player' && ['join', 'unjoin'].includes(m.service)) {
        calls.push(m)
        const id = m.target.entity_id, d = m.service_data || {}
        if (d.group_members?.includes('media_player.radio')) return fail('Player does not support grouping')
        ok(null)
        setTimeout(() => set(id, states.get(id).state, { group_members: m.service === 'join' ? [id, ...d.group_members] : [] }), 40)
      }
      else if (m.type === 'call_service' && m.domain === 'calendar' && m.service === 'get_events') {
        calls.push(m)
        const id = m.target.entity_id
        if (!m.return_response) return fail('Antwoord vereist')
        if (id === 'calendar.kapot' || !calendars[id]) return fail('Kalender niet bereikbaar')
        const from = Date.parse(m.service_data.start_date_time), to = Date.parse(m.service_data.end_date_time)
        const events = calendars[id]().filter(e => Date.parse(e.end.length === 10 ? e.end + 'T00:00:00+01:00' : e.end) > from && Date.parse(e.start.length === 10 ? e.start + 'T00:00:00+01:00' : e.start) < to)
        ok({ context: {}, response: { [id]: { events } } })
      }
      else if (m.type === 'call_service') {
        calls.push(m)
        const ids = [].concat(m.target.entity_id)
        for (const id of ids) {
          const s = states.get(id)
          if (!s) continue
          if (m.domain === 'text' && m.service === 'set_value') { setTimeout(() => set(id, String(m.service_data.value), {}), 30); continue }
          if (m.domain === 'select' && m.service === 'select_option' && id.startsWith('select.ledstrip')) { setTimeout(() => set(id, String(m.service_data.option), {}), 30); continue }
          if (m.domain === 'climate') {
            const d = m.service_data || {}
            if (m.service === 'set_hvac_mode') setTimeout(() => set(id, d.hvac_mode, { hvac_action: d.hvac_mode === 'off' ? 'off' : 'idle' }), 40)
            if (m.service === 'set_temperature') setTimeout(() => set(id, s.state, Object.fromEntries(['temperature', 'target_temp_low', 'target_temp_high'].filter(k => k in d).map(k => [k, d[k]]))), 40)
            continue
          }
          if (m.domain === 'button' && id.startsWith('button.kobra_')) {
            const a = id.slice(13)
            setTimeout(() => a === 'pause' ? kobra.pause() : a === 'resume' ? kobra.resume() : a === 'stop' ? kobra.stop() : null, Number(process.env.SIM_PRINT_DELAY || 400))
            continue
          }
          if (m.domain === 'vacuum') {
            const to = { start: 'cleaning', pause: 'paused', return_to_base: 'returning', stop: 'idle' }[m.service]
            if (to) setTimeout(() => set(id, to, {}), 30)
            if (to === 'returning') setTimeout(() => states.get(id)?.state === 'returning' && set(id, 'docked', {}), 3000)
            continue
          } else if (m.domain === 'cover') {
            // Gesimuleerde motor: 2% per stap, de stand komt via state_changed terug zoals bij Home Assistant.
            clearInterval(motors.get(id))
            const a = s.attributes, pos = Number.isFinite(a.current_position)
            if (!pos) { setTimeout(() => set(id, m.service === 'open_cover' ? 'open' : m.service === 'close_cover' ? 'closed' : s.state, {}), 30); continue }
            const end = m.service === 'stop_cover' ? a.current_position : m.service === 'open_cover' ? 100 : m.service === 'close_cover' ? 0 : m.service_data.position
            const step = () => {
              const cur = states.get(id), p = cur.attributes.current_position, dir = Math.sign(end - p)
              const np = dir ? p + dir * Math.min(2, Math.abs(end - p)) : p
              if (np === end) { clearInterval(motors.get(id)); set(id, end ? 'open' : 'closed', { current_position: end }) }
              else set(id, dir > 0 ? 'opening' : 'closing', { current_position: np })
            }
            setTimeout(() => { const iv = setInterval(step, 120); iv.unref?.(); motors.set(id, iv); step() }, 30)
            continue
          }
          if (m.domain === 'media_player') {
            const d = m.service_data || {}, st0 = s.state
            const next = { turn_on: st0 === 'off' ? 'idle' : st0, turn_off: 'off', media_play_pause: st0 === 'playing' ? 'paused' : 'playing' }[m.service] ?? st0
            const attrs = { ...s.attributes }
            if (m.service === 'volume_set') attrs.volume_level = d.volume_level
            if (m.service === 'volume_mute') attrs.is_volume_muted = d.is_volume_muted
            if (m.service === 'media_seek') { attrs.media_position = d.seek_position; attrs.media_position_updated_at = new Date().toISOString() }
            if (m.service === 'shuffle_set') attrs.shuffle = d.shuffle
            if (m.service === 'repeat_set') attrs.repeat = d.repeat
            if (m.service === 'media_play_pause') { attrs.media_position = (attrs.media_position || 0) + (st0 === 'playing' ? (Date.now() - Date.parse(attrs.media_position_updated_at || Date.now())) / 1000 : 0); attrs.media_position_updated_at = new Date().toISOString() }
            if (m.service === 'select_source') attrs.source = d.source
            if (m.service === 'media_next_track') { attrs.media_title = 'Volgend nummer'; attrs.entity_picture = null; attrs.media_position = 0; attrs.media_position_updated_at = new Date().toISOString() }
            if (m.service === 'media_previous_track') attrs.media_title = 'Vorig nummer'
            setTimeout(() => set(id, next, attrs), 30)
            continue
          }
          const on = m.service === 'turn_on' || (m.service === 'toggle' && s.state !== 'on')
          const d = m.service_data || {}
          const attrs = on ? { brightness: d.brightness_pct ? Math.round(d.brightness_pct * 2.55) : s.attributes.brightness ?? (s.attributes.supported_color_modes?.includes('onoff') ? undefined : 255) } : { brightness: null }
          if (d.color_temp_kelvin) Object.assign(attrs, { color_temp_kelvin: d.color_temp_kelvin, color_mode: 'color_temp', rgb_color: null })
          if (d.rgb_color) Object.assign(attrs, { rgb_color: d.rgb_color, color_mode: 'hs', color_temp_kelvin: null })
          setTimeout(() => set(id, on ? 'on' : 'off', attrs), 30)
        }
        ok({ context: {} })
      }
      else c.send({ id: m.id, type: 'result', success: false, error: { code: 'unknown_command', message: 'Unknown command' } })
    })
    conn.subs = []
    conns.add(conn)
    socket.on('close', () => conns.delete(conn))
    conn.send({ type: 'auth_required', ha_version: '2026.12.0' })
  })
  return new Promise(r => server.listen(port, '127.0.0.1', () => r({ server, url: 'http://127.0.0.1:' + server.address().port, token, calls, set, states, subs, addZigbee, dropAll: () => { for (const c of conns) c.socket.destroy() } })))
}

// ---------- Valetudo-kaart ----------
// Pixelcoördinaten (1 pixel = 5 cm), zoals Valetudo ze levert.
const ROOMS = {
  16: { name: 'Kitchen', rects: [[400, 400, 90, 110]] },
  17: { name: 'Living room', rects: [[400, 510, 150, 120], [490, 470, 60, 40]] },
  18: { name: 'Hallway', rects: [[490, 400, 60, 70]] },
  19: { name: 'Toilet', rects: [[550, 400, 30, 50]] },
  20: { name: '', rects: [[590, 380, 90, 130]] }
}
function rectPixels(rects) {
  const out = []
  for (const [x, y, w, h] of rects) for (let j = 0; j < h; j++) out.push(x, y + j, w)
  return out
}
function wallPixels() {
  const out = []
  for (const { rects } of Object.values(ROOMS)) for (const [x, y, w, h] of rects) {
    out.push(x - 2, y - 2, w + 4, x - 2, y - 1, w + 4, x - 2, y + h, w + 4, x - 2, y + h + 1, w + 4)
    for (let j = 0; j < h; j++) out.push(x - 2, y + j, 2, x + w, y + j, 2)
  }
  return out
}
function buildMap(sim) {
  const layers = Object.entries(ROOMS).map(([id, r]) => {
    const [x, y, w, h] = r.rects[0]
    return { __class: 'MapLayer', type: 'segment', metaData: { segmentId: id, name: r.name, active: sim.active.includes(id), area: r.rects.reduce((a, q) => a + q[2] * q[3] * 25, 0) }, pixels: [], compressedPixels: rectPixels(r.rects), dimensions: { x: { min: x, max: x + w, mid: x + w / 2 }, y: { min: y, max: y + h, mid: y + h / 2 }, pixelCount: w * h } }
  })
  layers.push({ __class: 'MapLayer', type: 'wall', metaData: {}, pixels: [], compressedPixels: wallPixels() })
  return {
    __class: 'ValetudoMap', metaData: { version: 2, nonce: String(Math.random()) }, size: { x: 5120, y: 5120 }, pixelSize: 5, layers,
    entities: [
      { __class: 'PointMapEntity', type: 'charger_location', points: [2200, 2015], metaData: {} },
      { __class: 'PointMapEntity', type: 'robot_position', points: [Math.round(sim.pos[0]), Math.round(sim.pos[1])], metaData: { angle: sim.angle } },
      ...(sim.path.length >= 4 ? [{ __class: 'PathMapEntity', type: 'path', points: sim.path.map(Math.round), metaData: {} }] : []),
      { __class: 'PolygonMapEntity', type: 'no_go_area', points: [3100, 2050, 3350, 2050, 3350, 2250, 3100, 2250], metaData: {} },
      { __class: 'LineMapEntity', type: 'virtual_wall', points: [2450, 2550, 2450, 2900], metaData: {} }
    ]
  }
}
// Zigzagroute (in cm) door de opgegeven segmenten.
function route(ids) {
  const pts = []
  for (const id of ids) for (const [x, y, w, h] of ROOMS[id]?.rects || []) {
    for (let j = 0, k = 0; j < h; j += 10, k++) {
      const a = [(x + 3) * 5, (y + j + 3) * 5], b = [(x + w - 3) * 5, (y + j + 3) * 5]
      pts.push(...(k % 2 ? [b, a] : [a, b]))
    }
  }
  return pts
}

// ---------- Valetudo ----------
function startValetudo({ port = 0, speed = 1, user, password } = {}) {
  const segments = [{ id: '16', name: 'Kitchen' }, { id: '17', name: 'Living room' }, { id: '18', name: 'Hallway' }, { id: '19', name: 'Toilet' }, { id: '20' }]
  const sim = { status: 'docked', flag: 'none', battery: 100, fan: 'medium', water: 'medium', seconds: 0, area: 0, plan: 0, error: '', log: [], active: [], pos: [2200, 1990], angle: 0, path: [], route: [], ri: 0 }
  const move = () => {
    if (sim.status !== 'cleaning' || !sim.route.length) return
    const t = sim.route[Math.min(sim.ri, sim.route.length - 1)]
    sim.angle = Math.round(Math.atan2(t[1] - sim.pos[1], t[0] - sim.pos[0]) * 180 / Math.PI + 90)
    sim.pos = t
    sim.path.push(t[0], t[1])
    sim.ri = Math.min(sim.ri + 1, sim.route.length - 1)
  }
  const caps = ['BasicControlCapability', 'MapSegmentationCapability', 'FanSpeedControlCapability', 'WaterUsageControlCapability', 'ConsumableMonitoringCapability', 'CurrentStatisticsCapability']
  setInterval(() => {
    if (sim.status === 'cleaning') {
      for (let i = 0; i < Math.max(1, speed / 2); i++) move()
      sim.seconds += speed; sim.area += speed * 5000; sim.battery = Math.max(5, sim.battery - 0.05 * speed)
      if (sim.seconds >= sim.plan) { sim.status = 'returning'; sim.back = 3 }
    } else if (sim.status === 'returning') {
      if (--sim.back <= 0) { sim.status = 'docked'; sim.flag = 'none'; sim.pos = [2200, 1990]; sim.active = [] }
    } else if (sim.status === 'docked') sim.battery = Math.min(100, sim.battery + 0.5)
  }, 1000).unref()
  const server = http.createServer(async (req, res) => {
    const json = (v, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)) }
    if (user && req.headers.authorization !== 'Basic ' + Buffer.from(user + ':' + password).toString('base64')) return json({}, 401)
    let body = ''
    for await (const p of req) body += p
    const data = body ? JSON.parse(body) : null
    const p = req.url.replace(/^\/api\/v2\//, '')
    if (req.method === 'PUT') sim.log.push({ path: p, body: data })
    if (p === 'robot') return json({ manufacturer: 'Dreame', modelName: 'D10s Pro', implementation: 'DreameD10SProValetudoRobot' })
    if (p === 'robot/capabilities') return json(caps)
    if (p === 'valetudo/version') return json({ release: '2026.08.0', commit: 'abc' })
    if (p === 'updater/state') return json({ __class: 'ValetudoUpdaterIdleState', currentVersion: '2026.08.0' })
    if (p === 'robot/state/attributes') return json([
      { __class: 'StatusStateAttribute', value: sim.status, flag: sim.flag, ...(sim.status === 'error' ? { error: { severity: { kind: 'permanent', level: 'error' }, subsystem: 'motors', message: sim.error } } : {}) },
      { __class: 'BatteryStateAttribute', level: Math.round(sim.battery), flag: 'none' },
      { __class: 'PresetSelectionStateAttribute', type: 'fan_speed', value: sim.fan },
      { __class: 'PresetSelectionStateAttribute', type: 'water_grade', value: sim.water },
      { __class: 'AttachmentStateAttribute', type: 'dustbin', attached: true },
      { __class: 'AttachmentStateAttribute', type: 'mop', attached: false }
    ])
    if (p === 'robot/capabilities/MapSegmentationCapability' && req.method === 'GET') return json(segments)
    if (p === 'robot/state/map') return json(buildMap(sim))
    if (p === 'robot/capabilities/MapSegmentationCapability/properties') return json({ iterationCount: { min: 1, max: 3 }, customOrderSupport: true })
    if (p === 'robot/capabilities/MapSegmentationCapability') {
      if (data.action !== 'start_segment_action' || !data.segment_ids.every(id => segments.some(s => s.id === id))) return json({}, 400)
      Object.assign(sim, { status: 'cleaning', flag: 'segment', seconds: 0, area: 0, plan: 20 * data.segment_ids.length, active: data.segment_ids, path: [], route: route(data.segment_ids), ri: 0 })
      return json(null)
    }
    if (p === 'robot/capabilities/BasicControlCapability') {
      const a = data.action
      if (a === 'start') { if (sim.status !== 'paused') Object.assign(sim, { seconds: 0, area: 0, plan: 120, flag: 'none', path: [], route: route(Object.keys(ROOMS)), ri: 0 }); sim.status = 'cleaning' }
      else if (a === 'pause') sim.status = 'paused'
      else if (a === 'stop') { sim.status = 'idle'; sim.flag = 'none' }
      else if (a === 'home') { sim.status = 'returning'; sim.back = 3 }
      return json(null)
    }
    if (p === 'robot/capabilities/FanSpeedControlCapability/presets') return json(['low', 'medium', 'high', 'max'])
    if (p === 'robot/capabilities/WaterUsageControlCapability/presets') return json(['low', 'medium', 'high'])
    if (p === 'robot/capabilities/FanSpeedControlCapability/preset') { sim.fan = data.name; return json(null) }
    if (p === 'robot/capabilities/WaterUsageControlCapability/preset') { sim.water = data.name; return json(null) }
    if (p === 'robot/capabilities/ConsumableMonitoringCapability') return json([
      { __class: 'ValetudoConsumable', type: 'brush', subType: 'main', remaining: { value: 14400, unit: 'minutes' } },
      { __class: 'ValetudoConsumable', type: 'brush', subType: 'side_right', remaining: { value: 5400, unit: 'minutes' } },
      { __class: 'ValetudoConsumable', type: 'filter', subType: 'main', remaining: { value: 62, unit: 'percent' } }
    ])
    if (p === 'robot/capabilities/CurrentStatisticsCapability') return json([{ __class: 'ValetudoDataPoint', type: 'time', value: sim.seconds }, { __class: 'ValetudoDataPoint', type: 'area', value: sim.area }])
    json({}, 404)
  })
  return new Promise(r => server.listen(port, '127.0.0.1', () => r({ server, url: 'http://127.0.0.1:' + server.address().port, sim, segments })))
}

module.exports = { startHA, startValetudo }

if (require.main === module) {
  (async () => {
    const h = await startHA({ port: 18123 })
    const v = await startValetudo({ port: 18080, speed: 5 })
    if (process.env.SIM_ZIGBEE) {
      const { startBroker } = require('./z2m-sim.cjs')
      globalThis.__zbSim = await startBroker({ port: Number(process.env.SIM_MQTT_PORT || 18883), onHaDevice: (ieee, meta) => h.addZigbee(ieee, meta) })
      Object.assign(process.env, { ZIGBEE2MQTT_ENABLED: 'true', MQTT_HOST: '127.0.0.1', MQTT_PORT: String(globalThis.__zbSim.port) })
    }
    Object.assign(process.env, { HA_URL: h.url, HA_TOKEN: h.token, VALETUDO_URL: v.url, MA_URL: process.env.SIM_NO_MA ? '' : h.url + '/ma', MA_TOKEN: 'ma-token', DATA_DIR: process.env.DATA_DIR || require('node:path').join(__dirname, '..', 'data-sim') })
    console.log('Simulators: Home Assistant ' + h.url + ' · Valetudo ' + v.url)
    require('../server.cjs')
  })()
}
