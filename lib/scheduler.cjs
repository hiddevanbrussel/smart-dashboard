'use strict'
// Weekplanning op de server. Draait in de tijdzone van de container (TZ).

const dayId = d => (d.getDay() + 6) % 7
const hhmm = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
const dateKey = d => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate()

class Scheduler {
  constructor({ store, robot, onChange = () => {} }) {
    this.store = store
    this.robot = robot
    this.onChange = onChange
  }
  start() { this.timer = setInterval(() => this.tick(), 15000); this.tick() }
  stop() { clearInterval(this.timer) }

  async tick(now = new Date()) {
    const due = this.store.data.timers
      .filter(t => t.enabled && t.days.includes(dayId(now)) && t.time === hhmm(now) && t.last !== dateKey(now))
      .sort((a, b) => a.id - b.id)
    if (!due.length) return
    // Eerst alle timers markeren, zodat een herhaald uur bij wintertijd niets dubbel start.
    for (const t of due) t.last = dateKey(now)
    this.store.save()
    const [first, ...rest] = due
    for (const t of rest) this.store.event('Timer ' + t.time + ' overgeslagen · andere timer tegelijk', 'warn')
    if (!this.robot.connected) this.store.event('Timer ' + first.time + ' overgeslagen · robot niet verbonden', 'warn')
    else if (this.robot.busy()) this.store.event('Timer ' + first.time + ' overgeslagen · robot bezig', 'warn')
    else {
      try { await this.robot.clean({ rooms: first.rooms, fan: first.fan, water: first.water, iterations: Math.min(first.iterations || 1, this.robot.maxIterations || 1), source: 'timer' }) }
      catch (e) { if (e.status !== 502) this.store.event('Timer ' + first.time + ' niet gestart · ' + e.message + ' (' + this.robot.label?.(first.rooms) + ')', 'error') }
    }
    this.onChange()
  }
}

module.exports = { Scheduler, dayId, hhmm, dateKey }
