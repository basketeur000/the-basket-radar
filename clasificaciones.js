function rhFormatMatchDate(dateStr) {
  if (!dateStr) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!m) return dateStr;
  const day = parseInt(m[3], 10);
  const monthLabel = RH_MONTHS_ES[parseInt(m[2], 10) - 1] || m[2];
  return `${day} ${monthLabel} ${m[1]}`;
}

function rhLegHtml(l, extraClass, extraAttrs) {
  const dateHtml = l.date ? `<span class="rh-date">${rhFormatMatchDate(l.date)}</span>` : '';
  return `<span class="rh-leg-block"><span class="rh-leg${extraClass || ''}"${extraAttrs || ''}>${l.homeScore}-${l.awayScore}${l.halftime ? ` <em>(${l.halftime})</em>` : ''}</span>${dateHtml}</span>`;
}

function matchScoreLine(match, mode, bestOfN) {
  const legs = match.legs || [];
  if (legs.length === 0) return '';
  if (legs.length === 1) {
    const l = legs[0]; // índice 0: nunca hace falta normalizar (ver normalizedLeg)
    const dateHtml = l.date ? `<span class="rh-date">${rhFormatMatchDate(l.date)}</span>` : '';
    return `<span class="rh-score">${l.homeScore}-${l.awayScore}</span>${l.halftime ? `<span class="rh-half">(${l.halftime})</span>` : ''}${dateHtml}`;
  }
  if (mode === 'group') {
    // Fase de grupos (liga): cada resultado es un partido de jornada
    // independiente — no hay "marcador global" ni eliminatoria, así que se
    // muestran los partidos por separado sin sumar nada. Cada leg se
    // normaliza según su índice (ver normalizedLeg) para que el marcador
    // de la vuelta se enseñe orientado a m.home/m.away, no a quien jugara
    // en casa esa noche. La fecha de cada partido va debajo de su propio
    // marcador.
    return legs.map((raw, i) => rhLegHtml(normalizedLeg(raw, i))).join('<span class="rh-leg-sep">·</span>');
  }

  if (mode === 'bestOf') {
    // Al mejor de N: lo que decide el pase son los PARTIDOS ganados, no la
    // suma de puntos — mostrar un "Global" de puntos aquí no tiene ningún
    // sentido (nadie gana una eliminatoria al mejor de 3 por más puntos
    // totales si ha perdido más partidos). El "Serie: X-Y" cuenta partidos
    // ganados sobre TODOS los legs disponibles (ver computeBestOfSeriesScore
    // para el porqué de no intentar recortarla antes de tiempo). La fecha
    // de cada partido va debajo de su propio marcador, igual que en grupos.
    const { homeWins, awayWins, extraLegs } = computeBestOfSeriesScore(legs, bestOfN);
    const legsHtml = legs.map((raw, i) => {
      const isExtra = extraLegs.includes(raw);
      const l = normalizedLeg(raw, i);
      const extraAttrs = isExtra ? ' title="Este partido sobra: hay más partidos jugados de los que caben en este formato (al mejor de ' + bestOfN + '). Revisa este dato en el JSON."' : '';
      return rhLegHtml(l, isExtra ? ' rh-leg-extra' : '', extraAttrs);
    }).join('<span class="rh-leg-sep">·</span>');
    const warn = extraLegs.length
      ? ` <span class="rh-series-warn" title="Hay ${extraLegs.length} partido(s) de más para esta eliminatoria: no caben en un formato al mejor de ${bestOfN}. Revisa esos datos en el JSON.">⚠️</span>`
      : '';
    return `${legsHtml}<span class="rh-agg">Serie: ${homeWins}-${awayWins}</span>${warn}`;
  }

  // 'aggregate': eliminatoria a ida/vuelta — aquí sí tiene sentido el
  // marcador global, porque decide quién pasa de ronda. También se
  // normaliza cada leg según su índice. Aquí la fecha NO va debajo de cada
  // leg (con solo dos partidos ya queda apretado); en su lugar se muestra
  // una única fecha —la de la vuelta, que es la que decide el pase— a la
  // derecha del marcador global.
  const normLegs = legs.map((raw, i) => normalizedLeg(raw, i));
  const legsHtml = normLegs.map(l => `<span class="rh-leg">${l.homeScore}-${l.awayScore}${l.halftime ? ` <em>(${l.halftime})</em>` : ''}</span>`).join('<span class="rh-leg-sep">·</span>');
  let homeTotal = 0, awayTotal = 0;
  normLegs.forEach(l => { homeTotal += l.homeScore; awayTotal += l.awayScore; });
  const lastDate = normLegs[normLegs.length - 1] && normLegs[normLegs.length - 1].date;
  const aggDateHtml = lastDate ? `<span class="rh-agg-date">${rhFormatMatchDate(lastDate)}</span>` : '';
  return `${legsHtml}<span class="rh-agg">Global: ${homeTotal}-${awayTotal}${aggDateHtml}</span>`;
}

function buildFutureTeamsPool(rounds) {
  const futurePools = new Array(rounds.length);
  let acc = new Set();
  for (let i = rounds.length - 1; i >= 0; i--) {
    futurePools[i] = new Set(acc);
    (rounds[i].matches || []).forEach(m => {
      if (m.home) acc.add(m.home);
      if (m.away) acc.add(m.away);
    });
  }
  return futurePools;
}

function eliminatoriaWinner(match, futurePool, bestOfN) {
  if (!futurePool || futurePool.size === 0) return seriesWinner(match);
  const homeIn = futurePool.has(match.home);
  const awayIn = futurePool.has(match.away);
  if (homeIn && !awayIn) return 'home';
  if (awayIn && !homeIn) return 'away';
  return seriesWinner(match); // ambiguo (los dos o ninguno reaparecen): último recurso
}

function detectGroupQualifyCount(round, futurePool) {
  if (!futurePool || futurePool.size === 0) return null;
  const teams = new Set();
  (round.matches || []).forEach(m => { if (m.home) teams.add(m.home); if (m.away) teams.add(m.away); });
  if (teams.size === 0) return null;
  let count = 0;
  teams.forEach(t => { if (futurePool.has(t)) count++; });
  return count;
}

function findNextRoundForTeam(rounds, fromIdx, team) {
  for (let i = fromIdx + 1; i < rounds.length; i++) {
    const r = rounds[i];
    const inThisRound = (r.matches || []).some(m => m.home === team || m.away === team);
    if (inThisRound) return r.round || null;
  }
  return null;
}

function computeStandingsFromMatches(matches) {
  const table = {};
  const ensure = team => {
    if (!table[team]) table[team] = { team, played: 0, won: 0, lost: 0, pf: 0, pc: 0 };
    return table[team];
  };
  (matches || []).forEach(m => {
    if (!m.home || !m.away) return;
    // Cada leg se normaliza según su índice (ver normalizedLeg) antes de
    // sumarlo: en el partido de vuelta, el JSON trae homeScore/awayScore
    // orientado a quién jugaba en casa ESA noche, no siempre a m.home — sin
    // esto, la clasificación calculada sale con las victorias/derrotas (y
    // por tanto el PF/PC) de media temporada intercambiadas.
    (m.legs || []).forEach((raw, li) => {
      const l = normalizedLeg(raw, li);
      if (l.homeScore == null || l.awayScore == null) return;
      const home = ensure(m.home), away = ensure(m.away);
      home.played++; away.played++;
      home.pf += l.homeScore; home.pc += l.awayScore;
      away.pf += l.awayScore; away.pc += l.homeScore;
      if (l.homeScore > l.awayScore) { home.won++; away.lost++; }
      else if (l.awayScore > l.homeScore) { away.won++; home.lost++; }
    });
  });
  const rows = Object.values(table).map(t => ({ ...t, points: t.won * 2 + t.lost }));
  if (!rows.length) return null;
  rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const diffA = a.pf - a.pc, diffB = b.pf - b.pc;
    if (diffB !== diffA) return diffB - diffA;
    return b.pf - a.pf;
  });
  rows.forEach((r, i) => { r.position = i + 1; });
  return rows;
}

function buildGroupJornadas(matches) {
  const list = matches || [];
  const teams = new Set();
  list.forEach(m => { if (m.home) teams.add(m.home); if (m.away) teams.add(m.away); });
  const perRound = Math.floor(teams.size / 2);
  if (perRound < 1 || list.length < perRound) return null;

  const roundsPairs = [];
  for (let i = 0; i < list.length; i += perRound) {
    roundsPairs.push(list.slice(i, i + perRound));
  }
  return { numRounds: roundsPairs.length, roundsPairs };
}

function renderGroupMatchesByJornada(matches, seasonYear) {
  const sched = buildGroupJornadas(matches);
  if (!sched) {
    return `
      <div class="rh-matches">
        ${(matches || []).map(m => `
          <div class="rh-match">
            <div class="rh-side rh-home">${rhTeamChip(m.home, seasonYear, null)}</div>
            <span class="rh-vs">${matchScoreLine(m, 'group')}</span>
            <div class="rh-side rh-away">${rhTeamChip(m.away, seasonYear, null)}</div>
          </div>`).join('')}
      </div>`;
  }

  const { numRounds, roundsPairs } = sched;
  let out = '';
  // vuelta 0 = partidos de ida (jornadas 1..numRounds)
  // vuelta 1 = partidos de vuelta (jornadas numRounds+1..numRounds*2)
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    for (let ri = 0; ri < numRounds; ri++) {
      const pairsThisRound = roundsPairs[ri].filter(m => m.legs && m.legs[vuelta]);
      if (!pairsThisRound.length) continue;
      const jornadaNum = vuelta * numRounds + ri + 1;
      out += `
      <div class="rh-jornada">
        <div class="rh-jornada-title">Jornada ${jornadaNum}</div>
        <div class="rh-matches">
          ${pairsThisRound.map(m => {
            // normalizedLeg reorienta el marcador (y el descanso) a
            // m.home/m.away: en la vuelta, el JSON lo trae según quién
            // jugaba en casa esa noche, que normalmente es el equipo que
            // era visitante en la ida — sin esto, la mitad de los
            // marcadores de la vuelta se enseñaban intercambiados.
            const leg = normalizedLeg(m.legs[vuelta], vuelta);
            return `
            <div class="rh-match">
              <div class="rh-side rh-home">${rhTeamChip(m.home, seasonYear, null)}</div>
              <span class="rh-vs"><span class="rh-score">${leg.homeScore}-${leg.awayScore}</span>${leg.halftime ? `<span class="rh-half">(${leg.halftime})</span>` : ''}${leg.date ? `<span class="rh-date">${rhFormatMatchDate(leg.date)}</span>` : ''}</span>
              <div class="rh-side rh-away">${rhTeamChip(m.away, seasonYear, null)}</div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    }
  }
  return out || '<div class="pp-empty">Sin partidos.</div>';
}

function renderResultadosHistoricosHtml(data, seasonYear) {
  _rhTeamResolveCache = null; // los equipos/nombres pueden haber cambiado desde el último render
  const rounds = data.rounds || [];
  const standings = data.standings || [];
  const futurePools = buildFutureTeamsPool(rounds);

  // Clasificaciones indexadas por nombre de grupo, para poder "engancharlas"
  // justo debajo de los partidos de ESE grupo (antes salían todas juntas
  // arriba del todo, antes incluso de ver un solo partido).
  const standingsByGroup = {};
  standings.forEach(g => { standingsByGroup[g.group || ''] = g; });
  const usedGroupKeys = new Set();

  // Puntos anotados / recibidos de una fila de clasificación. Se aceptan
  // varios nombres de campo posibles, por si el .linked.json del scraper
  // no los llama exactamente igual — así no hace falta tocar el importador
  // si el nombre real difiere de estos.
  function rowPointsFor(row) {
    const v = row.pointsFor ?? row.ptsFor ?? row.favor ?? row.anotados ?? row.pf ?? row.PF;
    return (v === undefined || v === null || v === '') ? null : v;
  }
  function rowPointsAgainst(row) {
    const v = row.pointsAgainst ?? row.ptsAgainst ?? row.contra ?? row.recibidos ?? row.pc ?? row.PC;
    return (v === undefined || v === null || v === '') ? null : v;
  }

  function renderStandingsCard(g, opts) {
    opts = opts || {};
    const nextRoundByTeam = opts.nextRoundByTeam || null;
    return `
        <div class="rh-standings-card">
          ${g.group ? `<div class="rh-round-title">${g.group}</div>` : ''}
          ${opts.generated && isAdmin() ? `<div class="rh-qualify-note rh-qualify-note-auto">ℹ️ Clasificación calculada a partir de los partidos (el JSON no traía la tabla final de este grupo)</div>` : ''}
          ${nextRoundByTeam ? `<div class="rh-qualify-note">${radarIcon('check')} Pasan todos los equipos a la siguiente fase</div>` : (g.qualify ? `<div class="rh-qualify-note">${radarIcon('check')} Clasifican los ${g.qualify} primeros</div>` : '')}
          <div class="tbl-wrap">
            <table class="rh-standings-table">
              <thead>
                <tr>
                  <th>#</th><th>Equipo</th><th>PJ</th><th>G</th><th>P</th>
                  <th class="rh-col-desktop">PF</th><th class="rh-col-desktop">PC</th><th class="rh-col-desktop">+/-</th>
                  <th>Pts.</th>
                  ${nextRoundByTeam ? '<th>Pasa a</th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${g.table.map(row => {
                  const pf = rowPointsFor(row);
                  const pc = rowPointsAgainst(row);
                  const diff = (pf != null && pc != null) ? (pf - pc) : null;
                  const diffStr = diff == null ? '—' : (diff > 0 ? `+${diff}` : `${diff}`);
                  const diffClass = diff == null ? '' : (diff > 0 ? 'rh-diff-pos' : (diff < 0 ? 'rh-diff-neg' : ''));
                  return `
                  <tr class="${g.qualify && row.position <= g.qualify ? 'rh-qualified-row' : ''}">
                    <td data-label="#">${row.position}</td>
                    <td data-label="Equipo" class="rh-standings-team-cell">${rhTeamChip(row.team, seasonYear)}</td>
                    <td data-label="PJ">${row.played}</td>
                    <td data-label="G">${row.won}</td>
                    <td data-label="P">${row.lost}</td>
                    <td data-label="PF" class="rh-col-desktop">${pf != null ? pf : '—'}</td>
                    <td data-label="PC" class="rh-col-desktop">${pc != null ? pc : '—'}</td>
                    <td data-label="+/-" class="rh-col-desktop ${diffClass}">${diffStr}</td>
                    <td data-label="Pts.">${row.points}</td>
                    ${nextRoundByTeam ? `<td data-label="Pasa a" class="rh-next-round">${nextRoundByTeam[row.team] || '—'}</td>` : ''}
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
  }

  const renderRoundHtml = (r, idx) => {
    // Compatibilidad con datos ya importados antes de que el scraper
    // guardara "type": si no viene, lo deducimos del nombre de la ronda
    // (las fases de grupos se llaman siempre "Grupo A", "Grupo B"...).
    const isGroupStage = r.type ? r.type === 'grupo' : /^Grupo\s+/i.test(r.round);
    const mode = isGroupStage ? 'group' : roundFormat(r);
    const bestOfN = mode === 'bestOf' ? roundBestOfN(r) : null;

    const matchesHtml = isGroupStage
      ? renderGroupMatchesByJornada(r.matches, seasonYear)
      : `
      <div class="rh-matches">
        ${r.matches.map(m => {
          const winner = eliminatoriaWinner(m, futurePools[idx], bestOfN);
          return `
          <div class="rh-match">
            <div class="rh-side rh-home">${rhTeamChip(m.home, seasonYear, winner ? winner === 'home' : null)}</div>
            <span class="rh-vs">${matchScoreLine(m, mode, bestOfN)}</span>
            <div class="rh-side rh-away">${rhTeamChip(m.away, seasonYear, winner ? winner === 'away' : null)}</div>
          </div>`;
        }).join('')}
      </div>`;

    // Si esta ronda es un grupo con clasificación asociada, se pinta justo
    // debajo de sus partidos — no suelta arriba del todo. Si el JSON no
    // trae ya la tabla final de este grupo, se calcula sola a partir de los
    // partidos (ver computeStandingsFromMatches), para tener siempre la
    // máxima información posible.
    let standingsHtml = '';
    if (isGroupStage) {
      let g = standingsByGroup[r.round];
      let generated = false;
      if (!g) {
        const table = computeStandingsFromMatches(r.matches);
        if (table) { g = { group: r.round, table }; generated = true; }
      }
      if (g) {
        usedGroupKeys.add(r.round);
        // El nº de clasificados se recalcula SIEMPRE a partir de quién
        // reaparece en rondas posteriores; solo si no se puede determinar
        // (no hay rondas futuras en estos datos) se usa el valor guardado a
        // mano en g.qualify como respaldo.
        const autoQualify = detectGroupQualifyCount(r, futurePools[idx]);
        const teamsInGroup = new Set();
        (r.matches || []).forEach(m => { if (m.home) teamsInGroup.add(m.home); if (m.away) teamsInGroup.add(m.away); });
        // Caso especial: TODOS los equipos del grupo pasan de fase (típico
        // de un JSON que ya solo trae el "grupo único" antes del cuadro
        // final). Ahí "clasifican los N primeros" no aporta nada útil (N =
        // todos), así que en vez del aviso de clasificación se muestra a
        // qué ronda/grupo siguiente va cada equipo.
        const allQualify = autoQualify != null && teamsInGroup.size > 0 && autoQualify === teamsInGroup.size;
        const effectiveG = (autoQualify != null && !allQualify) ? { ...g, qualify: autoQualify } : g;
        const nextRoundByTeam = allQualify
          ? Object.fromEntries(Array.from(teamsInGroup).map(t => [t, findNextRoundForTeam(rounds, idx, t)]))
          : null;
        standingsHtml = `<div class="rh-standings-grid rh-standings-grid-inline">${renderStandingsCard(effectiveG, { generated, nextRoundByTeam })}</div>`;
      }
    }

    return `
    <div class="rh-round">
      <div class="rh-round-title">${r.round}</div>
      ${matchesHtml}
      ${standingsHtml}
    </div>`;
  };

  // Por si hay alguna clasificación suelta que no se ha podido "enganchar" a
  // ninguna ronda por nombre (dato raro / nombre distinto), se muestra al
  // final de la fase de grupos igualmente, para no perder información.
  const isGroupRound = r => (r.type ? r.type === 'grupo' : /^Grupo\s+/i.test(r.round));
  const groupRoundNames = new Set(rounds.filter(isGroupRound).map(r => r.round));
  const leftoverStandings = standings.filter(g => !groupRoundNames.has(g.group || ''));
  const leftoverHtml = leftoverStandings.length
    ? `<div class="rh-standings-grid">${leftoverStandings.map(g => renderStandingsCard(g)).join('')}</div>`
    : '';

  if (!rounds.length && !leftoverHtml) return '<div class="pp-empty">Sin datos.</div>';

  // ── DIVISIÓN POR FASES ──────────────────────────────────────────────
  // Antes se pintaban TODAS las rondas una debajo de otra (una página
  // larguísima, con la fase previa mezclada con las eliminatorias).
  // Ahora se agrupan en: Fase previa · Fase de grupos / Temporada regular ·
  // Fase final, y dentro de la fase de grupos se elige UN grupo. Solo se
  // pinta lo que está seleccionado.
  const firstGroupIdx = rounds.findIndex(r => isGroupRound(r) || /regular|jornada|fase de liga|league phase|fase de grupos/i.test(r.round || ''));
  const phaseOf = (r, idx) => {
    const name = r.round || '';
    if (isGroupRound(r)) return 'grupos';
    if (/regular|jornada|fase de liga|league phase|fase de grupos/i.test(name)) return 'grupos';
    if (/previ|prelimin|qualif|clasificat|repesca|play-?in/i.test(name)) return 'previa';
    if (firstGroupIdx > -1 && idx < firstGroupIdx) return 'previa';
    return 'final';
  };
  const byPhase = { previa: [], grupos: [], final: [] };
  rounds.forEach((r, idx) => byPhase[phaseOf(r, idx)].push(idx));
  const hasGrupos = byPhase.grupos.length > 0 || !!leftoverHtml;
  const gruposLabel = byPhase.grupos.some(i => /regular|jornada|liga\b/i.test(rounds[i].round || '')) ? 'Temporada regular' : 'Fase de grupos';
  const phaseDefs = [
    { key: 'previa', label: 'Fase previa', show: byPhase.previa.length > 0 },
    { key: 'grupos', label: gruposLabel, show: hasGrupos },
    { key: 'final',  label: 'Fase final', show: byPhase.final.length > 0 }
  ].filter(p => p.show);

  // Estado de la selección; se conserva mientras se mira la misma
  // competición+temporada y se reinicia al cambiar de una a otra.
  const viewKey = `${currentLgpComp}|${seasonYear}`;
  if (!_rhView || _rhView.key !== viewKey) {
    _rhView = { key: viewKey, phase: (phaseDefs.find(p => p.key !== 'previa') || phaseDefs[0]).key, group: 0 };
  }
  _rhView.html = () => {
    let phase = phaseDefs.find(p => p.key === _rhView.phase) ? _rhView.phase : phaseDefs[0].key;
    const tabsHtml = phaseDefs.length > 1
      ? `<div class="rh-phase-tabs">${phaseDefs.map(p => `<button type="button" class="rh-phase-btn${p.key === phase ? ' on' : ''}" onclick="rhSelectPhase('${p.key}')">${p.label}</button>`).join('')}</div>`
      : '';
    let groupTabs = '';
    let body = '';
    if (phase === 'grupos') {
      const idxs = byPhase.grupos;
      if (idxs.length > 1) {
        const g = Math.min(_rhView.group, idxs.length - 1);
        groupTabs = `<div class="rh-phase-tabs rh-group-tabs">${idxs.map((ri, n) => `<button type="button" class="rh-phase-btn rh-group-btn${n === g ? ' on' : ''}" onclick="rhSelectGroup(${n})">${rounds[ri].round}</button>`).join('')}</div>`;
        body = renderRoundHtml(rounds[idxs[g]], idxs[g]);
      } else {
        body = idxs.map(ri => renderRoundHtml(rounds[ri], ri)).join('');
      }
      body += leftoverHtml;
    } else {
      body = byPhase[phase].map(ri => renderRoundHtml(rounds[ri], ri)).join('');
    }
    return `${tabsHtml}${groupTabs}${body || '<div class="pp-empty">Sin datos.</div>'}`;
  };
  return _rhView.html();
}

function rhRefreshView() {
  const el = document.getElementById('lgp-resultados');
  if (el && _rhView && _rhView.html) el.innerHTML = _rhView.html();
}

function rhSelectPhase(key) {
  if (!_rhView) return;
  _rhView.phase = key;
  _rhView.group = 0;
  rhRefreshView();
}

function rhSelectGroup(n) {
  if (!_rhView) return;
  _rhView.group = n;
  rhRefreshView();
}

readyFeatures.add('clasificaciones');
