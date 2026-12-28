// Kaartgrootte en korte status voor keukenkaarten (oven, magnetron).
// Vertaald uit het ontwerp 'Keuken-apparaten' (src/kaartkeuze.mjs, met tests); browserversie zonder modules.
// Toevoegingen: vaatwasser (resttijd in minuten) en fase 'action' (het apparaat vraagt een handeling) → 'Actie nodig'.
const KK_SUPPORTED = new Set(['oven', 'microwave', 'dishwasher'])
const kkValid = s => s === 'large' || s === 'small'
const kkEditable = d => (KK_SUPPORTED.has(d?.kind) || d?.kind === 'camera') && typeof d.id === 'string' && !!d.id.trim()
function kkSizeFor(d, saved = {}) {
  if (!kkEditable(d)) return d?.size
  if (Object.hasOwn(saved, d.id) && kkValid(saved[d.id])) return saved[d.id]
  return kkValid(d.size) ? d.size : 'small'
}
function kkBeginEdit(devices, saved = {}) {
  return Object.fromEntries(devices.filter(kkEditable).map(d => [d.id, kkSizeFor(d, saved)]))
}
function kkChangeSize(draft, id, size) {
  if (!Object.hasOwn(draft, id) || !kkValid(size)) throw Error('Ongeldige kaart of grootte')
  return { ...draft, [id]: size }
}
function kkChanges(devices, initial, draft) {
  return Object.fromEntries(devices.filter(kkEditable)
    .filter(({ id }) => Object.hasOwn(initial, id) && Object.hasOwn(draft, id) && kkValid(draft[id]) && initial[id] !== draft[id])
    .map(({ id }) => [id, draft[id]]))
}
function kkCompactStatus({ kind, phase, currentC, remainingSeconds }) {
  if (!KK_SUPPORTED.has(kind)) return null
  switch (phase) {
    case 'idle': return 'Stand-by'
    case 'off': return 'Uit'
    case 'ready': return 'Op temperatuur'
    case 'pause': return 'Gepauzeerd'
    case 'done': return 'Klaar'
    case 'error': return 'Storing'
    case 'action': return 'Actie nodig'
    case 'unavailable': return 'Geen verbinding'
    case 'heat': return Number.isFinite(currentC) ? Math.round(currentC) + ' °C' : 'Voorverwarmen'
    case 'run': {
      if (!Number.isFinite(remainingSeconds) || remainingSeconds <= 0) return 'Bezig'
      const t = Math.ceil(remainingSeconds)
      if (kind !== 'microwave') return 'Nog ' + Math.ceil(t / 60) + ' min'
      return 'Nog ' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')
    }
    default: return 'Onbekend'
  }
}
