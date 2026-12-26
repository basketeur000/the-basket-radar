function ensureMapaMap() {
  const isDark = document.body.classList.contains('dark-theme');
  if (mapaLeafletMap) {
    if (mapaTileIsDark !== isDark) applyMapaTileTheme(isDark);
    return;
  }
  mapaLeafletMap = L.map('mapa-map', { worldCopyJump: true, zoomControl: true, attributionControl: true }).setView([48, 12], 4);
  applyMapaTileTheme(isDark);
  mapaMarkerCluster = L.markerClusterGroup({
    // Antes, a partir de zoom 12 se desactivaba el clúster del todo para
    // que cada pabellón se viera suelto. El problema: varios equipos de la
    // MISMA ciudad comparten las mismas coordenadas exactas (cuando no
    // tenemos el pabellón concreto, usamos el centro de la ciudad), así que
    // al acercarte quedaban todos superpuestos exactamente uno encima de
    // otro, sin agrupar ni nada que pinchar — el de arriba tapaba al resto.
    // Ahora, en vez de apagar el clúster entero, reducimos mucho el radio
    // de agrupación al acercarte: con 8px de radio, un pin sigue viéndose
    // suelto salvo que esté literalmente encima de otro, en cuyo caso se
    // agrupan en una burbuja con el número — pínchala y se separan en
    // abanico (spiderfy) para poder ver y elegir cada equipo.
    maxClusterRadius: function (zoom) { return zoom >= 12 ? 8 : 45; },
    spiderfyOnMaxZoom: true,
    zoomToBoundsOnClick: true,
    iconCreateFunction: function (cluster) {
      return L.divIcon({
        html: `<div class="mapa-cluster-icon">${cluster.getChildCount()}</div>`,
        className: '',
        iconSize: [40, 40]
      });
    }
  });
  mapaLeafletMap.addLayer(mapaMarkerCluster);
}

function buildFreeGrayBasemapLayer(isDark) {
  const style = isDark ? 'Dark_Gray' : 'Light_Gray';
  const base = `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${style}_Base/MapServer/tile/{z}/{y}/{x}`;
  const reference = `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${style}_Reference/MapServer/tile/{z}/{y}/{x}`;
  const attribution = '&copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a>, HERE, Garmin, &copy; OpenStreetMap contributors';
  return L.layerGroup([
    L.tileLayer(base, { maxZoom: 16, attribution }),
    L.tileLayer(reference, { maxZoom: 16 })
  ]);
}

function applyMapaTileTheme(isDark) {
  if (mapaTileLayer) mapaLeafletMap.removeLayer(mapaTileLayer);
  mapaTileLayer = buildFreeGrayBasemapLayer(isDark).addTo(mapaLeafletMap);
  mapaTileIsDark = isDark;
}

function queueGeocode(taskFn, onDone) {
  mapaGeocodeQueue.push({ taskFn, onDone });
  processMapaGeocodeQueue();
}

function processMapaGeocodeQueue() {
  if (mapaGeocodeQueueBusy || !mapaGeocodeQueue.length) return;
  mapaGeocodeQueueBusy = true;
  const { taskFn, onDone } = mapaGeocodeQueue.shift();
  Promise.resolve(taskFn()).then(res => {
    onDone(res);
    setTimeout(() => { mapaGeocodeQueueBusy = false; processMapaGeocodeQueue(); }, 1100);
  });
}

async function geocodeQuery(query) {
  if (mapaGeocodeCache[query] !== undefined) return mapaGeocodeCache[query];
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`);
    if (!res.ok) {
      // Respuesta de error del servidor (p. ej. 429 por límite de peticiones,
      // mantenimiento...): NO es un "no encontrado" real, así que no lo
      // cacheamos ni en sesión ni de forma permanente (ver geoFailedAt en
      // renderMapaView) — se reintentará sin penalización la próxima vez.
      return { error: true };
    }
    const json = await res.json();
    const result = (json && json[0]) ? { lat: parseFloat(json[0].lat), lng: parseFloat(json[0].lon) } : null;
    mapaGeocodeCache[query] = result;
    return result;
  } catch (e) {
    // Fallo de red (sin conexión, CORS puntual...): tampoco es un "no
    // encontrado" real.
    return { error: true };
  }
}

async function geocodeTeamLocation(tinfo) {
  if (tinfo.pabellon) {
    const q1 = [tinfo.pabellon, tinfo.ciudad, tinfo.pais].filter(Boolean).join(', ');
    const res1 = await geocodeQuery(q1);
    if (res1 && res1.error) return res1; // fallo transitorio: no seguimos probando, lo reflejamos tal cual
    if (res1) return res1;
  }
  const q2 = [tinfo.ciudad, tinfo.pais].filter(Boolean).join(', ');
  return geocodeQuery(q2);
}

async function testGeocodeEqModal() {
  const ciudad = document.getElementById('eq-ciudad').value.trim();
  const pais = document.getElementById('eq-pais').value.trim();
  const pabellon = document.getElementById('eq-pabellon').value.trim();
  const statusEl = document.getElementById('eq-geocode-status');
  if (!ciudad && !pais && !pabellon) { statusEl.textContent = 'Escribe al menos el pabellón, la ciudad o el país.'; return; }
  statusEl.textContent = 'Buscando…';
  const res = await geocodeTeamLocation({ ciudad, pais, pabellon });
  if (res) {
    document.getElementById('eq-lat').value = res.lat;
    document.getElementById('eq-lng').value = res.lng;
    statusEl.textContent = `✓ Encontrado (${res.lat.toFixed(3)}, ${res.lng.toFixed(3)}). Puedes ajustarlo a mano si no es exacto.`;
  } else {
    statusEl.textContent = '✗ No se ha encontrado esa ubicación. Prueba a escribir las coordenadas a mano.';
  }
}

function addTeamMapMarker(team, lat, lng, tinfo, comps) {
  const escTeam = team.replace(/'/g, "\\'");
  const logo = TEAM_LOGOS[team];
  const iconHtml = logo
    ? `<div class="mapa-team-icon"><img loading="lazy" decoding="async" src="${logo}" alt=""></div>`
    : `<div class="mapa-team-icon mapa-team-icon-fallback">${team.slice(0, 2).toUpperCase()}</div>`;
  const icon = L.divIcon({ html: iconHtml, className: '', iconSize: [34, 34] });
  const marker = L.marker([lat, lng], { icon });
  const lugar = [tinfo.pabellon, [tinfo.ciudad, tinfo.pais].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  const badges = (comps || []).map(c => compBadgeHtml(c)).join(' ');
  marker.bindPopup(`
    <div class="mapa-popup">
      ${logo ? `<img loading="lazy" decoding="async" src="${logo}" class="mapa-popup-logo" alt="">` : ''}
      <div class="mapa-popup-name">${team}</div>
      <div class="mapa-popup-lugar">${lugar || 'Ubicación sin especificar'}</div>
      <div class="mapa-popup-comps">${badges}</div>
      <button class="btn-primary" style="width:100%; margin-top:8px; height:32px; font-size:12px;" onclick="showTeamPage('${escTeam}')">Ver equipo</button>
    </div>
  `);
  mapaMarkerCluster.addLayer(marker);
}

function renderMapaView() {
  if (!window.L?.markerClusterGroup) return radarMap(renderMapaView,'mapa-status');
  if (typeof L === 'undefined') {
    document.getElementById('mapa-status').textContent = 'No se ha podido cargar el mapa (sin conexión a internet).';
    return;
  }
  ensureMapaMap();
  mapaMarkerCluster.clearLayers();
  // Leaflet necesita recalcular su tamaño si el contenedor estaba oculto (display:none) al crearse
  setTimeout(() => mapaLeafletMap.invalidateSize(), 50);

  const compFilter = document.getElementById('fm-comp').value;
  const paisFilter = normText(document.getElementById('fm-pais').value.trim());

  const teams = getAllTeams().filter(team => {
    // Los equipos disueltos nunca aparecen en el Mapa, sea quien sea el usuario.
    if (isTeamDisolved(team)) return false;
    const comps = TEAM_COMPETITIONS[team] || [];
    if (compFilter && !comps.includes(compFilter)) return false;
    if (paisFilter) {
      const tinfo = TEAM_INFO[team.toLowerCase()] || {};
      if (!normText(tinfo.pais || '').includes(paisFilter)) return false;
    }
    return true;
  });

  let located = 0, geocoding = 0, missing = 0;

  teams.forEach(team => {
    const key = team.toLowerCase();
    const tinfo = TEAM_INFO[key] || {};
    const comps = TEAM_COMPETITIONS[team] || [];
    if (tinfo.lat != null && tinfo.lng != null) {
      // Ya teníamos coordenadas guardadas: instantáneo.
      addTeamMapMarker(team, tinfo.lat, tinfo.lng, tinfo, comps);
      located++;
      return;
    }
    // Antes de ir a la red, probamos la caché estática de ciudades: cubre la inmensa
    // mayoría de los equipos de las ligas soportadas y resuelve el marcador al instante.
    // OJO: si el equipo tiene PABELLÓN indicado, nos saltamos esta caché a propósito,
    // porque solo conoce coordenadas de ciudad y colocaría el marcador en el centro de
    // la ciudad ignorando el pabellón. En ese caso vamos directos a geocodeTeamLocation,
    // que sí intenta primero con el nombre del pabellón.
    const cityHit = !tinfo.pabellon ? lookupCityCoords(tinfo) : null;
    if (cityHit) {
      TEAM_INFO[key] = { ...tinfo, lat: cityHit.lat, lng: cityHit.lng };
      addTeamMapMarker(team, cityHit.lat, cityHit.lng, tinfo, comps);
      located++;
      saveDataDebounced();
      return;
    }
    if (tinfo.ciudad || tinfo.pais || tinfo.pabellon) {
      // Si ya intentamos geocodificar este equipo hace poco y falló (dirección
      // no reconocida por Nominatim), no lo reintentamos en cada apertura del
      // mapa — eso es lo que causaba la sensación de "carga uno a uno" eterna
      // para equipos cuya ciudad/pabellón nunca se van a resolver tal cual
      // están escritos. Se reintenta solo pasados 30 días (por si se corrige
      // el dato del equipo, o Nominatim mejora su cobertura).
      const GEO_RETRY_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
      if (tinfo.geoFailedAt && (Date.now() - tinfo.geoFailedAt) < GEO_RETRY_COOLDOWN_MS) {
        missing++;
        return;
      }
      geocoding++;
      queueGeocode(() => geocodeTeamLocation(tinfo), (res) => {
        if (res && res.error) {
          // Fallo transitorio (red, límite de peticiones...): no marcamos
          // geoFailedAt, así que se reintentará normal la próxima vez. No
          // sumamos a "missing" para no generar falsas alarmas por esto.
        } else if (res) {
          const updated = { ...tinfo, lat: res.lat, lng: res.lng };
          delete updated.geoFailedAt; // Firestore no admite "undefined" como valor de campo
          TEAM_INFO[key] = updated;
          addTeamMapMarker(team, res.lat, res.lng, tinfo, comps);
          located++;
        } else {
          TEAM_INFO[key] = { ...tinfo, geoFailedAt: Date.now() };
          missing++;
        }
        saveDataDebounced();
        geocoding--;
        updateMapaStatus(located, geocoding, missing);
      });
    } else {
      missing++;
    }
  });

  updateMapaStatus(located, geocoding, missing);
}

function updateMapaStatus(located, geocoding, missing) {
  const parts = [`📍 ${located} equipo${located === 1 ? '' : 's'} en el mapa`];
  if (geocoding > 0) parts.push(`🔄 localizando ${geocoding}…`);
  const statusEl = document.getElementById('mapa-status');
  statusEl.textContent = parts.join(' · ');
  if (isAdmin() && missing > 0) {
    const btn = document.createElement('button');
    btn.className = 'btn-secondary';
    btn.style.cssText = 'height:26px; font-size:11px; padding:0 10px;';
    btn.textContent = `⚠️ Revisar ${missing} sin ubicar`;
    btn.onclick = openGeoReviewModal;
    statusEl.appendChild(btn);
  }
}

function getGeoReviewTeams() {
  return getAllTeams()
    .filter(team => !isTeamDisolved(team))
    .map(team => ({ team, key: team.toLowerCase(), tinfo: TEAM_INFO[team.toLowerCase()] || {} }))
    .filter(({ tinfo }) => (tinfo.ciudad || tinfo.pais || tinfo.pabellon) && (tinfo.lat == null || tinfo.lng == null))
    .sort((a, b) => a.team.localeCompare(b.team, 'es'));
}

function timeAgoEs(ts) {
  const diffMs = Date.now() - ts;
  const days = Math.floor(diffMs / 86400000);
  if (days <= 0) return 'hoy';
  if (days === 1) return 'hace 1 día';
  return `hace ${days} días`;
}

function openGeoReviewModal() {
  renderGeoReviewList();
  openModal('modal-geo-review');
}

function renderGeoReviewList() {
  const items = getGeoReviewTeams();
  document.getElementById('geo-review-count').textContent =
    `${items.length} equipo${items.length === 1 ? '' : 's'} sin ubicar`;
  const list = document.getElementById('geo-review-list');
  if (!items.length) {
    list.innerHTML = `<div style="text-align:center; color:var(--text-sub); font-size:13px; padding:20px;">🎉 No queda ningún equipo pendiente por ubicar.</div>`;
    return;
  }
  list.innerHTML = items.map(({ team, tinfo }) => {
    const escTeam = team.replace(/'/g, "\\'");
    const lugar = [tinfo.pabellon, [tinfo.ciudad, tinfo.pais].filter(Boolean).join(', ')].filter(Boolean).join(' · ') || '(sin datos de ubicación)';
    const status = tinfo.geoFailedAt
      ? `✗ Falló la búsqueda ${timeAgoEs(tinfo.geoFailedAt)}`
      : '— Todavía no se ha intentado';
    return `
      <div class="geo-review-row" id="${geoRowId(team)}" style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border:1px solid var(--border); border-radius:10px;">
        <div style="min-width:0;">
          <div style="font-weight:600; font-size:13px;">${team}</div>
          <div style="font-size:11px; color:var(--text-sub); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${lugar}</div>
          <div class="geo-row-status" style="font-size:11px; color:var(--text-sub); margin-top:2px;">${status}</div>
        </div>
        <div style="display:flex; gap:6px; flex-shrink:0;">
          <button class="btn-secondary" style="height:28px; font-size:11px; padding:0 10px;" onclick="retryGeoForTeam('${escTeam}')">🔄 Reintentar</button>
          <button class="btn-secondary" style="height:28px; font-size:11px; padding:0 10px;" onclick="closeModal('modal-geo-review'); editTeamFromTeamPage('${escTeam}');">✏️ Editar</button>
        </div>
      </div>`;
  }).join('');
}

function geoRowId(team) {
  return `geo-row-${btoa(unescape(encodeURIComponent(team))).replace(/[^a-zA-Z0-9]/g, '')}`;
}

async function retryGeoForTeam(team) {
  const key = team.toLowerCase();
  const tinfo = TEAM_INFO[key] || {};
  const row = document.getElementById(geoRowId(team));
  const statusEl = row ? row.querySelector('.geo-row-status') : null;
  if (statusEl) statusEl.textContent = '🔄 Buscando…';
  // Bypass explícito del enfriamiento de 30 días: es un reintento manual.
  const res = await new Promise(resolve => queueGeocode(() => geocodeTeamLocation(tinfo), resolve));
  if (res && res.error) {
    if (statusEl) statusEl.textContent = '⚠️ Fallo de red/servidor al buscar — prueba otra vez en un momento.';
    return;
  }
  if (res) {
    const updated = { ...tinfo, lat: res.lat, lng: res.lng };
    delete updated.geoFailedAt; // Firestore no admite "undefined" como valor de campo
    TEAM_INFO[key] = updated;
    saveDataDebounced();
    if (row) row.remove();
    document.getElementById('geo-review-count').textContent =
      `${getGeoReviewTeams().length} equipo${getGeoReviewTeams().length === 1 ? '' : 's'} sin ubicar`;
    if (!getGeoReviewTeams().length) renderGeoReviewList();
    showToast(`✓ ${team} ubicado en el mapa.`);
    // Si el Mapa está abierto, lo refrescamos para que aparezca ya.
    if (document.getElementById('view-mapa').style.display !== 'none') renderMapaView();
  } else {
    TEAM_INFO[key] = { ...tinfo, geoFailedAt: Date.now() };
    saveDataDebounced();
    if (statusEl) statusEl.textContent = '✗ Sigue sin encontrarse — revisa cómo está escrita la ciudad/pabellón.';
  }
}

async function retryAllGeoReview() {
  const items = getGeoReviewTeams();
  if (!items.length) return;
  showToast(`🔄 Reintentando ${items.length} equipos… esto puede tardar un rato (≈1 seg. por equipo).`, null, 4000);
  for (const { team } of items) {
    await retryGeoForTeam(team);
  }
}

function ensureLigaMap() {
  const isDark = document.body.classList.contains('dark-theme');
  if (ligaLeafletMap) {
    if (ligaTileIsDark !== isDark) applyLigaTileTheme(isDark);
    return;
  }
  ligaLeafletMap = L.map('lgp-map', { worldCopyJump: true, zoomControl: true, attributionControl: true }).setView([48, 12], 4);
  applyLigaTileTheme(isDark);
  ligaMarkerCluster = L.markerClusterGroup({
    // Mismo ajuste que en el Mapa general (ver ensureMapaMap): en vez de
    // apagar el clúster del todo a partir de cierto zoom, reducimos el
    // radio de agrupación para que solo se agrupen equipos que comparten
    // coordenadas prácticamente exactas (misma ciudad sin pabellón
    // concreto), evitando que se tapen entre sí sin poder verse.
    maxClusterRadius: function (zoom) { return zoom >= 12 ? 8 : 45; },
    spiderfyOnMaxZoom: true,
    zoomToBoundsOnClick: true,
    iconCreateFunction: function (cluster) {
      return L.divIcon({ html: `<div class="mapa-cluster-icon">${cluster.getChildCount()}</div>`, className: '', iconSize: [40, 40] });
    }
  });
  ligaLeafletMap.addLayer(ligaMarkerCluster);
}

function applyLigaTileTheme(isDark) {
  if (ligaTileLayer) ligaLeafletMap.removeLayer(ligaTileLayer);
  ligaTileLayer = buildFreeGrayBasemapLayer(isDark).addTo(ligaLeafletMap);
  ligaTileIsDark = isDark;
}

function addLigaMapMarker(team, lat, lng, tinfo, comps, seasonYear) {
  const escTeam = team.replace(/'/g, "\\'");
  const logo = seasonYear ? getTeamLogoForYear(team, seasonYear) : getTeamLogo(team);
  const displayName = seasonYear ? getTeamNameForYear(team, seasonYear) : team;
  const iconHtml = logo
    ? `<div class="liga-map-team-icon"><img loading="lazy" decoding="async" src="${logo}" alt=""></div>`
    : `<div class="liga-map-team-icon liga-map-team-icon-fallback">${displayName.slice(0, 2).toUpperCase()}</div>`;
  const icon = L.divIcon({ html: iconHtml, className: '', iconSize: [46, 46] });
  const marker = L.marker([lat, lng], { icon });
  const lugar = [tinfo.pabellon, [tinfo.ciudad, tinfo.pais].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  const badges = (comps || []).map(c => compBadgeHtml(c, seasonYear)).join(' ');
  marker.bindPopup(`
    <div class="mapa-popup">
      ${logo ? `<img loading="lazy" decoding="async" src="${logo}" class="mapa-popup-logo" alt="">` : ''}
      <div class="mapa-popup-name">${displayName}</div>
      <div class="mapa-popup-lugar">${lugar || 'Ubicación sin especificar'}</div>
      <div class="mapa-popup-comps">${badges}</div>
      <button class="btn-primary" style="width:100%; margin-top:8px; height:32px; font-size:12px;" onclick="closeLigaPage(); showTeamPage('${escTeam}', ${seasonYear ? seasonYear : 'null'}, {compKey:'${currentLgpComp}', seasonYear: ${seasonYear ? seasonYear : 'null'}})">Ver equipo</button>
    </div>
  `);
  ligaMarkerCluster.addLayer(marker);
  fitLigaMapToMarkersDebounced();
}

function updateLgpStatus(located, geocoding, total) {
  const el = document.getElementById('lgp-status');
  if (!el) return;
  const parts = [`📍 ${located} de ${total} equipo${total === 1 ? '' : 's'} en el mapa`];
  if (geocoding > 0) parts.push(`🔄 localizando ${geocoding}…`);
  el.textContent = parts.join(' · ');
}

function renderLigaMap(teams, seasonYear) {
  if (!window.L?.markerClusterGroup) return radarMap(()=>renderLigaMap(teams,seasonYear),'lgp-status');
  if (typeof L === 'undefined') {
    const el = document.getElementById('lgp-status');
    if (el) el.textContent = 'No se ha podido cargar el mapa (sin conexión a internet).';
    return;
  }
  ensureLigaMap();
  ligaMarkerCluster.clearLayers();
  setTimeout(() => ligaLeafletMap.invalidateSize(), 50);

  let located = 0, geocoding = 0;
  const total = teams.length;

  teams.forEach(team => {
    const key = team.toLowerCase();
    const tinfo = TEAM_INFO[key] || {};
    const comps = seasonYear ? getTeamCompsForYear(team, seasonYear) : (TEAM_COMPETITIONS[team] || []);
    if (tinfo.lat != null && tinfo.lng != null) {
      addLigaMapMarker(team, tinfo.lat, tinfo.lng, tinfo, comps, seasonYear);
      located++;
      updateLgpStatus(located, geocoding, total);
      return;
    }
    const cityHit = !tinfo.pabellon ? lookupCityCoords(tinfo) : null;
    if (cityHit) {
      TEAM_INFO[key] = { ...tinfo, lat: cityHit.lat, lng: cityHit.lng };
      addLigaMapMarker(team, cityHit.lat, cityHit.lng, tinfo, comps, seasonYear);
      located++;
      saveDataDebounced();
      updateLgpStatus(located, geocoding, total);
      return;
    }
    if (tinfo.ciudad || tinfo.pais || tinfo.pabellon) {
      // Mismo enfriamiento de 30 días que en el Mapa general: si ya falló
      // hace poco, no lo reintentamos en cada apertura (ver renderMapaView).
      const GEO_RETRY_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
      if (tinfo.geoFailedAt && (Date.now() - tinfo.geoFailedAt) < GEO_RETRY_COOLDOWN_MS) {
        return;
      }
      geocoding++;
      updateLgpStatus(located, geocoding, total);
      queueGeocode(() => geocodeTeamLocation(tinfo), (res) => {
        if (res && res.error) {
          // Fallo transitorio: no marcamos geoFailedAt (ver renderMapaView).
        } else if (res) {
          const updated = { ...tinfo, lat: res.lat, lng: res.lng };
          delete updated.geoFailedAt; // Firestore no admite "undefined" como valor de campo
          TEAM_INFO[key] = updated;
          addLigaMapMarker(team, res.lat, res.lng, tinfo, comps, seasonYear);
        } else {
          TEAM_INFO[key] = { ...tinfo, geoFailedAt: Date.now() };
        }
        saveDataDebounced();
        geocoding--;
        located++;
        updateLgpStatus(located, geocoding, total);
      });
    }
  });

  updateLgpStatus(located, geocoding, total);
}

readyFeatures.add('mapas');
