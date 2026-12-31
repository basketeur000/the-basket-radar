function editRumor(id) {
  const r = rumors.find(x => x.id === id);
  if(!r) return;
  
  editingRumorId = id;
  document.getElementById('r-jugador').value = r.jugador;
  document.getElementById('r-is-dt').checked = r.isDt || false;
  document.getElementById('r-fiab').value = r.fiabilidad;
  document.getElementById('r-origen').value = r.origen !== '—' ? r.origen : '';
  document.getElementById('r-destino').value = r.destino !== '—' ? r.destino : '';
  document.getElementById('r-desc').value = r.desc;
  document.getElementById('r-fuente').value = r.fuente || '';
  document.getElementById('r-url').value = r.url || '';
  ['r-origen','r-destino','r-desc','r-fuente','r-url','r-jugador'].forEach(i => { document.getElementById(i).dataset.sf = ''; document.getElementById(i).dataset.auto = ''; });
  
  let f = r.fecha;
  if(f === 'Hoy' || f === 'Reciente' || !f) f = getTodayYMD();
  document.getElementById('r-fecha').value = f;
  
  document.getElementById('modal-r-title').textContent = 'Editar Rumor';
  document.getElementById('btn-save-r').textContent = 'Guardar Cambios';
  document.getElementById('btn-save-r-another').style.display = 'none';
  document.getElementById('r-paste-wrap').style.display = 'none';
  rApplyUI();
  rUpdatePlayerCard();
  rRefreshPreview();
  openModal('modal-r');
}

function rSourceFromUrl(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const parts = host.split('.');
    const base = (parts.length >= 2 ? parts[parts.length - 2] : parts[0]).toLowerCase();
    return R_SOURCE_NAMES[base] || (base.charAt(0).toUpperCase() + base.slice(1));
  } catch (e) { return ''; }
}

function rTopSources(n) {
  const c = {};
  rumors.forEach(r => (r.fuente || '').split(',').map(x => x.trim()).filter(Boolean).forEach(x => { c[x] = (c[x] || 0) + 1; }));
  return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, n).map(e => e[0]);
}

function rSourceList() { return mEl('r-fuente').value.split(',').map(x => x.trim()).filter(Boolean); }

function rNormMatch(x) {
  // Letras que NFD no descompone (Đorđe, Łukasz, Øystein, Weiß...): se pasan a su equivalente latino antes de limpiar
  return normText(x).replace(/đ/g, 'dj').replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ı/g, 'i')
    .replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function rTeamKey(x) { return String(x || '').split(',').map(t => normText(t).trim()).filter(t => t && t !== '—').sort().join('|'); }

function rApplyUI() {
  const f = mEl('r-fiab').value;
  document.querySelectorAll('#r-fiab-chips button').forEach(b => b.classList.toggle('active', b.dataset.f === f));
  const top = rTopSources(8);
  mEl('r-fuente-chips').innerHTML = top.map(n => '<button type="button" data-n="' + mEsc(n) + '" onclick="rToggleSource(this.dataset.n)">' + mEsc(n) + '</button>').join('');
  mEl('r-desc-chips').innerHTML = R_PHRASES.map(p => '<button type="button" data-p="' + mEsc(p) + '" onclick="rAddPhrase(this.dataset.p)">+ ' + mEsc(p) + '</button>').join('');
  rSyncSourceChips();
}

function rSyncSourceChips() {
  const have = rSourceList().map(x => x.toLowerCase());
  document.querySelectorAll('#r-fuente-chips button').forEach(b => b.classList.toggle('on', have.includes(b.dataset.n.toLowerCase())));
}

function rToggleSource(n) {
  const list = rSourceList();
  const i = list.findIndex(x => x.toLowerCase() === n.toLowerCase());
  if (i >= 0) list.splice(i, 1); else list.push(n);
  const el = mEl('r-fuente'); el.value = list.join(', '); el.dataset.sf = '';
  rSyncSourceChips(); rRefreshPreview();
}

function rAddPhrase(p) {
  const el = mEl('r-desc');
  const cur = el.value.trim();
  el.value = cur ? (/[.!?…]$/.test(cur) ? cur + ' ' : cur + '. ') + p + '.' : p + '.';
  el.dataset.sf = ''; el.focus();
  rRefreshPreview();
}

function rSetFiab(f) { mEl('r-fiab').value = f; window._rFiabTouched = true; rApplyUI(); rRefreshPreview(); }

function rSetFecha(daysAgo) { mEl('r-fecha').value = new Date(Date.now() - daysAgo * 864e5).toISOString().split('T')[0]; rRefreshPreview(); }

function rSwapTeams() {
  const o = mEl('r-origen'), d = mEl('r-destino');
  const t = o.value; o.value = d.value; d.value = t; o.dataset.auto = ''; o.dataset.sf = ''; d.dataset.sf = '';
  rRefreshPreview();
}

function rOnPlayerTyping() {
  clearTimeout(_rPlayerTimer);
  mEl('r-jugador').classList.remove('mv-invalid'); mEl('r-err-jugador').classList.remove('show');
  mEl('r-jugador').dataset.sf = '';
  _rPlayerTimer = setTimeout(rUpdatePlayerCard, 180);
}

function rOnPlayerInput(immediate) {
  if (immediate === true) {
    const typed = mEl('r-jugador').value.trim();
    const hit = typed && mGetNames().find(n => n.toLowerCase() === typed.toLowerCase());
    if (hit && hit !== typed) mEl('r-jugador').value = hit;
  }
  rUpdatePlayerCard();
}

function rUpdatePlayerCard() {
  const name = mEl('r-jugador').value.trim();
  mEl('r-player-card').innerHTML = name ? playerCardHtml(name, 'rPickPlayer') : '';
  rAutoOrigin();
  rRefreshPreview();
}

function rPickPlayer(n) { mEl('r-jugador').value = n; rOnPlayerInput(true); }

function rAutoOrigin() {
  if (editingRumorId) return;
  const name = mEl('r-jugador').value.trim();
  const og = mEl('r-origen'), hint = mEl('r-origen-hint');
  const team = name ? mRealTeam(getPlayerCurrentTeam(name)) : null;
  if (team && (!og.value.trim() || og.dataset.auto === '1')) { og.value = team; og.dataset.auto = '1'; hint.textContent = '📍 Equipo actual (editable)'; }
  else if (!team && og.dataset.auto === '1') { og.value = ''; og.dataset.auto = ''; hint.textContent = ''; }
  else if (!team) hint.textContent = '';
}

function rSmartFillSoon() { clearTimeout(_rSfTimer); _rSfTimer = setTimeout(rSmartFill, 350); }

function rSet(id, val) {
  if (!val) return false;
  const el = mEl(id);
  if (!el.value.trim() || el.dataset.sf === '1' || el.dataset.auto === '1') { el.value = val; el.dataset.sf = '1'; el.dataset.auto = ''; return true; }
  return false;
}

function rDetectPlayer(text) {
  const hay = ' ' + rNormMatch(text) + ' ';
  let best = null, bestLen = 0;
  mGetNames().forEach(n => {
    const k = rNormMatch(n);
    if (k.length < 5 || k.length <= bestLen) return;
    if (hay.includes(' ' + k + ' ')) { best = n; bestLen = k.length; }
  });
  if (best) return { name: best, isNew: false };
  // Jugador nuevo: nombre propio (2-3 palabras en mayúscula inicial) al principio del texto
  const m = /^\W*([A-ZÁÉÍÓÚÑÇ][\p{L}'’.-]+(?:\s+[A-ZÁÉÍÓÚÑÇ][\p{L}'’.-]+){1,2})/u.exec(text);
  if (m) {
    const cand = m[1].trim();
    const isTeam = getAllTeams().some(t => rNormMatch(t) === rNormMatch(cand));
    if (!isTeam) return { name: cand, isNew: true };
  }
  return null;
}

function rDetectTeams(text, playerName) {
  let work = ' ' + rNormMatch(text) + ' ';
  if (playerName) { const pk = ' ' + rNormMatch(playerName) + ' '; const pi = work.indexOf(pk); if (pi >= 0) work = work.slice(0, pi) + ' '.repeat(pk.length) + work.slice(pi + pk.length); }
  const cand = [];
  getAllTeams().forEach(t => cand.push({ name: t, key: rNormMatch(t) }));
  Object.entries(TEAM_ALIASES).forEach(([canon, als]) => (als || []).forEach(a => { if (a && a.nombre) cand.push({ name: canon, key: rNormMatch(a.nombre) }); }));
  cand.sort((a, b) => b.key.length - a.key.length);
  const hits = [];
  cand.forEach(c => {
    if (c.key.length < 4) return;
    const needle = ' ' + c.key + ' ';
    const i = work.indexOf(needle);
    if (i >= 0) { hits.push({ name: c.name, idx: i }); work = work.slice(0, i) + ' '.repeat(needle.length) + work.slice(i + needle.length); }
  });
  const seen = new Set();
  return hits.sort((a, b) => a.idx - b.idx).map(h => h.name).filter(n => !seen.has(n) && seen.add(n));
}

function rGuessFiab(text) {
  const t = normText(text);
  const high = /(oficial|cerrado|cierra|firma|firmara|hecho|inminente|presentado|acordado|acuerdo total|ya es nuevo)/.test(t);
  const low = /(podria|interes|interesa|sondea|suena|opcion|tantea|valora|baraja|pretende|monitoriza|seguimiento)/.test(t);
  if (high && !low) return 'Alta';
  if (low && !high) return 'Baja';
  return null;
}

function rSmartFill() {
  if (editingRumorId) return;
  const raw = mEl('r-paste').value;
  const out = mEl('r-detected');
  if (!raw.trim()) { out.textContent = ''; return; }
  const um = raw.match(/https?:\/\/[^\s<>"')]+/i);
  const url = um ? um[0].replace(/[.,;:]+$/, '') : '';
  const text = raw.replace(/https?:\/\/[^\s<>"')]+/gi, ' ').replace(/\s+/g, ' ').trim();
  const got = [];

  const pl = text ? rDetectPlayer(text) : null;
  if (pl && rSet('r-jugador', pl.name)) got.push('👤 ' + mEsc(pl.name) + (pl.isNew ? ' (nuevo)' : ''));
  const playerName = mEl('r-jugador').value.trim();
  // La ficha y el origen automático (equipo actual) se actualizan con el jugador ya puesto
  rUpdatePlayerCard();

  const teams = text ? rDetectTeams(text, playerName) : [];
  const cur = playerName ? mRealTeam(getPlayerCurrentTeam(playerName)) : null;
  let origin = '', dests = [];
  if (cur) { origin = cur; dests = teams.filter(t => normText(t) !== normText(cur)); }
  else if (teams.length >= 2) { origin = teams[0]; dests = teams.slice(1); }
  else if (teams.length === 1) dests = [teams[0]];
  dests = dests.slice(0, 3);
  if (!cur && origin) rSet('r-origen', origin);
  if (dests.length && rSet('r-destino', dests.join(', '))) got.push('➡️ ' + mEsc((origin ? origin + ' → ' : '') + dests.join(', ')));

  const srcs = [];
  const fromUrl = url ? rSourceFromUrl(url) : '';
  if (fromUrl) srcs.push(fromUrl);
  const tn = normText(text);
  rTopSources(60).forEach(sn => { if (sn.length >= 3 && tn.includes(normText(sn)) && !srcs.some(x => x.toLowerCase() === sn.toLowerCase())) srcs.push(sn); });
  if (srcs.length && rSet('r-fuente', srcs.join(', '))) got.push('📰 ' + mEsc(srcs.join(', ')));
  if (url && rSet('r-url', url)) got.push('🔗 enlace');

  if (text) {
    let ctx = text;
    if (ctx.length > 300) { const cut = ctx.lastIndexOf('. ', 300); ctx = cut > 120 ? ctx.slice(0, cut + 1) : ctx.slice(0, 300).replace(/\s+\S*$/, '') + '…'; }
    if (rSet('r-desc', ctx)) got.push('📝 contexto');
  }
  const fg = text ? rGuessFiab(text) : null;
  if (fg && !window._rFiabTouched) { mEl('r-fiab').value = fg; rApplyUI(); got.push('⚖️ fiabilidad ' + fg + ' (sugerida)'); }

  rApplyUI(); rRefreshPreview();
  out.innerHTML = got.length ? '<b>Detectado:</b> ' + got.join(' · ') + '<br>Revisa y corrige lo que haga falta.' : 'No he reconocido jugador ni equipos: completa el resto a mano.';
}

async function rNewBlank() {
  clearRForm(); openModal('modal-r');
  setTimeout(() => mEl('r-paste').focus(), 80);
}

async function rNewFromClipboard() {
  clearRForm(); openModal('modal-r');
  let txt = '';
  try { txt = await navigator.clipboard.readText(); } catch (e) { /* sin permiso: se pega a mano */ }
  if (txt && txt.trim()) { mEl('r-paste').value = txt.trim(); rSmartFill(); showToast('⚡ Formulario rellenado desde el portapapeles: revísalo y guarda'); }
  setTimeout(() => mEl('r-paste').focus(), 80);
}

function rFindDuplicate() {
  const j = mEl('r-jugador').value.trim().toLowerCase();
  if (!j) return null;
  const k = rTeamKey(mCleanTeam(mEl('r-destino').value));
  return rumors.find(r => r.id !== editingRumorId && (r.jugador || '').trim().toLowerCase() === j && rTeamKey(r.destino) === k) || null;
}

function rRefreshPreview() {
  const box = mEl('r-preview');
  if (!box) return;
  ['jugador', 'desc'].forEach(k => mEl('r-err-' + k).classList.remove('show'));
  mEl('r-jugador').classList.remove('mv-invalid'); mEl('r-desc').classList.remove('mv-invalid');
  const j = mEl('r-jugador').value.trim();
  if (!j) { box.style.display = 'none'; return; }
  const o = mCleanTeam(mEl('r-origen').value), d = mCleanTeam(mEl('r-destino').value);
  const src = rSourceList().join(', ');
  let html = '💬 <b>' + mEsc(j) + '</b>' + (mEl('r-is-dt').checked ? ' (DT)' : '') + ': ' + mEsc(o || '—') + ' → ' + mEsc(d || '—') +
    ' · Fiabilidad <b>' + mEsc(mEl('r-fiab').value) + '</b>' + (src ? ' · ' + mEsc(src) : '');
  const dup = rFindDuplicate();
  if (dup && !editingRumorId) {
    html += '<span class="mv-warn">⚠️ Ya hay un rumor igual de ' + mEsc(dup.jugador) + ' (' + mEsc(formatDisplayDate(dup.fecha)) + (dup.fuente ? ', ' + mEsc(dup.fuente) : '') + '). ' +
      '<button type="button" onclick="rMergeIntoExisting(' + dup.id + ')">Sumar esta fuente a ese rumor</button></span>';
  }
  box.innerHTML = html;
  box.style.display = 'block';
}

function rMergeIntoExisting(id) {
  if (!isAdmin()) return;
  const review = radarCapture('r', true);
  if (review === false) return;
  const r = rumors.find(x => x.id === id);
  if (!r) return;
  const have = (r.fuente || '').split(',').map(x => x.trim()).filter(Boolean);
  rSourceList().forEach(n => { if (!have.some(x => x.toLowerCase() === n.toLowerCase())) have.push(n); });
  r.fuente = have.join(', ');
  const url = mEl('r-url').value.trim(); if (url && !r.url) r.url = url;
  const f = mEl('r-fecha').value; if (f && (!r.fecha || f > r.fecha)) r.fecha = f;
  const rank = { Baja: 0, Media: 1, Alta: 2 };
  const nf = mEl('r-fiab').value; if ((rank[nf] ?? 1) > (rank[r.fiabilidad] ?? 1)) r.fiabilidad = nf;
  radarAttach(r, review);
  sortDataByDate();
  closeModal('modal-r');
  renderRumores(); renderPlantillas(); const saved = saveData(); radarFinish(review, saved);
  showToast('➕ Fuente sumada al rumor existente de ' + r.jugador);
}

function rValidate() {
  rRefreshPreview();
  const errs = [];
  if (!mEl('r-jugador').value.trim()) errs.push(['jugador', 'r-jugador', 'Escribe el nombre del jugador.']);
  if (!mEl('r-desc').value.trim()) errs.push(['desc', 'r-desc', 'Añade el contexto del rumor (puedes usar las frases rápidas).']);
  errs.forEach(([k, id, msg]) => { const e = mEl('r-err-' + k); e.textContent = msg; e.classList.add('show'); mEl(id).classList.add('mv-invalid'); });
  if (errs.length) mEl(errs[0][1]).focus();
  return errs.length === 0;
}

function rOnKeydown(e) {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveRumor(e.shiftKey && !editingRumorId); }
  else if (e.key === 'Escape') confirmCloseModal('modal-r');
}

function saveRumor(addAnother){
  if (!isAdmin()) return;
  const review = radarCapture('r');
  if (review === false) return;
  if (review) addAnother = false;
  const editing = !!editingRumorId;
  if (!rValidate()) return;
  const j = mEl('r-jugador').value.trim();
  const d = mEl('r-desc').value.trim();
  const isDt = mEl('r-is-dt').checked;
  // "Agentes libres" no es un equipo: se guarda como "sin equipo"
  const origenVal = normalizeTeamFieldValue(mCleanTeam(mEl('r-origen').value) || '—');
  const destinoVal = normalizeTeamFieldValue(mCleanTeam(mEl('r-destino').value) || '—');
  const fiab = mEl('r-fiab').value;
  const fuente = [...new Map(rSourceList().map(x => [x.toLowerCase(), x])).values()].join(', ');
  const url = mEl('r-url').value.trim();
  const fecha = mEl('r-fecha').value || getTodayYMD();

  addNewTeams(origenVal);
  addNewTeams(destinoVal);

  if(editing) {
    const idx = rumors.findIndex(x => x.id === editingRumorId);
    if(idx !== -1) {
      const r = rumors.splice(idx, 1)[0]; 
      r.jugador = j; r.isDt = isDt; r.fiabilidad = fiab; r.origen = origenVal; r.destino = destinoVal;
      r.desc = d; r.fuente = fuente; r.url = url; r.fecha = fecha;
      rumors.unshift(r); 
    }
  } else {
    const newRumor = { id: Date.now(), jugador: j, isDt: isDt, fiabilidad: fiab, origen: origenVal, destino: destinoVal, desc: d, fuente: fuente, url: url, fecha: fecha };
    radarAttach(newRumor, review);
    rumors.unshift(newRumor);
  }
  
  sortDataByDate();
  populateAllPlayerList();
  if (addAnother && !editing) {
    // Se queda abierto: conserva fiabilidad, fuente y fecha (lo habitual al meter una tanda)
    clearRForm();
    mEl('r-fiab').value = fiab; window._rFiabTouched = true;
    mEl('r-fuente').value = fuente; mEl('r-fecha').value = fecha;
    rApplyUI(); rRefreshPreview();
    snapshotModalInputs('modal-r');
    mEl('r-paste').focus();
  } else {
    closeModal('modal-r');
  }
  showToast('✅ Rumor guardado: ' + j);
  updateStats(); 
  renderRumores(); 
  renderPlantillas();
  const saved = saveData();
  radarFinish(review, saved);
}

function updateRosterFromMovement(jugador, tipo, origen, destino, contrato, isDt, retiro) {
  let finalContrato = contrato;
  
  if (isDt && finalContrato !== '—' && !finalContrato.startsWith('DT')) {
      finalContrato = 'DT ' + finalContrato;
  } else if (isDt && finalContrato === '—') {
      finalContrato = 'DT';
  }

  // 1. BAJA: en vez de eliminar, marcar al jugador como FA o RET y moverlo a equipo especial
  if (tipo === 'Baja' && origen && origen !== '—') {
    const origens = origen.split(',').map(x=>x.trim());
    origens.forEach(o => {
      if (ROSTERS[o]) {
        // Quitar del equipo origen
        ROSTERS[o] = ROSTERS[o].filter(p => p.n.toLowerCase() !== jugador.toLowerCase());
      }
    });
    // Añadir al roster especial FA / RET
    const faTeam = retiro ? 'RETIRADOS' : 'AGENTES LIBRES';
    if (!ROSTERS[faTeam]) ROSTERS[faTeam] = [];
    // Evitar duplicados
    const exists = ROSTERS[faTeam].find(p => p.n.toLowerCase() === jugador.toLowerCase());
    if (!exists) {
      ROSTERS[faTeam].push({
        n: jugador,
        c: retiro ? 'RETIRADO' : 'FA',
        exTeam: origens[0] || '—',
        isDt
      });
    } else {
      exists.c = retiro ? 'RETIRADO' : 'FA';
      exists.exTeam = origens[0] || '—';
    }
    return;
  }

  // Si el jugador estaba en FA/RET y ahora ficha, sacarlo de ahí
  if (tipo === 'Alta' || tipo === 'Traspaso' || tipo === 'Renovación' || tipo === 'Retorno cesión') {
    ['AGENTES LIBRES', 'RETIRADOS'].forEach(faTeam => {
      if (ROSTERS[faTeam]) {
        ROSTERS[faTeam] = ROSTERS[faTeam].filter(p => p.n.toLowerCase() !== jugador.toLowerCase());
      }
    });
  }

  // 1b. CESIÓN: asegurar que el jugador SIGA (o quede) en el roster de origen
  if (tipo === 'Cesión' && origen && origen !== '—') {
    const origens = origen.split(',').map(x=>x.trim());
    origens.forEach(o => {
      if (!ROSTERS[o]) ROSTERS[o] = [];
      const exists = ROSTERS[o].find(p => p.n.toLowerCase() === jugador.toLowerCase());
      if (!exists) {
        ROSTERS[o].push({ n: jugador, c: finalContrato });
      }
    });
  }

  // 1c. ALTA / TRASPASO: a diferencia de la Cesión, aquí el jugador deja
  // definitivamente su equipo de origen, así que lo quitamos de allí
  // (antes se quedaba duplicado en el equipo viejo y en el nuevo).
  if ((tipo === 'Alta' || tipo === 'Traspaso' || tipo === 'Retorno cesión') && origen && origen !== '—') {
    const origens = origen.split(',').map(x=>x.trim());
    origens.forEach(o => {
      if (ROSTERS[o]) {
        ROSTERS[o] = ROSTERS[o].filter(p => p.n.toLowerCase() !== jugador.toLowerCase());
      }
    });
  }

  // 2. AÑADIR/ACTUALIZAR EN DESTINO
  if ((tipo === 'Alta' || tipo === 'Traspaso' || tipo === 'Cesión' || tipo === 'Retorno cesión') && destino && destino !== '—') {
    const destinos = destino.split(',').map(x=>x.trim());
    destinos.forEach(d => {
      if (!ROSTERS[d]) ROSTERS[d] = [];
      const exists = ROSTERS[d].find(p => p.n.toLowerCase() === jugador.toLowerCase());
      if (exists) {
        exists.c = finalContrato; 
      } else {
        ROSTERS[d].push({ n: jugador, c: finalContrato }); 
      }
    });
  } 
  
  // 3. RENOVACIÓN 
  else if (tipo === 'Renovación') {
    const team = (destino && destino !== '—') ? destino : origen;
    if (team && team !== '—') {
      const teams = team.split(',').map(x=>x.trim());
      teams.forEach(te => {
        if (!ROSTERS[te]) ROSTERS[te] = [];
        const exists = ROSTERS[te].find(p => p.n.toLowerCase() === jugador.toLowerCase());
        if (exists) {
          exists.c = finalContrato;
        } else {
          ROSTERS[te].push({ n: jugador, c: finalContrato });
        }
      });
    }
  }
}

function recomputePlayerRoster(jugador) {
  if (!jugador) return;
  const nameLower = jugador.toLowerCase();

  // 1. Quitar al jugador de absolutamente todas las plantillas (incluye FA/Retirados)
  Object.keys(ROSTERS).forEach(team => {
    ROSTERS[team] = ROSTERS[team].filter(p => p.n.toLowerCase() !== nameLower);
  });

  // 2. Restaurar su plantilla base original, si la tenía
  let baseTeam = null, baseEntry = null;
  Object.entries(ROSTERS_INITIAL).forEach(([team, players]) => {
    const found = players.find(p => p.n.toLowerCase() === nameLower);
    if (found) { baseTeam = team; baseEntry = found; }
  });
  if (baseTeam && baseEntry) {
    if (!ROSTERS[baseTeam]) ROSTERS[baseTeam] = [];
    ROSTERS[baseTeam].push({ ...baseEntry });
  }

  // 3. Aplicar todos sus movimientos oficiales, en orden cronológico ascendente
  const playerMovs = movements
    .filter(m => m.jugador.toLowerCase() === nameLower)
    .slice()
    .sort((a, b) => {
      const cmp = movDateValue(a.fecha).localeCompare(movDateValue(b.fecha));
      return cmp !== 0 ? cmp : (a.id - b.id);
    });

  playerMovs.forEach(m => {
    // Antes de aplicar cada movimiento por separado, volvemos a quitar al jugador
    // de todas las plantillas. Así, aunque el "origen" guardado en un movimiento
    // antiguo no coincida exactamente con dónde estaba el jugador en ese momento
    // (por ejemplo tras editar fechas), nunca se queda duplicado en dos equipos:
    // el movimiento que se aplica el último (el más reciente por fecha) es
    // siempre el que manda.
    Object.keys(ROSTERS).forEach(team => {
      ROSTERS[team] = ROSTERS[team].filter(p => p.n.toLowerCase() !== nameLower);
    });
    updateRosterFromMovement(m.jugador, m.tipo, m.origen, m.destino, m.contrato, m.isDt, m.retiro);
  });
}

function openLoanReturn(id) {
  const m = movements.find(x => x.id === id);
  if (!m) return;
  openModal('modal-m');
  clearMForm();
  mEl('m-jugador').value = m.jugador;
  mEl('m-is-dt').checked = !!m.isDt;
  mSetTipo('Retorno cesión');
  mUpdatePlayerCard();
  mRefreshPreview();
  snapshotModalInputs('modal-m');
}

function editMov(id) {
  window.brpControl?.reset();
  const m = movements.find(x => x.id === id);
  if(!m) return;
  
  editingMovId = id;
  document.getElementById('m-jugador').value = m.jugador;
  document.getElementById('m-is-dt').checked = m.isDt || false;
  document.getElementById('m-tipo').value = m.tipo;
  document.getElementById('m-origen').value = m.origen !== '—' ? m.origen : '';
  document.getElementById('m-destino').value = m.destino !== '—' ? m.destino : '';
  document.getElementById('m-contrato').value = m.contrato && m.contrato !== '—' ? m.contrato : '';
  document.getElementById('m-salario').value = m.salario || '';
  
  let f = m.fecha;
  if(f === 'Hoy' || f === 'Reciente' || !f) f = getTodayYMD();
  document.getElementById('m-fecha').value = f;

  const esRetiro = m.retiro || false;
  document.getElementById('m-retiro').checked = esRetiro;
  document.getElementById('baja-options').style.display = m.tipo === 'Baja' ? 'block' : 'none';
  document.getElementById('m-estrella').checked = m.estrella || false;
  
  document.getElementById('modal-m-title').textContent = 'Editar Movimiento';
  document.getElementById('btn-save-m').textContent = 'Guardar Cambios';
  document.getElementById('btn-save-m-another').style.display = 'none';
  document.getElementById('m-origen').dataset.auto = '';
  document.getElementById('m-destino').dataset.auto = '';
  mApplyTipoUI();
  mUpdatePlayerCard();
  mRefreshPreview();
  openModal('modal-m');
}

function saveMov(addAnother){
  if (!isAdmin()) return;
  const review = radarCapture('m');
  if (review === false) return;
  if (review) addAnother = false;
  const editing = !!editingMovId;
  if (!mValidate()) return;
  if (window.brpControl && !window.brpControl.validate()) return;

  const j = document.getElementById('m-jugador').value.trim();
  const isDt = document.getElementById('m-is-dt').checked;
  const tipoVal = document.getElementById('m-tipo').value;
  const retiroVal = tipoVal === 'Baja' && document.getElementById('m-retiro').checked;
  const estrellaVal = document.getElementById('m-estrella').checked;
  let origenRaw = mCleanTeam(document.getElementById('m-origen').value);
  let destinoRaw = mCleanTeam(document.getElementById('m-destino').value);
  // En una renovación el equipo es el mismo: basta con rellenar uno de los dos.
  if (tipoVal === 'Renovación') { if (!origenRaw) origenRaw = destinoRaw; if (!destinoRaw) destinoRaw = origenRaw; }
  // Alta de un jugador libre por una baja ya registrada: el origen es el equipo de esa baja
  if (tipoVal === 'Alta' && !origenRaw && !editing) origenRaw = mFreeAgentExTeam(j) || '';
  const origenVal = normalizeTeamFieldValue(origenRaw || '—');
  const destinoVal = normalizeTeamFieldValue(destinoRaw || '—');
  const contratoVal = document.getElementById('m-contrato').value.trim() || '—';
  // Sin fecha, el movimiento se consideraría "el más antiguo" y no pisaría a
  // los posteriores en la plantilla: por eso, si se deja vacía, se usa hoy.
  const fechaVal = document.getElementById('m-fecha').value || getTodayYMD();
  const salarioVal = document.getElementById('m-salario').value.trim();

  const dup = mFindDuplicate();
  if (dup && !confirm('Ya existe un movimiento idéntico de ' + j + ' (' + tipoVal + ', ' + formatDisplayDate(dup.fecha) + '). ¿Guardarlo de todas formas?')) return;

  addNewTeams(origenVal);
  addNewTeams(destinoVal);

  if (editing) {
    const idx = movements.findIndex(x => x.id === editingMovId);
    if (idx !== -1) {
      const m = movements.splice(idx, 1)[0];
      const previousJugador = m.jugador;
      m.jugador = j; m.isDt = isDt; m.tipo = tipoVal; m.retiro = retiroVal; m.estrella = estrellaVal;
      m.origen = origenVal; m.destino = destinoVal; m.contrato = contratoVal;
      m.salario = salarioVal; m.fecha = fechaVal;
      movements.unshift(m);
      // Recalculamos la plantilla del jugador (y la del nombre anterior, si se
      // ha renombrado) a partir de TODOS sus movimientos, en orden cronológico.
      if (previousJugador.toLowerCase() !== j.toLowerCase()) recomputePlayerRoster(previousJugador);
      recomputePlayerRoster(j);
      upsertCareerFromMovement(m);
    }
  } else {
    const newMov = {
      id: Date.now(), jugador: j, isDt: isDt, tipo: tipoVal, retiro: retiroVal, estrella: estrellaVal,
      origen: origenVal, destino: destinoVal, contrato: contratoVal, salario: salarioVal, fecha: fechaVal
    };
    radarAttach(newMov, review);
    if (!review) window.brpControl?.attach(newMov);
    movements.unshift(newMov);
    recomputePlayerRoster(j);
    upsertCareerFromMovement(newMov);
  }

  reconcileMovements();
  sortDataByDate();
  populateAllPlayerList();

  if (addAnother && !editing) {
    // Se queda abierto: mismo tipo y misma fecha (lo habitual al meter una tanda),
    // jugador y equipos en blanco.
    clearMForm();
    mSetTipo(tipoVal);
    document.getElementById('m-fecha').value = fechaVal;
    mUpdatePlayerCard();
    mRefreshPreview();
    snapshotModalInputs('modal-m');
    document.getElementById('m-jugador').focus();
  } else {
    closeModal('modal-m');
  }
  showToast('✅ ' + tipoVal + ' guardado: ' + j);
  updateStats();
  renderMov();
  renderPlantillas();
  const saved = saveData();
  radarFinish(review, saved);
  window.brpControl?.updated(saved);

  // Refrescar panel lateral si está abierto
  if (document.getElementById('player-panel').classList.contains('open')) {
    openPlayerEditPanel(currentPanelPlayer || j);
  }
}

function _r2mEsc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function _splitTeams(str) {
  if (!str || str === '—') return [];
  return str.split(',').map(t => t.trim()).filter(t => t && t !== '—');
}

function _sameTeam(a, b) {
  const n = v => normText(normalizeTeamFieldValue(v, false) || '').trim();
  return n(a) === n(b);
}

function _samePlayer(a, b) {
  return (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
}

function inferMovTipo(origen, destino) {
  const o = (origen || '').trim();
  if (o && o !== '—' && destino && _sameTeam(o, destino)) return 'Renovación';
  const on = normText(o);
  if (!o || o === '—' || on.startsWith('otros') || on.includes('agente libre')) return 'Alta';
  return 'Traspaso';
}

function openRumorToMov(rumorId) {
  if (!isAdmin()) return;
  const r = rumors.find(x => x.id === rumorId);
  if (!r) return;
  const dests = _splitTeams(r.destino);
  const origs = _splitTeams(r.origen);
  r2mState = { rumorId, dests, origs, selDest: dests.length === 1 ? dests[0] : null, selOrig: origs[0] || '' };

  document.getElementById('r2m-player').innerHTML =
    _r2mEsc(r.jugador) + (r.isDt ? ' ' + getDtBadgeHtml() : '');
  document.getElementById('r2m-meta').textContent =
    'Rumor de ' + (r.fuente || 'fuente no indicada') + ' · ' + formatDisplayDate(r.fecha) + ' · Fiabilidad ' + r.fiabilidad;

  // Origen: texto fijo si hay uno solo; desplegable si el rumor cita varios.
  const origEl = document.getElementById('r2m-origen');
  if (origs.length > 1) {
    origEl.innerHTML = '<select class="form-input" id="r2m-origen-sel" onchange="r2mState.selOrig=this.value; refreshR2m()">' +
      origs.map(o => `<option value="${_r2mEsc(o)}">${_r2mEsc(o)}</option>`).join('') + '</select>';
  } else {
    origEl.innerHTML = `<div class="r2m-fixed">${_r2mEsc(origs[0] || '— (sin equipo)')}</div>`;
  }

  // Destino: un botón por cada equipo del rumor + "Otro equipo…"
  const chips = dests.map((d, i) =>
    `<button type="button" class="r2m-chip${r2mState.selDest === d ? ' on' : ''}" onclick="pickR2mDest(${i})">${teamLogoHtml(d, 'sm')}<span>${_r2mEsc(d)}</span></button>`
  ).join('') + `<button type="button" class="r2m-chip${r2mState.selDest === '__other__' ? ' on' : ''}" onclick="pickR2mDest(-1)"><span>Otro equipo…</span></button>`;
  document.getElementById('r2m-dest-chips').innerHTML = chips;
  document.getElementById('r2m-dest-other').style.display = 'none';
  document.getElementById('r2m-dest-other-input').value = '';

  document.getElementById('r2m-tipo').dataset.touched = '0';
  document.getElementById('r2m-contrato').value = '';
  document.getElementById('r2m-salario').value = '';
  document.getElementById('r2m-fecha').value = getTodayYMD();
  document.getElementById('r2m-resolve-others').checked = true;

  refreshR2m();
  openModal('modal-r2m');
}

function pickR2mDest(i) {
  if (!r2mState) return;
  r2mState.selDest = i === -1 ? '__other__' : r2mState.dests[i];
  document.querySelectorAll('#r2m-dest-chips .r2m-chip').forEach((el, idx, all) => {
    const isOther = idx === all.length - 1;
    el.classList.toggle('on', i === -1 ? isOther : idx === i);
  });
  const otherWrap = document.getElementById('r2m-dest-other');
  otherWrap.style.display = i === -1 ? 'block' : 'none';
  if (i === -1) setTimeout(() => document.getElementById('r2m-dest-other-input').focus(), 30);
  refreshR2m();
}

function _r2mCurrentDest() {
  if (!r2mState || !r2mState.selDest) return '';
  if (r2mState.selDest === '__other__') return document.getElementById('r2m-dest-other-input').value.trim();
  return r2mState.selDest;
}

function getRumorSources(r) {
  const raw = (r && r.fuente) ? String(r.fuente) : '';
  const seen = new Set();
  const out = [];
  raw.split(/[,;\/+]/).map(x => x.trim()).filter(Boolean).forEach(x => {
    const k = normText(x);
    if (!seen.has(k)) { seen.add(k); out.push(x); }
  });
  return out.length ? out : ['Sin fuente'];
}

function _r2mSourceResult(rumor, srcIdx, destino) {
  const key = rumor.id + '|' + srcIdx;
  const manual = r2mState && r2mState.override ? r2mState.override[key] : null;
  if (manual) return manual;
  return _splitTeams(rumor.destino).some(d => _sameTeam(d, destino)) ? 'acertado' : 'fallado';
}

function setR2mSrc(key, value) {
  if (!r2mState) return;
  r2mState.override[key] = value;
  refreshR2m();
}

function refreshR2m() {
  if (!r2mState) return;
  const dest = _r2mCurrentDest();
  // Si cambia el destino, los resultados automáticos cambian: se descartan los manuales.
  if (r2mState.lastDest !== dest) { r2mState.override = {}; r2mState.lastDest = dest; }

  const tipoSel = document.getElementById('r2m-tipo');
  if (!tipoSel.dataset.touched || tipoSel.dataset.touched === '0') {
    tipoSel.value = inferMovTipo(r2mState.selOrig, dest);
  }
  const r = rumors.find(x => x.id === r2mState.rumorId);
  const box = document.getElementById('r2m-others');
  if (!r) { box.innerHTML = ''; return; }
  const others = rumors.filter(x => x.id !== r.id && _samePlayer(x.jugador, r.jugador));
  const resolveOthers = document.getElementById('r2m-resolve-others').checked;

  document.getElementById('r2m-others-wrap').style.display = others.length ? 'block' : 'none';
  document.getElementById('r2m-others-count').textContent = others.length;

  if (!dest) {
    box.innerHTML = '<div class="r2m-hint">Elige el equipo de destino para decidir qué fuentes acertaron y cuáles fallaron.</div>';
    return;
  }

  const rowsFor = (rumor) => getRumorSources(rumor).map((src, i) => {
    const res = _r2mSourceResult(rumor, i, dest);
    const key = rumor.id + '|' + i;
    return `<div class="r2m-src-row">
      <span class="r2m-src-name"><strong>${_r2mEsc(src)}</strong><em>decía ${_r2mEsc(rumor.destino)}</em></span>
      <span class="r2m-tog">
        <button type="button" class="${res === 'acertado' ? 'on ok' : ''}" onclick="setR2mSrc('${key}','acertado')">✓ Acertó</button>
        <button type="button" class="${res === 'fallado' ? 'on bad' : ''}" onclick="setR2mSrc('${key}','fallado')">✗ Falló</button>
        <button type="button" class="${res === 'omitido' ? 'on skip' : ''}" onclick="setR2mSrc('${key}','omitido')" title="No cuenta ni a favor ni en contra">— No contar</button>
      </span>
    </div>`;
  }).join('');

  let html = `<div class="r2m-hint" style="margin-bottom:4px;">Marcado según el destino elegido: tú decides el resultado de cada fuente.</div><div class="r2m-sub">Fuentes de este rumor</div>${rowsFor(r)}`;
  if (resolveOthers && others.length) {
    html += `<div class="r2m-sub">Otros rumores de ${_r2mEsc(r.jugador)}</div>` + others.map(rowsFor).join('');
  }
  box.innerHTML = html;
}

function confirmRumorToMov() {
  if (!r2mState) return;
  const r = rumors.find(x => x.id === r2mState.rumorId);
  if (!r) { closeModal('modal-r2m'); return; }
  const destRaw = _r2mCurrentDest();
  if (!destRaw) { alert('Elige el equipo de destino'); return; }

  const origenVal = normalizeTeamFieldValue(r2mState.selOrig || '—');
  const destinoVal = normalizeTeamFieldValue(destRaw);
  const contrato = document.getElementById('r2m-contrato').value.trim() || '—';
  const salario = document.getElementById('r2m-salario').value.trim();
  const fecha = document.getElementById('r2m-fecha').value || getTodayYMD();
  const tipo = document.getElementById('r2m-tipo').value;
  const resolveOthers = document.getElementById('r2m-resolve-others').checked;

  addNewTeams(origenVal);
  addNewTeams(destinoVal);

  // 1. Movimiento oficial (mismos campos y mismos efectos que "Añadir movimiento")
  const newMov = {
    id: Date.now(),
    jugador: r.jugador,
    isDt: !!r.isDt,
    tipo,
    retiro: false,
    estrella: false,
    origen: origenVal,
    destino: destinoVal,
    contrato,
    salario,
    fecha,
    rumorId: r.id
  };
  movements.unshift(newMov);
  recomputePlayerRoster(r.jugador);
  upsertCareerFromMovement(newMov);

  // 2. Rumores que se resuelven: este + (opcional) el resto del mismo jugador
  const toResolve = [r];
  if (resolveOthers) rumors.forEach(x => { if (x.id !== r.id && _samePlayer(x.jugador, r.jugador)) toResolve.push(x); });
  const originals = toResolve.map(x => JSON.parse(JSON.stringify(x)));
  const ids = new Set(toResolve.map(x => x.id));
  const now = getTodayYMD();
  toResolve.forEach(x => {
    const done = JSON.parse(JSON.stringify(x));
    // Resultado de cada fuente del rumor (el automático o el que haya marcado el admin)
    done.fuentesResultado = getRumorSources(x).map((src, i) => ({ fuente: src, estado: _r2mSourceResult(x, i, destinoVal) }));
    done.estado = _rumorOverallState(done.fuentesResultado);
    done.movId = newMov.id;
    done.destinoFinal = destinoVal;
    done.resueltoFecha = fecha || now;
    rumorsResolved.unshift(done);
  });
  rumors = rumors.filter(x => !ids.has(x.id));

  const jugador = r.jugador;
  reconcileMovements();
  sortDataByDate();
  closeModal('modal-r2m');
  updateStats();
  renderMov();
  renderRumores();
  renderPlantillas();
  saveData();
  if (document.getElementById('player-panel') && document.getElementById('player-panel').classList.contains('open')) {
    openPlayerEditPanel(currentPanelPlayer || jugador);
  }

  showToast(`✅ ${jugador}: ${origenVal} ➝ ${destinoVal} añadido a Movimientos`, () => {
    movements = movements.filter(x => x.id !== newMov.id);
    rumorsResolved = rumorsResolved.filter(x => x.movId !== newMov.id);
    originals.forEach(o => rumors.unshift(o));
    recomputePlayerRoster(jugador);
    reconcileMovements();
    sortDataByDate();
    updateStats(); renderMov(); renderRumores(); renderPlantillas(); saveData();
  }, 8000);
}

function _rumorOverallState(fr) {
  const hits = fr.filter(f => f.estado === 'acertado').length;
  const fails = fr.filter(f => f.estado === 'fallado').length;
  if (!hits && !fails) return 'omitido';
  return fails === 0 ? 'acertado' : hits === 0 ? 'fallado' : 'mixto';
}

function openRumorClose(rumorId) {
  if (!isAdmin()) return;
  const r = rumors.find(x => x.id === rumorId);
  if (!r) return;
  rcloseState = { rumorId, res: {} };
  document.getElementById('rclose-player').innerHTML = _r2mEsc(r.jugador) + (r.isDt ? ' ' + getDtBadgeHtml() : '');
  document.getElementById('rclose-meta').textContent =
    (r.origen || '—') + ' ➝ ' + (r.destino || '—') + ' · ' + formatDisplayDate(r.fecha);
  document.getElementById('rclose-nota').value = '';
  renderRcloseRows();
  openModal('modal-rclose');
}

function setRcloseSrc(i, value) {
  if (!rcloseState) return;
  rcloseState.res[i] = value;
  renderRcloseRows();
}

function setRcloseAll(value) {
  if (!rcloseState) return;
  const r = rumors.find(x => x.id === rcloseState.rumorId);
  if (!r) return;
  getRumorSources(r).forEach((_, i) => { rcloseState.res[i] = value; });
  renderRcloseRows();
}

function renderRcloseRows() {
  if (!rcloseState) return;
  const r = rumors.find(x => x.id === rcloseState.rumorId);
  if (!r) return;
  const srcs = getRumorSources(r);
  document.getElementById('rclose-rows').innerHTML = srcs.map((src, i) => {
    const res = rcloseState.res[i] || '';
    return `<div class="r2m-src-row">
      <span class="r2m-src-name"><strong>${_r2mEsc(src)}</strong><em>decía ${_r2mEsc(r.destino)}</em></span>
      <span class="r2m-tog">
        <button type="button" class="${res === 'acertado' ? 'on ok' : ''}" onclick="setRcloseSrc(${i},'acertado')">✓ Acertó</button>
        <button type="button" class="${res === 'fallado' ? 'on bad' : ''}" onclick="setRcloseSrc(${i},'fallado')">✗ Falló</button>
        <button type="button" class="${res === 'omitido' ? 'on skip' : ''}" onclick="setRcloseSrc(${i},'omitido')" title="No cuenta ni a favor ni en contra">— No contar</button>
      </span>
    </div>`;
  }).join('');
  const pending = srcs.filter((_, i) => !rcloseState.res[i]).length;
  const btn = document.getElementById('rclose-confirm');
  btn.disabled = pending > 0;
  btn.textContent = pending > 0 ? `Decide ${pending} fuente${pending > 1 ? 's' : ''} más` : 'Cerrar rumor';
}

function confirmRumorClose() {
  if (!rcloseState) return;
  const r = rumors.find(x => x.id === rcloseState.rumorId);
  if (!r) { closeModal('modal-rclose'); return; }
  const srcs = getRumorSources(r);
  if (srcs.some((_, i) => !rcloseState.res[i])) { alert('Decide el resultado de cada fuente'); return; }

  const original = JSON.parse(JSON.stringify(r));
  const done = JSON.parse(JSON.stringify(r));
  done.fuentesResultado = srcs.map((src, i) => ({ fuente: src, estado: rcloseState.res[i] }));
  done.estado = _rumorOverallState(done.fuentesResultado);
  done.destinoFinal = document.getElementById('rclose-nota').value.trim();
  done.resueltoFecha = getTodayYMD();
  rumorsResolved.unshift(done);
  rumors = rumors.filter(x => x.id !== r.id);

  closeModal('modal-rclose');
  updateStats(); renderRumores(); renderPlantillas(); saveData();
  showToast(`✔ Rumor de ${r.jugador} cerrado`, () => {
    rumorsResolved = rumorsResolved.filter(x => x.id !== done.id);
    rumors.unshift(original);
    sortDataByDate();
    updateStats(); renderRumores(); renderPlantillas(); saveData();
  }, 8000);
}

function reopenResolvedRumor(id) {
  if (!isAdmin()) return;
  const idx = rumorsResolved.findIndex(x => x.id === id);
  if (idx === -1) return;
  const r = rumorsResolved.splice(idx, 1)[0];
  delete r.estado; delete r.fuentesResultado; delete r.movId; delete r.destinoFinal; delete r.resueltoFecha;
  rumors.unshift(r);
  sortDataByDate();
  updateStats(); renderRumores(); renderPlantillas(); saveData();
  showToast(`↩ Rumor de ${r.jugador} devuelto a activos`);
}

function computeSourceStats() {
  const map = new Map();
  const bump = (name, field) => {
    name = (name || '').trim() || 'Sin fuente';
    const key = normText(name);
    if (!map.has(key)) map.set(key, { fuente: name, acertados: 0, fallados: 0, pendientes: 0 });
    map.get(key)[field]++;
  };
  rumorsResolved.forEach(r => {
    if (Array.isArray(r.fuentesResultado) && r.fuentesResultado.length) {
      r.fuentesResultado.forEach(f => { if (f.estado === 'acertado') bump(f.fuente, 'acertados'); else if (f.estado === 'fallado') bump(f.fuente, 'fallados'); });
    } else {
      // Rumores resueltos antes de existir el resultado por fuente
      getRumorSources(r).forEach(src => bump(src, r.estado === 'acertado' ? 'acertados' : 'fallados'));
    }
  });
  rumors.forEach(r => getRumorSources(r).forEach(src => bump(src, 'pendientes')));
  return [...map.values()].map(s => {
    const resueltos = s.acertados + s.fallados;
    return { ...s, resueltos, pct: resueltos ? Math.round(100 * s.acertados / resueltos) : null };
  }).sort((a, b) =>
    (b.resueltos > 0) - (a.resueltos > 0) ||
    (b.pct ?? -1) - (a.pct ?? -1) ||
    b.resueltos - a.resueltos ||
    a.fuente.localeCompare(b.fuente));
}

function clearRForm(){
  radarResetReview('r');
  editingRumorId = null;
  window._rFiabTouched = false;
  document.getElementById('modal-r-title').textContent = 'Añadir Rumor';
  document.getElementById('btn-save-r').textContent = 'Guardar Rumor';
  const another = document.getElementById('btn-save-r-another'); if (another) another.style.display = '';
  const pw = document.getElementById('r-paste-wrap'); if (pw) pw.style.display = '';
  document.getElementById('r-is-dt').checked = false;
  ['r-jugador','r-desc','r-fuente','r-url','r-origen','r-destino','r-paste'].forEach(id => {
    const el = document.getElementById(id); el.value = ''; el.dataset.sf = ''; el.dataset.auto = '';
  });
  document.getElementById('r-fiab').value = 'Media';
  document.getElementById('r-fecha').value = getTodayYMD(); // Fecha actual por defecto
  const rh = document.getElementById('r-origen-hint'); if (rh) rh.textContent = '';
  const rd = document.getElementById('r-detected'); if (rd) rd.textContent = '';
  rApplyUI();
  rUpdatePlayerCard();
  rRefreshPreview();
}

function onTipoChange() {
  const tipo = document.getElementById('m-tipo').value;
  document.getElementById('baja-options').style.display = tipo === 'Baja' ? 'block' : 'none';
  if (tipo !== 'Baja') document.getElementById('m-retiro').checked = false;
  mApplyTipoUI();
  mApplyAutoOrigin();
  mRefreshPreview();
}

function clearMForm(){
  window.brpControl?.reset();
  radarResetReview('m');
  editingMovId = null;
  document.getElementById('modal-m-title').textContent = 'Añadir Movimiento';
  document.getElementById('btn-save-m').textContent = 'Confirmar Oficial';
  const another = document.getElementById('btn-save-m-another');
  if (another) another.style.display = '';
  document.getElementById('m-is-dt').checked = false;
  document.getElementById('m-retiro').checked = false;
  document.getElementById('m-estrella').checked = false;
  document.getElementById('baja-options').style.display = 'none';
  ['m-jugador','m-contrato','m-salario', 'm-origen', 'm-destino'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('m-origen').dataset.auto = '';
  document.getElementById('m-destino').dataset.auto = '';
  document.getElementById('m-tipo').value='Alta';
  document.getElementById('m-fecha').value = getTodayYMD(); // Fecha actual por defecto
  mApplyTipoUI();
  mUpdatePlayerCard();
  mRefreshPreview();
}

function mGetNames() { if (!_mNamesCache) _mNamesCache = getAllPlayerNamesGlobal(); return _mNamesCache; }

function mCleanTeam(v) { return isNonTeam(v) ? '' : String(v || '').trim(); }

function mLev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    dp[i][j] = Math.min(dp[i-1][j] + 1, dp[i][j-1] + 1, dp[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  }
  return dp[a.length][b.length];
}

function mSuggestNames(typed) {
  const q = normText(typed.trim());
  if (q.length < 3) return [];
  const qSorted = q.split(/\s+/).sort().join(' ');
  const out = [];
  mGetNames().forEach(n => {
    const nn = normText(n);
    if (nn === q) return;
    let score = null;
    if (nn.includes(q) || (nn.length >= 4 && q.includes(nn))) score = 0;
    else {
      const d = mLev(nn, q);
      if (d <= 2) score = d;
      else {
        const nSorted = nn.split(/\s+/).sort().join(' ');
        if (nSorted === qSorted) score = 0.5;
        else if (mLev(nSorted, qSorted) <= 2) score = 1.5;
      }
    }
    if (score !== null) out.push({ n, score });
  });
  return out.sort((x, y) => x.score - y.score).slice(0, 3).map(x => x.n);
}

function mFreeAgentExTeam(name) {
  if (!name) return null;
  const k = name.toLowerCase();
  if (mRealTeam(getPlayerCurrentTeam(name))) return null; // tiene equipo: no está libre
  const ok = t => (t && t !== '—' && !isNonTeam(t)) ? t : null;
  const fa = (ROSTERS['AGENTES LIBRES'] || []).find(p => p.n.toLowerCase() === k);
  if (fa && ok(fa.exTeam)) return fa.exTeam;
  const last = mLastMovOf(name); // plan B: su último movimiento, si fue una baja
  return last && last.tipo === 'Baja' ? ok(last.origen) : null;
}

function mRealTeam(cur) { return (cur && cur.team && !M_SPECIAL_TEAMS.includes(cur.team)) ? cur.team : null; }

function mLastMovOf(name) {
  const k = name.toLowerCase();
  let best = null;
  movements.forEach(m => {
    if ((m.jugador || '').toLowerCase() !== k) return;
    if (!best || movDateValue(m.fecha).localeCompare(movDateValue(best.fecha)) > 0) best = m;
  });
  return best;
}

function mOnPlayerInput(immediate) {
  clearTimeout(_mPlayerTimer);
  mEl('m-jugador').classList.remove('mv-invalid');
  mEl('m-err-jugador').classList.remove('show');
  if (immediate === true) {
    // Al confirmar el nombre, si coincide con uno existente pero con otras
    // mayúsculas, se usa el nombre tal cual está guardado (evita duplicados).
    const typed = mEl('m-jugador').value.trim();
    const hit = typed && mGetNames().find(n => n.toLowerCase() === typed.toLowerCase());
    if (hit && hit !== typed) mEl('m-jugador').value = hit;
    return mUpdatePlayerCard();
  }
  _mPlayerTimer = setTimeout(mUpdatePlayerCard, 180);
}

function playerCardHtml(name, pickFn) {
  const E = mEsc;
  const key = name.toLowerCase();
  const cur = getPlayerCurrentTeam(name);
  const info = PLAYER_INFO[key] || {};
  const known = !!cur.team || !!(getCareerData()[key] || []).length || !!PLAYER_INFO[key];
  if (known) {
    let where;
    if (cur.team === 'AGENTES LIBRES') { const ex = mFreeAgentExTeam(name); where = '🆓 Agente libre' + (ex ? ' · salió de <b>' + E(ex) + '</b>' : ''); }
    else if (cur.team === 'RETIRADOS') where = '🏁 Retirado';
    else if (cur.team) where = '📍 Ahora en <b>' + E(cur.team) + '</b>' + (cur.contrato && cur.contrato !== '—' ? ' · contrato ' + E(cur.contrato) : '');
    else where = '📍 Sin equipo registrado ahora mismo';
    const meta = [info.posicion, info.altura ? info.altura + ' cm' : '', info.nacionalidad].filter(Boolean).map(E).join(' · ');
    const last = mLastMovOf(name);
    return '<div class="mv-pcard known">✅ <b>' + E(name) + '</b>' + (meta ? ' <span class="mv-sub">· ' + meta + '</span>' : '') +
      '<div>' + where + '</div>' +
      (last ? '<div class="mv-sub">Último movimiento: ' + E(last.tipo) + ' · ' + E(formatDisplayDate(last.fecha)) + (last.destino && last.destino !== '—' ? ' → ' + E(teamNameDisplay(last.destino)) : '') + '</div>' : '') +
      '</div>';
  }
  const sugg = mSuggestNames(name);
  return '<div class="mv-pcard new">🆕 No hay ningún jugador llamado <b>' + E(name) + '</b>: se creará al guardar.' +
    (sugg.length ? '<div class="mv-sub" style="margin-top:4px;">¿Querías decir…?</div><div class="mv-sugg">' + sugg.map(n => '<button type="button" data-n="' + E(n) + '" onclick="' + pickFn + '(this.dataset.n)">' + E(n) + '</button>').join('') + '</div>' : '') +
    '</div>';
}

function mUpdatePlayerCard() {
  const card = mEl('m-player-card');
  const name = mEl('m-jugador').value.trim();
  if (!name) { card.innerHTML = ''; mApplyAutoOrigin(); mRefreshPreview(); return; }
  card.innerHTML = playerCardHtml(name, 'mPickPlayer');
  mApplyAutoOrigin();
  mRefreshPreview();
}

function mPickPlayer(n) { mEl('m-jugador').value = n; mOnPlayerInput(true); }

function mApplyAutoOrigin() {
  if (editingMovId) return;
  const name = mEl('m-jugador').value.trim();
  const og = mEl('m-origen');
  const dg = mEl('m-destino');
  if (mEl('m-tipo').value === 'Retorno cesión') {
    // Con una cesión vigente se rellenan solos los dos equipos (al revés que en la cesión)
    const loan = name ? getActiveLoan(name) : null;
    if (!og.value.trim() || og.dataset.auto === '1') { og.value = loan ? loan.destino : ''; og.dataset.auto = loan ? '1' : ''; }
    if (!dg.value.trim() || dg.dataset.auto === '1') { dg.value = loan ? loan.origen : ''; dg.dataset.auto = loan ? '1' : ''; }
    const own = loan && (ROSTERS[loan.origen] || []).find(p => p.n.toLowerCase() === name.toLowerCase());
    const ct = mEl('m-contrato');
    if (own && own.c && own.c !== '—' && !ct.value.trim()) ct.value = own.c.replace(/^DT\s*/, '');
    return;
  }
  if (dg.dataset.auto === '1') { dg.value = ''; dg.dataset.auto = ''; }
  const isAlta = mEl('m-tipo').value === 'Alta';
  const team = name ? (mRealTeam(getPlayerCurrentTeam(name)) || (isAlta ? mFreeAgentExTeam(name) : null)) : null;
  const canAuto = !og.value.trim() || og.dataset.auto === '1';
  if (team && canAuto) { og.value = team; og.dataset.auto = '1'; }
  else if (!team && og.dataset.auto === '1') { og.value = ''; og.dataset.auto = ''; }
  if (mEl('m-tipo').value === 'Renovación' && !mEl('m-destino').value.trim() && og.value.trim()) mEl('m-destino').value = og.value.trim();
}

function mSetTipo(t) { mEl('m-tipo').value = t; onTipoChange(); }

function mApplyTipoUI() {
  const tipo = mEl('m-tipo').value;
  const r = M_TIPO_RULES[tipo] || {};
  document.querySelectorAll('#m-tipo-chips button').forEach(b => b.classList.toggle('active', b.dataset.tipo === tipo));
  mEl('m-tipo-hint').textContent = r.hint || '';
  const lab = (text, mode) => mEsc(text) + (mode === 'req' ? ' *' : ' <span class="mv-opt">(opcional)</span>');
  mEl('m-origen-label').innerHTML = r.oneOf ? mEsc(r.lo) : lab(r.lo || 'Equipo Origen', r.origen);
  mEl('m-destino-label').innerHTML = r.oneOf ? mEsc(r.ld) : lab(r.ld || 'Equipo Destino', r.destino);
  mEl('m-origen-wrap').classList.toggle('mv-dim', tipo === 'Alta' && !mEl('m-origen').value.trim());
  mEl('m-destino-wrap').classList.toggle('mv-dim', tipo === 'Baja' && !mEl('m-destino').value.trim());
  // Atajos de contrato: año de fin de las próximas temporadas
  const y = getCurrentSeasonEndYear();
  const opts = [String(y), String(y + 1), (y + 1) + '+1', String(y + 2), (y + 2) + '+1'];
  const box = mEl('m-contrato-chips');
  box.innerHTML = opts.map(o => '<button type="button" onclick="mEl(\'m-contrato\').value=\'' + o + '\'; mRefreshPreview()">' + o + '</button>').join('');
  box.style.display = tipo === 'Baja' ? 'none' : 'flex';
  if (tipo === 'Renovación' && !editingMovId && !mEl('m-destino').value.trim() && mEl('m-origen').value.trim()) mEl('m-destino').value = mEl('m-origen').value.trim();
}

function mSetFecha(daysAgo) {
  mEl('m-fecha').value = new Date(Date.now() - daysAgo * 864e5).toISOString().split('T')[0];
  mRefreshPreview();
}

function mSwapTeams() {
  const o = mEl('m-origen'), d = mEl('m-destino');
  const t = o.value; o.value = d.value; d.value = t; o.dataset.auto = '';
  mRefreshPreview();
}

function mUseCurrentTeam() {
  const team = mRealTeam(getPlayerCurrentTeam(mEl('m-jugador').value.trim()));
  if (team) { mEl('m-origen').value = team; mEl('m-origen').dataset.auto = '1'; mRefreshPreview(); }
}

function mFindDuplicate() {
  const j = mEl('m-jugador').value.trim().toLowerCase();
  if (!j) return null;
  const tipo = mEl('m-tipo').value;
  const o = (mEl('m-origen').value.trim() || '—').toLowerCase();
  const d = (mEl('m-destino').value.trim() || '—').toLowerCase();
  const f = mEl('m-fecha').value || getTodayYMD();
  return movements.find(m => m.id !== editingMovId && (m.jugador || '').toLowerCase() === j && m.tipo === tipo &&
    (m.origen || '—').toLowerCase() === o && (m.destino || '—').toLowerCase() === d && m.fecha === f) || null;
}

function mClearErrors() {
  ['jugador', 'origen', 'destino'].forEach(k => { const e = mEl('m-err-' + k); if (e) e.classList.remove('show'); });
  ['m-jugador', 'm-origen', 'm-destino'].forEach(id => mEl(id).classList.remove('mv-invalid'));
}

function mValidate() {
  mClearErrors();
  const j = mEl('m-jugador').value.trim();
  const o = mCleanTeam(mEl('m-origen').value);
  const d = mCleanTeam(mEl('m-destino').value);
  const tipo = mEl('m-tipo').value;
  const r = M_TIPO_RULES[tipo] || {};
  const errs = [];
  if (!j) errs.push(['jugador', 'm-jugador', 'Escribe el nombre del jugador.']);
  if (r.oneOf) {
    if (!o && !d) errs.push(['destino', 'm-destino', 'Indica el equipo con el que renueva.']);
  } else {
    if (r.origen === 'req' && !o) errs.push(['origen', 'm-origen', tipo === 'Baja' ? 'Indica el equipo del que sale.' : 'Indica el equipo de origen.']);
    if (r.destino === 'req' && !d) errs.push(['destino', 'm-destino', tipo === 'Alta' ? 'Indica el equipo por el que ficha.' : 'Indica el equipo de destino.']);
  }
  if ((tipo === 'Traspaso' || tipo === 'Cesión' || tipo === 'Retorno cesión') && o && d && normText(o) === normText(d)) {
    errs.push(['destino', 'm-destino', 'El destino no puede ser el mismo equipo que el origen.']);
  }
  errs.forEach(([k, id, msg]) => {
    const e = mEl('m-err-' + k); e.textContent = msg; e.classList.add('show');
    mEl(id).classList.add('mv-invalid');
  });
  if (errs.length) mEl(errs[0][1]).focus();
  return errs.length === 0;
}

function mRefreshPreview() {
  const box = mEl('m-preview');
  if (!box) return;
  const hint = mEl('m-origen-hint');
  mClearErrors();
  const j = mEl('m-jugador').value.trim();
  const tipo = mEl('m-tipo').value;
  const o = mEl('m-origen').value.trim();
  const d = mEl('m-destino').value.trim();
  const ctr = mEl('m-contrato').value.trim();
  const f = mEl('m-fecha').value;
  const retiro = tipo === 'Baja' && mEl('m-retiro').checked;
  mEl('m-origen-wrap').classList.toggle('mv-dim', tipo === 'Alta' && !o);
  mEl('m-destino-wrap').classList.toggle('mv-dim', tipo === 'Baja' && !d);

  // Aviso bajo "origen" si no coincide con donde la base de datos dice que está el jugador
  hint.innerHTML = '';
  const curTeam = (!editingMovId && j) ? mRealTeam(getPlayerCurrentTeam(j)) : null;
  if (curTeam && o && ['Baja', 'Traspaso', 'Cesión'].includes(tipo) && normText(o) !== normText(curTeam)) {
    hint.innerHTML = '⚠️ Según la base de datos, ' + mEsc(j) + ' está ahora en <b>' + mEsc(curTeam) + '</b>. <button type="button" onclick="mUseCurrentTeam()">Usar ' + mEsc(curTeam) + '</button>';
  } else if (curTeam && o && o === curTeam && mEl('m-origen').dataset.auto === '1') {
    hint.textContent = '📍 Rellenado con su equipo actual';
  } else if (!editingMovId && tipo === 'Alta' && j && o && mEl('m-origen').dataset.auto === '1' && mFreeAgentExTeam(j) === o) {
    hint.textContent = '📍 Rellenado con el equipo de su baja (ahora es agente libre)';
  }

  if (!j) { box.style.display = 'none'; return; }
  const nm = '<b>' + mEsc(j) + '</b>' + (mEl('m-is-dt').checked ? ' (DT)' : '');
  const O = o ? '<b>' + mEsc(o) + '</b>' : '…';
  const D = d ? '<b>' + mEsc(d) + '</b>' : '…';
  let msg = '';
  if (tipo === 'Alta') msg = nm + ' firma por ' + D + (o ? ', y deja la plantilla de ' + O : '') + '.';
  else if (tipo === 'Baja') msg = nm + (o ? ' sale de ' + O : ' sale de su equipo (falta indicarlo)') + (retiro ? ' y pasa a <b>Retirados</b>.' : ' y pasa a <b>Agentes Libres</b>.');
  else if (tipo === 'Traspaso') msg = nm + ' pasa de ' + O + ' a ' + D + ' (sale de la plantilla de origen).';
  else if (tipo === 'Cesión') msg = nm + ' sigue en ' + O + ' pero juega cedido en ' + D + '.';
  else if (tipo === 'Retorno cesión') msg = nm + ' termina su cesión en ' + O + ' y vuelve a ' + D + '.';
  else msg = nm + ' renueva con ' + (d ? D : O) + '.';
  if (ctr && tipo !== 'Baja') msg += ' Contrato: <b>' + mEsc(ctr) + '</b>.';

  const warns = [];
  if (!f) warns.push('Sin fecha: se guardará con la de hoy.');
  else if (f > getTodayYMD()) warns.push('La fecha es futura.');
  if (['Traspaso', 'Cesión'].includes(tipo) && o && d && normText(o) === normText(d)) warns.push('Origen y destino son el mismo equipo.');
  if (tipo === 'Baja' && j && getPlayerCurrentTeam(j).team === 'AGENTES LIBRES' && !editingMovId) warns.push(mEsc(j) + ' ya figura como agente libre.');
  if (tipo === 'Retorno cesión' && !editingMovId && !getActiveLoan(j)) warns.push(mEsc(j) + ' no tiene ninguna cesión activa registrada.');
  if (mFindDuplicate()) warns.push('Ya existe un movimiento idéntico (mismo jugador, tipo, equipos y fecha).');

  box.innerHTML = '🧾 ' + msg + warns.map(w => '<span class="mv-warn">⚠️ ' + w + '</span>').join('');
  box.style.display = 'block';
}

function mOnKeydown(e) {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    saveMov(e.shiftKey && !editingMovId);
  } else if (e.key === 'Escape') {
    confirmCloseModal('modal-m');
  }
}

function buildCompCheckboxes(containerId, selectedComps) {
  const el = document.getElementById(containerId);
  el.innerHTML = getAllCompetitions().map(c => {
    const checked = selectedComps.includes(c.key) ? 'checked' : '';
    const checkedClass = selectedComps.includes(c.key) ? 'checked' : '';
    const isCustom = CUSTOM_COMPETITIONS.some(cc => cc.key === c.key);
    const delBtn = isCustom
      ? `<button class="del-comp-btn" type="button" onclick="event.preventDefault(); removeCustomCompetition('${c.key.replace(/'/g,"\\'")}','${containerId}')" title="Eliminar competición personalizada">
          <svg width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"></path></svg>
        </button>`
      : '';
    return `<label class="comp-check-label ${checkedClass}" id="lbl-${containerId}-${c.key.replace(/\s/g,'_')}">
      <input type="checkbox" value="${c.key}" ${checked} onchange="toggleCompLabel(this)"> ${c.label}${delBtn}
    </label>`;
  }).join('');
}

function addCustomCompetition(prefix) {
  const input = document.getElementById(`${prefix}-new-comp`);
  const name = input.value.trim();
  if (!name) return;
  const all = getAllCompetitions();
  const lower = name.toLowerCase();
  if (all.some(c => c.key.toLowerCase() === lower || c.label.toLowerCase() === lower)) {
    alert('Ya existe una competición con ese nombre.');
    return;
  }
  CUSTOM_COMPETITIONS.push({ key: name, label: name });
  saveData();
  input.value = '';
  // Refrescar checkboxes manteniendo lo ya marcado
  const containerId = prefix === 'eq' ? 'eq-comp-checkboxes' : 'neweq-comp-checkboxes';
  const selected = getCheckedComps(containerId);
  selected.push(name); // marcar automáticamente la nueva
  buildCompCheckboxes(containerId, selected);
  // Si estamos en estadísticas, refrescar el selector de ligas también
  if (typeof populateStatsLigaSelect === 'function') populateStatsLigaSelect();
  updatePlantillasCompSelect();
}

function removeCustomCompetition(key, containerId) {
  if (!confirm(`¿Eliminar la competición personalizada "${key}"? Se quitará de todos los equipos que la tengan asignada.`)) return;
  CUSTOM_COMPETITIONS = CUSTOM_COMPETITIONS.filter(c => c.key !== key);
  // Quitar de todos los equipos
  Object.keys(TEAM_COMPETITIONS).forEach(team => {
    TEAM_COMPETITIONS[team] = TEAM_COMPETITIONS[team].filter(c => c !== key);
  });
  saveData();
  const selected = getCheckedComps(containerId).filter(c => c !== key);
  buildCompCheckboxes(containerId, selected);
  if (typeof populateStatsLigaSelect === 'function') populateStatsLigaSelect();
  renderPlantillas();
  updatePlantillasCompSelect();
}

function toggleCompLabel(cb) {
  cb.closest('.comp-check-label').classList.toggle('checked', cb.checked);
}

function getCheckedComps(containerId) {
  return Array.from(document.querySelectorAll(`#${containerId} input[type=checkbox]:checked`)).map(cb => cb.value);
}

function initAssociatesPicker(team) {
  const noteEl = document.getElementById('eq-parent-note');
  const parent = getParentTeam(team);
  if (parent) {
    noteEl.style.display = 'block';
    noteEl.innerHTML = `ℹ️ Este equipo ya está marcado como asociado (filial) de <strong>${parent}</strong>. Gestiona esa relación editando <strong>${parent}</strong>.`;
  } else {
    noteEl.style.display = 'none';
    noteEl.innerHTML = '';
  }
  editingTeamAssociates = getAssociatedTeams(team).slice();
  document.getElementById('eq-associate-search').value = '';
  renderAssociatesChips();
}

function renderAssociatesChips() {
  const el = document.getElementById('eq-associates-list');
  if (!editingTeamAssociates.length) {
    el.innerHTML = '<div style="font-size:12px; color:var(--text-sub);">Ningún equipo asociado todavía.</div>';
    return;
  }
  el.innerHTML = editingTeamAssociates.map(t => {
    const safe = t.replace(/'/g, "\\'");
    return `<span class="comp-check-label checked" style="cursor:default;">
      ${t}
      <button type="button" onclick="removeTeamAssociate('${safe}')" title="Quitar" style="background:none; border:none; cursor:pointer; color:inherit; margin-left:6px; padding:0; font-size:13px; line-height:1;">✕</button>
    </span>`;
  }).join('');
}

function addTeamAssociate() {
  const input = document.getElementById('eq-associate-search');
  const typed = input.value.trim();
  if (!typed) return;
  const allTeams = getAllTeams();
  const match = allTeams.find(t => t.toLowerCase() === typed.toLowerCase()) ||
    allTeams.find(t => normText(t) === normText(typed));
  if (!match) { alert(`No se encuentra ningún equipo llamado "${typed}". Elige uno de la lista sugerida.`); return; }
  if (match === editingTeamName) { alert('Un equipo no puede ser asociado de sí mismo.'); return; }
  if (getParentTeam(editingTeamName) === match) { alert(`"${match}" ya es el equipo padre de este equipo.`); return; }
  if (editingTeamAssociates.includes(match)) { input.value = ''; return; }
  editingTeamAssociates.push(match);
  input.value = '';
  renderAssociatesChips();
}

function removeTeamAssociate(team) {
  editingTeamAssociates = editingTeamAssociates.filter(t => t !== team);
  renderAssociatesChips();
}

function openEditTeamModal(team) {
  editingTeamName = team;
  document.getElementById('modal-eq-title').textContent = 'Editar: ' + team;
  document.getElementById('eq-name').value = team;

  const comps = TEAM_COMPETITIONS[team] || [];
  buildCompCheckboxes('eq-comp-checkboxes', comps);

  const tinfo = TEAM_INFO[team.toLowerCase()] || {};
  document.getElementById('eq-ciudad').value = tinfo.ciudad || '';
  document.getElementById('eq-pais').value = tinfo.pais || '';
  document.getElementById('eq-pabellon').value = tinfo.pabellon || '';
  document.getElementById('eq-capacidad').value = tinfo.capacidad || '';
  document.getElementById('eq-presidente').value = tinfo.presidente || '';
  document.getElementById('eq-fundacion').value = tinfo.fundacion || '';
  document.getElementById('eq-disolucion').value = tinfo.disolucion || '';
  document.getElementById('eq-colores').value = tinfo.colores || '';
  document.getElementById('eq-web').value = tinfo.web || '';
  document.getElementById('eq-lat').value = tinfo.lat != null ? tinfo.lat : '';
  document.getElementById('eq-lng').value = tinfo.lng != null ? tinfo.lng : '';
  document.getElementById('eq-geocode-status').textContent = '';

  // Competiciones por temporada (histórico)
  document.getElementById('eq-comp-datalist').innerHTML = getAllCompetitions().map(c => `<option value="${c.label}">`).join('');
  const historyEl = document.getElementById('eq-comp-history-list');
  historyEl.innerHTML = '';
  (TEAM_COMP_HISTORY[team] || []).forEach(entry => addTeamCompHistoryRow(entry.season, entry.seasonTo || '', (entry.comps || []).join(', ')));
  sortTeamCompHistoryRows();

  // Escudos anteriores (histórico, independiente de las temporadas/ligas)
  const logoHistEl = document.getElementById('eq-logo-history-list');
  logoHistEl.innerHTML = '';
  (TEAM_LOGO_HISTORY[team] || []).forEach(entry => addTeamLogoHistoryRow(entry.season, entry.seasonTo || '', entry.logo || ''));
  sortTeamLogoHistoryRows();

  // Nombres anteriores (con intervalo de años)
  const aliasEl = document.getElementById('eq-alias-list');
  aliasEl.innerHTML = '';
  (TEAM_ALIASES[team] || []).forEach(a => addTeamAliasRow(a.season || '', a.seasonTo || '', a.nombre || ''));
  sortTeamAliasRows();

  // Logo
  document.getElementById('eq-logo-url').value = TEAM_LOGOS[team] || '';
  previewTeamLogo('eq');

  // Equipos asociados (filiales/cantera)
  initAssociatesPicker(team);

  // Renderizar lista de jugadores con botón eliminar
  const players = ROSTERS[team] || [];
  const listEl = document.getElementById('eq-player-list');
  if (!players.length) {
    listEl.innerHTML = '<div style="font-size:13px; color:var(--text-sub); text-align:center; padding:12px;">Sin jugadores registrados</div>';
  } else {
    listEl.innerHTML = players.map((p, i) => {
      const isCoach = p.c && p.c.startsWith('DT');
      const contDisplay = p.c ? p.c : '—';
      return `<div class="eq-player-row" id="eq-prow-${i}">
        <span class="pname">${p.n}${isCoach ? ' <span style="font-size:10px;color:var(--text-sub);">[DT]</span>' : ''}</span>
        <span class="pcont">${contDisplay}</span>
        <button class="del-player-btn" onclick="removePlayerFromTeamModal(${i})" title="Eliminar jugador">
          <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"></path></svg>
        </button>
      </div>`;
    }).join('');
  }

  openModal('modal-eq');
}

function removePlayerFromTeamModal(index) {
  if (!editingTeamName) return;
  ROSTERS[editingTeamName].splice(index, 1);
  saveData();
  // Refresh the player list in the modal
  openEditTeamModal(editingTeamName);
}

function previewTeamLogo(prefix) {
  const url = document.getElementById(`${prefix}-logo-url`).value.trim();
  const img = document.getElementById(`${prefix}-logo-preview-img`);
  const placeholder = document.getElementById(`${prefix}-logo-placeholder`);
  if (url) {
    img.src = url;
    img.style.display = 'block';
    img.onerror = () => { img.style.display = 'none'; placeholder.style.display = 'flex'; };
    img.onload = () => { placeholder.style.display = 'none'; };
    placeholder.style.display = 'none';
  } else {
    img.style.display = 'none';
    placeholder.style.display = 'flex';
  }
}

function handleLogoFileUpload(event, prefix) {
  const file = event.target.files[0];
  if (!file) return;
  if (file.size > 1.5 * 1024 * 1024) {
    alert('La imagen es demasiado grande. Usa un archivo de menos de 1.5MB, o mejor, una URL.');
    event.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = (e) => {
    document.getElementById(`${prefix}-logo-url`).value = e.target.result;
    previewTeamLogo(prefix);
  };
  reader.readAsDataURL(file);
  event.target.value = '';
}

function addTeamCompHistoryRow(season = '', seasonTo = '', comps = '') {
  const container = document.getElementById('eq-comp-history-list');
  const row = document.createElement('div');
  row.className = 'tch-row';
  row.innerHTML = `
    <input type="text" class="tch-season" placeholder="Desde (ej. 2024-25)" value="${season}" onblur="sortTeamCompHistoryRows()">
    <input type="text" class="tch-season-to" placeholder="Hasta (opcional, intervalo)" value="${seasonTo}" title="Rellena esto solo si estas ligas se repiten varias temporadas seguidas, para no tener que añadir una fila por cada una" onblur="sortTeamCompHistoryRows()">
    <input type="text" class="tch-comps" placeholder="Competiciones (opcional, ej. EuroCup, ACB)" list="eq-comp-datalist" value="${comps}">
    <button type="button" class="pp-tl-action-btn del" onclick="this.parentElement.remove()" style="border:1px solid var(--border); background:var(--bg-card); flex-shrink:0;"><svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"></path></svg></button>
  `;
  container.appendChild(row);
}

function addTeamCompHistoryRowAuto() {
  const container = document.getElementById('eq-comp-history-list');
  const rows = container ? container.querySelectorAll('.tch-row') : [];
  const lastRow = rows.length ? rows[rows.length - 1] : null;
  const lastSeason = lastRow ? lastRow.querySelector('.tch-season').value.trim() : '';
  addTeamCompHistoryRow(prevSeasonLabel(lastSeason));
}

function prevSeasonLabel(season) {
  const m = (season || '').trim().match(/^(\d{4})\s*-\s*(\d{2,4})$/);
  if (!m) return '';
  const startYear = parseInt(m[1], 10);
  const prevStart = startYear - 1;
  const prevEndStr = (m[2].length === 4 || startYear % 100 === 0) ? String(startYear) : String(startYear).slice(-2);
  return `${prevStart}-${prevEndStr}`;
}

function resolveOrCreateCompetitionKey(rawName) {
  const name = (rawName || '').trim();
  if (!name) return name;
  const lower = name.toLowerCase();
  // Compara tanto contra la key interna como contra el nombre a mostrar
  // actual (que puede haber sido renombrado desde el admin, ej. ACB ->
  // "Liga Endesa"), para no crear una liga duplicada solo porque el nombre
  // visible ya no coincide con la key original.
  const match = getAllCompetitions().find(c => c.key.toLowerCase() === lower || c.label.toLowerCase() === lower);
  if (match) return match.key;
  CUSTOM_COMPETITIONS.push({ key: name, label: name });
  return name;
}

function collectTeamCompHistory() {
  return Array.from(document.querySelectorAll('#eq-comp-history-list .tch-row')).map(row => {
    const season = row.querySelector('.tch-season').value.trim();
    const seasonTo = row.querySelector('.tch-season-to').value.trim();
    const comps = row.querySelector('.tch-comps').value.trim().split(',').map(s => s.trim()).filter(Boolean)
      .map(resolveOrCreateCompetitionKey);
    const entry = { season, comps };
    // Solo se guarda "seasonTo" si de verdad define un intervalo distinto a
    // la temporada de inicio, para no arrastrar campos vacíos innecesarios.
    if (seasonTo && seasonTo.trim().toLowerCase() !== season.trim().toLowerCase()) entry.seasonTo = seasonTo;
    return entry;
  }).filter(e => e.season || e.comps.length);
}

function sortTeamCompHistoryRows() {
  const container = document.getElementById('eq-comp-history-list');
  if (!container) return;
  const rows = Array.from(container.querySelectorAll('.tch-row')).map(row => ({
    season: row.querySelector('.tch-season').value.trim(),
    seasonTo: row.querySelector('.tch-season-to').value.trim(),
    comps: row.querySelector('.tch-comps').value
  }));
  rows.sort((a, b) => {
    const rangeA = getCompHistoryEntryRange(a);
    const rangeB = getCompHistoryEntryRange(b);
    return (rangeB ? rangeB.hi : -Infinity) - (rangeA ? rangeA.hi : -Infinity);
  });
  container.innerHTML = '';
  rows.forEach(r => addTeamCompHistoryRow(r.season, r.seasonTo, r.comps));
}

function addTeamLogoHistoryRow(season = '', seasonTo = '', logo = '') {
  const container = document.getElementById('eq-logo-history-list');
  const row = document.createElement('div');
  row.className = 'tlh-row';
  row.innerHTML = `
    <input type="text" class="tlh-season" placeholder="Desde (ej. 2024-25)" value="${season}" onblur="sortTeamLogoHistoryRows()">
    <input type="text" class="tlh-season-to" placeholder="Hasta (opcional, intervalo)" value="${seasonTo}" title="Rellena esto solo si este escudo se repite varias temporadas seguidas" onblur="sortTeamLogoHistoryRows()">
    <input type="text" class="tlh-logo" placeholder="Escudo de esa época (URL)" value="${logo}" oninput="const p=this.parentElement.querySelector('.tlh-logo-preview'); p.style.display = this.value.trim() ? 'inline-block' : 'none'; p.src = this.value.trim();">
    <img loading="lazy" decoding="async" class="tlh-logo-preview" src="${logo}" style="${logo ? '' : 'display:none;'}" onerror="this.style.display='none'">
    <button type="button" class="pp-tl-action-btn del" onclick="this.parentElement.remove()" style="border:1px solid var(--border); background:var(--bg-card); flex-shrink:0;"><svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"></path></svg></button>
  `;
  container.appendChild(row);
}

function addTeamLogoHistoryRowAuto() {
  const container = document.getElementById('eq-logo-history-list');
  const rows = container ? container.querySelectorAll('.tlh-row') : [];
  const lastRow = rows.length ? rows[rows.length - 1] : null;
  const lastSeason = lastRow ? lastRow.querySelector('.tlh-season').value.trim() : '';
  addTeamLogoHistoryRow(prevSeasonLabel(lastSeason));
}

function collectTeamLogoHistory() {
  return Array.from(document.querySelectorAll('#eq-logo-history-list .tlh-row')).map(row => {
    const season = row.querySelector('.tlh-season').value.trim();
    const seasonTo = row.querySelector('.tlh-season-to').value.trim();
    const logo = row.querySelector('.tlh-logo').value.trim();
    const entry = { season, logo };
    if (seasonTo && seasonTo.trim().toLowerCase() !== season.trim().toLowerCase()) entry.seasonTo = seasonTo;
    return entry;
  }).filter(e => e.season || e.logo);
}

function sortTeamLogoHistoryRows() {
  const container = document.getElementById('eq-logo-history-list');
  if (!container) return;
  const rows = Array.from(container.querySelectorAll('.tlh-row')).map(row => ({
    season: row.querySelector('.tlh-season').value.trim(),
    seasonTo: row.querySelector('.tlh-season-to').value.trim(),
    logo: row.querySelector('.tlh-logo').value
  }));
  rows.sort((a, b) => {
    const rangeA = getCompHistoryEntryRange(a);
    const rangeB = getCompHistoryEntryRange(b);
    return (rangeB ? rangeB.hi : -Infinity) - (rangeA ? rangeA.hi : -Infinity);
  });
  container.innerHTML = '';
  rows.forEach(r => addTeamLogoHistoryRow(r.season, r.seasonTo, r.logo));
}

function addTeamAliasRow(season = '', seasonTo = '', nombre = '') {
  const container = document.getElementById('eq-alias-list');
  const row = document.createElement('div');
  row.className = 'ta-row';
  row.innerHTML = `
    <input type="text" class="ta-season" placeholder="Desde (ej. 2024-25, opcional)" value="${season}" onblur="sortTeamAliasRows()">
    <input type="text" class="ta-season-to" placeholder="Hasta (opcional, intervalo)" value="${seasonTo}" title="Rellena esto solo si este nombre se repite varias temporadas seguidas" onblur="sortTeamAliasRows()">
    <input type="text" class="ta-nombre" placeholder="Nombre anterior (ej. Fenerbahçe Beko)" value="${nombre}">
    <button type="button" class="pp-tl-action-btn del" onclick="this.parentElement.remove()" style="border:1px solid var(--border); background:var(--bg-card); flex-shrink:0;"><svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"></path></svg></button>
  `;
  container.appendChild(row);
}

function addTeamAliasRowAuto() {
  const container = document.getElementById('eq-alias-list');
  const rows = container ? container.querySelectorAll('.ta-row') : [];
  const lastRow = rows.length ? rows[rows.length - 1] : null;
  const lastSeason = lastRow ? lastRow.querySelector('.ta-season').value.trim() : '';
  addTeamAliasRow(prevSeasonLabel(lastSeason));
}

function collectTeamAliases() {
  return Array.from(document.querySelectorAll('#eq-alias-list .ta-row')).map(row => {
    const nombre = row.querySelector('.ta-nombre').value.trim();
    const season = row.querySelector('.ta-season').value.trim();
    const seasonTo = row.querySelector('.ta-season-to').value.trim();
    const alias = { nombre };
    if (season) alias.season = season;
    if (seasonTo && seasonTo.trim().toLowerCase() !== season.trim().toLowerCase()) alias.seasonTo = seasonTo;
    return alias;
  }).filter(a => a.nombre);
}

function sortTeamAliasRows() {
  const container = document.getElementById('eq-alias-list');
  if (!container) return;
  const rows = Array.from(container.querySelectorAll('.ta-row')).map(row => ({
    season: row.querySelector('.ta-season').value.trim(),
    seasonTo: row.querySelector('.ta-season-to').value.trim(),
    nombre: row.querySelector('.ta-nombre').value
  }));
  // Los nombres sin fecha (season vacía) no se reordenan por año: se dejan
  // al final, en su orden original, para no moverlos sin motivo.
  const conFecha = rows.filter(r => r.season);
  const sinFecha = rows.filter(r => !r.season);
  conFecha.sort((a, b) => {
    const rangeA = getCompHistoryEntryRange(a);
    const rangeB = getCompHistoryEntryRange(b);
    return (rangeB ? rangeB.hi : -Infinity) - (rangeA ? rangeA.hi : -Infinity);
  });
  container.innerHTML = '';
  [...conFecha, ...sinFecha].forEach(r => addTeamAliasRow(r.season, r.seasonTo, r.nombre));
}

function renameTeamEverywhere(oldName, newName) {
  const replaceInList = (str) => {
    if (!str) return str;
    return str.split(',').map(x => x.trim() === oldName ? newName : x.trim()).join(', ');
  };
  movements.forEach(m => {
    if (m.origen) m.origen = replaceInList(m.origen);
    if (m.destino) m.destino = replaceInList(m.destino);
    if (m.destinoReal) m.destinoReal = replaceInList(m.destinoReal);
  });
  rumors.forEach(r => {
    if (r.origen) r.origen = replaceInList(r.origen);
    if (r.destino) r.destino = replaceInList(r.destino);
  });
  // Trayectoria de cada jugador (etapas por equipo)
  const careerData = getCareerData();
  Object.keys(careerData).forEach(pk => {
    (careerData[pk] || []).forEach(stint => {
      if (stint.team === oldName) stint.team = newName;
    });
  });
  saveCareerData(careerData);
  // Palmarés / trofeos
  const trophyData = getTrophyData();
  const oldKey = oldName.toLowerCase();
  const newKey = newName.toLowerCase();
  if (trophyData[oldKey]) {
    const merged = trophyData[newKey] || {};
    Object.entries(trophyData[oldKey]).forEach(([comp, entries]) => {
      merged[comp] = [...(merged[comp] || []), ...entries];
    });
    trophyData[newKey] = merged;
    delete trophyData[oldKey];
    saveTrophyData(trophyData);
  }
  // Equipos asociados (filiales/cantera): si "oldName" era un equipo padre,
  // movemos su lista de asociados al nuevo nombre; si "oldName" aparecía
  // como asociado de algún otro equipo, actualizamos esa referencia también.
  if (TEAM_ASSOCIATES[oldName]) {
    TEAM_ASSOCIATES[newName] = TEAM_ASSOCIATES[oldName];
    delete TEAM_ASSOCIATES[oldName];
  }
  Object.keys(TEAM_ASSOCIATES).forEach(parent => {
    TEAM_ASSOCIATES[parent] = TEAM_ASSOCIATES[parent].map(t => t === oldName ? newName : t);
  });
  // Fichas con "doble ficha" (dualTeam) que apuntaran al nombre viejo
  Object.keys(ROSTERS).forEach(team => {
    (ROSTERS[team] || []).forEach(p => { if (p.dualTeam === oldName) p.dualTeam = newName; });
  });

  // Partidos ya importados: actualiza el nombre de equipo en "Últimos
  // Partidos" para que no se quede colgado con el nombre viejo ni se
  // duplique la próxima vez que se importe un partido suyo (el nombre
  // viejo ya queda registrado como alias en TEAM_ALIASES, ver saveTeamEdit,
  // así que matchTeamName también lo reconocerá automáticamente en
  // futuras importaciones).
  syncTeamRenameInMatches(oldName, newName);
}

function ensureCurrentSeasonInCompHistory(historyList, comps, prevComps = []) {
  const currentEndYear = getCurrentSeasonEndYear();
  const idx = historyList.findIndex(e => compHistoryEntryCoversYear(e, currentEndYear));
  const removed = (prevComps || []).filter(c => !comps.includes(c));

  if (idx === -1) {
    if (comps.length) historyList.push({ season: getCurrentSeasonLabel(), comps: comps.slice() });
    return historyList;
  }

  const entry = historyList[idx];
  const range = getCompHistoryEntryRange(entry);
  const isSingleSeason = !!range && range.lo === range.hi;
  entry.comps = entry.comps || [];
  comps.forEach(c => { if (!entry.comps.includes(c)) entry.comps.push(c); });
  if (isSingleSeason && removed.length) {
    entry.comps = entry.comps.filter(c => !removed.includes(c));
    // Si la fila se queda sin ninguna competición y no tiene más datos
    // propios (fue creada solo para esto), la quitamos del todo en vez de
    // dejar una fila vacía colgando.
    if (!entry.comps.length) historyList.splice(idx, 1);
  }
  return historyList;
}

function backfillCurrentSeasonCompHistory() {
  const statusEl = document.getElementById('admin-current-season-backfill-status');
  let touched = 0;
  getAllTeams().forEach(team => {
    const comps = TEAM_COMPETITIONS[team] || [];
    if (!comps.length) return;
    const hist = TEAM_COMP_HISTORY[team] || [];
    const before = JSON.stringify(hist);
    ensureCurrentSeasonInCompHistory(hist, comps);
    if (JSON.stringify(hist) !== before) touched++;
    if (hist.length) TEAM_COMP_HISTORY[team] = hist;
  });
  saveData();
  if (typeof renderLigas === 'function') renderLigas();
  if (statusEl) statusEl.innerHTML = `<span style="color:var(--c-green);">✅ Aplicado a ${touched} equipo(s).</span>`;
  showToast(`🔁 Temporada ${getCurrentSeasonLabel()} aplicada a ${touched} equipo(s)`);
}

function saveTeamEdit() {
  const newName = document.getElementById('eq-name').value.trim();
  if (!newName) { alert('El nombre del equipo no puede estar vacío.'); return; }
  const newComps = getCheckedComps('eq-comp-checkboxes');
  const newLogo = document.getElementById('eq-logo-url').value.trim();
  const newCompHistory = collectTeamCompHistory();
  const newLogoHistory = collectTeamLogoHistory();
  let newAliases = collectTeamAliases();
  const newAssociates = editingTeamAssociates.slice();
  const oldName = editingTeamName;
  const prevComps = TEAM_COMPETITIONS[oldName] || [];
  const prevInfo = TEAM_INFO[oldName.toLowerCase()] || {};
  const latField = document.getElementById('eq-lat').value.trim();
  const lngField = document.getElementById('eq-lng').value.trim();
  const teamInfoVals = {
    ciudad: document.getElementById('eq-ciudad').value.trim(),
    pais: document.getElementById('eq-pais').value.trim(),
    pabellon: document.getElementById('eq-pabellon').value.trim(),
    capacidad: document.getElementById('eq-capacidad').value.trim(),
    presidente: document.getElementById('eq-presidente').value.trim(),
    fundacion: document.getElementById('eq-fundacion').value.trim(),
    disolucion: document.getElementById('eq-disolucion').value.trim(),
    colores: document.getElementById('eq-colores').value.trim(),
    web: document.getElementById('eq-web').value.trim()
  };
  // Coordenadas: si el usuario ha escrito unas manualmente, mandan siempre.
  // Si no, y la ciudad/país no ha cambiado, conservamos las que ya
  // teníamos geolocalizadas automáticamente. Si la ciudad/país SÍ cambió
  // y no hay coordenadas manuales, las borramos para que se recalculen
  // solas la próxima vez que se abra el Mapa.
  const cityChanged = teamInfoVals.ciudad !== (prevInfo.ciudad || '') || teamInfoVals.pais !== (prevInfo.pais || '');
  if (latField && lngField) {
    teamInfoVals.lat = parseFloat(latField);
    teamInfoVals.lng = parseFloat(lngField);
  } else if (!cityChanged && prevInfo.lat != null && prevInfo.lng != null) {
    teamInfoVals.lat = prevInfo.lat;
    teamInfoVals.lng = prevInfo.lng;
  }

  // Renombrar si cambió
  if (newName !== oldName) {
    renameTeamEverywhere(oldName, newName);
    // Rosters
    if (ROSTERS[oldName]) { ROSTERS[newName] = ROSTERS[oldName]; delete ROSTERS[oldName]; }
    // TEAM_COMPETITIONS
    if (TEAM_COMPETITIONS[oldName]) { delete TEAM_COMPETITIONS[oldName]; }
    // TEAM_COMP_HISTORY
    if (TEAM_COMP_HISTORY[oldName]) { delete TEAM_COMP_HISTORY[oldName]; }
    // TEAM_LOGO_HISTORY
    const migratedLogoHistory = TEAM_LOGO_HISTORY[oldName] || [];
    if (TEAM_LOGO_HISTORY[oldName]) { delete TEAM_LOGO_HISTORY[oldName]; }
    // TEAM_LOGOS
    if (TEAM_LOGOS[oldName]) { delete TEAM_LOGOS[oldName]; }
    // TEAM_INFO
    if (TEAM_INFO[oldName.toLowerCase()]) { delete TEAM_INFO[oldName.toLowerCase()]; }
    // Nombres anteriores: se migran los que ya tuviera el equipo, y además se
    // registra automáticamente el nombre viejo como "nombre anterior" (sin
    // fecha, ya que no sabemos el intervalo exacto), para no tener que
    // añadirlo a mano. El histórico de escudos se migra tal cual.
    const migratedAliases = TEAM_ALIASES[oldName] || [];
    delete TEAM_ALIASES[oldName];
    newAliases = [...migratedAliases, { nombre: oldName }, ...newAliases]
      .filter((a, i, arr) => a.nombre && arr.findIndex(b => b.nombre.toLowerCase() === a.nombre.toLowerCase()) === i);
    newLogoHistory.unshift(...migratedLogoHistory);
    // EUROLEAGUE_TEAMS o CUSTOM_TEAMS
    // Si "oldName" ocupa (directamente, o porque ya se había renombrado antes)
    // una plaza fija de EUROLEAGUE_TEAMS, la conservamos: el equipo sigue
    // contando como uno de los 20 de Euroliga y mantiene su misma posición,
    // solo que mostrando el nombre nuevo (en vez de "perderse" al fondo de
    // CUSTOM_TEAMS, que es lo que pasaba antes).
    const euroSlot = EUROLEAGUE_TEAMS.includes(oldName)
      ? oldName
      : Object.keys(EUROLEAGUE_RENAMES).find(k => EUROLEAGUE_RENAMES[k] === oldName);
    if (euroSlot) {
      EUROLEAGUE_RENAMES[euroSlot] = newName;
      // Por si quedó algo colgado de una edición anterior (con el sistema viejo).
      const cli2 = CUSTOM_TEAMS.indexOf(newName);
      if (cli2 !== -1) CUSTOM_TEAMS.splice(cli2, 1);
      const hdi2 = HIDDEN_DEFAULT_TEAMS.indexOf(euroSlot);
      if (hdi2 !== -1) HIDDEN_DEFAULT_TEAMS.splice(hdi2, 1);
    } else {
      const cli = CUSTOM_TEAMS.indexOf(oldName);
      if (cli !== -1) CUSTOM_TEAMS[cli] = newName;
    }
  }

  TEAM_COMPETITIONS[newName] = newComps;
  ensureCurrentSeasonInCompHistory(newCompHistory, newComps, prevComps);
  if (newCompHistory.length) TEAM_COMP_HISTORY[newName] = newCompHistory;
  else delete TEAM_COMP_HISTORY[newName];
  if (newLogoHistory.length) TEAM_LOGO_HISTORY[newName] = newLogoHistory;
  else delete TEAM_LOGO_HISTORY[newName];
  if (newLogo) TEAM_LOGOS[newName] = newLogo;
  else delete TEAM_LOGOS[newName];

  if (newAliases.length) TEAM_ALIASES[newName] = newAliases;
  else delete TEAM_ALIASES[newName];

  const hasTeamInfo = Object.values(teamInfoVals).some(Boolean);
  if (hasTeamInfo) TEAM_INFO[newName.toLowerCase()] = teamInfoVals;
  else delete TEAM_INFO[newName.toLowerCase()];

  // Equipos asociados (filiales/cantera): se guardan tal cual se han dejado
  // marcados en el modal. Si "newName" es a su vez filial de otro equipo, no
  // debería tener sus propios asociados (la relación se define desde arriba).
  if (newAssociates.length) TEAM_ASSOCIATES[newName] = newAssociates;
  else delete TEAM_ASSOCIATES[newName];

  editingTeamName = null;
  closeModal('modal-eq');
  setTimeout(() => mirrorTeamLogos(newName), 1500);   // después del guardado de abajo
  updateTeamLists();
  renderPlantillas();
  if (typeof renderLigas === 'function') renderLigas();
  if (typeof populateStatsLigaSelect === 'function') populateStatsLigaSelect();
  saveData();
  window.brpControl?.teamChanged(oldName,newName);
}

function deleteTeamFromModal() {
  if (!editingTeamName) return;
  if (!confirm(`¿Eliminar el equipo "${editingTeamName}" y toda su plantilla? Esta acción no se puede deshacer.`)) return;
  const t = editingTeamName;
  delete ROSTERS[t];
  delete TEAM_COMPETITIONS[t];
  delete TEAM_COMP_HISTORY[t];
  delete TEAM_LOGO_HISTORY[t];
  delete TEAM_LOGOS[t];
  delete TEAM_ALIASES[t];
  // Equipos asociados: si "t" era un equipo padre, se pierde esa lista; si
  // era asociado de otro equipo, lo quitamos de esa lista. Y si algún
  // jugador tenía "doble ficha" apuntando a "t", se limpia esa referencia.
  delete TEAM_ASSOCIATES[t];
  Object.keys(TEAM_ASSOCIATES).forEach(parent => {
    TEAM_ASSOCIATES[parent] = TEAM_ASSOCIATES[parent].filter(x => x !== t);
  });
  Object.keys(ROSTERS).forEach(team => {
    (ROSTERS[team] || []).forEach(p => { if (p.dualTeam === t) delete p.dualTeam; });
  });
  // "t" puede ser directamente un nombre de EUROLEAGUE_TEAMS, o el nombre
  // ACTUAL de un equipo que ocupa una de esas plazas fijas tras renombrarse.
  // En ambos casos hay que liberar/ocultar esa plaza para que desaparezca
  // del todo (si no, al estar en EUROLEAGUE_RENAMES, seguiría reapareciendo).
  const euroSlot = EUROLEAGUE_TEAMS.includes(t)
    ? t
    : Object.keys(EUROLEAGUE_RENAMES).find(k => EUROLEAGUE_RENAMES[k] === t);
  if (euroSlot) {
    delete EUROLEAGUE_RENAMES[euroSlot];
    if (!HIDDEN_DEFAULT_TEAMS.includes(euroSlot)) HIDDEN_DEFAULT_TEAMS.push(euroSlot);
  }
  const cli = CUSTOM_TEAMS.indexOf(t);
  if (cli !== -1) CUSTOM_TEAMS.splice(cli, 1);
  editingTeamName = null;
  closeModal('modal-eq');
  updateTeamLists();
  renderPlantillas();
  saveData();
  window.brpControl?.teamChanged(t,null);
}

function openPlayerEditPanel(playerName) {
  const panel = document.getElementById('player-panel');
  const overlay = document.getElementById('pp-overlay');
  currentPanelPlayer = playerName;

  // Buscar en todas las plantillas
  let currentTeam = null, currentContract = null;
  Object.entries(ROSTERS).forEach(([team, players]) => {
    const found = players.find(p => p.n.toLowerCase() === playerName.toLowerCase());
    if (found) { currentTeam = team; currentContract = found.c; }
  });

  const ini = s => s.split(' ').slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
  document.getElementById('pp-name').textContent = playerName;
  document.getElementById('pp-team').innerHTML = currentTeam ? `${teamLogoHtml(currentTeam,'sm')} <span style="vertical-align:middle">${currentTeam}</span>` : 'Sin equipo registrado';

  // Perfil (posición, altura, nacionalidad, foto)
  const pinfo = getPlayerInfo(playerName);
  document.getElementById('pp-posicion').value = pinfo.posicion || '';
  document.getElementById('pp-altura').value = pinfo.altura || '';
  document.getElementById('pp-nacionalidad').value = pinfo.nacionalidad || '';
  document.getElementById('pp-nacionalidad2').value = pinfo.nacionalidad2 || '';
  document.getElementById('pp-foto-url').value = pinfo.foto || '';
  const fnEl = document.getElementById('pp-fecha-nac'); if (fnEl) fnEl.value = pinfo.fechaNacimiento || '';
  const pesoEl = document.getElementById('pp-peso'); if (pesoEl) pesoEl.value = pinfo.peso || '';
  const manoEl = document.getElementById('pp-mano'); if (manoEl) manoEl.value = pinfo.mano || '';
  const dorsalEl = document.getElementById('pp-dorsal'); if (dorsalEl) dorsalEl.value = pinfo.dorsal || '';
  previewPlayerPhoto();
  careerPhotoStatus('');
  renderCareerPhotoEditor();
  const nacionalidadesLabel = [pinfo.nacionalidad, pinfo.nacionalidad2].filter(Boolean).join(' / ');
  const profileBits = [pinfo.posicion, pinfo.altura ? `${pinfo.altura} cm` : '', nacionalidadesLabel].filter(Boolean);
  if (profileBits.length) {
    document.getElementById('pp-team').innerHTML += `<div style="margin-top:2px; font-size:12px; color:var(--text-sub);">${profileBits.join(' · ')}</div>`;
  }
  const avatarEl = document.getElementById('pp-avatar');
  if (pinfo.foto) {
    avatarEl.innerHTML = `<img loading="lazy" decoding="async" src="${pinfo.foto}" alt="${playerName}" decoding="async" style="width:100%; height:100%; object-fit:cover; border-radius:inherit;" onerror="this.parentElement.textContent='${ini(playerName)}';">`;
  } else {
    avatarEl.textContent = ini(playerName);
  }

  // Historial de carrera
  editingCareerId = null;
  document.getElementById('pp-career-form-wrap').style.display = 'none';
  document.getElementById('pp-career-form-wrap').innerHTML = '';
  renderCareer();

  // Notas
  const notesKey = 'em_player_notes';
  const allNotes = JSON.parse(localStorage.getItem(notesKey) || '{}');
  document.getElementById('pp-notes').value = allNotes[playerName.toLowerCase()] || '';
  document.getElementById('pp-notes-saved').classList.remove('show');

  // Stats grid
  const playerMovs = movements.filter(m => m.jugador.toLowerCase() === playerName.toLowerCase() && !m.cancelado);
  const playerRumors = rumors.filter(r => r.jugador.toLowerCase() === playerName.toLowerCase());
  const lastSalary = playerMovs.find(m => m.salario)?.salario || '—';
  const contDisplay = currentContract || '—';
  document.getElementById('pp-stats').innerHTML = `
    <div class="pp-stat"><div class="pp-stat-label">Contrato</div><div class="pp-stat-val">${contDisplay}</div></div>
    <div class="pp-stat"><div class="pp-stat-label">Último salario</div><div class="pp-stat-val" style="color:var(--c-green)">${lastSalary}</div></div>
    <div class="pp-stat"><div class="pp-stat-label">Movimientos</div><div class="pp-stat-val">${playerMovs.length}</div></div>
    <div class="pp-stat"><div class="pp-stat-label">Rumores activos</div><div class="pp-stat-val" style="color:var(--c-amber)">${playerRumors.length}</div></div>
  `;

  // Timeline movimientos
  const bcColors = { Alta:'var(--c-green)', Baja:'var(--c-red)', Renovación:'var(--c-blue)', Traspaso:'var(--c-purple)' };
  const bcBg = { Alta:'var(--c-green-bg)', Baja:'var(--c-red-bg)', Renovación:'var(--c-blue-bg)', Traspaso:'var(--c-purple-bg)' };
  const bcEmoji = { Alta:'⬆', Baja:'⬇', Renovación:'🔄', Traspaso:'↔' };
  const movEl = document.getElementById('pp-movements');
  if (!playerMovs.length) {
    movEl.innerHTML = '<div class="pp-empty">Sin movimientos oficiales registrados</div>';
  } else {
    movEl.innerHTML = playerMovs.map(m => `
      <div class="pp-timeline-item">
        <div class="pp-tl-dot" style="background:${bcBg[m.tipo]||'var(--c-gray-bg)'}; color:${bcColors[m.tipo]||'var(--c-gray)'};">${bcEmoji[m.tipo]||'•'}</div>
        <div style="flex:1; cursor:pointer;" onclick="goToMovSearch('${playerName.replace(/'/g,"\\'")}')">
          <div class="pp-tl-main">${m.tipo}: ${m.origen} → ${m.destino}</div>
          <div class="pp-tl-sub">${m.fecha||'—'}${m.contrato && m.contrato!=='—' ? ' · '+m.contrato : ''}${m.salario ? ' · '+m.salario : ''}</div>
        </div>
        <div class="pp-tl-actions">
          <button class="pp-tl-action-btn" onclick="editMovFromPanel(${m.id})" title="Editar movimiento">
            <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
          </button>
          <button class="pp-tl-action-btn del" onclick="deleteMovFromPanel(${m.id})" title="Eliminar movimiento">
            <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"></path></svg>
          </button>
        </div>
      </div>`).join('');
  }

  // Timeline rumores
  const rumEl = document.getElementById('pp-rumors');
  if (!playerRumors.length) {
    rumEl.innerHTML = '<div class="pp-empty">Sin rumores activos</div>';
  } else {
    rumEl.innerHTML = playerRumors.map(r => `
      <div class="pp-timeline-item" onclick="closePlayerPanel(); viewRumor(${r.id})">
        <div class="pp-tl-dot" style="background:var(--c-amber-bg); color:var(--c-amber);">💬</div>
        <div>
          <div class="pp-tl-main">${r.origen} → ${r.destino}</div>
          <div class="pp-tl-sub">Fiabilidad: ${r.fiabilidad} · ${r.fecha||'—'}${r.fuente ? ' · '+r.fuente : ''}</div>
        </div>
      </div>`).join('');
  }

  overlay.classList.add('open');
  panel.classList.add('open');

}

function findInvalidBestOfSeries(data) {
  const issues = [];
  (data.rounds || []).forEach(r => {
    const isGroupStage = r.type ? r.type === 'grupo' : /^Grupo\s+/i.test(r.round);
    if (isGroupStage) return;
    if (roundFormat(r) !== 'bestOf') return;
    const bestOfN = roundBestOfN(r);
    (r.matches || []).forEach(m => {
      const { extraLegs } = computeBestOfSeriesScore(m.legs || [], bestOfN);
      if (extraLegs.length) issues.push({ round: r.round, home: m.home, away: m.away, extra: extraLegs.length });
    });
  });
  return issues;
}

function extractTeamsFromResultadosData(data) {
  const teams = new Set();
  (data.rounds || []).forEach(r => (r.matches || []).forEach(m => {
    if (m.home) teams.add(m.home);
    if (m.away) teams.add(m.away);
  }));
  (data.standings || []).forEach(g => (g.table || []).forEach(row => {
    if (row.team) teams.add(row.team);
  }));
  return teams;
}

function applyResultadosDataToTeamCompHistory(data) {
  const seasonYear = parseSeasonEndYear(data.season);
  if (!seasonYear || !data.competition) return 0;
  const teams = extractTeamsFromResultadosData(data);
  const allTeams = getAllTeams();
  teams.forEach(team => {
    // Si el nombre que trae el JSON es un nombre antiguo ya registrado
    // como alias de otro equipo (por ejemplo, tras un renombrado), lo
    // llevamos al nombre canónico actual para no crear una entrada
    // duplicada en el historial.
    const alias = resolveTeamAlias(team);
    const canonical = alias ? alias.canonical : team;
    // Si el equipo del JSON todavía no existe como "Equipo" en la base de
    // datos (getAllTeams), dar de alta SOLO su TEAM_COMP_HISTORY lo deja
    // con historial pero invisible en todos lados —getTeamsForComp,
    // Equipos, Ligas, Mapa...— porque esas vistas filtran por getAllTeams.
    // Por eso primero se crea el equipo (igual que hace "+ Añadir equipo"
    // a mano en la ficha de Liga), y solo entonces se le asigna la
    // competición/temporada.
    if (!allTeams.some(t => t.toLowerCase() === canonical.toLowerCase())) {
      CUSTOM_TEAMS.push(canonical);
      ROSTERS[canonical] = ROSTERS[canonical] || [];
      TEAM_COMPETITIONS[canonical] = TEAM_COMPETITIONS[canonical] || [];
      allTeams.push(canonical);
    }
    addTeamToSeasonComp(canonical, data.competition, seasonYear);
  });
  CUSTOM_TEAMS.sort();
  return teams.size;
}

async function extractAndUploadPlayerStats(data) {
  if (!isFirebaseInitialized || !db) return 0;
  if (!data.rounds) return 0;
  
  const season = data.season;
  const comp = data.competition;
  radarStatCache.clear();
  const statsByPlayer = Object.create(null); 

  // Recolectar todos los partidos y puntos de los boxscores
  data.rounds.forEach(r => {
    const roundName = r.round;
    (r.matches || []).forEach(m => {
      (m.legs || []).forEach(leg => {
        const date = leg.date || 'Desconocida';
        
        const processPlayers = (players, equipo, rival) => {
          (players || []).forEach(p => {
            if (!p.name || /^x{1,2}$/i.test(p.name)) return;
            
            if (!statsByPlayer[p.name]) statsByPlayer[p.name] = [];
            statsByPlayer[p.name].push({
              fecha: date,
              ronda: leg.round || roundName || '',
              ...(leg.matchId?{matchId:leg.matchId}:{}),
              equipo: equipo,
              rival: rival,
              puntos: p.pts ?? null,
              t2c: p.t2c ?? null, t2i: p.t2i ?? null,
              t3c: p.t3c ?? null, t3i: p.t3i ?? null,
              tlc: p.tlc ?? null, tli: p.tli ?? null,
              rebO: p.rebO ?? null, rebD: p.rebD ?? null,
              reb: p.reb ?? null,
              ast: p.ast ?? null,
              per: p.per ?? null,
              rob: p.rob ?? null,
              tap: p.tap ?? null, pf:p.pf??null, fr:p.fr??null,
              val: p.val ?? null,
              min: p.min ?? null,
              dnp: p.dnp || false
            });
          });
        };

        processPlayers(leg.homePlayers, m.home, m.away);
        processPlayers(leg.awayPlayers, m.away, m.home);
      });
    });
  });

  const playerNames = Object.keys(statsByPlayer);
  if (playerNames.length === 0) return 0;

  // Usamos lotes (Batches) para subir los datos eficientemente
  const { writeBatch, doc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
  let batch = writeBatch(db);
  let opCount = 0;
  let totalUploaded = 0;

  for (const playerName of playerNames) {
    const safePlayerId = playerName.replace(/\//g, '_'); 
    const docId = `${season}_${slugifyCompForResultados(comp)}`;
    
    // Ruta: jugadores_stats/{nombre_jugador}/stats_temporadas/{temporada_competicion}
    const docRef = doc(db, "jugadores_stats", safePlayerId, "stats_temporadas", docId);
    
    // Ordenar cronológicamente si hay fechas
    const partidosOrdenados = statsByPlayer[playerName].sort((a, b) => {
      if (a.fecha === 'Desconocida') return 1;
      if (b.fecha === 'Desconocida') return -1;
      return a.fecha.localeCompare(b.fecha);
    });

    batch.set(docRef, {
      temporada: season,
      competicion: comp,
      equipo: partidosOrdenados[0].equipo, // Asumimos el equipo del primer partido
      partidos: partidosOrdenados
    });

    opCount++;
    totalUploaded++;

    // Firestore permite un máximo de 500 operaciones por lote
    if (opCount >= 450) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  }

  if (opCount > 0) {
    await batch.commit();
  }
  
  return totalUploaded;
}

async function importResultadosHistoricos() {
  if (!isAdmin()) return;
  const textarea = document.getElementById('admin-resultados-json');
  const statusEl = document.getElementById('admin-resultados-status');
  const raw = textarea ? textarea.value.trim() : '';
  if (!raw) { if (statusEl) statusEl.innerHTML = '<span style="color:var(--c-red);">Pega o carga primero un archivo .linked.json</span>'; return; }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    if (statusEl) statusEl.innerHTML = '<span style="color:var(--c-red);">Ese texto no es un JSON válido.</span>';
    return;
  }
  if (!data.season || !data.competition || !Array.isArray(data.rounds)) {
    if (statusEl) statusEl.innerHTML = '<span style="color:var(--c-red);">Falta "season", "competition" o "rounds" en el JSON. ¿Es el archivo .linked.json correcto?</span>';
    return;
  }
  if (!isFirebaseInitialized || !db) {
    if (statusEl) statusEl.innerHTML = '<span style="color:var(--c-red);">Firebase no está conectado ahora mismo.</span>';
    return;
  }

  const docId = resultadosDocId(data.competition, data.season);

  // Si se ha rellenado "Clasifican los primeros N", se aplica a todos los
  // grupos que NO traigan ya su propio "qualify" en el JSON (así, si algún
  // día pegas un JSON con valores distintos por grupo ya editados a mano,
  // no se pisan).
  const qualifyInput = document.getElementById('admin-resultados-qualify');
  const qualifyN = qualifyInput && qualifyInput.value ? parseInt(qualifyInput.value, 10) : null;
  if (qualifyN && Array.isArray(data.standings)) {
    data.standings.forEach(g => { if (!g.qualify) g.qualify = qualifyN; });
  }

  if (statusEl) statusEl.innerHTML = `Subiendo <b>${docId}</b>...`;

  try {
    const { doc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    await setDoc(doc(db, "resultados_historicos", docId), {
      ...data,
      importedAt: new Date().toISOString()
    });

    // NUEVO: Extraer y subir las estadísticas a la subcolección de cada jugador
    const playersTouched = await extractAndUploadPlayerStats(data);

    delete _resultadosHistCache[docId]; // fuerza a recargarlo la próxima vez que se pida
    const totalMatches = data.rounds.reduce((sum, r) => sum + r.matches.length, 0);

    // Da de alta automáticamente esta competición+temporada en el
    // historial de cada equipo que aparece en el JSON, para no tener que
    // repetirlo a mano en la pestaña "Ligas".
    const teamsTouched = applyResultadosDataToTeamCompHistory(data);
    if (teamsTouched > 0) saveDataDebounced();

    // Aviso (no bloqueante) si alguna eliminatoria "al mejor de N" trae
    // más partidos de los que caben en el formato
    const seriesIssues = findInvalidBestOfSeries(data);
    const seriesWarn = seriesIssues.length
      ? ` ⚠️ ${seriesIssues.length} eliminatoria(s) al mejor de N con partidos de más (revísalas en la ficha de Liga: ${seriesIssues.slice(0, 3).map(i => `${i.home} vs ${i.away}`).join(', ')}${seriesIssues.length > 3 ? '...' : ''}).`
      : '';

    // Modificado para mostrar los jugadores procesados
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--c-green);">✅ Importado como "${docId}" — ${data.rounds.length} rondas, ${totalMatches} partidos${data.standings ? `, ${data.standings.length} grupo(s) con clasificación` : ''}${teamsTouched ? `. Historial actualizado para ${teamsTouched} equipo(s).` : ''} <br><b>${playersTouched ? `📊 Estadísticas importadas para ${playersTouched} jugador(es).` : ''}</b></span>${seriesWarn ? `<div style="color:var(--c-red); margin-top:4px;">${seriesWarn}</div>` : ''}`;
    
    if (textarea) textarea.value = '';
    if (qualifyInput) qualifyInput.value = '';
    showToast(`Resultados de ${data.competition} ${data.season} importados`);
  } catch (e) {
    console.error(e);
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--c-red);">Error al subir a Firestore: ${e.message}</span>`;
  }
}

async function backfillTeamCompHistoryFromResultados() {
  if (!isAdmin()) return;
  const statusEl = document.getElementById('admin-resultados-backfill-status');
  if (!isFirebaseInitialized || !db) {
    if (statusEl) statusEl.innerHTML = '<span style="color:var(--c-red);">Firebase no está conectado ahora mismo.</span>';
    return;
  }
  if(!confirm('Se leerá el histórico completo de resultados. ¿Continuar con la revisión de temporadas?'))return;
  if (statusEl) statusEl.innerHTML = 'Revisando temporadas ya importadas...';
  try {
    const { collection, getDocs } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const snap = await radarFirestoreRead(()=>getDocs(collection(db, "resultados_historicos")));
    let docsCount = 0;
    let teamsTouchedTotal = 0;
    snap.forEach(docSnap => {
      const data = docSnap.data();
      if (!data || !data.season || !data.competition) return;
      docsCount++;
      teamsTouchedTotal += applyResultadosDataToTeamCompHistory(data);
    });
    if (docsCount === 0) {
      if (statusEl) statusEl.innerHTML = 'No hay ninguna temporada importada todavía.';
      return;
    }
    saveDataDebounced();
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--c-green);">✅ Revisadas ${docsCount} temporada(s) — historial actualizado (${teamsTouchedTotal} entradas equipo/temporada tocadas).</span>`;
    showToast('Historial de equipos actualizado de forma retroactiva');
  } catch (e) {
    console.error(e);
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--c-red);">Error al leer Firestore: ${e.message}</span>`;
  }
}

function loadResultadosFileIntoTextarea(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const textarea = document.getElementById('admin-resultados-json');
    if (textarea) textarea.value = e.target.result;
  };
  reader.readAsText(file);
}

function updateTrophySeasonPreview() {
  const year = parseInt(document.getElementById('trophy-year-input').value, 10);
  const el = document.getElementById('trophy-season-preview');
  el.textContent = year
    ? `→ Pertenecerá a la temporada ${seasonLabelFromEndYear(year)}`
    : 'Ej: si lo ganó en la temporada 2023-24, escribe 2024';
}

function openTrophyModal(team) {
  trophyEditingTeam = team;
  document.getElementById('trophy-modal-title').textContent = '🏆 Palmarés: ' + team;
  const comps = getTeamCompetitionOptions(team);
  const compSel = document.getElementById('trophy-comp-select');
  compSel.innerHTML = comps.length
    ? comps.map(c => `<option value="${c}">${c}</option>`).join('') + '<option value="__otra__">Otra competición…</option>'
    : '<option value="__otra__">Otra competición…</option>';
  document.getElementById('trophy-comp-other').style.display = comps.length ? 'none' : 'block';
  document.getElementById('trophy-year-input').value = '';
  updateTrophySeasonPreview();
  renderTrophyModalList();
  openModal('modal-trophy');
}

function onTrophyCompChange() {
  const sel = document.getElementById('trophy-comp-select');
  document.getElementById('trophy-comp-other').style.display = sel.value === '__otra__' ? 'block' : 'none';
}

function renderTrophyModalList() {
  const team = trophyEditingTeam;
  const listEl = document.getElementById('trophy-list');
  if (!team) return;
  const data = getTrophyData();
  const teamTrophies = data[team.toLowerCase()] || {};
  const comps = Object.keys(teamTrophies).filter(c => (teamTrophies[c] || []).length);
  if (!comps.length) {
    listEl.innerHTML = '<div class="pp-empty">Aún no hay títulos añadidos para este equipo.</div>';
    return;
  }
  listEl.innerHTML = comps.map(comp => {
    const years = (teamTrophies[comp] || []).slice().sort((a, b) => b.year - a.year);
    return `<div class="trophy-group">
      <div class="trophy-group-title">${comp}</div>
      <div class="trophy-group-chips">
        ${years.map(y => `<span class="trophy-chip">🏆 ${seasonLabelFromEndYear(y.year)}
          <button onclick="deleteTrophy('${team.replace(/'/g,"\\'")}','${comp.replace(/'/g,"\\'")}','${y.id}')" title="Eliminar">✕</button>
        </span>`).join('')}
      </div>
    </div>`;
  }).join('');
}

function addTrophy() {
  const team = trophyEditingTeam;
  if (!team) return;
  const sel = document.getElementById('trophy-comp-select');
  let comp = sel.value;
  if (comp === '__otra__') {
    comp = document.getElementById('trophy-comp-other-input').value.trim();
  }
  const year = parseInt(document.getElementById('trophy-year-input').value, 10);
  if (!comp) { alert('Indica la competición.'); return; }
  if (!year || year < 1900 || year > 2100) { alert('Indica un año válido.'); return; }

  const data = getTrophyData();
  const key = team.toLowerCase();
  if (!data[key]) data[key] = {};
  if (!data[key][comp]) data[key][comp] = [];
  // Evitar duplicados exactos (misma competición + año)
  if (data[key][comp].some(e => e.year === year)) {
    alert('Ese título ya está registrado para esa temporada.');
    return;
  }
  data[key][comp].push({ year, id: 'tr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6) });
  saveTrophyData(data);
  document.getElementById('trophy-year-input').value = '';
  renderTrophyModalList();
  showToast('🏆 Título añadido');
}

function deleteTrophy(team, comp, id) {
  const data = getTrophyData();
  const key = team.toLowerCase();
  if (!data[key] || !data[key][comp]) return;
  data[key][comp] = data[key][comp].filter(e => e.id !== id);
  if (!data[key][comp].length) delete data[key][comp];
  saveTrophyData(data);
  renderTrophyModalList();
}

function renderAdminTrophyReview() {
  const listEl = document.getElementById('admin-trophy-review-list');
  if (!listEl) return;
  const filterInput = document.getElementById('admin-trophy-filter');
  const filter = filterInput ? normText(filterInput.value.trim()) : '';
  const data = getTrophyData();
  const rows = [];
  Object.entries(data).forEach(([teamLower, comps]) => {
    const teamName = getAllTeams().find(t => t.toLowerCase() === teamLower) || teamLower;
    Object.entries(comps).forEach(([comp, entries]) => {
      (entries || []).forEach(entry => {
        rows.push({ teamLower, teamName, comp, year: entry.year, id: entry.id });
      });
    });
  });
  const filtered = filter
    ? rows.filter(r => normText(r.teamName).includes(filter) || normText(r.comp).includes(filter))
    : rows;
  filtered.sort((a, b) => a.teamName.localeCompare(b.teamName) || a.comp.localeCompare(b.comp) || b.year - a.year);

  if (!filtered.length) {
    listEl.innerHTML = '<div class="pp-empty">No hay títulos registrados todavía. Se añaden desde el botón 🏆 en la pestaña Equipos.</div>';
    return;
  }
  listEl.innerHTML = filtered.map(r => `
    <div class="admin-trophy-row">
      <div class="admin-trophy-team">${r.teamName}</div>
      <div class="admin-trophy-comp">${compBadgeHtml(r.comp, r.year)}</div>
      <input type="number" class="form-input admin-trophy-year-input" value="${r.year}" min="1900" max="2100"
        onchange="updateAdminTrophyYear('${r.teamLower.replace(/'/g,"\\'")}','${r.comp.replace(/'/g,"\\'")}','${r.id}', this.value)">
      <div class="admin-trophy-season">→ ${seasonLabelFromEndYear(r.year)}</div>
      <button class="eq-action-btn" onclick="if(confirm('¿Eliminar este título?')){deleteTrophy('${r.teamName.replace(/'/g,"\\'")}','${r.comp.replace(/'/g,"\\'")}','${r.id}'); renderAdminTrophyReview();}" title="Eliminar">🗑</button>
    </div>`).join('');
}

function updateAdminTrophyYear(teamLower, comp, id, newYearStr) {
  const newYear = parseInt(newYearStr, 10);
  if (!newYear || newYear < 1900 || newYear > 2100) { alert('Introduce un año válido.'); renderAdminTrophyReview(); return; }
  const data = getTrophyData();
  const entry = ((data[teamLower] || {})[comp] || []).find(e => e.id === id);
  if (entry) {
    entry.year = newYear;
    saveTrophyData(data);
    renderAdminTrophyReview();
    showToast('🏆 Temporada actualizada a ' + seasonLabelFromEndYear(newYear));
  }
}

function slugifyCompKey(key) {
  return (key || '').replace(/[^a-zA-Z0-9]+/g, '_');
}

function renderAdminCompetitions() {
  const listEl = document.getElementById('admin-comp-list');
  if (!listEl) return;
  const seasonLabelEl = document.getElementById('admin-current-season-label');
  if (seasonLabelEl) seasonLabelEl.textContent = getCurrentSeasonLabel();
  const filterInput = document.getElementById('admin-comp-filter');
  const filter = filterInput ? normText(filterInput.value.trim()) : '';
  const comps = getAllCompetitions().filter(c => !filter || normText(c.label).includes(filter));

  if (!comps.length) {
    listEl.innerHTML = '<div class="pp-empty">No se encuentra ninguna competición con ese filtro.</div>';
    return;
  }

  listEl.innerHTML = comps.map(c => {
    const slug = slugifyCompKey(c.key);
    const logo = COMPETITION_LOGOS[c.key] || '';
    return `
    <details class="eq-section admin-comp-row">
      <summary class="eq-header">
        <div class="eq-title-group">
          <svg class="chevron" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" onclick="event.preventDefault(); event.stopPropagation(); this.closest('details').open = !this.closest('details').open;" style="cursor:pointer;"><path d="M19 9l-7 7-7-7"></path></svg>
          ${logo ? `<img loading="lazy" decoding="async" class="comp-logo" src="${logo}" alt="${c.key}" onerror="this.style.display='none';">` : `<div class="comp-logo-placeholder" style="width:18px; height:18px; font-size:9px;">${(c.key[0]||'?').toUpperCase()}</div>`}
          <div><span class="eq-name">${c.label}</span></div>
          ${isCompetitionDissolved(c.key) ? `<span class="count-pill" style="background:var(--c-red-bg); color:var(--c-red); margin-left:6px;">Desaparecida (${COMPETITION_DISSOLUTION[c.key]})</span>` : ''}
        </div>
      </summary>
      <div class="admin-comp-body">
        <div style="margin-bottom:1rem;">
          <label>Nombre de la competición <span style="font-weight:400; color:var(--text-sub); font-size:11px;">(el identificador interno no cambia, así que renombrar no afecta a los datos ya guardados de equipos, plantillas o partidos)</span></label>
          <input class="form-input" id="acl-name-${slug}" value="${c.label}" placeholder="Nombre a mostrar">
        </div>
        <div style="margin-bottom:1rem;">
          <label>Año de disolución <span style="font-weight:400; color:var(--text-sub); font-size:11px;">(rellena solo si esta liga ya no existe, ej. "2000" o "1999-2000". Con un valor aquí, la liga pasa a mostrarse en su propio bloque de "Ligas desaparecidas" al final del apartado Ligas)</span></label>
          <input class="form-input" id="acl-dissolved-${slug}" value="${COMPETITION_DISSOLUTION[c.key] || ''}" placeholder="ej. 2000">
        </div>
        <div class="eq-logo-edit">
          <img loading="lazy" decoding="async" id="acl-modal-preview-${slug}" class="eq-logo-preview" style="${logo ? '' : 'display:none;'}" src="${logo}">
          <div id="acl-modal-placeholder-${slug}" class="eq-logo-placeholder" style="${logo ? 'display:none;' : ''}">Sin<br>logo</div>
          <div style="flex:1;">
            <label>URL del logo actual</label>
            <div style="display:flex; gap:8px;">
              <input class="form-input" id="acl-url-${slug}" value="${logo}" placeholder="https://...logo.png" oninput="previewCompLogo('${slug}')" style="flex:1;">
              <button type="button" class="btn-secondary" onclick="document.getElementById('acl-file-${slug}').click()" title="Subir imagen" style="height:40px;">📁</button>
              <input type="file" id="acl-file-${slug}" accept="image/*" style="display:none" onchange="handleCompLogoFileUpload(event,'${slug}')">
            </div>
          </div>
        </div>
        <div style="margin-bottom:1rem;">
          <label>Nombre y logo por temporada <span style="font-weight:400; color:var(--text-sub); font-size:11px;">(ej. rebrandings tipo ACB → Liga Endesa, en nombre y/o logo; si una temporada no tiene datos propios, se usa el nombre/logo actual)</span></label>
          <div id="acl-history-${slug}"></div>
          <div class="add-comp-row">
            <button type="button" onclick="addCompLogoHistoryRowAuto('${slug}')" style="width:100%;">+ Añadir temporada</button>
          </div>
        </div>
        <button class="btn-primary" onclick="saveCompetitionLogo('${c.key.replace(/'/g,"\\'")}','${slug}')" style="width:100%;">💾 Guardar cambios de ${c.label}</button>
      </div>
    </details>`;
  }).join('');

  // Rellenar el historial por temporada de cada competición (igual patrón
  // que en "Editar Equipo": limpiar el contenedor y añadir una fila por
  // cada entrada guardada).
  comps.forEach(c => {
    const slug = slugifyCompKey(c.key);
    const container = document.getElementById(`acl-history-${slug}`);
    if (!container) return;
    container.innerHTML = '';
    (COMPETITION_LOGO_HISTORY[c.key] || []).forEach(entry => addCompLogoHistoryRow(slug, entry.season, entry.logo || '', entry.name || ''));
  });
}

function previewCompLogo(slug) {
  const urlInput = document.getElementById(`acl-url-${slug}`);
  const img = document.getElementById(`acl-modal-preview-${slug}`);
  const placeholder = document.getElementById(`acl-modal-placeholder-${slug}`);
  if (!urlInput || !img || !placeholder) return;
  const url = urlInput.value.trim();
  if (url) {
    img.src = url;
    img.style.display = 'block';
    img.onerror = () => { img.style.display = 'none'; placeholder.style.display = 'flex'; };
    img.onload = () => { placeholder.style.display = 'none'; };
    placeholder.style.display = 'none';
  } else {
    img.style.display = 'none';
    placeholder.style.display = 'flex';
  }
}

function handleCompLogoFileUpload(event, slug) {
  const file = event.target.files[0];
  if (!file) return;
  if (file.size > 1.5 * 1024 * 1024) {
    alert('La imagen es demasiado grande. Usa un archivo de menos de 1.5MB, o mejor, una URL.');
    event.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = (e) => {
    document.getElementById(`acl-url-${slug}`).value = e.target.result;
    previewCompLogo(slug);
  };
  reader.readAsDataURL(file);
  event.target.value = '';
}

function addCompLogoHistoryRow(slug, season = '', logo = '', name = '') {
  const container = document.getElementById(`acl-history-${slug}`);
  if (!container) return;
  const row = document.createElement('div');
  row.className = 'tch-row acl-hist-row';
  row.innerHTML = `
    <input type="text" class="acl-season" placeholder="Temporada (ej. 2015-16)" value="${season}">
    <input type="text" class="acl-name" placeholder="Nombre esa temporada (opcional, ej. Liga Endesa)" value="${name}">
    <input type="text" class="acl-logo" placeholder="Logo de esa temporada (URL, opcional)" value="${logo}" oninput="const p=this.parentElement.querySelector('.acl-logo-preview'); p.style.display = this.value.trim() ? 'inline-block' : 'none'; p.src = this.value.trim();">
    <img loading="lazy" decoding="async" class="acl-logo-preview tch-logo-preview" src="${logo}" style="${logo ? '' : 'display:none;'}" onerror="this.style.display='none'">
    <button type="button" class="pp-tl-action-btn del" onclick="this.parentElement.remove()" style="border:1px solid var(--border); background:var(--bg-card); flex-shrink:0;"><svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"></path></svg></button>
  `;
  container.appendChild(row);
}

function addCompLogoHistoryRowAuto(slug) {
  const container = document.getElementById(`acl-history-${slug}`);
  const rows = container ? container.querySelectorAll('.acl-hist-row') : [];
  const lastSeason = rows.length ? rows[rows.length - 1].querySelector('.acl-season').value.trim() : '';
  addCompLogoHistoryRow(slug, prevSeasonLabel(lastSeason));
}

function collectCompLogoHistory(slug) {
  const container = document.getElementById(`acl-history-${slug}`);
  if (!container) return [];
  return Array.from(container.querySelectorAll('.acl-hist-row')).map(row => {
    const season = row.querySelector('.acl-season').value.trim();
    const logo = row.querySelector('.acl-logo').value.trim();
    const name = row.querySelector('.acl-name').value.trim();
    return { season, logo, name };
  }).filter(e => e.season || e.logo || e.name);
}

function saveCompetitionLogo(compKey, slug) {
  const urlInput = document.getElementById(`acl-url-${slug}`);
  const url = urlInput ? urlInput.value.trim() : '';
  if (url) COMPETITION_LOGOS[compKey] = url; else delete COMPETITION_LOGOS[compKey];

  const history = collectCompLogoHistory(slug);
  if (history.length) COMPETITION_LOGO_HISTORY[compKey] = history; else delete COMPETITION_LOGO_HISTORY[compKey];

  // Nombre a mostrar: si coincide con el nombre "de fábrica" de la
  // competición (o está vacío), se quita el override y se vuelve al
  // nombre original; si no, se guarda como nombre personalizado. La
  // "key" interna nunca se toca, así que no afecta a datos ya guardados.
  const nameInput = document.getElementById(`acl-name-${slug}`);
  const newLabel = nameInput ? nameInput.value.trim() : '';
  const original = [...ALL_COMPETITIONS, ...CUSTOM_COMPETITIONS].find(c => c.key === compKey);
  const defaultLabel = original ? original.label : compKey;
  if (!newLabel) {
    delete COMPETITION_LABEL_OVERRIDES[compKey];
  } else if (newLabel === defaultLabel) {
    delete COMPETITION_LABEL_OVERRIDES[compKey];
  } else {
    COMPETITION_LABEL_OVERRIDES[compKey] = newLabel;
  }

  const dissolvedInput = document.getElementById(`acl-dissolved-${slug}`);
  const dissolvedYear = dissolvedInput ? dissolvedInput.value.trim() : '';
  if (dissolvedYear) COMPETITION_DISSOLUTION[compKey] = dissolvedYear; else delete COMPETITION_DISSOLUTION[compKey];

  saveData();
  renderAdminCompetitions();
  // Refrescar cualquier vista visible que pueda mostrar badges/logos/nombres
  // de esta competición, para que el cambio se note al momento sin recargar.
  if (typeof renderPlantillas === 'function') renderPlantillas();
  if (typeof renderAdminTrophyReview === 'function') renderAdminTrophyReview();
  if (typeof renderLigas === 'function') renderLigas();
  if (typeof populateStatsLigaSelect === 'function') populateStatsLigaSelect();
  if (typeof updatePlantillasCompSelect === 'function') updatePlantillasCompSelect();
  showToast(`🏅 Cambios de ${newLabel || compKey} guardados`);
}

function createCompetitionFromAdmin() {
  const input = document.getElementById('admin-new-comp-name');
  const name = input ? input.value.trim() : '';
  if (!name) { showToast('Escribe un nombre para la nueva liga.'); return; }
  const all = getAllCompetitions();
  const lower = name.toLowerCase();
  if (all.some(c => c.key.toLowerCase() === lower || c.label.toLowerCase() === lower)) {
    alert('Ya existe una competición con ese nombre.');
    return;
  }
  CUSTOM_COMPETITIONS.push({ key: name, label: name });
  saveData();
  input.value = '';
  renderAdminCompetitions();
  if (typeof populateStatsLigaSelect === 'function') populateStatsLigaSelect();
  if (typeof renderLigas === 'function') renderLigas();
  if (typeof updatePlantillasCompSelect === 'function') updatePlantillasCompSelect();
  showToast(`🏆 Liga "${name}" creada. Ya puedes asignarla a equipos desde su ficha.`);
}

function backfillCareerFromMovements() {
  if (!confirm('Esto revisará todos los movimientos oficiales guardados y añadirá o actualizará las etapas de carrera de cada jugador automáticamente. Las etapas añadidas a mano no se eliminan. ¿Continuar?')) return;
  const chronological = activeMovements().filter(m=>/^\d{4}-\d\d-\d\d/.test(m.fecha)).sort((a, b) => {
    const pa = (!a.fecha || a.fecha === 'Hoy' || a.fecha === 'Reciente') ? '2024-01-01' : a.fecha;
    const pb = (!b.fecha || b.fecha === 'Hoy' || b.fecha === 'Reciente') ? '2024-01-01' : b.fecha;
    return pa.localeCompare(pb);
  });
  const career=getCareerData();
  chronological.forEach(mov => upsertCareerFromMovement(mov,career));
  saveCareerData(career);
  saveData();
  populateFpTemporadaSelect();
  if (currentPanelPlayer) renderCareer();
  showToast(`✓ Historial de carrera regenerado a partir de ${chronological.length} movimientos`);
}

function renderCareer() {
  if (!currentPanelPlayer) return;
  // Se presenta la etapa más reciente primero, igual que en la ficha pública.
  const career = getPlayerCareerWithIds(currentPanelPlayer);
  const el = document.getElementById('pp-career');

  const sorted = orderedCareer(currentPanelPlayer,career).reverse();

  if (!sorted.length) {
    el.innerHTML = '<div class="pp-empty">Sin etapas registradas. Añade los clubes y temporadas en los que ha jugado.</div>';
    return;
  }

  el.innerHTML = sorted.map((c, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === sorted.length - 1;
    const years = c.from && c.to ? `${c.from}–${c.to}` : c.from ? `${c.from}–actualidad` : '—';
    const hasSalary = (c.salarios && Object.keys(c.salarios).length > 0) || c.salario;
    // Si la etapa se guardó con un nombre anterior del equipo (ver alias en
    // el editor de equipo), mostramos ese nombre/escudo de época en vez del
    // actual, aunque por debajo cuente como el mismo club (c.team).
    const displayName = c.aliasNombre || c.team;
    const displayLogo = getStintLogoHtml(c, 'sm');

    return `<div class="pp-career-row" data-id="${c.id}">
      <div class="pcr-top">
        <div class="pcr-move-buttons">
          <button class="pcr-move-btn" onclick="moveCareerStint('${c.id}','up')" title="Subir etapa" ${isFirst ? 'disabled' : ''}>
            <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path d="M18 15l-6-6-6 6"></path></svg>
          </button>
          <button class="pcr-move-btn" onclick="moveCareerStint('${c.id}','down')" title="Bajar etapa" ${isLast ? 'disabled' : ''}>
            <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"></path></svg>
          </button>
        </div>
        <div class="pcr-team">
          ${displayLogo}
          <span title="${c.aliasNombre ? displayName + ' (hoy: ' + c.team + ')' : displayName}">${displayName}</span>
        </div>
        <div class="pp-career-actions">
          <button class="pp-tl-action-btn" onclick="editCareerStint('${c.id}')" title="Editar etapa">
            <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
          </button>
          <button class="pp-tl-action-btn del" onclick="deleteCareerStint('${c.id}')" title="Eliminar etapa">
            <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"></path></svg>
          </button>
        </div>
      </div>
      <div class="pcr-bottom">
        <div class="pcr-years">${years}</div>
        ${c.vinculo === 'cedido' ? `<span class="comp-badge" style="font-size:10px; background:var(--brand-orange-bg); color:var(--brand-ink);">🔄 Cedido</span>` : ''}
        ${c.vinculo === 'two_way' ? `<span class="comp-badge" style="font-size:10px; background:var(--brand-purple-bg); color:var(--brand-purple);">⇄ Two-Way</span>` : ''}
        ${c.comp ? compBadgeHtml(c.comp, c.to || c.from, 'font-size:10px;') : ''}
        ${c.contrato ? `<div class="pcr-cont">${c.contrato}</div>` : ''}
        ${hasSalary ? `<div title="Salario registrado" style="font-size:13px; cursor:help;">💰</div>` : ''}
      </div>
    </div>`;
  }).join('');
}

function moveCareerStint(id, direction) {
  if (!currentPanelPlayer) return;
  const data = getCareerData();
  const key = currentPanelPlayer.toLowerCase();
  const stints = data[key] || [];
  const sorted = orderedCareer(currentPanelPlayer,stints).reverse();
  const idx = sorted.findIndex(s => s.id === id);
  if (idx === -1) return;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= sorted.length) return;
  if (+sorted[idx].from!==+sorted[swapIdx].from) return showToast('Para cambiar el año de inicio, edita la etapa.');
  const copy=sorted.map(s=>({...s}));
  [copy[idx],copy[swapIdx]]=[copy[swapIdx],copy[idx]];
  copy.forEach((s,i)=>s.order=copy.length-1-i);
  if(orderedCareer(currentPanelPlayer,copy).reverse().some((s,i)=>s!==copy[i]))return showToast('Los movimientos fechados fijan este orden. Revisa las fechas del fichaje.');
  copy.forEach(s=>stints.find(t=>t.id===s.id).order=s.order);
  saveCareerData(data);
  saveData();
  renderCareer();
}

function toggleCargoField() {
  const rol = document.getElementById('pcf-rol').value;
  document.getElementById('pcf-cargo-wrap').style.display = rol === 'Entrenador' ? 'block' : 'none';
}

function toggleCareerForm() {
  const wrap = document.getElementById('pp-career-form-wrap');
  if (wrap.style.display === 'none') {
    editingCareerId = null;

    // Novedad: Calcular el último año jugado para pre-rellenarlo
    let defaultFrom = '';
    if (currentPanelPlayer) {
        const career = getPlayerCareerWithIds(currentPanelPlayer);
        if (career.length > 0) {
            // Encuentra el año "to" más alto registrado
            const lastYear = Math.max(...career.map(c => c.to || 0));
            if (lastYear > 0) defaultFrom = lastYear;
        }
    }

    showCareerForm({ from: defaultFrom }); // Le pasamos el año pre-calculado
  } else {
    wrap.style.display = 'none';
    wrap.innerHTML = '';
  }
}

function showCareerForm(stint) {
  const wrap = document.getElementById('pp-career-form-wrap');
  const currentYear = new Date().getFullYear();

  wrap.innerHTML = `
    <div class="pp-career-form">
      <div style="grid-column:1 / -1;">
        <label>Equipo</label>
        <input type="text" id="pcf-team" list="team-list" placeholder="Escribe o elige un equipo..." value="${stint ? (stint.aliasNombre || stint.team || '') : ''}" style="width:100%;">
      </div>
      <div>
        <label>Etapa como</label>
        <select id="pcf-rol" onchange="toggleCargoField()">
          <option value="Jugador" ${(!stint || !stint.rol || stint.rol === 'Jugador') ? 'selected' : ''}>🏀 Jugador</option>
          <option value="Entrenador" ${stint && stint.rol === 'Entrenador' ? 'selected' : ''}>🧑‍💼 Entrenador</option>
        </select>
      </div>
      <div id="pcf-cargo-wrap" style="display:${stint && stint.rol === 'Entrenador' ? 'block' : 'none'};">
        <label>Cargo técnico</label>
        <input type="text" id="pcf-cargo" placeholder="Ej. Primer entrenador, Asistente..." value="${stint ? stint.cargo || '' : ''}">
      </div>
      <div>
        <label>Desde</label>
        <input type="number" id="pcf-from" placeholder="${currentYear}" value="${stint ? stint.from || '' : ''}" min="1990" max="2099" onchange="autoFillSalaries()">
      </div>
      <div>
        <label>Hasta</label>
        <input type="number" id="pcf-to" placeholder="Actual" value="${stint ? stint.to || '' : ''}" min="1990" max="2099" onchange="autoFillSalaries()">
      </div>
      <div>
        <label>Contrato</label>
        <input type="text" id="pcf-contrato" placeholder="Ej. Cesión..." value="${stint ? stint.contrato || '' : ''}">
      </div>
      <div>
        <label>Situación</label>
        <select id="pcf-vinculo">
          <option value="" ${(!stint || !stint.vinculo) ? 'selected' : ''}>Plantilla (normal)</option>
          <option value="cedido" ${stint && stint.vinculo === 'cedido' ? 'selected' : ''}>🔄 Cedido (préstamo)</option>
          <option value="two_way" ${stint && stint.vinculo === 'two_way' ? 'selected' : ''}>⇄ Two-Way (NBA/G-League)</option>
        </select>
      </div>
      <div>
        <label>Competición</label>
        <input type="text" id="pcf-comp" placeholder="Ej. EuroLeague..." list="pcf-comp-list" value="${stint ? stint.comp || '' : ''}">
        <datalist id="pcf-comp-list">${getAllCompetitions().map(c=>`<option value="${c.label}">`).join('')}</datalist>
      </div>
      
      <div class="pcf-salaries-wrap">
        <label style="font-size:11px; font-weight:600; color:var(--text-main);">Desglose salarial por temporada</label>
        <div id="pcf-salarios-list"></div>
        <button type="button" class="pcf-btn-add-salary" onclick="window.addSalaryRow()">+ Añadir salario por año</button>
      </div>

      <div class="pp-career-form-actions">
        <button class="pp-career-cancel" onclick="toggleCareerForm()">Cancelar</button>
        <button class="pp-career-save" onclick="saveCareerStint()">Guardar etapa</button>
      </div>
    </div>
  `;
  wrap.style.display = 'block';

  // Lógica para añadir salarios dinámicamente
  window.addSalaryRow = function(year = '', val = '') {
      const container = document.getElementById('pcf-salarios-list');
      const row = document.createElement('div');
      row.className = 'pcf-salary-row';
      row.innerHTML = `
          <input type="text" class="pcf-s-year" placeholder="Año (ej. 2024)" value="${year}" style="width:100px;">
          <input type="text" class="pcf-s-val" placeholder="Salario (ej. 500k)" value="${val}" style="flex:1;">
          <button type="button" class="pp-tl-action-btn del" onclick="this.parentElement.remove()" style="border:1px solid var(--border); background:var(--bg-card);"><svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"></path></svg></button>
      `;
      container.appendChild(row);
  };

  // Novedad: auto-genera las filas de salario en blanco al rellenar Desde/Hasta
  window.autoFillSalaries = function() {
      const from = parseInt(document.getElementById('pcf-from').value);
      const to = parseInt(document.getElementById('pcf-to').value);
      const container = document.getElementById('pcf-salarios-list');

      // Solo autogenera si has puesto ambos años y la lista de salarios está vacía
      if (from && to && from < to && container.children.length === 0) {
          for (let y = from; y < to; y++) {
              window.addSalaryRow(`${y}-${y + 1}`, '');
          }
      }
  };

  // Cargar salarios existentes si estamos editando
  let salariosObj = stint ? (stint.salarios || {}) : {};
  if (stint && stint.salario && Object.keys(salariosObj).length === 0) {
      salariosObj["General"] = stint.salario; // migración por si guardaste un único salario antes
  }
  // Mostrarlos ya ordenados por temporada para no liarse al editar
  Object.entries(salariosObj)
    .sort((a, b) => parseSeasonYear(a[0]) - parseSeasonYear(b[0]))
    .forEach(([y, v]) => window.addSalaryRow(y, v));
}

function editCareerStint(id) {
  if (!currentPanelPlayer) return;
  editingCareerId = id;
  const career = getPlayerCareerWithIds(currentPanelPlayer);
  const stint = career.find(s => s.id === id);
  showCareerForm(stint);
}

function saveCareerStint() {
  if (!currentPanelPlayer) return;
  const team = document.getElementById('pcf-team').value.trim();
  if (!team) { alert('Escribe el nombre de un equipo.'); return; }

  // Si el nombre escrito coincide con un nombre anterior registrado para
  // algún equipo (ver "Nombres anteriores" en el editor de equipo), la etapa
  // se asigna al equipo actual (para que las estadísticas, trofeos y filtros
  // agrupen bien todo bajo el mismo club), pero se conserva el nombre con el
  // que se jugó en aquel momento para mostrarlo en la etapa. El escudo de
  // esa época (si lo hay) se busca aparte, por año, en "Escudos anteriores".
  const aliasHit = resolveTeamAlias(team);
  const finalTeam = aliasHit ? aliasHit.canonical : team;
  const aliasNombre = aliasHit ? team : '';
  if (aliasHit) showToast(`ℹ️ "${team}" se ha asignado a ${aliasHit.canonical}`);

  addNewTeams(finalTeam);
  const from = document.getElementById('pcf-from').value.trim();
  const to = document.getElementById('pcf-to').value.trim();
  const logoHistMatch = aliasHit ? findTeamLogoHistoryEntry(finalTeam, parseInt(to || from) || null) : null;
  const aliasLogo = logoHistMatch ? logoHistMatch.logo : '';
  const contrato = document.getElementById('pcf-contrato').value.trim();
  const vinculo = document.getElementById('pcf-vinculo').value;
  const comp = document.getElementById('pcf-comp').value.trim();
  const rol = document.getElementById('pcf-rol').value;
  const cargo = rol === 'Entrenador' ? document.getElementById('pcf-cargo').value.trim() : '';
  
  // Recogemos las filas de salario y las ordenamos por temporada (año) antes
  // de guardarlas, para que la etapa quede siempre en orden cronológico y
  // no se mezclen las temporadas al volver a abrirla para editar.
  const salarioRows = [];
  document.querySelectorAll('.pcf-salary-row').forEach(row => {
      const y = row.querySelector('.pcf-s-year').value.trim();
      const v = row.querySelector('.pcf-s-val').value.trim();
      if (y || v) salarioRows.push({ y: y || 'General', v });
  });
  salarioRows.sort((a, b) => parseSeasonYear(a.y) - parseSeasonYear(b.y));
  const salarios = {};
  salarioRows.forEach(({ y, v }) => { salarios[y] = v; });

  const data = getCareerData();
  const key = currentPanelPlayer.toLowerCase();
  if (!data[key]) data[key] = [];

  if (editingCareerId !== null) {
    const idx = data[key].findIndex(s => s.id === editingCareerId);
    if (idx !== -1) {
      // Conservamos el id Y el order existentes para no romper referencias
      // ni perder la posición manual que el usuario le había dado con las flechas.
      const prevOrder = data[key][idx].order;
      data[key][idx] = { id: editingCareerId, team: finalTeam, aliasNombre, aliasLogo, from: from ? parseInt(from) : null, to: to ? parseInt(to) : null, contrato, vinculo, comp, salarios, rol, cargo, playerName: currentPanelPlayer, order: typeof prevOrder === 'number' ? prevOrder : nextCareerOrder(data[key]) };
    } else {
      // No debería pasar, pero por seguridad la añadimos como nueva en vez de perderla
      const newStint = { id: 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8), team: finalTeam, aliasNombre, aliasLogo, from: from ? parseInt(from) : null, to: to ? parseInt(to) : null, contrato, vinculo, comp, salarios, rol, cargo, playerName: currentPanelPlayer };
      data[key].push(newStint);
      insertStintChronologically(data[key], newStint);
    }
  } else {
    // Etapa nueva: la colocamos en su hueco cronológico correcto (según el
    // año "Desde") en vez de mandarla siempre al final de la lista, para que
    // añadir un equipo antiguo a posteriori no descuadre el orden de toda la
    // trayectoria ni "desplace" las etapas que ya estaban bien colocadas.
    const newStint = { id: 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8), team: finalTeam, aliasNombre, aliasLogo, from: from ? parseInt(from) : null, to: to ? parseInt(to) : null, contrato, vinculo, comp, salarios, rol, cargo, playerName: currentPanelPlayer };
    data[key].push(newStint);
    insertStintChronologically(data[key], newStint);
  }
  saveCareerData(data);

  editingCareerId = null;
  document.getElementById('pp-career-form-wrap').style.display = 'none';
  document.getElementById('pp-career-form-wrap').innerHTML = '';
  renderCareer();
  populateFpTemporadaSelect();
  saveData();
}

function deleteCareerStint(id) {
  if (!currentPanelPlayer) return;
  const data = getCareerData();
  const key = currentPanelPlayer.toLowerCase();
  if (!data[key]) return;
  const idx = data[key].findIndex(s => s.id === id);
  if (idx === -1) return;
  const removed = data[key].splice(idx, 1)[0];
  saveCareerData(data);
  renderCareer();
  saveData();
  showToast(`🗑 Etapa en ${removed.team} eliminada`, () => {
    const d2 = getCareerData();
    if (!d2[key]) d2[key] = [];
    d2[key].push(removed);
    saveCareerData(d2);
    renderCareer();
    saveData();
  });
}

function qaAddSalaryRow(year = '', val = '') {
  const container = document.getElementById('qa-salarios-list');
  const row = document.createElement('div');
  row.className = 'pcf-salary-row qa-salary-row';
  row.innerHTML = `
      <input type="text" class="qa-s-year" placeholder="Año (ej. 2024)" value="${year}" style="width:100px;">
      <input type="text" class="qa-s-val" placeholder="Salario (ej. 500k)" value="${val}" style="flex:1;">
      <button type="button" class="pp-tl-action-btn del" onclick="this.parentElement.remove()" style="border:1px solid var(--border); background:var(--bg-card);"><svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"></path></svg></button>
  `;
  container.appendChild(row);
}

function qaAutoFillSalaries() {
  const from = parseInt(document.getElementById('qa-from').value);
  const to = parseInt(document.getElementById('qa-to').value);
  const container = document.getElementById('qa-salarios-list');
  if (!from || (to && to <= from)) return;
  // Sin año de fin (sigue en el equipo) se genera solo la temporada de inicio.
  const end = Math.min(to || from + 1, from + 30);
  const wanted = [];
  for (let y = from; y < end; y++) wanted.push(`${y}-${y + 1}`);
  // Quita filas VACÍAS que ya no pertenecen al rango y añade las que faltan;
  // las filas con salario escrito nunca se tocan.
  container.querySelectorAll('.qa-salary-row').forEach(r => {
    const y = r.querySelector('.qa-s-year').value.trim();
    const v = r.querySelector('.qa-s-val').value.trim();
    if (!v && !wanted.includes(y)) r.remove();
  });
  const have = new Set([...container.querySelectorAll('.qa-s-year')].map(i => i.value.trim()));
  wanted.forEach(y => { if (!have.has(y)) qaAddSalaryRow(y, ''); });
}

function qaCopySalaryToAll() {
  const rows = [...document.querySelectorAll('#qa-salarios-list .qa-salary-row')];
  const first = rows.map(r => r.querySelector('.qa-s-val').value.trim()).find(Boolean);
  if (!first) { showToast('Escribe primero un salario en alguna temporada'); return; }
  rows.forEach(r => { const i = r.querySelector('.qa-s-val'); if (!i.value.trim()) i.value = first; });
}

function qaSetCurrentSeason() {
  document.getElementById('qa-from').value = getCurrentSeasonEndYear() - 1;
  document.getElementById('qa-to').value = '';
  qaAutoFillSalaries(); qaCheckOverlap();
}

function qaSetNextYear() {
  const name = document.getElementById('qa-jugador').value.trim();
  const career = name ? getPlayerCareerWithIds(name) : [];
  if (!career.length) { showToast('Este jugador todavía no tiene etapas registradas'); return; }
  const last = career.slice().sort((a, b) => (a.from || 0) - (b.from || 0)).pop();
  if (!last.to) { showToast('La última etapa (' + last.team + ') sigue abierta: ciérrala poniéndole año de fin'); return; }
  document.getElementById('qa-from').value = last.to;
  qaAutoFillSalaries(); qaCheckOverlap();
}

function qaClearErr() {
  const e = document.getElementById('qa-err');
  if (e) e.classList.remove('show');
  ['qa-jugador', 'qa-team', 'qa-from', 'qa-to'].forEach(id => { const el = document.getElementById(id); if (el) el.classList.remove('mv-invalid'); });
}

function qaShowErr(msg, focusId) {
  const e = document.getElementById('qa-err');
  e.textContent = msg; e.classList.add('show');
  const el = document.getElementById(focusId);
  if (el) { el.classList.add('mv-invalid'); el.focus(); }
}

function qaOnTeamChange() {
  const raw = document.getElementById('qa-team').value.trim();
  const hint = document.getElementById('qa-team-hint');
  qaClearErr();
  if (!raw) { hint.textContent = ''; qaCheckOverlap(); return; }
  const alias = resolveTeamAlias(raw);
  const team = alias ? alias.canonical : raw;
  const known = getAllTeams().includes(team);
  const compEl = document.getElementById('qa-comp');
  const sug = (TEAM_COMPETITIONS[team] || [])[0] || '';
  let txt = known ? '' : '🆕 Equipo nuevo: se creará al guardar.';
  if (sug && !compEl.value.trim()) { compEl.value = sug; txt = (txt ? txt + ' ' : '') + '🏅 Competición rellenada: ' + sug; }
  hint.textContent = txt;
  qaCheckOverlap();
}

function qaCheckOverlap() {
  const box = document.getElementById('qa-overlap-warning');
  if (!box) return;
  const name = document.getElementById('qa-jugador').value.trim();
  const teamRaw = document.getElementById('qa-team').value.trim();
  const from = parseInt(document.getElementById('qa-from').value) || null;
  const to = parseInt(document.getElementById('qa-to').value) || null;
  box.innerHTML = '';
  if (!name || !teamRaw || !from) return;
  const alias = resolveTeamAlias(teamRaw);
  const team = alias ? alias.canonical : teamRaw;
  const msgs = [];
  if (to && to < from) msgs.push(['qa-overlap', '⚠️ "Hasta" (' + to + ') es anterior a "Desde" (' + from + ').']);
  const career = getPlayerCareerWithIds(name);
  const same = career.find(s => s.team === team && s.from === from);
  if (same) msgs.push(['qa-info', 'ℹ️ Ya existe una etapa en ' + mEsc(team) + ' desde ' + from + ': se <b>actualizará</b> en vez de duplicarse.']);
  const aTo = to || 9999;
  career.filter(s => s !== same && s.team !== team).forEach(s => {
    const bTo = s.to || 9999;
    if (from < bTo && (s.from || 0) < aTo) msgs.push(['qa-overlap', '⚠️ Se solapa con ' + mEsc(s.team) + ' (' + (s.from || '?') + '–' + (s.to || 'actual') + '). Revisa los años o cierra esa etapa.']);
  });
  box.innerHTML = msgs.map(([cls, m]) => '<div class="' + cls + '">' + m + '</div>').join('');
}

function clearQuickAdminForm(keepPlayer) {
  if (!keepPlayer) {
    document.getElementById('qa-jugador').value = '';
    document.getElementById('qa-posicion').value = '';
    document.getElementById('qa-altura').value = '';
    document.getElementById('qa-nacionalidad').value = '';
    document.getElementById('qa-nacionalidad2').value = '';
  }
  document.getElementById('qa-team').value = '';
  document.getElementById('qa-from').value = '';
  document.getElementById('qa-to').value = '';
  document.getElementById('qa-contrato').value = '';
  document.getElementById('qa-comp').value = '';
  document.getElementById('qa-salarios-list').innerHTML = '';
  qaClearErr();
  document.getElementById('qa-overlap-warning').innerHTML = '';
  document.getElementById('qa-team-hint').textContent = '';
  renderQaExistingCareer();
}

function renderQaExistingCareer() {
  const el = document.getElementById('qa-existing-career');
  if (!el) return;
  const name = document.getElementById('qa-jugador').value.trim();
  if (!name) { el.innerHTML = ''; return; }

  const career = getPlayerCareerWithIds(name).slice().sort((a, b) => (a.from || 0) - (b.from || 0));
  if (!career.length) {
    el.innerHTML = `<div style="margin-top:6px; font-size:11px; color:var(--text-sub);">Jugador nuevo — todavía no tiene etapas registradas.</div>`;
    return;
  }

  // Detecta pares de etapas de EQUIPOS DISTINTOS cuyos años se solapan
  // (fichó por dos sitios el mismo año sin que una de ellas se cerrara).
  const overlapIds = new Set();
  for (let i = 0; i < career.length; i++) {
    for (let j = i + 1; j < career.length; j++) {
      const a = career[i], b = career[j];
      if (a.team === b.team) continue;
      const aTo = a.to || 9999, bTo = b.to || 9999;
      if ((a.from || 0) < bTo && (b.from || 0) < aTo) {
        overlapIds.add(a.id); overlapIds.add(b.id);
      }
    }
  }

  el.innerHTML = `
    <div style="margin-top:6px; padding:8px 10px; background:var(--bg-app); border:1px dashed var(--border); border-radius:8px;">
      <div style="font-size:11px; font-weight:700; color:var(--text-sub); margin-bottom:6px;">Etapas ya registradas de ${name} (${career.length})</div>
      ${career.map(s => {
        const years = `${s.from || '?'}–${s.to || 'actual'}`;
        const nSal = s.salarios ? Object.keys(s.salarios).length : 0;
        const warn = overlapIds.has(s.id);
        return `
        <div style="display:flex; align-items:center; gap:6px; padding:4px 0; font-size:12px; flex-wrap:wrap; ${warn ? 'color:var(--c-red); font-weight:600;' : ''}">
          <span>${warn ? '⚠️' : '🏀'}</span>
          <strong>${s.team}</strong>
          <span style="color:${warn ? 'var(--c-red)' : 'var(--text-sub)'};">${years}</span>
          ${nSal ? `<span style="color:${warn ? 'var(--c-red)' : 'var(--text-sub)'};">· ${nSal} temporada${nSal === 1 ? '' : 's'} con salario</span>` : `<span style="color:var(--c-amber);">· sin salarios</span>`}
          ${s.contrato ? `<span style="color:${warn ? 'var(--c-red)' : 'var(--text-sub)'};">· ${s.contrato}</span>` : ''}
        </div>`;
      }).join('')}
      ${overlapIds.size ? `<div style="margin-top:6px; font-size:11px; color:var(--c-red); font-weight:700;">⚠️ Hay etapas de equipos distintos con años que se solapan — revisa las fechas.</div>` : ''}
    </div>
  `;
}

function qaLoadPlayerInfo() {
  const name = document.getElementById('qa-jugador').value.trim();
  const info = name ? getPlayerInfo(name) : {};
  document.getElementById('qa-posicion').value = info.posicion || '';
  document.getElementById('qa-altura').value = info.altura || '';
  document.getElementById('qa-nacionalidad').value = info.nacionalidad || '';
  document.getElementById('qa-nacionalidad2').value = info.nacionalidad2 || '';
  qaClearErr();
  renderQaExistingCareer();
  qaCheckOverlap();
}

function getQaLog() {
  return JSON.parse(localStorage.getItem(QA_LOG_KEY) || '[]');
}

function saveQaLog(log) {
  localStorage.setItem(QA_LOG_KEY, JSON.stringify(log.slice(0, 15)));
}

function qaPersistProfile(jugador) {
  const key = jugador.toLowerCase();
  const posicion = document.getElementById('qa-posicion').value;
  const altura = document.getElementById('qa-altura').value.trim();
  const nacionalidad = document.getElementById('qa-nacionalidad').value.trim();
  const nacionalidad2 = document.getElementById('qa-nacionalidad2').value.trim();
  const fotoPrevia = (PLAYER_INFO[key] || {}).foto || '';
  if (posicion || altura || nacionalidad || nacionalidad2 || fotoPrevia) {
    // Se fusiona con lo que ya hubiera: antes se reconstruía solo con estos 5 campos y se perdían
    // fecha de nacimiento, peso, mano, dorsal y nombres anteriores.
    PLAYER_INFO[key] = Object.assign({}, PLAYER_INFO[key] || {}, { posicion, altura, nacionalidad, nacionalidad2, foto: fotoPrevia });
  } else if (PLAYER_INFO[key] && PLAYER_INFO[key].prevNames) {
    PLAYER_INFO[key] = { prevNames: PLAYER_INFO[key].prevNames };
  } else {
    delete PLAYER_INFO[key];
  }
  refreshNacionalidadList();
}

function saveQaProfileOnly() {
  const jugador = document.getElementById('qa-jugador').value.trim();
  if (!jugador) { alert('Escribe el nombre del jugador.'); return; }

  qaPersistProfile(jugador);
  populateAllPlayerList();
  saveData();

  showToast(`✅ Perfil actualizado: ${jugador}`);
  renderQaExistingCareer();
}

function saveQuickAdminEntry() {
  const jugador = document.getElementById('qa-jugador').value.trim();
  const teamRaw = document.getElementById('qa-team').value.trim();
  qaClearErr();
  if (!jugador) { qaShowErr('Escribe el nombre del jugador.', 'qa-jugador'); return; }
  if (!teamRaw) { qaShowErr('Escribe el nombre de un equipo.', 'qa-team'); return; }
  if (isNonTeam(teamRaw)) { qaShowErr('"Agentes libres" no es un equipo. Para dejar a un jugador sin equipo usa una Baja en Mercado.', 'qa-team'); return; }
  const _f = parseInt(document.getElementById('qa-from').value), _t = parseInt(document.getElementById('qa-to').value);
  if (_f && _t && _t < _f) { qaShowErr('"Hasta" no puede ser anterior a "Desde".', 'qa-to'); return; }

  // Igual que en Carga Rápida de etapas: si el nombre escrito es un nombre
  // antiguo registrado de algún equipo, la etapa se asigna al equipo actual
  // para no crear un equipo duplicado ni perder el vínculo con su historial.
  const aliasHit = resolveTeamAlias(teamRaw);
  const team = aliasHit ? aliasHit.canonical : teamRaw;
  if (aliasHit) showToast(`ℹ️ "${teamRaw}" se ha asignado a ${aliasHit.canonical}`);

  addNewTeams(team);

  const from = document.getElementById('qa-from').value.trim();
  const to = document.getElementById('qa-to').value.trim();
  const contrato = document.getElementById('qa-contrato').value.trim();
  const comp = document.getElementById('qa-comp').value.trim();

  const salarioRows = [];
  document.querySelectorAll('#qa-salarios-list .qa-salary-row').forEach(row => {
    const y = row.querySelector('.qa-s-year').value.trim();
    const v = row.querySelector('.qa-s-val').value.trim();
    if (y || v) salarioRows.push({ y: y || 'General', v });
  });
  salarioRows.sort((a, b) => parseSeasonYear(a.y) - parseSeasonYear(b.y));
  const salarios = {};
  salarioRows.forEach(({ y, v }) => { salarios[y] = v; });

  const fromNum = from ? parseInt(from) : null;
  const toNum = to ? parseInt(to) : null;

  const data = getCareerData();
  const key = jugador.toLowerCase();
  if (!data[key]) data[key] = [];

  // Si ya existe una etapa de ese jugador en ese equipo empezando el mismo
  // año, la actualizamos en vez de duplicarla (por si se corrige un dato).
  let stint = data[key].find(s => s.team === team && s.from === fromNum);
  if (stint) {
    stint.to = toNum;
    if (contrato) stint.contrato = contrato;
    if (comp) stint.comp = comp;
    stint.salarios = Object.assign({}, stint.salarios || {}, salarios);
    stint.playerName = jugador;
    ensureStintId(stint);
  } else {
    stint = { id: 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8), team, from: fromNum, to: toNum, contrato, comp, salarios, playerName: jugador };
    data[key].push(stint);
    insertStintChronologically(data[key], stint);
  }
  saveCareerData(data);
  populateFpTemporadaSelect();
  populateAllPlayerList();

  // Guardamos también el perfil (posición/altura/nacionalidad) si se ha
  // escrito o cambiado algo, conservando la foto si ya tenía una guardada.
  qaPersistProfile(jugador);

  saveData();

  // Registro local de "últimas añadidas aquí", para poder revisar/deshacer
  // rápido mientras se mete una tanda larga de datos.
  const log = getQaLog();
  log.unshift({ playerKey: key, playerName: jugador, stintId: stint.id, team, from: fromNum, to: toNum, seasons: Object.keys(salarios).length, ts: Date.now() });
  saveQaLog(log);

  showToast(`✅ Etapa guardada: ${jugador} · ${team}`);

  clearQuickAdminForm(true); // mantiene el jugador puesto para encadenar etapas suyas en otros equipos
  if (toNum) document.getElementById('qa-from').value = toNum; // la siguiente etapa empieza donde acabó esta
  document.getElementById('qa-team').focus();
  renderAdminRecentEntries();
}

function initAdminCollapsibles() {
  if (window._admCollInit) return;
  window._admCollInit = true;
  document.querySelectorAll('#view-admin .adm-collapsible > h4').forEach(h => {
    h.addEventListener('click', () => h.parentElement.classList.toggle('adm-collapsed'));
  });
}

function admGoTo(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('adm-collapsed');
  // El centro de actas se consulta al pulsar Abrir actas pendientes.
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function qaDeleteEntry(playerKey, stintId) {
  const data = getCareerData();
  if (!data[playerKey]) return;
  const idx = data[playerKey].findIndex(s => s.id === stintId);
  if (idx !== -1) {
    data[playerKey].splice(idx, 1);
    saveCareerData(data);
    saveData();
  }
  const log = getQaLog().filter(e => e.stintId !== stintId);
  saveQaLog(log);
  renderAdminRecentEntries();
  showToast('🗑 Etapa eliminada');
}

function renderAdminRecentEntries() {
  const el = document.getElementById('qa-recent-list');
  if (!el) return;
  const log = getQaLog();
  if (!log.length) {
    el.innerHTML = '<div class="pp-empty">Todavía no has añadido nada aquí en esta sesión.</div>';
    return;
  }
  el.innerHTML = log.map(e => {
    const years = e.from ? `${e.from}${e.to ? '–' + e.to : '–actual'}` : '—';
    return `
      <div class="pp-timeline-item" style="align-items:center;">
        <div class="pp-tl-dot" style="background:var(--c-blue-bg); color:var(--c-blue);">🏀</div>
        <div style="flex:1;">
          <div class="pp-tl-main">${e.playerName} · ${e.team}</div>
          <div class="pp-tl-sub">${years} · ${e.seasons} temporada${e.seasons === 1 ? '' : 's'} con salario</div>
        </div>
        <button class="pp-tl-action-btn del" onclick="qaDeleteEntry('${e.playerKey}','${e.stintId}')" title="Deshacer"><svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"></path></svg></button>
      </div>`;
  }).join('');
}

function wcNorm(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
}

function wcTeamKey(s) {
  return wcNorm(s).replace(/\b(basketball|basket|baloncesto|bc|kk|bk|bb|cb|club)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

function wcGetDone() { try { return new Set(JSON.parse(localStorage.getItem(WC_DONE_KEY) || '[]')); } catch (e) { return new Set(); } }

function wcToast(msg, ms) {
  if (_wcToastId != null) dismissToast(_wcToastId);
  _wcToastId = showToast(msg, null, ms || 4000);
}

function wcMarkDone(name) {
  try { const s = wcGetDone(); s.add(String(name).toLowerCase()); localStorage.setItem(WC_DONE_KEY, JSON.stringify([...s])); } catch (e) { /* sin almacenamiento */ }
}

function wcShardKB() {
  // Tamaño del documento más grande entre fichas de jugadores y los documentos de carrera (el que se acerca al límite)
  try {
    const sh = buildFirestoreShards();
    let max = 0;
    Object.keys(sh).forEach(n => { if (n === 'shard_players' || n.indexOf('shard_career_') === 0) max = Math.max(max, Math.round(new TextEncoder().encode(JSON.stringify(sh[n])).length / 1024)); });
    return max;
  } catch (e) { return null; }
}

function wcParseYears(label) {
  const t = String(label || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  let m = t.match(/^(\d{4})\s*[–—‒−\-]\s*(present|presente|actualidad|actual|now|current|hoy)\b/i);
  if (m) return { from: +m[1], to: null, single: false, open: true };
  m = t.match(/^(\d{4})\s*[–—‒−\-\/]\s*(\d{4}|\d{2})(?!\d)/);
  if (m) {
    const a = +m[1];
    let b = m[2].length === 2 ? Math.floor(a / 100) * 100 + (+m[2]) : +m[2];
    if (b < a) b += 100;
    return { from: a, to: b, single: a === b, open: false };
  }
  m = t.match(/^(\d{4})\s*[–—‒−\-]\s*$/);
  if (m) return { from: +m[1], to: null, single: false, open: true };
  m = t.match(/^(\d{4})(?!\d)/);
  if (m) return { from: +m[1], to: +m[1], single: true, open: false };
  return null;
}

function wcNatMap(){
 if(_wcNatMap)return _wcNatMap;
 _wcNatMap=new Map();
 for(const [es,keys] of WC_NAT_RAW)for(const k of keys.split('|'))if(!_wcNatMap.has(k))_wcNatMap.set(k,es);
 for(const [alias,entry] of radarCountryAliasEntries()){
  const key=wcNorm(alias);if(key&&!_wcNatMap.has(key))_wcNatMap.set(key,entry.name);
 }
 return _wcNatMap;
}
function wcMapNationalities(lines){
 const map=wcNatMap(),out=[];
 const add=es=>{if(es&&!out.some(n=>radarCountrySame(n,es)))out.push(es);};
 const match=value=>map.get(wcNorm(value))||radarCountryInfo(value)?.name;
 function parse(text){
  const raw=String(text||'').replace(/\[[^\]]*\]/g,'').trim();
  if(!raw)return;
  const rawMatch=match(raw);if(rawMatch){add(rawMatch);return;}
  const p=raw.replace(/\([^)]*\)/g,' ').trim();
  if(!p)return;
  const full=match(p);
  if(full){add(full);return;}
  const pieces=p.split(/[\/,;&]|\s+(?:and|o|y)\s+/i);
  if(pieces.length>1){pieces.forEach(parse);return;}
  if(/[-–—]/.test(p)){p.split(/[-–—]/).forEach(parse);return;}
  if(/\s/.test(p))p.split(/\s+/).forEach(x=>add(match(x)));
 }
 (Array.isArray(lines)?lines:[lines]).forEach(parse);
 return out.slice(0,2);
}

function wcProfileFill(prof, cur) {
  prof = prof || {}; cur = cur || {};
  const fill = {};
  ['posicion', 'altura', 'fechaNacimiento'].forEach(k => { if (prof[k] && !cur[k]) fill[k] = prof[k]; });
  const have = [cur.nacionalidad, cur.nacionalidad2].filter(Boolean);
  const nats = (prof.nats || []).filter(n => !have.includes(n));
  if (!cur.nacionalidad && nats.length) fill.nacionalidad = nats.shift();
  if (!cur.nacionalidad2 && nats.length) fill.nacionalidad2 = nats.shift();
  return fill;
}

function wcCellLines(el) {
  const c = el.cloneNode(true);
  c.querySelectorAll('sup, .reference, style, script, .mw-editsection, .noprint').forEach(n => n.remove());
  c.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
  c.querySelectorAll('li, p, div').forEach(n => n.append('\n'));
  return c.textContent.replace(/\u00a0/g, ' ').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

function wcCleanTeam(line) {
  let t = String(line || '').trim();
  let loan = false, twoWay = false;
  if (/^[→➜➔⇒>]/.test(t)) { loan = true; t = t.replace(/^[→➜➔⇒>\s]+/, ''); }
  t = t.replace(/\[[^\]]*\]/g, '');
  t = t.replace(/\s*\([^)]*\btwo[- ]?way\b[^)]*\)/i, () => { twoWay = true; return ''; });
  t = t.replace(/\s*\([^)]*\b(?:loan|on loan|cedido|préstamo|prestamo)\b[^)]*\)/i, () => { loan = true; return ''; });
  t = t.replace(/[;,]\s*$/, '').replace(/\s+/g, ' ').trim();
  return { team: t, vinculo: twoWay ? 'two_way' : (loan ? 'cedido' : '') };
}

function wcSectionOf(text, current) {
  const t = String(text || '').toLowerCase();
  if (t.length > 70) return current;
  if (/coach|entrenador|t[eé]cnico|staff/.test(t)) return 'coach';
  if (/national|selecci|international|internacional|representing|representa/.test(t)) return 'national';
  if (/medal|medall|honou?r|award|highlight|premio|palmar|stat|estad[ií]st|draft|jugador del|hall of/.test(t)) return 'skip';
  if (/career|history|trayectoria|clubes|club|playing|carrera|equipos|teams?|college|universidad/.test(t)) return 'club';
  return current;
}

function wcMapPosition(txt) {
  const first = String(txt || '').toLowerCase().replace(/\[[^\]]*\]/g, '').split(/[\/,;&\n]| and | y /)[0].replace(/\(.*?\)/g, '').trim();
  if (/forward[- ]cent(?:er|re)/.test(first)) return 'Ala-Pívot';
  if (/point guard|^base$|armador|^pg$|^1$/.test(first)) return 'Base';
  if (/shooting guard|escolta|^sg$|^2$/.test(first)) return 'Escolta';
  if (/small forward|alero|swingman|wing\b|^sf$|^3$/.test(first)) return 'Alero';
  if (/power forward|ala[- ]?p[ií]vot|^pf$|^4$/.test(first)) return 'Ala-Pívot';
  if (/center|centre|p[ií]vot|big man|^c$|^5$/.test(first)) return 'Pívot';
  // Genéricas ("Guard", "Forward", "Guard-forward", "Forward-center")
  if (/forward[- ]cent(?:er|re)|ala[- ]p[ií]vot/.test(first)) return 'Ala-Pívot';
  if (/guard[- ]forward|combo guard|^guard$|guard\b/.test(first)) return 'Escolta';
  if (/^forward$|forward\b/.test(first)) return 'Alero';
  return '';
}

function wcParseHeight(txt) {
  const t = String(txt || '');
  let m = t.match(/(\d)[.,](\d{2})\s*m\b/); if (m) return String(+m[1] * 100 + (+m[2]));
  m = t.match(/(\d{3})\s*cm/); if (m) return m[1];
  m = t.match(/(\d)\s*ft\s*(\d{1,2})?/); if (m) return String(Math.round(((+m[1]) * 12 + (+(m[2] || 0))) * 2.54));
  return '';
}

function wcParseInfobox(html, opts) {
  opts = opts || {};
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const boxes = [...doc.querySelectorAll('table.infobox')];
  const out = { rows: [], profile: {}, ignored: { national: 0, coach: 0 } };
  const bday = doc.querySelector('.bday');
  if (bday && /^\d{4}-\d{2}-\d{2}$/.test(bday.textContent.trim())) out.profile.fechaNacimiento = bday.textContent.trim();

  for (const box of boxes) {
    let section = 'club';
    const rows = [];
    for (const tr of box.querySelectorAll('tr')) {
      const cells = [...tr.children].filter(c => /^(TH|TD)$/.test(c.tagName));
      if (!cells.length) continue;
      const lines0 = wcCellLines(cells[0]);
      const label = lines0.join(' ');
      if (cells.length === 1) { section = wcSectionOf(label, section); continue; }
      const valueLines = wcCellLines(cells[1]);
      const valueText = valueLines.join(' ');

      // Perfil
      if (/^(position|positions|playing position|posici[oó]n|posiciones|puesto|demarcaci[oó]n)\b/i.test(label) && !out.profile.posicion) { const p = wcMapPosition(valueText); if (p) out.profile.posicion = p; continue; }
      if (/^(listed height|height|altura|estatura)\b/i.test(label) && !out.profile.altura) { const h = wcParseHeight(valueText); if (h) out.profile.altura = h; continue; }
      if (/^(nationality|nationalities|citizenship|nacionalidad|nacionalidades|ciudadan[ií]a)\b/i.test(label) && !(out.profile.nats && out.profile.nats.length)) { const n = wcMapNationalities(valueLines); if (n.length) out.profile.nats = n; continue; }

      // Universidad: "Missouri State (2016–2018)"
      if (/^(college|colleges|universidad|universidades|ncaa)$/i.test(label)) {
        if (opts.college === false) continue;
        valueLines.forEach(line => {
          const m = line.replace(/\[[^\]]*\]/g, '').match(/^(.*?)\s*\((\d{4}(?:\s*[–—‒−\-\/]\s*(?:\d{4}|\d{2}))?)\)\s*$/);
          if (!m) return;
          const y = wcParseYears(m[2]);
          if (y && m[1].trim()) rows.push({ team: m[1].trim(), vinculo: '', from: y.from, to: y.to, single: y.single, open: false, rol: 'Jugador', source: 'college', raw: m[2] });
        });
        continue;
      }

      // Etapas con años en la primera columna
      const y = wcParseYears(label);
      if (!y) continue;
      if (section === 'national') { out.ignored.national++; continue; }
      if (section === 'skip') continue;
      if (section === 'coach' && !opts.coach) { out.ignored.coach++; continue; }
      valueLines.forEach(line => {
        const c = wcCleanTeam(line);
        if (!c.team) return;
        rows.push({ team: c.team, vinculo: c.vinculo, from: y.from, to: y.to, single: y.single, open: y.open, rol: section === 'coach' ? 'Entrenador' : 'Jugador', source: section === 'coach' ? 'coach' : 'club', raw: label });
      });
    }
    if (rows.length || !out.rows.length) {
      // El perfil se toma de la primera ficha; las etapas de la primera que tenga
      if (rows.length) { out.rows = rows; break; }
    }
  }
  return out;
}

async function wcApi(lang, params) {
  const qs = new URLSearchParams(Object.assign({ format: 'json', formatversion: '2', origin: '*' }, params));
  const r = await fetch(`https://${lang}.wikipedia.org/w/api.php?${qs}`,{signal:AbortSignal.timeout(28500)});
  if (!r.ok) throw new Error('Wikipedia respondió HTTP ' + r.status);
  return r.json();
}

function wcUrlToPage(url) {
  const m = String(url || '').trim().match(/^https?:\/\/([a-z-]+)\.(?:m\.)?wikipedia\.org\/wiki\/([^?#]+)/i);
  if (!m) return null;
  let title = m[2]; try { title = decodeURIComponent(title); } catch (e) { /* se deja tal cual */ }
  return { lang: m[1].toLowerCase(), title: title.replace(/_/g, ' ') };
}

async function wcFindPages(name) {
  const out = [];
  for (const lang of ['en', 'es']) {
    const q = name + (lang === 'es' ? ' baloncesto' : ' basketball');
    const data = await wcApi(lang, { action: 'query', generator: 'search', gsrnamespace: '0', gsrlimit: '5', gsrsearch: q, prop: 'description' });
    const pages = ((data.query && data.query.pages) || []).slice().sort((a, b) => (a.index || 99) - (b.index || 99));
    for (const pg of pages) {
      if (!PH_BASKET_RE.test(pg.description || '')) continue;
      const tTok = rNormMatch(String(pg.title).replace(/\(.*?\)/g, '')).split(' ').filter(Boolean);
      if (!phNamesMatch(name, tTok.join(' '))) continue;
      out.push({ lang, title: pg.title, description: pg.description || '' });
    }
  }
  return out;
}

async function wcFetchHtml(lang, title) {
  const data = await wcApi(lang, { action: 'parse', page: title, prop: 'text', redirects: '1', disableeditsection: '1', disablelimitreport: '1', disabletoc: '1' });
  if (data.error) throw new Error(data.error.info || 'página no encontrada');
  return (data.parse && data.parse.text) || '';
}

function wcMatchTeam(raw) {
  const name = String(raw || '').trim();
  const alias = resolveTeamAlias(name);
  if (alias) return { team: alias.canonical, aliasNombre: name, status: 'alias' };
  const all = getAllTeams();
  if (all.includes(name)) return { team: name, aliasNombre: '', status: 'exact' };
  if (!WC.teamIdx) { WC.teamIdx = new Map(); all.forEach(t => { const k = wcTeamKey(t); if (k && !WC.teamIdx.has(k)) WC.teamIdx.set(k, t); }); }
  const hit = WC.teamIdx.get(wcTeamKey(name));
  if (hit) return { team: hit, aliasNombre: '', status: 'fuzzy' };
  return { team: name, aliasNombre: '', status: 'new' };
}

function wcParseLead(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out = {};
  const ps = [...doc.querySelectorAll('.mw-parser-output > p')].filter(p => p.textContent.trim().length > 40);
  const p = ps.find(x => PH_BASKET_RE.test(x.textContent)) || ps[0];
  if (!p) return out;
  const c = p.cloneNode(true);
  c.querySelectorAll('sup, .reference, style, script, .noprint').forEach(n => n.remove());
  const t = c.textContent.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
  let m = t.match(/\b(?:is|was)\s+an?\s+(.{0,90}?)\s+(?:(?:professional|retired|former|semi-professional|amateur)\s+)*basketball\b/i);
  if (m) { const n = wcMapNationalities([m[1]]); if (n.length) out.nats = n; }
  if (!out.nats) {
    m = t.match(/\bes\s+(?:un|una)\s+(?:ex)?(?:jugador|jugadora|baloncestista)\s+(?:profesional\s+)?(?:de\s+baloncesto\s+)?([a-záéíóúñü]+)/i);
    if (m) { const n = wcMapNationalities([m[1]]); if (n.length) out.nats = n; }
  }
  m = t.match(/\b(point guard|shooting guard|small forward|power forward|center|centre)\b/i)
    || t.match(/\b(?:juega|jugaba|act[uú]a)\s+(?:de|como)\s+(base|escolta|alero|ala[- ]p[ií]vot|p[ií]vot)\b/i);
  if (m) { const pos = wcMapPosition(m[1]); if (pos) out.posicion = pos; }
  return out;
}

async function wcWikidataProfile(page) {
  const out = {};
  const pp = await wcApi(page.lang, { action: 'query', prop: 'pageprops', ppprop: 'wikibase_item', titles: page.title, redirects: '1' });
  const qid = (((pp.query && pp.query.pages) || [])[0] || {}).pageprops;
  if (!qid || !qid.wikibase_item) return out;
  const wd = async params => {
    const qs = new URLSearchParams(Object.assign({ format: 'json', origin: '*' }, params));
    const r = await fetch('https://www.wikidata.org/w/api.php?' + qs);
    if (!r.ok) throw new Error('Wikidata HTTP ' + r.status);
    return r.json();
  };
  const ent = await wd({ action: 'wbgetentities', ids: qid.wikibase_item, props: 'claims' });
  const claims = ((ent.entities || {})[qid.wikibase_item] || {}).claims || {};
  const ids = p => (claims[p] || []).filter(c => !(c.rank === 'deprecated') && !(p === 'P27' && c.qualifiers && c.qualifiers.P582) && c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value && c.mainsnak.datavalue.value.id).map(c => c.mainsnak.datavalue.value.id);
  const cit = ids('P27'), pos = ids('P413');
  const all = [...new Set([...cit, ...pos])].slice(0, 20);
  if (!all.length) return out;
  const lab = await wd({ action: 'wbgetentities', ids: all.join('|'), props: 'labels', languages: 'en|es' });
  const label = id => { const l = ((lab.entities || {})[id] || {}).labels || {}; return (l.en || l.es || {}).value || ''; };
  const nats = wcMapNationalities(cit.map(label));
  if (nats.length) out.nats = nats;
  for (const id of pos) { const p = wcMapPosition(label(id)); if (p) { out.posicion = p; break; } }
  return out;
}

async function wcEnrichProfile(page, profile, html) {
  if (!profile) return;
  const natCount = () => (profile.nats || []).length;
  // Se sigue buscando mientras falte la posición o haya menos de 2 nacionalidades (puede tener doble nacionalidad)
  const need = () => natCount() < 2 || !profile.posicion;
  const mergeNats = extra => {
    const cur = (profile.nats || []).slice();
    (extra || []).forEach(n => { if (cur.length < 2 && !cur.includes(n)) cur.push(n); });
    if (cur.length) profile.nats = cur;
  };
  if (html && need()) {
    const lead = wcParseLead(html);
    mergeNats(lead.nats);
    if (!profile.posicion && lead.posicion) profile.posicion = lead.posicion;
  }
  if (!need()) return;
  const wd = await wcWikidataProfile(page);
  mergeNats(wd.nats);
  if (!profile.posicion && wd.posicion) profile.posicion = wd.posicion;
}

async function wcScrape(name, manualUrl, opts) {
  let cands = [];
  const manual = manualUrl ? wcUrlToPage(manualUrl) : null;
  if (manualUrl && !manual) return { error: 'El enlace no es de Wikipedia (esperaba https://en.wikipedia.org/wiki/…)' };
  cands = manual ? [manual] : await wcFindPages(name);
  if (!cands.length) return { error: 'No he encontrado su página de Wikipedia (prueba pegando el enlace)' };

  let best = null;
  for (const c of cands.slice(0, 3)) {
    let html;
    try { html = await wcFetchHtml(c.lang, c.title); } catch (e) { continue; }
    const parsed = wcParseInfobox(html, opts);
    const page = { lang: c.lang, title: c.title, url: `https://${c.lang}.wikipedia.org/wiki/${encodeURIComponent(c.title.replace(/ /g, '_'))}` };
    if (!best) best = { page, parsed, html };
    if (parsed.rows.length) { best = { page, parsed, html }; break; }
  }
  if (!best) return { error: 'No se pudo leer la página de Wikipedia' };
  // Si la ficha no trae nacionalidad o posición, se buscan en la frase inicial del artículo y en Wikidata
  try { await wcEnrichProfile(best.page, best.parsed.profile, best.html); } catch (e) { /* el perfil se queda como estaba */ }
  if (!best.parsed.rows.length) {
    if (Object.keys(best.parsed.profile).length) return { page: best.page, parsed: best.parsed, noCareer: true };   // solo perfil
    return { error: 'Su ficha de Wikipedia no tiene historial de equipos ni datos de perfil', page: best.page, profile: best.parsed.profile };
  }
  return { page: best.page, parsed: best.parsed };
}

function wcBuildRows(name, parsed, opts) {
  const existing = getPlayerCareerWithIds(name);
  return parsed.rows.map(r => {
    const m = wcMatchTeam(r.team);
    let from = r.from, to = r.to;
    if (r.single && opts.single === 'season') from = r.from - 1;
    const flags = [];
    if (r.single) flags.push('single');
    if (r.source === 'college') flags.push('college');
    if (r.source === 'coach') flags.push('coach');
    if (m.status === 'new') flags.push('newteam');
    const rol = r.rol || 'Jugador';
    const sameStart = existing.find(s => s.team === m.team && s.from === from && (s.rol || 'Jugador') === rol);
    let near = null;
    if (!sameStart) {
      const aTo = to || 9999;
      near = existing.find(s => s.team === m.team && (s.rol || 'Jugador') === rol && (from || 0) <= (s.to || 9999) && (s.from || 0) <= aTo);
    }
    if (sameStart) flags.push('dup');
    else if (near) flags.push('near');
    const checked = !sameStart && !near && r.source !== 'coach';
    return {
      team: m.team, aliasNombre: m.aliasNombre, teamStatus: m.status, from, to, vinculo: r.vinculo || '', rol,
      comp: (r.open || !to) ? ((TEAM_COMPETITIONS[m.team] || [])[0] || '') : '',
      raw: r.raw, flags, checked, dupInfo: sameStart || near || null
    };
  });
}

function wcReadOpts() {
  const g = id => document.getElementById(id);
  return { college: g('wc-opt-college') ? g('wc-opt-college').checked : true, coach: g('wc-opt-coach') ? g('wc-opt-coach').checked : false, single: g('wc-opt-single') ? g('wc-opt-single').value : 'same', profile: g('wc-opt-profile') ? g('wc-opt-profile').checked : true };
}

function wcEnsureContainer(i) {
  let el = document.getElementById('wc-b-' + i);
  if (!el) { el = document.createElement('div'); el.id = 'wc-b-' + i; el.className = 'wc-block'; document.getElementById('wc-results').appendChild(el); }
  return el;
}

function wcRenderBlock(i) {
  const b = WC.blocks[i]; if (!b) return;
  const el = wcEnsureContainer(i);
  const nameEsc = mEsc(b.name);
  if (b.status === 'loading') { el.innerHTML = `<div class="wc-head"><b>${nameEsc}</b><span class="wc-sub">⏳ Buscando en Wikipedia…</span></div>`; return; }
  if (b.status === 'imported') { el.innerHTML = `<div class="wc-head"><b>${nameEsc}</b><span class="wc-sub wc-ok">✅ ${mEsc(b.summary || 'Importado')}</span></div>`; return; }
  if (b.status === 'dismissed') { el.innerHTML = `<div class="wc-head"><b>${nameEsc}</b><span class="wc-sub">Descartado</span></div>`; return; }
  const link = b.page ? `<a href="${mEsc(b.page.url)}" target="_blank" rel="noopener">Wikipedia (${mEsc(b.page.lang)}): ${mEsc(b.page.title)} ↗</a>` : '';
  const retry = `<div class="wc-retry"><input type="text" id="wc-url-${i}" placeholder="Pega aquí el enlace de Wikipedia del jugador…" value="${b.page && b.status === 'error' ? '' : ''}"><button type="button" class="btn-secondary" onclick="wcRetry(${i})">↻ Reintentar con este enlace</button></div>`;
  if (b.status === 'error') {
    el.innerHTML = `<div class="wc-head"><b>${nameEsc}</b><span class="wc-sub wc-err">❌ ${mEsc(b.error)}</span> ${link}<button type="button" class="wc-x" onclick="wcDismiss(${i})" title="Descartar">✕</button></div>${retry}`;
    return;
  }
  const prof = b.profile || {};
  const cur = getPlayerInfo(b.name) || {};
  const fill = wcProfileFill(prof, cur);
  const profBits = [['nacionalidad', 'Nacionalidad', ''], ['nacionalidad2', '2ª nacionalidad', ''], ['posicion', 'Posición', ''], ['altura', 'Altura', ' cm'], ['fechaNacimiento', 'Nacimiento', '']].filter(([k]) => fill[k]).map(([k, l, u]) => `${l}: <b>${mEsc(fill[k])}${u}</b>`);
  const missing = [!prof.nats && !cur.nacionalidad ? 'nacionalidad' : '', !prof.posicion && !cur.posicion ? 'posición' : '', !prof.altura && !cur.altura ? 'altura' : '', !prof.fechaNacimiento && !cur.fechaNacimiento ? 'nacimiento' : ''].filter(Boolean);
  const profHtml = (profBits.length ? `<div class="wc-profile"><label><input type="checkbox" class="wc-prof-chk" ${b.applyProfile !== false ? 'checked' : ''}> Rellenar perfil vacío → ${profBits.join(' · ')}</label></div>` : '')
    + (missing.length ? `<div class="wc-note">Wikipedia no trae: ${missing.join(', ')} (se queda a mano).</div>` : '')
    + (b.noCareer ? `<div class="wc-note">Su ficha no tiene historial de equipos: solo se importa el perfil.</div>` : '');
  const ign = b.ignored && (b.ignored.national || b.ignored.coach) ? `<div class="wc-note">Ignorado: ${b.ignored.national ? b.ignored.national + ' fila(s) de selección' : ''}${b.ignored.national && b.ignored.coach ? ' y ' : ''}${b.ignored.coach ? b.ignored.coach + ' de entrenador (actívalo en Opciones)' : ''}.</div>` : '';
  const rowsHtml = b.rows.map((r, j) => {
    const flags = r.flags.map(f => `<span class="wc-flag wc-f-${f}" title="${mEsc(WC_FLAG_LABEL[f][1] + (f === 'dup' || f === 'near' ? ' (' + (r.dupInfo ? r.dupInfo.team + ' ' + (r.dupInfo.from || '?') + '–' + (r.dupInfo.to || 'actual') : '') + ')' : ''))}">${WC_FLAG_LABEL[f][0]}</span>`).join('');
    return `<tr data-j="${j}">
      <td><input type="checkbox" class="wc-chk" ${r.checked ? 'checked' : ''}></td>
      <td><input type="text" class="wc-team" list="team-list" value="${mEsc(r.aliasNombre || r.team)}" title="Texto en Wikipedia: ${mEsc(r.raw)}"></td>
      <td><input type="number" class="wc-from" value="${r.from || ''}" min="1950" max="2099"></td>
      <td><input type="number" class="wc-to" value="${r.to || ''}" min="1950" max="2099" placeholder="actual"></td>
      <td><select class="wc-vin"><option value="" ${!r.vinculo ? 'selected' : ''}>Normal</option><option value="cedido" ${r.vinculo === 'cedido' ? 'selected' : ''}>🔄 Cedido</option><option value="two_way" ${r.vinculo === 'two_way' ? 'selected' : ''}>⇄ Two-Way</option></select></td>
      <td><input type="text" class="wc-comp" list="pcf-comp-list" value="${mEsc(r.comp)}" placeholder="—"></td>
      <td class="wc-flags">${flags}</td>
    </tr>`;
  }).join('');
  el.innerHTML = `
    <div class="wc-head"><b>${nameEsc}</b><span class="wc-sub">${b.rows.length} etapa(s) · ${link}</span>
      <span class="wc-spacer"></span>
      <button type="button" class="btn-secondary wc-mini" onclick="wcToggleBlock(${i}, true)">Todas</button>
      <button type="button" class="btn-secondary wc-mini" onclick="wcToggleBlock(${i}, false)">Ninguna</button>
      <button type="button" class="pp-career-save wc-mini" onclick="wcImport([${i}])">Importar</button>
      <button type="button" class="wc-x" onclick="wcDismiss(${i})" title="Descartar">✕</button></div>
    ${profHtml}${ign}
    <div class="wc-table-wrap"><table class="wc-table"><thead><tr><th></th><th>Equipo</th><th>Desde</th><th>Hasta</th><th>Situación</th><th>Competición</th><th></th></tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
}

function wcUpdateStatusLine() {
  const el = document.getElementById('wc-size'); if (!el) return;
  const kb = wcShardKB();
  el.innerHTML = kb == null ? '' : `Documento más grande de fichas/carrera: <b style="color:${kb > 900 ? 'var(--c-red)' : 'inherit'}">${kb} KB</b> de 1024 KB${kb > 900 ? ' ⚠️ cerca del límite de Firestore' : ''}`;
}

async function wcProcess(entry, opts) {
  const [name, url] = entry;
  const i = WC.blocks.push({ name, status: 'loading', manual: url || '' }) - 1;
  wcRenderBlock(i);
  try {
    const res = await wcScrape(name, url, opts);
    const b = WC.blocks[i];
    if (res.error) { Object.assign(b, { status: 'error', error: res.error, page: res.page, profile: res.profile }); }
    else Object.assign(b, { status: 'ready', page: res.page, noCareer: !!res.noCareer, profile: res.parsed.profile, ignored: res.parsed.ignored, rows: wcBuildRows(name, res.parsed, opts), applyProfile: opts.profile });
  } catch (e) {
    Object.assign(WC.blocks[i], { status: 'error', error: 'Sin conexión con Wikipedia (' + (e.message || 'error') + ')' });
  }
  wcRenderBlock(i);
}

function wcParseNames() {
  const seen = new Set();
  return document.getElementById('wc-names').value.split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => {
    const [n, ...rest] = l.split('|'); return [n.trim(), rest.join('|').trim()];
  }).filter(([n]) => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()));
}

async function wcRun() {
  if (WC.running) return;
  const names = wcParseNames();
  const st = document.getElementById('wc-status');
  if (!names.length) { st.textContent = 'Escribe al menos un jugador (uno por línea).'; return; }
  const opts = wcReadOpts();
  WC.running = true; WC.stop = false; WC.teamIdx = null;
  document.getElementById('wc-run-btn').disabled = true;
  document.getElementById('wc-stop-btn').style.display = '';
  let idx = 0, done = 0;
  const worker = async () => {
    while (!WC.stop) {
      const n = idx++; if (n >= names.length) return;
      await wcProcess(names[n], opts);
      done++; st.textContent = `⏳ ${done} de ${names.length} leídos…`;
      await new Promise(r => setTimeout(r, 120));
    }
  };
  try { await Promise.all([worker(), worker(), worker()]); } finally {
    WC.running = false;
    document.getElementById('wc-run-btn').disabled = false;
    document.getElementById('wc-stop-btn').style.display = 'none';
    st.textContent = WC.stop ? `Parado tras ${done} jugadores.` : `Listo: ${done} jugadores leídos. Revisa las tablas y pulsa Importar.`;
    document.getElementById('wc-actions').style.display = WC.blocks.some(b => b.status === 'ready') ? 'flex' : 'none';
    wcUpdateStatusLine();
  }
}

function wcStop() { WC.stop = true; }

async function wcRetry(i) {
  const b = WC.blocks[i]; if (!b) return;
  const url = (document.getElementById('wc-url-' + i) || {}).value || '';
  if (!url.trim()) { showToast('Pega primero el enlace de Wikipedia'); return; }
  const opts = wcReadOpts();
  b.status = 'loading'; wcRenderBlock(i);
  try {
    const res = await wcScrape(b.name, url.trim(), opts);
    if (res.error) Object.assign(b, { status: 'error', error: res.error, page: res.page, profile: res.profile });
    else Object.assign(b, { status: 'ready', error: '', page: res.page, noCareer: !!res.noCareer, profile: res.parsed.profile, ignored: res.parsed.ignored, rows: wcBuildRows(b.name, res.parsed, opts), applyProfile: opts.profile });
  } catch (e) { Object.assign(b, { status: 'error', error: 'Sin conexión con Wikipedia' }); }
  wcRenderBlock(i);
  document.getElementById('wc-actions').style.display = WC.blocks.some(x => x.status === 'ready') ? 'flex' : 'none';
}

function wcDismiss(i) { const b = WC.blocks[i]; if (!b) return; b.status = 'dismissed'; wcMarkDone(b.name); wcRenderBlock(i); }

function wcToggleBlock(i, on) { document.querySelectorAll(`#wc-b-${i} .wc-chk`).forEach(c => { c.checked = on; }); }

function wcToggleAll(on) { WC.blocks.forEach((b, i) => { if (b.status === 'ready') wcToggleBlock(i, on); }); }

function wcImportAll() { wcImport(WC.blocks.map((b, i) => b.status === 'ready' ? i : -1).filter(i => i >= 0)); }

function wcClear() { WC.blocks = []; document.getElementById('wc-results').innerHTML = ''; document.getElementById('wc-actions').style.display = 'none'; document.getElementById('wc-status').textContent = ''; }

function wcFillTeam(run) {
  const st = document.getElementById('wc-status');
  const raw = document.getElementById('wc-team').value.trim();
  if (!raw) { st.textContent = 'Escribe o elige un equipo.'; return; }
  const onlyMissing = document.getElementById('wc-team-scope').value === 'missing';
  const career = getCareerData();
  const rosterKeys = Object.keys(ROSTERS);
  const names = [], seen = new Set(), unknown = [];
  let total = 0, skipped = 0;
  raw.split(';').map(x => x.trim()).filter(Boolean).forEach(tn => {
    const m = wcMatchTeam(tn);
    const key = rosterKeys.find(t => t === m.team) || rosterKeys.find(t => wcNorm(t) === wcNorm(tn));
    if (!key) { unknown.push(tn); return; }
    (ROSTERS[key] || []).forEach(p => {
      if (!p || !p.n || seen.has(p.n.toLowerCase())) return;
      seen.add(p.n.toLowerCase()); total++;
      if (onlyMissing && (career[p.n.toLowerCase()] || []).length > 1) { skipped++; return; }
      names.push(p.n);
    });
  });
  if (unknown.length) { st.textContent = `No encuentro la plantilla de: ${unknown.join(', ')}. Elige el nombre de la lista desplegable.`; if (!names.length) return; }
  document.getElementById('wc-names').value = names.join('\n');
  if (!names.length) { st.textContent = total ? `Los ${total} jugadores de ese equipo ya tienen historial (más de 1 etapa). Cambia a «Todos los jugadores» si quieres revisarlos igualmente.` : 'Ese equipo no tiene jugadores en su plantilla.'; return; }
  st.textContent = `${names.length} jugador(es) cargados${skipped ? ` (${skipped} omitidos por tener ya historial)` : ''}${unknown.length ? ` · sin plantilla: ${unknown.join(', ')}` : ''}.`;
  if (run) wcRun();
}

function wcFillPending(mode) {
  const n = Math.max(1, Math.min(200, parseInt(document.getElementById('wc-count').value) || 25));
  const done = wcGetDone();
  const career = getCareerData();
  const noProfile = mode === 'profile';
  const needsProfile = k => { const i = PLAYER_INFO[k] || {}; return !i.nacionalidad || !i.altura || !i.posicion || !i.fechaNacimiento; };
  const seen = new Set(), list = [];
  Object.values(ROSTERS).forEach(pl => (pl || []).forEach(p => {
    if (!p || !p.n) return;
    const k = p.n.toLowerCase();
    if (seen.has(k) || done.has(k)) return;
    seen.add(k);
    if (noProfile ? needsProfile(k) : (career[k] || []).length <= 1) list.push(p.n);
  }));
  const total = list.length;
  document.getElementById('wc-names').value = list.slice(0, n).join('\n');
  const what = noProfile ? 'a los que les falta nacionalidad, altura, posición o fecha de nacimiento' : 'con 0–1 etapas registradas';
  document.getElementById('wc-status').textContent = total ? `Hay ${total} jugadores de plantillas ${what}. He puesto los primeros ${Math.min(n, total)}.` : 'No quedan jugadores pendientes 🎉';
}

function wcImport(indices) {
  const data = getCareerData();
  const log = getQaLog();
  const newTeams = new Set();
  let added = 0, updated = 0, skipped = 0, players = 0, profFilled = 0;

  indices.forEach(i => {
    const b = WC.blocks[i]; if (!b || b.status !== 'ready') return;
    const trs = [...document.querySelectorAll(`#wc-b-${i} tbody tr`)];
    const picked = trs.map(tr => ({ tr, j: +tr.dataset.j })).filter(x => x.tr.querySelector('.wc-chk').checked);
    const profChk = document.querySelector(`#wc-b-${i} .wc-prof-chk`);
    const applyProf = !!(profChk && profChk.checked);
    if (!picked.length && !applyProf) return;

    const key = b.name.toLowerCase();
    if (!data[key]) data[key] = [];
    const stints = data[key];
    let a = 0, u = 0;
    // en orden cronológico (el orden de Wikipedia se respeta entre años iguales)
    picked.map((x, n) => ({ x, n, from: parseInt(x.tr.querySelector('.wc-from').value) || 9999 })).sort((p, q) => p.from - q.from || p.n - q.n).forEach(({ x }) => {
      const tr = x.tr, src = b.rows[x.j];
      const raw = tr.querySelector('.wc-team').value.trim();
      const from = parseInt(tr.querySelector('.wc-from').value) || null;
      const to = parseInt(tr.querySelector('.wc-to').value) || null;
      if (!raw || !from || (to && to < from) || isNonTeam(raw)) { skipped++; return; }
      const m = wcMatchTeam(raw);
      if (m.status === 'new') newTeams.add(m.team);
      const vinculo = tr.querySelector('.wc-vin').value;
      const comp = tr.querySelector('.wc-comp').value.trim();
      const rol = src.rol || 'Jugador';
      const same = stints.find(s => s.team === m.team && s.from === from && (s.rol || 'Jugador') === rol);
      if (same) {
        same.to = to; if (vinculo) same.vinculo = vinculo; if (comp && !same.comp) same.comp = comp;
        ensureStintId(same); u++; return;
      }
      // Etapa compacta: solo los campos necesarios (las fichas de jugadores comparten un documento de Firestore de 1 MiB)
      const st = { id: 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8), team: m.team, from, to, playerName: b.name };
      if (m.aliasNombre) { st.aliasNombre = m.aliasNombre; const lh = findTeamLogoHistoryEntry(m.team, to || from); if (lh && lh.logo) st.aliasLogo = lh.logo; }
      if (comp) st.comp = comp;
      if (vinculo) st.vinculo = vinculo;
      if (rol === 'Entrenador') { st.rol = 'Entrenador'; st.cargo = ''; }
      stints.push(st);
      insertStintChronologically(stints, st);
      log.unshift({ playerKey: key, playerName: b.name, stintId: st.id, team: m.team, from, to, seasons: 0, ts: Date.now() });
      a++;
    });
    if (applyProf) {
      const cur = PLAYER_INFO[key] || {};
      const fill = wcProfileFill(b.profile, cur);
      if (Object.keys(fill).length) { PLAYER_INFO[key] = Object.assign({}, cur, fill); profFilled++; }
    }
    added += a; updated += u; players++;
    b.status = 'imported'; b.summary = `${a} etapa(s) añadida(s)${u ? ', ' + u + ' actualizada(s)' : ''}`;
    wcMarkDone(b.name);
    wcRenderBlock(i);
  });

  if (!players) { wcToast('No había nada marcado para importar', 3000); return; }
  newTeams.forEach(t => addNewTeams(t));
  saveCareerData(data);
  saveQaLog(log);
  populateFpTemporadaSelect();
  populateAllPlayerList();
  // Guardado agrupado: copia local al instante y UNA sola subida a Firestore cuando dejes de importar (si no, cada
  // jugador lanzaba un guardado completo de todos los documentos y la página se quedaba pesada).
  saveDataDebounced(2500);
  renderAdminRecentEntries();
  renderQaExistingCareer();
  if (typeof currentPanelPlayer !== 'undefined' && currentPanelPlayer) renderCareer();
  wcUpdateStatusLine();
  const sizeAfter = wcShardKB();
  wcToast(`✅ ${players} jugador(es): ${added} etapas nuevas${updated ? ', ' + updated + ' actualizadas' : ''}${skipped ? ', ' + skipped + ' omitidas (datos incompletos)' : ''}${profFilled ? ' · perfil rellenado en ' + profFilled : ''}`, 4000);
  if (sizeAfter != null && sizeAfter > 900) showToast(`⚠️ Un documento de fichas/carrera ocupa ${sizeAfter} KB de 1024 KB: estás cerca del límite de Firestore`, null, 8000);
  document.getElementById('wc-actions').style.display = WC.blocks.some(b => b.status === 'ready') ? 'flex' : 'none';
}

async function photoFileToSmallDataUrl(file, size) {
  size = size || 128;
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const sx = (bmp.width - side) / 2;
  const sy = Math.max(0, Math.min(bmp.height - side, (bmp.height - side) * 0.2));
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d').drawImage(bmp, sx, sy, side, side, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.8);
}

function ppSetPhoto(value) {
  if (!currentPanelPlayer) return;
  document.getElementById('pp-foto-url').value = value;
  previewPlayerPhoto();
  savePlayerInfo();
}

function phIsPortraitFile(name) { return !!name && !PH_BAD_FILE_RE.test(name); }

function phCommonsUrl(file, width) {
  return 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(String(file).replace(/ /g, '_')) + '?width=' + (width || 250);
}

async function wikidataPortrait(qid) {
  if (!qid) return null;
  const url = 'https://www.wikidata.org/w/api.php?action=wbgetclaims&format=json&origin=*&entity=' + encodeURIComponent(qid) + '&property=P18';
  const r = await fetch(url,{signal:AbortSignal.timeout(5500)});
  if (!r.ok) return null;
  const data = await r.json();
  const claims = (data.claims && data.claims.P18) || [];
  // prioridad: rango "preferred" y luego el resto; se descartan logos/escudos/fotos de grupo
  const order = { preferred: 0, normal: 1, deprecated: 9 };
  const cand = claims
    .filter(c => c.mainsnak && c.mainsnak.datavalue && typeof c.mainsnak.datavalue.value === 'string' && c.rank !== 'deprecated')
    .sort((x, y) => (order[x.rank] ?? 1) - (order[y.rank] ?? 1))
    .map(c => c.mainsnak.datavalue.value)
    .filter(phIsPortraitFile);
  return cand.length ? cand[0] : null;
}

async function wikiFindPlayerPhoto(name) {
  const nk = rNormMatch(name);
  const nTok = nk.split(' ').filter(Boolean);
  for (const lang of ['en', 'es']) {
    const q = name + (lang === 'es' ? ' baloncesto' : ' basketball');
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=0&gsrlimit=5` +
      `&gsrsearch=${encodeURIComponent(q)}&prop=pageimages|description|pageprops&ppprop=wikibase_item&piprop=thumbnail|name&pithumbsize=250`;
    let data;
    try { const r = await fetch(url,{signal:AbortSignal.timeout(5500)}); if (!r.ok) continue; data = await r.json(); } catch (e) { continue; }
    const pages = Object.values((data.query && data.query.pages) || {}).sort((a, b) => (a.index || 99) - (b.index || 99));
    for (const pg of pages) {
      if (!PH_BASKET_RE.test(pg.description || '')) continue; // tiene que ser baloncestista
      const tTok = rNormMatch(String(pg.title).replace(/\(.*?\)/g, '')).split(' ').filter(Boolean);
      if (!phNamesMatch(name, tTok.join(' '))) continue; // el nombre debe coincidir, tolerando diminutivos (Edu ~ Eduardo) pero no personas distintas
      const page = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(pg.title).replace(/ /g, '_'))}`;
      // 1) retrato principal de Wikidata
      let file = null;
      try { file = await wikidataPortrait(pg.pageprops && pg.pageprops.wikibase_item); } catch (e) { /* si falla Wikidata se usa la foto del artículo */ }
      if (file) return { url: phCommonsUrl(file, 250), title: pg.title, lang, page, source: 'wikidata' };
      // 2) foto principal del artículo (si no es un logo/escudo)
      if (pg.thumbnail && pg.thumbnail.source && phIsPortraitFile(pg.pageimage || pg.thumbnail.source)) {
        return { url: pg.thumbnail.source, title: pg.title, lang, page, source: 'wikipedia' };
      }
    }
  }
  return null;
}

async function ppFindPhoto() {
  if (!currentPanelPlayer) return;
  const btn = document.getElementById('pp-foto-find');
  btn.disabled = true; const old = btn.textContent; btn.textContent = '⏳';
  try {
    const searchedPlayer=currentPanelPlayer;
    const cur = getPlayerCurrentTeam(currentPanelPlayer);
    const f = await findBestPlayerPhoto(currentPanelPlayer, cur && cur.team, 'auto');
    if(currentPanelPlayer!==searchedPlayer)return;
    if (f) {
      if(f.review||phHasPhoto(searchedPlayer)){
        document.getElementById('pp-foto-url').value=f.url;
        previewPlayerPhoto();
        if(!confirm('Revisa la propuesta de '+f.source+' para '+searchedPlayer+'. ¿Guardar esta foto?')){
          document.getElementById('pp-foto-url').value=PLAYER_INFO[searchedPlayer.toLowerCase()]?.foto||'';
          previewPlayerPhoto();return;
        }
      }
      ppSetPhoto(f.url); showToast('📷 Foto encontrada en ' + (f.official ? f.source + ' (web oficial)' : 'Wikipedia (' + f.title + ')')); }
    else showToast('No he encontrado foto de ' + currentPanelPlayer + ' (ni en webs oficiales ni en Wikipedia)');
  } catch (e) { showToast('No se pudo conectar para buscar la foto'); }
  finally {btn.disabled = false; btn.textContent = old;}
}

function phPhotoKey(name){
  const n=normText(name);
  return /[Α-ωא-ת]/u.test(n)?n.replace(/[^\p{L}\p{N}]+/gu,' ').trim():rNormMatch(name);
}
function phNameTokens(name) {
  return phPhotoKey(name).replace(/\b(jr|sr|ii|iii|iv)\b/g, ' ').split(' ').filter(Boolean);
}

function phSameNick(a, b) {
  const x = PH_NICK.get(a), y = PH_NICK.get(b);
  if (!x || !y) return false;
  for (const i of x) if (y.has(i)) return true;
  return false;
}

function phLev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

function phTokenMatch(t, u) {
  if (t === u) return 2;
  if (t.length === 1 && u[0] === t) return 2;
  if (u.length === 1 && t[0] === u) return 2;
  if (phSameNick(t, u)) return 1.5;
  const [s, l] = t.length <= u.length ? [t, u] : [u, t];
  if (s.length >= 3 && l.startsWith(s)) return 1.5;                     // Edu → Eduardo, Facu → Facundo
  const maxLev = Math.min(t.length, u.length) >= 9 ? 2 : (Math.min(t.length, u.length) >= 5 ? 1 : 0);
  if (maxLev && phLev(t, u) <= maxLev) return 1;                        // Giannis ~ Yannis, erratas
  return 0;
}

function phNamesMatch(a, b) {
  const ta = phNameTokens(a), tb = phNameTokens(b);
  if (!ta.length || !tb.length) return false;
  if (ta.length === 1 || tb.length === 1) return ta.join(' ') === tb.join(' ');
  const covers = (short, long) => {
    if (short.length < 2 || short.length > long.length) return false;
    const pool = long.slice();
    let fuzzy = 0, anchorLen = 0, lev = false;
    for (const t of short) {
      let bi = -1, bs = 0;
      pool.forEach((u, i) => { const s = phTokenMatch(t, u); if (s > bs || (s === bs && s > 0 && bi < 0)) { bs = s; bi = i; } });
      if (bi < 0) return false;
      if (bs < 2) { fuzzy++; if (bs === 1) lev = true; }
      else if (t === pool[bi]) anchorLen = Math.max(anchorLen, t.length);
      pool.splice(bi, 1);
    }
    return fuzzy === 0 || (fuzzy === 1 && anchorLen >= (lev ? 5 : 4));
  };
  return covers(ta, tb) || covers(tb, ta);
}

const phAliases={
  'pro a alemania':'ProA','barmer 2 basketball bundesliga':'ProA','2 basketball bundesliga':'ProA',
  'lnb elite2':'LNB Pro B','elite2':'LNB Pro B','pro b':'LNB Pro B',
  'elite league':'A2 Grecia','a2 basket league':'A2 Grecia','greek elite league':'A2 Grecia',
  'liga leumit israel':'Liga Leumit','ligat leumit':'Liga Leumit','national league israel':'Liga Leumit',
  'basketbol super ligi':'BSL','turkiye basketbol ligi':'TBL','turkish basketball league':'TBL',
  'lega nazionale pallacanestro':'Serie A2','lnp serie a2':'Serie A2',
  'liga endesa':'ACB','betclic elite':'LNB Pro A','elite 2':'LNB Pro B','lnb elite 2':'LNB Pro B',
  'basketball champions league':'BCL','euroliga':'EuroLeague','eurocup':'EuroCup',
  'easycredit bbl':'BBL','bundesliga':'BBL','basketball bundesliga':'BBL',
  'aba 2':'ABA League 2','aba liga 2':'ABA League 2','aba league 2':'ABA League 2','aba liga':'ABA League',
  'liga acb':'ACB','greek basket league':'GBL','esake':'GBL','lega basket serie a':'LBA',
  'orlen basket liga':'PLK','pbl polonia':'PLK','polska liga koszykowki':'PLK','obl':'PLK',
  '1lm':'1 Liga Polska','1 liga':'1 Liga Polska','pekao s a 1 liga mezczyzn':'1 Liga Polska',
  'orlen basket liga kobiet':'OBLK','urbo nkl':'NKL','leb oro':'Primera FEB','israeli premier league':'Winner League'
};
function phLeagueKey(key){
  const x=rNormMatch(key);
  return LEAGUE_HEADSHOT_PRIORITY.find(k=>rNormMatch(k)===x)|| (Object.hasOwn(phAliases,x)?phAliases[x]:key);
}
function phCompetitions(team,history){
  if(!team||isNonTeam(team))return [];
  const hist=history?history(team):getTeamCompsForYear(team,getCurrentSeasonEndYear());
  const comps=hist.length?hist:TEAM_COMPETITIONS[team]||[];
  return [...new Set(comps.map(phLeagueKey))];
}
function phDirect(l){return LEAGUE_HEADSHOT_PRIORITY.includes(l)}
function phLeaguesFor(team,forced){
  if(forced&&forced!=='auto')return phDirect(forced)?[forced]:[];
  const comps=phCompetitions(team);
  if(!comps.length)return team&&!isNonTeam(team)?['ACB','Primera FEB','ABA League']:['EuroLeague','EuroCup'];
  return LEAGUE_HEADSHOT_PRIORITY.filter(l=>phDirect(l)&&comps.includes(l));
}
function phSetup(){
  const select=document.getElementById('ph-source');
  if(!select)return;
  if(!select.dataset.linked){
    for(const id of ['ph-scope','ph-player','ph-source'])document.getElementById(id).addEventListener('input',()=>{document.getElementById('ph-next').hidden=true});
    select.dataset.linked='1';
  }
  const prev=select.value;
  select.querySelectorAll('optgroup[data-extra]').forEach(x=>x.remove());
  const other=document.createElement('optgroup');
  other.label='Otras ligas · índice y Wikipedia';other.dataset.extra='1';
  const seen=new Set([...select.options].map(x=>x.value));
  for(const c of getAllCompetitions()){
    const k=phLeagueKey(c.key);
    if(!seen.has(k)){other.appendChild(new Option(c.label||k,k));seen.add(k)}
  }
  select.appendChild(other);
  select.value=seen.has(prev)?prev:'auto';
}
let phIndexTask;
function phIndex(){
  if(!phIndexTask)phIndexTask=fetch('/datos/fotos-2026.json?v=13',{signal:AbortSignal.timeout(9000)})
    .then(r=>r.json()).then(data=>{
      const index=new Map();
      for(const [source,rows] of Object.entries(data))for(const [name,team,photo,alt] of rows){
        for(const n of new Set([name,...(alt||[])].map(phPhotoKey))){
          if(!n)continue;
          if(!index.has(n))index.set(n,[]);
          index.get(n).push({name,team,photo,source});
        }
      }
      return index;
    }).catch(()=>{window._phWarnings.add('Índice local no disponible. Se consultarán las webs.');return new Map()});
  return phIndexTask;
}
function phCheckImage(url){
  if(!/^https:\/\//i.test(url))return Promise.resolve(false);
  return new Promise(resolve=>{
    const im=new Image();
    const finish=ok=>{clearTimeout(timer);im.onload=im.onerror=null;resolve(ok)};
    const timer=setTimeout(()=>finish(false),7500);
    im.referrerPolicy='no-referrer';
    im.onload=()=>finish(im.naturalWidth>=40&&im.naturalHeight>=40);
    im.onerror=()=>finish(false);im.src=url;
  });
}

function phFetchRoster(league, team) {
  const season = getCurrentSeasonEndYear() - 1; // 2026-27 -> 2026
  const perTeam = HEADSHOT_PER_TEAM.includes(league);
  if (perTeam && !team) return Promise.resolve([]);
  const key = `${league}|${perTeam ? normText(team) : '*'}|${season}`;
  if (_phRosterCache.has(key)) return _phRosterCache.get(key);
  const qs = new URLSearchParams({ league, season: String(season), v:'13' });
  if (perTeam) qs.set('team', team);
  const p = fetch(`${HEADSHOT_API}?${qs}`,{signal:AbortSignal.timeout(28500)})
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(d => {
      if(d.note||d.disabled)window._phWarnings.add(league+' · '+(d.note||d.disabled));
      if (d.warning && !d.disabled) window._phWarnings.add(`${league}${perTeam ? ' (' + team + ')' : ''}: ${d.warning}`);
      const list = Array.isArray(d.players) ? d.players : [];
      if (!list.length) {                              // no cachear fallos: se reintentará...
        if (perTeam) _phRosterCache.delete(key);
        else setTimeout(() => _phRosterCache.delete(key), 60000);   // ...pero una liga entera (≈40 peticiones) no con cada jugador del lote
      }
      return list;
    })
    .catch(e => {
      window._phWarnings.add(`${league}: el endpoint ${HEADSHOT_API} no responde (${e.message})`);
      if (perTeam) _phRosterCache.delete(key);
      else setTimeout(() => _phRosterCache.delete(key), 60000);
      return [];
    });
  _phRosterCache.set(key, p);
  return p;
}

async function findBestPlayerPhoto(name,team,forced='auto'){
  const checked=new Set(),tk=rNormMatch(team||''),nk=phPhotoKey(name);
  const leagues=phLeaguesFor(team,forced);
  const same=p=>{const t=rNormMatch(p.team||'');return !!(tk&&t&&(tk===t||tk.includes(t)||t.includes(tk)))};
  async function pick(rows,backup=false){
    const hits=rows.filter(p=>p.photo&&!checked.has(p.photo));
    hits.sort((a,b)=>Number(same(b))-Number(same(a))||Number(rNormMatch(b.name)===nk)-Number(rNormMatch(a.name)===nk));
    for(const p of hits){
      checked.add(p.photo);
      if(await phCheckImage(p.photo))return {url:p.photo,source:p.source,official:true,
        review:backup||phPhotoKey(p.name)!==nk||p.source==="Liga Leumit"||p.source==="A2 Grecia"||(!same(p)&&hits.length>1),candidate:p.name,club:p.team};
    }
    return null;
  }
  if(forced!=='wiki'){
    const rows=(await phIndex()).get(nk)||[];
    const primary=rows.filter(p=>leagues.includes(p.source)).sort((a,b)=>leagues.indexOf(a.source)-leagues.indexOf(b.source));
    const first=await pick(primary);
    if(first)return first;
    for(const league of leagues){
      const roster=await phFetchRoster(league,team);
      const hits=roster.filter(p=>p.photo&&(phNamesMatch(name,p.name)||(p.altNames||[]).some(n=>phNamesMatch(name,n))));
      const photo=await pick(hits);
      if(photo)return photo;
    }
    if(!phDirect(forced)||['TBL','BSL','A2 Grecia'].includes(forced)){
      const other=await pick(rows,true);
      if(other)return other;
    }
  }
  if(!phDirect(forced)||['TBL','BSL','A2 Grecia'].includes(forced)){
    const w=await wikiFindPlayerPhoto(name);
    if(w&&await phCheckImage(w.url))return {...w,official:false,review:true};
  }
  return null;
}

async function phHealthCheck() {
  const prog = document.getElementById('ph-progress');
  const btn = document.getElementById('ph-health');
  if (btn) btn.disabled = true;
  prog.textContent = 'Comprobando todas las webs (puede tardar hasta ~25 s)…';
  try {
    const r = await fetch(HEADSHOT_API + '?league=health&season='+(getCurrentSeasonEndYear()-1),{signal:AbortSignal.timeout(29500)});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    const rows = d.results.slice().sort((a, b) => (b.ok - a.ok) || (!!a.disabled - !!b.disabled) || a.league.localeCompare(b.league)).map(x => {
      const icon = x.disabled ? '⚪' : (x.ok ? ((x.photoOk === false || x.note) ? '🟡' : '🟢') : '🔴');
      const info = x.disabled ? 'sin fuente oficial todavía (usa Wikipedia): ' + mEsc(x.disabled) : x.ok
        ? `${x.count} jugadores con foto · ${x.ms} ms${x.photoOk === false ? ' · la imagen no se pudo descargar' : ''}${x.note ? ' · ⚠️ ' + mEsc(x.note) : ''}${x.note && x.htmlSample ? `<details><summary>Detalle (cópialo y pásamelo)</summary><textarea readonly style="width:100%;height:90px;font-size:11px;">${mEsc(x.htmlSample)}</textarea></details>` : ''}${x.sample && x.sample.length ? ' · ej. ' + mEsc(x.sample.join(', ')) : ''}${x.samplePhoto ? ` · <a href="${mEsc(x.samplePhoto)}" target="_blank" rel="noopener noreferrer">ver foto de muestra</a>` : ''}`
        : mEsc(x.warning || 'Sin respuesta') + (x.htmlSample ? `<details><summary>HTML de muestra (cópialo y pásamelo)</summary><textarea readonly style="width:100%;height:90px;font-size:11px;">${mEsc(x.htmlSample)}</textarea></details>` : '');
      return `<div style="padding:3px 0;">${icon} <b>${mEsc(x.league)}</b> — ${info}</div>`;
    }).join('');
    const ok = d.results.filter(x => x.ok).length, off = d.results.filter(x => x.disabled).length;
    prog.innerHTML = `<b>${ok} de ${d.results.length - off}</b> webs activas funcionan (${off} sin fuente oficial):${rows}`;
  } catch (e) {
    prog.innerHTML = '⚠️ No se pudo ejecutar la comprobación: ' + mEsc(e.message) + '. ¿Está desplegado <code>api/player-headshots.js</code>?';
  }
  if (btn) btn.disabled = false;
}

function phPlayersAll(includeCoaches,scope) {
  const seen = new Map();
  Object.entries(ROSTERS).forEach(([team, list]) => (list || []).forEach(p => {
    if (!p || !p.n || (p.isCoach && !includeCoaches) || (scope && normText(team)!==normText(scope))) return;
    const k = p.n.toLowerCase();
    if (!seen.has(k)) seen.set(k, { name: p.n, team });
  }));
  return [...seen.values()];
}

function phHasPhoto(name) { return !!((PLAYER_INFO[name.toLowerCase()] || {}).foto); }

function phRefreshStats() {
  phSetup();
  const el = document.getElementById('ph-stats');
  if (!el) return;
  const all = phPlayersAll();
  const withPhoto = all.filter(p => phHasPhoto(p.name)).length;
  const pct = all.length ? Math.round(100 * withPhoto / all.length) : 0;
  let size = '';
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(buildFirestoreShards().shard_players)).length;
    const kb = Math.round(bytes / 1024), lim = 1024;
    size = ` · Fichas de jugadores: <b>${kb} KB</b> de ${lim} KB <span class="ph-bar"><i style="width:${Math.min(100, Math.round(100 * kb / lim))}%; background:${kb > 800 ? 'var(--c-red)' : 'var(--brand-orange)'}"></i></span>`;
  } catch (e) { /* sin medidor */ }
  el.innerHTML = `<b>${withPhoto}</b> de ${all.length} jugadores con foto (${pct}%)${size}`;
  mirrorRefreshStatus();
}

function phStop() { window._ph.stop = true; }

function phClear() { window._ph.results = []; document.getElementById('ph-grid').innerHTML = ''; document.getElementById('ph-actions').style.display = 'none'; document.getElementById('ph-progress').textContent = ''; }

async function phRun(next=false) {
  const ph = window._ph;
  if (ph.running) return;
  const scopeRaw = document.getElementById('ph-scope').value.trim();
  const forcedSource = (document.getElementById('ph-source') || {}).value || 'auto';
  const prog = document.getElementById('ph-progress');
  const query=phPhotoKey(document.getElementById('ph-player').value);
  const scope=scopeRaw?(resolveTeamAlias(scopeRaw)?.canonical||scopeRaw):'';
  const history=teamHistoryLookup(getCurrentSeasonEndYear()),byClub=new Map();
  const pool=phPlayersAll(!!scope||!!query,scope).filter(p=>{
    if(scope&&normText(p.team)!==normText(scope))return false;
    if(query&&!phPhotoKey(p.name).includes(query))return false;
    if(!scope&&!query&&phHasPhoto(p.name))return false;
    if(scope||query||forcedSource==='auto'||forcedSource==='wiki')return true;
    if(!byClub.has(p.team))byClub.set(p.team,phCompetitions(p.team,history));
    return byClub.get(p.team).includes(forcedSource);
  });
  const button=document.getElementById('ph-next');
  if(ph.results.some(r=>r.on)&&!confirm('Quedan fotos seleccionadas sin guardar. ¿Descartar la selección y continuar?'))return;
  const batchKey=JSON.stringify([scope,query,forcedSource]);
  if(!next||ph.batchKey!==batchKey){ph.visited=new Set();ph.batchKey=batchKey}
  const rest=pool.filter(p=>!ph.visited.has(p.name.toLowerCase()));
  const todo=rest.slice(0,120);
  button.hidden=true;
  if(!todo.length){
    phClear();
    prog.textContent=next?'Has llegado al final.':scope||query?'No hay jugadores que coincidan en las plantillas.':'No quedan jugadores sin foto en este filtro. Para buscar en otra liga, indica el equipo o el jugador.';
    return;
  }
  _phRosterCache.clear();
  if(!next)phIndexTask=undefined;
  const saveBtn=document.getElementById('ph-save');
  saveBtn.disabled=true;
  document.getElementById('ph-grid').replaceChildren();
  ph.running = true; ph.stop = false; ph.results = [];
  window._phWarnings.clear();
  document.getElementById('ph-run').disabled = true; document.getElementById('ph-stop').style.display = '';
  document.getElementById('ph-actions').style.display = 'none';
  let done = 0, news = 0, replaces = 0, same = 0;
  const queue = todo.slice();
  const worker = async () => {
    while (queue.length && !ph.stop) {
      const p = queue.shift();
      try {
        const f = await findBestPlayerPhoto(p.name, p.team, forcedSource);
        if (f) {
          const cur = (PLAYER_INFO[p.name.toLowerCase()] || {}).foto || '';
          if (cur && cur === f.url) same++;                       // ya tiene exactamente esa foto
          else if (cur) { ph.results.push({ name: p.name, team: p.team, ...f, current: cur, replaces: true, on: false }); replaces++; }
          else { ph.results.push({ name: p.name, team: p.team, ...f, on: !f.review }); news++; }
        }
      } catch (e) { window._phWarnings.add('Alguna búsqueda no respondió. El resto del lote continúa.'); }
      ph.visited.add(p.name.toLowerCase());
      done++;
      prog.innerHTML = `Buscando… <b>${done}</b> de ${todo.length} · ${news} nuevas${replaces ? ' · ' + replaces + ' para reemplazar' : ''}`;
      if(fastPaint())phRenderGrid();
    }
  };
  let paintAt=0;
  function fastPaint(){if(Date.now()<paintAt)return false;paintAt=Date.now()+650;return true}
  await Promise.all([worker(), worker(), worker()]);
  ph.running = false;
  button.hidden=rest.length<=done;
  button.textContent='Siguiente tanda · '+(rest.length-done)+' pendientes';
  document.getElementById('ph-run').disabled = false; document.getElementById('ph-stop').style.display = 'none';
  const resumen = `<b>${news}</b> fotos nuevas` + (replaces ? ` · <b>${replaces}</b> de jugadores que ya tenían otra (sin marcar: márcalas para reemplazarlas)` : '') + (same ? ` · ${same} sin cambios` : '');
  const avisos = window._phWarnings.size ? `<br>⚠️ ${[...window._phWarnings].slice(0,6).map(mEsc).join('<br>⚠️ ')}` : '';
  prog.innerHTML = `${ph.stop ? 'Detenido' : 'Terminado'} (${done} de ${todo.length} buscados): ${resumen}. Revisa antes de guardar.` + avisos;
  phRenderGrid();
}

function phRenderGrid() {
  const grid = document.getElementById('ph-grid');
  const res = window._ph.results;
  grid.innerHTML = res.map((r, i) => {
    const nameHtml = r.editable
      ? `<input class="form-input ph-name-input" list="all-player-list" value="${mEsc(r.name)}" placeholder="Nombre del jugador" onclick="event.stopPropagation()" onchange="phRename(${i}, this.value)">`
      : `<span class="ph-name">${mEsc(r.name)}</span>`;
    const sub = r.editable
      ? `<span class="ph-status ${r.known ? 'ok' : 'warn'}">${r.known ? '✓ jugador existente' : (r.suggest ? '¿' + mEsc(r.suggest) + '?' : '🆕 no existe en la base de datos')}${r.replaces ? ' · reemplaza la foto actual' : ''}</span>`
      : `<span class="ph-sub">${mEsc(r.team || '')}</span>` + (r.current ? `<span class="ph-status warn">↻ ya tiene otra foto: márcala para reemplazarla</span>` : '');
    const src = r.official
      ? `<span class="ph-src ph-official" title="${mEsc(r.url)}">✔ ${mEsc(r.source)} · web oficial</span>`
      : r.page
      ? `<a class="ph-src" href="${mEsc(r.page)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${mEsc(r.title)} · ${r.lang}.wikipedia${r.source === 'wikidata' ? ' · Wikidata' : ''} ↗</a>`
      : `<span class="ph-src" title="${mEsc(r.url)}">${mEsc(r.url.replace(/^https?:\/\//, '').slice(0, 38))}…</span>`;
    return `<label class="ph-item ${r.on ? 'on' : ''} ${r.broken ? 'broken' : ''}">
      <input type="checkbox" ${r.on ? 'checked' : ''} onchange="phToggle(${i}, this.checked)">
      <img src="${mEsc(r.url)}" alt="${mEsc(r.name)}" loading="lazy" referrerpolicy="no-referrer" onerror="phImgError(${i})">
      ${r.current ? `<img class="ph-cur" src="${mEsc(r.current)}" alt="Foto actual" title="Foto actual" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
      ${nameHtml}${sub}${src}${r.review?'<span class="ph-status warn">Revisar · '+mEsc([r.candidate||r.title,r.club].filter(Boolean).join(' · '))+'</span>':''}
      ${r.broken ? '<span class="ph-status warn">⚠️ la imagen no carga</span>' : ''}
    </label>`;
  }).join('');
  phRenderCount();
  document.getElementById('ph-actions').style.display = res.length ? '' : 'none';
}

function phImgError(i) { const r = window._ph.results[i]; if (!r || r.broken) return; r.broken = true; r.on = false; phRenderGrid(); }

function phRename(i, v) {
  const r = window._ph.results[i]; if (!r) return;
  v = (v || '').trim(); r.name = v;
  const hit = v && mGetNames().find(n => n.toLowerCase() === v.toLowerCase());
  if (hit) { r.name = hit; r.known = true; r.suggest = ''; r.replaces = phHasPhoto(hit); } else { r.known = false; r.suggest = (v && mSuggestNames(v)[0]) || ''; r.replaces = false; }
  if (r.known && !r.broken) r.on = true;
  phRenderGrid();
}

function phParseList(text) {
  const out = [];
  String(text || '').split(/\r?\n/).forEach(line => {
    line = line.trim();
    if (!line) return;
    const um = line.match(/https?:\/\/[^\s,;|\t"'<>]+/i);
    if (!um) return;
    const url = um[0].replace(/[)\].,;]+$/, '');
    const name = line.replace(um[0], ' ').replace(/^[\s,;|\t"'\-–—:]+|[\s,;|\t"'\-–—:]+$/g, '').replace(/\s{2,}/g, ' ').trim();
    if (name) out.push({ name, url });
  });
  return out;
}

function phImportList() {
  const ta = document.getElementById('ph-list');
  const items = phParseList(ta.value);
  const prog = document.getElementById('ph-progress');
  if (!items.length) { prog.textContent = 'No he encontrado ninguna línea con "Nombre, https://enlace-de-la-foto". Escribe una por línea.'; return; }
  const replace = document.getElementById('ph-replace').checked;
  const names = mGetNames();
  const ph = window._ph;
  let ok = 0, unknown = 0, skipped = 0;
  const seen = new Set(ph.results.map(r => (r.name || '').toLowerCase() + '|' + r.url));
  items.forEach(it => {
    if (seen.has(it.name.toLowerCase() + '|' + it.url)) return;
    const hit = names.find(n => n.toLowerCase() === it.name.toLowerCase());
    const sugg = hit ? '' : (mSuggestNames(it.name)[0] || '');
    const has = hit ? phHasPhoto(hit) : false;
    if (has && !replace) { skipped++; return; }
    ph.results.push({ name: hit || it.name, url: it.url, editable: true, known: !!hit, suggest: sugg, replaces: has, on: !!hit });
    if (hit) ok++; else unknown++;
  });
  prog.innerHTML = `Lista leída: <b>${items.length}</b> líneas · ${ok} jugadores reconocidos` + (unknown ? ` · <b>${unknown}</b> con nombre que no existe (revisa el nombre o márcalas si quieres crearlas)` : '') + (skipped ? ` · ${skipped} omitidas porque ya tienen foto` : '') + '. Revisa y pulsa Guardar.';
  ta.value = '';
  phRenderGrid();
}

function phToggle(i, on) { window._ph.results[i].on = on; const el = document.querySelectorAll('.ph-item')[i]; if (el) el.classList.toggle('on', on); phRenderCount(); }

function phRenderCount() { const n = window._ph.results.filter(r => r.on && r.name).length; document.getElementById('ph-save').textContent = 'Guardar seleccionadas (' + n + ')'; document.getElementById('ph-save').disabled = !n||window._ph.running; }

function phSave() {
  const sel = window._ph.results.filter(r => r.on && r.name && !r.broken);
  if (!sel.length||window._ph.running) return;
  const mirrorOn = !!((document.getElementById('ph-mirror-on') || {}).checked);
  const mirrorKeys = sel.map(r => r.name.toLowerCase());
  sel.forEach(r => {
    const key = r.name.toLowerCase();
    const cur = PLAYER_INFO[key] || { posicion: '', altura: '', nacionalidad: '', nacionalidad2: '' };
    PLAYER_INFO[key] = Object.assign({}, cur, { foto: r.url });
  });
  if (typeof runSnapshotRepaint === 'function') runSnapshotRepaint();
  phClear(); phRefreshStats();
  showToast('📷 ' + sel.length + ' fotos guardadas en este navegador · subiendo al servidor…', null, 6000);
  // Antes se anunciaba "guardadas" sin esperar al servidor: si la subida fallaba, las fotos parecían guardadas
  // y desaparecían días después. Ahora se espera y se avisa con claridad.
  saveData().then(ok => {
    if (!ok) {
      showToast('⚠️ Las ' + sel.length + ' fotos NO han llegado al servidor (solo están en este navegador). No borres los datos del navegador y vuelve a pulsar Guardar; revisa el medidor de KB de las fichas.', null, 20000);
    } else {
      showToast('✅ ' + sel.length + ' fotos guardadas en el servidor');
    }
  });
  if (mirrorOn) mirrorSelected(mirrorKeys);
}

async function mirrorConfig(force) {
  const m = window._mirror;
  if (m.cfg && !force) return m.cfg;
  try {
    const r = await fetch(MIRROR_API,{cache:'no-store'});
    if (!r.ok) {
      // Se añade el texto de la respuesta: así se distingue "la función se rompe al arrancar" (Vercel: FUNCTION_INVOCATION_FAILED)
      // de un error propio de la función, y no hace falta abrir los registros de Vercel para saber por dónde ir.
      const body = (await r.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 140);
      throw new Error('HTTP ' + r.status + (body ? ': ' + body : ''));
    }
    m.cfg = await r.json();
  } catch (e) {
    m.cfg = { configured: false, missing: [], serverError: 'Error en /api/save-photo · '+e.message, base: '' };
  }
  return m.cfg;
}

function mirrorIsCopy(url, base) { return !!base && typeof url === 'string' && url.startsWith(base + '/'); }

function mirrorIsOldCopy(url, base) {
  if (typeof url !== 'string' || !base || mirrorIsCopy(url, base) || !/^https:\/\/raw\.githubusercontent\.com\//.test(url)) return false;
  const dir = base.split('/').pop().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('/' + dir + '/[^/?#]+(?:\\?[^#]*)?$').test(url);   // solo si está en la carpeta de fotos (p. ej. /fotos/...)
}

function mirrorPending(base) {
  return Object.keys(PLAYER_INFO).filter(k => { const f = PLAYER_INFO[k] && PLAYER_INFO[k].foto; return f && !mirrorIsCopy(f, base) && !mirrorIsOldCopy(f, base); });
}

function mirrorProbe(url, ms = 8000) {
  return new Promise(resolve => {
    const img = new Image();
    const t = setTimeout(() => { img.onload = img.onerror = null; resolve(false); }, ms);
    img.onload = () => { clearTimeout(t); resolve(true); };
    img.onerror = () => { clearTimeout(t); resolve(false); };
    img.referrerPolicy = 'no-referrer';
    img.src = url;
  });
}

async function mirrorPhotos(keys, progress) {
  const m = window._mirror;
  if (m.running) return { ok: 0, failed: [], error: 'Ya hay una copia en curso', total: 0 };
  const cfg = await mirrorConfig();
  if (!cfg.configured) return { ok: 0, failed: [], error: cfg.serverError || 'Falta configurar en Vercel: ' + cfg.missing.join(', '), total: 0 };
  const user = firebaseAuth && firebaseAuth.currentUser;
  if (!user) return { ok: 0, failed: [], error: 'Inicia sesión con tu cuenta de administrador para guardar copias', total: 0 };

  const todo = keys.filter(k => { const f = PLAYER_INFO[k] && PLAYER_INFO[k].foto; return f && !mirrorIsCopy(f, cfg.base) && !mirrorIsOldCopy(f, cfg.base); });
  // Tandas de hasta 12 fotos y ~2 MB de datos por petición (las subidas desde archivo van incrustadas como data:)
  const batches = []; let cur = [], size = 0;
  todo.forEach(k => {
    const f = PLAYER_INFO[k].foto;
    if (cur.length >= 12 || (cur.length && size + f.length > 2e6)) { batches.push(cur); cur = []; size = 0; }
    cur.push({ key: k, url: f }); size += f.length;
  });
  if (cur.length) batches.push(cur);

  m.running = true; m.stop = false; m.failed = [];
  let ok = 0, done = 0, fatal = '';
  try {
    for (let i = 0; i < batches.length && !m.stop && !fatal; i++) {
      const batch = batches[i];
      let d;
      try {
        const token = await user.getIdToken();   // se renueva solo si ha caducado
        const r = await radarFirestoreFetch(MIRROR_API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }, body: JSON.stringify({ items: batch }) });
        d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
      } catch (e) { fatal = e.message; break; }
      const results = d.results || [];
      // Si TODA la tanda falla por un error de GitHub (token sin permiso, repositorio mal puesto...) no tiene sentido seguir
      if (results.length && results.every(x => !x.ok) && /^GitHub/.test(results[0].error || '')) { fatal = results[0].error; break; }
      results.forEach(res => {
        const orig = batch.find(b => b.key === res.key);
        if (res.ok && orig) {
          // Solo se cambia el enlace si la foto de la ficha sigue siendo la que se copió (por si cambió mientras tanto)
          if (PLAYER_INFO[res.key] && PLAYER_INFO[res.key].foto === orig.url) { PLAYER_INFO[res.key] = Object.assign({}, PLAYER_INFO[res.key], { foto: res.url }); ok++; }
        } else if (!res.ok) m.failed.push({ key: res.key, error: res.error });
      });
      done += batch.length;
      if (progress) progress({ done, total: todo.length, ok, failed: m.failed.length });
      if (i % 4 === 3) saveDataDebounced();
    }
  } finally { m.running = false; }
  if (ok) { if (typeof runSnapshotRepaint === 'function') runSnapshotRepaint(); await saveData(); }
  return { ok, failed: m.failed, error: fatal, stopped: m.stop, total: todo.length };
}

async function mirrorSelected(keys) {
  const cfg = await mirrorConfig();
  if (!cfg.configured) { showToast(cfg.serverError || '💾 Copia en GitHub sin configurar: falta ' + cfg.missing.join(', '), null, 9000); return; }
  showToast('💾 Copiando ' + keys.length + ' fotos a GitHub…', null, 4000);
  const r = await mirrorPhotos(keys);
  if (r.error) showToast('⚠️ ' + r.error, null, 12000);
  else showToast('💾 ' + r.ok + ' fotos copiadas a GitHub' + (r.failed.length ? ' · ' + r.failed.length + ' no se pudieron copiar (se conserva su enlace)' : ''), null, 8000);
  phRefreshStats();
}

async function mirrorRewrite() {
  const st = document.getElementById('ph-mirror-status');
  if (window._mirror.running) return;
  const cfg = await mirrorConfig(true);
  if (!cfg.configured) { st.textContent = cfg.serverError || '⚠️ Falta configurar en Vercel: ' + cfg.missing.join(', '); return; }
  const dir = cfg.base.split('/').pop();   // p. ej. "fotos"
  const re = new RegExp('^https://raw\\.githubusercontent\\.com/[^/]+/[^/]+/[^/]+/(?:.*/)?' + dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/([^/?#]+)(\\?[^#]*)?$');
  const keys = Object.keys(PLAYER_INFO).filter(k => { const f = PLAYER_INFO[k] && PLAYER_INFO[k].foto; return f && !mirrorIsCopy(f, cfg.base) && re.test(f); });
  if (!keys.length) { st.textContent = 'ℹ️ No hay copias de otro repositorio que cambiar.'; return; }
  const before = PLAYER_INFO[keys[0]].foto, after = before.replace(re, cfg.base + '/$1$2');
  st.textContent = '🔎 Comprobando que las fotos están en el repositorio nuevo…';
  const reachable = await mirrorProbe(after);
  const msg = 'Se van a cambiar ' + keys.length + ' enlaces al repositorio actual.\n\nEjemplo:\n  de: ' + before + '\n  a:  ' + after + '\n\n'
    + (reachable ? '✅ La foto de ejemplo SÍ se ve en el repositorio nuevo.'
                 : '⚠️ La foto de ejemplo NO se ve todavía en el repositorio nuevo. ¿Has copiado ya allí la carpeta de fotos y es público? Si cambias los enlaces ahora seguirán rotos hasta que los archivos estén.')
    + '\n\n¿Continuar?';
  if (!confirm(msg)) { mirrorRefreshStatus(); return; }
  keys.forEach(k => { PLAYER_INFO[k] = Object.assign({}, PLAYER_INFO[k], { foto: PLAYER_INFO[k].foto.replace(re, cfg.base + '/$1$2') }); });
  if (typeof runSnapshotRepaint === 'function') runSnapshotRepaint();
  await saveData();
  st.textContent = '✅ ' + keys.length + ' enlaces cambiados al repositorio actual.';
  phRefreshStats();
}

function mirrorStop() { window._mirror.stop = true; }

async function mirrorAll() {
  const m = window._mirror;
  if (m.running) return;
  const st = document.getElementById('ph-mirror-status');
  const btn = document.getElementById('ph-mirror-btn'), stop = document.getElementById('ph-mirror-stop');
  const cfg = await mirrorConfig(true);
  if (!cfg.configured) { st.textContent = cfg.serverError || '⚠️ Falta configurar en Vercel: ' + cfg.missing.join(', '); return; }
  const pending = mirrorPending(cfg.base);
  if (!pending.length) { st.textContent = '✅ Todas las fotos ya tienen copia en GitHub.'; return; }
  if (!confirm('Se van a copiar ' + pending.length + ' fotos a tu repositorio de GitHub (en tandas de 12). Las que no se puedan descargar conservan su enlace actual.\n\n¿Continuar?')) return;
  if (btn) btn.disabled = true; if (stop) stop.style.display = '';
  const r = await mirrorPhotos(pending, p => { st.textContent = '💾 Copiando… ' + p.done + ' de ' + p.total + ' · copiadas ' + p.ok + ' · fallos ' + p.failed; });
  if (btn) btn.disabled = false; if (stop) stop.style.display = 'none';
  const fails = document.getElementById('ph-mirror-fails');
  if (fails) {
    if (r.failed.length) {
      fails.style.display = '';
      fails.innerHTML = '<summary>' + r.failed.length + ' fotos no se pudieron copiar (conservan su enlace)</summary><div style="font-size:11px; max-height:160px; overflow:auto; margin-top:6px;">'
        + r.failed.map(f => '<div><b>' + f.key.replace(/[<>&]/g, '') + '</b> — ' + String(f.error).replace(/[<>&]/g, '') + '</div>').join('') + '</div>';
    } else fails.style.display = 'none';
  }
  if (r.error) st.textContent = '⚠️ ' + r.error + (r.ok ? ' · antes de parar se copiaron ' + r.ok : '');
  else st.textContent = (r.stopped ? '⏹ Detenido · ' : '✅ ') + r.ok + ' fotos copiadas a GitHub' + (r.failed.length ? ' · ' + r.failed.length + ' con fallo' : '');
  phRefreshStats();
}

function mirrorRefreshStatus() {
  const el = document.getElementById('ph-mirror-status');
  const m = window._mirror;
  logoRefreshStatus();
  if (!el || m.running) return;
  if (!m.cfg) {
    if (!m.loading) { m.loading = true; mirrorConfig().then(() => { m.loading = false; mirrorRefreshStatus(); }); }
    return;
  }
  if (!m.cfg.configured) { el.textContent = m.cfg.serverError || '⚠️ Copias en GitHub sin configurar (falta en Vercel: ' + m.cfg.missing.join(', ') + ')'; return; }
  const all = Object.keys(PLAYER_INFO).filter(k => PLAYER_INFO[k] && PLAYER_INFO[k].foto);
  const pending = mirrorPending(m.cfg.base).length;
  const old = all.filter(k => mirrorIsOldCopy(PLAYER_INFO[k].foto, m.cfg.base)).length;
  el.innerHTML = '💾 Copias en GitHub: <b>' + (all.length - pending - old) + '</b> de ' + all.length + ' fotos'
    + (pending ? ' · <b>' + pending + '</b> aún dependen de una web externa' : '')
    + (old ? ' · <b>' + old + '</b> apuntan a otro repositorio (pulsa 🔁 Arreglar enlaces antiguos)' : '')
    + (!pending && !old ? ' · todas a salvo ✅' : '');
}

function logoRefs(team, career) {
  const refs = [];
  const add = (name, obj, prop) => { if (obj && typeof obj[prop] === 'string' && /^(https?:\/\/|data:image\/)/i.test(obj[prop])) refs.push({ team: name, obj, prop }); };
  Object.keys(TEAM_LOGOS).forEach(t => add(t, TEAM_LOGOS, t));
  [TEAM_LOGO_HISTORY, TEAM_ALIASES, TEAM_COMP_HISTORY].forEach(map => Object.keys(map).forEach(t => (map[t] || []).forEach(e => add(t, e, 'logo'))));
  Object.values(career).forEach(list => (Array.isArray(list) ? list : []).forEach(st => add(st && st.team, st, 'aliasLogo')));
  return team ? refs.filter(r => r.team === team) : refs;
}

function logoIsCopy(url, cfg) {
  return mirrorIsCopy(url, cfg.logosBase) || (!!cfg.repo && url.startsWith('https://cdn.jsdelivr.net/gh/' + cfg.repo + '@'));
}

function logoPending(cfg, team) {
  const pending = new Map();
  logoRefs(team, getCareerData()).forEach(r => { const u = r.obj[r.prop]; if (!logoIsCopy(u, cfg) && !pending.has(u)) pending.set(u, r.team || 'equipo'); });
  return pending;
}

async function mirrorLogos(team, progress) {
  const m = window._mirror;
  if (m.running) return { ok: 0, failed: [], error: 'Ya hay una copia en curso', total: 0 };
  const cfg = await mirrorConfig();
  if (!cfg.configured) return { ok: 0, failed: [], error: cfg.serverError || 'Falta configurar en Vercel: ' + cfg.missing.join(', '), total: 0 };
  if (!cfg.logosBase) return { ok: 0, failed: [], error: 'Falta desplegar la versión nueva de api/save-photo.js', total: 0 };
  const user = firebaseAuth && firebaseAuth.currentUser;
  if (!user) return { ok: 0, failed: [], error: 'Inicia sesión con tu cuenta de administrador para guardar copias', total: 0 };

  const todo = [...logoPending(cfg, team)];
  const batches = []; let cur = [], size = 0;
  todo.forEach(([url, name], i) => {
    if (cur.length >= 12 || (cur.length && size + url.length > 2e6)) { batches.push(cur); cur = []; size = 0; }
    cur.push({ key: 'logo' + i, name, url }); size += url.length;
  });
  if (cur.length) batches.push(cur);

  m.running = true; m.stop = false;
  let ok = 0, done = 0, fatal = '';
  const failed = [];
  try {
    for (let i = 0; i < batches.length && !m.stop; i++) {
      const batch = batches[i];
      let d;
      try {
        const token = await user.getIdToken();
        const r = await radarFirestoreFetch(MIRROR_API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }, body: JSON.stringify({ kind: 'logo', items: batch }) });
        d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
      } catch (e) { fatal = e.message; break; }
      const results = d.results || [];
      if (results.length && results.every(x => !x.ok) && /^GitHub/.test(results[0].error || '')) { fatal = results[0].error; break; }
      const copies = new Map();
      results.forEach(res => {
        const orig = batch.find(b => b.key === res.key);
        if (!orig) return;
        if (res.ok) copies.set(orig.url, res.url); else failed.push({ key: orig.name, error: res.error });
      });
      if (copies.size) {
        // Se leen los datos de nuevo: han podido cambiar mientras se subía la tanda
        const career = getCareerData();
        logoRefs('', career).forEach(ref => { const u = copies.get(ref.obj[ref.prop]); if (u) ref.obj[ref.prop] = u; });
        saveCareerData(career);
        ok += copies.size;
        await saveData();
      }
      done += batch.length;
      if (progress) progress({ done, total: todo.length, ok, failed: failed.length });
    }
  } finally { m.running = false; }
  if (ok && typeof runSnapshotRepaint === 'function') runSnapshotRepaint();
  return { ok, failed, error: fatal, stopped: m.stop, total: todo.length };
}

async function mirrorTeamLogos(team) {
  if (!isAdmin() || window._mirror.running) return;
  const cfg = await mirrorConfig();
  if (!cfg.configured || !cfg.logosBase || !logoPending(cfg, team).size) return;
  const r = await mirrorLogos(team);
  if (r.error) showToast('⚠️ Escudos sin copiar: ' + r.error, null, 12000);
  else showToast('💾 ' + r.ok + ' escudos copiados a GitHub' + (r.failed.length ? ' · ' + r.failed.length + ' no se pudieron copiar (se conserva su enlace)' : ''), null, 8000);
  logoRefreshStatus();
}

async function mirrorAllLogos() {
  if (window._mirror.running) return;
  const st = document.getElementById('logo-mirror-status');
  const btn = document.getElementById('logo-mirror-btn'), stop = document.getElementById('logo-mirror-stop');
  const cfg = await mirrorConfig(true);
  if (!cfg.configured) { st.textContent = cfg.serverError || '⚠️ Falta configurar en Vercel: ' + cfg.missing.join(', '); return; }
  const total = logoPending(cfg).size;
  if (!total) { st.textContent = '✅ Todos los escudos ya tienen copia en GitHub.'; return; }
  if (!confirm('Se van a copiar ' + total + ' escudos (actuales y antiguos) a tu repositorio de GitHub. Los que no se puedan descargar conservan su enlace actual.\n\n¿Continuar?')) return;
  btn.disabled = true; stop.style.display = '';
  const r = await mirrorLogos('', p => { st.textContent = '💾 Copiando… ' + p.done + ' de ' + p.total + ' · copiados ' + p.ok + ' · fallos ' + p.failed; });
  btn.disabled = false; stop.style.display = 'none';
  const fails = document.getElementById('logo-mirror-fails');
  fails.style.display = r.failed.length ? '' : 'none';
  fails.innerHTML = '<summary>' + r.failed.length + ' escudos no se pudieron copiar (conservan su enlace)</summary><div style="font-size:11px; max-height:160px; overflow:auto; margin-top:6px;">'
    + r.failed.map(f => '<div><b>' + String(f.key).replace(/[<>&]/g, '') + '</b> — ' + String(f.error).replace(/[<>&]/g, '') + '</div>').join('') + '</div>';
  if (r.error) st.textContent = '⚠️ ' + r.error + (r.ok ? ' · antes de parar se copiaron ' + r.ok : '');
  else st.textContent = (r.stopped ? '⏹ Detenido · ' : '✅ ') + r.ok + ' escudos copiados a GitHub' + (r.failed.length ? ' · ' + r.failed.length + ' con fallo' : '');
}

function logoRefreshStatus() {
  const el = document.getElementById('logo-mirror-status');
  const cfg = window._mirror.cfg;
  if (!el || !cfg || window._mirror.running) return;
  if (!cfg.configured) { el.textContent = cfg.serverError || '⚠️ Copias de escudos sin configurar'; return; }
  const pending = logoPending(cfg).size;
  el.textContent = pending ? '🛡️ ' + pending + ' escudos (actuales o antiguos) aún dependen de una web externa' : '🛡️ Todos los escudos a salvo ✅';
}

function previewPlayerPhoto() {
  const url = document.getElementById('pp-foto-url').value.trim();
  const img = document.getElementById('pp-foto-preview-img');
  const placeholder = document.getElementById('pp-foto-placeholder');
  if (url) {
    img.src = url;
    img.style.display = 'block';
    img.onerror = () => { img.style.display = 'none'; placeholder.style.display = 'flex'; };
    img.onload = () => { placeholder.style.display = 'none'; };
    placeholder.style.display = 'none';
  } else {
    img.style.display = 'none';
    placeholder.style.display = 'flex';
  }
}

async function handlePlayerPhotoUpload(event){
 const files=[...event.target.files].slice(0,1);event.target.value='';
 await careerUploadFiles(files,true);
}

function editMovFromPanel(id) {
  editMov(id);
}

function deleteMovFromPanel(id) {
  const m = movements.find(x => x.id === id);
  if (!m) return;
  const player = currentPanelPlayer;
  const backup = JSON.parse(JSON.stringify(m));
  movements = movements.filter(x => x.id !== id);
  recomputePlayerRoster(m.jugador); // deshace el efecto de este movimiento en la plantilla
  updateStats(); renderMov(); renderPlantillas(); saveData();
  if (player) openPlayerEditPanel(player); // refrescar panel
  showToast(`🗑 Movimiento de ${m.jugador} eliminado`, () => {
    movements.unshift(backup);
    recomputePlayerRoster(backup.jugador); // restaura la plantilla al deshacer el borrado
    updateStats(); renderMov(); renderPlantillas(); saveData();
    if (player) openPlayerEditPanel(player);
  });
}

function addMovementForPlayer() {
  if (!currentPanelPlayer) return;
  clearMForm();
  document.getElementById('m-jugador').value = currentPanelPlayer;
  // El origen se preselecciona solo con el equipo actual (ver mApplyAutoOrigin)
  mUpdatePlayerCard();
  openModal('modal-m');
}

function openAddFaModal() {
  document.getElementById('fa-jugador').value = '';
  document.getElementById('fa-is-dt').checked = false;
  document.getElementById('fa-status').value = 'fa';
  document.getElementById('fa-exteam').value = '';
  document.getElementById('fa-duplicate-warning').innerHTML = '';
  openModal('modal-fa');
  setTimeout(() => document.getElementById('fa-jugador').focus(), 50);
}

function checkFaPlayerNameDuplicate() {
  const el = document.getElementById('fa-duplicate-warning');
  if (!el) return;
  const name = document.getElementById('fa-jugador').value.trim();
  if (!name) { el.innerHTML = ''; return; }
  const key = name.toLowerCase();

  const inTeams = Object.keys(ROSTERS).filter(t =>
    (ROSTERS[t] || []).some(p => p.n.toLowerCase() === key)
  );
  const career = getPlayerCareerWithIds(name).slice().sort((a, b) => (a.from || 0) - (b.from || 0));
  const hasInfo = !!PLAYER_INFO[key];

  if (!inTeams.length && !career.length && !hasInfo) { el.innerHTML = ''; return; }

  const info = getPlayerInfo(name);
  const avatarHtml = info.foto
    ? `<img loading="lazy" decoding="async" src="${info.foto}" alt="${name}" style="width:32px;height:32px;border-radius:50%;object-fit:cover;">`
    : `<div style="width:32px;height:32px;border-radius:50%;background:var(--bg-app);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:var(--text-sub);">${name.split(' ').slice(0,2).map(w=>w[0]||'').join('').toUpperCase()}</div>`;
  const quickFacts = [info.posicion, info.nacionalidad, inTeams.length ? `en: ${inTeams.join(', ')}` : null].filter(Boolean).join(' · ');

  el.innerHTML = `
    <details style="margin-top:8px; padding:8px 10px; background:var(--c-amber-bg, #fef3c7); border:1px solid var(--c-amber, #d97706); border-radius:8px; font-size:12px;">
      <summary style="cursor:pointer; font-weight:700; color:var(--c-amber, #92400e); display:flex; align-items:center; gap:8px;">
        ⚠️ Ya existe un jugador llamado "${name}" — pincha para revisar
      </summary>
      <div style="margin-top:8px; display:flex; align-items:center; gap:8px;">
        ${avatarHtml}
        <div>
          <div style="font-weight:600;">${name}</div>
          ${quickFacts ? `<div style="color:var(--text-sub);">${quickFacts}</div>` : ''}
        </div>
      </div>
      ${career.length ? `
        <div style="margin-top:8px;">
          ${career.map(s => `<div>🏀 <strong>${s.team}</strong> <span style="color:var(--text-sub);">(${s.from || '?'}–${s.to || 'actual'})</span></div>`).join('')}
        </div>` : ''}
      <div style="margin-top:8px; color:var(--text-sub);">
        Si es la misma persona, cierra esto y edita su ficha en vez de crear un duplicado. Si es un homónimo distinto, puedes seguir con normalidad.
      </div>
    </details>`;
}

function saveFaPlayer() {
  const name = document.getElementById('fa-jugador').value.trim();
  if (!name) { alert('El nombre del jugador es obligatorio.'); return; }

  const isDt = document.getElementById('fa-is-dt').checked;
  const status = document.getElementById('fa-status').value; // 'fa' | 'ret'
  const exTeam = document.getElementById('fa-exteam').value.trim() || '—';
  const faTeam = status === 'ret' ? 'RETIRADOS' : 'AGENTES LIBRES';

  // Comprobar que no exista ya en alguna plantilla (activa, FA o retirados)
  const allTeamsWithPlayer = Object.keys(ROSTERS).filter(t =>
    (ROSTERS[t] || []).some(p => p.n.toLowerCase() === name.toLowerCase())
  );
  if (allTeamsWithPlayer.length) {
    if (!confirm(`"${name}" ya existe en: ${allTeamsWithPlayer.join(', ')}.\n¿Quieres moverlo/añadirlo también a ${faTeam}?`)) return;
    // Quitarlo de cualquier plantilla activa u otra lista especial antes de reubicarlo
    allTeamsWithPlayer.forEach(t => {
      ROSTERS[t] = ROSTERS[t].filter(p => p.n.toLowerCase() !== name.toLowerCase());
    });
  }

  if (!ROSTERS[faTeam]) ROSTERS[faTeam] = [];
  ROSTERS[faTeam].push({
    n: name,
    c: status === 'ret' ? 'RETIRADO' : 'FA',
    exTeam,
    isDt
  });

  saveData();
  closeModal('modal-fa');
  renderAgentes();
  if (typeof updateTeamLists === 'function') updateTeamLists();
  if (typeof updateStats === 'function') updateStats();
  showToast(`${name} añadido a ${faTeam === 'RETIRADOS' ? 'Retirados' : 'Agentes Libres'}`);
}

function deleteAgentRow(name, status) {
  const faTeam = status === 'ret' ? 'RETIRADOS' : 'AGENTES LIBRES';
  const inMovements = movements.filter(m => m.jugador.toLowerCase() === name.toLowerCase()).length;
  const inRumors = rumors.filter(r => r.jugador.toLowerCase() === name.toLowerCase()).length;

  let msg = `¿Qué quieres hacer con "${name}"?\n\n`;
  msg += `  1. Eliminar solo de ${faTeam} (conserva movimientos y rumores)\n`;
  if (inMovements || inRumors) {
    msg += `  2. Borrado completo (${faTeam}${inMovements ? `, ${inMovements} movimiento(s)` : ''}${inRumors ? `, ${inRumors} rumor(es)` : ''})\n`;
  }
  msg += `  0. Cancelar\n\nEscribe el número:`;

  const resp = prompt(msg);
  if (!resp || resp.trim() === '0' || resp.trim() === '') return;

  if (resp.trim() === '1') {
    // Solo quitar del roster especial
    if (ROSTERS[faTeam]) {
      ROSTERS[faTeam] = ROSTERS[faTeam].filter(p => p.n.toLowerCase() !== name.toLowerCase());
    }
    reconcileMovements();
    saveData();
    renderAgentes();
    return;
  }

  if (resp.trim() === '2' && (inMovements || inRumors)) {
    if (!confirm(`¿Borrado completo de "${name}"? Esta acción no se puede deshacer.`)) return;

    // Quitar de todos los rosters
    Object.keys(ROSTERS).forEach(team => {
      ROSTERS[team] = ROSTERS[team].filter(p => p.n.toLowerCase() !== name.toLowerCase());
    });
    movements.splice(0, movements.length, ...movements.filter(m => m.jugador.toLowerCase() !== name.toLowerCase()));
    rumors.splice(0, rumors.length, ...rumors.filter(r => r.jugador.toLowerCase() !== name.toLowerCase()));

    // Limpiar localStorage
    try {
      const notesRaw = JSON.parse(localStorage.getItem('em_player_notes') || '{}');
      delete notesRaw[name.toLowerCase()];
      localStorage.setItem('em_player_notes', JSON.stringify(notesRaw));
      const careerRaw = getCareerData();
      delete careerRaw[name.toLowerCase()];
      saveCareerData(careerRaw);
    } catch(e) {}

    reconcileMovements();
    saveData();
    updateTeamLists();
    updateStats();
    renderMov();
    renderPlantillas();
    renderAgentes();
  }
}

function playerNameInUse(key, exceptKey) {
  if (!key || key === exceptKey) return false;
  const same = n => (n || '').trim().toLowerCase() === key;
  if (PLAYER_INFO[key]) return true;
  try {
    if (JSON.parse(localStorage.getItem('em_player_notes') || '{}')[key] !== undefined) return true;
    if (getCareerData()[key] !== undefined) return true;
  } catch (e) {}
  if (movements.some(m => same(m.jugador)) || rumors.some(r => same(r.jugador)) || rumorsResolved.some(r => same(r.jugador))) return true;
  return Object.keys(ROSTERS).some(team => ROSTERS[team].some(p => same(p.n)));
}

function renameCurrentPlayer() {
  if (!currentPanelPlayer) return;
  const oldName = currentPanelPlayer;
  const oldKey = oldName.trim().toLowerCase();
  const input = prompt(`Nuevo nombre para "${oldName}":\n\nSolo cambia el nombre. Sus equipos, trayectoria, notas, foto, movimientos y rumores se quedan exactamente igual.`, oldName);
  if (input === null) return;
  const newName = input.replace(/\s+/g, ' ').trim();
  if (!newName) { alert('El nombre no puede estar vacío.'); return; }
  if (newName === oldName) return;
  if (newName.length > 80) { alert('El nombre es demasiado largo (máximo 80 caracteres).'); return; }
  const newKey = newName.toLowerCase();

  if (playerNameInUse(newKey, oldKey)) {
    alert(`Ya existe otro jugador llamado "${newName}" (en plantillas, movimientos, rumores, notas o trayectoria).\n\nNo se ha cambiado nada, para no mezclar ni perder datos de ninguno de los dos.`);
    return;
  }

  const carried = (PLAYER_INFO[oldKey] && PLAYER_INFO[oldKey].prevNames) || [];

  if (newKey === oldKey) {
    // Solo cambian mayúsculas o espacios: la clave es la misma, solo hay que actualizar el texto que se enseña.
    movements.forEach(m => { if (m.jugador && m.jugador.trim().toLowerCase() === oldKey) m.jugador = newName; });
    rumors.forEach(r => { if (r.jugador && r.jugador.trim().toLowerCase() === oldKey) r.jugador = newName; });
    rumorsResolved.forEach(r => { if (r.jugador && r.jugador.trim().toLowerCase() === oldKey) r.jugador = newName; });
    Object.keys(ROSTERS).forEach(team => ROSTERS[team].forEach(p => { if (p.n && p.n.trim().toLowerCase() === oldKey) p.n = newName; }));
    syncPlayerRenameInMatches(oldName, newName);
  } else {
    renamePlayerEverywhere(oldName, newName);
  }

  // Recordar el nombre anterior (y los que ya tuviera) para que sus estadísticas sigan enganchadas
  const prevNames = [...new Set([...carried, oldName])].filter(n => n && n !== newName);
  PLAYER_INFO[newKey] = Object.assign({}, PLAYER_INFO[newKey] || {}, { prevNames });

  currentPanelPlayer = newName;
  saveData();
  updateTeamLists();
  updateStats();
  renderMov();
  renderPlantillas();
  if (typeof renderAgentes === 'function') renderAgentes();
  openPlayerEditPanel(newName);   // refresca el panel con el nombre nuevo
  showToast(`✏️ "${oldName}" ahora se llama "${newName}". Equipos y trayectoria intactos.`, null, 6000);
}

function deleteCurrentPlayer() {
  if (!currentPanelPlayer) return;
  const name = currentPanelPlayer;

  const inRosters = Object.entries(ROSTERS)
    .filter(([, players]) => players.some(p => p.n.toLowerCase() === name.toLowerCase()))
    .map(([team]) => team);
  const inMovements = movements.filter(m => m.jugador.toLowerCase() === name.toLowerCase()).length;
  const inRumors = rumors.filter(r => r.jugador.toLowerCase() === name.toLowerCase()).length;

  // Construir menú de opciones
  let opts = '';
  if (inRosters.length > 1) {
    opts += `\nPlantillas donde aparece:\n` + inRosters.map((t, i) => `  ${i+1}. Solo de "${t}"`).join('\n');
    opts += `\n  ${inRosters.length + 1}. De TODAS las plantillas + movimientos + rumores (borrado completo)`;
    opts += `\n  0. Cancelar`;
    const resp = prompt(`¿Qué quieres eliminar de "${name}"?\n${opts}\n\nEscribe el número:`);
    if (!resp || resp.trim() === '0' || resp.trim() === '') return;
    const n = parseInt(resp.trim());
    if (n >= 1 && n <= inRosters.length) {
      // Borrar solo de esa plantilla
      const team = inRosters[n - 1];
      if (!confirm(`¿Eliminar a "${name}" solo de la plantilla de "${team}"?\n\nSus movimientos y rumores se conservan.`)) return;
      ROSTERS[team] = ROSTERS[team].filter(p => p.n.toLowerCase() !== name.toLowerCase());
      reconcileMovements();
      saveData();
      renderPlantillas();
      openPlayerEditPanel(name); // refrescar panel
      return;
    } else if (n === inRosters.length + 1) {
      if (!confirm(`¿Eliminar a "${name}" de TODA la base de datos?\n\nSe borrará de ${inRosters.length} plantilla(s), ${inMovements} movimiento(s) y ${inRumors} rumor(es).\n\nEsta acción no se puede deshacer.`)) return;
    } else {
      return; // número inválido
    }
  } else if (inRosters.length === 1) {
    // Solo aparece en una plantilla: preguntar si quiere borrar solo de ahí o todo
    const team = inRosters[0];
    const extras = [inMovements ? `${inMovements} movimiento(s)` : '', inRumors ? `${inRumors} rumor(es)` : ''].filter(Boolean);
    const resp = prompt(
      `¿Qué quieres eliminar de "${name}"?\n\n` +
      `  1. Solo de la plantilla de "${team}" (conserva movimientos y rumores)\n` +
      `  2. Borrado completo (plantilla${extras.length ? ', ' + extras.join(', ') : ''})\n` +
      `  0. Cancelar\n\nEscribe el número:`
    );
    if (!resp || resp.trim() === '0' || resp.trim() === '') return;
    if (resp.trim() === '1') {
      if (!confirm(`¿Eliminar a "${name}" solo de la plantilla de "${team}"?`)) return;
      ROSTERS[team] = ROSTERS[team].filter(p => p.n.toLowerCase() !== name.toLowerCase());
      reconcileMovements();
      saveData();
      renderPlantillas();
      openPlayerEditPanel(name);
      return;
    } else if (resp.trim() !== '2') {
      return;
    }
    if (!confirm(`¿Borrado completo de "${name}"? Esta acción no se puede deshacer.`)) return;
  } else {
    // No está en ninguna plantilla: solo movimientos/rumores
    const details = [inMovements ? `${inMovements} movimiento(s)` : '', inRumors ? `${inRumors} rumor(es)` : ''].filter(Boolean);
    if (!confirm(`"${name}" no está en ninguna plantilla.\n\nSe eliminarán: ${details.join(', ') || 'ningún registro'}.\n\n¿Continuar?`)) return;
  }

  // ── Borrado completo ──
  Object.keys(ROSTERS).forEach(team => {
    ROSTERS[team] = ROSTERS[team].filter(p => p.n.toLowerCase() !== name.toLowerCase());
  });
  movements.splice(0, movements.length, ...movements.filter(m => m.jugador.toLowerCase() !== name.toLowerCase()));
  rumors.splice(0, rumors.length, ...rumors.filter(r => r.jugador.toLowerCase() !== name.toLowerCase()));

  // Borrar notas y carrera de localStorage
  try {
    const notesRaw = JSON.parse(localStorage.getItem('em_player_notes') || '{}');
    delete notesRaw[name.toLowerCase()];
    localStorage.setItem('em_player_notes', JSON.stringify(notesRaw));
    const careerRaw = getCareerData();
    delete careerRaw[name.toLowerCase()];
    saveCareerData(careerRaw);
  } catch(e) {}
  delete PLAYER_INFO[name.toLowerCase()];

  reconcileMovements();
  saveData();
  updateTeamLists();
  updateStats();
  renderMov();
  renderPlantillas();
  closePlayerPanel();
  setTimeout(() => alert(`"${name}" eliminado correctamente de toda la base de datos.`), 100);
}

function openAddTeamModal() {
  document.getElementById('neweq-name').value = '';
  document.getElementById('neweq-logo-url').value = '';
  previewTeamLogo('neweq');
  buildCompCheckboxes('neweq-comp-checkboxes', []);
  openModal('modal-neweq');
}

function saveNewTeam() {
  const name = document.getElementById('neweq-name').value.trim();
  if (!name) { alert('El nombre del equipo es obligatorio.'); return; }
  if (isEuroleagueTeam(name) || CUSTOM_TEAMS.includes(name)) {
    alert('Ya existe un equipo con ese nombre.'); return;
  }
  const comps = getCheckedComps('neweq-comp-checkboxes');
  const logo = document.getElementById('neweq-logo-url').value.trim();
  CUSTOM_TEAMS.push(name);
  CUSTOM_TEAMS.sort();
  ROSTERS[name] = [];
  TEAM_COMPETITIONS[name] = comps;
  if (comps.length) TEAM_COMP_HISTORY[name] = ensureCurrentSeasonInCompHistory([], comps);
  if (logo) TEAM_LOGOS[name] = logo;
  closeModal('modal-neweq');
  if (logo) setTimeout(() => mirrorTeamLogos(name), 1500);
  updateTeamLists();
  renderPlantillas();
  saveData();
}

function buildExportData() {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    rumors,
    rumorsResolved,
    movements,
    ROSTERS,
    CUSTOM_TEAMS,
    HIDDEN_DEFAULT_TEAMS,
    TEAM_ALIASES,
    EUROLEAGUE_RENAMES,
    TEAM_COMPETITIONS,
    CUSTOM_COMPETITIONS,
    TEAM_LOGOS,
    COMPETITION_LOGOS,
    COMPETITION_LOGO_HISTORY,
    COMPETITION_LABEL_OVERRIDES,
    COMPETITION_DISSOLUTION,
    PLAYER_INFO,
    TEAM_COMP_HISTORY,
    TEAM_LOGO_HISTORY,
    TEAM_INFO,
    TEAM_ASSOCIATES,
    PLAYER_NOTES: JSON.parse(localStorage.getItem('em_player_notes') || '{}'),
    PLAYER_CAREER: getCareerData(),
    TROPHIES: JSON.parse(localStorage.getItem(TROPHIES_KEY) || '{}')
  };
}

function exportData() {
  const data = buildExportData();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `euroleague-mercado-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if(radar37.known(data)){await radar37.restore(data);return}
      if(!radar37.allowed())throw Error('Sincronización incompleta. Utiliza Recuperar copia en el apartado Admin.');
      if (!data.rumors || !data.movements || !data.ROSTERS) {
        alert('El archivo no tiene el formato correcto.'); return;
      }
      if (!isAdmin() || !db || !isFirebaseInitialized || !allShardsSeen() || startupCareers.size || !['present','empty'].includes(_vaultState) || _pendingSaves) throw Error('Inicia sesión como administrador y espera a que termine la sincronización antes de importar.');
      if (!_careerDb) throw Error('El almacenamiento local no está disponible. Conserva el JSON y revisa los permisos del navegador.');
      const required=['PLAYER_INFO','TEAM_COMPETITIONS','TEAM_INFO','TEAM_LOGOS','TEAM_COMP_HISTORY','PLAYER_CAREER','TEAM_LOGO_HISTORY'];
      if(!Array.isArray(data.movements)||!Array.isArray(data.rumors)||required.some(k=>!data[k]||typeof data[k]!=='object'||Array.isArray(data[k])))
        throw Error('Copia incompleta. No se modificarán los datos.');
      const probe=buildFirestoreShards();
      probe.shard_core.movements=data.movements;probe.shard_rosters.ROSTERS=data.ROSTERS;
      probe.shard_players.PLAYER_INFO=data.PLAYER_INFO;
      for(const k of ['TEAM_INFO','TEAM_COMP_HISTORY','TEAM_LOGO_HISTORY','TEAM_LOGOS'])probe.shard_team_media[k]=data[k];
      splitCareerIntoShards(data.PLAYER_CAREER).forEach((part,i)=>probe['shard_career_'+i].PLAYER_CAREER_PART=part);
      const candidate=structuredClone(probe);salaryVaultExtract(candidate);radar37.protect(candidate);
      if (!confirm('¿Importar estos datos? Se sobreescribirán los datos actuales. Conserva el archivo JSON original.')) return;
      await careerDBWrite('before_import_backup', buildExportData());
      await careerDBWrite('import_backup', data);
      rumors = data.rumors;
      rumorsResolved = data.rumorsResolved || [];
      movements = data.movements;
      ROSTERS = data.ROSTERS;
      reconcileLoanRosters();
      if (data.CUSTOM_TEAMS) { CUSTOM_TEAMS.length = 0; data.CUSTOM_TEAMS.forEach(t => CUSTOM_TEAMS.push(t)); }
      if (data.HIDDEN_DEFAULT_TEAMS) { HIDDEN_DEFAULT_TEAMS.length = 0; data.HIDDEN_DEFAULT_TEAMS.forEach(t => HIDDEN_DEFAULT_TEAMS.push(t)); }
      if (data.TEAM_ALIASES) TEAM_ALIASES = data.TEAM_ALIASES;
      if (data.EUROLEAGUE_RENAMES) EUROLEAGUE_RENAMES = data.EUROLEAGUE_RENAMES;
      if (data.TEAM_COMPETITIONS) TEAM_COMPETITIONS = data.TEAM_COMPETITIONS;
      if (data.CUSTOM_COMPETITIONS) { CUSTOM_COMPETITIONS.length = 0; data.CUSTOM_COMPETITIONS.forEach(c => CUSTOM_COMPETITIONS.push(c)); }
      if (data.TEAM_LOGOS) { TEAM_LOGOS = data.TEAM_LOGOS; }
      if (data.COMPETITION_LOGOS) { COMPETITION_LOGOS = data.COMPETITION_LOGOS; }
      if (data.COMPETITION_LOGO_HISTORY) { COMPETITION_LOGO_HISTORY = data.COMPETITION_LOGO_HISTORY; }
      if (data.COMPETITION_LABEL_OVERRIDES) { COMPETITION_LABEL_OVERRIDES = data.COMPETITION_LABEL_OVERRIDES; }
      if (data.COMPETITION_DISSOLUTION) { COMPETITION_DISSOLUTION = data.COMPETITION_DISSOLUTION; }
      if (data.PLAYER_INFO) { PLAYER_INFO = data.PLAYER_INFO; }
      if (data.TEAM_COMP_HISTORY) { TEAM_COMP_HISTORY = data.TEAM_COMP_HISTORY; }
      if (data.TEAM_LOGO_HISTORY) { TEAM_LOGO_HISTORY = data.TEAM_LOGO_HISTORY; }
      if (data.TEAM_INFO) { TEAM_INFO = data.TEAM_INFO; }
      if (data.TEAM_ASSOCIATES) { TEAM_ASSOCIATES = data.TEAM_ASSOCIATES; }
      if (data.PLAYER_NOTES) localStorage.setItem('em_player_notes', JSON.stringify(data.PLAYER_NOTES));
      if (data.PLAYER_CAREER) { saveCareerData(data.PLAYER_CAREER); await _careerWrite; }
      if (data.TROPHIES) localStorage.setItem(TROPHIES_KEY, JSON.stringify(data.TROPHIES));
      reconcileMovements();
      salaryVaultAttachAll(false);
      const saved = await saveData();
      updateTeamLists();
      updateStats();
      renderRumores();
      renderMov();
      renderPlantillas();
      alert(saved ? 'Datos importados y guardados en el servidor.' : 'La importación se ha preparado, pero no se ha podido confirmar el guardado en el servidor. Conserva el JSON e inténtalo de nuevo.');
    } catch(err) {
      alert('Error al leer el archivo JSON: ' + err.message);
    }
  };
  reader.readAsText(file);
  event.target.value = ''; // reset para poder volver a importar el mismo archivo
}

function detectDuplicatedPlayers() {
  const occurrences = {};

  // 1. Recorrer todos los rosters (incluyendo FA y Retirados)
  Object.entries(ROSTERS).forEach(([team, players]) => {
    players.forEach(p => {
      const key = p.n.toLowerCase();
      if (!occurrences[key]) {
        occurrences[key] = { name: p.n, teams: [] };
      }

      // Evitar contar el mismo equipo 2 veces si el jugador se duplicó dentro de la misma plantilla
      if (!occurrences[key].teams.includes(team)) {
        occurrences[key].teams.push(team);
      } else {
        occurrences[key].teams.push(team + " (Repetido en la misma plantilla)");
      }
    });
  });

  // 2. Determinar qué "duplicados" son en realidad cesiones legítimas
  //    (el jugador está a la vez en su equipo de origen y en el de destino
  //    porque hay una Cesión activa entre esos dos equipos exactos)
  function isLegitimateLoan(playerName, uniqueTeams) {
    if (uniqueTeams.length !== 2) return false;
    const [t1, t2] = uniqueTeams;
    return movements.some(m => {
      if (m.tipo !== 'Cesión') return false;
      if (m.jugador.toLowerCase() !== playerName.toLowerCase()) return false;
      const origens = (m.origen || '').split(',').map(x => x.trim());
      const destinos = (m.destino || '').split(',').map(x => x.trim());
      return (origens.includes(t1) && destinos.includes(t2)) ||
             (origens.includes(t2) && destinos.includes(t1));
    });
  }

  // 3. Filtrar los que aparecen en más de un sitio, excluyendo cesiones legítimas.
  //    Los "repetidos en la misma plantilla" (error real) siempre se mantienen.
  const duplicates = Object.values(occurrences).filter(item => {
    if (item.teams.length <= 1) return false;
    const hasRepeatedInSameTeam = item.teams.some(t => t.includes('(Repetido en la misma plantilla)'));
    if (hasRepeatedInSameTeam) return true;
    const uniqueTeams = [...new Set(item.teams)];
    if (isLegitimateLoan(item.name, uniqueTeams)) return false;
    return true;
  });
  const container = document.getElementById('admin-duplicates-list');

  // 4. Renderizar resultados
  if (duplicates.length === 0) {
    container.innerHTML = `
      <div style="padding: 10px; background: var(--c-green-bg); color: var(--c-green); border-radius: 8px; font-weight: 600; text-align: center;">
        ✅ Todo limpio. No hay jugadores atascados ni duplicados.
      </div>`;
    return;
  }

  let html = `<div style="color: var(--c-red); font-weight: 600; margin-bottom: 10px;">⚠️ Se han encontrado ${duplicates.length} jugador(es) duplicado(s):</div>`;
  html += `<div style="display: flex; flex-direction: column; gap: 8px; max-height: 300px; overflow-y: auto; padding-right: 4px;">`;

  duplicates.forEach(d => {
    const safeName = d.name.replace(/'/g, "\\'");
    html += `
      <div style="background: var(--bg-app); border: 1px solid var(--border); padding: 8px 12px; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
        <strong style="color: var(--text-main); cursor: pointer;" onclick="showPlayerPage('${safeName}')" title="Abrir perfil">
          ${d.name}
        </strong>
        <span style="background: var(--c-amber-bg); color: var(--c-amber); padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 700; text-align: right;">
          ${d.teams.join(' / ')}
        </span>
      </div>
    `;
  });

  html += `</div>`;
  html += `<div style="margin-top: 12px; font-size: 11px;">💡 Usa el botón "Auto-sincronizar plantillas" para limpiarlos todos de golpe basándose en su último movimiento oficial.</div>`;

  container.innerHTML = html;
}

function forceRecomputeAllRosters() {
  if (!confirm("Esto recalculará en qué equipo debe estar cada jugador basándose estrictamente en sus movimientos oficiales.\n\nLimpiará jugadores atascados en Agentes Libres (como Isaac Nogués) y borrará duplicados.\n\n¿Continuar?")) return;

  // 1. Obtener todos los jugadores únicos en la base de movimientos
  const allPlayersInMovs = [...new Set(movements.map(m => m.jugador))];

  // 2. Recalcular la plantilla de cada uno de ellos
  allPlayersInMovs.forEach(jugador => {
    recomputePlayerRoster(jugador); // Tu función mágica hace el trabajo pesado
  });

  // 3. Limpiar también duplicados dentro de la lista de FA que no tengan movimientos
  ['AGENTES LIBRES', 'RETIRADOS'].forEach(faTeam => {
     if (ROSTERS[faTeam]) {
        const unicos = [];
        const nombres = new Set();
        ROSTERS[faTeam].forEach(p => {
           if(!nombres.has(p.n.toLowerCase())) {
              nombres.add(p.n.toLowerCase());
              unicos.push(p);
           }
        });
        ROSTERS[faTeam] = unicos;
     }
  });

  saveData();
  renderPlantillas();
  renderAgentes();

  if (typeof showToast === 'function') {
    showToast("🔄 Plantillas y Agentes Libres auto-sincronizados");
  } else {
    alert("Plantillas y Agentes Libres auto-sincronizados correctamente.");
  }

  // Refrescar la lista de duplicados si estaba abierta
  detectDuplicatedPlayers();
}

async function syncTeamRenameInMatches(oldName, newName) {
  if (!isFirebaseInitialized || !db || !oldName || !newName || oldName === newName) return;
  const changedMonths=new Set();
  try {
    const { collection, getDocs, query, where, or, doc, setDoc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const snap = await radarFirestoreRead(()=>getDocs(query(collection(db, 'partidos_recientes'),or(where('homeTeam','==',oldName),where('awayTeam','==',oldName)))));
    for (const d of snap.docs) {
      const data = d.data();
      if(data.elSource) continue;
      let changed = false;
      if (data.homeTeam === oldName) { data.homeTeam = newName; changed = true; }
      if (data.awayTeam === oldName) { data.awayTeam = newName; changed = true; }
      if (!changed) continue;
      const newId = buildMatchDocId(data.homeTeam, data.awayTeam, data.date, data.season);
      await setDoc(doc(db, 'partidos_recientes', newId), data); changedMonths.add(data.date);
      if (newId !== d.id) await deleteDoc(doc(db, 'partidos_recientes', d.id));
    }
    if(changedMonths.size)await radarRefreshMonths(...changedMonths);
  } catch (e) {
    console.error('No se pudo resincronizar el nombre del equipo en partidos:', e);
  }
}

async function syncPlayerRenameInMatches(oldName, newName) {
  if (!isFirebaseInitialized || !db || !oldName || !newName || oldName === newName) return;
  if(!confirm('El cambio de nombre ya se ha aplicado a la ficha. Para actualizar también las actas manuales antiguas hay que leer todos los partidos. ¿Hacer esa revisión ahora?'))return;
  const changedMonths=new Set();
  try {
    const { collection, getDocs, doc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const snap = await radarFirestoreRead(()=>getDocs(collection(db, 'partidos_recientes')));
    for (const d of snap.docs) {
      const data = d.data();
      if(data.elSource) continue;
      let changed = false;
      ['homePlayers', 'awayPlayers'].forEach(key => {
        (data[key] || []).forEach(p => { if (p.name === oldName) { p.name = newName; changed = true; } });
      });
      if (changed) { await setDoc(doc(db, 'partidos_recientes', d.id), data); changedMonths.add(data.date); }
    }
    if(changedMonths.size)await radarRefreshMonths(...changedMonths);
  } catch (e) {
    console.error('No se pudo resincronizar el nombre del jugador en partidos:', e);
  }
}

async function resyncMatchNamesWithDatabase() {
  if (!isAdmin() || !isFirebaseInitialized || !db) return;
  if (!confirm('Esto revisará todos los partidos guardados y actualizará los nombres de equipos/jugadores que ya no coincidan con tu base de datos actual (por ejemplo, tras un renombrado), sin crear duplicados. ¿Continuar?')) return;

  const btn = document.getElementById('admin-resync-matches-btn');
  const statusEl = document.getElementById('admin-resync-matches-status');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Resincronizando...'; }
  if (statusEl) statusEl.textContent = '';

  let fixedTeams = 0, fixedPlayers = 0, fixedDocs = 0;
  const changedMonths=new Set();
  try {
    const { collection, getDocs, doc, setDoc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

    // 1) Fuente de verdad de las estadísticas por jugador.
    const rhSnap = await radarFirestoreRead(()=>getDocs(collection(db, 'resultados_historicos')));
    for (const d of rhSnap.docs) {
      const data = d.data();
      if(data.elSource) continue;
      if (!Array.isArray(data.rounds)) continue;
      let docChanged = false;
      data.rounds.forEach(r => {
        (r.matches || []).forEach(m => {
          const homeMatch = matchTeamName(m.home);
          const awayMatch = matchTeamName(m.away);
          if (!homeMatch.unmatched && homeMatch.name !== m.home) { m.home = homeMatch.name; docChanged = true; fixedTeams++; }
          if (!awayMatch.unmatched && awayMatch.name !== m.away) { m.away = awayMatch.name; docChanged = true; fixedTeams++; }
          (m.legs || []).forEach(leg => {
            (leg.homePlayers || []).forEach(p => {
              const pm = matchPlayerName(p.name, m.home);
              if (!pm.unmatched && pm.name !== p.name) { p.name = pm.name; docChanged = true; fixedPlayers++; }
            });
            (leg.awayPlayers || []).forEach(p => {
              const pm = matchPlayerName(p.name, m.away);
              if (!pm.unmatched && pm.name !== p.name) { p.name = pm.name; docChanged = true; fixedPlayers++; }
            });
          });
        });
      });
      if (docChanged) {
        await setDoc(doc(db, 'resultados_historicos', d.id), data);
        delete _resultadosHistCache[d.id];
        await extractAndUploadPlayerStats(data); // regenera jugadores_stats con los nombres ya corregidos
        fixedDocs++;
      }
    }

    // 2) Índice rápido de "Últimos partidos" en Inicio.
    const prSnap = await radarFirestoreRead(()=>getDocs(collection(db, 'partidos_recientes')));
    for (const d of prSnap.docs) {
      const data = d.data();
      if(data.elSource) continue;
      let changed = false;
      const homeMatch = matchTeamName(data.homeTeam);
      const awayMatch = matchTeamName(data.awayTeam);
      if (!homeMatch.unmatched && homeMatch.name !== data.homeTeam) { data.homeTeam = homeMatch.name; changed = true; }
      if (!awayMatch.unmatched && awayMatch.name !== data.awayTeam) { data.awayTeam = awayMatch.name; changed = true; }
      ['homePlayers', 'awayPlayers'].forEach((key, idx) => {
        const team = idx === 0 ? data.homeTeam : data.awayTeam;
        (data[key] || []).forEach(p => {
          const pm = matchPlayerName(p.name, team);
          if (!pm.unmatched && pm.name !== p.name) { p.name = pm.name; changed = true; }
        });
      });
      if (changed) {
        const newId = buildMatchDocId(data.homeTeam, data.awayTeam, data.date, data.season);
        await setDoc(doc(db, 'partidos_recientes', newId), data); changedMonths.add(data.date);
        if (newId !== d.id) await deleteDoc(doc(db, 'partidos_recientes', d.id));
      }
    }

    const msg = `Resincronizado: ${fixedDocs} partido(s) con cambios, ${fixedTeams} nombre(s) de equipo y ${fixedPlayers} de jugador actualizados.`;
    if (statusEl) statusEl.textContent = msg;
    showToast('✅ Nombres de partidos resincronizados');
    if(changedMonths.size)await radarRefreshMonths(...changedMonths);
    loadLatestMatches();
  } catch (e) {
    console.error(e);
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--c-red);">Error: ${e.message}</span>`;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🔄 Resincronizar nombres en partidos y stats'; }
  }
}

function recomputePlayerPoints(p) {
  if (!p || p.dnp) return false;
  if (p.t2c == null && p.t3c == null && p.tlc == null) return false; // sin tiros guardados: no tocar
  const newPts = (p.t2c || 0) * 2 + (p.t3c || 0) * 3 + (p.tlc || 0);
  if (p.pts === newPts) return false; // ya estaba bien
  p.pts = newPts;
  return true;
}

async function fixMatchPointsInDatabase() {
  if (!isAdmin() || !isFirebaseInitialized || !db) return;
  if (!confirm('Esto recorrerá TODOS los partidos guardados y recalculará los puntos ("PTS") de cada jugador a partir de sus propios tiros ya registrados en ese partido (2 puntos, 3 puntos y tiros libres), por si alguna acta antigua guardó ahí la valoración/eficiencia por error.\n\nSolo se toca el campo "PTS" de cada partido. NO se modifican nombres de jugadores, ni minutos, rebotes, asistencias, valoración u otros campos, ni la ficha/estadísticas de carrera del jugador.\n\n¿Continuar?')) return;

  const btn = document.getElementById('admin-fix-points-btn');
  const statusEl = document.getElementById('admin-fix-points-status');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Corrigiendo puntos...'; }
  if (statusEl) statusEl.textContent = '';

  let fixedPlayers = 0, fixedDocs = 0;
  const changedMonths=new Set();
  try {
    const { collection, getDocs, doc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

    // 1) Histórico completo de partidos (no se toca jugadores_stats aquí).
    const rhSnap = await radarFirestoreRead(()=>getDocs(collection(db, 'resultados_historicos')));
    for (const d of rhSnap.docs) {
      const data = d.data();
      if(data.elSource) continue;
      if (!Array.isArray(data.rounds)) continue;
      let docChanged = false;
      data.rounds.forEach(r => {
        (r.matches || []).forEach(m => {
          (m.legs || []).forEach(leg => {
            (leg.homePlayers || []).forEach(p => { if (recomputePlayerPoints(p)) { docChanged = true; fixedPlayers++; } });
            (leg.awayPlayers || []).forEach(p => { if (recomputePlayerPoints(p)) { docChanged = true; fixedPlayers++; } });
          });
        });
      });
      if (docChanged) {
        await setDoc(doc(db, 'resultados_historicos', d.id), data);
        delete _resultadosHistCache[d.id];
        fixedDocs++;
      }
    }

    // 2) Índice rápido de "Últimos partidos" en Inicio.
    const prSnap = await radarFirestoreRead(()=>getDocs(collection(db, 'partidos_recientes')));
    for (const d of prSnap.docs) {
      const data = d.data();
      if(data.elSource) continue;
      let changed = false;
      (data.homePlayers || []).forEach(p => { if (recomputePlayerPoints(p)) { changed = true; fixedPlayers++; } });
      (data.awayPlayers || []).forEach(p => { if (recomputePlayerPoints(p)) { changed = true; fixedPlayers++; } });
      if (changed) {
        await setDoc(doc(db, 'partidos_recientes', d.id), { homePlayers: data.homePlayers, awayPlayers: data.awayPlayers }, { merge: true }); changedMonths.add(data.date);
        if (_allPartidosCache) {
          const idx = _allPartidosCache.findIndex(x => x.id === d.id);
          if (idx !== -1) _allPartidosCache[idx] = { ..._allPartidosCache[idx], homePlayers: data.homePlayers, awayPlayers: data.awayPlayers };
        }
        fixedDocs++;
      }
    }

    const msg = `Corregido: ${fixedDocs} partido(s) con cambios, ${fixedPlayers} jugador(es) con los puntos recalculados. (La ficha/estadísticas de carrera del jugador no se han tocado.)`;
    if (statusEl) statusEl.textContent = msg;
    showToast('✅ Puntos de partidos corregidos');
    if(changedMonths.size)await radarRefreshMonths(...changedMonths);
    loadLatestMatches();
  } catch (e) {
    console.error(e);
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--c-red);">Error: ${e.message}</span>`;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🎯 Corregir puntos en todos los partidos'; }
  }
}

function normalizeForMatch(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function nameSimilarity(a, b) {
  a = normalizeForMatch(a); b = normalizeForMatch(b);
  if (a === b) return 1;
  const m = a.length, n = b.length;
  const dp = Array.from({length:m+1},()=>new Array(n+1).fill(0));
  for (let i=0;i<=m;i++) dp[i][0]=i;
  for (let j=0;j<=n;j++) dp[0][j]=j;
  for (let i=1;i<=m;i++) for (let j=1;j<=n;j++)
    dp[i][j] = a[i-1]===b[j-1] ? dp[i-1][j-1] : 1+Math.min(dp[i-1][j],dp[i][j-1],dp[i-1][j-1]);
  return 1 - dp[m][n]/Math.max(m,n);
}

function matchTeamName(rawTeam) {
  const teams = getAllTeams();
  if (teams.includes(rawTeam)) return { name: rawTeam, confidence: 1 };
  // 1) Nombres anteriores registrados (TEAM_ALIASES): cuando un equipo se
  // renombra desde el editor, su nombre viejo se guarda ahí automáticamente
  // (ver saveTeamEdit). Si el scraper trae ese nombre viejo, lo resolvemos
  // al nombre ACTUAL directamente, sin depender de similitud de texto — así
  // un partido reimportado con el nombre antiguo nunca genera una ficha
  // duplicada aunque el nombre haya cambiado por completo.
  const alias = resolveTeamAlias(rawTeam);
  if (alias && teams.includes(alias.canonical)) return { name: alias.canonical, confidence: 1 };
  // 2) Si no hay alias exacto, similitud de texto (para erratas del OCR).
  let best = null, bestScore = 0;
  teams.forEach(t => { const s = nameSimilarity(rawTeam, t); if (s > bestScore) { bestScore = s; best = t; } });
  return bestScore >= 0.82 ? { name: best, confidence: bestScore } : { name: rawTeam, confidence: bestScore, unmatched: true };
}

function matchPlayerName(rawName, resolvedTeam) {
  // ROSTERS debe ser el objeto/array donde guardas la plantilla actual
  const roster = ROSTERS[resolvedTeam] || []; 
  let best = null, bestScore = 0;
  roster.forEach(p => { const s = nameSimilarity(rawName, p.n || p.name); if (s > bestScore) { bestScore = s; best = p.n || p.name; } });
  
  return bestScore >= 0.78
    ? { name: best, confidence: bestScore }
    : { name: rawName, confidence: bestScore, unmatched: true };
}

function getKnownPlayerNames() {
  const nombres = new Set();
  Object.values(ROSTERS || {}).forEach(roster => {
    (roster || []).forEach(p => {
      const n = p && (p.n || p.name);
      if (n) nombres.add(n.trim());
    });
  });
  return Array.from(nombres);
}

async function importBoxscoreFromPhoto(file) {
  const wrap = document.getElementById('boxscore-review');
  if (wrap) { wrap.style.display = ''; wrap.innerHTML = '<p style="font-size:12px; color:var(--text-sub);">🔎 Analizando acta con IA (si el modelo está saturado reintenta solo, puede tardar hasta ~15s)...</p>'; }

  const base64 = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result.split(',')[1]);
    r.onerror = rej; r.readAsDataURL(file);
  });

  // Llamada al backend que acabamos de crear
  const response = await radarFirestoreFetch('/api/extract-boxscore', {
    method: 'POST', 
    headers: await adminAuthHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify({ base64, mediaType: file.type, knownPlayers: getKnownPlayerNames() })
  });
  
  const extracted = await response.json();
  if (extracted.error) {
    if(wrap)wrap.textContent='Error leyendo la imagen: '+extracted.error;
    return;
  }

  const home = matchTeamName(extracted.homeTeam);
  const away = matchTeamName(extracted.awayTeam);

  // Normaliza aquí mismo, nada más recibir el acta: si a Gemini se le olvidó
  // alguna columna para algún jugador, que quede como null desde el
  // principio (no como "undefined"), así todo lo que se construya después
  // a partir de este objeto —revisión en pantalla, guardado en
  // resultados_historicos, índice de Partidos, medias del jugador— parte
  // ya de un dato limpio.
  extracted.homePlayers = (extracted.homePlayers || []).map(sanitizePlayerStatFields);
  extracted.awayPlayers = (extracted.awayPlayers || []).map(sanitizePlayerStatFields);

  const resolvePlayers = (players, team) => players.map(p => ({ ...p, _raw: p.name, ...matchPlayerName(p.name, team.name) }));
  const homePlayers = resolvePlayers(extracted.homePlayers, home);
  const awayPlayers = resolvePlayers(extracted.awayPlayers, away);
  
  const flagged = [...homePlayers, ...awayPlayers].filter(p => p.unmatched);
  
  // Guardamos la imagen (base64 + tipo) dentro del estado de revisión, no
  // solo en esta función: así, si el admin pulsa luego "Regenerar análisis
  // IA", podemos volver a llamar a Gemini con la MISMA foto sin pedirle que
  // la vuelva a subir. Nunca se manda a Firestore (confirmBoxscoreImport y
  // upsertLatestMatchDoc filtran explícitamente los campos que guardan).
  renderBoxscoreReview({ extracted, home, away, homePlayers, awayPlayers, flagged, _base64: base64, _mediaType: file.type });
}

async function handleBoxscoreUpload() {
  const input=document.getElementById('boxscoreInput'),file=input?.files[0];
  if(input)input.value='';
  if(!file||!isAdmin())return;
  const wrap=document.getElementById('boxscore-review');
  try{await loadFeature('alta-acta');await importBoxscoreFromPhoto(file)}
  catch(e){if(wrap){wrap.style.display='';wrap.textContent='No se pudo analizar el archivo: '+e.message}}
}
function captureBxrDraft(){
  const s=_boxscoreReviewState;if(!s)return;
  for(const key of ['date','hora','sede','home-score','away-score']){
    const el=document.getElementById('bxr-'+key);
    if(el)s.extracted[key==='home-score'?'homeScore':key==='away-score'?'awayScore':key]=el.value;
  }
  for(const key of ['season','competition']){const el=document.getElementById('bxr-'+key);if(el)s[key]=el.value}
  const kind=document.getElementById('bxr-match-kind');if(kind)s.matchKind=kind.value;
  document.querySelectorAll('#boxscore-review .acta-player-review').forEach(row=>{
    const p=s[row.dataset.side+'Players']?.[+row.dataset.i];
    if(!p)return;
    const input=row.querySelector('.bxr-name-input');
    p.name=input.value.trim();p._draftName=row.dataset.create||'';p._draftRoster=row.querySelector('.acta-add-roster input')?.checked===true;
  });
}
function _bxrOnTeamChange(side){
  const s=_boxscoreReviewState;if(!s)return;
  captureBxrDraft();
  const sel=document.getElementById('bxr-'+side+'-team');
  s[side]={name:sel.value};
  // Keep the names already reviewed; only invalidate a prepared new roster entry.
  document.querySelectorAll('#boxscore-review .acta-player-review[data-side="'+side+'"]').forEach(row=>{if(row.dataset.create)actaResetDraft(row)});
  captureBxrDraft();updateBxrProgress();
}
function defaultSeasonLabel() {
  const now = new Date();
  const endYear = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
  return seasonEndYearToLabel(endYear);
}

function _bxrOnKindChange() {
  const kindSel = document.getElementById('bxr-match-kind');
  const kind = kindSel ? kindSel.value : 'amistoso';
  const compWrap = document.getElementById('bxr-competition-wrap');
  if (compWrap) compWrap.style.display = kind === 'oficial' ? '' : 'none';
  if (_boxscoreReviewState) _boxscoreReviewState.matchKind = kind;
}

function renderBoxscoreReview(state){
  state.matchKind=state.matchKind||'amistoso';state.season=state.season||defaultSeasonLabel();
  _boxscoreReviewState=state;
  const wrap=document.getElementById('boxscore-review');if(!wrap)return;
  wrap.style.display='';
  const names=actaRefreshCatalog(),teams=getAllTeams();
  const opt=(value,label,selected)=>`<option value="${mEsc(value)}" ${selected?'selected':''}>${mEsc(label)}</option>`;
  const teamSelect=(side,team)=>`<select class="form-input" id="bxr-${side}-team" onchange="_bxrOnTeamChange('${side}')">${teams.includes(team.name)?'':opt(team.name,team.name+' (sin confirmar)',true)}${teams.map(t=>opt(t,t,t===team.name)).join('')}</select>`;
  const playerRow=(p,side,i)=>{
    const prepared=p._draftName&&p.name===p._draftName;
    const known=names.has(p.name),verify=known&&!p.unmatched;
    return `<div class="acta-player-review ${prepared?'draft-new':verify?'':'needs-review'}" data-side="${side}" data-i="${i}" data-create="${mEsc(prepared?p._draftName:'')}">
      <div class="acta-player-source"><strong>${mEsc(p._raw||p.name||'Jugador')}</strong><small class="acta-player-state">${prepared?'Nueva ficha al publicar':verify?'Ficha encontrada':'Revisar coincidencia'}</small></div>
      <div class="acta-player-controls"><input class="form-input bxr-name-input acta-player-input" value="${mEsc(p.name||'')}" data-side="${side}" data-i="${i}" list="bxr-names" aria-label="Ficha de ${mEsc(p._raw||p.name)}">
      <button type="button" class="btn-secondary acta-create-player">${prepared?'✓ Preparada':'+ Crear ficha'}</button></div>
      <label class="acta-add-roster" ${prepared&&parseSeasonEndYear(state.season)===getCurrentSeasonEndYear()?'':'hidden'}><input type="checkbox" ${p._draftRoster?'checked':''}> Añadir también a plantilla actual</label>
      <div class="acta-player-metrics">${p.dnp?'<span>No jugó</span>':[['MIN',p.min],['PTS',p.pts],['REB',p.reb],['AST',p.ast],['VAL',p.val],['PER',p.per],['ROB',p.rob],['TAP',p.tap],['FC',p.pf],['FR',p.fr]].map(([k,v])=>`<span><b>${mEsc(v??'—')}</b> ${k}</span>`).join('')}</div>
    </div>`;
  };
  const block=(side,team,players)=>`<section class="acta-team-review"><div class="acta-team-review-head"><div><small>${side==='home'?'Local':'Visitante'}</small>${teamSelect(side,team)}</div><label>Marcador<input class="form-input acta-score-input" type="number" id="bxr-${side}-score" value="${mEsc(state.extracted[side+'Score']??'')}"></label></div>${players.map((p,i)=>playerRow(p,side,i)).join('')}</section>`;
  wrap.innerHTML=`<fieldset class="acta-review-sheet" id="bxr-sheet">
    <div class="acta-review-title"><div><small>Revisión de PDF o imagen</small><h3>${mEsc(state.home.name)} – ${mEsc(state.away.name)}</h3></div><button type="button" class="btn-secondary" id="bxr-close">Cerrar revisión</button></div>
    <div class="acta-review-fields bxr-fields"><label>Tipo de partido<select class="form-input" id="bxr-match-kind" onchange="_bxrOnKindChange()">
    ${opt('amistoso','Amistoso / Pretemporada',state.matchKind==='amistoso')}${opt('oficial','Competición oficial',state.matchKind==='oficial')}</select></label>
    <label id="bxr-competition-wrap" style="${state.matchKind==='oficial'?'':'display:none'}">Competición<select class="form-input" id="bxr-competition">${getAllCompetitions().map(c=>opt(c.key,c.label,c.key===state.competition)).join('')}</select></label>
    <label>Temporada<input class="form-input" id="bxr-season" value="${mEsc(state.season)}" placeholder="2026-27"></label>
    <label>Fecha<input class="form-input" type="date" id="bxr-date" value="${mEsc(state.extracted.date||'')}"></label>
    <label>Hora<input class="form-input" type="time" id="bxr-hora" value="${mEsc(state.extracted.hora||'')}"></label>
    <label>Pabellón<input class="form-input" id="bxr-sede" value="${mEsc(state.extracted.sede||'')}" placeholder="Opcional"></label></div>
    <datalist id="bxr-names">${[...names].map(n=>opt(n,'',false)).join('')}</datalist>
    <div class="acta-review-toolbar"><button type="button" class="btn-secondary" id="bxr-only-pending">Mostrar solo por revisar</button><button type="button" class="btn-secondary" id="bxr-prepare-all">Preparar fichas de jugadores nuevos</button><button type="button" class="btn-secondary" id="bxr-save-new">Guardar fichas nuevas</button><span class="acta-count-badge" id="bxr-progress"></span></div>
    ${block('home',state.home,state.homePlayers)}${block('away',state.away,state.awayPlayers)}
    <div class="acta-publish-bar"><p id="boxscore-review-status" role="status"></p><button type="button" id="bxr-confirm" class="acta-primary" onclick="confirmBoxscoreImport()">Confirmar e importar</button><button type="button" id="bxr-regenerate-btn" class="btn-secondary" onclick="regenerateBoxscoreAnalysis()">Regenerar análisis IA</button></div>
    </fieldset>`;
  const root=document.getElementById('bxr-sheet');
  const prepare=row=>{const d=describeBxrRow(row);actaDraftRow(row.querySelector('.acta-create-player'),row.querySelector('.acta-player-input'),d.team,d.year,d.comp);updateBxrProgress()};
  root.querySelectorAll('.acta-player-review').forEach(row=>{
    row.querySelector('.acta-create-player').onclick=()=>prepare(row);
    row.querySelector('.acta-player-input').oninput=()=>{actaResetDraft(row);updateBxrProgress()};
  });
  document.getElementById('bxr-only-pending').onclick=e=>{const on=root.classList.toggle('acta-filter-pending');e.target.textContent=on?'Mostrar todos':'Mostrar solo por revisar'};
  document.getElementById('bxr-prepare-all').onclick=()=>{
    const known=new Set([...actaNewNames()].map(actaNameKey));
    const eligible=[...root.querySelectorAll('.acta-player-review')].filter(row=>{const raw=row.querySelector('.acta-player-input').value.trim();return raw&&!row.dataset.create&&!known.has(actaNameKey(raw))});
    if(eligible.length&&confirm('¿Preparar '+eligible.length+' fichas nuevas? Comprueba los nombres antes de guardar.'))eligible.forEach(prepare);
  };
  document.getElementById('bxr-close').onclick=()=>{if(confirm('¿Cerrar la revisión? Las fichas ya guardadas se conservarán.')){wrap.style.display='none';_boxscoreReviewState=null}};
  document.getElementById('bxr-save-new').onclick=async()=>{
    root.disabled=true;const status=document.getElementById('boxscore-review-status');status.textContent='Guardando las fichas nuevas…';
    try{const saved=await saveBxrDrafts();status.textContent=saved.length+' fichas guardadas. Puedes publicar sin recargar.'}catch(e){status.textContent=e.message}finally{root.disabled=false}
  };
  document.getElementById('bxr-season').oninput=()=>{root.querySelectorAll('.draft-new').forEach(actaResetDraft);updateBxrProgress()};
  updateBxrProgress();
}
function describeBxrRow(row){
  const kind=document.getElementById('bxr-match-kind').value;
  return {team:document.getElementById('bxr-'+row.dataset.side+'-team').value,year:parseSeasonEndYear(document.getElementById('bxr-season').value),comp:kind==='oficial'?document.getElementById('bxr-competition').value:'Amistosos'};
}
function updateBxrProgress(){
  const rows=[...document.querySelectorAll('#bxr-sheet .acta-player-review')],el=document.getElementById('bxr-progress');
  if(!el)return;
  const count=rows.filter(r=>r.dataset.create).length;
  el.textContent=rows.filter(r=>r.classList.contains('needs-review')).length+' por revisar · '+count+' nuevas';
  document.getElementById('bxr-save-new').disabled=!count;
}
async function saveBxrDrafts(){
  const root=document.getElementById('bxr-sheet'),entries=actaDraftEntries(root,describeBxrRow);
  if(!entries.length)return [];
  const saved=await saveActaNewPlayers(entries);
  actaDraftSaved(root,saved);document.getElementById('bxr-names').innerHTML=[...actaRefreshCatalog()].map(n=>`<option value="${mEsc(n)}"></option>`).join('');
  captureBxrDraft();updateBxrProgress();return saved;
}

function _bxrMergeStatsKeepingNames(screenPlayers, freshPlayers) {
  const used = new Set();
  let matched = 0;
  screenPlayers.forEach(sp => {
    let bestIdx = -1, bestScore = 0;
    freshPlayers.forEach((fp, idx) => {
      if (used.has(idx)) return;
      const score = nameSimilarity(sp._raw || sp.name, fp.name);
      if (score > bestScore) { bestScore = score; bestIdx = idx; }
    });
    if (bestIdx !== -1 && bestScore >= 0.55) {
      used.add(bestIdx);
      matched++;
      const fp = freshPlayers[bestIdx];
      BXR_STAT_KEYS.forEach(k => { sp[k] = fp[k] !== undefined ? fp[k] : null; });
    }
    // Sin pareja razonable: se deja el jugador tal cual, con sus stats de antes.
  });
  return matched;
}

async function regenerateBoxscoreAnalysis() {
  const s = _boxscoreReviewState;
  if (!s || !s._base64 || !s._mediaType) return;
  captureBxrDraft();

  const btn = document.getElementById('bxr-regenerate-btn');
  const statusEl = document.getElementById('boxscore-review-status');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Regenerando estadísticas...'; }
  if (statusEl) statusEl.textContent = '';

  try {
    const response = await radarFirestoreFetch('/api/extract-boxscore', {
      method: 'POST',
      headers: await adminAuthHeaders({ 'content-type': 'application/json' }),
      body: JSON.stringify({ base64: s._base64, mediaType: s._mediaType, knownPlayers: getKnownPlayerNames() })
    });
    const extracted = await response.json();
    if (extracted.error) {
      if (statusEl) statusEl.innerHTML = `<span style="color:var(--c-red);">Error al regenerar: ${extracted.error}</span>`;
      if (btn) { btn.disabled = false; btn.textContent = '🔄 Regenerar análisis IA (mantiene nombres)'; }
      return;
    }
    extracted.homePlayers = (extracted.homePlayers || []).map(sanitizePlayerStatFields);
    extracted.awayPlayers = (extracted.awayPlayers || []).map(sanitizePlayerStatFields);

    if(_boxscoreReviewState!==s)return;
    captureBxrDraft();
    const homeMatched = _bxrMergeStatsKeepingNames(s.homePlayers, extracted.homePlayers);
    const awayMatched = _bxrMergeStatsKeepingNames(s.awayPlayers, extracted.awayPlayers);

    // El marcador/fecha/hora/sede son datos del PARTIDO (no de un jugador
    // concreto), así que también se refrescan si la nueva pasada trae algo;
    // el admin puede seguir corrigiéndolos a mano después si hace falta.
    if (extracted.homeScore != null) s.extracted.homeScore = extracted.homeScore;
    if (extracted.awayScore != null) s.extracted.awayScore = extracted.awayScore;
    if (extracted.hora) s.extracted.hora = extracted.hora;
    if (extracted.sede) s.extracted.sede = extracted.sede;

    const total = s.homePlayers.length + s.awayPlayers.length;
    renderBoxscoreReview(s); // vuelve a pintar con los datos ya fusionados
    const freshStatusEl = document.getElementById('boxscore-review-status');
    if (freshStatusEl) freshStatusEl.textContent = `✅ Estadísticas regeneradas: ${homeMatched + awayMatched}/${total} jugador(es) actualizados (nombres sin tocar).`;
    showToast('✅ Estadísticas regeneradas');
  } catch (e) {
    console.error(e);
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--c-red);">Error al regenerar: ${e.message}</span>`;
    if (btn) { btn.disabled = false; btn.textContent = '🔄 Regenerar análisis IA (mantiene nombres)'; }
  }
}

async function confirmBoxscoreImport() {
  const s = _boxscoreReviewState;
  if (!s || !isAdmin() || !isFirebaseInitialized || !db) return;

  document.querySelectorAll('.bxr-name-input').forEach(inp => {
    const arr = inp.dataset.side === 'home' ? s.homePlayers : s.awayPlayers;
    arr[parseInt(inp.dataset.i, 10)].name = inp.value.trim();
  });
  const homeName = document.getElementById('bxr-home-team').value;
  const awayName = document.getElementById('bxr-away-team').value;
  const homeScore = parseInt(document.getElementById('bxr-home-score').value, 10);
  const awayScore = parseInt(document.getElementById('bxr-away-score').value, 10);
  const date = document.getElementById('bxr-date').value;
  const hora = (document.getElementById('bxr-hora') || {}).value || '';
  const sede = (document.getElementById('bxr-sede') || {}).value || '';
  const statusEl = document.getElementById('boxscore-review-status');

  const matchKind = (document.getElementById('bxr-match-kind') || {}).value || 'amistoso';
  const compSelect = document.getElementById('bxr-competition');
  const comp = matchKind === 'oficial' ? ((compSelect && compSelect.value) || '') : 'Amistosos';
  if (matchKind === 'oficial' && !comp) { if (statusEl) statusEl.innerHTML = '<span style="color:var(--c-red);">Elige una competición.</span>'; return; }
  const seasonInput = document.getElementById('bxr-season');
  const season = (seasonInput && seasonInput.value.trim()) || defaultSeasonLabel();
  const docId = resultadosDocId(comp, season);
  if (statusEl) statusEl.textContent = 'Subiendo...';

  try {
    const root=document.getElementById('bxr-sheet');
    if(root.disabled)return;
    const teams=new Set(getAllTeams()),known=actaNewNames(),drafts=actaDraftEntries(root,describeBxrRow);
    const allowed=new Set([...known,...drafts.map(e=>e.name)]);
    if(!teams.has(homeName)||!teams.has(awayName)||homeName===awayName)throw Error('Selecciona dos equipos registrados.');
    if(!date||!Number.isInteger(homeScore)||!Number.isInteger(awayScore)||homeScore<0||awayScore<0)throw Error('Revisa la fecha y el marcador.');
    const names=[...s.homePlayers,...s.awayPlayers].map(p=>p.name);
    if(names.some(n=>!allowed.has(n)))throw Error('Asocia las fichas o utiliza Crear ficha para los jugadores nuevos.');
    if(new Set(names.map(actaNameKey)).size!==names.length)throw Error('Hay un jugador repetido en el acta.');
    root.disabled=true;
    const { doc, getDoc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const prior=await getDoc(doc(db,'partidos_recientes',buildMatchDocId(homeName,awayName,date,season)));
    if(prior.data()?.elSource)throw Error('Este partido ya tiene un acta oficial. Corrígela desde Partidos.');
    await saveBxrDrafts();
    const snap = await getDoc(doc(db, "resultados_historicos", docId));
    const existing = snap.exists() ? snap.data() : { season, competition: comp, rounds: [{ round: matchKind === 'oficial' ? 'Jornada' : 'Pretemporada', matches: [] }] };
    if (!Array.isArray(existing.rounds) || !existing.rounds.length) existing.rounds = [{ round: matchKind === 'oficial' ? 'Jornada' : 'Pretemporada', matches: [] }];

    if(existing.rounds.some(r=>(r.matches||[]).some(m=>m.home===homeName&&m.away===awayName&&m.legs?.some(l=>l.date===date&&l.matchId))))throw Error('Ya hay un acta editada para ese partido. Ábrela desde Partidos.');
    const clean = players => players.map(({ name, min, pts, t2c, t2i, t3c, t3i, tlc, tli, rebO, rebD, reb, ast, per, rob, tap, pf, fr, val, dnp }) =>
      sanitizePlayerStatFields({ name, min, pts, t2c, t2i, t3c, t3i, tlc, tli, rebO, rebD, reb, ast, per, rob, tap, pf, fr, val, dnp: !!dnp }));
    const newMatch = {
      home: homeName, away: awayName, matchType: matchKind,
      legs: [{ date, homeScore, awayScore, homePlayers: clean(s.homePlayers), awayPlayers: clean(s.awayPlayers) }]
    };
    // Evita duplicar si se reimporta la misma foto dos veces
    existing.rounds[0].matches = (existing.rounds[0].matches || [])
      .filter(m => !(m.home === newMatch.home && m.away === newMatch.away && m.legs[0] && m.legs[0].date === date))
      .concat(newMatch);

    await setDoc(doc(db, "resultados_historicos", docId), { ...existing, importedAt: new Date().toISOString() });
    await extractAndUploadPlayerStats(existing);
    radarStatCache.clear();
    if(typeof clearClubStatsCache==='function')clearClubStatsCache();
    delete _resultadosHistCache[docId];
    const teamsTouched = applyResultadosDataToTeamCompHistory(existing);
    if (teamsTouched > 0) saveDataDebounced();

    // Índice ligero para "Últimos partidos" en Inicio (id determinista por
    // equipos+fecha+temporada: reimportar el mismo partido actualiza su
    // ficha en vez de duplicarla).
    await upsertLatestMatchDoc({
      homeTeam: homeName, awayTeam: awayName, homeScore, awayScore, date, hora, sede,
      matchType: matchKind, competition: comp, season,
      homePlayers: s.homePlayers, awayPlayers: s.awayPlayers
    });
    await radarRefreshMonths(date);
    loadLatestMatches();
    if (_allPartidosCache) invalidatePartidosFeed(); // refresca el listado completo de Partidos si ya se había abierto

    showToast(matchKind === 'oficial' ? 'Partido oficial importado correctamente' : 'Amistoso importado correctamente');
    document.getElementById('boxscore-review').style.display = 'none';
    _boxscoreReviewState = null;
  } catch (e) {
    console.error(e);
    if(statusEl)statusEl.textContent="Error: "+e.message;
  }finally{const root=document.getElementById('bxr-sheet');if(root)root.disabled=false;}
}

function _slugifyForMatchId(s) {
  return normalizeForMatch(s).replace(/\s+/g, '-') || 'x';
}

function buildMatchDocId(home, away, date, season) {
  return `${_slugifyForMatchId(home)}__${_slugifyForMatchId(away)}__${date || 'sf'}__${_slugifyForMatchId(season)}`;
}

async function upsertLatestMatchDoc({ homeTeam, awayTeam, homeScore, awayScore, date, hora, sede, matchType, competition, season, homePlayers, awayPlayers }) {
  if (!isFirebaseInitialized || !db) return;
  try {
    const { doc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const clean = players => (players || []).map(({ name, min, pts, t2c, t2i, t3c, t3i, tlc, tli, rebO, rebD, reb, ast, per, rob, tap, pf, fr, val, dnp }) =>
      sanitizePlayerStatFields({ name, min, pts, t2c, t2i, t3c, t3i, tlc, tli, rebO, rebD, reb, ast, per, rob, tap, pf, fr, val, dnp: !!dnp }));
    const id = buildMatchDocId(homeTeam, awayTeam, date, season);
    await setDoc(doc(db, 'partidos_recientes', id), {
      homeTeam, awayTeam,
      homeScore: Number.isFinite(homeScore) ? homeScore : null,
      awayScore: Number.isFinite(awayScore) ? awayScore : null,
      date: date || null,
      hora: (hora || '').trim() || null, // hora del partido, "HH:MM" — sirve para ordenar/desempatar partidos del mismo día
      sede: (sede || '').trim() || null, // pabellón, solo si es distinto al del equipo local (sede neutral, Final Four...)
      matchType, competition, season,
      homePlayers: clean(homePlayers), awayPlayers: clean(awayPlayers),
      updatedAt: new Date().toISOString()
    });
  } catch (e) {
    console.error('No se pudo indexar el partido en "Últimos partidos":', e);
  }
}

function editableTeamTable(teamName, players, side) {
  const rows = (players || []).map((p,i) => bxeRowHtml(side, p,i)).join('');
  return `
    <div class="team-header-table">
      ${teamLogoHtml(teamName, 'sm')}
      <h4 style="margin:0; font-size:14px; color:var(--text-main);">${teamName}</h4>
    </div>
    <div class="table-responsive">
      <table class="boxscore-table bxe-table">
        <thead>
          <tr>
            <th class="col-name">Jugador</th>
            <th>DNP</th>
            ${MMS_EDIT_COLS.map(c => `<th>${c.label}</th>`).join('')}
            <th></th>
          </tr>
        </thead>
        <tbody id="bxe-tbody-${side}">${rows}</tbody>
      </table>
    </div>
    <button class="btn-secondary bxe-add-row-btn" style="height:32px; font-size:12px; margin:8px 0 14px;" onclick="addBoxscoreRow('${side}')">+ Añadir jugador</button>`;
}

function bxeRowHtml(side, p, index=-1) {
  p = p || {};
  const safeName = mEsc(p.name);
  return `<tr class="bxe-row" data-side="${side}" data-index="${index}">
    <td class="col-name"><span class="br-who">${brPhoto(p.name)}<input type="text" class="bxe-input bxe-name-input" oninput="this.previousElementSibling.outerHTML=brPhoto(this.value)" value="${safeName}" placeholder="Nombre del jugador"></span></td>
    <td><input type="checkbox" class="bxe-dnp" ${p.dnp ? 'checked' : ''}></td>
    ${MMS_EDIT_COLS.map(c => `<td><input type="${c.key==='min'?'text':'number'}" class="bxe-input" data-key="${c.key}" value="${mEsc(p[c.key] ?? '')}"></td>`).join('')}
    <td><button class="action-btn del bxe-row-del" title="Quitar jugador" onclick="this.closest('tr').remove()">✕</button></td>
  </tr>`;
}

function addBoxscoreRow(side) {
  const tbody = document.getElementById('bxe-tbody-' + side);
  if (!tbody) return;
  tbody.insertAdjacentHTML('beforeend', bxeRowHtml(side, {}));
  const lastInput = tbody.lastElementChild.querySelector('.bxe-name-input');
  if (lastInput) lastInput.focus();
}

function toggleBoxscoreEditMode(forceOn) {
  if (!isAdmin()) return;
  _mmsEditMode = typeof forceOn === 'boolean' ? forceOn : !_mmsEditMode;
  renderMatchStatsBody();
}

// Las actas de imagen/PDF antiguas también tienen una copia en el histórico.
// Se corrige una sola ida/vuelta y se conservan las demás filas de cada jugador.
async function updateManualSheet(fs,id,old,patch){
  if(!isAdmin()||old.elSource)throw Error('Sesión de administrador requerida.');
  const {season,competition,homeTeam,awayTeam}=old;
  const key=season&&competition?resultadosDocId(competition,season):null;
  await fs.runTransaction(db,async tx=>{
    const ref=fs.doc(db,'partidos_recientes',id),snap=await tx.get(ref);
    if(!snap.exists()||snap.data().updatedAt!==old.updatedAt||snap.data().elSource)throw Error('El partido cambió. Vuelve a abrirlo.');
    if(patch.date!==old.date&&season){
      const other=buildMatchDocId(homeTeam,awayTeam,patch.date,season);
      if(other!==id&&(await tx.get(fs.doc(db,'partidos_recientes',other))).exists())throw Error('Ya hay un partido con estos equipos en la fecha elegida.');
    }
    const hist=key&&fs.doc(db,'resultados_historicos',key);
    const data=hist&&(await tx.get(hist)).data();
    const matches=[];
    for(const round of data?.rounds||[])for(const match of round.matches||[]){
      if(match.home!==homeTeam||match.away!==awayTeam)continue;
      for(const leg of match.legs||[]){
        if(leg.date===old.date)matches.push({leg,round});
        else if(leg.date===patch.date)throw Error('Revisa la fecha. Ya hay otra acta en el histórico.');
      }
    }
    if(matches.length>1)throw Error('Hay dos actas con los mismos equipos y fecha. Revisa el histórico.');
    if(matches.length){
      const {leg,round}=matches[0];
      const rows=new Map(),names=new Set();
      for(const side of ['home','away']){
        for(const p of [...(leg[side+'Players']||[]),...(old[side+'Players']||[])])if(p.name)names.add(p.name);
        for(const {name,pts,...p} of patch[side+'Players']){
          names.add(name);
          rows.set(name,{...p,puntos:pts,fecha:patch.date,ronda:patch.round||round.round||'',equipo:side==='home'?homeTeam:awayTeam,rival:side==='home'?awayTeam:homeTeam,matchId:id});
        }
      }
      const paths=[...names].map(n=>fs.doc(db,'jugadores_stats',n.replaceAll('/','_'),'stats_temporadas',season+'_'+slugifyCompForResultados(competition)));
      if(new Set(paths.map(d=>d.path)).size!==paths.length)throw Error('Hay dos fichas con el mismo identificador.');
      const snapshots=await Promise.all(paths.map(r=>tx.get(r)));
      [...names].forEach((name,i)=>{
        const stats=snapshots[i].data();
        const partidos=(stats?.partidos||[]).filter(p=>p.matchId?p.matchId!==id:!(p.fecha===old.date&&((p.equipo===homeTeam&&p.rival===awayTeam)||(p.equipo===awayTeam&&p.rival===homeTeam))));
        if(rows.has(name))partidos.push(rows.get(name));
        partidos.sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha)));
        if(partidos.length)tx.set(paths[i],{...stats,temporada:season,competicion:competition,equipo:partidos[0].equipo||'',partidos});
        else if(stats)tx.delete(paths[i]);
      });
      Object.assign(leg,patch,{matchId:id});
      tx.update(hist,{rounds:data.rounds});
    }
    tx.update(ref,patch);
  });
  if(key)delete _resultadosHistCache[key];
}

async function saveBoxscoreEdit(){
  const id=_mmsCurrentMatchId, old=_partidosCacheById[id], button=document.getElementById('mms-save-edit-btn');
  if(!id||!old||!isAdmin()||!_mmsEditMode||button.disabled)return;
  const input=k=>document.getElementById('br-'+k).value.trim();
  const check=(v,msg)=>{if(!v)throw Error(msg)};
  const seen=new Set(), patch={date:input('date'),hora:input('clock'),round:input('round'),sede:input('arena')||null,updatedAt:new Date().toISOString()};
  try{
    const year=parseSeasonEndYear(old.season);
    check(patch.date&&patch.date<=getTodayYMD()&&(!old.elSource||!year||(patch.date>=(year-1)+'-07-01'&&patch.date<=year+'-06-30')),'Revisa la fecha y la temporada.');
    for(const side of ['home','away']){
      const score=Number(input(side));
      check(input(side)!==''&&Number.isInteger(score)&&score>=0&&score<=999,'Revisa el marcador.');
      const list=[];
      for(const row of document.querySelectorAll('.bxe-row[data-side="'+side+'"]')){
        const name=row.querySelector('.bxe-name-input').value.trim(),dnp=row.querySelector('.bxe-dnp').checked;
        const source=old[side+'Players']?.[+row.dataset.index];
        if(!name&&!source&&![...row.querySelectorAll('[data-key]')].some(i=>i.value))continue;
        check(name&&name.length<=120&&!seen.has(normText(name)),'Nombre vacío o repetido en el acta.');seen.add(normText(name));
        const p={...source,name,dnp};
        for(const field of row.querySelectorAll('[data-key]')){
          const k=field.dataset.key,v=field.value.trim();
          p[k]=dnp||!v?null:k==='min'?v:Number(v);
          if(p[k]!=null)check(k==='min'?/^\d{1,2}:[0-5]\d$/.test(v):Number.isInteger(p[k])&&p[k]<=999&&(k==='val'?p[k]>=-999:p[k]>=0),'Revisa '+k+' de '+name+'.');
        }
        if(dnp)p.reb=null;
        else{
          if(old.elSource)check(p.pts!=null&&p.min!=null,'Faltan puntos o minutos de '+name);
          if(p.rebO!=null&&p.rebD!=null)p.reb=p.rebO+p.rebD;
          for(const k of ['t2','t3','tl'])check(p[k+'i']==null||p[k+'c']==null||p[k+'i']>=p[k+'c'],'Revisa los tiros de '+name);
          if([p.pts,p.t2c,p.t3c,p.tlc].every(Number.isFinite))check(p.pts===2*p.t2c+3*p.t3c+p.tlc,'Los tiros no cuadran con los puntos de '+name);
        }
        list.push(sanitizePlayerStatFields(p));
      }
      const played=list.filter(p=>!p.dnp);
      if(old.elSource)check(played.length>=5,'Faltan jugadores de '+old[side+'Team']);
      const total=played.reduce((s,p)=>s+(p.pts||0),0);
      if(played.length&&played.every(p=>p.pts!=null))check(total===score,'Los jugadores de '+old[side+'Team']+' suman '+total+' puntos. Corrige el marcador o las filas.');
      patch[side+'Score']=score;patch[side+'Players']=list;
    }
    if(old.elSource){
      check(patch.homeScore!==patch.awayScore,'El resultado final no puede ser un empate.');
      const sums=['home','away'].map(k=>patch[k+'Players'].reduce((t,p)=>t+(p.dnp?0:minToDecimal(p.min)),0));
      check(sums.every(n=>n>=199.5&&Math.abs(n-25*Math.round(n/25))<0.5)&&Math.abs(sums[0]-sums[1])<0.6,'Revisa los minutos totales de los equipos.');
    }
    button.disabled=true;
    const fs=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    if(old.elSource){
      await loadFeature('estadisticas');
      await elImport.updateImported(fs,id,old,patch);
    }else{
      await updateManualSheet(fs,id,old,patch);
    }
    const updated={...old,...patch};_partidosCacheById[id]=updated;
    const pos=_allPartidosCache?.findIndex(m=>m.id===id);if(pos>=0)_allPartidosCache[pos]=updated;
    radarStatCache.clear();if(typeof clearClubStatsCache==='function')clearClubStatsCache();
    await radarRefreshMonths(old.date,patch.date);
    if(_mmsCurrentMatchId===id){renderMatchStatsHeader(updated);toggleBoxscoreEditMode(false)}
    if(_allPartidosCache)renderPartidosView();
    loadLatestMatches();showToast('Acta actualizada');
  }catch(e){
    const el=document.getElementById('br-err');if(el)el.textContent=e.message;showToast(e.message||'No se pudo guardar el acta.');
  }finally{button.disabled=false}
}

readyFeatures.add('edicion');

// Biblioteca de retratos: los ficheros llegan a GitHub mediante la API existente
// autenticada con el ID token de Firebase. Nunca se guarda el base64 en Firestore.
let careerPhotoUploadBusy=false;
function careerPhotoStatus(text){
 const el=document.getElementById('career-photo-status');if(el)el.textContent=text;
}
function careerPhotoList(key){
 const list=PLAYER_INFO[key]?.fotosHistoria;
 return Array.isArray(list)?list.filter(p=>p&&typeof p==='object'):[];
}
function careerPhotoCanWrite(){
 if(!isAdmin()||!firebaseAuth?.currentUser){showToast('Necesitas una sesión de administrador');return false;}
 if(!isFirebaseInitialized||!allShardsSeen()){showToast('Espera a que termine la sincronización de datos antes de editar las fotos');return false;}
 return true;
}
function careerPhotoSeason(value){
 const year=statsSeasonEnd(String(value||'').trim());
 return year&&year>=1900&&year<=2100?seasonEndYearToLabel(year):'';
}
async function careerPhotoData(file){
 const mime=String(file.type||'').toLowerCase();
 if(!/^image\/(jpeg|png|webp|avif)$/.test(mime)&&!(mime===''&&/\.(?:jpe?g|png|webp|avif)$/i.test(file.name||'')))throw Error('Formato no admitido (JPG, PNG, WebP o AVIF)');
 if(file.size>20*1024*1024)throw Error('Supera el límite de 20 MB');
 const bmp=await createImageBitmap(file);
 try{
  const c=document.createElement('canvas'),ratio=Math.min(1,1100/Math.max(bmp.width,bmp.height));
  if(!bmp.width||!bmp.height)throw Error('Imagen vacía');
  c.width=Math.max(1,Math.round(bmp.width*ratio));c.height=Math.max(1,Math.round(bmp.height*ratio));
  const ctx=c.getContext('2d');if(!ctx)throw Error('No se pudo preparar la imagen');
  ctx.drawImage(bmp,0,0,c.width,c.height);
  // WebP mantiene la transparencia y evita fotos de varios MB. PNG es un fallback.
  let url=c.toDataURL('image/webp',.86);
  if(url.length>1700000){
   const ratio2=Math.min(1,760/Math.max(bmp.width,bmp.height));
   c.width=Math.max(1,Math.round(bmp.width*ratio2));c.height=Math.max(1,Math.round(bmp.height*ratio2));
   c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);url=c.toDataURL('image/webp',.78);
  }
  if(!/^data:image\/(webp|png|jpeg);base64,/.test(url)||url.length>2200000)throw Error('No se pudo comprimir la imagen');
  return url;
 }finally{bmp.close?.();}
}
async function careerPhotoKey(player,data){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data));
 const hash=[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,28);
 // La huella precede al nombre: el servidor limita el slug a 50 caracteres.
 return 'hist-'+hash+'-'+player.slice(0,68);
}
async function handleCareerPhotoUpload(event){
 const files=[...event.target.files];event.target.value='';
 await careerUploadFiles(files,false);
}
async function careerUploadFiles(files,primary=false){
 const user=firebaseAuth?.currentUser;
 if(!careerPhotoCanWrite()||!user||!currentPanelPlayer)return;
 if(!files.length)return;
 if(radarFsPaused()){careerPhotoStatus(radarFsWaitMessage());showToast(radarFsWaitMessage());return;}
 if(careerPhotoUploadBusy){showToast('Espera a que termine la subida anterior');return;}
 if(files.length>20){showToast('Selecciona como máximo 20 fotos por tanda');return;}
 const player=currentPanelPlayer,key=player.toLowerCase(),uid=user.uid;
 const sameSession=()=>isAdmin()&&isFirebaseInitialized&&allShardsSeen()&&firebaseAuth?.currentUser?.uid===uid;
 const samePlayer=()=>currentPanelPlayer?.toLowerCase()===key;
 const uploadBtn=document.getElementById('career-photo-upload');
 const input=document.getElementById('career-photo-files');
 careerPhotoUploadBusy=true;if(uploadBtn)uploadBtn.disabled=true;if(input)input.disabled=true;
 if(samePlayer())careerPhotoStatus('Preparando '+files.length+' foto(s)…');
 let ok=0,failed=[],items=[],size=0,changed=false,uploaded=[];
 const updateStatus=t=>{if(samePlayer())careerPhotoStatus(t);};
 async function sendBatch(){
  if(!items.length)return;
  if(!sameSession())throw Error('La sesión de administrador ha cambiado');
  const batch=items;items=[];size=0;
  let response,answer;
  try{
   const token=await user.getIdToken();
   response=await radarFirestoreFetch(MIRROR_API,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({items:batch})});
   answer=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(answer.error||'HTTP '+response.status);
  }catch(e){if(radarIsQuotaError(e))throw e;batch.forEach(b=>failed.push(b.key+': '+e.message));return;}
  if(!sameSession())throw Error('La sesión cambió durante la subida; vuelve a entrar como admin para registrar las fotos');
  for(const item of batch){
   const result=(answer.results||[]).find(x=>x.key===item.key);
   const url=result?.ok?radarUrl(result.url):'';
   if(!url){failed.push(result?.error||'GitHub no confirmó la foto');continue;}
   uploaded.push(url);
   changed=true;ok++;
  }
  updateStatus('Guardadas en GitHub: '+ok+' / '+files.length+(failed.length?' · errores: '+failed.length:''));
 }
 try{
  const cfg=await mirrorConfig();
  if(!cfg.configured)throw Error(cfg.serverError || 'GitHub no está configurado en Vercel: '+(cfg.missing||[]).join(', '));
  for(let i=0;i<files.length;i++){
   if(!sameSession())throw Error('La sesión de administrador ha cambiado');
   updateStatus('Preparando '+(i+1)+' de '+files.length+' · '+ok+' guardadas');
   try{
    const url=await careerPhotoData(files[i]);
    const photoKey=await careerPhotoKey(key,url);
    if(items.some(b=>b.key===photoKey))continue; // mismo archivo dos veces en la tanda
    if(items.length>=10||size+url.length>2500000)await sendBatch();
    items.push({key:photoKey,url});size+=url.length;
   }catch(e){if(radarIsQuotaError(e))throw e;failed.push((files[i].name||'Imagen')+': '+e.message);}
  }
  await sendBatch();
 }catch(e){failed.push(e.message);}
 finally{
  if(changed&&sameSession()){
   // Aplicar una sola vez al estado más reciente: una sincronización de
   // Firestore durante la subida no puede borrar las fotos de la tanda.
   const info=PLAYER_INFO[key]||{},list=careerPhotoList(key).slice();
   for(const url of uploaded)if(!list.some(p=>p.url===url))list.push({team:'',season:'',url});
   PLAYER_INFO[key]={...info,fotosHistoria:list,...(primary?{foto:uploaded[uploaded.length-1]}:{})};
   if(primary&&samePlayer()){
     document.getElementById('pp-foto-url').value=PLAYER_INFO[key].foto||'';previewPlayerPhoto();
     const avatar=document.getElementById('pp-avatar');if(avatar){const img=document.createElement('img');img.src=PLAYER_INFO[key].foto;img.alt=player;img.style.cssText='width:100%;height:100%;object-fit:cover;border-radius:inherit';avatar.replaceChildren(img);}
   }
   if(samePlayer())renderCareerPhotoEditor();
   updateStatus('Guardando la biblioteca del jugador…');
   let synced=false;
   try{synced=await saveData();}catch(e){failed.push('Error guardando la ficha: '+e.message);}
   updateStatus(ok+' foto(s) en GitHub · '+(synced?'ficha guardada':'ficha local: reintenta Guardar datos')+(failed.length?' · '+failed.length+' error(es): '+failed.slice(0,2).join(' / '):''));
   showToast(ok+' foto(s) subidas a GitHub para '+player+(synced?'. Ficha guardada.':'. Sincronización pendiente.'));
  }else if(failed.length){updateStatus(failed.slice(0,2).join(' / '));showToast('No se pudo completar la subida: '+failed[0]);}
  careerPhotoUploadBusy=false;if(uploadBtn)uploadBtn.disabled=false;if(input)input.disabled=false;
  if(samePlayer()&&changed)renderCareerPhotoEditor();
 }
}
function renderCareerPhotoEditor(){
 const el=document.getElementById('photo-history-editor');if(!el)return;
 el.replaceChildren();
 if(!isAdmin()||!currentPanelPlayer)return;
 const key=currentPanelPlayer.toLowerCase(),list=careerPhotoList(key);
 const pending=list.filter(p=>!p.team||!p.season).length;
 const summary=document.createElement('p');summary.className='photo-library-count';
 summary.textContent=list.length+' fotos registradas · '+pending+' por asignar';
 el.append(summary);
 for(const [i,p] of list.entries()){
  const url=radarUrl(p.url);
  if(!url)continue;
  const card=document.createElement('div');card.className='photo-library-card';
  const img=document.createElement('img');img.src=url;img.loading='lazy';img.decoding='async';img.alt='Foto '+(i+1);img.onerror=()=>{img.hidden=true;};
  const fields=document.createElement('div');fields.className='photo-library-fields';
  const status=document.createElement('span');status.className='photo-assign-state'+(p.team&&p.season?' assigned':' pending');
  status.textContent=p.team&&p.season?'Asignada':'Por asignar';
  const teamLabel=document.createElement('label');teamLabel.textContent='Equipo';
  const team=document.createElement('input');team.className='form-input';team.setAttribute('list','team-list');team.placeholder='Buscar o escribir equipo';team.value=p.team||'';teamLabel.append(team);
  const yearLabel=document.createElement('label');yearLabel.textContent='Temporada';
  const year=document.createElement('input');year.className='form-input';year.placeholder='2026-27';year.maxLength=20;year.value=p.season||'';yearLabel.append(year);
  const actions=document.createElement('div');actions.className='photo-library-actions';
  const save=document.createElement('button');save.type='button';save.className='btn-secondary';save.textContent='Guardar asignación';
  save.onclick=()=>assignCareerPhoto(key,i,url,team.value,year.value);
  const main=document.createElement('button');main.type='button';main.className='btn-secondary';main.textContent='Usar como principal';
  main.onclick=()=>{if(!careerPhotoCanWrite()||currentPanelPlayer?.toLowerCase()!==key)return;ppSetPhoto(url);showToast('Foto principal actualizada');};
  const remove=document.createElement('button');remove.type='button';remove.className='photo-remove-link';remove.textContent='Quitar';
  remove.onclick=()=>removeCareerPhoto(i);
  actions.append(save,main,remove);fields.append(status,teamLabel,yearLabel,actions);card.append(img,fields);el.append(card);
 }
}
function assignCareerPhoto(key,i,url,team,season){
 if(!careerPhotoCanWrite()||currentPanelPlayer?.toLowerCase()!==key)return;
 team=String(team||'').trim();season=careerPhotoSeason(season);
 if(!team||!season){showToast('Indica un equipo y una temporada válida (2026-27)');return;}
 const info=PLAYER_INFO[key],list=careerPhotoList(key);
 if(!info||radarUrl(list[i]?.url)!==url)return;
 const canonical=resolveTeamAlias(team)?.canonical||getAllTeams().find(t=>normText(t)===normText(team))||team;
 if(list.some((x,n)=>n!==i&&x.url===url&&normText(x.team)===normText(canonical)&&careerPhotoSeason(x.season)===season)){showToast('Esa foto ya está asignada a ese equipo y temporada');return;}
 PLAYER_INFO[key]={...info,fotosHistoria:list.map((p,n)=>n===i?{...p,team:canonical,season}:p)};
 renderCareerPhotoEditor();saveDataDebounced();showToast('Asignación guardada · sincronizando');
}
function addCareerPhoto(){
 if(!careerPhotoCanWrite()||!currentPanelPlayer)return;
 const team=document.getElementById('photo-team').value.trim(),season=careerPhotoSeason(document.getElementById('photo-year').value),url=radarUrl(document.getElementById('photo-url').value.trim());
 if(!team||!season||!url){showToast('Indica equipo, temporada válida y URL HTTPS');return;}
 const key=currentPanelPlayer.toLowerCase(),info=PLAYER_INFO[key]||{},list=careerPhotoList(key);
 if(list.some(x=>x.url===url&&normText(x.team)===normText(team)&&careerPhotoSeason(x.season)===season)){showToast('Esta foto ya está añadida');return;}
 PLAYER_INFO[key]={...info,fotosHistoria:[...list,{team,season,url}]};
 for(const id of ['photo-team','photo-year','photo-url'])document.getElementById(id).value='';
 renderCareerPhotoEditor();saveDataDebounced();
}
function removeCareerPhoto(i){
 if(!careerPhotoCanWrite()||!currentPanelPlayer||!confirm('¿Quitar esta foto de la ficha? El archivo de GitHub no se borrará.'))return;
 const key=currentPanelPlayer.toLowerCase(),info=PLAYER_INFO[key];if(!info||!Array.isArray(info.fotosHistoria))return;
 PLAYER_INFO[key]={...info,fotosHistoria:careerPhotoList(key).filter((_,n)=>n!==i)};renderCareerPhotoEditor();saveDataDebounced();
}
