// === MOTOR DE FECHAS ===
// ── RENDIMIENTO: debounce genérico para no repintar listas grandes en
//    cada pulsación de tecla al buscar/filtrar (esto es lo que más
//    notaba el usuario al escribir rápido en los buscadores). ──
function debounce(fn, delay = 180) {
  let t = null;
  return function (...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), delay);
  };
}

// ── RENDIMIENTO: reconstruir un <select>/<datalist> con cientos o miles de
// <option> es caro (el navegador tiene que parsear y crear todos los nodos) y
// se hacía en CADA repintado aunque la lista no hubiera cambiado. Esto solo
// toca el DOM si el HTML nuevo es distinto del que ya estaba puesto.
function setHtmlIfChanged(el, html) {
  if (!el) return false;
  if (el._lastHtml === html) return false;
  el.innerHTML = html;
  el._lastHtml = html;
  return true;
}

// ── BÚSQUEDA SIN TILDES (normaliza acentos para que "monaco" encuentre "Mónaco") ──
function normText(s) {
  return (s === null || s === undefined ? '' : String(s)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// ── ETIQUETA DE TEMPORADA A PARTIR DEL AÑO DE FIN ──
// Construye "2024-25" normalmente, pero cuando el año de fin cierra un
// siglo (ej. 2000, 2100...) usa 4 dígitos ("1999-2000") en vez de 2
// ("1999-00"), que es ambiguo y además rompía el parseo posterior
// (parseSeasonEndYear interpretaba mal ese cambio de siglo).
function seasonEndYearToLabel(endYear) {
  const startYear = endYear - 1;
  const endStr = (endYear % 100 === 0) ? String(endYear) : String(endYear).slice(-2);
  return `${startYear}-${endStr}`;
}

// ── TEMPORADA "ACTUAL" (según la fecha de hoy) ──
// Se calcula sola a partir de la fecha del sistema, para no tener que
// actualizar ningún número a mano cuando cambie de año: la temporada de
// baloncesto se toma como julio-junio, así que en la segunda mitad del año
// (jul-dic) la temporada en curso "termina" el año siguiente.
function getCurrentSeasonEndYear() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  return (m >= 7) ? y + 1 : y;
}
function getCurrentSeasonLabel() {
  return seasonEndYearToLabel(getCurrentSeasonEndYear());
}

function getTodayYMD() {
  return new Date().toISOString().split('T')[0];
}

function formatDisplayDate(d) {
  if (!d) return '—';
  if (d === 'Hoy' || d === 'Reciente') return d;
  // Convierte de YYYY-MM-DD a DD/MM/YYYY
  if (d.includes('-')) {
    const p = d.split('-');
    if(p.length === 3) return `${p[2]}/${p[1]}/${p[0]}`;
  }
  return d;
}

// Los minutos de un jugador se guardan tal cual salen en el acta, en
// sexagesimal "MM:SS" (ver extract-boxscore.js) — así se muestran igual que
// en el papel. Esta función SOLO se usa puntualmente para poder calcular la
// MEDIA de minutos por partido (que si tiene sentido en decimal, tipo "28.4
// min/partido"); acepta también el formato decimal antiguo por si hay
// partidos importados antes de este cambio.
function minToDecimal(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isNaN(v) ? null : v;
  const s = String(v).trim();
  const sex = s.match(/^(\d{1,3}):(\d{2})$/);
  if (sex) return parseInt(sex[1], 10) + parseInt(sex[2], 10) / 60;
  const n = parseFloat(s.replace(',', '.'));
  return isNaN(n) ? null : n;
}

// Campos estadísticos opcionales de un jugador extraído de un acta: si
// Gemini no imprime alguno (p.ej. esa columna no venía en la foto), o se
// deja vacío al revisar el acta, ese campo puede llegar como "undefined" en
// vez de "null". Firestore RECHAZA cualquier campo con valor undefined —
// falla el guardado ENTERO, no solo ese jugador — así que hay que
// normalizarlo a null explícito antes de escribir nada. Esta función lo
// hace de una sola vez para un jugador.
const PLAYER_STAT_FIELD_KEYS = ['min', 'pts', 't2c', 't2i', 't3c', 't3i', 'tlc', 'tli', 'rebO', 'rebD', 'reb', 'ast', 'per', 'rob', 'tap', 'pf', 'fr', 'val'];
function sanitizePlayerStatFields(p) {
  if (!p) return p;
  const out = { ...p };
  PLAYER_STAT_FIELD_KEYS.forEach(k => { if (out[k] === undefined) out[k] = null; });
  return out;
}

function sortDataByDate() {
  // Las fechas 'Hoy' o vacías antiguas se asumen como 1 de Enero de 2024 para no alterar el orden de lo nuevo
  const parseDate = (d) => (!d || d==='Hoy' || d==='Reciente') ? '2024-01-01' : d;
  rumors.sort((a, b) => parseDate(b.fecha).localeCompare(parseDate(a.fecha)));
  movements.sort((a, b) => parseDate(b.fecha).localeCompare(parseDate(a.fecha)));
}
const EUROLEAGUE_TEAMS = [
  "Partizan", "Anadolu Efes","AS Monaco","Crvena Zvezda","Dubai Basketball","EA7 Olimpia Milan",
  "FC Barcelona","FC Bayern Munich","Fenerbahçe","Hapoel Tel Aviv","Baskonia",
  "LDLC ASVEL","Maccabi Tel Aviv","Olympiacos","Panathinaikos","Paris Basketball",
  "Real Madrid","Valencia Basket","Virtus Bologna","Zalgiris Kaunas"
];
let CUSTOM_TEAMS = [];
// EUROLEAGUE_TEAMS es un array hardcodeado (const) que se recrea igual en cada
// carga de página, así que nunca se puede "editar" de forma permanente. Cuando
// un equipo de esa lista se renombra o se borra, en vez de mutar EUROLEAGUE_TEAMS
// (que no sirve de nada, se resetea al recargar) guardamos su nombre aquí para
// que quede oculto para siempre, incluso tras recargar o resincronizar.
let HIDDEN_DEFAULT_TEAMS = [];
// { "EA7 Olimpia Milan": "Olimpia Milano" } — cuando un equipo de
// EUROLEAGUE_TEAMS se renombra, en vez de "ocultar" el nombre viejo y meter
// el nuevo al final de CUSTOM_TEAMS (que era lo que hacía que el equipo se
// "perdiera" al fondo de la lista), guardamos aquí qué nombre nuevo le
// corresponde a esa plaza fija. Así el equipo se sigue mostrando exactamente
// en su misma posición dentro del bloque de los 20 de Euroliga, solo que con
// el nombre actualizado.
let EUROLEAGUE_RENAMES = {};
// Comprueba si "name" es un equipo de Euroliga, tanto si conserva su nombre
// original de EUROLEAGUE_TEAMS como si se ha renombrado (en cuyo caso
// EUROLEAGUE_TEAMS ya no lo reconocería por su nombre nuevo).
function isEuroleagueTeam(name) {
  if (EUROLEAGUE_TEAMS.includes(name)) return true;
  return Object.values(EUROLEAGUE_RENAMES).includes(name);
}
// { "Fenerbahçe": [ {nombre:"Fenerbahçe Beko", logo:"https://..."} , ... ] }
// Nombres que un equipo ha tenido antes del actual, con su escudo de la época
// (opcional). Sirve para que, al añadir una etapa a la carrera de un jugador
// con el nombre antiguo, se redirija automáticamente al equipo actual (para
// estadísticas/filtros) sin perder el nombre/escudo con el que se jugó allí.
let TEAM_ALIASES = {};

const ALL_COMPETITIONS = [
  { key: "EuroLeague", label: "EuroLeague", cls: "euroleague" },
  { key: "EuroCup",    label: "EuroCup",    cls: "eurocup" },
  { key: "BCL",        label: "BCL",        cls: "bcl" },
  { key: "ACB",        label: "ACB",        cls: "acb" },
  { key: "ABA League", label: "ABA League", cls: "aba" },
  { key: "LNB Pro A",  label: "LNB Pro A",  cls: "lnb" },
  { key: "BSL",        label: "BSL",        cls: "domestic" },
  { key: "LBA",        label: "LBA",        cls: "lba" },
  { key: "GBL",        label: "GBL",        cls: "gbl" },
  { key: "BBL",        label: "BBL",        cls: "domestic" },
  { key: "LKL",        label: "LKL",        cls: "lkl" },
  { key: "Winner League", label: "Winner League", cls: "winner" },
  { key: "Primera FEB", label: "Primera FEB", cls: "feb" },
  { key: "FIBA Europe Cup", label: "FIBA Europe Cup", cls: "fibaeuropecup" },
  { key: "Serie A2", label: "Serie A2", cls: "domestic" },
  { key: "LNB Pro B", label: "LNB Pro B", cls: "domestic" },
  { key: "ProA", label: "ProA", cls: "domestic" },
  { key: "NKL", label: "NKL", cls: "domestic" },
  { key: "A2 Grecia", label: "A2 Grecia", cls: "domestic" },
  { key: "TBL", label: "TBL", cls: "domestic" },
  { key: "Liga Leumit", label: "Liga Leumit", cls: "domestic" },
  { key: "ABA League 2", label: "ABA League 2", cls: "domestic" },
];

let editingTeamName = null; // nombre original del equipo que se está editando
let CUSTOM_COMPETITIONS = []; // competiciones añadidas por el usuario: [{key,label}]
let TEAM_LOGOS = {}; // { "Real Madrid": "https://..." }
let COMPETITION_LOGOS = {}; // { "EuroLeague": "https://..." } - logo ACTUAL de cada competición
// Nombre a mostrar de cada competición, editado desde el admin: { "ACB": "Liga Endesa" }.
// La "key" interna (usada en TEAM_COMPETITIONS, filtros, partidos, etc.) nunca
// cambia al renombrar; solo cambia el texto que se enseña en toda la web.
let COMPETITION_LABEL_OVERRIDES = {};
// Año (o temporada) en que una competición desapareció, si ya no existe: { "Saporta Cup": "2001" }.
// Si tiene valor, la liga se muestra al final del apartado "Ligas", en su
// propio bloque de "ligas desaparecidas".
let COMPETITION_DISSOLUTION = {};
function isCompetitionDissolved(key) {
  return !!(COMPETITION_DISSOLUTION[key] && String(COMPETITION_DISSOLUTION[key]).trim());
}

function getAllCompetitions() {
  return [...ALL_COMPETITIONS, ...CUSTOM_COMPETITIONS].map(c => {
    const override = COMPETITION_LABEL_OVERRIDES[c.key];
    return override ? { ...c, label: override } : c;
  });
}

// Mapeo de competiciones para los filtros
// Puedes editar o añadir más a mano aquí según lo necesites.
let TEAM_COMPETITIONS = {
  "Partizan": ["EuroLeague", "ABA League"],
  "Anadolu Efes": ["EuroLeague", "BSL"],
  "AS Monaco": ["EuroLeague", "LNB Pro A"],
  "Crvena Zvezda": ["EuroLeague", "ABA League"],
  "Dubai Basketball": ["EuroLeague","ABA League"],
  "EA7 Olimpia Milan": ["EuroLeague", "LBA"],
  "FC Barcelona": ["EuroLeague", "ACB"],
  "FC Bayern Munich": ["EuroLeague", "BBL"],
  "Fenerbahçe": ["EuroLeague", "BSL"],
  "Hapoel Tel Aviv": ["EuroLeague", "Winner League"],
  "Baskonia": ["EuroLeague", "ACB"],
  "LDLC ASVEL": ["EuroLeague", "LNB Pro A"],
  "Maccabi Tel Aviv": ["EuroLeague", "Winner League"],
  "Olympiacos": ["EuroLeague", "GBL"],
  "Panathinaikos": ["EuroLeague", "GBL"],
  "Paris Basketball": ["EuroLeague", "LNB Pro A"],
  "Real Madrid": ["EuroLeague", "ACB"],
  "Valencia Basket": ["EuroLeague", "ACB"],
  "Virtus Bologna": ["EuroLeague", "LBA"],
  "Zalgiris Kaunas": ["EuroLeague", "LKL"]
};

// "Agentes Libres" y "Retirados" NO son equipos: son una situación del jugador.
// Internamente siguen guardándose como dos listas dentro de ROSTERS (de ahí
// sale la pestaña Agentes), pero no deben aparecer nunca como club en listados,
// desplegables, buscadores, mapa ni estadísticas por equipo.
const NON_TEAM_ROSTERS = ['AGENTES LIBRES', 'RETIRADOS'];
function isNonTeam(name) {
  const n = String(name == null ? '' : name).trim().toLowerCase();
  return NON_TEAM_ROSTERS.some(t => t.toLowerCase() === n) ||
    ['agente libre', 'agentes libres', 'libre', 'retirado'].includes(n);
}
function teamNameDisplay(name) {
  const n = String(name == null ? '' : name).trim().toLowerCase();
  if (n === 'agentes libres' || n === 'agente libre' || n === 'libre') return 'Agente libre';
  if (n === 'retirados' || n === 'retirado') return 'Retirado';
  return name;
}
function getAllTeams() {
  const set = new Set();
  EUROLEAGUE_TEAMS.forEach(t => {
    // Si este equipo se renombró, mostramos el nombre nuevo pero SIN mover su
    // posición: sigue contando como uno de los 20 equipos fijos de Euroliga.
    const renamed = EUROLEAGUE_RENAMES[t];
    if (renamed) { set.add(renamed); return; }
    if (!HIDDEN_DEFAULT_TEAMS.includes(t)) set.add(t);
  });
  CUSTOM_TEAMS.forEach(t => set.add(t));
  // Red de seguridad: si un equipo tiene plantilla o competiciones asignadas
  // (es decir, datos reales) pero por lo que sea no está en las listas de
  // arriba —por ejemplo, tras un renombrado antiguo mal sincronizado—, se
  // sigue mostrando igualmente. Así un equipo con datos nunca "desaparece".
  Object.keys(ROSTERS).forEach(t => set.add(t));
  Object.keys(TEAM_COMPETITIONS).forEach(t => set.add(t));
  return Array.from(set).filter(t => !isNonTeam(t));
}

// ── EQUIPOS ASOCIADOS (filiales / cantera) ──────────────────────────────
// Devuelve los equipos asociados (filiales, equipo B, categorías de
// formación...) de "team", si "team" actúa como equipo padre.
function getAssociatedTeams(team) {
  return TEAM_ASSOCIATES[team] || [];
}

// Devuelve el nombre del equipo "padre" de "team", si "team" es un asociado
// de alguno. Si "team" no es filial de nadie, devuelve null.
function getParentTeam(team) {
  return Object.keys(TEAM_ASSOCIATES).find(parent => (TEAM_ASSOCIATES[parent] || []).includes(team)) || null;
}

// true si "a" y "b" están relacionados directamente como padre-filial (en
// cualquiera de los dos sentidos).
function areAssociatedTeams(a, b) {
  if (!a || !b || a === b) return false;
  if ((TEAM_ASSOCIATES[a] || []).includes(b)) return true;
  if ((TEAM_ASSOCIATES[b] || []).includes(a)) return true;
  return false;
}

// Para un equipo dado, devuelve la lista de equipos con los que puede
// compartir "doble ficha" de jugador: su equipo padre (si "team" es un
// filial) y sus propios equipos asociados (si "team" es el padre). Se usa
// para rellenar el desplegable de "doble ficha" al añadir/editar un jugador.
function getRelatedTeamsForDualRoster(team) {
  const set = new Set();
  const parent = getParentTeam(team);
  if (parent) set.add(parent);
  getAssociatedTeams(team).forEach(t => set.add(t));
  return Array.from(set);
}

// Si "name" coincide con un nombre antiguo registrado para algún equipo,
// devuelve { canonical } (el nombre actual del equipo). Si no hay
// coincidencia, devuelve null. El escudo de esa época (si lo hay) se
// resuelve aparte, por año, con findTeamLogoHistoryEntry/getTeamLogoForYear
// — el histórico de nombres y el de escudos son independientes.
function resolveTeamAlias(name) {
  if (!name) return null;
  const norm = name.trim().toLowerCase();
  for (const [canonical, aliases] of Object.entries(TEAM_ALIASES)) {
    if (!aliases) continue;
    const hit = aliases.find(a => (a.nombre || '').trim().toLowerCase() === norm);
    if (hit) return { canonical };
  }
  return null;
}

// Igual que resolveTeamAlias, pero pensada para normalizar el VALOR de un
// campo de texto libre (origen/destino de movimientos y rumores, equipo de
// una etapa...) antes de guardarlo. Admite varios equipos separados por
// comas (doble ficha, etc.) y sustituye cada nombre antiguo reconocido por
// el nombre actual del equipo, para que el movimiento/etapa quede
// relacionado con el equipo real en vez de crear uno nuevo. Si se resuelve
// algún alias y showFeedback es true, avisa con un toast.
function normalizeTeamFieldValue(value, showFeedback = true) {
  if (!value || value === '—') return value;
  const parts = value.split(',').map(t => t.trim()).filter(Boolean);
  const resolved = parts.map(p => {
    const hit = resolveTeamAlias(p);
    if (hit && hit.canonical !== p) {
      if (showFeedback) showToast(`ℹ️ "${p}" se ha asignado a ${hit.canonical}`);
      return hit.canonical;
    }
    return p;
  });
  return resolved.join(', ');
}

// ¿Coincide "team" con el texto de búsqueda "q" (ya pasado por normText,
// sin tildes y en minúsculas)? Comprueba tanto el nombre ACTUAL del equipo
// como todos sus nombres anteriores registrados en TEAM_ALIASES, para que
// buscar por un nombre antiguo (p.ej. "Baskonia" o "TAU Cerámica") también
// encuentre el equipo aunque hoy se llame de otra forma.
function teamMatchesSearchQuery(team, q) {
  if (!q) return true;
  if (normText(team).includes(q)) return true;
  return (TEAM_ALIASES[team] || []).some(a => normText(a.nombre || '').includes(q));
}

// Orden estándar de posiciones para mostrar las plantillas: de bases a
// pívots. Los jugadores sin posición asignada van al final, justo antes
// que el entrenador (que siempre se muestra separado, el último de todos).
const POSITION_ORDER = ['Base', 'Escolta', 'Alero', 'Ala-Pívot', 'Pívot'];
function sortPlayersByPosition(players) {
  return [...players].sort((a, b) => {
    const posA = (getPlayerInfo(a.n) || {}).posicion || '';
    const posB = (getPlayerInfo(b.n) || {}).posicion || '';
    let iA = POSITION_ORDER.indexOf(posA); if (iA === -1) iA = POSITION_ORDER.length;
    let iB = POSITION_ORDER.indexOf(posB); if (iB === -1) iB = POSITION_ORDER.length;
    return iA - iB;
  });
}
// Igual que sortPlayersByPosition, pero para listas de plantilla que
// todavía incluyen al entrenador mezclado: lo manda siempre al final.
function sortRosterList(list) {
  const isCoachEntry = p => (p.c && p.c.startsWith('DT')) || p.isCoach;
  const coaches = list.filter(isCoachEntry);
  const rest = sortPlayersByPosition(list.filter(p => !isCoachEntry(p)));
  return [...rest, ...coaches];
}

const ROSTERS_INITIAL = {
  "Partizan":[
    {n:"Carlik Jones",c:"2028"},{n:"Mitar Bosnjakovic",c:"—"},{n:"Dylan Osetkowski",c:"2026"},{n:"Uros Mijailovic",c:"—"},
    {n:"Aleksa Radanov",c:"2026"},{n:"Shake Milton",c:"2027"},{n:"Nick Calathes",c:"2026"},{n:"Mario Nakic",c:"—"},
    {n:"Aleksej Pokusevski",c:"2027"},{n:"Issac Bonga",c:"2027"},{n:"Duane Washington",c:"2026+1"},{n:"Miikka Muurinen",c:"2028"},
    {n:"Vanja Marinkovic",c:"2026"},{n:"Sterling Brown",c:"2027"},{n:"Arijan Lakic",c:"2027"}
  ],
  "Anadolu Efes":[
    {n:"Shane Larkin",c:"2028"},{n:"Isaiah Cordinier",c:"2027"},{n:"Rodrigue Beaubois",c:"2026"},{n:"Rolands Smits",c:"2026+1"},
    {n:"Georgios Papagiannis",c:"2027+1"},{n:"Brice Dessert",c:"2029"},{n:"Jordan Loyd",c:"2026"},{n:"Nick Weiler-Babb",c:"2028"},
    {n:"PJ Dozier",c:"2027"},{n:"Cole Swider",c:"2026"},{n:"Vicent Poirier",c:"2027"},{n:"Saben Lee",c:"2026"},
    {n:"Sehmus Hazer",c:"2026+1"},{n:"Ercan Osmani",c:"2027"},{n:"Erkan Yilmaz",c:"2027"},{n:"Kai Jones",c:"2026"},
    {n:"Pablo Laso",c:"DT 2027"}
  ],
  "AS Monaco":[
    {n:"Nemanja Nedovic",c:"2026"},{n:"Matthew Strazel",c:"2027"},{n:"Alpha Diallo",c:"2028"},{n:"Daniel Theis",c:"2026"},
    {n:"Mike James",c:"2026"},{n:"Terry Tarpey",c:"2026"},{n:"Jaron Blossomgame",c:"2026"},{n:"Nikola Mirotic",c:"2027"},
    {n:"Elie Okobo",c:"2026"},{n:"David Michineau",c:"2026"},{n:"Juhann Begarin",c:"2027"},{n:"Kevarrius Hayes",c:"2027"},
    {n:"Manuchar Markoishvili",c:"—"}
  ],
  "Crvena Zvezda":[
    {n:"Codi Miller-McIntyre",c:"2026"},{n:"Jared Butler",c:"2027"},{n:"Nikola Kalinic",c:"2027"},{n:"Semi Ojeleye",c:"2027"},
    {n:"Ebuka Izundu",c:"2028"},{n:"Andrej Kostic",c:"2028"},{n:"Stefan Miljenovic",c:"—"},{n:"Tyson Carter",c:"2027"},
    {n:"Ognjen Dobric",c:"2027"},{n:"Chima Moneke",c:"2027"},{n:"Donatas Motiejunas",c:"2026"},{n:"Isaiah Canaan",c:"2026"},
    {n:"Dejan Davidovac",c:"2026"},{n:"Jordan Nwora",c:"2026+1"},{n:"Jasiel Rivero",c:"—"},{n:"Joel Bolomboy",c:"2026"},
    {n:"Sasa Obradovic",c:"DT 2026"}
  ],
  "Dubai Basketball":[
    {n:"Nate Mason",c:"2026"},{n:"Kosta Kondic",c:"2028"},{n:"Nemanja Dangubic",c:"2027"},{n:"Davis Bertans",c:"2027"},
    {n:"Filip Petrusev",c:"2028"},{n:"Mam Jaiteh",c:"2028"},{n:"Aleksa Avramovic",c:"2028"},{n:"Dzanan Musa",c:"2028"},
    {n:"Dwayne Bacon",c:"2026+1"},{n:"Justin Anderson",c:"2026"},{n:"Kenan Kamenjas",c:"2027"},{n:"Klemen Prepelic",c:"2027"},
    {n:"McKinley Wright IV",c:"2027"},{n:"Awudu Abass",c:"—"},{n:"Mfiondu Kabengele",c:"2027"},{n:"Bruno Caboclo",c:"2026"}
  ],
  "EA7 Olimpia Milan":[
    {n:"Niccolo Mannion",c:"2026+1"},{n:"Stefano Tonut",c:"2026"},{n:"Marko Guduric",c:"2027+1"},{n:"Shavon Shields",c:"2026"},
    {n:"Ousmane Diop",c:"2026"},{n:"Lorenzo Brown",c:"2026+1"},{n:"Leandro Bolmaro",c:"2028"},{n:"Zach Leday",c:"2026"},
    {n:"Nathan Sestina",c:"2026"},{n:"Josh Nebo",c:"2026+1"},{n:"Quinn Ellis",c:"—"},{n:"Armoni Brooks",c:"2026"},
    {n:"Giampaolo Ricci",c:"2027"},{n:"Devin Booker",c:"2026+1"},{n:"Bryant Dunston",c:"2026"},{n:"Giuseppe Poeta",c:"DT 2028"}
  ],
  "FC Barcelona":[
    {n:"Kevin Punter",c:"2028"},{n:"Tomas Satoransky",c:"2026"},{n:"Myles Cale",c:"2026"},{n:"Joel Parra",c:"2028"},
    {n:"Youssoupha Fall",c:"2026"},{n:"Juani Marcos",c:"2027"},{n:"Juan Nuñez",c:"2027"},{n:"Miles Norris",c:"2026"},
    {n:"Jan Vesely",c:"2026"},{n:"Tornike Shengelia",c:"2028"},{n:"Dario Brizuela",c:"2028"},{n:"Nicolas Laprovittola",c:"2026"},
    {n:"Will Clyburn",c:"2026+1"},{n:"Willy Hernangómez",c:"2026"},{n:"Xavi Pascual",c:"DT 2028"}
  ],
  "FC Bayern Munich":[
    {n:"Neno Dimitrijevic",c:"2026"},{n:"Andreas Obst",c:"2029"},{n:"Oscar Da Silva",c:"2027"},{n:"Isaias Mike",c:"2027"},
    {n:"Elias Harris",c:"2026"},{n:"Rokas Jokubaitis",c:"2028"},{n:"Xavier Rathan-Mayes",c:"2026"},{n:"Stefan Jovic",c:"2026"},
    {n:"Niels Giffey",c:"2027"},{n:"Johannes Voigtmann",c:"2027"},{n:"Wenyen Gabriel",c:"2027"},{n:"Justinian Jessup",c:"2028"},
    {n:"Kamar Baldwin",c:"2027+1"},{n:"Vladimir Lucic",c:"2027"},{n:"Leon Kratzer",c:"2026"},{n:"David McCormack",c:"2026"},
    {n:"Svetislav Pesic",c:"DT —"}
  ],
  "Fenerbahçe":[
    {n:"Wade Baldwin IV",c:"2026+1"},{n:"Brandon Boston Jr.",c:"2026"},{n:"Arturs Zagars",c:"2026"},{n:"Tarik Biberovic",c:"2028"},
    {n:"Jilson Bango",c:"2026+1"},{n:"Armando Bacot Jr.",c:"2026"},{n:"Talen Horton-Tucker",c:"—"},{n:"Nando de Colo",c:"2026"},
    {n:"Metecan Birsen",c:"2026"},{n:"Onuralp Bitim",c:"2027+1"},{n:"Khem Birch",c:"2026"},{n:"Chris Silva",c:"2026+1"},
    {n:"Melih Mahmutoglu",c:"2026"},{n:"Devon Hall",c:"2026"},{n:"Nicolo Melli",c:"2026"},{n:"Mikael Jantunen",c:"2027"},
    {n:"Bonzie Colson",c:"2026+1"},{n:"Sarunas Jasikevicius",c:"DT 2026"}
  ],
  "Hapoel Tel Aviv":[
    {n:"Chris Jones",c:"2026"},{n:"Guy Palatin",c:"2027"},{n:"Yam Madar",c:"2027"},{n:"Levi Randolph",c:"2027"},
    {n:"Johnathan Motley",c:"2026"},{n:"Dan Oturu",c:"2028"},{n:"Antonio Blakeney",c:"2027"},{n:"Bar Timor",c:"2026"},
    {n:"Kessler Edwards",c:"2026"},{n:"Ish Wainright",c:"2026"},{n:"Itay Segev",c:"2028"},{n:"Tyler Ennis",c:"2027"},
    {n:"Elijah Bryant",c:"2028"},{n:"Vasilije Micic",c:"2028"},{n:"Collin Malcolm",c:"2027"},{n:"Tomer Ginat",c:"2027"},
    {n:"Tai Odiase",c:"2027"},{n:"Dimitris Itoudis",c:"DT 2027"}
  ],
  "Baskonia":[
    {n:"Markus Howard",c:"2028"},{n:"Rafael Villar",c:"2028"},{n:"Gytis Radzevicius",c:"2026+1"},{n:"Timothe Luwawu-Cabarrot",c:"2026"},
    {n:"Eugene Omoruyi",c:"2026"},{n:"Kobi Simmons",c:"2026+1"},{n:"Matteo Spagnolo",c:"2028"},{n:"Rodions Kurucs",c:"2028"},
    {n:"Clement Frisch",c:"2028"},{n:"Khalifa Diop",c:"—"},{n:"Markquis Nowell",c:"2026"},{n:"Trent Forrest",c:"2026"},
    {n:"Tadas Sedekerskis",c:"2029"},{n:"Mamadi Diakite",c:"2027"},{n:"Stefan Joksimovic",c:"—"},{n:"Paolo Galbiati",c:"DT 2027"}
  ],
  "LDLC ASVEL":[
    {n:"Thomas Heurtel",c:"2026"},{n:"Shaquille Harrison",c:"2026"},{n:"Bodian Massa",c:"2027"},{n:"Paul Eboua",c:"2026"},
    {n:"Bastien Vautier",c:"2027"},{n:"Glynn Watson",c:"2026"},{n:"Braian Angola",c:"2026"},{n:"Edwin Jackson",c:"2026"},
    {n:"Zachary Seljaas",c:"2026"},{n:"Armel Traore",c:"2027"},{n:"Adam Atamna",c:"—"},{n:"Melvin Ajinca",c:"2026"},
    {n:"David Lighty",c:"2026"},{n:"Mbaye Ndiaye",c:"2026"},{n:"Pierric Poupet",c:"DT —"}
  ],
  "Maccabi Tel Aviv":[
    {n:"Iffe Lundberg",c:"2026"},{n:"John DiBartolomeo",c:"2026"},{n:"Jaylen Hoard",c:"2028"},{n:"William Rayman",c:"2026"},
    {n:"Zachary Hankins",c:"2026"},{n:"Gur Lavi",c:"—"},{n:"Jimmy Clark III",c:"2027"},{n:"Jeffrey Dowtin Jr",c:"2027"},
    {n:"Roman Sorkin",c:"2029"},{n:"TJ Leaf",c:"2028"},{n:"Tamir Gold",c:"—"},{n:"Lonnie Walker III",c:"2028"},
    {n:"Tamir Blatt",c:"2026"},{n:"O'Shae Brisset",c:"2027"},{n:"Marcio Santos",c:"2028"},{n:"Amit Ebo",c:"—"},
    {n:"Oded Kattash",c:"DT 2026"}
  ],
  "Olympiacos":[
    {n:"Thomas Walkup",c:"2026+1"},{n:"Monte Morris",c:"2026"},{n:"Shaquielle McKissic",c:"2026"},{n:"Kostas Papanikolaou",c:"2026"},
    {n:"Moustapha Fall",c:"2027"},{n:"Tyrique Jones",c:"2026"},{n:"Frank Ntilikina",c:"2027"},{n:"Tyler Dorsey",c:"2027"},
    {n:"Tyson Ward",c:"2027"},{n:"Alec Peters",c:"2026"},{n:"Nikola Milutinov",c:"2028"},{n:"Giannoulis Larentzakis",c:"2026"},
    {n:"Cory Joseph",c:"2026"},{n:"Sasha Vezenkov",c:"2029"},{n:"Evan Fournier",c:"2028"},{n:"Donta Hall",c:"2028"},
    {n:"Georgios Bartzokas",c:"DT 2026"}
  ],
  "Panathinaikos":[
    {n:"TJ Shorts",c:"2027"},{n:"Jerian Grant",c:"2028"},{n:"Marius Grigonis",c:"2027"},{n:"Nikolaos Rogkavopoulos",c:"2029"},
    {n:"Konstantinos Mitoglou",c:"2026"},{n:"Panagiotis Kalaitzakis",c:"2027+1"},{n:"Kendrick Nunn",c:"2028"},{n:"Cedi Osman",c:"2027"},
    {n:"Alexandros Samodurov",c:"2028"},{n:"Mathias Lessort",c:"2028"},{n:"Kostas Sloukas",c:"2026"},{n:"Vassilis Toliopoulos",c:"2028"},
    {n:"Nigel Hayes-Davis",c:"—"},{n:"Juancho Hernangómez",c:"2026"},{n:"Kenneth Faried",c:"2026"},{n:"Ergin Ataman",c:"DT 2026"}
  ],
  "Paris Basketball":[
    {n:"Nadir Hifi",c:"2026"},{n:"Jared Rhoden",c:"2026"},{n:"Leopold Cavaliere",c:"2026"},{n:"Amath M'Baye",c:"—"},
    {n:"Allan Dokossi",c:"—"},{n:"Justin Robinson",c:"2026"},{n:"Joel Ayayi",c:"2026"},{n:"Lamar Stevens",c:"2026"},
    {n:"Daulton Hommes",c:"2026"},{n:"Mouhamed Faye",c:"—"},{n:"Sebastian Herrera",c:"2027"},{n:"Yakuba Ouattara",c:"2026"},
    {n:"Jeremy Morgan",c:"2026"},{n:"Derek Willis",c:"2027"},{n:"Enzo Shahrvin",c:"—"},{n:"Julius Thomas",c:"DT —"}
  ],
  "Real Madrid":[
    {n:"Facundo Campazzo",c:"2027"},{n:"Andres Feliz",c:"2027"},{n:"Alberto Abalde",c:"2027"},{n:"Izan Almansa",c:"2029"},
    {n:"Usman Garuba",c:"2027"},{n:"Theo Maledon",c:"2027"},{n:"Trey Lyles",c:"2026"},{n:"Gabriel Procida",c:"2028"},
    {n:"Gabriel Deck",c:"2028"},{n:"Walter Tavares",c:"2029"},{n:"Sergio Llull",c:"2026"},{n:"David Kramer",c:"2026+1"},
    {n:"Mario Hezonja",c:"2029"},{n:"Chuma Okeke",c:"2027"},{n:"Alex Len",c:"2027"},{n:"Sergio Scariolo",c:"DT 2028"}
  ],
  "Valencia Basket":[
    {n:"Brancou Badio",c:"2027"},{n:"Xabi Lopez-Arostegui",c:"2027"},{n:"Darius Thompson",c:"2028"},{n:"Nathan Reuvers",c:"2028"},
    {n:"Neal Sako",c:"2027"},{n:"Josep Puerto",c:"2027"},{n:"Jean Montero",c:"2027"},{n:"Isaac Nogues",c:"—"},
    {n:"Braxton Key",c:"2026"},{n:"Matthew Costello",c:"2026"},{n:"Sergio de Larrea",c:"2028"},{n:"Omari Moore",c:"2027"},
    {n:"Kameron Taylor",c:"2027"},{n:"Jaime Pradilla",c:"2027"},{n:"Yankuba Sima",c:"2028"},{n:"Pedro Martinez",c:"DT —"}
  ],
  "Virtus Bologna":[
    {n:"Luca Vildoza",c:"2026"},{n:"Daniel Hackett",c:"2026"},{n:"Alen Smailagic",c:"2027+1"},{n:"Karim Jallow",c:"2026+1"},
    {n:"Mouhamet Diouf",c:"2026"},{n:"Carsen Edwards",c:"2026"},{n:"Matthew Morgan",c:"2026"},{n:"Derrick Alston Jr.",c:"2026+1"},
    {n:"Nicola Akele",c:"2026"},{n:"Yago dos Santos",c:"2026+1"},{n:"Alessandro Pajola",c:"2026"},{n:"Saliou Niang",c:"2027+1"},
    {n:"Francesco Ferrari",c:"2029"},{n:"Aliou Diarra",c:"—"},{n:"Nenad Jakovljevic",c:"DT 2026"}
  ],
  "Zalgiris Kaunas":[
    {n:"Nigel Williams-Goss",c:"2027+1"},{n:"Maodo Lo",c:"2026"},{n:"Azuolas Tubelis",c:"2027+1"},{n:"Edgaras Ulanovas",c:"2027"},
    {n:"Mantas Rubstavicius",c:"—"},{n:"Sylvain Francisco",c:"2026+1"},{n:"Deividas Sirvydis",c:"2027+1"},{n:"Dustin Sleva",c:"2028"},
    {n:"Moses Wright",c:"2026"},{n:"Dovydas Giedraitis",c:"2026+1"},{n:"Ignas Brazdeikis",c:"2026"},{n:"Arnas Butkevicius",c:"2026"},
    {n:"Laurynas Birutis",c:"2026"},{n:"Tomas Masiulis",c:"DT 2027"}
  ]
};

const MOVEMENTS_INITIAL = [
  {id: 201, jugador: "Jean Montero", tipo: "Traspaso", origen: "Valencia Basket", destino: "Olympiacos", contrato: "Mejora salarial", fecha: "Reciente", salario: ""},
  {id: 202, jugador: "Codi Miller-McIntyre", tipo: "Traspaso", origen: "Crvena Zvezda", destino: "Olympiacos", contrato: "Varias temporadas", fecha: "Reciente", salario: ""},
  {id: 203, jugador: "Davion Mintz", tipo: "Alta", origen: "Otros - NBA", destino: "Dubai Basketball", contrato: "1+1 años", fecha: "Reciente", salario: ""},
  {id: 204, jugador: "Rasheed Bello", tipo: "Alta", origen: "Otros - NBA", destino: "Virtus Bologna", contrato: "—", fecha: "Reciente", salario: ""},
  {id: 205, jugador: "Xavi Pascual", isDt: true, tipo: "Baja", origen: "FC Barcelona", destino: "—", contrato: "Rescisión", fecha: "Reciente", salario: ""},
  {id: 206, jugador: "Azuolas Tubelis", tipo: "Renovación", origen: "Zalgiris Kaunas", destino: "Zalgiris Kaunas", contrato: "Hasta 2028", fecha: "Reciente", salario: ""}
];

const RUMORS_INITIAL = [
  {id:101, jugador: "Timothé Luwawu-Cabarrot", origen: "Baskonia", destino: "LDLC ASVEL, Partizan, Fenerbahçe", fiabilidad: "Alta", desc: "Oferta de 2 años y 7M€. Partizan y Fenerbahçe también pujaron.", fuente: "Encestando", url: "", fecha: "Reciente"},
  {id:102, jugador: "Armoni Brooks", origen: "EA7 Olimpia Milan", destino: "LDLC ASVEL", fiabilidad: "Alta", desc: "Casi cerrado por 2 años y 4,6M€, superando la oferta de Partizan.", fuente: "Varios", url: "", fecha: "Reciente"},
  {id:103, jugador: "Terry Tarpey", origen: "AS Monaco", destino: "Paris Basketball", fiabilidad: "Alta", desc: "Cerca de cerrar acuerdo debido a los problemas económicos del Mónaco.", fuente: "Basket News", url: "", fecha: "Reciente"},
  {id:104, jugador: "Maozinha Pereira", origen: "Otros - NBA", destino: "Paris Basketball", fiabilidad: "Alta", desc: "Ala-pívot procedente del Manisa Basket, acuerdo muy cercano.", fuente: "Basket News", url: "", fecha: "Reciente"},
  {id:105, jugador: "TJ Shorts", origen: "Panathinaikos", destino: "Valencia Basket", fiabilidad: "Media", desc: "Valencia busca sustituto para Jean Montero y se fija en él.", fuente: "Mundo Deportivo", url: "", fecha: "Reciente"},
  {id:106, jugador: "Sylvain Francisco", origen: "Zalgiris Kaunas", destino: "LDLC ASVEL, FC Barcelona", fiabilidad: "Media", desc: "ASVEL ofrece 7M€ por 2 temporadas. FC Barcelona también interesado.", fuente: "Basket News, Andrea Calzoni", url: "", fecha: "Reciente"},
  {id:107, jugador: "Frank Ntilikina", origen: "Olympiacos", destino: "LDLC ASVEL", fiabilidad: "Media", desc: "Interesa al megaproyecto liderado por Tony Parker en Villeurbanne.", fuente: "Basket News", url: "", fecha: "Reciente"},
  {id:108, jugador: "Marius Grigonis", origen: "Panathinaikos", destino: "Zalgiris Kaunas", fiabilidad: "Alta", desc: "Cerca de volver al equipo lituano tras su paso por Atenas.", fuente: "Basket News", url: "", fecha: "Reciente"},
  {id:109, jugador: "Marcus Bingham Jr.", origen: "Otros - NBA", destino: "Baskonia", fiabilidad: "Alta", desc: "Pívot de 25 años del UNICS Kazan, fichaje casi cerrado.", fuente: "Basket News", url: "", fecha: "Reciente"},
  {id:110, jugador: "Davide Cesarin", origen: "Otros - NBA", destino: "Virtus Bologna", fiabilidad: "Alta", desc: "Acuerdo casi hecho con el base italiano procedente del Vanoli Cremona.", fuente: "Basket News", url: "", fecha: "Reciente"},
  {id:111, jugador: "Trey Lyles", origen: "Real Madrid", destino: "Hapoel Tel Aviv, Fenerbahçe", fiabilidad: "Media", desc: "Hapoel ofrece casi 4M€ para convencerle. Termina contrato y Fenerbahçe también vigila.", fuente: "Andrea Calzoni, Encestando", url: "", fecha: "Reciente"},
  {id:112, jugador: "Brancou Badio", origen: "Valencia Basket", destino: "Panathinaikos", fiabilidad: "Media", desc: "En conversaciones con los griegos, negociando su salida del Valencia.", fuente: "Andrea Calzoni", url: "", fecha: "Reciente"},
  {id:113, jugador: "Xavi Pascual", isDt: true, origen: "FC Barcelona", destino: "Dubai Basketball", fiabilidad: "Alta", desc: "Tras confirmar su salida del Barça, presumiblemente firmará con Dubai un gran contrato.", fuente: "Varios", url: "", fecha: "Reciente"},
  {id:114, jugador: "Dwayne Bacon", origen: "Dubai Basketball", destino: "Dubai Basketball", fiabilidad: "Alta", desc: "Cerca de renovar por 5M€ para dos temporadas.", fuente: "Sotiris Vetakis", url: "", fecha: "Reciente"},
  {id:115, jugador: "Braxton Key", origen: "Valencia Basket", destino: "Olympiacos", fiabilidad: "Media", desc: "El ala-pívot está en el radar del equipo griego.", fuente: "Varios", url: "", fecha: "Reciente"}
];

let ROSTERS = {};
let rumors = [];
// Rumores YA RESUELTOS (se confirmaron como movimiento o no se cumplieron). Se guardan
// aparte de `rumors` para que toda la app siga tratando `rumors` como "rumores activos"
// sin tocar nada más, y para poder calcular la fiabilidad real de cada fuente.
let rumorsResolved = [];
let r2mState = null; // estado del modal "Rumor → Movimiento"
let rcloseState = null; // estado del modal "Cerrar rumor" (sin movimiento)
let movements = [];
let PLAYER_INFO = {}; // { [nombreLower]: { posicion, altura, nacionalidad, foto } }
let TEAM_COMP_HISTORY = {}; // { equipo: [ {season:"2024-25", seasonTo, comps:["EuroLeague","ACB"]} ] }
let TEAM_LOGO_HISTORY = {}; // { equipo: [ {season:"2024-25", seasonTo, logo:"https://..."} ] } - escudo por intervalo de temporadas, independiente de las competiciones y del nombre de esa época
let COMPETITION_LOGO_HISTORY = {}; // { "ACB": [ {season:"2015-16", logo:"https://..."} ] } - logo por temporada (rebrandings)
let TEAM_INFO = {}; // { [equipoLower]: { ciudad, pais, pabellon, capacidad, presidente, fundacion, disolucion, colores, web, lat, lng } }
// "disolucion": año en que el equipo desapareció/se disolvió (opcional). Si tiene valor:
//  - Nunca aparece en el Mapa (renderMapaView), sea quien sea el usuario.
//  - No aparece en Equipos (renderPlantillas) para usuarios normales; el admin SÍ lo ve, con aviso.
function isTeamDisolved(team) {
  const tinfo = TEAM_INFO[(team || '').toLowerCase()] || {};
  return !!(tinfo.disolucion && String(tinfo.disolucion).trim());
}
// TEAM_ASSOCIATES: { "Equipo Padre": ["Equipo Filial 1", "Equipo B", "Cadete", ...] }
// La relación se define siempre desde el equipo "padre": al editarlo, se eligen
// qué equipos son sus asociados (equipo B, categorías de formación, etc.).
let TEAM_ASSOCIATES = {};
let currentTab = 'inicio';
let editingMovId = null;
let editingRumorId = null;
let editingPlayerInfo = null;

function cleanOldBugs() {
  CUSTOM_TEAMS = CUSTOM_TEAMS.filter(t => t !== 'NBA)' && t !== '—(Otro' && t !== '—(Otro/NBA)');
}


// Devuelve el movimiento MÁS RECIENTE (por fecha y, en caso de empate, por id)
// de un jugador dado, o null si no tiene ninguno.
// ── RENDIMIENTO: esta función se llama una vez POR JUGADOR en cada
// render de "Equipos" (renderPlantillas), y antes recorría el array
// `movements` ENTERO cada vez (jugadores × movimientos operaciones).
// Con cientos de jugadores y movimientos, esto eran cientos de miles de
// comparaciones repetidas en cada pintado, y era el principal causante
// de los "saltos"/lentitud al cargar la web y al llegar datos nuevos de
// Firebase. Ahora se construye UN índice (jugador → último movimiento)
// en una sola pasada O(n), y se reutiliza mientras `movements` no
// cambie (se detecta con una huella barata: longitud + id del último
// elemento). Así, todas las llamadas de un mismo render son O(1).
let _latestMovementCache = { key: null, map: null };
function getLatestMovement(jugador) {
  if (!jugador || !Array.isArray(movements)) return null;
  const last = movements.length ? movements[movements.length - 1] : null;
  const key = movements.length + ':' + (last ? last.id : '');
  if (_latestMovementCache.key !== key) {
    const map = new Map();
    for (const m of movements) {
      const nameLower = m.jugador.toLowerCase();
      const current = map.get(nameLower);
      if (!current) { map.set(nameLower, m); continue; }
      const cmp = movDateValue(m.fecha).localeCompare(movDateValue(current.fecha));
      if (cmp > 0 || (cmp === 0 && m.id > current.id)) map.set(nameLower, m);
    }
    _latestMovementCache = { key, map };
  }
  return _latestMovementCache.map.get(jugador.toLowerCase()) || null;
}

// Devuelve la Cesión "vigente" (activa) de un jugador: solo cuenta si su
// movimiento MÁS RECIENTE es precisamente esa Cesión. En cuanto se registra
// cualquier movimiento posterior (Traspaso, Alta, Renovación, otra Cesión...)
// la cesión anterior se considera CERRADA automáticamente, aunque el
// registro siga existiendo en el historial de movimientos.
function getActiveLoan(jugador) {
  const latest = getLatestMovement(jugador);
  if (!latest || latest.tipo !== 'Cesión' || !latest.origen || latest.origen === '—') return null;
  return latest;
}

// Recorre los jugadores con una Cesión VIGENTE (ver getActiveLoan) y garantiza
// que sigan existiendo en el roster del equipo de ORIGEN (atenuado + etiqueta
// "CEDIDO A ..." en el render). Esto repara datos antiguos/importados donde
// el jugador ya no estaba en el roster de origen al registrar la cesión.
// Las cesiones ya cerradas (con un movimiento posterior) se ignoran aquí.
function reconcileLoanRosters() {
  if (!Array.isArray(movements) || !ROSTERS) return;
  const seen = new Set();
  movements.forEach(m => {
    const key = m.jugador.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const activeLoan = getActiveLoan(m.jugador);
    if (!activeLoan) return;
    const origens = activeLoan.origen.split(',').map(x => x.trim()).filter(Boolean);
    origens.forEach(o => {
      if (!ROSTERS[o]) ROSTERS[o] = [];
      const exists = ROSTERS[o].find(p => p.n.toLowerCase() === key);
      if (!exists) {
        ROSTERS[o].push({ n: activeLoan.jugador, c: activeLoan.contrato && activeLoan.contrato !== '—' ? activeLoan.contrato : '—' });
      }
    });
  });
}



function initTheme() {
  const savedTheme = localStorage.getItem('theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (savedTheme === 'dark' || (!savedTheme && prefersDark)) {
    document.body.classList.add('dark-theme');
  }
}

function toggleTheme() {
  const body = document.body;
  body.classList.toggle('dark-theme');
  const isDark = body.classList.contains('dark-theme');
  localStorage.setItem('theme', isDark ? 'dark' : 'light');
  // Vuelve a pintar el gráfico activo (algunos usan una paleta distinta en
  // modo oscuro) para que el cambio se refleje al instante.
  if (typeof renderChart === 'function') renderChart();
  // Si el mapa de equipos ya está creado, cambia sus tiles (claro/oscuro) al instante.
  if (mapaLeafletMap) applyMapaTileTheme(isDark);
}

// === 1. NUEVAS VARIABLES DE FIREBASE ===
let db;
let firebaseApp;
let isFirebaseInitialized = false;
let _writingOwnData = false; // evita repintar toda la app cuando el "eco" de nuestro propio guardado vuelve desde Firebase

// ── REPARTO EN VARIOS DOCUMENTOS ("SHARDS") ─────────────────────
// Firestore tiene un límite DURO de 1 MiB (1.048.576 bytes) por documento.
// Antes, todos los datos de la app vivían en un único documento
// "mercado/datos_globales", y con el tiempo (sobre todo por escudos/fotos
// subidas como archivo, que se guardan como texto base64 muy pesado en vez
// de un simple enlace) ese documento llegó a superar el límite. A partir de
// ahí, CUALQUIER guardado fallaba —incluso cambios diminutos o sin fotos—
// porque Firestore siempre reescribe el documento COMPLETO, nunca solo lo
// nuevo.
// Repartimos los datos en varios documentos más pequeños agrupados por lo
// que suele crecer junto, para tener mucho más margen (cada uno con su
// propio límite de 1 MiB). Si en el futuro alguno de estos vuelve a
// acercarse al límite, lo primero a revisar son los escudos/fotos: usar
// siempre un ENLACE (URL) a la imagen, como acabas de hacer con el escudo
// del Hapoel, en vez de subir el archivo directamente (eso genera un texto
// base64 de cientos de KB por cada imagen).
const SHARD_LABELS = {
  shard_core: 'datos generales (rumores, mercado, competiciones)',
  shard_rosters: 'plantillas de jugadores',
  shard_team_media: 'escudos e información de equipos',
  shard_players: 'fichas de jugadores'
};
// La CARRERA de los jugadores (PLAYER_CAREER) llegó a ocupar ~850 KB ella sola y, junto a las fichas, superaba el
// límite de 1 MiB de un documento. Ahora se reparte en CAREER_SHARDS documentos (shard_career_0, _1, _2) según un
// hash del nombre del jugador, así que cada uno ocupa ~1/3 y hay mucho margen para crecer (más importaciones).
const CAREER_SHARDS = 3;
for (let i = 0; i < CAREER_SHARDS; i++) SHARD_LABELS['shard_career_' + i] = `carrera de jugadores (${i + 1}/${CAREER_SHARDS})`;
let _careerShardsPresent = false;   // true en cuanto el servidor ya tiene (o hemos subido) los documentos de carrera
function careerShardOf(key) {
  let h = 5381;
  const s = String(key);
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return Math.abs(h) % CAREER_SHARDS;
}
function splitCareerIntoShards(career) {
  const parts = Array.from({ length: CAREER_SHARDS }, () => ({}));
  Object.keys(career || {}).forEach(k => { parts[careerShardOf(k)][k] = career[k]; });
  return parts;
}
// ═══════════════════════════════════════════════════════════════
// ── CAJA FUERTE DE SALARIOS ─────────────────────────────────────
// Los salarios son de pago, pero los documentos de "mercado" son de LECTURA PÚBLICA (la web los lee sin iniciar sesión), y el
// candado "premium" de la interfaz es solo visual: cualquiera podía leer los salarios directamente de Firestore. Ahora los
// salarios se SEPARAN al subir los datos y viven en un documento aparte (premium_salarios/vault) que las reglas solo dejan
// leer a premium y admin. En memoria y en este navegador los datos siguen siendo los de siempre (con salarios), así que
// el resto de la app no cambia: solo se separan/recomponen al subir y al bajar.
//   · salarios de las etapas de carrera (por jugador e id de etapa)  → car
//   · salario de cada fichaje (por id de fichaje)                     → mov
//   · salario de los jugadores en plantillas (equipo||jugador)        → ros
const VAULT_COLLECTION = 'premium_salarios';
const VAULT_DOC = 'vault';
const VAULT_LOCAL_KEY = 'em_salary_vault';        // copia local de la caja fuerte (solo admin/premium)
const VAULT_DIRTY_KEY = 'em_vault_dirty';         // '1' = hay cambios de salarios sin subir: manda lo local
const VAULT_MIGRATED_KEY = 'em_vault_migrated';   // '1' = este navegador ya vio la caja fuerte creada en el servidor
let _salaryVault = null;
if (localStorage.getItem(VAULT_DIRTY_KEY)!=='1') localStorage.removeItem(VAULT_LOCAL_KEY);
// Estado de la caja fuerte EN EL SERVIDOR, solo tras leerla bien: 'unknown' | 'empty' (aún no migrado) | 'present'
let _vaultState = 'unknown';
let _vaultLoadError = '';   // motivo de que no se pudiera leer la caja fuerte (para el botón del Admin)
let _vaultLastWarn = '';    // aviso del último guardado de salarios

const _hasKeys = o => !!o && typeof o === 'object' && Object.keys(o).length > 0;
const _cloneJson = o => JSON.parse(JSON.stringify(o));

// Quita los salarios de los documentos públicos (MUTA "shards", que debe ser una copia) y los devuelve aparte.
// Lo que no se puede identificar con seguridad (etapa o fichaje sin id) se deja donde está: nunca se pierde un salario.
function salaryVaultExtract(shards) {
  const vault = { v: 1, car: {}, mov: {}, ros: {} };
  const core = shards.shard_core;
  if (core && Array.isArray(core.movements)) core.movements.forEach(m => {
    if (m && m.salario && m.id != null) { vault.mov[String(m.id)] = m.salario; delete m.salario; }
  });
  const rost = shards.shard_rosters && shards.shard_rosters.ROSTERS;
  if (rost) Object.keys(rost).forEach(team => (rost[team] || []).forEach(p => {
    if (p && p.salario && p.n) { vault.ros[team + '||' + p.n] = p.salario; delete p.salario; }
  }));
  Object.keys(shards).forEach(name => {
    if (name.indexOf('shard_career_') !== 0) return;
    const part = shards[name].PLAYER_CAREER_PART || {};
    Object.keys(part).forEach(pk => (part[pk] || []).forEach(st => {
      if (!st || !st.id) return;
      const e = {};
      if (_hasKeys(st.salarios)) { e.s = st.salarios; st.salarios = {}; }
      if (st.salario) { e.o = st.salario; delete st.salario; }
      if (e.s || e.o) (vault.car[pk] = vault.car[pk] || {})[st.id] = e;
    }));
  });
  return vault;
}
// Devuelven cuántos valores han rellenado. "overwrite" = imponer lo del servidor aunque ya haya algo (usuarios premium
// no admin, que no pueden tener cambios propios); por defecto solo se rellena lo que falta (el admin manda sobre su copia).
function salaryVaultAttachMovements(vault, movs, overwrite) {
  if (!vault || !vault.mov || !Array.isArray(movs)) return 0;
  let n = 0;
  movs.forEach(m => { const v = m && m.id != null && vault.mov[String(m.id)]; if (v && (overwrite || !m.salario) && m.salario !== v) { m.salario = v; n++; } });
  return n;
}
function salaryVaultAttachRosters(vault, rosters, overwrite) {
  if (!vault || !vault.ros || !rosters) return 0;
  let n = 0;
  Object.keys(rosters).forEach(team => (rosters[team] || []).forEach(p => { const v = p && p.n && vault.ros[team + '||' + p.n]; if (v && (overwrite || !p.salario) && p.salario !== v) { p.salario = v; n++; } }));
  return n;
}
function salaryVaultAttachCareer(vault, career, onlyKeys, overwrite) {
  if (!vault || !vault.car || !career) return 0;
  let n = 0;
  (onlyKeys || Object.keys(vault.car)).forEach(pk => {
    const byId = vault.car[pk], arr = career[pk];
    if (!byId || !Array.isArray(arr)) return;
    arr.forEach(st => {
      const e = st && st.id && byId[st.id];
      if (!e) return;
      if (e.s && (overwrite || !_hasKeys(st.salarios))) { st.salarios = _cloneJson(e.s); n++; }
      if (e.o && (overwrite || !st.salario)) { st.salario = e.o; n++; }
    });
  });
  return n;
}
// Recompone los salarios en TODO lo que hay en memoria / en este navegador
function salaryVaultAttachAll(overwrite) {
  if (!_salaryVault) return 0;
  let n = salaryVaultAttachMovements(_salaryVault, movements, overwrite) + salaryVaultAttachRosters(_salaryVault, ROSTERS, overwrite);
  const career = getCareerData();
  const c = salaryVaultAttachCareer(_salaryVault, career, null, overwrite);
  if (c) saveCareerData(career);
  n += c;
  if (n) { try { persistLocalState(); } catch (e) { /* la copia local se refrescará sola */ } }
  return n;
}
// Quita todo salario de la memoria y del navegador (usuarios sin acceso premium). Devuelve cuántos valores quitó.
function salaryVaultPurgeLocal() {
  _salaryVault = null;
  try { localStorage.removeItem(VAULT_LOCAL_KEY); } catch (e) { /* nada */ }
  let n = 0;
  (movements || []).forEach(m => { if (m && m.salario) { delete m.salario; n++; } });
  Object.keys(ROSTERS || {}).forEach(t => (ROSTERS[t] || []).forEach(p => { if (p && p.salario) { delete p.salario; n++; } }));
  const career = getCareerData();
  let c = 0;
  Object.keys(career).forEach(k => (career[k] || []).forEach(st => {
    if (!st) return;
    if (_hasKeys(st.salarios)) { st.salarios = {}; c++; }
    if (st.salario) { delete st.salario; c++; }
  }));
  if (c) saveCareerData(career);
  n += c;
  if (n) { try { persistLocalState(); } catch (e) { /* nada */ } }
  return n;
}
// Descarga la caja fuerte (solo se llama para premium/admin; las reglas la niegan al resto)
async function loadSalaryVault() {
  if (!firebaseApp) return;
  try {
    const { getFirestore, doc, getDocFromServer: getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const owner=currentAuthUser;
    const snap = await getDoc(doc(getFirestore(firebaseApp), VAULT_COLLECTION, VAULT_DOC));
    if(owner!==currentAuthUser || !isPremiumUser()) return;
    _vaultLoadError = '';
    const admin = isAdmin();
    if (!snap.exists()) { if (admin && localStorage.getItem(VAULT_MIGRATED_KEY)!=='1') _vaultState = 'empty'; return; }
    // Con cambios locales sin subir manda lo local (el admin los reintentará al guardar)
    if (!(admin && localStorage.getItem(VAULT_DIRTY_KEY) === '1' && _salaryVault)) _salaryVault = snap.data();
    
    const attached=salaryVaultAttachAll(!admin);
    if(admin){ _vaultState='present';localStorage.setItem(VAULT_MIGRATED_KEY,'1'); }
    if(attached)refreshSalaryViews();
  } catch (e) {
    _vaultLoadError = (e && (e.code || e.message)) || 'error desconocido';
    console.error('No se pudo cargar la caja fuerte de salarios:', e);
  }
}
// Cuenta los salarios que quedan en los documentos PÚBLICOS de "mercado" leyéndolos del servidor (comprobación real, no supuesta)
async function countPublicSalaries() {
  const { getFirestore, doc, getDocFromServer: getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
  const fsDb = getFirestore(firebaseApp);
  const names = ['shard_core', 'shard_rosters','datos_globales','shard_players'];
  for (let i = 0; i < CAREER_SHARDS; i++) names.push('shard_career_' + i);
  const snaps = await Promise.all(names.map(n => getDoc(doc(fsDb, 'mercado', n))));
  let mov = 0, ros = 0, car = 0;
  snaps.forEach((snap, i) => {
    if (!snap.exists()) return;
    const d = snap.data();
    if (Array.isArray(d.movements)) d.movements.forEach(m => { if (m && m.salario) mov++; });
    if (d.ROSTERS) Object.values(d.ROSTERS).forEach(pl => (pl || []).forEach(p => { if (p && p.salario) ros++; }));
    if (d.PLAYER_CAREER_PART) Object.values(d.PLAYER_CAREER_PART).forEach(arr => (arr || []).forEach(st => { if (st && (_hasKeys(st.salarios) || st.salario)) car++; }));
    if (d.PLAYER_CAREER) Object.values(d.PLAYER_CAREER).forEach(arr => (arr || []).forEach(st => { if (st && (_hasKeys(st.salarios) || st.salario)) car++; }));
  });
  return { mov, ros, car, total: mov + ros + car };
}

// Botón del Admin: crea la caja fuerte de salarios y deja los documentos públicos sin salarios (la migración, una sola vez)
async function adminProtectSalaries() {
  const st = document.getElementById('vault-status');
  if (!st) return;
  st.style.whiteSpace = 'pre-line';
  const say = t => { st.textContent = t; };
  if (!isAdmin()) { say('❌ Esta sesión no es de administrador (o aún se está comprobando). Inicia sesión con tu cuenta de admin y espera un par de segundos.'); return; }
  if (!allShardsSeen()) { say(`⏳ La sincronización inicial no ha terminado (${_initialShardsLoaded.size} de ${Object.keys(SHARD_LABELS).length} documentos leídos). Espera unos segundos y vuelve a pulsar.`); return; }
  say('⏳ 1/3 Comprobando la caja fuerte…');
  if (_vaultState === 'unknown') await loadSalaryVault();
  if (_vaultState === 'unknown') {
    const denied = /permission|denied/i.test(_vaultLoadError);
    say(`❌ No se puede leer la colección premium_salarios.\nMotivo: ${_vaultLoadError || 'sin respuesta'}\n` + (denied
      ? '→ Las reglas de Firestore todavía no incluyen premium_salarios (o no se han publicado). Pega el contenido de firestore.rules en Firebase → Firestore → Reglas → Publicar, espera un minuto, recarga la página e inténtalo otra vez.'
      : '→ Parece un problema de conexión. Recarga la página e inténtalo de nuevo.'));
    return;
  }
  say('⏳ 2/3 Guardando (crea la caja fuerte y sube los documentos públicos sin salarios)…');
  try { if(!await saveData()) throw Error('Guardado incompleto. Revisa el aviso y vuelve a intentarlo.'); } catch (e) { say('❌ Falló el guardado: ' + ((e && (e.code || e.message)) || e)); return; }
  if (_vaultState !== 'present') {
    say(`❌ No se pudo crear la caja fuerte.\nMotivo: ${_vaultLastWarn || 'revisa el aviso que ha salido en pantalla'}\n→ Si dice permission-denied, publica las reglas nuevas (firestore.rules) y repite.`);
    return;
  }
  say('⏳ 3/3 Comprobando en el servidor que ya no quedan salarios públicos…');
  try {
    const left = await countPublicSalaries();
    say(left.total === 0
      ? `✅ Salarios protegidos: sin salarios detectados en los campos revisados de «mercado» (comprobado en el servidor a las ${new Date().toLocaleTimeString('es-ES')}).`
      : `⚠️ La caja fuerte está creada, pero en los documentos públicos aún quedan salarios (${left.mov} en fichajes, ${left.car} en carreras, ${left.ros} en plantillas). Espera unos segundos a que termine de subirse y pulsa otra vez.`);
  } catch (e) {
    say(`⚠️ Protección pendiente de verificar. (No se pudo hacer la comprobación final: ${(e && (e.code || e.message)) || e})`);
  }
}

// Cada etapa necesita un id estable para poder separar sus salarios (148 etapas antiguas no lo tenían)
function ensureAllStintIds() {
  let career;
  try { career = JSON.parse(localStorage.getItem('em_player_career') || '{}'); } catch (e) { return 0; }
  let n = 0;
  Object.keys(career).forEach(k => (career[k] || []).forEach(st => { if (st && !st.id) { ensureStintId(st); n++; } }));
  if (n) saveCareerData(career);
  return n;
}
// No publicar si hay salarios sin identificar o no se confirma la escritura privada.
function checkPublicFields(data) {
  if (!data || typeof data !== 'object') return;
  for (const [k,v] of Object.entries(data)) {
    if (/^(salario|salarios|salary|salaries)$/i.test(k) && v != null && v !== '' &&
        (typeof v !== 'object' || Object.keys(v).length)) throw Error('Hay salarios sin separar. Revisa los identificadores antes de guardar.');
    checkPublicFields(v);
  }
}
async function planSalaryVaultWrite(full, doc, setDoc) {
  if (!isAdmin() || !['present','empty'].includes(_vaultState) || !allShardsSeen())
    throw Error('Espera a que se confirmen la sesión, los datos y el acceso a salarios.');
  const shards = _cloneJson(full);
  const vault = salaryVaultExtract(shards);
  checkPublicFields(shards);
  const owner = currentAuthUser;
  try {
    await setDoc(doc(db, VAULT_COLLECTION, VAULT_DOC), {...vault,updated:Date.now()});
  } catch(e) {
    localStorage.setItem(VAULT_DIRTY_KEY,'1');
    throw e;
  }
  if (owner !== currentAuthUser || !isAdmin()) throw Error('La sesión ha cambiado');
  _salaryVault=vault;
  _vaultState='present';
  localStorage.setItem(VAULT_MIGRATED_KEY,'1');
  localStorage.removeItem(VAULT_DIRTY_KEY);
  return {shards};
}

function buildFirestoreShards() {
  const shards = {
    shard_core: {
      rumors, rumorsResolved, movements, CUSTOM_TEAMS, HIDDEN_DEFAULT_TEAMS, TEAM_ALIASES,
      EUROLEAGUE_RENAMES, TEAM_COMPETITIONS, CUSTOM_COMPETITIONS,
      COMPETITION_LOGOS, COMPETITION_LOGO_HISTORY, COMPETITION_LABEL_OVERRIDES, COMPETITION_DISSOLUTION, TEAM_ASSOCIATES
    },
    shard_rosters: { ROSTERS },
    shard_team_media: { TEAM_LOGOS, TEAM_COMP_HISTORY, TEAM_LOGO_HISTORY, TEAM_INFO },
    shard_players: {
      PLAYER_INFO,
      PLAYER_NOTES: JSON.parse(localStorage.getItem('em_player_notes') || '{}'),
      TROPHIES: JSON.parse(localStorage.getItem('em_trophies') || '{}')
    }
  };
  splitCareerIntoShards(JSON.parse(localStorage.getItem('em_player_career') || '{}')).forEach((part, i) => {
    shards['shard_career_' + i] = { careerShard: i, PLAYER_CAREER_PART: part };
  });
  // Firestore rechaza el guardado ENTERO del documento si cualquier campo,
  // por dentro que esté anidado, vale "undefined" (a diferencia de "null",
  // que sí admite). Es fácil que se cuele sin querer —por ejemplo al borrar
  // una propiedad con "campo: undefined" en vez de con delete—, y el fallo
  // resultante es opaco ("Unsupported field value: undefined") y bloquea
  // TODO el guardado, no solo ese campo. Como red de seguridad, limpiamos
  // aquí cualquier "undefined" que se haya colado en cualquier punto, de
  // modo que un guardado nunca se rompa entero por un descuido puntual.
  return JSON.parse(JSON.stringify(shards));
}
// Asigna a las variables globales lo que venga en un documento (sea el
// antiguo "datos_globales" completo, o uno de los shards nuevos con solo
// una parte de los campos: los que no vengan en "data" simplemente no se
// tocan).
function applyFirestoreShardData(data) {
  if (!data) return;
  if (data.rumors) rumors = data.rumors;
  if (data.rumorsResolved) rumorsResolved = data.rumorsResolved;
  if (data.movements) { movements = data.movements; if (_salaryVault) salaryVaultAttachMovements(_salaryVault, movements); }
  if (data.ROSTERS) { ROSTERS = data.ROSTERS; if (_salaryVault) salaryVaultAttachRosters(_salaryVault, ROSTERS); }
  if (data.CUSTOM_TEAMS) CUSTOM_TEAMS = data.CUSTOM_TEAMS;
  if (data.HIDDEN_DEFAULT_TEAMS) HIDDEN_DEFAULT_TEAMS = data.HIDDEN_DEFAULT_TEAMS;
  if (data.TEAM_ALIASES) TEAM_ALIASES = data.TEAM_ALIASES;
  if (data.TEAM_COMPETITIONS) TEAM_COMPETITIONS = data.TEAM_COMPETITIONS;
  if (data.CUSTOM_COMPETITIONS) CUSTOM_COMPETITIONS = data.CUSTOM_COMPETITIONS;
  if (data.TEAM_LOGOS) TEAM_LOGOS = data.TEAM_LOGOS;
  if (data.COMPETITION_LOGOS) COMPETITION_LOGOS = data.COMPETITION_LOGOS;
  if (data.COMPETITION_LOGO_HISTORY) COMPETITION_LOGO_HISTORY = data.COMPETITION_LOGO_HISTORY;
  if (data.COMPETITION_LABEL_OVERRIDES) COMPETITION_LABEL_OVERRIDES = data.COMPETITION_LABEL_OVERRIDES;
  if (data.COMPETITION_DISSOLUTION) COMPETITION_DISSOLUTION = data.COMPETITION_DISSOLUTION;
  if (data.PLAYER_INFO) PLAYER_INFO = data.PLAYER_INFO;
  if (data.TEAM_COMP_HISTORY) TEAM_COMP_HISTORY = data.TEAM_COMP_HISTORY;
  if (data.TEAM_LOGO_HISTORY) TEAM_LOGO_HISTORY = data.TEAM_LOGO_HISTORY;
  if (data.TEAM_INFO) TEAM_INFO = data.TEAM_INFO;
  if (data.TEAM_ASSOCIATES) TEAM_ASSOCIATES = data.TEAM_ASSOCIATES;
  if (data.EUROLEAGUE_RENAMES) EUROLEAGUE_RENAMES = data.EUROLEAGUE_RENAMES;
  if (data.PLAYER_NOTES) localStorage.setItem('em_player_notes', JSON.stringify(data.PLAYER_NOTES));
  // Carrera repartida: cada documento solo trae los jugadores que le tocan por hash → se sustituye solo esa parte.
  if (data.PLAYER_CAREER_PART && typeof data.careerShard === 'number') {
    _careerShardsPresent = true;
    let cur = {};
    try { cur = JSON.parse(localStorage.getItem('em_player_career') || '{}'); } catch (e) { cur = {}; }
    Object.keys(cur).forEach(k => { if (careerShardOf(k) === data.careerShard) delete cur[k]; });
    Object.assign(cur, data.PLAYER_CAREER_PART);
    if (_salaryVault) salaryVaultAttachCareer(_salaryVault, cur, Object.keys(data.PLAYER_CAREER_PART));
    localStorage.setItem('em_player_career', JSON.stringify(cur));
  }
  // Formato antiguo (carrera completa dentro de shard_players): solo se acepta mientras no existan los documentos nuevos
  if (data.PLAYER_CAREER && !_careerShardsPresent) localStorage.setItem('em_player_career', JSON.stringify(data.PLAYER_CAREER));
  if (data.TROPHIES) localStorage.setItem('em_trophies', JSON.stringify(data.TROPHIES));
}
// Varios documentos pueden llegar casi a la vez (sobre todo al cargar la
// página, con 4 listeners arrancando juntos): agrupamos los repintados en
// uno solo con un pequeño margen, en vez de repintar la app entera 4 veces
// seguidas.
// ── RENDIMIENTO: antes, cada uno de los 4 shards repintaba la pantalla
// en cuanto llegaba su primer snapshot, y como no llegan todos a la vez
// (viajan uno detrás de otro por el mismo canal de Firestore, a veces con
// varios segundos de diferencia), se veía la web "montándose a saltos":
// primero lo guardado en local, luego un trozo nuevo, luego otro...
// Ahora esperamos a que los 4 shards hayan entregado su snapshot inicial
// y ENTONCES pintamos una única vez con los datos completos y ya
// actualizados. Los repintados de cambios en vivo posteriores (una vez
// hecha esta primera sincronización) siguen siendo inmediatos, como antes.
let _initialShardsLoaded = new Set();
let _paintedFromCache = false;
let _firstFullSyncDone = false;
let _firstSyncSafetyTimer = null;
function retryPendingRadar(){
  if(isAdmin() && _dirtyShards.size && allShardsSeen() && !_pendingSaves && _vaultState==='present') saveData();
}
function maybeFirstFullRepaint(force) {
  if(allShardsSeen()) retryPendingRadar();
  if (_firstFullSyncDone) return;
  const allLoaded = _initialShardsLoaded.size >= Object.keys(SHARD_LABELS).length;
  if (allLoaded || force) {
    _firstFullSyncDone = true;
    clearTimeout(_firstSyncSafetyTimer);
    repairEuroleagueRenamePositions(); repairGhostDefaultTeams();
    if (allLoaded) schedulePersistCache();
    // Primer pintado REAL de la web: hasta ahora la pantalla de carga tapaba
    // todo, así que nunca se ve la copia antigua guardada en local. Pintamos
    // ya (sin el retardo del debounce), abrimos el enlace directo si lo hay
    // (jugador/equipo/liga) y retiramos la pantalla de carga.
    try {
      runSnapshotRepaint();
      if (!_paintedFromCache) router();
      else if (document.querySelector(".pj-page.open") || history.state?.page?.type==='partido') navApply(history.state);
    } catch (e) {
      console.error('Error en el primer pintado:', e);
    }
    hideBootLoader();
  }
}
function hideBootLoader() {
  const l = document.getElementById('boot-loader');
  if (!l) return;
  l.classList.add('boot-hide');
  setTimeout(() => l.remove(), 250);
}
// Red de seguridad: si por lo que sea algún shard tardara demasiado o no
// llegara a responder (p.ej. problema puntual de red), no dejamos la web
// congelada esperando eternamente: pasado un tiempo prudencial, pintamos
// con lo que haya llegado hasta ese momento.
_firstSyncSafetyTimer = setTimeout(() => maybeFirstFullRepaint(true), 4000);

let _snapshotRepaintTimer = null;
function runSnapshotRepaint() {
  reconcileLoanRosters();
  reconcileMovements();
  updateTeamLists();
  updatePlantillasCompSelect();
  updateStats();
  if(document.querySelector('.pj-page.open')) return;
  if(currentTab==='inicio' && (history.state?.page == null || _firstFullSyncDone && _paintedFromCache)) renderInicio();
  renderRumores();
  renderMov();
  renderPlantillas();
  if (currentTab === 'agentes') renderAgentes();
  if (currentTab === 'stats') renderStatsDashboard();
}
function scheduleSnapshotRepaint() {
  if (_writingOwnData) return;
  clearTimeout(_snapshotRepaintTimer);
  _snapshotRepaintTimer = setTimeout(runSnapshotRepaint, 150);
}

// === 2. INICIALIZAR FIREBASE Y ESCUCHAR CAMBIOS ===
async function initFirebase() {
  // RENDIMIENTO: estos dos módulos no dependen entre sí, así que se
  // descargan en paralelo (antes se esperaba uno detrás del otro).
  const [{ initializeApp }, { getFirestore, doc, setDoc, onSnapshot, getDoc }] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js"),
    import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js")
  ]);

  // ⚠️ PEGA AQUÍ EL FIREBASECONFIG QUE TE DA FIREBASE AL REGISTRAR LA APP ⚠️
  // For Firebase JS SDK v7.20.0 and later, measurementId is optional
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyDjox28BBwj96-9C8ibzdiGdFBYXvnKIx0",
  authDomain: "mercado-euroliga.firebaseapp.com",
  projectId: "mercado-euroliga",
  storageBucket: "mercado-euroliga.firebasestorage.app",
  messagingSenderId: "60852144640",
  appId: "1:60852144640:web:d19b91098ad672db1066e5",
  measurementId: "G-8KF3K6B6PQ"
};

  const app = initializeApp(firebaseConfig);
  firebaseApp = app;
  db = getFirestore(app);
  isFirebaseInitialized = true;

  // RENDIMIENTO: antes se esperaba (await) a que terminase esta lectura
  // del documento antiguo ANTES de siquiera empezar a escuchar los 4
  // shards nuevos, añadiendo un viaje de ida y vuelta completo a
  // Firestore por delante de todo lo demás. Como esta migración solo
  // importa la primera vez (documentos ya migrados no tienen nada que
  // aportar), la lanzamos en paralelo sin bloquear: los shards empiezan
  // a escucharse YA, y esto se aplica en cuanto termine, si termina
  // antes de que ya haya datos "de verdad" de los shards.
  if (_dirtyShards.size === 0) {
    getDoc(doc(db, "mercado", "datos_globales")).then(legacySnap => {
      if (!_initialShardsLoaded.size && legacySnap.exists()) applyFirestoreShardData(legacySnap.data());
    }).catch(e => {
      console.error('No se pudo leer el documento antiguo de Firebase:', e);
    });
  }

  // Reintentar únicamente tras verificar la sesión y la lectura privada.
  // Escuchar cada documento ("shard") en tiempo real
  Object.keys(SHARD_LABELS).forEach(shardName => {
    onSnapshot(doc(db, "mercado", shardName), (snapshot) => {
      _initialShardsLoaded.add(shardName);
      if (!snapshot.exists()) { maybeFirstFullRepaint(); return; }
      // Si ESTE shard concreto tiene cambios locales sin confirmar todavía,
      // ignoramos lo que llegue del servidor para no sobrescribirlos: en
      // cuanto consigamos subir con éxito, el shard deja de estar "sucio"
      // y volverá a aceptar snapshots con normalidad.
      if (isShardDirty(shardName)) { maybeFirstFullRepaint(); return; }
      applyFirestoreShardData(snapshot.data());
      if (_firstFullSyncDone) { repairEuroleagueRenamePositions(); repairGhostDefaultTeams(); }
      if (allShardsSeen()) schedulePersistCache(); // copia local al día para la próxima visita
      // Si este cambio viene de un guardado nuestro (eco), ya tenemos la
      // interfaz actualizada localmente: nos ahorramos repintar TODO otra
      // vez (esto era una causa importante de lag al escribir).
      if (_firstFullSyncDone) {
        scheduleSnapshotRepaint();
      } else {
        maybeFirstFullRepaint();
      }
    });
  });

  // RENDIMIENTO: el login (firebase-auth + iframe de Google, ~2 s de red y
  // CPU) antes arrancaba a la vez que los shards y competía con ellos por
  // ancho de banda. Ahora arranca justo DESPUÉS de haber pedido los datos.
  initPremiumAuth();
}

// ═══════════════════════════════════════════════════════════════
// ── ACCESO PREMIUM (salarios) ────────────────────────────────────
// Los salarios son de pago. El control de acceso funciona así:
//   1) El usuario inicia sesión con su cuenta de Google (Firebase Auth).
//   2) Comprobamos si su email está en la colección "premiumUsers" de
//      Firestore (un documento por email, con { activo: true }).
//   3) Tú añades el email a esa colección A MANO (o con un pequeño script)
//      cuando la persona te paga (Bizum, PayPal, Stripe Payment Link... lo
//      que prefieras) — no hace falta programar ningún cobro automático
//      para empezar. Puedes automatizarlo más adelante si hace falta.
// El admin ve siempre los salarios, sin necesidad de tener "premium",
// porque los necesita para poder editarlos.
// ═══════════════════════════════════════════════════════════════
let firebaseAuth = null;
let currentAuthUser = null;
let isPremiumFlag = false;
let premiumCheckDone = false;

// ═══════════════════════════════════════════════════════════════
// ── ACCESO ADMIN ──────────────────────────────────────────────
// Antes el admin se activaba con una URL "secreta" (?admin=admin1).
// Eso NO era seguro: esa contraseña estaba escrita en texto plano en
// este mismo archivo, público para cualquiera que abriera "Ver código
// fuente". Ahora el admin se identifica con su cuenta de Google real,
// con el MISMO botón de "Iniciar sesión" que ya usabas para el acceso
// premium: si las reglas de Firestore lo reconocen como administrador, es admin.
//
// ⚠️ MUY IMPORTANTE — esto por sí solo NO es suficiente:
// Cualquier comprobación hecha aquí, en el navegador, se puede saltar
// (basta con abrir las DevTools y ejecutar cualquier función a mano).
// Esta lista solo decide qué ve la INTERFAZ (qué botones aparecen).
// La protección de verdad tiene que estar en las REGLAS DE SEGURIDAD
// de Firestore (Firebase Console → Firestore Database → Rules), que son
// las que de verdad deciden quién puede ESCRIBIR en la base de datos,
// pase lo que pase en esta página. Sin esas reglas, aunque esta lista
// esté bien puesta, cualquiera podría seguir escribiendo directamente
// desde la consola del navegador saltándose la interfaz por completo.
// ═══════════════════════════════════════════════════════════════
// Ya NO hay correos escritos aquí (este archivo es público). Quién es administrador lo deciden únicamente las REGLAS de
// Firestore (función esAdmin): para saber si la sesión actual es de admin se intenta leer apremiumUsers/admin_probe, un
// documento que solo los admins pueden leer. Si la lectura se permite → admin; si da "permission-denied" → no lo es.
// Esto solo decide qué ve la interfaz; escribir en la base de datos lo impiden las reglas aunque alguien manipule esta página.

function isAdmin() {
  return document.body.classList.contains('admin-mode');
}

// Fuente de verdad única para saber si hay que mostrar el salario real.
function isPremiumUser() {
  return isAdmin() || isPremiumFlag;
}

async function initPremiumAuth() {
  if (!firebaseApp) return;
  try {
    const { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } =
      await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
    const { getFirestore, doc, getDocFromServer: getDoc } =
      await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

    firebaseAuth = getAuth(firebaseApp);
    window._premiumGoogleProvider = new GoogleAuthProvider();
    // Que Google enseñe SIEMPRE el selector de cuentas (si no, reutiliza en silencio la cuenta con la que ya tengas abierto el navegador)
    window._premiumGoogleProvider.setCustomParameters({ prompt: 'select_account' });
    window._premiumSignIn = () => signInWithPopup(firebaseAuth, window._premiumGoogleProvider);
    window._premiumSignOut = () => signOut(firebaseAuth);

    onAuthStateChanged(firebaseAuth, async (user) => {
      const wasAdmin = isAdmin();
      if(currentAuthUser && currentAuthUser.uid!==user?.uid && !_dirtyShards.size && localStorage.getItem(VAULT_DIRTY_KEY)!=='1') salaryVaultPurgeLocal();
      document.body.classList.remove('admin-mode');
      currentAuthUser = user || null;
      isPremiumFlag = false;
      _vaultState = 'unknown';

      // Admin: lo deciden las reglas de Firestore, no una lista escrita aquí. Se hacen dos lecturas en paralelo: la sonda de
      // admin (solo permitida a admins) y el documento premium propio. "permission-denied" = respuesta definitiva de que NO;
      // cualquier otro error (red, etc.) es "indeterminado": no se cambia el estado ni se borra nada local por si acaso.
      let nowAdmin = false, indeterminate = false;
      if (user && user.email && user.emailVerified) {
        const fsDb = getFirestore(firebaseApp);
        const [adm, prem] = await Promise.allSettled([
          getDoc(doc(fsDb, 'apremiumUsers', 'admin_probe')),
          getDoc(doc(fsDb, 'apremiumUsers', user.email.toLowerCase()))
        ]);
        if (user!==currentAuthUser) return;
        nowAdmin = adm.status === 'fulfilled';
        if (adm.status === 'rejected' && !(adm.reason && adm.reason.code === 'permission-denied')) { indeterminate = true; nowAdmin = false; console.error('No se pudo comprobar el acceso de admin:', adm.reason); }
        if (prem.status === 'fulfilled') isPremiumFlag = !!(prem.value.exists() && prem.value.data().activo === true);
        else if (!(prem.reason && prem.reason.code === 'permission-denied')) { indeterminate = true; console.error('No se pudo comprobar el acceso premium:', prem.reason); }
      }
      document.body.classList.toggle('admin-mode', nowAdmin);
      radarRender();
      premiumCheckDone = true;
      updatePremiumButton();
      refreshSalaryViews();
      // Salarios: admin y premium descargan la caja fuerte (colección protegida); el resto no debe conservar copias locales.
      if (isPremiumUser()) {
        await loadSalaryVault();
        if (currentAuthUser !== user) return;
        retryPendingRadar();
      }
      else if (!indeterminate && !_dirtyShards.size && localStorage.getItem(VAULT_DIRTY_KEY) !== '1' && salaryVaultPurgeLocal()) refreshSalaryViews();

      // Si el estado de admin acaba de cambiar (se ha identificado como
      // admin, o ha cerrado sesión), repintamos las vistas principales para
      // que los botones de edición aparezcan/desaparezcan sin recargar.
      if (wasAdmin !== nowAdmin) {
        renderInicio();
        renderRumores();
        renderMov();
        renderPlantillas();
        if (typeof updateTeamLists === 'function') updateTeamLists();
        if (currentTab === 'agentes' && typeof renderAgentes === 'function') renderAgentes();
        if (currentTab === 'stats' && typeof renderStatsDashboard === 'function') renderStatsDashboard();
        showToast(nowAdmin ? '✓ Sesión de admin activada' : 'Sesión de admin cerrada');
      }
    });
  } catch (e) {
    console.error('No se pudo inicializar el login premium:', e);
  }
}

function updatePremiumButton() {
  const btn = document.getElementById('premium-btn');
  if (!btn) return;
  btn.style.display = 'flex';

  const avatar = document.getElementById('premium-btn-avatar');
  const titleEl = document.getElementById('premium-btn-title');
  const subEl = document.getElementById('premium-btn-sub');

  const personIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>';
  const checkIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>';

  btn.classList.remove('is-premium', 'is-noaccess');

  if (isAdmin()) {
    btn.classList.add('is-premium');
    avatar.innerHTML = '⚙️';
    titleEl.textContent = 'Admin';
    subEl.textContent = currentAuthUser ? currentAuthUser.email : '';
    btn.title = `Sesión de admin iniciada como ${currentAuthUser ? currentAuthUser.email : ''}. Pulsa para cerrar sesión.`;
  } else if (currentAuthUser && isPremiumFlag) {
    btn.classList.add('is-premium');
    avatar.innerHTML = checkIcon;
    titleEl.textContent = 'Premium activo';
    subEl.textContent = currentAuthUser.email;
    btn.title = `Sesión iniciada como ${currentAuthUser.email}`;
  } else if (currentAuthUser) {
    btn.classList.add('is-noaccess');
    const initial = (currentAuthUser.email || '?').charAt(0).toUpperCase();
    avatar.innerHTML = initial;
    titleEl.textContent = 'Sin acceso premium';
    subEl.textContent = currentAuthUser.email;
    btn.title = `${currentAuthUser.email} no tiene acceso premium todavía`;
  } else {
    avatar.innerHTML = personIcon;
    titleEl.textContent = 'Iniciar sesión';
    subEl.textContent = 'Salarios premium';
    btn.title = 'Inicia sesión para desbloquear los salarios';
  }
}

// Cabeceras con el token de sesión de Firebase para las funciones de /api que solo puede usar el admin
async function adminAuthHeaders(extra) {
  const h = Object.assign({}, extra || {});
  if (currentAuthUser) { try { h['Authorization'] = 'Bearer ' + await currentAuthUser.getIdToken(); } catch (e) { /* sin token: el servidor responderá 401 */ } }
  return h;
}

async function handlePremiumButtonClick() {
  if (!firebaseAuth) { showToast('Cargando el acceso premium, prueba en un segundo…'); return; }
  if (currentAuthUser) {
    if (isAdmin()) {
      if (!confirm(`Sesión de admin iniciada como ${currentAuthUser.email}. ¿Cerrar sesión?`)) return;
      await window._premiumSignOut();
      showToast('Sesión cerrada');
    } else if (isPremiumFlag) {
      if (!confirm(`Sesión iniciada como ${currentAuthUser.email} (premium). ¿Cerrar sesión?`)) return;
      await window._premiumSignOut();
      showToast('Sesión cerrada');
    } else {
      // Sesión sin acceso premium: antes este botón solo avisaba y no dejaba salir, así que no se podía cambiar de cuenta
      if (confirm(`${currentAuthUser.email} no tiene acceso premium.\n\nAceptar → cerrar sesión para entrar con otra cuenta.\nCancelar → ver cómo pedir acceso.`)) {
        await window._premiumSignOut();
        showToast('Sesión cerrada');
      } else {
        await requestPremiumAccess();
      }
    }
    return;
  }
  try {
    await window._premiumSignIn();
    showToast('✓ Sesión iniciada');
  } catch (e) {
    console.error(e);
    showToast('No se pudo iniciar sesión');
  }
}

// Cuando alguien inicia sesión sin acceso premium, se le indica cómo pedirlo. (Antes intentaba registrar la solicitud en
// Firestore y mandar un correo desde la app, pero las reglas de seguridad lo deniegan —y es lo correcto: si se permitiera,
// cualquiera podría enviar correos desde tu extensión—, así que solo queda el aviso.) El admin activa el acceso creando
// el documento apremiumUsers/<email> con { activo: true } desde la consola de Firebase.
async function requestPremiumAccess() {
  if (!currentAuthUser || !currentAuthUser.email) return;
  if (radarContact()) return;
  alert(`Has iniciado sesión como ${currentAuthUser.email}, pero esa cuenta todavía no tiene acceso premium.\n\nLa activación se gestiona manualmente.`);
}

// Vuelve a pintar las vistas que puedan tener salarios visibles ahora mismo,
// para que el desbloqueo/bloqueo se note al instante sin recargar la página.
function refreshSalaryViews() {
  if(currentTab==='inicio' && !document.querySelector('.pj-page.open') && !history.state?.page) renderInicio();
  if(currentEqpTeam && document.querySelector('#eq-page.open')) renderTeamPage(currentEqpTeam);
  renderMov();
  if (currentTab === 'plantillas') renderPlantillas();
  if (currentTab === 'stats' && typeof renderChart === 'function') renderChart();
  if (currentPanelPlayer && document.getElementById('pj-page')?.classList.contains('open')) {
    renderPlayerPage(currentPanelPlayer,true);
  }
}

// Sustituye un valor de salario por un aviso de "premium" cuando el usuario
// no tiene acceso. Para usar EN LÍNEA (dentro de tablas, tarjetas, chips...).
function maskSalary(rawValue) {
  if (!rawValue) return rawValue;
  if (isPremiumUser()) return rawValue;
  return `<span class="salary-locked" onclick="handlePremiumButtonClick()" title="Solo para usuarios premium — clic para desbloquear">🔒 Premium</span>`;
}

// Bloque grande para sustituir una sección/gráfico ENTERO dedicado a
// salarios (p.ej. la pestaña "Inversión salarial" en Datos).
function salaryGateHtml(mensaje) {
  return `<div class="salary-gate">
    <div class="salary-gate-icon">🔒</div>
    <div class="salary-gate-title">${mensaje || 'Esta sección es solo para usuarios premium'}</div>
    <div style="font-size:13px;line-height:1.55">Consulta la evolución salarial de cada jugador, el gasto de los clubes y los rankings de inversión donde haya datos.</div>
    <button class="salary-gate-btn" onclick="currentAuthUser ? requestPremiumAccess() : handlePremiumButtonClick()">${currentAuthUser?'Consultar acceso Premium':'Iniciar sesión para ver mi acceso'}</button>
  </div>`;
}

// === 3. REESCRIBIR loadData (Carga inicial offline rápida) ===
function loadData() {
  const storedRumors = localStorage.getItem('em_rumors');
  const storedMovements = localStorage.getItem('em_movements');
  const storedRosters = localStorage.getItem('em_rosters');
  const storedCustomTeams = localStorage.getItem('em_custom_teams');
  const storedHiddenDefaultTeams = localStorage.getItem('em_hidden_default_teams');
  const storedTeamComps = localStorage.getItem('em_team_comps');
  const storedCustomComps = localStorage.getItem('em_custom_comps');
  const storedTeamLogos = localStorage.getItem('em_team_logos');
  const storedCompLogos = localStorage.getItem('em_comp_logos');
  const storedCompLogoHistory = localStorage.getItem('em_comp_logo_history');
  const storedCompLabelOverrides = localStorage.getItem('em_comp_label_overrides');
  const storedCompDissolution = localStorage.getItem('em_comp_dissolution');
  const storedPlayerInfo = localStorage.getItem('em_player_info');
  const storedTeamCompHistory = localStorage.getItem('em_team_comp_history');
  const storedTeamLogoHistory = localStorage.getItem('em_team_logo_history');
  const storedTeamInfo = localStorage.getItem('em_team_info');
  const storedTeamAliases = localStorage.getItem('em_team_aliases');
  const storedEuroleagueRenames = localStorage.getItem('em_euroleague_renames');
  const storedTeamAssociates = localStorage.getItem('em_team_associates');

  if(storedRumors) rumors = JSON.parse(storedRumors);
  else rumors = JSON.parse(JSON.stringify(RUMORS_INITIAL));
  try { rumorsResolved = JSON.parse(localStorage.getItem('em_rumors_resolved') || '[]') || []; } catch (e) { rumorsResolved = []; }

  if(storedMovements) movements = JSON.parse(storedMovements);
  else movements = JSON.parse(JSON.stringify(MOVEMENTS_INITIAL));

  if(storedRosters) ROSTERS = JSON.parse(storedRosters);
  else ROSTERS = JSON.parse(JSON.stringify(ROSTERS_INITIAL));

  if(storedCustomTeams) {
    CUSTOM_TEAMS = JSON.parse(storedCustomTeams);
    cleanOldBugs();
  }

  if(storedHiddenDefaultTeams) {
    HIDDEN_DEFAULT_TEAMS = JSON.parse(storedHiddenDefaultTeams);
  }

  if(storedTeamAliases) {
    TEAM_ALIASES = JSON.parse(storedTeamAliases);
  }

  if(storedEuroleagueRenames) {
    EUROLEAGUE_RENAMES = JSON.parse(storedEuroleagueRenames);
  }

  if(storedTeamAssociates) {
    TEAM_ASSOCIATES = JSON.parse(storedTeamAssociates);
  }

  if(storedTeamComps) {
    // Reemplazo completo, no merge: si se hiciera Object.assign sobre el objeto
    // hardcodeado por defecto, un equipo borrado/renombrado (que ya no está en
    // "saved") nunca desaparecería de verdad, porque su entrada original volvería
    // a colarse desde los valores por defecto en cada carga de página.
    TEAM_COMPETITIONS = JSON.parse(storedTeamComps);
  }

  if(storedCustomComps) {
    CUSTOM_COMPETITIONS = JSON.parse(storedCustomComps);
  }

  if(storedTeamLogos) {
    TEAM_LOGOS = JSON.parse(storedTeamLogos);
  }

  if(storedCompLogos) {
    COMPETITION_LOGOS = JSON.parse(storedCompLogos);
  }

  if(storedCompLogoHistory) {
    COMPETITION_LOGO_HISTORY = JSON.parse(storedCompLogoHistory);
  }

  if(storedCompLabelOverrides) {
    COMPETITION_LABEL_OVERRIDES = JSON.parse(storedCompLabelOverrides);
  }

  if(storedCompDissolution) {
    COMPETITION_DISSOLUTION = JSON.parse(storedCompDissolution);
  }

  if(storedPlayerInfo) {
    PLAYER_INFO = JSON.parse(storedPlayerInfo);
  }

  if(storedTeamCompHistory) {
    TEAM_COMP_HISTORY = JSON.parse(storedTeamCompHistory);
  }

  if(storedTeamLogoHistory) {
    TEAM_LOGO_HISTORY = JSON.parse(storedTeamLogoHistory);
  }

  if(storedTeamInfo) {
    TEAM_INFO = JSON.parse(storedTeamInfo);
  }

  repairEuroleagueRenamePositions();
  repairGhostDefaultTeams();

  reconcileLoanRosters();
  sortDataByDate();
}

// Auto-reparación: un equipo "de serie" (EUROLEAGUE_TEAMS) sin plantilla
// propia en ROSTERS solo puede significar que se renombró o se borró en el
// pasado. Antes, por un bug de sincronización (merge en vez de reemplazo
// completo al cargar TEAM_COMPETITIONS), esa entrada fantasma volvía a
// aparecer vacía en cada recarga o sincronización con Firebase. Aquí la
// ocultamos y limpiamos sus restos para que no vuelva a salir. Se llama
// tanto tras la carga local como tras cada sincronización con la nube, por
// si el documento en la nube todavía tiene la entrada fantasma guardada.
function repairEuroleagueRenamePositions() {
  let changed = false;
  HIDDEN_DEFAULT_TEAMS.slice().forEach(hiddenOld => {
    if (!EUROLEAGUE_TEAMS.includes(hiddenOld)) return;
    if (EUROLEAGUE_RENAMES[hiddenOld]) return; // ya migrado
    // Al renombrar, el nombre anterior se guardaba automáticamente como
    // "alias" del equipo nuevo (ver saveTeamEdit). Lo usamos para saber a
    // qué nombre actual corresponde esta plaza fija de Euroliga.
    const match = Object.keys(TEAM_ALIASES).find(canonical =>
      (TEAM_ALIASES[canonical] || []).some(a => (a.nombre || '').toLowerCase() === hiddenOld.toLowerCase())
    );
    if (match) {
      EUROLEAGUE_RENAMES[hiddenOld] = match;
      const idx = HIDDEN_DEFAULT_TEAMS.indexOf(hiddenOld);
      if (idx !== -1) HIDDEN_DEFAULT_TEAMS.splice(idx, 1);
      const cidx = CUSTOM_TEAMS.indexOf(match);
      if (cidx !== -1) CUSTOM_TEAMS.splice(cidx, 1);
      changed = true;
    }
  });
  if (changed) saveData();
}

function repairGhostDefaultTeams() {
  let didAutoRepair = false;
  EUROLEAGUE_TEAMS.forEach(t => {
    if (EUROLEAGUE_RENAMES[t]) return; // no es un fantasma: se renombró a mano y sigue teniendo plantilla bajo el nombre nuevo
    if (HIDDEN_DEFAULT_TEAMS.includes(t)) return;
    if (!ROSTERS[t]) {
      HIDDEN_DEFAULT_TEAMS.push(t);
      delete TEAM_COMPETITIONS[t];
      delete TEAM_COMP_HISTORY[t];
      delete TEAM_LOGOS[t];
      didAutoRepair = true;
    }
  });
  if (didAutoRepair) saveData();
}

// === 4. REESCRIBIR saveData (Sube los datos a la nube) ===
// Versión "debounced" de saveData: en vez de subir TODO a Firebase en cada
// tecla que se pulsa (lo cual generaba mucho lag al escribir notas, altura,
// nacionalidad, etc.), esperamos a que el usuario pare de escribir un
// momento antes de sincronizar con el SERVIDOR. El guardado en ESTE
// ORDENADOR (localStorage) ya NO espera ese margen: se hace al instante,
// en cuanto llamas a saveDataDebounced(), para que un cierre de pestaña
// justo después de escribir algo no se lleve el cambio por delante.
//
// ── POR QUÉ SE PERDÍAN DATOS ANTES (equipos, temporadas...) ──────────
// Los datos se reparten en varios documentos ("shards") de Firestore.
// Antes, en cuanto llegaba CUALQUIER actualización en tiempo real
// (onSnapshot) de un shard —incluida la version vieja de un shard que
// se había quedado a medio subir, o la que trae otra pestaña/sesión—
// se aplicaba SIEMPRE, sin comprobar si este navegador tenía cambios
// propios de ese mismo shard todavía sin confirmar en el servidor. Si tu
// última subida a Firebase fallaba (por tamaño, por red...) o se quedaba a
// medias al cerrar/recargar la página, la siguiente vez que llegaba un
// snapshot de ESE shard, se sobrescribía en memoria (y de ahí, en el
// siguiente guardado, también en el servidor) con la versión antigua,
// borrando lo añadido sin avisar.
// Ahora cada shard lleva la cuenta de si tiene cambios locales SIN
// CONFIRMAR ("sucio"), guardada también en localStorage para que
// sobreviva a un cierre/recarga de página. Mientras un shard esté
// "sucio", los snapshots que lleguen de ESE shard se ignoran (no
// sobrescriben lo que tienes escrito) hasta que consigamos subirlo con
// éxito al servidor.
const DIRTY_SHARDS_KEY = 'em_dirty_shards';
function _loadDirtyShards() {
  try { return new Set(JSON.parse(localStorage.getItem(DIRTY_SHARDS_KEY) || '[]')); }
  catch (e) { return new Set(); }
}
let _dirtyShards = _loadDirtyShards();
function _persistDirtyShards() {
  try { localStorage.setItem(DIRTY_SHARDS_KEY, JSON.stringify(Array.from(_dirtyShards))); } catch (e) {}
}
function markAllShardsDirty() {
  Object.keys(SHARD_LABELS).forEach(name => _dirtyShards.add(name));
  _persistDirtyShards();
}
function clearShardDirty(name) {
  _dirtyShards.delete(name);
  _persistDirtyShards();
}
function isShardDirty(name) {
  return _dirtyShards.has(name);
}

// Guarda SOLO en este ordenador (localStorage), de forma síncrona e
// inmediata. Es la parte que antes vivía dentro de saveData() y que
// esperaba al debounce; ahora se ejecuta nada más llamar a
// saveDataDebounced(), para no depender de que el usuario espere 700ms
// con la pestaña abierta.
// ── RENDIMIENTO: escribir en localStorage es síncrono y bloquea la página
// (con datos grandes, cada setItem de varios MB tarda decenas de ms). Antes
// se reescribían las 20 claves en CADA guardado, y dos veces por guardado.
// Ahora se serializa cada clave y solo se escribe la que ha cambiado de
// verdad desde la última vez. Además, un fallo de cuota en una clave ya no
// aborta el resto ni impide que el guardado llegue a Firebase.
const _persistedRaw = {};
function _persistKey(key, value) {
  let raw;
  try { raw = JSON.stringify(value); } catch (e) { console.warn('No se pudo serializar ' + key, e); return false; }
  if (_persistedRaw[key] === raw) return true;
  try {
    localStorage.setItem(key, raw);
    _persistedRaw[key] = raw;
    return true;
  } catch (e) {
    console.warn('No se pudo guardar "' + key + '" en este navegador (¿sin espacio?):', e);
    return false;
  }
}

// ── ARRANQUE RÁPIDO (copia local fiable) ──
// Antes la web NO pintaba nada hasta que llegaban los 4 documentos de Firebase
// (de 1 a 4 s con pantalla de carga), porque la copia local solo se actualizaba
// cuando ESTE navegador guardaba algo (es decir, los visitantes normales tenían
// una copia vieja o vacía y no se podía confiar en ella).
// Ahora, tras cada sincronización COMPLETA con Firebase, la copia local se
// refresca y se marca como fiable (EM_CACHE_OK). En la siguiente visita se
// pinta al instante desde esa copia y los datos nuevos llegan después en
// segundo plano. El marcador se retira mientras se escribe y solo se pone si
// TODAS las claves se guardaron: si el navegador no tiene espacio o se cierra
// a mitad, simplemente se vuelve al comportamiento de siempre (pantalla de
// carga hasta tener datos reales), sin riesgo de enseñar datos mezclados.
const EM_CACHE_OK = 'em_cache_ok';
const EM_CACHE_MAX_AGE = 30 * 24 * 3600 * 1000;
function allShardsSeen() { return _initialShardsLoaded.size >= Object.keys(SHARD_LABELS).length; }
function isLocalCacheFresh() {
  try {
    const t = parseInt(localStorage.getItem(EM_CACHE_OK) || '0', 10);
    return !!t && (Date.now() - t) < EM_CACHE_MAX_AGE && !!localStorage.getItem('em_movements') && !!localStorage.getItem('em_rosters');
  } catch (e) { return false; }
}
let _persistCacheTimer = null;
function schedulePersistCache() {
  clearTimeout(_persistCacheTimer);
  _persistCacheTimer = setTimeout(() => {
    const run = () => { try { persistLocalState(); } catch (e) { console.warn('No se pudo refrescar la copia local:', e); } };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 5000 }); else run();
  }, 1200);
}
function persistLocalState() {
  const canMark = allShardsSeen();
  if (canMark) { try { localStorage.removeItem(EM_CACHE_OK); } catch (e) {} }
  let ok = true;
  const P = (k, v) => { if (!_persistKey(k, v)) ok = false; };
  P('em_rumors', rumors);
  P('em_rumors_resolved', rumorsResolved);
  P('em_movements', movements);
  P('em_rosters', ROSTERS);
  P('em_custom_teams', CUSTOM_TEAMS);
  P('em_hidden_default_teams', HIDDEN_DEFAULT_TEAMS);
  P('em_team_aliases', TEAM_ALIASES);
  P('em_euroleague_renames', EUROLEAGUE_RENAMES);
  P('em_team_comps', TEAM_COMPETITIONS);
  P('em_custom_comps', CUSTOM_COMPETITIONS);
  P('em_team_logos', TEAM_LOGOS);
  P('em_comp_logos', COMPETITION_LOGOS);
  P('em_comp_logo_history', COMPETITION_LOGO_HISTORY);
  P('em_comp_label_overrides', COMPETITION_LABEL_OVERRIDES);
  P('em_comp_dissolution', COMPETITION_DISSOLUTION);
  P('em_player_info', PLAYER_INFO);
  P('em_team_comp_history', TEAM_COMP_HISTORY);
  P('em_team_logo_history', TEAM_LOGO_HISTORY);
  P('em_team_info', TEAM_INFO);
  P('em_team_associates', TEAM_ASSOCIATES);
  if (canMark && ok) { try { localStorage.setItem(EM_CACHE_OK, String(Date.now())); } catch (e) {} }
  return ok;
}

let _saveDataDebounceTimer = null;
function saveDataDebounced(delay = 700) {
  // 1. En local, YA (sin esperar): esto es lo que evita perder el cambio
  //    si cierras la pestaña en los siguientes segundos.
  persistLocalState();
  markAllShardsDirty();
  // 2. Subida a Firebase, con margen para no ir guardando en cada tecla.
  clearTimeout(_saveDataDebounceTimer);
  _saveDataDebounceTimer = setTimeout(() => { saveData(); }, delay);
}

// Nº de guardados hacia Firebase que están en marcha ahora mismo (subida al
// servidor todavía sin confirmar). Mientras sea > 0, avisamos si el usuario
// intenta cerrar o recargar la página: si lo hace demasiado pronto, esa
// subida puede quedarse a medias y perderse, y al recargar la página se
// vuelve a traer la versión ANTERIOR (la que había en el servidor antes de
// este guardado) sobrescribiendo el cambio recién hecho — dando la
// sensación de que "no se guardó nada" o "se borró lo añadido". Ahora,
// aunque eso pase, el shard se queda marcado como "sucio" (ver arriba) y
// el propio localStorage ya tiene el cambio a salvo, así que no se pierde.
let _pendingSaves = 0;
window.addEventListener('beforeunload', (e) => {
  if (_pendingSaves > 0) {
    e.preventDefault();
    e.returnValue = '';
    return '';
  }
});

// ── BARRA DE PROGRESO DE GUARDADO (solo admin) ──────────────────────────
// Cada saveData() sube varios "bloques" (shards) en paralelo a Firebase.
// Estos contadores acumulan el progreso de TODOS los guardados que estén
// en marcha ahora mismo (puede haber varios solapados si se editan varias
// cosas seguidas), para poder mostrar una única barra "X/Y bloques
// guardados" y saber con certeza cuándo ha terminado de subirse todo.
let _saveProgressTotal = 0;
let _saveProgressDone = 0;
let _saveProgressFailed = 0;
let _saveProgressHideTimer = null;

function saveProgressStart(shardCount) {
  if (typeof isAdmin !== 'function' || !isAdmin()) return;
  _saveProgressTotal += shardCount;
  renderSaveProgressUI();
}
function saveProgressTick(ok) {
  if (typeof isAdmin !== 'function' || !isAdmin()) return;
  _saveProgressDone++;
  if (!ok) _saveProgressFailed++;
  renderSaveProgressUI();
}
function renderSaveProgressUI() {
  const wrap = document.getElementById('save-progress-widget');
  if (!wrap) return;
  if (typeof isAdmin !== 'function' || !isAdmin()) { wrap.style.display = 'none'; return; }
  if (_saveProgressTotal === 0) return;

  const bar = document.getElementById('save-progress-bar');
  const label = document.getElementById('save-progress-label');
  const icon = document.getElementById('save-progress-icon');
  clearTimeout(_saveProgressHideTimer);

  wrap.style.display = 'block';
  wrap.classList.remove('save-progress-done', 'save-progress-error');
  const pct = Math.min(100, Math.round((_saveProgressDone / _saveProgressTotal) * 100));
  bar.style.width = pct + '%';

  if (_pendingSaves > 0) {
    // Aún hay guardados en marcha (puede que se haya lanzado uno nuevo
    // mientras tanto): seguimos mostrando el progreso acumulado.
    icon.textContent = '☁️';
    label.textContent = `Subiendo cambios… ${_saveProgressDone}/${_saveProgressTotal}`;
    return;
  }

  // Ya no queda ningún guardado pendiente: mostramos el resultado final
  // unos segundos y luego se oculta sola.
  if (_saveProgressFailed > 0) {
    wrap.classList.add('save-progress-error');
    icon.textContent = '⚠️';
    label.textContent = `Error al guardar ${_saveProgressFailed} de ${_saveProgressTotal} bloques`;
  } else {
    wrap.classList.add('save-progress-done');
    icon.textContent = '✅';
    label.textContent = `Todo guardado (${_saveProgressTotal}/${_saveProgressTotal})`;
  }
  _saveProgressHideTimer = setTimeout(() => {
    wrap.style.display = 'none';
    _saveProgressTotal = 0;
    _saveProgressDone = 0;
    _saveProgressFailed = 0;
  }, 2500);
}

// Número del último guardado iniciado: un guardado solo da por confirmado ("limpio") un bloque si no ha
// empezado otro más reciente mientras tanto (si no, el eco del viejo podría pisar lo nuevo).
let _saveSeq = 0;

// Red de seguridad contra la pérdida de fotos: si el servidor tiene fotos que este navegador NO tiene (3 o más),
// casi seguro es una copia vieja o a medias y no un borrado a propósito (cada borrado se sube al momento, así que
// entre dos guardados como mucho se quita 1 o 2). En ese caso se recuperan del servidor en vez de pisarlas.
async function protectPhotosFromLoss(doc, getDoc) {
  try {
    const snap = await Promise.race([
      getDoc(doc(db, 'mercado', 'shard_players')),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))
    ]);
    if (!snap.exists()) return 0;
    const remote = (snap.data() || {}).PLAYER_INFO || {};
    const lost = Object.keys(remote).filter(k => remote[k] && remote[k].foto && !(PLAYER_INFO[k] && PLAYER_INFO[k].foto));
    if (lost.length < 3) return 0;
    lost.forEach(k => {
      PLAYER_INFO[k] = Object.assign({}, remote[k], PLAYER_INFO[k] || {}, { foto: remote[k].foto });
    });
    persistLocalState();
    showToast(`🛟 Se han recuperado ${lost.length} fotos que estaban en el servidor y este navegador no tenía (evitado un borrado)`, null, 9000);
    return lost.length;
  } catch (e) {
    return 0;   // sin conexión o lento: no bloquear el guardado
  }
}

async function saveData() {
  // 1. Guardar en local como respaldo (por si esta llamada viene de otro
  // sitio que no sea saveDataDebounced, nos aseguramos igualmente).
  persistLocalState();

  // 2. Subir a Firebase si está inicializado — repartido en varios
  // documentos ("shards") en paralelo, en vez de uno solo, para no toparse
  // con el límite de 1 MiB de Firestore (ver SHARD_LABELS más arriba).
  if (isFirebaseInitialized && db) {
    // Marcar como "pendiente de confirmar" DESDE EL PRIMER MOMENTO. Antes solo lo hacía saveDataDebounced, y las
    // otras ~50 llamadas directas a saveData() (guardar fotos incluido) no: si la subida fallaba o se cortaba, el
    // bloque no estaba protegido y la siguiente carga traía la versión vieja del servidor encima de lo nuevo.
    // Solo tras la primera sincronización completa (antes, la memoria puede ser una copia local vieja).
    if (allShardsSeen()) markAllShardsDirty();
    const mySeq = ++_saveSeq;
    let uploadedOk = false;   // true solo si el servidor ha confirmado TODOS los bloques
    _writingOwnData = true;
    _pendingSaves++;
    try {
      const { doc, setDoc, getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
      await protectPhotosFromLoss(doc, getDoc);
      // Solo el admin sube datos. Se separan los salarios a la caja fuerte (ver más arriba) y los documentos públicos van sin ellos.
      let shards, vaultWarn = '';
      if (isAdmin()) {
        ensureAllStintIds();
        const plan = await planSalaryVaultWrite(buildFirestoreShards(), doc, setDoc);
        shards = plan.shards; vaultWarn = plan.warn || '';
      } else throw Error('Se requiere sesión de administrador');
      if (vaultWarn) setTimeout(() => showToast('⚠️ ' + vaultWarn, null, 10000), 600);
      const shardNames = Object.keys(shards);
      saveProgressStart(shardNames.length);
      const writeShard = (name, payload) => setDoc(doc(db, "mercado", name), payload || shards[name])
        .then(r => { saveProgressTick(true); return r; })
        .catch(e => { saveProgressTick(false); throw e; });
      let results;
      if (_careerShardsPresent) {
        results = await Promise.allSettled(shardNames.map(n => writeShard(n)));
      } else {
        // MIGRACIÓN (primer guardado tras repartir la carrera en varios documentos): se suben primero los documentos
        // de carrera y solo si TODOS salen bien se reescribe shard_players SIN la carrera. Si alguno falla, shard_players
        // se sube como antes (con la carrera dentro) para no dejar nunca el servidor sin ella.
        const isCareer = n => n.indexOf('shard_career_') === 0;
        const careerNames = shardNames.filter(isCareer), restNames = shardNames.filter(n => !isCareer(n));
        const careerRes = await Promise.allSettled(careerNames.map(n => writeShard(n)));
        const careerOk = careerRes.every(r => r.status === 'fulfilled');
        if (careerOk) _careerShardsPresent = true;
        const careerNow = {};
        careerNames.forEach(n => Object.assign(careerNow, (shards[n] && shards[n].PLAYER_CAREER_PART) || {}));   // sin salarios si se han separado
        const legacy = Object.assign({}, shards.shard_players, { PLAYER_CAREER: careerNow });
        const restRes = await Promise.allSettled(restNames.map(n => writeShard(n, (!careerOk && n === 'shard_players') ? legacy : undefined)));
        const byName = new Map();
        careerNames.forEach((n, i) => byName.set(n, careerRes[i]));
        restNames.forEach((n, i) => byName.set(n, restRes[i]));
        results = shardNames.map(n => byName.get(n));
      }
      const failed = [];
      shardNames.forEach((name, i) => {
        if (results[i].status === 'rejected') {
          failed.push({ name, result: results[i] });
        } else {
          // Este shard concreto ya está confirmado en el servidor: deja de
          // estar "sucio", así que a partir de ahora vuelve a aceptar
          // snapshots entrantes de otras sesiones para ese shard.
          if (mySeq === _saveSeq) clearShardDirty(name);
        }
      });

      if (failed.length) {
        if (allShardsSeen()) { failed.forEach(f => _dirtyShards.add(f.name)); _persistDirtyShards(); }
        // Si esto falla, ese trozo de los datos se ha quedado SOLO en local
        // (localStorage de este navegador): no ha llegado al servidor
        // compartido, así que si recargas la página se traerá la versión
        // antigua de ESE trozo y el cambio "desaparecerá". Avisamos
        // claramente, indicando cuál de los grupos de datos ha fallado (y
        // el motivo exacto de Firebase) en vez de fallar en silencio. Los
        // demás grupos que sí se hayan podido guardar quedan a salvo. Los
        // que han fallado SIGUEN marcados como "sucios" (no se limpian
        // arriba), así que quedan protegidos frente a sobrescrituras.
        failed.forEach(f => console.error(`Error guardando "${f.name}" en Firebase:`, f.result.reason));
        _writingOwnData = false;
        const first = failed[0].result.reason;
        const reason = (first && (first.code || first.message)) ? ` [${first.code || ''} ${first.message || ''}]`.trim() : '';
        const names = failed.map(f => SHARD_LABELS[f.name] || f.name).join(', ');
        showToast(`⚠️ No se ha podido guardar en el servidor: ${names}${reason}. Tus cambios están a salvo en este navegador y no se sobrescribirán; vuelve a pulsar Guardar para reintentarlo cuando puedas.`, null, 14000);
      } else {
        // Pequeño margen para que el "eco" de este mismo guardado llegue por
        // onSnapshot antes de volver a permitir repintados por snapshot.
        setTimeout(() => { _writingOwnData = false; }, 1500);
        uploadedOk = true;
      }
    } catch (err) {
      console.error('Error guardando en Firebase:', err);
      if (allShardsSeen()) markAllShardsDirty();
      _writingOwnData = false;
      const reason = (err && (err.code || err.message)) ? ` [${err.code || ''} ${err.message || ''}]`.trim() : '';
      showToast(`⚠️ No se ha podido guardar en el servidor${reason}. Tus cambios están a salvo en este navegador y no se sobrescribirán; vuelve a pulsar Guardar para reintentarlo cuando puedas.`, null, 12000);
    } finally {
      _pendingSaves--;
      // Recalculamos aquí el estado final de la barra: mientras _pendingSaves
      // seguía siendo > 0 (justo hasta esta línea), cada shard que iba
      // terminando dejaba la barra en "subiendo…"; ahora que este guardado
      // concreto ya ha terminado del todo, si no queda ningún otro guardado
      // solapado en marcha, es el momento de pasar a "✅ Todo guardado" (o al
      // aviso de error) y arrancar la cuenta atrás para ocultarla.
      renderSaveProgressUI();
    }
    scheduleLocalBackup();
    return uploadedOk;
  }
  scheduleLocalBackup();
  return false;   // sin conexión con Firebase: solo se ha guardado en este navegador
}

// ── COPIAS DE SEGURIDAD PERIÓDICAS (cada 5 minutos + en cada guardado) ──
// Ademas del guardado normal (que sobrescribe siempre las MISMAS claves de
// localStorage), guardamos aparte unas pocas "fotos" completas con fecha,
// por si algún día algo se sobrescribe mal (un shard corrupto, un fallo de
// sincronización, un despiste) y hace falta volver a una versión de hace
// unos minutos. Se guardan solo 6 (las últimas ~30 min si hay cambios cada
// 5 min) para no llenar el localStorage del navegador.
//
// FALLO DETECTADO: si algún escudo o foto se subió como archivo (en vez de
// URL), se guarda como texto base64 dentro de TEAM_LOGOS/PLAYER_INFO/etc.,
// y eso puede pesar mucho. Al guardar 6 copias completas con esas imágenes
// dentro, se llenaba la cuota de localStorage del navegador (~5-10MB) al
// cabo de pocas copias — y como el error saltaba ANTES de borrar la copia
// más vieja para hacer sitio, se quedaba atascado para siempre a partir de
// ahí (por eso se guardaban las primeras y luego dejaban de guardarse).
// Solución: 1) las imágenes en base64 no se duplican en estas copias
// (ya están a salvo en el guardado normal de todos modos, así que no hace
// falta guardarlas 6 veces más); 2) si aun así falla por cuota llena, en
// vez de rendirse, se van borrando copias antiguas una a una y
// reintentando hasta que quepa.
const BACKUP_LIST_KEY = 'em_backups_list';
const BACKUP_MAX = 6;

// Reemplaza cualquier imagen guardada como base64 (data:...) por un aviso
// corto, dejando intactas las URLs normales (http/https), que ya son
// ligeras de por sí. No se pierde nada de verdad: la imagen original sigue
// guardada tal cual en el guardado normal (localStorage + Firebase); esto
// solo evita duplicarla 6 veces más en las copias de seguridad periódicas.
function stripBase64ForBackup(value) {
  if (typeof value === 'string') {
    return value.startsWith('data:') ? '[imagen local — ver guardado normal]' : value;
  }
  if (Array.isArray(value)) return value.map(stripBase64ForBackup);
  if (value && typeof value === 'object') {
    const out = {};
    for (const k in value) out[k] = stripBase64ForBackup(value[k]);
    return out;
  }
  return value;
}

// ── RENDIMIENTO: la copia de seguridad serializa TODOS los datos (recorrido
// recursivo + JSON.stringify de varios MB + escritura en localStorage) y antes
// se hacía a la vez que CADA guardado, y además por un temporizador cada 5 min
// en un momento cualquiera: eran los "tirones" de la web. Ahora:
//   · se ejecuta cuando el navegador está libre (requestIdleCallback), no
//     mientras escribes o navegas;
//   · como mucho una cada BACKUP_MIN_GAP_MS (varios guardados seguidos = 1 copia);
//   · si los datos no han cambiado desde la última copia, no se hace ninguna.
const BACKUP_MIN_GAP_MS = 2 * 60 * 1000;
let _lastBackupAt = 0;
let _lastBackupPayload = null;
let _backupScheduled = false;
function scheduleLocalBackup(force) {
  if (_backupScheduled) return;
  const wait = force ? 0 : Math.max(0, BACKUP_MIN_GAP_MS - (Date.now() - _lastBackupAt));
  _backupScheduled = true;
  setTimeout(() => {
    const run = () => { _backupScheduled = false; saveLocalBackupSnapshot(); };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 15000 });
    else setTimeout(run, 0);
  }, wait);
}

function saveLocalBackupSnapshot() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem(BACKUP_LIST_KEY) || '[]'); } catch (e) { list = []; }

  let payload;
  try {
    const snapshot = {
      rumors, rumorsResolved, movements, ROSTERS, CUSTOM_TEAMS, HIDDEN_DEFAULT_TEAMS,
      TEAM_ALIASES, EUROLEAGUE_RENAMES, TEAM_COMPETITIONS, CUSTOM_COMPETITIONS,
      TEAM_LOGOS, COMPETITION_LOGOS, COMPETITION_LOGO_HISTORY, COMPETITION_LABEL_OVERRIDES, COMPETITION_DISSOLUTION, PLAYER_INFO,
      TEAM_COMP_HISTORY, TEAM_LOGO_HISTORY, TEAM_INFO, TEAM_ASSOCIATES
    };
    payload = JSON.stringify(stripBase64ForBackup(snapshot));
  } catch (e) {
    console.warn('No se ha podido preparar la copia de seguridad periódica:', e);
    return;
  }
  if (payload === _lastBackupPayload) { _lastBackupAt = Date.now(); return; } // sin cambios: no duplicar

  const ts = Date.now();
  const key = `em_backup_${ts}`;

  // Intenta guardar; si el navegador dice que ya no queda sitio, en vez de
  // rendirse borra la copia MÁS ANTIGUA que tengamos y lo vuelve a
  // intentar, hasta que quepa o no queden copias que liberar.
  let saved = false;
  while (!saved) {
    try {
      localStorage.setItem(key, payload);
      saved = true;
    } catch (e) {
      if (!list.length) {
        console.warn('No se ha podido guardar la copia de seguridad periódica (sin espacio en este navegador y sin copias antiguas que liberar):', e);
        return;
      }
      const old = list.shift();
      localStorage.removeItem(old.key);
    }
  }

  _lastBackupPayload = payload;
  _lastBackupAt = Date.now();
  list.push({ ts, key });
  while (list.length > BACKUP_MAX) {
    const old = list.shift();
    localStorage.removeItem(old.key);
  }
  try {
    localStorage.setItem(BACKUP_LIST_KEY, JSON.stringify(list));
  } catch (e) {
    console.warn('No se ha podido actualizar la lista de copias de seguridad:', e);
  }
}
// Repasa una vez si quedan copias de seguridad "huérfanas" en localStorage
// (claves em_backup_... que ya no están en la lista, por ejemplo restos de
// una versión anterior con el fallo de guardado descrito arriba) y las
// borra, para recuperar el espacio que estaban ocupando sin necesidad.
function cleanupOrphanedBackups() {
  try {
    const list = JSON.parse(localStorage.getItem(BACKUP_LIST_KEY) || '[]');
    const validKeys = new Set(list.map(b => b.key));
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('em_backup_') && !validKeys.has(k)) {
        localStorage.removeItem(k);
      }
    }
  } catch (e) {
    console.warn('No se pudo comprobar si había copias de seguridad huérfanas:', e);
  }
}
function getLocalBackupList() {
  try { return JSON.parse(localStorage.getItem(BACKUP_LIST_KEY) || '[]').sort((a, b) => b.ts - a.ts); }
  catch (e) { return []; }
}
function renderBackupsList() {
  const el = document.getElementById('admin-backups-list');
  if (!el) return;
  const list = getLocalBackupList();
  if (!list.length) {
    el.innerHTML = '<p style="font-size:12px;">Todavía no hay copias guardadas en este navegador.</p>';
    return;
  }
  el.innerHTML = list.map(b => {
    const d = new Date(b.ts);
    const fecha = d.toLocaleString('es-ES');
    return `<div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:8px 0; border-bottom:1px solid var(--border);">
      <span>${fecha}</span>
      <button class="btn-secondary" style="border-color: var(--c-red); color: var(--c-red); font-size:12px; padding:4px 10px;" onclick="restoreLocalBackup('${b.key}','${fecha}')">Restaurar esta copia</button>
    </div>`;
  }).join('');
}
function restoreLocalBackup(key, fecha) {
  if (!confirm(`¿Restaurar la copia de las ${fecha}? Esto reemplazará TODOS los equipos, temporadas, rumores y plantillas actuales por los de esa copia, y lo subirá al servidor. Esta acción no se puede deshacer.`)) return;
  let snap;
  try { snap = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { snap = null; }
  if (!snap) { showToast('No se ha podido leer esa copia de seguridad.'); return; }
  if (snap.rumors) rumors = snap.rumors;
  if (snap.rumorsResolved) rumorsResolved = snap.rumorsResolved;
  if (snap.movements) movements = snap.movements;
  if (snap.ROSTERS) ROSTERS = snap.ROSTERS;
  if (snap.CUSTOM_TEAMS) CUSTOM_TEAMS = snap.CUSTOM_TEAMS;
  if (snap.HIDDEN_DEFAULT_TEAMS) HIDDEN_DEFAULT_TEAMS = snap.HIDDEN_DEFAULT_TEAMS;
  if (snap.TEAM_ALIASES) TEAM_ALIASES = snap.TEAM_ALIASES;
  if (snap.EUROLEAGUE_RENAMES) EUROLEAGUE_RENAMES = snap.EUROLEAGUE_RENAMES;
  if (snap.TEAM_COMPETITIONS) TEAM_COMPETITIONS = snap.TEAM_COMPETITIONS;
  if (snap.CUSTOM_COMPETITIONS) CUSTOM_COMPETITIONS = snap.CUSTOM_COMPETITIONS;
  if (snap.TEAM_LOGOS) TEAM_LOGOS = snap.TEAM_LOGOS;
  if (snap.COMPETITION_LOGOS) COMPETITION_LOGOS = snap.COMPETITION_LOGOS;
  if (snap.COMPETITION_LOGO_HISTORY) COMPETITION_LOGO_HISTORY = snap.COMPETITION_LOGO_HISTORY;
  if (snap.COMPETITION_LABEL_OVERRIDES) COMPETITION_LABEL_OVERRIDES = snap.COMPETITION_LABEL_OVERRIDES;
  if (snap.COMPETITION_DISSOLUTION) COMPETITION_DISSOLUTION = snap.COMPETITION_DISSOLUTION;
  if (snap.PLAYER_INFO) PLAYER_INFO = snap.PLAYER_INFO;
  if (snap.TEAM_COMP_HISTORY) TEAM_COMP_HISTORY = snap.TEAM_COMP_HISTORY;
  if (snap.TEAM_LOGO_HISTORY) TEAM_LOGO_HISTORY = snap.TEAM_LOGO_HISTORY;
  if (snap.TEAM_INFO) TEAM_INFO = snap.TEAM_INFO;
  if (snap.TEAM_ASSOCIATES) TEAM_ASSOCIATES = snap.TEAM_ASSOCIATES;
  markAllShardsDirty();
  persistLocalState();
  saveData();
  updateTeamLists();
  updateStats();
  renderInicio();
  renderRumores();
  renderMov();
  renderPlantillas();
  showToast('✅ Copia restaurada y subida al servidor.');
}
// Copia de seguridad automática cada 5 minutos, además de la que ya se
// hace en cada guardado normal — así hay una foto reciente aunque hayas
// pasado un buen rato sin tocar nada que dispare un guardado.
setInterval(() => scheduleLocalBackup(), 5 * 60 * 1000);

// ── RENDIMIENTO: versiones "debounced" de los renders que se disparan
//    al escribir en un buscador. Evitan repintar listas enteras (a
//    veces cientos de tarjetas/filas) en cada pulsación de tecla, que
//    era la causa principal de que la página se notara "trabada" al
//    escribir rápido, sobre todo con otras apps (p.ej. un vídeo)
//    compitiendo por CPU. ──
const debouncedRenderGlobalSearch = debounce(() => renderGlobalSearch());
const debouncedRenderRumores = debounce(() => renderRumores());
const debouncedRenderMov = debounce(() => renderMov());
const debouncedRenderPlantillas = debounce(() => renderPlantillas());
const debouncedRenderPartidosView = debounce(() => renderPartidosView());
const debouncedRenderAgentes = debounce(() => renderAgentes());
const debouncedRenderLigas = debounce(() => renderLigas());
const debouncedRenderAdminTrophyReview = debounce(() => renderAdminTrophyReview());
const debouncedRenderAdminCompetitions = debounce(() => renderAdminCompetitions());

// === 5. ACTUALIZAR init ===
async function init(){
  // El admin ya NO se activa por URL (era inseguro: la "contraseña" estaba
  // escrita en el código público). Ahora se activa solo al iniciar sesión
  // con una cuenta de Google reconocida como admin por las reglas (ver más arriba,
  // junto a initPremiumAuth), con el botón de "Iniciar sesión" de arriba.
  // RENDIMIENTO: arrancamos YA la descarga/inicialización de Firebase
  // (sin esperarla). El trabajo local de abajo es síncrono y termina antes
  // de que Firebase responda, así que el orden de los datos no cambia,
  // pero la red ya está trabajando mientras pintamos lo guardado en local.
  const firebaseReady = initFirebase();
  updatePremiumButton();
  loadData(); // Carga rápida local primero
  cleanupOrphanedBackups(); // Libera espacio de copias de seguridad huérfanas de versiones anteriores
  reconcileMovements();
  initTheme();
  updateTeamLists();
  populateAllPlayerList();
  updateStats();
  // Visitas repetidas: si la copia local es FIABLE (se refrescó al terminar la
  // última sincronización completa, ver isLocalCacheFresh), se pinta ya, sin
  // esperar a Firebase, y los datos nuevos llegan después en segundo plano.
  // Con un enlace directo a una ficha (#/jugador/...) o sin copia fiable se
  // mantiene lo de siempre: pantalla de carga hasta tener los datos reales,
  // para no enseñar datos antiguos ni abrir una ficha con ellos.
  const _hasDeepLink = !!parseRoute() || location.hash.startsWith('#partido-');
  if (isLocalCacheFresh()) {
    try {
      runSnapshotRepaint();
      if (_hasDeepLink) router();
      _paintedFromCache = true;
      hideBootLoader();
    } catch (e) { console.error('Error pintando desde la copia local:', e); _paintedFromCache = false; }
  }

  // Esperar a que Firebase termine de conectar (ya estaba arrancado arriba).
  // Si falla (sin conexión, bloqueado...), mostramos lo que haya en local
  // para no dejar al usuario mirando la pantalla de carga.
  try {
    await firebaseReady;
  } catch (e) {
    console.error('No se pudo conectar con Firebase:', e);
    maybeFirstFullRepaint(true);
  }
}

function updateTeamLists() {
  const dl = document.getElementById('team-list');
  if(dl) {
    const allNames = new Set(getAllTeams());
    Object.values(TEAM_ALIASES).forEach(aliases => (aliases || []).forEach(a => { if (a.nombre) allNames.add(a.nombre); }));
    setHtmlIfChanged(dl, Array.from(allNames).map(t => `<option value="${t}">`).join(''));
  }
  
  ['fr-equipo'].forEach(id => {
    const el = document.getElementById(id);
    if(!el) return;
    const val = el.value;
    
    let html = `<option value="">Todos los equipos</option>`;
    html += `<optgroup label="Euroliga (y principales)">`;
    html += EUROLEAGUE_TEAMS.filter(t => !HIDDEN_DEFAULT_TEAMS.includes(t)).map(t => EUROLEAGUE_RENAMES[t] || t).map(t => `<option value="${t}">${t}</option>`).join('');
    html += `</optgroup>`;
    
    if(CUSTOM_TEAMS.length > 0) {
      html += `<optgroup label="Otros Equipos (Añadidos)">`;
      html += CUSTOM_TEAMS.map(t => `<option value="${t}">${t}</option>`).join('');
      html += `</optgroup>`;
    }
    
    if (setHtmlIfChanged(el, html)) el.value = val;
  });
  if (typeof renderQuickCompSelects === 'function') renderQuickCompSelects();
  populateFpTemporadaSelect();
  if (typeof refreshNacionalidadList === 'function') refreshNacionalidadList();
  if (typeof populateStatsLigaSelect === 'function') populateStatsLigaSelect();
}

// ── PLANTILLA HISTÓRICA POR TEMPORADA (a partir del historial de cada jugador) ──
function populateFpTemporadaSelect() {
  const sel = document.getElementById('fp-temporada');
  if (!sel) return;
  const cur = sel.value;

  const years = new Set();
  const careerData = getCareerData();
  Object.values(careerData).forEach(stints => {
    (stints || []).forEach(s => {
      if (s.from) years.add(s.from);
      if (s.to) years.add(s.to);
    });
  });
  const thisYear = new Date().getFullYear();
  for (let y = thisYear - 1; y <= thisYear + 1; y++) years.add(y);

  const sorted = Array.from(years).filter(y => y && !isNaN(y)).sort((a, b) => b - a);
  const _fpHtml = `<option value="">Temporada actual</option>` +
    sorted.map(y => `<option value="${y}">Temporada ${seasonEndYearToLabel(y)}</option>`).join('');
  if (!setHtmlIfChanged(sel, _fpHtml)) return;

  if (cur && sorted.map(String).includes(cur)) sel.value = cur;
}

// Reconstruye quién jugaba en un equipo durante una temporada concreta,
// usando el historial de etapas (carrera) que se guarda desde el panel de
// cada jugador. "year" es el año de FIN de la temporada (ej. 2025 = temp. 2024-25).
// Calcula, para las etapas de UN jugador, el rango de años en el que cada
// una estuvo realmente vigente. Si una etapa no tiene "Hasta" relleno, en
// vez de considerarla abierta para siempre (lo cual la hacía aparecer a la
// vez en su equipo viejo y en el nuevo), la cerramos justo donde empieza
// la siguiente etapa cronológica del mismo jugador.
// OJO: esto NO impide que un jugador tenga varias etapas que se solapen a
// propósito en el mismo año (p.ej. un contrato "two-way" NBA/G-League, en
// dos o tres equipos la misma temporada). Eso es intencional: getHistoricalRoster
// usa este resultado para mostrar al jugador en la plantilla histórica de
// CADA equipo en el que de verdad jugó ese año, no solo en uno.
function resolveStintTimeline(stints) {
  const withTeam = (stints || []).filter(s => s.team);
  const sorted = [...withTeam].sort((a, b) => (a.from || 0) - (b.from || 0));
  return sorted.map((s, i) => {
    const effectiveFrom = s.from || 1990;
    let effectiveTo = s.to || null;
    if (!effectiveTo) {
      const next = sorted[i + 1];
      effectiveTo = (next && next.from) ? Math.max(next.from - 1, effectiveFrom) : 9999;
    }
    return { ...s, effectiveFrom, effectiveTo };
  });
}

// Traduce el rango "effectiveFrom–effectiveTo" (años de fichaje/salida) de una
// etapa al rango de TEMPORADAS (año de fin de temporada) que realmente cubre.
// effectiveFrom es el verano en el que el jugador FICHA por el equipo, así que
// su primera temporada completa ahí es la que TERMINA al año siguiente (p.ej.
// llega en 2019 → su primera temporada es la 2019-20, año de fin 2020), no la
// que ya estaba en marcha cuando fichó. Por eso el rango de temporadas empieza
// en effectiveFrom + 1, no en effectiveFrom.
// Excepción: etapas de un único año suelto (effectiveFrom === effectiveTo, p.ej.
// pegar solo el año de una etapa muy breve sin más detalle) siguen contando
// para esa única temporada, para no hacer desaparecer esos casos.
function stintSeasonRange(effectiveFrom, effectiveTo) {
  const start = effectiveTo > effectiveFrom ? effectiveFrom + 1 : effectiveFrom;
  return { start, end: effectiveTo };
}

// RENDIMIENTO: antes, getHistoricalRoster() releía y parseaba TODO el
// historial de carreras (JSON.parse de localStorage) y recorría a TODOS los
// jugadores una vez por CADA equipo. Al cambiar de temporada en Plantillas
// eso se repetía cientos de veces seguidas (equipos x jugadores) y en el
// móvil bloqueaba la página entera. Ahora se construye UNA sola vez un índice
// "equipo -> plantilla de esa temporada" recorriendo a los jugadores una única
// vez, y luego cada equipo solo hace una consulta directa. La lógica de qué
// jugador cuenta en qué equipo es exactamente la misma que antes.
function buildHistoricalRosterIndex(year) {
  const careerData = getCareerData();
  const index = new Map();

  Object.entries(careerData).forEach(([key, stints]) => {
    if (!stints || !stints.length) return;
    const timeline = resolveStintTimeline(stints);

    // Etapas que cubren el año, agrupadas por equipo (nombre normalizado).
    // Un jugador con etapas solapadas (p.ej. two-way NBA/G-League) aparece en
    // la plantilla de CADA equipo en el que jugó esa temporada.
    const byTeam = new Map();
    timeline.forEach(s => {
      const { start, end } = stintSeasonRange(s.effectiveFrom, s.effectiveTo);
      if (year < start || year > end) return;
      const tk = normText(s.team).trim();
      if (!byTeam.has(tk)) byTeam.set(tk, []);
      byTeam.get(tk).push(s);
    });

    byTeam.forEach((matches, tk) => {
      // Si hay más de una etapa del MISMO equipo que cubre el año
      // (duplicados, correcciones a medias...), nos quedamos con la más
      // reciente para no duplicar al jugador en la misma plantilla.
      const active = matches.sort((a, b) => b.effectiveFrom - a.effectiveFrom)[0];

      let salario = null;
      if (active.salarios) {
        salario = active.salarios[year] || active.salarios[String(year)] || active.salarios[`${year - 1}-${year}`] || active.salarios[`${year - 1}/${year}`] || active.salarios['General'] || null;
      } else if (active.salario) {
        salario = active.salario;
      }

      if (!index.has(tk)) index.set(tk, []);
      index.get(tk).push({
        n: active.playerName || key,
        c: active.contrato || '—',
        comp: active.comp || '',
        vinculo: active.vinculo || '',
        salario,
        isCoach: (active.contrato && active.contrato.startsWith('DT')) || active.rol === 'Entrenador'
      });
    });
  });

  index.forEach(list => list.sort((a, b) => a.n.localeCompare(b.n)));
  return index;
}

// "index" es opcional: si se está pintando muchos equipos seguidos (Plantillas),
// se le pasa el índice ya construido para no recalcularlo por cada equipo.
function getHistoricalRoster(team, year, index) {
  const idx = index || buildHistoricalRosterIndex(year);
  return (idx.get(normText(team).trim()) || []).slice();
}

// Quita a un jugador de la plantilla histórica de UN equipo en UNA temporada
// concreta, editando (recortando o partiendo en dos) la etapa de su carrera
// que le hace aparecer ahí, sin tocar el resto de su trayectoria. Se llama
// desde el botón 🗑 de cada jugador en la vista histórica de Plantillas.
function removePlayerFromSeasonRoster(playerName, team, year) {
  const seasonLabel = seasonEndYearToLabel(year);
  if (!confirm(`¿Quitar a ${playerName} de la plantilla de ${team} en la temporada ${seasonLabel}?\n\nSe ajustará automáticamente su etapa de carrera correspondiente (recortándola o partiéndola en dos si hace falta), sin tocar el resto de su trayectoria.`)) return;

  const data = getCareerData();
  const key = playerName.toLowerCase();
  const stints = data[key];
  if (!stints || !stints.length) { showToast('No se ha encontrado el historial de este jugador.'); return; }

  const timeline = resolveStintTimeline(stints);
  // Etapas de ESTE jugador que, para ESTE equipo, cubren la TEMPORADA (no el
  // año de fichaje) que se quiere quitar — misma lógica que getHistoricalRoster.
  const matches = timeline.filter(s => {
    if (normText(s.team).trim() !== normText(team).trim()) return false;
    const { start, end } = stintSeasonRange(s.effectiveFrom, s.effectiveTo);
    return year >= start && year <= end;
  });
  if (!matches.length) { showToast('No se ha encontrado esa etapa para esa temporada.'); return; }

  let changed = false;
  matches.forEach(m => {
    const idx = stints.findIndex(s => s.id === m.id);
    if (idx === -1) return;
    const stint = stints[idx];
    const { start, end } = stintSeasonRange(m.effectiveFrom, m.effectiveTo);

    if (start === end) {
      // La etapa cubre solo esta temporada: se elimina entera.
      stints.splice(idx, 1);
    } else if (year === start) {
      // Es la primera temporada del rango: recortamos el inicio (el jugador
      // pasa a "fichar" el año en que empieza la siguiente temporada).
      stint.from = year;
    } else if (year === end) {
      // Es la última temporada del rango: recortamos el final un año.
      stint.to = year - 1;
    } else if (start < year && year < end) {
      // La temporada está en MITAD del rango: hay que partir la etapa en
      // dos, conservando el mismo equipo/contrato/situación a ambos lados.
      const newStint = { ...stint, id: 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8), from: year, to: stint.to };
      stint.to = year - 1;
      stints.push(newStint);
      insertStintChronologically(stints, newStint);
    } else {
      return; // no debería pasar
    }
    changed = true;
  });

  if (!changed) { showToast('No se ha podido ajustar esa etapa.'); return; }

  saveCareerData(data);
  saveData();
  renderPlantillas();
  showToast(`✅ ${playerName} ya no aparece en ${team} en la temporada ${seasonLabel}`);
}

function addNewTeams(inputStr) {
  if(!inputStr || inputStr === '—') return;
  // AHORA SOLO SEPARAMOS POR COMA, para evitar que parta cosas como NBA/Otro
  const parts = inputStr.split(',').map(t => t.trim()).filter(t => t);
  let added = false;
  parts.forEach(p => {
    if(p && !isNonTeam(p) && !isEuroleagueTeam(p) && !CUSTOM_TEAMS.includes(p)) {
      CUSTOM_TEAMS.push(p);
      added = true;
    }
  });
  if(added) {
    CUSTOM_TEAMS.sort(); 
    updateTeamLists();
    saveData();
  }
}

// Detecta pares Baja+Alta del mismo jugador y mismo equipo de origen.
// Caso típico: usuario añade primero "Baja de Besiktas" (sin destino) y luego
// "Alta de Besiktas → Trabzonspor". Son el mismo hecho; se fusionan en una
// sola baja enriquecida con el destino real, y el Alta queda cancelada.
function reconcileMovements() {
  _latestMovementCache = { key: null, map: null }; // los movimientos pueden haberse editado sin cambiar su nº: no reutilizar el índice anterior
  // Añadimos m.emparejada = false de base
  movements.forEach(m => { m.cancelado = false; m.compensada = false; m.emparejada = false; delete m.destinoReal; });

  const byPlayer = {};
  movements.forEach(m => {
    const key = m.jugador.trim().toLowerCase();
    if (!byPlayer[key]) byPlayer[key] = [];
    byPlayer[key].push(m);
  });

  Object.values(byPlayer).forEach(movs => {
    movs.forEach(baja => {
      if (baja.tipo !== 'Baja' || !baja.origen || baja.origen === '—') return;
      const equipoBaja = baja.origen.trim().toLowerCase();

      movs.forEach(alta => {
        if (alta.tipo !== 'Alta') return;
        if (alta.cancelado || baja.cancelado) return;

        const equipoAltaOrigen = (alta.origen || '').trim().toLowerCase();
        if (equipoAltaOrigen !== equipoBaja) return;

        // ¡MAGIA!: Es un par. Marcamos el alta para saber que ya tiene una baja asociada
        alta.emparejada = true;

        const bajaDestino = (baja.destino || '').trim();
        const bajaTieneDestino = bajaDestino && bajaDestino !== '—';

        if (!bajaTieneDestino) {
          const destinoReal = (alta.destino || '').trim();
          if (destinoReal && destinoReal !== '—') {
            baja.destinoReal = destinoReal;
          }
          baja.compensada = true;
        }
      });
    });
  });
}

// Devuelve solo movimientos que cuentan estadísticamente.
// Bajas compensadas CON destinoReal son bajas enriquecidas con el destino del Alta asociado → cuentan.
// Bajas compensadas SIN destinoReal son casos donde el Alta ya tenía destino propio → no duplicar.
function activeMovements() {
  return movements.filter(m => {
    if (m.cancelado) return false;
    if (m.compensada && !m.destinoReal) return false;
    return true;
  });
}



function updateStats(){
  const s=document.getElementById('stats-row');
  const active=activeMovements();
  const altas=active.filter(m=>m.tipo==='Alta').length;
  const bajas=active.filter(m=>m.tipo==='Baja').length;
  const renov=active.filter(m=>m.tipo==='Renovación'||m.tipo==='Traspaso'||m.tipo==='Cesión'||m.tipo==='Retorno cesión').length;
  s.innerHTML=`
    <div class="sc sc-accent-green"><div class="sc-n" style="color:var(--c-green)">${altas}</div><div class="sc-l">Altas Oficiales</div></div>
    <div class="sc sc-accent-red"><div class="sc-n" style="color:var(--c-red)">${bajas}</div><div class="sc-l">Bajas Oficiales</div></div>
    <div class="sc sc-accent-blue"><div class="sc-n" style="color:var(--c-blue)">${renov}</div><div class="sc-l">Renov. / Traspasos</div></div>
    <div class="sc sc-accent-amber"><div class="sc-n" style="color:var(--c-amber)">${rumors.length}</div><div class="sc-l">Rumores Activos</div></div>
  `;
}

function getStarMovements() {
  return activeMovements().filter(m => {
    // 1. Si tú como admin lo forzaste manualmente
    if (m.estrella) return true;
    
    // 2. Lógica Automática: Traspasos o Altas entre élites
    if (m.tipo !== 'Alta' && m.tipo !== 'Traspaso') return false;
    if (!m.destino || m.destino === '—') return false;

    const destinos = m.destino.split(',').map(x=>x.trim());
    const origenes = (m.origen || '').split(',').map(x=>x.trim());

    const destIsEL = destinos.some(d => isEuroleagueTeam(d));
    const origIsEL = origenes.some(o => isEuroleagueTeam(o) || o.includes('NBA'));

    // Es estrella si viene de Euroliga/NBA y va a Euroliga
    return destIsEL && origIsEL;
  }).slice(0, 8); // Hasta 8 fichajes estrella en el carrusel
}

// ── RENDER PESTAÑA INICIO ─────────────────────────────────────
function renderInicio() {
  const limit = 5;
  const ini = s => s.split(' ').slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
  const activeMovs = activeMovements();

  const updatedEl = document.getElementById('inicio-updated');
  if (updatedEl) updatedEl.textContent = `${activeMovs.length} movimientos · ${rumors.length} rumores activos`;

  // Últimos partidos importados (no bloquea el resto del render: es una
  // consulta aparte a Firestore). Apartado "Partidos" aún en desarrollo:
  // de momento solo se carga/muestra para el admin.
  if (isAdmin()) loadLatestMatches();

  // NUEVO: Renderizar Movimientos Estrella
  const starMovs = getStarMovements();
  const starContainer = document.getElementById('inicio-estrella');
  if(starContainer) {
    if(starMovs.length > 0) {
      const buildStarCard = m => `
        <div class="estrella-card" onclick="showPlayerPage('${m.jugador.replace(/'/g, "\\'")}')">
          <div style="position:absolute; right:-15px; top:-15px; font-size:80px; opacity:0.05; pointer-events:none;">⭐</div>
          <div style="display:flex; align-items:center; gap:16px; flex:1; min-width:0;">
            <div style="transform: scale(1.4); margin-left: 6px; margin-right: 6px;">
               ${playerAvatarHtml(m.jugador, ini(m.jugador))}
            </div>
            <div style="flex:1; min-width:0;">
               <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:8px;">
                 <div style="font-size:18px; font-weight:800; color:var(--text-main); line-height:1.2;">${m.jugador}</div>
                 ${m.fecha ? `<span style="font-size:11px; font-weight:600; color:var(--text-sub); white-space:nowrap; flex-shrink:0; margin-top:3px;">📅 ${formatDisplayDate(m.fecha)}</span>` : ''}
               </div>
               <div style="display:flex; align-items:center; gap:6px; font-size:13px; color:var(--text-sub); margin-top:4px; flex-wrap:wrap;">
                 ${teamLogosMultiHtml(m.origen, 'sm')} <span>${teamNameDisplay(m.origen)}</span>
                 <span style="color:var(--brand-purple); font-weight:700;">➔</span>
                 ${teamLogosMultiHtml(m.destino, 'sm')} <span style="font-weight:700; color:var(--text-main);">${m.destino}</span>
               </div>
            </div>
          </div>
          ${m.salario ? `<div style="font-size:15px; font-weight:800; color:var(--c-green); background:var(--bg-card); padding:6px 12px; border-radius:8px; box-shadow:var(--shadow-sm); align-self:center; white-space:nowrap;">${maskSalary(m.salario)}</div>` : ''}
        </div>
      `;
      // Para que el carrusel se desplace en bucle sin cortes, duplicamos las
      // tarjetas: cuando la animación llega a la mitad del recorrido (donde
      // empieza la copia), se reinicia de forma invisible al usuario.
      const starHtml = starMovs.map(buildStarCard).join('') + starMovs.map(buildStarCard).join('');

      starContainer.innerHTML = `
        <div class="dash-widget-title" style="font-size:13px; color:var(--c-amber); display:flex; align-items:center; gap:6px; margin-bottom:10px;">
          <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path></svg>
          ÚLTIMA HORA EUROLIGA
        </div>
        <div class="estrella-ticker-wrap">
          <div class="estrella-ticker-track" style="--estrella-count:${starMovs.length};">
            ${starHtml}
          </div>
        </div>
      `;
    } else {
      starContainer.innerHTML = '';
    }
  }

  // 1. Rumores más recientes
  const recRumors = rumors.slice(0, limit);
  const rHtml = recRumors.map(r => {
    const safeName = r.jugador.replace(/'/g, "\\'");
    return `
    <div class="podio-row" style="cursor:pointer; padding: 10px;" onclick="viewRumor(${r.id})">
      ${playerAvatarHtml(r.jugador, ini(r.jugador))}
      <div style="flex:1; min-width:0; margin-left:8px;">
        <div class="podio-name" style="font-size: 14px;">${r.jugador} ${r.isDt ? getDtBadgeHtml() : ''}</div>
        <div style="display:flex; align-items:center; gap:5px; font-size:11px; color:var(--text-sub); overflow:hidden;">
          ${teamLogosMultiHtml(r.destino, 'sm')}
          <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${r.origen} → ${r.destino}</span>
        </div>
      </div>
      <span class="podio-val" style="background:var(--bg-app); color:var(--text-sub); font-size:11px; border:1px solid var(--border);">${formatDisplayDate(r.fecha)}</span>
    </div>`;
  }).join('');
  document.getElementById('inicio-rumores').innerHTML = rHtml || '<div class="empty" style="padding: 1rem;">Sin rumores recientes</div>';

  // 2. Movimientos oficiales más recientes
  const recMovs = activeMovs.slice(0, limit);
  const bc = { Alta:'var(--c-green)', Baja:'var(--c-red)', Renovación:'var(--c-blue)', Traspaso:'var(--c-purple)', Cesión:'var(--c-amber)' };
  const bcBg = { Alta:'var(--c-green-bg)', Baja:'var(--c-red-bg)', Renovación:'var(--c-blue-bg)', Traspaso:'var(--c-purple-bg)', Cesión:'var(--c-amber-bg)' };
  const mHtml = recMovs.map(m => {
    const safeName = m.jugador.replace(/'/g, "\\'");
    return `
    <div class="podio-row" style="cursor:pointer; padding: 10px;" onclick="showPlayerPage('${safeName}')">
      ${playerAvatarHtml(m.jugador, ini(m.jugador))}
      <div style="flex:1; min-width:0; margin-left:8px;">
        <div class="podio-name" style="font-size: 14px;">${m.jugador} ${m.isDt ? getDtBadgeHtml() : ''}</div>
        <div style="display:flex; align-items:center; gap:5px; font-size:11px; color:var(--text-sub); overflow:hidden;">
          ${teamLogosMultiHtml(m.destino, 'sm')}
          <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${m.tipo}: ${m.origen} → ${m.destino}</span>
        </div>
      </div>
      <span class="podio-val" style="background:${bcBg[m.tipo]||'var(--bg-app)'}; color:${bc[m.tipo]||'var(--text-sub)'}; font-size:11px;">${formatDisplayDate(m.fecha)}</span>
    </div>`;
  }).join('');
  document.getElementById('inicio-movimientos').innerHTML = mHtml || '<div class="empty" style="padding: 1rem;">Sin movimientos recientes</div>';

  // 3. Salarios más recientes
  if (!isPremiumUser()) {
    document.getElementById('inicio-salarios').innerHTML = '<div class="empty" style="padding: 1rem;">🔒 Los salarios son premium — <span style="text-decoration:underline; cursor:pointer; color:var(--brand-orange); font-weight:600;" onclick="handlePremiumButtonClick()">desbloquear</span></div>';
    return;
  }
  const recSals = activeMovs.filter(m => m.salario && m.salario.trim() !== '').slice(0, limit);
  const sHtml = recSals.map(m => {
    const safeName = m.jugador.replace(/'/g, "\\'");
    return `
    <div class="podio-row" style="cursor:pointer; padding: 10px;" onclick="showPlayerPage('${safeName}')">
      ${playerAvatarHtml(m.jugador, ini(m.jugador))}
      <div style="flex:1; min-width:0; margin-left:8px;">
        <div class="podio-name" style="font-size: 14px;">${m.jugador} ${m.isDt ? getDtBadgeHtml() : ''}</div>
        <div style="display:flex; align-items:center; gap:5px; font-size:11px; color:var(--text-sub); overflow:hidden;">
          ${teamLogosMultiHtml(m.destino !== '—' ? m.destino : m.origen, 'sm')}
          <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${m.destino !== '—' ? m.destino : m.origen}</span>
        </div>
      </div>
      <span class="podio-val" style="background:var(--c-green-bg); color:var(--c-green); font-size:12px; font-weight:800;">${m.salario}</span>
    </div>`;
  }).join('');
  document.getElementById('inicio-salarios').innerHTML = sHtml || '<div class="empty" style="padding: 1rem;">Sin salarios recientes</div>';
}

function setTab(t,el){
  // Partidos públicos, edición solo para administradores.
  if (t === 'admin' && !isAdmin()) return;
  document.title=el.textContent.trim()+' · Basket Radar';
  currentTab=t;
  // Si había una ficha abierta (jugador/equipo/liga), la cerramos al
  // cambiar de apartado por el menú: antes solo se cerraban con el botón
  // "atrás" del navegador (ver router()), así que si entrabas en una Liga y
  // luego pinchabas directamente en otra pestaña del menú, la ficha se
  // quedaba abierta por encima de todo y no había forma de quitarla.
  const pj = document.getElementById('pj-page');
  if (pj && pj.classList.contains('open') && typeof closePlayerPage === 'function') closePlayerPage();
  const eqp = document.getElementById('eq-page');
  if (eqp && eqp.classList.contains('open') && typeof closeTeamPage === 'function') closeTeamPage();
  const lgp = document.getElementById('liga-page');
  if (lgp && lgp.classList.contains('open') && typeof closeLigaPage === 'function') closeLigaPage();
  document.querySelectorAll('.tab').forEach(b=>b.classList.remove('on'));
  el.classList.add('on');
  ['inicio','rumores','movimientos','plantillas','ligas','partidos','agentes','stats','mapa','admin'].forEach(v=>{
    document.getElementById('view-'+v).style.display=v===t?'block':'none';
  });
  if(t==='inicio') { renderInicio(); }
  if(t==='rumores') { renderRumoresImpl(); _rumoresDirty = false; }
  if(t==='plantillas') { renderPlantillasImpl(); _plantillasDirty = false; }
  if(t==='ligas') { renderLigas(); }
  if(t==='partidos') { populatePartidosCompSelect(); loadAllPartidosIfNeeded(); }
  if(t==='agentes') { populateFaNacionalidadSelect(); renderAgentes(); }
  if(t==='stats') { populateStatsLigaSelect(); renderStatsDashboard(); }
  if(t==='movimientos') { populateStatsLigaSelect(); renderMovImpl(); _movDirty = false; }
  if(t==='mapa') { renderMapaView(); }
  if(t==='admin') { radarRender(); initAdminCollapsibles(); populateAllPlayerList(true); setTimeout(phRefreshStats, 300); renderAdminRecentEntries(); renderQaExistingCareer(); renderAdminTrophyReview(); renderAdminCompetitions(); renderBackupsList(); }
  // Cada cambio de pestaña es un paso del historial: el atrás vuelve a la
  // pestaña anterior (no se sale de la web ni se salta a otro sitio).
  navPush(null);
}

function getDtBadgeHtml() {
  return '<span class="badge" style="background:var(--c-gray-bg);color:var(--text-sub);padding:2px 6px;font-size:10px;margin-left:4px;border:1px solid var(--border);">DT</span>';
}

window.rumorLimit = 20; // Límite inicial de paginación (igual que en Movimientos)

let _rumoresDirty = true;
function renderRumores(){
  if (currentTab !== 'rumores') { _rumoresDirty = true; return; }
  _rumoresDirty = false;
  renderRumoresImpl();
}
function renderRumoresImpl(){
  renderRumorSourcesPanel();
  const q=normText(document.getElementById('sr').value);
  const feq=document.getElementById('fr-equipo').value;
  const ffb=document.getElementById('fr-fiab').value;
  const list=rumors.filter(r=>{
    if(ffb&&r.fiabilidad!==ffb) return false;
    if(feq && !r.origen.includes(feq) && !r.destino.includes(feq)) return false;
    const txt=normText(r.jugador+r.origen+r.destino+r.desc);
    if(q&&!txt.includes(q)) return false;
    return true;
  });
  document.getElementById('rumor-count').textContent=`(${list.length})`;
  const el=document.getElementById('rumores-list');
  if(!list.length){el.innerHTML='<div class="empty">No hay rumores que coincidan con la búsqueda</div>';return;}
  const toShow = list.slice(0, window.rumorLimit); // Paginación
  let html=toShow.map(r=>`
    <div class="rumor-card" onclick="viewRumor(${r.id})">
      <div class="card-actions">
        <button class="card-action-btn edit" onclick="event.stopPropagation(); editRumor(${r.id})" title="Editar Rumor"><svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>
        <button class="card-action-btn del" onclick="event.stopPropagation(); delRumor(${r.id})" title="Eliminar Rumor"><svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12"></path></svg></button>
      </div>
      <div class="rh">
        <div>
          <div class="rplayer">${r.jugador} ${r.isDt ? getDtBadgeHtml() : ''}</div>
          <div class="rteams" style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
            ${teamLogosMultiHtml(r.origen, 'sm')}
            <span>${r.origen}</span>
            <span style="flex-shrink:0;">➝</span>
            ${teamLogosMultiHtml(r.destino, 'sm')}
            <span>${r.destino}</span>
          </div>
        </div>
        <span class="badge fiab-${r.fiabilidad.toLowerCase()}">${r.fiabilidad==='Alta'?'✓':r.fiabilidad==='Media'?'~':'?'} ${r.fiabilidad}</span>
      </div>
      <div class="rdesc">${r.desc}</div>
      <div class="rfooter">
        <span class="rdate">🕒 ${formatDisplayDate(r.fecha)}</span>
        <span style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <button type="button" class="r2m-btn" onclick="event.stopPropagation(); openRumorToMov(${r.id})" title="Convertir este rumor en un movimiento oficial">✓ Pasar a movimiento</button>
          <button type="button" class="r2m-btn r2m-btn-close" onclick="event.stopPropagation(); openRumorClose(${r.id})" title="Dar el rumor por terminado sin crear movimiento y decidir qué fuentes acertaron">Cerrar rumor</button>
          <span style="font-size:12px;color:var(--text-sub)">${r.fuente||''}</span>
        </span>
      </div>
    </div>
  `).join('');

  // Botón "Cargar más" (igual que en Movimientos)
  if (list.length > window.rumorLimit) {
    html += `<button class="load-more-btn" style="margin:10px auto 0; width:auto; padding:0 20px;" onclick="window.rumorLimit += 20; renderRumores()">
      ⬇ Cargar más rumores (${list.length - window.rumorLimit} restantes)
    </button>`;
  }

  el.innerHTML = html;
}

window.movLimit = 20; // Límite inicial de paginación
window.plantillasLimit = 20; // Límite inicial de paginación (equipos mostrados en Plantillas)

// Mismo criterio que con renderPlantillas: la tabla de "Movimientos"
// solo hace falta recalcularla si esa pestaña está abierta.
let _movDirty = true;
function renderMov(){
  if (currentTab !== 'movimientos') { _movDirty = true; return; }
  _movDirty = false;
  renderMovImpl();
}
function renderMovImpl(){
  const q=normText(document.getElementById('sm').value);
  const ft=document.getElementById('fm-tipo').value;
  const fe=normText(document.getElementById('fm-equipo').value);
  const fliga=document.getElementById('fm-liga') ? document.getElementById('fm-liga').value : '';
  const rows=movements.filter(m=>{
    if(m.cancelado) return false;
    if(ft&&m.tipo!==ft) return false;
    if(fe && !normText(m.origen).includes(fe) && !normText(m.destino).includes(fe)) return false;
    if(fliga){
      const teams=[...(m.origen||'').split(','), ...(m.destino||'').split(',')].map(t=>t.trim()).filter(Boolean);
      const matches=teams.some(t => (TEAM_COMPETITIONS[t]||[]).includes(fliga));
      if(!matches) return false;
    }
    const txt=normText(m.jugador+m.origen+m.destino);
    if(q&&!txt.includes(q)) return false;
    return true;
  });
  
  const tb=document.getElementById('mov-tbody');
  if(!rows.length){
    tb.innerHTML=`<tr><td colspan="8" class="empty">Aún no hay movimientos registrados.</td></tr>`;
    return;
  }
  
  let sorted = getSortedMovements(rows);
  // Al BUSCAR un jugador, sus movimientos se muestran juntos (uno bajo otro).
  // El orden elegido (por defecto, fecha) se respeta dentro de cada jugador, y
  // los jugadores van en el orden en que aparece su primer movimiento. Sin
  // búsqueda (carga normal) o si se busca solo un equipo, no se agrupa nada.
  const groupStartIds = new Set();
  if (q && rows.some(m => normText(m.jugador).includes(q))) {
    const groups = new Map();
    sorted.forEach(m => {
      const k = (m.jugador || '').toLowerCase();
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(m);
    });
    sorted = [];
    groups.forEach(list => { groupStartIds.add(list[0].id); sorted.push(...list); });
  }
  const toShow = sorted.slice(0, window.movLimit); // Paginación
  const bc={Alta:'b-alta',Baja:'b-baja',Renovación:'b-renovacion',Traspaso:'b-traspaso',Cesión:'b-cesion','Retorno cesión':'b-cesion'};
  const ini=s=>s.split(' ').slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
  
  let html = toShow.map(m=>`<tr class="${groupStartIds.has(m.id) ? 'mov-group-start' : ''}" style="${m.compensada ? 'opacity:0.7;' : ''}">
    <td data-label="Jugador"><div class="player-cell">${playerAvatarHtml(m.jugador, ini(m.jugador))}<span style="font-weight:600; cursor:pointer; color:var(--c-blue);" onclick="showPlayerPage('${m.jugador.replace(/'/g,"\\'")}')">${m.jugador}</span> ${m.isDt ? getDtBadgeHtml() : ''}</div></td>
    <td data-label="Tipo"><span class="badge ${bc[m.tipo]||'b-falta'}">${m.tipo}</span>${m.compensada ? ' <span title="Destino pendiente de confirmar" style="font-size:10px;color:var(--text-sub);">·sin destino</span>' : ''}</td>
    <td data-label="De" style="color:var(--text-sub); font-weight:500;"><div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">${teamLogosMultiHtml(m.origen, 'sm')}<span>${teamNameDisplay(m.origen)}</span></div></td>
    <td data-label="A" style="color:var(--text-sub); font-weight:500;"><div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">${teamLogosMultiHtml(m.destino, 'sm')}<span>${teamNameDisplay(m.destino)}</span></div></td>
    <td data-label="Contrato"><span style="background:var(--c-gray-bg); padding:4px 8px; border-radius:6px; font-size:12px; font-weight:500;">${m.contrato||'—'}</span></td>
    <td data-label="Salario" style="font-size:12px; font-weight:600; color:var(--c-green);">${m.salario ? maskSalary(m.salario) : '<span style="color:var(--text-sub);font-weight:400">—</span>'}</td>
    <td data-label="Fecha" style="color:var(--text-sub); font-size:12px;">${formatDisplayDate(m.fecha)}${radarPublicSource(m)}</td>
    <td data-label="Acciones">
      <div class="td-actions">
        ${m.tipo === 'Cesión' && (getActiveLoan(m.jugador) || {}).id === m.id ? `<button class="action-btn" onclick="openLoanReturn(${m.id})" title="Registrar retorno de la cesión" aria-label="Registrar retorno de la cesión">↩</button>` : ''}
        <button class="action-btn" onclick="editMov(${m.id})" title="Editar"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>
        <button class="action-btn del" onclick="delMov(${m.id})" title="Eliminar"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"></path></svg></button>
      </div>
    </td>
  </tr>`).join('');

  // Botón Cargar Más
  if(sorted.length > window.movLimit) {
      html += `<tr><td colspan="8" style="text-align:center; padding:20px; border-bottom:none;">
        <button class="load-more-btn" style="margin:0 auto; width:auto; padding:0 20px;" onclick="window.movLimit += 20; renderMov()">
          ⬇ Cargar más movimientos (${sorted.length - window.movLimit} restantes)
        </button>
      </td></tr>`;
  }
  tb.innerHTML = html;
}

function openAddPlayerModal(team) {
  editingPlayerInfo = { team, index: -1 }; 
  document.getElementById('p-jugador').value = '';
  document.getElementById('p-contrato').value = '';
  document.getElementById('p-is-dt').checked = false;
  populateDualTeamSelect(team, '');
  
  document.getElementById('modal-p-title').textContent = 'Añadir a ' + team;
  document.getElementById('modal-p-hint').style.display = 'none'; 
  
  openModal('modal-p');
}

// Rellena el desplegable de "doble ficha" del modal de jugador con los
// equipos relacionados (padre/asociados) de "team". Si no hay ninguno, oculta
// el campo entero para no ensuciar el formulario en equipos sin relación.
function populateDualTeamSelect(team, currentValue) {
  const row = document.getElementById('p-dual-row');
  const sel = document.getElementById('p-dual-team');
  const related = getRelatedTeamsForDualRoster(team);
  if (!related.length) {
    row.style.display = 'none';
    sel.innerHTML = '<option value="">No, solo en esta plantilla</option>';
    sel.value = '';
    return;
  }
  row.style.display = 'block';
  sel.innerHTML = '<option value="">No, solo en esta plantilla</option>' +
    related.map(t => `<option value="${t}">${t}</option>`).join('');
  sel.value = currentValue || '';
}

function editPlayer(team, index) {
  editingPlayerInfo = { team, index };
  const p = ROSTERS[team][index];
  document.getElementById('p-jugador').value = p.n;
  
  let c = p.c || '';
  let isDt = c.startsWith('DT');
  if(isDt) {
    c = c.replace(/^DT\s*/, '').trim(); 
  }
  
  document.getElementById('p-contrato').value = c;
  document.getElementById('p-is-dt').checked = isDt;
  populateDualTeamSelect(team, p.dualTeam || '');
  
  document.getElementById('modal-p-title').textContent = 'Editar Jugador/Entrenador';
  document.getElementById('modal-p-hint').style.display = 'block';
  
  openModal('modal-p');
}

// Migra toda la información asociada a un jugador (info física, notas, carrera,
// movimientos y rumores) de su nombre antiguo al nuevo, para que al renombrarlo
// desde Plantillas no se pierda su historial ni se cree un jugador "nuevo".
function renamePlayerEverywhere(oldName, newName) {
  const oldKey = (oldName || '').trim().toLowerCase();
  const newKey = (newName || '').trim().toLowerCase();
  if (!oldKey || !newKey || oldKey === newKey) return;

  // 1. Info física (posición, altura, nacionalidad, foto)
  if (PLAYER_INFO[oldKey] && !PLAYER_INFO[newKey]) {
    PLAYER_INFO[newKey] = PLAYER_INFO[oldKey];
  }
  delete PLAYER_INFO[oldKey];

  // 2. Notas y carrera guardadas en localStorage
  ['em_player_notes', 'em_player_career'].forEach(storageKey => {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) || '{}');
      if (raw[oldKey] !== undefined && raw[newKey] === undefined) {
        raw[newKey] = raw[oldKey];
      }
      delete raw[oldKey];
      localStorage.setItem(storageKey, JSON.stringify(raw));
    } catch(e) {}
  });

  // 3. Movimientos y rumores del jugador
  movements.forEach(m => { if (m.jugador && m.jugador.trim().toLowerCase() === oldKey) m.jugador = newName; });
  rumors.forEach(r => { if (r.jugador && r.jugador.trim().toLowerCase() === oldKey) r.jugador = newName; });
  rumorsResolved.forEach(r => { if (r.jugador && r.jugador.trim().toLowerCase() === oldKey) r.jugador = newName; });

  // 4. Cualquier otra aparición del nombre en otras plantillas (FA, retirados, etc.)
  Object.keys(ROSTERS).forEach(team => {
    ROSTERS[team].forEach(p => { if (p.n && p.n.trim().toLowerCase() === oldKey) p.n = newName; });
  });

  // 5. Partidos ya importados (colección "partidos_recientes" de Inicio):
  // si este jugador salió en algún boxscore reciente, actualiza su nombre
  // ahí también para que la app "sepa" que ya está en la base de datos y
  // no se trate como un jugador nuevo al reimportar otro partido suyo.
  syncPlayerRenameInMatches(oldName, newName);
}

function savePlayer() {
  if (!editingPlayerInfo) return;
  const j = document.getElementById('p-jugador').value.trim();
  let c = document.getElementById('p-contrato').value.trim();
  const isDt = document.getElementById('p-is-dt').checked;
  const dualTeamEl = document.getElementById('p-dual-team');
  const dualTeam = dualTeamEl ? dualTeamEl.value.trim() : '';
  
  if (isDt) {
    if(c !== '—' && c !== '') c = 'DT ' + c;
    else c = 'DT';
  } else {
    if(c === '') c = '—';
  }

  if (editingPlayerInfo.index === -1) {
    if (!j) { alert('El nombre del jugador es obligatorio'); return; }
    if (!ROSTERS[editingPlayerInfo.team]) ROSTERS[editingPlayerInfo.team] = [];
    const newEntry = { n: j, c: c };
    if (dualTeam) newEntry.dualTeam = dualTeam;
    ROSTERS[editingPlayerInfo.team].push(newEntry);
  } else {
    if (!j) { 
      ROSTERS[editingPlayerInfo.team].splice(editingPlayerInfo.index, 1);
    } else {
      const oldName = ROSTERS[editingPlayerInfo.team][editingPlayerInfo.index].n;
      if (oldName && oldName.trim().toLowerCase() !== j.toLowerCase()) {
        renamePlayerEverywhere(oldName, j);
      }
      ROSTERS[editingPlayerInfo.team][editingPlayerInfo.index].n = j;
      ROSTERS[editingPlayerInfo.team][editingPlayerInfo.index].c = c;
      if (dualTeam) ROSTERS[editingPlayerInfo.team][editingPlayerInfo.index].dualTeam = dualTeam;
      else delete ROSTERS[editingPlayerInfo.team][editingPlayerInfo.index].dualTeam;
    }
  }
  
  closeModal('modal-p');
  renderPlantillas();
  saveData();
}

// ── RENDIMIENTO: renderPlantillas() es, con diferencia, la función más
// cara de toda la web (reconstruye el listado completo de plantillas de
// todos los equipos). Antes se ejecutaba en CADA cambio de datos —
// aunque estuvieras viendo "Inicio" o cualquier otra pestaña—, lo cual
// era la principal causa de los bloqueos largos al cargar y de la
// sensación de lentitud. Ahora solo se recalcula de verdad si la pestaña
// "Plantillas" está abierta en ese momento; si no, simplemente se marca
// como "pendiente" y se calculará en el momento en que el usuario la
// abra (ver setTab), que es la única vez que hace falta.
let _plantillasDirty = true;
function renderPlantillas(){
  if (currentTab !== 'plantillas' || document.querySelector('.pj-page.open')) { _plantillasDirty = true; return; }
  _plantillasDirty = false;
  renderPlantillasImpl();
}
function renderPlantillasImpl(){
  const mode = document.getElementById('radar-team-mode');
  if (mode && mode.value === 'directory' && !document.getElementById('sp').value.trim()) {
    const q = normText(document.getElementById('sp-equipo').value).trim();
    const comp = document.getElementById('fp-comp').value;
    const year = Number(document.getElementById('fp-temporada').value) || null;
    const teams = getAllTeams().filter(t => (!isTeamDisolved(t) || isAdmin()) && (!q || teamMatchesSearchQuery(t,q)) && (!comp || (year ? getTeamCompsForYear(t,year) : (TEAM_COMPETITIONS[t] || [])).includes(comp))).sort((a,b)=>a.localeCompare(b,'es'));
    const root = document.getElementById('plantillas-list');
    root.replaceChildren();
    const count = document.createElement('p'); count.className='radar-directory-count'; count.textContent=teams.length ? teams.length+' equipos' : 'Sin coincidencias. Prueba otra competición o limpia los filtros.'; root.append(count);
    const grid=document.createElement('div'); grid.className='radar-team-grid'; root.append(grid);
    for (const t of teams.slice(0, window.plantillasLimit || 20)) {
      const a=document.createElement('a'); a.className='radar-team-card'; a.href=navPageUrl({type:'equipo',id:t,season:year});
      const logo=document.createElement('div'); logo.innerHTML=teamLogoHtml(t,'lg',year); a.append(logo);
      const body=document.createElement('div'); const title=document.createElement('strong'); title.textContent=year ? getTeamNameForYear(t,year) : t; body.append(title);
      const sub=document.createElement('small'); sub.textContent=(year ? getTeamCompsForYear(t,year) : (TEAM_COMPETITIONS[t] || [])).join(' · ') || 'Equipo'; body.append(sub); a.append(body);
      const arrow=document.createElement('span');arrow.textContent='›';a.append(arrow);
      a.addEventListener('click',e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();showTeamPage(t,year);}); grid.append(a);
    }
    if(teams.length>(window.plantillasLimit||20)){const b=document.createElement('button');b.className='btn-secondary';b.textContent='Ver más equipos';b.onclick=()=>{window.plantillasLimit=(window.plantillasLimit||20)+20;renderPlantillasImpl();};root.append(b);}
    return;
  }

  const qPlayer = normText(document.getElementById('sp').value).trim();
  const qTeam = normText(document.getElementById('sp-equipo').value).trim();
  const qComp = document.getElementById('fp-comp').value;
  const season = document.getElementById('fp-temporada') ? document.getElementById('fp-temporada').value : '';
  const isHistorical = !!season;
  const seasonYear = isHistorical ? parseInt(season) : null;
  
  const el = document.getElementById('plantillas-list');
  const allTeams = getAllTeams();
  const isEuroLeague = t => (TEAM_COMPETITIONS[t] || []).includes('EuroLeague');
  const teams = [...allTeams].sort((a, b) => {
    const aEl = isEuroLeague(a) ? 0 : 1;
    const bEl = isEuroLeague(b) ? 0 : 1;
    return aEl - bEl;
  }); 
  let html = '';
  let shownTeamsCount = 0;
  let hiddenTeamsCount = 0;

  // ── RENDIMIENTO: antes, por CADA jugador de CADA equipo se recorría
  // el array `movements` entero (con split/map/toLowerCase) para saber
  // si estaba cedido. Con cientos de jugadores y movimientos, esto eran
  // decenas de miles de operaciones repetidas en cada render de esta
  // pestaña (carga inicial, cada guardado, cada sincronización). Aquí
  // lo precalculamos UNA vez en un mapa jugador → cesión, y luego cada
  // jugador solo hace una consulta directa a ese mapa. ──
  // Índice de plantillas históricas: se calcula UNA vez para todos los equipos.
  const histRosterIndex = isHistorical ? buildHistoricalRosterIndex(seasonYear) : null;
  const loanMovementsByPlayer = isHistorical ? null : (() => {
    const map = {};
    const seen = new Set();
    movements.forEach(m => {
      const key = m.jugador.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      const activeLoan = getActiveLoan(m.jugador);
      if (!activeLoan) return;
      map[key] = [{ origens: activeLoan.origen.split(',').map(x => x.trim()), destino: activeLoan.destino }];
    });
    return map;
  })();
  
  teams.forEach((t, index) => {
    // 0. Equipos disueltos: ocultos para usuarios normales, visibles solo para admin.
    const teamDisolved = isTeamDisolved(t);
    if (teamDisolved && !isAdmin()) return;

    // 1. Filtro buscador de equipo (nombre actual o cualquier nombre anterior)
    if(qTeam && !teamMatchesSearchQuery(t, qTeam)) return;
    
    // 2. Filtro de competición
    if(qComp) {
      const comps = isHistorical ? getTeamCompsForYear(t, seasonYear) : (TEAM_COMPETITIONS[t] || []);
      if(!comps.includes(qComp)) return;
    }

    // ── RENDIMIENTO: plantilla, rumores y bajas de un equipo se calculan con
    // recorridos de TODOS los movimientos/rumores. Antes se hacía para los
    // ~100+ equipos aunque luego solo se pintaran los primeros (paginación).
    // Ahora, sin buscador de jugador, solo se calcula para los equipos que
    // realmente se van a pintar. Con buscador sí hace falta antes (para
    // ocultar los equipos donde no aparece el jugador buscado).
    const _buildPlayers = () => {
      let pl = sortRosterList(isHistorical ? getHistoricalRoster(t, seasonYear, histRosterIndex) : (ROSTERS[t] || []));
      // "Doble ficha": jugadores fichados en un equipo asociado (padre o
      // filial de "t") que se hayan marcado manualmente para aparecer TAMBIÉN
      // aquí. Se añaden como entradas "espejo", identificables por _mirrorFrom.
      if (!isHistorical) {
        const mirrored = [];
        getRelatedTeamsForDualRoster(t).forEach(relatedTeam => {
          (ROSTERS[relatedTeam] || []).forEach(p => {
            if (p.dualTeam === t) mirrored.push(Object.assign({}, p, { _mirrorFrom: relatedTeam }));
          });
        });
        if (mirrored.length) pl = [...pl, ...mirrored];
      }
      return pl;
    };
    const _buildRumors = () => isHistorical ? [] : rumors.filter(r => r.destino.includes(t) || r.origen.includes(t));
    // Bajas reales del equipo: excluir canceladas y compensadas sin destinoReal.
    // Las compensadas CON destinoReal son bajas enriquecidas (par Baja+Alta fusionado).
    const _buildBajas = () => isHistorical ? [] : movements.filter(m => {
      if (m.cancelado) return false;
      if (!m.origen.includes(t) || m.origen === '—') return false;
      if (m.tipo !== 'Baja' && m.tipo !== 'Traspaso' && m.tipo !== 'Alta') return false;
      if (m.compensada && !m.destinoReal) return false;
      // NUEVA REGLA: Si es un Alta pero ya registraste una Baja para este jugador, la ocultamos para no duplicar
      if (m.tipo === 'Alta' && m.emparejada) return false;
      return true;
    });
    let players, teamRumors, teamBajas;

    // 3. Filtro de jugador
    if(qPlayer) {
      players = _buildPlayers(); teamRumors = _buildRumors(); teamBajas = _buildBajas();
      players = players.filter(p => normText(p.n).includes(qPlayer));
      teamRumors = teamRumors.filter(r => normText(r.jugador).includes(qPlayer));
      teamBajas = teamBajas.filter(m => normText(m.jugador).includes(qPlayer));
      
      // Si estamos buscando un jugador y no está en este equipo (ni en rumores ni en bajas), lo ocultamos
      if(!players.length && !teamRumors.length && !teamBajas.length) return;
    } else {
      // Si no estamos buscando jugador, y la plantilla está totalmente vacía y sin rumores/bajas, la mostramos igual para que se pueda editar
    }

    // ── RENDIMIENTO: paginación de equipos (igual que en Movimientos/
    // Rumores). Se aplica DESPUÉS de todos los filtros de arriba, así que
    // siempre se muestran los primeros N equipos que realmente coinciden
    // con la búsqueda, nunca se "pierden" resultados por el límite. ──
    if (shownTeamsCount >= window.plantillasLimit) { hiddenTeamsCount++; return; }
    shownTeamsCount++;
    if (!qPlayer) { players = _buildPlayers(); teamRumors = _buildRumors(); teamBajas = _buildBajas(); }
    
    const expiring=players.filter(p=>p.c&&p.c.includes('2026')).length;
    const isSearchActive = qPlayer.length > 0 || qTeam.length > 0;
    const isOpen = index === 0 || isSearchActive ? 'open' : '';
    
    const escTeam = t.replace(/'/g, "\\'");
    const teamComps = isHistorical ? getTeamCompsForYear(t, seasonYear) : (TEAM_COMPETITIONS[t] || []);
    const compBadgesHtml = teamComps.map(c => compBadgeHtml(c, isHistorical ? seasonYear : null)).join('');

    html+=`
    <details class="eq-section" ${isOpen}>
      <summary class="eq-header" title="Pulsa para desplegar o plegar la plantilla">
        <div class="eq-title-group">
          <svg class="chevron" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M19 9l-7 7-7-7"></path></svg>
          ${teamLogoHtml(t, undefined, isHistorical ? seasonYear : null)}
          <div>
            <span class="eq-name">${t}</span>
            ${teamDisolved ? `<span class="count-pill" style="background:var(--c-red-bg); color:var(--c-red); margin-left:6px;" title="Solo visible para admin">Disuelto (${(TEAM_INFO[t.toLowerCase()]||{}).disolucion})</span>` : ''}
            ${compBadgesHtml ? `<div class="comp-badges-row">${compBadgesHtml}</div>` : ''}
          </div>
        </div>
        <div class="eq-header-right" style="display:flex; align-items:center; gap:10px; flex-shrink:0;">
          <div class="eq-counts">
            ${isHistorical ? `<span class="count-pill" style="background:var(--c-blue-bg); color:var(--c-blue);">📅 Temporada ${seasonEndYearToLabel(seasonYear)}</span>` : ''}
            ${players.length > 0 ? `<span class="count-pill">${players.length} Jugadores</span>` : '<span class="count-pill">Plantilla Vacía</span>'}
            ${expiring > 0 ? `<span class="count-pill warn">${expiring} Exp. 2026</span>` : ''}
            ${teamBajas.length > 0 ? `<span class="count-pill" style="background:var(--c-red-bg); color:var(--c-red)">${teamBajas.length} Bajas</span>` : ''}
            ${teamRumors.length > 0 ? `<span class="count-pill" style="background:var(--c-amber-bg); color:var(--c-amber)">${teamRumors.length} Rumores</span>` : ''}
          </div>
          <div class="eq-header-actions">
            <button type="button" class="eq-ficha-btn" onclick="event.preventDefault(); event.stopPropagation(); showTeamPage('${escTeam}')" title="Abrir la ficha completa del equipo">
              <span>Ver ficha</span>
              <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"></path></svg>
            </button>
            <button class="eq-action-btn" onclick="event.preventDefault(); event.stopPropagation(); copyTeamLink('${escTeam}')" title="Copiar enlace directo a este equipo">
              <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.07 0l1.93-1.93a5 5 0 0 0-7.07-7.07L10.5 5.5"/><path d="M14 11a5 5 0 0 0-7.07 0L5 12.93a5 5 0 0 0 7.07 7.07L13.5 18.5"/></svg>
            </button>
            <button class="eq-action-btn" onclick="event.preventDefault(); event.stopPropagation(); openTrophyModal('${escTeam}')" title="Editar palmarés / trofeos">🏆</button>
            <button class="eq-action-btn" onclick="event.preventDefault(); event.stopPropagation(); openEditTeamModal('${escTeam}')" title="Editar equipo">
              <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            </button>
          </div>
        </div>
      </summary>
      <div class="roster-wrapper">
        <div class="roster-grid">
          ${players.map((p, pIndex)=>{
            const isCoach = p.c && p.c.startsWith('DT');
            const exp26=p.c&&p.c.includes('2026') && !isCoach;

            if (isHistorical) {
              const vinculoTag = p.vinculo === 'cedido'
                ? `<span class="pc-type" style="color:var(--c-amber); font-weight:700;">🔄 CEDIDO</span>`
                : p.vinculo === 'two_way'
                  ? `<span class="pc-type" style="color:var(--c-blue); font-weight:700;">⇄ TWO-WAY</span>`
                  : '';
              const safeName = p.n.replace(/'/g,"\\'");
              return `
              <div class="player-card has-edit">
                <div class="pc-info" style="cursor:pointer;" onclick="showPlayerPage('${safeName}')">
                  <span class="pc-name" style="color:var(--c-blue)">${p.n}</span>
                  ${p.isCoach ? `<span class="pc-type">Entrenador</span>` : (vinculoTag || (p.comp ? `<span class="pc-type">${p.comp}</span>` : ''))}
                </div>
                <div class="pc-cont">${p.salario ? maskSalary(p.salario) : (p.c ? p.c.replace('DT ','') : '—')}</div>
                <button class="pc-edit-btn" onclick="removePlayerFromSeasonRoster('${safeName}', '${escTeam}', ${seasonYear})" title="Quitar de esta temporada">
                  <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"></path></svg>
                </button>
              </div>`;
            }
            
            // Lógica de cesión (usa el mapa precalculado, no recorre movements aquí)
            const playerLoans = loanMovementsByPlayer[p.n.toLowerCase()];
            const loanedOut = playerLoans ? playerLoans.find(l => l.origens.includes(t)) : null;
            const isMirror = !!p._mirrorFrom;
            const cardOpacity = (loanedOut || isMirror) ? '0.75' : '1';
            const dualTag = isMirror ? `<span class="pc-type" style="color:var(--c-purple); font-weight:700;">🔗 DOBLE FICHA (${p._mirrorFrom.toUpperCase()})</span>` : '';
            const extraTag = loanedOut ? `<span class="pc-type" style="color:var(--c-amber); font-weight:700;">CEDIDO A ${loanedOut.destino.toUpperCase()}</span>` : '';

            // Índice real dentro de ROSTERS[t] (el array sin ordenar/filtrar). "players" es una
            // copia reordenada (y a veces filtrada por el buscador de jugador), así que su
            // posición (pIndex) casi nunca coincide con la posición real en ROSTERS[t]. Si se
            // usaba pIndex directamente, al pulsar "editar" se abría el jugador equivocado.
            // Si es una entrada "espejo" (doble ficha), su ficha real vive en el ROSTERS del
            // equipo de origen, así que apuntamos ahí en vez de a "t".
            const editTeam = isMirror ? p._mirrorFrom : t;
            const realIndex = isMirror ? ROSTERS[p._mirrorFrom].findIndex(x => x.n === p.n) : ROSTERS[t].indexOf(p);
            const escEditTeam = editTeam.replace(/'/g, "\\'");

            const posicion = isCoach ? '' : (getPlayerInfo(p.n).posicion || '').trim();

            return `
            <div class="player-card has-edit" style="opacity: ${cardOpacity}; ${isMirror ? 'border-style:dashed;' : ''}">
              <div class="pc-info" style="cursor:pointer;" onclick="showPlayerPage('${p.n.replace(/'/g,"\\'")}')">
                <span class="pc-name" style="color:var(--c-blue)">${p.n}</span>
                ${posicion ? `<span class="pc-pos">${posicion}</span>` : ''}
                ${isCoach ? `<span class="pc-type">Entrenador</span>` : (dualTag || extraTag)}
              </div>
              <div class="pc-cont ${exp26 ? 'expiring' : ''}">${p.c ? p.c.replace('DT ','') : '—'}</div>
              <button class="pc-edit-btn" onclick="editPlayer('${escEditTeam}', ${realIndex})" title="${isMirror ? 'Editar ficha real en ' + p._mirrorFrom : 'Editar Jugador/Contrato'}">
                <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
              </button>
            </div>`;
          }).join('')}
        </div>
        
        ${isHistorical ? `<div style="font-size:11px; color:var(--text-sub); margin-top:10px;">📅 Vista histórica generada a partir del historial de carrera de cada jugador. Para corregirla, edita las etapas desde el panel de cada jugador.</div>` : `
        <button class="add-btn add-player-btn" onclick="openAddPlayerModal('${escTeam}')">
          <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"></path></svg>
          Añadir Jugador/Entrenador
        </button>
        `}
        `;

        if(teamBajas.length > 0) {
           html += `<div style="margin-top:16px; border-top:1px dashed var(--border); padding-top:16px;">
             <div style="font-size:12px; font-weight:600; color:var(--c-red); margin-bottom:10px; text-transform:uppercase; display:flex; gap:6px; align-items:center;">
               <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"></path></svg> Bajas Confirmadas
             </div>
             <div class="roster-grid">
           `;
           
           html += teamBajas.map(b => {
               const isRetiro = !!b.retiro;
               const destinoMostrado = b.destinoReal || b.destino || '—';
               return `
                <div class="player-card" style="border: 1px solid ${isRetiro ? 'var(--border)' : 'var(--c-red-bg)'}; background:var(--bg-app); opacity:0.85;">
                  <div class="pc-info">
                    <span class="pc-name" style="text-decoration: line-through;">${b.jugador} ${b.isDt ? getDtBadgeHtml() : ''}</span>
                    <span class="pc-type" style="color:var(--text-sub)">${isRetiro ? '🏁 Se retira' : `Destino: ${destinoMostrado}`}</span>
                  </div>
                  <div style="font-size:11px; font-weight:600; padding:4px 8px; border-radius:6px; background:${isRetiro ? 'var(--c-gray-bg)' : 'var(--c-red-bg)'}; color:${isRetiro ? 'var(--text-sub)' : 'var(--c-red)'}; white-space:nowrap;">${isRetiro ? 'RETIRO' : 'BAJA'}</div>
                </div>
               `;
           }).join('');
           html += `</div></div>`;
        }

        if(teamRumors.length > 0) {
           html += `<div style="margin-top:16px; border-top:1px dashed var(--border); padding-top:16px;">
             <div style="font-size:12px; font-weight:600; color:var(--text-sub); margin-bottom:10px; text-transform:uppercase; display:flex; gap:6px; align-items:center;">
               <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M13 16h-1v-4h-1m1-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg> Rumores Vinculados
             </div>
             <div class="roster-grid">
           `;
           
           html += teamRumors.map(r => {
               let tagType, tagColor, tagBg;
               const inOrigen = r.origen.includes(t);
               const inDestino = r.destino.includes(t);

               if(inOrigen && inDestino) {
                   tagType = 'Renovación';
                   tagColor = 'var(--c-blue)';
                   tagBg = 'var(--c-blue-bg)';
               } else if(inDestino) {
                   tagType = 'Posible Alta';
                   tagColor = 'var(--c-green)';
                   tagBg = 'var(--c-green-bg)';
               } else if(inOrigen) {
                   tagType = 'Posible Baja';
                   tagColor = 'var(--c-red)';
                   tagBg = 'var(--c-red-bg)';
               }

               return `
                <div class="player-card" style="border-style: dashed; border-color:${tagColor}; cursor:pointer; background:var(--bg-app);" onclick="viewRumor(${r.id})">
                  <div class="pc-info">
                    <span class="pc-name">${r.jugador} ${r.isDt ? getDtBadgeHtml() : ''}</span>
                    <span class="pc-type" style="color:var(--text-sub)">Fiabilidad: ${r.fiabilidad}</span>
                  </div>
                  <div style="font-size:11px; font-weight:600; padding:4px 8px; border-radius:6px; background:${tagBg}; color:${tagColor}; white-space:nowrap;">${tagType}</div>
                </div>
               `;
           }).join('');
           html += `</div></div>`;
        }

    html += `
      </div>
    </details>`;
  });

  // Botón "Cargar más equipos" (igual que en Movimientos/Rumores)
  if (hiddenTeamsCount > 0) {
    html += `<button class="load-more-btn" style="margin:10px auto 0; width:auto; padding:0 20px;" onclick="window.plantillasLimit += 20; renderPlantillas()">
      ⬇ Cargar más equipos (${hiddenTeamsCount} restantes)
    </button>`;
  }

  el.innerHTML=html||'<div class="empty">No se encontraron equipos ni jugadores que coincidan con la búsqueda.</div>';
}

// ── PROTECCIÓN CONTRA PÉRDIDA DE DATOS AL CERRAR UN MODAL POR ACCIDENTE ──
// Antes, pinchar fuera de un modal de edición (equipo, rumor, movimiento,
// jugador...) lo cerraba al instante y borraba todo lo escrito, sin avisar.
// Ahora, al abrir un modal guardamos una "foto" de los valores de sus
// campos; si al intentar cerrarlo pinchando fuera esos valores han
// cambiado, pedimos confirmación antes de descartarlos.
let _modalSnapshots = {};
function _serializeModalInputs(id) {
  const m = document.getElementById(id);
  if (!m) return '';
  // Recorremos TODOS los campos del modal en el orden en que aparecen en el
  // DOM (no solo los que tienen "id"), porque filas añadidas dinámicamente
  // como las de temporadas/histórico de competición, alias o jugadores
  // asociados no tienen id propio. Así, añadir o quitar una fila también
  // cuenta como "cambio sin guardar".
  const parts = [];
  m.querySelectorAll('input, select, textarea').forEach(el => {
    parts.push(el.type === 'checkbox' || el.type === 'radio' ? (el.checked ? '1' : '0') : el.value);
  });
  return parts.join('|');
}
function snapshotModalInputs(id) {
  _modalSnapshots[id] = _serializeModalInputs(id);
}
function modalHasUnsavedChanges(id) {
  if (!(id in _modalSnapshots)) return false;
  return _serializeModalInputs(id) !== _modalSnapshots[id];
}
// Se llama desde el onclick del fondo del modal (en vez de closeModal
// directamente) para los modales que contienen formularios de edición.
function confirmCloseModal(id) {
  if (modalHasUnsavedChanges(id)) {
    if (!confirm('Tienes cambios sin guardar en este formulario. Si cierras ahora se perderán. ¿Cerrar de todas formas?')) {
      return;
    }
  }
  closeModal(id);
}

function openModal(id){
  const m = document.getElementById(id);
  if (id === 'modal-m') {
    // Fecha de hoy por defecto y botones de tipo/atajos al día
    if (!editingMovId && !document.getElementById('m-fecha').value) document.getElementById('m-fecha').value = getTodayYMD();
    if (_playerListDirty) _buildPlayerList();
    mApplyTipoUI(); mUpdatePlayerCard(); mRefreshPreview();
  }
  if (id === 'modal-r') { if (_playerListDirty) _buildPlayerList(); rApplyUI(); rUpdatePlayerCard(); }
  m.style.display='flex';
  setTimeout(()=>m.classList.add('active'), 10);
  // La foto se toma un instante después de mostrar el modal, para que ya
  // estén rellenados los campos (nombre, fundación, temporadas...) en el
  // caso de estar editando algo existente.
  setTimeout(()=>snapshotModalInputs(id), 20);
}

function closeModal(id, silent){
  const m = document.getElementById(id);
  m.classList.remove('active');
  setTimeout(()=>m.style.display='none', 300);
  delete _modalSnapshots[id];
  if(id==='modal-r') clearRForm();
  if(id==='modal-m') clearMForm();
  if(id==='modal-r2m') r2mState = null;
  if(id==='modal-rclose') rcloseState = null;
  if(id==='modal-p') editingPlayerInfo = null;
  if(id==='modal-eq' || id==='modal-neweq') editingTeamName = null;
  // Si este modal de edición de equipo se abrió desde la ficha de un equipo
  // que a su vez venía de una liga en una temporada concreta, al cerrarlo
  // (guardando, cancelando, eliminando el equipo o clicando fuera) volvemos
  // a esa misma liga y temporada en vez de dejar al usuario en el listado
  // general de Ligas.
  if (id === 'modal-eq' && pendingTeamEditReturn) {
    const origin = pendingTeamEditReturn;
    pendingTeamEditReturn = null;
    setTimeout(() => openLigaPage(origin.compKey, origin.seasonYear), 300);
  }
  // Al cerrar la vista a pantalla completa del partido (botón "Volver",
  // click fuera o Escape) quitamos el hash "#partido-..." si seguía puesto,
  // para no dejar la URL apuntando a una vista que ya no está abierta.
  // (Antes se AÑADÍA otra entrada al historial; ahora se vuelve atrás de
  // verdad, salvo que se cierre "en silencio" porque se va a abrir otra
  // pantalla justo después, o que el cierre venga del propio botón atrás.)
  if (id === 'modal-match-stats' && !silent && !_navApplying && window.location.hash.startsWith('#partido-')) {
    navBack();
  }
}

const createTeamLinks = (str) => {
  if(!str || str === '—') return '—';
  return str.split(',').map(t => t.trim()).filter(t=>t).map(t => 
    `<a href="#" class="team-link" onclick="goToPlantilla('${t}', event)">${t}</a>`
  ).join(' <span style="color:var(--text-sub); font-weight:400">/</span> ');
};

function viewRumor(id) {
  const r = rumors.find(x => x.id === id);
  if(!r) return;
  
  document.getElementById('det-jugador').innerHTML = r.jugador + (r.isDt ? ' <span class="badge" style="background:var(--c-gray-bg);color:var(--text-sub);font-size:12px;border:1px solid var(--border);">Entrenador</span>' : '');
  document.getElementById('det-fiab').textContent = (r.fiabilidad==='Alta'?'✓ ':r.fiabilidad==='Media'?'~ ':'? ') + r.fiabilidad;
  document.getElementById('det-fiab').className = 'badge fiab-' + r.fiabilidad.toLowerCase();
  
  document.getElementById('det-origen').innerHTML = createTeamLinks(r.origen);
  document.getElementById('det-destino').innerHTML = createTeamLinks(r.destino);
  
  document.getElementById('det-desc').textContent = r.desc;
  document.getElementById('det-fecha').textContent = r.fecha;
  
  const fuenteContainer = document.getElementById('det-fuente-container');
  if(r.url) {
    fuenteContainer.innerHTML = `<a class="link-btn" href="${r.url}" target="_blank">${r.fuente || 'Ver artículo'} ↗</a>`;
  } else {
    fuenteContainer.innerHTML = `<strong>Fuente:</strong> ${r.fuente || 'No especificada'}`;
  }
  
  const r2mBtn = document.getElementById('det-r2m-btn');
  if (r2mBtn) r2mBtn.onclick = () => { closeModal('modal-r-detail'); openRumorToMov(id); };
  const rcBtn = document.getElementById('det-rclose-btn');
  if (rcBtn) rcBtn.onclick = () => { closeModal('modal-r-detail'); openRumorClose(id); };

  openModal('modal-r-detail');
}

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

// ═══════════════════════════════════════════════════════════════════
// ADMIN · FORMULARIO DE RUMORES (rápido)
//   · pegado inteligente: pega un titular/texto/enlace y se rellena solo
//   · fiabilidad, fuentes y frases de contexto con un clic
//   · avisa de rumores duplicados y permite sumarles la fuente
//   · "guardar y añadir otro" (conserva fuente, fiabilidad y fecha)
// ═══════════════════════════════════════════════════════════════════
const R_SOURCE_NAMES = { eurohoops:'Eurohoops', encestando:'Encestando', sportando:'Sportando', basketnews:'BasketNews', gigabasket:'Gigabasket', mundoacb:'MundoACB', acb:'ACB', marca:'Marca', as:'AS', mundodeportivo:'Mundo Deportivo', sport:'Sport', eurosport:'Eurosport', hoopsrumors:'HoopsRumors', espn:'ESPN', twitter:'X', x:'X', instagram:'Instagram', basketuniverso:'Basket Universo', solobasket:'Solobasket', superbasket:'Superbasket', hoopshype:'HoopsHype', bleacherreport:'Bleacher Report', lequipe:"L'Équipe", gazzetta:'Gazzetta', sport24:'Sport24', sdna:'SDNA' };
const R_PHRASES = ['Interés confirmado', 'Oferta sobre la mesa', 'Negociaciones avanzadas', 'Cerca de cerrar', 'Salida probable', 'Sin acuerdo aún'];
let _rPlayerTimer = null;
let _rSfTimer = null;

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

// ── jugador: ficha rápida + origen automático ──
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

// ── PEGADO INTELIGENTE ──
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

// ── resumen, duplicados y validación ──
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

// Convierte la fecha de un movimiento a un valor comparable. Los datos antiguos
// sin fecha real ("Reciente", "Hoy", vacío) se tratan como los más antiguos,
// para que cualquier movimiento con fecha real siempre tenga prioridad.
function movDateValue(f) {
  if (!f || f === 'Reciente' || f === 'Hoy') return '0000-00-00';
  return f;
}

// Reconstruye desde cero la posición de UN jugador en las plantillas, a partir de:
//  1) su equipo base original (ROSTERS_INITIAL), y
//  2) TODOS sus movimientos oficiales, aplicados en orden CRONOLÓGICO (por fecha,
//     no por el orden en que se introdujeron).
// Así, borrar un movimiento deshace automáticamente su efecto en la plantilla,
// y añadir un movimiento con una fecha antigua después de uno más reciente no
// "pisa" el resultado correcto: siempre gana el movimiento con la fecha más nueva.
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

// Botón "↩" de una cesión vigente en el Mercado: abre el formulario de retorno ya relleno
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

  // Refrescar panel lateral si está abierto
  if (document.getElementById('player-panel').classList.contains('open')) {
    openPlayerEditPanel(currentPanelPlayer || j);
  }
}


// ═══════════════════════════════════════════════════════════════════
// RUMOR → MOVIMIENTO (solo admin) + FIABILIDAD DE FUENTES
// ═══════════════════════════════════════════════════════════════════
// Desde un rumor, el admin lo confirma como movimiento oficial rellenando
// SOLO la duración del contrato, la fecha y (opcional) el salario. El
// jugador, el equipo de origen y el de destino salen del propio rumor; si el
// rumor cita varios destinos, se elige uno. Al confirmar, el rumor pasa a
// "resuelto" (acertado o fallado) y eso alimenta el recuento de aciertos de
// cada fuente.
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
// Tipo de movimiento por defecto según origen/destino (se puede cambiar en el modal).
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

// Un rumor puede citar VARIAS fuentes: se escriben en el mismo campo "Fuente"
// separadas por coma (también vale ; / o +). Aquí se separan y se quitan repetidas.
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

// Resultado de UNA fuente de UN rumor: lo que el admin haya marcado a mano o,
// si no ha tocado nada, el automático (acierta si el destino final estaba
// entre los equipos que citaba el rumor).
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

// Actualiza el tipo sugerido y la lista de fuentes con su resultado (acertó /
// falló), editable una por una, para este rumor y los demás del jugador.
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


// Resultado global de un rumor a partir del de sus fuentes.
function _rumorOverallState(fr) {
  const hits = fr.filter(f => f.estado === 'acertado').length;
  const fails = fr.filter(f => f.estado === 'fallado').length;
  if (!hits && !fails) return 'omitido';
  return fails === 0 ? 'acertado' : hits === 0 ? 'fallado' : 'mixto';
}

// ── CERRAR RUMOR SIN MOVIMIENTO ─────────────────────────────────
// Para cuando el rumor termina sin que se cree un movimiento (fichó por otro
// equipo, se cayó, caducó...). El admin decide, fuente por fuente, quién
// acertó, quién falló y a quién no contar. Aquí NO hay valor sugerido: cada
// fuente debe decidirse explícitamente.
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

// Devuelve un rumor resuelto a la lista de activos (no toca el movimiento).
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

// Recuento por fuente: acertados / fallados (resueltos) y pendientes (activos).
// Un rumor con varias fuentes cuenta una vez para CADA fuente, según el
// resultado que se le marcó a cada una.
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

function renderRumorSourcesPanel() {
  const body = document.getElementById('rumor-sources-body');
  const sum = document.getElementById('rumor-sources-summary');
  if (!body) return;
  // Solo para el admin: a los demás ni se les pinta (no basta con ocultarlo con CSS)
  if (!isAdmin()) { body.innerHTML = ''; if (sum) sum.textContent = ''; return; }
  const stats = computeSourceStats();
  if (sum) sum.textContent = `${stats.length} fuentes · ${rumorsResolved.length} rumores resueltos`;
  if (!stats.length) { body.innerHTML = '<div class="empty" style="padding:1rem;">Todavía no hay fuentes registradas</div>'; return; }

  const label = s => {
    if (s.resueltos < 3) return s.resueltos ? '<span class="src-tag muestra">poca muestra</span>' : '<span class="src-tag muestra">sin resolver</span>';
    if (s.pct >= 70) return '<span class="src-tag ok">Fiable</span>';
    if (s.pct >= 40) return '<span class="src-tag mid">Irregular</span>';
    return '<span class="src-tag bad">Poco fiable</span>';
  };
  const rows = stats.map(s => `
    <tr>
      <td class="src-name">${_r2mEsc(s.fuente)}</td>
      <td class="src-n ok">${s.acertados}</td>
      <td class="src-n bad">${s.fallados}</td>
      <td class="src-n">${s.pendientes}</td>
      <td class="src-pct">${s.pct === null ? '—' : `<div class="src-bar"><i style="width:${s.pct}%"></i></div><b>${s.pct}%</b>`}</td>
      <td>${label(s)}</td>
    </tr>`).join('');

  const recent = rumorsResolved.slice(0, 8).map(r => {
    const res = (Array.isArray(r.fuentesResultado) && r.fuentesResultado.length)
      ? r.fuentesResultado
      : getRumorSources(r).map(src => ({ fuente: src, estado: r.estado === 'acertado' ? 'acertado' : 'fallado' }));
    const chips = res.map(f => `<span class="src-chip ${f.estado === 'acertado' ? 'ok' : f.estado === 'fallado' ? 'bad' : 'skip'}">${f.estado === 'acertado' ? '✓' : f.estado === 'fallado' ? '✗' : '—'} ${_r2mEsc(f.fuente)}</span>`).join('');
    return `
    <div class="src-hist">
      <span class="src-hist-txt"><strong>${_r2mEsc(r.jugador)}</strong> ${r.movId ? '→ ' + _r2mEsc(r.destinoFinal || '—') : (r.destinoFinal ? '· ' + _r2mEsc(r.destinoFinal) : '· cerrado sin movimiento')} <em>(decía ${_r2mEsc(r.destino)})</em><span class="src-chips">${chips}</span></span>
      <button type="button" class="r2m-btn" style="padding:2px 8px;" onclick="reopenResolvedRumor(${r.id})" title="Devolver a rumores activos">↩ Reabrir</button>
    </div>`;
  }).join('');

  body.innerHTML = `
    <div class="src-scroll"><table class="src-table">
      <thead><tr><th>Fuente</th><th title="Acertados">✓</th><th title="Fallados">✗</th><th title="Pendientes">⏳</th><th>Acierto</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <div class="src-note">Cada fuente de un rumor cuenta por separado y el resultado (acertó / falló / no contar) lo decides tú al terminar el rumor, ya sea pasándolo a movimiento o cerrándolo.</div>
    ${recent ? `<div class="src-hist-title">Últimos rumores resueltos</div>${recent}` : ''}`;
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

// ═══════════════════════════════════════════════════════════════════
// ADMIN · FORMULARIO DE MOVIMIENTOS (autocompletado, validación, resumen)
// ═══════════════════════════════════════════════════════════════════
const M_TIPO_RULES = {
  'Alta':       { origen:'opt', destino:'req', lo:'Viene de', ld:'Ficha por', hint:'Un jugador ficha por un equipo. El origen es opcional (déjalo vacío si viene de agencia libre o no se sabe).' },
  'Baja':       { origen:'req', destino:'opt', lo:'Equipo del que sale', ld:'Destino ya conocido', hint:'Sale de su equipo y pasa a Agentes Libres (o Retirados). El destino solo si ya se sabe a dónde va.' },
  'Renovación': { origen:'opt', destino:'opt', oneOf:true, lo:'Equipo actual', ld:'Equipo con el que renueva', hint:'Sigue en el mismo equipo con nuevo contrato. Basta con rellenar un equipo.' },
  'Traspaso':   { origen:'req', destino:'req', lo:'Equipo Origen', ld:'Equipo Destino', hint:'Cambia de equipo de forma definitiva: sale de la plantilla de origen y entra en la de destino.' },
  'Cesión':     { origen:'req', destino:'req', lo:'Cedido por (origen)', ld:'Cedido a (destino)', hint:'Sigue perteneciendo al equipo de origen y juega cedido en el destino.' },
  'Retorno cesión': { origen:'req', destino:'req', lo:'Estaba cedido en', ld:'Vuelve a', hint:'Termina la cesión: sale del equipo donde estaba cedido y vuelve a su club.' }
};
const M_SPECIAL_TEAMS = NON_TEAM_ROSTERS;
let _mNamesCache = null;
let _mPlayerTimer = null;

function mEsc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function mGetNames() { if (!_mNamesCache) _mNamesCache = getAllPlayerNamesGlobal(); return _mNamesCache; }
function mEl(id) { return document.getElementById(id); }
// Si alguien escribe "Agentes libres" como equipo, se interpreta como "sin equipo":
// una Baja deja al jugador libre, un Alta desde agencia libre no tiene origen.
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

// Nombres parecidos al escrito (por errores de teclado, tildes o orden "Apellido Nombre")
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

// Si el jugador está libre porque se registró su BAJA, devuelve el equipo del que salió.
// Así, al darle de alta, el origen es ese equipo (y no "agentes libres"), y la baja
// y el alta se emparejan como un único movimiento.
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

// Ficha rápida de "¿quién es este jugador?" (la usan el formulario de movimientos y el de rumores)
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

// Rellena el origen con el equipo actual del jugador (sin pisar lo que el admin haya escrito a mano)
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

// Resumen en lenguaje normal de lo que va a ocurrir + avisos no bloqueantes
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


function goToPlantilla(team, e) {
  if(e) e.preventDefault();
  closeModal('modal-r-detail');
  
  document.querySelectorAll('.tab').forEach(b => {
    if(b.textContent.trim().toLowerCase() === 'equipos' || b.textContent.trim().toLowerCase() === 'plantillas') {
      setTab('plantillas', b);
    }
  });

  document.getElementById('sp').value = '';
  document.getElementById('fp-comp').value = '';
  document.getElementById('sp-equipo').value = team;

  renderPlantillas();
  // (Antes aquí se añadía una URL "#/equipo/..." falsa al historial aunque
  // solo se estaba filtrando Plantillas, y el atrás abría la ficha del
  // equipo en vez de volver. Ahora setTab registra la pestaña y basta.)
}

function copyTeamLink(team) {
  const url = location.origin + '/equipo/' + encodeURIComponent(team) + (currentEqpTeam===team && eqpSeasonYear ? '/'+eqpSeasonYear : '');
  navigator.clipboard.writeText(url).then(() => showToast('🔗 Enlace del equipo copiado'))
    .catch(() => showToast('No se pudo copiar el enlace'));
}

// ── EDITAR EQUIPO ──────────────────────────────────────────────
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

// Lista de equipos asociados que se está editando en el modal actual (se
// guarda aquí, en memoria, mientras el modal está abierto; se vuelca a
// TEAM_ASSOCIATES al pulsar "Guardar Cambios").
let editingTeamAssociates = [];

// Prepara el picker de "equipos asociados" del modal de edición de equipo:
// carga los asociados ya guardados de "team" y muestra un aviso si "team" es
// a su vez filial de otro equipo (esa relación se gestiona desde el padre).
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

// Añade a la lista el equipo escrito/elegido en el buscador. Debe ser un
// equipo existente (se compara contra la lista real de equipos, ignorando
// mayúsculas/acentos), distinto del que se está editando, distinto de su
// propio padre (si lo tiene) y no repetido.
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

// ── LOGOS DE EQUIPO ────────────────────────────────────────────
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

// Igual que getTeamLogoForYear pero para el NOMBRE: si esa temporada cae
// dentro del intervalo de años de alguno de los "Nombres anteriores"
// guardados para el equipo, se usa ese nombre; si no, su nombre actual.
function getTeamNameForYear(team, year) {
  if (!team || !year) return team;
  const hist = TEAM_ALIASES[team];
  if (hist && hist.length) {
    const match = hist.find(e => e.season && compHistoryEntryCoversYear(e, year) && (e.nombre || '').trim());
    if (match) return match.nombre.trim();
  }
  return team;
}

function getTeamLogo(team) {
  return TEAM_LOGOS[team] || null;
}

function teamLogoHtml(team, size, year) {
  let cls = 'team-logo';
  let sz = '28px';
  if (size === 'sm') { cls = 'team-logo-sm'; sz = '20px'; }
  if (size === 'lg') { cls = 'team-logo-lg'; sz = '52px'; }
  if (size === 'xl') { cls = 'team-logo-xl'; sz = '104px'; }

  const logo = year ? getTeamLogoForYear(team, year) : getTeamLogo(team);
  if (logo) return `<img class="${cls}" src="${logo}" alt="${team}" loading="lazy" decoding="async" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
    <div class="team-logo-placeholder" style="display:none; width:${sz}; height:${sz};">${(team[0]||'?').toUpperCase()}</div>`;
  return `<div class="team-logo-placeholder" style="width:${sz}; height:${sz};">${(team[0]||'?').toUpperCase()}</div>`;
}

// ── LOGOS DE COMPETICIÓN ───────────────────────────────────────
function getCompetitionLogo(compKey) {
  return COMPETITION_LOGOS[compKey] || null;
}

// Igual que getTeamLogoForYear pero para competiciones: si esa temporada
// tiene un logo propio guardado en el histórico (rebrandings tipo ACB →
// Liga Endesa), se usa ese; si no, se mantiene el logo ACTUAL de la
// competición.
function getCompetitionLogoForYear(compKey, year) {
  const hist = COMPETITION_LOGO_HISTORY[compKey];
  if (hist && hist.length && year) {
    const match = hist.find(e => parseSeasonEndYear(e.season) === year);
    if (match && match.logo) return match.logo;
  }
  return getCompetitionLogo(compKey);
}

// Nombre a mostrar de una competición en una temporada concreta: si esa
// temporada tiene un nombre propio guardado en el histórico (ej. "Liga
// Endesa" para ACB en cierta época), se usa ese; si no, el nombre/clave
// habitual de la competición.
function getCompetitionNameForYear(compKey, year) {
  const hist = COMPETITION_LOGO_HISTORY[compKey];
  if (hist && hist.length && year) {
    const match = hist.find(e => parseSeasonEndYear(e.season) === year);
    if (match && match.name) return match.name;
  }
  return compKey;
}

function compLogoHtml(compKey, size) {
  let cls = 'comp-logo';
  if (size === 'sm') cls = 'comp-logo-sm';
  if (size === 'lg') cls = 'comp-logo-lg';
  const logo = getCompetitionLogo(compKey);
  if (!logo) return '';
  return `<img class="${cls}" src="${logo}" alt="${compKey}" loading="lazy" decoding="async" onerror="this.style.display='none';">`;
}

// Badge de competición: igual que el <span class="comp-badge"> de siempre,
// pero con el mini-logo de la competición integrado si existe (actual, o el
// de esa temporada concreta si se pasa "year", p.ej. una etapa histórica).
function compBadgeHtml(compKey, year, extraStyle) {
  if (!compKey) return '';
  const cfg = getAllCompetitions().find(x => x.key === compKey);
  const cls = cfg && cfg.cls ? ' ' + cfg.cls : '';
  const logo = year ? getCompetitionLogoForYear(compKey, year) : getCompetitionLogo(compKey);
  const displayName = year ? getCompetitionNameForYear(compKey, year) : compKey;
  const logoHtml = logo ? `<img class="comp-badge-logo" src="${logo}" alt="" loading="lazy" decoding="async" onerror="this.style.display='none';">` : '';
  const style = extraStyle ? ` style="${extraStyle}"` : '';
  return `<span class="comp-badge${cls}"${style}>${logoHtml}${displayName}</span>`;
}

// Devuelve el escudo más adecuado para UNA ETAPA de carrera (stint), con esta
// prioridad, tal y como se pide en el editor de "Nombres anteriores":
//   1) El escudo de la temporada concreta (histórico por temporada del
//      equipo, TEAM_COMP_HISTORY) si hay alguna temporada con escudo propio
//      dentro del rango de años de la etapa.
//   2) Si no hay escudo de temporada, el escudo guardado para el nombre
//      antiguo con el que se jugó esa etapa (alias / "Nombres anteriores").
//   3) Si tampoco hay, el escudo actual del equipo.
//   4) Si no hay ningún escudo, un placeholder con la inicial.
// Un contrato "Two-Way" es siempre de un equipo NBA hacia su afiliado de
// G-League, nunca al revés; y una "Cedido" es siempre una etapa que cuelga
// del equipo que hace la cesión (dueño del jugador), no al contrario. Como
// no guardamos qué equipo es el "principal" en cada caso, esta función
// corrige el orden de forma genérica: si una etapa marcada "two_way" o
// "cedido" queda, en el orden guardado, por delante de otra etapa normal
// (sin vínculo especial) con la que se solapa en años, las intercambia —
// así la etapa especial siempre termina renderizándose justo DEBAJO del
// otro equipo en la línea de tiempo pública (nunca por encima), sea cual
// sea el orden manual que tuviera guardado. Recibe y devuelve el array en
// orden ASCENDENTE (más antiguo primero); el llamador se encarga de
// invertirlo para mostrar.
// OJO: el solape hay que medirlo en TEMPORADAS reales (con el mismo ajuste
// de stintSeasonRange que usan las plantillas históricas), no con el año de
// "Desde/Hasta" en bruto. Si no, dos etapas normales y consecutivas (p.ej.
// Equipo A hasta 2010 y Equipo B desde 2010, una sucesión normal de club) 
// comparten ese año-frontera en el dato y parecerían "solapadas" sin serlo,
// haciendo saltar la regla donde no toca.
function stintsOverlapYears(a, b) {
  const aRange = stintSeasonRange(a.from || 0, a.to || a.from || 9999);
  const bRange = stintSeasonRange(b.from || 0, b.to || b.from || 9999);
  return aRange.start <= bRange.end && bRange.start <= aRange.end;
}
function isNestedVinculo(v) {
  return v === 'two_way' || v === 'cedido';
}
function enforceNestedStintsBelowParent(list) {
  const arr = list.slice();
  // Un solo pase comprobando parejas ADYACENTES: si arreglásemos también
  // solapes con etapas más lejanas, una etapa especial podría acabar
  // "empujada" más allá de su pareja real (p.ej. saltando por encima de
  // otro equipo distinto ese mismo año, sin relación con ella). Con un solo
  // paso de intercambio local basta para corregir justo la inversión
  // (equipo normal ↔ etapa especial) que puede darse al lado.
  for (let i = 0; i < arr.length - 1; i++) {
    const a = arr[i], b = arr[i + 1];
    if (!isNestedVinculo(a.vinculo) && isNestedVinculo(b.vinculo) && stintsOverlapYears(a, b)) {
      arr[i] = b;
      arr[i + 1] = a;
    }
  }
  return arr;
}

function getStintLogoHtml(stint, size) {
  let cls = 'team-logo';
  let sz = '28px';
  if (size === 'sm') { cls = 'team-logo-sm'; sz = '20px'; }
  if (size === 'lg') { cls = 'team-logo-lg'; sz = '52px'; }

  const displayName = stint.aliasNombre || stint.team;
  let logo = null;

  const hist = TEAM_LOGO_HISTORY[stint.team];
  if (hist && hist.length) {
    const from = stint.from || 0;
    const to = stint.to || (new Date().getFullYear() + 1);
    const match = hist.find(e => {
      if (!e.logo) return false;
      const range = getCompHistoryEntryRange(e);
      return !!range && range.hi >= from && range.lo <= to;
    });
    if (match) logo = match.logo;
  }
  if (!logo && stint.aliasLogo) logo = stint.aliasLogo;
  if (!logo) logo = getTeamLogo(stint.team);

  if (logo) return `<img class="${cls}" src="${logo}" alt="${displayName}" loading="lazy" decoding="async" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
    <div class="team-logo-placeholder" style="display:none; width:${sz}; height:${sz};">${(displayName[0]||'?').toUpperCase()}</div>`;
  return `<div class="team-logo-placeholder" style="width:${sz}; height:${sz};">${(displayName[0]||'?').toUpperCase()}</div>`;
}

// Renderiza uno o varios escudos cuando el campo tiene varios equipos separados por coma (ej. "Real Madrid, Barça")
function teamLogosMultiHtml(str, size) {
  if (str && isNonTeam(str)) {
    const ret = /retirad/i.test(str);
    return `<span title="${ret ? 'Retirado' : 'Agente libre'}" style="display:inline-flex; align-items:center; justify-content:center; width:${size === 'sm' ? '20px' : '28px'}; height:${size === 'sm' ? '20px' : '28px'}; font-size:12px; flex-shrink:0;">${ret ? '🏁' : '🆓'}</span>`;
  }
  if (!str || str === '—') return teamLogoHtml(str || '', size);
  const teams = str.split(',').map(t => t.trim()).filter(Boolean);
  if (teams.length <= 1) return teamLogoHtml(teams[0] || str, size);
  return `<span style="display:inline-flex; align-items:center; gap:3px; flex-shrink:0;">${teams.map(t => teamLogoHtml(t, size)).join('')}</span>`;
}

// ── COMPETICIONES POR TEMPORADA (histórico por equipo) ─────────
// Cada fila representa una temporada, o un INTERVALO de temporadas
// seguidas si se rellena "Hasta" (ej. Desde "2010-11" Hasta "2015-16" para
// aplicar las mismas ligas a esas 6 temporadas de una vez, en lugar de
// crear una fila por cada una). El nombre y el escudo de cada época se
// llevan aparte, en sus propios apartados más abajo ("Nombres anteriores"
// y "Escudos anteriores"), cada uno con su propio intervalo de años.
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

// Añade una fila de historial ya rellenada con la temporada ANTERIOR a la
// última fila existente (ej. si la última empieza en "2023-24", añade
// "2022-23"), para no tener que teclearla a mano al ir hacia atrás en el
// tiempo. Si todavía no hay ninguna fila, añade una vacía. Si lo que
// necesitas es aplicar las mismas ligas a varias temporadas seguidas, usa
// mejor el campo "Hasta" de una sola fila en vez de añadir una por una.
function addTeamCompHistoryRowAuto() {
  const container = document.getElementById('eq-comp-history-list');
  const rows = container ? container.querySelectorAll('.tch-row') : [];
  const lastRow = rows.length ? rows[rows.length - 1] : null;
  const lastSeason = lastRow ? lastRow.querySelector('.tch-season').value.trim() : '';
  addTeamCompHistoryRow(prevSeasonLabel(lastSeason));
}

// Calcula la temporada anterior a una dada, conservando el formato
// (2 o 4 dígitos en el año final). Ej: "2023-24" -> "2022-23",
// "2023-2024" -> "2022-2023". Si no reconoce el formato, devuelve ''.
function prevSeasonLabel(season) {
  const m = (season || '').trim().match(/^(\d{4})\s*-\s*(\d{2,4})$/);
  if (!m) return '';
  const startYear = parseInt(m[1], 10);
  const prevStart = startYear - 1;
  const prevEndStr = (m[2].length === 4 || startYear % 100 === 0) ? String(startYear) : String(startYear).slice(-2);
  return `${prevStart}-${prevEndStr}`;
}

// Dado un nombre de competición escrito a mano en el histórico por
// temporada (ej. "BSL" o "Saporta"), devuelve la key ya existente si esa
// liga ya está dada de alta (comparando sin mayúsculas/minúsculas, para que
// "bsl" o "Bsl" se coloquen en la MISMA liga "BSL" en vez de crear un
// duplicado). Si no existe ninguna liga con ese nombre, la crea
// automáticamente como competición personalizada (igual que el botón "+
// Añadir" de Competiciones), para que aparezca de inmediato en el apartado
// de Ligas con el equipo ya colocado dentro.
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

// Reordena las filas de "Competiciones por temporada" de la MÁS RECIENTE a
// la MÁS ANTIGUA cada vez que se termina de escribir una fecha (o al abrir
// el equipo), para que al añadir una temporada suelta (no necesariamente la
// última) no haya que ir moviéndola a mano para tener buena visión de
// conjunto.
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

// ── ESCUDOS ANTERIORES (histórico por equipo) ───────────────────
// Apartado independiente de "Competiciones por temporada": un equipo puede
// haber cambiado de escudo (rebranding, patrocinador...) en momentos que no
// coinciden con un cambio de liga ni de nombre, así que su intervalo de
// años se gestiona aparte.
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

// ── NOMBRES ANTERIORES (histórico por equipo, con intervalo de años) ──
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

// ── PERFIL DE JUGADOR (posición, altura, nacionalidad, foto) ──
function getPlayerInfo(name) {
  return PLAYER_INFO[(name || '').toLowerCase()] || {};
}

function getPlayerNationalities(name) {
  const info = getPlayerInfo(name);
  return [info.nacionalidad, info.nacionalidad2].filter(Boolean);
}

function refreshNacionalidadList() {
  const dl = document.getElementById('nacionalidad-list');
  if (!dl) return;
  const set = new Set();
  Object.values(PLAYER_INFO).forEach(info => {
    if (info.nacionalidad) set.add(info.nacionalidad.trim());
    if (info.nacionalidad2) set.add(info.nacionalidad2.trim());
  });
  setHtmlIfChanged(dl, [...set].sort().map(n => `<option value="${n}">`).join(''));
}

function playerAvatarHtml(name, ini, onclickAttr) {
  const info = getPlayerInfo(name);
  const click = onclickAttr || '';
  const cursor = onclickAttr ? 'cursor:pointer;' : '';
  if (info.foto) {
    return `<div class="av" style="padding:0; overflow:hidden; ${cursor}" ${click}><img src="${info.foto}" alt="${name}" loading="lazy" decoding="async" style="width:100%; height:100%; object-fit:cover; border-radius:inherit;" onerror="this.parentElement.textContent='${ini}';"></div>`;
  }
  return `<div class="av" style="${cursor}" ${click}>${ini}</div>`;
}

// Cuando se renombra un equipo, su nombre viejo puede seguir escrito en
// muchos otros sitios: movimientos (altas/bajas), rumores, la trayectoria
// de cada jugador (sus etapas por equipo) y el palmarés/trofeos. Esta
// función reemplaza el nombre antiguo por el nuevo en TODOS esos sitios,
// para que un cambio de nombre no deje información "huérfana" ni rompa
// el histórico ya guardado.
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

// Al guardar las competiciones "actuales" de un equipo (los checkboxes de
// arriba del todo en Editar equipo), nos aseguramos de que también quede
// reflejado en su historial por temporada para la temporada en curso
// (calculada sola según la fecha de hoy, ver getCurrentSeasonLabel), para
// que el equipo aparezca ya desde ya en esa temporada al filtrar por ella
// en el apartado de Ligas — sin tener que añadir la fila a mano encima de
// marcar el checkbox. Si desmarcas una competición, también se quita de
// esa temporada (pero solo si la fila del histórico es de esa única
// temporada suelta; si forma parte de un intervalo "Desde/Hasta" de varias
// temporadas seguidas, no se toca automáticamente, para no borrar sin
// querer datos de OTRAS temporadas que comparten esa misma fila).
// "prevComps" son las competiciones que tenía el equipo ANTES de guardar
// (para saber cuáles se han desmarcado); pásalo como [] si es un equipo
// nuevo o no aplica.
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

// "Modo retroactivo": recorre TODOS los equipos ya existentes y aplica la
// misma lógica de arriba con lo que tengan marcado ahora mismo en
// competiciones actuales, por si se guardaron antes de tener esta función
// (así no hace falta abrir y volver a guardar cada equipo a mano).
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
}

// ── BÚSQUEDA GLOBAL ───────────────────────────────────────────
function renderGlobalSearch() {
  const q = normText(document.getElementById('global-search').value).trim();
  const panel = document.getElementById('global-results');
  if (!q || q.length < 2) { panel.style.display = 'none'; panel.innerHTML = ''; return; }

  const bc = { Alta:'b-alta', Baja:'b-baja', Renovación:'b-renovacion', Traspaso:'b-traspaso', Cesión:'b-cesion', 'Retorno cesión':'b-cesion', Rumor:'b-rumor' };
  const E = mEsc; // escapa texto para HTML y para atributos data-*

  // Clubes: al pinchar abre la ficha del club
  const tRes = getAllTeams()
    .filter(t => !M_SPECIAL_TEAMS.includes(t) && normText(t).includes(q))
    .sort((x, y) => (normText(x).startsWith(q) ? 0 : 1) - (normText(y).startsWith(q) ? 0 : 1) || x.localeCompare(y))
    .slice(0, 4);
  // Rumores y movimientos
  const rRes = rumors.filter(r => normText(r.jugador+r.origen+r.destino+r.desc).includes(q)).slice(0, 4);
  const mRes = movements.filter(m => normText(m.jugador+m.origen+m.destino).includes(q)).slice(0, 4);
  // Jugadores: al pinchar abre la ficha del jugador (sin duplicados)
  const pRes = [];
  const seen = new Set();
  Object.entries(ROSTERS).forEach(([team, players]) => {
    players.forEach(p => {
      const k = p.n.toLowerCase();
      if (!seen.has(k) && normText(p.n).includes(q)) { seen.add(k); pRes.push({ name: p.n, team, contrato: p.c, startsWith: normText(p.n).startsWith(q) }); }
    });
  });
  pRes.sort((x, y) => (y.startsWith - x.startsWith));
  const pResSliced = pRes.slice(0, 5);

  if (!rRes.length && !mRes.length && !pResSliced.length && !tRes.length) {
    panel.style.display = 'block';
    panel.innerHTML = `<div class="search-results-panel"><div style="padding:16px; text-align:center; color:var(--text-sub); font-size:14px;">Sin resultados para "${E(q)}"</div></div>`;
    return;
  }

  let html = '<div class="search-results-panel">';

  if (tRes.length) {
    html += `<div class="search-section-title">🏟️ Clubes (${tRes.length})</div>`;
    html += tRes.map(t => `
      <div class="search-result-item" data-team="${E(t)}" onclick="goToTeamFromSearch(this.dataset.team)">
        <div class="sri-icon mov"><svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6"/></svg></div>
        <div style="flex:1"><div class="sri-main">${E(t)}</div><div class="sri-sub">${(ROSTERS[t] || []).length} en plantilla · Abrir ficha del club</div></div>
      </div>`).join('');
  }

  if (pResSliced.length) {
    html += `<div class="search-section-title">🏀 Jugadores (${pResSliced.length})</div>`;
    html += pResSliced.map(p => `
      <div class="search-result-item" data-player="${E(p.name)}" onclick="goToPlayerFromSearch(this.dataset.player)">
        <div class="sri-icon player"><svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg></div>
        <div style="flex:1"><div class="sri-main">${E(p.name)}</div><div class="sri-sub">${E(p.team)}</div></div>
        <span class="sri-tag" style="background:var(--c-gray-bg);color:var(--text-sub);">${E(p.contrato||'—')}</span>
      </div>`).join('');
  }

  if (mRes.length) {
    html += `<div class="search-section-title">✅ Movimientos oficiales (${mRes.length})</div>`;
    html += mRes.map(m => `
      <div class="search-result-item" data-player="${E(m.jugador)}" onclick="goToPlayerFromSearch(this.dataset.player)">
        <div class="sri-icon mov"><svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg></div>
        <div style="flex:1"><div class="sri-main">${E(m.jugador)}</div><div class="sri-sub">${E(m.origen)} → ${E(m.destino)}</div></div>
        <span class="sri-tag badge ${bc[m.tipo]||'b-falta'}">${E(m.tipo)}</span>
      </div>`).join('');
  }

  if (rRes.length) {
    html += `<div class="search-section-title">💬 Rumores (${rRes.length})</div>`;
    html += rRes.map(r => `
      <div class="search-result-item" onclick="viewRumor(${r.id}); clearGlobalSearch();">
        <div class="sri-icon rumor"><svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg></div>
        <div style="flex:1"><div class="sri-main">${E(r.jugador)}</div><div class="sri-sub">${E(r.origen)} → ${E(r.destino)}</div></div>
        <span class="sri-tag" style="background:var(--c-amber-bg);color:var(--c-amber);">${E(r.fiabilidad)}</span>
      </div>`).join('');
  }

  html += '</div>';
  panel.innerHTML = html;
  panel.style.display = 'block';
}

// Abren la ficha (página) del jugador / del club desde el buscador de arriba
function goToPlayerFromSearch(name) { clearGlobalSearch(); showPlayerPage(name); }
function goToTeamFromSearch(team) { clearGlobalSearch(); showTeamPage(team); }

function clearGlobalSearch() {
  document.getElementById('global-search').value = '';
  document.getElementById('global-results').style.display = 'none';
}

function goToPlantillaFromSearch(team) {
  clearGlobalSearch();
  document.querySelectorAll('.tab').forEach(b => { if(b.textContent.trim() === 'Plantillas') setTab('plantillas', b); });
  document.getElementById('sp').value = '';
  document.getElementById('sp-equipo').value = team;
  renderPlantillas();
}

function goToMovSearch(jugador) {
  clearGlobalSearch();
  document.querySelectorAll('.tab').forEach(b => { if(b.textContent.trim() === 'Movimientos') setTab('movimientos', b); });
  document.getElementById('sm').value = jugador;
  renderMov();
}

// Cerrar búsqueda global al hacer clic fuera
document.addEventListener('click', e => {
  if (!e.target.closest('.global-search-wrap') && !e.target.closest('#global-results')) {
    document.getElementById('global-results').style.display = 'none';
  }
});

// Atajo teclado Cmd/Ctrl+K
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
    e.preventDefault();
    document.getElementById('global-search').focus();
    document.getElementById('global-search').select();
  }
  if (e.key === 'Escape') clearGlobalSearch();
});

// ── TOAST / DESHACER ──────────────────────────────────────────
let toastTimers = {};
let _toastSeq = 0;
const TOAST_MAX_VISIBLE = 4;

function showToast(msg, undoFn, duration = 5000) {
  // Id único por contador. Antes era Date.now(): dos avisos creados en el mismo milisegundo compartían id, el segundo
  // pisaba el temporizador del primero y ese primero se quedaba en pantalla para siempre.
  const id = ++_toastSeq;
  const container = document.getElementById('toast-container');
  // Red de seguridad: nunca más de TOAST_MAX_VISIBLE avisos a la vez (se cierran los más antiguos).
  Object.keys(toastTimers).map(Number).sort((a, b) => a - b).slice(0, Math.max(0, Object.keys(toastTimers).length - (TOAST_MAX_VISIBLE - 1))).forEach(oldId => dismissToast(oldId));
  const div = document.createElement('div');
  div.className = 'toast';
  div.style.position = 'relative';
  div.title = 'Clic para cerrar';
  div.addEventListener('click', e => { if (!e.target.closest('.toast-undo')) dismissToast(id); });
  div.innerHTML = `
    <span style="flex:1">${msg}</span>
    ${undoFn ? `<button class="toast-undo" onclick="undoToast(${id})">Deshacer</button>` : ''}
    <div class="toast-progress" id="tp-${id}" style="width:100%"></div>
  `;
  container.appendChild(div);
  requestAnimationFrame(() => div.classList.add('show'));

  // Barra de progreso
  const bar = div.querySelector(`#tp-${id}`);
  if (bar) { bar.style.transition = `width ${duration}ms linear`; setTimeout(() => bar.style.width = '0%', 30); }

  const timer = setTimeout(() => { commitToast(id); }, duration);
  toastTimers[id] = { timer, undoFn, el: div };
  return id;
}

function undoToast(id) {
  const t = toastTimers[id];
  if (!t) return;
  clearTimeout(t.timer);
  if (t.undoFn) t.undoFn();
  dismissToast(id);
  showToast('✓ Acción deshecha', null, 2500);
}

function commitToast(id) {
  const t = toastTimers[id];
  if (!t) return;
  if (t.commitFn) t.commitFn();
  dismissToast(id);
}

function dismissToast(id) {
  const t = toastTimers[id];
  if (!t) return;
  clearTimeout(t.timer);
  t.el.classList.remove('show');
  setTimeout(() => t.el.remove(), 300);
  delete toastTimers[id];
}

// Versiones de delete con toast+undo
function delMovWithUndo(id) {
  const m = movements.find(x => x.id === id);
  if (!m) return;
  const backup = JSON.parse(JSON.stringify(m));
  movements = movements.filter(x => x.id !== id);
  recomputePlayerRoster(m.jugador); // deshace el efecto de este movimiento en la plantilla
  updateStats(); renderMov(); renderPlantillas(); saveData();
  showToast(`🗑 Movimiento de ${m.jugador} eliminado`, () => {
    movements.unshift(backup);
    recomputePlayerRoster(backup.jugador); // restaura la plantilla al deshacer el borrado
    updateStats(); renderMov(); renderPlantillas(); saveData();
  });
}

function delRumorWithUndo(id) {
  const r = rumors.find(x => x.id === id);
  if (!r) return;
  const backup = JSON.parse(JSON.stringify(r));
  rumors = rumors.filter(x => x.id !== id);
  updateStats(); renderRumores(); renderPlantillas(); saveData();
  showToast(`🗑 Rumor de ${r.jugador} eliminado`, () => {
    rumors.unshift(backup);
    updateStats(); renderRumores(); renderPlantillas(); saveData();
  });
}

// ── AGENTES LIBRES ────────────────────────────────────────────
let faYear = 'todos';
window.faLimit = 20; // Límite inicial de paginación

function selectFaYear(btn) {
  document.querySelectorAll('.fa-year-btn').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  faYear = btn.dataset.year;
  window.faLimit = 20;
  renderAgentes();
}

function populateFaNacionalidadSelect() {
  const sel = document.getElementById('fa-nacionalidad');
  if (!sel) return;
  const cur = sel.value;
  const set = new Set();
  Object.values(PLAYER_INFO).forEach(info => {
    if (info.nacionalidad) set.add(info.nacionalidad.trim());
    if (info.nacionalidad2) set.add(info.nacionalidad2.trim());
  });
  sel.innerHTML = `<option value="">Todas las nacionalidades</option>` + [...set].sort().map(n => `<option value="${n}">${n}</option>`).join('');
  if ([...set].includes(cur)) sel.value = cur;
}

function playerMatchesYear(p, year) {
  if (year === 'todos') return true; // todos los jugadores, sin excepción
  if (year === 'sin') return !p.c || p.c === '—' || (p.c && !p.c.match(/\d{4}/) && !p.c.startsWith('DT')); // sin fecha de contrato
  return p.c && p.c.includes(year);
}

function renderAgentes() {
  const q = normText(document.getElementById('fa-search').value);
  const fe = normText(document.getElementById('fa-equipo-search').value).trim();
  const fpos = document.getElementById('fa-posicion') ? document.getElementById('fa-posicion').value : '';
  const fnac = document.getElementById('fa-nacionalidad') ? document.getElementById('fa-nacionalidad').value : '';

  const rows = [];

  // ── RENDIMIENTO: evita recorrer `rumors` entero por cada jugador
  // (antes era O(jugadores × rumores) en cada render de esta pestaña). ──
  const rumorsByPlayer = {};
  rumors.forEach(r => {
    const key = r.jugador.toLowerCase();
    if (!rumorsByPlayer[key]) rumorsByPlayer[key] = [];
    rumorsByPlayer[key].push(r);
  });
  const getPlayerRumors = name => rumorsByPlayer[name.toLowerCase()] || [];

  // Jugadores con contrato expirante en sus equipos actuales
  Object.entries(ROSTERS).forEach(([team, players]) => {
    if (team === 'AGENTES LIBRES' || team === 'RETIRADOS') return;
    if (fe && !teamMatchesSearchQuery(team, fe)) return;
    players.forEach(p => {
      if (!playerMatchesYear(p, faYear)) return;
      if (q && !normText(p.n).includes(q) && !normText(team).includes(q)) return;
      const isCoach = p.c && p.c.startsWith('DT');
      const playerRumors = getPlayerRumors(p.n);
      rows.push({ name: p.n, team, contrato: p.c || '—', isCoach, rumores: playerRumors, status: 'expira' });
    });
  });

  // Agentes libres (Baja confirmada) — solo en "sin contrato" o "todos"
  if (faYear === 'sin' || faYear === 'todos') {
    if (!fe || normText('AGENTES LIBRES').includes(fe)) {
      (ROSTERS['AGENTES LIBRES'] || []).forEach(p => {
        if (q && !normText(p.n).includes(q) && !normText(p.exTeam||'').includes(q)) return;
        const playerRumors = getPlayerRumors(p.n);
        rows.push({ name: p.n, team: p.exTeam || '—', contrato: 'FA', isCoach: p.isDt || false, rumores: playerRumors, status: 'fa' });
      });
    }
  }

  // Retirados — solo en "sin contrato" o "todos"
  if (faYear === 'sin' || faYear === 'todos') {
    if (!fe || normText('RETIRADOS').includes(fe)) {
      (ROSTERS['RETIRADOS'] || []).forEach(p => {
        if (q && !normText(p.n).includes(q) && !normText(p.exTeam||'').includes(q)) return;
        const playerRumors = getPlayerRumors(p.n);
        rows.push({ name: p.n, team: p.exTeam || '—', contrato: 'RETIRADO', isCoach: p.isDt || false, rumores: playerRumors, status: 'ret' });
      });
    }
  }

  // Deduplicar por nombre: FA y RET tienen prioridad sobre 'expira'
  const seen = new Map();
  const deduped = [];
  // Primero pasar FA/RET para que queden como "ganadores"
  rows.filter(r => r.status !== 'expira').forEach(r => {
    seen.set(r.name.toLowerCase(), true);
    deduped.push(r);
  });
  rows.filter(r => r.status === 'expira').forEach(r => {
    if (!seen.has(r.name.toLowerCase())) {
      seen.set(r.name.toLowerCase(), true);
      deduped.push(r);
    }
  });
  let rows2 = deduped;

  // Filtro por posición y nacionalidad (usan el perfil del jugador)
  if (fpos || fnac) {
    rows2 = rows2.filter(r => {
      const info = getPlayerInfo(r.name);
      if (fpos && info.posicion !== fpos) return false;
      if (fnac) {
        const nacs = [info.nacionalidad, info.nacionalidad2].filter(Boolean);
        if (!nacs.includes(fnac)) return false;
      }
      return true;
    });
  }

  // Summary pills
  const summaryEl = document.getElementById('agentes-summary');
  const faCount = rows2.filter(r => r.status === 'fa').length;
  const retCount = rows2.filter(r => r.status === 'ret').length;
  summaryEl.innerHTML = `
    <div style="display:flex; gap:8px; flex-wrap:wrap;">
      <span class="count-pill">${rows2.length} jugadores</span>
      <span class="count-pill warn">${rows2.filter(r=>r.contrato.includes('2026')).length} expiran 2026</span>
      ${faCount ? `<span class="count-pill" style="background:var(--c-red-bg);color:var(--c-red)">${faCount} agentes libres</span>` : ''}
      ${retCount ? `<span class="count-pill" style="background:var(--c-gray-bg);color:var(--text-sub)">${retCount} retirados</span>` : ''}
      <span class="count-pill" style="background:var(--c-amber-bg);color:var(--c-amber)">${rows2.filter(r=>r.rumores.length>0).length} con rumores</span>
    </div>`;

  const tb = document.getElementById('agentes-tbody');
  if (!rows2.length) {
    tb.innerHTML = `<tr><td colspan="5" class="empty">No hay jugadores que coincidan</td></tr>`;
    return;
  }

  const sortedRows = getSortedAgentes(rows2);
  const toShow = sortedRows.slice(0, window.faLimit); // Paginación
  const ini = s => s.split(' ').slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
  let html = toShow.map(r => {
    let contClass, contLabel;
    if (r.status === 'ret') {
      contClass = 'style="background:var(--c-gray-bg);color:var(--text-sub);padding:3px 8px;border-radius:6px;font-size:12px;font-weight:600;"';
      contLabel = '🏁 Retirado';
    } else if (r.status === 'fa') {
      contClass = 'style="background:var(--c-red-bg);color:var(--c-red);padding:3px 8px;border-radius:6px;font-size:12px;font-weight:600;"';
      contLabel = '🆓 Agente Libre';
    } else {
      const exp = r.contrato.includes('2026');
      const noC = r.contrato === '—' || r.contrato === 'DT';
      contClass = exp ? 'style="background:var(--c-amber-bg);color:var(--c-amber);padding:3px 8px;border-radius:6px;font-size:12px;font-weight:600;"'
                    : noC ? 'style="background:var(--c-gray-bg);color:var(--text-sub);padding:3px 8px;border-radius:6px;font-size:12px;"'
                    : 'style="background:var(--bg-app);color:var(--text-sub);padding:3px 8px;border-radius:6px;font-size:12px;"';
      contLabel = r.contrato;
    }

    const teamLabel = r.status === 'fa' || r.status === 'ret'
      ? `<div style="display:flex;align-items:center;gap:6px;">${teamLogoHtml(r.team,'sm')}<span style="color:var(--text-sub)">${r.team}</span><span style="font-size:10px;color:var(--text-sub);opacity:0.7">(ex)</span></div>`
      : `<div style="display:flex;align-items:center;gap:6px;">${teamLogoHtml(r.team,'sm')}<span>${r.team}</span></div>`;

    const safeN = r.name.replace(/'/g, "\\'");
    const rumorHtml = r.rumores.length
      ? r.rumores.map(ru => `<span class="badge b-rumor" style="font-size:11px;cursor:pointer;" onclick="viewRumor(${ru.id})">${ru.destino !== r.team ? '→ '+ru.destino : '~ '+ru.origen}</span>`).join(' ')
      : '<span style="font-size:12px;color:var(--text-sub)">—</span>';
    return `<tr style="${r.status === 'ret' ? 'opacity:0.65;' : ''}">
      <td><div class="player-cell">${playerAvatarHtml(r.name, ini(r.name), `onclick="showPlayerPage('${safeN}')"`)}<span style="font-weight:600;cursor:pointer;color:var(--c-blue);" onclick="showPlayerPage('${safeN}')">${r.name}</span>${r.isCoach ? getDtBadgeHtml() : ''}</div></td>
      <td style="font-weight:500">${teamLabel}</td>
      <td><span ${contClass}>${contLabel}</span></td>
      <td>${r.isCoach ? '<span class="badge b-falta">Entrenador</span>' : '<span class="badge b-renovacion">Jugador</span>'}</td>
      <td>${rumorHtml}</td>
      <td>
        <div class="td-actions">
          <button class="action-btn" onclick="showPlayerPage('${safeN}')" title="Ver perfil">
            <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
          </button>
          <button class="action-btn del" onclick="deleteAgentRow('${safeN}','${r.status}')" title="Eliminar jugador">
            <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"></path></svg>
          </button>
        </div>
      </td>
    </tr>`;
  }).join('');

  // Botón Cargar Más
  if (sortedRows.length > window.faLimit) {
    html += `<tr><td colspan="6" style="text-align:center; padding:20px; border-bottom:none;">
      <button class="load-more-btn" style="margin:0 auto; width:auto; padding:0 20px;" onclick="window.faLimit += 20; renderAgentes()">
        ⬇ Cargar más jugadores (${sortedRows.length - window.faLimit} restantes)
      </button>
    </td></tr>`;
  }
  tb.innerHTML = html;
}

// ── ESTADÍSTICAS / GRÁFICOS ───────────────────────────────────
let currentChart = 'actividad';

function selectChart(btn) {
  document.querySelectorAll('.stat-toggle-btn').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  currentChart = btn.dataset.chart;
  renderChart();
}

function populateStatsLigaSelect() {
  const sel = document.getElementById('stats-liga');
  const chartSel = document.getElementById('chart-liga');
  const fmSel = document.getElementById('fm-liga');
  const cur = sel ? sel.value : '';
  const curChart = chartSel ? chartSel.value : '';
  const curFm = fmSel ? fmSel.value : '';
  const allComps = new Set();
  Object.values(TEAM_COMPETITIONS).forEach(comps => comps.forEach(c => allComps.add(c)));
  const opts = `<option value="">Todas las ligas</option>` +
    [...allComps].sort().map(c => `<option value="${c}">${c}</option>`).join('');
  if (sel && setHtmlIfChanged(sel, opts)) { if ([...allComps].includes(cur)) sel.value = cur; }
  if (chartSel && setHtmlIfChanged(chartSel, opts)) { if ([...allComps].includes(curChart)) chartSel.value = curChart; }
  if (fmSel && setHtmlIfChanged(fmSel, opts)) { if ([...allComps].includes(curFm)) fmSel.value = curFm; }
}

// Filtro para la Capa 1 (KPIs + widgets) — usa stats-liga
function getFilteredTeams() {
  const liga = document.getElementById('stats-liga') ? document.getElementById('stats-liga').value : '';
  if (!liga) return null;
  return new Set(
    Object.entries(TEAM_COMPETITIONS)
      .filter(([, comps]) => comps.includes(liga))
      .map(([team]) => team)
  );
}

// Filtro para la Capa 2 (gráficos detallados) — usa chart-liga
// Extrae el año de FIN de una temporada en cualquier formato habitual
// ("2024-25", "2024-2025", "2024/25", "2025"...) para poder compararla
// con el "año" que usan las tablas de salarios (que siempre es el año de fin).
function parseSeasonEndYear(str) {
  const nums = String(str || '').match(/\d{2,4}/g);
  if (!nums || !nums.length) return null;
  if (nums.length === 1) return nums[0].length === 4 ? parseInt(nums[0], 10) : null;
  let start = nums[0];
  let end = nums[1];
  if (start.length === 2) start = '20' + start;
  const startYear = parseInt(start, 10);
  if (end.length === 4) return parseInt(end, 10);
  // "end" viene en 2 dígitos (ej. "99-00" o "24-25"): reconstruimos el año
  // completo usando el siglo del año de inicio, pero si el valor de 2
  // dígitos es MENOR que los 2 últimos dígitos del año de inicio, es que
  // la temporada cruza un cambio de siglo (ej. "1999-00" -> 2000, no 1900).
  const century = Math.floor(startYear / 100) * 100;
  const startLow2 = startYear % 100;
  const endLow2 = parseInt(end, 10);
  let endYear = century + endLow2;
  if (endLow2 < startLow2) endYear += 100;
  return endYear;
}

// Rango de años de FIN de temporada [lo, hi] que cubre una entrada del
// histórico por temporada de un equipo. Si la entrada tiene "seasonTo"
// (para cubrir varias temporadas seguidas con un solo tramo, ej. "2010-11"
// a "2015-16" con las mismas ligas), cubre desde "season" hasta "seasonTo"
// ambas incluidas; si no tiene "seasonTo", cubre solo esa única temporada.
function getCompHistoryEntryRange(entry) {
  const startY = parseSeasonEndYear(entry.season);
  if (startY == null) return null;
  const endY = entry.seasonTo ? parseSeasonEndYear(entry.seasonTo) : startY;
  if (endY == null) return { lo: startY, hi: startY };
  return { lo: Math.min(startY, endY), hi: Math.max(startY, endY) };
}

// ¿La entrada de histórico "entry" cubre la temporada que termina en "year"?
function compHistoryEntryCoversYear(entry, year) {
  const range = getCompHistoryEntryRange(entry);
  return !!range && year >= range.lo && year <= range.hi;
}

// Devuelve las competiciones de un equipo en una temporada concreta usando
// ÚNICAMENTE su historial por temporada (TEAM_COMP_HISTORY). Si esa
// temporada concreta no está indicada explícitamente en el histórico del
// equipo, se considera que el equipo NO perteneció a ninguna liga esa
// temporada (no se usa como reserva lo que el equipo juega actualmente),
// para que en Ligas/Mapa/Plantillas históricas solo aparezcan los equipos
// realmente documentados para esa temporada concreta.
function getTeamCompsForYear(team, year) {
  if (!team) return [];
  const teamLower = team.trim().toLowerCase();

  // Buscar el equipo en el historial sin importar mayúsculas o espacios extra
  const histKey = Object.keys(TEAM_COMP_HISTORY).find(k => k.trim().toLowerCase() === teamLower);
  const hist = histKey ? TEAM_COMP_HISTORY[histKey] : null;
  if (hist && hist.length) {
    const match = hist.find(e => compHistoryEntryCoversYear(e, year));
    if (match) return match.comps || [];
  }

  // Sin entrada explícita para esa temporada: no se le asigna ninguna liga.
  return [];
}

// Igual que getTeamCompsForYear pero para el escudo: si esa temporada tiene
// un logo propio guardado en "Escudos anteriores" (dentro de un tramo de
// una o varias temporadas), se usa ese; si no, se mantiene el logo ACTUAL
// del equipo (no desaparece el escudo por no tener uno histórico).
function getTeamLogoForYear(team, year) {
  const match = findTeamLogoHistoryEntry(team, year);
  if (match) return match.logo;
  return getTeamLogo(team);
}

// Busca en "Escudos anteriores" (TEAM_LOGO_HISTORY) la entrada cuyo
// intervalo cubre "year", sin caer al logo actual si no hay coincidencia
// (a diferencia de getTeamLogoForYear). Devuelve la entrada completa o
// null. La reutilizan tanto getTeamLogoForYear como getStintLogoHtml y el
// cálculo del escudo al asignar un "nombre anterior" a una etapa.
function findTeamLogoHistoryEntry(team, year) {
  const hist = TEAM_LOGO_HISTORY[team];
  if (!hist || !hist.length || !year) return null;
  return hist.find(e => e.logo && compHistoryEntryCoversYear(e, year)) || null;
}

function getChartFilteredTeams() {
  const liga = document.getElementById('chart-liga') ? document.getElementById('chart-liga').value : '';
  if (!liga) return null;
  return new Set(
    Object.entries(TEAM_COMPETITIONS)
      .filter(([, comps]) => comps.includes(liga))
      .map(([team]) => team)
  );
}

function getChartLigaLabel() {
  const sel = document.getElementById('chart-liga');
  return sel && sel.value ? ` — ${sel.value}` : '';
}

function renderStatsDashboard() {
  renderKPIs();
  renderWidgetDonut();
  renderWidgetPodio();
  renderQuickCompSelects();
  renderQuickComp();
  renderChart();
}

// ── Helpers salario ──
const _parseSalary = s => {
  if (!s) return 0;
  s = s.toString().replace(/,/g,'').replace(/\s/g,'').toUpperCase();
  if (s.endsWith('M')) return parseFloat(s) * 1_000_000;
  if (s.endsWith('K')) return parseFloat(s) * 1_000;
  return parseFloat(s) || 0;
};
const _formatSalary = n => {
  if (n >= 1_000_000) return (n/1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return Math.round(n/1_000) + 'K';
  return n.toString();
};

// Mini sparkline SVG inline (array de valores → SVG path)
function miniSparkline(vals, color) {
  if (!vals || vals.length < 2) return '';
  const max = Math.max(...vals, 1);
  const W = 100, H = 24;
  const pts = vals.map((v, i) => {
    const x = (i / (vals.length - 1)) * W;
    const y = H - (v / max) * H * 0.9;
    return `${x},${y}`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="kpi-sparkline">
    <polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.7"/>
    <polyline points="0,${H} ${pts.join(' ')} ${W},${H}" fill="${color}" opacity="0.12" stroke="none"/>
  </svg>`;
}

function renderKPIs() {
  const filteredTeams = getFilteredTeams();
  const el = document.getElementById('dashboard-kpis');
  if (!el) return;

  let totalGasto = 0;
  let topJugador = { name: '—', sal: 0, team: '' };
  let totalMovs = 0;
  const movsPerDay = {}; // para sparkline temporal

  movements.forEach(m => {
    if (m.cancelado) return;
    const team = m.destino && m.destino !== '—' ? m.destino : m.origen;
    if (!team || team === '—') return;
    let valid = !filteredTeams || team.split(',').map(t=>t.trim()).some(t => filteredTeams.has(t));
    if (!valid) return;
    totalMovs++;
    const dayKey = m.fecha || 'Hoy';
    movsPerDay[dayKey] = (movsPerDay[dayKey] || 0) + 1;
    if (m.salario) {
      const sNum = _parseSalary(m.salario);
      totalGasto += sNum;
      if (sNum > topJugador.sal) topJugador = { name: m.jugador, sal: sNum, team: team.split(',')[0] };
    }
  });

  let exp2026 = 0, totalPlantilla = 0;
  Object.entries(ROSTERS).forEach(([team, players]) => {
    if (isNonTeam(team)) return;
    if (filteredTeams && !filteredTeams.has(team)) return;
    totalPlantilla += players.length;
    exp2026 += players.filter(p => p.c && p.c.includes('2026') && !p.c.startsWith('DT')).length;
  });
  const pctExp = totalPlantilla > 0 ? Math.round((exp2026 / totalPlantilla) * 100) : 0;

  // Sparklines (valores sintéticos para ilustrar tendencia por tipo)
  const tiposCount = ['Alta','Baja','Renovación','Traspaso'].map(t =>
    activeMovements().filter(m => m.tipo === t && (!filteredTeams || filteredTeams.has(m.origen) || filteredTeams.has(m.destino))).length
  );
  const expirByTeam = Object.entries(ROSTERS).map(([team, players]) =>
    (!isNonTeam(team) && (!filteredTeams || filteredTeams.has(team))) ? players.filter(p => p.c && p.c.includes('2026')).length : 0
  ).filter(v => v > 0).slice(0,8);

  const cards = [
    {
      accent: 'var(--c-green)', accentBg: 'var(--c-green-bg)',
      icon: `<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>`,
      title: 'Inversión Total Mercado',
      value: totalGasto > 0 ? _formatSalary(totalGasto) + ' €' : '0 €',
      valueColor: 'var(--c-green)',
      sparkline: miniSparkline(tiposCount, 'var(--c-green)'),
      sub: 'En movimientos registrados',
      trend: null
    },
    {
      accent: 'var(--brand-orange)', accentBg: 'var(--brand-orange-bg)',
      icon: `<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>`,
      title: 'Movimientos Oficiales',
      value: totalMovs,
      valueColor: 'var(--text-main)',
      sparkline: miniSparkline(Object.values(movsPerDay).slice(-8), 'var(--brand-orange)'),
      sub: 'Altas, Bajas, Renovaciones…',
      trend: null
    },
    {
      accent: 'var(--c-amber)', accentBg: 'var(--c-amber-bg)',
      icon: `<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`,
      title: 'Contratos Expiran 2026',
      value: exp2026 + ' jugs',
      valueColor: 'var(--c-amber)',
      sparkline: miniSparkline(expirByTeam, 'var(--c-amber)'),
      sub: `${pctExp}% de la plantilla activa`,
      trend: pctExp > 30 ? {cls:'down', label:'⚠ Alto'} : pctExp > 15 ? {cls:'neutral', label:'~ Medio'} : {cls:'up', label:'✓ Bajo'}
    },
    {
      accent: 'var(--brand-purple)', accentBg: 'var(--brand-purple-bg)',
      icon: `<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>`,
      title: 'Contrato Más Alto Registrado',
      value: topJugador.name === '—' ? '—' : topJugador.name,
      valueColor: 'var(--brand-purple)',
      valueFontSize: topJugador.name.length > 14 ? '16px' : '22px',
      sparkline: '',
      sub: topJugador.sal > 0 ? _formatSalary(topJugador.sal) + ' € · ' + topJugador.team : 'Ninguno registrado',
      trend: null
    }
  ];

  el.innerHTML = cards.map(c => `
    <div class="kpi-card" style="--kpi-accent:${c.accent}; --kpi-accent-bg:${c.accentBg};">
      <div class="kpi-header">
        <span class="kpi-title">${c.title}</span>
        <div class="kpi-icon">${c.icon}</div>
      </div>
      <span class="kpi-value" style="color:${c.valueColor}; ${c.valueFontSize ? 'font-size:'+c.valueFontSize : ''}">${c.value}</span>
      ${c.sparkline ? `<div class="kpi-sparkline">${c.sparkline}</div>` : '<div style="height:8px"></div>'}
      <div class="kpi-sub">
        <span>${c.sub}</span>
        ${c.trend ? `<span class="kpi-trend ${c.trend.cls}">${c.trend.label}</span>` : ''}
      </div>
    </div>
  `).join('');
}

// ── WIDGET: Donut de tipos de movimiento ──
function renderWidgetDonut() {
  const el = document.getElementById('widget-donut');
  if (!el) return;
  const filteredTeams = getFilteredTeams();
  const TIPOS = [
    { key:'Alta',      color:'var(--c-green)', label:'Altas' },
    { key:'Baja',      color:'var(--c-red)', label:'Bajas' },
    { key:'Renovación',color:'var(--c-blue)', label:'Renovaciones' },
    { key:'Traspaso',  color:'var(--brand-purple)', label:'Traspasos' },
    { key:'Cesión',    color:'var(--c-amber)', label:'Cesiones' },
    { key:'Retorno cesión', color:'var(--c-gray)', label:'Retornos de cesión' },
  ];
  const counts = TIPOS.map(t => ({
    ...t,
    val: activeMovements().filter(m => m.tipo === t.key && (!filteredTeams || filteredTeams.has(m.origen) || filteredTeams.has(m.destino))).length
  })).filter(t => t.val > 0);

  if (!counts.length) {
    el.innerHTML = '<div style="color:var(--text-sub); font-size:13px; text-align:center; padding:1rem;">Sin datos</div>';
    return;
  }

  const total = counts.reduce((s, t) => s + t.val, 0);
  const R = 48, CX = 56, CY = 56, STROKE = 16;
  const circumference = 2 * Math.PI * R;
  let offset = 0;
  const segments = counts.map(t => {
    const frac = t.val / total;
    const dash = frac * circumference;
    const gap = circumference - dash;
    const seg = { ...t, frac, dash, gap, offset };
    offset += dash;
    return seg;
  });

  const svgSegments = segments.map(s => `
    <circle cx="${CX}" cy="${CY}" r="${R}" fill="none"
      stroke="${s.color}" stroke-width="${STROKE}"
      stroke-dasharray="${s.dash} ${s.gap}"
      stroke-dashoffset="${-s.offset + circumference * 0.25}"
      opacity="0.9"/>
  `).join('');

  el.innerHTML = `<div class="donut-wrap" style="gap:24px;">
    <svg class="donut-svg" width="112" height="112" viewBox="0 0 112 112">
      <circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="var(--border)" stroke-width="${STROKE}"/>
      ${svgSegments}
      <text x="${CX}" y="${CY+6}" text-anchor="middle" font-size="18" font-weight="800" fill="var(--text-main)">${total}</text>
    </svg>
    <div class="donut-legend" style="gap:8px;">
      ${counts.map(t => `
        <div class="donut-item" style="font-size:14px;">
          <div class="donut-dot" style="background:${t.color}; width:12px; height:12px; border-radius:4px;"></div>
          <span class="donut-label">${t.label}</span>
          <span class="donut-val" style="font-size:15px;">${t.val}</span>
        </div>`).join('')}
    </div>
  </div>`;
}

// ── WIDGET: Podio Top 3 ──
let currentPodio = 'gasto';

function selectPodio(btn) {
  document.querySelectorAll('.podio-tab-btn').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  currentPodio = btn.dataset.podio;
  renderWidgetPodio();
}

function renderWidgetPodio() {
  const el = document.getElementById('widget-podio');
  if (!el) return;
  const filteredTeams = getFilteredTeams();
  const medals = ['🥇','🥈','🥉'];

  let data = [];
  if (currentPodio === 'gasto' && !isPremiumUser()) {
    el.innerHTML = `<div style="padding:0.75rem;">${salaryGateHtml('El ranking de gasto salarial es solo para usuarios premium')}</div>`;
    return;
  }
  if (currentPodio === 'gasto') {
    const teamGasto = {};
    activeMovements().forEach(m => {
      if (!m.salario) return;
      const team = m.destino && m.destino !== '—' ? m.destino : m.origen;
      if (!team || team === '—') return;
      if (filteredTeams && !filteredTeams.has(team)) return;
      teamGasto[team] = (teamGasto[team] || 0) + _parseSalary(m.salario);
    });
    data = Object.entries(teamGasto).sort((a,b)=>b[1]-a[1]).slice(0,3)
      .map(([name, val]) => ({ name, display: _formatSalary(val) + ' €', color: 'var(--c-green-bg)', textColor: 'var(--c-green)' }));
  } else if (currentPodio === 'movs') {
    const teamMovs = {};
    activeMovements().forEach(m => {
      [m.origen, m.destino].forEach(t => {
        if (!t || t === '—') return;
        if (filteredTeams && !filteredTeams.has(t)) return;
        teamMovs[t] = (teamMovs[t] || 0) + 1;
      });
    });
    data = Object.entries(teamMovs).sort((a,b)=>b[1]-a[1]).slice(0,3)
      .map(([name, val]) => ({ name, display: val + ' movs', color: 'var(--c-blue-bg)', textColor: 'var(--c-blue)' }));
  } else {
    const teamRum = {};
    rumors.forEach(r => {
      [r.origen, r.destino].forEach(t => {
        t.split(',').map(x=>x.trim()).forEach(team => {
          if (!team || team === '—') return;
          if (filteredTeams && !filteredTeams.has(team)) return;
          teamRum[team] = (teamRum[team] || 0) + 1;
        });
      });
    });
    data = Object.entries(teamRum).sort((a,b)=>b[1]-a[1]).slice(0,3)
      .map(([name, val]) => ({ name, display: val + ' rumores', color: 'var(--c-amber-bg)', textColor: 'var(--c-amber)' }));
  }

  if (!data.length) {
    el.innerHTML = '<div style="color:var(--text-sub); font-size:12px; text-align:center; padding:0.75rem;">Sin datos suficientes</div>';
    return;
  }

  el.innerHTML = data.map((d, i) => `
    <div class="podio-row" style="padding: 12px 16px; margin-bottom: 8px;">
      <span class="podio-medal" style="font-size: 20px;">${medals[i]}</span>
      <div style="display:flex; align-items:center; gap:10px; flex:1; min-width:0;">
        ${teamLogoHtml(d.name, 'sm')}
        <span class="podio-name" style="font-size: 15px;">${d.name}</span>
      </div>
      <span class="podio-val" style="font-size: 14px; padding: 4px 10px; background:${d.color}; color:${d.textColor};">${d.display}</span>
    </div>
  `).join('');
}

// ── WIDGET: Comparador rápido ──
function renderQuickCompSelects() {
  const teams = getAllTeams();
  const opts = teams.map(t => `<option value="${t}">${t}</option>`).join('');
  ['qc-team-a','qc-team-b'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const cur = sel.value;
    if (setHtmlIfChanged(sel, `<option value="">— ${id==='qc-team-a'?'Equipo A':'Equipo B'} —</option>` + opts) && cur) sel.value = cur;
  });
}

function renderQuickComp() {
  const el = document.getElementById('widget-quick-comp');
  if (!el) return;
  const ta = document.getElementById('qc-team-a').value;
  const tb = document.getElementById('qc-team-b').value;
  if (!ta || !tb || ta === tb) {
    el.innerHTML = '<div style="color:var(--text-sub); font-size:12px; text-align:center; padding:0.5rem;">Selecciona dos equipos distintos para comparar</div>';
    return;
  }

  const filteredTeams = getFilteredTeams();
  const statsFor = (team) => {
    const movs = activeMovements().filter(m => m.origen === team || m.destino === team);
    const rums = rumors.filter(r => r.origen.split(',').map(x=>x.trim()).includes(team) || r.destino.split(',').map(x=>x.trim()).includes(team));
    const roster = (ROSTERS[team] || []);
    const exp2026 = roster.filter(p => p.c && p.c.includes('2026') && !p.c.startsWith('DT')).length;
    // El salario de un movimiento es el nuevo contrato en el equipo DESTINO,
    // no en el origen (ver getPlayerSalaryAtTeam), así que solo contamos aquí
    // los movimientos donde "team" es el destino.
    const gasto = movs.reduce((s, m) => s + (m.destino === team ? _parseSalary(m.salario||'') : 0), 0);
    return { movs: movs.length, rums: rums.length, roster: roster.length, exp2026, gasto };
  };

  const a = statsFor(ta), b = statsFor(tb);

  const rows = [
    { label: 'Movimientos', va: a.movs, vb: b.movs, fmt: v => v },
    { label: 'Rumores', va: a.rums, vb: b.rums, fmt: v => v },
    { label: 'Plantilla', va: a.roster, vb: b.roster, fmt: v => v + ' jugs' },
    { label: 'Expiran 2026', va: a.exp2026, vb: b.exp2026, fmt: v => v, invertWin: true },
    { label: 'Inversión', va: a.gasto, vb: b.gasto, fmt: v => v > 0 ? maskSalary(_formatSalary(v) + '€') : '—' },
  ];

  el.innerHTML = `<div class="quick-comp-stats" style="gap:10px;">
    <div class="qcs-row" style="margin-bottom:8px;">
      <div style="text-align:right; font-size:14px; font-weight:800; display:flex; align-items:center; justify-content:flex-end; gap:8px;">${teamLogoHtml(ta,'sm')} <span style="color:var(--text-main)">${ta}</span></div>
      <div></div>
      <div style="font-size:14px; font-weight:800; display:flex; align-items:center; gap:8px;">${teamLogoHtml(tb,'sm')} <span style="color:var(--text-main)">${tb}</span></div>
    </div>
    ${rows.map(r => {
      const isInversion = r.label === 'Inversión' && !isPremiumUser();
      const aWins = !isInversion && (r.invertWin ? r.va < r.vb : r.va > r.vb);
      const bWins = !isInversion && (r.invertWin ? r.vb < r.va : r.vb > r.va);
      const tie = isInversion || r.va === r.vb;
      return `<div class="qcs-row" style="font-size: 15px; background: var(--bg-app); padding: 8px 12px; border-radius: 8px;">
        <div class="qcs-val-a ${tie?'':aWins?'win':'lose'}">${r.fmt(r.va)}</div>
        <div class="qcs-label" style="font-size: 12px; font-weight: 700;">${r.label}</div>
        <div class="qcs-val-b ${tie?'':bWins?'win':'lose'}">${r.fmt(r.vb)}</div>
      </div>`;
    }).join('')}
  </div>`;
}

function toggleQuickComp() {
  const content = document.getElementById('qc-content');
  const chevron = document.getElementById('qc-chevron');
  if (content.style.display === 'none') {
    content.style.display = 'block';
    chevron.style.transform = 'rotate(180deg)';
  } else {
    content.style.display = 'none';
    chevron.style.transform = 'rotate(0deg)';
  }
}

function renderChart() {
  const el = document.getElementById('chart-container');
  if (currentChart === 'actividad') renderChartActividad(el);
  else if (currentChart === 'tipos') renderChartTipos(el);
  else if (currentChart === 'rumores') renderChartRumores(el);
  else if (currentChart === 'expirantes') renderChartExpirantes(el);
  else if (currentChart === 'salarios') renderChartSalarios(el);
  else if (currentChart === 'top_jugadores') renderChartTopJugadores(el);
}

function buildBarChart(data, colorFn) {
  const max = Math.max(...data.map(d => d.val), 1);
  return `<div class="bar-chart">` + data.map(d => {
    const pct = Math.round((d.val / max) * 100);
    return `<div class="bar-row">
      <div class="bar-header">
        <div class="bar-label" title="${d.label}">${teamLogoHtml(d.label, 'sm')} ${d.label}</div>
        <div class="bar-val">${d.val > 0 ? d.val : ''}</div>
      </div>
      <div class="bar-track">
        <div class="bar-fill" style="width:${pct}%; background:${colorFn(d, pct)}; opacity:0.9;"></div>
      </div>
    </div>`;
  }).join('') + `</div>`;
}

function getLigaLabel() {
  const sel = document.getElementById('stats-liga');
  return sel && sel.value ? ` — ${sel.value}` : '';
}

// ── GRÁFICO VERTICAL GENÉRICO (mismo estilo que Inversión salarial) ──
function buildVerticalBarChart(data, opts) {
  opts = opts || {};
  const rv = (v, d, i) => typeof v === 'function' ? v(d, i) : v;
  const max = Math.max(...data.map(d => d.val), 1);
  const barHeight = opts.barHeight || 140;
  const bars = data.map((d, i) => {
    const pct = Math.round((d.val / max) * 100);
    const fillBg = opts.fillColor ? rv(opts.fillColor, d, i) : '';
    const valColor = opts.valColor ? rv(opts.valColor, d, i) : '';
    const valBg = opts.valBg ? rv(opts.valBg, d, i) : '';
    const clickable = !!opts.onClick;
    const onclickAttr = clickable ? ` onclick="${rv(opts.onClick, d, i)}"` : '';
    const titleAttr = (opts.title ? rv(opts.title, d, i) : d.label + (d.val ? ' — ' + d.val : '')).toString().replace(/"/g, '&quot;');
    const displayVal = opts.display ? rv(opts.display, d, i) : (d.val > 0 ? d.val : '');
    const logoHtml = opts.logo ? rv(opts.logo, d, i) : teamLogoHtml(d.label, 'lg');
    const nameHtml = opts.nameLabel ? rv(opts.nameLabel, d, i) : `<span class="v-bar-team-name">${d.label}</span>`;
    const badgeHtml = opts.badge ? rv(opts.badge, d, i) : '';
    return `<div class="v-bar-col"${onclickAttr} style="${clickable ? 'cursor:pointer;' : ''}" title="${titleAttr}">
      ${badgeHtml}
      <div class="v-bar-val" style="${valColor ? `color:${valColor};` : ''}${valBg ? `background:${valBg};` : ''}">${displayVal}</div>
      <div class="v-bar-track" style="height:${barHeight}px;">
        <div class="v-bar-fill" style="height:${pct}%;${fillBg ? `background:${fillBg};` : ''}"></div>
      </div>
      <div class="v-bar-label">
        ${logoHtml}
        ${nameHtml}
      </div>
    </div>`;
  }).join('');
  return `<div class="vertical-chart-wrap"><div class="vertical-bar-chart">${bars}</div></div>`;
}

function renderChartActividad(el) {
  const filteredTeams = getChartFilteredTeams();
  const counts = {};
  const details = {};
  activeMovements().forEach(m => {
    [m.origen, m.destino].forEach(t => {
      if (!t || t === '—') return;
      if (filteredTeams && !filteredTeams.has(t)) return;
      counts[t] = (counts[t] || 0) + 1;
      if (!details[t]) details[t] = [];
      details[t].push(m);
    });
  });
  window._actividadTeamDetails = details;
  const data = Object.entries(counts).map(([label, val]) => ({ label, val }))
    .sort((a, b) => b.val - a.val).slice(0, 20);
  if (!data.length) { el.innerHTML = '<div class="empty">Sin datos de movimientos para esta liga</div>'; return; }
  const chartHtml = buildVerticalBarChart(data, {
    fillColor: () => `var(--brand-orange)`,
    valColor: 'var(--c-blue)',
    valBg: 'var(--c-blue-bg)',
    onClick: d => `openTeamMovsDetail('${d.label.replace(/'/g,"\\'")}')`,
    title: d => `Ver movimientos de ${d.label}`
  });
  el.innerHTML = `<div class="chart-card"><h4>Equipos con más actividad en el mercado${getChartLigaLabel()}</h4>${chartHtml}</div>`;
}

function renderChartTipos(el) {
  const filteredTeams = getChartFilteredTeams();
  const tipos = ['Alta', 'Baja', 'Renovación', 'Cesión'];
  const cols = { Alta: 'var(--c-green)', Baja: 'var(--c-red)', Renovación: 'var(--c-blue)', Cesión: 'var(--c-amber)' };
  const colsLight = { Alta: 'var(--c-green-bg)', Baja: 'var(--c-red-bg)', Renovación: 'var(--c-blue-bg)', Cesión: 'var(--c-amber-bg)' };
  const data = tipos.map(t => ({
    label: t,
    val: activeMovements().filter(m => {
      if (m.tipo !== t) return false;
      if (!filteredTeams) return true;
      return filteredTeams.has(m.origen) || filteredTeams.has(m.destino);
    }).length
  }));
  const chartHtml = buildVerticalBarChart(data, {
    fillColor: d => `${cols[d.label]}`,
    valColor: d => cols[d.label],
    valBg: d => colsLight[d.label],
    logo: () => '',
    nameLabel: d => `<span class="v-bar-team-name" style="font-weight:800;">${d.label}</span>`
  });
  el.innerHTML = `<div class="chart-card"><h4>Movimientos por tipo${getChartLigaLabel()}</h4>${chartHtml}</div>`;
}

function renderChartRumores(el) {
  const filteredTeams = getChartFilteredTeams();
  const counts = {};
  const details = {};
  rumors.forEach(r => {
    [r.origen, r.destino].forEach(t => {
      t.split(',').map(x => x.trim()).forEach(team => {
        if (!team || team === '—') return;
        if (filteredTeams && !filteredTeams.has(team)) return;
        counts[team] = (counts[team] || 0) + 1;
        if (!details[team]) details[team] = [];
        details[team].push(r);
      });
    });
  });
  window._rumoresTeamDetails = details;
  const data = Object.entries(counts).map(([label, val]) => ({ label, val })).sort((a, b) => b.val - a.val).slice(0, 20);
  if (!data.length) { el.innerHTML = '<div class="empty">Sin rumores para esta liga</div>'; return; }
  const chartHtml = buildVerticalBarChart(data, {
    fillColor: () => `var(--brand-orange)`,
    valColor: 'var(--c-amber)',
    valBg: 'var(--c-amber-bg)',
    onClick: d => `openTeamRumorsDetail('${d.label.replace(/'/g,"\\'")}')`,
    title: d => `Ver rumores de ${d.label}`
  });
  el.innerHTML = `<div class="chart-card"><h4>Equipos con más rumores vinculados${getChartLigaLabel()}</h4>${chartHtml}</div>`;
}

function renderChartExpirantes(el) {
  const filteredTeams = getChartFilteredTeams();
  const counts = {};
  const details = {};
  Object.entries(ROSTERS).forEach(([team, players]) => {
    if (filteredTeams && !filteredTeams.has(team)) return;
    const exp = players.filter(p => p.c && p.c.includes('2026') && !p.c.startsWith('DT'));
    if (exp.length > 0) {
      counts[team] = exp.length;
      details[team] = exp;
    }
  });
  window._expirantesTeamDetails = details;
  const data = Object.entries(counts).map(([label, val]) => ({ label, val })).sort((a, b) => b.val - a.val);
  if (!data.length) { el.innerHTML = '<div class="empty">Sin datos para esta liga</div>'; return; }
  const chartHtml = buildVerticalBarChart(data, {
    fillColor: () => `var(--brand-orange)`,
    valColor: 'var(--c-amber)',
    valBg: 'var(--c-amber-bg)',
    onClick: d => `openTeamExpirantesDetail('${d.label.replace(/'/g,"\\'")}')`,
    title: d => `Ver jugadores con contrato expirante de ${d.label}`
  });
  el.innerHTML = `<div class="chart-card"><h4>Contratos que expiran en 2026${getChartLigaLabel()}</h4>${chartHtml}</div>`;
}

// ── DETALLE DE CONTRATOS EXPIRANTES POR EQUIPO (click en gráfico Contratos expirantes) ──
function openTeamExpirantesDetail(team) {
  const list = (window._expirantesTeamDetails && window._expirantesTeamDetails[team]) || [];

  document.getElementById('ted-team').innerHTML = `${teamLogoHtml(team, 'sm')} ${team}`;
  document.getElementById('ted-count').textContent = list.length + (list.length === 1 ? ' jugador' : ' jugadores');

  if (!list.length) {
    document.getElementById('ted-rows').innerHTML = `<div class="empty" style="padding:1.5rem;">Sin contratos expirantes registrados.</div>`;
  } else {
    document.getElementById('ted-rows').innerHTML = list.map((p, i) => `
      <div style="display:flex; align-items:center; gap:10px; padding:10px 14px; ${i>0?'border-top:1px solid var(--border);':''}">
        <div style="width:26px; height:26px; border-radius:7px; display:flex; align-items:center; justify-content:center; flex-shrink:0; background:var(--c-amber-bg); color:var(--c-amber);">⏳</div>
        <div style="flex:1; cursor:pointer;" onclick="closeModal('modal-team-expirantes-detail'); showPlayerPage('${p.n.replace(/'/g,"\\'")}')">
          <div style="font-weight:700; font-size:15px; color:var(--text-main);">${p.n}</div>
          <div style="font-size:11px; color:var(--text-sub);">${p.c || '—'}</div>
        </div>
      </div>
    `).join('');
  }

  openModal('modal-team-expirantes-detail');
}

// ── PANEL LATERAL JUGADOR ─────────────────────────────────────
let currentPanelPlayer = null;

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

function copyPlayerLink(playerName) {
  const url = location.origin + '/jugador/' + encodeURIComponent(playerName || currentPanelPlayer || '');
  navigator.clipboard.writeText(url).then(() => showToast('🔗 Enlace copiado al portapapeles'))
    .catch(() => showToast('No se pudo copiar el enlace'));
}

// ════════════════════════════════════════════════════════════════
// PÁGINA DEDICADA DEL JUGADOR (/#/jugador/:nombre) — solo consulta.
// Sustituye la apertura del panel lateral cuando se pulsa un jugador
// desde cualquier parte de la app. La edición sigue viviendo en el
// panel lateral (openPlayerEditPanel), accesible con el botón "Editar".
// ════════════════════════════════════════════════════════════════
let currentEqpTeam = null;
let eqpSeasonYear = null; // null = temporada actual
let currentLgpComp = null; // clave de la liga abierta en la página dedicada
let lgpSeasonYear = null; // null = temporada actual, en la página de liga
// Liga+temporada desde la que se ha abierto la ficha de equipo actualmente
// visible (si se llegó desde una página de liga en una temporada concreta).
// Se usa para poder volver exactamente ahí al editar el equipo desde su ficha.
let teamPageOrigin = null; // {compKey, seasonYear} | null
// Snapshot de "teamPageOrigin" tomado en el momento de pulsar "Editar" desde
// la ficha de equipo, para saber a qué liga/temporada volver al cerrar el
// modal de edición (independiente de otras formas de abrir ese mismo modal).
let pendingTeamEditReturn = null;

// NOTA: función legacy que empuja a la pestaña "Equipos" con el filtro
// puesto en el equipo indicado. Se mantiene para el flujo de administración
// (abrir/editar plantilla) y como fallback si algo no encuentra showTeamPage.
// ══════════════════ MAPA MUNDIAL DE EQUIPOS ══════════════════
// Usa Leaflet + Leaflet.markercluster (cargados por CDN en index.html).
// Los equipos se geolocalizan automáticamente por Ciudad/País (API pública
// y gratuita de OpenStreetMap Nominatim) y el resultado se guarda en
// TEAM_INFO[equipo].lat/lng para no tener que volver a pedirlo. Los
// escudos se agrupan (clusterizan) cuando están muy juntos y se separan
// al hacer zoom, para que nunca se solapen.
let mapaLeafletMap = null;
let mapaMarkerCluster = null;
let mapaTileLayer = null;
let mapaTileIsDark = null;
const mapaGeocodeCache = {}; // caché en memoria de esta sesión: "ciudad, país" -> {lat,lng}|null
let mapaGeocodeQueueBusy = false;
const mapaGeocodeQueue = [];

// Caché estática de coordenadas de las principales ciudades del baloncesto europeo
// (EuroLeague, EuroCup, BCL, ACB, ABA, LNB Pro A, BSL, LBA, GBL, BBL, LKL, Winner League).
// Con esto la inmensa mayoría de los equipos se ubican al instante, sin depender de la
// cola de geocodificación de Nominatim (limitada a ~1 petición/seg), que es lo que hacía
// que el mapa tardase mucho en cargar la primera vez.
const CITY_COORDS = {
  'madrid': [40.4168, -3.7038], 'barcelona': [41.3888, 2.159],
  'vitoria-gasteiz': [42.8467, -2.6716], 'vitoria': [42.8467, -2.6716],
  'bilbao': [43.263, -2.935], 'valencia': [39.4699, -0.3763], 'murcia': [37.9922, -1.1307],
  'malaga': [36.7213, -4.4213], 'sevilla': [37.3891, -5.9845], 'zaragoza': [41.6488, -0.8891],
  'las palmas de gran canaria': [28.1235, -15.4363], 'las palmas': [28.1235, -15.4363],
  'san cristobal de la laguna': [28.4874, -16.3156], 'tenerife': [28.4636, -16.2518],
  'girona': [41.9794, 2.8214], 'manresa': [41.7286, 1.8256], 'badalona': [41.45, 2.2474],
  'burgos': [42.3439, -3.6969], 'andorra la vella': [42.5063, 1.5218], 'ourense': [42.3358, -7.8639],
  'lleida': [41.6176, 0.6200], 'fuenlabrada': [40.2842, -3.7944], 'zamora': [41.5033, -5.7446],
  'gran canaria': [28.1235, -15.4363], 'obradoiro': [42.8805, -8.5456], 'santiago de compostela': [42.8805, -8.5456],
  'coruna': [43.3623, -8.4115], 'a coruna': [43.3623, -8.4115],
  'belgrado': [44.7866, 20.4489], 'belgrade': [44.7866, 20.4489],
  'atenas': [37.9838, 23.7275], 'athens': [37.9838, 23.7275], 'el pireo': [37.9475, 23.6367], 'piraeus': [37.9475, 23.6367],
  'estambul': [41.0082, 28.9784], 'istanbul': [41.0082, 28.9784], 'ankara': [39.9334, 32.8597], 'bursa': [40.1826, 29.0665], 'izmir': [38.4237, 27.1428],
  'milan': [45.4642, 9.19], 'milano': [45.4642, 9.19], 'bolonia': [44.4949, 11.3426], 'bologna': [44.4949, 11.3426],
  'venecia': [45.4408, 12.3155], 'venezia': [45.4408, 12.3155], 'treviso': [45.6669, 12.2431], 'trento': [46.0679, 11.1211],
  'trieste': [45.6495, 13.7768], 'reggio emilia': [44.6989, 10.6297], 'brescia': [45.5416, 10.2118],
  'sassari': [40.7259, 8.5557], 'pesaro': [43.9102, 12.9132], 'cremona': [45.1327, 10.0227], 'varese': [45.8206, 8.8251], 'tortona': [44.8983, 8.8659], 'roma': [41.9028, 12.4964],
  'munich': [48.1351, 11.582], 'munich (bayern)': [48.1351, 11.582], 'berlin': [52.52, 13.405],
  'bamberg': [49.8988, 10.9028], 'bonn': [50.7374, 7.0982], 'ludwigsburg': [48.8974, 9.1918],
  'frankfurt': [50.1109, 8.6821], 'hamburgo': [53.5511, 9.9937], 'hamburg': [53.5511, 9.9937],
  'bayreuth': [49.9456, 11.5713], 'rostock': [54.0887, 12.1405], 'chemnitz': [50.8278, 12.9214],
  'gotinga': [51.5412, 9.9158], 'gottingen': [51.5412, 9.9158], 'oldenburg': [53.1435, 8.2146], 'wurzburgo': [49.7913, 9.9534], 'ulm': [48.4011, 9.9876],
  'kaunas': [54.8985, 23.9036], 'vilna': [54.6872, 25.2797], 'vilnius': [54.6872, 25.2797],
  'klaipeda': [55.7033, 21.1443], 'panevezys': [55.7347, 24.3571], 'utena': [55.4986, 25.6012],
  'tel aviv': [32.0853, 34.7818], 'jerusalen': [31.7683, 35.2137], 'jerusalem': [31.7683, 35.2137],
  'haifa': [32.794, 34.9896], 'rishon lezion': [31.9642, 34.8044], 'holon': [32.0159, 34.7743],
  'zagreb': [45.815, 15.9819], 'liubliana': [46.0569, 14.5058], 'ljubljana': [46.0569, 14.5058],
  'podgorica': [42.4304, 19.2594], 'cetinje': [42.3906, 18.9227], 'split': [43.5081, 16.4402], 'novi sad': [45.2671, 19.8335],
  'paris': [48.8566, 2.3522], 'monaco': [43.7384, 7.4246], 'montecarlo': [43.7384, 7.4246],
  'villeurbanne': [45.7667, 4.88], 'lyon': [45.764, 4.8357], 'bourges': [47.081, 2.3987],
  'estrasburgo': [48.5734, 7.7521], 'strasbourg': [48.5734, 7.7521], 'dijon': [47.322, 5.0415],
  'le mans': [48.0061, 0.1996], 'pau': [43.2951, -0.3708], 'chalon-sur-saone': [46.78, 4.8536],
  'nanterre': [48.8924, 2.2069], 'cholet': [47.0603, -0.8794], 'burdeos': [44.8378, -0.5792], 'bordeaux': [44.8378, -0.5792],
  'roanne': [46.0356, 4.0713], 'gravelinas': [50.9868, 2.1288], 'gravelines': [50.9868, 2.1288],
  'moscu': [55.7558, 37.6173], 'moscow': [55.7558, 37.6173], 'san petersburgo': [59.9311, 30.3609],
  'estambul (fenerbahce)': [41.0082, 28.9784],
};
function lookupCityCoords(tinfo) {
  const key = normText([tinfo.ciudad, tinfo.pais].filter(Boolean).join(', ').split(',')[0] || tinfo.ciudad || '');
  if (key && CITY_COORDS[key]) return { lat: CITY_COORDS[key][0], lng: CITY_COORDS[key][1] };
  return null;
}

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

// Estilo de mapa moderno que se adapta automáticamente al tema claro/oscuro
// de la propia web, en vez del OSM estándar (siempre claro y con colores muy
// saturados que desentonaban con el resto de la interfaz).
//
// Usábamos las teselas gratuitas de CARTO (basemaps.cartocdn.com), pero
// desde finales de agosto de 2026 CARTO exige una API key incluso para uso
// no comercial: sin ella, las teselas se siguen sirviendo pero con la marca
// de agua repetida "API KEY REQUIRED" encima de todo el mapa. Para no
// depender de que cada persona que use esta web tenga que darse de alta y
// pegar una clave, usamos en su lugar las teselas "Gray Canvas" de Esri
// (ArcGIS Online), que son gratuitas, no piden ninguna clave y también
// tienen variante clara y oscura ya pensadas para poner datos encima. Son
// dos capas superpuestas: el fondo del mapa y, encima, solo las etiquetas
// (nombres de países/ciudades/carreteras), que en Esri van separadas.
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

// Cola simple: Nominatim pide máx. ~1 petición/segundo. Procesamos una a una.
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
// Ubica el equipo por su PABELLÓN si lo tenemos (más preciso: coloca el
// escudo justo en el pabellón), y si no se encuentra o no está indicado,
// cae a Ciudad/País.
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
// Botón "Probar ubicación automática" dentro del modal de editar equipo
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

// ── REVISIÓN DE EQUIPOS SIN UBICAR EN EL MAPA (solo admin) ──────────────
// Recorre TODOS los equipos (no solo los del filtro activo del Mapa) que
// tienen ciudad, país o pabellón guardados pero no tienen lat/lng: o bien
// nunca se ha intentado geocodificarlos, o bien falló la última vez (y
// puede que aún esté en el margen de 30 días sin reintento automático, ver
// renderMapaView/renderLigaMap). Deja reintentarlo a mano al momento, sin
// esperar esos 30 días, y da acceso directo a editar el equipo por si el
// texto de ciudad/pabellón está mal escrito.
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

const debouncedRenderMapaView = debounce(() => renderMapaView());

// ════════════════════════════════════════════════════════════════
// LIGAS — grid de competiciones + página dedicada (mapa de equipos
// filtrable por temporada), calcada del patrón de Equipos/eq-page.
// ════════════════════════════════════════════════════════════════

// Nº de equipos que tiene actualmente cada competición (temporada actual).
function getTeamsForComp(compKey, seasonYear) {
  const isHistorical = typeof seasonYear === 'number';
  return getAllTeams().filter(t => {
    const comps = isHistorical ? getTeamCompsForYear(t, seasonYear) : (TEAM_COMPETITIONS[t] || []);
    return comps.includes(compKey);
  });
}

// Competiciones que nunca deben aparecer en el apartado "Ligas" (aunque
// existan internamente porque algún equipo tenga partidos con esa
// competición, ej. amistosos importados desde boxscores/resultados): no son
// ligas reales, así que no tiene sentido que salgan en el listado.
const HIDDEN_LIGA_KEYS = ['amistosos', 'amistoso'];

function renderLigas() {
  const el = document.getElementById('ligas-list');
  if (!el) return;
  const q = normText(document.getElementById('lg-search') ? document.getElementById('lg-search').value : '').trim();
  const comps = getAllCompetitions()
    .filter(c => !HIDDEN_LIGA_KEYS.includes((c.key || '').toLowerCase().trim()))
    .filter(c => !q || normText(c.label || c.key).includes(q));

  if (!comps.length) { el.innerHTML = '<div class="empty">No hay ligas que coincidan con la búsqueda</div>'; return; }

  // Las ligas ya desaparecidas (con año de disolución) se muestran aparte,
  // al final, en su propio bloque — para no mezclarlas con las que siguen
  // activas hoy en día.
  const activeComps = comps.filter(c => !isCompetitionDissolved(c.key));
  const dissolvedComps = comps.filter(c => isCompetitionDissolved(c.key));

  const renderCard = (c, dissolved) => {
    const teamCount = getTeamsForComp(c.key).length;
    const compLogo = getCompetitionLogo(c.key);
    const logoHtml = compLogo
      ? `<img class="liga-grid-logo" src="${compLogo}" alt="${c.label || c.key}" loading="lazy" decoding="async" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
         <div class="comp-logo-placeholder liga-grid-logo-placeholder" style="display:none;">${(c.label || c.key)[0]}</div>`
      : `<div class="comp-logo-placeholder liga-grid-logo-placeholder">${(c.label || c.key)[0]}</div>`;
    const escKey = c.key.replace(/'/g, "\\'");
    return `
    <div class="liga-card${dissolved ? ' liga-card-dissolved' : ''}" onclick="openLigaPage('${escKey}')">
      ${dissolved ? `<div class="liga-card-dissolved-badge" title="Liga desaparecida">🪦</div>` : ''}
      <div class="liga-card-logo-wrap">${logoHtml}</div>
      <div class="liga-card-name">${c.label || c.key}</div>
      <div class="liga-card-sub">${teamCount} equipo${teamCount === 1 ? '' : 's'}${dissolved ? ` · Desapareció en ${COMPETITION_DISSOLUTION[c.key]}` : ''}</div>
    </div>`;
  };

  let html = activeComps.map(c => renderCard(c, false)).join('');
  if (dissolvedComps.length) {
    html += `<div class="ligas-section-divider" style="grid-column:1/-1;">🪦 Ligas desaparecidas</div>`;
    html += dissolvedComps.map(c => renderCard(c, true)).join('');
  }
  el.innerHTML = html;
}

// ═══════════════════════════════════════════════════════════════
// RESULTADOS HISTÓRICOS (partidos/rondas/clasificaciones de temporadas
// antiguas, scrapeadas aparte y subidas aquí en JSON).
// Viven en su PROPIA colección de Firestore ("resultados_historicos"),
// con un documento por competición+temporada (ej. "euroleague_1991-92"),
// en vez de meterse en los 4 shards de "mercado" — así nunca compiten por
// espacio con el resto de datos, y solo se descargan cuando alguien abre
// esa temporada concreta en la ficha de Liga (no se cargan todos de golpe
// al abrir la app).
// ═══════════════════════════════════════════════════════════════

// Debe dar el mismo resultado que slugify() en scrape.js/match-teams.js,
// para que el ID de documento que genera el importador coincida con el
// que se busca al mostrar la ficha de liga.
function slugifyCompForResultados(s) {
  return (s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}
function resultadosDocId(compKey, seasonLabel) {
  return `${slugifyCompForResultados(compKey)}_${seasonLabel}`;
}

// Caché en memoria: { docId: dataOrNull }. "null" significa "ya se buscó
// y no hay datos para esa temporada" (para no repetir la consulta a
// Firestore cada vez que se cambia de temporada y se vuelve).
const _resultadosHistCache = {};

async function fetchResultadosHistoricos(compKey, seasonLabel) {
  const docId = resultadosDocId(compKey, seasonLabel);
  if (docId in _resultadosHistCache) return _resultadosHistCache[docId];
  if (!isFirebaseInitialized || !db) return null;
  try {
    const { doc, getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const snap = await getDoc(doc(db, "resultados_historicos", docId));
    const data = snap.exists() ? snap.data() : null;
    _resultadosHistCache[docId] = data;
    return data;
  } catch (e) {
    console.error('Error cargando resultados históricos:', e);
    return null;
  }
}

// Pide los datos de esa competición+temporada y pinta (o esconde) la
// sección "Resultados" de la ficha de Liga. Se llama desde renderLigaPage().
async function loadAndRenderLgpResultados(compKey, seasonYear) {
  const wrap = document.getElementById('lgp-resultados-wrap');
  if (!wrap) return;
  if (!seasonYear) { wrap.style.display = 'none'; return; }

  const seasonLabel = seasonEndYearToLabel(seasonYear);
  // Evita pintar datos de una temporada vieja si el usuario ya cambió de
  // temporada mientras la petición estaba en marcha.
  const requestToken = `${compKey}__${seasonYear}`;
  wrap._loadingToken = requestToken;

  const data = await fetchResultadosHistoricos(compKey, seasonLabel);
  if (wrap._loadingToken !== requestToken) return; // llegó tarde, ya no aplica

  if (!data) { wrap.style.display = 'none'; return; }
  wrap.style.display = '';
  document.getElementById('lgp-resultados').innerHTML = renderResultadosHistoricosHtml(data, seasonYear);
}

// Los "legs" (partidos individuales) de un cruce a más de un partido vienen
// con el marcador orientado a la SEDE REAL de ESE partido en concreto, no
// al equipo que consta como "home" a nivel de cruce (m.home). Es decir: en
// el primer partido (leg de índice 0) sí coincide — así se define quién es
// m.home. Pero en el segundo partido (la vuelta, jugado en campo del OTRO
// equipo), quien juega en casa de verdad ya es m.away — y el scraper
// etiqueta "homeScore" como el marcador de quien juegue en casa ESE
// partido en concreto, no como el marcador fijo de m.home. Por eso, sin
// corregir esto, el marcador de la vuelta sale intercambiado respecto a
// m.home/m.away.
// Comprobado con datos reales (Grupo A, Euroliga 1998-99, contrastado con
// eurobasket.com): el JSON trae, para la vuelta de Avtodor Saratov-Varese,
// homeScore=95/awayScore=73, cuando el resultado real fue Avtodor 73 -
// Varese 95 (justo al revés). Se comprobó en varios partidos más de la
// misma jornada y el patrón se repite siempre igual: la sede se alterna
// partido a partido, así que basta con intercambiar los marcadores en los
// legs de índice IMPAR (1, 3, 5...) para que vuelvan a estar orientados
// siempre a m.home/m.away, sea cual sea el partido de la serie (ida/vuelta,
// grupo a doble vuelta, o al mejor de N con sede alterna).
// Formatea una fecha "YYYY-MM-DD" (formato en el que vienen los legs) como
// "24 sep 1998", para mostrarla junto al marcador de cada partido. Si el
// string no tiene el formato esperado, se devuelve tal cual en vez de
// romper el render.
const RH_MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function rhFormatMatchDate(dateStr) {
  if (!dateStr) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!m) return dateStr;
  const day = parseInt(m[3], 10);
  const monthLabel = RH_MONTHS_ES[parseInt(m[2], 10) - 1] || m[2];
  return `${day} ${monthLabel} ${m[1]}`;
}

function normalizedLeg(leg, legIndex) {
  if (!leg) return leg;
  if (legIndex % 2 === 0) return leg;
  // El parcial al descanso ("halftime": "49-38") viene en el mismo orden
  // que homeScore-awayScore, así que si se intercambia el marcador también
  // hay que intercambiar el descanso, o quedaría desincronizado con el
  // resultado final ya reorientado.
  const half = leg.halftime && /^\s*\d+\s*-\s*\d+\s*$/.test(leg.halftime)
    ? leg.halftime.split('-').map(s => s.trim()).reverse().join('-')
    : leg.halftime;
  return { ...leg, homeScore: leg.awayScore, awayScore: leg.homeScore, halftime: half };
}

// Quién gana una ELIMINATORIA (no aplica a fase de grupos, ahí no hay
// "quién pasa", cada partido cuenta por separado para la clasificación).
// Regla: gana quien más PARTIDOS se lleva de esa eliminatoria (así funciona
// tanto en "al mejor de N" —se gana con mayoría de partidos, sin más— como
// en un cruce a doble partido ida/vuelta: si cada equipo gana un partido,
// se desempata por el marcador global, que es exactamente la norma de
// "aggregate score" de estas competiciones antiguas).
// Devuelve 'home', 'away', o null si no se puede determinar (por ejemplo
// si algún resultado quedó incompleto).
// IMPORTANTE: aquí se cuenta SIEMPRE con todos los partidos disponibles,
// sin intentar "cortar" la serie en el partido en que se decidió — ver el
// porqué en el comentario de computeBestOfSeriesScore. Cada leg se pasa
// por normalizedLeg() antes de compararlo, para que el marcador de la
// vuelta no salga intercambiado (ver comentario de esa función).
function seriesWinner(match) {
  const legs = match.legs || [];
  if (legs.length === 0) return null;
  let homeWins = 0, awayWins = 0, homeTotal = 0, awayTotal = 0;
  legs.forEach((raw, i) => {
    const l = normalizedLeg(raw, i);
    homeTotal += l.homeScore; awayTotal += l.awayScore;
    if (l.homeScore > l.awayScore) homeWins++;
    else if (l.awayScore > l.homeScore) awayWins++;
  });
  if (homeWins !== awayWins) return homeWins > awayWins ? 'home' : 'away';
  if (homeTotal !== awayTotal) return homeTotal > awayTotal ? 'home' : 'away';
  return null; // empate real (no debería pasar en baloncesto, pero por si acaso)
}

// Formato de una ronda de eliminatoria, para saber cómo se decide el pase
// y cómo hay que MOSTRAR el resultado del cruce:
//  - 'single': partido único (Semifinales, 3er/4º puesto, Final del Final
//    Four). No hay "cruce" que mostrar, solo el resultado del partido.
//  - 'bestOf': al mejor de N partidos (ej. Cuartos de Final 1992-93, al
//    mejor de 3). Gana quien más partidos se lleva — el AGREGADO de puntos
//    no significa nada aquí, así que nunca se muestra "Global".
//  - 'aggregate': eliminatoria a ida y vuelta (2 partidos). El agregado de
//    puntos decide el pase si cada equipo gana un partido — aquí sí tiene
//    sentido mostrar "Global".
// Si los datos vienen de un JSON scrapeado con la versión antigua del
// scraper (sin el campo "format"), se deduce con una heurística de
// compatibilidad a partir de lo que sí había antes.
function roundFormat(round) {
  if (round.format) return round.format;
  if ((round.matches || []).every(m => (m.legs || []).length === 1)) return 'single';
  const raw = (round.dates && round.dates.raw) || '';
  if (/best of\s+\d+\s+games?/i.test(raw)) return 'bestOf';
  return 'aggregate';
}

// Averigua el "N" de una eliminatoria al mejor de N partidos (3, 5, 7...),
// que es lo que hace falta para saber cuántos partidos hay que GANAR para
// pasar de ronda (mayoría = Math.ceil(N/2)) y así poder detectar
// resultados que no tienen ningún sentido (ej. un "3-0" en un mejor-de-3,
// donde el 3er partido nunca se habría llegado a jugar porque la
// eliminatoria ya estaba decidida 2-0).
// Se busca primero un número explícito en el propio JSON (campo "bestOf",
// o dentro del texto de fecha/formato/nombre de la ronda, tipo "Best of 3
// games" o "al mejor de 3"). Si no aparece por ningún lado, se estima a
// partir de la eliminatoria más larga que de verdad se ha jugado en esa
// ronda (ninguna serie puede durar más partidos que el propio N, y como N
// siempre es impar en este formato, se redondea hacia arriba al siguiente
// impar si hiciera falta).
function roundBestOfN(round) {
  if (round.bestOf) return parseInt(round.bestOf, 10) || null;
  const raw = `${round.format || ''} ${(round.dates && round.dates.raw) || ''} ${round.round || ''}`;
  const m = raw.match(/(?:best of|al mejor de)\s+(\d+)/i);
  if (m) return parseInt(m[1], 10);
  let maxLegs = 0;
  (round.matches || []).forEach(match => { maxLegs = Math.max(maxLegs, (match.legs || []).length); });
  if (maxLegs === 0) return null;
  return maxLegs % 2 === 0 ? maxLegs + 1 : maxLegs;
}

// Marcador de una eliminatoria al mejor de N: cuenta partidos ganados por
// cada lado sobre TODOS los partidos disponibles (sin intentar adivinar en
// cuál se decidió la serie).
//
// Antes esta función SÍ intentaba cortar la serie en el partido en que un
// equipo llegaba a la mayoría necesaria (Math.ceil(N/2)), para que nunca
// se pudiera ver un "3-0" en un mejor-de-3. Se ha quitado ese recorte
// porque daba FALSOS POSITIVOS con eliminatorias reales: en los datos
// históricos scrapeados no siempre está garantizado que "homeScore" se
// refiera SIEMPRE al mismo lado del cruce en los 3 partidos — hay fuentes
// que orientan cada partido según quién jugaba en casa ESE partido en
// concreto (la sede alterna en un mejor-de-3/5), así que contar partido a
// partido asumiendo un lado fijo puede "ver" una serie decidida 2-0 que en
// realidad iba 1-1 y necesitaba ese último partido. Esto se comprobó con
// dos eliminatorias reales (Euroliga 1991-92 y 1994-95, cuartos de final):
// series 2-1 legítimas que esta función marcaba, por error, como si el
// último partido "no debiera haberse jugado".
// Lo único que SÍ se puede afirmar con certeza, sin necesidad de saber
// quién ganó cada partido individual, es que no puede haber MÁS partidos
// jugados que el propio N del formato (ej. 4 partidos en un mejor-de-3 es
// imposible pase lo que pase) — eso es lo único que se sigue marcando como
// "de más" en extraLegs.
function computeBestOfSeriesScore(legs, bestOfN) {
  let homeWins = 0, awayWins = 0;
  legs.forEach((raw, i) => {
    const l = normalizedLeg(raw, i);
    if (l.homeScore > l.awayScore) homeWins++;
    else if (l.awayScore > l.homeScore) awayWins++;
  });
  const extraLegs = (bestOfN && legs.length > bestOfN) ? legs.slice(bestOfN) : [];
  return { homeWins, awayWins, extraLegs };
}

// Pinta UN leg (ida, vuelta, o partido suelto de un "al mejor de N") con su
// fecha debajo del marcador — envuelto en rh-leg-block para que la fecha
// caiga en su propia línea aunque haya varios legs seguidos en la misma
// .rh-vs (separados por el "·" de rh-leg-sep).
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

// Devuelve, para cada ronda de "rounds", el conjunto de nombres de equipo
// que aparecen en CUALQUIER ronda POSTERIOR (no solo la siguiente). Sirve
// para saber quién ha pasado de verdad una eliminatoria: un equipo
// eliminado nunca vuelve a aparecer en ninguna ronda futura, así que si de
// los dos lados de un cruce solo uno reaparece más adelante, ese es el que
// ha ganado — es una señal mucho más fiable que fiarse a ciegas del
// marcador global, porque en estos datos antiguos scrapeados no siempre
// está claro qué lado del marcador corresponde a cada equipo en la vuelta.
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

// Ganador real de un cruce de eliminatoria: primero miramos si reaparece en
// alguna ronda futura (ver buildFutureTeamsPool). Solo si no podemos saberlo
// así — por ejemplo la propia Final, donde no hay ronda futura a la que
// mirar, o el partido de 3er/4º puesto, cuyos participantes no vuelven a
// aparecer en ningún sitio — recurrimos al marcador (seriesWinner).
function eliminatoriaWinner(match, futurePool, bestOfN) {
  if (!futurePool || futurePool.size === 0) return seriesWinner(match);
  const homeIn = futurePool.has(match.home);
  const awayIn = futurePool.has(match.away);
  if (homeIn && !awayIn) return 'home';
  if (awayIn && !homeIn) return 'away';
  return seriesWinner(match); // ambiguo (los dos o ninguno reaparecen): último recurso
}

// Cuenta, para UNA ronda de fase de grupos, cuántos de sus equipos vuelven a
// aparecer en cualquier ronda POSTERIOR (reutiliza el mismo "pool de equipos
// futuros" que ya usamos para saber quién gana una eliminatoria — ver
// buildFutureTeamsPool). Un equipo eliminado en la fase de grupos no vuelve
// a aparecer en ningún sitio, así que este recuento nos da el nº REAL de
// equipos que pasaron de ESE grupo en concreto.
// Esto es lo que soluciona el caso de temporadas con DOS fases de grupos
// (ej. Euroliga 2001-02: en la 1ª fase pasan los 4 primeros, en la 2ª solo
// el 1º) — cada grupo se calcula por separado según lo que de verdad pasó,
// en vez de aplicar el mismo número "a mano" a todos los grupos por igual.
// Y como se recalcula cada vez que se pinta (no al importar), esto es
// RETROACTIVO: corrige solas las temporadas que ya estaban importadas antes
// de este cambio, sin tener que volver a subir ni tocar nada en Firestore.
// Devuelve null si no hay ninguna ronda futura que mirar (por ejemplo, un
// JSON que solo trae la fase de grupos y todavía no el resto del torneo) —
// en ese caso se usa el valor manual (g.qualify) como respaldo.
function detectGroupQualifyCount(round, futurePool) {
  if (!futurePool || futurePool.size === 0) return null;
  const teams = new Set();
  (round.matches || []).forEach(m => { if (m.home) teams.add(m.home); if (m.away) teams.add(m.away); });
  if (teams.size === 0) return null;
  let count = 0;
  teams.forEach(t => { if (futurePool.has(t)) count++; });
  return count;
}

// Para un equipo que sale de una ronda de grupo (índice "fromIdx" dentro de
// "rounds"), busca la PRIMERA ronda posterior en la que ese equipo vuelve a
// aparecer, y devuelve su nombre (ej. "Grupo C", "Cuartos de Final"). Sirve
// para el caso en que TODOS los equipos de un grupo pasan de fase: ahí el
// aviso de "clasifican los N primeros" no dice nada útil (N = todos), así
// que en su lugar se enseña a qué grupo/ronda siguiente va cada uno.
// Devuelve null si el equipo no vuelve a aparecer en ningún sitio (quedó
// eliminado en esta fase, o es la última ronda del torneo).
function findNextRoundForTeam(rounds, fromIdx, team) {
  for (let i = fromIdx + 1; i < rounds.length; i++) {
    const r = rounds[i];
    const inThisRound = (r.matches || []).some(m => m.home === team || m.away === team);
    if (inThisRound) return r.round || null;
  }
  return null;
}

// Genera automáticamente la clasificación de un grupo (PJ, G, P, PF, PC,
// Pts.) a partir de los partidos que sí tenemos, para cuando el JSON no
// trae ya la tabla final (g.table) — así siempre se tiene la máxima
// información posible aunque el scraper no haya sacado la clasificación de
// esa fase concreta (algo que pasa sobre todo en grupos donde clasifican
// TODOS los equipos: muchas fuentes ni se molestan en publicar una tabla
// final ahí, porque "no decide nada"... aunque sí importa para el reparto
// de bombos de la siguiente fase).
// Reglas:
//  - Un partido cuenta como jugado si tiene algún "leg" con marcador.
//  - Puntos de clasificación: 2 por victoria, 1 por derrota (el sistema
//    clásico FIBA/Euroliga de estas competiciones antiguas).
//  - Orden: puntos de clasificación (desc) → diferencia de puntos
//    anotados/recibidos (desc) → puntos anotados (desc). Sin datos de
//    enfrentamientos directos no se puede aplicar ese criterio, así que se
//    usa el siguiente más razonable disponible.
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

// País del equipo (nombre completo, en español), a partir de TEAM_INFO.
function teamCountryName(team) {
  const pais = ((TEAM_INFO[(team || '').toLowerCase()] || {}).pais || '').trim();
  return pais || null;
}

// Reparte los partidos de un grupo (fase de liga) en JORNADAS, de forma que
// en cada jornada cada equipo juegue como mucho una vez — igual que en la
// vida real. IMPORTANTE: el ORDEN en que linguasport (y por tanto nuestro
// scraper) lista los cruces de un grupo YA es el orden real de jornadas —
// los primeros "perRound" cruces son la jornada 1, los siguientes
// "perRound" son la jornada 2, y así sucesivamente (perRound = mitad de los
// equipos del grupo, redondeando hacia abajo si el grupo tiene un número
// impar de equipos). No hay que recalcularlo con ningún algoritmo de
// sorteo — con eso solo se conseguía un calendario "válido" pero inventado,
// que no coincidía con las jornadas reales (por eso antes salían mal). Aquí
// solo troceamos la lista tal cual viene.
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

// Pinta los partidos de un grupo ya organizados por jornada (ver arriba).
// Si por lo que sea no se puede calcular un calendario (datos raros o
// incompletos), cae de vuelta al listado plano de toda la vida.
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
          ${nextRoundByTeam ? `<div class="rh-qualify-note">✅ Pasan todos los equipos a la siguiente fase</div>` : (g.qualify ? `<div class="rh-qualify-note">✅ Clasifican los ${g.qualify} primeros</div>` : '')}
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

// Estado y selectores de la vista por fases de "Resultados históricos".
let _rhView = null;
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

// Recorre todas las eliminatorias "al mejor de N" de un JSON de resultados
// y detecta aquellas que traen partidos de más (jugados después de que la
// serie ya estuviera decidida) — el mismo problema que soluciona
// computeBestOfSeriesScore al pintar el resultado, pero aquí se usa para
// avisar en el momento de importar, antes de que el admin tenga que ir a
// mirar partido a partido en la ficha de Liga.
// Recorre todas las eliminatorias "al mejor de N" de un JSON de resultados
// y detecta aquellas con LITERALMENTE más partidos de los que caben en el
// formato (ej. 4 partidos en un mejor-de-3, imposible pase lo que pase) —
// un error real e inequívoco de los datos. Sirve para avisar en el momento
// de importar, antes de que el admin tenga que ir a mirar partido a
// partido en la ficha de Liga.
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

// Saca el conjunto de nombres de equipo que aparecen en un JSON de
// resultados históricos (tanto en los partidos de "rounds" como en las
// tablas de "standings", por si algún equipo solo aparece en la
// clasificación y nunca como local/visitante en el JSON).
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

// Da de alta automáticamente, en el historial de cada equipo
// (TEAM_COMP_HISTORY), la competición+temporada de un JSON de resultados
// recién importado: así no hace falta repetir a mano, equipo por equipo,
// una información que ya está en el propio JSON. Devuelve cuántos equipos
// se han tocado (para poder avisar al usuario).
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

// ── EXTRACCIÓN DE ESTADÍSTICAS POR JUGADOR ──────────────────────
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
              ronda: roundName || '',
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
              tap: p.tap ?? null,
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

// ── IMPORTADOR (Admin) ──────────────────────────────────────────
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

// Recorre TODAS las temporadas de resultados históricos ya subidas a
// Firestore (colección "resultados_historicos") y, para cada una, da de
// alta en TEAM_COMP_HISTORY a los equipos que falten, exactamente igual
// que hace importResultadosHistoricos() con una temporada nueva. Es el
// "modo retroactivo": sirve para rellenar de golpe todo lo que ya se
// importó antes de tener esta función.
async function backfillTeamCompHistoryFromResultados() {
  if (!isAdmin()) return;
  const statusEl = document.getElementById('admin-resultados-backfill-status');
  if (!isFirebaseInitialized || !db) {
    if (statusEl) statusEl.innerHTML = '<span style="color:var(--c-red);">Firebase no está conectado ahora mismo.</span>';
    return;
  }
  if (statusEl) statusEl.innerHTML = 'Revisando temporadas ya importadas...';
  try {
    const { collection, getDocs } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const snap = await getDocs(collection(db, "resultados_historicos"));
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

// Carga el contenido de un .json elegido con el selector de archivo en el
// textarea de importación (para no obligar a copiar/pegar a mano).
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

function openLigaPage(compKey, seasonYear) {
  if (!compKey) return;
  const overlay = document.getElementById('liga-page');
  if (!overlay) return;
  currentLgpComp = compKey;
  lgpSeasonYear = (typeof seasonYear === 'number') ? seasonYear : null;
  document.title=compKey+' · Basket Radar';
  renderLigaPage(compKey);
  document.querySelectorAll('.pj-page.open').forEach(p => { if (p !== overlay) p.classList.remove('open'); });
  overlay.classList.add('open');
  document.body.style.overflow = '';
  window.scrollTo(0, 0);
  navPush({ type: 'liga', id: compKey, season: lgpSeasonYear });
}

function closeLigaPage() {
  const overlay = document.getElementById('liga-page');
  if (overlay) overlay.classList.remove('open');
  document.body.style.overflow = '';
  // Cierre "silencioso" (solo oculta): se usa al pasar de una pantalla a otra.
  // Para el botón "Volver" y el atrás real, ver navBack().
}

// Construye la etiqueta de una temporada (ej. "2014-15") para el año de FIN
// indicado, conservando el formato de dígitos (2 o 4) de una temporada de
// muestra. Útil para partir un intervalo de temporadas en piezas más
// pequeñas.
function seasonLabelForEndYear(sampleSeason, endYear) {
  const m = (sampleSeason || '').trim().match(/^(\d{4})\s*-\s*(\d{2,4})$/);
  const fourDigit = !!(m && m[2].length === 4);
  const startYear = endYear - 1;
  // Cambio de siglo (ej. año de fin 2000): siempre 4 dígitos ("1999-2000"),
  // aunque la temporada de muestra use formato de 2 dígitos, para no
  // generar "1999-00" (ambiguo y no parseable correctamente).
  const endStr = (fourDigit || endYear % 100 === 0) ? String(endYear) : String(endYear).slice(-2);
  return `${startYear}-${endStr}`;
}

// Si "year" cae dentro de un tramo de varias temporadas seguidas (entrada
// con "seasonTo"), separa ese tramo en piezas más pequeñas para que la
// temporada "year" quede como una entrada propia, editable sin afectar al
// resto de temporadas del tramo (igual que se hace al recortar la etapa de
// un jugador por un punto intermedio). Devuelve la entrada de
// TEAM_COMP_HISTORY correspondiente a "year", creándola vacía si no había
// ninguna que la cubriera.
function ensureCompHistoryEntryForYear(team, year) {
  TEAM_COMP_HISTORY[team] = TEAM_COMP_HISTORY[team] || [];
  const list = TEAM_COMP_HISTORY[team];
  const idx = list.findIndex(e => compHistoryEntryCoversYear(e, year));
  if (idx === -1) {
    const entry = { season: seasonLabelForEndYear('2000-01', year), comps: [] };
    list.push(entry);
    return entry;
  }
  const entry = list[idx];
  const range = getCompHistoryEntryRange(entry);
  if (range.lo === range.hi) return entry; // ya es de una sola temporada, no hace falta partirla

  const pieces = [];
  if (year > range.lo) {
    pieces.push({ season: entry.season, seasonTo: seasonLabelForEndYear(entry.season, year - 1), comps: (entry.comps || []).slice() });
  }
  const ownEntry = { season: seasonLabelForEndYear(entry.season, year), comps: (entry.comps || []).slice() };
  pieces.push(ownEntry);
  if (year < range.hi) {
    pieces.push({ season: seasonLabelForEndYear(entry.season, year + 1), seasonTo: entry.seasonTo, comps: (entry.comps || []).slice() });
  }
  list.splice(idx, 1, ...pieces);
  return ownEntry;
}

// Temporadas disponibles para esta liga: años en los que, según el
// histórico de algún equipo (TEAM_COMP_HISTORY), esa liga aparece entre
// sus competiciones de ese año (contando también las temporadas cubiertas
// por un intervalo "Desde/Hasta").
function populateLgpSeasonSelect(compKey) {
  const sel = document.getElementById('lgp-season-select');
  if (!sel) return;
  const years = new Set();
  Object.values(TEAM_COMP_HISTORY).forEach(hist => (hist || []).forEach(entry => {
    if ((entry.comps || []).includes(compKey)) {
      const range = getCompHistoryEntryRange(entry);
      if (range) for (let y = range.lo; y <= range.hi; y++) years.add(y);
    }
  }));
  const sorted = Array.from(years).sort((a, b) => b - a);
  let opts = '<option value="">Temporada actual</option>';
  sorted.forEach(y => { opts += `<option value="${y}">${seasonEndYearToLabel(y)}</option>`; });
  sel.innerHTML = opts;
  sel.value = lgpSeasonYear || '';
}

function onLgpSeasonChange() {
  const sel = document.getElementById('lgp-season-select');
  lgpSeasonYear = sel.value ? parseInt(sel.value, 10) : null;
  renderLigaPage(currentLgpComp);
  // Recordamos la temporada elegida en la entrada actual del historial, para
  // que al volver atrás a esta liga se abra en ESA temporada.
  navUpdatePage({ season: lgpSeasonYear });
}

// Quita una competición del histórico de UN equipo para UNA temporada
// concreta (o de sus competiciones "actuales" si no se pasa temporada), sin
// tocar el resto de temporadas ni el resto de competiciones del equipo. Si
// esa temporada formaba parte de un intervalo de varias temporadas
// seguidas, el intervalo se parte automáticamente para no afectar al resto.
function removeTeamFromSeasonComp(team, compKey, seasonYear) {
  if (!team || !compKey) return;
  if (!seasonYear) {
    TEAM_COMPETITIONS[team] = (TEAM_COMPETITIONS[team] || []).filter(c => c !== compKey);
    return;
  }
  const list = TEAM_COMP_HISTORY[team] || [];
  if (!list.some(e => compHistoryEntryCoversYear(e, seasonYear))) return; // ya no pertenecía a esa liga esa temporada
  const entry = ensureCompHistoryEntryForYear(team, seasonYear);
  entry.comps = (entry.comps || []).filter(c => c !== compKey);
}

// Igual que removeTeamFromSeasonComp pero en sentido inverso: añade compKey
// a las competiciones de "team" para la temporada indicada (o a sus
// competiciones "actuales" si no se pasa temporada). Si esa temporada
// formaba parte de un intervalo de varias temporadas seguidas, el intervalo
// se parte automáticamente para no afectar al resto.
function addTeamToSeasonComp(team, compKey, seasonYear) {
  if (!team || !compKey) return;
  if (!seasonYear) {
    TEAM_COMPETITIONS[team] = TEAM_COMPETITIONS[team] || [];
    if (!TEAM_COMPETITIONS[team].includes(compKey)) TEAM_COMPETITIONS[team].push(compKey);
    return;
  }
  const entry = ensureCompHistoryEntryForYear(team, seasonYear);
  entry.comps = entry.comps || [];
  if (!entry.comps.includes(compKey)) entry.comps.push(compKey);
}

// Añade un equipo a la liga y temporada que se está viendo actualmente en
// la página de Liga. Si el equipo escrito no existe todavía en la base de
// datos, se ofrece crearlo sobre la marcha (igual que "+ Añadir equipo" en
// Equipos) y se coloca directamente en esta liga/temporada.
function addTeamToLigaSeason() {
  if (!isAdmin() || !currentLgpComp) return;
  const input = document.getElementById('lgp-add-team-input');
  const typed = input ? input.value.trim() : '';
  if (!typed) { showToast('Escribe o elige un equipo para añadir'); return; }
  const allTeams = getAllTeams();
  const existing = allTeams.find(t => t.toLowerCase() === typed.toLowerCase());
  let team = existing;
  if (!team) {
    if (!confirm(`"${typed}" todavía no existe como equipo.\n\n¿Crearlo y añadirlo directamente a esta liga/temporada?`)) return;
    team = typed;
    CUSTOM_TEAMS.push(team);
    CUSTOM_TEAMS.sort();
    ROSTERS[team] = ROSTERS[team] || [];
    TEAM_COMPETITIONS[team] = TEAM_COMPETITIONS[team] || [];
  }
  addTeamToSeasonComp(team, currentLgpComp, lgpSeasonYear);
  saveData();
  input.value = '';
  updateTeamLists();
  renderLigaPage(currentLgpComp);
  renderLigas();
  const seasonLabel = lgpSeasonYear ? `la temporada ${seasonEndYearToLabel(lgpSeasonYear)}` : 'la temporada actual';
  showToast(`✅ ${team} añadido a ${seasonLabel} en esta liga`);
}

function removeTeamFromLigaSeason(team) {
  if (!isAdmin() || !currentLgpComp) return;
  const seasonYear = lgpSeasonYear;
  const seasonLabel = seasonYear ? `la temporada ${seasonEndYearToLabel(seasonYear)}` : 'la temporada actual';
  if (!confirm(`¿Quitar a ${team} de ${seasonLabel} en esta liga?\n\nEsto no elimina al equipo de la base de datos, solo su relación con esta competición en esa temporada concreta.`)) return;
  removeTeamFromSeasonComp(team, currentLgpComp, seasonYear);
  saveData();
  renderLigaPage(currentLgpComp);
  renderLigas();
}

// Año de fundación (numérico) de un equipo, o null si no está registrado.
function getTeamFoundationYear(team) {
  const f = (TEAM_INFO[team.toLowerCase()] || {}).fundacion;
  const n = f ? parseInt(f, 10) : NaN;
  return isNaN(n) ? null : n;
}

function renderLigaPage(compKey) {
  if (!compKey) return;
  const isHistorical = !!lgpSeasonYear;
  const cfg = getAllCompetitions().find(c => c.key === compKey);
  const displayName = isHistorical ? getCompetitionNameForYear(compKey, lgpSeasonYear) : (cfg ? (cfg.label || cfg.key) : compKey);
  const logo = isHistorical ? getCompetitionLogoForYear(compKey, lgpSeasonYear) : getCompetitionLogo(compKey);
  const rawTeams = getTeamsForComp(compKey, isHistorical ? lgpSeasonYear : null);

  // ── RELACIÓN FUNDACIÓN ↔ TEMPORADA ──
  // Si el equipo tiene año de fundación registrado y esa temporada es
  // ANTERIOR a su fundación, no puede haber jugado ahí realmente: se separa
  // de la lista/mapa principal y se avisa, en vez de mostrarlo mezclado
  // como si fuera un dato válido más (fuente habitual de confusiones al
  // consultar temporadas antiguas).
  const teams = [];
  const excludedByFoundation = [];
  rawTeams.forEach(t => {
    const foundation = getTeamFoundationYear(t);
    if (isHistorical && foundation && lgpSeasonYear < foundation) {
      excludedByFoundation.push({ team: t, foundation });
    } else {
      teams.push(t);
    }
  });

  const countries = new Set(teams.map(t => (TEAM_INFO[t.toLowerCase()] || {}).pais).filter(Boolean));

  // ── CABECERA ──
  document.getElementById('lgp-header').innerHTML = `
    <button class="pj-back" onclick="navBack()">← Volver</button>
    <div class="pj-hero">
      <div class="pj-hero-photo pj-hero-logo">
        ${logo ? `<img loading="lazy" decoding="async" class="comp-logo-xl" src="${logo}" alt="${displayName}">` : `<div class="comp-logo-placeholder">${displayName[0]}</div>`}
      </div>
      <div class="pj-hero-info">
        <div class="pj-hero-flags">${isHistorical ? `<span class="pj-flag">📅 Temporada ${seasonEndYearToLabel(lgpSeasonYear)}</span>` : `<span class="pj-flag">📅 Temporada actual</span>`}</div>
        <h1 class="pj-hero-name">${displayName}</h1>
        <div class="pj-hero-sub">${teams.length} equipo${teams.length === 1 ? '' : 's'}${countries.size ? ` · ${countries.size} país${countries.size === 1 ? '' : 'es'}` : ''}</div>
      </div>
    </div>`;

  // ── RESUMEN ──
  document.getElementById('lgp-quickstats').innerHTML = `
    <div class="pj-qs-card"><div class="pj-qs-n">${teams.length}</div><div class="pj-qs-l">Equipos</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${countries.size}</div><div class="pj-qs-l">Países</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n" style="font-size:15px;">${isHistorical ? seasonEndYearToLabel(lgpSeasonYear) : 'Actual'}</div><div class="pj-qs-l">Temporada</div></div>`;

  populateLgpSeasonSelect(compKey);

  // ── AVISO DE FUNDACIÓN ──
  const warningEl = document.getElementById('lgp-foundation-warning');
  if (warningEl) {
    warningEl.innerHTML = excludedByFoundation.length ? `
      <div class="lgp-foundation-warning">
        <strong>⚠ ${excludedByFoundation.length} equipo${excludedByFoundation.length === 1 ? '' : 's'} ocultado${excludedByFoundation.length === 1 ? '' : 's'} del mapa y del listado</strong>: según su fundación registrada, todavía no existía${excludedByFoundation.length === 1 ? '' : 'n'} en esta temporada.
        <div style="margin-top:6px;">
          ${excludedByFoundation.map(e => `
            <span class="lgp-foundation-chip">
              ${e.team} · fundado en ${e.foundation}
              <button class="card-action-btn edit" onclick="editTeamFromLigaPage('${e.team.replace(/'/g, "\\'")}')" title="Corregir año de fundación o competiciones de ${e.team}">✏️</button>
            </span>`).join('')}
        </div>
      </div>` : '';
  }

  // ── MAPA ──
  renderLigaMap(teams, isHistorical ? lgpSeasonYear : null);

  // ── LISTADO DE EQUIPOS ──
  const teamsEl = document.getElementById('lgp-teams');
  teamsEl.innerHTML = teams.length ? teams.map(t => {
    const escTeam = t.replace(/'/g, "\\'");
    const displayTeamName = isHistorical ? getTeamNameForYear(t, lgpSeasonYear) : t;
    return `
    <div class="pj-related-card lgp-team-card" onclick="closeLigaPage(); showTeamPage('${escTeam}', ${isHistorical ? lgpSeasonYear : 'null'}, {compKey:'${compKey}', seasonYear: ${isHistorical ? lgpSeasonYear : 'null'}})">
      <div class="card-actions">
        <button class="card-action-btn edit" onclick="event.stopPropagation(); editTeamFromLigaPage('${escTeam}')" title="Editar equipo">
          <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
        </button>
        <button class="card-action-btn del" onclick="event.stopPropagation(); removeTeamFromLigaSeason('${escTeam}')" title="Quitar equipo de esta temporada">
          <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12"></path></svg>
        </button>
      </div>
      <div style="display:flex; justify-content:center; margin-bottom:8px;">${teamLogoHtml(t, 'lg', isHistorical ? lgpSeasonYear : undefined)}</div>
      <div class="pj-related-name">${displayTeamName}</div>
      <div class="pj-related-sub">${((TEAM_INFO[t.toLowerCase()] || {}).pais) || ''}</div>
    </div>`;
  }).join('') : '<div class="pp-empty">No se han encontrado equipos para esta liga en esta temporada.</div>';

  // ── RESULTADOS HISTÓRICOS (si esta temporada tiene datos importados) ──
  loadAndRenderLgpResultados(compKey, isHistorical ? lgpSeasonYear : null);
}

// ── MAPA DE LA PÁGINA DE LIGA (misma lógica que el mapa general, pero en
// su propia instancia de Leaflet para no interferir con la pestaña "Mapa") ──
let ligaLeafletMap = null;
let ligaMarkerCluster = null;
let ligaTileLayer = null;
let ligaTileIsDark = null;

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

// Encuadra el mapa de la ficha de Liga para que se vea justo la zona donde
// están los equipos de esa liga/temporada, en vez de quedarse siempre con
// la vista general de Europa. Se llama con un pequeño debounce cada vez que
// se añade un marcador (los hay que se geolocalizan al vuelo, de forma
// asíncrona, así que el encuadre se va reajustando solo según van
// apareciendo). "maxZoom" evita que, si hay pocos equipos muy juntos (o solo
// uno), se acerque demasiado y se quede sin contexto alrededor.
function fitLigaMapToMarkers() {
  if (!ligaLeafletMap || !ligaMarkerCluster) return;
  const bounds = ligaMarkerCluster.getBounds();
  if (!bounds.isValid()) return;
  ligaLeafletMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 8 });
}
const fitLigaMapToMarkersDebounced = debounce(fitLigaMapToMarkers, 250);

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

function showTeamPage(teamName, seasonEndYear, origin) {
  if (!teamName) return;
  const overlay = document.getElementById('eq-page');
  if (!overlay) { if (typeof goToPlantilla === 'function') goToPlantilla(teamName); return; }
  currentEqpTeam = teamName;
  // Si venimos de una pantalla que ya tiene una temporada concreta en
  // contexto (p.ej. los partidos/clasificación de una liga en una temporada
  // histórica), abrimos la ficha del equipo directamente en ESA temporada en
  // vez de en la temporada actual, para que el roster que se vea coincida
  // con la temporada desde la que se ha pinchado.
  eqpSeasonYear = (typeof seasonEndYear === 'number') ? seasonEndYear : null;
  // Guardamos de qué liga+temporada venimos (si viene de alguna) para poder
  // volver exactamente ahí si se edita el equipo desde esta ficha. Si no se
  // pasa "origin" (p.ej. se entra desde Plantillas, un jugador, etc.) se
  // limpia, para no arrastrar un origen de una visita anterior.
  teamPageOrigin = origin || null;
  document.title=teamName+' · Basket Radar';
  renderTeamPage(teamName);
  document.querySelectorAll('.pj-page.open').forEach(p => { if (p !== overlay) p.classList.remove('open'); });
  overlay.classList.add('open');
  document.body.style.overflow = '';
  window.scrollTo(0, 0);
  navPush({ type: 'equipo', id: teamName, season: eqpSeasonYear, origin: teamPageOrigin });
}

function closeTeamPage() {
  const overlay = document.getElementById('eq-page');
  if (overlay) overlay.classList.remove('open');
  document.body.style.overflow = '';
}

// Botón "Editar" de la ficha de equipo: antes de cerrar la ficha y abrir el
// modal de edición, guardamos (si existe) la liga+temporada desde la que se
// había abierto esa ficha, para poder volver exactamente ahí al terminar de
// editar en vez de acabar en el listado general de Ligas (ver closeModal).
function editTeamFromTeamPage(team) {
  pendingTeamEditReturn = teamPageOrigin;
  closeTeamPage();
  openEditTeamModal(team);
}

// Lápiz de edición rápida de un equipo directamente desde el listado de la
// página de liga (sin pasar por la ficha del equipo): igual que arriba,
// recordamos la liga+temporada actual para reabrirla al cerrar el modal.
function editTeamFromLigaPage(team) {
  pendingTeamEditReturn = currentLgpComp ? { compKey: currentLgpComp, seasonYear: lgpSeasonYear } : null;
  closeLigaPage();
  openEditTeamModal(team);
}

// ════════════════════════════════════════════════════════════════
// RENDER COMPLETO DE LA PÁGINA DE EQUIPO
// ════════════════════════════════════════════════════════════════
// playerName/team: de quién y en qué equipo. seasonEndYear (opcional): año de
// FIN de la temporada que se quiere consultar (p.ej. 2025 = temporada
// 2024-25; 2027 = temporada 2026-27), el mismo criterio que usa
// getHistoricalRoster/populateEqpSeasonSelect en toda la app.
//
// Si se pasa seasonEndYear, la función es ESTRICTA: solo devuelve un salario
// si hay uno registrado explícitamente PARA ESA TEMPORADA CONCRETA (bien en
// un movimiento cuyo contrato empieza esa temporada, bien en el desglose
// "salarios por año" de la etapa). Nunca "rellena" con el salario más
// reciente de otra temporada distinta ni con el de una etapa distinta —
// antes se devolvía siempre "el último salario conocido" sin mirar si
// coincidía con la temporada que se estaba consultando, lo que hacía que al
// mirar la plantilla histórica de 2026-27 aparecieran salarios que en
// realidad eran de 2024-25 (u otra temporada cualquiera), mezclando datos de
// años distintos sin ningún sentido.
//
// Si NO se pasa seasonEndYear (vista de "temporada actual"), se mantiene el
// comportamiento de siempre: el salario más reciente conocido para ese
// jugador en ese equipo, que es lo correcto para el contrato vigente hoy.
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
        <div class="pj-hero-flags">${tinfo.pais ? `<span class="pj-flag">${flagEmoji(tinfo.pais)} ${tinfo.pais}</span>` : ''}${tinfo.ciudad ? `<span class="pj-flag">📍 ${tinfo.ciudad}</span>` : ''}</div>
        <h1 class="pj-hero-name">${getTeamNameForYear(team,eqpSeasonYear)}</h1>
        <div class="pj-hero-sub">
          ${tinfo.pabellon ? `<span>🏟 ${tinfo.pabellon}</span>` : ''}
          ${tinfo.capacidad ? `<span>👥 ${Number(tinfo.capacidad).toLocaleString('es-ES')} asientos</span>` : ''}
          ${tinfo.fundacion ? `<span>Fundado en ${tinfo.fundacion}</span>` : ''}
          ${tinfo.colores ? `<span>🎨 ${tinfo.colores}</span>` : ''}
        </div>
        <div class="pj-hero-team">
          ${coach ? `<span>🧑‍💼 Entrenador: <strong style="cursor:pointer;color:var(--c-blue)" onclick="closeTeamPage(); showPlayerPage('${coach.n.replace(/'/g,"\\'")}')">${coach.n}</strong></span>` : ''}
          ${tinfo.presidente ? `<span style="margin-left:10px;">🎖 Presidente: <strong>${tinfo.presidente}</strong></span>` : ''}
        </div>
        <div class="pj-hero-contract">
          ${comps.map(c => compBadgeHtml(c, eqpSeasonYear || null)).join('')}
          ${tinfo.web ? `<a class="pj-badge" href="${tinfo.web}" target="_blank" rel="noopener">🌐 Web oficial</a>` : ''}
        </div>
      </div>
      <div class="pj-hero-actions">
        <button class="pj-share-btn" onclick="copyTeamLink('${team.replace(/'/g,"\\'")}')" title="Copiar enlace">🔗 Compartir</button>
        <button class="btn-secondary admin-only-tab" onclick="editTeamFromTeamPage('${team.replace(/'/g,"\\'")}')" title="Editar equipo">✏️ Editar</button>
      </div>
    </div>`;

  // ── TARJETAS RÁPIDAS ──
  const ages = players.map(p => calcAge((getPlayerInfo(p.n) || {}).fechaNacimiento, seasonRefDate)).filter(Boolean);
  const heights = players.map(p => parseFloat((getPlayerInfo(p.n) || {}).altura)).filter(v => !isNaN(v));
  const salaries = players.map(p => _parseSalary(getPlayerSalaryAtTeam(p.n, team, eqpSeasonYear || undefined))).filter(v => v > 0);
  const totalSalary = salaries.reduce((a, b) => a + b, 0);
  const expiryYear=eqpSeasonYear || getCurrentSeasonEndYear();
  const expiring = players.filter(p => p.c && p.c.includes(String(expiryYear))).length;
  const teamRumorsCount = rumors.filter(r => r.origen === team || r.destino === team).length;
  const teamMovsCount = eqpTeamMovements(team).length;

  document.getElementById('eqp-quickstats').innerHTML = `
    <div class="pj-qs-card"><div class="pj-qs-n">${players.length}</div><div class="pj-qs-l">Plantilla</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${ages.length ? (ages.reduce((a,b)=>a+b,0)/ages.length).toFixed(1) : '—'}</div><div class="pj-qs-l">Edad media</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${heights.length ? Math.round(heights.reduce((a,b)=>a+b,0)/heights.length) : '—'}</div><div class="pj-qs-l">Altura media (cm)</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n" style="color:var(--brand-orange)">${totalSalary ? maskSalary(_formatSalary(totalSalary)) : '—'}</div><div class="pj-qs-l">Salario total</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n" style="color:var(--brand-purple)">${expiring}</div><div class="pj-qs-l">Contratos que vencen en ${expiryYear}</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n" style="color:var(--brand-purple)">${teamRumorsCount}</div><div class="pj-qs-l">Rumores activos</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${teamMovsCount}</div><div class="pj-qs-l">Movimientos</div></div>
  `;

  // ── PLANTILLA (tarjetas) + selector de temporada ──
  populateEqpSeasonSelect(team);
  document.getElementById('eqp-coach').innerHTML = coach
    ? `<div class="pj-mov-card" style="cursor:pointer; margin-top:14px;" onclick="closeTeamPage(); showPlayerPage('${coach.n.replace(/'/g,"\\'")}')">
        <div class="pj-mov-dot" style="background:var(--c-blue-bg); color:var(--c-blue);">🧑‍💼</div>
        <div class="pj-mov-body"><div class="pj-mov-title">${coach.n}</div><div class="pj-mov-sub">Entrenador</div></div>
      </div>` : '';
  const ini = s => s.split(' ').slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
  document.getElementById('eqp-roster').innerHTML = players.length ? players.map(p => {
    const pinfo = getPlayerInfo(p.n);
    const age = calcAge(pinfo.fechaNacimiento, seasonRefDate);
    const sal = getPlayerSalaryAtTeam(p.n, team, eqpSeasonYear || undefined);
    const avatarHtml = pinfo.foto
      ? `<img loading="lazy" decoding="async" src="${pinfo.foto}" alt="${p.n}" onerror="this.parentElement.textContent='${ini(p.n)}';" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;">`
      : ini(p.n);
    return `<a class="eqp-player-card" href="${navPageUrl({type:'jugador',id:p.n})}" onclick="return followPlayer(event,this)">
      <div class="eqp-player-photo">${avatarHtml}</div>
      <div class="eqp-player-name">${p.n}</div>
      <div class="eqp-player-meta">${pinfo.posicion || '—'}${age ? ' · ' + age + ' años' : ''}</div>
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
      <div class="pj-mov-dot" style="background:var(--c-amber-bg); color:var(--c-amber);">💬</div>
      <div class="pj-mov-body">
        <div class="pj-mov-title">${r.jugador} — ${r.origen || '—'} → ${r.destino || '—'}</div>
        <div class="pj-mov-sub">Fiabilidad: ${r.fiabilidad} · ${formatDisplayDate(r.fecha)}</div>
      </div>
      <span class="pj-badge ${r.fiabilidad === 'Alta' ? 'green' : r.fiabilidad === 'Media' ? 'amber' : ''}">${r.fiabilidad}</span>
    </div>`).join('') : '<div class="pp-empty">Sin rumores activos.</div>';

  // ── SALARY TRACKER ──
  renderTeamSalaryTracker(players, team, totalSalary, salaries, eqpSeasonYear || undefined);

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
      <div class="pj-trophy-icon">${getCompetitionLogo(g.comp) ? compLogoHtml(g.comp, 'lg') : '🏆'}</div>
      <div class="pj-trophy-comp">${g.comp}</div>
      <div class="pj-trophy-years">
        ${g.years.map(y => `<span class="trophy-chip">${seasonLabelFromEndYear(y)}</span>`).join('')}
      </div>
    </div>`).join('') : '<div class="pp-empty">Sin títulos registrados. Añádelos con el botón 🏆 desde Equipos.</div>';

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
}

function renderTeamSalaryTracker(players, team, totalSalary, salaries, seasonEndYear) {
  const el = document.getElementById('eqp-salary');
  if (!players.length) { el.innerHTML = '<div class="pp-empty">Sin datos salariales.</div>'; return; }
  if (!isPremiumUser()) { el.innerHTML = salaryGateHtml('El desglose salarial del equipo es solo para usuarios premium'); return; }
  // Reparto por posiciones
  const byPos = {};
  players.forEach(p => {
    const pos = (getPlayerInfo(p.n) || {}).posicion || 'Sin posición';
    const sal = _parseSalary(getPlayerSalaryAtTeam(p.n, team, seasonEndYear));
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
  players.forEach(p => { const s = _parseSalary(getPlayerSalaryAtTeam(p.n, team, seasonEndYear)); if (s > maxSal) { maxSal = s; maxPlayer = p.n; } });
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
        <div class="pj-qs-card"><div class="pj-qs-n" style="color:var(--brand-orange)">${totalSalary ? _formatSalary(totalSalary) : '—'}</div><div class="pj-qs-l">Salario total</div></div>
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

function calcAge(dateStr, referenceDate) {
  if (!dateStr) return null;
  const b = new Date(dateStr);
  if (isNaN(b.getTime())) return null;
  // Si se pasa una fecha de referencia (p.ej. una temporada histórica),
  // calculamos la edad en ESE momento en lugar de con la fecha de hoy.
  const t = referenceDate ? new Date(referenceDate) : new Date();
  if (isNaN(t.getTime())) return null;
  let age = t.getFullYear() - b.getFullYear();
  const m = t.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && t.getDate() < b.getDate())) age--;
  return age;
}

// Banderas y abreviaturas de país en un ÚNICO diccionario (antes eran dos
// listas separadas —una para el emoji, otra para el código de 3 letras—
// que no tenían exactamente los mismos países: si un país solo estaba en
// una de las dos, ese equipo se quedaba con la bandera "genérica" 🌍 (el
// "mundo" que veías en algunos equipos) o sin código. Con un solo
// diccionario esto ya no puede desincronizarse. Las claves van en
// ESPAÑOL, tal cual se escribe el país al editar un equipo/jugador.
const COUNTRY_INFO = {
  'España':{code:'ESP',flag:'🇪🇸'}, 'Estados Unidos':{code:'USA',flag:'🇺🇸'}, 'USA':{code:'USA',flag:'🇺🇸'},
  'Serbia':{code:'SRB',flag:'🇷🇸'}, 'Francia':{code:'FRA',flag:'🇫🇷'}, 'Grecia':{code:'GRE',flag:'🇬🇷'},
  'Italia':{code:'ITA',flag:'🇮🇹'}, 'Lituania':{code:'LTU',flag:'🇱🇹'}, 'Turquía':{code:'TUR',flag:'🇹🇷'},
  'Alemania':{code:'GER',flag:'🇩🇪'}, 'Croacia':{code:'CRO',flag:'🇭🇷'}, 'Eslovenia':{code:'SLO',flag:'🇸🇮'},
  'Montenegro':{code:'MNE',flag:'🇲🇪'}, 'Israel':{code:'ISR',flag:'🇮🇱'}, 'Rusia':{code:'RUS',flag:'🇷🇺'},
  'Canadá':{code:'CAN',flag:'🇨🇦'}, 'Australia':{code:'AUS',flag:'🇦🇺'}, 'Bélgica':{code:'BEL',flag:'🇧🇪'},
  'Polonia':{code:'POL',flag:'🇵🇱'}, 'República Checa':{code:'CZE',flag:'🇨🇿'}, 'Georgia':{code:'GEO',flag:'🇬🇪'},
  'Letonia':{code:'LAT',flag:'🇱🇻'}, 'Ucrania':{code:'UKR',flag:'🇺🇦'}, 'Portugal':{code:'POR',flag:'🇵🇹'},
  'Bosnia':{code:'BIH',flag:'🇧🇦'}, 'Macedonia del Norte':{code:'MKD',flag:'🇲🇰'}, 'Finlandia':{code:'FIN',flag:'🇫🇮'},
  'Suecia':{code:'SWE',flag:'🇸🇪'}, 'Angola':{code:'ANG',flag:'🇦🇴'}, 'Senegal':{code:'SEN',flag:'🇸🇳'},
  'Nigeria':{code:'NGR',flag:'🇳🇬'}, 'Brasil':{code:'BRA',flag:'🇧🇷'}, 'Argentina':{code:'ARG',flag:'🇦🇷'},
  'Puerto Rico':{code:'PUR',flag:'🇵🇷'}, 'República Dominicana':{code:'DOM',flag:'🇩🇴'},
  'Camerún':{code:'CMR',flag:'🇨🇲'}, 'Congo':{code:'COD',flag:'🇨🇩'}, 'Mali':{code:'MLI',flag:'🇲🇱'},
  'Reino Unido':{code:'GBR',flag:'🇬🇧'}, 'Suiza':{code:'SUI',flag:'🇨🇭'}, 'Países Bajos':{code:'NED',flag:'🇳🇱'},
  'Hungría':{code:'HUN',flag:'🇭🇺'}, 'Eslovaquia':{code:'SVK',flag:'🇸🇰'}, 'Austria':{code:'AUT',flag:'🇦🇹'},
  'Japón':{code:'JPN',flag:'🇯🇵'}, 'China':{code:'CHN',flag:'🇨🇳'}, 'Nueva Zelanda':{code:'NZL',flag:'🇳🇿'},
  'Chipre':{code:'CYP',flag:'🇨🇾'}, 'Albania':{code:'ALB',flag:'🇦🇱'},
  'Inglaterra':{code:'ENG',flag:'🏴󠁧󠁢󠁥󠁮󠁧󠁿'}, 'Escocia':{code:'SCO',flag:'🏴󠁧󠁢󠁳󠁣󠁴󠁿'},
  // Resto de países que pueden aparecer en ligas europeas de baloncesto,
  // que antes no estaban en ninguno de los dos diccionarios viejos.
  'Estonia':{code:'EST',flag:'🇪🇪'}, 'Rumanía':{code:'ROU',flag:'🇷🇴'}, 'Bulgaria':{code:'BUL',flag:'🇧🇬'},
  'Irlanda':{code:'IRL',flag:'🇮🇪'}, 'Islandia':{code:'ISL',flag:'🇮🇸'}, 'Dinamarca':{code:'DEN',flag:'🇩🇰'},
  'Noruega':{code:'NOR',flag:'🇳🇴'}, 'Luxemburgo':{code:'LUX',flag:'🇱🇺'}, 'Malta':{code:'MLT',flag:'🇲🇹'},
  'Kosovo':{code:'KOS',flag:'🇽🇰'}, 'República de Macedonia':{code:'MKD',flag:'🇲🇰'},
  'México':{code:'MEX',flag:'🇲🇽'}, 'Venezuela':{code:'VEN',flag:'🇻🇪'}, 'Colombia':{code:'COL',flag:'🇨🇴'},
  'Uruguay':{code:'URU',flag:'🇺🇾'}, 'Chile':{code:'CHI',flag:'🇨🇱'}, 'Panamá':{code:'PAN',flag:'🇵🇦'},
  'Cuba':{code:'CUB',flag:'🇨🇺'}, 'Costa de Marfil':{code:'CIV',flag:'🇨🇮'}, 'Túnez':{code:'TUN',flag:'🇹🇳'},
  'Egipto':{code:'EGY',flag:'🇪🇬'}, 'Marruecos':{code:'MAR',flag:'🇲🇦'}, 'Sudán del Sur':{code:'SSD',flag:'🇸🇸'},
  'Guinea':{code:'GUI',flag:'🇬🇳'}, 'República Democrática del Congo':{code:'COD',flag:'🇨🇩'},
  'Corea del Sur':{code:'KOR',flag:'🇰🇷'}, 'Filipinas':{code:'PHI',flag:'🇵🇭'}
};
function flagEmoji(nat) {
  return (nat && COUNTRY_INFO[nat] && COUNTRY_INFO[nat].flag) || '🌍';
}

// Abreviatura de 3 letras (estilo FIBA) para el país de un equipo, a partir
// del nombre de país guardado en TEAM_INFO (en español). Si no se conoce el
// país o no está en el diccionario, devuelve null (y simplemente no se
// muestra nada, en vez de un texto raro).
function countryAbbrev(team) {
  const pais = ((TEAM_INFO[(team || '').toLowerCase()] || {}).pais || '').trim();
  return (COUNTRY_INFO[pais] && COUNTRY_INFO[pais].code) || null;
}
// Chip pequeño con escudo + nombre + país, reutilizado en partidos y
// clasificaciones de "Resultados históricos". Todo el chip es clicable y
// lleva a la ficha del equipo si existe en tu base de datos.
// Los resultados históricos (Firestore) guardan los equipos con el nombre
// tal cual venía al importarlos. Si después renombras un equipo, ese texto
// viejo seguía saliendo en los partidos (aunque el mapa, la ficha, etc. ya
// usaran el nuevo). Aquí lo convertimos al equipo ACTUAL: coincidencia
// exacta con un equipo existente o, si no, con un "nombre anterior"
// registrado (TEAM_ALIASES). Sin adivinar por parecido, para no cruzar
// equipos distintos por error. Memoizado por render.
let _rhTeamResolveCache = null;
function rhResolveTeam(raw) {
  if (!raw) return raw;
  if (!_rhTeamResolveCache) {
    const teams = getAllTeams();
    _rhTeamResolveCache = { byLower: new Map(teams.map(t => [t.toLowerCase(), t])), memo: new Map() };
  }
  const c = _rhTeamResolveCache;
  if (c.memo.has(raw)) return c.memo.get(raw);
  const key = raw.trim().toLowerCase();
  let out = c.byLower.get(key);
  if (!out) {
    const alias = resolveTeamAlias(raw);
    if (alias && c.byLower.has(alias.canonical.toLowerCase())) out = c.byLower.get(alias.canonical.toLowerCase());
  }
  out = out || raw;
  c.memo.set(raw, out);
  return out;
}

function rhTeamChip(rawTeam, seasonYear, isWinner) {
  const team = rhResolveTeam(rawTeam);
  // Nombre a mostrar: el que tenía el equipo ESA temporada (si tiene
  // "nombres anteriores" con años) o el actual; igual que en el listado de
  // equipos de la liga.
  const shownName = (typeof seasonYear === 'number') ? getTeamNameForYear(team, seasonYear) : team;
  const code = countryAbbrev(team);
  // En móvil se sustituye la abreviatura de 3 letras por el emoji de la
  // bandera del país (ocupa menos y se lee más rápido en pantallas
  // pequeñas); en escritorio se sigue viendo la abreviatura. Se pintan los
  // dos en el HTML y es el CSS (@media) el que decide cuál se ve según el
  // ancho de pantalla, sin depender de detectar el dispositivo en JS.
  // (Antes la bandera solo se calculaba SI ya había código de 3 letras;
  // como los dos venían de diccionarios distintos y no siempre coincidían,
  // algunos equipos se quedaban con el emoji "genérico" 🌍. Ahora los dos
  // salen del mismo diccionario, así que van siempre a la vez.)
  const pais = teamCountryName(team);
  const flag = pais ? flagEmoji(pais) : null;
  const escTeam = (team || '').replace(/'/g, "\\'");
  // Pasamos la temporada de la liga que se está viendo (partidos/clasificación
  // de "Resultados históricos") a showTeamPage, para que la ficha del equipo
  // se abra directamente con el roster de ESA temporada, no el actual.
  const seasonArg = (typeof seasonYear === 'number') ? seasonYear : 'null';
  return `
    <span class="rh-team-chip${isWinner === true ? ' rh-team-winner' : ''}${isWinner === false ? ' rh-team-loser' : ''}" onclick="closeLigaPage(); showTeamPage('${escTeam}', ${seasonArg}, {compKey:'${currentLgpComp}', seasonYear: ${seasonArg}})" title="Ver ficha de ${team}">
      <span class="rh-team-logo">${teamLogoHtml(team, 'sm', seasonYear)}</span>
      <span class="rh-team-name">${shownName}${code ? ` <span class="rh-team-country">${code}</span>` : ''}${flag ? `<span class="rh-team-flag" aria-hidden="true">${flag}</span>` : ''}</span>
      ${isWinner === true ? '<span class="rh-winner-badge" title="Gana la eliminatoria">✔</span>' : ''}
    </span>`;
}

function showPlayerPage(playerName) {
  if (!playerName) return;
  const overlay = document.getElementById('pj-page');
  if (!overlay) return;
  currentPanelPlayer = playerName;
  document.title=playerName+' · Basket Radar';
  renderPlayerPage(playerName);
  document.querySelectorAll('.pj-page.open').forEach(p => { if (p !== overlay) p.classList.remove('open'); });
  overlay.classList.add('open');
  document.body.style.overflow = '';
  window.scrollTo(0, 0);
  navPush({ type: 'jugador', id: playerName });
}

function closePlayerPage() {
  const overlay = document.getElementById('pj-page');
  if (overlay) overlay.classList.remove('open');
  document.body.style.overflow = '';
}

function getPlayerCurrentTeam(playerName) {
  let team = null, contrato = null, isCoach = false;
  Object.entries(ROSTERS).forEach(([t, players]) => {
    const found = players.find(p => p.n.toLowerCase() === playerName.toLowerCase());
    if (found) { team = t; contrato = found.c; isCoach = !!found.isCoach; }
  });
  return { team, contrato, isCoach };
}

function findRelatedPlayers(playerName, pinfo, team) {
  const nameLower = playerName.toLowerCase();
  const currentYear = new Date().getFullYear() + 1;

  // 1. Temporadas (equipo+año) en las que ha jugado el propio jugador, según
  // su historial de carrera guardado en la base de datos.
  const myStints = getPlayerCareerWithIds(playerName);
  const mySeasons = new Set();
  myStints.forEach(s => {
    if (!s.team || !s.from) return;
    const to = s.to || currentYear;
    for (let y = s.from; y < to; y++) mySeasons.add(s.team.toLowerCase() + '|' + y);
  });

  const candidates = new Map(); // lowerKey -> { name, sharedSeasons, team, info, score }

  // 2. Para cada jugador con historial de carrera, contamos cuántas
  // temporadas coinciden exactamente (mismo equipo, mismo año) con el jugador actual.
  const careerData = getCareerData();
  Object.entries(careerData).forEach(([lowerKey, stints]) => {
    if (lowerKey === nameLower || !mySeasons.size) return;
    let shared = 0;
    (stints || []).forEach(s => {
      if (!s.team || !s.from) return;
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
  Object.entries(ROSTERS).forEach(([t, players]) => {
    players.forEach(p => {
      if (p.n.toLowerCase() === nameLower || p.isCoach) return;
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
      let curTeam = null;
      Object.entries(ROSTERS).forEach(([t, players]) => { if (players.some(p => p.n.toLowerCase() === key)) curTeam = t; });
      c.team = curTeam;
      c.score = c.score || 0;
    }
  });

  const all = Array.from(candidates.values());
  // Orden principal: temporadas jugadas juntos (de más a menos). Empate: la
  // señal secundaria (mismo equipo actual / posición / nacionalidad).
  all.sort((a, b) => (b.sharedSeasons - a.sharedSeasons) || ((b.score || 0) - (a.score || 0)));
  return all.slice(0, 8);
}

// ═══════════════════════════════════════════════════════════════════
// FICHA DE CLUB · MOVIMIENTOS
// En vez de una lista larga con "Club → Club" repetido en cada fila, se
// presentan desde el punto de vista del club: ENTRADAS a la izquierda y
// SALIDAS a la derecha, con filtros por tipo y temporada, filas compactas
// y las renovaciones aparte.
// ═══════════════════════════════════════════════════════════════════
// Una BAJA de un club que viene seguida de un ALTA del mismo jugador desde ese
// mismo club hacia otro equipo es UN solo hecho (el jugador se va a otro club):
// en las fichas se muestra solo el alta al otro equipo, no también la baja.
// (Una baja sin alta asociada —el jugador se queda libre— sí se muestra.)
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
const EQP_MOV_PREVIEW = 6;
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
  // Orden: se respeta el orden MANUAL que el usuario fija en el editor de
  // carrera (campo "order", el mismo que usa el panel de admin), no solo el
  // año de fichaje. Antes esta vista ordenaba solo por "from", así que dos
  // etapas con el mismo año (p.ej. una etapa nueva colocada a mano al final)
  // podían salir en un orden distinto al del editor.
  const stints = enforceNestedStintsBelowParent(
    getPlayerCareerWithIds(playerName).slice().sort((a, b) => (a.order || 0) - (b.order || 0))
  );
  const playerMovs = movements.filter(m => m.jugador.toLowerCase() === playerName.toLowerCase() && !m.cancelado && !isBajaSuperseded(m))
    .sort((a, b) => new Date(b.fecha || 0) - new Date(a.fecha || 0));
  const playerRumors = rumors.filter(r => r.jugador.toLowerCase() === playerName.toLowerCase());
  const age = calcAge(pinfo.fechaNacimiento);
  const nacionalidades = [pinfo.nacionalidad, pinfo.nacionalidad2].filter(Boolean);
  const isFreeAgent = !team && !isCoach;
  const lastSalary = playerMovs.find(m => m.salario)?.salario;

  // ── CABECERA ──
  const avatarHtml = pinfo.foto
    ? `<img loading="lazy" decoding="async" src="${pinfo.foto}" alt="${playerName}" onerror="this.parentElement.textContent='${ini(playerName)}';" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;">`
    : ini(playerName);
  const flagsHtml = nacionalidades.length
    ? nacionalidades.map(n => `<span class="pj-flag" title="${n}">${flagEmoji(n)} ${n}</span>`).join('')
    : '<span class="pj-flag">🌍 Nacionalidad no registrada</span>';
  const teamBlockHtml = team
    ? `${teamLogoHtml(team, 'sm')} <span class="pj-team-name" onclick="closePlayerPage(); showTeamPage('${team.replace(/'/g,"\\'")}')" style="cursor:pointer;">${team}</span>`
    : (playerStatus && /retirad/i.test(playerStatus) ? '<span class="pj-badge free">Retirado</span>' : (isFreeAgent ? '<span class="pj-badge free">Agente libre</span>' : '—'));
  const teamComps = team ? (TEAM_COMPETITIONS[team] || []) : [];

  document.getElementById('pj-header').innerHTML = `
    <button class="pj-back" onclick="navBack()">← Volver</button>
    <div class="pj-hero">
      <div class="pj-hero-photo">${avatarHtml}</div>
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
          ${contrato ? `<span class="pj-badge">📄 ${contrato}</span>` : ''}
          ${lastSalary ? `<span class="pj-badge green">💰 ${maskSalary(lastSalary)}</span>` : ''}
        </div>
      </div>
      <div class="pj-hero-actions">
        <button class="pj-share-btn" onclick="copyPlayerLink('${playerName.replace(/'/g,"\\'")}')" title="Copiar enlace">🔗 Compartir</button>
        <button class="btn-secondary admin-only-tab" onclick="closePlayerPage(); openPlayerEditPanel('${playerName.replace(/'/g,"\\'")}')" title="Editar ficha">✏️ Editar</button>
      </div>
    </div>`;

  // ── INFO RÁPIDA ──
  const titulos = stints.filter(s => s.titulo).length;
  document.getElementById('pj-quickstats').innerHTML = `
    <div class="pj-qs-card"><div class="pj-qs-n">${stints.length || '—'}</div><div class="pj-qs-l">Etapas / Equipos</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${new Set(stints.map(s => s.team).filter(t => !isNonTeam(t))).size || '—'}</div><div class="pj-qs-l">Equipos distintos</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n" style="color:var(--brand-purple)">${playerRumors.length}</div><div class="pj-qs-l">Rumores activos</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n" style="color:var(--brand-orange)">${lastSalary ? maskSalary(lastSalary) : '—'}</div><div class="pj-qs-l">Salario actual</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${playerMovs.length}</div><div class="pj-qs-l">Movimientos oficiales</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${titulos || 0}</div><div class="pj-qs-l">Títulos registrados</div></div>
  `;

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
      const isReturn = seenTeams.has(s.team);
      seenTeams.add(s.team);
      // "Promoción" al primer equipo: la etapa anterior era en un equipo
      // filial/asociado, y esta nueva etapa es justo en su equipo padre.
      // No hace falta marcarlo a mano al fichar: se detecta solo a partir
      // de los "Equipos asociados" configurados en la ficha de cada equipo.
      const isPromotion = !!(prevTeam && prevTeam !== s.team && getParentTeam(prevTeam) === s.team);
      prevTeam = s.team;
      return { s, isReturn, isPromotion };
    });
    careerEl.innerHTML = stintsWithReturnFlag.slice().reverse().map(({ s, isReturn, isPromotion }) => {
      const years = `${s.from || '—'}–${s.to || 'actualidad'}`;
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
            ${isCoachStint ? `<span class="pj-badge" style="background:var(--brand-orange-bg); color:var(--brand-orange);">🧑‍💼 Entrenador${s.cargo ? ' · ' + s.cargo : ''}</span>` : ''}
            ${isLoan ? '<span class="pj-badge amber">🔄 Cedido</span>' : ''}
            ${isTwoWay ? '<span class="pj-badge" style="background:var(--brand-purple-bg); color:var(--brand-purple);">⇄ Two-Way</span>' : ''}
            ${isReturn ? '<span class="pj-badge amber">🔁 Regreso</span>' : ''}
            ${isPromotion ? `<span class="pj-badge" style="background:var(--brand-orange-bg); color:var(--brand-orange);">⬆️ Ascenso al primer equipo</span>` : ''}
            <span class="pj-tl-years">${years}</span>
          </div>
          <div class="pj-tl-meta">
            ${s.comp ? compBadgeHtml(s.comp, s.to || s.from) : ''}
            ${s.contrato ? `<span>${s.contrato}</span>` : ''}
          </div>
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
      <div class="pj-mov-dot" style="background:${bcBg[m.tipo]||'var(--c-gray-bg)'}; color:${bcColors[m.tipo]||'var(--c-gray)'};">${m.tipo === 'Alta' ? '⬆' : m.tipo === 'Baja' ? '⬇' : m.tipo === 'Traspaso' ? '↔' : '🔄'}</div>
      <div class="pj-mov-body">
        <div class="pj-mov-title">${m.tipo}: ${m.origen || '—'} → ${m.destino || '—'}</div>
        <div class="pj-mov-sub">${formatDisplayDate(m.fecha)}${m.contrato && m.contrato !== '—' ? ' · ' + m.contrato : ''}${m.salario ? ' · ' + maskSalary(m.salario) : ''}</div>
      </div>
      <span class="pj-badge ${m.estado === 'Oficial' ? 'green' : ''}">${m.estado || 'Oficial'}</span>
    </div>`).join('') : '<div class="pp-empty">Sin movimientos oficiales registrados.</div>';

  // ── PALMARÉS ──
  renderPlayerTrophies(playerName, stints);

  // ── JUGADORES RELACIONADOS ──
  const related = findRelatedPlayers(playerName, pinfo, team);
  const relEl = document.getElementById('pj-related');
  relEl.innerHTML = related.length ? related.map(r => `
    <div class="pj-related-card" onclick="showPlayerPage('${r.name.replace(/'/g,"\\'")}')">
      <div class="pj-related-avatar">${(r.info && r.info.foto) ? `<img loading="lazy" decoding="async" src="${r.info.foto}" alt="${r.name}" referrerpolicy="no-referrer" onerror="this.parentElement.textContent='${ini(r.name)}';">` : ini(r.name)}</div>
      <div class="pj-related-name">${r.name}</div>
      <div class="pj-related-sub">${r.sharedSeasons > 0 ? '🤝 ' + r.sharedSeasons + (r.sharedSeasons === 1 ? ' temporada juntos' : ' temporadas juntos') : (r.team || 'Agente libre') + (r.info.posicion ? ' · ' + r.info.posicion : '')}</div>
    </div>`).join('') : '<div class="pp-empty">No se han encontrado jugadores relacionados.</div>';

  // ── ESTADÍSTICAS PARTIDO A PARTIDO ── (async: no bloquea el resto de la ficha)
  if(!keepStats) loadAndRenderPlayerStats(playerName);
}

// ── ESTADÍSTICAS DE JUGADOR (jugadores_stats, subido por el pipeline de
// scraping — ver scrape-pearlbasket.js / match-players.js / extractAndUpload
// PlayerStats). Todo lo que se muestra aquí (medias, máximos) se calcula EN
// EL MOMENTO a partir de los partidos guardados; no se guarda ninguna media
// "a mano" que se pudiera desincronizar al importar más temporadas.
let radarStatsRequest = 0;
let _currentPlayerStatsSeasons = []; // [{temporada, competicion, equipo, partidos:[...]}] del jugador abierto ahora mismo

// Etiquetas y orden de las estadísticas que sabemos mostrar. Solo se
// muestran las columnas que realmente existan en los partidos importados
// (hoy, con el scraper histórico de Pearlbasket, normalmente solo "puntos";
// si en el futuro se importan box scores completos —p.ej. desde la API
// oficial de EuroLeague—, las columnas de rebotes/asistencias/etc.
// aparecerán solas, sin tocar este código).
const PLAYER_STAT_FIELDS = [
  { key: 'puntos', label: 'PTS' },
  { key: 'reb', label: 'REB' },
  { key: 'ast', label: 'AST' },
  { key: 'rob', label: 'ROB' },
  { key: 'tap', label: 'TAP' },
  { key: 'val', label: 'VAL' },
  { key: 'min', label: 'MIN' }
];

async function loadAndRenderPlayerStats(playerName) {
  const section = document.getElementById('pj-stats-section');
  if (!section) return;
  const request = ++radarStatsRequest;
  resetCompare();
  _currentPlayerStatsSeasons = [];
  section.style.display = "";
  document.getElementById("pj-stats-summary").textContent = "Cargando estadísticas…";
  document.getElementById("pj-stats-gamelog").textContent = "";
  document.getElementById("pj-stats-season-filter").innerHTML = '<option value="">Toda la carrera</option>';
  if (!isFirebaseInitialized || !db) { document.getElementById("pj-stats-summary").textContent = "Estadísticas no disponibles en este momento."; return; }

  try {
    const { collection, getDocs } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const seasons = await readSeasons(playerName, collection, getDocs);
    if (request !== radarStatsRequest) return;
    _currentPlayerStatsSeasons = seasons;
  } catch (e) {
    console.error('No se pudieron cargar las estadísticas del jugador:', e);
    if (request === radarStatsRequest) document.getElementById('pj-stats-summary').textContent = 'No se pudieron cargar las estadísticas.';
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
    cards.push(`<div class="pj-qs-card"><div class="pj-qs-n">${avg}</div><div class="pj-qs-l">${label} media (máx. ${key === 'min' ? max.toFixed(1) : max})</div></div>`);
  });
  summaryEl.innerHTML = cards.join('');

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
    <div class="pj-stats-table-wrap" style="overflow-x:auto;">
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
              <td style="padding:6px 8px; white-space:nowrap;">${p.fecha && p.fecha !== 'Desconocida' ? formatDisplayDate(p.fecha) : '—'}</td>
              <td style="padding:6px 8px;">${radarEsc(p.competicion)}${p.ronda ? ' · ' + radarEsc(p.ronda) : ''}</td>
              <td style="padding:6px 8px;">${radarEsc(p.equipo)}</td><td style="padding:6px 8px;">${radarEsc(p.rival||'—')}</td>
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
    bars += `<rect x="${barX}" y="${y}" width="${barW}" height="${barH}" rx="6" style="fill:${val ? 'var(--c-blue)' : 'var(--border)'}; opacity:${val ? 0.85 : 0.5};"><title>${r.temporada} · ${r.team}: ${r.salario ? r.salario : 'No disponible'}</title></rect>`;
    labels += `<text x="${colX + colW / 2}" y="${y - 8}" text-anchor="middle" style="font-size:10px; font-weight:700; fill:var(--text-sub);">${r.salario ? r.salario : 'N/D'}</text>`;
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

// ── PALMARÉS / TROFEOS DEL JUGADOR (editable) ──
const TROPHIES_KEY = 'em_trophies'; // { [teamLower]: { [competicion]: [ {year, id} ] } }
function getTrophyData() { return JSON.parse(localStorage.getItem(TROPHIES_KEY) || '{}'); }
function saveTrophyData(data) { localStorage.setItem(TROPHIES_KEY, JSON.stringify(data)); saveDataDebounced(); }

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
      <div class="pj-trophy-icon">${getCompetitionLogo(g.comp) ? compLogoHtml(g.comp, 'lg') : '🏆'}</div>
      <div class="pj-trophy-comp">${g.comp}</div>
      <div class="pj-trophy-years">
        ${g.list.map(w => `<span class="trophy-chip">${seasonLabelFromEndYear(w.year)}${w.teamName ? ' · ' + w.teamName : ''}</span>`).join('')}
      </div>
    </div>`).join('') : '<div class="pp-empty">Sin títulos registrados todavía. Los títulos se añaden desde la página del equipo (Editar palmarés).</div>';
}

// ── EDICIÓN DE PALMARÉS/TROFEOS POR EQUIPO ─────────────────────
// Permite añadir campeones de cada temporada para las competiciones en
// las que juega (o ha jugado) el equipo. Los jugadores de la plantilla
// de esa temporada heredan automáticamente el título en su página.
let trophyEditingTeam = null;

function getTeamCompetitionOptions(team) {
  const set = new Set(TEAM_COMPETITIONS[team] || []);
  (TEAM_COMP_HISTORY[team] || []).forEach(entry => (entry.comps || []).forEach(c => set.add(c)));
  return Array.from(set);
}

// Convierte un año de FIN de temporada (ej. 2024) en su etiqueta legible
// (ej. "2023-24"), con el mismo criterio que usa el resto de la app.
function seasonLabelFromEndYear(year) {
  if (!year) return '';
  return seasonEndYearToLabel(year);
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

// ── ADMIN: revisión centralizada de la temporada de todos los trofeos ──
// Permite ver y corregir, en un único sitio, el año (= año de FIN de
// temporada) de cada título de cada equipo, sin tener que entrar en la
// ficha de cada equipo uno a uno.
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

// ── ADMIN: GESTIÓN DE COMPETICIONES (logo actual + por temporada) ──────
// Convierte una clave de competición (puede llevar espacios, ej. "ABA
// League") en un id de DOM seguro, para poder generar los ids únicos de
// cada fila del panel sin colisiones.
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

// Añade una fila de historial de competición ya rellenada con la temporada
// ANTERIOR a la última fila existente (mismo comportamiento que en el
// historial de equipos).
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

// Crea una nueva competición/liga directamente desde el panel de admin
// (equivalente a "+ Añadir nueva competición" al editar un equipo, pero sin
// tener que abrir la ficha de un equipo primero).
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

// ── HISTORIAL DE CARRERA (ETAPAS POR CLUB) ────────────────────
const CAREER_KEY = 'em_player_career';
let editingCareerId = null;

// ── RENDIMIENTO: el historial de carrera ocupa varios MB en localStorage y esta
// función se llama dentro de bucles (por jugador) en muchas pantallas. Antes
// cada llamada volvía a hacer JSON.parse de TODO (decenas de ms por llamada,
// lo que congelaba la página). Ahora se reutiliza el objeto ya leído mientras
// el texto guardado no cambie: cualquier escritura (saveCareerData, la
// sincronización con Firebase, importar copia...) cambia ese texto y fuerza
// una lectura nueva, así nunca se ven datos antiguos.
let _careerCacheRaw = null;
let _careerCacheObj = null;
function getCareerData() {
  const raw = localStorage.getItem(CAREER_KEY) || '{}';
  if (raw === _careerCacheRaw && _careerCacheObj) return _careerCacheObj;
  let obj;
  try { obj = JSON.parse(raw); } catch (e) { obj = {}; }
  _careerCacheRaw = raw;
  _careerCacheObj = obj;
  return obj;
}
function saveCareerData(data) {
  const raw = JSON.stringify(data);
  try { localStorage.setItem(CAREER_KEY, raw); } catch (e) { console.warn('No se pudo guardar el historial de carrera en local:', e); }
  _careerCacheRaw = raw;
  _careerCacheObj = data;
}
// Calcula el siguiente "order" libre para una lista de etapas, para que
// cualquier etapa NUEVA (venga de un Alta automático, del alta rápida o del
// formulario manual) nazca ya colocada al final de la trayectoria (abajo del
// todo) en vez de quedar "sin orden" y tener que recalcularse/reordenarse
// sola cada vez que se abre el panel del jugador.
// OJO: si TODAVÍA hay etapas antiguas sin "order" (p.ej. la primera vez que
// se toca la carrera de este jugador desde que existe este campo), el
// máximo numérico existente puede ser muy bajo (o no haber ninguno), así
// que además nos aseguramos de dejar sitio de sobra usando también el
// número total de etapas — si no, la etapa nueva podía nacer con un "order"
// bajísimo (p.ej. 0) y quedar por delante de etapas antiguas que se
// rellenan justo después, haciendo que una etapa vieja "se suba arriba" en
// vez de la que se acaba de añadir.
function nextCareerOrder(stints) {
  const list = stints || [];
  const maxNumeric = list.reduce((m, s) => typeof s.order === 'number' ? Math.max(m, s.order) : m, -1);
  return Math.max(maxNumeric + 1, list.length);
}

// Coloca una etapa NUEVA en su hueco cronológico correcto (según su año
// "from") entre las demás etapas YA guardadas de ese jugador, en vez de
// mandarla siempre al final con nextCareerOrder().
// ANTES: cualquier etapa nueva (desde el panel, desde un Alta automática o
// desde la Carga Rápida) nacía con el "order" más alto de todos, así que si
// añadías a posteriori un equipo antiguo (p.ej. el primer club de la
// carrera, o una etapa olvidada de hace años), aparecía DEBAJO de etapas
// mucho más recientes en vez de arriba — descuadrando el orden cronológico
// de toda la trayectoria y dando la sensación de que las etapas "cambiaban
// de sitio" o "desaparecían" de donde se esperaban.
// AHORA: se inserta justo antes de la primera etapa existente cuyo "from"
// sea posterior al de la nueva, y se renumeran todas de forma consecutiva
// (0,1,2...) para que el orden quede siempre limpio y coherente con los años.
// El orden manual (flechas subir/bajar) de las etapas YA existentes entre sí
// se respeta: solo se decide dónde encaja la pieza nueva, no se reordenan
// las demás entre ellas.
function insertStintChronologically(stints, newStint) {
  const list = stints || [];
  const withOrder = list.filter(s => s !== newStint && typeof s.order === 'number').sort((a, b) => a.order - b.order);
  const newFrom = typeof newStint.from === 'number' ? newStint.from : 9999;
  let insertAt = withOrder.length;
  for (let i = 0; i < withOrder.length; i++) {
    const f = typeof withOrder[i].from === 'number' ? withOrder[i].from : 9999;
    if (newFrom < f) { insertAt = i; break; }
  }
  withOrder.splice(insertAt, 0, newStint);
  withOrder.forEach((s, i) => { s.order = i; });
  return newStint.order;
}
function getPlayerCareer(playerName) {
  const data = getCareerData();
  return data[playerName.toLowerCase()] || [];
}

// Cada etapa necesita un identificador propio y estable (no basado en su
// posición en el array), porque la sincronización automática de movimientos
// puede añadir etapas en segundo plano y desordenar/desplazar los índices.
// Sin un id fijo, "editar" o "borrar" por índice podría acabar afectando a
// la etapa equivocada.
function ensureStintId(stint) {
  if (!stint.id) stint.id = 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  return stint.id;
}

// Rellena el "order" que falte, para las etapas que TODAVÍA no lo tengan
// (etapas antiguas guardadas antes de este campo, o casos límite). A
// diferencia de un simple "añadir al final", cada etapa sin order se
// INSERTA en su hueco cronológico correcto respecto a TODAS las demás
// (tengan o no order ya asignado), y solo entonces se renumera el conjunto
// entero de forma consecutiva (0,1,2...). Esto evita que una etapa recién
// creada (que ya trae su propio "order") se quede mal colocada porque el
// resto de etapas antiguas se rellenan después con números más altos.
// Si TODAS las etapas ya tienen order, no toca nada (para no deshacer
// nunca una reordenación manual del usuario).
function ensureCareerOrder(stints) {
  const list = stints || [];
  const withoutOrder = list.filter(s => typeof s.order !== 'number');
  if (!withoutOrder.length) return false;

  const chronoKey = s => [s.from || 9999, s.to || s.from || 9999];
  const merged = list.filter(s => typeof s.order === 'number').sort((a, b) => a.order - b.order);

  withoutOrder
    .slice()
    .sort((a, b) => {
      const [af, at] = chronoKey(a), [bf, bt] = chronoKey(b);
      return af - bf || at - bt;
    })
    .forEach(s => {
      const [f] = chronoKey(s);
      let insertAt = merged.length;
      for (let i = 0; i < merged.length; i++) {
        if (f < chronoKey(merged[i])[0]) { insertAt = i; break; }
      }
      merged.splice(insertAt, 0, s);
    });

  merged.forEach((s, i) => { s.order = i; });
  return true;
}

// Migración: a las etapas antiguas (guardadas antes de este cambio) que no
// tengan id, les asigna uno la primera vez que se leen, y lo persiste.
// También rellena el "order" que falte (ver comentario en renderCareer):
// antes solo se rellenaba al abrir el panel de admin de ese jugador, así que
// la vista pública podía usar un orden distinto (solo por "from") y no
// respetar lo que el usuario había colocado a mano en el editor. Ahora se
// rellena aquí, que es el punto de entrada común para admin y vista pública.
function getPlayerCareerWithIds(playerName) {
  const data = getCareerData();
  const key = playerName.toLowerCase();
  const stints = data[key] || [];
  let changed = false;
  stints.forEach(s => { if (!s.id) { ensureStintId(s); changed = true; } });

  if (ensureCareerOrder(stints)) changed = true;

  if (changed) saveCareerData(data);
  return stints;
}

// ── AUTO-SINCRONIZACIÓN: MOVIMIENTOS → ETAPAS DE CARRERA ───────
// Cada vez que se guarda un movimiento oficial (Alta/Traspaso/Cesión/Renovación),
// se crea o actualiza automáticamente la etapa correspondiente en el historial
// del jugador, para no tener que rellenar los mismos datos dos veces.
function movementYear(mov) {
  if (mov && mov.fecha) {
    const m = String(mov.fecha).match(/^(\d{4})-/);
    if (m) return parseInt(m[1]);
  }
  return new Date().getFullYear();
}

function upsertCareerFromMovement(mov) {
  if (!mov || !mov.jugador) return;
  const key = mov.jugador.toLowerCase();
  const year = movementYear(mov);
  const data = getCareerData();
  if (!data[key]) data[key] = [];
  const stints = data[key];

  // Resolvemos alias: si el origen/destino del movimiento es un nombre
  // anterior de algún equipo, lo tratamos como el equipo actual para agrupar
  // bien las etapas, conservando el nombre/escudo de esa época para mostrarlo.
  const origenAlias = mov.origen ? resolveTeamAlias(mov.origen) : null;
  const origenTeam = origenAlias ? origenAlias.canonical : mov.origen;
  const destinoAlias = mov.destino ? resolveTeamAlias(mov.destino) : null;
  const destinoTeam = destinoAlias ? destinoAlias.canonical : mov.destino;

  // Baja / retiro: cerramos la etapa abierta en el equipo de origen (si existe)
  if (mov.tipo === 'Baja') {
    if (origenTeam && origenTeam !== '—') {
      const open = [...stints].reverse().find(s => s.team === origenTeam && !s.to);
      if (open) open.to = year;
    }
    saveCareerData(data);
    return;
  }

  if (!destinoTeam || destinoTeam === '—' || isNonTeam(destinoTeam)) return; // sin equipo destino (o "agentes libres", que no es un equipo) no hay etapa que crear

  // Si es traspaso/cesión, cerramos cualquier etapa abierta en otro equipo
  if ((mov.tipo === 'Traspaso' || mov.tipo === 'Cesión' || mov.tipo === 'Alta' || mov.tipo === 'Retorno cesión') && origenTeam && origenTeam !== '—' && origenTeam !== destinoTeam) {
    const openElsewhere = [...stints].reverse().find(s => s.team === origenTeam && !s.to);
    if (openElsewhere) openElsewhere.to = year;
  }

  // Buscamos una etapa abierta ya existente en el equipo destino para actualizarla,
  // si no existe, creamos una nueva.
  let stint = [...stints].reverse().find(s => s.team === destinoTeam && !s.to);
  if (!stint) {
    const logoHistMatch = destinoAlias ? findTeamLogoHistoryEntry(destinoTeam, year) : null;
    stint = { id: 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8), team: destinoTeam, aliasNombre: destinoAlias ? mov.destino : '', aliasLogo: logoHistMatch ? logoHistMatch.logo : '', from: year, to: null, contrato: '', comp: (TEAM_COMPETITIONS[destinoTeam] || [])[0] || '', salarios: {}, playerName: mov.jugador };
    stints.push(stint);
    insertStintChronologically(stints, stint);
  }
  ensureStintId(stint);
  if (mov.contrato && mov.contrato !== '—') stint.contrato = mov.contrato;
  if (!stint.comp) stint.comp = (TEAM_COMPETITIONS[destinoTeam] || [])[0] || '';
  if (mov.salario) {
    if (!stint.salarios) stint.salarios = {};
    // El año del movimiento (ej. 2026) marca el INICIO de la temporada de
    // mercado (ej. 2026-2027), no su final. Guardamos la clave como rango
    // "2026-2027" para que se asigne a la temporada correcta y no a la
    // anterior (2025-2026).
    stint.salarios[`${year}-${year + 1}`] = mov.salario;
  }
  stint.playerName = mov.jugador;

  saveCareerData(data);
}

// Regenera el historial de carrera de TODOS los jugadores a partir de TODOS
// los movimientos oficiales ya registrados (útil para rellenar de golpe el
// historial cuando ya tienes muchos movimientos guardados).
function backfillCareerFromMovements() {
  if (!confirm('Esto revisará todos los movimientos oficiales guardados y añadirá o actualizará las etapas de carrera de cada jugador automáticamente. Las etapas añadidas a mano no se eliminan. ¿Continuar?')) return;
  const chronological = [...movements].sort((a, b) => {
    const pa = (!a.fecha || a.fecha === 'Hoy' || a.fecha === 'Reciente') ? '2024-01-01' : a.fecha;
    const pb = (!b.fecha || b.fecha === 'Hoy' || b.fecha === 'Reciente') ? '2024-01-01' : b.fecha;
    return pa.localeCompare(pb);
  });
  chronological.forEach(mov => upsertCareerFromMovement(mov));
  saveData();
  populateFpTemporadaSelect();
  if (currentPanelPlayer) renderCareer();
  showToast(`✓ Historial de carrera regenerado a partir de ${chronological.length} movimientos`);
}

function renderCareer() {
  if (!currentPanelPlayer) return;
  // getPlayerCareerWithIds ya garantiza que todas las etapas tengan id Y
  // "order" (ver ensureCareerOrder), así que aquí solo hace falta ordenar.
  const career = getPlayerCareerWithIds(currentPanelPlayer);
  const el = document.getElementById('pp-career');

  const sorted = [...career].sort((a, b) => a.order - b.order);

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
        ${c.vinculo === 'cedido' ? `<span class="comp-badge" style="font-size:10px; background:var(--brand-orange-bg); color:var(--brand-orange);">🔄 Cedido</span>` : ''}
        ${c.vinculo === 'two_way' ? `<span class="comp-badge" style="font-size:10px; background:var(--brand-purple-bg); color:var(--brand-purple);">⇄ Two-Way</span>` : ''}
        ${c.comp ? compBadgeHtml(c.comp, c.to || c.from, 'font-size:10px;') : ''}
        ${c.contrato ? `<div class="pcr-cont">${c.contrato}</div>` : ''}
        ${hasSalary ? `<div title="Salario registrado" style="font-size:13px; cursor:help;">💰</div>` : ''}
      </div>
    </div>`;
  }).join('');
}

// ── SUBIR / BAJAR ETAPAS A MANO (orden manual de la trayectoria) ───────
// En vez de arrastrar, cada etapa tiene dos flechitas para moverla una
// posición arriba o abajo. El orden de partida respeta siempre los años que
// el usuario ha escrito en cada etapa (from/to); a partir de ahí, si hace
// falta corregir algo (dos etapas con el mismo año, un fichaje puntual fuera
// de orden, etc.), se puede reordenar a mano con las flechas y ese orden
// queda guardado en localStorage sin que vuelva a recalcularse solo.
function moveCareerStint(id, direction) {
  if (!currentPanelPlayer) return;
  const data = getCareerData();
  const key = currentPanelPlayer.toLowerCase();
  const stints = data[key] || [];
  const sorted = [...stints].sort((a, b) => (a.order || 0) - (b.order || 0));
  const idx = sorted.findIndex(s => s.id === id);
  if (idx === -1) return;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= sorted.length) return;
  // Intercambiamos el "order" entre las dos etapas afectadas.
  const tmp = sorted[idx].order;
  sorted[idx].order = sorted[swapIdx].order;
  sorted[swapIdx].order = tmp;
  saveCareerData(data);
  saveData();
  renderCareer();
}

// Extrae un año numérico de una etiqueta de temporada (ej. "2024", "2024-2025",
// "2024/25") para poder ordenar cronológicamente. Las etiquetas sin año
// (ej. "General") se mandan al final.
function parseSeasonYear(label) {
  const m = String(label || '').match(/\d{4}/);
  return m ? parseInt(m[0], 10) : 9999;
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

// ── ADMIN: CARGA RÁPIDA DE ETAPAS (JUGADOR + EQUIPO + SALARIOS EN UN PASO) ──
// Pensado para meter datos históricos rápido sin tener que abrir el panel
// lateral de cada jugador uno a uno. Crea/actualiza directamente una etapa
// en el mismo historial de carrera que usa el panel lateral (misma fuente
// de datos), así que todo lo que aparece aquí se ve también en el jugador.
const QA_LOG_KEY = 'em_admin_quickadd_log';

function getAllPlayerNamesGlobal() {
  const names = new Set();
  Object.values(ROSTERS).forEach(list => {
    (list || []).forEach(p => { if (p && p.n) names.add(p.n); });
  });
  const career = getCareerData();
  Object.values(career).forEach(stints => {
    (stints || []).forEach(s => { if (s.playerName) names.add(s.playerName); });
  });
  return [...names].sort((a, b) => a.localeCompare(b));
}

// ── RENDIMIENTO: esta lista (miles de <option>) solo la usan los formularios
// del admin. Antes se reconstruía al arrancar y tras cada guardado para
// TODOS los visitantes (~cientos de ms). Ahora solo se construye cuando de
// verdad hace falta (admin con el panel o un formulario abierto), en un
// momento libre del navegador, y solo si ha cambiado.
let _playerListDirty = true;
let _playerListTimer = null;
function populateAllPlayerList(now) {
  _mNamesCache = null;
  _playerListDirty = true;
  if (now === true) return _buildPlayerList();
  if (typeof isAdmin === 'function' && !isAdmin()) return;
  clearTimeout(_playerListTimer);
  _playerListTimer = setTimeout(() => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(_buildPlayerList, { timeout: 4000 });
    else _buildPlayerList();
  }, 400);
}
function _buildPlayerList() {
  if (!_playerListDirty) return;
  _playerListDirty = false;
  const dl = document.getElementById('all-player-list');
  if (dl) setHtmlIfChanged(dl, getAllPlayerNamesGlobal().map(n => `<option value="${n}">`).join(''));
}

// Generador de filas de salario propio de la Carga Rápida (independiente del
// que usa el panel lateral, para que no puedan pisarse entre sí).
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

// "Desde" = año en que terminó la última etapa registrada de ese jugador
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

// Al elegir equipo: sugiere la competición y avisa si el equipo es nuevo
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

// Avisa en directo si la etapa que se va a guardar se solapa con otras del jugador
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

// Pinta debajo del nombre todas las etapas que ya tiene registradas ese
// jugador, para poder detectar de un vistazo duplicados, huecos o años que
// se solapan entre dos equipos antes de añadir una etapa nueva.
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

// Al escribir/elegir un jugador ya existente, rellena su posición, altura y
// nacionalidad(es) actuales para poder revisarlas o corregirlas aquí mismo.
// Si el nombre no coincide con nadie conocido, deja los campos en blanco
// (para no dejar pegado el perfil del jugador anterior por error).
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


// Guarda posición/altura/nacionalidad para un jugador dado, conservando la
// foto si ya tenía una. Se usa tanto al guardar una etapa como al guardar
// solo el perfil sin necesidad de crear ninguna etapa.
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

// Guarda solo posición/altura/nacionalidad, SIN tocar el historial de
// etapas ni exigir un equipo — para cuando solo quieres corregir el perfil.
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

// Tarjetas plegables del panel Admin (las de uso ocasional empiezan cerradas)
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

// ═══════════════════════════════════════════════════════════════════
// IMPORTAR CARRERA DESDE WIKIPEDIA (Admin)
//   · Busca al jugador en Wikipedia (en → es), lee su ficha (infobox) y
//     convierte "Career history" en etapas con el MISMO formato que usa la
//     app: from = año en que EMPIEZA la primera temporada y to = año en que
//     TERMINA la última (temporada = 1 julio – 30 junio; 2025-26 → 2025–2026).
//     "2018–2020" son dos temporadas (2018-19 y 2019-20) → from 2018, to 2020.
//     "2026–present" → from 2026 y to vacío (sigue en el equipo).
//   · Se hace todo desde el navegador (la API de Wikipedia admite CORS), así
//     que no necesita claves ni funciones de servidor.
//   · Nunca guarda nada sin que lo revises: sale una tabla editable por
//     jugador y solo se importa lo que dejes marcado.
// ═══════════════════════════════════════════════════════════════════
const WC = { blocks: [], running: false, stop: false, teamIdx: null };
const WC_DONE_KEY = 'em_wc_done';   // jugadores ya importados/descartados (para no volver a proponerlos)

function wcNorm(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
}
function wcTeamKey(s) {
  return wcNorm(s).replace(/\b(basketball|basket|baloncesto|bc|kk|bk|bb|cb|club)\b/g, ' ').replace(/\s+/g, ' ').trim();
}
function wcGetDone() { try { return new Set(JSON.parse(localStorage.getItem(WC_DONE_KEY) || '[]')); } catch (e) { return new Set(); } }
// Aviso único del importador: sustituye al anterior en vez de apilarse (al importar varios jugadores seguidos)
let _wcToastId = null;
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

// ── Años ────────────────────────────────────────────────────────
// Devuelve { from, to, single, open } o null si el texto no empieza por un año.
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

// ── Nacionalidad: gentilicios/países (inglés y español) → nombre de país como lo guardas en la app ──
const WC_NAT_RAW = [
  ['España', 'spain|spanish|espanol|espanola|espana'], ['Estados Unidos', 'united states|united states of america|american|usa|u s|us|u s a|estadounidense|norteamericano|norteamericana|americano|americana|eeuu'],
  ['Serbia', 'serbia|serbian|serbio|serbia'], ['Francia', 'france|french|frances|francesa|francia'], ['Grecia', 'greece|greek|griego|griega|grecia'],
  ['Italia', 'italy|italian|italiano|italiana|italia'], ['Lituania', 'lithuania|lithuanian|lituano|lituana'], ['Turquía', 'turkey|turkiye|turkish|turco|turca|turquia'],
  ['Alemania', 'germany|german|aleman|alemana'], ['Croacia', 'croatia|croatian|croata'], ['Eslovenia', 'slovenia|slovenian|slovene|esloveno|eslovena'],
  ['Montenegro', 'montenegro|montenegrin|montenegrino|montenegrina'], ['Israel', 'israel|israeli'], ['Rusia', 'russia|russian|ruso|rusa'],
  ['Canadá', 'canada|canadian|canadiense'], ['Australia', 'australia|australian|australiano|australiana'], ['Bélgica', 'belgium|belgian|belga'],
  ['Polonia', 'poland|polish|polaco|polaca'], ['República Checa', 'czech republic|czechia|czech|checo|checa'], ['Georgia', 'georgia|georgian|georgiano|georgiana'],
  ['Letonia', 'latvia|latvian|leton|letona'], ['Ucrania', 'ukraine|ukrainian|ucraniano|ucraniana'], ['Portugal', 'portugal|portuguese|portugues|portuguesa'],
  ['Bosnia y Herzegovina', 'bosnia and herzegovina|bosnia herzegovina|bosnia|bosnian|bosnian and herzegovinian|bosnio|bosnia y herzegovina|bosnioherzegovino'],
  ['Macedonia del Norte', 'north macedonia|macedonia|north macedonian|macedonian|macedonio|macedonia del norte'],
  ['Finlandia', 'finland|finnish|finlandes|finlandesa'], ['Suecia', 'sweden|swedish|sueco|sueca'], ['Angola', 'angola|angolan|angoleno|angolena'],
  ['Senegal', 'senegal|senegalese|senegales|senegalesa'], ['Nigeria', 'nigeria|nigerian|nigeriano|nigeriana'], ['Brasil', 'brazil|brazilian|brasileno|brasilena'],
  ['Argentina', 'argentina|argentine|argentinian|argentino'], ['Puerto Rico', 'puerto rico|puerto rican|puertorriqueno|puertorriquena'],
  ['República Dominicana', 'dominican republic|dominican|dominicano|dominicana|republica dominicana'], ['Camerún', 'cameroon|cameroonian|camerunes|camerunesa|camerun'],
  ['República Democrática del Congo', 'democratic republic of the congo|democratic republic of congo|dr congo|drc|d r congo|congolese|congoleno|congolena|rd congo|republica democratica del congo'],
  ['República del Congo', 'republic of the congo|republic of congo|congo brazzaville|congo|republica del congo'],
  ['Mali', 'mali|malian|maliense'], ['Reino Unido', 'united kingdom|uk|u k|british|great britain|britanico|britanica|reino unido'],
  ['Inglaterra', 'england|english|ingles|inglesa|inglaterra'], ['Escocia', 'scotland|scottish|escoces|escocesa|escocia'], ['Gales', 'wales|welsh|gales|galesa'],
  ['Suiza', 'switzerland|swiss|suizo|suiza'], ['Países Bajos', 'netherlands|the netherlands|dutch|holland|neerlandes|holandes|holandesa|paises bajos'],
  ['Hungría', 'hungary|hungarian|hungaro|hungara|hungria'], ['Eslovaquia', 'slovakia|slovak|eslovaco|eslovaca'], ['Austria', 'austria|austrian|austriaco|austriaca'],
  ['Japón', 'japan|japanese|japones|japonesa|japon'], ['China', 'china|chinese|chino'], ['Nueva Zelanda', 'new zealand|new zealander|kiwi|neozelandes|neozelandesa'],
  ['Chipre', 'cyprus|cypriot|chipriota'], ['Albania', 'albania|albanian|albanes|albanesa'], ['Estonia', 'estonia|estonian|estonio'],
  ['Rumanía', 'romania|romanian|rumano|rumana|rumania'], ['Bulgaria', 'bulgaria|bulgarian|bulgaro|bulgara'], ['Irlanda', 'ireland|irish|irlandes|irlandesa|irlanda'],
  ['Islandia', 'iceland|icelandic|islandes|islandesa'], ['Dinamarca', 'denmark|danish|danes|danesa'], ['Noruega', 'norway|norwegian|noruego|noruega'],
  ['Luxemburgo', 'luxembourg|luxembourgish|luxembourgian|luxemburgues'], ['Malta', 'malta|maltese|maltes'], ['Kosovo', 'kosovo|kosovar|kosovan'],
  ['México', 'mexico|mexican|mexicano|mexicana'], ['Venezuela', 'venezuela|venezuelan|venezolano|venezolana'], ['Colombia', 'colombia|colombian|colombiano|colombiana'],
  ['Uruguay', 'uruguay|uruguayan|uruguayo|uruguaya'], ['Chile', 'chile|chilean|chileno|chilena'], ['Panamá', 'panama|panamanian|panameno|panamena'],
  ['Cuba', 'cuba|cuban|cubano|cubana'], ['Costa de Marfil', 'ivory coast|cote d ivoire|ivorian|marfileno|marfilena|costa de marfil'],
  ['Túnez', 'tunisia|tunisian|tunecino|tunecina|tunez'], ['Egipto', 'egypt|egyptian|egipcio|egipcia'], ['Marruecos', 'morocco|moroccan|marroqui'],
  ['Sudán del Sur', 'south sudan|south sudanese|sursudanes|sursudanesa|sudan del sur'], ['Guinea', 'guinea|guinean|guineano|guineana'],
  ['Corea del Sur', 'south korea|south korean|korean|surcoreano|surcoreana|coreano|coreana|corea del sur'], ['Filipinas', 'philippines|philippine|filipino|filipina|filipinas'],
  ['Cabo Verde', 'cape verde|cabo verde|cape verdean|capeverdean|caboverdiano|caboverdiana'], ['Gambia', 'gambia|the gambia|gambian|gambiano|gambiana'],
  ['Gabón', 'gabon|gabonese|gabones|gabonesa'], ['Jamaica', 'jamaica|jamaican|jamaicano|jamaicana'], ['Bahamas', 'bahamas|the bahamas|bahamian|bahameno|bahamena'],
  ['Ghana', 'ghana|ghanaian|ghanes|ghanesa'], ['Líbano', 'lebanon|lebanese|libanes|libanesa'], ['Irán', 'iran|iranian|irani'],
  ['Tanzania', 'tanzania|tanzanian|tanzano'], ['Mozambique', 'mozambique|mozambican|mozambiqueno'], ['Sudán', 'sudan|sudanese|sudanes'],
  ['Haití', 'haiti|haitian|haitiano'], ['Trinidad y Tobago', 'trinidad and tobago|trinidadian|trinitense'], ['Bielorrusia', 'belarus|belarusian|bielorruso|bielorrusa'],
  ['Armenia', 'armenia|armenian|armenio'], ['Azerbaiyán', 'azerbaijan|azerbaijani|azerbaiyano'], ['Kazajistán', 'kazakhstan|kazakh|kazajo'],
  ['Moldavia', 'moldova|moldovan|moldavo'], ['Argelia', 'algeria|algerian|argelino'], ['Sudáfrica', 'south africa|south african|sudafricano|sudafricana'],
  ['Uganda', 'uganda|ugandan|ugandes'], ['Kenia', 'kenya|kenyan|keniano'], ['Guinea-Bisáu', 'guinea bissau|bissau guinean']
];
let _wcNatMap = null;
function wcNatMap() {
  if (_wcNatMap) return _wcNatMap;
  _wcNatMap = new Map();
  WC_NAT_RAW.forEach(([es, keys]) => keys.split('|').forEach(k => { if (!_wcNatMap.has(k)) _wcNatMap.set(k, es); }));
  return _wcNatMap;
}
// "American / Bulgarian", "Serbian-American", "Española" → ['Estados Unidos','Bulgaria'] (máx. 2, sin repetir)
function wcMapNationalities(lines) {
  const map = wcNatMap(), out = [];
  const add = es => { if (es && !out.includes(es)) out.push(es); };
  (Array.isArray(lines) ? lines : [lines]).forEach(line => {
    String(line || '').replace(/\[[^\]]*\]/g, '').split(/[\/,;&]| and (?=[a-z])|\bo\b|\by\b/i).forEach(part => {
      const p = part.replace(/\([^)]*\)/g, ' ').trim();
      if (!p) return;
      const k = wcNorm(p);
      if (map.has(k)) { add(map.get(k)); return; }
      if (/[-–—]/.test(p)) { p.split(/[-–—]/).forEach(x => add(map.get(wcNorm(x)))); return; }
      if (/\s/.test(p)) p.split(/\s+/).forEach(x => add(map.get(wcNorm(x))));   // "Greek American"
    });
  });
  return out.slice(0, 2);
}
// Qué campos del perfil se pueden rellenar (solo los vacíos)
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

// ── Texto de una celda de la ficha → líneas limpias ─────────────
function wcCellLines(el) {
  const c = el.cloneNode(true);
  c.querySelectorAll('sup, .reference, style, script, .mw-editsection, .noprint').forEach(n => n.remove());
  c.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
  c.querySelectorAll('li, p, div').forEach(n => n.append('\n'));
  return c.textContent.replace(/\u00a0/g, ' ').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// Limpia el nombre del equipo: quita flechas de cesión, notas [1] y "(loan)"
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

// ── Lee la ficha de Wikipedia (HTML ya renderizado, sirve para cualquier idioma) ──
// opts: { college: bool, coach: bool }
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

// ── Wikipedia (API pública, con CORS) ───────────────────────────
async function wcApi(lang, params) {
  const qs = new URLSearchParams(Object.assign({ format: 'json', formatversion: '2', origin: '*' }, params));
  const r = await fetch(`https://${lang}.wikipedia.org/w/api.php?${qs}`);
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

// ── Equipos de la app ───────────────────────────────────────────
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

// ── Respaldo para nacionalidad y posición ───────────────────────
// 1) Frase inicial del artículo: "X is a Spanish professional basketball player … plays as a point guard"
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
// 2) Wikidata (P27 = ciudadanía, P413 = posición en el equipo): admite CORS igual que Wikipedia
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

// ── Scrape de un jugador → datos para la tabla de revisión ──────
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

// ── Interfaz ────────────────────────────────────────────────────
function wcReadOpts() {
  const g = id => document.getElementById(id);
  return { college: g('wc-opt-college') ? g('wc-opt-college').checked : true, coach: g('wc-opt-coach') ? g('wc-opt-coach').checked : false, single: g('wc-opt-single') ? g('wc-opt-single').value : 'same', profile: g('wc-opt-profile') ? g('wc-opt-profile').checked : true };
}

function wcEnsureContainer(i) {
  let el = document.getElementById('wc-b-' + i);
  if (!el) { el = document.createElement('div'); el.id = 'wc-b-' + i; el.className = 'wc-block'; document.getElementById('wc-results').appendChild(el); }
  return el;
}

const WC_FLAG_LABEL = {
  single: ['⚠️ Año suelto', 'Wikipedia solo da un año: revisa Desde/Hasta'],
  college: ['🎓 Universidad', 'Etapa universitaria'],
  coach: ['🧑‍💼 Entrenador', 'Etapa como entrenador'],
  newteam: ['🆕 Equipo nuevo', 'Se creará al importar (puedes cambiar el nombre)'],
  dup: ['= Ya existe', 'Ya hay una etapa en ese equipo con el mismo año de inicio: si la marcas, solo se actualiza el año de fin'],
  near: ['≈ Parecida', 'Ya hay una etapa en ese equipo con años que se solapan']
};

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

// Carga los jugadores de uno o varios equipos (separados por «;») y, si se pide, lanza la búsqueda en Wikipedia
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

// Rellena el cuadro con jugadores de plantillas que casi no tienen historial (≤1 etapa)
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

// ── Importar ────────────────────────────────────────────────────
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

// ═══════════════════════════════════════════════════════════════════
// FOTOS DE JUGADORES
//   · 🔎 buscar la foto de un jugador en Wikipedia (es/en) con un clic
//   · pegar una imagen (Ctrl+V), pegar un enlace o arrastrar un archivo
//   · herramienta por lotes en Admin: busca las que faltan y las revisas
//     antes de guardar
// IMPORTANTE: las fotos automáticas se guardan como ENLACE (URL), no como
// archivo. Las fichas de jugadores comparten un documento de Firestore (límite
// duro de 1 MiB) con la carrera, notas y trofeos; una foto en base64 son varios KB
// por jugador y lo llenaría enseguida.
// ═══════════════════════════════════════════════════════════════════
const PH_BASKET_RE = /basket|baloncest|basquet|bàsquet|pallacanestro|košark|koszyk|kosarka|μπάσκετ|καλαθοσφα/i;

// Imagen local -> cuadrada, 128 px, JPEG (≈ 4-6 KB), centrada hacia arriba (donde suele estar la cara)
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

// Nombres de archivo que NO son un retrato (escudos, logos, banderas, mapas, firmas, fotos de grupo)
const PH_BAD_FILE_RE = /(logo|crest|badge|escudo|emblem|flag|bandera|\bmap\b|mapa|signature|firma|autograph|squad|roster|team[ _-]?photo|plantilla|equipo|group|celebrat|trophy|trofeo)|\.svg$/i;
function phIsPortraitFile(name) { return !!name && !PH_BAD_FILE_RE.test(name); }
function phCommonsUrl(file, width) {
  return 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(String(file).replace(/ /g, '_')) + '?width=' + (width || 250);
}

// Imagen principal de una persona en Wikidata (propiedad P18). Es la que la comunidad marca
// como su mejor retrato, normalmente mejor que la foto que casualmente abre su artículo.
async function wikidataPortrait(qid) {
  if (!qid) return null;
  const url = 'https://www.wikidata.org/w/api.php?action=wbgetclaims&format=json&origin=*&entity=' + encodeURIComponent(qid) + '&property=P18';
  const r = await fetch(url);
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

// Busca la foto de un jugador. Devuelve {url, title, lang, page, source} o null.
// Orden de preferencia: 1) imagen principal de Wikidata (P18)  2) foto del artículo de Wikipedia.
async function wikiFindPlayerPhoto(name) {
  const nk = rNormMatch(name);
  const nTok = nk.split(' ').filter(Boolean);
  for (const lang of ['en', 'es']) {
    const q = name + (lang === 'es' ? ' baloncesto' : ' basketball');
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=0&gsrlimit=5` +
      `&gsrsearch=${encodeURIComponent(q)}&prop=pageimages|description|pageprops&ppprop=wikibase_item&piprop=thumbnail|name&pithumbsize=250`;
    let data;
    try { const r = await fetch(url); if (!r.ok) continue; data = await r.json(); } catch (e) { throw new Error('network'); }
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
    const cur = getPlayerCurrentTeam(currentPanelPlayer);
    const f = await findBestPlayerPhoto(currentPanelPlayer, cur && cur.team, 'auto');
    if (f) { ppSetPhoto(f.url); showToast('📷 Foto encontrada en ' + (f.official ? f.source + ' (web oficial)' : 'Wikipedia (' + f.title + ')')); }
    else showToast('No he encontrado foto de ' + currentPanelPlayer + ' (ni en webs oficiales ni en Wikipedia)');
  } catch (e) { showToast('No se pudo conectar para buscar la foto'); }
  btn.disabled = false; btn.textContent = old;
}

// Pegar imagen / enlace con el panel de jugador abierto
document.addEventListener('paste', async (e) => {
  const panel = document.getElementById('player-panel');
  if (!panel || !panel.classList.contains('open') || !currentPanelPlayer) return;
  const t = e.target;
  const inField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  const img = [...((e.clipboardData && e.clipboardData.items) || [])].find(i => i.type.startsWith('image/'));
  if (img) { e.preventDefault(); try { ppSetPhoto(await photoFileToSmallDataUrl(img.getAsFile())); showToast('📷 Imagen pegada'); } catch (err) { showToast('No se pudo leer la imagen'); } return; }
  if (!inField) {
    const txt = ((e.clipboardData && e.clipboardData.getData('text')) || '').trim();
    if (/^https?:\/\/\S+$/i.test(txt) && (/\.(png|jpe?g|webp|gif|avif)(\?\S*)?$/i.test(txt) || /upload\.wikimedia\.org/i.test(txt))) { e.preventDefault(); ppSetPhoto(txt); showToast('📷 Enlace de foto pegado'); }
  }
});
// Arrastrar un archivo de imagen sobre la foto del panel
document.addEventListener('dragover', (e) => { if (e.target.closest && e.target.closest('#player-panel .eq-logo-edit')) e.preventDefault(); });
document.addEventListener('drop', async (e) => {
  if (!(e.target.closest && e.target.closest('#player-panel .eq-logo-edit'))) return;
  e.preventDefault();
  const f = [...(e.dataTransfer.files || [])].find(x => x.type.startsWith('image/'));
  if (f) { try { ppSetPhoto(await photoFileToSmallDataUrl(f)); } catch (err) { showToast('No se pudo leer la imagen'); } return; }
  const url = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text') || '').trim();
  if (/^https?:\/\//i.test(url)) ppSetPhoto(url);
});
// Si una foto con enlace deja de existir, se vuelve a mostrar el avatar con las iniciales
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!img || img.tagName !== 'IMG') return;
  const av = img.closest && img.closest('.av');
  if (av && !av.dataset.fb) { av.dataset.fb = '1'; av.textContent = (img.alt || '').split(' ').slice(0, 2).map(w => w[0] || '').join('').toUpperCase(); }
}, true);

// ── Fotos OFICIALES por liga (EuroLeague, EuroCup, ACB, GBL, LBA...) ──
// El navegador no puede leer esas webs (CORS), así que se piden a /api/player-headshots (en
// api/, junto a extract-boxscore.js). Orden: webs oficiales de las competiciones del equipo
// y, si el jugador no sale en ninguna, Wikidata/Wikipedia como respaldo.
const HEADSHOT_API = '/api/player-headshots';
// Mejor calidad / recorte de cabeza primero
const LEAGUE_HEADSHOT_PRIORITY = ['EuroLeague', 'EuroCup', 'ACB', 'GBL', 'LBA', 'BCL', 'ABA League', 'LNB Pro A', 'BBL', 'LKL', 'Winner League', 'FIBA Europe Cup', 'Primera FEB', 'BSL', 'Serie A2', 'LNB Pro B', 'ProA', 'NKL', 'A2 Grecia', 'TBL', 'Liga Leumit', 'ABA League 2'];
// Estas dos se piden equipo a equipo; el resto devuelve la liga entera en una sola petición
const HEADSHOT_PER_TEAM = ['ACB', 'GBL', 'Primera FEB'];
const _phRosterCache = new Map();   // clave -> Promise<[{name, team, photo, source}]> (evita pedir lo mismo 3 veces a la vez)
window._phWarnings = new Set();

function phNameTokens(name) {
  return rNormMatch(name).replace(/\b(jr|sr|ii|iii|iv)\b/g, ' ').split(' ').filter(Boolean);
}

// Diminutivos / variantes habituales del mismo nombre de pila (todo sin tildes y en minúsculas)
const PH_NICK_GROUPS = [
  ['edu', 'eduardo', 'edy', 'eddy', 'edward', 'edouard', 'eduard'],
  ['facu', 'facundo'], ['alex', 'alejandro', 'alexander', 'alexandre', 'aleksandar', 'aleksander', 'alexandros', 'sasha'],
  ['nico', 'nicolas', 'nicola', 'nikola', 'nicolo', 'nikolaos', 'nikos', 'nick', 'nicholas'],
  ['pepe', 'jose', 'josep', 'joseph', 'joe'], ['pau', 'pablo', 'paul', 'pol'], ['fran', 'francisco', 'francesco', 'francis', 'paco', 'quico'],
  ['xavi', 'xavier', 'javi', 'javier'], ['dani', 'daniel', 'danilo'], ['sergi', 'sergio', 'serge'], ['joan', 'juan', 'jan', 'johan', 'johannes', 'john'],
  ['guille', 'guillermo', 'guillem', 'william', 'will', 'bill', 'billy'], ['manu', 'manuel', 'emmanuel', 'emanuel'],
  ['migue', 'miguel', 'miquel', 'michael', 'mike', 'mikel'], ['rafa', 'rafael', 'raphael'], ['rober', 'roberto', 'robert', 'rob', 'bob'],
  ['tom', 'thomas', 'tomas', 'tommy'], ['chris', 'christopher', 'cristobal', 'kristoffer'], ['max', 'maksym', 'maximilian', 'maximiliano', 'maxime'],
  ['kosta', 'kostas', 'konstantinos', 'constantinos', 'costas'], ['vasilis', 'vasileios', 'vassilis', 'basil'], ['giorgos', 'georgios', 'george', 'jorge', 'georges', 'giorgi'],
  ['thanasis', 'athanasios', 'thanos'], ['dimitris', 'dimitrios', 'dimitri', 'dmitri', 'dimitar'], ['giannis', 'yannis', 'ioannis', 'yiannis', 'jani', 'yanni'],
  ['pedro', 'pere', 'peter', 'petar', 'pierre'], ['toni', 'tony', 'antonio', 'anthony', 'antoni'], ['marc', 'marco', 'mark', 'marcos', 'marcus'],
  ['luis', 'lluis', 'louis', 'luigi'], ['jordi', 'jorge', 'jordan'], ['mati', 'matias', 'mathias', 'matthias', 'matteo', 'matthew', 'matt'], ['andy', 'andres', 'andrew', 'andrea', 'andre'], ['chima', 'chimezie', 'chimaobi']
];
const PH_NICK = new Map();
PH_NICK_GROUPS.forEach((g, i) => g.forEach(n => { if (!PH_NICK.has(n)) PH_NICK.set(n, new Set()); PH_NICK.get(n).add(i); }));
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
// 2 = igual o inicial ("S" ~ "Sergio"); 1.5 = diminutivo/prefijo (Edu ~ Eduardo); 1 = errata (Giannis ~ Yannis); 0 = distinto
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
// Compara dos nombres tolerando tildes, orden "Apellido Nombre", iniciales, segundo apellido omitido y diminutivos.
// Lo "parecido" solo vale con como mucho una palabra parecida y otra exactamente igual (normalmente el apellido):
// 4+ letras si es diminutivo ("Dani Diez" ~ "Daniel Diez") y 5+ si es una errata ("Mike Jones" ≠ "Mike Jonas").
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

// Ligas en las que buscar a un jugador, según su equipo actual (o la liga forzada en el selector)
function phLeaguesFor(team, forced) {
  if (forced && forced !== 'auto') return forced === 'wiki' ? [] : [forced];
  const comps = (team && !isNonTeam(team)) ? (TEAM_COMPETITIONS[team] || []) : [];
  const ordered = comps.filter(c => LEAGUE_HEADSHOT_PRIORITY.includes(c))
    .sort((a, b) => LEAGUE_HEADSHOT_PRIORITY.indexOf(a) - LEAGUE_HEADSHOT_PRIORITY.indexOf(b));
  if (ordered.length) return ordered;
  // Equipo real pero sin ninguna liga con web oficial asignada (p. ej. un club de Primera FEB que no está en TEAM_COMPETITIONS):
  // se prueba ACB, Primera FEB y ABA League por el nombre del club; si no lo encuentran devuelven vacío sin más
  if (team && !isNonTeam(team)) return ['ACB', 'Primera FEB', 'ABA League'];
  // Agentes libres / sin equipo: la API de EuroLeague/EuroCup también incluye a los que aún no han fichado
  return ['EuroLeague', 'EuroCup'];
}

function phFetchRoster(league, team) {
  const season = getCurrentSeasonEndYear() - 1; // 2026-27 -> 2026
  const perTeam = HEADSHOT_PER_TEAM.includes(league);
  if (perTeam && !team) return Promise.resolve([]);
  const key = `${league}|${perTeam ? normText(team) : '*'}|${season}`;
  if (_phRosterCache.has(key)) return _phRosterCache.get(key);
  const qs = new URLSearchParams({ league, season: String(season) });
  if (team) qs.set('team', team);   // siempre se envía: así cliente y servidor no pueden desincronizarse sobre qué ligas son por equipo
  const p = fetch(`${HEADSHOT_API}?${qs}`)
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(d => {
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

// Devuelve {url, source, official, title?, lang?, page?} o null.
// forced: 'auto' | nombre de liga | 'wiki'
async function findBestPlayerPhoto(name, team, forced) {
  forced = forced || 'auto';
  for (const league of phLeaguesFor(team, forced)) {
    const roster = await phFetchRoster(league, team);
    const hits = roster.filter(p => p.photo && (phNamesMatch(name, p.name) || (p.altNames || []).some(n => phNamesMatch(name, n))));
    if (!hits.length) continue;
    // Si hay homónimos, preferir el del mismo equipo
    const tk = normText(team || '');
    const best = (tk && hits.find(h => h.team && (normText(h.team).includes(tk) || tk.includes(normText(h.team))))) || hits[0];
    return { url: best.photo, source: best.source || league, official: true };
  }
  // Respaldo Wikipedia/Wikidata (no si se forzó una web oficial concreta)
  if (forced === 'auto' || forced === 'wiki') {
    const w = await wikiFindPlayerPhoto(name);
    if (w) return { ...w, official: false };
  }
  return null;
}

// Botón "Comprobar webs": lanza /api/player-headshots?league=health y pinta un informe por liga
async function phHealthCheck() {
  const prog = document.getElementById('ph-progress');
  const btn = document.getElementById('ph-health');
  if (btn) btn.disabled = true;
  prog.textContent = 'Comprobando todas las webs (puede tardar hasta ~25 s)…';
  try {
    const r = await fetch(HEADSHOT_API + '?league=health');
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

// ── Herramienta por lotes (Admin → Fotos de jugadores) ──
window._ph = { results: [], running: false, stop: false };
function phPlayersAll(includeCoaches) {
  const seen = new Map();
  Object.entries(ROSTERS).forEach(([team, list]) => (list || []).forEach(p => {
    if (!p || !p.n || (p.isCoach && !includeCoaches)) return;
    const k = p.n.toLowerCase();
    if (!seen.has(k)) seen.set(k, { name: p.n, team });
  }));
  return [...seen.values()];
}
function phHasPhoto(name) { return !!((PLAYER_INFO[name.toLowerCase()] || {}).foto); }
function phRefreshStats() {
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
async function phRun() {
  const ph = window._ph;
  if (ph.running) return;
  const scopeRaw = document.getElementById('ph-scope').value.trim();
  const forcedSource = (document.getElementById('ph-source') || {}).value || 'auto';
  const prog = document.getElementById('ph-progress');
  // Con un EQUIPO indicado se busca a TODA su plantilla (incluidos los que ya tienen foto y el
  // cuerpo técnico), para poder revisar o renovar fotos. Sin equipo, solo a los que no tienen foto
  // (si no, en un lote de 120 se repetirían siempre los mismos).
  let pool;
  if (scopeRaw) {
    const alias = resolveTeamAlias(scopeRaw);
    const team = alias ? alias.canonical : scopeRaw;
    pool = phPlayersAll(true).filter(p => p.team.toLowerCase() === team.toLowerCase());
    if (!pool.length) { prog.textContent = 'No encuentro ese equipo o no tiene jugadores.'; return; }
  } else {
    pool = phPlayersAll().filter(p => !phHasPhoto(p.name));
    if (!pool.length) { prog.textContent = 'Todos los jugadores ya tienen foto. Indica un equipo para volver a buscar a toda su plantilla.'; return; }
  }
  const todo = scopeRaw ? pool : pool.slice(0, 120);
  ph.running = true; ph.stop = false; ph.results = [];
  window._phWarnings.clear();
  document.getElementById('ph-run').disabled = true; document.getElementById('ph-stop').style.display = '';
  document.getElementById('ph-actions').style.display = 'none';
  let done = 0, news = 0, replaces = 0, same = 0, netError = false;
  const queue = todo.slice();
  const worker = async () => {
    while (queue.length && !ph.stop && !netError) {
      const p = queue.shift();
      try {
        const f = await findBestPlayerPhoto(p.name, p.team, forcedSource);
        if (f) {
          const cur = (PLAYER_INFO[p.name.toLowerCase()] || {}).foto || '';
          if (cur && cur === f.url) same++;                       // ya tiene exactamente esa foto
          else if (cur) { ph.results.push({ name: p.name, team: p.team, ...f, current: cur, replaces: true, on: false }); replaces++; }
          else { ph.results.push({ name: p.name, team: p.team, ...f, on: true }); news++; }
        }
      } catch (e) { netError = true; }
      done++;
      prog.innerHTML = `Buscando… <b>${done}</b> de ${todo.length} · ${news} nuevas${replaces ? ' · ' + replaces + ' para reemplazar' : ''}`;
      phRenderGrid();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  ph.running = false;
  document.getElementById('ph-run').disabled = false; document.getElementById('ph-stop').style.display = 'none';
  const resumen = `<b>${news}</b> fotos nuevas` + (replaces ? ` · <b>${replaces}</b> de jugadores que ya tenían otra (sin marcar: márcalas para reemplazarlas)` : '') + (same ? ` · ${same} sin cambios` : '');
  const avisos = window._phWarnings.size ? `<br>⚠️ ${[...window._phWarnings].map(mEsc).join('<br>⚠️ ')}` : '';
  prog.innerHTML = netError ? '⚠️ No se pudo conectar (revisa tu conexión). Se muestran las encontradas hasta ahora.'
    : `${ph.stop ? 'Detenido' : 'Terminado'} (${done} de ${todo.length} buscados): ${resumen}. Revisa antes de guardar.` + avisos;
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
      ${nameHtml}${sub}${src}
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
// ── Carga masiva: una lista "Nombre, URL de la foto" (una por línea) ──
// Acepta coma, punto y coma, tabulador (copiado de una hoja de cálculo), "|" o "-" entre nombre y enlace,
// y también el orden inverso (enlace primero). Así se pueden asignar decenas de fotos de golpe
// (p. ej. fotos de un club o de una liga que tengas permiso para usar).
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
function phRenderCount() { const n = window._ph.results.filter(r => r.on && r.name).length; document.getElementById('ph-save').textContent = 'Guardar seleccionadas (' + n + ')'; document.getElementById('ph-save').disabled = !n; }
function phSave() {
  const sel = window._ph.results.filter(r => r.on && r.name && !r.broken);
  if (!sel.length) return;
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


// ── COPIA DE LAS FOTOS EN GITHUB ──────────────────────────────────────────
// Las fichas solo guardan el ENLACE a la foto: si la web de origen la cambia o la quita, se pierde. Esto guarda una
// copia del archivo en tu repositorio (por /api/save-photo, solo para el admin) y cambia el enlace de la ficha por el
// de la copia, que ya no depende de nadie más. Si una foto no se puede copiar, conserva su enlace de siempre.
const MIRROR_API = '/api/save-photo';
window._mirror = { running: false, stop: false, cfg: null, loading: false, failed: [] };

async function mirrorConfig(force) {
  const m = window._mirror;
  if (m.cfg && !force) return m.cfg;
  try {
    const r = await fetch(MIRROR_API);
    if (!r.ok) {
      // Se añade el texto de la respuesta: así se distingue "la función se rompe al arrancar" (Vercel: FUNCTION_INVOCATION_FAILED)
      // de un error propio de la función, y no hace falta abrir los registros de Vercel para saber por dónde ir.
      const body = (await r.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 140);
      throw new Error('HTTP ' + r.status + (body ? ': ' + body : ''));
    }
    m.cfg = await r.json();
  } catch (e) {
    m.cfg = { configured: false, missing: ['el servidor no responde (' + e.message + ')'], base: '' };
  }
  return m.cfg;
}
function mirrorIsCopy(url, base) { return !!base && typeof url === 'string' && url.startsWith(base + '/'); }
// Copia hecha en OTRO repositorio (p. ej. el privado de antes): no se vuelve a descargar, hay que cambiarle el enlace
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

// Copia las fotos de `keys` (claves de PLAYER_INFO) en tandas. Devuelve { ok, failed, error, stopped, total }.
async function mirrorPhotos(keys, progress) {
  const m = window._mirror;
  if (m.running) return { ok: 0, failed: [], error: 'Ya hay una copia en curso', total: 0 };
  const cfg = await mirrorConfig();
  if (!cfg.configured) return { ok: 0, failed: [], error: 'Falta configurar en Vercel: ' + cfg.missing.join(', '), total: 0 };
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
        const r = await fetch(MIRROR_API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }, body: JSON.stringify({ items: batch }) });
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

// Tras guardar fotos nuevas desde el buscador
async function mirrorSelected(keys) {
  const cfg = await mirrorConfig();
  if (!cfg.configured) { showToast('💾 Copia en GitHub sin configurar: falta ' + cfg.missing.join(', '), null, 9000); return; }
  showToast('💾 Copiando ' + keys.length + ' fotos a GitHub…', null, 4000);
  const r = await mirrorPhotos(keys);
  if (r.error) showToast('⚠️ ' + r.error, null, 12000);
  else showToast('💾 ' + r.ok + ' fotos copiadas a GitHub' + (r.failed.length ? ' · ' + r.failed.length + ' no se pudieron copiar (se conserva su enlace)' : ''), null, 8000);
  phRefreshStats();
}

// Si cambiaste las copias de repositorio (p. ej. de uno privado a uno público solo de fotos), cambia los enlaces antiguos
// por los del repositorio actual. NO descarga nada: los archivos deben estar ya copiados allí con el mismo nombre.
async function mirrorRewrite() {
  const st = document.getElementById('ph-mirror-status');
  if (window._mirror.running) return;
  const cfg = await mirrorConfig(true);
  if (!cfg.configured) { st.textContent = '⚠️ Falta configurar en Vercel: ' + cfg.missing.join(', '); return; }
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

// Copia TODAS las fotos que aún dependen de una web externa (o van incrustadas como archivo)
async function mirrorAll() {
  const m = window._mirror;
  if (m.running) return;
  const st = document.getElementById('ph-mirror-status');
  const btn = document.getElementById('ph-mirror-btn'), stop = document.getElementById('ph-mirror-stop');
  const cfg = await mirrorConfig(true);
  if (!cfg.configured) { st.textContent = '⚠️ Falta configurar en Vercel: ' + cfg.missing.join(', '); return; }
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
  if (!m.cfg.configured) { el.textContent = '⚠️ Copias en GitHub sin configurar (falta en Vercel: ' + m.cfg.missing.join(', ') + ')'; return; }
  const all = Object.keys(PLAYER_INFO).filter(k => PLAYER_INFO[k] && PLAYER_INFO[k].foto);
  const pending = mirrorPending(m.cfg.base).length;
  const old = all.filter(k => mirrorIsOldCopy(PLAYER_INFO[k].foto, m.cfg.base)).length;
  el.innerHTML = '💾 Copias en GitHub: <b>' + (all.length - pending - old) + '</b> de ' + all.length + ' fotos'
    + (pending ? ' · <b>' + pending + '</b> aún dependen de una web externa' : '')
    + (old ? ' · <b>' + old + '</b> apuntan a otro repositorio (pulsa 🔁 Arreglar enlaces antiguos)' : '')
    + (!pending && !old ? ' · todas a salvo ✅' : '');
}

// ── COPIA DE LOS ESCUDOS EN GITHUB (actuales y antiguos) ──────────────────
// Igual que las fotos, pero un escudo puede estar en varios sitios: el actual (TEAM_LOGOS), "Escudos anteriores"
// (TEAM_LOGO_HISTORY), nombres anteriores, temporadas y las etapas de las trayectorias (aliasLogo).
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
// Enlaces distintos que aún no tienen copia -> equipo al que pertenecen
function logoPending(cfg, team) {
  const pending = new Map();
  logoRefs(team, getCareerData()).forEach(r => { const u = r.obj[r.prop]; if (!logoIsCopy(u, cfg) && !pending.has(u)) pending.set(u, r.team || 'equipo'); });
  return pending;
}

// Copia los escudos pendientes (de un equipo o de todos) y cambia TODOS los sitios que usaban cada enlace
async function mirrorLogos(team, progress) {
  const m = window._mirror;
  if (m.running) return { ok: 0, failed: [], error: 'Ya hay una copia en curso', total: 0 };
  const cfg = await mirrorConfig();
  if (!cfg.configured) return { ok: 0, failed: [], error: 'Falta configurar en Vercel: ' + cfg.missing.join(', '), total: 0 };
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
        const r = await fetch(MIRROR_API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }, body: JSON.stringify({ kind: 'logo', items: batch }) });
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

// Tras crear o editar un equipo: copia sus escudos nuevos sin tener que pulsar nada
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
  if (!cfg.configured) { st.textContent = '⚠️ Falta configurar en Vercel: ' + cfg.missing.join(', '); return; }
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
  if (!cfg.configured) { el.textContent = '⚠️ Copias de escudos sin configurar'; return; }
  const pending = logoPending(cfg).size;
  el.textContent = pending ? '🛡️ ' + pending + ' escudos (actuales o antiguos) aún dependen de una web externa' : '🛡️ Todos los escudos a salvo ✅';
}

// ── PERFIL DEL JUGADOR (posición, altura, nacionalidad, foto) ──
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

async function handlePlayerPhotoUpload(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try { ppSetPhoto(await photoFileToSmallDataUrl(file)); }
  catch (e) { showToast('No se pudo leer esa imagen'); }
}

function savePlayerInfo() {
  if (!currentPanelPlayer) return;
  const key = currentPanelPlayer.toLowerCase();
  const posicion = document.getElementById('pp-posicion').value;
  const altura = document.getElementById('pp-altura').value.trim();
  const nacionalidad = document.getElementById('pp-nacionalidad').value.trim();
  const nacionalidad2 = document.getElementById('pp-nacionalidad2').value.trim();
  const foto = document.getElementById('pp-foto-url').value.trim();
  const fnEl = document.getElementById('pp-fecha-nac');
  const pesoEl = document.getElementById('pp-peso');
  const manoEl = document.getElementById('pp-mano');
  const dorsalEl = document.getElementById('pp-dorsal');
  const fechaNacimiento = fnEl ? fnEl.value : '';
  const peso = pesoEl ? pesoEl.value.trim() : '';
  const mano = manoEl ? manoEl.value : '';
  const dorsal = dorsalEl ? dorsalEl.value.trim() : '';

  // prevNames = nombres anteriores del jugador (ver renameCurrentPlayer): este autoguardado reconstruye la ficha con
  // una lista fija de campos, así que hay que llevárselos puestos o se perderían al tocar cualquier dato.
  const prevNames = (PLAYER_INFO[key] && PLAYER_INFO[key].prevNames) || null;
  if (!posicion && !altura && !nacionalidad && !nacionalidad2 && !foto && !fechaNacimiento && !peso && !mano && !dorsal) {
    if (prevNames) PLAYER_INFO[key] = { prevNames };
    else delete PLAYER_INFO[key];
  } else {
    PLAYER_INFO[key] = { posicion, altura, nacionalidad, nacionalidad2, foto, fechaNacimiento, peso, mano, dorsal };
    if (prevNames) PLAYER_INFO[key].prevNames = prevNames;
  }
  refreshNacionalidadList();

  // Actualizar avatar en caliente
  const ini = s => s.split(' ').slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
  const avatarEl = document.getElementById('pp-avatar');
  if (foto) {
    avatarEl.innerHTML = `<img loading="lazy" decoding="async" src="${foto}" alt="${currentPanelPlayer}" decoding="async" style="width:100%; height:100%; object-fit:cover; border-radius:inherit;" onerror="this.parentElement.textContent='${ini(currentPanelPlayer)}';">`;
  } else {
    avatarEl.textContent = ini(currentPanelPlayer);
  }

  saveDataDebounced();
}

// ── NOTAS DEL JUGADOR ──────────────────────────────────────────
let notesSaveTimer = null;
function savePlayerNote() {
  if (!currentPanelPlayer) return;
  const notesKey = 'em_player_notes';
  const allNotes = JSON.parse(localStorage.getItem(notesKey) || '{}');
  const val = document.getElementById('pp-notes').value;
  if (val.trim()) allNotes[currentPanelPlayer.toLowerCase()] = val;
  else delete allNotes[currentPanelPlayer.toLowerCase()];
  localStorage.setItem(notesKey, JSON.stringify(allNotes));

  const savedEl = document.getElementById('pp-notes-saved');
  savedEl.classList.add('show');
  clearTimeout(notesSaveTimer);
  notesSaveTimer = setTimeout(() => savedEl.classList.remove('show'), 1500);
  saveDataDebounced();
}

// ── EDITAR / ELIMINAR / AÑADIR MOVIMIENTO DESDE EL PANEL ──────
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

// Abrir modal para añadir directamente un jugador retirado / sin equipo
function openAddFaModal() {
  document.getElementById('fa-jugador').value = '';
  document.getElementById('fa-is-dt').checked = false;
  document.getElementById('fa-status').value = 'fa';
  document.getElementById('fa-exteam').value = '';
  document.getElementById('fa-duplicate-warning').innerHTML = '';
  openModal('modal-fa');
  setTimeout(() => document.getElementById('fa-jugador').focus(), 50);
}

// Mientras se escribe el nombre en "+ Añadir jugador", si ya existe un
// jugador con ese mismo nombre (en cualquier plantilla, agentes libres,
// retirados, o con ficha/carrera guardada aunque ahora mismo no esté en
// ningún roster), se muestra un expandible con sus datos para poder
// comprobar de un vistazo si es la MISMA persona (y entonces cancelar y
// editar su ficha ya existente en vez de crear un duplicado) o si de verdad
// es un homónimo distinto (y entonces seguir adelante con normalidad).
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

// Guardar un jugador nuevo directamente como Agente Libre o Retirado,
// sin necesidad de registrar un movimiento de Baja.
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

// Eliminar un jugador directamente desde la tabla de Agentes Libres / Retirados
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
      const careerRaw = JSON.parse(localStorage.getItem('em_player_career') || '{}');
      delete careerRaw[name.toLowerCase()];
      localStorage.setItem('em_player_career', JSON.stringify(careerRaw));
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

function closePlayerPanel() {
  document.getElementById('player-panel').classList.remove('open');
  document.getElementById('pp-overlay').classList.remove('open');
  // Quitar la ruta del jugador de la URL al cerrar el panel (si sigue ahí)
  navDetachPage('jugador');
}

// ── CAMBIAR EL NOMBRE DE UN JUGADOR DESDE SU FICHA ─────────────
// Solo cambia el nombre: el jugador conserva sus equipos, su trayectoria, notas, foto, movimientos, rumores y
// todo lo demás (los datos se mueven con el nombre; no se borra ni se mezcla nada). Si el nombre nuevo ya lo
// usa otro jugador NO se hace, para no mezclar ni perder datos de nadie. El nombre anterior se recuerda en
// PLAYER_INFO[clave].prevNames para que sus estadísticas importadas (que cuelgan del nombre antiguo) sigan saliendo.
function playerNameInUse(key, exceptKey) {
  if (!key || key === exceptKey) return false;
  const same = n => (n || '').trim().toLowerCase() === key;
  if (PLAYER_INFO[key]) return true;
  try {
    if (JSON.parse(localStorage.getItem('em_player_notes') || '{}')[key] !== undefined) return true;
    if (JSON.parse(localStorage.getItem('em_player_career') || '{}')[key] !== undefined) return true;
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
    const careerRaw = JSON.parse(localStorage.getItem('em_player_career') || '{}');
    delete careerRaw[name.toLowerCase()];
    localStorage.setItem('em_player_career', JSON.stringify(careerRaw));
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

// Cerrar panel con Escape
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closePlayerPanel();
});

// Cerrar páginas dedicadas de jugador/equipo con Escape, volviendo a donde estaba
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const pj = document.getElementById('pj-page');
  const eqp = document.getElementById('eq-page');
  const lgp = document.getElementById('liga-page');
  if ((pj && pj.classList.contains('open')) || (eqp && eqp.classList.contains('open')) || (lgp && lgp.classList.contains('open'))) navBack();
});

// ── ORDENACIÓN DE TABLAS ──────────────────────────────────────
let sortState = { mov: { col: null, dir: 1 }, fa: { col: null, dir: 1 } };

function sortTable(table, col, thEl) {
  const state = sortState[table];
  if (state.col === col) {
    state.dir *= -1;
  } else {
    state.col = col;
    state.dir = 1;
  }
  // Update header classes
  const scope = table === 'mov' ? '#view-movimientos' : '#view-agentes';
  document.querySelectorAll(`${scope} th.sortable`).forEach(th => {
    th.classList.remove('asc','desc');
  });
  thEl.classList.add(state.dir === 1 ? 'asc' : 'desc');

  if (table === 'mov') renderMov();
  else renderAgentes();
}

function getSortedMovements(rows) {
  const { col, dir } = sortState.mov;
  if (!col) return rows;
  return [...rows].sort((a, b) => {
    const av = (a[col] || '').toString().toLowerCase();
    const bv = (b[col] || '').toString().toLowerCase();
    return av < bv ? -dir : av > bv ? dir : 0;
  });
}

function getSortedAgentes(rows) {
  const { col, dir } = sortState.fa;
  if (!col) return rows;
  return [...rows].sort((a, b) => {
    let av, bv;
    if (col === 'rumores') { av = a.rumores.length; bv = b.rumores.length; return (av - bv) * dir; }
    av = (a[col] || '').toString().toLowerCase();
    bv = (b[col] || '').toString().toLowerCase();
    return av < bv ? -dir : av > bv ? dir : 0;
  });
}

// ── GRÁFICO SALARIOS ──────────────────────────────────────────
window.currentSalaryYears = window.currentSalaryYears || ['movimientos'];

function toggleSalaryYear(val, checked) {
  let cur = window.currentSalaryYears.slice();
  if (val === 'movimientos') {
    cur = checked ? ['movimientos'] : [];
  } else {
    cur = cur.filter(v => v !== 'movimientos'); // "Últimos Movs." es exclusivo
    if (checked) { if (!cur.includes(val)) cur.push(val); }
    else { cur = cur.filter(v => v !== val); }
  }
  if (cur.length === 0) cur = ['movimientos'];
  window.currentSalaryYears = cur;
  renderChartSalarios(document.getElementById('chart-container'));
}

function toggleSalarySeasonDropdown(ev) {
  ev.stopPropagation();
  const dd = document.getElementById('salary-season-dropdown');
  if (!dd) return;
  const isOpen = dd.style.display === 'block';
  dd.style.display = isOpen ? 'none' : 'block';
  if (!isOpen) {
    const closeOnce = (e) => {
      if (!dd.contains(e.target) && e.target.id !== 'salary-season-btn') {
        dd.style.display = 'none';
        document.removeEventListener('click', closeOnce);
      }
    };
    setTimeout(()=>document.addEventListener('click', closeOnce), 10);
  }
}

// Resuelve el nombre "bonito" (con su capitalización real) de un jugador
// a partir de la clave en minúsculas usada como índice en la Trayectoria.
// Prioridad: 1) playerName guardado en el propio stint, 2) nombre tal cual
// aparece en alguna plantilla (ROSTERS), 3) capitalización automática como último recurso.
function resolvePlayerDisplayName(lowerKey, stint) {
  if (stint && stint.playerName) return stint.playerName;
  for (const team in ROSTERS) {
    const found = (ROSTERS[team] || []).find(p => p.n && p.n.toLowerCase() === lowerKey);
    if (found) return found.n;
  }
  // Fallback: capitalizar cada palabra
  return lowerKey.replace(/(^|\s|-)\S/g, c => c.toUpperCase());
}

// Recopila entradas individuales de salario (jugador+equipo+valor) para uno o varios años,
// combinando la Trayectoria de carrera y los Movimientos Oficiales. Reutilizada por el
// gráfico de Inversión salarial (agregado por equipo) y por el de Top Jugadores (individual).
function collectSalaryEntries(selectedYears, liga) {
  const isMovimientosMode = selectedYears.includes('movimientos');
  const entries = []; // { team, jugador, val, display, temporadaLabel }

  if (!isMovimientosMode) {
    const targetYears = selectedYears.map(y => parseInt(y)).filter(y => !isNaN(y));
    const careerData = JSON.parse(localStorage.getItem(CAREER_KEY) || '{}');

    targetYears.forEach(targetYear => {
      const processedPlayers = new Set(); // por temporada, para no duplicar el mismo jugador/equipo

      // 1. Prioridad: Buscar el salario exacto en la Trayectoria
      Object.entries(careerData).forEach(([playerName, stints]) => {
        stints.forEach(stint => {
          if (!stint.salario && (!stint.salarios || Object.keys(stint.salarios).length === 0)) return;

          const from = stint.from || 1990;
          const to = stint.to || 2099;

          if (targetYear >= from && targetYear <= to) {
            const t = stint.team;
            // Filtramos por la/s competición/es del equipo EN ESA TEMPORADA
            // (usando su historial), no por sus competiciones actuales.
            if (liga && !getTeamCompsForYear(t, targetYear).includes(liga)) return;

            let salToUse = null;
            if (stint.salarios) {
              // Recorremos todas las claves de temporada guardadas y usamos parseSeasonEndYear
              // para reconocer el año de fin sin importar el formato ("2020-21", "2020-2021",
              // "2020/21", "21", etc.). Así no dependemos de que el texto coincida exactamente.
              const matchedKey = Object.keys(stint.salarios).find(k =>
                k.toLowerCase() !== 'general' && parseSeasonEndYear(k) === targetYear
              );
              if (matchedKey) {
                salToUse = stint.salarios[matchedKey];
              } else if (stint.salarios["General"]) {
                salToUse = stint.salarios["General"];
              }
            } else if (stint.salario) {
              salToUse = stint.salario;
            }

            if (salToUse) {
              const val = _parseSalary(salToUse);
              const jugador = resolvePlayerDisplayName(playerName, stint);
              entries.push({ team: t, jugador, val, display: _formatSalary(val), temporadaLabel: `${targetYear-1}-${targetYear}` });
              processedPlayers.add(playerName.toLowerCase());
            }
          }
        });
      });

      // 2. Si no estaba en la Trayectoria, leemos los Movimientos Oficiales
      activeMovements().forEach(m => {
        if (!m.salario) return;
        if (processedPlayers.has(m.jugador.toLowerCase())) return;

        const team = m.destino && m.destino !== '—' ? m.destino : m.origen;
        if (!team || team === '—') return;

        let startYear = 2027;
        let endYear = 2027;
        if (m.contrato) {
          const yearMatch = m.contrato.match(/20\d{2}/);
          if (yearMatch) {
            endYear = parseInt(yearMatch[0]);
            if (endYear < 2027) startYear = endYear;
          }
          if (m.contrato.includes('+1') || m.contrato.includes('+ 1')) endYear += 1;
          else if (m.contrato.includes('+2') || m.contrato.includes('+ 2')) endYear += 2;
        }

        if (targetYear >= startYear && targetYear <= endYear) {
          team.split(',').map(t=>t.trim()).forEach(t => {
            if (liga && !getTeamCompsForYear(t, targetYear).includes(liga)) return;
            const val = _parseSalary(m.salario);
            entries.push({ team: t, jugador: m.jugador, val, display: _formatSalary(val), temporadaLabel: `${targetYear-1}-${targetYear}` });
          });
          processedPlayers.add(m.jugador.toLowerCase());
        }
      });
    });

  } else {
    // "Últimos Movimientos": no hay una temporada concreta seleccionada,
    // así que usamos las competiciones ACTUALES de cada equipo.
    activeMovements().forEach(m => {
      if (!m.salario) return;
      const team = m.destino && m.destino !== '—' ? m.destino : m.origen;
      if (!team || team === '—') return;
      team.split(',').map(t=>t.trim()).forEach(t => {
        if (liga && !(TEAM_COMPETITIONS[t] || []).includes(liga)) return;
        const val = _parseSalary(m.salario);
        entries.push({ team: t, jugador: m.jugador, val, display: _formatSalary(val), temporadaLabel: 'Últ. mov.' });
      });
    });
  }

  return entries;
}

function renderChartSalarios(el) {
  if (!el) return;
  if (!isPremiumUser()) { el.innerHTML = salaryGateHtml('El gráfico de inversión salarial es solo para usuarios premium'); return; }
  const liga = document.getElementById('chart-liga') ? document.getElementById('chart-liga').value : '';
  // Parsear salario (acepta "1.5M", "800k", etc.)
  const parseSalary = s => {
    if (!s) return 0;
    s = s.toString().replace(/,/g,'').replace(/\s/g,'').toUpperCase();
    if (s.endsWith('M')) return parseFloat(s) * 1_000_000;
    if (s.endsWith('K')) return parseFloat(s) * 1_000;
    return parseFloat(s) || 0;
  };
  const formatSalary = n => {
    if (n >= 1_000_000) return (n/1_000_000).toFixed(1) + 'M';
    if (n >= 1_000) return Math.round(n/1_000) + 'K';
    return n.toString();
  };

  const selectedYears = (window.currentSalaryYears && window.currentSalaryYears.length) ? window.currentSalaryYears : ['movimientos'];
  const isMovimientosMode = selectedYears.includes('movimientos');

  const entries = collectSalaryEntries(selectedYears, liga);
  const teamSalary = {};
  // teamDetails[equipo] = [{ jugador, salario, val, temporada }]
  const teamDetails = {};
  entries.forEach(e => {
    teamSalary[e.team] = (teamSalary[e.team] || 0) + e.val;
    if (!teamDetails[e.team]) teamDetails[e.team] = [];
    teamDetails[e.team].push({ jugador: e.jugador, val: e.val, salDisplay: e.display, temporadaLabel: e.temporadaLabel });
  });

  const data = Object.entries(teamSalary)
    .map(([label, val]) => ({ label, val, display: formatSalary(val) }))
    .filter(d => d.val > 0)
    .sort((a,b) => b.val - a.val)
    .slice(0, 20);

  // Guardamos el detalle calculado para que el modal lo pueda leer al hacer clic
  window._salaryTeamDetails = teamDetails;
  window._salarySelectedYearsLabel = isMovimientosMode
    ? 'Basado en los últimos movimientos registrados'
    : 'Temporadas: ' + selectedYears.map(y => `${y-1}-${y}`).join(', ');

  // Dropdown multi-selección de temporadas (2000-01 a 2029-30) + Últimos Movs.
  let seasonCheckboxes = '';
  for (let y = 2030; y >= 2000; y--) {
    const checked = selectedYears.includes(String(y)) || selectedYears.includes(y);
    seasonCheckboxes += `
      <label style="display:flex; align-items:center; gap:8px; padding:6px 10px; font-size:13px; cursor:pointer; border-radius:6px;" onmouseover="this.style.background='var(--bg-app)'" onmouseout="this.style.background='transparent'">
        <input type="checkbox" value="${y}" ${checked?'checked':''} onchange="toggleSalaryYear('${y}', this.checked)" style="cursor:pointer;">
        Temporada ${y-1}-${y}
      </label>`;
  }

  const movChecked = isMovimientosMode;
  const btnLabel = isMovimientosMode
    ? 'General: Últimos Movs.'
    : (selectedYears.length === 1 ? `Temporada ${selectedYears[0]-1}-${selectedYears[0]}` : `${selectedYears.length} temporadas seleccionadas`);

  let selectHtml = `
    <div style="position:relative; margin-left:auto;">
      <button id="salary-season-btn" onclick="toggleSalarySeasonDropdown(event)" type="button" style="height:32px; font-size:12px; padding:0 10px; border-radius:6px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-main); outline:none; cursor:pointer; display:flex; align-items:center; gap:6px;">
        ${btnLabel}
        <svg width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"></path></svg>
      </button>
      <div id="salary-season-dropdown" style="display:none; position:absolute; right:0; top:38px; z-index:50; background:var(--bg-card); border:1px solid var(--border); border-radius:8px; box-shadow:0 8px 24px rgba(0,0,0,0.15); width:230px; max-height:320px; overflow-y:auto; padding:6px;">
        <label style="display:flex; align-items:center; gap:8px; padding:6px 10px; font-size:13px; cursor:pointer; border-radius:6px; font-weight:600; border-bottom:1px solid var(--border); margin-bottom:4px;" onmouseover="this.style.background='var(--bg-app)'" onmouseout="this.style.background='transparent'">
          <input type="checkbox" value="movimientos" ${movChecked?'checked':''} onchange="toggleSalaryYear('movimientos', this.checked)" style="cursor:pointer;">
          General: Últimos Movs.
        </label>
        ${seasonCheckboxes}
      </div>
    </div>
  `;

  if (!data.length) {
    el.innerHTML = `<div class="chart-card">
      <div style="display:flex; align-items:center; margin-bottom:1.25rem;">
        <h4 style="margin:0;">Inversión salarial por equipo${getChartLigaLabel()}</h4>
        ${selectHtml}
      </div>
      <div class="empty">No hay salarios registrados para esta selección.</div>
    </div>`;
    return;
  }

 const escFor = s => s.replace(/'/g,"\\'");
  const chartHtml = buildVerticalBarChart(data, {
    // Mismo estilo de degradado que el resto de gráficos de "Análisis
    // detallado" (verde, a juego con el color que ya usa esta pestaña en el
    // resto de sus elementos — valor, total, Top Jugadores...). Antes esta
    // pestaña construía las barras a mano y no fijaba ningún degradado
    // propio, así que dependía de lo que hubiera por defecto en el CSS en
    // vez de tenerlo definido explícitamente aquí como las demás.
    fillColor: () => `var(--c-green)`,
    valColor: 'var(--c-green)',
    valBg: 'var(--c-green-bg)',
    display: d => d.display,
    onClick: d => `openSalaryDetail('${escFor(d.label)}')`,
    title: d => `Ver desglose de ${d.label}`
  });

  const totalSalary = data.reduce((s,d)=>s+d.val,0);
  el.innerHTML = `<div class="chart-card">
    <div style="display:flex; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:1.25rem;">
      <h4 style="margin:0; width:100%;">Inversión salarial${getChartLigaLabel()} <span style="font-size:13px;font-weight:400;color:var(--text-sub);margin-left:8px;">Total: ${formatSalary(totalSalary)}</span></h4>
      ${selectHtml}
    </div>
    ${chartHtml}
  </div>`;
}

// ── SELECTOR DE TEMPORADAS PARA TOP JUGADORES (idéntico al de Inversión salarial) ──
window.currentTopSalaryYears = window.currentTopSalaryYears || ['movimientos'];

function toggleTopSalaryYear(val, checked) {
  let cur = window.currentTopSalaryYears.slice();
  if (val === 'movimientos') {
    cur = checked ? ['movimientos'] : [];
  } else {
    cur = cur.filter(v => v !== 'movimientos'); // "Últimos Movs." es exclusivo
    if (checked) { if (!cur.includes(val)) cur.push(val); }
    else { cur = cur.filter(v => v !== val); }
  }
  if (cur.length === 0) cur = ['movimientos'];
  window.currentTopSalaryYears = cur;
  renderChartTopJugadores(document.getElementById('chart-container'));
}

function toggleTopSalarySeasonDropdown(ev) {
  ev.stopPropagation();
  const dd = document.getElementById('top-salary-season-dropdown');
  if (!dd) return;
  const isOpen = dd.style.display === 'block';
  dd.style.display = isOpen ? 'none' : 'block';
  if (!isOpen) {
    const closeOnce = (e) => {
      if (!dd.contains(e.target) && e.target.id !== 'top-salary-season-btn') {
        dd.style.display = 'none';
        document.removeEventListener('click', closeOnce);
      }
    };
    setTimeout(()=>document.addEventListener('click', closeOnce), 10);
  }
}

function renderChartTopJugadores(el) {
  if (!isPremiumUser()) { el.innerHTML = salaryGateHtml('El ranking de Top Jugadores por salario es solo para usuarios premium'); return; }
  const liga = document.getElementById('chart-liga') ? document.getElementById('chart-liga').value : '';
  const selectedYears = (window.currentTopSalaryYears && window.currentTopSalaryYears.length) ? window.currentTopSalaryYears : ['movimientos'];
  const isMovimientosMode = selectedYears.includes('movimientos');

  const entries = collectSalaryEntries(selectedYears, liga);

  // Nos quedamos con el salario más alto registrado por jugador dentro de la selección
  const byPlayer = {};
  entries.forEach(e => {
    const key = e.jugador.toLowerCase();
    if (!byPlayer[key] || e.val > byPlayer[key].val) {
      byPlayer[key] = { jugador: e.jugador, equipo: e.team, val: e.val, display: e.display, temporadaLabel: e.temporadaLabel };
    }
  });

  const data = Object.values(byPlayer).sort((a,b) => b.val - a.val).slice(0, 15);

  // Dropdown multi-selección de temporadas (2000-01 a 2029-30) + Últimos Movs.
  let seasonCheckboxes = '';
  for (let y = 2030; y >= 2000; y--) {
    const checked = selectedYears.includes(String(y)) || selectedYears.includes(y);
    seasonCheckboxes += `
      <label style="display:flex; align-items:center; gap:8px; padding:6px 10px; font-size:13px; cursor:pointer; border-radius:6px;" onmouseover="this.style.background='var(--bg-app)'" onmouseout="this.style.background='transparent'">
        <input type="checkbox" value="${y}" ${checked?'checked':''} onchange="toggleTopSalaryYear('${y}', this.checked)" style="cursor:pointer;">
        Temporada ${y-1}-${y}
      </label>`;
  }

  const movChecked = isMovimientosMode;
  const btnLabel = isMovimientosMode
    ? 'General: Últimos Movs.'
    : (selectedYears.length === 1 ? `Temporada ${selectedYears[0]-1}-${selectedYears[0]}` : `${selectedYears.length} temporadas seleccionadas`);

  const selectHtml = `
    <div style="position:relative; margin-left:auto;">
      <button id="top-salary-season-btn" onclick="toggleTopSalarySeasonDropdown(event)" type="button" style="height:32px; font-size:12px; padding:0 10px; border-radius:6px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-main); outline:none; cursor:pointer; display:flex; align-items:center; gap:6px;">
        ${btnLabel}
        <svg width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"></path></svg>
      </button>
      <div id="top-salary-season-dropdown" style="display:none; position:absolute; right:0; top:38px; z-index:50; background:var(--bg-card); border:1px solid var(--border); border-radius:8px; box-shadow:0 8px 24px rgba(0,0,0,0.15); width:230px; max-height:320px; overflow-y:auto; padding:6px;">
        <label style="display:flex; align-items:center; gap:8px; padding:6px 10px; font-size:13px; cursor:pointer; border-radius:6px; font-weight:600; border-bottom:1px solid var(--border); margin-bottom:4px;" onmouseover="this.style.background='var(--bg-app)'" onmouseout="this.style.background='transparent'">
          <input type="checkbox" value="movimientos" ${movChecked?'checked':''} onchange="toggleTopSalaryYear('movimientos', this.checked)" style="cursor:pointer;">
          General: Últimos Movs.
        </label>
        ${seasonCheckboxes}
      </div>
    </div>
  `;

  if (!data.length) {
    el.innerHTML = `<div class="chart-card">
      <div style="display:flex; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:1.25rem;">
        <h4 style="margin:0;">Jugadores mejor pagados${getChartLigaLabel()}</h4>
        ${selectHtml}
      </div>
      <div class="empty">No hay salarios registrados para esta selección.</div>
    </div>`;
    return;
  }

  const chartHtml = buildVerticalBarChart(data, {
    fillColor: () => `var(--c-green)`,
    valColor: 'var(--c-green)',
    valBg: 'var(--c-green-bg)',
    display: d => d.display,
    logo: d => teamLogoHtml(d.equipo, 'lg'),
    nameLabel: d => `<span class="v-bar-team-name" title="${d.jugador}">${d.jugador}</span>`,
    title: d => `${d.jugador} — ${d.display}${d.temporadaLabel ? ' · ' + d.temporadaLabel : ''}`,
    onClick: d => `showPlayerPage('${d.jugador.replace(/'/g,"\\'")}')`,
    badge: (d, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `<span style="color:var(--text-sub);font-size:11px;font-weight:700;">${i+1}</span>`;
      return `<div style="font-size:15px; line-height:1;">${medal}</div>`;
    }
  });

  el.innerHTML = `<div class="chart-card">
    <div style="display:flex; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:1.5rem;">
      <h4 style="margin:0; width:100%;">Ranking: Contratos más altos${getChartLigaLabel()}</h4>
      ${selectHtml}
    </div>
    ${chartHtml}
  </div>`;
}
  
// ── DETALLE DE MOVIMIENTOS POR EQUIPO (click en gráfico Actividad por equipo) ──
function openTeamMovsDetail(team) {
  const list = (window._actividadTeamDetails && window._actividadTeamDetails[team]) || [];
  const bcColors = { Alta:'var(--c-green)', Baja:'var(--c-red)', Renovación:'var(--c-blue)', Traspaso:'var(--c-purple)', 'Cesión':'var(--c-amber)' };
  const bcBg = { Alta:'var(--c-green-bg)', Baja:'var(--c-red-bg)', Renovación:'var(--c-blue-bg)', Traspaso:'var(--c-purple-bg)', 'Cesión':'var(--c-amber-bg)' };
  const bcEmoji = { Alta:'⬆', Baja:'⬇', Renovación:'🔄', Traspaso:'↔', 'Cesión':'🔁' };

  document.getElementById('tmd-team').innerHTML = `${teamLogoHtml(team, 'sm')} ${team}`;
  document.getElementById('tmd-count').textContent = list.length + (list.length === 1 ? ' movimiento' : ' movimientos');

  if (!list.length) {
    document.getElementById('tmd-rows').innerHTML = `<div class="empty" style="padding:1.5rem;">Sin movimientos registrados.</div>`;
  } else {
    document.getElementById('tmd-rows').innerHTML = list.map((m, i) => `
      <div style="display:flex; align-items:center; gap:10px; padding:10px 14px; ${i>0?'border-top:1px solid var(--border);':''}">
        <div style="width:26px; height:26px; border-radius:7px; display:flex; align-items:center; justify-content:center; flex-shrink:0; background:${bcBg[m.tipo]||'var(--c-gray-bg)'}; color:${bcColors[m.tipo]||'var(--c-gray)'};">${bcEmoji[m.tipo]||'•'}</div>
        <div style="flex:1; cursor:pointer;" onclick="closeModal('modal-team-movs-detail'); showPlayerPage('${m.jugador.replace(/'/g,"\\'")}')">
          <div style="font-weight:700; font-size:15px; color:var(--text-main);">${m.jugador}</div>
          <div style="font-size:11px; color:var(--text-sub);">${m.tipo}: ${m.origen} → ${m.destino} · ${m.fecha||'—'}${m.contrato && m.contrato!=='—' ? ' · '+m.contrato : ''}${m.salario ? ' · '+maskSalary(m.salario) : ''}</div>
        </div>
      </div>
    `).join('');
  }

  openModal('modal-team-movs-detail');
}

// ── DETALLE DE RUMORES POR EQUIPO (click en gráfico Rumores por equipo) ──
function openTeamRumorsDetail(team) {
  const list = (window._rumoresTeamDetails && window._rumoresTeamDetails[team]) || [];

  document.getElementById('trd-team').innerHTML = `${teamLogoHtml(team, 'sm')} ${team}`;
  document.getElementById('trd-count').textContent = list.length + (list.length === 1 ? ' rumor' : ' rumores');

  if (!list.length) {
    document.getElementById('trd-rows').innerHTML = `<div class="empty" style="padding:1.5rem;">Sin rumores registrados.</div>`;
  } else {
    document.getElementById('trd-rows').innerHTML = list.map((r, i) => `
      <div style="display:flex; align-items:center; gap:10px; padding:10px 14px; ${i>0?'border-top:1px solid var(--border);':''}">
        <div style="width:26px; height:26px; border-radius:7px; display:flex; align-items:center; justify-content:center; flex-shrink:0; background:var(--c-amber-bg); color:var(--c-amber);">💬</div>
        <div style="flex:1; cursor:pointer;" onclick="closeModal('modal-team-rumors-detail'); showPlayerPage('${r.jugador.replace(/'/g,"\\'")}')">
          <div style="font-weight:700; font-size:15px; color:var(--text-main);">${r.jugador}</div>
          <div style="font-size:11px; color:var(--text-sub);">${r.origen} → ${r.destino} · Fiabilidad: ${r.fiabilidad} · ${r.fecha||'—'}${r.fuente ? ' · '+r.fuente : ''}</div>
        </div>
      </div>
    `).join('');
  }

  openModal('modal-team-rumors-detail');
}

function openSalaryDetail(team) {
  const details = (window._salaryTeamDetails && window._salaryTeamDetails[team]) || [];
  const sorted = details.slice().sort((a,b) => b.val - a.val);
  const total = sorted.reduce((s,d)=>s+d.val,0);
  const formatSalary = n => {
    if (n >= 1_000_000) return (n/1_000_000).toFixed(1) + 'M';
    if (n >= 1_000) return Math.round(n/1_000) + 'K';
    return n.toString();
  };

  document.getElementById('sd-team').innerHTML = `${teamLogoHtml(team, 'sm')} ${team}`;
  document.getElementById('sd-total').textContent = 'Total: ' + formatSalary(total);
  document.getElementById('sd-seasons').textContent = window._salarySelectedYearsLabel || '';

  if (!sorted.length) {
    document.getElementById('sd-rows').innerHTML = `<div class="empty" style="padding:1.5rem;">No hay jugadores con salario registrado para esta selección.</div>`;
  } else {
    document.getElementById('sd-rows').innerHTML = sorted.map((d, i) => `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 14px; ${i>0?'border-top:1px solid var(--border);':''}">
        <div style="display:flex; flex-direction:column;">
          <span style="font-weight:600; color:var(--text-main); cursor:pointer;" onclick="closeModal('modal-salary-detail'); showPlayerPage('${d.jugador.replace(/'/g,"\\'")}')">${d.jugador}</span>
          <span style="font-size:11px; color:var(--text-sub);">${d.temporadaLabel}</span>
        </div>
        <span style="font-weight:700; color:var(--c-green); white-space:nowrap;">${d.salDisplay}</span>
      </div>
    `).join('');
  }

  openModal('modal-salary-detail');
}

// ── REEMPLAZAR delMov y delRumor con versión undo ─────────────
function delMov(id){ delMovWithUndo(id); }
function delRumor(id){ delRumorWithUndo(id); }


// ── AÑADIR EQUIPO NUEVO ────────────────────────────────────────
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

// ── EXPORTAR / IMPORTAR ────────────────────────────────────────
function exportData() {
  const data = {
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
    PLAYER_CAREER: JSON.parse(localStorage.getItem(CAREER_KEY) || '{}'),
    TROPHIES: JSON.parse(localStorage.getItem(TROPHIES_KEY) || '{}')
  };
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
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if (!data.rumors || !data.movements || !data.ROSTERS) {
        alert('El archivo no tiene el formato correcto.'); return;
      }
      if (!confirm('¿Importar estos datos? Se sobreescribirán los datos actuales.')) return;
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
      if (data.PLAYER_CAREER) localStorage.setItem(CAREER_KEY, JSON.stringify(data.PLAYER_CAREER));
      if (data.TROPHIES) localStorage.setItem(TROPHIES_KEY, JSON.stringify(data.TROPHIES));
      saveData();
      reconcileMovements();
      updateTeamLists();
      updateStats();
      renderRumores();
      renderMov();
      renderPlantillas();
      alert('Datos importados correctamente.');
    } catch(err) {
      alert('Error al leer el archivo JSON: ' + err.message);
    }
  };
  reader.readAsText(file);
  event.target.value = ''; // reset para poder volver a importar el mismo archivo
}

  function updatePlantillasCompSelect() {
  const sel = document.getElementById('fp-comp');
  if (!sel) return;
  const cur = sel.value; // Guardar la selección actual
  const allComps = getAllCompetitions(); // Coge las de defecto + las tuyas personalizadas
  
  sel.innerHTML = '<option value="">Todas las competiciones</option>' + 
                  allComps.map(c => `<option value="${c.key}">${c.label}</option>`).join('');
                  
  // Si la liga que tenías seleccionada sigue existiendo, la mantiene marcada
  if (Array.from(sel.options).some(o => o.value === cur)) {
    sel.value = cur;
  }
}

// ── DRAG-TO-SCROLL PARA GRÁFICOS VERTICALES (click y arrastrar con el ratón) ──
(function initVerticalChartDragScroll() {
  let isDown = false, activeEl = null, startX = 0, scrollStart = 0, moved = false, suppressClick = false;

  document.addEventListener('mousedown', (e) => {
    const wrap = e.target.closest('.vertical-chart-wrap');
    if (!wrap) return;
    if (wrap.scrollWidth <= wrap.clientWidth) return; // nada que arrastrar, deja pasar el click normal
    isDown = true;
    activeEl = wrap;
    moved = false;
    startX = e.pageX;
    scrollStart = wrap.scrollLeft;
  });

  document.addEventListener('mousemove', (e) => {
    if (!isDown || !activeEl) return;
    const dx = e.pageX - startX;
    if (Math.abs(dx) > 8) {
      if (!moved) activeEl.classList.add('dragging'); // solo al confirmar arrastre real (evita que un clic normal quede bloqueado por pointer-events:none)
      moved = true;
    }
    if (moved) e.preventDefault();
    activeEl.scrollLeft = scrollStart - dx;
  });

  function endDrag() {
    if (activeEl) {
      activeEl.classList.remove('dragging');
      if (moved) suppressClick = true;
    }
    isDown = false;
    activeEl = null;
  }
  document.addEventListener('mouseup', endDrag);
  document.addEventListener('mouseleave', endDrag);

  // Evita que soltar el ratón tras arrastrar dispare el click del elemento (abrir detalle, panel, etc.)
  document.addEventListener('click', (e) => {
    if (suppressClick && e.target.closest('.vertical-chart-wrap')) {
      e.preventDefault();
      e.stopPropagation();
      suppressClick = false;
    }
  }, true);
})();

// ── ADMIN: MANTENIMIENTO DE DATOS Y DUPLICADOS ────────────────────────────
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

// Aprovecha la función que ya tenías creada para forzar la sincronización masiva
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

// ════════════════════════════════════════════════════════════════
// FASE 1 — NAVEGACIÓN POR URLs ÚNICAS
// Cada jugador (#/jugador/<nombre>), equipo (#/equipo/<nombre>) y
// competición (#/competicion/<clave>) tiene su propia URL, compartible
// y compatible con el botón atrás/adelante del navegador. No sustituye
// las vistas existentes (paneles/pestañas): simplemente las hace
// direccionables por URL.
// ════════════════════════════════════════════════════════════════
let isRouting = false; // evita que el propio router dispare de nuevo cambios de URL

function findTabButton(labelLower) {
  return Array.from(document.querySelectorAll('.tab')).find(b => {
    const span = b.querySelector('span');
    const label = (span ? span.textContent : b.textContent).trim().toLowerCase();
    return label === labelLower;
  });
}

function onCompFilterChange(value) {
  if (isRouting) return;
  navPush(value ? { type: 'competicion', id: value } : null);
}

function parseRoute() {
  const raw = (location.hash || '').replace(/^#\/?/, '') || location.pathname.replace(/^\/+|\/+$/g, '');
  if (!raw) return null;
  const parts = raw.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  let id;
  try { id = decodeURIComponent(parts[1]); } catch (e) { id = parts[1]; }
  return { type: parts[0], id, season: /^\d{4}$/.test(parts[2] || "") ? Number(parts[2]) : null };
}

// ── PILA DE NAVEGACIÓN ────────────────────────────────────────────
// Cada "pantalla" (pestaña, liga+temporada, equipo, jugador, partido) es UNA
// entrada del historial del navegador, con su estado completo dentro
// ({tab, page:{type,id,season,origin}}). Así:
//  • "Volver"/✕/Escape y el atrás del navegador/móvil hacen exactamente lo
//    mismo: ir a la pantalla anterior REAL, con su pestaña y su temporada.
//  • Cerrar una ficha ya NO añade otra entrada nueva (antes se empujaba una
//    URL vacía al historial, y por eso el atrás te llevaba a sitios donde ya
//    habías estado o al inicio).
let _navIdx = 0;          // posición dentro de la navegación de esta sesión
let _navApplying = false; // true mientras restauramos una pantalla (no toca historial)

function navBasePath() { return "/" + location.search; }
function navPageUrl(page) {
  if (!page) return navBasePath();
  if (page.type === 'partido') return navBasePath() + '#partido-' + page.id;
  return ['jugador','equipo','liga'].includes(page.type) ? '/' + page.type + '/' + encodeURIComponent(page.id) + (page.season ? '/' + page.season : '') + location.search : navBasePath() + '#/' + page.type + '/' + encodeURIComponent(page.id);
}
// Añade una pantalla nueva al historial (si es distinta de la actual).
function navPush(page) {
  if (_navApplying || isRouting) return;
  const cur = history.state;
  const curOk = !!(cur && cur.nav);
  if (curOk && cur.tab === currentTab && JSON.stringify(cur.page || null) === JSON.stringify(page || null)) return;
  _navIdx = (curOk ? cur.idx : _navIdx) + 1;
  history.pushState({ nav: true, idx: _navIdx, tab: currentTab, page: page || null }, '', navPageUrl(page));
}
// Actualiza datos de la pantalla actual sin crear entrada (p.ej. cambiar de
// temporada dentro de una liga).
function navUpdatePage(patch) {
  const cur = history.state;
  if (_navApplying || !cur || !cur.nav || !cur.page) return;
  history.replaceState({ ...cur, page: { ...cur.page, ...patch } }, '', navPageUrl({ ...cur.page, ...patch }));
}
// La ficha se ha cerrado sin volver atrás (p.ej. al abrir el panel de
// edición): la entrada actual pasa a ser la pestaña "a secas".
function navDetachPage(type) {
  const cur = history.state;
  if (_navApplying || isRouting || !cur || !cur.nav || !cur.page || cur.page.type !== type) return;
  history.replaceState({ nav: true, idx: cur.idx, tab: currentTab, page: null }, '', navBasePath());
}
// Estado a partir de la URL (enlaces compartidos, recargas, entradas antiguas).
function navStateFromHash() {
  if(/^#partido-[^/]+$/.test(location.hash)) return {nav:true,idx:0,tab:'partidos',page:{type:'partido',id:location.hash.slice(9)}};
  const route = parseRoute();
  const known = route && ['jugador', 'equipo', 'liga', 'competicion'].includes(route.type);
  const page = known ? { type: route.type, id: route.id, season: route.season } : null;
  let tab = currentTab;
  if (page && page.type === 'liga') tab = 'ligas';
  if(page?.type==='partido') tab='partidos';
  if (page && page.type === 'competicion') tab = 'plantillas';
  return { nav: true, idx: 0, tab, page };
}
// Pinta la pantalla descrita por un estado (sin añadir nada al historial).
function navApply(st) {
  if (!st) return;
  const prevRouting = isRouting;
  _navApplying = true; isRouting = true;
  try {
    const page = st.page || null;
    const type = page && page.type;
    const tab = st.tab || 'inicio';
    if (tab !== currentTab) {
      const btn = document.querySelector('.tab[onclick*="setTab(\'' + tab + '\'"]');
      if (btn) setTab(tab, btn);
    }
    const hadDetail=!!document.querySelector('.pj-page.open');
    if (type !== 'jugador') closePlayerPage();
    if (type !== 'equipo') closeTeamPage();
    if (type !== 'liga') closeLigaPage();
    if (type !== 'partido') {
      const mm = document.getElementById('modal-match-stats');
      if (mm && mm.classList.contains('active')) closeModal('modal-match-stats', true);
    }
    const season = (page && typeof page.season === 'number') ? page.season : undefined;
    if (page && /[<>\u0000-\u001f"]/.test(page.id)) { renderInicio(); return; }
    if ((!page || type==='competicion') && hadDetail && tab===currentTab) {
      const btn=Array.from(document.querySelectorAll('.tab')).find(b=>b.getAttribute('onclick')?.includes("'"+tab+"'"));
      if(btn) setTab(tab,btn);
    }
    if (type === 'jugador') showPlayerPage(page.id);
    else if (type === 'equipo') showTeamPage(page.id, season, page.origin || undefined);
    else if (type === 'liga') openLigaPage(page.id, season);
    else if (type === 'competicion') {
      const compSel = document.getElementById('fp-comp');
      if (compSel) { compSel.value = page.id; renderPlantillas(); }
    } else if (type === 'partido') {
      if (_partidosCacheById[page.id]) viewMatchStats(page.id); else fetchMatchPage(page.id);
    }
  } finally {
    _navApplying = false; isRouting = prevRouting;
  }
}
// "Volver" / ✕ / Escape: exactamente lo mismo que el atrás del navegador.
function navBack() {
  const cur = history.state;
  if (cur && cur.nav && cur.idx > 0) { history.back(); return; }
  // Sin pantalla anterior dentro de la web (enlace directo o recarga): cerramos
  // la ficha y dejamos la pestaña actual como pantalla base.
  navApply({ tab: currentTab, page: null });
  history.replaceState({ nav: true, idx: 0, tab: currentTab, page: null }, '', navBasePath());
}

// Al cargar la página, si la URL ya apunta a una ficha (enlace compartido) o
// a una pestaña, se abre en cuanto los datos estén listos (ver
// maybeFirstFullRepaint).
function router() { navApply(navStateFromHash()); }

(function navInit() {
  const cur = history.state;
  const st = navStateFromHash();
  if (cur && cur.nav) st.idx = cur.idx || 0;
  history.replaceState(st, '', location.href);
  _navIdx = st.idx;
})();

window.addEventListener('popstate', (e) => {
  const st = (e.state && e.state.nav) ? e.state : navStateFromHash();
  _navIdx = st.idx || 0;
  navApply(st);
});

init();

// Al cargar, si la URL ya apunta a un jugador/equipo/competición (enlace
// compartido), la abrimos directamente en cuanto los datos estén listos:
// lo hace maybeFirstFullRepaint() tras el primer pintado con datos reales.

// ── RESINCRONIZAR NOMBRES EN PARTIDOS YA GUARDADOS ──────────────────────
// Cuando se renombra un equipo o un jugador, estas dos funciones "viajan"
// por los partidos ya importados en "partidos_recientes" (la vista rápida
// de Inicio) y actualizan el nombre ahí también, sin crear fichas
// duplicadas: el id del documento es determinista (equipos+fecha+
// temporada), así que si el nombre cambia, movemos el documento a su
// nuevo id en vez de dejarlo huérfano con el nombre antiguo.
async function syncTeamRenameInMatches(oldName, newName) {
  if (!isFirebaseInitialized || !db || !oldName || !newName || oldName === newName) return;
  try {
    const { collection, getDocs, doc, setDoc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const snap = await getDocs(collection(db, 'partidos_recientes'));
    for (const d of snap.docs) {
      const data = d.data();
      let changed = false;
      if (data.homeTeam === oldName) { data.homeTeam = newName; changed = true; }
      if (data.awayTeam === oldName) { data.awayTeam = newName; changed = true; }
      if (!changed) continue;
      const newId = buildMatchDocId(data.homeTeam, data.awayTeam, data.date, data.season);
      await setDoc(doc(db, 'partidos_recientes', newId), data);
      if (newId !== d.id) await deleteDoc(doc(db, 'partidos_recientes', d.id));
    }
  } catch (e) {
    console.error('No se pudo resincronizar el nombre del equipo en partidos:', e);
  }
}

async function syncPlayerRenameInMatches(oldName, newName) {
  if (!isFirebaseInitialized || !db || !oldName || !newName || oldName === newName) return;
  try {
    const { collection, getDocs, doc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const snap = await getDocs(collection(db, 'partidos_recientes'));
    for (const d of snap.docs) {
      const data = d.data();
      let changed = false;
      ['homePlayers', 'awayPlayers'].forEach(key => {
        (data[key] || []).forEach(p => { if (p.name === oldName) { p.name = newName; changed = true; } });
      });
      if (changed) await setDoc(doc(db, 'partidos_recientes', d.id), data);
    }
  } catch (e) {
    console.error('No se pudo resincronizar el nombre del jugador en partidos:', e);
  }
}

// Botón manual de Admin: repasa TODOS los partidos guardados (tanto el
// histórico completo de "resultados_historicos", que alimenta las
// estadísticas por jugador, como el índice rápido "partidos_recientes" de
// Inicio) y corrige cualquier nombre de equipo o jugador que ya no
// coincida con la base de datos actual — típicamente porque se renombró
// ANTES de que existiera esta sincronización automática, o porque el
// scraper trajo una variante que no se emparejó bien en su momento. Usa la
// misma lógica de coincidencia que la importación (alias exactos primero,
// similitud de texto después), así que nunca "inventa" una fusión que no
// esté razonablemente clara.
async function resyncMatchNamesWithDatabase() {
  if (!isAdmin() || !isFirebaseInitialized || !db) return;
  if (!confirm('Esto revisará todos los partidos guardados y actualizará los nombres de equipos/jugadores que ya no coincidan con tu base de datos actual (por ejemplo, tras un renombrado), sin crear duplicados. ¿Continuar?')) return;

  const btn = document.getElementById('admin-resync-matches-btn');
  const statusEl = document.getElementById('admin-resync-matches-status');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Resincronizando...'; }
  if (statusEl) statusEl.textContent = '';

  let fixedTeams = 0, fixedPlayers = 0, fixedDocs = 0;
  try {
    const { collection, getDocs, doc, setDoc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

    // 1) Fuente de verdad de las estadísticas por jugador.
    const rhSnap = await getDocs(collection(db, 'resultados_historicos'));
    for (const d of rhSnap.docs) {
      const data = d.data();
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
    const prSnap = await getDocs(collection(db, 'partidos_recientes'));
    for (const d of prSnap.docs) {
      const data = d.data();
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
        await setDoc(doc(db, 'partidos_recientes', newId), data);
        if (newId !== d.id) await deleteDoc(doc(db, 'partidos_recientes', d.id));
      }
    }

    const msg = `Resincronizado: ${fixedDocs} partido(s) con cambios, ${fixedTeams} nombre(s) de equipo y ${fixedPlayers} de jugador actualizados.`;
    if (statusEl) statusEl.textContent = msg;
    showToast('✅ Nombres de partidos resincronizados');
    loadLatestMatches();
  } catch (e) {
    console.error(e);
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--c-red);">Error: ${e.message}</span>`;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🔄 Resincronizar nombres en partidos y stats'; }
  }
}

// ── CORREGIR "PUNTOS" DE TODOS LOS PARTIDOS YA GUARDADOS ────────────────
// Bug histórico de extracción: en algunas actas (sobre todo formato FIBA,
// donde "+/-", "EF" y "PTS" van pegados al final de la fila) Gemini guardó
// en "pts" el valor de la valoración/eficiencia en vez de los puntos reales.
// Recalculamos "pts" a partir de los tiros de ESE MISMO jugador en ESE
// MISMO partido (2×t2c + 3×t3c + tlc), que es el único dato fiable
// disponible sin volver a subir el acta. Si un jugador no tiene ningún
// tiro registrado (todo null), no se puede recalcular nada con garantías
// y se deja su "pts" tal cual estaba.
//
// ALCANCE DELIBERADAMENTE LIMITADO: esto solo reescribe el campo "pts"
// dentro del propio documento del partido (tanto en "resultados_historicos"
// como en "partidos_recientes"). NO toca el nombre del jugador, NI ningún
// otro campo del partido (minutos, rebotes, asistencias, valoración...),
// NI la ficha/estadísticas de carrera del jugador en "jugadores_stats" —
// esa colección no se regenera aquí a propósito, para no arrastrar el
// cambio más allá del dato puntual que se está corrigiendo.
function recomputePlayerPoints(p) {
  if (!p || p.dnp) return false;
  if (p.t2c == null && p.t3c == null && p.tlc == null) return false; // sin tiros guardados: no tocar
  const newPts = (p.t2c || 0) * 2 + (p.t3c || 0) * 3 + (p.tlc || 0);
  if (p.pts === newPts) return false; // ya estaba bien
  p.pts = newPts;
  return true;
}

// Botón manual de Admin: recorre TODOS los partidos guardados (tanto
// "resultados_historicos" como el índice rápido "partidos_recientes" de
// Inicio) y recalcula el campo "pts" de cada jugador con el criterio de
// arriba. No modifica nombres, no modifica ningún otro campo del partido,
// y no toca la ficha/estadísticas agregadas del jugador.
async function fixMatchPointsInDatabase() {
  if (!isAdmin() || !isFirebaseInitialized || !db) return;
  if (!confirm('Esto recorrerá TODOS los partidos guardados y recalculará los puntos ("PTS") de cada jugador a partir de sus propios tiros ya registrados en ese partido (2 puntos, 3 puntos y tiros libres), por si alguna acta antigua guardó ahí la valoración/eficiencia por error.\n\nSolo se toca el campo "PTS" de cada partido. NO se modifican nombres de jugadores, ni minutos, rebotes, asistencias, valoración u otros campos, ni la ficha/estadísticas de carrera del jugador.\n\n¿Continuar?')) return;

  const btn = document.getElementById('admin-fix-points-btn');
  const statusEl = document.getElementById('admin-fix-points-status');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Corrigiendo puntos...'; }
  if (statusEl) statusEl.textContent = '';

  let fixedPlayers = 0, fixedDocs = 0;
  try {
    const { collection, getDocs, doc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

    // 1) Histórico completo de partidos (no se toca jugadores_stats aquí).
    const rhSnap = await getDocs(collection(db, 'resultados_historicos'));
    for (const d of rhSnap.docs) {
      const data = d.data();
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
    const prSnap = await getDocs(collection(db, 'partidos_recientes'));
    for (const d of prSnap.docs) {
      const data = d.data();
      let changed = false;
      (data.homePlayers || []).forEach(p => { if (recomputePlayerPoints(p)) { changed = true; fixedPlayers++; } });
      (data.awayPlayers || []).forEach(p => { if (recomputePlayerPoints(p)) { changed = true; fixedPlayers++; } });
      if (changed) {
        await setDoc(doc(db, 'partidos_recientes', d.id), { homePlayers: data.homePlayers, awayPlayers: data.awayPlayers }, { merge: true });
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
    loadLatestMatches();
  } catch (e) {
    console.error(e);
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--c-red);">Error: ${e.message}</span>`;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🎯 Corregir puntos en todos los partidos'; }
  }
}

// FUNCIONES DE MATCHING PARA EVITAR DUPLICADOS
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

// Lista plana (sin duplicados) de todos los nombres de jugadores que ya
// tenemos en ROSTERS, a través de todos los equipos. Se la pasamos a Gemini
// como referencia obligatoria para que devuelva ya el nombre canónico exacto
// (mismos acentos y grafía) aunque el acta traiga abreviaturas, el orden
// invertido o erratas de OCR — antes incluso de que entre en juego el
// matching por similitud (matchPlayerName) que actúa como red de seguridad.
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

// PROCESAMIENTO DEL ARCHIVO
async function importBoxscoreFromPhoto(file) {
  const wrap = document.getElementById('boxscore-review');
  if (wrap) { wrap.style.display = ''; wrap.innerHTML = '<p style="font-size:12px; color:var(--text-sub);">🔎 Analizando acta con IA (si el modelo está saturado reintenta solo, puede tardar hasta ~15s)...</p>'; }

  const base64 = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result.split(',')[1]);
    r.onerror = rej; r.readAsDataURL(file);
  });

  // Llamada al backend que acabamos de crear
  const response = await fetch('/api/extract-boxscore', {
    method: 'POST', 
    headers: await adminAuthHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify({ base64, mediaType: file.type, knownPlayers: getKnownPlayerNames() })
  });
  
  const extracted = await response.json();
  if (extracted.error) {
    if (wrap) wrap.innerHTML = `<p style="color:var(--c-red); font-size:12px;">Error leyendo la imagen: ${extracted.error}</p>`;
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

// Conector del <input id="boxscoreInput"> del panel admin (faltaba: el
// onchange del HTML llamaba a esta función pero no existía).
function handleBoxscoreUpload() {
  const input = document.getElementById('boxscoreInput');
  const file = input && input.files[0];
  if (file) importBoxscoreFromPhoto(file);
  if (input) input.value = '';
}

// Estado en memoria del acta que se está revisando (se vuelca a Firestore
// solo cuando el admin pulsa "Confirmar e importar").
let _boxscoreReviewState = null;

// Si el admin corrige a mano el equipo (Local/Visitante) porque el
// auto-match falló, hay que re-emparejar los nombres de esa columna contra
// LA PLANTILLA DEL NUEVO EQUIPO (si no, seguiría comparando contra el
// roster equivocado).
function _bxrOnTeamChange(side) {
  const sel = document.getElementById(`bxr-${side}-team`);
  const teamName = sel.value;
  const players = side === 'home' ? _boxscoreReviewState.homePlayers : _boxscoreReviewState.awayPlayers;
  players.forEach(p => {
    const m = matchPlayerName(p._raw || p.name, teamName);
    p.name = m.name; p.unmatched = m.unmatched; p.confidence = m.confidence;
  });
  if (side === 'home') _boxscoreReviewState.home = { name: teamName };
  else _boxscoreReviewState.away = { name: teamName };
  _boxscoreReviewState.flagged = [..._boxscoreReviewState.homePlayers, ..._boxscoreReviewState.awayPlayers].filter(p => p.unmatched);
  renderBoxscoreReview(_boxscoreReviewState);
}

// Etiqueta de temporada "2025-26" por defecto para el importador de actas:
// usamos la misma convención que el resto de la app (temporada que EMPIEZA
// en verano), para que un partido "oficial" quede en la temporada correcta
// y aparezca automáticamente en la ficha de Liga.
function defaultSeasonLabel() {
  const now = new Date();
  const endYear = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
  return seasonEndYearToLabel(endYear);
}

// Al cambiar "Amistoso" ⇄ "Competición Oficial" solo mostramos/ocultamos el
// selector de competición (sin volver a pintar todo el panel), para no
// perder marcador/fecha/nombres que el admin ya haya corregido a mano.
function _bxrOnKindChange() {
  const kindSel = document.getElementById('bxr-match-kind');
  const kind = kindSel ? kindSel.value : 'amistoso';
  const compWrap = document.getElementById('bxr-competition-wrap');
  if (compWrap) compWrap.style.display = kind === 'oficial' ? '' : 'none';
  if (_boxscoreReviewState) _boxscoreReviewState.matchKind = kind;
}

function renderBoxscoreReview(state) {
  // Conserva la selección de tipo/competición/temporada si ya se había
  // elegido en un render anterior de este mismo acta (p.ej. al corregir el
  // equipo local/visitante, que vuelve a llamar a esta función).
  state.matchKind = state.matchKind || 'amistoso';
  state.season = state.season || defaultSeasonLabel();
  _boxscoreReviewState = state;
  const wrap = document.getElementById('boxscore-review');
  if (!wrap) { console.error('Falta <div id="boxscore-review"> en index.html'); return; }
  wrap.style.display = '';

  const allTeams = getAllTeams();
  const compOptions = getAllCompetitions().map(c =>
    `<option value="${c.key}" ${c.key === state.competition ? 'selected' : ''}>${c.label}</option>`
  ).join('');
  const matchKindHtml = `
    <div style="display:flex; gap:16px; flex-wrap:wrap; align-items:center; margin-bottom:10px;">
      <label>Tipo de partido
        <select id="bxr-match-kind" onchange="_bxrOnKindChange()">
          <option value="amistoso" ${state.matchKind === 'amistoso' ? 'selected' : ''}>Amistoso / Pretemporada</option>
          <option value="oficial" ${state.matchKind === 'oficial' ? 'selected' : ''}>Competición Oficial</option>
        </select>
      </label>
      <label id="bxr-competition-wrap" style="${state.matchKind === 'oficial' ? '' : 'display:none;'}">Competición
        <select id="bxr-competition">${compOptions}</select>
      </label>
      <label>Temporada <input type="text" id="bxr-season" value="${state.season}" style="width:90px;" placeholder="2025-26"></label>
    </div>`;
  const teamSelect = (side, team) => {
    const opts = allTeams.map(t => `<option value="${t.replace(/"/g,'&quot;')}" ${t === team.name ? 'selected' : ''}>${t}</option>`).join('');
    const extra = allTeams.includes(team.name) ? '' : `<option value="${team.name.replace(/"/g,'&quot;')}" selected>${team.name} (sin confirmar)</option>`;
    return `<select id="bxr-${side}-team" onchange="_bxrOnTeamChange('${side}')" style="max-width:220px;">${extra}${opts}</select>`;
  };

  const playerRow = (p, side, i) => `
    <div style="display:flex; gap:8px; align-items:center; padding:4px 6px; border-radius:6px; ${p.unmatched ? 'background:var(--c-amber-bg);' : ''}">
      <input type="text" value="${(p.name || '').replace(/"/g,'&quot;')}" data-side="${side}" data-i="${i}" class="bxr-name-input" style="flex:1; min-width:140px;">
      <span style="font-size:11px; color:var(--text-sub); width:100px; white-space:nowrap;">${p.unmatched ? '⚠️ sin match' : `✓ ${Math.round((p.confidence||0)*100)}%`}${p.dnp ? ' · DNP' : ''}</span>
      <span style="font-size:11px; color:var(--text-sub); width:170px; white-space:nowrap;">PTS ${p.pts ?? '-'} · REB ${p.reb ?? '-'} · AST ${p.ast ?? '-'} · VAL ${p.val ?? '-'}</span>
      <span style="font-size:11px; color:var(--text-sub); width:70px; white-space:nowrap;">FC ${p.pf ?? '-'} · FR ${p.fr ?? '-'}</span>
    </div>`;

  wrap.innerHTML = `
    ${matchKindHtml}
    <div style="display:flex; gap:16px; flex-wrap:wrap; align-items:center; margin-bottom:10px;">
      <label>Local ${teamSelect('home', state.home)}</label>
      <input type="number" id="bxr-home-score" value="${state.extracted.homeScore ?? ''}" style="width:60px;" title="Marcador local">
      <span>—</span>
      <input type="number" id="bxr-away-score" value="${state.extracted.awayScore ?? ''}" style="width:60px;" title="Marcador visitante">
      <label>Visitante ${teamSelect('away', state.away)}</label>
      <label>Fecha <input type="date" id="bxr-date" value="${state.extracted.date || ''}"></label>
      <label>Hora <input type="time" id="bxr-hora" value="${state.extracted.hora || ''}" style="width:100px;" title="Hora del partido (opcional)"></label>
      <label>Pabellón <input type="text" id="bxr-sede" value="${state.extracted.sede || ''}" placeholder="(vacío = el del local)" style="width:180px;" title="Solo si es distinto al del equipo local (p.ej. sede neutral)"></label>
    </div>
    ${state.flagged.length ? `<p style="color:var(--c-amber); font-size:12px; margin:0 0 8px;">⚠️ ${state.flagged.length} jugador(es) sin coincidencia clara en la plantilla — corrige el nombre a mano (fila en ámbar) antes de importar, o el jugador se creará como ficha nueva sin vincular.</p>` : ''}
    <div style="font-weight:600; margin-bottom:4px;">${state.home.name}</div>
    <div style="display:flex; flex-direction:column; gap:2px; margin-bottom:10px;">${state.homePlayers.map((p,i)=>playerRow(p,'home',i)).join('')}</div>
    <div style="font-weight:600; margin-bottom:4px;">${state.away.name}</div>
    <div style="display:flex; flex-direction:column; gap:2px;">${state.awayPlayers.map((p,i)=>playerRow(p,'away',i)).join('')}</div>
    <div style="margin-top:14px; display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
      <button class="pp-career-save" onclick="confirmBoxscoreImport()">✅ Confirmar e importar</button>
      <button id="bxr-regenerate-btn" class="btn-secondary" onclick="regenerateBoxscoreAnalysis()" title="Vuelve a analizar la misma imagen con la IA y actualiza minutos, puntos, tiros, rebotes, asistencias, pérdidas, robos, tapones, faltas y valoración de cada jugador. Los nombres que ves aquí (ya revisados/corregidos) NO se tocan.">
        🔄 Regenerar análisis IA (mantiene nombres)
      </button>
      <button class="btn-secondary" onclick="document.getElementById('boxscore-review').style.display='none'; _boxscoreReviewState=null;">Cancelar</button>
      <span id="boxscore-review-status" style="font-size:12px;"></span>
    </div>`;
}

// ── REGENERAR ANÁLISIS IA (mismo botón que pediste: recalcula TODAS las
// estadísticas, deja el nombre de cada jugador tal cual está en pantalla) ──
// Vuelve a llamar al backend de extracción con la MISMA imagen que ya se
// subió (guardada en _boxscoreReviewState._base64), y para cada jugador que
// ya se ve en la tabla de revisión, sustituye TODOS sus campos numéricos
// (min, pts, tiros, rebotes, asistencias, pérdidas, robos, tapones, faltas,
// valoración, dnp) por lo que devuelva esta nueva pasada — pero conserva
// intacto el "name" que ya está en pantalla (que puede llevar correcciones
// manuales del admin, o el emparejamiento con la base de datos ya resuelto).
//
// Como Gemini no promete devolver los jugadores siempre en el mismo orden
// ni con el mismo texto exacto, el emparejamiento entre "jugador ya en
// pantalla" y "jugador de la nueva pasada" se hace por similitud contra el
// nombre CRUDO tal cual salió del acta la primera vez (p._raw), que es más
// estable que comparar contra el nombre ya corregido a mano. Si un jugador
// de pantalla no encuentra pareja razonable en la nueva pasada, se deja tal
// cual estaba (no se borra ni se vacía).
const BXR_STAT_KEYS = ['min','pts','t2c','t2i','t3c','t3i','tlc','tli','rebO','rebD','reb','ast','per','rob','tap','pf','fr','val','dnp'];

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

  const btn = document.getElementById('bxr-regenerate-btn');
  const statusEl = document.getElementById('boxscore-review-status');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Regenerando estadísticas...'; }
  if (statusEl) statusEl.textContent = '';

  try {
    const response = await fetch('/api/extract-boxscore', {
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

// Guarda el acta revisada/corregida en Firestore. Acumula sobre el
// documento "Amistosos" ya existente (en vez de sobrescribirlo) y luego
// recalcula TODOS los partidos acumulados con extractAndUploadPlayerStats,
// para no perder amistosos importados en sesiones anteriores.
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
    const { doc, getDoc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const snap = await getDoc(doc(db, "resultados_historicos", docId));
    const existing = snap.exists() ? snap.data() : { season, competition: comp, rounds: [{ round: matchKind === 'oficial' ? 'Jornada' : 'Pretemporada', matches: [] }] };
    if (!Array.isArray(existing.rounds) || !existing.rounds.length) existing.rounds = [{ round: matchKind === 'oficial' ? 'Jornada' : 'Pretemporada', matches: [] }];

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
    loadLatestMatches();
    if (_allPartidosCache) loadAllPartidosIfNeeded(true); // refresca el listado completo de Partidos si ya se había abierto

    showToast(matchKind === 'oficial' ? 'Partido oficial importado correctamente' : 'Amistoso importado correctamente');
    document.getElementById('boxscore-review').style.display = 'none';
    _boxscoreReviewState = null;
  } catch (e) {
    console.error(e);
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--c-red);">Error: ${e.message}</span>`;
  }
}

// ── ÍNDICE DE "ÚLTIMOS PARTIDOS" (colección plana, rápida de leer en
// Inicio, separada de resultados_historicos que está organizada por
// competición+temporada y no es práctica de consultar "los 5 más
// recientes de todos lados" sin leer muchos documentos). ──
function _slugifyForMatchId(s) {
  return normalizeForMatch(s).replace(/\s+/g, '-') || 'x';
}
// Id determinista: mismo partido (equipos+fecha+temporada) siempre cae en
// el mismo documento, así reimportar una foto o corregir datos actualiza
// la ficha existente en vez de crear una tarjeta duplicada en Inicio.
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

// Caché en memoria de partidos ya cargados desde Firestore (índice
// "partidos_recientes"), por id — la comparten el widget de Inicio (últimos
// 5), la sección completa de Partidos y el modal de detalle, para no tener
// que volver a pedir el documento a Firestore solo para abrir sus stats.
let _partidosCacheById = {};

// Estado del modal de detalle de partido (ver viewMatchStats más abajo):
// qué partido está abierto y si está en modo edición de estadísticas.
let _mmsCurrentMatchId = null;
let _mmsEditMode = false;

// Devuelve el pabellón donde se juega un partido: usa la sede propia del
// partido si se indicó explícitamente (útil para sedes neutrales, como una
// Final Four), y si no, el pabellón habitual del equipo local.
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

// Solo isAdmin() ve el botón de editar (misma regla que el de eliminar, ver
// arriba): abre el modal con los datos del partido ya cargados y, al
// guardar, hace setDoc (merge) sobre el mismo documento de
// "partidos_recientes" — así conserva homePlayers/awayPlayers (el acta
// detallada) tal cual estaban, aunque el formulario solo edite los datos
// básicos del partido (equipos, marcador, fecha, competición...).
let _editingMatchId = null;

function onEmTipoChange() {
  const tipo = document.getElementById('em-tipo').value;
  document.getElementById('em-comp-wrap').style.display = tipo === 'oficial' ? '' : 'none';
}

function openEditMatchModal(matchId) {
  if (!isAdmin()) return;
  const m = _partidosCacheById[matchId];
  if (!m) return;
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

// Solo isAdmin() ve este botón: la propia clase "card-action-btn" ya está
// oculta globalmente para quien no sea admin (ver body:not(.admin-mode) en
// style.css), igual que los botones de editar/borrar de Rumores y Mercado.
async function deleteMatch(matchId) {
  if (!isAdmin() || !isFirebaseInitialized || !db) return;
  const m = _partidosCacheById[matchId];
  const label = m ? `${m.homeTeam} ${m.homeScore ?? '-'} - ${m.awayScore ?? '-'} ${m.awayTeam} (${formatDisplayDate(m.date)})` : matchId;
  if (!confirm(`¿Eliminar el partido "${label}"?\n\nEsto solo borra su ficha del listado de Partidos (el acta con las estadísticas detalladas, si se importó, no se toca). Esta acción no se puede deshacer.`)) return;
  try {
    const { doc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    await deleteDoc(doc(db, 'partidos_recientes', matchId));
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

// Barra "PARTIDOS RECIENTES" en Inicio: mismo estilo de carrusel animado que
// "ÚLTIMA HORA EUROLIGA" (Fichajes Estrella), pero con los últimos partidos
// importados, y colocada por encima de esa barra.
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

// ── SECCIÓN "PARTIDOS" (listado completo, con filtros) ──────────────────
// A diferencia del widget de Inicio (solo los 5 últimos), aquí cargamos
// todo el índice "partidos_recientes" una vez y filtramos/ordenamos en
// memoria — igual que Rumores o Movimientos — para que buscar por equipo,
// competición o día sea instantáneo sin volver a pedir nada a Firestore.
let _allPartidosCache = null; // null = todavía no se ha cargado
window.partidosLimit = 20; // Límite inicial de paginación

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

// Si el hash cambia (botón Atrás del navegador/móvil) y ya no apunta a un
// partido, cerramos la vista a pantalla completa sin volver a tocar el hash
// (closeModal ya no necesita limpiarlo: el propio cambio de hash es lo que
// dispara este cierre).
// Cerrar la vista a pantalla completa del partido con Escape (igual que el
// resto de paneles/páginas dedicadas de la app).
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const modal = document.getElementById('modal-match-stats');
  if (modal && modal.classList.contains('active')) closeModal('modal-match-stats');
});

window.addEventListener('hashchange', () => {
  const modal = document.getElementById('modal-match-stats');
  if (modal && modal.classList.contains('active') && !window.location.hash.startsWith('#partido-')) {
    closeModal('modal-match-stats');
  }
});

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

// Columnas de la tabla del acta en modo LECTURA: {key, label, tipo}. "tipo:
// 'shot'" junta dos campos (convertidos/intentados) en una sola celda "C/I".
// Solo se muestran las columnas que realmente tengan algún dato en ESTE
// partido (el scraper no siempre saca tiros/rebotes O-D si el acta no los
// trae), igual que ya hace la tabla de estadísticas de temporada del jugador.
const MMS_VIEW_COLS = [
  { label: 'MIN', tipo: 'num', key: 'min' },
  { label: 'PTS', tipo: 'num', key: 'pts', destacar: true },
  { label: 'TC', tipo: 'tc' },
  { label: 'T2', tipo: 'shot', c: 't2c', i: 't2i' },
  { label: 'T3', tipo: 'shot', c: 't3c', i: 't3i' },
  { label: 'TL', tipo: 'shot', c: 'tlc', i: 'tli' },
  { label: 'REB', tipo: 'reb' },
  { label: 'AST', tipo: 'num', key: 'ast' },
  { label: 'PER', tipo: 'num', key: 'per' },
  { label: 'ROB', tipo: 'num', key: 'rob' },
  { label: 'TAP', tipo: 'num', key: 'tap' },
  { label: 'FC', tipo: 'num', key: 'pf' },
  { label: 'FR', tipo: 'num', key: 'fr' },
  { label: 'VAL', tipo: 'val', key: 'val', destacar: true },
];

// "C/I (pct%)" para una celda de tiro, con el porcentaje siempre visible.
function formatShotCell(c, i) {
  c = c || 0; i = i || 0;
  if (i === 0) return `${c}/${i} <span class="stat-pct muted">(0.0%)</span>`;
  return `${c}/${i} <span class="stat-pct">(${((c / i) * 100).toFixed(1)}%)</span>`;
}

// Aproximación del PIR/Valoración oficial cuando el acta no trae la
// columna de valoración: puntos + rebotes + asistencias + robos + tapones
// a favor + faltas recibidas, menos tiros fallados (T2+T3+TL), pérdidas y
// faltas cometidas. Esta hoja de estadísticas no siempre registra tapones
// en contra, así que sigue siendo una aproximación (no el PIR exacto de la
// FEB/Euroliga) salvo que falten justo esos tapones en contra, en cuyo
// caso ya coincide.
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

// Mismas claves que MMS_VIEW_COLS pero "aplanadas" (sin pares C/I ni REB
// combinado) — son las columnas que se editan una a una en modo edición.
const MMS_EDIT_COLS = [
  { key: 'min', label: 'MIN' },
  { key: 'pts', label: 'PTS' },
  { key: 't2c', label: 'T2 C' }, { key: 't2i', label: 'T2 I' },
  { key: 't3c', label: 'T3 C' }, { key: 't3i', label: 'T3 I' },
  { key: 'tlc', label: 'TL C' }, { key: 'tli', label: 'TL I' },
  { key: 'rebO', label: 'REB-O' }, { key: 'rebD', label: 'REB-D' },
  { key: 'ast', label: 'AST' }, { key: 'per', label: 'PER' },
  { key: 'rob', label: 'ROB' }, { key: 'tap', label: 'TAP' },
  { key: 'pf', label: 'FC' }, { key: 'fr', label: 'FR' },
  { key: 'val', label: 'VAL' },
];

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

// Alterna qué tabla(s) se ven dentro de mms-body: solo local, solo
// visitante, o ambas a la vez (como antes de añadir las pestañas).
let _mmsCurrentTab = 'ambos';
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

// ── Tabla en modo LECTURA: solo columnas con datos, nombre clickable para
// ir directamente a la ficha del jugador. ──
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

// ── Tabla en modo EDICIÓN (solo admin): todas las columnas siempre
// visibles como inputs (para poder rellenar datos que faltaban), con fila
// para añadir/quitar jugadores. El guardado (saveBoxscoreEdit) lee estos
// inputs directamente del DOM, así que no hace falta mantener un estado
// aparte sincronizado. ──
function editableTeamTable(teamName, players, side) {
  const rows = (players || []).map(p => bxeRowHtml(side, p)).join('');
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

function bxeRowHtml(side, p) {
  p = p || {};
  const safeName = (p.name || '').replace(/"/g, '&quot;');
  return `<tr class="bxe-row" data-side="${side}">
    <td class="col-name"><input type="text" class="bxe-input bxe-name-input" value="${safeName}" placeholder="Nombre del jugador"></td>
    <td><input type="checkbox" class="bxe-dnp" ${p.dnp ? 'checked' : ''}></td>
    ${MMS_EDIT_COLS.map(c => `<td><input type="number" class="bxe-input" data-key="${c.key}" value="${p[c.key] ?? ''}"></td>`).join('')}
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

// Entra/sale del modo edición del acta. Al salir sin guardar (cancelar) se
// descarta cualquier cambio hecho en los inputs, porque se vuelve a pintar
// la tabla desde _partidosCacheById (los datos tal y como estaban en el
// último guardado real).
function toggleBoxscoreEditMode(forceOn) {
  if (!isAdmin()) return;
  _mmsEditMode = typeof forceOn === 'boolean' ? forceOn : !_mmsEditMode;
  renderMatchStatsBody();
}

async function saveBoxscoreEdit() {
  if (!isAdmin() || !_mmsCurrentMatchId) return;
  const readSide = (side) => {
    const rows = Array.from(document.querySelectorAll(`.bxe-row[data-side="${side}"]`));
    return rows.map(row => {
      const name = row.querySelector('.bxe-name-input').value.trim();
      const dnp = row.querySelector('.bxe-dnp').checked;
      const p = { name, dnp };
      row.querySelectorAll('.bxe-input[data-key]').forEach(inp => {
        const v = inp.value;
        p[inp.dataset.key] = v === '' ? null : Number(v);
      });
      // Total de rebotes derivado de O+D si se rellenó alguno de los dos.
      if (p.rebO != null || p.rebD != null) p.reb = (p.rebO || 0) + (p.rebD || 0);
      return sanitizePlayerStatFields(p);
    }).filter(p => p.name); // descarta filas sin nombre (fila vacía sin usar)
  };

  const homePlayers = readSide('home');
  const awayPlayers = readSide('away');

  try {
    const { doc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    await setDoc(doc(db, 'partidos_recientes', _mmsCurrentMatchId), {
      homePlayers, awayPlayers, updatedAt: new Date().toISOString()
    }, { merge: true });

    _partidosCacheById[_mmsCurrentMatchId] = { ..._partidosCacheById[_mmsCurrentMatchId], homePlayers, awayPlayers };
    if (_allPartidosCache) {
      const idx = _allPartidosCache.findIndex(x => x.id === _mmsCurrentMatchId);
      if (idx !== -1) _allPartidosCache[idx] = { ..._allPartidosCache[idx], homePlayers, awayPlayers };
    }

    toggleBoxscoreEditMode(false);
    showToast('✅ Estadísticas guardadas');
  } catch (e) {
    console.error('No se pudieron guardar las estadísticas del partido:', e);
    showToast('❌ No se pudieron guardar las estadísticas');
  }
}
