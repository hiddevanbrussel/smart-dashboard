'use strict'
// Sage Home – Lagen op de woning: jaarwisseling, muzieknoten, wedstrijd, Dreame. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Jaarwisseling (alleen mobiele Thuis) ----------
// Vuurwerk boven de woning op oudejaarsavond en nieuwjaarsnacht, met een klein label onder de tijd. Tijden volgen de klok
// van de woning (tijdzone uit Home Assistant). Eén canvas voor de sessie, dat bij elke weergave wordt teruggezet (zoals het weer);
// buiten Thuis of op een tablet wordt het opgeruimd. Het label staat los in de opmaak (geen nieuwe weergave per seconde).
const ny = { fx: null, canvas: null, text: '', off: false }
function homeClock() {
  const p = {}
  for (const x of new Intl.DateTimeFormat('en-US', { timeZone: agZone(), year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(now()))) p[x.type] = +x.value
  return new Date(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second)
}
const yearOn = () => !ny.off && typeof newYearPhase === 'function' && newYearPhase(homeClock()).stage !== 'off'
const yearLayer = () => yearOn() ? '<canvas class="nyCanvas" aria-hidden="true"></canvas>' : ''
const yearLabel = () => ny.off || typeof newYearPhase !== 'function' ? '' : newYearPhase(homeClock()).label
function yearChip() {
  if (ny.off || typeof newYearPhase !== 'function') return ''
  const label = yearLabel()
  return `<span class="nyChip"${label ? '' : ' hidden'}></span>`
}
// Het label: mountYear schrijft via dit object naar het label dat nu in de pagina staat.
const nyLabel = {
  set textContent(v) { ny.text = v; const el = main.querySelector('.nyChip'); if (el && el.textContent !== v) el.textContent = v },
  set hidden(v) { const el = main.querySelector('.nyChip'); if (el && el.hidden !== v) el.hidden = v }
}
function syncYear() {
  const slot = main.querySelector('canvas.nyCanvas')
  if (!slot) { if (ny.fx) { ny.fx.destroy(); ny.fx = null; ny.canvas = null } return }
  if (typeof mountYear !== 'function') return
  if (ny.canvas && slot !== ny.canvas) slot.replaceWith(ny.canvas)
  else if (!ny.canvas) { ny.canvas = slot; ny.fx = mountYear(slot, nyLabel, homeClock) }
  const chip = main.querySelector('.nyChip')
  if (chip && ny.text && chip.textContent !== ny.text) chip.textContent = ny.text
}


// ---------- Muzieknoten bij de woning (alleen mobiele Thuis) ----------
// Kleine noten bij het raam zolang de muziekspeler van Thuis (of de groep waar hij in zit) echt muziek afspeelt.
// Pauze, stop, onbekend, onbereikbaar, tv of video: geen noten. Eén laag per sessie, teruggezet bij elke weergave.
const mn = { box: null, notes: null }
function musicNotesOn() {
  const p = musicSource(musicPlayer())
  if (!p || p.state !== 'playing' || p.kind === 'tv' || lampGone(p)) return false
  return /^(music|track|playlist|album|artist|radio|podcast|audiobook)$/i.test(p.contentType || '')
}
function syncMusicNotes() {
  const slot = main.querySelector('.noteBox')
  if (!slot) { if (mn.notes) { mn.notes.destroy(); mn.notes = null; mn.box = null } return }
  if (typeof mountMusicNotes !== 'function') return
  if (mn.box && slot !== mn.box) slot.replaceWith(mn.box)
  else if (!mn.box) { mn.box = slot; mn.notes = mountMusicNotes(slot) }
  mn.notes.setPlaying(musicNotesOn())
}


// ---------- Wedstrijd (TeamTracker, alleen mobiele Thuis) ----------
// Eén kaart in Favorieten met de meest relevante wedstrijd van de gevolgde clubs: live eerst, dan de eerstvolgende aftrap
// binnen drie uur, dan de laatste uitslag (tot 14 uur na de aftrap), dan een aftrap binnen 24 uur. Zonder zo'n wedstrijd geen kaart.
// Een nieuw doelpunt van de gevolgde club geeft 3,8 s vuurwerk in de clubkleuren boven het huis (club.js); verder geen effecten.
const TEAM_PRE = 24 * 3600e3, TEAM_FINAL = 14 * 3600e3
const teamsFollowed = () => (S?.ha?.teams || []).filter(t => !(S.settings.teamsHidden || []).includes(t.id))
function teamMatch() {
  const T = now(), list = teamsFollowed()
  const live = list.filter(t => t.phase === 'live')
  if (live.length) return live[0]
  const pre = list.filter(t => t.phase === 'pre' && t.date && t.date - T < TEAM_PRE && t.date - T > -3 * 3600e3).sort((a, b) => a.date - b.date)
  if (pre[0] && pre[0].date - T < 3 * 3600e3) return pre[0] // aftrap binnen drie uur gaat voor een uitslag
  const fin = list.filter(t => t.phase === 'final' && t.date && T - t.date < TEAM_FINAL).sort((a, b) => b.date - a.date)
  return fin[0] || pre[0] || null
}
function teamStatus(m) {
  if (m.phase === 'live') return /^(HT|Halftime|Rust)$/i.test(m.clock || '') ? 'Rust' : (m.clock || 'Live')
  if (m.phase === 'final') return 'Einde'
  if (!m.date) return 'Aftrap onbekend'
  const d = new Date(m.date), day = new Intl.DateTimeFormat(LOC, { timeZone: agZone(), year: 'numeric', month: 'numeric', day: 'numeric' })
  const key = x => day.format(x), t = new Intl.DateTimeFormat(LOC, { timeZone: agZone(), hour: '2-digit', minute: '2-digit' }).format(d)
  const today = new Date(now()), tomorrow = new Date(now() + 864e5)
  return 'Aftrap ' + (key(d) === key(today) ? t : key(d) === key(tomorrow) ? 'morgen ' + t : new Intl.DateTimeFormat(LOC, { timeZone: agZone(), weekday: 'short' }).format(d) + ' ' + t)
}
// Thuisploeg links, zoals op het scorebord; de gevolgde club krijgt een markering.
function teamSides(m) {
  const us = { ...m.team, score: m.us, ours: true }, them = { ...m.opp, score: m.them, ours: false }
  return m.away ? [them, us] : [us, them]
}
const teamDot = t => `<i class="tDot" style="--c:${t.colors[0] || '#8c8c8c'};--c2:${t.colors[1] || t.colors[0] || '#bdbdbd'}" aria-hidden="true"></i>`
function teamSay(m) {
  const [l, r] = teamSides(m), st = teamStatus(m)
  return m.phase === 'pre' ? `${l.name} tegen ${r.name}, ${st}` : `${l.name} ${l.score ?? 0}, ${r.name} ${r.score ?? 0}, ${st}`
}
function matchCard() {
  const m = teamMatch()
  if (!m) return ''
  const [l, r] = teamSides(m), st = teamStatus(m)
  const side = t => `<span class="tSide${t.ours ? ' ours' : ''}">${teamDot(t)}<b>${safe(t.abbr)}</b></span>`
  const mid = m.phase === 'pre' ? `<span class="tVs">–</span>` : `<span class="tScore">${l.score ?? 0}<i>–</i>${r.score ?? 0}</span>`
  return `<article class="fcard match ${m.phase}" data-fav="match">${button('modal:match', 'Wedstrijd: ' + teamSay(m) + '. Details openen',
    `<small class="tLeague">${m.phase === 'live' ? '<span class="tLive">Live</span>' : ''}${safe(m.league || 'Wedstrijd')}</small><span class="tRow">${side(l)}${mid}${side(r)}</span><small class="tState">${safe(st)}</small>`, 'fopen')}</article>`
}
function matchSheet() {
  const m = teamMatch() || (S.ha.teams || []).find(t => t.id === ui.modal.id)
  if (!m) return `<header><h3>Wedstrijd</h3>${button('close', 'Sluiten', icon('close'))}</header><p class="notice">Er is nu geen wedstrijd.</p>`
  const [l, r] = teamSides(m), st = teamStatus(m)
  const side = t => `<div class="tBig${t.ours ? ' ours' : ''}">${teamDot(t)}<b>${safe(t.name)}</b><small>${safe(t.abbr)}</small></div>`
  const when = m.date ? new Intl.DateTimeFormat(LOC, { timeZone: agZone(), weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(m.date)) : null
  const row = (k, v) => v ? `<div class="row"><b class="left">${k}</b><span>${safe(v)}</span></div>` : ''
  return `<header><h3>${safe(m.league || 'Wedstrijd')}</h3>${button('close', 'Sluiten', icon('close'))}</header>
<div class="tBoard ${m.phase}" role="group" aria-label="${safe(teamSay(m))}">${side(l)}<div class="tMid">${m.phase === 'pre' ? '<span class="tVs">–</span>' : `<span class="tScore">${l.score ?? 0}<i>–</i>${r.score ?? 0}</span>`}<small>${m.phase === 'live' ? '<span class="tLive">Live</span> ' : ''}${safe(st)}</small></div>${side(r)}</div>
<div class="box">${row('Aftrap', when)}${row('Stadion', m.venue)}${row('Thuis of uit', m.away ? 'Uitwedstrijd' : 'Thuiswedstrijd')}</div>` +
    (m.lastPlay ? `<h4>Verloop</h4><div class="box"><div class="row"><small>${safe(m.lastPlay)}</small></div></div>` : '') +
    (m.url ? `<a class="choice" href="${safe(m.url)}" target="_blank" rel="noopener noreferrer">${icon('link')}<div>Wedstrijd bij ESPN<small>Volledig scoreverloop en opstellingen</small></div>${icon('arrow')}</a>` : '')
}
// Doelpunt-effect: alleen bij een nieuw doelpunt van de gevolgde club, nooit opnieuw voor dezelfde stand.
const club = { box: null, fx: null, colors: '', played: new Set() }
function teamTick() {
  const m = teamMatch()
  const next = m && m.event ? { id: m.event, team: m.id, phase: m.phase, us: m.us, them: m.them, fresh: !ui.teamCatchup } : null
  ui.teamCatchup = false
  const r = typeof teamEvent === 'function' ? teamEvent(ui.teamPrev, next) : 'show'
  ui.teamPrev = next
  if (r === 'hide') { club.fx?.clear(); return }
  if (r !== 'goal') return
  const key = next.id + ':' + next.us
  if (club.played.has(key)) return
  club.played.add(key)
  if (club.fx && main.querySelector('.clubBox') === club.box && (S.settings.favorites || []).includes('match')) club.fx.play('goal')
}
function syncClub() {
  const slot = main.querySelector('.clubBox')
  // Clubkleuren voor het vuurwerk; heel donkere kleuren (zwart) zie je niet in de lucht, die worden warm wit.
  const lum = h => { const n = parseInt(h.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 255 }
  const m = teamMatch(), colors = (m?.team.colors.length ? m.team.colors : ['#ff4157', '#fff6f1']).map(c => lum(c) < 0.18 ? '#fff6f1' : c).join(',')
  if (!slot) { if (club.fx) { club.fx.destroy(); club.fx = null; club.box = null } return }
  if (typeof mountClub !== 'function') return
  if (club.fx && club.colors !== colors) { club.fx.destroy(); club.fx = null; club.box = null }
  if (club.box && slot !== club.box) slot.replaceWith(club.box)
  else if (!club.box) { club.box = slot; club.colors = colors; club.fx = mountClub(slot, colors.split(',')) }
}


// ---------- Dreame in het raam (alleen mobiele Thuis) ----------
// Een kleine robot op de vloer achter het raam: rijdt heen en weer tijdens schoonmaken, staat stil bij pauze en rijdt
// terug bij terugkeren. In het station of bij andere statussen is hij weg. Eén instantie per sessie, zoals het weer.
const VAC_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 404" class="windowVac" aria-hidden="true"> <g transform="translate(0 360.4)"> <g id="machine" transform="translate(296 0)"> <rect x="-3.4" y="-8.7" width="6.8" height="3.1" rx="1.25" fill="#51454a"/> <rect x="-11.5" y="-6.6" width="23" height="6.8" rx="2.1" fill="#332e3a"/> <path d="M-11.5-4.6q0-2 2-2h19q2 0 2 2Z" fill="#5a5055"/> <rect id="led" x="-1.5" y="-4" width="3" height="1.45" rx=".7" fill="#b9e8d2"/> </g> </g> </svg>'
const vac = { box: null, fx: null }
function vacState() {
  const v = S.robot?.connected ? S.robot.status?.value : null
  return v === 'cleaning' || v === 'moving' ? 'cleaning' : v === 'paused' ? 'paused' : v === 'returning' ? 'returning' : v === 'docked' ? 'docked' : 'hidden'
}
function syncVac() {
  const slot = main.querySelector('.vacBox')
  if (!slot) { if (vac.fx) { vac.fx.destroy(); vac.fx = null; vac.box = null } return }
  if (typeof windowRobot !== 'function') return
  if (vac.box && slot !== vac.box) slot.replaceWith(vac.box)
  else if (!vac.box) { vac.box = slot; slot.innerHTML = VAC_SVG; vac.fx = windowRobot(slot.querySelector('svg')) }
  vac.fx.set(vacState())
}
