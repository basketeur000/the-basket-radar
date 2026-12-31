// Estadísticas de club a partir de las actas guardadas. Se consulta solo el club
// y el curso seleccionados; ningún acceso adicional por jugador.
const clubStatsCache=new Map();
let clubStatsRequest=0,clubStatsView=null;
function clearClubStatsCache(){clubStatsCache.clear()}
const csNum=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
const csFmt=v=>v==null||!Number.isFinite(v)?'—':v.toFixed(1).replace('.',',');
function csNames(team){
  const aliases=(TEAM_ALIASES[team]||[]).map(a=>a?.nombre).filter(Boolean);
  return [...new Set([team,...aliases])];
}
function csSeasonVariants(year){
  const y=year-1,s=String(year).slice(-2);
  return [...new Set([seasonEndYearToLabel(year),y+'-'+year,y+'/'+year,y+'/'+s,y+'–'+s])];
}
function csDate(m){return /^\d{4}-\d\d-\d\d$/.test(m.date||'')?m.date:''}
function csTime(m){const t=String(m.hora||'').match(/^(\d{1,2}):(\d{2})/);return t?t[1].padStart(2,'0')+':'+t[2]:''}
function csSort(a,b){return csDate(b).localeCompare(csDate(a))||csTime(b).localeCompare(csTime(a))||String(b.id).localeCompare(String(a.id))}
function csNormalize(rows,team,year){
  const names=new Set(csNames(team).map(normText));
  const result=[];
  for(const m of rows){
    if(parseSeasonEndYear(m.season)!==year)continue;
    const home=names.has(normText(m.homeTeam)),away=names.has(normText(m.awayTeam));
    if(home===away)continue;
    const pf=csNum(home?m.homeScore:m.awayScore),pc=csNum(home?m.awayScore:m.homeScore);
    if(pf==null||pc==null)continue;
    result.push({...m,side:home?'home':'away',opponent:home?m.awayTeam:m.homeTeam,pf,pc,result:pf>pc?'V':pf<pc?'D':'E',comp:m.matchType==='amistoso'?'Amistosos':m.competition||'Oficial',players:(home?m.homePlayers:m.awayPlayers)||[]});
  }
  return result.sort(csSort);
}
async function csFetch(team,year,allowFull=false){
  const key=JSON.stringify([team,year]),hit=clubStatsCache.get(key);
  if(hit&&Date.now()-hit.time<300000)return hit.promise;
  const promise=(async()=>{
    const {collection,getDocs,query,where}=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    const ref=collection(db,'partidos_recientes'),names=csNames(team),variants=csSeasonVariants(year),tasks=[];
    const readDocs=q=>radarFirestoreRead(()=>getDocs(q));
    for(const field of ['homeTeam','awayTeam'])for(let i=0;i<names.length;i+=5){
      const teamFilter=where(field,'in',names.slice(i,i+5));
      if(allowFull){tasks.push(readDocs(query(ref,teamFilter)));continue}
      tasks.push(readDocs(query(ref,teamFilter,where('season','in',variants))).catch(async e=>{
        if(e.code!=='failed-precondition'&&e.code!=='invalid-argument')throw e;
        // Mantener el curso incluso si Firestore rechaza dos filtros "in".
        const parts=[];
        for(const season of variants){
          parts.push(await readDocs(query(ref,teamFilter,where('season','==',season))));
        }
        return parts;
      }));
    }
    const docs=await Promise.all(tasks),rows=new Map();
    docs.flat().forEach(s=>s.forEach(d=>rows.set(d.id,{...d.data(),id:d.id})));
    const games=csNormalize([...rows.values()],team,year);
    return games;
  })();
  if(clubStatsCache.size>=12)clubStatsCache.delete(clubStatsCache.keys().next().value);
  clubStatsCache.set(key,{time:Date.now(),promise});
  try{return await promise}catch(e){if(clubStatsCache.get(key)?.promise===promise){if(hit)clubStatsCache.set(key,hit);else clubStatsCache.delete(key);}throw e}
}
function csSummary(games){
  const n=games.length,w=games.filter(g=>g.result==='V').length,l=games.filter(g=>g.result==='D').length;
  return {n,w,l,draw:n-w-l,pf:n?games.reduce((s,g)=>s+g.pf,0)/n:null,pc:n?games.reduce((s,g)=>s+g.pc,0)/n:null};
}
function csTeamMetrics(games){
  const valid=games.map(g=>g.players.filter(p=>p&&!p.dnp)).filter(p=>p.length>0);
  const sum=(players,fn)=>{const a=players.map(fn);return a.every(v=>v!=null&&Number.isFinite(v))?a.reduce((x,y)=>x+y,0):null};
  const average=(key,fn=p=>csNum(p[key]))=>{
    const values=valid.map(ps=>sum(ps,fn)).filter(v=>v!=null);
    return {value:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,n:values.length};
  };
  const percentage=key=>{
    const pairs=valid.map(ps=>({c:sum(ps,p=>csNum(p[key+'c'])),i:sum(ps,p=>csNum(p[key+'i']))})).filter(p=>p.c!=null&&p.i!=null&&p.c>=0&&p.i>=p.c);
    const attempts=pairs.reduce((s,p)=>s+p.i,0);
    return {value:attempts?100*pairs.reduce((s,p)=>s+p.c,0)/attempts:null,n:pairs.length};
  };
  return [['REB',average('reb',p=>csNum(p.reb)??(csNum(p.rebO)!=null&&csNum(p.rebD)!=null?csNum(p.rebO)+csNum(p.rebD):null))],['AST',average('ast')],['PÉR',average('per')],['ROB',average('rob')],['TAP',average('tap')],['T2 %',percentage('t2')],['T3 %',percentage('t3')],['TL %',percentage('tl')]];
}
function csPlayers(games){
  const groups=new Map();
  for(const game of games)for(const p of game.players){
    if(!p?.name||p.dnp)continue;
    if(!groups.has(p.name))groups.set(p.name,[]);
    const rows=groups.get(p.name);
    rows.push({...p,puntos:csNum(p.pts),min:p.min,reb:csNum(p.reb)??(csNum(p.rebO)!=null&&csNum(p.rebD)!=null?csNum(p.rebO)+csNum(p.rebD):null)});
  }
  return [...groups].map(([name,rows])=>({name,metrics:radarMetrics(rows),points:rows.filter(p=>p.puntos!=null).length?rows.filter(p=>p.puntos!=null).reduce((s,p)=>s+p.puntos,0)/rows.filter(p=>p.puntos!=null).length:-Infinity}))
    .sort((a,b)=>b.points-a.points||a.name.localeCompare(b.name,'es'));
}
function csPhoto(name){
  const info=getPlayerInfo(name),initials=name.split(/\s+/).slice(0,2).map(s=>s[0]||'').join('').toUpperCase();
  return `<span class="club-stat-photo"><span>${mEsc(initials)}</span>${info.foto?`<img ${photoSrc(info.foto)} loading="lazy" decoding="async" alt="" onerror="this.remove()">`:''}</span>`;
}
function csGameLink(game,small=false){
  const href=navPageUrl({type:'partido',id:game.id});
  return `<a class="club-game-link ${small?'club-form-game':''}" href="${mEsc(href)}" data-match="${mEsc(game.id)}" onclick="return clubStatsOpenMatch(event,this)">
    <span class="club-game-result ${game.result==='V'?'win':game.result==='D'?'loss':'draw'}">${game.result}</span>
    ${teamLogoHtml(game.opponent||'Equipo','sm')}
    <span class="club-game-name"><strong>${mEsc(game.opponent||'Equipo')}</strong><small>${mEsc(formatDisplayDate(game.date))} · ${mEsc(game.comp)}</small></span>
    <strong class="club-game-score">${game.pf}–${game.pc}</strong>
  </a>`;
}
function clubStatsOpenMatch(event,link){
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return true;
  const game=clubStatsView?.games.find(g=>g.id===link.dataset.match);
  if(!game)return true;
  event.preventDefault();
  _partidosCacheById[game.id]=game;
  whenReady('actas',()=>viewMatchStats(game.id));
  return false;
}
function renderClubForm(games){
  const el=document.getElementById('eqp-form');if(!el)return;
  const dated=games.filter(g=>csDate(g)),recent=dated.slice(0,5);
  if(!recent.length){el.innerHTML='<div class="radar-empty">Aún no hay resultados fechados de este curso.</div>';return}
  let count=0;const first=recent[0].result;
  for(const g of dated){if(g.result!==first)break;count++}
  const text=first==='V'?'victorias':first==='D'?'derrotas':'empates';
  el.innerHTML=`<div class="club-form-head"><div class="club-form-badges">${recent.map(g=>`<span class="club-game-result ${g.result==='V'?'win':g.result==='D'?'loss':'draw'}" title="${mEsc(g.opponent+' '+g.pf+'–'+g.pc)}">${g.result}</span>`).join('')}</div><span>${count===dated.length?'Al menos ':''}${count} ${count===1?(first==='V'?'victoria':first==='D'?'derrota':'empate'):text} ${count===1?(first==='V'||first==='D'?'consecutiva':'consecutivo'):(first==='E'?'consecutivos':'consecutivas')}</span></div>
    <div class="club-form-list">${recent.map(g=>csGameLink(g,true)).join('')}</div><p class="club-data-note">Más reciente primero · todas las competiciones · solo partidos registrados.</p>`;
}
function renderClubStats(){
  const view=clubStatsView,root=document.getElementById('eqp-performance-content');
  if(!view||!root)return;
  const filter=document.getElementById('eqp-performance-comp').value;
  const games=view.games.filter(g=>!filter||g.comp===filter);
  const a=csSummary(games),players=csPlayers(games),teamMetrics=csTeamMetrics(games).filter(([,m])=>m.value!=null);
  const cards=[['PJ',a.n],['Victorias',a.w],['Derrotas',a.l],['PTS a favor',csFmt(a.pf)],['PTS en contra',csFmt(a.pc)],['Diferencia',a.n?csFmt(a.pf-a.pc):'—']];
  if(a.draw)cards.splice(3,0,['Empates',a.draw]);
  const cols=['PJ','MIN','PTS','REB','AST','ROB','TAP','PÉR','VAL','T2 %','T3 %','TL %'];
  const visible=cols.filter(k=>players.some(p=>p.metrics[k]!==undefined&&p.metrics[k]!=='—'));
  const teamTable=teamMetrics.length?`<h3 class="club-stat-heading">Rendimiento del equipo</h3><div class="club-metrics club-team-metrics">${teamMetrics.map(([label,m])=>`<div class="pj-qs-card"><div class="pj-qs-n">${csFmt(m.value)}${label.includes('%')?'%':''}</div><div class="pj-qs-l">${label} · ${m.n} PJ</div></div>`).join('')}</div>`:'';
  const playerTable=players.length?`<h3 class="club-stat-heading">Medias por jugador</h3><div class="club-stats-table-wrap"><table class="club-stats-table"><thead><tr><th>Jugador</th>${visible.map(k=>`<th>${k}</th>`).join('')}</tr></thead><tbody>${players.map(p=>`<tr><td><a class="club-stat-player" href="/jugador/${encodeURIComponent(p.name)}" onclick="return followPlayer(event,this)">${csPhoto(p.name)}<span>${mEsc(p.name)}</span></a></td>${visible.map(k=>`<td class="${k==='PTS'?'club-stat-points':''}">${mEsc(p.metrics[k]??'—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<div class="radar-empty">Todavía no hay actas individuales en esta selección.</div>';
  root.innerHTML=games.length?`<div class="club-metrics">${cards.map(([label,val])=>`<div class="pj-qs-card"><div class="pj-qs-n">${val}</div><div class="pj-qs-l">${label}</div></div>`).join('')}</div>${teamTable}${playerTable}<h3 class="club-stat-heading">Partidos registrados</h3><div class="club-results-list">${games.slice(0,view.limit).map(g=>csGameLink(g)).join('')}</div>${games.length>view.limit?'<button type="button" class="load-more-btn" onclick="clubStatsView.limit+=15;renderClubStats()">Ver más partidos</button>':''}<p class="club-data-note">Medias sobre partidos jugados con datos disponibles. La racha no cambia al filtrar por competición.</p>`:'<div class="radar-empty">No hay partidos registrados para esta competición.</div>';
}
async function loadClubStats(team,year,allowFull=false){
  const ticket=++clubStatsRequest,form=document.getElementById('eqp-form'),root=document.getElementById('eqp-performance-content'),select=document.getElementById('eqp-performance-comp');
  if(!form||!root||!select)return;
  form.innerHTML='<div class="radar-empty">Cargando resultados…</div>';
  root.innerHTML='<div class="radar-empty">Cargando estadísticas…</div>';select.disabled=true;
  const note=document.getElementById('eqp-performance-season');if(note)note.textContent=seasonEndYearToLabel(year);
  if(!db){form.textContent='Resultados no disponibles.';root.textContent='Estadísticas no disponibles.';return}
  try{
    const games=await csFetch(team,year,allowFull);
    if(ticket!==clubStatsRequest||currentEqpTeam!==team||(eqpSeasonYear||getCurrentSeasonEndYear())!==year||!document.getElementById('eq-page').classList.contains('open'))return;
    const previous=clubStatsView?.team===team&&clubStatsView.year===year?select.value:'';
    clubStatsView={team,year,games,limit:10};
    const comps=[...new Set(games.map(g=>g.comp))].sort((a,b)=>a.localeCompare(b,'es'));
    select.innerHTML='<option value="">Todas las competiciones</option>'+comps.map(c=>`<option value="${mEsc(c)}">${mEsc(c)}</option>`).join('');
    select.value=comps.includes(previous)?previous:'';select.disabled=!games.length;
    renderClubForm(games);renderClubStats();
  }catch(e){if(ticket===clubStatsRequest){form.textContent='No se pudieron consultar los resultados.';root.textContent=radarIsQuotaError(e)?radarFsWaitMessage():'No se pudieron cargar las estadísticas. Vuelve a abrir la ficha.';
    if(!allowFull&&['failed-precondition','invalid-argument'].includes(e.code)){
      root.textContent='No se pudo filtrar por temporada. Consultar el historial del club requiere más lecturas. ';
      const button=document.createElement('button');button.type='button';button.className='btn-secondary';button.textContent='Consultar historial';
      button.onclick=()=>loadClubStats(team,year,true);root.append(button);
    }}console.error(e)}
}
readyFeatures.add('equipo-stats');
