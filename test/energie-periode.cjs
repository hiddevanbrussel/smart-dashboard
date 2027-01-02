// Periodes van Energie: kalendergrenzen in de tijdzone van de woning, zomer-/wintertijd, jaarwissel en de tekst op de
// periodeknop. Uitvoeren: node test/energie-periode.cjs (zet zelf TZ=Europe/Amsterdam).
if (process.env.TZ !== 'Europe/Amsterdam') { const r = require('node:child_process').spawnSync(process.execPath, [__filename], { env: { ...process.env, TZ: 'Europe/Amsterdam' }, stdio: 'inherit' }); process.exit(r.status) }
const assert = require('node:assert/strict')
const { range, pill } = require('../lib/energy.cjs')
let pass = 0, fail = 0
const check = (n, f) => { try { f(); pass++; console.log('  ✓ ' + n) } catch (e) { fail++; console.log('  ✗ ' + n + '\n    ' + e.message) } }
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
const hours = ([s, e]) => (e - s) / 36e5
check('jaarwissel: 23:30 UTC op 31 dec is al 1 jan in Amsterdam', () => { const r = range('day', 0, new Date('2026-12-31T23:30:00Z')); assert.equal(ymd(r[0]), '2027-01-01'); assert.equal(r[0].getHours(), 0) })
check('vorig jaar vanaf nieuwjaarsnacht', () => assert.equal(ymd(range('year', -1, new Date('2026-12-31T23:30:00Z'))[0]), '2026-01-01'))
check('week: zeven dagen t/m vandaag', () => { const r = range('week', 0, new Date('2026-03-30T12:00:00Z')); assert.equal(ymd(r[0]), '2026-03-24'); assert.equal(ymd(r[1]), '2026-03-31') })
check('week terug: zeven dagen eerder', () => { const r = range('week', -1, new Date('2026-03-30T12:00:00Z')); assert.equal(ymd(r[0]), '2026-03-17'); assert.equal(ymd(r[1]), '2026-03-24') })
check('schrikkelmaand', () => { const r = range('month', -1, new Date('2024-03-31T12:00:00Z')); assert.equal(ymd(r[0]), '2024-02-01'); assert.equal(ymd(r[1]), '2024-03-01') })
check('zomertijd: dag van 23 uur', () => assert.equal(hours(range('day', 0, new Date('2026-03-29T12:00:00Z'))), 23))
check('wintertijd: dag van 25 uur', () => assert.equal(hours(range('day', 0, new Date('2026-10-25T12:00:00Z'))), 25))
check('week over wintertijd: 7 × 24 + 1 uur, lokale middernacht', () => { const r = range('week', 0, new Date('2026-10-27T12:00:00Z')); assert.equal(hours(r), 169); assert.equal(r[0].getHours(), 0); assert.equal(r[1].getHours(), 0) })
const now = new Date('2027-01-02T10:00:00Z'), P = (p, o) => pill(p, o, ...range(p, o, now), now)
check('knoptekst: niets bij het heden, Gisteren, datum, jaartal bij andere jaargang', () => {
  assert.equal(P('day', 0), null); assert.equal(P('day', -1), 'Gisteren')
  assert.equal(P('day', -3), 'wo 30 december 2026')
  assert.equal(P('week', -1), '7 dagen t/m 26 dec 2026')
  assert.equal(P('month', -1), 'december 2026'); assert.equal(P('year', -1), '2026')
})
check('knoptekst live: datum en uurvenster', () => { const s = new Date('2027-01-02T08:05:00Z'), e = new Date('2027-01-02T09:05:00Z'); assert.equal(pill('live', -1, s, e, now), '2 jan · 09:05 – 10:05') })
console.log(`\n${pass} geslaagd, ${fail} mislukt`)
process.exit(fail ? 1 : 0)
