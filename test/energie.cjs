// Browsertest Energie (ontwerp Energie-Woning). Simulator op poort 8090. Uitvoeren: node test/energie.cjs
const path = require('node:path'), fs = require('node:fs'), { spawn } = require('node:child_process')
const { chromium } = require(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright')
const ROOT = path.join(__dirname, '..'), PORT = 8090, URL = 'http://127.0.0.1:' + PORT + '/', DATA = path.join(ROOT, 'data-energie')
const ok = (name, v) => { console.log((v ? '  ✓ ' : '  ✗ ') + name); if (!v) process.exitCode = 1 }
const wait = ms => new Promise(r => setTimeout(r, ms))
const simSet = q => fetch('http://127.0.0.1:18123/sim/set?' + q)
let sim
;(async () => {
  fs.rmSync(DATA, { recursive: true, force: true })
  sim = spawn(process.execPath, ['dev/sim.cjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), BIND: '127.0.0.1', TZ: 'Europe/Amsterdam', DATA_DIR: DATA }, stdio: 'ignore' })
  for (let i = 0; i < 60; i++) { try { if ((await fetch(URL)).ok) break } catch {} await wait(200) }
  await wait(600)
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  try {
    // API: kosten uit HA-kostensensoren, gasvergelijking, live met hiaten, actuele verbruikers zonder ontbrekende metingen.
    const api = async q => (await fetch(URL + 'api/energy?' + q)).json()
    const day = await api('period=day&offset=0')
    ok('dag: verbruik, opwek, kosten en gaskosten aanwezig', day.totals.usage > 0 && day.totals.solar >= 0 && typeof day.totals.cost === 'number' && typeof day.totals.gasCost === 'number')
    ok('dag: vorige periode voor gas (zelfde verstreken tijd)', typeof day.gasPrev === 'number' && day.prevLabel === 'T.o.v. gisteren')
    ok('verbruikers: onbeschikbare meting weggefilterd, kW omgerekend', day.power.length === 2 && day.power.some(x => x.w === 90) && !day.power.some(x => /vaatwasser/i.test(x.id)))
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'nl-NL', colorScheme: 'dark', timezoneId: 'Europe/Amsterdam' })
    const errs = []; p.on('pageerror', e => errs.push(String(e)))
    await p.addInitScript(() => { window.__mounts = 0; const t = setInterval(() => { if (window.mountWeather && !window.mountWeather.__w) { const f = window.mountWeather; window.mountWeather = (...a) => { window.__mounts++; return f(...a) }; window.mountWeather.__w = true; clearInterval(t) } }, 5) })
    await p.goto(URL); await p.waitForTimeout(1400)
    await p.evaluate(async () => { S.settings = await call('PUT', '/api/settings', { sensors: { power: 'sensor.p1_vermogen', solar: 'sensor.omvormer_vermogen', gasFlow: 'sensor.gas_debiet' } }) })
    await p.evaluate(() => go('energy')); await p.waitForTimeout(1500)
    const canvas = await p.evaluate(() => { window.__c = document.querySelector('.eLand canvas'); return !!window.__c })
    ok('woning van Thuis bovenaan, titel Energie, geen weerknop of meldingen', canvas && await p.evaluate(() => document.querySelector('.eLand h1').textContent === 'Energie' && !document.querySelector('.eLand .weather, .eLand .wasteNote, .eLand .noteBox')))
    ok('actuele rij: 640 W, 1.840 W, 0,12 m³/u', await p.evaluate(() => { const t = document.querySelector('.eNow').textContent; return /640\s*W/.test(t) && /1\.840 ?W/.test(t) && /0,12 ?m³\/u/.test(t) }))
    ok('kerncijfers stroom: verbruik, opgewekt, kosten in euro', await p.evaluate(() => { const t = document.querySelector('.eKeys').textContent; return /Verbruik/.test(t) && /Opgewekt/.test(t) && /€/.test(t) }))
    for (const [a, n] of [['ekind:gas', 'gas'], ['eperiod:week', 'week'], ['eperiod:live', 'live'], ['ekind:elec', 'stroom'], ['eperiod:day', 'dag']]) { await p.click(`[data-action="${a}"]`); await p.waitForTimeout(700) }
    ok('wisselen van soort en periode: zelfde canvas, scène één keer gemaakt', await p.evaluate(() => document.querySelector('.eLand canvas') === window.__c && window.__mounts <= 1))
    await p.click('[data-action="ekind:gas"]'); await p.waitForTimeout(500)
    ok('gas: gasverbruik in m³, vergelijking met label, kosten', await p.evaluate(() => { const t = document.querySelector('.eKeys').textContent; return /m³/.test(t) && /T\.o\.v\. gisteren/.test(t) && /€/.test(t) }))
    ok('gas dag: oranje staven per uur, eenheid m³', await p.evaluate(() => document.querySelectorAll('.eBar.gas').length > 3 && document.querySelector('.eUnit').textContent === 'm³'))
    // Interval kiezen met tik en toetsenbord.
    await p.click('.eHit[data-i="3"]'); await p.waitForTimeout(300)
    ok('tik: interval en waarde zichtbaar', await p.evaluate(() => /03:00–04:00/.test(document.querySelector('.eRead').textContent) && /m³/.test(document.querySelector('.eRead').textContent)))
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300)
    ok('pijltje rechts: volgend interval met focus', await p.evaluate(() => /04:00–05:00/.test(document.querySelector('.eRead').textContent) && document.activeElement?.dataset.i === '4'))
    await p.click('[data-action="eperiod:live"]'); await p.waitForTimeout(1200)
    ok('gas live: debiet per minuut met hiaat', await p.evaluate(() => { const d = ui.energy.cache.get('live:0').data; return d.unit.gas === 'm³/u' && d.buckets.some(b => b.gas === null) && d.buckets.some(b => b.gas > 0) }))
    await p.click('[data-action="ekind:elec"]'); await p.waitForTimeout(400)
    ok('stroom live: lijnen in kW', await p.evaluate(() => document.querySelector('.eUnit').textContent === 'kW' && document.querySelectorAll('.eLine').length >= 1))
    // Echte nul en ontbrekend.
    await simSet('e=sensor.omvormer_vermogen&s=0'); await simSet('e=sensor.p1_vermogen&s=unavailable'); await p.waitForTimeout(1200)
    ok('echte nul toont 0, onbeschikbaar toont Onbekend', await p.evaluate(() => { const t = document.querySelector('.eNow').textContent.replace(/\s+/g, ' '); return /Onbekend\s*Verbruik/.test(t) && /Verbruik\s*0\s*W\s*Zonnepanelen/.test(t) }))
    // Laatste kaart vrij van het menu bij volledig omlaag scrollen.
    await p.click('[data-action="eperiod:day"]'); await p.waitForTimeout(700)
    await p.evaluate(() => { const s = document.querySelector('.scroll'); s.scrollTop = s.scrollHeight }); await p.waitForTimeout(400)
    ok('laatste kaart boven het menu', await p.evaluate(() => { const cards = document.querySelectorAll('.eCard'); const last = cards[cards.length - 1].getBoundingClientRect(), nav = document.querySelector('nav').getBoundingClientRect(); return last.bottom <= nav.top + 1 }))
    // Buiten beeld gepauzeerd.
    ok('woning buiten beeld: animatie gepauzeerd', await p.evaluate(() => ui.heroOff === true))
    // Terug naar Thuis: hetzelfde canvas.
    await p.evaluate(() => go('home')); await p.waitForTimeout(600)
    ok('terug naar Thuis: zelfde canvas, geen nieuwe scène', await p.evaluate(() => document.querySelector('.land canvas') === window.__c && window.__mounts <= 1 && !ui.heroOff))
    ok('geen paginafouten', errs.length === 0 || (console.log(errs), false))
    // 320 px zonder horizontale overloop.
    const q = await b.newPage({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, locale: 'nl-NL' })
    await q.goto(URL); await q.waitForTimeout(1200); await q.evaluate(() => go('energy')); await q.waitForTimeout(1500)
    ok('320 px: geen horizontale overloop', await q.evaluate(() => [...document.querySelectorAll('.eDock > *')].every(e => e.scrollWidth <= e.clientWidth + 1)))
    // Tablet.
    const t = await b.newPage({ viewport: { width: 1180, height: 820 }, hasTouch: true, locale: 'nl-NL' }); const te = []; t.on('pageerror', e => te.push(String(e)))
    await t.goto(URL); await t.waitForTimeout(1200); await t.evaluate(() => go('energy')); await t.waitForTimeout(1500)
    ok('tablet: brede woning, zelfde volgorde', await t.evaluate(() => !!document.querySelector('.eTab .eLand canvas.wide') && !!document.querySelector('.eNow + .eKinds')) && te.length === 0)
  } catch (e) { console.error(e); process.exitCode = 1 }
  finally { await b.close(); sim.kill(); fs.rmSync(DATA, { recursive: true, force: true }) }
})()
