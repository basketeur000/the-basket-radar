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

const KNOWN_LEAGUES = new Set(['PLK','1 Liga Polska','OBLK','NBA',
  'EuroLeague', 'EuroCup', 'ACB', 'GBL', 'LBA',
  'BCL', 'ABA League', 'LNB Pro A', 'BBL', 'LKL', 'Winner League',
  'FIBA Europe Cup', 'Primera FEB',
  'BSL', 'Serie A2', 'LNB Pro B', 'ProA', 'NKL', 'A2 Grecia', 'TBL', 'Liga Leumit', 'ABA League 2'
]);

const DISABLED = {};
// ── utilidades ─────────────────────────────────────────────────────────────
function norm(s) {
  return String(s || '')
    .replace(/[Đđ]/g, 'dj').replace(/[Łł]/g, 'l').replace(/[Øø]/g, 'o').replace(/ß/g, 'ss').replace(/[Ææ]/g, 'ae').replace(/[Œœ]/g, 'oe')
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

async function fetchText(url, timeoutMs = FETCH_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        'Upgrade-Insecure-Requests': '1'
      }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
    return await res.text();
  } finally { clearTimeout(timer); }
}

// Igual que fetchText pero conserva las cookies entre redirecciones (algunas webs fijan una cookie de sesión
// en una redirección y, sin ella, devuelven otra página o entran en bucle).
async function fetchTextCookies(url, referer) {
  const cookies = new Map();
  let cur = url;
  for (let hop = 0; hop < 6; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(cur, {
        redirect: 'manual',
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'el-GR,el;q=0.9,en;q=0.8',
          ...(referer ? { 'Referer': referer } : {}),
          ...(cookies.size ? { 'Cookie': [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {})
        }
      });
      const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie()
        : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
      setCookies.forEach(sc => { const [kv] = sc.split(';'); const i = kv.indexOf('='); if (i > 0) cookies.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim()); });
      const loc = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && loc) { cur = absUrl(cur, loc); continue; }
      if (!res.ok) throw new Error(`HTTP ${res.status} en ${cur}`);
      return await res.text();
    } finally { clearTimeout(timer); }
  }
  throw new Error(`Demasiadas redirecciones en ${url}`);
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
  return list.map(p => ({ ...p, name: undouble(String(p.name || '').replace(/\s+/g, ' ').trim()) })).filter(p => {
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

// La web oficial se mudó a www.euroleaguebasketball.com (antes .net) con otra estructura de direcciones y ahora pinta las
// fichas con JavaScript, así que NO se lee de la web: se sigue usando esta API (api-live.euroleague.net/v2, la misma que usa
// la web), pero con un lector tolerante a cambios en la forma de la respuesta y varias redes de seguridad:
//   1) la foto se busca por contenido (campos headshot/photo/portrait/… en cualquier nivel), no solo en "images.headshot";
//   2) si /people no devuelve fotos suficientes, se pide plantilla club a club (/clubs/<código>/people);
//   3) las "fotos" que se repiten en 3 o más personas son la silueta genérica de la liga y se descartan;
//   4) si hay datos pero ninguna foto, el error enseña los campos reales para localizar el cambio.
const EL_API = 'https://api-live.euroleague.net/v2/competitions';
const EL_IMG_BAD = /default|placeholder|silhouette|no[-_]?photo|nophoto|generic|crest|logo|badge/i;
const EL_SKIP_KEYS = /club|team|crest|logo|sponsor|venue|country|flag/i;

function elPhotoScore(key) {
  if (/headshot/i.test(key)) return 5;
  if (/portrait|photo|picture|avatar/i.test(key)) return 4;
  if (/profile/i.test(key)) return 3;
  if (/image|img/i.test(key)) return 2;
  return 0;
}
// Busca la mejor URL de foto de una persona en cualquier nivel del objeto
function elFindPhoto(node, depth = 0, parentScore = 0) {
  let best = { score: 0, url: '' };
  if (!node || typeof node !== 'object' || depth > 4) return best;
  for (const [k, v] of Object.entries(node)) {
    if (Array.isArray(v)) { v.slice(0, 8).forEach(x => { const r = elFindPhoto(x, depth + 1, Math.max(parentScore, elPhotoScore(k))); if (r.score > best.score) best = r; }); continue; }
    if (v && typeof v === 'object') {
      if (EL_SKIP_KEYS.test(k)) continue;
      const r = elFindPhoto(v, depth + 1, Math.max(parentScore, elPhotoScore(k)));
      if (r.score > best.score) best = r;
    } else if (typeof v === 'string' && /^https?:\/\//i.test(v) && !EL_IMG_BAD.test(v)) {
      // El campo propio debe parecer una foto (headshot/photo/portrait/…); solo hereda del padre si el padre es claramente
      // una foto (headshot, photo, profile…), no el genérico "images": así una imagen "action" o "vertical" no pasa por foto
      const own = elPhotoScore(k);
      const sc = own || (parentScore >= 3 ? parentScore : 0);
      const isImg = /\.(png|jpe?g|webp|avif)(\?|$)/i.test(v) || /cortextech|incrowdsports|euroleague|ctfassets/i.test(v);
      if (sc > best.score && isImg) best = { score: sc, url: v };
    }
  }
  return best;
}
function elExtract(items, label) {
  const out = [];
  items.forEach(item => {
    if (!item || typeof item !== 'object') return;
    const p = item.person || item;
    const photo = elFindPhoto(item).url;
    const club = item.club || p.club || {};
    const name = flipLastFirst(p.name || p.alias || p.displayName || `${p.passportName || p.firstName || ''} ${p.passportSurname || p.lastName || ''}`);
    if (name && photo) out.push({ name, team: club.name || club.editorialName || club.tvCode || '', photo, source: label });
  });
  return out;
}
const elItems = json => Array.isArray(json) ? json : (json.data || json.people || json.items || json.results || []);

// Plantillas club a club (red de seguridad si /people cambia de forma o pagina distinto)
async function fetchPeopleByClub(compCode, seasonCode) {
  const base = `${EL_API}/${compCode}/seasons/${seasonCode}`;
  const clubs = elItems(JSON.parse(await fetchText(`${base}/clubs?limit=100`)));
  const codes = clubs.map(c => c.code || (c.club && c.club.code)).filter(Boolean);
  const res = await Promise.allSettled(codes.map(async code => {
    const club = clubs.find(c => (c.code || (c.club && c.club.code)) === code) || {};
    return elItems(JSON.parse(await fetchText(`${base}/clubs/${encodeURIComponent(code)}/people?limit=500`)))
      .map(it => (it && typeof it === 'object' && !it.club && !(it.person && it.person.club)) ? { ...it, club: { name: club.name || club.editorialName || '', tvCode: club.tvCode || '' } } : it);
  }));
  return res.filter(r => r.status === 'fulfilled').flatMap(r => r.value);
}

async function elSeasonPlayers(compCode, seasonCode, label, diag) {
  let items = [], players = [];
  try { items = await fetchPeoplePaged(compCode, seasonCode); players = elExtract(items, label); }
  catch (e) { diag.push(`${seasonCode} /people: ${e.message}`); }
  if (players.length < 40) {                       // pocas fotos: probamos la vía alternativa club a club
    try {
      const byClub = elExtract(await fetchPeopleByClub(compCode, seasonCode), label);
      if (byClub.length > players.length) { diag.push(`${seasonCode}: /people daba ${players.length} fotos; se usó plantilla por club (${byClub.length})`); players = byClub; }
    } catch (e) { diag.push(`${seasonCode} por club: ${e.message}`); }
  }
  if (!players.length && items.length) {           // hay datos pero ninguna foto: enseñar la forma real para localizar el cambio
    const first = items[0], per = (first && first.person) || first || {};
    diag.push(`${seasonCode}: ${items.length} registros sin foto reconocible · campos: ${Object.keys(first || {}).join(',')} · persona: ${Object.keys(per).join(',')} · muestra: ${JSON.stringify(first).slice(0, 260)}`);
  }
  return players;
}

async function fetchEuroleagueFamily(compCode, startYear) {
  const label = compCode === 'E' ? 'EuroLeague' : 'EuroCup';
  const seasons = [`${compCode}${startYear}`, `${compCode}${startYear - 1}`];
  const diag = [];
  const settled = await Promise.allSettled(seasons.map(sc => elSeasonPlayers(compCode, sc, label, diag)));
  const all = [];
  settled.forEach(r => { if (r.status === 'fulfilled') all.push(...r.value); else diag.push(r.reason && r.reason.message); });
  let merged = dedupe(all);
  // La silueta genérica de la liga se sirve con la MISMA URL para muchos jugadores: no es una foto de nadie
  const uses = new Map();
  merged.forEach(p => uses.set(p.photo, (uses.get(p.photo) || 0) + 1));
  const before = merged.length;
  merged = merged.filter(p => uses.get(p.photo) < 3);
  const dropped = before - merged.length;
  if (!merged.length) throw new Error(`${label}: sin fotos · ${diag.filter(Boolean).join(' | ') || 'la API no devolvió datos'}`);
  merged.stats = { players: before, withPhoto: merged.length, placeholdersDropped: dropped };
  if (dropped || diag.length) merged.note = [dropped ? `${dropped} jugadores con la silueta genérica de la liga (sin foto real) descartados` : '', ...diag].filter(Boolean).join(' · ');
  return merged;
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
    const sm = href.match(/\/liga\/equipos\/([a-z0-9-]+-\d+)\/?(?:[?#].*)?$/i);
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
    const hm = href.match(/\/liga\/(?:jugadores|entrenadores)\/([a-z0-9-]+)\/?(?:[?#].*)?$/i);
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

// ── 3. GBL GRECIA (esake.gr) ───────────────────────────────────────────────
// IDs reales leídos de la propia web (menú de equipos de esake.gr/el/...). Ojo: Olympiacos = 00000002 y
// Panathinaikos = 00000001. Cada jugador aparece como enlace "#3 ROBINSON-EARL JEREMIAH PF" (APELLIDO NOMBRE).
const ESAKE_TEAMS = [
  { id: '00000010', keys: ['aek'] },
  { id: '00000005', keys: ['aris'] },
  { id: '0041ADCB', keys: ['vikos falcons', 'falcons', 'ioannina'] },
  { id: '3CA10C07', keys: ['doxa', 'lefkada', 'lefkadas'] },
  { id: '00000011', keys: ['iraklis', 'herakles'] },
  { id: 'B742845D', keys: ['karditsa'] },
  { id: '0000000A', keys: ['kolossos'] },
  { id: '0000000F', keys: ['maroussi', 'marousi'] },
  { id: 'BB4B460F', keys: ['mykonos'] },
  { id: '00000002', keys: ['olympiacos', 'olympiakos'] },
  { id: '00000001', keys: ['panathinaikos'] },
  { id: '0000000C', keys: ['paok'] },
  { id: '0000000D', keys: ['peristeri'] },
  { id: '2A25C696', keys: ['promitheas'] }
];
const ESAKE_POS_RE = /\s+(PG|SG|SF|PF|C|G|F|GF|FC|G\/F|F\/C|G-F|F-C)$/i;
const ESAKE_NO_PHOTO_RE = /player_tile|team2?\.png|\/skn\/|logo|placeholder|noimage|blank|spacer/i;

async function fetchEsakeTeam(teamName) {
  if (!teamName) return [];
  const key = ` ${norm(teamName)} `;
  const team = ESAKE_TEAMS.find(t => t.keys.some(k => key.includes(` ${k} `)));
  if (!team) return [];

  // Se prueban la versión griega y la inglesa (con cookies y Referer) y se usa la primera que trae enlaces a jugadores
  let url = '', html = '', lastErr = '';
  for (const lang of ['el', 'en']) {
    const u = `https://www.esake.gr/${lang}/action/EsaketeamView?idteam=${team.id}&mode=1`;
    try {
      const h = await fetchTextCookies(u, `https://www.esake.gr/${lang}/action/EsakeTeams`);
      if (!url || /EsakeplayerView/i.test(h)) { url = u; html = h; }
      if (/EsakeplayerView/i.test(h)) break;
    } catch (e) { lastErr = e.message; }
  }
  if (!html) throw new Error(lastErr || 'esake.gr no responde');
  const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
    .map(m => ({ idx: m.index, end: m.index + m[0].length, href: parseAttrs(`<a ${m[1]}>`).href || '', inner: m[2] }))
    .filter(a => /EsakeplayerView\?idplayer=/i.test(a.href));

  const out = [];
  let withName = 0, sample = '';
  let prevEnd = 0;
  for (const a of anchors) {
    const text = stripTags(a.inner);
    // El enlace con el nombre suele empezar por el dorsal ("#3 APELLIDO NOMBRE PG"); si no, se acepta cualquier
    // texto con letras que no sea el botón "ANALYTICS"/"ΑΝΑΛΥΤΙΚΑ"
    const isNameLink = /^#\s*\d+/.test(text) || (/[A-Za-z]{3}/.test(text) && !/analyt|details|ΑΝΑΛΥΤΙΚ/i.test(text) && !/<img/i.test(a.inner));
    if (!isNameLink) continue;
    const name = text.replace(/^#\s*\d+\s*/, '').replace(ESAKE_POS_RE, '').trim();
    const region = html.slice(Math.max(prevEnd, a.idx - 1500), a.idx);
    prevEnd = a.end;
    if (!name) continue;
    withName++;
    if (!sample) sample = html.slice(Math.max(0, a.idx - 700), a.idx + 300).replace(/\s+/g, ' ');
    // Foto: último <img> o background-image "de verdad" justo antes del nombre (se ignoran marcadores y escudos)
    const cands = [];
    for (const im of region.matchAll(/<img\b[^>]*>/gi)) { const s = imgSrc(parseAttrs(im[0]), url); if (s) cands.push(s); }
    for (const bg of region.matchAll(/url\(\s*['"]?([^)'"]+)['"]?\s*\)/gi)) cands.push(absUrl(url, bg[1]));
    const photo = cands.reverse().find(c => c && !ESAKE_NO_PHOTO_RE.test(c));
    if (photo) out.push({ name, team: teamName, photo, source: 'GBL (ESAKE)' });
  }
  const res = dedupe(out);
  res.stats = { players: withName, withPhoto: res.length };
  if (!res.length) {
    // Para ver qué recibe realmente el servidor: alrededor del primer jugador o, si no hay ninguno, el inicio de la página
    const i = html.search(/EsakeplayerView/i);
    const body = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ');
    res.debugHtml = sample || (i >= 0
      ? html.slice(Math.max(0, i - 400), i + 900).replace(/\s+/g, ' ')
      : `[sin enlaces a jugadores] longitud=${html.length} título=${stripTags((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '')} cuerpo=` + stripTags(body).slice(0, 500));
  }
  return res;
}

// ── 3b. PRIMERA FEB (feb.es/competiciones) ──────────────────────────────────
// La lista de clubes sale de la página de estadísticas (g=1 = Primera FEB; t = año de inicio); cada club
// es feb.es/competiciones/Equipo.aspx?i=<id>.
async function fetchFebTeam(teamName, season) {
  if (!teamName) return [];
  const base = 'https://www.feb.es/competiciones';
  const list = await fetchText(`${base}/estadisticas.aspx?g=1&t=${season}&nm=primerafeb`);
  const target = norm(teamName).split(' ').filter(w => w.length > 2 && !['club', 'basket', 'baloncesto', 'balonc', 'caja', 'grupo'].includes(w));
  let best = null, bestScore = 0;
  for (const m of list.matchAll(/Equipo\.aspx\?i=(\d+)[^>]*>([^<]+)</gi)) {
    const words = norm(m[2]).split(' ');
    const score = target.filter(w => words.includes(w)).length;
    if (score > bestScore) { bestScore = score; best = m[1]; }
  }
  if (!best) return [];
  const url = `${base}/Equipo.aspx?i=${best}`;
  const html = await fetchText(url);
  const res = dedupe([...linkedPlayers(html, url, /jugador/i), ...imgNamePairs(html, url)]).map(p => ({ ...p, team: teamName, source: 'Primera FEB' }));
  if (!res.length) {
    const i = html.search(/jugador/i);
    res.debugHtml = html.slice(Math.max(0, i - 300), i + 1200).replace(/\s+/g, ' ');
  }
  return res;
}

// ── 4. RESTO DE LIGAS (LNB, LKL, Winner League) ───────
// Extractor genérico: enlaces a fichas de jugador + imágenes con el nombre en alt/title.
const GENERIC_LEAGUE_URLS = {
  'LNB Pro A': 'https://www.lnb.fr/pro-a/joueurs',
  'LNB Pro B': 'https://www.lnb.fr/pro-b/joueurs',
  'Winner League': 'https://basket.co.il/players.asp?lang=en',
  // Webs reales pero que bloquean peticiones de servidor (403): se prueban con cabeceras de navegador
  'BSL': 'https://www.tbf.org.tr/basketbol-super-ligi/oyuncular'
};
const PLAYER_HREF_RE = /(player|players|giocator|joueur|spieler|zaidej|jugador|athlete)/i;

async function fetchGenericLeague(league) {
  const url = GENERIC_LEAGUE_URLS[league];
  if (!url) return [];
  const html = await fetchText(url);
  const list = [...linkedPlayers(html, url, PLAYER_HREF_RE), ...imgNamePairs(html, url)];
  return dedupe(list).map(p => ({ ...p, source: league }));
}

// ── ABA LEAGUE (aba-liga.com) ─────────────────────────────────────────────
// Web propia con HTML clásico. Cada club: /team/<idClub>/<temporada>/1/0/<slug>/  (temporada = año de inicio - 2000,
// p. ej. 2026-27 -> 26; la competición 1 es la ABA League, la 7 es la U19 y no se usa).
// La tabla "Team Roster" trae, por jugador, <img alt="Player Nombre Apellido" src=".../stats/img/foto/heads/head_<idJugador>.png?id=..">
// y un enlace /player/<idJugador>/<temporada>/1/<slug>/. Los clubes salen del menú "Teams" (idéntico en todas las páginas).
// Se descarga la liga entera (como BBL): temporada actual y, si hay tiempo, la anterior para cubrir a los que ya se fueron.
const ABA_BASE = 'https://www.aba-liga.com';
const ABA_TEAMS_FALLBACK = [
  [43, 'borac-mozzart', 'Borac Mozzart'], [1, 'bosna-bh-telecom', 'Bosna BH Telecom'], [12, 'buducnost-voli', 'Budućnost VOLI'],
  [2, 'cibona', 'Cibona'], [100, 'u-bt-cluj-napoca', 'U-BT Cluj-Napoca'], [66, 'cedevita-olimpija', 'Cedevita Olimpija'],
  [18, 'crvena-zvezda-meridianbet', 'Crvena zvezda Meridianbet'], [95, 'dubai-basketball', 'Dubai Basketball'], [17, 'fmp-mrbit', 'FMP MrBit'],
  [30, 'igokea-m-tel', 'Igokea m:tel'], [92, 'perspektiva-ilirija', 'Perspektiva Ilirija'], [10, 'krka', 'Krka'],
  [33, 'mega-superbet', 'Mega Superbet'], [22, 'partizan-mozzart-bet', 'Partizan Mozzart Bet'], [110, 'slovan-bratislava', 'Slovan Bratislava'],
  [74, 'sc-derby', 'SC Derby'], [6, 'hkk-siroki-tt-kabeli', 'HKK Široki TT Kabeli'], [91, 'spartak-office-shoes', 'Spartak Office Shoes'],
  [101, 'bc-vienna', 'BC Vienna'], [3, 'zadar', 'Zadar']
].map(([id, slug, name]) => ({ id: String(id), slug, name }));

// Clubes de la ABA League leídos del menú de la portada; si la portada falla o cambia, la lista fija de arriba
async function abaTeamList() {
  try {
    const html = await fetchText(`${ABA_BASE}/`, 6000);
    const found = new Map();
    for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const tm = (parseAttrs(`<a ${m[1]}>`).href || '').match(/\/team\/(\d+)\/\d+\/1\/0\/([^\/?#]+)/);
      if (!tm || found.has(tm[1])) continue;
      found.set(tm[1], { id: tm[1], slug: tm[2], name: stripTags(m[2]) || slugToName(tm[2]).replace(/\b\w/g, c => c.toUpperCase()) });
    }
    if (found.size >= 8) return [...found.values()];
  } catch (_) { /* se usa la lista fija */ }
  return ABA_TEAMS_FALLBACK;
}

async function fetchAbaTeam(team, yy) {
  const url = team.url || `${ABA_BASE}/team/${team.id}/${yy}/1/0/${team.slug}/`;
  const html = await fetchText(url, 7000);
  // id de jugador -> nombre completo y nombre sin tildes del enlace (el slug del enlace, p. ej. "dzordze-curcic-m")
  const linkName = new Map(), linkSlug = new Map();
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const pm = (parseAttrs(`<a ${m[1]}>`).href || '').match(/\/player\/(\d+)\/\d+\/\d+\/([^\/?#]+)/);
    if (!pm) continue;
    const t = stripTags(m[2]);
    if (t && t.length > (linkName.get(pm[1]) || '').length) linkName.set(pm[1], t);
    let sl = pm[2]; try { sl = decodeURIComponent(sl); } catch (_) {}
    linkSlug.set(pm[1], sl.replace(/-/g, ' ').trim());
  }
  const out = [], seen = new Set();
  for (const im of html.matchAll(/<img\b[^>]*>/gi)) {
    const a = parseAttrs(im[0]);
    const src = imgSrc(a, url);
    const hm = src.match(/\/foto\/heads\/head_(\d+)\.(?:png|jpe?g|webp)/i);
    if (!hm || Number(hm[1]) === 0 || seen.has(hm[1])) continue;
    seen.add(hm[1]);
    const name = stripTags(a.alt || '').replace(/^Player\s+/i, '').trim() || linkName.get(hm[1]) || '';
    if (!name || name.length > 60) continue;
    const alt = linkSlug.get(hm[1]);
    // Sin el "?id=<fecha>" del final: una URL estable (la app compara la foto guardada con la nueva)
    out.push({ name, ...(alt ? { altNames: [alt] } : {}), team: team.name, photo: src.split('?')[0], source: team.league || 'ABA League' });
  }
  return out;
}

async function fetchAbaLeague(season) {
  const yy = ((season % 100) + 100) % 100;
  const teams = await abaTeamList();
  const t0 = Date.now();
  const cur = await Promise.allSettled(teams.map(t => fetchAbaTeam(t, yy)));
  // Temporada anterior (misma lista de clubes): solo si la actual fue rápida, para no pasarse del tiempo de la función
  const prev = Date.now() - t0 < 5000 ? await Promise.allSettled(teams.map(t => fetchAbaTeam(t, yy - 1))) : [];
  const players = [];
  let lastError = '', failed = 0;
  [...cur, ...prev].forEach(r => {
    if (r.status === 'fulfilled') players.push(...r.value);
    else { failed++; lastError = r.reason?.name === 'AbortError' ? 'Tiempo de espera agotado' : (r.reason?.message || String(r.reason)); }
  });
  if (!players.length && lastError) throw new Error(lastError);
  const res = dedupe(players);   // la temporada actual va primero: manda su equipo
  if (!res.length) res.debugHtml = `[ABA League] clubes=${teams.length} temporada=${yy} páginas con error=${failed}`;
  return res;
}

// ── LBA ITALIA (legabasket.it) ─────────────────────────────────────────────
// La web nueva (Next.js) lo rellena todo por JavaScript desde su API REST, así que su HTML no sirve. Formas ya vistas:
//   /api/v1/teams?items=50&page=1  ->  { teams: [{ id, name, year, logo_key }], pagination: { next, pages }, cdn_url }
//   JSON de un equipo  ->  { team, coach: { name, surname, coach_picture_key }, players: [{ name, surname, player_picture_key }], cdn_url }
// Foto = <cdn_url>/variants/<clave>/large (mismo patrón que el escudo en el og:image de la web).
// Lo que NO se ha podido comprobar desde fuera es en qué host y ruta vive el JSON de un equipo: se prueban varias
// combinaciones y la primera que devuelva "players" se reutiliza para los demás clubes. Si ninguna vale, el aviso y
// ?debug=1 listan cada URL probada y su resultado; con la URL real (DevTools → Network) basta ajustar estas dos listas.
const LBA_SITE = 'https://www.legabasket.it';
// www.legabasket.it/api/v1/... da 404 y api.legabasket.it no existe (fetch failed): la API vive en otro host que la
// web conoce en su propio código. Por eso, si el host conocido falla, se LEE el código de la web (HTML y sus
// scripts) buscando de qué hosts habla, y se prueban esos. Lo encontrado se recuerda mientras viva la función.
const LBA_HOSTS = [LBA_SITE];
const LBA_DEFAULT_CDN = 'https://lba-media.s3.eu-south-1.amazonaws.com';
let _lbaApi = null;   // { h: host, lp: ruta de la lista de equipos } ya encontrado

async function fetchJsonApi(url, log) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*', 'Accept-Language': 'it-IT,it;q=0.9,en;q=0.8',
        'Referer': LBA_SITE + '/', 'Origin': LBA_SITE
      }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    try { return JSON.parse(text); } catch (_) { throw new Error('la respuesta no es JSON'); }
  } catch (e) {
    if (log) log.push(`${url} → ${e.name === 'AbortError' ? 'tiempo agotado' : e.message}`);
    throw e;
  } finally { clearTimeout(timer); }
}

const lbaUnwrap = j => (j && !Array.isArray(j.players) && j.data && typeof j.data === 'object') ? j.data : j;
const lbaPhoto = (cdn, key) => key ? `${String(cdn || LBA_DEFAULT_CDN).replace(/\/+$/, '')}/variants/${key}/large` : '';

// Busca en TODO el JSON (no solo en .players) los objetos con clave de foto de jugador o de entrenador
function lbaCollect(d) {
  const players = [], coaches = [];
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 7) return;
    if (Array.isArray(o)) { o.forEach(x => walk(x, depth + 1)); return; }
    if ('player_picture_key' in o && (o.name || o.surname)) players.push(o);
    if ('coach_picture_key' in o && (o.name || o.surname)) coaches.push(o);
    for (const k of Object.keys(o)) walk(o[k], depth + 1);
  };
  walk(d, 0);
  return { players, coaches };
}
const lbaHasPeople = d => !!d && (Array.isArray(d.players) || lbaCollect(d).players.length > 0);
const lbaKeys = d => d && typeof d === 'object' ? Object.keys(d).slice(0, 14).map(k => {
  const v = d[k]; return Array.isArray(v) ? `${k}[${v.length}]` : (v && typeof v === 'object' ? `${k}{${Object.keys(v).slice(0, 6).join(',')}}` : k);
}).join(', ') : typeof d;

// Jugadores (y entrenador) con foto de un JSON de equipo; quien no tiene clave de foto (p. ej. juveniles) se salta
function lbaPeople(d, fallbackTeam, cdnFromList) {
  const cdn = d.cdn_url || cdnFromList || LBA_DEFAULT_CDN;
  const team0 = (d.team && d.team.name) || fallbackTeam || '';
  const { players, coaches } = lbaCollect(d);
  const out = [];
  const add = (p, key) => {
    const name = `${p.name || ''} ${p.surname || ''}`.replace(/\s+/g, ' ').trim();
    const photo = lbaPhoto(cdn, key);
    if (name && photo) out.push({ name, team: p.team_name || team0, photo, source: 'LBA' });
  };
  players.forEach(p => add(p, p.player_picture_key));
  coaches.forEach(c => add(c, c.coach_picture_key));
  return out;
}

// Hosts que NO pueden ser la API (terceros, tickets, archivos...): se ignoran al buscar en el código de la web
const LBA_NOISE = /(google|gstatic|facebook|twitter|x\.com|youtube|youtu\.be|instagram|tiktok|linkedin|apple\.com|w3\.org|schema\.org|reactjs|react\.dev|nextjs|vercel|mozilla|github|npmjs|cloudflare|doubleclick|googletagmanager|iubenda|cookiebot|onetrust|sentry|jsdelivr|unpkg|cdnjs|fontawesome|wikipedia|amazonaws|lba-media|vivaticket|procne|sky\.it|mediaset|dazn|vimeo|bit\.ly|goo\.gl|ietf\.org|whatwg\.org|stripe|paypal|adobe|microsoft|bing)/i;

async function lbaListTeams(h, lp, log) {
  const all = []; let cdn = '';
  for (let page = 1; page <= 5; page++) {
    const j = await fetchJsonApi(`${h}${lp}?items=50&page=${page}`, log);
    const list = Array.isArray(j) ? j : (j.teams || j.data || []);
    all.push(...(Array.isArray(list) ? list : []));
    cdn = cdn || j.cdn_url || '';
    if (!(j.pagination && j.pagination.next)) break;   // "next": null en la última página
  }
  return { all, cdn };
}

// Lee el HTML de la web y sus scripts buscando de dónde sale la API: hosts, rutas /api/... del propio sitio (por si
// la web usa un proxy interno) y trozos de código que construyen las URLs. Todo se deja en el aviso para diagnóstico.
async function lbaDiscoverApiBases(log) {
  const bases = new Set(), others = new Set(), paths = new Set(), contexts = [];
  try {
    const html = await fetchText(`${LBA_SITE}/protagonisti/squadre`, 4000);
    const scripts = [...new Set([...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m => { try { return new URL(m[1], LBA_SITE).href; } catch (_) { return ''; } }))]
      .filter(u => /^https?:\/\/([a-z0-9-]+\.)*legabasket\.it\//i.test(u)).slice(0, 25);
    const settled = await Promise.allSettled(scripts.map(u => fetchText(u, 4500)));
    const texts = [html, ...settled.map(r => r.status === 'fulfilled' ? r.value : '')];
    for (const t of texts) {
      for (const m of t.matchAll(/(https?:\/\/[A-Za-z0-9.\-]+(?::\d+)?)((?:\/[A-Za-z0-9_\-]+)*)\/api\/v1\b/g)) bases.add(m[1] + m[2]);
      for (const m of t.matchAll(/https?:\/\/[A-Za-z0-9.\-]+(?::\d+)?/g)) {
        const u = m[0].replace(/\/+$/, '');
        if (u === LBA_SITE || LBA_NOISE.test(u)) continue;
        (/legabasket|lba/i.test(u) ? bases : others).add(u);
      }
      for (const m of t.matchAll(/["'`](\/api\/[A-Za-z0-9_\-\/.]*)/g)) paths.add(m[1].replace(/\/+$/, ''));
      for (const m of t.matchAll(/.{0,90}get-team-by-id.{0,160}|.{0,60}(?:api\/v1|items=|v1\/teams|\/teams\b).{0,50}/g)) {
        if (contexts.length < 6) contexts.push(m[0].replace(/\s+/g, ' '));
      }
    }
    log.push(`código de la web leído: ${texts.length} archivos`);
  } catch (e) { log.push(`no se pudo leer el código de la web: ${e.name === 'AbortError' ? 'tiempo agotado' : e.message}`); }
  const allPaths = [...paths];
  return {
    bases: [...bases].slice(0, 8), others: [...others].slice(0, 6),
    paths: allPaths.filter(p => /team|squad|club|roster/i.test(p)).slice(0, 6), allPaths: allPaths.slice(0, 15), allPathsFull: allPaths, contexts
  };
}

// La web de la LBA no llama a la API REST directamente: pasa por su propio proxy en el mismo dominio
// (en su código: `${base}/api/teams/get-teams`, `/api/teams/get-team-by-id`...). Los nombres de los parámetros del
// segundo no se conocen, así que se prueban varias variantes a la vez y se usa la primera que devuelva "players".
async function lbaViaProxy(season, log) {
  let teams = [], cdn = '';
  for (const q of [`?year=${season}&items=50&page=1`, `?items=50&page=1`, '', `?year=${season}`]) {
    try {
      const j = await fetchJsonApi(`${LBA_SITE}/api/teams/get-teams${q}`, log);
      const list = Array.isArray(j) ? j : (j.teams || j.data || []);
      if (Array.isArray(list) && list.length) { teams = list; cdn = j.cdn_url || ''; break; }
      log.push(`get-teams${q} → JSON sin lista de equipos`);
    } catch (_) { /* anotado en log */ }
  }
  if (!teams.length) return null;
  const cur = teams.filter(t => Number(t.year) === Number(season));
  const list = (cur.length ? cur : teams).filter(t => t && t.id != null);
  const variants = [id => `id=${id}`, id => `teamId=${id}`, id => `team_id=${id}`, id => `id=${id}&year=${season}`, id => `teamId=${id}&year=${season}`,
    id => `id=${id}&season=${season}`, id => `idTeam=${id}`, id => `team=${id}`];
  const probes = await Promise.allSettled(variants.map(v => fetchJsonApi(`${LBA_SITE}/api/teams/get-team-by-id?${v(list[0].id)}`, log)));
  // Se elige la ruta que devuelva MÁS jugadores, no la primera que devuelva alguno: get-team-by-id puede traer solo
  // unos pocos sueltos (líderes, capitán...) y la plantilla entera estar en otra ruta.
  let best = null, jsonVariant = -1;
  const countPeople = j => Math.max(lbaCollect(j).players.length, Array.isArray(j && j.players) ? j.players.length : 0);
  const consider = (j, fetchOne, param, route, label) => {
    const n = countPeople(j);
    log.push(`${label} → ${n} jugadores con campo de foto`);
    if (n > 0 && (!best || n > best.n)) best = { n, first: j, fetchOne, param, route };
  };
  for (let i = 0; i < variants.length; i++) {
    if (probes[i].status !== 'fulfilled') continue;
    const j = lbaUnwrap(probes[i].value);
    if (jsonVariant < 0) jsonVariant = i;
    if (lbaHasPeople(j)) consider(j, t => fetchJsonApi(`${LBA_SITE}/api/teams/get-team-by-id?${variants[i](t.id)}`, log), variants[i]('{id}'), '', `get-team-by-id?${variants[i](list[0].id)}`);
    else log.push(`get-team-by-id?${variants[i](list[0].id)} → JSON sin jugadores (claves: ${lbaKeys(j)})`);
  }
  // Si no hay plantilla clara (menos de 10), se prueban las demás rutas del código (primero las de roster/player/squad),
  // con varios estilos de parámetro, por tandas para no saturar la web
  if (jsonVariant >= 0 && (!best || best.n < 10)) {
    try { log.push('vista previa de get-team-by-id: ' + JSON.stringify(lbaUnwrap(probes[jsonVariant].value)).slice(0, 450)); } catch (_) {}
    const d = await lbaDiscoverApiBases(log);
    const v = variants[jsonVariant];
    const all = d.allPathsFull.filter(pth => /team|roster|player|squad|coach|club|stat/i.test(pth) && !/get-teams$/.test(pth) && pth !== '/api/teams/get-team-by-id');
    const prio = all.filter(pth => /roster|player|squad/i.test(pth));
    const cands = [...prio, ...all.filter(pth => !prio.includes(pth))].slice(0, 30);
    log.push('rutas /api/ del código probadas (' + cands.length + '): ' + cands.join(', '));
    const styles = [v, id => `teamId=${id}`, id => `team_id=${id}`, id => `id=${id}&year=${season}`];
    const tasks = [];
    cands.forEach(pth => styles.forEach((st, si) => { if (si === 0 || prio.includes(pth)) tasks.push({ pth, st }); }));
    for (let k = 0; k < tasks.length; k += 10) {
      const chunk = tasks.slice(k, k + 10);
      const r2 = await Promise.allSettled(chunk.map(tk => fetchJsonApi(`${LBA_SITE}${tk.pth}?${tk.st(list[0].id)}`, log)));
      r2.forEach((r, i) => {
        if (r.status !== 'fulfilled') return;
        const tk = chunk[i], j = lbaUnwrap(r.value), label = `${tk.pth}?${tk.st(list[0].id)}`;
        if (lbaHasPeople(j)) consider(j, t => fetchJsonApi(`${LBA_SITE}${tk.pth}?${tk.st(t.id)}`, log), tk.st('{id}'), tk.pth, label);
        else log.push(`${label} → JSON sin jugadores (claves: ${lbaKeys(j)})`);
      });
    }
    if (!best) return { list, cdn, first: null, contexts: d.contexts, routes: cands };
  }

  return best ? { list, cdn, first: best.first, fetchOne: best.fetchOne, param: best.param, route: best.route, n: best.n } : { list, cdn, first: null };
}

async function fetchLbaLeague(season) {
  const log = [];
  // 1) Proxy propio de la web (lo que de verdad usa su código)
  const px = await lbaViaProxy(season, log);
  if (px && px.first) {
    const rest = await Promise.allSettled(px.list.slice(1).map(t => px.fetchOne(t)));
    const players = lbaPeople(px.first, px.list[0].name, px.cdn);
    rest.forEach((r, i) => { if (r.status === 'fulfilled') players.push(...lbaPeople(lbaUnwrap(r.value), px.list[i + 1].name, px.cdn)); });
    const res = dedupe(players);
    const teamsOk = 1 + rest.filter(r => r.status === 'fulfilled').length;
    res.stats = { players: players.length, withPhoto: res.length, teamsOk, teams: px.list.length, endpoint: LBA_SITE + (px.route || '/api/teams/get-team-by-id') + '?' + px.param };
    if (teamsOk < px.list.length) res.note = `solo ${teamsOk} de ${px.list.length} equipos respondieron`;
    else if (res.length < px.list.length * 5) res.note = `solo ${res.length} fotos para ${px.list.length} equipos: parece que no es la plantilla completa`;
    // Resumen del sondeo en la propia nota (el desplegable de detalle no siempre se copia)
    if (res.note) res.note += ' · SONDEO: ' + log.filter(l => /jugadores con campo|claves:|vista previa|rutas \/api\//.test(l)).join(' ¦ ').slice(0, 1800);
    if (!res.length || res.note) res.debugHtml = log.join('\n') || `[LBA] ${px.list.length} equipos pero ninguno con fotos`;
    return res;
  }
  // 2) La lista de equipos funcionó pero no se encontró el parámetro del detalle: se lee el código para ver cómo se llama
  if (px) {
    const ctx = px.contexts || (await lbaDiscoverApiBases(log)).contexts;
    throw new Error('LBA: get-teams funciona (' + px.list.length + ' equipos) pero no encuentro la plantilla de un equipo (' + log.join(' | ') + ')'
      + (px.routes && px.routes.length ? ' · rutas probadas: ' + px.routes.join(', ') : '')
      + (ctx.length ? ' · trozos de código: ' + ctx.join(' ¦ ') : ''));
  }
  // 3) Plan B: API REST directa / otros hosts descubiertos en el código
  let teams = [], host = '', lp = '', cdn = '';
  const tried = new Set();
  const tryPairs = async (pairs) => {
    for (const pr of pairs) {
      const k = pr.h + pr.lp;
      if (tried.has(k)) continue;
      tried.add(k);
      try {
        const r = await lbaListTeams(pr.h, pr.lp, log);
        if (r.all.length) { teams = r.all; host = pr.h; lp = pr.lp; cdn = r.cdn; _lbaApi = pr; return true; }
        log.push(`${pr.h}${pr.lp} → JSON sin lista de equipos`);
      } catch (_) { /* anotado en log */ }
    }
    return false;
  };
  if (!(await tryPairs([...(_lbaApi ? [_lbaApi] : []), ...LBA_HOSTS.map(h => ({ h, lp: '/api/v1/teams' }))]))) {
    const d = await lbaDiscoverApiBases(log);
    const pairs = [
      ...d.bases.map(h => ({ h, lp: '/api/v1/teams' })),
      ...d.paths.map(p => ({ h: LBA_SITE, lp: p })),
      ...d.others.slice(0, 3).map(h => ({ h, lp: '/api/v1/teams' }))
    ];
    if (!(await tryPairs(pairs))) {
      throw new Error('LBA: la API de equipos no responde (' + log.join(' | ') + ')'
        + (d.allPaths.length ? ' · rutas /api/… en el código: ' + d.allPaths.join(', ') : ' · el código no contiene rutas /api/…')
        + (d.others.length ? ' · otros hosts en el código: ' + d.others.join(', ') : '')
        + (d.contexts.length ? ' · trozos de código: ' + d.contexts.join(' ¦ ') : ' · el código no menciona api/v1, items= ni /teams'));
    }
  }

  const cur = teams.filter(t => Number(t.year) === Number(season));
  const list = (cur.length ? cur : teams).filter(t => t && t.id != null);

  // Ruta del JSON de un equipo: se prueban variantes de la misma ruta de la lista y la primera con "players" se reutiliza
  let path = '', first = null;
  for (const p of [`${lp}/{id}`, `${lp}/{id}/roster`, `${lp}/{id}/players`, `${lp}/{id}/team`]) {
    try {
      const j = lbaUnwrap(await fetchJsonApi(host + p.replace('{id}', list[0].id), log));
      if (lbaHasPeople(j)) { path = p; first = j; break; }
      log.push(`${host}${p.replace('{id}', list[0].id)} → JSON sin "players"`);
    } catch (_) { /* anotado en log */ }
  }
  if (!path) throw new Error('LBA: la lista de equipos funciona en ' + host + lp + ' pero no encuentro la ruta de la plantilla de un equipo (' + log.join(' | ') + ')');

  const rest = await Promise.allSettled(list.slice(1).map(t => fetchJsonApi(host + path.replace('{id}', t.id), log)));
  const players = lbaPeople(first, list[0].name, cdn);
  rest.forEach((r, i) => { if (r.status === 'fulfilled') players.push(...lbaPeople(lbaUnwrap(r.value), list[i + 1].name, cdn)); });
  const res = dedupe(players);
  res.stats = { players: players.length, withPhoto: res.length, endpoint: host + path };
  if (!res.length) res.debugHtml = log.join('\n') || `[LBA] ${list.length} equipos pero ninguno con fotos (endpoint ${host}${path})`;
  return res;
}

// ── BCL (championsleague.basketball, plataforma de FIBA) ───────────────────
// La pestaña "Roster" se rellena por JavaScript, pero las páginas de equipo traen en su HTML los enlaces a cada
// jugador (/en/teams/<club>/<id>-<nombre>) y los datos de la página (a veces dentro de datos de Next.js). No se ha
// podido ver desde fuera cómo se llama la URL de la foto, así que SOLO se aceptan imágenes de assets.fiba.basketball
// cuya URL contenga el id del jugador (asignar a ojo la foto "más cercana" podría poner la foto de otro jugador).
// Si no se encuentra ninguna, el resultado vacío lleva un trozo de HTML de diagnóstico (?league=health lo enseña).
const BCL_BASE = 'https://www.championsleague.basketball';
const bclClean = t => t.replace(/\\u002[Ff]/g, '/').replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/\\"/g, '"');
const bclName = slug => slug.split('-').filter(Boolean).map(w => /^(ii|iii|iv|vi|vii|viii|ix)$/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

async function bclTeamSlugs() {
  const slugs = new Set();
  for (const path of ['/en/teams', '/en/standings', '/en']) {
    try {
      const html = bclClean(await fetchText(BCL_BASE + path, 7000));
      for (const m of html.matchAll(/\/en\/teams\/([a-z0-9][a-z0-9-]*)(?=["'#?])/g)) slugs.add(m[1]);
    } catch (_) { /* se prueba la siguiente página */ }
    if (slugs.size >= 8) break;
  }
  return [...slugs];
}

// Objeto JSON {...} más pequeño que rodea la posición `pos` (devuelve { text, start } o null)
function bclEnclosing(html, pos, span = 3000) {
  let depth = 0, start = -1;
  for (let i = pos; i >= Math.max(0, pos - span); i--) {
    const c = html[i];
    if (c === '}') depth++;
    else if (c === '{') { if (depth === 0) { start = i; break; } depth--; }
  }
  if (start < 0) return null;
  depth = 0;
  for (let i = start; i < Math.min(html.length, start + span * 2); i++) {
    const c = html[i];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return { text: html.slice(start, i + 1), start }; }
  }
  return null;
}

// Objeto JSON {...} que empieza exactamente en la llave de `start`
function bclObjectAt(html, start, span = 6000) {
  let depth = 0;
  for (let i = start; i < Math.min(html.length, start + span); i++) {
    const c = html[i];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return html.slice(start, i + 1); }
  }
  return '';
}

// Ids de jugadores conocidos que son claves DIRECTAS del objeto (profundidad 1), no anidadas en listas u objetos hijos
function bclTopLevelIds(text, idKey, players) {
  const out = new Set(), re = new RegExp(idKey.source, 'g');
  let m;
  while ((m = re.exec(text))) {
    let depth = 0;
    for (let i = 0; i < m.index; i++) { const c = text[i]; if (c === '{') depth++; else if (c === '}') depth--; }
    if (depth === 1 && players.has(m[1])) out.add(m[1]);
  }
  return out;
}

// Clave de primer nivel del objeto que contiene la posición `rel` (p. ej. "photos", "headshot", "topNewsImage")
function bclOwningKey(text, rel) {
  let depth = 0, pos = 0, key = '';
  for (const m of text.matchAll(/"([A-Za-z_]+)"\s*:/g)) {
    if (m.index >= rel) break;
    for (; pos < m.index; pos++) { const c = text[pos]; if (c === '{') depth++; else if (c === '}') depth--; }
    if (depth === 1) key = m[1];
  }
  return key;
}

// cfg: { base, teamsPath, source }. Por defecto BCL; la FIBA Europe Cup (misma plataforma de FIBA) usa otra base/ruta.
const BCL_CFG = { base: BCL_BASE, teamsPath: '/en/teams', source: 'BCL' };
async function fetchBclTeam(slug, cfg = BCL_CFG) {
  const raw = await fetchText(`${cfg.base}${cfg.teamsPath}/${slug}`, 8000);
  const html = bclClean(raw);
  const tm = html.match(/<title>([^<]*?)\s+Team Profile/i) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const team = tm ? stripTags(tm[1]) : bclName(slug);
  const players = new Map(), paths = new Map();
  for (const m of html.matchAll(new RegExp(`${cfg.teamsPath}/${slug}/(\\d+)-([a-z0-9-]+)`, 'gi'))) {
    if (!players.has(m[1])) { players.set(m[1], bclName(m[2])); paths.set(m[1], `${m[1]}-${m[2]}`); }
  }
  // Nombre real (con tildes) de los objetos de plantilla {"personId":..,"firstName":..,"lastName":..}; además se añaden
  // los que están en la plantilla final de ESTE club aunque la página no los enlace (así se mide contra la plantilla
  // real y no solo contra los líderes estadísticos, que son los únicos que enlaza)
  const clubNorm = norm(team);
  for (const m of html.matchAll(/"personId"\s*:\s*"?(\d+)"?\s*,\s*"firstName"\s*:\s*"([^"]*)"\s*,\s*"lastName"\s*:\s*"([^"]*)"/g)) {
    const nm = `${m[2]} ${m[3]}`.replace(/\s+/g, ' ').trim();
    if (!nm) continue;
    if (players.has(m[1])) { if (players.get(m[1]) !== nm) players.set(m[1], nm); continue; }
    const ctx = html.slice(m.index, m.index + 900), cn = ctx.match(/"clubName"\s*:\s*"([^"]*)"/);
    if (cn && norm(cn[1]) === clubNorm && /"isOnFinalRoster"\s*:\s*true/.test(ctx)) players.set(m[1], nm);
  }
  // Las URLs de FIBA son hashes sin id de jugador: el emparejado se hace por el OBJETO JSON que contiene a la vez la
  // imagen y el id de UN jugador conocido (subiendo hasta 5 niveles: {photo:{url}} -> {player:{id,...}}). Si el objeto
  // tiene varios jugadores (ambiguo) o ninguno, la imagen no se asigna a nadie.
  const idKey = /"(?:id|playerId|personId|player_id|person_id|fibaId)"\s*:\s*"?(\d+)"?/g;
  const imgs = [], found = new Map(), rules = {}, samples = [];
  const assign = (id, url, rule, sample) => {
    if (found.has(id)) return;
    found.set(id, url.replace(/^http:/i, 'https:')); rules[rule] = (rules[rule] || 0) + 1;
    if (samples.length < 2) samples.push(`[${rule}] ` + sample.replace(/\s+/g, ' ').slice(0, 600));
  };
  // Una coincidencia por etiquetas/metadatos (el id solo aparece en los datos de la imagen) puede ser CUALQUIER foto de esa
  // persona (de partido, de grupo...): solo vale si está marcada como retrato (istransformedheadshot=1 o categoría headshot).
  const strictPortrait = t => {
    const th = t.match(/"istransformedheadshot"\s*:\s*"?(\d)/), cat = t.match(/"photo_category"\s*:\s*"([^"]*)"/);
    return !!((th && th[1] === '1') || (cat && /head|playercover|portrait/i.test(cat[1])));
  };
  // Si la imagen cuelga del propio objeto de la persona (photos, headshot...) basta con que no sea una foto de partido
  const lenientPortrait = t => {
    const th = t.match(/"istransformedheadshot"\s*:\s*"?(\d)/), cat = t.match(/"photo_category"\s*:\s*"([^"]*)"/);
    if (th && th[1] === '1') return true;
    if (/\.game--|"gameid"|"gamevs"/i.test(t)) return false;
    return !cat || /head|portrait|mug|media|playercover/i.test(cat[1]);
  };
  const NOT_PERSON_IMG = /news|article|hero|banner|logo|club|team|video|thumb|homepage|tag|sponsor/i;
  for (const m of html.matchAll(/https?:\/\/assets\.fiba\.basketball\/image\/upload\/[^"'\s)<>\\]+\.(?:jpe?g|png|webp)/gi)) {
    imgs.push(m[0]);
    let pos = m.index, desc = '';
    for (let level = 0; level < 6; level++) {
      const o = bclEnclosing(html, pos, 4000);
      if (!o) break;
      if (level === 0) {
        desc = o.text;
        // El descriptor de la propia imagen puede traer el id de la persona en sus metadatos o etiquetas
        // ("personid":"272250", tags:["person_272250"]...). Solo se acepta si es un retrato, no una foto de acción.
        const own = new Set([...desc.matchAll(/(?:person|player)[A-Za-z_]*["']?\s*[:=_\-]\s*["']?\{?(\d{4,8})/gi)].map(x => x[1]).filter(id => players.has(id)));
        if (own.size === 1 && strictPortrait(desc)) { assign([...own][0], m[0], 'descriptor', desc); break; }
      }
      // Objeto "de persona": el id de UN jugador conocido es clave directa suya (la imagen puede estar anidada dentro,
      // p. ej. en photos:[{...}]). Un contenedor (la página, una lista) que tenga jugadores más abajo NO vale: pondría
      // la foto equivocada (el banner del equipo, una noticia...), y una foto equivocada es peor que ninguna.
      const top = bclTopLevelIds(o.text, idKey, players);
      if (top.size === 1 && o.text.length <= 8000) {
        // Solo importa la clave DUEÑA de la imagen (photos, headshot, topNewsImage...), no los demás campos de la persona
        const owner = bclOwningKey(o.text, Math.max(0, m.index - o.start));
        if (!NOT_PERSON_IMG.test(owner) && lenientPortrait(desc)) assign([...top][0], m[0], 'persona', o.text);
        break;
      }
      if (top.size > 1) break;
      if ([...o.text.matchAll(idKey)].some(x => players.has(x[1]))) break;   // jugadores más abajo = contenedor
      pos = o.start - 1;
    }
  }
  // Segundo formato posible: un mapa {"<id>": { ...imagen... }}
  for (const id of players.keys()) {
    if (found.has(id)) continue;
    const re = new RegExp(`"${id}"\\s*:\\s*\\{`, 'g');
    let mm;
    while ((mm = re.exec(html))) {
      const obj = bclObjectAt(html, mm.index + mm[0].length - 1);
      const um = obj.match(/https?:\/\/assets\.fiba\.basketball\/image\/upload\/[^"'\s)<>\\]+\.(?:jpe?g|png|webp)/i);
      if (um) { assign(id, um[0], 'mapa', obj); break; }
    }
  }
  const out = [...found].map(([id, photo]) => ({ name: players.get(id), team, photo, source: cfg.source }));
  return { out, players: players.size, playersMap: players, imgs, html, raw, team, slug, paths, rules, samples, firstId: [...players.keys()][0] };
}

// Diagnóstico: de dónde saca datos la web (rutas /api/, GraphQL, trozos que mencionan "roster")
async function bclDiscover(raw, log) {
  const paths = new Set(), hosts = new Set(), contexts = [];
  try {
    const decoded = bclClean(raw);
    const urls = new Set();
    for (const m of raw.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)) { try { urls.add(new URL(m[1], BCL_BASE).href); } catch (_) {} }
    // Los chunks que Next carga más tarde (donde suele estar el código de las tarjetas de jugador) aparecen como texto en los datos
    for (const m of decoded.matchAll(/static\/chunks\/[A-Za-z0-9_\-\/.%~]+\.js/g)) { try { urls.add(new URL('/_next/' + m[0], BCL_BASE).href); } catch (_) {} }
    const list = [...urls].filter(u => /^https?:\/\/([a-z0-9-]+\.)*(championsleague\.basketball|fiba\.basketball)\//i.test(u)).slice(0, 70);
    const texts = [];
    for (let k = 0; k < list.length; k += 14) {
      const set = await Promise.allSettled(list.slice(k, k + 14).map(u => fetchText(u, 5000)));
      set.forEach(r => texts.push(r.status === 'fulfilled' ? bclClean(r.value) : ''));
    }
    const seen = new Set();
    const pats = [/.{0,110}[Hh]eadshot.{0,150}/g, /.{0,260}gdap-custom.{0,320}/g, /.{0,140}gallery--person.{0,200}/g, /.{0,150}getcfgraphqlresult.{0,250}/gi,
      /.{0,100}image\/upload.{0,150}/g, /.{0,90}(?:getPlayerImage|playerImage|personImage|avatarUrl|photoUrl).{0,130}/g];
    for (const t of texts) {
      for (const m of t.matchAll(/["'`](\/api\/[A-Za-z0-9_\-\/.]*|[^"'`\s]*graphql[^"'`\s]*)/gi)) if (!/^graphql(error)?$/i.test(m[1])) paths.add(m[1]);
      for (const m of t.matchAll(/https?:\/\/[A-Za-z0-9.\-]*(?:fiba|championsleague)[A-Za-z0-9.\-]*(?:\/[A-Za-z0-9_\-\/.]*)?/g)) hosts.add(m[0].slice(0, 90));
      for (const re of pats) for (const m of t.matchAll(re)) {
        const c = m[0].replace(/\s+/g, ' ');
        if (!/headshot/i.test(c.replace(/istransformedheadshot/gi, '')) && re === pats[0]) continue;   // "istransformedheadshot" solo no interesa
        const key = c.slice(0, 70);
        if (!seen.has(key) && contexts.length < 12) { seen.add(key); contexts.push(c); }
      }
    }
    log.push(`archivos de código leídos: ${texts.length}`);
  } catch (e) { log.push('no se pudo leer el código: ' + e.message); }
  return { paths: [...paths].slice(0, 15), hosts: [...hosts].slice(0, 8), contexts };
}

// Sondas a las fuentes candidatas de las fotos de plantilla: el proxy de la web y el listado por etiqueta de la biblioteca de imágenes
async function bclProbes(firstId) {
  const urls = [`${BCL_BASE}/api/gdap-custom`, `https://assets.fiba.basketball/image/list/.gallery--person:${firstId}.json`,
    'https://assets.fiba.basketball/image/list/.person.json', 'https://assets.fiba.basketball/image/list/headshot.json'];
  const out = [];
  await Promise.all(urls.map(async u => {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 5000);
    try {
      const r = await fetch(u, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36', 'Accept': '*/*' } });
      out.push(`${u.replace(BCL_BASE, '')} → HTTP ${r.status}: ${(await r.text()).replace(/\s+/g, ' ').slice(0, 220)}`);
    } catch (e) { out.push(`${u} → ${e.name === 'AbortError' ? 'tiempo agotado' : e.message}`); } finally { clearTimeout(t); }
  }));
  return out;
}

async function bclBuildDiag(ok, res) {
    const first = ok.find(r => r.players && r.imgs.length) || ok.find(r => r.players) || ok[0];
    const log = [];
    const d = await bclDiscover(first.raw, log);
    res._d = d;
    res._probes = await bclProbes(first.firstId || '0');
    let imgCtx = '', idCtx = '';
    if (first.imgs[0]) {
      const at = first.html.indexOf(first.imgs[0]);
      const o = bclEnclosing(first.html, at);
      imgCtx = (o ? o.text : first.html.slice(Math.max(0, at - 300), at + 300)).replace(/\s+/g, ' ').slice(0, 600);
    }
    if (first.firstId) {
      const at = first.html.search(new RegExp(`["':=]\\s*"?${first.firstId}"?\\s*[,}\\]"]`));
      if (at >= 0) idCtx = first.html.slice(Math.max(0, at - 350), at + 350).replace(/\s+/g, ' ');
    }
    // Sonda: la ficha individual del jugador seguro que enseña su foto; se mira cómo la liga con su id
    let probe = '';
    try {
      const pagePath = first.paths.get(first.firstId);
      const ph = bclClean(await fetchText(`${BCL_BASE}/en/teams/${first.slug}/${pagePath}`, 8000));
      const pImgs = [...ph.matchAll(/https:\/\/assets\.fiba\.basketball\/image\/upload\/[^"'\s)<>\\]+\.(?:jpe?g|png|webp)/gi)];
      const keysOf = txt => { try { const o = JSON.parse(txt); return Object.keys(o).slice(0, 40).map(k => (o[k] && typeof o[k] === 'object') ? k + '{' + Object.keys(o[k]).slice(0, 8).join(',') + '}' : k).join(' '); } catch (_) { return [...new Set([...txt.matchAll(/"([A-Za-z_]+)"\s*:/g)].map(x => x[1]))].slice(0, 40).join(' '); } };
      const at = ph.search(new RegExp(`"personId"\\s*:\\s*"?${first.firstId}\\b`));
      let personKeys = '';
      if (at >= 0) { const o = bclEnclosing(ph, at); if (o) personKeys = keysOf(o.text); }
      const near = [];
      for (const im of pImgs) {
        const around = ph.slice(Math.max(0, im.index - 700), im.index + 300);
        if (around.includes(first.firstId)) { near.push(around.replace(/\s+/g, ' ')); if (near.length >= 2) break; }
      }
      probe = ` | FICHA ${pagePath}: imágenes=${pImgs.length} primeras=${pImgs.slice(0, 3).map(x => x[0]).join(' ; ')} | claves del objeto de la persona: ${personKeys || '(no encontrado)'} | imágenes cerca del id: ${near.join(' ¦ ') || '(ninguna)'}`;
    } catch (e) { probe = ' | FICHA no disponible: ' + e.message; }
    // Activos de imagen marcados como retrato transformado (istransformedheadshot=1) y qué campos llevan en "metadata"
    let assetInfo = '';
    try {
      const metaKeys = {}, cats = {}, th = { 0: 0, 1: 0 };
      for (const m of first.html.matchAll(/"metadata"\s*:\s*\{([^{}]*)\}/g)) for (const k of m[1].matchAll(/"([A-Za-z_]+)"\s*:/g)) metaKeys[k[1]] = (metaKeys[k[1]] || 0) + 1;
      for (const m of first.html.matchAll(/"photo_category"\s*:\s*"([^"]*)"/g)) cats[m[1]] = (cats[m[1]] || 0) + 1;
      for (const m of first.html.matchAll(/"istransformedheadshot"\s*:\s*"?(\d)/g)) th[m[1]] = (th[m[1]] || 0) + 1;
      const hs = [];
      const re = /"istransformedheadshot"\s*:\s*"?1/g; let mm;
      while ((mm = re.exec(first.html)) && hs.length < 2) {
        const meta = bclEnclosing(first.html, mm.index);
        const desc = meta && bclEnclosing(first.html, meta.start - 1);
        hs.push(((desc && desc.text.length < 2500) ? desc.text : (meta ? meta.text : '')).replace(/\s+/g, ' ').slice(0, 1100));
      }
      assetInfo = ` | istransformedheadshot 0×${th[0]} 1×${th[1]} | campos de metadata: ${Object.entries(metaKeys).map(([k, n]) => `${k}×${n}`).join(' ') || '(ninguno)'}`
        + ` | photo_category: ${Object.entries(cats).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, n]) => `${k}×${n}`).join(' ') || '(ninguna)'}`
        + ` | descriptores de retrato: ${hs.join(' ¦ ') || '(ninguno)'}`;
    } catch (e) { assetInfo = ' | no se pudo analizar los activos: ' + e.message; }
    const census = {};
    for (const m of first.html.matchAll(/"([A-Za-z_]*(?:[Hh]eadshot|[Pp]hoto|[Pp]icture|[Aa]vatar|[Ii]mage|[Ss]rc)[A-Za-z_]*)"\s*:/g)) census[m[1]] = (census[m[1]] || 0) + 1;
    probe += ' | claves tipo foto/imagen en la página del equipo: ' + (Object.entries(census).sort((x, y) => y[1] - x[1]).slice(0, 14).map(([k, n]) => `${k}×${n}`).join(' ') || '(ninguna)');
    res.debugHtml = `[BCL] equipos=${ok.length} jugadores con enlace=${res.stats.players} imágenes jpg/png/webp=${first.imgs.length} (equipo ${first.team}) | ${log.join(' ')}`
      + ` | rutas /api/ o graphql en el código: ${d.paths.join(', ') || '(ninguna)'}`
      + ` | hosts de FIBA en el código: ${d.hosts.join(', ') || '(ninguno)'}`
      + ` | código con headshot/image-upload: ${d.contexts.join(' ¦ ') || '(ninguno)'}`
      + ` | objeto JSON que contiene la 1ª imagen: ${imgCtx || '(no hay imágenes)'}`
      + ` | datos alrededor del id del 1er jugador (${first.firstId}): ${idCtx || '(el id solo aparece en enlaces)'}`
      + (res._cl ? ` | RETRATOS FIBA: ${res._cl}` : '') + (res._pages ? ` | PÁGINAS DE RETRATOS PROBADAS: ${res._pages}` : '') + probe + assetInfo + ` | SONDAS: ${(res._probes || []).join(' ¦ ')}`;
    return res.debugHtml;
}

// Un jugador sin foto y el contexto de su id en los datos de la página (sin contar los enlaces), para ver cómo se liga
function bclUnmatchedSample(ok) {
  for (const t of ok) {
    const got = new Set(t.out.map(p => p.name));
    for (const [id, name] of t.playersMap) {
      if (got.has(name)) continue;
      const ctx = [], re = new RegExp(`["':=]\\s*"?${id}"?\\s*[,}\\]"]`, 'g');
      let m;
      while ((m = re.exec(t.html)) && ctx.length < 2) ctx.push(t.html.slice(Math.max(0, m.index - 220), m.index + 260).replace(/\s+/g, ' '));
      return `${name} (${id}, ${t.team}): ${ctx.join(' ¦ ') || 'el id solo aparece en enlaces'}`;
    }
  }
  return '(todos con foto)';
}

// Regla de retrato (global): solo vale una imagen marcada como retrato (istransformedheadshot=1 o categoría headshot)
function bclStrictPortrait(t) {
  const th = t.match(/"istransformedheadshot"\s*:\s*"?(\d)/), cat = t.match(/"photo_category"\s*:\s*"([^"]*)"/);
  return !!((th && th[1] === '1') || (cat && /head|playercover|portrait/i.test(cat[1])));
}

// Recorre los descriptores de imagen de CUALQUIER página y reúne los retratos por id de persona (etiquetas .gallery--person:ID
// o metadatos personids:"{ID}"). Devuelve el mapa id -> url y un resumen de lo que había en la página.
function bclHarvest(html) {
  const map = new Map(), seen = new Set(), cats = {};
  let descriptors = 0, withPerson = 0, strict = 0;
  for (const m of html.matchAll(/https?:\/\/assets\.fiba\.basketball\/image\/upload\/[^"'\s)<>\\]+\.(?:jpe?g|png|webp)/gi)) {
    const o = bclEnclosing(html, m.index, 4000);
    if (!o || seen.has(o.start) || !/"public_id"|"secure_url"|"resource_type"/.test(o.text)) continue;
    seen.add(o.start); descriptors++;
    const cat = o.text.match(/"photo_category"\s*:\s*"([^"]*)"/);
    if (cat) cats[cat[1]] = (cats[cat[1]] || 0) + 1;
    const ids = new Set([...o.text.matchAll(/(?:person|player)[A-Za-z_]*["']?\s*[:=_\-]\s*["']?\{?(\d{4,8})/gi)].map(x => x[1]));
    if (ids.size) withPerson++;
    if (ids.size === 1 && bclStrictPortrait(o.text)) {
      strict++;
      const id = [...ids][0], sec = o.text.match(/"secure_url"\s*:\s*"([^"]+)"/);
      if (!map.has(id)) map.set(id, (sec ? sec[1] : m[0]).replace(/^http:/i, 'https:'));
    }
  }
  return { map, descriptors, withPerson, strict, cats };
}

// Busca las páginas de retratos oficiales (la web tiene tipos "tvHeadshots" y "tvHeadshotsTeam"): enlaces del propio sitio
// que hablen de fotos/retratos, más rutas probables. De cada una que responda reúne los retratos por id de persona.
async function bclHeadshotPages(first) {
  const paths = new Set();
  const decoded = bclClean(first.raw);
  for (const m of decoded.matchAll(/href=["'](?:https?:\/\/www\.championsleague\.basketball)?(\/en\/[^"'#?\s]*)/g)) {
    if (/head|photo|media|gallery|\btv\b|people|player/i.test(m[1]) && !/^\/en\/teams\/[a-z0-9-]+$/.test(m[1])) paths.add(m[1]);
  }
  [`/en/teams/${first.slug}/tv-headshots`, `/en/teams/${first.slug}/headshots`, `/en/teams/${first.slug}/photos`,
    '/en/tv-headshots', '/en/photos/tv-headshots', '/en/headshots', '/en/photos', '/en/media/photos'].forEach(x => paths.add(x));
  const list = [...paths].slice(0, 16);
  const settled = await Promise.allSettled(list.map(pth => fetchText(BCL_BASE + pth, 9000)));
  const map = new Map(), lines = [];
  settled.forEach((r, i) => {
    if (r.status !== 'fulfilled') { lines.push(`${list[i]} → ${String(r.reason && r.reason.message).slice(0, 40)}`); return; }
    const h = bclHarvest(bclClean(r.value));
    h.map.forEach((url, id) => { if (!map.has(id)) map.set(id, url); });
    lines.push(`${list[i]} → ${h.descriptors} imágenes · ${h.withPerson} con persona · ${h.strict} retratos`
      + (Object.keys(h.cats).length ? ' · categorías ' + Object.entries(h.cats).map(([k, n]) => k + '×' + n).join(' ') : ''));
  });
  return { map, summary: lines.join(' ¦ ') };
}

// ── Retratos oficiales de FIBA (biblioteca de imágenes, Cloudinary) ───────────────────────────────────
// Los retratos se llaman  .headshot--person_<idPersona>--competition_<idCompetición>  y el listado público por etiqueta
// (/image/list/headshot.json) está activado: de ahí sale la foto de CADA jugador a partir de su personId (que ya tenemos
// de las plantillas), sin emparejar objetos ni adivinar. Los originales son de 2000×3000 px: se piden reducidos.
const FIBA_ASSETS = 'https://assets.fiba.basketball';
const BCL_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
// De más a menos deseable (cuadrado alineado arriba para que se vea la cara); se usa la primera que la web permita
const BCL_VARIANTS = ['c_fill,w_400,h_400,g_north,f_auto,q_auto', 'c_limit,w_400,f_auto,q_auto', 'f_auto,q_auto'];

function bclHeadshotUrl(variant, ref) {
  return `${FIBA_ASSETS}/image/upload/${variant}/${ref.version ? 'v' + ref.version + '/' : ''}.headshot--person_${ref.id}--competition_${ref.cid}.${ref.format || 'png'}`;
}
async function bclFetchJson(url, ms = 12000) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': BCL_UA, 'Accept': 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return JSON.parse(await r.text());
  } finally { clearTimeout(t); }
}
async function bclHead(url, ms = 6000) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { method: 'HEAD', signal: ctrl.signal, headers: { 'User-Agent': BCL_UA, 'Accept': 'image/webp,image/*' } });
    const ct = (r.headers && r.headers.get && r.headers.get('content-type')) || '';
    return r.ok && (!ct || /^image\//i.test(ct));
  } catch (_) { return false; } finally { clearTimeout(t); }
}

async function bclCloudinaryHeadshots(ok, opts = {}) {
  const t0 = Date.now(), budget = opts.budgetMs || 9000;
  const info = { listed: 0, fromList: 0, fromDirect: 0, variant: '', comps: '', error: '' };
  const map = new Map(), best = new Map(), comps = {};
  let resources = [];
  try {
    const j = await bclFetchJson(`${FIBA_ASSETS}/image/list/headshot.json`, Math.min(9000, budget));
    resources = Array.isArray(j.resources) ? j.resources : [];
  } catch (e) { info.error = 'listado: ' + (e.name === 'AbortError' ? 'tiempo agotado' : e.message); }
  info.listed = resources.length;
  for (const r of resources) {
    const m = /^\.headshot--person_(\d+)--competition_(\d+)$/.exec(r.public_id || '');
    if (!m) continue;
    comps[m[2]] = (comps[m[2]] || 0) + 1;
    const cur = best.get(m[1]);
    if (!cur || (r.version || 0) > cur.version) best.set(m[1], { id: m[1], cid: m[2], version: r.version || 0, format: r.format || 'png' });
  }
  // Qué transformación permite la web (si bloquea las de tamaño, se queda con la más sencilla)
  let variant = BCL_VARIANTS[BCL_VARIANTS.length - 1];
  const sample = [...best.values()][0];
  if (sample) for (const v of BCL_VARIANTS) { if (await bclHead(bclHeadshotUrl(v, sample))) { variant = v; break; } }
  info.variant = variant;

  const wanted = new Set();
  ok.forEach(t => t.playersMap.forEach((name, id) => { if (!t.out.some(p => p.name === name)) wanted.add(id); }));
  wanted.forEach(id => { const b = best.get(id); if (b) map.set(id, bclHeadshotUrl(variant, b)); });
  info.fromList = map.size;

  // Los que no salen en el listado (puede estar limitado): se prueba la URL directa con la competición actual y las más habituales
  const cur = {};
  ok.forEach(t => {
    for (const m of t.html.matchAll(/"competitionId"\s*:\s*"?(\d+)"?/g)) cur[m[1]] = (cur[m[1]] || 0) + 1;
    if (opts.assetCids) for (const m of t.html.matchAll(/--competition_(\d+)/g)) cur[m[1]] = (cur[m[1]] || 0) + 1;
  });
  const cids = [...new Set([...Object.entries(cur).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]),
    ...Object.entries(comps).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0])])];
  info.comps = cids.join(',');
  const deadline = t0 + budget;
  // Una PASADA por competición (la más probable primero y para TODOS los jugadores): antes cada jugador probaba todas las
  // competiciones en serie y, al agotarse el tiempo, los últimos jugadores ni se probaban.
  for (const cid of cids) {
    const pending = [...wanted].filter(id => !map.has(id));
    for (let k = 0; k < pending.length && Date.now() < deadline; k += 80) {
      await Promise.all(pending.slice(k, k + 80).map(async id => {
        if (Date.now() > deadline) return;
        const url = bclHeadshotUrl(variant, { id, cid });
        if (await bclHead(url, 3500)) map.set(id, url);
      }));
    }
    if (Date.now() >= deadline) break;
  }
  info.fromDirect = map.size - info.fromList;
  info.summary = `listado=${info.listed} retratos · del listado=${info.fromList} · por URL directa=${info.fromDirect} (competiciones ${info.comps || '-'}) · variante=${info.variant}` + (info.error ? ' · ' + info.error : '');
  return { map, info };
}

// Nombres de algunos jugadores sin foto (para la nota corta)
function bclUnmatchedNames(ok, n, have) {
  const out = [];
  for (const t of ok) for (const [, name] of t.playersMap) {
    if (out.length >= n) return out.join(', ');
    if (!t.out.some(p => p.name === name) && !(have && have.has(name))) out.push(`${name} (${t.team})`);
  }
  return out.join(', ') || '(ninguno)';
}

// Presupuesto de ~22 s (la función entera tiene 30): los pasos pesados se omiten si no queda tiempo. El diagnóstico
// completo (leer ~70 archivos de código, sondas, buscar páginas) solo se hace con opts.diag (?debug=1).
async function fetchBclLeague(season, opts = {}) {
  const t0 = Date.now(), total0 = Number(process.env.PH_BUDGET_MS) || 22000;
  const left = () => total0 - (Date.now() - t0);
  const slugs = await bclTeamSlugs();
  if (!slugs.length) throw new Error('BCL: no encuentro la lista de equipos en championsleague.basketball (/en/teams, /en/standings y /en no traen enlaces a equipos en el HTML)');
  const settled = await Promise.allSettled(slugs.slice(0, 40).map(sl => fetchBclTeam(sl)));
  const ok = settled.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!ok.length) throw new Error('BCL: ninguna página de equipo responde (' + (settled[0].reason && settled[0].reason.message) + ')');
  let res = dedupe(ok.flatMap(r => r.out));
  const totalPlayers = ok.reduce((n, r) => n + r.players, 0);
  let pagesSummary = '', clSummary = '';
  const addExtra = (map) => {
    const extra = [];
    ok.forEach(t => t.playersMap.forEach((name, id) => {
      if (map.has(id) && !t.out.some(p => p.name === name)) extra.push({ name, team: t.team, photo: map.get(id), source: 'BCL' });
    }));
    res = dedupe([...res, ...extra]);
  };
  // 1) Retratos oficiales de la biblioteca de imágenes de FIBA, por id de persona
  if (res.length < totalPlayers * 0.8) {
    if (left() > 5000) {
      const cl = await bclCloudinaryHeadshots(ok, { budgetMs: Math.min(9000, left() - 3500) });
      clSummary = cl.info.summary;
      if (cl.map.size) addExtra(cl.map);
    } else clSummary = 'no se consultó (poco tiempo: las páginas de equipo tardaron ' + Math.round((Date.now() - t0) / 1000) + ' s)';
  }
  // 2) Solo en modo diagnóstico: buscar además páginas de retratos del sitio
  if (opts.diag && res.length < totalPlayers * 0.8 && left() > 8000) {
    const hp = await bclHeadshotPages(ok.find(r => r.players && r.imgs.length) || ok.find(r => r.players) || ok[0]);
    pagesSummary = hp.summary;
    if (hp.map.size) addExtra(hp.map);
  }
  res.stats = { players: totalPlayers, withPhoto: res.length, teams: ok.length, ms: Date.now() - t0 };
  const total = res.stats.players;
  const rules = {}; ok.forEach(r => Object.entries(r.rules || {}).forEach(([k, n]) => { rules[k] = (rules[k] || 0) + n; }));
  res.stats.rules = rules;
  if (!res.length || res.length < total * 0.8) {
    const short = `RETRATOS FIBA: ${clSummary || '-'} · sin foto p. ej.: ${bclUnmatchedNames(ok, 5)}`;
    if (opts.diag && left() > 8000) {
      res._pages = pagesSummary; res._cl = clSummary;
      const diag = await bclBuildDiag(ok, res);
      if (res.length) {
        const samples = ok.flatMap(r => r.samples || []).slice(0, 2);
        res.note = `solo ${res.length} fotos de ${total} jugadores de plantilla en ${ok.length} equipos · reglas: ${Object.entries(rules).map(([k, n]) => k + '×' + n).join(' ')}`
          + ` · coincidencias: ${samples.join(' ¦ ')} · SIN FOTO: ${bclUnmatchedSample(ok)} · ${short}`
          + (pagesSummary ? ` · PÁGINAS DE RETRATOS PROBADAS: ${pagesSummary}` : '')
          + (res._d ? ` · CÓDIGO DE LA WEB: ${res._d.contexts.join(' ¦ ') || '(sin menciones a headshot ni image/upload)'} · hosts: ${res._d.hosts.join(', ') || '-'} · rutas: ${res._d.paths.join(', ') || '-'}` : '')
          + (res._probes ? ` · SONDAS: ${res._probes.join(' ¦ ')}` : '');
      }
      res.debugHtml = diag;
    } else {
      // Nota corta: lo esencial sin gastar tiempo (para el diagnóstico completo, añadir &debug=1)
      const base = `[BCL] equipos=${ok.length} jugadores de plantilla=${total} con foto=${res.length} · ${short}`;
      if (res.length) res.note = `solo ${res.length} fotos de ${total} jugadores de plantilla en ${ok.length} equipos · ${short}`;
      res.debugHtml = base;
    }
  }
  return res;
}

// ── BBL (easycredit-bbl.de, Next.js) ──────────────────────────────────────
// /saison/unsere-spieler trae los ids de los 18 clubes; cada /teams/<id> lista a sus jugadores con enlace
// /spieler/<id>. La foto sigue un patrón fijo: api.basketball-bundesliga.de/images/player/portrait/<año>/<id>
// "Jordan Ford Jordan Ford" -> "Jordan Ford" (el HTML repite el nombre para lectores de pantalla)
function undouble(s) {
  const t = String(s || '').split(/\s+/).filter(Boolean);
  const h = t.length / 2;
  const same = Number.isInteger(h) && h >= 1 && t.slice(0, h).join(' ').toLowerCase() === t.slice(h).join(' ').toLowerCase();
  return same && t.length >= 4 ? t.slice(0, h).join(' ') : String(s || '');
}

const PHOTO_DIRS = {
  LKL:'https://en.lkl.lt/zaidejai', NKL:'https://nkl.lt/zaidejai/',
  PLK:'https://plk.pl/zawodnicy', '1 Liga Polska':'https://1lm.pzkosz.pl/zawodnicy.html',
  OBLK:'https://basketligakobiet.pl/zawodniczki', NBA:'https://www.nba.com/players',
  'ABA League 2':'https://druga.aba-liga.com/', BBL:'https://www.easycredit-bbl.de/saison/unsere-spieler'
};
function photoProps(html) {
  const match=html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  return match ? JSON.parse(match[1]).props?.pageProps || {} : {};
}
function photoRows(league, html) {
  const out=[],team=stripTags(html.match(/<title[^>]*>([^<]+)/i)?.[1]||'').split(' - Skład')[0];
  function add(name,photo,club=team) {
    name=stripTags(name).replace(/&#0?39;|&apos;/g,"'").trim();
    if(name && /^https:\/\//.test(photo) && !BAD_PHOTO_RE.test(photo) && !/no[-_]photo|noavatar|brak[-_]|anonim/i.test(photo))
      out.push({name,photo,team:club,source:league});
  }
  if(league==='LKL'){
    for(const row of html.split(/<\/tr>/i)){
      const name=row.match(/class="player-title"[^>]*>([^<]+)/)?.[1];
      const pic=row.match(/src="(\/media\/players\/[^"]+)"/)?.[1];
      const teamLabel=row.match(/class="team-title"[^>]*>([^<]+)/)?.[1];
      if(name && pic)add(name,absUrl(PHOTO_DIRS.LKL,pic),teamLabel && teamLabel!=='-' ? teamLabel : slugToName(row.match(/\/komandos\/([^"]+)/)?.[1]||''));
    }
  } else if(league==='NBA'){
    for(const p of photoProps(html).players||[]){
      if(/^\d+$/.test(p.PERSON_ID))add(p.PLAYER_FIRST_NAME+' '+p.PLAYER_LAST_NAME,'https://cdn.nba.com/headshots/nba/latest/260x190/'+p.PERSON_ID+'.png',[p.TEAM_CITY,p.TEAM_NAME].filter(Boolean).join(' '));
    }
  } else if(league==='BBL'){
    const pp=photoProps(html);
    for(const item of pp.playerStatistics||pp.players?.items||[]){
      const p=item.seasonPlayer||item;
      if(p.firstName && p.lastName && p.imageUrl) add(p.firstName+' '+p.lastName,p.imageUrl,item.seasonTeam?.name||pp.teams?.find(t=>t.teamId===p.seasonTeamId)?.name||'');
    }
  } else if(league==='NKL'){
    for(const m of html.matchAll(/<img\b[^>]*\bnkl-player-avatar\b[^>]*>/gi)){
      const pic=m[0].match(/\bsrc=["']?(https?:\/\/nkl\.lt\/wp-content\/uploads\/[^'"\s>]+)/)?.[1];
      if(pic)add(parseAttrs(m[0]).alt||'',pic.replace(/^http:/,'https:'));
    }
  } else if(league==='PLK'){
    for(const m of html.matchAll(/<a\b[^>]*href="\/zawodnicy\/(\d+)\/[^"]+"[^>]*>([\s\S]*?)<\/a>/gi)){
      const a=parseAttrs(m[2].match(/<img\b[^>]*>/i)?.[0]||''),pic=imgSrc(a,PHOTO_DIRS.PLK);
      if(pic.includes('/zawodnicy/') && pic.includes('/'+m[1]+'.'))add(a.alt||'',pic);
    }
  } else {
    for(const m of html.matchAll(/<a\b[^>]*href="\/zawodnic(?:y|zki)\/p\/(\d+)\/[^"]+"[^>]*>([\s\S]*?)<\/a>/gi)){
      const pic=m[2].match(/url\(['"]?(https:\/\/[^'")]+\/zawodnicy\/[^'")]+)/)?.[1];
      const parts=['givenName','familyName'].map(k=>m[2].match(new RegExp('itemprop="'+k+'">([^<]+)'))?.[1]);
      if(parts.every(Boolean)&&pic?.includes('/'+m[1]+'.'))add(parts.join(' '),pic);
    }
  }
  return dedupe(out);
}
async function fetchDirectory(league,season){
  const base=PHOTO_DIRS[league],html=await fetchText(base);
  if(league==='LKL'||league==='NBA')return photoRows(league,html);
  const links=new Set();
  if(league==='BBL'){
    for(const t of photoProps(html).teams||[])if(/^\d+$/.test(t.teamId))links.add('/teams/'+t.teamId+'/'+season);
  } else {
    const pattern=league==='NKL'?/^\/komandos\/[a-z0-9-]+\/$/:
      league==='PLK'?/^\/druzyny\/\d+\/[a-z0-9-]+$/:
      league==='ABA League 2'?/^\/team\/\d+\/\d+\/2\/0\/[a-z0-9-]+\/$/:
      /^\/druzyny\/d\/\d+\/[a-z0-9-]+\.html$/;
    for(const m of html.matchAll(/href=["']?([^'"\s>]+)/gi)){
      const path=absUrl(base,m[1]);
      if(!path || new URL(path).origin!==new URL(base).origin)continue;
      const key=new URL(path).pathname;
      if(pattern.test(key))links.add(key+(league==='PLK'?'/sklad':''));
    }
  }
  const out=[],queue=[...links].slice(0,32),start=Date.now();
  let complete=0;
  async function worker(){
    while(queue.length && Date.now()-start<15500){
      const path=queue.shift();
      try{
        const rows=league==='ABA League 2' ?
          await fetchAbaTeam({name:slugToName(path.split('/').at(-2)),url:absUrl(base,path),league},season%100) :
          photoRows(league,await fetchText(absUrl(base,path),6500));
        if(rows.length){complete++;out.push(...rows)}
      }catch{ /* Los demás clubes siguen disponibles. */ }
    }
  }
  await Promise.all(Array.from({length:5},worker));
  if(league==='BBL')out.push(...photoRows(league,html));
  const result=dedupe(out);
  if(complete!==links.size)result.note=complete+' de '+links.size+' clubes con fotos disponibles';
  return result;
}
// ── LNB · Betclic Élite (Francia) ──────────────────────────────────────────
// lnb.fr es una SPA: su HTML no trae datos (solo el menú), así que se lee la API pública que usa la propia web.
//   · Token anónimo (dura ~15 min):  GET https://lnb.fr/api/token
//   · Equipos de la competición:     GET https://api-prod.lnb.fr/competition/getCompetitionTeams?competition_external_id=<cid>
//   · Plantilla de un equipo:        GET https://api-prod.lnb.fr/teams/getRoster?team_external_id=<id>
// <cid> es el parámetro "cid" de la URL de lnb.fr (317 = Betclic Élite 2026-27) y cambia cada temporada: se puede
// sobrescribir con &cid=… en la petición o con la variable de entorno LNB_COMPETITION_ID (admite varios separados por coma).
// La API no está documentada y no tengo acceso a ella desde el entorno de desarrollo, así que el lector de respuestas
// NO depende de nombres de campo exactos: busca personas (nombre/apellido) e imágenes (campos photo/picture/image…)
// por contenido. Si algo no cuadra, usa &debug=1: devuelve una muestra de lo que contesta la API.
const LNB_API = 'https://api-prod.lnb.fr';
const LNB_SITE = 'https://lnb.fr';
const LNB_CDN = 'https://cdn.lnb.fr';
const LNB_DEFAULT_CID = '317';
let _lnbTok = null;

async function lnbGet(url, token, ms = 9000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*', 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8',
      'Referer': LNB_SITE + '/', 'Origin': LNB_SITE
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, { signal: ctrl.signal, headers });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} (${text.slice(0, 120).replace(/\s+/g, ' ')})`);
    return text;
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'tiempo agotado' : e.message);
  } finally { clearTimeout(timer); }
}

// Recorre cualquier JSON; la función devuelve true para parar
function lnbWalk(node, fn, depth = 0) {
  if (depth > 8 || node == null) return false;
  if (Array.isArray(node)) return node.some(x => lnbWalk(x, fn, depth + 1));
  if (typeof node !== 'object') return false;
  if (fn(node)) return true;
  return Object.values(node).some(v => lnbWalk(v, fn, depth + 1));
}

function lnbPickToken(text) {
  const t = String(text || '').trim().replace(/^Bearer\s+/i, '');
  let found = '';
  try {
    const j = JSON.parse(t);
    if (typeof j === 'string') return j.replace(/^Bearer\s+/i, '');
    lnbWalk(j, o => {
      for (const [k, v] of Object.entries(o)) {
        if (typeof v === 'string' && v.length > 20 && /^(token|access_?token|jwt|bearer|id_?token)$/i.test(k)) { found = v.replace(/^Bearer\s+/i, ''); return true; }
      }
      return false;
    });
    return found;
  } catch (_) { return /^[\w-]+\.[\w-]+\.[\w-]+$/.test(t) ? t : ''; }
}

async function lnbToken(force) {
  if (!force && _lnbTok && Date.now() < _lnbTok.exp) return _lnbTok.value;
  const value = lnbPickToken(await lnbGet(`${LNB_SITE}/api/token`, null, 8000));
  if (!value) throw new Error('lnb.fr/api/token no devolvió un token legible');
  _lnbTok = { value, exp: Date.now() + 10 * 60 * 1000 };
  return value;
}

async function lnbJson(path, log) {
  const url = LNB_API + path;
  let tok = await lnbToken();
  let text;
  try { text = await lnbGet(url, tok); }
  catch (e) {
    if (/HTTP 40[13]/.test(e.message)) { tok = await lnbToken(true); text = await lnbGet(url, tok); }   // token caducado
    else throw e;
  }
  try { return JSON.parse(text); } catch (_) { throw new Error('la respuesta no es JSON: ' + text.slice(0, 100).replace(/\s+/g, ' ')); }
}

const lnbStr = v => typeof v === 'string' ? v.trim() : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const lnbFirst = (o, keys) => { for (const k of keys) { const v = lnbStr(o[k]); if (v) return v; } return ''; };
// "BOUZIDI" -> "Bouzidi", "DE COLO" -> "De Colo" (la LNB suele dar los apellidos en mayúsculas)
const lnbCase = s => String(s).split(/(\s+)/).map(w => (w.length > 1 && w === w.toUpperCase() && /\p{Lu}{2}/u.test(w)) ? w.toLowerCase().replace(/(^|['’-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : w).join('');

function lnbPersonName(o) {
  const first = lnbFirst(o, ['first_name', 'firstName', 'firstname', 'given_name', 'givenName', 'prenom']);
  const last = lnbFirst(o, ['last_name', 'lastName', 'lastname', 'family_name', 'familyName', 'surname', 'nom']);
  if (first && last) return `${lnbCase(first)} ${lnbCase(last)}`.trim();
  const full = lnbFirst(o, ['full_name', 'fullName', 'display_name', 'displayName', 'player_name', 'playerName']);
  if (full) return lnbCase(flipLastFirst(full));
  // Solo "name": se acepta si parece persona y el objeto no parece un equipo/competición
  const nm = lnbFirst(o, ['name']);
  if (nm && looksLikePersonName(nm) && !Object.keys(o).some(k => /logo|badge|crest|arena|stadium|city|ville|competition/i.test(k))) return lnbCase(flipLastFirst(nm));
  return '';
}

function lnbAbsImage(v, strong) {
  const s = lnbStr(v);
  if (!s || /^data:/i.test(s) || /\s/.test(s)) return '';
  // 'strong' = el valor está en un campo claramente de foto (photo/picture/image…): se acepta cualquier URL o ruta,
  // aunque no acabe en .jpg (muchas CDN sirven la imagen sin extensión). Un texto suelto sin "/" no se acepta: no se
  // sabría construir su URL y daría imágenes rotas.
  if (!/\.(png|jpe?g|webp|avif)(\?|#|$)/i.test(s) && !/cdn\.lnb\.fr|\/uploads\//i.test(s) && !(strong && /^(https?:)?\/\/|\//.test(s))) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('//')) return 'https:' + s;
  return `${LNB_CDN}/${s.replace(/^\/+/, '')}`;
}
const LNB_PHOTO_KEY = /(photo|picture|image|img|headshot|avatar|portrait|pic)/i;
const LNB_LOGO_KEY = /(logo|badge|crest|emblem|shield)/i;
function lnbImage(o, keyRe, depth = 0, skipNested = /team|club|competition|sponsor/i, inPhoto = false) {
  if (!o || typeof o !== 'object' || depth > 3) return '';
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'string' && (inPhoto || keyRe.test(k))) { const u = lnbAbsImage(v, true); if (u) return u; }
  }
  for (const [k, v] of Object.entries(o)) {
    if (!v || typeof v !== 'object' || skipNested.test(k)) continue;
    // Foto anidada: picture: { url: '…' }  ·  images: [ { path: '…' } ]
    const u = Array.isArray(v) ? v.map(x => lnbImage(x, keyRe, depth + 1, skipNested, inPhoto || keyRe.test(k))).find(Boolean) : lnbImage(v, keyRe, depth + 1, skipNested, inPhoto || keyRe.test(k));
    if (u) return u;
  }
  return '';
}
const lnbDescribe = o => Object.entries(o).map(([k, v]) => `${k}=${v && typeof v === 'object' ? JSON.stringify(v).slice(0, 80) : String(v).slice(0, 70)}`).join(' ; ').slice(0, 1000);

// La lista más larga de objetos con nombre e identificador = los equipos de la competición
function lnbTeamList(json) {
  let best = [];
  const visit = (n, d = 0) => {
    if (d > 8 || n == null) return;
    if (Array.isArray(n)) {
      const objs = n.filter(x => x && typeof x === 'object' && !Array.isArray(x));
      const ok = objs.filter(x => lnbFirst(x, ['name', 'team_name', 'teamName', 'club_name', 'clubName', 'full_name', 'short_name', 'shortName', 'nickname']) && lnbIds(x).length);
      if (ok.length >= 2 && ok.length >= objs.length * 0.6 && ok.length > best.length) best = ok;
      n.forEach(x => visit(x, d + 1));
    } else if (typeof n === 'object') Object.values(n).forEach(x => visit(x, d + 1));
  };
  visit(json);
  return best;
}
function lnbIds(t) {
  const out = [];
  ['team_external_id', 'external_id', 'externalId', 'club_external_id', 'team_id', 'teamId', 'id', 'uuid', 'slug'].forEach(k => { const v = lnbStr(t[k]); if (v && !out.includes(v)) out.push(v); });
  return out;
}
const lnbTeamName = t => lnbFirst(t, ['name', 'team_name', 'teamName', 'club_name', 'clubName', 'full_name', 'short_name', 'shortName', 'nickname']);

// Personas (jugadores y staff) de una respuesta de plantilla, con foto
function lnbPeople(json, teamName) {
  const out = [];
  const visit = (n, parent, d) => {
    if (d > 8 || n == null) return;
    if (Array.isArray(n)) { n.forEach(x => visit(x, parent, d + 1)); return; }
    if (typeof n !== 'object') return;
    const name = lnbPersonName(n);
    if (name) {
      // La foto puede estar en la propia persona o en el objeto que la envuelve ({ person: {…}, picture: '…', stats… })
      let photo = lnbImage(n, LNB_PHOTO_KEY);
      // Solo campos HERMANOS directos de esta persona (nunca se baja a otros objetos: se le pondría la foto de otro jugador)
      if (!photo && parent && !Array.isArray(parent) && Object.values(parent).includes(n)) {
        for (const [k, v] of Object.entries(parent)) {
          if (v === n || !LNB_PHOTO_KEY.test(k)) continue;
          photo = typeof v === 'string' ? lnbAbsImage(v, true) : (v && typeof v === 'object' ? lnbImage(v, LNB_PHOTO_KEY, 0, /team|club|competition|sponsor/i, true) : '');
          if (photo) break;
        }
      }
      if (photo && BAD_PHOTO_RE.test(photo)) photo = '';
      out.push({ name, team: teamName, photo, source: 'LNB' });
      if (!out.rawPerson) { out.rawPerson = lnbDescribe(n); if (parent && parent !== n) out.rawParent = lnbDescribe(parent); }
    }
    Object.values(n).forEach(v => visit(v, n, d + 1));
  };
  visit(json, null, 0);
  return out;
}

async function fetchLnbLeague(season, opts = {}) {
  const log = [];
  const cids = String(opts.cid || process.env.LNB_COMPETITION_ID || LNB_DEFAULT_CID).split(',').map(x => x.trim()).filter(Boolean);
  const players = [];
  const teamsOut = [];
  const sample = {};

  for (const cid of cids) {
    let teamsJson;
    try { teamsJson = await lnbJson(`/competition/getCompetitionTeams?competition_external_id=${encodeURIComponent(cid)}`, log); }
    catch (e) { log.push(`equipos cid=${cid}: ${e.message}`); continue; }
    sample[`teams_${cid}`] = JSON.stringify(teamsJson).slice(0, 1500);
    const teams = lnbTeamList(teamsJson);
    if (!teams.length) { log.push(`equipos cid=${cid}: la respuesta no trae ninguna lista de equipos`); continue; }

    // Plantillas en tandas de 6 para no saturar la API
    for (let i = 0; i < teams.length; i += 6) {
      await Promise.all(teams.slice(i, i + 6).map(async t => {
        const tname = lnbTeamName(t);
        const logo = lnbImage(t, LNB_LOGO_KEY, 0, /^$/);
        if (tname) teamsOut.push({ name: tname, logo, cid });
        let people = [];
        for (const id of lnbIds(t)) {
          try {
            const rj = await lnbJson(`/teams/getRoster?team_external_id=${encodeURIComponent(id)}`, log);
            if (!sample.roster) sample.roster = JSON.stringify(rj).slice(0, 2500);
            people = lnbPeople(rj, tname);
            if (people.length && !sample.person) { sample.person = people.rawPerson; if (people.rawParent) sample.parent = people.rawParent; }
            if (people.length) break;
          } catch (e) { log.push(`plantilla ${tname} (${id}): ${e.message}`); }
        }
        players.push(...people);
      }));
    }
  }

  const withPhoto = dedupe(players.filter(p => p.photo));
  if (!withPhoto.length) {
    const why = log.slice(0, 4).join(' | ') || (players.length ? `${players.length} personas leídas pero ninguna con foto reconocible` : 'la API no devolvió jugadores');
    // Campos reales de una persona (y de lo que la envuelve): lo que hace falta para localizar el campo de la foto
    const raw = sample.person ? `persona{${sample.person}}${sample.parent ? ' envoltorio{' + sample.parent + '}' : ''}` : (sample.roster || sample[Object.keys(sample)[0]] || '');
    throw new Error(`LNB v3: ${why}${raw ? ' · campos: ' + raw.slice(0, 1400) : ''}`);
  }
  withPhoto.teams = teamsOut;
  if (log.length) withPhoto.note = `LNB parcial: ${log.slice(0, 3).join(' | ')}`;
  if (opts.diag) withPhoto.debugHtml = JSON.stringify({ cids, personas: players.length, conFoto: withPhoto.length, equipos: teamsOut.length, log, muestra: sample }).slice(0, 6000);
  return withPhoto;
}

// ── FIBA Europe Cup (fiba.basketball/en/events/fiba-europe-cup-26-27) ──────────
// Misma plataforma de FIBA que la BCL: /teams lista los clubes (enlaces en el HTML), cada /teams/<club> enlaza a sus
// jugadores (/teams/<club>/<idPersona>-<nombre>) y trae los datos de la plantilla; la foto oficial se resuelve por
// idPersona con la biblioteca de retratos de FIBA (.headshot--person_<id>--competition_<idCompetición>), igual que en la BCL.
// El nombre del evento cambia cada temporada (26-27, 27-28…): se deduce de la temporada, o se fuerza con la variable de
// entorno FIBA_EUROPE_CUP_SLUG (p. ej. fiba-europe-cup-26-27).
function fecConfig(season) {
  const y = Number(season) || seasonStartYear();
  const yy = n => String(n % 100).padStart(2, '0');
  const slug = process.env.FIBA_EUROPE_CUP_SLUG || `fiba-europe-cup-${yy(y)}-${yy(y + 1)}`;
  return { base: 'https://www.fiba.basketball', teamsPath: `/en/events/${slug}/teams`, source: 'FIBA Europe Cup', slug };
}
async function fecTeamSlugs(cfg) {
  const html = bclClean(await fetchText(cfg.base + cfg.teamsPath, 9000));
  const slugs = new Set();
  for (const m of html.matchAll(new RegExp(`${cfg.teamsPath}/([a-z0-9][a-z0-9-]*)(?=["'#?])`, 'g'))) slugs.add(m[1]);
  return [...slugs];
}
async function fetchFibaEuropeCup(season, opts = {}) {
  const t0 = Date.now(), total0 = Number(process.env.PH_BUDGET_MS) || 25000;
  const left = () => total0 - (Date.now() - t0);
  const cfg = fecConfig(season);
  let slugs;
  try { slugs = await fecTeamSlugs(cfg); }
  catch (e) { throw new Error(`FIBA Europe Cup: no se pudo abrir ${cfg.base}${cfg.teamsPath} (${e.message})`); }
  if (!slugs.length) throw new Error(`FIBA Europe Cup: ${cfg.base}${cfg.teamsPath} no trae enlaces a equipos (¿cambió el nombre del evento? usa FIBA_EUROPE_CUP_SLUG)`);

  // ~50 clubes de golpe (en dos tandas se perdían ~4 s que hacen falta después para los retratos)
  const settled = await Promise.allSettled(slugs.slice(0, 60).map(sl => fetchBclTeam(sl, cfg)));
  const ok = settled.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!ok.length) throw new Error('FIBA Europe Cup: ninguna página de equipo responde (' + ((settled.find(r => r.status === 'rejected') || {}).reason || {}).message + ')');

  let res = dedupe(ok.flatMap(r => r.out));
  const totalPlayers = ok.reduce((n, r) => n + r.players, 0);
  let clSummary = '';
  if (res.length < totalPlayers * 0.8) {
    if (left() > 5000) {
      const cl = await bclCloudinaryHeadshots(ok, { budgetMs: Math.min(14000, left() - 3000), assetCids: true });
      clSummary = cl.info.summary;
      if (cl.map.size) {
        const extra = [];
        ok.forEach(t => t.playersMap.forEach((name, id) => { if (cl.map.has(id) && !t.out.some(p => p.name === name)) extra.push({ name, team: t.team, photo: cl.map.get(id), source: cfg.source }); }));
        res = dedupe([...res, ...extra]);
      }
    } else clSummary = 'no se consultó (poco tiempo: las páginas de equipo tardaron ' + Math.round((Date.now() - t0) / 1000) + ' s)';
  }
  res.stats = { players: totalPlayers, withPhoto: res.length, teams: ok.length, ms: Date.now() - t0 };
  if (!res.length || res.length < totalPlayers * 0.8) {
    const short = `RETRATOS FIBA: ${clSummary || '-'} · sin foto p. ej.: ${bclUnmatchedNames(ok, 5, new Set(res.map(p => p.name)))}`;
    const base = `[${cfg.source}] evento=${cfg.slug} equipos=${ok.length}/${slugs.length} jugadores de plantilla=${totalPlayers} con foto=${res.length} · ${short}`;
    if (res.length) res.note = `solo ${res.length} fotos de ${totalPlayers} jugadores de plantilla en ${ok.length} equipos · ${short}`;
    res.debugHtml = base;
  }
  return res;
}

// ── Winner League (Israel · basket.co.il) ──────────────────────────────────────
// Web de ASP clásico con el HTML completo (sin JavaScript): la cabecera de cualquier página lista los clubes
// (team.asp?TeamId=NNNN), la ficha de cada club enlaza a su plantilla (player.asp?PlayerId=NNNNN) y la ficha de cada jugador
// trae su foto oficial (/pics/<temporada>/<día de medios>/<apellido>.jpg, también en og:image) con el nombre en la
// versión inglesa (&lang=en). Hay que abrir una ficha por jugador (~190): se hace en tandas de 48 con presupuesto de tiempo.
// Los TeamId cambian cada temporada: se leen de la web; se pueden forzar con la variable de entorno WL_TEAM_IDS (coma).
const WL_BASE = 'https://basket.co.il';
const wlMeta = (html, prop) => {
  const m = html.match(new RegExp(`<meta\\b[^>]*(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, 'i'))
    || html.match(new RegExp(`<meta\\b[^>]*content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, 'i'));
  return m ? stripTags(m[1]) : '';
};
const wlUrl = u => { try { return new URL(String(u).trim(), WL_BASE + '/').href.replace(/^(https?:\/\/[^/]+)\/\/+/, '$1/').replace(/^http:/i, 'https:'); } catch (_) { return ''; } };
// El título de la web viene como "Basketball | Season | Team | Player | Israeli Basketball…": el nombre es el segmento más "de persona"
const wlTitleName = t => String(t || '').split('|').map(x => x.trim()).find(x => looksLikePersonName(x) && /[A-Za-z]/.test(x)) || '';

async function wlTeamIds() {
  const forced = String(process.env.WL_TEAM_IDS || '').split(',').map(x => x.trim()).filter(x => /^\d+$/.test(x));
  if (forced.length) return forced;
  const ids = new Set();
  for (const path of ['/', '/table.asp', '/results.asp']) {
    try { for (const m of (await fetchText(WL_BASE + path, 8000)).matchAll(/team\.asp\?TeamId=(\d+)/gi)) ids.add(m[1]); } catch (_) { /* siguiente página */ }
    if (ids.size >= 8) break;
  }
  return [...ids].slice(0, 24);
}

async function wlTeam(id) {
  const html = await fetchText(`${WL_BASE}/team.asp?TeamId=${id}&lang=en`, 9000);
  const og = wlMeta(html, 'og:title');
  const team = og.split('|')[0].trim() || `TeamId ${id}`;
  // Solo el bloque de la plantilla (la cabecera y las tablas de líderes enlazan a jugadores de otros clubes)
  const a = html.search(/(?:id|name)=["']team-roster["']/i), b = html.search(/(?:id|name)=["']team-results["']/i);
  const scoped = a >= 0 && b > a;
  const chunk = scoped ? html.slice(a, b) : html;
  // Tarjetas de plantilla: "Malik Hall 7 Malik Hall Forward" (nombre, dorsal, nombre repetido, posición). Las tablas de
  // líderes y la cabecera enlazan al jugador solo con su nombre, sin repetirlo: así se distingue la plantilla aunque no se
  // encuentre el bloque por su id.
  const names = new Map(), cardPids = [];
  for (const m of chunk.matchAll(/<a\b[^>]*href=["'][^"']*player\.asp\?PlayerId=(\d+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const t = stripTags(m[2]);
    const nm = (t.match(/^(.+?)\s+\d{1,3}\s+\1\b/) || t.match(/^(.+?)\s+\1\b/) || [])[1];
    if (!nm) continue;
    if (!cardPids.includes(m[1])) cardPids.push(m[1]);
    if (!names.has(m[1]) && /[A-Za-z]/.test(nm) && looksLikePersonName(nm)) names.set(m[1], nm.trim());
  }
  const allPids = [...new Set([...chunk.matchAll(/player\.asp\?PlayerId=(\d+)/gi)].map(m => m[1]))];
  const pids = scoped ? allPids : (cardPids.length >= 3 ? cardPids : allPids);
  // Imágenes de la cabecera que enlazan a un club = escudos (nunca son fotos de jugadores)
  const logos = [...html.matchAll(/<a\b[^>]*team\.asp\?TeamId=\d+[^>]*>\s*<img\b[^>]*src=["']([^"']+)["']/gi)].map(m => wlUrl(m[1])).filter(Boolean);
  return { id, team, teamImg: wlUrl(wlMeta(html, 'og:image')), logos, pids, names, scoped: scoped || cardPids.length >= 3 };
}

// Ficha de un jugador → { name, photo }
// Escudos y logos: carpeta "לוגואים" (logos), nombres con logo/ChatGPT, o una imagen que ya sabemos que es de un club
const wlIsLogo = (u, skip) => {
  let d = u; try { d = decodeURIComponent(u); } catch (_) { /* se deja tal cual */ }
  return /לוגו|logo|chatgpt|badge|emblem|crest/i.test(d) || (skip && skip.has(u));
};
const wlTokens = name => norm(name).split(' ').filter(x => x.length >= 3);
function wlParsePlayer(html, skip, hintName) {
  const og = wlMeta(html, 'og:image'), title = wlMeta(html, 'og:title');
  let name = hintName || wlTitleName(title), photo = '';
  // 1) <img> de la foto: bajo /pics/, y con el nombre del jugador en el alt
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const a = parseAttrs(m[0]);
    const src = a.src || a['data-src'] || '';
    const alt = flipLastFirst(stripTags(a.alt || ''));
    if (!/\/pics\//i.test(src) || !/\.(jpe?g|png|webp)(\?|$)/i.test(src) || !looksLikePersonName(alt) || !/[A-Za-z]/.test(alt)) continue;
    const u = wlUrl(src);
    if (u && !BAD_PHOTO_RE.test(u) && !wlIsLogo(u, skip)) { photo = u; if (!name) name = alt; break; }
  }
  // 2) respaldo: og:image, solo si NO es un escudo y hay evidencia de que es del jugador: carpeta del "día de medios"
  //    (מדיה דיי) o el nombre del archivo contiene su apellido/nombre
  if (!photo && og && /\/pics\//i.test(og)) {
    const u = wlUrl(og);
    let d = u; try { d = decodeURIComponent(u); } catch (_) { /* tal cual */ }
    const file = norm(d.split('/').pop().replace(/\.[a-z]+$/i, ''));
    const mine = /מדיה|media[ _-]?day/i.test(d) || wlTokens(name).some(t => file.includes(t));
    if (u && mine && !BAD_PHOTO_RE.test(u) && !wlIsLogo(u, skip) && /\.(jpe?g|png|webp)(\?|$)/i.test(u)) photo = u;
  }
  return { name, photo };
}

async function fetchWinnerLeague(season, opts = {}) {
  const t0 = Date.now(), total0 = Number(process.env.PH_BUDGET_MS) || 24000;
  const left = () => total0 - (Date.now() - t0);
  const ids = await wlTeamIds();
  if (!ids.length) throw new Error('Winner League: no encuentro los equipos en basket.co.il (la web no devuelve enlaces team.asp?TeamId=… a este servidor: ¿bloqueo 403? usa WL_TEAM_IDS)');
  const teamRes = await Promise.allSettled(ids.map(wlTeam));
  const teams = teamRes.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!teams.length) throw new Error('Winner League: ninguna página de equipo responde (' + ((teamRes[0].reason || {}).message || '?') + ')');

  const skip = new Set(teams.flatMap(t => [t.teamImg, ...t.logos]).filter(Boolean));
  const jobs = teams.flatMap(t => t.pids.map(pid => ({ pid, team: t.team, hint: t.names.get(pid) || '' })));
  const seen = new Set(), uniq = jobs.filter(j => !seen.has(j.pid) && seen.add(j.pid));
  const out = [], failed = [];
  let noPhoto = 0, done = 0;
  for (let i = 0; i < uniq.length && left() > 3500; i += 48) {
    await Promise.all(uniq.slice(i, i + 48).map(async j => {
      try {
        const html = await fetchText(`${WL_BASE}/player.asp?PlayerId=${j.pid}&lang=en`, 8000);
        const parsed = wlParsePlayer(html, skip, j.hint);   // el nombre de la plantilla (en inglés) manda sobre el de la ficha
        const photo = parsed.photo, name = parsed.name;
        done++;
        if (name && photo) out.push({ name, team: j.team, photo, source: 'Winner League' });
        else if (name) noPhoto++;
        else failed.push(`${j.pid}(sin nombre en inglés)`);
      } catch (e) { failed.push(`${j.pid}(${e.message.replace(/ en https?:\S+/, '')})`); }
    }));
  }
  const res = dedupe(out);
  res.stats = { players: uniq.length, withPhoto: res.length, teams: teams.length, ms: Date.now() - t0 };
  const notes = [];
  if (done + failed.length < uniq.length) notes.push(`se leyeron ${done} de ${uniq.length} fichas (se agotó el tiempo)`);
  if (failed.length) notes.push(`${failed.length} fichas con error`);
  if (teams.length < ids.length) notes.push(`${ids.length - teams.length} equipos sin respuesta`);
  if (!teams.some(t => t.scoped)) notes.push('no se localizó el bloque de plantilla (puede haber jugadores de otros clubes)');
  if (notes.length) res.note = 'Winner League parcial: ' + notes.join(' · ');
  if (!res.length || opts.diag) res.debugHtml = `[Winner League] equipos=${teams.length}/${ids.length} fichas=${uniq.length} leídas=${done} con foto=${res.length} sin foto=${noPhoto} · fallos: ${failed.slice(0, 6).join(', ') || '-'} · ejemplo: ${teams[0].team} (${teams[0].pids.length} jugadores)`;
  return res;
}

const clubPages = {
  "TBL": [
    [
      "Final Spor",
      "https://finalspor.com/"
    ],
    [
      "Göztepe",
      "https://olimpik.goztepe.org.tr/Basketbol/erkek-a-takim/sporcular"
    ]
  ],
  "BSL": [
    [
      "Tofaş",
      "https://www.tofasspor.com/takim"
    ],
    [
      "Galatasaray",
      "https://www.galatasaray.org/pl/erkek-basketbol-takim-kadrosu/11"
    ],
    [
      "Anadolu Efes",
      "https://www.anadoluefessk.org/en/team-players"
    ]
  ],
  "Serie A2": [
    [
      "Halley Campania Avellino Basket",
      "https://www.legapallacanestro.com/serie-a2/halley-campania-avellino-basket"
    ],
    [
      "Flats Service Fortitudo Bologna",
      "https://www.legapallacanestro.com/serie-a2/flats-service-fortitudo-bologna"
    ],
    [
      "Valtur Brindisi",
      "https://www.legapallacanestro.com/serie-a2/valtur-brindisi"
    ],
    [
      "ProValue Juvecaserta 2021",
      "https://www.legapallacanestro.com/serie-a2/provalue-juvecaserta-2021"
    ],
    [
      "Sella Cento",
      "https://www.legapallacanestro.com/serie-a2/sella-cento"
    ],
    [
      "UEB Gesteco Cividale",
      "https://www.legapallacanestro.com/serie-a2/ueb-gesteco-cividale"
    ],
    [
      "Ferraroni Juvi Cremona 1952",
      "https://www.legapallacanestro.com/serie-a2/ferraroni-juvi-cremona-1952"
    ],
    [
      "Unieuro Forlì",
      "https://www.legapallacanestro.com/serie-a2/unieuro-forl%C3%AC"
    ],
    [
      "Libertas Livorno 1947",
      "https://www.legapallacanestro.com/serie-a2/libertas-livorno-1947"
    ],
    [
      "Gemini Mestre",
      "https://www.legapallacanestro.com/serie-a2/gemini-mestre"
    ],
    [
      "Wegreenit Urania Milano",
      "https://www.legapallacanestro.com/serie-a2/wegreenit-urania-milano"
    ],
    [
      "La T Tecnica Gema Montecatini",
      "https://www.legapallacanestro.com/serie-a2/la-t-tecnica-gema-montecatini"
    ],
    [
      "CMT Orange Tools Pesaro",
      "https://www.legapallacanestro.com/serie-a2/cmt-orange-tools-pesaro"
    ],
    [
      "Lumos Pistoia Basket",
      "https://www.legapallacanestro.com/serie-a2/lumos-pistoia-basket"
    ],
    [
      "RSR Sebastiani Rieti",
      "https://www.legapallacanestro.com/serie-a2/rsr-sebastiani-rieti"
    ],
    [
      "Dole Basket Rimini",
      "https://www.legapallacanestro.com/serie-a2/dole-basket-rimini"
    ],
    [
      "Crifo Wines Ruvo di Puglia",
      "https://www.legapallacanestro.com/serie-a2/crifo-wines-ruvo-di-puglia"
    ],
    [
      "Banco di Sardegna Sassari",
      "https://www.legapallacanestro.com/serie-a2/banco-di-sardegna-sassari"
    ],
    [
      "Reale Mutua Torino",
      "https://www.legapallacanestro.com/serie-a2/reale-mutua-torino"
    ],
    [
      "Elachem Vigevano 1955",
      "https://www.legapallacanestro.com/serie-a2/elachem-vigevano-1955"
    ]
  ],
  "ProA": [
    [
      "Artland Dragons",
      "https://www.2basketballbundesliga.de/teams/kader/435/"
    ],
    [
      "BG Göttingen",
      "https://www.2basketballbundesliga.de/teams/kader/477/"
    ],
    [
      "Eisbären Bremerhaven",
      "https://www.2basketballbundesliga.de/teams/kader/439/"
    ],
    [
      "EPG Baskets Koblenz",
      "https://www.2basketballbundesliga.de/teams/kader/569/"
    ],
    [
      "ETB Miners",
      "https://www.2basketballbundesliga.de/teams/kader/444/"
    ],
    [
      "GIESSEN 46ers",
      "https://www.2basketballbundesliga.de/teams/kader/421/"
    ],
    [
      "HAKRO Merlins Crailsheim",
      "https://www.2basketballbundesliga.de/teams/kader/446/"
    ],
    [
      "Kreisbau Kirchheim Knights",
      "https://www.2basketballbundesliga.de/teams/kader/527/"
    ],
    [
      "Medikamente per Klick Bayreuth",
      "https://www.2basketballbundesliga.de/teams/kader/425/"
    ],
    [
      "MLP Academics Heidelberg",
      "https://www.2basketballbundesliga.de/teams/kader/488/"
    ],
    [
      "Nürnberg Falcons",
      "https://www.2basketballbundesliga.de/teams/kader/447/"
    ],
    [
      "OrangeAcademy",
      "https://www.2basketballbundesliga.de/teams/kader/537/"
    ],
    [
      "Paderborn Baskets",
      "https://www.2basketballbundesliga.de/teams/kader/475/"
    ],
    [
      "PS Karlsruhe LIONS",
      "https://www.2basketballbundesliga.de/teams/kader/557/"
    ],
    [
      "RheinStars Köln",
      "https://www.2basketballbundesliga.de/teams/kader/556/"
    ],
    [
      "SBB Börde Baskets ",
      "https://www.2basketballbundesliga.de/teams/kader/570/"
    ],
    [
      "VfL SparkassenStars Bochum",
      "https://www.2basketballbundesliga.de/teams/kader/436/"
    ],
    [
      "WGV Tigers Tübingen",
      "https://www.2basketballbundesliga.de/teams/kader/432/"
    ]
  ],
  "Liga Leumit": [
    [
      "Maccabi Raanana",
      "https://ibasketball.co.il/team/145-%d7%9e%d7%9b%d7%91%d7%99-%d7%a8%d7%a2%d7%a0%d7%a0%d7%94-%d7%a2%d7%99%d7%a8%d7%95%d7%a0%d7%99/"
    ],
    [
      "Elitzur Netanya",
      "https://ibasketball.co.il/team/788-%d7%90%d7%9c%d7%99%d7%a6%d7%95%d7%a8-%d7%a0%d7%aa%d7%a0%d7%99%d7%94-%d7%a2%d7%99%d7%a8%d7%95%d7%a0%d7%99/"
    ],
    [
      "Ironi Nahariya",
      "https://ibasketball.co.il/team/26-%d7%94%d7%a4%d7%95%d7%a2%d7%9c-%d7%a0%d7%94%d7%a8%d7%99%d7%94/"
    ],
    [
      "Otef Darom",
      "https://ibasketball.co.il/team/12645-%d7%9e%d7%95%d7%a2%d7%93%d7%95%d7%9f-%d7%9b%d7%93%d7%95%d7%a8%d7%a1%d7%9c-%d7%a2%d7%95%d7%98%d7%a3-%d7%93/"
    ],
    [
      "Elitzur Shomron",
      "https://ibasketball.co.il/team/4083-%d7%90%d7%9c%d7%99%d7%a6%d7%95%d7%a8-%d7%a9%d7%95%d7%9e%d7%a8%d7%95%d7%9f-%d7%97%d7%9c%d7%a4/"
    ],
    [
      "Maccabi Rehovot",
      "https://ibasketball.co.il/team/75-%d7%9e%d7%9b%d7%91%d7%99-%d7%a8%d7%97%d7%95%d7%91%d7%95%d7%aa/"
    ],
    [
      "AS Ashkelon Kiryat Gat",
      "https://ibasketball.co.il/team/3043-%d7%90-%d7%a1-%d7%90%d7%a9%d7%a7%d7%9c%d7%95%d7%9f-%d7%a7%d7%a8%d7%99%d7%aa-%d7%92%d7%aa/"
    ],
    [
      "Hapoel Haifa",
      "https://ibasketball.co.il/team/4153-%d7%94%d7%a4%d7%95%d7%a2%d7%9c-%d7%97%d7%99%d7%a4%d7%94-%d7%a0%d7%95%d7%95%d7%94-%d7%a9%d7%90%d7%a0%d7%9f/"
    ],
    [
      "Ironi Ashkelon",
      "https://ibasketball.co.il/team/920-%d7%a2%d7%99%d7%a8%d7%95%d7%a0%d7%99-%d7%90%d7%a9%d7%a7%d7%9c%d7%95%d7%9f/"
    ],
    [
      "Hapoel Hevel Modiin",
      "https://ibasketball.co.il/team/2187-%d7%94%d7%a4%d7%95%d7%a2%d7%9c-%d7%97%d7%91%d7%9c-%d7%9e%d7%95%d7%93%d7%99%d7%a2%d7%99%d7%9f-%d7%9e%d7%92%d7%94-%d7%90%d7%95%d7%a8/"
    ],
    [
      "Maccabi Petah Tikva",
      "https://ibasketball.co.il/team/42-%d7%9e%d7%9b%d7%91%d7%99-%d7%a4%d7%aa%d7%97-%d7%aa%d7%a7%d7%95%d7%95%d7%94-%d7%9e%d7%a0%d7%93%d7%9c/"
    ],
    [
      "Elitzur Yavne",
      "https://ibasketball.co.il/team/168-%d7%90%d7%9c%d7%99%d7%a6%d7%95%d7%a8-%d7%99%d7%91%d7%a0%d7%94/"
    ],
    [
      "AS Ramat Hasharon",
      "https://ibasketball.co.il/team/585-%d7%90-%d7%a1-%d7%a8%d7%9e%d7%94%d7%a9-%d7%99%d7%a8%d7%a7-%d7%94%d7%a9%d7%93%d7%94/"
    ],
    [
      "Maccabi Kiryat Motzkin",
      "https://ibasketball.co.il/team/1504-%d7%9e%d7%9b%d7%91%d7%99-%d7%a7%d7%a8%d7%99%d7%aa-%d7%9e%d7%95%d7%a6%d7%a7%d7%99%d7%9f/"
    ],
    [
      "Hapoel Migdal Haemek",
      "https://ibasketball.co.il/team/2267-%d7%94%d7%a4%d7%95%d7%a2%d7%9c-%d7%9e%d7%92%d7%93%d7%9c-%d7%94%d7%a2%d7%9e%d7%a7-%d7%99%d7%96%d7%a8%d7%a2/"
    ]
  ],
  "A2 Grecia": [
    [
      "Panionios",
      "https://pgssbc.gr/list/roster-2026-27/"
    ],
    [
      "Amyntas",
      "https://www.amyntas.gr/teams/andriko"
    ]
  ]
};
const latinHints = {
  "דאבון ברנס": "Davon Barnes",
  "חן גיא": "Chen Guy",
  "יואב ושלר": "Yoav Wechsler",
  "יהל פלג": "Yahel Peleg",
  "עמרי שלף": "Omri Shelef",
  "רון יצחק כהן": "Ron Yitzhak Cohen",
  "בריילי ליאם אלברט": "Liam Albert Briley",
  "אורי עובדיה": "Ori Ovadia",
  "אייל סולטן": "Eyal Sultan",
  "יריב עמירם": "Yariv Amiram",
  "ג'וש האולי": "Josh Hawley",
  "אלון סימונס": "Alon Simons",
  "עומרי אורלנד": "Omri Orland",
  "אפי טיומקין": "Efi Tiomkin",
  "טל פלד": "Tal Peled",
  "גייב דבו": "Gabe DeVoe",
  "יוגב אוחיון": "Yogev Ohayon",
  "יהלי ליפסיקס": "Yahli Lipsics",
  "תומר פורת": "Tomer Porat",
  "נועם וינברג": "Noam Weinberg",
  "ישמעאל ליין": "Ishmael Lane",
  "דן שרייר": "Dan Shreier",
  "ג'וש אלדריך": "Josh Aldrich",
  "עוז לביא": "Oz Lavi",
  "נווה בן שמן": "Neve Ben Shemen",
  "אמין סטיבנס": "Amin Stevens",
  "סטורם וורן": "Storm Warren",
  "ניסים תורגמן": "Nissim Turgeman",
  "עומר פולג": "Omer Peleg",
  "עמית אהרוני": "Amit Aharoni",
  "אריאל אייזיק": "Ariel Isaac",
  "בוריס בוגוסלבסקי": "Boris Boguslavsky",
  "קורן ז'ורנו": "Koren Jorno",
  "ג'סטין ג'ונסון": "Justin Johnson",
  "עידן אלבר": "Idan Alber",
  "תומר פורן": "Tomer Poran",
  "אורי נדלר": "Ori Nadler",
  "ים שפריר": "Yam Shafrir",
  "לוטן אמסלם": "Lotan Amsalem",
  "תמיר גולד": "Tamir Gold",
  "מתן שטרייט": "Matan Streit",
  "אביב קוקוטק": "Aviv Kukutak",
  "אוהד דקל": "Ohad Dekel",
  "נאור שרון": "Naor Sharon",
  "ליעד משען": "Liad Mishan",
  "נבו זומרפלד": "Nevo Sommerfeld",
  "וינס קול": "Vince Cole",
  "אמיר לאנגליי": "Amir Langley",
  "אסף כהן": "Asaf Cohen",
  "אילון ששון": "Eilon Sasson",
  "אנטוניו דיי": "Antonio Day",
  "אלון ראכלין": "Alon Rachlin",
  "ראיין טוראל": "Ryan Turell",
  "ניב פילוסוף": "Niv Filosof",
  "רום כיטכס": "Rom Kitchess",
  "עמית אדיבי": "Amit Adivi",
  "מקאי מיטשל": "Makhi Mitchell",
  "ארי עמיאל": "Ari Amiel",
  "ניב אבידן": "Niv Avidan",
  "קלארק רוזנברג": "Clark Rosenberg",
  "טמידאיו יוסוף": "Temidayo Yussuf",
  "בן אייזנהרט": "Ben Eisenhardt",
  "ניב למפרט": "Niv Lempert",
  "נתאי רוזנברג": "Nitai Rosenberg",
  "הראל דדון": "Harel Dadon",
  "דניאל גואטה": "Daniel Guetta",
  "לאמונט ווסט": "Lamont West",
  "רועי אבנרי": "Roi Avneri",
  "עומרי נחום": "Omri Nahum",
  "תומר לוינסון": "Tomer Levinson",
  "גל בייטנר": "Gal Beitner",
  "יניר בנימין": "Yanir Benjamin",
  "עדי רינסקי": "Adi Rinsky",
  "מיקה אדמס וודס": "Mika Adams Woods",
  "נדב ירוחם": "Nadav Yeruham",
  "יונתן שאקי": "Yonatan Shaki",
  "דרק ווקר": "Derrick Walker",
  "יותם וסר": "Yotam Wasser",
  "רביב פיטשון": "Raviv Pitshon",
  "עידו שבת": "Ido Shabat",
  "יונתן מור": "Jonathan Mor",
  "עמית סנקר": "Amit Senkar",
  "אלון שילר": "Alon Shiler",
  "עידו גולדשטיין": "Ido Goldstein",
  "נועם יעקובי": "Noam Yaakobi",
  "תומר כהן": "Tomer Cohen",
  "מקסים רומנוב": "Maxim Romanov",
  "שמואל מלכוב": "Shmuel Malkov",
  "עמית אלון": "Amit Alon",
  "רותם עובדיה": "Rotem Ovadia",
  "אלכס טיוס": "Alex Tyus",
  "נטע סגל": "Neta Segal",
  "איתי שניידר": "Itay Schneider",
  "מקסים פוקסמן": "Maxim Fuksman",
  "שון דליד": "Shawn Dalid",
  "בר ברקוביץ'": "Bar Berkovitz",
  "רום מיטב": "Rom Meitav",
  "גלן קוזי": "Glenn Cosey",
  "אריאל ניסים גאן": "Ariel Nissim Gan",
  "שי דותן": "Shay Dotan",
  "נעם נאור": "Noam Naor",
  "ברנדון אדווארדס": "Brandon Edwards",
  "עמית ראובן": "Amit Reuven",
  "עומר שדה": "Omer Sade",
  "אמיתי עזריאל": "Amitai Azriel",
  "קורן משה": "Koren Moshe",
  "ירין חסון": "Yarin Hasson",
  "ליאור ברמן": "Lior Berman",
  "אייזיאה אייזנדורף": "Isaiah Eisendorf",
  "בר רוטשטיין": "Bar Rothstein",
  "אוסטין טילמן": "Austin Tilghman",
  "איתי ורדי": "Itay Vardi",
  "עומאר סטנלי": "Omar Stanley",
  "תומר ברדוגו": "Tomer Bardugo",
  "איתם כהן": "Eitam Cohen",
  "מירון כץ": "Miron Katz",
  "עילאי בן חמו": "Ilay Ben Hamo",
  "עומר דרגושנסקי": "Omer Dragushansky",
  "איתן ינאי": "Eitan Yanai",
  "אביב הנקין": "Aviv Henkin",
  "ראם רחמנוב": "Reem Rachmanov",
  "יובל בן עטר": "Yuval Ben Atar",
  "דוריאון ריי אטקינס": "Dorion Ray Atkins",
  "עמית פאר": "Amit Peer",
  "גיא ארטמן": "Guy Artman",
  "גל סגל": "Gal Segal",
  "קיירי בראון": "Kyrie Brown",
  "ברנדון טאב": "Brandon Tabb",
  "יונתן אבולוף": "Yonatan Abulof",
  "שלו ז'אן": "Shalev Jean",
  "אורי הררי": "Ori Harari",
  "עמית גרצמן": "Amit Gertzman",
  "איתי ירום": "Itay Yarom",
  "אורי יאיר": "Ori Yair",
  "בר שינבוים": "Bar Sheinboim",
  "רותם לוינשטיין": "Rotem Levinstein",
  "אביב שמעוני": "Aviv Shimoni",
  "רון בן דר": "Ron Ben Dar",
  "עידו שביט": "Ido Shavit",
  "ג'ימי הול": "Jimmy Hall",
  "דמרקוס שארפ": "Demarcus Sharp",
  "עתיר טלמור": "Atir Talmor",
  "שגיב דוד": "Sagiv David",
  "גיא חמו": "Guy Hamo",
  "עידו הראל": "Ido Harel",
  "אור פורר": "Or Forer",
  "דניאל גריידי": "Daniel Grady",
  "אורי חי": "Ori Hai",
  "סי ג'יי ווקר": "CJ Walker",
  "ברנדון באומן": "Brandon Bowman",
  "נועם אקריש": "Noam Akrish",
  "אריאל עצמון": "Ariel Atzmon",
  "עילי שאול": "Ilai Shaul",
  "מייקל גרין": "Michael Green",
  "אלון דניאלי": "Alon Danieli",
  "חן כלפון": "Chen Halfon",
  "אייל ננקין": "Eyal Nankin",
  "עמית ביר כץ": "Amit Bier Katz",
  "יהלי שושן": "Yahli Shoshan",
  "קודי ריילי": "Cody Riley",
  "אופק מלכה": "Ofek Malka",
  "עידו דוידי": "Ido Davidi",
  "איתי זלכה": "Itay Zalka",
  "עומר שפר": "Omer Shefer",
  "אדם קליין": "Adam Klein",
  "טל צוויפלר": "Tal Zweifler",
  "גיא דורון": "Guy Doron",
  "ג'רמיין מארשל": "Jermaine Marshall",
  "דניאל קופרברג": "Daniel Koperberg",
  "רוי אביב": "Roy Aviv",
  "דירק וויליאמס": "Dirk Williams",
  "דניאל נג'ר": "Daniel Najar",
  "יובל שמר": "Yuval Shemer",
  "יהלי שטיינהאור": "Yahli Steinhauer",
  "יובל זולברג": "Yuval Zolberg",
  "אלכס צוברביץ'": "Alex Chubrevich",
  "ניק הורוביץ": "Nick Horowitz",
  "אורי זיו כהן": "Ori Ziv Cohen",
  "עידו רוימי": "Ido Ruimi",
  "יובל כוכבי": "Yuval Kochavi",
  "בן אלטשולר": "Ben Altshuler",
  "כרם משעור": "Karam Mashour",
  "קייל דיסטיו רידלי": "Kyle Distio Ridley",
  "גל שטרנברג": "Gal Sternberg",
  "אוקאנו קינגסלי": "Kingsley Okano",
  "רועי שרון": "Roi Sharon",
  "נועם לוגשי": "Noam Lugashi",
  "בן אונצ'ה": "Ben Onche",
  "עילאי חיון": "Ilay Hayon",
  "מתן חכמו": "Matan Hachamo",
  "אופיר גולדשטיין": "Ofir Goldstein",
  "ΣΚΟΡΔΟΣ ΑΓΓΕΛΟΣ": "Angelos Skordos",
  "MANOJLOVIC NEMANJA": "Nemanja Manojlovic",
  "ΜΕΜΗΣ ΑΛΕΞΑΝΔΡΟΣ": "Alexandros Memis",
  "ΖΟΥΠΑΣ ΑΓΓΕΛΟΣ": "Angelos Zoupas",
  "ΓΚΙΚΑΣ ΝΙΚΟΛΑΟΣ": "Nikolaos Gkikas",
  "ΝΤΟΥΖΙΔΗΣ ΑΘΑΝΑΣΙΟΣ": "Athanasios Ntouzidis",
  "ΠΑΠΑΔΗΜΗΤΡΙΟΥ ΚΩΝΣΤΑΝΤΙΝΟΣ": "Konstantinos Papadimitriou",
  "ΙΩΑΝΝΟΥ ΔΗΜΗΤΡΗΣ": "Dimitris Ioannou",
  "ΚΟΡΚΟΝΤΖΕΛΟΣ ΚΩΝΣΤΑΝΤΙΝΟΣ": "Konstantinos Korkontzelos",
  "ΔΑΜΙΑΝΟΣ ΑΓΓΕΛΟΣ": "Angelos Damianos",
  "ΚΑΡΔΑΣΗΣ ΠΑΝΑΓΙΩΤΗΣ": "Panagiotis Kardasis",
  "ΜΑΤΖΟΥΡΟΣ ΝΙΚΟΛΑΟΣ": "Nikolaos Matzouros",
  "ΚΟΥΖΑΠΑΣ ΚΩΝΣΤΑΝΤΙΝΟΣ": "Konstantinos Kouzapas",
  "ΚΑΡΑΜΗΤΣΟΣ ΔΗΜΗΤΡΗΣ": "Dimitris Karamitsos",
  "TEMPLE BRENDAN": "Brendan Temple"
};
// Plantillas 2026-27. Solo se consulta esta lista de páginas oficiales.
function clubPortraits(league,team,url,html){
  const out=[];
  const clean=s=>stripTags(s).replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>String.fromCodePoint(parseInt(n.replace(/^x/i,''),/^x/i.test(n)?16:10))).replace(/&(?:apos|#39);/g,"'");
  function add(raw,src,alias){
    if(!src||!raw||BAD_PHOTO_RE.test(src))return;
    const name=clean(raw).replace(/\s*\*+$/,'');
    if(!name)return;
    const photo=new URL(src.replace(/^http:/,'https:'),url);
    if(photo.protocol!=='https:')return;
    out.push({name,photo:photo.href,team,source:league,...(alias&&alias!==name?{altNames:[alias]}:{})});
  }
  if(league==='ProA'){
    const squad=html.split(/>Team<\/h6>/i)[1]?.split(/<h6/i)[0]||'';
    for(const row of squad.split(/<\/tr>/i)){
      const photo=row.match(/src=['"](https:\/\/api\.2basketballbundesliga\.de\/pics2\/[^'"]+\/pt\/\d+)/)?.[1];
      const names=[...row.matchAll(/<a [^>]*href=['"]\/teams\/kader\/spieler\/\d+['"][^>]*>(.*?)<\/a>/gs)].map(m=>clean(m[1]));
      if(names.length>=2)add(names.slice(0,2).join(' '),photo);
    }
  }else if(league==='Serie A2'){
    const photos=new Map([...html.matchAll(/src="(https?:\/\/lnp\.webpont\.com\/team\/images\/player\/[^"/]+\/([\w-]+)\.\w+)"/g)].map(m=>[m[2],m[1]]));
    for(const m of html.matchAll(/href="\/giocatore\/wp\/([\w-]+)">([^<]+)</g))add(m[2],photos.get(m[1]));
  }else if(league==='Liga Leumit'){
    for(const m of html.matchAll(/<a class="player data-item male"[^>]*>\s*(<img[^>]*>)\s*([^<]+)<br/g)){
      const a=parseAttrs(m[1]),src=a['data-src']||a.src;
      if(src?.includes('/wp-content/uploads/'))add(m[2],src,latinHints[clean(m[2])]);
    }
   }else if(team==='Final Spor'){
    for(const m of html.matchAll(/data-name="([^"]+)"\s+data-role="[^"]+ cm [^"]+"\s+data-image="(\/media\/team\/[^"]+)"/g))add(m[1],m[2]);
  }else if(league==='TBL'){
    for(const card of html.split('class="player-card"').slice(1)){
      const f=card.match(/class="first-name">([^<]+)/),l=card.match(/class="last-name">([^<]+)/);
      if(f&&l)add(f[1]+' '+l[1],card.match(/url\(['"]?(\/uploads\/images\/players\/[\w.-]+)/)?.[1]);
    }
  }else if(team==='Panionios'){
    for(const m of html.matchAll(/href="https:\/\/pgssbc.gr\/player\/([\w-]+)\/">\s*<span class="player-photo">(<img[^>]*>)<\/span>([^<]+)/g))add(m[3],parseAttrs(m[2]).src,m[1].replace(/-/g,' '));
  }else for(const tag of html.match(/<img\b[^>]+>/gi)||[]){
    const a=parseAttrs(tag);
    if(team==='Tofaş'&&a.src?.startsWith('images/sporcular/'))add(a.alt,a.src);
    if(team==='Amyntas' &&a.class==='roster-item__photo')add(a.alt,a.src,latinHints[clean(a.alt)]);
    if(team==='Anadolu Efes'&&a.src?.includes('/teamplayer/'))add(a.alt,a.src);
    if(team==='Galatasaray'&&a.src?.includes('/profiles/')&&/^#\d+\s*-/.test(a.alt))add(a.alt.replace(/^#\d+\s*-/,''),a.src);
  }
  return [...new Map(out.map(p=>[p.name+"|"+p.photo,p])).values()];
}

async function fetchClubPortraits(league){
  const pages=clubPages[league], groups=[], deadline=Date.now()+19000;
  let next=0;
  async function worker(){
    while(next<pages.length&&Date.now()<deadline){
      const i=next++,[team,url]=pages[i];
      try{groups[i]=clubPortraits(league,team,url,await fetchText(url,Math.min(8000,Math.max(1,deadline-Date.now()))))}
      catch{groups[i]=[]}
    }
  }
  await Promise.all(Array.from({length:Math.min(5,pages.length)},worker));
  const owners=new Map(),rows=groups.flat();
  for(const p of rows){
    if(!owners.has(p.photo))owners.set(p.photo,new Set());
    owners.get(p.photo).add(p.name);
  }
  const result=rows.filter(p=>owners.get(p.photo).size===1);
  const count=new Set(result.map(p=>p.team)).size;
  if(count<pages.length)result.note='Plantillas con fotos obtenidas: '+count+' de '+pages.length;
  return result;
}

function fetchLeague(league, team, season, opts = {}) {
  if(Object.hasOwn(clubPages,league))return fetchClubPortraits(league);
  if(league==='LNB Pro B')return fetchLnbLeague(season,{...opts,cid:process.env.LNB_PRO_B_CID||'318'}).then(rows=>{
    for(const p of rows)p.source=league;
    return rows;
  });

  if (league === 'EuroLeague') return fetchEuroleagueFamily('E', season);
  if (league === 'EuroCup') return fetchEuroleagueFamily('U', season);
  if (league === 'ACB') return fetchAcbTeam(team);
  if (league === 'GBL') return fetchEsakeTeam(team);
  if (league === 'Primera FEB') return fetchFebTeam(team, season);
  if (Object.hasOwn(PHOTO_DIRS,league)) return fetchDirectory(league,season);
  if (league === 'ABA League') return fetchAbaLeague(season);
  if (league === 'LBA') return fetchLbaLeague(season);
  if (league === 'BCL') return fetchBclLeague(season, opts);
  if (league === 'Winner League') return fetchWinnerLeague(season, opts);
  if (league === 'FIBA Europe Cup') return fetchFibaEuropeCup(season, opts);
  if (league === 'LNB Pro A') return fetchLnbLeague(season, opts);
  return fetchGenericLeague(league);
}

// ── Comprobación de todas las webs: /api/player-headshots?league=health ──
// Prueba cada fuente desde el servidor (que sí puede llegar a esas webs) y dice si responde,
// cuántos jugadores con foto saca y si la primera imagen se descarga.
const HEALTH_SAMPLE_TEAM = { ACB: 'Real Madrid', GBL: 'Aris', 'Primera FEB': 'Estudiantes' };

async function checkOne(league, season) {
  const t0 = Date.now();
  const res = { league, ok: false, count: 0, ms: 0 };
  if (Object.hasOwn(DISABLED,league)) { res.disabled = DISABLED[league]; return res; }
  try {
    // Cada liga tiene su propio límite: una lenta no puede llevarse por delante la respuesta de todas (la función entera
    // tiene 30 s y, si se pasa, no llega ninguna comprobación)
    const limit = Math.min(20500, Number(process.env.PH_BUDGET_MS) || 20500);
    let timer;
    const list = await Promise.race([
      fetchLeague(league, HEALTH_SAMPLE_TEAM[league] || '', season, { diag: false }),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`Tiempo agotado (${Math.round(limit / 1000)} s): la web tarda demasiado en responder`)), limit); })
    ]).finally(() => clearTimeout(timer));
    res.count = list.length;
    res.ms = Date.now() - t0;
    res.sample = list.slice(0, 2).map(p => p.name);
    res.samplePhoto = list[0] && list[0].photo;
    if (!list.length) {
      res.warning = 'La web responde pero no se ha podido extraer ningún jugador con foto' + (list.stats ? ` (${list.stats.players} jugadores sin foto en el HTML)` : '');
      if (list.debugHtml) res.htmlSample = list.debugHtml;
      return res;
    }
    try {
      const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 6000);
      if (!/^https:\/\//i.test(list[0].photo)) throw new Error("URL de imagen inválida");
      const r = await fetch(list[0].photo, { method: 'GET', signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BasketRadarBot/1.0)' } });
      clearTimeout(tm);
      res.photoOk = r.ok && /^image\//i.test(r.headers.get('content-type') || '');
    } catch (_) { res.photoOk = false; }
    res.ok = res.photoOk;
    if (!res.ok) res.warning = list.length + " candidatos, pero falló la foto de muestra";
    if (list.stats) res.stats = list.stats;
    if (list.note) { res.note = list.note; if (list.debugHtml) res.htmlSample = list.debugHtml; }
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
  if (Object.hasOwn(DISABLED,league)) { res.setHeader('Cache-Control', 'no-store'); return res.status(200).json({ players: [], disabled: DISABLED[league] }); }
  const perTeam = league === 'ACB' || league === 'GBL' || league === 'Primera FEB';
  const cid = String(req.query.cid || '').replace(/[^0-9,]/g, '').slice(0, 20);
  const cacheKey = `${league}|${perTeam ? norm(team) : '*'}|${season}${cid ? '|' + cid : ''}`;
  const cached = CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return res.status(200).json({ players: cached.players, ...(cached.teams ? { teams: cached.teams } : {}), cached: true, ...(debug ? { count: cached.players.length } : {}) });
  }

  try {
    const players = await fetchLeague(league, team, season, { diag: debug, cid });

    // Solo se cachean resultados con datos: un fallo puntual no se queda 1 hora
    if (players.length && !players.note) CACHE.set(cacheKey, { ts: Date.now(), players, teams: players.teams });
    const body = { players };
    // Solo se cachea en el CDN un resultado con datos y sin avisos: un fallo o un resultado parcial no se queda horas
    if (!players.length || players.note) res.setHeader('Cache-Control', 'no-store');
    if (!players.length) body.warning = perTeam && !team
      ? `${league} necesita el parámetro team`
      : `No se han podido extraer jugadores de ${league}${team ? ' (' + team + ')' : ''}`;
    if (players.stats) body.stats = players.stats;
    if (players.teams) body.teams = players.teams;   // LNB: escudos oficiales por equipo
    if (players.note) body.note = players.note;
    if (debug) { body.count = players.length; body.sample = players.slice(0, 3); if (players.debugHtml) body.htmlSample = players.debugHtml; }
    return res.status(200).json(body);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ players: [], warning: err.message });
  }
}
