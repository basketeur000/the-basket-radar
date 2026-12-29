// Módulo bajo demanda. Solo las preferencias se conservan en este navegador.
const root=document.getElementById('brp'), el=id=>root.querySelector('#rp-'+id);
const esc=x=>mEsc(String(x??'')), K=x=>radarNorm(x).replace(/ı/g,'i').replace(/đ/g,'dj').replace(/ł/g,'l').replace(/ø/g,'o').replace(/ß/g,'ss');
const key=x=>K(x).replace(/ /g,'');
const coach=p=>!!(p.isCoach||p.isDt||/^DT\b/.test(p.c||''));
const safeURL=x=>radarUrl(x||'');
const anchor=(url,label)=>safeURL(url)?`<a href="${esc(safeURL(url))}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`:esc(label);
const button=(act,txt,i='',cls='')=>`<button type="button" class="${cls}" data-action="${act}" data-i="${esc(i)}">${esc(txt)}</button>`;
const option=(v,label,sel)=>`<option value="${esc(v)}"${sel===v?' selected':''}>${esc(label)}</option>`;
const clubLabels={
 'BBL':{'BMA365 Bamberg Baskets':'Bamberg Basket','Basketball Löwen Braunschweig':'Braunschweig','EWE Baskets Oldenburg':'Oldenburg','FC Bayern Basketball':'FC Bayern Munich','Fitness First Würzburg Baskets':'Würzburg Baskets','SKYLINERS':'Skyliners Frankfurt','Telekom Baskets Bonn':'Baskets Bonn','VET-CONCEPT Gladiators Trier':'Gladiators Trier','Veolia Towers Hamburg':'Hamburg Towers'},
 'LKL':{'Juventus':'Utenos Juventus','Nevėžis-Paskolų klubas':'BC Nevėžis','Rytas':'Lietuvos Rytas','gargzdai':'Gargždai Basketball','Žalgiris':'Žalgiris Kaunas'},
 'ABA League':{'BC Vienna':'Vienna BC','Borac Mozzart':'Borac Čačak','Bosna BH Telecom':'Bosna Sarajevo','Budućnost VOLI':'Budućnost Pogdorica','Cibona':'Cibona Zagreb','Crvena zvezda Meridianbet':'Crvena Zvezda','FMP MrBit':'FMP Belgrado','Igokea m:tel':'Igokea','Mega Superbet':'Mega','Partizan Mozzart Bet':'Partizan','Perspektiva Ilirija':'Ilirija','Spartak Office Shoes':'Spartak Subotica'},
 'PLK':{'AMW Arka Gdynia':'Arka Gdynia','Arriva Lotto Twarde Pierniki Toruń':'Twarde Pierniki Toruń','Enea Łaciate Astoria Bydgoszcz':'Astoria Bydgoszcz','Energa Czarni Słupsk':'Czarni Słupsk','Euvic GTK Gliwice':'GTK Gliwice','Górnik Zamek Książ Wałbrzych':'Górnik Wałbrzych','King Szczecin':'Wilki Morskie Szczecin','Legia Warszawa':'Legia Varsovia','ORLEN Zastal Zielona Góra':'Zastal Zielona Góra','PGE Start Lublin':'Start Lublin','Tasomix Rosiek Stal Ostrów Wielkopolski':'Stal Ostrów Wielkopolski','WKS Śląsk Wrocław':'Śląsk Wrocław'}
};
const sorted=arr=>[...arr].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'}));
const isName=n=>!!(n&&n.length<=120&&radarSafeName(n)&&/\p{L}/u.test(n)&&!/[,;|\t]/.test(n)&&!['constructor','prototype','__proto__'].includes(n.toLowerCase()));
const ymd=s=>radarDate(s)?s:'';
const day=s=>ymd(s)?s.split('-').reverse().join('/'):'Fecha por confirmar';
const added={LBA:'LBA · Serie A','Serie A2':'LNP · Serie A2',BBL:'easyCredit BBL',ProA:'BARMER ProA','ABA League':'ABA League','ABA 2':'ABA League 2',PLK:'PLK · Polonia','1 Liga Polska':'1 Liga · Polonia',OBLK:'OBLK · Polonia femenina',LKL:'LKL · Lituania',NKL:'NKL · Lituania','Élite 2':'LNB · Élite 2','VTB League':'VTB United League'};
const live=['EuroLeague','EuroCup','ACB','GBL','LNB Pro A','Winner League',...Object.keys(added)];
const newClubs=new Set(),officialLeagues=new Map(),alternate=new Map();
const available=t=>officialLeagues.get(t)||[];
const aliasesByLeague={'ABA 2':'ABA League 2','Élite 2':'LNB Pro B'};
const inDirectory=l=>getAllCompetitions().some(c=>c.key===l);
const sources={...added,GBL:'GBL · ESAKE','LNB Pro A':'LNB · Betclic Élite','Winner League':'Winner League',ACB:'Mercado ACB',EuroLeague:'EuroLeague',EuroCup:'EuroCup','Primera FEB':'Mercado FEB'};
const season='2026-27';
let owner='',clubs=[],leagues=new Map(),alias=new Map(),follow=new Set(),club='',mode='missing',role='',filter='',term='',focusName='',ignored=new Set(),bindings={},data={},indices={},edits=new Map(),checks=new Set(),expanded='',busy=false,refreshing=false,context=null,saveError=false,loadId=0;
const portraits=new Map();
let state,extra=new Map(),sheet=new Map(),catalog=new Map(),lookup=new Map(),official=new Map(),liveClubs=new Map(),incoming=new Map(),entries=new Map(),everywhere=new Map(),known=new Map(),localEvents=[],review=[],step=50;
function signed(){return !!owner&&owner===radarOwner()&&isAdmin()}
function ready(){
 return signed() && isFirebaseInitialized && db && allShardsSeen() && !startupCareers.size && ['present','empty'].includes(_vaultState) && !_pendingSaves;
}
function say(s){if(el('notice'))el('notice').textContent=s}
function store(){
 if(!signed())return;
 try{localStorage.setItem('br_clubs14_'+owner,JSON.stringify({follow:[...follow],club,ignored:[...ignored],bindings}))}
 catch{say('Sin espacio para recordar la selección. Se mantiene en esta pestaña.')}
}
function clear(){
 owner='';portraits.clear();newClubs.clear();officialLeagues.clear();alternate.clear();loadId++;root.hidden=true;root.replaceChildren();context=null;state=null;edits.clear();checks.clear();sheet.clear();extra.clear();follow.clear();ignored.clear();bindings={};club='';known.clear();everywhere.clear();entries.clear();incoming.clear();localEvents=[];review=[];catalog.clear();official.clear();liveClubs.clear();lookup.clear();data={};indices={};busy=refreshing=saveError=false;
}
new MutationObserver(()=>{if(owner&&!signed())clear()}).observe(document.body,{attributes:true,attributeFilter:['class']});
function makeList(){
 clubs=sorted(new Set(getAllTeams().filter(t=>t&&!isNonTeam(t)&&!isNonTeam(t.trim())&&Object.hasOwn(Object.prototype,t)===false)));
 const bySeason=teamHistoryLookup(2027);
 leagues=new Map();alias=new Map();
 for(const t of clubs){
   const h=bySeason(t);
   leagues.set(t,h?.length?h:TEAM_COMPETITIONS[t]||[]);
   for(const a of TEAM_ALIASES[t]||[])if(a?.nombre)alias.set(key(a.nombre),t);
 }
 for(const t of clubs)alias.set(key(t),t);
 newClubs.clear();alternate.clear();officialLeagues.clear();
 // Las listas de las ligas amplían la búsqueda sin cambiar los datos del directorio.
 for(const [l,src] of Object.entries(data)){
   const names=new Set((src.people||[]).map(p=>p.team));
   for(const name of names){
     const label=src.labels?.[name];
     let t=alias.get(key(name))||(label&&alias.get(key(label)));
     if(!t){
       if(!isName(name)||isNonTeam(name)||Object.hasOwn(Object.prototype,name))continue;
       t=name;clubs.push(t);newClubs.add(t);leagues.set(t,[]);
     }
     alias.set(key(name),t);
     if(label)group(alternate,t,label);
     if(!available(t).includes(l))group(officialLeagues,t,l);
   }
 }
 clubs=sorted(clubs);
 for(const t of newClubs)leagues.set(t,available(t));
 if(el('league')){
   const old=el('league').value;el('league').innerHTML=leagueOptions();el('league').value=old;
 }
}
const canonical=t=>alias.get(key(t))||String(t||'').trim();
const same=(a,b)=>key(canonical(a))===key(canonical(b));
const group=(map,k,item)=>{if(!map.has(k))map.set(k,[]);map.get(k).push(item)};
function buildSources(){
 official.clear();liveClubs.clear();lookup.clear();catalog.clear();incoming.clear();portraits.clear();
 for(const [l,src] of Object.entries(data)){
   for(const p of src.people||[]){
     const t=canonical(p.team);
     group(official,t,{...p,source:sources[l],url:src.urls?.[p.team]||src.url,verified:true});
     if(live.includes(l)&&!liveClubs.get(t)?.includes(l))group(liveClubs,t,l);
   }
   for(const p of src.events||[])group(incoming,canonical(p.team),{...p,source:sources[l]});
 }
 // El índice de retratos incluye algunas inscripciones históricas. Es solo una pista.
 for(const [l,rows] of Object.entries(indices)){
   for(const [name,team,photo,alt] of rows){
     if(!team||!name)continue;
     const pk=key(name);
     if(!portraits.has(pk))portraits.set(pk,photo);
     if(['EuroLeague','EuroCup','ACB'].includes(l))continue;
     const id=l+' · '+team;
     group(catalog,id,{name:(alt?.[0]&&/[Α-ωא-ת]/u.test(name))?alt[0]:name,photo,source:id,dt:false});
     const t=canonical(clubLabels[l]?.[team]||team);
     if(leagues.has(t)&&!official.has(t)&&(!leagues.get(t).length||leagues.get(t).map(phLeagueKey).includes(l)))lookup.set(t,id);
   }
 }
}
function refreshLocal(){
 everywhere.clear();known.clear();entries.clear();
 const remember=n=>{if(n&&!known.has(key(n)))known.set(key(n),n)};
 for(const [t,list] of Object.entries(ROSTERS))for(const p of list||[])if(p?.n){remember(p.n);group(everywhere,key(p.n),{team:t,p})}
 for(const [n,list] of Object.entries(getCareerData())){
   for(const s of list||[]){
     if(!s?.team)continue;
     const name=s.playerName||known.get(key(n))||n;
     remember(name);
     if(!s.to&&(!s.from||+s.from<=2026))group(entries,canonical(s.team),{name,dt:s.rol==='Entrenador'||coach({c:s.contrato}),source:'Etapa abierta'});
   }
 }
 localEvents=movements.filter(m=>!m.cancelado).map(m=>{
   remember(m.jugador);
   return {id:m.id,name:m.jugador,kind:m.tipo,date:ymd(m.fecha),dt:!!m.isDt,origin:m.origen||'',dest:m.destinoReal||m.destino||'',url:m.radarUrl||'',contract:m.contrato||'',source:m.radarFuente||'Basket Radar',saved:true};
 });
 try{review=radarRead().filter(r=>r.status==='pendiente'&&r.estado==='confirmado')}catch{review=[]}
}
function teamEvents(t){
 return localEvents.filter(m=>[m.origin,m.dest].some(a=>a.split(',').some(v=>same(t,v))));
}
function eqName(a,b){return key(a)===key(b)}
function matchName(a,b){
 if(eqName(a,b))return true;
 if(!a||!b)return false;
 return phNamesMatch(a,b);
}
// Una inicial o un apodo solo generan un aviso. Para acortar segundos nombres
// debe haber una única coincidencia del mismo club y cargo con nombre y apellido completos.
function officialName(t,p){
 const norm=K(p.name).split(' ');
 if(norm.length<2||norm[0].length<2||norm.at(-1).length<3)return p.name;
 const compatible=n=>{
   const a=K(n).split(' ');
   return a[0]===norm[0]&&a.at(-1)===norm.at(-1);
 };
 const stored=(ROSTERS[t]||[]).filter(r=>coach(r)===!!p.dt&&compatible(r.n));
 const names=new Map();
 for(const r of [...(official.get(t)||[]).filter(v=>v.dt===!!p.dt&&compatible(v.name)),...stored.map(r=>({name:r.n})),p]){
   names.set(K(r.name),r.name);
 }
 if(stored.length>1||names.size!==2)return p.name;
 const short=[...names].find(([k])=>k.split(' ').length===2);
 if(!short)return p.name;
 return stored[0]?.n||short[1];
}
function details(t){
 const list=ROSTERS[t]||[],current=list.map(p=>({name:p.n,dt:coach(p),contract:p.c||'',source:'Plantilla'}));
 const dtCount=current.filter(p=>p.dt).length;
 const events=teamEvents(t);
 const drafts=(incoming.get(t)||[]).map(p=>({...p,name:officialName(t,p),origin:p.kind==='Baja'?t:canonical(p.other),dest:p.kind==='Baja'?'':t}));
 const sourced=[...drafts,...(extra.get(t)||[]).filter(p=>p.kind)];
 const radar=review.filter(r=>same(t,r.origen)||same(t,r.destino)).map(r=>({name:r.jugador,dt:!!r.isDt,origin:r.origen,dest:r.destino,date:r.fecha,kind:r.tipo,source:'Radar diario',url:r.url,radar:r.key}));
 const pending=[];
 for(const m of [...sourced,...radar]){
   const match=events.find(a=>eqName(a.name,m.name)&&(a.kind===m.kind||(['Alta','Traspaso'].includes(m.kind)&&['Alta','Traspaso'].includes(a.kind)))&&(m.kind==='Baja'?same(t,a.origin):same(t,a.dest))&&((m.date&&m.date===a.date)||(!m.date&&a.date>='2026-05-01')));
   if(match)continue;
   m.ignoreKey=t+'|mov|'+[m.name,m.kind,m.date,m.other].join('|');
   if(ignored.has(m.ignoreKey))continue;
   if(events.some(a=>matchName(a.name,m.name)&&a.kind===m.kind))m.warn='Posible repetición';
   pending.push(m);
 }
 const past=Object.entries(data).flatMap(([l,s])=>(s.past||[]).filter(p=>same(t,p.team)).map(p=>({...p,source:l+' · inscripción inactiva',url:s.url,inactive:true})));
 const prior=[...past,...sourced.filter(p=>p.kind==='Baja')];
 const fromMarket=[];
 const seen=new Set();
 for(const m of [...events].sort((a,b)=>b.date.localeCompare(a.date))){
   if(!m.date||m.date<'2026-05-01'||seen.has(key(m.name)))continue;
   seen.add(key(m.name));
   if(same(t,m.dest)&&m.kind!=='Baja')fromMarket.push({name:m.name,dt:m.dt,source:'Mercado guardado'});
 }
 const id=bindings[t]??lookup.get(t)??'';
 const choices=[...(official.get(t)||[]).map(p=>({...p,name:officialName(t,p)})),...(extra.get(t)||[]).filter(p=>!p.kind),...fromMarket,...(sheet.get(t)||[]),...(entries.get(t)||[]),...(catalog.get(id)||[])];
 const map=new Map();
 for(const p of choices){
   if(!isName(p.name)||current.some(c=>eqName(c.name,p.name)))continue;
   const code=t+'|'+key(p.name);
   if(map.has(code)){
     const a=map.get(code);
     if(!a.sources.includes(p.source))a.sources.push(p.source);
     if(!a.photo)a.photo=p.photo;
     if(a.dt!==p.dt)a.ambiguous=true;
     continue;
   }
   map.set(code,{...p,code,sources:[p.source]});
 }
 const candidates=[...map.values()];
 const competingHeads=choices.filter(p=>p.verified&&p.dt).some((p,i,list)=>list.some(q=>!matchName(q.name,p.name)));
 for(const p of candidates){
   const edit=edits.get(p.code);
   p.input=edit?.name??known.get(key(p.name))??p.name;
   p.isDT=edit?.dt??p.dt;p.end=edit?.end??'';
   const others=everywhere.get(key(p.input))||[];
   const looksLike=n=>matchName(n,p.input)||K(n).split(' ').slice(1).some(x=>x.length>4&&K(p.input).split(' ').slice(1).includes(x));
   const near=current.find(c=>looksLike(c.name))||candidates.find(c=>c!==p&&looksLike(c.name));
   p.conflict=others.length?'Figura en '+others.map(o=>o.team).join(', '):p.isDT&&dtCount?'Ya hay entrenador principal':p.ambiguous?'Revisa el cargo':'';
   p.warn=p.isDT&&competingHeads?'Las ligas indican entrenadores distintos':near?'Similar a '+near.name:prior.some(a=>eqName(a.name,p.input))?'Baja o inscripción inactiva':events.some(m=>eqName(m.name,p.input)&&m.kind==='Baja')?'Consta una baja':'';
   p.hidden=ignored.has(p.code);
 }
 const missing=candidates.filter(p=>!p.hidden);
 return {t,current,dtCount,events,pending,prior,missing,candidates,id};
}
function leagueOptions(){
 const items=sorted(Object.keys(data)).map(l=>{
   const n=new Set(data[l].people.map(p=>canonical(p.team))).size;
   return option('@'+l,(added[l]||l)+' · '+n);
 }).join('');
 const local=sorted(new Set([...leagues].filter(([t])=>!newClubs.has(t)).flatMap(([,ls])=>ls)));
 return '<option value="">Todas las competiciones</option>'+(items?'<optgroup label="Plantillas oficiales · '+season+'">'+items+'</optgroup>':'')+'<optgroup label="En tu directorio">'+local.map(x=>option(x,x)).join('')+'</optgroup>';
}
function frame(){
 root.innerHTML=`
 <div class="bar"><div><div class="eyebrow">Admin · Temporada ${season}</div><h3>Completar plantillas</h3><small id="rp-stats"></small></div>
 <div class="line">${button('bulk','Exportar selección')}${button('sync','Actualizar selección')}${button('close','Cerrar')}</div></div>
 <div class="notice" role="status" id="rp-notice"></div>
 <div class="layout"><aside>
 <div class="eyebrow">Mis equipos</div>
 <input id="rp-search" type="search" placeholder="Buscar equipo…" aria-label="Buscar equipo">
 <select id="rp-league" aria-label="Competición">${leagueOptions()}</select>
 <select id="rp-filter" aria-label="Estado"><option value="">Todos los equipos</option><option value="follow">Mi selección</option><option value="empty">Sin jugadores</option><option value="few">Menos de 10 jugadores</option><option value="dt">Sin entrenador</option><option value="official">Con lista oficial</option><option value="new">Fuera de mi directorio</option></select>
 <div class="line actions">${button('all','Marcar resultados','','link')}${button('none','Quitar todos','','link')}</div>
 <small id="rp-count"></small><div class="list" id="rp-list"></div>
 <small style="margin-top:10px">La selección se recuerda para tu cuenta en este navegador. Los equipos disueltos aparecen al buscarlos.</small>
 </aside><div class="work" id="rp-work"></div></div>`;
 el('search').oninput=el('league').onchange=el('filter').onchange=()=>{step=50;sidebar()};
}
function subset(){
 const q=K(el('search').value),l=el('league').value,f=el('filter').value;
 return clubs.filter(t=>{
   if(q&&!K(t).includes(q)&&!(alternate.get(t)||[]).some(a=>K(a).includes(q))&&!(TEAM_ALIASES[t]||[]).some(a=>K(a.nombre).includes(q)))return false;
   if(!q&&!l.startsWith('@')&&isTeamDisolved(t)&&!follow.has(t))return false;
   if(l&&(l.startsWith('@')?!available(t).includes(l.slice(1)):newClubs.has(t)||!leagues.get(t).includes(l)))return false;
   const rows=ROSTERS[t]||[],n=rows.filter(p=>!coach(p)).length;
   return !f||f==='new'&&newClubs.has(t)||f==='follow'&&follow.has(t)||f==='dt'&&!rows.some(coach)||f==='empty'&&!n||f==='few'&&n<10||f==='official'&&official.has(t);
 });
}
function sidebar(){
 const teams=subset(),scroll=el('list').scrollTop;
 const sel=[...follow],empty=sel.filter(t=>!(ROSTERS[t]||[]).some(p=>!coach(p))).length;
 el('stats').textContent=sel.length?sel.length+(sel.length===1?' seleccionado · ':' seleccionados · ')+empty+' sin jugadores · '+sel.filter(t=>!(ROSTERS[t]||[]).some(coach)).length+' sin entrenador':official.size+' equipos con lista oficial · '+Object.keys(data).length+' competiciones · '+newClubs.size+' por incorporar';
 el('count').textContent=teams.length+(teams.length===1?' resultado':' resultados');
 el('list').innerHTML=teams.slice(0,step).map(t=>{
   const ps=ROSTERS[t]||[],n=ps.filter(p=>!coach(p)).length;
   return `<div class="club ${t===club?'on':''}"><input type="checkbox" data-team="${esc(t)}" aria-label="Seguir a ${esc(t)}" ${follow.has(t)?'checked':''}>${teamLogoHtml(t,'sm')}<button type="button" data-action="pick" data-i="${esc(t)}">${esc(t)}<small>${n} jug. · ${ps.some(coach)?'Con DT':'Sin DT'}${newClubs.has(t)?' · Nuevo':official.has(t)?' · Oficial':''}</small></button></div>`;
 }).join('')+(step<teams.length?button('more','Ver más equipos','','link'):'')+(!teams.length?'<div class="empty">Sin coincidencias</div>':'');
 el('list').scrollTop=scroll;
}
function face(p){
 const pic=PLAYER_INFO[p.name.toLowerCase()]?.foto||p.photo||portraits.get(key(p.name));
 const src=safeURL(pic)||(/^data:image\/(png|webp|jpeg);base64,/.test(pic||'')?pic:'');
 return `<span class="face">${esc(p.name.split(' ').map(s=>s[0]).slice(0,2).join('').toUpperCase())}${src?`<img alt="" src="${esc(src)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`:''}</span>`;
}
const pill=(v,w=false)=>v?`<span class="pill ${w?'warning':''}">${esc(v)}</span>`:'';
function person(p,caption,tags=''){
 return `<div class="who">${face(p)}<div><b>${esc(p.name)}</b> ${p.dt?pill('DT'):''}<small>${caption}</small>${tags?`<div class="tags">${tags}</div>`:''}</div></div>`;
}
function refreshChecks(){
 const valid=new Set(state.missing.filter(p=>!p.conflict).map(p=>p.code));
 for(const code of checks)if(!valid.has(code))checks.delete(code);
}
function main(){
 const w=el('work');
 const previous=w.dataset.club===club?el('paste')?.value:'';
 w.dataset.club=club;
 if(!club||!follow.has(club)){
   state=null;w.innerHTML='<div class="empty"><h3>Elige tu primer equipo</h3><p>Busca un club o filtra por competición. Pulsa su nombre para ver la plantilla y las posibles incorporaciones.</p></div>';return;
 }
 state=details(club);refreshChecks();
 const {current,dtCount,missing,events,pending,id}=state;
 const n=current.length-dtCount;
 const labels=[['missing','Por revisar',missing.length],['current','Plantilla',current.length],['market','Mercado',events.length+pending.length],['ignored','Apartados',state.candidates.length-missing.length]];
 const lists=available(club).map(l=>[l,data[l]]);
 const isNew=newClubs.has(club);
 const pendingNotes=lists.some(([l])=>['ProA','ABA League'].includes(l));
 const selected=[...follow],i=selected.indexOf(club);
 w.innerHTML=`<div class="chips">${selected.length>1?button('prev','← Anterior')+button('next','Siguiente →'):''}${[...new Set([club,...selected.slice(0,18)])].map(t=>button('pick',t,t,t===club?'on':'')).join('')}${selected.length>18?button('show','Ver selección'):''}</div>
 <div class="line hero">${teamLogoHtml(club,'lg')}<div class="grow"><div class="eyebrow">Equipo ${i+1} de ${selected.length}</div><h3>${esc(club)}</h3><small>${esc(leagues.get(club)?.join(' · ')||'Sin competición asignada')}</small></div>${isNew?pill('Fuera del directorio',true):button('edit','Editar equipo')}${button('remove','Quitar','','link')}</div>
 ${isNew?'<div class="notice">Puedes revisar esta plantilla sin crear el equipo. Si te falta, marca sus fichas y pulsa Guardar selección. Comprueba primero si ya existe con otro nombre.</div>':''}
 <div class="kpis">${[[n,'Jugadores'],[dtCount,'Entrenadores'],[missing.length,'Por revisar'],[events.filter(m=>m.kind==='Renovación').length,'Renovaciones']].map(([n,k])=>`<div><b>${n}</b><small>${k}</small></div>`).join('')}</div>
 <div class="line"><small class="grow" style="flex-basis:185px">${lists.length?'Listas de 2026-27 · '+lists.map(([l,s])=>anchor(s.urls?.[club]||s.urls?.[s.people.find(p=>canonical(p.team)===club)?.team]||s.url,sources[l])).join(' · '):'Sin lista oficial vinculada. Puedes consultar actas, buscar en el índice o pegar nombres.'}</small>${button('games','Consultar actas')}${button('add','+ Añadir','','hot')}</div>
 <details id="rp-tools"><summary>Otras fuentes y entrada en bloque</summary>
 <small>Los retratos pueden ser de otras temporadas. Elige la plantilla que corresponde a este club.</small>
 <div class="line actions"><select id="rp-source" aria-label="Índice de jugadores" class="inline">${option('','Sin índice',id)}${sorted(catalog.keys()).map(x=>option(x,x,id)).join('')}</select>${button('searchweb','Buscar en la liga')}</div>
 <small>Pega un nombre por línea. Para un entrenador escribe DT seguido de su nombre. También puedes pegar columnas de Excel en este orden.</small>
 <small>Nombre · Cargo (DT o jugador) · Contrato · Movimiento · Fecha (AAAA-MM-DD) · Otro club · Enlace</small>
 <textarea id="rp-paste" rows="4" placeholder="Un nombre por línea o columnas separadas por tabuladores o punto y coma"></textarea>
 <div class="line">${button('paste','Preparar para revisar')}${button('download','Exportar equipo CSV','','link')}</div>
 <small>Las filas pegadas quedan en esta sesión hasta que guardes. Los movimientos se revisan de uno en uno.</small></details>
 ${pendingNotes?'<small>Las propuestas de mercado proceden de anuncios de la temporada. Para nuevas operaciones consulta el radar diario.</small>':''}
 <div class="rp-tabs">${labels.map(([k,l,n])=>button('tab',l+' · '+n,k,k===mode?'on':'')).join('')}</div>
 <div class="line"><input class="inline" id="rp-person" type="search" aria-label="Filtrar por nombre" placeholder="Buscar jugador o entrenador" value="${esc(term)}">
 <select aria-label="Cargo" id="rp-role">${option('','Todos',role)}${option('p','Jugadores',role)}${option('dt','Entrenadores',role)}</select>
 ${mode==='market'?`<select id="rp-kind" aria-label="Tipo de movimiento">${option('','Todos los movimientos',filter)}${option('pending','Solo pendientes',filter)}${RADAR_TYPES.map(k=>option(k,k,filter)).join('')}</select>${button('newmov','+ Movimiento')}`:''}</div>
 <div id="rp-content"></div>`;
 if(previous)el('paste').value=previous;
 el('person').oninput=e=>{term=e.target.value;content()};
 el('role').onchange=e=>{role=e.target.value;content()};
 if(el('kind'))el('kind').onchange=e=>{filter=e.target.value;content()};
 content();
}
function content(){
 const out=el('content'),{current,candidates,events,pending,prior}=state;
 const allowed=p=>(!role||!!p.dt===(role==='dt'))&&(!term||K(p.name).includes(K(term)));
 const actions=(i,arr)=>arr.map(([k,l])=>button(k,l,i,'link')).join('');
 let html='';
 if(mode==='missing'||mode==='ignored'){
   const hidden=mode==='ignored';
   const items=candidates.filter(p=>p.hidden===hidden&&allowed(p));
   html+=hidden?'':`<div class="line savebar"><small class="grow">Solo se añaden los nombres marcados. Sin publicar fichajes ni modificar contratos existentes.</small>${button('mark','Marcar oficiales')}${button('save','Guardar selección','','hot')}</div>`;
   if(!items.length)html+='<div class="empty">'+(hidden?'No hay nombres apartados.':'No hay propuestas con estos filtros. Las fuentes disponibles pueden ser parciales.')+'</div>';
   for(const p of items){
     const idx=candidates.indexOf(p),editing=expanded===p.code;
     const badges=pill(p.conflict,true)+pill(p.warn,true)+pill(p.verified?'Lista oficial':'Comprobar')+(edits.has(p.code)?pill(p.input+' · '+(p.isDT?'DT':'Jugador')+' '+p.end):'');
     html+=`<div class="item">${hidden?'':`<input type="checkbox" data-check="${idx}" aria-label="Añadir ${esc(p.name)}" ${checks.has(p.code)?'checked':''} ${p.conflict?'disabled':''}>`}${person(p,p.sources.map((s,i)=>i===0?anchor(p.url,s):esc(s)).join(' · '),badges)}
     ${hidden?button('undo','Recuperar',idx):actions(idx,[['change',editing?'Listo':'Corregir'],['move','Movimiento'],['ignore','Apartar']])}
     ${editing&&!hidden?`<div class="rowedit"><input aria-label="Nombre" data-edit="name" data-i="${idx}" list="all-player-list" value="${esc(p.input)}"><select data-edit="dt" data-i="${idx}" aria-label="Rol">${option('p','Jugador',p.isDT?'dt':'p')}${option('dt','Entrenador',p.isDT?'dt':'p')}</select><input data-edit="end" data-i="${idx}" aria-label="Fin de contrato" value="${esc(p.end)}" placeholder="Fin, ej. 2028"></div>`:''}</div>`;
   }
   if(prior.length&&!hidden)html+=`<details><summary>Bajas o inscripciones inactivas · ${prior.length}</summary><small>La baja en una competición no siempre implica la salida del club.</small>${prior.filter(allowed).map(p=>`<div class="item">${person(p,esc(p.source))}</div>`).join('')}</details>`;
 }else if(mode==='current'){
   for(const p of current.filter(allowed).sort((a,b)=>Number(b.dt)-Number(a.dt)||a.name.localeCompare(b.name,'es'))){
     const i=current.indexOf(p),ms=localEvents.filter(m=>eqName(m.name,p.name)).sort((a,b)=>b.date.localeCompare(a.date));
     const end=String(p.contract||'').replace(/^DT\s*/,'');
     html+=`<div class="item">${person(p,(end&&end!=='—'?'Contrato · '+esc(end):'Sin vencimiento registrado')+' · '+ms.length+' movimientos')}${actions(i,[['history','Historial'],['renew','Renovar'],['exit','Salida'],['profile','Ficha']])}
     ${focusName===p.name?`<div class="history">${ms.map(m=>`<p>${esc(day(m.date))} · <b>${esc(m.kind)}</b> · ${esc(route(m))} ${esc(m.contract)}</p>`).join('')||'Sin movimientos registrados.'}</div>`:''}</div>`;
   }
 }else{
   const ms=[...pending,...events.slice().sort((a,b)=>b.date.localeCompare(a.date))];
   state.shown=ms;
   html='<small style="margin-top:12px">Las propuestas son parciales. La fecha de un anuncio puede diferir de la del movimiento. Comprueba el enlace y la fecha antes de publicar.</small>';
   let count=0;
   ms.forEach((p,i)=>{
     if(!allowed(p)||filter&&(filter==='pending'?p.saved:p.kind!==filter))return;
     count++;
     html+=`<div class="item">${person(p,esc(route(p))+' · '+esc(day(p.date))+' · '+anchor(p.url,p.source),pill(p.kind)+pill(p.saved?'Guardado':'Pendiente',!p.saved)+pill(p.warn,true)+pill(p.contract&&p.contract!=='—'?p.contract:''))}${p.ignoreKey?button('skipEvent','Apartar',i,'link'):''}${button('event',p.saved?'Editar':'Revisar',i)}</div>`;
   });
   if([...ignored].some(x=>x.startsWith(club+'|mov|')))html+=button('unhideEvents','Recuperar propuestas de mercado apartadas','','link');
   if(!count)html+='<div class="empty">Sin movimientos con estos filtros.</div>';
 }
 out.innerHTML=html||'<div class="empty">Sin fichas con estos filtros.</div>';
 updateCount();
}
function route(m){return m.kind==='Renovación'?m.dest||m.origin:[m.origin,m.dest].filter(t=>t&&t!=='—').join(' → ')}
function updateCount(){const b=root.querySelector('[data-action="save"]');if(b){b.textContent='Guardar selección ('+checks.size+')';b.disabled=!checks.size||busy}}
function redraw(){if(!signed()||root.hidden)return;refreshLocal();sidebar();main()}
function switchClub(t){
 if(t!==club&&el('paste')?.value.trim()&&!confirm('Queda texto sin preparar. ¿Cambiar de equipo y descartarlo?'))return false;
 if(t===club&&t){redraw();return true}
 if(checks.size&&t!==club&&!confirm('Hay nombres marcados sin guardar. ¿Cambiar de equipo y desmarcarlos?'))return false;
 checks.clear();club=t;
 if(t)follow.add(t);
 mode='missing';role=term=filter=expanded=focusName='';store();redraw();return true;
}
async function sync(){
 if(refreshing||!follow.size)return say('Selecciona uno o varios equipos para actualizar.');
 const leaguesToFetch=[...new Set([...follow].flatMap(t=>[...(liveClubs.get(t)||[]),...(leagues.get(t)||[]).filter(l=>['EuroLeague','EuroCup','ACB'].includes(l))]))];
 if(!leaguesToFetch.length){redraw();say('Datos locales revisados. No hay una conexión directa para esta selección. Puedes consultar actas, vincular una lista o pegar nombres.');return}
 refreshing=true;const id=loadId;
 say('Consultando '+leaguesToFetch.join(', ')+'…');
 const results=[];
 // Limita las llamadas simultáneas cuando se marca una liga o el directorio completo.
 for(let start=0;start<leaguesToFetch.length;start+=4){
  if(id!==loadId||!signed())return;
  results.push(...await Promise.allSettled(leaguesToFetch.slice(start,start+4).map(async l=>{
   const ids=Object.entries(data[l]?.ids||{}).filter(([,t])=>follow.has(canonical(t))).map(([k])=>k);
   const r=await fetch('/api/plantillas?liga='+encodeURIComponent(l)+(ids.length?'&ids='+ids.join(','):''),{headers:await adminAuthHeaders(),cache:'no-store',signal:AbortSignal.timeout(28000)});
   if(!r.ok)throw Error('HTTP '+r.status);
   const payload=await r.json();if(!payload.people?.length)throw Error('sin datos');
   return payload;
  })));
 }
 if(id!==loadId||!signed())return;
 refreshing=false;
 const msg=results.map((r,i)=>{
   const l=leaguesToFetch[i];
   if(r.status==='fulfilled'){
     if(r.value.partial){
       const replaced=new Set(r.value.people.map(p=>p.team));
       data[l].people=data[l].people.filter(p=>!replaced.has(p.team)).concat(r.value.people);
       for(const event of r.value.events||[]){
         const list=data[l].events??=[];
         if(!list.some(m=>m.team===event.team&&eqName(m.name,event.name)&&m.kind===event.kind&&m.date===event.date))list.push(event);
       }
       return l+' · '+replaced.size+' equipos actualizados'+(r.value.failed.length?'. Sin actualizar '+r.value.failed.join(', '):'');
     }
     data[l]=r.value;return l+' actualizada';
   }
   return l+' sin actualizar ('+r.reason.message+'). Se conserva la copia anterior';
 });
 makeList();buildSources();redraw();say(msg.join(' · ')+'. Las demás fuentes mantienen su última lista.');
}
async function fromMatches(){
 const t=club,id=loadId;say('Consultando las actas de '+t+'…');
 await loadFeature('equipo-stats');
 const games=await csFetch(t,2027);
 if(!signed()||id!==loadId)return;
 const names=new Map();
 for(const g of games)for(const p of g.players||[]){
   if(!p?.name||p.dnp||!isName(p.name))continue;
   if(!names.has(key(p.name)))names.set(key(p.name),{name:p.name,dt:false,source:'Acta · '+day(g.date)});
 }
 sheet.set(t,[...names.values()]);
 if(t===club)mode='missing';
 redraw();say(t+' · '+games.length+(games.length===1?' acta y ':' actas y ')+names.size+(names.size===1?' participante':' participantes')+'. Comprueba los cambios de equipo posteriores.');
}
async function web(){
 const t=club,id=loadId;
 const ls=[...new Set((leagues.get(t)||[]).map(phLeagueKey).filter(l=>phDirect(l)&&!live.includes(l)))];
 if(!ls.length)return say('No hay otra liga conectada para este equipo. Vincula un índice o pega la plantilla.');
 say('Buscando jugadores en '+ls.join(', ')+'…');
 window._phWarnings??=new Set();
 const arrays=await Promise.all(ls.map(l=>phFetchRoster(l,t)));
 if(!signed()||id!==loadId)return;
 const groups=new Map();
 arrays.forEach((rows,i)=>rows.forEach(p=>{
   if(!p.team||!p.name)return;
   group(groups,ls[i]+' · '+p.team,{name:p.name,source:ls[i]+' · Directorio',dt:false,photo:p.photo});
 }));
 for(const [k,v] of groups)catalog.set(k,v);
 const hits=[...groups.keys()].filter(k=>same(k.split(' · ').slice(1).join(' · '),t));
 if(hits.length===1)bindings[t]=hits[0];
 store();redraw();el('tools').open=true;say(groups.size?groups.size+' plantillas encontradas. Comprueba el club del índice antes de marcar jugadores.':'No se recibieron plantillas. El índice anterior sigue disponible.');
}
function paste(){
 const rows=el('paste').value.trim().split(/\r?\n/).filter(r=>r.trim());
 if(!rows.length||rows.length>300)throw Error('Pega entre 1 y 300 líneas.');
 const list=[];
 for(const [i,row] of rows.entries()){
   let [n,job='',end='',kind='',date='',other='',url='',...rest]=row.split(/[;\t]/).map(s=>s.trim());
   if(!i&&K(n)==='nombre')continue;
   const dt=/^(dt|entrenador)\s*[: -]\s*/i.test(n)||['dt','entrenador','entrenador principal'].includes(K(job));
   n=n.replace(/^(dt|entrenador)\s*[: -]\s*/i,'');
   const type=RADAR_TYPES.find(k=>K(k)===K(kind));
   if(!isName(n)||rest.length||job&&!['dt','entrenador','entrenador principal','jugador','j'].includes(K(job))||end&&!/^\d{4}(\+\d+)?$/.test(end)||date&&!ymd(date)||kind&&!type||other&&!isName(other)||url&&!safeURL(url))throw Error('Revisa la línea '+(i+1)+'. No se ha importado ninguna fila.');
   const p={name:n,dt,source:'Lista pegada',contract:end,url};
   if(type)Object.assign(p,{kind:type,date,origin:type==='Baja'||type==='Renovación'?club:canonical(other),dest:type==='Baja'?'':club,other});
   list.push(p);
 }
 const prev=extra.get(club)||[];
 for(const p of list){
   if(!prev.some(a=>eqName(a.name,p.name)&&a.kind===p.kind&&a.date===p.date))prev.push(p);
   if(!p.kind){
     const code=club+'|'+key(p.name);ignored.delete(code);
     edits.set(code,{name:p.name,dt:p.dt,end:p.contract});
   }
 }
 extra.set(club,prev);el('paste').value='';store();term=role=filter='';mode=list.some(p=>!p.kind)?'missing':'market';main();
 say(list.length+' filas revisadas. Las ya presentes se omiten. No se ha publicado ningún cambio.');
}
function csvFile(rows,file){
 const csv=rows.map(row=>row.map(v=>'"'+String(v??'').replace(/^[\s]*[=@+\-]/,"'$&").replace(/"/g,'""')+'"').join(';')).join('\r\n');
 const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download=file+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function bulk(){
 if(!follow.size)return say('Selecciona primero los equipos que quieres exportar.');
 const rows=[['Equipo','Nombre','Cargo','Contrato','Movimiento','Fecha','Origen','Destino','Estado','Fuente']];
 const teamMap=new Map();
 for(const m of localEvents){
   const teams=new Set([m.origin,m.dest].flatMap(x=>x.split(',').map(canonical)));
   for(const t of teams)if(follow.has(t))group(teamMap,t,m);
 }
 for(const t of sorted(follow)){
   const active=new Set();
   for(const p of ROSTERS[t]||[]){
     rows.push([t,p.n,coach(p)?'DT':'Jugador',p.c,'','','','','Plantilla','']);
     active.add(key(p.n));
   }
   for(const p of [...(official.get(t)||[]).map(p=>({...p,name:officialName(t,p)})),...(sheet.get(t)||[]),...(extra.get(t)||[]).filter(p=>!p.kind),...(catalog.get(bindings[t]??lookup.get(t))||[])]){
     if(active.has(key(p.name))||ignored.has(t+'|'+key(p.name)))continue;
     rows.push([t,p.name,p.dt?'DT':'Jugador','','','','','','Revisar',p.source]);
     active.add(key(p.name));
   }
   for(const m of teamMap.get(t)||[])rows.push([t,m.name,m.dt?'DT':'Jugador',m.contract,m.kind,m.date,m.origin,m.dest,'Guardado',safeURL(m.url)||m.source]);
   for(const m of incoming.get(t)||[])rows.push([t,officialName(t,m),m.dt?'DT':'Jugador','',m.kind,m.date,m.kind==='Baja'?t:m.other,m.kind==='Baja'?m.other:t,'Fuente oficial',m.url]);
   if(!active.size)rows.push([t,'','','','','','','','Sin jugadores','']);
 }
 csvFile(rows,'basket-radar-seleccion');
}
function download(){
 const rows=[['Equipo','Nombre','Cargo','Contrato','Movimiento','Fecha','Origen','Destino','Estado','Fuente']];
 for(const p of state.current)rows.push([club,p.name,p.dt?'DT':'Jugador',p.contract,'','','','','Plantilla','']);
 for(const p of state.missing)rows.push([club,p.input,p.isDT?'DT':'Jugador',p.end,'','','','','Revisar',p.sources.join(' / ')]);
 for(const m of [...state.events,...state.pending])rows.push([club,m.name,m.dt?'DT':'Jugador',m.contract,m.kind,m.date,m.origin,m.dest,m.saved?'Guardado':'Revisar',safeURL(m.url)||m.source]);
 csvFile(rows,'plantilla-'+key(club));
}
function movement(p){
 if(newClubs.has(club))throw Error('Guarda primero la plantilla para añadir este equipo a tu directorio.');
 clearMForm();
 const name=p.input||known.get(key(p.name))||p.name||'';
 const saved=(ROSTERS[club]||[]).find(x=>eqName(x.n,name));
 const kind=p.kind||'Alta';
 mEl('m-jugador').value=name;mEl('m-is-dt').checked=p.isDT??(saved?coach(saved):!!p.dt);
 mSetTipo(kind);
 const old=(everywhere.get(key(name))||[]).filter(x=>!isNonTeam(x.team)&&x.team!==club);
 const prev=p.origin??(old.length===1?old[0].team:'');
 mEl('m-origen').value=kind==='Renovación'||kind==='Baja'?club:prev;
 mEl('m-destino').value=kind==='Baja'?'':p.dest||club;
 mEl('m-contrato').value=kind==='Baja'?'':(p.end||p.contract||'').replace(/^DT\s*/,'').replace(/^—$/,'');
 mEl('m-fecha').value=p.date||'';mEl('m-salario').value='';
 openModal('modal-m');mEl('m-fecha').value=p.date||'';
 context={...p,kind,name,team:club,owner};
 mEl('modal-m-title').textContent='Revisar movimiento · '+club;
 mEl('btn-save-m-another').style.display='none';
 mEl('btn-save-m').textContent='Confirmar y publicar';
 const box=mEl('radar-context-m');
 box.innerHTML='<b>'+anchor(p.url,p.source||'Plantillas')+'</b><p>'+esc([p.warn,p.kind==='Baja'&&p.other?'Destino indicado en la fuente · '+p.other:'',!p.date?'Indica la fecha real antes de guardar.':'Comprueba la fecha y el contrato.'].filter(Boolean).join(' · '))+'</p>';
 box.hidden=false;mRefreshPreview();snapshotModalInputs('modal-m');
}
window.brpControl={
 reset(){context=null},
 teamChanged(before,after){
   if(!signed())return;
   if(before!==after){
     if(follow.delete(before)&&after)follow.add(after);
     if(club===before){club=after||[...follow][0]||'';checks.clear();expanded=''}
   }
   makeList();buildSources();store();redraw();
 },
 validate(){
   if(!context)return true;
   const fail=s=>{alert(s);return false};
   if(!ready()||owner!==context.owner)return fail('Espera a que se sincronicen los datos de administrador.');
   const t=mEl('m-tipo').value,n=mEl('m-jugador').value.trim(),d=mEl('m-destino').value.trim(),o=mEl('m-origen').value.trim();
   if(!isName(n)||!ymd(mEl('m-fecha').value))return fail('Introduce el nombre y la fecha real del movimiento.');
   if(t==='Renovación'&&(!mEl('m-contrato').value.trim()||o&&d&&!same(o,d)))return fail('Indica el nuevo contrato y el mismo equipo para la renovación.');
   if(mEl('m-is-dt').checked&&t!=='Baja'&&(ROSTERS[canonical(d||o)]||[]).some(a=>coach(a)&&!eqName(n,a.n)))return fail('Registra primero la salida del entrenador anterior.');
   const found=everywhere.get(key(n))||[];
   if(found.some(x=>x.p.dualTeam)||found.filter(x=>!isNonTeam(x.team)).length>1)return fail('Revisa la doble ficha en el editor de equipos antes de registrar el movimiento.');
   if(t!=='Baja'&&t!=='Renovación'&&found.some(x=>x.p.c&&x.p.c!=='—'&&same(x.team,d))&&!mEl('m-contrato').value.trim())return fail('Hay un contrato guardado. Indícalo antes de publicar para conservarlo.');
   if(found.some(x=>x.p.n.toLowerCase()!==n.toLowerCase()))return fail('Usa el nombre ya guardado para evitar duplicados: '+found[0].p.n);
   if(t==='Baja'&&found.some(x=>!same(x.team,o)&&!isNonTeam(x.team)))return fail('Este jugador ya figura en otro equipo. Revisa antes su historial.');
   if(t==='Renovación'&&found.some(x=>!same(x.team,d||o)))return fail('Comprueba la plantilla actual antes de renovar.');
   if(t!=='Baja'&&t!=='Renovación'&&found.some(x=>!isNonTeam(x.team)&&!same(x.team,o)&&!same(x.team,d)))return fail('Confirma el equipo de origen que figura en la plantilla.');
   return true;
 },
 attach(m){
   if(context&&context.url&&eqName(context.name,m.jugador)&&context.kind===m.tipo&&same(context.team,m.tipo==='Baja'?m.origen:m.destino)){
     m.radarFuente=context.source;m.radarUrl=safeURL(context.url);
   }
 },
 updated(saved){
   context=null;
   if(!signed()||root.hidden)return;
   const id=loadId;
   redraw();
   Promise.resolve(saved).then(ok=>{if(id===loadId&&signed()){redraw();say(ok?'Movimiento guardado. Revisión actualizada.':'Movimiento pendiente de sincronización. Comprueba el aviso de guardado.')}});
 }
};
async function save(){
 if(busy||!signed())return;
 if(!ready())throw Error('Espera a que termine la sincronización de la sesión, las plantillas y los contratos.');
 const t=club,id=loadId;
 refreshLocal();
 const next=details(t),rows=next.missing.filter(p=>checks.has(p.code));
 if(!saveError){
   const create=newClubs.has(t);
   const comps=[...new Set(available(t).map(l=>inDirectory(l)?l:aliasesByLeague[l]||l))];
   const missingComps=comps.filter(l=>!inDirectory(l));
   const teams=getAllTeams();
   if(create?(!comps.length||!isName(t)||teams.some(n=>same(n,t))||teams.some(n=>(TEAM_ALIASES[n]||[]).some(a=>a.nombre&&same(a.nombre,t)))||Object.hasOwn(ROSTERS,t)||Object.hasOwn(TEAM_COMPETITIONS,t)):!teams.includes(t))throw Error('El equipo ha cambiado. Vuelve a abrir la revisión.');
   if(!rows.length||rows.length!==checks.size)throw Error('Han cambiado las propuestas. Vuelve a revisar la selección.');
   const names=new Set();
   let dt=next.dtCount;
   for(const p of rows){
     if(p.conflict)throw Error(p.input+' · '+p.conflict);
     if(next.current.some(c=>eqName(c.name,p.input)))throw Error('Esta ficha ya figura en el equipo.');
     if(!isName(p.input)||p.end&&!/^\d{4}(\+\d+)?$/.test(p.end))throw Error('Revisa el nombre y el año de contrato de '+p.name);
     if(names.has(key(p.input)))throw Error('Nombre repetido · '+p.input);
     names.add(key(p.input));
     if(p.isDT&&++dt>1)throw Error('Solo se puede añadir un entrenador principal.');
   }
   const prompt=create?'Se creará el equipo '+t+' en '+comps.join(' · ')+'.'+(missingComps.length?' También se añadirá al directorio la competición '+missingComps.join(', ')+'.':'')+'\n\n':'';
   if(!confirm(prompt+'¿Añadir a '+t+' estas '+rows.length+' fichas?\n\n'+rows.map(p=>[p.input,p.isDT?'DT':'',p.end,p.warn].filter(Boolean).join(' · ')).join('\n')+'\n\nSe mantendrán las otras fichas. Para documentar un fichaje o una renovación usa Mercado.'))return;
   if(!ready()||id!==loadId||t!==club)return;
   if(create){
     for(const l of missingComps)CUSTOM_COMPETITIONS.push({key:l,label:l});
     CUSTOM_TEAMS.push(t);CUSTOM_TEAMS.sort();
     TEAM_COMPETITIONS[t]=comps;
     TEAM_COMP_HISTORY[t]=[{season:'2026-2027',comps:comps.slice()}];
     newClubs.delete(t);leagues.set(t,comps);
   }
   ROSTERS[t]=[...(ROSTERS[t]||[]),...rows.map(p=>({n:p.input.trim(),c:p.isDT?('DT '+p.end).trim():p.end||'—'}))];
   if(create){updateTeamLists();makeList();buildSources()}
   populateAllPlayerList(true);checks.clear();expanded='';
 }
 busy=true;root.inert=true;say('Guardando en Basket Radar…');
 let ok=false;
 try{ok=await saveData()}finally{
   root.inert=false;
   if(id===loadId&&signed()){
     busy=false;saveError=!ok;
     redraw();
     if(ok){say('Plantilla sincronizada. Las fichas anteriores se han conservado.');renderPlantillas()}
     else el('notice').innerHTML='No se ha confirmado la sincronización. Las fichas siguen en este navegador. '+button('retry','Reintentar guardado');
   }
 }
}
function changeDraft(input){
 const p=state.candidates[+input.dataset.i];
 const edit=edits.get(p.code)||{name:p.input,end:p.end,dt:p.isDT};
 const k=input.dataset.edit;
 edit[k]=k==='dt'?input.value==='dt':input.value.trim();
 edits.set(p.code,edit);
}
root.addEventListener('input',e=>{if(signed()&&e.target.dataset.edit)changeDraft(e.target)});
root.addEventListener('change',e=>{
 if(!signed()||busy)return;
 const x=e.target;
 if(x.dataset.team){
   const t=x.dataset.team;
   if(x.checked){if(!club)switchClub(t);else follow.add(t)}
   else if(t===club){if(!switchClub([...follow].find(t=>t!==club)||''))return sidebar();follow.delete(t)}
   else follow.delete(t);
   store();sidebar();main();
 }else if(x.dataset.check!=null){
   const p=state.candidates[+x.dataset.check];
   if(x.checked)checks.add(p.code);else checks.delete(p.code);updateCount();
 }else if(x.id==='rp-source'){
   bindings[club]=x.value;store();checks.clear();mode='missing';main();el('tools').open=true;
 }
});
async function action(a,v){
 const i=+v,p=state?.candidates[i],c=state?.current[i];
 if(saveError&&!['retry','close','download'].includes(a))throw Error('Reintenta el guardado pendiente antes de continuar.');
 switch(a){
   case 'close':root.hidden=true;return;
   case 'sync':return sync();
   case 'pick':switchClub(v);break;
   case 'all':{
     const ts=subset();
     if(!ts.length)return;
     ts.forEach(t=>follow.add(t));
     if(!club)club=ts[0];
     store();sidebar();main();break;
   }
   case 'none':if(switchClub('')){follow.clear();store();sidebar()}break;
   case 'show':el('filter').value='follow';el('search').value='';el('league').value='';sidebar();break;
   case 'remove':{
     const last=club;
     if(switchClub([...follow].find(t=>t!==club)||'')){follow.delete(last);store();sidebar();main()}
     break;
   }
   case 'next':case 'prev':{
     const tabs=[...follow];switchClub(tabs[(tabs.indexOf(club)+(a==='next'?1:-1)+tabs.length)%tabs.length]);break;
   }
   case 'more':step+=50;sidebar();break;
   case 'tab':mode=v;term=role=filter=expanded='';redraw();break;
   case 'games':return fromMatches();
   case 'edit':openEditTeamModal(club);break;
   case 'newmov':movement({name:''});break;
   case 'profile':openPlayerEditPanel(c.name);break;
   case 'renew':case 'exit':movement({name:c.name,dt:c.dt,kind:a==='renew'?'Renovación':'Baja'});break;
   case 'history':focusName=focusName===c.name?'':c.name;content();break;
   case 'move':movement({...p,kind:'Alta'});break;
   case 'skipEvent':ignored.add(state.shown[i].ignoreKey);store();main();break;
   case 'unhideEvents':for(const k of ignored)if(k.startsWith(club+'|mov|'))ignored.delete(k);store();main();break;
   case 'event':{
     const m=state.shown[i];
     if(m.saved)editMov(m.id);
     else if(m.radar)radarOpenReview(m.radar);
     else movement(m);
     break;
   }
   case 'add':el('tools').open=true;el('paste').focus();break;
   case 'paste':paste();break;
   case 'searchweb':return web();
   case 'bulk':bulk();break;
   case 'download':download();break;
   case 'ignore':case 'undo':
     if(a==='ignore'){ignored.add(p.code);checks.delete(p.code)}else ignored.delete(p.code);
     store();main();break;
   case 'change':expanded=expanded===p.code?'':p.code;state=details(club);content();break;
   case 'mark':{
     const visible=[...root.querySelectorAll('input[data-check]:not(:disabled)')].map(x=>state.candidates[+x.dataset.check]).filter(x=>x.verified&&!x.warn&&!x.conflict&&!x.dt&&!x.isDT&&!edits.has(x.code));
     if(!visible.length){say('Ningún jugador de lista oficial sin avisos en esta vista. Marca manualmente las fichas que hayas revisado.');return}
     const all=visible.every(p=>checks.has(p.code));
     visible.forEach(p=>{if(all)checks.delete(p.code);else checks.add(p.code)});content();break;
   }
   case 'save':case 'retry':return save();
 }
}
root.addEventListener('click',e=>{
 const b=e.target.closest('button[data-action]');
 if(!b||!signed()||busy)return;
 action(b.dataset.action,b.dataset.i).catch(err=>{
   if(!signed())return;
   say(err.message||'No se pudo completar la operación.');
   if(saveError)el('notice').insertAdjacentHTML('beforeend',button('retry','Reintentar guardado'));
   el('notice').scrollIntoView({block:'nearest'});
 });
});
export async function abrir(){
 if(!isAdmin()||!radarOwner())return;
 if(owner===radarOwner()&&el('work')){
   root.hidden=false;makeList();buildSources();redraw();root.scrollIntoView({block:'start'});return;
 }
 clear();owner=radarOwner();const id=loadId;
 if(!document.getElementById('rp-css')){
   const css=document.createElement('link');css.id='rp-css';css.href='plantillas-admin.css?v=14';css.rel='stylesheet';document.head.append(css);
 }
 root.hidden=false;root.textContent='Preparando plantillas…';
 const source=async name=>{
   const r=await fetch('datos/'+name,{signal:AbortSignal.timeout(10500)});
   if(!r.ok)throw Error('Sin índice');
   return r.json();
 };
 const [base,photos]=await Promise.all([source('plantillas-2026.json?v=15').catch(()=>null),source('fotos-2026.json?v=13').catch(()=>null),loadFeature('edicion')]);
 if(id!==loadId||!signed())return;
 data=base||{};indices=photos||{};makeList();buildSources();
 let prev={};
 try{prev=JSON.parse(localStorage.getItem('br_clubs14_'+owner)||'{}')||{}}catch{}
 follow=new Set((prev.follow||[]).filter(t=>leagues.has(t)));
 ignored=new Set(prev.ignored||[]);bindings=prev.bindings||{};
 club=follow.has(prev.club)?prev.club:[...follow][0]||'';
 frame();redraw();
 if(!base||!photos)say('No se pudo cargar '+(!base?'la lista oficial':'el índice de fotos')+'. Las demás fuentes siguen disponibles.');
 root.scrollIntoView({block:'start'});
}
