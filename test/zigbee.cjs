// Zigbee2MQTT-toevoegroute: protocol, sessies en app, met een nep-broker en fictieve Home Assistant-registry.
// Er is geen echt Zigbee-netwerk bij betrokken. Uitvoeren: node test/zigbee.cjs
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { spawn } = require('node:child_process')
const assert = require('node:assert/strict')
const ROOT = path.join(__dirname, '..'), PORT = 8087, MQ = 18885, HA = 'http://127.0.0.1:18123', URL = 'http://127.0.0.1:' + PORT
const DATA = path.join(ROOT, 'data-zigbee')
let pass = 0, fail = 0
async function check(name, fn) { try { await fn(); pass++; console.log('  ✓ ' + name) } catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + (e.message || e).split('\n').slice(0, 4).join('\n    ')) } }
const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(fn, ms = 6000, what = 'voorwaarde') { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw Error('Time-out: ' + what); await wait(150) } }
const zb = async q => (await fetch(HA + '/sim/zb?' + q)).json()
const reqs = async () => (await zb('x=1')).log.filter(l => l.payload).map(l => JSON.parse(l.payload))

;(async () => {
  const { bridgeTopics, acknowledgement, classify, Zigbee } = require('../lib/zigbee.cjs')
  console.log('Protocol (zoals server/protocol.mjs uit het ontwerp)')
  const b = bridgeTopics('woning/z2m'), id = '0x00000000000000ab', known = new Set()
  const ev = (status = 'successful', supported = true) => ({ type: 'device_interview', data: { ieee_address: id, status, supported } })
  await check('120 seconden, geen retained opdracht', () => { const c = b.command('open', 'a'); assert.equal(c.topic, 'woning/z2m/bridge/request/permit_join'); assert.deepEqual(JSON.parse(c.payload), { time: 120, transaction: 'a' }); assert.equal(c.options.retain, false) })
  await check('expliciet sluiten met time 0', () => assert.equal(JSON.parse(b.command('close', 'b').payload).time, 0))
  await check('geen wildcards of vrije opdrachten', () => { assert.throws(() => bridgeTopics('home/#')); assert.throws(() => bridgeTopics('+/bridge')); assert.throws(() => b.command('remove', 'x')); assert.throws(() => b.command('open', '')) })
  await check('alleen de juiste bevestiging', () => { assert.equal(acknowledgement({ transaction: 'b', status: 'ok' }, 'a'), 'ignore'); assert.equal(acknowledgement({ transaction: 'a', status: 'ok' }, 'a'), 'ok'); assert.equal(acknowledgement({ transaction: 'a', status: 'error' }, 'a'), 'error') })
  await check('bestaande apparaten, retained, announce en ongeldige data genegeerd', () => { assert.equal(classify(ev(), new Set([id])), null); assert.equal(classify(ev(), known, true), null); assert.equal(classify({ ...ev(), type: 'device_announce' }, known), null); assert.equal(classify({}, known), null) })
  await check('nieuw apparaat en interview', () => { assert.equal(classify({ ...ev(), type: 'device_joined' }, known).stage, 'joined'); assert.equal(classify(ev('started'), known).stage, 'interview'); assert.equal(classify(ev(), known).stage, 'supported'); assert.equal(classify(ev('successful', false), known).stage, 'unsupported'); assert.equal(classify(ev('failed'), known).stage, 'failed'); assert.equal(classify({ type: 'device_interview', data: { ieee_address: id, status: 'successful' } }, known).stage, 'verify') })

  console.log('Functie uit en herstart (zonder netwerk)')
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zb-'))
  const fakeStore = data => ({ data, save() {} })
  await check('functie uit: geen client, routes 404', () => {
    const z = new Zigbee({ env: {}, ha: {}, store: fakeStore({}), dataDir: tmp })
    z.start(); assert.equal(z.mqtt, undefined); assert.equal(z.snapshot().enabled, false)
    assert.throws(() => z.startSession('a'), e => e.status === 404)
  })
  await check('na herstart: eigen open venster wordt gesloten, nooit geopend', () => {
    const sent = []
    const z = new Zigbee({ env: { ZIGBEE2MQTT_ENABLED: 'true' }, ha: {}, store: fakeStore({ zigbeeOpen: { sid: 'abc', at: Date.now() - 5000 } }), dataDir: tmp })
    z.mqtt = { connected: true, publish: (t, p) => sent.push(JSON.parse(p)) }
    z.message('zigbee2mqtt/bridge/info', JSON.stringify({ permit_join: true }), { retain: true })
    assert.equal(sent.length, 1); assert.equal(sent[0].time, 0)
    z.message('zigbee2mqtt/bridge/info', JSON.stringify({ permit_join: false }), { retain: true })
    assert.equal(z.store.data.zigbeeOpen, null)
    assert.ok(!sent.some(x => x.time > 0))
  })
  await check('na herstart: netwerk dicht → alleen opruimen', () => {
    const sent = []
    const z = new Zigbee({ env: { ZIGBEE2MQTT_ENABLED: 'true' }, ha: {}, store: fakeStore({ zigbeeOpen: { sid: 'x', at: 0 } }), dataDir: tmp })
    z.mqtt = { connected: true, publish: (t, p) => sent.push(p) }
    z.message('zigbee2mqtt/bridge/info', JSON.stringify({ permit_join: false }), { retain: true })
    assert.equal(sent.length, 0); assert.equal(z.store.data.zigbeeOpen, null)
  })

  // ---------- Integratie met simulator en nep-broker ----------
  fs.rmSync(DATA, { recursive: true, force: true })
  const sim = spawn(process.execPath, ['dev/sim.cjs'], { cwd: ROOT, env: { ...process.env, SIM_ZIGBEE: '1', SIM_MQTT_PORT: String(MQ), APP_PASSWORD: 'geheim', PORT: String(PORT), BIND: '127.0.0.1', TZ: 'Europe/Amsterdam', DATA_DIR: DATA }, stdio: 'ignore' })
  const stopSim = () => new Promise(r => { sim.once('exit', r); sim.kill() })
  try {
    await until(async () => { try { return (await fetch(URL + '/')).ok } catch { return false } }, 15000, 'server')
    const login = async () => { const r = await fetch(URL + '/api/login', { method: 'POST', headers: { 'X-Sage': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'geheim' }) }); return (r.headers.get('set-cookie') || '').split(';')[0] }
    const A = await login(), B = await login()
    const api = async (who, method, p, body) => { const r = await fetch(URL + p, { method, headers: { 'X-Sage': '1', 'Content-Type': 'application/json', ...(who ? { Cookie: who } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => ({})) } }
    const state = async () => (await api(A, 'GET', '/api/state')).data
    await until(async () => (await state()).zigbee?.ready, 8000, 'bridge online')
    const get = async (sid, who = A) => (await api(who, 'GET', '/api/zigbee/sessions/' + sid)).data
    const startA = async () => { const r = await api(A, 'POST', '/api/zigbee/sessions', {}); assert.equal(r.status, 201, JSON.stringify(r.data)); return r.data.id }
    const settle = async sid => until(async () => { const s = await get(sid); return s.closeState === 'confirmed' && s.window !== 'open' && s }, 8000, 'bevestigd gesloten')
    const nap = () => wait(3100) // rustpauze tussen starts (limiet 1 per 3 s per gebruiker)

    console.log('Toegang en status')
    await check('onbevoegd: 401 zonder aanmelding', async () => assert.equal((await api(null, 'POST', '/api/zigbee/sessions', {})).status, 401))
    await check('zonder CSRF-header geweigerd', async () => { const r = await fetch(URL + '/api/zigbee/sessions', { method: 'POST', headers: { Cookie: A } }); assert.equal(r.status, 403) })
    await check('snapshot zonder brokergegevens of bridge-config', async () => { const s = JSON.stringify((await state()).zigbee); assert.ok(!/NIET-NAAR-DE-APP|password|MQTT_/i.test(s)); assert.equal((await state()).features.zigbee, true) })
    await check('scherm openen doet geen MQTT-aanroep (alleen de server-status)', async () => assert.equal((await reqs()).length, 0))

    console.log('Sessie openen en sluiten')
    let sid
    await check('online: open met time 120 en unieke transaction, venster ≤ 2 min', async () => {
      sid = await startA()
      const s = await until(async () => { const s = await get(sid); return s.window === 'open' && s }, 5000, 'open')
      assert.ok(s.endsAt - s.now <= 120000 && s.endsAt - s.now > 100000)
      const r = await reqs(); assert.equal(r.length, 1); assert.equal(r[0].time, 120); assert.match(r[0].transaction, /^sage-open-/)
      assert.ok((await zb('x=1')).log.every(l => !l.retain))
    })
    await check('verkeerde transaction genegeerd (nep-bevestiging voor iemand anders)', async () => assert.equal((await get(sid)).window, 'open'))
    await check('twee beheerders: tweede start 409, andermans sessie 403', async () => {
      assert.equal((await api(B, 'POST', '/api/zigbee/sessions', {})).status, 409)
      assert.equal((await api(B, 'GET', '/api/zigbee/sessions/' + sid)).status, 403)
      assert.equal((await api(B, 'POST', '/api/zigbee/sessions/' + sid + '/stop', {})).status, 403)
    })
    await check('stoppen sluit het eigen venster, bevestigd via bridge/info, herhaalbaar', async () => {
      await api(A, 'POST', '/api/zigbee/sessions/' + sid + '/stop', {})
      const r = await reqs(); assert.equal(r[r.length - 1].time, 0); assert.match(r[r.length - 1].transaction, /^sage-close-/)
      await until(async () => (await state()).zigbee.permitOpen === false, 4000, 'dicht')
      const again = await api(A, 'POST', '/api/zigbee/sessions/' + sid + '/stop', {}); assert.ok([200, 404].includes(again.status))
    })
    await check('al extern geopend netwerk: 409, niet overnemen', async () => {
      await nap(); await zb('open=60'); await until(async () => (await state()).zigbee.permitOpen, 3000, 'extern open')
      const r = await api(A, 'POST', '/api/zigbee/sessions', {}); assert.equal(r.status, 409)
      await zb('open=0'); await until(async () => !(await state()).zigbee.permitOpen, 3000, 'weer dicht')
    })
    await check('bridge offline: 503', async () => {
      await nap(); await zb('bridge=offline'); await until(async () => (await state()).zigbee.bridge === 'offline', 3000, 'offline')
      assert.equal((await api(A, 'POST', '/api/zigbee/sessions', {})).status, 503)
      await zb('bridge=online'); await until(async () => (await state()).zigbee.bridge === 'online', 3000, 'online')
    })
    await check('stop vóór bevestiging (geen antwoord): toch sluitopdracht', async () => {
      await nap(); await zb('noack=1')
      const before = (await reqs()).length
      const id = await startA(); await until(async () => (await reqs()).length === before + 1, 3000, 'openverzoek bij broker')
      await api(A, 'POST', '/api/zigbee/sessions/' + id + '/stop', {})
      const r = await until(async () => { const r = await reqs(); return r.length === before + 2 && r }, 3000, 'sluitverzoek')
      assert.equal(r[r.length - 1].time, 0)
      await zb('noack=0'); await settle(id)
    })
    await check('fout van Zigbee2MQTT bij openen: mislukt, netwerk dicht', async () => {
      await nap(); await zb('err=1')
      const id = await startA()
      const s = await until(async () => { const s = await get(id); return s.window === 'failed' && s }, 4000, 'mislukt')
      assert.match(s.error, /kon het netwerk niet openen/); await zb('err=0')
      assert.equal((await state()).zigbee.permitOpen, false)
    })
    await check('timer verlopen: server sluit zelf (deadline uit permit_join_end)', async () => {
      await nap(); await zb('endin=2')
      const id = await startA()
      await until(async () => (await get(id)).window === 'open', 4000, 'open')
      const s = await until(async () => { const s = await get(id); return s.closeState === 'confirmed' && s }, 8000, 'dicht na deadline')
      assert.equal(s.reason, 'tijd'); await zb('endin=0')
      assert.equal((await reqs()).slice(-1)[0].time, 0)
    })
    await check('brokeruitval tijdens open: geen openopdracht na herverbinden, sluiten alsnog bevestigd', async () => {
      await nap()
      const id = await startA(); await until(async () => (await get(id)).window === 'open', 4000, 'open')
      const opens = (await reqs()).filter(r => r.time > 0).length
      await zb('down=2500&drop=1')
      await until(async () => (await state()).zigbee.bridge === 'broker', 3000, 'broker weg')
      const stop = await api(A, 'POST', '/api/zigbee/sessions/' + id + '/stop', {})
      assert.equal(stop.data.closeState, 'unconfirmed', 'sluiting niet bevestigd zolang de broker weg is')
      await until(async () => (await state()).zigbee.bridge === 'online', 12000, 'broker terug')
      await until(async () => (await get(id)).closeState === 'confirmed', 8000, 'alsnog bevestigd')
      assert.equal((await reqs()).filter(r => r.time > 0).length, opens, 'geen nieuwe openopdracht')
    })

    console.log('Apparaten aanmelden en herkennen')
    const joinRun = async (q, expect) => {
      await nap()
      const id = await startA(); await until(async () => (await get(id)).window === 'open', 4000, 'open')
      await zb(q)
      return until(async () => { const s = await get(id); return expect(s) && s }, 9000, 'kandidaat ' + q)
    }
    let s1
    await check('nieuw apparaat: sluit direct, dubbel event telt één keer, herkend en gekoppeld', async () => {
      s1 = await joinRun('join=0x00158d00000a0001', s => s.candidates[0]?.ha.state === 'found' && s.closeState === 'confirmed')
      assert.equal(s1.candidates.length, 1); assert.equal(s1.candidates[0].tail, '0001'); assert.equal(s1.candidates[0].vendor, 'Aqara')
      const closes = (await reqs()).filter(r => r.time === 0).length; assert.ok(closes >= 1)
      const e = s1.candidates[0].ha.entities
      assert.ok(e.find(x => x.label === 'Temperatuur').selected && e.find(x => x.label === 'Luchtvochtigheid').selected)
      assert.ok(!e.find(x => x.label === 'Batterij').selected && !e.find(x => x.label === 'Signaalsterkte').selected)
      assert.equal(s1.candidates[0].saved, false, 'nooit automatisch toegevoegd')
    })
    await check('interview vóór joined wordt ook gevolgd', async () => { const s = await joinRun('join=0x00158d00000a0002&first=interview', s => s.candidates[0]?.stage === 'supported'); assert.equal(s.candidates.length, 1) })
    await check('onbekend model (supported onbekend) → via bridge/devices bevestigd', async () => { const s = await joinRun('join=0x00158d00000a0003&supported=unknown', s => s.candidates[0]?.stage === 'supported'); assert.ok(s) })
    await check('niet ondersteund: uitleg, geen koppeling', async () => { const s = await joinRun('join=0x00158d00000a0004&supported=false', s => s.candidates[0]?.stage === 'unsupported'); assert.equal(s.candidates[0].ha.state, 'idle') })
    await check('mislukte herkenning; opnieuw controleren zonder het netwerk te openen', async () => {
      const s = await joinRun('join=0x00158d00000a0005&supported=fail', s => s.candidates[0]?.stage === 'failed')
      const opens = (await reqs()).filter(r => r.time > 0).length
      const r = await api(A, 'POST', '/api/zigbee/sessions/' + s.id + '/recheck', { candidate: s.candidates[0].id }); assert.equal(r.status, 200)
      assert.equal((await reqs()).filter(r => r.time > 0).length, opens)
    })
    await check('vertraagde discovery: eerst Wachten op Home Assistant, daarna gevonden', async () => {
      const s = await joinRun('join=0x00158d00000a0006&ha=later', s => s.candidates[0]?.ha.state === 'waiting')
      await until(async () => (await get(s.id)).candidates[0].ha.state === 'found', 10000, 'na discovery')
    })
    await check('twee apparaten tegelijk: beide kandidaten, gebruiker kiest', async () => {
      await nap()
      const id = await startA(); await until(async () => (await get(id)).window === 'open', 4000, 'open')
      await zb('join=0x00158d00000a0007'); await zb('join=0x00158d00000a0008')
      const s = await until(async () => { const s = await get(id); return s.candidates.length === 2 && s.candidates.every(c => c.ha.state === 'found') && s }, 9000, 'twee')
      assert.ok(s.candidates.every(c => !c.saved))
    })
    await check('twee HA-apparaten met dezelfde identifier: expliciete keuze', async () => {
      await zb('twice=0x00158d00000a0009')
      const s = await joinRun('join=0x00158d00000a0009&ha=never', s => s.candidates[0]?.ha.state === 'choose')
      const choice = s.candidates[0].ha.choices[1].id
      const r = await api(A, 'POST', '/api/zigbee/sessions/' + s.id + '/recheck', { candidate: s.candidates[0].id, haDevice: choice })
      assert.equal(r.status, 200)
      const f = await until(async () => { const x = await get(s.id); return x.candidates[0].ha.state === 'found' && x }, 4000, 'gekozen')
      assert.equal(f.candidates[0].ha.device, choice)
      assert.equal((await api(A, 'POST', '/api/zigbee/sessions/' + s.id + '/recheck', { candidate: s.candidates[0].id, haDevice: 'verzonnen' })).status, 400)
    })

    console.log('Opslaan')
    const c1 = s1.candidates[0]
    const ents = c1.ha.entities.filter(e => e.selected).map(e => e.id)
    await check('ongeldige entiteit, naam of ruimte geweigerd', async () => {
      assert.equal((await api(A, 'POST', '/api/zigbee/sessions/' + s1.id + '/save', { candidate: c1.id, name: 'Klimaat', areaId: 'woonkamer', entities: ['light.woonkamer_stalamp'] })).status, 404, 'oude sessie is vervangen')
    })
    // s1 is vervangen door latere sessies: de kandidaat staat nu bij 'later afmaken'.
    let pid
    await check('later opnieuw instellen: apparaat in de lijst, zonder reset', async () => {
      const p = (await api(A, 'GET', '/api/zigbee/pending')).data.pending
      const it = p.find(x => x.tail === '0001'); assert.ok(it); pid = it.id
      const c = (await api(A, 'POST', '/api/zigbee/pending/' + pid + '/check', {})).data
      assert.equal(c.ha.state, 'found')
      assert.equal((await api(A, 'POST', '/api/zigbee/pending/' + pid + '/save', { name: 'Klimaat', areaId: 'woonkamer', entities: ['light.woonkamer_stalamp'] })).status, 400)
      assert.equal((await api(A, 'POST', '/api/zigbee/pending/' + pid + '/save', { name: '   ', areaId: 'woonkamer', entities: ents })).status, 400)
      assert.equal((await api(A, 'POST', '/api/zigbee/pending/' + pid + '/save', { name: 'Klimaat', areaId: 'bestaat-niet', entities: ents })).status, 400)
    })
    await check('dubbel opslaan (dubbel tikken) geeft één record', async () => {
      const body = { name: 'Klimaatsensor', areaId: 'woonkamer', entities: ents }
      const [x, y] = await Promise.all([api(A, 'POST', '/api/zigbee/pending/' + pid + '/save', body), api(A, 'POST', '/api/zigbee/pending/' + pid + '/save', body)])
      assert.equal(x.status, 200); assert.equal(y.status, 200)
      const d = (await state()).zigbee.devices.filter(d => d.name === 'Klimaatsensor'); assert.equal(d.length, 1)
      assert.ok(!(await api(A, 'GET', '/api/zigbee/pending')).data.pending.some(p => p.tail === '0001'))
      assert.deepEqual(d[0].entities, ents)
      assert.ok(d[0].all.find(e => e.label === 'Temperatuur').value === '21.2')
    })
    await check('bestaande plaatsing niet overschrijven zonder bevestiging', async () => {
      await api(A, 'POST', '/api/zigbee/pending/' + pid + '/check', {}).catch(() => {})
      // Apparaat opnieuw gekoppeld (eerder al op het dashboard): bestaande plaatsing blijft tot de gebruiker bevestigt.
      await zb('forget=0x00158d00000a0001')
      const s = await joinRun('join=0x00158d00000a0001', s => s.candidates[0]?.ha.state === 'found')
      const c = s.candidates[0], e2 = c.ha.entities.filter(e => e.selected).map(e => e.id)
      assert.deepEqual(c.existing, { name: 'Klimaatsensor', areaId: 'woonkamer' })
      const r = await api(A, 'POST', '/api/zigbee/sessions/' + s.id + '/save', { candidate: c.id, name: 'Andere naam', areaId: 'keuken', entities: e2 })
      assert.equal(r.status, 409); assert.match(r.data.error, /Vervangen/)
      assert.equal((await state()).zigbee.devices.find(d => d.name === 'Klimaatsensor')?.areaId, 'woonkamer')
      assert.equal((await api(A, 'POST', '/api/zigbee/sessions/' + s.id + '/save', { candidate: c.id, name: 'Klimaatsensor', areaId: 'woonkamer', entities: ents, replace: true })).status, 200)
    })
    await check('Wijzigen: zichtbaarheid en volgorde, alleen eigen entiteiten', async () => {
      const d = (await state()).zigbee.devices.find(d => d.name === 'Klimaatsensor')
      const order = [...d.entities].reverse()
      assert.equal((await api(A, 'PUT', '/api/zigbee/devices/' + d.id, { entities: order })).status, 200)
      assert.deepEqual((await state()).zigbee.devices.find(x => x.id === d.id).entities, order)
      assert.equal((await api(A, 'PUT', '/api/zigbee/devices/' + d.id, { entities: ['sensor.p1_vermogen'] })).status, 400)
    })
    await check('niets gewijzigd in Home Assistant of Zigbee2MQTT (alleen permit_join)', async () => {
      const topics = new Set((await zb('x=1')).log.map(l => l.topic)); assert.deepEqual([...topics], ['zigbee2mqtt/bridge/request/permit_join'])
    })

    // ---------- App (telefoon en tablet) ----------
    console.log('App')
    const { chromium } = require(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright')
    const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
    const page = async opts => {
      const ctx = await browser.newContext({ locale: 'nl-NL', timezoneId: 'Europe/Amsterdam', ...opts })
      await ctx.addCookies([{ name: 'sage', value: A.split('=')[1], url: URL }])
      const p = await ctx.newPage(); p.errors = []; p.on('pageerror', e => p.errors.push(String(e)))
      await p.goto(URL + '/'); await p.waitForTimeout(1200); await p.evaluate(() => go('lights')); await p.waitForTimeout(500)
      return p
    }
    try {
      for (const [name, opts] of [['telefoon donker', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark' }], ['telefoon licht', { viewport: { width: 375, height: 700 }, isMobile: true, hasTouch: true, colorScheme: 'light' }], ['tablet', { viewport: { width: 1180, height: 820 }, hasTouch: true, colorScheme: 'dark' }]]) {
        await nap()
        const p = await page(opts)
        await check(name + ': plusknop tussen zoeken en wijzigen, opent zonder netwerkverkeer', async () => {
          const order = await p.evaluate(() => [...document.querySelectorAll('.headBtns [data-action]')].map(b => b.dataset.action))
          assert.deepEqual(order, ['lightfind', 'zbadd', 'lightedit'])
          const n = (await reqs()).length
          await p.click('[data-action="zbadd"]'); await p.waitForTimeout(500)
          assert.equal((await reqs()).length, n); assert.ok(await p.isVisible('text=Zoeken starten'))
          assert.ok(await p.evaluate(() => /Verbonden met Zigbee2MQTT/.test(document.querySelector('.zbSheet').textContent)))
        })
        await check(name + ': zoeken toont teller ≤ 02:00; terug/sluiten stopt het venster', async () => {
          await p.click('[data-action="zbstart"]')
          await p.waitForSelector('.zbClock'); await p.waitForTimeout(1500)
          const t = await p.textContent('.zbClock'); assert.match(t, /^0[12]:\d\d$/); assert.ok(t <= '02:00')
          const n = (await reqs()).length
          await p.keyboard.press('Escape'); await p.waitForTimeout(800)
          const r = await reqs(); assert.equal(r.length, n + 1); assert.equal(r[r.length - 1].time, 0)
          assert.equal(await p.evaluate(() => document.activeElement?.dataset.action), 'zbadd', 'focus terug op +')
        })
        await check(name + ': gevonden → bevestigen bij sluiten → instellen → kamer in beeld', async () => {
          await nap()
          await p.click('[data-action="zbadd"]'); await p.click('[data-action="zbstart"]'); await p.waitForSelector('.zbClock'); await p.waitForTimeout(1200)
          const ieee = '0x00158d00000b' + String(Math.floor(Math.random() * 9000) + 1000)
          await zb('join=' + ieee)
          await p.waitForSelector('[data-action^="zbsetup:"]', { timeout: 12000 })
          await p.click('[data-action="zbclose"]'); await p.waitForTimeout(300)
          assert.ok(await p.isVisible('text=Stoppen met instellen?'))
          await p.click('[data-action="zbcloseno"]'); await p.waitForTimeout(300)
          await p.click('[data-action^="zbsetup:"]'); await p.waitForTimeout(300)
          await p.fill('[data-field="zbname"]', 'Sensor ' + name)
          await p.selectOption('select[data-zbarea]', 'keuken')
          await p.screenshot({ path: path.join(__dirname, 'out', 'zigbee-' + name.replace(/ /g, '-') + '-form.png') })
          await p.click('[data-action="zbsave"]'); await p.waitForTimeout(900)
          const block = await p.$(`.zbBlock:has-text("Sensor ${name}")`); assert.ok(block, 'sensorblok zichtbaar')
          assert.ok(await p.evaluate(() => !!document.querySelector('.zbBlock.flash')), 'kort gemarkeerd')
          await p.screenshot({ path: path.join(__dirname, 'out', 'zigbee-' + name.replace(/ /g, '-') + '-kamer.png') })
        })
        await check(name + ': Wijzigen toont Sensoren aanpassen', async () => {
          await p.click('[data-action="lightedit"]'); await p.waitForTimeout(300)
          assert.ok(await p.isVisible(`.zbBlock:has-text("Sensor ${name}") >> text=Sensoren aanpassen`))
          await p.click('[data-action="lightedit"]')
        })
        await check(name + ': geen paginafouten', async () => assert.deepEqual(p.errors, []))
        await p.context().close()
      }
    } finally { await browser.close() }
  } finally {
    await stopSim(); fs.rmSync(DATA, { recursive: true, force: true }); fs.rmSync(tmp, { recursive: true, force: true })
    console.log(`\n${pass} geslaagd, ${fail} mislukt`)
    process.exitCode = fail ? 1 : 0
  }
})()
