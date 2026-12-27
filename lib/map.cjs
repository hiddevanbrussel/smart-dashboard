'use strict'
// Zet een ValetudoMap om naar een compacte vorm voor de app:
// vlakken als SVG-paden (rechthoeken samengevoegd), entiteiten in kaartpixels.

function pixelsOf(layer) {
  const out = []
  const c = layer.compressedPixels
  if (Array.isArray(c) && c.length) {
    for (let i = 0; i + 2 < c.length; i += 3) out.push([c[i], c[i + 1], c[i + 2]])
  } else if (Array.isArray(layer.pixels)) {
    for (let i = 0; i + 1 < layer.pixels.length; i += 2) out.push([layer.pixels[i], layer.pixels[i + 1], 1])
  }
  return out
}

// Pixels → horizontale stroken per rij → verticaal samengevoegde rechthoeken → één pad.
function toPath(pixels, bounds) {
  const rows = new Map()
  for (const [x, y, n] of pixels) {
    if (!rows.has(y)) rows.set(y, [])
    rows.get(y).push([x, n])
    bounds.minX = Math.min(bounds.minX, x); bounds.maxX = Math.max(bounds.maxX, x + n)
    bounds.minY = Math.min(bounds.minY, y); bounds.maxY = Math.max(bounds.maxY, y + 1)
  }
  const runsByRow = [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([y, list]) => {
    list.sort((a, b) => a[0] - b[0])
    const merged = []
    for (const [x, n] of list) {
      const last = merged[merged.length - 1]
      if (last && last[0] + last[1] >= x) last[1] = Math.max(last[1], x + n - last[0])
      else merged.push([x, n])
    }
    return [y, merged]
  })
  const rects = []
  let open = new Map()
  for (const [y, runs] of runsByRow) {
    const next = new Map()
    for (const [x, n] of runs) {
      const key = x + ':' + n
      const r = open.get(key)
      if (r && r.y + r.h === y) { r.h++; next.set(key, r) }
      else { const nr = { x, y, w: n, h: 1 }; rects.push(nr); next.set(key, nr) }
    }
    open = next
  }
  return rects.map(r => `M${r.x} ${r.y}h${r.w}v${r.h}h-${r.w}z`).join('')
}

function convert(map) {
  if (!map || !Array.isArray(map.layers)) return null
  const ps = map.pixelSize || 5
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  const floor = [], walls = [], segments = []
  for (const layer of map.layers) {
    const px = pixelsOf(layer)
    if (!px.length) continue
    if (layer.type === 'floor') floor.push(toPath(px, bounds))
    else if (layer.type === 'wall') walls.push(toPath(px, bounds))
    else if (layer.type === 'segment') {
      const path = toPath(px, bounds)
      const d = layer.dimensions
      let cx = d?.x?.mid, cy = d?.y?.mid
      if (typeof cx !== 'number' || typeof cy !== 'number') {
        let sx = 0, sy = 0, cnt = 0
        for (const [x, y, n] of px) { sx += (x + n / 2) * n; sy += y * n; cnt += n }
        cx = sx / cnt; cy = sy / cnt
      }
      const id = String(layer.metaData?.segmentId ?? '')
      if (!id) continue
      segments.push({ id, name: layer.metaData?.name || '', path, cx: Math.round(cx), cy: Math.round(cy), area: layer.metaData?.area ? Math.round(layer.metaData.area / 10000) : null })
    }
  }
  if (!isFinite(bounds.minX)) return null
  const pt = (x, y) => [Math.round(x / ps * 10) / 10, Math.round(y / ps * 10) / 10]
  const entities = { robot: null, charger: null, path: '', nogo: [], vwalls: [] }
  for (const e of map.entities || []) {
    const p = e.points || []
    if (e.type === 'robot_position' && p.length >= 2) entities.robot = { x: pt(p[0], p[1])[0], y: pt(p[0], p[1])[1], angle: e.metaData?.angle ?? 0 }
    else if (e.type === 'charger_location' && p.length >= 2) entities.charger = { x: pt(p[0], p[1])[0], y: pt(p[0], p[1])[1] }
    else if (e.type === 'path' && p.length >= 4) {
      // Pad uitdunnen tot hooguit ~1500 punten.
      const step = Math.max(1, Math.floor(p.length / 2 / 1500))
      const pts = []
      for (let i = 0; i + 1 < p.length; i += 2 * step) pts.push(pt(p[i], p[i + 1]).join(' '))
      entities.path += 'M' + pts.join('L')
    }
    else if ((e.type === 'no_go_area' || e.type === 'no_mop_area') && p.length >= 6) {
      const pts = []
      for (let i = 0; i + 1 < p.length; i += 2) pts.push(pt(p[i], p[i + 1]).join(' '))
      entities.nogo.push({ type: e.type, d: 'M' + pts.join('L') + 'Z' })
    }
    else if (e.type === 'virtual_wall' && p.length >= 4) entities.vwalls.push('M' + pt(p[0], p[1]).join(' ') + 'L' + pt(p[2], p[3]).join(' '))
  }
  const pad = 6
  return {
    box: [bounds.minX - pad, bounds.minY - pad, bounds.maxX - bounds.minX + 2 * pad, bounds.maxY - bounds.minY + 2 * pad],
    floor: floor.join(''), wall: walls.join(''), segments: segments.sort((a, b) => a.cy - b.cy || a.cx - b.cx), ...entities
  }
}

module.exports = { convert, toPath }
