// Browsertest 3D-printer (Playwright + Chrome, simulator op poort 8094). Uitvoeren: node test/printer.cjs
// Bedient alleen de gesimuleerde Kobra; de simulator registreert de knoppen die worden ingedrukt.
const path = require('node:path'), fs = require('node:fs'), { spawn } = require('node:child_process')
const { chromium } = require(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright')
const CHROME = process.env.CHROME || '/usr/bin/google-chrome'
const ROOT = path.join(__dirname, '..'), PORT = 8094, URL = 'http://127.0.0.1:' + PORT + '/'
const DATA = path.join(ROOT, 'data-printer'), OUT = path.join(__dirname, 'out')
const ok = (name, v) => { console.log((v ? '  ✓ ' : '  ✗ ') + name); if (!v) process.exitCode = 1 }
const wait = ms => new Promise(r => setTimeout(r, ms))
let sim = null
async function start() {
  sim = spawn(process.execPath, ['dev/sim.cjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), BIND: '127.0.0.1', TZ: 'Europe/Amsterdam', DATA_DIR: DATA, SIM_PRINT_DELAY: '400' }, stdio: 'ignore' })
  for (let i = 0; i < 60; i++) { try { if ((await fetch(URL)).ok) break } catch {} await wait(200) }
  await wait(600)
}
async function stop() { if (sim) { sim.kill(); await new Promise(r => sim.once('exit', r)); sim = null } }
const simPrint = q => fetch('http://127.0.0.1:18123/sim/print?' + q)
const simSet = q => fetch('http://127.0.0.1:18123/sim/set?' + q)

;(async () => {
  fs.rmSync(DATA, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true })
  const b = await chromium.launch({ executablePath: CHROME })
  const page = async (opts = {}) => {
    const p = await b.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'nl-NL', ...opts })
    p.errors = []; p.on('pageerror', e => p.errors.push(String(e)))
    p.cmds = []; p.on('request', r => { if (r.method() === 'POST' && /\/api\/printer\/command/.test(r.url())) p.cmds.push(r.postData()) })
    await p.goto(URL); await p.waitForSelector('.phone', { state: 'attached' }); await p.waitForTimeout(900)
    return p
  }
  try {
    await start()
    let p = await page()
    // Instellen via Meer → 3D-printer: voorstel uit de statussensor, statustabel bevestigen.
    await p.evaluate(() => go('more')); await p.waitForTimeout(300)
    ok('Meer toont 3D-printer: niet gekoppeld', await p.evaluate(() => !!document.querySelector('[data-action="go:printers"]')))
    await p.click('[data-action="go:printers"]'); await p.waitForTimeout(500)
    ok('lege staat zegt dat er nog niets gekoppeld is', await p.evaluate(() => /Nog geen 3D-printer/.test(document.querySelector('main').textContent)))
    await p.selectOption('select[data-prfield="newstate"]', 'sensor.kobra_status'); await p.waitForTimeout(200)
    await p.click('[data-action="prsuggest"]'); await p.waitForTimeout(600)
    const sug = await p.evaluate(() => ({ d: ui.prDraft, cur: document.querySelector('.prMap')?.textContent }))
    ok('voorstel vult velden van hetzelfde apparaat (' + Object.keys(sug.d.fields).join(',') + ')', sug.d.fields.progress?.id === 'sensor.kobra_progress' && sug.d.fields.remaining?.factor === 60 && sug.d.actions.stop === 'button.kobra_stop' && sug.d.camera === 'camera.kobra_camera')
    ok('statustabel toont de huidige ruwe waarde (idle)', /idle/.test(sug.cur))
    ok('eigen entiteiten bovenaan in de kiezer', await p.evaluate(() => document.querySelector('select[data-prfield="progress"] optgroup')?.label === 'Van deze printer'))
    await p.click('[data-action="prdsave"]'); await p.waitForTimeout(800)
    ok('opgeslagen: printer in lijst en in snapshot', await p.evaluate(() => ui.prCfg.printers.length === 1 && S.ha.printers?.length === 1 && S.ha.printers[0].state === 'idle'))

    // Apparaten: kleine kaart, in de categorie apparaten, printercamera niet dubbel.
    await p.evaluate(() => go('lights')); await p.waitForTimeout(500)
    ok('kleine printerkaart in Apparaten, status Gereed', await p.evaluate(() => /Gereed/.test(document.querySelector('.lightTile.printer')?.textContent || '')))
    ok('printercamera niet als losse cameratile', await p.evaluate(() => !document.querySelector('[data-action="camera:camera.kobra_camera"]:not(.prCamBtn)')))
    ok('Favorieten: idle printer niet automatisch', await p.evaluate(() => { go('home'); return !document.querySelector('.favs [data-fav=printer]') }))

    // Start print: auto in Favorieten, voortgang en eindtijd.
    await simPrint('start'); await p.waitForTimeout(2600)
    const fav = await p.evaluate(() => { go('home'); const c = document.querySelector('.favs [data-fav=printer]'); return { n: document.querySelectorAll('.favs [data-fav=printer]').length, t: c?.textContent || '' } })
    ok('printend: automatisch één kaart in Favorieten (' + fav.t.replace(/\s+/g, ' ').slice(0, 60) + ')', fav.n === 1 && /%/.test(fav.t))
    // Groot maken via wijzigen.
    await p.evaluate(() => handle('printerset:kobra_s1') ); await p.waitForTimeout(300)
    const key = await p.evaluate(() => printers()[0].key)
    if (key !== 'kobra_s1') { await p.evaluate(k => handle('printerset:' + k), key); await p.waitForTimeout(300) }
    ok('wijzigsheet met naam, kamer, grootte en automatisch', await p.evaluate(() => !!document.querySelector('[data-field="prname"]') && !!document.querySelector('select[data-prarea]') && !!document.querySelector('[data-action^="prsize:"]') && !!document.querySelector('[data-action^="prauto:"]')))
    await p.click(`[data-action="prsize:${key}:large"]`); await p.waitForTimeout(500)
    await p.evaluate(() => closeModal()); await p.waitForTimeout(300)
    await p.evaluate(() => go('lights')); await p.waitForTimeout(300)
    ok('grote kaart op Apparaten met balk en object Telefoonhouder', await p.evaluate(() => { const c = document.querySelector('.prCard'); return !!c?.querySelector('.prTrack i') && /Telefoonhouder/.test(c.textContent) }))
    await p.screenshot({ path: path.join(OUT, 'printer-groot.png') })
    await p.evaluate(() => go('home')); await p.waitForTimeout(300)
    ok('favoriet als tegel: illustratie, statusregel met % en Nog, balk, pauzeknop', await p.evaluate(() => { const c = document.querySelector('.favs [data-fav=printer]'); return !!c?.querySelector('img.machine') && /\d+% · Nog/.test(c.querySelector('small').textContent) && !!c.querySelector('.meter:not(.empty)') && !!c.querySelector('[data-action^="prquick:"][data-action$=":pause"]') }))

    // Detail en bevestiging; wisselt de print tijdens bevestigen → niets versturen.
    await p.click('.favs [data-fav=printer] .fopen'); await p.waitForTimeout(500)
    ok('detail met voortgang, feiten en Pauzeren/Stoppen', await p.evaluate(() => { const m = document.querySelector('.modal, .sheet, [role=dialog]'); return !!m && /Pauzeren/.test(m.textContent) && /Stoppen/.test(m.textContent) }))
    await p.screenshot({ path: path.join(OUT, 'printer-detail.png') })
    await p.click(`[data-action="prask:${key}:stop"]`); await p.waitForTimeout(250)
    ok('stoppen vraagt eerst bevestiging, nog niets verstuurd', await p.evaluate(() => !!document.querySelector('.prAsk')) && p.cmds.length === 0)
    await p.click('[data-action="prcancel"]'); await p.waitForTimeout(200)
    ok('annuleren sluit de vraag zonder opdracht', await p.evaluate(() => !document.querySelector('.prAsk')) && p.cmds.length === 0)
    await p.click(`[data-action="prask:${key}:pause"]`); await p.waitForTimeout(200)
    await simPrint('finish'); await simPrint('start'); await p.waitForTimeout(1200)
    await p.click('[data-action="prgo"]'); await p.waitForTimeout(800)
    ok('nieuwe print tijdens bevestigen: geweigerd met melding', await p.evaluate(() => /veranderd|gewijzigd/i.test(document.querySelector('.prErr, [role=alert]')?.textContent || '')))
    // Gewoon pauzeren.
    await p.click(`[data-action="prask:${key}:pause"]`); await p.waitForTimeout(200)
    await p.click('[data-action="prgo"]'); await p.waitForTimeout(1800)
    ok('pauzeren bevestigd: status gepauzeerd, Hervatten zichtbaar', await p.evaluate(() => S.ha.printers[0].state === 'paused' && /Hervatten/.test(document.querySelector('.modal, .sheet, [role=dialog]')?.textContent || '')))
    ok('precies één opdracht per bevestiging (' + p.cmds.length + ')', p.cmds.length === 2)
    // Camera vanuit detail → terug naar detail.
    const cam = await p.$('.prCamBtn')
    if (cam) { await cam.click(); await p.waitForTimeout(400); await p.evaluate(() => closeModal()); await p.waitForTimeout(300) }
    ok('camera sluiten keert terug naar printerdetail', !!cam && await p.evaluate(() => ui.modal?.type === 'printer'))
    await p.evaluate(() => closeModal())

    // Herstart: grootte blijft bewaard; voltooid verdwijnt na de TTL.
    await stop(); await start()
    p = await page()
    ok('grootte bewaard na herstart', await p.evaluate(k => S.settings.cardSizes?.['printer.' + k] === 'large', key))
    await simPrint('finish'); await p.waitForTimeout(1200)
    ok('voltooid: kaart blijft (Voltooid) direct na afloop', await p.evaluate(() => { go('home'); return /voltooid/i.test(document.querySelector('.favs [data-fav=printer]')?.textContent || '') }))
    await p.evaluate(() => { const o = Date.now; Date.now = () => o() + 6 * 60e3; printerTick(); render() }); await p.waitForTimeout(300)
    ok('na 5 minuten weg uit Favorieten', await p.evaluate(() => { go('home'); return !document.querySelector('.favs [data-fav=printer]') }))

    // Handmatig vastzetten: geen dubbele kaart tijdens printen.
    await p.evaluate(async () => { S.settings = await call('PUT', '/api/settings', { favorites: [...(S.settings.favorites || []), 'printer'] }) }); await simPrint('start'); await p.waitForTimeout(2000)
    ok('vastgezet + printend: precies één kaart', await p.evaluate(() => { go('home'); return document.querySelectorAll('.favs [data-fav=printer]').length === 1 }))

    // Offline en camera weg.
    await simPrint('offline'); await p.waitForTimeout(1500)
    ok('offline: status Offline, geen bedieningsknoppen', await p.evaluate(k => { handle('printer:' + k); const t = document.querySelector('.modal, .sheet, [role=dialog]')?.textContent || ''; return S.ha.printers[0].state === 'offline' && !/Pauzeren|Stoppen/.test(t) }, key))
    await p.evaluate(() => closeModal())
    await simSet('e=camera.kobra_camera&s=gone'); await p.waitForTimeout(1200)
    ok('camera verdwenen: detail zonder camera, geen fout', await p.evaluate(k => { handle('printer:' + k); return !document.querySelector('.prCamBtn') }, key))
    await p.evaluate(() => closeModal())

    // Donker, smalle iPhone, tablet.
    await p.evaluate(() => { document.documentElement.classList.add('dark'); document.querySelector('.phone')?.classList.add('dark'); go('home') }); await p.waitForTimeout(300)
    await p.screenshot({ path: path.join(OUT, 'printer-donker.png') })
    ok('smalle iPhone: geen horizontale overloop', await p.evaluate(() => [...document.querySelectorAll('.favs [data-fav=printer]')].every(c => c.scrollWidth <= c.clientWidth + 1)))
    ok('geen paginafouten', p.errors.length === 0 || (console.log(p.errors), false))
    const t = await page({ viewport: { width: 1180, height: 820 }, isMobile: false, hasTouch: true })
    // Tablet: tegel in Favorieten, snelknop apart van openen; onbekende status leesbaar en zonder knop.
    await simPrint('start'); await t.waitForTimeout(2000)
    ok('tablet: printertegel in Favorieten', await t.evaluate(() => { go('home'); return !!document.querySelector('.tFavs [data-fav=printer]') }))
    await t.click('.tFavs [data-fav=printer] .fquick'); await t.waitForTimeout(400)
    ok('tablet: snelknop opent bevestiging, niets verstuurd', await t.evaluate(() => ui.modal?.type === 'printer' && !!document.querySelector('.prAsk')) && t.cmds.length === 0)
    await t.evaluate(() => closeModal()); await t.waitForTimeout(300)
    await t.click('.tFavs [data-fav=printer] .fopen'); await t.waitForTimeout(400)
    ok('tablet: tegel opent detail zonder vraag', await t.evaluate(() => ui.modal?.type === 'printer' && !document.querySelector('.prAsk')))
    await t.evaluate(() => closeModal())
    await simSet('e=binary_sensor.kobra_printing&s=off'); await simSet('e=sensor.kobra_status&s=kalibreren'); await t.waitForTimeout(1200)
    ok('onbekende status: leesbaar, geen snelknop', await t.evaluate(() => { go('home'); const c = document.querySelector('[data-fav=printer]'); return !c || (/Onbekend/.test(c.textContent) && !c.querySelector('.fquick')) }))
    await t.evaluate(k => handle('printer:' + k), key); await t.waitForTimeout(400)
    await t.screenshot({ path: path.join(OUT, 'printer-tablet.png') })
    ok('tablet: detail opent zonder fouten', await t.evaluate(() => ui.modal?.type === 'printer') && t.errors.length === 0)
  } catch (e) { console.error(e); process.exitCode = 1 }
  finally { await b.close(); await stop(); fs.rmSync(DATA, { recursive: true, force: true }) }
})()
