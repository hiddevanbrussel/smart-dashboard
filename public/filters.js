// Apparaten-filters (uit het pakket Apparaten-Filters): pure functies zonder DOM. Invoer = zichtbare apparaten, één record per kaart.
// Inputs are user-visible devices. A card has one unique id and one category.
// value: degrees Celsius, position 0–100, or a boolean status. null = unknown.
const Filters=(()=>{
 const labels={climate:'Klimaat',lights:'Lampen',security:'Beveiliging',media:'Media',covers:'Rolluiken',cameras:"Camera’s",appliances:'Huishouden',vacuum:'Stofzuiger',switches:'Schakelaars'}
 const keys=Object.keys(labels)
 function preferences(p={}){
  const valid=a=>Array.isArray(a)?a.filter(x=>keys.includes(x)):[]
  return {order:[...new Set([...valid(p?.order),...keys])],hidden:[...new Set(valid(p?.hidden))]}
 }
 function summary(key,group){
  const values=group.map(x=>x.value).filter(x=>typeof x==='boolean'||Number.isFinite(x))
  if(!values.length)return 'Onbekend'
  const n=values.filter(Boolean).length
  const suffix=values.length<group.length?' · deels onbekend':''
  switch(key){
   case 'climate':{
    const fmt=v=>v.toLocaleString(typeof LOC==='string'?LOC:'nl-NL',{maximumFractionDigits:1})
    const a=fmt(Math.min(...values)),b=fmt(Math.max(...values))
    return (a===b?a:a+'–'+b)+'°'+suffix
   }
   case 'security':return (n?n+(n===1?' melding':' meldingen'):suffix?'Status onbekend':'Geen meldingen')+(n?suffix:'')
   case 'covers':return values.filter(v=>v===0).length+' gesloten'+suffix
   case 'cameras':return n+' online'+suffix
   case 'vacuum':return (group.length===1&&group[0].status?group[0].status:n+' actief')+suffix
   default:return n+(['lights','switches'].includes(key)?' aan':' actief')+suffix
  }
 }
 function select(devices,options={}){
  const {room='',category='',query=''}=options
  const prefs=preferences(options.prefs)
  const scope=devices.filter(x=>!room||x.room===room)
  const chips=[]
  for(const key of prefs.order){
   const group=scope.filter(x=>x.category===key)
   if(group.length&&!prefs.hidden.includes(key))chips.push({key,label:labels[key],status:summary(key,group)})
  }
  const active=chips.some(x=>x.key===category)?category:''
  const q=query.toLowerCase().trim()
  const items=scope.filter(x=>(!active||x.category===active)&&[x.name,x.roomName,labels[x.category]].join(' ').toLowerCase().includes(q))
  return {active,items,chips}
 }
 return {labels,keys,preferences,select}
})()
if(typeof module!=='undefined'&&module.exports)module.exports=Filters
