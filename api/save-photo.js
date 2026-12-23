// api/save-photo.js
// Guarda una COPIA de las fotos de los jugadores en tu repositorio de GitHub, para que no se pierdan si la web de
// origen cambia o quita la imagen. Sin dependencias externas (Vercel / Node ≥ 18).
//
//   GET  /api/save-photo                       -> { configured, missing, base }   (estado de la configuración)
//   POST /api/save-photo   { items: [ { key, url } ] }   (url: http(s) o data:image/...;base64,...)
//        Cabecera:  Authorization: Bearer <ID token de Firebase del admin>
//        -> { results: [ { key, ok, url, error } ], commit }
//
// Cada tanda se guarda en UN SOLO commit (API de Git de GitHub), en  <PHOTOS_DIR>/<jugador>-<hash>.<ext>.
// La URL devuelta es permanente (raw.githubusercontent.com) y lleva ?v=<hash del contenido> para que, si la foto se
// cambia, el navegador no enseñe la antigua desde su caché.
//
// VARIABLES DE ENTORNO (Vercel → Settings → Environment Variables):
//   GITHUB_TOKEN     (obligatoria) token con permiso de escritura en "Contents" de ese repositorio
//   GITHUB_REPO      (obligatoria) "usuario/repositorio"
//   GITHUB_BRANCH    (opcional, "main")
//   PHOTOS_DIR       (opcional, "fotos")
//   LOGOS_DIR        (opcional, "logos") carpeta de los escudos (POST con kind: "logo", items: [ { key, name, url } ])
//   LOGOS_BASE_URL   (opcional) como PHOTOS_BASE_URL, pero para los escudos
//   PHOTOS_BASE_URL  (opcional) si el repositorio es privado: dónde se sirven las fotos (p. ej. https://tu-web.vercel.app/fotos)
//
// IMPORTANTE: raw.githubusercontent.com solo sirve repositorios PÚBLICOS (en uno privado da 404 hasta a tu propia web), y
// GitHub no permite hacer pública solo una carpeta. Lo recomendable es un repositorio APARTE y público solo para las
// fotos (p. ej. tuusuario/tracker-fichajes-fotos) y dejar privado el del código: GITHUB_REPO apunta al de las fotos.
// Quién es administrador lo deciden las reglas de Firestore (ver verifyAdmin más abajo): aquí no hay correos ni claves.
import { createHash } from 'crypto';

// ── Comprobación de administrador (sin correos ni claves en el código) ──────────────────────────────────────────
// Se le pregunta a Firestore, con el token de sesión del propio usuario, si puede leer un documento que las reglas de
// seguridad reservan SOLO a los administradores (apremiumUsers/admin_probe): así la única fuente de verdad de quién es
// admin son las reglas de Firestore.
//   · 200 / 404 → las reglas permiten leer (404 = el documento no existe, pero el acceso está permitido) → es admin
//   · 403 → las reglas lo deniegan → no es admin   ·   401 → token no válido o caducado
// Variable de entorno opcional: FIREBASE_PROJECT_ID (por defecto el de la app; el id de un proyecto no es un secreto).
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'mercado-euroliga';
async function verifyAdmin(req) {
  const h = (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  const idToken = String(h).replace(/^Bearer\s+/i, '').trim();
  if (!idToken) return { ok: false, status: 401, error: 'Falta iniciar sesión como admin' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/(default)/documents/apremiumUsers/admin_probe`, {
      headers: { Authorization: `Bearer ${idToken}` }, signal: ctrl.signal
    });
    if (r.status === 200 || r.status === 404) return { ok: true };
    if (r.status === 401) return { ok: false, status: 401, error: 'Sesión no válida o caducada: vuelve a iniciar sesión' };
    if (r.status === 403) return { ok: false, status: 403, error: 'Esta cuenta no es de administrador' };
    return { ok: false, status: 502, error: `No se pudo comprobar la sesión (Firestore respondió ${r.status})` };
  } catch (e) {
    return { ok: false, status: 502, error: 'No se pudo comprobar la sesión: ' + (e.name === 'AbortError' ? 'tiempo agotado' : e.message) };
  } finally { clearTimeout(timer); }
}

const MAX_ITEMS = 20;
const MAX_IMAGE_BYTES = 2.5 * 1024 * 1024;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function config() {
  const token = process.env.GITHUB_TOKEN || '';
  const repo = (process.env.GITHUB_REPO || '').trim();
  const branch = (process.env.GITHUB_BRANCH || 'main').trim();
  const dir = (process.env.PHOTOS_DIR || 'fotos').replace(/^\/+|\/+$/g, '');
  const baseOverride = (process.env.PHOTOS_BASE_URL || '').trim().replace(/\/+$/, '');
  const missing = [];
  if (!token) missing.push('GITHUB_TOKEN');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) missing.push('GITHUB_REPO');
  const base = baseOverride || (repo ? `https://raw.githubusercontent.com/${repo}/${branch}/${dir}` : '');
  const logosDir = (process.env.LOGOS_DIR || 'logos').replace(/^\/+|\/+$/g, '');
  const logosOverride = (process.env.LOGOS_BASE_URL || (baseOverride ? baseOverride.replace(/\/[^/]*$/, '/' + logosDir) : '')).trim().replace(/\/+$/, '');
  const logosBase = logosOverride || (repo ? `https://raw.githubusercontent.com/${repo}/${branch}/${logosDir}` : '');
  return { token, repo, branch, dir, baseOverride, base, logosDir, logosOverride, logosBase, missing };
}

// ── imágenes ──────────────────────────────────────────────────────────────
function sniffExt(b) {
  if (b.length < 12) return '';
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'jpg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'png';
  if (b.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (b.toString('latin1', 4, 8) === 'ftyp' && /^avi[fs]$/.test(b.toString('latin1', 8, 12))) return 'avif';
  return '';   // HTML de error, SVG, etc.: no se guarda
}
// Muchos escudos son SVG. Solo se admiten sin código dentro (sin <script> ni atributos on...=)
function isSafeSvg(b) {
  const t = b.toString('utf8').replace(/^\uFEFF/, '').trimStart();
  return /^(<\?xml|<!--|<!DOCTYPE svg|<svg)/i.test(t) && /<svg[\s>]/i.test(t) && !/<script|<foreignObject|\son[a-z]+\s*=|javascript:/i.test(t);
}
const isPrivateHost = h => /^(localhost|.*\.local|.*\.internal)$/i.test(h) || /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^\[?(::1|fc|fd|fe80)/i.test(h);

// Las imágenes originales de FIBA pesan varios MB (miles de píxeles): se pide una versión de 600 px en jpg
function shrinkIfFiba(u) {
  if (u.hostname !== 'assets.fiba.basketball' || !u.pathname.includes('/image/upload/') || /\/upload\/[^/]*\b(?:w_\d+|c_limit)/.test(u.pathname)) return u.href;
  const c = new URL(u.href);
  c.pathname = c.pathname.replace('/image/upload/', '/image/upload/c_limit,w_600/').replace('/f_auto/', '/f_jpg/');
  return c.href;
}

async function downloadImage(raw) {
  const text = String(raw || '').trim();
  if (text.startsWith('data:')) {
    const m = text.match(/^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!m) throw new Error('imagen en data: no válida');
    const buf = Buffer.from(m[1].replace(/\s/g, ''), 'base64');
    if (buf.length > MAX_IMAGE_BYTES) throw new Error('imagen demasiado grande');
    return buf;
  }
  let u;
  try { u = new URL(text); } catch (_) { throw new Error('URL no válida'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('solo se admiten enlaces http(s)');
  if (isPrivateHost(u.hostname)) throw new Error('dirección no permitida');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(shrinkIfFiba(u), {
      signal: ctrl.signal, redirect: 'follow',
      headers: { 'User-Agent': UA, 'Accept': 'image/webp,image/jpeg,image/png,image/*;q=0.8', 'Referer': u.origin + '/' }
    });
    if (!res.ok) throw new Error('la web de origen responde HTTP ' + res.status);
    if (Number(res.headers.get('content-length') || 0) > MAX_IMAGE_BYTES * 4) throw new Error('imagen demasiado grande');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_IMAGE_BYTES) throw new Error(`imagen demasiado grande (${Math.round(buf.length / 1024)} KB)`);
    return buf;
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'tiempo agotado descargando la imagen' : e.message);
  } finally { clearTimeout(timer); }
}

function slugOf(key) {
  return String(key).replace(/[đĐ]/g, 'd').replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'jugador';
}
const fileOf = (key, ext) => `${slugOf(key)}-${createHash('sha1').update(String(key)).digest('hex').slice(0, 6)}.${ext}`;

// ── GitHub (API de Git: un solo commit por tanda) ──────────────────────────
async function gh(cfg, path, method, body) {
  const r = await fetch(`https://api.github.com/repos/${cfg.repo}${path}`, {
    method,
    headers: { 'Authorization': `Bearer ${cfg.token}`, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'tracker-fichajes-photos', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch (_) {}
  if (!r.ok) {
    const e = new Error(`GitHub ${r.status}: ${(j && j.message) || txt.slice(0, 140)}`);
    e.status = r.status;
    throw e;
  }
  return j;
}

// Un repositorio recién creado y vacío no tiene rama y GitHub rechaza los commits: se crea con un README (la API de
// contenidos hace el primer commit). Si la rama sigue sin existir (p. ej. el repositorio usa "master"), error claro.
async function ensureBranch(cfg) {
  try { await gh(cfg, `/git/ref/heads/${cfg.branch}`, 'GET'); return; }
  catch (e) {
    if (e.status !== 404 && e.status !== 409) throw e;
    try {
      await gh(cfg, '/contents/README.md', 'PUT', {
        message: 'Inicializar repositorio de fotos' + (cfg.baseOverride ? '' : ' [skip ci]'),
        content: Buffer.from('# Fotos de jugadores\n\nCopias de las fotos de la app. Se guardan automáticamente.\n').toString('base64')
      });
    } catch (e2) {
      throw new Error(`GitHub: la rama "${cfg.branch}" no existe en ${cfg.repo} y no he podido crearla (${e2.message}). Crea el repositorio con un archivo README o revisa GITHUB_BRANCH.`);
    }
  }
}

async function commitFiles(cfg, files, message) {
  await ensureBranch(cfg);
  const blobs = await Promise.all(files.map(f => gh(cfg, '/git/blobs', 'POST', { content: f.buf.toString('base64'), encoding: 'base64' })));
  for (let attempt = 0; attempt < 4; attempt++) {
    const ref = await gh(cfg, `/git/ref/heads/${cfg.branch}`, 'GET');
    const parent = ref.object.sha;
    const parentCommit = await gh(cfg, `/git/commits/${parent}`, 'GET');
    const tree = await gh(cfg, '/git/trees', 'POST', {
      base_tree: parentCommit.tree.sha,
      tree: files.map((f, i) => ({ path: f.path, mode: '100644', type: 'blob', sha: blobs[i].sha }))
    });
    const commit = await gh(cfg, '/git/commits', 'POST', { message, tree: tree.sha, parents: [parent] });
    try {
      await gh(cfg, `/git/refs/heads/${cfg.branch}`, 'PATCH', { sha: commit.sha, force: false });
      return commit.sha;
    } catch (e) {
      // Otro commit se coló entre medias (no es avance rápido): se vuelve a leer la rama y se reintenta
      if (e.status === 422 && attempt < 3) { await sleep(400 * (attempt + 1)); continue; }
      throw e;
    }
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const cfg = config();
  if (req.method === 'GET') return res.status(200).json({ configured: cfg.missing.length === 0, missing: cfg.missing, base: cfg.base, logosBase: cfg.logosBase, repo: cfg.repo });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  const auth = await verifyAdmin(req);
  if (!auth.ok) return res.status(401).json({ error: auth.error });
  if (cfg.missing.length) return res.status(500).json({ error: 'Falta configurar en Vercel: ' + cfg.missing.join(', ') });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (_) { body = null; } }
  const raw = body && Array.isArray(body.items) ? body.items : null;
  if (!raw || !raw.length) return res.status(400).json({ error: 'Faltan fotos que guardar' });
  if (raw.length > MAX_ITEMS) return res.status(400).json({ error: `Máximo ${MAX_ITEMS} fotos por petición` });

  const isLogo = body.kind === 'logo';

  // Un jugador solo una vez por tanda (si se repite, gana la última)
  const byKey = new Map();
  raw.forEach(it => { if (it && typeof it.key === 'string' && it.key.trim() && typeof it.url === 'string') byKey.set(it.key.trim().slice(0, 120), it.url); });
  const names = new Map(raw.filter(it => it && typeof it.key === 'string').map(it => [it.key.trim().slice(0, 120), String(it.name || '')]));

  const prepared = await Promise.all([...byKey].map(async ([key, url]) => {
    try {
      const buf = await downloadImage(url);
      const ext = sniffExt(buf) || (isLogo && isSafeSvg(buf) ? 'svg' : '');
      if (!ext) throw new Error('el archivo descargado no es una imagen (jpg, png, webp, gif o avif)');
      const v = createHash('sha1').update(buf).digest('hex').slice(0, 7);
      if (isLogo) {
        // El nombre lleva la huella del CONTENIDO: un escudo nuevo nunca pisa el antiguo del mismo equipo
        const file = `${slugOf(names.get(key) || 'equipo')}-${v}.${ext}`;
        return { key, buf, ext, path: `${cfg.logosDir}/${file}`, url: `${cfg.logosBase}/${file}` };
      }
      const file = fileOf(key, ext);
      return { key, buf, path: `${cfg.dir}/${file}`, url: `${cfg.base}/${file}?v=${v}` };
    } catch (e) { return { key, error: e.message }; }
  }));

  const files = [...new Map(prepared.filter(p => p.buf).map(p => [p.path, p])).values()];   // sin rutas repetidas en el commit
  let commit = null, commitError = '';
  if (files.length) {
    try {
      commit = await commitFiles(cfg, files, `${isLogo ? 'Escudos de equipos' : 'Fotos de jugadores'}: ${files.length}${cfg.baseOverride ? '' : ' [skip ci]'}`);
    } catch (e) { commitError = e.message; }
  }
  const results = prepared.map(p => {
    if (p.error) return { key: p.key, ok: false, error: p.error };
    if (commitError) return { key: p.key, ok: false, error: commitError };
    // raw.githubusercontent.com sirve los SVG como texto y el navegador no los pinta: van por jsDelivr, fijados al commit
    const url = p.ext === 'svg' && !cfg.logosOverride ? `https://cdn.jsdelivr.net/gh/${cfg.repo}@${commit}/${p.path}` : p.url;
    return { key: p.key, ok: true, url };
  });
  return res.status(200).json({ results, commit });
}
