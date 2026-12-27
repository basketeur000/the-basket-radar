// Únicamente enlaces públicos. Los permisos Premium se comprueban por separado.
let contactEmail='',koFiProfile='';
const brValidProfile=s=>/^https:\/\/ko-fi\.com\/[a-z\d_-]+\/?$/i.test(s);
const brValidMail=s=>/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(s);
function brSupport(data={}){
  koFiProfile=brValidProfile(data.profile)?data.profile:'';
  contactEmail=brValidMail(data.mail)?data.mail:'';
  const form=document.querySelector('#admin-sec-support form');
  if(form&&!form.contains(document.activeElement)){
    form.elements.profile.value=koFiProfile;form.elements.mail.value=contactEmail;
  }
  for(const a of document.querySelectorAll('[data-kofi]')){
    a.hidden=!koFiProfile;
    if(koFiProfile)a.href=koFiProfile;else a.removeAttribute('href');
  }
  if(typeof brSection!=='undefined'&&brSection==='salary'&&currentTab==='stats')renderStatsDashboard();
}
async function brSaveSupport(form){
  if(!db||!isAdmin())return;
  const profile=form.elements.profile.value.trim(),mail=form.elements.mail.value.trim();
  const status=document.getElementById('br-config-status'),btn=form.querySelector('button');
  if(profile&&!brValidProfile(profile)){status.textContent='Introduce el enlace completo de tu perfil de ko-fi.com.';return}
  if(mail&&(!brValidMail(mail)||mail.toLowerCase()===currentAuthUser?.email?.toLowerCase())){status.textContent='Usa un correo público distinto al de tu cuenta de administración.';return}
  btn.disabled=true;
  try{
    const {doc,setDoc}=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    await setDoc(doc(db,'mercado','apoyo_publico'),{profile,mail});brSupport({profile,mail});
    status.textContent='Enlaces actualizados.';
  }catch{status.textContent='No se han guardado los enlaces. Revisa la conexión y los permisos.'}
  finally{btn.disabled=false}
}
function brPhoto(name){
  const photo=getPlayerInfo(name).foto;
  const letters=(name||'').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
  return `<span class="br-face" aria-hidden="true">${mEsc(letters||'?')}${photo?`<img ${photoSrc(photo,128)} loading="lazy" decoding="async" alt="" onerror="this.remove()">`:''}</span>`;
}
function brClub(name,year){
  if(!name)return '—';
  const team=TEAM_LOGOS[name]?name:resolveTeamAlias(name)?.canonical||name;
  return `<span class="br-label">${teamLogoHtml(team,'sm',year)}<span>${mEsc(name)}</span></span>`;
}
function brCompetition(key,year,round){
  if(!key)return '—';
  const logo=getCompetitionLogoForYear(key,year);
  return `<span class="br-label">${logo?`<img src="${mEsc(logo)}" loading="lazy" decoding="async" alt="" onerror="this.remove()">`:''}<span>${mEsc(getCompetitionNameForYear(key,year))}${round?'<small>'+mEsc(round)+'</small>':''}</span></span>`;
}
function radarContact(){
  if(!contactEmail) return false;
  location.href='mailto:'+contactEmail+'?subject=Basket%20Radar%20Premium';
  return true;
}
const byRadarId=id=>document.getElementById(id);
let mapBundle;
function radarMap(draw,id){
  const status=byRadarId(id);
  if(status) status.textContent='Cargando mapa…';
  if(!mapBundle) mapBundle=(async()=>{
    for(const node of byRadarId('map-assets').content.children){
      if(node.tagName==='LINK') document.head.append(node.cloneNode(true));
      else if(node.tagName==='SCRIPT') await new Promise((ok,fail)=>{
        const script=document.createElement('script');
        for(const a of node.attributes) script.setAttribute(a.name,a.value);
        script.onload=ok;script.onerror=fail;document.head.append(script);
      });
    }
    if(!window.L?.markerClusterGroup) throw Error('Mapa incompleto');
  })();
  return mapBundle.then(draw,()=>{mapBundle=null;if(status) status.textContent='Mapa no disponible. Vuelve a abrir la sección para reintentar.'});
}
let moreMatches=false,matchCursor;
async function olderMatches(button){
  if(button.disabled || !moreMatches) return;
  button.disabled=true;
  const cursor=matchCursor;
  try {
    const {collection,getDocs,query,orderBy,startAfter,limit}=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    const page=await getDocs(query(collection(db,'partidos_recientes'),orderBy('date','desc'),startAfter(cursor),limit(30)));
    if(cursor!==matchCursor) return;
    for(const d of page.docs){
      if(_allPartidosCache.some(m=>m.id===d.id)) continue;
      const m={...d.data(),id:d.id};
      _partidosCacheById[d.id]=m;_allPartidosCache.push(m);
    }
    matchCursor=page.docs.at(-1);moreMatches=page.docs.length===30;
    window.partidosLimit=_allPartidosCache.length;renderPartidosView();
  } catch(e){showToast('No se pudieron cargar más actas. Vuelve a intentarlo.')}
  finally{button.disabled=false}
}
const radarStatCache=new Map();
async function readSeasons(name,collection,getDocs){
  const hit=radarStatCache.get(name);
  if(hit && Date.now()-hit.time<120000) return hit.value;
  const names=new Set([name,...(PLAYER_INFO[name.toLowerCase()]?.prevNames||[])]);
  const pages=await Promise.all([...names].map(n=>getDocs(collection(db,'jugadores_stats',n.replaceAll('/','_'),'stats_temporadas'))));
  const groups=new Map();
  for(const page of pages) page.forEach(d=>{
    const data=d.data();
    for(const p of data.partidos||[]){
      const equipo=p.equipo||data.equipo||'';
      const end=statsSeasonEnd(data.temporada);
      const temporada=end?(end-1)+'-'+(end%100===0?end:String(end).slice(-2)):data.temporada;
      const key=JSON.stringify([temporada,data.competicion,equipo]);
      if(!groups.has(key)) groups.set(key,{...data,temporada,equipo,partidos:[]});
      const rows=groups.get(key).partidos;
      const duplicate=/^\d{4}-\d\d-\d\d$/.test(p.fecha)?rows.findIndex(r=>r.fecha===p.fecha&&r.rival===p.rival&&(!r.elSource||!p.elSource||r.elSource===p.elSource)):-1;
      if(duplicate<0)rows.push(p);
      else if(p.elSource&&!rows[duplicate].elSource)rows[duplicate]=p;
    }
  });
  const value=[...groups.values()].sort((a,b)=>String(b.temporada).localeCompare(String(a.temporada)));
  if(radarStatCache.size>=24) radarStatCache.delete(radarStatCache.keys().next().value);
  radarStatCache.set(name,{time:Date.now(),value});return value;
}
function radarMetrics(rows){
  const played=rows.filter(p=>!p.dnp);
  const show=n=>Number.isFinite(n)?n.toFixed(1).replace('.',','):'—';
  const stats={PJ:played.length};
  for(const {key,label} of PLAYER_STAT_FIELDS){
    const nums=played.map(p=>key==='min'?minToDecimal(p.min):p[key]).filter(Number.isFinite);
    stats[label]=show(nums.reduce((a,b)=>a+b,0)/nums.length);
  }
  for(const key of ['t2','t3','tl']){
    const pairs=played.filter(p=>Number.isFinite(p[key+'c']) && Number.isFinite(p[key+'i']) && p[key+'i']>0);
    const sum=k=>pairs.reduce((a,p)=>a+p[key+k],0);
    stats[key.toUpperCase()+' %']=show(100*sum('c')/sum('i'));
  }
  return stats;
}
function radarTable(root,entries){
  root.replaceChildren();
  if(!entries.length)return;
  const table=document.createElement('table');
  const cols=Object.keys(entries[0][1]).filter(k=>entries.some(([,v])=>v[k]!=='—'));
  for(const [i,row] of [['Etapa',...cols],...entries.map(([name,v])=>[name,...cols.map(k=>v[k])])].entries()){
    const tr=table.insertRow();
    for(const [j,value] of row.entries()){
      const cell=document.createElement(!i||!j?'th':'td');cell.textContent=value;tr.append(cell);
      if(i&&!j&&entries[i-1][2]){
        const s=entries[i-1][2],y=statsSeasonEnd(s.temporada);
        cell.innerHTML=`<span class="br-who">${s.player?brPhoto(s.player):''}<span>${s.player?'<b>'+mEsc(s.player)+'</b>':''}<span class="br-stage">${mEsc(s.temporada||'Toda la carrera')} ${s.competicion?brCompetition(s.competicion,y):''} ${s.equipo?brClub(s.equipo,y):''}</span></span></span>`;
      }
    }
  }
  root.append(table);
}
let compareRows=[],compareSeq=0,compareName='';
function resetCompare(){
  compareSeq++;compareRows=[];compareName='';
  byRadarId('vs-name').value='';byRadarId('vs-season').hidden=true;
  for(const id of ['stage-rows','vs-result','vs-options']) byRadarId(id).replaceChildren();
  byRadarId('vs-box').hidden=true;
}
function suggestPlayers(){
  const q=normText(byRadarId('vs-name').value.trim());
  compareSeq++;compareRows=[];byRadarId('vs-result').replaceChildren();byRadarId('vs-season').hidden=true;
  byRadarId('vs-options').replaceChildren(...(q.length<2?[]:getAllPlayerNamesGlobal().filter(n=>n!==currentPanelPlayer && normText(n).includes(q)).slice(0,12).map(n=>new Option(n,n))));
}
const stageLabel=s=>[s.temporada,s.competicion,s.equipo].filter(Boolean).join(' · ');
async function comparePlayer(){
  const seq=++compareSeq;
  const name=byRadarId('vs-name').value.trim(),out=byRadarId('vs-result');
  const canonical=getAllPlayerNamesGlobal().find(n=>normText(n)===normText(name));
  if(!canonical || canonical===currentPanelPlayer){out.textContent='Selecciona otro jugador de las sugerencias.';return}
  out.textContent='Consultando actas…';
  try{
    const {collection,getDocs}=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    const rows=await readSeasons(canonical,collection,getDocs);
    if(seq!==compareSeq)return;
    if(!rows.length){out.textContent='Sin actas registradas para este jugador.';return}
    compareName=canonical;compareRows=rows;
    const sel=byRadarId('vs-season');
    sel.replaceChildren(new Option('Toda la carrera',''),...rows.map((s,i)=>new Option(stageLabel(s),i)));
    const ref=_currentPlayerStatsSeasons[byRadarId('pj-stats-season-filter').value];
    const idx=ref?rows.findIndex(s=>s.temporada===ref.temporada && s.competicion===ref.competicion):-1;
    sel.value=idx<0?'':String(idx);sel.hidden=false;drawComparison();
  }catch(e){if(seq===compareSeq)out.textContent='No se pudieron consultar las actas.'}
}
function drawComparison(){
  const a=byRadarId('pj-stats-season-filter').value;
  const first=a===''?_currentPlayerStatsSeasons:[_currentPlayerStatsSeasons[a]];
  radarTable(byRadarId('stage-rows'),first.map(s=>[stageLabel(s),radarMetrics(s.partidos),s]));
  byRadarId('vs-box').hidden=false;
  if(!compareRows.length)return;
  const b=byRadarId('vs-season').value;
  const entry=(n,rows,idx)=>[n+' · '+(idx===''?'Toda la carrera':stageLabel(rows[idx])),radarMetrics(idx===''?rows.flatMap(s=>s.partidos):rows[idx].partidos),{...rows[idx],player:n}];
  radarTable(byRadarId('vs-result'),[entry(currentPanelPlayer,_currentPlayerStatsSeasons,a),entry(compareName,compareRows,b)]);
}
function radarEsc(value){
  const node=document.createElement('span');node.textContent=value??'';return node.innerHTML;
}
function followPlayer(event,link){
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return true;
  event.preventDefault();
  showPlayerPage(decodeURIComponent(link.pathname.slice('/jugador/'.length)));return false;
}
async function fetchMatchPage(id){
  if(!db)return;
  try{
    const {getDoc,doc}=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    const snap=await getDoc(doc(db,'partidos_recientes',id));
    if(location.hash!=='#partido-'+id)return;
    if(!snap.exists())throw Error('Acta ausente');
    _partidosCacheById[id]={...snap.data(),id};
    viewMatchStats(id);
  }catch{showToast('No se pudo consultar el acta seleccionada.')}
}

// Relación por club y curso, con el mismo convenio de años que las fichas de liga.
function statsSeasonEnd(value){
  const m=String(value||'').trim().match(/^(\d{4})\s*[-/–]\s*(\d{2}|\d{4})$/);
  if(!m)return null;
  const start=+m[1],end=start+1;
  return +m[2]===(m[2].length===2?end%100:end)?end:null;
}
function statsCareerGroups(stints,seasons,playerName){
  const dates=new Map();
  if(playerName)orderedCareer(playerName,stints,dates);
  const canonical=name=>normText(resolveTeamAlias(String(name||''))?.canonical||name).trim();
  const timeline=stints.map(s=>{
    const from=+s.from;
    // Un fichaje en el mismo año no permite cerrar una etapa abierta por sí solo.
    const next=stints.filter(t=>!isNestedVinculo(t.vinculo)&&(t.rol==='Entrenador')===(s.rol==='Entrenador')).map(t=>+t.from).filter(y=>y>from).sort((a,b)=>a-b)[0];
    return {...s,effectiveFrom:from,effectiveTo:s.to?+s.to:next||9999};
  });
  const byStint=new Map(),unassigned=[];
  for(const [index,season] of seasons.entries()){
    const year=statsSeasonEnd(season.temporada);
    const team=canonical(season.equipo);
    const matches=timeline.filter(s=>{
      if(!year||!s.from||!s.id||!team||s.rol==='Entrenador'||!([s.team,s.aliasNombre].filter(Boolean).map(canonical).includes(team)))return false;
      const span=dates.get(s.id)||{};
      const {start,end}=stintSeasonRange(+s.effectiveFrom,+s.effectiveTo);
      const asSeason=date=>+date.slice(0,4)+(+date.slice(5,7)>=7?1:0);
      const lo=span.enter?asSeason(span.enter):start;
      const hi=span.exit?asSeason(span.exit):s.from==s.to&&span.enter?Math.max(end,lo):end;
      if(year<lo||year>hi)return false;
      const days=(season.partidos||[]).map(p=>p.fecha).filter(d=>/^\d{4}-\d\d-\d\d$/.test(d));
      return !days.length||days.some(d=>(!span.enter||d>=span.enter)&&(!span.exit||d<=span.exit));
    });
    // Si dos regresos al mismo club coinciden en un curso entero, no repartimos
    // artificialmente los partidos sin fechas exactas de alta y baja.
    const entry={season,index,year};
    if(matches.length!==1){unassigned.push(entry);continue}
    const id=matches[0].id;
    if(!byStint.has(id))byStint.set(id,[]);
    byStint.get(id).push(entry);
  }
  return {byStint,unassigned};
}
