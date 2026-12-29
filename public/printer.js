// 3D-printer: pure functies model, read en command (uit het pakket Printer-3D). Gedeeld door server (require) en app (script).
// Normalized input. Times in minutes, temperature in °C, progress in percent.
const Printer = (() => {
 const labels={idle:'Gereed',preparing:'Voorbereiden',printing:'Print bezig',paused:'Gepauzeerd',error:'Storing',completed:'Print voltooid',cancelled:'Gestopt',offline:'Offline',unknown:'Onbekend'}
 const active=['preparing','printing','paused','error']
 const number=x=>typeof x==='number'&&Number.isFinite(x)?x:null
 function model(input={},now=Date.now(),ttl=300000){
  const state=Object.keys(labels).includes(input.state)?input.state:'unknown'
  const done=state==='completed'
  const value=number(input.progress)
  const progress=done?100:active.includes(state)&&value!==null?Math.max(0,Math.min(100,value)):null
  const minutes=state==='printing'&&number(input.remaining)!==null&&input.remaining>=0?Math.ceil(input.remaining):null
  const duration=minutes===null?null:minutes===0?'< 1 min':minutes<60?minutes+' min':Math.floor(minutes/60)+' u '+String(minutes%60).padStart(2,'0')+' min'
  const end=state==='printing'?(number(input.finish)??(minutes===null?null:now+minutes*60000)):null
  const completed=number(input.completedAt)
  const favorite=active.includes(state)||(done&&completed!==null&&now>=completed&&now-completed<ttl)
  const actions=state==='printing'?['pause','stop']:state==='paused'?['resume','stop']:[]
  const headline=done?'✓ Print voltooid':duration?'Nog '+duration:labels[state]
  return {state,progress,duration,end:end!==null&&end>now?end:null,favorite,headline,label:labels[state],actions:actions.filter(a=>input.capabilities?.includes(a)),short:[progress!==null&&!done?Math.round(progress)+'%':'',headline].filter(Boolean).join(' · ')}
 }
 // Inject authorized state map and field bindings. No implicit units or guessed sensor IDs.
 function read(states,config){
  const get=key=>{
   const field=config.fields?.[key],s=states[field?.id]
   if(!s||['unknown','unavailable'].includes(s.state))return null
   return field.attribute?s.attributes?.[field.attribute]:s.state
  }
  const numeric=key=>{
   const v=get(key)
   if(typeof v!=='number'&&(typeof v!=='string'||!v.trim()))return null
   return number(Number(v)*(config.fields[key].factor??1))
  }
  const stateRaw=states[config.fields?.state?.id]?.state
  const out={state:stateRaw==='unavailable'?'offline':(config.statusMap?.[get('state')]??'unknown')}
  for(const key of ['name','material','color','jobId'])out[key]=get(key)
  for(const key of ['progress','remaining','layer','layers','nozzle','bed'])out[key]=numeric(key)
  for(const key of ['finish','completedAt']){
   const v=get(key)
   out[key]=typeof v==='string'&&/T.*(Z|[+-]\d\d:\d\d)$/.test(v)?number(Date.parse(v)):null
  }
  out.capabilities=['pause','resume','stop'].filter(a=>config.actions?.[a])
  return out
 }
 async function command({action,jobId,confirmed,readCurrent,dispatch}){
  if(!['pause','resume','stop'].includes(action)||!confirmed||!jobId)throw Error('Bevestiging of print-ID ontbreekt')
  const current=await readCurrent()
  if(current.jobId!==jobId||!model(current).actions.includes(action))throw Error('Print of status gewijzigd')
  return dispatch(action,jobId)
 }
 return {model,read,command,labels}
})()
if(typeof module!=='undefined')module.exports=Printer
