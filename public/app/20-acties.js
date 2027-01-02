'use strict'
// Sage Home – Acties (handle). Klassiek script: deelt de globale scope met de andere bestanden in public/app/ (volgorde in index.html).

// ---------- Acties ----------
function go(page, push = true) {
  if (page === ui.page) return
  // Zigbee-zoeken stopt bij het verlaten van Apparaten.
  if (ui.zb) zbLeave()
  if (push && !['home', 'more', ...navChoices().map(k => NAV_ITEMS[k].page)].includes(page)) ui.back.push(ui.page)
  else if (push) ui.back = []
  ui.page = page
  ui.modal = null
  if (page === 'rooms') ui.form = { names: { ...S.settings.segmentNames }, rotation: S.settings.mapRotation || 0 }
  if (page === 'sensors' || page === 'energyset') {
    ui.form = { sensors: { ...S.settings.sensors } }
    ui.entities = null
    call('GET', '/api/ha/entities').then(list => { ui.entities = list; render() }).catch(e => toast(e.message, 'error'))
  }
  if (page === 'houseset') houseLoad()
  if (page === 'printers') { ui.prDraft = null; printersLoad() }
  if (page === 'events') call('POST', '/api/read', {}).catch(() => {})
  if (page === 'navedit') { ui.nav.draft = [...navChoices()]; ui.nav.error = '' }
  if (page === 'agendaset') ui.form = { cals: Object.fromEntries(agConfigs().map(c => [c.id, { ...c }])), order: agConfigs().map(c => c.id) }
  if (page === 'agenda' && push && ui.back.at(-1) !== 'agschool') { ui.ag.date = null; ui.ag.start = null }
  render()
  main.querySelector('.scroll')?.scrollTo?.(0, 0)
  main.querySelector('header button,nav [aria-current]')?.focus({ preventScroll: true })
}

// Alle acties uit data-action="soort:argument". Eén regel per soort; bij dubbele soorten wint de eerste (zoals de oude if-keten).
// Elke actie krijgt (arg, kind, a, r): het argument, de soort, de hele actie en de robotstatus.
const ACTIONS = Object.create(null)
const on = (kinds, fn) => { for (const k of kinds) ACTIONS[k] ??= fn }
// Keukenacties (kc…) werken op het geopende keukenapparaat.
function kitchenAction(kind, arg) {
  const k = (S.ha.kitchen || []).find(x => x.id === ui.modal?.id)
  if (!k) return
  const d = kcDraft(k)
  if (kind === 'kcprog') { if (k.programs.some(p => p.value === arg)) d.program = arg; return render() }
  if (kind === 'kcmin') { d.min = Math.max(0, Math.min(600, d.min + Number(arg))); return render() }
  if (kind === 'kcsec') { d.sec = Math.max(10, Math.min(5940, d.sec + Number(arg))); return render() }
  if (kind === 'kcdur') { d.durMin = Math.max(1, Math.min(600, d.durMin + Number(arg))); return render() }
  if (kind === 'kcask') { d.confirm = 'start'; render(); return main.querySelector('.kConfirm [data-action="kcgo"]')?.focus() }
  if (kind === 'kcdurask') { d.confirm = 'duration'; render(); return main.querySelector('.kConfirm [data-action="kcdurgo"]')?.focus() }
  if (kind === 'kccancel') { d.confirm = null; return render() }
  // Eén opdracht tegelijk; de app wacht op de bevestigde status van het apparaat en herhaalt niets vanzelf.
  const send = (body, okText) => { if (d.pending) return; d.pending = true; render()
    return call('POST', '/api/kitchen', { id: k.id, ...body })
      .then(r => { d.confirm = null; toast(r?.confirmed === false ? 'Opdracht verstuurd · wachten op het apparaat' : okText) })
      .catch(e => toast(e.message || 'Het apparaat weigerde de opdracht', 'error'))
      .finally(() => { d.pending = false; render() }) }
  if (kind === 'kcgo') return send(k.kind === 'dishwasher' ? { action: 'start', program: d.program } : k.kind === 'oven' ? { action: 'start', program: d.program, tempC: d.tempC, ...(d.min ? { seconds: d.min * 60 } : {}) } : { action: 'start', program: d.program, seconds: d.sec }, k.name + ' is gestart')
  if (kind === 'kcdurgo') return send({ action: 'duration', value: d.durMin * 60 }, 'Baktijd loopt')
  if (kind === 'kccmd' && ['pause', 'resume', 'stop'].includes(arg)) return send({ action: arg }, { pause: 'Gepauzeerd', resume: 'Hervat', stop: 'Gestopt' }[arg])
  return
}

function handle(a) {
  const [kind, ...rest] = a.split(':')
  const arg = rest.join(':')
  if (!isAdmin() && (ADMIN_KINDS.has(kind) || (kind === 'go' && ADMIN_PAGES.has(arg)))) { toast('Alleen een beheerder kan dit', 'error'); return }
  if (kind.startsWith('kc')) return kitchenAction(kind, arg)
  return ACTIONS[kind]?.(arg, kind, a, S?.robot)
}

on(['go'], arg => go(arg))
on(['lightfind'], () => {
  ui.lightSearch = !ui.lightSearch
  if (!ui.lightSearch) ui.lightQuery = ''
  render()
  if (ui.lightSearch) main.querySelector('[data-field="lightq"]')?.focus({ preventScroll: true })
  return
})
on(['tabdim'], () => { setTabPrefs({ dim: !tabPrefs().dim }); return render() })
on(['tabrest'], () => tabIdle.now())
on(['mcpp'], arg => { const m = S.ha.media.find(x => x.id === arg); if (m) mpSend(arg, 'play_pause').catch(() => {}); return })
on(['mtab'], arg => { ui.music.tab = arg; return render() })
on(['mmore'], () => { ui.music.pages++; return render() })
on(['mmoreradio'], () => { ui.music.rpages++; return render() })
on(['musicsearch'], () => { ui.music.searching = !ui.music.searching; if (!ui.music.searching) { ui.music.q = ''; ui.music.results = null; ui.music.seq++ } render(); if (ui.music.searching) main.querySelector('[data-field="musicq"]')?.focus(); return })
on(['mplay'], arg => musicPlay(arg, 'play'))
on(['mlpplay', 'mlpnext', 'mlpadd'], (arg, kind) => { ui.modal = null; render(); return musicPlay(arg, kind === 'mlpplay' ? 'play' : kind === 'mlpnext' ? 'next' : 'add') })
on(['mlpfav'], arg => { ui.modal = null; return handle('mfav:' + arg) })
on(['madd'], arg => musicPlay(arg, 'add'))
on(['mopen'], arg => { ui.music.open = arg; main.querySelector('.scroll')?.scrollTo(0, 0); render(); main.querySelector('.scroll')?.scrollTo(0, 0); return })
on(['mclose'], () => { ui.music.open = null; return render() })
on(['mfrom'], arg => {
  const t = ui.music.cache['items:' + ui.music.open]?.data?.tracks?.[Number(arg)]
  return t ? musicPlay(ui.music.open, 'play', t.uri, false) : undefined
})
on(['mlist'], arg => musicPlay(ui.music.open, 'play', null, arg === 'shuffle'))
on(['mrooms'], arg => { ui.modal = { type: 'musicrooms', id: arg }; return render() })
on(['mroomsdone'], arg => { ui.modal = { type: 'lamp', id: arg }; return render() })
on(['mjoin'], arg => {
  const host = S.ha.media.find(m => m.id === ui.modal?.id), m = S.ha.media.find(x => x.id === arg)
  if (!host || !m) return
  const on = (host.group || []).includes(arg)
  ui.music.busy = arg; render()
  return call('POST', '/api/music', on ? { action: 'unjoin', player: arg } : { action: 'join', player: host.id, members: [arg] })
    .catch(e => toast(e.message || 'Samen spelen lukte niet', 'error')).finally(() => { ui.music.busy = ''; musicInfo(true); render() })
})
on(['mspkset'], arg => { ui.music.player = arg; store.set('musicPlayer', arg); ui.modal = null; return render() })
on(['mrow', 'mrowmove'], (arg, kind) => {
  const list = [...musicRowKeys()]
  if (kind === 'mrow') { const i = list.indexOf(arg); i >= 0 ? list.splice(i, 1) : list.push(arg) }
  else { const cut = arg.lastIndexOf(':'), key = arg.slice(0, cut), d = Number(arg.slice(cut + 1)), i = list.indexOf(key), j = i + d; if (i < 0 || j < 0 || j >= list.length) return; list.splice(j, 0, list.splice(i, 1)[0]) }
  return act('mrow', async () => { S.settings = await call('PUT', '/api/settings', { musicRows: list }) })
})
on(['mspk'], arg => {
  const hid = new Set(S.settings.musicHidden || [])
  hid.has(arg) ? hid.delete(arg) : hid.add(arg)
  return act('mspk', async () => { S.settings = await call('PUT', '/api/settings', { musicHidden: [...hid] }) })
})
on(['mfav'], arg => {
  // Ster: meteen omzetten in alle lijsten; bij een fout terug. Favorietenlijsten worden opnieuw opgehaald.
  const items = Object.values(ui.music.cache).flatMap(c => c?.data?.items || []).concat(...['tracks', 'playlists', 'albums', 'artists'].map(k => ui.music.results?.[k] || []))
  const was = items.find(x => x.uri === arg)?.fav === true
  const setAll = v => { for (const x of items) if (x.uri === arg) x.fav = v }
  setAll(!was); render()
  return call('POST', '/api/music', { action: 'fav', uri: arg, on: !was })
    .then(() => { delete ui.music.cache.favt; delete ui.music.cache.favp; delete ui.music.cache.favr; toast(was ? 'Uit favorieten gehaald' : 'Aan favorieten toegevoegd') })
    .catch(e => { setAll(was); toast(e.message, 'error') }).finally(render)
})
on(['mqedit'], arg => {
  const [edit, qid] = [arg.split(':')[0], arg.split(':').slice(1).join(':')]
  const host = mp.id && musicSource((S.ha.media || []).find(m => m.id === mp.id))
  if (!host) return
  return call('POST', '/api/music', { action: 'queue', player: host.id, edit, item: qid })
    .then(() => { mp.qKey = ''; mpUpdate() }).catch(e => toast(e.message, 'error'))
})
on(['musicentry'], (arg, kind, a) => act(a, async () => { S.settings = await call('PUT', '/api/settings', { musicEntry: arg }); ui.music.statusAt = 0; ui.music.cache = {} }, 'Opgeslagen'))
on(['navmove'], (arg, kind, a) => { const i = arg.lastIndexOf(':'), k = arg.slice(0, i), d = ui.nav.draft, at = d.indexOf(k), to = at + Number(arg.slice(i + 1)); if (at >= 0 && to >= 0 && to < d.length) { d.splice(at, 1); d.splice(to, 0, k) } render(); main.querySelector(`[data-action="${CSS.escape(a)}"]:not([disabled])`)?.focus({ preventScroll: true }); return })
on(['navdel'], arg => { ui.nav.draft = ui.nav.draft.filter(x => x !== arg); return render() })
on(['navadd'], arg => { if (ui.nav.draft.length >= 3) { ui.modal = { type: 'navreplace', id: arg }; return render() } ui.nav.draft.push(arg); return render() })
on(['navswap'], arg => { const [i, k] = [Number(arg.slice(0, arg.indexOf(':'))), arg.slice(arg.indexOf(':') + 1)]; if (ui.nav.draft[i] && NAV_ITEMS[k] && !ui.nav.draft.includes(k)) ui.nav.draft[i] = k; ui.modal = null; return render() })
on(['navlabels'], () => { ui.nav.labelsDraft = !navLabels(); return render() })
on(['navcancel'], () => { ui.nav.draft = null; ui.nav.labelsDraft = null; ui.nav.error = ''; return go('more', false) })
on(['navsave'], (arg, kind, a, r) => {
  const items = [...ui.nav.draft]
  ui.nav.saving = true; ui.nav.error = ''; render()
  const labels = ui.nav.labelsDraft
  return call('PUT', '/api/nav', { items })
    .then(r => { ui.nav.items = r.items; return labels != null && labels !== (S.settings.navLabels !== false) ? call('PUT', '/api/settings', { navLabels: labels }).then(() => { S.settings.navLabels = labels }) : null })
    .then(() => { ui.nav.draft = null; ui.nav.labelsDraft = null; ui.nav.saving = false; go('more', false); toast('Menu opgeslagen') })
    .catch(e => { ui.nav.saving = false; ui.nav.error = e.message || 'Opslaan mislukt.'; render() })
})
on(['nav'], arg => {
  if (arg === 'home' || arg === 'more') return go(arg)
  const it = NAV_ITEMS[arg]
  if (!it) return
  if (arg === 'climate') { ui.devRoom = ''; ui.devCat = 'climate' }
  else if (arg === 'devices' && ui.devCat === 'climate') ui.devCat = ''
  if (ui.page === it.page) return render()
  return go(it.page)
})
on(['back'], () => go(ui.back.pop() || 'home', false))
on(['close'], () => { closeModal(); return })
on(['login'], () => {
  const pw = document.querySelector('#password').value
  ui.busy = 'login'; render()
  return fetch('/api/login', { method: 'POST', headers: { 'X-Sage': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) })
    .then(async res => { ui.busy = ''; if (res.ok) { ui.loginError = ''; ui.login = false; boot() } else { ui.loginError = (await res.json().catch(() => ({}))).error || 'Aanmelden mislukt'; render() } })
    .catch(() => { ui.busy = ''; ui.loginError = 'Server niet bereikbaar'; render() })
})
on(['logout'], () => act('logout', async () => { await call('POST', '/api/logout', {}); source?.close(); camClear(); S = null; ui.login = true }))
on(['theme'], arg => { theme = arg; store.set('theme', theme); return render() })
on(['navstyle'], arg => { if (!['kleur', 'glas'].includes(arg)) return; navStyle = arg; store.set('navStyle', arg); applyTheme(); return render() })
on(['accent'], arg => { if (!ACCENTS.some(([k]) => k === arg)) return; accent = arg; store.set('accent', accent); applyTheme(); return render() })
on(['wx'], () => {
  ui.modal = { type: 'weather' }
  if (!ui.wx || Date.now() - ui.wx.at > 300000) {
    ui.wx = { at: Date.now(), data: ui.wx?.data || null, error: '' }
    call('GET', '/api/weather').then(d => { ui.wx.data = d; requestRender() }).catch(e => { ui.wx.error = e.message; requestRender() })
  }
  return render()
})
on(['sky'], () => { const isNight = main.querySelector('.land .sky')?.src.includes('night'); ui.sky = !isNight; return render() })
// Lampen
on(['toggle'], arg => act('toggle', () => call('POST', '/api/light', { entity_id: arg, action: 'toggle' })))
on(['light'], arg => { ui.light = arg; return go('light') })
// Apparaten: kamermenu (titel), categorie (één tegelijk, nogmaals = wissen), Categorieën aanpassen. Filteren stuurt nooit opdrachten.
const devTop = () => main.querySelector('.scroll')?.scrollTo(0, 0)
function devRail(key) {
  // Gekozen categorie vloeiend in beeld (midden van de rij); rij blijft staan bij live updates (ui.tagX).
  const rail = main.querySelector('.devCats'), el = key && main.querySelector(`.devCat[data-action="devcat:${CSS.escape(key)}"]`)
  if (!rail) return
  ui.tagFrom = rail.scrollLeft
  ui.tagX = el ? Math.max(0, rail.scrollLeft + (el.getBoundingClientRect().left - rail.getBoundingClientRect().left) - (rail.clientWidth - el.offsetWidth) / 2) : rail.scrollLeft
}
// Robotstofzuiger: Valetudo-robot via /api/robot/command, andere via Home Assistant (/api/vacuum).
on(['vacact'], (arg, kind, a) => {
  const i = arg.lastIndexOf(':'), id = arg.slice(0, i), how = arg.slice(i + 1)
  const v = vacuumCards().find(x => x.id === id)
  if (!v) return
  if (vacLinked(v)) return act(a, () => call('POST', '/api/robot/command', { action: how === 'dock' ? 'home' : how === 'pause' ? 'pause' : 'start' }))
  return act(a, () => call('POST', '/api/vacuum', { entity_id: id, action: how }))
})
on(['vacuum'], arg => { ui.modal = { type: 'vacuum', id: arg }; render() })
// 3D-printer: detail, wijzigen (naam, kamer, kaartgrootte, automatisch in Favorieten) en bediening met bevestiging.
on(['printer'], arg => { ui.prConfirm = null; ui.prError = null; ui.lampFrom = 'printer.' + arg; ui.modal = { type: 'printer', id: arg }; render() })
on(['printerset'], arg => { ui.prName = null; ui.prArea = null; ui.prAuto = null; ui.modal = { type: 'printerset', id: arg }; render() })
on(['prsize'], (arg, kind, a) => { const [k, v] = arg.split(':'); return act(a, async () => { S.settings = await call('PUT', '/api/settings', { cardSizes: { ...(S.settings.cardSizes || {}), ['printer.' + k]: v } }) }) })
on(['prauto'], arg => { const p = printers().find(x => x.key === arg); ui.prAuto = !(ui.prAuto ?? p?.auto); render(); main.querySelector('[data-action="prauto:' + CSS.escape(arg) + '"]')?.setAttribute('aria-checked', String(ui.prAuto)) })
on(['prsave'], (arg, kind, a) => act(a, async () => {
  const r = await call('GET', '/api/printers')
  const list = r.printers.map(p => p.id !== arg ? p : { ...p, name: (ui.prName ?? p.name).trim() || p.name, areaId: ui.prArea ?? p.areaId, auto: ui.prAuto ?? p.auto })
  await call('PUT', '/api/printers', { printers: list })
  ui.prName = null; ui.prArea = null; ui.prAuto = null; ui.modal = null
}, 'Opgeslagen'))
// Snelknop op de favoriet: opent de detail met dezelfde bevestigingsvraag (nooit direct versturen).
on(['prquick'], arg => { const [key, action] = arg.split(':'); const p = printers().find(x => x.key === key); if (!p || !prModel(p).actions.includes(action)) return render(); ui.prError = null; ui.prConfirm = { key, action, jobId: p.jobId }; ui.lampFrom = p.id; ui.modal = { type: 'printer', id: key }; render(); main.querySelector('[data-action="prcancel"]')?.focus() })
on(['prask'], arg => { const [key, action] = arg.split(':'); ui.prError = null; ui.prConfirm = { key, action, jobId: printers().find(p => p.key === key)?.jobId }; render(); main.querySelector('[data-action="prcancel"]')?.focus() })
on(['prcancel'], () => { ui.prConfirm = null; render() })
on(['prgo'], async () => {
  const c = ui.prConfirm
  if (!c || ui.prBusy) return
  ui.prBusy = c.key; ui.prConfirm = null; render()
  try { await call('POST', '/api/printer/command', { printer: 'printer.' + c.key, action: c.action, jobId: c.jobId, confirmed: true }) }
  catch (e) { ui.prError = { key: c.key, msg: e.message === 'Print of status gewijzigd' ? 'De print of de status is intussen veranderd. Er is niets verstuurd.' : e.message } }
  ui.prBusy = null; render()
})
on(['predit'], arg => { const p = ui.prCfg?.printers.find(x => x.id === arg); if (!p) return; ui.prDraft = JSON.parse(JSON.stringify({ ...p, fields: p.fields || {}, statusMap: p.statusMap || {}, actions: p.actions || {} })); render(); main.querySelector('.scroll')?.scrollTo(0, 0) })
on(['prsuggest'], (arg, kind, a) => act(a, async () => {
  const s = await call('GET', '/api/printers/suggest?e=' + encodeURIComponent(ui.prNewState))
  const used = new Set((ui.prCfg?.printers || []).map(p => p.id))
  let id = prSlug(s.name), n = 2; while (used.has(id)) id = prSlug(s.name) + '_' + n++
  ui.prDraft = { isNew: true, id, name: s.name || '3D-printer', areaId: s.areaId || '', auto: true, fields: s.fields, statusMap: s.statusMap, camera: s.camera || '', actions: s.actions || {} }
  main.querySelector('.scroll')?.scrollTo(0, 0)
}))
on(['prdauto'], () => { ui.prDraft.auto = !ui.prDraft.auto; render() })
on(['prdcancel'], () => { ui.prDraft = null; render() })
on(['prdelete'], (arg, kind, a) => act(a, async () => { const list = ui.prCfg.printers.filter(p => p.id !== ui.prDraft.id); await call('PUT', '/api/printers', { printers: list }); ui.prDraft = null; printersLoad() }, 'Printer verwijderd'))
on(['prdsave'], (arg, kind, a) => act(a, async () => {
  const d = ui.prDraft, { isNew, ...p } = d
  const list = (ui.prCfg.printers || []).filter(x => x.id !== d.id).concat([p])
  await call('PUT', '/api/printers', { printers: list }); ui.prDraft = null; printersLoad()
}, 'Printer opgeslagen'))
on(['devlampset'], () => { ui.devMenu = false; go('lampset') })
on(['devmenu'], () => {
  ui.devMenu = !ui.devMenu
  render()
  if (ui.devMenu) main.querySelector('.devMenu [aria-checked=true]')?.focus({ preventScroll: true })
  else main.querySelector('.devTitle')?.focus({ preventScroll: true })
})
on(['devroom'], arg => {
  ui.devMenu = false
  ui.devRoom = arg
  // Categorie blijft als die in de nieuwe kamer voorkomt; anders vervalt hij (lightsPage zet ui.devCat via Filters.select).
  ui.tagX = 0; ui.tagFrom = null
  render(); devTop()
  main.querySelector('.devTitle')?.focus({ preventScroll: true })
})
on(['devcat'], (arg, kind, a) => {
  ui.devCat = ui.devCat === arg ? '' : arg
  devRail(ui.devCat)
  render(); devTop()
  main.querySelector(`[data-action="${CSS.escape(a)}"]`)?.focus({ preventScroll: true })
})
on(['devmove'], arg => {
  const [k, dir] = arg.split(':'), d = ui.devDraft, i = d?.order.indexOf(k)
  if (!d || i < 0) return
  const j = i + Number(dir)
  if (j < 0 || j >= d.order.length) return
  d.order.splice(i, 1); d.order.splice(j, 0, k)
  render()
  main.querySelector(`[data-action="devmove:${CSS.escape(k)}:${dir}"]:not(:disabled), [data-action="devmove:${CSS.escape(k)}:${-dir}"]`)?.focus({ preventScroll: true })
})
on(['devshow'], arg => {
  const d = ui.devDraft
  if (!d) return
  d.hidden = d.hidden.includes(arg) ? d.hidden.filter(x => x !== arg) : [...d.hidden, arg]
  render()
})
on(['devreset'], () => { ui.devDraft = Filters.preferences(); render() })
on(['devcancel'], () => { ui.devDraft = null; ui.modal = null; render() })
on(['devsave'], () => act('devsave', async () => {
  const r = await call('PUT', '/api/devfilters', { prefs: ui.devDraft })
  ui.devPrefs = r.prefs; ui.devDraft = null; ui.modal = null
}, 'Categorieën bewaard'))
on(['areamove'], arg => {
  const i = arg.lastIndexOf(':'), id = arg.slice(0, i), dir = Number(arg.slice(i + 1))
  const ids = lightAreas().map(x => x.id).filter(x => x !== '_none'), at = ids.indexOf(id), to = at + dir
  if (at < 0 || to < 0 || to >= ids.length) return
  ids.splice(to, 0, ids.splice(at, 1)[0])
  const prev = S.settings.areaOrder
  S.settings.areaOrder = ids; render()
  call('PUT', '/api/settings', { areaOrder: ids }).then(s => { S.settings = s }).catch(e => { S.settings.areaOrder = prev; toast(e.message, 'error'); render() })
  return
})
on(['lightedit'], () => { ui.lightEdit = !ui.lightEdit; return render() })
on(['lpane'], arg => { const pg = main.querySelector('.lampPager'); if (pg) pg.scrollTo({ left: Number(arg) * pg.clientWidth, behavior: reduceMotion() ? 'auto' : 'smooth' }); return })
on(['lamp'], arg => { ui.lampPane = 0; ui.lampFrom = arg; ui.modal = { type: 'lamp', id: arg }; render(); main.querySelector('.plunger')?.focus({ preventScroll: true }); return })
on(['agday'], arg => { if (Date.now() - ui.ag.swipedAt < 400) return; ui.ag.date = arg === agNow().date ? null : arg; return render() })
on(['agweek'], arg => { const n = Number(arg); if (ui.ag.start) ui.ag.start = agAddDate(ui.ag.start, n); ui.ag.date = agAddDate(ui.ag.date || agNow().date, n); if (ui.ag.date === agNow().date) ui.ag.date = null; return render() })
on(['agtoday'], () => { ui.ag.date = null; ui.ag.start = null; render(); main.querySelector('.agWeek [aria-pressed=true]')?.focus({ preventScroll: true }); return })
on(['agretry'], () => { const d = ui.ag.date || agNow().date; delete ui.ag.errors[agMonday(d)]; agLoad(d, true); return render() })
on(['agopen'], arg => {
  const date = ui.ag.date || agNow().date, e = agDay(date).list[Number(arg)]
  if (!e) return render()
  if (e.kind === 'school') { ui.ag.school = { source: e.source, person: e.person, date }; return go('agschool') }
  ui.ag.event = e; ui.modal = { type: 'agevent' }; return render()
})
on(['agfilt'], arg => { const h = ui.ag.hidden; ui.ag.hidden = h.includes(arg) ? h.filter(x => x !== arg) : [...h, arg]; store.set('agHidden', ui.ag.hidden); return render() })
on(['agcal'], arg => {
  const f = ui.form, cal = S.ha.calendars.find(c => c.id === arg)
  if (f.cals[arg]) { delete f.cals[arg]; f.order = f.order.filter(x => x !== arg) }
  else if (cal) {
    const used = Object.values(f.cals).map(c => c.color)
    f.cals[arg] = { id: arg, name: cal.name.replace(/\s+kalender$/i, '').slice(0, 30), person: '', type: /magister/i.test(cal.name + arg) ? 'magister' : 'calendar', color: CAL_COLORS.find(c => !used.includes(c)) || CAL_COLORS[0] }
    f.order.push(arg)
  }
  return render()
})
on(['agcol'], arg => { const i = arg.lastIndexOf(':'), id = arg.slice(0, i); if (ui.form.cals[id]) ui.form.cals[id].color = arg.slice(i + 1); return render() })
on(['saveCals'], () => {
  const f = ui.form, calendars = f.order.filter(id => f.cals[id]).map(id => ({ ...f.cals[id], name: (f.cals[id].name || '').trim() || (S.ha.calendars.find(c => c.id === id)?.name || id).slice(0, 30) }))
  return act('saveCals', async () => { S.settings = await call('PUT', '/api/settings', { calendars }); ui.ag.weeks = {}; ui.ag.errors = {} }, 'Agenda\'s opgeslagen')
})
on(['climate'], arg => { ui.lampFrom = arg; ui.climDrag = null; ui.modal = { type: 'climate', id: arg }; render(); (main.querySelector('.cbar:not([aria-disabled])') || main.querySelector('.controls.climate .dismiss'))?.focus({ preventScroll: true }); return })
on(['climstep'], (arg, kind, a) => {
  const [cid, which, dir] = [arg.slice(0, arg.indexOf(':')), ...arg.slice(arg.indexOf(':') + 1).split(':')]
  const c = (S.ha.climates || []).find(x => x.id === cid)
  if (!c || climGone(c) || c.state === 'off') return
  climNudge(c, which, (climVal(c, which) ?? c.min) + Number(dir) * c.step)
  render.html = null; render()
  main.querySelector(`[data-action="${CSS.escape(a)}"]:not([disabled])`)?.focus({ preventScroll: true })
  return
})
on(['climmode'], arg => {
  const i = arg.lastIndexOf(':'), cid = arg.slice(0, i), mode = arg.slice(i + 1), c = (S.ha.climates || []).find(x => x.id === cid)
  if (!c || climGone(c) || c.state === mode) return
  return call('POST', '/api/climate', { entity_id: cid, action: 'mode', mode }).catch(e => toast(e.message, 'error'))
})
on(['cover'], arg => { ui.lampFrom = arg; ui.coverDrag = null; ui.modal = { type: 'cover', id: arg }; render(); (main.querySelector('.rollbar[data-cover]') || main.querySelector('.coverBtns button:not([disabled])') || main.querySelector('.controls .dismiss'))?.focus({ preventScroll: true }); return })
on(['coveract'], arg => { const i = arg.lastIndexOf(':'); ui.coverDrag = null; return sendCover(arg.slice(0, i), arg.slice(i + 1)) })
on(['lampicon'], arg => { ui.lampFrom = arg; ui.modal = { type: 'lampicon', id: arg }; return render() })
on(['lampmore'], arg => { ui.modal = null; ui.light = arg; return go('light') })
on(['mediaact'], arg => { const i = arg.lastIndexOf(':'); return sendMedia(arg.slice(0, i), arg.slice(i + 1)) })
on(['mediasrc'], arg => { const i = arg.indexOf(':', arg.indexOf('.')); return sendMedia(arg.slice(0, i), 'source', arg.slice(i + 1)) })
on(['lamptoggle'], arg => {
  const l = S.ha.lights.find(x => x.id === arg)
  if (!l || lampGone(l)) return
  return sendLamp(arg, l.state === 'on' ? 0 : l.dim ? ui.lastBri?.[arg] || l.brightness || 100 : 100)
})
on(['lampflip'], arg => {
  const l = S.ha.lights.find(x => x.id === arg)
  if (!l) return
  return sendLamp(arg, l.state === 'on' ? 0 : ui.lastBri?.[arg] || l.brightness || 100)
})
on(['savename'], (arg, kind, a) => {
  const [id, reset] = arg.split(':')
  const input = main.querySelector('#lampName')
  const l = S.ha.lights.find(x => x.id === id) || S.ha.media.find(x => x.id === id) || (S.ha.kitchen || []).find(x => x.id === id)
  let name = reset ? '' : (input?.value || '').replace(/\s+/g, ' ').trim()
  if (l && name === l.haName) name = ''
  const lightNames = { ...(S.settings.lightNames || {}) }
  if (name) lightNames[id] = name; else delete lightNames[id]
  return act(a, async () => { S.settings = await call('PUT', '/api/settings', { lightNames }); rememberBri() })
})
on(['ksize'], (arg, kind, a) => {
  const i = arg.lastIndexOf(':'), id = arg.slice(0, i), v = arg.slice(i + 1)
  if (!['small', 'large'].includes(v)) return
  return act(a, async () => { S.settings = await call('PUT', '/api/settings', { cardSizes: { ...(S.settings.cardSizes || {}), [id]: v } }) })
})
on(['seticon'], (arg, kind, a) => {
  const i = arg.indexOf(':'), id = arg.slice(0, i), name = arg.slice(i + 1)
  const lightIcons = { ...(S.settings.lightIcons || {}) }
  if (name) lightIcons[id] = name; else delete lightIcons[id]
  return act(a, async () => { S.settings = await call('PUT', '/api/settings', { lightIcons }); ui.modal = null })
})
on(['room'], arg => { ui.room = arg; return go('room') })
on(['sceneday'], arg => { ui.sceneDay = arg === '1'; return render() })
on(['scene'], (arg, kind, a) => {
  const ids = sceneLamps(sceneKey(ui.room), ui.room).filter(z => z.lamp && z.lamp.state !== 'unavailable').map(z => z.lamp.id)
  return act(a, () => call('POST', '/api/lights', { action: arg, ids }))
})
on(['noop'], () => {})
on(['lights'], (arg, kind, a) => act(a, () => call('POST', '/api/lights', { action: arg }).then(d => d.count === 0 && toast(arg === 'on' ? 'Alle lampen zijn al aan' : 'Alle lampen zijn al uit'))))
on(['area'], (arg, kind, a) => act(a, () => call('POST', '/api/lights', { action: 'off', area: arg })))
on(['paint'], (arg, kind, a) => { const at = arg.lastIndexOf('@'), id = arg.slice(0, at), p = (S.ha.paints || [])[Number(arg.slice(at + 1))]; if (!p) return; return act(a, () => call('POST', '/api/light', { entity_id: id, action: 'paint', code: p.code })) })
on(['rgb'], (arg, kind, a) => { const at = arg.indexOf('@'), id = at >= 0 ? arg.slice(0, at) : ui.light, c = (at >= 0 ? arg.slice(at + 1) : arg).split(',').map(Number); return act(a, () => call('POST', '/api/light', { entity_id: id, action: 'on', rgb: c })) })
on(['image'], (arg, kind, a) => act(a, () => call('PUT', '/api/settings', { lampImages: { [ui.light]: arg } })))
on(['hidearea'], (arg, kind, a) => {
  const set = new Set(S.settings.hiddenAreas)
  set.has(arg) ? set.delete(arg) : set.add(arg)
  return act(a, () => call('PUT', '/api/settings', { hiddenAreas: [...set] }))
})
on(['hide'], (arg, kind, a) => {
  const loose = (S.ha.media || []).find(m => m.id === arg && m.areaId === '_none')
  if (loose) {
    const shown = new Set(S.settings.shownMedia || [])
    shown.has(arg) ? shown.delete(arg) : shown.add(arg)
    return act(a, () => call('PUT', '/api/settings', { shownMedia: [...shown] }))
  }
  const hidden = new Set(S.settings.hiddenLights)
  hidden.has(arg) ? hidden.delete(arg) : hidden.add(arg)
  return act(a, () => call('PUT', '/api/settings', { hiddenLights: [...hidden] }))
})
// Robot
on(['cmd'], (arg, kind, a) => {
  if (arg === 'stop' && !(ui.modal?.type === 'confirm')) { ui.modal = { type: 'confirm', title: 'Ronde stoppen?', text: 'De robot stopt waar hij is. Daarna kun je hem naar het station sturen.', ok: 'Stoppen', action: 'cmdok:stop' }; return render() }
  return act(a, () => call('POST', '/api/robot/command', { action: arg }))
})
on(['cmdok'], arg => { ui.modal = null; return act('cmd:' + arg, () => call('POST', '/api/robot/command', { action: arg })) })
on(['modal'], arg => { if (arg === 'devcats') ui.devDraft = null; ui.modal = { type: arg }; return render() })
on(['housepick'], arg => { ui.houseQuery = ''; ui.modal = { type: 'housepick', id: arg }; if (!ui.houseCfg) houseLoad(); return render() })
on(['houseset'], arg => houseSet(arg.split(':')[0], arg.split(':')[1] || ''))
on(['housestyle'], (arg, kind, a, r) => act(a, async () => { const r = await call('POST', '/api/house/style', { style: arg }); if (S.house) S.house.style = r.style }))
on(['houseroom'], arg => houseToggle(arg))
on(['teamfollow'], arg => {
  const hid = new Set(S.settings.teamsHidden || [])
  hid.has(arg) ? hid.delete(arg) : hid.add(arg)
  return act('teamfollow', async () => { S.settings = await call('PUT', '/api/settings', { teamsHidden: [...hid] }) })
})
on(['fav'], (arg, kind, a) => {
  const [what, how] = arg.split(':')
  if (what === 'lights') return act(a, () => call('POST', '/api/group', { action: how }))
  if (what === 'robot') return act(a, () => call('POST', '/api/robot/command', { action: how === 'pause' ? 'pause' : 'start' }))
  return
})
on(['camera'], arg => { ui.camBack = ui.modal?.type === 'printer' ? ui.modal.id : null; ui.lampFrom = ui.camBack ? null : arg; ui.modal = { type: 'camera', id: arg }; return render() })
on(['camretry'], arg => { const x = cams.snaps.get(arg); if (x) { x.err = false; x.at = 0 } camFetch(arg); return render() })
on(['camlive'], () => { camLiveStop(); return render() })
on(['camfull'], () => { const st = main.querySelector('.camStage'); (st?.requestFullscreen || st?.webkitRequestFullscreen)?.call(st); return })
on(['camshot'], arg => camShot(arg))
on(['bellclose'], () => { bellHide(); return render() })
on(['bellopen'], () => { const id = ui.bell?.id; bellHide(); if (id) { ui.lampFrom = null; ui.modal = { type: 'camera', id } } return render() })
on(['bellpref'], arg => { const [id, k] = [arg.slice(0, arg.lastIndexOf(':')), arg.slice(arg.lastIndexOf(':') + 1)]; const p = bellPrefs(); p[k] = { ...(p[k] || {}), [id]: !p[k]?.[id] }; bellSave(p); return render() })
on(['kitchen'], arg => { ui.lampFrom = arg; ui.kc = null; ui.modal = { type: 'kitchen', id: arg }; return render() })
on(['cardsize'], arg => { const init = kkBeginEdit(sizeDevices(), S.settings.cardSizes || {}); ui.cs = { initial: init, draft: { ...init }, saving: false, error: '', only: arg || '' }; ui.modal = { type: 'cardsize' }; return render() })
on(['csset'], arg => { const i = arg.lastIndexOf(':'); try { ui.cs.draft = kkChangeSize(ui.cs.draft, arg.slice(0, i), arg.slice(i + 1)) } catch {} return render() })
on(['cscancel'], () => { ui.cs = null; ui.modal = null; return render() })
on(['cssave'], () => {
  const c = ui.cs, patch = kkChanges(sizeDevices(), c.initial, c.draft)
  if (!Object.keys(patch).length) { ui.cs = null; ui.modal = null; return render() }
  c.saving = true; c.error = ''; render()
  return call('PUT', '/api/settings', { cardSizes: { ...(S.settings.cardSizes || {}), ...patch } })
    .then(st => { S.settings = st; ui.cs = null; ui.modal = null; toast('Kaartgrootte opgeslagen') })
    .catch(e => { c.error = e.message || 'Opslaan lukte niet.' })
    .finally(() => { if (ui.cs) ui.cs.saving = false; render() })
})
on(['favmove'], (arg, kind, a) => {
  const [k, d] = arg.split(':'), list = [...(S.settings.favorites || [])], i = list.indexOf(k), j = i + Number(d)
  if (i < 0 || j < 0 || j >= list.length) return
  list.splice(j, 0, list.splice(i, 1)[0])
  return act(a, async () => { S.settings = await call('PUT', '/api/settings', { favorites: list }) })
})
on(['favset'], (arg, kind, a) => {
  const cur = S.settings.favorites || []
  const favorites = cur.includes(arg) ? cur.filter(k => k !== arg) : [...cur, arg]
  return act(a, async () => { S.settings = await call('PUT', '/api/settings', { favorites }) })
})
on(['preset'], (arg, kind, a) => { const [type, name] = arg.split(':'); return act(a, async () => { await call('POST', '/api/robot/preset', { type, name }); ui.modal = null }) })
// Stofzuiger: kamer kiezen op de kaart of in de lijst. Eigen actienaam; 'room:' opent de kamertekening van Apparaten.
on(['segsel'], arg => {
  const sel = selected()
  ui.sel = sel.includes(arg) ? sel.filter(x => x !== arg) : [...sel, arg]
  store.set('segments', ui.sel)
  return render()
})
on(['all'], () => { ui.sel = selected().length ? [] : segments().map(x => x.id); store.set('segments', ui.sel); return render() })
on(['runfan'], arg => { ui.run.fan = arg; return render() })
on(['runwater'], arg => { ui.run.water = arg; return render() })
on(['runtimes'], arg => { ui.run.iterations = Number(arg); return render() })
on(['start'], (arg, kind, a, r) => act('start', async () => { await call('POST', '/api/robot/clean', { rooms: selected(), fan: ui.run.fan ?? r.fan ?? undefined, water: ui.run.water ?? r.water ?? undefined, iterations: ui.run.iterations ?? 1 }); ui.run = {}; go('robot') }, 'Opdracht verstuurd'))
on(['confirm'], arg => { if (arg !== 'all') return; ui.modal = { type: 'confirm', title: 'Hele woning zuigen?', text: 'De robot zuigt alle kamers op de kaart.', ok: 'Hele woning starten', action: 'whole' }; return render() })
on(['whole'], () => { ui.modal = null; return act('whole', async () => { await call('POST', '/api/robot/command', { action: 'start' }); go('robot') }, 'Opdracht verstuurd') })
on(['refresh'], () => act('refresh', () => call('POST', '/api/robot/refresh', {}), 'Bijgewerkt'))
// Timers
on(['new', 'edit'], (arg, kind) => {
  const t = kind === 'new' ? { time: '09:00', days: [0, 1, 2, 3, 4], rooms: selected(), fan: '', water: '', iterations: 1 } : S.timers.find(x => x.id === Number(arg))
  if (!t) return
  ui.draft = JSON.parse(JSON.stringify(t))
  return go('timer')
})
on(['switch'], (arg, kind, a) => { const t = S.timers.find(x => x.id === Number(arg)); return t && act(a, () => call('POST', '/api/timers', { ...t, enabled: !t.enabled })) })
on(['day', 'troom'], (arg, kind) => {
  const k = kind === 'day' ? 'days' : 'rooms', v = kind === 'day' ? Number(arg) : arg
  ui.draft[k] = ui.draft[k].includes(v) ? ui.draft[k].filter(x => x !== v) : [...ui.draft[k], v]
  return render()
})
on(['tfan'], arg => { ui.draft.fan = arg; return render() })
on(['tpreset'], arg => { ui.draft.days = { work: [0, 1, 2, 3, 4], weekend: [5, 6], all: [0, 1, 2, 3, 4, 5, 6] }[arg]; return render() })
on(['ttimes'], arg => { ui.draft.iterations = Number(arg); return render() })
on(['twater'], arg => { ui.draft.water = arg; return render() })
on(['save'], () => act('save', async () => { await call('POST', '/api/timers', { ...ui.draft, enabled: true }); go(ui.back.pop() || 'timers', false) }, 'Timer opgeslagen'))
on(['delete'], () => {
  if (!ui.draft.confirm) { ui.draft.confirm = true; return render() }
  return act('delete', async () => { await call('DELETE', '/api/timers/' + ui.draft.id); go(ui.back.pop() || 'timers', false) }, 'Timer verwijderd')
})
// Energie: soort en periode wisselen tekent alleen het paneel opnieuw (het canvas van de woning blijft staan).
const eKeep = fn => { const sc = main.querySelector('.scroll'), y = sc?.scrollTop; fn(); ui.energy.sel = null; render(); const n = main.querySelector('.scroll'); if (n && y != null) n.scrollTop = y }
// Periodemenu: een keuze springt naar het nieuwste tijdvak; sluiten zet de focus terug op de periodeknop.
const ePillFocus = () => main.querySelector('.ePill')?.focus({ preventScroll: true })
on(['eperiod'], arg => { if (!E_NOW[arg]) return; eKeep(() => { ui.energy.period = arg; ui.energy.offset = 0; ui.energy.menu = false }); ePillFocus() })
on(['emenu'], () => {
  const open = !ui.energy.menu
  eKeep(() => { ui.energy.menu = open })
  if (!open) return ePillFocus()
  // Menu binnen beeld houden: zo nodig doorschuiven tot boven de navigatiebalk.
  const m = main.querySelector('.eMenu'), sc = main.querySelector('.scroll'), navTop = main.querySelector('nav')?.getBoundingClientRect().top ?? innerHeight
  if (m && sc) { const over = m.getBoundingClientRect().bottom - Math.min(innerHeight, navTop) + 12; if (over > 0) sc.scrollBy({ top: over, behavior: reduceMotion() ? 'auto' : 'smooth' }) }
  main.querySelector('.eMenu [aria-checked=true]')?.focus({ preventScroll: true })
})
// Een andere bron houdt periode en positie vast.
on(['ekind'], arg => eKeep(() => { ui.energy.kind = ['elec', 'solar', 'gas'].includes(arg) ? arg : 'elec' }))
on(['eprev'], () => eKeep(() => { ui.energy.offset = Math.max(E_MIN[ui.energy.period], ui.energy.offset - 1); ui.energy.menu = false }))
on(['enext'], () => eKeep(() => { ui.energy.offset = Math.min(0, ui.energy.offset + 1); ui.energy.menu = false }))
on(['eretry'], () => { ui.energy.error = ''; loadEnergy(true); render() })
on(['esel'], (arg, kind, a) => {
  const i = Number(arg), sc = main.querySelector('.scroll'), y = sc?.scrollTop
  if (ui.energy.dragged && Date.now() - ui.energy.dragged < 400) return
  eShow(i)
  const n = main.querySelector('.scroll'); if (n && y != null) n.scrollTop = y
  main.querySelector(`.eHit[data-i="${i}"]`)?.focus({ preventScroll: true })
})
on(['period'], arg => { ui.month = arg === '28'; return render() })
// Instellingen
on(['rotate'], arg => { ui.form.rotation = Number(arg); return render() })
on(['saveRooms'], () => {
  const names = Object.fromEntries(segments().map(x => [x.id, (ui.form.names[x.id] || '').trim()]))
  return act('saveRooms', () => call('PUT', '/api/settings', { segmentNames: names, mapRotation: ui.form.rotation }), 'Opgeslagen')
})
on(['saveSensors'], () => act('saveSensors', () => call('PUT', '/api/settings', { sensors: ui.form.sensors }), 'Startscherm opgeslagen'))
on(['saveEnergySet'], () => act('saveEnergySet', () => call('PUT', '/api/settings', { sensors: ui.form.sensors }), 'Energie opgeslagen'))


// Sleepbare lijst (favorieten, menu, rijen bij Muziek, kamers): greep + verborgen ±1-knoppen voor toetsenbord/schermlezer.
// Loslaten roept handle(`${kind}:${key}:${verschuiving}`) aan; elke handler verplaatst (splice), niet wisselen.
function dragRow(kind, key, i, n, label, inner, extra = '') {
  return `<div class="dragRow" data-key="${safe(key)}"><span class="dragGrip" aria-hidden="true">${icon('grip')}</span>${inner}<span class="srMove">${button(kind + ':' + key + ':-1', label + ' hoger', icon('up'), 'sr', i === 0 ? 'disabled' : '')}${button(kind + ':' + key + ':1', label + ' lager', icon('down'), 'sr', i === n - 1 ? 'disabled' : '')}</span>${extra}</div>`
}
const dragList = (kind, rows) => `<div class="dragList" data-drag="${kind}">${rows}</div>`
zbActions()
