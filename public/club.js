// Wedstrijd-effect (aangeleverd ontwerp TeamTracker v3): teamEvent beslist of een update een nieuw doelpunt is; mountClub tekent
// 3,8 s vuurwerk in de clubkleuren boven het huis (dakmasker, 440×404). Klassiek script: beide functies zijn globaal.
function teamEvent(a,b){
 if(!b||!b.id||!['pre','live','final'].includes(b.phase))return 'hide'
 if(!a||a.id!==b.id||a.team!==b.team||a.phase!=='live'||b.fresh===false)return 'show'
 if(![a.us,b.us,a.them,b.them].every(v=>Number.isInteger(v)&&v>=0))return 'show'

 if(b.phase==='live'&&b.us===a.us+1&&a.them===b.them)return 'goal'
 return 'show'
}


// Dakmasker: klassieke woning of Woning Pro (nok 63 px hoger, gevels 107–341). Pro herkend aan .land.pro.
function clubRoof(el){
 const pro=!!el.closest('.pro')
 const roofY=x=>!pro?(x<107||x>342?400:x<187?286-(x-107)*83/80:x<=262?203:203+(x-262)*83/80):(x<107||x>341?400:x<187?220-(x-107.5)*80.5/79.5:x<=262?139.5:139.5+(x-262)*82.5/79)
 return {pro,roofY,clip(c){
  c.beginPath();c.moveTo(0,123);c.lineTo(440,123);c.lineTo(440,288)
  if(pro){c.lineTo(341,288);c.lineTo(341,222);c.lineTo(262,139.5);c.lineTo(187,139.5);c.lineTo(107.5,220);c.lineTo(107.5,297)}
  else{c.lineTo(342,286);c.lineTo(262,203);c.lineTo(187,203);c.lineTo(107,286)}
  c.lineTo(0,297);c.closePath();c.clip()
 },lift(x,y){return pro&&x>100&&x<348?Math.min(y,roofY(x)-16):y}}
}
function mountClub(scene,colors=['#ff4157','#fff6f1']){
 const canvas=document.createElement('canvas'),motion=matchMedia('(prefers-reduced-motion: reduce)')
 canvas.width=880;canvas.height=808;canvas.className='teamLayer';canvas.setAttribute('aria-hidden','true')
 scene.appendChild(canvas)
 const c=canvas.getContext('2d'),W=440,H=404
 c.scale(2,2)
 let bursts=[],side=0,frame,timer
  function add(x,y,t,r){
  y=clubRoof(canvas).lift(x,y)
  const color=colors[side++%colors.length]
  const rays=Array.from({length:34},(_,i)=>[i*Math.PI/17+Math.random()*.09,.5+Math.random()*.52])
  bursts.push({x,y,t,r,color,rays})
  if(bursts.length>9)bursts.shift()
 }
 function paint(t){
  c.clearRect(0,0,W,H)
  c.save()
  // Keep the roof, hills, controls and bin clear.
  clubRoof(canvas).clip(c)
  bursts=bursts.filter(b=>t-b.t<2.5)
  for(const {x,y,t:start,r,color,rays} of bursts){
   const a=t-start
   c.strokeStyle=color;c.fillStyle=color;c.lineCap='round'
   if(a<-.52)continue; if(a<0){
    const Y=y+(-a/.52)**2*(288-y)
    for(let i=0;i<14;i++){c.globalAlpha=1-i/14;c.fillRect(x,Y+i*2,1.3,1.3)}
    continue
   }
   const k=1-Math.exp(-a*2.7), glow=c.createRadialGradient(x,y,0,x,y,r)
   glow.addColorStop(0,color);glow.addColorStop(1,color+'00')
   c.globalAlpha=.22*(1-a/2.5);c.fillStyle=glow;c.fillRect(x-r,y-r,2*r,2*r)
   c.fillStyle=color
   for(const [angle,speed] of rays){
    const dx=Math.cos(angle)*r*speed,dy=Math.sin(angle)*r*speed
    const px=x+dx*k,py=y+dy*k+10*a*a
    c.globalAlpha=Math.min(1,(2.5-a)*.7);c.lineWidth=1.55
    c.beginPath();c.moveTo(px,py)
    for(let j=1;j<=13;j++){
     const u=a*(1-j*.064),v=1-Math.exp(-u*2.7)
     c.lineTo(x+dx*v,y+dy*v+10*u*u)
    }
    c.globalAlpha*=Math.max(0,.92-a*.49);c.stroke()
    c.globalAlpha=(1-a/2.5)*(.7+.3*Math.sin(a*19+angle*5))
    c.fillRect(px-.9,py-.9,1.8,1.8)
   }
  }
  c.restore()
 }

 function stop(){
  clearTimeout(timer);cancelAnimationFrame(frame);bursts=[];paint(0)
 }
 function play(type){
  clear()
  if(type!=='goal'||document.hidden)return
  const start=performance.now()
  add(91,204,.54,69);add(350,161,.82,62);add(368,184,1,55);add(161,170,1.26,38)
  function draw(ms){
   const t=(ms-start)/1000
   paint(motion.matches?1.57:t)
   if(!motion.matches&&t<3.8)frame=requestAnimationFrame(draw)
  }
  draw(start)
  endTimer=setTimeout(stop,3800)
 }
 let endTimer
 function clear(){clearTimeout(endTimer);stop()}
 document.addEventListener('visibilitychange',clear)
 return {play,clear,destroy(){clear();canvas.remove();document.removeEventListener('visibilitychange',clear)}}
}
