// Muzieknoten bij de woning (aangeleverd ontwerp): decoratieve laag op de mobiele Thuis, alleen zichtbaar bij bevestigde muziekweergave. Speelt zelf niets af.
function mountMusicNotes(scene){
 const layer=document.createElement('div')
 layer.className='homeNotes'
 layer.setAttribute('aria-hidden','true')
 const pair='<path d="M9 17V6L21 3V14M9 9L21 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="6" cy="17.4" rx="4" ry="3.2"/><ellipse cx="18" cy="14.4" rx="4" ry="3.2"/>'
 const single='<ellipse cx="8" cy="17.6" rx="4.6" ry="3.4"/><path d="M10 18V2q9 3 8 10-2-4-5.5-4v10Z"/>'
 layer.innerHTML=[pair,single,single].map(s=>'<svg viewBox="0 0 24 24" fill="currentColor">'+s+'</svg>').join('')
 scene.appendChild(layer)
 let playing=false
 function refresh(){layer.dataset.playing=String(playing&&!document.hidden)}
 document.addEventListener('visibilitychange',refresh)
 return {setPlaying(value){playing=value===true;refresh()},destroy(){document.removeEventListener('visibilitychange',refresh);layer.remove()}}
}
