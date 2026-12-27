'use strict'
// Rechtstreekse koppeling met de Music Assistant-server (optioneel, naast de route via Home Assistant).
// HTTP-API: POST {MA_URL}/api met { message_id, command, args } en "Authorization: Bearer <token>".
// Het token blijft op de server; de app ziet alleen of de koppeling werkt.
const fail = (status, message) => Object.assign(new Error(message), { status })

// Leesbare naam per MA-provider (provider-instanties heten bv. "sonos--AbC123").
const PROVIDERS = { airplay: 'AirPlay', sonos: 'Sonos', chromecast: 'Chromecast', dlna: 'DLNA', squeezelite: 'Squeezelite', slimproto: 'Squeezelite', snapcast: 'Snapcast', hass_players: 'Home Assistant', universal_player: 'Universeel', player_group: 'Groep', sync_group: 'Groep', bluesound: 'BluOS', musiccast: 'MusicCast', fully_kiosk: 'Fully Kiosk', builtin_player: 'Webspeler', sendspin: 'Sendspin', library: 'Music Assistant', builtin: 'Music Assistant', apple_music: 'Apple Music', spotify: 'Spotify', tidal: 'Tidal', deezer: 'Deezer', qobuz: 'Qobuz', ytmusic: 'YouTube Music', radiobrowser: 'Radio Browser', tunein: 'TuneIn', soundcloud: 'SoundCloud', plex: 'Plex', jellyfin: 'Jellyfin' }
const providerName = p => typeof p === 'string' && p ? (PROVIDERS[p.split('--')[0]] || p.split('--')[0].replace(/_/g, ' ')) : ''

class MaDirect {
  constructor({ url, token } = {}, log = console) {
    this.url = typeof url === 'string' ? url.trim().replace(/\/+$/, '') : ''
    this.token = typeof token === 'string' ? token.trim() : ''
    this.log = log
    this.connected = false
    this.error = ''
    this.cache = null
    this.seq = 0
  }
  get configured() {
    if (!this.url || !this.token) return false
    try { return /^https?:$/.test(new URL(this.url).protocol) } catch { return false }
  }
  // Hoort een afbeeldingsadres bij deze MA-server? Dan mag het token mee (imageproxy).
  owns(url) {
    if (!this.configured || typeof url !== 'string') return false
    try { const a = new URL(url), b = new URL(this.url); return a.origin === b.origin } catch { return false }
  }

  async cmd(command, args = {}) {
    if (!this.configured) throw fail(409, 'Music Assistant is niet rechtstreeks gekoppeld')
    let res
    try {
      res = await fetch(this.url + '/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.token },
        body: JSON.stringify({ message_id: String(++this.seq), command, args }),
        signal: AbortSignal.timeout(10000)
      })
    } catch (e) {
      this.connected = false; this.error = 'Music Assistant is niet bereikbaar'
      throw fail(502, this.error)
    }
    if (res.status === 401 || res.status === 403) { this.connected = false; this.error = 'Het Music Assistant-token wordt geweigerd'; throw fail(502, this.error) }
    const text = await res.text()
    let data = null
    try { data = text ? JSON.parse(text) : null } catch { data = null }
    if (!res.ok || (data && typeof data === 'object' && !Array.isArray(data) && (data.error_code || data.error))) {
      this.connected = true; this.error = ''
      const msg = data && typeof (data.details || data.error) === 'string' ? (data.details || data.error).slice(0, 200) : 'HTTP ' + res.status
      this.log.warn?.('Music Assistant ' + command + ': ' + msg)
      throw fail(res.status === 404 ? 404 : 502, 'Music Assistant: ' + msg)
    }
    this.connected = true; this.error = ''
    // Sommige versies verpakken het antwoord als { result }.
    return data && typeof data === 'object' && !Array.isArray(data) && 'result' in data && 'message_id' in data ? data.result : data
  }

  // Alle spelers, kort bewaard zodat een sheet niet per regel opnieuw vraagt.
  async players(force = false) {
    if (!force && this.cache && Date.now() - this.cache.at < 4000) return this.cache.list
    const raw = await this.cmd('players/all')
    const list = (Array.isArray(raw) ? raw : []).filter(p => p && typeof p.player_id === 'string').map(p => {
      const members = Array.isArray(p.group_members) ? p.group_members : Array.isArray(p.group_childs) ? p.group_childs : []
      return {
        id: p.player_id,
        name: String(p.display_name || p.name || p.player_id).slice(0, 80),
        provider: providerName(p.provider),
        providerId: typeof p.provider === 'string' ? p.provider : '',
        model: (() => {
          const ok = x => typeof x === 'string' && x && !/^unknown/i.test(x)
          const mf = ok(p.device_info?.manufacturer) ? p.device_info.manufacturer : '', md = ok(p.device_info?.model) ? p.device_info.model : ''
          return (md && mf && !md.toLowerCase().startsWith(mf.toLowerCase()) ? mf + ' ' + md : md || mf).slice(0, 80)
        })(),
        type: typeof p.type === 'string' ? p.type : 'player',
        available: p.available !== false,
        members: members.filter(x => typeof x === 'string' && x !== p.player_id),
        syncedTo: typeof p.synced_to === 'string' ? p.synced_to : null,
        groupWith: Array.isArray(p.can_group_with) ? p.can_group_with.filter(x => typeof x === 'string') : null
      }
    })
    this.cache = { at: Date.now(), list }
    return list
  }
  forget() { this.cache = null }

  // Kan host met other samen spelen? can_group_with bevat speler-ids of provider-instanties.
  static canJoin(host, other) {
    if (!host || !other || host.id === other.id || !other.available) return false
    if (!host.groupWith) return host.providerId && host.providerId === other.providerId
    return host.groupWith.includes(other.id) || host.groupWith.includes(other.providerId)
  }
}

module.exports = { MaDirect, providerName }
