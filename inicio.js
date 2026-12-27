// Portada. Solo se consulta el bloque reciente cuando se abre Inicio o Favoritos.
const homeId=id=>document.getElementById(id);
let starTimer,starIndex=0,stars=[],starPaused=matchMedia('(prefers-reduced-motion: reduce)').matches;
let homeGames=[],homeTime=0,homeRequest=0,homeBusy=false,homeError=false;
function homeGo(tab){
 const el=[...document.querySelectorAll('.tab')].find(b=>b.getAttribute('onclick')?.includes("'"+tab+"'"));
 if(el)setTab(tab,el);
}
async function homePremium(){
 await loadFeature('graficos');
 brSection='salary';currentChart='salarios';homeGo('stats');
 homeId('view-stats').scrollIntoView({block:'start'});
}
function homeRow(root,visual,name,detail,end,click){
 const b=document.createElement('button');b.className='hr-row';
 b.innerHTML=visual+`<span class="hr-main"><b>${mEsc(name)}</b><small>${detail}</small></span><span class="hr-end">${end}</span>`;
 b.onclick=click;root.append(b);
}
function marketRows(root,list,mode){
 root.replaceChildren();
 for(const m of list){
  const money=mode==='salary',rumor=mode==='rumor',club=m.destino&&m.destino!=='—'?m.destino:m.origen;
  const text=money?brClub(club):mEsc([m.origen,m.destino].filter(t=>t&&t!=='—').join(' → '));
  const end=money?(isPremiumUser()?mEsc(m.salario):'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-label="Premium"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/></svg>'):teamLogoHtml((club||'').split(',')[0].trim(),'sm');
  homeRow(root,brPhoto(m.jugador),m.jugador,text,end,()=>money&&!isPremiumUser()?homePremium():rumor?viewRumor(m.id):showPlayerPage(m.jugador));
 }
 if(!list.length)root.textContent='Sin novedades por ahora.';
}
function renderInicio(){
 const active=activeMovements();
 stars=getStarMovements();
 if(!stars.length)stars=active.slice(0,6);
 stepStar(0);clearInterval(starTimer);
 if(stars.length>1)starTimer=setInterval(()=>{
  if(!starPaused&&!document.hidden&&currentTab==='inicio'&&!history.state?.page&&!document.querySelector('.home-star:hover,.home-star :focus-visible,.modal-bg.active'))stepStar(1)
 },5500);
 marketRows(homeId('inicio-movimientos'),active.slice(0,4));
 marketRows(homeId('inicio-rumores'),rumors.slice(0,4),'rumor');
 const paid=isPremiumUser();
 const pool=paid?active.filter(m=>String(m.salario||'').trim()):active.filter(m=>['Alta','Renovación','Traspaso'].includes(m.tipo)&&!m.isDt);
 marketRows(homeId('inicio-salarios'),[...new Map(pool.slice(0,20).reverse().map(m=>[m.jugador,m])).values()].reverse().slice(0,3),'salary');
 document.querySelector('.home-unlock').textContent=paid?'Ver todos los salarios →':'Descubrir Premium →';
 drawFavorites();drawHomeGames();homeLoad();
}
function pauseStar(){starPaused=!starPaused;starControl()}
function starControl(){
 const b=homeId('star-play');b.textContent=starPaused?'▶':'Ⅱ';b.setAttribute('aria-label',starPaused?'Reanudar carrusel':'Pausar carrusel');
}
function stepStar(delta){
 homeId('star-nav').hidden=stars.length<2;starControl();
 const root=homeId('inicio-estrella'),dots=homeId('star-dots');
 dots.replaceChildren();
 if(!stars.length){root.textContent='Aún no hay fichajes destacados.';return}
 starIndex=(starIndex+delta+stars.length)%stars.length;
 const m=stars[starIndex],info=getPlayerInfo(m.jugador),age=calcAge(info.fechaNacimiento);
 homeId('star-title').textContent=m.estrella||['Alta','Traspaso'].includes(m.tipo)?'Fichajes estrella':'Mercado destacado';
 const clubs=[m.origen,m.destino].filter(t=>t&&t!=='—');
 root.innerHTML=`<button class="star-slide">${brPhoto(m.jugador)}<span class="star-copy"><small>${mEsc(m.tipo)} · ${mEsc(formatDisplayDate(m.fecha))}</small><strong>${mEsc(m.jugador)}</strong><span>${mEsc([info.posicion,age?age+' años':'',m.contrato&&m.contrato!=='—'?'Contrato '+m.contrato:''].filter(Boolean).join(' · '))}</span></span><span class="star-path">${[...new Set(clubs)].map(t=>brClub(t)).join('<em>→</em>')}</span><span class="star-link">Ver ficha →</span></button>`;
 root.firstChild.onclick=()=>showPlayerPage(m.jugador);
 if(stars.length>1)stars.forEach((s,i)=>{
  const b=document.createElement('button');b.setAttribute('aria-label','Ver '+s.jugador);b.setAttribute('aria-current',String(i===starIndex));b.onclick=()=>{starIndex=i;stepStar(0)};dots.append(b)
 });
}
async function homeLoad(force=false){
 if(!db||(!force&&(homeBusy||Date.now()-homeTime<120000)))return;
 const seq=++homeRequest;homeBusy=true;homeError=false;
 try{
  const {collection,query,orderBy,limit,getDocs}=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
  const page=await getDocs(query(collection(db,'partidos_recientes'),orderBy('date','desc'),limit(20)));
  if(seq!==homeRequest)return;
  const today=getTodayYMD();
  homeGames=page.docs.map(d=>({...d.data(),id:d.id})).filter(m=>m.date&&m.date<=today&&Number.isFinite(m.homeScore)&&Number.isFinite(m.awayScore)).sort((a,b)=>(b.date+(b.hora||'')).localeCompare(a.date+(a.hora||'')));
  homeTime=Date.now();
 }catch{if(seq===homeRequest)homeError=true}
 finally{if(seq===homeRequest){homeBusy=false;drawHomeGames();drawFavorites()}}
}
function homeMatch(m){
 const b=document.createElement('button');b.className='home-game';
 const y=statsSeasonEnd(m.season);
 b.innerHTML=`<span class="game-top">${brCompetition(m.competition||'Amistoso',y)}<small>${mEsc(formatDisplayDate(m.date))}</small></span>`+['home','away'].map(k=>`<span class="game-team">${brClub(m[k+'Team'],y)}<b>${m[k+'Score']}</b></span>`).join('');
 b.onclick=()=>whenReady('actas',()=>{_partidosCacheById[m.id]=m;viewMatchStats(m.id)});
 return b;
}
function drawHomeGames(){
 const root=homeId('inicio-partidos-ticker'),form=homeId('home-form'),sel=homeId('home-league'),prev=sel.value;
 sel.replaceChildren(new Option('Todas las ligas',''),...[...new Set(homeGames.map(m=>m.competition).filter(Boolean))].map(c=>new Option(c,c)));
 sel.value=prev;if(sel.selectedIndex<0)sel.selectedIndex=0;
 const games=homeGames.filter(m=>!sel.value||m.competition===sel.value);
 root.replaceChildren(...games.map(homeMatch));root.scrollLeft=0;form.replaceChildren();
 if(!games.length){
  root.textContent=homeError?'No se han podido consultar los resultados.':homeTime?'Aún no hay resultados publicados.':'Consultando resultados…';
  if(homeError){const retry=document.createElement('button');retry.textContent='Reintentar';retry.onclick=()=>homeLoad(true);root.append(retry)}
 }
 const stats=new Map();
 for(const g of games)for(const side of ['home','away'])for(const p of g[side+'Players']||[]){
  if(!p.name||p.dnp||!Number.isFinite(p.pts))continue;
  const team=g[side+'Team'],key=JSON.stringify([p.name,team]);
  if(!stats.has(key))stats.set(key,{name:p.name,team,n:0,total:0});
  const v=stats.get(key);if(v.n<5){v.n++;v.total+=p.pts}
 }
 const top=[...stats.values()].sort((a,b)=>b.total/b.n-a.total/a.n||b.n-a.n).slice(0,3);
 form.innerHTML='<small>PTS por partido · Hasta 5 por jugador entre las últimas 20 actas</small>';
 top.forEach((p,i)=>homeRow(form,'<span class="hr-rank">'+(i+1)+'</span>'+brPhoto(p.name),p.name,brClub(p.team),'<b>'+(p.total/p.n).toFixed(1).replace('.',',')+'</b><small>'+p.n+' PJ</small>',()=>showPlayerPage(p.name)));
 if(!top.length)form.textContent='Aquí verás a los máximos anotadores al publicarse las actas.';
}
function favList(){
 try{return JSON.parse(localStorage.getItem('br-favs')||'[]').filter(v=>['jugador','equipo'].includes(v.type)&&typeof v.name==='string')}catch{return []}
}
function favButton(type,name){
 const on=favList().some(v=>v.type===type&&v.name===name);
 return `<button class="pj-share-btn hr-fav" data-type="${type}" data-name="${mEsc(name)}" aria-pressed="${on}" onclick="toggleFav(this)">${on?'★ Siguiendo':'☆ Seguir'}</button>`;
}
function toggleFav(b){
 const {type,name}=b.dataset,all=favList(),items=all.filter(v=>v.name!==name||v.type!==type);
 if(items.length===all.length)items.push({type,name});
 try{localStorage.setItem('br-favs',JSON.stringify(items))}catch{return showToast('No se pudo guardar en este navegador.')}
 b.outerHTML=favButton(type,name);drawFavorites();
}
function drawFavorites(){
 const list=favList(),home=homeId('home-favs'),root=homeId('fav-content');
 root.replaceChildren();home.replaceChildren();
 if(!list.length){root.textContent='Pulsa ☆ Seguir en la ficha de un jugador o equipo. Tus favoritos se guardan en este navegador.';return}
 const chips=document.createElement('div');chips.className='home-chips';
 for(const {name,type} of list){
  const b=document.createElement('button');b.innerHTML=(type==='jugador'?brPhoto(name):teamLogoHtml(name,'sm'))+mEsc(name);b.onclick=()=>type==='jugador'?showPlayerPage(name):showTeamPage(name);chips.append(b);
 }
 root.append(chips);
 const players=new Set(list.filter(v=>v.type==='jugador').map(v=>v.name)),teams=new Set(list.filter(v=>v.type==='equipo').map(v=>v.name));
 const matches=m=>players.has(m.jugador)||[m.origen,m.destino].some(t=>String(t||'').split(',').some(n=>teams.has(n.trim())));
 const recent=homeGames.filter(g=>[g.homeTeam,g.awayTeam].some(n=>teams.has(n))||[...g.homePlayers||[],...g.awayPlayers||[]].some(p=>players.has(p.name)));
 const moves=activeMovements().filter(matches),news=rumors.filter(matches);
 home.innerHTML='<div class="home-head"><h3>Mis favoritos</h3><button onclick="homeGo(\'favoritos\')">Ver todos →</button></div>';
 const preview=document.createElement('div');preview.className='home-chips';home.append(preview);
 for(const item of [...chips.children].slice(0,6)){const copy=item.cloneNode(true);copy.onclick=item.onclick;preview.append(copy)}
 const grid=document.createElement('div');grid.className='home-bottom';root.append(grid);
 for(const [title,rows,kind] of [['Últimos movimientos',moves,'moves'],['Rumores',news,'rumor'],['Resultados recientes',recent,'games']]){
  const panel=document.createElement('section');panel.className='home-box';panel.innerHTML='<h3>'+title+'</h3>';
  const content=document.createElement('div');panel.append(content);grid.append(panel);
  if(kind==='games'){content.append(...rows.slice(0,5).map(homeMatch));if(!rows.length)content.textContent='Sin coincidencias en las últimas 20 actas.'}
  else marketRows(content,rows.slice(0,8),kind);
 }
}
