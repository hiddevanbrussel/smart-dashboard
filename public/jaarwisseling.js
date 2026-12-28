// Jaarwisseling (aangeleverd ontwerp): vuurwerk boven de woning op de mobiele Thuis. Klassiek script: newYearPhase en mountYear zijn globaal.
// Aanpassing voor de app: tap(e) wordt teruggegeven, zodat de bestaande tik-handler van de lucht hem kan doorgeven (het canvas zelf vangt geen tikken).
// Local wall clock, seconds. Supply the home's zoned Date parts if needed.
function newYearPhase(date){
 const m=date.getMonth(),d=date.getDate(),s=date.getHours()*3600+date.getMinutes()*60+date.getSeconds()
 const year=date.getFullYear(),pad=n=>String(n).padStart(2,'0')
 if(m===11 && d===31 && s>=64800){
  const t=86400-s
  return {stage:'eve',delay:t<=60?1.7:6,label:t<=3600?(year+1)+' over '+pad(Math.floor(t/60))+':'+pad(t%60):''}
 }
 if(m===0 && d===1)return {stage:s<300?'finale':s<3600?'fade':'greeting',delay:s<300?.8:2+(s-300)/300,label:'Gelukkig '+year+'!'}
 return {stage:'off',label:''}
}
// Dakmasker: klassieke woning of Woning Pro (nok 63 px hoger, gevels 107–341). Pro herkend aan .land.pro.
function yearRoof(el){
 const pro=!!el.closest('.pro')
 const roofY=x=>!pro?(x<107||x>342?400:x<187?286-(x-107)*83/80:x<=262?203:203+(x-262)*83/80):(x<107||x>341?400:x<187?220-(x-107.5)*80.5/79.5:x<=262?139.5:139.5+(x-262)*82.5/79)
 return {pro,roofY,clip(c){
  c.beginPath();c.moveTo(0,123);c.lineTo(440,123);c.lineTo(440,288)
  if(pro){c.lineTo(341,288);c.lineTo(341,222);c.lineTo(262,139.5);c.lineTo(187,139.5);c.lineTo(107.5,220);c.lineTo(107.5,297)}
  else{c.lineTo(342,286);c.lineTo(262,203);c.lineTo(187,203);c.lineTo(107,286)}
  c.lineTo(0,297);c.closePath();c.clip()
 },lift(x,y){return pro&&x>100&&x<348?Math.min(y,roofY(x)-16):y}}
}
function mountYear(canvas,label,clock=()=>new Date()){
 const c=canvas.getContext('2d'),motion=matchMedia('(prefers-reduced-motion: reduce)')
 const W=440,H=404
 canvas.width=880;canvas.height=808;c.scale(2,2)
 let frame,last=0,stage='',side=0,bursts=[],next=0,active=false
 const colors=['#ffda88','#ff98b7','#ddbeff','#fff1bd']
 function add(x,y,t,r){
  y=yearRoof(canvas).lift(x,y)
  const color=colors[side++%4]
  const rays=Array.from({length:34},(_,i)=>[i*Math.PI/17+Math.random()*.09,.5+Math.random()*.52])
  bursts.push({x,y,t,r,color,rays})
  if(bursts.length>9)bursts.shift()
 }
 function paint(t){
  c.clearRect(0,0,W,H)
  c.save()
  // Keep the roof, hills, controls and bin clear.
  yearRoof(canvas).clip(c)
  bursts=bursts.filter(b=>t-b.t<2.5)
  for(const {x,y,t:start,r,color,rays} of bursts){
   const a=t-start
   c.strokeStyle=color;c.fillStyle=color;c.lineCap='round'
   if(a<0){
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
    c.globalAlpha=Math.min(1,(2.5-a)*.7);c.lineWidth=.95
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
 let delay
 function tick(ms){
  if(ms-last>32){
   const t=ms/1000;last=ms
   if(t>=next){add(side%2?354+Math.random()*30:53+Math.random()*51,171+Math.random()*54,t+.52,40+Math.random()*23);next=t+delay}
   paint(t)
  }
  frame=requestAnimationFrame(tick)
 }
 function update(){
  const p=newYearPhase(clock())
  label.textContent=p.label;label.hidden=!p.label;delay=p.delay
  const run=!!delay&&!document.hidden
  if(stage===p.stage&&run===active)return
  stage=p.stage;active=run;cancelAnimationFrame(frame);bursts=[];paint(0)
  if(!run)return
  const t=performance.now()/1000
  side=0;add(77,205,t-.57,60);add(361,177,t-.39,50)
  if(stage==='finale'){add(300,153,t-.41,30);add(392,237,t-.55,33);add(40,258,t-.36,21)}
  paint(t);next=t+delay
  if(!motion.matches)frame=requestAnimationFrame(tick)
 }
 function reset(){stage='';update()}
 function tap(e){
  if(!active||motion.matches)return
  const b=canvas.getBoundingClientRect(),x=(e.clientX-b.left)*W/b.width,y=(e.clientY-b.top)*H/b.height
  const R=yearRoof(canvas)
  if(y>126&&y<272&&(x<110||x>340||y<R.roofY(x)-12))add(x,y,performance.now()/1000,46)
 }
 canvas.addEventListener('click',tap)
 document.addEventListener('visibilitychange',update);motion.addListener(reset)
 const timer=setInterval(update,500);update()
 return {update,tap,destroy(){clearInterval(timer);cancelAnimationFrame(frame);canvas.removeEventListener('click',tap);document.removeEventListener('visibilitychange',update);motion.removeListener(reset);c.clearRect(0,0,W,H);label.hidden=true}}
}
