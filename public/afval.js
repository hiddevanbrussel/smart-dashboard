// Afval: één configuratie voor app en animatie (dekselkleur, rand, korte naam, kleurnaam).
// Kleuren zijn het voorstel uit het ontwerp; controleer ze tegen je eigen containers.
const WASTE = {
  pmd: { name: 'PMD', short: 'PMD', lid: '#ff973e', rim: '#ce5625', colour: 'oranje' },
  gft: { name: 'GFT', short: 'GFT', lid: '#72c86e', rim: '#298452', colour: 'groene' },
  papier: { name: 'Papier', short: 'Papier', lid: '#63b5ff', rim: '#3174cc', colour: 'blauwe' },
  rest: { name: 'Restafval', short: 'Rest', lid: '#acaebb', rim: '#656779', colour: 'grijze' }
}
// Adapt the source to [{type:'pmd', date:'2026-12-24'}] before calling.
function collectionPlan(entries, now=new Date(), zone='Europe/Amsterdam', startHour=15){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('nl-NL',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]))
 const today=Date.UTC(+parts.year,+parts.month-1,+parts.day)
 const ids=new Set(), plan=[]
 for(const item of entries||[]){
  if(!item||!['pmd','gft','papier','rest'].includes(item.type)||!/^\d{4}-\d{2}-\d{2}$/.test(item.date))continue
  const stamp=Date.parse(item.date+'T00:00:00Z')
  if(!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==item.date)continue
  const delta=(stamp-today)/86400000
  if(delta!==0 && !(delta===1 && +parts.hour>=startHour))continue
  const id=item.date+item.type
  if(!ids.has(id))plan.push({type:item.type,date:item.date,when:delta?'Morgen':'Vandaag'})
  ids.add(id)
 }
 return plan.sort((a,b)=>a.date.localeCompare(b.date))
}
