'use strict'
// Nep-MQTT-broker met een nagebootste Zigbee2MQTT-bridge. Alleen voor ontwikkelen en testen: er is geen echt Zigbee-netwerk.
// Besturen via de HA-simulator: /sim/zb?join=<ieee>&model=…&supported=true|false|fail|unknown&ha=now|later|never
// en /sim/zb?bridge=offline|online, ?noack=1, ?err=1, ?drop=1 (broker verbreekt alle clients), ?open=1 (extern geopend).
const net = require('node:net')

const enc = s => { const b = Buffer.from(s, 'utf8'); const l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]) }
function varint(n) { const out = []; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; out.push(d) } while (n > 0); return Buffer.from(out) }
const packet = (head, body) => Buffer.concat([Buffer.from([head]), varint(body.length), body])

function startBroker({ port = 0, base = 'zigbee2mqtt', onHaDevice = () => {} } = {}) {
  const clients = new Set(), retained = new Map(), log = []
  const z = { open: false, end: 0, timer: null, noack: false, err: false, endIn: 0, downUntil: 0, state: 'online', known: ['0x00158d0000000001', '0x00158d0000000002'], devices: [] }
  z.devices = z.known.map((ieee, i) => ({ ieee_address: ieee, friendly_name: 'bestaand_' + (i + 1), supported: true, type: 'EndDevice', definition: { vendor: 'IKEA', model: 'E1743', description: 'Bestaande schakelaar' }, interview_completed: true }))
  const root = base + '/bridge/'
  function publish(topic, payload, retain = false) {
    const p = typeof payload === 'string' ? payload : JSON.stringify(payload)
    if (retain) retained.set(topic, p)
    for (const c of clients) if (c.subs.has(topic)) c.sock.write(packet(0x30 | (retain ? 0 : 0), Buffer.concat([enc(topic), Buffer.from(p)])))
  }
  const info = () => publish(root + 'info', { version: '2.0.0', permit_join: z.open, permit_join_end: z.open ? z.end : undefined, config: { secret: 'NIET-NAAR-DE-APP' } }, true)
  const devices = () => publish(root + 'devices', z.devices, true)
  publish(root + 'state', { state: 'online' }, true); info(); devices()
  // Oude, retained gebeurtenis die genegeerd moet worden.
  retained.set(root + 'event', JSON.stringify({ type: 'device_joined', data: { ieee_address: '0x00158d00000000ff', friendly_name: 'oud' } }))
  function setOpen(time) {
    clearTimeout(z.timer)
    z.open = time > 0; z.end = z.open ? Math.floor(Date.now() / 1000) + (z.endIn || time) : 0
    if (z.open) z.timer = setTimeout(() => { z.open = false; info() }, time * 1000)
    info()
  }
  function request(topic, payload) {
    log.push({ topic, payload, at: Date.now() })
    if (topic !== root + 'request/permit_join') return
    let j; try { j = JSON.parse(payload) } catch { return }
    if (z.err) return publish(root + 'response/permit_join', { status: 'error', error: 'Nep-fout', transaction: j.transaction })
    if (z.noack) return
    setOpen(Number(j.time) || 0)
    publish(root + 'response/permit_join', { status: 'ok', data: { time: j.time }, transaction: j.transaction })
    // Een verkeerde transactie die genegeerd moet worden.
    publish(root + 'response/permit_join', { status: 'ok', data: { time: 254 }, transaction: 'iemand-anders' })
  }
  // Nieuw apparaat: joined → interview gestart → resultaat, met een dubbel event; HA-discovery direct, later of nooit.
  function join(ieee, { model = 'WSDCGQ11LM', vendor = 'Aqara', description = 'Temperatuur- en vochtsensor', supported = 'true', ha = 'now', interviewFirst = false } = {}) {
    const ev = (type, data) => publish(root + 'event', { type, data: { ieee_address: ieee, friendly_name: ieee, ...data } })
    const steps = interviewFirst ? [() => ev('device_interview', { status: 'started' }), () => ev('device_joined', {})] : [() => ev('device_joined', {}), () => ev('device_joined', {}), () => ev('device_interview', { status: 'started' })]
    steps.forEach((f, i) => setTimeout(f, 150 * (i + 1)))
    setTimeout(() => {
      if (supported === 'fail') return ev('device_interview', { status: 'failed' })
      const sup = supported === 'true' ? true : supported === 'false' ? false : undefined
      const def = sup === false ? null : { vendor, model, description, supports: 'temperature, humidity', exposes: [] }
      z.devices.push({ ieee_address: ieee, friendly_name: ieee, supported: sup === undefined ? true : sup, definition: def, interview_completed: true, type: 'EndDevice' })
      devices()
      ev('device_interview', { status: 'successful', supported: sup, definition: def })
      if (sup !== false && ha !== 'never') setTimeout(() => onHaDevice(ieee, { vendor, model }), ha === 'later' ? 4000 : 200)
    }, 900)
  }
  const server = net.createServer(sock => {
    if (Date.now() < z.downUntil) return sock.destroy()
    const c = { sock, subs: new Set(), buf: Buffer.alloc(0) }
    clients.add(c)
    sock.on('error', () => {}); sock.on('close', () => clients.delete(c))
    sock.on('data', d => {
      c.buf = Buffer.concat([c.buf, d])
      while (c.buf.length >= 2) {
        let mult = 1, len = 0, i = 1, b
        do { if (i >= c.buf.length) return; b = c.buf[i++]; len += (b & 127) * mult; mult *= 128 } while (b & 128)
        if (c.buf.length < i + len) return
        const type = c.buf[0] >> 4, flags = c.buf[0] & 15, body = c.buf.subarray(i, i + len)
        c.buf = c.buf.subarray(i + len)
        if (type === 1) { sock.write(Buffer.from([0x20, 2, 0, 0])) }
        else if (type === 8) {
          const pid = body.subarray(0, 2); let off = 2; const codes = []
          while (off < body.length) { const l = body.readUInt16BE(off); const t = body.subarray(off + 2, off + 2 + l).toString(); off += 3 + l; c.subs.add(t); codes.push(1) }
          sock.write(packet(0x90, Buffer.concat([pid, Buffer.from(codes)])))
          for (const t of c.subs) if (retained.has(t)) sock.write(packet(0x31, Buffer.concat([enc(t), Buffer.from(retained.get(t))])))
        } else if (type === 3) {
          const tl = body.readUInt16BE(0), topic = body.subarray(2, 2 + tl).toString(), qos = (flags >> 1) & 3
          const payload = body.subarray(2 + tl + (qos ? 2 : 0)).toString()
          log.push({ retain: !!(flags & 1), qos, topic })
          request(topic, payload)
        } else if (type === 12) sock.write(Buffer.from([0xd0, 0]))
        else if (type === 14) sock.destroy()
      }
    })
  })
  const api = {
    z, log, publish, join, setOpen, info, devices,
    bridge(state) { z.state = state; publish(root + 'state', { state }, true) },
    drop() { for (const c of clients) c.sock.destroy() },
    close: () => new Promise(r => { api.drop(); server.close(r) })
  }
  return new Promise(r => server.listen(port, '127.0.0.1', () => { api.port = server.address().port; r(api) }))
}

module.exports = { startBroker }
