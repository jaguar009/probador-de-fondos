'use strict';
(() => {
const $=id=>document.getElementById(id), all=q=>[...document.querySelectorAll(q)]
const text=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+window.ICONOS[name]+'</svg>'
all('[data-icon]').forEach(n=>n.outerHTML=icon(n.dataset.icon))
const clean=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem('fc-'+k))??d}catch{return d}}
const store=(k,d)=>{try{localStorage.setItem('fc-'+k,JSON.stringify(d))}catch{}}
const cats=[['Todos','grid-2x2'],['Retro','cassette-tape','#d45240'],['Anime','headphones','#982da9'],['Sanrio','bow','#f20862'],['Animales','paw-print','#f36a07'],['Música','music','#fb146a'],['Naturaleza','leaf','#28af38'],['Fantasía','star','#ad47ec'],['Oscuros','moon','#660a8b'],['Pastel','heart','#ff5ba2'],['Memes','laugh','#d68d00'],['Estilo','gem','#428be0'],['Cine y TV','clapperboard','#ec526a'],['Autos','car-front','#144fc1'],['Festivos','snowflake','#00a0bd'],['Gaming','gamepad-2','#5c32cc']]
const byId=new Map(), items=[...(window.NUEVOS||[]).map((v,i)=>({...v,rank:v.rank??90000-i})),...window.FONDOS]
const collections=[...new Set(items.map(v=>v.collection))].sort((a,b)=>a.localeCompare(b,'es',{numeric:true}))
for(const [order,v] of items.entries()){
 byId.set(v.id,v)
 v.order=order
 v.index=clean([v.title,v.sub,v.collection,...v.tags,...v.categories].join(' '))
}
const liked=new Set(load('likes',[]).filter(k=>byId.has(k)))
const preview=(v,m)=>'imagenes/'+m+'/'+v.id+'.webp'
const strip=v=>v.src||preview(v,'perfil')
const cap=v=>[v.collection.replace(/^\d+ · /,''),v.sub].filter(Boolean).join(' · ')
const modeName={pc:'PC',movil:'Móvil'}
const s={cat:'Todos',mode:matchMedia('(max-width:650px)').matches?'movil':'pc',query:'',likes:false,sort:'curated',collection:''}
const requestedCategory=new URLSearchParams(location.search).get('categoria')
if(requestedCategory)s.cat=cats.find(([name])=>clean(name)===clean(requestedCategory))?.[0]||'Todos'
let results=[], current=null, person=null, demo=null, noticeTimer, lookup, cursor=0, wasOpened=false
function toast(message){
 clearTimeout(noticeTimer);const n=$('notice');($('zoom').open?$('zoom'):$('detail').open?$('detail'):document.body).append(n)
 n.textContent=message;n.hidden=false;noticeTimer=setTimeout(()=>n.hidden=true,3000)
}
function toggleLike(id){
 if(liked.has(id))liked.delete(id);else liked.add(id)
 store('likes',[...liked]);buttons()
 if(s.likes)render()
}
function buttons(){
 $('likedCount').textContent=liked.size;$('likedCount').hidden=!liked.size
 for(const btn of all('[data-like]')){
  let saved=liked.has(btn.dataset.like)
  btn.setAttribute('aria-pressed',saved);btn.setAttribute('aria-label',(saved?'Quitar de favoritos · ':'Guardar en favoritos · ')+byId.get(btn.dataset.like).title)
 }
}
const votes=window.publicLikes?.({byId,toast,update:refreshVotes})??{
 count:()=>0,button:()=>'',sync(){},start(){},refresh(){}
}
if(!window.publicLikes){
 $('popular').hidden=true
 $('sort').querySelector('[value=popular]').disabled=true
}
const medalNames=['Oro','Plata','Bronce']
function medal(v,i){
 if(s.sort!=='popular'||i>2||!votes.count(v.id))return ''
 return '<span class="medal place-'+(i+1)+'" aria-label="'+medalNames[i]+'" role="img">'+(i+1)+'</span>'
}
function sortResults(){
 if(s.sort==='popular')results.sort((a,b)=>votes.count(b.id)-votes.count(a.id)||a.order-b.order)
 else if(s.sort!=='curated')results.sort((a,b)=>s.sort==='az'?a.title.localeCompare(b.title,'es'):s.sort==='recent'?b.rank-a.rank:a.rank-b.rank)
}
// Al actualizar la clasificación se conservan las imágenes y las vistas del avatar.
function refreshVotes(){
 votes.sync()
 if(s.sort!=='popular')return
 const cards=$('cards'),focused=document.activeElement
 const nodes=new Map(results.map((v,i)=>[v.id,cards.children[i]]))
 sortResults()
 for(const badge of all('.medal'))badge.remove()
 results.forEach((v,i)=>{
  const card=nodes.get(v.id)
  if(cards.children[i]!==card)cards.insertBefore(card,cards.children[i])
  if(i<3)card.insertAdjacentHTML('beforeend',medal(v,i))
 })
 if(cards.contains(focused)&&document.activeElement!==focused)focused.focus({preventScroll:true})
}
const featured=[
 [146,'Dos pequeños astronautas en un cielo de chicle.','#a6084b','169%','69%','-57%','182%','68%'],
 [142,'Alas negras bajo un eclipse escarlata.','#1c0f1c','80%','71%','-51%','117%','71%'],
 [131,'Cinnamoroll espera el próximo tren en Kamakura.','#003e68','130%','70%','-59%','166%','69%']]
function pick(index){
 cursor=(index+featured.length)%featured.length
 const [num,label,tone,size,left,focus,ms,mx]=featured[cursor],v=items.find(i=>i.n===num)
 $('featured').textContent=v.title;$('summary').textContent=label
 $('spot').style.cssText='--tone:'+tone+';--size:'+size+';--left:'+left+';--focus:'+focus+';--mx:'+mx+';--ms:'+ms
 $('cover').innerHTML='<img alt="" fetchpriority="high" src="'+preview(v,'pc')+'">'
 $('open-pick').onclick=()=>openItem(v.id)
 all('#dots button').forEach((b,j)=>b.setAttribute('aria-pressed',j===cursor))
}
$('dots').innerHTML=featured.map(([num],i)=>'<button aria-label="Destacar '+text(items.find(x=>x.n===num).title)+'" data-pick="'+i+'"></button>').join('')
$('dots').onclick=e=>{const b=e.target.closest('button');if(b)pick(+b.dataset.pick)}
$('prev').onclick=()=>pick(cursor-1);$('next').onclick=()=>pick(cursor+1);pick(0)
const option=(v,t)=>'<option value="'+text(v)+'">'+text(t)+'</option>'
$('collection').innerHTML=option('','Todas las colecciones')+collections.map(v=>option(v,v)).join('')
$('filter-cat').innerHTML=cats.map(([v])=>option(v,v==='Todos'?'Todas las categorías':v)).join('')
$('categories').innerHTML=cats.map(([v,i,c])=>'<button data-cat="'+v+'" style="--color:'+(c||'inherit')+'">'+icon(i)+v+'</button>').join('')
const rail=$('categories')
function catButtons(){
 const max=rail.scrollWidth-rail.clientWidth
 $('backcat').hidden=rail.scrollLeft<12
 $('morecat').disabled=rail.scrollLeft>=max-4
 $('morecat').hidden=rail.scrollWidth<=rail.clientWidth+1&&rail.clientWidth+50<=rail.parentElement.clientWidth+1
}
const motion=matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'
$('backcat').onclick=()=>rail.scrollBy({left:-rail.clientWidth*.82,behavior:motion})
$('morecat').onclick=()=>rail.scrollBy({left:rail.clientWidth*.82,behavior:motion})
rail.addEventListener('scroll',catButtons);window.addEventListener('resize',catButtons);document.fonts.ready.then(catButtons)
function setCat(v){
 s.cat=v;render()
 const el=rail.querySelector('[aria-pressed=true]')
 rail.scrollTo({left:el.offsetLeft-rail.offsetLeft-(rail.clientWidth-el.offsetWidth)/2,behavior:motion})
}
rail.onclick=e=>{const b=e.target.closest('[data-cat]');if(b)setCat(b.dataset.cat)}
$('modes').onclick=e=>{let b=e.target.closest('[data-mode]');if(b){s.mode=b.dataset.mode;render()}}
$('q').oninput=e=>{s.query=e.target.value;render()}
function reset(likes=false){
 Object.assign(s,{cat:'Todos',query:'',likes,sort:'curated',collection:''})
 $('q').value='';rail.scrollLeft=0;render()
}
$('explore').onclick=$('reset').onclick=()=>reset()
$('home').onclick=e=>{e.preventDefault();reset();pick(0)}
$('likes').onclick=()=>reset(!s.likes)
$('popular').onclick=()=>{
 s.sort=s.sort==='popular'?'curated':'popular'
 render()
 if(s.sort==='popular')votes.refresh()
}
const jump=document.createElement('button')
jump.innerHTML=icon('arrow-up');jump.id='jump';jump.setAttribute('aria-label','Volver a los filtros');jump.className='circle';jump.hidden=true
document.body.append(jump)
window.addEventListener('scroll',()=>{jump.hidden=scrollY<innerHeight*.85||scrollY+innerHeight>=document.documentElement.scrollHeight-75},{passive:true})
$('top').onclick=jump.onclick=()=>window.scrollTo({top:0,behavior:motion})
$('filters').onclick=()=>{
 $('filter-cat').value=s.cat;$('collection').value=s.collection;$('sort').value=s.sort;$('settings').showModal()
}
$('clearfilters').onclick=()=>{$('filter-cat').value='Todos';$('collection').value='';$('sort').value='curated'}
$('filter-form').onsubmit=e=>{e.preventDefault();s.collection=$('collection').value;s.sort=$('sort').value;$('settings').close();setCat($('filter-cat').value)}
const lazy=new IntersectionObserver(entries=>{for(const {target,isIntersecting} of entries)if(isIntersecting){
 lazy.unobserve(target); if(target.isConnected)paint(target,true)
}},{rootMargin:'450px'})
function frame(v,mode,small=false){
 return '<span class="frame '+mode+'" data-id="'+v.id+'" data-kind="'+mode+'" data-small="'+Number(small)+'"></span>'
}
function paint(node,priority){
 const v=byId.get(node.dataset.id),mode=node.dataset.kind
 const profile=person||(v.src?demo:null)
 if(profile){
  if(!priority){lazy.observe(node);return}
  node.replaceChildren(Avatares.vista(mode,strip(v),profile));return
 }
 if(v.src){node.innerHTML='<span class="waiting">Prueba con tu avatar</span>';return}
 const img=new Image();img.draggable=false
 img.loading=priority?'eager':'lazy';img.decoding='async';img.alt=v.title+' · '+modeName[mode]
 img.src=preview(v,mode);node.replaceChildren(img)
}
function refresh(){
 const views=all('#cards .frame')
 lazy.disconnect();views.forEach((slot,i)=>paint(slot,i<8))
}
function render(){
 if(location.protocol!=='file:'){
  const url=new URL(location.href)
  if(s.cat==='Todos')url.searchParams.delete('categoria')
  else url.searchParams.set('categoria',s.cat)
  if(url.href!==location.href)history.replaceState(history.state,'',url)
 }
 const words=clean(s.query).split(' ').filter(Boolean)
 results=items.filter(v=>(!s.likes||liked.has(v.id))&&(s.cat==='Todos'||v.categories.includes(s.cat))&&(!s.collection||v.collection===s.collection)&&words.every(w=>v.index.includes(w)))
 sortResults()
 $('spot').hidden=!!(s.likes||s.query||s.collection||s.cat!=='Todos'||person)
 $('heading').textContent=s.likes?'Mis favoritos':s.query?'Resultados':s.cat==='Todos'?'Explorar fondos':s.cat
 $('count').textContent=results.length
 $('likes').setAttribute('aria-pressed',s.likes);$('explore').setAttribute('aria-pressed',!s.likes)
 all('#modes button').forEach(b=>b.setAttribute('aria-pressed',s.mode===b.dataset.mode))
 all('#categories button').forEach(b=>b.setAttribute('aria-pressed',s.cat===b.dataset.cat))
 $('popular').setAttribute('aria-pressed',s.sort==='popular')
 $('sort').value=s.sort
 const showSort=s.sort!=='curated'&&s.sort!=='popular'
 $('filters').dataset.applied=!!(s.collection||showSort)
 const chip=(key,value)=>'<button data-remove="'+key+'">'+text(value)+icon('x')+'</button>'
 let a='<button class="accent" data-me>'+icon('user-round')+(person?'@'+text(person.nombre):'Probar con mi avatar')+'</button>'
 if(s.collection)a+=chip('collection',s.collection)
 if(showSort)a+=chip('sort',$('sort').selectedOptions[0].text)
 if(s.cat!=='Todos'||s.query||s.collection||showSort)a+='<button class="under" id="clear">Limpiar filtros</button>'
 $('active').innerHTML=a;$('active').hidden=!a
 $('cards').dataset.mode=s.mode
 $('cards').innerHTML=results.map((v,i)=>'<article class="item"><a class="itemlink" href="#fondo/'+v.id+'" data-open="'+v.id+'">'+frame(v,s.mode,true)+'<div class="caption"><h3>'+text(v.title)+'</h3><p>'+text(cap(v))+'</p></div></a><button class="save" data-like="'+v.id+'">'+icon('heart')+'</button>'+votes.button(v.id)+medal(v,i)+'</article>').join('')
 $('empty').hidden=!!results.length
 if(!results.length){
  const emptyLikes=s.likes&&!liked.size
  $('empty').querySelector('h3').textContent=emptyLikes?'Guarda tus fondos favoritos':'No encontramos fondos'
  $('empty').querySelector('p').textContent=emptyLikes?'Toca el corazón de un fondo para guardarlo en este navegador.':'Prueba con otro nombre o quita algún filtro.'
 }
 buttons();votes.sync();refresh();requestAnimationFrame(catButtons)
}
$('active').onclick=e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.hasAttribute('data-me'))askUser()
 if(b.id==='clear')reset(s.likes)
 if(b.dataset.remove){s[b.dataset.remove]=b.dataset.remove==='sort'?'curated':'';render()}
}
$('cards').onclick=e=>{
 const b=e.target.closest('[data-like],[data-open]');if(!b||e.ctrlKey||e.metaKey||e.shiftKey)return
 e.preventDefault()
 if(b.dataset.like)toggleLike(b.dataset.like);else openItem(b.dataset.open)
}
const detail=$('detail'),zoom=$('zoom'),user=$('user')
function detailContent(){
 if(detail.contains($('notice')))document.body.append($('notice'))
 const v=current, pair=byId.get(v.pair)
 detail.innerHTML='<div class="poprow"><div class="d-text"><h2 id="detail-title">'+text(v.title)+'</h2><p>'+text(cap(v))+'</p></div>'+
 '<div class="d-actions"><button data-like="'+v.id+'">'+icon('heart')+'</button><button aria-label="Copiar enlace" data-share>'+icon('link-2')+'</button><button data-close aria-label="Cerrar fondo" autofocus>'+icon('x')+'</button></div></div>'+
 '<div class="personbar">'+votes.button(v.id)+'<button class="smalluser" data-me>'+(person?'<img crossorigin="anonymous" src="'+text(person.retrato)+'" alt=""><span>@'+text(person.nombre)+'</span>':icon('user-round')+'Probar con mi avatar')+'</button>'+
 (pair?'<button class="duo" data-pair>Ver '+pair.sub.toLowerCase()+'</button>':'')+'</div>'+
 '<div class="mockups">'+['pc','movil'].map(m=>'<button class="preview '+(m==='movil'?'m':'')+'" data-zoom="'+m+'" aria-label="Ampliar perfil de '+modeName[m]+'"><span class="viewtitle">'+icon(m==='pc'?'monitor':'smartphone')+modeName[m]+'</span>'+frame(v,m)+'<span class="expand">'+icon('maximize-2')+'</span></button>').join('')+'</div>'
 detail.insertAdjacentHTML('beforeend','<div class="paging"><button data-step="-1" aria-label="Fondo anterior">'+icon('chevron-left')+'Anterior</button><span>Vista previa</span><button data-step="1" aria-label="Fondo siguiente">Siguiente'+icon('chevron-right')+'</button></div>')
 all('#detail .frame').forEach(n=>paint(n,true));buttons();votes.sync(detail)
 document.title=v.title+' · FondoClub'
}
function openItem(id,viaUrl=false){
 if(!byId.has(id))return
 const start=!detail.open
 if(start)wasOpened=!viaUrl
 current=byId.get(id);detailContent()
 if(start)detail.showModal()
 if(!viaUrl)history[start?'pushState':'replaceState']({view:true},'','#fondo/'+id)
 detail.scrollTop=0
}
function move(step){
 const seq=results.length>1&&results.includes(current)?results:items
 openItem(seq[(seq.indexOf(current)+step+seq.length)%seq.length].id)
}
function route(){
 const key=location.hash.split('/')[1]
 if(byId.has(key))openItem(key,true)
 else if(detail.open){wasOpened=false;if(zoom.open)zoom.close();if(user.open)user.close();detail.close()}
}
window.addEventListener('hashchange',route)
detail.addEventListener('close',()=>{
 if(detail.contains($('notice')))document.body.append($('notice'))
 document.title='FondoClub · Fondos de perfil para Roblox'
 current=null
 if(wasOpened&&history.state?.view)history.back()
 else if(location.hash)history.replaceState(null,'',location.pathname+location.search)
})
function enlarge(m){
 if(!['pc','movil'].includes(m))return
 zoom.innerHTML=frame(current,m)+'<button class="circle" aria-label="Cerrar ampliación" data-close>'+icon('x')+'</button>'+votes.button(current.id)
 votes.sync(zoom)
 paint(zoom.querySelector('.frame'),true);zoom.showModal()
}
zoom.addEventListener('close',()=>{if(zoom.contains($('notice')))document.body.append($('notice'))})
for(const d of all('dialog'))d.addEventListener('click',e=>{
 if(e.target.closest('[data-close]'))d.close()
 else if(e.target===d){
  const r=d.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()
 }
})
detail.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.dataset.like)toggleLike(b.dataset.like)
 else if(b.hasAttribute('data-me'))askUser()
 else if(b.hasAttribute('data-pair'))openItem(current.pair)
 else if(b.dataset.step)move(Number(b.dataset.step))
 else if(b.dataset.zoom)enlarge(b.dataset.zoom)
 else if(b.hasAttribute('data-share')){
  try{await navigator.clipboard.writeText(location.href);toast('Enlace copiado')}catch{prompt('Copia el enlace de este fondo',location.href)}
 }
})
window.addEventListener('keydown',e=>{
 if(user.open||$('settings').open||zoom.open)return
 if(detail.open){
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}
 }else if(e.key==='/'&&document.activeElement!==$('q')){e.preventDefault();$('q').focus()}
})
function msg(v,err=false){$('message').textContent=v;$('message').classList.toggle('error',err)}
function askUser(){
 $('handle').value=person?.nombre||''
 $('forget').hidden=!person
 msg('Usamos tu avatar público. No necesitas contraseña.')
 user.showModal();$('handle').focus();$('handle').select()
}
$('me').onclick=askUser
function changeUser(p){
 person=p
 $('me').innerHTML=p?'<img crossorigin="anonymous" src="'+text(p.retrato)+'" alt=""><span>@'+text(p.nombre)+'</span>':icon('user-round')+'<span>Mi avatar</span>'
 $('me').setAttribute('aria-label',p?'Cambiar avatar de @'+p.nombre:'Probar con mi avatar')
  render()
 if(detail.open)detailContent()
}
$('forget').onclick=()=>{user.close();changeUser(null)}
user.addEventListener('close',()=>lookup?.abort())
$('user-form').onsubmit=async e=>{
 e.preventDefault()
 const name=$('handle').value.trim().replace(/^@/,'')
 if(!/^[a-zA-Z0-9_]{1,20}$/.test(name)){msg('Escribe un usuario de Roblox válido, de hasta 20 caracteres.',true);return}
 const request=new AbortController();lookup=request
 $('submit-user').disabled=true;$('submit-user').textContent='Buscando…';msg('Cargando tu avatar de Roblox…')
 const timer=setTimeout(()=>request.abort(),24000)
 try{
  const result=await Avatares.buscar(name,request.signal)
  if(request.signal.aborted||!user.open)return
  user.close();changeUser(result)
 }catch(e){
  if(user.open)msg(request.signal.aborted?'La consulta tardó demasiado. Inténtalo de nuevo.':e.message,true)
 }finally{
  clearTimeout(timer);lookup=null;$('submit-user').disabled=false;$('submit-user').textContent='Probar fondos'
 }
}
for(const eventName of ['contextmenu','dragstart'])document.addEventListener(eventName,e=>{
 if(e.target.closest('.frame,#cover,#spot,.preview,.itemlink img'))e.preventDefault()
})
render();route();votes.start()
if(window.NUEVOS?.length){
 Avatares.buscar('jaguar009ix').then(p=>{demo=p;if(!person){refresh();if(detail.open&&current.src)detailContent()}}).catch(()=>{})
}
})();
