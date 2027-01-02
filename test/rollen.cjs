// Rollen: gebruiker (APP_PASSWORD) en beheerder (ADMIN_PASSWORD). Simulator en nep-broker, geen echt netwerk.
// Uitvoeren: node test/rollen.cjs
const path = require('node:path'), fs = require('node:fs'), { spawn } = require('node:child_process')
const assert = require('node:assert/strict')
const ROOT = path.join(__dirname, '..'), PORT = 8089, MQ = 18887, URL = 'http://127.0.0.1:' + PORT
const DATA = path.join(ROOT, 'data-rollen')
let pass = 0, fail = 0
async function check(name, fn) { try { await fn(); pass++; console.log('  ✓ ' + name) } catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + (e.message || e).split('\n').slice(0, 4).join('\n    ')) } }
const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(fn, ms = 15000, what = 'voorwaarde') { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw Error('Time-out: ' + what); await wait(150) } }

;(async () => {
  fs.rmSync(DATA, { recursive: true, force: true })
  // Een oude aanmelding zonder rol (van vóór de rollen) moet als gebruiker tellen.
  const crypto = require('node:crypto'), old = 'a'.repeat(64)
  fs.mkdirSync(DATA, { recursive: true })
  fs.writeFileSync(path.join(DATA, 'sage-home.json'), JSON.stringify({ logins: [{ hash: crypto.createHash('sha256').update(old).digest('hex'), at: Date.now() }] }))
  const sim = spawn(process.execPath, ['dev/sim.cjs'], { cwd: ROOT, env: { ...process.env, SIM_ZIGBEE: '1', SIM_MQTT_PORT: String(MQ), APP_PASSWORD: 'huis', ADMIN_PASSWORD: 'beheer', PORT: String(PORT), BIND: '127.0.0.1', TZ: 'Europe/Amsterdam', DATA_DIR: DATA }, stdio: 'ignore' })
  const stopSim = () => new Promise(r => { sim.once('exit', r); sim.kill() })
  try {
    await until(async () => { try { return (await fetch(URL + '/')).ok } catch { return false } }, 15000, 'server')
    const login = async pw => { const r = await fetch(URL + '/api/login', { method: 'POST', headers: { 'X-Sage': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) }); return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] } }
    const api = async (who, method, p, body) => { const r = await fetch(URL + p, { method, headers: { 'X-Sage': '1', 'Content-Type': 'application/json', ...(who ? { Cookie: who } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => ({})) } }

    console.log('Aanmelden')
    const U = (await login('huis')).cookie, A = (await login('beheer')).cookie
    await check('verkeerd wachtwoord geweigerd', async () => assert.equal((await login('fout')).status, 401))
    await check('rol in de momentopname', async () => {
      assert.equal((await api(U, 'GET', '/api/state')).data.role, 'user')
      assert.equal((await api(A, 'GET', '/api/state')).data.role, 'admin')
    })
    await check('oude aanmelding zonder rol is gebruiker', async () => assert.equal((await api('sage=' + old, 'GET', '/api/state')).data.role, 'user'))
    await check('zonder aanmelding 401', async () => assert.equal((await api('', 'GET', '/api/state')).status, 401))

    console.log('Beheer alleen voor beheerders')
    const admin = [['PUT', '/api/settings', { navLabels: false }], ['GET', '/api/ha/entities'], ['GET', '/api/printers'], ['PUT', '/api/printers', { printers: [] }], ['POST', '/api/printer/command', { printer: 'x', action: 'stop' }], ['GET', '/api/house/settings'], ['POST', '/api/house/configure', { mapping: {} }], ['POST', '/api/house/style', { style: 'pro' }], ['GET', '/api/zigbee/pending'], ['POST', '/api/zigbee/sessions', {}], ['POST', '/api/zigbee/reconnect', {}], ['PUT', '/api/zigbee/devices/aaaaaaaaaaaa', {}]]
    for (const [m, p, b] of admin) await check('gebruiker: ' + m + ' ' + p + ' → 403', async () => { const r = await api(U, m, p, b); assert.equal(r.status, 403); assert.match(r.data.error, /beheerder|administrator/) })
    await check('beheerder mag instellingen wijzigen', async () => assert.equal((await api(A, 'PUT', '/api/settings', { navLabels: true })).status, 200))
    await check('beheerder mag Zigbee bekijken', async () => assert.equal((await api(A, 'GET', '/api/zigbee/pending')).status, 200))
    await check('CSRF blijft gelden voor beheerders', async () => { const r = await fetch(URL + '/api/settings', { method: 'PUT', headers: { Cookie: A, 'Content-Type': 'application/json' }, body: '{}' }); assert.equal(r.status, 403) })

    console.log('Gewoon gebruik blijft werken')
    await check('gebruiker: eigen menu opslaan', async () => assert.equal((await api(U, 'PUT', '/api/nav', { items: ['devices', 'music'] })).status, 200))
    await check('gebruiker: eigen apparaat-filters', async () => assert.equal((await api(U, 'GET', '/api/devfilters')).status, 200))
    await check('gebruiker: lamp bedienen niet geblokkeerd', async () => { const r = await api(U, 'POST', '/api/lights', { action: 'bogus' }); assert.equal(r.status, 400) })
    await check('gebruiker ziet geen Zigbee-netwerkstatus', async () => { const z = (await api(U, 'GET', '/api/state')).data.zigbee; assert.equal(z.enabled, true); assert.ok(Array.isArray(z.devices)); assert.equal(z.bridge, undefined); assert.equal(z.pending, undefined) })
    await check('beheerder ziet wel de netwerkstatus', async () => assert.ok('bridge' in (await api(A, 'GET', '/api/state')).data.zigbee))

    console.log('App')
    const { chromium } = require('/opt/npm-tools/node_modules/playwright')
    const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
    const errors = []
    const open = async cookie => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
      const [name, value] = cookie.split('=')
      await ctx.addCookies([{ name, value, url: URL }])
      const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message))
      await page.goto(URL + '/'); await page.waitForSelector('nav', { timeout: 15000 })
      return page
    }
    const visible = (page, sel) => page.locator(sel).first().isVisible().catch(() => false)
    const pu = await open(U), pa = await open(A)
    for (const p of [pu, pa]) { await p.evaluate(() => handle('go:lights')); await wait(400) }
    await check('gebruiker: geen + en geen Wijzig bij Apparaten', async () => { assert.equal(await visible(pu, '[data-action="zbadd"]'), false); assert.equal(await visible(pu, '[data-action="lightedit"]'), false) })
    await check('beheerder: + en Wijzig zichtbaar', async () => { assert.equal(await visible(pa, '[data-action="zbadd"]'), true); assert.equal(await visible(pa, '[data-action="lightedit"]'), true) })
    for (const p of [pu, pa]) { await p.evaluate(() => handle('go:more')); await wait(400) }
    await check('gebruiker: Meer zonder beheerpagina\'s, wel Verbindingen en rol', async () => {
      for (const g of ['rooms', 'sensors', 'energyset', 'printers', 'lampset', 'agendaset', 'musicset']) assert.equal(await visible(pu, `[data-action="go:${g}"]`), false, g)
      assert.equal(await visible(pu, '[data-action="go:connections"]'), true)
      assert.match(await pu.locator('.roleLine').textContent(), /gebruiker|as user/)
    })
    await check('beheerder: beheerpagina\'s zichtbaar', async () => { assert.equal(await visible(pa, '[data-action="go:sensors"]'), true); assert.match(await pa.locator('.roleLine').textContent(), /beheerder|administrator/) })
    await check('gebruiker: beheerpagina via handle geweigerd', async () => { await pu.evaluate(() => handle('go:sensors')); await wait(300); assert.equal(await visible(pu, '[data-field^="sensor:"]'), false) })
    await check('gebruiker: menu aanpassen zonder namen-schakelaar', async () => { await pu.evaluate(() => handle('go:navedit')); await wait(300); assert.equal(await visible(pu, '[data-action="navlabels"]'), false); assert.equal(await visible(pu, '[data-action="navsave"]'), true) })
    await pu.screenshot({ path: path.join(__dirname, 'out', 'rollen-gebruiker-menu.png') })
    await check('geen paginafouten', async () => assert.deepEqual(errors, []))
    await browser.close()
  } finally { await stopSim(); fs.rmSync(DATA, { recursive: true, force: true }) }
  console.log(`\n${pass} geslaagd, ${fail} mislukt`)
  process.exit(fail ? 1 : 0)
})()
