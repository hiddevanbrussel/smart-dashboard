'use strict'
// Sage Home – Mediaspelers en muziek (Music Assistant). Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Mediaspelers ----------
// Iconen voor mediaspelers (kiesbaar per speler in Wijzig; standaard afgeleid uit naam en soort).
const MEDIA_ICONS = {
  HomePodMini: { label: "HomePod mini", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12.5\" r=\"8\"/><ellipse cx=\"12\" cy=\"7.3\" rx=\"4.3\" ry=\"1.5\"/></svg>" },
  HomePod: { label: "HomePod", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M6 6.5C6 4.6 8.7 3 12 3s6 1.6 6 3.5v11c0 1.9-2.7 3.5-6 3.5s-6-1.6-6-3.5z\"/><ellipse cx=\"12\" cy=\"6.5\" rx=\"3.6\" ry=\"1.3\"/></svg>" },
  Speaker: { label: "Speaker", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect width=\"16\" height=\"20\" x=\"4\" y=\"2\" rx=\"2\" /> <path d=\"M12 6h.01\" /> <circle cx=\"12\" cy=\"14\" r=\"4\" /> <path d=\"M12 14h.01\" /></svg>" },
  Soundbar: { label: "Soundbar", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"2\" y=\"9.5\" width=\"20\" height=\"6\" rx=\"3\"/><path d=\"M6.5 12.5h.01M10 12.5h.01M14 12.5h.01M17.5 12.5h.01\"/></svg>" },
  Tv: { label: "Tv", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m17 2-5 5-5-5\" /> <rect width=\"20\" height=\"15\" x=\"2\" y=\"7\" rx=\"2\" /></svg>" },
  AppleTv: { label: "Apple TV", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"4\" y=\"7\" width=\"16\" height=\"10\" rx=\"3.2\"/><path d=\"M8.5 20h7\"/></svg>" },
  Console: { label: "Spelcomputer", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><line x1=\"6\" x2=\"10\" y1=\"11\" y2=\"11\" /> <line x1=\"8\" x2=\"8\" y1=\"9\" y2=\"13\" /> <line x1=\"15\" x2=\"15.01\" y1=\"12\" y2=\"12\" /> <line x1=\"18\" x2=\"18.01\" y1=\"10\" y2=\"10\" /> <path d=\"M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258q-.01-.075-.017-.151A4 4 0 0 0 17.32 5\" /></svg>" },
  Radio: { label: "Radio", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M16.247 7.761a6 6 0 0 1 0 8.478\" /> <path d=\"M19.075 4.933a10 10 0 0 1 0 14.134\" /> <path d=\"M4.925 19.067a10 10 0 0 1 0-14.134\" /> <path d=\"M7.753 16.239a6 6 0 0 1 0-8.478\" /> <circle cx=\"12\" cy=\"12\" r=\"2\" /></svg>" },
  Cast: { label: "Cast", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6\" /> <path d=\"M2 12a9 9 0 0 1 8 8\" /> <path d=\"M2 16a5 5 0 0 1 4 4\" /> <line x1=\"2\" x2=\"2.01\" y1=\"20\" y2=\"20\" /></svg>" },
  Laptop: { label: "Laptop", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2z\" /> <path d=\"M20.054 15.987H3.946\" /></svg>" },
  Phone: { label: "Telefoon", svg: "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"6\" y=\"2\" width=\"12\" height=\"20\" rx=\"2\" ry=\"2\" /> <path d=\"M12 18h.01\" /></svg>" }
}
function defaultMediaIcon(m) {
  const s = (m.haName || m.name) + ' ' + m.id
  return /homepod.?mini/i.test(s) ? 'HomePodMini' : /homepod/i.test(s) ? 'HomePod' : /\batv|apple.?tv/i.test(s) ? 'AppleTv' : /playstation|ps5|xbox|switch/i.test(s) ? 'Console'
    : /soundbar|tv.?speaker|beam|\barc\b/i.test(s) ? 'Soundbar' : /radio/i.test(s) ? 'Radio' : /macbook|laptop/i.test(s) ? 'Laptop' : /iphone|phone|xiaomi|redmi/i.test(s) ? 'Phone'
    : /chromecast|\bcast\b/i.test(s) ? 'Cast' : m.kind === 'tv' ? 'Tv' : 'Speaker'
}
const mediaIconName = m => { const k = S.settings.lightIcons?.[m.id]; return MEDIA_ICONS[k] ? k : defaultMediaIcon(m) }
const mediaIcon = m => MEDIA_ICONS[mediaIconName(m)].svg
const MEDIA_SVG = {
  tv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="15" x="2" y="7" rx="2"/><path d="m17 2-5 5-5-5"/></svg>',
  speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="16" height="20" x="4" y="2" rx="2"/><path d="M12 6h.01"/><circle cx="12" cy="14" r="4"/><path d="M12 14h.01"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6 3 20 12 6 21Z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1.5"/><rect x="14" y="4" width="5" height="16" rx="1.5"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 20 9 12l10-8Z"/><path d="M5 19V5" fill="none"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 4 10 8-10 8Z"/><path d="M19 5v14" fill="none"/></svg>'
}
const mediaOn = m => isActive(m)
function mediaText(m) {
  if (lampGone(m)) return 'Onbeschikbaar'
  if (['off', 'standby'].includes(m.state)) return 'Uit'
  const what = m.title ? m.title + (m.artist ? ' – ' + m.artist : '') : m.app || m.source || ''
  if (m.state === 'playing') return what ? 'Speelt · ' + what : 'Speelt'
  if (m.state === 'paused') return what ? 'Pauze · ' + what : 'Pauze'
  return what || 'Aan'
}
// Tik op het icoon: aan/uit als de speler dat kan, anders afspelen/pauze.
const mediaQuick = m => m.can.on && m.can.off ? (mediaOn(m) ? 'off' : 'on') : m.can.pause || m.can.play ? 'play_pause' : null
function sendMedia(id, action, value) {
  const m = S.ha.media.find(x => x.id === id)
  if (!m || lampGone(m)) return
  return act('media', () => call('POST', '/api/media', { entity_id: id, action, value }))
}
// ---------- Muziek (Music Assistant, ontwerp 'Muziek en menu') ----------
// Eén gedeelde spelerstatus: de kaart op Thuis, de minispeler in de bibliotheek en de detailspeler tonen dezelfde
// (groeps)speler uit S.ha.media. Navigeren start of stopt nooit muziek; alleen expliciete knoppen sturen opdrachten.
ui.music = { player: store.get('musicPlayer', null), tab: 'foryou', rpages: 1, cache: {}, searching: false, q: '', results: null, seq: 0, status: null, statusAt: 0, pages: 1, timer: 0, busy: '' }
// Alle Music Assistant-spelers, ook als je ze onder Apparaten verbergt (daar verberg je vaak juist de MA-dubbelganger).
const maPlayers = () => (S?.ha.media || []).filter(m => m.ma)
// Speakers die je bij Muziek kunt kiezen (Meer → Muziek); alle MA-spelers min de uitgezette.
const musicChoice = () => maPlayers().filter(m => !(S.settings.musicHidden || []).includes(m.id))
function musicPlayer() {
  const list = musicChoice()
  if (!list.length) return null
  return list.find(m => m.id === ui.music.player) || list.find(m => m.state === 'playing') || list[0]
}
// Lid van een groep: toon de status van de hoofdspeler (eerste in group_members).
function musicSource(p) {
  if (p?.group?.length && p.group[0] !== p.id) return (S.ha.media || []).find(m => m.id === p.group[0]) || p
  return p
}
const musicRoom = m => m.area || m.name
// Naam op de speakerknop bovenaan: gekozen speaker, met +N als er meer in de groep spelen.
function musicSpkName() {
  const p = musicPlayer()
  if (!p) return 'Geen speaker'
  const n = (musicSource(p).group?.length || 1) - 1
  return (mInfo(p.id)?.maName || p.name) + (n > 0 ? ' +' + n : '')
}
function musicGroupLabel(p) {
  const ids = p.group?.length ? p.group : [p.id]
  return ids.map(id => (S.ha.media || []).find(x => x.id === id)).filter(Boolean).map(musicRoom).join(' + ')
}
const musicActive = p => !!p && ['playing', 'paused', 'buffering'].includes(p.state) && !!p.title
const MUSIC_EQ = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-3v13M9 18a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M21 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0"/></svg>'
const mCover = (src, cls) => src ? `<span class="${cls}" style="--img:url('${safe(src)}')"></span>` : `<span class="${cls} none">${MUSIC_EQ}</span>`
function musicCard(mini) {
  const p0 = musicPlayer()
  if (!p0) return mini ? '' : `<div class="musicCard">${button('go:music', 'Muziek: geen Music Assistant-speler gevonden', mCover(null, 'mcArt') + '<span class="mcText"><b>Muziek</b><small>Geen Music Assistant-speler gevonden</small></span>', 'mcOpen')}</div>`
  const p = musicSource(p0), active = musicActive(p), gone = lampGone(p), room = musicGroupLabel(p)
  const info = active ? `<b>${safe(p.title)}</b><small>${safe([p.artist, room].filter(Boolean).join(' · '))}</small>` : `<b>Kies muziek</b><small>${safe((gone ? 'Niet bereikbaar · ' : '') + room)}</small>`
  const open = active ? button('lamp:' + p.id, 'Speler openen, ' + p.title + (p.artist ? ' van ' + p.artist : '') + ', ' + room, mCover(p.art, 'mcArt') + `<span class="mcText">${info}</span>`, 'mcOpen')
    : button('go:music', 'Kies muziek, ' + room, mCover(null, 'mcArt') + `<span class="mcText">${info}</span>`, 'mcOpen')
  const pp = active && (p.can.pause || p.can.play) ? button('mcpp:' + p.id, p.state === 'playing' ? 'Pauzeren' : 'Afspelen', p.state === 'playing' ? MEDIA_SVG.pause : MEDIA_SVG.play, 'mcBtn', gone ? 'disabled' : '') : ''
  return `<div class="musicCard${mini ? ' mini' : ''}">${open}${pp}${button('go:music', 'Muziekbibliotheek openen', MUSIC_EQ, 'mcBtn')}</div>`
}
function musicStatus() {
  if (S?.ha.connected && now() - ui.music.statusAt > 600000) {
    ui.music.statusAt = now()
    call('GET', '/api/music').then(s => { ui.music.status = s; requestRender() }).catch(() => {})
  }
  return ui.music.status
}
// Spelerinfo (soort, merk/model, met wie samen kan spelen). Rechtstreeks uit MA als dat gekoppeld is.
function musicInfo(force) {
  const c = ui.music.pinfo
  if (S?.ha.connected && !ui.music.pinfoBusy && (force || !c || now() - c.at > 60000)) {
    ui.music.pinfoBusy = true
    call('GET', '/api/music/players').then(r => { ui.music.pinfo = { ...r, at: now(), by: Object.fromEntries((r.players || []).map(p => [p.id, p])) } }).catch(() => {}).finally(() => { ui.music.pinfoBusy = false; requestRender() })
  }
  return ui.music.pinfo
}
const mInfo = id => ui.music.pinfo?.by?.[id] || null
// Leesbare regel per speler: "Keuken · HomePod (AirPlay)"; dubbele delen vallen weg.
function musicLabel(m) {
  const i = mInfo(m.id), room = musicRoom(m), name = i?.maName || m.name
  return room + (name && name !== room ? ' · ' + name : '')
}
function musicKind(m) {
  const i = mInfo(m.id)
  if (!i) return ''
  // "Sonos · Sonos Era 100" → "Sonos · Era 100"
  const model = i.provider && i.model.toLowerCase().startsWith(i.provider.toLowerCase() + ' ') ? i.model.slice(i.provider.length + 1) : i.model
  return [i.provider, model].filter(Boolean).join(' · ')
}
const musicDirect = () => !!ui.music.status?.direct?.connected
// Bibliotheek ophalen met cache (5 min); oude gegevens blijven zichtbaar tijdens verversen.
// Beschikbare rijen (eigen + Music Assistant-startpagina) en de gekozen volgorde.
function musicRows() {
  const c = mFetch('rows', '/api/music/rows')
  return c.data?.rows || null
}
const musicRowKeys = () => Array.isArray(S.settings.musicRows) ? S.settings.musicRows : ['sage:recent', 'sage:playlists']
function mFetch(key, url) {
  const c = ui.music.cache[key]
  if (c && !c.loading && (c.data || c.err) && now() - c.at < 300000) return c
  if (!c?.loading && S?.ha.connected) {
    ui.music.cache[key] = { ...(c || {}), loading: true }
    call('GET', url).then(d => { ui.music.cache[key] = { data: d, at: now() } }).catch(e => { ui.music.cache[key] = { data: c?.data, err: e.message, at: now() } }).finally(requestRender)
  }
  return ui.music.cache[key] || {}
}
function mRow(it, dis) {
  const fav = musicDirect() ? button('mfav:' + it.uri, (it.fav ? 'Uit favorieten halen: ' : 'Aan favorieten toevoegen: ') + it.name, icon('star'), 'mAdd mFav' + (it.fav ? ' on' : ''), 'aria-pressed="' + it.fav + '"') : ''
  if (mOpens(it)) return `<li class="mRow">${button('mopen:' + it.uri, 'Openen: ' + it.name + (it.sub ? ', ' + it.sub : ''), mCover(it.img, 'mCov') + `<span class="mText"><b>${safe(it.name)}</b><small>${safe(it.sub)}</small></span>`, 'mMain')}${fav}</li>`
  return `<li class="mRow">${button('mplay:' + it.uri, 'Afspelen: ' + it.name + (it.sub ? ', ' + it.sub : ''), mCover(it.img, 'mCov') + `<span class="mText"><b>${safe(it.name)}</b><small>${safe(it.sub)}</small></span>`, 'mMain', dis)}${fav}${it.type === 'track' ? button('madd:' + it.uri, 'Toevoegen aan wachtrij: ' + it.name, icon('plus'), 'mAdd', dis) : ''}</li>`
}
const mOpens = it => it.type === 'playlist' || it.type === 'album'
function mCard(it, dis) {
  if (mOpens(it)) return button('mopen:' + it.uri, 'Openen: ' + it.name + (it.sub ? ', ' + it.sub : ''), mCover(it.img, 'mPl') + `<b>${safe(it.name)}</b>${it.sub ? `<small>${safe(it.sub)}</small>` : ''}`, 'mCard')
  return button('mplay:' + it.uri, 'Afspelen: ' + it.name, mCover(it.img, 'mPl') + `<b>${safe(it.name)}</b>${it.sub ? `<small>${safe(it.sub)}</small>` : ''}`, 'mCard', dis)
}
const M_TYPE = { track: 'Nummer', album: 'Album', playlist: 'Afspeellijst', artist: 'Artiest', radio: 'Radio', podcast: 'Podcast', audiobook: 'Luisterboek' }
function mTopCard(it, label, size, dis) {
  const inner = `<span class="mtImg"${it.img ? ` style="--img:url('${safe(it.img)}')"` : ''}></span><span class="mtText">${label ? `<em>${safe(label)}</em>` : ''}<small>${M_TYPE[it.type] || ''}</small><b>${safe(it.name)}</b>${it.sub ? `<span class="mtSub">${safe(it.sub)}</span>` : ''}</span>`
  const cls = 'mTopCard' + (size ? ' ' + size : '')
  return mOpens(it) ? button('mopen:' + it.uri, 'Openen: ' + it.name + (it.sub ? ', ' + it.sub : ''), inner, cls) : button('mplay:' + it.uri, 'Afspelen: ' + it.name, inner, cls, dis)
}
const mState = (c, what) => c.data ? '' : c.err ? `<p class="mNote" role="alert">${safe(c.err)}</p>` : `<p class="mNote" role="status">${what} laden…</p>`
function musicPage() {
  musicStatus(); musicInfo()
  const p0 = musicPlayer(), p = p0 && musicSource(p0), dis = !p0 || lampGone(p0) ? 'disabled' : ''
  const head = `<div class="lightsHead pageHead agHead"><h1>Muziek</h1>${musicChoice().length ? button('modal:mspeaker', 'Speaker kiezen, nu ' + (musicPlayer() ? musicGroupLabel(musicSource(musicPlayer())) || musicLabel(musicPlayer()) : 'geen'), icon('speaker') + `<span>${safe(musicSpkName())}</span>`, 'agBtn mSpkBtn mSpkPill') : ''}${button('musicsearch', ui.music.searching ? 'Zoeken sluiten' : 'Zoeken', ui.music.searching ? icon('close') : icon('search'), 'agBtn' + (ui.music.searching ? ' on' : ''), 'aria-pressed="' + ui.music.searching + '"')}</div>`
  const players = musicChoice()
  if (ui.music.open && players.length) return musicListPage(p0, dis)
  let html = ''
  if (!S.ha.connected) html += '<p class="warn">Home Assistant is niet verbonden.</p>'
  else if (!players.length) html += `<div class="agEmpty"><p>Er is geen Music Assistant-speler gevonden. Controleer de Music Assistant-integratie in Home Assistant.</p></div>`
  if (players.length && ui.music.searching) {
    html += `<label class="mSearch">${icon('search')}<input type="search" data-field="musicq" value="${safe(ui.music.q)}" placeholder="Nummers, artiesten, afspeellijsten, radio" aria-label="Zoeken in muziek" autocomplete="off" enterkeyhint="search"></label>`
    const r = ui.music.results
    if (ui.music.q.trim().length < 2) html += '<p class="mNote">Typ minstens twee tekens.</p>'
    else if (!r) html += '<p class="mNote" role="status">Zoeken…</p>'
    else if (r.err) html += `<p class="mNote" role="alert">${safe(r.err)}</p>`
    else {
      const sec = (t, list, card) => list?.length ? `<h3 class="mH">${t}</h3>` + (card ? `<div class="mGrid">${list.map(x => mCard(x, dis)).join('')}</div>` : `<ul class="mList">${list.map(x => mRow(x, dis)).join('')}</ul>`) : ''
      const out = sec('Nummers', r.tracks) + sec('Afspeellijsten', r.playlists, true) + sec('Albums', r.albums, true) + sec('Radio', r.radio, true) + sec('Artiesten', r.artists)
      html += out || '<p class="mNote">Niets gevonden.</p>'
    }
  } else if (players.length) {
    const tabs = [['foryou', 'Voor jou'], ['favs', 'Favorieten'], ['tracks', 'Nummers'], ['radio', 'Radio']]
    html += `<div class="mTabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-action="mtab:${k}" aria-selected="${ui.music.tab === k}">${l}</button>`).join('')}</div>`
    if (ui.music.tab === 'foryou') {
      // Rijen zoals gekozen in Meer → Muziek; standaard Recent afgespeeld en Afspeellijsten.
      const keys = musicRowKeys(), names = musicRows()
      // Topkeuzes voor jou (zoals Music Assistant): het eerste item van elke rij, met de rij als label. De eerste groot, de rest
      // klein in kolommen van twee ernaast; de rij schuift opzij zoals de andere kaartrijen.
      const picks = []
      for (const key of keys) {
        const c = ui.music.cache['row:' + key], it = c?.data?.items?.[0]
        if (!it || picks.some(p => p.it.uri === it.uri)) continue
        picks.push({ it, label: names?.find(r => r.key === key)?.name || (key === 'sage:recent' ? 'Recent afgespeeld' : key === 'sage:playlists' ? 'Afspeellijsten' : '') })
        if (picks.length === 7) break
      }
      if (picks.length >= 2) html += '<h3 class="mH">Topkeuzes voor jou</h3><div class="mTop">' + picks.map((p, i) => mTopCard(p.it, p.label, i === 0 ? 'big' : i === picks.length - 1 && i % 2 === 1 ? 'tall' : '', dis)).join('') + '</div>'
      for (const key of keys) {
        const c = mFetch('row:' + key, '/api/music/row?key=' + encodeURIComponent(key))
        const title = names?.find(r => r.key === key)?.name || (key === 'sage:recent' ? 'Recent afgespeeld' : key === 'sage:playlists' ? 'Afspeellijsten' : '')
        if (c.err && !c.data) continue
        if (c.data && !c.data.items.length) continue
        html += `<h3 class="mH">${safe(title || 'Muziek')}</h3>` + (mState(c, title || 'Muziek') || `<div class="mGrid">${c.data.items.map(x => mCard(x, dis)).join('')}</div>`)
      }
      if (!keys.length) html += '<p class="mNote">Kies onder Meer → Muziek welke rijen je hier wilt zien.</p>'
    } else if (ui.music.tab === 'favs') {
      const ft = mFetch('favt', '/api/music/library?type=track&favorite=1&order=name'), fp = mFetch('favp', '/api/music/library?type=playlist&favorite=1&order=name')
      if (fp.data?.items.length) html += '<h3 class="mH">Afspeellijsten</h3>' + `<div class="mGrid">${fp.data.items.map(x => mCard(x, dis)).join('')}</div>`
      html += '<h3 class="mH">Nummers</h3>' + (mState(ft, 'Favorieten') || (ft.data.items.length ? `<ul class="mList">${ft.data.items.map(x => mRow(x, dis)).join('')}</ul>` : '<p class="mNote">Nog geen favoriete nummers in Music Assistant.</p>'))
    } else if (ui.music.tab === 'radio') {
      // Radiozenders uit de bibliotheek van Music Assistant (bijvoorbeeld via TuneIn of Radio Browser); tik = direct afspelen.
      const fr = mFetch('favr', '/api/music/library?type=radio&favorite=1&order=name')
      let all = [], more = false, state = ''
      for (let i = 0; i < ui.music.rpages; i++) {
        const c = mFetch('radio' + i, '/api/music/library?type=radio&order=name&offset=' + i * 40)
        if (!c.data) { state = mState(c, 'Zenders'); break }
        all = all.concat(c.data.items); more = c.data.more
      }
      const favs = fr.data?.items || [], favSet = new Set(favs.map(x => x.uri)), rest = all.filter(x => !favSet.has(x.uri))
      const grid = list => `<div class="mGrid">${list.map(x => mCard(x, dis)).join('')}</div>`
      if (favs.length) html += '<h3 class="mH">Favoriete zenders</h3>' + grid(favs)
      if (rest.length) html += `<h3 class="mH">${favs.length ? 'Alle zenders' : 'Zenders'}</h3>` + grid(rest)
      if (!favs.length && !all.length) html += state || '<p class="mNote">Nog geen radiozenders in je bibliotheek. Voeg ze toe in Music Assistant, bijvoorbeeld via TuneIn of Radio Browser.</p>'
      else if (state) html += state
      if (more && !state) html += button('mmoreradio', 'Meer zenders laden', 'Meer laden', 'link mMore')
    } else {
      let all = [], more = false, state = ''
      for (let i = 0; i < ui.music.pages; i++) {
        const c = mFetch('tracks' + i, '/api/music/library?type=track&order=name&offset=' + i * 40)
        if (!c.data) { state = mState(c, 'Nummers'); break }
        all = all.concat(c.data.items); more = c.data.more
      }
      html += '<h3 class="mH">Nummers</h3>' + (all.length ? `<ul class="mList">${all.map(x => mRow(x, dis)).join('')}</ul>` : state || '<p class="mNote">Geen nummers in je bibliotheek.</p>')
      if (all.length && state) html += state
      if (more && !state) html += button('mmore', 'Meer nummers laden', 'Meer laden', 'link mMore')
    }
  }
  // Minispeler boven de menubalk; verborgen zodra een detailweergave of venster open is.
  const mini = p && musicActive(p) && !ui.modal ? `<div class="mMini">${musicCard(true)}</div>` : ''
  return `<div class="phone lightsPage agendaPage musicPage hasnav${mini ? ' hasMini' : ''}"><div ${ui.modal ? 'inert' : ''}><div class="scroll">${head}${banner()}${html}</div>${mini}${nav('music')}</div>${overlay()}</div>`
}
// Inhoud van een afspeellijst of album: grote hoes, afspelen, en de nummers; tik op een nummer = vanaf daar afspelen.
function musicListPage(p0, dis) {
  const uri = ui.music.open, host = p0 && musicSource(p0)
  const c = mFetch('items:' + uri, '/api/music/items?uri=' + encodeURIComponent(uri) + '&player=' + encodeURIComponent(host?.id || ''))
  // Hoes: die van de lijst zelf, anders die van de kaart waarop je tikte (MA geeft niet altijd een hoes bij de lijst).
  const known = musicItem(uri), it = c.data?.item ? { ...c.data.item, sub: c.data.item.sub || known?.sub || '' } : known || { uri, name: 'Afspeellijst', sub: '' }
  // Meerdere lagen: lukt de eerste hoes niet, dan is de volgende eronder zichtbaar.
  const pics = [...new Set([c.data?.item?.img, known?.img, ...(c.data?.tracks || []).map(t => t.img)].filter(Boolean))].slice(0, 3)
  const cover = pics.length ? `<span class="mHeroCov" style="--imgs:${pics.map(u => `url('${safe(u)}')`).join(', ')}"></span>` : mCover(null, 'mHeroCov')
  const tracks = c.data?.tracks || [], secs = tracks.reduce((n, t) => n + (t.dur || 0), 0)
  const len = s => s >= 3600 ? Math.floor(s / 3600) + ' u ' + Math.round(s % 3600 / 60) + ' min' : Math.round(s / 60) + ' min'
  const meta = [tracks.length ? tracks.length + (tracks.length === 1 ? ' nummer' : ' nummers') : '', secs ? len(secs) : ''].filter(Boolean).join(' · ')
  const head = `<div class="lightsHead pageHead agHead">${button('mclose', 'Terug naar muziek', icon('chevl'), 'agBtn')}<h1 class="mListTitle">${it.type === 'album' ? 'Album' : 'Afspeellijst'}</h1></div>`
  let html = `<div class="mHero">${cover}<h2>${safe(it.name)}</h2>${it.sub ? `<p class="mHeroSub">${safe(it.sub)}</p>` : ''}${meta ? `<small class="mHeroMeta">${meta}</small>` : ''}
 <div class="mHeroBtns">${button('mlist:play', 'Afspelen: ' + it.name, icon('play') + 'Afspelen', 'mBig go', dis)}${button('mlist:shuffle', 'Willekeurig afspelen: ' + it.name, '<span aria-hidden="true">' + MPI.shuffle + '</span>', 'mBig mRound', dis)}${button('mlpnext:' + uri, 'Speel hierna: ' + it.name, icon('listmusic'), 'mBig mRound', dis)}</div></div>`
  if (!c.data) html += mState(c, 'Nummers')
  else if (!tracks.length) html += '<p class="mNote">Deze lijst is leeg.</p>'
  else html += `<ol class="mList mTracks">${tracks.map((t, i) => `<li class="mRow">${button('mfrom:' + i, 'Afspelen vanaf ' + t.name + (t.sub ? ', ' + t.sub : ''), `<span class="mNr">${i + 1}</span><span class="mText"><b>${safe(t.name)}</b><small>${safe([t.sub, t.dur ? mmss(t.dur) : ''].filter(Boolean).join(' · '))}</small></span>`, 'mMain', dis)}${button('madd:' + t.uri, 'Toevoegen aan wachtrij: ' + t.name, icon('plus'), 'mAdd', dis)}</li>`).join('')}</ol>`
  const mini = p0 && musicActive(musicSource(p0)) && !ui.modal ? `<div class="mMini">${musicCard(true)}</div>` : ''
  return `<div class="phone lightsPage agendaPage musicPage hasnav${mini ? ' hasMini' : ''}"><div ${ui.modal ? 'inert' : ''}><div class="scroll">${head}${banner()}${html}</div>${mini}${nav('music')}</div>${overlay()}</div>`
}
function musicSearch() {
  const q = ui.music.q.trim(), seq = ++ui.music.seq
  ui.music.results = null
  if (q.length < 2) return render()
  render()
  call('GET', '/api/music/search?q=' + encodeURIComponent(q))
    .then(r => { if (seq === ui.music.seq) ui.music.results = r })
    .catch(e => { if (seq === ui.music.seq) ui.music.results = { err: e.message } })
    .finally(() => { if (seq === ui.music.seq && ui.page === 'music') render() })
}
function musicPlay(uri, enqueue, start, shuffle) {
  const p0 = musicPlayer()
  if (!p0 || lampGone(p0)) return toast('Geen speler beschikbaar', 'error')
  const host = musicSource(p0)
  return call('POST', '/api/music', { action: 'play', player: host.id, uri, enqueue, ...(start ? { start } : {}), ...(typeof shuffle === 'boolean' ? { shuffle } : {}) })
    .then(() => { if (enqueue === 'add') toast('Achteraan de wachtrij gezet'); else if (enqueue === 'next') toast('Speelt hierna'); mp.qKey = '' })
    .catch(e => toast(e.message, 'error'))
}
// Lang drukken op een nummer, album of afspeellijst: keuzemenu (nu, hierna, achteraan, ster).
const musicItem = uri => Object.values(ui.music.cache).flatMap(c => c?.data?.items || []).concat(...['tracks', 'playlists', 'albums', 'artists'].map(k => ui.music.results?.[k] || [])).find(x => x.uri === uri)
function musicItemSheet(uri) {
  const it = musicItem(uri) || { uri, name: 'Muziek', sub: '' }
  const opt = (a, ic, label) => button(a + ':' + uri, label + ': ' + it.name, icon(ic) + `<div>${label}</div>`, 'choice', ui.busy ? 'disabled' : '')
  return `<header>${mCover(it.img, 'mCov')}<h3 class="mSheetTitle">${safe(it.name)}${it.sub ? `<small>${safe(it.sub)}</small>` : ''}</h3>${button('close', 'Sluiten', icon('close'))}</header>`
    + opt('mlpplay', 'play', 'Nu afspelen') + opt('mlpnext', 'listmusic', 'Speel hierna') + opt('mlpadd', 'plus', 'Achteraan de wachtrij')
    + (musicDirect() ? opt('mlpfav', 'star', it.fav ? 'Uit favorieten' : 'Aan favorieten toevoegen') : '')
}
// Speaker kiezen (knop naast zoeken): alleen de kiesbare speakers; de keuze geldt voor afspelen en de minispeler.
function musicSpeakerSheet() {
  musicInfo()
  const cur = musicPlayer()
  return `<header><h3>Speel af op</h3>${button('close', 'Sluiten', icon('close'))}</header>` + musicChoice().map(m => {
    const on = cur?.id === m.id, p = musicSource(m), sub = [lampGone(m) ? 'Niet bereikbaar' : musicActive(p) ? 'Speelt ' + p.title : '', musicKind(m)].filter(Boolean).join(' · ')
    return button('mspkset:' + m.id, musicLabel(m) + (sub ? ', ' + sub : '') + (on ? ', gekozen' : ''), icon('speaker') + `<div>${safe(musicLabel(m))}${sub ? `<small>${safe(sub)}</small>` : ''}</div>` + (on ? icon('check') : ''), 'choice mRoom' + (on ? ' picked' : ''), 'aria-pressed="' + on + '"')
  }).join('')
}
// Kamers kiezen: alleen spelers die groeperen ondersteunen; de hoofdspeler blijft. Elke tik is één opdracht.
function musicRoomsSheet() {
  const host = (S.ha.media || []).find(m => m.id === ui.modal.id)
  if (!host) return `<header><h3>Speel af in</h3>${button('close', 'Sluiten', icon('close'))}</header><p>Deze speler bestaat niet meer.</p>`
  const members = host.group?.length ? host.group : [host.id]
  musicInfo()
  const hi = mInfo(host.id)
  const rows = maPlayers().filter(m => m.id === host.id || members.includes(m.id) || !(S.settings.musicHidden || []).includes(m.id)).map(m => {
    const isHost = m.id === host.id, on = members.includes(m.id), kind = musicKind(m)
    const other = hi && !hi.with.includes(m.id) && host.canGroup && m.canGroup && !lampGone(m)
    const can = host.canGroup && m.canGroup && !lampGone(m) && !other
    const label = musicLabel(m)
    const why = isHost ? 'Hoofdspeler' : lampGone(m) ? 'Niet bereikbaar' : !m.canGroup ? 'Kan niet meespelen' : other ? 'Kan niet samen met ' + (hi.provider || 'deze speler') : ''
    const sub = [why, kind].filter(Boolean).join(' · ')
    return button(isHost ? 'noop' : 'mjoin:' + m.id, label + (kind ? ', ' + kind : '') + (isHost ? ', hoofdspeler' : on ? ', speelt mee. Tik om te stoppen' : can ? ', tik om mee te laten spelen' : ', ' + why.toLowerCase()),
      icon('speaker') + `<div>${safe(label)}${sub ? `<small>${safe(sub)}</small>` : ''}</div>` + (on ? icon('check') : can ? icon('plus') : ''), 'choice mRoom' + (on ? ' picked' : ''), (isHost || (!can && !on) || ui.music.busy ? 'disabled ' : '') + 'aria-pressed="' + on + '"')
  }).join('')
  return `<header><h3>Speel af in</h3>${button('mroomsdone:' + host.id, 'Klaar', 'Klaar', 'link')}</header><p>${host.canGroup ? 'Kies één of meer kamers. Het volume per kamer blijft zoals het is.' : 'Deze speler kan geen kamers samenvoegen.'}</p>${rows}`
}
