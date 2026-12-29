'use strict'
// Sage Home – Afval (Afvalwijzer). Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Afval (Afvalwijzer) ----------
// Vandaag tot middernacht, morgen vanaf het ingestelde uur (standaard 15.00, lokale tijd van de woning).
function wastePlan() {
  const w = S.ha.waste
  if (!w || typeof collectionPlan !== 'function') return []
  return collectionPlan(w.records, new Date(now()), w.zone || 'Europe/Amsterdam', S.settings.wasteHour ?? 15)
}
// Gegroepeerd per dag: [{ when: 'Vandaag', types: ['pmd', 'papier'] }, …]
function wasteGroups(plan) {
  const g = []
  for (const it of plan) { let d = g.find(x => x.when === it.when); if (!d) g.push(d = { when: it.when, date: it.date, types: [] }); d.types.push(it.type) }
  return g
}
const wasteNames = types => types.map(t => WASTE[t].name).join(' + ')
const wasteText = groups => groups.map(d => d.when + ' · ' + wasteNames(d.types)).join(' · ')
function wasteSheet() {
  const plan = wastePlan(), groups = wasteGroups(plan)
  const fmt = new Intl.DateTimeFormat(LOC, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  const day = d => fmt.format(new Date(d + 'T00:00:00Z'))
  let h = `<header><h3>Afval ophalen</h3>${button('close', 'Sluiten', icon('close'))}</header>`
  for (const g of groups) {
    const one = g.types.length === 1
    const advice = (one ? 'Zet de container met het ' + WASTE[g.types[0]].colour + ' deksel' : 'Zet ' + (g.types.length === 2 ? 'beide containers' : 'de containers')) + (g.when === 'Vandaag' ? ' aan de weg als de wagen nog niet is geweest.' : ' vanavond aan de weg.')
    h += `<section class="wasteDay"><h4>${g.when} · ${safe(day(g.date))}</h4><ul>${g.types.map(t => `<li><i style="--dot:${WASTE[t].lid}"></i>${safe(WASTE[t].name)}</li>`).join('')}</ul><p>${advice}</p></section>`
  }
  // Volgende ophaaldag per soort, zoals Afvalwijzer die meldt.
  const next = new Map()
  for (const r of S.ha.waste?.records || []) if (!next.has(r.type)) next.set(r.type, r.date)
  if (next.size) h += `<section class="wasteDay"><h4>Volgende ophaaldagen</h4><ul>${[...next].map(([t, d]) => `<li><i style="--dot:${WASTE[t].lid}"></i>${safe(WASTE[t].name)}<span>${safe(day(d))}</span></li>`).join('')}</ul></section>`
  else h += '<p class="notice">Geen ophaalgegevens van Afvalwijzer gevonden in Home Assistant.</p>'
  return h
}

function home() {
  if (isTablet()) return tabletHome()
  const { darkSky, bar, pill, scene, groups, loc, vals } = homeParts()
  // Kop met weeranimatie (canvas, 440×404). De echte tekst en knoppen liggen erboven; tikken op lege ruimte gaat naar de scène.
  // Melding (ontwerp 'Afvalwijzer'): de dag één keer per ophaaldatum, per afvalsoort een eigen stip en naam.
  const kinds = groups.reduce((n, g) => n + g.types.length, 0)
  const note = groups.length ? button('modal:waste', 'Afval: ' + groups.map(d => d.when + ' ' + d.types.map(x => WASTE[x].name).join(' en ')).join('; ') + '. Ophaalinformatie openen',
    groups.map(g => `<span class="grp"><span class="when">${safe(g.when)}</span>` + g.types.map(x => `<span class="kind" style="--dot:${WASTE[x].lid}">${safe(WASTE[x].name)}</span>`).join('') + '</span>').join(''), 'wasteNote' + (kinds > 1 ? ' multi' : '')) : ''
  const binHit = groups.length ? button('modal:waste', 'Ophaaldag bekijken, ' + groups.map(d => d.when + ' ' + wasteNames(d.types)).join('; '), '', 'binHit') : ''
  return `<div class="phone front hasnav" style="--homeSky:${ui.wxTop || bar}"><div><div class="scroll pagescroll"><div class="land ${darkSky ? 'nightsky' : ''}${proOn() ? ' pro' : ''}" style="--sky:${ui.wxTop || bar}" data-wxland>
 ${proOn() ? '<div class="pro-house proBox" data-prohouse><canvas class="proCanvas" aria-label="Woning met vijf ruimtes" role="img"></canvas></div>' : '<canvas class="wxCanvas" aria-hidden="true"></canvas>'}${yearLayer()}<div class="noteBox" aria-hidden="true"></div>${S.ha.teams?.length ? '<div class="clubBox" aria-hidden="true"></div>' : ''}${hasRobot() ? '<div class="vacBox" aria-hidden="true"></div>' : ''}
 <header class="homeHead">${pill}${note}</header>${binHit}
 <h1>Mijn woning</h1><p><span class="clock">${safe(loc)}${scene.unknown && !yearLabel() ? ' · weer onbekend' : ''}</span>${yearChip()}</p></div>
 <div class="dock">${banner()}${values(vals)}
 ${favorites()}</div></div>
 ${nav('home')}</div>${overlay()}</div>`
}
