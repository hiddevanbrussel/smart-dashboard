'use strict'
// Sage Home – Energie. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Energie (ontwerp Energie-Woning) ----------
// Bovenaan dezelfde woning als op Thuis: hetzelfde blijvende canvas (klein) of Woning Pro, met dezelfde weer- en dagstand
// (homeParts → ui.wxScene). Wisselen tussen Stroom/Gas of perioden tekent alleen het paneel opnieuw; syncWeather zet het
// bestaande canvas terug, de scène laadt dus nooit opnieuw en er wordt niets geschakeld.
const kwh = (v, d) => v == null ? '—' : nl(v, d ?? (Math.abs(v) >= 100 ? 0 : 1))
const E_PERIODS = [['live', 'Live'], ['day', 'Dag'], ['week', 'Week'], ['month', 'Maand'], ['year', 'Jaar']]
const eKey = (p, o) => p + ':' + o
function loadEnergy(force, period = ui.energy.period, offset = ui.energy.offset) {
  const e = ui.energy, key = eKey(period, offset)
  e.cache ||= new Map()
  const hit = e.cache.get(key), ttl = period === 'live' ? 30000 : offset === 0 ? 60000 : 900000
  if (!force && hit && Date.now() - hit.at < ttl) return
  if ((e.pending ||= new Set()).has(key)) return
  e.pending.add(key)
  call('GET', '/api/energy?period=' + period + '&offset=' + offset)
    .then(d => { e.cache.set(key, { at: Date.now(), data: d }); if (e.cache.size > 30) e.cache.delete(e.cache.keys().next().value); if (key === eKey(e.period, e.offset)) e.error = '' })
    .catch(err => { if (key === eKey(e.period, e.offset)) e.error = err.message })
    .finally(() => { e.pending.delete(key); requestRender() })
}
const eData = (p = ui.energy.period, o = ui.energy.offset) => ui.energy.cache?.get(eKey(p, o))?.data || null

// ---------- Bronnen: Stroom, Opwek, Gas vandaag (ontwerp Energie-Periode) ----------
// Actuele waarden blijven staan bij terugbladeren: vermogen (W) uit de gekozen sensoren, gas uit de dagdelta van de
// statistieken van vandaag (nooit de meterstand). Onbekend is een streepje, een echte nul blijft 0.
const E_W = { W: 1, kW: 1000, MW: 1e6 }
function eNum(s, factors) {
  if (!s || ['unavailable', 'unknown'].includes(s.state)) return null
  const v = typeof s.value === 'number' ? s.value : Number(s.value ?? s.state), f = factors[s.unit]
  return Number.isFinite(v) && f && v >= 0 ? v * f : null
}
const E_SRC = [['elec', 'Stroom', 'bolt'], ['solar', 'Opwek', 'sun'], ['gas', 'Gas vandaag', 'flame']]
function eNow(k) {
  const se = S.ha.sensors || {}
  if (k === 'elec') return [eNum(se.power, E_W), 'W', 0]
  if (k === 'solar') return [eNum(se.solar, E_W), 'W', 0]
  if (!eData('day', 0)) loadEnergy(false, 'day', 0)
  return [eData('day', 0)?.totals?.gas ?? null, 'm³', 2]
}
function eSources() {
  return `<div class="eSrcs" role="radiogroup" aria-label="Energiebron">${E_SRC.map(([k, n, ic]) => {
    const [v, u, dd] = eNow(k)
    const val = v == null ? '–<span class="sr">onbekend</span>' : nl(v, dd) + `<small>${u}</small>`
    return `<button type="button" role="radio" class="eSrc k-${k}" aria-checked="${ui.energy.kind === k}" data-action="ekind:${k}" aria-label="${safe(n + ', ' + (v == null ? 'onbekend' : nl(v, dd) + ' ' + u))}"><span class="eSrcL">${icon(ic)}${n}</span><b>${val}</b></button>`
  }).join('')}</div>`
}

// ---------- Periode: pijlen en één knop met zwevend menu ----------
const E_MENU = [['live', 'Live', 'Afgelopen uur'], ['day', 'Dag', 'Vandaag'], ['week', 'Week', 'Laatste 7 dagen'], ['month', 'Maand', 'Deze maand'], ['year', 'Jaar', 'Dit jaar']]
const E_NOW = { live: 'Live', day: 'Vandaag', week: 'Laatste 7 dagen', month: 'Deze maand', year: 'Dit jaar' }
const E_MIN = { live: -240, day: -400, week: -400, month: -400, year: -400 }
function ePeriodRow(d) {
  const e = ui.energy, label = e.offset === 0 ? E_NOW[e.period] : d?.pill || '…'
  const menu = e.menu ? `<button class="devShade eShade" data-action="emenu" tabindex="-1" aria-hidden="true"></button><div class="eMenu" role="menu" aria-label="Periode">${E_MENU.map(([v, n, sub]) => `<button role="menuitemradio" aria-checked="${e.period === v}" data-action="eperiod:${v}"><i aria-hidden="true">${e.period === v ? '✓' : ''}</i><b>${n}</b><small>${sub}</small></button>`).join('')}</div>` : ''
  return `<div class="ePer">${button('eprev', 'Vorige periode', icon('chevl'), 'eNav', e.offset <= E_MIN[e.period] ? 'disabled' : '')}${button('emenu', 'Periode: ' + label, `<span>${safe(label)}</span>${icon('down')}`, 'ePill', `aria-haspopup="menu" aria-expanded="${!!e.menu}"`)}${button('enext', 'Volgende periode', icon('chevl'), 'eNav next', e.offset >= 0 ? 'disabled' : '')}${menu}</div>`
}

// ---------- Grafiek ----------
// Stroom en Opwek: lijn met zachte vulling (Live, Dag), staven voor langere perioden. Gas: altijd afgeronde staven.
// Ontbrekende intervallen zijn hiaten. Tikken of horizontaal slepen toont tijdvak en waarde; pijltjestoetsen ook.
function eTicks(max) {
  if (!(max > 0)) return [1, 0.5, 0]
  const p = 10 ** Math.floor(Math.log10(max)), top = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(x => x * p).find(x => x >= max * 1.02) || max
  return [top, top / 2, 0]
}
function eXLabels(d, list) {
  const n = list.length
  if (d.period === 'day') return [['00:00', 0], ['06:00', 6 / 24], ['12:00', 12 / 24], ['18:00', 18 / 24], ['24:00', 1]]
  if (d.period === 'live') return [0, 15, 30, 45, 60].map(m => [clock(new Date(d.start + m * 6e4)), m / 60])
  if (d.period === 'week') return list.map((b, i) => [b.label, (i + .5) / n])
  if (d.period === 'month') return list.map((b, i) => [b.label, (i + .5) / n]).filter((x, i) => i % 7 === 0)
  return list.map((b, i) => [b.label, (i + .5) / n]).filter((x, i) => i % 3 === 0)
}
function eFmt(v, unit) {
  if (v == null) return 'geen meting'
  const d = unit === 'm³/u' || unit === 'm³' ? (v < 10 ? 2 : 1) : unit === 'kW' ? 2 : v < 10 ? 2 : 1
  return nl(v, d) + ' ' + unit
}
function eSpan(d, b, i, list) {
  const a = new Date(b.start)
  if (d.period === 'live') return clock(a)
  if (d.period === 'day') { const z = new Date(list[i + 1]?.start ?? d.end); return clock(a) + '–' + clock(z) }
  if (d.period === 'year') return a.toLocaleDateString(LOC, { month: 'long', year: 'numeric' })
  return a.toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short' })
}
function eSeries(d, kind) {
  if (kind === 'gas') return { list: d.gasBuckets || d.buckets, key: 'gas', unit: d.gasBuckets ? 'm³' : d.unit.gas, lines: false }
  return { list: d.buckets, key: kind === 'solar' ? 'solar' : 'usage', unit: d.unit.elec, lines: d.period === 'day' || d.period === 'live' }
}
function eChart(d, kind) {
  const { list, key, unit, lines } = eSeries(d, kind)
  const W = 300, H = 120, n = list.length, bw = W / n
  const max = Math.max(0, ...list.map(b => b[key] ?? 0))
  const ticks = eTicks(max), top = ticks[0]
  const y = v => H - v / top * H, cx = i => i * bw + bw / 2
  const sel = ui.energy.sel != null && ui.energy.sel < n ? ui.energy.sel : null
  let art = ''
  if (lines) {
    // Vloeiende lijn (middelpunt-Bézier) per aaneengesloten reeks; een hiaat begint een nieuwe reeks.
    let path = '', area = '', run = []
    const flush = () => {
      if (run.length > 1) {
        let p = `M${run[0][0]},${run[0][1]}`
        for (let j = 1; j < run.length; j++) { const m = ((run[j - 1][0] + run[j][0]) / 2).toFixed(2); p += `C${m},${run[j - 1][1]} ${m},${run[j][1]} ${run[j][0]},${run[j][1]}` }
        path += p; area += p + `V${H}H${run[0][0]}Z`
      } else if (run.length === 1) path += `M${run[0][0] - .8},${run[0][1]}h1.6`
      run = []
    }
    list.forEach((b, i) => { const v = b[key]; if (v == null) flush(); else run.push([+cx(i).toFixed(2), +y(v).toFixed(2)]) })
    flush()
    art += `<defs><linearGradient id="eFill" x2="0" y2="1"><stop offset="0" class="eStop1"/><stop offset="1" class="eStop2"/></linearGradient></defs><path class="eArea" d="${area}"/><path class="eLine" d="${path}" vector-effect="non-scaling-stroke"/>`
  } else {
    list.forEach((b, i) => {
      const v = b[key]; if (v == null || v <= 0) return
      const w = bw * .64, h = Math.max(.8, v / top * H)
      art += `<rect class="eBar${sel === i ? ' on' : ''}" x="${(cx(i) - w / 2).toFixed(2)}" y="${(H - h).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="${Math.min(3, w / 3).toFixed(2)}"/>`
    })
  }
  // Punt op de laatste meting van de lopende periode.
  let last = -1
  if (lines && d.offset === 0) for (let i = n - 1; i >= 0; i--) if (list[i][key] != null) { last = i; break }
  const dot = (i, cls) => list[i]?.[key] != null ? `<span class="eDot ${cls}" style="left:${(cx(i) / W * 100).toFixed(2)}%;top:${(y(list[i][key]) / H * 100).toFixed(2)}%"></span>` : ''
  const labels = list.map((b, i) => eSpan(d, b, i, list) + ' · ' + eFmt(b[key], unit))
  const hits = labels.map((txt, i) => `<button type="button" class="eHit" data-action="esel:${i}" data-i="${i}" style="left:${(i / n * 100).toFixed(3)}%;width:${(100 / n).toFixed(3)}%" aria-label="${safe(txt)}" aria-pressed="${sel === i}" tabindex="${(sel ?? n - 1) === i ? 0 : -1}"></button>`).join('')
  const tip = sel != null ? `style="left:${Math.max(12, Math.min(88, cx(sel) / W * 100)).toFixed(2)}%"` : 'hidden'
  return `<div class="eChart" data-n="${n}">
 <div class="ePlot"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${ticks.map(t => `<line class="eGrid" x1="0" x2="${W}" y1="${y(t).toFixed(2)}" y2="${y(t).toFixed(2)}" vector-effect="non-scaling-stroke"/>`).join('')}${art}</svg>
  <i class="eCur" ${sel != null ? `style="left:${(cx(sel) / W * 100).toFixed(2)}%"` : 'hidden'}></i>${last >= 0 ? dot(last, 'end') : ''}${lines && sel != null ? dot(sel, 'sel') : ''}
  <output class="eTip" ${tip}>${sel != null ? safe(labels[sel]) : ''}</output>
  <div class="eY" aria-hidden="true"><em>${safe(unit)}</em>${ticks.map(t => `<span style="top:${(100 - t / top * 100).toFixed(2)}%">${Number(t.toFixed(3)).toLocaleString(LOC)}</span>`).join('')}</div>
  <div class="eHits" role="group" aria-label="Meetwaarden per tijdvak, ${safe(unit)}">${hits}</div></div>
 <div class="eX${lines ? ' edges' : ''}" aria-hidden="true">${eXLabels(d, list).map(([t, f]) => `<span style="left:${(f * 100).toFixed(2)}%">${safe(t)}</span>`).join('')}</div>
 <p class="sr" aria-live="polite">${sel != null ? safe(labels[sel]) : ''}</p></div>`
}
// Tijdvak tonen zonder het hele scherm opnieuw te tekenen (slepen blijft vloeiend; de scène blijft staan).
function eShow(i) {
  const c = main.querySelector('.eChart'); if (!c) return
  const hits = [...c.querySelectorAll('.eHit')], n = hits.length
  if (!n) return
  i = Math.max(0, Math.min(n - 1, i))
  if (ui.energy.sel === i) return
  ui.energy.sel = i
  render()
}

function energyPage() {
  const e = ui.energy
  if (!['elec', 'solar', 'gas'].includes(e.kind)) e.kind = 'elec'
  const h = homeParts()
  const pro = proOn(), tab = isTablet()
  const land = `<div class="land eLand ${h.darkSky ? 'nightsky' : ''}${pro ? ' pro' : ''}" style="--sky:${ui.wxTop || h.bar}" data-wxland>
 ${pro ? '<div class="pro-house proBox" data-prohouse><canvas class="proCanvas" aria-label="Woning met vijf ruimtes" role="img"></canvas></div>' : `<canvas class="wxCanvas${tab ? ' wide' : ''}" aria-hidden="true"></canvas>`}
 <h1>Energie</h1></div>`
  let body = ''
  if (!S.ha.configured) body = '<div class="box">Stel HA_URL en HA_TOKEN in op de server om energie te tonen.</div>'
  else {
    loadEnergy()
    const d = eData(), k = e.kind
    body += eSources()
    const miss = ['power', 'solar'].filter(x => !S.settings.sensors?.[x])
    if (miss.length && isAdmin()) body += `<div class="eSetup">${button('go:energyset', 'Sensoren kiezen voor stroom en opwek', icon('sliders') + '<span>' + (miss.length === 2 ? 'Stroom en opwek instellen' : miss[0] === 'power' ? 'Stroom instellen' : 'Opwek instellen') + '</span>', 'chip')}</div>`
    body += ePeriodRow(d)
    const unk = '–<span class="sr">onbekend</span>'
    if (e.error && !d) body += `<div class="eMsg"><p class="warn">${safe(e.error)}</p>${button('eretry', 'Opnieuw proberen', 'Opnieuw proberen', 'chip')}</div>`
    else if (!d) body += '<div class="eStats eLoading" aria-busy="true"><div><span>Laden…</span><b>&nbsp;</b></div></div><div class="eChart eLoading"><div class="ePlot"></div></div>'
    else if (d.empty) body += '<div class="eMsg"><h3>Nog geen energiebronnen</h3><p>Stel het Energie-dashboard in Home Assistant in (Instellingen → Dashboards → Energie). Sage Home gebruikt dezelfde bronnen.</p></div>'
    else if (k === 'gas' && !d.configured.gas) body += `<div class="eMsg"><h3>Geen gasmeter gekoppeld</h3><p>Voeg je gasmeter toe in het Energie-dashboard van Home Assistant.</p></div>`
    else if (k === 'solar' && !d.configured.solar && !(d.buckets || []).some(b => b.solar != null)) body += `<div class="eMsg"><h3>Geen zonnepanelen gekoppeld</h3><p>Voeg je omvormer toe in het Energie-dashboard van Home Assistant. Het actuele vermogen kies je bij Startscherm.</p>${isAdmin() ? button('go:sensors', 'Naar Startscherm-instellingen', 'Sensor kiezen', 'chip') : ''}</div>`
    else {
      const t = d.totals, live = d.period === 'live'
      const [name, total, unit, second, secondName, note] = k === 'gas' ? ['Gasverbruik', t.gas, 'm³', t.gasCost == null ? null : '€ ' + nl(t.gasCost, 2), 'Kosten', t.gasCost == null ? d.gasCostNote : '']
        : k === 'solar' ? ['Opgewekt', t.solar, 'kWh', t.selfUsed == null ? null : kwh(t.selfUsed, live ? 2 : undefined) + ' kWh', 'Zelf gebruikt', '']
        : ['Stroomverbruik', t.usage, 'kWh', t.cost == null ? null : '€ ' + nl(t.cost, 2), 'Kosten', t.cost == null ? d.costNote : '']
      const big = total == null ? unk : kwh(total, k === 'gas' || live ? 2 : undefined) + `<small>${unit}</small>`
      body += `<div class="eStats"><div><span>${name}</span><b class="eTotal">${big}</b></div>${second == null ? '' : `<div><span>${secondName}</span><b>${safe(second)}</b></div>`}</div>`
      if (note) body += `<p class="eNote">Kosten onbekend: ${safe(note.charAt(0).toLowerCase() + note.slice(1))}.</p>`
      const noLive = live && (k === 'gas' ? !d.configured.gasFlow && !(d.gasBuckets || []).some(b => b.gas != null) : !(d.buckets || []).some(b => b[k === 'solar' ? 'solar' : 'usage'] != null))
      body += noLive ? `<div class="eMsg"><p>${k === 'gas' ? 'Geen gasmetingen in dit uur.' : 'Geen vermogensmetingen in dit uur. Kies een vermogenssensor bij Startscherm.'}</p>${isAdmin() && k !== 'gas' ? button('go:sensors', 'Naar Startscherm-instellingen', 'Sensoren kiezen', 'chip') : ''}</div>` : eChart(d, k)
      if (k === 'elec') {
        const list = (d.power || []).filter(x => Number.isFinite(x.w) && x.w > 0)
        if (list.length) {
          const top = list[0].w
          body += `<div class="eDevs"><h3>Grootste verbruikers nu</h3>${list.map(x => `<div class="eDev"><div class="row"><span class="name">${safe(x.name.replace(/\s*(energie|energy|verbruik|vermogen)$/i, ''))}</span><b>${nl(x.w)} W</b></div><div class="meter"><i style="width:${Math.max(3, x.w / top * 100).toFixed(1)}%"></i></div></div>`).join('')}</div>`
        }
      }
    }
  }
  // Tablet: dezelfde tabletpagina als Apparaten (brede scène als band bovenaan), zelfde volgorde en bediening.
  if (tab) return `<div class="phone tab tabPage energyFront eTab" data-kind="${e.kind}" style="--homeSky:${ui.wxTop || h.bar}"><div class="tabUnit"><div class="tabScreen" ${ui.modal ? 'inert' : ''}><div class="scroll tScroll">${land}
 <div class="dock eDock">${banner()}${body}</div></div>${nav('energy')}</div></div>${tabOverlay()}</div>`
  return `<div class="phone front energyFront hasnav" data-kind="${e.kind}" style="--homeSky:${ui.wxTop || h.bar}"><div ${ui.modal ? 'inert' : ''}><div class="scroll pagescroll">${land}
 <div class="dock eDock">${banner()}${body}</div></div>
 ${nav('energy')}</div>${overlay()}</div>`
}

// Eerstvolgende start van een timer, in de tijdzone van de browser.
