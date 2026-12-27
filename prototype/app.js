const products=['hero','overhead','vacuum']
const rooms=[
 ['Keuken','M14 34H202V239H82V290H14Z',108,166],
 ['Woonkamer','M14 290H82V340H164V354H202V462H164V507H35V462H14Z',108,411],
 ['Hal','M82 290H202V340H82Z',141,315],
 ['Wc','M164 239H202V290H164Z',183,265],
 ['Garage','M202 8H313V213H202Z',258,120]
]
const state={selected:[0,1,2,3],mode:'Auto',dark:false,task:null}
const frames=['vacuum'].map(page=>({page}))
const main=document.querySelector('main')
const picture=i=>'<img alt="" src="assets/products/'+products[i]+'.webp">'
const icon=n=>'<span aria-hidden="true">'+icons[n]+'</span>'
const button=(a,label,inside,cls='round')=>`<button class="${cls}" data-action="${a}" aria-label="${label}">${inside}</button>`
const dot=on=>'<i class="'+(on?'on':'')+'"></i>'
const back=()=>button('vacuum','Terug',icon('back'))
const settings=()=>button('settings','Instellingen',icon('settings'))
function summary(ids){
 return ids.length===1?rooms[ids[0]][0]:ids.length===5?'Alle ruimtes':ids.length+' ruimtes'
}
function floor(){
 const selected=state.selected
 return `<svg class="floor" viewBox="0 0 328 518" xmlns="http://www.w3.org/2000/svg" aria-label="Plattegrond begane grond">
 ${rooms.map(([name,d,x,y],i)=>{
 const active=selected.includes(i)
 return `<g role="button" tabindex="0" aria-label="${name}" aria-pressed="${active}" data-action="room${i}">
 <path d="${d}"/><text x="${x}" y="${y+6}">${name}</text>
 ${active&&i!==3?`<g transform="translate(${x} ${y-24})"><circle r="11"/><path d="M-5 0l3 3 7-7" fill="none" stroke="white" stroke-width="2.5"/></g>`:''}</g>`
 }).join('')}
 <g class="details" fill="none" stroke-width="2">
 <path class="fixed" d="M82 239H164V290H82ZM164 340h38v14h-38Z"/>
 <path d="M94 239v51m12-51v51m12-51v51m12-51v51m0-26 15 26m-15-26 34 10m-34-10 34-10m-34 10 15-25"/>
 <rect x="30" y="50" width="21" height="136" rx="4"/><rect x="63" y="65" width="31" height="68" rx="6"/>
 <rect x="130" y="65" width="43" height="66" rx="11"/>
 <path d="M130 75q-19 10 0 20m0 7q-19 10 0 20m43-47q19 10 0 20m0 7q19 10 0 20"/>
 <path d="M27 365h24v66h27v18H27ZM181 372h8v68h-8Z"/>
 <circle cx="100" cy="450" r="13"/>
 <path stroke-width="5" d="M14 34v428h21v45h129v-45h38V340H82v-8m0-34v-59h120V69m0-35V8h111v205H202M82 34h120M14 34h68M164 239v51h38M202 213v90m0 24v13"/>
 <path stroke="#aacbd1" stroke-width="5" d="M30 34h152M44 507h110m48-125v66"/>
 </g></svg>`
}
function mapPage(){
 const {selected,task}=state
 return `${top('Begane grond','vacuum')}
 <div class="mapTitle"><h2>Kies kamers</h2>${button('all','Selectie wisselen',selected.length?'Wis alles':'Alles kiezen','link')}</div>
 <div class="drawing">${floor()}</div>
 <div class="chips">${rooms.map(([n],i)=>`<button data-action="room${i}" aria-pressed="${selected.includes(i)}">${selected.includes(i)?icon('check'):''}${n}</button>`).join('')}</div>
 <div class="info">${task?'Stop eerst de huidige ronde':selected.length?summary(selected)+' geselecteerd':'Tik op een kamer'} · ${state.mode}</div>
 <button class="primary" data-action="${task?'vacuum':'start'}" ${!task&&!selected.length?'disabled':''}>${icon(task?'back':'play')}${task?'Naar bediening':'Start stofzuigen'}</button>${nav('robotDemo')}`
}
const asset=k=>typeof images==='undefined'?'assets/products/'+k+'.webp':images[k]
const art=(k,cl='')=>'<img alt="" class="'+cl+'" src="'+asset(k)+'">'
const sky=()=>art(state.dark?'night':'day','sky')
const photo=v=>({kookeiland:'island',koffiecorner:'coffee',eettafel:'table',pui:'patio'})[v.id.split('.')[1]]||'table'
function nav(active){
 const links=[['dashboard','home','Thuis'],['lamps','bulb','Lampen'],['robotDemo','power','Robot'],['planner','clock','Timers'],['more','grid','Meer']]
 return '<nav>'+links.map(([a,i,l])=>button(a,l,icon(i)+l,active===a?'chosen':'')).join('')+'</nav>'
}
const top=(label,a='dashboard')=>`<header>${button(a,'Terug',icon('back'))}<b>${label}</b>${button('prefs','Instellingen',icon('settings'))}</header>`
const title=(t,sub='')=>'<h2>'+t+'</h2>'+(sub?'<p>'+sub+'</p>':'')
const line=(a,i,t,s='')=>button(a,t,icon(i)+'<div>'+t+(s?'<small>'+s+'</small>':'')+'</div>'+icon('arrow'),'choice')
const values=arr=>'<div class="numbers">'+arr.map(([k,v])=>'<div><b>'+v+'</b><small>'+k+'</small></div>').join('')+'</div>'
function dashboard(){
 const night=state.dark
 return `<div class="phone front"><div><div class="land">${sky()}
 <header>${settingsHome()}${button('sun','Dag en nacht',icon(night?'moon':'sun')+(night?'8 °C':'16 °C'),'weather')}</header>
 <h1>Mijn woning</h1><p>Thuis　·　${night?'22:18':'09:41'}　·　Demo</p>
 ${button('sun','Dag en nacht','','skybutton')}</div>
 <div class="dock">${values([['Binnen',night?'20,5 °C':'21 °C'],['Verbruik',night?'380 W':'640 W'],['Zonnepanelen',night?'0 W':'1,8 kW']])}
 <h3>Favorieten</h3><div class="pair">
 ${button('lamps','Verlichting',icon('bulb')+icon('arrow')+'Verlichting<small>'+(night?'4 lampen aan':'Alles uit')+'</small>','fav accent')}
 ${button('robotDemo','Dreame D10s Pro',art('vacuum')+icon('arrow')+'Dreame D10s Pro<small>'+(state.task?(state.task.paused?'Gepauzeerd':'Bezig'):'In station')+' · 78%</small>','fav')}</div></div>
 ${nav('dashboard')}</div></div>`
}
function settingsHome(){return button('prefs','Instellingen',icon('settings'))}
function themes(){
 return '<h4>Weergave</h4><div class="themes">'+['light','dark','system'].map((v,i)=>`<button data-action="look${v}" aria-pressed="${v===theme}"><div>${art(i?'night':'day')}${i===2?art('day'):''}</div>${['Licht','Donker','Systeem'][i]}${theme===v?icon('check'):''}</button>`).join('')+'</div>'
}
function options(){
 return themes()+'<h4>Woning</h4>'+line('more','home','Verbindingen','Home Assistant en Valetudo')+line('planDemo','map','Kamerkaart')+'<h4>Robotdemo</h4>'+line('history','chart','Statistieken')+line('news','bell','Updates')+line('guide','power','Introductie')
}
function sheet(f){
 const power=f.modal==='suction'
 return `<div class="shade"><aside role="dialog" aria-modal="true" aria-label="Instellingen"><header><h3>${power?'Zuigkracht':'Instellingen'}</h3>${button('close','Sluiten',icon('close'))}</header>${power?modes.map((v,i)=>button('mode'+i,v,icon('fan')+'<div>'+v+'<small>'+['Zacht voor de avond','Dagelijks gebruik','Extra kracht','Hoogste stand'][i]+'</small></div>'+(v===state.mode?icon('check'):''),'choice '+(state.mode===v?'picked':''))).join(''):options()}</aside></div>`
}
function intro(){
 return top('Robotdemo')+'<div class="scroll"><div class="scene tall">'+art('hero','machine')+'</div>'+title('Slim stofzuigen','Kies de kamers op je plattegrond. Stel de zuigkracht in en start je ronde of plan een vast moment.')+line('planDemo','map','Kamers kiezen')+line('planner','clock','Weekplanning')+'</div>'+button('robotDemo','Naar de robot','Naar de robot '+icon('arrow'),'primary')
}
function device(f){
 const {task,selected,mode}=state
 const action=task?(task.paused?'Hervatten':'Pauzeren'):'Starten'
 return top('Robotdemo')+`<div class="scroll"><div class="machinePanel"><h2>Dreame D10s Pro</h2><p>${task?(task.paused?'Gepauzeerd':'Bezig')+' · '+summary(task.ids):'Klaar voor gebruik'}</p>
 <div class="wheel">${art('overhead')}</div><div class="actions">${button(task?'pause':selected.length?'start':'map',action,icon(task&&!task.paused?'pause':'play')+action,'run')}${task?button('stop','Stoppen',icon('stop')):''}</div></div>
 ${values([['Accu','78%'],['Tijd','<span class="duration">'+Math.floor(elapsed()/60)+':'+String(Math.floor(elapsed())%60).padStart(2,'0')+'</span>'],['Oppervlak','<span class="area">'+Math.floor(elapsed()/2)+' m²</span>']])}
 <div class="pair">${button('suction','Zuigkracht',icon('fan')+'Zuigkracht<small>'+mode+'</small>','short')}${button('map','Kamerkaart',icon('map')+'Kaart<small>'+summary(task?task.ids:selected)+'</small>','short')}</div>
 <div class="pair compact">${button('history','Statistieken',icon('chart')+'Statistieken','chip')}${button('news','Updates',icon('bell')+'Updates','chip')}</div></div>`+nav('robotDemo')
}
function timerList(){
 const active=data.timers.filter(t=>t.enabled)
 const week=days.map((d,i)=>'<div>'+d+'<b class="'+(active.some(t=>t.days.includes(i))?'scheduled':'')+'">'+active.filter(t=>t.days.includes(i)).length+'</b></div>').join('')
 return title('Weekplanning')+'<div class="box"><h3>Actieve timers per dag</h3><div class="week">'+week+'</div></div><h4>Mijn timers</h4>'+
 ([...data.timers].sort((a,b)=>a.time.localeCompare(b.time)).map(t=>`<div class="box timer">
 ${button('edit'+t.id,'Bewerk '+t.time,'<strong>'+t.time+'</strong><b>'+days.filter((_,i)=>t.days.includes(i)).join(' · ')+'</b><small>'+names(t.ids)+' · '+t.mode+'</small>','edit')}
 <button role="switch" aria-label="Timer ${t.time}" aria-checked="${t.enabled}" class="switch" data-action="switch${t.id}"></button></div>`).join('')||'<p>Nog geen timers.</p>')+
 button('new','Nieuwe timer','＋ Nieuwe timer','primary')+'<p class="notice">De demo voert timers uit zolang de pagina actief is. '+(saved?'':'Lokale opslag is hier niet beschikbaar.')+'</p>'
}
function extraPage(f){
 const edit=f.page==='editor'
 return top(edit?(f.draft.id?'Timer bewerken':'Nieuwe timer'):'Robotdemo',edit?'timers':'vacuum')+'<div class="scroll">'+(edit?editor(f.draft):f.page==='timers'?timerList():f.page==='stats'?title('Statistieken')+statsPage(f):title('Updates')+updates(f))+'</div>'+(edit?'':nav(f.page==='timers'?'planner':'robotDemo'))
}
function banner(){return '<div class="scene">'+sky()+'</div>'}
function welcomePage(){
 return banner()+title('Mijn woning','Gebruik beide koppelingen of kies er één.')+
 line('provider1','home','Home Assistant',haReady?'Verbonden · Apparaten bekijken':'Verlichting en robotstofzuigers')+
 line('provider0','power','Valetudo',valStatus?'Gekoppeld · Robot bedienen':'Directe verbinding met de robot')+
 '<h4>Ontdekken</h4>'+line('browse','grid',haReady?'Mijn apparaten':'Voorbeeldwoning')+line('guide','map','Robotdemo')
}
function hub(){
 const rows=devices.map((v,i)=>[v,i]).filter(([v])=>v.kind===category)
 let html=title(category?modules[category][0]:'Mijn apparaten',preview?'Voorbeeldwoning · Alleen uitlezen':'Home Assistant · Alleen uitlezen')
 if(!category)html+=Object.entries(modules).map(([k,[label]])=>{
 const items=devices.filter(v=>v.kind===k)
 return button('group'+k,label,'<div class="scene '+(k==='light'?'':'mint')+'">'+(k==='light'?art('table'):art('hero','machine'))+'</div><div>'+label+'<small>'+items.length+' gevonden'+(k==='light'?' · '+items.filter(v=>v.status==='Aan').length+' aan':'')+'</small>'+icon('arrow')+'</div>','wideCard')
 }).join('')
 else if(!rows.length)html+='<div class="box">Geen apparaten in deze categorie gevonden.</div>'
 else if(category==='light')html+='<div class="lampgrid">'+rows.map(([v,i])=>button('pick'+i,safe(v.name),art(photo(v))+'<div>'+safe(v.name)+'<small>'+icon('bulb')+safe(v.status)+'</small></div>','lamp '+(v.status==='Aan'?'lit':''))).join('')+'</div>'
 else html+=rows.map(([v,i])=>button('pick'+i,safe(v.name),'<div class="scene mint large">'+art('hero','machine')+'</div><div>'+safe(v.name)+'<small>'+safe(v.status)+' · '+safe(v.battery)+'</small>'+icon('arrow')+'</div>','wideCard')).join('')
 if(category==='vacuum')html+=line('provider0','power','Valetudo','Directe robotbediening')+line('guide','map','Robotdemo','Kaart, timers en statistieken')
 return html+(preview?'':button('refresh','Vernieuwen',busy?'Ophalen…':'Status vernieuwen','primary'))
}
function detailsPage(v){
 const lamp=v.kind==='light'
 return '<div class="scene large '+(lamp?'':'mint')+'">'+(lamp?art(photo(v)):art('overhead','machine'))+'</div>'+title(safe(v.name),preview?'Voorbeeldwoning · Alleen uitlezen':'Home Assistant · Alleen uitlezen')+
 '<div class="box"><div class="row">Status <b>'+safe(v.status)+'</b></div>'+(lamp?'':'<div class="row">Accu <b>'+safe(v.battery)+'</b></div>')+'<div class="row">Entiteit <b>'+safe(v.id)+'</b></div></div>'+
 (preview?'':button('refresh','Status vernieuwen',busy?'Ophalen…':'Status vernieuwen','primary'))+(lamp?line('list','bulb','Alle lampen'):line('provider0','power','Naar Valetudo'))
}
const days=['Ma','Di','Wo','Do','Vr','Za','Zo'],modes=['Stil','Auto','Turbo','Max']
const names=ids=>ids.map(id=>rooms[id][0]).join(', ')
const dayId=d=>(d.getDay()+6)%7
const stamp=d=>d.toLocaleDateString('nl-NL',{day:'numeric',month:'short'})
const clock=d=>d.toTimeString().slice(0,5)
function offset(n){
 const d=new Date();d.setDate(d.getDate()-n);return d
}
const area=ids=>ids.reduce((s,id)=>s+[25,22,4,1,16][id],0)
let data={timers:[{id:1,time:'09:00',days:[0,2,4],ids:[0,1,2],mode:'Auto',enabled:false}],events:[],runs:[],read:0}
for(let n=1;n<28;n++){
 if(n%4===0)continue
 const d=offset(n);d.setHours(9,15,0,0)
 const ids=[[0,1],[0,2],[0,1,2,3],[1]][n%4]
 data.runs.push({at:+d,ids,min:Math.round(area(ids)*.8)+n%5,m2:area(ids)})
}
let saved=true
try{data=JSON.parse(localStorage.getItem('sage-demo-1'))||data}catch{saved=false}
function save(){
 try{localStorage.setItem('sage-demo-1',JSON.stringify(data))}catch{saved=false}
}
function notify(text){
 data.events.unshift({text,at:Date.now()});data.events.length=Math.min(60,data.events.length);save()
}
function start(ids,mode,source){
 state.mode=mode
 state.task={ids:[...ids],paused:false,seconds:0,since:Date.now()}
 notify(source+' gestart · '+names(ids))
}
function elapsed(){let t=state.task;return t?t.seconds+(t.paused?0:(Date.now()-t.since)/1000):0}
function finish(done){
 const ids=state.task.ids,seconds=elapsed()
 const m2=done?area(ids):Math.min(area(ids),Math.floor(seconds/2))
 if(m2)data.runs.unshift({at:Date.now(),ids,min:Math.ceil(seconds/60),m2})
 notify((done?'Ronde voltooid':'Ronde gestopt')+' · '+names(ids))
 state.task=null
}
function tick(d=new Date()){
 let changed=false
 if(state.task&&elapsed()>=area(state.task.ids)*2){finish(true);changed=true}
 for(const t of data.timers){
 if(!t.enabled||!t.days.includes(dayId(d))||clock(d)!==t.time||t.last===d.toDateString())continue
 t.last=d.toDateString()
 if(state.task)notify('Timer overgeslagen · stofzuiger bezig')
 else start(t.ids,t.mode,'Timer')
 changed=true
 }
 if(changed&&['demo','dash'].includes(screen))render()
 if(state.task&&main.querySelectorAll){
 const seconds=Math.floor(elapsed())
 for(const n of main.querySelectorAll('.duration'))n.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
 for(const n of main.querySelectorAll('.area'))n.textContent=Math.floor(seconds/2)+' m²'
 }
}
function editor(t){
 const picks=(key,items)=>'<div class="picks">'+items.map((n,i)=>`<button data-action="${key+i}" aria-pressed="${key==='power'?t.mode===n:t[key].includes(i)}">${n}</button>`).join('')+'</div>'
 return `<label>Starttijd<input aria-label="Starttijd" type="time" required value="${t.time}"></label>
 <h4>Herhaal op</h4>${picks('days',days)}
 <h4>Kamers</h4>${picks('ids',rooms.map(r=>r[0]))}
 <h4>Zuigkracht</h4>${picks('power',modes)}
 <button class="primary" data-action="save" ${t.ids.length&&t.days.length&&t.time?'':'disabled'}>Opslaan en inschakelen</button>
 ${t.id?button('delete','Verwijderen',t.confirm?'Definitief verwijderen':'Timer verwijderen','remove'):''}`
}
function statsPage(f){
 const weeks=f.month?4:1
 const buckets=Array.from({length:7},(_,i)=>{
 const from=offset((7-i)*weeks-1),to=offset((6-i)*weeks)
 from.setHours(0,0,0,0);to.setHours(23,59,59,999)
 const runs=data.runs.filter(r=>r.at>=from&&r.at<=to)
 return {runs,label:weeks===1?days[dayId(from)]:from.getDate()+'/'+(from.getMonth()+1),min:runs.reduce((a,r)=>a+r.min,0)}
 })
 const runs=buckets.flatMap(b=>b.runs).reverse(),max=Math.max(1,...buckets.map(b=>b.min))
 return `<div class="picks period">${[7,28].map(n=>`<button aria-pressed="${n===weeks*7}" data-action="period${n}">${n} dagen</button>`).join('')}</div>
 <div class="box plot"><b>Schoonmaaktijd in minuten</b><div class="bars">${buckets.map(b=>`<div>${b.min}<b style="height:${b.min/max*25}cqw"></b>${b.label}</div>`).join('')}</div><small>${weeks===1?'Per dag':'Per vier dagen vanaf de getoonde datum'} · Demo</small></div>
 <div class="totals">${[[runs.length,'Rondes'],[runs.reduce((a,r)=>a+r.min,0),'Minuten'],[runs.reduce((a,r)=>a+r.m2,0),'m²']].map(([v,k])=>'<div>'+v+'<small>'+k+'</small></div>').join('')}</div>
 <h4>Geschiedenis</h4>${runs.sort((a,b)=>b.at-a.at).map(r=>`<div class="entry">${icon("check")}<div>${names(r.ids)}<small>${stamp(new Date(r.at))} · ${r.min} min · ${r.m2} m²</small></div></div>`).join('')}`
}
function updates(f){
 return `<div class="box firmware">${picture(2)}<h3>Dreame D10s Pro</h3><small>Firmware · Geen verbinding</small>${button('checkFW','Firmware controleren','Controleer firmware','primary')}${f.checked?'<small>Verbind je Dreame voor actuele informatie. In de demo kun je geen firmware ophalen.</small>':''}</div>
 <h4>Meldingen</h4>${data.events.map(e=>`<div class="entry">${icon("bell")}<div>${safe(e.text)}<small>${stamp(new Date(e.at))} · ${clock(new Date(e.at))} · Demo</small></div></div>`).join('')||'<small>Nog geen meldingen. Start een ronde of stel een timer in.</small>'}`
}
function extraAction(f,a){
 const t=f.draft,id=Number(a.match(/\d+$/)?.[0])
 if(['timers','stats','updates'].includes(a)){f.page=a;if(a==='updates'){data.read=Date.now();save()}}
 else if(a==='new'||a.startsWith('edit')){
 f.draft=a==='new'?{time:'09:00',ids:[...state.selected],days:[0,1,2,3,4],mode:state.mode}:JSON.parse(JSON.stringify(data.timers.find(x=>x.id===id)||null))
 if(f.draft)f.page='editor'
 }
 else if(a.startsWith('switch')){const timer=data.timers.find(x=>x.id===id);if(!timer)return;timer.enabled=!timer.enabled;notify('Timer '+timer.time+(timer.enabled?' aan':' uit'))}
 else if(a.startsWith('days')||a.startsWith('ids')){const k=a.startsWith('days')?'days':'ids';t[k]=t[k].includes(id)?t[k].filter(x=>x!==id):[...t[k],id]}
 else if(a.startsWith('power'))t.mode=modes[id]
 else if(a==='save'&&t.ids.length&&t.days.length&&t.time){
 data.timers=data.timers.filter(x=>x.id!==t.id)
 data.timers.push({...t,id:t.id||Date.now(),enabled:true,confirm:false});notify('Timer opgeslagen · '+t.time);f.page='timers'
 }
 else if(a==='delete'){if(!t.confirm)t.confirm=true;else{data.timers=data.timers.filter(x=>x.id!==t.id);notify('Timer verwijderd · '+t.time);f.page='timers'}}
 else if(a.startsWith('period'))f.month=id===28
 else if(a==='checkFW')f.checked=true
}
main.oninput=e=>{
 if(!e.target.matches('input[type=time]'))return
 const el=e.target.closest('.phone,.dash'),t=frames[el.dataset.frame].draft
 t.time=e.target.value
 el.querySelector('[data-action=save]').disabled=!(t.time&&t.days.length&&t.ids.length)
}

const systemTheme=window.matchMedia('(prefers-color-scheme: dark)')
let theme='light'
try{theme=localStorage.getItem('sage-theme')||'light'}catch{}
function applyTheme(){
 state.dark=theme==='dark'||(theme==='system'&&systemTheme.matches)
 document.body.classList.toggle('dark',state.dark)
}
applyTheme()
systemTheme.addEventListener?.('change',()=>{if(theme==='system'){applyTheme();render()}})
let screen='dash',origin='',error='',socket=null,busy=false,devices=[],chosen='',serial=0,timeoutId
function safe(v){return String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')}
let provider='ha',valBase='',valAuth='',valEpoch=0,valStatus=null,valNotice=''
const commands={start:'Alles starten',pause:'Pauzeren',stop:'Stoppen',home:'Naar station'}
const bridge=typeof location!=='undefined'&&location.protocol!=='file:'&&document.querySelector('meta[name=valetudo-bridge]')!==null
function providerTabs(){
 return '<div class="picks providers">'+['Valetudo','Home Assistant'].map((label,i)=>`<button data-action="provider${i}" aria-pressed="${provider===(i?'ha':'val')}">${label}</button>`).join('')+'</div>'
}
function valUI(){
 if(screen==='setup')return `<div class="welcome">${picture(0)}</div><h2>Valetudo</h2>
 <p>Rechtstreeks via de lokale API van Valetudo.</p>
 ${bridge?'<div class="box">Lokale server ingesteld</div>':`<label>Adres van Valetudo<input type="url" autocomplete="off" id="robotURL" spellcheck="false" autocapitalize="none" placeholder="http://192.168.1.50" value="${safe(valBase)}"></label>
 <details><summary>Gebruikersnaam en wachtwoord</summary><label>Gebruikersnaam<input id="valUser" autocomplete="off"></label><label>Wachtwoord<input id="valPassword" type="password" autocomplete="off"></label><small>Gebruik HTTPS of de lokale server bij aanmelding.</small></details>`}
 ${error?'<div role="alert">'+safe(error)+'</div>':''}
 <button data-action="valConnect" class="primary" ${busy?'disabled':''}>${busy?'Verbinding testen…':'Verbind met Valetudo'} ${icon('arrow')}</button>`
 const labels={on:'Aan',off:'Uit',docked:'In station',cleaning:'Bezig',idle:'Gereed',paused:'Gepauzeerd',returning:'Op weg naar station',error:'Fout',charging:'Opladen'}
 return `<div class="welcome">${picture(1)}</div><h2>Valetudo</h2><small>${safe(valBase||'Lokale server')} · ${clock(new Date(valStatus.at))}</small>
 <div class="box totals"><div>${safe(labels[valStatus.value]||valStatus.value)}<small>Status</small></div><div>${safe(valStatus.battery)}<small>Accu</small></div></div>
 <div class="notice" role="status">${safe(error||valNotice||'Live bediening · Opdrachten gaan naar je robot.')}</div>
 <div class="picks controls">${Object.entries(commands).map(([k,v])=>`<button data-action="cmd${k}" ${busy||error?'disabled':''}>${v}</button>`).join('')}</div>
 ${button('valRefresh','Status vernieuwen',busy?'Bezig…':'Status vernieuwen','primary')}`
}
async function valRequest(path,action){
 const headers=bridge?{'X-Sage':'1'}:{}
 if(valAuth)headers.Authorization=valAuth
 if(action)headers['Content-Type']='application/json'
 const res=await fetch(valBase+'/api/v2/robot/'+path,{method:action?'PUT':'GET',headers,body:action?JSON.stringify({action}):undefined,cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(9000)})
 if(!res.ok)throw Error([401,403].includes(res.status)?'auth':'http'+res.status)
 if(!action)return res.json()
}
async function valRun(action){
 if(busy)return
 const epoch=++valEpoch
 busy=true;error='';valNotice='';render()
 try{
 if(action){
 await valRequest('capabilities/BasicControlCapability',action)
 if(epoch!==valEpoch)return
 valNotice='Opdracht verzonden. Controleer de status.'
 await new Promise(resolve=>setTimeout(resolve,700))
 }
 if(epoch!==valEpoch)return
 const attrs=await valRequest('state/attributes')
 if(epoch!==valEpoch)return
 const status=Array.isArray(attrs)&&attrs.find(v=>v.__class==='StatusStateAttribute')
 if(!status?.value)throw Error('format')
 const level=attrs.find(v=>v.__class==='BatteryStateAttribute')?.level
 valStatus={value:status.value,battery:typeof level==='number'?level+'%':'Onbekend',at:Date.now()}
 screen='valLive'
 }catch(e){
 if(epoch!==valEpoch)return
 error=e.message==='auth'?'Controleer je inloggegevens.':e.message==='format'?'Geen Valetudo-status gevonden.':/^http\d+$/.test(e.message)?'API-fout '+e.message.slice(4)+'. Controleer het adres en de ondersteuning.':'Geen antwoord. Controleer het adres en je wifi. Blokkeert de browser de API, gebruik dan de lokale server uit het pakket.'
 if(action)error='Resultaat onzeker. '+error
 }finally{if(epoch===valEpoch){busy=false;render()}}
}
function valConnect(){
 if(busy)return
 valAuth=''
 if(!bridge){
 const read=id=>document.querySelector('#'+id).value
 try{
 const u=new URL(read('robotURL').trim())
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error()
 valBase=u.origin
 const user=read('valUser'),pass=read('valPassword')
 if(user||pass){
 if(!user||u.protocol!=='https:'){error='Gebruik een gebruikersnaam en HTTPS of stel de lokale server in.';render();return}
 valAuth='Basic '+btoa(String.fromCharCode(...new TextEncoder().encode(user+':'+pass)))
 }
 }catch{error='Vul het volledige adres in, inclusief http:// of https://, zonder pad.';render();return}
 }
 return valRun()
}

let preview=false,category='',haReady=false
const modules={vacuum:['Robotstofzuigers','power'],light:['Verlichting','bulb']}
function resetHA(){
 clearTimeout(timeoutId);const prev=socket;socket=null;prev?.close()
 devices=[];chosen='';category='';haReady=false;preview=false
}
function resetVal(){valEpoch++;valAuth='';valStatus=null;valNotice=''}
function showExample(){
 provider='ha';preview=true;screen='pick';category='';error=''
 devices=[['light.kookeiland','Kookeiland','Aan'],['light.koffiecorner','Koffiecorner','Uit'],['light.eettafel','Eettafel','Aan'],['light.pui','Pui','Uit'],['vacuum.dreame','Dreame D10s Pro','In station']].map(([id,name,status])=>({id,name,status,kind:id.split('.')[0],battery:'78%',at:Date.now()}))
}
function connection(){
 const title='Home Assistant'
 const current=devices.find(v=>v.id===chosen)
 let content=''
 if(screen==='welcome')content=welcomePage()
 else if(provider==='val')content=valUI()
 else if(screen==='setup')content=`${banner()}<h2>Home Assistant</h2><p>Koppel je woning één keer per sessie. Kies daarna verlichting of een robotstofzuiger.</p>
 <label>Home Assistant-adres<input id="address" type="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="https://ha.voorbeeld.nl" value="${safe(origin)}"></label>
 <label>Toegangstoken<input id="secret" type="password" autocomplete="off" placeholder="Plak je token" spellcheck="false"></label>
 <details><summary>Waar vind ik mijn token?</summary>Open je profiel in Home Assistant. Maak onder Beveiliging een langlevend toegangstoken aan. Gebruik alleen je eigen HTTPS-adres. De app bewaart het token niet.</details>
 ${error?'<div role="alert">'+safe(error)+'</div>':''}
 <button class="primary" data-action="connect" ${busy?'disabled':''}>${busy?'Verbinden…':'Verbinden'} ${icon('arrow')}</button>`
 else if(screen==='pick')content=hub()
 else if(current)content=detailsPage(current)
 const prev=screen==='welcome'?'dashboard':screen==='live'?'list':screen==='pick'&&category?'hub':'welcome'
 return '<div class="phone setup"><div>'+top(screen==='welcome'?'Sage Home':screen==='pick'||screen==='live'?'Mijn woning':'Verbindingen',prev)+'<div class="scroll">'+content+
 (screen!=='setup'&&screen!=='welcome'&&!preview?button('disconnect','Verbinding verbreken','Verbinding verbreken','remove'):'')+
 (screen==='setup'&&provider==='ha'?button('example','Voorbeeld','Bekijk voorbeeldwoning','demoLink'):'')+'</div>'+nav(category==='light'&&provider==='ha'?'lamps':'more')+'</div></div>'
}
function disconnect(msg=''){
 resetHA();busy=false;error=msg;screen='setup'
}
function fetchStatus(){
 busy=true;clearTimeout(timeoutId)
 timeoutId=setTimeout(()=>{disconnect('Geen antwoord ontvangen. Probeer opnieuw.');render()},12000)
 socket.send(JSON.stringify({id:++serial,type:'get_states'}))
}
function connectHA(address,token){
 if(busy)return
 disconnect()
 let url
 try{
 url=new URL(address.trim())
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error()
 origin=url.origin
 }catch{error='Vul je eigen HTTPS-adres in, zonder pad.';render();return}
 if(!token){error='Vul je toegangstoken in.';render();return}
 busy=true;render()
 const fail=msg=>{disconnect(msg);render()}
 let ws
 try{ws=socket=new WebSocket('wss://'+url.host+'/api/websocket')}catch{return fail('Deze browser kan de verbinding niet openen.')}
 timeoutId=setTimeout(()=>fail('Geen antwoord. Controleer het adres en je netwerk.'),12000)
 ws.onclose=()=>{if(socket===ws&&provider==='ha'&&screen!=='demo'&&screen!=='welcome')fail('Verbinding verbroken. Controleer het adres en je netwerk.');else if(socket===ws){resetHA();render()}}
 ws.onmessage=e=>{
 if(socket!==ws)return
 let m
 try{m=JSON.parse(e.data)}catch{return fail('Onbekend antwoord.')}
 if(m.type==='auth_required'&&token){ws.send(JSON.stringify({type:'auth',access_token:token}));token=''}
 else if(m.type==='auth_invalid')fail('Home Assistant weigert dit token.')
 else if(m.type==='auth_ok')fetchStatus()
 else if(m.type==='result'&&m.id===serial){
 clearTimeout(timeoutId);busy=false
 if(!m.success||!Array.isArray(m.result))return fail('Status ophalen mislukt.')
 const labels={on:'Aan',off:'Uit',docked:'In station',cleaning:'Bezig',idle:'Gereed',paused:'Gepauzeerd',returning:'Op weg naar station',unavailable:'Offline',error:'Fout',unknown:'Onbekend'}
 devices=m.result.filter(v=>/^(vacuum|light)\./.test(v.entity_id)).map(v=>({id:v.entity_id,kind:v.entity_id.split('.')[0],name:v.attributes?.friendly_name||v.entity_id,status:labels[v.state]||v.state,battery:typeof v.attributes?.battery_level==='number'?v.attributes.battery_level+'%':'Onbekend',at:Date.now()}))
 haReady=true
 screen=devices.some(v=>v.id===chosen)?'live':'pick';render()
 }
 }
}
function setupAction(a){
 if(busy&&!['close','appearance'].includes(a))return
 if(a==='example'){showExample();render();return}
 if(a==='welcome'||a.startsWith('provider')){
 if(preview)resetHA()
 error='';category='';chosen=''
 if(a==='welcome')screen='welcome'
 else{provider=a==='provider1'?'ha':'val';screen=provider==='ha'?(haReady?'pick':'setup'):(valStatus?'valLive':'setup')}
 render();return
 }
 if(a.startsWith('group')){category=a.slice(5);render();return}
 if(a==='hub'||a==='list'){if(a==='hub')category='';chosen='';screen='pick';render();return}
 if(a==='valConnect')return valConnect()
 if(a==='valRefresh')return valRun()
 if(a.startsWith('cmd')&&screen==='valLive'&&!busy&&!error){
 const cmd=a.slice(3)
 if(Object.hasOwn(commands,cmd)&&window.confirm(commands[cmd]+' op je echte stofzuiger?'))return valRun(cmd)
 return
 }
 if(a==='connect')return connectHA(document.querySelector('#address').value,document.querySelector('#secret').value.trim())
 if(a==='appearance')frames[0].modal='appearance'
 else if(a==='close')frames[0].modal=null
 else if(a.startsWith('pick')){chosen=devices[Number(a.slice(4))].id;screen='live'}
 else if(a==='refresh'&&!busy)fetchStatus()
 else if(a==='disconnect'){if(provider==='val')resetVal();else resetHA();screen='welcome';error=''}
 else if(a==='demo'){screen='demo';frames[0].page='vacuum'}
 render()
}

function decorate(){
 if(frames[0].modal){main.innerHTML=main.innerHTML.slice(0,-6).replace('<div>','<div inert>')+sheet(frames[0])+'</div>'}
}
function render(){
 if(screen==='dash'){main.innerHTML=dashboard();decorate();return}
 if(screen!=="demo"){main.innerHTML=connection();decorate();return}
 document.body.classList.toggle('dark',state.dark)
 main.innerHTML=frames.map((f,i)=>`<div class="phone ${f.page}" data-frame="${i}"><div ${f.modal?'inert':''}>${f.page==='map'?mapPage():f.page==='vacuum'?device(f):f.page==='intro'?intro():extraPage(f)}</div>${f.modal?sheet(f):''}</div>`).join('')
}
function act(f,a){
 if(a==='prefs'||a==='appearance'){f.modal='settings';render();return}
 if(a==='close'){f.modal=null;render();return}
 if(!a.startsWith('look'))f.modal=null
 if(busy&&screen!=='demo'&&!a.startsWith('look')){if(provider==='val')resetVal();else resetHA();busy=false;error=''}
 if(a==='more'||a==='welcome'||a==='setup'){if(preview)resetHA();category='';screen='welcome';render();return}
 if(a==='browse'){if(haReady){category='';chosen='';provider='ha';screen='pick'}else showExample();render();return}
 const routes={planner:'timers',history:'stats',news:'updates',guide:'intro'}
 if(routes[a]){screen='demo';f.page=routes[a];render();return}
 if(a==='dashboard'||a==='sun'){
 if(a==='sun'){theme=state.dark?'light':'dark';applyTheme();try{localStorage.setItem('sage-theme',theme)}catch{}}
 if(preview)resetHA()
 frames.forEach(v=>v.modal=null);screen='dash';render();return
 }
 if(a==='lamps'){
 if(haReady){provider='ha';screen='pick';chosen=''}else{showExample();devices.forEach((v,i)=>{if(v.kind==='light')v.status=state.dark?'Aan':'Uit'})}
 category='light';render();return
 }
 if(a==='robotDemo'||a==='planDemo'){frames[0].page=a==='robotDemo'?'vacuum':'map';screen='demo';render();return}
 if(a.startsWith('look')){
 theme=a.slice(4);applyTheme();try{localStorage.setItem('sage-theme',theme)}catch{};render();return
 }
 if(screen!=='demo')return setupAction(a)
 if(a==='setup'){frames.forEach(x=>x.modal=null);screen='welcome';render();return}
 f.modal=null
 if(['vacuum','map','intro'].includes(a))f.page=a
 else if(['settings','suction'].includes(a))f.modal=a
 
 else if(a.startsWith('mode'))state.mode=['Stil','Auto','Turbo','Max'][+a.slice(-1)]
 else if(a.startsWith('room')){
 const id=+a.slice(-1)
 state.selected=state.selected.includes(id)?state.selected.filter(v=>v!==id):[...state.selected,id]
 }
 else if(a==='all')state.selected=state.selected.length?[]:[0,1,2,3,4]
 else if(a==='start'&&state.selected.length&&!state.task){start(state.selected,state.mode,'Ronde');f.page='vacuum'}
 else if(a==='pause'&&state.task){const t=state.task;t.seconds=elapsed();t.since=Date.now();t.paused=!t.paused;notify(t.paused?'Ronde gepauzeerd':'Ronde hervat')}
 else if(a==='stop'&&state.task)finish(false)
 else extraAction(f,a)
 render()
}
main.onclick=e=>{
 const b=e.target.closest('[data-action]'),el=e.target.closest('.phone')
 if(!el||(!b&&!e.target.matches('.shade')))return
 const i=el.dataset.frame||0,a=b?.dataset.action||'close'
 act(frames[i],a)
 const panel=main.children[i]||main.children[0];if(!panel)return;if(panel.querySelector('.scroll')&&!panel.querySelector('aside')){panel.querySelector('.scroll').scrollTop=a.startsWith('look')?(el.querySelector('.scroll')?.scrollTop||0):0}
 ;(panel.querySelector('aside button')||panel.querySelector('[data-action="'+a+'"]')||panel.querySelector('button')).focus({preventScroll:true})
}
document.onkeydown=e=>{
 if(e.key==='Escape'){frames.forEach(f=>f.modal=null);render()}
 if(['Enter',' '].includes(e.key)&&e.target.matches('g[data-action]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}
}
render()

if(typeof setInterval!=="undefined")setInterval(()=>{tick()},1000)
