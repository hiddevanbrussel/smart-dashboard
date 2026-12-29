'use strict'
// Sage Home – Camera's, cameradetail en aanbellen. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Camera's (Apparaten) ----------
// Klein (standaard): icoon, naam, status. Groot: twee kolommen met een stilstaand beeld dat elke 30 s wordt ververst,
// alleen zolang de kaart zichtbaar is, de pagina zichtbaar is en er geen detail open staat. Beelden lopen via de eigen
// server (/api/camera/snap en /api/camera/live) en staan alleen in het geheugen (object-URL's); niets in opslag of logs.
const CAM_SVG = (d, w = 1.85) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
// cctv = Lucide 'cctv' (lucide-static 1.96, ISC).
const CAM_ICON = { cctv: CAM_SVG('M16.75 12h3.632a1 1 0 0 1 .894 1.447l-2.034 4.069a1 1 0 0 1-1.708.134l-2.124-2.97M17.106 9.053a1 1 0 0 1 .447 1.341l-3.106 6.211a1 1 0 0 1-1.342.447L3.61 12.3a2.92 2.92 0 0 1-1.3-3.91L3.69 5.6a2.92 2.92 0 0 1 3.92-1.3zM2 19h3.76a2 2 0 0 0 1.8-1.1L9 15M2 21v-4M7 9h.01'), video: CAM_SVG('M2 5h14v14H2zM16 10l6-4v12l-6-4Z'), expand: CAM_SVG('M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6'), snap: CAM_SVG('M2 7h5l2-3h6l2 3h5v13H2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0'), run: CAM_SVG('M13 4a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M5 21l4-6 3 2 1-5-4-1-3 3M12 12l4 2 3-1M9 15l-1-4'), bell: CAM_SVG('M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0') }
const camSize = (c, draft) => kkSizeFor(c, draft || S.settings.cardSizes || {})
const sizeDevices = () => (S.ha.kitchen || []).concat(S.ha.cameras || [])
const cams = { snaps: new Map(), io: null, seen: new Set(), timer: 0 }
const camTime = t => new Intl.DateTimeFormat(LOC, { timeZone: agZone(), hour: '2-digit', minute: '2-digit' }).format(new Date(t))
// Status: alleen groen bij een bekende, werkende toestand; beweging alleen met een gekoppelde sensor.
function camStatus(c) {
  if (!c.online) return { text: 'Offline', tone: 'off' }
  if (c.motion?.state === 'on') return { text: 'Beweging', tone: 'warn' }
  if (['idle', 'streaming', 'recording'].includes(c.state)) return { text: c.state === 'recording' ? 'Neemt op' : 'Online', tone: 'ok' }
  return { text: 'Status onbekend', tone: 'muted' }
}
function camTile(c, { edit = false, preview = false, draft = null } = {}) {
  const size = camSize(c, draft), st = camStatus(c)
  const act = edit ? 'lampicon:' + c.id : 'camera:' + c.id
  const wrap = (cls, inner, label) => preview ? `<div class="${cls}" aria-hidden="true">${inner}</div>` : button(act, label, inner, cls, 'aria-haspopup="dialog"')
  if (size === 'large') {
    const x = cams.snaps.get(c.id)
    const age = !c.online ? 'Offline' : x?.at ? 'Opgehaald ' + camTime(x.at) : 'Beeld laden…'
    return `<div class="lightTile camera large" data-lamp="${safe(c.id)}" data-online="${c.online}">` +
      wrap('camOpen', `<span class="camImg" data-cam="${safe(c.id)}"><img alt=""></span><span class="camAge">${safe(edit ? 'Naam wijzigen' : age)}</span><span class="camCap">${CAM_ICON.video}<b>${safe(c.name)}</b></span><span class="camExp">${CAM_ICON.expand}</span>`, (edit ? 'Naam wijzigen, ' : '') + c.name + ', ' + age + '. Beeld openen') +
      (preview || edit ? '' : `<div class="camFail" data-camfail="${safe(c.id)}" hidden><span>Geen beeld</span>${button('camretry:' + c.id, 'Opnieuw proberen, ' + c.name, 'Opnieuw proberen', 'camRetry')}</div>`) + '</div>'
  }
  return `<div class="lightTile camera" data-lamp="${safe(c.id)}" data-online="${c.online}">` +
    (preview ? `<span class="tileToggle" aria-hidden="true">${CAM_ICON.cctv}</span>` : button(act, '', CAM_ICON.cctv, 'tileToggle', 'tabindex="-1" aria-hidden="true"')) +
    wrap('tileOpen', `<span><b>${safe(c.name)}</b><small data-tone="${st.tone}">${st.tone === 'ok' ? '<span class="camDot" aria-hidden="true"></span>' : ''}${safe(edit ? 'Naam wijzigen' : st.text)}</small></span>`, (edit ? 'Naam wijzigen, ' : '') + c.name + ', ' + st.text) + '</div>'
}
// Na elke weergave: beelden terugzetten en zichtbare grote kaarten volgen.
function syncCams() {
  const slots = [...main.querySelectorAll('.camImg[data-cam]')]
  if (!cams.io) cams.io = new IntersectionObserver(es => { for (const e of es) e.isIntersecting ? cams.seen.add(e.target.dataset.cam) : cams.seen.delete(e.target.dataset.cam); camPump() })
  cams.io.disconnect(); cams.seen.clear()
  for (const el of slots) { camPaint(el.dataset.cam); cams.io.observe(el) }
  if (!slots.length) clearInterval(cams.timer), cams.timer = 0
  else if (!cams.timer) cams.timer = setInterval(camPump, 1000)
}
function camPaint(id) {
  const x = cams.snaps.get(id), img = main.querySelector(`.camImg[data-cam="${CSS.escape(id)}"] img`), fail = main.querySelector(`[data-camfail="${CSS.escape(id)}"]`)
  if (img && x?.url && img.getAttribute('src') !== x.url) img.src = x.url
  if (img) img.closest('.camImg').classList.toggle('has', !!x?.url)
  if (fail) fail.hidden = !x?.err
  const age = img?.closest('.lightTile')?.querySelector('.camAge'), c = (S.ha.cameras || []).find(k => k.id === id)
  if (age && c?.online && x?.at && !ui.lightEdit) age.textContent = 'Opgehaald ' + camTime(x.at)
}
const camWanted = () => ui.page === 'lights' && !document.hidden && ui.modal?.type !== 'camera'
function camPump() {
  if (!camWanted()) return
  for (const id of cams.seen) {
    const c = (S.ha.cameras || []).find(k => k.id === id), x = cams.snaps.get(id)
    if (!c || !c.online || x?.busy || x?.err) continue
    if (!x?.at || Date.now() - x.at >= 30000) camFetch(id)
  }
}
async function camFetch(id) {
  const x = cams.snaps.get(id) || {}
  if (x.busy) return // nooit twee aanvragen tegelijk voor dezelfde camera
  x.busy = true; cams.snaps.set(id, x)
  try {
    const r = await fetch('/api/camera/snap?e=' + encodeURIComponent(id), { cache: 'no-store', credentials: 'same-origin' })
    if (!r.ok) throw Error()
    const blob = await r.blob(), url = URL.createObjectURL(blob)
    if (x.url) URL.revokeObjectURL(x.url)
    Object.assign(x, { url, at: Number(r.headers.get('X-Image-At')) || Date.now(), err: false, blob })
  } catch { x.err = true; x.at = Date.now() }
  x.busy = false
  if (cams.snaps.get(id) === x) camPaint(id)
}
// Camera verdwenen of niet meer toegankelijk: het beeld gaat weg.
function camForget() {
  const ok = new Set((S?.ha?.cameras || []).filter(c => !c.hidden).map(c => c.id))
  for (const [id, x] of cams.snaps) if (!ok.has(id)) { if (x.url) URL.revokeObjectURL(x.url); cams.snaps.delete(id) }
  if (live.id && !ok.has(live.id)) camLiveStop()
}
function camClear() {
  for (const x of cams.snaps.values()) if (x.url) URL.revokeObjectURL(x.url)
  cams.snaps.clear(); camLiveStop(); bellHide()
}
document.addEventListener('visibilitychange', () => { if (document.hidden) camLiveStop(); else { camPump(); if (ui.modal?.type === 'camera') render() } })

// ---------- Cameradetail ----------
// Paneel van onderen (mobiel) of dialoog (tablet). Live via MJPEG door de eigen server (zonder geluid; die bron heeft
// geen audio, dus geen geluidsknop en geen terugspreken). Geen live beeld: een foto met tijdstip. Sluiten stopt alles.
const live = { id: null, el: null, img: null, playing: false, timer: 0, photo: null }
function cameraControls(id) {
  const c = (S.ha.cameras || []).find(x => x.id === id)
  if (!c) return `<div class="controls camCtl" role="dialog" aria-modal="true" aria-label="Camera">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail"><p class="notice">Deze camera is niet meer beschikbaar.</p></div></div>`
  const mot = c.motion, can = !!document.fullscreenEnabled || !!document.webkitFullscreenEnabled
  const motion = mot ? `<div class="camMotion">${CAM_ICON.run}<span>Laatste beweging</span><b>${mot.state === 'on' ? 'Nu' : mot.at ? safe(camTime(mot.at)) : '—'}</b></div>` : ''
  return `<div class="controls camCtl" role="dialog" aria-modal="true" aria-labelledby="camname">${button('close', 'Sluiten', '', 'dismiss grab')}<div class="detail">
<div class="camHead"><div><small>${safe(c.area || 'Overig')}</small><h3 id="camname">${safe(c.name)}</h3></div></div>
<div class="camStageSlot" data-stage="${safe(c.id)}"></div>
<div class="camActs">${can && c.online ? button('camfull', 'Vergroten', `<span class="camBtn">${CAM_ICON.expand}</span><small>Vergroten</small>`, 'camAct') : ''}${c.online ? button('camshot:' + c.id, 'Momentopname bewaren', `<span class="camBtn">${CAM_ICON.snap}</span><small>Momentopname</small>`, 'camAct', ui.busy ? 'disabled' : '') : ''}</div>
${motion}${c.online ? '' : '<p class="warn" role="status">De camera is offline.</p>'}</div></div>`
}
function syncCamLive() {
  const slot = main.querySelector('.camStageSlot')
  const id = ui.modal?.type === 'camera' ? ui.modal.id : null
  if (!slot || !id) { if (live.id) camLiveStop(); return }
  const c = (S.ha.cameras || []).find(x => x.id === id)
  if (live.id !== id) { camLiveStop(); camLiveStart(c) }
  slot.replaceWith(live.el)
}
function camLiveStart(c) {
  live.id = c?.id || null
  const el = document.createElement('div'); el.className = 'camStage'
  el.innerHTML = '<img alt=""><span class="camBadge" hidden></span><p class="camNo" hidden><span>Geen beeld</span></p>'
  live.el = el; live.img = el.querySelector('img'); live.playing = false
  const badge = el.querySelector('.camBadge'), no = el.querySelector('.camNo')
  const photo = async () => {
    if (live.el !== el) return
    clearTimeout(live.timer); live.img.onload = live.img.onerror = null; live.img.removeAttribute('src')
    try {
      const r = await fetch('/api/camera/snap?e=' + encodeURIComponent(c.id), { cache: 'no-store' })
      if (!r.ok || live.el !== el) throw Error()
      const url = URL.createObjectURL(await r.blob()); if (live.photo) URL.revokeObjectURL(live.photo); live.photo = url
      live.img.src = url; badge.hidden = false; badge.className = 'camBadge photo'; badge.textContent = 'Foto ' + camTime(Number(r.headers.get('X-Image-At')) || Date.now())
    } catch { if (live.el === el) { no.hidden = false; badge.hidden = true; if (!no.querySelector('button')) { const b = document.createElement('button'); b.className = 'camRetry'; b.textContent = 'Opnieuw proberen'; b.onclick = () => { no.hidden = true; c.stream ? stream() : photo() }; no.append(b); trDom(no) } } }
  }
  const stream = () => {
    if (live.el !== el || document.hidden) return
    live.img.onload = () => { if (live.el !== el) return; clearTimeout(live.timer); live.playing = true; badge.hidden = false; badge.className = 'camBadge live'; badge.textContent = 'Live'; trDom(badge) }
    live.img.onerror = () => { if (live.el === el) photo() }
    live.img.src = '/api/camera/live?e=' + encodeURIComponent(c.id)
    live.timer = setTimeout(() => { if (!live.playing) photo() }, 12000) // vertraagde of hangende stream: foto
  }
  if (!c?.online) { no.hidden = false; return }
  c.stream ? stream() : photo()
}
// Stoppen = de afbeelding loskoppelen; de browser breekt de stream dan af en de server stopt de verbinding met Home Assistant.
function camLiveStop() {
  clearTimeout(live.timer)
  if (live.img) { live.img.onload = live.img.onerror = null; live.img.removeAttribute('src'); live.img.src = 'data:,' }
  if (live.photo) URL.revokeObjectURL(live.photo)
  live.el?.remove()
  Object.assign(live, { id: null, el: null, img: null, playing: false, photo: null })
}
async function camShot(id) {
  const c = (S.ha.cameras || []).find(x => x.id === id)
  if (!c) return
  try {
    const r = await fetch('/api/camera/snap?e=' + encodeURIComponent(id), { cache: 'no-store' })
    if (!r.ok) throw Error()
    const url = URL.createObjectURL(await r.blob()), a = document.createElement('a')
    const d = new Date(Number(r.headers.get('X-Image-At')) || Date.now()), p = n => String(n).padStart(2, '0')
    a.href = url; a.download = `${c.name.replace(/[^\w\- ]+/g, '').trim() || 'camera'} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}.jpg`
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000)
    toast('Momentopname bewaard')
  } catch { toast('Geen beeld voor een momentopname', 'error') }
}
// Instellingen per camera (Wijzig → camera): naam, tonen, formaat, deurbel en beweging; melding en foto per scherm.
function camSettings(c) {
  const cfg = S.settings.cameras?.[c.id] || {}, p = bellPrefs()
  const opt = (cur, none) => `<option value="">${none}</option>` + c.sensors.map(x => `<option value="${safe(x.id)}" ${x.id === cur ? 'selected' : ''}>${safe(x.name)}</option>`).join('')
  const sw = (k, label, on, dis) => `<div class="row">${label}<button role="switch" class="switch" aria-label="${safe(label)}" aria-checked="${on}" data-action="bellpref:${safe(c.id)}:${k}" ${dis ? 'disabled' : ''}></button></div>`
  return `<header><h3>${safe(c.name)}</h3>${button('close', 'Sluiten', icon('close'))}</header>
<div class="box ctl"><div class="row">Tonen in Sage Home <button role="switch" class="switch" aria-label="${safe(c.name)} tonen in Sage Home" aria-checked="${!c.lampHidden}" data-action="hide:${safe(c.id)}"></button></div>
<div class="row">Kaartgrootte<div class="seg csSeg" role="group" aria-label="Kaartgrootte">${[['small', 'Klein'], ['large', 'Groot']].map(([v, t]) => button('ksize:' + c.id + ':' + v, t, t, '', (ui.busy ? 'disabled ' : '') + 'aria-pressed="' + (camSize(c) === v) + '"')).join('')}</div></div></div>
<h4>Aanbellen en beweging</h4><div class="box ctl camCfg">
<label class="row selectRow"><span>Deurbel</span><select data-camcfg="${safe(c.id)}:bell" ${ui.busy ? 'disabled' : ''}>${opt(cfg.bell, 'Geen')}</select></label>
<label class="row selectRow"><span>Beweging</span><select data-camcfg="${safe(c.id)}:motion" ${ui.busy ? 'disabled' : ''}>${opt(cfg.motion, 'Geen')}</select></label></div>
<h4>Dit scherm</h4><div class="box ctl">${sw('on', 'Melding bij aanbellen', !!p.on?.[c.id], !cfg.bell)}${sw('photo', 'Foto in de melding', !!p.photo?.[c.id], !cfg.bell || !p.on?.[c.id])}</div>
<p class="muted favHint">${cfg.bell ? 'De melding verschijnt alleen op dit scherm, op Thuis of in de rustmodus, en verdwijnt na 15 seconden.' : 'Kies eerst welke sensor aanbellen meldt.'}</p>`
}

// ---------- Aanbellen ----------
// Per scherm (localStorage, standaard uit): een tijdelijke melding met naam en optioneel foto op Thuis of in de rustmodus.
// Geen geluid, microfoon, video of navigatie. Opnieuw bellen vernieuwt dezelfde melding; na 15 s weg.
const bellPrefs = () => { try { const p = JSON.parse(localStorage.getItem('sage-bell') || '{}'); return p && typeof p === 'object' ? p : {} } catch { return {} } }
const bellSave = p => { try { localStorage.setItem('sage-bell', JSON.stringify({ on: p.on || {}, photo: p.photo || {} })) } catch {} }
function bellTick() {
  const prev = ui.bellPrev || {}, next = {}, catchup = ui.bellCatchup
  ui.bellCatchup = false
  for (const c of S.ha.cameras || []) {
    if (!c.bell || c.hidden) continue
    const st = c.bell.id.startsWith('event.') ? String(c.bell.at || '') : c.bell.state
    next[c.id] = st
    const was = prev[c.id]
    const rang = c.bell.id.startsWith('event.') ? was !== undefined && st && st !== was : was === 'off' && st === 'on'
    if (rang && !catchup) bellRing(c)
  }
  ui.bellPrev = next
}
function bellRing(c) {
  const p = bellPrefs()
  if (!p.on?.[c.id] || ui.page !== 'home') return
  const same = ui.bell?.id === c.id
  if (!same) bellHide()
  ui.bell = { id: c.id, at: now(), img: same ? ui.bell.img : null }
  clearTimeout(bellRing.t); bellRing.t = setTimeout(() => { bellHide(); render() }, 15000)
  if (p.photo?.[c.id]) fetch('/api/camera/snap?e=' + encodeURIComponent(c.id), { cache: 'no-store' }).then(r => r.ok ? r.blob() : null).then(b => {
    if (!b || ui.bell?.id !== c.id) return
    if (ui.bell.img) URL.revokeObjectURL(ui.bell.img)
    ui.bell.img = URL.createObjectURL(b); render()
  }).catch(() => {})
  render()
}
function bellHide() {
  clearTimeout(bellRing.t)
  if (ui.bell?.img) URL.revokeObjectURL(ui.bell.img)
  ui.bell = null
}
function bellNote() {
  const b = ui.bell, c = b && (S.ha.cameras || []).find(x => x.id === b.id)
  if (!c) return ''
  return `<div class="bellNote" role="status">${b.img ? `<img alt="" src="${b.img}">` : `<span class="bellIco">${CAM_ICON.bell}</span>`}<div class="bellText"><b>Er wordt aangebeld</b><small>${safe(c.name)} · ${safe(camTime(b.at))}</small></div>${button('bellopen', 'Beeld van ' + c.name + ' openen', 'Bekijken', 'bellOpen')}${button('bellclose', 'Melding sluiten', icon('close'), 'bellX')}</div>`
}
