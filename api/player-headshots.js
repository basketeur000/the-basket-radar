// api/player-headshots.js
// Endpoint serverless (Vercel / Netlify / Node) sin dependencias externas

const CACHE = new Map();
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hora

function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function flipLastFirst(name) {
  if (!name || !name.includes(',')) return name.trim();
  const [last, first] = name.split(',').map(x => x.trim());
  return `${first} ${last}`.trim();
}

function absUrl(base, href) {
  if (!href) return '';
  try { return new URL(href, base).toString(); } catch { return ''; }
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; BasketRadarBot/1.0)',
      'Accept': 'text/html,application/json;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
    }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
  return res.text();
}

// ── 1. EUROLEAGUE & EUROCUP (euroleaguebasketball.net / api-live.euroleague.net) ──
async function fetchEuroleagueFamily(compCode, seasonStartYear) {
  const seasons = [`${compCode}${seasonStartYear}`, `${compCode}${seasonStartYear - 1}`];
  for (const sc of seasons) {
    try {
      const url = `https://api-live.euroleague.net/v2/competitions/${compCode}/seasons/${sc}/people`;
      const raw = await fetchText(url);
      const json = JSON.parse(raw);
      const items = Array.isArray(json) ? json : (json.data || json.people || []);
      if (!items.length) continue;

      return items
        .map(item => {
          const p = item.person || item;
          const imgs = item.images || p.images || {};
          const headshot = imgs.headshot || p.headshot || imgs.profile || '';
          const club = item.club || p.club || {};
          return {
            name: flipLastFirst(p.name || `${p.firstName || ''} ${p.lastName || ''}`),
            team: club.name || club.tvCode || '',
            photo: headshot,
            source: compCode === 'E' ? 'EuroLeague' : 'EuroCup'
          };
        })
        .filter(x => x.name && x.photo && !x.photo.includes('default'));
    } catch (_) {}
  }
  return [];
}

// ── 2. ACB (acb.com) ──
const ACB_TEAM_SLUGS = {
  'real madrid': 'real-madrid',
  'fc barcelona': 'barca',
  'barca': 'barca',
  'baskonia': 'baskonia',
  'valencia basket': 'valencia-basket',
  'unicaja': 'unicaja',
  'unicaja malaga': 'unicaja',
  'la laguna tenerife': 'la-laguna-tenerife',
  'lenovo tenerife': 'la-laguna-tenerife',
  'cb canarias': 'la-laguna-tenerife',
  'joventut badalona': 'joventut-badalona',
  'dreamland gran canaria': 'dreamland-gran-canaria',
  'gran canaria': 'dreamland-gran-canaria',
  'ucam murcia': 'ucam-murcia',
  'baxi manresa': 'baxi-manresa',
  'casademont zaragoza': 'casademont-zaragoza',
  'surne bilbao basket': 'surne-bilbao-basket',
  'bilbao basket': 'surne-bilbao-basket',
  'rio breogan': 'rio-breogan',
  'moraBanc andorra': 'morabanc-andorra',
  'morabanc andorra': 'morabanc-andorra',
  'basquet girona': 'basquet-girona',
  'coviran granada': 'coviran-granada',
  'leyma coruna': 'leyma-coruna',
  'hiopos lleida': 'hiopos-lleida'
};

async function fetchAcbTeam(teamName) {
  const indexHtml = await fetchText('https://www.acb.com/club/index');
  const clubLinks = [...indexHtml.matchAll(/href="(\/club\/plantilla\/id\/\d+)"[^>]*>([\s\S]*?)<\/a>/gi)];
  const target = norm(teamName);
  const slugHint = ACB_TEAM_SLUGS[target] || target;

  let plantillaPath = '';
  for (const m of clubLinks) {
    const label = norm(m[2].replace(/<[^>]+>/g, ' '));
    if (label && (label.includes(target) || target.includes(label) || label.includes(slugHint.replace(/-/g, ' ')))) {
      plantillaPath = m[1];
      break;
    }
  }
  if (!plantillaPath) return [];

  const html = await fetchText(`https://www.acb.com${plantillaPath}`);
  const results = [];
  // Cada tarjeta de jugador en acb.com contiene <a href="/jugador/ver/..."> y <img src="https://static.acb.com/img/...">
  const cards = html.split(/class="[^"]*(?:jugador|ficha_jugador|caja_jugador)[^"]*"/i).slice(1);
  for (const block of cards) {
    const nameMatch = block.match(/href="\/jugador\/ver\/[^"]+"[^>]*>([\s\S]*?)<\/a>/i);
    const imgMatch = block.match(/<img[^>]+(?:data-src|src)="(https:\/\/static\.acb\.com\/img\/[^"]+\.(?:png|jpg|jpeg|webp)[^"]*)"/i);
    if (!nameMatch || !imgMatch) continue;
    const name = flipLastFirst(nameMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    const photo = imgMatch[1];
    if (name && photo && !photo.includes('silueta') && !photo.includes('default')) {
      results.push({ name, team: teamName, photo, source: 'ACB' });
    }
  }
  return results;
}

// ── 3. GBL GRECIA (esake.gr) ──
const ESAKE_TEAM_IDS = {
  'olympiacos': '00000001',
  'panathinaikos': '00000002',
  'panionios': '00000003',
  'paok': '00000004',
  'aris': '00000005',
  'promitheas': '00000006',
  'promitheas patras': '00000006',
  'peristeri': '00000007',
  'kolossos': '00000008',
  'kolossos rodou': '00000008',
  'lavrio': '00000009',
  'aek': '00000010',
  'aek athens': '00000010',
  'karditsa': '00000011',
  'maroussi': '00000012'
};

async function fetchEsakeTeam(teamName) {
  const key = norm(teamName);
  let idteam = Object.entries(ESAKE_TEAM_IDS).find(([k]) => key.includes(k) || k.includes(key))?.[1];

  // Si el equipo no está en el mapa fijo, lo buscamos en el selector de EsaketeamView
  if (!idteam) {
    const hub = await fetchText('https://www.esake.gr/en/action/EsaketeamView?idteam=00000001&mode=1');
    const opts = [...hub.matchAll(/idteam=(\d+)[^>]*>([^<]+)</gi)];
    const hit = opts.find(o => norm(o[2]).includes(key) || key.includes(norm(o[2])));
    if (hit) idteam = hit[1];
  }
  if (!idteam) return [];

  const url = `https://www.esake.gr/en/action/EsaketeamView?idteam=${idteam}&mode=1`;
  const html = await fetchText(url);
  const results = [];
  const blocks = html.split(/EsakeplayerView/i).slice(1);
  for (const b of blocks) {
    const imgMatch = b.match(/<img[^>]+src="([^"]+\.(?:png|jpg|jpeg|webp)[^"]*)"/i);
    const nameMatch = b.match(/>([A-Z][A-Za-z'\-\s]{3,40})<\/a>/);
    if (!imgMatch || !nameMatch) continue;
    const rawName = nameMatch[1].trim();
    // ESAKE suele poner "APELLIDO NOMBRE" en mayúsculas -> invertimos a "Nombre Apellido"
    const parts = rawName.split(/\s+/);
    const formatted = parts.length >= 2
      ? [...parts.slice(1), parts[0]].map(w => w[0] + w.slice(1).toLowerCase()).join(' ')
      : rawName;
    const photo = absUrl('https://www.esake.gr', imgMatch[1]);
    if (photo && !photo.includes('noimage') && !photo.includes('logo')) {
      results.push({ name: formatted, altName: rawName, team: teamName, photo, source: 'GBL (ESAKE)' });
    }
  }
  return results;
}

// ── 4. LBA ITALIA (legabasket.it) ──
async function fetchLbaPlayers() {
  const html = await fetchText('https://www.legabasket.it/protagonisti/giocatori');
  const results = [];
  const rows = [...html.matchAll(/<img[^>]+src="([^"]+)"[^>]*alt="([^"]+)"/gi)];
  for (const m of rows) {
    const photo = absUrl('https://www.legabasket.it', m[1]);
    const name = m[2].replace(/\s*avatar\s*/i, '').trim();
    if (name && photo && !photo.includes('placeholder') && !photo.includes('logo')) {
      results.push({ name, photo, source: 'LBA' });
    }
  }
  return results;
}

// ── 5. EXTRACTOR GENÉRICO PARA OTRAS LIGAS OFICIALES (BCL, ABA, LNB, BBL, LKL, Winner) ──
const GENERIC_LEAGUE_URLS = {
  'BCL': 'https://www.championsleague.basketball/en/players',
  'ABA League': 'https://www.aba-liga.com/players/',
  'LNB Pro A': 'https://www.lnb.fr/pro-a/joueurs',
  'BBL': 'https://www.easycredit-bbl.de/spieler',
  'LKL': 'https://www.lkl.lt/zaidejai',
  'Winner League': 'https://basket.co.il/players.asp?lang=en'
};

async function fetchGenericLeague(league) {
  const url = GENERIC_LEAGUE_URLS[league];
  if (!url) return [];
  const html = await fetchText(url);
  const results = [];
  const matches = [...html.matchAll(/<img[^>]+(?:data-src|src)="([^"]+\.(?:png|jpg|jpeg|webp)[^"]*)"[^>]*alt="([^"]{3,45})"/gi)];
  for (const m of matches) {
    const photo = absUrl(url, m[1]);
    const name = flipLastFirst(m[2].trim());
    if (name && photo && !/logo|banner|sponsor|icon|placeholder|default/i.test(photo)) {
      results.push({ name, photo, source: league });
    }
  }
  return results;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const league = String(req.query.league || '').trim();
  const team = String(req.query.team || '').trim();
  const season = parseInt(req.query.season || new Date().getFullYear(), 10);

  if (!league) return res.status(400).json({ error: 'Falta parámetro league' });

  const cacheKey = `${league}|${team.toLowerCase()}|${season}`;
  const cached = CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return res.status(200).json({ players: cached.players, cached: true });
  }

  try {
    let players = [];
    if (league === 'EuroLeague') players = await fetchEuroleagueFamily('E', season);
    else if (league === 'EuroCup') players = await fetchEuroleagueFamily('U', season);
    else if (league === 'ACB') players = await fetchAcbTeam(team);
    else if (league === 'GBL') players = await fetchEsakeTeam(team);
    else if (league === 'LBA') players = await fetchLbaPlayers();
    else players = await fetchGenericLeague(league);

    CACHE.set(cacheKey, { ts: Date.now(), players });
    return res.status(200).json({ players });
  } catch (err) {
    return res.status(200).json({ players: [], warning: err.message });
  }
}