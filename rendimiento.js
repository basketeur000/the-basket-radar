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
function brPhoto(name,team,year){
  const portrait=radarPortrait(name,team,year),photo=portrait.url;
  const letters=(name||'').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
  return `<span class="br-face" aria-hidden="true">${mEsc(letters||'?')}${photo?`<img ${photoSrc(photo,128)} loading="lazy" decoding="async" title="${mEsc(portrait.label)}" alt="" onload="this.classList.add('radar-photo-loaded')" onerror="this.remove()">`:''}</span>`;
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
const radarStatOrigins=Symbol.for('basketRadar.origenEstadistica');
const radarStatCache=new Map();
async function readSeasons(name,collection,getDocs){
  const hit=radarStatCache.get(name);
  if(hit?.pending)return hit.promise;
  if(hit&&(Date.now()-hit.time<300000||radarFsPaused())){ hit.value.radarCachedAt=hit.time; hit.value.radarStale=Date.now()-hit.time>=300000; return hit.value; }
  radarRequireFirestore();
  const entry={time:Date.now(),pending:true,promise:null,value:null};
  const promise=(async()=>{
  const names=new Set([name,...(PLAYER_INFO[name.toLowerCase()]?.prevNames||[])]);
  const pages=[];for(const n of names)pages.push(await radarFirestoreRead(()=>getDocs(collection(db,'jugadores_stats',n.replaceAll('/','_'),'stats_temporadas'))));
  const groups=new Map();
  for(const page of pages) page.forEach(d=>{
    const data=d.data();
    for(const [index,raw] of (data.partidos||[]).entries()){
      const p={...raw,puntos:raw.puntos??raw.pts};
      if(!raw.matchId&&!raw.elSource&&/amistos|friendly|exhibici[oó]n|exhibition/i.test(data.competicion||'')){
        p[radarStatOrigins]=[{ref:d.ref,index,raw,season:data.temporada,player:name}];
      }
      const equipo=p.equipo||data.equipo||'';
      const end=statsSeasonEnd(data.temporada);
      const temporada=end?(end-1)+'-'+(end%100===0?end:String(end).slice(-2)):data.temporada;
      const key=JSON.stringify([temporada,data.competicion,equipo]);
      if(!groups.has(key)) groups.set(key,{...data,temporada,equipo,partidos:[]});
      const rows=groups.get(key).partidos;
      const duplicate=/^\d{4}-\d\d-\d\d$/.test(p.fecha)?rows.findIndex(r=>r.matchId&&p.matchId?r.matchId===p.matchId:r.fecha===p.fecha&&r.rival===p.rival&&(!r.elSource||!p.elSource||r.elSource===p.elSource)):-1;
      if(duplicate<0)rows.push(p);
      else if((p.elSource&&!rows[duplicate].elSource)||(p.matchId&&!rows[duplicate].matchId&&!rows[duplicate].elSource))rows[duplicate]=p;
      else if(p[radarStatOrigins]&&rows[duplicate][radarStatOrigins]&&JSON.stringify(raw)===JSON.stringify(rows[duplicate][radarStatOrigins][0].raw))rows[duplicate][radarStatOrigins].push(...p[radarStatOrigins]);
    }
  });
  const value=[...groups.values()].sort((a,b)=>String(b.temporada).localeCompare(String(a.temporada)));
  return value;
  })();
  entry.promise=promise;
  if(radarStatCache.size>=24)radarStatCache.delete(radarStatCache.keys().next().value);
  radarStatCache.set(name,entry);
  try{const value=await promise;entry.pending=false;entry.value=value;entry.time=Date.now();value.radarCachedAt=entry.time;value.radarStale=false;return value;}catch(error){if(radarStatCache.get(name)===entry){if(hit?.value)radarStatCache.set(name,hit);else radarStatCache.delete(name);}if(radarIsQuotaError(error)&&hit?.value){hit.value.radarCachedAt=hit.time;hit.value.radarStale=true;return hit.value;}throw error;}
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
let compareRows=[],compareSeq=0,compareName='',compareIndex=null,compareSuggestions=[],compareActive=-1,compareGlobalValue=null;
const PJ_COMPARE_METRICS=['PTS','REB','AST','ROB','TAP','VAL','T2 %','T3 %','TL %','MIN'];
function compareIdentity(name,stage){
  const cur=getPlayerCurrentTeam(name), team=stage?.equipo||cur.team;
  const validTeam=team&&!isNonTeam(team);
  const year=stage?statsSeasonEnd(stage.temporada):getCurrentSeasonEndYear();
  return `${brPhoto(name,validTeam?team:'',year)}<span><b>${mEsc(name)}</b><small>${validTeam?brClub(team,year):mEsc(teamNameDisplay(team)||'Sin equipo registrado')}</small></span>`;
}
function closeCompareSuggestions(){
  const input=byRadarId('vs-name'),box=byRadarId('vs-options');
  if(!input||!box)return;
  input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');
  box.hidden=true;compareActive=-1;
}
function pjOpenCompare(){
  const details=byRadarId('vs-box');if(details.hidden)return;
  details.open=true;details.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  (byRadarId('vs-search').hidden?byRadarId('vs-season'):byRadarId('vs-name')).focus({preventScroll:true});
}
function resetCompare(){
  compareSeq++;compareRows=[];compareName='';compareIndex=null;compareSuggestions=[];compareGlobalValue=null;
  byRadarId('vs-name').value='';
  for(const id of ['vs-season','vs-season-label','vs-change','pj-stage-overview','vs-box'])byRadarId(id).hidden=true;
  byRadarId('vs-search').hidden=false;byRadarId('vs-box').open=false;
  for(const id of ['stage-rows','vs-result','vs-options','vs-first-season','vs-season','vs-first-identity'])byRadarId(id).replaceChildren();
  byRadarId('vs-second-identity').innerHTML='<span class="pj-vs-empty-face" aria-hidden="true">?</span><span><b>Elige un rival</b><small>Busca por nombre</small></span>';
  closeCompareSuggestions();
}
function clearComparePlayer(){
  compareSeq++;compareRows=[];compareName='';compareSuggestions=[];
  byRadarId('vs-name').value='';byRadarId('vs-search').hidden=false;
  for(const id of ['vs-season','vs-season-label','vs-change'])byRadarId(id).hidden=true;
  byRadarId('vs-second-identity').innerHTML='<span class="pj-vs-empty-face" aria-hidden="true">?</span><span><b>Elige un rival</b><small>Busca por nombre</small></span>';
  byRadarId('vs-result').replaceChildren();closeCompareSuggestions();
  byRadarId('vs-name').focus();
}
// Búsqueda flexible: la identidad de la ficha no cambia, solo normalizamos
// las consultas. Admite nombres invertidos, iniciales, tildes y separadores.
function compareNameKey(value){
  const special={'ł':'l','ø':'o','đ':'d','ð':'d','ß':'ss','æ':'ae','œ':'oe','þ':'th'};
  return String(value??'').normalize('NFKD').toLowerCase().replace(/\p{M}+/gu,'')
    .replace(/[łøđðßæœþ]/g,c=>special[c]).replace(/['’ʼ]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
function compareOneEdit(a,b){
  if(a===b)return true;
  if(Math.abs(a.length-b.length)>1)return false;
  if(a.length===b.length){
    const diffs=[];for(let i=0;i<a.length;i++){if(a[i]!==b[i])diffs.push(i);if(diffs.length>2)return false;}
    return diffs.length===1||(diffs.length===2&&diffs[1]===diffs[0]+1&&a[diffs[0]]===b[diffs[1]]&&a[diffs[1]]===b[diffs[0]]);
  }
  if(a.length>b.length)[a,b]=[b,a];
  let i=0,j=0,skip=0;
  while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;}else if(++skip>1)return false;else j++;}
  return true;
}
function compareNameRank(key,query,fuzzy=false){
  if(!key||!query)return Infinity;
  if(key===query)return 0;
  const words=key.split(' '),tokens=query.split(' ');
  if(tokens.length===words.length&&tokens.slice().sort().join(' ')===words.slice().sort().join(' '))return 1;
  if(key.startsWith(query))return 2;
  if(tokens.every(t=>words.some(w=>w===t)))return 3;
  if(tokens.every(t=>words.some(w=>w.startsWith(t))))return 4;
  if(tokens.every(t=>words.some(w=>t.length===1?w.startsWith(t):w.includes(t))))return 5;
  // También tolerar espacios dentro de apellidos con apóstrofo y guiones.
  if(query.replaceAll(' ','').length>=2&&key.replaceAll(' ','').includes(query.replaceAll(' ','')))return 5;
  if(fuzzy&&tokens.every(t=>words.some(w=>w.startsWith(t)||t.length>=2&&w.includes(t)||t.length>=4&&w.length>=4&&compareOneEdit(t,w))))return 8;
  return Infinity;
}
function buildCompareIndex(){
  // Un índice por ficha, no se recorre el directorio por cada sugerencia.
  const roster=new Map();
  for(const [team,list] of Object.entries(ROSTERS)){
    for(const p of list||[]){if(!p?.n)continue;const key=normText(p.n);
      const coach=!!(p.isCoach||p.isDt||/^DT\b/i.test(p.c||''));
      if(!roster.has(key)||(!coach&&!isNonTeam(team)))roster.set(key,{team,coach});
    }
  }
  const seen=new Set(),out=[];
  for(const name of getAllPlayerNamesGlobal()){
    const norm=normText(name).trim(),current=roster.get(norm),key=compareNameKey(name);
    if(!norm||!key||norm===normText(currentPanelPlayer)||seen.has(norm)||current?.coach)continue;
    const prev=PLAYER_INFO[name.toLowerCase()]?.prevNames;
    const aliases=[...new Set((Array.isArray(prev)?prev:[]).map(compareNameKey).filter(k=>k&&k!==key))];
    seen.add(norm);out.push({name,norm,key,aliases,team:current?.team||''});
  }
  return out;
}
function compareFindPlayers(raw){
  const query=compareNameKey(raw);
  if(query.replaceAll(' ','').length<2)return [];
  if(!compareIndex)compareIndex=buildCompareIndex();
  const candidates=fuzzy=>compareIndex.map(p=>({p,rank:Math.min(compareNameRank(p.key,query,fuzzy),...(p.aliases||[]).map(k=>compareNameRank(k,query,fuzzy)+.25))})).filter(x=>Number.isFinite(x.rank));
  let found=candidates(false);
  // Solo buscar errores de una letra si no hay ninguna coincidencia normal.
  if(!found.length&&query.split(' ').some(t=>t.length>=4))found=candidates(true);
  return found.sort((a,b)=>a.rank-b.rank||a.p.name.localeCompare(b.p.name,'es'));
}
function compareResolvePlayer(raw,explicit=false){
  if(!compareIndex)compareIndex=buildCompareIndex();
  const exact=compareIndex.filter(p=>p.name===raw||p.norm===normText(raw).trim());
  if(exact.length===1)return exact[0].name;
  if(explicit)return '';
  const found=compareFindPlayers(raw);
  // La consulta parcial no elige a un homónimo sin que el usuario lo indique.
  const perfect=found.filter(x=>x.rank<2);
  if(perfect.length===1)return perfect[0].p.name;
  if(found.length===1&&found[0].rank<8)return found[0].p.name;
  return '';
}
function suggestPlayers(){
  const input=byRadarId('vs-name'),box=byRadarId('vs-options'),q=compareNameKey(input.value);
  compareSeq++;compareRows=[];compareName='';compareActive=-1;compareSuggestions=[];
  byRadarId('vs-result').replaceChildren();
  if(q.replaceAll(' ','').length<2){box.replaceChildren();closeCompareSuggestions();return;}
  compareSuggestions=compareFindPlayers(input.value).slice(0,12).map(x=>x.p);
  box.replaceChildren();
  if(!compareSuggestions.length){const empty=document.createElement('span');empty.className='pj-vs-no-results';empty.textContent='Sin coincidencias';box.append(empty);}
  compareSuggestions.forEach(({name,team},i)=>{
    const option=document.createElement('div');option.id='vs-option-'+i;option.className='pj-vs-option';option.setAttribute('role','option');option.setAttribute('aria-selected','false');
    option.innerHTML=`${brPhoto(name,isNonTeam(team)?'':team,getCurrentSeasonEndYear())}<span><b>${mEsc(name)}</b><small>${team&&!isNonTeam(team)?brClub(team,getCurrentSeasonEndYear()):mEsc(teamNameDisplay(team)||'Sin equipo registrado')}</small></span>`;
    option.addEventListener('pointerdown',e=>e.preventDefault());
    option.addEventListener('click',()=>selectCompareSuggestion(i));box.append(option);
  });
  box.hidden=false;input.setAttribute('aria-expanded','true');input.removeAttribute('aria-activedescendant');
}
function compareSearchKey(event){
  const input=byRadarId('vs-name'),box=byRadarId('vs-options');
  if(event.key==='Escape'){event.preventDefault();closeCompareSuggestions();return;}
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    if(box.hidden)suggestPlayers();
    if(!compareSuggestions.length)return;
    event.preventDefault();
    compareActive=event.key==='ArrowDown'?(compareActive+1)%compareSuggestions.length:(compareActive<=0?compareSuggestions.length-1:compareActive-1);
    const options=box.querySelectorAll('[role=option]');
    options.forEach((op,i)=>op.setAttribute('aria-selected',String(i===compareActive)));
    const chosen=options[compareActive];input.setAttribute('aria-activedescendant',chosen.id);chosen.scrollIntoView({block:'nearest'});
  }else if(event.key==='Enter'&&!box.hidden&&compareActive>=0){
    event.preventDefault();selectCompareSuggestion(compareActive);
  }else if(event.key==='Tab')closeCompareSuggestions();
}
document.addEventListener('pointerdown',e=>{
  if(!byRadarId('vs-search')?.contains(e.target))closeCompareSuggestions();
});
function selectCompareSuggestion(i){
  const chosen=compareSuggestions[i];if(!chosen)return;
  byRadarId('vs-name').value=chosen.name;closeCompareSuggestions();comparePlayer(chosen.name);
}
const stageLabel=s=>[s.temporada,s.competicion,s.equipo].filter(Boolean).join(' · ');
function compareStageOrder(rows){
  return rows.map((s,i)=>({s,i,played:(s.partidos||[]).filter(p=>!p.dnp).length}))
    .filter(x=>x.played).sort((a,b)=>(statsSeasonEnd(b.s.temporada)||0)-(statsSeasonEnd(a.s.temporada)||0)||
    Number(radarFriendlyCompetition(a.s.competicion))-Number(radarFriendlyCompetition(b.s.competicion))||b.played-a.played);
}
function setCompareStageOptions(sel,rows){
  sel.replaceChildren(new Option('Toda la carrera (todas las competiciones)',''),...compareStageOrder(rows).map(({s,i})=>new Option(stageLabel(s),i)));
}
function matchCompareStage(first,rows){
  if(!first)return '';
  const c=s=>normText(s.competicion||'').trim();
  const ordered=compareStageOrder(rows);
  const exact=ordered.find(({s})=>statsSeasonEnd(s.temporada)===statsSeasonEnd(first.temporada)&&c(s)===c(first));
  const league=ordered.find(({s})=>c(s)===c(first));
  // Si no comparte competición, no simular comparabilidad; el aviso lo explica.
  const chosen=exact||league||ordered[0];
  return chosen?String(chosen.i):'';
}
function changeCompareFirst(){
  if(compareRows.length)byRadarId('vs-season').value=matchCompareStage(_currentPlayerStatsSeasons[byRadarId('vs-first-season').value],compareRows);
  drawComparison();
}
async function comparePlayer(selected){
  const seq=++compareSeq,owner=currentPanelPlayer,input=byRadarId('vs-name'),out=byRadarId('vs-result');
  if(!compareIndex)compareIndex=buildCompareIndex();
  const canonical=compareResolvePlayer(selected||input.value.trim(),Boolean(selected));
  if(!canonical){suggestPlayers();out.textContent='Elige la coincidencia correcta de las sugerencias.';return;}
  closeCompareSuggestions();out.textContent='Consultando actas…';
  try{
    const {collection,getDocs}=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    const rows=await readSeasons(canonical,collection,getDocs);
    if(seq!==compareSeq||owner!==currentPanelPlayer||!byRadarId('pj-page')?.classList.contains('open'))return;
    if(!compareStageOrder(rows).length){out.textContent='Sin partidos jugados registrados para '+canonical+'.';return}
    compareName=canonical;compareRows=rows;
    const sel=byRadarId('vs-season');
    setCompareStageOptions(sel,rows);sel.value=matchCompareStage(_currentPlayerStatsSeasons[byRadarId('vs-first-season').value],rows);
    sel.hidden=false;byRadarId('vs-season-label').hidden=false;
    byRadarId('vs-search').hidden=true;byRadarId('vs-change').hidden=false;
    drawComparison();sel.focus({preventScroll:true});
  }catch(e){if(seq===compareSeq&&owner===currentPanelPlayer)out.textContent=radarIsQuotaError(e)?radarFsWaitMessage():'No se pudieron consultar las actas. Puedes volver a intentarlo.'}
}
function compareNumeric(value){
  if(value===null||value===undefined||value===''||value==='—')return null;
  const n=Number(String(value).replace(',','.'));return Number.isFinite(n)?n:null;
}
function comparisonMetricRows(a,b){
  return PJ_COMPARE_METRICS.map(key=>{
    const av=compareNumeric(a[key]),bv=compareNumeric(b[key]),both=av!==null&&bv!==null;
    const lo=Math.min(0,av??0,bv??0),hi=key.endsWith('%')?Math.max(100,av??0,bv??0):Math.max(0,av??0,bv??0);
    const width=n=>n===null||hi===lo?0:Math.min(100,Math.max(0,100*(n-lo)/(hi-lo)));
    return {key,av,bv,widthA:width(av),widthB:width(bv),winner:both&&av!==bv?(av>bv?'a':'b'):'',gap:both?Math.abs(av-bv):null};
  }).filter(x=>x.av!==null||x.bv!==null);
}
function compareSample(rows,idx){
  const stage=idx===''?null:rows[Number(idx)];
  return {stage,metrics:radarMetrics(stage?stage.partidos:idx===''?rows.flatMap(s=>s.partidos||[]):[])};
}
function compareBarMarkup(side,r,name){
  const value=side==='a'?r.av:r.bv,w=side==='a'?r.widthA:r.widthB,on=r.winner===side;
  const missing=value===null,shown=missing?'—':value.toFixed(1).replace('.',',')+(r.key.endsWith('%')?'%':'');
  const width=Number.isFinite(w)?Math.min(100,Math.max(0,w)):0;
  const marker=!missing&&width===0;
  return `<div class="pj-vs-stat-side pj-vs-side-${side}${on?' is-leading':''}${missing?' is-missing':''}${marker?' is-minimum':''}">
    <strong aria-label="${mEsc(name)}: ${shown}${on?', valor superior':''}">${shown}</strong>
    <span class="pj-vs-track" aria-hidden="true">${missing?'':`<span class="pj-vs-fill${marker?' pj-vs-marker':''}" style="--vs-width:${width.toFixed(2)}%"></span>`}</span></div>`;
}
function drawComparison(){
  const aSel=byRadarId('vs-first-season'),global=byRadarId('pj-stats-season-filter').value;
  const all=_currentPlayerStatsSeasons;
  const first=global===''?all:[all[Number(global)]].filter(Boolean);
  byRadarId('pj-stage-overview').hidden=!first.length;
  // La tabla detallada anterior se conserva, pero solo se construye al abrirla.
  const stageOverview=byRadarId('pj-stage-overview');
  const paintStages=()=>radarTable(byRadarId('stage-rows'),first.map(s=>[stageLabel(s),radarMetrics(s.partidos),s]));
  stageOverview.ontoggle=()=>{if(stageOverview.open)paintStages();};
  if(stageOverview.open)paintStages();else byRadarId('stage-rows').replaceChildren();
  const ordered=compareStageOrder(all);
  byRadarId('vs-box').hidden=!ordered.length;
  const cta=byRadarId('pj-compare-cta');if(cta)cta.hidden=!ordered.length;
  if(!ordered.length)return;
  if(compareGlobalValue!==global||!aSel.options.length){
    setCompareStageOptions(aSel,all);
    aSel.value=global!==''&&ordered.some(x=>String(x.i)===global)?global:String(ordered[0].i);
    compareGlobalValue=global;
    if(compareRows.length)byRadarId('vs-season').value=matchCompareStage(all[aSel.value],compareRows);
  }
  const a=compareSample(all,aSel.value);
  byRadarId('vs-first-identity').innerHTML=compareIdentity(currentPanelPlayer,a.stage);
  if(!compareRows.length)return;
  const b=compareSample(compareRows,byRadarId('vs-season').value);
  byRadarId('vs-second-identity').innerHTML=compareIdentity(compareName,b.stage);
  const rows=comparisonMetricRows(a.metrics,b.metrics);
  const same=!!(a.stage&&b.stage&&statsSeasonEnd(a.stage.temporada)===statsSeasonEnd(b.stage.temporada)&&normText(a.stage.competicion)===normText(b.stage.competicion));
  const format=n=>n===null?'—':n.toFixed(1).replace('.',',');
  const advantages=(side,name)=>{const winners=rows.filter(r=>r.winner===side).sort((x,y)=>{
    const ratio=r=>r.gap/(r.key.endsWith('%')?100:Math.max(1,Math.abs(r.av),Math.abs(r.bv)));
    return ratio(y)-ratio(x);
  }).slice(0,3);
  return `<div class="pj-vs-advantage"><b>${mEsc(name)}</b><span>${winners.length?winners.map(r=>mEsc(r.key)+' +'+format(r.gap)+(r.key.endsWith('%')?' pp':'')).join(' · '):'Sin ventajas en métricas comparables'}</span></div>`;};
  byRadarId('vs-result').innerHTML=`<p class="sample-note">Medias calculadas con los partidos registrados, que pueden ser una parte de la temporada. Porcentajes sobre tiros intentados.</p><div class="pj-vs-samples"><span>${a.metrics.PJ} PJ · ${mEsc(a.stage?stageLabel(a.stage):'Toda la carrera')}</span><span>${b.metrics.PJ} PJ · ${mEsc(b.stage?stageLabel(b.stage):'Toda la carrera')}</span></div>${a.metrics.PJ!==b.metrics.PJ?'<p class="sample-note">Los jugadores tienen distinto número de partidos registrados.</p>':''}${compareRows.radarStale||all.radarStale?'<p class="sample-note">Se muestran datos guardados previamente por la limitación temporal de Firebase.</p>':''}
  <div class="pj-vs-context ${same?'':'is-different'}">${same?'Mismo curso y competición':'Muestras distintas: la comparación mezcla contextos deportivos.'} Los datos son medias por partido registrado.</div>
  <div class="pj-vs-advantages">${advantages('a',currentPanelPlayer)}${advantages('b',compareName)}</div>
  <div class="pj-vs-legend"><span>${mEsc(currentPanelPlayer)}</span><span>${mEsc(compareName)}</span></div>
  <div class="pj-vs-bars">${rows.map(r=>`<div class="pj-vs-stat"><span class="pj-vs-stat-label">${mEsc(r.key)}</span><div class="pj-vs-stat-row">${compareBarMarkup('a',r,currentPanelPlayer)}${compareBarMarkup('b',r,compareName)}</div></div>`).join('')||'<p class="pp-empty">No hay métricas disponibles.</p>'}</div>
  <p class="sample-note">Naranja: valor superior; gris: otro jugador o empate. El punto marca el valor mínimo de la escala (incluido cero); guion y trazo discontinuo: sin datos. pp: puntos porcentuales.${rows.some(r=>(r.av??0)<0||(r.bv??0)<0)?' Para valores negativos se usa una escala común desde el mínimo.':''}</p>`;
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
    const snap=await radarFirestoreRead(()=>getDoc(doc(db,'partidos_recientes',id)));
    if(location.hash!=='#partido-'+id)return;
    if(!snap.exists())throw Error('Acta ausente');
    _partidosCacheById[id]={...snap.data(),id};
    viewMatchStats(id);
  }catch(error){showToast(radarIsQuotaError(error)?radarFsWaitMessage():'No se pudo consultar el acta seleccionada.')}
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
