let relatedVersion=0;
function getPlayerSalaryAtTeam(playerName, team, seasonEndYear) {
  // El salario que se escribe en un movimiento (Alta/Traspaso/Cesión/Renovación)
  // es SIEMPRE el nuevo contrato en el equipo DESTINO, nunca lo que cobraba en
  // el equipo de origen. Antes se aceptaba también m.origen === team, lo que
  // hacía que, p.ej., un Alta "Gonzaga → Valencia Basket" con salario 1.5M
  // apareciera como si esos 1.5M los hubiera cobrado en Gonzaga, cuando en
  // realidad son el salario pactado en Valencia para la temporada siguiente.
  let relevant = movements
    .filter(m => !m.cancelado && m.jugador.toLowerCase() === playerName.toLowerCase() && m.salario && m.destino === team);

  if (typeof seasonEndYear === 'number') {
    // El movimiento marca el salario de la temporada que EMPIEZA el año del
    // movimiento (ver upsertCareerFromMovement), así que su temporada de fin
    // es movementYear(mov) + 1. Solo cuenta si coincide exactamente.
    relevant = relevant.filter(m => movementYear(m) + 1 === seasonEndYear);
  }
  relevant = relevant.sort((a, b) => new Date(b.fecha || 0) - new Date(a.fecha || 0));
  if (relevant.length) return relevant[0].salario;

  const stints = getPlayerCareerWithIds(playerName);
  const stint = [...stints].reverse().find(s => s.team === team);
  if (!stint) return null;

  if (typeof seasonEndYear === 'number') {
    if (stint.salarios) {
      const y = seasonEndYear;
      return stint.salarios[`${y - 1}-${y}`] || stint.salarios[`${y - 1}/${y}`] || stint.salarios[String(y)] ||
        // "General" es un salario único que el usuario ha marcado a propósito
        // como válido para toda la etapa (sin desglosar por temporada), así
        // que sí es correcto mostrarlo para cualquier temporada dentro de esa
        // etapa. Lo que NO se hace es coger el importe de OTRA temporada
        // distinta con año propio ya indicado.
        stint.salarios['General'] || null;
    }
    return stint.salario || null;
  }

  if (stint.salarios) {
    const entries = Object.entries(stint.salarios);
    if (entries.length) {
      entries.sort((a, b) => parseSeasonYear(b[0]) - parseSeasonYear(a[0]));
      return entries[0][1];
    }
  }
  if (stint.salario) return stint.salario;
  return null;
}

function populateEqpSeasonSelect(team) {
  const sel = document.getElementById('eqp-season-select');
  const years = new Set();
  Object.values(getCareerData()).forEach(stints => (stints || []).forEach(s => {
    if (s.team !== team) return;
    const from = s.from || null, to = s.to || (new Date().getFullYear() + 1);
    if (from) for (let y = from; y <= to; y++) years.add(y);
  }));
  const sorted = Array.from(years).sort((a, b) => b - a);
  let opts = '<option value="">Temporada actual</option>';
  sorted.forEach(y => { opts += `<option value="${y}">${seasonEndYearToLabel(y)}</option>`; });
  sel.innerHTML = opts;
  sel.value = eqpSeasonYear || '';
}

function onEqpSeasonChange() {
  const sel = document.getElementById('eqp-season-select');
  eqpSeasonYear = sel.value ? parseInt(sel.value, 10) : null;
  navUpdatePage({season:eqpSeasonYear});
  renderTeamPage(currentEqpTeam);
}

function renderTeamPage(team) {
  const tinfo = TEAM_INFO[team.toLowerCase()] || {};
  const comps = eqpSeasonYear ? getTeamCompsForYear(team,eqpSeasonYear) : TEAM_COMPETITIONS[team] || [];
  const isHistorical = !!eqpSeasonYear;
  const rosterRaw = isHistorical ? getHistoricalRoster(team, eqpSeasonYear) : (ROSTERS[team] || []);
  const players = sortPlayersByPosition(rosterRaw.filter(p => !(p.c && p.c.startsWith('DT')) && !p.isCoach));
  const coach = rosterRaw.find(p => (p.c && p.c.startsWith('DT')) || p.isCoach);
  // Si estamos viendo una temporada histórica, la edad de cada jugador se
  // calcula A FECHA DE ESA TEMPORADA (mitad de temporada, 31 de diciembre
  // del año de inicio), no con la fecha de hoy. Así un jugador de la
  // temporada 2010-11 no sale con su edad actual, sino con la que tenía
  // entonces.
  const seasonRefDate = isHistorical ? `${eqpSeasonYear - 1}-12-31` : null;

  // ── CABECERA ──
  document.getElementById('eqp-header').innerHTML = `
    <button class="pj-back" onclick="navBack()">← Volver</button>
    <div class="pj-hero">
      <div class="pj-hero-photo pj-hero-logo">${teamLogoHtml(team, 'xl', eqpSeasonYear || undefined)}</div>
      <div class="pj-hero-info">
        <div class="pj-hero-flags">${tinfo.pais ? `<span class="pj-flag">${flagEmoji(tinfo.pais)} ${tinfo.pais}</span>` : ''}${tinfo.ciudad ? `<span class="pj-flag">${radarIcon('location')} ${mEsc(tinfo.ciudad)}</span>` : ''}</div>
        <h1 class="pj-hero-name">${getTeamNameForYear(team,eqpSeasonYear)}</h1>
        <div class="pj-hero-sub">
          ${tinfo.pabellon ? `<span>🏟 ${tinfo.pabellon}</span>` : ''}
          ${tinfo.capacidad ? `<span>👥 ${Number(tinfo.capacidad).toLocaleString('es-ES')} asientos</span>` : ''}
          ${tinfo.fundacion ? `<span>Fundado en ${tinfo.fundacion}</span>` : ''}
          ${tinfo.colores ? `<span>🎨 ${tinfo.colores}</span>` : ''}
        </div>
        <div class="pj-hero-team">
          ${coach ? `<span>Entrenador <strong style="cursor:pointer;color:var(--c-blue)" onclick="closeTeamPage(); showPlayerPage('${coach.n.replace(/'/g,"\\'")}')">${coach.n}</strong></span>` : ''}
          ${tinfo.presidente ? `<span style="margin-left:10px;">🎖 Presidente: <strong>${tinfo.presidente}</strong></span>` : ''}
        </div>
        <div class="pj-hero-contract">
          ${comps.map(c => compBadgeHtml(c, eqpSeasonYear || null)).join('')}
          ${tinfo.web ? `<a class="pj-badge" href="${tinfo.web}" target="_blank" rel="noopener">${radarIcon('globe')} Web oficial</a>` : ''}
        </div>
      </div>
      <div class="pj-hero-actions">
        ${favButton('equipo',team)}
        <button class="pj-share-btn" onclick="copyTeamLink('${team.replace(/'/g,"\\'")}')" title="Copiar enlace"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 14l4-4M7 11l-2 2a4 4 0 006 6l3-3M17 13l2-2a4 4 0 00-6-6l-3 3"/></svg>Compartir</button>
        <button class="btn-secondary admin-only-tab" onclick="editTeamFromTeamPage('${team.replace(/'/g,"\\'")}')" title="Editar equipo">✏️ Editar</button>
      </div>
    </div>`;

  // ── TARJETAS RÁPIDAS ──
  const ages = players.map(p => calcAge((getPlayerInfo(p.n) || {}).fechaNacimiento, seasonRefDate)).filter(Boolean);
  const heights = players.map(p => parseFloat((getPlayerInfo(p.n) || {}).altura)).filter(v => !isNaN(v));
  const playerPay=new Map();
  if(isPremiumUser()){
    for(const p of players)playerPay.set(p.n,getPlayerSalaryAtTeam(p.n,team,eqpSeasonYear||undefined));
  }
  const salaries=Array.from(playerPay.values(),_parseSalary).filter(v=>v>0);
  const totalSalary = salaries.reduce((a, b) => a + b, 0);
  const expiryYear=eqpSeasonYear || getCurrentSeasonEndYear();
  const expiring = players.filter(p => p.c && p.c.includes(String(expiryYear))).length;
  const teamRumorsCount = rumors.filter(r => r.origen === team || r.destino === team).length;
  const teamMovsCount = eqpTeamMovements(team).length;

  document.getElementById('eqp-quickstats').innerHTML = `
    <div class="pj-qs-card"><div class="pj-qs-n">${players.length}</div><div class="pj-qs-l">Plantilla</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${ages.length ? (ages.reduce((a,b)=>a+b,0)/ages.length).toFixed(1) : '—'}</div><div class="pj-qs-l">Edad media</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${heights.length ? Math.round(heights.reduce((a,b)=>a+b,0)/heights.length) : '—'}</div><div class="pj-qs-l">Altura media (cm)</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n" style="color:var(--brand-ink)">${totalSalary ? maskSalary(_formatSalary(totalSalary)) : '—'}</div><div class="pj-qs-l">Salario total</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n" style="color:var(--brand-purple)">${expiring}</div><div class="pj-qs-l">Contratos que vencen en ${expiryYear}</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n" style="color:var(--brand-purple)">${teamRumorsCount}</div><div class="pj-qs-l">Rumores activos</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${teamMovsCount}</div><div class="pj-qs-l">Movimientos</div></div>
  `;

  // ── PLANTILLA (tarjetas) + selector de temporada ──
  const crest=document.querySelector('#eqp-header .pj-hero-logo img');
  if(crest){
    const wash=crest.cloneNode(false);
    wash.className='club-wash';wash.alt='';wash.removeAttribute('onerror');wash.removeAttribute('id');
    crest.closest('.pj-hero').prepend(wash);
  }
  populateEqpSeasonSelect(team);
  document.getElementById('eqp-coach').replaceChildren();
  const roleGroup=p=>{
    const pos=(getPlayerInfo(p.n).posicion||'').toLowerCase();
    return /base|^pg/.test(pos)?0:/ala.p[ií]vot|p[ií]vot|^pf|^c$/.test(pos)?2:/escolta|alero|^sg|^sf/.test(pos)?1:3;
  };
  const orderedRoster=players.slice().sort((a,b)=>roleGroup(a)-roleGroup(b));
  const ini = s => s.split(' ').slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
  document.getElementById('eqp-roster').innerHTML = players.length ? orderedRoster.map((p,i) => {
    const group=roleGroup(p), heading=(!i||roleGroup(orderedRoster[i-1])!==group)&&orderedRoster.some(q=>roleGroup(q)!==3)?'<h3 class="unit-title">'+['Bases','Escoltas y aleros','Ala-pívots y pívots','Otros jugadores'][group]+'</h3>':'';
    const pinfo = getPlayerInfo(p.n);
    const age = calcAge(pinfo.fechaNacimiento, seasonRefDate);
    const sal = playerPay.get(p.n);
    const avatarHtml = pinfo.foto
      ? `<img loading="lazy" decoding="async" ${photoSrc(pinfo.foto)} alt="${p.n}" onerror="if(this.parentElement)this.parentElement.textContent='${ini(p.n)}';" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;">`
      : ini(p.n);
    return heading+`<a class="eqp-player-card" href="${navPageUrl({type:'jugador',id:p.n})}" onclick="return followPlayer(event,this)">
      <div class="eqp-player-photo">${avatarHtml}</div>
      <div class="eqp-player-name">${p.n}</div>
      <div class="eqp-player-meta">${[p.dorsal!=null&&p.dorsal!==''?'#'+mEsc(String(p.dorsal)):'',pinfo.posicion,age?age+' años':''].filter(Boolean).join(' · ')}</div>
      <div class="eqp-player-meta">${pinfo.nacionalidad ? flagEmoji(pinfo.nacionalidad) + ' ' + pinfo.nacionalidad : ''}</div>
      <div class="eqp-player-contract">${p.c && p.c !== '—' ? p.c : ''}</div>
      ${sal ? `<div class="eqp-player-salary">${maskSalary(sal)}</div>` : ''}
    </a>`;
  }).join('') : '<div class="pp-empty">Sin jugadores registrados en esta temporada.</div>';

  // ── MOVIMIENTOS (vista de club: entradas | salidas, con filtros) ──
  window._eqpMov = { team, filter: 'all', season: 'all', exIn: false, exOut: false };
  renderEqpMovements();

  // ── RUMORES (ordenados por importancia = fiabilidad) ──
  const fiabOrder = { 'Alta': 0, 'Media': 1, 'Baja': 2 };
  const teamRumors = rumors.filter(r => r.origen === team || r.destino === team)
    .sort((a, b) => (fiabOrder[a.fiabilidad] ?? 3) - (fiabOrder[b.fiabilidad] ?? 3));
  document.getElementById('eqp-rumors').innerHTML = teamRumors.length ? teamRumors.map(r => `
    <div class="pj-mov-card" style="cursor:pointer;" onclick="closeTeamPage(); viewRumor(${r.id})">
      <div class="pj-mov-dot" style="background:var(--c-amber-bg); color:var(--c-amber);">${radarIcon('comment')}</div>
      <div class="pj-mov-body">
        <div class="pj-mov-title">${r.jugador} — ${r.origen || '—'} → ${r.destino || '—'}</div>
        <div class="pj-mov-sub">Fiabilidad: ${r.fiabilidad} · ${formatDisplayDate(r.fecha)}</div>
      </div>
      <span class="pj-badge ${r.fiabilidad === 'Alta' ? 'green' : r.fiabilidad === 'Media' ? 'amber' : ''}">${r.fiabilidad}</span>
    </div>`).join('') : '<div class="pp-empty">Sin rumores activos.</div>';

  // ── SALARY TRACKER ──
  renderTeamSalaryTracker(players, team, totalSalary, salaries, eqpSeasonYear || undefined,playerPay);

  // ── PALMARÉS ──
  const trophyData = getTrophyData()[team.toLowerCase()] || {};
  // Agrupamos por competición: un único card por competición con TODOS sus
  // años debajo (de más reciente a más antiguo). Las competiciones se
  // ordenan por número de títulos (de más a menos) y, en caso de empate,
  // alfabéticamente.
  const grouped = Object.entries(trophyData)
    .map(([comp, entries]) => ({ comp, years: (entries || []).map(e => e.year).sort((a, b) => b - a) }))
    .filter(g => g.years.length)
    .sort((a, b) => b.years.length - a.years.length || a.comp.localeCompare(b.comp));
  document.getElementById('eqp-trophies').innerHTML = grouped.length ? grouped.map(g => `
    <div class="pj-trophy-card">
      <div class="pj-trophy-icon">${getCompetitionLogo(g.comp) ? compLogoHtml(g.comp, 'lg') : radarIcon('trophy')}</div>
      <div class="pj-trophy-comp">${g.comp}</div>
      <div class="pj-trophy-years">
        ${g.years.map(y => `<span class="trophy-chip">${seasonLabelFromEndYear(y)}</span>`).join('')}
      </div>
    </div>`).join('') : '<div class="pp-empty">Sin títulos registrados.'+(isAdmin()?' Añádelos desde Equipos.':'')+'</div>';

  // ── ESTADÍSTICAS ──
  const nats = players.map(p => (getPlayerInfo(p.n) || {}).nacionalidad).filter(Boolean);
  const uniqueNats = new Set(nats).size;
  const nationals = tinfo.pais ? players.filter(p => (getPlayerInfo(p.n) || {}).nacionalidad === tinfo.pais).length : null;
  const foreigners = tinfo.pais ? players.length - (nationals || 0) : null;
  document.getElementById('eqp-stats').innerHTML = `
    <div class="pj-qs-card"><div class="pj-qs-n">${ages.length ? (ages.reduce((a,b)=>a+b,0)/ages.length).toFixed(1) : '—'}</div><div class="pj-qs-l">Edad media</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${heights.length ? Math.round(heights.reduce((a,b)=>a+b,0)/heights.length) : '—'}</div><div class="pj-qs-l">Altura media (cm)</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${uniqueNats || '—'}</div><div class="pj-qs-l">Nacionalidades</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${nationals ?? '—'}</div><div class="pj-qs-l">Jugadores nacionales</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${foreigners ?? '—'}</div><div class="pj-qs-l">Jugadores extranjeros</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n" style="color:var(--brand-purple)">${expiring}</div><div class="pj-qs-l">Contratos por vencer</div></div>
  `;

  // ── EQUIPOS RELACIONADOS ──
  renderRelatedTeams(team, comps);
  const statsYear=eqpSeasonYear||getCurrentSeasonEndYear();
  whenReady('equipo-stats',()=>{
    if(currentEqpTeam===team&&(eqpSeasonYear||getCurrentSeasonEndYear())===statsYear)loadClubStats(team,statsYear);
  });
}

function renderTeamSalaryTracker(players, team, totalSalary, salaries, seasonEndYear,playerPay) {
  const el = document.getElementById('eqp-salary');
  if (!players.length) { el.innerHTML = '<div class="pp-empty">Sin datos salariales.</div>'; return; }
  if (!isPremiumUser()) { el.innerHTML = salaryGateHtml('El desglose salarial del equipo es solo para usuarios premium'); return; }
  // Reparto por posiciones
  const byPos = {};
  players.forEach(p => {
    const pos = (getPlayerInfo(p.n) || {}).posicion || 'Sin posición';
    const sal = _parseSalary(playerPay.get(p.n));
    if (!byPos[pos]) byPos[pos] = 0;
    byPos[pos] += sal;
  });
  const posEntries = Object.entries(byPos).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const posColors = ['var(--c-blue)', 'var(--c-green)', 'var(--c-amber)', 'var(--c-purple)', 'var(--c-red)', 'var(--c-gray)'];
  let cumPct = 0;
  const gradientParts = posEntries.map(([pos, val], i) => {
    const pct = totalSalary ? (val / totalSalary) * 100 : 0;
    const part = `${posColors[i % posColors.length]} ${cumPct}% ${cumPct + pct}%`;
    cumPct += pct;
    return part;
  });
  const pieStyle = gradientParts.length ? `background: conic-gradient(${gradientParts.join(', ')});` : 'background: var(--border);';

  let maxPlayer = null, maxSal = 0;
  players.forEach(p => { const s = _parseSalary(playerPay.get(p.n)); if (s > maxSal) { maxSal = s; maxPlayer = p.n; } });
  const avgSalary = salaries.length ? totalSalary / salaries.length : 0;

  el.innerHTML = `
    <div class="eqp-salary-grid">
      <div class="eqp-pie-wrap">
        <div class="eqp-pie" style="${pieStyle}"></div>
        <div class="eqp-pie-legend">
          ${posEntries.map(([pos, val], i) => `<div class="eqp-legend-item"><span class="eqp-legend-dot" style="background:${posColors[i % posColors.length]}"></span>${pos} · ${_formatSalary(val)}</div>`).join('') || '<div class="pp-empty">Sin desglose por posición.</div>'}
        </div>
      </div>
      <div class="pj-quickstats" style="align-content:start;">
        <div class="pj-qs-card"><div class="pj-qs-n" style="color:var(--brand-ink)">${totalSalary ? _formatSalary(totalSalary) : '—'}</div><div class="pj-qs-l">Salario total</div></div>
        <div class="pj-qs-card"><div class="pj-qs-n">${avgSalary ? _formatSalary(avgSalary) : '—'}</div><div class="pj-qs-l">Salario medio</div></div>
        <div class="pj-qs-card"><div class="pj-qs-n" style="font-size:15px;">${maxPlayer || '—'}</div><div class="pj-qs-l">Jugador más caro${maxSal ? ' · ' + _formatSalary(maxSal) : ''}</div></div>
        <div class="pj-qs-card"><div class="pj-qs-n">N/D</div><div class="pj-qs-l">Espacio salarial</div></div>
      </div>
    </div>`;
}

function renderRelatedTeams(team, comps) {
  const el = document.getElementById('eqp-related');
  // Mismos equipos de la misma competición
  const sameLeague = Object.keys(TEAM_COMPETITIONS).filter(t => t !== team && comps.some(c => (TEAM_COMPETITIONS[t] || []).includes(c)));
  // Equipos con más movimientos entre sí
  const movCounts = {};
  movements.forEach(m => {
    if (m.cancelado) return;
    if (m.origen === team && m.destino && m.destino !== '—' && m.destino !== team) movCounts[m.destino] = (movCounts[m.destino] || 0) + 1;
    if (m.destino === team && m.origen && m.origen !== '—' && m.origen !== team) movCounts[m.origen] = (movCounts[m.origen] || 0) + 1;
  });
  const rivals = Object.entries(movCounts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t]) => t);
  const combined = Array.from(new Set([...rivals, ...sameLeague])).slice(0, 8);
  el.innerHTML = combined.length ? combined.map(t => `
    <div class="pj-related-card" onclick="showTeamPage('${t.replace(/'/g,"\\'")}')">
      <div style="display:flex; justify-content:center; margin-bottom:8px;">${teamLogoHtml(t, 'sm')}</div>
      <div class="pj-related-name">${t}</div>
      <div class="pj-related-sub">${movCounts[t] ? movCounts[t] + ' movimientos entre sí' : (TEAM_COMPETITIONS[t] || [])[0] || ''}</div>
    </div>`).join('') : '<div class="pp-empty">No se han encontrado equipos relacionados.</div>';
}

function findRelatedPlayers(playerName, pinfo, team) {
  const nameLower = playerName.toLowerCase();
  const currentYear = getCurrentSeasonEndYear();
  const coaches=new Set();
  for(const list of Object.values(ROSTERS))for(const p of list){
    if(p.isCoach||p.isDt||/^DT\b/i.test(p.c||''))coaches.add(p.n.toLowerCase());
  }
  const playerStint=s=>s.rol!=='Entrenador'&&!/^DT\b/i.test(s.contrato||'');

  // 1. Temporadas (equipo+año) en las que ha jugado el propio jugador, según
  // su historial de carrera guardado en la base de datos.
  const myStints = getPlayerCareerWithIds(playerName);
  const mySeasons = new Set();
  myStints.forEach(s => {
    if (!s.team || !s.from || !playerStint(s)) return;
    const to = s.to || currentYear;
    for (let y = s.from; y < to; y++) mySeasons.add(s.team.toLowerCase() + '|' + y);
  });

  const candidates = new Map(); // lowerKey -> { name, sharedSeasons, team, info, score }

  // 2. Para cada jugador con historial de carrera, contamos cuántas
  // temporadas coinciden exactamente (mismo equipo, mismo año) con el jugador actual.
  const careerData = getCareerData();
  Object.entries(careerData).forEach(([lowerKey, stints]) => {
    if (lowerKey === nameLower || coaches.has(lowerKey) || !mySeasons.size || !(stints||[]).some(playerStint)) return;
    let shared = 0;
    (stints || []).forEach(s => {
      if (!s.team || !s.from || !playerStint(s)) return;
      const to = s.to || currentYear;
      for (let y = s.from; y < to; y++) {
        if (mySeasons.has(s.team.toLowerCase() + '|' + y)) shared++;
      }
    });
    if (shared > 0) {
      candidates.set(lowerKey, { name: resolvePlayerDisplayName(lowerKey, stints[0]), sharedSeasons: shared });
    }
  });

  // 3. Añadimos candidatos por equipo actual / posición / nacionalidad como
  // señal secundaria, sobre todo útil cuando no hay suficiente historial.
  const teamByPlayer=new Map();
  Object.entries(ROSTERS).forEach(([t, players]) => {
    players.forEach(p => {
      teamByPlayer.set(p.n.toLowerCase(),t);
      if (p.n.toLowerCase() === nameLower || coaches.has(p.n.toLowerCase())) return;
      const key = p.n.toLowerCase();
      const pi = getPlayerInfo(p.n);
      let score = 0;
      if (t === team) score += 3;
      if (pinfo.posicion && pi.posicion === pinfo.posicion) score += 2;
      if (pinfo.nacionalidad && pi.nacionalidad === pinfo.nacionalidad) score += 1;
      const existing = candidates.get(key);
      if (existing) {
        existing.team = t; existing.info = pi; existing.score = score;
      } else if (score > 0) {
        candidates.set(key, { name: p.n, sharedSeasons: 0, team: t, info: pi, score });
      }
    });
  });

  // Rellenamos equipo/info para los que solo vinieron del historial de carrera
  candidates.forEach((c, key) => {
    if (!c.info) {
      c.info = getPlayerInfo(c.name);
      c.team = teamByPlayer.get(key) || null;
      c.score = c.score || 0;
    }
  });

  const all = Array.from(candidates.values());
  // Orden principal: temporadas jugadas juntos (de más a menos). Empate: la
  // señal secundaria (mismo equipo actual / posición / nacionalidad).
  all.sort((a, b) => (b.sharedSeasons - a.sharedSeasons) || ((b.score || 0) - (a.score || 0)));
  return all.slice(0, 8);
}

function isBajaSuperseded(m, list) {
  if (!m || m.tipo !== 'Baja' || !m.origen || m.origen === '—') return false;
  const j = (m.jugador || '').trim().toLowerCase();
  const o = m.origen.trim().toLowerCase();
  return (list || movements).some(a => a !== m && a.tipo === 'Alta' && !a.cancelado &&
    (a.jugador || '').trim().toLowerCase() === j &&
    (a.origen || '').trim().toLowerCase() === o &&
    a.destino && a.destino !== '—' && !isNonTeam(a.destino));
}

function eqpTeamMovements(team) {
  return movements.filter(m => !m.cancelado && (m.origen === team || m.destino === team) && !isBajaSuperseded(m));
}

function eqpMovSeasonOf(m) {
  const f = m.fecha || '';
  const mt = /^(\d{4})-(\d{2})/.exec(f);
  let start;
  if (mt) start = parseInt(mt[2], 10) >= 7 ? parseInt(mt[1], 10) : parseInt(mt[1], 10) - 1;
  else if (f === 'Hoy' || f === 'Reciente') start = getCurrentSeasonEndYear() - 1;
  else return 'Sin fecha';
  return start + '-' + String(start + 1).slice(2);
}

function eqpMovSetFilter(f) { window._eqpMov.filter = f; window._eqpMov.exIn = window._eqpMov.exOut = false; renderEqpMovements(); }

function eqpMovSetSeason(v) { window._eqpMov.season = v; window._eqpMov.exIn = window._eqpMov.exOut = false; renderEqpMovements(); }

function eqpMovExpand(side) { window._eqpMov[side === 'in' ? 'exIn' : 'exOut'] = true; renderEqpMovements(); }

function eqpMovOpen(name) { closeTeamPage(); showPlayerPage(name); }

function renderEqpMovements() {
  const st = window._eqpMov;
  const box = document.getElementById('eqp-movements');
  if (!st || !box) return;
  const team = st.team;
  const E = mEsc;
  const all = eqpTeamMovements(team)
    .sort((a, b) => movDateValue(b.fecha).localeCompare(movDateValue(a.fecha)));
  if (!all.length) { box.innerHTML = '<div class="pp-empty">Sin movimientos registrados.</div>'; return; }

  // Temporadas disponibles (más reciente primero)
  const seasons = [...new Set(all.map(eqpMovSeasonOf))].sort((a, b) => b.localeCompare(a));
  if (st.season !== 'all' && !seasons.includes(st.season)) st.season = 'all';
  const inSeason = all.filter(m => st.season === 'all' || eqpMovSeasonOf(m) === st.season);

  const isRenov = m => m.tipo === 'Renovación' || (m.origen === team && m.destino === team);
  const dirOf = m => isRenov(m) ? 'renov' : (m.destino === team ? 'in' : 'out');
  const counts = { all: inSeason.length, Alta: 0, Baja: 0, Traspaso: 0, 'Cesión': 0, 'Renovación': 0 };
  inSeason.forEach(m => { const t = isRenov(m) ? 'Renovación' : (m.tipo === 'Retorno cesión' ? 'Cesión' : m.tipo); if (counts[t] !== undefined) counts[t]++; });
  const shown = inSeason.filter(m => st.filter === 'all' || (st.filter === 'Renovación' ? isRenov(m) : (!isRenov(m) && (m.tipo === st.filter || (st.filter === 'Cesión' && m.tipo === 'Retorno cesión')))));

  const ins = shown.filter(m => dirOf(m) === 'in');
  const outs = shown.filter(m => dirOf(m) === 'out');
  const renovs = shown.filter(m => dirOf(m) === 'renov');
  const allIns = inSeason.filter(m => dirOf(m) === 'in').length;
  const allOuts = inSeason.filter(m => dirOf(m) === 'out').length;
  const balance = allIns - allOuts;

  const col = {
    Alta: 'var(--c-green)', Baja: 'var(--c-red)', Traspaso: 'var(--c-purple)', 'Cesión': 'var(--c-amber)', 'Renovación': 'var(--c-cyan)'
  };
  const bg = {
    Alta: 'var(--c-green-bg)', Baja: 'var(--c-red-bg)', Traspaso: 'var(--c-purple-bg)', 'Cesión': 'var(--c-amber-bg)', 'Renovación': 'var(--c-cyan-bg)'
  };
  const ini = n => n.split(' ').slice(0, 2).map(w => w[0] || '').join('').toUpperCase();

  const rowHtml = (m, dir) => {
    const other = dir === 'in' ? m.origen : m.destino;
    const hasOther = other && other !== '—';
    // Etiqueta desde el punto de vista del club: un "Alta" oficial con este club
    // como origen es, para él, una SALIDA (el jugador es fichado por otro).
    const lbl = (dir === 'out' && m.tipo === 'Alta')
      ? { text: 'Fichado', color: 'var(--text-sub)', bg: 'var(--c-gray-bg)' }
      : (dir === 'in' && m.tipo === 'Alta')
        ? { text: 'Fichaje', color: col.Alta, bg: bg.Alta }
        : { text: m.tipo, color: col[m.tipo] || (m.tipo === 'Retorno cesión' ? col['Cesión'] : 'var(--text-sub)'), bg: bg[m.tipo] || (m.tipo === 'Retorno cesión' ? bg['Cesión'] : 'var(--c-gray-bg)') };
    const otherHtml = hasOther
      ? `${teamLogosMultiHtml(other, 'sm')}<span>${E(teamNameDisplay(other))}</span>`
      : `<span style="font-style:italic;">${dir === 'in' ? 'Sin equipo / agente libre' : 'Sin destino'}</span>`;
    return `<div class="tm-row" data-p="${E(m.jugador)}" onclick="eqpMovOpen(this.dataset.p)">
      ${playerAvatarHtml(m.jugador, ini(m.jugador))}
      <div class="tm-main">
        <div class="tm-name">${E(m.jugador)}</div>
        <div class="tm-sub"><span class="tm-dir">${dir === 'in' ? 'desde' : 'a'}</span>${otherHtml}<span class="tm-date">${E(formatDisplayDate(m.fecha))}</span></div>
      </div>
      <span class="tm-type" style="background:${lbl.bg}; color:${lbl.color};" title="Tipo oficial: ${E(m.tipo)}">${E(lbl.text)}</span>
    </div>`;
  };
  const colHtml = (list, dir, expanded) => {
    const vis = expanded ? list : list.slice(0, EQP_MOV_PREVIEW);
    return `<div class="tm-col ${dir}">
      <div class="tm-col-head"><span class="tm-arrow">${dir === 'in' ? '↓' : '↑'}</span>${dir === 'in' ? 'Entradas' : 'Salidas'}<span class="tm-count">${list.length}</span></div>
      ${vis.length ? vis.map(m => rowHtml(m, dir)).join('') : `<div class="tm-empty">${dir === 'in' ? 'Sin entradas' : 'Sin salidas'}</div>`}
      ${list.length > vis.length ? `<button type="button" class="tm-more" onclick="eqpMovExpand('${dir}')">Ver ${list.length - vis.length} más</button>` : ''}
    </div>`;
  };

  const chip = (key, label) => `<button type="button" class="tm-chip ${st.filter === key ? 'on' : ''}" onclick="eqpMovSetFilter('${key}')">${label}<b>${counts[key]}</b></button>`;
  const seasonSel = seasons.length > 1
    ? `<select class="form-input tm-season" onchange="eqpMovSetSeason(this.value)"><option value="all">Todas las temporadas</option>${seasons.map(y => `<option value="${y}" ${st.season === y ? 'selected' : ''}>${y}</option>`).join('')}</select>`
    : '';

  box.innerHTML = `
    <div class="tm-toolbar">
      <div class="tm-chips">${chip('all', 'Todos')}${chip('Alta', 'Altas')}${chip('Baja', 'Bajas')}${chip('Traspaso', 'Traspasos')}${chip('Cesión', 'Cesiones')}${chip('Renovación', 'Renovaciones')}</div>
      <div class="tm-toolbar-right">
        <span class="tm-balance ${balance > 0 ? 'pos' : balance < 0 ? 'neg' : ''}" title="Entradas menos salidas${st.season === 'all' ? '' : ' en ' + st.season}">Balance ${balance > 0 ? '+' : ''}${balance}</span>
        ${seasonSel}
      </div>
    </div>
    ${(ins.length || outs.length) ? `<div class="tm-cols">${colHtml(ins, 'in', st.exIn)}${colHtml(outs, 'out', st.exOut)}</div>` : (renovs.length ? '' : '<div class="pp-empty">No hay movimientos con ese filtro.</div>')}
    ${renovs.length ? `<div class="tm-renov"><div class="tm-col-head"><span class="tm-arrow" style="color:var(--c-cyan)">⟳</span>Renovaciones<span class="tm-count">${renovs.length}</span></div>
      <div class="tm-renov-list">${renovs.map(m => `<button type="button" class="tm-renov-chip" data-p="${E(m.jugador)}" onclick="eqpMovOpen(this.dataset.p)" title="${E(formatDisplayDate(m.fecha))}">${E(m.jugador)}<span>${E(formatDisplayDate(m.fecha))}</span></button>`).join('')}</div></div>` : ''}`;
}

function careerYearsLabel(stint,isCurrent=false){
 const from=stint.from||'—',to=stint.to;
 if(isCurrent||!to)return String(from)+'–Act.';
 if(String(from)===String(to))return String(from);
 return String(from)+'–'+String(to);
}
function radarFriendlyCompetition(value){
 return /amistos|friendly|exhibici[oó]n|exhibition/i.test(String(value||''));
}
function radarCareerCompetitionOrder(a,b){
 return Number(radarFriendlyCompetition(a.season.competicion))-Number(radarFriendlyCompetition(b.season.competicion))||String(a.season.competicion||'').localeCompare(String(b.season.competicion||''),'es');
}
function radarStintStatsUnavailable(label){
 const timeline=document.getElementById('pj-career-timeline');if(!timeline)return;
 timeline.querySelectorAll('[data-stint-id]').forEach(root=>{
  root.classList.add('pj-stint-empty');root.textContent=label;
 });
}
function renderPlayerContext({stints,playerRumors,playerMovs,lastSalary,salaryCurrent},root){
 root.replaceChildren();
 const count=(n,singular,plural)=>n?{value:String(n),label:n===1?singular:plural}:null;
 const teams=new Set(stints.map(s=>s.team).filter(t=>t&&!isNonTeam(t))).size;
 const titles=stints.filter(s=>s.titulo).length;
 const items=[count(stints.length,'etapa','etapas'),count(teams,'equipo','equipos'),
   count(playerMovs.length,'movimiento','movimientos'),count(playerRumors.length,'rumor activo','rumores activos'),count(titles,'título registrado','títulos registrados')];
 if(isPremiumUser()&&lastSalary)items.push({value:radarSalaryDisplay(lastSalary),label:salaryCurrent?'salario de esta temporada':'último salario publicado'});
 for(const item of items.filter(Boolean)){
   const box=document.createElement('span');box.className='pj-context-item';
   const value=document.createElement('b');value.textContent=item.value;
   const label=document.createElement('span');label.textContent=item.label;
   box.append(value,label);root.append(box);
 }
 root.hidden=!root.childElementCount;
}
function renderPlayerPage(playerName,keepStats=false) {
  const pinfo = getPlayerInfo(playerName);
  const _cur = getPlayerCurrentTeam(playerName);
  const { isCoach } = _cur;
  // Agentes libres / retirados son una situación, no un club: no se enlazan ni
  // se tratan como equipo (sin escudo, sin ficha de club, sin ligas).
  const playerStatus = isNonTeam(_cur.team) ? _cur.team : null;
  const team = playerStatus ? null : _cur.team;
  const contrato = playerStatus ? null : _cur.contrato;
  const ini = s => s.split(' ').slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
  const stints = orderedCareer(playerName,getPlayerCareerWithIds(playerName));
  const playerMovs = movements.filter(m => m.jugador.toLowerCase() === playerName.toLowerCase() && !m.cancelado && !isBajaSuperseded(m))
    .sort((a, b) => new Date(b.fecha || 0) - new Date(a.fecha || 0));
  const playerRumors = rumors.filter(r => r.jugador.toLowerCase() === playerName.toLowerCase());
  const age = calcAge(pinfo.fechaNacimiento);
  const nacionalidades = [pinfo.nacionalidad, pinfo.nacionalidad2].filter(Boolean);
  const isFreeAgent = !team && !isCoach;
  const currentSalary=isPremiumUser()&&team?getPlayerSalaryAtTeam(playerName,team,getCurrentSeasonEndYear()):null;
  const lastSalary=isPremiumUser()?(currentSalary||playerMovs.find(m=>m.salario)?.salario):null;
  const salaryCurrent=!!currentSalary;

  // ── CABECERA ──
  const portrait=radarPortrait(playerName,team,getCurrentSeasonEndYear());
  const avatarHtml='<span class="pj-photo-fallback" aria-hidden="true">'+mEsc(ini(playerName)||'?')+'</span>'+
    (portrait.url?'<img loading="eager" decoding="async" '+photoSrc(portrait.url,384)+' alt="'+mEsc(playerName)+'" onload="this.classList.add(\'radar-photo-loaded\')" onerror="const c=this.closest(\'.pj-portrait-wrap\')?.querySelector(\'.pj-photo-caption\');if(c)c.textContent=\'Foto no disponible\';this.remove()">':'');
  const portraitCaption=portrait.url&&!portrait.verified?'<small class="pj-photo-caption">'+mEsc(portrait.label)+'</small>':'';
  const flagsHtml = nacionalidades.length
    ? nacionalidades.map(n => `<span class="pj-flag" title="${n}">${flagEmoji(n)} ${n}</span>`).join('')
    : '';
  const teamBlockHtml = team
    ? `${teamLogoHtml(team, 'sm')} <span class="pj-team-name" onclick="closePlayerPage(); showTeamPage('${team.replace(/'/g,"\\'")}')" style="cursor:pointer;">${team}</span>`
    : (playerStatus && /retirad/i.test(playerStatus) ? '<span class="pj-badge free">Retirado</span>' : (isFreeAgent ? '<span class="pj-badge free">Agente libre</span>' : '—'));
  const teamComps = team ? (TEAM_COMPETITIONS[team] || []) : [];

  document.getElementById('pj-header').innerHTML = `
    <button class="pj-back" onclick="navBack()">← Volver</button>
    <div class="pj-hero">
      <div class="pj-portrait-wrap"><div class="pj-hero-photo">${avatarHtml}</div>${portraitCaption}</div>
      <div class="pj-hero-info">
        <div class="pj-hero-flags">${flagsHtml}</div>
        <h1 class="pj-hero-name">${playerName} ${isCoach ? getDtBadgeHtml() : ''}</h1>
        <div class="pj-hero-sub">
          ${pinfo.posicion ? `<span>${pinfo.posicion}</span>` : ''}
          ${age ? `<span>${age} años</span>` : ''}
          ${pinfo.fechaNacimiento ? `<span>${formatDisplayDate(pinfo.fechaNacimiento)}</span>` : ''}
          ${pinfo.altura ? `<span>${pinfo.altura} cm</span>` : ''}
          ${pinfo.peso ? `<span>${pinfo.peso} kg</span>` : ''}
          ${pinfo.mano ? `<span>Mano ${pinfo.mano}</span>` : ''}
          ${pinfo.dorsal ? `<span>Dorsal #${pinfo.dorsal}</span>` : ''}
        </div>
        <div class="pj-hero-team">${teamBlockHtml} ${teamComps.map(c => compBadgeHtml(c)).join('')}</div>
        <div class="pj-hero-contract">
          ${contrato ? `<span class="pj-badge"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 3h10l4 4v14H5zM9 11h6M9 15h5"/></svg>Contrato: ${mEsc(contrato)}</span>` : ''}
        </div>
      </div>
      <div class="pj-hero-actions">
        ${favButton('jugador',playerName)}
        <button class="pj-share-btn" onclick="copyPlayerLink('${playerName.replace(/'/g,"\\'")}')" title="Copiar enlace"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 14l4-4M7 11l-2 2a4 4 0 006 6l3-3M17 13l2-2a4 4 0 00-6-6l-3 3"/></svg>Compartir</button>
        <button class="btn-secondary admin-only-tab" onclick="closePlayerPage(); openPlayerEditPanel('${playerName.replace(/'/g,"\\'")}')" title="Editar ficha">✏️ Editar</button>
      </div>
    </div>`;

  // ── INFO RÁPIDA ──
  renderSeasonOverview(playerName,keepStats&&careerStatsPlayer===playerName?_currentPlayerStatsSeasons:[]);
  renderPlayerContext({stints,playerRumors,playerMovs,lastSalary,salaryCurrent},document.getElementById('pj-quickstats'));
  const gallery=document.getElementById('career-photo-gallery');
  const photos=(Array.isArray(pinfo.fotosHistoria)?pinfo.fotosHistoria:[]).filter(p=>p&&radarUrl(p.url)&&p.team&&p.season).slice().sort((a,b)=>String(b.season).localeCompare(String(a.season)));
  gallery.innerHTML=photos.length?`<h3>Su trayectoria en imágenes</h3><div class="career-photo-strip">${photos.map(p=>`<figure><img src="${mEsc(p.url)}" loading="lazy" decoding="async" alt="${mEsc(playerName)} · ${mEsc(p.team)}" onerror="this.hidden=true"><figcaption>${teamLogoHtml(p.team,'sm')}<span><b>${mEsc(p.team)}</b><small>${mEsc(p.season)}</small></span></figcaption></figure>`).join('')}</div>`:'';
  // ── TIMELINE DE CARRERA ──
  const careerEl = document.getElementById('pj-career-timeline');
  if (!stints.length) {
    careerEl.innerHTML = '<div class="pp-empty">Sin historial de carrera registrado todavía.</div>';
  } else {
    // "Regreso" solo debe salir cuando el jugador VUELVE a un equipo en el
    // que ya había estado antes (2ª etapa o siguientes), nunca en la
    // primera vez que llega a ese club. Por eso recorremos las etapas en
    // orden CRONOLÓGICO y solo marcamos regreso si ese equipo ya apareció
    // antes en la carrera del jugador.
    const seenTeams = new Set();
    let prevTeam = null;
    const stintsWithReturnFlag = stints.map(s => {
      const club=normText(resolveTeamAlias(s.team||'')?.canonical||s.team||'');
      const isReturn = !!club&&seenTeams.has(club)&&prevTeam!==s.team;
      seenTeams.add(club);
      // "Promoción" al primer equipo: la etapa anterior era en un equipo
      // filial/asociado, y esta nueva etapa es justo en su equipo padre.
      // No hace falta marcarlo a mano al fichar: se detecta solo a partir
      // de los "Equipos asociados" configurados en la ficha de cada equipo.
      const isPromotion = !!(prevTeam && prevTeam !== s.team && getParentTeam(prevTeam) === s.team);
      prevTeam = s.team;
      return { s, isReturn, isPromotion };
    });
    const canon=t=>normText(resolveTeamAlias(String(t||''))?.canonical||t).trim();
    const currentStage=team?stints.slice().reverse().find(s=>canon(s.team)===canon(team)&&(!s.to||Number(s.to)>=getCurrentSeasonEndYear()-1)&&(s.rol==='Entrenador')===!!isCoach):null;
    careerEl.innerHTML = stintsWithReturnFlag.slice().reverse().map(({ s, isReturn, isPromotion }) => {
      const years=careerYearsLabel(s,s===currentStage);
      const isCoachStint = s.rol === 'Entrenador';
      // Nombre y escudo a mostrar: si la etapa se guardó con un nombre
      // anterior del equipo (alias, ver "Nombres anteriores" en el editor de
      // equipo), mostramos ese nombre/escudo de época en vez del actual,
      // aunque por debajo cuente como el mismo club (s.team) a efectos de
      // estadísticas y del enlace al equipo.
      const displayName = s.aliasNombre || s.team || '—';
      const displayLogo = getStintLogoHtml(s, 'sm');
      // Las etapas "Cedido" y "Two-Way" se muestran ligeramente desplazadas
      // hacia la derecha en la línea de tiempo, como si colgaran del equipo
      // "principal" de esa etapa (el que cede al jugador, o el equipo NBA
      // en un contrato two-way), para que se note de un vistazo que no es
      // un fichaje normal sino una situación especial dentro de esa etapa.
      const isLoan = s.vinculo === 'cedido';
      const isTwoWay = s.vinculo === 'two_way';
      const isNested = isLoan || isTwoWay;
      return `
      <div class="pj-tl-item ${isCoachStint ? 'pj-tl-coach' : ''} ${isNested ? 'pj-tl-loan' : ''}">
        <div class="pj-tl-dot">${displayLogo}</div>
        <div class="pj-tl-card">
          <div class="pj-tl-top">
            <span class="pj-tl-team" onclick="closePlayerPage(); showTeamPage('${(s.team||'').replace(/'/g,"\\'")}')" title="${s.aliasNombre ? displayName + ' (hoy: ' + s.team + ')' : displayName}">${displayName}</span>
            ${isCoachStint ? `<span class="pj-badge" style="background:var(--brand-orange-bg); color:var(--brand-ink);"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 21v-2a8 6 0 0116 0v2M12 3a4 4 0 100 8 4 4 0 000-8"/></svg>Entrenador${s.cargo ? ' · ' + s.cargo : ''}</span>` : ''}
            ${isLoan ? '<span class="pj-badge amber">'+radarIcon('swap')+' Cedido</span>' : ''}
            ${isTwoWay ? '<span class="pj-badge" style="background:var(--brand-purple-bg); color:var(--brand-purple);">⇄ Two-Way</span>' : ''}
            ${isReturn ? '<span class="pj-badge pj-return-badge">Regreso</span>' : ''}
            ${isPromotion ? `<span class="pj-badge" style="background:var(--brand-orange-bg); color:var(--brand-ink);">${radarIcon('up')} Ascenso al primer equipo</span>` : ''}
            <span class="pj-tl-years">${years}</span>
          </div>
          <div class="pj-tl-meta">
            ${s.comp ? compBadgeHtml(s.comp, s.to || s.from) : ''}
            ${s.contrato ? `<span class="pj-contract-label">Contrato: ${mEsc(s.contrato)}</span>` : ''}
          </div>
          <div class="pj-stint-stats" data-stint-id="${radarEsc(s.id).replaceAll('"','&quot;')}"></div>
        </div>
      </div>`;
    }).join('');
  }

  // ── EVOLUCIÓN SALARIAL ──
  renderPlayerSalaryChart(stints);

  // ── MOVIMIENTOS OFICIALES ──
  const bcColors = { Alta:'var(--c-green)', Baja:'var(--c-red)', Renovación:'var(--c-blue)', Traspaso:'var(--c-purple)', 'Cesión':'var(--c-amber)' };
  const bcBg = { Alta:'var(--c-green-bg)', Baja:'var(--c-red-bg)', Renovación:'var(--c-blue-bg)', Traspaso:'var(--c-purple-bg)', 'Cesión':'var(--c-amber-bg)' };
  const movEl = document.getElementById('pj-movements');
  movEl.innerHTML = playerMovs.length ? playerMovs.map(m => `
    <div class="pj-mov-card">
      <div class="pj-mov-dot" style="background:${bcBg[m.tipo]||'var(--c-gray-bg)'}; color:${bcColors[m.tipo]||'var(--c-gray)'};">${radarMovementIcon(m.tipo)}</div>
      <div class="pj-mov-body">
        <div class="pj-mov-title">${m.tipo}: ${m.origen || '—'} → ${m.destino || '—'}</div>
        <div class="pj-mov-sub">${formatDisplayDate(m.fecha)}${m.contrato && m.contrato !== '—' ? ' · ' + m.contrato : ''}${m.salario ? ' · ' + radarSalaryLabel(m.salario) : ''}</div>
      </div>
      <span class="pj-badge ${m.estado === 'Oficial' ? 'green' : ''}">${m.estado || 'Oficial'}</span>
    </div>`).join('') : '<div class="pp-empty">Sin movimientos oficiales registrados.</div>';

  // ── PALMARÉS ──
  renderPlayerTrophies(playerName, stints);

  // ── JUGADORES RELACIONADOS ──
  const relatedTicket=++relatedVersion;
  document.getElementById('pj-related').textContent='Buscando compañeros…';
  const showRelated=()=>{
    if(relatedTicket!==relatedVersion || currentPanelPlayer!==playerName || !document.querySelector('#pj-page.open'))return;
  const related = findRelatedPlayers(playerName, pinfo, team);
  const relEl = document.getElementById('pj-related');
  relEl.innerHTML = related.length ? related.map(r => `
    <div class="pj-related-card" onclick="showPlayerPage('${r.name.replace(/'/g,"\\'")}')">
      <div class="pj-related-avatar">${(r.info && r.info.foto) ? `<img loading="lazy" decoding="async" ${photoSrc(r.info.foto)} alt="${r.name}" referrerpolicy="no-referrer" onerror="if(this.parentElement)this.parentElement.textContent='${ini(r.name)}';">` : ini(r.name)}</div>
      <div class="pj-related-name">${r.name}</div>
      <div class="pj-related-sub">${r.sharedSeasons > 0 ? r.sharedSeasons + (r.sharedSeasons === 1 ? ' temporada juntos' : ' temporadas juntos') : (r.team || 'Agente libre') + (r.info.posicion ? ' · ' + r.info.posicion : '')}</div>
    </div>`).join('') : '<div class="pp-empty">No se han encontrado jugadores relacionados.</div>';

  };
  if(window.requestIdleCallback)requestIdleCallback(showRelated,{timeout:850});
  else setTimeout(showRelated,50);

  // ── ESTADÍSTICAS PARTIDO A PARTIDO ── (async: no bloquea el resto de la ficha)
  if(!keepStats) {radarStintStatsUnavailable("Consultando estadísticas…");loadAndRenderPlayerStats(playerName);}
  else if(careerStatsPlayer===playerName)renderCareerSeasonStats(playerName,_currentPlayerStatsSeasons);
  else radarStintStatsUnavailable('Consultando estadísticas…');
}

let careerStatsPlayer=null;
function renderCareerSeasonStats(playerName,seasons){
  if(currentPanelPlayer!==playerName)return;
  const timeline=document.getElementById('pj-career-timeline');
  if(!timeline)return;
  const {byStint,unassigned}=statsCareerGroups(getPlayerCareerWithIds(playerName),seasons,playerName);
  const prior=timeline.querySelector('.pj-unassigned-stats');if(prior)prior.remove();
  // Una tabla por curso. Cada fila conserva su propia competición y equipo.
  const tableFor=(root,entries,extraTeam=false)=>{
    const groups=new Map();
    for(const entry of entries){
      const key=entry.year??entry.season.temporada;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(entry);
    }
    const columns=['PJ','MIN','PTS','REB','AST','ROB','TAP','PÉR','VAL','T2 %','T3 %','TL %'];
    for(const group of [...groups.values()].sort((a,b)=>(b[0].year||0)-(a[0].year||0))){
      const season=document.createElement('div');season.className='pj-course';
      const title=document.createElement('h5');title.textContent=group[0].year?seasonEndYearToLabel(group[0].year):group[0].season.temporada||'Temporada sin fecha';
      const wrap=document.createElement('div');wrap.className='pj-course-overflow';
      const table=document.createElement('table');table.className='pj-course-table';
      const header=table.createTHead().insertRow();
      for(const value of ['Competición',...columns,'']){
        const th=document.createElement('th');th.textContent=value;header.append(th);
      }
      const body=table.createTBody();
      for(const {season:s,index} of group.sort(radarCareerCompetitionOrder)){
        const tr=body.insertRow(),metrics=radarMetrics(s.partidos);
        if(radarFriendlyCompetition(s.competicion))tr.classList.add('pj-friendly-row');
        tr.insertCell().innerHTML=brCompetition(s.competicion,statsSeasonEnd(s.temporada))+(extraTeam?brClub(s.equipo,statsSeasonEnd(s.temporada)):'');
        for(const key of columns)tr.insertCell().textContent=metrics[key]??'—';
        const cell=tr.insertCell(),button=document.createElement('button');
        button.type='button';button.className='btn-secondary pj-course-detail';button.textContent='Partidos';
        button.onclick=()=>{
          if(currentPanelPlayer!==playerName)return;
          const sel=document.getElementById('pj-stats-season-filter');
          sel.value=String(index);renderPlayerStatsFiltered();
          const log=document.getElementById('pj-stats-gamelog');if(log.parentElement.tagName==='DETAILS')log.parentElement.open=true;
          document.getElementById('pj-stats-section').scrollIntoView({behavior:'smooth',block:'start'});
        };
        cell.append(button);
      }
      wrap.append(table);season.append(title,wrap);root.append(season);
    }
  };
  timeline.querySelectorAll('[data-stint-id]').forEach(root=>{
    root.replaceChildren();
    const entries=byStint.get(root.dataset.stintId);
    root.classList.toggle('pj-stint-empty',!entries?.length);
    if(entries?.length)tableFor(root,entries);else root.textContent='Sin estadísticas registradas';
  });
  if(unassigned.length){
    const box=document.createElement('div');box.className='pj-tl-card pj-unassigned-stats';
    const title=document.createElement('h4');title.textContent='Estadísticas pendientes de asociar a una etapa';
    const note=document.createElement('p');note.textContent='Estos partidos se han registrado, pero falta una etapa de ese equipo o hay varias etapas posibles durante el mismo curso.';
    box.append(title,note);tableFor(box,unassigned,true);timeline.append(box);
  }
}
function renderSeasonOverview(playerName,seasons){
  const root=document.getElementById('pj-season-overview');
  if(!root)return;
  root.replaceChildren();root.hidden=true;
  const year=getCurrentSeasonEndYear();
  // Una competición y equipo por fila; no sumar partidos de diferentes ligas.
  const groups=(seasons||[]).filter(s=>statsSeasonEnd(s.temporada)===year&&s.competicion&&!radarFriendlyCompetition(s.competicion))
    .map(s=>({s,played:(s.partidos||[]).filter(p=>!p.dnp)})).filter(item=>item.played.length);
  const preferred=groups.sort((a,b)=>b.played.length-a.played.length)[0];
  if(!preferred)return;
  const {s,played}=preferred;
  const metrics=radarMetrics(played);
  const values=['PTS','REB','AST','VAL'].filter(k=>metrics[k]!=='—');
  if(!values.length)return;
  const caption=document.createElement('p');caption.className='season-overview-label';
  caption.textContent=[s.temporada,s.competicion,s.equipo,played.length+' PJ registrados'].filter(Boolean).join(' · ');
  const row=document.createElement('div');row.className='season-overview-grid';
  for(const key of values){
    const card=document.createElement('div');card.className='season-overview-stat';
    const value=document.createElement('strong');value.textContent=metrics[key];
    const label=document.createElement('span');label.textContent=key+' / partido';
    card.append(value,label);row.append(card);
  }
  root.append(caption,row);root.hidden=false;
}
async function loadAndRenderPlayerStats(playerName) {
  const section = document.getElementById('pj-stats-section');
  if (!section) return;
  const request = ++radarStatsRequest;
  careerStatsPlayer=null;
  resetCompare();
  _currentPlayerStatsSeasons = [];
  renderSeasonOverview(playerName,[]);
  section.style.display = "";
  document.getElementById('br-player-summary').replaceChildren();
  document.getElementById('stage-rows').replaceChildren();
  document.getElementById("pj-stats-summary").textContent = "Cargando estadísticas…";
  document.getElementById("pj-stats-gamelog").textContent = "";
  document.getElementById("pj-stats-season-filter").innerHTML = '<option value="">Toda la carrera</option>';
  if (!isFirebaseInitialized || !db) { document.getElementById('pj-stats-summary').textContent='Estadísticas no disponibles en este momento.';radarStintStatsUnavailable('Estadísticas no disponibles');return; }

  try {
    const { collection, getDocs } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const seasons = await readSeasons(playerName, collection, getDocs);
    if (request !== radarStatsRequest || currentPanelPlayer!==playerName || !document.getElementById('pj-page')?.classList.contains('open')) return;
    _currentPlayerStatsSeasons = seasons;
    careerStatsPlayer=playerName;
    renderSeasonOverview(playerName,seasons);
    renderCareerSeasonStats(playerName,seasons);
  } catch (e) {
    console.error('No se pudieron cargar las estadísticas del jugador:', e);
    if(request===radarStatsRequest&&currentPanelPlayer===playerName){document.getElementById('pj-stats-summary').textContent='No se pudieron cargar las estadísticas.';radarStintStatsUnavailable('No se pudieron consultar las estadísticas');}
    return;
  }

  if (!_currentPlayerStatsSeasons.length) { document.getElementById('pj-stats-summary').textContent = 'Todavía no hay estadísticas registradas para este jugador.'; return; }
  section.style.display = '';

  const filterSel = document.getElementById('pj-stats-season-filter');
  filterSel.innerHTML = '<option value="">Toda la carrera</option>' + _currentPlayerStatsSeasons.map((s, i) =>
    `<option value="${i}"></option>`
  ).join('');
  _currentPlayerStatsSeasons.forEach((s,i)=>{filterSel.options[i+1].textContent=[s.temporada,s.competicion,s.equipo].filter(Boolean).join(' · ');});
  filterSel.value = '';

  renderPlayerStatsFiltered();
}

function renderPlayerStatsFiltered() {
  if(!_currentPlayerStatsSeasons.length) return;
  const filterSel = document.getElementById('pj-stats-season-filter');
  const idx = filterSel ? filterSel.value : '';
  const seasons = idx === '' ? _currentPlayerStatsSeasons : [_currentPlayerStatsSeasons[parseInt(idx, 10)]].filter(Boolean);

  // Partidos jugados (excluimos los "dnp": no jugó) de todas las temporadas
  // seleccionadas, ordenados del más reciente al más antiguo.
  const partidos = [];
  seasons.forEach(s => {
    (s.partidos || []).forEach(p => partidos.push({ ...p, equipo:s.equipo, temporada: s.temporada, competicion: s.competicion }));
  });
  const jugados = partidos.filter(p => !p.dnp);
  jugados.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));

  // ── Tarjetas de resumen: partidos jugados + media/máximo de cada
  // estadística que realmente tenga datos numéricos en este conjunto.
  drawComparison();
  const summaryEl = document.getElementById('pj-stats-summary');
  const cards = [`<div class="pj-qs-card"><div class="pj-qs-n">${jugados.length}</div><div class="pj-qs-l">Partidos jugados</div></div>`];
  PLAYER_STAT_FIELDS.forEach(({ key, label }) => {
    // "min" se guarda como texto "MM:SS" (tal cual en el acta), así que para
    // poder calcular su media hay que pasarlo antes a decimal; el resto de
    // estadísticas ya son numéricas de por sí.
    const vals = key === 'min'
      ? jugados.map(p => minToDecimal(p[key])).filter(v => typeof v === 'number' && !isNaN(v))
      : jugados.map(p => p[key]).filter(v => typeof v === 'number' && !isNaN(v));
    if (!vals.length) return;
    const avg = (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1);
    const max = Math.max(...vals);
    cards.push(`<div class="pj-qs-card"><div class="pj-qs-n">${avg.replace('.',',')}</div><div class="pj-qs-l">${label} / partido</div><small>Máx. ${key==='min'?max.toFixed(1).replace('.',','):max}</small></div>`);
  });
  summaryEl.innerHTML = cards.join('');
  document.getElementById('br-player-summary').innerHTML=brPhoto(currentPanelPlayer)+mEsc(currentPanelPlayer)+' '+playerFlags(currentPanelPlayer);
  const fromDay=monthStart(),todayDay=getTodayYMD();
  const recent=jugados.filter(p=>p.fecha>=fromDay&&p.fecha<=todayDay&&!/^amistos/i.test(p.competicion||'')&&p.competicion&&Number.isFinite(p.puntos));
  if(recent.length){
    const summary=document.createElement('span');
    summary.className='month-form';
    summary.textContent='Últimos 30 días · '+recent.length+' PJ oficiales · '+radarMetrics(recent).PTS+' PTS por partido';
    document.getElementById('br-player-summary').append(summary);
  }

  // ── Log de partidos ──
  const logEl = document.getElementById('pj-stats-gamelog');
  if (!jugados.length) {
    logEl.innerHTML = '<div class="pp-empty">No hay partidos jugados registrados en este filtro (puede que solo haya partidos "no jugó").</div>';
    return;
  }
  // "min" es texto ("MM:SS"), no number, así que no puede exigirse
  // typeof === 'number' para decidir si la columna tiene datos — con eso
  // nunca se le mostraría. Basta con que el valor no sea null/undefined.
  const activeFields = PLAYER_STAT_FIELDS.filter(({ key }) => jugados.some(p => p[key] != null));
  logEl.innerHTML = `
    <div class="pj-stats-table-wrap" tabindex="0" role="region" aria-label="Historial de partidos">
      <table class="pj-stats-table" style="width:100%; border-collapse:collapse; font-size:12px;">
        <thead>
          <tr style="text-align:left; color:var(--text-sub); border-bottom:1px solid var(--border);">
            <th style="padding:6px 8px;">Fecha</th>
            <th style="padding:6px 8px;">Competición</th>
            <th style="padding:6px 8px;">Equipo</th><th style="padding:6px 8px;">Rival</th>
            ${activeFields.map(f => `<th style="padding:6px 8px; text-align:right;">${f.label}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${jugados.map(p => `
            <tr style="border-bottom:1px solid var(--border);">
              <td style="padding:6px 8px; white-space:nowrap;">${/^[a-z0-9_-]+$/i.test(p.matchId||'') ? '<a href="/#partido-'+p.matchId+'" title="Abrir acta">'+radarEsc(formatDisplayDate(p.fecha))+' ↗</a>' : p.fecha && p.fecha !== 'Desconocida' ? radarEsc(formatDisplayDate(p.fecha)) : '—'}</td>
              <td style="padding:6px 8px;">${brCompetition(p.competicion,statsSeasonEnd(p.temporada),p.ronda)}</td>
              <td style="padding:6px 8px;">${brClub(p.equipo,statsSeasonEnd(p.temporada))}</td><td style="padding:6px 8px;">${brClub(p.rival,statsSeasonEnd(p.temporada))}</td>
              ${activeFields.map(f => `<td style="padding:6px 8px; text-align:right; font-weight:600;">${p[f.key] != null ? radarEsc(p[f.key]) : '—'}</td>`).join('')}
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderPlayerSalaryChart(stints) {
  const el = document.getElementById('pj-salary-chart');
  if (!isPremiumUser()) { el.innerHTML = salaryGateHtml('La evolución salarial por temporada es solo para usuarios premium'); return; }
  // Reunimos salario por temporada desde los desgloses de cada etapa. Las
  // claves de "salarios" son el texto tal cual lo escribió el admin (p.ej.
  // "2024-25", "2024", "General"), así que las recorremos directamente en
  // vez de asumir que son años numéricos, y las ordenamos con parseSeasonYear.
  const rows = [];
  stints.forEach(s => {
    const entries = Object.entries(s.salarios || {});
    if (entries.length) {
      entries.forEach(([temporada, salario]) => {
        rows.push({ temporada, team: s.team, salario, sortKey: parseSeasonYear(temporada) });
      });
    } else if (s.from) {
      // Sin desglose por temporada: mostramos la etapa igualmente como "No disponible"
      const to = s.to || (new Date().getFullYear() + 1);
      for (let y = s.from; y < to; y++) {
        rows.push({ temporada: seasonEndYearToLabel(y + 1), team: s.team, salario: null, sortKey: y });
      }
    }
  });
  rows.sort((a, b) => a.sortKey - b.sortKey);
  if (!rows.length) { el.innerHTML = '<div class="pp-empty">No hay datos salariales disponibles.</div>'; return; }
  // Usamos _parseSalary (ya definida más abajo en el fichero) para interpretar
  // correctamente sufijos "K" y "M" (300K = 300.000, 1.5M = 1.500.000).
  const parseNum = v => _parseSalary(v);
  const max = Math.max(...rows.map(r => parseNum(r.salario)), 1);

  // Gráfico en SVG: barras (como antes) + una línea que conecta las temporadas
  // con salario conocido, para ver la tendencia de un vistazo. Las temporadas
  // sin dato ("No disponible") se siguen mostrando como barra vacía, pero no
  // participan en la línea (no se interpola un valor que no existe).
  const colW = 76, barW = 30, chartH = 170, padTop = 26, padBottom = 34;
  const width = Math.max(rows.length * colW, 320);
  const height = chartH + padTop + padBottom;

  let bars = '', labels = '';
  const points = [];
  rows.forEach((r, i) => {
    const val = parseNum(r.salario);
    const barH = val ? Math.max(6, Math.round((val / max) * chartH)) : 4;
    const colX = i * colW;
    const barX = colX + (colW - barW) / 2;
    const y = padTop + (chartH - barH);
    bars += `<rect x="${barX}" y="${y}" width="${barW}" height="${barH}" rx="6" style="fill:${val ? 'var(--c-blue)' : 'var(--border)'}; opacity:${val ? 0.85 : 0.5};"><title>${r.temporada} · ${r.team}: ${r.salario ? mEsc(radarSalaryDisplay(r.salario)) : 'No disponible'}</title></rect>`;
    labels += `<text x="${colX + colW / 2}" y="${y - 8}" text-anchor="middle" style="font-size:10px; font-weight:700; fill:var(--text-sub);">${r.salario ? mEsc(radarSalaryDisplay(r.salario)) : 'N/D'}</text>`;
    labels += `<text x="${colX + colW / 2}" y="${height - 12}" text-anchor="middle" style="font-size:10px; font-weight:600; fill:var(--text-sub);">${r.temporada}</text>`;
    if (val) points.push({ x: barX + barW / 2, y });
  });
  const linePath = points.length > 1 ? 'M ' + points.map(p => `${p.x} ${p.y}`).join(' L ') : '';
  const circles = points.map(p => `<circle cx="${p.x}" cy="${p.y}" r="4" style="fill:var(--c-green); stroke:var(--bg-card); stroke-width:2;"></circle>`).join('');

  el.innerHTML = `<div class="pj-salary-chart-scroll">
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="display:block;">
      ${bars}
      ${linePath ? `<path d="${linePath}" fill="none" style="stroke:var(--c-green); stroke-width:2.5;" stroke-linecap="round" stroke-linejoin="round"></path>` : ''}
      ${circles}
      ${labels}
    </svg>
  </div>`;
}

function renderPlayerTrophies(playerName, stints) {
  const el = document.getElementById('pj-trophies');
  const trophyData = getTrophyData();
  // Un jugador "gana" un título de un equipo si jugó en ese equipo la
  // temporada del título. IMPORTANTE: igual que en el resto de la app
  // (getTeamCompsForYear, salarios por temporada, plantillas históricas...),
  // el "año" de un título es el año en que TERMINÓ esa temporada. Por
  // ejemplo, un título de la temporada 2023-24 se guarda como año 2024.
  // Por eso la comparación es INCLUSIVA con el año de salida (s.to): si el
  // jugador se fue en 2024, todavía cuenta la temporada 2023-24 (año 2024).
  const won = [];
  Object.entries(trophyData).forEach(([teamLower, comps]) => {
    Object.entries(comps).forEach(([comp, entries]) => {
      (entries || []).forEach(entry => {
        const match = stints.find(s => {
          if ((s.team || '').toLowerCase() !== teamLower || !s.from) return false;
          const { start, end } = stintSeasonRange(s.from, s.to || 9999);
          return entry.year >= start && entry.year <= end;
        });
        if (match) won.push({ comp, year: entry.year, teamName: match.team });
      });
    });
  });
  // Agrupamos por competición: un único card por competición con TODOS los
  // años ganados debajo (junto al equipo con el que lo ganó, por si cambió
  // de equipo dentro de la misma competición).
  const byComp = {};
  won.forEach(w => { (byComp[w.comp] = byComp[w.comp] || []).push(w); });
  const wonGrouped = Object.entries(byComp)
    .map(([comp, list]) => ({ comp, list: list.sort((a, b) => b.year - a.year) }))
    .sort((a, b) => b.list.length - a.list.length || a.comp.localeCompare(b.comp));
  el.innerHTML = wonGrouped.length ? wonGrouped.map(g => `
    <div class="pj-trophy-card">
      <div class="pj-trophy-icon">${getCompetitionLogo(g.comp) ? compLogoHtml(g.comp, 'lg') : radarIcon('trophy')}</div>
      <div class="pj-trophy-comp">${g.comp}</div>
      <div class="pj-trophy-years">
        ${g.list.map(w => `<span class="trophy-chip">${seasonLabelFromEndYear(w.year)}${w.teamName ? ' · ' + w.teamName : ''}</span>`).join('')}
      </div>
    </div>`).join('') : '<div class="pp-empty">Sin títulos registrados todavía.'+(isAdmin()?' Puedes añadirlos desde la ficha del equipo.':'')+'</div>';
}

readyFeatures.add('fichas');
