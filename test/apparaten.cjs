// Browsertest Apparaten-filters (Playwright + Chrome, simulator op poort 8095). Uitvoeren: node test/apparaten.cjs
const path = require('node:path'), fs = require('node:fs'), { spawn } = require('node:child_process')
const { chromium } = require(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright')
const CHROME = process.env.CHROME || '/usr/bin/google-chrome'
const ROOT = path.join(__dirname, '..'), PORT = 8095, URL = 'http://127.0.0.1:' + PORT + '/'
const DATA = path.join(ROOT, 'data-apparaten')
const ok = (name, v) => { console.log((v ? '  ✓ ' : '  ✗ ') + name); if (!v) process.exitCode = 1 }
const wait = ms => new Promise(r => setTimeout(r, ms))
let sim = null
async function start(env = {}) {
  sim = spawn(process.execPath, ['dev/sim.cjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), BIND: '127.0.0.1', TZ: 'Europe/Amsterdam', DATA_DIR: DATA, ...env }, stdio: 'ignore' })
  for (let i = 0; i < 60; i++) { try { if ((await fetch(URL)).ok) break } catch {} await wait(200) }
  await wait(600)
}
async function stop() { if (sim) { sim.kill(); await new Promise(r => sim.once('exit', r)); sim = null } }
const simSet = q => fetch('http://127.0.0.1:18123/sim/set?' + q)
const chips = p => p.evaluate(() => [...document.querySelectorAll('.devCat')].map(b => b.dataset.action.slice(7) + '=' + b.querySelector('small').textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')))
const names = p => p.evaluate(() => [...document.querySelectorAll('.lightGrid .lightTile b, .lightGrid .climTile b, .lightGrid [data-lamp] b')].map(b => b.textContent).filter((v, i, a) => a.indexOf(v) === i))

;(async () => {
  fs.rmSync(DATA, { recursive: true, force: true })
  const b = await chromium.launch({ executablePath: CHROME })
  const page = async (opts = {}) => {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'nl-NL', ...opts })
    p.errors = []; p.on('pageerror', e => p.errors.push(String(e)))
    p.posts = []; p.on('request', r => { if (r.method() === 'POST' && /\/api\/(light|lights|media|cover|kitchen|climate)/.test(r.url())) p.posts.push(r.url()) })
    await p.goto(URL); await p.waitForSelector('.phone', { state: 'attached' }); await p.waitForTimeout(900)
    await p.evaluate(() => go('lights')); await p.waitForTimeout(700)
    return p
  }
  try {
    await start()
    const p = await page()
    ok('titel Apparaten met kiezer, geen oude kamerknoppen', await p.evaluate(() => document.querySelector('.devTitle span')?.textContent === 'Apparaten' && !document.querySelector('[data-action^="lfilter:"]')))
    ok('precies één rij categorieën', await p.evaluate(() => document.querySelectorAll('.devCats').length === 1))
    const c0 = await chips(p)
    ok('categorieën met status: ' + c0.join(' | '), c0.some(c => c.startsWith('lights=')) && c0.some(c => c.startsWith('climate=')))
    ok('aanraakvlakken ≥ 44 px', await p.evaluate(() => [...document.querySelectorAll('.devCat, .devTitle, .devHead .headBtns button')].every(e => e.getBoundingClientRect().height >= 44)))
    // Kamermenu
    await p.click('.devTitle'); await p.waitForTimeout(300)
    const menu = await p.evaluate(() => ({ items: [...document.querySelectorAll('.devMenu [role=menuitemradio]')].map(e => e.textContent + (e.getAttribute('aria-checked') === 'true' ? '*' : '')), focus: document.activeElement?.closest('.devMenu') != null, z: (() => { const m = document.querySelector('.devMenu').getBoundingClientRect(); const el = document.elementFromPoint(m.left + 20, m.bottom - 12); return !!el?.closest('.devMenu') })() }))
    ok('menu: Alle kamers aangevinkt + kamers in volgorde: ' + menu.items.join(', '), menu.items[0] === 'Alle kamers*' && menu.items.length >= 4)
    ok('menu krijgt focus en ligt boven de kaarten', menu.focus && menu.z)
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('Escape'); await p.waitForTimeout(200)
    ok('Escape sluit, focus terug op de titel', await p.evaluate(() => !document.querySelector('.devMenu') && document.activeElement?.classList.contains('devTitle')))
    await p.click('.devTitle'); await p.waitForTimeout(200)
    await p.mouse.click(300, 700); await p.waitForTimeout(250)
    ok('tik buiten het menu sluit', await p.evaluate(() => !document.querySelector('.devMenu')) && p.posts.length === 0)
    // Apparaten → Keuken → Lampen, Kookeiland uitzetten: telling wijzigt, detail blijft open.
    await p.evaluate(() => handle('devmenu')); await p.waitForTimeout(150)
    await p.click('[data-action="devroom:keuken"]'); await p.waitForTimeout(300)
    ok('titel = Keuken, geen dubbele kamerkop', await p.evaluate(() => document.querySelector('.devTitle span').textContent === 'Keuken' && !document.querySelector('.lgroup')))
    await p.click('[data-action="devcat:lights"]'); await p.waitForTimeout(300)
    const before = (await chips(p)).find(c => c.startsWith('lights='))
    ok('Keuken + Lampen: alleen lampen (' + (await names(p)).join(', ') + ')', (await names(p)).every(n => ['Kookeiland', 'Koffiecorner'].includes(n)))
    await p.click('.lightTile[data-lamp="light.kookeiland"] .tileOpen'); await p.waitForTimeout(500)
    await simSet('e=light.kookeiland&s=off'); await p.waitForTimeout(1400)
    const after = (await chips(p)).find(c => c.startsWith('lights='))
    ok(`telling wijzigt (${before} → ${after}), detail blijft open`, before !== after && await p.evaluate(() => ui.modal?.type === 'lamp' && !!document.querySelector('.controls')))
    await p.evaluate(() => handle('close')); await p.waitForTimeout(300)
    await simSet('e=light.kookeiland&s=on&b=204'); await p.waitForTimeout(800)
    // Keuken → Huishouden → Hal: categorie vervalt.
    await p.evaluate(() => handle('devcat:appliances')); await p.waitForTimeout(250)
    ok('Keuken + Huishouden gekozen', await p.evaluate(() => ui.devCat === 'appliances'))
    await p.evaluate(() => { handle('devmenu'); handle('devroom:hal') }); await p.waitForTimeout(300)
    ok('in Hal vervalt Huishouden', await p.evaluate(() => ui.devCat === '' && !document.querySelector('.devCat[aria-pressed=true]')))
    await p.evaluate(() => { handle('devmenu'); handle('devroom:keuken') }); await p.waitForTimeout(250)
    await p.evaluate(() => handle('devcat:lights')); await p.evaluate(() => { handle('devmenu'); handle('devroom:woonkamer') }); await p.waitForTimeout(250)
    ok('Lampen blijft bij wissel naar Woonkamer', await p.evaluate(() => ui.devCat === 'lights'))
    await p.evaluate(() => handle('devcat:lights')); await p.waitForTimeout(200)
    ok('nogmaals tikken wist de categorie', await p.evaluate(() => ui.devCat === ''))
    // Alle kamers, zoek Eettafel, wis: oorspronkelijke volgorde.
    await p.evaluate(() => { handle('devmenu'); handle('devroom:') }); await p.waitForTimeout(250)
    const order0 = await names(p)
    await p.click('[data-action="lightfind"]'); await p.waitForTimeout(150)
    await p.keyboard.type('eettafel'); await p.waitForTimeout(250)
    ok('zoeken: alleen Eettafel', JSON.stringify(await names(p)) === '["Eettafel"]')
    ok('zoeken houdt focus', await p.evaluate(() => document.activeElement?.dataset.field === 'lightq'))
    await p.evaluate(() => handle('devcat:media')); await p.waitForTimeout(250)
    ok('zoeken + categorie zonder treffer: lege status, filters bereikbaar', await p.evaluate(() => !!document.querySelector('.lempty') && document.querySelectorAll('.devCat').length > 1))
    await p.evaluate(() => handle('devcat:media')); await p.fill('[data-field="lightq"]', ''); await p.waitForTimeout(250)
    ok('zoekterm wissen: oorspronkelijke volgorde', JSON.stringify(await names(p)) === JSON.stringify(order0))
    await p.evaluate(() => handle('lightfind')); await p.waitForTimeout(150)
    // Compacte titel bij scrollen; categorieën schuiven mee.
    await p.evaluate(() => { document.querySelector('.lightsPage .scroll').scrollTop = 400 }); await p.waitForTimeout(300)
    const sc = await p.evaluate(() => ({ head: document.querySelector('.devHead').getBoundingClientRect().top, scale: getComputedStyle(document.querySelector('.devHead')).getPropertyValue('--scale'), cats: document.querySelector('.devCats').getBoundingClientRect().bottom }))
    ok(`titel blijft vast en compact (top ${Math.round(sc.head)}, schaal ${(+sc.scale).toFixed(2)}), categorieën uit beeld`, sc.head < 2 && +sc.scale < 1 && sc.cats < 60)
    await p.evaluate(() => handle('devcat:lights')); await p.waitForTimeout(300)
    ok('filterkeuze: terug naar boven', await p.evaluate(() => document.querySelector('.lightsPage .scroll').scrollTop === 0))
    await p.evaluate(() => handle('devcat:lights'))
    // Offline apparaat blijft meetellen als aanwezig.
    ok('onbeschikbare lamp blijft zichtbaar en Lampen meldt deels onbekend', (await names(p)).includes('Hal plafond') && (await chips(p)).some(c => c.startsWith('lights=') && c.includes('onbekend')))
    ok('filters sturen geen opdrachten', p.posts.length === 0)
    // Categorieën aanpassen
    await p.evaluate(() => handle('lightedit')); await p.waitForTimeout(200)
    ok('Wijzig: knop Categorieën aanpassen', await p.evaluate(() => !!document.querySelector('[data-action="modal:devcats"]')))
    await p.click('[data-action="modal:devcats"]'); await p.waitForTimeout(250)
    await p.click('[data-action="devmove:media:-1"]'); await p.click('[data-action="devshow:climate"]'); await p.waitForTimeout(150)
    await p.click('[data-action="devcancel"]'); await p.waitForTimeout(250)
    ok('Annuleer laat alles zoals het was', (await chips(p)).some(c => c.startsWith('climate=')))
    await p.click('[data-action="modal:devcats"]'); await p.waitForTimeout(250)
    await p.click('[data-action="devmove:media:-1"]'); await p.click('[data-action="devmove:media:-1"]'); await p.click('[data-action="devshow:climate"]'); await p.waitForTimeout(150)
    await p.click('[data-action="devsave"]'); await p.waitForTimeout(500)
    const saved = (await chips(p)).map(c => c.split('=')[0])
    ok('bewaard: Klimaat weg, Media vooraan (' + saved.join(',') + ')', !saved.includes('climate') && saved[0] === 'media')
    await p.reload(); await p.waitForTimeout(900); await p.evaluate(() => go('lights')); await p.waitForTimeout(800)
    ok('na herladen nog zo', JSON.stringify((await chips(p)).map(c => c.split('=')[0])) === JSON.stringify(saved))
    ok('alle apparaten blijven in de lijst (ook klimaat)', await p.evaluate(() => !!document.querySelector('.climTile, [data-lamp^="climate."]')))
    await p.evaluate(() => { handle('lightedit'); handle('modal:devcats') }); await p.waitForTimeout(250)
    await p.click('[data-action="devreset"]'); await p.click('[data-action="devsave"]'); await p.waitForTimeout(500)
    ok('Herstel standaard: Klimaat weer eerst', (await chips(p))[0]?.startsWith('climate='))
    await p.evaluate(() => { handle('modal:devcats') }); await p.waitForTimeout(200)
    await p.evaluate(() => { for (const k of Filters.keys) if (!ui.devDraft.hidden.includes(k)) handle('devshow:' + k); handle('devsave') }); await p.waitForTimeout(500)
    ok('alles verborgen: geen rij, wel alle apparaten', await p.evaluate(() => !document.querySelector('.devCats') && document.querySelectorAll('.lightGrid [data-lamp]').length > 8))
    await p.evaluate(() => { handle('modal:devcats'); handle('devreset'); handle('devsave') }); await p.waitForTimeout(500)
    ok('geen scriptfouten', p.errors.length === 0)
    // Licht thema en tablet: zelfde logica.
    const t = await page({ viewport: { width: 1180, height: 820 }, isMobile: false, colorScheme: 'light' })
    ok('tablet: titel + categorieën, meer filters in één rij', await t.evaluate(() => { const r = [...document.querySelectorAll('.devCat')].map(e => e.getBoundingClientRect().top); return !!document.querySelector('.phone.tab .devTitle') && r.length > 4 && new Set(r.map(Math.round)).size === 1 }))
    await t.evaluate(() => handle('devcat:cameras')); await t.waitForTimeout(400)
    ok('tablet: gekozen knop in beeld', await t.evaluate(() => { const e = document.querySelector('.devCat[aria-pressed=true]').getBoundingClientRect(), r = document.querySelector('.devCats').getBoundingClientRect(); return e.left >= r.left - 1 && e.right <= r.right + 1 }))
    ok('tablet: geen scriptfouten', t.errors.length === 0)
    await stop()
    // Ander profiel (aanmelden met wachtwoord): eigen keuzes.
    fs.rmSync(DATA, { recursive: true, force: true })
    await start({ APP_PASSWORD: 'test-wachtwoord' })
    const login = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const q = await c.newPage(); await q.goto(URL); await q.evaluate(() => fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sage': '1' }, body: JSON.stringify({ password: 'test-wachtwoord' }) })); await q.goto(URL); await q.waitForTimeout(900); return q }
    const a1 = await login(), a2 = await login()
    await a1.evaluate(() => fetch('/api/devfilters', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Sage': '1' }, body: JSON.stringify({ prefs: { order: ['media'], hidden: ['lights'] } }) }))
    const p1 = await a1.evaluate(() => fetch('/api/devfilters').then(r => r.json())), p2 = await a2.evaluate(() => fetch('/api/devfilters').then(r => r.json()))
    ok('ander profiel houdt eigen categorieën', p1.prefs.hidden.includes('lights') && !p2.prefs.hidden.includes('lights'))
    ok('ongeldige categorie geweigerd', (await a1.evaluate(() => fetch('/api/devfilters', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Sage': '1' }, body: JSON.stringify({ prefs: { order: ['bad'], hidden: [] } }) }).then(r => r.status))) === 400)
  } finally {
    await stop(); await b.close(); fs.rmSync(DATA, { recursive: true, force: true })
  }
})().catch(e => { console.error(e); process.exitCode = 1; stop() })
