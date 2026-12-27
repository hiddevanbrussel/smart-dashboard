// Browsertest voor de tablet-Thuis en de rustmodus (Playwright + Chrome). Start zelf een simulator op poort 8097.
// Uitvoeren: node test/tablet.cjs   (PLAYWRIGHT=pad/naar/playwright, CHROME=pad/naar/chrome indien nodig)
const path = require('node:path'), fs = require('node:fs'), { spawn } = require('node:child_process')
const { chromium } = require(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright')
const CHROME = process.env.CHROME || '/usr/bin/google-chrome'
const ROOT = path.join(__dirname, '..'), PORT = 8097, URL = 'http://127.0.0.1:' + PORT + '/'
;(async () => {
 fs.rmSync(path.join(ROOT, 'data-sim'), { recursive: true, force: true })
 const sim = spawn(process.execPath, ['dev/sim.cjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), BIND: '127.0.0.1', TZ: 'Europe/Amsterdam' }, stdio: 'ignore' })
 try {
 for (let i = 0; i < 50; i++) { try { if ((await fetch(URL)).ok) break } catch {} await new Promise(r => setTimeout(r, 200)) }
 const b = await chromium.launch({ executablePath: CHROME })
 const ok = (name, v) => { console.log((v ? '  ✓ ' : '  ✗ ') + name); if (!v) process.exitCode = 1 }
 // Weergave per schermmaat: tablet vanaf een kortste zijde van 700 px; liggende telefoon en smalle split view blijven mobiel.
 for (const [w, h, tab] of [[1024, 768, true], [1180, 820, true], [768, 1024, true], [390, 844, false], [844, 390, false], [507, 768, false]]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: true, locale: 'nl-NL' })
  await p.goto(URL); await p.waitForSelector('.phone', { state: 'attached' })
  const r = await p.evaluate(() => {
   const t = document.querySelector('.phone.tab'); if (!t) return { tab: false }
   const vw = innerWidth, vh = innerHeight, out = [...document.querySelectorAll('.tabHome button, .tabHome input')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.right > vw + 1 || b.bottom > vh + 1 || b.left < -1) })
   const small = [...document.querySelectorAll('.tabHome button')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.width < 43.5 || b.height < 43.5) && !e.classList.contains('tBin') })
   return { tab: true, out: out.length, small: small.map(e => e.dataset.action) }
  })
  ok(`${w}×${h}: ${tab ? 'tablet' : 'mobiel'}`, r.tab === tab)
  if (tab) { ok(`${w}×${h}: niets buiten beeld`, r.out === 0); ok(`${w}×${h}: aanraakdoelen ≥ 44 px ${JSON.stringify(r.small)}`, r.small.length === 0) }
  await p.close()
 }
 // Apparaten: raster per schermmaat, zoeken, Wijzig, details openen en sluiten zonder bediening.
 for (const [w, h, cols] of [[1024, 768, 4], [1180, 820, 4], [768, 1024, 3], [390, 844, 2]]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: true, locale: 'nl-NL' })
  await p.goto(URL); await p.waitForSelector('.phone', { state: 'attached' })
  await p.evaluate(() => go('lights')); await p.waitForTimeout(300)
  const r = await p.evaluate(() => ({ cols: getComputedStyle(document.querySelector('.lightGrid')).gridTemplateColumns.split(' ').length, tab: !!document.querySelector('.phone.tab.lightsPage'), wide: Math.max(...[...document.querySelectorAll('.lightTile')].map(t => t.getBoundingClientRect().right)) <= innerWidth + 1,
   small: [...document.querySelectorAll('.tabScreen button:not([tabindex="-1"])')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.width < 43.5 || b.height < 43.5) }).map(e => e.dataset.action) }))
  ok(`Apparaten ${w}×${h}: ${cols} kolommen${cols === 2 ? ' (telefoon, mobiel)' : ''}`, r.cols === cols && r.tab === (cols !== 2))
  ok(`Apparaten ${w}×${h}: tegels binnen beeld`, r.wide)
  if (cols !== 2) ok(`Apparaten ${w}×${h}: tikdoelen ≥ 44 px ${JSON.stringify(r.small)}`, r.small.length === 0)
  await p.close()
 }
 {
  const p = await b.newPage({ viewport: { width: 1024, height: 768 }, hasTouch: true, locale: 'nl-NL' })
  const errs = []; p.on('pageerror', e => errs.push(e.message))
  const posts = []; p.on('request', r => { if (r.method() !== 'GET' && !/\/api\/(settings|events)/.test(r.url())) posts.push(r.method() + ' ' + r.url().replace(/.*\/api/, '')) })
  await p.goto(URL); await p.waitForSelector('.phone', { state: 'attached' })
  await p.evaluate(() => go('lights')); await p.waitForTimeout(300)
  // Zoeken: samen met het kamerfilter; leeg resultaat herkenbaar.
  await p.click('[data-action="lightfind"]'); await p.keyboard.type('koffie'); await p.waitForTimeout(200)
  ok('zoeken: alleen Koffiecorner', await p.evaluate(() => [...document.querySelectorAll('.lightTile b')].map(b => b.textContent).join() === 'Koffiecorner'))
  ok('zoeken: invoer houdt focus', await p.evaluate(() => document.activeElement?.dataset.field === 'lightq'))
  await p.evaluate(() => handle('lfilter:woonkamer')); await p.waitForTimeout(200)
  ok('zoeken + kamer zonder treffer: lege melding', await p.evaluate(() => !!document.querySelector('.lempty') && !document.querySelector('.lightTile')))
  await p.evaluate(() => { handle('lfilter:all'); handle('lightfind') }); await p.waitForTimeout(200)
  ok('zoeken sluiten: alles weer zichtbaar', await p.evaluate(() => document.querySelectorAll('.lightTile').length > 8 && !ui.lightQuery))
  // Details uit een gescrolde lijst: geen opdrachten bij openen/sluiten, scrollpositie en focus terug.
  await p.evaluate(() => { document.querySelector('.tScroll').scrollTop = 260 }); await p.waitForTimeout(200)
  posts.length = 0
  const id = await p.evaluate(() => document.querySelector('.lightTile:not(.media):not(.cover):not(.climate):not(.kitchen)[data-gone=false] .tileOpen').dataset.action)
  await p.evaluate(a => document.querySelector(`[data-action="${a}"]`).click(), id); await p.waitForTimeout(500)
  const dlg = await p.evaluate(() => { const c = document.querySelector('.tabCol .controls'), r = c.getBoundingClientRect(); return { centered: Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 2 && r.top > 0 && r.bottom < innerHeight, h: r.height / innerHeight, w: r.width, inert: document.querySelector('.tabScreen').inert, focusIn: c.contains(document.activeElement) } })
  ok(`detail gecentreerd, ≤ 88 % hoog, ~420 breed (${Math.round(dlg.w)})`, dlg.centered && dlg.h <= .885 && dlg.w >= 380 && dlg.w <= 480)
  ok('achtergrond inert, focus in het venster', dlg.inert && dlg.focusIn)
  await p.setViewportSize({ width: 768, height: 1024 }); await p.waitForTimeout(400)
  ok('draaien: hetzelfde apparaat blijft open', await p.evaluate(a => ui.modal?.type === 'lamp' && 'lamp:' + ui.modal.id === a && !!document.querySelector('.tabCol .controls'), id))
  await p.setViewportSize({ width: 1024, height: 768 }); await p.waitForTimeout(400)
  await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  ok('Escape sluit', await p.evaluate(() => !ui.modal))
  ok('focus terug op de bronkaart', await p.evaluate(a => document.activeElement?.dataset.action === a, id))
  ok('scrollpositie behouden', await p.evaluate(() => document.querySelector('.tScroll').scrollTop === 260))
  ok('openen, draaien en sluiten bedienen niets (' + posts.join() + ')', posts.length === 0)
  // Tik op de waas sluit ook, zonder opdracht.
  await p.evaluate(a => document.querySelector(`[data-action="${a}"]`).click(), id); await p.waitForTimeout(300)
  await p.mouse.click(40, 40); await p.waitForTimeout(300)
  ok('tik naast het venster sluit zonder opdracht', await p.evaluate(() => !ui.modal) && posts.length === 0)
  // Schuif in het venster: past aan, sluit niet.
  await p.evaluate(a => document.querySelector(`[data-action="${a}"]`).click(), id); await p.waitForTimeout(400)
  const pl = await p.evaluate(() => { const r = document.querySelector('.plunger').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height * .8, r.y + r.height * .3] })
  await p.mouse.move(pl[0], pl[1]); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(pl[0], pl[1] + (pl[2] - pl[1]) * i / 8); await p.waitForTimeout(16) } await p.mouse.up(); await p.waitForTimeout(800)
  ok('schuif slepen: venster blijft open', await p.evaluate(() => ui.modal?.type === 'lamp'))
  ok('schuif slepen: precies één opdracht (' + posts.join() + ')', posts.length === 1)
  await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  // Rustmodus van Thuis staat op Apparaten uit.
  ok('geen rustmodus op Apparaten', await p.evaluate(() => !tabIdle.ctl && !tabIdle.asleep))
  // Wijzig: tik op een tegel opent dezelfde naam/icoonkeuze; keukenformaat in hetzelfde venster.
  await p.evaluate(() => handle('lightedit')); await p.waitForTimeout(200)
  await p.evaluate(() => document.querySelector('.lightTile.kitchen [data-action^="lampicon:"]').click()); await p.waitForTimeout(300)
  ok('Wijzig: keukentegel opent naam en kaartgrootte', await p.evaluate(() => ui.modal?.type === 'lampicon' && !!document.querySelector('[data-action^="ksize:"]')))
  await p.keyboard.press('Escape'); await p.evaluate(() => handle('lightedit')); await p.waitForTimeout(200)
  ok('Apparaten: geen paginafouten ' + JSON.stringify(errs), errs.length === 0)
  await p.close()
 }
 const ctx = await b.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true, locale: 'nl-NL' })
 const p = await ctx.newPage(); p.setDefaultTimeout(5000)
 const errs = []; p.on('pageerror', e => errs.push(e.message))
 const posts = []; p.on('request', r => { if (r.method() !== 'GET' && !/\/api\/(settings|read|events)/.test(r.url())) posts.push(r.method() + ' ' + r.url().replace(/.*\/api/, '') + ' ' + (r.postData() || '')) })
 await p.clock.install()
 await p.goto(URL); await p.clock.runFor(2500)
 const rest = () => p.evaluate(() => !!document.querySelector('.phone.tab.rest') && tabIdle.asleep)
 ok('tablet home zichtbaar', await p.evaluate(() => !!document.querySelector('.phone.tab')))
 await p.evaluate(() => tabIdle.arm()); await p.clock.runFor(59000); ok('na 59 s nog geen rust', !(await rest()))
 await p.clock.runFor(2000); ok('na 61 s rust', await rest())
 ok('favorieten en menu inert', await p.evaluate(() => document.querySelector('.tabHome').inert))
 ok('ontwaaklaag heeft focus', await p.evaluate(() => document.activeElement?.dataset?.wake !== undefined))
 // Sensorupdate/klok mag de termijn niet resetten: render tijdens wakker zijn.
 await p.evaluate(() => tabIdle.wake()); await p.clock.runFor(30000); await p.evaluate(() => { main.querySelector('[data-action="nav:home"]').focus(); render.html = ''; render() }); await p.clock.runFor(31000)
 ok('render/klok reset de termijn niet', await rest())
 // Tik in rust op de plek van de lampknop: nul servicecalls, wel wakker.
 await p.evaluate(() => tabIdle.wake()); await p.evaluate(() => tabIdle.sleep()); await p.clock.runFor(800)
 posts.length = 0
 const btn = await p.evaluate(() => { const r = document.querySelector('[data-action^="fav:lights"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
 await p.touchscreen.tap(btn.x, btn.y); await p.clock.runFor(500)
 ok('eerste tik: geen servicecalls (' + posts.length + ')', posts.length === 0)
 ok('eerste tik: wakker', !(await rest()))
 await p.clock.runFor(900)
 const btn2 = await p.evaluate(() => { const r = document.querySelector('[data-action^="fav:lights"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
 await p.touchscreen.tap(btn2.x, btn2.y); await p.clock.runFor(1500)
 ok('tweede tik: precies één actie (' + posts.length + ': ' + posts.join(' | ') + ')', posts.length === 1)
 // Toetsenbord in rust: andere toetsen geblokkeerd, Enter wekt.
 await p.evaluate(() => tabIdle.sleep()); await p.clock.runFor(800)
 await p.keyboard.press('ArrowRight'); await p.keyboard.press('Escape'); ok('pijl/escape: blijft in rust', await rest())
 await p.keyboard.press('Enter'); await p.clock.runFor(300); ok('Enter op ontwaaklaag: wakker', !(await rest()))
 // Dialoog open: geen rust; na sluiten opnieuw de volle termijn.
 await p.evaluate(() => handle('modal:favs')); await p.clock.runFor(120000); ok('met dialoog geen rust', !(await rest()))
 await p.evaluate(() => handle('close')); await p.mouse.move(5, 5); await p.clock.runFor(59000); ok('na sluiten 59 s: nog wakker', !(await rest()))
 await p.clock.runFor(2000); ok('na sluiten 61 s: rust', await rest())
 await p.evaluate(() => tabIdle.wake())
 // Termijnen: 30, 300, nooit.
 for (const [d, before, after] of [[30, 29000, 2000], [300, 299000, 2000]]) {
  await p.evaluate(d => { setTabPrefs({ delay: d }); tabIdle.arm() }, d)
  await p.clock.runFor(before); const a = await rest(); await p.clock.runFor(after); const c = await rest()
  ok(`termijn ${d}s: ${a ? 'te vroeg' : 'niet te vroeg'}, ${c ? 'op tijd' : 'te laat'}`, !a && c)
  await p.evaluate(() => tabIdle.wake())
 }
 await p.evaluate(() => { setTabPrefs({ delay: 0 }); tabIdle.arm() }); await p.clock.runFor(3600000); ok('nooit: geen rust na een uur', !(await rest()))
 await p.evaluate(() => { setTabPrefs({ delay: 60 }); tabIdle.arm() })
 // Aanraken/vasthouden: geen rust.
 await p.mouse.move(300, 300); await p.mouse.down(); await p.clock.runFor(120000); ok('ingedrukt houden: geen rust', !(await rest())); await p.mouse.up()
 // Routewissel: buiten Thuis geen rust, terug op Thuis opnieuw de termijn.
 await p.evaluate(() => go('more')); await p.clock.runFor(120000); ok('op Meer: geen rust', !(await rest()) && await p.evaluate(() => !tabIdle.ctl))
 await p.evaluate(() => go('home')); await p.clock.runFor(61000); ok('terug op Thuis: rust na termijn', await rest())
 await p.evaluate(() => tabIdle.wake())
 // Avond dimmen: alleen in rust, alleen 21–07 en alleen als het aan staat.
 await p.evaluate(() => { setTabPrefs({ dim: true }); skew = Date.now() - new Date(2026, 11, 27, 22, 30).getTime() })
 await p.evaluate(() => tabIdle.sleep()); await p.clock.runFor(1500); ok('22.30 dimmen aan: gedimd', await p.evaluate(() => document.querySelector('.phone.tab').classList.contains('tDim')))
 await p.evaluate(() => { skew = Date.now() - new Date(2026, 11, 28, 7, 0).getTime() }); await p.clock.runFor(1500); ok('07.00: niet gedimd', await p.evaluate(() => !document.querySelector('.phone.tab').classList.contains('tDim')))
 await p.evaluate(() => { skew = Date.now() - new Date(2026, 11, 27, 20, 59).getTime() }); await p.clock.runFor(1500); ok('20.59: niet gedimd', await p.evaluate(() => !document.querySelector('.phone.tab').classList.contains('tDim')))
 await p.evaluate(() => { skew = Date.now() - new Date(2026, 11, 27, 21, 0).getTime() }); await p.clock.runFor(1500); ok('21.00: gedimd', await p.evaluate(() => document.querySelector('.phone.tab').classList.contains('tDim')))
 await p.evaluate(() => { setTabPrefs({ dim: false }) }); await p.clock.runFor(1500); ok('dimmen uit: niet gedimd', await p.evaluate(() => !document.querySelector('.phone.tab').classList.contains('tDim')))
 await p.evaluate(() => tabIdle.wake()); ok('wakker: niet gedimd', await p.evaluate(() => !document.querySelector('.phone.tab').classList.contains('tDim')))
 // Herhaald activeren.
 await p.evaluate(() => { tabIdle.sleep(); tabIdle.sleep(); tabIdle.now() }); await p.clock.runFor(300); ok('herhaald activeren: één rustlaag', await p.evaluate(() => document.querySelectorAll('[data-wake]:not([hidden])').length === 1))
 await p.evaluate(() => tabIdle.wake())
 // Mobiel kiezen: geen rust, mobiele Thuis.
 await p.evaluate(() => { setTabPrefs({ layout: 'mobile' }); render() }); await p.clock.runFor(120000); ok('mobiel gekozen: mobiele Thuis, geen rust', await p.evaluate(() => !document.querySelector('.phone.tab') && !tabIdle.asleep && !tabIdle.ctl))
 await p.evaluate(() => { setTabPrefs({ layout: 'auto' }); render() })
 // Draaien: blijft tablet, het landschap past zich aan, ook in rust.
 await p.setViewportSize({ width: 768, height: 1024 }); await p.clock.runFor(800)
 ok('gedraaid naar staand: tablet', await p.evaluate(() => !!document.querySelector('.phone.tab')))
 await p.evaluate(() => tabIdle.sleep()); await p.clock.runFor(800)
 await p.clock.resume(); await p.setViewportSize({ width: 1024, height: 768 }); await p.waitForTimeout(800)
 ok('gedraaid in rust: nog in rust', await rest())
 ok('canvas volgt de nieuwe maat', await p.evaluate(() => { const c = document.querySelector('.wxCanvas'); return Math.abs(c.width / Math.min(2, devicePixelRatio || 1) - c.clientWidth) < 2 }))
 await p.evaluate(() => tabIdle.wake())
 ok('geen paginafouten ' + JSON.stringify(errs), errs.length === 0)

 // Taal: volgt het apparaat. Nederlands blijft Nederlands; een Engels apparaat krijgt Engels, namen uit Home Assistant blijven gelijk.
 for (const [loc, want] of [['nl-NL', { nav: 'Apparaten', lang: 'nl' }], ['en-GB', { nav: 'Devices', lang: 'en' }]]) {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: loc }); const e = []
  p.on('pageerror', x => e.push(x.message))
  await p.goto(URL); await p.waitForSelector('nav', { state: 'attached' }); await p.waitForTimeout(600)
  const r = await p.evaluate(() => ({ lang: document.documentElement.lang, nav: [...document.querySelectorAll('nav button')].map(b => b.textContent.trim()) }))
  ok(loc + ': taal ' + r.lang, r.lang === want.lang)
  ok(loc + ': menu ' + r.nav.join(','), r.nav.includes(want.nav))
  if (loc === 'en-GB') {
   await p.evaluate(() => go('lights')); await p.waitForTimeout(500)
   const t = await p.evaluate(() => ({ sum: document.querySelector('.lightsPage header p, .lightsPage .sub, .lightsPage small')?.textContent || '', body: document.body.innerText }))
   ok('en-GB: Apparaten in het Engels', /lights on|All off/.test(t.body) && !/lampen aan|spelers aan/.test(t.body))
   ok('en-GB: kamernaam uit Home Assistant blijft', /Keuken/.test(t.body))
   await p.evaluate(() => go('more')); await p.waitForTimeout(400)
   ok('en-GB: Meer heeft geen taalinstelling', !/Language|Taal/.test(await p.evaluate(() => document.body.innerText)))
  }
  ok(loc + ': geen paginafouten ' + JSON.stringify(e), e.length === 0)
  await p.close()
 }
 await b.close()
 } finally { sim.kill() }
})().catch(e => { console.error(e); process.exit(1) })
