const gameMonths=new Map();
async function gamesBetween(from,to,direct=false){
 const end=to<getTodayYMD()?to:getTodayYMD();
 if(from>end)return [];
 const months=[];
 for(let day=from.slice(0,7);day<=end.slice(0,7);){
  months.push(day);
  day=new Date(Date.UTC(+day.slice(0,4),+day.slice(5),1)).toISOString().slice(0,7);
 }
 async function read(month){
  const cached=gameMonths.get(month);
  if(!direct&&cached&&Date.now()-cached.time<120000)return cached.data;
  const data=(async()=>{
   if(!direct){
    try{
     const response=await fetch('/api/mes?m='+month,{signal:AbortSignal.timeout(10000)});
     if(!response.ok)throw Error();
     const {games}=await response.json();
     return games.map(m=>({...m,compact:true}));
    }catch{}
   }
   const {getDocs,collection,query,where}=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
   const page=await getDocs(query(collection(db,'partidos_recientes'),where('date','>=',month+'-01'),where('date','<=',month+'-31')));
   return page.docs.map(d=>({...d.data(),id:d.id})).filter(m=>m.date?.startsWith(month));
  })();
  if(gameMonths.size>=15)gameMonths.delete(gameMonths.keys().next().value);
  gameMonths.set(month,{time:Date.now(),data});
  data.catch(()=>{if(gameMonths.get(month)?.data===data)gameMonths.delete(month)});
  return data;
 }
 const matches=[];
 for(let i=0;i<months.length;i+=3){
  for(const rows of await Promise.all(months.slice(i,i+3).map(read)))matches.push(...rows);
 }
 return matches.filter(m=>m.date>=from&&m.date<=end);
}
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
// Los destinos de rumor se almacenan separados por comas. Cada club se
// resuelve por separado para que no se convierta todo en una sola inicial.
function homeClubNames(value){
 return [...new Set(String(value||'').split(',').map(t=>t.trim()).filter(t=>t&&t!=='—'))];
}
function homeClubGroup(names,side='',hasOrigin=false,year){
 if(!names.length)return '';
 const cls='home-route-group'+(names.length>1?' is-multi':'')+(side?' home-route-'+side:'')+(hasOrigin?' has-origin':'');
 return '<span class="'+cls+'">'+names.map(t=>brClub(t,year)).join('')+'</span>';
}
function homeMarketRoute(origin,destination,year){
 const from=homeClubNames(origin),to=homeClubNames(destination);
 const same=from.length===1&&to.length===1&&from[0]===to[0];
 return '<span class="home-route">'+homeClubGroup(from,'origin',false,year)+(same?'':homeClubGroup(to,'destination',from.length>0,year))+'</span>';
}
function marketRows(root,list,mode){
 root.replaceChildren();
 for(const m of list){
  const money=mode==='salary',rumor=mode==='rumor';
  const from=homeClubNames(m.origen),to=homeClubNames(m.destino),club=(rumor?from[0]:to[0])||from[0]||to[0]||'';
  const typeClass={Alta:'b-alta',Baja:'b-baja',Renovación:'b-renovacion',Traspaso:'b-traspaso',Cesión:'b-cesion','Retorno cesión':'b-cesion'}[m.tipo]||'b-falta';
  const route=money?homeClubGroup(to.length?to:from):homeMarketRoute(m.origen,m.destino);
  const date=m.fecha?'<time datetime="'+mEsc(m.fecha)+'">'+mEsc(formatDisplayDate(m.fecha))+'</time>':'';
  const end=rumor?'<span class="trust">'+mEsc(m.fiabilidad||'Sin valorar')+'</span>'+date:money?mEsc(radarSalaryDisplay(m.salario)):'<span class="badge '+typeClass+'">'+mEsc(m.tipo||'Movimiento')+'</span>'+date;
  homeRow(root,brPhoto(m.jugador,club,getCurrentSeasonEndYear()),m.jugador,route,end,()=>money&&!isPremiumUser()?homePremium():rumor?viewRumor(m.id):showPlayerPage(m.jugador));
 }
 if(!list.length)root.textContent='Sin novedades por ahora.';
}
function renderInicio(){
 const active=activeMovements();
 stars=getStarMovements(active);
 if(!stars.length)stars=active.slice(0,6);
 stepStar(0);clearInterval(starTimer);
 if(stars.length>1)starTimer=setInterval(()=>{
  if(!starPaused&&!document.hidden&&currentTab==='inicio'&&!history.state?.page&&!document.querySelector('.home-star:hover,.home-star :focus-visible,.modal-bg.active'))stepStar(1)
 },5500);
 marketRows(homeId('inicio-movimientos'),active.slice(0,4));
 marketRows(homeId('inicio-rumores'),rumors.slice(0,4),'rumor');
 const paid=isPremiumUser();
 const pool=paid?active.filter(m=>String(m.salario||'').trim()):[];
 const salaryRoot=homeId('inicio-salarios');
 if(paid)marketRows(salaryRoot,[...new Map(pool.slice(0,20).reverse().map(m=>[m.jugador,m])).values()].reverse().slice(0,3),'salary');
 else salaryRoot.innerHTML='<div class="home-premium-summary"><span class="home-premium-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/></svg></span><strong>El valor detrás de cada fichaje</strong><p>Consulta salarios publicados, históricos por temporada y rankings de inversión donde haya datos.</p></div>';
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
 homeId('star-title').textContent='Mercado destacado';
 const from=homeClubNames(m.origen),to=homeClubNames(m.destino);
 const photoTeam=to[0]||from[0]||'';
 const same=from.length===1&&to.length===1&&from[0]===to[0];
 const clubs=homeClubGroup(from,'origin')+(same?'':(from.length&&to.length?'<em aria-hidden="true">→</em>':'')+homeClubGroup(to,'destination',from.length>0));
 const photo=radarPortrait(m.jugador,photoTeam,getCurrentSeasonEndYear());
 const archive=photo.url&&!photo.verified?'<span class="star-archive">'+mEsc(photo.label)+'</span>':'';
 root.innerHTML=`<button class="star-slide">${brPhoto(m.jugador,photoTeam,getCurrentSeasonEndYear())}<span class="star-copy"><small>${mEsc(m.tipo)} · ${mEsc(formatDisplayDate(m.fecha))}</small><strong>${mEsc(m.jugador)} ${playerFlags(m.jugador)}</strong><span>${mEsc([info.posicion,age?age+' años':'',m.contrato&&m.contrato!=='—'?'Contrato '+m.contrato:''].filter(Boolean).join(' · '))}</span>${archive}</span><span class="star-path">${clubs}</span><span class="star-link">Ver ficha →</span></button>`;
 root.firstChild.onclick=()=>showPlayerPage(m.jugador);
 if(stars.length>1)stars.forEach((s,i)=>{
  const b=document.createElement('button');b.setAttribute('aria-label','Ver '+s.jugador);b.setAttribute('aria-current',String(i===starIndex));b.onclick=()=>{starIndex=i;stepStar(0)};dots.append(b)
 });
}
function monthStart(){
 const date=new Date(getTodayYMD()+'T12:00:00Z');
 date.setUTCDate(date.getUTCDate()-29);
 return date.toISOString().slice(0,10);
}
let recentQuery;
function monthGames(force=false){
 const today=getTodayYMD(),from=monthStart();
 if(!force&&recentQuery?.day===today&&Date.now()-recentQuery.time<120000)return recentQuery.data;
 const data=(async()=>{
  return (await gamesBetween(from,today,force)).filter(m=>m.date>=from&&m.date<=today&&Number.isFinite(m.homeScore)&&Number.isFinite(m.awayScore)&&m.homeScore!==m.awayScore).sort((a,b)=>(b.date+(b.hora||'')).localeCompare(a.date+(a.hora||'')));
 })();
 recentQuery={day:today,time:Date.now(),data};
 data.catch(()=>{if(recentQuery?.data===data)recentQuery=null});
 return data;
}
let tickerObserver,tickerResizeObserver,tickerFrame,tickerPaused=matchMedia('(prefers-reduced-motion: reduce)').matches;
function pauseScores(){
 tickerPaused=!tickerPaused;
 homeId('ticker-toggle').textContent=tickerPaused?'Reanudar':'Pausar';
}
function runScores(root,games){
 let next=root.children.length;
 cancelAnimationFrame(tickerFrame);
 tickerObserver?.disconnect();
 tickerResizeObserver?.disconnect();
 const fade=()=>root.classList.toggle('radar-ticker-overflow',games.length>1&&root.scrollWidth>root.clientWidth+2);
 fade();
 if(typeof ResizeObserver!=='undefined'){tickerResizeObserver=new ResizeObserver(fade);tickerResizeObserver.observe(root);}
 const control=homeId('ticker-toggle');
 control.textContent=tickerPaused?'Reanudar':'Pausar';
 control.hidden=root.children.length<2;
 let last=0,dx=0;
 function step(now){
  if(currentTab!=='inicio')return;
  tickerFrame=requestAnimationFrame(step);
  const elapsed=Math.min(60,now-last);last=now;
  if(tickerPaused||document.hidden||root.children.length<2)return;
  if(root.matches(':hover,:focus-within')||root.scrollWidth<=root.clientWidth)return;
  dx+=elapsed*.034;
  if(dx>=1){root.scrollLeft+=Math.floor(dx);dx%=1}
  const width=root.children[1].offsetLeft-root.firstElementChild.offsetLeft;
  if(width>0&&root.scrollLeft>=width){
   const left=root.scrollLeft-width;if(games.length>30){
    root.firstElementChild.remove();root.append(homeMatch(games[next++%games.length]));
   }else root.append(root.firstElementChild);
   root.scrollLeft=left;
  }
 }
 if(control.hidden)return;
 tickerObserver=new IntersectionObserver(([entry],observer)=>{
  if(observer!==tickerObserver)return;
  cancelAnimationFrame(tickerFrame);
  if(entry.isIntersecting&&currentTab==='inicio'){
   last=performance.now();
   tickerFrame=requestAnimationFrame(step);
  }
 });
 tickerObserver.observe(root);
}
async function homeLoad(force=false){
 if(!db||(!force&&(homeBusy||Date.now()-homeTime<120000)))return;
 const seq=++homeRequest;homeBusy=true;homeError=false;
 try{
  const games=await monthGames(force);
  if(seq!==homeRequest)return;
  homeGames=games;
  homeTime=Date.now();
 }catch{if(seq===homeRequest)homeError=true}
 finally{if(seq===homeRequest){homeBusy=false;drawHomeGames();drawFavorites()}}
}
function homeMatch(m){
 const b=document.createElement('button');b.className='home-game';
 const y=statsSeasonEnd(m.season);
 b.innerHTML=`<span class="game-top">${brCompetition(m.competition||'Amistoso',y)}<small>${mEsc(formatDisplayDate(m.date))}</small></span>`+['home','away'].map(k=>`<span class="game-team">${brClub(m[k+'Team'],y)}<b>${m[k+'Score']}</b></span>`).join('');
 b.onclick=()=>whenReady('actas',async()=>{
  if(b.disabled)return;
  b.disabled=true;
  try{
   if(m.compact){
    const {getDoc,doc}=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    const snap=await getDoc(doc(db,'partidos_recientes',m.id));
    if(!snap.exists())throw Error();
    _partidosCacheById[m.id]={...snap.data(),id:m.id};
   }else _partidosCacheById[m.id]=m;
   if(b.isConnected)viewMatchStats(m.id);
  }catch{showToast('No se pudo abrir el acta. Inténtalo otra vez.')}
  finally{b.disabled=false}
 });
 return b;
}
function drawHomeGames(){
 const root=homeId('inicio-partidos-ticker'),form=homeId('home-form'),sel=homeId('home-league'),prev=sel.value;
 sel.replaceChildren(new Option('Todas las ligas',''),...[...new Set(homeGames.map(m=>m.competition).filter(Boolean))].map(c=>new Option(c,c)));
 sel.value=prev;if(sel.selectedIndex<0)sel.selectedIndex=0;
 const games=homeGames.filter(m=>!sel.value||m.competition===sel.value);
 root.replaceChildren(...games.slice(0,30).map(homeMatch));root.scrollLeft=0;form.replaceChildren();
 if(!games.length){
  root.textContent=homeError?'No se han podido consultar los resultados.':homeTime?'Aún no hay resultados publicados.':'Consultando resultados…';
  if(!homeError&&!homeTime)root.innerHTML='<div class="score-wait" role="status" aria-label="Consultando resultados">'+ '<i></i>'.repeat(6)+'</div>';
  if(homeError){const retry=document.createElement('button');retry.textContent='Reintentar';retry.onclick=()=>homeLoad(true);root.append(retry)}
 }
 runScores(root,games);
 const stats=new Map();
 for(const g of games)if(g.matchType==='oficial')for(const side of ['home','away'])for(const p of g[side+'Players']||[]){
  if(!p.name||p.dnp||!Number.isFinite(p.pts))continue;
  const team=g[side+'Team'],key=p.name;
  if(!stats.has(key))stats.set(key,{name:p.name,team,n:0,total:0});
  const v=stats.get(key);v.n++;v.total+=p.pts;
 }
 const top=[...stats.values()].filter(v=>v.n>=3).sort((a,b)=>b.total/b.n-a.total/a.n||b.n-a.n).slice(0,3);
 form.innerHTML='<small>PTS por partido · 30 días · Mín. 3 partidos oficiales</small>';
 top.forEach((p,i)=>homeRow(form,'<span class="hr-rank">'+(i+1)+'</span>'+brPhoto(p.name,p.team,getCurrentSeasonEndYear()),p.name,brClub(p.team),'<b>'+(p.total/p.n).toFixed(1).replace('.',',')+'</b><small>'+p.n+' PJ</small>',()=>showPlayerPage(p.name)));
 if(!top.length)form.append(homeBusy?' Calculando…':' Sin jugadores que cumplan el mínimo.');
}
function favList(){
 try{return JSON.parse(localStorage.getItem('br-favs')||'[]').filter(v=>['jugador','equipo'].includes(v.type)&&typeof v.name==='string')}catch{return []}
}
function favButton(type,name){
 const on=favList().some(v=>v.type===type&&v.name===name);
 return `<button class="pj-share-btn hr-fav" data-type="${type}" data-name="${mEsc(name)}" aria-pressed="${on}" onclick="toggleFav(this)">${radarIcon(on?'starOn':'star')} ${on?'Siguiendo':'Seguir'}</button>`;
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
 if(!list.length){root.textContent='Pulsa Seguir en la ficha de un jugador o equipo. Tus favoritos se guardan en este navegador.';return}
 const chips=document.createElement('div');chips.className='home-chips';
 for(const {name,type} of list){
  const b=document.createElement('button');b.innerHTML=(type==='jugador'?brPhoto(name):teamLogoHtml(name,'sm'))+mEsc(name);b.onclick=()=>type==='jugador'?showPlayerPage(name):showTeamPage(name);chips.append(b);
 }
 root.append(chips);
 home.innerHTML='<div class="home-head"><h3>Mis favoritos</h3><button onclick="homeGo(\'favoritos\')">Ver todos →</button></div>';
 const preview=document.createElement('div');preview.className='home-chips';home.append(preview);
 for(const item of [...chips.children].slice(0,6)){const copy=item.cloneNode(true);copy.onclick=item.onclick;preview.append(copy)}
 if(currentTab!=='favoritos')return;
 const players=new Set(list.filter(v=>v.type==='jugador').map(v=>v.name)),teams=new Set(list.filter(v=>v.type==='equipo').map(v=>v.name));
 const matches=m=>players.has(m.jugador)||[m.origen,m.destino].some(t=>String(t||'').split(',').some(n=>teams.has(n.trim())));
 const recent=homeGames.filter(g=>[g.homeTeam,g.awayTeam].some(n=>teams.has(n))||[...g.homePlayers||[],...g.awayPlayers||[]].some(p=>players.has(p.name)));
 const moves=activeMovements().filter(matches),news=rumors.filter(matches);
 const grid=document.createElement('div');grid.className='home-bottom';root.append(grid);
 for(const [title,rows,kind] of [['Últimos movimientos',moves,'moves'],['Rumores',news,'rumor'],['Resultados recientes',recent,'games']]){
  const panel=document.createElement('section');panel.className='home-box';panel.innerHTML='<h3>'+title+'</h3>';
  const content=document.createElement('div');panel.append(content);grid.append(panel);
  if(kind==='games'){content.append(...rows.slice(0,5).map(homeMatch));if(!rows.length)content.textContent='Sin coincidencias en los últimos 30 días.'}
  else marketRows(content,rows.slice(0,8),kind);
 }
}
