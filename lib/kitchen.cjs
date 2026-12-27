'use strict'
// Keukenapparaten (oven, magnetron, vaatwasser) via de Home Connect-koppeling in Home Assistant.
// Entiteiten worden gevonden op hun vaste BSH-sleutel (einde van unique_id), niet op naam.
// Lezen is altijd veilig; opdrachten gaan alleen na een expliciete start met bevestiging in de app,
// en alleen als het toestel dat volgens zijn eigen status toestaat.
const fail = (status, message) => Object.assign(new Error(message), { status })

const K = {
  program: 'program', start: 'start', stop: 'stop',
  abort: 'BSH.Common.Command.AbortProgram', pause: 'BSH.Common.Command.PauseProgram', resume: 'BSH.Common.Command.ResumeProgram',
  duration: 'BSH.Common.Option.Duration', setpoint: 'Cooking.Oven.Option.SetpointTemperature', power: 'Cooking.Oven.Option.MicrowavePower',
  cavity: 'Cooking.Oven.Status.CurrentCavityTemperature', remaining: 'BSH.Common.Option.RemainingProgramTime',
  elapsed: 'BSH.Common.Option.ElapsedProgramTime', progress: 'BSH.Common.Option.ProgramProgress',
  op: 'BSH.Common.Status.OperationState', active: 'active-program', door: 'BSH.Common.Status.DoorState',
  remoteStart: 'BSH.Common.Status.RemoteControlStartAllowed', localControl: 'BSH.Common.Status.LocalControlActive',
  childLock: 'BSH.Common.Setting.ChildLock', connection: 'connection', preheatDone: 'Cooking.Oven.Event.PreheatFinished',
  finishAt: 'finish-at', powerState: 'BSH.Common.Setting.PowerState',
  dwPhase: 'Dishcare.Dishwasher.Status.ProgramPhase', salt: 'Dishcare.Dishwasher.Event.SaltLack', rinseAid: 'Dishcare.Dishwasher.Event.RinseAidLack',
  saltLow: 'Dishcare.Dishwasher.Event.SaltNearlyEmpty', rinseAidLow: 'Dishcare.Dishwasher.Event.RinseAidNearlyEmpty'
}
// Vaatwasprogramma's (namen zoals Home Connect ze geeft). Onbekende namen tonen we zoals ze zijn; favorietnummers ('1') niet.
const DW = {
  'Auto 1': 'Auto 35–45°', 'Auto 2': 'Auto 45–65°', 'Auto 3': 'Auto 65–75°', 'Eco 50': 'Eco 50°', 'Quick 45': 'Snel 45°', 'Quick 65': 'Snel 65°',
  'Intensiv 70': 'Intensief 70°', 'Intensiv 45': 'Intensief 45°', 'Kurz 60': 'Kort 60°', 'Glas 40': 'Glas 40°', 'Glass care': 'Glasverzorging',
  'Express sparkle 65': 'Express 65°', 'Night wash': 'Stil', 'Pre rinse': 'Voorspoelen', 'Machine care': 'Machineverzorging',
  'Mixed load': 'Gemengde lading', 'Steam fresh': 'Stoom', 'Maximum cleaning': 'Maximaal reinigen'
}
const DW_PHASE = { None: '', PreRinse: 'Voorspoelen', MainWash: 'Hoofdwas', Rinse: 'Spoelen', InterimRinse: 'Tussenspoelen', FinalRinse: 'Naspoelen', Drying: 'Drogen', Finished: 'Klaar' }
// Basisstanden (geen receptprogramma's). Magnetronstanden zijn programma's met een vast vermogen.
const OVEN_MODES = {
  'Hot air': 'Hetelucht', 'Hot air (Heating mode)': 'Hetelucht', 'Hot air eco': 'Hetelucht eco',
  'Top bottom heating': 'Boven- en onderwarmte', 'Top bottom heating (Heating mode)': 'Boven- en onderwarmte', 'Top bottom heating eco': 'Boven- en onderwarmte eco',
  'Hot air grilling': 'Hetelucht met grill', 'Hot air grilling (Heating mode)': 'Hetelucht met grill',
  'Grill large area': 'Grill groot', 'Grill large area (Heating mode)': 'Grill groot', 'Grill small area': 'Grill klein', 'Grill small area (Heating mode)': 'Grill klein',
  'Bottom heating': 'Onderwarmte', 'Pizza setting': 'Pizzastand', 'Keep warm': 'Warmhouden', 'Slow cook': 'Langzaam garen',
  'Preheat ovenware': 'Servies voorverwarmen', 'Frozen heatup special': 'Diepvriesproducten',
  'Steam': 'Stomen', 'Reheat': 'Regenereren', 'Defrosting': 'Ontdooien', 'Dough proving': 'Deeg laten rijzen', 'Sous vide': 'Sous-vide'
}
const MW = { '90 watt': 90, '180 watt': 180, '360 watt': 360, '600 watt': 600, '1000 watt': 1000, 'Max': 'max' }
const OP = { Inactive: 'idle', Ready: 'idle', DelayedStart: 'run', Run: 'run', Pause: 'pause', ActionRequired: 'action', Finished: 'done', Error: 'error', Aborting: 'run' }
const bad = s => !s || s.state === 'unavailable' || s.state === 'unknown'
// Knoppen en instellingen: 'unknown' betekent alleen 'nog nooit gebruikt'; alleen 'unavailable' is echt niet beschikbaar.
const avail = s => !!s && s.state !== 'unavailable'
const num = s => { const n = s && !bad(s) ? Number(s.state) : NaN; return Number.isFinite(n) ? n : null }

class Kitchen {
  constructor(ha) { this.ha = ha; this.busy = new Set() }
  st(dev, key) { const id = dev.ent.get(K[key] || key); return id ? this.ha.states.get(id) : null }

  // Alle gekoppelde toestellen, genormaliseerd naar id + kind (oven | microwave).
  list() {
    const out = []
    for (const [id, ent] of this.ha.hc || []) {
      const dev = { id, ent }
      const kind = ent.has(K.power) ? 'microwave' : ent.has(K.setpoint) || ent.has(K.cavity) ? 'oven' : [...ent.keys()].some(k => k.startsWith('Dishcare.Dishwasher.')) ? 'dishwasher' : null
      if (!kind) continue
      const info = this.ha.hcDevices?.get(id) || {}
      out.push(this.model(dev, kind, info))
    }
    return out.sort((a, b) => a.name.localeCompare(b.name, 'nl'))
  }

  model(dev, kind, info) {
    const s = k => this.st(dev, k)
    const conn = s('connection'), op = s('op')
    const online = !!conn && conn.state === 'on' && !bad(op)
    const opState = op && !bad(op) ? String(op.attributes?.value || op.state).split('.').pop() : null
    let phase = !online ? 'unavailable' : OP[opState] || 'idle'
    const powerState = s('powerState')
    if (phase === 'idle' && powerState && powerState.state === 'off' && opState === 'Inactive') phase = 'off'
    const currentC = kind === 'oven' || dev.ent.has(K.cavity) ? num(s('cavity')) : null
    const setC = num(s('setpoint'))
    const rem = s('remaining'), remaining = num(rem)
    const preheatDone = s('preheatDone')?.state === 'on'
    if (phase === 'run' && kind === 'oven' && remaining == null && setC != null) phase = preheatDone || (currentC != null && currentC >= setC - 2) ? 'ready' : 'heat'
    const progSel = s('program'), active = s('active')
    const programRaw = !bad(active) ? active.state : !bad(progSel) ? progSel.state : null
    const options = Array.isArray(progSel?.attributes?.options) ? progSel.attributes.options : []
    const programs = kind === 'microwave'
      ? options.filter(o => o in MW).map(o => ({ value: o, label: MW[o] === 'max' ? 'Max' : MW[o] + ' W', power: MW[o] }))
      : kind === 'dishwasher' ? options.filter(o => !/^\d+$/.test(o)).map(o => ({ value: o, label: DW[o] || o }))
      : options.filter(o => o in OVEN_MODES).map(o => ({ value: o, label: OVEN_MODES[o] }))
    const seen = new Set(); const progs = programs.filter(p => !seen.has(p.label) && seen.add(p.label))
    const tAttr = s('setpoint')?.attributes || {}, dAttr = s('duration')?.attributes || {}
    // Wat ontbreekt er om veilig te kunnen starten? (Lijst voor de alleen-lezen kaart.)
    const missing = []
    const need = [['connection', 'Verbinding'], ['op', 'Bedrijfsstatus'], ['program', 'Programmakeuze'], ['start', 'Startknop'], ['remoteStart', 'Toestemming voor starten op afstand'], ['door', 'Deurstatus']]
    if (kind !== 'dishwasher') need.push(['duration', 'Tijdsduur'])
    if (kind === 'oven') need.push(['setpoint', 'Ingestelde temperatuur'], ['cavity', 'Gemeten temperatuur'])
    for (const [k, label] of need) if (!dev.ent.has(K[k])) missing.push(label)
    // Redenen om (nu) niet te starten.
    const blockers = []
    if (!online) blockers.push('Geen verbinding met het apparaat')
    else {
      if (!dev.ent.has(K.remoteStart) || s('remoteStart')?.state !== 'on') blockers.push('Starten op afstand staat niet aan op het apparaat')
      if (s('localControl')?.state === 'on') blockers.push('Het apparaat wordt nu ter plekke bediend')
      if (s('childLock')?.state === 'on') blockers.push('Kinderslot staat aan')
      if (!dev.ent.has(K.door) || bad(s('door'))) blockers.push('Deurstatus onbekend')
      else if (s('door').state === 'on') blockers.push('De deur staat open')
      if (!['idle', 'off', 'done'].includes(phase)) blockers.push('Er loopt al een programma')
      if (this.busy.has(dev.id)) blockers.push('Bezig met starten')
    }
    const can = b => online && dev.ent.has(K[b]) && avail(s(b))
    return {
      id: dev.id, kind, name: info.name || ({ oven: 'Oven', microwave: 'Magnetron', dishwasher: 'Vaatwasser' })[kind], model: info.model || '',
      area: info.area ? this.ha.areas?.get(info.area) || '' : '', areaId: info.area && this.ha.areas?.has(info.area) ? info.area : '_none',
      phase, opState, currentC, setC, remainingSeconds: remaining, remainingAt: rem?.last_updated || null,
      powerW: kind === 'microwave' ? (MW[programRaw] ?? null) : null,
      program: programRaw ? (kind === 'dishwasher' ? DW[programRaw] || programRaw : OVEN_MODES[programRaw] || (MW[programRaw] ? (MW[programRaw] === 'max' ? 'Magnetron max' : 'Magnetron ' + MW[programRaw] + ' W') : programRaw)) : null,
      programs: progs,
      temp: dev.ent.has(K.setpoint) && Number.isFinite(tAttr.min) ? { min: tAttr.min, max: tAttr.max, step: tAttr.step || 1 } : null,
      duration: dev.ent.has(K.duration) && Number.isFinite(dAttr.min) ? { min: dAttr.min, max: dAttr.max, step: dAttr.step || 1 } : null,
      preheatDone, doorOpen: s('door')?.state === 'on',
      // Alleen-lezen status voor het venster: true/false, of null als Home Assistant het niet weet.
      flags: Object.fromEntries(['door', 'remoteStart', 'childLock', 'localControl'].map(f => [f, dev.ent.has(K[f]) && !bad(s(f)) ? s(f).state === 'on' : null])),
      ...(kind === 'dishwasher' ? this.dish(s, phase) : {}),
      canStart: !blockers.length && !missing.length, blockers, missing,
      can: { pause: can('pause'), resume: can('resume'), stop: can('stop') || can('abort'), setDuration: phase === 'ready' || phase === 'heat' ? avail(s('duration')) : false }
    }
  }

  // Vaatwasser: fase, voortgang, eindtijd en meldingen over zout en glansspoelmiddel.
  dish(s, phase) {
    const ph = s('dwPhase'), pr = num(s('progress')), fin = s('finishAt')
    const phaseKey = ph && !bad(ph) ? String(ph.attributes?.value || ph.state).split('.').pop() : null
    const finishAt = fin && !bad(fin) && !Number.isNaN(Date.parse(fin.state)) ? fin.state : null
    const run = ['run', 'pause', 'action'].includes(phase)
    const warnings = []
    if (s('salt')?.state === 'on') warnings.push('Zout bijvullen'); else if (s('saltLow')?.state === 'on') warnings.push('Zout is bijna op')
    if (s('rinseAid')?.state === 'on') warnings.push('Glansspoelmiddel bijvullen'); else if (s('rinseAidLow')?.state === 'on') warnings.push('Glansspoelmiddel is bijna op')
    return {
      stage: run && phaseKey ? (DW_PHASE[phaseKey] ?? phaseKey) || null : null,
      progress: run && pr != null ? Math.max(0, Math.min(100, Math.round(pr))) : null,
      finishAt: run && finishAt && Date.parse(finishAt) > Date.now() - 6e4 ? finishAt : null,
      warnings,
      // Voorraad: 'ok', 'low' (bijna op), 'empty' (bijvullen) of null als Home Assistant het niet meldt.
      supplies: {
        salt: s('salt') && !bad(s('salt')) ? (s('salt').state === 'on' ? 'empty' : s('saltLow')?.state === 'on' ? 'low' : 'ok') : null,
        rinseAid: s('rinseAid') && !bad(s('rinseAid')) ? (s('rinseAid').state === 'on' ? 'empty' : s('rinseAidLow')?.state === 'on' ? 'low' : 'ok') : null
      }
    }
  }

  device(id) {
    const dev = this.list().find(d => d.id === id)
    if (!dev) throw fail(404, 'Onbekend keukenapparaat')
    return dev
  }
  ent(id, key) { return this.ha.hc?.get(id)?.get(K[key]) }

  async waitFor(test, ms) {
    const end = Date.now() + ms
    while (Date.now() < end) { if (test()) return true; await new Promise(r => setTimeout(r, 250)) }
    return test()
  }

  // Expliciete start na bevestiging. Controleert alles opnieuw op de server; nooit dubbel.
  async start(id, { program, tempC, seconds } = {}) {
    const d = this.device(id)
    if (!d.canStart) throw fail(409, d.missing.length ? 'Ontbrekende gegevens: ' + d.missing.join(', ') : d.blockers[0])
    const p = d.programs.find(x => x.value === program)
    if (!p) throw fail(400, 'Kies een toegestane stand')
    if (d.kind === 'oven') {
      if (!d.temp || !Number.isFinite(tempC) || tempC < d.temp.min || tempC > d.temp.max || Math.abs((tempC - d.temp.min) / d.temp.step - Math.round((tempC - d.temp.min) / d.temp.step)) > 1e-6) throw fail(400, 'Ongeldige temperatuur')
    }
    if (seconds != null && (!d.duration || !Number.isInteger(seconds) || seconds < d.duration.min || seconds > d.duration.max)) throw fail(400, 'Ongeldige tijd')
    if (d.kind === 'microwave' && seconds == null) throw fail(400, 'Kies een tijd')
    if (d.kind === 'dishwasher' && (seconds != null || tempC != null)) throw fail(400, 'De vaatwasser kent geen tijd of temperatuur')
    this.busy.add(id)
    try {
      await this.ha.call('select_option', this.ent(id, 'program'), { option: p.value }, 'select')
      const ready = k => avail(this.ha.states.get(this.ent(id, k)))
      if (d.kind === 'oven' && !(await this.waitFor(() => ready('setpoint'), 6000))) throw fail(502, 'De oven gaf de temperatuurinstelling niet vrij')
      if (d.kind === 'oven') await this.ha.call('set_value', this.ent(id, 'setpoint'), { value: tempC }, 'number')
      if (seconds != null) {
        if (!(await this.waitFor(() => ready('duration'), 6000))) throw fail(502, 'Het apparaat gaf de tijdinstelling niet vrij')
        await this.ha.call('set_value', this.ent(id, 'duration'), { value: seconds }, 'number')
      }
      if (!(await this.waitFor(() => ready('start'), 4000))) throw fail(409, 'Het apparaat weigert te starten')
      await this.ha.call('press', this.ent(id, 'start'), {}, 'button')
      const ok = await this.waitFor(() => ['run', 'heat', 'ready'].includes(this.device(id).phase), 12000)
      return { confirmed: ok }
    } finally { this.busy.delete(id) }
  }

  // Lopend programma: pauzeren, hervatten, stoppen, of (oven na voorverwarmen) de baktijd beginnen.
  async command(id, action, value) {
    const d = this.device(id)
    if (d.phase === 'unavailable') throw fail(409, 'Geen verbinding met het apparaat')
    if (this.busy.has(id)) throw fail(409, 'Er loopt al een opdracht')
    this.busy.add(id)
    try {
      if (action === 'pause' || action === 'resume') {
        if (!d.can[action]) throw fail(409, 'Dit kan het apparaat nu niet')
        await this.ha.call('press', this.ent(id, action), {}, 'button')
      } else if (action === 'stop') {
        if (!d.can.stop) throw fail(409, 'Stoppen kan nu niet')
        const e = this.ent(id, 'stop') && avail(this.ha.states.get(this.ent(id, 'stop'))) ? this.ent(id, 'stop') : this.ent(id, 'abort')
        await this.ha.call('press', e, {}, 'button')
      } else if (action === 'duration') {
        if (!d.can.setDuration) throw fail(409, 'De baktijd kan nu niet worden ingesteld')
        if (!Number.isInteger(value) || value < d.duration.min || value > d.duration.max) throw fail(400, 'Ongeldige tijd')
        await this.ha.call('set_value', this.ent(id, 'duration'), { value }, 'number')
      } else throw fail(400, 'Onbekende opdracht')
    } finally { this.busy.delete(id) }
  }
}

module.exports = { Kitchen, K, OVEN_MODES, MW }
