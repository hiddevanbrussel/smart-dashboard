'use strict'
// Sage Home – Energie. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Energie ----------
const kwh = (v, d) => v == null ? '—' : nl(v, d ?? (Math.abs(v) >= 100 ? 0 : 1))
function loadEnergy(force) {
  const e = ui.energy
  const key = e.period + ':' + e.offset
  if (!force && (e.key === key || e.loading === key)) return
  e.loading = key
  call('GET', '/api/energy?period=' + e.period + '&offset=' + e.offset)
    .then(d => { if (e.loading !== key) return; e.data = d; e.key = key; e.error = ''; e.loading = ''; requestRender() })
    .catch(err => { if (e.loading !== key) return; e.error = err.message; e.loading = ''; requestRender() })
}

function energyChart(d) {
  const list = d.buckets
  const W = 300, H = 150, top = 8, base = 112, low = 132
  const self = b => Math.max(0, (b.solar || 0) - (b.export || 0))
  const max = Math.max(0.001, ...list.map(b => (b.import || 0) + self(b)))
  const maxOut = Math.max(0.001, ...list.map(b => b.export || 0))
  const bw = W / list.length, gap = Math.min(3, bw * 0.28)
  const every = list.length > 24 ? 5 : list.length > 12 ? 3 : 1
  const nowMs = Date.now() - skew
  const bars = list.map((b, i) => {
    const x = i * bw + gap / 2, w = bw - gap
    const hs = self(b) / max * (base - top), hi = (b.import || 0) / max * (base - top), he = (b.export || 0) / maxOut * (low - base - 4)
    const future = b.start > nowMs
    return `<g class="${future ? 'future' : ''}"><title>${safe(b.label)}: ${kwh(b.usage, 2)} kWh verbruikt</title>
 ${hs > 0 ? `<rect class="b-self" x="${x}" y="${base - hs}" width="${w}" height="${hs}" rx="${Math.min(2, w / 3)}"/>` : ''}
 ${hi > 0 ? `<rect class="b-grid" x="${x}" y="${base - hs - hi}" width="${w}" height="${hi}" rx="${Math.min(2, w / 3)}"/>` : ''}
 ${he > 0 ? `<rect class="b-out" x="${x}" y="${base + 2}" width="${w}" height="${he}" rx="${Math.min(2, w / 3)}"/>` : ''}
 ${i % every === 0 ? `<text x="${x + w / 2}" y="${H - 2}">${safe(b.label)}</text>` : ''}</g>`
  }).join('')
  return `<svg class="echart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="Energieverbruik per ${d.period === 'day' ? 'uur' : d.period === 'year' ? 'maand' : 'dag'}">
 <line x1="0" x2="${W}" y1="${base + 1}" y2="${base + 1}" class="axis"/>${bars}</svg>`
}

function energyPage() {
  const e = ui.energy
  if (!S.ha.configured) return frame('', topbar('Energie', false), '<div class="box">Stel HA_URL en HA_TOKEN in op de server om energie te tonen.</div>', 'energy')
  loadEnergy()
  const d = e.data && e.key === e.period + ':' + e.offset ? e.data : null
  const periods = [['day', 'Dag'], ['week', 'Week'], ['month', 'Maand'], ['year', 'Jaar']]
  let html = `<div class="segc" role="radiogroup" aria-label="Periode">${periods.map(([v, n]) => `<button role="radio" aria-checked="${e.period === v}" data-action="eperiod:${v}">${n}</button>`).join('')}</div>
 <div class="enav">${button('eprev', 'Vorige periode', icon('back'), 'round')}<b>${safe(d?.label || '…')}</b>${button('enext', 'Volgende periode', icon('arrow'), 'round', e.offset >= 0 ? 'disabled' : '')}</div>`
  if (e.error && !d) html += `<div class="box"><p class="warn">${safe(e.error)}</p></div>`
  else if (!d) html += '<p class="notice center">Laden…</p>'
  else if (d.empty) html += '<div class="box"><h3>Nog geen energiebronnen</h3><p>Stel het Energie-dashboard in Home Assistant in (Instellingen → Dashboards → Energie). Sage Home gebruikt dezelfde bronnen.</p></div>'
  else {
    const t = d.totals
    const live = S.ha.sensors.power ? sensorText(S.ha.sensors.power, 'power') : ''
    html += `<div class="box ehero"><small>Verbruikt</small><div class="big">${kwh(t.usage)}<span>kWh</span></div>
 ${d.offset === 0 && live && live !== '—' ? `<p class="live"><i></i>Nu ${live}${S.ha.sensors.solar ? ' · zon ' + sensorText(S.ha.sensors.solar, 'solar') : ''}</p>` : ''}
 ${energyChart(d)}
 <div class="legend">${d.configured.solar ? '<span><i class="b-self"></i>Eigen zon</span>' : ''}<span><i class="b-grid"></i>Van het net</span>${d.configured.solar ? '<span><i class="b-out"></i>Teruggeleverd</span>' : ''}</div></div>`
    const cards = [['plug', 'Van het net', kwh(t.import), 'kWh']]
    if (d.configured.solar) cards.push(['sun', 'Opgewekt', kwh(t.solar), 'kWh'], ['bolt', 'Teruggeleverd', kwh(t.export), 'kWh'], ['check', 'Eigen gebruik zon', t.selfShare == null ? '—' : t.selfShare, '%'])
    if (d.configured.gas) cards.push(['flame', 'Gas', kwh(t.gas, 1), 'm³'])
    html += '<div class="ecards">' + cards.map(([i, k, v, u]) => `<div class="ecard">${icon(i)}<small>${k}</small><b>${v}<span>${u}</span></b></div>`).join('') + '</div>'
    if (d.devices.length) {
      const top = d.devices[0].kwh
      html += '<h4>Grootste verbruikers</h4><div class="box devices">' + d.devices.map(x => `<div class="dev"><div class="row"><span class="name">${safe(x.name.replace(/\s*(energie|energy|verbruik)$/i, ''))}</span><b>${kwh(x.kwh, 1)} kWh</b></div><div class="meter"><i style="width:${Math.max(3, x.kwh / top * 100)}%"></i></div></div>`).join('') + '</div>'
    }
    html += '<small class="center">Bron: Energie-dashboard van Home Assistant</small>'
  }
  // Kop zoals bij Verlichting: grote titel, daaronder het verbruik van de gekozen periode.
  const sub = d && !d.empty ? kwh(d.totals.usage) + ' kWh · ' + d.label : ''
  const head = `<div class="lightsHead pageHead"><h1>Energie</h1>${button('go:more', 'Instellingen', icon('settings'), 'agBtn')}</div>${sub ? '<p class="pageSub">' + sub + '</p>' : ''}`
  return frame('energy pageTop lightsPage energyPage', '', head + html, 'energy')
}

// Eerstvolgende start van een timer, in de tijdzone van de browser.
