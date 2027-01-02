// Basket Radar · Carga por sección. Cada archivo se pide una sola vez por página.
const featureTasks=new Map(), readyFeatures=new Set();
// Pausa compartida entre pestañas tras una limitación de Firestore.
// Solo se guarda el instante de reintento; jamás identidad, tokens o permisos.
const RADAR_FIRESTORE_WAIT_KEY='em_firestore_wait_until_v26';
let radarFsLocalUntil=0;
function radarFsUntil(){
  let stored=0;try{stored=Number(localStorage.getItem(RADAR_FIRESTORE_WAIT_KEY))||0;}catch{}
  return Math.max(radarFsLocalUntil,Math.min(stored,Date.now()+86400000));
}
function radarFsPaused(){return radarFsUntil()>Date.now();}
function radarFsWaitMessage(){
  const mins=Math.max(1,Math.ceil((radarFsUntil()-Date.now())/60000));
  return 'Firestore está limitando solicitudes (429). Espera '+mins+' min antes de intentar otra vez. Si se agotó la cuota diaria, revisa Firebase → Uso.';
}
function radarIsQuotaError(error){
  return error?.code==='radar-fs-paused'||error?.code==='firestore-rate-limit'||error?.status===429||
    /resource[-_ ]exhausted|quota exceeded|Firestore respondió 429|Firestore está limitando|HTTP 429/i.test(String(error?.code||'')+' '+String(error?.message||''));
}
function radarFsWaitError(){
  return Object.assign(new Error(radarFsWaitMessage()),{code:'radar-fs-paused',status:429});
}
function radarNoteFsQuota(seconds=300){
  const duration=Number.isFinite(Number(seconds))&&Number(seconds)>0?Math.min(86400,Math.max(60,Number(seconds))):300;
  radarFsLocalUntil=Math.max(radarFsUntil(),Date.now()+duration*1000);
  try{localStorage.setItem(RADAR_FIRESTORE_WAIT_KEY,String(radarFsLocalUntil));}catch{}
  return radarFsWaitError();
}
function radarRequireFirestore(){if(radarFsPaused())throw radarFsWaitError();}
function radarReportFsError(e){
  if(e?.code==='radar-fs-paused')return e;
  return radarIsQuotaError(e)?radarNoteFsQuota():e;
}
// Medición local orientativa, sin escrituras de telemetría ni lecturas adicionales.
const radarSessionReads=new Map();
function radarCountRead(result,label){
 try{
   if(!result||result.metadata?.fromCache||result.metadata?.hasPendingWrites)return;
   const path=result.ref?.path||result.docs?.[0]?.ref?.path||'';
   const section=label||(path.includes('/el_imports/')?'Importador':({
      mercado:'Mercado',partidos_recientes:'Partidos y equipos',jugadores_stats:'Jugadores',
      resultados_historicos:'Histórico',apremiumUsers:'Acceso',premium_salarios:'Acceso'
   })[path.split('/')[0]])||'Otras consultas';
   const size=Array.isArray(result)?result.length:(result.size??result.documents?.length??1);
   radarSessionReads.set(section,(radarSessionReads.get(section)||0)+Math.max(1,size));
   const el=document.getElementById('radar-read-estimate');
   if(el)el.textContent=[...radarSessionReads.values()].reduce((a,b)=>a+b,0).toLocaleString('es-ES')+' lecturas estimadas desde que abriste la página';
   const detail=document.getElementById('radar-read-detail');
   if(detail)detail.textContent=[...radarSessionReads].map(([k,n])=>k+' · '+n).join('   |   ');
 }catch{}
}
async function radarFirestoreRead(read,label){
  radarRequireFirestore();
  try{const result=await read();radarCountRead(result,label);return result;}catch(e){throw radarReportFsError(e);}
}
async function radarFirestoreFetch(url,options){
  radarRequireFirestore();
  const response=await fetch(url,options);
  if(response.status===429){
    const raw=response.headers?.get?.('Retry-After');
    const seconds=raw&&/^\d+$/.test(raw)?Number(raw):raw?(Date.parse(raw)-Date.now())/1000:NaN;
    throw radarNoteFsQuota(seconds);
  }
  return response;
}

function loadFeature(name){
  if(featureTasks.has(name))return featureTasks.get(name);
  const task=new Promise((resolve,reject)=>{
    const el=document.createElement('script');
    el.src='/'+name+'.js?v='+(name==='estadisticas'?'20270101v40':name==='fichas'?'20270101v43':name==='edicion'?'20261231v38':name==='graficos'?'20261231v35':name==='mapas'?'20261230v23':name==='clasificaciones'?'20261230v21':name==='actas'?'20261231v35':['estadisticas','edicion','fichas','graficos'].includes(name)?'20261227c10':name==='equipo-stats'?'20261231v33':['alta-acta','copias'].includes(name)?'20261231v38':'20261226r5');
    el.onload=()=>{
      if(name==='actas'&&(window.radarActasVersion!==35||typeof radarRefreshMonths!=='function')){
        readyFeatures.delete(name);
        reject(Object.assign(Error('Revisa el despliegue v35 de actas.js e inicio.js y recarga la página.'),{mixed:true}));return;
      }
      if(!readyFeatures.has(name)){reject(Error('Módulo incompleto: '+name));return;}
      resolve();
    };
    el.onerror=()=>reject(Error('Descarga fallida: '+name));
    document.head.append(el);
  }).catch(error=>{
    featureTasks.delete(name);
    showToast(error.mixed?error.message:'No se pudo cargar '+name+'. Vuelve a abrir la sección.',null,10000);
    throw error;
  });
  featureTasks.set(name,task);
  return task;
}

function whenReady(moduleName,draw,container){
  if(readyFeatures.has(moduleName))return draw();
  const box=container && document.getElementById(container);
  if(box){
    box.inert=true;
    box.setAttribute('aria-busy','true');
  }
  loadFeature(moduleName).then(()=>{
    if(box){box.inert=false;box.removeAttribute('aria-busy');}
    draw();
  }).catch(e=>{
    if(box){box.inert=false;box.removeAttribute('aria-busy');}
    console.error(e);
  });
}

function drawTab(tab,feature,draw){
  whenReady(feature,()=>{if(currentTab===tab)draw();},'view-'+tab);
}

let detailTicket=0;
function drawDetail(overlay,name,draw){
  const ticket=++detailTicket;
  whenReady('fichas',()=>{
    if(ticket===detailTicket)draw(name);
  },overlay.id);
}

function debounce(fn, delay = 180) {
  let t = null;
  return function (...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), delay);
  };
}

function setHtmlIfChanged(el, html) {
  if (!el) return false;
  if (el._lastHtml === html) return false;
  el.innerHTML = html;
  el._lastHtml = html;
  return true;
}

function normText(s) {
  return (s === null || s === undefined ? '' : String(s)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function seasonEndYearToLabel(endYear) {
  const startYear = endYear - 1;
  const endStr = (endYear % 100 === 0) ? String(endYear) : String(endYear).slice(-2);
  return `${startYear}-${endStr}`;
}

function getCurrentSeasonEndYear() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  return (m >= 7) ? y + 1 : y;
}
function getCurrentSeasonLabel() {
  return seasonEndYearToLabel(getCurrentSeasonEndYear());
}

const madridDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'});
function getTodayYMD() {
  return madridDay.format(new Date());
}

function formatDisplayDate(d) {
  if (!d) return '—';
  if (d === 'Hoy' || d === 'Reciente') return d;

  if (d.includes('-')) {
    const p = d.split('-');
    if(p.length === 3) return `${p[2]}/${p[1]}/${p[0]}`;
  }
  return d;
}

function minToDecimal(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isNaN(v) ? null : v;
  const s = String(v).trim();
  const sex = s.match(/^(\d{1,3}):(\d{2})$/);
  if (sex) return parseInt(sex[1], 10) + parseInt(sex[2], 10) / 60;
  const n = parseFloat(s.replace(',', '.'));
  return isNaN(n) ? null : n;
}

const PLAYER_STAT_FIELD_KEYS = ['min', 'pts', 't2c', 't2i', 't3c', 't3i', 'tlc', 'tli', 'rebO', 'rebD', 'reb', 'ast', 'per', 'rob', 'tap', 'pf', 'fr', 'val'];
function sanitizePlayerStatFields(p) {
  if (!p) return p;
  const out = { ...p };
  PLAYER_STAT_FIELD_KEYS.forEach(k => { if (out[k] === undefined) out[k] = null; });
  return out;
}

function sortDataByDate() {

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

let HIDDEN_DEFAULT_TEAMS = [];

let EUROLEAGUE_RENAMES = {};

function isEuroleagueTeam(name) {
  if (EUROLEAGUE_TEAMS.includes(name)) return true;
  return Object.values(EUROLEAGUE_RENAMES).includes(name);
}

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

let editingTeamName = null;  
let CUSTOM_COMPETITIONS = [];  
let TEAM_LOGOS = {};  
let COMPETITION_LOGOS = {};

let COMPETITION_LABEL_OVERRIDES = {};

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

    const renamed = EUROLEAGUE_RENAMES[t];
    if (renamed) { set.add(renamed); return; }
    if (!HIDDEN_DEFAULT_TEAMS.includes(t)) set.add(t);
  });
  CUSTOM_TEAMS.forEach(t => set.add(t));

  Object.keys(ROSTERS).forEach(t => set.add(t));
  Object.keys(TEAM_COMPETITIONS).forEach(t => set.add(t));
  return Array.from(set).filter(t => !isNonTeam(t));
}

function getAssociatedTeams(team) {
  return TEAM_ASSOCIATES[team] || [];
}

function getParentTeam(team) {
  return Object.keys(TEAM_ASSOCIATES).find(parent => (TEAM_ASSOCIATES[parent] || []).includes(team)) || null;
}

function areAssociatedTeams(a, b) {
  if (!a || !b || a === b) return false;
  if ((TEAM_ASSOCIATES[a] || []).includes(b)) return true;
  if ((TEAM_ASSOCIATES[b] || []).includes(a)) return true;
  return false;
}

function getRelatedTeamsForDualRoster(team) {
  const set = new Set();
  const parent = getParentTeam(team);
  if (parent) set.add(parent);
  getAssociatedTeams(team).forEach(t => set.add(t));
  return Array.from(set);
}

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

function teamMatchesSearchQuery(team, q) {
  if (!q) return true;
  if (normText(team).includes(q)) return true;
  return (TEAM_ALIASES[team] || []).some(a => normText(a.nombre || '').includes(q));
}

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

let rumorsResolved = [];
let r2mState = null;  
let rcloseState = null;  
let movements = [];
let PLAYER_INFO = {};  
let TEAM_COMP_HISTORY = {};  
let TEAM_LOGO_HISTORY = {};  
let COMPETITION_LOGO_HISTORY = {};  
let TEAM_INFO = {};

function isTeamDisolved(team) {
  const tinfo = TEAM_INFO[(team || '').toLowerCase()] || {};
  return !!(tinfo.disolucion && String(tinfo.disolucion).trim());
}

let TEAM_ASSOCIATES = {};
let currentTab = 'inicio';
let editingMovId = null;
let editingRumorId = null;
let editingPlayerInfo = null;

function cleanOldBugs() {
  CUSTOM_TEAMS = CUSTOM_TEAMS.filter(t => t !== 'NBA)' && t !== '—(Otro' && t !== '—(Otro/NBA)');
}

// Índice compartido por fichas, movimientos y préstamos.
let _latestMovementCache=null;
function indexMovements(){
  const hit=_latestMovementCache;
  if(hit && hit.list===movements && hit.size===movements.length && hit.last===movements.at(-1))return hit;
  const map=new Map();
  for(const m of movements){
    if(!m?.jugador)continue;
    const k=m.jugador.toLowerCase(),prev=map.get(k);
    if(!prev){map.set(k,m);continue;}
    const a=movDateValue(m.fecha),b=movDateValue(prev.fecha);
    if(a>b || (a===b && m.id>prev.id))map.set(k,m);
  }
  const loans=new Map();
  for(const [k,m] of map)if(m.tipo==='Cesión' && m.origen && m.origen!=='—')loans.set(k,m);
  return _latestMovementCache={list:movements,size:movements.length,last:movements.at(-1),map,loans};
}
function getLatestMovement(jugador){
  return jugador && Array.isArray(movements)?indexMovements().map.get(jugador.toLowerCase())||null:null;
}

function getActiveLoan(jugador) {
  const latest = getLatestMovement(jugador);
  if (!latest || latest.tipo !== 'Cesión' || !latest.origen || latest.origen === '—') return null;
  return latest;
}

function reconcileLoanRosters() {
  if (!Array.isArray(movements) || !ROSTERS) return;
  indexMovements().loans.forEach((activeLoan,key)=>{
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

  if (currentTab==='stats' && typeof renderChart === 'function') renderChart();

  if (mapaLeafletMap) applyMapaTileTheme(isDark);
}

let db;
let firebaseApp;
const firebaseConfig = {
  apiKey: "AIzaSyDjox28BBwj96-9C8ibzdiGdFBYXvnKIx0",
  authDomain: "mercado-euroliga.firebaseapp.com",
  projectId: "mercado-euroliga",
  storageBucket: "mercado-euroliga.firebasestorage.app",
  messagingSenderId: "60852144640",
  appId: "1:60852144640:web:d19b91098ad672db1066e5",
  measurementId: "G-8KF3K6B6PQ"
};
let isFirebaseInitialized = false;
let _writingOwnData = false;

const SHARD_LABELS = {
  shard_core: 'datos generales (rumores, mercado, competiciones)',
  shard_rosters: 'plantillas de jugadores',
  shard_team_media: 'escudos e información de equipos',
  shard_players: 'fichas de jugadores'
};

const CAREER_SHARDS = 3;
for (let i = 0; i < CAREER_SHARDS; i++) SHARD_LABELS['shard_career_' + i] = `carrera de jugadores (${i + 1}/${CAREER_SHARDS})`;
let _careerShardsPresent = false;    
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

const VAULT_COLLECTION = 'premium_salarios';
const VAULT_DOC = 'vault';
const VAULT_LOCAL_KEY = 'em_salary_vault';         
const VAULT_DIRTY_KEY = 'em_vault_dirty';          
const VAULT_MIGRATED_KEY = 'em_vault_migrated';    
let _salaryVault = null;
if (localStorage.getItem(VAULT_DIRTY_KEY)!=='1') localStorage.removeItem(VAULT_LOCAL_KEY);

let _vaultState = 'unknown';
let _vaultLoadError = '';    
let _vaultLastWarn = '';

const _hasKeys = o => !!o && typeof o === 'object' && Object.keys(o).length > 0;
const _cloneJson = o => JSON.parse(JSON.stringify(o));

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

function salaryVaultAttachAll(overwrite) {
  if (!_salaryVault) return 0;
  let n = salaryVaultAttachMovements(_salaryVault, movements, overwrite) + salaryVaultAttachRosters(_salaryVault, ROSTERS, overwrite);
  const career = getCareerData();
  const c = salaryVaultAttachCareer(_salaryVault, career, null, overwrite);
  if (c) saveCareerData(career);
  n += c;
  if (n) { try { persistLocalState(); } catch (e) {   } }
  return n;
}

function salaryVaultPurgeLocal() {
  _salaryVault = null;
  try { localStorage.removeItem(VAULT_LOCAL_KEY); } catch (e) {   }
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
  if (n) { try { persistLocalState(); } catch (e) {   } }
  return n;
}

async function loadSalaryVault() {
  if (!firebaseApp) return;
  try {
    const { getFirestore, doc, getDocFromServer: getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const owner=currentAuthUser;
    const snap = await radarFirestoreRead(()=>getDoc(doc(getFirestore(firebaseApp), VAULT_COLLECTION, VAULT_DOC)));
    if(owner!==currentAuthUser || !isPremiumUser()) return;
    _vaultLoadError = '';
    const admin = isAdmin();
    if (!snap.exists()) { if (admin && localStorage.getItem(VAULT_MIGRATED_KEY)!=='1') _vaultState = 'empty'; return; }

    if (!(admin && localStorage.getItem(VAULT_DIRTY_KEY) === '1' && _salaryVault)) _salaryVault = snap.data();

    const attached=salaryVaultAttachAll(!admin);
    if(admin){ _vaultState='present';localStorage.setItem(VAULT_MIGRATED_KEY,'1'); }
    if(attached)refreshSalaryViews();
  } catch (e) {
    _vaultLoadError = (e && (e.code || e.message)) || 'error desconocido';
    console.error('No se pudo cargar la caja fuerte de salarios:', e);
  }
}

async function countPublicSalaries() {
  const { getFirestore, doc, getDocFromServer: getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
  const fsDb = getFirestore(firebaseApp);
  const names = ['shard_core', 'shard_rosters','datos_globales','shard_players'];
  for (let i = 0; i < CAREER_SHARDS; i++) names.push('shard_career_' + i);
  const snaps = await Promise.all(names.map(n => radarFirestoreRead(()=>getDoc(doc(fsDb, 'mercado', n)))));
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

function ensureAllStintIds() {
  let career;
  try { career = getCareerData(); } catch (e) { return 0; }
  let n = 0;
  Object.keys(career).forEach(k => (career[k] || []).forEach(st => { if (st && !st.id) { ensureStintId(st); n++; } }));
  if (n) saveCareerData(career);
  return n;
}

function checkPublicFields(data) {
  if (!data || typeof data !== 'object') return;
  for (const [k,v] of Object.entries(data)) {
    if (/^(salario|salarios|salary|salaries)$/i.test(k) && v != null && v !== '' &&
        (typeof v !== 'object' || Object.keys(v).length)) throw Error('Hay salarios sin separar. Revisa los identificadores antes de guardar.');
    checkPublicFields(v);
  }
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
  splitCareerIntoShards(getCareerData()).forEach((part, i) => {
    shards['shard_career_' + i] = { careerShard: i, PLAYER_CAREER_PART: part };
  });

  return JSON.parse(JSON.stringify(shards));
}

const startupCareers=new Map();
function mergeCareerParts(parts){
  if(!parts.size)return;
  const cur={...getCareerData()};
  for(const key of Object.keys(cur))if(parts.has(careerShardOf(key)))delete cur[key];
  for(const part of parts.values()){
    Object.assign(cur,part);
    if(_salaryVault)salaryVaultAttachCareer(_salaryVault,cur,Object.keys(part));
  }
  saveCareerData(cur);
  parts.clear();
}
const unsyncedSmallFields=new Set();
function refreshSmallField(key,value){
  if(_persistKey(key,value))unsyncedSmallFields.delete(key);
  else unsyncedSmallFields.add(key);
}
function applyFirestoreShardData(data) {
  if (!data) return;
  if (data.rumors) rumors = data.rumors;
  if (data.rumorsResolved) rumorsResolved = data.rumorsResolved;
  if (data.movements) { _latestMovementCache=null;movements = data.movements; if (_salaryVault) salaryVaultAttachMovements(_salaryVault, movements); }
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
  if (data.PLAYER_NOTES) refreshSmallField('em_player_notes',data.PLAYER_NOTES);

  if (data.PLAYER_CAREER_PART && typeof data.careerShard === 'number') {
    _careerShardsPresent=true;
    startupCareers.set(data.careerShard,data.PLAYER_CAREER_PART);
    if(_firstFullSyncDone)mergeCareerParts(startupCareers);
  }
  if (data.PLAYER_CAREER && !_careerShardsPresent) saveCareerData(data.PLAYER_CAREER);
  if (data.TROPHIES) refreshSmallField('em_trophies',data.TROPHIES);
}

let _initialShardsLoaded = new Set();
let _paintedFromCache = false;
let _firstFullSyncDone = false;
let _firstSyncSafetyTimer = null;
// Recuperación 37. El fichero de apoyo solo contiene los campos públicos perdidos.
// Los datos remotos originales se mantienen separados de la vista provisional.
const radar37=(()=>{
 const raw=Object.create(null),names=Object.keys(SHARD_LABELS);
 function same(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
 }
 const count=o=>Object.keys(o||{}).length;
 const total=o=>Object.values(o||{}).reduce((n,v)=>n+(Array.isArray(v)?v.length:0),0);
 const fields=['TEAM_LOGOS','TEAM_INFO','TEAM_COMP_HISTORY','TEAM_LOGO_HISTORY'];
 const state=()=>({
   teams:count(raw.shard_rosters?.ROSTERS),players:total(raw.shard_rosters?.ROSTERS),
   logos:count(raw.shard_team_media?.TEAM_LOGOS),profiles:count(raw.shard_players?.PLAYER_INFO)
 });
 const ready=()=>names.every(k=>raw[k])&&allShardsSeen()&&!startupCareers.size;
 const damaged=()=>raw.shard_core?.movements?.length>=2000&&
  (total(raw.shard_rosters?.ROSTERS)<100||!count(raw.shard_team_media?.TEAM_LOGOS)||!count(raw.shard_team_media?.TEAM_INFO));
 let loading=null,preview=false,busy=false,seen=0;
 const known=d=>d?.exportedAt==='2026-12-31T09:13:38.839Z';
 async function verify(d){
  if(!known(d))return false;
  const bytes=new TextEncoder().encode(JSON.stringify(d));
  const h=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(h)].map(v=>v.toString(16).padStart(2,'0')).join('')==='e272ea63da284461a4d54676f419ddbefd51375bb92d7f1fc3addebb8a0e9f18';
 }
 function load(){
  if(!loading)loading=fetch('/datos/rescate-37.json',{cache:'no-cache'}).then(async r=>{
   if(!r.ok)throw Error('Falta el fichero de recuperación en datos.');
   const v=await r.json();checkPublicFields(v);
   if(count(v.ROSTERS)!==681||total(v.ROSTERS)!==2905||count(v.TEAM_LOGOS)!==701||count(v.TEAM_INFO)!==647)
    throw Error('La copia de apoyo está incompleta.');
   return v;
  }).catch(e=>{loading=null;throw e});
  return loading;
 }
 function combine(src,delta){
  const out=structuredClone(src);
  const c=out.shard_core,r=out.shard_rosters.ROSTERS,t=out.shard_team_media;
  const existing=new Map();
  for(const [club,list] of Object.entries(r))for(const p of list)existing.set(p.n.toLowerCase(),club);
  for(const [club,list] of Object.entries(delta.ROSTERS)){
   const current=r[club]||[],byName=new Map(current.map(p=>[p.n.toLowerCase(),p]));
   const combined=[];
   for(const p of list){
    const key=p.n.toLowerCase(),now=byName.get(key);
    // Las cesiones y dobles fichas ya figuran en la copia. Una incorporación
    // posterior en otro club prevalece si no es una de esas cesiones.
    if(!now&&existing.has(key)&&!delta.ROSTERS[existing.get(key)]?.some(x=>x.n.toLowerCase()===key))continue;
    combined.push({...p,...now});byName.delete(key);
   }
   r[club]=combined.concat([...byName.values()]);
  }
  for(const k of fields)t[k]={...delta[k],...t[k]};
  c.TEAM_COMPETITIONS={...delta.TEAM_COMPETITIONS,...c.TEAM_COMPETITIONS};
  c.HIDDEN_DEFAULT_TEAMS=c.HIDDEN_DEFAULT_TEAMS.filter(k=>!Object.hasOwn(delta.TEAM_COMPETITIONS,k));
  const info=out.shard_players.PLAYER_INFO;
  for(const [k,v] of Object.entries(delta.PLAYER_INFO))info[k]={...v,...info[k]};
  return out;
 }
 function notice(message){
  const box=document.getElementById('br37-status');
  if(!box)return;
  const s=state();
  box.textContent=message||(!ready()?'Esperando los siete documentos del servidor. El guardado está bloqueado.':
    'Firebase · '+s.teams+' plantillas · '+s.players+' fichas en plantilla · '+s.logos+' escudos · '+s.profiles+' perfiles. '+
    (damaged()?(preview?'La web muestra una copia provisional. ':'')+'Usa la copia del 31 de diciembre antes de editar.':''));
  for(const id of ['br37-action','br37-pick'])document.getElementById(id).disabled=busy||!ready();
 }
 function repaint(){
  try{
   runSnapshotRepaint();
   if(document.querySelector('.pj-page.open')||document.querySelector('.eq-page.open'))navApply(history.state);
  }catch(e){console.error('No se pudo actualizar la vista',e)}
 }
 async function view(){
  const rev=++seen;
  if(!ready()||busy)return;
  if(!damaged()){
   if(preview){preview=false;for(const k of ['shard_core','shard_rosters','shard_team_media','shard_players'])applyFirestoreShardData(structuredClone(raw[k]));repaint()}
   notice();return;
  }
  notice();
  try{
   const delta=await load();
   if(rev!==seen||!ready()||!damaged()||busy)return;
   const projected=combine(raw,delta);
   for(const k of ['shard_core','shard_rosters','shard_team_media','shard_players'])applyFirestoreShardData(projected[k]);
   preview=true;repaint();notice();
  }catch(e){notice(e.message);console.error('Vista de recuperación',e)}
 }
 function observe(name,d){
  if(d)raw[name]=structuredClone(d);else delete raw[name];
 }
 function allowed(){
  return isAdmin()&&!!window.br38&&!br38.locked()&&db&&isFirebaseInitialized&&ready()&&!busy&&!damaged()&&!preview&&['present','empty'].includes(_vaultState)&&!radarFsPaused();
 }
 function protect(next,prev=raw){
  checkPublicFields(next);
  const sizes=o=>[total(o.shard_rosters.ROSTERS),count(o.shard_rosters.ROSTERS),o.shard_core.movements.length,
    count(o.shard_players.PLAYER_INFO),Object.values(o.shard_players.PLAYER_INFO).filter(p=>p?.foto).length,count(o.shard_core.TEAM_COMPETITIONS),count(o.shard_core.CUSTOM_TEAMS),o.shard_core.rumors?.length||0,...fields.map(k=>count(o.shard_team_media[k])),
    ...names.filter(k=>k.startsWith('shard_career_')).map(k=>count(o[k].PLAYER_CAREER_PART))];
  const before=sizes(prev);
  if(sizes(next).some((n,i)=>before[i]>=10&&n<before[i]*0.75))
    throw Error('Guardado cancelado porque desaparecería más del 25 % de un bloque de datos. Conserva tu copia y revisa la sincronización.');
 }
 function checkVault(v){
  const stats=a=>[count(a?.mov),count(a?.ros),Object.values(a?.car||{}).reduce((n,x)=>n+count(x),0)];
  const current=stats(v);
  if(stats(_salaryVault).some((n,i)=>n>=10&&current[i]<n*0.75))
    throw Error('Se ha bloqueado una pérdida masiva de salarios. Revisa la copia privada.');
 }
 function privateMerge(src,old,d){
  // Sólo se completan importes ausentes y con ID estable. Los cambios de
  // nombre se enlazan mediante el identificador de etapa, no por parecido.
  const v=structuredClone(old||{v:1});v.car??={};v.mov??={};v.ros??={};
  const ids=new Map(),mov=new Set(src.shard_core.movements.map(x=>String(x.id)));
  for(const k of names)for(const [key,list] of Object.entries(src[k].PLAYER_CAREER_PART||{}))
   for(const st of list)if(st.id)ids.set(st.id,key);
  let added=0;
  for(const m of d.movements)if(m.salario&&mov.has(String(m.id))&&!v.mov[m.id]){v.mov[m.id]=m.salario;added++}
  for(const [pk,list] of Object.entries(d.PLAYER_CAREER))for(const st of list){
   const key=ids.get(st.id);
   if(!key||(!st.salario&&!count(st.salarios)))continue;
   const group=v.car[key]??={},entry=group[st.id]??=structuredClone(v.car[pk]?.[st.id]||{});
   if(st.salario&&!entry.o){entry.o=st.salario;added++}
   if(count(st.salarios))for(const [y,value] of Object.entries(st.salarios)){
    entry.s??={};if(!Object.hasOwn(entry.s,y)){entry.s[y]=value;added++}
   }
  }
  return {v,added};
 }
 async function restore(file){
  if(!isAdmin()||!window.br38||br38.locked()||!ready()||busy||_pendingSaves||_dirtyShards.size){alert('Espera a que termine la sincronización y comprueba la sesión de administrador.');return}
  if(!_careerDb){alert('Se requiere IndexedDB para conservar una copia anterior a la recuperación.');return}
  const owner=currentAuthUser;
  busy=true;_pendingSaves++;notice('Verificando la copia en este dispositivo…');
  let done=false;
  try{
   const d=file||await careerDBRead('import_backup');
   if(!d||!await verify(d)){
    if(file)throw Error('Este fichero no coincide con la copia original del 31 de diciembre. No se ha escrito nada.');
    document.getElementById('br37-file').click();return;
   }
   const delta=await load(),s=state();
   const fix=damaged();
   const after=fix?combine(raw,delta):raw;
   const expected=structuredClone(raw);
   if(!confirm((fix?'Plantillas '+s.teams+' → '+count(after.shard_rosters.ROSTERS)+' · Escudos '+s.logos+' → '+count(after.shard_team_media.TEAM_LOGOS)+'. ':'Las plantillas ya están recuperadas. ')+
    'Se conservarán las trayectorias y los datos actuales. Se completarán los salarios que falten en la colección privada. ¿Confirmas la recuperación en Firebase?'))return;
   notice('Guardando una copia de seguridad y verificando Firebase…');
   radarRequireFirestore();
   const {doc,runTransaction}=await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
   const refs=names.map(k=>doc(db,'mercado',k)),privateRef=doc(db,VAULT_COLLECTION,VAULT_DOC);

   const report=await runTransaction(db,async tx=>{
    const snaps=await Promise.all([...refs,privateRef].map(r=>tx.get(r)));
    const vaultSnap=snaps.pop();
    if(!snaps.every(p=>p.exists()))throw Error('Falta un documento del servidor.');
    const src=Object.fromEntries(snaps.map((p,i)=>[names[i],p.data()]));
    if(fix!==damaged()||names.some(k=>!same(src[k],expected[k])||!same(raw[k],expected[k])))throw Error('Los datos han cambiado. Recarga antes de confirmar.');
    const old=vaultSnap.exists()?vaultSnap.data():null;
    const next=fix?combine(src,delta):src;
    const {v,added}=privateMerge(src,old,d);
    protect(next,src);
    await br38.rescue(src,old,'Antes del rescate de diciembre');
    if(!isAdmin()||owner!==currentAuthUser)throw Error('La sesión ha cambiado.');
    names.forEach((k,i)=>{if(!same(src[k],next[k]))tx.set(refs[i],next[k])});
    if(added||!old)tx.set(privateRef,{...v,updated:Date.now()});
    return {added,next,v};
   },{maxAttempts:1});
   done=true;
   try{await br38.rescue(report.next,report.v,'Tras el rescate de diciembre')}catch(e){showToast(e.message)}
   _salaryVault=report.v;_vaultState='present';
   Object.assign(raw,structuredClone(report.next));
   preview=false;
   for(const name of names)applyFirestoreShardData(report.next[name]);
   mergeCareerParts(startupCareers);salaryVaultAttachAll(true);
   _dirtyShards.clear();_persistDirtyShards();
   try{localStorage.removeItem(VAULT_DIRTY_KEY);persistLocalState()}catch{}
   repaint();
   alert('Recuperación confirmada en Firebase. '+state().teams+' plantillas y '+state().logos+' escudos. Se han completado '+report.added+' importes privados. Recarga la página para continuar.');
   setTimeout(()=>location.reload(),0);
  }catch(e){
   console.error('Recuperación',e);
   alert(done?'Firebase ha confirmado el guardado. Recarga la página para actualizar la vista.':'No se ha confirmado la recuperación. '+e.message);
  }finally{busy=false;_pendingSaves--;notice();if(!done)view()}
 }
 async function choose(input){
  const f=input.files[0];input.value='';if(!f)return;
  try{await restore(JSON.parse(await f.text()))}catch(e){alert('No se pudo abrir la copia. '+e.message)}
 }
 return {same,snapshot:()=>structuredClone(raw),observe,view,ready,allowed,protect,checkVault,restore,choose,known,damaged,notice};
})();

function maybeFirstFullRepaint(force) {
  if(force || allShardsSeen()){
    try{mergeCareerParts(startupCareers);}
    catch(e){showToast('No hay espacio local para guardar las trayectorias. No guardes cambios hasta liberar espacio.');console.error(e);}
  }
  if(allShardsSeen() && !startupCareers.size){radar37.view();if(isAdmin())window.br38?.schedule();}
  if (_firstFullSyncDone) return;
  const allLoaded = _initialShardsLoaded.size >= Object.keys(SHARD_LABELS).length;
  if (allLoaded || force) {
    _firstFullSyncDone = true;
    clearTimeout(_firstSyncSafetyTimer);

    if (allLoaded && !startupCareers.size) schedulePersistCache();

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

_firstSyncSafetyTimer = setTimeout(() => maybeFirstFullRepaint(true), 4000);

let _snapshotRepaintTimer = null;
function runSnapshotRepaint() {
  if(_latestMovementCache?.list!==movements || _latestMovementCache.size!==movements.length)reconcileMovements();
  reconcileLoanRosters();
  updateTeamLists();
  updatePlantillasCompSelect();
  updateStats();
  if(document.querySelector('.pj-page.open')) return;
  if(currentTab==='inicio' && (history.state?.page == null || _firstFullSyncDone && _paintedFromCache)) renderInicio();
  renderRumores();
  renderMov();
  renderPlantillas();
  if (currentTab === 'agentes') renderAgentes();
  if (currentTab === 'stats' && readyFeatures.has('graficos')) renderStatsDashboard();
}
function scheduleSnapshotRepaint() {
  if (_writingOwnData) return;
  clearTimeout(_snapshotRepaintTimer);
  _snapshotRepaintTimer = setTimeout(runSnapshotRepaint, 150);
}

async function initFirebase() {

  const [{ initializeApp }, { getFirestore, doc, setDoc, onSnapshot, getDoc }, authModule] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js"),
    import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js"),
    import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js").catch(()=>null)
  ]);



  const usageLink=document.getElementById('radar-usage-link');
  if(usageLink)usageLink.href='https://console.firebase.google.com/project/'+encodeURIComponent(firebaseConfig.projectId)+'/firestore/usage';
  const app = initializeApp(firebaseConfig);
  firebaseApp = app;
  if(authModule) authModule.getAuth(app);
  db = getFirestore(app);
  isFirebaseInitialized = true;
  onSnapshot(doc(db,'mercado','apoyo_publico'),snap=>{radarCountRead(snap,'Mercado');if(!snap.metadata?.hasPendingWrites)brSupport(snap.data())},error=>{radarReportFsError(error);brSupport()});

  // Un documento en caché o un eco provisional no autoriza guardar.
  for(const name of Object.keys(SHARD_LABELS)){
    onSnapshot(doc(db,'mercado',name),{includeMetadataChanges:true},snap=>{
      if(snap.metadata?.hasPendingWrites||snap.metadata?.fromCache)return;
      radarCountRead(snap,'Mercado');
      if(!snap.exists()){
        _initialShardsLoaded.delete(name);radar37.observe(name,null);radar37.notice();return;
      }
      const data=snap.data();
      radar37.observe(name,data);
      if(!isShardDirty(name))applyFirestoreShardData(data);else window.br38?.defer(name,data);
      _initialShardsLoaded.add(name);
      const wasReady=_firstFullSyncDone;
      maybeFirstFullRepaint();
      if(wasReady)scheduleSnapshotRepaint();
      if(allShardsSeen()&&!radar37.damaged()&&!_dirtyShards.size)schedulePersistCache();
    },error=>{
      _initialShardsLoaded.delete(name);radar37.observe(name,null);radar37.notice();
      radarReportFsError(error);console.warn('Sincronización no disponible:',error?.code);
    });
  }

  initPremiumAuth();
}

let firebaseAuth = null;
let currentAuthUser = null;
let isPremiumFlag = false;
let premiumCheckDone = false;

function isAdmin() {
  return document.body.classList.contains('admin-mode');
}

function isPremiumUser() {
  return isAdmin() || isPremiumFlag;
}

let accessSeq=0, accessIssue='', retryAccess=null;
async function readRadarRoles(user,read,ref,force=false){
  radarRequireFirestore();
  const token=await user.getIdTokenResult(force);
  const email=token.claims.email;
  if (!email || token.claims.email_verified!==true) {
    if(!force) return readRadarRoles(user,read,ref,true);
    return {admin:false,premium:false,issue:'Comprueba el correo de tu cuenta de Google'};
  }
  let adminError=null;
  try{
    // Una sola lectura para un admin: el acceso Premium ya está incluido.
    await radarFirestoreRead(()=>read(ref('admin_probe')));
    return {admin:true,premium:false,issue:''};
  }catch(error){adminError=error;if(radarIsQuotaError(error))return {admin:false,premium:false,issue:radarFsWaitMessage()};}
  let premium=false,premiumError=null;
  try{
    const snap=await radarFirestoreRead(()=>read(ref(email.toLowerCase())));
    premium=snap.exists()&&snap.data().activo===true;
  }catch(error){premiumError=error;if(radarIsQuotaError(error))return {admin:false,premium:false,issue:radarFsWaitMessage()};}
  const failed=Boolean(premiumError||adminError?.code!=='permission-denied');
  if(failed&&!force)return readRadarRoles(user,read,ref,true);
  return {admin:false,premium,issue:failed?'No se pudieron comprobar todos los permisos':''};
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

    window._premiumGoogleProvider.setCustomParameters({ prompt: 'select_account' });
    window._premiumSignIn = () => signInWithPopup(firebaseAuth, window._premiumGoogleProvider);
    window._premiumSignOut = () => signOut(firebaseAuth);

    const checkSession=async (user,force=false) => {
      const seq=++accessSeq;
      accessIssue='';
      premiumCheckDone=false;
      const wasAdmin = isAdmin();
      if(currentAuthUser?.uid!==user?.uid)window.br38?.reset();
      if(currentAuthUser && currentAuthUser.uid!==user?.uid && !_dirtyShards.size && localStorage.getItem(VAULT_DIRTY_KEY)!=='1') salaryVaultPurgeLocal();
      document.body.classList.remove('admin-mode');
      currentAuthUser = user || null;
      isPremiumFlag = false;
      _vaultState = 'unknown';

      updatePremiumButton();
      let nowAdmin=false,indeterminate=false;
      if(user){
        const ref=id=>doc(getFirestore(firebaseApp),'apremiumUsers',id);
        try{
          const role=await readRadarRoles(user,getDoc,ref,force);
          if(seq!==accessSeq) return;
          nowAdmin=role.admin;
          isPremiumFlag=role.premium;
          accessIssue=role.issue;
        }catch(error){
          if(seq!==accessSeq)return;
          accessIssue=radarIsQuotaError(error)?radarFsWaitMessage():'Error de conexión con Firebase';
          console.error('Comprobación de sesión',error.code);
        }
        indeterminate=!!accessIssue;
      }
      if(nowAdmin){
        try {
          await Promise.all(['edicion','actas','mapas','copias'].map(loadFeature));
        }catch(e){
          accessIssue='Faltan archivos de administración';
          indeterminate=true;
          nowAdmin=false;
        }
        if(seq!==accessSeq)return;
      }
      document.body.classList.toggle('admin-mode',nowAdmin);
      premiumCheckDone=true;
      updatePremiumButton();
      try{radarRender();}catch(e){console.error('Panel de fichajes',e);}
      try{refreshSalaryViews();}catch(e){console.error('Vistas de salarios',e);}

      if (isPremiumUser()) {
        await loadSalaryVault();
        if (seq!==accessSeq) return;
        if(_vaultLoadError){accessIssue='No se pudieron cargar los salarios';updatePremiumButton();}
        radar37.notice();
        if(nowAdmin)br38.schedule();
      }
      else if (!indeterminate && !_dirtyShards.size && localStorage.getItem(VAULT_DIRTY_KEY) !== '1' && salaryVaultPurgeLocal()) refreshSalaryViews();

      if(currentTab!=='inicio')document.getElementById('inicio-salarios').replaceChildren();
      if (wasAdmin !== nowAdmin) {
        if(typeof renderPartidosView==='function'&&_allPartidosCache)renderPartidosView();
        if(_mmsCurrentMatchId&&typeof renderMatchStatsBody==='function')renderMatchStatsBody();
        if(!nowAdmin&&currentTab==='admin')setTab('inicio',document.querySelector('.tab'));
        renderRumores();
        renderMov();
        renderPlantillas();
        if (typeof updateTeamLists === 'function') updateTeamLists();
        if (currentTab === 'agentes' && typeof renderAgentes === 'function') renderAgentes();
        if (currentTab === 'stats' && typeof renderStatsDashboard === 'function') renderStatsDashboard();
        showToast(nowAdmin ? '✓ Sesión de admin activada' : 'Sesión de admin cerrada');
      }
    };
    retryAccess=()=>checkSession(firebaseAuth.currentUser,true);
    onAuthStateChanged(firebaseAuth,user=>checkSession(user));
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

  if(currentAuthUser && (!premiumCheckDone || accessIssue)){
    avatar.innerHTML=personIcon;
    titleEl.textContent=premiumCheckDone?'Reintentar acceso':'Comprobando acceso…';
    subEl.textContent=accessIssue || currentAuthUser.email;
    btn.title=subEl.textContent;
  } else if (isAdmin()) {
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

async function adminAuthHeaders(extra) {
  const h = Object.assign({}, extra || {});
  if (currentAuthUser) { try { h['Authorization'] = 'Bearer ' + await currentAuthUser.getIdToken(); } catch (e) {   } }
  return h;
}

async function handlePremiumButtonClick() {
  if(currentAuthUser && !premiumCheckDone){showToast('Comprobando la sesión…');return;}
  if(currentAuthUser && retryAccess && (accessIssue || !isPremiumUser())){
    if(radarFsPaused()){showToast(radarFsWaitMessage());return;}
    await retryAccess();
    if(!currentAuthUser)return;
    if(accessIssue){
      if(radarFsPaused()){showToast(radarFsWaitMessage());return;}
      if(confirm(accessIssue+'. ¿Cerrar sesión para probar con otra cuenta?')) await window._premiumSignOut();
      return;
    }
    if(isPremiumUser()){showToast(isAdmin()?'Acceso de administrador verificado':'Premium activo');return;}
  }
  if (!firebaseAuth) { if(firebaseApp) await initPremiumAuth(); if(!firebaseAuth){showToast('No se pudo conectar con Firebase Auth. Recarga la página.');return;} }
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

async function requestPremiumAccess() {
  if (!currentAuthUser || !currentAuthUser.email) return;
  if (radarContact()) return;
  alert(`Has iniciado sesión como ${currentAuthUser.email}, pero esa cuenta todavía no tiene acceso premium.\n\nLa activación se gestiona manualmente.`);
}

function refreshSalaryViews() {
  if((_paintedFromCache||_firstFullSyncDone) && currentTab==='inicio' && !document.querySelector('.pj-page.open') && !history.state?.page) renderInicio();
  if(readyFeatures.has('fichas') && currentEqpTeam && document.querySelector('#eq-page.open')) renderTeamPage(currentEqpTeam);
  renderMov();
  if (currentTab === 'plantillas') renderPlantillas();
  if (typeof renderStatsDashboard === 'function') {if(!isPremiumUser())brClearSalaries();if(currentTab==='stats')renderStatsDashboard()}
  if (readyFeatures.has('fichas') && currentPanelPlayer && document.getElementById('pj-page')?.classList.contains('open')) {
    renderPlayerPage(currentPanelPlayer,true);
  }
}

// Presentación únicamente. La moneda original se conserva y no se cambia
// el texto de salario almacenado ni el parser utilizado para cálculos.
function radarSalaryDisplay(raw){
  const value=String(raw??'').trim();
  if(!value||value==='—')return '—';
  const currency=/USD|\$/i.test(value)?'$':/GBP|£/i.test(value)?'£':'€';
  let core=value.replace(/EUR|US\$|USD|GBP|[€$£]/gi,'').replace(/\s+/g,'').trim();
  const match=core.match(/^(\d+(?:[.,]\d+)?)([kKmM])$/);
  let num,unit='';
  if(match){num=Number(match[1].replace(',','.'));unit=match[2].toUpperCase()==='M'?'M':'k';}
  else{
    if(/^\d{1,3}(?:[.,]\d{3})+$/.test(core))core=core.replace(/[.,]/g,'');
    if(!/^\d+(?:[.,]\d+)?$/.test(core))return value;
    num=Number(core.replace(',','.'));
    if(num>=1e6){num/=1e6;unit='M';}
    else if(num>=1e3){num/=1e3;unit='k';}
  }
  if(!Number.isFinite(num))return value;
  const amount=new Intl.NumberFormat('es-ES',{maximumFractionDigits:3}).format(num);
  return amount+' '+unit+currency;
}
function radarSalaryLabel(raw){
  return raw?isPremiumUser()?mEsc(radarSalaryDisplay(raw)):maskSalary(raw):'—';
}
// Iconos de línea compartidos por la UI pública (no sustituyen escudos ni banderas).
function radarIcon(name){
 const paths={
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  location:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1116 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/>',
  trophy:'<path d="M8 3h8v6a4 4 0 01-8 0V3ZM8 5H4v2a4 4 0 004 4m8-6h4v2a4 4 0 01-4 4M12 13v5m-4 3h8"/>',
  archive:'<rect x="4" y="4" width="16" height="4" rx="1"/><path d="M6 8v12h12V8m-8 4h4"/>',
  comment:'<path d="M4 5h16v12H9l-5 4V5Z"/>',
  up:'<path d="M12 20V4m-6 6 6-6 6 6"/>',
  down:'<path d="M12 4v16m-6-6 6 6 6-6"/>',
  swap:'<path d="M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4"/>',
  refresh:'<path d="M20 8a8 8 0 10.1 8M20 3v5h-5"/>',
  link:'<path d="m10 14 4-4m-5 7-2 2a4 4 0 01-6-6l4-4m6-2 2-2a4 4 0 016 6l-4 4"/>',
  star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9L12 3Z"/>',
  starOn:'<path fill="currentColor" d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9L12 3Z"/>',
  chart:'<path d="M4 4v16h16M8 15v2m4-7v7m4-10v10"/>',
  money:'<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="3"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check:'<path d="m5 12 4 4L19 6"/>'
 };
 return '<svg class="radar-line-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+(paths[name]||paths.archive)+'</svg>';
}
function radarMovementIcon(type){return radarIcon(type==='Alta'?'up':type==='Baja'?'down':type==='Traspaso'||type==='Cesión'?'swap':'refresh');}
function maskSalary(rawValue) {
  if (!rawValue) return rawValue;
  if (isPremiumUser()) return rawValue;
  return `<span class="salary-locked" onclick="handlePremiumButtonClick()" title="Solo para usuarios premium — clic para desbloquear">${radarIcon('lock')} Premium</span>`;
}

function salaryGateHtml(mensaje) {
  return `<div class="salary-gate">
    <div class="pay-sample" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="salary-gate-title">${mensaje || 'Esta sección es solo para usuarios premium'}</div>
    <div style="font-size:13px;line-height:1.55">Consulta la evolución salarial de cada jugador, el gasto de los clubes y los rankings de inversión donde haya datos.</div>
    <button class="salary-gate-btn" onclick="currentAuthUser ? requestPremiumAccess() : handlePremiumButtonClick()">${currentAuthUser?'Consultar acceso Premium':'Iniciar sesión para ver mi acceso'}</button>
  </div>`;
}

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



  sortDataByDate();
}

// No inferir bajas de equipos a partir de plantillas vacías ni guardar al arrancar.
const DIRTY_SHARDS_KEY = 'em_dirty_shards';
function _loadDirtyShards() {
  try { return new Set(JSON.parse(localStorage.getItem(DIRTY_SHARDS_KEY) || '[]')); }
  catch (e) { return new Set(); }
}
// Los indicadores de otra sesión pueden corresponder a cachés parciales.
let _dirtyShards = new Set();
function _persistDirtyShards() {
  try { localStorage.setItem(DIRTY_SHARDS_KEY, JSON.stringify(Array.from(_dirtyShards))); } catch (e) {}
}
function markAllShardsDirty() {
  br38.begin();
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
  if(radar37.damaged()||!radar37.ready())return false;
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
  if(!radar37.allowed()){if(isAdmin())showToast('Guardado bloqueado hasta verificar o recuperar los datos de Admin.');return}

  persistLocalState();
  markAllShardsDirty();

  clearTimeout(_saveDataDebounceTimer);
  _saveDataDebounceTimer = setTimeout(() => { saveData(); }, delay);
}

let _pendingSaves = 0;
window.addEventListener('beforeunload', (e) => {
  if (_pendingSaves > 0 || _dirtyShards.size || _saveDataDebounceTimer) {
    e.preventDefault();
    e.returnValue = '';
    return '';
  }
});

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

    icon.textContent = '☁️';
    label.textContent = `Subiendo cambios… ${_saveProgressDone}/${_saveProgressTotal}`;
    return;
  }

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

let _saveSeq = 0;

let saveQueue37=Promise.resolve();
function saveData(){
  if(!radar37.allowed()){
    if(isAdmin())showToast(radar37.damaged()?'Guardado bloqueado. Abre Admin y recupera la copia del 31 de diciembre.':'Guardado bloqueado. Comprueba la sincronización y la sesión.');
    return Promise.resolve(false);
  }
  clearTimeout(_saveDataDebounceTimer);_saveDataDebounceTimer=null;
  const owner=currentAuthUser,seq=++_saveSeq;
  markAllShardsDirty();_pendingSaves++;
  const job=async()=>{
    _writingOwnData=true;
    let steps=0;
    try{
      if(!radar37.allowed()||owner!==currentAuthUser)throw Error('Datos o sesión sin confirmar.');
      ensureAllStintIds();
      const shards=buildFirestoreShards(),vault=salaryVaultExtract(shards);
      radar37.protect(shards);
      radar37.checkVault(vault);
      if(unsyncedSmallFields.size)throw Error('Falta espacio para sincronizar las notas o los trofeos.');
      steps=1;saveProgressStart(steps);
      const syncedVault=await br38.commit(shards,vault);
      while(steps>0){steps--;saveProgressTick(true)}
      if(owner===currentAuthUser&&isAdmin()){
        _salaryVault=syncedVault;_vaultState='present';_careerShardsPresent=true;
        try{localStorage.setItem(VAULT_MIGRATED_KEY,'1');localStorage.removeItem(VAULT_DIRTY_KEY)}catch{}
        if(seq===_saveSeq&&!_saveDataDebounceTimer){
          _dirtyShards.clear();_persistDirtyShards();
          br38.finish();try{persistLocalState()}catch{}
        }
      }
      return true;
    }catch(err){
      while(steps>0){steps--;saveProgressTick(false)}
      radarReportFsError(err);
      console.error('Guardado cancelado',err);
      showToast('No se guardó en Firebase. '+err.message+' Exporta tus cambios antes de recargar.',null,10000);
      return false;
    }finally{
      _pendingSaves--;_writingOwnData=false;renderSaveProgressUI();
    }
  };
  return saveQueue37=saveQueue37.then(job,job);
}

const BACKUP_LIST_KEY = 'em_backups_list';
function getLocalBackupList() {
  try { return JSON.parse(localStorage.getItem(BACKUP_LIST_KEY) || '[]').filter(v=>/^em_backup_\d+$/.test(v.key)&&Number.isSafeInteger(v.ts)).sort((a, b) => b.ts - a.ts); }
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
async function restoreLocalBackup(key, fecha) {
  if(!radar37.allowed()){alert('Espera a la sincronización o utiliza Recuperar copia en Admin.');return}
  if (!confirm(`¿Restaurar la copia de las ${fecha}? Esto reemplazará TODOS los equipos, temporadas, rumores y plantillas actuales por los de esa copia, y lo subirá al servidor. Se conservará una versión previa verificada.`)) return;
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
  if(!await saveData())return;
  updateTeamLists();
  updateStats();
  renderInicio();
  renderRumores();
  renderMov();
  renderPlantillas();
  showToast('✅ Copia restaurada y subida al servidor.');
}



const debouncedRenderGlobalSearch = debounce(() => renderGlobalSearch());
const debouncedRenderRumores = debounce(() => renderRumores());
const debouncedRenderMov = debounce(() => renderMov());
const debouncedRenderPlantillas = debounce(() => renderPlantillas());
const debouncedRenderPartidosView = debounce(() => renderPartidosView(),450);
const debouncedRenderAgentes = debounce(() => renderAgentes());
const debouncedRenderLigas = debounce(() => renderLigas());
const debouncedRenderAdminTrophyReview = debounce(() => renderAdminTrophyReview());
const debouncedRenderAdminCompetitions = debounce(() => renderAdminCompetitions());

async function init(){

  // Solapar la lectura local con la descarga de resultados sin adelantar la sincronización.
  if(!parseRoute()&&!location.hash.startsWith('#partido-'))monthGames().catch(()=>{});
  await careerStoreInit();
  // Conservar un borrador anterior sin colocarlo por delante de Firebase.
  if(_careerDb&&_loadDirtyShards().size){
    try{
      if(!await careerDBRead('pending_before_37')){
        const pending={career:getCareerData(),local:{}};
        for(const k of Object.keys(localStorage))if(k.startsWith('em_')&&!k.startsWith('em_backup'))pending.local[k]=localStorage.getItem(k);
        await careerDBWrite('pending_before_37',pending);
      }
    }catch(e){console.warn('No se pudo copiar el borrador local',e)}
  }
  const firebaseReady = initFirebase();
  updatePremiumButton();
  try{loadData()}catch(e){console.warn('Copia local incompleta. Esperando al servidor.',e)}
  initTheme();

  const _hasDeepLink = !!parseRoute() || location.hash.startsWith('#partido-');
  if (isLocalCacheFresh()&&!_loadDirtyShards().size) {
    try {
      runSnapshotRepaint();
      if (_hasDeepLink) router();
      _paintedFromCache = true;
      hideBootLoader();
    } catch (e) { console.error('Error pintando desde la copia local:', e); _paintedFromCache = false; }
  }

  try {
    await firebaseReady;
  } catch (e) {
    console.error('No se pudo conectar con Firebase:', e);
    maybeFirstFullRepaint(true);
  }
}

let teamHintsDirty=true,rumorChoicesDirty=true;
function updateTeamLists(){
  teamHintsDirty=rumorChoicesDirty=true;
  const search=document.getElementById('global-search');
  if(search?.value.trim().length>=2&&document.activeElement===search)debouncedRenderGlobalSearch();
  if(document.activeElement?.getAttribute('list')==='team-list')prepareTeamHints();
  if(currentTab==='rumores')prepareRumorChoices();
  updateTeamControls();
}
let clubHints=[],hintAliases,hintRenames;
function clubKey(s){return normText(s).replace(/[’'‘]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
function prepareTeamHints(){
  if(!teamHintsDirty&&hintAliases===TEAM_ALIASES&&hintRenames===EUROLEAGUE_RENAMES)return;
  const clubs=new Map(getAllTeams().map(t=>[t,new Set([t])]));
  for(const [club,items] of Object.entries(TEAM_ALIASES)){
    if(!clubs.has(club))clubs.set(club,new Set([club]));
    for(const a of items||[]){
      const name=(typeof a==='string'?a:a?.nombre)?.trim();
      if(name)clubs.get(club).add(name);
    }
  }
  for(const [old,club] of Object.entries(EUROLEAGUE_RENAMES))clubs.get(club)?.add(old);
  // Una plantilla antigua puede seguir aportando el nombre de antes al catálogo.
  const owners=new Map(),explicit=new Set(Object.keys(TEAM_ALIASES).filter(t=>TEAM_ALIASES[t]?.length));
  for(const [club,names] of clubs)for(const name of names){
    if(name===club)continue;
    const k=name.trim().toLowerCase();
    if(!owners.has(k))owners.set(k,new Set());
    owners.get(k).add(club);
  }
  clubHints=[];
  for(const [club,names] of clubs){
    const parents=owners.get(club.trim().toLowerCase());
    if(parents?.size===1&&!explicit.has(club)&&!parents.has(club))continue;
    clubHints.push({club,names:Array.from(names,name=>{
      const key=clubKey(name);
      return {name,key,compact:key.replaceAll(' ','')};
    })});
  }
  hintAliases=TEAM_ALIASES;hintRenames=EUROLEAGUE_RENAMES;
  teamHintsDirty=false;
}
function clubMatches(value){
  prepareTeamHints();
  const q=clubKey(value),words=q.split(' '),compactQ=q.replaceAll(' ',''),hits=[];
  if(!q)return clubHints.slice(0,30).map(({club})=>({club,match:club,rank:0}));
  for(const {club,names} of clubHints){
    let rank=5,match='';
    for(const {name,key,compact} of names){
      const r=key===q||compact===compactQ?0:key.startsWith(q)||compact.startsWith(compactQ)?1:key.includes(' '+q)?2:key.includes(q)||compact.includes(compactQ)?3:words.every(w=>key.includes(w))?4:5;
      if(r<rank||(r===rank&&r<5&&name!==club&&name.toLowerCase().includes(String(value).trim().toLowerCase())&&!match.toLowerCase().includes(String(value).trim().toLowerCase()))){rank=r;match=name}
    }
    if(match)hits.push({club,match,rank});
  }
  return hits.sort((a,b)=>a.rank-b.rank||a.club.localeCompare(b.club,'es'));
}
(()=>{
 let field,box,rows=[],index=-1,prefix='',original;
 function hide(){
   box?.remove();box=null;index=-1;
   field?.removeAttribute('aria-activedescendant');
   field?.setAttribute('aria-expanded','false');
 }
 function place(){
   if(!box)return;
   if(!field.isConnected){hide();return}
   const r=field.getBoundingClientRect(),below=innerHeight-r.bottom-8,up=below<180&&r.top>below;
   const width=Math.min(innerWidth-16,Math.max(260,r.width));
   Object.assign(box.style,{width:width+'px',left:Math.max(8,Math.min(r.left,innerWidth-width-8))+'px',top:up?'auto':r.bottom+4+'px',bottom:up?innerHeight-r.top+4+'px':'auto',maxHeight:Math.max(40,Math.min(300,up?r.top-8:below))+'px'});
 }
 function choose(i){
   const f=field,{club,match}=rows[i];
   f.value=prefix+(f.matches('#pcf-team,.wc-team,#wc-team')?match:club);
   hide();
   f.dispatchEvent(new Event('input',{bubbles:true}));
   hide();
   f.dispatchEvent(new Event('change',{bubbles:true}));
 }
 function draw(){
   hide();
   const v=field.value;
   prefix=field.matches('#wc-team')?v.match(/^.*;\s*/)?.[0]||'':field.matches('#m-origen,#m-destino,#r-origen,#r-destino')?v.match(/^.*,\s*/)?.[0]||'':'';
   rows=clubMatches(v.slice(prefix.length)).slice(0,30);
   if(!rows.length)return;
   box=document.createElement('div');box.id='club-hints';box.setAttribute('role','listbox');
   box.style.cssText='position:fixed;z-index:2147483646;overflow:auto;overscroll-behavior:contain;background:var(--bg-card);border:1px solid var(--border);border-radius:10px;box-shadow:0 10px 32px #0003;box-sizing:border-box;color:var(--text-main)';
   rows.forEach(({club,match},i)=>{
     const item=document.createElement('div');item.id='club-hint-'+i;item.setAttribute('role','option');
     item.style.cssText='padding:11px 14px;cursor:pointer;font-size:14px;font-weight:600;overflow-wrap:anywhere;border-bottom:1px solid var(--border)';
     item.textContent=match;
     if(match!==club){
       const sub=document.createElement('small');sub.textContent='Ahora · '+club;
       sub.style.cssText='display:block;color:var(--text-sub);margin-top:3px;font-weight:400';item.append(sub);
     }
     item.onmouseenter=()=>highlight(i);item.onmousedown=e=>e.preventDefault();item.onclick=()=>choose(i);
     box.append(item);
   });
   (field.closest('dialog[open]')||document.body).append(box);place();
   field.setAttribute('aria-expanded','true');
 }
 function highlight(i){
   index=i;
   Array.from(box.children).forEach((el,j)=>{el.style.background=i===j?'#fa550021':'';el.setAttribute('aria-selected',String(i===j))});
   field.setAttribute('aria-activedescendant','club-hint-'+i);
 }
 document.addEventListener('focusin',e=>{
   const f=e.target;
   if(!f.matches('input[list="team-list"],input[list="el-teams"]'))return;
   field=f;original=['list','autocomplete','role','aria-controls','aria-expanded','aria-autocomplete','aria-activedescendant'].map(k=>[k,f.getAttribute(k)]);
   f.removeAttribute('list');f.autocomplete='off';f.setAttribute('role','combobox');f.setAttribute('aria-controls','club-hints');f.setAttribute('aria-autocomplete','list');f.setAttribute('aria-expanded','false');
 });
 document.addEventListener('focusout',e=>{
   if(e.target!==field)return;
   hide();for(const [k,v] of original)v===null?field.removeAttribute(k):field.setAttribute(k,v);
   field=null;
 });
 document.addEventListener('input',e=>{if(e.target===field&&!e.isComposing)draw()});
 document.addEventListener('keydown',e=>{
   if(e.target!==field||e.isComposing)return;
   if(!box&&e.key==='ArrowDown')draw();
   if(!box)return;
   if(e.key==='Escape')hide();
   else if(e.key==='Enter'&&index>=0)choose(index);
   else if(['ArrowDown','ArrowUp'].includes(e.key)){
     highlight(index<0?(e.key==='ArrowDown'?0:rows.length-1):(index+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length);
     box.children[index].scrollIntoView({block:'nearest'});
   }else return;
   e.preventDefault();e.stopPropagation();
 },true);
 window.addEventListener('resize',place);
 document.addEventListener('scroll',e=>{if(box&&e.target!==box)place()},true);
})();
function prepareRumorChoices(){
  if(!rumorChoicesDirty)return;
  rumorChoicesDirty=false;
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
}
function updateTeamControls(){
  if (currentTab==='stats' && typeof renderQuickCompSelects === 'function') renderQuickCompSelects();
  if(currentTab==='plantillas')populateFpTemporadaSelect();
  refreshNacionalidadList();
  if (currentTab==='stats'||currentTab==='movimientos') populateStatsLigaSelect();
}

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

function resolveStintTimeline(stints) {
  const withTeam = (stints || []).filter(s => s.team);
  const sorted = [...withTeam].sort((a, b) => (a.from || 0) - (b.from || 0));
  return sorted.map((s, i) => {
    const effectiveFrom = s.from || 1990;
    let effectiveTo = s.to || null;
    if (!effectiveTo) {
      const next = sorted.slice(i+1).find(t=>t.from>effectiveFrom&&!isNestedVinculo(t.vinculo)&&(t.rol==='Entrenador')===(s.rol==='Entrenador'));
      effectiveTo = next ? +next.from : 9999;
    }
    return { ...s, effectiveFrom, effectiveTo };
  });
}

function stintSeasonRange(effectiveFrom, effectiveTo) {
  const start = effectiveTo > effectiveFrom ? effectiveFrom + 1 : effectiveFrom;
  return { start, end: effectiveTo };
}

function buildHistoricalRosterIndex(year) {
  const careerData = getCareerData();
  const index = new Map();

  Object.entries(careerData).forEach(([key, stints]) => {
    if (!stints || !stints.length) return;
    const timeline = resolveStintTimeline(stints);

    const byTeam = new Map();
    timeline.forEach(s => {
      const { start, end } = stintSeasonRange(s.effectiveFrom, s.effectiveTo);
      if (year < start || year > end) return;
      const tk = normText(s.team).trim();
      if (!byTeam.has(tk)) byTeam.set(tk, []);
      byTeam.get(tk).push(s);
    });

    byTeam.forEach((matches, tk) => {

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

function getHistoricalRoster(team, year, index) {
  const idx = index || buildHistoricalRosterIndex(year);
  return (idx.get(normText(team).trim()) || []).slice();
}

function removePlayerFromSeasonRoster(playerName, team, year) {
  const seasonLabel = seasonEndYearToLabel(year);
  if (!confirm(`¿Quitar a ${playerName} de la plantilla de ${team} en la temporada ${seasonLabel}?\n\nSe ajustará automáticamente su etapa de carrera correspondiente (recortándola o partiéndola en dos si hace falta), sin tocar el resto de su trayectoria.`)) return;

  const data = getCareerData();
  const key = playerName.toLowerCase();
  const stints = data[key];
  if (!stints || !stints.length) { showToast('No se ha encontrado el historial de este jugador.'); return; }

  const timeline = resolveStintTimeline(stints);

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

      stints.splice(idx, 1);
    } else if (year === start) {

      stint.from = year;
    } else if (year === end) {

      stint.to = year - 1;
    } else if (start < year && year < end) {

      const newStint = { ...stint, id: 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8), from: year, to: stint.to };
      stint.to = year - 1;
      stints.push(newStint);
      insertStintChronologically(stints, newStint);
    } else {
      return;  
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

// Emparejar altas y bajas en dos pasadas, manteniendo el último destino válido.
function reconcileMovements(){
  _latestMovementCache=null;
  const pairs=new Map();
  for(const m of movements){
    m.cancelado=false;
    m.compensada=false;
    m.emparejada=false;
    delete m.destinoReal;
    if(m.tipo!=='Alta' && m.tipo!=='Baja')continue;
    if(m.tipo==='Baja' && (!m.origen || m.origen==='—'))continue;
    const k=m.jugador.trim().toLowerCase()+'\0'+(m.origen||'').trim().toLowerCase();
    let pair=pairs.get(k);
    if(!pair){pair={altas:[],bajas:[],destino:''};pairs.set(k,pair);}
    if(m.tipo==='Baja')pair.bajas.push(m);
    else{
      pair.altas.push(m);
      const dst=(m.destino||'').trim();
      if(dst && dst!=='—')pair.destino=dst;
    }
  }
  for(const {altas,bajas,destino} of pairs.values()){
    if(!altas.length || !bajas.length)continue;
    for(const alta of altas)alta.emparejada=true;
    for(const baja of bajas){
      const dst=(baja.destino||'').trim();
      if(dst && dst!=='—')continue;
      baja.compensada=true;
      if(destino)baja.destinoReal=destino;
    }
  }
}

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

function getStarMovements(active=activeMovements()) {
  const selected=[];
  const qualifies=m=>{

    if (m.estrella) return true;

    if (m.tipo !== 'Alta' && m.tipo !== 'Traspaso') return false;
    if (!m.destino || m.destino === '—') return false;

    const destinos = m.destino.split(',').map(x=>x.trim());
    const origenes = (m.origen || '').split(',').map(x=>x.trim());

    const destIsEL = destinos.some(d => isEuroleagueTeam(d));
    const origIsEL = origenes.some(o => isEuroleagueTeam(o) || o.includes('NBA'));

    return destIsEL && origIsEL;
  };
  for(const m of active){
    if(qualifies(m))selected.push(m);
    if(selected.length===8)break;
  }
  return selected;
}

async function brExplore(){
  const tab=[...document.querySelectorAll('.tab')].find(t=>t.getAttribute('onclick')?.includes("'stats'"));
  if(!tab)return;
  document.getElementById('br-span').value='month';
  document.getElementById('br-min').value='3';
  const league=document.getElementById('stats-liga');
  league.value=document.getElementById('home-league').value;
  if(league.selectedIndex<0)league.selectedIndex=0;
  await loadFeature('graficos');
  brSection='players';brDesc=true;brSort='pts';document.getElementById('br-query').value='';
  setTab('stats',tab);
}
function setTab(t,el){

  if (t === 'admin' && !isAdmin()) return;
  radarStopAllPagers();
  if(currentTab!==t){
    if(t==='rumores')window.rumorLimit=20;
    if(t==='movimientos')window.movLimit=20;
    if(t==='plantillas')window.plantillasLimit=20;
    if(t==='agentes')window.faLimit=20;
    if(t==='ligas')window.ligasLimit=24;
  }
  document.title=el.textContent.trim()+' · Basket Radar';
  currentTab=t;

  const pj = document.getElementById('pj-page');
  if (pj && pj.classList.contains('open') && typeof closePlayerPage === 'function') closePlayerPage();
  const eqp = document.getElementById('eq-page');
  if (eqp && eqp.classList.contains('open') && typeof closeTeamPage === 'function') closeTeamPage();
  const lgp = document.getElementById('liga-page');
  if (lgp && lgp.classList.contains('open') && typeof closeLigaPage === 'function') closeLigaPage();
  document.querySelectorAll('.tab').forEach(b=>b.classList.remove('on'));
  el.classList.add('on');
  if(matchMedia('(max-width:768px)').matches){
    window.scrollTo(0,0);
    const bar=el.closest('.tabs');
    if(bar)bar.scrollLeft=el.offsetLeft-(bar.clientWidth-el.offsetWidth)/2;
  }
  ['inicio','rumores','movimientos','plantillas','ligas','partidos','agentes','stats','mapa','favoritos','admin'].forEach(v=>{
    document.getElementById('view-'+v).style.display=v===t?(v==='inicio'?'':'block'):'none';
  });
  if(t==='inicio') { renderInicio(); }else clearInterval(starTimer);
  if(t==='favoritos'){drawFavorites();homeLoad()}
  if(t==='rumores') { renderRumoresImpl(); _rumoresDirty = false; }
  if(t==='plantillas') { populateFpTemporadaSelect();renderPlantillasImpl(); _plantillasDirty = false; }
  if(t==='ligas') { renderLigas(); }
  if(t==='partidos') drawTab(t,'actas',()=>{populatePartidosCompSelect();loadAllPartidosIfNeeded();});
  if(t==='agentes') { populateFaNacionalidadSelect(); renderAgentes(); }
  if(t==='stats') drawTab(t,'graficos',()=>{populateStatsLigaSelect();renderStatsDashboard();});
  if(t==='movimientos') { populateStatsLigaSelect(); renderMovImpl(); _movDirty = false; }
  if(t==='mapa') drawTab(t,'mapas',()=>renderMapaView());
  if(t==='admin') { radarRender(); initAdminCollapsibles(); populateAllPlayerList(true); setTimeout(phRefreshStats, 300); renderAdminRecentEntries(); renderQaExistingCareer(); renderAdminTrophyReview(); renderAdminCompetitions(); renderBackupsList(); br38.action('list'); }

  navPush(null);
}

function getDtBadgeHtml() {
  return '<span class="badge" style="background:var(--c-gray-bg);color:var(--text-sub);padding:2px 6px;font-size:10px;margin-left:4px;border:1px solid var(--border);">DT</span>';
}

// Carga progresiva compartida por las listas públicas. Un observador por lista,
 // sin listeners de scroll continuos. El botón permite cargar manualmente con teclado.
const radarListPagers=new Map();
function radarStopPager(key){
  const old=radarListPagers.get(key);
  if(!old)return;
  radarListPagers.delete(key);
  old.observer?.disconnect();
  old.tail?.remove();
}
function radarStopAllPagers(){
  for(const key of [...radarListPagers.keys()])radarStopPager(key);
}
function radarScrollPager({key,view,host,shown,total,step=20,append,update,label='registros',tableCols=0}){
  radarStopPager(key);
  if(shown>=total||!host)return;
  const tail=document.createElement(tableCols?'tr':'div');
  tail.className='radar-scroll-tail';
  const inner=tableCols?document.createElement('td'):tail;
  if(tableCols){inner.colSpan=tableCols;tail.append(inner);}
  const button=document.createElement('button');
  button.type='button';button.className='radar-scroll-more';
  inner.append(button);host.append(tail);
  let count=shown,busy=false;
  const state={tail,observer:null,view};
  radarListPagers.set(key,state);
  const active=()=>radarListPagers.get(key)===state&&tail.isConnected&&currentTab===view&&tail.getClientRects().length>0;
  const text=()=>{button.textContent='Mostrados '+count+' de '+total+' '+label+' · Cargar más';button.disabled=false;};
  const arm=()=>{
    if(typeof IntersectionObserver==='undefined'||!active())return;
    state.observer?.disconnect();
    state.observer=new IntersectionObserver((entries,observer)=>{
      if(observer!==state.observer||!entries.some(e=>e.isIntersecting)||!active()||busy)return;
      load();
    },{root:null,rootMargin:'380px 0px',threshold:0});
    state.observer.observe(tail);
  };
  function load(){
    if(!active()||busy||count>=total)return;
    busy=true;button.disabled=true;state.observer?.disconnect();state.observer=null;
    const next=Math.min(total,count+step);
    try{
      append(count,next,tail);
      if(radarListPagers.get(key)!==state)return; // la vista se ha vuelto a dibujar
      count=next;
      if(update)update(count);
      if(count>=total){radarStopPager(key);return;}
      text();
    }catch(error){
      console.error('Error cargando más '+label,error);
      button.textContent='No se pudo cargar más · Reintentar';button.disabled=false;
      return; // si falla, no se reintenta automáticamente
    }finally{busy=false;}
    requestAnimationFrame(arm);
  }
  button.addEventListener('click',load);
  text();arm();
}
function radarPagedHTML({key,view,host,rows,limit,render,step=20,label,tableCols=0}){
  radarStopPager(key);
  const shown=Math.min(rows.length,Math.max(step,Number(window[limit])||step));
  host.innerHTML=render(rows.slice(0,shown));
  radarScrollPager({key,view,host,shown,total:rows.length,step,label,tableCols,
    append:(from,to,tail)=>tail.insertAdjacentHTML('beforebegin',render(rows.slice(from,to))),
    update:count=>{window[limit]=count;}});
}
// Una búsqueda pendiente de debounce no debe activar una página de la lista antigua.
for(const type of ['input','change'])document.addEventListener(type,event=>{
  const id=event.target?.id;
  const filters={
    sr:'rumores','fr-equipo':'rumores','fr-fiab':'rumores',
    sm:'movimientos','fm-tipo':'movimientos','fm-equipo':'movimientos','fm-liga':'movimientos',
    sp:'plantillas','sp-equipo':'plantillas','fp-comp':'plantillas','fp-temporada':'plantillas','radar-team-mode':'plantillas',
    'fa-search':'agentes','fa-equipo-search':'agentes','fa-posicion':'agentes','fa-nacionalidad':'agentes',
    'lg-search':'ligas','br-query':'rankings'
  };
  if(filters[id])radarStopPager(filters[id]);
},true);
window.rumorLimit = 20;

let _rumoresDirty = true;
function renderRumores(){
  if (currentTab !== 'rumores') { _rumoresDirty = true; return; }
  _rumoresDirty = false;
  renderRumoresImpl();
}
function renderRumoresImpl(){
  radarStopPager("rumores");
  prepareRumorChoices();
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
  const renderBatch=items=>items.map(r=>`
    <div class="rumor-card" onclick="viewRumor(${r.id})">
      <div class="card-actions">
        <button class="card-action-btn edit" onclick="event.stopPropagation(); editRumor(${r.id})" title="Editar Rumor"><svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>
        <button class="card-action-btn del" onclick="event.stopPropagation(); delRumor(${r.id})" title="Eliminar Rumor"><svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12"></path></svg></button>
      </div>
      <div class="rh">
        ${brPhoto(r.jugador)}
        <div class="rumor-info">
          <div class="rplayer">${mEsc(r.jugador)} ${playerFlags(r.jugador)} ${r.isDt ? getDtBadgeHtml() : ''}</div>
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
        <span class="rdate">${formatDisplayDate(r.fecha)}</span>
        <span style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <button type="button" class="r2m-btn" onclick="event.stopPropagation(); openRumorToMov(${r.id})" title="Convertir este rumor en un movimiento oficial">✓ Pasar a movimiento</button>
          <button type="button" class="r2m-btn r2m-btn-close" onclick="event.stopPropagation(); openRumorClose(${r.id})" title="Dar el rumor por terminado sin crear movimiento y decidir qué fuentes acertaron">Cerrar rumor</button>
          <span style="font-size:12px;color:var(--text-sub)">${r.fuente||''}</span>
        </span>
      </div>
    </div>
  `).join('');

  radarPagedHTML({key:'rumores',view:'rumores',host:el,rows:list,limit:'rumorLimit',render:renderBatch,label:'rumores'});
}

window.movLimit = 20;  
window.plantillasLimit = 20;

let _movDirty = true;
function renderMov(){
  if (currentTab !== 'movimientos') { _movDirty = true; return; }
  _movDirty = false;
  renderMovImpl();
}
function renderMovImpl(){
  radarStopPager("movimientos");
  document.getElementById("view-movimientos").classList.toggle("radar-paid-market",isPremiumUser());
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
    if(q&&!matchesText(m,m.jugador+m.origen+m.destino,q)) return false;
    return true;
  });

  const tb=document.getElementById('mov-tbody');
  if(!rows.length){
    tb.innerHTML=`<tr><td colspan="8" class="empty">Aún no hay movimientos registrados.</td></tr>`;
    return;
  }

  let sorted = getSortedMovements(rows);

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
  const bc={Alta:'b-alta',Baja:'b-baja',Renovación:'b-renovacion',Traspaso:'b-traspaso',Cesión:'b-cesion','Retorno cesión':'b-cesion'};
  const ini=s=>s.split(' ').slice(0,2).map(w=>w[0]||'').join('').toUpperCase();

  const renderBatch=items=>items.map(m=>`<tr class="${groupStartIds.has(m.id) ? 'mov-group-start' : ''}" style="${m.compensada ? 'opacity:0.7;' : ''}">
    <td data-label="Jugador"><div class="player-cell">${playerAvatarHtml(m.jugador, ini(m.jugador))}<span style="font-weight:600; cursor:pointer; color:var(--c-blue);" onclick="showPlayerPage('${m.jugador.replace(/'/g,"\\'")}')">${m.jugador}</span> ${m.isDt ? getDtBadgeHtml() : ''}</div></td>
    <td data-label="Tipo"><span class="badge ${bc[m.tipo]||'b-falta'}">${m.tipo}</span>${m.compensada ? ' <span title="Destino pendiente de confirmar" style="font-size:10px;color:var(--text-sub);">·sin destino</span>' : ''}</td>
    <td data-label="De" class="radar-move-club"><div class="radar-move-club-inner">${teamLogosMultiHtml(m.origen, 'sm')}<span>${teamNameDisplay(m.origen)}</span></div></td>
    <td data-label="A" class="radar-move-club"><div class="radar-move-club-inner">${teamLogosMultiHtml(m.destino, 'sm')}<span>${teamNameDisplay(m.destino)}</span></div></td>
    <td data-label="Contrato"><span style="background:var(--c-gray-bg); padding:4px 8px; border-radius:6px; font-size:12px; font-weight:500;">${m.contrato||'—'}</span></td>
    <td data-label="Salario" class="radar-salary-cell">${isPremiumUser()?(m.salario?maskSalary(m.salario):'<span class="salary-na" title="No hay dato salarial registrado">—</span>'):'<span class="salary-na" title="Consulta de salarios con acceso Premium">—</span>'}</td>
    <td data-label="Fecha" class="radar-move-date">${formatDisplayDate(m.fecha)}${radarPublicSource(m)}</td>
    <td data-label="Acciones">
      <div class="td-actions">
        ${m.tipo === 'Cesión' && (getActiveLoan(m.jugador) || {}).id === m.id ? `<button class="action-btn" onclick="openLoanReturn(${m.id})" title="Registrar retorno de la cesión" aria-label="Registrar retorno de la cesión">↩</button>` : ''}
        <button class="action-btn" onclick="editMov(${m.id})" title="Editar"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>
        <button class="action-btn del" onclick="delMov(${m.id})" title="Eliminar"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"></path></svg></button>
      </div>
    </td>
  </tr>`).join('');

  radarPagedHTML({key:'movimientos',view:'movimientos',host:tb,rows:sorted,limit:'movLimit',render:renderBatch,label:'movimientos',tableCols:8});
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

function renamePlayerEverywhere(oldName, newName) {
  const oldKey = (oldName || '').trim().toLowerCase();
  const newKey = (newName || '').trim().toLowerCase();
  if (!oldKey || !newKey || oldKey === newKey) return;

  if (PLAYER_INFO[oldKey] && !PLAYER_INFO[newKey]) {
    PLAYER_INFO[newKey] = PLAYER_INFO[oldKey];
  }
  delete PLAYER_INFO[oldKey];

  ['em_player_notes', 'em_player_career'].forEach(storageKey => {
    try {
      const raw = storageKey === 'em_player_career' ? getCareerData() : JSON.parse(localStorage.getItem(storageKey) || '{}');
      if (raw[oldKey] !== undefined && raw[newKey] === undefined) {
        raw[newKey] = raw[oldKey];
      }
      delete raw[oldKey];
      if(storageKey === 'em_player_career') saveCareerData(raw); else localStorage.setItem(storageKey, JSON.stringify(raw));
    } catch(e) {}
  });

  movements.forEach(m => { if (m.jugador && m.jugador.trim().toLowerCase() === oldKey) m.jugador = newName; });
  rumors.forEach(r => { if (r.jugador && r.jugador.trim().toLowerCase() === oldKey) r.jugador = newName; });
  rumorsResolved.forEach(r => { if (r.jugador && r.jugador.trim().toLowerCase() === oldKey) r.jugador = newName; });

  Object.keys(ROSTERS).forEach(team => {
    ROSTERS[team].forEach(p => { if (p.n && p.n.trim().toLowerCase() === oldKey) p.n = newName; });
  });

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

let _plantillasDirty = true;
function renderPlantillas(){
  if (currentTab !== 'plantillas' || document.querySelector('.pj-page.open')) { _plantillasDirty = true; return; }
  _plantillasDirty = false;
  renderPlantillasImpl();
}
// La lista histórica fija de clubes no determina su competición actual.
function hasEuroLeague(comps){
  return (comps || []).some(c=>normText(c).replace(/\s/g,'')==='euroleague');
}
const teamBaseOrder=new Intl.Collator('es',{sensitivity:'base'});
const teamExactOrder=new Intl.Collator('es');
function teamNameOrder(a,b){
  return teamBaseOrder.compare(a,b)||teamExactOrder.compare(a,b);
}
function teamHistoryLookup(year){
  const entries=new Map();
  for(const [name,history] of Object.entries(TEAM_COMP_HISTORY)){
    const key=name.trim().toLowerCase();
    if(!entries.has(key))entries.set(key,history);
  }
  return name=>entries.get(name.trim().toLowerCase())?.find(e=>compHistoryEntryCoversYear(e,year))?.comps||[];
}
// Índice de presentación. Las renovaciones no terminan una cesión.
function rosterLoanLookup(historical){
  const latest=new Map(),aliases=new Map(),careers=historical?{}:getCareerData();
  const key=s=>String(s||'').trim().toLowerCase();
  if(!historical){
    for(const [club,list] of Object.entries(TEAM_ALIASES)){
      for(const a of list||[])if(a?.nombre)aliases.set(key(a.nombre),club);
    }
    for(const m of activeMovements()){
      if(!m.jugador||!['Alta','Baja','Traspaso','Cesión','Retorno cesión'].includes(m.tipo))continue;
      const k=key(m.jugador),prev=latest.get(k),date=movDateValue(m.fecha);
      if(!prev||date>movDateValue(prev.fecha)||(date===movDateValue(prev.fecha)&&m.id>prev.id))latest.set(k,m);
    }
  }
  const club=t=>aliases.get(key(t))||t;
  const teams=s=>String(s||'').split(',').map(t=>t.trim()).filter(t=>t&&t!=='—').map(club);
  return (p,t)=>{
    if(!p?.n||p.isCoach||p.c?.startsWith?.('DT'))return null;
    const k=key(p.n),m=latest.get(k),here=key(club(t));
    if(m?.tipo==='Cesión'){
      const from=teams(m.origen),to=teams(m.destinoReal||m.destino);
      if(to.some(n=>key(n)===here))return {out:false,label:from.length?'Cedido por '+from.join(', '):'Cedido'};
      if(from.some(n=>key(n)===here)&&to.length)return {out:true,label:'Cedido a '+to.join(', ')};
    }
    if(!historical&&m&&m.tipo!=='Cesión')return null;
    if(p.vinculo==='cedido'||(!historical&&!m&&(careers[k]||[]).some(s=>s.vinculo==='cedido'&&!s.to&&key(club(s.team))===here&&(!s.from||+s.from<=getCurrentSeasonEndYear()))))
      return {out:false,label:'Cedido'};
    return null;
  };
}
function rosterLoanBadge(loan){
  return loan?'<span style="display:block;white-space:normal;overflow-wrap:anywhere;font-size:12px;line-height:1.4;font-weight:700;color:var(--c-amber);margin-top:3px">'+mEsc(loan.label)+'</span>':'';
}
function renderPlantillasImpl(appendFrom=0){
  radarStopPager("plantillas");
  const mode = document.getElementById('radar-team-mode');
  if (mode && mode.value === 'directory' && !document.getElementById('sp').value.trim()) {
    const q = normText(document.getElementById('sp-equipo').value).trim();
    const comp = document.getElementById('fp-comp').value;
    const year = Number(document.getElementById('fp-temporada').value) || null;
    const leagues = new Map(),historyFor=year?teamHistoryLookup(year):null;
    const teams = getAllTeams().filter(t => {
      if ((isTeamDisolved(t) && !isAdmin()) || (q && !teamMatchesSearchQuery(t,q))) return false;
      const comps=year ? historyFor(t) : TEAM_COMPETITIONS[t] || [];
      if (comp && !comps.includes(comp)) return false;
      leagues.set(t,comps);
      return true;
    });
    const label=t=>year ? getTeamNameForYear(t,year) : t;
    const euro=new Set(teams.filter(t=>hasEuroLeague(leagues.get(t))));
    teams.sort((a,b)=>Number(euro.has(b))-Number(euro.has(a)) || teamNameOrder(label(a),label(b)));
    const limit=Math.max(window.plantillasLimit||20,euro.size);
    const root = document.getElementById('plantillas-list');
    root.replaceChildren();
    const count = document.createElement('p'); count.className='radar-directory-count'; count.textContent=teams.length ? 'Mostrando '+Math.min(limit,teams.length)+' de '+teams.length+' equipos' : 'Sin coincidencias. Prueba otra competición o limpia los filtros.'; root.append(count);
    const grid=document.createElement('div'); grid.className='radar-team-grid'; root.append(grid);
    const addCards=(from,to)=>{
    for (const t of teams.slice(from,to)) {
      const a=document.createElement('a'); a.className='radar-team-card'; a.href=navPageUrl({type:'equipo',id:t,season:year});
      const logo=document.createElement('div'); logo.innerHTML=teamLogoHtml(t,'lg',year); a.append(logo);
      const body=document.createElement('div'); const title=document.createElement('strong'); title.textContent=year ? getTeamNameForYear(t,year) : t; body.append(title);
      const sub=document.createElement('small'); sub.textContent=leagues.get(t).join(' · ') || 'Equipo'; body.append(sub);
      a.append(body);
      const arrow=document.createElement('span');arrow.textContent='›';a.append(arrow);
      a.addEventListener('click',e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();showTeamPage(t,year);}); grid.append(a);
    }
    };
    const displayed=Math.min(limit,teams.length);
    addCards(0,displayed);
    radarScrollPager({key:'plantillas',view:'plantillas',host:root,shown:displayed,total:teams.length,label:'equipos',
      append:(from,to)=>addCards(from,to),update:n=>{window.plantillasLimit=n;count.textContent='Mostrando '+n+' de '+teams.length+' equipos';}});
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
  const compsFor=isHistorical?teamHistoryLookup(seasonYear):t=>TEAM_COMPETITIONS[t]||[];
  const byTeam=new Map(allTeams.map(t=>[t,compsFor(t)]));
  const names=new Map(allTeams.map(t=>[t,isHistorical?getTeamNameForYear(t,seasonYear):t]));
  const displayName=t=>names.get(t);
  const euro=new Set(allTeams.filter(t=>hasEuroLeague(byTeam.get(t))));
  const teams=allTeams.sort((a,b)=>Number(euro.has(b))-Number(euro.has(a))||teamNameOrder(displayName(a),displayName(b)));
  const related=new Map();
  if(!isHistorical)for(const [parent,children] of Object.entries(TEAM_ASSOCIATES)){
    for(const child of children||[])if(!related.has(child))related.set(child,parent);
  }
  const includePlayer=p=>!qPlayer||normText(p.n).includes(qPlayer);
  const matchingRumors=qPlayer?rumors.filter(r=>normText(r.jugador).includes(qPlayer)):rumors;
  const departures=isHistorical?[]:movements.filter(m=>!m.cancelado&&m.origen!=='—'&&
    (m.tipo==='Baja'||m.tipo==='Traspaso'||(m.tipo==='Alta'&&!m.emparejada))&&
    (!m.compensada||m.destinoReal)&&(!qPlayer||normText(m.jugador).includes(qPlayer)));
  let html = '';
  let shownTeamsCount = 0;
  let hiddenTeamsCount = 0;
  const prefixTeams=[];

  const histRosterIndex = isHistorical ? buildHistoricalRosterIndex(seasonYear) : null;
  const lookupLoan=rosterLoanLookup(isHistorical);
  teams.forEach((t, index) => {

    const teamDisolved = isTeamDisolved(t);
    if (teamDisolved && !isAdmin()) return;

    if(qTeam && !teamMatchesSearchQuery(t, qTeam)) return;

    if(qComp) {
      const comps = byTeam.get(t);
      if(!comps.includes(qComp)) return;
    }

    const _buildPlayers = () => {
      const source=isHistorical ? getHistoricalRoster(t, seasonYear, histRosterIndex) : (ROSTERS[t] || []);
      let pl=sortRosterList(qPlayer?source.filter(includePlayer):source);

      if (!isHistorical) {
        const mirrored = [];
        new Set([related.get(t),...getAssociatedTeams(t)].filter(Boolean)).forEach(relatedTeam => {
          (ROSTERS[relatedTeam] || []).forEach(p => {
            if (p.dualTeam === t && includePlayer(p)) mirrored.push(Object.assign({}, p, { _mirrorFrom: relatedTeam }));
          });
        });
        if (mirrored.length) pl = [...pl, ...mirrored];
      }
      return pl;
    };
    const _buildRumors = () => isHistorical ? [] : matchingRumors.filter(r => r.destino.includes(t) || r.origen.includes(t));

    const _buildBajas=()=>departures.filter(m=>m.origen.includes(t));
    let players,teamRumors,teamBajas;
    if(qPlayer){
      players=_buildPlayers();teamRumors=_buildRumors();teamBajas=_buildBajas();
      if(!players.length&&!teamRumors.length&&!teamBajas.length)return;
    }

    if (shownTeamsCount >= window.plantillasLimit) { hiddenTeamsCount++; return; }
    shownTeamsCount++;
    if(shownTeamsCount<=appendFrom){prefixTeams.push(t);return;}
    if (!qPlayer) { players = _buildPlayers(); teamRumors = _buildRumors(); teamBajas = _buildBajas(); }

    const contractEnd=String(seasonYear||getCurrentSeasonEndYear());
    const expiring=players.filter(p=>p.c&&p.c.includes(contractEnd)).length;
    const isSearchActive = qPlayer.length > 0 || qTeam.length > 0;
    const isOpen = index === 0 || isSearchActive ? 'open' : '';

    const escTeam = t.replace(/'/g, "\\'");
    const teamComps = isHistorical ? getTeamCompsForYear(t, seasonYear) : (TEAM_COMPETITIONS[t] || []);
    const compBadgesHtml = teamComps.map(c => compBadgeHtml(c, isHistorical ? seasonYear : null)).join('');

    html+=`
    <details class="eq-section" data-radar-team="${mEsc(t)}" ${isOpen}>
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
            ${isHistorical ? `<span class="count-pill" style="background:var(--c-blue-bg); color:var(--c-blue);">${radarIcon('calendar')} Temporada ${seasonEndYearToLabel(seasonYear)}</span>` : ''}
            ${players.length > 0 ? `<span class="count-pill">${players.length} Jugadores</span>` : '<span class="count-pill">Plantilla Vacía</span>'}
            ${expiring > 0 ? `<span class="count-pill warn">${expiring} Exp. ${contractEnd}</span>` : ''}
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
            const isCoach = !!(p.isCoach||p.isDt||/^DT\b/i.test(p.c||''));
            const exp26=p.c&&p.c.includes(contractEnd) && !isCoach;

            if (isHistorical) {
              const vinculoTag = p.vinculo === 'cedido'
                ? `<span class="pc-type" style="color:var(--c-amber); font-weight:700;">${radarIcon('swap')} CEDIDO</span>`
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

            const loan=lookupLoan(p,t);
            const loanedOut=loan?.out;
            const isMirror = !!p._mirrorFrom;
            const cardOpacity = (loanedOut || isMirror) ? '0.75' : '1';
            const dualTag = isMirror ? `<span class="pc-type" style="color:var(--c-purple); font-weight:700;">${radarIcon('link')} DOBLE FICHA (${p._mirrorFrom.toUpperCase()})</span>` : '';
            const extraTag=rosterLoanBadge(loan);

            const editTeam = isMirror ? p._mirrorFrom : t;
            const realIndex = isMirror ? ROSTERS[p._mirrorFrom].findIndex(x => x.n === p.n) : ROSTERS[t].indexOf(p);
            const escEditTeam = editTeam.replace(/'/g, "\\'");

            const posicion = isCoach ? '' : (getPlayerInfo(p.n).posicion || '').trim();

            return `
            <div class="player-card has-edit" style="opacity: ${cardOpacity}; ${isMirror ? 'border-style:dashed;' : ''}">
              <div class="pc-info" style="cursor:pointer;" onclick="showPlayerPage('${p.n.replace(/'/g,"\\'")}')">
                <span class="pc-name" style="color:var(--c-blue)">${p.n}</span>
                ${posicion ? `<span class="pc-pos">${posicion}</span>` : ''}
                ${isCoach ? `<span class="pc-type">Entrenador</span>` : (dualTag + extraTag)}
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
                    <span class="pc-type" style="color:var(--text-sub)">${isRetiro ? 'Se retira' : `Destino: ${destinoMostrado}`}</span>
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

  if(appendFrom){
    const existing=[...el.querySelectorAll(':scope > .eq-section')].map(e=>e.dataset.radarTeam);
    if(existing.length!==appendFrom||prefixTeams.length!==appendFrom||existing.some((t,i)=>t!==prefixTeams[i])){
      renderPlantillasImpl(0);return;
    }
    el.insertAdjacentHTML('beforeend',html);
  }else el.innerHTML=html||'<div class="empty">No se encontraron equipos ni jugadores que coincidan con la búsqueda.</div>';
  if(hiddenTeamsCount>0)radarScrollPager({key:'plantillas',view:'plantillas',host:el,shown:shownTeamsCount,total:shownTeamsCount+hiddenTeamsCount,label:'equipos',
    append:(from,to)=>{window.plantillasLimit=to;renderPlantillasImpl(from);}});

}

let _modalSnapshots = {};
function _serializeModalInputs(id) {
  const m = document.getElementById(id);
  if (!m) return '';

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

    if (!editingMovId && !document.getElementById('m-fecha').value) document.getElementById('m-fecha').value = getTodayYMD();
    if (_playerListDirty) _buildPlayerList();
    mApplyTipoUI(); mUpdatePlayerCard(); mRefreshPreview();
  }
  if (id === 'modal-r') { if (_playerListDirty) _buildPlayerList(); rApplyUI(); rUpdatePlayerCard(); }
  m.style.display='flex';
  if(id==='modal-match-stats')m.classList.add('active');
  else setTimeout(()=>m.classList.add('active'),10);

  setTimeout(()=>snapshotModalInputs(id), 20);
}

function closeModal(id, silent){
  const m = document.getElementById(id);
  m.classList.remove('active');
  setTimeout(()=>{if(!m.classList.contains('active'))m.style.display='none'},300);
  delete _modalSnapshots[id];
  if(id==='modal-r') clearRForm();
  if(id==='modal-m') clearMForm();
  if(id==='modal-r2m') r2mState = null;
  if(id==='modal-rclose') rcloseState = null;
  if(id==='modal-p') editingPlayerInfo = null;
  if(id==='modal-eq' || id==='modal-neweq') editingTeamName = null;

  if (id === 'modal-eq' && pendingTeamEditReturn) {
    const origin = pendingTeamEditReturn;
    pendingTeamEditReturn = null;
    setTimeout(() => openLigaPage(origin.compKey, origin.seasonYear), 300);
  }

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

  document.getElementById('det-jugador').innerHTML = brPhoto(r.jugador)+' '+mEsc(r.jugador)+' '+playerFlags(r.jugador) + (r.isDt ? ' <span class="badge" style="background:var(--c-gray-bg);color:var(--text-sub);font-size:12px;border:1px solid var(--border);">Entrenador</span>' : '');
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

const R_SOURCE_NAMES = { eurohoops:'Eurohoops', encestando:'Encestando', sportando:'Sportando', basketnews:'BasketNews', gigabasket:'Gigabasket', mundoacb:'MundoACB', acb:'ACB', marca:'Marca', as:'AS', mundodeportivo:'Mundo Deportivo', sport:'Sport', eurosport:'Eurosport', hoopsrumors:'HoopsRumors', espn:'ESPN', twitter:'X', x:'X', instagram:'Instagram', basketuniverso:'Basket Universo', solobasket:'Solobasket', superbasket:'Superbasket', hoopshype:'HoopsHype', bleacherreport:'Bleacher Report', lequipe:"L'Équipe", gazzetta:'Gazzetta', sport24:'Sport24', sdna:'SDNA' };
const R_PHRASES = ['Interés confirmado', 'Oferta sobre la mesa', 'Negociaciones avanzadas', 'Cerca de cerrar', 'Salida probable', 'Sin acuerdo aún'];
let _rPlayerTimer = null;
let _rSfTimer = null;

function movDateValue(f) {
  if (!f || f === 'Reciente' || f === 'Hoy') return '0000-00-00';
  return f;
}

function renderRumorSourcesPanel() {
  const body = document.getElementById('rumor-sources-body');
  const sum = document.getElementById('rumor-sources-summary');
  if (!body) return;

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

function mEl(id) { return document.getElementById(id); }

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

}

function copyTeamLink(team) {
  const url = location.origin + '/equipo/' + encodeURIComponent(team) + (currentEqpTeam===team && eqpSeasonYear ? '/'+eqpSeasonYear : '');
  navigator.clipboard.writeText(url).then(() => showToast('🔗 Enlace del equipo copiado'))
    .catch(() => showToast('No se pudo copiar el enlace'));
}

let editingTeamAssociates = [];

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
  if (logo) return `<img class="${cls}" src="${mEsc(logo)}" alt="${mEsc(team)}" loading="lazy" decoding="async" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='flex';">
    <div class="team-logo-placeholder" style="display:none; width:${sz}; height:${sz};">${mEsc((team[0]||'?').toUpperCase())}</div>`;
  return `<div class="team-logo-placeholder" style="width:${sz}; height:${sz};">${mEsc((team[0]||'?').toUpperCase())}</div>`;
}

function getCompetitionLogo(compKey) {
  return COMPETITION_LOGOS[compKey] || null;
}

function getCompetitionLogoForYear(compKey, year) {
  const hist = COMPETITION_LOGO_HISTORY[compKey];
  if (hist && hist.length && year) {
    const match = hist.find(e => parseSeasonEndYear(e.season) === year);
    if (match && match.logo) return match.logo;
  }
  return getCompetitionLogo(compKey);
}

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
  return `<img class="${cls}" src="${mEsc(logo)}" alt="${mEsc(compKey)}" loading="lazy" decoding="async" onerror="this.style.display='none';">`;
}

function compBadgeHtml(compKey, year, extraStyle) {
  if (!compKey) return '';
  const cfg = getAllCompetitions().find(x => x.key === compKey);
  const cls = cfg && cfg.cls ? ' ' + cfg.cls : '';
  const logo = year ? getCompetitionLogoForYear(compKey, year) : getCompetitionLogo(compKey);
  const displayName = year ? getCompetitionNameForYear(compKey, year) : compKey;
  const logoHtml = logo ? `<img class="comp-badge-logo" src="${mEsc(logo)}" alt="" loading="lazy" decoding="async" onerror="this.style.display='none';">` : '';
  const style = extraStyle ? ` style="${extraStyle}"` : '';
  return `<span class="comp-badge${cls}"${style}>${logoHtml}${displayName}</span>`;
}

function stintsOverlapYears(a, b) {
  const aRange = stintSeasonRange(a.from || 0, a.to || a.from || 9999);
  const bRange = stintSeasonRange(b.from || 0, b.to || b.from || 9999);
  return aRange.start <= bRange.end && bRange.start <= aRange.end;
}
function isNestedVinculo(v) {
  return v === 'two_way' || v === 'cedido';
}
// La ficha y el editor usan la misma cronología. Las fechas inferidas
// solo se usan para ordenar, nunca para reescribir los años que introdujo el editor.
function orderedCareer(name,list,dates=new Map()) {
  const clean=v=>String(v||'').trim().toLowerCase();
  const names=new Set([name,...(getPlayerInfo(name).prevNames||[])].map(clean));
  const club=t=>normText(resolveTeamAlias(t||'')?.canonical||t||'').trim();
  const base=list.slice().sort((a,b)=>(+a.from||0)-(+b.from||0)||(a.order??0)-(b.order??0));
  const steps=activeMovements().filter(m=>names.has(clean(m.jugador))&&/^(Alta|Traspaso|Cesión|Retorno cesión|Baja)$/.test(m.tipo)&&/^\d{4}-\d\d-\d\d/.test(m.fecha))
    .map(m=>({from:club(m.origen),to:m.tipo==='Baja'?'':club(m.destino),day:m.fecha.slice(0,10),type:m.tipo}))
    .filter(x=>x.from!==x.to).sort((a,b)=>a.day.localeCompare(b.day));
  const ranks=new Map(),entered=new Set(),left=new Set();
  let i=0,lastDestination=null;
  while(i<steps.length){
    const same=[steps[i++]];
    while(i<steps.length&&steps[i].day===same[0].day)same.push(steps[i++]);
    let seq=0,previous='';
    while(same.length){
      let ix=previous?same.findIndex(m=>m.from===previous):-1;
      if(ix<0)ix=same.findIndex(x=>!same.some(y=>y.to&&y.to===x.from));
      const m=same.splice(Math.max(0,ix),1)[0],year=+m.day.slice(0,4);
      const key=Number(m.day.replaceAll('-',''))*1000+seq;
      seq+=2;previous=m.to;
      const at=t=>base.filter(s=>s.rol!=='Entrenador'&&+s.from===year&&[s.team,s.aliasNombre].filter(Boolean).some(v=>club(v)===t));
      if(m.from){
        const src=at(m.from).find(s=>!left.has(s)&&(!s.to||+s.to===year))||
          base.slice().reverse().find(s=>s.rol!=='Entrenador'&&+s.from<year&&+s.to===year&&club(s.team)===m.from&&!left.has(s));
        if(src){
          if(!ranks.has(src))ranks.set(src,key);
          if(m.type!=='Cesión'){
            left.add(src);dates.set(src.id,{...dates.get(src.id),exit:m.day});
          }
        }
      }
      if(!m.to){if(lastDestination&&club(lastDestination.team)===m.from)lastDestination=null;continue}
      lastDestination=null;
      if(m.type==='Retorno cesión'){
        const parent=base.slice().reverse().find(s=>s.from<=year&&!s.to&&!isNestedVinculo(s.vinculo)&&club(s.team)===m.to);
        if(parent){ranks.set(parent,key+1);lastDestination=parent;continue}
      }
      const dst=at(m.to).find(s=>!entered.has(s)&&!left.has(s));
      if(dst){lastDestination=dst;entered.add(dst);ranks.set(dst,key+1);dates.set(dst.id,{...dates.get(dst.id),enter:m.day})}
    }
  }
  // Para grupos sin movimientos fiables se respeta el orden manual.
  const sorted=base.slice();
  for(const year of new Set(base.map(s=>+s.from||0))){
    const places=base.map((s,i)=>(+s.from||0)===year&&ranks.has(s)?i:-1).filter(i=>i>=0);
    const known=places.map(i=>base[i]).sort((a,b)=>ranks.get(a)-ranks.get(b));
    places.forEach((slot,i)=>sorted[slot]=known[i]);
  }
  // Un destino vigente con fecha queda por delante de las etapas ya
  // cerradas de ese año. Un retorno recupera el contrato del club de origen.
  if(lastDestination&&!lastDestination.to){
    const from=+lastDestination.from;
    const eventYear=Math.floor(ranks.get(lastDestination)/10000000);
    const last=sorted.findLastIndex(s=>+s.from<=Math.max(from,eventYear)&&s.rol!=='Entrenador'&&(!s.to||+s.to<=eventYear));
    const pos=sorted.indexOf(lastDestination);
    if(pos>=0&&pos<last){sorted.splice(pos,1);sorted.splice(last,0,lastDestination)}
  }
  return sorted;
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

  if (logo) return `<img class="${cls}" src="${mEsc(logo)}" alt="${mEsc(displayName)}" loading="lazy" decoding="async" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='flex';">
    <div class="team-logo-placeholder" style="display:none; width:${sz}; height:${sz};">${(displayName[0]||'?').toUpperCase()}</div>`;
  return `<div class="team-logo-placeholder" style="width:${sz}; height:${sz};">${(displayName[0]||'?').toUpperCase()}</div>`;
}

function teamLogosMultiHtml(str, size) {
  if (str && isNonTeam(str)) {
    const ret = /retirad/i.test(str);
    return `<span title="${ret ? 'Retirado' : 'Agente libre'}" style="display:inline-flex; align-items:center; justify-content:center; width:${size === 'sm' ? '20px' : '28px'}; height:${size === 'sm' ? '20px' : '28px'}; font-size:12px; flex-shrink:0;">${ret ? radarIcon('archive') : '<b>AL</b>'}</span>`;
  }
  if (!str || str === '—') return teamLogoHtml(str || '', size);
  const teams = str.split(',').map(t => t.trim()).filter(Boolean);
  if (teams.length <= 1) return teamLogoHtml(teams[0] || str, size);
  return `<span style="display:inline-flex; align-items:center; gap:3px; flex-shrink:0;">${teams.map(t => teamLogoHtml(t, size)).join('')}</span>`;
}

function getPlayerInfo(name) {
  return PLAYER_INFO[(name || '').toLowerCase()] || {};
}

function getPlayerNationalities(name) {
  const info = getPlayerInfo(name);
  return [info.nacionalidad, info.nacionalidad2].filter(Boolean);
}

function refreshNacionalidadList(){
 const dl=document.getElementById('nacionalidad-list');if(!dl)return;
 const set=new Set(radarCountryIndex().options);
 const remember=v=>{if(typeof v==='string'&&v.trim())set.add(radarCountryName(v));};
 if(isAdmin())for(const info of Object.values(PLAYER_INFO)){remember(info?.nacionalidad);remember(info?.nacionalidad2);}
 for(const info of Object.values(TEAM_INFO))remember(info?.pais);
 setHtmlIfChanged(dl,[...set].sort((a,b)=>a.localeCompare(b,'es')).map(n=>'<option value="'+mEsc(n)+'"></option>').join(''));
}

// Servir retratos directamente desde su origen, sin transformaciones de Vercel.
function photoSrc(src){
  return 'src="'+mEsc(src)+'"';
}

function radarPortrait(name,team,year){
  const info=getPlayerInfo(name);
  const canon=t=>normText(resolveTeamAlias(String(t||''))?.canonical||t).trim();
  const season=v=>{
    const str=String(v||'').trim();
    return /^\d{4}$/.test(str)?Number(str):statsSeasonEnd(str);
  };
  const photos=(Array.isArray(info.fotosHistoria)?info.fotosHistoria:[])
    .filter(p=>p&&radarUrl(p.url)&&p.team&&p.season);
  const matching=team?photos.filter(p=>canon(p.team)===canon(team)&&season(p.season)===Number(year)): [];
  if(matching.length)return {url:radarUrl(matching[0].url),label:matching[0].team+' · '+matching[0].season,verified:true};
  const legacy=String(info.foto||'');
  const main=radarUrl(legacy)||(/^(?:https?:\/\/[^\s]+|data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+)$/i.test(legacy)?legacy:'');
  if(main){
    const tagged=photos.find(p=>radarUrl(p.url)===main);
    return {url:main,label:tagged?tagged.team+' · '+tagged.season:'Foto de archivo · temporada sin identificar',verified:false};
  }
  const fallback=photos.slice().sort((a,b)=>(season(b.season)||0)-(season(a.season)||0))[0];
  return fallback?{url:radarUrl(fallback.url),label:fallback.team+' · '+fallback.season,verified:false}:{url:'',label:'',verified:false};
}

function playerAvatarHtml(name, ini, onclickAttr,team,year) {
  const portrait=radarPortrait(name,team,year);
  const click = onclickAttr || '';
  const cursor = onclickAttr ? 'cursor:pointer;' : '';
  if (portrait.url) {
    return `<div class="av" style="padding:0; overflow:hidden; ${cursor}" ${click}><img ${photoSrc(portrait.url)} alt="${mEsc(name)}" title="${mEsc(portrait.label)}" loading="lazy" decoding="async" style="width:100%; height:100%; object-fit:cover; border-radius:inherit;" data-ini="${mEsc(ini)}" onerror="if(this.parentElement)this.parentElement.textContent=this.dataset.ini;"></div>`;
  }
  return `<div class="av" style="${cursor}" ${click}>${ini}</div>`;
}

// Evitar repetir la normalización de cada registro en cada pulsación.
const searchKeys=new WeakMap();
function matchesText(row,text,q){
  let entry=searchKeys.get(row);
  if(!entry || entry.text!==text){
    entry={text,key:normText(text)};
    searchKeys.set(row,entry);
  }
  return entry.key.includes(q);
}
// Orden estable: coincidencia exacta, prefijo, palabra y finalmente texto.
function radarSearchRank(value,q){
  const n=normText(String(value||'')).trim();
  if(n===q)return 0;
  if(n.startsWith(q))return 1;
  if(n.split(/\s+/).some(t=>t.startsWith(q)))return 2;
  if(n.includes(q))return 3;
  return 4;
}
const radarSearchExpanded=new Map();
function radarSearchInput(){
  radarSearchExpanded.clear();
  radarSearchVisibility(false);
  debouncedRenderGlobalSearch();
}
function radarSearchVisibility(open){
  const field=document.getElementById('global-search'),panel=document.getElementById('global-results');
  panel.style.display=open?'block':'none';
  field.setAttribute('aria-expanded',String(open));
}
function renderGlobalSearch(){
  const field=document.getElementById('global-search'),panel=document.getElementById('global-results');
  const q=normText(field.value).trim();
  if(q.length<2){radarSearchVisibility(false);panel.replaceChildren();return;}
  const E=mEsc;
  const order=(x,y)=>x.rank-y.rank||x.name.localeCompare(y.name,'es');
  const clubs=(clubKey(field.value)?clubMatches(field.value):[]).filter(x=>!M_SPECIAL_TEAMS.includes(x.club))
    .map(({club:t,match,rank})=>({name:t,rank,team:t,display:match,detail:match!==t?'Ahora · '+t:(ROSTERS[t]||[]).length+' en plantilla',kind:'team'})).sort(order);
  const seen=new Set(),people=[];
  for(const [team,players] of Object.entries(ROSTERS))for(const p of players){
    const rank=radarSearchRank(p.n,q),key=normText(p.n);
    if(rank===4||seen.has(key))continue;
    seen.add(key);
    people.push({name:p.n,team,rank,detail:team,tag:p.c||'—',kind:'player'});
  }
  people.sort(order);
  const moves=movements.filter(m=>!m.cancelado&&matchesText(m,[m.jugador,m.origen,m.destino].join(' '),q))
    .map(m=>({name:m.jugador,team:m.destino&&m.destino!=='—'?m.destino:m.origen,rank:radarSearchRank(m.jugador,q),detail:[m.origen,m.destino].filter(t=>t&&t!=='—').join(' → '),tag:m.tipo,kind:'move',date:m.fecha||''}))
    .sort((a,b)=>a.rank-b.rank||b.date.localeCompare(a.date)||a.name.localeCompare(b.name,'es'));
  const rums=rumors.filter(m=>matchesText(m,[m.jugador,m.origen,m.destino,m.desc].join(' '),q))
    .map(m=>({name:m.jugador,team:m.origen,rank:radarSearchRank(m.jugador,q),detail:[m.origen,m.destino].filter(t=>t&&t!=='—').join(' → '),tag:m.fiabilidad||'Sin valorar',id:m.id,kind:'rumor',date:m.fecha||''}))
    .sort((a,b)=>a.rank-b.rank||b.date.localeCompare(a.date)||a.name.localeCompare(b.name,'es'));
  const groups=[['Clubes','team',clubs],['Jugadores','player',people],['Movimientos oficiales','move',moves],['Rumores','rumor',rums]];
  const count=groups.reduce((n,g)=>n+g[2].length,0);
  let html='<div class="radar-search-summary" role="status">'+count+' '+(count===1?'resultado':'resultados')+'</div><div class="search-results-panel">';
  const bc={Alta:'b-alta',Baja:'b-baja',Renovación:'b-renovacion',Traspaso:'b-traspaso',Cesión:'b-cesion','Retorno cesión':'b-cesion'};
  for(const [label,key,items] of groups){
    if(!items.length)continue;
    const limit=radarSearchExpanded.get(key)||3;
    html+='<div class="search-section-title">'+label+' ('+items.length+')</div>';
    for(const row of items.slice(0,limit)){
      const team=row.kind==='team';
      const portrait=team?teamLogoHtml(row.name,'sm'):playerAvatarHtml(row.name,row.name.split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase(),null,row.team,getCurrentSeasonEndYear());
      const tag=row.tag?'<span class="sri-tag '+(bc[row.tag]?'badge '+bc[row.tag]:row.kind==='rumor'?'trust':'')+'">'+E(row.tag)+'</span>':'';
      const emblem=!team&&row.team&&!M_SPECIAL_TEAMS.includes(row.team)?'<span class="sri-club-mark">'+teamLogoHtml(row.team,'sm')+'</span>':'';
      html+='<button type="button" class="search-result-item" data-search-kind="'+row.kind+'" data-search-name="'+E(row.name)+'" data-search-id="'+E(row.id??'')+'"><span class="search-portrait">'+portrait+'</span><span class="sri-copy"><span class="sri-main">'+E(row.display||row.name)+'</span><span class="sri-sub">'+emblem+'<span>'+E(row.detail||'')+'</span></span></span>'+tag+'<span class="sri-arrow" aria-hidden="true">↗</span></button>';
    }
    if(items.length>limit)html+='<button type="button" class="search-show-more" data-search-more="'+key+'">Mostrar más ('+(items.length-limit)+')</button>';
  }
  if(!count)html+='<p class="search-empty">Sin resultados. Prueba otro nombre de jugador o club.</p>';
  panel.innerHTML=html+'</div>';
  radarSearchVisibility(true);
}
document.getElementById('global-results').addEventListener('click',e=>{
  const more=e.target.closest('[data-search-more]');
  if(more){
    const key=more.dataset.searchMore,offset=radarSearchExpanded.get(key)||3;
    radarSearchExpanded.set(key,offset+12);
    renderGlobalSearch();
    document.getElementById('global-results').querySelectorAll('[data-search-kind="'+key+'"]')[offset]?.focus();
    return;
  }
  const b=e.target.closest('[data-search-kind]');
  if(!b)return;
  const kind=b.dataset.searchKind,name=b.dataset.searchName,id=b.dataset.searchId;
  if(kind==='team')goToTeamFromSearch(name);
  else if(kind==='rumor'){clearGlobalSearch();viewRumor(Number(id));}
  else goToPlayerFromSearch(name);
});
document.querySelector('.home-bar').addEventListener('keydown',e=>{
  const input=document.getElementById('global-search'),panel=document.getElementById('global-results');
  if(panel.style.display==='none')return;
  const options=[...panel.querySelectorAll('button')];
  if(!options.length)return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();
    const i=options.indexOf(document.activeElement);
    const next=i<0?(e.key==='ArrowDown'?0:options.length-1):i+(e.key==='ArrowDown'?1:-1);
    if(next<0||next>=options.length)input.focus();else options[next].focus();
  }else if(e.key==='Enter'&&document.activeElement===input){e.preventDefault();options[0].click();}
  else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();clearGlobalSearch();input.focus();}
});
function goToPlayerFromSearch(name) { clearGlobalSearch(); showPlayerPage(name); }
function goToTeamFromSearch(team) { clearGlobalSearch(); showTeamPage(team); }

function clearGlobalSearch() {
  document.getElementById('global-search').value = '';
  radarSearchExpanded.clear();
  radarSearchVisibility(false);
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

document.addEventListener('click', e => {
  if (!e.target.closest('.global-search-wrap') && !e.target.closest('#global-results')) {
    radarSearchVisibility(false);
  }
});

document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
    e.preventDefault();
    document.getElementById('global-search').focus();
    document.getElementById('global-search').select();
  }
  if (e.key === 'Escape') clearGlobalSearch();
});

let toastTimers = {};
let _toastSeq = 0;
const TOAST_MAX_VISIBLE = 4;

function showToast(msg, undoFn, duration = 5000) {

  const id = ++_toastSeq;
  const container = document.getElementById('toast-container');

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

function delMovWithUndo(id) {
  const m = movements.find(x => x.id === id);
  if (!m) return;
  const backup = JSON.parse(JSON.stringify(m));
  movements = movements.filter(x => x.id !== id);
  recomputePlayerRoster(m.jugador);  
  updateStats(); renderMov(); renderPlantillas(); saveData();
  showToast(`🗑 Movimiento de ${m.jugador} eliminado`, () => {
    movements.unshift(backup);
    recomputePlayerRoster(backup.jugador);  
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

let faYear = 'todos';
window.faLimit = 20;

function selectFaYear(btn) {
  document.querySelectorAll('.fa-year-btn').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  faYear = btn.dataset.year;
  window.faLimit = 20;
  renderAgentes();
}

function populateFaNacionalidadSelect(){
 const sel=document.getElementById('fa-nacionalidad');if(!sel)return;
 const cur=radarCountryName(sel.value),set=new Set();
 for(const info of Object.values(PLAYER_INFO)){
  if(info?.nacionalidad)set.add(radarCountryName(info.nacionalidad));
  if(info?.nacionalidad2)set.add(radarCountryName(info.nacionalidad2));
 }
 sel.innerHTML='<option value="">Todas las nacionalidades</option>'+[...set].sort((a,b)=>a.localeCompare(b,'es')).map(n=>'<option value="'+mEsc(n)+'">'+mEsc(n)+'</option>').join('');
 if(set.has(cur))sel.value=cur;
}

function playerMatchesYear(p, year) {
  if (year === 'todos') return true;  
  if (year === 'sin') return !p.c || p.c === '—' || (p.c && !p.c.match(/\d{4}/) && !p.c.startsWith('DT'));  
  return p.c && p.c.includes(year);
}

function renderAgentes() {
  radarStopPager("agentes");
  const expiry=getCurrentSeasonEndYear();
  document.querySelectorAll('.fa-year-btn[data-offset]').forEach(b=>{
    b.textContent=b.dataset.year=String(expiry+Number(b.dataset.offset));
    if(b.classList.contains('on'))faYear=b.dataset.year;
  });
  const q = normText(document.getElementById('fa-search').value);
  const fe = normText(document.getElementById('fa-equipo-search').value).trim();
  const fpos = document.getElementById('fa-posicion') ? document.getElementById('fa-posicion').value : '';
  const fnac = document.getElementById('fa-nacionalidad') ? document.getElementById('fa-nacionalidad').value : '';

  const rows = [];

  const rumorsByPlayer = {};
  rumors.forEach(r => {
    const key = r.jugador.toLowerCase();
    if (!rumorsByPlayer[key]) rumorsByPlayer[key] = [];
    rumorsByPlayer[key].push(r);
  });
  const getPlayerRumors = name => rumorsByPlayer[name.toLowerCase()] || [];

  Object.entries(ROSTERS).forEach(([team, players]) => {
    if (team === 'AGENTES LIBRES' || team === 'RETIRADOS') return;
    if (fe && !teamMatchesSearchQuery(team, fe)) return;
    players.forEach(p => {
      if (!playerMatchesYear(p, faYear)) return;
      if (q && !matchesText(p,p.n,q) && !normText(team).includes(q)) return;
      const isCoach = p.c && p.c.startsWith('DT');
      const playerRumors = getPlayerRumors(p.n);
      rows.push({ name: p.n, team, contrato: p.c || '—', isCoach, rumores: playerRumors, status: 'expira' });
    });
  });

  if (faYear === 'sin' || faYear === 'todos') {
    if (!fe || normText('AGENTES LIBRES').includes(fe)) {
      (ROSTERS['AGENTES LIBRES'] || []).forEach(p => {
        if (q && !normText(p.n).includes(q) && !normText(p.exTeam||'').includes(q)) return;
        const playerRumors = getPlayerRumors(p.n);
        rows.push({ name: p.n, team: p.exTeam || '—', contrato: 'FA', isCoach: p.isDt || false, rumores: playerRumors, status: 'fa' });
      });
    }
  }

  if (faYear === 'sin' || faYear === 'todos') {
    if (!fe || normText('RETIRADOS').includes(fe)) {
      (ROSTERS['RETIRADOS'] || []).forEach(p => {
        if (q && !normText(p.n).includes(q) && !normText(p.exTeam||'').includes(q)) return;
        const playerRumors = getPlayerRumors(p.n);
        rows.push({ name: p.n, team: p.exTeam || '—', contrato: 'RETIRADO', isCoach: p.isDt || false, rumores: playerRumors, status: 'ret' });
      });
    }
  }

  const seen = new Map();
  const deduped = [];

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

  if (fpos || fnac) {
    rows2 = rows2.filter(r => {
      const info = getPlayerInfo(r.name);
      if (fpos && info.posicion !== fpos) return false;
      if (fnac) {
        const nacs = [info.nacionalidad, info.nacionalidad2].filter(Boolean);
        if (!nacs.some(n=>radarCountrySame(n,fnac))) return false;
      }
      return true;
    });
  }

  const summaryEl = document.getElementById('agentes-summary');
  const faCount = rows2.filter(r => r.status === 'fa').length;
  const retCount = rows2.filter(r => r.status === 'ret').length;
  summaryEl.innerHTML = `
    <div style="display:flex; gap:8px; flex-wrap:wrap;">
      <span class="count-pill">${rows2.length} jugadores</span>
      <span class="count-pill warn">${rows2.filter(r=>r.contrato.includes(String(expiry))).length} vencen en ${expiry}</span>
      ${faCount ? `<span class="count-pill" style="background:var(--c-red-bg);color:var(--c-red)">${faCount} agentes libres</span>` : ''}
      ${retCount ? `<span class="count-pill" style="background:var(--c-gray-bg);color:var(--text-sub)">${retCount} retirados</span>` : ''}
      <span class="count-pill" style="background:var(--c-amber-bg);color:var(--c-amber)">${rows2.filter(r=>r.rumores.length>0).length} con rumores</span>
    </div>`;

  const tb = document.getElementById('agentes-tbody');
  if (!rows2.length) {
    tb.innerHTML = `<tr><td colspan="7" class="empty">No hay jugadores que coincidan</td></tr>`;
    return;
  }

  const sortedRows = getSortedAgentes(rows2);
  const ini = s => s.split(' ').slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
  const renderBatch=items=>items.map(r => {
    const info=getPlayerInfo(r.name),age=calcAge(info.fechaNacimiento);
    let contClass, contLabel;
    if (r.status === 'ret') {
      contClass = 'style="background:var(--c-gray-bg);color:var(--text-sub);padding:3px 8px;border-radius:6px;font-size:12px;font-weight:600;"';
      contLabel = 'Retirado';
    } else if (r.status === 'fa') {
      contClass = 'style="background:var(--c-red-bg);color:var(--c-red);padding:3px 8px;border-radius:6px;font-size:12px;font-weight:600;"';
      contLabel = 'Libre';
    } else {
      const exp = r.contrato.includes(String(expiry));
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
      <td><div class="player-cell">${playerAvatarHtml(r.name, ini(r.name), `onclick="showPlayerPage('${safeN}')"`)}<span style="font-weight:600;cursor:pointer;color:var(--c-blue);" onclick="showPlayerPage('${safeN}')">${r.name} ${playerFlags(r.name)}</span>${r.isCoach ? getDtBadgeHtml() : ''}${r.rumores.length?rumorHtml:''}</div></td>
      <td style="font-weight:500">${teamLabel}</td>
      <td><span ${contClass}>${contLabel}</span></td>
      <td>${r.isCoach?'Entrenador':mEsc(info.posicion||'—')}</td><td>${age||'—'}</td>
      <td>${mEsc(getPlayerNationalities(r.name).join(' · ')||'—')}</td>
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

  radarPagedHTML({key:'agentes',view:'agentes',host:tb,rows:sortedRows,limit:'faLimit',render:renderBatch,label:'jugadores',tableCols:7});
}

let currentChart = 'actividad';

function selectChart(btn) {
  document.querySelectorAll('.stat-toggle-btn').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  currentChart = btn.dataset.chart;
  renderChart();
}

function populateStatsLigaSelect() {
  const sel = document.getElementById('stats-liga');
  const fmSel = document.getElementById('fm-liga');
  const cur = sel ? sel.value : '';
  const curFm = fmSel ? fmSel.value : '';
  const allComps = new Set(getAllCompetitions().map(c=>c.key));
  Object.values(TEAM_COMPETITIONS).forEach(comps => comps.forEach(c => allComps.add(c)));
  const opts = `<option value="">Todas las ligas</option>` +
    [...allComps].sort().map(c => `<option value="${c}">${c}</option>`).join('');
  if (sel && setHtmlIfChanged(sel, opts)) { if ([...allComps].includes(cur)) sel.value = cur; }
  if (fmSel && setHtmlIfChanged(fmSel, opts)) { if ([...allComps].includes(curFm)) fmSel.value = curFm; }
}

function getFilteredTeams() {
  const liga = document.getElementById('stats-liga') ? document.getElementById('stats-liga').value : '';
  if (!liga) return null;
  return new Set(
    Object.entries(TEAM_COMPETITIONS)
      .filter(([, comps]) => comps.includes(liga))
      .map(([team]) => team)
  );
}

function parseSeasonEndYear(str) {
  const nums = String(str || '').match(/\d{2,4}/g);
  if (!nums || !nums.length) return null;
  if (nums.length === 1) return nums[0].length === 4 ? parseInt(nums[0], 10) : null;
  let start = nums[0];
  let end = nums[1];
  if (start.length === 2) start = '20' + start;
  const startYear = parseInt(start, 10);
  if (end.length === 4) return parseInt(end, 10);

  const century = Math.floor(startYear / 100) * 100;
  const startLow2 = startYear % 100;
  const endLow2 = parseInt(end, 10);
  let endYear = century + endLow2;
  if (endLow2 < startLow2) endYear += 100;
  return endYear;
}

function getCompHistoryEntryRange(entry) {
  const startY = parseSeasonEndYear(entry.season);
  if (startY == null) return null;
  const endY = entry.seasonTo ? parseSeasonEndYear(entry.seasonTo) : startY;
  if (endY == null) return { lo: startY, hi: startY };
  return { lo: Math.min(startY, endY), hi: Math.max(startY, endY) };
}

function compHistoryEntryCoversYear(entry, year) {
  const range = getCompHistoryEntryRange(entry);
  return !!range && year >= range.lo && year <= range.hi;
}

function getTeamCompsForYear(team, year) {
  if (!team) return [];
  const teamLower = team.trim().toLowerCase();

  const histKey = Object.keys(TEAM_COMP_HISTORY).find(k => k.trim().toLowerCase() === teamLower);
  const hist = histKey ? TEAM_COMP_HISTORY[histKey] : null;
  if (hist && hist.length) {
    const match = hist.find(e => compHistoryEntryCoversYear(e, year));
    if (match) return match.comps || [];
  }

  return [];
}

function getTeamLogoForYear(team, year) {
  const match = findTeamLogoHistoryEntry(team, year);
  if (match) return match.logo;
  return getTeamLogo(team);
}

function findTeamLogoHistoryEntry(team, year) {
  const hist = TEAM_LOGO_HISTORY[team];
  if (!hist || !hist.length || !year) return null;
  return hist.find(e => e.logo && compHistoryEntryCoversYear(e, year)) || null;
}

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

let currentPodio = 'movs';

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

let currentPanelPlayer = null;

function copyPlayerLink(playerName) {
  const url = location.origin + '/jugador/' + encodeURIComponent(playerName || currentPanelPlayer || '');
  navigator.clipboard.writeText(url).then(() => showToast('🔗 Enlace copiado al portapapeles'))
    .catch(() => showToast('No se pudo copiar el enlace'));
}

let currentEqpTeam = null;
let eqpSeasonYear = null;  
let currentLgpComp = null;  
let lgpSeasonYear = null;

let teamPageOrigin = null;

let pendingTeamEditReturn = null;

let mapaLeafletMap = null;
let mapaMarkerCluster = null;
let mapaTileLayer = null;
let mapaTileIsDark = null;
const mapaGeocodeCache = {};  
let mapaGeocodeQueueBusy = false;
const mapaGeocodeQueue = [];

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

const debouncedRenderMapaView = debounce(() => renderMapaView());

function getTeamsForComp(compKey, seasonYear) {
  const isHistorical = typeof seasonYear === 'number';
  return getAllTeams().filter(t => {
    const comps = isHistorical ? getTeamCompsForYear(t, seasonYear) : (TEAM_COMPETITIONS[t] || []);
    return comps.includes(compKey);
  });
}

const HIDDEN_LIGA_KEYS = ['amistosos', 'amistoso'];

window.ligasLimit=24;
function renderLigas() {
  radarStopPager("ligas");
  const el = document.getElementById('ligas-list');
  if (!el) return;
  const q = normText(document.getElementById('lg-search') ? document.getElementById('lg-search').value : '').trim();
  const comps = getAllCompetitions()
    .filter(c => !HIDDEN_LIGA_KEYS.includes((c.key || '').toLowerCase().trim()))
    .filter(c => !q || normText(c.label || c.key).includes(q));

  if (!comps.length) { el.innerHTML = '<div class="empty">No hay ligas que coincidan con la búsqueda</div>'; return; }

  const activeComps = comps.filter(c => !isCompetitionDissolved(c.key));
  const dissolvedComps = comps.filter(c => isCompetitionDissolved(c.key));

  const renderCard = (c, dissolved) => {
    const teamCount = getTeamsForComp(c.key).length;
    const compLogo = getCompetitionLogo(c.key);
    const logoHtml = compLogo
      ? `<img class="liga-grid-logo" src="${compLogo}" alt="${c.label || c.key}" loading="lazy" decoding="async" onerror="this.style.display='none'; if(this.nextElementSibling)this.nextElementSibling.style.display='flex';">
         <div class="comp-logo-placeholder liga-grid-logo-placeholder" style="display:none;">${(c.label || c.key)[0]}</div>`
      : `<div class="comp-logo-placeholder liga-grid-logo-placeholder">${(c.label || c.key)[0]}</div>`;
    const escKey = c.key.replace(/'/g, "\\'");
    return `
    <div class="liga-card${dissolved ? ' liga-card-dissolved' : ''}" onclick="openLigaPage('${escKey}')">
      ${dissolved ? `<div class="liga-card-dissolved-badge" title="Liga desaparecida">${radarIcon('archive')}</div>` : ''}
      <div class="liga-card-logo-wrap">${logoHtml}</div>
      <div class="liga-card-name">${c.label || c.key}</div>
      <div class="liga-card-sub">${teamCount} equipo${teamCount === 1 ? '' : 's'}${dissolved ? ` · Desapareció en ${COMPETITION_DISSOLUTION[c.key]}` : ''}</div>
    </div>`;
  };

  const rows=[...activeComps.map(c=>({c,dissolved:false})),...dissolvedComps.map((c,i)=>({c,dissolved:true,divider:i===0}))];
  const renderBatch=items=>items.map(r=>(r.divider?'<div class="ligas-section-divider" style="grid-column:1/-1;">Ligas desaparecidas</div>':'')+renderCard(r.c,r.dissolved)).join('');
  radarPagedHTML({key:'ligas',view:'ligas',host:el,rows,limit:'ligasLimit',step:24,render:renderBatch,label:'ligas'});
}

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

const _resultadosHistCache = {};

async function fetchResultadosHistoricos(compKey, seasonLabel) {
  const docId = resultadosDocId(compKey, seasonLabel);
  if (docId in _resultadosHistCache) return _resultadosHistCache[docId];
  if (!isFirebaseInitialized || !db) return null;
  try {
    const { doc, getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const snap = await radarFirestoreRead(()=>getDoc(doc(db, "resultados_historicos", docId)));
    const data = snap.exists() ? snap.data() : null;
    _resultadosHistCache[docId] = data;
    return data;
  } catch (e) {
    console.error('Error cargando resultados históricos:', e);
    return null;
  }
}

async function loadAndRenderLgpResultados(compKey, seasonYear) {
  const wrap = document.getElementById('lgp-resultados-wrap');
  if (!wrap) return;
  if (!seasonYear) { wrap.style.display = 'none'; return; }

  const seasonLabel = seasonEndYearToLabel(seasonYear);

  const requestToken = `${compKey}__${seasonYear}`;
  wrap._loadingToken = requestToken;

  const data = await fetchResultadosHistoricos(compKey, seasonLabel);
  if(data)try{await loadFeature('clasificaciones');}catch(e){wrap.style.display='none';return;}
  if (wrap._loadingToken !== requestToken) return;

  if (!data) { wrap.style.display = 'none'; return; }
  wrap.style.display = '';
  document.getElementById('lgp-resultados').innerHTML = renderResultadosHistoricosHtml(data, seasonYear);
}

const RH_MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function normalizedLeg(leg, legIndex) {
  if (!leg) return leg;
  if (legIndex % 2 === 0) return leg;

  const half = leg.halftime && /^\s*\d+\s*-\s*\d+\s*$/.test(leg.halftime)
    ? leg.halftime.split('-').map(s => s.trim()).reverse().join('-')
    : leg.halftime;
  return { ...leg, homeScore: leg.awayScore, awayScore: leg.homeScore, halftime: half };
}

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
  return null;  
}

function roundFormat(round) {
  if (round.format) return round.format;
  if ((round.matches || []).every(m => (m.legs || []).length === 1)) return 'single';
  const raw = (round.dates && round.dates.raw) || '';
  if (/best of\s+\d+\s+games?/i.test(raw)) return 'bestOf';
  return 'aggregate';
}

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

function teamCountryName(team) {
  const pais = ((TEAM_INFO[(team || '').toLowerCase()] || {}).pais || '').trim();
  return pais || null;
}

let _rhView = null;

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

}

function seasonLabelForEndYear(sampleSeason, endYear) {
  const m = (sampleSeason || '').trim().match(/^(\d{4})\s*-\s*(\d{2,4})$/);
  const fourDigit = !!(m && m[2].length === 4);
  const startYear = endYear - 1;

  const endStr = (fourDigit || endYear % 100 === 0) ? String(endYear) : String(endYear).slice(-2);
  return `${startYear}-${endStr}`;
}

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
  if (range.lo === range.hi) return entry;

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

  navUpdatePage({ season: lgpSeasonYear });
}

function removeTeamFromSeasonComp(team, compKey, seasonYear) {
  if (!team || !compKey) return;
  if (!seasonYear) {
    TEAM_COMPETITIONS[team] = (TEAM_COMPETITIONS[team] || []).filter(c => c !== compKey);
    return;
  }
  const list = TEAM_COMP_HISTORY[team] || [];
  if (!list.some(e => compHistoryEntryCoversYear(e, seasonYear))) return;  
  const entry = ensureCompHistoryEntryForYear(team, seasonYear);
  entry.comps = (entry.comps || []).filter(c => c !== compKey);
}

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

  document.getElementById('lgp-header').innerHTML = `
    <button class="pj-back" onclick="navBack()">← Volver</button>
    <div class="pj-hero">
      <div class="pj-hero-photo pj-hero-logo">
        ${logo ? `<img loading="lazy" decoding="async" class="comp-logo-xl" src="${mEsc(logo)}" alt="${mEsc(displayName)}">` : `<div class="comp-logo-placeholder">${displayName[0]}</div>`}
      </div>
      <div class="pj-hero-info">
        <div class="pj-hero-flags">${isHistorical ? `<span class="pj-flag">${radarIcon('calendar')} Temporada ${seasonEndYearToLabel(lgpSeasonYear)}</span>` : `<span class="pj-flag">Temporada actual</span>`}</div>
        <h1 class="pj-hero-name">${displayName}</h1>
        <div class="pj-hero-sub">${teams.length} equipo${teams.length === 1 ? '' : 's'}${countries.size ? ` · ${countries.size} país${countries.size === 1 ? '' : 'es'}` : ''}</div>
      </div>
    </div>`;

  document.getElementById('lgp-quickstats').innerHTML = `
    <div class="pj-qs-card"><div class="pj-qs-n">${teams.length}</div><div class="pj-qs-l">Equipos</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n">${countries.size}</div><div class="pj-qs-l">Países</div></div>
    <div class="pj-qs-card"><div class="pj-qs-n" style="font-size:15px;">${isHistorical ? seasonEndYearToLabel(lgpSeasonYear) : 'Actual'}</div><div class="pj-qs-l">Temporada</div></div>`;

  populateLgpSeasonSelect(compKey);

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

  const mapSeason=lgpSeasonYear;
  whenReady('mapas',()=>{
    if(currentLgpComp===compKey && lgpSeasonYear===mapSeason)renderLigaMap(teams,isHistorical?mapSeason:null);
  });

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

  loadAndRenderLgpResultados(compKey, isHistorical ? lgpSeasonYear : null);
}

let ligaLeafletMap = null;
let ligaMarkerCluster = null;
let ligaTileLayer = null;
let ligaTileIsDark = null;

function fitLigaMapToMarkers() {
  if (!ligaLeafletMap || !ligaMarkerCluster) return;
  const bounds = ligaMarkerCluster.getBounds();
  if (!bounds.isValid()) return;
  ligaLeafletMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 8 });
}
const fitLigaMapToMarkersDebounced = debounce(fitLigaMapToMarkers, 250);

function showTeamPage(teamName, seasonEndYear, origin) {
  if (!teamName) return;
  const overlay = document.getElementById('eq-page');
  if (!overlay) { if (typeof goToPlantilla === 'function') goToPlantilla(teamName); return; }
  currentEqpTeam = teamName;

  eqpSeasonYear = (typeof seasonEndYear === 'number') ? seasonEndYear : null;

  teamPageOrigin = origin || null;
  document.title=teamName+' · Basket Radar';
  drawDetail(overlay,teamName,n=>renderTeamPage(n));
  document.querySelectorAll('.pj-page.open').forEach(p => { if (p !== overlay) p.classList.remove('open'); });
  overlay.classList.add('open');
  document.body.style.overflow = '';
  window.scrollTo(0, 0);
  navPush({ type: 'equipo', id: teamName, season: eqpSeasonYear, origin: teamPageOrigin });
}

function closeTeamPage() {
  detailTicket++;
  const overlay = document.getElementById('eq-page');
  if (overlay) overlay.classList.remove('open');
  document.body.style.overflow = '';
}

function editTeamFromTeamPage(team) {
  pendingTeamEditReturn = teamPageOrigin;
  closeTeamPage();
  openEditTeamModal(team);
}

function editTeamFromLigaPage(team) {
  pendingTeamEditReturn = currentLgpComp ? { compKey: currentLgpComp, seasonYear: lgpSeasonYear } : null;
  closeLigaPage();
  openEditTeamModal(team);
}

function calcAge(dateStr, referenceDate) {
  if (!dateStr) return null;
  const b = new Date(dateStr);
  if (isNaN(b.getTime())) return null;

  const t = referenceDate ? new Date(referenceDate) : new Date();
  if (isNaN(t.getTime())) return null;
  let age = t.getFullYear() - b.getFullYear();
  const m = t.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && t.getDate() < b.getDate())) age--;
  return age;
}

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
// Catálogo estable, integrado en el código y sin una consulta de red adicional.
// ISO 3166-1 (249 entradas) + Kosovo y las cuatro naciones británicas que
// admite FlagCDN. No se modifican los textos guardados en la base de datos.
const RADAR_COUNTRY_ROWS=[
  ["ad","AND","Andorra","Andorra","Principality of Andorra"],
  ["ae","ARE","Emiratos Árabes Unidos","United Arab Emirates"],
  ["af","AFG","Afganistán","Afghanistan","Islamic Republic of Afghanistan"],
  ["ag","ATG","Antigua y Barbuda","Antigua & Barbuda","Antigua and Barbuda"],
  ["ai","AIA","Anguila","Anguilla"],
  ["al","ALB","Albania","Albania","Republic of Albania"],
  ["am","ARM","Armenia","Armenia","Republic of Armenia"],
  ["ao","AGO","Angola","Angola","Republic of Angola"],
  ["aq","ATA","Antártida","Antarctica"],
  ["ar","ARG","Argentina","Argentina","Argentine Republic"],
  ["as","ASM","Samoa Americana","American Samoa"],
  ["at","AUT","Austria","Austria","Republic of Austria"],
  ["au","AUS","Australia","Australia"],
  ["aw","ABW","Aruba","Aruba"],
  ["ax","ALA","Islas Aland","Åland Islands"],
  ["az","AZE","Azerbaiyán","Azerbaijan","Republic of Azerbaijan"],
  ["ba","BIH","Bosnia y Herzegovina","Bosnia & Herzegovina","Bosnia and Herzegovina","Republic of Bosnia and Herzegovina"],
  ["bb","BRB","Barbados","Barbados"],
  ["bd","BGD","Bangladés","Bangladesh","People's Republic of Bangladesh"],
  ["be","BEL","Bélgica","Belgium","Kingdom of Belgium"],
  ["bf","BFA","Burkina Faso","Burkina Faso"],
  ["bg","BGR","Bulgaria","Bulgaria","Republic of Bulgaria"],
  ["bh","BHR","Baréin","Bahrain","Kingdom of Bahrain"],
  ["bi","BDI","Burundi","Burundi","Republic of Burundi"],
  ["bj","BEN","Benín","Benin","Republic of Benin"],
  ["bl","BLM","San Bartolomé","St. Barthélemy","Saint Barthélemy"],
  ["bm","BMU","Bermudas","Bermuda"],
  ["bn","BRN","Brunéi","Brunei","Brunei Darussalam"],
  ["bo","BOL","Bolivia","Bolivia","Bolivia, Plurinational State of","Plurinational State of Bolivia"],
  ["bq","BES","Caribe neerlandés","Caribbean Netherlands","Bonaire, Sint Eustatius and Saba"],
  ["br","BRA","Brasil","Brazil","Federative Republic of Brazil"],
  ["bs","BHS","Bahamas","Bahamas","Commonwealth of the Bahamas"],
  ["bt","BTN","Bután","Bhutan","Kingdom of Bhutan"],
  ["bv","BVT","Isla Bouvet","Bouvet Island"],
  ["bw","BWA","Botsuana","Botswana","Republic of Botswana"],
  ["by","BLR","Bielorrusia","Belarus","Republic of Belarus"],
  ["bz","BLZ","Belice","Belize"],
  ["ca","CAN","Canadá","Canada"],
  ["cc","CCK","Islas Cocos","Cocos (Keeling) Islands"],
  ["cd","COD","República Democrática del Congo","Congo - Kinshasa","Congo, The Democratic Republic of the"],
  ["cf","CAF","República Centroafricana","Central African Republic"],
  ["cg","COG","República del Congo","Congo - Brazzaville","Congo","Republic of the Congo"],
  ["ch","CHE","Suiza","Switzerland","Swiss Confederation"],
  ["ci","CIV","Costa de Marfil","Côte d’Ivoire","Côte d'Ivoire","Republic of Côte d'Ivoire"],
  ["ck","COK","Islas Cook","Cook Islands"],
  ["cl","CHL","Chile","Chile","Republic of Chile"],
  ["cm","CMR","Camerún","Cameroon","Republic of Cameroon"],
  ["cn","CHN","China","China","People's Republic of China"],
  ["co","COL","Colombia","Colombia","Republic of Colombia"],
  ["cr","CRI","Costa Rica","Costa Rica","Republic of Costa Rica"],
  ["cu","CUB","Cuba","Cuba","Republic of Cuba"],
  ["cv","CPV","Cabo Verde","Cape Verde","Cabo Verde","Republic of Cabo Verde"],
  ["cw","CUW","Curazao","Curaçao"],
  ["cx","CXR","Isla de Navidad","Christmas Island"],
  ["cy","CYP","Chipre","Cyprus","Republic of Cyprus"],
  ["cz","CZE","República Checa","Czechia","Czech Republic"],
  ["de","DEU","Alemania","Germany","Federal Republic of Germany"],
  ["dj","DJI","Yibuti","Djibouti","Republic of Djibouti"],
  ["dk","DNK","Dinamarca","Denmark","Kingdom of Denmark"],
  ["dm","DMA","Dominica","Dominica","Commonwealth of Dominica"],
  ["do","DOM","República Dominicana","Dominican Republic"],
  ["dz","DZA","Argelia","Algeria","People's Democratic Republic of Algeria"],
  ["ec","ECU","Ecuador","Ecuador","Republic of Ecuador"],
  ["ee","EST","Estonia","Estonia","Republic of Estonia"],
  ["eg","EGY","Egipto","Egypt","Arab Republic of Egypt"],
  ["eh","ESH","Sáhara Occidental","Western Sahara"],
  ["er","ERI","Eritrea","Eritrea","the State of Eritrea"],
  ["es","ESP","España","Spain","Kingdom of Spain"],
  ["et","ETH","Etiopía","Ethiopia","Federal Democratic Republic of Ethiopia"],
  ["fi","FIN","Finlandia","Finland","Republic of Finland"],
  ["fj","FJI","Fiyi","Fiji","Republic of Fiji"],
  ["fk","FLK","Islas Malvinas","Falkland Islands","Falkland Islands (Malvinas)"],
  ["fm","FSM","Micronesia","Micronesia","Micronesia, Federated States of","Federated States of Micronesia"],
  ["fo","FRO","Islas Feroe","Faroe Islands"],
  ["fr","FRA","Francia","France","French Republic"],
  ["ga","GAB","Gabón","Gabon","Gabonese Republic"],
  ["gb","GBR","Reino Unido","United Kingdom","United Kingdom of Great Britain and Northern Ireland"],
  ["gb-eng","ENG","Inglaterra","England"],
  ["gb-nir","NIR","Irlanda del Norte","Northern Ireland"],
  ["gb-sct","SCO","Escocia","Scotland"],
  ["gb-wls","WAL","Gales","Wales"],
  ["gd","GRD","Granada","Grenada"],
  ["ge","GEO","Georgia","Georgia"],
  ["gf","GUF","Guayana Francesa","French Guiana"],
  ["gg","GGY","Guernesey","Guernsey"],
  ["gh","GHA","Ghana","Ghana","Republic of Ghana"],
  ["gi","GIB","Gibraltar","Gibraltar"],
  ["gl","GRL","Groenlandia","Greenland"],
  ["gm","GMB","Gambia","Gambia","Republic of the Gambia"],
  ["gn","GIN","Guinea","Guinea","Republic of Guinea"],
  ["gp","GLP","Guadalupe","Guadeloupe"],
  ["gq","GNQ","Guinea Ecuatorial","Equatorial Guinea","Republic of Equatorial Guinea"],
  ["gr","GRC","Grecia","Greece","Hellenic Republic"],
  ["gs","SGS","Islas Georgia del Sur y Sandwich del Sur","South Georgia & South Sandwich Islands","South Georgia and the South Sandwich Islands"],
  ["gt","GTM","Guatemala","Guatemala","Republic of Guatemala"],
  ["gu","GUM","Guam","Guam"],
  ["gw","GNB","Guinea-Bisáu","Guinea-Bissau","Republic of Guinea-Bissau"],
  ["gy","GUY","Guyana","Guyana","Republic of Guyana"],
  ["hk","HKG","RAE de Hong Kong (China)","Hong Kong SAR China","Hong Kong","Hong Kong Special Administrative Region of China"],
  ["hm","HMD","Islas Heard y McDonald","Heard & McDonald Islands","Heard Island and McDonald Islands"],
  ["hn","HND","Honduras","Honduras","Republic of Honduras"],
  ["hr","HRV","Croacia","Croatia","Republic of Croatia"],
  ["ht","HTI","Haití","Haiti","Republic of Haiti"],
  ["hu","HUN","Hungría","Hungary"],
  ["id","IDN","Indonesia","Indonesia","Republic of Indonesia"],
  ["ie","IRL","Irlanda","Ireland"],
  ["il","ISR","Israel","Israel","State of Israel"],
  ["im","IMN","Isla de Man","Isle of Man"],
  ["in","IND","India","India","Republic of India"],
  ["io","IOT","Territorio Británico del Océano Índico","British Indian Ocean Territory"],
  ["iq","IRQ","Irak","Iraq","Republic of Iraq"],
  ["ir","IRN","Irán","Iran","Iran, Islamic Republic of","Islamic Republic of Iran"],
  ["is","ISL","Islandia","Iceland","Republic of Iceland"],
  ["it","ITA","Italia","Italy","Italian Republic"],
  ["je","JEY","Jersey","Jersey"],
  ["jm","JAM","Jamaica","Jamaica"],
  ["jo","JOR","Jordania","Jordan","Hashemite Kingdom of Jordan"],
  ["jp","JPN","Japón","Japan"],
  ["ke","KEN","Kenia","Kenya","Republic of Kenya"],
  ["kg","KGZ","Kirguistán","Kyrgyzstan","Kyrgyz Republic"],
  ["kh","KHM","Camboya","Cambodia","Kingdom of Cambodia"],
  ["ki","KIR","Kiribati","Kiribati","Republic of Kiribati"],
  ["km","COM","Comoras","Comoros","Union of the Comoros"],
  ["kn","KNA","San Cristóbal y Nieves","St. Kitts & Nevis","Saint Kitts and Nevis"],
  ["kp","PRK","Corea del Norte","North Korea","Korea, Democratic People's Republic of","Democratic People's Republic of Korea"],
  ["kr","KOR","Corea del Sur","South Korea","Korea, Republic of"],
  ["kw","KWT","Kuwait","Kuwait","State of Kuwait"],
  ["ky","CYM","Islas Caimán","Cayman Islands"],
  ["kz","KAZ","Kazajistán","Kazakhstan","Republic of Kazakhstan"],
  ["la","LAO","Laos","Laos","Lao People's Democratic Republic"],
  ["lb","LBN","Líbano","Lebanon","Lebanese Republic"],
  ["lc","LCA","Santa Lucía","St. Lucia","Saint Lucia"],
  ["li","LIE","Liechtenstein","Liechtenstein","Principality of Liechtenstein"],
  ["lk","LKA","Sri Lanka","Sri Lanka","Democratic Socialist Republic of Sri Lanka"],
  ["lr","LBR","Liberia","Liberia","Republic of Liberia"],
  ["ls","LSO","Lesoto","Lesotho","Kingdom of Lesotho"],
  ["lt","LTU","Lituania","Lithuania","Republic of Lithuania"],
  ["lu","LUX","Luxemburgo","Luxembourg","Grand Duchy of Luxembourg"],
  ["lv","LVA","Letonia","Latvia","Republic of Latvia"],
  ["ly","LBY","Libia","Libya"],
  ["ma","MAR","Marruecos","Morocco","Kingdom of Morocco"],
  ["mc","MCO","Mónaco","Monaco","Principality of Monaco"],
  ["md","MDA","Moldavia","Moldova","Moldova, Republic of","Republic of Moldova"],
  ["me","MNE","Montenegro","Montenegro"],
  ["mf","MAF","San Martín","St. Martin","Saint Martin (French part)"],
  ["mg","MDG","Madagascar","Madagascar","Republic of Madagascar"],
  ["mh","MHL","Islas Marshall","Marshall Islands","Republic of the Marshall Islands"],
  ["mk","MKD","Macedonia del Norte","North Macedonia","Republic of North Macedonia"],
  ["ml","MLI","Mali","Mali","Republic of Mali"],
  ["mm","MMR","Myanmar","Myanmar (Burma)","Myanmar","Republic of Myanmar"],
  ["mn","MNG","Mongolia","Mongolia"],
  ["mo","MAC","RAE de Macao (China)","Macao SAR China","Macao","Macao Special Administrative Region of China"],
  ["mp","MNP","Islas Marianas del Norte","Northern Mariana Islands","Commonwealth of the Northern Mariana Islands"],
  ["mq","MTQ","Martinica","Martinique"],
  ["mr","MRT","Mauritania","Mauritania","Islamic Republic of Mauritania"],
  ["ms","MSR","Montserrat","Montserrat"],
  ["mt","MLT","Malta","Malta","Republic of Malta"],
  ["mu","MUS","Mauricio","Mauritius","Republic of Mauritius"],
  ["mv","MDV","Maldivas","Maldives","Republic of Maldives"],
  ["mw","MWI","Malaui","Malawi","Republic of Malawi"],
  ["mx","MEX","México","Mexico","United Mexican States"],
  ["my","MYS","Malasia","Malaysia"],
  ["mz","MOZ","Mozambique","Mozambique","Republic of Mozambique"],
  ["na","NAM","Namibia","Namibia","Republic of Namibia"],
  ["nc","NCL","Nueva Caledonia","New Caledonia"],
  ["ne","NER","Níger","Niger","Republic of the Niger"],
  ["nf","NFK","Isla Norfolk","Norfolk Island"],
  ["ng","NGA","Nigeria","Nigeria","Federal Republic of Nigeria"],
  ["ni","NIC","Nicaragua","Nicaragua","Republic of Nicaragua"],
  ["nl","NLD","Países Bajos","Netherlands","Kingdom of the Netherlands"],
  ["no","NOR","Noruega","Norway","Kingdom of Norway"],
  ["np","NPL","Nepal","Nepal","Federal Democratic Republic of Nepal"],
  ["nr","NRU","Nauru","Nauru","Republic of Nauru"],
  ["nu","NIU","Niue","Niue"],
  ["nz","NZL","Nueva Zelanda","New Zealand"],
  ["om","OMN","Omán","Oman","Sultanate of Oman"],
  ["pa","PAN","Panamá","Panama","Republic of Panama"],
  ["pe","PER","Perú","Peru","Republic of Peru"],
  ["pf","PYF","Polinesia Francesa","French Polynesia"],
  ["pg","PNG","Papúa Nueva Guinea","Papua New Guinea","Independent State of Papua New Guinea"],
  ["ph","PHL","Filipinas","Philippines","Republic of the Philippines"],
  ["pk","PAK","Pakistán","Pakistan","Islamic Republic of Pakistan"],
  ["pl","POL","Polonia","Poland","Republic of Poland"],
  ["pm","SPM","San Pedro y Miquelón","St. Pierre & Miquelon","Saint Pierre and Miquelon"],
  ["pn","PCN","Islas Pitcairn","Pitcairn Islands","Pitcairn"],
  ["pr","PRI","Puerto Rico","Puerto Rico"],
  ["ps","PSE","Palestina","Palestinian Territories","Palestine, State of","the State of Palestine"],
  ["pt","PRT","Portugal","Portugal","Portuguese Republic"],
  ["pw","PLW","Palaos","Palau","Republic of Palau"],
  ["py","PRY","Paraguay","Paraguay","Republic of Paraguay"],
  ["qa","QAT","Catar","Qatar","State of Qatar"],
  ["re","REU","Reunión","Réunion"],
  ["ro","ROU","Rumanía","Romania"],
  ["rs","SRB","Serbia","Serbia","Republic of Serbia"],
  ["ru","RUS","Rusia","Russia","Russian Federation"],
  ["rw","RWA","Ruanda","Rwanda","Rwandese Republic"],
  ["sa","SAU","Arabia Saudí","Saudi Arabia","Kingdom of Saudi Arabia"],
  ["sb","SLB","Islas Salomón","Solomon Islands"],
  ["sc","SYC","Seychelles","Seychelles","Republic of Seychelles"],
  ["sd","SDN","Sudán","Sudan","Republic of the Sudan"],
  ["se","SWE","Suecia","Sweden","Kingdom of Sweden"],
  ["sg","SGP","Singapur","Singapore","Republic of Singapore"],
  ["sh","SHN","Santa Elena","St. Helena","Saint Helena, Ascension and Tristan da Cunha"],
  ["si","SVN","Eslovenia","Slovenia","Republic of Slovenia"],
  ["sj","SJM","Svalbard y Jan Mayen","Svalbard & Jan Mayen","Svalbard and Jan Mayen"],
  ["sk","SVK","Eslovaquia","Slovakia","Slovak Republic"],
  ["sl","SLE","Sierra Leona","Sierra Leone","Republic of Sierra Leone"],
  ["sm","SMR","San Marino","San Marino","Republic of San Marino"],
  ["sn","SEN","Senegal","Senegal","Republic of Senegal"],
  ["so","SOM","Somalia","Somalia","Federal Republic of Somalia"],
  ["sr","SUR","Surinam","Suriname","Republic of Suriname"],
  ["ss","SSD","Sudán del Sur","South Sudan","Republic of South Sudan"],
  ["st","STP","Santo Tomé y Príncipe","São Tomé & Príncipe","Sao Tome and Principe","Democratic Republic of Sao Tome and Principe"],
  ["sv","SLV","El Salvador","El Salvador","Republic of El Salvador"],
  ["sx","SXM","Sint Maarten","Sint Maarten","Sint Maarten (Dutch part)"],
  ["sy","SYR","Siria","Syria","Syrian Arab Republic"],
  ["sz","SWZ","Esuatini","Eswatini","Kingdom of Eswatini"],
  ["tc","TCA","Islas Turcas y Caicos","Turks & Caicos Islands","Turks and Caicos Islands"],
  ["td","TCD","Chad","Chad","Republic of Chad"],
  ["tf","ATF","Territorios Australes Franceses","French Southern Territories"],
  ["tg","TGO","Togo","Togo","Togolese Republic"],
  ["th","THA","Tailandia","Thailand","Kingdom of Thailand"],
  ["tj","TJK","Tayikistán","Tajikistan","Republic of Tajikistan"],
  ["tk","TKL","Tokelau","Tokelau"],
  ["tl","TLS","Timor-Leste","Timor-Leste","Democratic Republic of Timor-Leste"],
  ["tm","TKM","Turkmenistán","Turkmenistan"],
  ["tn","TUN","Túnez","Tunisia","Republic of Tunisia"],
  ["to","TON","Tonga","Tonga","Kingdom of Tonga"],
  ["tr","TUR","Turquía","Türkiye","Republic of Türkiye"],
  ["tt","TTO","Trinidad y Tobago","Trinidad & Tobago","Trinidad and Tobago","Republic of Trinidad and Tobago"],
  ["tv","TUV","Tuvalu","Tuvalu"],
  ["tw","TWN","Taiwán","Taiwan","Taiwan, Province of China"],
  ["tz","TZA","Tanzania","Tanzania","Tanzania, United Republic of","United Republic of Tanzania"],
  ["ua","UKR","Ucrania","Ukraine"],
  ["ug","UGA","Uganda","Uganda","Republic of Uganda"],
  ["um","UMI","Islas menores alejadas de EE. UU.","U.S. Outlying Islands","United States Minor Outlying Islands"],
  ["us","USA","Estados Unidos","United States","United States of America"],
  ["uy","URY","Uruguay","Uruguay","Eastern Republic of Uruguay"],
  ["uz","UZB","Uzbekistán","Uzbekistan","Republic of Uzbekistan"],
  ["va","VAT","Ciudad del Vaticano","Vatican City","Holy See (Vatican City State)"],
  ["vc","VCT","San Vicente y las Granadinas","St. Vincent & Grenadines","Saint Vincent and the Grenadines"],
  ["ve","VEN","Venezuela","Venezuela","Venezuela, Bolivarian Republic of","Bolivarian Republic of Venezuela"],
  ["vg","VGB","Islas Vírgenes Británicas","British Virgin Islands","Virgin Islands, British"],
  ["vi","VIR","Islas Vírgenes de EE. UU.","U.S. Virgin Islands","Virgin Islands, U.S.","Virgin Islands of the United States"],
  ["vn","VNM","Vietnam","Vietnam","Viet Nam","Socialist Republic of Viet Nam"],
  ["vu","VUT","Vanuatu","Vanuatu","Republic of Vanuatu"],
  ["wf","WLF","Wallis y Futuna","Wallis & Futuna","Wallis and Futuna"],
  ["ws","WSM","Samoa","Samoa","Independent State of Samoa"],
  ["xk","XKX","Kosovo","Kosovo"],
  ["ye","YEM","Yemen","Yemen","Republic of Yemen"],
  ["yt","MYT","Mayotte","Mayotte"],
  ["za","ZAF","Sudáfrica","South Africa","Republic of South Africa"],
  ["zm","ZMB","Zambia","Zambia","Republic of Zambia"],
  ["zw","ZWE","Zimbabue","Zimbabwe","Republic of Zimbabwe"]
];
// Códigos deportivos que no coinciden con ISO alfa-3 (directorio oficial FIBA).
// Se mantienen también los códigos históricos de COUNTRY_INFO.
const RADAR_FIBA_CODES={
 'dz':'ALG','as':'ASA','ao':'ANG','ag':'ANT','aw':'ARU','bs':'BAH','bh':'BRN','bd':'BAN','bb':'BAR','bz':'BIZ','bt':'BHU','bw':'BOT','bn':'BRU','bf':'BUR','kh':'CAM','ky':'CAY','td':'CHA','cl':'CHI','tw':'TPE','cg':'CGO','cr':'CRC','hr':'CRO','dk':'DEN','sv':'ESA','gq':'GEQ','gm':'GAM','de':'GER','gr':'GRE','gd':'GRN','gu':'GUM','gt':'GUA','gn':'GUI','gw':'GBS','ht':'HAI','hn':'HON','id':'INA','ir':'IRI','xk':'KOS','kw':'KUW','lv':'LAT','ls':'LES','ly':'LBA','mg':'MAD','mw':'MAW','my':'MAS','mr':'MTN','mu':'MRI','mc':'MON','mn':'MGL','ms':'MAT','mm':'MYA','np':'NEP','nc':'CAL','ni':'NCA','ne':'NIG','ng':'NGR','nf':'NIS','mp':'NMI','ps':'PLE','py':'PAR','ph':'PHI','pt':'POR','pr':'PUR','ws':'SAM','sa':'KSA','sc':'SEY','sl':'SLE','si':'SLO','sb':'SOL','za':'RSA','es':'ESP','lk':'SRI','kn':'SKN','vc':'VIN','sd':'SUD','ch':'SUI','tz':'TAN','tg':'TOG','to':'TGA','ae':'UAE','vu':'VAN','vn':'VIE','vi':'ISV','vg':'IVB','zm':'ZAM','zw':'ZIM','sz':'SWZ','sn':'SEN','nl':'NED','au':'AUS','gb':'GBR','pf':'TAH','kr':'KOR','kp':'PRK','tr':'TUR'
};
// Variantes frecuentes en plantillas, actas, fichajes y prensa deportiva.
const RADAR_COUNTRY_EXTRA={
 'dk':['Dinam','Danish','Danés','Danesa','Danmark'],
 'lt':['Litua','Lietuva','Lithuanian'],
 'es':['ESP','España','Spanish','Español','Española'],
 'us':['EE. UU.','EEUU','U.S.A.','United States of America','estadounidense'],
 'gb':['UK','Great Britain','Gran Bretaña','British','británico','británica'],
 'gb-eng':['English','inglés','inglesa'],'gb-sct':['Scottish','escocés','escocesa'],
 'gb-wls':['Welsh','galés','galesa'],'gb-nir':['Northern Irish','norirlandés','norirlandesa'],
 'rs':['Srbija','Србија','Serbian','serbio'],'hr':['Hrvatska','Croatian'],
 'ba':['Bosnia','Bosnian','Bosnia-Herzegovina','Bosna i Hercegovina','bosnioherzegovino'],
 'gr':['Hellas','Ellada','Ελλάδα'],'de':['Deutschland','German'],
 'mk':['Macedonia','North Macedonian','República de Macedonia'],
 'cz':['Chequia','Czech Republic','Czechia','checo','checa'],
 'nl':['Holanda','Holland','Dutch','neerlandés'],'tr':['Türkiye','Turkey','turco','turca'],
 'ua':['Ukraine','Ukrainian','Україна'],'by':['Belarus','Bielorrusia'],
 'md':['Moldova','Moldavia','Moldovan'],'me':['Crna Gora','Montenegrin'],
 'az':['Azerbaijan','Azerbaiyán','Azerbaijani','azerí'],'am':['Armenian','armenio','armenia'],
 'kz':['Kazakh','kazajo','kazaja'],'ge':['Sakartvelo','Georgian','georgiano'],
 'cy':['Cypriot','chipriota'],'xk':['Kosovar','Kosovan','XKX','KOS'],
 'ae':['UAE','Emiratos Arabes','Emiratos Árabes','United Arab Emirates','Emirati','emiratí'],
 'sa':['Saudi','Saudi Arabian','Arabia Saudita','saudí'],'qa':['Qatari','catarí','qatarí'],
 'bh':['Bahraini','bareiní'],'kw':['Kuwaiti','kuwaití'],'om':['Omani','omaní'],
 'jo':['Jordanian','jordano','jordana'],'sy':['Syrian','sirio','siria'],
 'iq':['Iraqi','iraquí'],'ir':['Iranian','iraní'],'lb':['Lebanese','libanés','libanesa','LBN'],
 'ps':['Palestinian','palestino','palestina'],'ye':['Yemeni','yemení'],
 'tw':['Taiwan','Chinese Taipei','China Taipéi','Taiwanese'],
 'hk':['Hong Kong, China','Hong Kong Chinese','hongkonés'],'mo':['Macau','Macao','Macanese'],
 'kr':['Republic of Korea','Korea Republic','South Korean','surcoreano','surcoreana'],
 'kp':['DPR Korea','North Korean','norcoreano','norcoreana'],
 'cn':['People’s Republic of China','PR China','China PR','Chinese','chino','china'],
 'jp':['Japanese','japonés','japonesa'],'ph':['Filipino','filipina','Philippine'],
 'in':['Indian','indio','india'],'id':['Indonesian','indonesio'],
 'th':['Thai','tailandés','tailandesa'],'vn':['Vietnamese','vietnamita'],
 'my':['Malaysian','malasio','malasia'],'pk':['Pakistani','pakistaní'],
 'bd':['Bangladeshi','bangladesí'],'lk':['Sri Lankan','ceilanés','esrilanqués'],
 'uz':['Uzbek','uzbeko'],'kg':['Kyrgyz','kirguís'],'mn':['Mongolian','mongol'],
 'dz':['Algeria','Algerian','argelino','argelina'],'ma':['Moroccan','marroquí'],
 'tn':['Tunisian','tunecino','tunecina'],'ly':['Libyan','libio','libia'],
 'eg':['Egyptian','egipcio','egipcia'],'cf':['Central African Rep.','Central African Republic','centroafricano','centroafricana','Rep. Centroafricana'],
 'cd':['DR Congo','Congo DR','DRC','RD Congo','R. D. Congo','DR Congo (Kinshasa)','Congo-Kinshasa','Zaire'],
 'cg':['Congo-Brazzaville','Congo Brazzaville','Republic of Congo','Republic of the Congo','República del Congo'],
 'ci':['Côte d’Ivoire','Cote d Ivoire','Ivory Coast','Ivorian','marfileño','marfileña'],
 'cv':['Cape Verde','Cape Verdean','caboverdiano','caboverdiana'],
 'gm':['The Gambia','Gambian','gambiano'],'ga':['Gabonese','gabonés','gabonesa'],
 'gh':['Ghanaian','ghanés','ghanesa'],'gn':['Guinean','guineano','guineana'],
 'gw':['Guinea Bissau','Guinea-Bissau','bisauguineano','bisauguineana'],
 'gq':['Equatorial Guinean','ecuatoguineano','ecuatoguineana'],
 'ke':['Kenyan','keniano','keniana'],'ug':['Ugandan','ugandés','ugandesa'],
 'rw':['Rwandan','ruandés','ruandesa'],'bi':['Burundian','burundés'],
 'ss':['South Sudanese','sursudanés','sursudanesa'],'sd':['Sudanese','sudanés','sudanesa'],
 'za':['South African','sudafricano','sudafricana'],'zw':['Zimbabwean','zimbabuense'],
 'zm':['Zambian','zambiano','zambiana'],'mz':['Mozambican','mozambiqueño'],
 'tz':['Tanzanian','tanzano','tanzana'],'td':['Chadian','chadiano'],
 'bf':['Burkinabé','Burkinabe','burkinés'],'bj':['Beninese','beninés'],
 'ne':['Nigerien','nigerino','nigerina'],'ng':['Nigerian','nigeriano','nigeriana'],
 'ml':['Malí','Malian','maliense'],'cm':['Cameroon','Cameroonian','camerunés'],
 'bs':['The Bahamas','Bahamian','bahameño','bahameña'],
 'jm':['Jamaican','jamaicano','jamaicana'],'ht':['Haitian','haitiano','haitiana'],
 'tt':['Trinidad & Tobago','Trinidadian','trinitense'],
 'do':['Dominican Republic','Dominican','dominicano','dominicana'],
 'dm':['Dominica','Dominican (Dominica)','dominiqués'],
 'pr':['Puerto Rican','puertorriqueño','puertorriqueña'],
 'vi':['US Virgin Islands','U.S. Virgin Islands','Virgin Islands','Islas Vírgenes Estadounidenses'],
 'vg':['British Virgin Islands','Islas Vírgenes Británicas'],
 'cw':['Curazao','Curaçao','Curacao'],'aw':['Aruban','arubeño'],
 'ag':['Antigua & Barbuda','Antiguan','antiguano'],
 'kn':['St Kitts and Nevis','Saint Kitts and Nevis','San Cristóbal y Nieves'],
 'lc':['St Lucia','Saint Lucia','santalucense'],'vc':['St Vincent and the Grenadines','Saint Vincent and the Grenadines'],
 'ky':['Cayman Islands','caimanés'],'tc':['Turks and Caicos','Turcas y Caicos'],
 'mx':['Mexican','mexicano','mexicana'],'br':['Brazilian','brasileño','brasileña','Brasil'],
 'ar':['Argentine','Argentinian','argentino','argentina'],'cl':['Chilean','chileno','chilena'],
 'co':['Colombian','colombiano','colombiana'],'ve':['Venezuelan','venezolano','venezolana'],
 'pe':['Peruvian','peruano','peruana'],'ec':['Ecuadorian','ecuatoriano','ecuatoriana'],
 'bo':['Bolivian','boliviano','boliviana'],'py':['Paraguayan','paraguayo','paraguaya'],
 'uy':['Uruguayan','uruguayo','uruguaya'],'cr':['Costa Rican','costarricense'],
 'gt':['Guatemalan','guatemalteco'],'sv':['Salvadoran','salvadoreño'],'hn':['Honduran','hondureño'],
 'ni':['Nicaraguan','nicaragüense'],'pa':['Panamanian','panameño'],
 'au':['Australian','australiano','australiana'],'nz':['New Zealander','neozelandés'],
 'as':['American Samoan','Samoa Americana'],'ws':['Samoan','samoano'],
 'fj':['Fijian','fiyiano'],'to':['Tongan','tongano'],'gu':['Guamanian','guameño'],
 'pf':['Tahiti','Tahití','Tahitian','tahitiano'],'nc':['New Caledonian','neocaledonio'],
 'sm':['Sammarinese','sanmarinense'],'ad':['Andorran','andorrano','andorrana'],
 'mc':['Monegasque','monegasco','monegasca'],'li':['Liechtensteiner','liechtensteiniano'],
 'va':['Vatican City','Holy See','Santa Sede'],'fo':['Faroese','Islas Feroe'],
 'gi':['Gibraltarian','gibraltareño'],'gg':['Guernsey'],'je':['Jersey'],'im':['Isle of Man']
};
let radarCountryCache=null;
function radarCountryKey(value){
 return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
function radarCountryIndex(){
 if(radarCountryCache)return radarCountryCache;
 const legacyByIso=new Map();
 const legacyIso=e=>({ENG:'gb-eng',SCO:'gb-sct'})[e.code]||Array.from(e.flag,c=>String.fromCharCode(c.codePointAt(0)-127462+97)).join('');
 for(const entry of Object.values(COUNTRY_INFO)){const iso=legacyIso(entry);if(!legacyByIso.has(iso))legacyByIso.set(iso,entry);}
 const byIso=new Map(),aliases=new Map();
 const add=(name,entry,force=false)=>{const key=radarCountryKey(name);if(key&&entry&&(force||!aliases.has(key)))aliases.set(key,entry);};
 for(const [iso,iso3,name,en,...other] of RADAR_COUNTRY_ROWS){
  const legacy=legacyByIso.get(iso);
  const entry={iso,iso3,name,code:legacy?.code||RADAR_FIBA_CODES[iso]||iso3};
  byIso.set(iso,entry);
  for(const key of [iso,iso3,entry.code,name,en,...other])add(key,entry);
 }
 // Las claves y los códigos originales mantienen su comportamiento exacto
 // (incluido «Congo»). Las denominaciones inequívocas de ambos Congos se añaden aparte.
 for(const [name,legacy] of Object.entries(COUNTRY_INFO)){
  const entry=byIso.get(legacyIso(legacy));add(name,entry,true);add(legacy.code,entry,true);
 }
 for(const [iso,list] of Object.entries(RADAR_COUNTRY_EXTRA))for(const alias of list)add(alias,byIso.get(iso));
 // Compartir los gentilicios ya conocidos por el importador, sin modificarlo
 // retroactivamente ni sustituir variantes de datos existentes.
 for(const [name,keys] of WC_NAT_RAW){
  const entry=aliases.get(radarCountryKey(name));
  if(entry)for(const alias of keys.split('|'))add(alias,entry);
 }
 radarCountryCache={byIso,aliases,options:[...byIso.values()].map(e=>e.name).sort((a,b)=>a.localeCompare(b,'es'))};
 return radarCountryCache;
}
function radarCountryInfo(value){return radarCountryIndex().aliases.get(radarCountryKey(value))||null;}
function radarCountryName(value){return radarCountryInfo(value)?.name||String(value??'').trim();}
function radarCountrySame(a,b){
 if(!a||!b)return false;
 const aa=radarCountryInfo(a),bb=radarCountryInfo(b);
 return aa&&bb?aa.iso===bb.iso:radarCountryKey(a)===radarCountryKey(b);
}
function radarCountryMatches(value,query){
 if(!String(query??'').trim())return true;
 if(!String(value??'').trim())return false;
 const target=radarCountryInfo(query);
 if(target)return radarCountryInfo(value)?.iso===target.iso;
 const q=radarCountryKey(query);
 return radarCountryKey(value).includes(q)||radarCountryKey(radarCountryName(value)).includes(q);
}
function radarCountryAliasEntries(){return radarCountryIndex().aliases.entries();}
function flagEmoji(nat){
 const entry=radarCountryInfo(nat);
 if(!entry||! /^[a-z]{2}(?:-[a-z]{3})?$/.test(entry.iso))return '';
 return '<img class="br-flag" width="21" height="14" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="https://flagcdn.com/w40/'+entry.iso+'.png" alt="'+mEsc(entry.code)+'" title="'+mEsc(entry.name)+'" onerror="this.replaceWith(this.alt)">';
}
function playerFlags(name){
 const seen=new Set(),out=[];
 for(const nat of getPlayerNationalities(name)){
  const entry=radarCountryInfo(nat);if(!entry||seen.has(entry.iso))continue;
  seen.add(entry.iso);out.push(flagEmoji(nat));
 }
 return out.join(' ');
}
function countryAbbrev(team){
 const pais=((TEAM_INFO[(team||'').toLowerCase()]||{}).pais||'').trim();
 return radarCountryInfo(pais)?.code||null;
}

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

  const shownName = (typeof seasonYear === 'number') ? getTeamNameForYear(team, seasonYear) : team;
  const code = countryAbbrev(team);

  const pais = teamCountryName(team);
  const flag = pais ? flagEmoji(pais) : null;
  const escTeam = (team || '').replace(/'/g, "\\'");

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
  drawDetail(overlay,playerName,n=>renderPlayerPage(n));
  document.querySelectorAll('.pj-page.open').forEach(p => { if (p !== overlay) p.classList.remove('open'); });
  overlay.classList.add('open');
  document.body.style.overflow = '';
  window.scrollTo(0, 0);
  navPush({ type: 'jugador', id: playerName });
}

function closePlayerPage() {
  detailTicket++;
  if(typeof pjStopGameLog==='function')pjStopGameLog();
  if(typeof closeCompareSuggestions==='function')closeCompareSuggestions();
  const overlay = document.getElementById('pj-page');
  if (overlay) overlay.classList.remove('open');
  document.body.style.overflow = '';
}

function getPlayerCurrentTeam(playerName) {
  let team = null, contrato = null, isCoach = false;
  Object.entries(ROSTERS).forEach(([t, players]) => {
    const found = players.find(p => p.n.toLowerCase() === playerName.toLowerCase());
    if (found) { team = t; contrato = found.c; isCoach = !!(found.isCoach||found.isDt||/^DT\b/i.test(found.c||'')); }
  });
  return { team, contrato, isCoach };
}

const EQP_MOV_PREVIEW = 6;

let radarStatsRequest = 0;
let _currentPlayerStatsSeasons = [];

const PLAYER_STAT_FIELDS = [
  { key: 'puntos', label: 'PTS' },
  { key: 'reb', label: 'REB' },
  { key: 'ast', label: 'AST' },
  { key: 'rob', label: 'ROB' },
  { key: 'tap', label: 'TAP' },
  { key: 'val', label: 'VAL' },
  { key: 'min', label: 'MIN' },
  { key: 'rebO', label: 'RO' }, { key: 'rebD', label: 'RD' },
  { key: 'per', label: 'PÉR' }, { key: 'pf', label: 'FC' }, { key: 'fr', label: 'FR' }
];

const TROPHIES_KEY = 'em_trophies';  
function getTrophyData() { return JSON.parse(localStorage.getItem(TROPHIES_KEY) || '{}'); }
function saveTrophyData(data) { localStorage.setItem(TROPHIES_KEY, JSON.stringify(data)); saveDataDebounced(); }

let trophyEditingTeam = null;

function getTeamCompetitionOptions(team) {
  const set = new Set(TEAM_COMPETITIONS[team] || []);
  (TEAM_COMP_HISTORY[team] || []).forEach(entry => (entry.comps || []).forEach(c => set.add(c)));
  return Array.from(set);
}

function seasonLabelFromEndYear(year) {
  if (!year) return '';
  return seasonEndYearToLabel(year);
}

const CAREER_KEY = 'em_player_career';
let editingCareerId = null;


let _careerCacheObj = null;
let _careerDb = null;
let _careerWrite = Promise.resolve();
function careerOpenDB() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('basket_radar_storage',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('data');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error || Error('No se pudo abrir el almacenamiento del navegador.'));
    request.onblocked=()=>reject(Error('Cierra otras pestañas de Basket Radar y vuelve a intentarlo.'));
  });
}
function careerDBRead(key) {
  return new Promise((resolve,reject)=>{const tx=_careerDb.transaction('data','readonly'),r=tx.objectStore('data').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
}
function careerDBWrite(key,value) {
  return new Promise((resolve,reject)=>{const tx=_careerDb.transaction('data','readwrite');tx.objectStore('data').put(value,key);tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(tx.error || Error('No se pudo guardar la copia local.'));});
}
async function careerStoreInit(){
  try {
    _careerDb=await careerOpenDB();
    const stored=await careerDBRead('career');
    if(stored && typeof stored==='object') {_careerCacheObj=stored;}
    else {const raw=localStorage.getItem(CAREER_KEY);if(raw){const old=JSON.parse(raw);await careerDBWrite('career',old);_careerCacheObj=old;}}
  } catch(e) {console.error('No se pudo abrir la copia de trayectorias:',e);}
}
function getCareerData() {
  if(_careerCacheObj)return _careerCacheObj;
  try {const raw=localStorage.getItem(CAREER_KEY)||'{}';_careerCacheObj=JSON.parse(raw);}catch(e){_careerCacheObj={};}
  return _careerCacheObj;
}
function saveCareerData(data) {
  const raw=JSON.stringify(data);_careerCacheObj=data;
  if(_careerDb){
    const copy=JSON.parse(raw);
    _careerWrite=_careerWrite.catch(()=>{}).then(()=>careerDBWrite('career',copy));
    _careerWrite.catch(e=>{console.error(e);showToast('No se pudo guardar la copia local de trayectorias. Conserva tu JSON.');});
  } else {
    try{localStorage.setItem(CAREER_KEY,raw);}catch(e){console.error(e);showToast('No se pudo guardar la copia local de trayectorias. Conserva tu JSON.');}
  }
}

function nextCareerOrder(stints) {
  const list = stints || [];
  const maxNumeric = list.reduce((m, s) => typeof s.order === 'number' ? Math.max(m, s.order) : m, -1);
  return Math.max(maxNumeric + 1, list.length);
}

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

function ensureStintId(stint) {
  if (!stint.id) stint.id = 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  return stint.id;
}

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

function movementYear(mov) {
  if (mov && mov.fecha) {
    const m = String(mov.fecha).match(/^(\d{4})-/);
    if (m) return parseInt(m[1]);
  }
  return new Date().getFullYear();
}

function upsertCareerFromMovement(mov,batchData=null) {
  if (!mov?.jugador || mov.cancelado || (mov.compensada&&!mov.destinoReal) || !mov.fecha || !/^\d{4}-/.test(mov.fecha)) return;
  const key = mov.jugador.toLowerCase();
  const year = movementYear(mov);
  const data = batchData||getCareerData();
  if (!data[key]) data[key] = [];
  const stints = data[key];

  const origenAlias = mov.origen ? resolveTeamAlias(mov.origen) : null;
  const origenTeam = origenAlias ? origenAlias.canonical : mov.origen;
  const destinoAlias = mov.destino ? resolveTeamAlias(mov.destino) : null;
  const destinoTeam = destinoAlias ? destinoAlias.canonical : mov.destino;

  if (mov.tipo === 'Baja') {
    if (origenTeam && origenTeam !== '—') {
      const open = [...stints].reverse().find(s => s.team === origenTeam && (!s.from||s.from<=year) && !s.to);
      if (open) open.to = year;
    }
    if(!batchData)saveCareerData(data);
    return;
  }

  if (!destinoTeam || destinoTeam === '—' || isNonTeam(destinoTeam)) return;

  if ((mov.tipo === 'Traspaso' || mov.tipo === 'Alta' || mov.tipo === 'Retorno cesión') && origenTeam && origenTeam !== '—' && origenTeam !== destinoTeam) {
    const openElsewhere = [...stints].reverse().find(s => s.team === origenTeam && (!s.from||s.from<=year) && !s.to);
    if (openElsewhere) openElsewhere.to = year;
  }

  const options=stints.filter(s=>s.team===destinoTeam&&(!s.from||+s.from<=year)&&(!s.to||s.to>=year));
  let stint=options.find(s=>!s.to) || options.find(s=>s.entryDate===mov.fecha) || options.find(s=>s.to>year);
  if(!stint && !['Alta','Traspaso','Cesión','Retorno cesión'].includes(mov.tipo))return;
  if(!stint && options.some(s=>s.to==year&&!s.entryDate)&&!activeMovements().some(m=>m.jugador===mov.jugador&&m.origen===mov.destino&&m.fecha<mov.fecha&&movementYear(m)===year))return;
  if (!stint) {
    const logoHistMatch = destinoAlias ? findTeamLogoHistoryEntry(destinoTeam, year) : null;
    stint = { id: 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8), team: destinoTeam, aliasNombre: destinoAlias ? mov.destino : '', aliasLogo: logoHistMatch ? logoHistMatch.logo : '', from: year, entryDate:mov.fecha, vinculo:mov.tipo==='Cesión'?'cedido':'', to: null, contrato: '', comp: (TEAM_COMPETITIONS[destinoTeam] || [])[0] || '', salarios: {}, playerName: mov.jugador };
    stints.push(stint);
    insertStintChronologically(stints, stint);
  }
  ensureStintId(stint);
  if (mov.contrato && mov.contrato !== '—') stint.contrato = mov.contrato;
  if (!stint.comp) stint.comp = (TEAM_COMPETITIONS[destinoTeam] || [])[0] || '';
  if (mov.salario) {
    if (!stint.salarios) stint.salarios = {};

    stint.salarios[`${year}-${year + 1}`] = mov.salario;
  }
  stint.playerName = mov.jugador;

  if(!batchData)saveCareerData(data);
}

function parseSeasonYear(label) {
  const m = String(label || '').match(/\d{4}/);
  return m ? parseInt(m[0], 10) : 9999;
}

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

const WC = { blocks: [], running: false, stop: false, teamIdx: null };
const WC_DONE_KEY = 'em_wc_done';

let _wcToastId = null;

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

const WC_FLAG_LABEL = {
  single: ['⚠️ Año suelto', 'Wikipedia solo da un año: revisa Desde/Hasta'],
  college: ['🎓 Universidad', 'Etapa universitaria'],
  coach: ['🧑‍💼 Entrenador', 'Etapa como entrenador'],
  newteam: ['🆕 Equipo nuevo', 'Se creará al importar (puedes cambiar el nombre)'],
  dup: ['= Ya existe', 'Ya hay una etapa en ese equipo con el mismo año de inicio: si la marcas, solo se actualiza el año de fin'],
  near: ['≈ Parecida', 'Ya hay una etapa en ese equipo con años que se solapan']
};

const PH_BASKET_RE = /basket|baloncest|basquet|bàsquet|pallacanestro|košark|koszyk|kosarka|μπάσκετ|καλαθοσφα/i;

const PH_BAD_FILE_RE = /(logo|crest|badge|escudo|emblem|flag|bandera|\bmap\b|mapa|signature|firma|autograph|squad|roster|team[ _-]?photo|plantilla|equipo|group|celebrat|trophy|trofeo)|\.svg$/i;

document.addEventListener('paste', async (e) => {
  const panel = document.getElementById('player-panel');
  if (!isAdmin() || !panel || !panel.classList.contains('open') || !currentPanelPlayer) return;
  const t = e.target;
  const inField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  const img = [...((e.clipboardData && e.clipboardData.items) || [])].find(i => i.type.startsWith('image/'));
  if (img) { e.preventDefault(); const f=img.getAsFile();if(f)await careerUploadFiles([f],!e.target.closest?.('.photo-editor'));return; }
  if (!inField) {
    const txt = ((e.clipboardData && e.clipboardData.getData('text')) || '').trim();
    if (/^https?:\/\/\S+$/i.test(txt) && (/\.(png|jpe?g|webp|gif|avif)(\?\S*)?$/i.test(txt) || /upload\.wikimedia\.org/i.test(txt))) { e.preventDefault(); ppSetPhoto(txt); showToast('📷 Enlace de foto pegado'); }
  }
});

document.addEventListener('dragover', (e) => { if (isAdmin()&&e.target.closest?.('#player-panel .eq-logo-edit,#career-photo-drop')) e.preventDefault(); });
document.addEventListener('drop', async (e) => {
  if (!isAdmin()||!e.target.closest?.('#player-panel .eq-logo-edit,#career-photo-drop')) return;
  e.preventDefault();
  const files=[...(e.dataTransfer.files||[])];
  if(files.length){const history=!!e.target.closest('#career-photo-drop');await careerUploadFiles(history?files:files.slice(0,1),!history);return;}
  if(e.target.closest('#career-photo-drop'))return;
  const url = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text') || '').trim();
  if (/^https?:\/\//i.test(url)) ppSetPhoto(url);
});

document.addEventListener('error', (e) => {
  const img = e.target;
  if (!img || img.tagName !== 'IMG') return;
  const av = img.closest && img.closest('.av');
  if (av && !av.dataset.fb) { av.dataset.fb = '1'; av.textContent = (img.alt || '').split(' ').slice(0, 2).map(w => w[0] || '').join('').toUpperCase(); }
}, true);

const HEADSHOT_API = '/api/player-headshots';

const LEAGUE_HEADSHOT_PRIORITY = ['EuroLeague', 'EuroCup', 'ACB', 'GBL', 'LBA', 'BCL', 'ABA League', 'LNB Pro A', 'BBL', 'LKL', 'Winner League', 'FIBA Europe Cup', 'Primera FEB', 'BSL', 'Serie A2', 'LNB Pro B', 'ProA', 'NKL', 'A2 Grecia', 'TBL', 'Liga Leumit', 'ABA League 2', 'PLK', '1 Liga Polska', 'OBLK', 'NBA'];

const HEADSHOT_PER_TEAM = ['ACB', 'GBL', 'Primera FEB'];
const _phRosterCache = new Map();    
window._phWarnings = new Set();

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

window._ph = { results: [], running: false, stop: false };

const MIRROR_API = '/api/save-photo';
window._mirror = { running: false, stop: false, cfg: null, loading: false, failed: [] };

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

  const previousInfo = PLAYER_INFO[key] || {};
  const prevNames = previousInfo.prevNames || null;
  const fotosHistoria = Array.isArray(previousInfo.fotosHistoria) ? previousInfo.fotosHistoria : [];
  if (!posicion && !altura && !nacionalidad && !nacionalidad2 && !foto && !fechaNacimiento && !peso && !mano && !dorsal) {
    if (prevNames || fotosHistoria.length) PLAYER_INFO[key] = { ...(prevNames ? { prevNames } : {}), fotosHistoria };
    else delete PLAYER_INFO[key];
  } else {
    PLAYER_INFO[key] = { ...previousInfo, posicion, altura, nacionalidad, nacionalidad2, foto, fechaNacimiento, peso, mano, dorsal, fotosHistoria };
    if (prevNames) PLAYER_INFO[key].prevNames = prevNames;
  }
  refreshNacionalidadList();

  const ini = s => s.split(' ').slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
  const avatarEl = document.getElementById('pp-avatar');
  if (foto) {
    avatarEl.innerHTML = `<img loading="lazy" decoding="async" src="${foto}" alt="${currentPanelPlayer}" decoding="async" style="width:100%; height:100%; object-fit:cover; border-radius:inherit;" onerror="this.parentElement.textContent='${ini(currentPanelPlayer)}';">`;
  } else {
    avatarEl.textContent = ini(currentPanelPlayer);
  }

  saveDataDebounced();
}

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

function closePlayerPanel() {
  document.getElementById('player-panel').classList.remove('open');
  document.getElementById('pp-overlay').classList.remove('open');

  navDetachPage('jugador');
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closePlayerPanel();
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const pj = document.getElementById('pj-page');
  const eqp = document.getElementById('eq-page');
  const lgp = document.getElementById('liga-page');
  if ((pj && pj.classList.contains('open')) || (eqp && eqp.classList.contains('open')) || (lgp && lgp.classList.contains('open'))) navBack();
});

let sortState = { mov: { col: null, dir: 1 }, fa: { col: null, dir: 1 } };

function sortTable(table, col, thEl) {
  const state = sortState[table];
  if (state.col === col) {
    state.dir *= -1;
  } else {
    state.col = col;
    state.dir = 1;
  }

  const scope = table === 'mov' ? '#view-movimientos' : '#view-agentes';
  document.querySelectorAll(`${scope} th.sortable`).forEach(th => {
    th.classList.remove('asc','desc');
  });
  thEl.classList.add(state.dir === 1 ? 'asc' : 'desc');

  if (table === 'mov') {window.movLimit=20;renderMov();}
  else {window.faLimit=20;renderAgentes();}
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
  if (!col){
    const rank=r=>{
      const active=r.status==='expira'&&!isNonTeam(r.team)&&r.team&&r.team!=='—';
      const info=getPlayerInfo(r.name);
      const photo=!!info.foto||(Array.isArray(info.fotosHistoria)&&info.fotosHistoria.some(p=>p?.url&&p.team&&p.season));
      // Active players first, then active coaches, free agents, retired.
      return (active?(r.isCoach?2:photo?0:1):r.status==='fa'?3:4);
    };
    return rows.map((r,i)=>({r,i,rank:rank(r)})).sort((a,b)=>a.rank-b.rank||a.r.name.localeCompare(b.r.name,'es')||a.i-b.i).map(v=>v.r);
  }
  return [...rows].sort((a, b) => {
    let av, bv;
    if (col === 'rumores') { av = a.rumores.length; bv = b.rumores.length; return (av - bv) * dir; }
    av = (a[col] || '').toString().toLowerCase();
    bv = (b[col] || '').toString().toLowerCase();
    return av < bv ? -dir : av > bv ? dir : 0;
  });
}

window.currentSalaryYears = window.currentSalaryYears || ['movimientos'];

function resolvePlayerDisplayName(lowerKey, stint) {
  if (stint && stint.playerName) return stint.playerName;
  for (const team in ROSTERS) {
    const found = (ROSTERS[team] || []).find(p => p.n && p.n.toLowerCase() === lowerKey);
    if (found) return found.n;
  }

  return lowerKey.replace(/(^|\s|-)\S/g, c => c.toUpperCase());
}

window.currentTopSalaryYears = window.currentTopSalaryYears || ['movimientos'];

function delMov(id){ delMovWithUndo(id); }
function delRumor(id){ delRumorWithUndo(id); }

  function updatePlantillasCompSelect() {
  const sel = document.getElementById('fp-comp');
  if (!sel) return;
  const cur = sel.value;  
  const allComps = getAllCompetitions();

  sel.innerHTML = '<option value="">Todas las competiciones</option>' + 
                  allComps.map(c => `<option value="${c.key}">${c.label}</option>`).join('');

  if (Array.from(sel.options).some(o => o.value === cur)) {
    sel.value = cur;
  }
}

(function initVerticalChartDragScroll() {
  let isDown = false, activeEl = null, startX = 0, scrollStart = 0, moved = false, suppressClick = false;

  document.addEventListener('mousedown', (e) => {
    const wrap = e.target.closest('.vertical-chart-wrap');
    if (!wrap) return;
    if (wrap.scrollWidth <= wrap.clientWidth) return;  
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
      if (!moved) activeEl.classList.add('dragging');  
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

  document.addEventListener('click', (e) => {
    if (suppressClick && e.target.closest('.vertical-chart-wrap')) {
      e.preventDefault();
      e.stopPropagation();
      suppressClick = false;
    }
  }, true);
})();

let isRouting = false;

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

let _navIdx = 0;           
let _navApplying = false;

function navBasePath() { return "/" + location.search; }
function navPageUrl(page) {
  if (!page) return navBasePath();
  if (page.type === 'partido') return navBasePath() + '#partido-' + page.id;
  return ['jugador','equipo','liga'].includes(page.type) ? '/' + page.type + '/' + encodeURIComponent(page.id) + (page.season ? '/' + page.season : '') + location.search : navBasePath() + '#/' + page.type + '/' + encodeURIComponent(page.id);
}

function navPush(page) {
  if (_navApplying || isRouting) return;
  const cur = history.state;
  const curOk = !!(cur && cur.nav);
  if (curOk && cur.tab === currentTab && JSON.stringify(cur.page || null) === JSON.stringify(page || null)) return;
  _navIdx = (curOk ? cur.idx : _navIdx) + 1;
  history.pushState({ nav: true, idx: _navIdx, tab: currentTab, page: page || null }, '', navPageUrl(page));
}

function navUpdatePage(patch) {
  const cur = history.state;
  if (_navApplying || !cur || !cur.nav || !cur.page) return;
  history.replaceState({ ...cur, page: { ...cur.page, ...patch } }, '', navPageUrl({ ...cur.page, ...patch }));
}

function navDetachPage(type) {
  const cur = history.state;
  if (_navApplying || isRouting || !cur || !cur.nav || !cur.page || cur.page.type !== type) return;
  history.replaceState({ nav: true, idx: cur.idx, tab: currentTab, page: null }, '', navBasePath());
}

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
      whenReady('actas',()=>{
        if(history.state?.page?.id!==page.id || history.state?.page?.type!=='partido')return;
        if(_partidosCacheById[page.id])viewMatchStats(page.id);else fetchMatchPage(page.id);
      });
    }
  } finally {
    _navApplying = false; isRouting = prevRouting;
  }
}

function navBack() {
  const cur = history.state;
  if (cur && cur.nav && cur.idx > 0) { history.back(); return; }

  navApply({ tab: currentTab, page: null });
  history.replaceState({ nav: true, idx: 0, tab: currentTab, page: null }, '', navBasePath());
}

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

let _boxscoreReviewState = null;

const BXR_STAT_KEYS = ['min','pts','t2c','t2i','t3c','t3i','tlc','tli','rebO','rebD','reb','ast','per','rob','tap','pf','fr','val','dnp'];

let _partidosCacheById = {};

let _mmsCurrentMatchId = null;
let _mmsEditMode = false;

let _editingMatchId = null;

let _allPartidosCache = null;  
window.partidosLimit = 20;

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

let _mmsCurrentTab = 'ambos';


// Indicador de filtros activos al cerrar el panel del móvil.
for(const toggle of document.querySelectorAll('.phone-filter')){
 const panel=toggle.parentElement;
 const update=()=>{toggle.dataset.count=[...panel.querySelectorAll('select,input[type=date],input[type=month]')].filter(el=>el.value).length};
 panel.addEventListener('change',update);
 panel.addEventListener('click',update);
 update();
}

// Navegación compacta. Los botones originales mantienen el enrutado y los permisos.
(()=>{
 const nav=document.querySelector('.nav .tabs');
 if(!nav)return;
 const key=document.querySelector('.global-search-kbd');
 if(key&&/Mac|iPhone|iPad/.test(navigator.platform))key.textContent='⌘ K';
 const more=document.createElement('button');
 more.className='nav-more';more.type='button';
 more.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>Más';
 const panel=document.createElement('div');panel.id='nav-extras';panel.hidden=true;
 more.setAttribute('aria-controls',panel.id);more.setAttribute('aria-expanded','false');
 for(const b of nav.querySelectorAll('.tab')){
   if(/setTab\('(inicio|movimientos|plantillas|agentes)'/.test(b.getAttribute('onclick')))continue;
   b.classList.add('nav-secondary');
   const copy=document.createElement('button');copy.type='button';copy.innerHTML=b.innerHTML;
   copy.onclick=()=>{if(!b.classList.contains('admin-only-tab')||isAdmin())b.click();close()};
   copy.dataset.admin=String(b.classList.contains('admin-only-tab'));panel.append(copy);
 }
 nav.append(more);document.body.append(panel);
 function close(){panel.hidden=true;more.setAttribute('aria-expanded','false')}
 more.onclick=()=>{
  if(!panel.hidden)return close();
  for(const b of panel.children)b.hidden=b.dataset.admin==='true'&&!isAdmin();
  panel.hidden=false;more.setAttribute('aria-expanded','true');
 };
 document.addEventListener('click',e=>{if(!more.contains(e.target)&&!panel.contains(e.target))close()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){close();more.focus()}});
 matchMedia('(max-width:1023px)').addEventListener('change',close);
})();
