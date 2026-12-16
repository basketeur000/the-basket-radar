// api/_auth.js — comprobación de administrador compartida por las funciones de /api.
// (El guion bajo del nombre hace que Vercel NO lo publique como endpoint.)
//
// No hay correos ni claves escritos en el código: se le pregunta a Firestore, con el token de sesión del propio usuario,
// si puede leer un documento que las reglas de seguridad reservan SOLO a los administradores
// (apremiumUsers/__admin_probe__). Así la única fuente de verdad de quién es admin son las reglas de Firestore.
//   · 200 / 404  → las reglas dejan leer (404 = el documento no existe, pero el acceso está permitido) → es admin
//   · 403        → las reglas lo deniegan → no es admin
//   · 401        → token no válido o caducado
// Variable de entorno opcional: FIREBASE_PROJECT_ID (por defecto, el de la app; el id de proyecto no es un secreto).
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'mercado-euroliga';

export async function verifyAdmin(req) {
  const h = (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  const idToken = String(h).replace(/^Bearer\s+/i, '').trim();
  if (!idToken) return { ok: false, status: 401, error: 'Falta iniciar sesión como admin' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(PROJECT_ID)}/databases/(default)/documents/apremiumUsers/__admin_probe__`, {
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
