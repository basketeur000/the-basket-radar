function getMatchVenue(m) {
  if (m.sede) return m.sede;
  const tinfo = TEAM_INFO[(m.homeTeam || '').toLowerCase()] || {};
  return tinfo.pabellon || null;
}

function renderPartidoRow(m) {
  const isOficial = m.matchType === 'oficial';
  const kindLabel = isOficial ? (m.competition || 'Oficial') : 'Amistoso';
  const venue = getMatchVenue(m);
  return `
      <div class="podio-row match-row" onclick="viewMatchStats('${m.id}')">
        <div style="flex:1; min-width:0;">
          <div style="display:flex; align-items:center; gap:6px; margin-bottom:5px; flex-wrap:wrap;">
            <span class="match-kind-badge ${isOficial ? 'oficial' : 'amistoso'}">${isOficial?compLogoHtml(m.competition,"sm"):""}${mEsc(kindLabel)}</span>
            <span style="font-size:11px; color:var(--text-sub);">${formatDisplayDate(m.date)}${m.hora ? ' · ' + m.hora : ''}</span>
            ${venue ? `<span style="font-size:11px; color:var(--text-sub);">🏟 ${mEsc(venue)}</span>` : ''}
          </div>
          <div class="fixture-lines">
            ${['home','away'].map(k=>`<div class="fixture-team">${teamLogoHtml(m[k+'Team'],'sm')}<span>${mEsc(m[k+'Team'])}</span><b class="${Number(m[k+'Score'])>Number(m[(k==='home'?'away':'home')+'Score'])?'won':''}">${m[k+'Score']??'–'}</b></div>`).join('<span class="fixture-vs">vs</span>')}
          </div>
        </div>
        <span class="podio-val" style="background:var(--bg-card); color:var(--text-main); border:1px solid var(--border); font-size:13px; flex-shrink:0;">${m.homeScore ?? '-'}&nbsp;-&nbsp;${m.awayScore ?? '-'}</span>
        ${isAdmin()?`<button class="br-edit admin-only-tab" onclick="event.stopPropagation();editSheet('${m.id}')">Editar acta</button>`:''}
        <button ${m.elSource?'hidden':''} class="card-action-btn edit admin-only-tab" style="flex-shrink:0;" title="Editar partido" onclick="event.stopPropagation(); openEditMatchModal('${m.id}')">
          <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
        </button>
        ${manualFriendly(m)?(isAdmin()?`<button type="button" class="br-edit admin-only-tab" style="color:var(--c-red)" data-match="${mEsc(m.id)}" onclick="event.stopPropagation();deleteMatch(this.dataset.match)">Eliminar amistoso</button>`:''):`        <button class="card-action-btn del admin-only-tab" style="flex-shrink:0;" title="Eliminar partido" onclick="event.stopPropagation(); deleteMatch('${m.id}')">
          <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"></path></svg>
        </button>`}
      </div>`;
}

function onEmTipoChange() {
  const tipo = document.getElementById('em-tipo').value;
  document.getElementById('em-comp-wrap').style.display = tipo === 'oficial' ? '' : 'none';
}

async function editSheet(matchId){
  if(!isAdmin()||!_partidosCacheById[matchId])return;
  try{
    await loadFeature('edicion');
    if(!isAdmin())return;
    if(_mmsCurrentMatchId!==matchId||!document.getElementById('modal-match-stats').classList.contains('active'))viewMatchStats(matchId);
    toggleBoxscoreEditMode(true);
    document.getElementById('mms-scroll').scrollTop=0;
  }catch(e){console.error('Edición de acta',e);showToast('No se pudo abrir la edición del acta.')}
}
function openEditMatchModal(matchId) {
  if (!isAdmin()) return;
  const m = _partidosCacheById[matchId];
  if (!m) return;
  if(m.elSource)return editSheet(matchId);
  _editingMatchId = matchId;

  document.getElementById('em-home').value = m.homeTeam || '';
  document.getElementById('em-away').value = m.awayTeam || '';
  document.getElementById('em-home-score').value = m.homeScore ?? '';
  document.getElementById('em-away-score').value = m.awayScore ?? '';
  document.getElementById('em-date').value = m.date || '';
  document.getElementById('em-hora').value = m.hora || '';
  document.getElementById('em-season').value = m.season || '';
  document.getElementById('em-sede').value = m.sede || '';

  const compSel = document.getElementById('em-comp');
  compSel.innerHTML = '<option value="">Selecciona…</option>'
    + getAllCompetitions().map(c => `<option value="${c.key}">${c.label}</option>`).join('');

  const tipoSel = document.getElementById('em-tipo');
  tipoSel.value = m.matchType === 'amistoso' ? 'amistoso' : 'oficial';
  compSel.value = m.competition || '';
  onEmTipoChange();

  openModal('modal-edit-partido');
}

async function saveMatchEdit() {
  if (!isAdmin() || !_editingMatchId) return;
  const homeTeam = document.getElementById('em-home').value.trim();
  const awayTeam = document.getElementById('em-away').value.trim();
  if (!homeTeam || !awayTeam) { showToast('❌ Faltan los equipos'); return; }

  const tipo = document.getElementById('em-tipo').value;
  const homeScoreRaw = document.getElementById('em-home-score').value;
  const awayScoreRaw = document.getElementById('em-away-score').value;

  const data = {
    homeTeam, awayTeam,
    homeScore: homeScoreRaw === '' ? null : Number(homeScoreRaw),
    awayScore: awayScoreRaw === '' ? null : Number(awayScoreRaw),
    date: document.getElementById('em-date').value || null,
    hora: document.getElementById('em-hora').value || null,
    sede: document.getElementById('em-sede').value.trim() || null,
    matchType: tipo,
    competition: tipo === 'oficial' ? (document.getElementById('em-comp').value || null) : null,
    season: document.getElementById('em-season').value.trim() || null,
    updatedAt: new Date().toISOString()
  };

  try {
    const { doc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    // merge:true para no perder homePlayers/awayPlayers (el acta detallada,
    // si se importó), que este formulario no toca.
    await setDoc(doc(db, 'partidos_recientes', _editingMatchId), data, { merge: true });

    if(typeof clearClubStatsCache==='function')clearClubStatsCache();
    if(typeof brRefreshGames==='function')brRefreshGames();
    _partidosCacheById[_editingMatchId] = { ..._partidosCacheById[_editingMatchId], ...data };
    if (_allPartidosCache) {
      const idx = _allPartidosCache.findIndex(x => x.id === _editingMatchId);
      if (idx !== -1) _allPartidosCache[idx] = { ..._allPartidosCache[idx], ...data };
    }

    closeModal('modal-edit-partido');
    _editingMatchId = null;
    renderPartidosView();
    loadLatestMatches();
    showToast('✅ Partido actualizado');
  } catch (e) {
    console.error('No se pudo guardar el partido:', e);
    showToast('❌ No se pudo guardar el partido');
  }
}

function manualFriendly(m){
  return !!m && !m.elSource && (!m.matchType || m.matchType==='amistoso') &&
    (m.competition==='Amistosos' || (!m.competition && m.matchType==='amistoso'));
}
function friendlyLegs(data){
  const entries=[];
  for(const round of data?.rounds||[])for(const match of round.matches||[]){
    if(match.matchType && match.matchType!=='amistoso')continue;
    for(const leg of match.legs||[])entries.push({round,match,leg});
  }
  return entries;
}
const friendlySdk=()=>import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
let friendlyRequest=0, friendlyBusy=false;
async function reviewFriendlies(){
  if(!isAdmin())return;
  const season=document.getElementById('friendly-year').value.trim()||getCurrentSeasonLabel();
  const out=document.getElementById('friendly-results'),seq=++friendlyRequest;
  if(!/^\d{4}-(?:\d{2}|\d{4})$/.test(season)){out.textContent='Usa un curso como 2026-27.';return}
  out.textContent='Consultando el histórico…';
  try{
    const fs=await friendlySdk();
    const ref=fs.doc(db,'resultados_historicos',resultadosDocId('Amistosos',season));
    const data=(await radarFirestoreRead(()=>fs.getDoc(ref))).data();
    if(seq!==friendlyRequest||!isAdmin())return;
    const items=friendlyLegs(data).sort((a,b)=>String(b.leg.date).localeCompare(String(a.leg.date)));
    out.textContent=items.length?season+' · '+items.length+' amistosos':'Sin amistosos en el histórico de '+season+'.';
    for(const {match,leg} of items){
      const m={homeTeam:match.home,awayTeam:match.away,date:leg.date,homeScore:leg.homeScore,awayScore:leg.awayScore,season,matchType:'amistoso',competition:'Amistosos'};
      const row=document.createElement('div'),btn=document.createElement('button');
      row.className='podio-row';row.style.flexWrap='wrap';
      row.append(friendlyLabel(m));
      btn.className='br-edit';btn.style.color='var(--c-red)';btn.textContent='Eliminar amistoso';
      btn.onclick=()=>removeFriendly(m,leg.matchId,true);
      row.append(btn);out.append(row);
    }
  }catch(e){if(seq===friendlyRequest)out.textContent=radarIsQuotaError(e)?radarFsWaitMessage():'No se pudo consultar el histórico.'}
}
function friendlyLabel(m){
  return [formatDisplayDate(m.date)||'Sin fecha',m.homeTeam,(m.homeScore??'–')+' - '+(m.awayScore??'–'),m.awayTeam].join(' · ');
}
function friendlyCheck(ok,msg){
  if(!ok)throw Object.assign(new Error(msg),{friendly:true});
}
// Incluye padres sin documento propio, aunque el jugador ya no esté en la plantilla.
async function friendlyStatRefs(fs,m,keys){
  const project=db?.app?.options?.projectId;
  friendlyCheck(project,'No se ha podido identificar el proyecto de Firebase. Recarga la página.');
  const root='projects/'+project+'/databases/(default)/documents';
  const base='https://firestore.googleapis.com/v1/'+root;
  const headers=await adminAuthHeaders({'Content-Type':'application/json'});
  friendlyCheck(headers.Authorization,'Vuelve a iniciar sesión como administrador.');
  async function read(path,body){
    friendlyCheck(isAdmin(),'Se perdió la sesión de administrador.');
    // Solo se reintenta la página o tanda de lectura que haya fallado.
    const options={headers,cache:'no-store',...(body?{method:'POST',body:JSON.stringify(body)}:{})};
    for(let attempt=0;attempt<2;attempt++){
      try{
        return await radarFirestoreRead(async()=>{
          const res=await fetch(base+path,{...options,signal:AbortSignal.timeout(25000)});
          if(!res.ok)throw Object.assign(Error('Firestore '+res.status),{code:res.status===429?'resource-exhausted':String(res.status)});
          return res.json();
        },'Revisión de amistosos');
      }catch(e){
        const transient=e.name==='TimeoutError'||e.message==='Failed to fetch'||['502','503','504'].includes(e.code);
        if(attempt||!transient||!isAdmin()||radarIsQuotaError(e))throw e;
        await new Promise(resolve=>setTimeout(resolve,900));
      }
    }
  }
  if(!confirm('Para localizar también amistosos sin acta se revisarán los identificadores de todos los jugadores y sus estadísticas de este curso. Puede consumir miles de lecturas. ¿Iniciar la búsqueda?'))throw Object.assign(Error('Revisión cancelada'),{friendly:true});
  let token='';
  const parents=new Set(),refs=[];
  do{
    const page=await read('/jugadores_stats?showMissing=true&pageSize=500&mask.fieldPaths=temporada'+(token?'&pageToken='+encodeURIComponent(token):''));
    for(const d of page.documents||[])parents.add(d.name);
    token=page.nextPageToken;
  }while(token);
  const docs=[...parents].flatMap(parent=>keys.map(key=>parent+'/stats_temporadas/'+key));
  if(docs.length>=500&&!confirm('Se han encontrado '+parents.size+' fichas. Queda consultar '+docs.length+' documentos de estadísticas, además de verificar las coincidencias. ¿Continuar?'))throw Object.assign(Error('Revisión cancelada'),{friendly:true});
  for(let i=0;i<docs.length;i+=100){
    const documents=docs.slice(i,i+100);
    if(typeof showToast==='function'&&i%500===0)showToast('Revisando estadísticas de ambos equipos · '+i+' de '+docs.length);
    const results=await read(':batchGet',{documents,mask:{fieldPaths:['equipo','partidos','competicion','temporada']}});
    const pending=new Set(documents);
    for(const {found,missing} of results){
      friendlyCheck(pending.delete(found?.name||missing),'Respuesta incompleta al revisar jugadores.');
      if(!found)continue;
      const fields=found.fields||{};
      const rows=fields.partidos?.arrayValue?.values||[];
      if(rows.some(row=>{
        const f=row.mapValue?.fields||{};
        return friendlyPair(m,f.equipo?.stringValue||fields.equipo?.stringValue,f.rival?.stringValue,f.fecha?.stringValue);
      }))refs.push(fs.doc(db,found.name.slice(root.length+1)));
    }
    friendlyCheck(!pending.size,'No se han podido comprobar todos los jugadores.');
  }
  return refs;
}
function friendlyPair(m,a,b,date){
  return date===m.date&&((a===m.homeTeam&&b===m.awayTeam)||(a===m.awayTeam&&b===m.homeTeam));
}
async function friendlyPlan(fs,m,id,source){
  const {season,date}=m;
  friendlyCheck(season&&date&&m.homeTeam&&m.awayTeam&&m.homeTeam!==m.awayTeam&&!season.includes('/'),'Faltan datos para identificar un partido único.');
  const key=resultadosDocId('Amistosos',season);
  const hist=fs.doc(db,'resultados_historicos',key);
  const get=ref=>radarFirestoreRead(()=>fs.getDocFromServer(ref));
  const history=await get(hist),data=history.data();
  friendlyCheck(!data||((!data.competition||data.competition==='Amistosos')&&(!data.season||data.season===season)),'El histórico no corresponde al curso seleccionado.');
  const legs=friendlyLegs(data).filter(({match,leg})=>friendlyPair(m,match.home,match.away,leg.date));
  const recent=await radarFirestoreRead(()=>fs.getDocsFromServer(fs.query(fs.collection(db,'partidos_recientes'),fs.where('date','==',date))));
  const games=recent.docs.filter(d=>{
    const v=d.data();
    return manualFriendly(v)&&(!v.season||v.season===season)&&friendlyPair(m,v.homeTeam,v.awayTeam,v.date);
  });
  const ambiguous='Hay datos contradictorios o varios partidos coincidentes. No se ha borrado nada.';
  friendlyCheck(games.length<=1&&legs.length<=1,ambiguous);
  const item=legs[0],game=games[0];
  const ids=new Set([id,item?.leg.matchId,game?.id].filter(Boolean));
  friendlyCheck(ids.size<=1,ambiguous);
  if(!source){
    const actual=game?.data();
    const matches=actual&&['homeTeam','awayTeam','homeScore','awayScore'].every(k=>(actual[k]??null)===(m[k]??null));
    friendlyCheck(id?game?.id===id||item?.leg.matchId===id:!!item,ambiguous);
    if(game)friendlyCheck(matches,ambiguous);
  }
  if(game&&item){
    const v=game.data();
    friendlyCheck(item.match.home===v.homeTeam&&item.match.away===v.awayTeam&&['homeScore','awayScore'].every(k=>item.leg[k]==null||v[k]==null||item.leg[k]===v[k]),ambiguous);
  }
  if(item&&!source)friendlyCheck(['homeScore','awayScore'].every(k=>item.leg[k]==null||m[k]==null||item.leg[k]===m[k]),ambiguous);
  const standard=season+'_amistosos';
  const keys=[...new Set([standard,...(source||[]).map(s=>s.ref.id)])];
  const refs=await friendlyStatRefs(fs,m,keys);
  friendlyCheck(!source||source.every(s=>refs.some(r=>r.path===s.ref.path)),'La estadística seleccionada ha cambiado. Recarga la ficha.');
  const writes=[],players=new Set();
  const snapshots=await Promise.all(refs.map(get));
  for(const snap of snapshots){
    const stats=snap.data();
    friendlyCheck(stats&&stats.temporada===season&&/^amistosos?$/i.test(stats.competicion),ambiguous);
    const matches=stats.partidos.filter(p=>friendlyPair(m,p.equipo||stats.equipo,p.rival,p.fecha));
    friendlyCheck(matches.length===1&&!matches[0].elSource,ambiguous);
    const row=matches[0];
    if(row.matchId)ids.add(row.matchId);
    friendlyCheck(ids.size<=1,ambiguous);
    for(const s of source||[])if(s.ref.path===snap.ref.path)friendlyCheck(JSON.stringify(s.raw)===JSON.stringify(row),ambiguous);
    const partidos=stats.partidos.filter(p=>p!==row);
    writes.push({snap,patch:partidos.length?{partidos,equipo:partidos[0].equipo||stats.equipo||''}:null});
    players.add(snap.ref.path.split('/')[1]);
  }
  if(!game&&ids.size){
    const linked=[...ids][0];
    friendlyCheck(typeof linked==='string'&&!linked.includes('/'),ambiguous);
    const existing=await get(fs.doc(db,'partidos_recientes',linked));
    friendlyCheck(!existing.data(),ambiguous);
  }
  if(item){
    const copy=history.data();
    const target=friendlyLegs(copy).find(({match,leg})=>friendlyPair(m,match.home,match.away,leg.date));
    target.match.legs=target.match.legs.filter(l=>l!==target.leg);
    if(!target.match.legs.length)target.round.matches=target.round.matches.filter(x=>x!==target.match);
    writes.push({snap:history,patch:{rounds:copy.rounds}});
  }
  if(game)writes.push({snap:game,patch:null});
  friendlyCheck(writes.length>0&&writes.length<=500,'No hay un conjunto de registros que se pueda eliminar con seguridad.');
  return {writes,key,players,gameId:game?.id,hasLeg:!!item,history};
}
async function commitFriendly(fs,plan){
  await fs.runTransaction(db,async tx=>{
    const check=[...plan.writes.map(w=>w.snap)];
    if(!plan.hasLeg)check.push(plan.history);
    const fresh=await Promise.all(check.map(s=>tx.get(s.ref)));
    friendlyCheck(isAdmin()&&fresh.every((s,i)=>JSON.stringify(s.data())===JSON.stringify(check[i].data())),'Los datos han cambiado. Revisa de nuevo el partido.');
    for(const {snap,patch} of plan.writes){
      if(patch)tx.update(snap.ref,patch);
      else tx.delete(snap.ref);
    }
  });
}
function friendlyFailure(e,stage){
  if(e.friendly)return e.message;
  if(radarIsQuotaError(e))return radarFsWaitMessage();
  const reasons={
    '401':'La sesión ha caducado. Vuelve a iniciar sesión.',
    'unauthenticated':'La sesión ha caducado. Vuelve a iniciar sesión.',
    '403':'Firestore ha denegado la operación. Comprueba el acceso de administrador.',
    'permission-denied':'Firestore ha denegado la operación. Comprueba el acceso de administrador.',
    'aborted':'Los datos cambiaron durante la operación. Actualiza la ficha.',
    'unavailable':'Firestore no está disponible temporalmente.',
    'TimeoutError':'Se agotó el tiempo de espera al consultar Firebase.'
  };
  const code=e.code||e.name||'Error';
  return 'Fallo al '+stage+'. '+(reasons[code]||('Detalle: '+code+' · '+String(e.message||'sin mensaje').slice(0,125)));
}
async function removeFriendly(m,id,fromHistory=false,source=null){
  if(!isAdmin()||friendlyBusy||!manualFriendly(m))return false;
  friendlyBusy=true;
  let plan,stage='abrir Firebase';
  try{
    showToast('Buscando estadísticas de ambos equipos…');
    const fs=await friendlySdk();
    stage='localizar el partido y las estadísticas';
    plan=await friendlyPlan(fs,m,id,source);
    const {players,hasLeg,gameId}=plan;
    const label=[m.homeTeam,m.awayTeam].join(' vs ')+' · '+formatDisplayDate(m.date)+' · '+m.season;
    const detail=[gameId?'Ficha del partido':'',hasLeg?'Acta histórica':'',players.size+' registros de jugador'].filter(Boolean).join(' · ');
    if(!isAdmin()||!confirm('¿Eliminar el amistoso completo?\n\n'+label+'\n'+detail+'\n\n'+[...players].sort().join(', ')+'\n\nSe quitarán los datos de este encuentro para ambos equipos. No se puede deshacer.')){showToast('Borrado cancelado');return false;}
    stage='guardar el borrado en Firestore';
    await commitFriendly(fs,plan);
  }catch(e){
    showToast(mEsc(friendlyFailure(e,stage)),null,12000);
    console.error('Borrado de amistoso',e);
    return false;
  }finally{friendlyBusy=false}
  delete _resultadosHistCache[plan.key];
  radarStatCache.clear();
  if(typeof clearClubStatsCache==='function')clearClubStatsCache();
  if(typeof brRefreshGames==='function')brRefreshGames();
  friendlyRequest++;
  const out=document.getElementById('friendly-results');
  if(out?.childElementCount)reviewFriendlies();
  if(plan.gameId){
    delete _partidosCacheById[plan.gameId];
    if(_allPartidosCache)_allPartidosCache=_allPartidosCache.filter(x=>x.id!==plan.gameId);
  }
  if(currentTab==='partidos'&&!source){if(feedBusy)invalidatePartidosFeed();else renderPartidosView()}
  else feedKey='';
  loadLatestMatches();
  showToast('Amistoso eliminado · '+plan.players.size+' registros de jugador');
  return true;
}

async function deleteMatch(matchId) {
  if (!isAdmin() || !isFirebaseInitialized || !db) return;
  const m = _partidosCacheById[matchId];
  if(!m)return showToast('Actualiza el listado de partidos.');
  if(manualFriendly(m))return removeFriendly(m,matchId);
  const label = m ? `${m.homeTeam} ${m.homeScore ?? '-'} - ${m.awayScore ?? '-'} ${m.awayTeam} (${formatDisplayDate(m.date)})` : matchId;
  if (!confirm(m?.elSource ? `¿Eliminar el partido ${label} y sus estadísticas individuales?` : `¿Eliminar el partido "${label}"?\n\nEsto solo borra su ficha del listado de Partidos (el acta con las estadísticas detalladas, si se importó, no se toca). Esta acción no se puede deshacer.`)) return;
  try {
    const { doc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    if(m?.elSource){
      await loadFeature('estadisticas');
      await elImport.remove(matchId,m);
    }else await deleteDoc(doc(db, 'partidos_recientes', matchId));
    if(typeof clearClubStatsCache==='function')clearClubStatsCache();
    if(typeof brRefreshGames==='function')brRefreshGames();
    delete _partidosCacheById[matchId];
    if (_allPartidosCache) _allPartidosCache = _allPartidosCache.filter(x => x.id !== matchId);
    renderPartidosView();
    loadLatestMatches();
    showToast('🗑 Partido eliminado');
  } catch (e) {
    console.error('No se pudo eliminar el partido:', e);
    showToast('❌ No se pudo eliminar el partido');
  }
}

function loadLatestMatches(){
 homeInvalidateAfterMatch();
 // Guardar diez actas en Admin no implica diez consultas a todo el mes.
 if((currentTab==='inicio'&&!history.state?.page)||currentTab==='favoritos')return homeLoad();
 return Promise.resolve();
}
function invalidatePartidosFeed(){
 feedKey='';feedSeq++;feedObserver?.disconnect();feedBusy=false;
 if(currentTab==='partidos'&&!document.querySelector('.modal-bg.active'))return loadAllPartidosIfNeeded(true);
}

function populatePartidosCompSelect() {
  const sel = document.getElementById('fpt-comp');
  if (!sel || sel.dataset.filled) return;
  const comps = getAllCompetitions();
  sel.innerHTML = '<option value="">Todas las competiciones</option>'
    + comps.map(c => `<option value="${c.key}">${c.label}</option>`).join('')
    + '<option value="Amistosos">Amistosos</option>';
  sel.dataset.filled = '1';
}

let feedRows=[],feedIds=new Set(),feedUnordered=false,feedSkipped=0;
function feedTeamName(value){
 if(!value)return '';
 return Object.keys(TEAM_LOGOS).find(name=>normText(name)===normText(value))||'';
}
let feedKey='',feedSeq=0,feedObserver,feedBusy=false,feedError=false;
function feedFilters(){
 return ['fpt-comp','fpt-dia','spt-equipo','fpt-rol','fpt-month'].map(id=>document.getElementById(id).value.trim());
}
async function loadAllPartidosIfNeeded(force=false){
 const filters=feedFilters(),key=JSON.stringify(filters);
 if(!force&&feedKey===key&&_allPartidosCache)return renderPartidosView();
 feedObserver?.disconnect();feedKey=key;feedSeq++;feedBusy=false;feedError=false;
 feedUnordered=false;feedSkipped=0;feedRows=[];feedIds.clear();_allPartidosCache=[];matchCursor=null;moreMatches=true;window.partidosLimit=30;
 await feedNext(feedSeq,filters);
}
async function feedNext(seq,[comp,date,team,role,month]){
 if(feedBusy||seq!==feedSeq)return;
 feedBusy=true;feedError=false;
 const tail=document.getElementById('more-matches');
 tail.textContent='Buscando partidos…';
 if(!_allPartidosCache.length)document.getElementById('partidos-list').replaceChildren();
 try{
  const {collection,query,where,or,orderBy,limit,startAfter,getDocs}=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
  const ref=collection(db,'partidos_recientes');
  if(seq!==feedSeq)return;
  const readDocs=q=>radarFirestoreRead(()=>getDocs(q));
  const filters=[],exact=feedTeamName(team);
  if(month)filters.push(where('date','>=',month+'-01'),where('date','<=',month+'-31'));
  else if(date)filters.push(where('date','==',date));
  if(comp)filters.push(comp==='Amistosos'?or(where('competition','==','Amistosos'),where('matchType','==','amistoso')):where('competition','==',comp));
  if(exact){
    const home=where('homeTeam','==',exact),away=where('awayTeam','==',exact);
    filters.push(role==='local'?home:role==='visitante'?away:or(home,away));
  }
  const cursor=matchCursor?[startAfter(matchCursor)]:[];
  const pageQuery=(terms,ordered)=>query(ref,...terms,...(ordered?[orderBy('date','desc')]:[]),...cursor,limit(30));
  // Sin índice compuesto se pagina por el filtro más selectivo disponible.
  const fallback=()=>readDocs(pageQuery(filters.slice(0,month?2:1),!!month));
  let page;
  try{page=await (feedUnordered?fallback():readDocs(pageQuery(filters,!date)))}
  catch(e){
    if(seq!==feedSeq)return;
    if(!filters.length||matchCursor||e.code!=='failed-precondition')throw e;
    feedUnordered=true;
    page=await fallback();
  }
  if(seq!==feedSeq)return;
  matchCursor=page.docs.at(-1);moreMatches=page.docs.length===30;
  const pages=[page];
  const seen=feedIds;
  for(const page of pages)for(const d of page.docs){
   if(seen.has(d.id))continue;
   seen.add(d.id);
   const m={...d.data(),id:d.id};_allPartidosCache.push(m);
  }
 }catch(e){if(seq===feedSeq){feedError=true;console.warn(e)}}
 finally{if(seq===feedSeq){feedBusy=false;window.partidosLimit=Math.max(window.partidosLimit,feedRows.length+30);renderPartidosView(true)}}
}
function renderPartidosView(extend=false){
 const filters=feedFilters();
 if(!_allPartidosCache||JSON.stringify(filters)!==feedKey)return loadAllPartidosIfNeeded();
 if(feedBusy)return;
 feedObserver?.disconnect();
  const searchEl = document.getElementById('spt-equipo');
  const rolEl = document.getElementById('fpt-rol');
  const compEl = document.getElementById('fpt-comp');
  const diaEl = document.getElementById('fpt-dia');
  if (!searchEl || !rolEl || !compEl || !diaEl) return;

  const q = normText(searchEl.value);
  const rol = rolEl.value; // '', 'local', 'visitante'
  const fcomp = compEl.value;
  const fdia = diaEl.value;

  let list = _allPartidosCache.filter(m => {
    if (fcomp) {
      const compVal = m.matchType === 'oficial' ? (m.competition || '') : 'Amistosos';
      if (compVal !== fcomp) return false;
    }
    if(filters[4]&&!m.date?.startsWith(filters[4]))return false;
    if (fdia && m.date !== fdia) return false;
    if (q) {
      const home = normText(m.homeTeam || '');
      const away = normText(m.awayTeam || '');
      if (rol === 'local' && !home.includes(q)) return false;
      if (rol === 'visitante' && !away.includes(q)) return false;
      if (!rol && !home.includes(q) && !away.includes(q)) return false;
    }
    return true;
  });

  // Orden por más actual: fecha y, a igualdad de fecha, hora del partido.
  list = list.slice().sort((a, b) => {
    const ka = `${a.date || ''}T${a.hora || '00:00'}`;
    const kb = `${b.date || ''}T${b.hora || '00:00'}`;
    return kb.localeCompare(ka);
  });

 const el=document.getElementById('partidos-list'),tail=document.getElementById('more-matches');
 const shown=list.slice(0,window.partidosLimit);
 // Conservar el prefijo estable. Una jornada puede repartirse entre dos páginas.
 let keep=0;
 if(extend===true&&el.childElementCount===feedRows.length){
  while(keep<shown.length&&feedRows[keep]===shown[keep])keep++;
 }
 while(el.childElementCount>keep)el.lastElementChild.remove();
 const added=shown.slice(keep);
 for(const m of added)_partidosCacheById[m.id]=m;
 if(added.length)el.insertAdjacentHTML('beforeend',added.map(renderPartidoRow).join(''));
 feedRows=shown;
 document.getElementById('partidos-count').textContent=shown.length+(moreMatches?' visibles':' de '+list.length);
 tail.replaceChildren();
 if(feedError){
  const retry=document.createElement('button');retry.className='btn-secondary';retry.textContent='Error de conexión · Reintentar';
  retry.onclick=()=>feedNext(feedSeq,filters);tail.append(retry);return;
 }
 if(shown.length===list.length&&!moreMatches){
  if(!shown.length)tail.textContent='Sin partidos para estos filtros.';
  return;
 }
 if(feedUnordered&&moreMatches)tail.append('Sin índice combinado. Se ordenan por fecha los partidos cargados. ');
 if(extend===true&&moreMatches&&shown.length===keep)feedSkipped++;else feedSkipped=0;
 if(moreMatches&&shown.length===list.length&&(feedSkipped>=2||(q&&!feedTeamName(searchEl.value.trim())))){
  const next=document.createElement('button');next.className='btn-secondary';
  next.textContent='Buscar en los 30 siguientes';next.onclick=()=>{feedSkipped=0;feedNext(feedSeq,filters)};tail.append(next);return;
 }
 const seq=feedSeq;
 feedObserver=new IntersectionObserver(([entry],observer)=>{
  if(!entry.isIntersecting||observer!==feedObserver||seq!==feedSeq||feedBusy)return;
  observer.disconnect();
  if(shown.length<list.length){window.partidosLimit+=30;renderPartidosView(true)}
  else feedNext(seq,filters);
 },{rootMargin:'500px 0px'});
 feedObserver.observe(tail);
}

let mmsSortState = {};
const mmsNum = value => value == null || (typeof value === 'string' && !value.trim()) || (typeof value !== 'number' && typeof value !== 'string') ? null : Number.isFinite(Number(value)) ? Number(value) : null;
const mmsFmt = value => value == null ? '—' : Number.isInteger(value) ? String(value) : value.toFixed(1).replace('.', ',');
const mmsShot = (c,i) => c == null || i == null || c < 0 || i < c ? null : {c,i,pct:i ? c/i*100 : null};
const mmsPlayed = players => (players || []).filter(p=>p && !p.dnp);
function mmsSum(players,fn){
  const values=players.map(fn);
  return values.length && values.every(v=>v!=null && Number.isFinite(v)) ? values.reduce((a,b)=>a+b,0) : null;
}
function mmsReb(p){
  const total=mmsNum(p.reb),o=mmsNum(p.rebO),d=mmsNum(p.rebD);
  return total!=null?total:o!=null&&d!=null?o+d:null;
}
function mmsTeamShot(players,keys){
  const pairs=players.map(p=>mmsShot(mmsSum(keys,k=>mmsNum(p[k+'c'])),mmsSum(keys,k=>mmsNum(p[k+'i']))));
  if(!pairs.length||pairs.some(p=>!p))return null;
  return mmsShot(mmsSum(pairs,p=>p.c),mmsSum(pairs,p=>p.i));
}
function mmsPlayerPhoto(name,large=false){
  const info=getPlayerInfo(name);
  const initials=String(name||'?').trim().split(/\s+/).slice(0,2).map(w=>w.charAt(0)).join('').toUpperCase();
  const photo=typeof info.foto==='string'&&info.foto.trim()?info.foto:null;
  return `<span class="mms-avatar${large?' mms-avatar-large':''}" aria-hidden="true"><span class="mms-avatar-fallback">${mEsc(initials)}</span>${photo?`<img ${photoSrc(photo,128)} loading="lazy" decoding="async" alt="" onerror="this.remove()">`:''}</span>`;
}
function mmsPlayerLink(name,large=false){
  return `<a class="mms-player-link" href="/jugador/${encodeURIComponent(name||'')}" data-name="${mEsc(name)}" onclick="return mmsFollowPlayer(event,this)">${mmsPlayerPhoto(name,large)}<span class="mms-player-name">${mEsc(name||'Jugador')}</span></a>`;
}
function mmsFollowPlayer(event,link){
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return true;
  event.preventDefault();
  if(!link.dataset.name)return false;
  closeModal('modal-match-stats',true);
  showPlayerPage(link.dataset.name);
  return false;
}
async function mmsCopyLink(){
  if(!_mmsCurrentMatchId)return;
  const url=location.origin+navPageUrl({type:'partido',id:_mmsCurrentMatchId});
  try{await navigator.clipboard.writeText(url);showToast('Enlace del partido copiado');}
  catch{window.prompt('Copia el enlace del partido',url)}
}
function viewMatchStats(matchId) {
  const m = _partidosCacheById[matchId];
  if (!m) return;
  _mmsCurrentMatchId = matchId;
  _mmsEditMode = false;
  _mmsCurrentTab = 'ambos';
  mmsSortState={};
  renderMatchStatsHeader(m);
  renderMatchStatsBody();
  openModal('modal-match-stats');
  const scroller=document.getElementById('mms-scroll');
  if(scroller)scroller.scrollTop=0;
  navPush({ type: 'partido', id: matchId });
}
function renderMatchStatsHeader(m) {
  const titleEl=document.getElementById('mms-title'),subEl=document.getElementById('mms-sub'),context=document.getElementById('mms-context');
  if(!titleEl||!subEl||!context)return;
  const year=parseSeasonEndYear(m.season);
  const h=mmsNum(m.homeScore),a=mmsNum(m.awayScore);
  const hasResult=h!=null&&a!=null;
  const side=(team,score,rival,role)=>`<span class="mms-score-team ${hasResult&&score>rival?'mms-winner':''}">
    <span class="mms-crest">${teamLogoHtml(team||'Equipo','xl',year)}</span><span class="mms-team-title">${mEsc(team||'Equipo')}</span>
    <span class="mms-side-label">${role}</span></span>`;
  context.innerHTML=`<span class="mms-competition">${m.matchType==='oficial'&&m.competition?compBadgeHtml(m.competition,year):'Amistoso / Pretemporada'}</span>${m.season?`<span>${mEsc(m.season)}</span>`:''}${m.round?`<span>${mEsc(m.round)}</span>`:''}`;
  titleEl.innerHTML=`${side(m.homeTeam,h,a,'Local')}<span class="mms-central-score"><span class="mms-status">${hasResult?'Resultado final':'Sin resultado'}</span><span class="mms-score-line"><span class="${hasResult&&h>a?'mms-winning-score':''}">${mmsFmt(h)}</span><span class="mms-score-separator">:</span><span class="${hasResult&&a>h?'mms-winning-score':''}">${mmsFmt(a)}</span></span></span>${side(m.awayTeam,a,h,'Visitante')}`;
  const venue=getMatchVenue(m);
  subEl.textContent=[formatDisplayDate(m.date),m.hora,venue].filter(v=>v&&v!=='—').join(' · ');
}
function formatShotCell(c,i){
  const s=mmsShot(mmsNum(c),mmsNum(i));
  if(!s)return '—';
  return `<span class="mms-shot-count">${s.c}/${s.i}</span><span class="stat-pct ${s.pct==null?'muted':''}">${s.pct==null?'—':s.pct.toFixed(0)+'%'}</span>`;
}
function calcularValoracionAprox(p) {
  const fields=['pts','ast','rob','tap','fr','t2i','t2c','t3i','t3c','tli','tlc','per','pf'];
  if(fields.some(k=>mmsNum(p[k])==null)||mmsReb(p)==null)return null;
  return mmsNum(p.pts)+mmsReb(p)+mmsNum(p.ast)+mmsNum(p.rob)+mmsNum(p.tap)+mmsNum(p.fr)
    -Math.max(0,mmsNum(p.t2i)-mmsNum(p.t2c))-Math.max(0,mmsNum(p.t3i)-mmsNum(p.t3c))
    -Math.max(0,mmsNum(p.tli)-mmsNum(p.tlc))-mmsNum(p.per)-mmsNum(p.pf);
}
function mmsLeader(players){
  const played=mmsPlayed(players);
  const val=played.filter(p=>mmsNum(p.val)!=null);
  const eligible=val.length?val:played.filter(p=>mmsNum(p.pts)!=null);
  const key=val.length?'val':'pts';
  if(!eligible.length)return null;
  return {player:eligible.reduce((best,p)=>mmsNum(p[key])>mmsNum(best[key])?p:best),key};
}
function mmsLeaderCard(team,players,year){
  const leader=mmsLeader(players);
  if(!leader)return '';
  const p=leader.player;
  const metrics=[['PTS',mmsNum(p.pts)],['REB',mmsReb(p)],['AST',mmsNum(p.ast)],['VAL',mmsNum(p.val)]];
  return `<div class="mms-leader-card">
    <div class="mms-leader-team">${teamLogoHtml(team||'Equipo','sm',year)}<span>${mEsc(team)}</span><span class="mms-leader-reason">${leader.key==='val'?'Mayor valoración':'Máximo anotador'}</span></div>
    ${mmsPlayerLink(p.name,true)}
    <div class="mms-leader-stats">${metrics.map(([label,value])=>`<div><strong>${mmsFmt(value)}</strong><small>${label}</small></div>`).join('')}</div>
  </div>`;
}
function mmsComparison(m){
  const home=mmsPlayed(m.homePlayers),away=mmsPlayed(m.awayPlayers);
  const shot=(players,key)=>mmsTeamShot(players,[key])?.pct??null;
  const rows=[
    ['Tiros de 2',shot(home,'t2'),shot(away,'t2'),true],
    ['Triples',shot(home,'t3'),shot(away,'t3'),true],
    ['Tiros libres',shot(home,'tl'),shot(away,'tl'),true],
    ['Rebotes',mmsSum(home,mmsReb),mmsSum(away,mmsReb)],
    ['Asistencias',mmsSum(home,p=>mmsNum(p.ast)),mmsSum(away,p=>mmsNum(p.ast))],
    ['Pérdidas',mmsSum(home,p=>mmsNum(p.per)),mmsSum(away,p=>mmsNum(p.per))]
  ].filter(([,h,a])=>h!=null&&a!=null);
  if(!rows.length)return '';
  const rowsHtml=rows.map(([label,h,a,pct])=>{
    const total=pct?100:Math.max(h,a,1);
    const fmt=v=>pct?v.toFixed(1).replace('.',',')+'%':mmsFmt(v);
    return `<div class="mms-compare-row">
      <div class="mms-compare-values"><strong>${fmt(h)}</strong><span>${label}</span><strong>${fmt(a)}</strong></div>
      <div class="mms-compare-track" aria-hidden="true"><span><i style="width:${Math.max(0,Math.min(100,h/total*100))}%"></i></span><span><i style="width:${Math.max(0,Math.min(100,a/total*100))}%"></i></span></div>
    </div>`;
  }).join('');
  return `<section class="mms-panel mms-comparison"><h2>Comparativa de equipos</h2>
    <div class="mms-compare-legend"><span>${teamLogoHtml(m.homeTeam||'Local','sm')} ${mEsc(m.homeTeam)}</span><span>${mEsc(m.awayTeam)} ${teamLogoHtml(m.awayTeam||'Visitante','sm')}</span></div>
    ${rowsHtml}<p class="mms-note">Suma de los registros individuales del acta.</p></section>`;
}
function renderMmsOverview(m){
  const el=document.getElementById('mms-overview');if(!el)return;
  if(_mmsEditMode){
    el.innerHTML=`<div class="br-sheet-head">
      <label>Fecha<input class="form-input" type="date" id="br-date" value="${mEsc(m.date)}"></label>
      <label>Hora de Madrid<input class="form-input" type="time" id="br-clock" value="${mEsc(m.hora)}"></label>
      <label>Jornada o fase<input class="form-input" id="br-round" maxlength="70" value="${mEsc(m.round)}"></label>
      <label>Pabellón<input class="form-input" id="br-arena" value="${mEsc(m.sede)}"></label>
      ${['home','away'].map(k=>`<label>${mEsc(m[k+'Team'])}<input type="number" min="0" max="999" class="form-input" id="br-${k}" value="${mEsc(m[k+'Score'])}"></label>`).join('')}
      <p id="br-err" role="alert"></p></div>`;return}
  const year=parseSeasonEndYear(m.season);
  const leaders=mmsLeaderCard(m.homeTeam,m.homePlayers,year)+mmsLeaderCard(m.awayTeam,m.awayPlayers,year);
  const comparison=mmsComparison(m);
  el.innerHTML=leaders||comparison?`<div class="mms-overview-grid">${leaders?`<section class="mms-panel mms-leaders"><h2>Jugadores destacados</h2><div class="mms-leader-grid">${leaders}</div></section>`:''}${comparison}</div>`:'';
}
function renderMatchStatsBody() {
  const m=_partidosCacheById[_mmsCurrentMatchId],body=document.getElementById('mms-body');
  if(!m||!body)return;
  if(!isAdmin())_mmsEditMode=false;
  const editBtn=document.getElementById('mms-edit-btn'),saveBtn=document.getElementById('mms-save-edit-btn'),cancelBtn=document.getElementById('mms-cancel-edit-btn');
  if(editBtn)editBtn.style.display=isAdmin()&&!_mmsEditMode?'':'none';
  if(saveBtn)saveBtn.style.display=_mmsEditMode?'':'none';
  if(cancelBtn)cancelBtn.style.display=_mmsEditMode?'':'none';
  const actions=document.getElementById('mms-edit-actions');if(actions)actions.hidden=!_mmsEditMode;
  renderMmsOverview(m);
  const table=side=>{
    const team=m[side+'Team'],players=m[side+'Players'];
    return _mmsEditMode?editableTeamTable(team,players,side):readonlyTeamTable(team,players,side,parseSeasonEndYear(m.season));
  };
  body.innerHTML=`<div class="mms-team-panel" id="mms-side-home">${table('home')}</div><div class="mms-team-panel" id="mms-side-away">${table('away')}</div>`;
  for(const side of ['home','away']){
    const tab=document.getElementById('mms-tab-'+side),team=m[side+'Team']|| (side==='home'?'Local':'Visitante');
    if(tab)tab.innerHTML=`${teamLogoHtml(team,'sm')}<span>${mEsc(team)}</span>`;
  }
  setMmsTab(_mmsCurrentTab||'ambos');
}
function setMmsTab(side){
  if(!['home','away','ambos'].includes(side))return;
  _mmsCurrentTab=side;
  document.querySelectorAll('#mms-tabs .mms-tab-btn').forEach(btn=>{
    const active=btn.dataset.side===side;
    btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',String(active));
  });
  const home=document.getElementById('mms-side-home'),away=document.getElementById('mms-side-away');
  if(home)home.style.display=side==='away'?'none':'';
  if(away)away.style.display=side==='home'?'none':'';
}
function mmsCellValue(c,p){
  if(c.tipo==='tc')return mmsTeamShot([p],['t2','t3']);
  if(c.tipo==='shot')return mmsShot(mmsNum(p[c.c]),mmsNum(p[c.i]));
  if(c.tipo==='reb')return mmsReb(p);
  if(c.tipo==='val')return mmsNum(p.val)??calcularValoracionAprox(p);
  if(c.key==='min')return minToDecimal(p.min);
  return mmsNum(p[c.key]);
}
function mmsCell(c,p){
  const v=mmsCellValue(c,p);
  if(c.tipo==='tc'||c.tipo==='shot')return v?formatShotCell(v.c,v.i):'—';
  if(c.key==='min')return v!=null?mEsc(p.min):'—';
  if(c.tipo==='reb'){
    const o=mmsNum(p.rebO),d=mmsNum(p.rebD);
    return v==null?'—':mmsFmt(v)+(o!=null&&d!=null?`<span class="bxt-sub"> ${o}+${d}</span>`:'');
  }
  if(c.tipo==='val'&&v!=null&&mmsNum(p.val)==null)return `<span class="val-auto" title="Valoración calculada con los datos del acta">${mmsFmt(v)}*</span>`;
  return mmsFmt(v);
}
function mmsSorted(players,side){
  const sort=mmsSortState[side],c=MMS_VIEW_COLS.find(c=>c.label===sort?.label);
  if(!c)return [...players].sort((a,b)=>Number(!!a.dnp)-Number(!!b.dnp));
  const get=p=>{const v=mmsCellValue(c,p);return typeof v==='object'?v?.pct??null:v};
  return [...players].sort((a,b)=>{
    if(!!a.dnp!==!!b.dnp)return a.dnp?1:-1;
    const x=get(a),y=get(b);
    if(x==null||y==null)return x==null?(y==null?0:1):-1;
    return (x-y)*sort.dir;
  });
}
function mmsRows(players,cols,side){
  return mmsSorted(players,side).map(p=>p.dnp?`<tr class="player-row dnp-row"><td class="col-name">${mmsPlayerLink(p.name)}</td><td colspan="${cols.length}" class="dnp-text">No jugó</td></tr>`:
    `<tr class="player-row"><td class="col-name">${mmsPlayerLink(p.name)}</td>${cols.map(c=>`<td class="${c.destacar?'highlight-stat':''} ${c.label==='PTS'?'mms-points':''}">${mmsCell(c,p)}</td>`).join('')}</tr>`).join('');
}
function mmsTotal(c,players){
  if(c.tipo==='tc'||c.tipo==='shot'){
    const v=mmsTeamShot(players,c.tipo==='tc'?['t2','t3']:[c.c.slice(0,-1)]);
    return v?formatShotCell(v.c,v.i):'—';
  }
  const total=mmsSum(players,p=>mmsCellValue(c,p));
  if(total!=null&&c.key==='min'){const sec=Math.round(total*60);return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')}
  return mmsFmt(total);
}
const compactActa=matchMedia('(max-width: 768px)');
compactActa.addEventListener('change',()=>{
 if(!_mmsEditMode&&_partidosCacheById[_mmsCurrentMatchId]&&document.getElementById('modal-match-stats').classList.contains('active'))renderMatchStatsBody();
});
function compactPlayers(players,cols,side){
 const main=['MIN','PTS','REB','AST','VAL'];
 const extras=cols.filter(c=>!main.includes(c.label)||c.label==='REB'&&players.some(p=>p.rebO!=null&&p.rebD!=null));
 const grid=(p,total=false)=>(total?cols:extras).map(c=>`<span class="mini-stat ${c.label==='PTS'?'mini-pts':''}"><small>${c.label}</small><strong>${total?mmsTotal(c,p):mmsCell(c,p)}</strong></span>`).join('');
 const rows=mmsSorted(players,side).map(p=>{
  const head=`<div class="mini-person">${mmsPlayerLink(p.name)}${p.dnp?'<small>No jugó</small>':''}</div>`;
  if(p.dnp)return '<div class="mini-row">'+head+'</div>';
  const brief=main.map(label=>{
   const c=cols.find(col=>col.label===label);
   return c?`<span class="mini-stat ${label==='PTS'?'mini-pts':''}"><small>${label}</small><strong>${label==='REB'?mmsFmt(mmsCellValue(c,p)):mmsCell(c,p)}</strong></span>`:'';
  }).join('');
  if(!extras.length)return `<div class="mini-row">${head}<div class="mini-brief">${brief}</div></div>`;
  return `<div class="mini-row">${head}<details><summary aria-label="Estadísticas de ${mEsc(p.name)}">${brief||'Estadísticas'}</summary><div class="mini-grid">${grid(p)}</div></details></div>`;
 }).join('');
 return rows+`<details class="mini-total"><summary>Total jugadores</summary><div class="mini-grid">${grid(mmsPlayed(players),true)}</div></details>`;
}
function compactTable(all,cols,side){
 const sort=mmsSortState[side];
 return `<label class="mini-sort">Ordenar por<select onchange="changeMiniOrder(this,'${side}')"><option value="">Acta original</option>${cols.map(c=>[-1,1].map(dir=>`<option value="${c.label}|${dir}" ${sort?.label===c.label&&dir===sort.dir?'selected':''}>${c.label} ${dir===1?'↑':'↓'}</option>`).join('')).join('')}</select></label><div class="mini-players">${compactPlayers(all,cols,side)}</div><p class="mms-note">* Valoración calculada · — Sin dato</p>`;
}
function changeMiniOrder(el,side){
 const [label,dir]=el.value.split('|');
 mmsSortState[side]=label?{label,dir:Number(dir)}:null;
 const all=_partidosCacheById[_mmsCurrentMatchId][side+'Players']||[];
 const cols=MMS_VIEW_COLS.filter(c=>mmsPlayed(all).some(p=>mmsCellValue(c,p)!=null));
 el.closest('.mms-team-panel').querySelector('.mini-players').innerHTML=compactPlayers(all,cols,side);
}

function readonlyTeamTable(teamName,players,side,year){
  const all=players||[],played=mmsPlayed(all);
  const activeCols=MMS_VIEW_COLS.filter(c=>played.some(p=>mmsCellValue(c,p)!=null));
  const header=`<div class="mms-team-table-head">${teamLogoHtml(teamName||'Equipo','lg',year)}<div><h3>${mEsc(teamName||'Equipo')}</h3><span>${played.length} jugadores con participación</span></div><span class="mms-table-score">${mmsFmt(mmsNum(_partidosCacheById[_mmsCurrentMatchId]?.[side+'Score']))} <small>PTS</small></span></div>`;
  if(!activeCols.length)return header+`<p class="mms-empty">Sin estadísticas detalladas registradas.</p>`+(all.length?`<div class="mms-no-stats-players">${all.map(p=>`<div>${mmsPlayerLink(p.name)}<span>${p.dnp?'No jugó':'Sin datos'}</span></div>`).join('')}</div>`:'');
  if(compactActa.matches)return header+compactTable(all,activeCols,side);
  const sort=mmsSortState[side];
  return `${header}<div class="mms-table-scroll" tabindex="0" role="region" aria-label="Tabla de ${mEsc(teamName)}"><table class="boxscore-table mms-table">
      <thead><tr><th class="col-name" scope="col">Jugador</th>${activeCols.map(c=>`<th scope="col" data-col="${c.label}" aria-sort="${sort?.label===c.label?(sort.dir===1?'ascending':'descending'):'none'}"><button type="button" onclick="mmsSortTable('${side}','${c.label}')" title="Ordenar por ${c.label}">${c.label}<span aria-hidden="true">${sort?.label===c.label?(sort.dir===1?' ↑':' ↓'):' ↕'}</span></button></th>`).join('')}</tr></thead>
      <tbody>${mmsRows(all,activeCols,side)}</tbody>
      <tfoot><tr><th class="col-name" scope="row">Total jugadores</th>${activeCols.map(c=>`<td>${mmsTotal(c,played)}</td>`).join('')}</tr></tfoot>
    </table></div><p class="mms-note mms-table-note">— dato sin registrar · * valoración calculada, si procede.</p>`;
}
function mmsSortTable(side,label){
  if(_mmsEditMode||!['home','away'].includes(side)||!MMS_VIEW_COLS.some(c=>c.label===label))return;
  const m=_partidosCacheById[_mmsCurrentMatchId],root=document.getElementById('mms-side-'+side);
  if(!m||!root)return;
  const prev=mmsSortState[side];mmsSortState[side]={label,dir:prev?.label===label?-prev.dir:-1};
  const table=root.querySelector('.mms-table');if(!table)return;
  const cols=[...table.querySelectorAll('th[data-col]')].map(th=>MMS_VIEW_COLS.find(c=>c.label===th.dataset.col));
  table.tBodies[0].innerHTML=mmsRows(m[side+'Players']||[],cols,side);
  table.querySelectorAll('th[data-col]').forEach(th=>{
    const active=th.dataset.col===label,dir=mmsSortState[side].dir;
    th.setAttribute('aria-sort',active?(dir===1?'ascending':'descending'):'none');
    th.querySelector('button span').textContent=active?(dir===1?' ↑':' ↓'):' ↕';
  });
}
readyFeatures.add('actas');
