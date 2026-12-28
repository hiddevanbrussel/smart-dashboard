export function connectHouse({mountHouse,element,features,api,watch,mapping,onError,base}){
 if(features?.proHouse!==true)return null
 const pending=new Set()
 let latest={},dead=false
 const scene=mountHouse(element,{base,toggle:async id=>{
  const key=mapping[id],s=latest[key]?.state
  if(dead||pending.has(id)||!key||!['on','off'].includes(s))return
  pending.add(id);paint()
  try{await api.change(id,s!=='on')}catch(e){if(!dead)onError(e)}
  finally{pending.delete(id);if(!dead)paint()}
 }})
 function paint(){
  const levels={},disabled=[]
  for(const id of ['living','kitchen','bed','office','bath']){
   const e=latest[mapping[id]]
   if(pending.has(id)||!['on','off'].includes(e?.state))disabled.push(id)
   const brightness=e?.attributes?.brightness
   levels[id]=e?.state==='on'?(Number.isFinite(brightness)?Math.max(1,brightness*100/255):100):0
  }
  scene.update(levels,disabled)
  scene.set({tv:!!mapping.tv&&['on','playing','paused','idle','buffering'].includes(latest[mapping.tv]?.state)})
 }
 paint()
 const unwatch=watch(states=>{if(!dead){latest=states;paint()}})
 return {
  remap(next){mapping=next;paint()},
  weather(condition,day,intensity=.8){
   const mode=({rainy:'rain',pouring:'rain',snowy:'snow','snowy-rainy':'snow',lightning:'storm','lightning-rainy':'storm',fog:'fog',cloudy:'clouds',partlycloudy:'clouds'})[condition]||'clear'
   scene.set({mode,day,intensity})
  },
  destroy(){dead=true;unwatch();scene.destroy()}
 }
}
