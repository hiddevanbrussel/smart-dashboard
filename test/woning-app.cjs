// Browsertest Woning Pro (Playwright + Chrome) met de simulator op poort 8096. Drie fasen op dezelfde opslag:
// zonder HOME_VARIANT, met pro (twee keer, voor opslag na herstart) en daarna weer zonder.
// Uitvoeren: node test/woning-app.cjs
const path = require('node:path'), fs = require('node:fs'), { spawn } = require('node:child_process')
const { chromium } = require(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright')
const CHROME = process.env.CHROME || '/usr/bin/google-chrome'
const ROOT = path.join(__dirname, '..'), PORT = 8096, URL = 'http://127.0.0.1:' + PORT + '/'
const DATA = path.join(ROOT, 'data-woning')
const ok = (name, v) => { console.log((v ? '  ✓ ' : '  ✗ ') + name); if (!v) process.exitCode = 1 }
const wait = ms => new Promise(r => setTimeout(r, ms))
let sim = null, haUrl = ''
async function start(variant) {
  const env = { ...process.env, PORT: String(PORT), BIND: '127.0.0.1', TZ: 'Europe/Amsterdam', DATA_DIR: DATA }
  delete env.HOME_VARIANT
  if (variant !== undefined) env.HOME_VARIANT = variant
  sim = spawn(process.execPath, ['dev/sim.cjs'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'ignore'] })
  sim.stdout.on('data', d => { const m = String(d).match(/http:\/\/127\.0\.0\.1:(\d+)/); if (m && !haUrl.includes(m[1]) && Number(m[1]) !== PORT) haUrl = 'http://127.0.0.1:' + m[1] })
  for (let i = 0; i < 60; i++) { try { if ((await fetch(URL)).ok) break } catch {} await wait(200) }
  await wait(600)
}
async function stop() { if (sim) { sim.kill(); await new Promise(r => sim.once('exit', r)); sim = null } }
const post = (p, body, headers = { 'X-Sage': '1' }) => fetch(URL + p.slice(1), { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
const simSet = q => fetch('http://127.0.0.1:18123/sim/set?' + q)

;(async () => {
  fs.rmSync(DATA, { recursive: true, force: true })
  const b = await chromium.launch({ executablePath: CHROME })
  const phone = async (opts = {}) => {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'nl-NL', ...opts })
    p.assets = []; p.errors = []
    p.on('request', r => { if (r.url().includes('/assets/woning-pro/')) p.assets.push(r.url()) })
    p.on('pageerror', e => p.errors.push(String(e)))
    await p.goto(URL); await p.waitForSelector('.phone.front', { state: 'attached' }); await p.waitForTimeout(800)
    return p
  }
  try {
    // ---------- Fase 1: zonder variabele ----------
    console.log('Zonder HOME_VARIANT')
    await start()
    {
      const st = await (await fetch(URL + 'api/state')).json()
      ok('momentopname: proHouse false, geen woninggegevens', st.features?.proHouse === false && !('house' in st))
      ok('GET /api/house/settings → 404', (await fetch(URL + 'api/house/settings')).status === 404)
      ok('POST /api/house/change → 404', (await post('/api/house/change', { room: 'living', on: true })).status === 404)
      ok('POST /api/house/configure → 404', (await post('/api/house/configure', { mapping: {} })).status === 404)
      ok('Pro-bestanden niet bereikbaar', (await fetch(URL + 'assets/woning-pro/house.mjs')).status === 404 && (await fetch(URL + 'assets/woning-pro/night.webp')).status === 404)
      const p = await phone()
      const r = await p.evaluate(() => ({ classic: !!document.querySelector('canvas.wxCanvas'), pro: !!document.querySelector('[data-prohouse]') }))
      ok('Thuis: klassieke woning, geen Pro-container', r.classic && !r.pro)
      ok('geen Pro-assets geladen', p.assets.length === 0)
      await p.evaluate(() => go('more')); await p.waitForTimeout(200)
      ok('Meer: geen Woning-instelling', !(await p.evaluate(() => !!document.querySelector('[data-action="go:houseset"]'))))
      ok('geen scriptfouten', p.errors.length === 0)
      await p.close()
    }
    await stop()

    // ---------- Fase 2: met pro ----------
    console.log('Met HOME_VARIANT=pro')
    await start('pro')
    {
      const st = await (await fetch(URL + 'api/state')).json()
      ok('momentopname: proHouse true, alleen die feature', st.features?.proHouse === true && Object.keys(st.features).join() === 'proHouse,zigbee' && st.features.zigbee === false)
      ok('geen HA-token in momentopname', !JSON.stringify(st).includes('sim-token') && !JSON.stringify(st).toLowerCase().includes('access_token'))
      const set = await (await fetch(URL + 'api/house/settings')).json()
      ok('instellingen: lampen + schakelaar met lampicoon, geen gewone schakelaar', set.choices.some(c => c.id === 'switch.badkamer_licht') && !set.choices.some(c => c.id === 'switch.koffiezetter') && set.choices.some(c => c.id === 'light.eettafel'))
      ok('wijziging zonder X-Sage → 403', (await post('/api/house/change', { room: 'living', on: true }, {})).status === 403)
      ok('wijziging met andere herkomst → 403', (await post('/api/house/change', { room: 'living', on: true }, { 'X-Sage': '1', Origin: 'http://evil.example' })).status === 403)
      ok('extra velden (entity_id) geweigerd → 400', (await post('/api/house/change', { room: 'living', on: true, entity_id: 'light.pui' })).status === 400)
      ok('dubbele koppeling geweigerd → 400', (await post('/api/house/configure', { mapping: { living: 'light.pui', kitchen: 'light.pui' } })).status === 400)
      ok('gewone schakelaar geweigerd → 400', (await post('/api/house/configure', { mapping: { bath: 'switch.koffiezetter' } })).status === 400)
      ok('niet gekoppelde ruimte schakelen → 409', (await post('/api/house/change', { room: 'living', on: true })).status === 409)

      const p = await phone()
      await p.waitForFunction(() => document.querySelectorAll('[data-prohouse] .zone').length === 5, null, { timeout: 8000 })
      const r = await p.evaluate(() => {
        const box = document.querySelector('[data-prohouse]').getBoundingClientRect(), land = document.querySelector('.land').getBoundingClientRect()
        return { classic: !!document.querySelector('canvas.wxCanvas'), ratio: box.width / box.height, bottom: Math.abs(box.bottom - land.bottom) < 1, disabled: [...document.querySelectorAll('.zone')].filter(z => z.disabled).length, title: !!document.querySelector('.land h1')?.textContent.includes('Mijn woning'), titlePE: getComputedStyle(document.querySelector('.land h1')).pointerEvents }
      })
      ok('Thuis iPhone: Pro-woning, beeldverhouding 440:404, onderaan', !r.classic && Math.abs(r.ratio - 440 / 404) < .01 && r.bottom)
      ok('titel blijft, laat tikken door', r.title && r.titlePE === 'none')
      ok('zonder koppelingen alle vijf ramen uitgeschakeld', r.disabled === 5)
      ok('Pro-assets geladen (house.mjs, bridge.mjs, css, nacht)', ['house.mjs', 'bridge.mjs', 'house.css', 'night.webp'].every(f => p.assets.some(u => u.endsWith(f))))
      // Koppelen via Instellingen > Woning > Ruimtes koppelen, met zoeken.
      await p.evaluate(() => go('more')); await p.waitForTimeout(200)
      ok('Meer: Woning-instelling zichtbaar', await p.evaluate(() => !!document.querySelector('[data-action="go:houseset"]')))
      await p.evaluate(() => go('houseset')); await p.waitForTimeout(500)
      await p.click('[data-action="housepick:living"]'); await p.waitForTimeout(300)
      await p.fill('[data-field="houseq"]', 'eetta'); await p.waitForTimeout(300)
      const found = await p.evaluate(() => [...document.querySelectorAll('[data-action^="houseset:living:"]')].map(e => e.dataset.action))
      ok('zoeken in de kiezer, met Niet gekoppeld', found.includes('houseset:living:') && found.includes('houseset:living:light.eettafel') && found.length === 2)
      await p.click('[data-action="houseset:living:light.eettafel"]'); await p.waitForTimeout(700)
      for (const [room, id] of [['kitchen', 'light.kookeiland'], ['bed', 'light.pui'], ['office', 'light.hal'], ['bath', 'switch.badkamer_licht']]) {
        await p.evaluate(a => handle(a), 'housepick:' + room); await p.waitForTimeout(250)
        await p.evaluate(a => handle(a), `houseset:${room}:${id}`); await p.waitForTimeout(500)
      }
      await p.evaluate(a => handle(a), 'housepick:kitchen'); await p.waitForTimeout(300)
      ok('al gekoppelde lamp in kiezer uitgeschakeld', await p.evaluate(() => document.querySelector('[data-action="houseset:kitchen:light.eettafel"]')?.disabled === true))
      await p.evaluate(() => handle('close')); await p.waitForTimeout(200)
      const saved = await (await fetch(URL + 'api/house/settings')).json()
      ok('vijf koppelingen opgeslagen', JSON.stringify(saved.mapping) === JSON.stringify({ living: 'light.eettafel', kitchen: 'light.kookeiland', bed: 'light.pui', office: 'light.hal', bath: 'switch.badkamer_licht' }))
      ok('niet-beschikbare lamp gemarkeerd in instellingen', await p.evaluate(() => document.body.innerText.includes('niet beschikbaar')))
      // Toegankelijke lijst: schakelaar per ruimte.
      const sw = await p.evaluate(() => [...document.querySelectorAll('[data-action^="houseroom:"]')].map(e => e.dataset.action + '=' + e.getAttribute('aria-checked')))
      ok('lijst met schakelaars (niet voor onbereikbare lamp)', sw.length === 4 && !sw.some(x => x.startsWith('houseroom:office')))
      await p.click('[data-action="houseroom:bed"]'); await p.waitForTimeout(1200)
      ok('lijst: Slaapkamer (Pui) aangezet via server', (await (await fetch(URL + 'api/state')).json()).house.states['light.pui'].state === 'on')

      // Terug naar Thuis: ramen.
      await p.evaluate(() => go('home')); await p.waitForTimeout(800)
      const zones = await p.evaluate(() => [...document.querySelectorAll('.zone')].map(z => [z.dataset.room, z.disabled, z.getAttribute('aria-pressed'), z.getAttribute('aria-label')]))
      ok('kantoor (onbereikbaar) uitgeschakeld, andere vier actief', zones.filter(z => z[1]).length === 1 && zones.find(z => z[0] === 'Werkkamer')[1] === true)
      ok('ramen hebben een sprekende naam', zones.every(z => /Woonkamer|Keuken|Slaapkamer|Werkkamer|Badkamer/.test(z[3])))
      const before = (await (await fetch(URL + 'api/state')).json()).house.states
      for (const [room, id] of [['Woonkamer', 'light.eettafel'], ['Keuken', 'light.kookeiland'], ['Slaapkamer', 'light.pui'], ['Badkamer', 'switch.badkamer_licht']]) {
        await p.click(`.zone[data-room="${room}"]`); await p.waitForTimeout(1300)
        const now = (await (await fetch(URL + 'api/state')).json()).house.states[id].state
        ok(`raam ${room}: ${before[id].state} → ${now}`, now !== before[id].state)
      }
      // Helderheid en externe wijziging (alsof iemand in HA schakelt).
      await simSet('e=light.eettafel&s=on&b=64'); await p.waitForTimeout(1500)
      ok('externe wijziging zichtbaar (Woonkamer aan)', await p.evaluate(() => document.querySelector('.zone[data-room="Woonkamer"]').getAttribute('aria-pressed') === 'true'))
      await simSet('e=light.eettafel&s=off'); await p.waitForTimeout(1500)
      ok('externe wijziging zichtbaar (Woonkamer uit)', await p.evaluate(() => document.querySelector('.zone[data-room="Woonkamer"]').getAttribute('aria-pressed') === 'false'))
      // Televisie: alleen uitlezen, gloed volgt de status.
      const tvc = (await (await fetch(URL + 'api/house/settings')).json()).tvChoices.map(c => c.id)
      ok('tv-keuze: alleen televisies', tvc.includes('media_player.tv_woonkamer') && !tvc.some(id => /keuken$|speaker/.test(id)))
      ok('onbekende tv geweigerd → 400', (await post('/api/house/configure', { mapping: { ...(await (await fetch(URL + 'api/house/settings')).json()).mapping, tv: 'media_player.keuken' } })).status === 400)
      await p.evaluate(() => go('houseset')); await p.waitForTimeout(400)
      await p.click('[data-action="housepick:tv"]'); await p.waitForTimeout(300)
      await p.click('[data-action="houseset:tv:media_player.tv_woonkamer"]'); await p.waitForTimeout(700)
      const m2 = (await (await fetch(URL + 'api/house/settings')).json()).mapping
      ok('tv gekoppeld, lampen behouden', m2.tv === 'media_player.tv_woonkamer' && m2.living === 'light.eettafel')
      ok('tv schakelen kan niet → 400', (await post('/api/house/change', { room: 'tv', on: true })).status === 400)
      await p.evaluate(() => go('home')); await p.waitForTimeout(600)
      await p.evaluate(() => { const set = hp.scene.set; window.tvLog = []; hp.scene.set = o => { if ('tv' in o) tvLog.push(o.tv); return set(o) } })
      for (const [st, want] of [['on', true], ['playing', true], ['idle', true], ['standby', false], ['off', false], ['unavailable', false]]) {
        await simSet('e=media_player.tv_woonkamer&s=' + st); await p.waitForTimeout(1200)
        ok(`tv ${st} → gloed ${want ? 'aan' : 'uit'}`, await p.evaluate(() => tvLog.at(-1)) === want)
      }
      await simSet('e=media_player.tv_woonkamer&s=on'); await p.waitForTimeout(1200)
      ok('woonkamerraam bedient nog steeds de lamp', await p.evaluate(() => !document.querySelector('.zone[data-room="Woonkamer"]').disabled))
      // Ontbrekende entiteit.
      await simSet('e=light.kookeiland&s=gone'); await p.waitForTimeout(1500)
      ok('verdwenen lamp: raam uitgeschakeld', await p.evaluate(() => document.querySelector('.zone[data-room="Keuken"]').disabled))
      ok('verdwenen lamp: server weigert (4xx)', [400, 409].includes((await post('/api/house/change', { room: 'kitchen', on: true })).status))
      // Netwerkuitval: opdracht faalt, melding, raam weer bruikbaar.
      await p.route('**/api/house/change', r => r.abort('internetdisconnected'))
      await p.click('.zone[data-room="Woonkamer"]'); await p.waitForTimeout(800)
      const net = await p.evaluate(() => ({ toast: document.querySelector('.toast.error')?.textContent || '', enabled: !document.querySelector('.zone[data-room="Woonkamer"]').disabled }))
      ok('netwerkuitval: foutmelding en raam weer bruikbaar (' + net.toast + ')', net.toast === 'Geen verbinding met de server' && net.enabled)
      await p.evaluate(() => { ui.toast = null; render() })
      await p.unroute('**/api/house/change')
      // Achtergrond en terug: scène pauzeert, geen fout.
      await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')) }); await p.waitForTimeout(300)
      await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')) }); await p.waitForTimeout(500)
      ok('na achtergrond nog dezelfde scène, vijf ramen', await p.evaluate(() => document.querySelectorAll('[data-prohouse] .zone').length === 5 && hp.view !== null))
      // Navigeren houdt dezelfde instantie (geen herstart van de animatie).
      const id1 = await p.evaluate(() => { hp.el.dataset.t = 'x'; return 1 })
      await p.evaluate(() => go('lights')); await p.waitForTimeout(300); await p.evaluate(() => go('home')); await p.waitForTimeout(500)
      ok('na navigeren dezelfde woning-instantie', id1 && await p.evaluate(() => document.querySelector('[data-prohouse]').dataset.t === 'x'))
      // Regen en tik op de lucht (spetters) zonder fouten; weerbron blijft leidend.
      await p.evaluate(() => { ui.wxScene = { ...ui.wxScene, mode: 'rain' }; syncWeather() }); await p.waitForTimeout(400)
      await p.mouse.click(20, 230); await p.waitForTimeout(300)
      ok('weer volgt de app (regen), geen scriptfouten', p.errors.length === 0)
      ok('tik op de lucht opent geen venster', await p.evaluate(() => !ui.modal))
      await simSet('e=light.eettafel&s=on&b=255'); await simSet('e=light.pui&s=on'); await simSet('e=switch.badkamer_licht&s=on'); await p.evaluate(() => { ui.wxScene = { ...ui.wxScene, mode: 'clear' }; syncWeather() }); await p.waitForTimeout(1500)
      fs.mkdirSync(path.join(ROOT, 'test', 'out'), { recursive: true })
      await p.screenshot({ path: path.join(ROOT, 'test', 'out', 'woning-pro-iphone.png') })
      // Wisselen van woning.
      await p.evaluate(() => go('houseset')); await p.waitForTimeout(400)
      await p.click('[data-action="housestyle:classic"]'); await p.waitForTimeout(900)
      await p.evaluate(() => go('home')); await p.waitForTimeout(700)
      ok('klassiek gekozen: klassieke woning terug', await p.evaluate(() => !!document.querySelector('canvas.wxCanvas') && !document.querySelector('[data-prohouse]') && hp.view === null))
      await p.evaluate(() => go('houseset')); await p.waitForTimeout(300)
      await p.click('[data-action="housestyle:pro"]'); await p.waitForTimeout(900)
      await p.evaluate(() => go('home')); await p.waitForTimeout(1200)
      ok('terug naar vijf ruimtes', await p.evaluate(() => document.querySelectorAll('[data-prohouse] .zone').length === 5))
      ok('geen scriptfouten', p.errors.length === 0)
      await p.close()
      // Reduced motion.
      const rm = await phone({ reducedMotion: 'reduce' })
      await rm.waitForFunction(() => document.querySelectorAll('[data-prohouse] .zone').length === 5, null, { timeout: 8000 })
      ok('reduced motion: woning staat, geen fouten', rm.errors.length === 0)
      await rm.close()
      // Tablet: indeling blijft (brede klassieke scène).
      const t = await b.newPage({ viewport: { width: 1024, height: 768 }, hasTouch: true, locale: 'nl-NL' })
      const ta = []; t.on('request', r => { if (r.url().includes('/assets/woning-pro/')) ta.push(r.url()) })
      await t.goto(URL); await t.waitForSelector('.phone.tab', { state: 'attached' }); await t.waitForTimeout(800)
      ok('tablet: bestaande indeling, geen Pro-woning', await t.evaluate(() => !!document.querySelector('canvas.wxCanvas.wide') && !document.querySelector('[data-prohouse]')) && ta.length === 0)
      await t.close()
    }
    await stop()

    // ---------- Fase 3: herstart met pro ----------
    console.log('Herstart met pro')
    await start('pro')
    {
      const set = await (await fetch(URL + 'api/house/settings')).json()
      ok('koppelingen bewaard na herstart', set.mapping.living === 'light.eettafel' && set.mapping.bath === 'switch.badkamer_licht')
    }
    await stop()

    // ---------- Fase 4: pro weer weg ----------
    console.log('Pro verwijderd')
    await start('Pro')
    {
      const st = await (await fetch(URL + 'api/state')).json()
      ok('afwijkende waarde (Pro): klassiek, geen woninggegevens', st.features.proHouse === false && !('house' in st))
      ok('routes weer 404', (await fetch(URL + 'api/house/settings')).status === 404)
      const p = await phone()
      ok('klassieke woning, geen Pro-assets', await p.evaluate(() => !!document.querySelector('canvas.wxCanvas')) && p.assets.length === 0)
      await p.close()
      const raw = JSON.parse(fs.readFileSync(path.join(DATA, 'sage-home.json'), 'utf8'))
      ok('eerdere keuzes bewaard in opslag', raw.house?.mapping?.living === 'light.eettafel')
    }
  } finally {
    await stop()
    await b.close()
    fs.rmSync(DATA, { recursive: true, force: true })
  }
})().catch(e => { console.error(e); process.exitCode = 1; stop() })
