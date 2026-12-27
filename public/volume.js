// Verticale volumebalk (aangeleverd). bindVolume(el, begin%, render, onCommit(0..1)) → { sync, destroy }.
// Reusable pointer and keyboard control. onCommit receives 0..1 on release.
function bindVolume(el, initial, render, onCommit = () => {}) {
  let value = 0, pointer = null, before = 0
  const events = new AbortController()
  const listen = (name, fn) => el.addEventListener(name, fn, {signal:events.signal})
  function paint(n) {
    value = Math.max(0, Math.min(100, Math.round(n)))
    el.setAttribute('aria-valuenow', value)
    el.setAttribute('aria-valuetext', value + ' procent')
    render(value)
  }
  function drag(e) {
    if (pointer !== e.pointerId) return
    const box = el.getBoundingClientRect()
    if (box.height) paint(100 * (box.bottom - e.clientY) / box.height)
  }
  listen('pointerdown', e => {
    if (pointer !== null || e.button !== 0) return
    before = value
    pointer = e.pointerId
    el.setPointerCapture(pointer)
    drag(e)
  })
  listen('pointermove', drag)
  listen('pointerup', e => {
    if (pointer !== e.pointerId) return
    drag(e)
    pointer = null
    onCommit(value / 100)
  })
  function cancel(e) {
    if (e.pointerId === pointer) {pointer = null; paint(before)}
  }
  listen('pointercancel', cancel)
  listen('lostpointercapture', cancel)
  listen('keydown', e => {
    const keys = {ArrowUp:value+1,ArrowRight:value+1,ArrowDown:value-1,ArrowLeft:value-1,Home:0,End:100,PageUp:value+10,PageDown:value-10}
    if (!Object.hasOwn(keys,e.key) || pointer !== null) return
    e.preventDefault()
    paint(keys[e.key])
    onCommit(value / 100)
  })
  paint(initial)
  return {
    sync(n) {if (pointer === null && Number.isFinite(n)) paint(n)},
    destroy() {events.abort()}
  }
}
