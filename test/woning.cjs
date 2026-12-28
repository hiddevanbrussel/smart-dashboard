'use strict'
// Woning Pro: losse tests van lib/house.cjs (variant, toegang, koppelingen, opdrachten), overgenomen uit het pakket (test.mjs).
const assert = require('node:assert/strict')
const { homeFeatures, createHouseService, allowedFromStates, allowedTVsFromStates, houseStates } = require('../lib/house.cjs')
;(async () => {
  let map = {}, access = 0
  const calls = []
  const api = createHouseService({ load: () => { access++; return map }, save: v => (map = v), allowedLights: () => ['light.a', 'switch.b', 'light.unavailable'], read: key => ({ state: key === 'light.a' ? 'off' : key === 'switch.b' ? 'on' : 'unavailable' }), call: (...args) => calls.push(args) })
  for (const val of [undefined, '', 'PRO', 'true', ' pro', 'pro ', 'false', '1']) {
    if (val === undefined) delete process.env.HOME_VARIANT; else process.env.HOME_VARIANT = val
    assert.equal(homeFeatures().proHouse, false, 'waarde ' + JSON.stringify(val))
    for (const op of [api.settings(), api.configure({}), api.change('living', true)]) await assert.rejects(op, { status: 404 })
  }
  assert.equal(access, 0)
  process.env.HOME_VARIANT = 'pro'
  assert.equal(homeFeatures().proHouse, true)
  assert.deepEqual(Object.keys(homeFeatures()), ['proHouse'])
  for (const v of [{ bad: 'light.a' }, { living: 'lock.x' }, { office: 'light.x' }, { bed: 'light.a', bath: 'light.a' }, [], null, { living: 5 }]) await assert.rejects(api.configure(v))
  await api.configure({ living: 'light.a', bath: 'switch.b', office: 'light.unavailable' })
  assert.deepEqual(map, { living: 'light.a', kitchen: '', bed: '', office: 'light.unavailable', bath: 'switch.b' })
  await assert.rejects(api.change('office', true))
  await assert.rejects(api.change('bed', false))
  await assert.rejects(api.change('living', 'true'))
  await assert.rejects(api.change('garage', true))
  await api.change('living', false)
  await api.change('living', true)
  await api.change('bath', false)
  assert.deepEqual(calls, [['light', 'turn_on', { entity_id: 'light.a' }], ['switch', 'turn_off', { entity_id: 'switch.b' }]])
  // Toegestane lichtbronnen: lampen en schakelaars met een lampicoon; verborgen entiteiten en gewone schakelaars niet.
  const st = new Map([['light.x', {}], ['light.hidden', {}], ['switch.lamp', { icon: 'mdi:ceiling-light' }], ['switch.pump', { icon: 'mdi:pump' }], ['switch.plain', {}], ['sensor.t', {}]].map(([id, a]) => [id, { entity_id: id, state: 'on', attributes: a }]))
  assert.deepEqual(allowedFromStates(st, new Set(['light.hidden'])), ['light.x', 'switch.lamp'])
  // Status: alleen gekoppelde entiteiten, alleen aan/uit en helderheid; ontbrekend = missing.
  st.get('light.x').attributes = { brightness: 153, friendly_name: 'Geheim', rgb_color: [1, 2, 3] }
  assert.deepEqual(houseStates(st, { living: 'light.x', bed: 'light.gone', bath: '' }), { 'light.x': { state: 'on', attributes: { brightness: 153 } }, 'light.gone': { state: 'missing', attributes: {} } })
  // Televisie: alleen toegestane tv's, nooit te schakelen, loskoppelen kan.
  const tv = createHouseService({ load: () => map, save: v => (map = v), allowedLights: () => ['light.a'], allowedTVs: () => ['media_player.tv'], read: () => ({ state: 'on' }), call: (...a) => calls.push(a) })
  await assert.rejects(tv.configure({ tv: 'media_player.speaker' }))
  await assert.rejects(tv.configure({ tv: 'light.a' }))
  await tv.configure({ living: 'light.a', tv: 'media_player.tv' })
  assert.equal(map.tv, 'media_player.tv')
  await assert.rejects(tv.change('tv', true))
  assert.deepEqual((await tv.settings()).tvChoices, ['media_player.tv'])
  await tv.configure({ living: 'light.a' })
  assert.equal('tv' in map, false)
  const ms = new Map([['media_player.tv_woonkamer', {}], ['media_player.keuken', {}], ['media_player.lg', { device_class: 'tv' }], ['media_player.hidden_tv', {}], ['media_player.tv_speaker', { friendly_name: 'Tv Speaker' }]].map(([id, a]) => [id, { entity_id: id, state: 'on', attributes: a }]))
  assert.deepEqual(allowedTVsFromStates(ms, new Set(['media_player.hidden_tv'])), ['media_player.lg', 'media_player.tv_woonkamer'])
  console.log('OK woning: variant, toegang, koppelingen, opdrachten, toegestane lampen, status')
})().catch(e => { console.error(e); process.exit(1) })
