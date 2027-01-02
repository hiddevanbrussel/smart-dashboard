'use strict'
// Sage Home – Energie. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Energie (ontwerp Energie-Woning) ----------
// Bovenaan dezelfde woning als op Thuis: hetzelfde blijvende canvas (klein) of Woning Pro, met dezelfde weer- en dagstand
// (homeParts → ui.wxScene). Wisselen tussen Stroom/Gas of perioden tekent alleen het paneel opnieuw; syncWeather zet het
// bestaande canvas terug, de scène laadt dus nooit opnieuw en er wordt niets geschakeld.
const kwh = (v, d) => v == null ? '—' : nl(v, d ?? (Math.abs(v) >= 100 ? 0 : 1))
const E_PERIODS = [['live', 'Live'], ['day', 'Dag'], ['week', 'Week'], ['month', 'Maand'], ['year', 'Jaar']]
const eKey = (p, o) => p + ':' + (p === 'live' ? 0 : o)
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

// Actuele rij (blijft staan bij wisselen): verbruik W, zonnepanelen W, gasdebiet m³/u — of Gas vandaag uit de berekende
// dagdelta (nooit de meterstand). Onbekend ≠ 0.
const E_W = { W: 1, kW: 1000, MW: 1e6 }, E_FLOW = { 'm³/h': 1, 'm3/h': 1, 'm³/u': 1, 'L/h': .001, 'l/h': .001, 'L/min': .06, 'l/min': .06 }
function eNum(s, factors) {
  if (!s || ['unavailable', 'unknown'].includes(s.state)) return null
  const v = typeof s.value === 'number' ? s.value : Number(s.value ?? s.state), f = factors[s.unit]
  return Number.isFinite(v) && f && v >= 0 ? v * f : null
}
function eNowRow() {
  const se = S.ha.sensors || {}
  const w = (v, a) => v === null ? ['<span class="eUnk">Onbekend</span>', a] : [nl(v) + '<span class="u">W</span>', a]
  const flow = eNum(se.gasFlow, E_FLOW)
  let gas
  if (flow !== null) gas = ['Gas', nl(flow, 2) + '<span class="u">m³/u</span>', 'go:sensors']
  else {
    if (!eData('day', 0)) loadEnergy(false, 'day', 0)
    const t = eData('day', 0)?.totals?.gas
    gas = ['Gas vandaag', t == null ? '<span class="eUnk">Onbekend</span>' : nl(t, 2) + '<span class="u">m³</span>', 'go:sensors']
  }
  const rows = [['Verbruik', ...w(eNum(se.power, E_W), 'go:sensors')], ['Zonnepanelen', ...w(eNum(se.solar, E_W), 'go:sensors')], gas]
  return values(rows.map(([k, v]) => [k, v])).replace('class="numbers"', 'class="numbers eNow"')
}

// Grafiek: lijnen (stroom per uur/minuut), staven (overige perioden en gas). Ontbrekende intervallen zijn hiaten.
// Elk interval is een knop: tikken of pijltjestoetsen tonen interval en waarde.
function eTicks(max) {
  if (!(max > 0)) return [1, 0.5, 0]
  const p = 10 ** Math.floor(Math.log10(max)), top = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(x => x * p).find(x => x >= max * 1.02) || max
  return [top, top / 2, 0]
}
function eXLabels(d, list) {
  const n = list.length
  if (d.period === 'day') return [['00', 0], ['06', 6 / 24], ['12', 12 / 24], ['18', 18 / 24], ['24', 1]]
  if (d.period === 'live') return [0, 15, 30, 45, 60].map(m => [m === 60 ? 'nu' : clock(new Date(d.start + m * 6e4)), m / 60])
  if (d.period === 'week') return list.map((b, i) => [b.label, (i + .5) / n])
  if (d.period === 'month') return list.map((b, i) => [b.label, (i + .5) / n]).filter((x, i) => i % 7 === 0)
  return list.map((b, i) => [b.label.slice(0, 1).toUpperCase(), (i + .5) / n])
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
function eChart(d, gas) {
  const list = gas ? (d.gasBuckets || d.buckets) : d.buckets
  const unit = gas ? (d.gasBuckets ? 'm³' : d.unit.gas) : d.unit.elec
  const series = gas ? [['gas', 'Gas' + (d.period === 'day' ? ' per uur' : unit === 'm³/u' ? 'debiet' : '')]] : [['usage', 'Verbruik'], ...(d.configured.solar ? [['solar', 'Opwek']] : [])]
  const lines = !gas && (d.period === 'day' || d.period === 'live')
  const W = 300, H = 120, n = list.length, bw = W / n
  const max = Math.max(0, ...list.flatMap(b => series.map(([k]) => b[k] ?? 0)))
  const ticks = eTicks(max), top = ticks[0]
  const y = v => H - v / top * H
  const sel = ui.energy.sel != null && ui.energy.sel < n ? ui.energy.sel : null
  let art = ''
  if (lines) {
    for (const [k] of series) {
      // Opeenvolgende metingen vormen één pad; een hiaat begint een nieuw pad.
      let path = '', area = '', run = []
      const flush = () => { if (run.length > 1) { path += 'M' + run.map(p => p.join(',')).join('L'); if (k === 'solar') area += `M${run[0][0]},${H}L` + run.map(p => p.join(',')).join('L') + `L${run[run.length - 1][0]},${H}Z` } else if (run.length === 1) path += `M${run[0][0] - .8},${run[0][1]}h1.6`; run = [] }
      list.forEach((b, i) => { const v = b[k]; if (v == null) flush(); else run.push([+(i * bw + bw / 2).toFixed(2), +y(v).toFixed(2)]) })
      flush()
      if (area) art += `<path class="eArea" d="${area}"/>`
      art += `<path class="eLine ${k}" d="${path}" vector-effect="non-scaling-stroke"/>`
    }
  } else {
    const k2 = series.length
    list.forEach((b, i) => series.forEach(([k], j) => {
      const v = b[k]; if (v == null || v <= 0) return
      const gap = Math.min(bw * .28, 4), w = (bw - gap) / k2, x = i * bw + gap / 2 + j * w, h = Math.max(.8, v / top * H)
      art += `<rect class="eBar ${k}${sel === i ? ' on' : ''}" x="${x.toFixed(2)}" y="${(H - h).toFixed(2)}" width="${Math.max(.6, w - (k2 > 1 ? .6 : 0)).toFixed(2)}" height="${h.toFixed(2)}" rx="${Math.min(2, w / 3).toFixed(2)}"/>`
    }))
  }
  if (sel != null) {
    art = `<rect class="eSel" x="${(sel * bw).toFixed(2)}" y="0" width="${bw.toFixed(2)}" height="${H}"/>` + art
    if (lines) for (const [k] of series) { const v = list[sel][k]; if (v != null) art += `<circle class="eDot ${k}" cx="${(sel * bw + bw / 2).toFixed(2)}" cy="${y(v).toFixed(2)}" r="1"/>` }
  }
  const hits = list.map((b, i) => {
    const txt = eSpan(d, b, i, list) + ': ' + series.map(([k, n2]) => n2.replace(/ per uur|debiet/, '') + ' ' + eFmt(b[k], unit)).join(', ')
    return `<button type="button" class="eHit" data-action="esel:${i}" data-i="${i}" style="left:${(i / n * 100).toFixed(3)}%;width:${(100 / n).toFixed(3)}%" aria-label="${safe(txt)}" aria-pressed="${sel === i}" tabindex="${(sel ?? n - 1) === i ? 0 : -1}"></button>`
  }).join('')
  const read = sel != null ? `${safe(eSpan(d, list[sel], sel, list))} · ${series.map(([k, n2]) => `<b class="${k}">${safe(eFmt(list[sel][k], unit))}</b>`).join(' · ')}` : '<span class="eHint">Tik op de grafiek voor interval en waarde</span>'
  const legend = series.map(([k, n2]) => `<span><i class="${k}"></i>${safe(n2)}</span>`).join('')
  return `<div class="eLegend">${legend}<span class="eUnit">${safe(unit)}</span></div>
 <p class="eRead" aria-live="polite">${read}</p>
 <div class="ePlot"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${ticks.map(t => `<line class="eGrid" x1="0" x2="${W}" y1="${y(t).toFixed(2)}" y2="${y(t).toFixed(2)}" vector-effect="non-scaling-stroke"/>`).join('')}${art}</svg>
  <div class="eY" aria-hidden="true">${ticks.map(t => `<span style="top:${(100 - t / top * 100).toFixed(2)}%">${nl(t, t > 0 && t < 1 ? (t < .1 ? 2 : t * 10 % 1 ? 2 : 1) : t % 1 ? 1 : 0)}</span>`).join('')}</div>
  <div class="eHits" role="group" aria-label="Intervallen">${hits}</div></div>
 <div class="eX${lines || d.period === 'live' || d.period === 'day' ? ' edges' : ''}" aria-hidden="true">${eXLabels(d, list).map(([t, f]) => `<span style="left:${(f * 100).toFixed(2)}%">${safe(t)}</span>`).join('')}</div>`
}

function energyPage() {
  const e = ui.energy
  e.kind ||= 'elec'
  const h = homeParts()
  const pro = proOn(), tab = isTablet()
  const land = `<div class="land eLand ${h.darkSky ? 'nightsky' : ''}${pro ? ' pro' : ''}" style="--sky:${ui.wxTop || h.bar}" data-wxland>
 ${pro ? '<div class="pro-house proBox" data-prohouse><canvas class="proCanvas" aria-label="Woning met vijf ruimtes" role="img"></canvas></div>' : `<canvas class="wxCanvas${tab ? ' wide' : ''}" aria-hidden="true"></canvas>`}
 <h1>Energie</h1></div>`
  let body = ''
  if (!S.ha.configured) body = '<div class="box">Stel HA_URL en HA_TOKEN in op de server om energie te tonen.</div>'
  else {
    loadEnergy()
    const d = eData(), gas = e.kind === 'gas'
    body += eNowRow()
    body += `<div class="eKinds" role="radiogroup" aria-label="Energiesoort">${[['elec', 'Stroom', 'bolt'], ['gas', 'Gas', 'flame']].map(([k, n, i]) => `<button type="button" role="radio" class="${k}" aria-checked="${e.kind === k}" data-action="ekind:${k}">${icon(i)}${n}</button>`).join('')}</div>`
    const live = e.period === 'live'
    body += `<div class="eHead"><h2>${safe(d?.title || (live ? 'Afgelopen uur' : '…'))}</h2><div class="eWhen">${live ? '' : button('eprev', 'Vorige periode', icon('arrow'), 'eNav prev')}<span class="eDate">${safe(d?.date || '')}</span>${live ? '' : button('enext', 'Volgende periode', icon('arrow'), 'eNav', e.offset >= 0 ? 'disabled' : '')}</div></div>`
    const periods = `<div class="ePeriods" role="radiogroup" aria-label="Periode">${E_PERIODS.map(([v, n]) => `<button type="button" role="radio" aria-checked="${e.period === v}" data-action="eperiod:${v}">${n}</button>`).join('')}</div>`
    if (e.error && !d) body += `<div class="box"><p class="warn">${safe(e.error)}</p>${button('eretry', 'Opnieuw proberen', 'Opnieuw proberen', 'chip')}</div>`
    else if (!d) body += `<div class="eKeys eLoading" aria-busy="true"><div><b>…</b><small>Laden</small></div></div><div class="eCard">${periods}<p class="notice center">Laden…</p></div>`
    else if (d.empty) body += `<div class="eCard">${periods}<h3>Nog geen energiebronnen</h3><p>Stel het Energie-dashboard in Home Assistant in (Instellingen → Dashboards → Energie). Sage Home gebruikt dezelfde bronnen.</p></div>`
    else if (gas && !d.configured.gas) body += `<div class="eCard">${periods}<h3>Geen gasmeter gekoppeld</h3><p>Voeg je gasmeter toe in het Energie-dashboard van Home Assistant. Het actuele gasdebiet kies je bij Startscherm.</p>${button('go:sensors', 'Naar Startscherm-instellingen', 'Gasdebiet kiezen', 'chip')}</div>`
    else {
      const t = d.totals
      const unk = '<span class="eUnk">Onbekend</span>'
      const val = (v, u, dd) => v == null ? unk : kwh(v, dd) + `<span class="u">${u}</span>`
      const euro = v => v == null ? unk : '€ ' + nl(v, 2)
      let keys, note = ''
      if (gas) {
        const pct = t.gas != null && d.gasPrev != null && d.gasPrev > 0 ? Math.round((t.gas / d.gasPrev - 1) * 100) : null
        keys = [[`<span class="gasC">${val(t.gas, 'm³', 2)}</span>`, 'Gasverbruik'], [pct === null ? '—' : `<span class="${pct <= 0 ? 'save' : 'more'}">${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}%</span>`, d.prevLabel], [euro(t.gasCost), 'Kosten']]
        if (pct === null) note = t.gas != null && d.gasPrev === 0 ? 'Geen vergelijking: de vorige periode was 0 m³.' : 'Geen betrouwbare vergelijking met de vorige periode.'
        if (t.gasCost == null && d.gasCostNote) note += (note ? ' ' : '') + 'Kosten onbekend: ' + d.gasCostNote.charAt(0).toLowerCase() + d.gasCostNote.slice(1) + '.'
      } else {
        keys = [[val(t.usage, 'kWh'), 'Verbruik'], d.configured.solar ? [val(t.solar, 'kWh'), 'Opgewekt'] : [val(t.import, 'kWh'), 'Van het net'], [euro(t.cost), 'Kosten']]
        if (t.cost == null && d.costNote) note = 'Kosten onbekend: ' + d.costNote.charAt(0).toLowerCase() + d.costNote.slice(1) + '.'
      }
      body += `<div class="numbers eKeys">${keys.map(([v, k]) => `<div><b>${v}</b><small>${safe(k)}</small></div>`).join('')}</div>${note ? `<p class="eNote">${safe(note)}</p>` : ''}`
      const noLive = live && (gas ? !d.configured.gasFlow && !(d.gasBuckets || []).some(b => b.gas != null) : !d.configured.elecLive)
      body += `<div class="eCard">${periods}${noLive ? `<p class="eNote">${gas ? 'Geen gasmetingen in het afgelopen uur.' : 'Kies een vermogenssensor voor verbruik of zonnepanelen om het afgelopen uur te zien.'}</p>${button('go:sensors', 'Naar Startscherm-instellingen', 'Sensoren kiezen', 'chip')}` : eChart(d, gas)}</div>`
      if (!gas) {
        const list = (d.power || []).filter(x => Number.isFinite(x.w) && x.w > 0)
        if (list.length) {
          const top = list[0].w
          body += `<div class="eCard eDevs"><h3>Grootste verbruikers nu</h3>${list.map(x => `<div class="eDev"><div class="row"><span class="name">${safe(x.name.replace(/\s*(energie|energy|verbruik|vermogen)$/i, ''))}</span><b>${nl(x.w)} W</b></div><div class="meter"><i style="width:${Math.max(3, x.w / top * 100).toFixed(1)}%"></i></div></div>`).join('')}</div>`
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
