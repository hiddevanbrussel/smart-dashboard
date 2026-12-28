// Dreame in het raam (aangeleverd ontwerp v2): kleine robot op de vloer achter het raam van de woning, alleen als statusindicatie.
// windowRobot(svg) beweegt alleen horizontaal en zet het lampje; de echte status komt uit Valetudo.
function windowRobot(scene){
 const robot=scene.querySelector('#machine'),led=scene.querySelector('#led')
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const left=276,right=320,travel=3600,turn=400,half=travel+turn
 let elapsed=0,state='docked',frame,last,x=left,heading=1
 function draw(){
  robot.setAttribute('transform','translate('+x+' 0)')
  led.setAttribute('transform','translate('+(heading*7)+' 0)')
  led.setAttribute('fill',state==='paused'?'#ffbf6a':'#b9e8d2')
 }
 function tick(t){
  const dt=Math.max(0,t-last);last=t
  if(state==='returning'){
   heading=Math.max(-1,heading-dt/200)
   x=Math.max(left,x-dt*.020)
  }else{
   elapsed=(elapsed+dt)%(2*half)
   const phase=elapsed%half,dir=elapsed<half?1:-1
   const u=Math.min(phase/travel,1)
   const distance=u-Math.sin(2*Math.PI*u)*.075
   x=left+(right-left)*(dir===1?distance:1-distance)
   heading=dir*Math.cos(Math.PI*Math.max(0,phase-travel)/turn)
  }
  draw()
  if(state!=='returning'||x>left)frame=requestAnimationFrame(tick)
 }
 function refresh(){
  cancelAnimationFrame(frame)
  robot.style.display=['cleaning','paused','returning'].includes(state)?'':'none'
  if(reduced.matches)x=298
  draw()
  if(!document.hidden&&!reduced.matches&&['cleaning','returning'].includes(state)){
   last=performance.now();frame=requestAnimationFrame(tick)
  }
 }
 document.addEventListener('visibilitychange',refresh);reduced.addListener(refresh);refresh()
 return {set(value){
  if(value===state)return
  if(value==='docked'){x=left;elapsed=0;heading=1}
  state=value;refresh()
 },destroy(){cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',refresh);reduced.removeListener(refresh);robot.style.display='none'}}
}
