'use strict'
// Sage Home – Haptiek. Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Haptiek ----------
// Lichte tik bij bediening, alleen waar de browser trillen ondersteunt (Android). iOS heeft geen trilfunctie voor
// webapps; de schakelaar-truc werkt sinds iOS 26.5 niet meer en is weggehaald.
const HAPTIC_KINDS = new Set(['nav', 'toggle', 'power', 'lamptoggle', 'lampflip', 'light', 'switch', 'mcpp', 'mediaact', 'mplay', 'mfrom', 'mlist', 'madd', 'mjoin',
  'fav', 'favset', 'coveract', 'climmode', 'climstep', 'scene', 'start', 'cmd', 'cmdok', 'preset', 'areamove', 'navmove', 'navadd', 'navdel', 'navswap', 'navsave', 'navlabels', 'mtab', 'mfav', 'mspk', 'mspkset', 'mrow', 'mrowmove', 'mlpplay', 'mlpnext', 'mlpadd', 'mqedit', 'rgb', 'kcprog', 'csset', 'lfilter', 'eperiod', 'agtoday'])
const haptic = () => { try { navigator.vibrate?.(8) } catch {} }

// Sleepbare lijsten (dragList/dragRow): slepen aan de greep, loslaten = één ±n-actie.
;(function listDrag() {
  let d = null
  main.addEventListener('pointerdown', e => {
    const h = e.target.closest?.('.dragList .dragGrip:not(.off)')
    if (!h) return
    const row = h.closest('.dragRow'), list = row.closest('.dragList')
    const rows = [...list.children].filter(r => r.classList.contains('dragRow'))
    const gap = rows[1] ? rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().bottom : 0
    d = { row, rows, kind: list.dataset.drag, from: rows.indexOf(row), to: rows.indexOf(row), y: e.clientY, h: row.getBoundingClientRect().height + gap }
    ui.dragging = true; row.classList.add('dragging'); h.setPointerCapture?.(e.pointerId); e.preventDefault()
  })
  main.addEventListener('pointermove', e => {
    if (!d) return
    const dy = Math.max(-d.from * d.h - 8, Math.min((d.rows.length - 1 - d.from) * d.h + 8, e.clientY - d.y))
    d.row.style.transform = `translateY(${dy}px)`
    const to = Math.max(0, Math.min(d.rows.length - 1, d.from + Math.round(dy / d.h)))
    if (to !== d.to) {
      d.to = to
      d.rows.forEach((r, i) => { if (r === d.row) return; const shift = d.from < to ? (i > d.from && i <= to ? -d.h : 0) : (i < d.from && i >= to ? d.h : 0); r.style.transform = shift ? `translateY(${shift}px)` : '' })
    }
  })
  const end = () => {
    if (!d) return
    const { row, rows, kind, from, to } = d; d = null
    ui.dragging = false; row.classList.remove('dragging')
    rows.forEach(r => { r.style.transform = '' })
    if (from !== to && kind) handle(kind + ':' + row.dataset.key + ':' + (to - from))
    else requestRender()
  }
  main.addEventListener('pointerup', end); main.addEventListener('pointercancel', end)
})()

// Omlaag vegen sluit het weervenster en de keuzevensters (alleen als de inhoud bovenaan staat).
;(function swipeClose() {
  let st = null
  main.addEventListener('touchstart', e => {
    const sh = e.target.closest?.('.wxSheet, .shade > aside, .controls, .mp')
    if (!sh || e.touches.length !== 1 || e.target.closest('input, select, .plunger, .rollbar, .cbar, .scrolltags, [data-fav-dim], .mpVol, .mpSeek, .mpSlider, .dragGrip')) return
    st = { sh, y: e.touches[0].clientY, x: e.touches[0].clientX, t: Date.now(), dy: 0, on: false }
  }, { passive: true })
  main.addEventListener('touchmove', e => {
    if (!st) return
    const dy = e.touches[0].clientY - st.y, dx = e.touches[0].clientX - st.x
    if (!st.on) {
      if (Math.abs(dx) > Math.abs(dy) || dy < 8 || st.sh.scrollTop > 0) { if (Math.abs(dy) > 8 || Math.abs(dx) > 8) st = null; return }
      st.on = true; ui.dragging = true; st.sh.style.transition = 'none'; st.sh.style.animation = 'none'
    }
    e.preventDefault()
    st.dy = Math.max(0, dy); st.sh.style.transform = `translateY(${st.dy}px)`
  }, { passive: false })
  const end = () => {
    if (!st) return
    const { sh, dy, t, on } = st; st = null
    if (!on) return
    ui.dragging = false
    const fast = dy / Math.max(1, Date.now() - t) > 0.6
    sh.style.transition = 'transform .22s ease-out'
    if (dy > 110 || (fast && dy > 40)) { sh.style.transform = 'translateY(100%)'; setTimeout(() => handle('close'), 180) }
    else { sh.style.transform = ''; setTimeout(() => { sh.style.transition = '' }, 240) }
  }
  main.addEventListener('touchend', end); main.addEventListener('touchcancel', end)
})()

// Lang drukken (± ½ s) op een afspeelknop opent het keuzemenu; de klik daarna wordt genegeerd.
;(function longPress() {
  let t = null, start = null, fired = 0
  const cancel = () => { clearTimeout(t); t = null }
  main.addEventListener('pointerdown', e => {
    const el = e.target.closest?.('[data-action^="mplay:"], [data-action^="mopen:"]')
    if (!el || el.disabled || (e.pointerType === 'mouse' && e.button !== 0)) return
    start = [e.clientX, e.clientY]
    cancel()
    t = setTimeout(() => { t = null; fired = Date.now(); ui.modal = { type: 'mitem', uri: el.dataset.action.replace(/^m(play|open):/, '') }; haptic(); render() }, 480)
  })
  main.addEventListener('pointermove', e => { if (t && start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 10) cancel() })
  for (const ev of ['pointerup', 'pointercancel', 'scroll']) main.addEventListener(ev, cancel, true)
  main.addEventListener('contextmenu', e => {
    const el = e.target.closest?.('[data-action^="mplay:"], [data-action^="mopen:"]')
    if (!el) return
    e.preventDefault(); cancel()
    if (Date.now() - fired > 800) { fired = Date.now(); ui.modal = { type: 'mitem', uri: el.dataset.action.replace(/^m(play|open):/, '') }; render() }
  })
  main.addEventListener('click', e => { if (Date.now() - fired < 800 && e.target.closest?.('[data-action^="mplay:"], [data-action^="mopen:"]')) { e.stopImmediatePropagation(); e.preventDefault() } }, true)
})()
