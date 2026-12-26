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
            <span class="match-kind-badge ${isOficial ? 'oficial' : 'amistoso'}">${kindLabel}</span>
            <span style="font-size:11px; color:var(--text-sub);">${formatDisplayDate(m.date)}${m.hora ? ' · ' + m.hora : ''}</span>
            ${venue ? `<span style="font-size:11px; color:var(--text-sub);">🏟 ${venue}</span>` : ''}
          </div>
          <div style="display:flex; align-items:center; gap:6px; font-size:13px; font-weight:600; color:var(--text-main); overflow:hidden;">
            ${teamLogoHtml(m.homeTeam, 'sm')}
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${m.homeTeam}</span>
            <span style="color:var(--text-sub); font-weight:400; flex-shrink:0;">vs</span>
            ${teamLogoHtml(m.awayTeam, 'sm')}
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${m.awayTeam}</span>
          </div>
        </div>
        <span class="podio-val" style="background:var(--bg-card); color:var(--text-main); border:1px solid var(--border); font-size:13px; flex-shrink:0;">${m.homeScore ?? '-'}&nbsp;-&nbsp;${m.awayScore ?? '-'}</span>
        <button class="card-action-btn edit admin-only-tab" style="flex-shrink:0;" title="Editar partido" onclick="event.stopPropagation(); openEditMatchModal('${m.id}')">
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

function openEditMatchModal(matchId) {
  if (!isAdmin()) return;
  const m = _partidosCacheById[matchId];
  if (!m) return;
  if(m.elSource)return showToast('Para corregir este partido, elimínalo y vuelve a importar el acta de Euroliga.');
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
  if (!confirm(m?.elSource ? `¿Eliminar el partido ${label} y sus estadísticas individuales de Euroliga?` : `¿Eliminar el partido "${label}"?\n\nEsto solo borra su ficha del listado de Partidos (el acta con las estadísticas detalladas, si se importó, no se toca). Esta acción no se puede deshacer.`)) return;
  try {
    const { doc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    if(m?.elSource){
      await loadFeature('estadisticas');
      await elImport.remove(matchId,m);
    }else await deleteDoc(doc(db, 'partidos_recientes', matchId));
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
          <span class="match-kind-badge ${isOficial ? 'oficial' : 'amistoso'}">${kindLabel}</span>
          <span>${formatDisplayDate(m.date)}</span>
        </div>
        <div class="partido-ticker-row">
          <div class="partido-ticker-team">${teamLogoHtml(m.homeTeam, 'sm')} <span>${m.homeTeam}</span></div>
          <div class="partido-ticker-score">${m.homeScore ?? '-'}&nbsp;-&nbsp;${m.awayScore ?? '-'}</div>
        </div>
        <div class="partido-ticker-row">
          <div class="partido-ticker-team">${teamLogoHtml(m.awayTeam, 'sm')} <span>${m.awayTeam}</span></div>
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

function viewMatchStats(matchId) {
  const m = _partidosCacheById[matchId];
  if (!m) return;
  _mmsCurrentMatchId = matchId;
  _mmsEditMode = false;
  _mmsCurrentTab = 'ambos';
  renderMatchStatsHeader(m);
  renderMatchStatsBody();
  openModal('modal-match-stats');
  // Asocia esta vista a un hash en la URL para que el botón "Atrás" del
  // móvil o del navegador la cierre de forma natural, como una pantalla más.
  navPush({ type: 'partido', id: matchId });
}

function renderMatchStatsHeader(m) {
  const titleEl = document.getElementById('mms-title');
  const subEl = document.getElementById('mms-sub');
  if (!titleEl || !subEl) return;
  // Escudos junto a cada nombre en el marcador de cabecera.
  titleEl.innerHTML = `
    <span class="mms-title-team">${teamLogoHtml(m.homeTeam, 'sm')}<span>${m.homeTeam}</span></span>
    <span class="mms-title-score">${m.homeScore ?? '-'}&nbsp;-&nbsp;${m.awayScore ?? '-'}</span>
    <span class="mms-title-team">${teamLogoHtml(m.awayTeam, 'sm')}<span>${m.awayTeam}</span></span>
  `;
  const venue = getMatchVenue(m);
  subEl.textContent = `${formatDisplayDate(m.date)}${m.hora ? ' · ' + m.hora : ''} · ${m.matchType === 'oficial' ? (m.competition || 'Competición oficial') : 'Amistoso / Pretemporada'}${venue ? ' · 🏟 ' + venue : ''}`;
}

function formatShotCell(c, i) {
  c = c || 0; i = i || 0;
  if (i === 0) return `${c}/${i} <span class="stat-pct muted">(0.0%)</span>`;
  return `${c}/${i} <span class="stat-pct">(${((c / i) * 100).toFixed(1)}%)</span>`;
}

function calcularValoracionAprox(p) {
  const pts = p.pts || 0;
  const reb = p.reb != null ? p.reb : ((p.rebO || 0) + (p.rebD || 0));
  const ast = p.ast || 0;
  const rob = p.rob || 0;
  const tap = p.tap || 0;
  const fr = p.fr || 0;
  const fallosT2 = Math.max(0, (p.t2i || 0) - (p.t2c || 0));
  const fallosT3 = Math.max(0, (p.t3i || 0) - (p.t3c || 0));
  const fallosTL = Math.max(0, (p.tli || 0) - (p.tlc || 0));
  const per = p.per || 0;
  const pf = p.pf || 0;
  return (pts + reb + ast + rob + tap + fr) - (fallosT2 + fallosT3 + fallosTL + per + pf);
}

function renderMatchStatsBody() {
  const m = _partidosCacheById[_mmsCurrentMatchId];
  const bodyEl = document.getElementById('mms-body');
  if (!m || !bodyEl) return;

  const editBtn = document.getElementById('mms-edit-btn');
  const saveBtn = document.getElementById('mms-save-edit-btn');
  const cancelBtn = document.getElementById('mms-cancel-edit-btn');
  const showEdit = isAdmin() && !_mmsEditMode;
  if (editBtn) editBtn.style.display = isAdmin() ? (showEdit ? '' : 'none') : 'none';
  if (saveBtn) saveBtn.style.display = _mmsEditMode ? '' : 'none';
  if (cancelBtn) cancelBtn.style.display = _mmsEditMode ? '' : 'none';

  const table = (side) => {
    const teamName = side === 'home' ? m.homeTeam : m.awayTeam;
    const players = side === 'home' ? m.homePlayers : m.awayPlayers;
    return _mmsEditMode ? editableTeamTable(teamName, players, side) : readonlyTeamTable(teamName, players);
  };
  bodyEl.innerHTML = `<div id="mms-side-home">${table('home')}</div><div id="mms-side-away">${table('away')}</div>`;

  // Pestañas Local / Visitante / Ambos: nombres de los botones y estado
  // actual (por defecto "ambos", igual que se veía antes de tener pestañas).
  const tabHome = document.getElementById('mms-tab-home');
  const tabAway = document.getElementById('mms-tab-away');
  if (tabHome) tabHome.innerHTML = `${teamLogoHtml(m.homeTeam, 'sm')}<span>${m.homeTeam || 'Local'}</span>`;
  if (tabAway) tabAway.innerHTML = `${teamLogoHtml(m.awayTeam, 'sm')}<span>${m.awayTeam || 'Visitante'}</span>`;
  setMmsTab(_mmsCurrentTab || 'ambos');
}

function setMmsTab(side) {
  _mmsCurrentTab = side;
  document.querySelectorAll('#mms-tabs .mms-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.side === side);
  });
  const home = document.getElementById('mms-side-home');
  const away = document.getElementById('mms-side-away');
  if (home) home.style.display = (side === 'home' || side === 'ambos') ? '' : 'none';
  if (away) away.style.display = (side === 'away' || side === 'ambos') ? '' : 'none';
}

function readonlyTeamTable(teamName, players) {
  const allPlayers = players || [];
  const activeCols = MMS_VIEW_COLS.filter(c => {
    const hasAny = (pred) => allPlayers.some(p => !p.dnp && pred(p));
    if (c.tipo === 'tc') return hasAny(p => p.t2c != null || p.t2i != null || p.t3c != null || p.t3i != null);
    if (c.tipo === 'shot') return hasAny(p => p[c.c] != null || p[c.i] != null);
    if (c.tipo === 'reb') return hasAny(p => p.reb != null || p.rebO != null || p.rebD != null);
    if (c.tipo === 'val') return true; // si falta en el acta, se calcula solo
    return hasAny(p => p[c.key] != null);
  });
  if (!activeCols.length) {
    return `<div class="empty" style="padding:0.75rem; margin-bottom:14px;">Sin estadísticas detalladas para ${teamName}</div>`;
  }
  const cell = (col, p) => {
    if (p.dnp) return '';
    if (col.tipo === 'tc') {
      if (p.t2c == null && p.t2i == null && p.t3c == null && p.t3i == null) return '—';
      return formatShotCell((p.t2c || 0) + (p.t3c || 0), (p.t2i || 0) + (p.t3i || 0));
    }
    if (col.tipo === 'shot') {
      const c = p[col.c], i = p[col.i];
      if (c == null && i == null) return '—';
      return formatShotCell(c, i);
    }
    if (col.tipo === 'reb') {
      if (p.rebO == null && p.rebD == null) return p.reb ?? '—';
      return `${p.reb ?? ((p.rebO || 0) + (p.rebD || 0))} <span class="bxt-sub">(${p.rebO ?? '-'}+${p.rebD ?? '-'})</span>`;
    }
    if (col.tipo === 'val') {
      if (p.val != null) return p.val;
      return `<span class="val-auto" title="Valoración calculada automáticamente: no venía en el acta">${calcularValoracionAprox(p)}&nbsp;*</span>`;
    }
    const v = p[col.key];
    return v == null ? '—' : v;
  };
  return `
    <div class="team-header-table">
      ${teamLogoHtml(teamName, 'sm')}
      <h4 style="margin:0; font-size:14px; color:var(--text-main);">${teamName}</h4>
    </div>
    <div class="table-responsive">
      <table class="boxscore-table">
        <thead>
          <tr>
            <th class="col-name">Jugador</th>
            ${activeCols.map(c => `<th>${c.label}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${allPlayers.map(p => {
            const safeName = (p.name || '').replace(/'/g, "\\'");
            const nameHtml = `<span class="mms-player-link" onclick="closeModal('modal-match-stats', true); showPlayerPage('${safeName}')" title="Ver ficha del jugador">${p.name}</span>`;
            return p.dnp ? `
              <tr class="player-row dnp-row">
                <td class="col-name">${nameHtml} <span class="dnp-tag">(DNP)</span></td>
                <td colspan="${activeCols.length}" class="dnp-text">No jugó</td>
              </tr>` : `
              <tr class="player-row">
                <td class="col-name">${nameHtml}</td>
                ${activeCols.map(c => `<td class="${c.destacar ? 'highlight-stat' : ''}">${cell(c, p)}</td>`).join('')}
              </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
}

readyFeatures.add('actas');
