'use strict'
// Sage Home – Klimaat (climate.*). Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Klimaat (climate.*, ontwerp 'Klimaat in Apparaten') ----------
// Alles uit Home Assistant: current_temperature groot, temperature (of low/high) als doel, hvac_action als activiteit.
// Slepen en toetsen werken lokaal bij; bij loslaten één set_temperature, ± gebundeld binnen 350 ms. Openen stuurt nooit iets.
const isClimate = d => d.id.startsWith('climate.')
const isCamera = d => d.kind === 'camera'
const isKitchen = d => d.kind === 'oven' || d.kind === 'microwave' || d.kind === 'dishwasher'
const CLIM_MODE = { off: 'Uit', heat: 'Verwarmen', cool: 'Koelen', heat_cool: 'Verwarmen en koelen', auto: 'Automatisch', dry: 'Drogen', fan_only: 'Ventileren' }
const CLIM_ACT = { heating: 'Verwarmt', preheating: 'Voorverwarmen', cooling: 'Koelt', idle: 'Stand-by', drying: 'Droogt', fan: 'Ventileert', defrosting: 'Ontdooit' }
const CLIM_SVG = {
  heat: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 13.5V5a3 3 0 0 0-6 0v8.5a5 5 0 1 0 6 0ZM11 9v9m6-12h3m-3 4h2"/></svg>',
  cool: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4M20 14l-4 1 1 4M4 14l4 1-1 4M20 10l-4-1 1-4"/></svg>'
}
const climGone = c => !S.ha.connected || ['unknown', 'unavailable'].includes(c.state)
const climOn = c => !climGone(c) && c.state !== 'off'
const climT = (v, c) => v == null ? '—' : v.toLocaleString(LOC, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + (c.unit === '°F' ? '°F' : '°')
const climSay = (v, c) => v == null ? 'onbekend' : v.toLocaleString(LOC, { maximumFractionDigits: 1 }) + (c.unit === '°F' ? ' graden Fahrenheit' : ' graden')
// Kleur: uit de activiteit (heating/cooling/idle). Uit gaat voor; zonder activiteit de ingestelde stand.
function climTone(c) {
  if (climGone(c)) return 'gone'
  if (c.state === 'off') return 'off'
  const a = c.action
  if (a === 'heating' || a === 'preheating') return 'heat'
  if (a === 'cooling') return 'cool'
  if (a && a !== 'off') return 'idle'
  return c.state === 'cool' ? 'coolmode' : c.state === 'heat' ? 'heatmode' : 'idle'
}
function climStatus(c) {
  if (climGone(c)) return 'Geen verbinding'
  if (c.state === 'off') return 'Uit'
  return (c.action && CLIM_ACT[c.action]) || CLIM_MODE[c.state] || c.state
}
const climIcon = c => CLIM_SVG[['cool', 'coolmode'].includes(climTone(c)) || (c.state === 'off' && c.modes.includes('cool')) ? 'cool' : 'heat']
const climTargetText = c => c.can.range ? climT(c.low, c) + ' – ' + climT(c.high, c) : c.can.target && c.target != null ? climT(c.target, c) : ''
