'use strict'
// Minimale MQTT 3.1.1-client zonder dependencies (Node net/tls). Alleen wat Sage Home nodig heeft:
// verbinden met gebruikersnaam/wachtwoord, abonneren op vaste topics, QoS 0/1 ontvangen en QoS 0 publiceren (retain uit).
// Clean session: de broker bewaart niets voor ons, dus er kan geen oude openopdracht in een wachtrij blijven staan.
// Publiceren zonder verbinding faalt direct (geen eigen wachtrij).
const net = require('node:net')
const tls = require('node:tls')
const fs = require('node:fs')
const { EventEmitter } = require('node:events')

const enc = s => { const b = Buffer.from(s, 'utf8'); const l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]) }
function varint(n) { const out = []; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; out.push(d) } while (n > 0); return Buffer.from(out) }
const packet = (head, body) => Buffer.concat([Buffer.from([head]), varint(body.length), body])

class Mqtt extends EventEmitter {
  constructor({ host, port = 1883, username = '', password = '', tls: useTls = false, ca = '', clientId, keepalive = 30, topics = [] }) {
    super()
    Object.assign(this, { host, port: Number(port) || 1883, username, password, useTls, ca, keepalive, topics })
    this.clientId = clientId || 'sage-home-' + Math.random().toString(16).slice(2, 10)
    this.connected = false; this.sock = null; this.buf = Buffer.alloc(0); this.id = 1; this.stopped = false; this.wait = 1000; this.error = ''
  }
  start() { this.stopped = false; this.open() }
  stop() { this.stopped = true; clearTimeout(this.retry); clearInterval(this.ping); try { this.sock?.destroy() } catch {} }
  // Direct opnieuw proberen (herstelknop in de app); laat een bestaande verbinding staan.
  reconnect() { if (this.connected || this.stopped) return; clearTimeout(this.retry); this.wait = 1000; const s = this.sock; this.sock = null; try { s?.removeAllListeners('close'); s?.destroy() } catch {} ; this.open() }
  open() {
    const opts = { host: this.host, port: this.port }
    let s
    try {
      if (this.useTls) s = tls.connect({ ...opts, servername: this.host, rejectUnauthorized: true, ca: this.ca ? fs.readFileSync(this.ca) : undefined })
      else s = net.connect(opts)
    } catch (e) { return this.fail(e) }
    this.sock = s; this.buf = Buffer.alloc(0)
    s.setTimeout(15000, () => s.destroy(Error('Time-out')))
    s.once(this.useTls ? 'secureConnect' : 'connect', () => { s.setTimeout(0); s.write(this.connectPacket()) })
    s.on('data', d => this.read(d))
    s.on('error', e => { this.error = e.code === 'ECONNREFUSED' ? 'Broker weigert de verbinding' : e.code === 'ENOTFOUND' ? 'Broker niet gevonden' : /certificate|self.signed|CERT/i.test(e.message) ? 'Certificaat van de broker ongeldig' : 'Verbinding met broker mislukt' })
    s.on('close', () => this.fail())
  }
  fail(e) {
    if (e) this.error = 'Verbinding met broker mislukt'
    const was = this.connected
    this.connected = false; clearInterval(this.ping)
    if (was) this.emit('offline')
    this.emit('status')
    if (this.stopped) return
    clearTimeout(this.retry)
    this.retry = setTimeout(() => this.open(), this.wait)
    this.wait = Math.min(this.wait * 2, 30000)
  }
  connectPacket() {
    const flags = 0x02 | (this.username ? 0x80 : 0) | (this.password ? 0x40 : 0)
    const head = Buffer.concat([enc('MQTT'), Buffer.from([4, flags, this.keepalive >> 8, this.keepalive & 255])])
    const body = [head, enc(this.clientId)]
    if (this.username) body.push(enc(this.username))
    if (this.password) body.push(enc(this.password))
    return packet(0x10, Buffer.concat(body))
  }
  read(d) {
    this.buf = Buffer.concat([this.buf, d])
    while (this.buf.length >= 2) {
      let mult = 1, len = 0, i = 1, b
      do { if (i >= this.buf.length) return; b = this.buf[i++]; len += (b & 127) * mult; mult *= 128 } while (b & 128)
      if (this.buf.length < i + len) return
      const type = this.buf[0] >> 4, flags = this.buf[0] & 15, body = this.buf.subarray(i, i + len)
      this.buf = this.buf.subarray(i + len)
      this.handle(type, flags, body)
    }
  }
  handle(type, flags, body) {
    if (type === 2) { // CONNACK
      if (body[1] !== 0) { this.error = body[1] === 4 || body[1] === 5 ? 'Broker weigert de inloggegevens' : 'Broker weigert de verbinding'; return this.sock.destroy() }
      this.connected = true; this.wait = 1000; this.error = ''
      const pid = (this.id++ % 65535) + 1
      if (this.topics.length) this.sock.write(packet(0x82, Buffer.concat([Buffer.from([pid >> 8, pid & 255]), ...this.topics.map(t => Buffer.concat([enc(t), Buffer.from([1])]))])))
      this.ping = setInterval(() => { if (this.connected) this.sock.write(Buffer.from([0xc0, 0])) }, this.keepalive * 500)
      this.emit('online'); this.emit('status')
    } else if (type === 3) { // PUBLISH
      const tl = body.readUInt16BE(0), topic = body.subarray(2, 2 + tl).toString('utf8')
      const qos = (flags >> 1) & 3, retain = !!(flags & 1)
      let off = 2 + tl
      if (qos > 0) { const pid = body.readUInt16BE(off); off += 2; this.sock.write(Buffer.from([qos === 1 ? 0x40 : 0x50, 2, pid >> 8, pid & 255])) }
      if (qos === 2) return // niet gebruikt (we abonneren met QoS 1)
      this.emit('message', topic, body.subarray(off).toString('utf8'), { retain })
    } else if (type === 6) { // PUBREL
      this.sock.write(Buffer.from([0x70, 2, body[0], body[1]]))
    }
  }
  // QoS 0, retain uit. Zonder verbinding: fout (de aanroeper beslist, niets wordt bewaard).
  publish(topic, payload) {
    if (!this.connected || !this.sock) throw Object.assign(Error('Geen verbinding met de MQTT-broker'), { status: 503 })
    this.sock.write(packet(0x30, Buffer.concat([enc(topic), Buffer.from(payload, 'utf8')])))
  }
}

module.exports = { Mqtt }
