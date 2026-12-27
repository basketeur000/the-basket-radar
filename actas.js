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
          <div style="display:flex; align-items:center; gap:6px; font-size:13px; font-weight:600; color:var(--text-main); overflow:hidden;">
            ${teamLogoHtml(m.homeTeam, 'sm')}
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${mEsc(m.homeTeam)}</span>
            <span style="color:var(--text-sub); font-weight:400; flex-shrink:0;">vs</span>
            ${teamLogoHtml(m.awayTeam, 'sm')}
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${mEsc(m.awayTeam)}</span>
          </div>
        </div>
        <span class="podio-val" style="background:var(--bg-card); color:var(--text-main); border:1px solid var(--border); font-size:13px; flex-shrink:0;">${m.homeScore ?? '-'}&nbsp;-&nbsp;${m.awayScore ?? '-'}</span>
        ${isAdmin()?`<button class="br-edit admin-only-tab" onclick="event.stopPropagation();editSheet('${m.id}')">Editar acta</button>`:''}
        <button ${m.elSource?'hidden':''} class="card-action-btn edit admin-only-tab" style="flex-shrink:0;" title="Editar partido" onclick="event.stopPropagation(); openEditMatchModal('${m.id}')">
          <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
        </button>
        <button class="card-action-btn del admin-only-tab" style="flex-shrink:0;" title="Eliminar partido" onclick="event.stopPropagation(); deleteMatch('${m.id}')">
          <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"></path></svg>
        </button>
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

async function deleteMatch(matchId) {
  if (!isAdmin() || !isFirebaseInitialized || !db) return;
  const m = _partidosCacheById[matchId];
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

async function loadLatestMatches() {
  const grid = document.getElementById('inicio-partidos');
  const tickerContainer = document.getElementById('inicio-partidos-ticker');
  if (!grid && !tickerContainer) return;
  if (!isFirebaseInitialized || !db) { if (grid) grid.innerHTML = ''; if (tickerContainer) tickerContainer.innerHTML = ''; return; }
  try {
    const { collection, query, orderBy, limit, getDocs } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const q = query(collection(db, 'partidos_recientes'), orderBy('date', 'desc'), limit(5));
    const snap = await getDocs(q);
    const matches = [];
    snap.forEach(d => { const m = { id: d.id, ...d.data() }; matches.push(m); _partidosCacheById[m.id] = m; });

    renderPartidosTicker(matches);

    if (!grid) return;
    if (!matches.length) {
      grid.innerHTML = '<div class="empty" style="padding:1rem;">Aún no hay partidos importados. Sube un acta desde Admin → Importar Acta.</div>';
      return;
    }

    grid.innerHTML = matches.map(renderPartidoRow).join('');
  } catch (e) {
    console.error('No se pudieron cargar los últimos partidos:', e);
    if (grid) grid.innerHTML = '<div class="empty" style="padding:1rem;">Error cargando los últimos partidos.</div>';
    if (tickerContainer) tickerContainer.innerHTML = '';
  }
}

function renderPartidosTicker(matches) {
  const container = document.getElementById('inicio-partidos-ticker');
  if (!container) return;
  if (!matches || !matches.length) { container.innerHTML = ''; return; }

  const buildTickerCard = m => {
    const isOficial = m.matchType === 'oficial';
    const kindLabel = isOficial ? (m.competition || 'Oficial') : 'Amistoso';
    return `
      <div class="partido-ticker-card" onclick="viewMatchStats('${m.id}')">
        <div class="partido-ticker-meta">
          <span class="match-kind-badge ${isOficial ? 'oficial' : 'amistoso'}">${isOficial?compLogoHtml(m.competition,"sm"):""}${mEsc(kindLabel)}</span>
          <span>${formatDisplayDate(m.date)}</span>
        </div>
        <div class="partido-ticker-row">
          <div class="partido-ticker-team">${teamLogoHtml(m.homeTeam, 'sm')} <span>${mEsc(m.homeTeam)}</span></div>
          <div class="partido-ticker-score">${m.homeScore ?? '-'}&nbsp;-&nbsp;${m.awayScore ?? '-'}</div>
        </div>
        <div class="partido-ticker-row">
          <div class="partido-ticker-team">${teamLogoHtml(m.awayTeam, 'sm')} <span>${mEsc(m.awayTeam)}</span></div>
        </div>
      </div>
    `;
  };

  // Igual que el ticker de Fichajes Estrella: duplicamos las tarjetas para
  // que el scroll infinito (--estrella-count) no se note al reiniciar.
  const tickerHtml = matches.map(buildTickerCard).join('') + matches.map(buildTickerCard).join('');

  container.innerHTML = `
    <div class="dash-widget-title" style="font-size:13px; color:var(--brand-blue); display:flex; align-items:center; gap:6px; margin-bottom:10px;">
      <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><path d="M12 6v6l4 2"></path></svg>
      PARTIDOS RECIENTES
    </div>
    <div class="estrella-ticker-wrap">
      <div class="estrella-ticker-track" style="--estrella-count:${matches.length};">
        ${tickerHtml}
      </div>
    </div>
  `;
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

async function loadAllPartidosIfNeeded(force) {
  if (_allPartidosCache && !force) { renderPartidosView(); return; }
  const listEl = document.getElementById('partidos-list');
  if (listEl) listEl.innerHTML = '<div class="empty">Cargando partidos…</div>';
  if (!isFirebaseInitialized || !db) { if(listEl) listEl.textContent='Partidos sin conexión.'; return; }
  try {
    const { collection, query, orderBy, limit, getDocs } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    // orderBy('date','desc') ya nos trae lo más reciente primero desde
    // Firestore; el desempate fino por hora dentro del mismo día se hace
    // luego en renderPartidosView, en memoria.
    const q = query(collection(db, 'partidos_recientes'), orderBy('date', 'desc'), limit(30));
    const snap = await getDocs(q);
    const arr = [];
    snap.forEach(d => { const m = { id: d.id, ...d.data() }; arr.push(m); _partidosCacheById[m.id] = m; });
    _allPartidosCache = arr;
    matchCursor=snap.docs.at(-1); moreMatches=snap.docs.length===30;
  } catch (e) {
    console.error('No se pudieron cargar los partidos:', e);
    _allPartidosCache = null;
    if(listEl) listEl.textContent='Error de conexión. Vuelve a abrir Partidos para reintentar.'; return;
  }
  renderPartidosView();
}

function renderPartidosView() {
  if (!_allPartidosCache) { loadAllPartidosIfNeeded(); return; }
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

  const countEl = document.getElementById('partidos-count');
  if (countEl) countEl.textContent = list.length+' de '+_allPartidosCache.length+' cargados';
  document.getElementById('more-matches').hidden=!moreMatches;

  const el = document.getElementById('partidos-list');
  if (!el) return;
  if (!list.length) { el.innerHTML = '<div class="empty">No hay partidos que coincidan con la búsqueda.</div>'; return; }

  const toShow = list.slice(0, window.partidosLimit); // Paginación
  let html = toShow.map(renderPartidoRow).join('');
  if (list.length > window.partidosLimit) {
    html += `<button class="load-more-btn" style="margin:10px auto 0; width:auto; padding:0 20px;" onclick="window.partidosLimit += 20; renderPartidosView()">
      ⬇ Cargar más partidos (${list.length - window.partidosLimit} restantes)
    </button>`;
  }
  el.innerHTML = html;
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
function readonlyTeamTable(teamName,players,side,year){
  const all=players||[],played=mmsPlayed(all);
  const activeCols=MMS_VIEW_COLS.filter(c=>played.some(p=>mmsCellValue(c,p)!=null));
  const header=`<div class="mms-team-table-head">${teamLogoHtml(teamName||'Equipo','lg',year)}<div><h3>${mEsc(teamName||'Equipo')}</h3><span>${played.length} jugadores con participación</span></div><span class="mms-table-score">${mmsFmt(mmsNum(_partidosCacheById[_mmsCurrentMatchId]?.[side+'Score']))} <small>PTS</small></span></div>`;
  if(!activeCols.length)return header+`<p class="mms-empty">Sin estadísticas detalladas registradas.</p>`+(all.length?`<div class="mms-no-stats-players">${all.map(p=>`<div>${mmsPlayerLink(p.name)}<span>${p.dnp?'No jugó':'Sin datos'}</span></div>`).join('')}</div>`:'');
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
