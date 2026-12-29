'use strict'
// Sage Home – Mediaplayer-detail. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Mediaplayer-detail (schermvullend, ontwerp 'Mediaplayer') ----------
// Eén zelfstandig onderdeel: het blijft staan tussen weergaven door en krijgt alleen nieuwe gegevens (update).
// Zo blijven volume tijdens slepen, de scrubpositie en de focus behouden. Opdrachten gaan direct naar /api/media.
const mp = { el: null, id: null, vol: null, layer: 0, art: undefined, artReq: 0, scrub: false, audible: {}, pending: null }
const MPI = {
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M1 5Q1 3 3 4L12 10V5Q12 3 14 4L23 11Q24 12 23 13L14 20Q12 21 12 19V14L3 20Q1 21 1 19Z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3Q6 1 8 2L22 11Q23 12 22 13L8 22Q6 23 6 21Z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 3h5v18H5ZM14 3h5v18h-5Z"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h2q2 0 4 3l6 8q1 1 3 1h3m-3-3 3 3-3 3M3 18h2q2 0 4-3l1-1m4-5 1-2q1-1 3-1h3m-3-3 3 3-3 3"/></svg>',
  repeat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10V8a3 3 0 0 0-3-3H4m3-3L4 5l3 3M4 14v2a3 3 0 0 0 3 3h13m-3-3 3 3-3 3"/></svg>',
  repeatOne: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10V8a3 3 0 0 0-3-3H4m3-3L4 5l3 3M4 14v2a3 3 0 0 0 3 3h13m-3-3 3 3-3 3"/><path d="M11 10.5 12.5 9.5V14.5" stroke-width="1.8"/></svg>',
  output: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2M6 21l6-8 6 8Z"/></svg>',
  power: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 2v9M6 5a9 9 0 1 0 12 0"/></svg>',
  speaker: on => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 9h5l5-4v14l-5-4H2Z" fill="currentColor"/><path d="${on ? 'M16 8q4 4 0 8M19 5q7 7 0 14' : 'M16 9l6 6m0-6-6 6'}"/></svg>`
}
const mpClock = t => { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s2 = String(t % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + s2 : m + ':' + s2 }
// Actuele positie: alleen doorlopen zolang de speler afspeelt.
function mpPosition(m) {
  if (m.position == null || !m.duration) return null
  const run = m.state === 'playing' && m.positionAt ? (now() - m.positionAt) / 1000 : 0
  return Math.max(0, Math.min(m.duration, m.position + run))
}
function mpSend(id, action, value) {
  return call('POST', '/api/media', { entity_id: id, action, value }).catch(e => { toast(e.message, 'error'); throw e })
}
function mpCreate(m) {
  const el = document.createElement('div')
  el.className = 'mp'
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'mpRoom')
  el.innerHTML = `<header class="mpHead"><div class="mpArt"></div><div class="mpArt"></div><div class="mpShade"></div>
 <div class="mpHeading"><div><h1 id="mpRoom"></h1><span class="mpDev"></span></div><button class="mpClose" aria-label="Sluiten"></button></div></header>
 <section class="mpPanel"><div class="mpInfo">
  <div class="mpMeta" aria-live="polite"><h2 class="mpTitle"></h2><span class="mpArtist"></span></div>
  <div class="mpTimeline"><input class="mpSeek" type="range" min="0" step="1" value="0" aria-label="Afspeelpositie"><div class="mpTimes"><span class="mpEl"></span><span class="mpRem"></span></div></div>
  <div class="mpRow mpTransport"><button class="mpPrev" aria-label="Vorig nummer">${MPI.next}</button><button class="mpPlay"></button><button class="mpNext" aria-label="Volgend nummer">${MPI.next}</button></div>
  <div class="mpRow mpMa" hidden><button class="mpRooms" aria-haspopup="dialog"><span class="mpRoomsIcon"></span><span class="mpRoomsLabel"></span></button><button class="mpLib" aria-label="Muziekbibliotheek openen"><span>Bibliotheek</span>${MUSIC_EQ}</button></div>
  <div class="mpRow mpExtra"><button class="mpShuffle" aria-label="Willekeurig afspelen" aria-pressed="false">${MPI.shuffle}</button><label class="mpOut">${MPI.output}<span class="sr">Bron</span><select aria-label="Bron of uitvoer"></select></label><button class="mpPower"></button><button class="mpRepeat" aria-pressed="false"></button></div>
  <div class="mpUp" hidden><h3>Hierna</h3><div class="mpUpItem"></div></div>
 </div>
 <div class="mpVol"><div class="mpFill"></div><output class="mpPct"></output><div class="mpSlider" tabindex="0" role="slider" aria-orientation="vertical" aria-label="Volume" aria-valuemin="0" aria-valuemax="100"></div><button class="mpMute"></button></div>
 </section>`
  const q = c => el.querySelector(c)
  const cur = () => S.ha.media.find(x => x.id === mp.id)
  q('.mpClose').onclick = () => closeModal()
  // Volumeschuif schuift mee omhoog, maar stopt met ruimte onder de inklapknop.
  const volStop = () => {
    const v = q('.mpVol'), c = q('.mpClose')
    if (!v || !c) return
    const shift = parseFloat(v.style.getPropertyValue('--vs')) || 0
    const natural = v.getBoundingClientRect().top - shift, min = c.getBoundingClientRect().bottom + 16
    v.style.setProperty('--vs', Math.max(0, min - natural) + 'px')
  }
  el.addEventListener('scroll', () => requestAnimationFrame(volStop), { passive: true })
  q('.mpRooms').onclick = () => { ui.modal = { type: 'musicrooms', id: mp.id }; render() }
  q('.mpLib').onclick = () => { closeModal(); go('music') }
  q('.mpPlay').onclick = () => { const x = cur(); if (x) mpSend(x.id, ['off', 'standby'].includes(x.state) && x.can.on ? 'on' : 'play_pause').catch(() => {}) }
  q('.mpPrev').onclick = () => mpSend(mp.id, 'previous').catch(() => {})
  q('.mpNext').onclick = () => mpSend(mp.id, 'next').catch(() => {})
  q('.mpShuffle').onclick = () => { const x = cur(); if (x) mpSend(x.id, 'shuffle', !x.shuffle).catch(() => {}) }
  q('.mpRepeat').onclick = () => { const x = cur(); if (x) mpSend(x.id, 'repeat', { off: 'all', all: 'one', one: 'off' }[x.repeat || 'off']).catch(() => {}) }
  q('.mpPower').onclick = () => { const x = cur(); if (x) mpSend(x.id, mediaOn(x) ? 'off' : 'on').catch(() => {}) }
  q('.mpOut select').onchange = e => { if (e.target.value) mpSend(mp.id, 'source', e.target.value).catch(() => {}) }
  // Tijdlijn: alleen lokaal bijwerken tijdens schuiven, positie in seconden bij loslaten. Raakt het volume nooit.
  const seek = q('.mpSeek')
  seek.addEventListener('pointerdown', () => { mp.scrub = true; ui.dragging = true })
  seek.oninput = () => { mp.scrub = true; mpTimes(Number(seek.value), Number(seek.max)) }
  seek.onchange = () => { mp.scrub = false; ui.dragging = false; mpSend(mp.id, 'seek', Number(seek.value)).catch(() => mpUpdate()); flushDirty() }
  for (const t of ['pointerup', 'pointercancel']) seek.addEventListener(t, () => { setTimeout(() => { mp.scrub = false; ui.dragging = false }, 0) })
  // Volume: tijdens slepen alleen lokaal, bij loslaten één opdracht; mislukt → bevestigde waarde terug.
  const paint = n => {
    q('.mpPct').textContent = n + '%'
    q('.mpFill').style.height = n + '%'
    el.style.setProperty('--volFill', n)
    const x = cur(); if (x && n) mp.audible[x.id] = n
    q('.mpMute').innerHTML = MPI.speaker(n > 0)
    q('.mpMute').setAttribute('aria-label', n ? 'Dempen' : 'Geluid herstellen')
    el.classList.toggle('mpHigh', n >= 89); el.classList.toggle('mpLow', n < 11)
  }
  const confirmed = () => { const x = cur(); return x ? (x.muted ? 0 : x.volume ?? 0) : 0 }
  mp.vol = bindVolume(q('.mpSlider'), confirmed(), paint, f => {
    const v = Math.round(f * 100), x = cur()
    if (!x) return
    const tasks = x.muted && v > 0 && x.can.mute ? [mpSend(x.id, 'mute', false)] : []
    tasks.push(mpSend(x.id, 'volume', v))
    Promise.all(tasks).catch(() => mp.vol.sync(confirmed()))
  })
  // Uit of onbereikbaar: volume niet bedienbaar (vóór bindVolume afvangen).
  const blocked = e => { if (q('.mpVol').classList.contains('blocked')) { e.stopImmediatePropagation(); e.preventDefault() } }
  for (const t of ['pointerdown', 'keydown']) q('.mpSlider').addEventListener(t, blocked, true)
  q('.mpSlider').addEventListener('pointerdown', () => { if (!q('.mpVol').classList.contains('blocked')) ui.dragging = true })
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) q('.mpSlider').addEventListener(t, () => { ui.dragging = false; flushDirty() })
  q('.mpMute').onclick = () => {
    const x = cur(); if (!x) return
    const silent = x.muted || (x.volume ?? 0) === 0
    if (x.can.mute) { mp.vol.sync(silent ? (x.volume || mp.audible[x.id] || 30) : 0); return mpSend(x.id, 'mute', !silent).catch(() => mp.vol.sync(confirmed())) }
    const back = mp.audible[x.id] || 30
    mp.vol.sync(silent ? back : 0)
    mpSend(x.id, 'volume', silent ? back : 0).catch(() => mp.vol.sync(confirmed()))
  }
  return el
}
function mpTimes(p, total) {
  const el = mp.el
  el.querySelector('.mpEl').textContent = mpClock(p)
  el.querySelector('.mpRem').textContent = '−' + mpClock(total - p)
  const seek = el.querySelector('.mpSeek')
  seek.style.setProperty('--progress', (total ? 100 * p / total : 0) + '%')
  seek.setAttribute('aria-valuetext', mpClock(p) + ' van ' + mpClock(total))
}
// Kleur uit de hoes: rustige paneeltint binnen het thema, met voldoende contrast.
function mpPalette(img) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 12
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, 12, 12)
    const d = g.getImageData(0, 0, 12, 12).data
    let r = 0, gg = 0, b = 0, n = 0
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++ }
    r /= n; gg /= n; b /= n
    const max = Math.max(r, gg, b), min = Math.min(r, gg, b), l = (max + min) / 510
    let h = 0
    if (max !== min) { const dd = max - min; h = max === r ? ((gg - b) / dd) % 6 : max === gg ? (b - r) / dd + 2 : (r - gg) / dd + 4; h = Math.round(h * 60 + 360) % 360 }
    const sat = max === min ? 0 : Math.min(60, Math.round((max - min) / (255 - Math.abs(max + min - 255)) * 100))
    return { h, s: sat, l }
  } catch { return null }
}
function mpApplyPalette(p) {
  const el = mp.el, darkUI = document.body.classList.contains('dark')
  if (!p) { el.style.removeProperty('--mpPanel'); el.style.removeProperty('--mpAccent'); el.style.removeProperty('--bar'); return }
  const s2 = Math.min(p.s, 45)
  el.style.setProperty('--mpPanel', darkUI ? `hsl(${p.h} ${Math.round(s2 * .55)}% 10%)` : `hsl(${p.h} ${Math.round(s2 * .5)}% 95%)`)
  el.style.setProperty('--mpAccent', darkUI ? `hsl(${p.h} ${Math.max(35, s2)}% 80%)` : `hsl(${p.h} ${Math.max(30, s2)}% 34%)`)
}
function mpSetArt(m) {
  const want = m.art || null
  if (want === mp.art) return
  mp.art = want
  const req = ++mp.artReq
  const show = (src, poster, img) => {
    if (req !== mp.artReq || !mp.el) return
    const layers = mp.el.querySelectorAll('.mpArt')
    layers[mp.layer].classList.remove('on')
    mp.layer = 1 - mp.layer
    const L = layers[mp.layer]
    L.style.setProperty('--img', 'url("' + src + '")')
    L.classList.toggle('poster', poster)
    L.classList.add('on')
    mpApplyPalette(img ? mpPalette(img) : null)
    statusColor()
  }
  const fallback = () => show('media/fallback.svg', false, null)
  if (!want) return fallback()
  // Eerst laden, pas wisselen als het gelukt is; oude verzoeken worden genegeerd.
  const img = new Image()
  img.onload = () => show(want, img.naturalHeight > img.naturalWidth * 1.08 && (m.kind === 'tv' || /movie|tvshow|video|episode/.test(m.contentType || '')), img)
  img.onerror = () => { if (req === mp.artReq) fallback() }
  img.src = want
}
function mpUpdate() {
  const m = S.ha.media.find(x => x.id === mp.id), el = mp.el
  if (!m || !el) return
  const q = c => el.querySelector(c)
  const gone = lampGone(m), on = mediaOn(m), off = !gone && !on
  const room = m.areaId === '_none' ? 'Overig' : m.area || 'Overig'
  q('#mpRoom').textContent = room
  q('.mpDev').textContent = m.name
  // Music Assistant: kamerkeuze, bibliotheek en 'Hierna' uit de werkelijke wachtrij.
  q('.mpMa').hidden = !m.ma
  if (m.ma) {
    q('.mpRoomsIcon').innerHTML = icon('speaker')
    q('.mpRoomsLabel').textContent = musicGroupLabel(m)
    q('.mpRooms').setAttribute('aria-label', 'Speel af in: ' + musicGroupLabel(m) + '. Kamers kiezen')
    q('.mpRooms').disabled = lampGone(m)
    const key = m.id + '|' + (m.title || '') + '|' + (m.artist || '')
    if (mp.qKey !== key) {
      mp.qKey = key
      const up = el.querySelector('.mpUp')
      call('GET', '/api/music/queue?player=' + encodeURIComponent(m.id)).then(r => {
        if (mp.qKey !== key || !mp.el) return
        const n = r.next
        up.hidden = !n
        if (!n) return
        const box = up.querySelector('.mpUpItem')
        box.replaceChildren()
        // Rechtstreeks gekoppeld: tot vijf nummers, met omhoog/omlaag/weghalen. Anders alleen het volgende nummer.
        const list = r.edit ? r.items.slice(0, 5) : [n]
        list.forEach((it, i) => {
          const row = document.createElement('div'); row.className = 'mpUpRow'
          const cov = document.createElement('span'); cov.className = 'mCov' + (it.img ? '' : ' none'); if (it.img) cov.style.setProperty('--img', `url("${it.img}")`); else cov.innerHTML = MUSIC_EQ
          const txt = document.createElement('span'); txt.className = 'mText'
          const b = document.createElement('b'); b.textContent = it.name
          const s = document.createElement('small'); s.textContent = it.sub || ''
          txt.append(b, s); row.append(cov, txt)
          if (r.edit && it.qid) {
            const mk = (edit, ic, label, dis) => { const k = document.createElement('button'); k.type = 'button'; k.className = 'mpQBtn'; k.dataset.action = 'mqedit:' + edit + ':' + it.qid; k.setAttribute('aria-label', label + ': ' + it.name); k.innerHTML = icons[ic] || ''; k.disabled = !!dis; return k }
            row.append(mk('up', 'up', 'Eerder afspelen', i === 0), mk('down', 'down', 'Later afspelen', i === list.length - 1 && r.items.length <= list.length), mk('delete', 'trash', 'Uit de wachtrij halen'))
          }
          box.append(row)
        })
      }).catch(() => { if (mp.qKey === key && mp.el) up.hidden = true })
    }
  }
  el.dataset.state = gone ? 'gone' : off ? 'off' : m.state
  q('.mpTitle').textContent = gone ? 'Onbeschikbaar' : off ? 'Uit' : m.title || m.app || m.source || (m.state === 'playing' ? 'Speelt' : 'Aan')
  q('.mpArtist').textContent = gone ? 'Deze speler is niet bereikbaar' : off ? (m.can.on ? 'Tik op aan om te starten' : '') : m.artist || (m.title && (m.app || m.source)) || ''
  // Tijdlijn alleen met een duur (niet bij radio of live tv) en alleen als de speler aan staat.
  const pos = mpPosition(m), showTime = on && !gone && m.duration && pos != null
  q('.mpTimeline').hidden = !showTime
  const seek = q('.mpSeek')
  seek.disabled = !m.can.seek
  if (showTime && !mp.scrub) { seek.max = Math.round(m.duration); seek.value = Math.round(pos); mpTimes(pos, m.duration) }
  const playing = m.state === 'playing'
  const block = gone || ui.busy === 'media'
  const btn = (c, show, dis) => { const b = q(c); b.hidden = !show; b.disabled = !!dis }
  btn('.mpPrev', m.can.prev, block || off)
  btn('.mpNext', m.can.next, block || off)
  const canPlay = m.can.pause || m.can.play
  btn('.mpPlay', canPlay || (off && m.can.on), block)
  q('.mpPlay').innerHTML = off && m.can.on ? MPI.power : playing ? MPI.pause : MPI.play
  q('.mpPlay').setAttribute('aria-label', off && m.can.on ? m.name + ' aanzetten' : playing ? 'Pauzeren' : 'Afspelen')
  btn('.mpShuffle', m.can.shuffle && m.shuffle !== null, block || off)
  q('.mpShuffle').setAttribute('aria-pressed', !!m.shuffle)
  btn('.mpRepeat', m.can.repeat && m.repeat !== null, block || off)
  q('.mpRepeat').setAttribute('aria-pressed', m.repeat && m.repeat !== 'off' ? 'true' : 'false')
  q('.mpRepeat').innerHTML = m.repeat === 'one' ? MPI.repeatOne : MPI.repeat
  q('.mpRepeat').setAttribute('aria-label', { off: 'Herhalen staat uit', all: 'Alles herhalen', one: 'Nummer herhalen' }[m.repeat || 'off'])
  btn('.mpPower', m.can.on && m.can.off && on, block)
  q('.mpPower').innerHTML = MPI.power; q('.mpPower').setAttribute('aria-label', m.name + ' uitzetten')
  // Bron/uitvoer alleen als de speler bronnen meldt.
  const out = q('.mpOut'), sel = q('.mpOut select')
  out.hidden = !(m.sources.length && on && !gone)
  const opts = (m.source && !m.sources.includes(m.source) ? [m.source] : []).concat(m.sources)
  const html = (m.source ? '' : '<option value="" selected disabled>Kies…</option>') + opts.map(o => `<option value="${safe(o)}" ${o === m.source ? 'selected' : ''}>${safe(o)}</option>`).join('')
  if (sel.dataset.html !== html) { sel.innerHTML = html; sel.dataset.html = html }
  sel.disabled = block
  const shownExtra = [...q('.mpExtra').children].filter(c => !c.hidden).length
  q('.mpExtra').hidden = !shownExtra
  q('.mpExtra').classList.toggle('few', shownExtra < 3)
  q('.mpTransport').classList.toggle('few', !m.can.prev && !m.can.next)
  // Volume: bevestigde waarde terug (niet tijdens slepen; bindVolume negeert dat zelf).
  const vb = q('.mpVol')
  vb.hidden = !m.can.volume
  vb.classList.toggle('blocked', gone || off)
  q('.mpSlider').setAttribute('aria-disabled', gone || off ? 'true' : 'false')
  q('.mpMute').disabled = gone || off
  if (m.can.volume) mp.vol.sync(m.muted ? 0 : m.volume ?? 0)
  mpSetArt(m)
}
function syncMediaDetail() {
  const slot = main.querySelector('.mpSlot')
  const id = slot && ui.modal?.id
  if (!slot) { if (mp.el) { mp.vol?.destroy(); mp.el.remove(); Object.assign(mp, { el: null, id: null, vol: null, art: undefined, scrub: false }) } return }
  if (mp.id !== id) {
    if (mp.el) { mp.vol?.destroy(); mp.el.remove() }
    Object.assign(mp, { id, art: undefined, layer: 0, scrub: false })
    mp.el = mpCreate(S.ha.media.find(x => x.id === id) || { id })
    mp.el.classList.add('enter'); mp.el.addEventListener('animationend', () => mp.el?.classList.remove('enter'), { once: true })
    slot.replaceWith(mp.el)
    mpUpdate()
    mp.el.querySelector('.mpClose').focus({ preventScroll: true })
    return
  }
  slot.replaceWith(mp.el)
  mpUpdate()
}
// Positie elke seconde bijwerken zolang de detailweergave open is en de speler speelt.
setInterval(() => {
  if (!mp.el || mp.scrub || document.hidden) return
  const m = S.ha.media.find(x => x.id === mp.id)
  if (!m || m.state !== 'playing' || !m.duration) return
  const p = mpPosition(m)
  if (p == null) return
  const seek = mp.el.querySelector('.mpSeek'); seek.value = Math.round(p); mpTimes(p, m.duration)
}, 1000)

function mediaControls(id) {
  const m = S.ha.media.find(x => x.id === id)
  if (!m) return `<div class="controls" role="dialog" aria-modal="true" aria-label="Speler">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail"><h2>Deze speler bestaat niet meer</h2></div></div>`
  const gone = lampGone(m), on = mediaOn(m), room = m.areaId === '_none' ? 'Overig' : m.area || 'Overig'
  const v = ui.lampDrag?.id === id ? ui.lampDrag.v : m.volume ?? 0
  const playing = m.state === 'playing'
  const what = m.title ? `<p class="nowPlaying"><b>${safe(m.title)}</b>${m.artist ? '<span>' + safe(m.artist) + '</span>' : ''}</p>` : m.app || m.source ? `<p class="nowPlaying"><span>${safe(m.app || m.source)}</span></p>` : ''
  const showVol = m.can.volume && on && !gone
  let h = `<div class="controls media" role="dialog" aria-modal="true" aria-labelledby="fixture" data-on="${on}">${button('close', 'Sluiten', '', 'dismiss grab')}
 <div class="detail"><div class="roomName">${safe(room)}</div><h2 id="fixture">${safe(m.name)}</h2><output>${safe(gone ? 'Onbeschikbaar' : !on ? 'Uit' : m.state === 'playing' ? 'Speelt' : m.state === 'paused' ? 'Pauze' : 'Aan')}</output>${what}`
  h += showVol
    ? `<div class="plunger" role="slider" tabindex="0" aria-orientation="vertical" aria-label="${safe(m.name)}, volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" aria-valuetext="Volume ${v}%" data-plunger="${safe(m.id)}" style="--level:${v}%"><svg class="fluid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="back"/><path class="front"/></svg><span class="fluidIcon">${mediaIcon(m)}</span></div>`
    : `<div class="mediaArt" aria-hidden="true">${mediaIcon(m)}</div>`
  const tb = (act2, label, svg, cls = '') => button('mediaact:' + m.id + ':' + act2, label, svg, 'mbtn ' + cls, gone || !on ? 'disabled' : '')
  h += '<div class="transport">'
  if (m.can.prev) h += tb('previous', 'Vorige', MEDIA_SVG.prev)
  if (m.can.pause || m.can.play) h += tb('play_pause', playing ? 'Pauzeren' : 'Afspelen', playing ? MEDIA_SVG.pause : MEDIA_SVG.play, 'main')
  if (m.can.next) h += tb('next', 'Volgende', MEDIA_SVG.next)
  if (m.can.on && m.can.off) h += button('mediaact:' + m.id + ':' + (on ? 'off' : 'on'), m.name + (on ? ' uitzetten' : ' aanzetten'), icon('power'), 'flipIcon' + (on ? ' on' : ''), (gone ? 'disabled ' : '') + 'aria-pressed="' + on + '"')
  h += '</div>'
  // Bron als keuzelijst (op iPhone het eigen keuzewiel); wisselen stuurt één opdracht.
  if (m.sources.length && on && !gone) {
    const opts = (m.source && !m.sources.includes(m.source) ? [m.source] : []).concat(m.sources)
    h += `<label class="sourcePick"><span>Bron</span><select data-source="${safe(m.id)}" aria-label="Bron van ${safe(m.name)}" ${ui.busy ? 'disabled' : ''}>${m.source ? '' : '<option value="" selected disabled>Kies…</option>'}${opts.map(src => `<option value="${safe(src)}" ${src === m.source ? 'selected' : ''}>${safe(src)}</option>`).join('')}</select><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></i></label>`
  }
  return h + '</div></div>'
}


function lightsPage() {
  if (!S.ha.configured) return frame('', topbar('Apparaten', false), '<div class="box">Stel HA_URL en HA_TOKEN in op de server om je lampen en spelers te tonen.</div>', 'lights')
  const areas = lightAreas()
  const climates = areas.flatMap(a => a.lights).filter(isClimate)
  if (ui.lightFilter !== 'all' && !(ui.lightFilter === 'climate' ? climates.length : areas.some(a => a.id === ui.lightFilter))) ui.lightFilter = 'all'
  const all = areas.flatMap(a => a.lights)
  const climView = ui.lightFilter === 'climate'
  let shown = ui.lightFilter === 'all' ? areas : climView ? [{ id: 'climate', name: 'Klimaat', lights: climates }] : areas.filter(a => a.id === ui.lightFilter)
  // Zoeken (tablet): in de bestaande namen van apparaat en kamer, samen met het kamerfilter.
  const tablet = isTablet(), q = tablet ? (ui.lightQuery || '').trim().toLowerCase() : ''
  if (q) shown = shown.map(a => ({ ...a, lights: a.lights.filter(l => (l.name + ' ' + (l.area || a.name)).toLowerCase().includes(q)) })).filter(a => a.lights.length)
  const tag = (id, name, list) => { const n = activeCount(list); return button('lfilter:' + id, name + ', ' + n + ' aan', safe(name) + '<span>' + n + '</span>', 'tag', 'aria-pressed="' + (ui.lightFilter === id) + '"') }
  const edit = ui.lightEdit
  const summary = (list, clim) => {
    const lamps = list.filter(d => !isMedia(d) && !isCover(d) && !isClimate(d) && !isKitchen(d)), players = list.filter(isMedia), on = activeCount(players), climList = list.filter(isClimate), con = activeCount(climList)
    if (clim) return con + (con === 1 ? ' klimaatapparaat aan' : ' klimaatapparaten aan')
    return [lamps.length ? litCount(lamps) + ' van ' + lamps.length + (lamps.length === 1 ? ' lamp aan' : ' lampen aan') : '', players.length ? (on ? on + (on === 1 ? ' speler aan' : ' spelers aan') : 'spelers uit') : ''].filter(Boolean).join(' · ')
  }
  const total = !S.ha.connected ? 'Niet verbonden' : summary(all)
  const find = tablet ? button('lightfind', ui.lightSearch ? 'Zoeken sluiten' : 'Zoeken', icon(ui.lightSearch ? 'close' : 'search'), 'agBtn' + (ui.lightSearch ? ' on' : ''), 'aria-expanded="' + !!ui.lightSearch + '"') : ''
  const editBtn = button('lightedit', edit ? 'Klaar met wijzigen' : 'Namen en iconen wijzigen', icon(edit ? 'check' : 'sliders'), 'agBtn' + (edit ? ' on' : ''), (all.length ? '' : 'disabled ') + 'aria-pressed="' + edit + '"')
  let html = `<div class="lightsHead pageHead"><h1>Apparaten</h1>${tablet ? `<div class="headBtns">${find}${editBtn}</div>` : editBtn}</div>${total ? '<p class="pageSub" aria-live="polite">' + total + '</p>' : ''}`
  html += `<div class="filterbar" role="group" aria-label="Filter op kamer">${tag('all', 'Alles', all)}<div class="scrolltags">${climates.length ? tag('climate', 'Klimaat', climates) : ''}${areas.map(a => tag(a.id, a.name, a.lights)).join('')}</div></div>`
  const scope = shown.flatMap(a => a.lights)
  // Onder de filters alleen iets als het iets toevoegt: de gekozen kamer, of uitleg bij Wijzig.
  const line = !S.ha.connected ? '' : edit ? (ui.lightFilter === 'all' ? 'Tik op een apparaat om naam of icoon te wijzigen' : 'Tik op een apparaat om naam of icoon te wijzigen') : climView ? summary(scope, true) : ui.lightFilter !== 'all' ? (areas.find(x => x.id === ui.lightFilter)?.name || '') + ': ' + summary(scope) : ''
  if (tablet && ui.lightSearch) html += `<label class="mSearch lsearch">${icon('search')}<input type="search" data-field="lightq" placeholder="Zoek een apparaat of kamer" aria-label="Zoek een apparaat of kamer" value="${safe(ui.lightQuery || '')}" autocomplete="off" enterkeyhint="search"></label>`
  html += line ? `<p class="lsummary">${safe(line)}</p>` : '<div class="lgap"></div>'
  if (q && !shown.length) html += `<div class="box lempty" role="status">Geen apparaten gevonden voor “${safe(ui.lightQuery.trim())}”${ui.lightFilter !== 'all' ? ' in deze kamer' : ''}.</div>`
  if (edit && ui.lightFilter === 'all' && areas.filter(x => x.id !== '_none').length > 1) html += `<div class="editTools">${button('modal:areaorder', 'Volgorde van de kamers', icon('grip') + 'Volgorde van de kamers', 'areaOrderBtn')}</div>`
  if (!all.length) html += '<div class="box">Geen lampen, spelers of rolluiken gevonden in Home Assistant.</div>'
  for (const a of shown) {
    if (ui.lightFilter === 'all') {
      const key = a.id !== '_none' && sceneKey(a.id)
      const rooms = shown.filter(x => x.id !== '_none'), idx = rooms.indexOf(a)
      const move = ''
      html += `<h3 class="lgroup${move ? ' movable' : ''}">${key && !edit ? button('room:' + a.id, a.name + ' openen', safe(a.name) + icon('arrow'), 'areaLink') : '<span>' + safe(a.name) + '</span>'}${move}</h3>`
    }
    html += `<div class="lightGrid" role="group" aria-label="${safe(a.name)}">` + a.lights.map(l => {
      if (isClimate(l)) return climTile(l, climView && l.areaId !== '_none' ? l.area : '', edit)
      if (isKitchen(l)) return kitchenTile(l, { edit })
      if (isCamera(l)) return camTile(l, { edit })
      if (isCover(l)) {
        // Rolluik: de hele tegel opent de bediening (nooit een snelle motoropdracht vanuit de lijst).
        const gone = coverGone(l), open = isActive(l), text = edit ? 'Naam wijzigen' : coverText(l), go2 = edit ? 'lampicon:' + l.id : 'cover:' + l.id
        const dis = gone && !edit ? ' disabled' : ''
        return `<div class="lightTile cover" data-on="${open}" data-gone="${gone}" data-lamp="${safe(l.id)}">` +
          button(go2, '', coverIcon(l), 'tileToggle', 'tabindex="-1" aria-hidden="true"' + dis) +
          button(go2, (edit ? 'Naam wijzigen, ' : '') + a.name + ', ' + l.name + ', ' + text, `<span><b>${safe(l.name)}</b><small>${safe(text)}</small></span>`, 'tileOpen', 'aria-haspopup="dialog"' + dis) + '</div>'
      }
      if (isMedia(l)) {
        const gone = lampGone(l), on = mediaOn(l), text = edit ? 'Naam wijzigen' : mediaText(l), quick = mediaQuick(l)
        const qlabel = quick === 'play_pause' ? (l.state === 'playing' ? ' pauzeren' : ' afspelen') : on ? ' uitzetten' : ' aanzetten'
        return `<div class="lightTile media" data-on="${on}" data-gone="${gone}" data-lamp="${safe(l.id)}">` +
          button(edit ? 'lampicon:' + l.id : quick ? 'mediaact:' + l.id + ':' + quick : 'lamp:' + l.id, edit ? 'Naam wijzigen voor ' + l.name : l.name + qlabel, mediaIcon(l), 'tileToggle', (edit ? 'aria-haspopup="dialog"' : 'aria-pressed="' + on + '"') + (gone && !edit ? ' disabled' : '')) +
          button(edit ? 'lampicon:' + l.id : 'lamp:' + l.id, (edit ? 'Naam wijzigen, ' : '') + a.name + ', ' + l.name + ', ' + text, `<span><b>${safe(l.name)}</b><small>${safe(text)}</small></span>`, 'tileOpen', 'aria-haspopup="dialog"' + (gone && !edit ? ' disabled' : '')) + '</div>'
      }
      const gone = lampGone(l), on = l.state === 'on' && !gone, text = edit ? 'Kies icoon' : lampTileState(l)
      // Icoon = aan/uit (bij Wijzig: icoon kiezen); de rest van de tegel opent de bediening.
      const dis = gone && !edit ? ' disabled' : ''
      return `<div class="lightTile" data-on="${on}" data-gone="${gone}" data-lamp="${safe(l.id)}"${lampTint(l)}>` +
        button(edit ? 'lampicon:' + l.id : 'lamptoggle:' + l.id, edit ? 'Icoon kiezen voor ' + l.name : l.name + (on ? ' uitzetten' : ' aanzetten'), lampIcon(l), 'tileToggle', (edit ? 'aria-haspopup="dialog"' : 'aria-pressed="' + on + '"') + dis) +
        button(edit ? 'lampicon:' + l.id : 'lamp:' + l.id, (edit ? 'Naam en icoon wijzigen, ' : '') + a.name + ', ' + l.name + ', ' + text, `<span><b>${safe(l.name)}</b><small>${safe(text)}</small></span>`, 'tileOpen', 'aria-haspopup="dialog"' + dis) + '</div>'
    }).join('') + '</div>'
  }
  const hidden = S.ha.lights.filter(l => l.hidden).length + (S.ha.media || []).filter(m => m.hidden).length + (S.ha.covers || []).filter(c => c.hidden).length + (S.ha.climates || []).filter(c => c.hidden).length
  html += button('go:lampset', 'Kamers en apparaten kiezen', icon('sliders') + 'Kamers en apparaten kiezen' + (hidden ? '<small>' + hidden + ' verborgen</small>' : ''), 'chip wide')
  // Tablet: hetzelfde raster en dezelfde tegels over de volle breedte (4 kolommen liggend, 3 staand), zonder zijpaneel.
  if (tablet) return `<div class="phone tab tabPage lightsPage"><div class="tabUnit"><div class="tabScreen" ${ui.modal ? 'inert' : ''}><div class="scroll tScroll">${banner()}${html}</div>${nav('lights')}</div></div>${tabOverlay()}</div>`
  return `<div class="phone lightsPage hasnav"><div ${ui.modal ? 'inert' : ''}><div class="scroll">${banner()}${html}</div>${nav('lights')}</div>${overlay()}</div>`
}

// Schermvullende bediening van één lamp (modal 'lamp'). Slepen past direct aan; de eindwaarde gaat bij loslaten.
function lampControls(id) {
  const l = S.ha.lights.find(x => x.id === id)
  if (!l) return `<div class="controls" role="dialog" aria-modal="true" aria-label="Lamp">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail"><h2>Deze lamp bestaat niet meer</h2></div></div>`
  const gone = lampGone(l), on = l.state === 'on' && !gone
  const v = ui.lampDrag?.id === id ? ui.lampDrag.v : on ? (l.dim && l.brightness != null ? l.brightness : 100) : 0
  const text = ui.lampDrag?.id === id ? (v ? v + '%' : 'Uit') : lampTileState(l)
  const room = l.areaId === '_none' ? 'Overig' : l.area || 'Overig'
  const bar = l.dim
    ? `<div class="plunger" role="slider" tabindex="0" aria-orientation="vertical" aria-label="${safe(l.name)}, helderheid" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" aria-valuetext="${safe(text)}" data-plunger="${safe(l.id)}" ${gone ? 'aria-disabled="true"' : ''} style="--level:${v}%"><svg class="fluid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="back"/><path class="front"/></svg><span class="fluidIcon">${lampIcon(l)}</span></div>`
    : `<div class="plunger binary" role="switch" tabindex="0" aria-label="${safe(l.name)}" aria-checked="${on}" data-plunger="${safe(l.id)}" ${gone ? 'aria-disabled="true"' : ''}><svg class="knob" preserveAspectRatio="none" aria-hidden="true"><g transform="translate(64 0) rotate(90)"><path/></g></svg><span class="knobIcon">${lampIcon(l)}</span></div>`
  const caption = gone ? 'Onbeschikbaar' : l.dim ? button('lampflip:' + l.id, l.name + (on ? ' uitzetten' : ' aanzetten'), icon('power'), 'flipIcon' + (on ? ' on' : ''), 'aria-pressed="' + on + '"') : 'Tik of veeg om te schakelen'
  const extra = lampExtras(l, gone)
  const main1 = `<div class="roomName">${safe(room)}</div><h2 id="fixture">${safe(l.name)}</h2><output>${safe(text)}</output>${bar}<div class="caption">${caption}</div>`
  if (!extra) return `<div class="controls" role="dialog" aria-modal="true" aria-labelledby="fixture" data-on="${on}">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail">${main1}</div></div>`
  // Twee schermen naast elkaar: Licht (helderheid) en Kleur en sfeer (warmte, kleur, combinaties, scène). Vegen of tikken op de tabs.
  const pane = ui.lampPane || 0
  const tabs = [['Licht', 0], ['Kleur en sfeer', 1]].map(([t, i]) => `<button role="radio" data-action="lpane:${i}" aria-checked="${pane === i}" aria-controls="lp-${i}">${t}</button>`).join('')
  return `<div class="controls lampPaged" role="dialog" aria-modal="true" aria-labelledby="fixture" data-on="${on}">${button('close', 'Sluiten', '', 'dismiss grab')}
 <div class="segc lpTabs" role="radiogroup" aria-label="Lampscherm">${tabs}</div>
 <div class="lampPager"><div class="detail lpPane" id="lp-0" role="group" aria-label="Licht">${main1}</div>
 <div class="detail lpPane lpExtra" id="lp-1" role="group" aria-label="Kleur en sfeer"><div class="roomName">${safe(room)}</div><h2>${safe(l.name)}</h2><output>${safe(text)}</output>${extra}</div></div></div>`
}
// Warmte en kleur direct in het lampvenster (helderheid is de grote schuif).
const LAMP_COLORS = [[255, 147, 41], [255, 197, 143], [255, 255, 255], [255, 82, 82], [255, 105, 180], [126, 211, 33], [74, 144, 226], [189, 16, 224]]
function lampExtras(l, gone) {
  let h = ''
  if (l.temp) {
    const k = l.kelvin ?? Math.round((l.minK + l.maxK) / 2)
    h += `<div class="lampCtl"><label class="ctlHead" for="lk-${safe(l.id)}">${icon('thermo')}Warmte<output>${l.kelvin ? l.kelvin + ' K' : '—'}</output></label>
 <input id="lk-${safe(l.id)}" class="pill kelvin" type="range" min="${l.minK}" max="${l.maxK}" step="50" value="${k}" data-range="kelvin" data-entity="${safe(l.id)}" ${gone ? 'disabled' : ''}>
 <div class="ctlEnds"><span>Warm</span><span>Koel</span></div></div>`
  }
  if (l.color) {
    h += `<div class="lampCtl"><div class="ctlHead">${icon('drop')}Kleur</div><div class="swatches">` + LAMP_COLORS.map(c => `<button data-action="rgb:${safe(l.id)}@${c.join(',')}" aria-label="Kleur ${c.join(', ')}" style="background:rgb(${c.join(',')})" aria-pressed="${!!l.rgb && l.rgb.join(',') === c.join(',')}" ${gone ? 'disabled' : ''}></button>`).join('') + '</div></div>'
  }
  // Tuya-strips: bewaarde kleurcombinaties (paint) en vaste scènes van de strip.
  if (l.paint !== undefined) {
    const list = S.ha.paints || []
    h += `<div class="lampCtl"><div class="ctlHead">${icon('sliders')}Combinaties</div>` + (list.length
      ? '<div class="paints">' + list.map((p, i) => button('paint:' + l.id + '@' + i, 'Combinatie ' + p.name, `<span class="pSw" style="background:${paintCss(p.code)}"></span>${icon('check')}`, 'paint', `title="${safe(p.name)}" aria-pressed="${l.paint === p.code}"${gone ? ' disabled' : ''}`)).join('') + '</div>'
      : '<p class="ctlNote">Nog geen bewaarde combinaties. Een invoerlijst in Home Assistant met opties als ‘Naam | code’ verschijnt hier vanzelf.</p>') + '</div>'
  }
  if (l.scenes?.length) {
    h += `<div class="lampCtl"><label class="ctlHead" for="ls-${safe(l.id)}">${icon('star')}Scène</label><select id="ls-${safe(l.id)}" class="lampScene" data-lampscene="${safe(l.id)}" ${gone ? 'disabled' : ''}>${l.scene ? '' : '<option value="" selected>Kies een scène…</option>'}${l.scenes.map(o => `<option value="${safe(o)}" ${o === l.scene ? 'selected' : ''}>${safe(o)}</option>`).join('')}</select></div>`
  }
  return h ? `<div class="lampExtras">${h}</div>` : ''
}
// Tuya-paintcode → CSS-achtergrond (cirkel met taartpunten): elke kleur is 6 bytes (tint 0–360, verzadiging en helderheid 0–1000) na een kop van 5 bytes.
function paintCss(code) {
  let b
  try { b = Uint8Array.from(atob(code), c => c.charCodeAt(0)) } catch { return '#ccc' }
  const cols = []
  for (let i = 5; i + 5 < b.length + 1 && i + 6 <= b.length; i += 6) {
    const h = (b[i] << 8 | b[i + 1]) % 360, sat = Math.min(1, (b[i + 2] << 8 | b[i + 3]) / 1000), v = 1 // helderheid niet tonen: dezelfde kleur gedimd blijft dezelfde kleur
    const f = n => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * sat * Math.max(0, Math.min(k, 4 - k, 1)))) }
    cols.push(`rgb(${f(5)},${f(3)},${f(1)})`)
  }
  if (!cols.length) return '#fff8e7'
  // Taartpunten zoals in de app van de strip: elke kleur een gelijk deel, vanaf boven met de klok mee.
  const n = cols.length
  return n === 1 ? cols[0] : `conic-gradient(${cols.map((c, i) => `${c} ${(i * 360 / n).toFixed(2)}deg ${((i + 1) * 360 / n).toFixed(2)}deg`).join(',')})`
}
function iconPicker(id) {
  const l = S.ha.lights.find(x => x.id === id) || S.ha.media.find(x => x.id === id) || (S.ha.covers || []).find(x => x.id === id) || (S.ha.climates || []).find(x => x.id === id) || (S.ha.kitchen || []).find(x => x.id === id) || (S.ha.cameras || []).find(x => x.id === id)
  if (!l) return ''
  if (isCamera(l)) return camSettings(l)
  const cur = isCover(l) || isClimate(l) || isKitchen(l) ? '' : isMedia(l) ? mediaIconName(l) : lampIconName(l)
  const custom = S.settings.lightNames?.[l.id] || ''
  return `<header><h3>${safe(l.name)}</h3>${button('close', 'Sluiten', icon('close'))}</header>
 <form class="nameForm" data-lampname="${safe(l.id)}"><label for="lampName">Naam</label><div><input id="lampName" name="name" maxlength="40" autocomplete="off" enterkeyhint="done" value="${safe(custom || l.name)}" placeholder="${safe(l.haName || l.name)}">${button('savename:' + l.id, 'Naam bewaren', 'Bewaar', 'saveName', ui.busy ? 'disabled' : '')}</div>
 <small>In Home Assistant: ${safe(l.haName || l.name)}${custom ? ' <span class="nowrap">· ' + button('savename:' + l.id + ':reset', 'Naam uit Home Assistant terugzetten', 'Terugzetten', 'link') + '</span>' : ''}</small></form>
` + (S.ha.lights.some(x => x.id === l.id) || isKitchen(l) ? `<div class="box ctl"><div class="row">Tonen in Sage Home <button role="switch" class="switch" aria-label="${safe(l.name)} tonen in Sage Home" aria-checked="${!l.lampHidden}" data-action="hide:${safe(l.id)}"></button></div>${isKitchen(l) ? `<div class="row">Kaartgrootte<div class="seg csSeg" role="group" aria-label="Kaartgrootte">${[['small', 'Klein'], ['large', 'Groot']].map(([v, t]) => button('ksize:' + l.id + ':' + v, t, t, '', (ui.busy ? 'disabled ' : '') + 'aria-pressed="' + (kitchenSize(l) === v) + '"')).join('')}</div></div>` : ''}</div>` : '') + (isCover(l) || isClimate(l) || isKitchen(l) ? '' : ` <p class="muted">Kies een icoon</p><div class="symbols">` +
    Object.entries(isMedia(l) ? MEDIA_ICONS : LIGHT_ICONS).map(([k, v]) => button('seticon:' + l.id + ':' + k, v.label, v.svg + '<span>' + safe(v.label) + '</span>', '', 'aria-pressed="' + (cur === k) + '"' + (ui.busy ? ' disabled' : ''))).join('') +
    `</div>${button('seticon:' + l.id + ':', 'Standaard herstellen', 'Standaard herstellen', 'reset', ui.busy ? 'disabled' : '')}`)
}
// Onthoud per lamp de laatste positieve helderheid voor 'Zet aan'.
function rememberBri() {
  // Eigen lampnamen toepassen; de naam uit Home Assistant blijft in haName (o.a. voor de kamertekening).
  for (const l of S.ha.lights.concat(S.ha.media || [], S.ha.covers || [], S.ha.climates || [], S.ha.kitchen || [])) { if (l.haName === undefined) l.haName = l.name; l.name = S.settings.lightNames?.[l.id] || l.haName }
  ui.lastBri ||= {}
  for (const l of S.ha.lights) if (l.state === 'on' && l.brightness) ui.lastBri[l.id] = l.brightness
}
function sendLamp(id, v) {
  if (id.startsWith('media_player.')) return sendMedia(id, 'volume', v)
  const l = S.ha.lights.find(x => x.id === id)
  if (!l || lampGone(l)) return
  const body = v > 0 ? { entity_id: id, action: 'on', ...(l.dim ? { brightness: v } : {}) } : { entity_id: id, action: 'off' }
  return act('lamp', () => call('POST', '/api/light', body))
}
