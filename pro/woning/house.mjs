// Scene coordinates match the 440 x 586.67 artwork, cropped at y=170.
function mountProWeather(canvas, options={}) {
 const c=canvas.getContext('2d'), W=440,H=404, rand=Math.random, sin=Math.sin
 const cfg={mode:'rain',day:false,intensity:.65,paused:false,...options}
 const media=matchMedia('(prefers-reduced-motion: reduce)')
 const base=cfg.base??''
 const images=['night'].map(name=>{const img=new Image();img.src=base+name+'.webp';return img})
 const scale=Math.min(2,window.devicePixelRatio||1)
 canvas.width=W*scale; canvas.height=H*scale;c.scale(scale,scale)
 const ground=365, roof=[[107.5,220],[187,139.5],[262,139.5],[341,222]]
 function surface(x){
  if(x<109||x>340)return ground
  if(x<188)return 221-(x-109)*81/79
  return x<=262?140:140+(x-262)*81/78
 }
 function line(points,color,width=1){
  c.beginPath();for(const [x,y] of points)c.lineTo(x,y)
  c.strokeStyle=color;c.lineWidth=width;c.lineJoin=c.lineCap='round';c.stroke()
 }
 function oval(x,y,w,h,paint,fill=true){
  c.beginPath();c.ellipse(x,y,w,h,0,0,7)
  if(fill){c.fillStyle=paint;c.fill()}else{c.lineWidth=.85;c.strokeStyle=paint;c.stroke()}
 }
 function glow(x,y,w,h,color){
  c.save();c.translate(x,y);c.scale(w,h)
  const g=c.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00')
  c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()
 }
 function gradient(y,end,...colors){
  const g=c.createLinearGradient(0,y,0,end)
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g
 }
 const drawTV=createTV()
 let t=0,last=0,frame,depth=0,flash=0,nextBolt=3,bolt=[],gust=0,dead=false
 const particles=[],sprays=[],rings=[]
 function strike(x=rand()<.5?55+rand()*50:350+rand()*60){
  if(media.matches)return
  flash=1; nextBolt=t+5+rand()*6
  const fork=(x,y,n,dx)=>Array.from({length:n},()=>[x+=dx+rand()*16-8,y+=6+rand()*7])
  const main=fork(x,48,23,x>220?-1:1)
  bolt=[main,fork(...main[7],8,4),fork(...main[13],6,-4)]
 }
 function drop(initial=false,x){
  const z=rand(), snow=cfg.mode==='snow', front=z>.81
  x=x??rand()*520-20
  const floor=front?ground+rand()*35:snow?snowLimit({x,z,front}):surface(x)
  return {x,y:initial?rand()*floor:-rand()*20,z,front,floor,phase:rand()*7,v:snow?13+z*35:350+z*350}
 }
 function reset(){
  particles.length=sprays.length=rings.length=0
  depth=cfg.mode==="snow"?(media.matches?.88:.26)*cfg.intensity:0; flash=0;nextBolt=t+2
  for(let i=0;i<240;i++)particles.push(drop(true))
 }
 function splash(x,y){
  for(let k=0;k<4;k++)sprays.push({x,y,vx:(rand()-.5)*95,vy:-16-rand()*45,age:0})
  if(y>=ground)rings.push({x,y,age:0})
 }
 function clouds(day,level){
  const storm=cfg.mode==='storm'
  for(let i=0;i<12;i++){
   const j=i%6, near=i>=6
   const x=((j*143+(near?84:0)+t*(near?9:4)*(.55+level))%858)-190
   const y=(near?181:138)+sin(i*4.4)*29
   c.save();c.translate(x,y);c.scale(1+.36*sin(i*7),.68+.17*sin(i*5))
   c.globalAlpha=(near?.52:.32)*level
   c.fillStyle=gradient(-82,16,day?(storm?'#59617a':'#ffffff'):(storm?'#191934':'#c6c1ed'),day?'#dce4ef00':'#9d90cd00')
   c.beginPath();c.moveTo(-142,20);c.bezierCurveTo(-142,-13,-113,-29,-89,-25)
   c.bezierCurveTo(-78,-52,-57,-60,-35,-50);c.bezierCurveTo(-10,-110,65,-94,77,-40)
   c.bezierCurveTo(112,-49,144,-22,145,20);c.fill();c.restore()
  }
 }
 function fog(level,front){
  c.save();c.globalAlpha=level*(front?.93:1)
  for(let i=0;i<12;i++){
   const x=(i*181+t*(front?14:7)+80)%940-250
   const y=(front?321:246)+43*sin(i*2.7+t*.18)
   glow(x,y,150+70*sin(i*4),22+14*(1+sin(i)),cfg.day?'#f7f6ffe0':'#d6daf3b3')
  }c.restore()
 }
 // The snow layer is cached independently from the drifting flakes.
 let driftCache, cacheKey=''
 function settledSnow(amount,day){
  const level=Math.round(amount*100)
  if(level<=0)return
  const key=level+'-'+day
  if(cacheKey!==key){
   if(!driftCache){
    driftCache=canvas.ownerDocument.createElement('canvas')
    driftCache.width=W*scale;driftCache.height=284*scale
   }
   const b=driftCache.getContext('2d')
   b.setTransform(scale,0,0,scale,0,-120*scale)
   b.clearRect(0,120,W,284)
   const d=level/100, h=8*d, shade=day?'#a0b7d4':'#8186b3',ice=day?'#e7f2ff':'#cbd6f3',white=day?'#fffefa':'#eff3ff'
   const grad=(y,end,...colors)=>{
    const g=b.createLinearGradient(0,y,0,end)
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g
   }
   function bank(a,z,top,bottom,color,step=1){
    b.beginPath()
    for(let i=a;i<z;i+=step)b.lineTo(i,top(i))
    b.lineTo(z,top(z))
    for(let i=z;i>a;i-=step)b.lineTo(i,bottom(i))
    b.lineTo(a,bottom(a));b.closePath();b.fillStyle=color;b.fill()
   }
   const rough=x=>.47*sin(x*.32)+.28*sin(x*.7)+.19*sin(x*1.73)+.08*sin(x*3.1)
   const mound=(x,center,width)=>Math.exp(-(((x-center)/width)**2))
   b.globalAlpha=Math.min(1,d*4)
   // Frost along the ground, deeper near the wall and shrubs.
   const groundTop=x=>366-d*(4+1.6*sin(x*.044)+.6*rough(x)+6*mound(x,105,22)+4*mound(x,337,21)+3*mound(x,202,36))
   bank(0,440,groundTop,()=>405,grad(355,401,white,ice,shade))
   bank(0,440,groundTop,x=>groundTop(x)+1.4*d,white)
   bank(0,440,x=>375+3*sin(.028*x)+1.4*sin(x*.067),()=>405,grad(371,407,white,ice,shade))
   b.save();b.globalAlpha=.42*d
   b.fillStyle='#ffdfb6';b.beginPath();b.ellipse(298,367,32,2.1,0,0,7);b.fill();b.restore()
   // Small snow caps follow the foliage outlines.
   for(const [x,y,w] of [[98,291,6],[89,340,9],[348,353,7],[39,317,4]]){
    const top=u=>y+5*((u-x)/w)**2-d*(2+rough(u))
    bank(x-w,x+w,top,u=>top(u)+d*(3+rough(u)),ice,.5)
   }
   // Soft shaded overhang below the gutter.
   const lip=x=>220+d*(3+rough(x)+1.7*mound(x,125,5)+1.2*mound(x,173,3))
   bank(108,184,x=>lip(x),x=>lip(x)+2*d,'#18204251')
   bank(107,185,()=>216,lip,grad(216,224,white,ice,shade))
   // Project the visible roof plane into the original house illustration.
   b.save()
   b.transform(1,0,-79/81,1,188,140-h*.55)
   const edge=u=>-d*(1.9+rough(u)+1.7*mound(u,18,8))
   bank(-1,75,edge,u=>81+d*(1.1+rough(u)),grad(0,83,white,ice,shade,ice,white))
   bank(0,74,edge,u=>edge(u)+2.4*d,white)
   // Slippery glass retains more snow at the frame and the foot.
   b.beginPath();b.rect(7,9,59,62);b.clip()
   b.fillStyle=grad(9,71,day?'#464769':'#302a50',day?'#67718b':'#514c73')
   b.fillRect(7,9,59,62)
   b.fillStyle='#e3eeff26'
   for(let x=21;x<66;x+=15)b.fillRect(x,9,.55,62)
   for(let y=24;y<71;y+=16)b.fillRect(7,y,59,.55)
   const upper=u=>9+d*(5+6*mound(u,18,8)+11*mound(u,55,10)+rough(u)*1.6+1.2*sin(u*.58))
   const lower=u=>71-d*(15+18*mound(u,11,11)+9*mound(u,61,9)+2*rough(u)+2*sin(u*.24))
   bank(7,66,()=>9,u=>upper(u)+1.7*d,shade)
   bank(7,66,()=>9,upper,grad(9,24,white,ice))
   bank(7,66,lower,()=>72,grad(39,71,white,ice,shade,ice))
   bank(7,66,lower,u=>lower(u)+2*d,white)
   for(let i=0;i<110;i++){
    const u=7+(i*17.83)%59,v=9+(i*37.49)%62
    const dist=Math.min(v-upper(u),lower(u)-v,u-7,66-u)
    if(dist>0 && dist<d*(6+4*sin(i))){
     b.fillStyle=white;b.beginPath();b.ellipse(u,v,d*(1+.6*sin(i)),d*(1.5+sin(i*4)),0,0,7);b.fill()
    }
   }
   b.restore()
   // Rounded right slope and ridge catch the light.
   const roofTop=x=>140+(x-262)*81/78-h*(.9+.15*rough(x)+.24*mound(x,324,9))
   bank(262,341,roofTop,x=>140+(x-262)*81/78+1,shade)
   bank(262,341,roofTop,x=>roofTop(x)+h*.72,day?white:ice)
   bank(262,341,roofTop,x=>roofTop(x)+h*.24,white)
   b.beginPath();b.ellipse(262,140-h*.55,3*d,3.55*d,0,0,7);b.fillStyle=white;b.fill()
   b.globalAlpha=1
   cacheKey=key
  }
  c.drawImage(driftCache,0,120,W,284)
 }
 function snowLimit(p){
  if(p.front)return p.floor
  const x=p.x, section=Math.min(1,p.z/.81)
  const ridge=188+74*section
  if(x>=ridge-79 && x<=ridge)return 140+(ridge-x)*81/79-depth*5
  if(x>ridge && x<=340)return surface(x)-depth*6
  if(x>=109 && x<ridge-79)return 221-depth*4
  return ground-4*depth
 }
 function bins(snow){
  const kinds={pmd:['#ff973e','#ce5625','PMD'],gft:['#72c86e','#298452','GFT'],papier:['#63b5ff','#3174cc','Papier'],rest:['#acaebb','#656779','Rest']}
  const types=[...new Set(cfg.bins||[])].filter(k=>Object.prototype.hasOwnProperty.call(kinds,k)).slice(0,2)
  types.forEach((key,i)=>{
   const [lid,rim,label]=kinds[key]
   c.save();c.translate(types.length===1?46:10+46*i,310);c.scale(.93,.93)
   const shape=(d,paint)=>{c.fillStyle=paint;c.fill(new Path2D(d))}
   oval(26,60,31,3,'#15132655')
   oval(13,56,5,5,'#181928')
   shape('M6 11L17 15L20 57L10 54Z','#252737')
   shape('M17 15L48 12L44 55L20 57Z',gradient(13,57,'#565968','#353746'))
   shape('M18 16L48 13L47 18L18 21Z','#25253680')
   shape('M20 20L22 20L24 53L22 54Z','#ffffff21')
   shape('M4 8L35 5L50 10L50 15L16 18L4 14Z',rim)
   shape('M4 8L35 5L50 10L16 13Z',lid)
   shape('M16 13L50 10L50 13L16 16Z',lid)
   line([[3,8],[3,4],[12,3],[13,7]],'#343644',2.4)
   line([[17,13],[49,10]],'#ffffff77',1)
   oval(18,55,5.6,6.1,'#191928');oval(18,55,2.4,2.6,'#676979')
   c.fillStyle='#fffcf5';c.textAlign='center';c.font='bold 7.6px sans-serif';c.fillText(label,32,34)
   if(snow && depth>0){
    c.globalAlpha=Math.min(1,depth*2.8)
    shape('M5 8Q6 5 13 6Q16 3 24 4Q32 0 39 5Q47 5 49 10L17 13Z','#eff5ff')
    line([[17,13],[30,11.8],[36,12],[48,10]],'#cedcf4',2.4*depth)
   }
   c.restore()
  })
 }
 function draw(dt){
  t+=dt
  const {mode,day,intensity:L}=cfg, snow=mode==='snow',storm=mode==='storm',rain=mode==='rain'||storm
  const img=images[0]
  if(!img.naturalWidth)return
  c.drawImage(img,0,-170,W,W*4/3)
  if(day){
   c.fillStyle=gradient(0,320,'#72b6f0','#b9dafe','#ffe3c3','#ffe8d100')
   c.fillRect(0,0,W,320)
  }
  if(mode!=='clear'){
   const sky=storm?['#13162f','#494771','#b08cae']:snow?['#374673','#8297bd','#edccdc']:mode==='fog'?['#494861','#9796b4','#d6c6d6']:['#332750','#726396','#e3a8b2']
   c.fillStyle=gradient(0,302,...(day&&!storm?['#627fa6','#b0c9dd','#f8e6d6']:sky),'#adaacf00')
   c.fillRect(0,0,W,302)
   c.fillStyle=storm?'#11143b60':day?'#48669918':'#26335429';c.fillRect(0,0,W,H)
   clouds(day,mode==='clouds'?L:.8)
  }
  if(mode==='fog')fog(L,false)
  if(storm){
   if(t>nextBolt&&dt&&L>0)strike()
   if(flash>0){
    c.save();c.globalAlpha=flash
    glow(bolt[0][0][0],130,200,200,'#d7e3ffba')
    c.shadowColor='#bacbff';c.shadowBlur=10
    bolt.forEach((p,i)=>line(p,i?'#c2d5ff':'#fff',i?.85:1.9));c.restore()
    flash=Math.max(0,flash-dt*2.5)
   }
  }
  // Restore sharp edges of the house in front of the sky.
  c.save();c.beginPath();for(const [x,y] of [...roof,[341,365],[107.5,365]])c.lineTo(x,y)
  c.clip();c.drawImage(img,0,-170,W,W*4/3);c.restore()
  drawWindows(c,cfg.levels,day)
  if(cfg.tv)drawTV(c,dt,cfg.levels?.living||0,day,media.matches)
  if(mode==='fog')fog(L,true)
  if(rain){
   c.fillStyle=gradient(365,404,day?'#718495':'#43335c',day?'#595b73':'#21172f');c.fillRect(0,365,W,39)
   c.save();c.globalAlpha=(cfg.levels?.living||0)/100;glow(302,369,57,38,'#ffcb8940')
   for(let i=0;i<27;i++)oval(300+sin(i*38+t*2)*28,366+i*1.35,5+3*sin(i+t*2),.5,'#ffdb9c35');c.restore()
  }
  if(snow){
   depth=Math.min(1,depth+dt*.105*L)
   settledSnow(depth,day)
  }
  if(cfg.bins?.length)bins(snow)
  gust*=Math.exp(-dt*2)
  if(rain||snow){
   const count=Math.round(L*(snow?235:175))
   c.save();c.beginPath();c.rect(0,85,W,H);c.clip()
   for(let i=0;i<count;i++){
    const p=particles[i],wind=gust+(snow?sin(t*1.35+p.phase)*(6+9*p.z)+sin(t*.72)*9+4:storm?-157:-62)
    p.y+=dt*p.v;p.x+=wind*dt
    const limit=snow?snowLimit(p):p.front?p.floor:surface(p.x)
    if(p.y>=limit||p.x< -30||p.x>490){
     if(rain&&p.y>=limit&&p.y-limit<26&&rand()<.55)splash(p.x,limit)
     particles[i]=drop();continue
    }
    c.globalAlpha=Math.min(1,Math.max(0,(p.y-85)/44))*(.28+p.z*.69)
    if(snow){
     const r=.42+p.z**2.8*1.7
     if(p.z>.91)glow(p.x,p.y,r*2.35,r*2.35,'#ffffffaa')
     oval(p.x,p.y,r,r,'#fff')
    }else line([[p.x,p.y],[p.x-wind*.018,p.y-p.v*.018]],'#d3eaff99',.5+p.z*.85)
   }
   for(let i=sprays.length-1;i>=0;i--){
    const p=sprays[i];p.age+=dt;p.x+=dt*p.vx;p.y+=dt*p.vy;p.vy+=dt*470
    if(p.age>.2){sprays.splice(i,1);continue}
    c.globalAlpha=1-p.age*5;oval(p.x,p.y,.9,.95,'#ecf6ff')
   }
   for(let i=rings.length-1;i>=0;i--){
    const p=rings[i];p.age+=dt
    if(p.age>.46){rings.splice(i,1);continue}
    c.globalAlpha=.6-p.age*1.3;oval(p.x,p.y,1+p.age*24,.3+p.age*5,'#ddeeff',false)
   }c.restore()
  }
  c.fillStyle=gradient(0,128,'#1c112e63','#21142d00');c.fillRect(0,0,W,128)
 }
 function tick(now){
  if(dead)return
  const still=cfg.paused||media.matches||document.hidden
  if(still||!last||now-last>=1000/32){draw(still||!last?0:Math.min(.066,(now-last)/1000));last=now}
  if(!still&&(cfg.mode!=='clear'||cfg.tv))frame=requestAnimationFrame(tick)
 }
 function restart(){cancelAnimationFrame(frame);last=0;tick(performance.now())}
 function set(p){
  const prev=cfg.mode;Object.assign(cfg,p)
  cfg.intensity=Math.min(1,Math.max(0,cfg.intensity))
  if(prev!==cfg.mode)reset()
  if(media.matches)flash=0
  restart()
 }
 function react(x,y){
  if(cfg.paused||media.matches)return
  if(cfg.mode==='storm'&&t>nextBolt-4)strike(x)
  if(cfg.mode==='rain')for(let i=0;i<7;i++)splash(x+rand()*36-18,surface(x)<ground?surface(x):Math.max(ground,Math.min(y,389)))
  if(cfg.mode==='snow')gust=x<220?100:-100
 }
 images.forEach(img=>img.onload=()=>{restart();if(!dead)cfg.onReady?.()})
 document.addEventListener('visibilitychange',restart);media.addEventListener('change',restart)
 reset();restart()
 return {set,react,destroy(){dead=true;cancelAnimationFrame(frame);media.removeEventListener('change',restart);document.removeEventListener('visibilitychange',restart)}}
}

// Source pixels in the original 1086 × 1448 artwork.
const rooms=[
 ['living','Woonkamer','M647 1109H827V1306H647Z',737,1207],
 ['kitchen','Keuken','M276 1189H444V1317H276Z',360,1253],
 ['bed','Slaapkamer','M647 788L827 972V1091H647Z',736,1000],
 ['office','Werkkamer','M316 1023H444V1102H316Z',391,1063],
 ['bath','Badkamer','M279 1024H305V1101H279Z',270,1063]
]
const windows=rooms.map(([id,,path])=>[id,new Path2D(path)])
function drawWindows(c,levels={},day){
 c.save();c.translate(0,-170);c.scale(440/1086,440/1086)
 for(const [id,path] of windows){
  const level=Math.min(100,Math.max(0,levels[id]||0))/100
  c.globalAlpha=1-level
  c.globalCompositeOperation='multiply';c.fillStyle=day?'#8eb4de':'#3e396e';c.fill(path)
  c.globalCompositeOperation='source-over';c.globalAlpha=.22*(1-level)
  c.fillStyle=day?'#8fbad5':'#221f3a';c.fill(path)
 }
 c.restore()
}
function mountHouse(el,options){
 const canvas=el.querySelector('canvas'),weather=mountProWeather(canvas,options)
 const buttons=rooms.map(([id,name,,x,y])=>{
  const b=document.createElement('button')
  b.className='zone';b.style.left=x/1086*100+'%';b.style.top=(y*440/1086-170)/404*100+'%'
  b.setAttribute('aria-label',name);b.title=name;b.onclick=()=>options.toggle(id);el.append(b)
  return [id,b]
 })
 function react(e){const r=canvas.getBoundingClientRect();weather.react((e.clientX-r.left)*440/r.width,(e.clientY-r.top)*404/r.height)}
 canvas.addEventListener('click',react)
 return {set:weather.set,react:weather.react,update(levels,disabled=[]){
  for(const [id,b] of buttons){b.disabled=disabled.includes(id);b.setAttribute('aria-pressed',String(levels[id]>0))}
  weather.set({levels})
 },destroy(){buttons.forEach(([,b])=>b.remove());canvas.removeEventListener('click',react);weather.destroy()}}
}

// Simulated bounced light. This never accesses video or changes a lamp.
// Each shot has its own exposure, duration, white balance and transition.
// Smooth, non-periodic variation within shots keeps the light from pulsing.
function createTV(){
 const shots=[
 [174,205,238,.64],[185,201,218,.36],[203,214,229,.74],
 [225,198,171,.47],[140,176,217,.29],[178,196,219,.54],
 [201,212,223,.46],[157,185,223,.70],[237,214,185,.56]
 ]
 let seed=78143
 function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 let from=shots[0],to=from,cut=1.85,at=0,fade=.3,age=0
 const ease=x=>x*x*(3-2*x)
 const noise=x=>{
  const hash=n=>{const z=Math.sin(n*51.19+7.13)*15371.5;return z-Math.floor(z)-.5}
  const k=Math.floor(x)
  return hash(k)*(1-ease(x-k))+hash(k+1)*ease(x-k)
 }
 return function drawTV(c,dt,level,day,still){
  age+=dt
  if(age>=cut){
   from=to;at=age
   const choices=shots.filter(s=>s!==from)
   to=choices[Math.floor(random()*choices.length)]
   fade=.24+.48*random()
   cut=age+1.4+3.9*random()**1.7
  }
  const t=still?0:age
  const p=still?shots[0]:from.map((v,i)=>v+(to[i]-v)*ease(Math.min(1,(age-at)/fade)))

  const light=Math.min(1,Math.max(0,level/100))
  // Compensate for the amber wall only when the room lamp is on.
  const rgb=p.slice(0,3).map((v,k)=>Math.round(Math.max(0,Math.min(255,v+[-64,-19,32][k]*light)))).join(',')
  const gain=(p[3]+.15*noise(t*1.9)+.064*noise(t*4.1)+.09*noise(t*.65))*(day?.53+.29*light:1)*(1+.23*light)
  const y=115+noise(t*.83)*14
  c.save()
  c.translate(0,-170);c.scale(440/1086,440/1086);c.translate(647,1109)
  c.beginPath();c.rect(1,1,178,195);c.clip()
  function pool(x,y,w,h,strength){
   c.save();c.translate(x,y);c.scale(w,h)
   const g=c.createRadialGradient(0,0,0,0,0,1)
   g.addColorStop(0,'rgba('+rgb+',1)');g.addColorStop(.52,'rgba('+rgb+',.47)');g.addColorStop(1,'rgba('+rgb+',0)')
   c.globalAlpha=Math.min(1,gain*strength);c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()
  }
  // Diffuse light on the wall behind the silhouettes.
  c.save()
  c.clip(new Path2D('M0 0H180V197H0Z M0 141H69Q80 141 80 152Q88 152 88 159V197H0Z M97 197V101H80L87 75H110L118 101H101V197Z'),'evenodd')
  pool(195,y,249-61*light,183-19*light,1.02)
  pool(170,y+8,78+15*light,94,.35+.26*light)
  c.restore()
  // Fabric, floor and the edge of the lampshade pick up less light.
  c.globalCompositeOperation=light>.5?'source-over':'screen'
  pool(144,198,146,29,.39+.26*light)
  c.save()
  c.clip(new Path2D('M0 141H69Q80 141 80 152Q88 152 88 159V197H0Z'))
  pool(99,145,98,41,.52+.19*light)
  c.restore()
  c.globalAlpha=.52*gain;c.strokeStyle='rgb('+rgb+')';c.lineWidth=2
  c.stroke(new Path2D('M111 77L117 100H106 M66 142Q79 141 79 152Q87 152 87 160V175'))
  c.restore()
 }
}

export {mountHouse,rooms}
