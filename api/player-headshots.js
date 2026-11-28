// api/player-headshots.js
// Endpoint serverless (Vercel / Netlify / Node ≥18) sin dependencias externas.
//
//   GET /api/player-headshots?league=ACB&team=Real%20Madrid&season=2026
//   GET /api/player-headshots?league=EuroLeague&season=2026&debug=1
//
// Devuelve { players: [{ name, team, photo, source }], warning?, cached? }.
// El navegador no puede pedir estas webs directamente (CORS), por eso va por aquí.
//
// NOTA: EuroLeague/EuroCup usan una API JSON; el resto son scrapers de HTML escritos
// de forma tolerante (no dependen de una clase CSS concreta). Si una web cambia su diseño,
// usa &debug=1 para ver cuántos jugadores saca y una muestra.

const CACHE = new Map();
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hora
const FETCH_TIMEOUT_MS = 9000;

const KNOWN_LEAGUES = new Set([
  'EuroLeague', 'EuroCup', 'ACB', 'GBL', 'LBA',
  'BCL', 'ABA League', 'LNB Pro A', 'BBL', 'LKL', 'Winner League',
  'FIBA Europe Cup', 'Primera FEB',
  'BSL', 'Serie A2', 'LNB Pro B', 'ProA', 'NKL', 'A2 Grecia', 'TBL', 'Liga Leumit', 'ABA League 2'
]);

// ── utilidades ─────────────────────────────────────────────────────────────
function norm(s) {
  return String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

// "LUWAWU-CABARROT, Timothe" -> "Timothe LUWAWU-CABARROT"
function flipLastFirst(name) {
  const s = String(name || '').trim();
  if (!s.includes(',')) return s;
  const [last, ...rest] = s.split(',');
  return `${rest.join(' ').trim()} ${last.trim()}`.trim();
}

function absUrl(base, href) {
  if (!href) return '';
  try { return new URL(href, base).toString(); } catch { return ''; }
}

function seasonStartYear() {
  const d = new Date();
  return d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1; // jul-jun
}

async function fetchText(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; BasketRadarBot/1.0)',
        'Accept': 'text/html,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
      }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
    return await res.text();
  } finally { clearTimeout(timer); }
}

const stripTags = h => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

function parseAttrs(tag) {
  const out = {};
  tag.replace(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (_, k, a, b) => { out[k.toLowerCase()] = a !== undefined ? a : b; return ''; });
  return out;
}

// Next.js sirve las imágenes como /_next/image?url=<original codificada>&w=..: se devuelve la original
function unwrapNextImage(u) {
  try {
    const x = new URL(u);
    if (/\/_next\/image/.test(x.pathname) && x.searchParams.get('url')) return absUrl(x.origin, x.searchParams.get('url'));
  } catch (_) {}
  return u;
}

// Foto utilizable de una etiqueta <img> (src, data-src, srcset...)
function imgSrc(attrs, base) {
  let raw = attrs['data-src'] || attrs['data-lazy-src'] || attrs['data-original'] || attrs.src || '';
  if ((!raw || /^data:/i.test(raw)) && attrs.srcset) {
    const parts = attrs.srcset.split(',').map(x => x.trim().split(/\s+/)[0]).filter(Boolean);
    raw = parts[parts.length - 1] || '';   // la última suele ser la más grande
  }
  if (!raw || /^data:/i.test(raw)) return '';
  return unwrapNextImage(absUrl(base, raw.replace(/&amp;/g, '&')));
}

const BAD_PHOTO_RE = /logo|banner|sponsor|icon|placeholder|default|silueta|noimage|no-image|blank|spacer|escudo|crest|flag|\.svg(\?|$)|\.gif(\?|$)/i;

function looksLikePersonName(n) {
  if (!n) return false;
  const words = n.trim().split(/\s+/);
  return words.length >= 2 && words.length <= 6 && n.length <= 50 && !/\d/.test(n);
}

// Todos los <img> con un nombre razonable en alt/title (caso: la web pone el nombre en el alt)
function imgNamePairs(html, base) {
  const out = [];
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const a = parseAttrs(m[0]);
    const photo = imgSrc(a, base);
    const name = [a.alt, a.title].map(x => flipLastFirst(stripTags(x))).find(looksLikePersonName);
    if (name && photo && !BAD_PHOTO_RE.test(photo) && !BAD_PHOTO_RE.test(name)) out.push({ name, photo });
  }
  return out;
}

// Enlaces a fichas de jugador. Une el nombre y la foto aunque estén en <a> distintos
// (un enlace con la foto y otro con el nombre) agrupando por la URL de la ficha.
function linkedPlayers(html, base, hrefRe) {
  const byHref = new Map();
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = parseAttrs(`<a ${m[1]}>`).href || '';
    if (!hrefRe.test(href)) continue;
    const key = absUrl(base, href);
    const rec = byHref.get(key) || { name: '', photo: '' };
    for (const im of m[2].matchAll(/<img\b[^>]*>/gi)) {
      const a = parseAttrs(im[0]);
      const p = imgSrc(a, base);
      if (p && !BAD_PHOTO_RE.test(p) && !rec.photo) rec.photo = p;
      const n = [a.alt, a.title].map(x => flipLastFirst(stripTags(x))).find(looksLikePersonName);
      if (n && !rec.name) rec.name = n;
    }
    if (!rec.name) {
      const t = flipLastFirst(stripTags(m[2].replace(/<img\b[^>]*>/gi, ' ')));
      if (looksLikePersonName(t)) rec.name = t;
    }
    byHref.set(key, rec);
  }
  return [...byHref.values()].filter(r => r.name && r.photo);
}

function dedupe(list) {
  const seen = new Set();
  return list.filter(p => {
    const k = norm(p.name);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ── 1. EUROLEAGUE & EUROCUP (API JSON oficial) ─────────────────────────────
// Se piden la temporada actual y la anterior y se unen (actual primero): así también salen
// agentes libres y jugadores que cambiaron de liga. La API pagina, por eso el bucle.
async function fetchPeoplePaged(compCode, seasonCode) {
  const base = `https://api-live.euroleague.net/v2/competitions/${compCode}/seasons/${seasonCode}/people`;
  const all = [];
  let firstOfPrev = null;
  for (let page = 0; page < 20; page++) {
    const raw = await fetchText(`${base}?limit=500&offset=${all.length}`);
    const json = JSON.parse(raw);
    const items = Array.isArray(json) ? json : (json.data || json.people || []);
    if (!items.length) break;
    const firstId = JSON.stringify(items[0]).slice(0, 200);
    if (firstId === firstOfPrev) break;          // la API ignoró el offset: evita bucle infinito
    firstOfPrev = firstId;
    all.push(...items);
    const total = Array.isArray(json) ? null : (json.total ?? json.count ?? null);
    if (total !== null && all.length >= total) break;
    if (Array.isArray(json)) break;              // respuesta sin paginación
  }
  return all;
}

async function fetchEuroleagueFamily(compCode, startYear) {
  const label = compCode === 'E' ? 'EuroLeague' : 'EuroCup';
  const seasons = [`${compCode}${startYear}`, `${compCode}${startYear - 1}`];
  const settled = await Promise.allSettled(seasons.map(sc => fetchPeoplePaged(compCode, sc)));
  const players = [];
  let lastError = '';
  settled.forEach(r => {
    if (r.status === 'rejected') { lastError = r.reason?.message || String(r.reason); return; }
    r.value.forEach(item => {
      const p = item.person || item;
      const imgs = item.images || p.images || {};
      const photo = imgs.headshot || p.headshot || imgs.profile || '';
      const club = item.club || p.club || {};
      const name = flipLastFirst(p.name || `${p.firstName || ''} ${p.lastName || ''}`);
      if (name && photo && !/default|placeholder/i.test(photo)) {
        players.push({ name, team: club.name || club.tvCode || '', photo, source: label });
      }
    });
  });
  if (!players.length && lastError) throw new Error(lastError);
  return dedupe(players);
}

// ── 2. ACB (acb.com) ──────────────────────────────────────────────────────
// Web nueva (Next.js): acb.com/es/liga/equipos/<club>-<id>/plantilla. Cada jugador es un enlace
// a /es/liga/jugadores/<nombre>-<id> con dos <img>: "Logo equipo de <Nombre completo>" y "<N. Apellido> photo".
const ACB_BASE = 'https://acb.com';
const ACB_ALIASES = { 'fc barcelona': 'barca', 'barcelona': 'barca', 'baskonia': 'kosner baskonia', 'bilbao basket': 'surne bilbao',
  'joventut badalona': 'asisa joventut', 'joventut': 'asisa joventut', 'gran canaria': 'dreamland gran canaria', 'tenerife': 'la laguna tenerife',
  'manresa': 'kidsandus manresa', 'zaragoza': 'casademont zaragoza', 'girona': 'fiatc girona', 'lleida': 'ilerna lleida',
  'andorra': 'morabanc andorra', 'obradoiro': 'monbus obradoiro', 'burgos': 'recoletas salud san pablo burgos', 'coruna': 'leyma coruna' };

const slugToName = slug => String(slug || '').replace(/-\d+$/, '').replace(/-/g, ' ').trim();

async function findAcbTeamSlug(teamName) {
  const html = await fetchText(`${ACB_BASE}/es/liga/equipos`);
  const target = norm(ACB_ALIASES[norm(teamName)] || teamName);
  const seen = new Map();
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = parseAttrs(`<a ${m[1]}>`).href || '';
    const sm = href.match(/\/liga\/equipos\/([a-z0-9-]+-\d+)\/?$/i);
    if (!sm) continue;
    const alt = (m[2].match(/alt="([^"]*)"/i) || [])[1] || '';
    const label = norm(alt.replace(/\s*logo\s*$/i, '') || stripTags(m[2]) || slugToName(sm[1]));
    seen.set(sm[1], `${label} ${norm(slugToName(sm[1]))}`);
  }
  let best = '', bestScore = 0;
  for (const [slug, label] of seen) {
    const words = new Set(label.split(' '));
    let score = label.split(' ').join(' ') === target ? 100 : 0;
    if (!score && (label.includes(target) || target.includes(label.split(' ')[0] + ' ' + (label.split(' ')[1] || '')))) score = 60;
    if (!score) score = target.split(' ').filter(w => w.length > 2 && words.has(w)).length * 20;
    if (score > bestScore) { bestScore = score; best = slug; }
  }
  return bestScore >= 20 ? best : '';
}

async function fetchAcbTeam(teamName) {
  if (!teamName) return [];
  const slug = await findAcbTeamSlug(teamName);
  if (!slug) return [];
  const url = `${ACB_BASE}/es/liga/equipos/${slug}/plantilla`;
  const html = await fetchText(url);
  const out = [];
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = parseAttrs(`<a ${m[1]}>`).href || '';
    const hm = href.match(/\/liga\/(?:jugadores|entrenadores)\/([a-z0-9-]+)\/?$/i);
    if (!hm) continue;
    let name = '', photo = '';
    for (const im of m[2].matchAll(/<img\b[^>]*>/gi)) {
      const a = parseAttrs(im[0]);
      const alt = stripTags(a.alt || '');
      const logo = alt.match(/^Logo equipo de\s+(.+)$/i);
      if (logo) { name = logo[1].trim(); continue; }
      const p = imgSrc(a, ACB_BASE);
      if (p && /photo\s*$/i.test(alt) && !BAD_PHOTO_RE.test(p)) photo = p;
    }
    const slugName = slugToName(hm[1]);
    if (!name) name = slugName.replace(/\b\w/g, c => c.toUpperCase());
    // El slug trae el nombre legal ("walter tavares") y el alt el de uso ("Edy Tavares"): se aceptan ambos
    if (photo) out.push({ name, altNames: [slugName], team: teamName, photo, source: 'ACB' });
  }
  return dedupe(out);
}

// ── 3. GBL GRECIA (esake.gr, versión /en/ para nombres en alfabeto latino) ──
// Los idteam NO se escriben a mano: se descubren leyendo los enlaces de la propia web.
async function fetchEsakeTeam(teamName) {
  if (!teamName) return [];
  const key = norm(teamName);
  const hubUrl = 'https://www.esake.gr/en/action/EsaketeamView?idteam=00000001&mode=1';
  const hub = await fetchText(hubUrl);
  let idteam = '';
  let best = 0;
  for (const m of hub.matchAll(/idteam=(\d+)[^>]*>([\s\S]*?)<\/(?:a|option)>/gi)) {
    const label = norm(stripTags(m[2]));
    if (!label) continue;
    let score = 0;
    if (label === key) score = 100;
    else if (label.includes(key) || key.includes(label)) score = 60;
    if (score > best) { best = score; idteam = m[1]; }
  }
  if (!idteam) return [];

  const url = `https://www.esake.gr/en/action/EsaketeamView?idteam=${idteam}&mode=1`;
  const html = idteam === '00000001' ? hub : await fetchText(url);
  const linked = linkedPlayers(html, url, /EsakeplayerView/i);
  return dedupe(linked).map(p => ({ ...p, team: teamName, source: 'GBL (ESAKE)' }));
}

// ── 4. RESTO DE LIGAS (LBA, BCL, ABA, LNB, BBL, LKL, Winner League) ───────
// Extractor genérico: enlaces a fichas de jugador + imágenes con el nombre en alt/title.
const GENERIC_LEAGUE_URLS = {
  'LBA': 'https://www.legabasket.it/protagonisti/giocatori',
  'BCL': 'https://www.championsleague.basketball/en/players',
  'ABA League': 'https://www.aba-liga.com/players/',
  'LNB Pro A': 'https://www.lnb.fr/pro-a/joueurs',
  'BBL': 'https://www.easycredit-bbl.de/spieler',
  'LKL': 'https://www.lkl.lt/zaidejai',
  'Winner League': 'https://basket.co.il/players.asp?lang=en',
  // SIN VERIFICAR: URLs a ajustar con &debug=1 (si devuelve 0, la web carga los jugadores por JS o la ruta es otra)
  'FIBA Europe Cup': 'https://www.fiba.basketball/en/europecup/players',
  'Primera FEB': 'https://www.feb.es/primera-feb/jugadores',
  // Liga turca y segundas divisiones: SIN VERIFICAR (usa el botón "Comprobar webs" del admin).
  // Si una falla, basta con cambiar aquí la URL; el extractor genérico hace el resto.
  'BSL': 'https://www.tbf.org.tr/basketbol-super-ligi/oyuncular',
  'Serie A2': 'https://www.legabasket.it/serie-a2/giocatori',
  'LNB Pro B': 'https://www.lnb.fr/pro-b/joueurs',
  'ProA': 'https://www.easycredit-bbl.de/pro-a/spieler',
  'NKL': 'https://www.nkl.lt/zaidejai',
  'A2 Grecia': 'https://www.esake.gr/en/action/EsakeA2Players',
  'TBL': 'https://www.tbf.org.tr/tbl/oyuncular',
  'Liga Leumit': 'https://basket.co.il/players.asp?lang=en&league=leumit',
  'ABA League 2': 'https://www.aba-liga.com/aba2/players/'
};
const PLAYER_HREF_RE = /(player|players|giocator|joueur|spieler|zaidej|jugador|athlete)/i;

async function fetchGenericLeague(league) {
  const url = GENERIC_LEAGUE_URLS[league];
  if (!url) return [];
  const html = await fetchText(url);
  const list = [...linkedPlayers(html, url, PLAYER_HREF_RE), ...imgNamePairs(html, url)];
  return dedupe(list).map(p => ({ ...p, source: league }));
}

function fetchLeague(league, team, season) {
  if (league === 'EuroLeague') return fetchEuroleagueFamily('E', season);
  if (league === 'EuroCup') return fetchEuroleagueFamily('U', season);
  if (league === 'ACB') return fetchAcbTeam(team);
  if (league === 'GBL') return fetchEsakeTeam(team);
  return fetchGenericLeague(league);
}

// ── Comprobación de todas las webs: /api/player-headshots?league=health ──
// Prueba cada fuente desde el servidor (que sí puede llegar a esas webs) y dice si responde,
// cuántos jugadores con foto saca y si la primera imagen se descarga.
const HEALTH_SAMPLE_TEAM = { ACB: 'Real Madrid', GBL: 'Olympiacos' };

async function checkOne(league, season) {
  const t0 = Date.now();
  const res = { league, ok: false, count: 0, ms: 0 };
  try {
    const list = await fetchLeague(league, HEALTH_SAMPLE_TEAM[league] || '', season);
    res.count = list.length;
    res.ms = Date.now() - t0;
    res.sample = list.slice(0, 2).map(p => p.name);
    if (!list.length) { res.warning = 'La web responde pero no se ha podido extraer ningún jugador con foto (URL o estructura distinta)'; return res; }
    try {
      const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 6000);
      const r = await fetch(list[0].photo, { method: 'GET', signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BasketRadarBot/1.0)' } });
      clearTimeout(tm);
      res.photoOk = r.ok && /^image\//i.test(r.headers.get('content-type') || '');
    } catch (_) { res.photoOk = false; }
    res.ok = true;
  } catch (e) {
    res.ms = Date.now() - t0;
    res.warning = e.name === 'AbortError' ? 'Tiempo de espera agotado' : e.message;
  }
  return res;
}

// ── handler ────────────────────────────────────────────────────────────────
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');

  const league = String(req.query.league || '').trim();
  const team = String(req.query.team || '').trim().slice(0, 80);
  const parsedSeason = parseInt(req.query.season, 10);
  const season = Number.isFinite(parsedSeason) ? parsedSeason : seasonStartYear();
  const debug = req.query.debug === '1';

  if (!league) return res.status(400).json({ error: 'Falta parámetro league' });
  if (league === 'health') {
    res.setHeader('Cache-Control', 'no-store');
    const results = await Promise.all([...KNOWN_LEAGUES].map(l => checkOne(l, season)));
    return res.status(200).json({ season, results });
  }
  if (!KNOWN_LEAGUES.has(league)) return res.status(400).json({ error: `Liga no soportada: ${league}` });

  // Las ligas que se descargan enteras no dependen del equipo: misma clave de caché para todos
  const perTeam = league === 'ACB' || league === 'GBL';
  const cacheKey = `${league}|${perTeam ? norm(team) : '*'}|${season}`;
  const cached = CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return res.status(200).json({ players: cached.players, cached: true, ...(debug ? { count: cached.players.length } : {}) });
  }

  try {
    const players = await fetchLeague(league, team, season);

    // Solo se cachean resultados con datos: un fallo puntual no se queda 1 hora
    if (players.length) CACHE.set(cacheKey, { ts: Date.now(), players });
    const body = { players };
    if (!players.length) body.warning = perTeam && !team
      ? `${league} necesita el parámetro team`
      : `No se han podido extraer jugadores de ${league}${team ? ' (' + team + ')' : ''}`;
    if (debug) { body.count = players.length; body.sample = players.slice(0, 3); }
    return res.status(200).json(body);
  } catch (err) {
    return res.status(200).json({ players: [], warning: err.message });
  }
}
