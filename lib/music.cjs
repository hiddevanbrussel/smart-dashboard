'use strict'
// Music Assistant via de bestaande Home Assistant-verbinding. Alleen MA-spelers (platform music_assistant).
// Lezen: get_library, search, get_queue (return_response). Schrijven alleen na een expliciete opdracht van de app.
// Afbeeldingen uit MA-resultaten gaan via een eigen proxy die alleen eerder gemelde adressen ophaalt (geen open proxy).
const crypto = require('node:crypto')
const { MaDirect, providerName } = require('./ma.cjs')

const URI = /^[a-z][a-z0-9_+.-]{0,30}:\/\/[^\s<>"]{1,400}$/i
const TYPES = ['track', 'playlist', 'album', 'artist', 'radio']
const fail = (status, message) => Object.assign(new Error(message), { status })

class Music {
  constructor(ha, settings, log = console, direct = null) {
    this.ha = ha
    this.settings = settings
    this.log = log
    this.imgs = new Map()
    // Optioneel: rechtstreeks naar de MA-server voor spelerinfo, groeperen, favorieten en wachtrij bewerken.
    this.direct = direct && direct.configured ? direct : null
  }

  // Alle MA-spelers; verbergen onder Apparaten geldt niet voor muziek.
  speakers() {
    const s = this.settings()
    return this.ha.media(s.hiddenLights, s.hiddenAreas, s.shownMedia).filter(m => m.ma)
  }
  speaker(id) {
    if (typeof id !== 'string' || !/^media_player\.[a-z0-9_]+$/.test(id)) throw fail(400, 'Ongeldige speler')
    const p = this.speakers().find(m => m.id === id)
    if (!p) throw fail(404, 'Geen Music Assistant-speler')
    return p
  }

  async entries() {
    const list = await this.ha.send({ type: 'config_entries/get', domain: 'music_assistant' })
    return (Array.isArray(list) ? list : []).filter(e => e.domain === 'music_assistant' && e.state === 'loaded').map(e => ({ id: e.entry_id, title: e.title || 'Music Assistant' }))
  }
  // Bij één installatie die; bij meerdere de keuze uit de instellingen.
  async entry() {
    const list = await this.entries(), want = this.settings().musicEntry
    if (want && list.some(e => e.id === want)) return want
    if (list.length === 1) return list[0].id
    if (!list.length) throw fail(404, 'Music Assistant is niet gevonden in Home Assistant')
    throw fail(409, 'Kies eerst welke Music Assistant-installatie je wilt gebruiken (Meer → Muziek)')
  }
  async status() {
    const entries = await this.entries().catch(() => [])
    const want = this.settings().musicEntry
    let direct = { configured: false, connected: false, error: '' }
    if (this.direct) {
      try { await this.direct.players(); direct = { configured: true, connected: true, error: '' } } catch (e) { direct = { configured: true, connected: false, error: e.message } }
    }
    return { entries, entry: want && entries.some(e => e.id === want) ? want : entries.length === 1 ? entries[0].id : null, speakers: this.speakers().map(m => m.id), direct }
  }

  // Wat voor speler is het? Rechtstreeks: naam, merk/model en soort uit MA. Anders afgeleid van de speler-id.
  static guessProvider(maId) {
    if (typeof maId !== 'string') return ''
    if (/^RINCON_/i.test(maId)) return 'Sonos'
    if (/chromecast/i.test(maId)) return 'Chromecast'
    if (/^ap[0-9a-f]{8,}$/i.test(maId)) return 'AirPlay'
    if (/^up/i.test(maId)) return 'Universeel'
    if (/^(syncgroup|ugp)_/i.test(maId)) return 'Groep'
    return ''
  }
  async players() {
    const list = this.speakers()
    let ma = null
    if (this.direct) { try { ma = await this.direct.players() } catch { ma = null } }
    const byMa = new Map((ma || []).map(p => [p.id, p]))
    const out = list.map(m => {
      const p = byMa.get(m.maId)
      return { id: m.id, name: m.name, area: m.area || '', maName: p?.name || '', provider: p?.provider || Music.guessProvider(m.maId), model: p?.model || '', available: p ? p.available : !['unavailable', 'unknown'].includes(m.state), canGroup: m.canGroup, _p: p }
    })
    // Met wie kan elke speler samen spelen? Alleen bekend bij een rechtstreekse koppeling; anders: zelfde soort.
    for (const a of out) {
      a.with = out.filter(b => b !== a && b.available && a.canGroup && b.canGroup && (a._p && b._p ? MaDirect.canJoin(a._p, b._p) : !!a.provider && a.provider === b.provider && a.provider !== 'Universeel')).map(b => b.id)
    }
    return { direct: !!ma, players: out.map(({ _p, ...x }) => x) }
  }

  // alt: tweede adres als het eerste niet lukt (bij MA-hoezen de imageproxy van MA zelf, die het plaatje voor ons ophaalt).
  img(url, alt) {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || url.length > 1000) return null
    const h = crypto.createHash('sha256').update(url).digest('hex').slice(0, 20)
    this.imgs.delete(h); this.imgs.set(h, alt && alt !== url ? { url, alt } : url)
    if (this.imgs.size > 3000) this.imgs.delete(this.imgs.keys().next().value)
    return '/api/music/img?h=' + h
  }
  item(x) {
    if (!x || typeof x !== 'object' || typeof x.uri !== 'string' || !URI.test(x.uri)) return null
    const type = TYPES.includes(x.media_type) ? x.media_type : 'track'
    const names = a => Array.isArray(a) ? a.map(v => v && typeof v.name === 'string' ? v.name : '').filter(Boolean).join(', ') : ''
    const pic = typeof x.image === 'string' ? x.image : typeof x.image?.path === 'string' ? x.image.path : typeof x.album?.image === 'string' ? x.album.image : null
    return {
      uri: x.uri, type,
      name: String(x.name || 'Onbekend').slice(0, 200),
      sub: (type === 'track' || type === 'album' ? names(x.artists) : type === 'playlist' ? (typeof x.owner === 'string' ? x.owner : '') : '').slice(0, 200),
      img: this.img(typeof pic === 'string' ? pic : null),
      fav: x.favorite === true
    }
  }
  list(items) { return (Array.isArray(items) ? items : []).map(x => this.item(x)).filter(Boolean) }

  async ask(service, data, target) {
    const r = await this.ha.send({ type: 'call_service', domain: 'music_assistant', service, service_data: data, ...(target ? { target } : {}), return_response: true })
    return r?.response
  }

  // Recent afgespeeld. Rechtstreeks: het afspeellogboek van MA zelf (ook nummers, albums, lijsten en radio van
  // providers als Apple Music die niet in je bibliotheek staan). Via Home Assistant bestaat dat niet; dan de
  // bibliotheek-nummers op laatst gespeeld.
  // Rijen voor "Voor jou": twee eigen rijen plus (rechtstreeks) alle startpaginarijen van Music Assistant.
  // De bewoner kiest in Meer → Muziek welke getoond worden (settings.musicRows).
  async rows() {
    const own = [{ key: 'sage:recent', name: 'Recent afgespeeld', source: 'Sage Home' }, { key: 'sage:playlists', name: 'Afspeellijsten', source: 'Bibliotheek' }]
    if (!this.direct) return { rows: own, direct: false }
    if (!this.rowCache || Date.now() - this.rowCache.at > 300000) {
      const raw = await this.direct.cmd('music/recommendations')
      this.rowCache = { at: Date.now(), list: (Array.isArray(raw) ? raw : []).filter(r => r && typeof r.item_id === 'string' && typeof r.provider === 'string').map(r => ({ key: r.provider + '/' + r.item_id, name: String(r.name || r.item_id).slice(0, 80), source: providerName(r.provider) || r.provider, _r: r })) }
    }
    return { rows: [...own, ...this.rowCache.list.map(({ _r, ...x }) => x)], direct: true }
  }
  async row(key) {
    if (typeof key !== 'string' || key.length > 200) throw fail(400, 'Ongeldige rij')
    if (key === 'sage:recent') return this.recent()
    if (key === 'sage:playlists') { const r = await this.library({ type: 'playlist', order: 'last_played_desc' }); return { items: r.items.slice(0, 20) } }
    if (!this.direct) throw fail(409, 'Deze rij kan alleen met een rechtstreekse Music Assistant-koppeling')
    await this.rows()
    const hit = this.rowCache.list.find(r => r.key === key)
    if (!hit) throw fail(404, 'Deze rij bestaat niet (meer) in Music Assistant')
    const r = hit._r
    const raw = Array.isArray(r.items) && r.items.length ? r.items : await this.direct.cmd('music/recommendations/items', { provider: r.provider, item_id: r.item_id })
    return { items: this.maItems(raw) }
  }
  maItems(raw) {
    const KIND = { album: 'Album', playlist: 'Afspeellijst', radio: 'Radio', artist: 'Artiest' }
    return (Array.isArray(raw) ? raw : []).slice(0, 20).map(x => {
      const it = this.item({ ...x, image: null })
      if (!it) return null
      return { ...it, img: this.maImg(x.image || this.maPic(x)), sub: it.sub || KIND[it.type] || '' }
    }).filter(Boolean)
  }

  async recent() {
    if (this.direct) {
      try {
        // Nieuwere MA-versies bouwen de startpagina uit aanbevelingsrijen; "Recently played" is daar een eigen rij
        // (niet van Apple Music e.d.). Die nemen we als die er is, anders het afspeellogboek.
        let raw = null
        try {
          const rows = await this.direct.cmd('music/recommendations')
          const list = Array.isArray(rows) ? rows.filter(r => r && typeof r.item_id === 'string') : []
          if (list.length && !this.rowsLogged) { this.rowsLogged = true; this.log.log?.('Music Assistant-rijen: ' + list.map(r => `${r.provider}/${r.item_id} "${r.name || ''}"`).join(', ').slice(0, 600)) }
          const STREAM = /^(apple_music|spotify|tidal|deezer|qobuz|ytmusic|youtube_music|soundcloud|plex|jellyfin|subsonic|opensubsonic|radiobrowser|tunein)/i
          const isRecent = r => /recent/i.test(r.item_id + ' ' + (r.translation_key || '') + ' ' + (r.name || ''))
          const row = list.find(r => isRecent(r) && /^(library|builtin|music)$/i.test(r.provider || '')) || list.find(r => isRecent(r) && !STREAM.test(r.provider || ''))
          if (row) raw = Array.isArray(row.items) && row.items.length ? row.items : await this.direct.cmd('music/recommendations/items', { provider: row.provider, item_id: row.item_id })
        } catch (e) { if (e.status === 409) throw e }
        if (!Array.isArray(raw) || !raw.length) raw = await this.direct.cmd('music/recently_played_items', { limit: 20 })
        const KIND = { album: 'Album', playlist: 'Afspeellijst', radio: 'Radio', artist: 'Artiest' }
        const items = (Array.isArray(raw) ? raw : []).slice(0, 20).map(x => {
          const it = this.item({ ...x, image: null })
          if (!it) return null
          return { ...it, img: this.maImg(x.image || this.maPic(x)), sub: it.sub || KIND[it.type] || '' }
        }).filter(Boolean)
        return { items, source: 'ma' }
      } catch (e) { if (e.status === 409) throw e }
    }
    const r = await this.library({ type: 'track', order: 'last_played_desc' })
    return { items: r.items, source: 'library' }
  }

  async library({ type = 'track', favorite = false, order = '', offset = 0 } = {}) {
    if (!TYPES.includes(type)) throw fail(400, 'Ongeldig soort')
    if (!Number.isInteger(offset) || offset < 0 || offset > 100000) throw fail(400, 'Ongeldige positie')
    if (order && !['name', 'last_played_desc', 'timestamp_added_desc', 'play_count_desc'].includes(order)) throw fail(400, 'Ongeldige sortering')
    const config_entry_id = await this.entry()
    const r = await this.ask('get_library', { config_entry_id, media_type: type, limit: 40, offset, ...(favorite ? { favorite: true } : {}), ...(order ? { order_by: order } : {}) })
    return { items: this.list(r?.items), offset, more: Array.isArray(r?.items) && r.items.length === 40 }
  }

  async search(q) {
    q = typeof q === 'string' ? q.trim() : ''
    if (!q || q.length > 100) throw fail(400, 'Zoekterm ontbreekt of is te lang')
    const config_entry_id = await this.entry()
    const r = await this.ask('search', { config_entry_id, name: q, media_type: ['track', 'playlist', 'album', 'artist', 'radio'], limit: 8 })
    const pick = k => this.list(r?.[k])
    return { tracks: pick('tracks'), playlists: pick('playlists'), albums: pick('albums'), artists: pick('artists'), radio: pick('radio') }
  }

  // Wachtrij: alleen wat MA meldt. Speelt de speler niet uit een MA-wachtrij, dan is er niets (geen fout).
  async queue(id) {
    const sp = this.speaker(id)
    if (this.direct && sp.maId) {
      try { return await this.directQueue(sp) } catch (e) { if (e.status === 409) throw e }
    }
    let r
    try { r = await this.ask('get_queue', { limit: 10 }, { entity_id: id }) } catch { return { next: null, items: [] } }
    const q = r?.[id] || {}
    const it = v => v ? this.item(v.media_item || v) : null
    return { next: it(q.next_item), items: this.list((q.items || []).map(v => v.media_item || v)).slice(0, 10) }
  }

  // MA-afbeelding: een object met path en provider. Niet op afstand bereikbaar → via de imageproxy van MA zelf.
  maImg(img) {
    if (typeof img === 'string') return this.img(img)
    if (!img || typeof img.path !== 'string') return null
    const proxy = this.direct.url + '/imageproxy?path=' + encodeURIComponent(img.path) + '&provider=' + encodeURIComponent(img.provider || '') + '&size=256'
    if (/^https?:\/\//i.test(img.path) && img.remotely_accessible !== false) return this.img(img.path, proxy)
    return this.img(proxy)
  }
  maPic(x) {
    const imgs = x?.metadata?.images
    const pick = Array.isArray(imgs) ? imgs.find(i => i?.type === 'thumb') || imgs[0] : null
    return pick || x?.image || x?.album?.image || null
  }
  async directQueue(sp) {
    const q = await this.direct.cmd('player_queues/get_active_queue', { player_id: sp.maId })
    if (!q || typeof q.queue_id !== 'string') return { next: null, items: [], edit: false }
    const from = Number.isInteger(q.current_index) ? q.current_index + 1 : 0
    const raw = await this.direct.cmd('player_queues/items', { queue_id: q.queue_id, limit: 15, offset: from })
    const items = (Array.isArray(raw) ? raw : []).filter(v => v && typeof v.queue_item_id === 'string').map(v => {
      const mi = v.media_item || {}
      const base = this.item({ ...mi, uri: typeof mi.uri === 'string' ? mi.uri : 'queue://' + v.queue_item_id, name: mi.name || v.name, image: null }) || { type: 'track', name: String(v.name || 'Onbekend').slice(0, 200), sub: '', fav: false }
      return { ...base, img: this.maImg(v.image || this.maPic(mi)), qid: v.queue_item_id }
    })
    return { next: items[0] || null, items, edit: true, queue: q.queue_id }
  }
  // Wachtrij bewerken (alleen rechtstreeks): weghalen of een plek omhoog/omlaag.
  async queueEdit(id, action, qid) {
    const sp = this.speaker(id)
    if (!this.direct || !sp.maId) throw fail(409, 'Wachtrij bewerken kan alleen met een rechtstreekse Music Assistant-koppeling')
    if (typeof qid !== 'string' || !/^[\w.:-]{1,100}$/.test(qid)) throw fail(400, 'Ongeldig nummer in de wachtrij')
    const q = await this.direct.cmd('player_queues/get_active_queue', { player_id: sp.maId })
    if (!q?.queue_id) throw fail(409, 'Deze speler heeft geen wachtrij')
    if (action === 'delete') await this.direct.cmd('player_queues/delete_item', { queue_id: q.queue_id, item_id_or_index: qid })
    else if (action === 'up' || action === 'down') await this.direct.cmd('player_queues/move_item', { queue_id: q.queue_id, queue_item_id: qid, pos_shift: action === 'up' ? -1 : 1 })
    else throw fail(400, 'Onbekende wachtrijactie')
  }

  // Favoriet aan/uit (alleen rechtstreeks; Home Assistant heeft hier geen actie voor).
  async favorite(uri, on) {
    if (!this.direct) throw fail(409, 'Favorieten aanpassen kan alleen met een rechtstreekse Music Assistant-koppeling')
    if (typeof uri !== 'string' || !URI.test(uri)) throw fail(400, 'Ongeldige mediakeuze')
    if (on) return void await this.direct.cmd('music/favorites/add_item', { item: uri })
    let type, id
    const m = /^library:\/\/([a-z]+)\/([\w-]+)$/i.exec(uri)
    if (m) { type = m[1]; id = m[2] }
    else {
      const it = await this.direct.cmd('music/item_by_uri', { uri })
      if (!it || it.provider !== 'library') throw fail(409, 'Dit staat niet in je bibliotheek')
      type = it.media_type; id = String(it.item_id)
    }
    if (!TYPES.includes(type)) throw fail(400, 'Ongeldig soort')
    await this.direct.cmd('music/favorites/remove_item', { media_type: type, library_item_id: id })
  }

  // Inhoud van een afspeellijst of album. Rechtstreeks via MA (alle nummers, ook van Apple Music e.d.);
  // anders via 'bladeren' van Home Assistant op de gekozen speler.
  async tracks(uri, player) {
    if (typeof uri !== 'string' || !URI.test(uri)) throw fail(400, 'Ongeldige mediakeuze')
    const sp = this.speaker(player)
    if (this.direct) {
      try {
        const it = await this.direct.cmd('music/item_by_uri', { uri })
        if (!it || !['playlist', 'album'].includes(it.media_type)) throw fail(400, 'Dit is geen afspeellijst of album')
        const args = { item_id: String(it.item_id), provider_instance_id_or_domain: it.provider }
        const raw = it.media_type === 'playlist' ? await this.direct.cmd('music/playlists/playlist_tracks', args) : await this.direct.cmd('music/albums/album_tracks', { ...args, in_library_only: false })
        const head = this.item({ ...it, image: null })
        const tracks = (Array.isArray(raw) ? raw : []).slice(0, 500).map(x => { const t = this.item({ ...x, image: null }); return t && { ...t, img: this.maImg(x.image || this.maPic(x) || this.maPic(x.album)), dur: Number.isFinite(x.duration) ? Math.round(x.duration) : null } }).filter(Boolean)
        return { item: head && { ...head, img: this.maImg(this.maPic(it)) || tracks.find(t => t.img)?.img || null }, tracks, from: 'ma' }
      } catch (e) { if (e.status === 400) throw e; this.log.warn?.('Inhoud via Music Assistant lukte niet: ' + e.message) }
    }
    let r
    try { r = await this.ha.send({ type: 'media_player/browse_media', entity_id: sp.id, media_content_id: uri, media_content_type: /\/album\//.test(uri) ? 'album' : 'playlist' }) }
    catch { throw fail(409, 'De inhoud van deze lijst is niet op te halen') }
    const pic = u => typeof u === 'string' && /^https?:\/\//i.test(u) ? this.img(u) : null
    const tracks = (Array.isArray(r?.children) ? r.children : []).slice(0, 500).map(c => typeof c?.media_content_id === 'string' && URI.test(c.media_content_id) ? { uri: c.media_content_id, type: 'track', name: String(c.title || 'Onbekend').slice(0, 200), sub: '', img: pic(c.thumbnail), fav: false, dur: null } : null).filter(Boolean)
    return { item: { uri, type: /\/album\//.test(uri) ? 'album' : 'playlist', name: String(r?.title || 'Afspeellijst').slice(0, 200), sub: '', img: pic(r?.thumbnail) || tracks.find(t => t.img)?.img || null, fav: false }, tracks, from: 'ha' }
  }

  async play(id, uri, enqueue = 'play', start = null, shuffle = null) {
    const sp = this.speaker(id)
    if (typeof uri !== 'string' || !URI.test(uri)) throw fail(400, 'Ongeldige mediakeuze')
    if (!['play', 'next', 'add'].includes(enqueue)) throw fail(400, 'Ongeldige wachtrijkeuze')
    if (shuffle != null && typeof shuffle !== 'boolean') throw fail(400, 'Ongeldige shufflekeuze')
    // Willekeurig of op volgorde: eerst de wachtrij op shuffle zetten, dan pas afspelen (MA schudt bij het inladen).
    if (shuffle != null && enqueue === 'play') await this.ha.call('shuffle_set', id, { shuffle }, 'media_player')
    // Vanaf een bepaald nummer in een lijst: de hele lijst in de wachtrij en beginnen bij dat nummer (alleen rechtstreeks).
    if (start != null) {
      if (typeof start !== 'string' || !URI.test(start)) throw fail(400, 'Ongeldig nummer')
      if (this.direct && sp.maId) {
        try { return void await this.direct.cmd('player_queues/play_media', { queue_id: sp.maId, media: uri, option: 'replace', start_item: start }) }
        catch (e) { this.log.warn?.('Afspelen vanaf nummer lukte niet, alleen dat nummer: ' + e.message) }
      }
      uri = start
    }
    await this.ha.send({ type: 'call_service', domain: 'music_assistant', service: 'play_media', service_data: { media_id: uri, enqueue }, target: { entity_id: id } })
  }

  // Kamers samen laten spelen: alleen spelers die groeperen ondersteunen. Volume wordt nooit gekopieerd.
  async join(id, members) {
    const host = this.speaker(id)
    if (!Array.isArray(members) || !members.length || members.length > 10) throw fail(400, 'Kies een of meer kamers')
    const list = [...new Set(members)]
    if (!host.canGroup) throw fail(400, 'Deze speler kan geen kamers samenvoegen')
    for (const m of list) { if (m === id) throw fail(400, 'Controleer de kamers'); if (!this.speaker(m).canGroup) throw fail(400, 'Een van de kamers kan niet meespelen') }
    if (this.direct && host.maId) {
      const { players } = await this.players()
      const me = players.find(p => p.id === id)
      for (const m of list) if (!me?.with.includes(m)) throw fail(400, 'Een van de kamers kan niet met deze speler samen spelen')
      const ids = list.map(m => this.speaker(m).maId)
      if (ids.some(x => !x)) throw fail(400, 'Controleer de kamers')
      await this.direct.cmd('players/cmd/set_members', { target_player: host.maId, player_ids_to_add: ids, player_ids_to_remove: [] })
        .catch(e => e.status === 404 ? this.direct.cmd('players/cmd/group_many', { target_player: host.maId, child_player_ids: ids }) : Promise.reject(e))
      this.direct.forget()
      return
    }
    await this.ha.call('join', id, { group_members: list }, 'media_player')
  }
  async unjoin(id) {
    const sp = this.speaker(id)
    if (!sp.canGroup) throw fail(400, 'Deze speler kan niet groeperen')
    if (this.direct && sp.maId) { await this.direct.cmd('players/cmd/ungroup', { player_id: sp.maId }); this.direct.forget(); return }
    await this.ha.call('unjoin', id, {}, 'media_player')
  }

  // Eén melding per host per 10 minuten, met de host erbij zodat te zien is wat niet lukt.
  warnHost(url, code, retrying) {
    let host = '?'; try { host = new URL(url).host } catch {}
    this.warned ||= new Map()
    const key = host + ' ' + code, now = Date.now()
    if (now - (this.warned.get(key) || 0) < 600e3) return
    this.warned.set(key, now)
    this.log.warn?.(`Muziekhoes niet bereikbaar via ${host}: ${code}${retrying ? ' — probeer via Music Assistant' : ''}`)
  }

  async image(h) {
    const entry = typeof h === 'string' && this.imgs.get(h)
    if (!entry) return null
    const urls = typeof entry === 'string' ? [entry] : [entry.url, entry.alt]
    let res
    for (const url of urls) {
      try {
        res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(8000), headers: this.direct?.owns(url) ? { Authorization: 'Bearer ' + this.direct.token } : {} })
        if (res.ok) break
      } catch (e) { res = null; this.warnHost(url, e.cause?.code || e.name, url !== urls[urls.length - 1]) }
    }
    if (!res?.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (!buf.length || buf.length > 6 * 1024 * 1024) return null
    let type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!/^image\/(png|jpe?g|webp|gif|avif)$/.test(type)) {
      const b = buf.subarray(0, 12)
      type = b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG' ? 'image/png' : b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg'
        : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : b.toString('latin1', 0, 4) === 'GIF8' ? 'image/gif' : ''
      if (!type) return null
    }
    return { type, buf }
  }
}

module.exports = { Music }
